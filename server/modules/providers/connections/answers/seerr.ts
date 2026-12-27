import { z } from 'zod';

export const SeerrRequestedBySchema = z.object({
  id: z.number(),
  displayName: z.string(),
  email: z.string(),
});
export type SeerrRequestedBy = z.infer<typeof SeerrRequestedBySchema>;

export const SeerrMediaSchema = z.object({ tmdbId: z.number(), title: z.string() });
export type SeerrMedia = z.infer<typeof SeerrMediaSchema>;

export const SeerrRequestSchema = z.object({
  id: z.number(),
  status: z.number(),
  type: z.string(),
  requestedBy: SeerrRequestedBySchema,
  media: SeerrMediaSchema,
  createdAt: z.string(),
});
export type SeerrRequest = z.infer<typeof SeerrRequestSchema>;

export const SeerrIssueSchema = z.object({
  id: z.number(),
  status: z.number(),
  media: z.object({ tmdbId: z.number() }),
});
export type SeerrIssue = z.infer<typeof SeerrIssueSchema>;

/**
 * Seerr's answer to a keyword search: the themes whose names match, one page of them. Seerr passes
 * TMDB's own page on, so its counts are `total_pages` and `total_results`, unlike its other pages;
 * neither is read.
 */
export const SeerrKeywordSearchSchema = z.object({
  results: z.array(z.object({ id: z.number(), name: z.string() })),
});
export type SeerrKeywordSearch = z.infer<typeof SeerrKeywordSearchSchema>;

/** A movie in a discover answer. A release date is 'YYYY-MM-DD', or '' when there is none. */
export const SeerrMovieResultSchema = z.object({
  id: z.number(),
  title: z.string(),
  releaseDate: z.string().optional(),
  /** The poster's path under the image service's base address; null or absent when there is none. */
  posterPath: z.string().nullish(),
});
/** A series in a discover answer. A first air date is 'YYYY-MM-DD', or '' when there is none. */
export const SeerrSeriesResultSchema = z.object({
  id: z.number(),
  name: z.string(),
  firstAirDate: z.string().optional(),
  posterPath: z.string().nullish(),
});

/** Seerr's answer to a discover call: one page of titles, of the item schema given; its counts are not read. */
export function seerrDiscoverPageSchema<Item extends z.ZodType>(item: Item) {
  return z.object({ results: z.array(item) });
}

/** A movie's or series' answer, of which only its keywords are read. */
export const SeerrTitleDetailSchema = z.object({
  keywords: z.array(z.object({ id: z.number(), name: z.string() })).optional(),
});
export type SeerrTitleDetail = z.infer<typeof SeerrTitleDetailSchema>;

/** Seerr's answer to a call for one page of a list (requests or issues). */
export function seerrPageSchema<Item extends z.ZodType>(item: Item) {
  return z.object({ results: z.array(item), pageInfo: z.object({ results: z.number() }) });
}
export type SeerrPage<T> = z.infer<ReturnType<typeof seerrPageSchema<z.ZodType<T>>>>;
