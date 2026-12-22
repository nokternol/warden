import type { ContentType } from '@contract/schemas';
import { mediaIdentity, mediaItemPayload, mediaItems } from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { and, eq, isNotNull, isNull, ne, notInArray, or } from 'drizzle-orm';
import { yieldToEventLoop } from '../../kernel/yieldToEventLoop';
import { PRIMARY_ID, resolveGroup } from './groupResolver';
import { type ProviderListsData, storeProviderLists } from './providerLists';
import { failureMessage, recordRefreshed, recordRefreshFailed } from './providerRefresh';
import type {
  AddressColumn,
  JellyfinLinks,
  MovieSource,
  PlexLinks,
  SeriesSource,
  SetupLists,
  TitleLookup,
} from './roles';

const PLEX_CONTENT_TYPE: Record<string, ContentType> = { movie: 'movie', show: 'series' };
const JELLYFIN_CONTENT_TYPE: Record<string, ContentType> = { Movie: 'movie', Series: 'series' };

/** One item a media server lists, with the title ids the refresh matches it by. */
interface ListedItem {
  itemId: string;
  /** Undefined when the server's type is neither a film nor a series: matched in both. */
  contentType: ContentType | undefined;
  titleIds: ReadonlyArray<{ column: 'tmdbId' | 'tvdbId'; id: number }>;
}

/**
 * The ids an item names, in the order the refresh tries them: the primary id of its content type
 * first (see PRIMARY_ID), and TMDB first when the content type is unknown.
 */
function titleIdsOf(
  contentType: ContentType | undefined,
  ids: { tmdbIds: number[]; tvdbIds: number[] }
): ListedItem['titleIds'] {
  const primary = contentType ? PRIMARY_ID[contentType] : 'tmdbId';
  const columns: Array<'tmdbId' | 'tvdbId'> = [primary, primary === 'tmdbId' ? 'tvdbId' : 'tmdbId'];
  const listed = { tmdbId: ids.tmdbIds, tvdbId: ids.tvdbIds };
  return columns.flatMap((column) => listed[column].map((id) => ({ column, id })));
}

/** The pause between TVmaze lookups, unless the job is given another. */
const defaultDelay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * What one run reads. Every key is required: a role with no active instance is an empty list, and
 * a media server that is not active is `undefined`.
 */
interface Deps {
  db: DrizzleDb;
  /** One entry per active Radarr instance. Never collapsed to one. */
  movieSources: Array<{
    providerId: number;
    name: string;
    provider: Pick<MovieSource, 'getMovies'>;
  }>;
  /** One entry per active Sonarr instance. Never collapsed to one. */
  seriesSources: Array<{
    providerId: number;
    name: string;
    provider: Pick<SeriesSource, 'getSeries'>;
  }>;
  /** The active Plex server whose items titles link to. */
  plexSource: { providerId: number; name: string; provider: PlexLinks } | undefined;
  /** The active Jellyfin server whose items titles link to. */
  jellyfinSource: { providerId: number; name: string; provider: JellyfinLinks } | undefined;
  tvMazeLookup: TitleLookup;
  /** Waits between TVmaze lookups. */
  delay: (ms: number) => Promise<void>;
  /** One entry per active Radarr or Sonarr instance whose setup lists are kept. */
  listSources: Array<{ providerId: number; name: string; provider: SetupLists }>;
}

/** What a caller passes: every run dependency, and the TVmaze delay if not the real pause. */
type CatalogRefreshJobDeps = Omit<Deps, 'delay'> & Partial<Pick<Deps, 'delay'>>;

/** Whether a provider's answer is a list of records, each holding `key` with the expected type. */
function isListOf(answer: unknown, key: { field: string; type: 'number' | 'string' }): boolean {
  return (
    Array.isArray(answer) &&
    answer.every(
      (row) =>
        typeof row === 'object' &&
        row !== null &&
        (key.type === 'number'
          ? typeof (row as Record<string, unknown>)[key.field] === 'number'
          : typeof (row as Record<string, unknown>)[key.field] === 'string')
    )
  );
}

export class CatalogRefreshJob {
  private readonly failed: string[] = [];

  private readonly deps: Deps;

