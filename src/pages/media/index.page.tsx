import AppLayout from '@app/components/AppLayout';
import { LoadError } from '@app/components/AsyncBoundary';
import { BrowseResults, type MediaSlice } from '@app/components/BrowseResults';
import MediaCard from '@app/components/MediaCard';
import { MediaFilterBar } from '@app/components/MediaFilterBar';
import RatingsPanel from '@app/components/RatingsPanel';
import { ResultsToolbar } from '@app/components/ResultsToolbar';
import { SaveQueryDialog } from '@app/components/SaveQueryDialog';
import SidebarNav from '@app/components/SidebarNav';
import { Tabs } from '@app/components/Tabs';
import TopBar from '@app/components/TopBar';
import type { CardDensity } from '@app/hooks/useCardDensity';
import { useCardDensity } from '@app/hooks/useCardDensity';
import { useMediaLookups } from '@app/hooks/useMediaLookups';
import type { MediaQualityProfile, MediaTag } from '@app/hooks/useMediaLookups';
import { useMediaQueries } from '@app/hooks/useMediaQueries';
import { useMediaRules } from '@app/hooks/useMediaRules';
import type { MediaSourceDescriptor } from '@app/hooks/useMediaSources';
import { useMediaSources } from '@app/hooks/useMediaSources';
import { type FilterChange, useMediaView } from '@app/hooks/useMediaView';
import type { ManagedMovie } from '@app/hooks/useMovies';
import { useMovies } from '@app/hooks/useMovies';
import { descriptorFor, useProviderTypes } from '@app/hooks/useProviderTypes';
import type { ManagedSeries } from '@app/hooks/useSeries';
import { useSeries } from '@app/hooks/useSeries';
import { cn } from '@app/lib/utils/cn';
import { guardPage } from '@app/lib/utils/guardPage';
import type { MediaRuleDescriptor, Sort } from '@contract/media';
import type { ProviderType } from '@contract/providers';
import { type TitleRating, ratingsOf } from '@contract/ratings';
import type { ContentType, Filter as FilterEntry, FilterValue } from '@contract/schemas';
import { isOfferedSection, scope } from '@contract/scope';
import { Filter } from 'lucide-react';
import type { GetServerSideProps } from 'next';
import { useState } from 'react';

const RATINGS_PANEL_OFFERED = isOfferedSection(scope, 'mediaRatingsPanel');

// ─── Helpers ──────────────────────────────────────────────────────────────────

