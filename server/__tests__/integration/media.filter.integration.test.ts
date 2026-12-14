import { DataTypes, RuleKeys } from '@contract/schemas';
import { buildContainer } from '@server/container';
import { MetadataProviderType, UserType } from '@server/database/schema';
/**
 * Media filter integration tests — Cycle 1 RED
 *
 * Verifies server-side filter predicates on /api/media/movie,
 * and /api/media/series.
 *
 * Run: vitest run --project server
 */
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createMediaProcedures } from '@server/modules/media';
import { createMockConfig } from '@tests/factories';
import { browsePath, createApiClient, expectSuccessResponse } from '@tests/helpers/api';
import { refreshCatalog } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import type { NextFunction, Request, Response } from 'express';
import express, { type Express } from 'express';
import { HttpResponse, http } from 'msw';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const FILTER_MOVIES = [
  {
    id: 1,
    title: 'Batman Begins',
    year: 2005,
    hasFile: true,
    monitored: true,
    tmdbId: 272,
    profileId: 1,
    qualityProfileId: 1,
    tags: [1, 2],
    folderName: '/movies/Batman Begins',
    path: '/movies/Batman Begins',
  },
  {
    id: 2,
    title: 'Batman Returns',
    year: 1992,
    hasFile: false,
    monitored: false,
    tmdbId: 364,
    profileId: 1,
    qualityProfileId: 2,
    tags: [1],
    folderName: '/movies/Batman Returns',
    path: '/movies/Batman Returns',
  },
  {
    id: 3,
    title: 'The Matrix',
    year: 1999,
    hasFile: true,
    monitored: true,
    tmdbId: 603,
    profileId: 1,
    qualityProfileId: 1,
    tags: [2],
    folderName: '/movies/The Matrix',
    path: '/movies/The Matrix',
  },
  {
    id: 4,
    title: 'Dark Knight',
    year: 2008,
    hasFile: true,
    monitored: true,
    tmdbId: 155,
    profileId: 1,
    qualityProfileId: 2,
    tags: [],
    folderName: '/movies/Dark Knight',
    path: '/movies/Dark Knight',
  },
];

const FILTER_SERIES = [
  {
    id: 1,
    title: 'Breaking Bad',
    year: 2008,
    status: 'ended',
    monitored: true,
    tvdbId: 81189,
    profileId: 1,
    qualityProfileId: 1,
    languageProfileId: 1,
    tags: [1],
    path: '/tv/Breaking Bad',
    seasons: [{ seasonNumber: 1, monitored: true }],
  },
  {
    id: 2,
    title: 'Better Call Saul',
    year: 2015,
    status: 'ended',
    monitored: false,
    tvdbId: 273181,
    profileId: 1,
    qualityProfileId: 2,
    languageProfileId: 1,
    tags: [],
    path: '/tv/Better Call Saul',
    seasons: [{ seasonNumber: 1, monitored: false }],
  },
  {
    id: 3,
    title: 'Succession',
    year: 2018,
    status: 'ended',
    monitored: true,
    tvdbId: 320785,
    profileId: 1,
    qualityProfileId: 1,
    languageProfileId: 1,
    tags: [1],
    path: '/tv/Succession',
    seasons: [{ seasonNumber: 1, monitored: true }],
  },
  {
    id: 4,
    title: 'The Boys',
    year: 2019,
    status: 'continuing',
    monitored: true,
    tvdbId: 360893,
    profileId: 1,
    qualityProfileId: 2,
    languageProfileId: 1,
    tags: [],
    path: '/tv/The Boys',
    seasons: [{ seasonNumber: 1, monitored: true }],
  },
];