  constructor({ delay = defaultDelay, ...deps }: CatalogRefreshJobDeps) {
    this.deps = { ...deps, delay };
  }

  /** The providers this run could not refresh, each named once, in the order they first failed. */
  failedProviders(): string[] {
    return [...new Set(this.failed)];
  }

  /**
   * Reads one provider for one kind of its data. A failed read, or an answer that is not a list of
   * the records `key` names, is recorded and named among this run's failures, and answers undefined
   * so the caller keeps what it held; a successful read is recorded once the caller has stored it.
   */
  private async readProvider<T extends object>(
    source: { providerId: number; name: string },
    kind: 'catalog' | 'links',
    key: { field: string; type: 'number' | 'string' },
    read: () => Promise<T[]>
  ): Promise<T[] | undefined> {
    try {
      const answer: unknown = await read();
      if (!isListOf(answer, key)) {
        throw new Error(
          `Malformed answer: expected a list of records with a ${key.type} ${key.field}`
        );
      }
      return answer as T[];
    } catch (err) {
      this.failed.push(source.name);
      await recordRefreshFailed(this.deps.db, source.providerId, kind, failureMessage(err));
      return undefined;
    }
  }

  async runForPlex(): Promise<number> {
    const source = this.deps.plexSource;
    if (!source) return 0;
    const items = await this.readProvider(
      source,
      'links',
      { field: 'ratingKey', type: 'string' },
      () => source.provider.getAllItems()
    );
    if (!items) return 0;
    let changed = 0;
    for (const item of items) {
      await yieldToEventLoop();
      const contentType = item.type ? PLEX_CONTENT_TYPE[item.type] : undefined;
      const tmdbIds: number[] = [];
      const tvdbIds: number[] = [];
      for (const guid of item.Guid ?? []) {
        const tmdbMatch = guid.id.match(/^tmdb:\/\/(\d+)$/);
        const tvdbMatch = guid.id.match(/^tvdb:\/\/(\d+)$/);
        if (tmdbMatch) tmdbIds.push(Number.parseInt(tmdbMatch[1], 10));
        if (tvdbMatch) tvdbIds.push(Number.parseInt(tvdbMatch[1], 10));
      }
      changed += await this.stampIdentity('plexRatingKey', {
        itemId: item.ratingKey,
        contentType,
        titleIds: titleIdsOf(contentType, { tmdbIds, tvdbIds }),
      });
    }
    await this.clearLinksNotListed(
      'plexRatingKey',
      items.map((item) => item.ratingKey)
    );
    await recordRefreshed(this.deps.db, source.providerId, 'links');
    return changed;
  }

  /**
   * Clears a media server's id from every title whose item that server no longer lists: a
   * successful answer is the server's truth, so an id it does not list addresses nothing.
   */
  private async clearLinksNotListed(
    field: 'plexRatingKey' | 'jellyfinItemId',
    listed: string[]
  ): Promise<void> {
    const column = mediaIdentity[field];
    await this.deps.db
      .update(mediaIdentity)
      .set({ [field]: null })
      .where(and(isNotNull(column), notInArray(column, listed)));
  }

  /**
   * Links the item to the title its ids name. The first id in `titleIds` that names a title of the
   * item's content type decides, and only that id's titles are linked: an item is one title, so a
   * second id never links it to another. A title counts as named when it holds the id, even if its
   * link is already right, so a repeat refresh changes nothing. Scoped by content type when known,
   * since a TMDB movie id and a TMDB tv id with the same number are different titles. Only links
   * that differ are written. Returns rows actually changed.
   */
  private async stampIdentity(column: AddressColumn, item: ListedItem): Promise<number> {
    for (const titleId of item.titleIds) {
      const named = and(
        eq(mediaIdentity[titleId.column], titleId.id),
        item.contentType ? eq(mediaIdentity.contentType, item.contentType) : undefined
      );
      const [title] = await this.deps.db
        .select({ id: mediaIdentity.id })
        .from(mediaIdentity)
        .where(named)
        .limit(1);
      if (!title) continue;
      if (column === 'plexRatingKey') {
        const result = await this.deps.db
          .update(mediaIdentity)
          .set({ plexRatingKey: item.itemId })
          .where(
            and(
              named,
              or(isNull(mediaIdentity.plexRatingKey), ne(mediaIdentity.plexRatingKey, item.itemId))
            )
          );
        return result.rowsAffected;
      }
      const result = await this.deps.db
        .update(mediaIdentity)
        .set({ jellyfinItemId: item.itemId })
        .where(
          and(
            named,
            or(isNull(mediaIdentity.jellyfinItemId), ne(mediaIdentity.jellyfinItemId, item.itemId))
          )
        );
      return result.rowsAffected;
    }
    return 0;
  }

