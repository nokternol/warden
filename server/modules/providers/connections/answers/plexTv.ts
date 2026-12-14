import { z } from 'zod';

/** What plex.tv answers to a call for the user a token belongs to. */
export const PlexTvUserSchema = z.object({
  id: z.number(),
  email: z.string(),
  username: z.string().optional(),
  title: z.string().optional(),
  thumb: z.string().optional(),
});
export type PlexTvUser = z.infer<typeof PlexTvUserSchema>;
