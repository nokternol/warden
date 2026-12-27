import { MetadataProviderType, mediaIdentity, metadataProviders } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { CatalogRefreshJob } from '@server/modules/providers/catalogRefreshJob';
import { readRefreshRecords } from '@server/modules/providers/providerRefresh';
import { sonarrSeries } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { emptyCatalogRun } from '@tests/helpers/collaborators';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

type Answer = { id: number } | null | 'down';

/** TVmaze, answering each TVDB id as `answers` says, and keeping the ids it was asked for. */
function tvMaze(answers: Record<number, Answer>) {
  const asked: number[] = [];
  return {
    asked,
    lookupByTvdbId: async (tvdbId: number) => {
      asked.push(tvdbId);
      const answer = answers[tvdbId] ?? null;
      if (answer === 'down') throw new Error("Couldn't reach TVmaze at this address");
      return answer;
    },
  };
}

/** Two Sonarr servers holding series TVmaze has to be asked about: TVDB ids 1 to 3, and 4 to 5. */
async function refreshSeries(lookup: ReturnType<typeof tvMaze>) {
  const db = getDb();
  const saved = await db.select().from(metadataProviders);
  const held = [
    [1, 2, 3],
    [4, 5],
  ];
  const job = new CatalogRefreshJob({
    ...emptyCatalogRun(),
    db,
    seriesSources: saved.map(({ id, name }, i) => ({
      providerId: id,
      name,
      provider: {
        getSeries: async () =>
          held[i].map((n) =>
            sonarrSeries({
              id: n,
              title: `Series ${n}`,
              tvdbId: n,
              tmdbId: 100 + n,
              imdbId: `tt${n}`,
              tvMazeId: undefined,
            })
          ),
      },
    })),
    tvMazeLookup: lookup,
    delay: async () => undefined,
  });
  const count = await job.runForSeries();
  const titles = await db.select().from(mediaIdentity).orderBy(mediaIdentity.tvdbId);
  return {
    count,
    failed: job.failedProviders(),
    matches: titles.map((title) => title.tvMazeId),
    records: await readRefreshRecords(db),
  };
}

describe('Refreshing series while TVmaze is down', () => {
  beforeEach(async () => {
    await initializeDatabase(appConfig());
    await getDb()
      .insert(metadataProviders)
      .values([
        { type: MetadataProviderType.SONARR, name: 'Sonarr', url: 'http://sonarr' },
        { type: MetadataProviderType.SONARR, name: 'Sonarr 4k', url: 'http://sonarr4k' },
      ]);
  });
  afterEach(() => _resetDatabase());

  it('stops asking at the first failure, and stores every series and earlier match', async () => {
    const lookup = tvMaze({ 1: { id: 901 }, 2: 'down', 3: { id: 903 }, 4: { id: 904 } });

    const refresh = await refreshSeries(lookup);

    expect(lookup.asked).toEqual([1, 2]);
    expect(refresh.count).toBe(5);
    expect(refresh.matches).toEqual([901, null, null, null, null]);
  });

  it('counts the refresh of both servers as a success', async () => {
    const refresh = await refreshSeries(tvMaze({ 1: 'down' }));

    expect(refresh.failed).toEqual([]);
    expect(refresh.records.map(({ kind, error }) => ({ kind, error }))).toEqual([
      { kind: 'catalog', error: null },
      { kind: 'catalog', error: null },
    ]);
  });

  it('goes on asking after a series TVmaze does not know', async () => {
    const lookup = tvMaze({ 5: { id: 905 } });

    const refresh = await refreshSeries(lookup);

    expect(lookup.asked).toEqual([1, 2, 3, 4, 5]);
    expect(refresh.matches).toEqual([null, null, null, null, 905]);
  });

  it('asks again on the next refresh', async () => {
    await refreshSeries(tvMaze({ 1: 'down' }));
    const recovered = tvMaze({ 1: { id: 901 } });

    expect((await refreshSeries(recovered)).matches[0]).toBe(901);
  });
});
