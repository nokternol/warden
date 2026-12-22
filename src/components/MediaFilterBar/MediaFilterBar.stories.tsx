import type { MediaRuleDescriptor } from '@contract/media';
import { DataTypes, RuleKeys } from '@contract/schemas';
import type { Story } from '@ladle/react';
import { useState } from 'react';
import { MediaFilterBar } from './index';
import { instanceOption, type ServedOptions, servedWith, textOptions } from './servedRules';
import { storyFilters, useStoryFilters } from './storyFilters';

// ─── Mock data ────────────────────────────────────────────────────────────────

const MOVIE_TAGS = [
  instanceOption(1, '4K', 1, 'Radarr'),
  instanceOption(2, 'Remux', 1, 'Radarr'),
  instanceOption(3, 'HDR', 1, 'Radarr'),
  instanceOption(4, 'BluRay', 1, 'Radarr'),
];
const SERIES_TAGS = [
  instanceOption(1, 'Anime', 2, 'Sonarr'),
  instanceOption(2, 'Ongoing', 2, 'Sonarr'),
  instanceOption(3, 'Kids', 2, 'Sonarr'),
];
const MOVIE_QUALITY_PROFILES = [
  instanceOption(1, 'Ultra-HD', 1, 'Radarr'),
  instanceOption(2, 'HD-1080p', 1, 'Radarr'),
  instanceOption(3, 'SD', 1, 'Radarr'),
];
const SERIES_QUALITY_PROFILES = [
  instanceOption(1, 'Ultra-HD', 2, 'Sonarr'),
  instanceOption(2, 'HD-720p/1080p', 2, 'Sonarr'),
];

// Two active Radarr instances — a 4k-only library and a standard-quality one —
// exercising the grouped, instance-qualified dropdown (§10). Sonarr stays
// single-instance so the Series group renders exactly as it does today.
const MULTI_INSTANCE_MOVIE_TAGS = [
  instanceOption(1, '4K', 1, 'Radarr 4K'),
  instanceOption(2, 'Remux', 1, 'Radarr 4K'),
  instanceOption(1, 'Anime', 3, 'Radarr Standard'),
  instanceOption(2, 'Kids', 3, 'Radarr Standard'),
];
const MULTI_INSTANCE_MOVIE_QUALITY_PROFILES = [
  instanceOption(1, 'Ultra-HD', 1, 'Radarr 4K'),
  instanceOption(2, 'HD-1080p', 3, 'Radarr Standard'),
  instanceOption(3, 'SD', 3, 'Radarr Standard'),
];

const SHARED_OPTIONS: ServedOptions['shared'] = {
  network: textOptions([
    'Netflix',
    'HBO',
    'Apple TV+',
    'Disney+',
    'Hulu',
    'Prime Video',
    'Peacock',
  ]),
  studio: textOptions(['Legendary Pictures', 'Warner Bros', 'Universal', 'A24', 'AMC Studios']),
  fileContainer: textOptions(['mkv', 'mp4', 'avi']),
  videoCodec: textOptions(['h264', 'hevc', 'mpeg2video']),
  audioCodec: textOptions(['aac', 'dts', 'ac3']),
  fileResolution: textOptions(['2160', '1080', '720', 'sd']),
  labels: textOptions(['4K', 'HDR', 'Favorites']),
  releaseGroups: textOptions(['SPARKS', 'RARBG', 'FraMeSToR', 'CMRG']),
  collectionName: textOptions([
    'The Matrix Collection',
    'Rocky Collection',
    'James Bond Collection',
  ]),
  languageProfileIds: [
    instanceOption(1, 'English', 2, 'Sonarr'),
    instanceOption(2, 'English/Japanese', 2, 'Sonarr'),
  ],
};
const MOVIE_GENRES = textOptions([
  'Action',
  'Comedy',
  'Crime',
  'Drama',
  'Horror',
  'Sci-Fi',
  'Thriller',
  'Western',
]);
const SERIES_OPTIONS: ServedOptions['series'] = {
  tagIds: SERIES_TAGS,
  qualityProfileIds: SERIES_QUALITY_PROFILES,
  genres: textOptions(['Animation', 'Comedy', 'Crime', 'Drama', 'Reality', 'Sci-Fi', 'Talk']),
};

const YEAR_RANGE = { min: 1980, max: 2024 };

