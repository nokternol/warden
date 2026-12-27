import { DataTypes, type Filter, RuleKeys } from '@contract/schemas';
import { buildContainer } from '@server/container';
import { MetadataProviderType, mediaItems, metadataProviders } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createMediaProcedures } from '@server/modules/media';
import { createMediaQueryProcedures } from '@server/modules/mediaQueries';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { radarrMovie, sonarrSeries } from '@tests/factories/anyProgram';
import { appEnv, usersRow } from '@tests/factories/serverOnly';
import {
  browsePath,
  createApiClient,
  expectErrorResponse,
  expectSuccessResponse,
} from '@tests/helpers/api';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { refreshCatalog, seedFacts } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { and, eq } from 'drizzle-orm';
import express, { type Express } from 'express';
import { HttpResponse, http } from 'msw';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

const RADARR_URL = 'http://localhost:7878';
const SONARR_URL = 'http://localhost:8989';

const MOVIES = [
  radarrMovie({
    id: 1,
    title: 'Batman Begins',
    year: 2005,
    hasFile: true,
    tmdbId: 272,
    tags: [1, 2],
  }),
  radarrMovie({
    id: 2,
    title: 'Batman Returns',
    year: 1992,
    hasFile: false,
    tmdbId: 364,
    tags: [1],
  }),
  radarrMovie({
    id: 3,
    title: 'The Matrix',
    year: 1999,
    hasFile: true,
    tmdbId: 603,
    tags: [2],
  }),
];

const SERIES = [
  sonarrSeries({ id: 1, title: 'Breaking Bad', year: 2008, monitored: true, tvdbId: 81189 }),
  sonarrSeries({
    id: 2,
    title: 'Better Call Saul',
    year: 2015,
    monitored: false,
    tvdbId: 273181,
  }),
  sonarrSeries({ id: 3, title: 'Succession', year: 2018, monitored: true, tvdbId: 320785 }),
];

/**
 * Browse and saved-query preview evaluate the same `Filter` entries, so for
 * one active instance the browse page and the preview count describe the
 * same set of items.
 */

