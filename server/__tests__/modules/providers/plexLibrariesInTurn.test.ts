import { getChildLogger } from '@server/kernel/logger';
import { PlexProvider } from '@server/modules/providers/connections/plexProvider';
import { scriptedService } from '@tests/helpers/scriptedService';
import { describe, expect, it } from 'vitest';

const ADDRESS = 'http://plex.test';
const saved = { name: 'Plex', url: ADDRESS, apiKey: 'token', settings: null };
const plexProvider = new PlexProvider(saved, getChildLogger('TestPlexInTurn'));

/** A Plex server with one film in each library; the library named by `refuses` answers 400. */
function plexWithLibraries(count: number, refuses?: string) {
  const keys = Array.from({ length: count }, (_, i) => String(i + 1));
  return scriptedService(ADDRESS, ({ path }) => {
    if (path === '/library/sections') {
      return { body: { MediaContainer: { Directory: keys.map((key) => ({ key })) } } };
    }
    const key = path.split('/')[3];
    if (key === refuses) return { status: 400 };
    return { body: { MediaContainer: { totalSize: 1, Metadata: [{ ratingKey: `film-${key}` }] } } };
  });
}

describe('Reading every Plex library', () => {
  it('asks Plex for one library at a time, however many it has', async () => {
    const plex = plexWithLibraries(20);

    const items = await plexProvider.getAllItems();

    expect(items.map((item) => item.ratingKey)).toEqual(
      Array.from({ length: 20 }, (_, i) => `film-${i + 1}`)
    );
    expect(plex.requests).toHaveLength(21);
    expect(plex.mostAtOnce()).toBe(1);
  });

  it('gives no partial list when one library fails, and asks for no more', async () => {
    const plex = plexWithLibraries(5, '2');

    await expect(plexProvider.getAllItems()).rejects.toThrow('Plex answered with an error (400)');
    expect(plex.requests.map((request) => request.path)).toEqual([
      '/library/sections',
      '/library/sections/1/all',
      '/library/sections/2/all',
    ]);
  });

  it('gives an empty list for a Plex server with no libraries', async () => {
    plexWithLibraries(0);
    expect(await plexProvider.getAllItems()).toEqual([]);
  });
});
