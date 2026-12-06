import { api } from '@app/lib/api/client';
import { usePages } from '@app/lib/api/usePages';

/** What an automation would act on now, a page at a time, with the total and how current it is. */
export function useMatches(automationId: number) {
  const { pages, entries, ...rest } = usePages(api.automations.matches, (window) => ({
    id: automationId,
    ...window,
  }));
  return { matches: entries, records: pages?.[0]?.records, ...rest };
}
