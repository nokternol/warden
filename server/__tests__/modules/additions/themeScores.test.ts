import { describe, expect, it } from 'vitest';
import {
  films,
  rotated,
  scoresOf,
  themeNamed,
  themesOf,
} from '../../../../tests/helpers/tasteLibrary';

describe('theme scores', () => {
  it("scores a theme by its average weight against the library's", () => {
    const themes = themesOf([...films(6, 'musical', { ann: 1 }), ...films(14, 'war')]);
    expect(themeNamed(themes, 'musical').score).toBeCloseTo(2.273, 3);
    expect(themeNamed(themes, 'war').score).toBeCloseTo(0.263, 3);
  });

  it('raises a theme when one viewer watches it more often', () => {
    const themes = themesOf([
      ...films(6, 'a', { ann: 8 }),
      ...films(6, 'b', { ann: 1 }),
      ...films(14, 'war'),
    ]);
    expect(themeNamed(themes, 'a').score).toBeGreaterThan(themeNamed(themes, 'b').score);
  });

  it('raises a theme when more viewers watch it', () => {
    const themes = themesOf([
      ...films(6, 'a', { ann: 1, ben: 1, cat: 1 }),
      ...films(6, 'b', { ann: 1 }),
      ...films(14, 'war'),
    ]);
    expect(themeNamed(themes, 'a').score).toBeGreaterThan(themeNamed(themes, 'b').score);
  });

  it('weighs four views by one viewer the same as one view by each of three', () => {
    const themes = themesOf([
      ...films(6, 'a', { ann: 4 }),
      ...films(6, 'b', { ann: 1, ben: 1, cat: 1 }),
      ...films(14, 'war'),
    ]);
    expect(themeNamed(themes, 'a').score).toBe(themeNamed(themes, 'b').score);
  });

  it('does not carry a theme on one title replayed often', () => {
    const themes = themesOf([
      ...films(1, 'a', { ann: 64 }),
      ...films(2, 'a', { ann: 1 }),
      ...films(3, 'a'),
      ...films(5, 'b', { ann: 1, ben: 1 }),
      ...films(1, 'b'),
      ...films(14, 'war'),
    ]);
    expect(themeNamed(themes, 'b').score).toBeGreaterThan(themeNamed(themes, 'a').score);
  });

  it('raises only a theme with 5 held, 3 watched and a score above 1', () => {
    const themes = themesOf([
      ...films(4, 'four', { ann: 9 }),
      ...films(2, 'two', { ann: 9 }),
      ...films(4, 'two'),
      ...films(6, 'ok', { ann: 1 }),
      ...films(3, 'below', { ann: 1 }),
      ...films(9, 'below'),
      ...films(14, 'war'),
    ]);
    const raised = [...themes.values()].filter((theme) => theme.raised).map((theme) => theme.name);
    expect(raised).toEqual(['ok']);
  });

  it('counts one film once under a theme however its keywords spell it', () => {
    const themes = themesOf(films(1, ['Musical ', 'musical', '']));

    expect([...themes.keys()]).toEqual(['musical']);
    expect(themeNamed(themes, 'musical').held).toBe(1);
  });

  it('counts a play count with no viewers as one viewer', () => {
    const themes = themesOf([
      ...films(6, 'a', {}, { playCount: 4 }),
      ...films(6, 'b', { ann: 4 }),
      ...films(14, 'war'),
    ]);
    expect(themeNamed(themes, 'a').score).toBe(themeNamed(themes, 'b').score);
  });

  it('leaves out titles without a file or a media server link', () => {
    const base = themesOf([...films(6, 'musical', { ann: 1 }), ...films(14, 'war')]);
    const withExcluded = themesOf([
      ...films(6, 'musical', { ann: 1 }),
      ...films(10, 'musical', {}, { hasFile: false }),
      ...films(10, 'musical', {}, { linked: false }),
      ...films(14, 'war'),
    ]);
    expect(themeNamed(withExcluded, 'musical').score).toBe(themeNamed(base, 'musical').score);
  });

  it('gives the same scores in any order', () => {
    const library = [
      ...films(1, 'a', { ann: 64 }),
      ...films(2, 'a', { ann: 1 }),
      ...films(3, 'a'),
      ...films(5, 'b', { ann: 1, ben: 1 }),
      ...films(1, 'b'),
      ...films(14, 'war'),
    ];
    const expected = scoresOf(themesOf(library));
    expect(scoresOf(themesOf([...library].reverse()))).toEqual(expected);
    expect(scoresOf(themesOf(rotated(library, 3)))).toEqual(expected);
  });

  it('walks a theme back to its titles and views', () => {
    const themes = themesOf([
      ...films(1, 'a', { ann: 10, ben: 2 }),
      ...films(5, 'a'),
      ...films(14, 'war'),
    ]);
    const a = themeNamed(themes, 'a');
    expect(a.held).toBe(6);
    expect(a.watched).toBe(1);
    expect(a.viewers).toBe(2);
    expect(a.titles.map((title) => title.viewerPlays)).toContainEqual([
      { viewerId: 'ann', viewer: 'ann', plays: 10 },
      { viewerId: 'ben', viewer: 'ben', plays: 2 },
    ]);
  });
});
