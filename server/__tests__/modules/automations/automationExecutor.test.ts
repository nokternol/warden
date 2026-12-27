import { type ContentType, DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { type Scope, scope } from '@contract/scope';
import {
  automationRuns,
  automations,
  MetadataProviderType,
  mediaIdentity,
  mediaItems,
} from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus, type DomainEvents } from '@server/kernel/eventBus';
import { getChildLogger } from '@server/kernel/logger';
import { AutomationExecutor } from '@server/modules/automations/automationExecutor';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { AutomationScheduler } from '@server/modules/automations/automationScheduler';
import { AutomationService } from '@server/modules/automations/automationService';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import {
  type IProviderFactory,
  PlexProvider,
  ProviderSettingsService,
  type RadarrMovie,
  RadarrProvider,
  SonarrProvider,
  type SonarrSeries,
  TautulliProvider,
} from '@server/modules/providers';
import type { ProviderConfig } from '@server/modules/providers/connections/baseProviderConnection';
import type { ActuatorTargetId, ActuatorTask } from '@server/modules/providers/roles';
import type { TargetResult, TaskReport } from '@server/modules/providers/taskReport';
import { automation, mediaQueryRecord, providerTask } from '@tests/factories/anyProgram';
import { appConfig, metadataProvider } from '@tests/factories/serverOnly';
import {
  automationServiceCollaborators,
  executorCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { libraryCacheHolding, libraryCacheOver, seedFacts } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { radarrMovie, sonarrSeries } from '../../../../tests/factories/anyProgram';
import { server } from '../../../../tests/mocks/server';

const testConfig = appConfig();

/** A promise its test settles, so a run can be held until the test lets it finish. */
function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((onResolve) => {
    resolve = onResolve;
  });
  return { promise, resolve };
}

const RADARR_URL = 'http://localhost:7878';
const SONARR_URL = 'http://localhost:8989';

const mockConnectionLogger = getChildLogger('AutomationExecutorTestConnection');

const mockRadarrConfig: ProviderConfig = {
  name: 'Mock Radarr',
  url: RADARR_URL,
  apiKey: 'k',
  settings: {},
};

const mockSonarrConfig: ProviderConfig = {
  name: 'Mock Sonarr',
  url: SONARR_URL,
  apiKey: 'k',
  settings: {},
};

/**
 * A real `RadarrProvider` instance with its native fetch and action methods stubbed, so it
 * declares the real actuator tasks while its library and actions stay under the test's control.
 */
function radarrSource(
  movies: RadarrMovie[],
  actions: {
    unmonitorMovies?: (ids: number[]) => Promise<void>;
    triggerMoviesSearch?: (ids: number[]) => Promise<void>;
  } = {}
): RadarrProvider {
  const provider = new RadarrProvider(mockRadarrConfig, mockConnectionLogger);
  vi.spyOn(provider, 'getMovies').mockResolvedValue(movies);
  if (actions.unmonitorMovies) {
    vi.spyOn(provider, 'unmonitorMovies').mockImplementation(actions.unmonitorMovies);
  }
  if (actions.triggerMoviesSearch) {
    vi.spyOn(provider, 'triggerMoviesSearch').mockImplementation(actions.triggerMoviesSearch);
  }
  return provider;
}

/** The `SonarrProvider` counterpart to `radarrSource`. */
function sonarrSource(
  series: SonarrSeries[],
  actions: {
    unmonitorSeries?: (ids: number[]) => Promise<void>;
    triggerSeriesSearch?: (ids: number[]) => Promise<TaskReport>;
  } = {}
): SonarrProvider {
  const provider = new SonarrProvider(mockSonarrConfig, mockConnectionLogger);
  vi.spyOn(provider, 'getSeries').mockResolvedValue(series);
  if (actions.unmonitorSeries) {
    vi.spyOn(provider, 'unmonitorSeries').mockImplementation(actions.unmonitorSeries);
  }
  if (actions.triggerSeriesSearch) {
    vi.spyOn(provider, 'triggerSeriesSearch').mockImplementation(actions.triggerSeriesSearch);
  }
  return provider;
}

// ─── Fixtures ─────────────────────────────────────────────────────────────────

/** Connects a play-history provider and records an enrichment run, as a running install has. */
async function markEnrichmentLoaded(
  providerSettingsService: ProviderSettingsService,
  status: 'success' | 'error' = 'success'
) {
  const db = getDb();
  await providerSettingsService.create({
    type: MetadataProviderType.TAUTULLI,
    name: 'Tautulli',
    ...serviceAt('http://localhost:8181'),
    apiKey: 'k',
  });
  const [job] = await db
    .insert(automations)
    .values({
      name: 'Enrichment',
      kind: 'system',
      taskId: 'system:enrichment',
      schedule: '0 * * * *',
    })
    .returning();
  await db
    .insert(automationRuns)
    .values({ automationId: job.id, automationName: job.name, status, kind: 'system' });
}

async function seedRadarrProvider(providerSettingsService: ProviderSettingsService) {
  return providerSettingsService.create({
    type: MetadataProviderType.RADARR,
    name: 'Test Radarr',
    ...serviceAt(RADARR_URL),
    apiKey: 'test-api-key',
    settings: { enabledTasks: ['unmonitorMovie', 'triggerSearch', 'deleteMovieWithFiles'] },
  });
}

async function seedSonarrProvider(providerSettingsService: ProviderSettingsService) {
  return providerSettingsService.create({
    type: MetadataProviderType.SONARR,
    name: 'Test Sonarr',
    ...serviceAt(SONARR_URL),
    apiKey: 'test-api-key',
    settings: { enabledTasks: ['unmonitorSeries', 'triggerSearch', 'deleteSeriesWithFiles'] },
  });
}

async function seedMediaQuery(
  mediaQueryService: MediaQueryService,
  filters: Filter[] = [],
  contentType: ContentType = 'movie'
) {
  return mediaQueryService.create({ name: 'Test Query', contentType, filters });
}

async function seedAutomation(
  automationService: AutomationService,
  opts: { queryId: number; providerId: number; taskId: string; taskParameter?: string }
) {
  return automationService.create({
    name: 'Test Automation',
    queries: [{ queryId: opts.queryId, role: 'include' }],
    providerId: opts.providerId,
    taskId: opts.taskId,
    taskParameter: opts.taskParameter,
    schedule: '0 * * * *',
  });
}

