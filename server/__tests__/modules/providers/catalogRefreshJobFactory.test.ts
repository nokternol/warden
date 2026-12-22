import {
  MetadataProviderType,
  mediaIdentity,
  mediaItems,
  metadataProviders,
} from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { CatalogRefreshJobFactory } from '@server/modules/providers/catalogRefreshJobFactory';
import { ProviderFactory } from '@server/modules/providers/providerFactory';
import { readProviderLists } from '@server/modules/providers/providerLists';
import { readRefreshRecords } from '@server/modules/providers/providerRefresh';
import { ProviderSettingsService } from '@server/modules/providers/providerSettingsService';
import type { CatalogRefreshJobLike } from '@server/modules/system/systemTaskRunner';
import {
  jellyfinItem,
  plexMediaItem,
  radarrMovie,
  sonarrSeries,
} from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { providerSettingsCollaborators } from '@tests/helpers/collaborators';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { and, eq } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testConfig = appConfig();

const RADARR_URL = 'http://localhost:7878';
const SONARR_URL = 'http://localhost:8989';
const PLEX_URL = 'http://localhost:32400';

async function runCatalogRefresh(job: CatalogRefreshJobLike): Promise<void> {
  await job.runForMovies();
  await job.runForSeries();
  await job.runForPlex();
  await job.runForJellyfin();
}

function makeFactory(): CatalogRefreshJobFactory {
  const db = getDb();
  return new CatalogRefreshJobFactory({
    db,
    providerSettingsService: new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    }),
    providerFactory: new ProviderFactory(),
  });
}

