# MediaActuator task ownership

Server-side spec: why the actuator half of the system-roles model is shaped the
way the code is. Detailed spec of the **MediaActuator** role, one of three roles a configured system can
play. The surrounding source/identity model (MediaSource) and the fact-reporter role are
`docs/architecture/provider-roles-and-identity.md`.

## The role owns its tasks

A **MediaActuator** is a configured system that exposes actions on media it can address. It is the **sole
authority for what actuator tasks exist**: a configured instance declares its own tasks, each carrying a
runner bound to that instance. A system without the role has no tasks, by construction — which is why a
non-actuator can never be offered one.

```ts
// server/modules/providers/roles.ts
type ActuatorTargetId = number | string;
interface ActuatorTaskParameter { label: string; }
interface ActuatorTaskDescriptor {
  id: string; label: string; destructive: boolean; affects?: 'media';
  parameter?: ActuatorTaskParameter;
}
interface ActuatorTask extends ActuatorTaskDescriptor {
  run(ids: ActuatorTargetId[], parameterValue?: string): Promise<TaskReport>;
}
interface MediaActuator { readonly actuatorType: MetadataProviderType; tasks(): ActuatorTask[]; }
```

A task has two shapes, one extending the other, so projecting the transport shape from the execution shape
is lossless rather than "the full shape with `run` silently dropped by serialization":

- **`ActuatorTaskDescriptor`** — pure data; the transport and discovery shape; serializes complete.
- **`ActuatorTask`** — the descriptor plus a runner **bound to the concrete instance** (`run: (ids) =>
  this.unmonitorMovies(ids.map(Number))`). The execution shape; no cast.

`run`'s ids are always in the actuator's **own addressing space** — source-native numeric ids for
Radarr/Sonarr, `plexRatingKey` strings for Plex-addressed systems (Plex, Tautulli), `jellyfinItemId`
strings for Jellyfin. The executor guarantees the space by construction (see "Non-source execution"
below), so a task never receives an id it cannot address.

`run` returns a `TaskReport` ([`taskReport.ts`](ref:path:server/modules/providers/taskReport.ts)): a map from each id the
task was given to that title's outcome, `done`, or `notDone` or `unconfirmed` with the reason. A task that acts on
several titles through one request answers that request for each of them; a task that sends one request per title
answers each on its own.

Discovery reads the descriptor off the task; the executor reads the runner. Both are derived from the role
instance, so the question "what tasks does this system have" has exactly one answer and one source.

## The vocabulary is realised; only item-addressed tasks belong in it

Every declared task executes against its provider's real API. The
vocabulary was pruned to what the domain and the APIs can actually address before being realised:

- **Radarr** — `unmonitorMovie`, `triggerSearch`, `deleteMovieWithFiles`, `changeQualityProfile`,
  `addTag`, `removeTag` (the last three via `PUT movie/editor`).
- **Sonarr** — the series-side mirror of Radarr's set (`PUT series/editor` for the parameterized three).
- **Plex** — `deleteFromLibrary` (`DELETE /library/metadata/{ratingKey}`), `refreshMetadata`
  (`PUT …/refresh`), `markPlayed`/`markUnplayed` (`/:/scrobble`, `/:/unscrobble`). A `moveToTrash` task
  was pruned as unrealisable: Plex's "trash" is a scanner state for items whose files went missing, not
  an action — no per-item endpoint exists.