/** A library holding no values: every rule keeps the empty options its fixture serves. */
const NO_OPTIONS: ServedOptions = {};

const RICH_OPTIONS: ServedOptions = {
  movie: { tagIds: MOVIE_TAGS, qualityProfileIds: MOVIE_QUALITY_PROFILES, genres: MOVIE_GENRES },
  series: SERIES_OPTIONS,
  shared: SHARED_OPTIONS,
};

const MULTI_INSTANCE_OPTIONS: ServedOptions = {
  movie: {
    tagIds: MULTI_INSTANCE_MOVIE_TAGS,
    qualityProfileIds: MULTI_INSTANCE_MOVIE_QUALITY_PROFILES,
    genres: MOVIE_GENRES,
  },
  series: SERIES_OPTIONS,
  shared: SHARED_OPTIONS,
};

// The full rule set — mirrors `MEDIA_RULES` (server/modules/media/ruleRegistry.ts).
/** A descriptor plus the providers that supply it, only so `rulesFor` can name the content types
 *  each rule is supplied for, as `/api/rules` does. Never on the wire. */
type GatedRule = MediaRuleDescriptor & { providers: readonly string[] };

const ALL_RULES: GatedRule[] = [
  {
    key: 'title',
    label: 'Title',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string',
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'year',
    label: 'Year',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    heldRange: YEAR_RANGE,
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'watched',
    label: 'Watched',
    group: 'Play History',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Watched', false: 'Unwatched' },
    providers: ['TAUTULLI'],
  },
  {
    key: 'addedDaysAgo',
    label: 'Added (days ago)',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'sizeOnDiskGb',
    label: 'Size on disk (GB)',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'hasFile',
    label: 'Has file',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Downloaded', false: 'Missing' },
    providers: ['RADARR', 'SONARR'],
  },
  {
    key: 'tagIds',
    label: 'Tags',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'instance-ids',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'qualityProfileIds',
    label: 'Quality profile',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'instance-ids',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'genres',
    label: 'Genres',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'imdbRating',
    label: 'IMDB rating',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'movieFileCount',
    label: 'Movie file count',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'releaseGroups',
    label: 'Release group',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'inCinemasDaysAgo',
    label: 'In cinemas (days ago)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'physicalReleaseDaysAgo',
    label: 'Physical release (days ago)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'digitalReleaseDaysAgo',
    label: 'Digital release (days ago)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['RADARR'],
  },
  {
    key: 'collectionName',
    label: 'Collection',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['RADARR'],
  },
  {
    key: 'isAvailable',
    label: 'Available',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'boolean',
    valueLabels: { true: 'Available', false: 'Unavailable' },
    providers: ['RADARR'],
  },
  {
    key: 'radarrStatus',
    label: 'Radarr status',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string',
    options: [
      { value: 'tba', label: 'TBA' },
      { value: 'announced', label: 'Announced' },
      { value: 'inCinemas', label: 'In Cinemas' },
      { value: 'released', label: 'Released' },
      { value: 'deleted', label: 'Deleted' },
    ],
    providers: ['RADARR'],
  },
  {
    key: 'studio',
    label: 'Studio',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'monitored',
    label: 'Monitored',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'boolean',
    valueLabels: { true: 'Monitored', false: 'Unmonitored' },
    providers: ['SONARR'],
  },
  {
    key: 'seriesStatus',
    label: 'Series status',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string',
    options: [
      { value: 'continuing', label: 'Continuing' },
      { value: 'ended', label: 'Ended' },
    ],
    shortLabel: 'Status',
    providers: ['SONARR'],
  },
  {
    key: 'tagIds',
    label: 'Tags',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'qualityProfileIds',
    label: 'Quality profile',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'genres',
    label: 'Genres',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string-list',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'languageProfileIds',
    label: 'Language profile',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'seriesType',
    label: 'Series type',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string',
    options: [
      { value: 'standard', label: 'Standard' },
      { value: 'anime', label: 'Anime' },
      { value: 'daily', label: 'Daily' },
    ],
    shortLabel: 'Type',
    providers: ['SONARR'],
  },
  {
    key: 'network',
    label: 'Network',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string-list',
    options: [],
    providers: ['SONARR'],
  },
  {
    key: 'studio',
    label: 'Studio',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'communityRating',
    label: 'Community rating',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
    providers: ['SONARR'],
  },
  {
    key: 'ended',
    label: 'Ended',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'boolean',
    valueLabels: { true: 'Finished', false: 'Running' },
    providers: ['SONARR'],
  },
  {
    key: 'lastAiredDaysAgo',
    label: 'Last aired (days ago)',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
    providers: ['SONARR'],
  },
  {
    key: 'episodePercentage',
    label: 'Episode completion (%)',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
    providers: ['SONARR'],
  },
  {
    key: 'lastWatchedDaysAgo',
    label: 'Last watched (days ago)',
    group: 'Play History',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['TAUTULLI', 'PLEX', 'JELLYFIN'],
  },
  {
    key: 'runtimeMinutes',
    label: 'Runtime (minutes)',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'fileSizeBytes',
    label: 'File size (bytes)',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'releaseDaysAgo',
    label: 'Release date (days ago)',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'fileContainer',
    label: 'File container',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'videoCodec',
    label: 'Video codec',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'audioCodec',
    label: 'Audio codec',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'fileResolution',
    label: 'File resolution',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'labels',
    label: 'Labels',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string-list',
    options: [],
    providers: ['PLEX', 'JELLYFIN'],
  },
  {
    key: 'addedToMediaServerDaysAgo',
    label: 'Added to media server (days ago)',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    providers: ['JELLYFIN'],
  },
  {
    key: 'isFavorite',
    label: 'Favorite',
    group: 'Media server',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Favorited', false: 'Not Favorited' },
    providers: ['JELLYFIN'],
  },
];

