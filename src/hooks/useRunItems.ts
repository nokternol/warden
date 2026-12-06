import { api } from '@app/lib/api/client';
import { usePages } from '@app/lib/api/usePages';
import type { RunItemDto } from '@contract/schemas';

export type { RunItemDto };

/** The items one run targeted, a page at a time, with the run's total. */
export function useRunItems(runId: number) {
  const { entries, ...rest } = usePages(api.automations.runItems, (window) => ({
    runId,
    ...window,
  }));
  return { items: entries, ...rest };
}
