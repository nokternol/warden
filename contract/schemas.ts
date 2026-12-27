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

// An id and the configured instance that minted it: neither part means anything alone.
export const MintedIdSchema = z
  .object({ providerId: z.number().int().positive(), id: z.number().int().positive() })
  .strict();
export type MintedId = z.infer<typeof MintedIdSchema>;

/** A minted id written as text, `<providerId>:<id>`: its key among chosen values and its form in
 *  the Media URL. */
export function mintedIdText({ providerId, id }: MintedId): string {
  return `${providerId}:${id}`;
}

/** The minted id a `<providerId>:<id>` text names, or `undefined` when it names none. */
export function parseMintedIdText(text: string): MintedId | undefined {
  const [providerId, id, ...rest] = text.split(':');
  if (rest.length > 0) return undefined;
  const minted = MintedIdSchema.safeParse({ providerId: Number(providerId), id: Number(id) });
  return minted.success ? minted.data : undefined;
}

// An instance-scoped rule's value (tags, quality and language profiles): the minted ids the owner
// chose. At least one, and no two entries equal in both fields — the one place repeats are refused.
export const MintedIdListSchema = z
  .array(MintedIdSchema)
  .min(1)
  .refine((minted) => new Set(minted.map(mintedIdText)).size === minted.length, {
    error: 'the same minted id is chosen twice',
  });

/** Chosen names: at least one, none empty, none repeated. Names are kept exactly as written. */
export const TextListSchema = z
  .array(z.string().min(1))
  .min(1)
  .refine((names) => new Set(names).size === names.length, {
    error: 'the same name is chosen twice',
  });

/** The data types a filter's value can take. */
export const DataTypes = {
  string: 'string',
  boolean: 'boolean',
  range: 'range',
  'string-list': 'string-list',
  'instance-ids': 'instance-ids',
} as const;

/** Where a title's newest request stands, in Warden's words. */
export const RequestStatuses = {
  pending: 'pending',
  approved: 'approved',
  declined: 'declined',
  failed: 'failed',
  completed: 'completed',
} as const;
export const RequestStatusSchema = z.enum(RequestStatuses);
export type RequestStatus = z.infer<typeof RequestStatusSchema>;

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

const STRING = { dataType: DataTypes.string, value: z.string() } as const;
const BOOLEAN = { dataType: DataTypes.boolean, value: z.boolean() } as const;
const RANGE = { dataType: DataTypes.range, value: RangeValueSchema } as const;
const STRING_LIST = { dataType: DataTypes['string-list'], value: TextListSchema } as const;
const INSTANCE_IDS = {
  dataType: DataTypes['instance-ids'],
  value: MintedIdListSchema,
} as const;

/** A data type's name, as `DataTypes` declares it. */
export type DataTypeName = (typeof DataTypes)[keyof typeof DataTypes];
/** A rule key, as `RuleKeys` declares it. */
export type RuleKey = (typeof RuleKeys)[keyof typeof RuleKeys];
/** A rule key read from text, such as a stored one: it must be one of `RuleKeys`. */
export const RuleKeySchema = z.enum(RuleKeys);

/**
 * Every filter's shape, by rule key: its data type and the schema of its value. The one place a
 * rule key's data type is stated; the filter type, its parser and the data type lookup derive from it.
 */
