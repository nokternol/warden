import { DataTypes, type Filter, RequestStatuses, RuleKeys } from '@contract/schemas';
import {
  MetadataProviderType,
  mediaQueryFilterValues,
  metadataProviders,
} from '@server/database/schema';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { AutomationService } from '@server/modules/automations/automationService';
import { MediaQueryService } from '@server/modules/mediaQueries/mediaQueryService';
import { appConfig } from '@tests/factories/serverOnly';
import { automationServiceCollaborators } from '@tests/helpers/collaborators';
import { filterReadinessOver } from '@tests/helpers/filterReadiness';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ISO_REGEX = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

const testConfig = appConfig();

describe('MediaQueryService', () => {
  let service: MediaQueryService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    service = new MediaQueryService({ db: getDb(), filterReadiness: filterReadinessOver(getDb()) });
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  // ── list ──────────────────────────────────────────────────────────────────

  it('returns an empty array when no queries exist', async () => {
    expect(await service.list()).toEqual([]);
  });

  it('returns all queries ordered by createdAt', async () => {
    await service.create({ name: 'First', contentType: 'movie', filters: [] });
    await service.create({ name: 'Second', contentType: 'series', filters: [] });

    const result = await service.list();
    expect(result).toHaveLength(2);
    expect(result[0].name).toBe('First');
    expect(result[1].name).toBe('Second');
  });

  it('returns each item with createdAt as a valid ISO 8601 string', async () => {
    await service.create({ name: 'Q', contentType: 'movie', filters: [] });
    const [dto] = await service.list();
    expect(dto.createdAt).toMatch(ISO_REGEX);
  });

  it('a stored yes/no value other than true or false is an error when read back', async () => {
    const saved = await service.create({
      name: 'Movie Q',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true }],
    });
    await getDb()
      .update(mediaQueryFilterValues)
      .set({ value: '1' })
      .where(eq(mediaQueryFilterValues.mediaQueryId, saved.id));

    await expect(service.list()).rejects.toThrow();
  });

  it.each(['1', '2', '3', '4', '5', 'available', ''])(
    'a stored request status that is not one of the words is an error when read back: %s',
    async (stored) => {
      const saved = await service.create({
        name: 'Movie Q',
        contentType: 'movie',
        filters: [
          {
            ruleKey: RuleKeys.requestStatus,
            dataType: DataTypes.string,
            value: RequestStatuses.failed,
          },
        ],
      });
      await getDb()
        .update(mediaQueryFilterValues)
        .set({ value: stored })
        .where(eq(mediaQueryFilterValues.mediaQueryId, saved.id));

      await expect(service.list()).rejects.toThrow();
      await expect(service.getById(saved.id)).rejects.toThrow();
    }
  );

  it("a stored filter whose rule does not apply to the query's content type is an error when read back", async () => {
    const saved = await service.create({
      name: 'Movie Q',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true }],
    });
    await getDb()
      .update(mediaQueryFilterValues)
      .set({ ruleKey: RuleKeys.seriesStatus, value: 'ended' })
      .where(eq(mediaQueryFilterValues.mediaQueryId, saved.id));

    await expect(service.list()).rejects.toThrow();
  });

  it('returns filters array with registry-coerced types', async () => {
    await service.create({
      name: 'Movie Q',
      contentType: 'movie',
      filters: [
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
        { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2010 } },
        { ruleKey: RuleKeys.title, dataType: DataTypes.string, value: 'Inception' },
      ],
    });

    const [dto] = await service.list();
    expect(dto.filters).toHaveLength(3);
    const hasFile = dto.filters.find((f) => f.ruleKey === 'hasFile');
    expect(hasFile?.value).toBe(true);
    const year = dto.filters.find((f) => f.ruleKey === 'year');
    expect(year?.value).toEqual({ min: 2010 });
    const title = dto.filters.find((f) => f.ruleKey === 'title');
    expect(title?.value).toBe('Inception');
  });

  it('a saved request status reads back as its word', async () => {
    await service.create({
      name: 'Approved',
      contentType: 'movie',
      filters: [
        {
          ruleKey: RuleKeys.requestStatus,
          dataType: DataTypes.string,
          value: RequestStatuses.approved,
        },
      ],
    });

    const [dto] = await service.list();
    expect(dto.filters).toEqual([
      {
        ruleKey: RuleKeys.requestStatus,
        dataType: DataTypes.string,
        value: RequestStatuses.approved,
      },
    ]);
  });

  it('returns contentType on each dto', async () => {
    await service.create({ name: 'Movies', contentType: 'movie', filters: [] });
    await service.create({ name: 'Shows', contentType: 'series', filters: [] });

    const result = await service.list();
    expect(result[0].contentType).toBe('movie');
    expect(result[1].contentType).toBe('series');
  });

  const activeRadarr = () =>
    getDb()
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.RADARR, name: 'Radarr', url: 'http://r' })
      .returning();
  const kinds = (dto: { health: { findings: { kind: string }[] } }) =>
    dto.health.findings.map((f) => f.kind);

  it('has no finding for a query with no filters when its library source is active', async () => {
    await activeRadarr();
    await service.create({ name: 'Empty', contentType: 'movie', filters: [] });
    const [dto] = await service.list();
    expect(dto.health.findings).toEqual([]);
    expect(dto.health.queryList).toBe('clear');
  });

  it('reports no library when no source of the content type is configured', async () => {
    await service.create({
      name: 'Filtered',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true }],
    });
    const [dto] = await service.list();
    expect(kinds(dto)).toEqual(['no-library']);
    expect(dto.health.queryList).toBe('broken');
  });

  it('has no finding when a filter has a connected provider, though others that could supply it are not', async () => {
    await activeRadarr();
    await service.create({
      name: 'Early 2000s',
      contentType: 'movie',
      filters: [
        { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2000, max: 2005 } },
      ],
    });
    const [dto] = await service.list();
    expect(dto.health.findings).toEqual([]);
  });

  it('does not report a provider type that cannot be configured as missing', async () => {
    await getDb().insert(metadataProviders).values({
      type: MetadataProviderType.SONARR,
      name: 'Sonarr',
      url: 'http://s',
      isActive: true,
    });
    await service.create({
      name: 'Series genres',
      contentType: 'series',
      filters: [{ ruleKey: RuleKeys.genres, dataType: DataTypes['string-list'], value: ['Drama'] }],
    });
    const [dto] = await service.list();
    expect(dto.health.findings).toEqual([]);
  });

  it('reports an inactive instance when an entry is qualified to a providerId that is not active', async () => {
    await activeRadarr();
    const [inactive] = await getDb()
      .insert(metadataProviders)
      .values({
        type: MetadataProviderType.RADARR,
        name: 'Old Radarr',
        url: 'http://radarr',
        isActive: false,
      })
      .returning();
    await service.create({
      name: 'Dangling',
      contentType: 'movie',
      filters: [
        {
          ruleKey: RuleKeys.qualityProfileIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: inactive.id, id: 5 }],
        },
      ],
    });

    const [dto] = await service.list();

    expect(dto.health.findings).toMatchObject([
      { kind: 'inactive-instance', ruleKey: 'qualityProfileIds', providerIds: [inactive.id] },
    ]);
  });

  it('has no finding when the qualified providerId is an active instance', async () => {
    const [provider] = await activeRadarr();
    await service.create({
      name: 'Qualified',
      contentType: 'movie',
      filters: [
        {
          ruleKey: RuleKeys.qualityProfileIds,
          dataType: DataTypes['instance-ids'],
          value: [{ providerId: provider.id, id: 5 }],
        },
      ],
    });

    const [dto] = await service.list();

    expect(dto.health.findings).toEqual([]);
  });

  it('lists a query on a reported-fact rule with a data-incomplete finding before any Enrichment run', async () => {
    const db = getDb();
    await db.insert(metadataProviders).values([
      { type: MetadataProviderType.RADARR, name: 'Radarr', url: 'http://radarr' },
      { type: MetadataProviderType.TAUTULLI, name: 'Tautulli', url: 'http://tautulli' },
    ]);
    await service.create({
      name: 'Watched',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
    });

    const [listed] = await service.list();

    expect(listed.health.findings).toMatchObject([{ kind: 'data-incomplete', ruleKey: 'watched' }]);
    expect(listed.health.queryList).toBe('clear');
  });

  it('reads the readiness inputs once however many queries it lists', async () => {
    const readiness = filterReadinessOver(getDb());
    const readInputs = vi.spyOn(readiness, 'readInputs');
    const listing = new MediaQueryService({ db: getDb(), filterReadiness: readiness });
    for (const name of ['A', 'B', 'C']) {
      await listing.create({ name, contentType: 'movie', filters: [] });
    }
    readInputs.mockClear();

    await listing.list();

    expect(readInputs).toHaveBeenCalledTimes(1);
  });

  // ── create ────────────────────────────────────────────────────────────────

  it('an instance-scoped value names its instance and reads back identical', async () => {
    const db = getDb();
    const [provider] = await db
      .insert(metadataProviders)
      .values({ type: MetadataProviderType.RADARR, name: 'Radarr', url: 'http://radarr' })
      .returning();
    const filter: Filter = {
      ruleKey: RuleKeys.qualityProfileIds,
      dataType: DataTypes['instance-ids'],
      value: [
        { providerId: provider.id, id: 5 },
        { providerId: provider.id, id: 6 },
      ],
    };

    const created = await service.create({
      name: 'Qualified',
      contentType: 'movie',
      filters: [filter],
    });
    expect(created.filters).toEqual([filter]);

    const [listed] = await service.list();
    expect(listed.filters).toEqual([filter]);

    const fetched = await service.getById(created.id);
    expect(fetched.filters).toEqual([filter]);
  });

  it('chosen names holding commas and quotes read back exactly', async () => {
    const filter: Filter = {
      ruleKey: RuleKeys.collectionName,
      dataType: DataTypes['string-list'],
      value: ['Crouching Tiger, Hidden Dragon Collection', 'The "Best" Collection'],
    };

    const created = await service.create({
      name: 'Collections',
      contentType: 'movie',
      filters: [filter],
    });
    expect(created.filters).toEqual([filter]);

    const [listed] = await service.list();
    expect(listed.filters).toEqual([filter]);

    const fetched = await service.getById(created.id);
    expect(fetched.filters).toEqual([filter]);
  });

  it.each([
    ['one name', 'Drama'],
    ['two names joined', 'Drama,Horror'],
    ['a number', '1080'],
    ['two numbers joined', '1080,720'],
    ['an empty text', ''],
  ])(
    'a stored list of names in the old joined form is an error when read back: %s',
    async (_label, text) => {
      const saved = await service.create({
        name: 'Movie Q',
        contentType: 'movie',
        filters: [
          { ruleKey: RuleKeys.fileResolution, dataType: DataTypes['string-list'], value: ['1080'] },
        ],
      });
      await getDb()
        .update(mediaQueryFilterValues)
        .set({ value: text })
        .where(eq(mediaQueryFilterValues.mediaQueryId, saved.id));

      await expect(service.list()).rejects.toThrow();
    }
  );

  it('inserts and returns a DTO with correct fields', async () => {
    const dto = await service.create({
      name: 'My Query',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2015 } }],
    });

    expect(dto.id).toBeGreaterThan(0);
    expect(dto.name).toBe('My Query');
    expect(dto.contentType).toBe('movie');
    expect(dto.filters).toHaveLength(1);
    expect(dto.filters[0]).toEqual({
      ruleKey: RuleKeys.year,
      dataType: DataTypes.range,
      value: { min: 2015 },
    });
    expect(dto.createdAt).toMatch(ISO_REGEX);
  });

  it('trims whitespace from name on create', async () => {
    const dto = await service.create({
      name: '  Padded  ',
      contentType: 'movie',
      filters: [],
    });
    expect(dto.name).toBe('Padded');
  });

  it('throws ValidationError when filter key does not match contentType', async () => {
    await expect(
      service.create({
        name: 'Wrong type',
        contentType: 'movie',
        filters: [{ ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'ended' }],
      })
    ).rejects.toThrow('seriesStatus');
  });

  // ── delete ────────────────────────────────────────────────────────────────

  it('removes the record so it no longer appears in list', async () => {
    const created = await service.create({
      name: 'To Delete',
      contentType: 'movie',
      filters: [],
    });
    await service.delete(created.id);
    const list = await service.list();
    expect(list.find((r) => r.id === created.id)).toBeUndefined();
  });

  it('cascades delete to filter values', async () => {
    const created = await service.create({
      name: 'With Filters',
      contentType: 'movie',
      filters: [{ ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true }],
    });
    await service.delete(created.id);
    // Verify via list — if cascade works, no orphan rows cause issues
    expect(await service.list()).toHaveLength(0);
  });

  it('deletes a query once the automation that used it has been deleted', async () => {
    const db = getDb();
    const [radarr] = await db
      .insert(metadataProviders)
      .values({
        type: MetadataProviderType.RADARR,
        name: 'R',
        url: 'http://r',
        apiKey: 'k',
        settings: JSON.stringify({ enabledTasks: ['unmonitorMovie'] }),
      })
      .returning();
    const query = await service.create({ name: 'Q', contentType: 'movie', filters: [] });
    const automations = new AutomationService({ ...automationServiceCollaborators(db), db });
    const automation = await automations.create({
      name: 'A',
      providerId: radarr.id,
      taskId: 'unmonitorMovie',
      schedule: '0 2 * * *',
      queries: [{ queryId: query.id, role: 'include' }],
    });

    await automations.delete(automation.id);
    await service.delete(query.id);

    expect(await service.list()).toEqual([]);
  });

  it('throws NotFoundError when deleting an unknown id', async () => {
    await expect(service.delete(99999)).rejects.toThrow('not found');
  });
});
