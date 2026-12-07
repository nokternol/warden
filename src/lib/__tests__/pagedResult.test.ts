import { describe, expect, it } from 'vitest';
import { type PageAnswer, type PageFetcher, PagedResult } from '../pagedResult';

/** A page fetcher that records every page asked for and answers only when told to. */
function recordingFetcher(pageSize = 10) {
  const asked: {
    page: number;
    signal: AbortSignal;
    answer: (a: PageAnswer<string, null>) => void;
    fail: (error: Error) => void;
  }[] = [];
  const fetcher: PageFetcher<string, null> = {
    requestKey: 'movies',
    pageSize,
    fetchPage: (page, signal) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
        asked.push({ page, signal, answer: resolve, fail: reject });
      }),
  };
  return { fetcher, asked };
}

/** Lets answered promises settle. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A page of `size` titles named by their positions. */
function pageOf(
  page: number,
  size: number,
  total: number,
  version = 1,
  name = 'title'
): PageAnswer<string, null> {
  const first = (page - 1) * size;
  const count = Math.max(0, Math.min(size, total - first));
  return {
    items: Array.from({ length: count }, (_, i) => `${name} ${first + i}`),
    total,
    about: null,
    version,
  };
}

describe('PagedResult', () => {
  it('starting asks for page 1, and it is never cancelled before the first answer', () => {
    const { fetcher, asked } = recordingFetcher();
    const result = new PagedResult(fetcher);

    result.start();
    result.follow({ onScreen: null, wanted: null });

    expect(asked.map((a) => [a.page, a.signal.aborted])).toEqual([[1, false]]);
  });

  it('wanted positions ask for the pages holding them, by number, and no pages before them', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();

    result.follow({ onScreen: { first: 500, last: 511 }, wanted: { first: 500, last: 511 } });

    expect(asked.map((a) => a.page)).toEqual([1, 51, 52]);
  });

  it('a request for pages the owner moved past is cancelled and shows no failure', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();
    result.follow({ onScreen: { first: 500, last: 509 }, wanted: { first: 500, last: 509 } });

    result.follow({ onScreen: { first: 900, last: 909 }, wanted: null });
    await settled();

    expect([asked[1].signal.aborted, result.view().error]).toEqual([true, null]);
  });

  it('pages far from the screen are let go and asked for again on return', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    const sight = (first: number) => ({
      onScreen: { first, last: first + 9 },
      wanted: { first, last: first + 9 },
    });
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();
    result.follow(sight(500));
    asked[1].answer(pageOf(51, 10, 2000));
    await settled();
    result.follow(sight(900));
    asked[2].answer(pageOf(91, 10, 2000));
    await settled();

    result.follow(sight(500));

    expect(asked.map((a) => a.page)).toEqual([1, 51, 91, 51]);
  });

  it('a failed page is not asked for again until Retry', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    const sight = { onScreen: { first: 500, last: 509 }, wanted: { first: 500, last: 509 } };
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();
    result.follow(sight);
    asked[1].fail(new Error('server down'));
    await settled();

    result.follow(sight);
    const beforeRetry = asked.map((a) => a.page);
    result.retry();

    expect([beforeRetry, asked.map((a) => a.page)]).toEqual([
      [1, 51],
      [1, 51, 51],
    ]);
  });

  it('a failed first page loads on Retry', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].fail(new Error('server down'));
    await settled();

    result.retry();

    expect(asked.map((a) => a.page)).toEqual([1, 1]);
  });

  it('Retry while the first page is still being asked for sends no second request', async () => {
    const { fetcher, asked } = recordingFetcher();
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].fail(new Error('timeout'));
    await settled();
    result.retry();

    result.retry();

    expect(asked.map((a) => a.page)).toEqual([1, 1]);
  });

  it('an answer from a newer library version reloads the pages on screen from it', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();
    result.follow({ onScreen: { first: 495, last: 504 }, wanted: { first: 495, last: 504 } });
    asked[1].answer(pageOf(50, 10, 2000));
    await settled();

    asked[2].answer(pageOf(51, 10, 1990, 2, 'newer'));
    await settled();

    const view = result.view();
    expect([asked.map((a) => a.page), view.at(495), view.at(500), view.total]).toEqual([
      [1, 50, 51, 50],
      { loading: true },
      { item: 'newer 500' },
      1990,
    ]);
  });

  it('an answer from the same library version with a different total reloads the pages on screen from it', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();
    result.follow({ onScreen: { first: 1985, last: 1994 }, wanted: { first: 1985, last: 1994 } });
    asked[1].answer(pageOf(199, 10, 1995));
    await settled();

    asked[2].answer(pageOf(200, 10, 2005, 1, 'later'));
    await settled();

    const view = result.view();
    expect([asked.map((a) => a.page), view.at(1985), view.at(1994), view.total]).toEqual([
      [1, 199, 200, 199],
      { loading: true },
      { item: 'later 1994' },
      2005,
    ]);
  });

  it('an answer from an older library version changes nothing, and its page is asked for once more', async () => {
    const { fetcher, asked } = recordingFetcher(10);
    const result = new PagedResult(fetcher);
    result.start();
    asked[0].answer(pageOf(1, 10, 2000));
    await settled();
    result.follow({ onScreen: { first: 495, last: 504 }, wanted: { first: 495, last: 504 } });
    asked[2].answer(pageOf(51, 10, 1990, 2, 'newer'));
    await settled();

    asked[1].answer(pageOf(50, 10, 2000, 1));
    await settled();
    asked[3].answer(pageOf(50, 10, 2000, 1));
    await settled();

    const view = result.view();
    expect([asked.map((a) => a.page), view.at(495), view.total]).toEqual([
      [1, 50, 51, 50],
      { loading: true },
      1990,
    ]);
  });
});
