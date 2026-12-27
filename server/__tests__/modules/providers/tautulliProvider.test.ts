import { getChildLogger } from '@server/kernel/logger';
import type { FactReporter } from '@server/modules/providers';
import type { ProviderConfig } from '@server/modules/providers/connections/baseProviderConnection';
import {
  HISTORY_PAGE_SIZE,
  type TautulliHistoryItem,
  TautulliProvider,
} from '@server/modules/providers/connections/tautulliProvider';
import { tautulliHistoryRow } from '@tests/factories/anyProgram';
import { tautulliHistoryItem } from '@tests/factories/serverOnly';
import { slicePage } from '@tests/mocks/handlers/slicePage';
import { server } from '@tests/mocks/server';
import { HttpResponse, http } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';

const logger = getChildLogger('TestTautulliProvider');

const TAUTULLI_URL = 'http://localhost:8181';

/** The `start` and `length` a `get_history` request asks for; Tautulli answers 25 rows from 0 when they are missing. */
function pageRequested(url: URL) {
  return {
    start: Number(url.searchParams.get('start') ?? 0),
    length: Number(url.searchParams.get('length') ?? 25),
  };
}

/** Tautulli answers a stream still playing as a row with no history id, unless asked for stored history only. */
function answeredRows<T extends { row_id: number | null }>(url: URL, rows: T[]): T[] {
  return url.searchParams.get('include_activity') === '0'
    ? rows.filter((row) => row.row_id !== null)
    : rows;
}

const mockConfig: ProviderConfig = {
  name: 'Test Tautulli',
  url: TAUTULLI_URL,
  apiKey: 'fake-api-key',
  settings: {},
};

afterEach(() => server.resetHandlers());

describe('TautulliProvider', () => {
  const provider = new TautulliProvider(mockConfig, logger);

  it('fetches and parses watch history correctly', async () => {
    const history = await provider.getHistory();
    expect(history).toHaveLength(2);
    expect(history[0].title).toBe('The Matrix');
    expect(history[0].watched_status).toBe(1);
  });

  it('returns rating keys as text, matching how Plex keys are stored', async () => {
    const history = await provider.getHistory();
    expect(history.map((h) => [h.rating_key, h.grandparent_rating_key])).toEqual([
      ['123', undefined],
      ['456', '789'],
    ]);
  });

  it('reads play history larger than one page', async () => {
    const rows = Array.from({ length: HISTORY_PAGE_SIZE + 1 }, (_, i) =>
      tautulliHistoryRow({
        row_id: i,
        rating_key: i,
        title: `Title ${i}`,
        user: 'testuser',
        watched_status: 1,
        duration: 100,
        play_duration: 100,
      })
    );
    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, ({ request }) => {
        const { start, length } = pageRequested(new URL(request.url));
        return HttpResponse.json({
          response: {
            result: 'success',
            data: { data: slicePage(rows, start, length), recordsFiltered: rows.length },
          },
        });
      })
    );

    const history = await provider.getHistory();

    expect(history).toHaveLength(HISTORY_PAGE_SIZE + 1);
    expect(history.map((item) => item.row_id)).toEqual(rows.map((row) => row.row_id));
  });
});

