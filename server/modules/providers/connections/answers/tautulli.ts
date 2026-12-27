import { z } from 'zod';

/**
 * One history row as Tautulli sends it: keys are numbers, and a missing grandparent is `''`.
 */
export const TautulliHistoryRowSchema = z.object({
  row_id: z.number(),
  rating_key: z.union([z.number(), z.string()]),
  title: z.string(),
  /** Tautulli's id for the viewer, which stays the same when the viewer is renamed. */
  user_id: z.number(),
  user: z.string(),
  watched_status: z.number(),
  duration: z.number(),
  play_duration: z.number(),
  /** When the view ended, Unix seconds. */
  stopped: z.number().optional(),
  media_type: z.string().optional(),
  grandparent_rating_key: z.union([z.number(), z.string()]).optional(),
});
export type TautulliHistoryRow = z.infer<typeof TautulliHistoryRowSchema>;

/** Tautulli's envelope around the answer to any command. */
export function tautulliResponseSchema<Data extends z.ZodType>(data: Data) {
  return z.object({ response: z.object({ result: z.string(), data }) });
}
export type TautulliResponse<T> = z.infer<ReturnType<typeof tautulliResponseSchema<z.ZodType<T>>>>;

/** What `get_history` answers: one page of rows and the count the filter matched. */
export const TautulliHistoryPageSchema = z.object({
  data: z.array(TautulliHistoryRowSchema),
  recordsFiltered: z.number(),
});
export type TautulliHistoryPage = z.infer<typeof TautulliHistoryPageSchema>;
