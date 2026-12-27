import { HTTPError, TimeoutError } from 'ky';

/**
 * Where a call to a provider was when it failed: sending it (building the request and waiting for
 * the answer to start), or reading the answer, which is kept so the failure can say what came back.
 */
export type CallStep = { step: 'sending' } | { step: 'reading'; answer: Response };

/** What a failure adds to the connection's log line: its kind and what that kind knows. */
export interface FailureDetails {
  kind: string;
  status?: number;
  cause?: string;
  contentType?: string;
  errorName?: string;
}

/**
 * Why one call to a provider failed, described by what happened, in the owner's words. Each kind
 * holds only what it knows, never anything from the request: the request's address and settings
 * can carry the owner's key, and the failure is stored, shown and logged wherever a caller takes it.
 */
export abstract class ProviderCallFailure extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderCallFailure';
  }

  /** Whether the failure shows the provider did not do what the call asked. */
  abstract readonly provesNotDone: boolean;

  /** Whether the same call may succeed later with nothing changed by the owner. */
  abstract readonly mayPass: boolean;

  /** The kind and what it knows, for the connection's log line. */
  abstract details(): FailureDetails;
}

/** The provider answered, refusing the key (401 or 403): the address worked. */
export class KeyRefused extends ProviderCallFailure {
  readonly provesNotDone = true;
  readonly mayPass = false;

  constructor(
    provider: string,
    readonly status: number
  ) {
    super(`${provider} refused this API key`);
  }

  details(): FailureDetails {
    return { kind: 'keyRefused', status: this.status };
  }
}

/** The provider answered with any other error status. */
export class ErrorAnswer extends ProviderCallFailure {
  /** A 4xx refuses the call; after a 5xx the provider may still have done it. */
  readonly provesNotDone: boolean;
  /** A fault, a slow request (408) or too many requests (429) passes; any other 4xx stays. */
  readonly mayPass: boolean;

  constructor(
    provider: string,
    readonly status: number
  ) {
    super(`${provider} answered with an error (${status})`);
    this.provesNotDone = status < 500;
    this.mayPass = status >= 500 || status === 408 || status === 429;
  }

  details(): FailureDetails {
    return { kind: 'errorAnswer', status: this.status };
  }
}

/** No answer came within the connection's timeout. */
export class NoAnswerInTime extends ProviderCallFailure {
  readonly provesNotDone = false;
  readonly mayPass = true;

  constructor(provider: string) {
    super(`${provider} took too long to answer`);
  }

  details(): FailureDetails {
    return { kind: 'noAnswerInTime' };
  }
}

/** Nothing answered at the address: refused, no such host, dropped. `code` is the network's reason. */
export class Unreachable extends ProviderCallFailure {
  /** A refused connection can be the retry of an attempt that did reach the provider. */
  readonly provesNotDone = false;
  readonly mayPass = true;

  constructor(
    provider: string,
    readonly code: string | undefined
  ) {
    super(`Couldn't reach ${provider} at this address`);
  }

  details(): FailureDetails {
    return { kind: 'unreachable', cause: this.code };
  }
}

/**
 * The provider's answer started and then broke off (the connection dropped mid-answer): the address
 * worked. `code` is the network's reason.
 */
export class AnswerCutOff extends ProviderCallFailure {
  readonly provesNotDone = false;
  readonly mayPass = true;

  constructor(
    provider: string,
    readonly code: string | undefined
  ) {
    super(`${provider} stopped answering partway through. Try again.`);
  }

  details(): FailureDetails {
    return { kind: 'answerCutOff', cause: this.code };
  }
}

/**
 * Anything that is not one of the other kinds, such as a request Warden could not build. Holds
 * only the class name of the error, because its message can repeat the request's address or key.
 */
export class Unexpected extends ProviderCallFailure {
  readonly provesNotDone = false;
  readonly mayPass = false;

  constructor(
    provider: string,
    readonly errorName: string
  ) {
    super(`Something unexpected went wrong calling ${provider}.`);
  }

  details(): FailureDetails {
    return { kind: 'unexpected', errorName: this.errorName };
  }
}

/** The provider answered with something that isn't JSON, such as a proxy's sign-in page. */
export class UnreadableAnswer extends ProviderCallFailure {
  readonly provesNotDone = false;
  readonly mayPass = false;

  constructor(
    provider: string,
    readonly contentType: string | null
  ) {
    super(`${provider} answered with something that isn't its API`);
  }

  details(): FailureDetails {
    return { kind: 'unreadableAnswer', contentType: this.contentType ?? undefined };
  }
}

/**
 * What the HTTP library says when the network itself failed: a TypeError with a fixed message for
 * the step the call was at, wrapping the system's error. Any other error is not the network's,
 * even when it carries a code, such as the `ERR_INVALID_URL` of an address that can't be parsed.
 */
const NETWORK_FAILURE_MESSAGE = { sending: 'fetch failed', reading: 'terminated' } as const;

/** The network's reason a call failed, such as `ECONNREFUSED` or `ENOTFOUND`; undefined when the network didn't fail. */
function networkCodeOf(err: unknown, step: CallStep['step']): string | undefined {
  if (!(err instanceof TypeError) || err.message !== NETWORK_FAILURE_MESSAGE[step])
    return undefined;
  const code = (err as { cause?: { code?: unknown } }).cause?.code;
  return typeof code === 'string' && !code.startsWith('ERR_') ? code : undefined;
}

/**
 * Recognises what happened to a call to the provider named `provider`, from the HTTP library's
 * error and the step the call was at. Every way a call fails passes through here. Only the
 * network's own error, which carries its code, is Unreachable or AnswerCutOff; whatever else
 * fails is Unexpected.
 */
export function recognise(err: unknown, at: CallStep, provider: string): ProviderCallFailure {
  if (err instanceof TimeoutError || (err instanceof DOMException && err.name === 'TimeoutError')) {
    return new NoAnswerInTime(provider);
  }
  if (err instanceof HTTPError) {
    const { status } = err.response;
    return status === 401 || status === 403
      ? new KeyRefused(provider, status)
      : new ErrorAnswer(provider, status);
  }
  const code = networkCodeOf(err, at.step);
  if (at.step === 'reading' && err instanceof SyntaxError) {
    return new UnreadableAnswer(provider, at.answer.headers.get('content-type'));
  }
  if (code !== undefined) {
    return at.step === 'reading'
      ? new AnswerCutOff(provider, code)
      : new Unreachable(provider, code);
  }
  return new Unexpected(provider, err instanceof Error ? err.name : typeof err);
}
