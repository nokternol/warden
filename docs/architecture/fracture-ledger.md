# Fracture ledger — two-designs-for-one-process, tracked to code

A living ledger, not a plan. Extended as each fracture heals or a new
one is found; entries move from Open to Healed, never deleted. Companion to
[`GLOSSARY.md`](ref:path:GLOSSARY.md)
(the settled *names* for concepts once healed), and to whatever `docs/in_progress/` plan is currently
healing an Open entry, when one exists. This doc answers a narrower question than either: **for a named
fracture, what surfaces actually exist in code right now** — verified directly against source, not
against what a plan document claims.

## Why this exists

A "fracture" here is Warden's recurring failure mode: one real-world process (task execution, rule
matching) grows a second, renamed vocabulary at a boundary, so two designs answer one question and can
disagree. Healing one replaces the second vocabulary with a derivation from the authority the north star
([`docs/north-star/`](ref:path:docs/north-star/README.md)) names, which is not necessarily the one that
came first or the one most code uses; it never adds a translator between them (a translator *is* the
fracture, persisted). A heal that unifies on a shape the north star rules out is not a heal: it opens
the next fracture. Code that departs from a north-star statement is recorded here as Open, citing that
statement, whether or not a second vocabulary exists yet.

Plan documents drift from what Stage N actually shipped, and `docs/in_progress/` is deliberately excluded
from the graph (it's a plan, not fact) — so nothing forced a documented cross-check against the live tree
before more code landed. Concretely: `server/modules/filterFields/filterFields.handler.ts` (Phase 2c, real,
tested, mounted, unconsumed) sat undocumented in `docs/architecture/` and was absent from the Phase 4 plan's
own "live places" inventory, so an agent working Stage 1 fresh could easily have stood up a second
descriptors endpoint beside it — reproducing the fracture while believing it was closing one. This ledger
exists so that question — *does a surface already exist for this vocabulary?* — has one place to check that
is graphed, dated, and verified against code, not inferred from a plan.

## Healed

### Titles an automation acted on before any service had answered about them (recorded and healed 2026-12-22)

- **Fracture:** north-star belief 7, "Warden does not run a destructive action when a service it depends
  on failed to answer, or has never been read". The query engine read a fact no service had reported as
  "no", so a title nobody had checked could be selected by an include or let through an exclude: a film
  Plex never showed could be deleted as unwatched.
- **Healed by:** a title is selected only when every fact its conditions use is known for it, judged per
  title by the services that answered about it
  ([`mediaQueryEngine.ts`](ref:path:server/modules/media/mediaQueryEngine.ts),
  [`libraryCache.ts`](ref:path:server/modules/media/libraryCache.ts)). The titles left out are counted on
  the automation's check and kept on its run record.
- **Left open, each its own issue:** the order of Catalog refresh and Enrichment, and facts read through a
  link that was since corrected.

### The request-status rule — Seerr's numbers as Warden's vocabulary (recorded and healed 2026-12-22)

- **Fracture:** north-star belief 8, "Each idea has one name and one way of working". The request-status
  rule restated Seerr's request status numbers, and got one wrong: "Available" selected Seerr's failed
  requests (4), where Seerr's own name for 4 is "failed".
- **Healed by:** the Seerr connection translates each number to a word as it reads the answer
  ([`seerrProvider.ts`](ref:path:server/modules/providers/connections/seerrProvider.ts)), and the words
  are stated once in [`contract/schemas.ts`](ref:path:contract/schemas.ts) (`RequestStatuses`). The
  fact, the filter and the rule's choices all use them.

### Media-server links — two ways to pick a title's id (recorded and healed 2026-12-22)

- **Fracture:** north-star belief 8, "Two ways of answering one question is a defect". Plex linked an item
  by every id it listed, and Jellyfin by its TMDB id, or its TVDB id only when there was no TMDB id. The two
  servers disagreed about which title an item is, and a series could be linked to two titles, so an action
  on one reached the other.
- **Healed by:** one rule in `stampIdentity`, shared by both servers. Every id the item lists is tried, the
  ids of the primary kind of the content type first (read from `PRIMARY_ID`, which `resolveGroup` also
  reads), in the order listed, then the other kind; the search stops at the first id that names a title. Code: [`catalogRefreshJob.ts`](ref:path:server/modules/providers/catalogRefreshJob.ts),
  [`groupResolver.ts`](ref:path:server/modules/providers/groupResolver.ts).

### The Runs page — its own way to its address (recorded and healed 2026-12-14, #280)

- **Fracture:** north-star belief 8, "Each idea has one name and one way of working". The Runs page
  reached its address its own way: it read the router's query by hand, turning the text to a number
  with its own pattern, and sent its own `router.replace` from the Automation box, while the Media
  page reached its address through the address bar. Two ways answered how a page reads and changes its
  own address, and only one ordered changes and gave way to Back and links.
- **Healed by:** the Runs page reads and changes its address through the
  [address bar](ref:path:src/hooks/useAddressBar.ts), and the
  [Runs URL](ref:path:src/lib/runsUrl.ts) is its one reader and writer, reading with the contract's
  `QueryIntSchema`. The automation row's Runs link takes its address from the Runs URL. The address
  bar's send is the only write of a page's own address in `src/`
  ([`address-bar.md`](ref:path:docs/architecture/address-bar.md)).

### Title lookup — two mechanisms, one blocked (recorded 2026-11-01, MVP slice B4 — healed 2026-12-14, MVP slice C7)

- **Fracture:** the title filter and the Search page's cross-provider metadata search both looked up a
  title.
- **Healed by:** Search was deleted on the owner's decision (2026-11-15): it was a development tool for
  seeing what each provider held, not a product feature. The page, its route, procedure, result schema
  and hook, and every connection method, answer schema, factory and mock route only it used are gone.
  The title filter over Warden's own copy is the one title lookup.

### The Media page — its own copy of the owner's choice (recorded 2026-12-06 — healed 2026-12-07, MVP slice C14)

- **Fracture:** against north-star belief 8 ("Two ways of answering one question is a defect") and system
  design §7 (filters and sort in the address bar, nothing duplicated; Save saves the filters behind the
  results on screen), the Media page held a React copy of its filters, sort and tab, read from the
  address bar once (`useMediaFilters`), plus a delayed copy of the title for browsing. Save sent the live
  copy while the results showed the delayed one; "is anything filtered" had two answers; a change to the
  address bar while the page was open was ignored; the sort vocabulary and filter value types were
  declared again on the client.
- **Healed by:** the address bar is the only holder. `src/lib/mediaUrl.ts` reads and writes it;
  `useMediaView` reads it on every render, keeps only the one write it has asked for and not yet seen
  land, and gives results, Save, the badge and Clear one filter list per content type. A typed title is a
  draft in the filter bar until typing pauses. Filter values and the sort vocabulary (`Sort`,
  `SORT_FIELDS`, `SORT_DEFAULT`) are the contract's; client `FilterState`, `MediaFilters` and the page's
  sort table are deleted.
- **Full spec (at time of healing):** `docs/architecture/media-page.md`.

### Actuator tasks (Phase 3)

- **Fracture:** a type-keyed `taskManifest` table (Phase 2) duplicated what `MediaActuator.tasks()` should
  own — the client held its own ~30-task catalogue, detached from what any instance could actually run.
- **Healed by:** the role owns its tasks — `ActuatorTask` / `ActuatorTaskDescriptor`, instance-keyed
  discovery at `providers.handler.ts` (`GET /api/providers/tasks`), per-instance enablement via
  `taskEnablement.ts`. The client derives via `useProviderTasks` and holds no catalogue; the old
  catalogue (`src/lib/tasks.ts`) is deleted and the `tasks` surface removed from `provider-registry.ts`.
- **Full spec (at time of healing):** `docs/architecture/actuator-task-ownership.md`.

### Filter/rule vocabulary (Phase 4 — shipped 2026-07-06)

- **Fracture:** the client independently re-declared the server's rule catalogue — a static `FILTER_FIELDS`
  object (`src/hooks/useMediaFilters.ts`) duplicating each `MEDIA_RULES` entry's renamed key, `dataType`,
  and content-type scope — plus two client-side translators (`KEY_RENAMES` in `useMediaQueries.ts`, the
  server's own `MOVIE_PARAM_TO_KEY`/`SERIES_PARAM_TO_KEY` in `media.handler.ts`) bridging the renamed
  vocabulary back to registry keys at two different boundaries (save, browse).
- **Healed by:** the registry is the single authority, projected once, consumed generically.
  `MEDIA_RULES`/`MediaRule`/`getRule()` in `filterRegistry.ts` own the predicate contract; every
  `*Gte`/`*Lte` bound pair collapsed into one `dataType: 'range'` rule (`{ min?, max? }`), so "one rule =
  one control = one value shape" holds structurally. `GET /api/filter-fields`
  (`media.filterFields.handler.ts`) projects the provider-gated `MediaRuleDescriptor[]` the client reads
  via `useMediaRules` (SWR). `useMediaFilters` (`useMediaFilters.ts`) derives `FilterState = { shared,
  movie, show, movieSort, seriesSort }` from that registry instead of the deleted `FILTER_FIELDS` —
  scoped by content type (not one flat map) because `MEDIA_RULES` intentionally reuses the same key
  (`tagIds`, `qualityProfileIds`, `genres`) across its movie- and show-scoped entries; a flat map holding
  both simultaneously would silently collide on save. `useMediaQueries.save()` persists those registry
  keys directly — `KEY_RENAMES` and the old `toFilterValues()` are deleted. `MediaFilterBar`
  (`index.tsx`) renders **data-driven** from `MediaRuleDescriptor[]`: control type per `dataType`,
  section grouping derived from `contentTypes`/`sourceProviders` (`groupsFor`), collapsing its ~33
  explicit `setX` props to `values` + a single
  `onRuleChange(scope, key, value)`. `MediaContent`/`MediaPage` (`src/pages/media/index.tsx`) updated to
  match.
- **One surface stays a translator, deliberately:** `MOVIE_PARAM_TO_KEY`/`SERIES_PARAM_TO_KEY` +
  `toFilterValues()` in `media.handler.ts` still bridge the browse path's renamed URL params to registry
  keys — its deletion needs the client to emit registry keys for browsing too, which wasn't in this
  phase's scope. `src/lib/mediaQueryAdapters.ts`'s `toBrowseParams()` mirrors it client-side
  (`GET /api/media/movies|series` still expects the old param names) until that translator is retired;
  `toSaveValues()` in the same file is the permanent save-path adapter, not a shim. That translator was
  retired by MVP slice C3; see "Browse and save — two filter encodings" below.
- **Deliberate behavior refinement, not a preserved bug:** `hasFile` is declared shared
  (`contentTypes: ['movie', 'series']`) in the registry, but the old hand-built `MediaFilterBar` only ever
  rendered it in the Movies section — series were never filterable by file presence via UI despite the
  registry always allowing it. The generic renderer now offers it in both sections when both providers are
  configured, since nothing about the field is actually movie-specific.
- Migrations `0007_query_model_rewrite.sql` (historical rename rewrite) and
  `0013_media_rule_range_collapse.sql` (historical range-collapse rewrite) are left as-is — not live
  duplication.
- **Spec (at time of healing):** the `MediaRule` / `MediaRuleDescriptor` entry in
  `docs/architecture/VOCABULARY.md` (mirroring `ActuatorTask`/`ActuatorTaskDescriptor` for Phase 3).

### MediaSource ownership vocabulary (spotted 2026-07-06 — healed 2026-07-07, North Star Phase 1)

- **Fracture:** the server has a single authority for "which provider type owns this content type" —
  `OWNER_TYPE` in `mediaSourceFactory.ts` (`{ movie: RADARR, show: SONARR }`) — but the client never read
  it: `MediaPage`'s empty-state gating spelled `configuredTypes.has('RADARR'|'SONARR')` literally,
  agreeing with the authority by coincidence, not by construction.
- **Healed by:** the authority is projected once and derived generically. `sourceOwnership()` (beside
  `OWNER_TYPE` itself) maps each `ContentType` to `MediaSourceDescriptor { contentType, ownerType,
  configured }`, joining active instances via `ProviderSettingsService.activeTypes()` (extracted — the
  same join `media.filterFields.handler.ts` already did). `GET /api/media/sources` (`media.handler.ts`)
  serves it; the client reads it via `useMediaSources` (SWR), and `MediaPage`
  (`src/pages/media/index.tsx`) derives both the empty-state gating **and its copy** (provider name via
  `PROVIDER_REGISTRY[ownerType].label`) from the projection — the literal checks and the
  `providersLoaded` gate are deleted. A change to `OWNER_TYPE` now flows to the client by construction.
- **Adjacent, deliberately untouched:** `MediaFilterBar`'s `groupsFor` (`index.tsx`) still spells
  `'RADARR'`/`'SONARR'` when grouping shared rules — but it reads them off each rule's own
  server-provided `sourceProviders`, a naming-convention dependency rather than a duplicated authority.
  Worth the next person's awareness, not necessarily a fix.

### Server layering — three designs for "where does feature logic live" (recorded 2026-07-07 — healed 2026-07-10, North Star Phase 8)

- **Fracture:** not a vocabulary split but the same shape one level up — multiple designs answered the
  structural question "which layer owns this code," so every new feature re-litigated it. The surfaces,
  verified against the tree as each phase shipped:
  - **Doc fiction as a third design (pruned 2026-07-07):** the server READMEs and the deleted
    `docs/agent/architecture.md` described a boilerplate "clean architecture" on TypeORM —
    `DataSource`, entities, repositories — while the code was Drizzle (`server/database/index.ts`:
    `DrizzleDb`, `getDb()`). Agents reading those docs built against an ORM that wasn't installed.
- **Healed by — infrastructure has one home (North Star Phase 2, 2026-07-08):** `server/kernel/` became
  the sole home for everything infrastructural with no domain meaning: `config`, `env`, `errors`,
  `logger`, `eventBus`, `defineRoute`, `middleware/`, and `db.ts` — the database-handle surface
  re-exporting the `DrizzleDb` contract from `server/database/`, which stayed the schema + migrations
  home. Zero imports from the old locations remained (`server/config.ts`, `server/errors.ts`,
  `server/logger.ts`, `server/env.ts`, `server/middleware/`, `server/services/eventBus.ts`,
  `server/utils/defineRoute.ts` are gone); the direction rule held — kernel imports no service or
  module. `server/container.ts` — the app's assembly layer — was rebuilt on `server/kernel/container.ts`'s
  `createKernelContainer()` mechanism rather than duplicating config/db/eventBus registration itself
  (closed 2026-07-09).
- **Healed by — providers is the first full feature module (North Star Phase 3, 2026-07-08):**
  `server/modules/providers/` took on the provider domain end to end beside the transport files it
  already had: the connections (`connections/` — the base plus one class per external system), `roles.ts`,
  `mediaSource.ts` (relocated again in Phase 8, see below), `mediaSourceFactory.ts`, `providerFactory.ts`,
  `taskEnablement.ts`, the provider settings service, `plexService`, `tmdbService`, `keyResolver`, and the
  identity-resolution job + factory. Everything outside the module imported only the crafted public
  interface (`index.ts`); zero old-path imports remained.
- **Healed by — media is the second full feature module (North Star Phase 4, 2026-07-09):**
  `server/modules/media/` took on normalize, the domain shapes, the rule registry, the query engine, and
  enrichment: `movie.ts`/`series.ts`, `mediaItem.ts`, `normalizeMedia.ts`, `filterRegistry.ts`,
  `mediaQueryEngine.ts`, `enrichmentMerge.ts`, `enrichmentJob.ts` + `enrichmentJobFactory.ts`, and absorbed
  the three route-drawn `filterFields`/`backdrops`/`search` modules as `media.filterFields.*`/
  `media.backdrops.*`/`media.search.*` beside the pre-existing `media.handler.ts`. `server/domain/`,
  `server/utils/filterRegistry.ts`, `server/utils/ratingsAggregation.ts`, `server/providers/normalizeMedia.ts`,
  and `server/jobs/` were deleted. `index.ts` became the crafted public interface.

  A code-review gap closed 2026-07-09: `ratingsAggregation.ts` was flagged as misplaced — it aggregates
  ratings from `TmdbProvider`/`OmdbProvider`/`TvMazeProvider` DTOs and has no dependency on any media
  type, so it moved to `server/modules/providers/ratingsAggregation.ts`, module-private there.

  **Correction (dated addendum, 2026-07-10):** this paragraph originally recorded, as current fact, that
  the enrichment mechanics needing only providers' own vocabulary moved to
  `server/modules/providers/enrichment/`, and that `MediaSource`/`MediaEnricher` stayed in
  `providers/mediaSource.ts` and `providers/roles.ts` as a deliberate, narrow `providers → media`
  exception. Both were true when Phase 4 shipped (2026-07-09) and false the next day: commit `d944ea7`
  relocated both role contracts and their enrichment mechanics into `modules/media/`, eliminating the
  exception. See the dedicated entry below, "North Star exception vs. shipped code," for the full
  account of how that was caught and corrected.
- **Healed by — mediaQueries is the third full feature module (North Star Phase 5, 2026-07-09):**
  `server/modules/mediaQueries/` took on the construction of filters over enriched source data:
  `mediaQueryService.ts` (`MediaQueryRecord` CRUD, filter-value persistence, query health), beside the
  transport files it already had. `index.ts` became the crafted public interface — `MediaQueryService`,
  `MediaQueryRecord`, `MediaQueryValue`, the health types, `createMediaQueryRoutes`; `server/services/`
  no longer had a `mediaQueryService.ts`. Added `mediaQueries.registrations.ts`.

  This surfaced a pre-existing, un-flagged direction violation: `media/mediaQueryEngine.ts` imported
  `FilterValueEntry` from `services/mediaQueryService.ts` — `media → mediaQueries`, backwards from the
  declared `mediaQueries → media` direction, invisible before mediaQueryService had a module boundary to
  cross. `FilterValueEntry` moved to `filterRegistry.ts` beside `FilterValue` and joined media's crafted
  interface.
- **Healed by — automations is the fourth full feature module (North Star Phase 6, 2026-07-09):**
  `server/modules/automations/` took on `automationService.ts`, `automationExecutor.ts`,
  `automationRunService.ts`, and `automationScheduler.ts` (formerly `server/cron/`, now dissolved),
  beside the transport files it already had. `index.ts` became the crafted public interface. Verified the
  dependency direction held: automations imported only the `media`, `mediaQueries`, `providers`
  interfaces and kernel, never query internals.

  `combinationEvaluator.ts` was planned to move to `modules/automations/` too, but its only consumer was
  `media/mediaQueryEngine.ts` — moving it would have created a real `media → automations`
  reverse-direction violation the moment it crossed a module boundary, mirroring the
  `ratingsAggregation.ts` (Phase 4) and `FilterValueEntry` (Phase 5) corrections. It moved to
  `server/modules/media/combinationEvaluator.ts` instead, module-private there.
- **Healed by — auth and system are the fifth and sixth full feature modules (North Star Phase 7,
  2026-07-09):** `server/modules/auth/` took on `authService.ts` and `drizzleStore.ts` (the session
  store; schema/migrations stayed in `server/database/`), beside its transport files.
  `server/modules/system/` resolved the "one name, two homes" collision — HTTP liveness
  (`server/modules/health/`) and system self-healing (`server/health/`: `ensureSystemJobs`,
  `failedStateMiddleware`, `systemHealthCheck`) merged with `systemTaskRunner.ts` under one module and one
  name. Both added a `<module>.registrations.ts`; `server/container.ts`'s inline registration block
  became empty — every `Cradle` entry came from `KernelCradle` or a module's `<Module>Cradle`.
  `server/services/`, `server/health/`, `server/domain/`, `server/utils/`, `server/jobs/`, and
  `server/cron/` were all deleted. `server/modules/settings/` got a minimal `index.ts` too, for
  consistency — it has no domain logic of its own, only `providerSettingsService` from providers.
- **Healed by — enforcement and closure (North Star Phase 8, 2026-07-10):** the eight-module surface
  converged on by Phases 2–7 — `kernel`, `providers`, `media`, `mediaQueries`, `automations`, `auth`,
  `system`, `settings` — is now mechanically enforced, not just documented. A repo-root
  `.dependency-cruiser.cjs` config, run in CI via `yarn depcruise:ci` alongside `lint:ci`/`typecheck`/
  `test:run`, fails on any cross-module import that bypasses a module's `index.ts` or crosses in a
  direction the design doesn't declare. This is what keeps the fracture from reopening: the next
  boundary-crossing import fails at PR time instead of surviving to the next manual review, which is how
  Phases 4, 5, and 6 each found their own direction violations. Full design:
  `docs/architecture/server-architecture.md`.

### North Star exception vs. shipped code — `providers → media` exception eliminated, doc didn't follow (recorded and healed 2026-07-10)

- **Fracture:** the North Star declared one narrow, deliberate exception to its default
  `media → providers` direction — providers' `MediaSource`/`MediaEnricher` role contracts referenced
  media's `MediaItem` type directly, because a role contract has to name the shape it operates on.
  Commit `d944ea7` ("Provider/media boundary: media owns MediaSource/MediaEnricher, providers stop
  importing media") relocated both role contracts into `modules/media/` and inverted their adapters to
  import provider connection classes instead, eliminating the exception entirely — the direction became
  plain `media → providers` with nothing left to except. The North Star doc
  (`docs/intent/server-architecture-north-star.md` at the time), `VOCABULARY.md`'s `MediaSource`/
  `MediaEnricher`/`MediaItem` rows, `docs/architecture/media-enricher-role.md`'s code snippet and file
  references, and this very ledger's Phase 4 "Healed by" paragraph above all kept describing the old
  exception and the old file locations as current fact after the code had already changed underneath
  them, until Phase 8 caught and corrected all four.
- **How it misled:** this is the same "doc infected by drift" failure mode this ledger's own "Why this
  exists" section names (the `SavedMediaQuery` vocabulary table going stale) — except this instance was
  inside the ledger itself, in the entry whose stated job is "what surfaces actually exist in code right
  now — verified directly against source." Anyone, human or a `graphify query`, trusting the Phase 4
  paragraph or any of the three docs above got a wrong file path and a design principle that no longer
  held.
- **Healed by:** `docs/architecture/server-architecture.md` (promoted from `docs/intent/` in
  the same phase) now describes the shipped, exception-free state: `MediaSource`/`MediaEnricher` are
  media-owned role contracts (`modules/media/mediaSource.ts`, `modules/media/enrichment/enricher.ts`);
  provider connection classes implement nothing directly, they are bound to these roles by media-owned
  adapters (`sourceAdapters.ts`, `enrichment/enricherAdapters.ts`) that import the provider connection
  classes from providers' public interface. `VOCABULARY.md` and `media-enricher-role.md` were corrected
  to the same real locations and direction in the same phase, and the Phase 4 paragraph above carries a
  dated addendum pointing here rather than being silently rewritten with no trace that it once said
  something else. The dependency-cruiser check added in this phase (see the "Server layering" entry
  above) now makes a reverse `providers → media` edge, sanctioned or not, fail CI — the doc and the code
  can no longer drift apart silently the way they did here.

### MediaQuery naming residue — the `SavedMediaQuery` second vocabulary (recorded 2026-07-07 — healed 2026-07-09, North Star Phase 0)

- **Fracture:** one concept, two names at the HTTP/client boundary. The settled vocabulary (see
  `VOCABULARY.md`) is `MediaQuery` / `MediaQueryRecord` — "saved" is a state of a database entity, not a
  name — and the server already spoke it: `MediaQueryService` (cradle key `mediaQueryService`),
  `MediaQueryRecord`, tables `media_queries` / `media_query_filter_values`, canonical route
  `/api/media-queries`. The old vocabulary survived as a live translator at the HTTP boundary:
  `server/modules/index.ts` mounted `/api/saved-queries` as a back-compat alias, and the client still
  called it — `useMediaQueries` (`KEY`), `QuerySourceList` (preview URLs, plus a `savedQueries` prop fed
  from `AutomationBuilder`).
- **How it misled:** this doc set itself was infected — the class-level rename shipped 2026-06-24
  (`SavedMediaQueryService` → `MediaQueryService`, `SavedMediaQueryRecord` → `MediaQueryRecord`,
  `useSavedQueries` → `useMediaQueries`), but the core model's Ubiquitous Language table kept recording
  the *deprecated* names as canonical, sending anyone who trusted the table hunting for classes that no
  longer existed (fixed 2026-07-07 when the vocabulary moved to `VOCABULARY.md`).
- **Healed by:** deleting the second vocabulary rather than translating it. The client speaks only the
  canonical route: `useMediaQueries.ts` (`KEY = '/api/media-queries'`), `QuerySourceList` (preview URLs
  via a single `previewUrl()`, prop renamed to `queries`, fed from `AutomationBuilder`). The
  `/api/saved-queries` alias mount is deleted from `server/modules/index.ts`;
  `mediaQueryRoutes.integration.test.ts` pins the canonical path. Test vocabulary followed (MSW
  `mediaQueriesHandlers`, integration mounts, contract-test labels).

### Client/server bridge — the API declared three times (recorded and healed 2026-10-03, MVP slice C0)

- **Fracture:** one process (calling the API) had three hand-kept descriptions that could disagree. The
  server declared routes with `defineRoute` in per-module `*.routes.ts`/`*.handler.ts` pairs, fewer than
  half with a response schema, and imported the shared schemas from the client's `src/lib/api/schemas.ts`.
  The client hand-wrote every `/api/...` URL in a dozen local SWR fetchers, each casting `json.data` to the
  type it hoped for, while `/api/filter-fields` answered without the envelope every other route used. MSW
  mocks were a third copy. Nothing failed when one side changed alone: a route added to the server only, a
  client call to a route that didn't exist, or a mock that drifted all compiled and passed.
- **How it misled:** the drift was real, not hypothetical. The shared media-query preview mock lacked the
  `instances` field the route returned, the browse mocks lacked `sourceCount`/`errors`, a hook test's
  saved-query fixture carried `health: 'ok'` where the server returns an object, and the client reached
  into server files (`browseRangeKeys.ts`, `ratingsAggregation.ts`) for types.
- **Healed by:** one oRPC contract in a top-level `contract/` folder that both sides derive from. The
  server implements it (a missing handler or wrong output doesn't compile), the client calls it through a
  contract-typed client and one `useApi` SWR hook (an unknown call or wrong input doesn't compile, and
  responses are validated against the declared output), and mocks are declared from it. Every Express
  router, `defineRoute`, `isAuthenticated()`, `src/lib/api/schemas.ts` and the client's URLs and fetchers
  are gone. Authentication is one default-deny middleware at the implementer root, with public procedures
  marked on the contract. A dependency-cruiser rule forbids `src/` and `server/` importing each other, and
  a test fails the build when a procedure has no client caller outside an explicit allowlist.

### Product and concept names — Maintainarr, Saved queries, Tasks, Activity (recorded and healed 2026-10-03, MVP slice B5)

- **Fracture:** the glossary's one-name-per-concept rule was broken at the user-facing edge. The live
  Automations page said "Saved queries" (a name `VOCABULARY.md` had retired); the System page called system
  automations "Tasks" although Task means a provider action everywhere else, and stories added "New Task",
  "Active Tasks" and "Collections" for automations and queries; the run history page was "Activity" while
  the verb is Run Now and the API is `/automations/runs`. The product itself carried a second name:
  Maintainarr survived in the log filenames, the Plex OAuth product and device name, the default `DB_PATH`
  (while the Dockerfile and config said `warden.db`), user fixtures, `.env.example`, `config/README.md` and
  the README links.
- **How it misled:** a reader following the Dockerfile looked for `warden.db` and found
  `maintainarr.db`, and the same query appeared under two names in one page's source.
- **Healed by:** renaming at the surface rather than translating. UI copy and stories use Query,
  System automations, Runs (`/runs`, `src/pages/runs`) and providers; the default database is
  `./config/db/warden.db`, logs are `warden-*.log`, Plex lists the app as Warden (so an existing instance
  shows as a new device on plex.tv while existing sessions keep working). The plan's Glossary lives in
  `VOCABULARY.md`, with its retired names. A server running with the old default starts with a new
  database unless `DB_PATH` points at its existing file.

### Automation verbs and status — stated three ways (recorded and healed 2026-10-03, MVP slice B1)

- **Fracture:** one concept (switching an automation off) had three descriptions. `VOCABULARY.md` said
  Run Now / Disable / Archive and never Play/Pause, the code stored status `paused` and drew Pause/Play
  icons, and `system-vs-user-automations.md` said Pause/Resume/Delete. The status union
  `'active' | 'paused'` was also typed separately in the contract, the read model, the service, the hook,
  the mock handler and the page.
- **How it misled:** a reader of the glossary looked for Disable and found Pause in every layer; a type
  edit in one place compiled while another still accepted the old value.
- **Healed by:** one `AutomationStatusSchema` (`active` or `disabled`) in `contract/schemas.ts`, consumed
  by the read model, the `updateStatus` input, the service, the hook, StatusDot and the dashboard
  summary. Rows offer Disable or Enable with power icons, and migration 0025 rewrites stored `paused`
  values to `disabled`. Archive remains unbuilt.

### Movie or series — three spellings (recorded and healed 2026-10-03, MVP slice B2)

- **Fracture:** one concept had three TypeScript names and two stored values. `ContentType` (the contract
  and the registry alias), `MediaKind` (provider roles, identity resolution) and an inline
  `z.enum(['movie', 'show'])` all described it, the stored and filtered value was `show` while the routes,
  `series*` fields and UI copy said series, and the model was `NormalizedShow` in `show.ts`.
- **How it misled:** a reader could not tell whether `show` and `series` were two concepts, and a type
  edit in one declaration compiled while another still accepted the old value.
- **Healed by:** one `ContentTypeSchema` / `ContentType` (`movie | series`) in `contract/schemas.ts`, imported
  by the registry, the query engine, provider roles and the client. `MediaKind`, the registry alias and the
  client's duplicate declaration are deleted. `NormalizedShow` is `NormalizedSeries` in `series.ts`,
  `SOURCE_OWNER_BY_KIND` is `SOURCE_OWNER`, and migration 0026 rewrites stored `show` queries and
  identities to `series` and rebuilds the tvdbId unique index under the new kind. Plex and Tautulli keep
  their own `show` as an external spelling translated at the boundary.

### Providers and settings — three HTTP homes (recorded and healed 2026-10-04, MVP slice B3)

- **Fracture:** one concept (a configured provider) had two HTTP homes and a third, unenforced module
  beside them. Provider CRUD and the connection test lived at `/api/settings/providers` in a
  transport-only `settings` module, while the same provider's tasks, task options, metadata and ratings
  lived at `/api/providers` in the `providers` module, and the contract declared all of them under one
  `providers` namespace anyway. System-wide settings lived in an `appSettings` module that
  `.dependency-cruiser.cjs` never listed, so its imports were checked by no direction rule.
- **How it misled:** a reader looking for "where providers are served" found half the namespace under
  settings, and a module could be added under `server/modules/` without its boundaries being enforced,
  with nothing failing.
- **Healed by:** every `providers` procedure is implemented by one factory in the providers module and
  served under `/api/providers` (CRUD at `/api/providers` and `/api/providers/{id}`, the probe at
  `/api/providers/test`); the `settings` module is deleted and its former paths answer 404. `appSettings`
  joined the direction graph with no allowed cross-module targets, its behaviour and route unchanged, and
  a boundaries test fails when any directory under `server/modules/` has no direction rule.

### Rule, filter, query and source names — two words for each of four concepts (recorded and healed 2026-10-04, MVP slice B6)

Earlier entries in this ledger use the names that were current when they healed (`filterRegistry.ts`,
`/api/filter-fields`, `FilterValueEntry`, `sourceProviders`); the names below replace them.

- **Fracture:** *rule* and *filter* were used for the same thing (`MediaRule` / `MEDIA_RULES` beside
  `filterRegistry.ts`, `/api/filter-fields` and `FilterValueEntry`), and *source* meant four things: the
  `MediaSource` role, an automation's included or excluded query (`MediaQuerySource`, `querySources`,
  table `automation_query_sources`), a query spec's `sources`, and a rule's `sourceProviders`. A saved
  filter also kept its instance qualification outside its value, as a sibling `providerId` field and
  column.
- **How it misled:** a reader could not tell whether a filter was a rule or a value of one, or which of
  four "sources" a name referred to, and an instance-scoped value could be copied without the
  instance its ids belong to.
- **Healed by:** a rule is the engine's definition and lives in `ruleRegistry.ts`, served by the contract's
  `rules` procedure at `/api/rules`; a filter is exactly `Filter { ruleKey, value }`. An instance-scoped
  value (tags, quality and language profiles) is `{ providerId?, ids }`, naming the configured instance
  its ids belong to, and migration 0029 folds the `providerId` column into the stored value.
  An automation has included and excluded `queries` (`AutomationQuery`), stored in `automation_queries`
  (migration 0028 renames the table and keeps its rows). A query spec holds `clauses` and a rule lists
  its `providers`, which leaves "source" meaning only the `MediaSource` role. The retired names are in
  `VOCABULARY.md`'s deprecated table; the old path answers 404 by regression test.

### Rule presentation — declared on the server and again on the client (recorded and healed 2026-10-04, MVP slice C2)

- **Fracture:** a rule's presentation had two authorities. The registry declared its key, label and
  data type, while the filter bar kept its own per-key tables for everything else: boolean value labels,
  enum options, segment labels, which lookup fed a multi-value control, which section a rule sat in
  (derived by reading the rule's providers) and whether a rule had a control at all. The descriptor
  itself was the registry rule minus its predicate, so engine concerns (producing providers, the
  enrichment field a rule reads, `required`) crossed the wire.
- **How it misled:** a rule added to the registry rendered with Yes/No labels, no options, the wrong
  heading or not at all until someone found and extended the matching client table, and nothing failed
  when they didn't. Section headings followed provider names, so Plex/Jellyfin file facts appeared under
  Play History.
- **Healed by:** each rule declares its own `valueLabels`, `options`, `shortLabel`, `lookup` and `group`.
  The descriptor is an allowlist of presentation fields, a union on `dataType` in which every variant
  states what its control needs. `toDescriptor` projects through it, and a rule that cannot be described
  (`certification`, a multi-value rule with no lookup) is not served. The filter bar renders any rule
  from its descriptor alone and holds no per-key table. The `csv-ids` data type is now `instance-ids`.

### Provider catalogue and exposure — declared on the client and decided nowhere (recorded and healed 2026-10-04, MVP slice C5)

- **Fracture:** the provider-type catalogue had four client copies beside the server's real authority.
  `src/lib/provider-registry.ts` listed 8 of the 10 types with hand-written labels, filter data and
  display order. The add-provider form kept its own type list, API-path suffixes and default URLs. The
  provider card kept suffixes and filter data again, and the connection probe kept a fifth suffix
  map on the server. Which types, rules and tasks Warden exposed was decided by none of them: the
  contract's enum accepted every type.
- **How it misled:** the add-provider list offered raw enum names, including TMDB and OMDB, and creating
  a SEERR or TVMAZE provider passed validation and then threw in `ProviderFactory`. Rules claimed by
  TMDB or TVmaze alone (`tmdbStatus`) were served whenever such a row existed, and a new type needed
  matching edits in every copy before it rendered properly.
- **Healed by:** `contract/scope.ts` is the one scope declaration. It lists the deferred provider types
  (SEERR, TMDB, OMDB, TVMAZE), the deferred rules (`certification`, `tmdbStatus`, checked by test to be
  exactly the rules with no control or no offered producer) and the deferred tasks (none). The kernel
  container injects it as `scope`. Provider create and the connection test refuse a deferred type.
  `/api/rules` leaves out every listed rule and requires a live producer of an offered type for the
  rest. Deferred tasks are left out of `/api/providers/tasks`, and provider update and automation
  create refuse them. The server's provider-type catalogue (`providerCatalogue.ts`, keyed by type)
  declares labels, API paths, default URLs and filter data once. The probe and `ProviderFactory`
  read it, and `GET /api/providers/types` projects the offered types. The client derives the
  add-provider list, the provider card's label, path and filter data, the Providers page order and the
  media page's owner name from that projection. Every client copy is deleted.

### Browse and save — two filter encodings (recorded and healed 2026-10-04, MVP slice C3)

- **Fracture:** one piece of filter state reached the server in two shapes. Save sent registry-keyed
  `Filter { ruleKey, value }` entries. Browse sent a content-prefixed param vocabulary (`movieTagIds` with
  a sibling `movieTagIdsProviderId`, `radarrImdbRatingGte`/`Lte`, `yearMin`/`yearMax`), which the
  client's `toBrowseParams()` built and the server's `MOVIE_PARAM_TO_KEY`/`SERIES_PARAM_TO_KEY` and
  `toFilterValues()` translated back into `Filter` entries. Because those names had no derivable
  relationship to rule keys, a range rule needed matching entries in five hand-kept maps, held together
  by witness maps keyed by a range-key list in `contract/browseRangeKeys.ts` and a schema-coverage check.
- **How it misled:** browse and a query saved from the same filters could disagree. The client mirror
  read `hasFile` from the movie scope while the filter state keeps it shared, so the Has file filter never
  narrowed browse although saving it worked. A rule could be filterable in a saved query and silently
  missing from browse until every map was extended (`plexAddedDaysAgo` shipped that way once).
- **Healed by:** browse takes the save encoding. `media.browse.movie` and `media.browse.series` answer
  `GET /api/media/{movie|series}` with `filters` as one JSON query param holding `FilterSchema` entries,
  so the server evaluates exactly what a saved query would. The client builds both requests with one
  function (`toFilters`, formerly `toSaveValues`). The param maps, `toFilterValues()`, the witness maps,
  the schema-coverage check, `contract/browseRangeKeys.ts`, `toBrowseParams()`, the unused client
  `toFilterValues()` and the `/api/media/movies` route are deleted. A test pins that browsing and
  previewing a query saved with the same entries match the same items.

### Multi-select controls — three implementations of one control (recorded and healed 2026-10-04, MVP slice C4)

- **Fracture:** the filter bar carried three multi-value controls in one file. `MultiSelectDropdown`
  (id options, optionally grouped and instance-qualified) and `StringMultiSelectDropdown` (string options)
  were near-copies of the same trigger, menu, focus handling and checkbox rows, and the bar kept its own
  comma-separated parse and format helpers beside a second copy of the id parser in `toFilters`.
- **How it misled:** a fix to one dropdown's keyboard handling or styling had to be repeated in the
  other, and the two parsers read the same stored value with different rules (one accepted non-integer
  ids, the other did not).
- **Healed by:** one `MultiSelectFilter` (`src/components/filters/MultiSelectFilter`), generic over string
  or numeric values, serves every multi-value rule. It takes the selection and emits the next one as an
  array, shows options under a group heading when they carry one (the bar supplies the instance as the
  group when a content type has several), explains a selection that crosses groups, is operable by
  keyboard end to end, and has a clear action, pinned below the scrolling list, that empties the selection. Option grouping and the
  qualifying instance are worked out in `MediaFilterBar`, which converts between the stored value and
  the control's arrays at the call site. The bar's other controls (`TextFilter`, `NumberRangeFilter`,
  `MobileRangeInputs`) moved to `src/components/filters/` too. The bar keeps layout, the rule-to-control
  mapping (`RuleControl`), the active-condition chips, the option builders and the range helpers
  (`readRangeBound`, `rangePatch`), and change dispatch.
  `MultiSelectDropdown`, `StringMultiSelectDropdown` and the bar's CSV helpers are deleted. Filter
  state is a list of names, declared once by [`TextListSchema`](ref:label:TextListSchema), so no
  client or server code splits or joins it; `multiValueFilter` is deleted.

### Request manager — two type names for one implementation (recorded and healed 2026-10-11, MVP slice D3)

- **Fracture:** the request manager had two provider types, `OVERSEERR` and `SEERR`, for one
  implementation. `seerrProvider.ts` re-exported `OverseerrProvider` under a second name so a separate
  `SEERR` type could exist, but `ProviderFactory` never built it. Every field, rule key and class carried
  the Overseerr spelling, and the product the request manager is moving to (Seerr) had no first-class type.
- **How it misled:** the add-provider list had to offer the buildable `OVERSEERR` while `SEERR` sat in the
  deferred list, so configuring Seerr was impossible, and the type enum, the catalogue, the probe and the
  metadata procedure each carried both names. The provider card's icon map listed `OVERSEERR` only, so a
  `SEERR` provider would have had no icon.
- **Healed by:** `SEERR` is the one request-manager type. `ProviderFactory` builds `SeerrProvider`
  (`connections/seerrProvider.ts`, the alias file replaced by the class itself), the catalogue offers
  Seerr, and `contract/scope.ts` no longer defers it. The rule and enrichment field keys are
  `seerrRequestStatus` and `seerrHasIssue`. Migration 0030 renames the three persisted spellings in
  place: `metadata_provider.type`, `media_query_filter_values.filterKey` and `enrichment_field.key`
  (enrichment values reference their field by id, so none is rewritten). The tests serve an Overseerr
  server and a Seerr server from one set of mock payloads; behaviour against a live Seerr server is
  checked in the acceptance run after the NAS upgrade.

### Container image — three descriptions of the built server (recorded and healed 2026-10-11, MVP slice E1)

- **Fracture:** one process (turning the repo into a running server) was described three times and never
  executed. `build:server` copied migrations to `dist/database/`, the Dockerfile copied them again to
  `dist/database/migrations`, and the compiled database module reads `dist/server/database/migrations`.
  `yarn start` and the image `CMD` ran `dist/index.js`, but `tsc` roots at the repo (the server shares
  `contract/` and `tests/` paths), so the entry point is `dist/server/index.js`. `nodemon` shipped in
  production dependencies beside a duplicate `dev:nodemon` script.
- **How it misled:** the plan described the second migrations `COPY` as a duplicate of the first, when
  neither landed where the code looks. The image had never been built and run, so nothing showed that it
  could not start. On a first run the database directory did not exist, so a fresh config volume ended in
  the failed-state page.
- **Healed by:** `build:server` copies migrations beside the compiled database module, and the Dockerfile
  and `start` run `dist/server/index.js`. `initializeDatabase` creates the database file's directory. The
  image runs as `PUID:PGID` through `docker/entrypoint.sh`, declares a `HEALTHCHECK` on `/api/health`, and
  is layered by change boundary. `scripts/container-smoke.sh` builds it and asserts health, restart,
  graceful stop, runtime identity, `TZ` and layer reuse, directly and through `compose.yaml`. `nodemon`
  and `dev:nodemon` are gone; `dev:debug` is `tsx watch --inspect`.

### Deferred surfaces — out of scope on paper, reachable in the product (recorded and healed 2026-10-31, MVP slice S1)

- **Fracture:** the plan declared features out of scope, but only provider types, rules and tasks were in
  the scope declaration. The Dashboard, Search and Ratings pages were in the navigation, the media page's
  ratings panel opened from any card, and `/api/providers/metadata` and `/api/app-settings` answered with
  no consumer (L2).
- **How it misled:** a reader of the plan would take these as blocked, while a signed-in user could reach
  all of them. A second declaration for them would have split the one answer to what Warden exposes.
- **Healed by:** the scope declaration lists deferred procedures, pages and sections as well. The contract
  implementer's root middleware answers a deferred procedure 404 before default-deny, `guardPage` answers
  a deferred page 404 before any auth outcome, `resolveNavItems` leaves deferred pages out of the sidebar
  and mobile bar, and the media page guards its ratings panel. A test fails on an entry that names nothing.
  The deferred code and its tests stay; the two ratings mechanisms (F10) and two title lookups (F11) are
  blocked here, and unifying them stays post-MVP work.

### Docs against code — statements the code had moved past (recorded and healed 2026-11-01, MVP slice B4)

- **Fracture:** the core model's example used an `addedBy=list` rule that does not exist, it allowed one
  active provider per type where Radarr and Sonarr allow several, and it said roles come from `implements`
  where adapters bind two of the three. The precedence
  comment said a Plex/Jellyfin swap was unbuilt beside the unused function that implements it, the
  implementation map said the automation builder had no single-select control, this ledger cited a moved
  path, and three intent docs pointed at files that no longer exist.
- **How it misled:** each read as current fact, so a reader would plan around a rule that was never
  there or rebuild something that exists.
- **Healed by:** correcting each statement. The core model's example is now the MVP's destination
  scenario, built from rules and a task that exist. The old provider spec plan is deleted, and an architecture doc no longer leans on an in-progress ticket.

### Media cache invalidation — four mechanisms, one false (recorded and healed 2026-11-07)

- **Fracture:** the media caches were cleared by three partial mechanisms and one that did nothing. A
  callback built by the media procedures and threaded through the composition root into the providers
  procedures cleared the browse and lookup caches after provider update and delete, but not create. The
  `provider:changed` event cleared only the active field set, and wasn't sent on delete. `media:changed`
  was sent after automation runs, but nothing in production listened. The 60-second expiry covered
  everything, eventually, and was documented nowhere.
- **How it misled:** the comment above `SYSTEM_TASKS` said a `media:changed` evicted the movie and series
  caches, so anyone chasing a stale Media page after an automation looked at a path that didn't exist.
  The rule for when a task declares `affects: 'media'` was never written down, so the tag tasks were
  added without it and their runs would have missed the trigger even once it had a listener. The
  callback also put back the `providers → media` dependency the module rules forbid, through a
  constructor argument the dependency checker couldn't see.
- **Healed by:** the kernel event bus is the only mechanism. The media procedures clear every cache
  they own on `media:changed` and `provider:changed`, over one array, and the callback is gone. Every
  provider mutation sends `provider:changed`. An actuator task's `media:changed` is sent once it has
  acted, even if it then fails. Both caches drop an in-flight fetch on invalidation so it can't write
  old data back. The `affects` rule is written at the descriptor and enforced by a test that pins every
  task leaving it off. The expiry is kept, documented as the route for changes the bus can't see.

### Filter readiness — four sources for one answer (recorded and healed 2026-11-07)

- **Fracture:** four places answered "what is wrong with these filters?", each with its own rules and
  wording: saved-query health, the Media page's no-data warning, the executor's pre-run check and the
  query list's client-side reasons. The rule `required` flag, false on every rule, implied an
  `unavailable` status, a badge and an executor branch that could never appear.
- **How it misled:** a query showed healthy while the Media page warned about it; an automation was
  skipped because a filter's "data has not finished loading", a reason no other screen showed, and kept
  being skipped for a legitimately empty field with no way to accept it. The Media page's warning
  travelled as a provider failure named after a rule. A Plex automation was refused whenever a filter
  named a Radarr instance, though the engine matched it. A query on a rule only a deferred provider
  produces could be saved, and deleting a query an automation excluded widened what it acted on.
- **Healed by:** one readiness module in `media` reads the facts once per request, raises every finding
  with one wording, and answers each consumer; the query list, the Media page, the executor and the
  automation row read those answers and keep no rules. Findings a user can accept are stored as
  sign-offs per automation. The `required` flag and the old health fields are gone, deferred rules
  cannot be saved, and a query an automation uses cannot be deleted.
- **Superseded:** sign-off was removed in MVP slice C13 (#248): nothing raised a finding that could be
  accepted, and belief 6 rules out manual steps in front of a run. See "Gates in front of a run" below.

### Catalog reads and counts — two read paths, counts in unnamed units (recorded and healed 2026-11-07)

- **Fracture:** the movie and series catalog was read two ways. Browse chose Radarr and Sonarr
  instances itself, by hard-coded provider type, and bound its cached rows through an inline source;
  the saved-query preview and pooled runs went through `MediaSourceFactory.sourcesFor` and the
  connection-bound adapters. Every count was taken in its own unnamed unit: the Media page counted
  titles grouped by TMDB or TVDB id, a query row summed each instance's copies, the builder's net line
  subtracted summed copies on the client, and a run counted actuator targets.
- **How it misled:** with two Radarr instances holding one movie, the Media page showed 1, the query row
  2 and a Plex delete acted on 1, and the net line's difference of sums was not the size of a set
  difference. Series Sonarr reports with `tvdbId: 0` collapsed into one title on the Media page and into
  one identity, so a Plex delete could address the wrong series. An exclude matching a copy the identity
  job had not recorded yet protected nothing, so a "keep" tag on a new 4K copy did not stop Plex deleting
  the title. Run Now's count was read when the row mounted, so the number confirmed could be as old as
  the page.
- **Healed by:** one title key (`titleKey`: a positive TMDB id for movies, TVDB id for series, else the
  copy is its own title), used by browse and the preview; the identity graph ignores a zero primary id,
  and a migration cleared groups merged on one. One place chooses source instances
  (`MediaSourceFactory.activeInstances`) and one way builds a source (the over-rows binders, which the
  connection-bound adapters delegate to). The net line is deleted. Run Now counts again when it opens.
  For a non-source actuator, exclude protection also goes by title key, at actuator-id level, and an
  excluded copy nothing identifies skips the run.
- **Different on purpose:** three units, each named where it shows: **titles** on the Media page and the
  query rows, **targets** (the ids a task acts on) in the destructive confirmation and Run Now, and
  **copies** in a run's recorded items and the reach guard. Scope differs from unit: a query row counts
  titles across every instance of its content type, while a Radarr or Sonarr automation acts only on its
  own instance, so a row and that automation's count can differ for scope alone. Read policy differs by
  consumer: browse is cached (up to 60 seconds, not surfaced) and partial, naming the instances it could
  not read; the preview and runs are live, the preview rejects on a failed instance, and a run fails
  closed. A Radarr or Sonarr automation builds its own source from its provider's connection, through the
  same binder. The counts come from separate evaluations that share a key and a source builder, not
  from one match.
- **Superseded in part (2026-11-15):** the read policy and source building described under "Different
  on purpose" were replaced by one cached read of each instance; see "Library reads — one per feature"
  below. The units and the scope difference still stand.

### Rule key and content type — two names kept (recorded 2026-11-01 — healed 2026-11-08, MVP slice B7)

- **Fracture:** the column `media_query_filter_values.filterKey` held a rule key, and `media_identity.kind`
  held a content type, after every name in code had moved to `ruleKey` and `contentType`.
- **How it misled:** a reader following a rule key or a content type from the contract into a query
  met a second name at the table, and could not tell from the name that it was the same thing.
- **Healed by:** migration 0037 renames both columns in place (`ALTER TABLE … RENAME COLUMN`), so every
  saved filter and every grouped title keeps its row, and the partial unique indexes that scope a primary
  id to a content type keep working: a movie and a series with the same external id stay separate titles.
  The schema, the media query service, group resolution, the identity job, source copies and the
  enrichment queries use `ruleKey` and `contentType` directly; no code maps an old name to a new one.
  The migrations already applied, and their tests, keep the names that were current when they ran.

### Ratings — two mechanisms, one blocked (recorded 2026-11-01 — healed 2026-11-08, MVP slice C6)

- **Fracture:** a title's ratings came from two places. The rating filters (`imdbRating`,
  `communityRating`) read the title's Radarr or Sonarr record through normalization. Separately,
  `/api/providers/ratings` searched TMDB, OMDb and TVmaze by typed title and year, averaged what came
  back, and fed the Ratings page and the Media page's ratings panel. The second path was deferred, so it
  could not be reached, but it was still there.
- **How it misled:** "what is this title's rating?" had two answers that could disagree. The live path
  matched by title, which is ambiguous, and ignored Warden's identity model. Read cold, its fully built
  handler looked live beneath its deferral, and it had defects of its own: connections built with `new`
  and literal URLs (OMDb's `https://` disagreeing with the catalogue's `http://`), two uncalled helpers,
  and `console.warn` instead of the module logger. A filter also read a Radarr or Sonarr unrated entry
  (`{ votes: 0, value: 0 }`) as a real zero, so "rating at most 5" selected unrated titles.
- **Healed by:** the catalog is the one ratings mechanism. `contract/ratings.ts` (`ratingsOf`) is the
  only reader of a record's `ratings`. Normalization takes the filters' IMDb and community values from
  it, and the Media page passes the clicked title's `ratingsOf(...)` to the panel, which makes no
  request. Each source keeps its own scale, and an unrated entry (value 0 with zero or missing votes) is
  absent, so it matches no rating filter, as include or as exclude. The aggregation is gone: the route,
  its procedure, `ratingsAggregation.ts`, `keyResolver.ts`, `getRatings` on the three connections, and
  `useRatings`. So is the Ratings page, retired as a feature rather than deferred, since a typed-title
  lookup would be a second title lookup and the panel already answers the question.
- **Different on purpose:** the panel stays deferred, because no MVP job reads per-title ratings. OMDB
  stays a deferred provider type with no consumer. One normalized rating to sort by, computed from
  identity-keyed per-source values, is the later direction. It is not built.

### Library reads — one per feature (recorded 2026-11-07 — healed 2026-11-15, MVP slice C10)

- **Fracture:** each feature read the Radarr/Sonarr library in its own place, at its own moment, its
  own way. The Media page read behind a private 60-second cache refreshed only when a request arrived;
  a query preview read live; an automation's preview and Run Now's count read live through its
  planning; a Radarr or Sonarr automation read its own instance live when it ran; a Plex, Jellyfin or
  Tautulli automation read every instance live when it ran. The "Catalog reads and counts" entry above
  recorded this as "read policy differs by consumer".
- **How it misled:** a change to how the library is read had to be made in several places, and the same
  filters on the same data were not guaranteed to match the same titles. Run Now's count came from a
  read the row started when it appeared, not from the confirmation.
- **Healed by:** one singleton in the media module, the source read cache, holds each active instance's
  latest read (its rows, or why it could not be read) and is the only way features read the library.
  Three reads carry the failure rules: every instance with errors (the Media page), every instance or a
  failure (query previews and Plex/Jellyfin/Tautulli automations), one instance or a failure
  (Radarr/Sonarr automations). Pages and previews read as it stands. A run refreshes right before it
  plans and plans on that read, and Run Now's confirmation and retry count on a read they start
  (`fresh`). The connection-bound source adapters, `MediaSourceFactory.sourcesFor`, the Media page's
  private movie and series caches and the executor's optional source dependency are deleted.
- **Different on purpose:** an automation acting later, on a library that has changed since, counts
  differently from an earlier page or preview.
- **Superseded:** this heal unified the features on the live read, the authority north-star belief 4
  rules out. The "Library copies" entry below replaced the source read cache with the stored copy. The
  automation preview and Run Now's count were removed in MVP slice C13 ("Gates in front of a run"
  below).

### Library copies — a live 60-second read beside the database (recorded 2026-11-15 — healed 2026-11-16, MVP slice C16)

- **Fracture:** north-star belief 4 says Warden holds one copy of the library, in its database,
  refreshed on the owner's schedule. Features read a second copy instead: a 60-second live read of
  Radarr/Sonarr (the source read cache), while title grouping and facts came from the database. The two
  disagreed until the next hourly identity run, and the workarounds for that gap were departures too:
  the Media page's own title grouping, runs recording copies the job had not seen, the "excluded title
  not resolved yet" skip, live Plex/Jellyfin reads for filter choices, per-lookup caches in the media
  procedures, and a refresh read before every run.
- **How it misled:** titles re-added in Radarr were skipped by Plex, Jellyfin and Tautulli automations;
  run history called present titles removed; automations refused to run on an unresolved exclude; the
  Media page grouped titles by a rule the rest of Warden did not use. Nothing said how current any of it
  was.
- **Healed by:** the catalog refresh became the only reader of the providers' library data. It stores
  each copy's payload, the title grouping, Plex/Jellyfin links and each instance's setup lists, believes
  a successful answer (even an empty one), keeps data on a failure, and records per provider and kind
  when it last refreshed and whether it failed. The enrichment job stores facts per provider. One
  in-memory library cache, loaded from the database and cleared when a refresh lands, is the only thing
  features read: browse, counts, filter and task choices, runs and readiness. Every view carries the
  refresh records and shows one "As of" line naming failed providers. Destructive runs skip while a
  refresh they depend on failed or never ran. The source read cache, copy recording, the unresolved
  exclude skip, the title key, the live lookups, the staleness window and the provider-metadata route
  are deleted.
- **Different on purpose:** a run acts on the copy as it stands; refresh after a Warden action and one
  shared evaluation are later slices. The fixed
  refresh schedules are not different on purpose: they are the Open "Refresh schedules" entry below.

### Source instance choice — the identity job chose its own (recorded 2026-11-07 — healed 2026-11-16, MVP slice C16)

- **Fracture:** the identity job chose its Radarr and Sonarr instances itself, apart from
  `MediaSourceFactory.activeInstances`, which browse, the preview and runs shared.
- **Healed by:** features no longer read source instances at all. The catalog refresh is the one place
  active source instances are chosen and read, and `MediaSourceFactory` is deleted.

### Reading the catalog — each reader answering "which titles" its own way (recorded and healed 2026-11-16, MVP slice C12)

- **Fracture:** north-star belief 3 says everything that needs to know "is this the same title" gets the
  same answer, and belief 8 that two ways of answering one question is a defect. Every reader of the
  catalog asks which titles a set of conditions selects, but the query evaluation answered which of one
  service's items match, a shape left from reading Radarr and Sonarr live. So each reader worked out
  titles its own way: browse matched by item key and grouped copies into titles; query counts counted
  distinct titles from items; run planning mapped items back to copies, acted only on its own instance's
  matching copies, and ran a second matching pass per excluded query. Exclude had two meanings
  (copy-level in the engine, title-level in runs), readiness blocked an automation whose include named
  another instance because it assumed the copy-level rule, and "MediaSource" named both the
  catalog-owning role and the engine's read interface.
- **Healed by:** one evaluation, `MediaQueryEngine.select(copies, conditions)`, answers with the titles
  selected, each condition (included or excluded) judged on the title as a whole. Browse, query counts,
  automation previews, the Run Now check and runs read that answer; a catalog-owning actuator acts on
  its own copies of every selected title, any other on the ids the titles are linked to. The item-level
  evaluation, the copy-level exclude, the second exclude pass, browse's grouping, the item-key helpers,
  the `MediaSource` read interface and the `other-instance` finding are deleted.
- **Different on purpose:** editions of one title in different states (one with a file, one without)
  can make the title meet contradicting conditions. Belief 3 leaves this unsolved by choice; treating
  editions separately is a later requirement.
- **Superseded in part:** the automation preview and the Run Now check named here were removed in MVP
  slice C13; the automation's check and its matches read the same answer.

### Provider capabilities — a table per capability, kept by each caller (recorded and healed 2026-11-16, MVP slice C9)

- **Fracture:** north-star belief 9 says adding a service "changes nothing else" and needs no "special
  cases"; belief 2 that a fact can drive an action "limited only by whether both can address the same
  title, never by which services they are"; design §4 that what a provider can do is
  declared by that provider and callers ask for a capability, never a provider type. A connection could
  declare only its tasks. Every other capability was a table keyed by provider type, kept by whichever
  caller first needed it: catalog ownership (`SOURCE_OWNER` in `roles.ts`), addressing
  (`ADDRESS_COLUMN_BY_TYPE`/`MEDIA_SERVER_BY_COLUMN` in media), the content types an action reaches
  (`CONTENT_TYPE_PROVIDERS` in automations), refresh kinds (`REFRESHED_KINDS` in the library cache),
  task-parameter choices (a route-and-type switch), the catalog refresh's inputs (a type list,
  `instanceof` and casts), the filter-choice lists (by provider name) and the provider catalogue (a
  hand-written table). The connection test was a second way of reaching a provider: its own per-type
  switch repeating each provider's address path and authentication, with its own timeout, and blind to
  the `urlBase` setting a run used.
- **Healed by:** each connection class carries its `catalogueEntry` (presentation, address and
  `capabilities`: `source`, `mediaServer`, `addressedBy`); one class map, built through
  `defineProviderClasses`, checks at compile time that each class implements the role interfaces its
  capabilities require. The catalogue, source ownership and addressing columns are derived from the
  declarations; the factory constructs from the map and answers one query per role; the catalog refresh,
  the refresh kinds, the content types an action can address and the filter-choice lists ask the
  declarations. Task-parameter choices come from the routes a provider's tasks name. Every connection
  implements `testConnection`, and the connection test runs it on a connection the factory builds, at
  the stored address the owner entered (the unused `urlBase` setting is gone). A guard test fails if a
  non-test file outside one allowlist names a provider type.
- **Left on purpose:** facts are still declared by provider type in media's tables; this is allowlisted in the guard test
  and recorded as Open below.

### Collaborators reached several ways (recorded and healed 2026-11-21, MVP slice C8)

- **Fracture:** north-star belief 8 says "Each idea has one name and one way of working … how Warden
  is built. Two ways of answering one question is a defect, however well each works." How a
  piece received what it depended on had four answers. Some collaborators were required from the
  container. The automation executor made its provider factory, query engine, system task runner and
  event bus optional and built a factory and an engine of its own when one was missing. The provider
  settings service, the active field set cache and the catalog refresh took their event bus, precedence
  check or TVmaze lookup as optional and silently skipped the work without one. The jobs' per-run lists
  were optional keys with `?? []` fallbacks, and the catalog refresh supplied its own TVmaze delay at the
  point of use. Six procedure factories declared private cradle types beside each module's registered
  one, two of them under the same names (`MediaCradle`, `ProvidersCradle`) with different members, one
  making `db` optional behind a runtime guard.
- **How it misled:** a piece could quietly run without something it relied on. A provider service built
  without a bus never told the library cache or the active field set that a provider changed (belief 4:
  the cache is never a second source of answers), and one built without a validator saved providers
  unchecked. Each fallback existed only for the tests of its day, so production and tests exercised
  different ways of working, and a reader of a procedure's cradle type could not tell which module's
  slice it described.
- **Healed by:** one rule, stated in the modules README: every collaborator and every piece of run data
  a piece receives is required; a setting may arrive with a default at construction, but the class never
  supplies its own value at the point of use; a service or procedure takes a `Pick` of the registered
  module cradles and `KernelCradle`; only a module's registrations file declares a cradle type. The
  executor, the provider settings service, the active field set cache and both refresh jobs require
  their collaborators and run data; the precedence check is registered by media, which owns the
  precedence it checks, so assembly registers nothing inline. Tests build pieces with test
  collaborators from one helper file. `ProviderFactory` and `MediaQueryEngine` are type-only exports,
  since nothing outside the container constructs them.
- **Left on purpose:** the scope declaration is being reframed as feature flags, which decide how it is
  received. Recorded as Open below ("The scope declaration — reached three ways").

### Facts — each service's facts described in about nine places (recorded and healed 2026-11-22, MVP slice C11)

- **Fracture:** north-star beliefs 7, 8 and 9 (a fact another connected service still supplies does
  not depend on the one that failed; one way of answering one question; adding a service changes
  nothing else). Warden had no single idea of a fact. What the film and series managers report was not
  treated as facts at all, and what the other services report was described beside them, in the media
  module, as compile-time types runtime code could not read. So every part that needed "which service
  supplies this" kept its own hand-written answer: a producer table by provider type, each adapter's
  field union (written twice), the facts-refreshing type set, the enrichment job factory's two type
  lists and its name-destructured slot set, the refresh's write, a named-provider precedence order and
  its activation-time guard, every rule's `providers`, and the provider catalogue's display list of
  "filter data". Two compile guards and two runtime checks each patched part of their disagreement.
  Belief 3's precedence also named products (Tautulli, then Plex, then Jellyfin), and some facts were
  named for the product that reports them: "Plex added" and "Jellyfin added" were two facts and two
  filters for one idea, and request status, issue and production status carried Seerr's and TMDB's
  names.
- **How it misled:** a destructive automation filtering on Year or Has file was stopped when Plex's
  facts refresh failed, because the rules listed Plex (and TMDB) as suppliers of values only Radarr and
  Sonarr write; TMDB alone counted as making Year and Certification available; the provider card said
  TVmaze adds a "Network" filter and Tautulli "Play statistics" and "User activity", which no filter
  reads; an owner with two media servers needed two filters for one question; and a new fact-supplying
  service meant editing about nine places outside its connection.
- **Healed by:** one idea, the fact, in two kinds, both declared by the provider. A catalog fact is
  what the content type's source supplies in its catalog record (`MovieCatalogRecord`,
  `SeriesCatalogRecord`, tags among them), declared by `source`; a reported fact is declared by key on
  the reporting connection (`capabilities.facts`), named for what it means, and translated by that
  connection's `FactReporter.readReportedFacts`. A compile check keeps the two kinds disjoint.
  Enrichment runs over the factory's `factReportersOf` and writes only what each reporter declares;
  rules say what they read (`reads`) and `suppliersOf` derives who supplies them for offering,
  readiness and the run gate, which readiness now matches; the refresh kinds ask `reportsFacts`.
  Precedence ranks kinds of provider (`REPORTED_FACT_PRECEDENCE`), and between two of a kind the first
  connected wins, as belief 3 allows until the owner chooses (#264). `addedToMediaServerAt`,
  `requestStatus`, `hasIssue`, `productionStatus` and the `isFavorite` rule replaced the product-named
  keys (migration 0041 keeps the stored values). `filterData` is gone with no replacement. The
  provider-type-name guard's allowlist lost every facts file. Recorded in `VOCABULARY.md` (fact,
  catalog fact, reported fact, Enrichment, `FactReporter`, `ProviderKind`; the enricher names retired).
- **Left on purpose:** the owner's choice of a primary provider of a kind is its own slice (#264); until
  it lands the stored `primaryMediaServer` setting is not applied. Recorded as Open below ("Capabilities
  still keyed by provider type").

### Failed provider calls — described two ways, carrying the owner's key (recorded and healed 2026-12-05, MVP slice C18, #260)

- **Departure:** north-star belief 8 says "Two ways of answering one question is a defect, however well
  each works." Why a call to a provider failed was answered two ways. The connection test described it
  by what happened ("Radarr refused this API key"). Refresh records, run errors, count errors and
  search errors stored the HTTP library's own message, which describes the request: the full address,
  and with it the API key of every provider that takes its key in the address (Radarr, Sonarr,
  Tautulli, TMDB, OMDB). The library's error also kept the request settings, so every log line that
  wrote the whole error wrote the key, and the connection's own failure log wrote the address. The
  connection test hid that log behind a silent logger.
- **How it misled:** the first plan masked the key in the library's error hook, which the library skips
  for timeouts, and which leaves the request settings on the error.
- **Healed by:** every call a connection makes goes through one client
  ([`baseProviderConnection.ts`](ref:path:server/modules/providers/connections/baseProviderConnection.ts)),
  and any way a call fails comes out as one `ProviderCallFailure`
  ([`providerCallFailure.ts`](ref:path:server/modules/providers/connections/providerCallFailure.ts)),
  described by what happened and holding nothing from the request, logged once with the provider,
  method and path. The connection test passes that failure on and logs like any other caller. The
  logger writes every saved API key as `***` in every line of every transport
  ([`logger.ts`](ref:path:server/kernel/logger.ts)); the provider settings tell it the saved keys at
  server start and whenever a key is saved
  ([`providerSettingsService.ts`](ref:path:server/modules/providers/providerSettingsService.ts)).
- **Left on purpose:** `tmdbService.ts` reaches TMDB a second way, beside the TMDB connection, with
  Warden's built-in public key in the address, and logs the whole error. The key is public, not the
  owner's.

### A failed provider call — one function making, recognising and recording it (recorded and healed 2026-12-05, #260)

- **Departure:** north-star belief 8 says "Each idea has one name and one way of working … how Warden
  is built." One wrapper around the connection's HTTP client made the call, recognised what
  happened and recorded it, and `ProviderCallFailure` was a message with an optional status rather than
  one shape per kind. Anything it didn't recognise read as "couldn't reach", so the log told a network
  outage, a bad saved address and an unknown error apart in no way. It worked out the logged path
  before the call, so a badly formed saved address failed outside the handling with the library's own
  error, which repeats the address and any username and password in it. It re-wrapped five ways of
  reading an answer where connections read only JSON.
- **Healed by:** the client
  ([`providerClient.ts`](ref:path:server/modules/providers/connections/providerClient.ts)) makes the
  call and hands any failure, with the step it happened at, to one `recognise`
  ([`providerCallFailure.ts`](ref:path:server/modules/providers/connections/providerCallFailure.ts)),
  which answers with one kind (`KeyRefused`, `ErrorAnswer`, `NoAnswerInTime`, `Unreachable`,
  `AnswerCutOff`, `UnreadableAnswer`, `Unexpected`), each carrying only what it knows. Only the
  network's own error is `Unreachable` or `AnswerCutOff`; anything else is `Unexpected`. A saved
  address or key a call could not use is refused when the owner enters it (the address is built
  from the parts the owner enters, each checked, and joined to the API path by the server's
  `addressOf`), before it is
  saved or tested ([`providerInput.ts`](ref:path:server/modules/providers/providerInput.ts)), so it never
  reaches a call. The connection records the
  kind's message and details in one log line
  ([`baseProviderConnection.ts`](ref:path:server/modules/providers/connections/baseProviderConnection.ts)).
  The five earlier messages are unchanged; two new ones (owner, 2026-12-05) say when an answer broke
  off and when something unexpected went wrong. A 404 that a
  caller takes as its answer (`notFoundIsAnswer`) is not a failure, so a delete of something already
  gone logs nothing.

### May this task run here — three partial answers (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 8 says "Two ways of answering one question is a defect, however well
  each works." Whether a task may run on a provider instance was answered three ways. Saving an automation
  checked that Warden offers the task and the instance has it enabled, never that the instance declares
  it, and checked nothing when the provider id was unknown. A run, the check and the preview checked
  declared and enabled, never offered. Configuration listed declared and offered.
- **How it misled:** a saved automation whose task Warden later stopped offering kept running, and an
  automation for a provider that did not exist saved and failed later on the database's key.
- **Healed by:** task availability answers once: a task may run when Warden offers it, the instance
  declares it and the instance has it enabled. Saving and every run ask the same question and refuse with
  which of the three fails; configuration lists the same offered tasks. A refused run is recorded as an
  error run with the reason. The automation service and the executor receive the scope from the
  container.

### System jobs — their ids, names and work declared in several places (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 8 (one way of working). The startup seeder declared each system job's
  task id, name and default schedule, and the system task runner chose each job's work by comparing the
  task id with its own string literals, so a job could be declared without work or given work without
  being declared.
- **Healed by:** each system job is declared once, with its task id, the name the owner reads and its
  default schedule. The seeder creates a missing job from that declaration and never changes a stored
  job's schedule; the runner finds a job's work by the declared id, and the compiler refuses a declared
  job without work. Who sets the schedule is still open: see "Refresh schedules" under Open.

### An automation's last run — stored beside the run record (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 8: "Two ways of answering one question is a defect." An automation's
  last run was answered twice: by a summary stored on the automation, written after each executed run
  and rewritten at startup for a run cut off by a restart, and by the run record, which already held the
  same status, item count and error.
- **Healed by:** the last run is read from the run record: each automation's latest run that executed
  (succeeded or failed), timed when it started, the time the Runs page shows. A skipped run, or one still
  running, is not a last run. The summary columns are dropped (migration 0042). Nothing prunes runs; if
  pruning arrives, an automation's last run goes with its record.

### Schedules moved by the routes — a refused delete stopped a system job (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 7 says the owner can schedule any action and accepts what it does when
  the run happens; a schedule that stops on its own, or runs for an automation that is gone, breaks that.
  The HTTP routes and startup moved an automation's schedule beside the automation service's writes. The
  delete route took the automation off the schedule before the service refused to delete a system job,
  so a refused delete stopped a system job's schedule until Warden restarted.
- **Healed by:** the automation service, the only writer of whether an automation is active, moves its
  schedule: on save, enable, disable and delete, after the database write and after any refusal, and at
  start (closing runs a previous stop left underway, then scheduling every active automation) and stop.
  When a provider's deletion deletes its automations, the service hears `provider:changed` and takes
  them off the schedule. The routes and startup only call the service.

### Gates in front of a run — sign-off, a count to confirm and two verdicts (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 6 says Warden "never holds back actions, adds manual steps or demands
  fresh data to work around staleness", belief 7 that reviewing it "is never required", and belief 8 that one
  question gets one answer. Saving a destructive automation required ticking a confirmation of a counted
  preview. Run Now re-read the library copy and counted before it could be confirmed, and could not be
  confirmed until that read answered. A finding could be signed off per automation, and the check gave
  separate verdicts for a scheduled run and for Run Now. Nothing raised the one kind of finding that
  could be signed off, so that path was unreachable.
- **Healed by:** a run acts on the copy as it stands. Saving a destructive automation asks nothing beyond
  marking its task "Destructive". Run Now of a destructive task asks one confirmation, which names it
  destructive, lists the reasons the row's check already holds that the run will be skipped with that
  check's "As of" line, and can be confirmed at once; a non-destructive Run Now starts at once. The
  check gives one answer: the findings that need a fix and the automation's own problems, either of which
  stops a run on both triggers. Sign-off, its table (migration 0043), the builder's preview and Run Now's
  count are gone.

### A destructive run skipped for its size (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 7 says Warden "never decides whether an action may run because
  of how much it would affect", and that it "warns well before the schedule reaches it when one would
  affect a large share of the library." A destructive run that
  would act on at least 20 titles and more than half of what it could act on was skipped, with the reason
  recorded.
- **Healed by:** the same threshold flags the run for review and never skips it. The automation's check
  answers the large share beside its count, never among its problems, and the automation's row shows the
  flag, stating the count once and opening the titles the run would act on. What a run could act on is
  its own copies for Radarr or Sonarr, and the titles linked to it for a media server.
- **Still open:** the warning reaches the owner only on the Automations page. Recorded as Open below
  ("A large-share warning only on the Automations page").

### Deleting an automation or a provider removed its run history (recorded and healed 2026-12-06, MVP slice C13, #248)

- **Departure:** north-star belief 7 says "Warden can always say what it did, in which service, to which
  titles and when, even after the titles, the automation or the service are gone", and belief 5 that the
  history of what Warden did is never lost. A run's `automationId` cascaded from `automations`, and an
  automation's `providerId` from `metadata_provider`, so deleting an automation, or the provider it acted
  in, deleted every run of it and, through `automation_run_items`, every title those runs targeted.
- **Healed by:** a run's `automationId` empties when its automation is deleted (`ON DELETE SET NULL`,
  migration 0044, in [`server/database/schema.ts`](ref:path:server/database/schema.ts)), the pattern a run
  item's `mediaItemId` already follows, so the run and its run items are kept whichever of the two is
  deleted. Each run stores its automation's name from when it was recorded (`automationName`, migration
  0045), and every run listing reads that, so a deleted automation's runs stay on the Runs page under the
  name they ran with. A user run also stores its task's label and its provider's name (migration 0046,
  supplied by the executor, which builds the provider that declares the task), and the Runs page shows
  them under the name ([`src/components/RunRow/index.tsx`](ref:path:src/components/RunRow/index.tsx)), so
  a run says what it did and in which service once the automation and the provider are gone.
