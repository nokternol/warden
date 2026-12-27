import { ProviderClient } from '@server/modules/providers/connections/providerClient';
import {
  answered,
  failed,
  outcomeAfter,
  scriptedService,
  waiting,
} from '@tests/helpers/scriptedService';
import { describe, expect, it } from 'vitest';

const ADDRESS = 'http://radarr.test';

/** Radarr asks once for a wait, then answers normally. */
function radarrAskingToWait(headers: Record<string, string>, status = 429) {
  let asked = false;
  const radarr = scriptedService(ADDRESS, () => {
    if (asked) return { body: ['film'] };
    asked = true;
    return { status, headers };
  });
  const recorded: string[] = [];
  const client = new ProviderClient(`${ADDRESS}/`, 'Radarr', (failure) =>
    recorded.push(failure.message)
  );
  return { radarr, recorded, read: () => client.get('movie').json() };
}

/** How a service words the wait it asks for. */
interface Ask {
  asks: string;
  headers: Record<string, string>;
}

describe('A service that asks Warden to wait', () => {
  it.each<Ask & { status: number }>([
    { asks: '31 seconds', headers: { 'Retry-After': '31' }, status: 429 },
    { asks: 'an hour', headers: { 'Retry-After': '3600' }, status: 429 },
    { asks: 'an hour while unavailable', headers: { 'Retry-After': '3600' }, status: 503 },
    {
      asks: 'until a date an hour away',
      headers: { 'Retry-After': 'Thu, 01 Jan 2026 01:00:00 GMT' },
      status: 429,
    },
    { asks: 'an hour by its rate limit', headers: { 'RateLimit-Reset': '3600' }, status: 429 },
  ])('fails the call at once when it asks for $asks', async ({ headers, status }) => {
    const { radarr, recorded, read } = radarrAskingToWait(headers, status);

    expect(await outcomeAfter(0, read)).toEqual(
      failed(`Radarr answered with an error (${status})`)
    );
    expect(radarr.requests).toHaveLength(1);
    expect(recorded).toEqual([`Radarr answered with an error (${status})`]);
  });

  it.each<Ask & { before: number; after: number }>([
    { asks: '30 seconds', headers: { 'Retry-After': '30' }, before: 28_000, after: 31_000 },
    {
      asks: 'until a date 20 seconds away',
      headers: { 'Retry-After': 'Thu, 01 Jan 2026 00:00:20 GMT' },
      before: 18_000,
      after: 21_000,
    },
  ])(
    'is asked again only after the wait when it asks for $asks',
    async ({ headers, before, after }) => {
      expect(await outcomeAfter(before, radarrAskingToWait(headers).read)).toEqual(waiting);
      expect(await outcomeAfter(after, radarrAskingToWait(headers).read)).toEqual(
        answered(['film'])
      );
    }
  );

  it.each<Ask>([
    { asks: 'a date already past', headers: { 'Retry-After': 'Wed, 31 Dec 2025 00:00:00 GMT' } },
    { asks: 'nothing', headers: {} },
  ])('is asked again within 2 seconds when it asks for $asks', async ({ headers }) => {
    expect(await outcomeAfter(2_000, radarrAskingToWait(headers).read)).toEqual(answered(['film']));
  });

  it('is asked again within 2 seconds after a fault, whatever its rate limit says', async () => {
    const { read } = radarrAskingToWait({ 'RateLimit-Reset': '3600' }, 500);

    expect(await outcomeAfter(2_000, read)).toEqual(answered(['film']));
  });
});