async function seedSystemTask(taskId: string): Promise<number> {
  const db = getDb();
  const [row] = await db
    .insert(automations)
    .values({ name: `sys:${taskId}`, taskId, schedule: '0 * * * *', kind: 'system' })
    .returning();
  return row.id;
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('AutomationExecutor', () => {
  let automationService: AutomationService;
  let providerSettingsService: ProviderSettingsService;
  let mediaQueryService: MediaQueryService;
  let executor: AutomationExecutor;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    automationService = new AutomationService({ ...automationServiceCollaborators(db), db });
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
    executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      libraryCache: libraryCacheOver(providerSettingsService),
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
    });
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  // ─── SYSTEM: kind-based dispatch ──────────────────────────────────────────

  describe('SYSTEM — kind dispatch', () => {
    async function seedSystemAutomation(taskId: string): Promise<number> {
      const db = getDb();
      const [row] = await db
        .insert(automations)
        .values({ name: `sys:${taskId}`, taskId, schedule: '0 * * * *', kind: 'system' })
        .returning();
      return row.id;
    }

    it('runs the system task and records a success run with kind=system, without the provider path', async () => {
      const db = getDb();
      const run = vi.fn(async () => 0);
      const systemExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run },
      });
      const id = await seedSystemAutomation('system:identity-resolution');

      await systemExecutor.execute(id);

      expect(run).toHaveBeenCalledWith('system:identity-resolution', expect.any(Function));
      const runs = await db.select().from(automationRuns);
      expect(runs).toHaveLength(1);
      expect(runs[0].status).toBe('success');
      expect(runs[0].kind).toBe('system');
    });

    it('records the runner-reported changed count as itemCount, not a hardcoded 0', async () => {
      const db = getDb();
      const run = vi.fn(async () => 5);
      const systemExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run },
      });
      const id = await seedSystemAutomation('system:enrichment');

      await systemExecutor.execute(id);

      const runs = await db.select().from(automationRuns);
      expect(runs).toHaveLength(1);
      expect(runs[0].itemCount).toBe(5);
    });

    it('records no targeted items for a system run, whatever count its runner reports', async () => {
      const db = getDb();
      const automationRunService = new AutomationRunService({ db });
      const systemExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run: async () => 5 },
      });
      const id = await seedSystemAutomation('system:identity-resolution');

      await systemExecutor.execute(id);

      const [run] = await automationRunService.listRuns({ automationId: id });
      expect(await automationRunService.listRunItems(run.id)).toEqual({ data: [], total: 0 });
    });

    it('does not start a second run while a run for the same id is in flight', async () => {
      const db = getDb();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      const run = vi.fn(async () => {
        await gate;
        return 0;
      });
      const guardedExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run },
      });
      const id = await seedSystemAutomation('system:identity-resolution');

      const first = guardedExecutor.execute(id);
      const second = guardedExecutor.execute(id);
      release();
      await Promise.all([first, second]);

      expect(run).toHaveBeenCalledTimes(1);
      const runs = await db.select().from(automationRuns);
      expect(runs).toHaveLength(1);
    });
  });

  // ─── RADARR: unmonitorMovie ───────────────────────────────────────────────

  describe('RADARR — unmonitorMovie', () => {
    it('unmonitors each matched movie through the editor endpoint', async () => {
      const monitoredMovies = [
        radarrMovie({ id: 1, title: 'The Matrix', year: 1999, hasFile: true }),
        radarrMovie({ id: 2, title: 'Interstellar', year: 2014, hasFile: true }),
      ];

      const unmonitored: number[] = [];
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(monitoredMovies)),
        http.put(`${RADARR_URL}/api/v3/movie/editor`, async ({ request }) => {
          const body = (await request.json()) as { movieIds: number[]; monitored: boolean };
          if (body.monitored === false) unmonitored.push(...body.movieIds);
          return HttpResponse.json([]);
        })
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      await executor.execute(automation.id);

      expect(unmonitored).toEqual(expect.arrayContaining([1, 2]));
      expect(unmonitored).toHaveLength(2);
    });

    it('applies query filters before executing the task', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'The Matrix', year: 1999, hasFile: true }),
        radarrMovie({ id: 2, title: 'Inception', year: 2010, hasFile: false }),
      ];

      const unmonitored: number[] = [];
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies)),
        http.put(`${RADARR_URL}/api/v3/movie/editor`, async ({ request }) => {
          const body = (await request.json()) as { movieIds: number[]; monitored: boolean };
          if (body.monitored === false) unmonitored.push(...body.movieIds);
          return HttpResponse.json([]);
        })
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      await executor.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });

    it('applies boolean hasFile:true filter (native boolean, not string)', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'The Matrix', year: 1999, hasFile: true }),
        radarrMovie({ id: 2, title: 'Inception', year: 2010, hasFile: false }),
      ];

      const unmonitored: number[] = [];
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies)),
        http.put(`${RADARR_URL}/api/v3/movie/editor`, async ({ request }) => {
          const body = (await request.json()) as { movieIds: number[]; monitored: boolean };
          if (body.monitored === false) unmonitored.push(...body.movieIds);
          return HttpResponse.json([]);
        })
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      await executor.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });

    it('records a successful run with the item count', async () => {
      const movies = [radarrMovie({ id: 1, title: 'The Matrix', year: 1999 })];

      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies)),
        http.put(`${RADARR_URL}/api/v3/movie/editor`, () => HttpResponse.json([]))
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      await executor.execute(automation.id);

      const updated = await automationService.list();
      const dto = updated.find((a) => a.id === automation.id)!;
      expect(dto.lastRun).toBeDefined();
      expect(dto.lastRun!.status).toBe('success');
      expect(dto.lastRun!.itemCount).toBe(1);
    });

    it('records an error run when the provider call fails', async () => {
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => new HttpResponse(null, { status: 500 }))
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      await executor.execute(automation.id);

      const updated = await automationService.list();
      const dto = updated.find((a) => a.id === automation.id)!;
      expect(dto.lastRun).toBeDefined();
      expect(dto.lastRun!.status).toBe('error');
    });
  });

  // ─── Enablement enforcement at run time ───────────────────────────────────

  describe('per-instance enablement enforcement', () => {
    it('records an error run for a task no longer enabled on the instance, without calling the provider', async () => {
      let movieEndpointHit = false;
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => {
          movieEndpointHit = true;
          return HttpResponse.json([radarrMovie({ id: 1, title: 'A', hasFile: true })]);
        }),
        http.put(`${RADARR_URL}/api/v3/movie/editor`, () => HttpResponse.json([]))
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      // The task was enabled at create time; the operator later disables it.
      await providerSettingsService.update(provider.id, { settings: { enabledTasks: [] } });

      await executor.execute(automation.id);

      const [dto] = await automationService.list();
      expect(dto.lastRun!.status).toBe('error');
      expect(dto.lastRun!.error).toMatch(/not enabled/i);
      expect(movieEndpointHit).toBe(false);
    });

    it('records an error run for a task Warden no longer offers, without calling the provider', async () => {
      let editorHit = false;
      server.use(
        http.put(`${RADARR_URL}/api/v3/movie/editor`, () => {
          editorHit = true;
          return HttpResponse.json([]);
        })
      );
      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      // The task was offered at save time; the scope declaration later defers it.
      const deferringUnmonitor: Scope = {
        deferred: {
          ...scope.deferred,
          tasks: [{ providerType: 'RADARR', taskId: 'unmonitorMovie' }],
        },
      };
      const deferringExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        scope: deferringUnmonitor,
        automationService,
        automationRunService: new AutomationRunService({ db: getDb() }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
      });

      await deferringExecutor.execute(automation.id);

      const [dto] = await automationService.list();
      expect(dto.lastRun!.status).toBe('error');
      expect(dto.lastRun!.error).toMatch(/not offered/i);
      expect(editorHit).toBe(false);
    });
  });

  // ─── RADARR: triggerSearch ────────────────────────────────────────────────

  describe('RADARR — triggerSearch', () => {
    it('posts MoviesSearch command with all matched movie IDs', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'The Matrix', year: 1999, hasFile: false }),
        radarrMovie({ id: 2, title: 'Interstellar', year: 2014, hasFile: false }),
      ];

      let commandBody: unknown = null;
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies)),
        http.post(`${RADARR_URL}/api/v3/command`, async ({ request }) => {
          commandBody = await request.json();
          return HttpResponse.json({ id: 1 });
        })
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'triggerSearch',
      });

      await executor.execute(automation.id);

      expect(commandBody).toEqual({ name: 'MoviesSearch', movieIds: [1, 2] });
    });

    it('records success with the matched item count', async () => {
      const movies = [radarrMovie({ id: 3, title: 'Dune', year: 2021, hasFile: false })];

      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies)),
        http.post(`${RADARR_URL}/api/v3/command`, () => HttpResponse.json({ id: 1 }))
      );

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'triggerSearch',
      });

      await executor.execute(automation.id);

      const [dto] = await automationService.list();
      expect(dto.lastRun!.status).toBe('success');
      expect(dto.lastRun!.itemCount).toBe(1);
    });
  });

  // ─── SONARR: unmonitorSeries ──────────────────────────────────────────────

  describe('SONARR — unmonitorSeries', () => {
    it('unmonitors each matched series through the editor endpoint', async () => {
      const seriesList = [
        sonarrSeries({ id: 1, title: 'Breaking Bad', year: 2008, status: 'ended' }),
        sonarrSeries({ id: 2, title: 'The Wire', year: 2002, status: 'ended' }),
      ];

      const unmonitored: number[] = [];
      server.use(
        http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(seriesList)),
        http.put(`${SONARR_URL}/api/v3/series/editor`, async ({ request }) => {
          const body = (await request.json()) as { seriesIds: number[]; monitored: boolean };
          if (body.monitored === false) unmonitored.push(...body.seriesIds);
          return HttpResponse.json([]);
        })
      );

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [], 'series');
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorSeries',
      });

      await executor.execute(automation.id);

      expect(unmonitored).toEqual(expect.arrayContaining([1, 2]));
      expect(unmonitored).toHaveLength(2);
    });

    it('applies query filters before unmonitoring', async () => {
      const seriesList = [
        sonarrSeries({ id: 1, title: 'Breaking Bad', year: 2008, status: 'ended' }),
        sonarrSeries({ id: 2, title: 'Ongoing Show', year: 2020, status: 'continuing' }),
      ];

      const unmonitored: number[] = [];
      server.use(
        http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(seriesList)),
        http.put(`${SONARR_URL}/api/v3/series/editor`, async ({ request }) => {
          const body = (await request.json()) as { seriesIds: number[]; monitored: boolean };
          if (body.monitored === false) unmonitored.push(...body.seriesIds);
          return HttpResponse.json([]);
        })
      );

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(
        mediaQueryService,
        [{ ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'ended' }],
        'series'
      );
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorSeries',
      });

      await executor.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });

    it('applies boolean monitored:false filter (native boolean, not string)', async () => {
      const seriesList = [
        sonarrSeries({ id: 1, title: 'Breaking Bad', year: 2008, monitored: false }),
        sonarrSeries({ id: 2, title: 'Ongoing Show', year: 2020, monitored: true }),
      ];

      const unmonitored: number[] = [];
      server.use(
        http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(seriesList)),
        http.put(`${SONARR_URL}/api/v3/series/editor`, async ({ request }) => {
          const body = (await request.json()) as { seriesIds: number[]; monitored: boolean };
          if (body.monitored === false) unmonitored.push(...body.seriesIds);
          return HttpResponse.json([]);
        })
      );

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(
        mediaQueryService,
        [{ ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: false }],
        'series'
      );
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorSeries',
      });

      await executor.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });

    it('records a successful run with the item count', async () => {
      const seriesList = [
        sonarrSeries({ id: 1, title: 'Breaking Bad', year: 2008, status: 'ended' }),
      ];

      server.use(
        http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(seriesList)),
        http.put(`${SONARR_URL}/api/v3/series/editor`, () => HttpResponse.json([]))
      );

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [], 'series');
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorSeries',
      });

      await executor.execute(automation.id);

      const [dto] = await automationService.list();
      expect(dto.lastRun!.status).toBe('success');
      expect(dto.lastRun!.itemCount).toBe(1);
    });
  });

  // ─── SONARR: triggerSearch ────────────────────────────────────────────────

  describe('SONARR — triggerSearch', () => {
    it('posts SeriesSearch command for each matched series ID', async () => {
      const seriesList = [
        sonarrSeries({ id: 1, title: 'Breaking Bad', year: 2008, status: 'ended' }),
        sonarrSeries({ id: 2, title: 'The Wire', year: 2002, status: 'ended' }),
      ];

      const commandBodies: unknown[] = [];
      server.use(
        http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(seriesList)),
        http.post(`${SONARR_URL}/api/v3/command`, async ({ request }) => {
          commandBodies.push(await request.json());
          return HttpResponse.json({ id: 1 });
        })
      );

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [], 'series');
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'triggerSearch',
      });

      await executor.execute(automation.id);

      expect(commandBodies).toHaveLength(2);
      expect(commandBodies).toEqual(
        expect.arrayContaining([
          { name: 'SeriesSearch', seriesId: 1 },
          { name: 'SeriesSearch', seriesId: 2 },
        ])
      );
    });

    it('records success with the matched item count', async () => {
      const seriesList = [
        sonarrSeries({ id: 5, title: 'Severance', year: 2022, status: 'continuing' }),
      ];

      server.use(
        http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(seriesList)),
        http.post(`${SONARR_URL}/api/v3/command`, () => HttpResponse.json({ id: 1 }))
      );

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [], 'series');
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'triggerSearch',
      });

      await executor.execute(automation.id);

      const [dto] = await automationService.list();
      expect(dto.lastRun!.status).toBe('success');
      expect(dto.lastRun!.itemCount).toBe(1);
    });
  });

  // ─── Injected factory ────────────────────────────────────────────────────

  describe('injected ProviderFactory', () => {
    it('calls factory.create() and executes the task — no HTTP stub needed', async () => {
      const movies = [radarrMovie({ id: 10, tmdbId: 1010, title: 'Dune', year: 2021 })];
      const unmonitored: number[] = [];

      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });

      const mockFactory: IProviderFactory = { create: () => mockRadarr };

      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      const executorWithFactory = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });

      await executorWithFactory.execute(automation.id);

      expect(unmonitored).toEqual([10]);
    });

    it('routes factory.create() to the correct provider type for Sonarr', async () => {
      const seriesList = [sonarrSeries({ id: 5, title: 'The Wire', year: 2002 })];
      const unmonitored: number[] = [];

      const mockSonarr = sonarrSource(seriesList, {
        unmonitorSeries: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerSeriesSearch: async (ids) =>
          new Map<number, { outcome: 'done' }>(ids.map((id) => [id, { outcome: 'done' }])),
      });

      const mockFactory: IProviderFactory = { create: () => mockSonarr };

      const provider = await seedSonarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, [], 'series');
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorSeries',
      });

      const executorWithFactory = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });

      await executorWithFactory.execute(automation.id);

      expect(unmonitored).toEqual([5]);
    });
  });

  // ─── Legacy path removal ─────────────────────────────────────────────────

  describe('legacy path removal', () => {
    it('records error when queries is empty even if a legacy query field is defined', async () => {
      const movies = [radarrMovie({ id: 7, title: 'Dune', year: 2021 })];
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (_: number[]) => {},
      });

      const createRun = vi.fn(async () => ({ id: 1, ranAt: new Date().toISOString() }));
      const mockAutomationService = {
        getById: async () =>
          automation({
            id: 99,
            name: 'Legacy Path Test',
            queries: [],
            query: { id: 1, name: 'Q', contentType: 'movie' },
            provider: { id: 1, name: 'Radarr', type: 'RADARR' },
            taskId: 'unmonitorMovie',
            schedule: '0 * * * *',
          }),
      };

      const mockMediaQueryService = {
        getById: async () => mediaQueryRecord({ id: 1, name: 'Q', contentType: 'movie' }),
      };

      const mockProviderSettingsService = {
        findById: async () =>
          metadataProvider({
            id: 1,
            type: MetadataProviderType.RADARR,
            name: 'Radarr',
            url: 'http://localhost:7878',
            apiKey: null,
            settings: { enabledTasks: ['unmonitorMovie'] },
          }),
      };

      const legacyExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService: mockAutomationService as unknown as AutomationService,
        mediaQueryService: mockMediaQueryService as unknown as MediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerSettingsService: mockProviderSettingsService as unknown as ProviderSettingsService,
        libraryCache: libraryCacheOver(
          mockProviderSettingsService as unknown as ProviderSettingsService,
          { create: () => mockRadarr }
        ),
        providerFactory: { create: () => mockRadarr },
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun,
        } as unknown as AutomationRunService,
      });

      await legacyExecutor.execute(99);

      expect(createRun).toHaveBeenCalledWith(
        expect.objectContaining({
          automationId: 99,
          status: 'error',
          error: expect.stringMatching(/no queries/i),
        })
      );
    });
  });

  // ─── contentType discriminator ───────────────────────────────────────────

  describe('contentType discriminator', () => {
    it('routes to the movie path when query.contentType is "movie"', async () => {
      // The first provider row: id 1, the instance the mocks below name.
      await seedRadarrProvider(providerSettingsService);
      const movies = [radarrMovie({ id: 7, title: 'Dune', year: 2021 })];
      const unmonitored: number[] = [];

      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });

      const mockFactory: IProviderFactory = { create: () => mockRadarr };

      const mockAutomationService = {
        getById: async () =>
          automation({
            id: 99,
            name: 'Discriminator Test',
            queries: [{ queryId: 1, role: 'include' as const, sortOrder: 0 }],
            query: { id: 1, name: 'Q', contentType: 'movie' },
            provider: { id: 1, name: 'Radarr', type: 'RADARR' },
            taskId: 'unmonitorMovie',
            schedule: '0 * * * *',
          }),
      };

      const mockMediaQueryService = {
        getById: async () => mediaQueryRecord({ id: 1, name: 'Q', contentType: 'movie' }),
      };

      const mockProviderSettingsService = {
        findById: async () =>
          metadataProvider({
            id: 1,
            type: MetadataProviderType.RADARR,
            name: 'Radarr',
            url: 'http://localhost:7878',
            apiKey: null,
            settings: { enabledTasks: ['unmonitorMovie'] },
          }),
      };

      const executorWithMocks = new AutomationExecutor({
        ...executorCollaborators(),
        automationService: mockAutomationService as unknown as AutomationService,
        mediaQueryService: mockMediaQueryService as unknown as MediaQueryService,
        // The provider settings are mocked, so readiness judges against the same instance.
        filterReadiness: {
          readInputs: async () => ({
            providers: [{ id: 1, type: MetadataProviderType.RADARR }],
            library: {
              providers: [{ id: 1, name: 'Radarr', type: MetadataProviderType.RADARR }],
              records: [],
            },
          }),
        },
        providerSettingsService: mockProviderSettingsService as unknown as ProviderSettingsService,
        libraryCache: libraryCacheHolding([{ providerId: 1, rows: movies }]),
        providerFactory: mockFactory,
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });

      await executorWithMocks.execute(99);

      expect(unmonitored).toEqual([7]);
    });
  });

  // ─── Tier 2 enrichment filtering ─────────────────────────────────────────

  describe('Tier 2 enrichment — watched filter uses tautulliPlayCount from DB', () => {
    beforeEach(() => markEnrichmentLoaded(providerSettingsService));

    it('only executes task on movies whose enrichment row shows playCount > 0', async () => {
      const db = getDb();

      const movies = [
        radarrMovie({ id: 1, title: 'Watched Movie', hasFile: true }),
        radarrMovie({ id: 2, title: 'Unwatched Movie', hasFile: true }),
      ];

      const provider = await seedRadarrProvider(providerSettingsService);

      // Seed movie 1's title + a media_item copy + enrichment (playCount=3)
      const [identity] = await db
        .insert(mediaIdentity)
        .values({ contentType: 'movie', tmdbId: movies[0].tmdbId })
        .returning();
      await db
        .insert(mediaItems)
        .values({ providerId: provider.id, externalId: 1, mediaIdentityId: identity.id });
      await seedFacts(db, identity.id, { playCount: 3 });

      const unmonitored: number[] = [];
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });
      const mockFactory: IProviderFactory = { create: () => mockRadarr };

      const query = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true },
      ]);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      const enrichedExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
      });

      await enrichedExecutor.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });
  });

  describe('Tier 2 enrichment — trusting the data', () => {
    async function watchedAutomation(valuesHeldBy: 'movie' | 'series' = 'movie') {
      const db = getDb();
      const provider = await seedRadarrProvider(providerSettingsService);
      const [identity] = await db
        .insert(mediaIdentity)
        .values({ contentType: valuesHeldBy })
        .returning();
      await seedFacts(db, identity.id, { playCount: 3 });
      const query = await mediaQueryService.create({
        name: 'Unwatched',
        contentType: 'movie',
        filters: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false }],
      });
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });
      const providerFactory = {
        create: () =>
          radarrSource([], {
            unmonitorMovies: async () => {},
            triggerMoviesSearch: async () => {},
          }),
      };
      const runner = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, providerFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory,
      });
      await runner.execute(automation.id);
      const [run] = await new AutomationRunService({ db }).listRuns({
        automationId: automation.id,
      });
      return run;
    }

    it('runs once enrichment has finished and values exist', async () => {
      await markEnrichmentLoaded(providerSettingsService);
      const run = await watchedAutomation();
      expect(run.status).toBe('success');
    });
  });

  describe('Tier 2 enrichment — lastWatchedDaysAgo filter uses lastWatchedAt from DB', () => {
    beforeEach(() => markEnrichmentLoaded(providerSettingsService));

    it('only executes task on movies whose enrichment row shows lastPlayed >= N days ago', async () => {
      const db = getDb();
      const tenDaysAgoUnix = Math.floor((Date.now() - 10 * 86_400_000) / 1000);

      const movies = [
        radarrMovie({ id: 10, tmdbId: 1010, title: 'Old Play', hasFile: true }),
        radarrMovie({ id: 11, tmdbId: 1011, title: 'Recent Play', hasFile: true }),
        radarrMovie({ id: 12, tmdbId: 1012, title: 'Never Played', hasFile: true }),
      ];

      const provider = await seedRadarrProvider(providerSettingsService);

      const [id10] = await db
        .insert(mediaIdentity)
        .values({ contentType: 'movie', tmdbId: 1010 })
        .returning();
      await db
        .insert(mediaItems)
        .values({ providerId: provider.id, externalId: 10, mediaIdentityId: id10.id });
      await seedFacts(db, id10.id, {
        lastWatchedAt: new Date(tenDaysAgoUnix * 1000).toISOString(),
      });

      const twoDaysAgoUnix = Math.floor((Date.now() - 2 * 86_400_000) / 1000);
      const [id11] = await db
        .insert(mediaIdentity)
        .values({ contentType: 'movie', tmdbId: 1011 })
        .returning();
      await db
        .insert(mediaItems)
        .values({ providerId: provider.id, externalId: 11, mediaIdentityId: id11.id });
      await seedFacts(db, id11.id, {
        lastWatchedAt: new Date(twoDaysAgoUnix * 1000).toISOString(),
      });

      const unmonitored: number[] = [];
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });
      const mockFactory: IProviderFactory = { create: () => mockRadarr };

      const query = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.lastWatchedDaysAgo, dataType: DataTypes.range, value: { min: 7 } },
      ]);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      const enrichedExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
      });

      await enrichedExecutor.execute(automation.id);

      expect(unmonitored).toEqual([10]);
    });
  });

  // ─── Tier 2 enrichment — shows ───────────────────────────────────────────

  describe('Tier 2 enrichment — watched filter on shows uses enrichment DB (mergeShowEnrichment)', () => {
    beforeEach(() => markEnrichmentLoaded(providerSettingsService));

    it('only executes task on shows whose enrichment row shows playCount > 0', async () => {
      const db = getDb();

      const seriesList = [
        sonarrSeries({ id: 1, title: 'Watched Show', status: 'ended' }),
        sonarrSeries({ id: 2, title: 'Unwatched Show', status: 'ended' }),
      ];

      const provider = await seedSonarrProvider(providerSettingsService);

      // Seed series 1's title + a media_item copy + enrichment (playCount=5)
      const [identity] = await db
        .insert(mediaIdentity)
        .values({ contentType: 'series', tvdbId: seriesList[0].tvdbId })
        .returning();
      await db
        .insert(mediaItems)
        .values({ providerId: provider.id, externalId: 1, mediaIdentityId: identity.id });
      await seedFacts(db, identity.id, { playCount: 5 });

      const unmonitored: number[] = [];
      const mockSonarr = sonarrSource(seriesList, {
        unmonitorSeries: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerSeriesSearch: async (ids) =>
          new Map<number, { outcome: 'done' }>(ids.map((id) => [id, { outcome: 'done' }])),
      });
      const mockFactory: IProviderFactory = { create: () => mockSonarr };
      const query = await seedMediaQuery(
        mediaQueryService,
        [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
        'series'
      );
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorSeries',
      });

      const enrichedExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
      });

      await enrichedExecutor.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });
  });

  // ─── Combination model ───────────────────────────────────────────────────

  describe('CombinationModel — multiple included queries', () => {
    it('executes task only on items surviving include-minus-exclude (difference semantics)', async () => {
      // Movie 1: hasFile:true,  qualityProfileId:10 → include set only → survives
      // Movie 2: hasFile:false, qualityProfileId:10 → neither set
      // Movie 3: hasFile:true,  qualityProfileId:20 → in include AND exclude → excluded
      // Expected: task fires only on movie 1
      const movies = [
        radarrMovie({ id: 1, title: 'Keep', hasFile: true, qualityProfileId: 10 }),
        radarrMovie({ id: 2, title: 'Skip', hasFile: false, qualityProfileId: 10 }),
        radarrMovie({ id: 3, title: 'Remove', hasFile: true, qualityProfileId: 20 }),
      ];

      const unmonitored: number[] = [];
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });
      const mockFactory: IProviderFactory = { create: () => mockRadarr };

      const provider = await seedRadarrProvider(providerSettingsService);
      // include: all hasFile:true movies → [1, 3]
      const includeQuery = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      // exclude: qualityProfileId 20 → [3]
      const excludeQuery = await seedMediaQuery(mediaQueryService, [
        {
          ruleKey: RuleKeys.qualityProfileIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: provider.id, id: 20 }],
        },
      ]);

      const automation = await automationService.create({
        name: 'Difference Test',
        queries: [
          { queryId: includeQuery.id, role: 'include' },
          { queryId: excludeQuery.id, role: 'exclude' },
        ],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      const executorWithFactory = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });

      await executorWithFactory.execute(automation.id);

      expect(unmonitored).toEqual([1]);
    });

    it('executes task on the union of two non-overlapping included query results', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'A', hasFile: true }),
        radarrMovie({ id: 2, title: 'B', hasFile: false }),
        radarrMovie({ id: 3, title: 'C', hasFile: true }),
      ];

      const unmonitored: number[] = [];
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });
      const mockFactory: IProviderFactory = { create: () => mockRadarr };

      const provider = await seedRadarrProvider(providerSettingsService);
      // Query A: only hasFile:true → movies 1 and 3
      const queryA = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      // Query B: only hasFile:false → movie 2
      const queryB = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
      ]);

      const automation = await automationService.create({
        name: 'Multi-include',
        queries: [
          { queryId: queryA.id, role: 'include' },
          { queryId: queryB.id, role: 'include' },
        ],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      const executorWithFactory = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, mockFactory),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });

      await executorWithFactory.execute(automation.id);

      expect(new Set(unmonitored)).toEqual(new Set([1, 2, 3]));
    });
  });

  // ─── The check: what a saved automation's run would act on ───────────────

  describe("readiness — the count of what an automation's run would act on", () => {
    function countingExecutor(movies: RadarrMovie[]) {
      return new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, {
          create: () => radarrSource(movies),
        }),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: { create: () => radarrSource(movies) },
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });
    }

    it('subtracts an excluded query from the count, as a run does', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'Keep', hasFile: true, qualityProfileId: 10 }),
        radarrMovie({ id: 2, title: 'Skip', hasFile: false, qualityProfileId: 10 }),
        radarrMovie({ id: 3, title: 'Remove', hasFile: true, qualityProfileId: 20 }),
      ];
      const provider = await seedRadarrProvider(providerSettingsService);
      const onDisk = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      const profile20 = await seedMediaQuery(mediaQueryService, [
        {
          ruleKey: RuleKeys.qualityProfileIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: provider.id, id: 20 }],
        },
      ]);
      const automation = await automationService.create({
        name: 'Difference',
        queries: [
          { queryId: onDisk.id, role: 'include' },
          { queryId: profile20.id, role: 'exclude' },
        ],
        providerId: provider.id,
        taskId: 'deleteMovieWithFiles',
        schedule: '0 * * * *',
      });

      const readiness = await countingExecutor(movies).readiness(automation.id);

      expect(readiness).toMatchObject({ count: 1, contentType: 'movie' });
    });

    it('counts the union of two included queries, as a run does', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'A', hasFile: true }),
        radarrMovie({ id: 2, title: 'B', hasFile: false }),
        radarrMovie({ id: 3, title: 'C', hasFile: true }),
      ];
      const provider = await seedRadarrProvider(providerSettingsService);
      const onDisk = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      const missing = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
      ]);
      const automation = await automationService.create({
        name: 'Union',
        queries: [
          { queryId: onDisk.id, role: 'include' },
          { queryId: missing.id, role: 'include' },
        ],
        providerId: provider.id,
        taskId: 'deleteMovieWithFiles',
        schedule: '0 * * * *',
      });

      const readiness = await countingExecutor(movies).readiness(automation.id);

      expect(readiness.count).toBe(3);
    });

    it('never runs the task and records no run', async () => {
      const db = getDb();
      const radarr = radarrSource([radarrMovie({ id: 1, title: 'Alien', hasFile: true })]);
      const deleteMovies = vi
        .spyOn(radarr, 'deleteMovies')
        .mockImplementation(
          async (ids) =>
            new Map<number, { outcome: 'done' }>(ids.map((id) => [id, { outcome: 'done' }]))
        );
      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'deleteMovieWithFiles',
      });
      const checkingExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, { create: () => radarr }),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: { create: () => radarr },
        automationRunService: new AutomationRunService({ db }),
      });

      await checkingExecutor.readiness(automation.id);

      expect(deleteMovies).not.toHaveBeenCalled();
      expect(await db.select().from(automationRuns)).toHaveLength(0);
    });
  });

  // ─── Matches: what an automation would act on now ────────────────────────

  describe('matches — what an automation would act on now', () => {
    async function matchingAutomation(movies: RadarrMovie[]) {
      const radarr = radarrSource(movies, { unmonitorMovies: async () => undefined });
      const automationRunService = new AutomationRunService({ db: getDb() });
      const matchingExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, { create: () => radarr }),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: { create: () => radarr },
      });
      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });
      return { executor: matchingExecutor, automationRunService, automation };
    }

    it('are the titles its run records, by title and year', async () => {
      // Radarr renamed this film after Warden first recorded its title.
      await getDb()
        .insert(mediaIdentity)
        .values({ contentType: 'movie', tmdbId: 348, title: 'Alien', year: 1979 });
      const { executor, automationRunService, automation } = await matchingAutomation([
        radarrMovie({ id: 1, tmdbId: 348, title: "Alien (Director's Cut)", year: 1979 }),
        radarrMovie({ id: 2, tmdbId: 562, title: 'Die Hard', year: 1988 }),
      ]);

      const matches = await executor.matches(automation.id, {});
      await executor.execute(automation.id);

      const [run] = await automationRunService.listRuns({ automationId: automation.id });
      const recorded = await automationRunService.listRunItems(run.id);
      const named = ({ title, year }: { title: string | null; year: number | null }) => ({
        title,
        year,
      });
      expect(matches.data.map(named)).toEqual([
        { title: 'Alien', year: 1979 },
        { title: 'Die Hard', year: 1988 },
      ]);
      expect(matches.data.map(named)).toEqual(recorded.data.map(named));
    });

    it('come a page at a time, in title order', async () => {
      const { executor, automation } = await matchingAutomation([
        radarrMovie({ id: 1, tmdbId: 101, title: 'Ronin' }),
        radarrMovie({ id: 2, tmdbId: 102, title: 'Alien' }),
        radarrMovie({ id: 3, tmdbId: 103, title: 'Heat' }),
      ]);

      const first = await executor.matches(automation.id, { limit: 2, offset: 0 });
      const second = await executor.matches(automation.id, { limit: 2, offset: 2 });

      expect([...first.data, ...second.data].map((m) => m.title)).toEqual([
        'Alien',
        'Heat',
        'Ronin',
      ]);
      expect(first.data).toHaveLength(2);
      expect([first.total, second.total]).toEqual([3, 3]);
    });

    it('say how current the copy they come from is', async () => {
      const { executor, automation } = await matchingAutomation([
        radarrMovie({ id: 1, tmdbId: 101, title: 'Heat' }),
      ]);

      const matches = await executor.matches(automation.id, {});

      expect(matches.records).toContainEqual(
        expect.objectContaining({ kind: 'catalog', refreshedAt: expect.any(Number) })
      );
    });
  });

  // ─── Provider creation hoist ─────────────────────────────────────────────

  describe('provider creation hoist', () => {
    it('calls factory.create() exactly once even with two included queries', async () => {
      const movies = [
        radarrMovie({ id: 1, title: 'A', hasFile: true }),
        radarrMovie({ id: 2, title: 'B', hasFile: false }),
      ];
      const unmonitored: number[] = [];
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies: async (ids: number[]) => {
          unmonitored.push(...ids);
        },
        triggerMoviesSearch: async () => {},
      });

      const createSpy = vi.fn().mockReturnValue(mockRadarr);
      const mockFactory: IProviderFactory = { create: createSpy };

      const provider = await seedRadarrProvider(providerSettingsService);
      const queryA = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ]);
      const queryB = await seedMediaQuery(mediaQueryService, [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
      ]);

      const automation = await automationService.create({
        name: 'Hoist Test',
        queries: [
          { queryId: queryA.id, role: 'include' },
          { queryId: queryB.id, role: 'include' },
        ],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      const hoistExecutor = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        // The library is read through its own connection, so only the executor's calls are counted.
        libraryCache: libraryCacheOver(providerSettingsService, { create: () => mockRadarr }),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: mockFactory,
        automationRunService: {
          beginRun: async () => ({ id: 1 }),
          finishRun: async () => ({ id: 1, ranAt: new Date().toISOString() }),
          createRun: vi.fn(),
        } as unknown as AutomationRunService,
      });

      await hoistExecutor.execute(automation.id);

      expect(createSpy).toHaveBeenCalledTimes(1);
    });
  });

  // ─── Domain events: run:started ──────────────────────────────────────────

  describe('domain events — run:started', () => {
    it('emits run:started with automation metadata before the run body runs', async () => {
      const db = getDb();
      const bus = new DomainEventBus();
      const started: DomainEvents['run:started'][] = [];
      bus.on('run:started', (p) => started.push(p));

      let firedBeforeBody = false;
      const run = vi.fn(async () => {
        firedBeforeBody = started.length === 1;
        return 0;
      });

      const ex = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run },
        eventBus: bus,
      });
      const id = await seedSystemTask('system:enrichment');

      await ex.execute(id);

      expect(started).toHaveLength(1);
      expect(started[0]).toMatchObject({
        automationId: id,
        kind: 'system',
        taskId: 'system:enrichment',
      });
      expect(started[0].startedAt).toBeInstanceOf(Date);
      expect(firedBeforeBody).toBe(true);
    });
  });

  // ─── Domain events: run:completed (success) ──────────────────────────────

  describe('domain events — run:completed', () => {
    it('emits run:completed post-commit carrying the persisted run id and ranAt', async () => {
      const db = getDb();
      const bus = new DomainEventBus();
      const completed: DomainEvents['run:completed'][] = [];
      bus.on('run:completed', (p) => completed.push(p));

      const ex = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run: vi.fn(async () => 3) },
        eventBus: bus,
      });
      const id = await seedSystemTask('system:enrichment');

      await ex.execute(id);

      expect(completed).toHaveLength(1);
      const [row] = await db.select().from(automationRuns);
      expect(completed[0].runId).toBe(row.id);
      expect(completed[0].ranAt.getTime()).toBe(row.ranAt.getTime());
      expect(completed[0]).toMatchObject({
        automationId: id,
        kind: 'system',
        status: 'success',
        itemCount: 3,
      });
      expect(completed[0].finishedAt).toBeInstanceOf(Date);
    });
  });

  // ─── Domain events: run:completed (failure) ──────────────────────────────

  describe('domain events — run:completed on failure', () => {
    it('still emits run:completed with status error and the message when the run throws', async () => {
      const db = getDb();
      const bus = new DomainEventBus();
      const completed: DomainEvents['run:completed'][] = [];
      bus.on('run:completed', (p) => completed.push(p));

      const ex = new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: {
          run: vi.fn(async () => {
            throw new Error('runner boom');
          }),
        },
        eventBus: bus,
      });
      const id = await seedSystemTask('system:enrichment');

      await ex.execute(id);

      expect(completed).toHaveLength(1);
      expect(completed[0]).toMatchObject({
        automationId: id,
        status: 'error',
        error: 'runner boom',
      });
      const [row] = await db.select().from(automationRuns);
      expect(completed[0].runId).toBe(row.id);
    });
  });

  // ─── Domain events: media:changed senders ────────────────────────────────

  describe('domain events — media:changed senders', () => {
    function systemExecutor(
      bus: DomainEventBus,
      run: (taskId: string, copyChanged: () => void) => Promise<number>
    ) {
      return new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        automationRunService: new AutomationRunService({ db: getDb() }),
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        systemTaskRunner: { run: vi.fn(run) },
        eventBus: bus,
      });
    }

    it('sends media:changed while a system run still waits, and again when it ends', async () => {
      const bus = new DomainEventBus();
      const heard: string[] = [];
      bus.on('media:changed', () => heard.push('changed'));
      const id = await seedSystemTask('system:enrichment');

      await systemExecutor(bus, async (_taskId, copyChanged) => {
        copyChanged();
        heard.push('still running');
        return 0;
      }).execute(id);

      expect(heard).toEqual(['changed', 'still running', 'changed']);
    });

    it('does not send media:changed after a user run acts on titles', async () => {
      const bus = new DomainEventBus();
      const changes: DomainEvents['media:changed'][] = [];
      bus.on('media:changed', (p) => changes.push(p));
      const movies = [radarrMovie({ id: 1, title: 'A', hasFile: true })];
      const unmonitorMovies = vi.fn(async () => {});
      const mockRadarr = radarrSource(movies, {
        unmonitorMovies,
        triggerMoviesSearch: async () => {},
      });
      const provider = await seedRadarrProvider(providerSettingsService);
      const query = await seedMediaQuery(mediaQueryService, []);
      const automation = await seedAutomation(automationService, {
        queryId: query.id,
        providerId: provider.id,
        taskId: 'unmonitorMovie',
      });

      await new AutomationExecutor({
        ...executorCollaborators(),
        automationService,
        providerSettingsService,
        libraryCache: libraryCacheOver(providerSettingsService, { create: () => mockRadarr }),
        mediaQueryService,
        filterReadiness: filterReadinessOver(getDb()),
        providerFactory: { create: () => mockRadarr },
        automationRunService: new AutomationRunService({ db: getDb() }),
        eventBus: bus,
      }).execute(automation.id);

      expect(unmonitorMovies).toHaveBeenCalledOnce();
      expect(changes).toHaveLength(0);
    });

    it('sends media:changed when a refresh job finishes, even having changed nothing', async () => {
      const bus = new DomainEventBus();
      const changes: DomainEvents['media:changed'][] = [];
      bus.on('media:changed', (p) => changes.push(p));
      const id = await seedSystemTask('system:identity-resolution');

      await systemExecutor(bus, async () => 0).execute(id);

      expect(changes).toHaveLength(1);
    });

    it('sends media:changed when a refresh job fails', async () => {
      const bus = new DomainEventBus();
      const changes: DomainEvents['media:changed'][] = [];
      bus.on('media:changed', (p) => changes.push(p));
      const id = await seedSystemTask('system:enrichment');

      await systemExecutor(bus, async () => {
        throw new Error('Could not refresh Tautulli');
      }).execute(id);

      expect(changes).toHaveLength(1);
      const dto = (await automationService.list({ kind: 'system' })).find((a) => a.id === id)!;
      expect(dto.lastRun!.status).toBe('error');
    });
  });

  // ─── Scheduler wiring ────────────────────────────────────────────────────

  describe('AutomationScheduler integration', () => {
    it('calls executor.execute when a scheduled tick fires', async () => {
      let executedId: number | null = null;
      const mockExecutor = {
        execute: async (id: number) => {
          executedId = id;
        },
      };

      const scheduler = new AutomationScheduler({ automationExecutor: mockExecutor });
      scheduler.schedule({ id: 42, name: 'Test', schedule: '* * * * *' });

      await scheduler.trigger(42);
      scheduler.stopAll();

      expect(executedId).toBe(42);
    });
  });
});

