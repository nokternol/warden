import type { MediaRuleDescriptor } from '@contract/media';
import { MediaRuleDescriptorSchema, RuleOptionSchemas } from '@contract/media';
import type { ContentType, RangeValue, RuleKey, RuleValue } from '@contract/schemas';
import { type DataTypeOf, type DataTypes, dataTypeOf, RuleKeys } from '@contract/schemas';
import { isOfferedProviderType, type Scope } from '@contract/scope';
import type { MetadataProviderType } from '../../database/schema';
import { type ReportedFactKey, reportersOf, SOURCE_OWNER } from '../providers';
import type { Library, LibraryCopy } from './libraryCache';
import type { MediaItem, MediaItemOf } from './mediaItem';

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

/** What a rule is, apart from its test: everything a rule is served, supplied and judged by, and
 *  the same for every content type it serves. */
export interface MediaRule {
  key: RuleKey;
  label: string;
  /** What the predicate reads: the content type's catalog record, or one reported fact. Who
   *  supplies a rule follows from it (`suppliersOf`). */
  reads: 'catalog' | ReportedFactKey;
  /** What a boolean rule's two values read as in the UI (*Monitored* / *Unmonitored*).
   *  Absent means the generic *Yes* / *No*. */
  valueLabels?: { true: string; false: string };
  /** The fixed values an enum-shaped `string` rule accepts, each with its display
   *  label; each value has the rule's own type. */
  options?: readonly { value: string; label: string }[];
  /** A shorter label for places the rule's section heading already gives context
   *  ("Status" under a "Series" heading). Absent means `label`. */
  shortLabel?: string;
  /** The section heading the rule is shown under. Absent for the universal controls
   *  (title, year) that sit outside every section. */
  group?: RuleGroup;
}

/** One rule for rule key K, serving content type C: its test takes exactly the value a filter of K
 *  holds, and its readers receive exactly the title type of C. It declares no data type: that
 *  comes from the contract by its key. Each reader is a property, so its parameter is checked
 *  strictly. */
export type RuleOf<K extends RuleKey, C extends ContentType = ContentType> = MediaRule & {
  key: K;
  predicate: (item: MediaItemOf[C], value: PredicateValue<K>) => boolean;
  /** For a range rule that reads one number per title: that number, or undefined when the title
   *  holds none. Its span over the library is the rule's held range. */
  numberOf?: (item: MediaItemOf[C]) => number | undefined;
  /** How the rule reads its options from the library copy, when they are not a fixed list: given
   *  one list of copies per content type it serves. */
  readOptions?: (
    copies: readonly (readonly LibraryCopy<C>[])[],
    library: Library,
    contentTypes: readonly C[]
  ) => unknown[];
};

/** The rules of rule key K: one definition serving both content types, or one per content type
 *  it serves. */
export type RuleEntry<K extends RuleKey> =
  | ({ both: RuleOf<K, ContentType> } & { [C in ContentType]?: never })
  | { [C in ContentType]?: RuleOf<K, C> };

/** The registry keyed by rule key: each key holds one entry. A missing key, or a predicate taking
 *  another key's value, fails to compile. */
export type RulesByKey = { readonly [K in RuleKey]: RuleEntry<K> };

/** An entry of any rule key. */
export type AnyRuleEntry = { [K in RuleKey]: RuleEntry<K> }[RuleKey];

/** The part of a rule its description reads. */
type DescribedRule<C extends ContentType> = MediaRule &
  Pick<RuleOf<RuleKey, C>, 'numberOf' | 'readOptions'>;

/** The section headings rules are grouped under in the filter bar. */
export type RuleGroup =
  'Movies' | 'Series' | 'Library' | 'Media server' | 'Play History' | 'Requests' | 'Metadata';

export type { MediaRuleDescriptor };

/** Reads one stored list of each active instance owning the rule's content types: every entry,
 *  used or not, its id the value, named by its instance. */
