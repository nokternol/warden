import type { Addition, FoundTitle } from '../../server/modules/additions/rankAdditions';
import {
  scoreThemes,
  type TasteTitle,
  type Theme,
} from '../../server/modules/additions/themeScores';
import type { FoundByTheme, TitleFinder, ViewerPlays } from '../../server/modules/providers';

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
  overrides: Partial<FoundTitle> & { poster?: string } = {}
): FoundTitle {
  const tmdbId = nextTmdbId;
  nextTmdbId += 1;
  return { tmdbId, title, keywords, ...overrides };
}

/** The titles of the additions, in the order given. */
export function order(additions: readonly Addition[]): string[] {
  return additions.map((addition) => addition.title);
}

type CallKind = 'findTheme' | 'findTitles' | 'themesOf';

/** One call a fake finder was made, with what it was asked. */
export interface FinderCall {
  kind: CallKind;
  argument: string | number;
}

export interface FakeFinder extends TitleFinder {
  /** Every call so far, in order. */
  readonly calls: FinderCall[];
  /** The most calls open at once. */
  readonly maxOpen: number;
  /** Makes the nth call of `kind` (counted from 1 over the finder's life) reject with `error`. */
  failOn(kind: CallKind, nth: number, error?: Error): void;
}

/** What a fake finder answers: theme ids by name, titles by theme id, keyword names by tmdb id. */
interface FinderAnswers {
  themes?: Record<string, number>;
  titles?: Record<number, FoundByTheme[]>;
  keywords?: Record<number, string[]>;
}

/**
 * A title finder that answers from the given tables (an unknown theme has no id, a theme with no
 * titles finds none) and records its calls. Each call yields once, so calls can overlap.
 */
export function fakeFinder(answers: FinderAnswers = {}): FakeFinder {
  const calls: FinderCall[] = [];
  const failures: Array<{ kind: CallKind; nth: number; error: Error }> = [];
  let open = 0;
  let maxOpen = 0;

  async function call<T>(kind: CallKind, argument: string | number, answer: () => T): Promise<T> {
    calls.push({ kind, argument });
    const nth = calls.filter((c) => c.kind === kind).length;
    const failure = failures.find((f) => f.kind === kind && f.nth === nth);
    open += 1;
    maxOpen = Math.max(maxOpen, open);
    try {
      await Promise.resolve();
      if (failure) throw failure.error;
      return answer();
    } finally {
      open -= 1;
    }
  }

  return {
    get calls() {
      return [...calls];
    },
    get maxOpen() {
      return maxOpen;
    },
    failOn(kind, nth, error = new Error(`${kind} failed`)) {
      failures.push({ kind, nth, error });
    },
    findTheme: (name) => call('findTheme', name, () => answers.themes?.[name] ?? null),
    findTitles: ({ themeId }) => call('findTitles', themeId, () => answers.titles?.[themeId] ?? []),
    themesOf: ({ tmdbId }) => call('themesOf', tmdbId, () => answers.keywords?.[tmdbId] ?? []),
    linkTo: ({ contentType, tmdbId }) => `https://finder.invalid/${contentType}/${tmdbId}`,
  };
}
