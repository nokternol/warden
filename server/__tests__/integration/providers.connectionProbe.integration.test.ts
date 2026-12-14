import { buildContainer } from '@server/container';
import { MetadataProviderType, UserType } from '@server/database/schema';
/**
 * Integration tests for GET /api/providers/test: which provider types the API
 * will probe. The probe itself is covered in modules/providers/connectionProbe.test.ts.
 */
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createProvidersProcedures } from '@server/modules/providers';
import { createMockConfig } from '@tests/factories';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import type { NextFunction, Request, Response } from 'express';
import express, { type Express } from 'express';
import { HttpResponse, http } from 'msw';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

describe('GET /api/providers/test', () => {
  let authedApp: Express;
  let cradle: ReturnType<typeof buildContainer>['cradle'];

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
    const db = await initializeDatabase(config);
    const container = buildContainer({ config, db });
    cradle = container.cradle;
    const providerRoutes = serveApi({
      providers: createProvidersProcedures(container.cradle),
    });

    authedApp = express();
    authedApp.use(express.json());
    authedApp.use(requestIdMiddleware);
    authedApp.use((_req: Request, _res: Response, next: NextFunction) => {
      _req.user = {
        id: 1,
        email: 'test@example.com',
        plexUsername: 'testuser',
        plexId: null,
        avatar: null,
        userType: UserType.PLEX,
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      next();
    });
    authedApp.use(providerRoutes);
    authedApp.use(errorHandlerMiddleware);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  // ---------------------------------------------------------------------------
  // A type that is not offered
  // ---------------------------------------------------------------------------

  it('probes a Seerr provider at its status endpoint', async () => {
    const SEERR_URL = 'http://seerr.local';
    server.use(http.get(`${SEERR_URL}/api/v1/auth/me`, () => HttpResponse.json({ status: 'ok' })));

    const res = await request(authedApp)
      .get('/api/providers/test')
      .query({ type: MetadataProviderType.SEERR, ...serviceAt(SEERR_URL), apiKey: 'k' });

    expect(res.status).toBe(200);
  });

  it('tests a service with an empty port field as one with no port', async () => {
    const host = 'http://seerr-noport.local';
    server.use(http.get(`${host}/api/v1/auth/me`, () => HttpResponse.json({ status: 'ok' })));

    const res = await request(authedApp)
      .get('/api/providers/test')
      .query({
        type: MetadataProviderType.SEERR,
        address: { scheme: 'http', machine: 'seerr-noport.local', port: '' },
        apiKey: 'k',
      });

    expect(res.body.data).toEqual({ ok: true });
  });

  it.each(['0x1F90', '1e3', '8080.0', '80 80'])(
    'refuses the port field %j, which is not written as a whole number',
    async (port) => {
      const res = await request(authedApp)
        .get('/api/providers/test')
        .query({
          type: MetadataProviderType.SEERR,
          address: { scheme: 'http', machine: 'nas', port },
          apiKey: 'k',
        });

      expect(res.body.data).toEqual({
        ok: false,
        error: 'The port must be a number from 1 to 65535.',
      });
    }
  );

  it("probes with a saved provider's stored key when given its id", async () => {
    const SEERR_URL = 'http://seerr-stored.local';
    let seenKey: string | null = null;
    server.use(
      http.get(`${SEERR_URL}/api/v1/auth/me`, ({ request: upstream }) => {
        seenKey = upstream.headers.get('X-Api-Key');
        return HttpResponse.json({ status: 'ok' });
      })
    );
    const created = await request(authedApp)
      .post('/api/providers')
      .send({
        type: MetadataProviderType.SEERR,
        name: 'Seerr',
        ...serviceAt(SEERR_URL),
        apiKey: 'stored',
      });

    const res = await request(authedApp)
      .get('/api/providers/test')
      .query({
        type: MetadataProviderType.SEERR,
        ...serviceAt(SEERR_URL),
        id: created.body.data.id,
      });

    expect(res.status).toBe(200);
    expect(seenKey).toBe('stored');

    // The key stays with the host it was saved for.
    const OTHER_URL = 'http://elsewhere.local';
    let contacted = false;
    server.use(
      http.get(`${OTHER_URL}/api/v1/auth/me`, () => {
        contacted = true;
        return HttpResponse.json({ status: 'ok' });
      })
    );
    const elsewhere = await request(authedApp)
      .get('/api/providers/test')
      .query({
        type: MetadataProviderType.SEERR,
        ...serviceAt(OTHER_URL),
        id: created.body.data.id,
      });
    expect(elsewhere.body.data.ok).toBe(false);
    expect(elsewhere.body.data.error).toMatch(/enter the api key/i);
    expect(contacted).toBe(false);
  });

  describe("a saved provider's last test", () => {
    async function saved(url: string) {
      const created = await request(authedApp)
        .post('/api/providers')
        .send({
          type: MetadataProviderType.SEERR,
          name: 'Seerr',
          ...serviceAt(url),
          apiKey: 'stored',
          isActive: false,
        });
      return created.body.data.id as number;
    }
    async function lastTestOf(id: number) {
      const list = await request(authedApp).get('/api/providers');
      return list.body.data.find((p: { id: number }) => p.id === id).lastTest;
    }

    it('is absent before the provider has been tested', async () => {
      const id = await saved('http://seerr-untested.local');

      expect(await lastTestOf(id)).toBeNull();
    });

    it('is kept after a successful test of the saved settings', async () => {
      const url = 'http://seerr-ok.local';
      server.use(http.get(`${url}/api/v1/auth/me`, () => HttpResponse.json({ status: 'ok' })));
      const id = await saved(url);

      await request(authedApp)
        .get('/api/providers/test')
        .query({ type: MetadataProviderType.SEERR, ...serviceAt(url), id });

      const lastTest = await lastTestOf(id);
      expect(lastTest).toMatchObject({ ok: true, error: null });
      expect(Date.now() - Date.parse(lastTest.at)).toBeLessThan(60_000);
    });

    it('is kept for a provider saved with an API path, tested by its address as the Providers page sends it', async () => {
      const host = 'http://radarr-saved.local:7878';
      server.use(
        http.get(`${host}/api/v3/system/status`, () => HttpResponse.json({ version: '5' }))
      );
      const created = await request(authedApp)
        .post('/api/providers')
        .send({
          type: MetadataProviderType.RADARR,
          name: 'Radarr',
          ...serviceAt(host),
          apiKey: 'k',
        });
      const id = created.body.data.id as number;

      const res = await request(authedApp)
        .get('/api/providers/test')
        .query({ type: MetadataProviderType.RADARR, ...serviceAt(host), id });

      expect(res.body.data.ok).toBe(true);
      expect(await lastTestOf(id)).toMatchObject({ ok: true });
    });

    it('is kept, with its reason, after a failed test of the saved settings', async () => {
      const url = 'http://seerr-down.local';
      server.use(http.get(`${url}/api/v1/auth/me`, () => new HttpResponse(null, { status: 401 })));
      const id = await saved(url);

      await request(authedApp)
        .get('/api/providers/test')
        .query({ type: MetadataProviderType.SEERR, ...serviceAt(url), id });

      const lastTest = await lastTestOf(id);
      expect(lastTest.ok).toBe(false);
      expect(lastTest.error).toEqual(expect.any(String));
    });

    it('is not changed by testing an address being edited, which is not yet saved', async () => {
      const url = 'http://seerr-saved.local';
      const draft = 'http://seerr-draft.local';
      server.use(http.get(`${draft}/api/v1/auth/me`, () => HttpResponse.json({ status: 'ok' })));
      const id = await saved(url);

      await request(authedApp)
        .get('/api/providers/test')
        .query({ type: MetadataProviderType.SEERR, ...serviceAt(draft), apiKey: 'new', id });

      expect(await lastTestOf(id)).toBeNull();
    });

    it('is not changed by testing another path on the saved machine, which is not what is saved', async () => {
      const host = 'http://radarr-path.local:7878';
      server.use(
        http.get(`${host}/other/api/v3/system/status`, () => HttpResponse.json({ version: '5' }))
      );
      const created = await request(authedApp)
        .post('/api/providers')
        .send({
          type: MetadataProviderType.RADARR,
          name: 'Radarr',
          ...serviceAt(`${host}/radarr`),
          apiKey: 'k',
          isActive: false,
        });
      const id = created.body.data.id as number;

      const res = await request(authedApp)
        .get('/api/providers/test')
        .query({ type: MetadataProviderType.RADARR, ...serviceAt(`${host}/other`), id });

      expect(res.body.data.ok).toBe(true);
      expect(await lastTestOf(id)).toBeNull();
    });

    it('is cleared when the saved address changes', async () => {
      const url = 'http://seerr-moving.local';
      server.use(http.get(`${url}/api/v1/auth/me`, () => HttpResponse.json({ status: 'ok' })));
      const id = await saved(url);
      await request(authedApp)
        .get('/api/providers/test')
        .query({ type: MetadataProviderType.SEERR, ...serviceAt(url), id });

      await request(authedApp)
        .patch(`/api/providers/${id}`)
        .send({ ...serviceAt('http://seerr-moved.local') });

      expect(await lastTestOf(id)).toBeNull();
    });
  });

  it('tests a saved provider through a connection built with its saved settings', async () => {
    const url = 'http://jellyfin-saved.local:8096';
    server.use(http.get(`${url}/System/Info`, () => HttpResponse.json({ Version: '10' })));
    const created = await request(authedApp)
      .post('/api/providers')
      .send({
        type: MetadataProviderType.JELLYFIN,
        name: 'Living room',
        ...serviceAt(url),
        apiKey: 'stored',
        settings: { userId: 'u-1' },
        isActive: false,
      });
    const create = vi.spyOn(cradle.providerFactory, 'create');

    const res = await request(authedApp)
      .get('/api/providers/test')
      .query({ type: MetadataProviderType.JELLYFIN, ...serviceAt(url), id: created.body.data.id });

    expect(res.body.data.ok).toBe(true);
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Living room',
        apiKey: 'stored',
        settings: { userId: 'u-1' },
      }),
      expect.anything()
    );
    create.mockRestore();
  });

  it("refuses a test whose type is not the saved provider's, without contacting anything", async () => {
    const url = 'http://seerr-typed.local';
    const contacted: string[] = [];
    const listener = ({ request: upstream }: { request: globalThis.Request }) => {
      if (upstream.url.startsWith(url)) contacted.push(upstream.url);
    };
    const created = await request(authedApp)
      .post('/api/providers')
      .send({
        type: MetadataProviderType.SEERR,
        name: 'Seerr',
        ...serviceAt(url),
        apiKey: 'stored',
        isActive: false,
      });
    server.events.on('request:start', listener);

    const res = await request(authedApp)
      .get('/api/providers/test')
      .query({ type: MetadataProviderType.RADARR, ...serviceAt(url), id: created.body.data.id });

    server.events.removeListener('request:start', listener);
    expect(res.status).toBe(400);
    expect(contacted).toEqual([]);
  });

  it('refuses to probe a type that is not offered, without contacting it', async () => {
    const OMDB_URL = 'http://omdb.local';
    let contacted = false;
    server.use(
      http.get(`${OMDB_URL}/*`, () => {
        contacted = true;
        return HttpResponse.json({});
      }),
      http.get(OMDB_URL, () => {
        contacted = true;
        return HttpResponse.json({});
      })
    );

    const res = await request(authedApp)
      .get('/api/providers/test')
      .query({ type: MetadataProviderType.OMDB, ...serviceAt(OMDB_URL), apiKey: 'k' });

    expect(res.status).toBe(400);
    expect(contacted).toBe(false);
  });
});
