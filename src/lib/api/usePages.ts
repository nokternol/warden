import useSWRInfinite from 'swr/infinite';
import { apiKey } from './useApi';

/** How many entries each page of a listing asks for: the most the contract serves. */
const PAGE_SIZE = 100;

/**
 * Fetches a paged contract listing through SWR, a page at a time: `inputAt` places the page's
 * window into the procedure's input. Answers every entry fetched so far, the listing's total, and
 * the pages themselves for anything else they carry.
 */
export function usePages<TInput, TPage extends { data: unknown[]; total: number }>(
  procedure: (input: TInput) => Promise<TPage>,
  inputAt: (window: { limit: number; offset: number }) => TInput
) {
  const { data, isLoading, isValidating, error, setSize, mutate } = useSWRInfinite<TPage>(
    (page: number) => apiKey(procedure, inputAt({ limit: PAGE_SIZE, offset: page * PAGE_SIZE })),
    ([, input]: readonly [unknown, TInput]) => procedure(input)
  );
  return {
    pages: data,
    entries: data?.flatMap((page) => page.data) as TPage['data'] | undefined,
    total: data?.[0]?.total ?? 0,
    isLoading,
    isFetchingMore: isValidating && !isLoading,
    error,
    refresh: mutate,
    loadMore: () => setSize((size) => size + 1),
  };
}
