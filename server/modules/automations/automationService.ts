import type { AutomationLastRun, AutomationStatus } from '@contract/schemas';
import type { ContentType } from '@contract/schemas';
import type { Scope } from '@contract/scope';
import { Cron } from 'croner';
import { type SQL, eq, inArray } from 'drizzle-orm';
import {
  type Automation as AutomationRow,
  type MetadataProviderType,
  type NewAutomation,
  automationQueries,
  automations,
  mediaQueries,
  metadataProviders,
} from '../../database/schema';
import type { DrizzleDb } from '../../kernel/db';
import { ForbiddenError, NotFoundError, ValidationError } from '../../kernel/errors';
import type { DomainEventBus } from '../../kernel/eventBus';
import { getChildLogger } from '../../kernel/logger';
import {
  ADDRESS_COLUMN_BY_TYPE,
  type IProviderFactory,
  type ProviderSettingsService,
  contentTypeOfSourceType,
  runnableTask,
} from '../providers';
import type { AutomationRunService } from './automationRunService';
import type { AutomationScheduler } from './automationScheduler';

const log = getChildLogger('AutomationService');

/** What the automation service tells the scheduler: which automations are on the schedule. */
type Schedule = Pick<AutomationScheduler, 'schedule' | 'unschedule' | 'scheduledIds' | 'stopAll'>;

export interface AutomationQueryDraft {
  queryId: number;
  role: 'include' | 'exclude';
  sortOrder?: number;
}

export interface AutomationDraft {
  name: string;
  queries: AutomationQueryDraft[];
  providerId: number;
  taskId: string;
  /** The value for a parameterized task (a provider-native id as a string). */
  taskParameter?: string;
  schedule: string;
}

export interface AutomationQueryDto {
  queryId: number;
  role: 'include' | 'exclude';
  sortOrder: number;
}

export interface AutomationDto {
  id: number;
  name: string;
  kind: 'user' | 'system';
  query: { id: number; name: string; contentType: ContentType } | null;
  queries: AutomationQueryDto[];
  provider: { id: number; name: string; type: string } | null;
  taskId: string;
  /** Present only when the task is parameterized and the automation stores a value. */
  taskParameter?: string;
  schedule: string;
  status: AutomationStatus;
  lastRun?: AutomationLastRun;
  nextRun?: string;
  createdAt: string;
  updatedAt: string;
}

function computeNextRun(schedule: string): string | undefined {
  try {
    const job = new Cron(schedule, { paused: true });
    const next = job.nextRun();
    job.stop();
    return next?.toISOString();
  } catch {
    return undefined;
  }
}

/**
 * Whether an action of a provider of `type` can address titles of `contentType`, as the provider
 * declares: a source addresses its own content type, and a provider that addresses titles by a
 * link column addresses every content type.
 */
function addressesContentType(type: MetadataProviderType, contentType: ContentType): boolean {
  return (
    contentTypeOfSourceType(type) === contentType || ADDRESS_COLUMN_BY_TYPE[type] !== undefined
  );
}

function rowToDto(
  row: AutomationRow,
  query: { id: number; name: string; contentType: string } | null,
  provider: { id: number; name: string; type: string } | null,
  queries: AutomationQueryDto[] = [],
  lastRun?: AutomationLastRun
): AutomationDto {
  const dto: AutomationDto = {
    id: row.id,
    name: row.name,
    kind: (row.kind ?? 'user') as 'user' | 'system',
    query: query
      ? { id: query.id, name: query.name, contentType: query.contentType as ContentType }
      : null,
    queries,
    provider: provider ? { id: provider.id, name: provider.name, type: provider.type } : null,
    taskId: row.taskId,
    taskParameter: row.taskParameter ?? undefined,
    schedule: row.schedule,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };

  if (lastRun) dto.lastRun = lastRun;

  if (row.status === 'active') {
    dto.nextRun = computeNextRun(row.schedule);
  }

  return dto;
}

export class AutomationService {
  private readonly db: DrizzleDb;
  private readonly providerSettingsService: ProviderSettingsService;
  private readonly providerFactory: IProviderFactory;
  private readonly scope: Scope;
  private readonly automationRunService: AutomationRunService;
  private readonly automationScheduler: Schedule;

  /** `scope` is the scope declaration a saved task is checked against. */
  constructor(deps: {
    db: DrizzleDb;
    providerSettingsService: ProviderSettingsService;
    providerFactory: IProviderFactory;
    scope: Scope;
    automationRunService: AutomationRunService;
    automationScheduler: Schedule;
    eventBus: DomainEventBus;
  }) {
    this.db = deps.db;
    this.providerSettingsService = deps.providerSettingsService;
    this.providerFactory = deps.providerFactory;
    this.scope = deps.scope;
    this.automationRunService = deps.automationRunService;
    this.automationScheduler = deps.automationScheduler;
    // Deleting a provider deletes its automations with it, outside this service.
    deps.eventBus.on('provider:changed', () => {
      this.unscheduleRemoved().catch((err) => {
        log.error('Failed to take removed automations off the schedule', { err });
      });
    });
  }

