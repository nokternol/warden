import { buildContainer } from '@server/container';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createApiRouter } from '@server/modules';
import { appConfig } from '@tests/factories/serverOnly';
import express, { type Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/**
 * Providers have one HTTP home, `/api/providers`. Every
 * `/api/settings/providers` method and path answers 404.
 */

const testConfig = appConfig({ BYPASS_AUTH: true });

const SETTINGS_PROVIDER_PATHS = [
  ['get', '/api/settings/providers'],
  ['post', '/api/settings/providers'],
  ['patch', '/api/settings/providers/1'],
  ['delete', '/api/settings/providers/1'],
  ['get', '/api/settings/providers/test'],
] as const;

describe('providers home', () => {
  let app: Express;

  beforeAll(async () => {
    const db = await initializeDatabase(testConfig);
    const container = buildContainer({ config: testConfig, db });
    app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use('/api', createApiRouter(container.cradle));
  });

  afterAll(async () => {
    await closeDatabase();
  });

  it.each(SETTINGS_PROVIDER_PATHS)('%s %s answers 404', async (method, path) => {
    const res = await request(app)[method](path);

    expect(res.status).toBe(404);
  });
});
