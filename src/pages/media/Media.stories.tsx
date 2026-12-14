import AppLayout from '@app/components/AppLayout';
import type { MediaSlice } from '@app/components/BrowseResults';
import {
  instanceOption,
  type ServedOptions,
  servedWith,
  textOptions,
} from '@app/components/MediaFilterBar/servedRules';
import { useStoryFilters } from '@app/components/MediaFilterBar/storyFilters';
import { Tabs } from '@app/components/Tabs';
import TopBar from '@app/components/TopBar';
import type { CardDensity } from '@app/hooks/useCardDensity';
import { type ManagedMovie, useMovies } from '@app/hooks/useMovies';
import { type ManagedSeries, useSeries } from '@app/hooks/useSeries';
import { type MediaRuleDescriptor, SORT_DEFAULT, type Sort } from '@contract/media';
import type { ContentType } from '@contract/schemas';
import type { Story } from '@ladle/react';
import { useState } from 'react';
import { MediaContent } from './index.page';

// ─── Fixture data ─────────────────────────────────────────────────────────────

// Mirrors GET /api/rules' MediaRuleDescriptor projection
// for a RADARR + SONARR + TAUTULLI library.
const FIXTURE_RULES: MediaRuleDescriptor[] = [
  {
    key: 'title',
    label: 'Title',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'string',
  },
  {
    key: 'year',
    label: 'Year',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
    heldRange: { min: 1980, max: 2024 },
  },
  {
    key: 'watched',
    label: 'Watched',
    group: 'Play History',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Watched', false: 'Unwatched' },
  },
  {
    key: 'addedDaysAgo',
    label: 'Added (days ago)',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
  },
  {
    key: 'sizeOnDiskGb',
    label: 'Size on disk (GB)',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
  },
  {
    key: 'hasFile',
    label: 'Has file',
    group: 'Library',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'boolean',
    valueLabels: { true: 'Downloaded', false: 'Missing' },
  },
  {
    key: 'tagIds',
    label: 'Tags',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'instance-ids',
    options: [],
  },
  {
    key: 'qualityProfileIds',
    label: 'Quality profile',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'instance-ids',
    options: [],
  },
  {
    key: 'genres',
    label: 'Genres',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'csv-strings',
    options: [],
  },
  {
    key: 'imdbRating',
    label: 'IMDB rating',
    group: 'Movies',
    contentTypes: ['movie'],
    suppliedFor: ['movie'],
    dataType: 'range',
  },
  {
    key: 'monitored',
    label: 'Monitored',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'boolean',
    valueLabels: { true: 'Monitored', false: 'Unmonitored' },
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
  },
  {
    key: 'tagIds',
    label: 'Tags',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
  },
  {
    key: 'qualityProfileIds',
    label: 'Quality profile',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'instance-ids',
    options: [],
  },
  {
    key: 'genres',
    label: 'Genres',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'csv-strings',
    options: [],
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
  },
  {
    key: 'network',
    label: 'Network',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'csv-strings',
    options: [],
  },
  {
    key: 'communityRating',
    label: 'Community rating',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
  },
  {
    key: 'ended',
    label: 'Ended',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'boolean',
    valueLabels: { true: 'Finished', false: 'Running' },
  },
  {
    key: 'lastAiredDaysAgo',
    label: 'Last aired (days ago)',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
  },
  {
    key: 'episodePercentage',
    label: 'Episode completion (%)',
    group: 'Series',
    contentTypes: ['series'],
    suppliedFor: ['series'],
    dataType: 'range',
  },
  {
    key: 'lastWatchedDaysAgo',
    label: 'Last watched (days ago)',
    group: 'Play History',
    contentTypes: ['movie', 'series'],
    suppliedFor: ['movie', 'series'],
    dataType: 'range',
  },
];

function emptySlice<T>(): MediaSlice<T> {
  return {
    total: 0,
    at: () => ({ loading: true }),
    isLoading: false,
    requestKey: 'none',
    report: () => {},
    retry: () => {},
  };
}

const OPTIONS: ServedOptions = {
  movie: {
    tagIds: [
      instanceOption(1, '4K', 1, 'Radarr'),
      instanceOption(2, 'Remux', 1, 'Radarr'),
      instanceOption(3, 'HDR', 1, 'Radarr'),
    ],
    qualityProfileIds: [
      instanceOption(1, 'Ultra-HD', 1, 'Radarr'),
      instanceOption(2, 'HD-1080p', 1, 'Radarr'),
    ],
    genres: textOptions(['Action', 'Comedy', 'Crime', 'Drama', 'Horror', 'Sci-Fi', 'Thriller']),
  },
  series: {
    tagIds: [instanceOption(1, 'Anime', 2, 'Sonarr'), instanceOption(2, 'Ongoing', 2, 'Sonarr')],
    qualityProfileIds: [
      instanceOption(1, 'Ultra-HD', 2, 'Sonarr'),
      instanceOption(2, 'HD-720p/1080p', 2, 'Sonarr'),
    ],
    genres: textOptions(['Animation', 'Comedy', 'Crime', 'Drama', 'Reality', 'Sci-Fi']),
  },
  shared: {
    network: textOptions(['Netflix', 'HBO', 'Apple TV+', 'Disney+', 'Hulu']),
    studio: textOptions(['Legendary Pictures', 'Warner Bros', 'Universal']),
    fileContainer: textOptions(['mkv', 'mp4']),
    videoCodec: textOptions(['h264', 'hevc']),
    audioCodec: textOptions(['aac', 'dts']),
    fileResolution: textOptions(['2160', '1080']),
    labels: textOptions(['4K', 'HDR']),
    releaseGroups: textOptions(['SPARKS', 'RARBG']),
    collectionName: textOptions(['The Matrix Collection', 'Rocky Collection']),
    languageProfileIds: [
      instanceOption(1, 'English', 2, 'Sonarr'),
      instanceOption(2, 'English/Japanese', 2, 'Sonarr'),
    ],
  },
};

