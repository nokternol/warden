import type { MediaSlice } from '@app/components/BrowseResults';
import { additionsPageFetcher } from '@app/lib/additionsPageFetcher';
import type { Addition, WaitingFor } from '@contract/additions';
import { useSightedList } from './useSightedList';

export interface AdditionsResults extends Omit<MediaSlice<Addition>, 'findings'> {
  waitingFor: WaitingFor;
}

/** The films the library does not hold, loaded as the owner is about to see them. */
export function useAdditions(): AdditionsResults {
  const list = useSightedList(additionsPageFetcher);
  const view = list?.view;
  return {
    total: view?.total ?? null,
    at: (position) => view?.at(position) ?? { loading: true },
    isLoading: !view || (view.total === null && !view.error),
    error: view?.error ?? undefined,
    records: view?.about?.records,
    waitingFor: view?.about?.waitingFor ?? null,
    requestKey: list?.requestKey ?? additionsPageFetcher.requestKey,
    report: list?.report ?? (() => {}),
    retry: list?.retry ?? (() => {}),
  };
}
