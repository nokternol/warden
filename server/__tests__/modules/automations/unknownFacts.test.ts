import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { automationRuns, MetadataProviderType, mediaIdentity } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus } from '@server/kernel/eventBus';
import { getChildLogger } from '@server/kernel/logger';
import { AutomationExecutor } from '@server/modules/automations/automationExecutor';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { AutomationService } from '@server/modules/automations/automationService';
import { EnrichmentQueries } from '@server/modules/media/enrichment/enrichment.queries';
import { EnrichmentJob } from '@server/modules/media/enrichmentJob';
import { LibraryCache } from '@server/modules/media/libraryCache';
import { resetMediaData } from '@server/modules/media/mediaReset';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import {
  PlexProvider,
  ProviderSettingsService,
  RadarrProvider,
  type ReportedFacts,
  recordRefreshed,
  type TitleIdColumn,
} from '@server/modules/providers';
import { radarrMovie } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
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
const log = getChildLogger('unknownFacts');

/** The films the cases use: Radarr's id, TMDB id and Plex rating key, by title. */
const RADARR_ID: Record<string, number> = { Alien: 1, Brazil: 2, Collateral: 3 };
const TMDB_ID: Record<string, number> = { Alien: 100, Brazil: 101, Collateral: 102 };
const RATING_KEY: Record<string, string> = { Alien: 'rk-1', Brazil: 'rk-2', Collateral: 'rk-3' };
const TITLE_OF_KEY: Record<string, string> = {
  'rk-1': 'Alien',
  'rk-2': 'Brazil',
  'rk-3': 'Collateral',
};

const WATCHED: Filter = { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true };
const UNWATCHED: Filter = { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false };
const MONITORED: Filter = { ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: true };

/** A Plex reporter of play counts, answering only the films named in `plays`. */
function plexReporter(providerId: number, plays: Record<string, number>) {
  const titleIdColumn: TitleIdColumn = 'plexRatingKey';
  const readReportedFacts = async (ids: readonly (string | number)[]) => {
    const answer = new Map<string | number, Partial<ReportedFacts>>();
    for (const id of ids) {
      const title = TITLE_OF_KEY[String(id)];
      if (title !== undefined && title in plays) answer.set(id, { playCount: plays[title] });
    }
    return answer;
  };
  return {
    providerId,
    name: 'Plex',
    titleIdColumn,
    reports: ['playCount' as const],
    provider: { readReportedFacts },
  };
}

/** The connections a run reaches, with each task the test stubs to record the ids it is handed. */
function connections() {
  const radarr = new RadarrProvider(
    { name: 'Radarr', url: 'http://localhost:7878/api/v3', apiKey: 'k', settings: {} },
    log
  );
  const plex = new PlexProvider(
    { name: 'Plex', url: 'http://localhost:32400', apiKey: 'k', settings: {} },
    log
  );
  return {
    radarr,
    plex,
    deleteMovies: vi
      .spyOn(radarr, 'deleteMovies')
      .mockImplementation(
        async (ids) =>
          new Map<number, { outcome: 'done' }>(ids.map((id) => [id, { outcome: 'done' }]))
      ),
    triggerSearch: vi.spyOn(radarr, 'triggerMoviesSearch').mockResolvedValue(undefined),
    deleteFromLibrary: vi
      .spyOn(plex, 'deleteFromLibrary')
      .mockImplementation(
        async (keys) =>
          new Map<string, { outcome: 'done' }>(keys.map((key) => [key, { outcome: 'done' }]))
      ),
  };
}

/** Every id a stubbed task was handed, across its calls. */
function handedTo(task: { mock: { calls: unknown[][] } }): unknown[] {
  return task.mock.calls.flatMap(([ids]) => (Array.isArray(ids) ? ids : []));
}