/** Every offered rule, as `/api/rules` serves it: supplied for its content types when one of
 *  its providers is configured, otherwise for none. */
function rulesFor(configuredTypes: Set<string>): MediaRuleDescriptor[] {
  return ALL_RULES.map(({ providers, ...descriptor }) => ({
    ...descriptor,
    suppliedFor: providers.some((sp) => configuredTypes.has(sp)) ? descriptor.contentTypes : [],
  }));
}

// ─── Wrapper ──────────────────────────────────────────────────────────────────

const CONFIGURED_TYPE_OPTIONS = {
  'All providers': new Set(['RADARR', 'SONARR', 'TAUTULLI', 'PLEX', 'JELLYFIN']),
  'Movies only (Radarr)': new Set(['RADARR']),
  'Series only (Sonarr)': new Set(['SONARR']),
  'Movies + Tautulli': new Set(['RADARR', 'TAUTULLI']),
  'Tautulli only': new Set(['TAUTULLI']),
  'Plex only': new Set(['PLEX']),
  'Jellyfin only': new Set(['JELLYFIN']),
};

type WrapperArgs = {
  configuredTypes: keyof typeof CONFIGURED_TYPE_OPTIONS;
  richLists: boolean;
  mobileOpen: boolean;
  multiInstance?: boolean;
};

function FilterBarWrapper({
  configuredTypes = 'All providers',
  richLists = true,
  mobileOpen: initialMobileOpen = false,
  multiInstance = false,
}: WrapperArgs) {
  const { filters, onFilterChange, clear, isActive } = useStoryFilters();
  const [mobileOpen, setMobileOpen] = useState(initialMobileOpen);

  const types =
    CONFIGURED_TYPE_OPTIONS[configuredTypes] ?? CONFIGURED_TYPE_OPTIONS['All providers'];
  const options = multiInstance ? MULTI_INSTANCE_OPTIONS : richLists ? RICH_OPTIONS : NO_OPTIONS;

  const activeQualifier = filters.movie
    .map(({ value }) =>
      Array.isArray(value) &&
      value.length > 0 &&
      typeof value[0] === 'object' &&
      'providerId' in value[0]
        ? value[0].providerId
        : undefined
    )
    .find((providerId) => providerId !== undefined);
  const title = filters.movie.find((f) => f.ruleKey === 'title')?.value;
  const activeInstanceName = activeQualifier
    ? MULTI_INSTANCE_MOVIE_TAGS.find((o) => o.providerId === activeQualifier)?.providerName
    : undefined;

  return (
    <div className="bg-surface-bg min-h-screen">
      <div className="px-6 py-2 bg-surface-elevated border-b border-border">
        <span className="text-xs text-text-muted font-mono">
          filter state:{' '}
          <span className={isActive ? 'text-primary-text' : 'text-text-muted'}>
            {isActive ? 'active' : 'default'}
          </span>
          {title && <span className="ml-2 text-text-secondary">title="{String(title)}"</span>}
          {activeInstanceName && (
            <span className="ml-2 text-text-secondary">qualified to: {activeInstanceName}</span>
          )}
        </span>
      </div>

      <MediaFilterBar
        rules={servedWith(rulesFor(types), options)}
        filters={filters}
        askedFilters={filters}
        onFilterChange={onFilterChange}
        onFilterType={onFilterChange}
        clearAll={clear}
        isActive={isActive}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
    </div>
  );
}

