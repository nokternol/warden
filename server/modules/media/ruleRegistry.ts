import type { MediaRuleDescriptor } from '@contract/media';
import { MediaRuleDescriptorSchema, RuleOptionSchemas } from '@contract/media';
import type { ContentType, RangeValue, RuleKey, RuleValue } from '@contract/schemas';
import { type DataTypeOf, type DataTypes, RuleKeys, dataTypeOf } from '@contract/schemas';
import { type Scope, isOfferedProviderType } from '@contract/scope';
import type { MetadataProviderType } from '../../database/schema';
import { type ReportedFactKey, type ReportedFacts, SOURCE_OWNER, reportersOf } from '../providers';
import type { Library } from './libraryCache';
import type { MediaItem } from './mediaItem';
import type { NormalizedMovie } from './movie';
import type { NormalizedSeries } from './series';

export type { NormalizedMovie } from './movie';
export type { NormalizedSeries } from './series';

export type { RangeValue };

/** What a predicate reads of a rule's value: for an `instance-ids` rule, the ids the copy's own
 *  instance minted, which the query engine has already narrowed the chosen ids to; every other
 *  data type's value as it is. */
type PredicateValue<K extends RuleKey> = K extends RuleKey
  ? DataTypeOf<K> extends (typeof DataTypes)['instance-ids']
    ? number[]
    : RuleValue<K>
  : never;

/** One rule for rule key K: its test takes exactly the value a filter of K holds. It declares no
 *  data type: that comes from the contract by its key. */
export type RuleOf<K extends RuleKey> = MediaRule & {
  key: K;
  predicate: (item: MediaItem, value: PredicateValue<K>) => boolean;
};

/** The registry keyed by rule key: each key holds its rules, one per content type. A missing key,
 *  or a predicate taking another key's value, fails to compile. */
export type RulesByKey = { readonly [K in RuleKey]: readonly RuleOf<K>[] };

/** The section headings rules are grouped under in the filter bar. */
export type RuleGroup =
  | 'Movies'
  | 'Series'
  | 'Library'
  | 'Media server'
  | 'Play History'
  | 'Requests'
  | 'Metadata';

/** What a rule is, apart from its test: everything a rule is served, supplied and judged by. */
export interface MediaRule {
  key: RuleKey;
  label: string;
  contentTypes: readonly ContentType[];
  /** What the predicate reads: the content type's catalog record, or one reported fact. Who
   *  supplies a rule follows from it (`suppliersOf`). */
  reads: 'catalog' | ReportedFactKey;
  /** True for rules whose values are a provider-*defined* id space (a quality profile id is
   *  minted by one instance) — the client must qualify these per instance when more than one
   *  is active. Flows into `MediaRuleDescriptor` automatically; the client learns the class
   *  from the registry projection instead of keeping its own list. */
  instanceScoped?: boolean;
  /** What a boolean rule's two values read as in the UI (*Monitored* / *Unmonitored*).
   *  Absent means the generic *Yes* / *No*. */
  valueLabels?: { true: string; false: string };
  /** The fixed values an enum-shaped `string`/`number` rule accepts, each with its display
   *  label; each value has the rule's own type. */
  options?: readonly { value: string | number; label: string }[];
  /** A shorter label for places the rule's section heading already gives context
   *  ("Status" under a "Series" heading). Absent means `label`. */
  shortLabel?: string;
  /** How the rule reads its options from the library copy, when they are not a fixed list. */
  readOptions?: OptionReader;
  /** For a range rule that reads one number per title: that number, or undefined when the title
   *  holds none. Its span over the library is the rule's held range. */
  numberOf?: (item: MediaItem) => number | undefined;
  /** The section heading the rule is shown under. Absent for the universal controls
   *  (title, year) that sit outside every section. */
  group?: RuleGroup;
}

export type { MediaRuleDescriptor };

/** How a rule reads its options from the library copy, given its content types. Owns no data. */
export type OptionReader = (library: Library, contentTypes: readonly ContentType[]) => unknown[];

/** Reads one stored list of each active instance owning the rule's content types: every entry,
 *  used or not, its id the value, named by its instance. */