describe('CatalogRefreshJobFactory', () => {
  beforeEach(async () => {
    await initializeDatabase(testConfig);
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  it('resolves the active Radarr provider and populates identities; absent Plex does not throw', async () => {
    const db = getDb();
    const providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Test Radarr',
      ...serviceAt(RADARR_URL),
      apiKey: 'test-api-key',
    });
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 1, tmdbId: 603 })])
      )
    );

    const job = await makeFactory().create();
    await expect(runCatalogRefresh(job)).resolves.toBeUndefined();

    const rows = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.contentType, 'movie'));
    expect(rows).toHaveLength(1);
    expect(rows[0].tmdbId).toBe(603);
    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(1);
    expect(items[0].externalId).toBe(1);
  });

  it('resolves every active Radarr instance, never collapsing to one', async () => {
    const db = getDb();
    // Two active Radarr rows inserted directly — the service-level single-active gate
    // (relaxed only in a later phase) is out of scope here; this proves the factory's
    // own wiring loops every active instance once the gate allows a second one through.
    const radarr4kUrl = 'http://localhost:7879';
    const [radarrA] = await db
      .insert(metadataProviders)
      .values({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        url: `${RADARR_URL}/api/v3`,
        apiKey: 'test-api-key',
      })
      .returning();
    const [radarrB] = await db
      .insert(metadataProviders)
      .values({
        type: MetadataProviderType.RADARR,
        name: 'Radarr 4k',
        url: `${radarr4kUrl}/api/v3`,
        apiKey: 'test-api-key',
      })
      .returning();
    server.use(
      http.get(`${RADARR_URL}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 1, tmdbId: 603 })])
      ),
      http.get(`${radarr4kUrl}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 55, tmdbId: 603 })])
      )
    );

    const job = await makeFactory().create();
    await job.runForMovies();

    const identities = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.contentType, 'movie'));
    expect(identities).toHaveLength(1); // same tmdbId → one shared group
    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.providerId).sort()).toEqual(
      [radarrA.id, radarrB.id].sort((a, b) => a - b)
    );
  });

  it('resolves the active Plex provider and writes plexRatingKey for matching identities', async () => {
    const db = getDb();
    const providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    await providerSettingsService.create({
      type: MetadataProviderType.PLEX,
      name: 'Test Plex',
      ...serviceAt(PLEX_URL),
      apiKey: 'plex-token',
    });
    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 603, resolvedAt: 0 });
    server.use(
      http.get(`${PLEX_URL}/library/sections`, () =>
        HttpResponse.json({ MediaContainer: { Directory: [{ key: '1' }] } })
      ),
      http.get(`${PLEX_URL}/library/sections/1/all`, () =>
        HttpResponse.json({
          MediaContainer: {
            totalSize: 1,
            Metadata: [
              plexMediaItem({
                ratingKey: 'rk-1',
                Guid: [{ id: 'tmdb://603' }],
              }),
            ],
          },
        })
      )
    );

    const job = await makeFactory().create();
    await runCatalogRefresh(job);

    const [row] = await db.select().from(mediaIdentity).where(eq(mediaIdentity.tmdbId, 603));
    expect(row.plexRatingKey).toBe('rk-1');
  });

  it('resolves the active Jellyfin provider and writes jellyfinItemId for matching identities', async () => {
    const db = getDb();
    const providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    const jellyfinUrl = 'http://localhost:8096';
    await providerSettingsService.create({
      type: MetadataProviderType.JELLYFIN,
      name: 'Test Jellyfin',
      ...serviceAt(jellyfinUrl),
      apiKey: 'jf-token',
      settings: { userId: 'test-user-id' },
    });
    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 603, resolvedAt: 0 });
    server.use(
      http.get(`${jellyfinUrl}/Users/:userId/Items`, () =>
        HttpResponse.json({
          Items: [
            jellyfinItem({
              Id: 'jf-603',
              Type: 'Movie',
              ProviderIds: { Tmdb: '603' },
            }),
          ],
          TotalRecordCount: 1,
        })
      )
    );

    const job = await makeFactory().create();
    await runCatalogRefresh(job);

    const [row] = await db.select().from(mediaIdentity).where(eq(mediaIdentity.tmdbId, 603));
    expect(row.jellyfinItemId).toBe('jf-603');
  });

  it('backfills tvMazeId for a Sonarr series via the tvMaze lookup', async () => {
    const db = getDb();
    const providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    await providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name: 'Test Sonarr',
      ...serviceAt(SONARR_URL),
      apiKey: 'test-api-key',
    });
    server.use(
      http.get(`${SONARR_URL}/api/v3/series`, () =>
        HttpResponse.json([sonarrSeries({ id: 5, tvdbId: 81189 })])
      ),
      http.get('https://api.tvmaze.com/lookup/shows', () => HttpResponse.json({ id: 169 }))
    );

    const job = await makeFactory().create();
    await runCatalogRefresh(job);

    const [row] = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.contentType, 'series'));
    expect(row.tvMazeId).toBe(169);
  });

  it('reads the setup lists of every active instance that keeps them', async () => {
    const db = getDb();
    await db.insert(metadataProviders).values([
      {
        type: MetadataProviderType.JELLYFIN,
        name: 'Jellyfin A',
        url: 'http://localhost:8096',
        apiKey: 'test-api-key',
        settings: JSON.stringify({ userId: 'a' }),
      },
      {
        type: MetadataProviderType.JELLYFIN,
        name: 'Jellyfin B',
        url: 'http://localhost:8097',
        apiKey: 'test-api-key',
        settings: JSON.stringify({ userId: 'b' }),
      },
      {
        type: MetadataProviderType.PLEX,
        name: 'Plex',
        url: PLEX_URL,
        apiKey: 'test-api-key',
      },
      {
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        url: `${RADARR_URL}/api/v3`,
        apiKey: 'test-api-key',
      },
    ]);
    const collectionsFor = (id: string, name: string) =>
      http.get(
        `http://localhost:${id === 'a' ? 8096 : 8097}/Users/:userId/Items`,
        ({ params, request }) => {
          const itemTypes = new URL(request.url).searchParams.get('includeItemTypes');
          expect(params.userId).toBe(id);
          return HttpResponse.json({
            Items:
              itemTypes === 'BoxSet'
                ? [jellyfinItem({ Id: `${id}1`, Name: name, Type: 'BoxSet' })]
                : [],
            TotalRecordCount: itemTypes === 'BoxSet' ? 1 : 0,
          });
        }
      );
    server.use(collectionsFor('a', 'Marvel'), collectionsFor('b', 'Oscars'));

    const job = await makeFactory().create();
    const instances = await job.runForLists();

    const stored = await readProviderLists(db);
    const byName = async (name: string) =>
      (await db.select().from(metadataProviders).where(eq(metadataProviders.name, name)))[0].id;
    expect(instances).toBe(3);
    expect(stored.get(await byName('Jellyfin A'))).toEqual({
      collections: [{ id: 'a1', name: 'Marvel' }],
    });
    expect(stored.get(await byName('Jellyfin B'))).toEqual({
      collections: [{ id: 'b1', name: 'Oscars' }],
    });
    expect(stored.has(await byName('Plex'))).toBe(false);
    expect(Object.keys(stored.get(await byName('Radarr')) ?? {}).sort()).toEqual([
      'qualityProfiles',
      'rootFolders',
      'tags',
    ]);
  });
});