- **Still open:** runs recorded before migration 0046 have no stored task, so a deleted automation's older
  runs say only its name.

## Open

### A whole number in the address — two schemas, two rules (recorded 2026-12-14, #280)

- **Departure:** north-star belief 8, "Two ways of answering one question is a defect, however well each
  works". Both sides answer "is this text a whole number, and which one": [`IdSchema`](ref:label:IdSchema)
  restates [`QueryIntSchema`](ref:label:QueryIntSchema)'s digit pattern, and its text branch accepts
  `"0"` though its number branch accepts only positive numbers, so one id reads differently as text and
  as a number.
- **Sides:** `IdSchema` and `QueryIntSchema` in [`contract/schemas.ts`](ref:path:contract/schemas.ts).
- **Heals by:** one statement of the digit rule that both read, with an id's text branch held to the
  same positive rule as its number branch.

### Wording an active filter — chips in the filter bar and in a saved query's summary (recorded 2026-12-14, MVP slice C22)

- **Departure:** north-star belief 8, "Two ways of answering one question is a defect, however well each
  works". Both sides answer "how is this chosen value worded for the owner", and word the same filter
  differently: a range reads "min–max" with an open end shown as an ellipsis in one and "N or more" or
  "up to N" in the other; a boolean reads from the rule's options in one and from its value labels in the
  other; a multi-value list shows a count in one and each chosen name in the other.