function instanceListOptions(part: 'tags' | 'qualityProfiles' | 'languageProfiles'): OptionReader {
  return (library, contentTypes) =>
    library.providers
      .filter((p) => contentTypes.some((c) => SOURCE_OWNER[c] === p.type))
      .flatMap((p) =>
        (library.lists.get(p.id)?.[part] ?? []).map((entry) => ({
          value: entry.id,
          label: 'label' in entry ? entry.label : entry.name,
          providerId: p.id,
          providerName: p.name,
        }))
      );
}

/**
 * A rule as the client sees it, with the content types it is supplied for, or `undefined` when the rule has no control to
 * offer (a multi-value rule naming no lookup, a number rule with no options).
 * Projects through the contract's `MediaRuleDescriptorSchema`, an allowlist that
 * drops every engine concern: the predicate and what it reads.
 */
export function toDescriptor(
  rule: MediaRule,
  resolved: {
    suppliedFor: readonly ContentType[];
    options?: readonly unknown[];
    heldRange?: { min: number; max: number } | null;
  }
): MediaRuleDescriptor | undefined {
  const described = MediaRuleDescriptorSchema.safeParse({
    ...rule,
    dataType: dataTypeOf(rule.key),
    ...resolved,
  });
  return described.success ? described.data : undefined;
}

/**
 * The descriptor a rule is served as, given one read of the library copy, or `undefined` when it
 * is not served. Resolves what the copy decides: the content types a live, offered supplier serves
 * it for, and the options its reader finds.
 */
export function describeRule(
  rule: MediaRule,
  library: Library,
  scope: Scope
): MediaRuleDescriptor | undefined {
  const activeTypes = new Set(library.providers.map((p) => p.type));
  const suppliedFor = rule.contentTypes.filter((c) =>
    offeredSuppliersOf(rule, c, scope).some((type) => activeTypes.has(type))
  );
  return toDescriptor(rule, {
    suppliedFor,
    options: optionsOf(rule, library),
    heldRange: rule.numberOf && heldRangeOf(rule.numberOf, rule.contentTypes, library),
  });
}

/** The span of `numberOf` over the copies of `contentTypes`, or null when no copy holds one. Read
 *  in one pass, holding no list of the numbers, so any library size is one walk of its copies. */
function heldRangeOf(
  numberOf: (item: MediaItem) => number | undefined,
  contentTypes: readonly ContentType[],
  library: Library
): { min: number; max: number } | null {
  let span: { min: number; max: number } | null = null;
  for (const c of contentTypes) {
    for (const copy of library.copies[c]) {
      const n = numberOf(copy.item);
      if (n === undefined) continue;
      span = span ? { min: Math.min(span.min, n), max: Math.max(span.max, n) } : { min: n, max: n };
    }
  }
  return span;
}

/** The option shape of each data type that has one, read data type by data type. */
const OPTION_SCHEMAS: {
  readonly [D in DataTypeOf<RuleKey>]?: { safeParse(option: unknown): { success: boolean } };
} = RuleOptionSchemas;

/** The options a rule reads from the copy, each kept only if it has its data type's option shape,
 *  so one malformed stored entry never removes the rule; a rule with no reader keeps its own. */
function optionsOf(rule: MediaRule, library: Library): readonly unknown[] | undefined {
  if (!rule.readOptions) return rule.options;
  const schema = OPTION_SCHEMAS[dataTypeOf(rule.key)];
  return rule
    .readOptions(library, rule.contentTypes)
    .filter((option) => schema?.safeParse(option).success);
}

/** Reads the distinct values `pick` gives over the copies of the rule's content types, sorted;
 *  an array contributes each element. Each value is its own label. */
