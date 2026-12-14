import { type MetadataProvider, MetadataProviderType } from '@server/database/schema';
import { getChildLogger } from '@server/kernel/logger';
import { PlexProvider } from '@server/modules/providers/connections/plexProvider';
import {
  CALL_TIMEOUT_MS,
  ProviderClient,
} from '@server/modules/providers/connections/providerClient';
import { RadarrProvider } from '@server/modules/providers/connections/radarrProvider';
import { metadataProvider } from '@tests/factories/serverOnly';
import { server } from '@tests/mocks/server';
import { delay, HttpResponse, http } from 'msw';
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
async function pastTheTimeout<T>(call: () => Promise<T>, forMs = CALL_TIMEOUT_MS): Promise<T> {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const result = call();
    result.catch(() => undefined);
    await vi.advanceTimersByTimeAsync(forMs);
    return await result;
  } finally {
    vi.useRealTimers();
  }
}

/**
 * A local port nothing listens on, and nothing in a test run can take: below 1024 only root may
 * listen, the system never hands it out as a free port, and fetch doesn't refuse to call it.
 */
const PORT_NOTHING_LISTENS_ON = 2;

const savedBehindProxy: MetadataProvider = metadataProvider({
  type: MetadataProviderType.RADARR,
  name: 'Test Radarr',
  url: 'http://h:7878/radarr/api/v3',
  apiKey: 'my-secret-key',
  settings: { urlBase: '/radarr' },
});

