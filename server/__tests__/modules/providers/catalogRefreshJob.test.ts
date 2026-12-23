import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  MetadataProviderType,
  mediaIdentity,
  mediaItems,
  metadataProviders,
} from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { getChildLogger } from '@server/kernel/logger';
import { CatalogRefreshJob } from '@server/modules/providers/catalogRefreshJob';
import type { JellyfinItem } from '@server/modules/providers/connections/answers/jellyfin';
import type { PlexMediaItem } from '@server/modules/providers/connections/answers/plex';
import type { RadarrMovie } from '@server/modules/providers/connections/answers/radarr';
import type { SonarrSeries } from '@server/modules/providers/connections/answers/sonarr';
import { PlexProvider } from '@server/modules/providers/connections/plexProvider';
import { readProviderLists } from '@server/modules/providers/providerLists';
import { readRefreshRecords } from '@server/modules/providers/providerRefresh';
import type { AddressColumn } from '@server/modules/providers/roles';
import {
  jellyfinItem,
  plexMediaItem,
  radarrMovie,
  sonarrSeries,
} from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { changingAfterReads } from '@tests/helpers/changingDb';
import { emptyCatalogRun } from '@tests/helpers/collaborators';
import { slicePage } from '@tests/mocks/handlers/slicePage';
import { server } from '@tests/mocks/server';
import { eq } from 'drizzle-orm';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const testConfig = appConfig();

const makeMovie = (overrides: Partial<RadarrMovie> = {}): RadarrMovie =>
  radarrMovie({
    id: 1,
    title: 'Test Movie',
    tmdbId: 100,
    imdbId: 'tt0000001',
    qualityProfileId: 1,
    ...overrides,
  });

const makeSeries = (overrides: Partial<SonarrSeries> = {}): SonarrSeries =>
  sonarrSeries({
    id: 10,
    title: 'Test Series',
    status: 'continuing',
    tvdbId: 200,
    tmdbId: 300,
    imdbId: 'tt0000002',
    tvMazeId: 400,
    qualityProfileId: 1,
    languageProfileId: 1,
    seasons: [],
    ...overrides,
  });