function distinctValues(pick: (item: MediaItem) => string | string[] | undefined): OptionReader {
  return (library, contentTypes) =>
    [
      ...new Set(
        contentTypes.flatMap((c) => library.copies[c].flatMap((copy) => pick(copy.item) ?? []))
      ),
    ]
      .filter(Boolean)
      .sort()
      .map((value) => ({ value, label: value }));
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function parseCsvStrings(value: string): string[] {
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function daysElapsed(isoDate: string): number {
  return Math.floor((Date.now() - Date.parse(isoDate)) / 86_400_000);
}

/** Mirror of `daysElapsed` for a forward-looking date — days *until* `isoDate`,
 *  not days since. Kept separate rather than negating `daysElapsed`'s result:
 *  a "days ago" rule and a "days until" rule read their min/max bounds in
 *  opposite directions, and this keeps that direction explicit at the call site. */
function daysUntil(isoDate: string): number {
  return Math.floor((Date.parse(isoDate) - Date.now()) / 86_400_000);
}

/** The earliest year a film was made; a year before it is a provider's placeholder, not a year. */
const FIRST_FILM_YEAR = 1888;

/** A title's year, or undefined when it holds none or only a placeholder. */
function yearOf(item: MediaItem): number | undefined {
  return item.year !== undefined && item.year >= FIRST_FILM_YEAR ? item.year : undefined;
}

/** Tests `actual` against a `{ min?, max? }` range value — either bound may be omitted. A title
 *  holding no number matches no range. */
function inRange(actual: number | undefined, { min, max }: RangeValue): boolean {
  if (actual === undefined) return false;
  if (min !== undefined && actual < min) return false;
  if (max !== undefined && actual > max) return false;
  return true;
}

// ─── Registry ─────────────────────────────────────────────────────────────────

export const MEDIA_RULES = {
  [RuleKeys.title]: [
    {
      key: RuleKeys.title,
      label: 'Title',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      predicate: (item, value) => item.title.toLowerCase().includes(value.toLowerCase()),
    },
  ],
  [RuleKeys.year]: [
    {
      key: RuleKeys.year,
      label: 'Year',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      numberOf: yearOf,
      predicate: (item, value) => inRange(yearOf(item), value),
    },
  ],
  [RuleKeys.watched]: [
    {
      key: RuleKeys.watched,
      label: 'Watched',
      group: 'Play History',
      contentTypes: ['movie', 'series'],
      reads: 'playCount',
      valueLabels: { true: 'Watched', false: 'Unwatched' },
      // A title with no play data is unknown, not unwatched: it matches neither value, so an
      // "unwatched" query never selects titles no provider has reported on.
      predicate: (item, value) => {
        if (item.playCount === undefined) return false;
        return item.playCount > 0 === value;
      },
    },
  ],
  [RuleKeys.addedDaysAgo]: [
    {
      key: RuleKeys.addedDaysAgo,
      label: 'Added (days ago)',
      group: 'Library',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.addedDate) return false;
        return inRange(daysElapsed(item.addedDate), value);
      },
    },
  ],
  [RuleKeys.addedToMediaServerDaysAgo]: [
    {
      key: RuleKeys.addedToMediaServerDaysAgo,
      label: 'Added to media server (days ago)',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'addedToMediaServerAt',
      predicate: (item, value) => {
        if (!item.addedToMediaServerAt) return false;
        return inRange(daysElapsed(item.addedToMediaServerAt), value);
      },
    },
  ],
  [RuleKeys.sizeOnDiskGb]: [
    {
      key: RuleKeys.sizeOnDiskGb,
      label: 'Size on disk (GB)',
      group: 'Library',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.sizeOnDiskBytes === undefined) return false;
        return inRange(item.sizeOnDiskBytes / 1_073_741_824, value);
      },
    },
  ],
  [RuleKeys.certification]: [
    {
      key: RuleKeys.certification,
      label: 'Certification',
      group: 'Library',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.certification) return false;
        const certs = parseCsvStrings(value).map((c) => c.toLowerCase());
        return certs.includes(item.certification.toLowerCase());
      },
    },
  ],
  [RuleKeys.hasFile]: [
    {
      key: RuleKeys.hasFile,
      label: 'Has file',
      group: 'Library',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      valueLabels: { true: 'Downloaded', false: 'Missing' },
      predicate: (item, value) => item.hasFile === value,
    },
  ],
  [RuleKeys.fileSizeGb]: [
    {
      key: RuleKeys.fileSizeGb,
      label: 'File size (GB)',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'fileSizeBytes',
      predicate: (item, value) => {
        if (item.fileSizeBytes === undefined) return false;
        return inRange(item.fileSizeBytes / 1_073_741_824, value);
      },
    },
  ],
  [RuleKeys.releaseDaysAgo]: [
    {
      key: RuleKeys.releaseDaysAgo,
      label: 'Release date (days ago)',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'releaseDate',
      predicate: (item, value) => {
        if (!item.releaseDate) return false;
        return inRange(daysElapsed(item.releaseDate), value);
      },
    },
  ],
  [RuleKeys.fileContainer]: [
    {
      key: RuleKeys.fileContainer,
      label: 'File container',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'fileContainer',
      readOptions: distinctValues((item) => item.fileContainer),
      predicate: (item, value) => {
        if (!item.fileContainer) return false;
        return parseCsvStrings(value).includes(item.fileContainer);
      },
    },
  ],
  [RuleKeys.videoCodec]: [
    {
      key: RuleKeys.videoCodec,
      label: 'Video codec',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'videoCodec',
      readOptions: distinctValues((item) => item.videoCodec),
      predicate: (item, value) => {
        if (!item.videoCodec) return false;
        return parseCsvStrings(value).includes(item.videoCodec);
      },
    },
  ],
  [RuleKeys.audioCodec]: [
    {
      key: RuleKeys.audioCodec,
      label: 'Audio codec',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'audioCodec',
      readOptions: distinctValues((item) => item.audioCodec),
      predicate: (item, value) => {
        if (!item.audioCodec) return false;
        return parseCsvStrings(value).includes(item.audioCodec);
      },
    },
  ],
  [RuleKeys.fileResolution]: [
    {
      key: RuleKeys.fileResolution,
      label: 'File resolution',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'fileResolution',
      readOptions: distinctValues((item) => item.fileResolution),
      predicate: (item, value) => {
        if (!item.fileResolution) return false;
        return parseCsvStrings(value).includes(item.fileResolution);
      },
    },
  ],
  [RuleKeys.labels]: [
    {
      key: RuleKeys.labels,
      label: 'Labels',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'labels',
      readOptions: distinctValues((item) => item.labels),
      predicate: (item, value) => {
        const labels = parseCsvStrings(value);
        return (item.labels ?? []).some((l) => labels.includes(l));
      },
    },
  ],
  [RuleKeys.monitored]: [
    {
      key: RuleKeys.monitored,
      label: 'Monitored',
      group: 'Library',
      contentTypes: ['movie', 'series'],
      reads: 'catalog',
      valueLabels: { true: 'Monitored', false: 'Unmonitored' },
      predicate: (item, value) => item.monitored === value,
    },
  ],
  [RuleKeys.isFavorite]: [
    {
      key: RuleKeys.isFavorite,
      label: 'Favorite',
      group: 'Media server',
      contentTypes: ['movie', 'series'],
      reads: 'isFavorite',
      valueLabels: { true: 'Favorited', false: 'Not Favorited' },
      // A title no media server reported a favourite flag for is unknown, not "not a favourite":
      // it matches neither value.
      predicate: (item, value) => item.isFavorite !== undefined && item.isFavorite === value,
    },
  ],
  [RuleKeys.tagIds]: [
    {
      key: RuleKeys.tagIds,
      label: 'Tags',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      readOptions: instanceListOptions('tags'),
      instanceScoped: true,
      predicate: (item, ids) => {
        return ids.some((id) => (item.tags ?? []).includes(id));
      },
    },
    {
      key: RuleKeys.tagIds,
      label: 'Tags',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      readOptions: instanceListOptions('tags'),
      instanceScoped: true,
      predicate: (item, ids) => {
        return ids.some((id) => (item.tags ?? []).includes(id));
      },
    },
  ],
  [RuleKeys.qualityProfileIds]: [
    {
      key: RuleKeys.qualityProfileIds,
      label: 'Quality profile',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      readOptions: instanceListOptions('qualityProfiles'),
      instanceScoped: true,
      predicate: (item, ids) => {
        return item.qualityProfileId !== undefined && ids.includes(item.qualityProfileId);
      },
    },
    {
      key: RuleKeys.qualityProfileIds,
      label: 'Quality profile',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      readOptions: instanceListOptions('qualityProfiles'),
      instanceScoped: true,
      predicate: (item, ids) => {
        return item.qualityProfileId !== undefined && ids.includes(item.qualityProfileId);
      },
    },
  ],
  [RuleKeys.genres]: [
    {
      key: RuleKeys.genres,
      label: 'Genres',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      readOptions: distinctValues((item) => item.genres),
      predicate: (item, value) => {
        const genres = parseCsvStrings(value);
        return (item.genres ?? []).some((g) => genres.includes(g));
      },
    },
    {
      key: RuleKeys.genres,
      label: 'Genres',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      readOptions: distinctValues((item) => item.genres),
      predicate: (item, value) => {
        const genres = parseCsvStrings(value);
        return (item.genres ?? []).some((g) => genres.includes(g));
      },
    },
  ],
  [RuleKeys.studio]: [
    {
      key: RuleKeys.studio,
      label: 'Studio',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'studio',
      readOptions: distinctValues((item) => item.studio),
      predicate: (item, value) => {
        if (!item.studio) return false;
        return parseCsvStrings(value).includes(item.studio);
      },
    },
    {
      key: RuleKeys.studio,
      label: 'Studio',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'studio',
      readOptions: distinctValues((item) => item.studio),
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (!series.studio) return false;
        return parseCsvStrings(value).includes(series.studio);
      },
    },
  ],
  [RuleKeys.runtimeMinutes]: [
    {
      key: RuleKeys.runtimeMinutes,
      label: 'Runtime (minutes)',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'runtimeMinutes',
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (movie.runtimeMinutes === undefined) return false;
        return inRange(movie.runtimeMinutes, value);
      },
    },
  ],
  [RuleKeys.imdbRating]: [
    {
      key: RuleKeys.imdbRating,
      label: 'IMDB rating',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (movie.imdbRating === undefined) return false;
        return inRange(movie.imdbRating, value);
      },
    },
  ],
  [RuleKeys.movieFileCount]: [
    {
      key: RuleKeys.movieFileCount,
      label: 'Movie file count',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (movie.movieFileCount === undefined) return false;
        return inRange(movie.movieFileCount, value);
      },
    },
  ],
  [RuleKeys.releaseGroups]: [
    {
      key: RuleKeys.releaseGroups,
      label: 'Release group',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      readOptions: distinctValues((item) => (item as NormalizedMovie).releaseGroups),
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        const groups = parseCsvStrings(value);
        return (movie.releaseGroups ?? []).some((g) => groups.includes(g));
      },
    },
  ],
  [RuleKeys.inCinemasDaysAgo]: [
    {
      key: RuleKeys.inCinemasDaysAgo,
      label: 'In cinemas (days ago)',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (!movie.inCinemasDate) return false;
        return inRange(daysElapsed(movie.inCinemasDate), value);
      },
    },
  ],
  [RuleKeys.physicalReleaseDaysAgo]: [
    {
      key: RuleKeys.physicalReleaseDaysAgo,
      label: 'Physical release (days ago)',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (!movie.physicalReleaseDate) return false;
        return inRange(daysElapsed(movie.physicalReleaseDate), value);
      },
    },
  ],
  [RuleKeys.digitalReleaseDaysAgo]: [
    {
      key: RuleKeys.digitalReleaseDaysAgo,
      label: 'Digital release (days ago)',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (!movie.digitalReleaseDate) return false;
        return inRange(daysElapsed(movie.digitalReleaseDate), value);
      },
    },
  ],
  [RuleKeys.collectionName]: [
    {
      key: RuleKeys.collectionName,
      label: 'Collection',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      readOptions: distinctValues((item) => (item as NormalizedMovie).collectionName),
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (!movie.collectionName) return false;
        return parseCsvStrings(value).includes(movie.collectionName);
      },
    },
  ],
  [RuleKeys.isAvailable]: [
    {
      key: RuleKeys.isAvailable,
      label: 'Available',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      valueLabels: { true: 'Available', false: 'Unavailable' },
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        return movie.isAvailable === value;
      },
    },
  ],
  [RuleKeys.radarrStatus]: [
    {
      key: RuleKeys.radarrStatus,
      label: 'Radarr status',
      group: 'Movies',
      contentTypes: ['movie'],
      reads: 'catalog',
      options: [
        { value: 'tba', label: 'TBA' },
        { value: 'announced', label: 'Announced' },
        { value: 'inCinemas', label: 'In Cinemas' },
        { value: 'released', label: 'Released' },
        { value: 'deleted', label: 'Deleted' },
      ],
      predicate: (item, value) => {
        const movie = item as NormalizedMovie;
        if (!movie.radarrStatus) return false;
        return movie.radarrStatus === value;
      },
    },
  ],
  [RuleKeys.seriesStatus]: [
    {
      key: RuleKeys.seriesStatus,
      label: 'Series status',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      options: [
        { value: 'continuing', label: 'Continuing' },
        { value: 'ended', label: 'Ended' },
      ],
      shortLabel: 'Status',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        return series.seriesStatus === value;
      },
    },
  ],
  [RuleKeys.seriesType]: [
    {
      key: RuleKeys.seriesType,
      label: 'Series type',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      options: [
        { value: 'standard', label: 'Standard' },
        { value: 'anime', label: 'Anime' },
        { value: 'daily', label: 'Daily' },
      ],
      shortLabel: 'Type',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        return series.seriesType === value;
      },
    },
  ],
  [RuleKeys.network]: [
    {
      key: RuleKeys.network,
      label: 'Network',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      readOptions: distinctValues((item) => (item as NormalizedSeries).network),
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (!series.network) return false;
        return parseCsvStrings(value).includes(series.network);
      },
    },
  ],
  [RuleKeys.communityRating]: [
    {
      key: RuleKeys.communityRating,
      label: 'Community rating',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (series.communityRating === undefined) return false;
        return inRange(series.communityRating, value);
      },
    },
  ],
  [RuleKeys.ended]: [
    {
      key: RuleKeys.ended,
      label: 'Ended',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      valueLabels: { true: 'Finished', false: 'Running' },
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        return series.ended === value;
      },
    },
  ],
  [RuleKeys.lastAiredDaysAgo]: [
    {
      key: RuleKeys.lastAiredDaysAgo,
      label: 'Last aired (days ago)',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (!series.lastAiredAt) return false;
        return inRange(daysElapsed(series.lastAiredAt), value);
      },
    },
  ],
  [RuleKeys.episodePercentage]: [
    {
      key: RuleKeys.episodePercentage,
      label: 'Episode completion (%)',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (series.episodePercentage === undefined) return false;
        return inRange(series.episodePercentage, value);
      },
    },
  ],
  [RuleKeys.seasonCount]: [
    {
      key: RuleKeys.seasonCount,
      label: 'Season count',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (series.seasonCount === undefined) return false;
        return inRange(series.seasonCount, value);
      },
    },
  ],
  [RuleKeys.episodeCount]: [
    {
      key: RuleKeys.episodeCount,
      label: 'Episode count',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        const count = series.totalEpisodeCount ?? series.episodeCount;
        if (count === undefined) return false;
        return inRange(count, value);
      },
    },
  ],
  [RuleKeys.nextAiringInDays]: [
    {
      key: RuleKeys.nextAiringInDays,
      label: 'Next airing (days)',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      predicate: (item, value) => {
        const series = item as NormalizedSeries;
        if (!series.nextAiring) return false;
        return inRange(daysUntil(series.nextAiring), value);
      },
    },
  ],
  [RuleKeys.languageProfileIds]: [
    {
      key: RuleKeys.languageProfileIds,
      label: 'Language profile',
      group: 'Series',
      contentTypes: ['series'],
      reads: 'catalog',
      readOptions: instanceListOptions('languageProfiles'),
      instanceScoped: true,
      predicate: (item, ids) => {
        const series = item as NormalizedSeries;
        return series.languageProfileId !== undefined && ids.includes(series.languageProfileId);
      },
    },
  ],
  [RuleKeys.productionStatus]: [
    {
      key: RuleKeys.productionStatus,
      label: 'Production status',
      group: 'Metadata',
      contentTypes: ['movie', 'series'],
      reads: 'productionStatus',
      options: [
        { value: 'Released', label: 'Released' },
        { value: 'In Production', label: 'In Production' },
        { value: 'Ended', label: 'Ended' },
        { value: 'Returning Series', label: 'Returning Series' },
        { value: 'Canceled', label: 'Canceled' },
      ],
      shortLabel: 'Status',
      predicate: (item, value) => {
        if (!item.productionStatus) return false;
        return item.productionStatus === value;
      },
    },
  ],
  [RuleKeys.requestStatus]: [
    {
      key: RuleKeys.requestStatus,
      label: 'Request status',
      group: 'Requests',
      contentTypes: ['movie', 'series'],
      reads: 'requestStatus',
      options: [
        { value: 1, label: 'Pending' },
        { value: 2, label: 'Approved' },
        { value: 3, label: 'Declined' },
        { value: 4, label: 'Available' },
      ],
      shortLabel: 'Status',
      predicate: (item, value) => {
        return item.requestStatus !== undefined && item.requestStatus === value;
      },
    },
  ],
  [RuleKeys.hasIssue]: [
    {
      key: RuleKeys.hasIssue,
      label: 'Has issue',
      group: 'Requests',
      contentTypes: ['movie', 'series'],
      reads: 'hasIssue',
      valueLabels: { true: 'Has Issue', false: 'No Issue' },
      // Truthy/falsy: "has issue" treats unknown (null/undefined) and false alike as "no issue".
      predicate: (item, value) => Boolean(item.hasIssue) === value,
    },
  ],
  [RuleKeys.lastWatchedDaysAgo]: [
    {
      key: RuleKeys.lastWatchedDaysAgo,
      label: 'Last watched (days ago)',
      group: 'Play History',
      contentTypes: ['movie', 'series'],
      reads: 'lastWatchedAt',
      predicate: (item, value) => {
        if (!item.lastWatchedAt) return false;
        return inRange(daysElapsed(item.lastWatchedAt), value);
      },
    },
  ],
} satisfies RulesByKey;