  async runForJellyfin(): Promise<number> {
    const source = this.deps.jellyfinSource;
    if (!source) return 0;
    const items = await this.readProvider(source, 'links', { field: 'Id', type: 'string' }, () =>
      source.provider.getAllItems()
    );
    if (!items) return 0;
    let changed = 0;
    for (const item of items) {
      await yieldToEventLoop();
      const contentType = item.Type ? JELLYFIN_CONTENT_TYPE[item.Type] : undefined;
      const tmdbId = Number.parseInt(item.ProviderIds?.Tmdb ?? '', 10);
      const tvdbId = Number.parseInt(item.ProviderIds?.Tvdb ?? '', 10);
      changed += await this.stampIdentity('jellyfinItemId', {
        itemId: item.Id,
        contentType,
        titleIds: titleIdsOf(contentType, {
          tmdbIds: Number.isNaN(tmdbId) ? [] : [tmdbId],
          tvdbIds: Number.isNaN(tvdbId) ? [] : [tvdbId],
        }),
      });
    }
    await this.clearLinksNotListed(
      'jellyfinItemId',
      items.map((item) => item.Id)
    );
    await recordRefreshed(this.deps.db, source.providerId, 'links');
    return changed;
  }

  /**
   * Stores each instance's setup lists. Each part is read on its own: a part that fails keeps its
   * last successful value and fails the instance's `lists` record, and the other parts update.
   */
  async runForLists(): Promise<number> {
    const sources = this.deps.listSources;
    for (const { providerId, name, provider } of sources) {
      const named = (rows: Array<{ id: number | string; name: string }>) =>
        rows.map(({ id, name }) => ({ id, name }));
      const reads: Array<[keyof ProviderListsData, () => Promise<unknown> | undefined]> = [
        [
          'tags',
          () => provider.getTags?.().then((rows) => rows.map(({ id, label }) => ({ id, label }))),
        ],
        ['qualityProfiles', () => provider.getProfiles?.().then(named)],
        [
          'rootFolders',
          () =>
            provider.getRootFolders?.().then((rows) => rows.map(({ id, path }) => ({ id, path }))),
        ],
        ['languageProfiles', () => provider.getLanguageProfiles?.().then(named)],
        ['collections', () => provider.getCollections?.().then(named)],
      ];
      const parts: Record<string, unknown> = {};
      const errors: string[] = [];
      for (const [part, read] of reads) {
        try {
          const pending = read();
          if (!pending) continue;
          parts[part] = await pending;
        } catch (err) {
          errors.push(failureMessage(err));
        }
      }
      await storeProviderLists(this.deps.db, providerId, parts as ProviderListsData);
      if (errors.length > 0) {
        this.failed.push(name);
        await recordRefreshFailed(this.deps.db, providerId, 'lists', errors.join('; '));
      } else {
        await recordRefreshed(this.deps.db, providerId, 'lists');
      }
    }
    return sources.length;
  }

