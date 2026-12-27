import { getChildLogger } from '@server/kernel/logger';
import { TvMazeProvider } from '@server/modules/providers/connections/tvmazeProvider';
import { type ScriptedAnswer, scriptedService } from '@tests/helpers/scriptedService';
import { describe, expect, it } from 'vitest';

const ADDRESS = 'http://tvmaze.test';

function lookUpWhenAnswered(answer: ScriptedAnswer) {
  scriptedService(ADDRESS, () => answer);
  const saved = { name: 'TVmaze', url: ADDRESS, apiKey: null, settings: null };
  return new TvMazeProvider(saved, getChildLogger('TestTvMazeAnswers')).lookupByTvdbId(81189);
}

describe('Looking up a series in TVmaze', () => {
  it('gives the id of the show TVmaze names', async () => {
    expect(await lookUpWhenAnswered({ body: { id: 169, name: 'Breaking Bad' } })).toEqual({
      id: 169,
    });
  });

  it('gives no match when TVmaze does not know the series', async () => {
    expect(await lookUpWhenAnswered({ status: 404 })).toBeNull();
  });

  it('fails when TVmaze answers with an error, so an outage is never taken for no match', async () => {
    await expect(lookUpWhenAnswered({ status: 400 })).rejects.toThrow(
      'TVmaze answered with an error (400)'
    );
  });
});
