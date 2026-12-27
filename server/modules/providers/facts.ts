import { RequestStatusSchema } from '@contract/schemas';
import { z } from 'zod';

/** One viewer's completed views of a title: who, and how many. */
export const ViewerPlaysSchema = z.object({
  viewerId: z.string(),
  viewer: z.string(),
  plays: z.number(),
});
export type ViewerPlays = z.infer<typeof ViewerPlaysSchema>;

/**
 * The value type, by key, of every fact a non-source provider can report about a title. Owns no
 * data: each reporting connection declares which of these it reports (`capabilities.facts`), and
 * its `readReportedFacts` returns them.
 */
export const ReportedFactsSchema = z.object({
  playCount: z.number(),
  lastWatchedAt: z.string(),
  requestStatus: RequestStatusSchema,
  hasIssue: z.boolean(),
  productionStatus: z.string(),
  addedToMediaServerAt: z.string(),
  studio: z.string(),
  runtimeMinutes: z.number(),
  fileSizeBytes: z.number(),
  releaseDate: z.string(),
  fileContainer: z.string(),
  videoCodec: z.string(),
  audioCodec: z.string(),
  fileResolution: z.string(),
  labels: z.array(z.string()),
  isFavorite: z.boolean(),
  viewerPlays: z.array(ViewerPlaysSchema),
});
export type ReportedFacts = z.infer<typeof ReportedFactsSchema>;

/** The key of a reported fact. */
export type ReportedFactKey = keyof ReportedFacts;

/** The kind of a fact reporter, which the reported-fact precedence ranks. Sources are not a kind. */
export type ProviderKind = 'mediaServer' | 'watchHistory' | 'requestManager' | 'metadata';

/**
 * For each reported fact more than one kind of provider reports, those kinds in the order whose
 * value Warden takes (north-star belief 3: the precedence ranks kinds of service, never named
 * services). A watch-history tracker counts completed plays, not opens, so it ranks before a media
 * server. Between two providers of one kind, the first connected wins until the owner chooses.
 */
export const REPORTED_FACT_PRECEDENCE: Partial<Record<ReportedFactKey, readonly ProviderKind[]>> = {
  playCount: ['watchHistory', 'mediaServer'],
  lastWatchedAt: ['watchHistory', 'mediaServer'],
};
