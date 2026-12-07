import type { MediaSlice } from '@app/components/BrowseResults';
import { type BrowseRequest, mediaPageFetcher } from '@app/lib/mediaPageFetcher';
import type { ContentType } from '@contract/schemas';
import { useSightedList } from './useSightedList';

const BROWSE_EVERYTHING: BrowseRequest = { filters: [] };

/** One content type's results, loaded as the owner is about to see them. `null` browses nothing. */
export function useMediaResults<C extends ContentType, T>(
  contentType: C,
  request: BrowseRequest | null = BROWSE_EVERYTHING
): MediaSlice<T> {
  const list = useSightedList(mediaPageFetcher(contentType, request));
  const view = list?.view;
  const about = view?.about ?? null;
  return {
    total: view?.total ?? null,
    at: (position) => (view?.at(position) as ReturnType<MediaSlice<T>['at']>) ?? { loading: true },
    // A request still waiting to be made is loading, not an empty answer.
    isLoading: !view || (view.total === null && !view.error),
    error: view?.error ?? undefined,
    yearRange: about?.yearRange ?? null,
    records: about?.records,
    findings: about?.findings ?? [],
    requestKey: list?.requestKey ?? `${contentType}|none`,
    report: list?.report ?? (() => {}),
    retry: list?.retry ?? (() => {}),
  };
}