const nothingListens: MetadataProvider = {
  ...savedBehindProxy,
  url: `http://127.0.0.1:${PORT_NOTHING_LISTENS_ON}/radarr/api/v3`,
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
      await expect(new RadarrProvider(nothingListens, mockLogger).getMovies()).rejects.toThrow(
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

    it('fails as "<provider> took too long to answer" when its answer starts and then stalls', async () => {
      server.use(
        http.get(
          'http://h:7878/*',
          () =>
            new HttpResponse(
              new ReadableStream({
                start(stream) {
                  stream.enqueue(new TextEncoder().encode('[{"id":'));
                },
              }),
              { headers: { 'Content-Type': 'application/json' } }
            )
        )
      );
      await expect(
        pastTheTimeout(() => new RadarrProvider(savedBehindProxy, mockLogger).getMovies())
      ).rejects.toThrow(/^Test Radarr took too long to answer$/);
    });

    describe('when its answer arrives in pieces', () => {
      /** An array answer, one element per piece, each piece `gapMs` after the last. */
      function answeringEvery(gapMs: number, pieces: number) {
        server.use(
          http.get(
            'http://h:7878/*',
            () =>
              new HttpResponse(
                new ReadableStream({
                  start(stream) {
                    const encode = (text: string) => new TextEncoder().encode(text);
                    stream.enqueue(encode('[0'));
                    for (let i = 1; i < pieces; i++) {
                      setTimeout(() => stream.enqueue(encode(`,${i}`)), i * gapMs);
                    }
                    setTimeout(() => {
                      stream.enqueue(encode(']'));
                      stream.close();
                    }, pieces * gapMs);
                  },
                }),
                { headers: { 'Content-Type': 'application/json' } }
              )
          )
        );
      }

      async function readThrough(gapMs: number, pieces: number) {
        answeringEvery(gapMs, pieces);
        const failures: unknown[] = [];
        const client = new ProviderClient('http://h:7878/radarr/api/v3', 'Test Radarr', (f) =>
          failures.push(f)
        );
        const answer = await pastTheTimeout(
          () => client.get('movie').json<number[]>(),
          pieces * gapMs + 1
        );
        return { answer, failures };
      }

      it('is read in full when it keeps arriving for longer than the time limit', async () => {
        const { answer, failures } = await readThrough(1_000, 15);
        expect(answer).toHaveLength(15);
        expect(failures).toEqual([]);
      });

      it('is read in full when each gap between pieces is just under the time limit', async () => {
        const { answer, failures } = await readThrough(CALL_TIMEOUT_MS - 1, 4);
        expect(answer).toHaveLength(4);
        expect(failures).toEqual([]);
      });
    });

    it('is logged once as no answer in time when its answer starts and then stalls', async () => {
      server.use(
        http.get(
          'http://h:7878/*',
          () =>
            new HttpResponse(
              new ReadableStream({
                start(stream) {
                  stream.enqueue(new TextEncoder().encode('[{"id":'));
                },
              }),
              { headers: { 'Content-Type': 'application/json' } }
            )
        )
      );
      const { logger, lines } = recordingLogger();
      await pastTheTimeout(() => new RadarrProvider(savedBehindProxy, logger).getMovies()).catch(
        () => undefined
      );
      expect(lines.map((line) => JSON.parse(line))).toEqual([
        expect.objectContaining({
          level: 'error',
          provider: 'Test Radarr',
          message: 'Test Radarr took too long to answer',
          kind: 'noAnswerInTime',
        }),
      ]);
    });

    describe('when its answer breaks off partway', () => {
      function answeringThenDropping() {
        server.use(
          http.get(
            'http://h:7878/*',
            () =>
              new HttpResponse(
                new ReadableStream({
                  start(stream) {
                    stream.enqueue(new TextEncoder().encode('[{"id":'));
                    stream.error(
                      Object.assign(new TypeError('terminated'), {
                        cause: { code: 'UND_ERR_SOCKET' },
                      })
                    );
                  },
                }),
                { headers: { 'Content-Type': 'application/json' } }
              )
          )
        );
      }

      it('fails as "<provider> stopped answering partway through. Try again."', async () => {
        answeringThenDropping();
        await expect(new RadarrProvider(savedBehindProxy, mockLogger).getMovies()).rejects.toThrow(
          /^Test Radarr stopped answering partway through\. Try again\.$/
        );
      });

      it('is logged once by the connection as an answer cut off, with the cause', async () => {
        answeringThenDropping();
        const { logger, lines } = recordingLogger();
        await new RadarrProvider(savedBehindProxy, logger).getMovies().catch(() => undefined);
        expect(lines.map((line) => JSON.parse(line))).toEqual([
          {
            level: 'error',
            provider: 'Test Radarr',
            method: 'GET',
            path: '/radarr/api/v3/movie',
            message: 'Test Radarr stopped answering partway through. Try again.',
            kind: 'answerCutOff',
            cause: 'UND_ERR_SOCKET',
          },
        ]);
      });
    });

    describe('when something unexpected happens', () => {
      const UNEXPECTED = /^Something unexpected went wrong calling Test Radarr\.$/;
      const loggedUnexpected = (errorName: string, extra = {}) => [
        {
          level: 'error',
          provider: 'Test Radarr',
          method: 'GET',
          path: '/radarr/api/v3/movie',
          message: 'Something unexpected went wrong calling Test Radarr.',
          kind: 'unexpected',
          errorName,
          ...extra,
        },
      ];

      it('fails as "Something unexpected went wrong calling <provider>." when a request Warden built cannot be made', async () => {
        const client = new ProviderClient('http://h:7878/', 'Test Radarr', () => undefined);
        await expect(client.get('/movie')).rejects.toThrow(UNEXPECTED);
      });

      it('is logged once as unexpected, holding nothing from the request', async () => {
        const { logger, lines } = recordingLogger();
        const connection = new PlexProvider(
          { name: 'Test Plex', url: 'http://h:32400', apiKey: 'ab’cd-secret', settings: {} },
          logger
        );
        await connection.testConnection().catch(() => undefined);
        const logged = lines.join('\n');
        expect(logged).toContain('"kind":"unexpected"');
        expect(logged).not.toContain('ab’cd');
        expect(logged).not.toContain('secret');
        expect(logged).not.toContain('h:32400');
      });

      it("is logged with the error's class name", async () => {
        const { logger, lines } = recordingLogger();
        const client = new ProviderClient('http://h:7878/radarr/api/v3/', 'Test Radarr', (f, c) =>
          logger.error(f.message, { provider: 'Test Radarr', ...c, ...f.details() })
        );
        await Promise.resolve(client.get('movie', { json: { id: 1n } })).catch(() => undefined);
        expect(lines.map((line) => JSON.parse(line))).toEqual([
          expect.objectContaining({ kind: 'unexpected', errorName: 'TypeError' }),
        ]);
      });

      it('fails as unexpected, not unreachable, when sending fails with no network code', async () => {
        server.use(http.get('http://h:7878/*', () => HttpResponse.error()));
        await expect(new RadarrProvider(savedBehindProxy, mockLogger).getMovies()).rejects.toThrow(
          UNEXPECTED
        );
      });

      it('fails as unexpected when reading its answer fails for a reason that is not the network or its content', async () => {
        server.use(
          http.get(
            'http://h:7878/*',
            () =>
              new HttpResponse(
                new ReadableStream({
                  start(stream) {
                    stream.error(new Error('boom'));
                  },
                }),
                { headers: { 'Content-Type': 'application/json' } }
              )
          )
        );
        const { logger, lines } = recordingLogger();
        await new RadarrProvider(savedBehindProxy, logger).getMovies().catch(() => undefined);
        expect(lines.map((line) => JSON.parse(line))).toEqual(loggedUnexpected('Error'));
      });
    });

    it.each([
      {
        answer: 'an error reply',
        respond: () => new HttpResponse(null, { status: 401 }),
        logged: { message: 'Test Radarr refused this API key', kind: 'keyRefused', status: 401 },
      },
      {
        answer: 'any other error reply',
        respond: () => new HttpResponse(null, { status: 400 }),
        logged: {
          message: 'Test Radarr answered with an error (400)',
          kind: 'errorAnswer',
          status: 400,
        },
      },
      {
        answer: 'an answer that is not JSON',
        respond: () => HttpResponse.html('<!DOCTYPE html><p>Sign in</p>'),
        logged: {
          message: "Test Radarr answered with something that isn't its API",
          kind: 'unreadableAnswer',
          contentType: 'text/html',
        },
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

    it('is logged once by the connection when nothing listens at the address, with the cause', async () => {
      const { logger, lines } = recordingLogger();
      const connection = new RadarrProvider(
        { ...savedBehindProxy, url: `http://127.0.0.1:${PORT_NOTHING_LISTENS_ON}/radarr/api/v3` },
        logger
      );
      await connection.getMovies().catch(() => undefined);
      expect(lines.map((line) => JSON.parse(line))).toEqual([
        {
          level: 'error',
          provider: 'Test Radarr',
          method: 'GET',
          path: '/radarr/api/v3/movie',
          message: "Couldn't reach Test Radarr at this address",
          kind: 'unreachable',
          cause: 'ECONNREFUSED',
        },
      ]);
    });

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
          kind: 'noAnswerInTime',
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

describe('ProviderClient', () => {
  afterEach(() => server.resetHandlers());

  it('reads the same answer each time a call is read', async () => {
    server.use(http.get('http://h:7878/*', () => HttpResponse.json([{ id: 1 }])));
    const failures: unknown[] = [];
    const call = new ProviderClient('http://h:7878/api/', 'Test Radarr', (failure) =>
      failures.push(failure)
    ).get('tag');

    expect([await call.json(), await call.json(), failures]).toEqual([
      [{ id: 1 }],
      [{ id: 1 }],
      [],
    ]);
  });
});
