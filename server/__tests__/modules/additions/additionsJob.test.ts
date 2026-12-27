import { MetadataProviderType, mediaIdentity, metadataProviders } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { DomainEventBus } from '@server/kernel/eventBus';
import { AdditionsJob, RUN_LIMITS, type RunLimits } from '@server/modules/additions/additionsJob';
import { AdditionsStore } from '@server/modules/additions/additionsStore';
import { heldTmdbIds } from '@server/modules/additions/tasteTitles';
import { type Library, LibraryCache } from '@server/modules/media/libraryCache';
import {
  readRefreshRecords,
  recordRefreshFailed,
  type TitleFinder,
} from '@server/modules/providers';
import { ErrorAnswer } from '@server/modules/providers/connections/providerCallFailure';
import { radarrMovie } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { libraryCacheHolding, seedFacts } from '@tests/helpers/library';
import { fakeFinder, found } from '@tests/helpers/tasteLibrary';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig = appConfig();
const TEST_LIMITS: RunLimits = { ...RUN_LIMITS, requestsAtOnce: 2, themes: 3, newTitles: 4 };

let radarrId: number;
let tautulliId: number;
let seerrId: number;
let clock: number;

async function insertProvider(type: MetadataProviderType, name: string): Promise<number> {
  const [row] = await getDb()
    .insert(metadataProviders)
    .values({ type, name, url: `http://${name.toLowerCase()}` })
    .returning({ id: metadataProviders.id });
  return row.id;
}

/** Groups of films, each carrying one keyword; a watched group's films each have one view by Ann. */
interface Group {
  keyword: string;
  count: number;
  watched?: boolean;
}

/** The library as the copy holds it after the groups are added, with a reliable play history. */
async function libraryOf(groups: Group[]): Promise<Library> {
  const films = groups.flatMap((group, g) =>
    Array.from({ length: group.count }, (_, i) => ({
      tmdbId: 1000 + g * 100 + i,
      keyword: group.keyword,
      watched: group.watched === true,
    }))
  );
  const rows = films.map((film, i) =>
    radarrMovie({
      id: i + 1,
      tmdbId: film.tmdbId,
      title: `Film ${film.tmdbId}`,
      hasFile: true,
      keywords: [film.keyword],
    })
  );
  const stored = await libraryCacheHolding([
    { providerId: radarrId, name: 'Radarr', rows, contentType: 'movie' },
  ]).read();
  for (const copy of stored.copies.movie) {
    // A film counts for scoring only with a media server link, which Tautulli's plays match by.
    await getDb()
      .update(mediaIdentity)
      .set({ plexRatingKey: `p${copy.record.tmdbId}` })
      .where(eq(mediaIdentity.id, copy.mediaIdentityId));
    const film = films.find((f) => f.tmdbId === copy.record.tmdbId);
    if (film?.watched) {
      await seedFacts(getDb(), copy.mediaIdentityId, {
        playCount: 1,
        viewerPlays: [{ viewerId: '7', viewer: 'Ann', plays: 1 }],
      });
    }
  }
  return new LibraryCache({ db: getDb(), eventBus: new DomainEventBus() }).read();
}

const DEFAULT_GROUPS: Group[] = [
  { keyword: 'musical', count: 6, watched: true },
  { keyword: 'action', count: 6, watched: true },
  { keyword: 'war', count: 14 },
];

function jobWith(
  provider: TitleFinder,
  library: Library,
  options: { limits?: RunLimits; same?: () => boolean } = {}
): AdditionsJob {
  return new AdditionsJob({
    db: getDb(),
    library,
    store: new AdditionsStore({ db: getDb() }),
    finders: [{ providerId: seerrId, name: 'Seerr', provider }],
    isSameServer: () => (options.same ?? (() => true))(),
    now: () => clock,
    limits: options.limits,
  });
}

