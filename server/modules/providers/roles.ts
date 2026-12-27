import type { ProviderTypeDescriptor, TaskOptionsRoute } from '@contract/providers';
import type { ContentType } from '@contract/schemas';
import type { MetadataProviderType } from '@server/database/schema';
import type { RadarrMovie } from './connections/answers/radarr';
import type { SonarrSeries } from './connections/answers/sonarr';
import type { ProviderKind, ReportedFactKey, ReportedFacts } from './facts';
import type { TaskReport } from './taskReport';

/** A title's media-server id columns, as the catalog refresh links them. */
export type AddressColumn = 'plexRatingKey' | 'jellyfinItemId';

/** The title id column a reporter's answers are matched by. */
export type TitleIdColumn = 'tmdbId' | AddressColumn;

/**
 * What a provider type can do beyond running tasks, declared once on its connection class:
 *  - `source`: owns that content type's catalog, and so supplies its catalog facts;
 *  - `mediaServer`: is the media server that titles' `<column>` links point into, and addresses
 *    titles by that column;
 *  - `addressedBy`: addresses titles by a column it is not the media server for;
 *  - `providerKind`: the kind of fact reporter it is, for a type whose kind `mediaServer` does not
 *    already say (a media server is always `'mediaServer'`);
 *  - `facts`: the reported facts it reports (`reports`), and, for a type with no address column,
 *    the title id its answers are matched by (`matchedBy`).
 * Running tasks is declared by implementing `MediaActuator`; declaring `facts` requires
 * implementing `FactReporter`.
 */
export interface ProviderCapabilities {
  readonly source?: ContentType;
  readonly mediaServer?: AddressColumn;
  readonly setupLists?: true;
  /** Finds titles by theme for the additions; the class must construct a `TitleFinder`. */
  readonly titleFinder?: true;
  readonly addressedBy?: AddressColumn;
  readonly providerKind?: ProviderKind;
  readonly facts?: {
    readonly reports: readonly ReportedFactKey[];
    readonly matchedBy?: 'tmdbId';
  };
}

/**
 * A provider type's catalogue entry, carried by its connection class as `catalogueEntry`: how
 * the type is presented and reached (the contract's provider type descriptor, less `type`, which
 * the class map's key supplies) and what it can do.
 */
export type ProviderTypeEntry = Readonly<
  Omit<ProviderTypeDescriptor, 'type' | 'defaultPort' | 'defaultUrl'>
> &
  ProviderAddress & {
    readonly capabilities: ProviderCapabilities;
  };

/**
 * Where a provider type is reached: a self-hosted type gives the port it answers on by default,
 * for the owner's machine; a hosted type, with no machine to enter, carries the one URL every
 * instance uses.
 */
type ProviderAddress =
  | { readonly defaultPort: number; readonly defaultUrl?: undefined }
  | { readonly defaultUrl: string; readonly defaultPort?: undefined };

/**
 * The setup lists role: a list a service holds that a task chooses from. The catalog refresh
 * keeps each list a connection answers; a list it does not answer is skipped.
 */
export interface SetupLists {
  getTags?(): Promise<Array<{ id: number; label: string }>>;
  getProfiles?(): Promise<Array<{ id: number; name: string }>>;
  getRootFolders?(): Promise<Array<{ id: number; path: string }>>;
  getLanguageProfiles?(): Promise<Array<{ id: number; name: string }>>;
  getCollections?(): Promise<Array<{ id: string; name: string }>>;
}

/**
 * The source role: a connection that owns a content type's catalog. It answers the first three
 * setup lists (Sonarr also answers language profiles); `MovieSource` and `SeriesSource` add the
 * catalog itself. A class declaring `source` must construct one.
 */
export interface MediaSource extends SetupLists {
  getTags(): Promise<Array<{ id: number; label: string }>>;
  getProfiles(): Promise<Array<{ id: number; name: string }>>;
  getRootFolders(): Promise<Array<{ id: number; path: string }>>;
  getLanguageProfiles?(): Promise<Array<{ id: number; name: string }>>;
}

/** The source of the movie catalog. */
export interface MovieSource extends MediaSource {
  getMovies(): Promise<RadarrMovie[]>;
}

/** The source of the series catalog. */
export interface SeriesSource extends MediaSource {
  getSeries(): Promise<SonarrSeries[]>;
}

/** The media server `plexRatingKey` links point into: every item, with the ids that link it. */
export interface PlexLinks {
  getAllItems(): Promise<Array<{ ratingKey: string; type?: string; Guid?: { id: string }[] }>>;
}

/** The media server `jellyfinItemId` links point into: every item, with the ids that link it. */
export interface JellyfinLinks {
  getAllItems(): Promise<
    Array<{ Id: string; Type?: string; ProviderIds?: Record<string, string> }>
  >;
}

/**
 * A connection that reports facts about titles, by the title id its declaration names. The answer
 * names every title the service answered about, each with at least one fact; a title it leaves
 * out is unknown to it.
 */
export interface FactReporter {
  readReportedFacts(
    titleIds: readonly (string | number)[]
  ): Promise<Map<string | number, Partial<ReportedFacts>>>;
}

/** A title a finder returned for a theme. */
export interface FoundByTheme {
  tmdbId: number;
  title: string;
  year?: number;
  /** The poster's full address; absent when the service has none. */
  poster?: string;
}

