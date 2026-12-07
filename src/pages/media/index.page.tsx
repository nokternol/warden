import AppLayout from '@app/components/AppLayout';
import { LoadError } from '@app/components/AsyncBoundary';
import { BrowseResults, type MediaSlice } from '@app/components/BrowseResults';
import MediaCard from '@app/components/MediaCard';
import { MediaFilterBar } from '@app/components/MediaFilterBar';
import RatingsPanel from '@app/components/RatingsPanel';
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
import { useMediaView } from '@app/hooks/useMediaView';
import type { ManagedMovie } from '@app/hooks/useMovies';
import { useMovies } from '@app/hooks/useMovies';
import { descriptorFor, useProviderTypes } from '@app/hooks/useProviderTypes';
import type { ManagedSeries } from '@app/hooks/useSeries';
import { useSeries } from '@app/hooks/useSeries';
import { cn } from '@app/lib/utils/cn';
import { guardPage } from '@app/lib/utils/guardPage';
import type { MediaRuleDescriptor } from '@contract/media';
import type { ProviderType } from '@contract/providers';
import { type TitleRating, ratingsOf } from '@contract/ratings';
import type { ContentType, Filter as FilterEntry, FilterValue } from '@contract/schemas';
import { isOfferedSection, scope } from '@contract/scope';
import { ArrowDown, ArrowUp, ChevronDown, Filter } from 'lucide-react';
import type { GetServerSideProps } from 'next';
import { useEffect, useRef, useState } from 'react';

const RATINGS_PANEL_OFFERED = isOfferedSection(scope, 'mediaRatingsPanel');

// ─── Density icons ────────────────────────────────────────────────────────────

function GridIcon2x2() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 12h18M12 3v18" />
    </svg>
  );
}

function GridIcon3x3() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 9h18M3 15h18M9 3v18M15 3v18" />
    </svg>
  );
}

function GridIcon4x3() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 9h18M3 15h18M7.5 3v18M12 3v18M16.5 3v18" />
    </svg>
  );
}

function GridIcon5x3() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
      <path d="M3 9h18M3 15h18M6.6 3v18M10.2 3v18M13.8 3v18M17.4 3v18" />
    </svg>
  );
}

// ─── Sort bar ─────────────────────────────────────────────────────────────────

type SortField = 'title' | 'year' | 'status';

const SORT_FIELDS: { value: SortField; label: string }[] = [
  { value: 'title', label: 'Title' },
  { value: 'year', label: 'Year' },
  { value: 'status', label: 'Status' },
];

function parseSortValue(sort: string | undefined): { field: SortField; dir: 'asc' | 'desc' } {
  const s = sort ?? 'title_asc';
  const dir = s.endsWith('_desc') ? 'desc' : 'asc';
  const field = s.replace(/_(?:asc|desc)$/, '') as SortField;
  return { field, dir };
}

