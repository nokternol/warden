import { getChildLogger } from '@server/kernel/logger';
import type { SeerrIssue, SeerrRequest } from '@server/modules/providers/connections/answers/seerr';
import type { ProviderConfig } from '@server/modules/providers/connections/baseProviderConnection';
import { SeerrProvider } from '@server/modules/providers/connections/seerrProvider';
import {
  seerrKeywordPage,
  seerrMovieDiscoverPage,
  seerrRequest,
  seerrSeriesDiscoverPage,
  seerrTitleDetail,
} from '@tests/factories/anyProgram';
import { slicePage } from '@tests/mocks/handlers/slicePage';
import { server } from '@tests/mocks/server';
import { HttpResponse, http } from 'msw';
import { describe, expect, it, vi } from 'vitest';

const logger = getChildLogger('TestSeerrProvider');

// Seerr is API-compatible with Overseerr, so one provider serves both kinds of server.
describe.each([
  { server: 'an Overseerr server', url: 'http://localhost:5055' },
  { server: 'a Seerr server', url: 'http://localhost:5056' },
])('SeerrProvider pointed at $server', ({ url }) => {
  const config: ProviderConfig = { name: 'Test Seerr', url, apiKey: 'fake-api-key', settings: {} };
  const provider = new SeerrProvider(config, logger);

  it('fetches and parses requests correctly', async () => {
    const requests = await provider.getRequests();
    expect(requests).toHaveLength(1);
    expect(requests[0].type).toBe('movie');
    expect(requests[0].media.tmdbId).toBe(603);
  });

  it("links to a title's own page", () => {
    expect(provider.linkTo({ contentType: 'movie', tmdbId: 603 })).toBe(`${url}/movie/603`);
    expect(provider.linkTo({ contentType: 'series', tmdbId: 1399 })).toBe(`${url}/tv/1399`);
  });

  it('getIssues() returns all issues with id, status and media.tmdbId', async () => {
    const issues = await provider.getIssues();
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatchObject({ id: 1, status: 1, media: { tmdbId: 603 } });
    expect(issues[1]).toMatchObject({ id: 2, status: 1, media: { tmdbId: 704 } });
  });

  it('reads every page of requests, not just the first', async () => {
    const items = Array.from({ length: 107 }, (_, id) => ({ id }));
    server.use(
      http.get('http://seerr-paged.local/api/v1/request', ({ request }) => {
        const params = new URL(request.url).searchParams;
        const skip = Number(params.get('skip') ?? 0);
        const take = Number(params.get('take') ?? 10);
        return HttpResponse.json({
          pageInfo: { results: items.length },
          results: slicePage(items, skip, take),
        });
      })
    );
    const pagedProvider = new SeerrProvider(
      { name: 'Paged Seerr', url: 'http://seerr-paged.local', apiKey: 'k', settings: {} },
      logger
    );

    const requests = await pagedProvider.getRequests();

    expect(requests).toHaveLength(107);
    expect(requests.map((r) => r.id)).toEqual(items.map((item) => item.id));
  });
});

