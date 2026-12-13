import { MediaRuleDescriptorSchema } from '@contract/media';
import { ContentTypeSchema, RuleKeys, dataTypeOf } from '@contract/schemas';
import { buildContainer } from '@server/container';
import { MetadataProviderType } from '@server/database/schema';
import type { AppConfig } from '@server/kernel/config';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { createApiRouter } from '@server/modules';
import type { ProviderSettingsService } from '@server/modules/providers';
import { serviceAt } from '@tests/helpers/providerAddress';
import express from 'express';
import supertest from 'supertest';
import { assert, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';

const testConfig: AppConfig = {
  NODE_ENV: 'test',
  PORT: 5057,
  COMMIT_TAG: 'test',
  LOG_LEVEL: 'error',
  LOG_DIR: './config/logs',
  DB_PATH: ':memory:',
  DB_LOGGING: false,
  TRUST_PROXY: false,
  BYPASS_AUTH: false,
  TMDB_API_KEY: '',
  SESSION_SECRET: 'test-secret',
};

describe('GET /api/rules', () => {
  let app: express.Express;
  let providerSettingsService: ProviderSettingsService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    const container = buildContainer({ config: testConfig, db: getDb() });
    providerSettingsService = container.cradle.providerSettingsService;
    app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.user = { id: 1, email: 'test@example.com' } as unknown as NonNullable<typeof req.user>;
      next();
    });
    app.use('/api', createApiRouter(container.cradle));
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  it('serves the same rules whichever providers are connected, each naming the content types it is supplied for', async () => {
    const served = async () =>
      (await supertest(app).get('/api/rules')).body.data as Array<{
        key: string;
        contentTypes: string[];
        suppliedFor: string[];
      }>;
    const shapeOf = (rules: Awaited<ReturnType<typeof served>>) =>
      rules.map(({ key, contentTypes }) => ({ key, contentTypes }));
    const suppliedFor = (rules: Awaited<ReturnType<typeof served>>, key: string) =>
      rules.find((r) => r.key === key)?.suppliedFor;

    await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Test Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'test-api-key',
    });
    const withRadarr = await served();
    await providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name: 'Test Sonarr',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'test-api-key',
    });
    const withBoth = await served();

    expect(shapeOf(withBoth)).toEqual(shapeOf(withRadarr));
    expect(suppliedFor(withRadarr, 'monitored')).toEqual(['movie']);
    expect(suppliedFor(withBoth, 'monitored')).toEqual(['movie', 'series']);
    expect(suppliedFor(withRadarr, 'seriesStatus')).toEqual([]);
  });

  const suppliedForOf = async (key: string) => {
    const res = await supertest(app).get('/api/rules');
    expect(res.status).toBe(200);
    return (res.body.data as Array<{ key: string; suppliedFor: string[] }>).find(
      (r) => r.key === key
    )?.suppliedFor;
  };

  it('serves every offered rule, supplied for nothing, when no providers are configured', async () => {
    const res = await supertest(app).get('/api/rules');
    expect(res.status).toBe(200);
    const rules = res.body.data as Array<{ key: string; suppliedFor: string[] }>;
    expect(rules.map((r) => r.key)).toContain('title');
    expect(rules.every((r) => r.suppliedFor.length === 0)).toBe(true);
  });

  it('names a content type as supplied while its source is configured and active', async () => {
    await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Test Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'test-api-key',
    });

    expect(await suppliedForOf('title')).toEqual(['movie']);
    expect(await suppliedForOf('monitored')).toEqual(['movie']);
  });

  it('names no content type for a rule whose only provider is configured but inactive', async () => {
    await providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name: 'Inactive Sonarr',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'test-api-key',
      isActive: false,
    });

    expect(await suppliedForOf('seriesStatus')).toEqual([]);
  });

  it('names no content type for a rule whose only configured suppliers are types that are not offered', async () => {
    // A TMDB row can exist from before TMDB was deferred; it supplies nothing offered.
    await providerSettingsService.create({
      type: MetadataProviderType.TMDB,
      name: 'Legacy TMDB',
      apiKey: 'test-api-key',
    });

    const res = await supertest(app).get('/api/rules');
    const rules = res.body.data as Array<{ suppliedFor: string[] }>;
    expect(rules.every((r) => r.suppliedFor.length === 0)).toBe(true);
  });

  it('names a content type only while a supplier of what the rule reads is active and offered', async () => {
    const suppliedWith = async (type: MetadataProviderType, key: string) => {
      const created = await providerSettingsService.create({
        type,
        name: `Test ${type}`,
        ...serviceAt('http://localhost:1234/api'),
        apiKey: 'test-api-key',
      });
      const supplied = await suppliedForOf(key);
      await providerSettingsService.delete(created.id);
      return supplied;
    };

    expect(await suppliedWith(MetadataProviderType.PLEX, 'studio')).toEqual(['movie']);
    expect(await suppliedWith(MetadataProviderType.PLEX, 'year')).toEqual([]);
    expect(await suppliedWith(MetadataProviderType.SONARR, 'year')).toEqual(['series']);
    expect(await suppliedWith(MetadataProviderType.SONARR, 'studio')).toEqual([]);
  });

  it('each rule has a key, label, data type and content types', async () => {
    await providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Test Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'test-api-key',
    });

    const res = await supertest(app).get('/api/rules');
    expect(res.status).toBe(200);
    for (const field of res.body.data) {
      expect(field.key).toBeTruthy();
      expect(field.label).toBeTruthy();
      expect(['boolean', 'number', 'string', 'instance-ids', 'csv-strings', 'range']).toContain(
        field.dataType
      );
      expect(Array.isArray(field.contentTypes)).toBe(true);
    }
  });

  it("every served rule's data type is its key's data type in the contract", async () => {
    const res = await supertest(app).get('/api/rules');
    expect(res.status).toBe(200);
    const body = z.array(MediaRuleDescriptorSchema).safeParse(res.body.data);
    assert(body.success);
    const { movie, series } = ContentTypeSchema.enum;

    expect(new Set(body.data.flatMap((rule) => rule.contentTypes))).toEqual(
      new Set([movie, series])
    );
    for (const rule of body.data) {
      const key = z.enum(RuleKeys).safeParse(rule.key);
      assert(key.success);
      expect(rule.dataType).toBe(dataTypeOf(key.data));
    }
  });

  it('reflects a provider created between two requests — cache invalidates on provider:changed', async () => {
    expect(await suppliedForOf('monitored')).toEqual([]);

    await providerSettingsService.create({
      type: MetadataProviderType.SONARR,
      name: 'Test Sonarr',
      ...serviceAt('http://localhost:8989'),
      apiKey: 'test-api-key',
    });

    expect(await suppliedForOf('monitored')).toEqual(['series']);
  });

  describe('rule presentation', () => {
    async function rulesServedWith(...types: MetadataProviderType[]) {
      for (const type of types) {
        await providerSettingsService.create({
          type,
          name: `Test ${type}`,
          ...serviceAt('http://localhost:1234/api'),
          apiKey: 'test-api-key',
        });
      }
      const res = await supertest(app).get('/api/rules');
      expect(res.status).toBe(200);
      return res.body.data as Array<Record<string, unknown>>;
    }

    it('serves a boolean rule with its own value labels', async () => {
      const rules = await rulesServedWith(MetadataProviderType.SONARR);
      const monitored = rules.find((r) => r.key === 'monitored');
      expect(monitored?.valueLabels).toEqual({ true: 'Monitored', false: 'Unmonitored' });
    });

    it('serves an enum-shaped rule with its own options and short label', async () => {
      const rules = await rulesServedWith(MetadataProviderType.SONARR);
      const seriesStatus = rules.find((r) => r.key === 'seriesStatus');
      expect(seriesStatus?.options).toEqual([
        { value: 'continuing', label: 'Continuing' },
        { value: 'ended', label: 'Ended' },
      ]);
      expect(seriesStatus?.shortLabel).toBe('Status');
    });

    it("serves each rule's section heading, and none for the universal title and year", async () => {
      const rules = await rulesServedWith(MetadataProviderType.RADARR, MetadataProviderType.PLEX);
      const groupOf = (key: string) => rules.find((r) => r.key === key)?.group;
      expect(groupOf('videoCodec')).toBe('Media server');
      expect(groupOf('hasFile')).toBe('Library');
      expect(groupOf('watched')).toBe('Play History');
      expect(groupOf('imdbRating')).toBe('Movies');
      expect(groupOf('title')).toBeUndefined();
      expect(groupOf('year')).toBeUndefined();
    });

    it('exposes presentation only — no predicate, suppliers, field mapping or required flag', async () => {
      const rules = await rulesServedWith(
        MetadataProviderType.RADARR,
        MetadataProviderType.SONARR,
        MetadataProviderType.PLEX,
        MetadataProviderType.JELLYFIN,
        MetadataProviderType.TAUTULLI,
        MetadataProviderType.SEERR,
        MetadataProviderType.TMDB
      );
      const presentationFields = [
        'key',
        'label',
        'contentTypes',
        'suppliedFor',
        'dataType',
        'instanceScoped',
        'valueLabels',
        'options',
        'heldRange',
        'shortLabel',
        'group',
      ];
      for (const rule of rules) {
        expect(Object.keys(rule).filter((f) => !presentationFields.includes(f))).toEqual([]);
      }
    });

    it('leaves out a rule the filter bar has no control for', async () => {
      const rules = await rulesServedWith(MetadataProviderType.RADARR);
      // `certification` is multi-value but names no lookup to draw its options from.
      expect(rules.map((r) => r.key)).not.toContain('certification');
      expect(rules.map((r) => r.key)).toContain('genres');
    });
  });

  it('answers 404 at /api/filter-fields', async () => {
    const res = await supertest(app).get('/api/filter-fields');
    expect(res.status).toBe(404);
  });
});
