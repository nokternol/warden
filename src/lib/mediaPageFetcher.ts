import { api } from '@app/lib/api/client';
import type { PageFetcher } from '@app/lib/pagedResult';
import type {
  BrowseQuery,
  ManagedMovie,
  ManagedSeries,
  RefreshRecord,
  Sort,
} from '@contract/media';
import type { ReadinessFinding } from '@contract/readiness';
import type { ContentType, Filter } from '@contract/schemas';

/** What to browse: the saved-query `Filter` entries and the sort order. */
export interface BrowseRequest {
  filters: Filter[];
  sort?: Sort;
}

/** What every browse answer says about the copy and the request it came from. */
export interface BrowseAbout {
  /** The refresh records of the copy the answer comes from: how current it is, and what failed. */
  records: RefreshRecord[];
  /** Why the filters may not select what they describe, from filter readiness. */
  findings: ReadinessFinding[];
  yearRange: { min: number | null; max: number | null };
}

export interface BrowsedItem {
  movie: ManagedMovie;
  series: ManagedSeries;
}

/** One browse page of a content type's titles, as the browse procedures answer it. */
type BrowsePage<C extends ContentType> = Omit<
  Awaited<ReturnType<typeof api.media.browse.movie>>,
  'items'
> & {
  items: BrowsedItem[C][];
};

/** Each content type's browse procedure, so a content type picks its own answer's item type. */
const browseOf: {
  [C in ContentType]: (input: BrowseQuery, signal: AbortSignal) => Promise<BrowsePage<C>>;
} = {
  movie: (input, signal) => api.media.browse.movie(input, { signal }),
  series: (input, signal) => api.media.browse.series(input, { signal }),
};

const PAGE_SIZE = 48;

/**
 * The page fetcher for one browse of a content type: the one client place that encodes a browse,
 * sending the filters as the JSON `filters` parameter the browse input parses. `null` browses
 * nothing.
 */
export function mediaPageFetcher<C extends ContentType>(
  contentType: C,
  request: BrowseRequest | null
): PageFetcher<BrowsedItem[C], BrowseAbout> | null {
  if (request === null) return null;
  const filters = JSON.stringify(request.filters);
  const sort = request.sort;
  const browse = browseOf[contentType];
  return {
    requestKey: `${contentType}|${filters}|${sort ?? ''}`,
    pageSize: PAGE_SIZE,
    fetchPage: async (page, signal) => {
      const answer = await browse({ filters, sort, page, pageSize: PAGE_SIZE }, signal);
      return {
        items: answer.items,
        total: answer.totalCount,
        about: { records: answer.records, findings: answer.findings, yearRange: answer.yearRange },
        version: answer.libraryVersion,
      };
    },
  };
}
