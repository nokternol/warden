import type { PrimaryMediaServer } from '@contract/appSettings';
import type {
  AutomationKind,
  AutomationRunStatus,
  AutomationStatus,
  ContentType,
  ItemOutcome,
  ProviderType,
  QueryRole,
  RefreshKind,
} from '@contract/schemas';
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';
import { createdAt, updatedAt } from './columns/datetime';

export { createdAt, updatedAt };

// ---------------------------------------------------------------------------
// Enums (plain TypeScript — SQLite has no native enum type)
// ---------------------------------------------------------------------------
export enum UserType {
  PLEX = 'plex',
}

export enum MetadataProviderType {
  RADARR = 'RADARR',
  SONARR = 'SONARR',
  TAUTULLI = 'TAUTULLI',
  PLEX = 'PLEX',
  JELLYFIN = 'JELLYFIN',
  SEERR = 'SEERR',
  TMDB = 'TMDB',
  OMDB = 'OMDB',
  TVMAZE = 'TVMAZE',
}

// ---------------------------------------------------------------------------
// users
// ---------------------------------------------------------------------------
export const users = sqliteTable(
  'user',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    email: text('email').notNull().unique(),
    plexUsername: text('plexUsername'),
    plexId: integer('plexId'),
    // select: false equivalent — omit from all standard queries at the call site
    plexToken: text('plexToken'),
    avatar: text('avatar'),
    userType: text('userType').$type<UserType>().notNull().default(UserType.PLEX),
    isActive: integer('isActive', { mode: 'boolean' }).notNull().default(true),
    createdAt: createdAt('createdAt'),
    updatedAt: updatedAt('updatedAt'),
  },
  (table) => [index('IDX_user_email').on(table.email), index('IDX_user_plexId').on(table.plexId)]
);

// ---------------------------------------------------------------------------
// sessions
// ---------------------------------------------------------------------------
export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    expiredAt: integer('expiredAt', { mode: 'number' }).notNull(),
    json: text('json').notNull(),
  },
  (table) => [index('IDX_session_expiredAt').on(table.expiredAt)]
);

// ---------------------------------------------------------------------------
// metadataProviders
// ---------------------------------------------------------------------------
export const metadataProviders = sqliteTable(
  'metadata_provider',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    type: text('type').$type<ProviderType>().notNull(),
    name: text('name').notNull(),
    url: text('url').notNull(),
    // select: false equivalent — omit from all standard queries at the call site
    apiKey: text('apiKey'),
    settings: text('settings'),
    isActive: integer('isActive', { mode: 'boolean' }).notNull().default(true),
    // The last connection test of the saved address and key; all null until one runs, and
    // cleared when the provider is pointed at another server, since the result no longer describes it.
    lastTestOk: integer('lastTestOk', { mode: 'boolean' }),
    lastTestAt: integer('lastTestAt'),
    lastTestError: text('lastTestError'),
    createdAt: createdAt('createdAt'),
    updatedAt: updatedAt('updatedAt'),
  },
  (table) => [index('IDX_metadata_provider_type').on(table.type)]
);

// ---------------------------------------------------------------------------
// Inferred row types (for use in service return types)
// ---------------------------------------------------------------------------
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
/** User shape returned from standard read queries — plexToken intentionally excluded */
export type PublicUser = Omit<User, 'plexToken'>;

/** Raw DB-inferred type — settings is a JSON string, dates are Date instances (fromDriver converts them) */
export type RawMetadataProvider = typeof metadataProviders.$inferSelect;
export type NewMetadataProvider = typeof metadataProviders.$inferInsert;

/**
 * Parsed domain type for MetadataProvider — used in provider classes and handlers.
 * Settings is a deserialized object, timestamps are Date instances,
 * and type is narrowed to the MetadataProviderType enum.
 */
export type MetadataProvider = {
  id: number;
  type: MetadataProviderType;
  name: string;
  url: string;
  apiKey: string | null;
  settings: Record<string, unknown> | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
};

// ---------------------------------------------------------------------------
// appSettings — system-wide settings, singleton row (id fixed at 1).
// ---------------------------------------------------------------------------
export const appSettings = sqliteTable('app_settings', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** ISO 3166-1 alpha-2 country code; null until the user sets one. */
  region: text('region'),
  /** Stored, but not applied: reported-fact precedence ranks kinds of provider and, between
   *  two media servers, takes the first connected. The owner's choice of a primary provider of a
   *  kind is a follow-up slice (#264), which reshapes this setting. */
  primaryMediaServer: text('primaryMediaServer')
    .$type<PrimaryMediaServer>()
    .notNull()
    .default('PLEX'),
});