function getPosterUrl(images?: { coverType: string; remoteUrl: string }[]): string | undefined {
  return images?.find((img) => img.coverType === 'poster')?.remoteUrl;
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface SelectedMedia {
  title: string;
  year?: number;
  ratings: TitleRating[];
}

interface Lookups {
  tags: { radarr: MediaTag[]; sonarr: MediaTag[] };
  qualityProfiles: { radarr: MediaQualityProfile[]; sonarr: MediaQualityProfile[] };
  genres: { movies: string[]; series: string[] };
  networks: string[];
  studio: string[];
  fileContainers: string[];
  videoCodecs: string[];
  audioCodecs: string[];
  fileResolutions: string[];
  labels: string[];
  releaseGroups: string[];
  collectionNames: string[];
  languageProfiles: MediaQualityProfile[];
}

export interface MediaContentProps {
  // filter bar
  rules: MediaRuleDescriptor[];
  filters: Record<ContentType, FilterEntry[]>;
  askedFilters: Record<ContentType, FilterEntry[]>;
  onFilterChange: (rule: MediaRuleDescriptor, value: FilterValue | undefined) => void;
  onFilterType: (rule: MediaRuleDescriptor, change: FilterChange) => void;
  clearAll: () => void;
  isActive: boolean;
  activeFilterCount: number;
  /** Whether a change is still on its way to the URL, so the results are not current. */
  updating: boolean;
  // sort of the tab on screen
  sort: Sort;
  onSortChange: (sort: Sort) => void;
  // tab
  activeTab: ContentType;
  // save query
  onSaveQuery?: () => void;
  // mobile filter overlay
  filtersOpen: boolean;
  onFiltersClose: () => void;
  // data
  movies: MediaSlice<ManagedMovie>;
  series: MediaSlice<ManagedSeries>;
  lookups: Lookups;
  sources: Record<ContentType, MediaSourceDescriptor> | undefined;
  // card density
  density: CardDensity;
  onDensityChange: (d: CardDensity) => void;
}

// ─── MediaContent ─────────────────────────────────────────────────────────────

export function MediaContent({
  rules,
  filters,
  askedFilters,
  onFilterChange,
  onFilterType,
  clearAll,
  onSaveQuery,
  isActive,
  activeFilterCount,
  updating,
  sort,
  onSortChange,
  activeTab,
  filtersOpen,
  onFiltersClose,
  movies,
  series,
  lookups,
  sources,
  density,
  onDensityChange,
}: MediaContentProps) {
  const { types } = useProviderTypes();
  const providerLabel = (type: ProviderType) => descriptorFor(types, type)?.label ?? type;
  const [selected, setSelected] = useState<SelectedMedia | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <>
      <MediaFilterBar
        rules={rules}
        filters={filters}
        askedFilters={askedFilters}
        onFilterChange={onFilterChange}
        onFilterType={onFilterType}
        clearAll={clearAll}
        onSaveQuery={onSaveQuery}
        isActive={isActive}
        movieYearRange={movies.yearRange}
        seriesYearRange={series.yearRange}
        lookups={lookups}
        sources={sources}
        activeTab={activeTab}
        mobileOpen={filtersOpen}
        onMobileClose={onFiltersClose}
      />

      <ResultsToolbar
        sort={sort}
        onSortChange={onSortChange}
        count={(activeTab === 'movie' ? movies.total : series.total) ?? 0}
        tab={activeTab}
        isLoading={activeTab === 'movie' ? movies.isLoading : series.isLoading}
        failed={!countKnown(activeTab === 'movie' ? movies : series)}
        density={density}
        onDensityChange={onDensityChange}
      />

      <div className="p-3 sm:p-6 space-y-6">
        <BrowseResults
          contentType="movie"
          results={movies}
          shown={activeTab === 'movie'}
          density={density}
          source={sources?.movie}
          sourceLabel={sources ? providerLabel(sources.movie.ownerType) : ''}
          filtered={activeFilterCount > 0}
          updating={updating}
          onClearFilters={clearAll}
          renderItem={(movie: ManagedMovie) => (
            <MediaCard
              key={`movie-${movie.id}`}
              id={`movie-${movie.id}`}
              data-testid={`media-card-movie-${movie.id}`}
              className={
                selectedId === `movie-${movie.id}` ? 'ring-2 ring-primary rounded-lg' : undefined
              }
              onClick={
                RATINGS_PANEL_OFFERED
                  ? (id) => {
                      setSelected({
                        title: movie.title,
                        year: movie.year,
                        ratings: ratingsOf('movie', movie.ratings),
                      });
                      setSelectedId(id);
                    }
                  : undefined
              }
            >
              <MediaCard.Poster src={getPosterUrl(movie.images)} alt={movie.title} />
              <MediaCard.Content>
                <MediaCard.Title>{movie.title}</MediaCard.Title>
                <MediaCard.Year>{movie.year}</MediaCard.Year>
                <MediaCard.StatusBadge status={movie.hasFile ? 'downloaded' : 'missing'} />
              </MediaCard.Content>
            </MediaCard>
          )}
        />

        <BrowseResults
          contentType="series"
          results={series}
          shown={activeTab === 'series'}
          density={density}
          source={sources?.series}
          sourceLabel={sources ? providerLabel(sources.series.ownerType) : ''}
          filtered={activeFilterCount > 0}
          updating={updating}
          onClearFilters={clearAll}
          renderItem={(item: ManagedSeries) => (
            <MediaCard
              key={`series-${item.id}`}
              id={`series-${item.id}`}
              data-testid={`media-card-series-${item.id}`}
              className={
                selectedId === `series-${item.id}` ? 'ring-2 ring-primary rounded-lg' : undefined
              }
              onClick={
                RATINGS_PANEL_OFFERED
                  ? (id) => {
                      setSelected({
                        title: item.title,
                        year: item.year,
                        ratings: ratingsOf('series', item.ratings),
                      });
                      setSelectedId(id);
                    }
                  : undefined
              }
            >
              <MediaCard.Poster src={getPosterUrl(item.images)} alt={item.title} />
              <MediaCard.Content>
                <MediaCard.Title>{item.title}</MediaCard.Title>
                <MediaCard.Year>{item.year}</MediaCard.Year>
                <MediaCard.StatusBadge status={item.monitored ? 'monitored' : undefined} />
              </MediaCard.Content>
            </MediaCard>
          )}
        />
      </div>

      {RATINGS_PANEL_OFFERED && (
        <RatingsPanel
          isOpen={selected !== null}
          onClose={() => {
            setSelected(null);
            setSelectedId(null);
          }}
          title={selected?.title ?? ''}
          year={selected?.year}
          ratings={selected?.ratings ?? []}
        />
      )}
    </>
  );
}

// ─── Page guard ───────────────────────────────────────────────────────────────

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const refusal = await guardPage(ctx);
  if (refusal) return refusal;
  return { props: {} };
};

