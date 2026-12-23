import type { ProviderAddress } from '@contract/providers';
import {
  type MetadataProvider,
  MetadataProviderType,
  metadataProviders,
  type NewMetadataProvider,
  type RawMetadataProvider,
} from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { NotFoundError, ValidationError } from '@server/kernel/errors';
import type { DomainEventBus } from '@server/kernel/eventBus';
import { getChildLogger, keepOutOfLogs } from '@server/kernel/logger';
import { and, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { isMediaServerType, isMediaSourceType } from './providerCatalogue';
import { forgetLinks, forgetProvider, isAnotherServer } from './providerForget';
import { addressOf, checkKey, partsOf } from './providerInput';

/** Whether a provider is still the server it was when the asker began. */
export type SameServer = (providerId: number) => boolean;

const log = getChildLogger('ProviderSettingsService');

export interface ProviderSettingsDraft {
  type: MetadataProviderType;
  name: string;
  address?: ProviderAddress;
  apiKey?: string;
  settings?: Record<string, unknown>;
  isActive?: boolean;
}

export interface ProviderSummary {
  id: number;
  type: MetadataProviderType;
  name: string;
  url: string;
  /** The parts `url` was built from; null for a hosted type or an address that can't be read back. */
  address: ProviderAddress | null;
  /** Always '***' when an apiKey was saved; null when no apiKey was provided. */
  apiKey: '***' | null;
  settings: Record<string, unknown> | null;
  isActive: boolean;
  /** The last connection test of the saved address and key; null until one has run. */
  lastTest: ProviderLastTest | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProviderLastTest {
  ok: boolean;
  at: Date;
  /** Why the test failed; null when it passed. */
  error: string | null;
}

/** The stored type, narrowed to the enum; a stored type the enum does not hold is a fault, not data. */
function typeOf(stored: string): MetadataProviderType {
  const type = Object.values(MetadataProviderType).find((known) => known === stored);
  if (type === undefined) throw new Error(`Unknown provider type ${stored}`);
  return type;
}

const StoredSettingsSchema = z.record(z.string(), z.unknown());

function parseRaw(raw: RawMetadataProvider): MetadataProvider {
  return {
    id: raw.id,
    type: typeOf(raw.type),
    name: raw.name,
    url: raw.url,
    apiKey: raw.apiKey ?? null,
    settings: raw.settings ? StoredSettingsSchema.parse(JSON.parse(raw.settings)) : null,
    isActive: raw.isActive,
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
}

function summarize(raw: RawMetadataProvider): ProviderSummary {
  const provider = parseRaw(raw);
  return {
    ...provider,
    address: partsOf(provider.type, provider.url),
    apiKey: provider.apiKey !== null ? '***' : null,
    lastTest:
      raw.lastTestOk === null || raw.lastTestAt === null
        ? null
        : { ok: raw.lastTestOk, at: new Date(raw.lastTestAt * 1000), error: raw.lastTestError },
  };
}

/**
 * Stored provider configuration. An address or key entered to be saved is checked first
 * (`providerInput`); one that is refused saves nothing. Every mutation that can change which providers are
 * active or what they serve sends `provider:changed`, which clears the caches built from
 * provider data; a new such mutation sends it too. A save that points a provider at another server
 * forgets what was read from it in the same batch, and `watchServers` tells refreshes that it happened.
 */
export class ProviderSettingsService {
  private readonly db: DrizzleDb;
  private readonly eventBus: DomainEventBus;
  /** Counts the changes of a provider to another server; each one takes the next number. */
  private serverChanges = 0;
  private readonly serverChangedAt = new Map<number, number>();

  constructor({ db, eventBus }: { db: DrizzleDb; eventBus: DomainEventBus }) {
    this.db = db;
    this.eventBus = eventBus;
  }

  /**
   * Tells the logger every saved API key, so no log line holds one. Called at server start and
   * after every change that saves a key. A deleted provider's key stays kept out until the next
   * call, which does no harm.
   */
  async keepSavedKeysOutOfLogs(): Promise<void> {
    const rows = await this.db.select({ apiKey: metadataProviders.apiKey }).from(metadataProviders);
    keepOutOfLogs(rows.flatMap(({ apiKey }) => (apiKey === null ? [] : [apiKey])));
  }

  /**
   * Starts watching for servers changing: the answer for a provider is false once it has been
   * pointed at another server since this call, as `providerForget` judges it.
   */
  watchServers(): SameServer {
    const since = this.serverChanges;
    return (providerId) => (this.serverChangedAt.get(providerId) ?? 0) <= since;
  }

  /** Records that a provider now reaches another server, or has stopped serving, for `watchServers`. */
  private markServerChanged(providerId: number): void {
    this.serverChanges += 1;
    this.serverChangedAt.set(providerId, this.serverChanges);
  }

  async list(): Promise<ProviderSummary[]> {
    const rows = await this.db.select().from(metadataProviders);
    return rows.map((r) => summarize(r));
  }

  /**
   * Enforces the single-active-provider-per-type invariant (D8), role-scoped: types
   * playing the `MediaSource` role (Radarr, Sonarr — see `isMediaSourceType`) may have
   * any number of active instances; every other type still rejects when an active
   * provider of `type` already exists. `excludeId` omits the row being updated so
   * re-saving an already-active provider is not treated as a conflict.
   */
  private async assertNoActiveConflict(
    type: MetadataProviderType,
    excludeId?: number
  ): Promise<void> {
    if (isMediaSourceType(type)) return;
    const active = await this.findActiveByTypes([type]);
    if (active.some((p) => p.id !== excludeId)) {
      throw new ValidationError(`An active ${type} provider already exists; deactivate it first`);
    }
  }

  async create(draft: ProviderSettingsDraft): Promise<ProviderSummary> {
    const url = addressOf(draft.type, draft.address);
    if (draft.apiKey !== undefined) checkKey(draft.name, draft.apiKey);
    const active = draft.isActive ?? true;
    if (active) {
      await this.assertNoActiveConflict(draft.type);
    }

    const insert: NewMetadataProvider = {
      type: draft.type,
      name: draft.name,
      url,
      apiKey: draft.apiKey ?? null,
      settings: draft.settings ? JSON.stringify(draft.settings) : null,
      isActive: active,
    };

    // A media server that becomes the active one of its type takes over its links in the same batch.
    const linksForget = active ? forgetLinks(this.db, draft.type) : [];
    const [inserted, ...rest] = [
      this.db.insert(metadataProviders).values(insert).returning(),
      ...linksForget,
    ];
    const [[raw]] = await this.db.batch([inserted, ...rest]);
    await this.keepSavedKeysOutOfLogs();
    this.eventBus.emit('provider:changed', {});
    log.debug('Provider created', { id: raw.id, type: raw.type });
    return summarize(raw);
  }

  async update(id: number, patch: Partial<ProviderSettingsDraft>): Promise<ProviderSummary> {
    const current = await this.findById(id);
    const url = patch.address === undefined ? undefined : addressOf(current.type, patch.address);
    if (patch.apiKey !== undefined) checkKey(patch.name ?? current.name, patch.apiKey);
    if (patch.isActive === true) {
      await this.assertNoActiveConflict(current.type, id);
    }

    const anotherServer = isAnotherServer(current, {
      url: url ?? current.url,
      apiKey: patch.apiKey ?? current.apiKey,
      settings: patch.settings === undefined ? current.settings : patch.settings,
    });
    const isMediaServer = isMediaServerType(current.type);
    const stopsServing = isMediaServer && current.isActive && patch.isActive === false;
    // Links belong to the active media server of their type: they go when that server points
    // elsewhere, and when another server of the type becomes the active one.
    const becomesActive = patch.isActive === true && !current.isActive;
    const linksChange = isMediaServer && (becomesActive || (current.isActive && anotherServer));

    if (anotherServer || stopsServing) this.markServerChanged(id);

    const updateValues: Partial<NewMetadataProvider> = {};

    if (patch.name !== undefined) updateValues.name = patch.name;
    if (url !== undefined) updateValues.url = url;
    if (patch.apiKey !== undefined) updateValues.apiKey = patch.apiKey;
    if (anotherServer) {
      updateValues.lastTestOk = null;
      updateValues.lastTestAt = null;
      updateValues.lastTestError = null;
    }
    if (patch.settings !== undefined)
      updateValues.settings = patch.settings ? JSON.stringify(patch.settings) : null;
    if (patch.isActive !== undefined) updateValues.isActive = patch.isActive;

    const write = this.db
      .update(metadataProviders)
      .set(updateValues)
      .where(eq(metadataProviders.id, id));
    const forgets = [
      ...(anotherServer ? forgetProvider(this.db, id) : []),
      ...(linksChange ? forgetLinks(this.db, current.type) : []),
    ];
    const [first, ...rest] = [write, ...forgets];
    await this.db.batch([first, ...rest]);

    this.eventBus.emit('provider:changed', {});
    if (patch.apiKey !== undefined) await this.keepSavedKeysOutOfLogs();
    log.debug('Provider updated', { id });
    const [raw] = await this.db
      .select()
      .from(metadataProviders)
      .where(eq(metadataProviders.id, id));
    return summarize(raw);
  }

  /** Records the outcome of a connection test of the provider's saved address and key. */
  async recordTest(id: number, result: { ok: boolean; error?: string }): Promise<void> {
    await this.db
      .update(metadataProviders)
      .set({
        lastTestOk: result.ok,
        lastTestAt: Math.floor(Date.now() / 1000),
        lastTestError: result.ok ? null : (result.error ?? null),
      })
      .where(eq(metadataProviders.id, id));
  }

  async delete(id: number): Promise<void> {
    const [raw] = await this.db
      .select()
      .from(metadataProviders)
      .where(eq(metadataProviders.id, id));
    if (raw && isMediaServerType(parseRaw(raw).type)) this.markServerChanged(id);
    await this.db.delete(metadataProviders).where(eq(metadataProviders.id, id));
    this.eventBus.emit('provider:changed', {});
    log.debug('Provider deleted', { id });
  }

  async findById(id: number): Promise<MetadataProvider> {
    const [raw] = await this.db
      .select()
      .from(metadataProviders)
      .where(eq(metadataProviders.id, id));
    if (!raw) throw new NotFoundError(`Provider with id ${id} not found`);
    return parseRaw(raw);
  }

  async findActiveByTypes(types: MetadataProviderType[]): Promise<MetadataProvider[]> {
    if (types.length === 0) return [];

    const rows = await this.db
      .select()
      .from(metadataProviders)
      .where(and(eq(metadataProviders.isActive, true), inArray(metadataProviders.type, types)));

    return rows.map(parseRaw);
  }
}
