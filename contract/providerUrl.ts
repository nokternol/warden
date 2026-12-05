import type { ProviderAddress } from './providers';

/**
 * A provider's stored URL is the host the owner typed with the type's API path appended, which the
 * server does when it saves or tests the address (`addressOf` in `providerInput`). This is the
 * inverse, for showing the host again when the owner edits a saved provider.
 */

/** The host the user entered, recovered from a stored URL by removing `apiPath`. */
export function hostOf(url: string, apiPath: string): string {
  if (apiPath && url.endsWith(apiPath)) return url.slice(0, -apiPath.length);
  return url;
}

/**
 * The address parts for a host typed as one text, `scheme://machine[:port][/path]`, which the
 * forms still hold until they enter the parts separately. Text that is not such a host goes whole
 * into `machine`, which the server refuses with a message that says what to fix.
 */
export function addressOfHost(host: string): ProviderAddress {
  try {
    const { protocol, hostname, port, pathname } = new URL(host.trim());
    if (protocol !== 'http:' && protocol !== 'https:') throw new Error('not a web address');
    return {
      scheme: protocol === 'https:' ? 'https' : 'http',
      machine: hostname,
      ...(port === '' ? {} : { port: Number(port) }),
      ...(pathname === '/' ? {} : { urlBase: pathname }),
    };
  } catch {
    return { scheme: 'http', machine: host };
  }
}
