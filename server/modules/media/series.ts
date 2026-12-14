import { z } from 'zod';
import { ReportedFactsSchema } from '../providers/facts';

/**
 * A series as its source (Sonarr) supplies it in its catalog record: every catalog fact of a series.
 */
export const SeriesCatalogRecordSchema = z.object({
  _sourceIds: z.object({
    sonarr: z.number().optional(),
    plex: z.string().optional(),
    tmdb: z.number().optional(),
    tvdb: z.number().optional(),
    tvmaze: z.number().optional(),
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
  addedDate: z.string().optional(),
  sizeOnDiskBytes: z.number().optional(),
  certification: z.string().optional(),
  seriesType: z.enum(['standard', 'daily', 'anime']).optional(),
  network: z.string().optional(),
  seriesStatus: z.enum(['continuing', 'ended', 'upcoming']).optional(),
  ended: z.boolean().optional(),
  episodePercentage: z.number().optional(),
  lastAiredAt: z.string().optional(),
  communityRating: z.number().optional(),
  /** Filesystem location — display only, no substring-match filter control exists yet
   *  (same gap as `NormalizedMovie.path`, Radarr's precedent). */
  path: z.string().optional(),
  /** Poster/fanart — display only, not a filter/query concern. */
  images: z.array(z.object({ coverType: z.string(), remoteUrl: z.string() })).optional(),
  nextAiring: z.string().optional(),
  seasonCount: z.number().optional(),
  /** Backs the `hasFile` predicate fix — not exposed as its own filter rule. */
  episodeFileCount: z.number().optional(),
  episodeCount: z.number().optional(),
  totalEpisodeCount: z.number().optional(),
  /** Sonarr-only, instance-scoped id — backs the `languageProfileIds` filter rule. */
  languageProfileId: z.number().optional(),
});
export type SeriesCatalogRecord = z.infer<typeof SeriesCatalogRecordSchema>;

/** A series as rules read it: its catalog record, its content type, and the facts other providers report about it. */
export const NormalizedSeriesSchema = SeriesCatalogRecordSchema.extend({
  contentType: z.literal('series'),
}).extend(ReportedFactsSchema.partial().shape);
export type NormalizedSeries = z.infer<typeof NormalizedSeriesSchema>;