let libraryCradle: import('@server/container').Cradle;
describe('Browse speaks the save encoding', () => {
  let client: ReturnType<typeof createApiClient>;
  let mediaQueryService: MediaQueryService;
  let radarrId: number;

  beforeAll(async () => {
    const mockConfig = appEnv();
    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }

    const config = loadConfig();
    const db = await initializeDatabase(config);
    const container = buildContainer({ config, db });
    libraryCradle = container.cradle;
    mediaQueryService = new MediaQueryService({ db, filterReadiness: filterReadinessOver(db) });

    ({ id: radarrId } = await container.cradle.providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt(RADARR_URL),
      apiKey: 'test-api-key',
    }));
    await container.cradle.providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name: 'Sonarr',
      ...serviceAt(SONARR_URL),
      apiKey: 'test-api-key',
    });

    const app: Express = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = usersRow();
      next();
    });
    app.use(
      serveApi({
        media: createMediaProcedures(container.cradle).procedures,
        mediaQueries: createMediaQueryProcedures(container.cradle),
      })
    );
    app.use(errorHandlerMiddleware);
    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  beforeEach(async () => {
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(MOVIES)),
      http.get(`${SONARR_URL}/api/v3/series`, () => HttpResponse.json(SERIES))
    );
    await refreshCatalog(libraryCradle);
  });

  async function browse(contentType: 'movie' | 'series', filters: Filter[]) {
    const res = await client.get(browsePath(contentType, filters, { pageSize: 100 }));
    return z
      .object({ totalCount: z.number(), items: z.array(z.object({ title: z.string() })) })
      .parse(expectSuccessResponse(res));
  }

  async function preview(contentType: 'movie' | 'series', filters: Filter[]) {
    const saved = await mediaQueryService.create({ name: 'Saved', contentType, filters });
    const res = await client.get(`/api/media-queries/${saved.id}/preview`);
    return z.object({ count: z.number() }).parse(expectSuccessResponse(res));
  }

  /** Browses with `filters` and previews a query saved with them, for comparing the two. */
  async function browseAndPreview(contentType: 'movie' | 'series', filters: Filter[]) {
    const page = await browse(contentType, filters);
    const { count } = await preview(contentType, filters);
    return { titles: page.items.map((i) => i.title), browsed: page.totalCount, previewed: count };
  }

  it('browses movies to exactly what a query saved with the same entries previews', async () => {
    const filters: Filter[] = [
      { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'batman' },
      { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
    ];

    const { titles, browsed, previewed } = await browseAndPreview('movie', filters);

    expect(titles).toEqual(['Batman Begins']);
    expect(browsed).toBe(previewed);
  });

  it('browses series to exactly what a query saved with the same entries previews', async () => {
    const filters: Filter[] = [
      { ruleKey: RuleKeys.monitored, dataType: DataTypes.boolean, value: true },
      { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'b' },
    ];

    const { titles, browsed, previewed } = await browseAndPreview('series', filters);

    expect(titles).toEqual(['Breaking Bad']);
    expect(browsed).toBe(previewed);
  });

  it('browses an instance-qualified entry to exactly what a query saved with it previews', async () => {
    const filters: Filter[] = [
      {
        ruleKey: RuleKeys.tagIds,
        dataType: DataTypes['instance-ids'],
        value: [{ providerId: radarrId, id: 1 }],
      },
    ];

    const { titles, browsed, previewed } = await browseAndPreview('movie', filters);

    expect(titles).toEqual(['Batman Begins', 'Batman Returns']);
    expect(browsed).toBe(previewed);
  });

  it('browses a range entry to exactly what a query saved with it previews', async () => {
    const filters: Filter[] = [
      { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 1995, max: 2010 } },
    ];

    const { titles, browsed, previewed } = await browseAndPreview('movie', filters);

    expect(titles).toEqual(['Batman Begins', 'The Matrix']);
    expect(browsed).toBe(previewed);
  });

  it('rejects filters that are not save-shaped entries instead of browsing unfiltered', async () => {
    const notJson = await client.get('/api/media/movie?filters=hasFile%3Dtrue');
    const legacyShape = await client.get(
      `/api/media/movie?filters=${encodeURIComponent(JSON.stringify({ hasFile: true }))}`
    );

    expectErrorResponse(notJson, 400);
    expectErrorResponse(legacyShape, 400);
  });

  it("leaves viewers and keywords out of the media page's answer", async () => {
    const db = getDb();
    const [radarr] = await db
      .select({ id: metadataProviders.id })
      .from(metadataProviders)
      .where(eq(metadataProviders.type, MetadataProviderType.RADARR));
    const [copy] = await db
      .select({ mediaIdentityId: mediaItems.mediaIdentityId })
      .from(mediaItems)
      .where(and(eq(mediaItems.providerId, radarr.id), eq(mediaItems.externalId, 1)));
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () =>
        HttpResponse.json(MOVIES.map((m) => (m.id === 1 ? { ...m, keywords: ['dinosaur'] } : m)))
      )
    );
    await refreshCatalog(libraryCradle);
    await seedFacts(db, copy.mediaIdentityId, {
      viewerPlays: [{ viewerId: '7', viewer: 'Ann', plays: 2 }],
    });

    const res = await client.get(browsePath('movie', [], { pageSize: 100 }));
    const { items } = z
      .object({ items: z.array(z.record(z.string(), z.unknown())) })
      .parse(expectSuccessResponse(res));
    const row = items.find((item) => item.title === 'Batman Begins');

    expect(row).toBeDefined();
    expect(row).not.toHaveProperty('keywords');
    expect(row).not.toHaveProperty('viewerPlays');
  });

  it('rejects a filter sent as its own query param instead of browsing unfiltered', async () => {
    const res = await client.get('/api/media/series?monitored=true');

    expectErrorResponse(res, 400);
  });
});
