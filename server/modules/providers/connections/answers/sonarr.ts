import { z } from 'zod';

export const SonarrSeasonSchema = z.object({ seasonNumber: z.number(), monitored: z.boolean() });
export type SonarrSeason = z.infer<typeof SonarrSeasonSchema>;

export const SonarrImageSchema = z.object({ coverType: z.string(), remoteUrl: z.string() });
export type SonarrImage = z.infer<typeof SonarrImageSchema>;

/** One series as Sonarr's `series` call answers it. */
export const SonarrSeriesSchema = z.object({
  id: z.number(),
  title: z.string(),
  sortTitle: z.string().optional(),
  year: z.number().optional(),
  status: z.string(),
  monitored: z.boolean(),
  tvdbId: z.number(),
  tmdbId: z.number().optional(),
  imdbId: z.string().optional(),
  tvMazeId: z.number().optional(),
  profileId: z.number(),
  qualityProfileId: z.number(),
  languageProfileId: z.number(),
  tags: z.array(z.number()),
  path: z.string(),
  seasons: z.array(SonarrSeasonSchema),
  images: z.array(SonarrImageSchema).optional(),
  genres: z.array(z.string()).optional(),
  network: z.string().optional(),
  seriesType: z.string().optional(),
  added: z.string().optional(),
  ended: z.boolean().optional(),
  previousAiring: z.string().optional(),
  nextAiring: z.string().optional(),
  certification: z.string().optional(),
  ratings: z.object({ votes: z.number(), value: z.number() }).optional(),
  statistics: z
    .object({
      seasonCount: z.number(),
      episodeFileCount: z.number(),
      episodeCount: z.number(),
      totalEpisodeCount: z.number(),
      sizeOnDisk: z.number(),
      percentOfEpisodes: z.number(),
    })
    .optional(),
});
export type SonarrSeries = z.infer<typeof SonarrSeriesSchema>;

export const SonarrProfileSchema = z.object({ id: z.number(), name: z.string() });
export type SonarrProfile = z.infer<typeof SonarrProfileSchema>;

export const SonarrRootFolderSchema = z.object({
  id: z.number(),
  path: z.string(),
  freeSpace: z.number(),
  unmappedFolders: z.array(z.unknown()),
});
export type SonarrRootFolder = z.infer<typeof SonarrRootFolderSchema>;

export const SonarrTagSchema = z.object({ id: z.number(), label: z.string() });
export type SonarrTag = z.infer<typeof SonarrTagSchema>;
