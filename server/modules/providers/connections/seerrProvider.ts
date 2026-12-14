import type { ReportedFacts } from '../facts';
import type { FactReporter, ProviderTypeEntry } from '../roles';
import { BaseProviderConnection } from './baseProviderConnection';
import { readPaged } from './pagedRead';

export interface SeerrRequestedBy {
  id: number;
  displayName: string;
  email: string;
}

export interface SeerrMedia {
  tmdbId: number;
  title: string;
}

export interface SeerrRequest {
  id: number;
  status: number;
  type: string;
  requestedBy: SeerrRequestedBy;
  media: SeerrMedia;
  createdAt: string;
}

export interface SeerrIssue {
  id: number;
  status: number;
  media: { tmdbId: number };
}

export interface SeerrSearchResult {
  id: number;
  mediaType: string;
  title?: string;
  name?: string;
  overview?: string;
  mediaInfo?: unknown;
}

interface SeerrSearchResponse {
  results: SeerrSearchResult[];
  page: number;
  totalPages: number;
  totalResults: number;
}

/** How many items Seerr returns per page of a request or issue list. */
export const SEERR_PAGE_SIZE = 100;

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
    // Requests come oldest first, so a title's newest request sets its status.
    for (const request of requests) of(request.media.tmdbId).requestStatus = request.status;
    for (const issue of issues) of(issue.media.tmdbId).hasIssue = true;
    return facts;
  }

  public async getRequests(): Promise<SeerrRequest[]> {
    return this.readAll('api/v1/request');
  }

  public async getIssues(): Promise<SeerrIssue[]> {
    return this.readAll('api/v1/issue');
  }

  /** Every item of a paged list, oldest first, page by page. */
  private readAll<T extends { id: number }>(path: string): Promise<T[]> {
    return readPaged(
      SEERR_PAGE_SIZE,
      async (start, size) => {
        const page = await this.client
          .get(path, {
            headers: this.authHeader,
            searchParams: { skip: start, take: size, sortDirection: 'asc' },
          })
          .json<{ results: T[]; pageInfo: { results: number } }>();
        return { items: page.results, total: page.pageInfo.results };
      },
      (item) => item.id
    );
  }

  public async search(query: string): Promise<SeerrSearchResult[]> {
    // Seerr rejects + and expects %20
    const encodedQuery = encodeURIComponent(query);
    const resp = await this.client
      .get(`api/v1/search?query=${encodedQuery}`, {
        headers: this.authHeader,
      })
      .json<SeerrSearchResponse>();
    return resp.results;
  }
}
