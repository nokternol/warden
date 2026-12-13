import { DataTypes, RuleKeys } from '@contract/schemas';
import { buildContainer } from '@server/container';
import {
  MetadataProviderType,
  mediaEnrichment,
  mediaIdentity,
  mediaItems,
  metadataProviders,
} from '@server/database/schema';
/**
 * Phase 2 — enriched predicates on the browse path.
 *
 * The parallel engine never declared the seerr or productionStatus predicates, so
 * these controls did nothing. After the swap the handler merges media_enrichment
 * the normalized items and filters through the registry. Critically: when there
 * is NO enrichment data, an enriched filter returns 0 items (not "keep all").
 *
 * Run: vitest run --project server
 */
import { serveApi } from '@server/kernel/api';
import { loadConfig } from '@server/kernel/config';
import { closeDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { errorHandlerMiddleware } from '@server/kernel/middleware/errorHandler';
import { requestIdMiddleware } from '@server/kernel/middleware/requestId';
import { createMediaProcedures } from '@server/modules/media';
import { EnrichmentQueries } from '@server/modules/media/enrichment/enrichment.queries';
import type { ReportedFacts } from '@server/modules/providers';
import { createMockConfig } from '@tests/factories';
import { browsePath, createApiClient, expectSuccessResponse } from '@tests/helpers/api';
import { refreshCatalog, seedFacts } from '@tests/helpers/library';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { and, eq } from 'drizzle-orm';
import express, { type Express } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { http, HttpResponse } from 'msw';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const ENR_MOVIES = [
  {
    id: 1,
    title: 'Requested',
    year: 2001,
    hasFile: true,
    monitored: true,
    tmdbId: 1,
    qualityProfileId: 1,
    tags: [],
    genres: [],
    path: '/m/1',
  },
  {
    id: 2,
    title: 'Pending',
    year: 2002,
    hasFile: true,
    monitored: true,
    tmdbId: 2,
    qualityProfileId: 1,
    tags: [],
    genres: [],
    path: '/m/2',
  },
  {
    id: 3,
    title: 'NoEnrichment',
    year: 2003,
    hasFile: true,
    monitored: true,
    tmdbId: 3,
    qualityProfileId: 1,
    tags: [],
    genres: [],
    path: '/m/3',
  },
];

const mockUser = {
  id: 1,
  email: 'test@example.com',
  plexUsername: 'testuser',
  plexId: null,
  avatar: null,
  userType: 'plex' as const,
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

async function seedEnrichment(sourceId: number, fields: Partial<ReportedFacts>): Promise<void> {
  const db = getDb();
  const [radarr] = await db
    .select({ id: metadataProviders.id })
    .from(metadataProviders)
    .where(eq(metadataProviders.type, MetadataProviderType.RADARR));
  // The catalog refresh recorded the copy; its facts attach to the title it grouped it into.
  const [copy] = await db
    .select({ mediaIdentityId: mediaItems.mediaIdentityId })
    .from(mediaItems)
    .where(and(eq(mediaItems.providerId, radarr.id), eq(mediaItems.externalId, sourceId)));
  const identity = { id: copy.mediaIdentityId };
  await seedFacts(db, identity.id, fields);
  libraryCradle.eventBus.emit('media:changed', {});
}

let libraryCradle: import('@server/container').Cradle;
describe('Media browse — enriched predicates', () => {
  let client: ReturnType<typeof createApiClient>;

  beforeAll(async () => {
    const mockConfig = createMockConfig({
      NODE_ENV: 'test',
      DB_PATH: ':memory:',
      DB_LOGGING: false,
    });
    for (const [key, value] of Object.entries(mockConfig)) {
      process.env[key] = String(value);
    }
    const config = loadConfig();
    const db = await initializeDatabase(config);
    const container = buildContainer({ config, db });
    libraryCradle = container.cradle;
    await container.cradle.providerSettingsService.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      ...serviceAt('http://localhost:7878'),
      apiKey: 'fake-key',
    });

    const app: Express = express();
    app.use(express.json());
    app.use(requestIdMiddleware);
    app.use((_req: Request, _res: Response, next: NextFunction) => {
      _req.user = mockUser;
      next();
    });
    app.use('/api/media', serveApi({ media: createMediaProcedures(container.cradle).procedures }));
    app.use(errorHandlerMiddleware);
    client = createApiClient(app);
  });

  afterAll(async () => {
    await closeDatabase();
  });

  beforeEach(async () => {
    server.use(http.get('http://localhost:7878/api/v3/movie', () => HttpResponse.json(ENR_MOVIES)));
    // Each test owns its enrichment state — the suite shares one DB.
    const db = getDb();
    await db.delete(mediaEnrichment);
    await db.delete(mediaIdentity);
    await refreshCatalog(libraryCradle);
  });

  describe('requestStatus', () => {
    it('returns only movies whose merged enrichment status equals the requested value', async () => {
      await seedEnrichment(1, { requestStatus: 2 });
      await seedEnrichment(2, { requestStatus: 1 });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.requestStatus, dataType: DataTypes.number, value: 2 }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Requested']);
    });

    it('returns 0 items when there is no enrichment data (corrected from "keep all")', async () => {
      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.requestStatus, dataType: DataTypes.number, value: 2 }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(0);
    });
  });

  describe('hasIssue', () => {
    it('returns only movies flagged with an issue when hasIssue=true', async () => {
      await seedEnrichment(1, { hasIssue: true });
      await seedEnrichment(2, { hasIssue: false });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.hasIssue, dataType: DataTypes.boolean, value: true }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Requested']);
    });
  });

  describe('productionStatus', () => {
    it('returns only movies whose merged productionStatus matches', async () => {
      await seedEnrichment(1, { productionStatus: 'Released' });
      await seedEnrichment(2, { productionStatus: 'In Production' });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.productionStatus, dataType: DataTypes.string, value: 'Released' }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Requested']);
    });
  });

  describe('lastWatchedDaysAgo min', () => {
    it('returns only movies last watched at least N days ago', async () => {
      const daysAgoIso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
      await seedEnrichment(1, { lastWatchedAt: daysAgoIso(10) });
      await seedEnrichment(2, { lastWatchedAt: daysAgoIso(2) });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.lastWatchedDaysAgo, dataType: DataTypes.range, value: { min: 7 } }],
          {
            pageSize: 100,
          }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Requested']);
    });
  });

  describe('lastWatchedDaysAgo max', () => {
    it('returns only movies last watched at most N days ago', async () => {
      const daysAgoIso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
      await seedEnrichment(1, { lastWatchedAt: daysAgoIso(10) });
      await seedEnrichment(2, { lastWatchedAt: daysAgoIso(2) });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.lastWatchedDaysAgo, dataType: DataTypes.range, value: { max: 7 } }],
          {
            pageSize: 100,
          }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Pending']);
    });
  });

  describe('addedToMediaServerDaysAgo min', () => {
    it('returns only movies added to Plex at least N days ago', async () => {
      const daysAgoIso = (d: number) => new Date(Date.now() - d * 86_400_000).toISOString();
      await seedEnrichment(1, { addedToMediaServerAt: daysAgoIso(10) });
      await seedEnrichment(2, { addedToMediaServerAt: daysAgoIso(2) });

      const res = await client.get(
        browsePath(
          'movie',
          [
            {
              ruleKey: RuleKeys.addedToMediaServerDaysAgo,
              dataType: DataTypes.range,
              value: { min: 7 },
            },
          ],
          {
            pageSize: 100,
          }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Requested']);
    });
  });

  describe('watched (from enrichment playCount)', () => {
    it('returns only movies with enriched playCount > 0 when watched is true', async () => {
      await seedEnrichment(1, { playCount: 3 });
      await seedEnrichment(2, { playCount: 0 });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).toEqual(['Requested']);
    });

    it('returns only movies known to be unplayed when watched is false', async () => {
      await seedEnrichment(1, { playCount: 3 });
      await seedEnrichment(2, { playCount: 0 });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      const titles = data.items.map((m: { title: string }) => m.title);
      expect(titles).toContain('Pending');
      expect(titles).not.toContain('Requested');
    });

    it('never counts a movie with no play data as unwatched', async () => {
      await seedEnrichment(1, { playCount: 3 });

      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.items.map((m: { title: string }) => m.title)).not.toContain('NoEnrichment');
    });

    it('returns 0 watched movies when there is no enrichment data', async () => {
      const res = await client.get(
        browsePath(
          'movie',
          [{ ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: true }],
          { pageSize: 100 }
        )
      );
      const data = expectSuccessResponse(res);
      expect(data.totalCount).toBe(0);
    });
  });
});