function SortFieldPicker({
  field,
  onChange,
  isNonDefault,
}: {
  field: SortField;
  onChange: (f: SortField) => void;
  isNonDefault: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Focus the currently-selected item when the menu opens
  useEffect(() => {
    if (!open) return;
    const selectedIndex = SORT_FIELDS.findIndex((f_) => f_.value === field);
    itemRefs.current[selectedIndex >= 0 ? selectedIndex : 0]?.focus();
  }, [open, field]);

  const handleMenuKeyDown = (e: React.KeyboardEvent, index: number) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      itemRefs.current[(index + 1) % SORT_FIELDS.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      itemRefs.current[(index - 1 + SORT_FIELDS.length) % SORT_FIELDS.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      itemRefs.current[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      itemRefs.current[SORT_FIELDS.length - 1]?.focus();
    }
  };

  const currentLabel = SORT_FIELDS.find((f_) => f_.value === field)?.label ?? 'Title';

  return (
    <div ref={ref} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Sort by"
        className={cn(
          'flex items-center gap-1 text-xs font-medium px-1.5 py-1 max-sm:min-h-[44px] rounded transition-colors',
          isNonDefault
            ? 'text-primary-text hover:text-primary-text'
            : 'text-text-secondary hover:text-text-primary'
        )}
      >
        {currentLabel}
        <ChevronDown
          size={12}
          strokeWidth={2.5}
          className="opacity-50 flex-shrink-0"
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Sort by"
          className="absolute top-full left-0 mt-1 bg-surface-elevated border border-border rounded-md shadow-lg py-1 z-20 min-w-[80px]"
        >
          {SORT_FIELDS.map((opt, index) => (
            <button
              key={opt.value}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              type="button"
              role="menuitemradio"
              aria-checked={field === opt.value}
              onClick={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              onKeyDown={(e) => handleMenuKeyDown(e, index)}
              className={cn(
                'w-full text-left px-3 py-1.5 max-sm:min-h-[44px] text-xs transition-colors focus:bg-surface-panel',
                field === opt.value
                  ? 'text-primary-text font-medium'
                  : 'text-text-secondary hover:bg-surface-panel'
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SortBar({
  sortValue,
  onSortChange,
  count,
  tab,
  isLoading,
  failed,
  density,
  onDensityChange,
}: {
  sortValue: string;
  onSortChange: (v: string) => void;
  count: number;
  tab: ContentType;
  isLoading: boolean;
  failed: boolean;
  density: CardDensity;
  onDensityChange: (d: CardDensity) => void;
}) {
  const { field, dir } = parseSortValue(sortValue);
  const isNonDefault = sortValue !== 'title_asc';

  const handleFieldChange = (f: SortField) => onSortChange(`${f}_${dir}`);
  const handleDirToggle = () => onSortChange(`${field}_${dir === 'asc' ? 'desc' : 'asc'}`);

  return (
    <div
      role="toolbar"
      aria-label="Sort and result count"
      className="flex items-center justify-between px-4 sm:px-6 py-2 bg-surface-panel border-b border-border"
    >
      <div className="flex items-center gap-0.5">
        <span className="text-xs text-text-muted select-none mr-0.5">Sort:</span>
        <SortFieldPicker field={field} onChange={handleFieldChange} isNonDefault={isNonDefault} />
        <button
          type="button"
          onClick={handleDirToggle}
          aria-label={dir === 'asc' ? 'Sort descending' : 'Sort ascending'}
          className={cn(
            'flex items-center justify-center size-11 sm:size-6 rounded transition-colors',
            isNonDefault
              ? 'text-primary-text hover:text-primary-text'
              : 'text-text-muted hover:text-text-secondary'
          )}
        >
          {dir === 'asc' ? (
            <ArrowUp size={14} strokeWidth={2.5} aria-hidden="true" />
          ) : (
            <ArrowDown size={14} strokeWidth={2.5} aria-hidden="true" />
          )}
        </button>
      </div>

      <div className="flex items-center gap-3">
        {/* Card density toggle */}
        <div
          className="hidden md:flex items-center border border-border rounded-md overflow-hidden"
          role="group"
          aria-label="Card density"
        >
          {(
            [
              { value: 'large', label: 'Large card size', Icon: GridIcon2x2 },
              { value: 'normal', label: 'Normal card size', Icon: GridIcon3x3 },
              { value: 'compact', label: 'Compact card size', Icon: GridIcon4x3 },
              { value: 'mini', label: 'Mini card size', Icon: GridIcon5x3 },
            ] as const
          ).map(({ value, label, Icon }, i) => (
            <button
              key={value}
              type="button"
              aria-label={label}
              aria-pressed={density === value}
              onClick={() => onDensityChange(value)}
              className={cn(
                'flex items-center justify-center w-7 h-7 transition-colors',
                i > 0 && 'border-l border-border',
                density === value
                  ? 'bg-primary text-on-primary'
                  : 'text-text-muted hover:text-text-secondary hover:bg-surface-hover'
              )}
            >
              <Icon />
            </button>
          ))}
        </div>

        <div aria-live="polite" aria-atomic="true" className="flex items-center">
          {isLoading ? (
            <span className="inline-block h-3 w-16 rounded bg-surface-elevated animate-pulse" />
          ) : failed ? null : (
            <span className="text-xs text-text-muted tabular-nums">
              <span className="text-text-secondary font-medium">{count.toLocaleString()}</span>{' '}
              {tab === 'movie' ? 'movies' : 'series'}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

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
  onFilterChange: (rule: MediaRuleDescriptor, value: FilterValue | undefined) => void;
  clearAll: () => void;
  isActive: boolean;
  activeFilterCount: number;
  // sort
  movieSort: string;
  seriesSort: string;
  setMovieSort: (v: string) => void;
  setSeriesSort: (v: string) => void;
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
  onFilterChange,
  clearAll,
  onSaveQuery,
  isActive,
  activeFilterCount,
  movieSort,
  seriesSort,
  setMovieSort,
  setSeriesSort,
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
        onFilterChange={onFilterChange}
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

      <SortBar
        sortValue={activeTab === 'movie' ? movieSort : seriesSort}
        onSortChange={activeTab === 'movie' ? setMovieSort : setSeriesSort}
        count={activeTab === 'movie' ? movies.totalCount : series.totalCount}
        tab={activeTab}
        isLoading={activeTab === 'movie' ? movies.isLoading : series.isLoading}
        failed={Boolean(activeTab === 'movie' ? movies.error : series.error)}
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

// ─── Page ─────────────────────────────────────────────────────────────────────

export default function MediaPage() {
  const view = useMediaView();
  const { rules = [], error: rulesError, refresh: refreshRules } = useMediaRules();

  const browseOf = (contentType: ContentType) =>
    view.ready
      ? { filters: view.delayedFiltersOf(contentType), sort: view.sortOf(contentType) }
      : null;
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
                      count: movies.totalCount,
                      loading: movies.isLoading || Boolean(movies.error),
                    },
                    {
                      value: 'series',
                      label: 'Series',
                      count: series.totalCount,
                      loading: series.isLoading || Boolean(series.error),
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
          onFilterChange={view.changeFilter}
          clearAll={clearAll}
          onSaveQuery={tabFiltered ? () => setSaveDialogOpen(true) : undefined}
          isActive={tabFiltered}
          activeFilterCount={activeFilterCount}
          movieSort={view.sortOf('movie')}
          seriesSort={view.sortOf('series')}
          setMovieSort={(sort) => view.changeSort('movie', sort)}
          setSeriesSort={(sort) => view.changeSort('series', sort)}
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
          await saveQuery(name, activeTab, view.delayedFiltersOf(activeTab));
          setSaved({ name, shown });
        }}
      />
    </>
  );
}
