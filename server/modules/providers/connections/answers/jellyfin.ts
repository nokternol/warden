import { z } from 'zod';

export const JellyfinLibrarySchema = z.object({
  Name: z.string(),
  ItemId: z.string(),
  CollectionType: z.string(),
});
export type JellyfinLibrary = z.infer<typeof JellyfinLibrarySchema>;

export const JellyfinMediaStreamSchema = z.object({
  Type: z.string().optional(),
  Codec: z.string().optional(),
  Width: z.number().optional(),
  Height: z.number().optional(),
});
export type JellyfinMediaStream = z.infer<typeof JellyfinMediaStreamSchema>;

export const JellyfinMediaSourceSchema = z.object({
  Container: z.string().optional(),
  Size: z.number().optional(),
  MediaStreams: z.array(JellyfinMediaStreamSchema).optional(),
});
export type JellyfinMediaSource = z.infer<typeof JellyfinMediaSourceSchema>;

/** Per-user watch/favorite state, present only on a user-scoped call (`Users/{userId}/Items`). */
export const JellyfinUserDataSchema = z.object({
  PlayCount: z.number().optional(),
  LastPlayedDate: z.string().optional(),
  Played: z.boolean().optional(),
  IsFavorite: z.boolean().optional(),
});
export type JellyfinUserData = z.infer<typeof JellyfinUserDataSchema>;

export const JellyfinItemSchema = z.object({
  Id: z.string(),
  Name: z.string(),
  Type: z.string(),
  ProductionYear: z.number().optional(),
  /** External-id map (e.g. Tmdb, Tvdb, Imdb), present when requested via fields=ProviderIds. */
  ProviderIds: z.record(z.string(), z.string()).optional(),
  Genres: z.array(z.string()).optional(),
  OfficialRating: z.string().optional(),
  Studios: z.array(z.object({ Name: z.string() })).optional(),
  /** 10,000 ticks per millisecond. */
  RunTimeTicks: z.number().optional(),
  MediaSources: z.array(JellyfinMediaSourceSchema).optional(),
  /** Day-granularity release date. */
  PremiereDate: z.string().optional(),
  /** When the item was added to this library, distinct from the premiere date. */
  DateCreated: z.string().optional(),
  /** Free-text tags. */
  Tags: z.array(z.string()).optional(),
  UserData: JellyfinUserDataSchema.optional(),
});
export type JellyfinItem = z.infer<typeof JellyfinItemSchema>;

/** Jellyfin's answer to a call for one page of items. */
export const JellyfinItemsAnswerSchema = z.object({
  Items: z.array(JellyfinItemSchema),
  TotalRecordCount: z.number(),
});
export type JellyfinItemsAnswer = z.infer<typeof JellyfinItemsAnswerSchema>;
