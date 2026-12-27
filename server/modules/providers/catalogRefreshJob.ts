import type { ContentType } from '@contract/schemas';
import { mediaIdentity, mediaItemPayload, mediaItems } from '@server/database/schema';
import type { DrizzleDb } from '@server/kernel/db';
import { and, eq, isNull, notInArray } from 'drizzle-orm';
import { yieldToEventLoop } from '../../kernel/yieldToEventLoop';
import { ProviderCallFailure } from './connections/providerCallFailure';
import { PRIMARY_ID, resolveGroup } from './groupResolver';
import { type ProviderListsData, storeProviderLists } from './providerLists';
import {
  failureMessage,
  type RefreshKind,
  recordRefreshed,
  recordRefreshFailed,
} from './providerRefresh';
import type { SameServer } from './providerSettingsService';
import { RefreshAttempts, type RefreshedProvider } from './refreshAttempts';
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

/**
 * The titles an item names: the titles `holding` returns for the first of its ids that names any.
 * An item is one title, so a second id never adds another.
 */
function titlesNamedBy<T>(
  item: ListedItem,
  holding: (
    contentType: ContentType | undefined,
    column: 'tmdbId' | 'tvdbId',
    id: number
  ) => readonly T[]
): readonly T[] {
  for (const titleId of item.titleIds) {
    const named = holding(item.contentType, titleId.column, titleId.id);
    if (named.length > 0) return named;
  }
  return [];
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
  /**
   * Whether a provider still is the server it was when this run began. A write that belongs to a
   * provider is made only while it holds; a provider that changed is stored nothing from.
   */
  isSameServer: SameServer;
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
  private readonly attempts = new RefreshAttempts();

  private readonly deps: Deps;

  /** False once TVmaze fails in this run: no further lookups are made until the next run. */
  private tvMazeReachable = true;

  /** How many TVmaze lookups this run has made, so the pause falls between them only. */
  private tvMazeCalls = 0;

  constructor({ delay = defaultDelay, ...deps }: CatalogRefreshJobDeps) {
    this.deps = { ...deps, delay };
  }

  /** The providers this run could not refresh, each named once, in the order they first failed. */
  failedProviders(): string[] {
    return this.attempts.failedProviders();
  }

  /** Whether a failed read may succeed in another attempt. */
  mayRecover(): boolean {
    return this.attempts.mayRecover();
  }

  /** From now on, reads only what the last attempt left to recover. */
  beginNextAttempt(): void {
    this.attempts.beginNext();
  }

  /** Whether the provider still is the server this run began with; forgets its failures if not. */
  private isSameServer(providerId: number): boolean {
    const same = this.deps.isSameServer(providerId);
    if (!same) this.attempts.forget(providerId);
    return same;
  }

  /** The sources this attempt reads for one kind of data. */
  private dueOf<S extends RefreshedProvider>(sources: readonly S[], kind: RefreshKind): S[] {
    return sources.filter(
      ({ providerId }) => this.attempts.isDue(providerId, kind) && this.isSameServer(providerId)
    );
  }

  /** Records that one kind of a provider's data was read and stored. */
  private async refreshed(providerId: number, kind: RefreshKind): Promise<void> {
    await recordRefreshed(this.deps.db, providerId, kind);
    this.attempts.succeeded(providerId, kind);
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
      if (!this.isSameServer(source.providerId)) return undefined;
      if (!isListOf(answer, key)) {
        throw new Error(
          `Malformed answer: expected a list of records with a ${key.type} ${key.field}`
        );
      }
      return answer as T[];
    } catch (err) {
      if (!this.isSameServer(source.providerId)) return undefined;
      this.attempts.failed(source, kind, err);
      await recordRefreshFailed(this.deps.db, source.providerId, kind, failureMessage(err));
      return undefined;
    }
  }

  async runForPlex(): Promise<number> {
    const [source] = this.dueOf(this.deps.plexSource ? [this.deps.plexSource] : [], 'links');
    if (!source) return 0;
    const items = await this.readProvider(
      source,
      'links',
      { field: 'ratingKey', type: 'string' },
      () => source.provider.getAllItems()
    );
    if (!items) return 0;
    const listed: ListedItem[] = [];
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
      listed.push({
        itemId: item.ratingKey,
        contentType,
        titleIds: titleIdsOf(contentType, { tmdbIds, tvdbIds }),
      });
    }
    const changed = await this.stampIdentity(source.providerId, 'plexRatingKey', listed);
    if (!this.isSameServer(source.providerId)) return 0;
    await this.refreshed(source.providerId, 'links');
    return changed;
  }

  /**
   * Makes `column` hold exactly what `items` say: each item links to the title its ids name, and
   * every other title's link is cleared, since a successful answer is the server's truth. The last
   * item listed that names a title is the one it links to. Only links that differ are written, all
   * in one batch, so a refused write leaves every link as it was.
   * Returns how many titles gained an id they did not hold.
   */
  private async stampIdentity(
    providerId: number,
    column: AddressColumn,
    items: readonly ListedItem[]
  ): Promise<number> {
    const titles = await this.deps.db
      .select({
        id: mediaIdentity.id,
        contentType: mediaIdentity.contentType,
        tmdbId: mediaIdentity.tmdbId,
        tvdbId: mediaIdentity.tvdbId,
        plexRatingKey: mediaIdentity.plexRatingKey,
        jellyfinItemId: mediaIdentity.jellyfinItemId,
      })
      .from(mediaIdentity);
    const holders = new Map<string, Array<(typeof titles)[number]>>();
    for (const title of titles) {
      for (const column of ['tmdbId', 'tvdbId'] as const) {
        const id = title[column];
        if (id === null) continue;
        const key = `${column}:${id}`;
        holders.set(key, [...(holders.get(key) ?? []), title]);
      }
    }
    const holding = (
      contentType: ContentType | undefined,
      column: 'tmdbId' | 'tvdbId',
      id: number
    ) =>
      (holders.get(`${column}:${id}`) ?? []).filter(
        (title) => contentType === undefined || title.contentType === contentType
      );
    const itemOf = new Map<number, string>();
    for (const item of items) {
      await yieldToEventLoop();
      for (const title of titlesNamedBy(item, holding)) itemOf.set(title.id, item.itemId);
    }
    const writes: Array<{
      id: number;
      link: { plexRatingKey: string | null } | { jellyfinItemId: string | null };
    }> = [];
    let gained = 0;
    for (const title of titles) {
      await yieldToEventLoop();
      const current = column === 'plexRatingKey' ? title.plexRatingKey : title.jellyfinItemId;
      const next = itemOf.get(title.id) ?? null;
      if (next === current) continue;
      const link = column === 'plexRatingKey' ? { plexRatingKey: next } : { jellyfinItemId: next };
      writes.push({ id: title.id, link });
      if (next !== null) gained++;
    }
    const statements = [];
    for (const write of writes) {
      await yieldToEventLoop();
      statements.push(
        this.deps.db.update(mediaIdentity).set(write.link).where(eq(mediaIdentity.id, write.id))
      );
    }
    const [first, ...rest] = statements;
    if (!this.isSameServer(providerId)) return 0;
    if (first) await this.deps.db.batch([first, ...rest]);
    return gained;
  }

  async runForJellyfin(): Promise<number> {
    const [source] = this.dueOf(
      this.deps.jellyfinSource ? [this.deps.jellyfinSource] : [],
      'links'
    );
    if (!source) return 0;
    const items = await this.readProvider(source, 'links', { field: 'Id', type: 'string' }, () =>
      source.provider.getAllItems()
    );
    if (!items) return 0;
    const listed: ListedItem[] = [];
    for (const item of items) {
      await yieldToEventLoop();
      const contentType = item.Type ? JELLYFIN_CONTENT_TYPE[item.Type] : undefined;
      const tmdbId = Number.parseInt(item.ProviderIds?.Tmdb ?? '', 10);
      const tvdbId = Number.parseInt(item.ProviderIds?.Tvdb ?? '', 10);
      listed.push({
        itemId: item.Id,
        contentType,
        titleIds: titleIdsOf(contentType, {
          tmdbIds: Number.isNaN(tmdbId) ? [] : [tmdbId],
          tvdbIds: Number.isNaN(tvdbId) ? [] : [tvdbId],
        }),
      });
    }
    const changed = await this.stampIdentity(source.providerId, 'jellyfinItemId', listed);
    if (!this.isSameServer(source.providerId)) return 0;
    await this.refreshed(source.providerId, 'links');
    return changed;
  }

  /**
   * Stores each instance's setup lists. Each part is read on its own: a part that fails keeps its
   * last successful value and fails the instance's `lists` record, and the other parts update.
   */
  async runForLists(): Promise<number> {
    const sources = this.dueOf(this.deps.listSources, 'lists');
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
      const errors: unknown[] = [];
      for (const [part, read] of reads) {
        try {
          const pending = read();
          if (!pending) continue;
          parts[part] = await pending;
        } catch (err) {
          errors.push(err);
        }
      }
      await storeProviderLists(this.deps.db, providerId, parts as ProviderListsData, () =>
        this.isSameServer(providerId)
      );
      if (!this.isSameServer(providerId)) continue;
      if (errors.length > 0) {
        const passing = errors.find((err) => err instanceof ProviderCallFailure && err.mayPass);
        this.attempts.failed({ providerId, name }, 'lists', passing ?? errors[0]);
        const reasons = errors.map(failureMessage).join('; ');
        await recordRefreshFailed(this.deps.db, providerId, 'lists', reasons);
      } else {
        await this.refreshed(providerId, 'lists');
      }
    }
    return sources.length;
  }

  async runForSeries(): Promise<number> {
    const sources = this.dueOf(this.deps.seriesSources, 'catalog');
    if (sources.length === 0) return 0;

    let total = 0;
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
        if (!this.isSameServer(providerId)) break;
        const identityId = await resolveGroup(this.deps.db, 'series', {
          tvdbId: s.tvdbId,
          tmdbId: s.tmdbId,
          imdbId: s.imdbId,
          tvMazeId: s.tvMazeId,
          title: s.title,
          year: s.year,
        });
        if (!this.isSameServer(providerId)) break;
        await this.upsertMediaItem(providerId, s.id, identityId, now, s);
        fetchedExternalIds.push(s.id);

        if (!s.tvMazeId && s.tvdbId) await this.matchTvMaze(identityId, s.tvdbId);
      }
      if (!this.isSameServer(providerId)) continue;
      await this.markItemsLeftSource(providerId, fetchedExternalIds);
      if (!this.isSameServer(providerId)) continue;
      await this.refreshed(providerId, 'catalog');
      total += series.length;
    }

    await this.sweepOrphanGroups();
    return total;
  }

  async runForMovies(): Promise<number> {
    const sources = this.dueOf(this.deps.movieSources, 'catalog');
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
        if (!this.isSameServer(providerId)) break;
        const identityId = await resolveGroup(this.deps.db, 'movie', {
          tmdbId: movie.tmdbId,
          imdbId: movie.imdbId,
          title: movie.title,
          year: movie.year,
        });
        if (!this.isSameServer(providerId)) break;
        await this.upsertMediaItem(providerId, movie.id, identityId, now, movie);
        fetchedExternalIds.push(movie.id);
      }
      if (!this.isSameServer(providerId)) continue;
      await this.markItemsLeftSource(providerId, fetchedExternalIds);
      if (!this.isSameServer(providerId)) continue;
      await this.refreshed(providerId, 'catalog');
      total += movies.length;
    }

    await this.sweepOrphanGroups();
    return total;
  }

  /**
   * Links a title to its TVmaze show by TVDB id. A TVmaze failure is not a provider failure: the
   * title stays unlinked, and this run asks TVmaze nothing more.
   */
  private async matchTvMaze(identityId: number, tvdbId: number): Promise<void> {
    if (!this.tvMazeReachable) return;
    if (this.tvMazeCalls > 0) await this.deps.delay(500);
    this.tvMazeCalls++;
    let result: { id: number } | null;
    try {
      result = await this.deps.tvMazeLookup.lookupByTvdbId(tvdbId);
    } catch {
      this.tvMazeReachable = false;
      return;
    }
    if (!result) return;
    await this.deps.db
      .update(mediaIdentity)
      .set({ tvMazeId: result.id })
      .where(and(eq(mediaIdentity.id, identityId), isNull(mediaIdentity.tvMazeId)));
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