/**
 * The provider types that supply what `rule` reads: the content type's source for a catalog rule,
 * every type declaring the reported fact otherwise. With no content type, the union over the
 * rule's content types.
 */
export function suppliersOf(rule: MediaRule, contentType?: ContentType): MetadataProviderType[] {
  if (rule.reads !== 'catalog') return reportersOf(rule.reads);
  const contentTypes = contentType ? [contentType] : rule.contentTypes;
  return [...new Set(contentTypes.map((c) => SOURCE_OWNER[c]))];
}

/**
 * The suppliers of what `rule` reads for one content type whose provider type is offered. Whether
 * one is active is the caller's question, asked of its own copy of the library.
 */
export function offeredSuppliersOf(
  rule: MediaRule,
  contentType: ContentType,
  declared: Scope
): MetadataProviderType[] {
  return suppliersOf(rule, contentType).filter((type) => isOfferedProviderType(declared, type));
}

// ─── Lookup ───────────────────────────────────────────────────────────────────

/** The registry read key by key, so indexing with a generic key gives that key's own rules. */
const RULES_BY_KEY: RulesByKey = MEDIA_RULES;

export function getRule<K extends RuleKey>(
  key: K,
  contentType: ContentType
): RuleOf<K> | undefined {
  return RULES_BY_KEY[key].find((rule) => rule.contentTypes.includes(contentType));
}

// ─── Every reported fact must be read by at least one rule ────────────────────
// `reads` is declared per rule, not inferred (a predicate body isn't TS-introspectable): a
// reported fact no rule reads would be stored and merged onto the item, and never filterable, so
// it fails to compile here, naming it.
type _ReadFact = (typeof MEDIA_RULES)[RuleKey][number]['reads'];
type _ReportedFactWithNoRule = Exclude<ReportedFactKey, _ReadFact>;
const _everyReportedFactHasARule: Record<_ReportedFactWithNoRule, never> = {};
