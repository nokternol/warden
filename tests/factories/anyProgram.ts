import { UserSchema } from '@contract/auth';
import {
  ManagedMovieSchema,
  ManagedSeriesSchema,
  MediaRuleDescriptorSchema,
} from '@contract/media';
import {
  AutomationRunSchema,
  AutomationSchema,
  ContentTypeSchema,
  MediaQueryRecordSchema,
  ProviderAddressSchema,
  ProviderSchema,
  ProviderTypeSchema,
  QueryHealthSchema,
  RefreshRecordSchema,
  RunItemSchema,
} from '@contract/schemas';
import {
  JellyfinItemSchema,
  JellyfinLibrarySchema,
} from '@server/modules/providers/connections/answers/jellyfin';
import {
  PlexLibrarySchema,
  PlexMediaItemSchema,
} from '@server/modules/providers/connections/answers/plex';
import {
  RadarrMovieSchema,
  RadarrProfileSchema,
  RadarrRootFolderSchema,
  RadarrTagSchema,
} from '@server/modules/providers/connections/answers/radarr';
import {
  SeerrIssueSchema,
  SeerrRequestSchema,
  SeerrSearchResultSchema,
} from '@server/modules/providers/connections/answers/seerr';
import {
  SonarrProfileSchema,
  SonarrRootFolderSchema,
  SonarrSeriesSchema,
  SonarrTagSchema,
} from '@server/modules/providers/connections/answers/sonarr';
import { TautulliHistoryRowSchema } from '@server/modules/providers/connections/answers/tautulli';
import {
  TmdbMovieDetailsSchema,
  TmdbRawMovieEnrichedSchema,
  TmdbRawTvEnrichedSchema,
  TmdbTvDetailsSchema,
} from '@server/modules/providers/connections/answers/tmdb';
import { factoryOf } from './factoryOf';
import { nextId } from './seed';

// Factories any program may load: the client, the server and Ladle all build from these. They
// are over Zod-only schemas (`contract/` and the answer modules), so this file reaches no other
// server module.

/** An external-id text in the form IMDb uses, unique within the file. */
function imdbId(): string {
  return `tt${nextId()}`;
}

/** A fixed moment for fields typed as text that hold a date. */
const SOME_TIME = '2026-01-01T00:00:00.000Z';

// ─── Contract data ──────────────────────────────────────────────────────────

export const user = factoryOf(UserSchema, () => {
  const id = nextId();
  return {
    id,
    email: `user-${id}@test.invalid`,
    plexUsername: `user-${id}`,
    plexId: nextId(),
    createdAt: SOME_TIME,
    updatedAt: SOME_TIME,
  };
});

export const managedMovie = factoryOf(ManagedMovieSchema, () => ({
  id: nextId(),
  tmdbId: nextId(),
  year: 1999,
  images: [],
  sourceCount: 1,
  sourceProviderIds: [nextId()],
}));

export const managedSeries = factoryOf(ManagedSeriesSchema, () => ({
  id: nextId(),
  tvdbId: nextId(),
  year: 2008,
  images: [],
  sourceCount: 1,
  sourceProviderIds: [nextId()],
}));

export const ruleDescriptor = factoryOf(MediaRuleDescriptorSchema, () => ({
  key: `rule-${nextId()}`,
}));

export const provider = factoryOf(ProviderSchema, () => ({
  id: nextId(),
  url: 'http://localhost:7878',
  address: {
    scheme: ProviderAddressSchema.shape.scheme.enum.http,
    machine: 'localhost',
    port: 7878,
  },
  apiKey: null,
  settings: null,
  lastTest: null,
  createdAt: SOME_TIME,
  updatedAt: SOME_TIME,
}));

export const automation = factoryOf(AutomationSchema, () => ({
  id: nextId(),
  query: { id: nextId(), name: 'Unwatched movies', contentType: ContentTypeSchema.enum.movie },
  queries: [],
  provider: { id: nextId(), name: 'Radarr', type: ProviderTypeSchema.enum.RADARR },
  schedule: '0 3 * * *',
  createdAt: SOME_TIME,
  updatedAt: SOME_TIME,
}));

export const automationRun = factoryOf(AutomationRunSchema, () => ({
  id: nextId(),
  automationId: nextId(),
  freshness: null,
  ranAt: SOME_TIME,
  createdAt: SOME_TIME,
}));