// ─── Controlled wrapper ───────────────────────────────────────────────────────

const FIXTURE_MOVIES = [
  { id: 1, title: 'Heat', year: 1995, hasFile: true },
  { id: 2, title: 'Arrival', year: 2016, hasFile: true },
  { id: 3, title: 'Dune', year: 2021, hasFile: false },
] as ManagedMovie[];

function Controlled({
  filtersOpen,
  onFiltersClose,
  activeTab = 'movie',
  movies = emptySlice<ManagedMovie>(),
}: {
  movies?: MediaSlice<ManagedMovie>;
  filtersOpen: boolean;
  onFiltersClose: () => void;
  activeTab?: ContentType;
}) {
  const { filters, onFilterChange, clear, isActive } = useStoryFilters();
  const [sort, setSort] = useState<Sort>(SORT_DEFAULT);

  return (
    <MediaContent
      rules={servedWith(FIXTURE_RULES, OPTIONS)}
      filters={filters}
      askedFilters={filters}
      onFilterChange={onFilterChange}
      onFilterType={onFilterChange}
      clearAll={clear}
      isActive={isActive}
      activeFilterCount={0}
      updating={false}
      sort={sort}
      onSortChange={setSort}
      activeTab={activeTab}
      filtersOpen={filtersOpen}
      onFiltersClose={onFiltersClose}
      movies={movies}
      series={emptySlice<ManagedSeries>()}
      sources={{
        movie: {
          contentType: 'movie',
          ownerType: 'RADARR',
          configured: true,
          instances: [{ id: 1, name: 'Radarr' }],
        },
        series: {
          contentType: 'series',
          ownerType: 'SONARR',
          configured: true,
          instances: [{ id: 2, name: 'Sonarr' }],
        },
      }}
      density="normal"
      onDensityChange={() => {}}
    />
  );
}

// ─── Stories ──────────────────────────────────────────────────────────────────

/** Mobile viewport, filters open. "Done" is intentionally non-functional — the story exists to show filter state. */
export const MobileFiltersOpen: Story = () => (
  <Controlled filtersOpen={true} onFiltersClose={() => {}} />
);
MobileFiltersOpen.meta = { width: 390 };

/** Mobile viewport, filters closed. Shows the empty library state at mobile width. */
export const Mobile: Story = () => <Controlled filtersOpen={false} onFiltersClose={() => {}} />;
Mobile.meta = { width: 390 };

/** Tablet viewport (md breakpoint). Desktop filter bar is visible; mobile filter controls are hidden. */
export const Tablet: Story = () => <Controlled filtersOpen={false} onFiltersClose={() => {}} />;
Tablet.meta = { width: 768 };

/** A library with titles. Its cards open nothing while the ratings panel is deferred. */
export const Library: Story = () => (
  <Controlled
    filtersOpen={false}
    onFiltersClose={() => {}}
    movies={{
      ...emptySlice<ManagedMovie>(),
      total: FIXTURE_MOVIES.length,
      at: (position) => ({ item: FIXTURE_MOVIES[position] }),
    }}
  />
);

/**
 * The page with a 2,000-movie and 1,500-series library loaded as the owner looks, each page answering
 * after a short wait. "Notice" adds content taller than a page of rows above the grid, to check the
 * top row on screen still loads when that content changes height.
 */
export const LargeLibrary: Story = () => {
  const { filters, onFilterChange, clear, isActive } = useStoryFilters();
  const [sort, setSort] = useState<Sort>(SORT_DEFAULT);
  const [activeTab, setActiveTab] = useState<ContentType>('movie');
  const [density, setDensity] = useState<CardDensity>('normal');
  const [notice, setNotice] = useState(false);
  const movies = useMovies({ filters: filters.movie, sort });
  const series = useSeries({ filters: filters.series, sort });

  return (
    <AppLayout
      topBar={
        <TopBar
          sticky
          title="Media"
          actions={
            <>
              <Tabs
                tabs={[
                  { value: 'movie', label: 'Movies', count: movies.total ?? 0 },
                  { value: 'series', label: 'Series', count: series.total ?? 0 },
                ]}
                active={activeTab}
                onChange={setActiveTab}
              />
              <button type="button" onClick={() => setNotice((shown) => !shown)}>
                Notice
              </button>
            </>
          }
        />
      }
    >
      {notice && (
        <p data-testid="story-notice" className="h-[150rem] p-6 bg-surface-panel">
          A notice above the results.
        </p>
      )}
      <MediaContent
        rules={servedWith(FIXTURE_RULES, OPTIONS)}
        filters={filters}
        askedFilters={filters}
        onFilterChange={onFilterChange}
        onFilterType={onFilterChange}
        clearAll={clear}
        isActive={isActive}
        activeFilterCount={0}
        updating={false}
        sort={sort}
        onSortChange={setSort}
        activeTab={activeTab}
        filtersOpen={false}
        onFiltersClose={() => {}}
        movies={movies}
        series={series}
        sources={{
          movie: {
            contentType: 'movie',
            ownerType: 'RADARR',
            configured: true,
            instances: [{ id: 1, name: 'Radarr' }],
          },
          series: {
            contentType: 'series',
            ownerType: 'SONARR',
            configured: true,
            instances: [{ id: 2, name: 'Sonarr' }],
          },
        }}
        density={density}
        onDensityChange={setDensity}
      />
    </AppLayout>
  );
};
LargeLibrary.meta = { mocks: 'largeLibrary' };
