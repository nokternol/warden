import type { Sort } from '@contract/media';
import type { ContentType, Filter } from '@contract/schemas';
import { api } from '@server/kernel/api';
import type { KernelCradle } from '@server/kernel/container';
import { getChildLogger } from '@server/kernel/logger';
import type { ProvidersCradle } from '@server/modules/providers';
import { filterAnswer, findingsFor } from './filterReadiness';
import type { CopyRecord } from './libraryCache';
import { paginateItems } from './media.pagination';
import type { MediaCradle } from './media.registrations';
import { sortMedia } from './media.sort';
import type { SelectedTitle } from './mediaQueryEngine';
import { resetMediaData } from './mediaReset';
import { sourceOwnership } from './mediaSourceFactory';

const log = getChildLogger('MediaProcedures');

// ─── Handler-local helpers ────────────────────────────────────────────────────

/** How a browse page is ordered and which slice of the matches it holds. */
interface BrowseView {
  sort: Sort;
  page: number;
  pageSize: number;
}

/** Whether a copy's record counts as held: a movie has its file, a series is monitored. */
const SORT_FLAG: { [C in ContentType]: (record: CopyRecord[C]) => boolean } = {
  movie: (record) => record.hasFile,
  series: (record) => record.monitored,
};

/**
 * The selected titles as browse rows in `sort` order. Each title is placed and shown by its first
 * copy, in that order, that alone meets the filters, or its first copy in that order when none
 * does; its copy count is every copy.
 */
function titleRows<C extends ContentType>(
  selected: SelectedTitle<C>[],
  sort: Sort,
  contentType: C
): Array<CopyRecord[C] & { sourceCount: number; sourceProviderIds: number[] }> {
  const representable = selected.flatMap((title) =>
    (title.met.length > 0 ? title.met : title.copies).map((copy) => {
      const { title: name, sortTitle, year } = copy.record;
      return { selected: title, copy, title: name, sortTitle, year };
    })
  );
  const sorted = sortMedia(representable, sort, ({ copy }) => SORT_FLAG[contentType](copy.record));
  const shown = new Set<SelectedTitle<C>>();
  return sorted.flatMap(({ selected: title, copy }) => {
    if (shown.has(title)) return [];
    shown.add(title);
    return [
      {
        ...copy.record,
        // The page does not show these, and a large library's keywords and viewers would weigh on
        // every answer; they are read where they are used.
        keywords: undefined,
        viewerPlays: undefined,
        sourceCount: title.copies.length,
        sourceProviderIds: title.copies.map((c) => c.providerId),
      },
    ];
  });
}

export function createMediaProcedures(
  cradle: Pick<MediaCradle, 'mediaQueryEngine' | 'filterReadiness' | 'libraryCache'> &
    Pick<ProvidersCradle, 'providerSettingsService'> &
    Pick<KernelCradle, 'eventBus' | 'db'>
) {
  const { providerSettingsService, mediaQueryEngine } = cradle;

  /** Why the page's filters may not select what they describe, and what the page does about it. */
  async function readiness(filters: Filter[], contentType: ContentType) {
    const findings = findingsFor(await cradle.filterReadiness.readInputs(), {
      contentType,
      filters,
    });
    return { findings, mediaPage: filterAnswer(findings).mediaPage };
  }

  /** One page of the titles of `contentType` that `filters` select. */
  async function browse<C extends ContentType>(
    contentType: C,
    filters: Filter[],
    view: BrowseView
  ) {
    const { library, copies, records } = await cradle.libraryCache.contentOf(contentType);
    const selected = mediaQueryEngine.select(copies, {
      contentType,
      include: [filters],
      exclude: [],
    });
    const rows = titleRows<C>(selected, view.sort, contentType);
    return {
      ...paginateItems(rows, { page: view.page, pageSize: view.pageSize }),
      records,
      libraryVersion: library.version,
      ...(await readiness(filters, contentType)),
    };
  }

  const procedures = {
    browse: {
      movie: api.media.browse.movie.handler(({ input: { filters = [], ...view } }) =>
        browse('movie', filters, view)
      ),
      series: api.media.browse.series.handler(({ input: { filters = [], ...view } }) =>
        browse('series', filters, view)
      ),
    },

    sources: api.media.sources.handler(async () => {
      const providers = await providerSettingsService.list();
      return sourceOwnership(providers.filter((p) => p.isActive));
    }),

    reset: api.media.reset.handler(async () => {
      const result = await resetMediaData(cradle.db);
      log.warn('Media data reset', { deletedIdentities: result.deletedIdentities });
      cradle.eventBus.emit('media:changed', {});
      return result;
    }),
  };

  return { procedures };
}
