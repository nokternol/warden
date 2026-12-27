import { api } from '@app/lib/api/client';
import { useApi } from '@app/lib/api/useApi';
import { useState } from 'react';

/** How many films one page of the additions asks for. */
export const ADDITIONS_PAGE_SIZE = 50;

export type AdditionsListAnswer = Awaited<ReturnType<typeof api.additions.list>>;

/**
 * The additions, grown a page at a time. Each page re-asks for every film so far from the first,
 * so the list the owner sees is one answer, never a join of answers from different moments.
 */
export function useAdditions() {
  const [pages, setPages] = useState(1);
  const { data, error, mutate } = useApi(api.additions.list, {
    contentType: 'movie',
    limit: pages * ADDITIONS_PAGE_SIZE,
    offset: 0,
  });

  return {
    additions: data?.data,
    total: data?.total ?? 0,
    records: data?.records,
    waitingFor: data?.waitingFor ?? null,
    error,
    refresh: mutate,
    hasMore: data !== undefined && data.data.length < data.total,
    showMore: () => setPages((p) => p + 1),
  };
}
