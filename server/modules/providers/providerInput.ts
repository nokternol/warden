import type { ProviderAddress } from '@contract/providers';
import type { MetadataProviderType } from '@server/database/schema';
import { ValidationError } from '@server/kernel/errors';
import { PROVIDER_CATALOGUE } from './providerCatalogue';

/**
 * The address a provider is saved, tested and called at, from the parts the owner entered: the
 * scheme, the machine, the port if any and the URL base if any, then the type's API path. A hosted
 * type has no parts to enter and is at the one address every instance uses.
 */
export function addressOf(type: MetadataProviderType, parts: ProviderAddress | undefined): string {
  const { defaultUrl, apiPath } = PROVIDER_CATALOGUE[type];
  if (defaultUrl !== undefined) return defaultUrl;
  const { scheme, machine, port, urlBase } = parts ?? { scheme: 'http', machine: '' };
  const portPart = port === undefined ? '' : `:${port}`;
  return `${scheme}://${machine}${portPart}${urlBase ?? ''}${apiPath}`;
}

/**
 * Refuses an API key a request header can't carry (a pasted curly quote or line break), whichever
 * way the service takes its key: the key is checked as the HTTP library would build it into a
 * header. `service` is the name the owner sees the provider by.
 */
export function checkKey(service: string, key: string): void {
  try {
    new Headers({ 'X-Api-Key': key });
  } catch {
    throw new ValidationError(
      `${service}'s API key has characters that can't be sent. Copy it again.`
    );
  }
}
