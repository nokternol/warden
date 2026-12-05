import type { ProviderAddress } from '@contract/providers';

/**
 * The address parts for a service reached at `host`, written as `scheme://machine[:port][/path]`:
 * how a test states where the service it stands up runs, entered the way an owner would, as parts.
 */
export function partsFromHost(host: string): ProviderAddress {
  const { protocol, hostname, port, pathname } = new URL(host);
  return {
    scheme: protocol === 'https:' ? 'https' : 'http',
    machine: hostname.replace(/^\[|\]$/g, ''),
    ...(port === '' ? {} : { port: Number(port) }),
    ...(pathname === '/' ? {} : { urlBase: pathname.replace(/\/$/, '') }),
  };
}

/**
 * The connection details for a provider that a test stands up at `host`, spread into the provider
 * the test creates, updates or probes.
 */
export function serviceAt(host: string): { address: ProviderAddress } {
  return { address: partsFromHost(host) };
}