- **Sides:** [conditionLabel](ref:label:conditionLabel()) in
  [`MediaFilterBar/index.tsx`](ref:path:src/components/MediaFilterBar/index.tsx), and
  [formatValue](ref:label:formatValue()) in
  [`filterSummary.ts`](ref:path:src/lib/utils/filterSummary.ts). Both read the same choice helpers
  (`choiceText`, `optionChoices`).
- **Heals by:** one function that words a filter's value from its rule, which the filter bar's chips and
  the saved-query summary both call.

### A range rule's number — declared once for its span, repeated in its predicate (recorded 2026-12-13, MVP slice C22)

- **Departure:** north-star belief 8, "Each idea has one name and one way of working". Year declares
  the number it reads per title once (`numberOf: yearOf` in
  [`ruleRegistry.ts`](ref:path:server/modules/media/ruleRegistry.ts)) and tests it through
  `inRange(yearOf(item), value)`; the other range rules each repeat `inRange(<expression>, value)` with
  the number written into the predicate, so their held range cannot be read.
- **Heals by:** each range rule declaring `numberOf` and its predicate built from it, which gives every
  range control a held range.

### The stored setup lists — read twice (recorded 2026-12-13, MVP slice C22)

- **Departure:** north-star belief 8, as above. A rule's options read each instance's stored tags and
  profiles through `instanceListOptions` in
  [`ruleRegistry.ts`](ref:path:server/modules/media/ruleRegistry.ts); a task's choices read the same
  stored lists again through `storedChoices` in
  [`providers.procedures.ts`](ref:path:server/modules/providers/providers.procedures.ts), each mapping
  an entry to its own label.