// ─── Shared argTypes ──────────────────────────────────────────────────────────

const sharedArgTypes = {
  configuredTypes: {
    control: { type: 'radio' as const },
    options: Object.keys(CONFIGURED_TYPE_OPTIONS),
    description: 'Which media providers are configured',
  },
  richLists: {
    control: { type: 'boolean' as const },
    description: 'Give multi-value rules options: tags, profiles, genres, networks and the rest',
  },
  mobileOpen: {
    control: { type: 'boolean' as const },
    description: 'Open the mobile filter sheet',
  },
  multiInstance: {
    control: { type: 'boolean' as const },
    description: 'Simulate two active Radarr instances (grouped, qualified tag/profile options)',
  },
};

// ─── Stories ──────────────────────────────────────────────────────────────────

export const Interactive: Story<WrapperArgs> = (args) => <FilterBarWrapper {...args} />;
Interactive.args = { configuredTypes: 'All providers', richLists: true, mobileOpen: false };
Interactive.argTypes = sharedArgTypes;

export const MoviesOnly: Story<WrapperArgs> = (args) => <FilterBarWrapper {...args} />;
MoviesOnly.args = { configuredTypes: 'Movies only (Radarr)', richLists: true, mobileOpen: false };
MoviesOnly.argTypes = sharedArgTypes;

export const SeriesOnly: Story<WrapperArgs> = (args) => <FilterBarWrapper {...args} />;
SeriesOnly.args = { configuredTypes: 'Series only (Sonarr)', richLists: true, mobileOpen: false };
SeriesOnly.argTypes = sharedArgTypes;

export const EmptyLibrary: Story<WrapperArgs> = (args) => <FilterBarWrapper {...args} />;
EmptyLibrary.args = { configuredTypes: 'All providers', richLists: false, mobileOpen: false };
EmptyLibrary.argTypes = sharedArgTypes;

export const MobileSheet: Story<WrapperArgs> = (args) => <FilterBarWrapper {...args} />;
MobileSheet.args = { configuredTypes: 'All providers', richLists: true, mobileOpen: true };
MobileSheet.argTypes = sharedArgTypes;

// Two active Radarr instances ("Radarr 4K" / "Radarr Standard") — Tags and
// Quality profile render as labeled per-instance sections, and picking values
// from only one section qualifies the entry to that instance (§10). Sonarr
// stays single-instance, so the Series group renders exactly as it does
// today — the byte-identical-with-one-instance guarantee, visible side by
// side in the same story.
export const MultiInstance: Story<WrapperArgs> = (args) => <FilterBarWrapper {...args} />;
MultiInstance.args = {
  configuredTypes: 'All providers',
  richLists: true,
  mobileOpen: false,
  multiInstance: true,
};
MultiInstance.argTypes = sharedArgTypes;

export const WithActiveFilters: Story = () => {
  const { filters, onFilterChange, clear } = useStoryFilters(
    storyFilters({
      shared: [
        { ruleKey: RuleKeys.watched, dataType: DataTypes.boolean, value: false },
        { ruleKey: RuleKeys.year, dataType: DataTypes.range, value: { min: 2010 } },
        { ruleKey: RuleKeys.hasFile, dataType: DataTypes.boolean, value: true },
      ],
      series: [
        { ruleKey: RuleKeys.seriesStatus, dataType: DataTypes.string, value: 'continuing' },
        { ruleKey: RuleKeys.seriesType, dataType: DataTypes.string, value: 'anime' },
      ],
    })
  );

  return (
    <div className="bg-surface-bg min-h-screen">
      <div className="px-6 py-2 bg-surface-elevated border-b border-border">
        <span className="text-xs text-text-muted font-mono">
          filter state: <span className="text-primary-text">active</span>
          <span className="ml-2 text-text-secondary">
            hasFile=true · seriesStatus=continuing · anime · unwatched · year≥2010
          </span>
        </span>
      </div>
      <MediaFilterBar
        rules={servedWith(ALL_RULES, RICH_OPTIONS)}
        filters={filters}
        askedFilters={filters}
        onFilterChange={onFilterChange}
        onFilterType={onFilterChange}
        clearAll={clear}
        isActive={true}
        mobileOpen={false}
        onMobileClose={() => {}}
      />
    </div>
  );
};