/** The title finder role: a service that takes a theme and answers titles. Each call rejects when the service fails. */
export interface TitleFinder {
  /** The service's id for the theme named exactly `name`, whatever its letter case; null when it has none. */
  findTheme(name: string): Promise<number | null>;
  /** The well-known titles that carry the theme, best known first. */
  findTitles(query: { contentType: ContentType; themeId: number }): Promise<FoundByTheme[]>;
  /** The names of the themes a title carries. */
  themesOf(title: { contentType: ContentType; tmdbId: number }): Promise<string[]>;
  /** The address of the title's page in the service, for the owner to open. Makes no request. */
  linkTo(title: { contentType: ContentType; tmdbId: number }): string;
}

/** Resolves a series' TVmaze id from its TheTVDB id, for the catalog refresh. */
export interface TitleLookup {
  lookupByTvdbId(tvdbId: number): Promise<{ id: number } | null>;
}

/** One field within a `fields`-shaped parameter — see `ActuatorTaskParameter`. */
export interface ActuatorTaskParameterField {
  key: string;
  label: string;
  kind: 'select' | 'text' | 'boolean';
  /** Present when `kind` is `'select'` — see `ActuatorTaskParameter`'s `optionsRoute`. */
  optionsRoute?: TaskOptionsRoute;
}

/**
 * Declares the value(s) a task takes, carried with the automation and passed
 * to `run` at execution time. Discovery surfaces read this to know a value
 * must be captured with the task, and how to render its control:
 *  - `select`: one value chosen from a provider's setup lists as last refreshed (a quality
 *    profile, a tag, a collection). `optionsRoute` names the all-instances-
 *    keyed discovery route (shaped like `getTasks`) the client fetches
 *    choices from.
 *  - `text`: one freeform string value (e.g. a comment body).
 *  - `fields`: more than one value, each its own `select`/`text`/`boolean` —
 *    JSON-encoded together as the task's single transported parameter string.
 * The value always transports as a string — numeric id spaces parse their own.
 */
export type ActuatorTaskParameter =
  | { type: 'select'; label: string; optionsRoute: TaskOptionsRoute }
  | { type: 'text'; label: string }
  | { type: 'fields'; label: string; fields: ActuatorTaskParameterField[] };

/**
 * The pure-data projection of an actuator task: how it is presented (`id`,
 * `label`, `destructive`), what data scope it touches (`affects`), and the
 * parameter it requires, if any. This is the transport and discovery shape —
 * it serializes complete, carrying no runner.
 */
export interface ActuatorTaskDescriptor {
  id: string;
  label: string;
  destructive: boolean;
  /**
   * `'media'` declares that, by the time `run` returns, the task has changed library data in
   * the upstream service: which titles exist, monitored state, files, quality profile, tags,
   * play state, collection membership, metadata — anything the library copy holds. Leave it
   * off only when the task changes no library data by the time `run` returns, such as a task
   * that starts an upstream background command (search, refresh, rescan) whose effect lands
   * later. If unsure, declare it.
   *
   * Nothing reads this yet: the library copy changes only on the scheduled catalog refresh and
   * enrichment. It is the declaration a refresh of what a run just changed will read (#256).
   * `actuatorTaskAffects.test.ts` lists every task that leaves it off, so a new task must
   * take a side.
   */
  affects?: 'media';
  parameter?: ActuatorTaskParameter;
}

/**
 * An id in the actuator's own addressing space: source-native numeric ids for
 * catalog-owning actuators (Radarr/Sonarr), `plexRatingKey` strings for
 * Plex-addressed systems (Plex, Tautulli), `jellyfinItemId` strings for
 * Jellyfin. The executor guarantees the space by construction — a task never
 * receives an id it cannot address.
 */
export type ActuatorTargetId = number | string;

/**
 * A descriptor plus its runner, bound to the concrete provider instance (no
 * cast). The execution shape: the executor reads `run`, discovery reads the
 * descriptor it extends — projecting one from the other is lossless.
 */
export interface ActuatorTask extends ActuatorTaskDescriptor {
  /** Acts on the ids and reports each one's outcome. */
  run(ids: ActuatorTargetId[], parameterValue?: string): Promise<TaskReport>;
}

/**
 * Guards a parameterized task's runner: a declared-parameter task invoked
 * without its value rejects loudly instead of acting on a default — the
 * missing value is a wiring bug (the automation should have stored it), never
 * a case to paper over.
 */
export function requireParameter(taskId: string, value: string | undefined): string {
  if (value === undefined || value === '') {
    throw new Error(`Task "${taskId}" requires a parameter value`);
  }
  return value;
}

/**
 * The runner for a modelled task: a capability declared in the right shape but
 * not yet wired to a real provider call. It rejects on invocation so a modelled
 * task is never silently a no-op; enablement defaulting off keeps it
 * unreachable by accident.
 */
export function modelledRun(taskId: string): (ids: ActuatorTargetId[]) => Promise<void> {
  return () => Promise.reject(new Error(`Task "${taskId}" is not yet implemented`));
}

/**
 * A system that exposes an API to perform actions on media it can address. It
 * is the sole authority for what actuator tasks exist: a configured instance
 * declares its own tasks, each carrying a runner bound to this instance. A
 * system without this role has no tasks by construction.
 */
export interface MediaActuator {
  readonly actuatorType: MetadataProviderType;
  tasks(): ActuatorTask[];
}

/** Whether a constructed provider plays the `MediaActuator` role. */
export function isMediaActuator(provider: object): provider is MediaActuator {
  return 'tasks' in provider && typeof provider.tasks === 'function';
}
