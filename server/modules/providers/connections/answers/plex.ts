import { z } from 'zod';

export const PlexLibrarySchema = z.object({ key: z.string(), title: z.string(), type: z.string() });
export type PlexLibrary = z.infer<typeof PlexLibrarySchema>;

export const PlexMediaPartSchema = z.object({
  size: z.number().optional(),
  file: z.string().optional(),
});
export type PlexMediaPart = z.infer<typeof PlexMediaPartSchema>;

export const PlexMediaSchema = z.object({
  container: z.string().optional(),
  videoCodec: z.string().optional(),
  audioCodec: z.string().optional(),
  videoResolution: z.string().optional(),
  Part: z.array(PlexMediaPartSchema).optional(),
});
export type PlexMedia = z.infer<typeof PlexMediaSchema>;

/** One item of a library section as Plex lists it. */
export const PlexMediaItemSchema = z.object({
  ratingKey: z.string(),
  title: z.string(),
  type: z.string(),
  year: z.number().optional(),
  thumb: z.string().optional(),
  /** External ids (`tmdb://N`, `tvdb://N`, `imdb://ttN`); listings carry it only with includeGuids=1. */
  Guid: z.array(z.object({ id: z.string() })).optional(),
  viewCount: z.number().optional(),
  lastViewedAt: z.number().optional(),
  addedAt: z.number().optional(),
  studio: z.string().optional(),
  duration: z.number().optional(),
  contentRating: z.string().optional(),
  originallyAvailableAt: z.string().optional(),
  Genre: z.array(z.object({ tag: z.string() })).optional(),
  Label: z.array(z.object({ tag: z.string() })).optional(),
  Media: z.array(PlexMediaSchema).optional(),
});
export type PlexMediaItem = z.infer<typeof PlexMediaItemSchema>;

/** Plex's answer to a call for its library sections. */
export const PlexSectionsAnswerSchema = z.object({
  MediaContainer: z.object({ Directory: z.array(PlexLibrarySchema) }),
});
export type PlexSectionsAnswer = z.infer<typeof PlexSectionsAnswerSchema>;

/** Plex's answer to a call for one page of a section's items; it omits `Metadata` from an empty page. */
export const PlexSectionItemsAnswerSchema = z.object({
  MediaContainer: z.object({
    totalSize: z.number(),
    Metadata: z.array(PlexMediaItemSchema).optional(),
  }),
});
export type PlexSectionItemsAnswer = z.infer<typeof PlexSectionItemsAnswerSchema>;
