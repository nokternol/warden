import { type Addition, ThemeEvidenceSchema } from '@contract/additions';
import { buildContainer } from '@server/container';
import { MetadataProviderType, mediaIdentity } from '@server/database/schema';
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { AdditionsStore, createAdditionsProcedures } from '@server/modules/additions';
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
import { afterAll, describe, expect, it, vi } from 'vitest';

const RADARR_URL = 'http://localhost:7878';
const SEERR_URL = 'http://localhost:5055';
const TAUTULLI_URL = 'http://localhost:8181';

/** Viewers of the library's plays, by viewer id. */
const VIEWERS = [
  { viewerId: '7', viewer: 'Ann' },
  { viewerId: '8', viewer: 'Ben' },
  { viewerId: '9', viewer: 'Cy' },
  { viewerId: '10', viewer: 'Dee' },
];

/**
 * Forty films, TMDB ids 100 to 139. Even ones carry 'musical', and a quarter of them also 'family'; odd
 * ones carry 'drama' and are never watched. The watched films are played by one or two viewers, unevenly.
 */
const MOVIES = Array.from({ length: 40 }, (_, i) =>
  radarrMovie({
    id: i + 1,
    title: `Film ${i}`,
    tmdbId: 100 + i,
    hasFile: true,
    keywords: i % 2 === 0 ? (i % 4 === 0 ? ['musical', 'family'] : ['musical']) : ['drama'],
  })
);

/** The plays each film's Tautulli facts report. */
function playsOf(i: number) {
  const plays = [{ ...VIEWERS[i % 4], plays: 1 + (i % 3) }];
  if (i % 5 === 0) plays.push({ ...VIEWERS[3], plays: 2 });
  return plays.map((p) => ({ viewerId: p.viewerId, viewer: p.viewer, plays: p.plays }));
}

interface SetUpOptions {
  /** Tautulli's facts are refreshed, so the plays can be relied on. */
  plays?: boolean;
  /** A Seerr server finds the titles. */
  finder?: boolean;
  /** The additions job runs once the library is in place. */
  run?: boolean;
  /** What the finder's discover answers: found titles, or none. */
  discover?: 'found' | 'none';
}

/** Builds the container and the HTTP layer over one fresh database, with the services mocked. */
async function setUp({
  plays = true,
  finder = true,
  run = true,
  discover = 'found',
}: SetUpOptions = {}) {
  server.resetHandlers();
  for (const [key, value] of Object.entries(appEnv())) process.env[key] = String(value);
  const config = loadConfig();
  // Each set-up starts from an empty database, so no case sees another's providers or library.
  await closeDatabase();
  const db = await initializeDatabase(config);
  const container = buildContainer({ config, db });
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
    ...serviceAt(TAUTULLI_URL),
    apiKey: 'test-api-key',
  });
  if (finder) {
    await cradle.providerSettingsService.create({
      type: MetadataProviderType.SEERR,
      name: 'Seerr',
      ...serviceAt(SEERR_URL),
      apiKey: 'test-api-key',
    });
  }

  server.use(
    http.get(`${RADARR_URL}/api/v3/movie`, () => HttpResponse.json(MOVIES)),
    http.get(`${SEERR_URL}/api/v1/search/keyword`, ({ request }) => {
      const query = new URL(request.url).searchParams.get('query') ?? '';
      return HttpResponse.json(
        seerrKeywordPage({ results: [{ id: query === 'family' ? 10 : 9, name: query }] })
      );
    }),
    http.get(`${SEERR_URL}/api/v1/discover/movies`, () =>
      HttpResponse.json(
        seerrMovieDiscoverPage({
          results:
            discover === 'found'
              ? [
                  { id: 900, title: 'Found B', releaseDate: '' },
                  { id: 901, title: 'Found A', releaseDate: '2001-01-01', posterPath: '/a.jpg' },
                ]
              : [],
        })
      )
    ),
    // Found A matches the library's two raised themes; Found B adds a keyword the library does not
    // raise, so it matches less strongly and is listed after Found A.
    http.get(`${SEERR_URL}/api/v1/movie/:id`, ({ params }) =>
      HttpResponse.json(
        seerrTitleDetail({
          keywords:
            params.id === '901'
              ? [
                  { id: 9, name: 'musical' },
                  { id: 10, name: 'family' },
                ]
              : [
                  { id: 9, name: 'musical' },
                  { id: 10, name: 'family' },
                  { id: 11, name: 'noir' },
                ],
        })
      )
    )
  );
  await refreshCatalog(cradle);

  if (plays) {
    const identities = await db.select().from(mediaIdentity);
    for (const identity of identities) {
      await db
        .update(mediaIdentity)
        .set({ plexRatingKey: `p${identity.id}` })
        .where(eq(mediaIdentity.id, identity.id));
      if (
        identity.tmdbId !== null &&
        identity.tmdbId >= 100 &&
        identity.tmdbId < 140 &&
        (identity.tmdbId - 100) % 2 === 0
      ) {
        await seedFacts(
          db,
          identity.id,
          { playCount: 0, viewerPlays: playsOf(identity.tmdbId - 100) },
          tautulli.id
        );
      }
    }
    await recordRefreshed(db, tautulli.id, 'facts');
  }
  if (run) await cradle.systemTaskRunner.run('system:additions');
  cradle.eventBus.emit('media:changed', {});

  const app: Express = express();
  app.use(express.json());
  app.use(requestIdMiddleware);
  app.use((req, _res, next) => {
    req.user = usersRow();
    next();
  });
  app.use(serveApi({ additions: createAdditionsProcedures(cradle) }, { scope: proceduresOffered }));
  app.use(errorHandlerMiddleware);
  return { container, client: createApiClient(app) };
}

