import { type Theme, themeKeysOf } from './themeScores';

/** A title an outside service returned, with its own keywords. */
export interface FoundTitle {
  tmdbId: number;
  title: string;
  year?: number;
  keywords: readonly string[];
}

/** A found title the library does not hold, with the raised themes it matches, strongest first. */
export interface Addition {
  tmdbId: number;
  title: string;
  year?: number;
  match: number;
  themes: Theme[];
}

/** A theme the library holds on fewer titles than this says too little to count towards a match. */
const MIN_HELD_TO_MATCH = 5;
/** An addition is shown only when it matches this many raised themes, so one theme alone never does. */
const MIN_RAISED_TO_SHOW = 2;

function byStrength(a: Theme, b: Theme): number {
  return b.score - a.score || a.name.localeCompare(b.name);
}

function additionOf(found: FoundTitle, themes: ReadonlyMap<string, Theme>): Addition | undefined {
  const keys = themeKeysOf(found.keywords);
  if (keys.length === 0) return undefined;

  let total = 0;
  const raised: Theme[] = [];
  for (const key of keys) {
    const theme = themes.get(key);
    if (!theme) continue;
    if (theme.held >= MIN_HELD_TO_MATCH) total += Math.log(theme.score);
    if (theme.raised) raised.push(theme);
  }
  if (raised.length < MIN_RAISED_TO_SHOW) return undefined;

  const match = total / Math.sqrt(keys.length);
  if (!(match > 0)) return undefined;
  return {
    tmdbId: found.tmdbId,
    title: found.title,
    year: found.year,
    match,
    themes: raised.sort(byStrength),
  };
}

/** The found titles the library does not hold, strongest match first, ties by tmdb id. */
export function rankAdditions(
  found: readonly FoundTitle[],
  themes: ReadonlyMap<string, Theme>,
  heldIds: ReadonlySet<number>
): Addition[] {
  const additions: Addition[] = [];
  for (const title of found) {
    if (heldIds.has(title.tmdbId)) continue;
    const addition = additionOf(title, themes);
    if (addition) additions.push(addition);
  }
  return additions.sort((a, b) => b.match - a.match || a.tmdbId - b.tmdbId);
}
