import { MetadataProviderType, mediaIdentity, metadataProviders } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { EnrichmentQueries } from '@server/modules/media/enrichment/enrichment.queries';
import { EnrichmentJob } from '@server/modules/media/enrichmentJob';
import type { FactReporterInstance, ReportedFacts } from '@server/modules/providers';
import { CatalogRefreshJob } from '@server/modules/providers/catalogRefreshJob';
import type { PlexMediaItem } from '@server/modules/providers/connections/answers/plex';
import type { RadarrMovie } from '@server/modules/providers/connections/answers/radarr';
import { KeyRefused, Unreachable } from '@server/modules/providers/connections/providerCallFailure';
import { readRefreshRecords } from '@server/modules/providers/providerRefresh';
import { SystemTaskRunner } from '@server/modules/system/systemTaskRunner';
import { plexMediaItem, radarrMovie } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { emptyCatalogRun } from '@tests/helpers/collaborators';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

type Facts = Map<string | number, Partial<ReportedFacts>>;

const MINUTE = 60_000;
const down = new Unreachable('A service', 'ECONNREFUSED');
const keyRefused = new KeyRefused('A service', 401);

/** A read that gives one answer each time it is made, then repeats the last; an Error is a failure. */
function answeringInTurn<T>(...answers: Array<T | Error>) {
  const read = async (): Promise<T> => {
    const answer = answers[Math.min(read.times, answers.length - 1)];
    read.times++;
    if (answer instanceof Error) throw answer;
    return answer;
  };
  read.times = 0;
  return read;
}

const film = (n: number) =>
  radarrMovie({ id: n, title: `Film ${n}`, tmdbId: 100 + n, imdbId: `tt${n}`, year: 2000 });
const plexFilm = (n: number) =>
  plexMediaItem({ ratingKey: `plex-${n}`, type: 'movie', Guid: [{ id: `tmdb://${100 + n}` }] });

