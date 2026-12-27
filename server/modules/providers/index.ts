/**
 * Public interface of the providers module.
 *
 * Everything the HTTP layer and other modules may consume from the providers
 * domain is exported here, chosen export by export — this is a designed
 * contract, not a barrel. Anything not exported is module-private, and a
 * growing export list is a design smell to challenge.
 *
 * Each provider type declares what it can do on its connection class
 * (`catalogueEntry` and the role interfaces it implements); callers ask for a
 * capability, never a provider type.
 */

// The catalog refresh — the system job that reads the providers' library data into the copy.
export type { CatalogRefreshJobFactory } from './catalogRefreshJobFactory';
export type {
  JellyfinItem,
  JellyfinMediaSource,
  JellyfinMediaStream,
  JellyfinUserData,
} from './connections/answers/jellyfin';
export type { PlexMedia, PlexMediaItem, PlexMediaPart } from './connections/answers/plex';
export type { RadarrMovie } from './connections/answers/radarr';
export type { SeerrIssue, SeerrRequest } from './connections/answers/seerr';
export type { SonarrSeries } from './connections/answers/sonarr';
// Connection classes and the payload types callers read. The classes exported here serve
// tests outside the module; production callers ask for a capability through the role
// interfaces and the factory's role queries. Payload types that only the connections use
// (profiles, tags) are module-private.
export { PlexProvider } from './connections/plexProvider';
export { RadarrProvider } from './connections/radarrProvider';
export { SonarrProvider } from './connections/sonarrProvider';
export type { TautulliHistoryItem } from './connections/tautulliProvider';
export { TautulliProvider } from './connections/tautulliProvider';
export type { ProviderKind, ReportedFactKey, ReportedFacts, ViewerPlays } from './facts';
// The facts non-source providers report about titles, by key.
export { REPORTED_FACT_PRECEDENCE, ReportedFactsSchema } from './facts';
// Standalone provider-backed services, resolved via the cradle.
export type { PlexService } from './plexService';
// What each provider type declares, read from its connection class: how it is named in anything
// shown to the user, which type owns each content type's catalog, and how titles are addressed.
export {
  ADDRESS_COLUMN_BY_TYPE,
  contentTypeOfSourceType,
  isMediaServerType,
  isMediaSourceType,
  keepsSetupLists,
  mediaServerOfColumn,
  providerKindOf,
  providerTypeLabel,
  reportersOf,
  reportsFacts,
  SOURCE_OWNER,
  titleIdColumnOf,
} from './providerCatalogue';
// Factories: connections from stored settings, sources from connections. The container
// constructs the factory; consumers receive it and type it from here.
export type { FactReporterInstance, IProviderFactory, ProviderFactory } from './providerFactory';
export type { ProviderListsData } from './providerLists';
// Each provider's stored setup lists, part of the library copy.
export { readProviderLists } from './providerLists';
export type { ProviderListsReader } from './providerListsReader';
export type { RefreshKind, StoredRefreshRecord } from './providerRefresh';
// The library copy's refresh records: when each kind of each provider's data was last refreshed.
export {
  failureMessage,
  readRefreshRecords,
  recordRefreshed,
  recordRefreshFailed,
} from './providerRefresh';
export type {
  ProviderSettingsDraft,
  ProviderSummary,
  SameServer,
} from './providerSettingsService';
// Provider settings — persistence and projection of configured providers.
export { ProviderSettingsService } from './providerSettingsService';
// HTTP surface — this module's procedures of the API contract.
export { createProvidersProcedures } from './providers.procedures';
export type { ProvidersCradle } from './providers.registrations';
// Container contribution — the app builder composes Cradle from this slice
// and calls the registration; classes registered here stay module-private
// unless consumers construct them directly.
export { registerProvidersDependencies } from './providers.registrations';
// Which reads of a refresh are still to be made, over its attempts.
export { RefreshAttempts } from './refreshAttempts';
// Provider roles — the capability vocabulary connections implement.
export type {
  ActuatorTargetId,
  ActuatorTask,
  ActuatorTaskDescriptor,
  AddressColumn,
  FactReporter,
  FoundByTheme,
  MediaActuator,
  TitleFinder,
  TitleIdColumn,
} from './roles';
export type { RunningAutomations } from './runningAutomations';
// Task availability: whether a task may run on a provider instance, asked by automations.
export { offeredTasks, runnableTask } from './taskEnablement';
// The per-target outcome of an actuator task run, reported back to the caller.
export type { TargetResult, TaskReport } from './taskReport';
export type { TmdbService } from './tmdbService';
