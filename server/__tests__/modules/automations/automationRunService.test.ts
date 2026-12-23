import type { ItemOutcome } from '@contract/schemas';
import { MetadataProviderType, mediaIdentity, mediaItems } from '@server/database/schema';
/**
 * AutomationRunService tests.
 *
 * Uses a real in-memory SQLite DB (migrations applied on each beforeEach).
 * No mocking of persistence — tests the real query contract.
 *
 * Run: vitest run --project server
 */
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import {
  AutomationRunService,
  type RunTargets,
} from '@server/modules/automations/automationRunService';
import { AutomationService } from '@server/modules/automations/automationService';
import type { NormalizedMovie } from '@server/modules/media';
import { resetMediaData } from '@server/modules/media/mediaReset';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { ProviderSettingsService } from '@server/modules/providers';
import { appConfig } from '@tests/factories/serverOnly';
import {
  automationServiceCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { serviceAt } from '@tests/helpers/providerAddress';
import { and, eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testConfig = appConfig();

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

async function seedFixtures() {
  const db = getDb();
  const providerService = new ProviderSettingsService({ ...providerSettingsCollaborators(), db });
  const mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });
  const automationService = new AutomationService({ ...automationServiceCollaborators(db), db });

  const provider = await providerService.create({
    type: MetadataProviderType.RADARR,
    name: 'Test Radarr',
    ...serviceAt('http://localhost:7878'),
    apiKey: 'test-key',
    settings: { enabledTasks: ['unmonitorMovie', 'triggerSearch', 'deleteMovieWithFiles'] },
  });
  const query = await mediaQueryService.create({
    name: 'All Movies',
    contentType: 'movie',
    filters: [],
  });
  const automation = await automationService.create({
    name: 'Nightly Cleanup',
    queries: [{ queryId: query.id, role: 'include' }],
    providerId: provider.id,
    taskId: 'unmonitorMovie',
    schedule: '0 2 * * *',
  });

  return { automation, provider, automationService, providerService };
}

/** A Radarr catalog item as the executor targets it. */
function catalogMovie(providerId: number, radarrId: number, title: string): NormalizedMovie {
  return {
    _sourceIds: { radarr: radarrId, providerId, tmdb: radarrId * 100 },
    contentType: 'movie',
    title,
  };
}

/** A movie query's run targets: each item's copy in the library copy, recorded if new. */
async function movies(...items: NormalizedMovie[]): Promise<RunTargets> {
  const db = getDb();
  const mediaItemIds: number[] = [];
  for (const item of items) {
    const providerId = item._sourceIds.providerId!;
    const externalId = item._sourceIds.radarr!;
    const [existing] = await db
      .select({ id: mediaItems.id })
      .from(mediaItems)
      .where(and(eq(mediaItems.providerId, providerId), eq(mediaItems.externalId, externalId)));
    if (existing) {
      mediaItemIds.push(existing.id);
      continue;
    }
    const [title] = await db
      .insert(mediaIdentity)
      .values({
        contentType: 'movie',
        tmdbId: item._sourceIds.tmdb,
        title: item.title,
        year: item.year,
      })
      .returning();
    const [copy] = await db
      .insert(mediaItems)
      .values({ providerId, externalId, mediaIdentityId: title.id })
      .returning();
    mediaItemIds.push(copy.id);
  }
  return { contentType: 'movie', mediaItemIds };
}

/** Each run item's outcome by title, for every item of the run. */
async function outcomesOf(service: AutomationRunService, runId: number, count: number) {
  const { data } = await service.listRunItems(runId, { limit: count });
  return Object.fromEntries(data.map((item) => [item.title, item.outcome]));
}

/** How many statements the database client was sent while `work` ran. */
async function statementsSentBy(work: () => Promise<unknown>): Promise<number> {
  const client = getDb().$client;
  const execute = vi.spyOn(client, 'execute');
  const batch = vi.spyOn(client, 'batch');
  try {
    await work();
    return (
      execute.mock.calls.length +
      batch.mock.calls.reduce((sent, [statements]) => sent + statements.length, 0)
    );
  } finally {
    execute.mockRestore();
    batch.mockRestore();
  }
}

