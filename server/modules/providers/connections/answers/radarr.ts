import { z } from 'zod';

const RadarrRatingSchema = z.object({ value: z.number(), votes: z.number(), type: z.string() });

export const RadarrImageSchema = z.object({ coverType: z.string(), remoteUrl: z.string() });
export type RadarrImage = z.infer<typeof RadarrImageSchema>;

export const RadarrLanguageSchema = z.object({ id: z.number(), name: z.string() });
export type RadarrLanguage = z.infer<typeof RadarrLanguageSchema>;

export const RadarrAlternateTitleSchema = z.object({ title: z.string() });
export type RadarrAlternateTitle = z.infer<typeof RadarrAlternateTitleSchema>;

export const RadarrCollectionSchema = z.object({ name: z.string(), tmdbId: z.number() });
export type RadarrCollection = z.infer<typeof RadarrCollectionSchema>;

/** One movie as Radarr's `movie` call answers it. */
export const RadarrMovieSchema = z.object({
  id: z.number(),
  title: z.string(),
  year: z.number().optional(),
  hasFile: z.boolean(),
  monitored: z.boolean(),
  tmdbId: z.number(),
  imdbId: z.string().optional(),
  profileId: z.number(),
  qualityProfileId: z.number(),
  tags: z.array(z.number()),
  folderName: z.string(),
  path: z.string(),
  images: z.array(RadarrImageSchema).optional(),
  genres: z.array(z.string()).optional(),
  /** TMDB's keywords for the film, which Radarr passes on. */
  keywords: z.array(z.string()).optional(),
  added: z.string().optional(),
  certification: z.string().optional(),
  ratings: z
    .object({
      imdb: RadarrRatingSchema.optional(),
      tmdb: RadarrRatingSchema.optional(),
      metacritic: RadarrRatingSchema.optional(),
      rottenTomatoes: RadarrRatingSchema.optional(),
      trakt: RadarrRatingSchema.optional(),
    })
    .optional(),
  statistics: z
    .object({
      movieFileCount: z.number(),
      sizeOnDisk: z.number(),
      releaseGroups: z.array(z.string()),
    })
    .optional(),
  inCinemas: z.string().optional(),
  physicalRelease: z.string().optional(),
  digitalRelease: z.string().optional(),
  isAvailable: z.boolean().optional(),
  status: z.enum(['tba', 'announced', 'inCinemas', 'released', 'deleted']).optional(),
  overview: z.string().optional(),
  originalTitle: z.string().optional(),
  originalLanguage: RadarrLanguageSchema.optional(),
  alternateTitles: z.array(RadarrAlternateTitleSchema).optional(),
  secondaryYear: z.number().optional(),
  sortTitle: z.string().optional(),
  cleanTitle: z.string().optional(),
  titleSlug: z.string().optional(),
  collection: RadarrCollectionSchema.optional(),
  minimumAvailability: z.string().optional(),
  rootFolderPath: z.string().optional(),
  website: z.string().optional(),
  youTubeTrailerId: z.string().optional(),
});
export type RadarrMovie = z.infer<typeof RadarrMovieSchema>;

export const RadarrProfileSchema = z.object({ id: z.number(), name: z.string() });
export type RadarrProfile = z.infer<typeof RadarrProfileSchema>;

export const RadarrRootFolderSchema = z.object({
  id: z.number(),
  path: z.string(),
  freeSpace: z.number(),
  unmappedFolders: z.array(z.unknown()),
});
export type RadarrRootFolder = z.infer<typeof RadarrRootFolderSchema>;

export const RadarrTagSchema = z.object({ id: z.number(), label: z.string() });
export type RadarrTag = z.infer<typeof RadarrTagSchema>;