// Rules the client has no knowledge of — keys, headings, labels and options that
// appear nowhere in the filter bar's code. Each renders from its descriptor
// alone: a boolean with its own value labels, an enum with its own options and
// short label, a multi-value rule with its own options, and a
// free-text rule, under the "Audio", "Video" and "Release" headings the
// descriptors name.
const DESCRIPTOR_ONLY_RULES: MediaRuleDescriptor[] = [
  {
    key: 'title',
    label: 'Title',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string',
  },
  {
    key: RuleKeys.isFavorite,
    label: 'Dolby Atmos',
    group: 'Audio',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Atmos', false: 'No Atmos' },
  },
  {
    key: RuleKeys.radarrStatus,
    label: 'HDR format',
    group: 'Video',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string',
    options: [
      { value: 'dolbyVision', label: 'Dolby Vision' },
      { value: 'hdr10', label: 'HDR10' },
      { value: 'sdr', label: 'SDR' },
    ],
    shortLabel: 'HDR',
  },
  {
    key: RuleKeys.videoCodec,
    label: 'Codec family',
    group: 'Video',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string-list',
    options: textOptions(['h264', 'hevc', 'mpeg2video']),
  },
  {
    key: RuleKeys.productionStatus,
    label: 'Edition',
    group: 'Release',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'string',
  },
];

export const DescriptorOnlyRules: Story = () => {
  const { filters, onFilterChange, clear } = useStoryFilters(
    storyFilters({
      shared: [{ ruleKey: RuleKeys.isFavorite, dataType: DataTypes.boolean, value: true }],
      movie: [
        { ruleKey: RuleKeys.radarrStatus, dataType: DataTypes.string, value: 'dolbyVision' },
        { ruleKey: RuleKeys.videoCodec, dataType: DataTypes['string-list'], value: ['hevc'] },
        { ruleKey: RuleKeys.productionStatus, dataType: DataTypes.string, value: "Director's Cut" },
      ],
    })
  );

  return (
    <div className="bg-surface-bg min-h-screen">
      <MediaFilterBar
        rules={DESCRIPTOR_ONLY_RULES}
        filters={filters}
        askedFilters={filters}
        onFilterChange={onFilterChange}
        onFilterType={onFilterChange}
        clearAll={clear}
        isActive={true}
        mobileOpen={false}
        onMobileClose={() => {}}
      />
    </div>
  );
};

const COLLECTION_RULE: MediaRuleDescriptor = {
  key: RuleKeys.collectionName,
  label: 'Collection',
  group: 'Movies',
  contentTypes: ['movie'],
  suppliedFor: ['movie'],
  dataType: 'string-list',
  options: textOptions(['Crouching Tiger, Hidden Dragon Collection', 'Star Wars Collection']),
};

/** A movie collection filter holding a name with a comma, shown in the filter bar. The sheet's open
 *  state is the story's own: the desktop story starts closed, the phone story starts open. */
function NameHoldingACommaBar({ initialMobileOpen }: { initialMobileOpen: boolean }) {
  const [mobileOpen, setMobileOpen] = useState(initialMobileOpen);
  const { filters, onFilterChange, clear } = useStoryFilters(
    storyFilters({
      movie: [
        {
          ruleKey: RuleKeys.collectionName,
          dataType: DataTypes['string-list'],
          value: ['Crouching Tiger, Hidden Dragon Collection'],
        },
      ],
    })
  );

  return (
    <div className="bg-surface-bg min-h-screen">
      <MediaFilterBar
        rules={[COLLECTION_RULE]}
        filters={filters}
        askedFilters={filters}
        onFilterChange={onFilterChange}
        onFilterType={onFilterChange}
        clearAll={clear}
        isActive={true}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
    </div>
  );
}

export const NameHoldingAComma: Story = () => <NameHoldingACommaBar initialMobileOpen={false} />;

export const NameHoldingACommaPhone: Story = () => (
  <NameHoldingACommaBar initialMobileOpen={true} />
);
NameHoldingACommaPhone.meta = { width: 390 };