const mockUser = {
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

// ─── Suite ────────────────────────────────────────────────────────────────────

let libraryCradle: import('@server/container').Cradle;
let radarrInstanceId: number;
let sonarrInstanceId: number;
describe('Media Filter API', () => {
  let client: ReturnType<typeof createApiClient>;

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
    libraryCradle = container.cradle;
    const { providerSettingsService } = container.cradle;

    const radarr = await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'fake-key',
    });
    const sonarr = await providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name: 'Sonarr',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'fake-key',
    });

    radarrInstanceId = radarr.id;
    sonarrInstanceId = sonarr.id;

    const mediaRoutes = serveApi({ media: createMediaProcedures(container.cradle).procedures });

    const authedApp: Express = express();
    authedApp.use(express.json());
    authedApp.use(requestIdMiddleware);
    authedApp.use((_req: Request, _res: Response, next: NextFunction) => {
      _req.user = mockUser;
      next();
    });
    authedApp.use('/api/media', mediaRoutes);
    authedApp.use(errorHandlerMiddleware);

    client = createApiClient(authedApp);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  // Populate cache with our fixture data before every test.
  // vitest.server.ts resets handlers in afterEach so we re-apply here.
  beforeEach(async () => {
    server.use(
      http.get('http://localhost:7878/api/v3/movie', () => HttpResponse.json(FILTER_MOVIES)),
      http.get('http://localhost:8989/api/v3/series', () => HttpResponse.json(FILTER_SERIES))
    );
    await refreshCatalog(libraryCradle);
  });

  // ─── A01 — Title search ────────────────────────────────────────────────────

  describe('GET /api/media/movie — title filter (A01)', () => {
    it('returns only movies whose title contains the search term (case-insensitive)', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'batman' },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(2);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(
        expect.arrayContaining(['Batman Begins', 'Batman Returns'])
      );
    });

    it('is case-insensitive', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'BATMAN' },
        ])
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(2);
    });

    it('returns empty when no titles match', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'unicorn' },
        ])
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(0);
      expect(data.items).toHaveLength(0);
    });

    it('returns all movies when no title param is supplied', async () => {
      const res = await client.get(browsePath('movie', [], { pageSize: 100 }));
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(4);
    });
  });

  // ─── A02 — Status (hasFile) filter ────────────────────────────────────────

  describe('GET /api/media/movie — hasFile filter (A02)', () => {
    it('returns only downloaded movies when hasFile=true', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(3);
      expect(data.items.every((m: { hasFile: boolean }) => m.hasFile === true)).toBe(true);
    });

    it('returns only missing movies when hasFile=false', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(1);
      expect(data.items[0]).toMatchObject({ title: 'Batman Returns', hasFile: false });
    });
  });

  // ─── A02 — Series monitored / status filters ──────────────────────────────

  describe('GET /api/media/series — monitored filter (A02)', () => {
    it('returns only monitored series when monitored=true', async () => {
      const res = await client.get(
        browsePath('series', [
          { ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: true },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(3);
      expect(data.items.every((s: { monitored: boolean }) => s.monitored === true)).toBe(true);
    });

    it('returns only unmonitored series when monitored=false', async () => {
      const res = await client.get(
        browsePath('series', [
          { ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: false },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(1);
      expect(data.items[0]).toMatchObject({ title: 'Better Call Saul', monitored: false });
    });
  });

  describe('GET /api/media/series — seriesStatus filter', () => {
    it('returns only ended series when seriesStatus=ended', async () => {
      const res = await client.get(
        browsePath('series', [
          { ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'ended' },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(3);
      expect(data.items.every((s: { status: string }) => s.status === 'ended')).toBe(true);
    });

    it('returns only continuing series when seriesStatus=continuing', async () => {
      const res = await client.get(
        browsePath('series', [
          { ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'continuing' },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(1);
      expect(data.items[0]).toMatchObject({ title: 'The Boys', status: 'continuing' });
    });
  });

  // ─── A03 — Year range ─────────────────────────────────────────────────────

  describe('GET /api/media/movie — year range filter (A03)', () => {
    it('returns movies within yearMin and yearMax (inclusive)', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2005, max: 2008 } },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(2);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(
        expect.arrayContaining(['Batman Begins', 'Dark Knight'])
      );
    });

    it('excludes movies outside the year range', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2005, max: 2008 } },
        ])
      );
      const data = expectSuccessResponse(res);

      const titles = data.items.map((m: { title: string }) => m.title);
      expect(titles).not.toContain('Batman Returns'); // 1992
      expect(titles).not.toContain('The Matrix'); // 1999
    });

    it('yearMin alone filters out older movies', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2000 } },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(2); // Batman Begins (2005), Dark Knight (2008)
    });

    it('yearMax alone filters out newer movies', async () => {
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { max: 1999 } },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(2); // Batman Returns (1992), The Matrix (1999)
    });
  });

  // ─── A04 — Tag filter (OR semantics) ──────────────────────────────────────

  describe('GET /api/media/movie — tagIds filter (A04)', () => {
    it('returns movies that have the specified tag', async () => {
      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: radarrInstanceId, id: 1 }],
          },
        ])
      );
      const data = expectSuccessResponse(res);

      // Batman Begins [1,2], Batman Returns [1]
      expect(data.totalCount).toBe(2);
    });

    it('applies OR semantics — returns movies having ANY of the specified tags', async () => {
      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [
              { providerId: radarrInstanceId, id: 1 },
              { providerId: radarrInstanceId, id: 2 },
            ],
          },
        ])
      );
      const data = expectSuccessResponse(res);

      // Batman Begins [1,2], Batman Returns [1], The Matrix [2] — all have tag 1 OR tag 2
      expect(data.totalCount).toBe(3);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(
        expect.arrayContaining(['Batman Begins', 'Batman Returns', 'The Matrix'])
      );
    });

    it('returns empty when no movies have any of the specified tags', async () => {
      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [
              { providerId: radarrInstanceId, id: 99 },
              { providerId: radarrInstanceId, id: 100 },
            ],
          },
        ])
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(0);
    });
  });

  // ─── Instance qualification (§10) ──────────────────────────────────────────

  describe('GET /api/media/movie — tagIds instance qualification', () => {
    it('matches when the ProviderId names the active Radarr instance', async () => {
      const sourcesRes = await client.get('/api/media/sources');
      const sources = expectSuccessResponse(sourcesRes) as Array<{
        contentType: string;
        instances: Array<{ id: number; name: string }>;
      }>;
      const radarrId = sources.find((s) => s.contentType === 'movie')?.instances[0]?.id;
      expect(radarrId).toBeDefined();

      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: radarrId as number, id: 1 }],
          },
        ])
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(2); // Batman Begins [1,2], Batman Returns [1]
    });

    it('matches nothing when the ProviderId names a different instance', async () => {
      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: 999999, id: 1 }],
          },
        ])
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(0);
    });
  });

  describe('GET /api/media/series — tagIds filter', () => {
    it('returns only series with the specified tag', async () => {
      const res = await client.get(
        browsePath('series', [
          {
            ruleKey: RuleKeys.tagIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: sonarrInstanceId, id: 1 }],
          },
        ])
      );
      const data = expectSuccessResponse(res);

      // Breaking Bad [1], Succession [1]
      expect(data.totalCount).toBe(2);
      expect(data.items.map((s: { title: string }) => s.title)).toEqual(
        expect.arrayContaining(['Breaking Bad', 'Succession'])
      );
    });
  });

  // ─── A05 — Quality profile filter (OR semantics) ──────────────────────────

  describe('GET /api/media/movie — qualityProfileIds filter (A05)', () => {
    it('returns movies on the specified profile', async () => {
      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.qualityProfileIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: radarrInstanceId, id: 1 }],
          },
        ])
      );
      const data = expectSuccessResponse(res);

      // Batman Begins (profile 1), The Matrix (profile 1)
      expect(data.totalCount).toBe(2);
    });

    it('applies OR semantics — returns movies on any of the specified profiles', async () => {
      const res = await client.get(
        browsePath('movie', [
          {
            ruleKey: RuleKeys.qualityProfileIds,
            dataType: DataTypes['instance-ids'],
            value: [
              { providerId: radarrInstanceId, id: 1 },
              { providerId: radarrInstanceId, id: 2 },
            ],
          },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(4); // all movies
    });
  });

  describe('GET /api/media/series — qualityProfileIds filter', () => {
    it('returns only series on the specified profile', async () => {
      const res = await client.get(
        browsePath('series', [
          {
            ruleKey: RuleKeys.qualityProfileIds,
            dataType: DataTypes['instance-ids'],
            value: [{ providerId: sonarrInstanceId, id: 2 }],
          },
        ])
      );
      const data = expectSuccessResponse(res);

      // Better Call Saul (profile 2), The Boys (profile 2)
      expect(data.totalCount).toBe(2);
    });
  });

  // ─── A06 — Multi-filter conjunction ───────────────────────────────────────

  describe('GET /api/media/movie — multi-filter AND conjunction (A06)', () => {
    it('combines title + hasFile + yearMin with AND semantics', async () => {
      // "bat" + downloaded + after 2000 → only Batman Begins (2005, hasFile)
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'bat' },
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
          { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2000 } },
        ])
      );
      const data = expectSuccessResponse(res);

      expect(data.totalCount).toBe(1);
      expect(data.items[0]).toMatchObject({ title: 'Batman Begins' });
    });

    it('returns empty when conjunctive filters have no intersection', async () => {
      // Missing movies after 2005 → Batman Returns is 1992, no match
      const res = await client.get(
        browsePath('movie', [
          { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: false },
          { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2005 } },
        ])
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(0);
    });
  });

  // ─── A08 — Tags endpoint ──────────────────────────────────────────────────

  // ─── Quality profiles endpoint ────────────────────────────────────────────
});
