import AsOfLine from '@app/components/AsOfLine';
import { LoadError } from '@app/components/AsyncBoundary';
import EmptyState from '@app/components/EmptyState';
import ReadinessNotice from '@app/components/ReadinessNotice';
import { VirtualMediaGrid } from '@app/components/VirtualMediaGrid';
import type { CardDensity } from '@app/hooks/useCardDensity';
import type { MediaSourceDescriptor } from '@app/hooks/useMediaSources';
import type { PositionState } from '@app/lib/pagedResult';
import type { PositionRange } from '@app/lib/sightWindow';
import { cn } from '@app/lib/utils/cn';
import type { RefreshRecord } from '@contract/media';
import type { ReadinessFinding } from '@contract/readiness';
import type { ContentType } from '@contract/schemas';
import { Film, SearchX, ServerOff, Tv2 } from 'lucide-react';
import type { ReactNode } from 'react';

/** One content type's browse results, loaded as the owner is about to see them. */
export interface MediaSlice<T> {
  /** The result's length, or `null` before it has answered. */
  total: number | null;
  /** What each position shows: its title, a loading placeholder, or a could-not-load one. */
  at: (position: number) => PositionState<T>;
  /** No answer yet and no error, or no request yet. */
  isLoading: boolean;
  error?: unknown;
  yearRange: { min: number | null; max: number | null } | null;
  /** The refresh records of the copy the results answer from; undefined until it answers. */
  records?: RefreshRecord[];
  /** Why the filters may not select what they describe, from filter readiness. */
  findings?: ReadinessFinding[];
  /** The request the results answer, as a string compared by value. */
  requestKey: string;
  /** Tells the results' sight window the positions on screen, or `null` when none are. */
  report: (range: PositionRange | null) => void;
  retry: () => void;
}

const WORDS = {
  movie: { heading: 'Movies', plural: 'movies', single: 'movie', Icon: Film },
  series: { heading: 'Series', plural: 'series', single: 'series', Icon: Tv2 },
} as const;

export interface BrowseResultsProps<T> {
  contentType: ContentType;
  results: MediaSlice<T>;
  /** Whether this content type's tab is on screen; the panel stays in the page either way. */
  shown: boolean;
  density: CardDensity;
  /** The content type's source, once known; the empty states wait for it. */
  source?: MediaSourceDescriptor;
  /** The source's provider type as the owner reads it, such as "Radarr". */
  sourceLabel: string;
  /** Whether any filter applies to this content type. */
  filtered: boolean;
  /** Whether a change to the filters or sort is still on its way, so these results are not current. */
  updating?: boolean;
  onClearFilters: () => void;
  renderItem: (item: T) => ReactNode;
}

/**
 * One content type's browse results: how current they are, why the filters may not select what they
 * describe, the grid, and what to do when there is nothing to show. Owns no data.
 */
export function BrowseResults<T>({
  contentType,
  results,
  shown,
  density,
  source,
  sourceLabel,
  filtered,
  updating = false,
  onClearFilters,
  renderItem,
}: BrowseResultsProps<T>) {
  const words = WORDS[contentType];

  return (
    <section
      role="tabpanel"
      id={`tabpanel-${contentType}`}
      aria-labelledby={`tab-${contentType}`}
      tabIndex={shown ? 0 : undefined}
      className={cn(!shown && 'hidden')}
    >
      <h2 className="sr-only">{words.heading}</h2>
      {results.records && results.records.length > 0 && (
        <div className="mb-4">
          <AsOfLine records={results.records} />
        </div>
      )}
      <ReadinessNotice findings={results.findings ?? []} />
      <p role="status" className="mb-2 min-h-4 text-xs text-text-muted">
        {updating && shown ? 'Updating results…' : ''}
      </p>
      {results.error !== undefined && <LoadError what={words.plural} onRetry={results.retry} />}
      <div
        aria-busy={updating}
        className={cn(
          'transition-opacity duration-150 motion-reduce:transition-none',
          updating && 'opacity-50'
        )}
      >
        {/* A first page that failed shows its error alone, without placeholders. */}
        {!(results.total === null && results.error !== undefined) && (
          <VirtualMediaGrid
            total={results.total}
            at={results.at}
            shown={shown}
            requestKey={results.requestKey}
            report={results.report}
            density={density}
            renderItem={renderItem}
          />
        )}
      </div>
      {!results.isLoading &&
        !updating &&
        results.error === undefined &&
        results.total === 0 &&
        source &&
        (!source.configured ? (
          <EmptyState
            icon={<ServerOff size={28} strokeWidth={1.25} aria-hidden="true" />}
            title={`No ${sourceLabel} connection configured`}
            description={`Add a ${sourceLabel} provider to manage your ${words.single} library.`}
            action={{ label: 'Go to Providers', href: '/settings' }}
          />
        ) : filtered ? (
          <EmptyState
            icon={<SearchX size={28} strokeWidth={1.25} aria-hidden="true" />}
            title={`No ${words.plural} match your current filters`}
            action={{ label: 'Clear filters', onClick: onClearFilters }}
          />
        ) : (
          <EmptyState
            icon={<words.Icon size={28} strokeWidth={1.25} aria-hidden="true" />}
            title={`Your ${words.single} library is empty`}
            description={`${words.heading} synced from ${sourceLabel} will appear here.`}
          />
        ))}
    </section>
  );
}

export default BrowseResults;
