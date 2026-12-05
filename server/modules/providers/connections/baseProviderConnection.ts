import type { Logger } from 'winston';
import type { ProviderCallFailure } from './providerCallFailure';
import { type FailedCall, ProviderClient } from './providerClient';

export interface ProviderConfig {
  name: string;
  url: string;
  apiKey: string | null;
  settings: Record<string, unknown> | null;
}

/**
 * Shared HTTP-client + config base for every provider. It owns connection concerns (the stored
 * address, the client, the record of failed calls), not a metadata or role contract. Every call
 * goes through `client`, and any way a call fails comes out as one kind of ProviderCallFailure,
 * logged once by `recordFailure`. The prefix is the stored URL as saved: the address the owner
 * entered (machine, port, any web-proxy path and the service's own URL base) plus the type's API
 * path. Role membership is declared by the role interfaces a subclass
 * `implements`, not by extending this class.
 */
export abstract class BaseProviderConnection {
  protected provider: ProviderConfig;
  protected log: Logger;
  protected client: ProviderClient;

  constructor(provider: ProviderConfig, logger: Logger) {
    this.provider = provider;
    this.log = logger;

    const prefixUrl = `${this.provider.url.replace(/\/+$/, '')}/`;

    this.client = new ProviderClient(prefixUrl, this.provider.name, (failure, call) =>
      this.recordFailure(failure, call)
    );

    this.log.debug(`Initialized ${this.constructor.name} for ${this.provider.name}`, {
      prefixUrl,
    });
  }

  /**
   * Writes one log line for a failed call: the provider, the method, the path without its query,
   * the owner's message and what the failure's kind knows. Never the query, headers or address.
   */
  private recordFailure(failure: ProviderCallFailure, call: FailedCall): void {
    this.log.error(failure.message, {
      provider: this.provider.name,
      ...call,
      ...failure.details(),
    });
  }

  /**
   * Tests the connection with one cheap call through this client and its authentication, to an
   * endpoint that demands the key (a public one would pass with any key or none). Resolves when
   * the service accepts the address and key, rejects otherwise.
   */
  abstract testConnection(): Promise<void>;
}
