import {
  AnswerCutOff,
  ErrorAnswer,
  KeyRefused,
  NoAnswerInTime,
  Unexpected,
  Unreachable,
  UnreadableAnswer,
} from '@server/modules/providers/connections/providerCallFailure';
import { RefreshAttempts } from '@server/modules/providers/refreshAttempts';
import { describe, expect, it } from 'vitest';

const radarr = { providerId: 1, name: 'Radarr' };
const plex = { providerId: 2, name: 'Plex' };
const down = new Unreachable('Radarr', 'ECONNREFUSED');
const refused = new KeyRefused('Radarr', 401);

describe('The attempts of one refresh', () => {
  it.each<[string, boolean, Error]>([
    ['no answer in time', true, new NoAnswerInTime('Radarr')],
    ['nothing at the address', true, down],
    ['an answer cut off', true, new AnswerCutOff('Radarr', 'UND_ERR_SOCKET')],
    ['a fault (500)', true, new ErrorAnswer('Radarr', 500)],
    ['a gateway with no service (502)', true, new ErrorAnswer('Radarr', 502)],
    ['too many requests (429)', true, new ErrorAnswer('Radarr', 429)],
    ['a request timed out (408)', true, new ErrorAnswer('Radarr', 408)],
    ['a refused request (400)', false, new ErrorAnswer('Radarr', 400)],
    ['nothing by that name (404)', false, new ErrorAnswer('Radarr', 404)],
    ['a refused key', false, refused],
    ['an answer that is not the API', false, new UnreadableAnswer('Radarr', 'text/html')],
    ['a fault in Warden', false, new Unexpected('Radarr', 'TypeError')],
    ['a malformed answer', false, new Error('Malformed answer')],
  ])('after %s, may recover without the owner: %s', (_why, mayRecover, error) => {
    const attempts = new RefreshAttempts();
    attempts.failed(radarr, 'catalog', error);

    expect(attempts.mayRecover()).toBe(mayRecover);
    attempts.beginNext();
    expect(attempts.isDue(1, 'catalog')).toBe(mayRecover);
    expect(attempts.failedProviders()).toEqual(['Radarr']);
  });

  it('reads everything the first time, then only what failed', () => {
    const attempts = new RefreshAttempts();
    expect([attempts.isDue(1, 'catalog'), attempts.isDue(1, 'lists')]).toEqual([true, true]);

    attempts.succeeded(1, 'catalog');
    attempts.failed(radarr, 'lists', down);
    attempts.beginNext();

    expect([attempts.isDue(1, 'catalog'), attempts.isDue(1, 'lists')]).toEqual([false, true]);
  });

  it('names no provider once each of its failures has recovered', () => {
    const attempts = new RefreshAttempts();
    attempts.failed(radarr, 'catalog', down);
    attempts.failed(radarr, 'lists', down);
    attempts.beginNext();

    attempts.succeeded(1, 'catalog');
    expect(attempts.failedProviders()).toEqual(['Radarr']);
    attempts.succeeded(1, 'lists');
    expect(attempts.failedProviders()).toEqual([]);
    expect(attempts.mayRecover()).toBe(false);
  });

  it('names each failed provider once, in the order they first failed', () => {
    const attempts = new RefreshAttempts();
    attempts.failed(plex, 'links', refused);
    attempts.failed(radarr, 'catalog', down);
    attempts.failed(plex, 'lists', refused);

    expect(attempts.failedProviders()).toEqual(['Plex', 'Radarr']);
  });

  it('reads media server links again once a catalog recovers, so its new titles are linked', () => {
    const attempts = new RefreshAttempts();
    attempts.succeeded(2, 'links');
    attempts.failed(radarr, 'catalog', down);
    attempts.beginNext();

    expect(attempts.isDue(2, 'links')).toBe(false);
    attempts.succeeded(1, 'catalog');
    expect(attempts.isDue(2, 'links')).toBe(true);
    expect(attempts.isDue(1, 'lists')).toBe(false);
  });

  it('forgets the failures of a provider that is no longer the server it was', () => {
    const attempts = new RefreshAttempts();
    attempts.failed(radarr, 'catalog', down);
    attempts.failed(plex, 'links', refused);

    attempts.forget(1);

    expect(attempts.failedProviders()).toEqual(['Plex']);
    expect(attempts.mayRecover()).toBe(false);
  });
});