describe('SeerrProvider — reported facts', () => {
  function request(tmdbId: number, status: number, createdAt = ''): SeerrRequest {
    return seerrRequest({
      id: 1,
      status,
      type: 'movie',
      requestedBy: { id: 1, displayName: 'u', email: 'u@u.com' },
      media: { tmdbId, title: 'T' },
      createdAt,
    });
  }

  function issue(tmdbId: number): SeerrIssue {
    return { id: 1, status: 1, media: { tmdbId } };
  }

  it('says there is no issue for a title it was asked about and holds nothing on', async () => {
    const provider = new SeerrProvider(
      { name: 'Seerr', url: 'http://localhost:5055', apiKey: 'k', settings: {} },
      logger
    );
    vi.spyOn(provider, 'getRequests').mockResolvedValue([request(100, 2), request(999, 3)]);
    vi.spyOn(provider, 'getIssues').mockResolvedValue([issue(100), issue(555)]);

    expect(await provider.readReportedFacts([100, 200])).toEqual(
      new Map([
        [100, { requestStatus: 'approved', hasIssue: true }],
        [200, { hasIssue: false }],
        [999, { requestStatus: 'declined', hasIssue: false }],
        [555, { hasIssue: true }],
      ])
    );
  });

  it('answers nothing when its issues cannot be read', async () => {
    server.use(
      http.get('http://seerr-issues-fail.local/api/v1/request', () =>
        HttpResponse.json({
          pageInfo: { results: 1 },
          results: [seerrRequest({ id: 1, status: 2, media: { tmdbId: 100, title: 'T' } })],
        })
      ),
      http.get('http://seerr-issues-fail.local/api/v1/issue', () =>
        HttpResponse.json({ message: 'unavailable' }, { status: 400 })
      )
    );
    const failingProvider = new SeerrProvider(
      { name: 'Seerr', url: 'http://seerr-issues-fail.local', apiKey: 'k', settings: {} },
      logger
    );

    await expect(failingProvider.readReportedFacts([100])).rejects.toThrow();
  });

  it('keeps the newest request status when a title has several requests', async () => {
    // Seerr answers newest first by default.
    const ordered = [
      { id: 2, status: 5, media: { tmdbId: 100 }, createdAt: '2026-02-01T00:00:00.000Z' },
      { id: 1, status: 2, media: { tmdbId: 100 }, createdAt: '2026-01-01T00:00:00.000Z' },
    ];
    server.use(
      http.get('http://seerr-newest.local/api/v1/request', ({ request }) => {
        const params = new URL(request.url).searchParams;
        const skip = Number(params.get('skip') ?? 0);
        const take = Number(params.get('take') ?? 10);
        return HttpResponse.json({
          pageInfo: { results: ordered.length },
          results: slicePage(ordered, skip, take),
        });
      }),
      http.get('http://seerr-newest.local/api/v1/issue', () =>
        HttpResponse.json({ pageInfo: { results: 0 }, results: [] })
      )
    );
    const newestProvider = new SeerrProvider(
      { name: 'Seerr', url: 'http://seerr-newest.local', apiKey: 'k', settings: {} },
      logger
    );

    const facts = await newestProvider.readReportedFacts([100]);

    expect(facts.get(100)?.requestStatus).toBe('completed');
  });

  it.each([
    [1, 'pending'],
    [2, 'approved'],
    [3, 'declined'],
    [4, 'failed'],
    [5, 'completed'],
  ])("reports Seerr's request status %i as %s", async (status, word) => {
    const provider = new SeerrProvider(
      { name: 'Seerr', url: 'http://localhost:5055', apiKey: 'k', settings: {} },
      logger
    );
    vi.spyOn(provider, 'getRequests').mockResolvedValue([request(100, status)]);
    vi.spyOn(provider, 'getIssues').mockResolvedValue([]);

    expect(await provider.readReportedFacts([100])).toEqual(
      new Map([[100, { requestStatus: word, hasIssue: false }]])
    );
  });

  it.each([0, 6])('refuses an answer holding the unknown request status %i', async (status) => {
    const provider = new SeerrProvider(
      { name: 'Seerr', url: 'http://localhost:5055', apiKey: 'k', settings: {} },
      logger
    );
    vi.spyOn(provider, 'getRequests').mockResolvedValue([request(100, 2), request(200, status)]);
    vi.spyOn(provider, 'getIssues').mockResolvedValue([]);

    await expect(provider.readReportedFacts([100])).rejects.toThrow(
      `Seerr sent a request status Warden doesn't know: ${status}`
    );
  });

  it('refuses an unknown request status on an older request too', async () => {
    const provider = new SeerrProvider(
      { name: 'Seerr', url: 'http://localhost:5055', apiKey: 'k', settings: {} },
      logger
    );
    vi.spyOn(provider, 'getRequests').mockResolvedValue([
      request(100, 2, '2026-02-01T00:00:00.000Z'),
      request(100, 6, '2026-01-01T00:00:00.000Z'),
    ]);
    vi.spyOn(provider, 'getIssues').mockResolvedValue([]);

    await expect(provider.readReportedFacts([100])).rejects.toThrow(
      "Seerr sent a request status Warden doesn't know: 6"
    );
  });

  it.each([
    ['newest first', true],
    ['oldest first', false],
  ])(
    'a newer pending request replaces an older completed one, listed %s',
    async (_, newestFirst) => {
      const provider = new SeerrProvider(
        { name: 'Seerr', url: 'http://localhost:5055', apiKey: 'k', settings: {} },
        logger
      );
      const completedOlder = request(100, 5, '2026-01-01T00:00:00.000Z');
      const pendingNewer = request(100, 1, '2026-02-01T00:00:00.000Z');
      vi.spyOn(provider, 'getRequests').mockResolvedValue(
        newestFirst ? [pendingNewer, completedOlder] : [completedOlder, pendingNewer]
      );
      vi.spyOn(provider, 'getIssues').mockResolvedValue([]);

      expect((await provider.readReportedFacts([100])).get(100)?.requestStatus).toBe('pending');
    }
  );
});

