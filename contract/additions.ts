import { z } from 'zod';
import { base } from './base';
import { emptyToUndefined, QueryIntSchema, RefreshRecordSchema } from './schemas';

/** What has to happen before additions can be listed; null when nothing does. */
export const WaitingForSchema = z.enum(['playHistory', 'titleFinder', 'firstRun']).nullable();
export type WaitingFor = z.infer<typeof WaitingForSchema>;

/** A theme behind an addition, counted over the library's own titles. */
export const AdditionThemeSchema = z.object({
  name: z.string(),
  held: z.number(),
  watched: z.number(),
  viewers: z.number(),
});
export type AdditionTheme = z.infer<typeof AdditionThemeSchema>;

/** A title the library does not hold, with the library's themes it matches. */
export const AdditionSchema = z.object({
  tmdbId: z.number(),
  title: z.string(),
  year: z.number().optional(),
  /** The poster's full address, when the finder gave one. */
  poster: z.string().optional(),
  /** The name of the service that found the title, for the words of its link. */
  finder: z.string(),
  /** The title's page in the service that found it, for the owner to open. */
  link: z.string(),
  themes: z.array(AdditionThemeSchema),
});
export type Addition = z.infer<typeof AdditionSchema>;

/** The largest page an additions list answers. */
const MAX_PAGE_SIZE = 100;
/** The page an additions list answers when no size is asked for. */
const DEFAULT_PAGE_SIZE = 50;

/** One theme's evidence: the library's titles carrying it, and who watched each. */
export const ThemeEvidenceSchema = z.object({
  name: z.string(),
  held: z.number(),
  watched: z.number(),
  viewers: z.number(),
  titles: z.array(
    z.object({
      title: z.string(),
      year: z.number().optional(),
      playCount: z.number(),
      viewers: z.array(z.object({ viewer: z.string(), plays: z.number() })),
    })
  ),
});
export type ThemeEvidence = z.infer<typeof ThemeEvidenceSchema>;

/** Which additions to list, and which part of the list. */
export const ListInputSchema = z.object({
  contentType: z.literal('movie'),
  limit: emptyToUndefined(QueryIntSchema.pipe(z.number().int().min(1).max(MAX_PAGE_SIZE))).default(
    DEFAULT_PAGE_SIZE
  ),
  offset: emptyToUndefined(QueryIntSchema.pipe(z.number().int().min(0))).default(0),
});

export const additions = {
  /** The additions to list, strongest match first, one page at a time. */
  list: base
    .route({ method: 'GET', path: '/api/additions' })
    .input(ListInputSchema)
    .output(
      z.object({
        data: z.array(AdditionSchema),
        total: z.number(),
        /** The refresh records the additions come from, the finders' included. */
        records: z.array(RefreshRecordSchema),
        waitingFor: WaitingForSchema,
        /** The library version the list was worked out from: pages sharing it show one list. */
        libraryVersion: z.number(),
      })
    ),

  /** One theme's evidence: the titles it covers and who watched them. */
  theme: base
    .route({ method: 'GET', path: '/api/additions/theme' })
    .input(z.object({ contentType: z.literal('movie'), theme: z.string().min(1) }))
    .output(ThemeEvidenceSchema),
};
