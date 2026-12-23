import {
  MetadataProviderType,
  mediaIdentity,
  metadataProviders,
  providerLists,
} from '@server/database/schema';
/**
 * ProviderSettingsService tests — behaviour-only, real in-memory SQLite.
 *
 * Confirms: CRUD operations, apiKey redaction on list/create/update,
 * and full-record retrieval (unredacted) via findActiveByTypes.
 *
 * Run: vitest run --project server
 */
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { ValidationError } from '@server/kernel/errors';
import { DomainEventBus } from '@server/kernel/eventBus';
import { getChildLogger, keepOutOfLogs } from '@server/kernel/logger';
import { EnrichmentQueries } from '@server/modules/media/enrichment/enrichment.queries';
import { LibraryCache } from '@server/modules/media/libraryCache';
import {
  type ProviderSummary,
  readRefreshRecords,
  recordRefreshed,
} from '@server/modules/providers';
import { ProviderSettingsService } from '@server/modules/providers/providerSettingsService';
import { radarrMovie, sonarrSeries } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { providerSettingsCollaborators } from '@tests/helpers/collaborators';
import { refreshCopies, seedFacts } from '@tests/helpers/library';
import { linesWritten } from '@tests/helpers/logLines';
import { serviceAt } from '@tests/helpers/providerAddress';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testConfig = appConfig();

