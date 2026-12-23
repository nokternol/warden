import { ContentTypeSchema, ItemOutcomeSchema } from '@contract/schemas';
import { type MetadataProvider, MetadataProviderType, UserType } from '@server/database/schema';
import * as tables from '@server/database/tableSchemas';
import { type AppConfig, configObjectSchema, configSchema } from '@server/kernel/config';
import { MovieCatalogRecordSchema, NormalizedMovieSchema } from '@server/modules/media/movie';
import { NormalizedSeriesSchema, SeriesCatalogRecordSchema } from '@server/modules/media/series';
import type { TautulliHistoryItem } from '@server/modules/providers/connections/tautulliProvider';
import { ReportedFactsSchema } from '@server/modules/providers/facts';
import { z } from 'zod';
import { tautulliHistoryRow } from './anyProgram';
import { factoryOf } from './factoryOf';
import { nextId } from './seed';

/** Settings that keep a test away from real data, logs and auth, whatever the fake stream gives. */
const SAFE_ENV = {
  DB_PATH: ':memory:',
  NODE_ENV: 'test',
  LOG_LEVEL: 'error',
  DB_LOGGING: 'false',
  BYPASS_AUTH: 'false',
} as const;

const envInput = factoryOf(configObjectSchema, () => SAFE_ENV, { as: 'input' });

/** The environment variables the app reads at start, as the process would hold them: only set
 *  entries, each a string. */
export function appEnv(given?: Parameters<typeof envInput>[0]): Record<string, string> {
  return Object.fromEntries(
    Object.entries(envInput(given))
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => [key, String(value)])
  );
}

/** The app's parsed config, built from a safe environment, with the given fields over it. */
export function appConfig(given?: Partial<AppConfig>): AppConfig {
  return { ...configSchema.parse(appEnv()), ...given };
}

// ─── Table rows ─────────────────────────────────────────────────────────────

/** A text key that identifies a record, unique within the file. */
function textId(): string {
  return String(nextId());
}

export const usersRow = factoryOf(tables.usersRowSchema, () => {
  const id = nextId();
  return {
    id,
    email: `user-${id}@test.invalid`,
    plexUsername: `user-${id}`,
    plexId: nextId(),
    userType: UserType.PLEX,
    isActive: true,
  };
});

export const sessionsRow = factoryOf(tables.sessionsRowSchema, () => ({
  id: textId(),
  json: '{}',
}));

export const metadataProvidersRow = factoryOf(tables.metadataProvidersRowSchema, () => ({
  id: nextId(),
  url: 'http://localhost:7878',
  settings: null,
  isActive: true,
}));

/**
 * A provider as the settings service answers it: the stored row with its settings read from JSON
 * text into an object.
 */
export function metadataProvider(given?: Partial<MetadataProvider>): MetadataProvider {
  const { id, name, url, apiKey, isActive, createdAt, updatedAt } = metadataProvidersRow();
  return {
    id,
    type: MetadataProviderType.RADARR,
    name,
    url,
    apiKey,
    settings: null,
    isActive,
    createdAt,
    updatedAt,
    ...given,
  };
}

/**
 * A Tautulli history row as the provider hands it on: its rating keys read as text.
 */
export function tautulliHistoryItem(given?: Partial<TautulliHistoryItem>): TautulliHistoryItem {
  const { rating_key, grandparent_rating_key: _grandparent, ...row } = tautulliHistoryRow();
  return { ...row, rating_key: String(rating_key), ...given };
}

export const appSettingsRow = factoryOf(tables.appSettingsRowSchema, () => ({
  id: nextId(),
  region: 'GB',
}));

export const mediaQueriesRow = factoryOf(tables.mediaQueriesRowSchema, () => ({ id: nextId() }));

export const mediaQueryFilterValuesRow = factoryOf(tables.mediaQueryFilterValuesRowSchema, () => ({
  id: nextId(),
  mediaQueryId: nextId(),
  ruleKey: 'title',
  value: '"matrix"',
}));

