import { api } from '@app/lib/api/client';
import type { PageFetcher } from '@app/lib/pagedResult';
import type { Addition, WaitingFor } from '@contract/additions';
import type { RefreshRecord } from '@contract/media';

/** What every answer of the additions list says about the data it came from. */
export interface AdditionsAbout {
  /** How current the list is, and what failed. */
  records: RefreshRecord[];
  /** What has to happen before anything can be listed; null when nothing does. */
  waitingFor: WaitingFor;
}

export const ADDITIONS_PAGE_SIZE = 48;

/** Reads the additions a page at a time, strongest match first. */
export const additionsPageFetcher: PageFetcher<Addition, AdditionsAbout> = {
  requestKey: 'additions|movie',
  pageSize: ADDITIONS_PAGE_SIZE,
  fetchPage: async (page, signal) => {
    const answer = await api.additions.list(
      {
        contentType: 'movie',
        limit: ADDITIONS_PAGE_SIZE,
        offset: (page - 1) * ADDITIONS_PAGE_SIZE,
      },
      { signal }
    );
    return {
      items: answer.data,
      total: answer.total,
      about: { records: answer.records, waitingFor: answer.waitingFor },
      version: answer.libraryVersion,
    };
  },
};
