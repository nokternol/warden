/**
 * The automation routes and the schedule: the routes ask the automation service, which owns an
 * automation's schedule; a refused change leaves the schedule as it was.
 *
 * Run: vitest run --project server
 */
import { buildContainer } from '@server/container';
import { automations } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import type { DrizzleDb } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createAutomationProcedures } from '@server/modules/automations';
import type { AutomationScheduler } from '@server/modules/automations/automationScheduler';
import { AutomationService } from '@server/modules/automations/automationService';
import { createMockConfig } from '@tests/factories';
import { createApiClient } from '@tests/helpers/api';
import { automationServiceCollaborators } from '@tests/helpers/collaborators';
import { InMemorySchedule } from '@tests/helpers/schedule';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('automation routes and the schedule', () => {
  let client: ReturnType<typeof createApiClient>;
  let schedule: InMemorySchedule;
  let db: DrizzleDb;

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
    db = await initializeDatabase(config);
    const { cradle } = buildContainer({ config, db });

    schedule = new InMemorySchedule();
    const automationService = new AutomationService({
      ...automationServiceCollaborators(db),
      db,
      automationScheduler: schedule,
    });

    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = { id: 1 } as unknown as NonNullable<typeof req.user>;
      next();
    });
    app.use(
      serveApi({
        automations: createAutomationProcedures({
          automationService,
          automationScheduler: schedule as unknown as AutomationScheduler,
          automationRunService: cradle.automationRunService,
          automationExecutor: cradle.automationExecutor,
          automationBlockService: cradle.automationBlockService,
        }),
      })
    );
    app.use(errorHandlerMiddleware);
    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  async function scheduledSystemJob() {
    const [job] = await db
      .insert(automations)
      .values({
        name: 'system:library-refresh',
        taskId: 'libraryRefresh',
        schedule: '0 * * * *',
        kind: 'system',
      })
      .returning();
    schedule.schedule(job);
    return job;
  }

  it('a refused delete of a system automation leaves its schedule running', async () => {
    const job = await scheduledSystemJob();

    const res = await client.delete(`/api/automations/${job.id}`);

    expect(res.status).toBe(403);
    expect(schedule.onSchedule.get(job.id)).toBe('0 * * * *');
  });

  it('a refused disable of a system automation leaves its schedule running', async () => {
    const job = await scheduledSystemJob();

    const res = await client.patch(`/api/automations/${job.id}/status`, { status: 'disabled' });

    expect(res.status).toBe(403);
    expect(schedule.onSchedule.get(job.id)).toBe('0 * * * *');
  });
});
