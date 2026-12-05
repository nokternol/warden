import type { MetadataProviderType } from '@server/database/schema';
import { ValidationError } from '@server/kernel/errors';
import { PROVIDER_CATALOGUE } from './providerCatalogue';

/**
 * The address a provider is saved, tested and called at, from the host the owner typed: the text
 * without the spaces around it or trailing slashes, then the type's API path. Refuses a host that
 * is not a web address (http or https, with a host) or that holds a username and password, with a
 * message that says what to fix. The text that is checked is the text returned, so what is saved,
 * tested and called is what was checked.
 */
export function addressOf(type: MetadataProviderType, host: string): string {
  const typed = host.trim().replace(/\/+$/, '');
  if (!isWebAddress(typed)) {
    throw new ValidationError(
      "This address can't be used. Check it is a full web address, like http://host:port."
    );
  }
  const { username, password } = new URL(typed);
  if (username !== '' || password !== '') {
    throw new ValidationError(
      'This address contains a username and password. Remove them from the address.'
    );
  }
  return `${typed}${PROVIDER_CATALOGUE[type].apiPath}`;
}

/** http or https, then `//` and a host that parses. */
function isWebAddress(text: string): boolean {
  if (!/^https?:\/\/[^/?#]/i.test(text)) return false;
  try {
    return new URL(text).hostname !== '';
  } catch {
    return false;
  }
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