- **Jellyfin** — `deleteItem`, `refreshMetadata`, `markPlayed`/`markUnplayed` (per configured `userId`),
  `addToCollection`/`removeFromCollection` (both parameterized: which collection; the latter is
  `addToCollection`'s natural counterpart, same external-collection-id shape).
- **Tautulli** — `deleteWatchHistory` only. Each Plex rating key is looked up both directly
  (`rating_key`: movies, episodes) and as a series (`grandparent_rating_key` — Tautulli logs history per
  played item, so a show's history lives on its episodes), then all matched rows are deleted in one
  `delete_history` call. `terminateStream` (addresses a live playback *session*, no stable item
  identity) and `sendNotification` (no media target at all) were pruned — neither is an action on the
  media collection this system automates.

An action Warden does not yet call is not declared as a task.

## Parameterized tasks carry exactly one value

Some tasks need a target beyond the item ids — *which* quality profile, tag, or collection. Every such
task fits one narrow contract, confirmed against each provider's API: **one parameter, a single-select
provider-native id, transported as a string** (numeric for Radarr/Sonarr profile/tag ids, a GUID for
Jellyfin collection ids — each provider parses its own).

- The descriptor declares it (`parameter: { label }`), so discovery surfaces know a value must be
  captured with the task. A `select` parameter names the list its value is chosen from as
  `optionsRoute`, typed by the contract's `TaskOptionsRoute`: `quality-profiles`, `tags` or
  `collections`, exactly the routes some task names.
- `GET /api/providers/task-options/{route}` answers, per configured instance, its choices for that
  route. A provider offers choices for a route exactly when one of its tasks names it; the procedure
  builds each provider's connection and asks its tasks, never its type. The choices are the instance's
  stored list for the route from the catalog refresh (quality profiles by name, tags by label,
  collections by name). Each answer carries the `lists` refresh record of that instance, so the
  builder can say how current the choices are.
- The automation stores the value (`automations.taskParameter`, nullable) and the executor threads it
  into `run` alongside the ids.
- A parameterized task invoked without its value rejects loudly via `requireParameter` — a missing value
  is a wiring bug, never a case to act on a default.

## Availability is per configured instance, gated by per-instance enablement

Discovery and enforcement are **instance-keyed**, not type-keyed, because two instances of one type can
legitimately differ — a 4K Radarr may enable `deleteMovieWithFiles` while a 1080p Radarr withholds it.

- **Task availability has one owner**,
  [`server/modules/providers/taskEnablement.ts`](ref:path:server/modules/providers/taskEnablement.ts).
  A task may run on a provider instance when Warden offers it (the scope declaration does not defer it
  for the instance's type), the instance declares it (its `tasks()` lists it) and the instance has it
  enabled. `runnableTask(instance, provider, scope, taskId)` returns the task or refuses with a
  `ValidationError` naming which of the three fails; `offeredTasks(instance, provider, scope)` lists the
  instance's declared, offered tasks, each tagged `enabled`.
- **Enablement is per instance**, held in `provider.settings.enabledTasks` (`readEnabledTaskIds`).
- **Default disabled.** A newly configured instance enables no tasks until chosen.
- **Asked at save and at run, not the UI:** `AutomationService.create` reads the provider (an unknown id
  is refused as not found) and asks `runnableTask` before saving; `AutomationExecutor` asks it when
  planning a run, its check or its matches, before any provider HTTP call. A refused run is recorded as
  a run with status error and the reason. Both receive the scope declaration from the container.

One shape serves both consumers: the settings surface lists all of an instance's tasks with their `enabled`
state to toggle; the builder offers the enabled subset.

## Discovery: `GET /api/providers/tasks` is instance-keyed

The `providers.tasks` contract procedure, implemented in
[`server/modules/providers/providers.procedures.ts`](ref:path:server/modules/providers/providers.procedures.ts), returns, per configured provider instance that plays
`MediaActuator`:

```ts
Array<{ providerId: number; type: MetadataProviderType; tasks: Array<ActuatorTaskDescriptor & { enabled: boolean }> }>
```

It lists configured providers, constructs each via `ProviderFactory`, keeps those for which
`isMediaActuator(instance)` holds, and lists each instance's `offeredTasks`: its declared tasks less any
the scope declaration defers (`isOfferedTask`, in [`contract/scope.ts`](ref:path:contract/scope.ts)),
tagged `enabled`. A deferred task names its provider type, because task ids are unique only within a
type. A deferred task is refused where enablement enters as well: a provider update whose
`settings.enabledTasks` names one answers 400. A saved automation whose task is deferred later is
refused at its next run.
Non-actuators emit nothing (every provider type is constructable from the factory's class map) — the
surface advertises only what some configured instance can actually do.

## The executor dispatches through the instance

`AutomationExecutor` binds the specific provider instance by `automation.provider.id`, takes the task from
`runnableTask` (offered, declared and enabled), evaluates the query, and calls
`task.run(ids, automation.taskParameter)` — the runner already bound to the instance — and gives each title the outcome its
id has in the returned `TaskReport`. A user run sends
no `media:changed`: the library copy changes only on the scheduled catalog refresh and enrichment, so
what a run changed shows after the next refresh. `ActuatorTaskDescriptor.affects` ([`roles.ts`](ref:path:server/modules/providers/roles.ts))
still declares whether a task has changed library data by the time it returns; nothing reads it yet, and
it is kept for refreshing what a run just changed (#256).
[`actuatorTaskAffects.test.ts`](ref:path:server/__tests__/modules/providers/actuatorTaskAffects.test.ts) pins every task that leaves it off. The system jobs (`system:enrichment`, and `system:identity-resolution`, which is the catalog refresh's task id) are
separate: internal jobs run via `SystemTaskRunner`, not actuator tasks, and absent from the discovery
surface.

**What an automation would act on now.** `AutomationExecutor.matches`
([`automationExecutor.ts`](ref:path:server/modules/automations/automationExecutor.ts)) answers, by a saved
automation's id, the titles its run would target now. It runs the same private `planRun` a real run uses (task
lookup, enablement, include-minus-exclude query evaluation, actuator id translation) on the library copy as it
stands, and never calls `task.run` or records a run, so the matches and the run cannot drift: a Plex or Tautulli
automation's matches are only the titles with a Plex id, exactly as a run would target them. Each title is named
by its identity's title and year, the name a run item records. The check (`readiness`) loads the automation the
same way and counts the same plan. It is served a page of at most 100 titles at a time
(`automations.matches`), and the automation's row opens it in one step from its "Would act on N titles"
line ([`WouldActOn`](ref:path:src/components/AutomationRow/WouldActOn.tsx)), listing the titles with the
[`TitleList`](ref:path:src/components/TitleList/index.tsx) the Runs page lists a run's items with. An
unsaved automation has no matches; viewing them is never required (north-star belief 7).

The descriptor's `destructive` flag marks a task "Destructive" in the automation builder's task list
([`src/components/AutomationBuilder/index.tsx`](ref:path:src/components/AutomationBuilder/index.tsx)), and the
builder saves a destructive automation like any other: it counts nothing and asks for no confirmation.

The flag also decides whether Run Now confirms. In the automation row
([`src/components/AutomationRow/index.tsx`](ref:path:src/components/AutomationRow/index.tsx)), Run Now of a
destructive task, or of one the catalogue no longer describes (it could be destructive), opens
[`RunConfirmation`](ref:path:src/components/AutomationRow/RunConfirmation.tsx) at once. It names the task as
destructive, lists the reasons the row's check already holds that the run will be skipped with that check's
"As of" line, and can be confirmed before the check answers; it carries no count and reads nothing again. A
non-destructive Run Now starts at once. The run reads the library copy when it plans, after its status and
blocking checks, and acts on that read; nothing is carried from the confirmation to the run.

**Run safety.** A run is written as `running`, with its targets, before its task acts, and finished in place, so a restart mid-task leaves a record: startup closes any run still `running` as failed, stating some items may have changed, and leaves its items not confirmed. Every task answers with a report of each title as done, not done or not confirmed, with the reason when there is one. For a task the service queues, `done` means the service accepted the command for that title, not that it finished. A run
is an error when any title is not done or not confirmed; its message counts each of the two and gives each reason once, and
each run item stores its outcome. A run already under way when its provider is pointed at another server finishes on the server it started with and records its outcomes there; the next run reads the new server only once it has been read. A title is not confirmed from the moment its run starts, and stays so when the provider may
have acted but gave no clear answer (a timeout, a 5xx, a dropped connection). Only a refusal that proves nothing was done (a
4xx answer, or the key refused) makes a title not done. The outcomes are saved once, when the run ends, so a run cut off by a
restart leaves every title not confirmed. A run ends only once every request it sent has been answered or given up on, and at
most four per-title requests are open at once. Before acting, a user run is skipped with its reason while any query, included or excluded, has a filter readiness finding that needs a fix ([`server/modules/media/filterReadiness.ts`](ref:path:server/modules/media/filterReadiness.ts)): among them a reported-fact filter no connected provider can supply, since a title with no stored value matches neither side of a filter, so an include misses it and an exclude on it protects nothing. A field no title holds a value for raises nothing: Warden believes a provider's successful refresh, so a value no title holds is the truth (north-star belief 6). Nothing is signed off. A destructive run is never skipped for its size (north-star belief 7): one that would act on more than half of what it could act on (20 or more) still acts. What it could act on is its own copies for a catalog-owning actuator, the titles linked to its media server for any other. The automation's check flags that large share for review (`largeShare`, [`AutomationReadinessSchema`](ref:path:contract/automations.ts)) and never lists it among its problems, so a flag never reads as a reason the run will be skipped. The automation's row shows the flag under it ([`src/components/AutomationRow/LargeShareFlag.tsx`](ref:path:src/components/AutomationRow/LargeShareFlag.tsx)), and that is the only warning: Warden has no push channel, so belief 7's warning "well before the schedule reaches it" depends on the owner opening the Automations page before the run. That is a departure, recorded Open in the [fracture ledger](fracture-ledger.md). Runs through one provider take turns, each using the automation as it stands when its turn comes. An excluded query protects the whole title from every actuator: a title that meets it, through any active instance's copies, is not selected (north-star belief 3). A second Run Now on a running automation answers 409, and so does deleting it, since its task would carry on acting for an automation the owner has removed, or deleting the provider it acts in, which deletes the automation.

## Non-source execution: id translation through the identity graph

Earlier phases derived target ids by evaluating the automation's query against the provider instance **as
a `MediaSource`** — valid only while the actuator is also a catalog owner. That conflation is resolved:
the executor branches on `isMediaSourceType(providerSettings.type)`, which reads the provider type's
declared `source` capability
([`server/modules/automations/automationExecutor.ts`](ref:path:server/modules/automations/automationExecutor.ts)).

Both plan on the library copy ([`LibraryCache`](ref:path:server/modules/media/libraryCache.ts)) as it
stands; no run reads a provider's library live.

Both start from one evaluation: `MediaQueryEngine.select` over every active source instance's copies
with the automation's included and excluded queries, answering the titles selected (north-star
belief 3: a title meets a condition when any copy of it does, and an exclusion protects all of it; a title whose excluded fact is unknown is left out, not acted on). An
automation acts only in its own service, so the actuator decides what of those titles it acts on:

- **Source actuator (Radarr/Sonarr):** its own instance's copies of the selected titles, including a
  title selected only through another instance's copy; their native ids feed the task directly, one
  target per copy.
- **Non-source actuator (Plex/Jellyfin/Tautulli):** it owns no catalog, so it acts on every id the
  selected titles are linked to in its media server, read by `actuatorIdOf`
  ([`server/modules/media/actuatorIdResolver.ts`](ref:path:server/modules/media/actuatorIdResolver.ts)).
  A title the catalog refresh has not linked drops out (there is no id to address). Each title acted on
  is one target, recorded as one run item by its first copy's `media_item` id, so the run's item count,
  its history, its check's count and its matches count the same titles. The link model holds one media-server id per
  title, which departs from belief 3 when a media server holds several editions of a title; the
  fracture ledger records it, and that a media-server run's history reads a source copy's state.

Translation is keyed by **addressing space, not provider**: Tautulli has no id space of its own — it
reports entirely against Plex rating keys — so it declares `addressedBy: 'plexRatingKey'` and shares
Plex's column, while Plex and Jellyfin declare `mediaServer` for theirs. `ADDRESS_COLUMN_BY_TYPE` and
`MEDIA_SERVER_BY_COLUMN` are derived from those declarations
([`providerCatalogue.ts`](ref:path:server/modules/providers/providerCatalogue.ts)); the executor still
reads them as tables keyed by provider type, a departure recorded in the fracture ledger. The catalog refresh links titles to Plex and Jellyfin items (`runForPlex`,
`runForJellyfin`, [`server/modules/providers/catalogRefreshJob.ts`](ref:path:server/modules/providers/catalogRefreshJob.ts))
and clears links to titles the server's answer no longer names.

## How it is wired

- [`server/modules/providers/roles.ts`](ref:path:server/modules/providers/roles.ts) — `MediaActuator` / `ActuatorTask` / `ActuatorTaskDescriptor` contracts,
  `ActuatorTargetId`, `requireParameter`, `isMediaActuator`.
- [`server/modules/providers/taskReport.ts`](ref:path:server/modules/providers/taskReport.ts) — `TaskReport` and `TargetResult`; `actOnEach` sends one request per
  title and answers each by its own result, at most four open at once; `actOnBatches` sends the titles in groups, one request after another, and each request answers for its own group (Jellyfin collections, 100 titles each, because the ids travel in the address); `actOnAll` sends one request for all titles and
  gives its answer to each.
- `RadarrProvider`, `SonarrProvider` — `tasks()` bound to real API calls (bulk editor endpoints for the
  parameterized three); the delete tasks send one request per title.
- `PlexProvider`, `JellyfinProvider`, `TautulliProvider` — `implements MediaActuator`, every task bound
  to its provider's real API.
- [`server/modules/media/actuatorIdResolver.ts`](ref:path:server/modules/media/actuatorIdResolver.ts) — non-source id translation through the identity graph.
- [`server/modules/providers/taskEnablement.ts`](ref:path:server/modules/providers/taskEnablement.ts) — task availability: `runnableTask`, which save and run
  ask, and `offeredTasks`, which discovery lists.
- [`server/modules/providers/providerFactory.ts`](ref:path:server/modules/providers/providerFactory.ts) — constructs every configured type from the class map so
  discovery can ask any instance for its role.
- [`server/modules/automations/automationService.ts`](ref:path:server/modules/automations/automationService.ts), [`automationExecutor.ts`](ref:path:server/modules/automations/automationExecutor.ts) — ask task availability at save and at run.
- [`server/modules/providers/providers.procedures.ts`](ref:path:server/modules/providers/providers.procedures.ts) — instance-keyed discovery of tasks and of each task's
  parameter choices.

## The client derives, holds no catalogue

The client reads the instance-keyed `GET /api/providers/tasks` and holds no task catalogue of its own.
`useProviderTasks` ([`src/hooks/useProviderTasks.ts`](ref:path:src/hooks/useProviderTasks.ts)) fetches the instance-keyed availability; the builder
([`src/components/AutomationBuilder`](ref:path:src/components/AutomationBuilder/index.tsx)) offers each configured instance's **enabled** tasks, joining the
instance name from settings; [`ProviderCard`](ref:path:src/components/ProviderCard/index.tsx) lists an instance's tasks with their server `enabled` state to
toggle (default off — the old client default-on heuristic is gone). The hand-maintained catalogue is
retired: `src/lib/tasks.ts` is deleted, so nothing client-side declares what tasks exist. The JSON-honest descriptor carries no `description`, so
the UI does not show one.

### Left-out titles

Matches, the check and a run record hold the same left-out titles. The matches list only the titles a run
would act on. The check counts them, and counts the titles it leaves out for an unknown fact that the
acting service could reach, with the facts they lack. A run stores that note with its targets, so it
outlives the library copy the run was planned from; a run skipped before planning stores none.