const FILTER_SHAPES = {
  [RuleKeys.title]: STRING,
  [RuleKeys.year]: RANGE,
  [RuleKeys.watched]: BOOLEAN,
  [RuleKeys.addedDaysAgo]: RANGE,
  [RuleKeys.addedToMediaServerDaysAgo]: RANGE,
  [RuleKeys.sizeOnDiskGb]: RANGE,
  [RuleKeys.certification]: STRING_LIST,
  [RuleKeys.hasFile]: BOOLEAN,
  [RuleKeys.fileSizeGb]: RANGE,
  [RuleKeys.releaseDaysAgo]: RANGE,
  [RuleKeys.fileContainer]: STRING_LIST,
  [RuleKeys.videoCodec]: STRING_LIST,
  [RuleKeys.audioCodec]: STRING_LIST,
  [RuleKeys.fileResolution]: STRING_LIST,
  [RuleKeys.labels]: STRING_LIST,
  [RuleKeys.monitored]: BOOLEAN,
  [RuleKeys.isFavorite]: BOOLEAN,
  [RuleKeys.tagIds]: INSTANCE_IDS,
  [RuleKeys.qualityProfileIds]: INSTANCE_IDS,
  [RuleKeys.genres]: STRING_LIST,
  [RuleKeys.studio]: STRING_LIST,
  [RuleKeys.runtimeMinutes]: RANGE,
  [RuleKeys.imdbRating]: RANGE,
  [RuleKeys.movieFileCount]: RANGE,
  [RuleKeys.releaseGroups]: STRING_LIST,
  [RuleKeys.inCinemasDaysAgo]: RANGE,
  [RuleKeys.physicalReleaseDaysAgo]: RANGE,
  [RuleKeys.digitalReleaseDaysAgo]: RANGE,
  [RuleKeys.collectionName]: STRING_LIST,
  [RuleKeys.isAvailable]: BOOLEAN,
  [RuleKeys.radarrStatus]: STRING,
  [RuleKeys.seriesStatus]: STRING,
  [RuleKeys.seriesType]: STRING,
  [RuleKeys.network]: STRING_LIST,
  [RuleKeys.communityRating]: RANGE,
  [RuleKeys.ended]: BOOLEAN,
  [RuleKeys.lastAiredDaysAgo]: RANGE,
  [RuleKeys.episodePercentage]: RANGE,
  [RuleKeys.seasonCount]: RANGE,
  [RuleKeys.episodeCount]: RANGE,
  [RuleKeys.nextAiringInDays]: RANGE,
  [RuleKeys.languageProfileIds]: INSTANCE_IDS,
  [RuleKeys.productionStatus]: STRING,
  [RuleKeys.requestStatus]: { dataType: DataTypes.string, value: RequestStatusSchema },
  [RuleKeys.hasIssue]: BOOLEAN,
  [RuleKeys.lastWatchedDaysAgo]: RANGE,
} as const satisfies { [K in RuleKey]: { dataType: DataTypeName; value: z.ZodType } };

type Shapes = typeof FILTER_SHAPES;
/** A rule's data type. */
export type DataTypeOf<K extends RuleKey> = Shapes[K]['dataType'];
/** The value a filter of a rule holds. */
export type RuleValue<K extends RuleKey> = z.output<Shapes[K]['value']>;
type ValueInputOf<K extends RuleKey> = z.input<Shapes[K]['value']>;

/**
 * The filter shapes read key by key. A plain annotation the compiler checks, so indexing with a generic
 * key gives that key's own entry rather than the union of every entry.
 */
const SHAPES_BY_KEY: {
  [K in RuleKey]: { dataType: DataTypeOf<K>; value: z.ZodType<RuleValue<K>, ValueInputOf<K>> };
} = FILTER_SHAPES;

/** A rule's data type, read from its entry. */
export function dataTypeOf<K extends RuleKey>(ruleKey: K): DataTypeOf<K> {
  return SHAPES_BY_KEY[ruleKey].dataType;
}

/**
 * One rule's filter: its key as a literal, its data type as its own literal (filled in from the
 * entry when not sent, refused when another), and its value under the entry's schema.
 */
function memberOf<K extends RuleKey>(ruleKey: K) {
  const rule = SHAPES_BY_KEY[ruleKey];
  return z
    .object({
      ruleKey: z.literal(ruleKey),
      dataType: z.literal(rule.dataType).default(rule.dataType),
      value: rule.value,
    })
    .strict();
}

export const FilterSchema = z.discriminatedUnion(
  'ruleKey',
  [
    memberOf(RuleKeys.title),
    memberOf(RuleKeys.year),
    memberOf(RuleKeys.watched),
    memberOf(RuleKeys.addedDaysAgo),
    memberOf(RuleKeys.addedToMediaServerDaysAgo),
    memberOf(RuleKeys.sizeOnDiskGb),
    memberOf(RuleKeys.certification),
    memberOf(RuleKeys.hasFile),
    memberOf(RuleKeys.fileSizeGb),
    memberOf(RuleKeys.releaseDaysAgo),
    memberOf(RuleKeys.fileContainer),
    memberOf(RuleKeys.videoCodec),
    memberOf(RuleKeys.audioCodec),
    memberOf(RuleKeys.fileResolution),
    memberOf(RuleKeys.labels),
    memberOf(RuleKeys.monitored),
    memberOf(RuleKeys.isFavorite),
    memberOf(RuleKeys.tagIds),
    memberOf(RuleKeys.qualityProfileIds),
    memberOf(RuleKeys.genres),
    memberOf(RuleKeys.studio),
    memberOf(RuleKeys.runtimeMinutes),
    memberOf(RuleKeys.imdbRating),
    memberOf(RuleKeys.movieFileCount),
    memberOf(RuleKeys.releaseGroups),
    memberOf(RuleKeys.inCinemasDaysAgo),
    memberOf(RuleKeys.physicalReleaseDaysAgo),
    memberOf(RuleKeys.digitalReleaseDaysAgo),
    memberOf(RuleKeys.collectionName),
    memberOf(RuleKeys.isAvailable),
    memberOf(RuleKeys.radarrStatus),
    memberOf(RuleKeys.seriesStatus),
    memberOf(RuleKeys.seriesType),
    memberOf(RuleKeys.network),
    memberOf(RuleKeys.communityRating),
    memberOf(RuleKeys.ended),
    memberOf(RuleKeys.lastAiredDaysAgo),
    memberOf(RuleKeys.episodePercentage),
    memberOf(RuleKeys.seasonCount),
    memberOf(RuleKeys.episodeCount),
    memberOf(RuleKeys.nextAiringInDays),
    memberOf(RuleKeys.languageProfileIds),
    memberOf(RuleKeys.productionStatus),
    memberOf(RuleKeys.requestStatus),
    memberOf(RuleKeys.hasIssue),
    memberOf(RuleKeys.lastWatchedDaysAgo),
  ],
  {
    // A filter naming no rule, or one the contract does not know, is refused with a message
    // saying which, not a bare "Invalid input". Non-objects keep Zod's own message.
    error: (issue) => {
      const { input } = issue;
      if (typeof input !== 'object' || input === null) return null;
      if (!('ruleKey' in input)) return 'Filter is missing its rule key';
      return `Unknown filter rule key: ${String(input.ruleKey)}`;
    },
  }
);
export type Filter = z.infer<typeof FilterSchema>;

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
/** Compile check: the parser's list names every rule key. */
const _everyRuleParsed: Same<Filter['ruleKey'], RuleKey> = true;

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

