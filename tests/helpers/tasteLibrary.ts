import type { Addition, FoundTitle } from '../../server/modules/additions/rankAdditions';
import {
  scoreThemes,
  type TasteTitle,
  type Theme,
} from '../../server/modules/additions/themeScores';
import type { ViewerPlays } from '../../server/modules/providers';

let nextId = 1;

/**
 * Builds `count` counted library titles (file and media server link) with the given keyword or
 * keywords. `viewsByViewer` maps a viewer's name to plays of each title; a viewer's id and name are
 * the same.
 */
export function films(
  count: number,
  keywordOrKeywords: string | readonly string[],
  viewsByViewer: Readonly<Record<string, number>> = {},
  overrides: Partial<TasteTitle> = {}
): TasteTitle[] {
  const keywords = typeof keywordOrKeywords === 'string' ? [keywordOrKeywords] : keywordOrKeywords;
  const viewerPlays: ViewerPlays[] = Object.entries(viewsByViewer).map(([name, plays]) => ({
    viewerId: name,
    viewer: name,
    plays,
  }));
  return Array.from({ length: count }, () => {
    const id = nextId;
    nextId += 1;
    return {
      id,
      title: `Film ${id}`,
      keywords,
      hasFile: true,
      linked: true,
      viewerPlays,
      ...overrides,
    };
  });
}

/** The theme with this name; a test that asks for a missing theme fails here. */
export function themeNamed(themes: ReadonlyMap<string, Theme>, name: string): Theme {
  const theme = themes.get(name);
  if (!theme) throw new Error(`no theme named ${name}`);
  return theme;
}

export function themesOf(titles: readonly TasteTitle[]): Map<string, Theme> {
  return scoreThemes(titles);
}

/** Each theme's name and score, for comparing scores alone. */
export function scoresOf(themes: ReadonlyMap<string, Theme>): Record<string, number> {
  return Object.fromEntries([...themes.values()].map((theme) => [theme.name, theme.score]));
}

/** The same items, starting `by` places further on, wrapping round the end. */
export function rotated<T>(items: readonly T[], by: number): T[] {
  return [...items.slice(by), ...items.slice(0, by)];
}

let nextTmdbId = 1;

/** A title the finder returned. Its tmdb id is set by `overrides` where a test needs it. */
export function found(
  title: string,
  keywords: readonly string[],
  overrides: Partial<FoundTitle> = {}
): FoundTitle {
  const tmdbId = nextTmdbId;
  nextTmdbId += 1;
  return { tmdbId, title, keywords, ...overrides };
}

/** The titles of the additions, in the order given. */
export function order(additions: readonly Addition[]): string[] {
  return additions.map((addition) => addition.title);
}
