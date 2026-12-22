import type { RequestStatus } from '@contract/schemas';
import type { ReportedFacts } from '../facts';
import type { FactReporter, ProviderTypeEntry } from '../roles';
import type { SeerrIssue, SeerrPage, SeerrRequest } from './answers/seerr';
import { BaseProviderConnection } from './baseProviderConnection';
import { readPaged } from './pagedRead';

/** Seerr's word for a request status number. A number Warden does not know fails the read, since
 *  a status read as a different one could change which titles an automation removes. */
function requestStatusWord(status: number): RequestStatus {
  const word = REQUEST_STATUS_WORDS[status];
  if (word === undefined) {
    throw new Error(`Seerr sent a request status Warden doesn't know: ${status}`);
  }
  return word;
}

/** How many items Seerr returns per page of a request or issue list. */
export const SEERR_PAGE_SIZE = 100;

/** Seerr's request status numbers, in Warden's words. A number not listed here is refused. */
const REQUEST_STATUS_WORDS: Partial<Record<number, RequestStatus>> = {
  1: 'pending',
  2: 'approved',
  3: 'declined',
  4: 'failed',
  5: 'completed',
};

export class SeerrProvider extends BaseProviderConnection implements FactReporter {
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'Seerr',
    apiKeyRequired: true,
    defaultPort: 5055,
    apiPath: '',
    capabilities: {
      providerKind: 'requestManager',
      facts: { reports: ['requestStatus', 'hasIssue'], matchedBy: 'tmdbId' },
    },
  } as const satisfies ProviderTypeEntry;

  /** One call that needs the key, so a wrong key fails the test. */
  async testConnection(): Promise<void> {
    await this.client.get('api/v1/auth/me', { headers: this.authHeader }).json();
  }

  private get authHeader() {
    return { 'X-Api-Key': this.provider.apiKey ?? '' };
  }

  /** Each requested title's request status, and whether Seerr holds an issue about it, by TMDB id. */
  async readReportedFacts(): Promise<Map<number, Partial<ReportedFacts>>> {
    const [requests, issues] = await Promise.all([this.getRequests(), this.getIssues()]);
    const facts = new Map<number, Partial<ReportedFacts>>();
    const of = (tmdbId: number) => facts.get(tmdbId) ?? facts.set(tmdbId, {}).get(tmdbId)!;
    // Read order is Seerr's to choose, so the newest request by creation time sets a title's status.
    const oldestFirst = [...requests].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );
    for (const request of oldestFirst) {
      of(request.media.tmdbId).requestStatus = requestStatusWord(request.status);
    }
    for (const issue of issues) of(issue.media.tmdbId).hasIssue = true;
    return facts;
  }

  public async getRequests(): Promise<SeerrRequest[]> {
    return this.readAll('api/v1/request');
  }

  public async getIssues(): Promise<SeerrIssue[]> {
    return this.readAll('api/v1/issue');
  }

  /** Every item of a paged list, in Seerr's own order, page by page. */
  private readAll<T extends { id: number }>(path: string): Promise<T[]> {
    return readPaged(
      SEERR_PAGE_SIZE,
      async (start, size) => {
        const page = await this.client
          .get(path, {
            headers: this.authHeader,
            searchParams: { skip: start, take: size },
          })
          .json<SeerrPage<T>>();
        return { items: page.results, total: page.pageInfo.results };
      },
      (item) => item.id
    );
  }
}
