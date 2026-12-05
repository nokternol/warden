import { MetadataProviderType, metadataProviders } from '@server/database/schema';
/**
 * ProviderSettingsService tests — behaviour-only, real in-memory SQLite.
 *
 * Confirms: CRUD operations, apiKey redaction on list/create/update,
 * and full-record retrieval (unredacted) via findActiveByTypes.
 *
 * Run: vitest run --project server
 */
import type { AppConfig } from '@server/kernel/config';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { ValidationError } from '@server/kernel/errors';
import { DomainEventBus } from '@server/kernel/eventBus';
import { getChildLogger, keepOutOfLogs } from '@server/kernel/logger';
import { ProviderSettingsService } from '@server/modules/providers/providerSettingsService';
import { providerSettingsCollaborators } from '@tests/helpers/collaborators';
import { linesWritten } from '@tests/helpers/logLines';
import { serviceAt } from '@tests/helpers/providerAddress';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testConfig: AppConfig = {
  NODE_ENV: 'test',
  PORT: 5057,
  COMMIT_TAG: 'test',
  LOG_LEVEL: 'error',
  LOG_DIR: './config/logs',
  DB_PATH: ':memory:',
  DB_LOGGING: false,
  TRUST_PROXY: false,
  BYPASS_AUTH: false,
  TMDB_API_KEY: '',
  SESSION_SECRET: 'test-secret',
};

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
      url: 'https://api.tvmaze.com',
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
      url: 'http://tmdb1',
    });

    await expect(
      service.create({
        type: MetadataProviderType.TMDB,
        name: 'TMDB 2',
        url: 'http://tmdb2',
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
      url: 'http://tmdb1',
    });
    const inactive = await service.create({
      type: MetadataProviderType.TMDB,
      name: 'Spare TMDB',
      url: 'http://tmdb2',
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
      url: 'http://tmdb1',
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

  describe('the address as the owner typed it', () => {
    const typed = '  http://h:7878/ ';
    const stored = 'http://h:7878/api/v3';

    it('stores a new provider’s address without the spaces and slashes around it, then the type’s API path', async () => {
      const saved = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt(typed),
      });
      expect(saved.url).toBe(stored);
      expect((await service.findById(saved.id)).url).toBe(stored);
    });

    it('stores a changed address the same way', async () => {
      const saved = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt('http://old:7878'),
      });
      const updated = await service.update(saved.id, { url: typed });
      expect(updated.url).toBe(stored);
    });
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
      { type: MetadataProviderType.RADARR, url: 'http://h:7878' },
      { type: MetadataProviderType.PLEX, url: 'http://h:32400' },
    ])(
      'refuses to add a $type provider with a key a header cannot carry, saving nothing',
      async ({ type, url }) => {
        await expect(service.create({ ...draft, type, url, apiKey: CURLY })).rejects.toThrow(
          KEY_MESSAGE
        );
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

    it.each([
      {
        why: 'cannot be parsed',
        url: 'http://h:78a78',
        message:
          "This address can't be used. Check it is a full web address, like http://host:port.",
      },
      ...['localhost:7878', 'htp://h:7878', 'ftp://h:7878', 'http://'].map((url) => ({
        why: `is not a web address (${url})`,
        ...serviceAt(url),
        message:
          "This address can't be used. Check it is a full web address, like http://host:port.",
      })),
      {
        why: 'holds a username and password',
        url: 'http://owner:p4ss@h:7878',
        message: 'This address contains a username and password. Remove them from the address.',
      },
    ])(
      'refuses to add, or change a provider to, an address that $why',
      async ({ url, message }) => {
        await expect(service.create({ ...draft, url })).rejects.toThrow(message);
        expect(await service.list()).toEqual([]);
        const saved = await service.create(draft);
        await expect(service.update(saved.id, { url })).rejects.toThrow(message);
        expect((await service.findById(saved.id)).url).toBe('http://h:7878/api/v3');
      }
    );

    it('accepts a key with accented letters and a valid address', async () => {
      const saved = await service.create({ ...draft, apiKey: 'café' });
      expect((await service.findById(saved.id)).apiKey).toBe('café');
    });

    it('renames a provider whose saved key a header cannot carry, without checking the key', async () => {
      const [row] = await getDb()
        .insert(metadataProviders)
        .values({ ...draft, apiKey: CURLY })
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
      url: 'https://api.themoviedb.org',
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
});