describe('TautulliProvider — actuator tasks', () => {
  const provider = new TautulliProvider(mockConfig, logger);
  const task = (id: string) => provider.tasks().find((t) => t.id === id)!;

  it('declares only deleteWatchHistory — session/notification tasks are not in the vocabulary', () => {
    expect(provider.tasks().map((t) => t.id)).toEqual(['deleteWatchHistory']);

    const del = task('deleteWatchHistory');
    expect(del.destructive).toBe(true);
    expect(del.affects).toBe('media');
  });

  /** Wires a stateful /api/v2 handler: history rows per lookup key, capturing delete calls. */
  function stubHistoryApi(rowsByKey: Record<string, Array<{ row_id: number | null }>>) {
    const deleteCalls: Array<string | null> = [];
    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, ({ request }) => {
        const url = new URL(request.url);
        const cmd = url.searchParams.get('cmd');
        if (cmd === 'get_history') {
          const key =
            url.searchParams.get('rating_key') ?? url.searchParams.get('grandparent_rating_key');
          const qualifier = url.searchParams.has('rating_key') ? 'rating' : 'grandparent';
          const rows = answeredRows(url, rowsByKey[`${qualifier}:${key}`] ?? []);
          const { start, length } = pageRequested(url);
          return HttpResponse.json({
            response: {
              result: 'success',
              data: { data: slicePage(rows, start, length), recordsFiltered: rows.length },
            },
          });
        }
        if (cmd === 'delete_history') {
          deleteCalls.push(url.searchParams.get('row_ids'));
          return HttpResponse.json({ response: { result: 'success', data: null } });
        }
        return HttpResponse.json(
          { response: { result: 'error', message: 'Unknown command' } },
          { status: 400 }
        );
      })
    );
    return deleteCalls;
  }

  it('deleteWatchHistory collects row ids by rating_key and grandparent_rating_key, then deletes once', async () => {
    const deleteCalls = stubHistoryApi({
      'rating:101': [{ row_id: 1 }, { row_id: 2 }],
      'grandparent:101': [{ row_id: 3 }],
      'rating:202': [{ row_id: 8 }],
    });

    await task('deleteWatchHistory').run(['101', '202']);

    expect(deleteCalls).toEqual(['1,2,3,8']);
  });

  it('deleteWatchHistory reports the one answer for every title', async () => {
    stubHistoryApi({ 'rating:101': [{ row_id: 1 }], 'rating:202': [{ row_id: 2 }] });
    expect(await task('deleteWatchHistory').run(['101', '202'])).toEqual(
      new Map([
        ['101', { outcome: 'done' }],
        ['202', { outcome: 'done' }],
      ])
    );

    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, ({ request }) =>
        new URL(request.url).searchParams.get('cmd') === 'delete_history'
          ? new HttpResponse(null, { status: 400 })
          : undefined
      )
    );
    expect(await task('deleteWatchHistory').run(['101', '202'])).toEqual(
      new Map([
        ['101', { outcome: 'notDone', reason: 'Test Tautulli answered with an error (400)' }],
        ['202', { outcome: 'notDone', reason: 'Test Tautulli answered with an error (400)' }],
      ])
    );
  });

  it('deleteWatchHistory dedupes row ids seen under both lookup keys', async () => {
    const deleteCalls = stubHistoryApi({
      'rating:101': [{ row_id: 1 }, { row_id: 2 }],
      'grandparent:101': [{ row_id: 2 }],
    });

    await task('deleteWatchHistory').run(['101']);

    expect(deleteCalls).toEqual(['1,2']);
  });

  it('deleteWatchHistory deletes every session of a viewing Tautulli merged into one row', async () => {
    const deleteCalls: Array<string | null> = [];
    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('cmd') === 'delete_history') {
          deleteCalls.push(url.searchParams.get('row_ids'));
          return HttpResponse.json({ response: { result: 'success', data: null } });
        }
        // Tautulli merges a paused-and-resumed viewing into one row unless asked not to.
        const ungrouped = url.searchParams.get('grouping') === '0';
        const rows =
          url.searchParams.get('rating_key') === '101'
            ? ungrouped
              ? [{ row_id: 1 }, { row_id: 2 }]
              : [{ row_id: 2, group_count: 2, group_ids: '1,2' }]
            : [];
        const { start, length } = pageRequested(url);
        return HttpResponse.json({
          response: {
            result: 'success',
            data: { data: slicePage(rows, start, length), recordsFiltered: rows.length },
          },
        });
      })
    );

    await task('deleteWatchHistory').run(['101']);

    expect(deleteCalls).toEqual(['1,2']);
  });

  it('deleteWatchHistory leaves a stream still playing alone', async () => {
    const deleteCalls = stubHistoryApi({
      'rating:101': [{ row_id: 1 }, { row_id: null }],
    });

    await task('deleteWatchHistory').run(['101']);

    expect(deleteCalls).toEqual(['1']);
  });

  it('deleteWatchHistory issues no delete when nothing matched', async () => {
    const deleteCalls = stubHistoryApi({});

    await task('deleteWatchHistory').run(['999']);

    expect(deleteCalls).toEqual([]);
  });

  it('deletes every watch-history row of a title beyond one page', async () => {
    const rows = Array.from({ length: HISTORY_PAGE_SIZE + 1 }, (_, i) => ({ row_id: i }));
    const deletedRowIds: number[] = [];
    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, ({ request }) => {
        const url = new URL(request.url);
        if (url.searchParams.get('cmd') === 'delete_history') {
          deletedRowIds.push(...(url.searchParams.get('row_ids') ?? '').split(',').map(Number));
          return HttpResponse.json({ response: { result: 'success', data: null } });
        }
        const held = url.searchParams.get('rating_key') === '42' ? rows : [];
        const { start, length } = pageRequested(url);
        // A server caps its page, whatever length was asked for.
        const cappedLength = Math.min(length, HISTORY_PAGE_SIZE);
        return HttpResponse.json({
          response: {
            result: 'success',
            data: { data: slicePage(held, start, cappedLength), recordsFiltered: held.length },
          },
        });
      })
    );

    await task('deleteWatchHistory').run(['42']);

    expect(deletedRowIds).toHaveLength(HISTORY_PAGE_SIZE + 1);
    expect([...deletedRowIds].sort((a, b) => a - b)).toEqual(rows.map((row) => row.row_id));
  });

  it('reads every page of play history, not just the first', async () => {
    const rows = Array.from({ length: 1003 }, (_, i) =>
      tautulliHistoryRow({
        row_id: i,
        rating_key: String(i),
      })
    );
    server.use(
      http.get('http://tautulli.local:8181/api/v2', ({ request }) => {
        const { start, length } = pageRequested(new URL(request.url));
        return HttpResponse.json({
          response: {
            result: 'success',
            data: { data: slicePage(rows, start, length), recordsFiltered: rows.length },
          },
        });
      })
    );
    const pagedProvider = new TautulliProvider(
      { name: 'Paged Tautulli', url: 'http://tautulli.local:8181', apiKey: 'k', settings: {} },
      logger
    );

    const history = await pagedProvider.getHistory();

    expect(history).toHaveLength(1003);
    expect(history.map((item) => item.row_id)).toEqual(rows.map((row) => row.row_id));
  });
});

