import { buildContainer } from '@server/container';
import { MetadataProviderType, automations } from '@server/database/schema';
/**
 * POST /api/automations/:id/run — Phase 3 Run Now
 * Async 202 + background execute; unknown id → 404; kind-agnostic and ignores disabled.
 */
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createAutomationProcedures } from '@server/modules/automations';
import { AutomationService } from '@server/modules/automations/automationService';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { ProviderSettingsService } from '@server/modules/providers';
import { createMockConfig } from '@tests/factories';
import { createApiClient } from '@tests/helpers/api';
import {
  automationServiceCollaborators,
  providerSettingsCollaborators,
} from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { serviceAt } from '@tests/helpers/providerAddress';
import express, { type Express } from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

describe('POST /api/automations/:id/run — Phase 3', () => {
  let client: ReturnType<typeof createApiClient>;
  let systemAutomationId: number;
  let container: ReturnType<typeof buildContainer>;

  async function runsFor(automationId: number): Promise<unknown[]> {
    const res = await client.get(`/api/automations/runs?automationId=${automationId}`);
    return (res.body as { data: { data: unknown[] } }).data.data;
  }

  beforeAll(async () => {
    const mockConfig = createMockConfig({
      NODE_ENV: 'test',
      PORT: 5093,
      DB_PATH: ':memory:',
      DB_LOGGING: false,
    });
    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }

    const config = loadConfig();
    const db = await initializeDatabase(config);
    container = buildContainer({ config, db });

    // A system automation with an unrecognised task fails fast and deterministically —
    // it records a run without depending on any external provider HTTP.
    const [systemRow] = await db
      .insert(automations)
      .values({ name: 'sys:noop', taskId: 'system:noop', schedule: '0 * * * *', kind: 'system' })
      .returning();
    systemAutomationId = systemRow.id;

    const app: Express = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = { id: 1 } as unknown as NonNullable<typeof req.user>;
      next();
    });
    app.use(serveApi({ automations: createAutomationProcedures(container.cradle) }));
    app.use(errorHandlerMiddleware);

    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('returns 202 immediately and records a run for the automation', async () => {
    const res = await client.post(`/api/automations/${systemAutomationId}/run`);

    expect(res.status).toBe(202);
    await expect.poll(async () => (await runsFor(systemAutomationId)).length).toBeGreaterThan(0);
  });

  it('starts a Run Now carrying the findings the user chose to proceed past', async () => {
    const execute = vi
      .spyOn(container.cradle.automationExecutor, 'execute')
      .mockResolvedValue(undefined);

    const res = await client
      .post(`/api/automations/${systemAutomationId}/run`)
      .send({ consentedFindings: ['no-data:1:requestStatus:4'] });

    expect(res.status).toBe(202);
    expect(execute).toHaveBeenCalledWith(systemAutomationId, {
      trigger: 'runNow',
      consentedFindings: ['no-data:1:requestStatus:4'],
    });
    execute.mockRestore();
  });

  it('answers 409 to a sign-off for a finding that is not awaiting one', async () => {
    const res = await client
      .post(`/api/automations/${systemAutomationId}/sign-offs`)
      .send({ findingId: 'no-data:1:requestStatus:4' });

    expect(res.status).toBe(409);
  });

  it('returns 404 for an unknown automation id', async () => {
    const res = await client.post('/api/automations/999999/run');

    expect(res.status).toBe(404);
  });

  it('runs a disabled automation once (status is not a gate)', async () => {
    const [disabledRow] = await getDb()
      .insert(automations)
      .values({
        name: 'sys:disabled',
        taskId: 'system:noop',
        schedule: '0 * * * *',
        kind: 'system',
        status: 'disabled',
      })
      .returning();

    const res = await client.post(`/api/automations/${disabledRow.id}/run`);

    expect(res.status).toBe(202);
    await expect.poll(async () => (await runsFor(disabledRow.id)).length).toBeGreaterThan(0);
  });

  it('records a skipped run, not a success, for an automation that is no longer valid', async () => {
    const db = getDb();
    const providers = new ProviderSettingsService({ ...providerSettingsCollaborators(), db });
    const provider = await providers.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'k',
      settings: { enabledTasks: ['unmonitorMovie'] },
    });
    const query = await new MediaQueryService({
      db,
      filterReadiness: filterReadinessOver(db),
    }).create({
      name: 'Q',
      contentType: 'movie',
      filters: [],
    });
    const automation = await new AutomationService({
      ...automationServiceCollaborators(db),
      db,
    }).create({
      name: 'Invalid',
      queries: [{ queryId: query.id, role: 'include' }],
      providerId: provider.id,
      taskId: 'unmonitorMovie',
      schedule: '0 * * * *',
    });
    await providers.update(provider.id, { isActive: false });

    const res = await client.post(`/api/automations/${automation.id}/run`);

    expect(res.status).toBe(202);
    await expect.poll(async () => (await runsFor(automation.id)).length).toBeGreaterThan(0);
    expect(await runsFor(automation.id)).toEqual([
      expect.objectContaining({
        status: 'skipped',
        error: expect.stringContaining('not an active'),
      }),
    ]);
  });
});
