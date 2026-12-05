/**
 * The service address: the address a provider is saved and called at, built from the parts the
 * owner enters (scheme, machine, port, URL base) and the type's API path, and read back into parts.
 * Seen through the provider settings service, whose saved provider carries both.
 */
import { MetadataProviderType, metadataProviders } from '@server/database/schema';
import type { AppConfig } from '@server/kernel/config';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
import { ValidationError } from '@server/kernel/errors';
import { ProviderSettingsService } from '@server/modules/providers/providerSettingsService';
import { providerSettingsCollaborators } from '@tests/helpers/collaborators';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const testConfig: AppConfig = {
  NODE_ENV: 'test',
  PORT: 5057,
  COMMIT_TAG: 'test',
  LOG_LEVEL: 'error',
  LOG_DIR: './config/logs',
  DB_PATH: ':memory:',
  DB_LOGGING: false,
  TRUST_PROXY: false,
  BYPASS_AUTH: false,
  TMDB_API_KEY: '',
  SESSION_SECRET: 'test-secret',
};

describe('the service address of a provider', () => {
  let service: ProviderSettingsService;

  beforeEach(async () => {
    await initializeDatabase(testConfig);
    service = new ProviderSettingsService({ ...providerSettingsCollaborators(), db: getDb() });
  });

  afterEach(async () => {
    await _resetDatabase();
  });

  const radarrAt = async (address: {
    scheme: 'http' | 'https';
    machine: string;
    port?: number;
    urlBase?: string;
  }) => (await service.create({ type: MetadataProviderType.RADARR, name: 'Radarr', address })).url;

  it('saves Radarr on http at a machine and port with no URL base at that address and the API path', async () => {
    expect(await radarrAt({ scheme: 'http', machine: 'nas', port: 7878 })).toBe(
      'http://nas:7878/api/v3'
    );
  });

  it('saves an https address when https is chosen', async () => {
    expect(await radarrAt({ scheme: 'https', machine: 'nas', port: 7878 })).toBe(
      'https://nas:7878/api/v3'
    );
  });

  it.each(['radarr', '/radarr/', ' /radarr '])(
    'saves a URL base typed as %j as /radarr, before the API path',
    async (urlBase) => {
      expect(await radarrAt({ scheme: 'http', machine: 'nas', port: 7878, urlBase })).toBe(
        'http://nas:7878/radarr/api/v3'
      );
    }
  );

  it.each(['', '  ', '/'])('saves no URL base when it is typed as %j', async (urlBase) => {
    expect(await radarrAt({ scheme: 'http', machine: 'nas', port: 7878, urlBase })).toBe(
      'http://nas:7878/api/v3'
    );
  });

  it('saves an address with no port when the port is empty', async () => {
    expect(await radarrAt({ scheme: 'https', machine: 'media.example.com' })).toBe(
      'https://media.example.com/api/v3'
    );
  });

  it('removes the spaces around the machine', async () => {
    expect(await radarrAt({ scheme: 'http', machine: '  nas  ', port: 7878 })).toBe(
      'http://nas:7878/api/v3'
    );
  });

  it.each([
    ['an IPv4 address', '192.168.1.10', 'http://192.168.1.10:7878/api/v3'],
    ['a name with a domain', 'nas.local', 'http://nas.local:7878/api/v3'],
    ['an IPv6 address', 'fe80::1', 'http://[fe80::1]:7878/api/v3'],
    ['an IPv6 address already in brackets', '[fe80::1]', 'http://[fe80::1]:7878/api/v3'],
  ])('accepts %s as the machine', async (_what, machine, saved) => {
    expect(await radarrAt({ scheme: 'http', machine, port: 7878 })).toBe(saved);
  });

  describe('an address part that cannot be used', () => {
    const NO_MACHINE = 'Enter the machine the service runs on, like nas or 192.168.1.10.';
    const MACHINE_ONLY =
      "Enter only the machine's name or IP address, like nas or 192.168.1.10. Use the other fields for the rest.";
    const BAD_PORT = 'The port must be a number from 1 to 65535.';

    const refused = async (address: Parameters<typeof radarrAt>[0], message: string) => {
      await expect(radarrAt(address)).rejects.toThrow(new ValidationError(message));
      expect(await service.list()).toEqual([]);
    };

    it.each(['', '   '])('refuses an empty machine (%j), saving nothing', async (machine) => {
      await refused({ scheme: 'http', machine, port: 7878 }, NO_MACHINE);
    });

    it('refuses an address with no parts for a type whose machine the owner enters', async () => {
      await expect(
        service.create({ type: MetadataProviderType.RADARR, name: 'Radarr' })
      ).rejects.toThrow(new ValidationError(NO_MACHINE));
    });

    it.each([
      'http://nas',
      'nas:7878',
      'nas/radarr',
      'user:pw@nas',
      'nas?x=1',
      'nas#top',
      'my nas',
    ])('refuses the machine %j, which holds more than a name or IP address', async (machine) => {
      await refused({ scheme: 'http', machine, port: 7878 }, MACHINE_ONLY);
    });

    it.each(['192.168.1.300', 'nas|1', 'nas%zz', 'fe80::1%eth0'])(
      'refuses the machine %j, which no address can be made from',
      async (machine) => {
        await refused({ scheme: 'http', machine, port: 7878 }, MACHINE_ONLY);
      }
    );

    it.each([0, 65536, -1, 1.5, Number.NaN])('refuses the port %j', async (port) => {
      await refused({ scheme: 'http', machine: 'nas', port }, BAD_PORT);
    });

    it('refuses a changed address that cannot be used, keeping the saved one', async () => {
      const saved = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        address: { scheme: 'http', machine: 'nas', port: 7878 },
      });
      await expect(
        service.update(saved.id, { address: { scheme: 'http', machine: 'nas:1', port: 7878 } })
      ).rejects.toThrow(new ValidationError(MACHINE_ONLY));
      expect((await service.findById(saved.id)).url).toBe('http://nas:7878/api/v3');
    });
  });

  it.each([
    [MetadataProviderType.TMDB, 'https://api.themoviedb.org/3'],
    [MetadataProviderType.OMDB, 'http://www.omdbapi.com'],
    [MetadataProviderType.TVMAZE, 'https://api.tvmaze.com'],
  ])('saves a %s provider at its fixed address with no parts entered', async (type, fixed) => {
    const saved = await service.create({ type, name: 'Hosted' });
    expect(saved.url).toBe(fixed);
  });

  describe('a saved provider read back as parts', () => {
    const savedAt = async (type: MetadataProviderType, url: string) => {
      await getDb().insert(metadataProviders).values({ type, name: 'Saved', url });
      return (await service.list())[0];
    };

    it.each([
      ['http://nas:7878/api/v3', { scheme: 'http', machine: 'nas', port: 7878 }],
      [
        'https://media.example.com/radarr/api/v3',
        { scheme: 'https', machine: 'media.example.com', urlBase: '/radarr' },
      ],
      ['http://[fe80::1]:7878/api/v3', { scheme: 'http', machine: 'fe80::1', port: 7878 }],
      ['https://nas:443/api/v3', { scheme: 'https', machine: 'nas', port: 443 }],
    ])('reads %s as its scheme, machine, port and URL base', async (url, parts) => {
      expect((await savedAt(MetadataProviderType.RADARR, url)).address).toEqual(parts);
    });

    it('reads a saved address the same way whatever the type’s API path is', async () => {
      const plex = await savedAt(MetadataProviderType.PLEX, 'http://nas:32400');
      expect(plex.address).toEqual({ scheme: 'http', machine: 'nas', port: 32400 });
    });

    it('returns a hosted provider with no parts, which it has none of', async () => {
      const tmdb = await savedAt(MetadataProviderType.TMDB, 'https://api.themoviedb.org/3');
      expect(tmdb.address).toBeNull();
    });

    it('returns a saved address that cannot be read back as parts with none, keeping its text', async () => {
      const odd = await savedAt(MetadataProviderType.RADARR, 'ftp://nas:7878/api/v3');
      expect(odd.address).toBeNull();
      expect(odd.url).toBe('ftp://nas:7878/api/v3');
    });

    it.each([
      'http://nas:7878',
      'http://nas:7878/api/v3/',
      'http://nas:07878/api/v3',
      'http://nas:0/api/v3',
      'http://nas:99999/api/v3',
    ])('returns %s, which the parts could not have built, with none', async (url) => {
      expect((await savedAt(MetadataProviderType.RADARR, url)).address).toBeNull();
    });

    it('returns the parts of an address just saved', async () => {
      const saved = await service.create({
        type: MetadataProviderType.RADARR,
        name: 'Radarr',
        address: { scheme: 'https', machine: ' nas ', port: 7878, urlBase: 'radarr/' },
      });
      expect(saved.address).toEqual({
        scheme: 'https',
        machine: 'nas',
        port: 7878,
        urlBase: '/radarr',
      });
    });
  });

  it('leaves the saved address as it was when only the name is edited', async () => {
    const saved = await service.create({
      type: MetadataProviderType.RADARR,
      name: 'Radarr',
      address: { scheme: 'https', machine: 'media.example.com', urlBase: '/radarr' },
    });
    const renamed = await service.update(saved.id, { name: 'Radarr 4K' });
    expect(renamed.url).toBe('https://media.example.com/radarr/api/v3');
    expect(renamed.address).toEqual(saved.address);
  });
});