describe('TautulliProvider — reported facts', () => {
  /** One completed, stored view of `rating_key`, stopped at `stopped`. */
  function view(rating_key: string, stopped?: number): TautulliHistoryItem {
    return tautulliHistoryItem({
      row_id: 1,
      rating_key,
      title: 'T',
      watched_status: 1,
      duration: 3600,
      play_duration: 3600,
      user_id: 1,
      user: 'u',
      ...(stopped !== undefined ? { stopped } : {}),
    });
  }

  /** One completed, stored view of `rating_key`, stopped at `stopped` (Unix seconds). */
  function viewOf(rating_key: string, stopped?: number): TautulliHistoryItem {
    return view(rating_key, stopped);
  }

  /** The facts Tautulli reports when its history holds exactly `history`. */
  async function reportedFor(history: TautulliHistoryItem[]) {
    const provider = new TautulliProvider(mockConfig, logger);
    vi.spyOn(provider, 'getHistory').mockResolvedValue(history);
    return provider.readReportedFacts();
  }

  it('reports the play count and last play of each rating key', async () => {
    const facts = await reportedFor([
      view('abc123', 1700000000),
      view('abc123', 1600000000),
      view('other'),
    ]);

    expect(facts).toEqual(
      new Map([
        [
          'abc123',
          {
            playCount: 2,
            lastWatchedAt: new Date(1700000000 * 1000).toISOString(),
            viewerPlays: [{ viewerId: '1', viewer: 'u', plays: 2 }],
          },
        ],
        ['other', { playCount: 1, viewerPlays: [{ viewerId: '1', viewer: 'u', plays: 1 }] }],
      ])
    );
  });

  it('counts only stored views Tautulli marks fully watched, as Plex would', async () => {
    // `row_id: null` is off-schema on purpose: Tautulli's live-activity rows carry none, and the
    // stub drops them when `include_activity=0` is sent.
    const row = (
      row_id: number | null,
      rating_key: string,
      watched_status: number,
      stopped: number
    ) => ({
      row_id,
      rating_key,
      title: 'T',
      user_id: 1,
      user: 'u',
      watched_status,
      duration: 3600,
      play_duration: 3600,
      stopped,
    });
    const rows = [
      row(1, 'abc123', 1, 1000),
      row(2, 'abc123', 0.75, 2000),
      row(null, 'abc123', 1, 3000),
      row(3, 'partial', 0.5, 4000),
    ];
    server.use(
      http.get(`${TAUTULLI_URL}/api/v2`, ({ request }) => {
        const url = new URL(request.url);
        const answered = answeredRows(url, rows);
        const { start, length } = pageRequested(url);
        return HttpResponse.json({
          response: {
            result: 'success',
            data: { data: slicePage(answered, start, length), recordsFiltered: answered.length },
          },
        });
      })
    );

    const facts = await new TautulliProvider(mockConfig, logger).readReportedFacts();

    expect(facts).toEqual(
      new Map([
        [
          'abc123',
          {
            playCount: 1,
            lastWatchedAt: new Date(1000 * 1000).toISOString(),
            viewerPlays: [{ viewerId: '1', viewer: 'u', plays: 1 }],
          },
        ],
      ])
    );
  });

  it('leaves out a title it was asked about and holds no completed play of', async () => {
    const provider = new TautulliProvider(mockConfig, logger);
    vi.spyOn(provider, 'getHistory').mockResolvedValue([
      view('seen'),
      { ...view('started'), watched_status: 0.5 },
    ]);
    const reporter: FactReporter = provider;

    const answer = await reporter.readReportedFacts(['seen', 'started', 'never']);

    expect([...answer.keys()]).toEqual(['seen']);
  });

  it('counts a view of an episode as a view of its show, which a series is matched by', async () => {
    const episode = (rating_key: string, stopped: number): TautulliHistoryItem => ({
      ...view(rating_key, stopped),
      grandparent_rating_key: 'show',
      media_type: 'episode',
    });

    const facts = await reportedFor([episode('ep1', 5), episode('ep2', 9)]);

    expect(facts).toEqual(
      new Map([
        [
          'show',
          {
            playCount: 2,
            lastWatchedAt: new Date(9 * 1000).toISOString(),
            viewerPlays: [{ viewerId: '1', viewer: 'u', plays: 2 }],
          },
        ],
      ])
    );
  });

  it("reports each viewer's completed views of a title", async () => {
    const view = (user_id: number, user: string, watched_status = 1) => ({
      ...viewOf('abc123'),
      user_id,
      user,
      watched_status,
    });

    const facts = await reportedFor([
      view(7, 'Ann'),
      view(7, 'Ann'),
      view(8, 'Ben'),
      view(8, 'Ben', 0.5),
    ]);

    expect(facts.get('abc123')).toEqual(
      expect.objectContaining({
        playCount: 3,
        viewerPlays: [
          { viewerId: '7', viewer: 'Ann', plays: 2 },
          { viewerId: '8', viewer: 'Ben', plays: 1 },
        ],
      })
    );
  });

  it('names a renamed viewer the same on every title', async () => {
    const onA = { ...viewOf('a', 1000), user_id: 7, user: 'Ann' };
    const onB = { ...viewOf('b', 2000), user_id: 7, user: 'Anne' };

    const facts = await reportedFor([onA, onB]);

    for (const key of ['a', 'b']) {
      expect(facts.get(key)?.viewerPlays).toEqual([{ viewerId: '7', viewer: 'Anne', plays: 1 }]);
    }
  });

  it('keeps one viewer through a rename, under the name of the latest view', async () => {
    const older = { ...viewOf('abc123', 1000), user_id: 7, user: 'Ann' };
    const newer = { ...viewOf('abc123', 2000), user_id: 7, user: 'Anne' };

    const inOrder = await reportedFor([older, newer]);
    const reversed = await reportedFor([newer, older]);

    for (const facts of [inOrder, reversed]) {
      expect(facts.get('abc123')?.viewerPlays).toEqual([
        { viewerId: '7', viewer: 'Anne', plays: 2 },
      ]);
    }
  });
});
