import { timesOf, viewerPlaysOf } from '@app/lib/viewerPlays';
import { describe, expect, it } from 'vitest';

describe('timesOf', () => {
  it.each([
    [1, 'once'],
    [2, 'twice'],
    [3, '3 times'],
  ])('reads %i plays as %s', (plays, words) => {
    expect(timesOf(plays)).toBe(words);
  });
});

describe('viewerPlaysOf', () => {
  it('joins each named viewer with their plays, most watched first as given', () => {
    expect(
      viewerPlaysOf(
        [
          { viewer: 'Ann', plays: 10 },
          { viewer: 'Ben', plays: 2 },
          { viewer: 'Cat', plays: 1 },
        ],
        13
      )
    ).toBe('Ann 10 times, Ben twice, Cat once');
  });

  it('says how many plays have no name when only some do', () => {
    expect(viewerPlaysOf([{ viewer: 'Ann', plays: 2 }], 5)).toBe('Ann twice, others 3 times');
  });

  it('says a film was watched when no viewer is named', () => {
    expect(viewerPlaysOf([], 4)).toBe('Watched 4 times');
  });
});
