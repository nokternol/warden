import type { Addition, AdditionTheme, WaitingFor } from '@contract/additions';
import type { ContentType, RefreshRecord } from '@contract/schemas';
import { MetadataProviderType } from '../../database/schema';
import { NotFoundError } from '../../kernel/errors';
import { getChildLogger } from '../../kernel/logger';
import { type Library, type LibraryCache, recordsFor } from '../media';
import type { ProviderFactory, ProviderSettingsService } from '../providers';
import type { AdditionsStore, StoredFoundTitle } from './additionsStore';
import { rankAdditions } from './rankAdditions';
import { heldTmdbIds, tasteTitlesOf } from './tasteTitles';
import { scoreThemes, type TasteTitle, themeKey } from './themeScores';

const log = getChildLogger('AdditionsReader');

export interface AdditionsReaderDeps {
  libraryCache: LibraryCache;
  additionsStore: AdditionsStore;
  providerSettingsService: ProviderSettingsService;
  providerFactory: ProviderFactory;
}

/** A title finder that is active, with the id and name the records name it by. */
type ActiveFinder = ReturnType<ProviderFactory['titleFindersOf']>[number];

/** One page of the additions, the refresh records behind them, and what they wait for. */
export interface AdditionsPage {
  data: Addition[];
  total: number;
  records: RefreshRecord[];
  waitingFor: WaitingFor;
  libraryVersion: number;
}

/** A found title as the list shows it: where it links, its poster, and the finder that found it. */
interface FoundEntry {
  title: StoredFoundTitle;
  link: string;
  poster?: string;
  finder: string;
}

/** A library load's ranked additions, with the found titles they came from. */
interface Ranking {
  entries: Map<number, FoundEntry>;
  ranked: ReturnType<typeof rankAdditions>;
}

/** A theme's evidence as the owner reads it. */
export interface ThemeAnswer {
  name: string;
  held: number;
  watched: number;
  viewers: number;
  titles: Array<{
    title: string;
    year?: number;
    playCount: number;
    viewers: Array<{ viewer: string; plays: number }>;
  }>;
}

/**
 * Answers the additions from what the library holds and what the title finders stored. It asks no
 * service: the finders are only asked for their page addresses, which they build without a request.
 */
export class AdditionsReader {
  /** The ranking of each library load, keyed by the load so each list reads it once. */
  private readonly rankings = new WeakMap<Library, Promise<Ranking>>();

  constructor(private readonly deps: AdditionsReaderDeps) {}

  /** The additions the library does not hold, strongest match first, one page at a time. */
  async list(
    contentType: 'movie',
    { limit, offset }: { limit: number; offset: number }
  ): Promise<AdditionsPage> {
    const library = await this.deps.libraryCache.read();
    const finders = await this.activeFinders();
    const records = [
      ...recordsFor(library, contentType),
      ...finders.map((f) => additionsRecord(library, f)),
    ];
    const taste = tasteTitlesOf(library);

    const waiting = (waitingFor: WaitingFor): AdditionsPage => ({
      data: [],
      total: 0,
      records,
      waitingFor,
      libraryVersion: library.version,
    });
    if (taste === undefined) return waiting('playHistory');
    if (finders.length === 0) return waiting('titleFinder');
    if (finders.every((f) => finderRecord(library, f)?.refreshedAt == null))
      return waiting('firstRun');

    const { entries, ranked } = await this.rankedOf(library, taste, finders, contentType);
    const data = ranked.slice(offset, offset + limit).flatMap((addition) => {
      const entry = entries.get(addition.tmdbId);
      if (!entry) return [];
      return [
        {
          tmdbId: addition.tmdbId,
          title: addition.title,
          year: addition.year,
          poster: entry.poster,
          finder: entry.finder,
          link: entry.link,
          themes: addition.themes.map(
            (theme): AdditionTheme => ({
              name: theme.name,
              held: theme.held,
              watched: theme.watched,
              viewers: theme.viewers,
            })
          ),
        },
      ];
    });
    return {
      data,
      total: ranked.length,
      records,
      waitingFor: null,
      libraryVersion: library.version,
    };
  }

  /**
   * The ranked additions of one loaded library, worked out once for all the pages of a list. A new
   * load of the library is a new key, so nothing stale is kept; a failed calculation is not kept.
   */
  private rankedOf(
    library: Library,
    taste: TasteTitle[],
    finders: ActiveFinder[],
    contentType: ContentType
  ): Promise<Ranking> {
    const known = this.rankings.get(library);
    if (known) return known;
    const ranking = this.rank(library, taste, finders, contentType);
    this.rankings.set(library, ranking);
    ranking.catch(() => this.rankings.delete(library));
    return ranking;
  }

  private async rank(
    library: Library,
    taste: TasteTitle[],
    finders: ActiveFinder[],
    contentType: ContentType
  ): Promise<Ranking> {
    const entries = await this.foundTitles(finders, contentType);
    const found = [...entries.values()].map((entry) => entry.title);
    const ranked = rankAdditions(found, scoreThemes(taste), heldTmdbIds(library));
    return { entries, ranked };
  }

  /** One theme's titles and who watched them, as the library's copy scores them. */
  async theme(name: string): Promise<ThemeAnswer> {
    const library = await this.deps.libraryCache.read();
    const taste = tasteTitlesOf(library);
    if (taste === undefined) throw new NotFoundError('No play history can be relied on');
    const theme = scoreThemes(taste).get(themeKey(name));
    if (theme === undefined) throw new NotFoundError(`No theme named ${name}`);
    const titles = [...theme.titles]
      .sort((a, b) => b.playCount - a.playCount || a.title.localeCompare(b.title))
      .map((title) => ({
        title: title.title,
        year: title.year,
        playCount: title.playCount,
        viewers: title.viewerPlays.map(({ viewer, plays }) => ({ viewer, plays })),
      }));
    return {
      name: theme.name,
      held: theme.held,
      watched: theme.watched,
      viewers: theme.viewers,
      titles,
    };
  }

  private async activeFinders(): Promise<ActiveFinder[]> {
    const rows = await this.deps.providerSettingsService.findActiveByTypes(
      Object.values(MetadataProviderType)
    );
    return this.deps.providerFactory.titleFindersOf(rows, log);
  }

  /** Every finder's stored titles keyed by TMDB id, each title once with its page address. */
  private async foundTitles(
    finders: ActiveFinder[],
    contentType: ContentType
  ): Promise<Map<number, FoundEntry>> {
    const entries = new Map<number, FoundEntry>();
    for (const finder of finders) {
      const answers = await this.deps.additionsStore.read(finder.providerId, 'movie');
      for (const title of answers.titles) {
        if (entries.has(title.tmdbId)) continue;
        const link = finder.provider.linkTo({ contentType, tmdbId: title.tmdbId });
        entries.set(title.tmdbId, {
          title,
          link,
          poster: title.poster,
          finder: finder.name,
        });
      }
    }
    return entries;
  }
}

/** A finder's own refresh record of the additions, if one was ever made. */
function finderRecord(library: Library, finder: ActiveFinder) {
  return library.records.find((r) => r.providerId === finder.providerId && r.kind === 'additions');
}

/** A finder's additions record, with neither time when its run never ran. */
function additionsRecord(library: Library, finder: ActiveFinder): RefreshRecord {
  const stored = finderRecord(library, finder);
  return {
    providerId: finder.providerId,
    provider: finder.name,
    kind: 'additions',
    refreshedAt: stored?.refreshedAt ?? null,
    failedAt: stored?.failedAt ?? null,
    error: stored?.error ?? null,
  };
}
