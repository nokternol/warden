# Warden MVP path

**Status:** approved when this file merges to `main`. Execution is tracked in GitHub Issues (see
[Tracking and sign-off](#tracking-and-sign-off)). Each slice below is one PR, built test-first (`tdd`). Wider provider coverage is sequenced after this MVP (see [Post-MVP](#post-mvp-parked-in-order)).

## Definition of done

The MVP is done when all three of these hold for the deployed container:

1. **Everything exposed works.** Every feature in [In scope](#in-scope) is reachable, works, and is
   verified in G1. Every offered provider type, rule and task is included.
2. **Nothing else is exposed.** Every path to a deferred feature is blocked: no nav item, reachable
   page, API route, provider type, rule or task leads to it. Deferred code stays in the codebase,
   compiled, typechecked and covered by its existing tests, ready to be un-deferred (decision 7).
3. **The system is simplified.** Simplified means low cognitive load. Each concept has **one name**
   and **one mechanism** across UI, API, code and docs, and no two of those contradict each other.
   `GLOSSARY.md`'s glossary is the single list of names, fed by this plan's [Glossary](#glossary)
   as slices ship. Names are not test-enforced: wording is checked in review, and renamed types are
   proved complete by typecheck.

Exposure is decided by **one mechanism**: a single **scope declaration** (`contract/scope.ts`,
created in C5 with the deferred provider types, rules and tasks, and extended by S1 with pages and API
procedures) lists every deferred page, API procedure, provider type, rule and task. The server
refuses deferred procedures, leaves deferred types, rules and tasks out of its projections, and
refuses to create a deferred provider type or to enable or automate a deferred task.
The client hides deferred nav items and page sections, and a deferred page URL answers 404. Nothing
else decides exposure, and un-deferring a feature is one line removed from that file (for a rule,
provided it has a live producer of an offered type).

## In scope

| Feature | What must work |
|---|---|
| **Sign-in** | Plex sign-in by the owner only (the first sign-in claims the instance), sign-out, and a session that survives a container restart. |
| **Providers** | Add, edit, test and delete a provider of an offered type. Radarr/Sonarr allow multiple instances. Enable tasks per instance. |
| **Media** | Browse movies and series from configured sources. Filter, filter by title, sort and paginate. A filter that can't be trusted shows as a warning beside the results, apart from any provider that could not be read. Results reflect Warden's own changes (a run, a provider added or removed) without waiting for the cache to expire. |
| **Queries** | Save a filter set as a query, list, preview and delete. The list marks a query **Broken** with each reason and what fixes it. A query an automation uses can't be deleted, and a query on a rule no offered provider produces can't be saved. |
| **Automations** | Create from one or more include/exclude queries, a task (with its select parameter, if any) and a schedule. List, Run Now, Disable/Enable and Delete. A destructive task is marked as destructive. First-run guidance when setup is incomplete. An automation whose filters can't be trusted is skipped, not run, and its row lists what stops it and what fixes it. The row states how many titles it would act on now, opens them in one step, and flags a destructive run that would act on a large share for review; a run is never skipped for its size. Run Now of a destructive task asks once, naming it destructive and listing any reason the run will be skipped, and can be confirmed at once. |
| **Runs** | History of runs with status (succeeded, failed, or skipped as invalid with its reason), count, error and the items each run targeted, including items since removed from their source. |
| **System** | System automations (identity resolution, enrichment) listed with Run Now, health status, and media data reset. |
| **Delivery** | `docker compose up` with a persistent volume, a health check, graceful stop, migrations on boot, and an image published by CI. |

The [Destination scenario](#destination-scenario) exercises the core path through these features.

## Out of scope (deferred and blocked)

These stay in the codebase untouched apart from glossary renames, which typecheck forces on all
code. Every path to them is blocked by the scope declaration.

| Surface | Why it's deferred |
|---|---|
| Dashboard page | Automations plus first-run guidance is the MVP landing page (decision 3). |
| Media-page ratings panel | No MVP job reads per-title ratings; the browse-library view and a normalized rating are post-MVP. It reads the one ratings mechanism, `contract/ratings.ts` (C6). |
| `/api/providers/metadata` | No MVP consumer. |
| `/api/app-settings` (the `appSettings` module) | No UI and no consumer yet. It is the input to the post-MVP precedence work. |
| Provider type TVMAZE | Not buildable through `ProviderFactory` yet (its API key is lost), so offering it is a reachable broken path (L1). |
| Provider type OMDB | No consumer until per-source ratings have an identity-keyed store (`docs/intent/media-ratings-provider.md`). |
| Provider type TMDB | Not in the verification stack (decision 9). Login-page backdrops keep using the `TMDB_API_KEY` environment setting, which is separate from the provider type. |
| Rules with no control or no live producer | For example, `certification` has no lookup today. C5's invariant lists them in the declaration. |

Which provider types and tasks are offered is decided by decisions 9 and 10: **offered means
verified in G1**, and everything else of those kinds is declared deferred.

## Glossary

One name per concept, everywhere. Settled names live in
[`GLOSSARY.md`](../../../GLOSSARY.md#glossary--one-name-per-concept). Each slice moves
its decided-but-unbuilt rows into `GLOSSARY.md` when it ships; every row has shipped, so none are
pending.

## Destination scenario

> A self-hoster runs `docker compose up` and signs in with Plex. The first account becomes the owner,
> and every other account is refused. They add Radarr, Sonarr, and Plex or Tautulli, then build the
> query *"tagged `list-import`, added more than 90 days ago, unwatched"* and save it. They attach
> **Unmonitor movie** on a daily schedule and press **Run Now**. Runs then shows *which titles*
> changed. The container restarts with the schedule, history and session intact.

Every rule and task in it already exists (`tagIds`, `addedDaysAgo`, `watched`, `unmonitorMovie`).

## Design constraints

### Primary: simplify (low cognitive load)

A reader should never meet two names for one thing, two mechanisms for one job, or a doc that
contradicts the code. Every slice is judged against these lenses:

- **One name.** A slice that introduces or keeps a second name for a glossary concept is rejected.
- **One mechanism.** Prefer extending the existing authority. A slice that adds a map, enum, fetcher,
  endpoint or control beside an existing one is rejected. The fracture ledger's rule applies: *a
  translator is a fracture, persisted.* Heal by deleting the second vocabulary, never by bridging it.
- **Deletion.** Each slice names what it **deletes**. A heal that only adds code hasn't healed
  anything.
- **Altitude.** Fix the mechanism, not each call site. Examples: one default-deny auth mount instead
  of about 40 per-handler guards, and one registry field instead of a client lookup table.

### UI: impeccable (product register)

[`PRODUCT.md`](../../../PRODUCT.md) and [`DESIGN.md`](../../../DESIGN.md) are binding. Their
principles become these acceptance checks on every UI slice:

- **State clarity over polish.** Every surface has explicit loading, empty, error and success
  states. A destructive action states its blast radius (*"Deletes files for 214 movies"*) before it
  can be committed.
- **Density over decoration.** Tables and lists, not card grids or metric tiles.
- **Dark-first, WCAG 2.1 AA.** Body text 4.5:1, interactive elements 3:1, visible focus rings, and a
  reduced-motion alternative for every transition.
- **Banned:** side-stripe accent borders, gradient text, decorative glass, identical card grids,
  and an eyebrow above every section. Numbered steps only where the order is real (F1's first-run
  checklist).
- **Process:** story first. Each component change starts in its `.stories.tsx` under `yarn ladle`
  with `playwright-cli`, then gets verified in context under `yarn dev` (root `CLAUDE.md`). Stories
  use glossary names.

## Baseline (verified 2026-10-03, `main` @ `2fc775a`)

- `yarn typecheck` ✅, `yarn depcruise:ci` ✅, `yarn test:run` ✅ (166 files, 1,420 tests).
- The container image has **never been built in CI** and had never been built and run: its `CMD`
  named a file that did not exist. E1 makes the image verifiable locally, and E3 runs the same smoke
  script in CI.

## Findings this plan heals

### Blockers to exposing the container

| # | Finding | Evidence |
|---|---|---|
| X1 | **Any Plex account can sign in.** The first sign-in creates a user with no owner or allowlist check. Combined with X2, a stranger could configure providers and run delete tasks. | `server/modules/auth/authService.ts` `authenticateWithPlex`. **Healed by A2:** the first sign-in claims the instance as its one user (the owner); any other Plex account is refused with 403 and no user row. |
| X2 | **Auth is opt-in per handler, and coverage has gaps.** `/api/providers/*` (tasks, task-options, metadata, ratings) and `/api/filter-fields` have no guard. One route carries the comment *"dev/config-time endpoint — add auth when the feature moves beyond the playground stage."* | `providers.routes.ts`, `providers.handler.ts` (0 guards), `media.filterFields.*` (0 guards). **Healed by A1:** the contract implementer's root guard refuses every procedure except four public ones (health, Plex sign-in, sign-out, backdrops), pinned by `defaultDenyAuth.integration.test.ts`. |

### Two names or two mechanisms for one concept

| # | Fracture | Evidence |
|---|---|---|
| F1 | **Automation verb model, stated three ways.** `GLOSSARY.md` says *Run Now / Disable / Archive, never Play/Pause*. The code says status `'paused'` with Pause/Play icons. `system-vs-user-automations.md` says *Pause/Resume/Delete*. | `automationService.ts:50`, `AutomationRow/index.tsx:6,165`, `automations.schemas.ts:72`, `useAutomations.ts:51,82` |
| F2 | **Movie/series has three spellings.** `ContentType` vs `MediaKind` (16 sites), the value `'show'` vs `/api/media/series`, `seriesSort`, `SERIES_PARAM_TO_KEY`, and UI copy "No series match". | `providers/roles.ts:101`, `filterRegistry.ts:11`, `media.routes.ts:33` |
| F3 | **Three HTTP homes for providers and settings.** Provider CRUD lives at `/api/settings/providers` in a "transport-only" module, tasks at `/api/providers`, and system settings in an `appSettings` module **missing from `.dependency-cruiser.cjs`, so its boundaries are unenforced**. | `server/modules/index.ts`, `.dependency-cruiser.cjs:14`. **Healed by B3:** provider create/read/update/delete and the connection test are served at `/api/providers` from the providers module, the `settings` module is gone, and `boundaries.test.ts` fails when a module directory has no dependency rule (`appSettings` now has one). |
| F4 | **Docs contradict code.** Core model: *"one active provider per type"* vs multi-instance sources, *"roles declared by the interfaces it `implements`"* vs adapter-bound roles, and an `addedBy=list` rule that doesn't exist. `precedence.ts` says `primaryMediaServer` "isn't built yet" while an unused `applyPrimaryMediaServer` exists. The implementation map says AutomationBuilder has no single-select parameter UI, but it does. The ledger cites the wrong path for `mediaQueryAdapters.ts`. Two intent docs link to missing files. The Dockerfile says `warden.db` vs config `maintainarr.db`. The README says port 5056 vs 5057. `INVENTORY.md` describes deleted files. | as cited |
| F5 | **Rule vs filter used interchangeably.** `MediaRule`/`MEDIA_RULES`/`useMediaRules` beside `filterRegistry.ts`, `/api/filter-fields`, `FilterValue`, `MediaFilterBar` and the UI's "Add filter". | `filterRegistry.ts`, `useMediaRules.ts`. **Healed by B6:** the registry is `ruleRegistry.ts` and is served at `/api/rules`; a filter is `Filter { ruleKey, value }` with an instance-scoped value of `{ providerId?, ids }` (migration 0029 folded the `providerId` column into it), and the retired names are in `GLOSSARY.md`'s deprecated table. |
| F6 | **"Saved queries"** in the live UI, a name `GLOSSARY.md` retired. | `pages/automations/index.page.tsx` |
| F7 | **"Source" means four things:** the `MediaSource` role, an automation's include/exclude `MediaQuerySource`, `MediaQuerySpec.sources`, and a rule's `sourceProviders`. | `mediaQueryEngine.ts:27`, `filterRegistry.ts`. **Healed by B6:** "source" keeps the `MediaSource` role only. An automation has included and excluded `queries` (`AutomationQuery`, table `automation_queries` via migration 0028), a query spec holds `clauses`, and a rule lists its `providers`. |
| F8 | **System automations are called "Tasks"** on the System page, while "Task" means a provider action everywhere else. Stories add "New Task" and "Active Tasks" for automations, plus "Collections". | `pages/system`, `*.stories.tsx` |
| F9 | **The client re-declares the provider catalogue.** `PROVIDER_REGISTRY` lists 8 of the 10 types with hand-written labels and `filterCapabilities` strings, while the server's enum, factory and roles are the real authority. | `src/lib/provider-registry.ts`. **Healed by C5:** the server's provider-type catalogue (`providerCatalogue.ts`) is projected at `/api/providers/types`, the client derives the add-provider list, card labels, API paths, filter data and order from it, and `provider-registry.ts` plus the form's and card's per-type maps are deleted. |
| F10 | **Ratings have two mechanisms**: rating filters via source fields of the normalized item, and an ad-hoc `/api/providers/ratings` aggregation feeding a separate page and panel. | `ratingsAggregation.ts`, `pages/ratings`. **Healed by C6:** `contract/ratings.ts` reads each title's Radarr/Sonarr ratings for both the rating filters and the deferred ratings panel; the aggregation, its route and the Ratings page are deleted. |
| F11 | **Title lookup has two mechanisms**: the title filter, and the Search page's cross-provider metadata search. | `pages/search`, `media.search.*`. **Healed by C7:** Search was deleted (decision 13); the title filter is the one title lookup. |
| F13 | **The rule descriptor leaks engine concerns to the client.** It is `Omit<MediaRule, 'predicate'>`, so `sourceField` and `sourceProviders` cross the wire, and the client's `groupsFor` derives section headings from providers. The client also re-declares `MediaRuleDescriptor` itself. The rule/filter split is load-bearing: precedence and production are engine concerns. | `filterRegistry.ts:57`, `MediaFilterBar/index.tsx:830`, `src/hooks/useMediaRules.ts:7`. **Healed by C2:** the descriptor is the contract's presentation allowlist, built by `toDescriptor`; headings come from each rule's `group`, and the client imports the type from `@contract/media`. |
| F12 | **The client/server bridge is partial, so either side can grow alone.** 48 `defineRoute` routes, but only 21 declare a response schema and 5 server files share the client's schemas. The client hand-writes 43 `/api/...` URL strings, and 1 hook validates a response. MSW mocks are a third hand-kept copy. The dependency runs backwards (`server/` imports `src/lib/api/schemas.ts`), and the client imports server internals (`@server/modules/media/browseRangeKeys`). Nothing fails when a route is added on one side only. | `server/kernel/defineRoute.ts`, `src/lib/api/schemas.ts`, `src/hooks/*`, `tests/mocks/handlers/*`, `src/lib/mediaQueryAdapters.ts:31` |

### Duplication (one job, many copies)

| # | Duplication | Evidence |
|---|---|---|
| D1 | **13 hand-rolled SWR fetchers.** Each has its own error string, an unchecked `json.data as T` cast, and inconsistent envelopes (`/api/filter-fields` returns a bare array). Server error messages are swallowed. | `src/hooks/use*.ts` |
| D2 | **The client re-declares rule presentation:** `BOOLEAN_VALUE_LABELS`, `SEGMENT_LABEL_OVERRIDES`, `ENUM_OPTIONS`, and key-switched `csvIdOptions`/`csvStringOptions`. | `MediaFilterBar/index.tsx:855-1000`. **Healed by C2:** each rule declares its own `valueLabels`, `options`, `shortLabel`, `lookup` and `group`, and the filter bar reads them from the descriptor. |
| D3 | **Browse and save encode filter state two ways.** `MOVIE_PARAM_TO_KEY`/`SERIES_PARAM_TO_KEY` + `toFilterValues()`, a range satellite map and its coverage check, and the client mirror `toBrowseParams()`. | `media.handler.ts:169-345`, `src/lib/mediaQueryAdapters.ts:194` |
| D4 | **Three multi-select controls** in one 1,829-line file. | `MediaFilterBar/index.tsx:136,342`, `filters/OptionFilter` |
| D5 | **`'active' \| 'paused'` declared in four places**, and `z.enum(['movie','show'])` re-declared beside `ContentTypeSchema`. | F1 sites, `mediaQueries.schemas.ts:15` |
| D6 | **Migrations copied into the image twice**, and `nodemon` ships in production dependencies. | `package.json` `build:server`, `Dockerfile`. **Healed by E1.** Neither migrations copy landed where `server/database/index.ts` reads, and `CMD` and `yarn start` named a `dist/index.js` that is really `dist/server/index.js`. `build:server` copies migrations beside the compiled module, `CMD` and `yarn start` run `dist/server/index.js`, and `nodemon` is not a dependency. |

### Loose ends (reachable but broken, or unreachable but present)

| # | Loose end | Evidence |
|---|---|---|
| L1 | Creating a SEERR or TVMAZE provider passes validation, then throws in `ProviderFactory`. | `settings.schemas.ts:4` (`nativeEnum`), `providerFactory.ts:72`. **Healed by C5:** provider create and the connection test answer 400 for a type `contract/scope.ts` defers, before anything is stored or contacted. |
| L2 | `/api/providers/metadata` and `/api/app-settings` have no consumer. | route grep. **Healed by S1:** both are deferred in `contract/scope.ts` and answer 404. |
| L3 | Rules in the API that the UI can never render, such as `certification`. | `ruleRendersControl`. **Healed by C2:** the descriptor's shape gives every served rule a control, and `/api/rules` leaves out a rule that cannot be described, so `ruleRendersControl` is gone. |

## Slice protocol

Each slice is made by the steps in root `CLAUDE.md`'s *How every change is made*; this plan does not
restate them. It adds, per slice:

- Post the agreed shape and cycle list to the slice's issue before the first RED.
- Each slice's Findings and Behaviours describe the tree as of `2fc775a`. If the code differs, stop
  and ask the owner; do not adapt the plan silently.

**What each slice provides as input:**

- **Behaviours.** Observable behaviours the cycle list is drawn from, in domain language. These are
  not pre-written tests and not a batch.
- **Expected end state.** The structure the plan expects once the cycles are done. RED is the
  interface-design instrument, so where cycles reveal a better shape, the slice PR updates this file
  to match what was built.
- **Deletes.** Duplicates the slice replaces with the one canonical mechanism, such as a second
  fetcher, a translator or a client-side copy of a server catalogue. These are REFACTOR-phase DRY
  targets, and the slice isn't done while any remain. A *Deletes* line never names a feature;
  features out of MVP scope are deferred and blocked by S1, never removed.
- **Model.** The model the session building the slice runs on, or a delegated build agent's model
  override.

**Slices that are not TDD:** B4 (docs, governed by `docs-lifecycle`), F2 (design pass, governed by
`impeccable`; any behaviour change it needs becomes a TDD cycle) and G1 (acceptance, governed by
`playwright-cli`).

**Around the cycles:**

- **Gate:** the push hook and CI green (root `CLAUDE.md`).
- **Commits:** one commit per green cycle, staging files by name (never `git add .`/`-A`).
- **Durable writing (root `CLAUDE.md`):** every commit message, code comment and PR description
  states information that stays true and useful: the behaviour that now exists, the design decision
  the cycle settled and why. It never records the journey (attempts, mistakes fixed along the way,
  session context), and comments never narrate the task. A cycle's commit message is the durable
  part of its record. The PR description summarises the slice's end state (What / Why / Changes /
  Testing).
- **Findings:** a slice finishes what it finds. Work too big to fit becomes its own slice, with a
  section here and an issue in the `MVP` milestone that G1 depends on. The session building the slice decides this and
  states it in the PR; the owner is not asked to sanction it. A minor observation outside the slice's
  scope is a note in the PR description and does not become an issue.
- **Docs:** `docs-lifecycle` triggers for every moved, renamed or behaviour-changed file. Each heal
  gets a fracture-ledger entry, Open when the slice starts and Healed when it merges. The post-commit
  hook rebuilds the graph from the code's AST and relinks the docs; no LLM extraction pass.

## Tracking and sign-off

- **Design:** this file. Changes to a slice's scope are edits here, made in the slice's own PR.
- **Execution:** GitHub Issues on `nokternol/warden`, in an `MVP` milestone. There is one issue per
  slice plus G1's acceptance issue, labelled by track (`track:S`, `track:A`…`track:G`), by model
  (`model:sonnet`/`model:opus`), and `blocked` until prerequisites merge. A parent tracking issue
  lists every slice as a sub-issue, with the dependency diagram below.
- **Progress:** each PR says `Closes #n`, so merging closes the slice. The milestone's completion
  percentage is the progress bar.
- **Plan sign-off:** merging the PR that adds this file. Issues are created from the merged version.
- **Slice sign-off:** reviewing and merging its PR. The issue's checklist must be met: the shape and
  cycle list posted to the issue, one commit per green cycle, deletes done, gates green, docs updated,
  findings handled, and, for UI slices, screenshots shown to the user (not attached to the PR).
- **MVP sign-off:** ticking G1's checklist (every In-scope feature, offered provider type and offered
  task, verified on the published image on the NAS), then closing the milestone. `docs-lifecycle`
  then folds this plan's lasting content into `docs/architecture/` and deletes it.

### Picking up and closing a slice

- **Workable:** open, in the `MVP` milestone, not the tracking issue #76, not labelled `blocked`
  or `in-progress`, and not closed by an open PR.
- **Unblock first:** each slice issue's body has a line `**Depends on:** #57 (B5), #67 (C5)` (or
  `none`). Remove `blocked` from every issue whose listed dependencies are all closed:

  ```bash
  R=repos/nokternol/warden
  gh api --paginate "$R/issues?milestone=1&state=open&labels=blocked&per_page=100" --jq '.[].number' | while read -r n; do
    open=$(gh api "$R/issues/$n" --jq '.body' | grep -m1 '^\*\*Depends on:\*\*' | grep -o '#[0-9]\+' | tr -d '#' \
      | while read -r d; do gh api "$R/issues/$d" --jq .state; done | grep -c '^open$')
    [ "$open" -eq 0 ] && gh api -X DELETE "$R/issues/$n/labels/blocked" >/dev/null && echo "unblocked #$n"
  done
  ```

  The loops use `while read` because the shell is zsh, which does not word-split an unquoted
  `$var`; a `for d in $deps` loop sees one multi-line value and wrongly unblocks.
- **Claim:** add the `in-progress` label and comment "Claimed by a session on branch
  `mvp/<id>-<slug>`", then branch `mvp/<id>-<slug>` from an up-to-date `main`.
- **Before the PR:** each *Deletes* item is gone (grep for it); `git diff main --stat --
  docs/north-star` is empty; if the cycles changed the expected end state, this file is updated in
  the branch.
- **PR:** title `<id> · <slice title>`; body What / Why / Changes / Testing with `Closes #<n>`.
  Tick the issue's checklist items that are now true with
  `gh api -X PATCH $R/issues/<n> -F body=@file` (`gh pr edit` fails on this machine's `gh`).
  Merging is the owner's sign-off; a session never merges.

## Slices

```mermaid
flowchart LR
  C0[C0 one API contract] --> S1[S1 block deferred surfaces]
  C0 --> A1[A1 default-deny auth]
  C0 --> B3[B3 one provider home]
  A1 --> A2[A2 owner-only sign-in]
  B1[B1 Disable verb] --> F1[F1 first-run path]
  B2[B2 movie/series] --> C3[C3 browse speaks registry]
  B5[B5 glossary + UI names] --> E1
  B5 --> B6[B6 rule, filter, query, source names]
  B6 --> C2[C2 rule presentation on registry]
  B6 --> D4[D4 invalid automations are skipped]
  C0 --> C3
  C0 --> D1[D1 destructive guard]
  C0 --> F1
  C2 --> C4[C4 one multi-select]
  C2 & B3 --> C5[C5 server decides exposure]
  D2[D2 run lists what changed]
  B5 & C5 --> D3[D3 Seerr is the one request manager]
  E1[E1 image correct + compose] --> E3[E3 CI smoke + publish]
  A2 --> E3
  C3 & C4 & C5 & D1 & D2 & D3 & D4 & F1 --> F2[F2 impeccable pass]
  B6 --> B7[B7 rule key and content type in the schema]
  C5 --> C6[C6 one ratings mechanism]
  C5 --> C7[C7 one title lookup]
  F2 & E3 & B7 & C6 & C7 --> G1[G1 acceptance + docs closure]
```

C0 goes first because S1, A1 and C5 all enforce through the contract. After it, tracks
A, B, D2 and E can run in parallel. Track B's renames land before the C slices that touch the same
names, so nothing is renamed twice.

### Track S — Scope

**S1 · Block deferred surfaces** *(decision 7; after C0)*
- **Model:** Opus 5.5 (the single exposure mechanism every surface consults).
- **Why:** [Out of scope](#out-of-scope-deferred-and-blocked), L1, L2.
- **Behaviours:**
  - A deferred API procedure answers 404, and its handler is never invoked.
  - A deferred page URL answers 404, and the navigation offers exactly the In-scope pages: Media,
    Automations, Runs, Providers, System.
  - A deferred section inside an in-scope page (the media-page ratings panel) does not render.
  - Every entry in the scope declaration names something that exists, so a stale entry fails the
    build.
  - Un-deferring is removing one entry: the surface is then reachable with no other change.
- **Expected end state:** `contract/scope.ts`, the single declaration. C5 created it with the
  deferred provider types, rules and tasks, injected into the server as the kernel cradle's `scope`
  and read by C5's projections. S1 extends the same `Scope` with the deferred pages and API
  procedures, read by the contract implementer (refuses deferred procedures) and by the client's
  nav, page guard and section guard. Deferred code and its tests stay as they are.
- **Expected end state (as built):** `Scope.deferred` gains `procedures` (contract route paths, so one
  entry covers a resource), `pages` and `sections`, with `isOfferedProcedure`, `isOfferedPage` and
  `isOfferedSection`. The root middleware in `server/kernel/api.ts` checks deferral before default-deny.
  `requireAuth` became `guardPage`, which every signed-in page's `getServerSideProps` calls, so a
  deferred page needs no change of its own. `resolveNavItems` is the only reader of the nav lists.
  The sidebar's `/settings` entry is labelled Providers, and with the ratings panel deferred, Media
  cards have no click handler. `src/__tests__/contract/scope.test.ts` fails on a stale procedure, page or
  section entry.
- **Docs:** `docs/architecture/` gains the scope mechanism; architecture docs describing deferred
  surfaces note that they're deferred.

### Track A — Safe to expose

**A1 · Default-deny API auth** (after C0)
- **Model:** Opus 5.5 (security boundary; contract-driven coverage test).
- **Why:** X2. One guard at the root, with an explicit public allowlist, not per-handler opt-in.
- **Behaviours:**
  - An unauthenticated call to any contract procedure is refused with 401.
  - The public allowlist (health, Plex sign-in, sign-out, login-page backdrops) still answers
    unauthenticated.
  - A procedure added later is refused unauthenticated without anyone listing it.
- **Expected end state:** one auth middleware at the contract implementer's root (C0), with the allowlist
  declared on the contract.
- **Deletes:** the `public` marks on contract procedures that must not answer anonymously (C0 kept
  the previously unguarded routes public: provider tasks/task-options/metadata/ratings and the rules).
  The per-route `isAuthenticated()` calls and the "playground stage" comment went with C0's transport.
- **Note:** `BYPASS_AUTH=true` (development only, refused in production by config validation) lets
  every procedure answer without a user, for browser tooling. A1's coverage test keeps it in mind:
  the default-deny behaviours hold with the bypass off.

**A2 · Owner-only sign-in** *(decision 1)*
- **Model:** Opus 5.5 (security; ownership semantics).
- **Why:** X1.
- **Behaviours:**
  - The first Plex sign-in on a fresh instance becomes the owner.
  - A different Plex account is refused, and no user is created for it.
  - The owner signing in again succeeds and refreshes their stored token.
  - The login page tells a refused account why it was refused.
- **Expected end state:** an owner check in `authenticateWithPlex`. As built, the owner is the instance's
  one user row, so there is no owner column. The first sign-in claims an empty user table with one
  conditional insert, which also settles two simultaneous first sign-ins. Identity is the Plex id, and
  email is accepted only for a row stored before its Plex id was known. A refusal is a 403 `FORBIDDEN`
  that the login page's `signInFailure` classifies as `refused`.
- **Verify:** the login page shows a clear refusal state for a non-owner. Story first.

### Track B — One name per concept

**B1 · Automations are Disabled, not Paused** *(decision 2)*
- **Model:** Sonnet 5.5 (mechanical schema + migration + rename).
- **Why:** F1, D5.
- **Behaviours:**
  - An automation's status is `active` or `disabled`, and nothing else is accepted.
  - An active automation's row offers *Disable*, and a disabled one offers *Enable*. No Play or
    Pause control appears.
  - An automation stored as `paused` reads back as `disabled` after migration.
- **Expected end state:** one shared schema consumed by `automations.schemas.ts`, `automationService.ts` and
  `useAutomations.ts`, plus the migration.
- **Deletes:** the four literal unions and the `Pause`/`Play` imports.
- **Docs:** `GLOSSARY.md`'s verb row becomes *Run Now / Disable / Enable / Delete* (Archive stays
  in `docs/intent/automation-archive.md`). Correct `system-vs-user-automations.md`.

**B2 · One name for movie/series** *(decision 8e)*
- **Model:** Sonnet 5.5 (type + value rename with a data migration, guarded by typecheck).
- **Why:** F2, D5.
- **Behaviours:**
  - A content type is `movie` or `series`. `show` is rejected.
  - A query or identity stored as `show` reads back as `series` after migration.
- **Expected end state:** `ContentType` is the only TypeScript name, declared once as `ContentTypeSchema` in
  `contract/schemas.ts` (the contract owns wire types since C0) and imported by media, providers and the
  client. `NormalizedShow`/`show.ts` become `NormalizedSeries`/`series.ts`.
  `SOURCE_OWNER_BY_KIND` becomes `SOURCE_OWNER`. Migration 0026 rewrites stored `show` queries and
  identities to `series`.
- **Deletes:** `MediaKind`, the `ContentType` alias in `filterRegistry.ts`, the client's duplicate
  `ContentType` declaration and the inline `'movie' | 'show'` unions.

**B3 · One home for providers** (after C0)
- **Model:** Opus 5.5 (module move + dependency-direction rules).
- **Why:** F3.
- **Behaviours:**
  - Providers are created, read, updated, tested and deleted under `/api/providers`.
  - `/api/settings/providers` answers 404.
  - A module directory under `server/modules/` that the dependency rules don't cover fails the
    boundary check.
- **Expected end state:** move the CRUD handlers into `modules/providers/`.
- **Expected end state (boundaries):** `appSettings` joins `MODULES`/`ALLOWED_TARGETS` with its
  existing behaviour unchanged. Its route stays deferred by S1.
- **Deletes:** the transport-only `settings` module and the `/api/settings/providers` paths, whose
  handlers now live in `providers`.

**B4 · Docs agree with code** (doc-only, via `docs-lifecycle`)
- **Model:** Sonnet 5.5 (doc corrections from a fixed list).
- Fix every F4 item. Rewrite the core model's example as the Destination scenario. `INVENTORY.md`
  stays, with a header marking it a dated snapshot rather than current fact. Record F1–F11
  and D2–D3 in the fracture ledger as Open entries pointing at their slices.

**B5 · Glossary and user-facing names** *(decisions 6, 8)*
- **Model:** Sonnet 5.5 (renames; TDD covers only the runtime paths).
- **Why:** F6, F8, and the `maintainarr` residue: log filenames, the Plex OAuth product/device name,
  default `DB_PATH`, the Cypress home test, fixtures, `.env.example`, `config/README.md` and README
  links.
- **Behaviours:**
  - With no `DB_PATH` set, the database is `./config/db/warden.db`.
  - Logs are written as `warden-*.log`, and Plex lists the app as Warden.
- **Expected end state:** move the [Glossary](#glossary)'s built rows into `GLOSSARY.md` as
  documentation (no automated check reads it); the rows whose renames belong to later slices stay
  in the plan until those slices ship. Rename UI copy and stories as plain edits, verified in Ladle and
  `yarn dev`: Query not "Saved query", System automations not "Tasks", the Runs page at `/runs` not
  Activity, no Collections/services.
- **Note:** the new Plex product name makes the instance show up as a new device on plex.tv.
  Existing sessions keep working.

**B6 · Rule, filter, query and source names in code and API** *(decisions 8a, 8c, 8d)*
- **Model:** Sonnet 5.5 (cross-cutting rename; typecheck proves completeness).
- **Why:** F5, F7.
- **Behaviours:**
  - The retired code names (`filterRegistry`, `filterFields`, `FilterValueEntry`,
    `MediaQuerySource`, `querySources`, `sourceProviders`) are gone, and typecheck passes. They are
    listed in `GLOSSARY.md`'s deprecated table.
  - An automation's included and excluded queries survive the table rename intact.
  - A filter is exactly a rule key and a value. An instance-scoped value (tags, quality and language
    profiles) names the configured instance its ids belong to inside the value itself.
  - Stored instance-scoped filters read back with the same meaning after migration.
- **Expected end state:** rules live in `ruleRegistry.ts` (`MEDIA_RULES`, `MediaRule`,
  `MediaRuleDescriptor` unchanged apart from `providers`) and are served by the contract's `rules`
  procedure at `/api/rules`. A filter is `Filter { ruleKey, value }`, and an instance-scoped value is
  `{ providerId?, ids }` (`providerId` being the codebase's existing name for a configured instance;
  absent means the value was unqualified, which the engine reads in each item's own instance, as before).
  Migration 0029 folds `media_query_filter_values.providerId` into the value. An automation has
  included and excluded `queries` (`AutomationQuery { queryId, role, sortOrder }`, table
  `automation_queries` via migration 0028; `sortOrder` stays because it orders the list). A query spec
  holds `clauses` (`MediaQueryClause`), and a rule lists its `providers`.

**B7 · Rule key and content type in the schema** (after B6; must merge before G1)
- **Model:** Sonnet 5.5 (a column rename; typecheck proves completeness).
- **Why:** two stored names survived B6 and B2 because renaming them needs a migration, and the
  fracture ledger holds them open as *"Rule key and content type — two names kept"*. The column
  `media_query_filter_values.filterKey` holds a rule key, and `media_identity.kind` holds a content
  type. Definition of done item 3 (one name per concept across code) is not met while they remain.
- **Behaviours:**
  - A saved query's filters read back unchanged after the migration, with every rule key intact.
  - Every grouped title keeps its content type after the migration, and a movie and a series with the
    same external id stay separate titles.
  - Identity resolution, browse, saved queries and automation runs behave as before the migration.
- **Expected end state:** one migration renames `media_query_filter_values.filterKey` to `ruleKey`
  and `media_identity.kind` to `contentType` (SQLite `ALTER TABLE … RENAME COLUMN`, which keeps
  indexes and data). The drizzle schema and every reader follow; no translation layer maps an old name
  to a new one.
- **Deletes:** the column names `filterKey` and `media_identity.kind` from the schema and code.
  Migrations already applied keep their original text.
- **Docs:** the ledger entry moves to Healed; `GLOSSARY.md` and the EAV/identity architecture docs
  name the new columns.
- **As built:** migration 0037 renames both columns in place. The local variables, the `SourceCopy`
  field and the Plex and Jellyfin lookup tables that carried a content type under the name `kind` take
  `contentType` too.

### Track C — One mechanism per job

**C0 · One API contract** *(decision 11; first slice; before S1, A1, B3, C3, D1, F1)*
- **Model:** Opus 5.5 (the contract every client and server change builds on).
- **Why:** F12. The goal is that adding an API feature to one side only is impossible: one contract
  declares method, path, input, output and errors, and both sides are derived from it.
- **Mechanism (oRPC, contract-first):**
  - `contract/`: a top-level folder that depends only on `zod`. `oc.route({ method, path })
    .input(…).output(…)` for every In-scope route, served as REST via oRPC's OpenAPI handler, so
    URLs stay `/api/...`.
  - **Server:** `implement(contract)`. A contract procedure without a handler is a compile error,
    and so is a handler returning the wrong shape. Default-deny auth is one middleware at the
    implementer root (A1).
  - **Client:** a client typed from the contract, wrapped in one generic SWR hook. A call to a
    procedure that doesn't exist, or with the wrong input, is a compile error. No hand-written URLs.
  - **Mocks:** MSW handlers are typed against contract outputs, so mock drift is a compile error.
  - **Direction:** depcruise rules allow `src/ → contract/` and `server/ → contract/` only, with no
    `src/ → server/` and no `server/ → src/`.
- **Behaviours:**
  - A contract procedure that nothing in `src/` calls fails the build unless it's on the explicit
    allowlist of uncalled procedures, each with its reason: `system.health` (server-only) and the
    deferred `appSettings.get`/`appSettings.update`/`providers.metadata`, which have no client
    consumer yet (L2; S1 blocks them). This catches server-only features, which the type system
    can't.
  - An import from `src/` into `server/`, or from `server/` into `src/`, fails the boundary check.
  - Every ported procedure answers the same requests with the same results as the Express route it
    replaces.
- **Gate (not a TDD behaviour):** `yarn typecheck` runs a compile-fail fixture
  (`@ts-expect-error`) proving that a missing handler and an unknown client call both fail to
  compile. RED needs an assertion failure, so this is checked by typecheck rather than a cycle.
- **Deferred routes are ported too:** they become contract procedures like everything else, so S1
  can block them and nothing stays on the retired `defineRoute` mechanism.
- **Expected end state (as built):** `contract/` holds one namespace per domain (`appSettings`, `auth`,
  `automations`, `media`, `mediaQueries`, `providers`, `system`) at the unchanged `/api/...` paths, with the
  `{status:'ok', data}` / `{status:'error', error}` envelopes kept on the wire, so every existing
  integration test answers identically once re-mounted. `server/kernel/api.ts` holds the implementer
  (`api`, root default-deny middleware reading `meta.public`) and `serveApi`; each module has one
  `<module>.procedures.ts`, and `createApiRouter` assembles them with `api.router()`. The public set
  mirrors the previously unguarded routes (health, sign-in, sign-out, backdrops, rules, provider
  tasks/task-options/metadata/ratings), which A1 narrows. `src/lib/api/client.ts` (`api`,
  `createApiClient`) validates responses against the contract and surfaces the server's error;
  `useApi` is the one SWR hook. `tests/mocks/contract.ts` (`mockProcedure`) declares mocks. Provider
  CRUD/test are declared under `providers`; B3 serves them at `/api/providers` from the providers
  module. Browse is a contract procedure taking the legacy
  content-prefixed params unchanged; C3 changes the encoding.
- **Deletes:** `defineRoute`, every `*.routes.ts`/`*.handler.ts` transport pair (logic moves into
  procedures), `src/lib/api/schemas.ts` (moved into `contract/`), and the client's hand-written URLs.
- **Absorbs:** C1 (the contract client and `useApi` replace the 13 local fetchers and `json.data as T`
  casts, a failed call surfaces the server's message and status, a response that doesn't match its
  schema is an error, and `/api/filter-fields` is on the `{data}` envelope), A1's mechanism (A1 keeps its auth-coverage behaviour and
  the owner semantics in A2), B3's contract grouping (provider procedures, CRUD included, are declared
  under `providers` in the contract; B3 still moves their URL and implementation), and C3's transport
  (browse is a contract procedure; C3 still changes its input to the save encoding).

**C2 · Rule presentation lives on the registry** (after B6)
- **Model:** Opus 5.5 (registry contract every future provider builds on).
- **Why:** D2, F13, L3's client half.
- **Behaviours:**
  - A boolean rule carries its own value labels (for example *Monitored* / *Unmonitored*).
  - An enum-shaped rule carries its own options.
  - A multi-value rule names the lookup its options come from.
  - The filter bar renders a rule it has never seen, correctly, from its descriptor alone.
  - A rule's section heading comes from the descriptor, not from the client reading providers.
  - The descriptor exposes no engine concern: no predicate, field mapping, producer list or
    precedence.
  - A rule with no control (today `certification`: multi-value with no lookup) is not served, because
    the descriptor's shape makes it undescribable.
- **Expected end state (as built):** `MediaRule` gains `valueLabels?`, `options?`, `shortLabel?`,
  `lookup?` and `group?` (absent only for the universal title and year). `group` is the section heading
  text: Movies, Series, Library, Media server, Play History, Requests or TMDB (typed `RuleGroup` on the
  server, a plain string on the wire). `lookup` names the `media` procedure serving the options, checked
  at compile time. The descriptor is the contract's `MediaRuleDescriptorSchema`, an allowlist of
  presentation fields (key, label, content types, data type, instance scoping, and those five) that is a
  discriminated union on `dataType`:
  - a `boolean` may carry `valueLabels` (absent means Yes / No);
  - a `string` may carry `options` (without them it is free text, rendered as a text input);
  - a `number` must carry `options`;
  - `csv-strings` must name a string lookup;
  - `instance-ids` (renamed from `csv-ids`) must name an id lookup.

  `toDescriptor` projects a rule through the schema and returns nothing for a rule that cannot satisfy
  its variant, so `/api/rules` leaves it out. The filter bar builds its sections from `group` in
  first-appearance order. The mobile sheet renders every section, and the active tab hides rules by
  content type, so shared rules show on both tabs. The client imports `MediaRuleDescriptor` from
  `@contract/media`.
- **Deletes:** `BOOLEAN_VALUE_LABELS`, `SEGMENT_LABEL_OVERRIDES`, `ENUM_OPTIONS`, `groupsFor` (and the
  `configuredTypes` prop it needed), the key switches in `csvIdOptions`/`csvStringOptions`, the client's
  re-export of `MediaRuleDescriptor`, and `ruleRendersControl` (a rule has a control by construction).

**C3 · Browse speaks the registry** (after B2, C0)
- **Model:** Opus 5.5 (deletes a translator without changing results).
- **Why:** D3.
- **Behaviours:**
  - Browsing with a set of filter values returns exactly the items that previewing a query saved
    with the same values returns.
  - Browse requests use the same filter encoding as save.
- **Expected end state (as built):** browse is `media.browse.movie` and `media.browse.series`, at
  `GET /api/media/movie` and `GET /api/media/series`: two procedures built by one `browse(contentType,
  itemSchema)` helper so each keeps its own typed output (`ManagedMovie` or `ManagedSeries` rows) and the
  client calls each without a cast. Both take
  `BrowseQuerySchema`: `filters` (the save path's `FilterSchema` entries), `sort`, `page`, `pageSize`.
  `filters` travels as one JSON query param (`jsonQuery` in `contract/media.ts`), because oRPC's bracket
  notation delivers every query value as a string and would lose a `Filter` value's booleans, numbers
  and `{ min, max }` / `{ providerId, ids }` objects. A `filters` value that is not JSON or not `Filter`
  entries answers 400. Server side, `browseMovies`/`browseSeries` evaluate the entries directly. Client
  side, one function (`toFilters` in `src/lib/mediaQueryAdapters.ts`, formerly `toSaveValues`) builds the
  entries for both browse and save, and `mediaPageFetcher(contentType, { filters, sort })` encodes them
  (the client's sort state is a free string, so only `sort` is narrowed to the contract's enum there).
  `contract/browseRangeKeys.ts` is deleted with the witness maps that used it.
- **Deletes:** `MOVIE_PARAM_TO_KEY`, `SERIES_PARAM_TO_KEY`, `toFilterValues()`, the range satellite
  map and its coverage check, `toBrowseParams()`, and `/api/media/movies|series`.
- **Docs:** remove the browse range-param coverage sections from
  `docs/architecture/browse-range-param-enforcement.md`, since what they enforce is gone, and rename it
  `enrichment-field-completeness.md` for the `EnrichmentFields` completeness checks it still documents.

**C4 · One multi-select** (after C2; story first)
- **Model:** Sonnet 5.5 (component consolidation behind characterization tests).
- **Why:** D4.
- **Behaviours:**
  - One multi-select serves every multi-value rule, including grouped options.
  - With several instances, options are qualified by instance.
  - The multi-select is fully keyboard operable.
  - Clear-all empties the selection.
  - Existing filter-bar behaviour is unchanged (pinned as regression guards per the skill).
- **Expected end state (as built):** every control lives in `src/components/filters/<Name>/`, each with a
  story and its own tests: `MultiSelectFilter`, `TextFilter`, `NumberRangeFilter`, `MobileYearInputs`
  (and the existing `OptionFilter`). `NumberRangeFilter` keeps its `parseNumber` helper beside it.
  `MediaFilterBar/index.tsx` keeps layout, the rule-to-control mapping (`RuleControl`), active-condition
  chips and change dispatch, plus `readRangeBound` and `rangePatch`, which it needs to turn a control's
  bound into a range value.

  `MultiSelectFilter` serves every `instance-ids` and `csv-strings` rule. It is generic over string or
  numeric values and takes and emits arrays. Options may carry a `group` (the bar passes the instance name
  when a content type has several instances), `spanNote` explains a selection that crosses groups, the
  whole control is keyboard operable, and a "Clear selection" item empties the selection. The note and the
  clear item sit in a footer outside the scrolling option list, so they stay visible however long it is.
  Which instance a grouped selection qualifies to stays in `MediaFilterBar` (`qualifyingProviderId`),
  because that is change dispatch rather than presentation. Filter state still holds a multi-value
  selection as a comma-separated string, so `src/lib/multiValueFilter.ts` is the one codec between that
  string and the control's arrays, used by the bar and by `toFilters`.
- **Deletes:** `MultiSelectDropdown` and `StringMultiSelectDropdown` are deleted. The CSV parse helpers
  are consolidated into the one codec rather than deleted, because C3 changed the wire encoding but not
  the filter state's shape; removing the codec means holding arrays in `FilterValue`, `useMediaFilters`
  and its URL encoding, which is left to a follow-up.

**C5 · The server decides exposure** (after C2, B3; decisions 9, 10)
- **Model:** Opus 5.5 (one exposure mechanism across three authorities).
- **Why:** F9, L1, and Definition of done item 2.
- **Behaviours:**
  - The add-provider list shows exactly the offered types (decision 9), with labels and defaults
    from the server. The offered request manager is Seerr (`SEERR`, since D3).
  - Creating a non-offered type is rejected before any connection is attempted.
  - A rule is offered only if it has at least one live producer among offered types, so the stale
    TMDB/TVMAZE claims disappear until fixed. (A rule with no control is already left out by C2.)
  - Only the offered tasks (decision 10) are offered for enablement or automation.
- **Expected end state (as built):** `contract/scope.ts` exports the scope declaration (`Scope`,
  `scope`) with `deferred.providerTypes` (TMDB, OMDB, TVMAZE; D3 removed SEERR), `deferred.rules` (`certification`,
  `tmdbStatus`) and `deferred.tasks` (empty; a task is `{ providerType, taskId }`), plus
  `isOfferedProviderType`, `isOfferedRule` and `isOfferedTask`, which take the declaration as an argument. The kernel
  container registers it as `scope`, and procedures read it from their cradle, so a test can inject its
  own. Against it:
  - `GET /api/providers/types` serves the offered types from the server's provider-type catalogue
    (`providerCatalogue.ts`, a `Record` keyed by type in display order, holding each type's `label`,
    `apiPath`, `defaultUrl` and `filterData`). The connection probe and `ProviderFactory` read their
    API path and TVmaze URL from that catalogue.
  - Provider create and the connection test answer 400 for a deferred type. The probe's SEERR and
    TVMAZE cases are tested against `probeConnection` directly.
  - `/api/rules` leaves out every rule `deferred.rules` lists, and serves the rest only with a live
    producer: configured, active and of an offered type. Removing a rule's entry serves it again once
    it has one. A test keeps `deferred.rules` complete: exactly the rules with no control or no
    offered producer.
  - `/api/providers/tasks` leaves out deferred tasks, a provider update that enables one answers
    400, and `AutomationService.create` rejects one. A regression guard pins the 32 offered tasks.

  The client reads the projection via `useProviderTypes`/`descriptorFor`: the add-provider form
  (served types by label, starting on the first, with API path and fixed URL, and a loading or
  no-types message with Save disabled), the provider card (label, filter data, API path), the
  Providers page order and the media page's owner name. The server's `addressOf` is the one
  join of the entered address parts and API path, and `partsOf` the one read-back.
- **Deletes:** `src/lib/provider-registry.ts` (and its test) as a client-side catalogue,
  `PROVIDER_TYPES`/`API_SUFFIXES`/`PROVIDER_DEFAULT_URLS` in `AddProviderForm`,
  `API_SUFFIXES`/`PROVIDER_FILTER_DATA` in `ProviderCard`, and the suffix map in `connectionProbe.ts`.
  Their labels, defaults, API paths and filter data move to the server catalogue and its
  projection, so nothing is lost.

**C6 · One ratings mechanism** (after C5; decision 12; must merge before G1)
- **Model:** Opus 5.5 (a design decision, then the heal it implies).
- **Why:** F10. Rating filters (`imdbRating`, `communityRating`) read source fields of the normalized item, while
  `/api/providers/ratings` (`ratingsAggregation.ts`) is a separate, title-keyed, on-demand aggregation
  feeding the Ratings page and the Media page's ratings panel. The fracture ledger holds this open as
  *"Ratings — two mechanisms, one blocked"*. Blocking the second mechanism (S1) hid it but did not
  make it one mechanism, so Definition of done item 3 is not met.
- **Starts with decision 12**, taken by the owner before the first RED, because it decides what the
  slice builds. The options and their constraints are in the Decisions table. Whatever is chosen:
  - Exactly one mechanism produces a title's ratings, and every consumer that remains (rating
    filters, and the Ratings page and panel if kept) reads it.
  - Decision 7 holds: a surface left deferred stays compiled, typechecked, tested and blocked by
    `contract/scope.ts`; it is not deleted unless decision 12 retires it as a feature.
- **Defects this slice repairs**, whichever option is chosen (an option that retires the code
  repairs them by deleting it; one that keeps it fixes them). This slice is their only owner:
  - The `ratings` procedure (`server/modules/providers/providers.procedures.ts`) builds its TMDB, OMDB
    and TVmaze connections with `new` instead of through `ProviderFactory`, and passes literal URLs
    that repeat the provider catalogue's `defaultUrl`; the OMDb literal is `https://` while the
    catalogue (`providerCatalogue.ts`) says `http://`. Read cold, the fully built handler looks live
    beneath its deferral.
  - `formatRating` and `getSummaryText` in `server/modules/providers/ratingsAggregation.ts` have no
    callers.
  - `ratingsAggregation.ts` logs with `console.warn` where every other server file uses the module
    logger.
- **Decision 12 taken (owner, 2026-11-08): (a) now, (b) later.** The catalog is the one ratings
  mechanism; a normalized rating over identity-keyed per-source values is the later direction
  (`docs/intent/media-ratings-provider.md`). The `/ratings` page is deleted as a feature, an
  explicit exception to decision 7; the panel stays deferred. Rating filters read source fields of
  the normalized item (`normalizeMedia.ts`), not enrichment.
- **Behaviours:**
  - A movie's ratings list each source its Radarr record reports (IMDb, TMDB, Metacritic, Rotten
    Tomatoes, Trakt), each with its label, value, scale and vote count when reported; a series lists
    Sonarr's community rating. A source that is missing, non-numeric, or value 0 with 0 or missing
    votes is absent (unrated).
  - An unrated title is matched by no rating-range filter. So an include "rating at most 5" no longer
    targets unrated titles, and an exclude "rating at most 5" no longer protects them; previewing a
    Radarr delete over one unrated and one rated on-disk movie with include "on disk" and that
    exclude counts 2, not 1. Rated titles match as before.
  - The values the filters test equal the values the panel shows: both come from one reader,
    `contract/ratings.ts` (`ratingsOf`).
  - With the panel offered, clicking a movie or series card shows that title's ratings per source
    without a request; a title with none says "No ratings".
- **Expected end state:** `contract/ratings.ts` is the one ratings mechanism, read by
  `normalizeMedia.ts` and the Media page. The raw `ratings` key passes through browse undeclared.
  `contract/scope.ts` no longer lists `/api/providers/ratings` or `/ratings`; `mediaRatingsPanel`
  and OMDB stay deferred with reasons that name the later per-source store.
- **Deletes:** `ratingsAggregation.ts`, `keyResolver.ts`, the `ratings` procedure and contract route,
  `AggregatedRatingsSchema`, `getRatings` on TMDB/OMDb/TVmaze with the methods and types only it
  used, `NormalizedMovie.tmdbRating`, `RatingsForm`, `useRatings`, and the `/ratings` page (the
  decision-7 exception above).
- **Done when:** the ledger entry moves to Healed, `contract/scope.ts`'s ratings entries say why
  they remain (or are removed), and Post-MVP no longer lists ratings as an unresolved duplicate.

**C7 · One title lookup** (after C5; decision 13; must merge before G1)
- **Model:** Opus 5.5 (a design decision, then the heal it implies).
- **Why:** F11. The title filter finds a title in Warden's own catalog; the Search page
  (`/api/search/metadata`) searches providers' metadata for a title. The fracture ledger holds this
  open as *"Title lookup — two mechanisms, one blocked"*. Blocking Search (S1) hid it without
  deciding whether the two do one job or two.
- **Starts with decision 13**, taken by the owner before the first RED. The options and their
  constraints are in the Decisions table. Whatever is chosen:
  - Each remaining way to look up a title does a job no other does, and its name says which (so two
    things that both "search" do not remain unless they are distinct jobs, named apart).
  - Decision 7 holds for a surface left deferred.
- **Defects this slice repairs**, whichever option is chosen (an option that retires the code
  repairs them by deleting it; one that keeps it fixes them). This slice is their only owner:
  - `searchProvider` (`server/modules/media/media.search.procedures.ts`) is its own switch from
    provider type to connection class, building six connection classes with `new` inside the `media`
    module instead of through `ProviderFactory`. It is one of the reasons `providers/index.ts` exports
    connection classes to other modules "until Phase 4"; once it is gone, that comment stops naming
    the search handler.
  - Plex and Jellyfin search download every library's full contents on each submit to match a
    substring.
  - The Search page (`src/pages/search/index.page.tsx`) hard-codes status colours instead of the
    theme's status components, and renders each result as a raw `JSON.stringify` dump.
- **Behaviours:** none added. The slice deletes Search (decision 13): the page, nav entry, route,
  contract procedure and result schema, hook, server procedures and their tests, the connection
  methods, answer schemas, factories and mock route only Search used, and the providers module's
  connection-class exports only Search imported.
- **Done when (met):** the ledger entry is under Healed, `contract/scope.ts` has no search entry, and
  Post-MVP no longer lists search as an unresolved duplicate.

**C21 · Owner-settable refresh schedules** (after C13; split out of C13)
- **Model:** Opus 5.5 (a new verb on automations, and the system-job invariant it touches).
- **Why:** north-star belief 6: "Refreshing is scheduled work on the same automation
  mechanism, so the owner can see and set how fresh Warden is."
  The owner can see how fresh Warden is (the "As of" line, the System page's schedules) but cannot
  set it: the Catalog refresh and Enrichment run on the default schedules declared in code
  (`server/modules/system/systemJobs.ts`), and a system automation cannot be modified. The fracture
  ledger holds this open as *"Refresh schedules — fixed in code, not set by the owner"*. C13 declared
  the system jobs once and protected the groundwork: a stored job keeps its own schedule when Warden
  starts, and the automation service moves every schedule. No automation has a verb to change its
  schedule today, so this slice adds one.
- **Behaviours** (written into this section after the slice's diagnosis, in its own PR). The shape
  the north star asks for:
  - The owner changes the Catalog refresh's and Enrichment's schedules on the System page, and the
    new schedule takes effect without a restart.
  - A changed schedule survives a restart; a new system job still starts on its declared default.
  - An invalid schedule is refused where it is entered, with the reason, and the old schedule keeps
    running.
  - A system job still cannot be disabled or deleted.
- **Decided in the slice's diagnosis, with the owner where the north star is silent:** whether the
  schedule-edit verb is one verb for every automation (belief 8: one way of working) or for system
  jobs only, and whether a refresh schedule has any limit.
- **Done when:** the fracture-ledger entry moves to Healed, and the glossary's **System job** entry
  says the owner sets its schedule.

**C22 · A filter carries what the page needs to show it** (after C14; split out of C14)
- **Model:** Opus 5.5 (the rule descriptor contract, the server's option sources and the filter bar).
- **Why:** north-star belief 9: "Adding a service adds facts and actions, and changes nothing else.
  It needs no new kinds of condition or automation and no special cases." The owner's reading for
  the Media page: a filter carries what the page needs to show it, so a new provider's filter
  appears with no page change. Today each filter's options come from one of 13 named lookup
  procedures, two of them split by service, and the client declares a `Lookups` type twice and a
  switch per lookup; the year control's bounds come from the browse response and the filter bar
  finds title and year by key. C14 makes the server serve every offered rule whatever is connected,
  so this slice builds on a stable rule list. Split out of C14: its diagnosis found this a separate
  root from the page holding its own copy of the URL.
- **Behaviours** (design from the C14 spec's Draft 8, hardened again in this slice's own spec loop;
  the design and spec were deleted when the slice was built):
  - A multi-value rule is served with its options; with two instances, each option names its instance.
  - A saved query's summary names its tags from its own content type's instance.
  - A filter whose rule holds no values in the library still shows its control, saying there are none.
  - The year control's bounds come from the year rule; the filter bar finds no rule by key.
- **Deletes:** the 13 lookup procedures, `useMediaLookups`, `useFilterSummaryLookups`, both `Lookups`
  declarations, `bySource`, `hasChoices`, the descriptor's `lookup` field, `yearRange` in the browse
  response.
- **Done when:** the filter bar renders every rule from its descriptor alone, and
  `docs/architecture/media-page.md` says so.
- **Scope change (owner, 2026-12-08):** showing a chosen value its rule no longer lists moved to C23,
  which first fixes how a choice is stored.
- **Filter values** (built; their design and spec were deleted when built): a filter is one case per
  rule key, carrying its rule's data type, checked by the compiler where it is written and by the
  contract where it arrives; the Media URL reads and writes each data type through one two-way codec.

**C23 · A chosen tag or profile remembers its instance** (after C22; split out of C22)
- **Model:** Opus 5.5 (the stored filter value, the query engine and the Media URL).
- **Why:** north-star belief 5 ("It must never lose these") and belief 7 (an action acts only on titles
  the owner chose). A stored instance-minted choice names at most one instance, so a choice spanning
  instances is narrowed: with two Radarr instances that share tag numbers (the norm), ticking different
  tags in each silently drops the first; with three, an untick can remove the whole filter. Owner
  decision (2026-12-08): each chosen id remembers its own instance; this is the final shape.
- **Behaviours:**
  - Different tags or profiles chosen in different instances are all kept and each matches only in its
    own instance.
  - No edit drops a choice the owner did not untick, or removes a filter that still has a choice.
  - Stored queries, the Media URL and the summary read the new shape (no data migration: unreleased).
  - A chosen value its rule no longer lists still shows, marked unlisted, and can be cleared.
  - Built; its design and spec were deleted when built.
- **Done when:** a stored choice names each id's instance and nothing narrows it, and
  `docs/architecture/provider-roles-and-identity.md` says so.

### Track D — Finish the in-scope features

**D1 · Destructive tasks state their blast radius** (after C0; story first)
- **Model:** Sonnet 5.5.
- **Why:** state clarity. `ActuatorTaskDescriptor.destructive` exists but the builder ignores it.
- **Behaviours:**
  - With a destructive task selected, the builder states how many items it will affect, as in
    *"Delete movie + files · will affect 214 movies"* (singular for one; no number while counting or
    when the count fails).
  - A destructive automation can't be saved until its effect is explicitly confirmed. Changing the
    task or the queries clears the confirmation, since the count it stated no longer holds.
  - A non-destructive task never asks for confirmation and is never counted.
- **Expected end state:** the count is exact, not estimated. No existing endpoint could express a
  multi-query automation or a non-source actuator's addressing, so `POST /api/automations/preview`
  (`automations.preview` in the contract) runs `AutomationExecutor.planRun`, the planning a real run
  uses, and counts its actuator ids without running the task or recording a run. A draft with no
  included query, or a task not enabled on the instance, answers 400; an unknown provider answers
  404. The builder reads it through `useAutomationPreview`, and holds the chosen task, its parameter
  value and its confirmation together, so choosing another task starts fresh.
- **Current state:** C13 (#248) removed the count and the confirmation (north-star beliefs 6 and 7: no
  manual step in front of a run, reviewing never required). The builder marks a destructive task
  "Destructive" and saves it like any other; `automations.preview` and `useAutomationPreview` are gone.
  A saved automation's row states how many titles it would act on now and opens them in one step
  (`automations.matches`), and flags a large share for review.

**D2 · A run says what changed** *(decisions 4, 4a)*
- **Model:** Opus 5.5 (schema + identity-job behaviour + transaction).
- **Why:** PRODUCT.md's success criterion, *"no ambiguity about what ran, when, and what changed."*
  `automation_runs` stores only `itemCount` and `error`.
- **Schema:** `automation_run_items(runId → automation_runs.id ON DELETE CASCADE, mediaItemId →
  media_item.id)`. The primary key `(runId, mediaItemId)` serves "what did this run touch". A
  secondary index on `mediaItemId` serves "which runs touched this item". No title or payload column;
  titles resolve by join at read time.
- **Pruning interaction (decision 4a):** `IdentityResolutionJob.pruneStaleItems` hard-deletes
  `media_item` rows that leave their source, which is exactly what a destructive run causes. So
  `media_item` gains a `deleted` boolean (default `false`), a soft delete within Warden's own
  database. Pruning sets the flag instead of deleting. `resolveActuatorTargets` ignores deleted
  rows, so no task addresses a removed copy. The orphan-group sweep **counts** deleted rows: ignoring
  them would delete a group whose copies are all deleted, and `media_item.mediaIdentityId`'s cascade
  would then erase the history this decision keeps. `resolveGroup` reads only `media_identity`, so a
  re-listed title reuses its retained group, and an upsert of a re-listed item clears the flag. There is no deletion timestamp: when a Warden run performed the delete, its
  `automation_run_items` link carries the datetime via the run's `ranAt`.
- **Behaviours:**
  - A run records each item it targeted, and its item count equals the items recorded.
  - An item that leaves its source is kept and marked deleted. Its run history still shows its
    title, and it is no longer targeted by tasks.
  - An item that reappears in its source is no longer marked deleted.
  - A run's targeted items can be listed page by page, and an item's runs can be listed too.
  - On the Runs page a run expands to its targeted titles, with deleted ones marked as removed.
- **Expected end state (as built):** migration 0027 (new table with `runId` and `mediaItemId` both
  `ON DELETE CASCADE`, so provider deletion and the media reset drop links instead of failing;
  `media_item.deleted`; the `mediaItemId` index). `AutomationExecutor.planRun` decides the task, its
  target items and actuator ids before the task runs, so failed runs record targets too; a user run's
  `itemCount` is its recorded targets. `AutomationRunService.createRun` writes the run row and its
  links in one `db.batch` (a single SQLite transaction; libsql's interactive transactions lose a
  `:memory:` database). `ensureSourceCopies` (media module) finds each target's `media_item` and
  hands any copy the identity job has not seen to `recordSourceCopy` (providers module, which owns the
  identity graph's writes), so items newer than the last identity run are still recorded. The soft-deleting
  identity job, `listRunItems` (paged, by title) and `listItemRuns` (service-level, no consumer yet),
  the `runItems` contract procedure at `GET /api/automations/runs/{runId}/items`, and the Runs page's
  expandable `RunRow` (which owns the run table's columns via `RunRow.Head`).
- **Note:** `ActuatorTask.run(ids)` is batch-shaped and returns `void`, so the mapping records
  *targeted* items, and the run's status/error covers the batch. Per-item outcomes are post-MVP.
- **Docs:** re-read `provider-roles-and-identity.md` and the `media_item`/Identity resolution rows in
  `GLOSSARY.md`.

**D3 · Seerr is the one request-manager provider** *(decision 9a; after B5, C5)*
- **Model:** Sonnet 5.5 (type consolidation with a data migration, guarded by typecheck).
- **Why:** two type names (`OVERSEERR`, `SEERR`) for one implementation, with `SEERR` unbuildable
  through `ProviderFactory`.
- **Behaviours:**
  - A Seerr provider pointed at an Overseerr server connects, tests, and enriches request status
    and issues.
  - The same provider pointed at a Seerr server behaves identically. This is verified live in G1,
    after the NAS upgrade.
  - An existing Overseerr provider, and every saved query using its filters, reads back as Seerr
    after migration with no loss.
  - The add-provider list offers Seerr and no Overseerr type.
- **Expected end state:** `MetadataProviderType.SEERR` is the only request-manager type, built by
  `ProviderFactory`. `SEERR` is removed from `contract/scope.ts`'s deferred provider types, which C5
  declared while `OVERSEERR` was the offered request manager. The connection class is `SeerrProvider`. Rule keys become `seerrRequestStatus`
  and `seerrHasIssue`. The migration rewrites provider rows, `media_query_filter_values` keys and
  enrichment rows. The `OVERSEERR` names join `GLOSSARY.md`'s retired names.
- **Deletes:** the `seerrProvider.ts` re-export alias. The single class now carries the one name.
- **Docs:** fold the provider e2e `seerr.md`/`overseerr.md` specs' status into the implementation
  map. Phase 9 is absorbed here.
- **As built:** migration 0030 renames the three persisted spellings in place: `metadata_provider.type`,
  `media_query_filter_values.filterKey` and `enrichment_field.key` (enrichment values reference their
  field by id, so none is rewritten). The field keys, the rule keys and the enricher moved together
  because the enrichment queries refuse a field key the seed lacks. The provider test and the MSW
  handlers (`tests/mocks/handlers/seerr.ts`) serve an Overseerr server (port 5055) and a Seerr server
  (port 5056) from one set of payloads. The provider card's icon map now has a `SEERR` entry; it never had
  one for the old `SEERR` type.

**D4 · An invalid automation is skipped and says why** (after B6; story first)
- **Model:** Sonnet 5.5 (one executor guard, one run status, one Runs page state).
- **Why:** an automation can stop being runnable after it is saved: a provider instance its filters
  name is deleted or deactivated, a filter names an instance other than the automation's own, or a
  provider type a required rule needs is no longer configured. Since B6 a filter's instance lives in
  its value, so deleting an instance leaves the filter naming it and matching nothing. Today the
  automation still runs on schedule, targets nothing, and records a success with no explanation.
  `computeHealth` (`mediaQueryService.ts`) already detects every one of these cases, but nothing
  consumes its result.
- **Behaviours:**
  - An automation whose queries, or own provider, have a blocking health problem is not run. A run
    is recorded with status `skipped` and a reason that names the rule and the provider, such as
    *"Tags filter names Radarr instance 3, which is not an active provider"*.
  - Run Now on such an automation records the same skipped run instead of running.
  - The skip and its reason are logged at warn level for diagnosis.
  - An automation whose only problem is a missing optional provider (health `degraded` with no
    qualification issue) still runs, as today.
  - On the Runs page a skipped run shows a distinct *Invalid* status with its reason.
- **Expected end state:** validity is derived at run time from the queries' health and never
  stored, so it can't drift from the providers it describes: deleting an instance makes a linked
  automation invalid on its next run, and fixing the filter makes it valid again. Blocking means
  health `unavailable` or any qualification issue. `automation_runs.status` gains `skipped`, with
  the reason in the run's existing `error` column unless cycles show it needs its own. The run's
  status schema in the contract carries the third value.
- **As built:** the guard runs in `AutomationExecutor.execute` before `planRun`, so the scheduler and
  Run Now share it. It collects one reason per problem and joins them with `; `: the automation's own
  provider being inactive, each query's `getHealthForAutomation` qualification issues (`not_active`,
  `wrong_automation_provider`), and any provider status that is `required` and not configured. No
  `computeHealth` change was needed, and no rule is `required` today, so the missing-required-provider
  branch is only exercised against a stubbed health. A skipped run writes only the `automation_runs`
  row, with the reason in `error` and `itemCount` 0, no run items, and `run:completed` carries status
  `skipped`. It does **not** become the automation's last run: `AutomationLastRunSchema` stays
  `success | error`, so the Dashboard and Automations page are unchanged. (Since C13 the last run is
  read from the run record, never stored.) `AutomationRunSchema.status`
  gains `skipped`. `automation_runs.status` is an unconstrained text column, so no migration was
  needed. On the Runs page a skipped run shows an *Invalid* warning badge and its full reason.
- **Current state:** the guard above was replaced by filter readiness
  (`docs/architecture/filter-readiness.md`), which every screen and the executor read. Where it
  differs from this slice's behaviours and as-built notes, it is the current fact:
  - The check is the queries' readiness findings plus the automation's own provider being active.
    `getHealthForAutomation`, the `required` flag and the `degraded`/`unavailable` health statuses are
    gone. A filter whose rule no active provider can supply blocks the run (there is no "optional
    provider" that lets it through). A Plex, Jellyfin or Tautulli automation whose filter names an
    active source instance of the right content type runs.
  - A filter whose field holds no value for any title raises nothing: a provider's successful refresh
    is the truth. Nothing is signed off (removed in C13, #248).
  - Run Now decides on the copy as it stands, as a scheduled run does, and records any skip with its
    reason; a destructive task asks one confirmation first, which can be given at once. A scheduled
    skip is recorded once while its reason is unchanged, and every Run Now records its own outcome.
  - The Automations page shows what stops each automation with what clears it, so invalidity is no
    longer shown on the Runs page only.

### Track E — Containerised delivery

**E1 · The image is correct, with compose and run docs** (after B5)
- **Model:** Sonnet 5.5 (container plumbing).
- **Behaviours** (asserted by `scripts/container-smoke.sh`, run locally against a locally built image):
  - Started with a config volume and `SESSION_SECRET`, the container reports healthy and serves the
    login page, including on an empty volume (the app creates the database directory).
  - Restarted, it re-runs migrations harmlessly and keeps its data.
  - Stopped, it exits gracefully within 10 seconds.
  - It runs as `PUID:PGID` (default 1000:1000) and files it creates in the mapped folder belong to
    that identity; a container already started non-root skips the privilege drop.
  - `TZ` is honoured inside the image, for both `Date` and croner's next-run time. A scheduler unit
    test proves croner follows the `TZ` environment zone.
  - Layers follow change boundaries: a source edit reuses both dependency installs, and an edit
    outside the build inputs reuses every build step.
  - The image optimiser permits the configured poster hosts.
  - Compose mode runs the same checks through the unmodified `compose.yaml`, and an unset
    `SESSION_SECRET` fails loudly.
- **Expected end state:**
  - The Dockerfile has manifest-first `deps` and `prod-deps` stages (cached, locked yarn mount), a
    builder that copies only explicit build inputs (Next.js app first, then server), and a runner
    that takes pruned production `node_modules` and never runs yarn.
  - The runner starts as root through `docker/entrypoint.sh`, which drops to `PUID:PGID` with
    `su-exec` under `dumb-init`. It does not re-own the mapped folder's contents.
  - A `HEALTHCHECK` uses busybox `wget` against `/api/health`.
  - `next.config.js` is copied into the runner, because `next({ dev: false })` reads it at runtime
    for `images.remotePatterns`; without it the image optimiser refuses every poster URL.
  - `build:server` copies migrations to `dist/server/database/`, and `CMD` and `yarn start` run
    `dist/server/index.js`.
  - `compose.yaml` has one service, `./config:/app/config`, `SESSION_SECRET: ${SESSION_SECRET:?}`,
    `TZ`, `TRUST_PROXY`, `PUID`/`PGID` and port 5057.
  - The README leads with *Run with Docker*; the development quickstart follows it.
  - `nodemon` and `dev:nodemon` are removed, and `dev:debug` is `tsx watch --inspect`.
- **Deletes:** the migrations `COPY` in the Dockerfile and `nodemon` (D6). The copy was not a
  harmless duplicate: neither copy landed where the code reads, which is the build output layout
  (`dist/server/...`).
- **Local note:** where build containers cannot resolve DNS (rootless Docker on WSL), pass
  `SMOKE_BUILD_FLAGS="--network host"`.

**E3 · CI builds, smokes and publishes** *(decision 5)*
- **Model:** Sonnet 5.5 (CI wiring).
- **After E1 and A2.** A `container` job in `quality-gate.yml` builds the image once and runs
  `scripts/container-smoke.sh` (image and `--compose` modes) against it on every PR. Pushes to `main`
  and `v*` tags also run the workflow; a `publish` job (the only one with `packages: write`) needs
  `checks` and `container`, loads the exact image the smoke ran (handed over as a one-day artifact,
  never rebuilt) and pushes `ghcr.io/nokternol/warden` tagged `sha-<short sha>` (main only),
  `latest` (whenever the commit is still the head of main, so a version tag cut from main's head
  moves it too) and `{{version}}` / `{{major}}.{{minor}}` (v* tags). Publishes for one ref run in
  push order. Pull requests never publish. **Gated on A2:** no image is published before sign-in is
  owner-only.
- **Verification:** `server/__tests__/workflows/qualityGate.test.ts` parses the workflow and asserts
  triggers, gating, permissions, tag rules, image hand-over and SHA-pinned actions. The workflow
  itself only runs on GitHub.

### Track F — UI pass (impeccable)

**F1 · First-run guidance on Automations** *(decision 3; story first)*
- **Model:** Sonnet 5.5 (state derivation from existing hooks; story-first).
- **Behaviours:**
  - With setup incomplete, Automations shows the one next action for the current state: no
    providers, no source, no query, or no automation.
  - With setup complete, no guidance is shown.
  - The state derives from existing data, with no new endpoint.
- **Expected end state:** the landing route is Automations. When setup is incomplete, it leads with a three-step
  checklist (a real ordered sequence, so numbers are earned).
- **Note:** the Dashboard page is deferred by S1, not removed.

**F2 · Critique → polish the in-scope surfaces** (last UI slice)
- **Model:** Opus 5.5 (design critique judgement).
- `/impeccable critique` then `/impeccable polish` on Sign-in, Providers, Media, Automations, Runs and
  System, against the constraints above: contrast, focus, reduced motion, an explicit state for every
  async boundary, density, and glossary names. Run `playwright-cli` screenshots at 1440px and 400px.
- Any fix that changes behavior gets a test. Pure visual fixes are verified by screenshot.
- **Expected end state, as decided by the owner after the critique:** a phone is the primary device, so
  every in-scope surface is fully operable at 400px (recorded in `PRODUCT.md`), and everything is driven
  through the theme, whose token changes `DESIGN.md` records. Small additions this needed: the provider
  catalogue's `apiKeyRequired` and `defaultPort`, an optional `id` on `providers.test` so a stored key
  can be probed, and display names for system automations.

### Track G — Acceptance

**G1 · MVP acceptance and docs closure**
- **Model:** Opus 5.5 (end-to-end acceptance and docs closure).
- **Prerequisites:** the NAS runs Seerr in place of Overseerr (decision 9a). B7, C6 and C7 have
  merged, so no fracture-ledger entry this plan opened is still Open; G1 does not start otherwise.
- Against the **published image** on the NAS stack, with `playwright-cli`:
  1. Every [In-scope](#in-scope) feature row.
  2. Every offered provider type: add, test, edit, delete.
  3. Every offered task: run once against a sacrificial item.
  4. The [Destination scenario](#destination-scenario), and a second Plex account being refused.
  5. No out-of-scope route or page is reachable on the running image (the contract and S1's
     navigation list are the expected surface).
  6. Filter readiness against the real providers: a query on a filter no connected provider can
     supply shows **Broken**, and an automation using it is skipped with the reason on schedule and
     on Run Now. A destructive automation's Run Now asks once, naming the task as destructive. Its
     row states how many titles it would act on and opens them. Deleting a query an automation uses
     is refused with the reason.
  7. After an automation run changes titles, and after a provider is added, the Media page shows the
     change on its next load without waiting for the cache to expire.
- Docs: move every fracture-ledger entry this plan opened to Healed. Update `GLOSSARY.md` and the
  core model. Re-sequence the provider e2e implementation map under Post-MVP. The post-commit
  hook rebuilds the graph from the code's AST and relinks the docs; no LLM extraction pass.

## Decisions

| # | Decision | Outcome |
|---|---|---|
| 1 | Who may sign in | **Decided: owner-only.** The first Plex sign-in claims the instance, and everyone else is refused. |
| 2 | `paused` vs `disabled` | **Decided: `disabled`.** |
| 3 | Dashboard | **Decided: fold into Automations** plus first-run guidance. |
| 4 | Storage for "what changed" | **Decided: thin mapping table** `automation_run_items(runId, mediaItemId)`, composite PK plus a `mediaItemId` index. |
| 4a | History for items the source removed | **Decided: soft delete** via a `media_item.deleted` boolean. The run link holds the datetime. Maintenance is post-MVP. |
| 5 | Image registry | **Decided: GHCR** (`ghcr.io/nokternol/warden`). |
| 6 | Product and DB name | **Decided: Warden**, with default DB file `warden.db`. The NAS deployment renames its file once or pins `DB_PATH`. |
| 7 | What "hidden" means | **Decided: blocked, not removed.** Deferred code stays compiled, typechecked and tested. Every path to it (page, nav, section, API procedure, provider type, filter, task) is blocked by the one scope declaration (S1). |
| 8a–8g | Glossary names | **Decided:** Rule (definition) and Filter (a rule with a chosen value); MediaQuery, shown as Query; included/excluded queries; Source only for the owning provider; series; System automations, with task meaning a provider action; Runs. See the [Glossary](#glossary). |
| 9 | Offered provider types | **Decided: Radarr, Sonarr, Seerr, Plex, Jellyfin, Tautulli**, the stack running on the NAS where G1 verifies them. TMDB, OMDB and TVMAZE are deferred. D3 made Seerr the one request-manager type. Plex and Jellyfin both active exercises the contested-field precedence (`playCount`, `lastWatchedAt`) in G1. |
| 9a | Overseerr vs Seerr | **Decided: one provider type, Seerr** (D3). Development continues against the NAS's current Overseerr, since the APIs match. The NAS upgrades to Seerr before G1, so acceptance verifies the offered type against the real target; the Seerr spec flagged its live compatibility as unverified. D3 built the single `SEERR` type, tested against mocks of both server kinds. |
| 10 | Offered tasks | **Decided: all 32 offered**, each run once in G1 against a sacrificial item, so destructive ones are proven on throwaway media. The offered types declare 32 tasks, all wired, with parameterized ones backed by options routes. (D) marks destructive. **Radarr:** unmonitorMovie, triggerSearch, deleteMovieWithFiles (D), deleteMovieKeepFiles (D), refreshMovie, rescanMovie, renameMovies, refreshCollection, changeQualityProfile, addTag, removeTag. **Sonarr:** unmonitorSeries, triggerSearch, deleteSeriesWithFiles (D), deleteSeriesKeepFiles (D), refreshSeries, rescanSeries, renameSeries, changeQualityProfile, addTag, removeTag. **Plex:** deleteFromLibrary (D), refreshMetadata, markPlayed, markUnplayed. **Jellyfin:** deleteItem (D), refreshMetadata, markPlayed, markUnplayed, addToCollection, removeFromCollection. **Tautulli:** deleteWatchHistory (D). **Seerr:** none (enrichment only). |
| 11 | Client/server contract mechanism | **Decided: oRPC contract-first** (C0). On the wire it stays plain HTTP/JSON at the same `/api/...` URLs via oRPC's OpenAPI handler; client and server ship in one image, so there is no client/server version skew to manage. Checked on npm 2026-10-03: oRPC 1.15.4 (released 2026-10-01, schema-agnostic, Zod 4 compatible); ts-rest 3.52.1 (last release 2025-06, peer `zod ^3`, incompatible with this repo's Zod 4.3); Zodios 10.9.6 (last release 2023-08, peer `zod ^3`, axios-based, unmaintained). The alternative is tightening the current bridge by hand (add method/path to the shared schemas, write our own typed client), which builds a homegrown second version of what oRPC already is. |
| 12 | One ratings mechanism (C6) | **Decided (owner, 2026-11-08): (a) now, (b) later.** The catalog is the one ratings mechanism: `contract/ratings.ts` reads each title's Radarr/Sonarr ratings for both the rating filters and the deferred Media-page panel, and `ratingsAggregation.ts` with its route is deleted. The Ratings page is retired as a feature, an explicit exception to decision 7, because its typed-title form would be a second title lookup and the panel answers a title's ratings. Later (post-MVP): one normalized product rating to sort by, computed from identity-keyed per-source values, with the raw values and sources still displayed (`docs/intent/media-ratings-provider.md`). Rejected: (c) retiring the panel too, which would lose the per-title display the owner wants for a browse-library view. |
| 13 | One title lookup (C7) | **Decided (owner, 2026-11-15): Search is deleted.** It was a development tool for seeing what data each provider held and how it mapped to identity, never removed once that shape was known. It is not a product feature, so deleting it is not an exception to decision 7. The title filter is the one title lookup. |

## Post-MVP (parked, in order)

1. **Source-vs-enrichment precedence**, un-deferring the `appSettings` route
   (`primaryMediaServer`/`region`) as its input. This unblocks Plex `genres`/`certification` and
   Radarr `runtime`/`studio`.
2. Remaining parameterized tasks (`moveMovie`, `moveSeries`, `changeLanguageProfile`) and the
   `text`/`fields` parameter shapes.
3. Maintenance of soft-deleted `media_item` rows (retention or purge policy).
4. Any provider type not offered in the MVP. After C2 and C5, adding one
   is a server-only change.
5. Un-deferring each deferred surface. Ratings are one mechanism (C6: the catalog, read by
   `contract/ratings.ts`), so un-deferring builds on what that slice decided. A per-title view of what
   Warden holds, read from the copy and never from the services live, is a possible later feature
   (owner note, 2026-11-15).
6. A link from an automation's blocking problem to the query that needs fixing. The Automations page
   already lists each block with its reason and what clears it.
7. `docs/intent/`: automation archive, realtime run state, ratings provider, inter-provider
   dependency, editions, per-consumer watchlist.