  /** Takes off the schedule every scheduled automation that is no longer stored. */
  private async unscheduleRemoved(): Promise<void> {
    const stored = new Set(
      (await this.db.select({ id: automations.id }).from(automations)).map((row) => row.id)
    );
    for (const id of this.automationScheduler.scheduledIds()) {
      if (!stored.has(id)) this.automationScheduler.unschedule(id);
    }
  }

  async getById(id: number): Promise<AutomationDto> {
    const rows = await this.db
      .select({
        automation: automations,
        providerId: metadataProviders.id,
        providerName: metadataProviders.name,
        providerType: metadataProviders.type,
      })
      .from(automations)
      .leftJoin(metadataProviders, eq(automations.providerId, metadataProviders.id))
      .where(eq(automations.id, id));

    if (rows.length === 0) throw new NotFoundError(`Automation ${id} not found`);
    const r = rows[0];
    const provider =
      r.providerId != null && r.providerName != null && r.providerType != null
        ? { id: r.providerId, name: r.providerName, type: r.providerType }
        : null;

    const queryRows = await this.db
      .select({
        queryId: automationQueries.queryId,
        role: automationQueries.role,
        sortOrder: automationQueries.sortOrder,
        queryName: mediaQueries.name,
        queryContentType: mediaQueries.contentType,
      })
      .from(automationQueries)
      .leftJoin(mediaQueries, eq(mediaQueries.id, automationQueries.queryId))
      .where(eq(automationQueries.automationId, id))
      .orderBy(automationQueries.sortOrder);

    const queries: AutomationQueryDto[] = queryRows.map((s) => ({
      queryId: s.queryId,
      role: s.role as 'include' | 'exclude',
      sortOrder: s.sortOrder,
    }));

    const firstInclude = queryRows.find((s) => s.role === 'include') ?? null;
    const query =
      firstInclude?.queryName && firstInclude?.queryContentType
        ? {
            id: firstInclude.queryId,
            name: firstInclude.queryName,
            contentType: firstInclude.queryContentType,
          }
        : null;

    const lastRuns = await this.automationRunService.lastRunsOf([id]);
    return rowToDto(r.automation, query, provider, queries, lastRuns.get(id));
  }

  async list(options?: { kind?: 'user' | 'system' }): Promise<AutomationDto[]> {
    const where: SQL | undefined = options?.kind ? eq(automations.kind, options.kind) : undefined;
    const rows = await this.db
      .select({
        automation: automations,
        providerId: metadataProviders.id,
        providerName: metadataProviders.name,
        providerType: metadataProviders.type,
      })
      .from(automations)
      .leftJoin(metadataProviders, eq(automations.providerId, metadataProviders.id))
      .where(where)
      .orderBy(automations.createdAt);

    if (rows.length === 0) return [];

    const automationIds = rows.map((r) => r.automation.id);
    const queryRows = await this.db
      .select({
        automationId: automationQueries.automationId,
        queryId: automationQueries.queryId,
        role: automationQueries.role,
        sortOrder: automationQueries.sortOrder,
        queryName: mediaQueries.name,
        queryContentType: mediaQueries.contentType,
      })
      .from(automationQueries)
      .leftJoin(mediaQueries, eq(mediaQueries.id, automationQueries.queryId))
      .where(inArray(automationQueries.automationId, automationIds))
      .orderBy(automationQueries.sortOrder);

    const queriesByAutomationId = new Map<number, typeof queryRows>();
    for (const s of queryRows) {
      const existing = queriesByAutomationId.get(s.automationId) ?? [];
      existing.push(s);
      queriesByAutomationId.set(s.automationId, existing);
    }

    const lastRuns = await this.automationRunService.lastRunsOf(automationIds);

    return rows.map((r) => {
      const automationQueryRows = queriesByAutomationId.get(r.automation.id) ?? [];
      const queries: AutomationQueryDto[] = automationQueryRows.map((s) => ({
        queryId: s.queryId,
        role: s.role as 'include' | 'exclude',
        sortOrder: s.sortOrder,
      }));
      const firstInclude = automationQueryRows.find((s) => s.role === 'include') ?? null;
      const query =
        firstInclude?.queryName && firstInclude?.queryContentType
          ? {
              id: firstInclude.queryId,
              name: firstInclude.queryName,
              contentType: firstInclude.queryContentType,
            }
          : null;
      const provider =
        r.providerId != null && r.providerName != null && r.providerType != null
          ? { id: r.providerId, name: r.providerName, type: r.providerType }
          : null;
      return rowToDto(r.automation, query, provider, queries, lastRuns.get(r.automation.id));
    });
  }

