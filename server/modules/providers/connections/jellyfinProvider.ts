import { MetadataProviderType } from '@server/database/schema';
import type { ReportedFacts } from '../facts';
import {
  type ActuatorTask,
  type FactReporter,
  type MediaActuator,
  type ProviderTypeEntry,
  requireParameter,
} from '../roles';
import { actOnBatches, actOnEach, type TaskReport } from '../taskReport';
import type { JellyfinItem, JellyfinItemsAnswer } from './answers/jellyfin';
import { BaseProviderConnection } from './baseProviderConnection';
import { defined, playHistoryFacts } from './factMapping';
import { readPaged } from './pagedRead';

/** How many items Jellyfin returns per page. */
export const JELLYFIN_PAGE_SIZE = 500;

/**
 * Most titles in one collection request. Jellyfin takes their ids in the address, and its web
 * server refuses a request line over 8,192 characters: 100 ids take about 3,500.
 */
const COLLECTION_BATCH_SIZE = 100;

/** Per-user watch/favorite state — only present when fetched via a user-scoped
 *  endpoint (`Users/{userId}/Items`), which is why `getAllItems` uses that route
 *  rather than the generic `/Items` one. Scoped to the single configured Jellyfin
 *  user per instance (today's one-user-per-instance model). */
/**
 * Discrete resolution tier from a video stream's pixel height, matching Plex's `videoResolution`
 * convention ("1080"), since Jellyfin reports raw Width/Height rather than a tier label.
 */
function resolutionTier(height: number | undefined): string | undefined {
  if (height === undefined) return undefined;
  if (height >= 2160) return '2160';
  if (height >= 1080) return '1080';
  if (height >= 720) return '720';
  return 'sd';
}

const TICKS_PER_MINUTE = 10_000 * 60_000;

/**
 * What Jellyfin reports about one item, from its own fields, its user data and its primary file
 * (first MediaSources entry). Without a play count, `Played` counts as one play.
 */
function reportedFactsOf(item: JellyfinItem): Partial<ReportedFacts> {
  const userData = item.UserData;
  const source = item.MediaSources?.[0];
  const streams = source?.MediaStreams ?? [];
  const video = streams.find((s) => s.Type === 'Video');
  const lastPlayed = userData?.LastPlayedDate;
  return {
    ...playHistoryFacts(
      userData?.PlayCount ?? (userData?.Played ? 1 : 0),
      lastPlayed ? Date.parse(lastPlayed) / 1000 : undefined
    ),
    ...defined({
      addedToMediaServerAt: item.DateCreated,
      studio: item.Studios?.[0]?.Name,
      runtimeMinutes:
        item.RunTimeTicks !== undefined
          ? Math.round(item.RunTimeTicks / TICKS_PER_MINUTE)
          : undefined,
      fileSizeBytes: source?.Size,
      releaseDate: item.PremiereDate,
      fileContainer: source?.Container,
      videoCodec: video?.Codec,
      audioCodec: streams.find((s) => s.Type === 'Audio')?.Codec,
      fileResolution: resolutionTier(video?.Height),
      labels: item.Tags && item.Tags.length > 0 ? item.Tags : undefined,
      isFavorite: userData?.IsFavorite,
    }),
  };
}

