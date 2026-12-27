import { type Addition, ThemeEvidenceSchema } from '@contract/additions';
import { buildContainer } from '@server/container';
import { MetadataProviderType, mediaIdentity } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createAdditionsProcedures } from '@server/modules/additions';
import { recordRefreshed } from '@server/modules/providers';
import {
  radarrMovie,
  seerrKeywordPage,
  seerrMovieDiscoverPage,
  seerrTitleDetail,
} from '@tests/factories/anyProgram';
import { appEnv, usersRow } from '@tests/factories/serverOnly';
import { createApiClient, expectErrorResponse, expectSuccessResponse } from '@tests/helpers/api';
import { refreshCatalog, seedFacts } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { proceduresOffered } from '@tests/helpers/scope';
import { server } from '@tests/mocks/server';
import { eq } from 'drizzle-orm';
import express, { type Express } from 'express';
import { HttpResponse, http } from 'msw';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const RADARR_URL = 'http://localhost:7878';
const SEERR_URL = 'http://localhost:5055';

/** Six watched films carrying the theme 'musical', and fourteen unwatched films carrying 'war'. */
const MOVIES = [
  ...Array.from({ length: 6 }, (_, i) =>
    radarrMovie({
      id: i + 1,
      title: `Musical ${i}`,
      tmdbId: 100 + i,
      hasFile: true,
      keywords: ['musical', 'drama'],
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

describe('Additions API', () => {
  let container: ReturnType<typeof buildContainer>;
  let client: ReturnType<typeof createApiClient>;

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
      http.get(`${SEERR_URL}/api/v1/search/keyword`, ({ request }) => {
        const query = new URL(request.url).searchParams.get('query') ?? '';
        return HttpResponse.json(
          seerrKeywordPage({ results: [{ id: query === 'drama' ? 10 : 9, name: query }] })
        );
      }),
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
        HttpResponse.json(
          seerrTitleDetail({
            keywords: [
              { id: 9, name: 'musical' },
              { id: 10, name: 'drama' },
            ],
          })
        )
      )
    );
    await refreshCatalog(cradle);

    // What a Tautulli refresh leaves: each musical film linked to Plex and watched once by Ann.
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
    await cradle.systemTaskRunner.run('system:additions');
    cradle.eventBus.emit('media:changed', {});

    const app: Express = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((req, _res, next) => {
      req.user = usersRow();
      next();
    });
    app.use(
      serveApi({ additions: createAdditionsProcedures(cradle) }, { scope: proceduresOffered })
    );
    app.use(errorHandlerMiddleware);
    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  /** The additions list, read through the HTTP layer. */
  async function listAdditions(query = '') {
    return expectSuccessResponse(await client.get(`/api/additions?contentType=movie${query}`));
  }

  it('answers additions in order with their themes and how current they are', async () => {
    const page = await listAdditions();

    expect(page.waitingFor).toBeNull();
    expect(page.total).toBe(2);
    expect(page.data.map((a: Addition) => a.title)).toEqual(['Found A', 'Found B']);
    expect(page.data[0].themes.map((t: { name: string }) => t.name).sort()).toEqual([
      'drama',
      'musical',
    ]);
    expect(page.records).toContainEqual(
      expect.objectContaining({ kind: 'additions', refreshedAt: expect.any(Number) })
    );
  });

  it('asks no service when read', async () => {
    const requested: string[] = [];
    // Only the services' own addresses count: the test's app answers on another port.
    const serviceUrls = [RADARR_URL, SEERR_URL, 'http://localhost:8181'];
    const listener = ({ request }: { request: Request }) => {
      if (serviceUrls.some((url) => request.url.startsWith(url))) requested.push(request.url);
    };
    server.events.on('request:start', listener);
    try {
      await listAdditions();
      await client.get('/api/additions/theme?contentType=movie&theme=musical');
    } finally {
      server.events.removeListener('request:start', listener);
    }

    expect(requested).toEqual([]);
  });

  it('answers one page at a time', async () => {
    const page = await listAdditions('&limit=1&offset=1');

    expect(page.total).toBe(2);
    expect(page.data).toHaveLength(1);
    expect(page.data[0].title).toBe('Found B');
  });

  it('drops a title once the library holds it', async () => {
    const before = await listAdditions();
    expect(before.data.map((a: Addition) => a.tmdbId)).toContain(900);

    // Held by the library once Radarr lists it: the library's copy of the film is the only proof used.
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () =>
        HttpResponse.json([
          ...MOVIES,
          radarrMovie({
            id: 900,
            title: 'Found A',
            tmdbId: 900,
            hasFile: true,
            keywords: ['musical'],
          }),
        ])
      )
    );
    await refreshCatalog(container.cradle);

    const after = await listAdditions();
    expect(after.data.map((a: Addition) => a.tmdbId)).not.toContain(900);
    expect(after.total).toBe(before.total - 1);
  });

  it('gives counts equal to a recount of the evidence', async () => {
    const page = await listAdditions();
    for (const addition of page.data) {
      for (const theme of addition.themes) {
        const evidence = ThemeEvidenceSchema.parse(
          expectSuccessResponse(
            await client.get(`/api/additions/theme?contentType=movie&theme=${theme.name}`)
          )
        );
        const viewers = new Set(evidence.titles.flatMap((t) => t.viewers.map((v) => v.viewer)));
        expect(evidence.held).toBe(evidence.titles.length);
        expect(evidence.watched).toBe(evidence.titles.filter((t) => t.playCount > 0).length);
        expect(evidence.viewers).toBe(viewers.size);
        expect({ held: theme.held, watched: theme.watched, viewers: theme.viewers }).toEqual({
          held: evidence.held,
          watched: evidence.watched,
          viewers: evidence.viewers,
        });
      }
    }
  });

  it('answers 404 for a theme the library does not have', async () => {
    const response = await client.get('/api/additions/theme?contentType=movie&theme=nonexistent');

    expectErrorResponse(response, 404);
  });
});