/** Whether the results' count is known: once a result has answered, a later failure keeps it. */
function countKnown(results: MediaSlice<unknown>): boolean {
  return results.total !== null;
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function MediaPage() {
  const view = useMediaView();
  const { rules = [], error: rulesError, refresh: refreshRules } = useMediaRules();

  const browseOf = (contentType: ContentType) =>
    view.ready ? { filters: view.filtersOf(contentType), sort: view.sortOf(contentType) } : null;
  const movies = useMovies(browseOf('movie'));
  const series = useSeries(browseOf('series'));
  const lookups = useMediaLookups();
  const { sources, error: sourcesError, refresh: refreshSources } = useMediaSources();

  const { save: saveQuery } = useMediaQueries();
  const [density, setDensity] = useCardDensity();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const activeTab = view.tab;
  const filters = { movie: view.filtersOf('movie'), series: view.filtersOf('series') };
  // The confirmation describes the filters and sorts that were saved; it ends when they change.
  const shown = JSON.stringify({ filters, sort: [view.sortOf('movie'), view.sortOf('series')] });
  const [saved, setSaved] = useState<{ name: string; shown: string } | null>(null);

  const activeFilterCount = view.filtersOf(activeTab).length;
  const tabFiltered = activeFilterCount > 0;
  const clearAll = () => view.clearFilters(activeTab);

  const loadFailures = [
    { what: 'media sources', error: sourcesError, onRetry: refreshSources },
    { what: 'filters', error: rulesError, onRetry: refreshRules },
    { what: 'filter options', error: lookups.error, onRetry: lookups.refresh },
  ].filter((failure) => failure.error);

  return (
    <>
      <AppLayout
        sidebar={<SidebarNav />}
        topBar={
          <TopBar
            sticky
            title="Media"
            actions={
              <>
                <Tabs
                  tabs={[
                    {
                      value: 'movie',
                      label: 'Movies',
                      count: movies.total ?? 0,
                      loading: !countKnown(movies),
                    },
                    {
                      value: 'series',
                      label: 'Series',
                      count: series.total ?? 0,
                      loading: !countKnown(series),
                    },
                  ]}
                  active={activeTab}
                  onChange={view.showTab}
                />
                <button
                  type="button"
                  className={cn(
                    'md:hidden flex items-center gap-2 px-3 py-1.5 max-sm:min-h-[44px] rounded-sm text-sm font-medium border transition-colors',
                    tabFiltered
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-transparent text-text-primary border-border hover:bg-surface-hover'
                  )}
                  onClick={() => setFiltersOpen(true)}
                >
                  <Filter size={16} strokeWidth={2} aria-hidden="true" />
                  Filters
                  {tabFiltered && (
                    <span className="bg-on-primary/20 rounded-full w-5 h-5 flex items-center justify-center text-xs leading-none">
                      {activeFilterCount}
                    </span>
                  )}
                </button>
              </>
            }
          />
        }
      >
        {saved?.shown === shown && (
          <p role="status" className="px-3 sm:px-6 pt-3 text-sm text-success">
            Saved query {saved.name}.
          </p>
        )}
        {loadFailures.length > 0 && (
          <div className="px-3 sm:px-6 pt-3 space-y-2">
            {loadFailures.map(({ what, onRetry }) => (
              <LoadError key={what} what={what} onRetry={onRetry} />
            ))}
          </div>
        )}
        <MediaContent
          rules={rules}
          filters={filters}
          askedFilters={{
            movie: view.askedFiltersOf('movie'),
            series: view.askedFiltersOf('series'),
          }}
          onFilterChange={view.changeFilter}
          onFilterType={view.typeFilter}
          clearAll={clearAll}
          onSaveQuery={tabFiltered ? () => setSaveDialogOpen(true) : undefined}
          isActive={tabFiltered}
          activeFilterCount={activeFilterCount}
          updating={view.updating}
          sort={view.sortOf(activeTab)}
          onSortChange={(sort) => view.changeSort(activeTab, sort)}
          activeTab={activeTab}
          filtersOpen={filtersOpen}
          onFiltersClose={() => setFiltersOpen(false)}
          movies={movies}
          series={series}
          lookups={lookups}
          sources={sources}
          density={density}
          onDensityChange={setDensity}
        />
      </AppLayout>
      <SaveQueryDialog
        open={saveDialogOpen}
        onClose={() => setSaveDialogOpen(false)}
        onSave={async (name) => {
          await saveQuery(name, activeTab, view.filtersOf(activeTab));
          setSaved({ name, shown });
        }}
      />
    </>
  );
}
