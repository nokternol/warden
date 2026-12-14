import { getChildLogger } from '@server/kernel/logger';
import type { SeerrIssue, SeerrRequest } from '@server/modules/providers/connections/answers/seerr';
import type { ProviderConfig } from '@server/modules/providers/connections/baseProviderConnection';
import { SeerrProvider } from '@server/modules/providers/connections/seerrProvider';
import { seerrRequest } from '@tests/factories/anyProgram';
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
  function request(tmdbId: number, status: number): SeerrRequest {
    return seerrRequest({
      id: 1,
      status,
      type: 'movie',
      requestedBy: { id: 1, displayName: 'u', email: 'u@u.com' },
      media: { tmdbId, title: 'T' },
      createdAt: '',
    });
  }

  function issue(tmdbId: number): SeerrIssue {
    return { id: 1, status: 1, media: { tmdbId } };
  }

  it('reports request status and whether an issue exists, by TMDB id', async () => {
    const provider = new SeerrProvider(
      { name: 'Seerr', url: 'http://localhost:5055', apiKey: 'k', settings: {} },
      logger
    );
    vi.spyOn(provider, 'getRequests').mockResolvedValue([request(100, 2), request(999, 3)]);
    vi.spyOn(provider, 'getIssues').mockResolvedValue([issue(100), issue(555)]);

    expect(await provider.readReportedFacts()).toEqual(
      new Map([
        [100, { requestStatus: 2, hasIssue: true }],
        [999, { requestStatus: 3 }],
        [555, { hasIssue: true }],
      ])
    );
  });

  it('keeps the newest request status when a title has several requests', async () => {
    const requests = [
      { id: 1, status: 2, media: { tmdbId: 100 } },
      { id: 2, status: 5, media: { tmdbId: 100 } },
    ];
    server.use(
      http.get('http://seerr-newest.local/api/v1/request', ({ request }) => {
        const ascending = new URL(request.url).searchParams.get('sortDirection') === 'asc';
        const ordered = ascending ? requests : [...requests].reverse();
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

    const facts = await newestProvider.readReportedFacts();

    expect(facts.get(100)?.requestStatus).toBe(5);
  });
});