- **Heals by:** one reader of an instance's stored list that both consume.

### An id choice's instance — decided by the instances active now (recorded 2026-12-13, #286)

- **Departure:** north-star belief 5, Warden owns what the owner makes in it and must never lose it.
  Each id option names the instance that minted it, but the filter bar groups id options, and decides
  whether a choice is stored qualified to one instance, by the instances active now (the `sources`
  answer in [`MediaFilterBar`](ref:path:src/components/MediaFilterBar/index.tsx)), so the same choice
  is stored differently as instances come and go.
- **Heals by:** #286 (MVP slice C23): grouping and storage taken from the options themselves.

### Two ways of paging a result (recorded 2026-12-07, #281)

- **Departure:** north-star belief 8, "Each idea has one name and one way of working … Two ways of
  answering one question is a defect". The Media results page through
  [`PagedResult`](ref:path:src/lib/pagedResult.ts) (pages by number, as the owner is about to see
  them); matches and run items page through
  [`usePages`](ref:path:src/lib/api/usePages.ts) and a "Load more" button.
- **Heals by:** matches and run items onto `useSightedList` (step 4 of #281); their answers carry a
  version then.

### Two owners of what the owner is about to see (recorded 2026-12-07, #281)

- **Departure:** north-star belief 8, as above. The results grid reports the rows on screen to the
  list's [`SightWindow`](ref:path:src/lib/sightWindow.ts), which decides what is wanted; each poster
  still decides for itself with its own watcher and its own 75ms dwell
  ([`MediaPoster`](ref:path:src/components/MediaPoster/index.tsx)), and its watcher reads only the
  first report of each batch, which leaves posters blank after fast scrolling.
- **Heals by:** posters taking "wanted" from the sight window (the poster change after #281's
  results view).

### A large-share warning only on the Automations page (recorded 2026-12-06, MVP slice C13)

- **Departure:** north-star belief 7 says Warden "warns well before the schedule reaches it when one
  would affect a large share of the library." Warden has
  no push channel, so the only warning is the flag on the automation's row
  ([`src/components/AutomationRow/LargeShareFlag.tsx`](ref:path:src/components/AutomationRow/LargeShareFlag.tsx)).
  A scheduled run acts unseen unless the owner opens the Automations page before it.
- **Heals by:** a way for Warden to reach the owner outside the app, which no slice plans yet.

### The scope declaration — reached three ways (recorded 2026-11-21, MVP slice C8)

- **Departure:** north-star belief 8 says "Each idea has one name and one way of working … how Warden
  is built. Two ways of answering one question is a defect, however well each works." The
  scope declaration (what Warden offers) reaches its server readers two ways: injected from the
  container (`providers.procedures.ts`, `media.rules.procedures.ts`, `automationService.ts`,
  `automationExecutor.ts`), and a direct import of the constant
  ([`server/modules/media/filterReadiness.ts`](ref:path:server/modules/media/filterReadiness.ts),
  [`server/modules/mediaQueries/mediaQueryService.ts`](ref:path:server/modules/mediaQueries/mediaQueryService.ts)).
  A test or configuration that injects a different scope is obeyed by some readers and ignored by others.
- **Heals by:** the feature-flags slice (#262), which reframes the scope declaration as feature flags and
  decides the one way they are received.

### Media-server links — one id per title (recorded 2026-11-16, MVP slice C12)

- **Departure:** north-star belief 3 says "an action acts on every copy the acting service holds".
  The catalog refresh links each title to one Plex and one Jellyfin id
  ([`server/modules/providers/catalogRefreshJob.ts`](ref:path:server/modules/providers/catalogRefreshJob.ts),
  `stampIdentity`: one `plexRatingKey`/`jellyfinItemId` column per title, overwritten by the latest
  match), so a media-server run acts on one of a title's items when the server holds several editions
  of it. Only one Plex instance's items are linked (`runForPlex` reads a single Plex source).
- **Heals by:** the link model holding every id a media server has for a title.

### Two series with one TMDB id — an item whose TVDB id names neither links both (recorded 2026-12-22)

- **Departure:** north-star belief 3 says "an exclusion protects all of it". When two series hold the same
  TMDB id and a media-server item's TVDB id names neither, the refresh falls back to the TMDB id and links
  the item to both series ([`catalogRefreshJob.ts`](ref:path:server/modules/providers/catalogRefreshJob.ts),
  `stampIdentity`). A delete aimed at one then removes the other, even when the other is excluded.
- **Why it stays:** nothing in the item's ids says which series it is. Linking neither would drop the
  protection that favourites and watch history give both.
- **Open:** the owner decides how such an item is matched. Until then the link goes to both.

### Media-server run history joins a source copy's state (recorded 2026-11-16, MVP slice C12)

- **Departure:** north-star belief 7 says "Afterwards, Warden can always say what it did, in which service, to which
  titles and when". A media-server run records each title it acted on by the title's first source copy, and the
  run's history reads that copy's removed flag
  ([`server/modules/automations/automationRunService.ts`](ref:path:server/modules/automations/automationRunService.ts),
  `listRunItems`), so a Plex run's item reads "removed" when that Radarr copy leaves Radarr, though Plex
  may still hold the title.
- **Heals by:** a run recording what it acted on in the acting service's own terms.

### Refresh schedules — fixed in code, not set by the owner (recorded 2026-11-16)

- **Departure:** north-star belief 6 says refreshing is scheduled work "on the same automation
  mechanism, so the owner can see and set how fresh Warden is". The
  catalog refresh and the enrichment job start on default schedules declared in code
  ([`server/modules/system/systemJobs.ts`](ref:path:server/modules/system/systemJobs.ts): hourly and
  every six hours), and system jobs cannot be edited, so the owner can see how fresh Warden is (the "As
  of" line, the System page) but cannot set it. A stored job keeps its own schedule across restarts, so
  a schedule the owner sets would hold; nothing lets them set one.
- **Heals by:** C21 "Owner-settable refresh schedules" (#272), which adds a schedule-edit verb and lets
  the owner set the refreshes' schedules.

### A provider's connection form — built once for adding and again for editing (recorded 2026-12-06, fracture audit at the end of MVP slice C13)

- **Departure:** north-star belief 8 says "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built." Entering and
  testing a provider's connection is built twice. The add form
  ([`AddProviderForm`](ref:path:src/components/AddProviderForm/index.tsx)) and the provider card's edit
  form ([`ProviderCard`](ref:path:src/components/ProviderCard/index.tsx)) each hold their own form state
  (name, address, API key, Jellyfin's user), decide on their own whether a type's address is hosted
  (from its default URL), build the address parts and settings they save, and run the connection test
  their own way. A change to what a connection needs is made in both, and the two already differ:
  issue #270 lists edit-only defects (a saved key kept for a new machine, a test result cleared on
  every save).
- **Heals by:** one provider connection form, used to add and to edit, owning the fields, the hosted
  rule, the payload and the connection test; the add form and the card only say whether it starts empty
  or from a saved provider.

### A new media server needs more than its connection (recorded 2026-11-16, MVP slice C9)

- **Departure:** north-star belief 9 says adding a service "changes nothing else. It needs no new kinds of
  condition or automation and no special cases." A new source, an actuator addressed by an existing column or a fact supplier
  is its type identity, its connection class and its class-map entry. A new *media server* also needs a
  role query on the factory (one per `mediaServer` value: `plexServerOf`, `jellyfinServerOf`), a link
  interface (`PlexLinks`, `JellyfinLinks`, each its server's own payload shape), a link slot and code
  path in the catalog refresh (`plexSource`/`jellyfinSource`, `runForPlex`/`runForJellyfin`), and a
  database column for its links (`AddressColumn` is tied to `media_identity`'s columns)
  ([`server/modules/providers/providerFactory.ts`](ref:path:server/modules/providers/providerFactory.ts),
  [`server/modules/providers/catalogRefreshJob.ts`](ref:path:server/modules/providers/catalogRefreshJob.ts)).
- **Heals by:** links held per media server rather than per column, so one link role serves every
  media server.

### Capabilities still keyed by provider type (recorded 2026-11-16, MVP slice C9)

- **Departure:** north-star belief 9 (no special cases elsewhere) and belief 2 (where a fact can be used
  and an action taken never depends on which services they are). These remain keyed by provider type
  rather than read from a declaration:
  - the stored primary media server, a `'PLEX' | 'JELLYFIN'` setting where belief 3 asks for the
    owner's choice between two providers of one kind; nothing applies it, so the first connected wins
    until the owner can choose (#264)
    ([`server/modules/appSettings/appSettingsService.ts`](ref:path:server/modules/appSettings/appSettingsService.ts));
  - the filter-choice contract keyed `radarr`/`sonarr`
    ([`server/modules/media/media.procedures.ts`](ref:path:server/modules/media/media.procedures.ts));
  - the source role interfaces typed by Radarr's and Sonarr's own payloads (`RadarrMovie`,
    `SonarrSeries`) ([`server/modules/providers/roles.ts`](ref:path:server/modules/providers/roles.ts));
  - `actuatorType` on each actuator connection, and the executor reading the derived addressing tables
    by type and comparing a row's type with the derived source owner, as the library cache does
    ([`server/modules/automations/automationExecutor.ts`](ref:path:server/modules/automations/automationExecutor.ts),
    [`server/modules/media/libraryCache.ts`](ref:path:server/modules/media/libraryCache.ts));
  - "runs tasks" detected by a runtime check (`isMediaActuator`) while every other capability is
    declared on the class;
  - the setup form's per-type special cases (Jellyfin's `userId`, which the connection test does not
    check).
- **Departure (belief 8, one way of reaching a provider):** a stored key is sent to a test of any path on
  the origin it was saved for, because `storedKeyFor` compares origins only
  ([`server/modules/providers/connectionProbe.ts`](ref:path:server/modules/providers/connectionProbe.ts)).
- **Heals by:** each remaining caller asking a declaration; the primary provider becomes a per-kind
  instance choice (#264). Facts healed in C11 (above).

### TMDB ids matched without content type (recorded 2026-11-22, MVP slice C11)

- **Departure:** north-star belief 3: "Everything that asks 'is this the same title' gets the
  same answer." A title is identified per content type (a TMDB movie id and a TMDB tv id with the same
  number are different titles), but a reporter matched by TMDB id answers by the bare number: Enrichment
  gives a TMDB-matched reporter's answer for an id to every title that id names, movie and series alike
  ([`server/modules/media/enrichmentJob.ts`](ref:path:server/modules/media/enrichmentJob.ts)), Seerr's
  answers carry no content type, and TMDB's status lookup tries the movie endpoint before the tv one
  ([`server/modules/providers/connections/tmdbProvider.ts`](ref:path:server/modules/providers/connections/tmdbProvider.ts)).
  A request for a film can therefore read as a request for an unrelated series sharing its number.
- **Heals by:** a TMDB-matched reporter answering per content type, and Enrichment matching by content
  type and TMDB id, as the catalog refresh's grouping does.

### Catalog facts named for a product (recorded 2026-11-22, MVP slice C11)

- **Departure:** north-star beliefs 2 and 8: where a fact can be used never depends on which service
  supplies it, and each idea has one name. Reported facts are named for what they mean, but some catalog
  facts and their rules still carry the product's name: `radarrStatus`, served as "Radarr status"
  ([`server/modules/media/ruleRegistry.ts`](ref:path:server/modules/media/ruleRegistry.ts),
  [`server/modules/media/movie.ts`](ref:path:server/modules/media/movie.ts)).
- **Heals by:** naming each catalog fact and its rule for what it means (a movie's release status), with
  a migration of any stored rule key, as the reported facts were renamed in C11.
