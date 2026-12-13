import { z } from 'zod';
import { ReadinessFindingSchema } from './readiness';

// Accepts a Date object (from services) or an ISO string (from JSON.parse).
// Always outputs a string — matches the JSON wire format.
// Handlers can return Date values directly; no manual .toISOString() needed.
export const IsoDateSchema = z.union([z.date().transform((d) => d.toISOString()), z.string()]);

// Strips empty query-string values (e.g. ?kind=) before optional parsing,
// so absent params and empty params are both treated as undefined.
export const emptyToUndefined = <T extends z.ZodType>(schema: T) =>
  z.union([z.literal('').transform(() => undefined), schema]).optional();

// A path id: callers pass a number, the server receives the URL segment as a string.
export const IdSchema = z.union([
  z.number().int().positive(),
  z
    .string()
    .regex(/^\d+$/, 'id must be a positive integer')
    .transform((v) => Number.parseInt(v, 10)),
]);

// A non-negative integer query param: callers pass a number, the server
// receives the query-string value as a string.
export const QueryIntSchema = z.union([
  z.number().int().nonnegative(),
  z
    .string()
    .regex(/^\d+$/)
    .transform((v) => Number.parseInt(v, 10)),
]);

export const ContentTypeSchema = z.enum(['movie', 'series']);
export type ContentType = z.infer<typeof ContentTypeSchema>;

export const RangeValueSchema = z
  .object({ min: z.number().optional(), max: z.number().optional() })
  .strict();
export type RangeValue = z.infer<typeof RangeValueSchema>;

// An instance-scoped rule's value (tags, quality and language profiles): ids minted by
// one configured instance, which `providerId` names. Absent means unqualified.
export const InstanceScopedValueSchema = z
  .object({
    providerId: z.number().int().positive().optional(),
    ids: z.array(z.number().int().positive()),
  })
  .strict();
export type InstanceScopedValue = z.infer<typeof InstanceScopedValueSchema>;

export const FilterValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  RangeValueSchema,
  InstanceScopedValueSchema,
]);
export type FilterValue = z.infer<typeof FilterValueSchema>;

export function isInstanceScopedValue(value: FilterValue): value is InstanceScopedValue {
  return typeof value === 'object' && 'ids' in value;
}

export function isRangeValue(value: FilterValue): value is RangeValue {
  return typeof value === 'object' && !('ids' in value);
}

/** The data types a filter's value can take. */
export const DataTypes = {
  string: 'string',
  number: 'number',
  boolean: 'boolean',
  range: 'range',
  'csv-strings': 'csv-strings',
  'instance-ids': 'instance-ids',
} as const;

/** Every rule key, in registry order. */
export const RuleKeys = {
  title: 'title',
  year: 'year',
  watched: 'watched',
  addedDaysAgo: 'addedDaysAgo',
  addedToMediaServerDaysAgo: 'addedToMediaServerDaysAgo',
  sizeOnDiskGb: 'sizeOnDiskGb',
  certification: 'certification',
  hasFile: 'hasFile',
  fileSizeGb: 'fileSizeGb',
  releaseDaysAgo: 'releaseDaysAgo',
  fileContainer: 'fileContainer',
  videoCodec: 'videoCodec',
  audioCodec: 'audioCodec',
  fileResolution: 'fileResolution',
  labels: 'labels',
  monitored: 'monitored',
  isFavorite: 'isFavorite',
  tagIds: 'tagIds',
  qualityProfileIds: 'qualityProfileIds',
  genres: 'genres',
  studio: 'studio',
  runtimeMinutes: 'runtimeMinutes',
  imdbRating: 'imdbRating',
  movieFileCount: 'movieFileCount',
  releaseGroups: 'releaseGroups',
  inCinemasDaysAgo: 'inCinemasDaysAgo',
  physicalReleaseDaysAgo: 'physicalReleaseDaysAgo',
  digitalReleaseDaysAgo: 'digitalReleaseDaysAgo',
  collectionName: 'collectionName',
  isAvailable: 'isAvailable',
  radarrStatus: 'radarrStatus',
  seriesStatus: 'seriesStatus',
  seriesType: 'seriesType',
  network: 'network',
  communityRating: 'communityRating',
  ended: 'ended',
  lastAiredDaysAgo: 'lastAiredDaysAgo',
  episodePercentage: 'episodePercentage',
  seasonCount: 'seasonCount',
  episodeCount: 'episodeCount',
  nextAiringInDays: 'nextAiringInDays',
  languageProfileIds: 'languageProfileIds',
  productionStatus: 'productionStatus',
  requestStatus: 'requestStatus',
  hasIssue: 'hasIssue',
  lastWatchedDaysAgo: 'lastWatchedDaysAgo',
} as const;

