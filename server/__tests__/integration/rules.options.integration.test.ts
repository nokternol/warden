/**
 * The rules answer carries each rule's options, read from the library copy, so the filter bar and
 * the filter summary show any rule from its descriptor alone.
 */
import { buildContainer } from '@server/container';
import { MetadataProviderType } from '@server/database/schema';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, initializeDatabase } from '@server/kernel/db';
import { createApiRouter } from '@server/modules';
import { createMockConfig, createRadarrMovie } from '@tests/factories';
import { refreshCatalog } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import express from 'express';
import { http, HttpResponse } from 'msw';
import supertest from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const RADARR_A = 'http://localhost:7878';
const RADARR_B = 'http://localhost:7879';

async function setUp() {
  for (const [key, value] of Object.entries(
    createMockConfig({ NODE_ENV: 'test', DB_PATH: ':memory:', DB_LOGGING: false })
  )) {
    process.env[key] = String(value);
  }
  const config = loadConfig();
  const db = await initializeDatabase(config);
  const container = buildContainer({ config, db });
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = { id: 1 } as unknown as NonNullable<typeof req.user>;
    next();
  });
  app.use('/api', createApiRouter(container.cradle));
  return { cradle: container.cradle, db, app };
}

type ServedRule = { key: string; contentTypes: string[]; options?: unknown[] };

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
        HttpResponse.json([createRadarrMovie({ id: 1, tags: [1] })])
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
});
