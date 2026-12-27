import { getChildLogger } from '@server/kernel/logger';
import { RadarrProvider } from '@server/modules/providers/connections/radarrProvider';
import { SonarrProvider } from '@server/modules/providers/connections/sonarrProvider';
import {
  answered,
  failed,
  outcomeAfter,
  scriptedService,
  waiting,
} from '@tests/helpers/scriptedService';
import { describe, expect, it } from 'vitest';

const ADDRESS = 'http://manager.test';
const logger = getChildLogger('TestWholeLibraryRead');
const saved = { name: 'Manager', url: ADDRESS, apiKey: 'key', settings: null };
const LIBRARY = [{ id: 1 }, { id: 2 }];

const startsAnsweringAfter = (startsAfterMs: number) =>
  scriptedService(ADDRESS, () => ({ body: LIBRARY, startsAfterMs }));

const radarr = new RadarrProvider(saved, logger);
const sonarr = new SonarrProvider(saved, logger);

interface Manager {
  manager: string;
  readLibrary: () => Promise<unknown>;
  readTags: () => Promise<unknown>;
}

describe.each<Manager>([
  { manager: 'Radarr', readLibrary: () => radarr.getMovies(), readTags: () => radarr.getTags() },
  { manager: 'Sonarr', readLibrary: () => sonarr.getSeries(), readTags: () => sonarr.getTags() },
])('Reading a whole library from $manager', ({ readLibrary, readTags }) => {
  it('reads a library that takes 110 seconds to start arriving', async () => {
    startsAnsweringAfter(110_000);
    expect(await outcomeAfter(115_000, readLibrary)).toEqual(answered(LIBRARY));
  });

  it('gives up once nothing has arrived for 2 minutes', async () => {
    startsAnsweringAfter(600_000);
    expect(await outcomeAfter(116_000, readLibrary)).toEqual(waiting);
    expect(await outcomeAfter(124_000, readLibrary)).toEqual(
      failed('Manager took too long to answer')
    );
  });

  it('still gives up on any other read after 10 seconds', async () => {
    startsAnsweringAfter(60_000);
    expect(await outcomeAfter(11_000, readTags)).toEqual(failed('Manager took too long to answer'));
  });
});