describe('CatalogRefreshJob', () => {
  let radarrProviderId: number;
  let radarr4kProviderId: number;
  let sonarrProviderId: number;
  let sonarr4kProviderId: number;
  let plexProviderId: number;
  let jellyfinProviderId: number;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const db = getDb();
    [{ id: radarrProviderId }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.RADARR, name: 'Radarr', url: 'http://radarr' })
      .returning({ id: metadataProviders.id });
    [{ id: radarr4kProviderId }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.RADARR, name: 'Radarr 4k', url: 'http://radarr4k' })
      .returning({ id: metadataProviders.id });
    [{ id: sonarrProviderId }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.SONARR, name: 'Sonarr', url: 'http://sonarr' })
      .returning({ id: metadataProviders.id });
    [{ id: sonarr4kProviderId }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.SONARR, name: 'Sonarr 4k', url: 'http://sonarr4k' })
      .returning({ id: metadataProviders.id });
    [{ id: plexProviderId }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.PLEX, name: 'Plex', url: 'http://plex' })
      .returning({ id: metadataProviders.id });
    [{ id: jellyfinProviderId }] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.JELLYFIN, name: 'Jellyfin', url: 'http://jellyfin' })
      .returning({ id: metadataProviders.id });
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('sets plexRatingKey on media_identity rows where a Plex guid matches by tmdbId', async () => {
    const db = getDb();
    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });

    const plexProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        plexMediaItem({
          ratingKey: 'plex-key-42',
          Guid: [{ id: 'tmdb://100' }],
        }),
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
    });
    await job.runForPlex();

    const rows = await db.select().from(mediaIdentity);
    expect(rows[0].plexRatingKey).toBe('plex-key-42');
  });

  it('clears a Plex link whose item Plex no longer lists, and keeps links when Plex fails', async () => {
    const db = getDb();
    const plexId = plexProviderId;
    await db.insert(mediaIdentity).values([
      { contentType: 'movie', tmdbId: 100 },
      { contentType: 'movie', tmdbId: 101 },
    ]);
    const plex = {
      getAllItems: vi.fn().mockResolvedValue([
        plexMediaItem({
          ratingKey: 'a',
          Guid: [{ id: 'tmdb://100' }],
        }),
        plexMediaItem({
          ratingKey: 'b',
          Guid: [{ id: 'tmdb://101' }],
        }),
      ]),
    };
    const plexSource = { providerId: plexId, name: 'Plex', provider: plex };
    await new CatalogRefreshJob({ ...emptyCatalogRun(), db, plexSource }).runForPlex();

    plex.getAllItems.mockResolvedValue([
      plexMediaItem({
        ratingKey: 'a',
        Guid: [{ id: 'tmdb://100' }],
      }),
    ]);
    await new CatalogRefreshJob({ ...emptyCatalogRun(), db, plexSource }).runForPlex();
    const afterRemoval = await db.select().from(mediaIdentity).orderBy(mediaIdentity.tmdbId);
    expect(afterRemoval.map((r) => r.plexRatingKey)).toEqual(['a', null]);

    plex.getAllItems.mockRejectedValue(new Error('Plex is down'));
    const failing = new CatalogRefreshJob({ ...emptyCatalogRun(), db, plexSource });
    await failing.runForPlex();
    const afterFailure = await db.select().from(mediaIdentity).orderBy(mediaIdentity.tmdbId);
    expect(afterFailure.map((r) => r.plexRatingKey)).toEqual(['a', null]);
    expect(failing.failedProviders()).toEqual(['Plex']);
    const records = await readRefreshRecords(db);
    expect(records).toEqual([
      expect.objectContaining({ providerId: plexId, kind: 'links', error: 'Plex is down' }),
    ]);
  });

  it('treats a malformed successful answer as a failure: keeps the copies and moves on', async () => {
    const db = getDb();
    const radarrA = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 })]) };
    const radarrB = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 2, tmdbId: 200 })]) };
    const sources = [
      { providerId: radarrProviderId, name: 'Radarr', provider: radarrA },
      { providerId: radarr4kProviderId, name: 'Radarr 4k', provider: radarrB },
    ];
    await new CatalogRefreshJob({ ...emptyCatalogRun(), db, movieSources: sources }).runForMovies();

    radarrA.getMovies.mockResolvedValue({ records: [] });
    radarrB.getMovies.mockResolvedValue([makeMovie({ id: 3, tmdbId: 300 })]);
    const job = new CatalogRefreshJob({ ...emptyCatalogRun(), db, movieSources: sources });
    await job.runForMovies();

    expect(job.failedProviders()).toEqual(['Radarr']);
    const copies = await db.select().from(mediaItems).orderBy(mediaItems.externalId);
    expect(copies.map((c) => [c.externalId, c.deleted])).toEqual([
      [1, false],
      [2, true],
      [3, false],
    ]);
    const failed = (await readRefreshRecords(db)).find((r) => r.providerId === radarrProviderId);
    expect(failed?.error).toMatch(/malformed/i);
  });

  it('treats a malformed Plex answer as a failure, keeping its links', async () => {
    const db = getDb();
    await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 100, plexRatingKey: 'a' });
    const plex = { getAllItems: vi.fn().mockResolvedValue({ MediaContainer: {} }) };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      plexSource: { providerId: plexProviderId, name: 'Plex', provider: plex },
    });

    await job.runForPlex();

    expect(job.failedProviders()).toEqual(['Plex']);
    const [title] = await db.select().from(mediaIdentity);
    expect(title.plexRatingKey).toBe('a');
  });

  it('names a provider once when both its catalog and its lists failed', async () => {
    const db = getDb();
    const down = new Error('Radarr is down');
    const provider = {
      getMovies: vi.fn().mockRejectedValue(down),
      getTags: vi.fn().mockRejectedValue(down),
      getProfiles: vi.fn().mockRejectedValue(down),
      getRootFolders: vi.fn().mockRejectedValue(down),
    };
    const source = { providerId: radarrProviderId, name: 'Radarr', provider };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [source],
      listSources: [source],
    });

    await job.runForMovies();
    await job.runForLists();

    expect(job.failedProviders()).toEqual(['Radarr']);
  });

  it("stores a provider's lists, keeping a part whose read failed and failing its lists record", async () => {
    const db = getDb();
    const radarr = {
      getTags: vi.fn().mockResolvedValue([{ id: 1, label: 'keep' }]),
      getProfiles: vi.fn().mockResolvedValue([{ id: 4, name: 'HD' }]),
      getRootFolders: vi.fn().mockResolvedValue([{ id: 2, path: '/movies' }]),
    };
    const listSources = [{ providerId: radarrProviderId, name: 'Radarr', provider: radarr }];
    await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();

    radarr.getTags.mockRejectedValue(new Error('tags timed out'));
    radarr.getProfiles.mockResolvedValue([{ id: 5, name: '4K' }]);
    const job = new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources });
    await job.runForLists();

    expect((await readProviderLists(db)).get(radarrProviderId)).toEqual({
      tags: [{ id: 1, label: 'keep' }],
      qualityProfiles: [{ id: 5, name: '4K' }],
      rootFolders: [{ id: 2, path: '/movies' }],
    });
    expect(job.failedProviders()).toEqual(['Radarr']);
    expect(await readRefreshRecords(db)).toEqual([
      expect.objectContaining({
        providerId: radarrProviderId,
        kind: 'lists',
        error: 'tags timed out',
      }),
    ]);
  });

  describe("collections among a provider's lists", () => {
    const collectionsSource = (getCollections: ReturnType<typeof vi.fn>) => [
      { providerId: jellyfinProviderId, name: 'Jellyfin', provider: { getCollections } },
    ];

    it('stores the collections of a provider that answers no other list', async () => {
      const db = getDb();
      const getCollections = vi.fn().mockResolvedValue([{ id: 'c1', name: 'Marvel' }]);
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        listSources: collectionsSource(getCollections),
      });

      await job.runForLists();

      expect((await readProviderLists(db)).get(jellyfinProviderId)).toEqual({
        collections: [{ id: 'c1', name: 'Marvel' }],
      });
      expect(job.failedProviders()).toEqual([]);
      expect(await readRefreshRecords(db)).toEqual([
        expect.objectContaining({ providerId: jellyfinProviderId, kind: 'lists', failedAt: null }),
      ]);
    });

    it('keeps the collections it held when the next read fails', async () => {
      const db = getDb();
      const getCollections = vi.fn().mockResolvedValue([{ id: 'c1', name: 'Marvel' }]);
      const listSources = collectionsSource(getCollections);
      await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();

      getCollections.mockRejectedValue(new Error('Jellyfin is down'));
      const job = new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources });
      await job.runForLists();

      expect((await readProviderLists(db)).get(jellyfinProviderId)).toEqual({
        collections: [{ id: 'c1', name: 'Marvel' }],
      });
      expect(job.failedProviders()).toEqual(['Jellyfin']);
      expect(await readRefreshRecords(db)).toEqual([
        expect.objectContaining({ kind: 'lists', error: 'Jellyfin is down' }),
      ]);
    });

    it('drops a collection Jellyfin no longer lists', async () => {
      const db = getDb();
      const getCollections = vi
        .fn()
        .mockResolvedValueOnce([
          { id: 'c1', name: 'Marvel' },
          { id: 'c2', name: 'Oscars' },
        ])
        .mockResolvedValueOnce([{ id: 'c2', name: 'Oscars' }]);
      const listSources = collectionsSource(getCollections);
      await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();
      await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();

      expect((await readProviderLists(db)).get(jellyfinProviderId)).toEqual({
        collections: [{ id: 'c2', name: 'Oscars' }],
      });
    });

    it('believes an answer of no collections', async () => {
      const db = getDb();
      const getCollections = vi
        .fn()
        .mockResolvedValueOnce([{ id: 'c1', name: 'Marvel' }])
        .mockResolvedValueOnce([]);
      const listSources = collectionsSource(getCollections);
      await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();
      await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();

      expect((await readProviderLists(db)).get(jellyfinProviderId)).toEqual({ collections: [] });
    });
    it('keeps a list read that throws on its call, and still refreshes the next provider', async () => {
      const db = getDb();
      const jellyfin: {
        getTags: ReturnType<typeof vi.fn>;
        getCollections: () => unknown;
      } = {
        getTags: vi.fn().mockResolvedValue([{ id: 1, label: 'keep' }]),
        getCollections: vi.fn().mockResolvedValue([{ id: 'c1', name: 'Marvel' }]),
      };
      const radarr = { getTags: vi.fn().mockResolvedValue([{ id: 2, label: 'other' }]) };
      const listSources = [
        { providerId: jellyfinProviderId, name: 'Jellyfin', provider: jellyfin },
        { providerId: radarrProviderId, name: 'Radarr', provider: radarr },
      ];
      await new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources }).runForLists();

      jellyfin.getCollections = () => {
        throw new Error('collections broke');
      };
      const job = new CatalogRefreshJob({ ...emptyCatalogRun(), db, listSources });
      await job.runForLists();

      const stored = await readProviderLists(db);
      expect(stored.get(jellyfinProviderId)).toEqual({
        tags: [{ id: 1, label: 'keep' }],
        collections: [{ id: 'c1', name: 'Marvel' }],
      });
      expect(stored.get(radarrProviderId)).toEqual({ tags: [{ id: 2, label: 'other' }] });
      expect(job.failedProviders()).toEqual(['Jellyfin']);
      expect(await readRefreshRecords(db)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            providerId: jellyfinProviderId,
            kind: 'lists',
            error: 'collections broke',
          }),
        ])
      );
    });
  });

  it('runForJellyfin sets jellyfinItemId where a Jellyfin ProviderIds.Tmdb matches, content-type-scoped', async () => {
    const db = getDb();
    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });
    await db.insert(mediaIdentity).values({ contentType: 'series', tmdbId: 100 });

    const jellyfinProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        jellyfinItem({
          Id: 'jf-42',
          Type: 'Movie',
          ProviderIds: { Tmdb: '100' },
        }),
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      jellyfinSource: {
        providerId: jellyfinProviderId,
        name: 'Jellyfin',
        provider: jellyfinProvider,
      },
    });
    await job.runForJellyfin();

    const movies = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.contentType, 'movie'));
    expect(movies[0].jellyfinItemId).toBe('jf-42');
    const shows = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.contentType, 'series'));
    expect(shows[0].jellyfinItemId).toBeNull();
  });

  it('runForJellyfin matches a series by ProviderIds.Tvdb', async () => {
    const db = getDb();
    await db.insert(mediaIdentity).values({ contentType: 'series', tvdbId: 200 });

    const jellyfinProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        jellyfinItem({
          Id: 'jf-show',
          Type: 'Series',
          ProviderIds: { Tvdb: '200' },
        }),
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      jellyfinSource: {
        providerId: jellyfinProviderId,
        name: 'Jellyfin',
        provider: jellyfinProvider,
      },
    });
    await job.runForJellyfin();

    const rows = await db.select().from(mediaIdentity);
    expect(rows[0].jellyfinItemId).toBe('jf-show');
  });

  it('runForJellyfin returns 0 without a Jellyfin provider and counts rows actually changed', async () => {
    const db = getDb();
    expect(await new CatalogRefreshJob({ ...emptyCatalogRun(), db }).runForJellyfin()).toBe(0);

    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });
    const jellyfinProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        jellyfinItem({
          Id: 'jf-hit',
          Type: 'Movie',
          ProviderIds: { Tmdb: '100' },
        }),
        jellyfinItem({
          Id: 'jf-miss',
          Type: 'Movie',
          ProviderIds: { Tmdb: '999' },
        }),
        jellyfinItem({
          Id: 'jf-no-ids',
          Type: 'Movie',
        }),
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      jellyfinSource: {
        providerId: jellyfinProviderId,
        name: 'Jellyfin',
        provider: jellyfinProvider,
      },
    });
    expect(await job.runForJellyfin()).toBe(1);
  });

  it('runForPlex counts rows actually changed, not Plex items processed', async () => {
    const db = getDb();
    await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });

    const plexProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        plexMediaItem({
          ratingKey: 'plex-match',
          Guid: [{ id: 'tmdb://100' }],
        }), // updates 1 row
        plexMediaItem({
          ratingKey: 'plex-miss',
          Guid: [{ id: 'tmdb://999' }],
        }), // matches no row
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
    });

    expect(await job.runForPlex()).toBe(1);
  });

  it('upserts a Radarr movie into media_identity (contentType=movie) and a media_item copy for the instance', async () => {
    const db = getDb();
    const radarrProvider = { getMovies: vi.fn().mockResolvedValue([makeMovie()]) };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarrProvider }],
    });
    await job.runForMovies();

    const identities = await db.select().from(mediaIdentity);
    expect(identities).toHaveLength(1);
    expect(identities[0].contentType).toBe('movie');
    expect(identities[0].tmdbId).toBe(100);
    expect(identities[0].imdbId).toBe('tt0000001');

    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(1);
    expect(items[0].providerId).toBe(radarrProviderId);
    expect(items[0].externalId).toBe(1);
    expect(items[0].mediaIdentityId).toBe(identities[0].id);
  });

  it('resolves movies from every active Radarr instance, never collapsing to one', async () => {
    const db = getDb();
    const radarrA = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 })]) };
    const radarrB = {
      getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 200 })]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrA },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    });
    await job.runForMovies();

    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(2);
    expect(items.map((i) => i.providerId).sort()).toEqual(
      [radarrProviderId, radarr4kProviderId].sort()
    );
    // Different tmdbIds → different groups, even though both instances used external id 1.
    const identities = await db.select().from(mediaIdentity);
    expect(identities).toHaveLength(2);
  });

  it('shares one group across two instances that report the same tmdbId', async () => {
    const db = getDb();
    const radarrA = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 603 })]) };
    const radarrB = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 55, tmdbId: 603 })]) };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrA },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    });
    await job.runForMovies();

    const identities = await db.select().from(mediaIdentity);
    expect(identities).toHaveLength(1);
    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(2);
    expect(items.every((i) => i.mediaIdentityId === identities[0].id)).toBe(true);
  });

  it('keeps a copy that left its source, marked deleted, with its group', async () => {
    const db = getDb();
    const radarr = {
      getMovies: vi
        .fn()
        .mockResolvedValue([
          makeMovie({ id: 1, tmdbId: 100, title: 'Heat' }),
          makeMovie({ id: 2, tmdbId: 200, title: 'Ronin' }),
        ]),
    };
    await new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarr }],
    }).runForMovies();

    radarr.getMovies.mockResolvedValue([makeMovie({ id: 2, tmdbId: 200, title: 'Ronin' })]);
    await new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarr }],
    }).runForMovies();

    const items = await db.select().from(mediaItems);
    expect(items.map((i) => [i.externalId, i.deleted])).toEqual([
      [1, true],
      [2, false],
    ]);
    const groups = await db.select().from(mediaIdentity);
    expect(groups.map((g) => g.title)).toContain('Heat');
  });

  it("believes a source's successful empty answer, marking its copies removed", async () => {
    const db = getDb();
    const radarr = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 })]) };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarr }],
    });
    await job.runForMovies();

    radarr.getMovies.mockResolvedValue([]);
    await job.runForMovies();

    const items = await db.select().from(mediaItems);
    expect(items.map((i) => i.deleted)).toEqual([true]);
    expect(job.failedProviders()).toEqual([]);
  });

  it('lets requests run while it works through a library', async () => {
    const db = getDb();
    const radarr = {
      getMovies: vi
        .fn()
        .mockResolvedValue(
          Array.from({ length: 20 }, (_, i) => makeMovie({ id: i + 1, tmdbId: 1000 + i }))
        ),
    };
    let turns = 0;
    let done = false;
    const countTurns = () => {
      turns += 1;
      if (!done) setImmediate(countTurns);
    };
    setImmediate(countTurns);

    await new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarr }],
    }).runForMovies();
    done = true;

    expect(turns).toBeGreaterThanOrEqual(20);
  });

  it('clears the deleted mark when the source lists the item again', async () => {
    const db = getDb();
    const radarr = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 })]) };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarr }],
    });
    await job.runForMovies();
    radarr.getMovies.mockResolvedValueOnce([makeMovie({ id: 2, tmdbId: 200 })]);
    await job.runForMovies();

    await job.runForMovies();

    const items = await db.select().from(mediaItems);
    expect(items.find((i) => i.externalId === 1)?.deleted).toBe(false);
  });

  it('marks a media_item row no longer reported by its instance deleted without touching other instances', async () => {
    const db = getDb();
    const radarrA = {
      getMovies: vi
        .fn()
        .mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 }), makeMovie({ id: 3, tmdbId: 300 })]),
    };
    const radarrB = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 2, tmdbId: 200 })]) };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrA },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    });
    await job.runForMovies();

    // Movie 1 is removed from instance A's library; instance B is untouched.
    const radarrANowEmpty = {
      getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 3, tmdbId: 300 })]),
    };
    const job2 = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrANowEmpty },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    });
    await job2.runForMovies();

    const items = await db.select().from(mediaItems);
    expect(items.map((i) => [i.providerId, i.externalId, i.deleted])).toEqual([
      [radarrProviderId, 1, true],
      [radarrProviderId, 3, false],
      [radarr4kProviderId, 2, false],
    ]);
  });

  it('sweeps a group left with no media_item rows once its provider is deleted', async () => {
    const db = getDb();
    const radarrA = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 })]) };
    const radarrB = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 2, tmdbId: 200 })]) };
    await new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrA },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    }).runForMovies();
    expect(await db.select().from(mediaIdentity)).toHaveLength(2);

    await db.delete(metadataProviders).where(eq(metadataProviders.id, radarrProviderId));
    await new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarr4kProviderId, name: 'Instance', provider: radarrB }],
    }).runForMovies();

    const groups = await db.select().from(mediaIdentity);
    expect(groups.map((g) => g.tmdbId)).toEqual([200]);
  });

  it('does not sweep a group still held by another instance after one instance prunes its copy', async () => {
    const db = getDb();
    const radarrA = {
      getMovies: vi
        .fn()
        .mockResolvedValue([makeMovie({ id: 1, tmdbId: 603 }), makeMovie({ id: 3, tmdbId: 300 })]),
    };
    const radarrB = { getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 1, tmdbId: 603 })]) };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrA },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    });
    await job.runForMovies();

    const radarrAEmpty = {
      getMovies: vi.fn().mockResolvedValue([makeMovie({ id: 3, tmdbId: 300 })]),
    };
    const job2 = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [
        { providerId: radarrProviderId, name: 'Instance', provider: radarrAEmpty },
        { providerId: radarr4kProviderId, name: 'Instance', provider: radarrB },
      ],
    });
    await job2.runForMovies();

    expect(await db.select().from(mediaIdentity)).toHaveLength(2);
    const items = await db.select().from(mediaItems);
    expect(items.map((i) => [i.providerId, i.deleted])).toEqual([
      [radarrProviderId, true],
      [radarrProviderId, false],
      [radarr4kProviderId, false],
    ]);
  });

  it('moves series once joined on a TVDB id of 0 into their own groups, once that group no longer holds the id', async () => {
    const db = getDb();
    // A group as migration 0036 leaves it: its zero id and borrowed ids cleared, both copies still in it.
    const [{ id: joined }] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'series', title: 'Unlisted A', year: 2020 })
      .returning({ id: mediaIdentity.id });
    for (const externalId of [1, 2]) {
      await db
        .insert(mediaItems)
        .values({ providerId: sonarrProviderId, externalId, mediaIdentityId: joined });
    }
    const unlisted = (id: number, title: string, year: number) =>
      makeSeries({
        id,
        title,
        year,
        tvdbId: 0,
        tmdbId: undefined,
        imdbId: undefined,
        tvMazeId: undefined,
      });
    const sonarrProvider = {
      getSeries: vi
        .fn()
        .mockResolvedValue([unlisted(1, 'Unlisted A', 2020), unlisted(2, 'Unlisted B', 2021)]),
    };

    await new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrProvider }],
    }).runForSeries();

    const identities = await db.select().from(mediaIdentity);
    expect(identities.map((i) => i.title).sort()).toEqual(['Unlisted A', 'Unlisted B']);
    const items = await db.select().from(mediaItems);
    expect(new Set(items.map((i) => i.mediaIdentityId)).size).toBe(2);
  });

  it('upserts a Sonarr series into media_identity (contentType=series) and a media_item copy for the instance', async () => {
    const db = getDb();
    const sonarrProvider = { getSeries: vi.fn().mockResolvedValue([makeSeries()]) };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrProvider }],
    });
    await job.runForSeries();

    const identities = await db.select().from(mediaIdentity);
    expect(identities).toHaveLength(1);
    expect(identities[0].contentType).toBe('series');
    expect(identities[0].tvdbId).toBe(200);
    expect(identities[0].tmdbId).toBe(300);
    expect(identities[0].imdbId).toBe('tt0000002');
    expect(identities[0].tvMazeId).toBe(400);

    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(1);
    expect(items[0].providerId).toBe(sonarrProviderId);
    expect(items[0].externalId).toBe(10);
  });

  it('resolves series from every active Sonarr instance, never collapsing to one', async () => {
    const db = getDb();
    const sonarrA = {
      getSeries: vi.fn().mockResolvedValue([makeSeries({ id: 10, tvdbId: 200 })]),
    };
    const sonarrB = {
      getSeries: vi.fn().mockResolvedValue([makeSeries({ id: 10, tvdbId: 201 })]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [
        { providerId: sonarrProviderId, name: 'Instance', provider: sonarrA },
        { providerId: sonarr4kProviderId, name: 'Instance', provider: sonarrB },
      ],
    });
    await job.runForSeries();

    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(2);
    const identities = await db.select().from(mediaIdentity);
    expect(identities).toHaveLength(2);
  });

  it('marks a media_item row no longer reported by its Sonarr instance deleted', async () => {
    const db = getDb();
    const sonarrA = {
      getSeries: vi
        .fn()
        .mockResolvedValue([
          makeSeries({ id: 10, tvdbId: 200 }),
          makeSeries({ id: 11, tvdbId: 201 }),
        ]),
    };
    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrA }],
    });
    await job.runForSeries();
    expect(await db.select().from(mediaItems)).toHaveLength(2);

    const sonarrAEmpty = {
      getSeries: vi.fn().mockResolvedValue([makeSeries({ id: 11, tvdbId: 201 })]),
    };
    const job2 = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrAEmpty }],
    });
    await job2.runForSeries();

    const items = await db.select().from(mediaItems);
    expect(items.map((i) => i.deleted)).toEqual([true, false]);
    expect(await db.select().from(mediaIdentity)).toHaveLength(2);
  });

  it("stamps a series identity from a Plex item of type 'show'", async () => {
    const db = getDb();
    const [seriesGroup] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'series', tvdbId: 81189 })
      .returning();

    const plexProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        plexMediaItem({
          ratingKey: 'plex-series',
          type: 'show' as const,
          Guid: [{ id: 'tvdb://81189' }],
        }),
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
    });
    await job.runForPlex();

    const [row] = await db.select().from(mediaIdentity).where(eq(mediaIdentity.id, seriesGroup.id));
    expect(row.plexRatingKey).toBe('plex-series');
  });

  it('scopes the Plex stamp by content type — a movie tmdbId match never stamps a show group with the same numeric id', async () => {
    const db = getDb();
    const [movieGroup] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 603 })
      .returning();
    const [showGroup] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'series', tmdbId: 603 })
      .returning();

    const plexProvider = {
      getAllItems: vi.fn().mockResolvedValue([
        plexMediaItem({
          ratingKey: 'plex-movie',
          type: 'movie' as const,
          Guid: [{ id: 'tmdb://603' }],
        }),
      ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
    });
    await job.runForPlex();

    const [movieRow] = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.id, movieGroup.id));
    const [showRow] = await db
      .select()
      .from(mediaIdentity)
      .where(eq(mediaIdentity.id, showGroup.id));
    expect(movieRow.plexRatingKey).toBe('plex-movie');
    expect(showRow.plexRatingKey).toBeNull();
  });

  it('waits 500ms between consecutive TVMaze lookups', async () => {
    const db = getDb();
    const sonarrProvider = {
      getSeries: vi.fn().mockResolvedValue([
        makeSeries({ id: 10, tvdbId: 200, tvMazeId: undefined }),
        makeSeries({ id: 11, tvdbId: 201, tvMazeId: undefined }),
        makeSeries({ id: 12, tvdbId: 202, tvMazeId: 500 }), // already has tvMazeId — no delay
      ]),
    };
    const tvMazeLookup = { lookupByTvdbId: vi.fn().mockResolvedValue({ id: 999 }) };
    const delay = vi.fn().mockResolvedValue(undefined);

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrProvider }],
      tvMazeLookup,
      delay,
    });
    await job.runForSeries();

    // delay called once: between first and second lookup (not before first, not for the series with tvMazeId)
    expect(delay).toHaveBeenCalledTimes(1);
    expect(delay).toHaveBeenCalledWith(500);
  });

  it('fetches tvMazeId via TVMaze lookup when series has no tvMazeId', async () => {
    const db = getDb();
    const sonarrProvider = {
      getSeries: vi.fn().mockResolvedValue([makeSeries({ tvMazeId: undefined })]),
    };
    const tvMazeLookup = {
      lookupByTvdbId: vi.fn().mockResolvedValue({ id: 999 }),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrProvider }],
      tvMazeLookup,
    });
    await job.runForSeries();

    const rows = await db.select().from(mediaIdentity);
    expect(rows).toHaveLength(1);
    expect(rows[0].tvMazeId).toBe(999);
  });

  it('runForMovies returns the total number of movies upserted across instances', async () => {
    const db = getDb();
    const radarrProvider = {
      getMovies: vi
        .fn()
        .mockResolvedValue([makeMovie({ id: 1, tmdbId: 100 }), makeMovie({ id: 2, tmdbId: 200 })]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarrProvider }],
    });

    expect(await job.runForMovies()).toBe(2);
  });

  it('runForMovies returns 0 when no Radarr instance is configured', async () => {
    const db = getDb();
    const job = new CatalogRefreshJob({ ...emptyCatalogRun(), db });

    expect(await job.runForMovies()).toBe(0);
  });

  it('runForSeries returns the total number of series upserted across instances', async () => {
    const db = getDb();
    const sonarrProvider = {
      getSeries: vi
        .fn()
        .mockResolvedValue([
          makeSeries({ id: 10, tvdbId: 200 }),
          makeSeries({ id: 11, tvdbId: 201 }),
        ]),
    };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      seriesSources: [{ providerId: sonarrProviderId, name: 'Instance', provider: sonarrProvider }],
    });

    expect(await job.runForSeries()).toBe(2);
  });

  it('runForSeries returns 0 when no Sonarr instance is configured', async () => {
    const db = getDb();
    const job = new CatalogRefreshJob({ ...emptyCatalogRun(), db });

    expect(await job.runForSeries()).toBe(0);
  });

  it('is idempotent — re-running with same movies does not duplicate rows', async () => {
    const db = getDb();
    const radarrProvider = { getMovies: vi.fn().mockResolvedValue([makeMovie()]) };

    const job = new CatalogRefreshJob({
      ...emptyCatalogRun(),
      db,
      movieSources: [{ providerId: radarrProviderId, name: 'Instance', provider: radarrProvider }],
    });
    await job.runForMovies();
    await job.runForMovies();

    const identities = await db.select().from(mediaIdentity);
    expect(identities).toHaveLength(1);
    const items = await db.select().from(mediaItems);
    expect(items).toHaveLength(1);
  });

  describe('which title a media server item links to', () => {
    it('links a Jellyfin series by TVDB id when Sonarr gave no TMDB id', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'series', tvdbId: 501, tmdbId: null });
      const jellyfinProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          jellyfinItem({
            Id: 'item-1',
            Type: 'Series',
            ProviderIds: { Tmdb: '777', Tvdb: '501' },
          }),
        ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        jellyfinSource: {
          providerId: jellyfinProviderId,
          name: 'Jellyfin',
          provider: jellyfinProvider,
        },
      }).runForJellyfin();

      const [series] = await db.select().from(mediaIdentity);
      expect(changed).toBe(1);
      expect(series.jellyfinItemId).toBe('item-1');
    });

    it('links a Jellyfin series by TVDB id when Sonarr gave another TMDB id', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'series', tvdbId: 501, tmdbId: 300 });
      const jellyfinProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          jellyfinItem({
            Id: 'item-1',
            Type: 'Series',
            ProviderIds: { Tmdb: '777', Tvdb: '501' },
          }),
        ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        jellyfinSource: {
          providerId: jellyfinProviderId,
          name: 'Jellyfin',
          provider: jellyfinProvider,
        },
      }).runForJellyfin();

      const [series] = await db.select().from(mediaIdentity);
      expect(changed).toBe(1);
      expect(series.jellyfinItemId).toBe('item-1');
    });

    it('never links a Jellyfin film to a series holding the same TVDB number', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'series', tvdbId: 501 });
      const jellyfinProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          jellyfinItem({
            Id: 'film-1',
            Type: 'Movie',
            ProviderIds: { Tmdb: '999', Tvdb: '501' },
          }),
        ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        jellyfinSource: {
          providerId: jellyfinProviderId,
          name: 'Jellyfin',
          provider: jellyfinProvider,
        },
      }).runForJellyfin();

      const [series] = await db.select().from(mediaIdentity);
      expect(changed).toBe(0);
      expect(series.jellyfinItemId).toBeNull();
    });

    describe.each(['Jellyfin', 'Plex'] as const)('on %s', (server) => {
      /** Runs one refresh of a server that lists one series item, named by the given TMDB and TVDB ids. */
      const refresh = (ids: { tmdb: number; tvdb: number }): Promise<number> => {
        const db = getDb();
        if (server === 'Jellyfin') {
          return new CatalogRefreshJob({
            ...emptyCatalogRun(),
            db,
            jellyfinSource: {
              providerId: jellyfinProviderId,
              name: 'Jellyfin',
              provider: {
                getAllItems: vi.fn().mockResolvedValue([
                  jellyfinItem({
                    Id: 'item-1',
                    Type: 'Series',
                    ProviderIds: { Tmdb: String(ids.tmdb), Tvdb: String(ids.tvdb) },
                  }),
                ]),
              },
            },
          }).runForJellyfin();
        }
        return new CatalogRefreshJob({
          ...emptyCatalogRun(),
          db,
          plexSource: {
            providerId: plexProviderId,
            name: 'Plex',
            provider: {
              getAllItems: vi.fn().mockResolvedValue([
                plexMediaItem({
                  ratingKey: 'item-1',
                  type: 'show',
                  Guid: [{ id: `tmdb://${ids.tmdb}` }, { id: `tvdb://${ids.tvdb}` }],
                }),
              ]),
            },
          },
        }).runForPlex();
      };

      /** The media server's link on each title, keyed by title name. */
      const linksByTitle = async (): Promise<Record<string, string | null>> => {
        const rows = await getDb().select().from(mediaIdentity);
        return Object.fromEntries(
          rows.map((row) => [
            row.title ?? '',
            server === 'Jellyfin' ? row.jellyfinItemId : row.plexRatingKey,
          ])
        );
      };

      it('links only the series its TVDB id names when its TMDB id names another, on every refresh', async () => {
        await getDb()
          .insert(mediaIdentity)
          .values([
            { contentType: 'series', title: 'Named by TMDB', tmdbId: 777, tvdbId: 502 },
            { contentType: 'series', title: 'Named by TVDB', tvdbId: 501 },
          ]);

        expect(await refresh({ tmdb: 777, tvdb: 501 })).toBe(1);
        expect(await linksByTitle()).toEqual({ 'Named by TMDB': null, 'Named by TVDB': 'item-1' });

        expect(await refresh({ tmdb: 777, tvdb: 501 })).toBe(0);
        expect(await linksByTitle()).toEqual({ 'Named by TMDB': null, 'Named by TVDB': 'item-1' });
      });

      it('links a series by TMDB id when its TVDB id names no title', async () => {
        const db = getDb();
        await db.insert(mediaIdentity).values({ contentType: 'series', tmdbId: 777, tvdbId: 501 });

        expect(await refresh({ tmdb: 777, tvdb: 999 })).toBe(1);
        const [series] = await db.select().from(mediaIdentity);
        expect(server === 'Jellyfin' ? series.jellyfinItemId : series.plexRatingKey).toBe('item-1');
      });
    });

    it('links a Plex series by its second TVDB id when the first names no title', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'series', tvdbId: 501 });
      const plexProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          plexMediaItem({
            ratingKey: 'item-1',
            type: 'show',
            Guid: [{ id: 'tvdb://999' }, { id: 'tvdb://501' }],
          }),
        ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const [series] = await db.select().from(mediaIdentity);
      expect(changed).toBe(1);
      expect(series.plexRatingKey).toBe('item-1');
    });

    it('links a Plex film by its second TMDB id when the first names no title', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 584 });
      const plexProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          plexMediaItem({
            ratingKey: 'item-1',
            type: 'movie',
            Guid: [{ id: 'tmdb://999' }, { id: 'tmdb://584' }],
          }),
        ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const [movie] = await db.select().from(mediaIdentity);
      expect(changed).toBe(1);
      expect(movie.plexRatingKey).toBe('item-1');
    });

    it('tries every TVDB id of a Plex series before any TMDB id', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values([
        { contentType: 'series', title: 'Named by TMDB', tmdbId: 777, tvdbId: 502 },
        { contentType: 'series', title: 'Named by TVDB', tvdbId: 501 },
      ]);
      const plexProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          plexMediaItem({
            ratingKey: 'item-1',
            type: 'show',
            Guid: [{ id: 'tmdb://777' }, { id: 'tvdb://999' }, { id: 'tvdb://501' }],
          }),
        ]),
      };
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      });

      expect(await job.runForPlex()).toBe(1);
      const linksAfterFirst = await db.select().from(mediaIdentity);
      expect(
        Object.fromEntries(linksAfterFirst.map((row) => [row.title, row.plexRatingKey]))
      ).toEqual({ 'Named by TMDB': null, 'Named by TVDB': 'item-1' });

      expect(await job.runForPlex()).toBe(0);
      const linksAfterSecond = await db.select().from(mediaIdentity);
      expect(
        Object.fromEntries(linksAfterSecond.map((row) => [row.title, row.plexRatingKey]))
      ).toEqual({ 'Named by TMDB': null, 'Named by TVDB': 'item-1' });
    });
  });

  describe("against a real Plex server's responses", () => {
    const PLEX_URL = 'http://plex.fixture:32400';
    const fixture = (name: string) =>
      JSON.parse(
        readFileSync(path.join(__dirname, '../../../../tests/fixtures/plex', name), 'utf-8')
      );

    /**
     * Serves the captured responses as the server sent them, Guid only when asked for. Each
     * capture holds the first items of a larger section, so a section is served as a list of
     * just those items, paged as Plex pages it.
     */
    function serveCapturedPlex(): void {
      const sections = fixture('library-sections.json');
      server.use(
        http.get(`${PLEX_URL}/library/sections`, () => HttpResponse.json(sections)),
        http.get(`${PLEX_URL}/library/sections/:key/all`, ({ params, request }) => {
          const section = sections.MediaContainer.Directory.find(
            (d: { key: string }) => d.key === params.key
          );
          const withGuids = new URL(request.url).searchParams.get('includeGuids') === '1';
          const captured = fixture(
            `section-${section.type}-all${withGuids ? '-includeGuids' : ''}.json`
          );
          const items = captured.MediaContainer.Metadata;
          const start = Number(request.headers.get('X-Plex-Container-Start') ?? 0);
          const size = Number(request.headers.get('X-Plex-Container-Size') ?? items.length);
          return HttpResponse.json({
            MediaContainer: {
              ...captured.MediaContainer,
              totalSize: items.length,
              Metadata: slicePage(items, start, size),
            },
          });
        })
      );
    }

    it('links a Radarr movie to its Plex item by TMDB id, and a Sonarr series by TVDB id', async () => {
      serveCapturedPlex();
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 584 }); // 2 Fast 2 Furious
      await db.insert(mediaIdentity).values({ contentType: 'series', tvdbId: 396390 }); // 1883
      const plexProvider = new PlexProvider(
        { name: 'Plex', url: PLEX_URL, apiKey: 'token', settings: {} },
        getChildLogger('test')
      );

      await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const movie = await db
        .select()
        .from(mediaIdentity)
        .where(eq(mediaIdentity.contentType, 'movie'));
      const series = await db
        .select()
        .from(mediaIdentity)
        .where(eq(mediaIdentity.contentType, 'series'));
      expect(movie[0].plexRatingKey).toBe('408');
      expect(series[0].plexRatingKey).toBe('45669');
    });

    it('leaves a title already linked to the same Plex item untouched', async () => {
      serveCapturedPlex();
      const db = getDb();
      await db.insert(mediaIdentity).values({
        contentType: 'movie',
        tmdbId: 584,
        plexRatingKey: '408',
      });
      const plexProvider = new PlexProvider(
        { name: 'Plex', url: PLEX_URL, apiKey: 'token', settings: {} },
        getChildLogger('test')
      );

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const [movie] = await db.select().from(mediaIdentity);
      expect(movie.plexRatingKey).toBe('408');
      expect(changed).toBe(0);
    });
  });

  describe('which title a Plex link stays on', () => {
    it('links one Plex item to both series that share its TMDB id', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values([
        { contentType: 'series', title: 'A', tvdbId: 201, tmdbId: 300 },
        { contentType: 'series', title: 'B', tvdbId: 202, tmdbId: 300 },
      ]);
      const plexProvider = {
        getAllItems: vi
          .fn()
          .mockResolvedValue([
            plexMediaItem({ ratingKey: 'rk-1', type: 'show', Guid: [{ id: 'tmdb://300' }] }),
          ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const rows = await db.select().from(mediaIdentity).orderBy(mediaIdentity.title);
      expect(rows.map((r) => r.plexRatingKey)).toEqual(['rk-1', 'rk-1']);
      expect(changed).toBe(2);
    });

    it('links a title to the last Plex item that names it', async () => {
      const db = getDb();
      await db
        .insert(mediaIdentity)
        .values({ contentType: 'movie', title: 'Unwanted', tmdbId: 101 });
      const plexProvider = {
        getAllItems: vi
          .fn()
          .mockResolvedValue([
            plexMediaItem({ ratingKey: 'rk-1', Guid: [{ id: 'tmdb://101' }] }),
            plexMediaItem({ ratingKey: 'rk-2', Guid: [{ id: 'tmdb://101' }] }),
          ]),
      };

      await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const [unwanted] = await db.select().from(mediaIdentity);
      expect(unwanted.plexRatingKey).toBe('rk-2');
    });

    it('keeps a series linked by TMDB id while the item TVDB id names no title', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({
        contentType: 'series',
        title: 'A',
        tvdbId: 201,
        tmdbId: 300,
        plexRatingKey: 'rk-1',
      });
      const plexProvider = {
        getAllItems: vi.fn().mockResolvedValue([
          plexMediaItem({
            ratingKey: 'rk-1',
            type: 'show',
            Guid: [{ id: 'tmdb://300' }, { id: 'tvdb://999' }],
          }),
        ]),
      };

      const changed = await new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        plexSource: { providerId: plexProviderId, name: 'Plex', provider: plexProvider },
      }).runForPlex();

      const [series] = await db.select().from(mediaIdentity);
      expect(series.plexRatingKey).toBe('rk-1');
      expect(changed).toBe(0);
    });
  });

  describe('a server answer decides every title link', () => {
    /** Inserts films Unwanted (TMDB 101) and Treasured (TMDB 102), holding the given links. */
    async function holdTitles(
      column: AddressColumn,
      links: { Unwanted: string | null; Treasured: string | null }
    ) {
      await getDb()
        .insert(mediaIdentity)
        .values([
          {
            contentType: 'movie',
            title: 'Unwanted',
            tmdbId: 101,
            ...linkOf(column, links.Unwanted),
          },
          {
            contentType: 'movie',
            title: 'Treasured',
            tmdbId: 102,
            ...linkOf(column, links.Treasured),
          },
        ]);
    }

    /** Every title's link in `column`, by title name. */
    async function linksIn(column: AddressColumn): Promise<Record<string, string | null>> {
      const rows = await getDb()
        .select({
          title: mediaIdentity.title,
          plexRatingKey: mediaIdentity.plexRatingKey,
          jellyfinItemId: mediaIdentity.jellyfinItemId,
        })
        .from(mediaIdentity);
      return Object.fromEntries(
        rows.map((row) => [
          row.title ?? '',
          column === 'plexRatingKey' ? row.plexRatingKey : row.jellyfinItemId,
        ])
      );
    }

    /** Runs one Plex refresh in which the server lists exactly `items`. */
    function refreshPlex(items: PlexMediaItem[]): Promise<number> {
      return new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db: getDb(),
        plexSource: {
          providerId: plexProviderId,
          name: 'Plex',
          provider: { getAllItems: vi.fn().mockResolvedValue(items) },
        },
      }).runForPlex();
    }

    /** Each Plex item of the cases: its rating key and the TMDB ids it lists. */
    const plexItem = (ratingKey: string, tmdb: number[]) =>
      plexMediaItem({ ratingKey, Guid: tmdb.map((id) => ({ id: `tmdb://${id}` })) });

    it.each([
      {
        case: 'match corrected',
        before: ['10', null],
        items: [plexItem('10', [102])],
        after: [null, '10'],
        changed: 1,
      },
      {
        case: 'server replaced',
        before: ['10', '20'],
        items: [plexItem('10', [102])],
        after: [null, '10'],
        changed: 1,
      },
      {
        case: 'match removed',
        before: ['10', '20'],
        items: [plexItem('10', []), plexItem('20', [102])],
        after: [null, '20'],
        changed: 0,
      },
      {
        case: 'now a film Warden does not hold',
        before: ['10', '20'],
        items: [plexItem('10', [999]), plexItem('20', [102])],
        after: [null, '20'],
        changed: 0,
      },
      {
        case: 'two items swapped',
        before: ['10', '20'],
        items: [plexItem('10', [102]), plexItem('20', [101])],
        after: ['20', '10'],
        changed: 2,
      },
      {
        case: 'nothing listed',
        before: ['10', '20'],
        items: [],
        after: [null, null],
        changed: 0,
      },
    ])('gives a Plex item only to the title it now names: $case', async (c) => {
      await holdTitles('plexRatingKey', { Unwanted: c.before[0], Treasured: c.before[1] });

      const changed = await refreshPlex(c.items);

      expect(await linksIn('plexRatingKey')).toEqual({
        Unwanted: c.after[0],
        Treasured: c.after[1],
      });
      expect(changed).toBe(c.changed);
    });

    it("clears a Plex link the item's other id once gave to the wrong series", async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values([
        {
          contentType: 'series',
          title: 'Unwanted',
          tvdbId: 502,
          tmdbId: 777,
          plexRatingKey: '9',
        },
        { contentType: 'series', title: 'Kept', tvdbId: 501, plexRatingKey: '9' },
      ]);
      const item = plexMediaItem({
        ratingKey: '9',
        type: 'show',
        Guid: [{ id: 'tmdb://777' }, { id: 'tvdb://501' }],
      });

      expect(await refreshPlex([item])).toBe(0);
      expect(await linksIn('plexRatingKey')).toEqual({ Unwanted: null, Kept: '9' });
      expect(await refreshPlex([item])).toBe(0);
    });

    it('leaves Jellyfin links alone when Plex is refreshed', async () => {
      await getDb().insert(mediaIdentity).values({
        contentType: 'movie',
        title: 'Unwanted',
        tmdbId: 101,
        plexRatingKey: '10',
        jellyfinItemId: 'jf-10',
      });

      await refreshPlex([plexItem('10', [102])]);

      expect(await linksIn('jellyfinItemId')).toEqual({ Unwanted: 'jf-10' });
    });

    /** Runs one Jellyfin refresh in which the server lists exactly `items`. */
    function refreshJellyfin(items: JellyfinItem[]): Promise<number> {
      return new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db: getDb(),
        jellyfinSource: {
          providerId: jellyfinProviderId,
          name: 'Jellyfin',
          provider: { getAllItems: vi.fn().mockResolvedValue(items) },
        },
      }).runForJellyfin();
    }

    /** A Jellyfin film listed as `Id`, naming the TMDB id `tmdb`, or none when null. */
    const jellyfinListing = (Id: string, tmdb: string | null) =>
      jellyfinItem({ Id, Type: 'Movie', ProviderIds: tmdb === null ? {} : { Tmdb: tmdb } });

    it.each([
      {
        case: 'match corrected',
        before: ['jf-10', null],
        items: [jellyfinListing('jf-10', '102')],
        after: [null, 'jf-10'],
        changed: 1,
      },
      {
        case: 'server replaced',
        before: ['jf-10', 'jf-20'],
        items: [jellyfinListing('jf-10', '102')],
        after: [null, 'jf-10'],
        changed: 1,
      },
      {
        case: 'match removed',
        before: ['jf-10', 'jf-20'],
        items: [jellyfinListing('jf-10', null), jellyfinListing('jf-20', '102')],
        after: [null, 'jf-20'],
        changed: 0,
      },
      {
        case: 'now a film Warden does not hold',
        before: ['jf-10', 'jf-20'],
        items: [jellyfinListing('jf-10', '999'), jellyfinListing('jf-20', '102')],
        after: [null, 'jf-20'],
        changed: 0,
      },
      {
        case: 'two items swapped',
        before: ['jf-10', 'jf-20'],
        items: [jellyfinListing('jf-10', '102'), jellyfinListing('jf-20', '101')],
        after: ['jf-20', 'jf-10'],
        changed: 2,
      },
      {
        case: 'nothing listed',
        before: ['jf-10', 'jf-20'],
        items: [],
        after: [null, null],
        changed: 0,
      },
    ])('gives a Jellyfin item only to the title it now names: $case', async (c) => {
      await holdTitles('jellyfinItemId', { Unwanted: c.before[0], Treasured: c.before[1] });

      const changed = await refreshJellyfin(c.items);

      expect(await linksIn('jellyfinItemId')).toEqual({
        Unwanted: c.after[0],
        Treasured: c.after[1],
      });
      expect(changed).toBe(c.changed);
    });

    it("clears a Jellyfin link the item's TMDB id once gave to the wrong series", async () => {
      await getDb()
        .insert(mediaIdentity)
        .values([
          {
            contentType: 'series',
            title: 'Unwanted',
            tvdbId: 502,
            tmdbId: 777,
            jellyfinItemId: 'jf-9',
          },
          { contentType: 'series', title: 'Kept', tvdbId: 501 },
        ]);
      const item = jellyfinItem({
        Id: 'jf-9',
        Type: 'Series',
        ProviderIds: { Tmdb: '777', Tvdb: '501' },
      });

      expect(await refreshJellyfin([item])).toBe(1);
      expect(await linksIn('jellyfinItemId')).toEqual({ Unwanted: null, Kept: 'jf-9' });
      expect(await refreshJellyfin([item])).toBe(0);
    });

    it('leaves Plex links alone when Jellyfin is refreshed', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values([
        {
          contentType: 'movie',
          title: 'Unwanted',
          tmdbId: 101,
          plexRatingKey: '10',
          jellyfinItemId: 'jf-10',
        },
        { contentType: 'movie', title: 'Treasured', tmdbId: 102 },
      ]);

      await refreshJellyfin([jellyfinListing('jf-10', '102')]);

      expect(await linksIn('plexRatingKey')).toEqual({ Unwanted: '10', Treasured: null });
    });

    it('keeps every Jellyfin link when Jellyfin fails', async () => {
      await holdTitles('jellyfinItemId', { Unwanted: 'jf-10', Treasured: 'jf-20' });
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db: getDb(),
        jellyfinSource: {
          providerId: jellyfinProviderId,
          name: 'Jellyfin',
          provider: { getAllItems: vi.fn().mockRejectedValue(new Error('Jellyfin is down')) },
        },
      });

      await job.runForJellyfin();

      expect(await linksIn('jellyfinItemId')).toEqual({ Unwanted: 'jf-10', Treasured: 'jf-20' });
      expect(job.failedProviders()).toEqual(['Jellyfin']);
    });

    it.each([
      { case: 'link the new title', refused: 'NEW.tmdbId = 102' },
      { case: 'clear the old title', refused: 'NEW.plexRatingKey IS NULL' },
    ])('changes no link when the database refuses to $case', async (c) => {
      await holdTitles('plexRatingKey', { Unwanted: '10', Treasured: null });
      await getDb().$client.execute(
        `CREATE TRIGGER refuse BEFORE UPDATE OF plexRatingKey ON media_identity WHEN ${c.refused} BEGIN SELECT RAISE(ABORT, 'refused'); END`
      );

      await expect(refreshPlex([plexItem('10', [102])])).rejects.toThrow();

      expect(await linksIn('plexRatingKey')).toEqual({ Unwanted: '10', Treasured: null });
      expect(await readRefreshRecords(getDb())).toEqual([]);
    });
  });

  describe('a server that changed while it was read', () => {
    /** The provider whose server changes while its answer is read, once a fake names it. */
    let changed: number | undefined;
    const isSameServer = (providerId: number) => providerId !== changed;

    beforeEach(() => {
      changed = undefined;
    });

    it('stores and records nothing from Radarr that changed while it was read', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        movieSources: [
          {
            providerId: radarrProviderId,
            name: 'Radarr',
            provider: {
              getMovies: async () => {
                changed = radarrProviderId;
                return [makeMovie({ id: 1, tmdbId: 100 })];
              },
            },
          },
        ],
      });

      await job.runForMovies();

      expect(await db.select().from(mediaItems)).toEqual([]);
      expect(await readRefreshRecords(db)).toEqual([]);
      expect(job.failedProviders()).toEqual([]);
    });

    it('stores and records nothing from Sonarr that changed while it was read', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        seriesSources: [
          {
            providerId: sonarrProviderId,
            name: 'Sonarr',
            provider: {
              getSeries: async () => {
                changed = sonarrProviderId;
                return [makeSeries({ id: 10, tvdbId: 200, tvMazeId: 400 })];
              },
            },
          },
        ],
      });

      await job.runForSeries();

      expect(await db.select().from(mediaItems)).toEqual([]);
      expect(await readRefreshRecords(db)).toEqual([]);
      expect(job.failedProviders()).toEqual([]);
    });

    it('stores and records nothing from Plex that changed while it was read', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        plexSource: {
          providerId: plexProviderId,
          name: 'Plex',
          provider: {
            getAllItems: async () => {
              changed = plexProviderId;
              return [plexMediaItem({ ratingKey: 'plex-key-42', Guid: [{ id: 'tmdb://100' }] })];
            },
          },
        },
      });

      await job.runForPlex();

      const [title] = await db.select().from(mediaIdentity);
      expect(title.plexRatingKey).toBeNull();
      expect(await readRefreshRecords(db)).toEqual([]);
      expect(job.failedProviders()).toEqual([]);
    });

    it('stores and records nothing from Jellyfin that changed while it was read', async () => {
      const db = getDb();
      await db.insert(mediaIdentity).values({ contentType: 'movie', tmdbId: 100 });
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        jellyfinSource: {
          providerId: jellyfinProviderId,
          name: 'Jellyfin',
          provider: {
            getAllItems: async () => {
              changed = jellyfinProviderId;
              return [jellyfinItem({ Id: 'jf-1', Type: 'Movie', ProviderIds: { Tmdb: '100' } })];
            },
          },
        },
      });

      await job.runForJellyfin();

      const [title] = await db.select().from(mediaIdentity);
      expect(title.jellyfinItemId).toBeNull();
      expect(await readRefreshRecords(db)).toEqual([]);
      expect(job.failedProviders()).toEqual([]);
    });

    it('records no failure for a server that changed before it failed', async () => {
      const db = getDb();
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        movieSources: [
          {
            providerId: radarrProviderId,
            name: 'Radarr',
            provider: {
              getMovies: async () => {
                changed = radarrProviderId;
                throw new Error('timed out');
              },
            },
          },
        ],
      });

      await job.runForMovies();

      expect(await readRefreshRecords(db)).toEqual([]);
      expect(job.failedProviders()).toEqual([]);
    });

    it('stops partway when the server changes between titles', async () => {
      const db = getDb();
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        tvMazeLookup: {
          lookupByTvdbId: async () => {
            changed = sonarrProviderId;
            return null;
          },
        },
        seriesSources: [
          {
            providerId: sonarrProviderId,
            name: 'Sonarr',
            provider: {
              getSeries: async () => [
                makeSeries({ id: 1, tvdbId: 201, tvMazeId: undefined }),
                makeSeries({ id: 2, tvdbId: 202, tvMazeId: undefined }),
              ],
            },
          },
        ],
      });

      await job.runForSeries();

      const stored = await db.select({ externalId: mediaItems.externalId }).from(mediaItems);
      expect(stored.map((row) => row.externalId)).toEqual([1]);
      expect(await readRefreshRecords(db)).toEqual([]);
    });

    it('still refreshes the other series servers when one changes between titles', async () => {
      const db = getDb();
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        tvMazeLookup: {
          lookupByTvdbId: async () => {
            changed = sonarrProviderId;
            return null;
          },
        },
        seriesSources: [
          {
            providerId: sonarrProviderId,
            name: 'Sonarr',
            provider: {
              getSeries: async () => [makeSeries({ id: 1, tvdbId: 201, tvMazeId: undefined })],
            },
          },
          {
            providerId: sonarr4kProviderId,
            name: 'Sonarr 4k',
            provider: {
              getSeries: async () => [makeSeries({ id: 2, tvdbId: 202, tvMazeId: 402 })],
            },
          },
        ],
      });

      await job.runForSeries();

      const stored = await db
        .select({ providerId: mediaItems.providerId, externalId: mediaItems.externalId })
        .from(mediaItems);
      expect(stored.map((row) => [row.providerId, row.externalId])).toEqual([
        [sonarrProviderId, 1],
        [sonarr4kProviderId, 2],
      ]);
      const records = await readRefreshRecords(db);
      expect(records.map((r) => [r.providerId, r.kind])).toEqual([[sonarr4kProviderId, 'catalog']]);
    });

    it('stores no lists from a server that changes during the lists store read', async () => {
      const db = getDb();
      let armed = false;
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db: changingAfterReads(
          db,
          () => {
            changed = radarrProviderId;
          },
          () => armed
        ),
        isSameServer,
        listSources: [
          {
            providerId: radarrProviderId,
            name: 'Radarr',
            provider: {
              getProfiles: async () => {
                armed = true;
                return [{ id: 1, name: 'HD' }];
              },
            },
          },
        ],
      });

      await job.runForLists();

      expect(await readProviderLists(db)).toEqual(new Map());
      expect(await readRefreshRecords(db)).toEqual([]);
      expect(job.failedProviders()).toEqual([]);
    });

    it('stores no lists from a server that changed while they were read', async () => {
      const db = getDb();
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        listSources: [
          {
            providerId: radarrProviderId,
            name: 'Radarr',
            provider: {
              getProfiles: async () => {
                changed = radarrProviderId;
                return [{ id: 1, name: 'HD' }];
              },
            },
          },
        ],
      });

      await job.runForLists();

      expect(await readProviderLists(db)).toEqual(new Map());
      expect(await readRefreshRecords(db)).toEqual([]);
    });

    it('still refreshes the other providers', async () => {
      const db = getDb();
      const job = new CatalogRefreshJob({
        ...emptyCatalogRun(),
        db,
        isSameServer,
        movieSources: [
          {
            providerId: radarrProviderId,
            name: 'Radarr',
            provider: {
              getMovies: async () => {
                changed = radarrProviderId;
                return [makeMovie({ id: 1, tmdbId: 100 })];
              },
            },
          },
          {
            providerId: radarr4kProviderId,
            name: 'Radarr 4k',
            provider: { getMovies: async () => [makeMovie({ id: 2, tmdbId: 200 })] },
          },
        ],
      });

      await job.runForMovies();

      const stored = await db.select({ externalId: mediaItems.externalId }).from(mediaItems);
      expect(stored.map((row) => row.externalId)).toEqual([2]);
      const records = await readRefreshRecords(db);
      expect(records.map((r) => [r.providerId, r.kind])).toEqual([[radarr4kProviderId, 'catalog']]);
      expect(job.failedProviders()).toEqual([]);
    });
  });
});

/** The link fields of one title, with `value` in the column the refresh writes. */
function linkOf(column: AddressColumn, value: string | null) {
  return column === 'plexRatingKey' ? { plexRatingKey: value } : { jellyfinItemId: value };
}