describe('run outcomes — each title records what its task reported', () => {
  let automationService: AutomationService;
  let providerSettingsService: ProviderSettingsService;
  let mediaQueryService: MediaQueryService;
  let runService: AutomationRunService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    automationService = new AutomationService({ ...automationServiceCollaborators(db), db });
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
    runService = new AutomationRunService({ db });
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  const done: TargetResult = { outcome: 'done' };
  const notDone = (reason: string): TargetResult => ({ outcome: 'notDone', reason });
  const unconfirmed = (reason: string): TargetResult => ({ outcome: 'unconfirmed', reason });
  const report = (entries: Record<number, TargetResult>): TaskReport =>
    new Map(Object.entries(entries).map(([id, result]) => [Number(id), result]));
  const REFUSED = 'Radarr answered with an error (400)';
  const SILENT = 'Radarr took too long to answer';

  /**
   * Runs an unmonitor against Radarr holding Alien (1), Brazil (2) and Collateral (3), with the
   * task answering as `task` says. Returns the run and its items' outcomes by title.
   */
  async function runWith(task: ActuatorTask['run']) {
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const libraryCache = libraryCacheHolding([
      {
        providerId: radarrProv.id,
        rows: ['Alien', 'Brazil', 'Collateral'].map((title, i) =>
          radarrMovie({ id: i + 1, tmdbId: (i + 1) * 100, title })
        ),
      },
    ]);
    const radarr = new RadarrProvider(mockRadarrConfig, mockConnectionLogger);
    vi.spyOn(radarr, 'tasks').mockReturnValue([
      { ...providerTask({ id: 'unmonitorMovie', destructive: true }), run: task },
    ]);
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: runService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => radarr },
      libraryCache,
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: radarrProv.id,
      taskId: 'unmonitorMovie',
    });

    await executor.execute(automation.id);

    const [run] = await runService.listRuns({ limit: 1 });
    const { data } = await runService.listRunItems(run.id, { limit: 10 });
    return { run, items: Object.fromEntries(data.map((item) => [item.title, item.outcome])) };
  }

  it('records which titles went when some did not', async () => {
    const { run, items } = await runWith(() =>
      Promise.resolve(report({ 1: done, 2: notDone(REFUSED), 3: unconfirmed(SILENT) }))
    );

    expect(items).toEqual({ Alien: 'done', Brazil: 'notDone', Collateral: 'unconfirmed' });
    expect(run.status).toBe('error');
    expect(run.itemCount).toBe(3);
    expect(run.error).toBe(`1 of 3 not done, 1 of 3 not confirmed: ${REFUSED}; ${SILENT}`);
  });

  it.each([
    ['every title went', { 1: done, 2: done, 3: done }, 'success', null],
    [
      'two titles were refused for one reason',
      { 1: notDone(REFUSED), 2: notDone(REFUSED), 3: done },
      'error',
      `2 of 3 not done: ${REFUSED}`,
    ],
    ['one title was not reported', { 1: done, 2: done }, 'error', '1 of 3 not confirmed'],
  ])('says %s', async (_name, entries, status, error) => {
    const { run } = await runWith(() => Promise.resolve<TaskReport>(report(entries)));

    expect(run.status).toBe(status);
    expect(run.error).toBe(error);
  });

  it('records the same outcome for two titles that share a Plex id', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await providerSettingsService.create({
      type: MetadataProviderType.PLEX,
      name: 'Test Plex',
      ...serviceAt('http://localhost:32400'),
      apiKey: 'plex-token',
      settings: { enabledTasks: ['deleteFromLibrary'] },
    });
    // Heat and Heat (1995) are two titles that Plex holds under one rating key.
    const titles = [
      { externalId: 1, tmdbId: 100, title: 'Alien', plexRatingKey: 'rk-1' },
      { externalId: 2, tmdbId: 200, title: 'Heat', plexRatingKey: 'rk-5' },
      { externalId: 3, tmdbId: 300, title: 'Heat (1995)', plexRatingKey: 'rk-5' },
    ];
    for (const { externalId, tmdbId, title, plexRatingKey } of titles) {
      const [identity] = await db
        .insert(mediaIdentity)
        .values({ contentType: 'movie', tmdbId, title, plexRatingKey })
        .returning({ id: mediaIdentity.id });
      await db
        .insert(mediaItems)
        .values({ providerId: radarrProv.id, externalId, mediaIdentityId: identity.id });
    }
    const libraryCache = libraryCacheHolding([
      {
        providerId: radarrProv.id,
        rows: titles.map(({ externalId, tmdbId, title }) =>
          radarrMovie({ id: externalId, tmdbId, title })
        ),
      },
    ]);
    const plex = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const byPlexId: TaskReport = new Map<ActuatorTargetId, TargetResult>([
      ['rk-1', done],
      ['rk-5', notDone('Plex answered with an error (400)')],
    ]);
    vi.spyOn(plex, 'tasks').mockReturnValue([
      {
        ...providerTask({ id: 'deleteFromLibrary', destructive: true }),
        run: () => Promise.resolve(byPlexId),
      },
    ]);
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: runService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plex },
      libraryCache,
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    await executor.execute(automation.id);

    const [run] = await runService.listRuns({ limit: 1 });
    const { data } = await runService.listRunItems(run.id, { limit: 10 });
    expect(Object.fromEntries(data.map((item) => [item.title, item.outcome]))).toEqual({
      Alien: 'done',
      Heat: 'notDone',
      'Heat (1995)': 'notDone',
    });
    expect(run.error).toMatch(/^2 of 3 not done/);
  });

  it('starts the next run in a service only after the last one has reported', async () => {
    const log: string[] = [];
    const aStarted = deferred();
    const releaseA = deferred();
    const radarrOne = new RadarrProvider(mockRadarrConfig, mockConnectionLogger);
    const radarrTwo = new RadarrProvider(mockRadarrConfig, mockConnectionLogger);
    let runsInOne = 0;
    vi.spyOn(radarrOne, 'tasks').mockReturnValue([
      {
        ...providerTask({ id: 'unmonitorMovie', destructive: true }),
        run: async (): Promise<TaskReport> => {
          runsInOne += 1;
          if (runsInOne === 1) {
            log.push('A starts');
            aStarted.resolve();
            await releaseA.promise;
            log.push('A reports');
            return new Map();
          }
          log.push('B starts');
          return new Map();
        },
      },
    ]);
    vi.spyOn(radarrTwo, 'tasks').mockReturnValue([
      {
        ...providerTask({ id: 'unmonitorMovie', destructive: true }),
        run: async (): Promise<TaskReport> => {
          log.push('C starts');
          return new Map();
        },
      },
    ]);
    const radarrOneProv = await seedRadarrProvider(providerSettingsService);
    const radarrTwoProv = await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Second Radarr',
      ...serviceAt('http://localhost:7879'),
      apiKey: 'test-api-key',
      settings: { enabledTasks: ['unmonitorMovie'] },
    });
    const libraryCache = libraryCacheHolding([
      {
        providerId: radarrOneProv.id,
        rows: [radarrMovie({ id: 1, tmdbId: 100, title: 'Alien' })],
      },
      {
        providerId: radarrTwoProv.id,
        rows: [radarrMovie({ id: 2, tmdbId: 200, title: 'Brazil' })],
      },
    ]);
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: runService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: {
        create: (settings) => (settings.name === 'Test Radarr' ? radarrOne : radarrTwo),
      },
      libraryCache,
    });
    const query = await seedMediaQuery(mediaQueryService);
    const seedNamed = (name: string, providerId: number) =>
      automationService.create({
        name,
        queries: [{ queryId: query.id, role: 'include' }],
        providerId,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });
    const a = await seedNamed('Automation A', radarrOneProv.id);
    const b = await seedNamed('Automation B', radarrOneProv.id);
    const c = await seedNamed('Automation C', radarrTwoProv.id);

    const runA = executor.execute(a.id);
    await aStarted.promise;
    const runB = executor.execute(b.id);
    await executor.execute(c.id);

    expect(log).toEqual(['A starts', 'C starts']);
    releaseA.resolve();
    await Promise.all([runA, runB]);
    expect(log).toEqual(['A starts', 'C starts', 'A reports', 'B starts']);
  });

  it('confirms nothing when the task throws', async () => {
    const { run, items } = await runWith(() => Promise.reject<TaskReport>(new Error('boom')));

    expect(items).toEqual({
      Alien: 'unconfirmed',
      Brazil: 'unconfirmed',
      Collateral: 'unconfirmed',
    });
    expect(run.status).toBe('error');
    expect(run.error).toBe('boom');
  });
});

