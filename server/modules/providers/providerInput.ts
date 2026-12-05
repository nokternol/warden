import { isIPv6 } from 'node:net';
import type { ProviderAddress } from '@contract/providers';
import type { MetadataProviderType } from '@server/database/schema';
import { ValidationError } from '@server/kernel/errors';
import { PROVIDER_CATALOGUE } from './providerCatalogue';

const NO_MACHINE = 'Enter the machine the service runs on, like nas or 192.168.1.10.';
const MACHINE_ONLY =
  "Enter only the machine's name or IP address, like nas or 192.168.1.10. Use the other fields for the rest.";
const BAD_PORT = 'The port must be a number from 1 to 65535.';

/**
 * The address a provider is saved, tested and called at, from the parts the owner entered: the
 * scheme, the machine (with an IPv6 address in brackets), the port if any, the URL base if any
 * (with one leading slash, none trailing), then the type's API path. A hosted type has no parts to
 * enter and is at the one address every instance uses. Refuses a part that can't be used, with a
 * message that says what to fix. The address returned is the one that was checked, so what is
 * saved, tested and called is what was checked.
 */
export function addressOf(type: MetadataProviderType, parts: ProviderAddress | undefined): string {
  const { defaultUrl, apiPath } = PROVIDER_CATALOGUE[type];
  if (defaultUrl !== undefined) return defaultUrl;
  const { scheme, machine, port, urlBase } = parts ?? { scheme: 'http', machine: '' };
  return `${scheme}://${machineOf(machine)}${portOf(port)}${urlBaseOf(urlBase)}${apiPath}`;
}

/**
 * The machine without the spaces around it, an IPv6 address in the brackets a URL needs. Refuses
 * an empty machine, and one holding a scheme, port, path or login, which belong in the other parts.
 */
function machineOf(typed: string): string {
  const machine = typed.trim();
  if (machine === '') throw new ValidationError(NO_MACHINE);
  const host = hostOf(machine);
  if (!canBeAddressed(host)) throw new ValidationError(MACHINE_ONLY);
  return host;
}

/** The machine as an address writes it: an IPv6 address in brackets, anything else as it is. */
function hostOf(machine: string): string {
  if (isIPv6(machine)) return `[${machine}]`;
  const bracketed = /^\[(.+)\]$/.exec(machine);
  if (bracketed !== null && isIPv6(bracketed[1])) return machine;
  if (/[\s:/\\@?#[\]]/.test(machine)) throw new ValidationError(MACHINE_ONLY);
  return machine;
}

/** Whether a URL can be read with `host` as its host, as every call will need to. */
function canBeAddressed(host: string): boolean {
  try {
    new URL(`http://${host}`);
    return true;
  } catch {
    return false;
  }
}

/** `:port` for a port that is a whole number from 1 to 65535, nothing for none. */
function portOf(port: number | undefined): string {
  if (port === undefined) return '';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new ValidationError(BAD_PORT);
  return `:${port}`;
}

/** The URL base as one leading slash then the path, or nothing when there is none. */
function urlBaseOf(typed: string | undefined): string {
  const path = (typed ?? '').trim().replace(/^\/+|\/+$/g, '');
  return path === '' ? '' : `/${path}`;
}

/**
 * The parts a saved address was built from, for showing them again when the owner edits it: the
 * address without the type's API path, read as scheme, machine, port and URL base. A hosted type,
 * and an address that is not one `addressOf` could have built (a saved address from outside, say),
 * have no parts: the saved text stays what calls use.
 */
export function partsOf(type: MetadataProviderType, address: string): ProviderAddress | null {
  const { defaultUrl, apiPath } = PROVIDER_CATALOGUE[type];
  if (defaultUrl !== undefined) return null;
  const base =
    apiPath !== '' && address.endsWith(apiPath) ? address.slice(0, -apiPath.length) : address;
  const read = /^(https?):\/\/(\[[^\]]+\]|[^/:?#@\s]+)(?::(\d+))?(\/[^?#\s]*)?$/.exec(base);
  if (read === null) return null;
  const [, scheme, machine, port, urlBase] = read;
  const parts: ProviderAddress = {
    scheme: scheme as ProviderAddress['scheme'],
    machine: machine.replace(/^\[|\]$/g, ''),
    ...(port === undefined ? {} : { port: Number(port) }),
    ...(urlBase === undefined ? {} : { urlBase }),
  };
  return buildsExactly(type, parts, address) ? parts : null;
}

/** Whether `addressOf` builds exactly `address` from `parts`, so editing them changes nothing. */
function buildsExactly(
  type: MetadataProviderType,
  parts: ProviderAddress,
  address: string
): boolean {
  try {
    return addressOf(type, parts) === address;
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
