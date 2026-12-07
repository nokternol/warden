import type { PageAnswer, PageFetcher } from '@app/lib/pagedResult';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSightedList } from '../useSightedList';

/** A page fetcher for one request, recording every page asked into a shared log. */
type Asked = { requestKey: string; page: number; signal?: AbortSignal };

function fetcherFor(requestKey: string, asked: Asked[]) {
  const fetcher: PageFetcher<string, null> = {
    requestKey,
    pageSize: 10,
    fetchPage: (page, signal) => {
      asked.push({ requestKey, page, signal });
      return new Promise<PageAnswer<string, null>>(() => {});
    },
  };
  return fetcher;
}

describe('useSightedList', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('an equal request on re-render keeps the loaded pages', () => {
    const asked: Asked[] = [];
    const { rerender } = renderHook(({ fetcher }) => useSightedList(fetcher), {
      initialProps: { fetcher: fetcherFor('movie|[]|title', asked) },
    });

    rerender({ fetcher: fetcherFor('movie|[]|title', asked) });

    expect(asked.map(({ requestKey, page }) => [requestKey, page])).toEqual([
      ['movie|[]|title', 1],
    ]);
  });

  it("a new request cancels the old result's requests and loads the new first page", () => {
    const asked: Asked[] = [];
    const { rerender } = renderHook(({ fetcher }) => useSightedList(fetcher), {
      initialProps: { fetcher: fetcherFor('movie|[]|title', asked) },
    });

    rerender({ fetcher: fetcherFor('movie|[]|year', asked) });

    expect(
      asked.map(({ requestKey, page, signal }) => [requestKey, page, signal?.aborted])
    ).toEqual([
      ['movie|[]|title', 1, true],
      ['movie|[]|year', 1, false],
    ]);
  });

  it('titles reported on screen for the dwell time are asked for', () => {
    vi.useFakeTimers();
    const asked: Asked[] = [];
    const { result } = renderHook(() => useSightedList(fetcherFor('movie|[]|title', asked)));

    act(() => result.current?.report({ first: 500, last: 509 }));
    act(() => vi.advanceTimersByTime(1000));

    expect(asked.map(({ page }) => page)).toEqual([1, 51]);
  });

  it('leaving the page cancels requests and timers', () => {
    vi.useFakeTimers();
    const asked: Asked[] = [];
    const { result, unmount } = renderHook(() =>
      useSightedList(fetcherFor('movie|[]|title', asked))
    );
    act(() => result.current?.report({ first: 500, last: 509 }));

    unmount();

    expect([asked.map(({ page, signal }) => [page, signal?.aborted]), vi.getTimerCount()]).toEqual([
      [[1, true]],
      0,
    ]);
  });

  it('the count and what the answer says about its data come from the newest answer', async () => {
    const fetcher: PageFetcher<string, { asOf: string }> = {
      requestKey: 'movie|[]|title',
      pageSize: 10,
      fetchPage: async () => ({
        items: ['Heat'],
        total: 1,
        about: { asOf: 'today' },
        version: 1,
      }),
    };
    const { result } = renderHook(() => useSightedList(fetcher));

    await act(async () => {});

    const view = result.current?.view;
    expect([view?.total, view?.about, view?.at(0)]).toEqual([
      1,
      { asOf: 'today' },
      { item: 'Heat' },
    ]);
  });

  it('no request browses nothing', () => {
    const { result } = renderHook(() => useSightedList(null));

    expect(result.current).toBeNull();
  });
});