describe('A system task whose service fails', () => {
  let ids: Record<'Radarr' | 'Radarr 4k' | 'Plex' | 'Seerr' | 'Tautulli', number>;

  beforeEach(async () => {
    await initializeDatabase(appConfig());
    const rows = await getDb()
      .insert(metadataProviders)
      .values([
        { type: MetadataProviderType.RADARR, name: 'Radarr', url: 'http://radarr' },
        { type: MetadataProviderType.RADARR, name: 'Radarr 4k', url: 'http://radarr4k' },
        { type: MetadataProviderType.PLEX, name: 'Plex', url: 'http://plex' },
        { type: MetadataProviderType.SEERR, name: 'Seerr', url: 'http://seerr' },
        { type: MetadataProviderType.TAUTULLI, name: 'Tautulli', url: 'http://tautulli' },
      ])
      .returning({ id: metadataProviders.id, name: metadataProviders.name });
    ids = Object.fromEntries(rows.map(({ id, name }) => [name, id])) as typeof ids;
  });
  afterEach(() => _resetDatabase());

  /** Runs one task over the given jobs, keeping each wait and what was on record when it began. */
  function taskRunner({
    catalog = {},
    reporters = [],
    duringWait = () => {},
  }: {
    catalog?: Partial<ConstructorParameters<typeof CatalogRefreshJob>[0]>;
    reporters?: FactReporterInstance[];
    duringWait?: () => void;
  }) {
    const db = getDb();
    const waits: number[] = [];
    const events: string[] = [];
    const recordedAtFirstWait: Array<{ provider: number; failed: boolean }> = [];
    const runner = new SystemTaskRunner(
      {
        catalogRefreshJobFactory: {
          create: async () => new CatalogRefreshJob({ ...emptyCatalogRun(), ...catalog, db }),
        },
        enrichmentJobFactory: {
          create: async () =>
            new EnrichmentJob({
              db,
              enrichmentQueries: new EnrichmentQueries({ db }),
              reporters,
              isSameServer: () => true,
            }),
        },
        additionsJobFactory: {
          create: async () => ({
            run: async () => 0,
            failedProviders: () => [],
            mayRecover: () => false,
            beginNextAttempt: () => {},
          }),
        },
      },
      async (ms) => {
        events.push('wait');
        waits.push(ms);
        if (waits.length === 1) {
          const records = await readRefreshRecords(db);
          recordedAtFirstWait.push(
            ...records.map((r) => ({ provider: r.providerId, failed: r.failedAt !== null }))
          );
        }
        duringWait();
      }
    );
    const run = (taskId: string) => runner.run(taskId, () => events.push('copy changed'));
    return { run, waits, events, recordedAtFirstWait };
  }

  const radarr = (name: 'Radarr' | 'Radarr 4k', getMovies: () => Promise<RadarrMovie[]>) => ({
    providerId: ids[name],
    name,
    provider: { getMovies },
  });
  const films = (...answers: Array<RadarrMovie[] | Error>) =>
    answeringInTurn<RadarrMovie[]>(...answers);
  const titles = () =>
    getDb()
      .select({ tmdbId: mediaIdentity.tmdbId, plex: mediaIdentity.plexRatingKey })
      .from(mediaIdentity)
      .orderBy(mediaIdentity.tmdbId);

  it('waits a minute, then reads only the service that failed, and succeeds', async () => {
    const failing = films(down, [film(1)]);
    const healthy = films([film(2), film(3)]);
    const task = taskRunner({
      catalog: { movieSources: [radarr('Radarr', failing), radarr('Radarr 4k', healthy)] },
    });

    expect(await task.run('system:identity-resolution')).toBe(3);

    expect(task.waits).toEqual([MINUTE]);
    expect([failing.times, healthy.times]).toEqual([2, 1]);
    expect((await titles()).map((title) => title.tmdbId)).toEqual([101, 102, 103]);
  });

  it('gives up after three attempts, waiting twice as long the second time, and names it', async () => {
    const failing = films(down);
    const task = taskRunner({ catalog: { movieSources: [radarr('Radarr', failing)] } });

    await expect(task.run('system:identity-resolution')).rejects.toThrow(
      'Could not refresh Radarr'
    );

    expect(task.waits).toEqual([MINUTE, 2 * MINUTE]);
    expect(failing.times).toBe(3);
  });

  it('does not wait for a service only the owner can fix', async () => {
    const refusing = films(keyRefused);
    const task = taskRunner({ catalog: { movieSources: [radarr('Radarr', refusing)] } });

    await expect(task.run('system:identity-resolution')).rejects.toThrow(
      'Could not refresh Radarr'
    );

    expect(task.waits).toEqual([]);
    expect(refusing.times).toBe(1);
  });

  it('has recorded the failure, and shared what it did read, before it waits', async () => {
    const task = taskRunner({
      catalog: {
        movieSources: [
          radarr('Radarr', films(down, [film(1)])),
          radarr('Radarr 4k', films([film(2)])),
        ],
      },
    });

    await task.run('system:identity-resolution');

    expect(task.events).toEqual(['copy changed', 'wait']);
    expect(task.recordedAtFirstWait).toEqual([
      { provider: ids.Radarr, failed: true },
      { provider: ids['Radarr 4k'], failed: false },
    ]);
  });

  it('links the titles of a film manager that recovers to Plex in the same run', async () => {
    const getAllItems = answeringInTurn<PlexMediaItem[]>([plexFilm(1), plexFilm(2)]);
    const task = taskRunner({
      catalog: {
        movieSources: [
          radarr('Radarr', films(down, [film(1)])),
          radarr('Radarr 4k', films([film(2)])),
        ],
        plexSource: { providerId: ids.Plex, name: 'Plex', provider: { getAllItems } },
      },
    });

    await task.run('system:identity-resolution');

    expect(await titles()).toEqual([
      { tmdbId: 101, plex: 'plex-1' },
      { tmdbId: 102, plex: 'plex-2' },
    ]);
  });

  it('reads Plex alone again when only Plex failed', async () => {
    const getAllItems = answeringInTurn<PlexMediaItem[]>(down, [plexFilm(1)]);
    const healthy = films([film(1)]);
    const task = taskRunner({
      catalog: {
        movieSources: [radarr('Radarr', healthy)],
        plexSource: { providerId: ids.Plex, name: 'Plex', provider: { getAllItems } },
      },
    });

    await task.run('system:identity-resolution');

    expect([getAllItems.times, healthy.times]).toEqual([2, 1]);
    expect(await titles()).toEqual([{ tmdbId: 101, plex: 'plex-1' }]);
  });

  it('reads setup lists again when one of them failed', async () => {
    const getTags = answeringInTurn<Array<{ id: number; label: string }>>(down, [
      { id: 1, label: 'keep' },
    ]);
    const task = taskRunner({
      catalog: { listSources: [{ providerId: ids.Radarr, name: 'Radarr', provider: { getTags } }] },
    });

    await task.run('system:identity-resolution');

    expect(getTags.times).toBe(2);
  });

  it('asks nothing more of a provider the owner pointed elsewhere during the wait', async () => {
    let same = true;
    const failing = films(down, [film(1)]);
    const task = taskRunner({
      catalog: { movieSources: [radarr('Radarr', failing)], isSameServer: () => same },
      duringWait: () => {
        same = false;
      },
    });

    await task.run('system:identity-resolution');

    expect(failing.times).toBe(1);
    expect(await titles()).toEqual([]);
  });

  it('asks again only the service whose facts failed, and counts each title once', async () => {
    await getDb()
      .insert(mediaIdentity)
      .values([
        { contentType: 'movie', tmdbId: 101, plexRatingKey: 'plex-1' },
        { contentType: 'movie', tmdbId: 102, plexRatingKey: 'plex-2' },
      ]);
    const seerr = answeringInTurn<Facts>(down, new Map([[101, { hasIssue: true }]]));
    const tautulli = answeringInTurn<Facts>(new Map([['plex-1', { playCount: 1 }]]));
    const task = taskRunner({
      reporters: [
        {
          providerId: ids.Seerr,
          name: 'Seerr',
          provider: { readReportedFacts: seerr },
          titleIdColumn: 'tmdbId',
          reports: ['hasIssue'],
        },
        {
          providerId: ids.Tautulli,
          name: 'Tautulli',
          provider: { readReportedFacts: tautulli },
          titleIdColumn: 'plexRatingKey',
          reports: ['playCount'],
        },
      ],
    });

    expect(await task.run('system:enrichment')).toBe(2);

    expect(task.waits).toEqual([MINUTE]);
    expect([seerr.times, tautulli.times]).toEqual([2, 1]);
    const facts = await new EnrichmentQueries({ db: getDb() }).allFacts();
    expect(facts.map(({ field, value }) => ({ field, value }))).toEqual([
      { field: 'playCount', value: 1 },
      { field: 'hasIssue', value: true },
    ]);
  });
});
