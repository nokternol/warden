import type { DrizzleDb } from '../../kernel/db';
import type { Library } from '../media';
import type { FoundByTheme, SameServer, TitleFinder } from '../providers';
import {
  failureMessage,
  RefreshAttempts,
  recordRefreshed,
  recordRefreshFailed,
} from '../providers';
import type { AdditionsStore, FoundAnswers, StoredFoundTitle } from './additionsStore';
import { mapAtMost } from './inTurns';
import { heldTmdbIds, tasteTitlesOf } from './tasteTitles';
import { scoreThemes, type Theme } from './themeScores';

/** The most calls to a finder open at once: one service is shared with the page and other jobs. */
const REQUESTS_AT_ONCE = 4;
/** The most themes searched in one run, highest score first: each search is a request, and the top scores are what the list shows. */
const THEMES_PER_RUN = 400;
/** The most titles read for keywords in one run, each a request; the next run reads the rest. */
const NEW_TITLES_PER_RUN = 1000;
/** How long a title's stored keywords are kept, in seconds: TMDB allows six months, so five are used. */
const TITLE_AGE_SECONDS = 5 * 30 * 24 * 60 * 60;

/** The limits one run keeps to. */
export interface RunLimits {
  requestsAtOnce: number;
  themes: number;
  newTitles: number;
  titleAgeSeconds: number;
}

/** The limits of a run as the product keeps them. */
export const RUN_LIMITS: RunLimits = {
  requestsAtOnce: REQUESTS_AT_ONCE,
  themes: THEMES_PER_RUN,
  newTitles: NEW_TITLES_PER_RUN,
  titleAgeSeconds: TITLE_AGE_SECONDS,
};

interface Deps {
  db: DrizzleDb;
  /** The library copy the run scores themes from. */
  library: Library;
  store: AdditionsStore;
  /** Every active title finder, with its id and name. */
  finders: Array<{ providerId: number; name: string; provider: TitleFinder }>;
  /** Whether a finder still is the server it was when this run began. */
  isSameServer: SameServer;
  /** The time, in unix seconds. */
  now: () => number;
  limits?: RunLimits;
}

/** What one finder has answered in this job's life, so a later attempt does not ask again. */
interface Answered {
  themeIds: Map<string, number | null>;
  /** The titles each theme id found, so a retry does not search the same theme again. */
  titles: Map<number, FoundByTheme[]>;
  keywords: Map<number, string[]>;
}

/** The raised themes by score, highest first and ties by name, the first `limit`. */
function raisedThemes(themes: ReadonlyMap<string, Theme>, limit: number): string[] {
  return [...themes.values()]
    .filter((theme) => theme.raised)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((theme) => theme.name);
}

/**
 * The daily job that asks each active title finder for the titles that carry the library's raised
 * themes. A finder's answer replaces what was stored for it; a failed call keeps what was stored,
 * records the failure and moves on to the next finder. Held titles are never asked about.
 */
export class AdditionsJob {
  private readonly attempts = new RefreshAttempts();
  private readonly answered = new Map<number, Answered>();
  private readonly limits: RunLimits;

  constructor(private readonly deps: Deps) {
    this.limits = deps.limits ?? RUN_LIMITS;
  }

  /** The finders this run could not read, by name. */
  failedProviders(): string[] {
    return this.attempts.failedProviders();
  }

  /** Whether a failed read may succeed in another attempt. */
  mayRecover(): boolean {
    return this.attempts.mayRecover();
  }

  /** From now on, asks only the finders the last attempt left to recover. */
  beginNextAttempt(): void {
    this.attempts.beginNext();
  }

  /** Whether the finder still is the server this run began with; forgets its failure if not. */
  private isSameServer(providerId: number): boolean {
    const same = this.deps.isSameServer(providerId);
    if (!same) this.attempts.forget(providerId);
    return same;
  }

