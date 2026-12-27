import { ProviderCallFailure } from './connections/providerCallFailure';
import type { RefreshKind } from './providerRefresh';

/** The provider a part of a refresh is read from. */
export interface RefreshedProvider {
  readonly providerId: number;
  readonly name: string;
}

interface Failure extends RefreshedProvider {
  /** Whether reading again may succeed with nothing changed by the owner. */
  readonly mayPass: boolean;
}

function keyOf(providerId: number, kind: RefreshKind): string {
  return `${providerId}:${kind}`;
}

/**
 * The attempts of one refresh: which reads are still to be made, and which providers' reads failed.
 * The first attempt reads everything. A later one reads only what failed and may now succeed, and
 * media server links again once a catalog recovers, so that catalog's new titles are linked.
 */
export class RefreshAttempts {
  private readonly failures = new Map<string, Failure>();
  private firstAttempt = true;
  private catalogRecovered = false;

  /** A read failed. A provider keeps its first place in `failedProviders`. */
  failed({ providerId, name }: RefreshedProvider, kind: RefreshKind, error: unknown): void {
    const mayPass = error instanceof ProviderCallFailure && error.mayPass;
    this.failures.set(keyOf(providerId, kind), { providerId, name, mayPass });
  }

  /** A read was answered and stored. */
  succeeded(providerId: number, kind: RefreshKind): void {
    const wasFailing = this.failures.delete(keyOf(providerId, kind));
    if (wasFailing && kind === 'catalog') this.catalogRecovered = true;
  }

  /** Ends this attempt; from now on only what may recover is due. */
  beginNext(): void {
    this.firstAttempt = false;
    this.catalogRecovered = false;
  }

  /** Whether this attempt should make the read. */
  isDue(providerId: number, kind: RefreshKind): boolean {
    if (this.firstAttempt) return true;
    if (kind === 'links' && this.catalogRecovered) return true;
    return this.failures.get(keyOf(providerId, kind))?.mayPass ?? false;
  }

  /** Whether another attempt may succeed with nothing changed by the owner. */
  mayRecover(): boolean {
    return [...this.failures.values()].some((failure) => failure.mayPass);
  }

  /** The providers with a read still failed, each once, in the order they first failed. */
  failedProviders(): string[] {
    return [...new Set([...this.failures.values()].map((failure) => failure.name))];
  }

  /** Drops a provider that is no longer the server this refresh began with. */
  forget(providerId: number): void {
    for (const [key, failure] of this.failures) {
      if (failure.providerId === providerId) this.failures.delete(key);
    }
  }
}
