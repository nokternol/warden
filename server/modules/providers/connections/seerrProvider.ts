import type { ContentType, RequestStatus } from '@contract/schemas';
import type { ReportedFacts } from '../facts';
import type { FactReporter, FoundByTheme, ProviderTypeEntry, TitleFinder } from '../roles';
import {
  type SeerrIssue,
  SeerrKeywordSearchSchema,
  SeerrMovieResultSchema,
  type SeerrPage,
  type SeerrRequest,
  SeerrSeriesResultSchema,
  SeerrTitleDetailSchema,
  seerrDiscoverPageSchema,
} from './answers/seerr';
import { BaseProviderConnection } from './baseProviderConnection';
import { readPaged } from './pagedRead';

/** Seerr's request status numbers, in Warden's words. */
const REQUEST_STATUS_WORDS: Partial<Record<number, RequestStatus>> = {
  1: 'pending',
  2: 'approved',
  3: 'declined',
  4: 'failed',
  5: 'completed',
};

/** Warden's word for a Seerr request status number. A number Warden does not know fails the read,
 *  since a status read as a different one could change which titles an automation removes. */
function requestStatusWord(status: number): RequestStatus {
  const word = REQUEST_STATUS_WORDS[status];
  if (word === undefined) {
    throw new Error(`Seerr sent a request status Warden doesn't know: ${status}`);
  }
  return word;
}

/** How many items Seerr returns per page of a request or issue list. */
export const SEERR_PAGE_SIZE = 100;

/** Votes a title needs before it is asked for by theme: titles few people have voted on have thin keywords. */
const WELL_KNOWN_VOTES = 200;

/** encodeURIComponent, also encoding the characters it leaves alone (! ' ( ) *). */
function encodeStrictly(text: string): string {
  return encodeURIComponent(text).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** The year of a 'YYYY-MM-DD' date, or undefined when Seerr gave none (an empty date). */
function yearOf(date: string | undefined): number | undefined {
  return date ? Number(date.slice(0, 4)) : undefined;
}

/** A title as the finder returns it: its year only when Seerr gives a date. */
/** The address the image service serves a poster at, at the size the additions page shows. */
const POSTER_BASE = 'https://image.tmdb.org/t/p/w500';

function foundTitle(
  tmdbId: number,
  title: string,
  date: string | undefined,
  posterPath: string | null | undefined
): FoundByTheme {
  const year = yearOf(date);
  const poster = posterPath ? `${POSTER_BASE}${posterPath}` : undefined;
  return {
    tmdbId,
    title,
    ...(year === undefined ? {} : { year }),
    ...(poster === undefined ? {} : { poster }),
  };
}

export class SeerrProvider extends BaseProviderConnection implements FactReporter, TitleFinder {
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'Seerr',
    apiKeyRequired: true,
    defaultPort: 5055,
    apiPath: '',
    capabilities: {
      providerKind: 'requestManager',
      facts: { reports: ['requestStatus', 'hasIssue'], matchedBy: 'tmdbId' },
      titleFinder: true,
    },
  } as const satisfies ProviderTypeEntry;

  /** One call that needs the key, so a wrong key fails the test. */
  async testConnection(): Promise<void> {
    await this.client.get('api/v1/auth/me', { headers: this.authHeader }).json();
  }

  private get authHeader() {
    return { 'X-Api-Key': this.provider.apiKey ?? '' };
  }

  /**
   * Each title's request status and whether Seerr holds an issue about it, by TMDB id. Seerr lists
   * only requests and issues, so every title asked about, and every title with a request, is
   * answered: with no issue unless one is listed.
   */
  async readReportedFacts(
    titleIds: readonly number[]
  ): Promise<Map<number, Partial<ReportedFacts>>> {
    const [requests, issues] = await Promise.all([this.getRequests(), this.getIssues()]);
    const facts = new Map<number, Partial<ReportedFacts>>();
    const of = (tmdbId: number) => {
      const existing = facts.get(tmdbId);
      if (existing) return existing;
      const created: Partial<ReportedFacts> = {};
      facts.set(tmdbId, created);
      return created;
    };
    for (const tmdbId of titleIds) of(tmdbId).hasIssue = false;
    // Read order is Seerr's to choose, so the newest request by creation time sets a title's status.
    const oldestFirst = [...requests].sort(
      (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
    );
    for (const request of oldestFirst) {
      const fact = of(request.media.tmdbId);
      fact.requestStatus = requestStatusWord(request.status);
      fact.hasIssue = false;
    }
    for (const issue of issues) of(issue.media.tmdbId).hasIssue = true;
    return facts;
  }

  /**
   * The id of the theme named `name`, matched on its whole name after trimming and lower-casing.
   * The query is encoded here: Seerr rejects an unencoded reserved character, and URLSearchParams
   * writes a space as `+`, which is reserved too.
   */
  async findTheme(name: string): Promise<number | null> {
    const wanted = name.trim().toLowerCase();
    const answer = SeerrKeywordSearchSchema.parse(
      await this.client
        .get('api/v1/search/keyword', {
          headers: this.authHeader,
          searchParams: `query=${encodeStrictly(name)}&page=1`,
        })
        .json()
    );
    const match = answer.results.find((theme) => theme.name.trim().toLowerCase() === wanted);
    return match === undefined ? null : match.id;
  }

  /** The most-voted titles carrying the theme, in Seerr's order. */
  async findTitles(query: { contentType: ContentType; themeId: number }): Promise<FoundByTheme[]> {
    const path = query.contentType === 'movie' ? 'api/v1/discover/movies' : 'api/v1/discover/tv';
    const body = await this.client
      .get(path, {
        headers: this.authHeader,
        searchParams: {
          keywords: query.themeId,
          voteCountGte: WELL_KNOWN_VOTES,
          sortBy: 'vote_count.desc',
          page: 1,
        },
      })
      .json();
    if (query.contentType === 'movie') {
      const page = seerrDiscoverPageSchema(SeerrMovieResultSchema).parse(body);
      return page.results.map((movie) =>
        foundTitle(movie.id, movie.title, movie.releaseDate, movie.posterPath)
      );
    }
    const page = seerrDiscoverPageSchema(SeerrSeriesResultSchema).parse(body);
    return page.results.map((series) =>
      foundTitle(series.id, series.name, series.firstAirDate, series.posterPath)
    );
  }

  /** The title's page in this Seerr server, which Seerr serves at `/movie/<id>` or `/tv/<id>`. */
  linkTo(title: { contentType: ContentType; tmdbId: number }): string {
    const base = this.provider.url.replace(/\/+$/, '');
    const section = title.contentType === 'movie' ? 'movie' : 'tv';
    return `${base}/${section}/${title.tmdbId}`;
  }

  /** The names of the keywords Seerr gives a title; none when it gives no keywords. */
  async themesOf(title: { contentType: ContentType; tmdbId: number }): Promise<string[]> {
    const path =
      title.contentType === 'movie' ? `api/v1/movie/${title.tmdbId}` : `api/v1/tv/${title.tmdbId}`;
    // A film TMDB no longer has answers 404: it has no themes, which is not a failure of Seerr.
    const detail = SeerrTitleDetailSchema.nullable().parse(
      await this.client.get(path, { headers: this.authHeader, notFoundIsAnswer: true }).json()
    );
    return (detail?.keywords ?? []).map((keyword) => keyword.name);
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
