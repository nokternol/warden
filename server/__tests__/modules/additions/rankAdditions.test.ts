import { describe, expect, it } from 'vitest';
import { rankAdditions } from '../../../../server/modules/additions/rankAdditions';
import { films, found, order, themesOf } from '../../../../tests/helpers/tasteLibrary';

const noneHeld = new Set<number>();

/** Six counted films each of a, b and c, watched once by Ann, and twenty unwatched films of war. */
function threeThemes() {
  return themesOf([
    ...films(6, 'a', { ann: 1 }),
    ...films(6, 'b', { ann: 1 }),
    ...films(6, 'c', { ann: 1 }),
    ...films(20, 'war'),
  ]);
}

describe('addition order', () => {
  it('ranks a title with more overlapping themes higher', () => {
    const themes = threeThemes();
    const x = found('X', ['a', 'b'], { tmdbId: 1 });
    const y = found('Y', ['a', 'b', 'c'], { tmdbId: 2 });
    expect(order(rankAdditions([x, y], themes, noneHeld))).toEqual(['Y', 'X']);
  });

  it('weighs the overlap against the square root of the keywords a title has', () => {
    const themes = threeThemes();
    // Q overlaps three themes of four keywords, P two of two: the root of the keyword count ranks Q
    // first, the bare count would rank P first.
    const p = found('P', ['a', 'b'], { tmdbId: 1 });
    const q = found('Q', ['a', 'b', 'c', 'zz'], { tmdbId: 2 });
    expect(order(rankAdditions([p, q], themes, noneHeld))).toEqual(['Q', 'P']);
  });

  it('does not show a title that matches one raised theme', () => {
    const themes = threeThemes();
    const x = found('X', ['a'], { tmdbId: 1 });
    expect(order(rankAdditions([x], themes, noneHeld))).toEqual([]);
  });

  it('lowers the match of a title with a theme watched less than usual', () => {
    const themes = threeThemes();
    const x = found('X', ['a', 'b'], { tmdbId: 1 });
    const y = found('Y', ['a', 'b', 'c', 'war'], { tmdbId: 2 });
    expect(order(rankAdditions([x, y], themes, noneHeld))).toEqual(['X']);
  });

  it('lowers the match of a title whose keywords the library does not hold', () => {
    const themes = threeThemes();
    const unknown = Array.from({ length: 20 }, (_, index) => `unknown ${index}`);
    const x = found('X', ['a', 'b'], { tmdbId: 1 });
    const y = found('Y', ['a', 'b', ...unknown], { tmdbId: 2 });
    expect(order(rankAdditions([x, y], themes, noneHeld))).toEqual(['X', 'Y']);
  });

  it('does not show a title whose match is not above 0', () => {
    const themes = threeThemes();
    const x = found('X', ['a', 'b', 'war'], { tmdbId: 1 });
    expect(order(rankAdditions([x], themes, noneHeld))).toEqual([]);
  });

  it('does not show a title the library holds, with a file or without', () => {
    const themes = threeThemes();
    const withFile = found('X', ['a', 'b'], { tmdbId: 20 });
    const withoutFile = found('Y', ['a', 'b'], { tmdbId: 21 });
    const held = new Set([20, 21]);
    expect(order(rankAdditions([withFile, withoutFile], themes, held))).toEqual([]);
  });

  it('keeps one order for equal matches, by tmdb id', () => {
    const themes = threeThemes();
    const x = found('X', ['a', 'b'], { tmdbId: 20 });
    const y = found('Y', ['a', 'b'], { tmdbId: 10 });
    expect(order(rankAdditions([x, y], themes, noneHeld))).toEqual(['Y', 'X']);
    expect(order(rankAdditions([y, x], themes, noneHeld))).toEqual(['Y', 'X']);
  });

  it('names the raised themes behind a match, strongest first', () => {
    const themes = themesOf([
      ...films(6, 'a', { ann: 8 }),
      ...films(6, 'b', { ann: 4 }),
      ...films(20, 'c', { ann: 1 }),
      ...films(9, 'war'),
    ]);
    const x = found('X', ['b', 'a', 'war'], { tmdbId: 1 });
    const additions = rankAdditions([x], themes, noneHeld);
    expect(additions.map((addition) => addition.themes.map((theme) => theme.name))).toEqual([
      ['a', 'b'],
    ]);
  });
});