describe('non-source actuators — id translation through the identity graph', () => {
  let automationService: AutomationService;
  let providerSettingsService: ProviderSettingsService;
  let mediaQueryService: MediaQueryService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    automationService = new AutomationService({ ...automationServiceCollaborators(db), db });
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  /** A pooled owning-source stand-in: Radarr movies 1 to `count` (three by default) from one instance. */
  function fakeMovieSources(radarrProviderId: number, count = 3) {
    return libraryCacheHolding([
      {
        providerId: radarrProviderId,
        rows: Array.from({ length: count }, (_, i) => i + 1).map((n) =>
          radarrMovie({ id: n, tmdbId: n * 100, title: `Movie ${n}` })
        ),
      },
    ]);
  }

  /**
   * Movie n gets the n-th Plex rating key, or none where it is null. By default movies 1 and 2
   * are stamped with Plex rating keys and movie 3 is not.
   */
  async function seedIdentityGraph(
    radarrProviderId: number,
    plexRatingKeys: Array<string | null> = ['rk-1', 'rk-2', null]
  ) {
    const db = getDb();
    for (const [index, plexRatingKey] of plexRatingKeys.entries()) {
      const externalId = index + 1;
      const [{ id: identityId }] = await db
        .insert(mediaIdentity)
        .values({
          contentType: 'movie',
          tmdbId: externalId * 100,
          title: `Movie ${externalId}`,
          plexRatingKey,
        })
        .returning({ id: mediaIdentity.id });
      await db
        .insert(mediaItems)
        .values({ providerId: radarrProviderId, externalId, mediaIdentityId: identityId });
    }
  }

  async function seedPlexProvider() {
    return providerSettingsService.create({
      type: MetadataProviderType.PLEX,
      name: 'Test Plex',
      ...serviceAt('http://localhost:32400'),
      apiKey: 'plex-token',
      settings: { enabledTasks: ['deleteFromLibrary'] },
    });
  }

  it('evaluates the query against the owning source and runs the task with translated Plex ids', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    await seedIdentityGraph(radarrProv.id);

    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const deleteFromLibrary = vi
      .spyOn(plexInstance, 'deleteFromLibrary')
      .mockImplementation(
        async (ids) =>
          new Map<string, { outcome: 'done' }>(ids.map((key) => [key, { outcome: 'done' }]))
      );

    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: fakeMovieSources(radarrProv.id),
    });

    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    await executor.execute(automation.id);

    expect(deleteFromLibrary).toHaveBeenCalledTimes(1);
    expect(deleteFromLibrary.mock.calls[0][0].sort()).toEqual(['rk-1', 'rk-2']);
    const runs = await db.select().from(automationRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('success');
    expect(runs[0].itemCount).toBe(2); // only the identities stamped with a Plex key
  });

  it('records the catalog items it addressed, not the ones with no Plex id', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    await seedIdentityGraph(radarrProv.id);

    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    vi.spyOn(plexInstance, 'deleteFromLibrary').mockImplementation(
      async (ids) =>
        new Map<string, { outcome: 'done' }>(ids.map((key) => [key, { outcome: 'done' }]))
    );
    const automationRunService = new AutomationRunService({ db });
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: fakeMovieSources(radarrProv.id),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    await executor.execute(automation.id);

    const [run] = await automationRunService.listRuns({ automationId: automation.id });
    const items = await automationRunService.listRunItems(run.id);
    expect(items.data.map((i) => i.title).sort()).toEqual(['Movie 1', 'Movie 2']);
    expect(run.itemCount).toBe(items.data.length);
  });

  it('acts on nothing and records no title when no selected title is linked', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    await seedIdentityGraph(radarrProv.id, [null, null, null]);

    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const deleteFromLibrary = vi
      .spyOn(plexInstance, 'deleteFromLibrary')
      .mockImplementation(
        async (ids) =>
          new Map<string, { outcome: 'done' }>(ids.map((key) => [key, { outcome: 'done' }]))
      );
    const automationRunService = new AutomationRunService({ db });
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: fakeMovieSources(radarrProv.id),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    const matches = await executor.matches(automation.id, {});
    expect(matches).toMatchObject({ data: [], total: 0 });

    await executor.execute(automation.id);

    expect(deleteFromLibrary.mock.calls.flatMap(([ids]) => ids)).toEqual([]);
    const [run] = await automationRunService.listRuns({ automationId: automation.id });
    expect(run).toMatchObject({ status: 'success', itemCount: 0, error: null });
    const items = await automationRunService.listRunItems(run.id);
    expect(items.data).toEqual([]);
  });

  it('records a title once when two instances hold it, acting on its one Plex id', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const radarr4kProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    const [{ id: identityId }] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 500, title: 'Heat', plexRatingKey: 'rk-5' })
      .returning({ id: mediaIdentity.id });
    for (const providerId of [radarrProv.id, radarr4kProv.id]) {
      await db
        .insert(mediaItems)
        .values({ providerId, externalId: 5, mediaIdentityId: identityId });
    }

    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const deleteFromLibrary = vi
      .spyOn(plexInstance, 'deleteFromLibrary')
      .mockImplementation(
        async (ids) =>
          new Map<string, { outcome: 'done' }>(ids.map((key) => [key, { outcome: 'done' }]))
      );
    const automationRunService = new AutomationRunService({ db });
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: libraryCacheHolding(
        [radarrProv.id, radarr4kProv.id].map((providerId) => ({
          providerId,
          rows: [radarrMovie({ id: 5, tmdbId: 500, title: 'Heat' })],
        }))
      ),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    await executor.execute(automation.id);

    expect(deleteFromLibrary.mock.calls[0][0]).toEqual(['rk-5']);
    const [run] = await automationRunService.listRuns({ automationId: automation.id });
    const items = await automationRunService.listRunItems(run.id);
    expect(items.data.map((i) => i.title)).toEqual(['Heat']);
    expect(run.itemCount).toBe(1);
  });

  it('counts in its check only the matches that translate to a Plex id', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    await seedIdentityGraph(radarrProv.id);
    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: fakeMovieSources(radarrProv.id),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    const readiness = await executor.readiness(automation.id);

    expect(readiness).toMatchObject({ count: 2, contentType: 'movie' }); // movie 3 has no Plex key
  });

  it('counts a large share against the titles linked to the media server', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    const linked = Array.from({ length: 25 }, (_, i) => `rk-${i + 1}`);
    const unlinked = Array.from({ length: 25 }, () => null);
    await seedIdentityGraph(radarrProv.id, [...linked, ...unlinked]);
    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: fakeMovieSources(radarrProv.id, 50),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    const readiness = await executor.readiness(automation.id);

    expect(readiness.largeShare).toEqual({ of: 25 });
  });

  it('Tautulli rides the Plex addressing space end to end', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const tautulliProv = await providerSettingsService.create({
      type: MetadataProviderType.TAUTULLI,
      name: 'Test Tautulli',
      ...serviceAt('http://localhost:8181'),
      apiKey: 'tautulli-key',
      settings: { enabledTasks: ['deleteWatchHistory'] },
    });
    await seedIdentityGraph(radarrProv.id);

    const tautulliInstance = new TautulliProvider(
      { name: 'Test Tautulli', url: 'http://localhost:8181', apiKey: 'tautulli-key', settings: {} },
      mockConnectionLogger
    );
    const deleteWatchHistory = vi
      .spyOn(tautulliInstance, 'deleteWatchHistory')
      .mockResolvedValue(undefined);

    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => tautulliInstance },
      libraryCache: fakeMovieSources(radarrProv.id),
    });

    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: tautulliProv.id,
      taskId: 'deleteWatchHistory',
    });

    await executor.execute(automation.id);

    expect(deleteWatchHistory).toHaveBeenCalledTimes(1);
    expect(deleteWatchHistory.mock.calls[0][0].sort()).toEqual(['rk-1', 'rk-2']);
  });
  it('counts one Plex title once in its check even when two source instances hold it', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const radarr4kProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    const [{ id: identityId }] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 500, title: 'Heat', plexRatingKey: 'rk-5' })
      .returning({ id: mediaIdentity.id });
    for (const providerId of [radarrProv.id, radarr4kProv.id]) {
      await db
        .insert(mediaItems)
        .values({ providerId, externalId: 5, mediaIdentityId: identityId });
    }
    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: libraryCacheHolding(
        [radarrProv.id, radarr4kProv.id].map((providerId) => ({
          providerId,
          rows: [radarrMovie({ id: 5, tmdbId: 500, title: 'Heat' })],
        }))
      ),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    const readiness = await executor.readiness(automation.id);

    expect(readiness.count).toBe(1); // the one library entry Plex will delete
  });

  it('counts in its check the titles its run acts on and records, even when two titles share a Plex id', async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const plexProv = await seedPlexProvider();
    for (const [externalId, title] of [
      [5, 'Heat'],
      [6, 'Heat (1995)'],
    ] as const) {
      const [{ id: identityId }] = await db
        .insert(mediaIdentity)
        .values({ contentType: 'movie', tmdbId: externalId * 100, title, plexRatingKey: 'rk-5' })
        .returning({ id: mediaIdentity.id });
      await db
        .insert(mediaItems)
        .values({ providerId: radarrProv.id, externalId, mediaIdentityId: identityId });
    }
    const plexInstance = new PlexProvider(
      { name: 'Test Plex', url: 'http://localhost:32400', apiKey: 'plex-token', settings: {} },
      mockConnectionLogger
    );
    vi.spyOn(plexInstance, 'deleteFromLibrary').mockImplementation(
      async (ids) =>
        new Map<string, { outcome: 'done' }>(ids.map((key) => [key, { outcome: 'done' }]))
    );
    const automationRunService = new AutomationRunService({ db });
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => plexInstance },
      libraryCache: libraryCacheHolding([
        {
          providerId: radarrProv.id,
          rows: [
            radarrMovie({ id: 5, tmdbId: 500, title: 'Heat' }),
            radarrMovie({ id: 6, tmdbId: 600, title: 'Heat (1995)' }),
          ],
        },
      ]),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: plexProv.id,
      taskId: 'deleteFromLibrary',
    });

    const readiness = await executor.readiness(automation.id);
    await executor.execute(automation.id);

    const [run] = await automationRunService.listRuns({ automationId: automation.id });
    const items = await automationRunService.listRunItems(run.id);
    expect(items.data).toHaveLength(2);
    expect(run.itemCount).toBe(2);
    expect(readiness.count).toBe(2);
  });

  it("counts a Tautulli task's check in the Plex addressing space", async () => {
    const db = getDb();
    const radarrProv = await seedRadarrProvider(providerSettingsService);
    const tautulliProv = await providerSettingsService.create({
      type: MetadataProviderType.TAUTULLI,
      name: 'Test Tautulli',
      ...serviceAt('http://localhost:8181'),
      apiKey: 'tautulli-key',
      settings: { enabledTasks: ['deleteWatchHistory'] },
    });
    await seedIdentityGraph(radarrProv.id);
    const tautulliInstance = new TautulliProvider(
      { name: 'Test Tautulli', url: 'http://localhost:8181', apiKey: 'tautulli-key', settings: {} },
      mockConnectionLogger
    );
    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => tautulliInstance },
      libraryCache: fakeMovieSources(radarrProv.id),
    });
    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: tautulliProv.id,
      taskId: 'deleteWatchHistory',
    });

    const readiness = await executor.readiness(automation.id);

    expect(readiness.count).toBe(2);
  });
});

