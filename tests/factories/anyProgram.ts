import { AdditionSchema, AdditionThemeSchema, ThemeEvidenceSchema } from '@contract/additions';
import { UserSchema } from '@contract/auth';
import {
  AutomationMatchesSchema,
  AutomationMatchSchema,
  type AutomationReadiness,
  AutomationReadinessSchema,
} from '@contract/automations';
import {
  browsePageSchema,
  ManagedMovieSchema,
  ManagedSeriesSchema,
  MediaRuleDescriptorSchema,
  MediaSourceDescriptorSchema,
} from '@contract/media';
import {
  type ProviderTask,
  ProviderTaskAvailabilitySchema,
  ProviderTaskOptionSchema,
  ProviderTaskOptionsAvailabilitySchema,
  ProviderTaskSchema,
  type ProviderTypeDescriptor,
  ProviderTypeDescriptorSchema,
} from '@contract/providers';
import { type ReadinessFinding, ReadinessFindingSchema } from '@contract/readiness';
import {
  type AutomationDto,
  AutomationKindSchema,
  AutomationRunSchema,
  AutomationRunStatusSchema,
  AutomationSchema,
  AutomationStatusSchema,
  ContentTypeSchema,
  FreshnessSchema,
  ItemOutcomeSchema,
  MediaQueryRecordSchema,
  ProviderAddressSchema,
  ProviderSchema,
  ProviderTypeSchema,
  QueryHealthSchema,
  RefreshKindSchema,
  RefreshRecordSchema,
  RunItemSchema,
} from '@contract/schemas';
import type { JellyfinItem } from '@server/modules/providers/connections/answers/jellyfin';
import {
  JellyfinItemSchema,
  JellyfinItemsAnswerSchema,
} from '@server/modules/providers/connections/answers/jellyfin';
import type { PlexMediaItem } from '@server/modules/providers/connections/answers/plex';
import {
  PlexLibrarySchema,
  PlexMediaItemSchema,
  PlexSectionItemsAnswerSchema,
  PlexSectionsAnswerSchema,
} from '@server/modules/providers/connections/answers/plex';
import type { PlexTvUser } from '@server/modules/providers/connections/answers/plexTv';
import { PlexTvUserSchema } from '@server/modules/providers/connections/answers/plexTv';
import type { RadarrMovie } from '@server/modules/providers/connections/answers/radarr';
import {
  RadarrMovieSchema,
  RadarrProfileSchema,
  RadarrRootFolderSchema,
  RadarrTagSchema,
} from '@server/modules/providers/connections/answers/radarr';
import {
  SeerrIssueSchema,
  SeerrKeywordSearchSchema,
  SeerrMovieResultSchema,
  SeerrRequestSchema,
  SeerrSeriesResultSchema,
  type SeerrTitleDetail,
  SeerrTitleDetailSchema,
  seerrDiscoverPageSchema,
  seerrPageSchema,
} from '@server/modules/providers/connections/answers/seerr';
import type { SonarrSeries } from '@server/modules/providers/connections/answers/sonarr';
import {
  SonarrProfileSchema,
  SonarrRootFolderSchema,
  SonarrSeriesSchema,
  SonarrTagSchema,
} from '@server/modules/providers/connections/answers/sonarr';
import type { TautulliHistoryRow } from '@server/modules/providers/connections/answers/tautulli';
import {
  TautulliHistoryPageSchema,
  TautulliHistoryRowSchema,
  tautulliResponseSchema,
} from '@server/modules/providers/connections/answers/tautulli';
import {
  TmdbMovieDetailsSchema,
  TmdbRawMovieEnrichedSchema,
  TmdbRawTvEnrichedSchema,
  TmdbTvDetailsSchema,
  TmdbWatchProvidersAnswerSchema,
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

/**
 * Makes the named optional fields of `T` absent from a built value: the faker would invent a
 * value for each, and a field a test did not give should not carry one.
 */
function absent<T>(...keys: (keyof T & string)[]): Partial<Record<keyof T & string, undefined>> {
  const fields: Partial<Record<keyof T & string, undefined>> = {};
  for (const key of keys) fields[key] = undefined;
  return fields;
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
    avatar: null,
    userType: 'plex',
    isActive: true,
    createdAt: SOME_TIME,
    updatedAt: SOME_TIME,
  };
});

export const managedMovie = factoryOf(ManagedMovieSchema, () => ({
  id: nextId(),
  hasFile: true,
  monitored: true,
  tmdbId: nextId(),
  year: 1999,
  images: [],
  sourceCount: 1,
  sourceProviderIds: [nextId()],
}));

