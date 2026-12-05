import { type MetadataProvider, MetadataProviderType } from '@server/database/schema';
import { getChildLogger } from '@server/kernel/logger';
import { CALL_TIMEOUT_MS } from '@server/modules/providers/connections/baseProviderConnection';
import { RadarrProvider } from '@server/modules/providers/connections/radarrProvider';
import { server } from '@tests/mocks/server';
import { http, HttpResponse, delay } from 'msw';
import { afterEach, describe, expect, it, vi } from 'vitest';
import winston from 'winston';
import Transport from 'winston-transport';

const mockLogger = getChildLogger('TestBaseProviderConnection');

/** A logger that records each line as the production JSON log file would write it. */
function recordingLogger() {
  const lines: string[] = [];
  const transport = new (class extends Transport {
    log(info: Record<symbol, string>, next: () => void) {
      lines.push(info[Symbol.for('message')]);
      next();
    }
  })();
  const logger = winston.createLogger({
    format: winston.format.combine(
      winston.format.errors({ stack: true }),
      winston.format.splat(),
      winston.format.json()
    ),
    transports: [transport],
  });
  return { logger, lines };
}

/** Lets a call run past the connection's timeout without waiting for it. */
async function pastTheTimeout<T>(call: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const result = call();
    result.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(CALL_TIMEOUT_MS);
    return await result;
  } finally {
    vi.useRealTimers();
  }
}

const savedBehindProxy: MetadataProvider = {
  id: 1,
  type: MetadataProviderType.RADARR,
  name: 'Test Radarr',
  url: 'http://h:7878/radarr/api/v3',
  apiKey: 'my-secret-key',
  settings: { urlBase: '/radarr' },
  isActive: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('BaseProviderConnection', () => {
  afterEach(() => server.resetHandlers());

  it('reaches exactly the stored address: what the owner entered plus the API path', async () => {
    const reached: string[] = [];
    server.use(
      http.get('http://h:7878/*', ({ request }) => {
        reached.push(new URL(request.url).pathname);
        return HttpResponse.json([]);
      })
    );

    await new RadarrProvider(savedBehindProxy, mockLogger).getMovies();

    expect(reached).toEqual(['/radarr/api/v3/movie']);
  });

  describe('a failed call', () => {
    function answering(status: number) {
      server.use(http.get('http://h:7878/*', () => new HttpResponse(null, { status })));
    }

    it('fails as "<provider> refused this API key" when the provider refuses the key', async () => {
      answering(401);
      await expect(new RadarrProvider(savedBehindProxy, mockLogger).getMovies()).rejects.toThrow(
        /^Test Radarr refused this API key$/
      );
    });

    it('fails as "<provider> answered with an error (<status>)" for any other error reply', async () => {
      answering(400);
      await expect(new RadarrProvider(savedBehindProxy, mockLogger).getMovies()).rejects.toThrow(
        /^Test Radarr answered with an error \(400\)$/
      );
    });

    it('fails as "<provider> took too long to answer" when no answer comes in time', async () => {
      server.use(http.get('http://h:7878/*', () => delay('infinite')));
      await expect(
        pastTheTimeout(() => new RadarrProvider(savedBehindProxy, mockLogger).getMovies())
      ).rejects.toThrow(/^Test Radarr took too long to answer$/);
    });

    it('fails as "Couldn\'t reach <provider> at this address" when nothing answers', async () => {
      server.use(http.get('http://h:7878/*', () => HttpResponse.error()));
      await expect(new RadarrProvider(savedBehindProxy, mockLogger).getMovies()).rejects.toThrow(
        /^Couldn't reach Test Radarr at this address$/
      );
    });

    it('fails as "<provider> answered with something that isn\'t its API" when its answer can\'t be read', async () => {
      server.use(
        http.get('http://h:7878/*', () => HttpResponse.html('<!DOCTYPE html><p>Sign in</p>'))
      );
      await expect(new RadarrProvider(savedBehindProxy, mockLogger).getMovies()).rejects.toThrow(
        /^Test Radarr answered with something that isn't its API$/
      );
    });

    it.each([
      {
        answer: 'an error reply',
        respond: () => new HttpResponse(null, { status: 401 }),
        logged: { message: 'Test Radarr refused this API key', status: 401 },
      },
      {
        answer: 'no answer',
        respond: () => HttpResponse.error(),
        logged: { message: "Couldn't reach Test Radarr at this address" },
      },
    ])(
      'is logged once by the connection after $answer: provider, method, path without its query and what happened',
      async ({ respond, logged }) => {
        server.use(http.get('http://h:7878/*', respond));
        const { logger, lines } = recordingLogger();
        await new RadarrProvider(savedBehindProxy, logger).getMovies().catch(() => undefined);
        expect(lines.map((line) => JSON.parse(line))).toEqual([
          {
            level: 'error',
            provider: 'Test Radarr',
            method: 'GET',
            path: '/radarr/api/v3/movie',
            ...logged,
          },
        ]);
      }
    );

    it('is logged once by the connection after a timeout', async () => {
      server.use(http.get('http://h:7878/*', () => delay('infinite')));
      const { logger, lines } = recordingLogger();
      const connection = new RadarrProvider(savedBehindProxy, logger);
      await pastTheTimeout(() => connection.getMovies()).catch(() => undefined);
      expect(lines.map((line) => JSON.parse(line))).toEqual([
        {
          level: 'error',
          provider: 'Test Radarr',
          method: 'GET',
          path: '/radarr/api/v3/movie',
          message: 'Test Radarr took too long to answer',
        },
      ]);
    });

    it.each([
      { status: 401, reached: 1 },
      { status: 503, reached: 3 },
    ])(
      'is retried as the HTTP library retries it: a GET answered $status reaches the provider $reached time(s)',
      async ({ status, reached }) => {
        let calls = 0;
        server.use(
          http.get('http://h:7878/*', () => {
            calls++;
            return new HttpResponse(null, { status });
          })
        );
        await new RadarrProvider(savedBehindProxy, mockLogger).getMovies().catch(() => undefined);
        expect(calls).toBe(reached);
      }
    );

    describe('logged whole by whoever caught it', () => {
      async function loggedWhole(call: (connection: RadarrProvider) => Promise<unknown>) {
        const { logger, lines } = recordingLogger();
        const err = await call(new RadarrProvider(savedBehindProxy, mockLogger)).catch((e) => e);
        logger.error('Automation execution failed', { err });
        return lines.join('\n');
      }

      it('holds no key after an error reply', async () => {
        answering(401);
        expect(await loggedWhole((c) => c.getMovies())).not.toContain('my-secret-key');
      });

      it('holds no key after a timeout', async () => {
        server.use(http.get('http://h:7878/*', () => delay('infinite')));
        expect(await loggedWhole((c) => pastTheTimeout(() => c.getMovies()))).not.toContain(
          'my-secret-key'
        );
      });
    });
  });
});