const STRING = { dataType: DataTypes.string, value: z.string() };
const NUMBER = { dataType: DataTypes.number, value: z.number() };
const BOOLEAN = { dataType: DataTypes.boolean, value: z.boolean() };
const RANGE = { dataType: DataTypes.range, value: RangeValueSchema };
const CSV_STRINGS = { dataType: DataTypes['csv-strings'], value: z.string() };
const INSTANCE_IDS = { dataType: DataTypes['instance-ids'], value: InstanceScopedValueSchema };

/** A data type's name, as `DataTypes` declares it. */
type DataTypeName = (typeof DataTypes)[keyof typeof DataTypes];

/**
 * One filter's shape: its key as a literal, its data type as its own literal — defaulted from the
 * same entry when not sent, and one that is not its rule's refused — and its value under that
 * data type's schema.
 */
function filterShape<Key extends string, DataType extends DataTypeName, Value extends z.ZodType>(
  ruleKey: Key,
  shape: { dataType: DataType; value: Value }
) {
  return z
    .object({
      ruleKey: z.literal(ruleKey),
      dataType: z.literal(shape.dataType).default(shape.dataType),
      value: shape.value,
    })
    .strict();
}

const FILTER_SHAPES = [
  filterShape(RuleKeys.title, STRING),
  filterShape(RuleKeys.year, RANGE),
  filterShape(RuleKeys.watched, BOOLEAN),
  filterShape(RuleKeys.addedDaysAgo, RANGE),
  filterShape(RuleKeys.addedToMediaServerDaysAgo, RANGE),
  filterShape(RuleKeys.sizeOnDiskGb, RANGE),
  filterShape(RuleKeys.certification, CSV_STRINGS),
  filterShape(RuleKeys.hasFile, BOOLEAN),
  filterShape(RuleKeys.fileSizeGb, RANGE),
  filterShape(RuleKeys.releaseDaysAgo, RANGE),
  filterShape(RuleKeys.fileContainer, CSV_STRINGS),
  filterShape(RuleKeys.videoCodec, CSV_STRINGS),
  filterShape(RuleKeys.audioCodec, CSV_STRINGS),
  filterShape(RuleKeys.fileResolution, CSV_STRINGS),
  filterShape(RuleKeys.labels, CSV_STRINGS),
  filterShape(RuleKeys.monitored, BOOLEAN),
  filterShape(RuleKeys.isFavorite, BOOLEAN),
  filterShape(RuleKeys.tagIds, INSTANCE_IDS),
  filterShape(RuleKeys.qualityProfileIds, INSTANCE_IDS),
  filterShape(RuleKeys.genres, CSV_STRINGS),
  filterShape(RuleKeys.studio, CSV_STRINGS),
  filterShape(RuleKeys.runtimeMinutes, RANGE),
  filterShape(RuleKeys.imdbRating, RANGE),
  filterShape(RuleKeys.movieFileCount, RANGE),
  filterShape(RuleKeys.releaseGroups, CSV_STRINGS),
  filterShape(RuleKeys.inCinemasDaysAgo, RANGE),
  filterShape(RuleKeys.physicalReleaseDaysAgo, RANGE),
  filterShape(RuleKeys.digitalReleaseDaysAgo, RANGE),
  filterShape(RuleKeys.collectionName, CSV_STRINGS),
  filterShape(RuleKeys.isAvailable, BOOLEAN),
  filterShape(RuleKeys.radarrStatus, STRING),
  filterShape(RuleKeys.seriesStatus, STRING),
  filterShape(RuleKeys.seriesType, STRING),
  filterShape(RuleKeys.network, CSV_STRINGS),
  filterShape(RuleKeys.communityRating, RANGE),
  filterShape(RuleKeys.ended, BOOLEAN),
  filterShape(RuleKeys.lastAiredDaysAgo, RANGE),
  filterShape(RuleKeys.episodePercentage, RANGE),
  filterShape(RuleKeys.seasonCount, RANGE),
  filterShape(RuleKeys.episodeCount, RANGE),
  filterShape(RuleKeys.nextAiringInDays, RANGE),
  filterShape(RuleKeys.languageProfileIds, INSTANCE_IDS),
  filterShape(RuleKeys.productionStatus, STRING),
  filterShape(RuleKeys.requestStatus, NUMBER),
  filterShape(RuleKeys.hasIssue, BOOLEAN),
  filterShape(RuleKeys.lastWatchedDaysAgo, RANGE),
] as const;