const OUTCOMES: ItemOutcome[] = ['done', 'notDone', 'unconfirmed'];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('AutomationRunService', () => {
  let service: AutomationRunService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    service = new AutomationRunService({ db: getDb() });
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  // ─── createRun ────────────────────────────────────────────────────────────

  describe('createRun', () => {
    it('persists a success run and returns a dto with automation name', async () => {
      const { automation } = await seedFixtures();

      const dto = await service.createRun({
        automationId: automation.id,
        status: 'success',
        itemCount: 3,
      });

      expect(dto.automationId).toBe(automation.id);
      expect(dto.automationName).toBe('Nightly Cleanup');
      expect(dto.status).toBe('success');
      expect(dto.itemCount).toBe(3);
      expect(dto.error).toBeNull();
      expect(dto.id).toBeGreaterThan(0);
      expect(dto.ranAt).toBeInstanceOf(Date);
    });

    it('persists an error run with error message', async () => {
      const { automation } = await seedFixtures();

      const dto = await service.createRun({
        automationId: automation.id,
        status: 'error',
        itemCount: 0,
        error: 'Connection refused',
      });

      expect(dto.status).toBe('error');
      expect(dto.error).toBe('Connection refused');
    });

    it('persists a run with null itemCount when omitted', async () => {
      const { automation } = await seedFixtures();

      const dto = await service.createRun({
        automationId: automation.id,
        status: 'success',
      });

      expect(dto.itemCount).toBeNull();
    });

    it('records a source copy targeted twice once', async () => {
      const { automation, provider } = await seedFixtures();
      const heat = catalogMovie(provider.id, 1, 'Heat');

      await expect(
        service.createRun({
          automationId: automation.id,
          status: 'success',
          targets: await movies(heat, heat),
        })
      ).resolves.toMatchObject({ status: 'success' });

      const [run] = await service.listRuns({ automationId: automation.id });
      const items = await service.listRunItems(run.id);
      expect(items.data.map((i) => i.title)).toEqual(['Heat']);
    });
  });

  // ─── listRuns ─────────────────────────────────────────────────────────────

  describe('listRuns', () => {
    it('returns an empty array when no runs exist', async () => {
      const runs = await service.listRuns();
      expect(runs).toEqual([]);
    });

    it('returns runs ordered by ranAt descending', async () => {
      const { automation } = await seedFixtures();

      await service.createRun({ automationId: automation.id, status: 'success', itemCount: 1 });
      await service.createRun({ automationId: automation.id, status: 'error', itemCount: 0 });

      const runs = await service.listRuns();

      expect(runs).toHaveLength(2);
      // Most recent first: the second insert should be first
      expect(runs[0].status).toBe('error');
      expect(runs[1].status).toBe('success');
    });

    it('filters runs by automationId', async () => {
      const db = getDb();
      const providerService = new ProviderSettingsService({
        ...providerSettingsCollaborators(),
        db,
      });
      const mediaQueryService = new MediaQueryService({
        db,
        filterReadiness: filterReadinessOver(db),
      });
      const automationService = new AutomationService({
        ...automationServiceCollaborators(db),
        db,
      });

      const provider = await providerService.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'key',
        settings: { enabledTasks: ['unmonitorMovie', 'triggerSearch', 'deleteMovieWithFiles'] },
      });
      const query = await mediaQueryService.create({
        name: 'Q',
        contentType: 'movie',
        filters: [],
      });

      const auto1 = await automationService.create({
        name: 'Auto 1',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '* * * * *',
      });
      const auto2 = await automationService.create({
        name: 'Auto 2',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '* * * * *',
      });

      await service.createRun({ automationId: auto1.id, status: 'success' });
      await service.createRun({ automationId: auto2.id, status: 'error' });

      const runs = await service.listRuns({ automationId: auto1.id });

      expect(runs).toHaveLength(1);
      expect(runs[0].automationId).toBe(auto1.id);
    });

    it('respects limit and offset', async () => {
      const { automation } = await seedFixtures();

      await service.createRun({ automationId: automation.id, status: 'success', itemCount: 1 });
      await service.createRun({ automationId: automation.id, status: 'success', itemCount: 2 });
      await service.createRun({ automationId: automation.id, status: 'success', itemCount: 3 });

      const page1 = await service.listRuns({ limit: 2, offset: 0 });
      const page2 = await service.listRuns({ limit: 2, offset: 2 });

      expect(page1).toHaveLength(2);
      expect(page2).toHaveLength(1);
    });
  });

  // ─── listItemRuns ─────────────────────────────────────────────────────────

  describe('countRuns', () => {
    it('counts every run, not a page of them', async () => {
      const { automation } = await seedFixtures();
      for (let i = 0; i < 3; i += 1) {
        await service.createRun({ automationId: automation.id, status: 'success' });
      }
      expect((await service.listRuns({ limit: 1 })).length).toBe(1);
      expect(await service.countRuns()).toBe(3);
      expect(await service.countRuns({ automationId: automation.id + 1 })).toBe(0);
    });
  });

  describe('a run outlives its media rows', () => {
    it('still lists a title as removed after the media data is reset', async () => {
      const { automation, provider } = await seedFixtures();
      const run = await service.createRun({
        automationId: automation.id,
        status: 'success',
        targets: await movies(catalogMovie(provider.id, 1, 'Heat')),
      });
      await resetMediaData(getDb());

      const { data, total } = await service.listRunItems(run.id);

      expect(total).toBe(1);
      expect(data[0]).toMatchObject({ title: 'Heat', mediaItemId: null, deleted: true });
    });
  });

  describe('a run outlives its automation', () => {
    async function runWithAnItem() {
      const fixtures = await seedFixtures();
      const run = await service.createRun({
        automationId: fixtures.automation.id,
        status: 'success',
        targets: await movies(catalogMovie(fixtures.provider.id, 1, 'Heat')),
      });
      return { ...fixtures, run };
    }

    it('keeps a run, with its run items, when its automation is deleted', async () => {
      const { automation, automationService, run } = await runWithAnItem();

      await automationService.delete(automation.id);

      expect(await service.countRuns()).toBe(1);
      expect((await service.listRunItems(run.id)).total).toBe(1);
    });

    it("lists a deleted automation's run, named as the automation was named", async () => {
      const { automation, automationService, run } = await runWithAnItem();

      await automationService.delete(automation.id);

      const runs = await service.listRuns();
      expect(runs.map((r) => [r.id, r.automationName])).toEqual([[run.id, 'Nightly Cleanup']]);
    });

    it("lists a deleted automation's run among the runs that targeted a title", async () => {
      const { automation, automationService, run } = await runWithAnItem();
      const [heat] = (await service.listRunItems(run.id)).data;

      await automationService.delete(automation.id);

      const runs = await service.listItemRuns(heat.mediaItemId as number);
      expect(runs.map((r) => r.id)).toEqual([run.id]);
    });

    it('keeps a run, with its run items, when its provider is deleted', async () => {
      const { provider, providerService, run } = await runWithAnItem();

      await providerService.delete(provider.id);

      expect(await service.countRuns()).toBe(1);
      expect((await service.listRunItems(run.id)).total).toBe(1);
    });
  });

  describe('listItemRuns', () => {
    it('lists the runs that targeted an item, newest first', async () => {
      const { automation, provider } = await seedFixtures();
      const heat = catalogMovie(provider.id, 1, 'Heat');
      const ronin = catalogMovie(provider.id, 2, 'Ronin');

      const first = await service.createRun({
        automationId: automation.id,
        status: 'success',
        targets: await movies(heat),
      });
      await service.createRun({
        automationId: automation.id,
        status: 'success',
        targets: await movies(ronin),
      });
      const third = await service.createRun({
        automationId: automation.id,
        status: 'error',
        targets: await movies(heat, ronin),
      });
      const [heatCopy] = (await service.listRunItems(first.id)).data;

      const runs = await service.listItemRuns(heatCopy.mediaItemId as number);

      expect(runs.map((r) => r.id)).toEqual([third.id, first.id]);
    });
  });

  // ─── listRunItems ─────────────────────────────────────────────────────────

  describe('an interrupted run', () => {
    it('leaves every title of an interrupted run not confirmed', async () => {
      const { automation, provider } = await seedFixtures();
      const run = await service.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: await movies(
          catalogMovie(provider.id, 1, 'Alien'),
          catalogMovie(provider.id, 2, 'Brazil')
        ),
      });

      await service.closeInterruptedRuns();

      expect(await outcomesOf(service, run.id, 2)).toEqual({
        Alien: 'unconfirmed',
        Brazil: 'unconfirmed',
      });
      expect((await service.listRuns())[0].status).toBe('error');
    });
  });

  describe('outcomes', () => {
    it("records each title's outcome, leaving one it was not told about not confirmed", async () => {
      const { automation, provider } = await seedFixtures();
      const targets = await movies(
        catalogMovie(provider.id, 1, 'Alien'),
        catalogMovie(provider.id, 2, 'Brazil'),
        catalogMovie(provider.id, 3, 'Collateral')
      );
      const [alien, brazil] = targets.mediaItemIds;
      const run = await service.beginRun({ automationId: automation.id, kind: 'user', targets });

      await service.finishRun(run.id, {
        status: 'error',
        itemCount: 3,
        outcomes: new Map<number, ItemOutcome>([
          [alien, 'done'],
          [brazil, 'notDone'],
        ]),
      });

      expect(await outcomesOf(service, run.id, 3)).toEqual({
        Alien: 'done',
        Brazil: 'notDone',
        Collateral: 'unconfirmed',
      });
    });

    it("leaves another run's outcomes for the same title alone", async () => {
      const { automation, provider } = await seedFixtures();
      const first = await service.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: await movies(catalogMovie(provider.id, 1, 'Alien')),
      });
      const second = await service.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: await movies(catalogMovie(provider.id, 1, 'Alien')),
      });

      await service.finishRun(second.id, {
        status: 'success',
        itemCount: 1,
        outcomes: new Map<number, ItemOutcome>([
          [(await movies(catalogMovie(provider.id, 1, 'Alien'))).mediaItemIds[0], 'done'],
        ]),
      });

      expect(await outcomesOf(service, second.id, 1)).toEqual({ Alien: 'done' });
      expect(await outcomesOf(service, first.id, 1)).toEqual({ Alien: 'unconfirmed' });
    });

    it('keeps each outcome after the library data is reset', async () => {
      const { automation, provider } = await seedFixtures();
      const targets = await movies(
        catalogMovie(provider.id, 1, 'Alien'),
        catalogMovie(provider.id, 2, 'Brazil')
      );
      const run = await service.beginRun({ automationId: automation.id, kind: 'user', targets });
      await service.finishRun(run.id, {
        status: 'error',
        itemCount: 2,
        outcomes: new Map<number, ItemOutcome>([
          [targets.mediaItemIds[0], 'done'],
          [targets.mediaItemIds[1], 'notDone'],
        ]),
      });

      await resetMediaData(getDb());

      expect(await outcomesOf(service, run.id, 2)).toEqual({ Alien: 'done', Brazil: 'notDone' });
    });

    it('saves outcomes in as many statements for 300 titles as for 3', async () => {
      const { automation, provider } = await seedFixtures();
      const finishWith = async (count: number) => {
        const movieList = Array.from({ length: count }, (_, i) =>
          catalogMovie(provider.id, count * 1000 + i + 1, `Film ${count}-${i}`)
        );
        const targets = await movies(...movieList);
        const run = await service.beginRun({ automationId: automation.id, kind: 'user', targets });
        const outcomes = new Map(
          targets.mediaItemIds.map((id, i) => [id, OUTCOMES[i % OUTCOMES.length]] as const)
        );

        const statements = await statementsSentBy(() =>
          service.finishRun(run.id, { status: 'error', itemCount: count, outcomes })
        );

        const expected = Object.fromEntries(
          movieList.map((movie, i) => [movie.title, OUTCOMES[i % OUTCOMES.length]])
        );
        expect(await outcomesOf(service, run.id, count)).toEqual(expected);
        return statements;
      };

      expect(await finishWith(300)).toBe(await finishWith(3));
    });
  });

  describe('listRunItems', () => {
    it("pages a run's items by title, with the total across all pages", async () => {
      const { automation, provider } = await seedFixtures();
      const titles = ['Heat', 'Alien', 'Ronin', 'Brazil', 'Collateral'];
      const run = await service.createRun({
        automationId: automation.id,
        status: 'success',
        targets: await movies(...titles.map((title, i) => catalogMovie(provider.id, i + 1, title))),
      });

      const page1 = await service.listRunItems(run.id, { limit: 2, offset: 0 });
      const page2 = await service.listRunItems(run.id, { limit: 2, offset: 2 });

      expect(page1.data.map((i) => i.title)).toEqual(['Alien', 'Brazil']);
      expect(page2.data.map((i) => i.title)).toEqual(['Collateral', 'Heat']);
      expect(page1.total).toBe(5);
    });
  });

  describe('a run keeps what it left out', () => {
    it('keeps what a run left out after it finishes and after the library is reset', async () => {
      const { automation, provider } = await seedFixtures();
      const run = await service.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: {
          ...(await movies(catalogMovie(provider.id, 1, 'Heat'))),
          leftOut: { count: 2, facts: ['Watched'] },
        },
      });
      await service.finishRun(run.id, { status: 'success', itemCount: 1 });
      await resetMediaData(getDb());

      const [listed] = await service.listRuns({ automationId: automation.id });

      expect(listed.leftOut).toEqual({ count: 2, facts: ['Watched'] });
    });

    it('says nothing was left out when nothing was', async () => {
      const { automation, provider } = await seedFixtures();
      const run = await service.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: await movies(catalogMovie(provider.id, 1, 'Heat')),
      });
      await service.finishRun(run.id, { status: 'success', itemCount: 1 });

      const [listed] = await service.listRuns({ automationId: automation.id });

      expect(listed.leftOut).toBeNull();
    });
  });
});
