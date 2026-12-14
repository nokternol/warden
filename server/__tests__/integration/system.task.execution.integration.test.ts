import { buildContainer } from '@server/container';
import { automations, MetadataProviderType, mediaIdentity } from '@server/database/schema';
/**
 * Integration test for Phase 1 — system task execution via DI (D1).
 *
 * Resolves AutomationExecutor from the real container and executes the seeded
 * `system:enrichment` automation. Asserts the enrichment job runs through the
 * SystemTaskRunner and marks the identity enriched — i.e. the system tick no
 * longer throws "has no provider".
 *
 * Run: yarn vitest run --project server server/__tests__/integration/system.task.execution.integration.test.ts
 */
import { loadConfig } from '@server/kernel/config';
import type { DrizzleDb } from '@server/kernel/db';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { EnrichmentQueries } from '@server/modules/media/enrichment/enrichment.queries';
import { ensureSystemJobs } from '@server/modules/system/ensureSystemJobs';
import { createMockConfig } from '@tests/factories';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { eq } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('system task execution via container — system:enrichment', () => {
  let db: DrizzleDb;
  let container: ReturnType<typeof buildContainer>;

  beforeAll(async () => {
    const mockConfig = createMockConfig({
      NODE_ENV: 'test',
      DB_PATH: ':memory:',
      DB_LOGGING: false,
    });
    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }
    const config = loadConfig();
    db = await initializeDatabase(config);
    container = buildContainer({ config, db });
    await ensureSystemJobs(db);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it('executes the seeded system:enrichment automation as a successful run', async () => {
    const [enrichmentAutomation] = await db
      .select({ id: automations.id })
      .from(automations)
      .where(eq(automations.taskId, 'system:enrichment'));

    await container.cradle.automationExecutor.execute(enrichmentAutomation.id);

    const [run] = await container.cradle.automationRunService.listRuns({
      automationId: enrichmentAutomation.id,
      limit: 1,
    });
    expect(run.status).toBe('success');
  });

  it('resolves an active Seerr provider so enrichment writes a non-null requestStatus', async () => {
    server.use(
      http.get('http://overseerr.test/api/v1/request', () =>
        HttpResponse.json({
          results: [
            {
              id: 1,
              status: 2,
              type: 'movie',
              requestedBy: { id: 1, displayName: 'u', email: 'u@u.com' },
              media: { tmdbId: 700, title: 'X' },
              createdAt: '',
            },
          ],
          pageInfo: { results: 1 },
        })
      ),
      http.get('http://overseerr.test/api/v1/issue', () =>
        HttpResponse.json({ results: [], pageInfo: { results: 0 } })
      )
    );
    await container.cradle.providerSettingsService.create({
      type: MetadataProviderType.SEERR,
      name: 'Seerr',
      ...serviceAt('http://overseerr.test'),
      apiKey: 'k',
    });
    const [identity] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 700, resolvedAt: 0 })
      .returning();
    const [enrichmentAutomation] = await db
      .select({ id: automations.id })
      .from(automations)
      .where(eq(automations.taskId, 'system:enrichment'));

    await container.cradle.automationExecutor.execute(enrichmentAutomation.id);

    const facts = await new EnrichmentQueries({ db }).allFacts();
    expect(facts).toContainEqual(
      expect.objectContaining({
        mediaIdentityId: identity.id,
        field: 'requestStatus',
        value: 2,
      })
    );
  });
});
