import { buildContainer } from '@server/container';
import { MetadataProviderType } from '@server/database/schema';
/**
 * Integration test: GET /api/automations/{id}/matches through the real automations router, on a
 * library copy the catalog refresh stored.
 *
 * Run: vitest run --project server
 */
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createAutomationProcedures } from '@server/modules/automations';
import { createMockConfig, createRadarrMovie } from '@tests/factories';
import { createApiClient } from '@tests/helpers/api';
import { refreshCatalog } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import express from 'express';
import { http, HttpResponse } from 'msw';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { server } from '../../../tests/mocks/server';

const RADARR_HOST = 'http://localhost:7880';

describe('GET /api/automations/{id}/matches', () => {
  let cradle: ReturnType<typeof buildContainer>['cradle'];
  let client: ReturnType<typeof createApiClient>;

  beforeAll(async () => {
    const mockConfig = createMockConfig({ DB_PATH: ':memory:', DB_LOGGING: false });
    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }
    const config = loadConfig();
    const db = await initializeDatabase(config);
    cradle = buildContainer({ config, db }).cradle;

    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    // Inject a fake user so the contract's default-deny check passes
    app.use((req, _res, next) => {
      req.user = { id: 1, email: 'test@example.com' } as unknown as NonNullable<typeof req.user>;
      next();
    });
    app.use(serveApi({ automations: createAutomationProcedures(cradle) }));
    app.use(errorHandlerMiddleware);
    client = createApiClient(app);
  });

  afterAll(async () => {
    cradle.automationService.stop();
    await closeDatabase();
  });

  it('holds at most 100 titles in a page', async () => {
    const library = Array.from({ length: 150 }, (_, i) =>
      createRadarrMovie({ id: i + 1, tmdbId: 5000 + i, title: `Title ${i}` })
    );
    server.use(http.get(`${RADARR_HOST}/api/v3/movie`, () => HttpResponse.json(library)));
    const provider = await cradle.providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt(RADARR_HOST),
      apiKey: 'fake-key',
      settings: { enabledTasks: ['unmonitorMovie'] },
    });
    const query = await cradle.mediaQueryService.create({
      name: 'Everything',
      contentType: 'movie',
      filters: [],
    });
    const automation = await cradle.automationService.create({
      name: 'Unmonitor everything',
      queries: [{ queryId: query.id, role: 'include' }],
      providerId: provider.id,
      taskId: 'unmonitorMovie',
      schedule: '0 * * * *',
    });
    await refreshCatalog(cradle);

    const res = await client.get(`/api/automations/${automation.id}/matches?limit=500`);

    expect(res.status).toBe(200);
    expect(res.body.data.data).toHaveLength(100);
    expect(res.body.data.total).toBe(150);
  }, 15_000);
});
