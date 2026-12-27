import { MetadataProviderType } from '@server/database/schema';
import type { ReportedFacts, ViewerPlays } from '../facts';
import type { ActuatorTask, FactReporter, MediaActuator, ProviderTypeEntry } from '../roles';
import { actOnAll } from '../taskReport';
import type { TautulliHistoryPage, TautulliHistoryRow, TautulliResponse } from './answers/tautulli';
import { BaseProviderConnection } from './baseProviderConnection';
import { playHistoryFacts } from './factMapping';
import { readPaged } from './pagedRead';

/** A history row with its rating keys as text: Plex rating keys are text everywhere else in Warden. */
export type TautulliHistoryItem = Omit<
  TautulliHistoryRow,
  'rating_key' | 'grandparent_rating_key'
> & {
  rating_key: string;
  grandparent_rating_key?: string;
};

/** Plex rating keys are carried as text everywhere else in Warden, so they are matched as text. */
function toHistoryItem(row: TautulliHistoryRow): TautulliHistoryItem {
  const { grandparent_rating_key: grandparent, ...rest } = row;
  return {
    ...rest,
    rating_key: String(row.rating_key),
    ...(grandparent !== undefined && grandparent !== ''
      ? { grandparent_rating_key: String(grandparent) }
      : {}),
  };
}

/** How many items Tautulli returns per page of watch history. */
export const HISTORY_PAGE_SIZE = 1000;

/** Tautulli's `watched_status` for a view that passed its watched threshold (like Plex's). */
const FULLY_WATCHED = 1;

/**
 * A view that counts toward play count and last watched: fully watched, like Plex's threshold.
 * Tautulli answers with stored history only (`include_activity: 0`), so every row is stored.
 */
function isCompletedView(item: TautulliHistoryItem): boolean {
  return item.watched_status === FULLY_WATCHED;
}

interface ViewerTally {
  viewer: string;
  plays: number;
  stopped?: number;
}

interface TitleTally {
  playCount: number;
  lastPlayedUnix?: number;
  viewers: Map<string, ViewerTally>;
}

/**
 * Counts one completed view for its viewer, keyed by Tautulli's user id. The name is the one on
 * the viewer's latest view by when it stopped; a view with no stop time takes the place of an
 * earlier one that has none, so the later row wins.
 */
function addView(
  viewers: Map<string, ViewerTally>,
  item: TautulliHistoryItem
): Map<string, ViewerTally> {
  const id = String(item.user_id);
  const seen = viewers.get(id);
  const latest = seen === undefined || (item.stopped ?? -Infinity) >= (seen.stopped ?? -Infinity);
  const plays = (seen?.plays ?? 0) + 1;
  viewers.set(
    id,
    latest ? { viewer: item.user, plays, stopped: item.stopped } : { ...seen, plays }
  );
  return viewers;
}

/**
 * The viewers' plays in order of their Tautulli ids, so the stored value is stable. Each viewer is
 * named as `latest` names them, across every title, so a rename reads the same on each.
 */
function viewerPlaysOf(
  viewers: Map<string, ViewerTally>,
  latest: Map<string, ViewerTally>
): ViewerPlays[] {
  return [...viewers]
    .map(([viewerId, { plays }]) => ({
      viewerId,
      viewer: latest.get(viewerId)?.viewer ?? '',
      plays,
    }))
    .sort((a, b) => Number(a.viewerId) - Number(b.viewerId));
}