export const automationsRow = factoryOf(tables.automationsRowSchema, () => ({
  id: nextId(),
  providerId: nextId(),
  schedule: '0 3 * * *',
}));

export const automationQueriesRow = factoryOf(tables.automationQueriesRowSchema, () => ({
  id: nextId(),
  automationId: nextId(),
  queryId: nextId(),
  sortOrder: 0,
}));

export const automationRunsRow = factoryOf(tables.automationRunsRowSchema, () => ({
  id: nextId(),
  automationId: nextId(),
  freshnessStale: null,
  leftOut: null,
}));

export const mediaIdentityRow = factoryOf(tables.mediaIdentityRowSchema, () => ({
  id: nextId(),
  tmdbId: nextId(),
  imdbId: `tt${nextId()}`,
  tvdbId: nextId(),
  tvMazeId: nextId(),
  plexRatingKey: textId(),
  jellyfinItemId: textId(),
  year: 1999,
}));

export const mediaItemsRow = factoryOf(tables.mediaItemsRowSchema, () => ({
  id: nextId(),
  providerId: nextId(),
  externalId: nextId(),
  mediaIdentityId: nextId(),
}));

export const automationRunItemsRow = factoryOf(tables.automationRunItemsRowSchema, () => ({
  id: nextId(),
  runId: nextId(),
  mediaItemId: nextId(),
  year: 1999,
  outcome: ItemOutcomeSchema.enum.unconfirmed,
}));

export const enrichmentFieldRow = factoryOf(tables.enrichmentFieldRowSchema, () => ({
  id: nextId(),
  key: `field-${nextId()}`,
}));

export const mediaEnrichmentRow = factoryOf(tables.mediaEnrichmentRowSchema, () => ({
  id: nextId(),
  mediaIdentityId: nextId(),
  fieldId: nextId(),
  providerId: nextId(),
  value: '1',
}));

export const mediaItemPayloadRow = factoryOf(tables.mediaItemPayloadRowSchema, () => ({
  mediaItemId: nextId(),
  data: '{}',
}));

export const providerRefreshRow = factoryOf(tables.providerRefreshRowSchema, () => ({
  providerId: nextId(),
}));

export const providerListsRow = factoryOf(tables.providerListsRowSchema, () => ({
  providerId: nextId(),
  data: '{}',
}));

/**
 * Makes every optional field of the schema absent from a built value: the faker would invent a
 * value for each, and a field a test did not give should not carry one.
 */
function absentOptional<S extends z.ZodObject>(schema: S): { [K in keyof z.input<S>]?: undefined } {
  const fields: Record<string, undefined> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    if (field instanceof z.ZodType && field.safeParse(undefined).success) fields[key] = undefined;
  }
  return fields;
}

// ─── Domain records ─────────────────────────────────────────────────────────

export const reportedFacts = factoryOf(ReportedFactsSchema);

export const movieCatalogRecord = factoryOf(MovieCatalogRecordSchema, () => ({
  ...absentOptional(MovieCatalogRecordSchema),
  _sourceIds: { radarr: nextId(), tmdb: nextId(), imdb: `tt${nextId()}`, providerId: nextId() },
  year: 1999,
}));

export const seriesCatalogRecord = factoryOf(SeriesCatalogRecordSchema, () => ({
  ...absentOptional(SeriesCatalogRecordSchema),
  _sourceIds: { sonarr: nextId(), tvdb: nextId(), providerId: nextId() },
  year: 2008,
}));

export const normalizedMovie = factoryOf(NormalizedMovieSchema, () => ({
  ...absentOptional(NormalizedMovieSchema),
  _sourceIds: { radarr: nextId(), tmdb: nextId(), imdb: `tt${nextId()}`, providerId: nextId() },
  year: 1999,
  contentType: ContentTypeSchema.enum.movie,
}));

export const normalizedSeries = factoryOf(NormalizedSeriesSchema, () => ({
  ...absentOptional(NormalizedSeriesSchema),
  _sourceIds: { sonarr: nextId(), tvdb: nextId(), providerId: nextId() },
  year: 2008,
  contentType: ContentTypeSchema.enum.series,
}));
