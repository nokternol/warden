import { buildContainer } from '@server/container';
import { MetadataProviderType } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createProvidersProcedures, ProviderSettingsService } from '@server/modules/providers';
import { jellyfinItem } from '@tests/factories/anyProgram';
import { appEnv, usersRow } from '@tests/factories/serverOnly';
import { createApiClient, expectSuccessResponse } from '@tests/helpers/api';
import { providerSettingsCollaborators } from '@tests/helpers/collaborators';
import { refreshCatalog } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { proceduresOffered } from '@tests/helpers/scope';
import { server } from '@tests/mocks/server';
import express, { type Express } from 'express';
import { HttpResponse, http } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

describe('Providers API Integration', () => {
  let app: Express;
  let client: ReturnType<typeof createApiClient>;
  let providerSettingsService: ProviderSettingsService;
  let cradle: ReturnType<typeof buildContainer>['cradle'];

  beforeAll(async () => {
    const mockConfig = appEnv();

    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }

    const config = loadConfig();
    const db = await initializeDatabase(config);
    const container = buildContainer({ config, db });
    cradle = container.cradle;
    providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });

    app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = usersRow();
      next();
    });
    app.use(
      serveApi(
        { providers: createProvidersProcedures(container.cradle) },
        { scope: proceduresOffered }
      )
    );
    app.use(errorHandlerMiddleware);

    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  describe('GET /api/providers/tasks', () => {
    it('serves per configured actuator instance its descriptors tagged with enablement, omitting non-actuators', async () => {
      const radarr = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'My Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'k',
        settings: { enabledTasks: ['deleteMovieWithFiles'] },
      });
      await providerSettingsService.create({
        type: MetadataProviderType.TMDB,
        name: 'My TMDB',
        apiKey: 'k',
      });

      const response = await client.get('/api/providers/tasks');
      const data = expectSuccessResponse(response) as Array<{
        providerId: number;
        type: string;
        tasks: Array<{ id: string; label: string; destructive: boolean; enabled: boolean }>;
      }>;

      // Non-actuator (TMDB) is absent; the Radarr instance is keyed by id.
      expect(data.map((e) => e.type)).not.toContain('TMDB');
      const entry = data.find((e) => e.providerId === radarr.id);
      expect(entry?.type).toBe('RADARR');

      const del = entry?.tasks.find((t) => t.id === 'deleteMovieWithFiles');
      expect(del?.destructive).toBe(true);
      expect(del?.enabled).toBe(true);
      expect(del).not.toHaveProperty('run');

      const unmonitor = entry?.tasks.find((t) => t.id === 'unmonitorMovie');
      expect(unmonitor?.enabled).toBe(false);
    });
  });

  afterEach(async () => {
    for (const provider of await providerSettingsService.list()) {
      if (provider.type === MetadataProviderType.JELLYFIN) {
        await providerSettingsService.delete(provider.id);
      }
    }
  });

  /** Jellyfin answers its collections to a BoxSet request and an empty page to any other. */
  function answerCollections(collections: Array<{ id: string; name: string }>) {
    const state = { requests: 0, collections };
    server.use(
      http.get('http://localhost:8096/Users/:userId/Items', ({ request }) => {
        state.requests++;
        const boxSets = new URL(request.url).searchParams.get('includeItemTypes') === 'BoxSet';
        const items = boxSets
          ? state.collections.map((c) => jellyfinItem({ Id: c.id, Name: c.name, Type: 'BoxSet' }))
          : [];
        return HttpResponse.json({ Items: items, TotalRecordCount: items.length });
      })
    );
    return state;
  }

  async function choicesFor(route: string) {
    const response = await client.get(`/api/providers/task-options/${route}`);
    return expectSuccessResponse(response) as Array<{
      providerId: number;
      type: string;
      options: Array<{ id: string; label: string }>;
      record: {
        providerId: number;
        provider: string;
        kind: string;
        refreshedAt: number | null;
        failedAt: number | null;
        error: string | null;
      };
    }>;
  }

  describe('GET /api/providers/task-options/:route', () => {
    it('serves per configured instance its stored quality profiles, without reading Radarr', async () => {
      const radarr = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'My Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'k',
      });
      await refreshCatalog(cradle);
      let radarrReads = 0;
      server.use(
        http.get('http://localhost:7878/api/v3/*', () => {
          radarrReads++;
          return HttpResponse.json([]);
        })
      );

      const response = await client.get('/api/providers/task-options/quality-profiles');
      const data = expectSuccessResponse(response) as Array<{
        providerId: number;
        type: string;
        options: Array<{ id: string; label: string }>;
      }>;

      const entry = data.find((e) => e.providerId === radarr.id);
      expect(entry?.type).toBe('RADARR');
      expect(entry?.options).toEqual(
        expect.arrayContaining([
          { id: '1', label: 'HD-1080p' },
          { id: '2', label: 'Any' },
        ])
      );
      expect(radarrReads).toBe(0);
    });

    it("offers a tag task the instance's stored tags as choices", async () => {
      const radarr = await providerSettingsService.create({
        type: MetadataProviderType.RADARR,
        name: 'Tagged Radarr',
        ...serviceAt('http://localhost:7878'),
        apiKey: 'k',
        isActive: true,
      });
      await refreshCatalog(cradle);

      const response = await client.get('/api/providers/task-options/tags');
      const data = expectSuccessResponse(response) as Array<{
        providerId: number;
        type: string;
        options: Array<{ id: string; label: string }>;
      }>;

      const entry = data.find((e) => e.providerId === radarr.id);
      expect(entry?.options).toEqual([
        { id: '1', label: 'action' },
        { id: '2', label: 'sci-fi' },
      ]);
    });

    it("offers a collection task the instance's stored collections, without reading Jellyfin", async () => {
      const jellyfin = await providerSettingsService.create({
        type: MetadataProviderType.JELLYFIN,
        name: 'Collections Jellyfin',
        ...serviceAt('http://localhost:8096'),
        apiKey: 'k',
        settings: { userId: 'u' },
      });
      const jellyfinState = answerCollections([{ id: 'c1', name: 'Marvel' }]);
      await refreshCatalog(cradle);
      jellyfinState.requests = 0;

      const data = await choicesFor('collections');

      const entry = data.find((e) => e.providerId === jellyfin.id);
      expect(entry?.options).toEqual([{ id: 'c1', label: 'Marvel' }]);
      expect(jellyfinState.requests).toBe(0);
      expect(entry?.record).toEqual({
        providerId: jellyfin.id,
        provider: 'Collections Jellyfin',
        kind: 'lists',
        refreshedAt: expect.any(Number),
        failedAt: null,
        error: null,
      });
    });

    it('says the lists of a provider never refreshed are not read yet', async () => {
      const jellyfin = await providerSettingsService.create({
        type: MetadataProviderType.JELLYFIN,
        name: 'Unread Jellyfin',
        ...serviceAt('http://localhost:8096'),
        apiKey: 'k',
        settings: { userId: 'u' },
      });

      const data = await choicesFor('collections');

      const entry = data.find((e) => e.providerId === jellyfin.id);
      expect(entry?.options).toEqual([]);
      expect(entry?.record).toEqual({
        providerId: jellyfin.id,
        provider: 'Unread Jellyfin',
        kind: 'lists',
        refreshedAt: null,
        failedAt: null,
        error: null,
      });
    });

    it('keeps offering the last collections when the next read fails, and says it failed', async () => {
      const jellyfin = await providerSettingsService.create({
        type: MetadataProviderType.JELLYFIN,
        name: 'Failing Jellyfin',
        ...serviceAt('http://localhost:8096'),
        apiKey: 'k',
        settings: { userId: 'u' },
      });
      answerCollections([{ id: 'c1', name: 'Marvel' }]);
      await refreshCatalog(cradle);
      server.use(
        http.get(
          'http://localhost:8096/Users/:userId/Items',
          () => new HttpResponse(null, { status: 500 })
        )
      );
      await expect(refreshCatalog(cradle)).rejects.toThrow('Failing Jellyfin');
      cradle.eventBus.emit('media:changed', {});

      const data = await choicesFor('collections');

      const entry = data.find((e) => e.providerId === jellyfin.id);
      expect(entry?.options).toEqual([{ id: 'c1', label: 'Marvel' }]);
      expect(entry?.record.refreshedAt).toEqual(expect.any(Number));
      expect(entry?.record.failedAt).toEqual(expect.any(Number));
      expect(entry?.record.error).toMatch(/500/);
    });

    it('offers no collections once Jellyfin has none', async () => {
      const jellyfin = await providerSettingsService.create({
        type: MetadataProviderType.JELLYFIN,
        name: 'Emptied Jellyfin',
        ...serviceAt('http://localhost:8096'),
        apiKey: 'k',
        settings: { userId: 'u' },
      });
      const jellyfinState = answerCollections([{ id: 'c1', name: 'Marvel' }]);
      await refreshCatalog(cradle);
      jellyfinState.collections = [];
      await refreshCatalog(cradle);

      const data = await choicesFor('collections');

      const entry = data.find((e) => e.providerId === jellyfin.id);
      expect(entry?.options).toEqual([]);
      expect(entry?.record.refreshedAt).toEqual(expect.any(Number));
      expect(entry?.record.failedAt).toBeNull();
    });
  });
});