/** The stored titles' TMDB ids, in ascending order. */
async function storedIds(): Promise<number[]> {
  const stored = await new AdditionsStore({ db: getDb() }).read(seerrId, 'movie');
  return stored.titles.map((t) => t.tmdbId).sort((a, b) => a - b);
}

describe('AdditionsJob', () => {
  beforeEach(async () => {
    await initializeDatabase(testConfig);
    radarrId = await insertProvider(MetadataProviderType.RADARR, 'Radarr');
    tautulliId = await insertProvider(MetadataProviderType.TAUTULLI, 'Tautulli');
    seerrId = await insertProvider(MetadataProviderType.SEERR, 'Seerr');
    clock = 1_000_000;
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('stores what each raised theme finds', async () => {
    const finder = fakeFinder({
      themes: { musical: 1, action: 2 },
      titles: {
        1: [found('Enchanted', [], { tmdbId: 10 })],
        2: [found('Heat', [], { tmdbId: 20 })],
      },
    });

    const stored = await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();

    expect(stored).toBe(2);
    expect(await storedIds()).toEqual([10, 20]);
    const searched = finder.calls.filter((c) => c.kind === 'findTheme').map((c) => c.argument);
    expect(searched.sort()).toEqual(['action', 'musical']);
  });

  it('stores the rest when one film has no themes', async () => {
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('A', [], { tmdbId: 10 }), found('B', [], { tmdbId: 11 })] },
      keywords: { 11: [] },
    });

    const stored = await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();

    expect(stored).toBe(2);
    expect(await storedIds()).toEqual([10, 11]);
  });

  it('looks up again a theme that had no match', async () => {
    const before = fakeFinder({ themes: {}, titles: {} });
    await jobWith(before, await libraryOf(DEFAULT_GROUPS)).run();

    const after = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('Enchanted', [], { tmdbId: 10 })] },
    });
    const stored = await jobWith(after, await libraryOf(DEFAULT_GROUPS)).run();

    expect(after.calls.filter((c) => c.kind === 'findTheme').map((c) => c.argument)).toContain(
      'musical'
    );
    expect(stored).toBe(1);
  });

  it("keeps a found title's poster", async () => {
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('Enchanted', [], { tmdbId: 10, poster: 'https://img.invalid/10.jpg' })] },
    });

    await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();

    const stored = await new AdditionsStore({ db: getDb() }).read(seerrId, 'movie');
    expect(stored.titles.map((t) => t.poster)).toEqual(['https://img.invalid/10.jpg']);
  });

  it('skips a theme the finder has no exact match for', async () => {
    const finder = fakeFinder({
      themes: { action: 2 },
      titles: { 2: [found('Heat', [], { tmdbId: 20 })] },
    });

    const stored = await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();

    expect(stored).toBe(1);
    expect(await storedIds()).toEqual([20]);
  });

  it('looks up themes and reads titles only once', async () => {
    const titles: Record<number, ReturnType<typeof found>[]> = {
      1: [found('A', [], { tmdbId: 10 })],
    };
    const finder = fakeFinder({ themes: { musical: 1, action: 2 }, titles });
    await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();
    const lookupsBefore = finder.calls.filter((c) => c.kind === 'findTheme').length;
    const readsBefore = finder.calls.filter((c) => c.kind === 'themesOf').length;

    titles[1] = [found('A', [], { tmdbId: 10 }), found('B', [], { tmdbId: 11 })];
    await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();

    expect(finder.calls.filter((c) => c.kind === 'findTheme')).toHaveLength(lookupsBefore);
    expect(finder.calls.filter((c) => c.kind === 'themesOf')).toHaveLength(readsBefore + 1);
  });

  it('keeps the read time of a title it reuses', async () => {
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('A', [], { tmdbId: 10 })] },
    });
    const library = await libraryOf(DEFAULT_GROUPS);
    const readAt = clock;
    await jobWith(finder, library).run();

    clock += 60;
    await jobWith(finder, library).run();

    const stored = await new AdditionsStore({ db: getDb() }).read(seerrId, 'movie');
    expect(stored.titles.map((t) => t.readAt)).toEqual([readAt]);
  });

  it('reads a title again when it is too old', async () => {
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('A', [], { tmdbId: 10 })] },
    });
    const library = await libraryOf(DEFAULT_GROUPS);
    await jobWith(finder, library).run();

    clock += RUN_LIMITS.titleAgeSeconds + 1;
    await jobWith(finder, library).run();

    const reads = finder.calls.filter((c) => c.kind === 'themesOf' && c.argument === 10);
    expect(reads).toHaveLength(2);
  });

  it('keeps within its limits', async () => {
    const finder = fakeFinder({
      themes: { action: 1, comedy: 2, drama: 3, musical: 4 },
      titles: {
        1: [found('A1', [], { tmdbId: 1 }), found('A2', [], { tmdbId: 2 })],
        2: [found('C1', [], { tmdbId: 3 }), found('C2', [], { tmdbId: 4 })],
        3: [
          found('D1', [], { tmdbId: 5 }),
          found('D2', [], { tmdbId: 6 }),
          found('D3', [], { tmdbId: 7 }),
        ],
      },
    });
    const groups: Group[] = [
      { keyword: 'action', count: 3, watched: true },
      { keyword: 'comedy', count: 5, watched: true },
      { keyword: 'drama', count: 7, watched: true },
      { keyword: 'musical', count: 9, watched: true },
      { keyword: 'war', count: 14 },
    ];

    await jobWith(finder, await libraryOf(groups), { limits: TEST_LIMITS }).run();

    const lookups = finder.calls.filter((c) => c.kind === 'findTheme').map((c) => c.argument);
    expect(lookups).toEqual(['musical', 'drama', 'comedy']);
    // The four films read are the first four of the strongest themes' films.
    const read = finder.calls
      .filter((c) => c.kind === 'themesOf')
      .map((c) => Number(c.argument))
      .sort((x, y) => x - y);
    expect(read).toEqual([3, 5, 6, 7]);
    expect(finder.maxOpen).toBeLessThanOrEqual(2);
  });

  it('reads the rest on the next run', async () => {
    const finder = fakeFinder({
      themes: { action: 1, comedy: 2, drama: 3 },
      titles: {
        1: [found('A1', [], { tmdbId: 1 }), found('A2', [], { tmdbId: 2 })],
        2: [found('C1', [], { tmdbId: 3 }), found('C2', [], { tmdbId: 4 })],
        3: [found('D1', [], { tmdbId: 5 }), found('D2', [], { tmdbId: 6 })],
      },
    });
    const groups: Group[] = [
      { keyword: 'action', count: 6, watched: true },
      { keyword: 'comedy', count: 6, watched: true },
      { keyword: 'drama', count: 6, watched: true },
      { keyword: 'war', count: 14 },
    ];
    const library = await libraryOf(groups);
    await jobWith(finder, library, { limits: TEST_LIMITS }).run();

    const stored = await jobWith(finder, library, { limits: TEST_LIMITS }).run();

    expect(stored).toBe(6);
    expect(finder.calls.filter((c) => c.kind === 'themesOf')).toHaveLength(6);
  });

  it('keeps the last answer when any call fails, and records it', async () => {
    const finder = fakeFinder({
      themes: { musical: 1, action: 2 },
      titles: { 1: [found('A', [], { tmdbId: 10 })], 2: [found('B', [], { tmdbId: 20 })] },
    });
    const library = await libraryOf(DEFAULT_GROUPS);
    await jobWith(finder, library).run();
    finder.failOn('findTitles', 4);

    await jobWith(finder, library).run();

    expect(await storedIds()).toEqual([10, 20]);
    const [record] = (await readRefreshRecords(getDb())).filter(
      (r) => r.providerId === seerrId && r.kind === 'additions'
    );
    expect(record?.failedAt).toEqual(expect.any(Number));
  });

  it('takes an empty answer', async () => {
    const titles: Record<number, ReturnType<typeof found>[]> = {
      1: [found('A', [], { tmdbId: 10 })],
    };
    const finder = fakeFinder({ themes: { musical: 1 }, titles });
    const library = await libraryOf(DEFAULT_GROUPS);
    await jobWith(finder, library).run();
    titles[1] = [];

    await jobWith(finder, library).run();

    expect(await storedIds()).toEqual([]);
    const [record] = (await readRefreshRecords(getDb())).filter(
      (r) => r.providerId === seerrId && r.kind === 'additions'
    );
    expect(record?.refreshedAt).toEqual(expect.any(Number));
    expect(record?.failedAt).toBeNull();
  });

  it('stores nothing from a finder pointed elsewhere mid-run', async () => {
    let same = true;
    const base = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('A', [], { tmdbId: 10 })] },
    });
    const finder: TitleFinder = {
      findTheme: (name) => base.findTheme(name),
      themesOf: (title) => base.themesOf(title),
      linkTo: (title) => base.linkTo(title),
      findTitles: async (query) => {
        same = false;
        return base.findTitles(query);
      },
    };

    await jobWith(finder, await libraryOf(DEFAULT_GROUPS), { same: () => same }).run();

    expect(await storedIds()).toEqual([]);
    const records = (await readRefreshRecords(getDb())).filter(
      (r) => r.providerId === seerrId && r.kind === 'additions'
    );
    expect(records).toEqual([]);
  });

  it('never asks the finder about a film the library holds', async () => {
    const library = await libraryOf(DEFAULT_GROUPS);
    const [held] = [...heldTmdbIds(library)];
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: {
        1: [found('Held', [], { tmdbId: held }), found('New', [], { tmdbId: 2000 })],
      },
    });

    await jobWith(finder, library).run();

    const asked = finder.calls.filter((c) => c.kind === 'themesOf').map((c) => c.argument);
    expect(asked).toEqual([2000]);
    expect(await storedIds()).toEqual([2000]);
  });

  it('keeps the last list when no play history can be relied on', async () => {
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('A', [], { tmdbId: 10 })] },
    });
    await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();
    await recordRefreshFailed(getDb(), tautulliId, 'facts', 'down');

    const stored = await jobWith(finder, await libraryOf(DEFAULT_GROUPS)).run();

    expect(stored).toBe(0);
    expect(await storedIds()).toEqual([10]);
  });

  it('does not repeat what was answered when it tries again', async () => {
    const finder = fakeFinder({
      themes: { musical: 1 },
      titles: { 1: [found('A', [], { tmdbId: 10 }), found('B', [], { tmdbId: 11 })] },
    });
    finder.failOn('themesOf', 2, new ErrorAnswer('Seerr', 503));
    const job = jobWith(finder, await libraryOf(DEFAULT_GROUPS));
    await job.run();
    const lookupsBefore = finder.calls.filter((c) => c.kind === 'findTheme').length;
    const titleSearchesBefore = finder.calls.filter((c) => c.kind === 'findTitles').length;
    job.beginNextAttempt();

    const stored = await job.run();

    expect(stored).toBe(2);
    expect(finder.calls.filter((c) => c.kind === 'findTheme')).toHaveLength(lookupsBefore);
    expect(finder.calls.filter((c) => c.kind === 'findTitles')).toHaveLength(titleSearchesBefore);
    expect(finder.calls.filter((c) => c.kind === 'themesOf').map((c) => c.argument)).toEqual([
      10, 11, 11,
    ]);
  });

  it('holds the run limits the product keeps', () => {
    expect(RUN_LIMITS).toEqual({
      requestsAtOnce: 4,
      themes: 400,
      newTitles: 1000,
      titleAgeSeconds: 5 * 30 * 24 * 60 * 60,
    });
  });
});