type Client = Awaited<ReturnType<typeof setUp>>['client'];

/** The additions list, read through the HTTP layer. */
async function listAdditions(client: Client, query = '') {
  return expectSuccessResponse(await client.get(`/api/additions?contentType=movie${query}`));
}

describe('Additions API', () => {
  afterAll(async () => {
    await closeDatabase();
  });

  describe('with a finder that has run', () => {
    let client: Client;

    it('links each addition to its page in the finder, in order of match', async () => {
      ({ client } = await setUp());
      const page = await listAdditions(client);

      expect(page.data.map((a: Addition) => [a.title, a.link])).toEqual([
        ['Found A', `${SEERR_URL}/movie/901`],
        ['Found B', `${SEERR_URL}/movie/900`],
      ]);
    });

    it('gives each addition its poster and the finder that found it', async () => {
      ({ client } = await setUp());
      const page = await listAdditions(client);

      expect(page.data[0]).toEqual(
        expect.objectContaining({
          poster: 'https://image.tmdb.org/t/p/w500/a.jpg',
          finder: 'Seerr',
        })
      );
    });

    it('gives the same library version on every page of one list, higher after a new run', async () => {
      const { client: paged, container } = await setUp();
      const first = await listAdditions(paged, '&limit=1&offset=0');
      const second = await listAdditions(paged, '&limit=1&offset=1');
      expect(second.libraryVersion).toBe(first.libraryVersion);

      await container.cradle.systemTaskRunner.run('system:additions').catch(() => undefined);
      container.cradle.eventBus.emit('media:changed', {});
      const later = await listAdditions(paged, '&limit=1&offset=0');
      expect(later.libraryVersion).toBeGreaterThan(first.libraryVersion);
    });

    it('reads the found titles once for all the pages of one list', async () => {
      const { client: paged, container } = await setUp();
      const read = vi.spyOn(AdditionsStore.prototype, 'read');

      await listAdditions(paged, '&limit=1&offset=0');
      await listAdditions(paged, '&limit=1&offset=1');
      expect(read).toHaveBeenCalledTimes(1);

      container.cradle.eventBus.emit('media:changed', {});
      await listAdditions(paged, '&limit=1&offset=0');
      expect(read).toHaveBeenCalledTimes(2);
      read.mockRestore();
    });

    it('answers additions in order with their themes and how current they are', async () => {
      ({ client } = await setUp());
      const page = await listAdditions(client);

      expect(page.waitingFor).toBeNull();
      expect(page.total).toBe(2);
      expect(page.data.map((a: Addition) => a.title)).toEqual(['Found A', 'Found B']);
      expect(page.data[0].themes.map((t: { name: string }) => t.name).sort()).toEqual([
        'family',
        'musical',
      ]);
      expect(page.records).toContainEqual(
        expect.objectContaining({ kind: 'additions', refreshedAt: expect.any(Number) })
      );
    });

    it('asks no service when read', async () => {
      ({ client } = await setUp());
      const requested: string[] = [];
      const serviceUrls = [RADARR_URL, SEERR_URL, TAUTULLI_URL];
      const listener = ({ request }: { request: Request }) => {
        if (serviceUrls.some((url) => request.url.startsWith(url))) requested.push(request.url);
      };
      server.events.on('request:start', listener);
      try {
        await listAdditions(client);
        await client.get('/api/additions/theme?contentType=movie&theme=musical');
      } finally {
        server.events.removeListener('request:start', listener);
      }

      expect(requested).toEqual([]);
    });

    it('gives counts equal to a recount of the evidence', async () => {
      ({ client } = await setUp());
      const page = await listAdditions(client);
      expect(page.data).not.toHaveLength(0);

      for (const addition of page.data) {
        for (const theme of addition.themes) {
          const evidence = ThemeEvidenceSchema.parse(
            expectSuccessResponse(
              await client.get(`/api/additions/theme?contentType=movie&theme=${theme.name}`)
            )
          );
          const viewers = new Set(evidence.titles.flatMap((t) => t.viewers.map((v) => v.viewer)));
          const watched = evidence.titles.filter((t) => t.playCount > 0).length;
          expect(evidence.held).toBe(evidence.titles.length);
          expect(evidence.watched).toBe(watched);
          expect(evidence.viewers).toBe(viewers.size);
          expect({ held: theme.held, watched: theme.watched, viewers: theme.viewers }).toEqual({
            held: evidence.held,
            watched: evidence.watched,
            viewers: evidence.viewers,
          });
        }
      }
    });

    it('answers one page at a time', async () => {
      ({ client } = await setUp());
      const page = await listAdditions(client, '&limit=1&offset=1');

      expect(page.total).toBe(2);
      expect(page.data).toHaveLength(1);
      expect(page.data[0].title).toBe('Found B');
    });

    it('answers 404 for a theme the library does not have', async () => {
      ({ client } = await setUp());
      const response = await client.get('/api/additions/theme?contentType=movie&theme=nonexistent');

      expectErrorResponse(response, 404);
    });

    it('keeps the last list and says a run failed when a later run fails', async () => {
      const { client, container } = await setUp();
      const before = await listAdditions(client);
      server.use(
        http.get(`${SEERR_URL}/api/v1/discover/movies`, () =>
          HttpResponse.json({ message: 'refused' }, { status: 403 })
        )
      );
      // The run reports the finder's failure by rejecting; the owner reads the failure from the record.
      await container.cradle.systemTaskRunner.run('system:additions').catch(() => undefined);
      container.cradle.eventBus.emit('media:changed', {});

      const after = await listAdditions(client);
      expect(after.data).toEqual(before.data);
      expect(after.records).toContainEqual(
        expect.objectContaining({ kind: 'additions', failedAt: expect.any(Number) })
      );
    });
  });

  describe('when the library gains a found title', () => {
    it('drops the title once the library holds it', async () => {
      const { client, container } = await setUp();
      const before = await listAdditions(client);
      expect(before.data.map((a: Addition) => a.tmdbId)).toContain(900);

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

      const after = await listAdditions(client);
      expect(after.data.map((a: Addition) => a.tmdbId)).not.toContain(900);
      expect(after.total).toBe(before.total - 1);
    });
  });

  describe('waiting for', () => {
    it.each([
      ['play history', { plays: false }, 'playHistory'],
      ['a title finder', { finder: false }, 'titleFinder'],
      ['a first run', { run: false }, 'firstRun'],
    ] as const)('says it is waiting for %s', async (_name, options, waitingFor) => {
      const { client } = await setUp(options);
      const page = await listAdditions(client);

      expect(page.waitingFor).toBe(waitingFor);
      expect(page.total).toBe(0);
      expect(page.data).toEqual([]);
    });

    it('answers null with no data when a run matched nothing', async () => {
      const { client } = await setUp({ discover: 'none' });
      const page = await listAdditions(client);

      expect(page.waitingFor).toBeNull();
      expect(page.total).toBe(0);
      expect(page.data).toEqual([]);
    });
  });
});