describe('an automation acts only on titles whose facts it knows', () => {
  let providerSettingsService: ProviderSettingsService;
  let automationService: AutomationService;
  let mediaQueryService: MediaQueryService;
  let radarrId: number;
  let plexId: number;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    automationService = new AutomationService({ ...automationServiceCollaborators(db), db });
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
    ({ id: radarrId } = await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'k',
      settings: { enabledTasks: ['deleteMovieWithFiles', 'triggerSearch'] },
    }));
    ({ id: plexId } = await providerSettingsService.create({
      type: MetadataProviderType.PLEX,
      name: 'Plex',
      ...serviceAt('http://localhost:32400'),
      apiKey: 'k',
      settings: { enabledTasks: ['deleteFromLibrary'] },
    }));
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  /** The films as the Radarr catalog refresh holds them, linked to Plex as the link refresh does. */
  async function catalogRefresh(titles: string[]) {
    const db = getDb();
    await refreshCopies(db, [
      {
        providerId: radarrId,
        name: 'Radarr',
        rows: titles.map((title) =>
          radarrMovie({
            id: RADARR_ID[title],
            title,
            tmdbId: TMDB_ID[title],
            monitored: true,
            hasFile: true,
          })
        ),
      },
    ]);
    for (const title of titles) {
      await db
        .update(mediaIdentity)
        .set({ plexRatingKey: RATING_KEY[title] })
        .where(eq(mediaIdentity.tmdbId, TMDB_ID[title]));
    }
    await recordRefreshed(db, plexId, 'links');
  }

  /** Plex's play counts, as Enrichment stores them for the films it names. */
  async function enrichment(plays: Record<string, number> = { Alien: 5, Brazil: 0 }) {
    const db = getDb();
    await new EnrichmentJob({
      isSameServer: () => true,
      db,
      enrichmentQueries: new EnrichmentQueries({ db }),
      reporters: [plexReporter(plexId, plays)],
    }).run();
  }

  /** A saved automation: one include query, and an exclude query when `exclude` is given. */
  async function automationOn(
    providerId: number,
    taskId: string,
    { include = [], exclude }: { include?: Filter[]; exclude?: Filter[] } = {}
  ): Promise<number> {
    const queries: Array<{ queryId: number; role: 'include' | 'exclude' }> = [
      {
        queryId: (
          await mediaQueryService.create({
            name: 'Included',
            contentType: 'movie',
            filters: include,
          })
        ).id,
        role: 'include',
      },
    ];
    if (exclude) {
      queries.push({
        queryId: (
          await mediaQueryService.create({
            name: 'Excluded',
            contentType: 'movie',
            filters: exclude,
          })
        ).id,
        role: 'exclude',
      });
    }
    const automation = await automationService.create({
      name: 'Under test',
      queries,
      providerId,
      taskId,
      schedule: '0 2 * * *',
    });
    return automation.id;
  }

  /** An executor over the connections, built on a library cache that loads the copy as it stands. */
  function executorFor(conns: ReturnType<typeof connections>) {
    const db = getDb();
    return new AutomationExecutor({
      ...executorCollaborators(),
      automationService,
      automationRunService: new AutomationRunService({ db }),
      providerSettingsService,
      mediaQueryService,
      filterReadiness: filterReadinessOver(db),
      providerFactory: {
        create: (settings) =>
          settings.type === MetadataProviderType.PLEX ? conns.plex : conns.radarr,
      },
      libraryCache: new LibraryCache({ db, eventBus: new DomainEventBus() }),
    });
  }

  /** The run the automation recorded, with its status and error. */
  async function lastRun(automationId: number) {
    const [run] = await getDb()
      .select()
      .from(automationRuns)
      .where(eq(automationRuns.automationId, automationId));
    return run;
  }

  it('leaves out every title when facts were read before the titles existed', async () => {
    const conns = connections();
    await enrichment();
    await catalogRefresh(['Alien', 'Brazil']);
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      exclude: [WATCHED],
    });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);
    const matches = await executor.matches(automationId, {});

    expect(handedTo(conns.deleteMovies)).toEqual([]);
    expect(matches.data).toEqual([]);
    expect(check).toMatchObject({
      count: 0,
      problems: [],
      leftOut: { count: 2, facts: ['Watched'] },
    });
    expect((await lastRun(automationId)).status).toBe('success');
  });

  it('does the same for a task that is not destructive', async () => {
    const conns = connections();
    await enrichment();
    await catalogRefresh(['Alien', 'Brazil']);
    const automationId = await automationOn(radarrId, 'triggerSearch', { exclude: [WATCHED] });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);

    expect(handedTo(conns.triggerSearch)).toEqual([]);
    expect(check.leftOut).toEqual({ count: 2, facts: ['Watched'] });
  });

  it('acts on the known titles and leaves out one added since', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil']);
    await enrichment();
    await catalogRefresh(['Alien', 'Brazil', 'Collateral']);
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      exclude: [WATCHED],
    });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);
    const matches = await executor.matches(automationId, {});

    expect(handedTo(conns.deleteMovies)).toEqual([RADARR_ID.Brazil]);
    expect(matches.data.map((m) => m.title)).toEqual(['Brazil']);
    expect(check.leftOut).toEqual({ count: 1, facts: ['Watched'] });
  });

  it('acts on the known titles with no exclude, leaving out the one added since', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil']);
    await enrichment();
    await catalogRefresh(['Alien', 'Brazil', 'Collateral']);
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      include: [UNWATCHED],
    });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);

    expect(handedTo(conns.deleteMovies)).toEqual([RADARR_ID.Brazil]);
    expect(check.leftOut).toEqual({ count: 1, facts: ['Watched'] });
  });

  it('acts on every title when its conditions use only library facts', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil', 'Collateral']);
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      include: [MONITORED],
    });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);

    expect(handedTo(conns.deleteMovies)).toEqual([1, 2, 3]);
    expect(check.leftOut).toBeUndefined();
  });

  it('leaves nothing out once every title has been answered about', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil']);
    await enrichment();
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      exclude: [WATCHED],
    });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);

    expect(handedTo(conns.deleteMovies)).toEqual([RADARR_ID.Brazil]);
    expect(check.leftOut).toBeUndefined();
  });

  it('counts only titles the acting service could reach', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil', 'Collateral']);
    await getDb()
      .update(mediaIdentity)
      .set({ plexRatingKey: null })
      .where(eq(mediaIdentity.tmdbId, TMDB_ID.Collateral));
    await enrichment();
    const automationId = await automationOn(plexId, 'deleteFromLibrary', {
      exclude: [WATCHED],
    });
    const executor = executorFor(conns);

    await executor.execute(automationId);
    const check = await executor.readiness(automationId);

    expect(handedTo(conns.deleteFromLibrary)).toEqual(['rk-2']);
    expect(check.leftOut).toBeUndefined();

    await enrichment({ Alien: 5 });
    const again = await executorFor(conns).readiness(automationId);

    expect(again.leftOut).toEqual({ count: 1, facts: ['Watched'] });
  });

  it('still skips the whole run when the service has never been read', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil']);
    await enrichment();
    await resetMediaData(getDb());
    await catalogRefresh(['Alien', 'Brazil']);
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      exclude: [WATCHED],
    });

    await executorFor(conns).execute(automationId);
    const run = await lastRun(automationId);

    expect(run.status).toBe('skipped');
    expect(run.error).toContain('no provider supplying Watched has refreshed');
  });

  describe('a run records what it left out', () => {
    /** The run the automation recorded last, with the titles it acted on. */
    async function recordedRun(automationId: number) {
      const runs = new AutomationRunService({ db: getDb() });
      const [listed] = await runs.listRuns({ automationId });
      const items = await runs.listRunItems(listed.id);
      return { run: listed, titles: items.data.map((item) => item.title) };
    }

    it('records what a run left out, beside the titles it acted on', async () => {
      const conns = connections();
      await catalogRefresh(['Alien', 'Brazil']);
      await enrichment();
      await catalogRefresh(['Alien', 'Brazil', 'Collateral']);
      const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
        exclude: [WATCHED],
      });

      await executorFor(conns).execute(automationId);
      const { run, titles } = await recordedRun(automationId);

      expect(titles).toEqual(['Brazil']);
      expect(run).toMatchObject({
        status: 'success',
        itemCount: 1,
        error: null,
        leftOut: { count: 1, facts: ['Watched'] },
      });
    });

    it('records a run that left out every title as a success with no items', async () => {
      const conns = connections();
      await enrichment();
      await catalogRefresh(['Alien', 'Brazil']);
      const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
        exclude: [WATCHED],
      });

      await executorFor(conns).execute(automationId);
      const { run } = await recordedRun(automationId);

      expect(run).toMatchObject({ status: 'success', itemCount: 0, leftOut: { count: 2 } });
    });

    it('keeps the note when the task fails', async () => {
      const conns = connections();
      await catalogRefresh(['Alien', 'Brazil']);
      await enrichment();
      await catalogRefresh(['Alien', 'Brazil', 'Collateral']);
      conns.deleteMovies.mockRejectedValueOnce(new Error('boom'));
      const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
        exclude: [WATCHED],
      });

      await executorFor(conns).execute(automationId);
      const { run } = await recordedRun(automationId);

      expect(run).toMatchObject({ status: 'error', error: 'boom', leftOut: { count: 1 } });
    });

    it('says nothing about left-out titles on a skipped run', async () => {
      const conns = connections();
      await catalogRefresh(['Alien', 'Brazil']);
      await enrichment();
      await resetMediaData(getDb());
      await catalogRefresh(['Alien', 'Brazil']);
      const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
        exclude: [WATCHED],
      });

      await executorFor(conns).execute(automationId);
      const { run } = await recordedRun(automationId);

      expect(run).toMatchObject({ status: 'skipped', leftOut: null });
    });
  });

  it('leaves out watched films when Enrichment runs before the moved Plex is linked', async () => {
    const conns = connections();
    await catalogRefresh(['Alien', 'Brazil']);
    await enrichment({ Alien: 5, Brazil: 0 });
    await providerSettingsService.update(plexId, serviceAt('http://plex-new:32400'));
    await enrichment({ Alien: 5, Brazil: 0 });
    await catalogRefresh(['Alien', 'Brazil']);
    const automationId = await automationOn(radarrId, 'deleteMovieWithFiles', {
      exclude: [WATCHED],
    });

    const first = executorFor(conns);
    await first.execute(automationId);
    expect(handedTo(conns.deleteMovies)).toEqual([]);
    expect((await first.readiness(automationId)).leftOut).toEqual({
      count: 2,
      facts: ['Watched'],
    });

    await enrichment({ Alien: 5, Brazil: 0 });
    await executorFor(conns).execute(automationId);
    expect(handedTo(conns.deleteMovies)).toEqual([RADARR_ID.Brazil]);
  });
});
