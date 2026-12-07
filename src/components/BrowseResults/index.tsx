import AsOfLine from '@app/components/AsOfLine';
import { LoadError } from '@app/components/AsyncBoundary';
import EmptyState from '@app/components/EmptyState';
import ReadinessNotice from '@app/components/ReadinessNotice';
import { VirtualMediaGrid } from '@app/components/VirtualMediaGrid';
import type { CardDensity } from '@app/hooks/useCardDensity';
import type { MediaSourceDescriptor } from '@app/hooks/useMediaSources';
import { useSentinel } from '@app/hooks/useSentinel';
import { cn } from '@app/lib/utils/cn';
import type { RefreshRecord } from '@contract/media';
import type { ReadinessFinding } from '@contract/readiness';
import type { ContentType } from '@contract/schemas';
import { Film, SearchX, ServerOff, Tv2 } from 'lucide-react';
import type { ReactNode } from 'react';

/** One content type's browse results as the page has them so far. */
export interface MediaSlice<T> {
  items: T[];
  totalCount: number;
  yearRange: { min: number | null; max: number | null } | null;
  isLoading: boolean;
  isFetchingMore: boolean;
  hasMore: boolean;
  fetchMore: () => void;
  error?: Error;
  refresh?: () => unknown;
  /** The refresh records of the copy the page answers from; undefined until it answers. */
  records?: RefreshRecord[];
  /** Why the filters may not select what they describe, from filter readiness. */
  findings?: ReadinessFinding[];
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
 * describe, the grid, paging, and what to do when there is nothing to show. Owns no data.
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
  const sentinelRef = useSentinel(results.fetchMore);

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
      <div
        aria-busy={updating}
        className={cn(
          'transition-opacity duration-150 motion-reduce:transition-none',
          updating && 'opacity-50'
        )}
      >
        <VirtualMediaGrid
          items={results.items}
          isLoading={results.isLoading}
          isFetchingMore={results.isFetchingMore}
          density={density}
          renderItem={renderItem}
        />
      </div>
      {results.hasMore && !results.isFetchingMore && !results.error && (
        <div ref={sentinelRef} style={{ height: 1 }} />
      )}
      {results.error && <LoadError what={words.plural} onRetry={() => results.refresh?.()} />}
      {!results.isLoading &&
        !updating &&
        !results.error &&
        results.items.length === 0 &&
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