describe('ProviderSettingsService', () => {
  let service: ProviderSettingsService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    service = new ProviderSettingsService({ ...providerSettingsCollaborators(), db: getDb() });
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  // -------------------------------------------------------------------------
  // list
  // -------------------------------------------------------------------------

  it('returns an empty array when no providers are saved', async () => {
    const result = await service.list();
    expect(result).toEqual([]);
  });

  it('redacts apiKey to "***" in list results', async () => {
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr 4K',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'secret-key',
    });

    const [row] = await service.list();
    expect(row.apiKey).toBe('***');
  });

  it('returns null apiKey in list when no apiKey was saved', async () => {
    await service.create({
      type: MetadataProviderType.TVMAZE,
      name: 'TVMaze',
    });

    const [row] = await service.list();
    expect(row.apiKey).toBeNull();
  });

  // -------------------------------------------------------------------------
  // create
  // -------------------------------------------------------------------------

  it('creates a provider and returns it with apiKey redacted', async () => {
    const result = await service.create({
      type: MetadataProviderType.SONARR,
      name: 'Sonarr Main',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'abc123',
    });

    expect(result.type).toBe(MetadataProviderType.SONARR);
    expect(result.name).toBe('Sonarr Main');
    expect(result.url).toBe('http://localhost:8989/api/v3');
    expect(result.apiKey).toBe('***');
    expect(result.id).toBeGreaterThan(0);
  });

  it('defaults isActive to true when not specified', async () => {
    const result = await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
    });

    expect(result.isActive).toBe(true);
  });

  // -------------------------------------------------------------------------
  // single-active-provider-per-type invariant (D8)
  // -------------------------------------------------------------------------

  it('rejects creating a second active provider of an already-active type', async () => {
    await service.create({
      type: MetadataProviderType.TMDB,
      name: 'TMDB',
    });

    await expect(
      service.create({
        type: MetadataProviderType.TMDB,
        name: 'TMDB 2',
      })
    ).rejects.toThrow(ValidationError);
  });

  it('allows creating a second active Radarr instance — MediaSource role has no single-active invariant', async () => {
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr 1080p',
      ...serviceAt('http://radarr1:7878'),
    });

    await expect(
      service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr 4K',
        ...serviceAt('http://radarr2:7878'),
      })
    ).resolves.toMatchObject({ isActive: true });
  });

  it('allows creating a second active Sonarr instance — MediaSource role has no single-active invariant', async () => {
    await service.create({
      type: MetadataProviderType.SONARR,
      name: 'Sonarr',
      ...serviceAt('http://sonarr1:8989'),
    });

    await expect(
      service.create({
        type: MetadataProviderType.SONARR,
        name: 'Sonarr 4K',
        ...serviceAt('http://sonarr2:8989'),
      })
    ).resolves.toMatchObject({ isActive: true });
  });

  // -------------------------------------------------------------------------
  // update
  // -------------------------------------------------------------------------

  it('rejects activating a provider when a different active provider of its type exists (D8)', async () => {
    await service.create({
      type: MetadataProviderType.TMDB,
      name: 'Active TMDB',
    });
    const inactive = await service.create({
      type: MetadataProviderType.TMDB,
      name: 'Spare TMDB',
      isActive: false,
    });

    await expect(service.update(inactive.id, { isActive: true })).rejects.toThrow(ValidationError);
  });

  it('allows activating a second Radarr instance — MediaSource role has no single-active invariant', async () => {
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Active Radarr',
      ...serviceAt('http://radarr1:7878'),
    });
    const inactive = await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Spare Radarr',
      ...serviceAt('http://radarr2:7878'),
      isActive: false,
    });

    await expect(service.update(inactive.id, { isActive: true })).resolves.toMatchObject({
      isActive: true,
    });
  });

  it('allows re-saving an already-active provider with isActive:true (self-exclusion, D8)', async () => {
    const active = await service.create({
      type: MetadataProviderType.TMDB,
      name: 'Active TMDB',
    });

    const result = await service.update(active.id, { isActive: true, name: 'Renamed' });

    expect(result.isActive).toBe(true);
    expect(result.name).toBe('Renamed');
  });

  it('updates name and url and returns the updated row with apiKey redacted', async () => {
    const created = await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Old Name',
      ...serviceAt('http://old:7878'),
      apiKey: 'key',
    });

    const updated = await service.update(created.id, {
      name: 'New Name',
      ...serviceAt('http://new:7878'),
    });

    expect(updated.name).toBe('New Name');
    expect(updated.url).toBe('http://new:7878/api/v3');
    expect(updated.apiKey).toBe('***');
  });

  describe('an address or key a connection could not use', () => {
    const CURLY = 'ab’cd';
    const KEY_MESSAGE = "Test's API key has characters that can't be sent. Copy it again.";
    const draft = {
      type: MetadataProviderType.RADARR,
      name: 'Test',
      ...serviceAt('http://h:7878'),
    };

    it.each([
      { type: MetadataProviderType.RADARR, host: 'http://h:7878' },
      { type: MetadataProviderType.PLEX, host: 'http://h:32400' },
    ])(
      'refuses to add a $type provider with a key a header cannot carry, saving nothing',
      async ({ type, host }) => {
        await expect(
          service.create({ ...draft, type, ...serviceAt(host), apiKey: CURLY })
        ).rejects.toThrow(KEY_MESSAGE);
        expect(await service.list()).toEqual([]);
      }
    );

    it('refuses to change a provider to a key a header cannot carry, keeping the saved one', async () => {
      const saved = await service.create({ ...draft, apiKey: 'good' });
      await expect(service.update(saved.id, { apiKey: CURLY })).rejects.toThrow(KEY_MESSAGE);
      expect((await service.findById(saved.id)).apiKey).toBe('good');
    });

    it('names the provider by its new name when a rename comes with the key', async () => {
      const saved = await service.create({ ...draft, apiKey: 'good' });
      await expect(service.update(saved.id, { name: 'Renamed', apiKey: CURLY })).rejects.toThrow(
        "Renamed's API key has characters"
      );
    });

    it('accepts a key with accented letters and a valid address', async () => {
      const saved = await service.create({ ...draft, apiKey: 'café' });
      expect((await service.findById(saved.id)).apiKey).toBe('café');
    });

    it('renames a provider whose saved key a header cannot carry, without checking the key', async () => {
      const [row] = await getDb()
        .insert(metadataProviders)
        .values({
          type: draft.type,
          name: draft.name,
          url: 'http://h:7878/api/v3',
          apiKey: CURLY,
        })
        .returning();
      const renamed = await service.update(row.id, { name: 'Renamed' });
      expect(renamed.name).toBe('Renamed');
    });
  });

  it('throws when updating a non-existent id', async () => {
    await expect(service.update(9999, { name: 'Ghost' })).rejects.toThrow();
  });

  // -------------------------------------------------------------------------
  // delete
  // -------------------------------------------------------------------------

  it('removes the provider so it no longer appears in list', async () => {
    const created = await service.create({
      type: MetadataProviderType.PLEX,
      name: 'Plex',
      ...serviceAt('http://localhost:32400'),
    });

    await service.delete(created.id);

    const list = await service.list();
    expect(list.find((r) => r.id === created.id)).toBeUndefined();
  });

  // -------------------------------------------------------------------------
  // findActiveByTypes
  // -------------------------------------------------------------------------

  it('returns full (unredacted) records for the requested active types', async () => {
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'real-key',
    });
    await service.create({
      type: MetadataProviderType.SONARR,
      name: 'Sonarr',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'sonarr-key',
    });

    const results = await service.findActiveByTypes([MetadataProviderType.RADARR]);

    expect(results).toHaveLength(1);
    expect(results[0].type).toBe(MetadataProviderType.RADARR);
    expect(results[0].apiKey).toBe('real-key');
  });

  it('excludes inactive providers from findActiveByTypes', async () => {
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Disabled Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'key',
      isActive: false,
    });

    const results = await service.findActiveByTypes([MetadataProviderType.RADARR]);
    expect(results).toHaveLength(0);
  });

  it('returns at most one active provider per type, even with an inactive duplicate (D8)', async () => {
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr 1080p',
      ...serviceAt('http://radarr1:7878'),
      apiKey: 'key1',
    });
    await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr 4K',
      ...serviceAt('http://radarr2:7878'),
      apiKey: 'key2',
      isActive: false,
    });

    const results = await service.findActiveByTypes([MetadataProviderType.RADARR]);
    expect(results).toHaveLength(1);
  });

  // -------------------------------------------------------------------------
  // Date field integrity — createdAt / updatedAt must be proper Date instances
  // -------------------------------------------------------------------------

  it('create() returns createdAt and updatedAt as Date instances with recent timestamps', async () => {
    // The sqliteDateTime column stores seconds precision (truncates ms).
    // Floor `before` to the second boundary so the comparison is stable.
    const beforeMs = Math.floor(Date.now() / 1000) * 1000;
    const result = await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Date Test',
      ...serviceAt('http://localhost:7878'),
    });
    const afterMs = Date.now() + 1000; // +1 s to absorb clock skew

    expect(result.createdAt).toBeInstanceOf(Date);
    expect(result.updatedAt).toBeInstanceOf(Date);
    expect(result.createdAt.getTime()).toBeGreaterThanOrEqual(beforeMs);
    expect(result.createdAt.getTime()).toBeLessThanOrEqual(afterMs);
    expect(result.updatedAt.getTime()).toBeGreaterThanOrEqual(beforeMs);
    expect(result.updatedAt.getTime()).toBeLessThanOrEqual(afterMs);
  });

  it('list() returns providers whose createdAt and updatedAt are Date instances', async () => {
    await service.create({
      type: MetadataProviderType.SONARR,
      name: 'Date List Test',
      ...serviceAt('http://localhost:8989'),
    });

    const [row] = await service.list();

    expect(row.createdAt).toBeInstanceOf(Date);
    expect(row.updatedAt).toBeInstanceOf(Date);
  });

  it('findById() returns createdAt and updatedAt as Date instances', async () => {
    const created = await service.create({
      type: MetadataProviderType.PLEX,
      name: 'Plex Date Test',
      ...serviceAt('http://localhost:32400'),
    });

    const found = await service.findById(created.id);

    expect(found.createdAt).toBeInstanceOf(Date);
    expect(found.updatedAt).toBeInstanceOf(Date);
  });

  it('findActiveByTypes() returns createdAt and updatedAt as Date instances', async () => {
    await service.create({
      type: MetadataProviderType.TMDB,
      name: 'TMDB Date Test',
      apiKey: 'tmdb-key',
    });

    const [result] = await service.findActiveByTypes([MetadataProviderType.TMDB]);

    expect(result.createdAt).toBeInstanceOf(Date);
    expect(result.updatedAt).toBeInstanceOf(Date);
  });

  it('update() returns updatedAt as a Date that is >= createdAt', async () => {
    const created = await service.create({
      type: MetadataProviderType.SONARR,
      name: 'Before Update',
      ...serviceAt('http://localhost:8989'),
    });

    const updated = await service.update(created.id, { name: 'After Update' });

    expect(updated.updatedAt).toBeInstanceOf(Date);
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(created.createdAt.getTime());
  });

  // -------------------------------------------------------------------------
  // provider:changed event — emitted on create/update/delete for cross-module cache
  // invalidation (e.g. media's active-field-set cache), without providers
  // importing anything from media.
  // -------------------------------------------------------------------------

  it('emits provider:changed on create', async () => {
    const events = new DomainEventBus();
    const withBus = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db: getDb(),
      eventBus: events,
    });
    const listener = vi.fn();
    events.on('provider:changed', listener);

    await withBus.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
    });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('emits provider:changed on update', async () => {
    const events = new DomainEventBus();
    const withBus = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db: getDb(),
      eventBus: events,
    });
    const created = await withBus.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
    });
    const listener = vi.fn();
    events.on('provider:changed', listener);

    await withBus.update(created.id, { name: 'Renamed' });

    expect(listener).toHaveBeenCalledTimes(1);
  });

  describe('saved keys and the logs', () => {
    afterEach(() => {
      keepOutOfLogs([]);
      vi.restoreAllMocks();
    });

    const log = getChildLogger('Test');

    it('keeps the key of a newly saved provider out of every log line', async () => {
      await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'new-saved-key',
      });

      const lines = await linesWritten(() => log.error('GET /movie?apikey=new-saved-key'));
      expect(lines.join('\n')).not.toContain('new-saved-key');
    });

    it('keeps a changed key out of every log line', async () => {
      const saved = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'first-key',
      });
      await service.update(saved.id, { apiKey: 'changed-key' });

      const lines = await linesWritten(() => log.error('GET /movie?apikey=changed-key'));
      expect(lines.join('\n')).not.toContain('changed-key');
    });

    it('keeps keys saved before the server started out of every log line, once told at start', async () => {
      await getDb().insert(metadataProviders).values({
        type: MetadataProviderType.TAUTULLI,
        name: 'Tautulli',
        url: 'http://localhost:8181',
        apiKey: 'key-from-last-run',
      });
      await service.keepSavedKeysOutOfLogs();

      const lines = await linesWritten(() => log.error('GET /api/v2?apikey=key-from-last-run'));
      expect(lines.join('\n')).not.toContain('key-from-last-run');
    });
  });

  describe('a provider pointed at another server', () => {
    let eventBus: DomainEventBus;
    let cache: LibraryCache;
    let radarr: ProviderSummary;
    let other: ProviderSummary;

    /** The provider ids of the copies, the setup lists' keys and the refresh records, each sorted. */
    async function held() {
      const library = await cache.read();
      return {
        copies: library.copies.movie.map((copy) => copy.providerId).sort((a, b) => a - b),
        lists: [...library.lists.keys()].sort((a, b) => a - b),
        records: library.records.map((r) => `${r.providerId}:${r.kind}`).sort(),
      };
    }

    /** Stores a Heat copy from each Radarr, with its setup lists and their refresh records. */
    async function refreshCopiesAndLists(): Promise<void> {
      const db = getDb();
      await refreshCopies(db, [
        { providerId: radarr.id, rows: [radarrMovie({ id: 1, tmdbId: 101, title: 'Heat' })] },
        { providerId: other.id, rows: [radarrMovie({ id: 1, tmdbId: 101, title: 'Heat' })] },
      ]);
      for (const { id } of [radarr, other]) {
        await db
          .insert(providerLists)
          .values({ providerId: id, data: JSON.stringify({ tags: [{ id: 1, label: 'keep' }] }) });
        await recordRefreshed(db, id, 'lists');
      }
    }

    beforeEach(async () => {
      eventBus = new DomainEventBus();
      service = new ProviderSettingsService({ db: getDb(), eventBus });
      cache = new LibraryCache({ db: getDb(), eventBus });
      radarr = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt('http://old:7878'),
        apiKey: 'k1',
        settings: { enabledTasks: ['triggerSearch'] },
      });
      other = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Other',
        ...serviceAt('http://four:7878'),
        apiKey: 'k2',
      });
      await refreshCopiesAndLists();
    });

    it.each([
      ['port', { address: { scheme: 'http', machine: 'old', port: 7879 } }],
      ['scheme', { address: { scheme: 'https', machine: 'old', port: 7878 } }],
      ['URL base', { address: { scheme: 'http', machine: 'old', port: 7878, urlBase: '/radarr' } }],
      ['key', { apiKey: 'k9' }],
      ['user', { settings: { enabledTasks: ['triggerSearch'], userId: 'u' } }],
    ] as const)('forgets what it read when the owner changes the %s', async (_, patch) => {
      await service.recordTest(radarr.id, { ok: true });

      await service.update(radarr.id, patch);

      expect(await held()).toEqual({
        copies: [other.id],
        lists: [other.id],
        records: [`${other.id}:catalog`, `${other.id}:lists`],
      });
      const row = (await service.list()).find((p) => p.id === radarr.id);
      expect(row?.lastTest).toBeNull();
    });

    it.each([
      ['a rename', { name: 'Renamed' }],
      ['a change of enabled tasks', { settings: { enabledTasks: [] } }],
    ] as const)('keeps everything on %s', async (_, patch) => {
      await service.recordTest(radarr.id, { ok: true });

      await service.update(radarr.id, {
        ...patch,
        ...serviceAt('http://old:7878'),
        apiKey: 'k1',
      });
      await service.update(radarr.id, { isActive: false });
      await service.update(radarr.id, { isActive: true });

      expect(await held()).toEqual({
        copies: [other.id, radarr.id].sort((a, b) => a - b),
        lists: [other.id, radarr.id].sort((a, b) => a - b),
        records: [
          `${other.id}:catalog`,
          `${other.id}:lists`,
          `${radarr.id}:catalog`,
          `${radarr.id}:lists`,
        ].sort(),
      });
      const row = (await service.list()).find((p) => p.id === radarr.id);
      expect(row?.lastTest?.ok).toBe(true);
    });

    it('forgets an inactive provider too', async () => {
      await service.update(radarr.id, { isActive: false });
      await service.update(radarr.id, serviceAt('http://new:7878'));
      await service.update(radarr.id, { isActive: true });

      expect((await held()).copies).toEqual([other.id]);
    });

    it("forgets the facts it reported, and no one else's", async () => {
      const db = getDb();
      const seerr = await service.create({
        type: MetadataProviderType.SEERR,
        name: 'Seerr',
        ...serviceAt('http://seerr:5055'),
        apiKey: 's1',
      });
      const plex = await service.create({
        type: MetadataProviderType.PLEX,
        name: 'Plex',
        ...serviceAt('http://plex:32400'),
        apiKey: 'p1',
      });
      const [heat] = await db.select().from(mediaIdentity);
      await seedFacts(db, heat.id, { hasIssue: true }, seerr.id);
      await seedFacts(db, heat.id, { playCount: 5 }, plex.id);
      await recordRefreshed(db, seerr.id, 'facts');
      await recordRefreshed(db, plex.id, 'facts');

      await service.update(seerr.id, serviceAt('http://seerr-new:5055'));

      const facts = await new EnrichmentQueries({ db }).allFacts();
      expect(facts.map((f) => [f.providerId, f.field])).toEqual([[plex.id, 'playCount']]);
      const records = await readRefreshRecords(db);
      expect(records.filter((r) => r.kind === 'facts').map((r) => r.providerId)).toEqual([plex.id]);
    });

    it('keeps what other services said about its titles through the next refresh', async () => {
      const db = getDb();
      const seerr = await service.create({
        type: MetadataProviderType.SEERR,
        name: 'Seerr',
        ...serviceAt('http://seerr:5055'),
        apiKey: 's1',
      });
      const sonarr = await service.create({
        type: MetadataProviderType.SONARR,
        name: 'Sonarr',
        ...serviceAt('http://sonarr:8989'),
        apiKey: 'n1',
      });
      const series = sonarrSeries({ id: 9, tvdbId: 9, title: 'Lost' });
      await refreshCopies(db, [{ providerId: sonarr.id, contentType: 'series', rows: [series] }]);
      const [lost] = await db.select().from(mediaIdentity);
      await seedFacts(db, lost.id, { hasIssue: true }, seerr.id);

      await service.update(sonarr.id, serviceAt('http://sonarr-new:8989'));
      await refreshCopies(db, [{ providerId: sonarr.id, contentType: 'series', rows: [series] }]);

      const facts = await new EnrichmentQueries({ db }).allFacts();
      expect(facts).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ mediaIdentityId: lost.id, field: 'hasIssue' }),
        ])
      );
    });

    it('saves nothing when forgetting fails', async () => {
      const db = getDb();
      await db.$client.execute(
        "CREATE TRIGGER refuse BEFORE DELETE ON provider_refresh BEGIN SELECT RAISE(ABORT, 'refused'); END"
      );

      await expect(service.update(radarr.id, serviceAt('http://new:7878'))).rejects.toThrow();

      const row = (await service.list()).find((p) => p.id === radarr.id);
      expect(row?.url).toBe('http://old:7878/api/v3');
      cache.clear();
      expect((await held()).copies).toEqual([other.id, radarr.id].sort((a, b) => a - b));
    });

    it('clears the library before it does anything else', async () => {
      const seen: number[][] = [];
      await cache.read();
      vi.spyOn(service, 'keepSavedKeysOutOfLogs').mockImplementation(async () => {
        seen.push((await held()).copies);
      });

      await service.update(radarr.id, { ...serviceAt('http://new:7878'), apiKey: 'k9' });

      expect(seen).toEqual([[other.id]]);
    });

    it('says a provider changed only to those who began before the change', async () => {
      const sameServer = service.watchServers();

      await service.update(radarr.id, { name: 'Renamed' });
      expect(sameServer(radarr.id)).toBe(true);

      await service.update(radarr.id, serviceAt('http://new:7878'));
      expect(sameServer(radarr.id)).toBe(false);
      expect(sameServer(other.id)).toBe(true);
      expect(service.watchServers()(radarr.id)).toBe(true);
    });

    it('still says so when it changes back', async () => {
      const sameServer = service.watchServers();

      await service.update(radarr.id, serviceAt('http://new:7878'));
      await service.update(radarr.id, serviceAt('http://old:7878'));

      expect(sameServer(radarr.id)).toBe(false);
    });

    it('says so before anything reads the change', async () => {
      const sameServer = service.watchServers();
      const seen: boolean[] = [];
      eventBus.on('provider:changed', () => seen.push(sameServer(radarr.id)));

      await service.update(radarr.id, serviceAt('http://new:7878'));

      expect(seen).toEqual([false]);
    });
  });

  describe('links into a media server', () => {
    let plex: ProviderSummary;
    let jellyfin: ProviderSummary;

    /** Heat's links into Plex and Jellyfin, as they are stored. */
    async function linksOfHeat() {
      const [heat] = await getDb().select().from(mediaIdentity);
      return { plex: heat.plexRatingKey, jellyfin: heat.jellyfinItemId };
    }

    beforeEach(async () => {
      const db = getDb();
      plex = await service.create({
        type: MetadataProviderType.PLEX,
        name: 'Plex',
        ...serviceAt('http://plex:32400'),
        apiKey: 'p1',
      });
      jellyfin = await service.create({
        type: MetadataProviderType.JELLYFIN,
        name: 'Jellyfin',
        ...serviceAt('http://jellyfin:8096'),
        apiKey: 'j1',
        settings: { userId: 'u1' },
      });
      await db.insert(mediaIdentity).values({
        contentType: 'movie',
        tmdbId: 101,
        title: 'Heat',
        plexRatingKey: '10',
        jellyfinItemId: 'jf',
      });
      await recordRefreshed(db, plex.id, 'links');
      await recordRefreshed(db, plex.id, 'facts');
    });

    it.each([
      [
        "clears links when Plex's address changes",
        () => service.update(plex.id, serviceAt('http://plex-new:32400')),
        { plex: null, jellyfin: 'jf' },
      ],
      [
        'clears links when a new Plex is added after the old one is deleted',
        async () => {
          await service.delete(plex.id);
          await service.create({
            type: MetadataProviderType.PLEX,
            name: 'Plex 2',
            ...serviceAt('http://plex-2:32400'),
            apiKey: 'p2',
          });
        },
        { plex: null, jellyfin: 'jf' },
      ],
      [
        'clears links when another Plex is made active after the old one is made inactive',
        async () => {
          await service.update(plex.id, { isActive: false });
          const next = await service.create({
            type: MetadataProviderType.PLEX,
            name: 'Plex 2',
            ...serviceAt('http://plex-2:32400'),
            apiKey: 'p2',
            isActive: false,
          });
          await service.update(next.id, { isActive: true });
        },
        { plex: null, jellyfin: 'jf' },
      ],
      [
        'keeps links when Plex is renamed',
        () => service.update(plex.id, { name: 'Renamed' }),
        { plex: '10', jellyfin: 'jf' },
      ],
      [
        'keeps links when Plex is deleted',
        () => service.delete(plex.id),
        { plex: '10', jellyfin: 'jf' },
      ],
      [
        'keeps links when Plex is made inactive',
        () => service.update(plex.id, { isActive: false }),
        { plex: '10', jellyfin: 'jf' },
      ],
      [
        'keeps links when an inactive Plex is added, and when its address changes',
        async () => {
          const next = await service.create({
            type: MetadataProviderType.PLEX,
            name: 'Plex 2',
            ...serviceAt('http://plex-2:32400'),
            apiKey: 'p2',
            isActive: false,
          });
          await service.update(next.id, serviceAt('http://plex-3:32400'));
        },
        { plex: '10', jellyfin: 'jf' },
      ],
      [
        "keeps links when Radarr's address changes",
        async () => {
          const radarr = await service.create({
            type: MetadataProviderType.RADARR,
            name: 'Radarr',
            ...serviceAt('http://radarr:7878'),
            apiKey: 'r1',
          });
          await service.update(radarr.id, serviceAt('http://radarr-new:7878'));
        },
        { plex: '10', jellyfin: 'jf' },
      ],
      [
        "clears only Jellyfin links when a Jellyfin's user changes",
        () => service.update(jellyfin.id, { settings: { userId: 'u2' } }),
        { plex: '10', jellyfin: null },
      ],
    ])('%s', async (_name, change, expected) => {
      await change();

      expect(await linksOfHeat()).toEqual(expected);
    });

    it('treats a media server made active again as unread', async () => {
      await service.update(plex.id, { isActive: false });
      await service.update(plex.id, { isActive: true });

      const kinds = (await readRefreshRecords(getDb()))
        .filter((r) => r.providerId === plex.id)
        .map((r) => r.kind);
      expect(kinds).not.toContain('links');
    });

    it("keeps what Tautulli said when Plex's address changes", async () => {
      const db = getDb();
      const tautulli = await service.create({
        type: MetadataProviderType.TAUTULLI,
        name: 'Tautulli',
        ...serviceAt('http://tautulli:8181'),
        apiKey: 't1',
      });
      const [heat] = await db.select().from(mediaIdentity);
      await seedFacts(db, heat.id, { playCount: 5 }, tautulli.id);
      await recordRefreshed(db, tautulli.id, 'facts');

      await service.update(plex.id, serviceAt('http://plex-new:32400'));

      const facts = await new EnrichmentQueries({ db }).allFacts();
      expect(facts.map((f) => [f.providerId, f.field])).toEqual([[tautulli.id, 'playCount']]);
      const records = await readRefreshRecords(db);
      expect(records.filter((r) => r.kind === 'facts').map((r) => r.providerId)).toEqual([
        tautulli.id,
      ]);
    });

    it('says a media server changed when it is deleted or made inactive', async () => {
      const beforeDeactivation = service.watchServers();
      await service.update(plex.id, { isActive: false });
      expect(beforeDeactivation(plex.id)).toBe(false);

      const beforeDelete = service.watchServers();
      await service.delete(plex.id);
      expect(beforeDelete(plex.id)).toBe(false);
    });
  });
});