function instanceListOptions<C extends ContentType>(
  part: 'tags' | 'qualityProfiles' | 'languageProfiles'
): NonNullable<RuleOf<RuleKey, C>['readOptions']> {
  return (_copies, library, contentTypes) =>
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
 * A rule as the client sees it, with the content types it serves and those a live, offered
 * supplier serves it for, or `undefined` when the rule has no control to offer (a multi-value rule
 * naming no lookup, a string rule with no options).
 * Projects through the contract's `MediaRuleDescriptorSchema`, an allowlist that
 * drops every engine concern: the predicate and what it reads.
 */
export function toDescriptor(
  rule: MediaRule,
  resolved: {
    contentTypes: readonly ContentType[];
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

/** One case of a rule as the client sees it, given one list of copies per content type it serves. */
function describeCase<C extends ContentType>(
  rule: DescribedRule<C>,
  contentTypes: readonly C[],
  copies: readonly (readonly LibraryCopy<C>[])[],
  library: Library,
  scope: Scope
): MediaRuleDescriptor | undefined {
  const activeTypes = new Set(library.providers.map((p) => p.type));
  const suppliedFor = contentTypes.filter((c) =>
    offeredSuppliersOf(rule, c, scope).some((type) => activeTypes.has(type))
  );
  return toDescriptor(rule, {
    contentTypes,
    suppliedFor,
    options: optionsOf(rule, copies, library, contentTypes),
    heldRange: rule.numberOf && heldRangeOf(rule.numberOf, copies),
  });
}

/**
 * The descriptors a rule key is served as, given one read of the library copy: one for each case
 * of its entry that can be described. A case resolves what the copy decides: the content types a
 * live, offered supplier serves it for, and the options its reader finds.
 */
export function describeRule(
  entry: AnyRuleEntry,
  library: Library,
  scope: Scope
): MediaRuleDescriptor[] {
  const { movie, series } = library.copies;
  const descriptors =
    'both' in entry
      ? [describeCase(entry.both, ['movie', 'series'], [movie, series], library, scope)]
      : [
          entry.movie && describeCase(entry.movie, ['movie'], [movie], library, scope),
          entry.series && describeCase(entry.series, ['series'], [series], library, scope),
        ];
  return descriptors.flatMap((descriptor) => descriptor ?? []);
}

/** The span of `numberOf` over the given copies, or null when no copy holds one. Read in one
 *  pass, holding no list of the numbers, so any library size is one walk of its copies. */
function heldRangeOf<C extends ContentType>(
  numberOf: (item: MediaItemOf[C]) => number | undefined,
  copies: readonly (readonly LibraryCopy<C>[])[]
): { min: number; max: number } | null {
  let span: { min: number; max: number } | null = null;
  for (const list of copies) {
    for (const copy of list) {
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
function optionsOf<C extends ContentType>(
  rule: DescribedRule<C>,
  copies: readonly (readonly LibraryCopy<C>[])[],
  library: Library,
  contentTypes: readonly C[]
): readonly unknown[] | undefined {
  if (!rule.readOptions) return rule.options;
  const schema = OPTION_SCHEMAS[dataTypeOf(rule.key)];
  return rule
    .readOptions(copies, library, contentTypes)
    .filter((option) => schema?.safeParse(option).success);
}

/** Reads the distinct values `pick` gives over the given copies, sorted; an array contributes each
 *  element. Each value is its own label. */
function distinctValues<C extends ContentType>(
  pick: (item: MediaItemOf[C]) => string | string[] | undefined
): NonNullable<RuleOf<RuleKey, C>['readOptions']> {
  return (copies) =>
    [...new Set(copies.flatMap((list) => list.flatMap((copy) => pick(copy.item) ?? [])))]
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

/** The tagIds rule, the same for both content types. */
const TAGS = {
  key: RuleKeys.tagIds,
  label: 'Tags',
  reads: 'catalog',
  readOptions: instanceListOptions('tags'),
  predicate: (item, ids) => {
    return ids.some((id) => (item.tags ?? []).includes(id));
  },
} satisfies RuleOf<typeof RuleKeys.tagIds, ContentType>;

/** The qualityProfileIds rule, the same for both content types. */
const QUALITY_PROFILES = {
  key: RuleKeys.qualityProfileIds,
  label: 'Quality profile',
  reads: 'catalog',
  readOptions: instanceListOptions('qualityProfiles'),
  predicate: (item, ids) => {
    return item.qualityProfileId !== undefined && ids.includes(item.qualityProfileId);
  },
} satisfies RuleOf<typeof RuleKeys.qualityProfileIds, ContentType>;

/** The genres rule, the same for both content types. */
const GENRES = {
  key: RuleKeys.genres,
  label: 'Genres',
  reads: 'catalog',
  readOptions: distinctValues((item) => item.genres),
  predicate: (item, value) => {
    const genres = parseCsvStrings(value);
    return (item.genres ?? []).some((g) => genres.includes(g));
  },
} satisfies RuleOf<typeof RuleKeys.genres, ContentType>;

/** The studio rule, the same for both content types. */
const STUDIO = {
  key: RuleKeys.studio,
  label: 'Studio',
  reads: 'studio',
  readOptions: distinctValues((item) => item.studio),
  predicate: (item, value) => {
    if (!item.studio) return false;
    return parseCsvStrings(value).includes(item.studio);
  },
} satisfies RuleOf<typeof RuleKeys.studio, ContentType>;

export const MEDIA_RULES = {
  [RuleKeys.title]: {
    both: {
      key: RuleKeys.title,
      label: 'Title',
      reads: 'catalog',
      predicate: (item, value) => item.title.toLowerCase().includes(value.toLowerCase()),
    },
  },
  [RuleKeys.year]: {
    both: {
      key: RuleKeys.year,
      label: 'Year',
      reads: 'catalog',
      numberOf: yearOf,
      predicate: (item, value) => inRange(yearOf(item), value),
    },
  },
  [RuleKeys.watched]: {
    both: {
      key: RuleKeys.watched,
      label: 'Watched',
      group: 'Play History',
      reads: 'playCount',
      valueLabels: { true: 'Watched', false: 'Unwatched' },
      // A title with no play data is unknown, not unwatched: it matches neither value, so an
      // "unwatched" query never selects titles no provider has reported on.
      predicate: (item, value) => {
        if (item.playCount === undefined) return false;
        return item.playCount > 0 === value;
      },
    },
  },
  [RuleKeys.addedDaysAgo]: {
    both: {
      key: RuleKeys.addedDaysAgo,
      label: 'Added (days ago)',
      group: 'Library',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.addedDate) return false;
        return inRange(daysElapsed(item.addedDate), value);
      },
    },
  },
  [RuleKeys.addedToMediaServerDaysAgo]: {
    both: {
      key: RuleKeys.addedToMediaServerDaysAgo,
      label: 'Added to media server (days ago)',
      group: 'Media server',
      reads: 'addedToMediaServerAt',
      predicate: (item, value) => {
        if (!item.addedToMediaServerAt) return false;
        return inRange(daysElapsed(item.addedToMediaServerAt), value);
      },
    },
  },
  [RuleKeys.sizeOnDiskGb]: {
    both: {
      key: RuleKeys.sizeOnDiskGb,
      label: 'Size on disk (GB)',
      group: 'Library',
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.sizeOnDiskBytes === undefined) return false;
        return inRange(item.sizeOnDiskBytes / 1_073_741_824, value);
      },
    },
  },
  [RuleKeys.certification]: {
    both: {
      key: RuleKeys.certification,
      label: 'Certification',
      group: 'Library',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.certification) return false;
        const certs = parseCsvStrings(value).map((c) => c.toLowerCase());
        return certs.includes(item.certification.toLowerCase());
      },
    },
  },
  [RuleKeys.hasFile]: {
    both: {
      key: RuleKeys.hasFile,
      label: 'Has file',
      group: 'Library',
      reads: 'catalog',
      valueLabels: { true: 'Downloaded', false: 'Missing' },
      predicate: (item, value) => item.hasFile === value,
    },
  },
  [RuleKeys.fileSizeGb]: {
    both: {
      key: RuleKeys.fileSizeGb,
      label: 'File size (GB)',
      group: 'Media server',
      reads: 'fileSizeBytes',
      predicate: (item, value) => {
        if (item.fileSizeBytes === undefined) return false;
        return inRange(item.fileSizeBytes / 1_073_741_824, value);
      },
    },
  },
  [RuleKeys.releaseDaysAgo]: {
    both: {
      key: RuleKeys.releaseDaysAgo,
      label: 'Release date (days ago)',
      group: 'Media server',
      reads: 'releaseDate',
      predicate: (item, value) => {
        if (!item.releaseDate) return false;
        return inRange(daysElapsed(item.releaseDate), value);
      },
    },
  },
  [RuleKeys.fileContainer]: {
    both: {
      key: RuleKeys.fileContainer,
      label: 'File container',
      group: 'Media server',
      reads: 'fileContainer',
      readOptions: distinctValues((item) => item.fileContainer),
      predicate: (item, value) => {
        if (!item.fileContainer) return false;
        return parseCsvStrings(value).includes(item.fileContainer);
      },
    },
  },
  [RuleKeys.videoCodec]: {
    both: {
      key: RuleKeys.videoCodec,
      label: 'Video codec',
      group: 'Media server',
      reads: 'videoCodec',
      readOptions: distinctValues((item) => item.videoCodec),
      predicate: (item, value) => {
        if (!item.videoCodec) return false;
        return parseCsvStrings(value).includes(item.videoCodec);
      },
    },
  },
  [RuleKeys.audioCodec]: {
    both: {
      key: RuleKeys.audioCodec,
      label: 'Audio codec',
      group: 'Media server',
      reads: 'audioCodec',
      readOptions: distinctValues((item) => item.audioCodec),
      predicate: (item, value) => {
        if (!item.audioCodec) return false;
        return parseCsvStrings(value).includes(item.audioCodec);
      },
    },
  },
  [RuleKeys.fileResolution]: {
    both: {
      key: RuleKeys.fileResolution,
      label: 'File resolution',
      group: 'Media server',
      reads: 'fileResolution',
      readOptions: distinctValues((item) => item.fileResolution),
      predicate: (item, value) => {
        if (!item.fileResolution) return false;
        return parseCsvStrings(value).includes(item.fileResolution);
      },
    },
  },
  [RuleKeys.labels]: {
    both: {
      key: RuleKeys.labels,
      label: 'Labels',
      group: 'Media server',
      reads: 'labels',
      readOptions: distinctValues((item) => item.labels),
      predicate: (item, value) => {
        const labels = parseCsvStrings(value);
        return (item.labels ?? []).some((l) => labels.includes(l));
      },
    },
  },
  [RuleKeys.monitored]: {
    both: {
      key: RuleKeys.monitored,
      label: 'Monitored',
      group: 'Library',
      reads: 'catalog',
      valueLabels: { true: 'Monitored', false: 'Unmonitored' },
      predicate: (item, value) => item.monitored === value,
    },
  },
  [RuleKeys.isFavorite]: {
    both: {
      key: RuleKeys.isFavorite,
      label: 'Favorite',
      group: 'Media server',
      reads: 'isFavorite',
      valueLabels: { true: 'Favorited', false: 'Not Favorited' },
      // A title no media server reported a favourite flag for is unknown, not "not a favourite":
      // it matches neither value.
      predicate: (item, value) => item.isFavorite !== undefined && item.isFavorite === value,
    },
  },
  [RuleKeys.tagIds]: {
    movie: { ...TAGS, group: 'Movies' },
    series: { ...TAGS, group: 'Series' },
  },
  [RuleKeys.qualityProfileIds]: {
    movie: { ...QUALITY_PROFILES, group: 'Movies' },
    series: { ...QUALITY_PROFILES, group: 'Series' },
  },
  [RuleKeys.genres]: {
    movie: { ...GENRES, group: 'Movies' },
    series: { ...GENRES, group: 'Series' },
  },
  [RuleKeys.studio]: {
    movie: { ...STUDIO, group: 'Movies' },
    series: { ...STUDIO, group: 'Series' },
  },
  [RuleKeys.runtimeMinutes]: {
    movie: {
      key: RuleKeys.runtimeMinutes,
      label: 'Runtime (minutes)',
      group: 'Movies',
      reads: 'runtimeMinutes',
      predicate: (item, value) => {
        if (item.runtimeMinutes === undefined) return false;
        return inRange(item.runtimeMinutes, value);
      },
    },
  },
  [RuleKeys.imdbRating]: {
    movie: {
      key: RuleKeys.imdbRating,
      label: 'IMDB rating',
      group: 'Movies',
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.imdbRating === undefined) return false;
        return inRange(item.imdbRating, value);
      },
    },
  },
  [RuleKeys.movieFileCount]: {
    movie: {
      key: RuleKeys.movieFileCount,
      label: 'Movie file count',
      group: 'Movies',
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.movieFileCount === undefined) return false;
        return inRange(item.movieFileCount, value);
      },
    },
  },
  [RuleKeys.releaseGroups]: {
    movie: {
      key: RuleKeys.releaseGroups,
      label: 'Release group',
      group: 'Movies',
      reads: 'catalog',
      readOptions: distinctValues((item) => item.releaseGroups),
      predicate: (item, value) => {
        const groups = parseCsvStrings(value);
        return (item.releaseGroups ?? []).some((g) => groups.includes(g));
      },
    },
  },
  [RuleKeys.inCinemasDaysAgo]: {
    movie: {
      key: RuleKeys.inCinemasDaysAgo,
      label: 'In cinemas (days ago)',
      group: 'Movies',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.inCinemasDate) return false;
        return inRange(daysElapsed(item.inCinemasDate), value);
      },
    },
  },
  [RuleKeys.physicalReleaseDaysAgo]: {
    movie: {
      key: RuleKeys.physicalReleaseDaysAgo,
      label: 'Physical release (days ago)',
      group: 'Movies',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.physicalReleaseDate) return false;
        return inRange(daysElapsed(item.physicalReleaseDate), value);
      },
    },
  },
  [RuleKeys.digitalReleaseDaysAgo]: {
    movie: {
      key: RuleKeys.digitalReleaseDaysAgo,
      label: 'Digital release (days ago)',
      group: 'Movies',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.digitalReleaseDate) return false;
        return inRange(daysElapsed(item.digitalReleaseDate), value);
      },
    },
  },
  [RuleKeys.collectionName]: {
    movie: {
      key: RuleKeys.collectionName,
      label: 'Collection',
      group: 'Movies',
      reads: 'catalog',
      readOptions: distinctValues((item) => item.collectionName),
      predicate: (item, value) => {
        if (!item.collectionName) return false;
        return parseCsvStrings(value).includes(item.collectionName);
      },
    },
  },
  [RuleKeys.isAvailable]: {
    movie: {
      key: RuleKeys.isAvailable,
      label: 'Available',
      group: 'Movies',
      reads: 'catalog',
      valueLabels: { true: 'Available', false: 'Unavailable' },
      predicate: (item, value) => {
        return item.isAvailable === value;
      },
    },
  },
  [RuleKeys.radarrStatus]: {
    movie: {
      key: RuleKeys.radarrStatus,
      label: 'Radarr status',
      group: 'Movies',
      reads: 'catalog',
      options: [
        { value: 'tba', label: 'TBA' },
        { value: 'announced', label: 'Announced' },
        { value: 'inCinemas', label: 'In Cinemas' },
        { value: 'released', label: 'Released' },
        { value: 'deleted', label: 'Deleted' },
      ],
      predicate: (item, value) => {
        if (!item.radarrStatus) return false;
        return item.radarrStatus === value;
      },
    },
  },
  [RuleKeys.seriesStatus]: {
    series: {
      key: RuleKeys.seriesStatus,
      label: 'Series status',
      group: 'Series',
      reads: 'catalog',
      options: [
        { value: 'continuing', label: 'Continuing' },
        { value: 'ended', label: 'Ended' },
      ],
      shortLabel: 'Status',
      predicate: (item, value) => {
        return item.seriesStatus === value;
      },
    },
  },
  [RuleKeys.seriesType]: {
    series: {
      key: RuleKeys.seriesType,
      label: 'Series type',
      group: 'Series',
      reads: 'catalog',
      options: [
        { value: 'standard', label: 'Standard' },
        { value: 'anime', label: 'Anime' },
        { value: 'daily', label: 'Daily' },
      ],
      shortLabel: 'Type',
      predicate: (item, value) => {
        return item.seriesType === value;
      },
    },
  },
  [RuleKeys.network]: {
    series: {
      key: RuleKeys.network,
      label: 'Network',
      group: 'Series',
      reads: 'catalog',
      readOptions: distinctValues((item) => item.network),
      predicate: (item, value) => {
        if (!item.network) return false;
        return parseCsvStrings(value).includes(item.network);
      },
    },
  },
  [RuleKeys.communityRating]: {
    series: {
      key: RuleKeys.communityRating,
      label: 'Community rating',
      group: 'Series',
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.communityRating === undefined) return false;
        return inRange(item.communityRating, value);
      },
    },
  },
  [RuleKeys.ended]: {
    series: {
      key: RuleKeys.ended,
      label: 'Ended',
      group: 'Series',
      reads: 'catalog',
      valueLabels: { true: 'Finished', false: 'Running' },
      predicate: (item, value) => {
        return item.ended === value;
      },
    },
  },
  [RuleKeys.lastAiredDaysAgo]: {
    series: {
      key: RuleKeys.lastAiredDaysAgo,
      label: 'Last aired (days ago)',
      group: 'Series',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.lastAiredAt) return false;
        return inRange(daysElapsed(item.lastAiredAt), value);
      },
    },
  },
  [RuleKeys.episodePercentage]: {
    series: {
      key: RuleKeys.episodePercentage,
      label: 'Episode completion (%)',
      group: 'Series',
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.episodePercentage === undefined) return false;
        return inRange(item.episodePercentage, value);
      },
    },
  },
  [RuleKeys.seasonCount]: {
    series: {
      key: RuleKeys.seasonCount,
      label: 'Season count',
      group: 'Series',
      reads: 'catalog',
      predicate: (item, value) => {
        if (item.seasonCount === undefined) return false;
        return inRange(item.seasonCount, value);
      },
    },
  },
  [RuleKeys.episodeCount]: {
    series: {
      key: RuleKeys.episodeCount,
      label: 'Episode count',
      group: 'Series',
      reads: 'catalog',
      predicate: (item, value) => {
        const count = item.totalEpisodeCount ?? item.episodeCount;
        if (count === undefined) return false;
        return inRange(count, value);
      },
    },
  },
  [RuleKeys.nextAiringInDays]: {
    series: {
      key: RuleKeys.nextAiringInDays,
      label: 'Next airing (days)',
      group: 'Series',
      reads: 'catalog',
      predicate: (item, value) => {
        if (!item.nextAiring) return false;
        return inRange(daysUntil(item.nextAiring), value);
      },
    },
  },
  [RuleKeys.languageProfileIds]: {
    series: {
      key: RuleKeys.languageProfileIds,
      label: 'Language profile',
      group: 'Series',
      reads: 'catalog',
      readOptions: instanceListOptions('languageProfiles'),
      predicate: (item, ids) => {
        return item.languageProfileId !== undefined && ids.includes(item.languageProfileId);
      },
    },
  },
  [RuleKeys.productionStatus]: {
    both: {
      key: RuleKeys.productionStatus,
      label: 'Production status',
      group: 'Metadata',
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
  },
  [RuleKeys.requestStatus]: {
    both: {
      key: RuleKeys.requestStatus,
      label: 'Request status',
      group: 'Requests',
      reads: 'requestStatus',
      options: [
        { value: 'pending', label: 'Pending' },
        { value: 'approved', label: 'Approved' },
        { value: 'declined', label: 'Declined' },
        { value: 'failed', label: 'Failed' },
        { value: 'completed', label: 'Completed' },
      ],
      shortLabel: 'Status',
      predicate: (item, value) => {
        return item.requestStatus !== undefined && item.requestStatus === value;
      },
    },
  },
  [RuleKeys.hasIssue]: {
    both: {
      key: RuleKeys.hasIssue,
      label: 'Has issue',
      group: 'Requests',
      reads: 'hasIssue',
      valueLabels: { true: 'Has Issue', false: 'No Issue' },
      // Truthy/falsy: "has issue" treats unknown (null/undefined) and false alike as "no issue".
      predicate: (item, value) => Boolean(item.hasIssue) === value,
    },
  },
  [RuleKeys.lastWatchedDaysAgo]: {
    both: {
      key: RuleKeys.lastWatchedDaysAgo,
      label: 'Last watched (days ago)',
      group: 'Play History',
      reads: 'lastWatchedAt',
      predicate: (item, value) => {
        if (!item.lastWatchedAt) return false;
        return inRange(daysElapsed(item.lastWatchedAt), value);
      },
    },
  },
} satisfies RulesByKey;