describe('SeerrProvider — finding titles by theme', () => {
  it("gives a title's poster address, and none when there is none", async () => {
    server.use(
      http.get(MOVIES, () =>
        HttpResponse.json({
          page: 1,
          totalPages: 1,
          totalResults: 3,
          results: [
            { id: 1, title: 'With', posterPath: '/a.jpg' },
            { id: 2, title: 'Null', posterPath: null },
            { id: 3, title: 'Absent' },
          ],
        })
      )
    );

    const found = await finder.findTitles({ contentType: 'movie', themeId: 9 });

    expect(found.map((t) => t.poster)).toEqual([
      'https://image.tmdb.org/t/p/w500/a.jpg',
      undefined,
      undefined,
    ]);
  });

  const config: ProviderConfig = {
    name: 'Test Seerr',
    url: 'http://localhost:5055',
    apiKey: 'fake-api-key',
    settings: {},
  };
  const finder = new SeerrProvider(config, logger);
  const SEARCH = 'http://localhost:5055/api/v1/search/keyword';
  const MOVIES = 'http://localhost:5055/api/v1/discover/movies';
  const SERIES = 'http://localhost:5055/api/v1/discover/tv';

  it('reads a theme search as Overseerr and Seerr answer it, in the words of the TMDB page they pass on', async () => {
    server.use(
      http.get(SEARCH, () =>
        HttpResponse.json({
          page: 1,
          results: [{ id: 10051, name: 'heist' }],
          total_pages: 1,
          total_results: 1,
        })
      )
    );

    expect(await finder.findTheme('heist')).toBe(10051);
  });

  it('finds a theme only by its exact name, whatever its case', async () => {
    server.use(
      http.get(SEARCH, () =>
        HttpResponse.json(
          seerrKeywordPage({
            results: [
              { id: 1, name: 'bank heist' },
              { id: 2, name: 'Heist' },
            ],
          })
        )
      )
    );
    await expect(finder.findTheme('heist')).resolves.toBe(2);

    server.use(
      http.get(SEARCH, () =>
        HttpResponse.json(seerrKeywordPage({ results: [{ id: 1, name: 'bank heist' }] }))
      )
    );
    await expect(finder.findTheme('heist')).resolves.toBeNull();
  });

  it("sends a theme's spaces and punctuation in the form Seerr accepts", async () => {
    let rawUrl = '';
    server.use(
      http.get(SEARCH, ({ request }) => {
        rawUrl = request.url;
        return HttpResponse.json(seerrKeywordPage());
      })
    );

    await finder.findTheme("valentine's day (2)");

    expect(rawUrl).toContain('query=valentine%27s%20day%20%282%29');
  });

  it('asks for well-known titles with the theme, and sends nothing else', async () => {
    let params = new URLSearchParams();
    server.use(
      http.get(MOVIES, ({ request }) => {
        params = new URL(request.url).searchParams;
        return HttpResponse.json(
          seerrMovieDiscoverPage({
            results: [
              { id: 603, title: 'The Matrix', releaseDate: '1999-03-31' },
              { id: 2, title: 'Undated', releaseDate: '' },
            ],
          })
        );
      })
    );

    const titles = await finder.findTitles({ contentType: 'movie', themeId: 9715 });

    expect(Object.fromEntries(params)).toEqual({
      keywords: '9715',
      voteCountGte: '200',
      sortBy: 'vote_count.desc',
      page: '1',
    });
    expect(titles).toEqual([
      { tmdbId: 603, title: 'The Matrix', year: 1999 },
      { tmdbId: 2, title: 'Undated' },
    ]);
  });

  it('reads a series by its own names and dates', async () => {
    server.use(
      http.get(SERIES, () =>
        HttpResponse.json(
          seerrSeriesDiscoverPage({
            results: [{ id: 1396, name: 'Breaking Bad', firstAirDate: '2008-01-20' }],
          })
        )
      ),
      http.get('http://localhost:5055/api/v1/tv/1396', () =>
        HttpResponse.json(seerrTitleDetail({ keywords: [{ id: 1, name: 'drug dealer' }] }))
      )
    );

    await expect(finder.findTitles({ contentType: 'series', themeId: 9715 })).resolves.toEqual([
      { tmdbId: 1396, title: 'Breaking Bad', year: 2008 },
    ]);
    await expect(finder.themesOf({ contentType: 'series', tmdbId: 1396 })).resolves.toEqual([
      'drug dealer',
    ]);
  });

  it("reads a title's themes, and none when it has no keywords", async () => {
    server.use(
      http.get('http://localhost:5055/api/v1/movie/1', () =>
        HttpResponse.json(
          seerrTitleDetail({
            keywords: [
              { id: 1, name: 'dinosaur' },
              { id: 2, name: 'island' },
            ],
          })
        )
      ),
      http.get('http://localhost:5055/api/v1/movie/2', () => HttpResponse.json(seerrTitleDetail()))
    );

    await expect(finder.themesOf({ contentType: 'movie', tmdbId: 1 })).resolves.toEqual([
      'dinosaur',
      'island',
    ]);
    await expect(finder.themesOf({ contentType: 'movie', tmdbId: 2 })).resolves.toEqual([]);
  });

  it('answers no themes for a film TMDB no longer has', async () => {
    server.use(
      http.get(
        'http://localhost:5055/api/v1/movie/404',
        () => new HttpResponse(null, { status: 404 })
      )
    );

    await expect(finder.themesOf({ contentType: 'movie', tmdbId: 404 })).resolves.toEqual([]);
  });

  it('fails when Seerr fails', async () => {
    const refused = () => new HttpResponse(null, { status: 403 });
    server.use(
      http.get(SEARCH, refused),
      http.get(MOVIES, refused),
      http.get('http://localhost:5055/api/v1/movie/1', refused)
    );

    await expect(finder.findTheme('heist')).rejects.toThrow();
    await expect(finder.findTitles({ contentType: 'movie', themeId: 1 })).rejects.toThrow();
    await expect(finder.themesOf({ contentType: 'movie', tmdbId: 1 })).rejects.toThrow();
  });

  it('fails on an answer it cannot read, rather than reading it as empty', async () => {
    server.use(http.get(SEARCH, () => HttpResponse.json({ page: 1, total_pages: 1 })));

    await expect(finder.findTheme('heist')).rejects.toThrow();
  });
});
