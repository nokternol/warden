import ky, { type KyInstance, type ResponsePromise } from 'ky';
import type { Logger } from 'winston';
import { ProviderCallFailure } from './providerCallFailure';

/** The calls a connection makes to its provider: ky's, except that each fails as a ProviderCallFailure. */
type ProviderCalls = Pick<KyInstance, 'get' | 'post' | 'put' | 'delete'>;

/** Where a failed call went: its method and the path of its address, without the query. */
interface FailedCall {
  method: string;
  path: string;
}

const BODY_READERS = ['json', 'text', 'arrayBuffer', 'blob', 'formData'] as const;

/**
 * Wraps the HTTP library's calls so every way one can fail (an error answer, a timeout, nothing
 * reachable, an unreadable body) passes through `fail`, outside the library: its own error hook
 * misses timeouts, and its retries stay as they are.
 */
function failingThrough(
  http: KyInstance,
  prefixUrl: string,
  fail: (err: unknown, call: FailedCall) => Error
): ProviderCalls {
  const wrap = (method: keyof ProviderCalls) =>
    ((input: Parameters<KyInstance['get']>[0], options?: Parameters<KyInstance['get']>[1]) => {
      const call = {
        method: method.toUpperCase(),
        path: new URL(String(input), prefixUrl).pathname,
      };
      // The response and its body reader both reject when the call fails: one failure, once.
      let failure: Error | undefined;
      const rethrow = (err: unknown): never => {
        failure ??= fail(err, call);
        throw failure;
      };
      const response = http[method](input, options);
      const wrapped = response.catch(rethrow) as ResponsePromise;
      // A caller that reads only the body never awaits the response itself.
      wrapped.catch(() => undefined);
      for (const reader of BODY_READERS) {
        Object.assign(wrapped, { [reader]: () => response[reader]().catch(rethrow) });
      }
      return wrapped;
    }) as KyInstance[typeof method];
  return { get: wrap('get'), post: wrap('post'), put: wrap('put'), delete: wrap('delete') };
}

/** How long a call waits for the provider to answer before it fails. */
export const CALL_TIMEOUT_MS = 10_000;

export interface ProviderConfig {
  name: string;
  url: string;
  apiKey: string | null;
  settings: Record<string, unknown> | null;
}

/**
 * Shared HTTP-client + config base for every provider. It owns connection
 * concerns (prefix URL, timeout, failed calls) — not a metadata or role
 * contract. Every call goes through `client`, and any way a call fails comes out as one
 * ProviderCallFailure, logged once with the provider, method and path: never the request's query,
 * headers or address, which carry the owner's key. The prefix is the stored URL as saved: the address the owner
 * entered (machine, port, any web-proxy path and the service's own URL base)
 * plus the type's API path. Role membership is declared by the role interfaces a subclass
 * `implements`, not by extending this class.
 */
export abstract class BaseProviderConnection {
  protected provider: ProviderConfig;
  protected log: Logger;
  protected client: ProviderCalls;

  constructor(provider: ProviderConfig, logger: Logger) {
    this.provider = provider;
    this.log = logger;

    const prefixUrl = `${this.provider.url.replace(/\/+$/, '')}/`;

    const http = ky.create({
      prefixUrl,
      timeout: CALL_TIMEOUT_MS,
      headers: {
        Accept: 'application/json',
      },
    });
    this.client = failingThrough(http, prefixUrl, (err, call) => {
      const failure = ProviderCallFailure.of(err, this.provider.name);
      this.log.error(failure.message, {
        provider: this.provider.name,
        ...call,
        status: failure.status,
      });
      return failure;
    });

    this.log.debug(`Initialized ${this.constructor.name} for ${this.provider.name}`, {
      prefixUrl,
    });
  }

  /**
   * Tests the connection with one cheap call through this client and its authentication, to an
   * endpoint that demands the key (a public one would pass with any key or none). Resolves when
   * the service accepts the address and key, rejects otherwise.
   */
  abstract testConnection(): Promise<void>;

  /**
   * Runs one delete, counting an answer of 404 as done: a run plans against the library copy, so
   * the item may already be gone from the service, which is what the delete was for.
   */
  protected async deleteAlreadyGoneIsDone(remove: () => Promise<unknown>): Promise<void> {
    try {
      await remove();
    } catch (err) {
      if (err instanceof ProviderCallFailure && err.status === 404) return;
      throw err;
    }
  }
}
