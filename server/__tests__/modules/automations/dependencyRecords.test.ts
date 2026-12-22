import { DataTypes, type Filter, RequestStatuses, RuleKeys } from '@contract/schemas';
import { automationRuns, MetadataProviderType } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus } from '@server/kernel/eventBus';
import { getChildLogger } from '@server/kernel/logger';
import { AutomationExecutor } from '@server/modules/automations/automationExecutor';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { AutomationService } from '@server/modules/automations/automationService';
import { findingsFor } from '@server/modules/media/filterReadiness';
import { LibraryCache } from '@server/modules/media/libraryCache';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import {
  PlexProvider,
  ProviderSettingsService,
  RadarrProvider,
  recordRefreshed,
  recordRefreshFailed,
} from '@server/modules/providers';
import { radarrMovie } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
/**
 * A destructive run does not act when a provider it depends on failed its last refresh or has
 * never refreshed (north-star belief 7); a non-destructive run proceeds. Nothing here judges a
 * run by how much it would affect.
 */
import {
  automationServiceCollaborators,
  executorCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { refreshCopies } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testConfig = appConfig();

const log = getChildLogger('dependencyRecords');

describe('runs and the refresh records they depend on', () => {
  let providerSettingsService: ProviderSettingsService;
  let automationService: AutomationService;
  let mediaQueryService: MediaQueryService;
  let radarrA: number;
  let radarrB: number;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    automationService = new AutomationService({ ...automationServiceCollaborators(db), db });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
    const tasks = { enabledTasks: ['deleteMovieWithFiles', 'triggerSearch'] };
    ({ id: radarrA } = await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr A',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'k',
      settings: tasks,
    }));
    ({ id: radarrB } = await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr B',
      ...serviceAt('http://localhost:7879'),
      apiKey: 'k',
    }));
    await refreshCopies(db, [
      { providerId: radarrA, name: 'Radarr A', rows: [radarrMovie({ id: 1, tmdbId: 100 })] },
      { providerId: radarrB, name: 'Radarr B', rows: [radarrMovie({ id: 9, tmdbId: 900 })] },
    ]);
    for (const id of [radarrA, radarrB]) await recordRefreshed(db, id, 'lists');
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  /** Runs an automation on `providerId` once, returning the run and what the task was handed. */
  async function runOnce(opts: {
    providerId: number;
    connection: RadarrProvider | PlexProvider;
    act: { mock: { calls: unknown[] } };
    taskId: string;
    include?: Filter[];
    exclude?: Filter[];
  }) {
    const db = getDb();
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(db),
      providerFactory: { create: () => opts.connection },
      libraryCache: new LibraryCache({ db, eventBus: new DomainEventBus() }),
    });
    const included = await mediaQueryService.create({
      name: 'Included',
      contentType: 'movie',
      filters: opts.include ?? [],
    });
    const queries: Array<{ queryId: number; role: 'include' | 'exclude' }> = [
      { queryId: included.id, role: 'include' },
    ];
    if (opts.exclude) {
      const excluded = await mediaQueryService.create({
        name: 'Excluded',
        contentType: 'movie',
        filters: opts.exclude,
      });
      queries.push({ queryId: excluded.id, role: 'exclude' });
    }
    const automation = await automationService.create({
      name: 'Under test',
      queries,
      providerId: opts.providerId,
      taskId: opts.taskId,
      schedule: '0 2 * * *',
    });
    await executor.execute(automation.id);
    const [run] = await db
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.automationId, automation.id));
    return { run, acted: opts.act.mock.calls.length > 0 };
  }

  function radarrConnection() {
    const connection = new RadarrProvider(
      { name: 'Radarr A', url: 'http://localhost:7878/api/v3', apiKey: 'k', settings: {} },
      log
    );
    const deleteMovies = vi
      .spyOn(connection, 'deleteMovies')
      .mockImplementation(
        async (ids) =>
          new Map<number, { outcome: 'done' }>(ids.map((id) => [id, { outcome: 'done' }]))
      );
    const search = vi.spyOn(connection, 'triggerMoviesSearch').mockResolvedValue(undefined);
    return { connection, deleteMovies, search };
  }

  it('skips a destructive Radarr run, naming the instance, while its own catalog refresh failed', async () => {
    await recordRefreshFailed(getDb(), radarrA, 'catalog', 'Radarr timed out');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
    });

    expect(acted).toBe(false);
    expect(run.status).toBe('skipped');
    expect(run.error).toMatch(/Radarr A/);
    expect(run.error).toMatch(/catalog/);
    expect(run.freshnessAsOf).toEqual(expect.any(Number));
    expect(JSON.parse(run.freshnessStale ?? '[]')).toContainEqual({
      provider: 'Radarr A',
      kind: 'catalog',
      failed: true,
    });
  });

  it('records how current the copy was on a run skipped for a filter problem', async () => {
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      include: [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: 999, id: 1 }],
        },
      ],
    });

    expect(acted).toBe(false);
    expect(run.status).toBe('skipped');
    expect(run.freshnessAsOf).toEqual(expect.any(Number));
    expect(JSON.parse(run.freshnessStale ?? 'null')).toEqual([]);
  });

  it('runs a non-destructive task while a catalog refresh it depends on failed', async () => {
    await recordRefreshFailed(getDb(), radarrA, 'catalog', 'Radarr timed out');
    const { connection, search } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: search,
      taskId: 'triggerSearch',
    });

    expect(acted).toBe(true);
    expect(run.status).toBe('success');
  });

  it("runs a destructive Radarr A task with no excludes while only Radarr B's catalog failed", async () => {
    await recordRefreshFailed(getDb(), radarrB, 'catalog', 'down');
    const { connection, deleteMovies } = radarrConnection();

    const { acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
    });

    expect(acted).toBe(true);
  });

  it("skips a destructive Radarr A run filtering an unqualified Radarr field, naming Radarr B, while B's catalog failed", async () => {
    await recordRefreshFailed(getDb(), radarrB, 'catalog', 'down');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      include: [{ ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true }],
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Radarr B/);
  });

  it('a run depends on the catalog of every instance its tags filter names', async () => {
    await recordRefreshFailed(getDb(), radarrB, 'catalog', 'down');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      include: [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [
            { providerId: radarrA, id: 1 },
            { providerId: radarrB, id: 1 },
          ],
        },
      ],
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Radarr B/);
  });

  it("skips a destructive Radarr A task with an exclude, naming Radarr B, while B's catalog failed", async () => {
    await recordRefreshFailed(getDb(), radarrB, 'catalog', 'down');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      exclude: [{ ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'nothing' }],
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Radarr B/);
  });

  it("skips a destructive Plex run, naming Radarr B, while B's catalog failed", async () => {
    const db = getDb();
    const { id: plexId } = await providerSettingsService.create({
      type: MetadataProviderType.PLEX,
      name: 'Plex',
      ...serviceAt('http://localhost:32400'),
      apiKey: 'token',
      settings: { enabledTasks: ['deleteFromLibrary'] },
    });
    await recordRefreshed(db, plexId, 'links');
    await recordRefreshed(db, plexId, 'facts');
    await recordRefreshFailed(db, radarrB, 'catalog', 'down');
    const connection = new PlexProvider(
      { name: 'Plex', url: 'http://localhost:32400', apiKey: 'token', settings: {} },
      log
    );
    const deleteFromLibrary = vi
      .spyOn(connection, 'deleteFromLibrary')
      .mockImplementation(
        async (ids) =>
          new Map<string, { outcome: 'done' }>(ids.map((key) => [key, { outcome: 'done' }]))
      );

    const { run, acted } = await runOnce({
      providerId: plexId,
      connection,
      act: deleteFromLibrary,
      taskId: 'deleteFromLibrary',
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Radarr B/);
  });

  it('skips a destructive run whose excluded query uses a Seerr rule while Seerr has no facts yet', async () => {
    await providerSettingsService.create({
      type: MetadataProviderType.SEERR,
      name: 'Seerr',
      ...serviceAt('http://localhost:5055'),
      apiKey: 'k',
    });
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      exclude: [
        {
          ruleKey: RuleKeys.requestStatus,
          dataType: DataTypes.string,
          value: RequestStatuses.approved,
        },
      ],
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Seerr/);
    expect(run.error).toMatch(/facts/);
  });

  it("runs a non-destructive automation on last-watched while Tautulli's facts refresh failed", async () => {
    const { id: tautulli } = await providerSettingsService.create({
      type: MetadataProviderType.TAUTULLI,
      name: 'Tautulli',
      ...serviceAt('http://localhost:8181'),
      apiKey: 'k',
    });
    await recordRefreshFailed(getDb(), tautulli, 'facts', 'Tautulli timed out');
    const { connection, search } = radarrConnection();

    const { run } = await runOnce({
      providerId: radarrA,
      connection,
      act: search,
      taskId: 'triggerSearch',
      include: [
        { ruleKey: RuleKeys.lastWatchedDaysAgo, dataType: DataTypes.range, value: { min: 30 } },
      ],
    });

    expect(run.status).toBe('success');
  });

  /** Active Plex and Jellyfin servers, both with refreshed links, supplying play count. */
  async function mediaServers() {
    const db = getDb();
    const { id: plex } = await providerSettingsService.create({
      type: MetadataProviderType.PLEX,
      name: 'Plex',
      ...serviceAt('http://localhost:32400'),
      apiKey: 'token',
    });
    const { id: jellyfin } = await providerSettingsService.create({
      type: MetadataProviderType.JELLYFIN,
      name: 'Jellyfin',
      ...serviceAt('http://localhost:8096'),
      apiKey: 'k',
      settings: { userId: 'u' },
    });
    for (const id of [plex, jellyfin]) await recordRefreshed(db, id, 'links');
    return { plex, jellyfin };
  }

  it('acts when a fact it filters on is still supplied by another refreshed provider', async () => {
    const { plex, jellyfin } = await mediaServers();
    await recordRefreshFailed(getDb(), plex, 'facts', 'Plex timed out');
    await recordRefreshed(getDb(), jellyfin, 'facts');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      exclude: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
    });

    expect(run.error).toBeNull();
    expect(acted).toBe(true);
  });

  it("runs a destructive Radarr A task filtering Radarr A's tag and a fact from another service while Radarr B's catalog failed", async () => {
    const { plex } = await mediaServers();
    await recordRefreshed(getDb(), plex, 'facts');
    await recordRefreshFailed(getDb(), radarrB, 'catalog', 'down');
    const { connection, deleteMovies } = radarrConnection();

    const { run } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      include: [
        {
          ruleKey: RuleKeys.tagIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: radarrA, id: 1 }],
        },
        { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true },
      ],
    });

    expect(run.error).toBeNull();
    expect(run.status).toBe('success');
  });

  it('skips, naming the fact and its suppliers, when no supplier of a fact it filters on is refreshed', async () => {
    const { plex } = await mediaServers();
    await recordRefreshFailed(getDb(), plex, 'facts', 'Plex timed out');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      exclude: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Watched/);
    expect(run.error).toMatch(/Plex/);
    expect(run.error).toMatch(/Jellyfin/);
  });

  it("acts on a catalog fact once the source refreshed, though a media server's facts refresh failed", async () => {
    const { plex } = await mediaServers();
    await recordRefreshFailed(getDb(), plex, 'facts', 'Plex timed out');
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      include: [
        { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 1900 } },
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ],
    });

    expect(run.error).toBeNull();
    expect(acted).toBe(true);
  });

  it("skips, as readiness calls the data incomplete, when a reporter's facts are fresh but its links failed", async () => {
    const { plex, jellyfin } = await mediaServers();
    await recordRefreshed(getDb(), plex, 'facts');
    await recordRefreshFailed(getDb(), plex, 'links', 'Plex timed out');
    await recordRefreshFailed(getDb(), jellyfin, 'facts', 'Jellyfin timed out');
    const { connection, deleteMovies } = radarrConnection();
    const exclude: Filter[] = [
      { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true },
    ];

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      exclude,
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Plex's links refresh failed/);
    const readiness = findingsFor(await filterReadinessOver(getDb()).readInputs(), {
      contentType: 'movie',
      filters: exclude,
    });
    expect(readiness.map((f) => [f.kind, f.ruleKey])).toEqual([['data-incomplete', 'watched']]);
  });

  it('skips a destructive run that depends on a provider never refreshed', async () => {
    await getDb().delete(automationRuns);
    await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr C',
      ...serviceAt('http://localhost:7880'),
      apiKey: 'k',
    });
    const { connection, deleteMovies } = radarrConnection();

    const { run, acted } = await runOnce({
      providerId: radarrA,
      connection,
      act: deleteMovies,
      taskId: 'deleteMovieWithFiles',
      exclude: [{ ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'nothing' }],
    });

    expect(acted).toBe(false);
    expect(run.error).toMatch(/Radarr C/);
    expect(run.error).toMatch(/not refreshed yet/);
  });
});