  async create(draft: AutomationDraft): Promise<AutomationDto> {
    try {
      new Cron(draft.schedule, { paused: true }).stop();
    } catch {
      throw new Error(`Invalid cron expression: ${draft.schedule}`);
    }

    if (draft.queries.length > 1) {
      const allQueryIds = draft.queries.map((s) => s.queryId);
      const contentTypeRows = await this.db
        .select({ contentType: mediaQueries.contentType })
        .from(mediaQueries)
        .where(inArray(mediaQueries.id, allQueryIds));
      const distinct = new Set(contentTypeRows.map((r) => r.contentType));
      if (distinct.size > 1) {
        throw new ValidationError('All queries of an automation must share the same contentType');
      }
    }

    const provider = await this.providerSettingsService.findById(draft.providerId);
    runnableTask(this.providerFactory.create(provider, log), provider, this.scope, draft.taskId);

    const includeQueries = draft.queries.filter((s) => s.role === 'include');
    if (includeQueries.length > 0) {
      const [queryRow] = await this.db
        .select({ contentType: mediaQueries.contentType })
        .from(mediaQueries)
        .where(eq(mediaQueries.id, includeQueries[0].queryId));

      if (queryRow) {
        const contentType = queryRow.contentType as ContentType;
        if (!addressesContentType(provider.type, contentType)) {
          throw new ValidationError(
            `Provider type "${provider.type}" is not compatible with contentType "${contentType}"`
          );
        }
      }
    }

    const insert: NewAutomation = {
      name: draft.name.trim(),
      providerId: draft.providerId,
      taskId: draft.taskId,
      taskParameter: draft.taskParameter ?? null,
      schedule: draft.schedule,
      status: 'active',
    };

    const [row] = await this.db.insert(automations).values(insert).returning();

    if (draft.queries.length > 0) {
      await this.db.insert(automationQueries).values(
        draft.queries.map((s, i) => ({
          automationId: row.id,
          queryId: s.queryId,
          role: s.role,
          sortOrder: s.sortOrder ?? i,
        }))
      );
    }

    const saved = await this.getById(row.id);
    this.automationScheduler.schedule(saved);
    return saved;
  }

  private async assertMutable(id: number): Promise<void> {
    const [existing] = await this.db
      .select({ id: automations.id, kind: automations.kind })
      .from(automations)
      .where(eq(automations.id, id));
    if (!existing) throw new NotFoundError(`Automation ${id} not found`);
    if (existing.kind === 'system')
      throw new ForbiddenError('System automations cannot be modified');
  }

  /** The automations that act in the provider, by id. */
  async actingIn(providerId: number): Promise<number[]> {
    const rows = await this.db
      .select({ id: automations.id })
      .from(automations)
      .where(eq(automations.providerId, providerId));
    return rows.map((row) => row.id);
  }

  async updateStatus(id: number, status: AutomationStatus): Promise<AutomationDto> {
    await this.assertMutable(id);
    await this.db
      .update(automations)
      .set({ status, updatedAt: new Date() })
      .where(eq(automations.id, id));
    const updated = await this.getById(id);
    if (status === 'active') this.automationScheduler.schedule(updated);
    else this.automationScheduler.unschedule(id);
    return updated;
  }

  async delete(id: number): Promise<void> {
    await this.assertMutable(id);
    await this.db.delete(automations).where(eq(automations.id, id));
    this.automationScheduler.unschedule(id);
  }

  /**
   * As Warden starts: closes the runs a previous stop left underway, then puts every active
   * automation on the schedule. Closing comes first, so a timer that ticks at once opens a run
   * that is never mistaken for an interrupted one.
   */
  async start(): Promise<void> {
    await this.automationRunService.closeInterruptedRuns();
    const active = await this.listActive();
    for (const automation of active) this.automationScheduler.schedule(automation);
    log.info('Automation scheduler seeded', { count: active.length });
  }

  /** Takes every automation off the schedule, as Warden stops. */
  stop(): void {
    this.automationScheduler.stopAll();
  }

  private async listActive(): Promise<{ id: number; name: string; schedule: string }[]> {
    return this.db
      .select({ id: automations.id, name: automations.name, schedule: automations.schedule })
      .from(automations)
      .where(eq(automations.status, 'active'));
  }
}
