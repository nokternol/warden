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

export const SeerrSearchResultSchema = z.object({
  id: z.number(),
  mediaType: z.string(),
  title: z.string().optional(),
  name: z.string().optional(),
  overview: z.string().optional(),
  mediaInfo: z.unknown().optional(),
});
export type SeerrSearchResult = z.infer<typeof SeerrSearchResultSchema>;

/** Seerr's answer to a search call. */
export const SeerrSearchAnswerSchema = z.object({
  results: z.array(SeerrSearchResultSchema),
  page: z.number(),
  totalPages: z.number(),
  totalResults: z.number(),
});
export type SeerrSearchAnswer = z.infer<typeof SeerrSearchAnswerSchema>;

/** Seerr's answer to a call for one page of a list (requests or issues). */
export function seerrPageSchema<Item extends z.ZodType>(item: Item) {
  return z.object({ results: z.array(item), pageInfo: z.object({ results: z.number() }) });
}
export type SeerrPage<T> = z.infer<ReturnType<typeof seerrPageSchema<z.ZodType<T>>>>;