  /** Stores each finder's titles and returns how many were stored. Nothing is stored when the library's play history cannot be relied on. */
  async run(): Promise<number> {
    const tastes = tasteTitlesOf(this.deps.library);
    if (tastes === undefined) return 0;
    const themes = scoreThemes(tastes);
    const names = raisedThemes(themes, this.limits.themes);
    const held = heldTmdbIds(this.deps.library);

    let stored = 0;
    for (const finder of this.deps.finders) {
      const { providerId, name } = finder;
      if (!this.attempts.isDue(providerId, 'additions') || !this.isSameServer(providerId)) continue;
      try {
        const answers = await this.findFor(finder, names, held);
        const wrote = await this.deps.store.replace(providerId, 'movie', answers, () =>
          this.isSameServer(providerId)
        );
        if (!wrote) continue;
        await recordRefreshed(this.deps.db, providerId, 'additions');
        this.attempts.succeeded(providerId, 'additions');
        stored += answers.titles.length;
      } catch (err) {
        if (!this.isSameServer(providerId)) continue;
        this.attempts.failed({ providerId, name }, 'additions', err);
        await recordRefreshFailed(this.deps.db, providerId, 'additions', failureMessage(err));
      }
    }
    return stored;
  }

  /** One finder's answers for this run: theme ids, then the titles it finds, then their keywords. */
  private async findFor(
    finder: Deps['finders'][number],
    names: readonly string[],
    held: ReadonlySet<number>
  ): Promise<FoundAnswers> {
    const { providerId } = finder;
    const answered = this.answeredBy(providerId);
    const stored = await this.deps.store.read(providerId, 'movie');

    const resolved = await mapAtMost(names, this.limits.requestsAtOnce, async (name) => {
      if (answered.themeIds.has(name)) return { name, id: answered.themeIds.get(name) ?? null };
      // A theme stored with no id had no match before, so it is looked up again; a stored id is reused.
      const storedId = stored.themeIds.get(name);
      if (storedId !== undefined && storedId !== null) return { name, id: storedId };
      const id = await finder.provider.findTheme(name);
      answered.themeIds.set(name, id);
      return { name, id };
    });
    const themeIds = new Map(resolved.map(({ name, id }) => [name, id]));
    const searched = resolved.flatMap(({ id }) => (id === null ? [] : [id]));

    const found = await mapAtMost(searched, this.limits.requestsAtOnce, async (themeId) => {
      const known = answered.titles.get(themeId);
      if (known) return known;
      const titles = await finder.provider.findTitles({ contentType: 'movie', themeId });
      answered.titles.set(themeId, titles);
      return titles;
    });
    const merged = this.mergeOnce(found.flat(), held);

    const now = this.deps.now();
    const storedByTmdb = new Map(stored.titles.map((title) => [title.tmdbId, title]));
    const fresh = (tmdbId: number) => {
      const old = storedByTmdb.get(tmdbId);
      return old !== undefined && now - old.readAt < this.limits.titleAgeSeconds ? old : undefined;
    };
    const toRead = merged
      .filter((title) => fresh(title.tmdbId) === undefined && !answered.keywords.has(title.tmdbId))
      .slice(0, this.limits.newTitles);
    await mapAtMost(toRead, this.limits.requestsAtOnce, async (title) => {
      const keywords = await finder.provider.themesOf({
        contentType: 'movie',
        tmdbId: title.tmdbId,
      });
      answered.keywords.set(title.tmdbId, keywords);
    });

    const titles: StoredFoundTitle[] = merged.flatMap((title) => {
      const old = fresh(title.tmdbId);
      if (old !== undefined) return [{ ...title, keywords: old.keywords, readAt: old.readAt }];
      const keywords = answered.keywords.get(title.tmdbId);
      return keywords === undefined ? [] : [{ ...title, keywords, readAt: now }];
    });
    return { themeIds, titles };
  }

  /** The titles in theme order, each once, without the held ones. */
  private mergeOnce(found: FoundByTheme[], held: ReadonlySet<number>): FoundByTheme[] {
    const seen = new Set<number>();
    return found.filter((title) => {
      if (held.has(title.tmdbId) || seen.has(title.tmdbId)) return false;
      seen.add(title.tmdbId);
      return true;
    });
  }

  private answeredBy(providerId: number): Answered {
    const existing = this.answered.get(providerId);
    if (existing) return existing;
    const created: Answered = { themeIds: new Map(), titles: new Map(), keywords: new Map() };
    this.answered.set(providerId, created);
    return created;
  }
}
