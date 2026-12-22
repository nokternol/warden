/**
 * The rules answer carries each rule's options, read from the library copy, so the filter bar and
 * the filter summary show any rule from its descriptor alone.
 */
import { buildContainer } from '@server/container';
import { MetadataProviderType, mediaItems } from '@server/database/schema';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { createApiRouter } from '@server/modules';
import { radarrMovie, sonarrSeries } from '@tests/factories/anyProgram';
import { appEnv, usersRow } from '@tests/factories/serverOnly';
import { refreshCatalog, seedFacts } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import express from 'express';
import { HttpResponse, http } from 'msw';
import supertest from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const RADARR_A = 'http://localhost:7878';
const RADARR_B = 'http://localhost:7879';
const SONARR = 'http://localhost:8989';

async function setUp() {
  for (const [key, value] of Object.entries(appEnv())) {
    process.env[key] = String(value);
  }
  const config = loadConfig();
  const db = await initializeDatabase(config);
  const container = buildContainer({ config, db });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = usersRow();
    next();
  });
  app.use('/api', createApiRouter(container.cradle));
  return { cradle: container.cradle, db, app };
}

type ServedRule = {
  key: string;
  contentTypes: string[];
  options?: unknown[];
  heldRange?: unknown;
};

describe('GET /api/rules — options', () => {
  let ctx: Awaited<ReturnType<typeof setUp>>;

  beforeEach(async () => {
    ctx = await setUp();
  });

  afterEach(async () => {
    ctx.cradle.automationService.stop();
    await closeDatabase();
  });

  async function addRadarr(name: string, url: string) {
    return ctx.cradle.providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name,
      ...serviceAt(url),
      apiKey: 'k',
    });
  }

  async function addSonarr(name: string, url: string) {
    return ctx.cradle.providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name,
      ...serviceAt(url),
      apiKey: 'k',
    });
  }

  async function servedRule(key: string, contentType: string): Promise<ServedRule | undefined> {
    const rules = (await supertest(ctx.app).get('/api/rules')).body.data as ServedRule[];
    return rules.find((r) => r.key === key && r.contentTypes.includes(contentType));
  }

  it("a tag rule lists each active instance's tags, labelled, each naming its instance", async () => {
    const a = await addRadarr('Radarr A', RADARR_A);
    const b = await addRadarr('Radarr B', RADARR_B);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () => HttpResponse.json([])),
      http.get(`${RADARR_B}/api/v3/movie`, () => HttpResponse.json([])),
      http.get(`${RADARR_A}/api/v3/tag`, () => HttpResponse.json([{ id: 3, label: 'keep' }])),
      http.get(`${RADARR_B}/api/v3/tag`, () => HttpResponse.json([{ id: 3, label: 'anime' }]))
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('tagIds', 'movie'))?.options).toEqual([
      { value: 3, label: 'keep', providerId: a.id, providerName: 'Radarr A' },
      { value: 3, label: 'anime', providerId: b.id, providerName: 'Radarr B' },
    ]);
  });

  it("a tag rule lists an instance's unused tags too", async () => {
    const a = await addRadarr('Radarr A', RADARR_A);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 1, tags: [1] })])
      ),
      http.get(`${RADARR_A}/api/v3/tag`, () =>
        HttpResponse.json([
          { id: 1, label: 'keep' },
          { id: 2, label: 'unused' },
        ])
      )
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('tagIds', 'movie'))?.options).toContainEqual({
      value: 2,
      label: 'unused',
      providerId: a.id,
      providerName: 'Radarr A',
    });
  });

  it("a movie rule's text options come only from movie titles, a series rule's only from series titles", async () => {
    await addRadarr('Radarr A', RADARR_A);
    await addSonarr('Sonarr', SONARR);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 1, genres: ['Action'] })])
      ),
      http.get(`${SONARR}/api/v3/series`, () =>
        HttpResponse.json([sonarrSeries({ id: 1, genres: ['Drama'] })])
      )
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('genres', 'movie'))?.options).toEqual([
      { value: 'Action', label: 'Action' },
    ]);
    expect((await servedRule('genres', 'series'))?.options).toEqual([
      { value: 'Drama', label: 'Drama' },
    ]);
  });

  it('a fact-held rule lists the distinct values its titles hold', async () => {
    await addRadarr('Radarr A', RADARR_A);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () =>
        HttpResponse.json([
          radarrMovie({ id: 1, tmdbId: 1 }),
          radarrMovie({ id: 2, tmdbId: 2 }),
          radarrMovie({ id: 3, tmdbId: 3 }),
        ])
      )
    );
    await refreshCatalog(ctx.cradle);
    const copies = await ctx.db.select().from(mediaItems);
    const codecs = ['hevc', 'h264', 'hevc'];
    for (const [i, copy] of copies.entries()) {
      await seedFacts(ctx.db, copy.mediaIdentityId, { videoCodec: codecs[i] });
    }
    ctx.cradle.eventBus.emit('media:changed', {});

    expect((await servedRule('videoCodec', 'movie'))?.options).toEqual([
      { value: 'h264', label: 'h264' },
      { value: 'hevc', label: 'hevc' },
    ]);
  });

  it('a record-held rule lists the distinct values its titles hold', async () => {
    await addRadarr('Radarr A', RADARR_A);
    await addSonarr('Sonarr', SONARR);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () =>
        HttpResponse.json([
          radarrMovie({
            id: 1,
            tmdbId: 1,
            statistics: { movieFileCount: 1, sizeOnDisk: 1, releaseGroups: ['SPARKS', 'RARBG'] },
            collection: { name: 'Alpha Collection', tmdbId: 10 },
          }),
          radarrMovie({
            id: 2,
            tmdbId: 2,
            statistics: { movieFileCount: 1, sizeOnDisk: 1, releaseGroups: ['RARBG'] },
            collection: { name: 'Alpha Collection', tmdbId: 10 },
          }),
        ])
      ),
      http.get(`${SONARR}/api/v3/series`, () =>
        HttpResponse.json([sonarrSeries({ id: 1, network: 'HBO' })])
      )
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('releaseGroups', 'movie'))?.options).toEqual([
      { value: 'RARBG', label: 'RARBG' },
      { value: 'SPARKS', label: 'SPARKS' },
    ]);
    expect((await servedRule('collectionName', 'movie'))?.options).toEqual([
      { value: 'Alpha Collection', label: 'Alpha Collection' },
    ]);
    expect((await servedRule('network', 'series'))?.options).toEqual([
      { value: 'HBO', label: 'HBO' },
    ]);
  });

  it("a profile or series tag rule lists each instance's stored entries by name", async () => {
    const sonarr = await addSonarr('Sonarr', SONARR);
    server.use(
      http.get(`${SONARR}/api/v3/series`, () => HttpResponse.json([])),
      http.get(`${SONARR}/api/v3/tag`, () => HttpResponse.json([{ id: 5, label: 'kids' }])),
      http.get(`${SONARR}/api/v3/qualityprofile`, () => HttpResponse.json([{ id: 4, name: 'HD' }])),
      http.get(`${SONARR}/api/v3/languageprofile`, () =>
        HttpResponse.json([{ id: 1, name: 'English' }])
      )
    );
    await refreshCatalog(ctx.cradle);
    const fromSonarr = { providerId: sonarr.id, providerName: 'Sonarr' };

    expect((await servedRule('tagIds', 'series'))?.options).toEqual([
      { value: 5, label: 'kids', ...fromSonarr },
    ]);
    expect((await servedRule('qualityProfileIds', 'series'))?.options).toEqual([
      { value: 4, label: 'HD', ...fromSonarr },
    ]);
    expect((await servedRule('languageProfileIds', 'series'))?.options).toEqual([
      { value: 1, label: 'English', ...fromSonarr },
    ]);
  });

  it('a rule whose reader finds no values is still served, with no options', async () => {
    await addRadarr('Radarr A', RADARR_A);
    server.use(http.get(`${RADARR_A}/api/v3/movie`, () => HttpResponse.json([])));
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('genres', 'movie'))?.options).toEqual([]);
  });

  it('a malformed entry in a stored list is left out, and its rule is served with the rest', async () => {
    const a = await addRadarr('Radarr A', RADARR_A);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () => HttpResponse.json([])),
      http.get(`${RADARR_A}/api/v3/tag`, () =>
        HttpResponse.json([{ id: 3, label: 'keep' }, { id: 4 }])
      )
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('tagIds', 'movie'))?.options).toEqual([
      { value: 3, label: 'keep', providerId: a.id, providerName: 'Radarr A' },
    ]);
  });

  it.each(['movie', 'series'])(
    'the request status rule offers every status Seerr reports, for a %s',
    async (type) => {
      expect((await servedRule('requestStatus', type))?.options).toEqual([
        { value: 'pending', label: 'Pending' },
        { value: 'approved', label: 'Approved' },
        { value: 'declined', label: 'Declined' },
        { value: 'failed', label: 'Failed' },
        { value: 'completed', label: 'Completed' },
      ]);
    }
  );

  it('the year rule carries the span of years the library holds across movies and series', async () => {
    await addRadarr('Radarr A', RADARR_A);
    await addSonarr('Sonarr', SONARR);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () =>
        HttpResponse.json([
          radarrMovie({ id: 1, tmdbId: 1, year: 1999 }),
          radarrMovie({ id: 2, tmdbId: 2, year: 2004 }),
        ])
      ),
      http.get(`${SONARR}/api/v3/series`, () =>
        HttpResponse.json([sonarrSeries({ id: 1, year: 2021 })])
      )
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('year', 'movie'))?.heldRange).toEqual({ min: 1999, max: 2021 });
  });

  it('a year below 1888 is left out of the year span', async () => {
    await addRadarr('Radarr A', RADARR_A);
    server.use(
      http.get(`${RADARR_A}/api/v3/movie`, () =>
        HttpResponse.json([
          radarrMovie({ id: 1, tmdbId: 1, year: 0 }),
          radarrMovie({ id: 2, tmdbId: 2, year: 2004 }),
        ])
      )
    );
    await refreshCatalog(ctx.cradle);

    expect((await servedRule('year', 'movie'))?.heldRange).toEqual({ min: 2004, max: 2004 });
  });
});
