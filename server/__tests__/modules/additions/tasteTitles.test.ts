import { MetadataProviderType, mediaIdentity, metadataProviders } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus } from '@server/kernel/eventBus';
import { heldTmdbIds, tasteTitlesOf } from '@server/modules/additions/tasteTitles';
import { type Library, LibraryCache } from '@server/modules/media/libraryCache';
import { recordRefreshFailed } from '@server/modules/providers/providerRefresh';
import { radarrMovie } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { libraryCacheHolding, seedFacts } from '@tests/helpers/library';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();

async function insertProvider(type: MetadataProviderType, name: string): Promise<number> {
  const [row] = await getDb()
    .insert(metadataProviders)
    .values({ type, name, url: `http://${name.toLowerCase()}` })
    .returning({ id: metadataProviders.id });
  return row.id;
}

/** The library as stored now, read without refreshing it again. */
function readLibrary(): Promise<Library> {
  return new LibraryCache({ db: getDb(), eventBus: new DomainEventBus() }).read();
}

/** The library as a catalog refresh holds it, for each instance's rows. */
async function libraryOf(
  instances: Array<{ providerId: number; rows: ReturnType<typeof radarrMovie>[] }>
): Promise<Library> {
  return libraryCacheHolding(
    instances.map(({ providerId, rows }) => ({
      providerId,
      name: 'Radarr',
      rows,
      contentType: 'movie',
    }))
  ).read();
}

describe('tasteTitlesOf and heldTmdbIds', () => {
  let radarrId: number;
  let tautulliId: number;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    radarrId = await insertProvider(MetadataProviderType.RADARR, 'Radarr');
    tautulliId = await insertProvider(MetadataProviderType.TAUTULLI, 'Tautulli');
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('counts a film held twice once, with a file when either copy has one', async () => {
    const otherRadarrId = await insertProvider(MetadataProviderType.RADARR, 'Radarr two');
    const library = await libraryOf([
      { providerId: radarrId, rows: [radarrMovie({ id: 1, tmdbId: 603, hasFile: false })] },
      { providerId: otherRadarrId, rows: [radarrMovie({ id: 1, tmdbId: 603, hasFile: true })] },
    ]);
    const [identity] = library.copies.movie.map((c) => c.mediaIdentityId);
    await seedFacts(getDb(), identity, {
      playCount: 1,
      viewerPlays: [{ viewerId: '7', viewer: 'Ann', plays: 1 }],
    });

    const titles = tasteTitlesOf(await readLibrary());

    expect(titles).toHaveLength(1);
    expect(titles?.[0]?.hasFile).toBe(true);
  });

  it('takes the keywords of every copy and the file of any copy', async () => {
    const otherRadarrId = await insertProvider(MetadataProviderType.RADARR, 'Radarr two');
    const library = await libraryOf([
      {
        providerId: radarrId,
        rows: [radarrMovie({ id: 1, tmdbId: 603, hasFile: true, keywords: [] })],
      },
      {
        providerId: otherRadarrId,
        rows: [radarrMovie({ id: 1, tmdbId: 603, hasFile: false, keywords: ['musical'] })],
      },
    ]);
    const [identity] = library.copies.movie.map((c) => c.mediaIdentityId);
    await seedFacts(getDb(), identity, {
      playCount: 1,
      viewerPlays: [{ viewerId: '7', viewer: 'Ann', plays: 1 }],
    });

    const titles = tasteTitlesOf(await readLibrary());

    expect(titles?.[0]).toEqual(expect.objectContaining({ keywords: ['musical'], hasFile: true }));
  });

  it('counts a film only when a service whose plays can be relied on holds it', async () => {
    const library = await libraryOf([
      {
        providerId: radarrId,
        rows: [radarrMovie({ id: 1, tmdbId: 1 }), radarrMovie({ id: 2, tmdbId: 2 })],
      },
    ]);
    const [plexed, jellied] = library.copies.movie.map((c) => c.mediaIdentityId);
    await getDb()
      .update(mediaIdentity)
      .set({ plexRatingKey: 'p1' })
      .where(eq(mediaIdentity.id, plexed));
    await getDb()
      .update(mediaIdentity)
      .set({ jellyfinItemId: 'j2' })
      .where(eq(mediaIdentity.id, jellied));
    for (const id of [plexed, jellied]) {
      await seedFacts(getDb(), id, {
        playCount: 1,
        viewerPlays: [{ viewerId: '7', viewer: 'Ann', plays: 1 }],
      });
    }

    const titles = tasteTitlesOf(await readLibrary());

    expect(titles?.map((t) => [t.id, t.linked])).toEqual([
      [plexed, true],
      [jellied, false],
    ]);
  });

  it('gives nothing when no play history can be relied on', async () => {
    await recordRefreshFailed(getDb(), tautulliId, 'facts', 'down');
    const library = await libraryOf([
      { providerId: radarrId, rows: [radarrMovie({ id: 1, tmdbId: 1 })] },
    ]);

    expect(tasteTitlesOf(library)).toBeUndefined();
  });

  it('holds a film with no file', async () => {
    const library = await libraryOf([
      { providerId: radarrId, rows: [radarrMovie({ id: 1, tmdbId: 500, hasFile: false })] },
    ]);

    expect(heldTmdbIds(library).has(500)).toBe(true);
  });
});
