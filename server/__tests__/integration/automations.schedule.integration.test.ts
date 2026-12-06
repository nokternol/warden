/**
 * The automation routes and the schedule: the routes ask the automation service, which owns an
 * automation's schedule; a refused change leaves the schedule as it was. A delete asks the executor
 * whether the automation's run is underway, so the test answers that question itself.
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
import { AutomationService } from '@server/modules/automations/automationService';
import { createMockConfig } from '@tests/factories';
import { createApiClient } from '@tests/helpers/api';
import { automationServiceCollaborators } from '@tests/helpers/collaborators';
import { InMemorySchedule } from '@tests/helpers/schedule';
import { eq } from 'drizzle-orm';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('automation routes and the schedule', () => {
  let client: ReturnType<typeof createApiClient>;
  let schedule: InMemorySchedule;
  let db: DrizzleDb;
  /** The automations the executor answers as running. */
  const running = new Set<number>();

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
          automationRunService: cradle.automationRunService,
          automationExecutor: Object.assign(Object.create(cradle.automationExecutor), {
            isRunning: (id: number) => running.has(id),
          }),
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

  it('refuses to delete an automation while its run is in progress, saying why', async () => {
    const [automation] = await db
      .insert(automations)
      .values({ name: 'Nightly', taskId: 'unmonitorMovie', schedule: '0 2 * * *' })
      .returning();
    running.add(automation.id);

    const res = await client.delete(`/api/automations/${automation.id}`);

    expect(res.status).toBe(409);
    expect(JSON.stringify(res.body)).toContain('running');
    const [stillThere] = await db
      .select()
      .from(automations)
      .where(eq(automations.id, automation.id));
    expect(stillThere).toBeDefined();
  });
});