describe('task parameters — stored on the automation, threaded into run', () => {
  let automationService: AutomationService;
  let providerSettingsService: ProviderSettingsService;
  let mediaQueryService: MediaQueryService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    automationService = new AutomationService({ ...automationServiceCollaborators(db), db });
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  async function seedRadarrWithParamTask() {
    return providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Test Radarr',
      ...serviceAt(RADARR_URL),
      apiKey: 'test-api-key',
      settings: { enabledTasks: ['changeQualityProfile'] },
    });
  }

  it('passes the stored parameter value into the task run', async () => {
    const db = getDb();
    const prov = await seedRadarrWithParamTask();
    const radarr = radarrSource([radarrMovie({ id: 1, tmdbId: 100 })]);
    const changeQualityProfile = vi
      .spyOn(radarr, 'changeQualityProfile')
      .mockResolvedValue(undefined);

    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      libraryCache: libraryCacheOver(providerSettingsService, { create: () => radarr }),
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => radarr },
    });

    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: prov.id,
      taskId: 'changeQualityProfile',
      taskParameter: '7',
    });
    expect(automation.taskParameter).toBe('7');

    await executor.execute(automation.id);

    expect(changeQualityProfile).toHaveBeenCalledWith([1], 7);
    const runs = await db.select().from(automationRuns);
    expect(runs[0].status).toBe('success');
  });

  it('records an error run when a parameterized task has no stored value, without running it', async () => {
    const db = getDb();
    const prov = await seedRadarrWithParamTask();
    const radarr = radarrSource([radarrMovie({ id: 1, tmdbId: 100 })]);
    const changeQualityProfile = vi
      .spyOn(radarr, 'changeQualityProfile')
      .mockResolvedValue(undefined);

    const executor = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      libraryCache: libraryCacheOver(providerSettingsService, { create: () => radarr }),
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      providerFactory: { create: () => radarr },
    });

    const query = await seedMediaQuery(mediaQueryService);
    const automation = await seedAutomation(automationService, {
      queryId: query.id,
      providerId: prov.id,
      taskId: 'changeQualityProfile',
    });

    await executor.execute(automation.id);

    expect(changeQualityProfile).not.toHaveBeenCalled();
    const runs = await db.select().from(automationRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('error');
    expect(runs[0].error).toMatch(/requires a parameter/i);
  });
});

describe('dispatch scope declaration', () => {
  it('declares media scope on unmonitor tasks and none on triggerSearch', () => {
    const cfg = { name: 'x', url: 'http://localhost/api/v3', apiKey: 'k', settings: null };
    const radarr = new RadarrProvider(cfg, getChildLogger('scope-test')).tasks();
    const sonarr = new SonarrProvider(cfg, getChildLogger('scope-test')).tasks();
    expect(radarr.find((t) => t.id === 'unmonitorMovie')?.affects).toBe('media');
    expect(radarr.find((t) => t.id === 'triggerSearch')?.affects).toBeUndefined();
    expect(sonarr.find((t) => t.id === 'unmonitorSeries')?.affects).toBe('media');
    expect(sonarr.find((t) => t.id === 'triggerSearch')?.affects).toBeUndefined();
  });
});
