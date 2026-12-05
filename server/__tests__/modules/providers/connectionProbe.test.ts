import { Writable } from 'node:stream';
import { MetadataProviderType } from '@server/database/schema';
import logger from '@server/kernel/logger';
import { probeConnection } from '@server/modules/providers/connectionProbe';
import { ProviderFactory } from '@server/modules/providers/providerFactory';
import { serviceAt } from '@tests/helpers/providerAddress';
import { server } from '@tests/mocks/server';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import winston from 'winston';

const factory = new ProviderFactory();

/**
 * The connection probe: a test of the address and key the owner entered, made through the
 * connection runs use. The API refuses to probe a type that is not offered, so the deferred
 * TVMAZE case is covered here, at the probe itself, ready for when the type is offered.
 */
describe('probeConnection', () => {
  afterEach(() => server.resetHandlers());

  it('tests at the address runs use: the host as entered, then the type’s API path', async () => {
    const seen: Array<string | null> = [];
    server.use(
      http.get('http://h:7878/radarr/api/v3/system/status', ({ request }) => {
        seen.push(new URL(request.url).searchParams.get('apikey'));
        return HttpResponse.json({ version: '5' });
      }),
      http.get('http://h:32400/library/sections', ({ request }) => {
        seen.push(request.headers.get('X-Plex-Token'));
        return HttpResponse.json({ MediaContainer: {} });
      })
    );

    await probeConnection(factory, {
      type: MetadataProviderType.RADARR,
      ...serviceAt('http://h:7878/radarr'),
      apiKey: 'k',
    });
    await probeConnection(factory, {
      type: MetadataProviderType.PLEX,
      ...serviceAt('http://h:32400'),
      apiKey: 'tok',
    });

    expect(seen).toEqual(['k', 'tok']);
  });

  it('tests at the address with the spaces and trailing slashes around it removed', async () => {
    const seen: string[] = [];
    server.use(
      http.get('http://h:32400/library/sections', ({ request }) => {
        seen.push(request.url);
        return HttpResponse.json({ MediaContainer: {} });
      })
    );

    await probeConnection(factory, {
      type: MetadataProviderType.PLEX,
      url: '  http://h:32400/ ',
      apiKey: 'tok',
    });

    expect(seen).toEqual(['http://h:32400/library/sections']);
  });

  it('resolves for TVMAZE without making any outbound HTTP call', async () => {
    const requests: string[] = [];
    const listener = ({ request }: { request: Request }) => requests.push(request.url);
    server.events.on('request:start', listener);

    await expect(
      probeConnection(factory, { type: MetadataProviderType.TVMAZE, url: 'https://api.tvmaze.com' })
    ).resolves.toBeUndefined();

    server.events.removeListener('request:start', listener);
    expect(requests).toEqual([]);
  });

  describe('a key is proved, not assumed', () => {
    it('fails without a required key, contacting nothing', async () => {
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.PLEX,
          ...serviceAt('http://plex.local:32400'),
        })
      ).rejects.toThrow(/Enter the API key/);
    });

    it('says, by the type’s label, that the key was refused when the address answered', async () => {
      server.use(
        http.get(
          'http://plex.local:32400/library/sections',
          () => new HttpResponse(null, { status: 401 })
        )
      );
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.PLEX,
          ...serviceAt('http://plex.local:32400'),
          apiKey: 'bad',
        })
      ).rejects.toThrow('Plex refused this API key');
    });

    it('says the address could not be reached when nothing answered', async () => {
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.PLEX,
          ...serviceAt('http://127.0.0.1:2'),
          apiKey: 'tok',
        })
      ).rejects.toThrow("Couldn't reach Plex at this address");
    });

    it('says the service answered with an error otherwise', async () => {
      server.use(
        http.get('http://seerr.local/api/v1/auth/me', () => new HttpResponse(null, { status: 500 }))
      );
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.SEERR,
          ...serviceAt('http://seerr.local'),
          apiKey: 'k',
        })
      ).rejects.toThrow('Seerr answered with an error (500)');
    });
  });

  describe('an address or key the connection could not use is refused, contacting nothing', () => {
    const CURLY = 'ab’cd';
    let reached: string[];
    const listener = ({ request }: { request: Request }) => reached.push(request.url);
    beforeEach(() => {
      reached = [];
      server.events.on('request:start', listener);
    });
    afterEach(() => server.events.removeListener('request:start', listener));

    const savedPlex = {
      id: 1,
      type: MetadataProviderType.PLEX,
      name: 'Living room Plex',
      url: 'http://plex.local:32400',
      apiKey: CURLY,
      settings: null,
      isActive: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it("refuses a typed key a header can't carry, naming the service by its type", async () => {
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.PLEX,
          ...serviceAt('http://plex.local:32400'),
          apiKey: CURLY,
        })
      ).rejects.toThrow("Plex's API key has characters that can't be sent. Copy it again.");
      expect(reached).toEqual([]);
    });

    it("refuses a saved provider's stored key a header can't carry, naming it by its saved name", async () => {
      await expect(
        probeConnection(
          factory,
          { type: MetadataProviderType.PLEX, url: 'http://plex.local:32400' },
          savedPlex
        )
      ).rejects.toThrow(
        "Living room Plex's API key has characters that can't be sent. Copy it again."
      );
      expect(reached).toEqual([]);
    });

    it('refuses an address that cannot be parsed', async () => {
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.RADARR,
          url: 'http://h:78a78',
          apiKey: 'k',
        })
      ).rejects.toThrow(
        "This address can't be used. Check it is a full web address, like http://host:port."
      );
      expect(reached).toEqual([]);
    });

    it.each(['localhost:7878', 'htp://h:7878', 'ftp://h:7878', 'http://', 'http:/h:7878'])(
      'refuses %s, which is not a full web address',
      async (url) => {
        await expect(
          probeConnection(factory, { type: MetadataProviderType.RADARR, url, apiKey: 'k' })
        ).rejects.toThrow(
          "This address can't be used. Check it is a full web address, like http://host:port."
        );
        expect(reached).toEqual([]);
      }
    );

    it('refuses an address holding a username and password', async () => {
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.RADARR,
          url: 'http://owner:p4ss@h:7878',
          apiKey: 'k',
        })
      ).rejects.toThrow(
        'This address contains a username and password. Remove them from the address.'
      );
      expect(reached).toEqual([]);
    });

    it('accepts a key with accented letters', async () => {
      server.use(
        http.get('http://plex.local:32400/library/sections', () =>
          HttpResponse.json({ MediaContainer: {} })
        )
      );
      await expect(
        probeConnection(factory, {
          type: MetadataProviderType.PLEX,
          ...serviceAt('http://plex.local:32400'),
          apiKey: 'café',
        })
      ).resolves.toBeUndefined();
    });
  });

  it('logs a failed test without the key', async () => {
    const written: string[] = [];
    const capture = new winston.transports.Stream({
      stream: new Writable({
        write(chunk, _encoding, done) {
          written.push(String(chunk));
          done();
        },
      }),
    });
    logger.add(capture);
    server.use(
      http.get(
        'http://radarr.local:7878/api/v3/system/status',
        () => new HttpResponse(null, { status: 401 })
      )
    );

    await expect(
      probeConnection(factory, {
        type: MetadataProviderType.RADARR,
        ...serviceAt('http://radarr.local:7878'),
        apiKey: 'secret-key',
      })
    ).rejects.toThrow('Radarr refused this API key');

    logger.remove(capture);
    expect(written.filter((entry) => entry.includes('Radarr refused this API key'))).toHaveLength(
      1
    );
    expect(written.filter((entry) => entry.includes('secret-key'))).toEqual([]);
  });
});