describe('a refresh that starts while a provider is being pointed elsewhere', () => {
  const OLD = 'http://old:7878';
  const NEW = 'http://new:7878';
  let db: ReturnType<typeof getDb>;
  let service: ProviderSettingsService;
  let radarrId: number;

  /** The copies of Radarr not marked removed, and its refresh records. */
  async function heldByRadarr() {
    const copies = await db
      .select({ tmdbId: mediaIdentity.tmdbId })
      .from(mediaItems)
      .innerJoin(mediaIdentity, eq(mediaIdentity.id, mediaItems.mediaIdentityId))
      .where(and(eq(mediaItems.providerId, radarrId), eq(mediaItems.deleted, false)));
    const records = await readRefreshRecords(db);
    return {
      copies,
      records: records.filter((r) => r.providerId === radarrId).map((r) => r.kind),
    };
  }

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    db = getDb();
    service = new ProviderSettingsService({ ...providerSettingsCollaborators(), db });
    radarrId = (
      await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        ...serviceAt(OLD),
        apiKey: 'k1',
      })
    ).id;
    server.use(
      http.get(`${OLD}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 1, tmdbId: 101, title: 'Heat' })])
      )
    );
    await runCatalogRefresh(
      await new CatalogRefreshJobFactory({
        db,
        providerSettingsService: service,
        providerFactory: new ProviderFactory(),
      }).create()
    );
  });

  it.each([
    ['while its server answers', 'answers'],
    ['between reading the settings and starting', 'starts'],
  ] as const)('keeps a changed provider unread when the change comes %s', async (_, when) => {
    const factory = new CatalogRefreshJobFactory({
      db,
      providerSettingsService: service,
      providerFactory: new ProviderFactory(),
    });
    const change = () => service.update(radarrId, serviceAt(NEW));
    if (when === 'answers') {
      server.use(
        http.get(`${OLD}/api/v3/movie`, async () => {
          await change();
          return HttpResponse.json([radarrMovie({ id: 1, tmdbId: 101, title: 'Heat' })]);
        })
      );
    }

    if (when === 'starts') {
      const read = service.findActiveByTypes.bind(service);
      vi.spyOn(service, 'findActiveByTypes').mockImplementationOnce(async (types) => {
        const rows = await read(types);
        await change();
        return rows;
      });
    }
    const job = await factory.create();
    await job.runForMovies();

    expect(await heldByRadarr()).toEqual({ copies: [], records: [] });
  });

  it('reads the new server at the next refresh', async () => {
    await service.update(radarrId, serviceAt(NEW));
    server.use(
      http.get(`${NEW}/api/v3/movie`, () =>
        HttpResponse.json([radarrMovie({ id: 1, tmdbId: 102, title: 'Treasured' })])
      )
    );

    const job = await new CatalogRefreshJobFactory({
      db,
      providerSettingsService: service,
      providerFactory: new ProviderFactory(),
    }).create();
    await job.runForMovies();

    const held = await heldByRadarr();
    expect(held.copies.map((c) => c.tmdbId)).toEqual([102]);
    expect(held.records).toEqual(['catalog']);
  });
});