export const managedSeries = factoryOf(ManagedSeriesSchema, () => ({
  id: nextId(),
  status: 'continuing',
  monitored: true,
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
  type: ProviderTypeSchema.enum.RADARR,
  isActive: true,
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

export const providerTask = factoryOf(ProviderTaskSchema, () => ({
  id: `task-${nextId()}`,
  destructive: false,
  enabled: true,
  ...absent<ProviderTask>('affects', 'parameter'),
}));

export const providerTaskAvailability = factoryOf(ProviderTaskAvailabilitySchema, () => ({
  providerId: nextId(),
  type: ProviderTypeSchema.enum.RADARR,
  tasks: [],
}));

export const providerTaskOption = factoryOf(ProviderTaskOptionSchema, () => ({
  id: String(nextId()),
}));

export const providerTaskOptionsAvailability = factoryOf(
  ProviderTaskOptionsAvailabilitySchema,
  () => ({
    providerId: nextId(),
    type: ProviderTypeSchema.enum.RADARR,
    options: [],
    record: refreshRecord({ kind: 'lists' }),
  })
);

export const automation = factoryOf(AutomationSchema, () => ({
  id: nextId(),
  query: { id: nextId(), name: 'Unwatched movies', contentType: ContentTypeSchema.enum.movie },
  queries: [],
  provider: { id: nextId(), name: 'Radarr', type: ProviderTypeSchema.enum.RADARR },
  kind: AutomationKindSchema.enum.user,
  status: AutomationStatusSchema.enum.active,
  taskId: 'radarr.deleteUnmonitored',
  schedule: '0 3 * * *',
  ...absent<AutomationDto>('taskParameter', 'lastRun', 'nextRun'),
  createdAt: SOME_TIME,
  updatedAt: SOME_TIME,
}));

export const automationRun = factoryOf(AutomationRunSchema, () => ({
  id: nextId(),
  automationId: nextId(),
  task: null,
  status: AutomationRunStatusSchema.enum.success,
  itemCount: 0,
  error: null,
  freshness: null,
  leftOut: null,
  ranAt: SOME_TIME,
  createdAt: SOME_TIME,
}));

export const runItem = factoryOf(RunItemSchema, () => ({
  id: nextId(),
  mediaItemId: nextId(),
  year: 1999,
  deleted: false,
  outcome: ItemOutcomeSchema.enum.done,
}));

export const mediaQueryRecord = factoryOf(MediaQueryRecordSchema, () => ({
  id: nextId(),
  filters: [],
  health: { findings: [], queryList: QueryHealthSchema.shape.queryList.enum.clear },
  createdAt: SOME_TIME,
}));

export const providerTypeDescriptor = factoryOf(ProviderTypeDescriptorSchema, () => ({
  apiPath: '',
  ...absent<ProviderTypeDescriptor>('defaultUrl', 'apiKeyRequired', 'defaultPort'),
}));

export const mediaSourceDescriptor = factoryOf(MediaSourceDescriptorSchema, () => ({
  configured: true,
  instances: [],
}));

export const readinessFinding = factoryOf(ReadinessFindingSchema, () => ({
  id: `finding-${nextId()}`,
  providerIds: [],
  ...absent<ReadinessFinding>('queryId', 'ruleKey'),
}));

export const automationReadiness = factoryOf(AutomationReadinessSchema, () => ({
  needsFix: [],
  problems: [],
  count: 0,
  contentType: ContentTypeSchema.enum.movie,
  records: [],
  ...absent<AutomationReadiness>('countError', 'largeShare'),
}));

export const automationMatch = factoryOf(AutomationMatchSchema, () => ({
  mediaItemId: nextId(),
  title: 'Alien',
  year: 1979,
}));

export const automationMatches = factoryOf(AutomationMatchesSchema, () => ({
  data: [],
  total: 0,
  records: [],
}));

/** A page of the movie library, as the browse procedure answers it. */
export const managedMoviePage = factoryOf(browsePageSchema(ManagedMovieSchema), () => ({
  items: [],
  totalCount: 0,
  page: 1,
  pageSize: 48,
  libraryVersion: 1,
  records: [],
  findings: [],
  mediaPage: 'clear',
}));

/** A page of the series library, as the browse procedure answers it. */
export const managedSeriesPage = factoryOf(browsePageSchema(ManagedSeriesSchema), () => ({
  items: [],
  totalCount: 0,
  page: 1,
  pageSize: 48,
  libraryVersion: 1,
  records: [],
  findings: [],
  mediaPage: 'clear',
}));

export const freshness = factoryOf(FreshnessSchema, () => ({
  asOf: 1_794_816_000,
  stale: [],
}));

export const refreshRecord = factoryOf(RefreshRecordSchema, () => ({
  providerId: nextId(),
  kind: RefreshKindSchema.enum.catalog,
  refreshedAt: 1_794_816_000,
  failedAt: null,
  error: null,
}));

// ─── What services answer ───────────────────────────────────────────────────

export const radarrMovie = factoryOf(RadarrMovieSchema, () => ({
  id: nextId(),
  tmdbId: nextId(),
  imdbId: imdbId(),
  year: 1999,
  hasFile: true,
  monitored: true,
  tags: [],
  images: [],
  ...absent<RadarrMovie>(
    'genres',
    'keywords',
    'added',
    'certification',
    'ratings',
    'statistics',
    'inCinemas',
    'physicalRelease',
    'digitalRelease',
    'isAvailable',
    'status',
    'overview',
    'originalTitle',
    'originalLanguage',
    'alternateTitles',
    'secondaryYear',
    'sortTitle',
    'cleanTitle',
    'titleSlug',
    'collection',
    'minimumAvailability',
    'rootFolderPath',
    'website',
    'youTubeTrailerId'
  ),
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
  monitored: true,
  tags: [],
  seasons: [],
  images: [],
  ...absent<SonarrSeries>(
    'sortTitle',
    'tvMazeId',
    'genres',
    'network',
    'seriesType',
    'added',
    'ended',
    'previousAiring',
    'nextAiring',
    'certification',
    'ratings',
    'statistics'
  ),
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
  ...absent<PlexMediaItem>(
    'thumb',
    'viewCount',
    'lastViewedAt',
    'addedAt',
    'studio',
    'duration',
    'contentRating',
    'originallyAvailableAt',
    'Genre',
    'Label',
    'Media'
  ),
}));

export const plexTvUser = factoryOf(PlexTvUserSchema, () => ({
  id: nextId(),
  ...absent<PlexTvUser>('username', 'title', 'thumb'),
}));

export const jellyfinItem = factoryOf(JellyfinItemSchema, () => ({
  Id: String(nextId()),
  Type: 'Movie',
  ProductionYear: 1999,
  // A title carries no external ids unless a test gives them; a record the faker filled would
  // merge into the ones given.
  ProviderIds: {},
  ...absent<JellyfinItem>(
    'Genres',
    'OfficialRating',
    'Studios',
    'RunTimeTicks',
    'MediaSources',
    'PremiereDate',
    'DateCreated',
    'Tags',
    'UserData'
  ),
}));

export const tautulliHistoryRow = factoryOf(TautulliHistoryRowSchema, () => ({
  row_id: nextId(),
  rating_key: nextId(),
  media_type: 'movie',
  watched_status: 1,
  ...absent<TautulliHistoryRow>('stopped', 'grandparent_rating_key'),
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
export const seerrKeywordPage = factoryOf(SeerrKeywordSearchSchema, () => ({
  page: 1,
  totalPages: 1,
  totalResults: 0,
  results: [],
}));
export const seerrMovieDiscoverPage = factoryOf(
  seerrDiscoverPageSchema(SeerrMovieResultSchema),
  () => ({
    page: 1,
    totalPages: 1,
    totalResults: 0,
    results: [],
  })
);
export const seerrSeriesDiscoverPage = factoryOf(
  seerrDiscoverPageSchema(SeerrSeriesResultSchema),
  () => ({ page: 1, totalPages: 1, totalResults: 0, results: [] })
);
/** A title with no keywords field, unless given one. */
export const seerrTitleDetail = factoryOf(SeerrTitleDetailSchema, () => ({
  ...absent<SeerrTitleDetail>('keywords'),
}));
export const seerrIssue = factoryOf(SeerrIssueSchema, () => ({
  id: nextId(),
  media: { tmdbId: nextId() },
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
export const tmdbWatchProvidersAnswer = factoryOf(TmdbWatchProvidersAnswerSchema, () => ({
  results: {},
}));
export const tmdbRawTvEnriched = factoryOf(TmdbRawTvEnrichedSchema, () => ({
  id: nextId(),
  first_air_date: '2008-01-20',
}));

export const plexSectionsAnswer = factoryOf(PlexSectionsAnswerSchema, () => ({
  MediaContainer: { Directory: [] },
}));
export const plexSectionItemsAnswer = factoryOf(PlexSectionItemsAnswerSchema, () => ({
  MediaContainer: { totalSize: 0, Metadata: [] },
}));
export const jellyfinItemsAnswer = factoryOf(JellyfinItemsAnswerSchema, () => ({
  Items: [],
  TotalRecordCount: 0,
}));
export const tautulliHistoryPage = factoryOf(TautulliHistoryPageSchema, () => ({
  data: [],
  recordsFiltered: 0,
}));
export const tautulliHistoryResponse = factoryOf(
  tautulliResponseSchema(TautulliHistoryPageSchema),
  () => ({ response: { result: 'success', data: { data: [], recordsFiltered: 0 } } })
);
export const seerrRequestPage = factoryOf(seerrPageSchema(SeerrRequestSchema), () => ({
  results: [],
  pageInfo: { results: 0 },
}));
export const seerrIssuePage = factoryOf(seerrPageSchema(SeerrIssueSchema), () => ({
  results: [],
  pageInfo: { results: 0 },
}));

export const addition = factoryOf(AdditionSchema, () => {
  const id = nextId();
  return {
    tmdbId: id,
    title: `Addition ${id}`,
    year: 2001,
    finder: 'Seerr',
    link: `https://finder.invalid/movie/${id}`,
    themes: [],
  };
});

export const additionTheme = factoryOf(AdditionThemeSchema, () => ({
  name: 'musical',
  held: 1,
  watched: 1,
  viewers: 1,
}));

export const themeEvidence = factoryOf(ThemeEvidenceSchema, () => ({
  name: 'musical',
  held: 1,
  watched: 1,
  viewers: 1,
  titles: [],
}));
