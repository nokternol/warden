/**
 * Public interface of the media module.
 *
 * Everything the HTTP layer and other modules may consume from the media
 * domain is exported here, chosen export by export — this is a designed
 * contract, not a barrel. Anything not exported is module-private, and a
 * growing export list is a design smell to challenge.
 */

// Non-source actuator addressing: a copy's title in the actuator's own id space, from the ids
// the catalog refresh linked.
export { actuatorIdOf, isAddressedActuator } from './actuatorIdResolver';
// Enrichment's data access: each reporter's stored facts.
export { EnrichmentQueries } from './enrichment/enrichment.queries';
export type { EnrichmentJobFactoryDeps } from './enrichmentJobFactory';
// Enrichment — the job that stores each provider's facts.
export { EnrichmentJobFactory } from './enrichmentJobFactory';
export type {
  FilterAnswer,
  FilterList,
  FilterReadiness,
  ReadinessInputs,
} from './filterReadiness';
// Filter readiness — the one place a filter list's findings are raised, worded and given a
// consequence. Facts are read once per request; the judging and answers are pure.
export { filterAnswer, findingsFor, needsFix } from './filterReadiness';
export type { Library, LibraryCache, LibraryCopy, ReporterReliability } from './libraryCache';
// The in-memory copy of the library every feature reads, and the records saying how current it is.
export { recordsFor, reporterReliability } from './libraryCache';
export { createBackdropsProcedures } from './media.backdrops.procedures';
// HTTP surface — the media procedures of the API contract. Absorbs the
// rules, backdrops, and search route-drawn modules; each keeps its own URL.
export { createMediaProcedures } from './media.procedures';
export type { MediaCradle } from './media.registrations';
// Container contribution — the app builder composes Cradle from this slice
// and calls the registration; classes registered here stay module-private
// unless consumers construct them directly.
export { registerMediaDependencies } from './media.registrations';
export { createRulesProcedures } from './media.rules.procedures';
export { createSearchProcedures } from './media.search.procedures';
// The canonical item shape a library copy carries: its catalog record and reported facts.
export type { MediaItem } from './mediaItem';
// The one evaluation of the catalog: which titles a set of conditions selects among copies.
export type { MediaQueryEngine } from './mediaQueryEngine';
export type { MediaSourceDescriptor } from './mediaSourceFactory';
// Owner-type policy: which provider type owns each content type, and its
// active instances.
export { sourceOwnership } from './mediaSourceFactory';
export type { NormalizedMovie } from './movie';
// Per-provider DTO → canonical shape translation.
export { normalizeRadarrMovie, normalizeSonarrSeries } from './normalizeMedia';
// The rule vocabulary and its client-facing projection.
export type {
  MediaRule,
  MediaRuleDescriptor,
  RangeValue,
} from './ruleRegistry';
export { getRule, MEDIA_RULES, suppliersOf } from './ruleRegistry';
export type { NormalizedSeries } from './series';
