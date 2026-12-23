import { MetadataProviderType, mediaIdentity } from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { EnrichmentQueries } from '@server/modules/media/enrichment/enrichment.queries';
import { EnrichmentJobFactory } from '@server/modules/media/enrichmentJobFactory';
import { ProviderSettingsService, readRefreshRecords } from '@server/modules/providers';
import { ProviderFactory } from '@server/modules/providers/providerFactory';
import { jellyfinItem, tautulliHistoryRow } from '@tests/factories/anyProgram';
import { appConfig } from '@tests/factories/serverOnly';
import { providerSettingsCollaborators } from '@tests/helpers/collaborators';
import { serviceAt } from '@tests/helpers/providerAddress';
import { HttpResponse, http } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { server } from '../../../../tests/mocks/server';

const testConfig = appConfig();

const TAUTULLI_URL = 'http://localhost:8181';

function makeFactory(): EnrichmentJobFactory {
  const db = getDb();
  return new EnrichmentJobFactory({
    db,
    enrichmentQueries: new EnrichmentQueries({ db }),
    providerSettingsService: new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    }),
    providerFactory: new ProviderFactory(),
  });
}

describe('EnrichmentJobFactory', () => {
  beforeEach(async () => {
    await initializeDatabase(testConfig);
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  it('wires the active Tautulli provider so the job persists play counts', async () => {
    const db = getDb();
    const providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    await providerSettingsService.create({
      type: MetadataProviderType.TAUTULLI,
      name: 'Test Tautulli',
      ...serviceAt(TAUTULLI_URL),
      apiKey: 'tautulli-key',
    });
    const [identity] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 603, plexRatingKey: '1', resolvedAt: 0 })
      .returning();
    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, () =>
        HttpResponse.json({
          response: {
            result: 'success',
            data: {
              recordsFiltered: 1,
              data: [
                tautulliHistoryRow({
                  row_id: 1,
                  rating_key: 1,
                  watched_status: 1,
                  stopped: 1000,
                }),
              ],
            },
          },
        })
      )
    );

    const job = await makeFactory().create();
    await job.run();

    const facts = await new EnrichmentQueries({ db }).allFacts();
    expect(facts).toContainEqual(
      expect.objectContaining({ mediaIdentityId: identity.id, field: 'playCount', value: 1 })
    );
  });

  it('wires the active Jellyfin provider so the job persists isFavorite', async () => {
    const JELLYFIN_URL = 'http://localhost:8096';
    const db = getDb();
    const providerSettingsService = new ProviderSettingsService({
      ...providerSettingsCollaborators(),
      db,
    });
    await providerSettingsService.create({
      type: MetadataProviderType.JELLYFIN,
      name: 'Test Jellyfin',
      ...serviceAt(JELLYFIN_URL),
      apiKey: 'jellyfin-key',
      settings: { userId: 'test-user-id' },
    });
    const [identity] = await db
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 603, jellyfinItemId: 'jf-1', resolvedAt: 0 })
      .returning();
    server.use(
      http.get(`${JELLYFIN_URL}/Users/:userId/Items`, () =>
        HttpResponse.json({
          Items: [
            jellyfinItem({
              Id: 'jf-1',
              Name: 'M',
              Type: 'Movie',
              UserData: { IsFavorite: true },
            }),
          ],
          TotalRecordCount: 1,
        })
      )
    );

    const job = await makeFactory().create();
    await job.run();

    const facts = await new EnrichmentQueries({ db }).allFacts();
    expect(facts).toContainEqual(
      expect.objectContaining({ mediaIdentityId: identity.id, field: 'isFavorite', value: true })
    );
  });

  it('returns a runnable job when no enrichment providers are active', async () => {
    await getDb()
      .insert(mediaIdentity)
      .values({ contentType: 'movie', tmdbId: 604, resolvedAt: 0 });

    const job = await makeFactory().create();

    await expect(job.run()).resolves.toBeTypeOf('number');
  });
});

describe('a tracker that changed before it answered', () => {
  const OLD = 'http://old:8181';
  const NEW = 'http://new:8181';
  const JELLYFIN_URL = 'http://localhost:8096';
  let db: ReturnType<typeof getDb>;
  let service: ProviderSettingsService;
  let tautulliId: number;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    db = getDb();
    service = new ProviderSettingsService({ ...providerSettingsCollaborators(), db });
    ({ id: tautulliId } = await service.create({
      type: MetadataProviderType.TAUTULLI,
      name: 'Tautulli',
      ...serviceAt(OLD),
      apiKey: 'tautulli-key',
    }));
    await db.insert(mediaIdentity).values({
      contentType: 'movie',
      tmdbId: 603,
      plexRatingKey: '1',
      jellyfinItemId: 'jf-1',
      resolvedAt: 0,
    });
  });

  afterEach(async () => {
    await _resetDatabase();
    server.resetHandlers();
  });

  /** Tautulli's answers: its address changes as it is asked, then it answers as `answer` says. */
  function tautulliChangesThen(answer: () => Response): void {
    server.use(
      http.get(`${OLD}/api/v2`, async () => {
        await service.update(tautulliId, serviceAt(NEW));
        return answer();
      })
    );
  }

  const completedPlay = () =>
    HttpResponse.json({
      response: {
        result: 'success',
        data: {
          recordsFiltered: 1,
          data: [
            tautulliHistoryRow({ row_id: 1, rating_key: 1, watched_status: 1, stopped: 1000 }),
          ],
        },
      },
    });

  /** A factory over the service the test changes, so a change lands between its read and its job. */
  function factoryOverService(): EnrichmentJobFactory {
    return new EnrichmentJobFactory({
      db,
      enrichmentQueries: new EnrichmentQueries({ db }),
      providerSettingsService: service,
      providerFactory: new ProviderFactory(),
    });
  }

  it.each([
    ['answered', completedPlay],
    ['failed', () => new HttpResponse(null, { status: 400 })],
  ])('stores and records nothing from a tracker that changed before it %s', async (_, answer) => {
    tautulliChangesThen(answer);

    const job = await factoryOverService().create();
    await job.run();

    expect(await new EnrichmentQueries({ db }).allFacts()).toEqual([]);
    expect(await readRefreshRecords(db)).toEqual([]);
    expect(job.failedProviders()).toEqual([]);
  });

  it('still stores what the other reporters answered', async () => {
    const jellyfinId = (
      await service.create({
        type: MetadataProviderType.JELLYFIN,
        name: 'Jellyfin',
        ...serviceAt(JELLYFIN_URL),
        apiKey: 'jellyfin-key',
        settings: { userId: 'test-user-id' },
      })
    ).id;
    // Linked after the Jellyfin exists: a new active Jellyfin clears the links it did not make.
    await db.update(mediaIdentity).set({ jellyfinItemId: 'jf-1' });
    tautulliChangesThen(completedPlay);
    server.use(
      http.get(`${JELLYFIN_URL}/Users/:userId/Items`, () =>
        HttpResponse.json({
          Items: [jellyfinItem({ Id: 'jf-1', Type: 'Movie', UserData: { IsFavorite: true } })],
          TotalRecordCount: 1,
        })
      )
    );

    const job = await factoryOverService().create();
    await job.run();

    const facts = await new EnrichmentQueries({ db }).allFacts();
    expect(facts.every((fact) => fact.providerId === jellyfinId)).toBe(true);
    expect(facts).toContainEqual(expect.objectContaining({ field: 'isFavorite', value: true }));
    const records = await readRefreshRecords(db);
    expect(records.filter((r) => r.kind === 'facts').map((r) => r.providerId)).toEqual([
      jellyfinId,
    ]);
  });
});
