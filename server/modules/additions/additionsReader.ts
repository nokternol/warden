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
    });
    if (taste === undefined) return waiting('playHistory');
    if (finders.length === 0) return waiting('titleFinder');
    if (finders.some((f) => finderRecord(library, f)?.refreshedAt == null))
      return waiting('firstRun');

    const { found, linkOf } = await this.foundTitles(finders, contentType);
    const ranked = rankAdditions(found, scoreThemes(taste), heldTmdbIds(library));
    const data = ranked.slice(offset, offset + limit).map((addition) => ({
      tmdbId: addition.tmdbId,
      title: addition.title,
      year: addition.year,
      link: linkOf(addition.tmdbId),
      themes: addition.themes.map(
        (theme): AdditionTheme => ({
          name: theme.name,
          held: theme.held,
          watched: theme.watched,
          viewers: theme.viewers,
        })
      ),
    }));
    return { data, total: ranked.length, records, waitingFor: null };
  }

  /** One theme's titles and who watched them, as the library's copy scores them. */
  async theme(_contentType: 'movie', name: string): Promise<ThemeAnswer> {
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

  /** Every finder's stored titles, each title once, and the page address of each. */
  private async foundTitles(
    finders: ActiveFinder[],
    contentType: ContentType
  ): Promise<{ found: StoredFoundTitle[]; linkOf: (tmdbId: number) => string }> {
    const found = new Map<number, StoredFoundTitle>();
    const links = new Map<number, string>();
    for (const finder of finders) {
      const answers = await this.deps.additionsStore.read(finder.providerId, 'movie');
      for (const title of answers.titles) {
        if (found.has(title.tmdbId)) continue;
        found.set(title.tmdbId, title);
        links.set(title.tmdbId, finder.provider.linkTo({ contentType, tmdbId: title.tmdbId }));
      }
    }
    return {
      found: [...found.values()],
      linkOf: (tmdbId) => links.get(tmdbId) ?? '',
    };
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

export type { TasteTitle };
