import { apiKey } from '@app/lib/api/useApi';
import type { BrowseQuery, RefreshRecord } from '@contract/media';
import type { ReadinessFinding } from '@contract/readiness';
import type { Filter } from '@contract/schemas';
import { useCallback, useLayoutEffect, useRef } from 'react';
import useSWRInfinite from 'swr/infinite';

interface PaginatedPage<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
  yearRange?: { min: number | null; max: number | null };
  records?: RefreshRecord[];
  findings?: ReadinessFinding[];
}

/** What to browse: the saved-query `Filter` entries and the sort order. */
export interface BrowseRequest {
  filters: Filter[];
  sort?: string;
}

const PAGE_SIZE = 48;

/**
 * Pages through a browse procedure (`api.media.browse.movie` or
 * `api.media.browse.series`), sending the request's filters as the JSON
 * `filters` param the browse input schema parses. A `null` request browses nothing.
 */
export function usePaginatedMedia<T>(
  browse: (input: BrowseQuery) => Promise<PaginatedPage<T>>,
  request: BrowseRequest | null = { filters: [] }
) {
  const { filters, sort } = request ?? { filters: [] };
  const encodedFilters = JSON.stringify(filters);
  const requestKey = `${encodedFilters}|${sort ?? ''}`;

  const getKey = (pageIndex: number, prev: PaginatedPage<T> | null) => {
    if (request === null) return null;
    // Do not key page N until page N-1 has loaded. When filters change, the
    // cache for the new keys is empty, so `prev` is null for all pages > 0.
    // This stops SWR from queuing N concurrent fetches on filter change
    // (thundering herd). Normal pagination is unaffected: prev is always a
    // loaded page object by the time fetchMore is called.
    if (pageIndex > 0 && !prev) return null;
    if (prev && prev.items.length === 0) return null;

    return apiKey(browse, {
      filters: encodedFilters,
      // Sort state is held as a free string client-side; the server validates it.
      sort: sort as BrowseQuery['sort'],
      page: pageIndex + 1,
      pageSize: PAGE_SIZE,
    });
  };

  const { data, isLoading, isValidating, setSize, error, mutate } = useSWRInfinite<
    PaginatedPage<T>
  >(
    getKey,
    ([procedure, input]: ReturnType<typeof apiKey<BrowseQuery>>) =>
      procedure(input) as Promise<PaginatedPage<T>>,
    {
      // Don't re-fetch page 1 every time a new page is appended. The default
      // (true) doubles network traffic on every fetchMore call.
      revalidateFirstPage: false,
      // Don't re-fetch all loaded pages when the user returns to the tab.
      // With N pages loaded, the default behavior issues N concurrent requests.
      revalidateOnFocus: false,
    }
  );

  // Reset size to 1 when the filters or sort change. useLayoutEffect fires before paint and
  // before the next useEffect pass, closing the window where SWR's own layout
  // effect could start a sequential page waterfall for the new filter key.
  const prevRequestKeyRef = useRef(requestKey);
  useLayoutEffect(() => {
    if (prevRequestKeyRef.current !== requestKey) {
      prevRequestKeyRef.current = requestKey;
      void setSize(1);
    }
  }, [requestKey, setSize]);

  // Synchronous in-flight guard. `isValidatingRef` is always the current
  // isValidating value so the callback closure never goes stale. `isFetchingRef`
  // is set synchronously on fetchMore entry; this closes the window between the
  // IntersectionObserver firing and React committing the isValidating=true state
  // update (which can span multiple ticks in concurrent-mode renders).
  const isValidatingRef = useRef(isValidating);
  isValidatingRef.current = isValidating;

  const isFetchingRef = useRef(false);
  // Reset the guard during render when validation completes — before React
  // commits the DOM update that remounts the sentinel and creates a new IO.
  if (!isValidating && isFetchingRef.current) {
    isFetchingRef.current = false;
  }

  const items = data ? data.flatMap((page) => page.items) : [];
  const totalCount = data?.[0]?.totalCount ?? 0;
  const yearRange = data?.[0]?.yearRange ?? null;

  return {
    items,
    totalCount,
    yearRange,
    // A request still waiting to be made is loading, not an empty answer.
    isLoading: isLoading || request === null,
    isFetchingMore: isValidating && !isLoading,
    hasMore: items.length < totalCount,
    fetchMore: useCallback(() => {
      if (isFetchingRef.current || isValidatingRef.current) return;
      isFetchingRef.current = true;
      void setSize((s) => s + 1);
    }, [setSize]),
    error: error as Error | undefined,
    // Every page answers from the same copy, so the first page's records stand for all.
    records: data?.[0]?.records,
    // The filters are the same on every page, so the first page's findings stand for all.
    findings: data?.[0]?.findings ?? [],
    refresh: mutate,
  };
}
