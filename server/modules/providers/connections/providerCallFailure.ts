import { HTTPError, TimeoutError } from 'ky';

/**
 * Why a call to a provider failed, described by what happened, in the owner's words. It holds
 * nothing from the request: the request's address and settings can carry the owner's key, and the
 * failure is stored, shown and logged wherever a caller takes it.
 */
export class ProviderCallFailure extends Error {
  /** The provider's answer, when it answered with an error. */
  readonly status?: number;

  private constructor(message: string, status?: number) {
    super(message);
    this.name = 'ProviderCallFailure';
    this.status = status;
  }

  /**
   * Describes what the HTTP library reported for a call to the provider named `provider`. One
   * status answers both questions a refused key raises: it also means the address worked.
   */
  static of(err: unknown, provider: string): ProviderCallFailure {
    if (err instanceof TimeoutError) {
      return new ProviderCallFailure(`${provider} took too long to answer`);
    }
    if (err instanceof SyntaxError) {
      return new ProviderCallFailure(`${provider} answered with something that isn't its API`);
    }
    if (!(err instanceof HTTPError)) {
      return new ProviderCallFailure(`Couldn't reach ${provider} at this address`);
    }
    const { status } = err.response;
    if (status === 401 || status === 403) {
      return new ProviderCallFailure(`${provider} refused this API key`, status);
    }
    return new ProviderCallFailure(`${provider} answered with an error (${status})`, status);
  }
}
