/**
 * The service address: the address a provider is saved and called at, built from the parts the
 * owner enters (scheme, machine, port, URL base) and the type's API path.
 * Seen through the provider settings service.
 */
import { MetadataProviderType } from '@server/database/schema';
import type { AppConfig } from '@server/kernel/config';
import { _resetDatabase, getDb, initializeDatabase } from '@server/kernel/db';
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

  it.each([
    [MetadataProviderType.TMDB, 'https://api.themoviedb.org/3'],
    [MetadataProviderType.OMDB, 'http://www.omdbapi.com'],
    [MetadataProviderType.TVMAZE, 'https://api.tvmaze.com'],
  ])('saves a %s provider at its fixed address with no parts entered', async (type, fixed) => {
    const saved = await service.create({ type, name: 'Hosted' });
    expect(saved.url).toBe(fixed);
  });
});
