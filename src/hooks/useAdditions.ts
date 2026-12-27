import { api } from '@app/lib/api/client';
import { usePages } from '@app/lib/api/usePages';

/** The films the library does not hold, a page at a time, with how current they are. */
export function useAdditions() {
  const { pages, entries, total, ...rest } = usePages(api.additions.list, (window) => ({
    contentType: 'movie' as const,
    ...window,
  }));
  return {
    additions: entries,
    total,
    records: pages?.[0]?.records,
    waitingFor: pages?.[0]?.waitingFor ?? null,
    hasMore: entries !== undefined && entries.length < total,
    ...rest,
  };
}