export class TautulliProvider
  extends BaseProviderConnection
  implements MediaActuator, FactReporter
{
  /** How this provider type is presented, reached and what it can do. */
  static readonly catalogueEntry = {
    label: 'Tautulli',
    apiKeyRequired: true,
    defaultPort: 8181,
    apiPath: '',
    capabilities: {
      addressedBy: 'plexRatingKey',
      providerKind: 'watchHistory',
      facts: { reports: ['playCount', 'lastWatchedAt', 'viewerPlays'] },
    },
  } as const satisfies ProviderTypeEntry;

  /** One call that needs the key, so a wrong key fails the test. */
  async testConnection(): Promise<void> {
    await this.client
      .get('api/v2', { searchParams: { ...this.baseParams, cmd: 'get_server_info' } })
      .json();
  }

  public readonly actuatorType = MetadataProviderType.TAUTULLI;

  public tasks(): ActuatorTask[] {
    return [
      {
        id: 'deleteWatchHistory',
        label: 'Delete watch history',
        destructive: true,
        affects: 'media',
        run: async (ids) => actOnAll(ids, () => this.deleteWatchHistory(ids.map(String))),
      },
    ];
  }

  private get baseParams() {
    return { apikey: this.provider.apiKey || '' };
  }

  private async command<T>(cmd: string, extra?: Record<string, string | number>): Promise<T> {
    const resp = await this.client
      .get('api/v2', { searchParams: { ...this.baseParams, cmd, ...extra } })
      .json<TautulliResponse<T>>();
    return resp.response.data;
  }

  /**
   * The play count, last play and each viewer's completed views Tautulli reports for each title,
   * by rating key. A view of an episode is a view of its show, which a series is matched by. The
   * play count is the sum of the viewers' plays, so the two cannot disagree.
   */
  async readReportedFacts(): Promise<Map<string, Partial<ReportedFacts>>> {
    const titles = new Map<string, TitleTally>();
    const latestByViewer = new Map<string, ViewerTally>();
    for (const item of await this.getHistory()) {
      if (!isCompletedView(item)) continue;
      addView(latestByViewer, item);
      const key =
        item.media_type === 'episode' && item.grandparent_rating_key
          ? item.grandparent_rating_key
          : item.rating_key;
      const tally = titles.get(key) ?? { playCount: 0, viewers: new Map<string, ViewerTally>() };
      const later =
        item.stopped !== undefined &&
        (tally.lastPlayedUnix === undefined || item.stopped > tally.lastPlayedUnix);
      titles.set(key, {
        playCount: tally.playCount + 1,
        lastPlayedUnix: later ? item.stopped : tally.lastPlayedUnix,
        viewers: addView(tally.viewers, item),
      });
    }
    return new Map(
      [...titles].map(([key, { playCount, lastPlayedUnix, viewers }]) => [
        key,
        {
          ...playHistoryFacts(playCount, lastPlayedUnix),
          viewerPlays: viewerPlaysOf(viewers, latestByViewer),
        },
      ])
    );
  }

  /**
   * Every play on record, oldest first, page by page. Asks for stored history only
   * (`include_activity: 0`), so a stream still playing is not counted.
   */
  public getHistory(): Promise<TautulliHistoryItem[]> {
    return this.readHistory({});
  }

  /** Every stored history row matching the filter, oldest first, page by page. */
  private readHistory(filter: Record<string, string | number>): Promise<TautulliHistoryItem[]> {
    return readPaged(
      HISTORY_PAGE_SIZE,
      async (start, size) => {
        const page = await this.command<TautulliHistoryPage>('get_history', {
          ...filter,
          start,
          length: size,
          include_activity: 0,
          order_column: 'date',
          order_dir: 'asc',
        });
        return { items: page.data.map(toHistoryItem), total: page.recordsFiltered };
      },
      (item) => item.row_id
    );
  }

  /**
   * Deletes every history row logged against the given Plex rating keys.
   * Tautulli logs history per played item, so a show's watch history lives on
   * its episodes — each key is looked up both directly (`rating_key`: movies,
   * episodes) and as a series (`grandparent_rating_key`: a show's episodes),
   * then all matched rows are deleted in one `delete_history` call.
   *
   * Lookups ask for `grouping: 0`: by default Tautulli merges the sessions of one
   * viewing (paused, resumed later) into a single row carrying only one of their ids,
   * so deleting grouped rows would leave the other sessions behind. Lookups ask for
   * stored history only (`include_activity: 0`), so a stream still playing is not returned.
   */
  public async deleteWatchHistory(ratingKeys: string[]): Promise<void> {
    const rowIds = new Set<number>();
    for (const key of ratingKeys) {
      for (const qualifier of ['rating_key', 'grandparent_rating_key'] as const) {
        const rows = await this.readHistory({ [qualifier]: key, grouping: 0 });
        for (const row of rows) rowIds.add(row.row_id);
      }
    }
    if (rowIds.size === 0) return;
    await this.command('delete_history', { row_ids: [...rowIds].sort((a, b) => a - b).join(',') });
  }
}
