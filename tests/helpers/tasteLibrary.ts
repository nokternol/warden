import {
  scoreThemes,
  type TasteTitle,
  type Theme,
  type ViewerPlays,
} from '../../server/modules/additions/themeScores';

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
