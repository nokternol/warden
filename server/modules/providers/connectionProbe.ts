import type { ProviderAddress } from '@contract/providers';
import type { MetadataProvider, MetadataProviderType } from '@server/database/schema';
import { getChildLogger } from '@server/kernel/logger';
import { PROVIDER_CATALOGUE } from './providerCatalogue';
import type { IProviderFactory } from './providerFactory';
import { addressOf, checkKey } from './providerInput';

const log = getChildLogger('ConnectionProbe');

/**
 * Tests the address and key the owner entered, through the connection runs use: the factory builds
 * it at the host plus the type's API path, and the connection's own `testConnection` makes the call
 * with its own authentication and timeout. Testing a saved provider builds the connection from the
 * saved provider's type, name and settings, with its stored key unless a key was typed. Refuses an
 * address or key a call could not use (`providerInput`) before building anything. Resolves
 * when the provider accepts them, rejects otherwise with the connection's own failure, which says
 * what happened in the owner's words.
 */
export async function probeConnection(
  factory: IProviderFactory,
  request: { type: MetadataProviderType; address?: ProviderAddress; apiKey?: string },
  saved?: MetadataProvider
): Promise<void> {
  const type = saved?.type ?? request.type;
  const { label, apiKeyRequired } = PROVIDER_CATALOGUE[type];
  const url = addressOf(type, request.address);
  const apiKey = request.apiKey ?? (saved === undefined ? '' : (storedKeyFor(saved, url) ?? ''));
  if (apiKeyRequired && apiKey === '') {
    throw new Error('Enter the API key to test this connection');
  }
  const name = saved?.name ?? label;
  checkKey(name, apiKey);
  const connection = factory.create(
    {
      type,
      name,
      url,
      apiKey,
      settings: saved?.settings ?? null,
    },
    log
  );
  await connection.testConnection();
}

/**
 * A stored key, for probing the address it was saved with. The client never holds this key, so
 * sending it to another host would hand it to whoever runs that host: a changed address needs the
 * key entered again.
 */
function storedKeyFor(stored: { url: string; apiKey: string | null }, url: string): string | null {
  if (new URL(url).origin !== new URL(stored.url).origin) {
    throw new Error('Enter the API key to test a different address');
  }
  return stored.apiKey;
}
