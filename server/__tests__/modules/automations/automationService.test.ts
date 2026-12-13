import { DataTypes, RuleKeys } from '@contract/schemas';
import { type Scope, scope } from '@contract/scope';
import { MetadataProviderType, automations } from '@server/database/schema';
import type { AppConfig } from '@server/kernel/config';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { ForbiddenError, NotFoundError, ValidationError } from '@server/kernel/errors';
import { DomainEventBus } from '@server/kernel/eventBus';
import { AutomationRunService } from '@server/modules/automations/automationRunService';
import { AutomationService } from '@server/modules/automations/automationService';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { ProviderSettingsService } from '@server/modules/providers';
import {
  automationServiceCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { serviceAt } from '@tests/helpers/providerAddress';
import { InMemorySchedule } from '@tests/helpers/schedule';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const ISO_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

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

const RADARR_TASKS = ['unmonitorMovie', 'triggerSearch', 'deleteMovieWithFiles'];
const SONARR_TASKS = ['unmonitorSeries', 'triggerSearch', 'deleteSeriesWithFiles'];

async function seedProvider(providerService: ProviderSettingsService) {
  return providerService.create({
    type: MetadataProviderType.RADARR,
    name: 'Test Radarr',
    ...serviceAt('http://localhost:7878'),
    apiKey: 'test-key',
    settings: { enabledTasks: RADARR_TASKS },
  });
}

async function seedQuery(queryService: MediaQueryService) {
  return queryService.create({ name: 'Test Query', contentType: 'movie', filters: [] });
}

describe('AutomationService', () => {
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
  });

  describe('create()', () => {
    it('returns a dto with query.contentType populated from the joined row', async () => {
      const query = await mediaQueryService.create({
        name: 'Movie Query',
        contentType: 'movie',
        filters: [],
      });
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'Test Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'key',
        settings: { enabledTasks: RADARR_TASKS },
      });

      const dto = await automationService.create({
        name: 'My Automation',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      expect(dto.query!.contentType).toBe('movie');
    });

    it('returns a dto with query.name and provider.type populated from the joined rows', async () => {
      const query = await mediaQueryService.create({
        name: 'My Query',
        contentType: 'movie',
        filters: [{ ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true }],
      });
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'Test Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'key',
        settings: { enabledTasks: RADARR_TASKS },
      });

      const dto = await automationService.create({
        name: 'My Automation',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      expect(dto.query!.name).toBe('My Query');
      expect(dto.query!.contentType).toBe('movie');
      expect(dto.provider!.name).toBe('Test Radarr');
      expect(dto.provider!.type).toBe(MetadataProviderType.RADARR);
    });

    it('returns createdAt and updatedAt as valid ISO 8601 strings', async () => {
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);

      const dto = await automationService.create({
        name: 'My Automation',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      expect(dto.createdAt).toMatch(ISO_REGEX);
      expect(dto.updatedAt).toMatch(ISO_REGEX);
    });

    it('rejects a taskId not enabled on that provider instance', async () => {
      const query = await seedQuery(mediaQueryService);
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'No Tasks Enabled',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'key',
        settings: { enabledTasks: [] },
      });

      await expect(
        automationService.create({
          name: 'Disabled Task Automation',
          queries: [{ queryId: query.id, role: 'include' }],
          providerId: provider.id,
          taskId: 'unmonitorMovie',
          schedule: '0 * * * *',
        })
      ).rejects.toThrow(/not enabled/i);
    });

    it('refuses to save an automation for a provider that does not exist, as not found', async () => {
      const query = await seedQuery(mediaQueryService);

      await expect(
        automationService.create({
          name: 'No such provider',
          queries: [{ queryId: query.id, role: 'include' }],
          providerId: 9999,
          taskId: 'unmonitorMovie',
          schedule: '0 * * * *',
        })
      ).rejects.toThrow(NotFoundError);
    });

    it('refuses to save a task the provider instance does not declare', async () => {
      const query = await seedQuery(mediaQueryService);
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'key',
        settings: { enabledTasks: ['unmonitorSeries'] },
      });

      await expect(
        automationService.create({
          name: 'Series task on Radarr',
          queries: [{ queryId: query.id, role: 'include' }],
          providerId: provider.id,
          taskId: 'unmonitorSeries',
          schedule: '0 * * * *',
        })
      ).rejects.toThrow(/does not declare/i);
    });

    it('rejects a task the scope declaration defers, even when it is enabled', async () => {
      const deferringRadarrSearch: Scope = {
        deferred: {
          ...scope.deferred,
          tasks: [{ providerType: 'RADARR', taskId: 'triggerSearch' }],
        },
      };
      const scoped = new AutomationService({
        ...automationServiceCollaborators(getDb()),
        db: getDb(),
        scope: deferringRadarrSearch,
      });
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);

      await expect(
        scoped.create({
          name: 'Search',
          queries: [{ queryId: query.id, role: 'include' }],
          providerId: provider.id,
          taskId: 'triggerSearch',
          schedule: '0 * * * *',
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('contentType compatibility validation', () => {
    it('throws ValidationError when a SONARR provider is paired with a movie query', async () => {
      const query = await mediaQueryService.create({
        name: 'Movie Query',
        contentType: 'movie',
        filters: [],
      });
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.SONARR,
        name: 'Test Sonarr',
        ...serviceAt('http://localhost:8989'),
        apiKey: 'key',
        settings: { enabledTasks: SONARR_TASKS },
      });

      await expect(
        automationService.create({
          name: 'Bad Automation',
          queries: [{ queryId: query.id, role: 'include' }],
          providerId: provider.id,
          taskId: 'unmonitorSeries',
          schedule: '0 * * * *',
        })
      ).rejects.toThrow(ValidationError);
    });

    it('throws ValidationError when a RADARR provider is paired with a show query', async () => {
      const query = await mediaQueryService.create({
        name: 'Show Query',
        contentType: 'series',
        filters: [],
      });
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'Test Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'key',
        settings: { enabledTasks: RADARR_TASKS },
      });

      await expect(
        automationService.create({
          name: 'Bad Automation',
          queries: [{ queryId: query.id, role: 'include' }],
          providerId: provider.id,
          taskId: 'unmonitorMovie',
          schedule: '0 * * * *',
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('list()', () => {
    it('returns only user automations when kind=user is specified', async () => {
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);
      const db = getDb();

      await automationService.create({
        name: 'User Automation',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });
      await db.insert(automations).values({
        name: 'system:identity-resolution',
        providerId: provider.id,
        taskId: 'identityResolution',
        schedule: '0 * * * *',
        kind: 'system',
      });

      const userOnly = await automationService.list({ kind: 'user' });
      expect(userOnly).toHaveLength(1);
      expect(userOnly[0].name).toBe('User Automation');
    });

    it('returns each automation with createdAt and updatedAt as valid ISO 8601 strings', async () => {
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);

      await automationService.create({
        name: 'Automation A',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });
      await automationService.create({
        name: 'Automation B',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'triggerSearch',
        schedule: '0 0 * * *',
      });

      const dtos = await automationService.list();
      expect(dtos).toHaveLength(2);
      for (const dto of dtos) {
        expect(dto.createdAt).toMatch(ISO_REGEX);
        expect(dto.updatedAt).toMatch(ISO_REGEX);
      }
    });
  });

  describe('getById()', () => {
    it('returns the automation with createdAt and updatedAt as valid ISO 8601 strings', async () => {
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);

      const created = await automationService.create({
        name: 'Automation C',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      const found = await automationService.getById(created.id);
      expect(found.createdAt).toMatch(ISO_REGEX);
      expect(found.updatedAt).toMatch(ISO_REGEX);
    });

    it('returns queries array with role and queryId for each source', async () => {
      const provider = await seedProvider(providerSettingsService);
      const queryA = await mediaQueryService.create({
        name: 'Include Q',
        contentType: 'movie',
        filters: [],
      });
      const queryB = await mediaQueryService.create({
        name: 'Exclude Q',
        contentType: 'movie',
        filters: [],
      });

      const created = await automationService.create({
        name: 'Multi-query Automation',
        queries: [
          { queryId: queryA.id, role: 'include', sortOrder: 0 },
          { queryId: queryB.id, role: 'exclude', sortOrder: 1 },
        ],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      const found = await automationService.getById(created.id);
      expect(found.queries).toHaveLength(2);
      expect(found.queries).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ queryId: queryA.id, role: 'include' }),
          expect.objectContaining({ queryId: queryB.id, role: 'exclude' }),
        ])
      );
    });
  });

  describe('delete()', () => {
    it('throws ForbiddenError when the automation has kind=system', async () => {
      const provider = await seedProvider(providerSettingsService);
      const db = getDb();
      const [row] = await db
        .insert(automations)
        .values({
          name: 'system:identity-resolution',
          providerId: provider.id,
          taskId: 'identityResolution',
          schedule: '0 * * * *',
          kind: 'system',
        })
        .returning();

      await expect(automationService.delete(row.id)).rejects.toThrow(ForbiddenError);
    });
  });

  describe('updateStatus()', () => {
    it('throws ForbiddenError when the automation has kind=system', async () => {
      const provider = await seedProvider(providerSettingsService);
      const db = getDb();
      const [row] = await db
        .insert(automations)
        .values({
          name: 'system:enrichment',
          providerId: provider.id,
          taskId: 'enrichment',
          schedule: '0 */6 * * *',
          kind: 'system',
        })
        .returning();

      await expect(automationService.updateStatus(row.id, 'disabled')).rejects.toThrow(
        ForbiddenError
      );
    });

    it('returns a dto with query.name and provider.type populated from the joined rows', async () => {
      const query = await mediaQueryService.create({
        name: 'Status Query',
        contentType: 'series',
        filters: [],
      });
      const provider = await providerSettingsService.create({
        type: MetadataProviderType.SONARR,
        name: 'Test Sonarr',
        ...serviceAt('http://localhost:8989'),
        apiKey: 'key',
        settings: { enabledTasks: SONARR_TASKS },
      });

      const created = await automationService.create({
        name: 'Status Automation',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorSeries',
        schedule: '0 * * * *',
      });

      const dto = await automationService.updateStatus(created.id, 'disabled');
      expect(dto.status).toBe('disabled');
      expect(dto.query!.name).toBe('Status Query');
      expect(dto.provider!.name).toBe('Test Sonarr');
      expect(dto.provider!.type).toBe(MetadataProviderType.SONARR);
    });

    it('returns updatedAt as a valid ISO 8601 string', async () => {
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);

      const created = await automationService.create({
        name: 'Automation D',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });

      const updated = await automationService.updateStatus(created.id, 'disabled');
      expect(updated.createdAt).toMatch(ISO_REGEX);
      expect(updated.updatedAt).toMatch(ISO_REGEX);
    });
  });

  describe('last run', () => {
    let runService: AutomationRunService;

    beforeEach(() => {
      runService = new AutomationRunService({ db: getDb() });
    });

    async function seedAutomation(name = 'Nightly') {
      const provider = await seedProvider(providerSettingsService);
      const query = await seedQuery(mediaQueryService);
      return automationService.create({
        name,
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule: '0 * * * *',
      });
    }

    it("is the automation's latest executed run, at the time that run started", async () => {
      const automation = await seedAutomation();
      await runService.createRun({ automationId: automation.id, status: 'success', itemCount: 4 });
      const latest = await runService.createRun({
        automationId: automation.id,
        status: 'error',
        itemCount: 2,
        error: 'Radarr timed out',
      });

      const { lastRun } = await automationService.getById(automation.id);

      expect(lastRun).toEqual({
        at: latest.ranAt.toISOString(),
        itemCount: 2,
        status: 'error',
        error: 'Radarr timed out',
      });
    });

    it('stays the executed run when a later run is skipped', async () => {
      const automation = await seedAutomation();
      const executed = await runService.createRun({
        automationId: automation.id,
        status: 'success',
        itemCount: 4,
      });
      await runService.createRun({
        automationId: automation.id,
        status: 'skipped',
        error: 'Tags filter names a provider that is not active',
      });

      const { lastRun } = await automationService.getById(automation.id);

      expect(lastRun).toEqual({
        at: executed.ranAt.toISOString(),
        itemCount: 4,
        status: 'success',
      });
    });

    it('stays the run before when a later run is still underway', async () => {
      const automation = await seedAutomation();
      const executed = await runService.createRun({
        automationId: automation.id,
        status: 'error',
        itemCount: 1,
        error: 'Radarr timed out',
      });
      await runService.beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: { contentType: 'movie', mediaItemIds: [] },
      });

      const { lastRun } = await automationService.getById(automation.id);

      expect(lastRun).toEqual({
        at: executed.ranAt.toISOString(),
        itemCount: 1,
        status: 'error',
        error: 'Radarr timed out',
      });
    });

    it("of a system job is the job's latest executed run", async () => {
      const [job] = await getDb()
        .insert(automations)
        .values({
          name: 'system:library-refresh',
          taskId: 'libraryRefresh',
          schedule: '0 * * * *',
          kind: 'system',
        })
        .returning();
      const run = await runService.createRun({
        automationId: job.id,
        status: 'success',
        itemCount: 120,
        kind: 'system',
      });

      const { lastRun } = await automationService.getById(job.id);

      expect(lastRun).toEqual({ at: run.ranAt.toISOString(), itemCount: 120, status: 'success' });
    });

    it('is shown, when automations are listed, for each automation from its own runs', async () => {
      const nightly = await seedAutomation('Nightly');
      const weekly = await seedAutomation('Weekly');
      const never = await seedAutomation('Never run');
      const nightlyRun = await runService.createRun({
        automationId: nightly.id,
        status: 'success',
        itemCount: 3,
      });
      const weeklyRun = await runService.createRun({
        automationId: weekly.id,
        status: 'error',
        itemCount: 0,
        error: 'Radarr timed out',
      });

      const listed = new Map((await automationService.list()).map((a) => [a.id, a.lastRun]));

      expect(listed.get(nightly.id)).toEqual({
        at: nightlyRun.ranAt.toISOString(),
        itemCount: 3,
        status: 'success',
      });
      expect(listed.get(weekly.id)).toEqual({
        at: weeklyRun.ranAt.toISOString(),
        itemCount: 0,
        status: 'error',
        error: 'Radarr timed out',
      });
      expect(listed.get(never.id)).toBeUndefined();
    });
  });

  describe('the schedule', () => {
    let schedule: InMemorySchedule;
    let scheduled: AutomationService;
    let providers: ProviderSettingsService;

    beforeEach(() => {
      schedule = new InMemorySchedule();
      const db = getDb();
      const eventBus = new DomainEventBus();
      providers = new ProviderSettingsService({ db, eventBus });
      scheduled = new AutomationService({
        ...automationServiceCollaborators(db),
        db,
        automationScheduler: schedule,
        eventBus,
      });
    });

    async function saveAutomation(schedule = '0 * * * *') {
      const provider = await seedProvider(providers);
      const query = await seedQuery(mediaQueryService);
      return scheduled.create({
        name: 'Nightly',
        queries: [{ queryId: query.id, role: 'include' }],
        providerId: provider.id,
        taskId: 'unmonitorMovie',
        schedule,
      });
    }

    it('saving an automation puts it on the schedule', async () => {
      const automation = await saveAutomation('0 3 * * *');

      expect(schedule.onSchedule.get(automation.id)).toBe('0 3 * * *');
    });

    it('an automation refused at save is never put on the schedule', async () => {
      await expect(saveAutomation('not a cron')).rejects.toThrow('Invalid cron expression');

      expect(schedule.onSchedule.size).toBe(0);
    });

    it('disabling an automation takes it off the schedule', async () => {
      const automation = await saveAutomation();

      await scheduled.updateStatus(automation.id, 'disabled');

      expect(schedule.onSchedule.has(automation.id)).toBe(false);
    });

    it('enabling a disabled automation puts it back on the schedule', async () => {
      const automation = await saveAutomation('0 3 * * *');
      await scheduled.updateStatus(automation.id, 'disabled');

      await scheduled.updateStatus(automation.id, 'active');

      expect(schedule.onSchedule.get(automation.id)).toBe('0 3 * * *');
    });

    it('deleting an automation takes it off the schedule', async () => {
      const automation = await saveAutomation();

      await scheduled.delete(automation.id);

      expect(schedule.onSchedule.has(automation.id)).toBe(false);
    });

    it('deleting its provider takes an automation off the schedule', async () => {
      const automation = await saveAutomation();

      await providers.delete(automation.provider!.id);

      await expect.poll(() => schedule.onSchedule.has(automation.id)).toBe(false);
    });

    it('starting Warden puts exactly its active automations on the schedule', async () => {
      const [active, disabled] = await getDb()
        .insert(automations)
        .values([
          { name: 'Nightly', taskId: 'unmonitorMovie', schedule: '0 3 * * *', status: 'active' },
          { name: 'Weekly', taskId: 'unmonitorMovie', schedule: '0 4 * * 0', status: 'disabled' },
        ])
        .returning();

      await scheduled.start();

      expect(schedule.onSchedule).toEqual(new Map([[active.id, '0 3 * * *']]));
      expect(schedule.onSchedule.has(disabled.id)).toBe(false);
    });

    it('starting Warden closes runs a previous stop left underway', async () => {
      const automation = await saveAutomation();
      await new AutomationRunService({ db: getDb() }).beginRun({
        automationId: automation.id,
        kind: 'user',
        targets: { contentType: 'movie', mediaItemIds: [] },
      });

      await scheduled.start();

      const { lastRun } = await scheduled.getById(automation.id);
      expect(lastRun?.status).toBe('error');
      expect(lastRun?.error).toMatch(/may have changed/);
    });

    it('stopping Warden takes every automation off the schedule', async () => {
      await saveAutomation('0 3 * * *');
      await saveAutomation('0 4 * * *');

      scheduled.stop();

      expect(schedule.onSchedule.size).toBe(0);
    });
  });
});
