import type { BrowseRequest } from '@app/lib/mediaPageFetcher';
import type { ManagedSeries } from '@contract/media';
import { useMediaResults } from './useMediaResults';

export type { BrowseRequest, ManagedSeries };

export const useSeries = (request?: BrowseRequest | null) =>
  useMediaResults<'series', ManagedSeries>('series', request);
