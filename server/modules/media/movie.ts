import { z } from 'zod';
import { ReportedFactsSchema } from '../providers';

/**
 * A movie as its source (Radarr) supplies it in its catalog record: every catalog fact of a movie.
 */
export const MovieCatalogRecordSchema = z.object({
  _sourceIds: z.object({
    radarr: z.number().optional(),
    plex: z.string().optional(),
    tmdb: z.number().optional(),
    imdb: z.string().optional(),
    jellyfin: z.string().optional(),
    /** The configured instance this item came from — set by every source-produced item. */
    providerId: z.number().optional(),
    /** The group this item was hydrated from — set only on enrichment-job hydrated items. */
    identity: z.number().optional(),
  }),
  title: z.string(),
  year: z.number().optional(),
  hasFile: z.boolean().optional(),
  monitored: z.boolean().optional(),
  qualityProfileId: z.number().optional(),
  tags: z.array(z.number()).optional(),
  genres: z.array(z.string()).optional(),
  /** TMDB's keywords for the film, passed on by Radarr. */
  keywords: z.array(z.string()).optional(),
  addedDate: z.string().optional(),
  sizeOnDiskBytes: z.number().optional(),
  certification: z.string().optional(),
  imdbRating: z.number().optional(),
  /** Filesystem location — display only, no substring-match filter control exists yet. */
  folderName: z.string().optional(),
  path: z.string().optional(),
  movieFileCount: z.number().optional(),
  releaseGroups: z.array(z.string()).optional(),
  inCinemasDate: z.string().optional(),
  physicalReleaseDate: z.string().optional(),
  digitalReleaseDate: z.string().optional(),
  collectionName: z.string().optional(),
  /** Flattened alongside `collectionName` — no confirmed id-based filter use case, unfiltered. */
  collectionTmdbId: z.number().optional(),
  isAvailable: z.boolean().optional(),
  /** Radarr's own release-lifecycle enum (`tba`/`announced`/`inCinemas`/`released`/`deleted`) —
   *  prefixed to avoid colliding with NormalizedSeries.status (series continuing/ended, different enum). */
  radarrStatus: z.string().optional(),
  /** Plot synopsis — display only, on-demand item detail, not a filter target. */
  overview: z.string().optional(),
  originalTitle: z.string().optional(),
  originalLanguage: z.object({ id: z.number(), name: z.string() }).optional(),
  alternateTitles: z.array(z.object({ title: z.string() })).optional(),
  secondaryYear: z.number().optional(),
  sortTitle: z.string().optional(),
  cleanTitle: z.string().optional(),
  titleSlug: z.string().optional(),
  /** Config-surface — read-only detail, not a filter widget. */
  minimumAvailability: z.string().optional(),
  rootFolderPath: z.string().optional(),
  /** External links — display only. */
  website: z.string().optional(),
  youTubeTrailerId: z.string().optional(),
});
export type MovieCatalogRecord = z.infer<typeof MovieCatalogRecordSchema>;

/** A movie as rules read it: its catalog record, its content type, and the facts other providers report about it. */
export const NormalizedMovieSchema = MovieCatalogRecordSchema.extend({
  contentType: z.literal('movie'),
}).extend(ReportedFactsSchema.partial().shape);
export type NormalizedMovie = z.infer<typeof NormalizedMovieSchema>;
