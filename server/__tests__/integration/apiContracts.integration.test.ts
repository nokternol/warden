import {
  AutomationSchema,
  DataTypes,
  MediaQueryRecordSchema,
  ProviderSchema,
  RuleKeys,
} from '@contract/schemas';
import { buildContainer } from '@server/container';
import { MetadataProviderType } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createAutomationProcedures } from '@server/modules/automations';
import { AutomationService } from '@server/modules/automations/automationService';
import { createMediaQueryProcedures } from '@server/modules/mediaQueries';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { ProviderSettingsService } from '@server/modules/providers';
import { createProvidersProcedures } from '@server/modules/providers';
import { createMockConfig } from '@tests/factories';
import { createApiClient, expectErrorResponse } from '@tests/helpers/api';
import {
  automationServiceCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { serviceAt } from '@tests/helpers/providerAddress';
import express, { type Express } from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('API shape contracts — real server responses', () => {
  let client: ReturnType<typeof createApiClient>;
  let seededQueryId: number;
  let seededProviderId: number;
  let seededAutomationId: number;

  beforeAll(async () => {
    const mockConfig = createMockConfig({
      NODE_ENV: 'test',
      PORT: 5071,
      DB_PATH: ':memory:',
      DB_LOGGING: false,
    });
    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }

    const config = loadConfig();
    const db = await initializeDatabase(config);
    const container = buildContainer({ config, db });

    const providerService = new ProviderSettingsService({ ...providerSettingsCollaborators(), db });
    const mediaQueryService = new MediaQueryService({
      db,
      filterReadiness: filterReadinessOver(db),
    });
    const automationService = new AutomationService({ ...automationServiceCollaborators(db), db });

    const provider = await providerService.create({
      type: MetadataProviderType.RADARR,
      name: 'Test Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'test-key',
      settings: { enabledTasks: ['unmonitorMovie', 'triggerSearch', 'deleteMovieWithFiles'] },
    });
    const query = await mediaQueryService.create({
      name: 'Test Query',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
    });
    const automation = await automationService.create({
      name: 'Test Automation',
      queries: [{ queryId: query.id, role: 'include' }],
      providerId: provider.id,
      taskId: 'unmonitorMovie',
      schedule: '0 2 * * *',
    });

    seededQueryId = query.id;
    seededProviderId = provider.id;
    seededAutomationId = automation.id;

    const app: Express = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = { id: 1 } as unknown as NonNullable<typeof req.user>;
      next();
    });
    app.use(serveApi({ mediaQueries: createMediaQueryProcedures(container.cradle) }));
    app.use(serveApi({ automations: createAutomationProcedures(container.cradle) }));
    app.use(serveApi({ providers: createProvidersProcedures(container.cradle) }));
    app.use(errorHandlerMiddleware);

    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  // ─── GET responses ──────────────────────────────────────────────────────────

  it('GET /api/media-queries items match MediaQueryRecordSchema', async () => {
    const res = await client.get('/api/media-queries');
    expect(res.status).toBe(200);
    const items = (res.body as { data: unknown[] }).data;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const result = MediaQueryRecordSchema.safeParse(item);
      expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
    }
  });

  it('GET /api/automations items match AutomationSchema', async () => {
    const res = await client.get('/api/automations');
    expect(res.status).toBe(200);
    const items = (res.body as { data: unknown[] }).data;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const result = AutomationSchema.safeParse(item);
      expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
    }
  });

  it('GET /api/providers items match ProviderSchema', async () => {
    const res = await client.get('/api/providers');
    expect(res.status).toBe(200);
    const items = (res.body as { data: unknown[] }).data;
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) {
      const result = ProviderSchema.safeParse(item);
      expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
    }
  });

  // ─── POST / PATCH responses ─────────────────────────────────────────────────

  it('POST /api/media-queries response matches MediaQueryRecordSchema', async () => {
    const res = await client.post('/api/media-queries', {
      name: 'Contract test query',
      contentType: 'series',
      filters: [{ ruleKey: 'monitored', value: true }],
    });
    expect(res.status).toBe(200);
    const result = MediaQueryRecordSchema.safeParse((res.body as { data: unknown }).data);
    expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
  });

  it('saving a query refuses a filter whose value is the wrong type for its rule', async () => {
    const res = await client.post('/api/media-queries', {
      name: 'Wrong type',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.requestStatus, value: '2' }],
    });
    expectErrorResponse(res, 400);
  });

  it('POST /api/automations response matches AutomationSchema', async () => {
    const res = await client.post('/api/automations', {
      name: 'Contract test automation',
      queryId: seededQueryId,
      providerId: seededProviderId,
      taskId: 'unmonitorMovie',
      schedule: '0 3 * * *',
    });
    expect(res.status).toBe(200);
    const result = AutomationSchema.safeParse((res.body as { data: unknown }).data);
    expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
  });

  it('PATCH /api/automations/:id/status response matches AutomationSchema', async () => {
    const res = await client.patch(`/api/automations/${seededAutomationId}/status`, {
      status: 'disabled',
    });
    expect(res.status).toBe(200);
    const result = AutomationSchema.safeParse((res.body as { data: unknown }).data);
    expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
  });

  it('POST /api/providers response matches ProviderSchema', async () => {
    const res = await client.post('/api/providers', {
      type: 'SONARR',
      name: 'Contract test Sonarr',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'test-key',
    });
    expect(res.status).toBe(200);
    const result = ProviderSchema.safeParse((res.body as { data: unknown }).data);
    expect(result.success, JSON.stringify(result.error?.format())).toBe(true);
  });
});
