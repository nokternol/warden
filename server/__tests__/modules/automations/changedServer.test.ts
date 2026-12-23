import { DataTypes, type Filter, RequestStatuses, RuleKeys } from '@contract/schemas';
import { MetadataProviderType, mediaIdentity } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus } from '@server/kernel/eventBus';
import { AutomationExecutor } from '@server/modules/automations/automationExecutor';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { AutomationService } from '@server/modules/automations/automationService';
import { LibraryCache } from '@server/modules/media/libraryCache';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { ProviderSettingsService, recordRefreshed } from '@server/modules/providers';
import { radarrMovie } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import {
  automationServiceCollaborators,
  executorCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { refreshCopies } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { eq } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();

const OLD = 'http://radarr-old:7878';
const NEW = 'http://radarr-new:7878';

describe('runs around a changed server', () => {
  let eventBus: DomainEventBus;
  let providerSettingsService: ProviderSettingsService;
  let cache: LibraryCache;
  let automationService: AutomationService;
  let mediaQueryService: MediaQueryService;
  let executor: AutomationExecutor;
  let runs: AutomationRunService;
  let radarrId: number;
  /** Every request Radarr receives, as `METHOD url`. */
  let requests: string[];

  /** A request's address without its query, so the key a request carries is not compared. */
  const pathOf = (url: string): string => {
    const { origin, pathname } = new URL(url);
    return `${origin}${pathname}`;
  };

  /** Records each delete and command sent to a Radarr at `host`; `onDelete` runs before it answers. */
  function radarrAt(host: string, onDelete?: () => Promise<void>): void {
    server.use(
      http.delete(`${host}/api/v3/movie/:id`, async ({ request }) => {
        requests.push(`DELETE ${pathOf(request.url)}`);
        await onDelete?.();
        return new HttpResponse(null, { status: 200 });
      }),
      http.post(`${host}/api/v3/command`, ({ request }) => {
        requests.push(`POST ${pathOf(request.url)}`);
        return HttpResponse.json({ id: 1 }, { status: 201 });
      })
    );
  }

  /** Makes an automation over every movie, with `taskId` on Radarr. */
  async function automationWith(taskId: string, include: Filter[] = []) {
    const query = await mediaQueryService.create({
      name: `Everything for ${taskId}`,
      contentType: 'movie',
      filters: include,
    });
    return automationService.create({
      name: `Under test ${taskId}`,
      queries: [{ queryId: query.id, role: 'include' }],
      providerId: radarrId,
      taskId,
      schedule: '0 2 * * *',
    });
  }

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    requests = [];
    eventBus = new DomainEventBus();
    providerSettingsService = new ProviderSettingsService({ db, eventBus });
    cache = new LibraryCache({ db, eventBus });
    automationService = new AutomationService({
      ...automationServiceCollaborators(db),
      db,
      providerSettingsService,
    });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
    runs = new AutomationRunService({ db });
    executor = new AutomationExecutor({
      ...executorCollaborators(),
      eventBus,
      automationService,
      automationRunService: runs,
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(db),
      libraryCache: cache,
    });
    const radarr = await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt(OLD),
      apiKey: 'k1',
      settings: { enabledTasks: ['deleteMovieWithFiles', 'triggerSearch'] },
    });
    radarrId = radarr.id;
    await refreshCopies(db, [
      { providerId: radarrId, rows: [radarrMovie({ id: 1, tmdbId: 101, title: 'Unwanted' })] },
    ]);
    radarrAt(OLD);
    radarrAt(NEW);
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('skips a delete until the new server has been read', async () => {
    await providerSettingsService.update(radarrId, serviceAt(NEW));
    const automation = await automationWith('deleteMovieWithFiles');

    const check = await executor.readiness(automation.id);
    expect(check.count).toBe(0);
    expect(check.problems).toEqual(["Not run: Radarr's catalog has not refreshed yet"]);
    expect((await executor.matches(automation.id, {})).data).toEqual([]);

    await executor.execute(automation.id);
    const [run] = await runs.listRuns({ automationId: automation.id });
    expect(run.status).toBe('skipped');
    expect(run.error).toBe("Not run: Radarr's catalog has not refreshed yet");
    expect(requests).toEqual([]);
  });

  it('sends the new server no old id from a task that is not destructive', async () => {
    await providerSettingsService.update(radarrId, serviceAt(NEW));
    const automation = await automationWith('triggerSearch');

    await executor.execute(automation.id);
    const [run] = await runs.listRuns({ automationId: automation.id });
    expect(run.status).toBe('success');
    expect(run.itemCount).toBe(0);
    expect(requests).toEqual([]);

    await refreshCopies(getDb(), [
      { providerId: radarrId, rows: [radarrMovie({ id: 1, tmdbId: 102, title: 'Treasured' })] },
    ]);
    eventBus.emit('media:changed', {});
    const matches = await executor.matches(automation.id, {});
    expect(matches.data.map((m) => m.title)).toEqual(['Treasured']);
  });

  it('skips a delete that relies on a service pointed elsewhere', async () => {
    const db = getDb();
    const seerr = await providerSettingsService.create({
      type: MetadataProviderType.SEERR,
      name: 'Seerr',
      ...serviceAt('http://seerr:5055'),
      apiKey: 's1',
    });
    await recordRefreshed(db, seerr.id, 'facts');
    await providerSettingsService.update(seerr.id, serviceAt('http://seerr-new:5055'));
    const automation = await automationWith('deleteMovieWithFiles', [
      {
        ruleKey: RuleKeys.requestStatus,
        dataType: DataTypes.string,
        value: RequestStatuses.approved,
      },
    ]);

    await executor.execute(automation.id);
    const [run] = await runs.listRuns({ automationId: automation.id });
    expect(run.status).toBe('skipped');
    expect(run.error).toBe(
      "Not run: no provider supplying Request status has refreshed (Seerr's facts has not refreshed yet)"
    );
    expect(requests).toEqual([]);
  });

  it('finishes a run under way on the server it started with', async () => {
    const automation = await automationWith('deleteMovieWithFiles');
    radarrAt(OLD, async () => {
      await providerSettingsService.update(radarrId, serviceAt(NEW));
    });

    await executor.execute(automation.id);
    const [run] = await runs.listRuns({ automationId: automation.id });
    expect(requests).toEqual([`DELETE ${OLD}/api/v3/movie/1`]);
    expect(run.status).toBe('success');
    expect(run.error).toBeNull();
    const { data: items } = await runs.listRunItems(run.id);
    expect(items).toEqual([
      expect.objectContaining({ title: 'Unwanted', outcome: 'done', deleted: true }),
    ]);

    await refreshCopies(getDb(), [
      { providerId: radarrId, rows: [radarrMovie({ id: 1, tmdbId: 101, title: 'Unwanted' })] },
    ]);
    eventBus.emit('media:changed', {});
    const { data: after } = await runs.listRunItems(run.id);
    expect(after).toEqual([expect.objectContaining({ deleted: false })]);
  });

  describe('a media server that changed', () => {
    const PLEX_OLD = 'http://plex-old:32400';
    const PLEX_NEW = 'http://plex-new:32400';
    const TAUTULLI = 'http://tautulli:8181';

    /** Records each request a host receives, as `METHOD url`. */
    function recordRequestsTo(host: string): void {
      server.use(
        http.all(`${host}/*`, ({ request }) => {
          requests.push(`${request.method} ${pathOf(request.url)}`);
          return HttpResponse.json({}, { status: 200 });
        })
      );
    }

    async function createPlex(host: string) {
      return providerSettingsService.create({
        type: MetadataProviderType.PLEX,
        name: 'Plex',
        ...serviceAt(host),
        apiKey: 'p1',
        settings: { enabledTasks: ['markPlayed'] },
      });
    }

    /** Links the title of Unwanted to Plex's key 10, as a Plex refresh would. */
    async function linkUnwanted(): Promise<void> {
      await getDb()
        .update(mediaIdentity)
        .set({ plexRatingKey: '10' })
        .where(eq(mediaIdentity.tmdbId, 101));
    }

    /** An automation over every movie, run by `taskId` on the provider `providerId`. */
    async function automationOn(providerId: number, taskId: string) {
      const query = await mediaQueryService.create({
        name: `Everything for ${taskId}`,
        contentType: 'movie',
        filters: [],
      });
      return automationService.create({
        name: `Under test ${taskId}`,
        queries: [{ queryId: query.id, role: 'include' }],
        providerId,
        taskId,
        schedule: '0 2 * * *',
      });
    }

    it.each([
      [
        'moved',
        async (plexId: number) => {
          await providerSettingsService.update(plexId, serviceAt(PLEX_NEW));
          return plexId;
        },
      ],
      [
        'replaced',
        async (plexId: number) => {
          await providerSettingsService.delete(plexId);
          const next = await createPlex(PLEX_NEW);
          return next.id;
        },
      ],
    ])('marks nothing as played before the new Plex is read: %s', async (_, change) => {
      recordRequestsTo(PLEX_OLD);
      recordRequestsTo(PLEX_NEW);
      await linkUnwanted();
      const plex = await createPlex(PLEX_OLD);
      await recordRefreshed(getDb(), plex.id, 'links');
      const onPlex = await change(plex.id);
      const automation = await automationOn(onPlex, 'markPlayed');

      await executor.execute(automation.id);
      const [run] = await runs.listRuns({ automationId: automation.id });
      expect(requests).toEqual([]);
      expect(run.status).toBe('success');
      expect(run.itemCount).toBe(0);
      expect((await runs.listRunItems(run.id)).data).toEqual([]);
    });

    it('skips a Tautulli delete until the new Plex is read', async () => {
      recordRequestsTo(TAUTULLI);
      await linkUnwanted();
      const plex = await createPlex(PLEX_OLD);
      await recordRefreshed(getDb(), plex.id, 'links');
      const tautulli = await providerSettingsService.create({
        type: MetadataProviderType.TAUTULLI,
        name: 'Tautulli',
        ...serviceAt(TAUTULLI),
        apiKey: 't1',
        settings: { enabledTasks: ['deleteWatchHistory'] },
      });
      await providerSettingsService.update(plex.id, serviceAt(PLEX_NEW));
      const automation = await automationOn(tautulli.id, 'deleteWatchHistory');

      await executor.execute(automation.id);
      const [run] = await runs.listRuns({ automationId: automation.id });
      expect(run.status).toBe('skipped');
      expect(run.error).toContain("Plex's links has not refreshed yet");
      expect(requests).toEqual([]);
    });
  });
});
