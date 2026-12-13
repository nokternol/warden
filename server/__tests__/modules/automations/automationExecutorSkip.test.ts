import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import {
  MetadataProviderType,
  automationRunItems,
  automationRuns,
  mediaQueryFilterValues,
} from '@server/database/schema';
import type { AppConfig } from '@server/kernel/config';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus, type DomainEvents } from '@server/kernel/eventBus';
import logger from '@server/kernel/logger';
import { AutomationExecutor, largeShare } from '@server/modules/automations/automationExecutor';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { AutomationService } from '@server/modules/automations/automationService';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { ProviderSettingsService } from '@server/modules/providers';
/**
 * An automation that can no longer run is skipped, not run: the run is recorded as
 * `skipped` with the reason, and nothing reaches the actuator.
 *
 * Run: vitest run --project server
 */
import {
  automationServiceCollaborators,
  executorCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { libraryCacheHolding, libraryCacheOver } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRadarrMovie } from '../../../../tests/factories';
import { server } from '../../../../tests/mocks/server';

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

const RADARR_URL = 'http://localhost:7878';

describe('AutomationExecutor — invalid automations', () => {
  let automationService: AutomationService;
  let providerSettingsService: ProviderSettingsService;
  let mediaQueryService: MediaQueryService;
  let executor: AutomationExecutor;
  let unmonitorCalls: number;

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
    unmonitorCalls = 0;
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () =>
        HttpResponse.json([createRadarrMovie({ id: 1, title: 'The Matrix', tags: [1] })])
      ),
      http.put(`${RADARR_URL}/api/v3/movie/editor`, () => {
        unmonitorCalls += 1;
        return HttpResponse.json({ id: 1, monitored: false });
      })
    );
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  function seedRadarr(name: string, isActive = true) {
    return providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name,
      ...serviceAt(RADARR_URL),
      apiKey: 'test-key',
      isActive,
      settings: { enabledTasks: ['unmonitorMovie'] },
    });
  }

  async function seedAutomationOver(providerId: number, filters: Filter[]) {
    const query = await mediaQueryService.create({ name: 'Q', contentType: 'movie', filters });
    return automationService.create({
      name: 'Nightly',
      queries: [{ queryId: query.id, role: 'include' }],
      providerId,
      taskId: 'unmonitorMovie',
      schedule: '0 2 * * *',
    });
  }

  const tagsOf = (providerId: number): Filter => ({
    ruleKey: RuleKeys.tagIds,
    dataType: DataTypes['instance-ids'],
    value: { providerId, ids: [1] },
  });

  it('skips an automation whose filter names a deleted instance, recording why and never calling the actuator', async () => {
    const own = await seedRadarr('Own Radarr');
    const removed = await seedRadarr('Removed Radarr');
    const automation = await seedAutomationOver(own.id, [tagsOf(removed.id)]);
    await providerSettingsService.delete(removed.id);

    await executor.execute(automation.id);

    const runs = await getDb().select().from(automationRuns);
    expect(runs).toHaveLength(1);
    expect(runs[0].status).toBe('skipped');
    expect(runs[0].error).toBe(
      `Tags filter names Provider instance ${removed.id}, which is not an active provider`
    );
    expect(unmonitorCalls).toBe(0);
  });

  it('leaves the automation last-run summary and the run items untouched', async () => {
    const own = await seedRadarr('Own Radarr');
    const removed = await seedRadarr('Removed Radarr');
    const automation = await seedAutomationOver(own.id, [tagsOf(removed.id)]);
    await providerSettingsService.delete(removed.id);

    await executor.execute(automation.id);

    const [reloaded] = (await automationService.list()).filter((a) => a.id === automation.id);
    expect(reloaded.lastRun).toBeUndefined();
    expect(await getDb().select().from(automationRunItems)).toHaveLength(0);
  });

  it('logs the skip and its reason at warn level', async () => {
    const warn = vi.spyOn(logger, 'warn');
    const own = await seedRadarr('Own Radarr');
    const removed = await seedRadarr('Removed Radarr');
    const automation = await seedAutomationOver(own.id, [tagsOf(removed.id)]);
    await providerSettingsService.delete(removed.id);

    await executor.execute(automation.id);

    expect(warn).toHaveBeenCalledWith(
      'Automation skipped as invalid',
      expect.objectContaining({
        automationId: automation.id,
        reason: `Tags filter names Provider instance ${removed.id}, which is not an active provider`,
      })
    );
  });

  it('runs an automation whose filter names another instance, acting on its own copies of the titles selected', async () => {
    // Both instances answer from one URL; a fixed TMDB id makes their copies one title.
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () =>
        HttpResponse.json([createRadarrMovie({ id: 1, tmdbId: 501, tags: [1] })])
      )
    );
    const own = await seedRadarr('Own Radarr');
    const other = await seedRadarr('Other Radarr');
    const automation = await seedAutomationOver(own.id, [tagsOf(other.id)]);

    await executor.execute(automation.id);

    const [run] = await getDb().select().from(automationRuns);
    expect(run.status).toBe('success');
    expect(run.itemCount).toBe(1);
    expect(unmonitorCalls).toBe(1);
  });

  it('skips an automation whose own provider has been deactivated, naming that provider', async () => {
    const own = await seedRadarr('Own Radarr');
    const automation = await seedAutomationOver(own.id, []);
    await providerSettingsService.update(own.id, { isActive: false });

    await executor.execute(automation.id);

    const [run] = await getDb().select().from(automationRuns);
    expect(run.status).toBe('skipped');
    expect(run.error).toBe(
      `Radarr instance ${own.id}, this automation's provider, is not an active provider; There is no movie library: no Radarr provider is active`
    );
    expect(unmonitorCalls).toBe(0);
  });

  it('runs again once the problem is fixed, since validity is derived on each run', async () => {
    const own = await seedRadarr('Own Radarr');
    const automation = await seedAutomationOver(own.id, []);
    await providerSettingsService.update(own.id, { isActive: false });
    await executor.execute(automation.id);

    await providerSettingsService.update(own.id, { isActive: true });
    await executor.execute(automation.id);

    const runs = await getDb().select().from(automationRuns).orderBy(automationRuns.id);
    expect(runs.map((r) => r.status)).toEqual(['skipped', 'success']);
  });

  it('announces the skipped run on the event bus, carrying the reason', async () => {
    const bus = new DomainEventBus();
    const completed: DomainEvents['run:completed'][] = [];
    bus.on('run:completed', (event) => completed.push(event));
    const db = getDb();
    const publishing = new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      libraryCache: libraryCacheOver(providerSettingsService),
      mediaQueryService,
      filterReadiness: filterReadinessOver(getDb()),
      eventBus: bus,
    });
    const own = await seedRadarr('Own Radarr');
    const automation = await seedAutomationOver(own.id, []);
    await providerSettingsService.update(own.id, { isActive: false });

    await publishing.execute(automation.id);

    const [run] = await db.select().from(automationRuns);
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      automationId: automation.id,
      status: 'skipped',
      itemCount: 0,
      error: run.error,
      runId: run.id,
    });
  });

  it('ends in an error a run whose saved query names a rule the app does not know', async () => {
    const own = await seedRadarr('Own Radarr');
    const automation = await seedAutomationOver(own.id, []);
    const [{ queryId }] = automation.queries ?? [];
    // Written past `create`'s validation, as a rule removed from the registry leaves it.
    await getDb()
      .insert(mediaQueryFilterValues)
      .values({ mediaQueryId: queryId, ruleKey: 'retiredRule', value: 'x' });

    await executor.execute(automation.id);

    const [run] = await getDb().select().from(automationRuns);
    expect(run.status).toBe('error');
  });

  describe('hardening', () => {
    const movies = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        createRadarrMovie({ id: i + 1, title: `T${i}`, tags: [1] })
      );

    it('runs a non-destructive automation on play history before any enrichment has run', async () => {
      const radarr = await seedRadarr('Radarr');
      await providerSettingsService.create({
        type: MetadataProviderType.TAUTULLI,
        name: 'Tautulli',
        ...serviceAt('http://localhost:8181'),
        apiKey: 'k',
      });
      const automation = await seedAutomationOver(radarr.id, [
        { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false },
      ]);

      await executor.execute(automation.id);

      const [run] = await getDb().select().from(automationRuns);
      expect(run.status).toBe('success');
    });

    it('will not filter on play history when nothing connected can supply it', async () => {
      const radarr = await seedRadarr('Radarr');
      const automation = await seedAutomationOver(radarr.id, [
        { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false },
      ]);

      await executor.execute(automation.id);

      const [run] = await getDb().select().from(automationRuns);
      expect(run.status).toBe('skipped');
      expect(run.error).toMatch(/needs a .* provider, and none is active/);
    });

    it('runs a non-destructive automation excluding on play history before any enrichment has run', async () => {
      const radarr = await seedRadarr('Radarr');
      await providerSettingsService.create({
        type: MetadataProviderType.TAUTULLI,
        name: 'Tautulli',
        ...serviceAt('http://localhost:8181'),
        apiKey: 'k',
      });
      const include = await mediaQueryService.create({
        name: 'All',
        contentType: 'movie',
        filters: [],
      });
      const exclude = await mediaQueryService.create({
        name: 'Watched',
        contentType: 'movie',
        filters: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
      });
      const automation = await automationService.create({
        name: 'Nightly',
        queries: [
          { queryId: include.id, role: 'include' },
          { queryId: exclude.id, role: 'exclude' },
        ],
        providerId: radarr.id,
        taskId: 'unmonitorMovie',
        schedule: '0 2 * * *',
      });

      await executor.execute(automation.id);

      const [run] = await getDb().select().from(automationRuns);
      expect(run.status).toBe('success');
    });

    it('still filters on fields a source supplies itself, with no enrichment loaded', async () => {
      const radarr = await seedRadarr('Radarr');
      const automation = await seedAutomationOver(radarr.id, [tagsOf(radarr.id)]);

      await executor.execute(automation.id);

      const [run] = await getDb().select().from(automationRuns);
      expect(run.status).toBe('success');
      expect(unmonitorCalls).toBe(1);
    });

    it('runs what the automation is when its turn comes, not when it was queued', async () => {
      const radarr = await seedRadarr('Radarr');
      const first = await seedAutomationOver(radarr.id, []);
      const second = await seedAutomationOver(radarr.id, []);
      const running = Promise.all([executor.execute(first.id), executor.execute(second.id)]);
      await automationService.updateStatus(second.id, 'disabled');
      await running;

      const runs = await getDb().select().from(automationRuns);
      expect(runs.map((r) => r.automationId)).toEqual([first.id]);
    });

    async function destructiveAutomation() {
      const radarr = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt(RADARR_URL),
        apiKey: 'test-key',
        settings: { enabledTasks: ['deleteMovieWithFiles'] },
      });
      const query = await mediaQueryService.create({
        name: 'All',
        contentType: 'movie',
        filters: [],
      });
      return automationService.create({
        name: 'Purge',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: radarr.id,
        taskId: 'deleteMovieWithFiles',
        schedule: '0 2 * * *',
      });
    }

    it('runs a destructive task over a large share of the library', async () => {
      let deletes = 0;
      server.use(
        http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies(40))),
        http.delete(`${RADARR_URL}/api/v3/movie/:id`, () => {
          deletes += 1;
          return HttpResponse.json({});
        })
      );
      const automation = await destructiveAutomation();

      await executor.execute(automation.id);

      const [run] = await getDb().select().from(automationRuns);
      expect(run.status).toBe('success');
      expect(deletes).toBe(40);
    });

    it("flags a destructive run over a large share for review on its check, not as a reason it won't act", async () => {
      server.use(http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies(40))));
      const automation = await destructiveAutomation();

      const readiness = await executor.readiness(automation.id);

      expect(readiness).toMatchObject({ largeShare: { of: 40 }, count: 40, problems: [] });
    });

    it('never flags a non-destructive automation for review, however much it would act on', async () => {
      server.use(http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(movies(40))));
      const radarr = await seedRadarr('Radarr');
      const automation = await seedAutomationOver(radarr.id, []);

      const readiness = await executor.readiness(automation.id);

      expect(readiness.largeShare).toBeUndefined();
    });

    it('tells Run Now how current the copy it counted from is', async () => {
      const automation = await destructiveAutomation();

      const readiness = await executor.readiness(automation.id);

      expect(readiness.records).toContainEqual(
        expect.objectContaining({ kind: 'catalog', refreshedAt: expect.any(Number) })
      );
    });

    it('records a run as running before its task acts', async () => {
      let statusDuringTask: string | undefined;
      const radarr = await seedRadarr('Radarr');
      const automation = await seedAutomationOver(radarr.id, []);
      server.use(
        http.put(`${RADARR_URL}/api/v3/movie/editor`, async () => {
          const [run] = await getDb().select().from(automationRuns);
          statusDuringTask = run?.status;
          return HttpResponse.json({ id: 1, monitored: false });
        })
      );

      await executor.execute(automation.id);

      expect(statusDuringTask).toBe('running');
      const runs = await getDb().select().from(automationRuns);
      expect(runs.map((r) => r.status)).toEqual(['success']);
    });

    it('closes a run a restart cut off, stating some items may have changed', async () => {
      const radarr = await seedRadarr('Radarr');
      const automation = await seedAutomationOver(radarr.id, []);
      const runService = new AutomationRunService({ db: getDb() });
      await runService.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: { contentType: 'movie', mediaItemIds: [] },
      });

      await runService.closeInterruptedRuns();

      const [run] = await getDb().select().from(automationRuns);
      expect(run.status).toBe('error');
      expect(run.error).toMatch(/may have changed/);
      const after = await automationService.getById(automation.id);
      expect(after.lastRun?.status).toBe('error');
    });

    it('takes turns between automations on one provider', async () => {
      const radarr = await seedRadarr('Radarr');
      const first = await seedAutomationOver(radarr.id, []);
      const second = await seedAutomationOver(radarr.id, []);
      let active = 0;
      let mostAtOnce = 0;
      server.use(
        http.put(`${RADARR_URL}/api/v3/movie/editor`, async () => {
          active += 1;
          mostAtOnce = Math.max(mostAtOnce, active);
          await new Promise((resolve) => setTimeout(resolve, 20));
          active -= 1;
          return HttpResponse.json({ id: 1, monitored: false });
        })
      );

      await Promise.all([executor.execute(first.id), executor.execute(second.id)]);

      expect(mostAtOnce).toBe(1);
      const runs = await getDb().select().from(automationRuns);
      expect(runs.map((r) => r.status)).toEqual(['success', 'success']);
    });

    it('takes a large share as at least 20 titles and more than half of what the provider can act on', () => {
      const task = { destructive: true } as never;
      expect(largeShare({ task, matchedCount: 80, poolSize: 80 })).toEqual({ of: 80 });
      expect(largeShare({ task, matchedCount: 40, poolSize: 80 })).toBeUndefined();
      expect(largeShare({ task, matchedCount: 10, poolSize: 10 })).toBeUndefined();
    });

    it('loads each query it targets once per run', async () => {
      const radarr = await seedRadarr('Radarr');
      const include = await mediaQueryService.create({
        name: 'All',
        contentType: 'movie',
        filters: [],
      });
      const exclude = await mediaQueryService.create({
        name: 'Tagged',
        contentType: 'movie',
        filters: [tagsOf(radarr.id)],
      });
      const automation = await automationService.create({
        name: 'Nightly',
        queries: [
          { queryId: include.id, role: 'include' },
          { queryId: exclude.id, role: 'exclude' },
        ],
        providerId: radarr.id,
        taskId: 'unmonitorMovie',
        schedule: '0 2 * * *',
      });
      const getById = vi.spyOn(mediaQueryService, 'getById');

      await executor.execute(automation.id);

      expect(getById.mock.calls.map(([id]) => id).sort()).toEqual([include.id, exclude.id].sort());
    });

    it('reports an automation as running only while it is', async () => {
      const radarr = await seedRadarr('Radarr');
      const automation = await seedAutomationOver(radarr.id, []);
      const running = executor.execute(automation.id);
      expect(executor.isRunning(automation.id)).toBe(true);
      await running;
      expect(executor.isRunning(automation.id)).toBe(false);
    });
  });
});