  async runForSeries(): Promise<number> {
    const sources = this.deps.seriesSources;
    if (sources.length === 0) return 0;

    let total = 0;
    let firstTVMazeCall = true;
    for (const source of sources) {
      const { providerId, provider } = source;
      const series = await this.readProvider(
        source,
        'catalog',
        { field: 'id', type: 'number' },
        () => provider.getSeries()
      );
      if (!series) continue;
      const now = Math.floor(Date.now() / 1000);
      const fetchedExternalIds: number[] = [];
      for (const s of series) {
        await yieldToEventLoop();
        const identityId = await resolveGroup(this.deps.db, 'series', {
          tvdbId: s.tvdbId,
          tmdbId: s.tmdbId,
          imdbId: s.imdbId,
          tvMazeId: s.tvMazeId,
          title: s.title,
          year: s.year,
        });
        await this.upsertMediaItem(providerId, s.id, identityId, now, s);
        fetchedExternalIds.push(s.id);

        if (!s.tvMazeId && s.tvdbId) {
          if (!firstTVMazeCall) {
            await this.deps.delay(500);
          }
          firstTVMazeCall = false;
          const result = await this.deps.tvMazeLookup.lookupByTvdbId(s.tvdbId);
          if (result) {
            await this.deps.db
              .update(mediaIdentity)
              .set({ tvMazeId: result.id })
              .where(and(eq(mediaIdentity.id, identityId), isNull(mediaIdentity.tvMazeId)));
          }
        }
      }
      await this.markItemsLeftSource(providerId, fetchedExternalIds);
      await recordRefreshed(this.deps.db, providerId, 'catalog');
      total += series.length;
    }

    await this.sweepOrphanGroups();
    return total;
  }

  async runForMovies(): Promise<number> {
    const sources = this.deps.movieSources;
    if (sources.length === 0) return 0;

    let total = 0;
    for (const source of sources) {
      const { providerId, provider } = source;
      const movies = await this.readProvider(
        source,
        'catalog',
        { field: 'id', type: 'number' },
        () => provider.getMovies()
      );
      if (!movies) continue;
      const now = Math.floor(Date.now() / 1000);
      const fetchedExternalIds: number[] = [];
      for (const movie of movies) {
        await yieldToEventLoop();
        const identityId = await resolveGroup(this.deps.db, 'movie', {
          tmdbId: movie.tmdbId,
          imdbId: movie.imdbId,
          title: movie.title,
          year: movie.year,
        });
        await this.upsertMediaItem(providerId, movie.id, identityId, now, movie);
        fetchedExternalIds.push(movie.id);
      }
      await this.markItemsLeftSource(providerId, fetchedExternalIds);
      await recordRefreshed(this.deps.db, providerId, 'catalog');
      total += movies.length;
    }

    await this.sweepOrphanGroups();
    return total;
  }

  /**
   * Upsert a `media_item` row for one instance's copy, keyed `(providerId, externalId)`, and store
   * the provider's record of it as the copy's payload. The instance lists the item, so any deleted
   * mark from an earlier absence clears.
   */
  private async upsertMediaItem(
    providerId: number,
    externalId: number,
    mediaIdentityId: number,
    resolvedAt: number,
    record: unknown
  ): Promise<void> {
    const [{ id }] = await this.deps.db
      .insert(mediaItems)
      .values({ providerId, externalId, mediaIdentityId, resolvedAt })
      .onConflictDoUpdate({
        target: [mediaItems.providerId, mediaItems.externalId],
        set: { mediaIdentityId, resolvedAt, deleted: false },
      })
      .returning({ id: mediaItems.id });
    const data = JSON.stringify(record);
    await this.deps.db
      .insert(mediaItemPayload)
      .values({ mediaItemId: id, data })
      .onConflictDoUpdate({ target: mediaItemPayload.mediaItemId, set: { data } });
  }

  /**
   * Soft-deletes this instance's `media_item` rows whose externalId is no longer in its fetched
   * set; a successful empty answer removes them all, since Warden believes what a provider answers.
   * The row stays so run history still resolves its title.
   */
  private async markItemsLeftSource(
    providerId: number,
    fetchedExternalIds: number[]
  ): Promise<void> {
    await this.deps.db
      .update(mediaItems)
      .set({ deleted: true })
      .where(
        and(
          eq(mediaItems.providerId, providerId),
          notInArray(mediaItems.externalId, fetchedExternalIds)
        )
      );
  }

  /**
   * Delete groups left with zero `media_item` rows — enrichment cascades. A
   * deleted copy still holds its group, so a removed title keeps its name in
   * run history; a group empties only when its copies' provider is deleted.
   */
  private async sweepOrphanGroups(): Promise<void> {
    const remaining = await this.deps.db
      .selectDistinct({ id: mediaItems.mediaIdentityId })
      .from(mediaItems);
    const remainingIds = remaining.map((r) => r.id);
    await this.deps.db
      .delete(mediaIdentity)
      .where(remainingIds.length > 0 ? notInArray(mediaIdentity.id, remainingIds) : undefined);
  }
}