export type AppSettingsRow = typeof appSettings.$inferSelect;
export type NewAppSettingsRow = typeof appSettings.$inferInsert;

// ---------------------------------------------------------------------------
// mediaQueries — persisted MediaQueryRecord rows
// ---------------------------------------------------------------------------
export const mediaQueries = sqliteTable('media_queries', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  contentType: text('contentType').$type<ContentType>().notNull().default('movie'),
  createdAt: createdAt('createdAt'),
});

// ---------------------------------------------------------------------------
// mediaQueryFilterValues
// ---------------------------------------------------------------------------
export const mediaQueryFilterValues = sqliteTable(
  'media_query_filter_values',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    mediaQueryId: integer('mediaQueryId')
      .notNull()
      .references(() => mediaQueries.id, { onDelete: 'cascade' }),
    ruleKey: text('ruleKey').notNull(),
    value: text('value').notNull(),
  },
  (table) => [index('IDX_mqfv_queryId').on(table.mediaQueryId)]
);

// ---------------------------------------------------------------------------
// automations
// ---------------------------------------------------------------------------
export const automations = sqliteTable(
  'automations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    providerId: integer('providerId').references(() => metadataProviders.id, {
      onDelete: 'cascade',
    }),
    taskId: text('taskId').notNull(),
    /** The single value a parameterized task declares (a provider-native id as a
     *  string — quality profile, tag, collection); null for parameterless tasks. */
    taskParameter: text('taskParameter'),
    schedule: text('schedule').notNull(), // cron expression
    status: text('status').$type<AutomationStatus>().notNull().default('active'),
    kind: text('kind').$type<AutomationKind>().notNull().default('user'),
    createdAt: createdAt('createdAt'),
    updatedAt: updatedAt('updatedAt'),
  },
  (table) => [index('IDX_automations_status').on(table.status)]
);

// ---------------------------------------------------------------------------
// automationQueries
// ---------------------------------------------------------------------------
export const automationQueries = sqliteTable(
  'automation_queries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    automationId: integer('automationId')
      .notNull()
      .references(() => automations.id, { onDelete: 'cascade' }),
    // An automation's query cannot be deleted while the automation uses it.
    queryId: integer('queryId')
      .notNull()
      .references(() => mediaQueries.id, { onDelete: 'restrict' }),
    role: text('role').$type<QueryRole>().notNull(),
    sortOrder: integer('sortOrder').notNull().default(0),
  },
  (table) => [index('IDX_automation_queries_automationId').on(table.automationId)]
);

export type AutomationQueryRow = typeof automationQueries.$inferSelect;
export type NewAutomationQueryRow = typeof automationQueries.$inferInsert;

export type MediaQueryRow = typeof mediaQueries.$inferSelect;
export type NewMediaQueryRow = typeof mediaQueries.$inferInsert;
export type MediaQueryFilterValueRow = typeof mediaQueryFilterValues.$inferSelect;
export type NewMediaQueryFilterValueRow = typeof mediaQueryFilterValues.$inferInsert;

export type Automation = typeof automations.$inferSelect;
export type NewAutomation = typeof automations.$inferInsert;

// ---------------------------------------------------------------------------
// automationRuns
// ---------------------------------------------------------------------------
export const automationRuns = sqliteTable(
  'automation_runs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Empties when the automation is deleted: a run's record outlives its automation. */
    automationId: integer('automationId').references(() => automations.id, {
      onDelete: 'set null',
    }),
    /** The automation's name when the run was recorded, so the run still names it once deleted. */
    automationName: text('automationName').notNull(),
    /** The task's label and the provider's name when the run was recorded; null for a system run. */
    taskLabel: text('taskLabel'),
    providerName: text('providerName'),
    ranAt: createdAt('ranAt'),
    status: text('status').$type<AutomationRunStatus>().notNull(),
    itemCount: integer('itemCount'),
    error: text('error'),
    kind: text('kind').$type<AutomationKind>().notNull().default('user'),
    /** Unix seconds: how current the library copy the run acted on was; null for system runs. */
    freshnessAsOf: integer('freshnessAsOf'),
    /** JSON `{ provider, kind, failed }[]`: the copy's records that failed or never refreshed. */
    freshnessStale: text('freshnessStale'),
    /** JSON `{ count, facts }`: the titles the run left out for an unknown fact; null when none. */
    leftOut: text('leftOut'),
    createdAt: createdAt('createdAt'),
  },
  (table) => [index('IDX_automation_runs_automationId').on(table.automationId)]
);

export type AutomationRun = typeof automationRuns.$inferSelect;
export type NewAutomationRun = typeof automationRuns.$inferInsert;