export const runItem = factoryOf(RunItemSchema, () => ({
  id: nextId(),
  mediaItemId: nextId(),
  year: 1999,
}));

export const mediaQueryRecord = factoryOf(MediaQueryRecordSchema, () => ({
  id: nextId(),
  filters: [],
  health: { findings: [], queryList: QueryHealthSchema.shape.queryList.enum.clear },
  createdAt: SOME_TIME,
}));

export const refreshRecord = factoryOf(RefreshRecordSchema, () => ({
  providerId: nextId(),
}));

// ─── What services answer ───────────────────────────────────────────────────

export const radarrMovie = factoryOf(RadarrMovieSchema, () => ({
  id: nextId(),
  tmdbId: nextId(),
  imdbId: imdbId(),
  year: 1999,
  tags: [],
  images: [],
}));
export const radarrProfile = factoryOf(RadarrProfileSchema, () => ({ id: nextId() }));
export const radarrRootFolder = factoryOf(RadarrRootFolderSchema, () => ({
  id: nextId(),
  path: '/movies',
  unmappedFolders: [],
}));
export const radarrTag = factoryOf(RadarrTagSchema, () => ({ id: nextId() }));

export const sonarrSeries = factoryOf(SonarrSeriesSchema, () => ({
  id: nextId(),
  tvdbId: nextId(),
  tmdbId: nextId(),
  imdbId: imdbId(),
  year: 2008,
  tags: [],
  seasons: [],
  images: [],
}));
export const sonarrProfile = factoryOf(SonarrProfileSchema, () => ({ id: nextId() }));
export const sonarrRootFolder = factoryOf(SonarrRootFolderSchema, () => ({
  id: nextId(),
  path: '/tv',
  unmappedFolders: [],
}));
export const sonarrTag = factoryOf(SonarrTagSchema, () => ({ id: nextId() }));

export const plexLibrary = factoryOf(PlexLibrarySchema, () => ({
  key: String(nextId()),
  type: 'movie',
}));
export const plexMediaItem = factoryOf(PlexMediaItemSchema, () => ({
  ratingKey: String(nextId()),
  type: 'movie',
  year: 1999,
  Guid: [{ id: `tmdb://${nextId()}` }],
}));

export const jellyfinLibrary = factoryOf(JellyfinLibrarySchema, () => ({
  ItemId: String(nextId()),
  CollectionType: 'movies',
}));
export const jellyfinItem = factoryOf(JellyfinItemSchema, () => ({
  Id: String(nextId()),
  Type: 'Movie',
  ProductionYear: 1999,
  ProviderIds: { Tmdb: String(nextId()) },
}));

export const tautulliHistoryRow = factoryOf(TautulliHistoryRowSchema, () => ({
  row_id: nextId(),
  rating_key: nextId(),
  media_type: 'movie',
  watched_status: 1,
}));

export const seerrRequest = factoryOf(SeerrRequestSchema, () => {
  const id = nextId();
  return {
    id,
    type: 'movie',
    requestedBy: { id: nextId(), email: `user-${id}@test.invalid` },
    media: { tmdbId: nextId() },
    createdAt: SOME_TIME,
  };
});
export const seerrIssue = factoryOf(SeerrIssueSchema, () => ({
  id: nextId(),
  media: { tmdbId: nextId() },
}));
export const seerrSearchResult = factoryOf(SeerrSearchResultSchema, () => ({
  id: nextId(),
  mediaType: 'movie',
}));

export const tmdbMovieDetails = factoryOf(TmdbMovieDetailsSchema, () => ({
  id: nextId(),
  imdb_id: imdbId(),
  release_date: '1999-03-31',
}));
export const tmdbTvDetails = factoryOf(TmdbTvDetailsSchema, () => ({
  id: nextId(),
  first_air_date: '2008-01-20',
}));
export const tmdbRawMovieEnriched = factoryOf(TmdbRawMovieEnrichedSchema, () => ({
  id: nextId(),
  imdb_id: imdbId(),
  release_date: '1999-03-31',
}));
export const tmdbRawTvEnriched = factoryOf(TmdbRawTvEnrichedSchema, () => ({
  id: nextId(),
  first_air_date: '2008-01-20',
}));
