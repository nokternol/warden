import { z } from 'zod';

const TmdbNamedSchema = z.object({ id: z.number(), name: z.string() });

export const TmdbMovieDetailsSchema = z.object({
  id: z.number(),
  title: z.string(),
  vote_average: z.number(),
  vote_count: z.number(),
  popularity: z.number(),
  release_date: z.string(),
  runtime: z.number(),
  genres: z.array(TmdbNamedSchema),
  imdb_id: z.string(),
});
export type TmdbMovieDetails = z.infer<typeof TmdbMovieDetailsSchema>;

export const TmdbTvDetailsSchema = z.object({
  id: z.number(),
  name: z.string(),
  vote_average: z.number(),
  vote_count: z.number(),
  popularity: z.number(),
  first_air_date: z.string(),
  number_of_seasons: z.number(),
  genres: z.array(TmdbNamedSchema),
});
export type TmdbTvDetails = z.infer<typeof TmdbTvDetailsSchema>;

const TmdbSpokenLanguagesSchema = z.array(z.object({ english_name: z.string() }));

export const TmdbRawReleaseDatesSchema = z.object({
  results: z.array(
    z.object({
      iso_3166_1: z.string(),
      release_dates: z.array(z.object({ certification: z.string(), type: z.number() })),
    })
  ),
});
export type TmdbRawReleaseDates = z.infer<typeof TmdbRawReleaseDatesSchema>;

export const TmdbRawContentRatingsSchema = z.object({
  results: z.array(z.object({ iso_3166_1: z.string(), rating: z.string() })),
});
export type TmdbRawContentRatings = z.infer<typeof TmdbRawContentRatingsSchema>;

/** A movie with the extra sections Warden asks TMDB to append to it. */
export const TmdbRawMovieEnrichedSchema = TmdbMovieDetailsSchema.extend({
  release_dates: TmdbRawReleaseDatesSchema.optional(),
  keywords: z.object({ keywords: z.array(TmdbNamedSchema) }).optional(),
  belongs_to_collection: z.object({ id: z.number(), name: z.string() }).nullable().optional(),
  spoken_languages: TmdbSpokenLanguagesSchema.optional(),
  origin_country: z.array(z.string()).optional(),
});
export type TmdbRawMovieEnriched = z.infer<typeof TmdbRawMovieEnrichedSchema>;

/** A series with the extra sections Warden asks TMDB to append to it. */
export const TmdbRawTvEnrichedSchema = TmdbTvDetailsSchema.extend({
  content_ratings: TmdbRawContentRatingsSchema.optional(),
  keywords: z.object({ results: z.array(TmdbNamedSchema) }).optional(),
  spoken_languages: TmdbSpokenLanguagesSchema.optional(),
  origin_country: z.array(z.string()).optional(),
});
export type TmdbRawTvEnriched = z.infer<typeof TmdbRawTvEnrichedSchema>;

/** One service a title is offered on. */
const TmdbWatchProviderSchema = z.object({
  provider_id: z.number(),
  provider_name: z.string().optional(),
});

/** TMDB's answer to a call for where a title streams, by region. */
export const TmdbWatchProvidersAnswerSchema = z.object({
  results: z.record(
    z.string(),
    z.object({
      flatrate: z.array(TmdbWatchProviderSchema).optional(),
      rent: z.array(TmdbWatchProviderSchema).optional(),
      buy: z.array(TmdbWatchProviderSchema).optional(),
    })
  ),
});
export type TmdbWatchProvidersAnswer = z.infer<typeof TmdbWatchProvidersAnswerSchema>;
