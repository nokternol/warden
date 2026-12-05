import ky, { HTTPError, type KyInstance, type Options } from 'ky';
import { type CallStep, type ProviderCallFailure, recognise } from './providerCallFailure';

/** How long a call waits for the provider to answer before it fails. */
export const CALL_TIMEOUT_MS = 10_000;

/** What a connection sends with a call: the query, the headers and a JSON body. */
export type CallOptions = Pick<Options, 'searchParams' | 'headers' | 'json'> & {
  /**
   * A 404 answer is the provider saying the thing isn't there, which the caller takes as its
   * answer: the call succeeds, `json` reads it as null, and nothing is recorded as a failure.
   */
  notFoundIsAnswer?: true;
};

/** Where a failed call went: its method and the path of its address, without the query. */
export interface FailedCall {
  method: string;
  /** Left out when the address can't be parsed. */
  path?: string;
}

/** Records one failed call, once. */
export type RecordFailure = (failure: ProviderCallFailure, call: FailedCall) => void;

/**
 * One call to the provider. Awaited, it resolves once the provider answers, without reading the
 * answer; `json` reads the answer as JSON. Either way it fails only as a ProviderCallFailure.
 */
export interface ProviderCall extends Promise<void> {
  json<T = unknown>(): Promise<T>;
}

/**
 * Lets go of an error answer's body without reading it: the answer is the provider's failure, and
 * nothing of its body is kept. Cancelling frees the connection straight away, however large the
 * body is or however slowly it arrives.
 */
function letGo(answer: Response): void {
  answer.body?.cancel().catch(() => undefined);
}

/**
 * The pieces of an answer's body, as they arrive. Fails with a `TimeoutError` when nothing arrives
 * for `CALL_TIMEOUT_MS`, after calling `onSilence`; the limit restarts with every piece, so an
 * answer that keeps arriving never fails however long it takes. No timer outlives the iteration.
 */
async function* piecesOf(
  answer: Response,
  onSilence: (reason: Error) => void
): AsyncGenerator<Uint8Array> {
  const pieces = answer.body?.getReader();
  if (!pieces) return;
  try {
    for (;;) {
      let limit: ReturnType<typeof setTimeout> | undefined;
      const silent = new Promise<never>((_, reject) => {
        limit = setTimeout(() => {
          const reason = new DOMException('The answer stalled', 'TimeoutError');
          onSilence(reason);
          reject(reason);
        }, CALL_TIMEOUT_MS);
      });
      try {
        const next = pieces.read();
        next.catch(() => undefined);
        const { done, value } = await Promise.race([next, silent]);
        if (done) return;
        yield value;
      } finally {
        clearTimeout(limit);
      }
    }
  } finally {
    pieces.cancel().catch(() => undefined);
  }
}

type Method = 'get' | 'post' | 'put' | 'delete';

function pathOf(input: string, prefixUrl: string): string | undefined {
  try {
    return new URL(input, prefixUrl).pathname;
  } catch {
    return undefined;
  }
}

/**
 * The one way a connection calls its provider. Each call is built, sent and read through the HTTP
 * library, whose timeout and retries apply as they are; a failure at any of those steps is handed
 * to recognition with the step it happened at, then recorded once. The library's error hook only
 * lets go of error answers; recognition doesn't use it, because it misses timeouts.
 */
export class ProviderClient {
  private readonly http: KyInstance;

  constructor(
    private readonly prefixUrl: string,
    private readonly provider: string,
    private readonly record: RecordFailure
  ) {
    this.http = ky.create({
      prefixUrl,
      timeout: CALL_TIMEOUT_MS,
      headers: { Accept: 'application/json' },
      hooks: {
        // Runs for every error answer, including each attempt the library goes on to retry.
        beforeError: [
          (error) => {
            letGo(error.response);
            return error;
          },
        ],
      },
    });
  }

  get(path: string, options?: CallOptions): ProviderCall {
    return this.call('get', path, options);
  }

  post(path: string, options?: CallOptions): ProviderCall {
    return this.call('post', path, options);
  }

  put(path: string, options?: CallOptions): ProviderCall {
    return this.call('put', path, options);
  }

  delete(path: string, options?: CallOptions): ProviderCall {
    return this.call('delete', path, options);
  }

  private call(method: Method, path: string, options: CallOptions = {}): ProviderCall {
    const call: FailedCall = { method: method.toUpperCase(), path: pathOf(path, this.prefixUrl) };
    const answer = this.answer(method, path, options, call);
    // A caller that reads the answer never awaits the call itself.
    answer.catch(() => undefined);
    const answered: Promise<void> = answer.then(() => undefined);
    answered.catch(() => undefined);
    return Object.assign(answered, { json: <T>() => answer as Promise<T> });
  }

  /**
   * Sends the call and reads its answer, once, whether the caller reads it or only awaits the call:
   * an answer that isn't the provider's API is a failure either way.
   */
  private async answer(
    method: Method,
    path: string,
    { notFoundIsAnswer, ...options }: CallOptions,
    call: FailedCall
  ): Promise<unknown> {
    const stalled = new AbortController();
    let answer: Response;
    try {
      answer = await this.http[method](path, { ...options, signal: stalled.signal });
    } catch (err) {
      if (notFoundIsAnswer && err instanceof HTTPError && err.response.status === 404) return null;
      throw this.failed(err, { step: 'sending' }, call);
    }
    return this.read(answer, stalled, call);
  }

  /**
   * Reads the answer as JSON; an empty answer reads as '', as the HTTP library reads it. The HTTP
   * library's timeout ends when the answer starts, so the pieces of the answer have their own
   * limit (`piecesOf`); on silence the request is aborted, which frees its connection.
   */
  private async read(
    answer: Response,
    stalled: AbortController,
    call: FailedCall
  ): Promise<unknown> {
    try {
      const decoder = new TextDecoder();
      let text = '';
      for await (const piece of piecesOf(answer, (reason) => stalled.abort(reason))) {
        text += decoder.decode(piece, { stream: true });
      }
      text += decoder.decode();
      return text === '' ? '' : JSON.parse(text);
    } catch (err) {
      throw this.failed(err, { step: 'reading', answer }, call);
    }
  }

  private failed(err: unknown, at: CallStep, call: FailedCall): ProviderCallFailure {
    const failure = recognise(err, at, this.provider);
    this.record(failure, call);
    return failure;
  }
}