/**
 * The provider types that supply what `rule` reads for one content type: that content type's
 * source for a catalog rule, every type declaring the reported fact otherwise.
 */
export function suppliersOf(rule: MediaRule, contentType: ContentType): MetadataProviderType[] {
  if (rule.reads !== 'catalog') return reportersOf(rule.reads);
  return [SOURCE_OWNER[contentType]];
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

/** The registry read key by key, so indexing with a generic key gives that key's own entry. */
const RULES_BY_KEY: RulesByKey = MEDIA_RULES;

/** The rule of `key` serving `contentType`, or undefined when it serves none. */
export function getRule<K extends RuleKey, C extends ContentType>(
  key: K,
  contentType: C
): RuleOf<K, C> | undefined {
  const entry: RuleEntry<K> = RULES_BY_KEY[key];
  if ('both' in entry) return entry.both;
  return entry[contentType];
}

// ─── Every reported fact must be read by at least one rule ────────────────────
// `reads` is declared per rule, not inferred (a predicate body isn't TS-introspectable): a
// reported fact no rule reads would be stored and merged onto the item, and never filterable, so
// it fails to compile here, naming it.
type _CaseOf<E> = E extends unknown ? E[keyof E] : never;
type _ReadFact = _CaseOf<(typeof MEDIA_RULES)[RuleKey]>['reads'];
type _ReportedFactWithNoRule = Exclude<ReportedFactKey, _ReadFact>;
const _everyReportedFactHasARule: Record<_ReportedFactWithNoRule, never> = {};
