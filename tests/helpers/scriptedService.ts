import { server } from '@tests/mocks/server';
import { HttpResponse, http } from 'msw';
import { vi } from 'vitest';

/** What a scripted service answers to one request. Left out: status 200, no body, at once. */
export interface ScriptedAnswer {
  status?: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** How long the service takes to start its answer. */
  startsAfterMs?: number;
}

/** One request as the service received it. `addressLength` counts the path and the query. */
export interface ReceivedRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  addressLength: number;
}

export interface ScriptedService {
  /** Every request received, in order. */
  requests: ReceivedRequest[];
  /** The most requests the service held unanswered at one moment. */
  mostAtOnce(): number;
}

/** Lets network work that is already due finish; no test clock moves. */
async function settle(turns = 20): Promise<void> {
  for (let turn = 0; turn < turns; turn++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

/** Stands in for the service at `address`, answering every request as `answer` says. */
export function scriptedService(
  address: string,
  answer: (request: ReceivedRequest) => ScriptedAnswer
): ScriptedService {
  const requests: ReceivedRequest[] = [];
  let unanswered = 0;
  let most = 0;
  server.use(
    http.all(`${address}/*`, async ({ request }) => {
      const url = new URL(request.url);
      const received: ReceivedRequest = {
        method: request.method,
        path: url.pathname,
        query: url.searchParams,
        addressLength: url.pathname.length + url.search.length,
      };
      requests.push(received);
      unanswered++;
      most = Math.max(most, unanswered);
      const { status = 200, body, headers, startsAfterMs = 0 } = answer(received);
      if (startsAfterMs > 0) await new Promise((resolve) => setTimeout(resolve, startsAfterMs));
      else await settle(3);
      unanswered--;
      return body === undefined
        ? new HttpResponse(null, { status, headers })
        : HttpResponse.json(body as Record<string, unknown>, { status, headers });
    })
  );
  return { requests, mostAtOnce: () => most };
}

/** What became of a call by a moment on the test clock. */
export type Outcome<T> =
  { is: 'answered'; with: T } | { is: 'failed'; because: string } | { is: 'waiting' };

export const answered = <T>(value: T): Outcome<T> => ({ is: 'answered', with: value });
export const failed = (because: string): Outcome<never> => ({ is: 'failed', because });
export const waiting: Outcome<never> = { is: 'waiting' };

/** The moment the test clock starts at in `outcomeAfter`. */
export const TEST_CLOCK_START = new Date('2026-01-01T00:00:00Z');

/** What became of `call` once `ms` have passed on the test clock, without waiting for them. */
export async function outcomeAfter<T>(ms: number, call: () => Promise<T>): Promise<Outcome<T>> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: TEST_CLOCK_START });
  try {
    let outcome: Outcome<T> = waiting;
    call().then(
      (value) => {
        outcome = answered(value);
      },
      (error: unknown) => {
        outcome = failed(error instanceof Error ? error.message : String(error));
      }
    );
    await settle();
    const steps = 40;
    for (let step = 0; step < steps && ms > 0; step++) {
      await vi.advanceTimersByTimeAsync(ms / steps);
      await settle(5);
    }
    await settle();
    return outcome;
  } finally {
    vi.useRealTimers();
  }
}