export const FilterSchema = z.discriminatedUnion('ruleKey', FILTER_SHAPES, {
  // A filter naming no rule, or one the contract does not know, is refused with a message
  // saying which, not a bare "Invalid input". Non-objects keep Zod's own message.
  error: (issue) => {
    const { input } = issue;
    if (typeof input !== 'object' || input === null) return null;
    if (!('ruleKey' in input)) return 'Filter is missing its rule key';
    return `Unknown filter rule key: ${String(input.ruleKey)}`;
  },
});
export type Filter = z.infer<typeof FilterSchema>;

export const QueryHealthSchema = z
  .object({
    /** Every reason the query's filters cannot be trusted, from filter readiness. */
    findings: z.array(ReadinessFindingSchema),
    /** How the query list shows them. */
    queryList: z.enum(['clear', 'broken']),
  })
  .strict();

export const MediaQueryRecordSchema = z
  .object({
    id: z.number(),
    name: z.string(),
    contentType: ContentTypeSchema,
    filters: z.array(FilterSchema),
    health: QueryHealthSchema,
    createdAt: z.string(),
  })
  .strict();

export const AutomationQueryRefSchema = z
  .object({
    id: z.number(),
    name: z.string(),
    contentType: ContentTypeSchema,
  })
  .strict()
  .nullable();

export const ProviderRefSchema = z
  .object({
    id: z.number(),
    name: z.string(),
    type: z.string(),
  })
  .strict()
  .nullable();

export const AutomationLastRunSchema = z
  .object({
    at: z.string(),
    itemCount: z.number(),
    status: z.enum(['success', 'error']),
    error: z.string().optional(),
  })
  .strict();

export const AutomationQuerySchema = z
  .object({
    queryId: z.number(),
    role: z.enum(['include', 'exclude']),
    sortOrder: z.number(),
  })
  .strict();

export const AutomationStatusSchema = z.enum(['active', 'disabled']);

export const AutomationSchema = z
  .object({
    id: z.number(),
    name: z.string(),
    kind: z.enum(['user', 'system']),
    query: AutomationQueryRefSchema,
    queries: z.array(AutomationQuerySchema),
    provider: ProviderRefSchema,
    taskId: z.string(),
    taskParameter: z.string().optional(),
    schedule: z.string(),
    status: AutomationStatusSchema,
    lastRun: AutomationLastRunSchema.optional(),
    nextRun: z.string().optional(),
    createdAt: z.string(),
    updatedAt: z.string(),
  })
  .strict();

// ─── Input schemas (request bodies) ─────────────────────────────────────────

export const MediaQueryValueSchema = z.object({
  name: z.string().min(1).max(200),
  contentType: ContentTypeSchema,
  filters: z.array(FilterSchema),
});

// ─── Additional response schemas ─────────────────────────────────────────────

/** Every provider type the server knows how to configure. */
export const ProviderTypeSchema = z.enum([
  'RADARR',
  'SONARR',
  'TAUTULLI',
  'PLEX',
  'JELLYFIN',
  'SEERR',
  'TMDB',
  'OMDB',
  'TVMAZE',
]);

export type ProviderType = z.infer<typeof ProviderTypeSchema>;

/**
 * Where the owner says a service runs, as the parts they enter. The server's `providerInput` checks
 * each part, refusing one that can't be used with a message that says what to fix, and builds the
 * address calls use from them. A hosted service has no address to enter.
 */
/** A port typed as text: empty is none, digits are that number, anything else is no number. */
function portFromText(text: string): number | undefined {
  const typed = text.trim();
  if (typed === '') return undefined;
  return /^\d+$/.test(typed) ? Number(typed) : Number.NaN;
}

export const ProviderAddressSchema = z.object({
  scheme: z.enum(['http', 'https']),
  /** The machine's name or IP address, with nothing else. */
  machine: z.string(),
  /**
   * Absent when the service answers on the scheme's own port; a query string carries it as text,
   * and an empty field as empty text, which is no port. Text that is not digits reads as no number,
   * which the server refuses with its port message.
   */
  port: z.union([z.number(), z.string().transform(portFromText)]).optional(),
  /** The path a web proxy serves the service under, like `/radarr`; absent for none. */
  urlBase: z.string().optional(),
});

