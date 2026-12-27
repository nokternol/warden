import type { Filter } from '@contract/schemas';
import { buildContainer } from '@server/container';
import { foundTitle, MetadataProviderType, mediaIdentity } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createMediaProcedures } from '@server/modules/media';
import { createMediaQueryProcedures } from '@server/modules/mediaQueries';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { recordRefreshed } from '@server/modules/providers';
import {
  radarrMovie,
  seerrKeywordPage,
  seerrMovieDiscoverPage,
  seerrTitleDetail,
} from '@tests/factories/anyProgram';
import { appEnv, usersRow } from '@tests/factories/serverOnly';
import { browsePath, createApiClient, expectSuccessResponse } from '@tests/helpers/api';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { refreshCatalog, seedFacts } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { eq } from 'drizzle-orm';
import express, { type Express } from 'express';
import { HttpResponse, http } from 'msw';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const RADARR_URL = 'http://localhost:7878';
const SEERR_URL = 'http://localhost:5055';

/** Six watched films of one keyword (TMDB ids 100 to 105), and fourteen unwatched of another. */
const MOVIES = [
  ...Array.from({ length: 6 }, (_, i) =>
    radarrMovie({
      id: i + 1,
      title: `Musical ${i}`,
      tmdbId: 100 + i,
      hasFile: true,
      keywords: ['musical'],
    })
  ),
  ...Array.from({ length: 14 }, (_, i) =>
    radarrMovie({
      id: 10 + i,
      title: `War ${i}`,
      tmdbId: 200 + i,
      hasFile: true,
      keywords: ['war'],
    })
  ),
];

describe('Library additions job', () => {
  let container: ReturnType<typeof buildContainer>;
  let client: ReturnType<typeof createApiClient>;
  let storedQueryId: number;

  beforeAll(async () => {
    for (const [key, value] of Object.entries(appEnv())) process.env[key] = String(value);
    const config = loadConfig();
    const db = await initializeDatabase(config);
    container = buildContainer({ config, db });
    const cradle = container.cradle;

    await cradle.providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt(RADARR_URL),
      apiKey: 'test-api-key',
    });
    const tautulli = await cradle.providerSettingsService.create({
      type: MetadataProviderType.TAUTULLI,
      name: 'Tautulli',
      ...serviceAt('http://localhost:8181'),
      apiKey: 'test-api-key',
    });
    await cradle.providerSettingsService.create({
      type: MetadataProviderType.SEERR,
      name: 'Seerr',
      ...serviceAt(SEERR_URL),
      apiKey: 'test-api-key',
    });

    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(MOVIES)),
      http.get(`${SEERR_URL}/api/v1/search/keyword`, () =>
        HttpResponse.json(seerrKeywordPage({ results: [{ id: 9, name: 'musical' }] }))
      ),
      http.get(`${SEERR_URL}/api/v1/discover/movies`, () =>
        HttpResponse.json(
          seerrMovieDiscoverPage({
            results: [
              { id: 900, title: 'Found A', releaseDate: '2001-01-01' },
              { id: 901, title: 'Found B', releaseDate: '' },
            ],
          })
        )
      ),
      http.get(`${SEERR_URL}/api/v1/movie/:id`, () =>
        HttpResponse.json(seerrTitleDetail({ keywords: [{ id: 9, name: 'musical' }] }))
      )
    );
    await refreshCatalog(cradle);

    // What a Tautulli refresh leaves: each title linked to Plex, the six musical films watched by
    // one viewer, and Tautulli's facts refreshed.
    const identities = await db.select().from(mediaIdentity);
    for (const identity of identities) {
      await db
        .update(mediaIdentity)
        .set({ plexRatingKey: `p${identity.id}` })
        .where(eq(mediaIdentity.id, identity.id));
      if (identity.tmdbId !== null && identity.tmdbId >= 100 && identity.tmdbId < 106) {
        await seedFacts(
          db,
          identity.id,
          { playCount: 1, viewerPlays: [{ viewerId: '7', viewer: 'Ann', plays: 1 }] },
          tautulli.id
        );
      }
    }
    await recordRefreshed(db, tautulli.id, 'facts');
    cradle.eventBus.emit('media:changed', {});

    const app: Express = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = usersRow();
      next();
    });
    app.use(
      serveApi({
        media: createMediaProcedures(cradle).procedures,
        mediaQueries: createMediaQueryProcedures(cradle),
      })
    );
    app.use(errorHandlerMiddleware);
    client = createApiClient(app);

    const filters: Filter[] = [];
    const mediaQueryService = new MediaQueryService({
      db,
      filterReadiness: filterReadinessOver(db),
    });
    const saved = await mediaQueryService.create({ name: 'Saved', contentType: 'movie', filters });
    storedQueryId = saved.id;
  });

  afterAll(async () => {
    await closeDatabase();
  });

  /** What the media page and the stored query answer now. */
  async function answers() {
    const filters: Filter[] = [];
    const page = expectSuccessResponse(
      await client.get(browsePath('movie', filters, { pageSize: 100 }))
    );
    const preview = expectSuccessResponse(
      await client.get(`/api/media-queries/${storedQueryId}/preview`)
    );
    return { page, preview };
  }

  it('changes nothing the library or automations read', async () => {
    const before = await answers();

    await container.cradle.systemTaskRunner.run('system:additions');

    expect(await answers()).toEqual(before);
    expect(await getDb().select().from(foundTitle)).not.toHaveLength(0);
  });
});