// ---------------------------------------------------------------------------
// mediaIdentity — the logical group: one row per title, no per-source coordinate.
// ---------------------------------------------------------------------------
export const mediaIdentity = sqliteTable(
  'media_identity',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    /** Scopes the primary-id namespace: a TMDB movie id and a TMDB tv id with the same
     *  number are different titles. */
    contentType: text('contentType').$type<ContentType>().notNull(),
    tmdbId: integer('tmdbId'),
    imdbId: text('imdbId'),
    tvdbId: integer('tvdbId'),
    tvMazeId: integer('tvMazeId'),
    plexRatingKey: text('plexRatingKey'),
    jellyfinItemId: text('jellyfinItemId'),
    /** Fallback grouping keys for items with no primary id; also the future
     *  manual-correction layer's input. Populated on group creation. */
    title: text('title'),
    year: integer('year'),
    resolvedAt: integer('resolvedAt'),
  },
  (table) => [
    uniqueIndex('ux_media_identity_movie_tmdb')
      .on(table.tmdbId)
      .where(sql`contentType = 'movie' AND tmdbId IS NOT NULL`),
    uniqueIndex('ux_media_identity_series_tvdb')
      .on(table.tvdbId)
      .where(sql`contentType = 'series' AND tvdbId IS NOT NULL`),
    index('idx_media_identity_tmdb').on(table.tmdbId),
    index('idx_media_identity_tvdb').on(table.tvdbId),
    index('idx_media_identity_imdb').on(table.imdbId),
  ]
);

export type MediaIdentity = typeof mediaIdentity.$inferSelect;
export type NewMediaIdentity = typeof mediaIdentity.$inferInsert;

// ---------------------------------------------------------------------------
// mediaItems — one row per concrete source copy: the provider IS the source.
// ---------------------------------------------------------------------------
export const mediaItems = sqliteTable(
  'media_item',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    providerId: integer('providerId')
      .notNull()
      .references(() => metadataProviders.id, { onDelete: 'cascade' }),
    /** That provider's native id for the item. */
    externalId: integer('externalId').notNull(),
    mediaIdentityId: integer('mediaIdentityId')
      .notNull()
      .references(() => mediaIdentity.id, { onDelete: 'cascade' }),
    resolvedAt: integer('resolvedAt'),
    /** Soft delete: the copy left its source, or its provider was pointed at another server. Kept
     *  so run history still resolves its title; cleared when the source lists the item again. */
    deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    uniqueIndex('ux_media_item_provider_external').on(table.providerId, table.externalId),
    index('idx_media_item_identity').on(table.mediaIdentityId),
  ]
);

export type MediaItem = typeof mediaItems.$inferSelect;
export type NewMediaItem = typeof mediaItems.$inferInsert;

// ---------------------------------------------------------------------------
// automationRunItems — the source copies a run targeted, with the title and year from when it
// targeted them, so a run's history outlives the media rows: mediaItemId empties when a provider's
// copies or the media data are removed. The run's ranAt dates it.
// ---------------------------------------------------------------------------
export const automationRunItems = sqliteTable(
  'automation_run_items',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    runId: integer('runId')
      .notNull()
      .references(() => automationRuns.id, { onDelete: 'cascade' }),
    mediaItemId: integer('mediaItemId').references(() => mediaItems.id, { onDelete: 'set null' }),
    title: text('title'),
    year: integer('year'),
    /** What the run's task did to this copy; not confirmed until a task reports it. */
    outcome: text('outcome').$type<ItemOutcome>().notNull().default('unconfirmed'),
  },
  (table) => [
    uniqueIndex('idx_automation_run_items_run_item').on(table.runId, table.mediaItemId),
    index('idx_automation_run_items_media_item').on(table.mediaItemId),
  ]
);

export type AutomationRunItem = typeof automationRunItems.$inferSelect;

// ---------------------------------------------------------------------------
// enrichmentField — storage identity for a reported fact's key. {id, key} only: which
// provider reports a fact is declared on its connection (`capabilities.facts`), not stored here.
// ---------------------------------------------------------------------------
export const enrichmentField = sqliteTable('enrichment_field', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  key: text('key').notNull().unique(),
});

export type EnrichmentField = typeof enrichmentField.$inferSelect;
export type NewEnrichmentField = typeof enrichmentField.$inferInsert;

