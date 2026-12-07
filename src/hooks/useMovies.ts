import type { BrowseRequest } from '@app/lib/mediaPageFetcher';
import type { ManagedMovie } from '@contract/media';
import { useMediaResults } from './useMediaResults';

export type { BrowseRequest, ManagedMovie };

export const useMovies = (request?: BrowseRequest | null) =>
  useMediaResults<'movie', ManagedMovie>('movie', request);
