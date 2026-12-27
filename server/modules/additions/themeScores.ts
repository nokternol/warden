import type { ViewerPlays } from '../providers';

/** A library title as scoring reads it; `linked` is whether a media server holds it. */
export interface TasteTitle {
  id: number;
  title: string;
  year?: number;
  keywords: readonly string[];
  hasFile: boolean;
  linked: boolean;
  viewerPlays?: readonly ViewerPlays[];
  playCount?: number;
}

/** A title behind a theme, with the views that give it weight. */
export interface ThemeTitle {
  id: number;
  title: string;
  year?: number;
  viewerPlays: readonly ViewerPlays[];
  playCount: number;
}

/** A keyword the library's titles share, and how much those titles are watched. */
export interface Theme {
  name: string;
  held: number;
  watched: number;
  viewers: number;
  /** The average weight of its titles against the library's; above 1 is watched more than usual. */
  score: number;
  /** Whether it is watched enough, on enough titles, to search for more like it. */
  raised: boolean;
  titles: ThemeTitle[];
}

/** Titles a theme's average is pulled towards the library's average by, so few titles stay near 1. */
const SHRINK_TITLES = 5;
/** A theme is raised only once this many titles of the library carry it. */
const MIN_HELD_TO_RAISE = 5;
/** A theme is raised only once this many of those titles have been watched. */
const MIN_WATCHED_TO_RAISE = 3;

/** A theme is the same whatever its letter case or surrounding spaces. */
export function themeKey(keyword: string): string {
  return keyword.trim().toLowerCase();
}

/** The themes a title carries, each once however often its keywords repeat it. */
export function themeKeysOf(keywords: readonly string[]): string[] {
  return [...new Set(keywords.map(themeKey))].filter((key) => key !== '');
}

/** Repeat views count for less each time: a view adds less than the one before it, but never none. */
function weightOf(plays: number): number {
  return 1 + Math.log2(plays);
}

interface CountedTitle {
  id: number;
  title: string;
  year?: number;
  keys: readonly string[];
  named: readonly ViewerPlays[];
  unnamedPlays: number;
  weight: number;
  playCount: number;
}

function countTitle(title: TasteTitle): CountedTitle {
  const viewerPlays = title.viewerPlays ?? [];
  const named = viewerPlays.filter((view) => view.plays > 0);
  // A play count is used only when no viewer is named; it then counts as one unnamed viewer.
  const unnamedPlays = viewerPlays.length > 0 ? 0 : (title.playCount ?? 0);
  const weight =
    named.reduce((sum, view) => sum + weightOf(view.plays), 0) +
    (unnamedPlays > 0 ? weightOf(unnamedPlays) : 0);
  const playCount = named.reduce((sum, view) => sum + view.plays, unnamedPlays);
  return {
    id: title.id,
    title: title.title,
    year: title.year,
    keys: themeKeysOf(title.keywords),
    named,
    unnamedPlays,
    weight,
    playCount,
  };
}

interface Accumulator {
  held: number;
  watched: number;
  weight: number;
  viewerIds: Set<string>;
  unnamed: boolean;
  titles: ThemeTitle[];
}

function addToTheme(accumulator: Accumulator, counted: CountedTitle): void {
  accumulator.held += 1;
  accumulator.weight += counted.weight;
  if (counted.weight > 0) accumulator.watched += 1;
  for (const view of counted.named) accumulator.viewerIds.add(view.viewerId);
  if (counted.unnamedPlays > 0) accumulator.unnamed = true;
  accumulator.titles.push({
    id: counted.id,
    title: counted.title,
    year: counted.year,
    viewerPlays: counted.named,
    playCount: counted.playCount,
  });
}

function themeOf(name: string, accumulator: Accumulator, average: number): Theme {
  // With no weight anywhere the average is 0; every theme is then exactly as watched as usual.
  const score =
    average === 0
      ? 1
      : (accumulator.weight + SHRINK_TITLES * average) /
        (accumulator.held + SHRINK_TITLES) /
        average;
  return {
    name,
    held: accumulator.held,
    watched: accumulator.watched,
    viewers: accumulator.viewerIds.size + (accumulator.unnamed ? 1 : 0),
    score,
    raised:
      accumulator.held >= MIN_HELD_TO_RAISE &&
      accumulator.watched >= MIN_WATCHED_TO_RAISE &&
      score > 1,
    titles: accumulator.titles,
  };
}

/** Scores every keyword the library holds on a counted title, keyed by its theme key. */
export function scoreThemes(titles: readonly TasteTitle[]): Map<string, Theme> {
  const counted = titles.filter((title) => title.hasFile && title.linked).map(countTitle);
  const totalWeight = counted.reduce((sum, title) => sum + title.weight, 0);
  const average = counted.length === 0 ? 0 : totalWeight / counted.length;

  const accumulators = new Map<string, Accumulator>();
  for (const title of counted) {
    for (const key of title.keys) {
      const accumulator = accumulators.get(key) ?? {
        held: 0,
        watched: 0,
        weight: 0,
        viewerIds: new Set<string>(),
        unnamed: false,
        titles: [],
      };
      addToTheme(accumulator, title);
      accumulators.set(key, accumulator);
    }
  }
  return new Map(
    [...accumulators].map(([name, accumulator]) => [name, themeOf(name, accumulator, average)])
  );
}