export class JellyfinProvider
  extends BaseProviderConnection
  implements MediaActuator, FactReporter
{
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'Jellyfin',
    apiKeyRequired: true,
    defaultPort: 8096,
    apiPath: '',
    capabilities: {
      mediaServer: 'jellyfinItemId',
      setupLists: true,
      facts: {
        reports: [
          'playCount',
          'lastWatchedAt',
          'addedToMediaServerAt',
          'studio',
          'runtimeMinutes',
          'fileSizeBytes',
          'releaseDate',
          'fileContainer',
          'videoCodec',
          'audioCodec',
          'fileResolution',
          'labels',
          'isFavorite',
        ],
      },
    },
  } as const satisfies ProviderTypeEntry;

  /** One call that needs the key, so a wrong key fails the test. */
  async testConnection(): Promise<void> {
    await this.client.get('System/Info', { headers: this.authHeader }).json();
  }

  public readonly actuatorType = MetadataProviderType.JELLYFIN;

  public tasks(): ActuatorTask[] {
    return [
      {
        id: 'deleteItem',
        label: 'Delete item',
        destructive: true,
        affects: 'media',
        run: async (ids) => this.deleteItems(ids.map(String)),
      },
      {
        id: 'refreshMetadata',
        label: 'Refresh metadata',
        destructive: false,
        affects: 'media',
        run: async (ids) => this.refreshMetadata(ids.map(String)),
      },
      {
        id: 'markPlayed',
        label: 'Mark as played',
        destructive: false,
        affects: 'media',
        run: async (ids) => this.markPlayed(ids.map(String)),
      },
      {
        id: 'markUnplayed',
        label: 'Mark as unplayed',
        destructive: false,
        affects: 'media',
        run: async (ids) => this.markUnplayed(ids.map(String)),
      },
      {
        id: 'addToCollection',
        label: 'Add to collection',
        destructive: false,
        affects: 'media',
        parameter: { type: 'select', label: 'Collection', optionsRoute: 'collections' },
        run: async (ids, parameterValue) => {
          const collection = requireParameter('addToCollection', parameterValue);
          return actOnBatches(ids, COLLECTION_BATCH_SIZE, (batch) =>
            this.addToCollection(batch.map(String), collection)
          );
        },
      },
      {
        id: 'removeFromCollection',
        label: 'Remove from collection',
        destructive: false,
        affects: 'media',
        parameter: { type: 'select', label: 'Collection', optionsRoute: 'collections' },
        run: async (ids, parameterValue) => {
          const collection = requireParameter('removeFromCollection', parameterValue);
          return actOnBatches(ids, COLLECTION_BATCH_SIZE, (batch) =>
            this.removeFromCollection(batch.map(String), collection)
          );
        },
      },
    ];
  }

  private get authHeader() {
    return { 'X-Emby-Authorization': `MediaBrowser Token="${this.provider.apiKey}"` };
  }

  private get userId(): string {
    const userId = this.provider.settings?.userId;
    return typeof userId === 'string' ? userId : '';
  }

  /** Every movie and series in the server's libraries, with their external-id maps
   *  and enrichment-relevant fields. User-scoped (`Users/{userId}/Items`, not the
   *  generic `/Items` route) so the response carries per-user `UserData`
   *  (`IsFavorite`/`PlayCount`/`LastPlayedDate`/`Played`) for the configured user. */
  /** The facts Jellyfin reports about every item in its libraries, by item id. */
  async readReportedFacts(): Promise<Map<string, Partial<ReportedFacts>>> {
    const items = await this.getAllItems();
    return new Map(items.map((item) => [item.Id, reportedFactsOf(item)]));
  }

  public async getAllItems(): Promise<JellyfinItem[]> {
    return this.readItems({
      recursive: 'true',
      fields:
        'ProviderIds,Genres,OfficialRating,Studios,RunTimeTicks,MediaSources,PremiereDate,DateCreated,Tags',
      includeItemTypes: 'Movie,Series',
    });
  }

  /** Every collection the configured user can see, by id and name. */
  public async getCollections(): Promise<Array<{ id: string; name: string }>> {
    const items = await this.readItems({ recursive: 'true', includeItemTypes: 'BoxSet' });
    return items.map((item) => ({ id: item.Id, name: item.Name }));
  }

  /** Every item the query matches, oldest first, page by page. */
  private readItems(query: Record<string, string>): Promise<JellyfinItem[]> {
    return readPaged(
      JELLYFIN_PAGE_SIZE,
      async (start, size) => {
        const resp = await this.client
          .get(`Users/${this.userId}/Items`, {
            headers: this.authHeader,
            searchParams: {
              ...query,
              StartIndex: String(start),
              Limit: String(size),
              SortBy: 'DateCreated,SortName',
              SortOrder: 'Ascending',
            },
          })
          .json<JellyfinItemsAnswer>();
        return { items: resp.Items, total: resp.TotalRecordCount };
      },
      (item) => item.Id
    );
  }

  public async deleteItems(itemIds: string[]): Promise<TaskReport> {
    return actOnEach(itemIds, (id) =>
      this.client.delete(`Items/${id}`, { notFoundIsAnswer: true, headers: this.authHeader })
    );
  }

  public async refreshMetadata(itemIds: string[]): Promise<TaskReport> {
    return actOnEach(itemIds, (id) =>
      this.client.post(`Items/${id}/Refresh`, {
        headers: this.authHeader,
        searchParams: { metadataRefreshMode: 'FullRefresh', imageRefreshMode: 'FullRefresh' },
      })
    );
  }

  public async markPlayed(itemIds: string[]): Promise<TaskReport> {
    return actOnEach(itemIds, (id) =>
      this.client.post(`UserPlayedItems/${id}`, {
        headers: this.authHeader,
        searchParams: { userId: this.userId },
      })
    );
  }

  public async markUnplayed(itemIds: string[]): Promise<TaskReport> {
    return actOnEach(itemIds, (id) =>
      this.client.delete(`UserPlayedItems/${id}`, {
        headers: this.authHeader,
        searchParams: { userId: this.userId },
      })
    );
  }

  public async addToCollection(itemIds: string[], collectionId: string): Promise<void> {
    await this.client.post(`Collections/${collectionId}/Items`, {
      headers: this.authHeader,
      searchParams: { ids: itemIds.join(',') },
    });
  }

  /** Natural counterpart to addToCollection — same external-collection-id shape. */
  public async removeFromCollection(itemIds: string[], collectionId: string): Promise<void> {
    await this.client.delete(`Collections/${collectionId}/Items`, {
      headers: this.authHeader,
      searchParams: { ids: itemIds.join(',') },
    });
  }
}
