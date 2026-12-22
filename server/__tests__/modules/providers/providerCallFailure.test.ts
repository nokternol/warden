import {
  AnswerCutOff,
  ErrorAnswer,
  KeyRefused,
  NoAnswerInTime,
  recognise,
  Unexpected,
  Unreachable,
  UnreadableAnswer,
} from '@server/modules/providers/connections/providerCallFailure';
import { ProviderClient } from '@server/modules/providers/connections/providerClient';
import { HTTPError } from 'ky';
import { describe, expect, it } from 'vitest';

const sending = { step: 'sending' } as const;
const reading = { step: 'reading', answer: new Response('') } as const;

/** What the HTTP library throws for a failure of the network: a TypeError wrapping the cause. */
function networkError(message: string, code: string): TypeError {
  return Object.assign(new TypeError(message), { cause: Object.assign(new Error('x'), { code }) });
}

describe('recognise', () => {
  it.each(['ECONNREFUSED', 'ENOTFOUND', 'UND_ERR_SOCKET'])(
    'takes a call that reached nothing (%s) as unreachable, with the network’s code',
    (code) => {
      const failure = recognise(networkError('fetch failed', code), sending, 'Radarr');
      expect(failure).toBeInstanceOf(Unreachable);
      expect(failure.details()).toEqual({ kind: 'unreachable', cause: code });
    }
  );

  it('takes an answer that dropped partway as cut off, with the network’s code', () => {
    const failure = recognise(networkError('terminated', 'UND_ERR_SOCKET'), reading, 'Radarr');
    expect(failure).toBeInstanceOf(AnswerCutOff);
    expect(failure.details()).toEqual({ kind: 'answerCutOff', cause: 'UND_ERR_SOCKET' });
  });

  it.each([
    {
      why: 'an address that cannot be parsed',
      err: networkError('Failed to parse URL from http://h:78a78/x', 'ERR_INVALID_URL'),
      at: sending,
    },
    {
      why: 'a Node error code that is not the network',
      err: networkError('fetch failed', 'ERR_SOMETHING_ELSE'),
      at: sending,
    },
    {
      why: 'a reading error with a Node code that is not a drop',
      err: networkError('Invalid state', 'ERR_INVALID_STATE'),
      at: reading,
    },
    {
      why: 'a coded cause on an error that is not the HTTP library’s',
      err: Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNREFUSED' } }),
      at: sending,
    },
    {
      why: 'a failed fetch with no code',
      err: Object.assign(new TypeError('fetch failed'), { cause: new Error('unknown scheme') }),
      at: sending,
    },
  ])('takes $why as unexpected, holding only the error’s class name', ({ err, at }) => {
    const failure = recognise(err, at, 'Radarr');
    expect(failure).toBeInstanceOf(Unexpected);
    expect(JSON.stringify(failure.details())).not.toMatch(/ERR_|h:78a78|code/);
  });

  it('keeps an error answer as an error answer, whatever else it carries', () => {
    const err = new HTTPError(
      new Response(null, { status: 500 }),
      new Request('http://h/'),
      {} as never
    );
    expect(recognise(err, sending, 'Radarr').details()).toEqual({
      kind: 'errorAnswer',
      status: 500,
    });
  });
});

describe('ProviderCallFailure', () => {
  it.each([
    ['KeyRefused 401', true, new KeyRefused('Radarr', 401)],
    ['KeyRefused 403', true, new KeyRefused('Radarr', 403)],
    ['ErrorAnswer 400', true, new ErrorAnswer('Radarr', 400)],
    ['ErrorAnswer 409', true, new ErrorAnswer('Radarr', 409)],
    ['ErrorAnswer 499', true, new ErrorAnswer('Radarr', 499)],
    ['ErrorAnswer 500', false, new ErrorAnswer('Radarr', 500)],
    ['ErrorAnswer 503', false, new ErrorAnswer('Radarr', 503)],
    ['NoAnswerInTime', false, new NoAnswerInTime('Radarr')],
    ['Unreachable ECONNREFUSED', false, new Unreachable('Radarr', 'ECONNREFUSED')],
    ['Unreachable ECONNRESET', false, new Unreachable('Radarr', 'ECONNRESET')],
    ['AnswerCutOff', false, new AnswerCutOff('Radarr', 'UND_ERR_SOCKET')],
    ['UnreadableAnswer', false, new UnreadableAnswer('Radarr', 'text/html')],
    ['Unexpected', false, new Unexpected('Radarr', 'TypeError')],
  ])('%s: proves the title was not acted on = %s', (_name, provesNotDone, failure) => {
    expect(failure.provesNotDone).toBe(provesNotDone);
  });
});

describe('ProviderClient', () => {
  it('fails as unexpected, with no address error code in what it records, for an address it cannot parse', async () => {
    const recorded: string[] = [];
    const client = new ProviderClient('http://h:78a78/api', 'Radarr', (failure, call) =>
      recorded.push(JSON.stringify({ ...failure.details(), ...call }))
    );
    await Promise.resolve(client.get('movie')).catch(() => undefined);
    expect(recorded).toHaveLength(1);
    expect(JSON.parse(recorded[0])).toMatchObject({ kind: 'unexpected', errorName: 'TypeError' });
    expect(recorded[0]).not.toContain('ERR_INVALID_URL');
  });
});