export const ProviderSchema = z
  .object({
    id: z.number(),
    type: ProviderTypeSchema,
    name: z.string(),
    url: z.string(),
    /** The parts `url` was built from; null for a hosted service or an address that can't be read back as parts. */
    address: ProviderAddressSchema.nullable(),
    apiKey: z.union([z.literal('***'), z.null()]),
    settings: z.record(z.string(), z.unknown()).nullable(),
    isActive: z.boolean(),
    /** The last connection test of the saved address and key; null until one has run. */
    lastTest: z
      .object({ ok: z.boolean(), at: IsoDateSchema, error: z.string().nullable() })
      .nullable(),
    createdAt: IsoDateSchema,
    updatedAt: IsoDateSchema,
  })
  .strict();

/** `skipped`: the automation was invalid when due, so it never ran; the run's `error` holds why. */
export const AutomationRunStatusSchema = z.enum(['running', 'success', 'error', 'skipped']);

/**
 * When Warden last refreshed one kind of one provider's data, and whether the latest attempt
 * failed; times are unix seconds. A record with neither time is a provider never refreshed yet.
 */
export const RefreshRecordSchema = z.object({
  providerId: z.number(),
  provider: z.string(),
  kind: z.enum(['catalog', 'links', 'lists', 'facts']),
  refreshedAt: z.number().nullable(),
  failedAt: z.number().nullable(),
  error: z.string().nullable(),
});

export type RefreshRecord = z.infer<typeof RefreshRecordSchema>;

/** How current a copy is: its "As of" time, and which providers failed or never refreshed. */
export const FreshnessSchema = z.object({
  /** The oldest last successful refresh among the copy's records; null when none succeeded. */
  asOf: z.number().nullable(),
  stale: z.array(
    z.object({ provider: z.string(), kind: RefreshRecordSchema.shape.kind, failed: z.boolean() })
  ),
});

export type Freshness = z.infer<typeof FreshnessSchema>;

/**
 * A copy's freshness from its refresh records, each provider and kind counted once: never fresher than its stalest successful
 * refresh, naming each record whose latest refresh failed (`failed`) or never ran.
 */
export function freshnessOf(all: readonly RefreshRecord[]): Freshness {
  // Records gathered from several views (movies and series) can repeat one provider's kind.
  const records = Array.from(new Map(all.map((r) => [`${r.providerId}:${r.kind}`, r])).values());
  const refreshed = records.flatMap((r) => (r.refreshedAt === null ? [] : [r.refreshedAt]));
  return {
    asOf: refreshed.length > 0 ? Math.min(...refreshed) : null,
    stale: records
      .filter((r) => r.failedAt !== null || r.refreshedAt === null)
      .map((r) => ({ provider: r.provider, kind: r.kind, failed: r.failedAt !== null })),
  };
}

/** A run's task and the provider it ran in, by their names when the run was recorded. */
export const RunTaskSchema = z.object({ label: z.string(), provider: z.string() }).strict();

export const AutomationRunSchema = z
  .object({
    id: z.number(),
    /** Null once the automation is deleted: its runs are kept. */
    automationId: z.number().nullable(),
    automationName: z.string(),
    /** What the run did and in which service, as named when it ran; null for a system run. */
    task: RunTaskSchema.nullable(),
    ranAt: IsoDateSchema,
    status: AutomationRunStatusSchema,
    itemCount: z.number().nullable(),
    error: z.string().nullable(),
    /** How current the library copy the run acted on was; null for a run that acted on none. */
    freshness: FreshnessSchema.nullable(),
    createdAt: IsoDateSchema,
  })
  .strict();

/** One source copy a run targeted, titled through its group; `deleted` once it left its source. */
export const RunItemSchema = z
  .object({
    id: z.number(),
    mediaItemId: z.number().nullable(),
    title: z.string().nullable(),
    year: z.number().nullable(),
    deleted: z.boolean(),
  })
  .strict();

export type AutomationStatus = z.infer<typeof AutomationStatusSchema>;
export type AutomationRunStatus = z.infer<typeof AutomationRunStatusSchema>;
export type AutomationLastRun = z.infer<typeof AutomationLastRunSchema>;
export type AutomationDto = z.infer<typeof AutomationSchema>;
export type AutomationRunDto = z.infer<typeof AutomationRunSchema>;
export type RunItemDto = z.infer<typeof RunItemSchema>;
export type RunTask = z.infer<typeof RunTaskSchema>;
export type MediaQueryRecord = z.infer<typeof MediaQueryRecordSchema>;
export type ProviderSummary = z.infer<typeof ProviderSchema>;