/** Whether a query's media joins an automation's set or is taken out of it. */
export const QueryRoleSchema = z.enum(['include', 'exclude']);
export type QueryRole = z.infer<typeof QueryRoleSchema>;

/** Whether the owner made an automation or Warden did. */
export const AutomationKindSchema = z.enum(['user', 'system']);
export type AutomationKind = z.infer<typeof AutomationKindSchema>;

export const AutomationQuerySchema = z
  .object({
    queryId: z.number(),
    role: QueryRoleSchema,
    sortOrder: z.number(),
  })
  .strict();

export const AutomationStatusSchema = z.enum(['active', 'disabled']);

export const AutomationSchema = z
  .object({
    id: z.number(),
    name: z.string(),
    kind: AutomationKindSchema,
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

/** The kinds of a provider's data Warden refreshes, each with its one writer. */
export const RefreshKindSchema = z.enum(['catalog', 'links', 'lists', 'facts', 'additions']);
export type RefreshKind = z.infer<typeof RefreshKindSchema>;

/**
 * When Warden last refreshed one kind of one provider's data, and whether the latest attempt
 * failed; times are unix seconds. A record with neither time is a provider never refreshed yet.
 */
export const RefreshRecordSchema = z.object({
  providerId: z.number(),
  provider: z.string(),
  kind: RefreshKindSchema,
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

/** The titles a run left out because a fact its conditions use is unknown for them: how many, and
 *  the facts they lack, by their labels. */
export const LeftOutSchema = z
  .object({ count: z.number().int().positive(), facts: z.array(z.string()).nonempty() })
  .strict();
export type LeftOut = z.infer<typeof LeftOutSchema>;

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
    /** The titles the run left out for an unknown fact, as the run was planned; null when none. */
    leftOut: LeftOutSchema.nullable(),
    createdAt: IsoDateSchema,
  })
  .strict();

/** What a run's task did to one source copy: done, not done, or not confirmed. */
export const ItemOutcomeSchema = z.enum(['done', 'notDone', 'unconfirmed']);

/** One source copy a run targeted, titled through its group; `deleted` once it left its source. */
export const RunItemSchema = z
  .object({
    id: z.number(),
    mediaItemId: z.number().nullable(),
    title: z.string().nullable(),
    year: z.number().nullable(),
    deleted: z.boolean(),
    outcome: ItemOutcomeSchema,
  })
  .strict();

export type AutomationStatus = z.infer<typeof AutomationStatusSchema>;
export type ItemOutcome = z.infer<typeof ItemOutcomeSchema>;
export type AutomationRunStatus = z.infer<typeof AutomationRunStatusSchema>;
export type AutomationLastRun = z.infer<typeof AutomationLastRunSchema>;
export type AutomationDto = z.infer<typeof AutomationSchema>;
export type AutomationRunDto = z.infer<typeof AutomationRunSchema>;
export type RunItemDto = z.infer<typeof RunItemSchema>;
export type RunTask = z.infer<typeof RunTaskSchema>;
export type MediaQueryRecord = z.infer<typeof MediaQueryRecordSchema>;
export type ProviderSummary = z.infer<typeof ProviderSchema>;
