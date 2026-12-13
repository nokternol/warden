import type { Sort } from '@contract/media';
import type { ContentType } from '@contract/schemas';
import type { MetadataProviderType } from '@server/database/schema';
import { api } from '@server/kernel/api';
import type { KernelCradle } from '@server/kernel/container';
import { getChildLogger } from '@server/kernel/logger';
import {
  type ProviderListsData,
  type ProvidersCradle,
  type RadarrMovie,
  SOURCE_OWNER,
  type SonarrSeries,
} from '@server/modules/providers';
import type { ReportedFacts } from '../providers';
import { filterAnswer, findingsFor } from './filterReadiness';
import type { CopyRecord, Library, LibraryCopy } from './libraryCache';
import { paginateItems } from './media.pagination';
import type { MediaCradle } from './media.registrations';
import { sortMedia } from './media.sort';
import type { SelectedTitle } from './mediaQueryEngine';
import { resetMediaData } from './mediaReset';
import { sourceOwnership } from './mediaSourceFactory';
import type { Filter } from './ruleRegistry';

const log = getChildLogger('MediaProcedures');

// ─── Handler-local helpers ────────────────────────────────────────────────────

/** How a browse page is ordered and which slice of the matches it holds. */
interface BrowseView {
  sort: Sort;
  page: number;
  pageSize: number;
}

/**
 * The selected titles as browse rows in `sort` order. Each title is placed and shown by its first
 * copy, in that order, that alone meets the filters, or its first copy in that order when none
 * does; its copy count is every copy.
 */
function titleRows<C extends ContentType>(
  selected: SelectedTitle[],
  sort: Sort,
  contentType: C
): Array<CopyRecord[C] & { sourceCount: number; sourceProviderIds: number[] }> {
  const representable = selected.flatMap((title) =>
    (title.met.length > 0 ? title.met : title.copies).map((copy) => {
      const {
        title: name,
        sortTitle,
        year,
      } = copy.record as {
        title: string;
        sortTitle?: string;
        year?: number;
      };
      return { selected: title, copy, title: name, sortTitle, year };
    })
  );
  const sorted = sortMedia(representable, sort, ({ copy }) =>
    contentType === 'movie'
      ? (copy.record as RadarrMovie).hasFile
      : (copy.record as SonarrSeries).monitored
  );
  const shown = new Set<SelectedTitle>();
  return sorted.flatMap(({ selected: title, copy }) => {
    if (shown.has(title)) return [];
    shown.add(title);
    return [
      {
        ...(copy.record as CopyRecord[C]),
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