// ---------------------------------------------------------------------------
// mediaEnrichment — one row per (identity, field, provider) fact present, as
// that provider reported it. A field's existence is a data fact (a row), not a
// schema fact (a column) — sparse by construction for an attribute set whose
// membership varies by configured provider. Where several providers report a
// field, precedence picks one value when the library cache loads. A provider's rows are deleted
// when it is pointed at another server, and each run replaces them.
// ---------------------------------------------------------------------------
export const mediaEnrichment = sqliteTable(
  'media_enrichment',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    mediaIdentityId: integer('mediaIdentityId')
      .notNull()
      .references(() => mediaIdentity.id, { onDelete: 'cascade' }),
    fieldId: integer('fieldId')
      .notNull()
      .references(() => enrichmentField.id, { onDelete: 'cascade' }),
    /** The provider that reported the fact. */
    providerId: integer('providerId')
      .notNull()
      .references(() => metadataProviders.id, { onDelete: 'cascade' }),
    /** JSON-encoded: number | string | boolean. */
    value: text('value').notNull(),
  },
  (table) => [
    uniqueIndex('ux_media_enrichment_identity_field_provider').on(
      table.mediaIdentityId,
      table.fieldId,
      table.providerId
    ),
    index('idx_media_enrichment_provider').on(table.providerId),
  ]
);

export type MediaEnrichment = typeof mediaEnrichment.$inferSelect;
export type NewMediaEnrichment = typeof mediaEnrichment.$inferInsert;

// ---------------------------------------------------------------------------
// mediaItemPayload — the provider's own record of one copy, as last refreshed.
// Kept apart from `media_item` so the copy's identity rows stay narrow; the
// in-memory library cache, not database indexes, serves reads over it.
// ---------------------------------------------------------------------------
export const mediaItemPayload = sqliteTable('media_item_payload', {
  mediaItemId: integer('mediaItemId')
    .primaryKey()
    .references(() => mediaItems.id, { onDelete: 'cascade' }),
  /** JSON: the provider's record of the copy (a Radarr movie, a Sonarr series). */
  data: text('data').notNull(),
});

// ---------------------------------------------------------------------------
// providerRefresh — when Warden last refreshed one kind of one provider's data,
// and whether the latest attempt failed.
// ---------------------------------------------------------------------------
export const providerRefresh = sqliteTable(
  'provider_refresh',
  {
    providerId: integer('providerId')
      .notNull()
      .references(() => metadataProviders.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<RefreshKind>().notNull(),
    /** Unix seconds of the last successful refresh; null until one succeeds. */
    refreshedAt: integer('refreshedAt'),
    /** Unix seconds of the latest attempt, when it failed; cleared on success. */
    failedAt: integer('failedAt'),
    error: text('error'),
  },
  (table) => [primaryKey({ columns: [table.providerId, table.kind] })]
);

export type ProviderRefreshRow = typeof providerRefresh.$inferSelect;

// ---------------------------------------------------------------------------
// foundTheme and foundTitle — what a title finder answered for the additions. Part of what can be
// rebuilt from the services: found titles are never library titles, so no rule, automation or run
// reads them.
// ---------------------------------------------------------------------------
/** A theme a title finder was asked for, by the finder's own id for it (null: it has none by that name). */
export const foundTheme = sqliteTable(
  'found_theme',
  {
    providerId: integer('providerId')
      .notNull()
      .references(() => metadataProviders.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    themeId: integer('themeId'),
  },
  (table) => [primaryKey({ columns: [table.providerId, table.name] })]
);

/** A title a title finder returned for a theme, with its keywords (JSON) and when they were read. */
export const foundTitle = sqliteTable(
  'found_title',
  {
    providerId: integer('providerId')
      .notNull()
      .references(() => metadataProviders.id, { onDelete: 'cascade' }),
    contentType: text('contentType').$type<ContentType>().notNull(),
    tmdbId: integer('tmdbId').notNull(),
    title: text('title').notNull(),
    year: integer('year'),
    /** The poster's full address, when the finder gave one. */
    poster: text('poster'),
    /** The title's TMDB keyword names, as JSON text. */
    keywords: text('keywords').notNull(),
    /** Unix seconds when the keywords were read. */
    readAt: integer('readAt').notNull(),
  },
  (table) => [primaryKey({ columns: [table.providerId, table.contentType, table.tmdbId] })]
);

// ---------------------------------------------------------------------------
// providerLists — one provider's setup lists (tags, quality profiles, root
// folders, language profiles, collections), part of the disposable copy rather than the
// owner's configuration in `metadata_provider`.
// ---------------------------------------------------------------------------
export const providerLists = sqliteTable('provider_lists', {
  providerId: integer('providerId')
    .primaryKey()
    .references(() => metadataProviders.id, { onDelete: 'cascade' }),
  /** JSON: `{ tags?, qualityProfiles?, rootFolders?, languageProfiles?, collections? }`. */
  data: text('data').notNull(),
});
