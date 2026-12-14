# C7 · Delete Search: spec log

## Draft 1

### Target
- `docs/north-star/purpose.md`, belief 8: one meaning per idea, one way of working per idea.
- Owner decision, 2026-11-15, on #238: "Search is deleted. It was a development tool for seeing what
  data each provider held and how it mapped to identity, never removed once that shape was known. It
  is not a product feature, so deleting it is not an exception to plan decision 7."

### Problem statement
Warden holds two ways to look up a title: the title filter over its own copy, and the Search page,
which queries each service live. Search is hidden but still built, tested and documented, so every
reader meets a second title lookup and the MVP plan cannot close (its fracture ledger entry is open).
Fixed when no code, test or current doc holds Search, and the records say it was deleted.

### Design
`docs/in_progress/mvp/c7-design.md` (D1–D3, acceptance criteria 1–6).

### Decisions
- **S-1** (D1) A test that used Search as its example of a deferred page keeps its claim with a
  remaining example. The page guard's "an un-deferred page" test lifts `/dashboard` and must still
  show another page stays deferred: it uses a declaration built in the test with a second page
  path, since `/dashboard` is the only deferred page left. The navigation test "offers a page again
  once it has no entry in the declaration" lifts `/dashboard` and expects the Dashboard entry.
- **S-2** (D1) The Search nav entry goes; the `Search` icon import goes with it if nothing else uses it.
- **S-3** (D2) Each connection loses only the search method itself, and any import, constant or
  answer schema only it used. The Seerr search answer schemas and their factory go (the factory
  has no caller).
- **S-4** (D3) Deleting tests: the commit that removes Search's integration test and test rows
  starts with `test:` and says "delete", as the commit-msg hook requires.
- **S-5** (D3) The fracture ledger entry moves to the Healed section, rewritten to say Search was
  deleted on the owner's decision and the title filter is the one title lookup.

### Key files
| File | Role |
|---|---|
| `src/pages/search/index.page.tsx` | deleted |
| `src/hooks/useMetadataSearch.ts` | deleted |
| `server/modules/media/media.search.procedures.ts` | deleted |
| `server/__tests__/integration/media.search.integration.test.ts` | deleted |
| `contract/media.ts` | modified: `search` procedure and `SearchResultSchema`/`SearchResult` removed |
| `contract/scope.ts` | modified: `/api/search/metadata` and `/search` entries removed |
| `server/modules/index.ts`, `server/modules/media/index.ts` | modified: registration and export removed |
| `src/lib/navigation.tsx` | modified: Search entry removed |
| `server/modules/providers/connections/{sonarr,radarr,tautulli,seerr}Provider.ts` | modified: search-only methods removed |
| `server/modules/providers/connections/answers/seerr.ts` | modified: search answer schemas removed |
| `tests/factories/anyProgram.ts` | modified: `seerrSearchResult` removed |
| `server/__tests__/integration/deferredProcedures.integration.test.ts` | modified: Search row removed |
| `server/__tests__/modules/providerTypeNames.test.ts` | modified: allow-list entry removed |
| `src/lib/utils/__tests__/guardPage.test.ts`, `src/lib/__tests__/navigation.test.tsx` | modified per S-1 |
| `docs/architecture/scope-declaration.md`, `docs/architecture/media-providers.md`, `docs/architecture/fracture-ledger.md`, `docs/in_progress/mvp/plan.md` | modified per D3 |

### Deliverables
- **SD1** (D1) Warden serves no Search page, nav entry or route, and its contract has no search
  procedure.
- **SD2** (D2) No connection carries a title search or lookup that nothing calls.
- **SD3** (D1) Every remaining deferred page and procedure is still refused, and un-deferring still
  works, as the existing tests prove with remaining examples.
- **SD4** (D3) The ledger, plan and architecture docs describe one title lookup and record the
  deletion.

### Expected end state
Search's page, hook, procedures, contract entry, scope entries, search-only connection methods,
Seerr search schemas and factory are gone. Tests: Search's integration test deleted; its
deferred-procedures row removed; the provider-type-names allow-list entry removed; page guard and
navigation tests rewritten per S-1. Graph and doc links refreshed by the hooks.

### Tests to keep
None new: this change adds no behaviour. Existing scope tests keep guarding SD3.

### Docs and conventions
- `docs/architecture/scope-declaration.md`: lists only remaining entries.
- `docs/architecture/media-providers.md`: no deleted method named.
- `docs/architecture/fracture-ledger.md`: entry Healed (S-5).
- `docs/in_progress/mvp/plan.md`: decision 13 decided; C7 Done when met; Out-of-scope row for the
  Search page removed; Post-MVP notes a per-title view read from the copy (owner note, 2026-11-15).
- `INVENTORY.md` is a dated snapshot that says so; left as is.

### Out of scope
- A per-title view of what Warden holds (post-MVP, owner note).
- Feature flags (#262).

### Open questions
None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | nit | "two ways to look up a title" (page guard test) | S-1 builds a synthetic two-page declaration in the guard test so "another page stays deferred" survives with `/dashboard` as the only deferred page. | Keeps the guard's claim that un-deferring one page leaves others deferred. | Acceptable as written; the lighter option is to drop the second assertion, losing that claim. No change needed. |

Nothing rises above nit. The spec is a pure deletion: every removed method, schema and factory has no remaining caller (grep over `server`, `src`, `contract`, `tests` finds `lookupSeries`, `lookupMovies`, `searchHistory`, `SeerrSearch*` and `seerrSearchResult` only at their definitions and in Search's own files), and the `Search` icon is used only by the nav entry. No new mechanism is added.

Fractures noticed: none.

## Round 1 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | "No connection carries a title search or lookup that nothing calls" (SD2, AC2) | yes | yes | Jellyfin's `getLibraries()` and `getLibraryContents()` are called only by Search. D2 and S-3 list the Sonarr, Radarr, Tautulli and Seerr methods but not these. If the build follows the spec, they survive with no production caller, along with `JellyfinLibrarySchema`/`JellyfinLibrary`, its `jellyfinLibrary` factory, its re-export from the providers module, the MSW `Library/VirtualFolders` and `ParentId` handlers, and their two unit tests. That leaves AC2 unmet, and nothing fails, so no one notices. Plex's methods of the same names are not affected: `getAllItems` calls them. | `grep -rn "getLibraries\|getLibraryContents" server`: Jellyfin's only callers are `server/modules/media/media.search.procedures.ts:58,60` and `server/__tests__/modules/providers/jellyfinProvider.test.ts:56,63,72`. `jellyfinProvider.ts:195` `getAllItems` uses `readItems` directly. `JellyfinLibrary` is used only in `jellyfinProvider.ts:175`, `providers/index.ts:18`, `tests/mocks/handlers/jellyfin.ts:3,26` and `tests/factories/anyProgram.ts:423`. | Add Jellyfin `getLibraries`/`getLibraryContents` to S-3 and Key files (marked `design`: D2's list in `c7-design.md` leaves them out). Remove the methods, the `JellyfinLibrary` schema, type, export and factory, the mock handlers only they hit, and their unit tests. Keep the "reads every item larger than one page" test (it covers `getAllItems`), so paging stays proven. Fix `media-providers.md:246`. |
| H2 | major | "Search is hidden but still built" (plan C7 "Defects this slice repairs") | yes | yes | Plan C7 names a defect that this slice alone owns: `providers/index.ts` exports the six connection classes to other modules because Search imports them directly, and "once it is gone, that comment stops naming the search handler". Neither the spec nor the design covers it. After the deletion no production code outside the providers module imports these classes; only `providerClasses.ts`, which is inside the module, and tests do. The comment would then state a reason that no longer exists, and the export list stays wider than any consumer needs. The module header calls a wider export list a design smell. | `server/modules/providers/index.ts:27-37` ("Search (#238) imports the classes directly"). `grep -rlw PlexProvider server src tests` outside `providers/`: only test files, of which `excludeProtection.test.ts:9` and `filterReadiness.proofs.test.ts:32` use the module index. `docs/in_progress/mvp/plan.md:716-721`. | Mark this `design`: D1 or D2 needs a line for the providers module's public interface. Decide whether the connection-class exports go (the two tests that use the index import from `connections/…` instead, as the other provider tests already do) or stay for a stated remaining reason. Either way, rewrite the comment so it no longer names Search, and drop `JellyfinLibrary` from it (H1). |
| H3 | minor | "no code, test or current doc holds Search" | yes | no | AC6 checks only by grepping for deleted file and method names. Several lines name Search in prose and would survive that grep: they would keep saying Search exists, is allowlisted, or is a media concern. (1) The comment in `providerTypeNames.test.ts:11` says Search keys on provider type and is listed there. S-3 removes the allowlist entry but not the comment. (2) The ledger's Healed provider-types entry, `fracture-ledger.md:753`: "Search still builds its own connections; both are allowlisted … and recorded as Open below". (3) `server/modules/media/index.ts:35`: "Absorbs the rules, backdrops, and search route-drawn modules". (4) `server-architecture.md:113,124` lists `search` as a media concern. (5) `MobileNav.test.tsx:27` asserts that no "Search" link exists, which becomes true for any app and still names the page, against AC1. | The cited lines. | Under Docs and conventions and Expected end state, list these by intent, not by grep: every comment, test assertion or doc line that describes Search as present. That covers the `providerTypeNames` comment, the "Left on purpose" sentence at ledger line 753 (say Search was later deleted in C7), the media module comment, `server-architecture.md`, and dropping the vacuous MobileNav assertion. Widen AC6's check to the words "Search page" and "search" next to `backdrops`/`rules`, not only the deleted symbols. |
| H4 | nit | "the records say it was deleted" | yes | no | The plan's F11 row (`plan.md:146`) is not in the spec's plan edits. Every other healed finding in that table carries a "**Healed by X:**" note, so F11 would read as still open. | `docs/in_progress/mvp/plan.md:136-145` (F3, F5, F7, F9, F10, F13 each carry "Healed by"). | Add "F11 gets **Healed by C7:** Search deleted (decision 13)" to the plan.md bullet. |

Outside the table:

- Out of scope: `.impeccable/critique/2026-06-02T20-13-31Z__routing-and-sidebar-consistency.md:46` and `.tdd/done-260/shape.md:9` name Search or `media.search.procedures.ts`. Both are dated working records, not current docs.
- Fractures noticed: `server/modules/providers/providerSettingsService.ts:220` `findActiveByTypes` takes provider types from callers (catalog refresh, enrichment), which the "Capabilities still keyed by provider type" Open entry covers in spirit but does not list. `tests/factories/index.ts:102,124` hand-written `createRadarrMovie`/`createSonarrSeries` beside the schema factories (CR16).

No target question: belief 8 settles the deletion, and the owner's 2026-11-15 decision settles decision 7.

## Round 1 · Proof

- **H1** holds: `grep -rn "getLibraries\|getLibraryContents" server src --include='*.ts' | grep -v __tests__` → Jellyfin's two methods are called only from `media.search.procedures.ts:48,58-60`; Plex's are also called inside `plexProvider.ts:149-150` and stay. `JellyfinLibrary` is used by the Jellyfin connection, the providers barrel, `tests/factories/anyProgram.ts:423` and `tests/mocks/handlers/jellyfin.ts` only.
- **H2** holds: outside `server/modules/providers/`, the six connection classes are imported in production only by `media.search.procedures.ts`; `TmdbProvider` by none. Tests import `PlexProvider` and `RadarrProvider` from the barrel in `excludeProtection.test.ts:9` and `filterReadiness.proofs.test.ts:32`; provider tests already import connection files by path (`catalogRefreshJob.test.ts`, `plexProvider.test.ts`), which the push hook's dependency check accepts.
- **H3**, **H4** rest on reading; applied as stated.
- **O1** nit, no change.

## Draft 2

### Responses to round 1
| Finding | Response |
|---|---|
| H1 | Applied (proof H1). Covered by design D2 ("no caller once D1 is gone"); its list was incomplete. S-3 now names Jellyfin's library methods and what only they use. |
| H2 | Applied (proof H2). The plan's C7 defect list names it, so it is in scope. S-6: the barrel stops exporting connection classes; tests import them by path, as provider tests do. |
| H3 | Applied: S-7 names prose a name grep misses. |
| H4 | Applied in Docs. |
| O1 | No change (nit; the synthetic declaration is the least that keeps the claim). |

### Decisions
- **S-1** (D1) A test that used Search as its example of a deferred page keeps its claim with a
  remaining example. The page guard's "an un-deferred page" test lifts `/dashboard` and must still
  show another page stays deferred: it uses a declaration built in the test with a second page
  path, since `/dashboard` is the only deferred page left. The navigation test "offers a page again
  once it has no entry in the declaration" lifts `/dashboard` and expects the Dashboard entry.
  An assertion that Search is hidden (such as in the mobile nav test) is removed, not left empty.
- **S-2** (D1) The Search nav entry goes; the `Search` icon import goes with it if nothing else uses it.
- **S-3** (D2) Each connection loses only the methods Search alone called, and any import, constant,
  answer schema, type, barrel export, factory, mock route and unit test only they used: Sonarr's and
  Radarr's title lookups, Tautulli's history search, Seerr's search with its answer schemas, and
  Jellyfin's library list and library contents with the Jellyfin library schema. Plex's library
  methods stay: its catalog read calls them. A mock route stays if any remaining test or code hits it.
- **S-4** (D3) Deleting tests: the commit that removes tests starts with `test:` and says "delete",
  as the commit-msg hook requires.
- **S-5** (D3) The fracture ledger entry moves to the Healed section, rewritten to say Search was
  deleted on the owner's decision and the title filter is the one title lookup.
- **S-6** (D1) The providers barrel stops exporting connection classes, and its comment no longer
  names Search: every caller outside the module asks through the role interfaces and the factory.
  Tests that need a connection class import its file by path.
- **S-7** (D3) Prose a name grep misses is fixed too: comments and doc sentences that describe
  Search as present (for example in the provider-type-names test, the media module index, the
  fracture ledger's notes, and `docs/architecture/server-architecture.md`).

### Deliverables
- **SD1** (D1) Warden serves no Search page, nav entry or route, and its contract has no search
  procedure.
- **SD2** (D2) No connection carries a method that nothing calls, and the providers module exports
  no connection class.
- **SD3** (D1) Every remaining deferred page and procedure is still refused, and un-deferring still
  works, as the existing tests prove with remaining examples.
- **SD4** (D3) The ledger, plan and architecture docs describe one title lookup and record the
  deletion.

### Docs and conventions
- `docs/architecture/scope-declaration.md`: lists only remaining entries.
- `docs/architecture/media-providers.md`, `docs/architecture/server-architecture.md`: no deleted
  method or Search procedure named.
- `docs/architecture/fracture-ledger.md`: entry Healed (S-5); other notes per S-7.
- `docs/in_progress/mvp/plan.md`: decision 13 decided; C7 Done when met; the F11 finding row marked
  healed by C7, like other healed rows; the Out-of-scope row for the Search page removed; Post-MVP
  notes a per-title view read from the copy (owner note, 2026-11-15).
- `INVENTORY.md` is a dated snapshot that says so; left as is.

## Round 2 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H5 | major | "No connection carries a title search or lookup that nothing calls" (design D2: "delete what only Search used") | yes | yes | Draft 2 widened SD2 to "No connection carries a method that nothing calls". That no longer matches the design's rule or S-3, and it is false after the change as specced: TMDB's connection keeps four public methods with no caller anywhere outside their own unit tests, none of them used by Search. The builder must either leave SD2 unmet or grow the slice into deleting TMDB code the design never covered. | Loop over every public connection method, grepping callers outside `__tests__`, the method's own file and `media.search.procedures.ts`: `tmdbProvider.ts:180` `getMovieDetailsEnriched`, `:216` `getTvDetailsEnriched`, `:247` `getMovieWatchProviders`, `:257` `getTvWatchProviders` are each named once in production (their definition) and otherwise only in `tmdbProvider.test.ts`. `grep -n -i tmdb server/modules/media/media.search.procedures.ts` returns nothing. | Put SD2 back on the design's rule: "No connection carries a method that only Search called, and the providers module exports no connection class." The uncalled TMDB methods stay out of scope (listed below). |
| H6 | minor | "Search is hidden but still built" (plan C7 defect: `providers/index.ts` exports connection classes because of Search) | yes | yes | S-6 says "tests that need a connection class import its file by path". The providers module's own documented rule allows only module-owned tests to do that: "Module-owned tests (`server/__tests__/modules/providers/`) may reach internals directly; nothing else should." Six files outside the module import connection classes from the barrel, and five of them construct them with `new`. Following S-6 makes them reach into `providers/connections/`, against that rule. Nothing flags it, because dependency-cruiser excludes `__tests__` and does not include `tests/` (`.dependency-cruiser.cjs:138,140`). So the README silently goes wrong, or the builder stops to choose. S-6's sentence "every caller outside the module asks through the role interfaces and the factory" also stays untrue for these tests. Round 1's proof named two of these files; there are six. | `server/modules/providers/README.md:37-39`. Barrel importers of connection classes: `excludeProtection.test.ts:9`, `filterReadiness.proofs.test.ts:32`, `selectedTitles.test.ts:12-13`, `dependencyRecords.test.ts:13-18`, `automationExecutor.test.ts:20-27`, `tests/helpers/library.ts:19-26` (type-only). `new RadarrProvider(`/`new PlexProvider(` at `excludeProtection.test.ts:100,229,298`, `dependencyRecords.test.ts:134,287`, `filterReadiness.proofs.test.ts:332`, `automationExecutor.test.ts:76,95`. | Make S-6 state the rule for tests outside the module. Either they import connection files by path and the README's Public interface paragraph says so (production code still sees only the barrel), or they get connections through the provider factory. Then add the README to Docs and conventions. |
| H7 | nit | "the records say it was deleted" | yes | no | The plan's Docs bullet leaves out two C7 lines in `plan.md` that will still read as undecided: C7's "Behaviours: written into this section once decision 13 is taken", and Post-MVP item 5, "search is settled inside the MVP by C7, so un-deferring builds on what those slices decided". Search will have nothing left to un-defer. | `docs/in_progress/mvp/plan.md:726`, `:1079-1081`. | Add both lines to the plan bullet: C7's Behaviours says the slice deletes and adds none, and Post-MVP item 5 drops search. |

Out of scope:
- `tmdbProvider.ts:180,216,247,257`: four TMDB connection methods have no production caller. They are unrelated to Search.

Fractures noticed:
- `tests/helpers/library.ts:131-135` casts a factory-built connection to `RadarrProvider | SonarrProvider`, and casts it again in each branch (CR7).
- `server/modules/providers/connections/jellyfinProvider.ts:185-189`: `getAllItems`'s doc comment sits above `readReportedFacts`, so `readReportedFacts` has two doc comments and `getAllItems` has none.

No target question: Draft 2's changes stay within belief 8 and the owner's 2026-11-15 decision.

## Round 2 · Proof

- **H5** holds on the reviewer's evidence: the four TMDB methods (`tmdbProvider.ts:180,216,247,257`) are not called by Search (`grep -n -i tmdb server/modules/media/media.search.procedures.ts` → none). SD2 as worded in Draft 2 overreaches the design.
- **H6** holds: `server/modules/providers/README.md:37-39` allows only module-owned tests to reach internals; six files outside the module import connection classes from the barrel. The plan's C7 defect asks only that the barrel comment "stops naming the search handler" (`plan.md:719-721`).
- **H7** rests on reading; applied.

## Draft 3

### Responses to round 2
| Finding | Response |
|---|---|
| H5 | Applied: SD2 back on the design's rule. Uncalled TMDB methods listed Out of scope. |
| H6 | Applied with the least change that meets the plan's defect: the barrel keeps exporting connection classes, and its comment says why without Search (tests outside the module build connections directly; production callers ask through role interfaces and the factory). No test moves; the README rule holds. Contradicts Draft 2 S-6. |
| H7 | Applied in Docs. |

### Decisions
- **S-6** (D1) The providers barrel's comment on connection-class exports no longer names Search: the
  classes are exported for tests outside the module that build a connection directly; production
  callers outside the module ask through the role interfaces and the factory. The exports stay.

### Deliverables
- **SD2** (D2) No connection carries a method that only Search called, and no code or comment names
  Search as a reason for what the providers module exports.

### Docs and conventions
- `docs/in_progress/mvp/plan.md`, in addition to Draft 2's list: C7's Behaviours line says the slice
  deletes and adds no behaviour; Post-MVP item 5 no longer names search.

### Out of scope
- A per-title view of what Warden holds (post-MVP, owner note).
- Feature flags (#262).
- Four TMDB connection methods with no production caller (`tmdbProvider.ts:180,216,247,257`): not
  Search's.

## Round 3 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H8 | major | "Search is hidden but still built" (design D2 amendment: "delete what only Search used") | yes | yes | Draft 3's S-6 keeps every connection-class export. The agreed design's amendment says the opposite: D2 covers "the providers module's export of connection classes, which existed for Search alone". The spec does not mark this as `design`, and the design has not been amended. The builder gets two instructions that conflict and has to pick one. The design's premise is also only half true. After the deletion, four of the exported classes still have importers outside the module (tests), so for those the export did not exist "for Search alone". The design line is therefore wrong as written, and S-6 is not the whole answer either (see H9). | `docs/in_progress/mvp/c7-design.md:162-164` (amendment). Barrel importers outside `server/modules/providers/` after Search is gone: `PlexProvider` (`excludeProtection.test.ts`, `dependencyRecords.test.ts`, `filterReadiness.proofs.test.ts`, `automationExecutor.test.ts`), `RadarrProvider` (`selectedTitles.test.ts`, `dependencyRecords.test.ts`, `excludeProtection.test.ts`, `automationExecutor.test.ts`, `tests/helpers/library.ts`), `SonarrProvider` (`automationExecutor.test.ts`, `tests/helpers/library.ts`), `TautulliProvider` (`automationExecutor.test.ts`). | Mark it `design` and get the amendment corrected. The correction applies D2's rule export by export: an export whose only importer was Search goes, and an export with a remaining importer stays, with a reason that does not mention Search. Then S-6 follows that corrected line. |
| H9 | minor | "No connection carries a method that only Search called, and no code or comment names Search as a reason for what the providers module exports" (SD2) | yes | yes | S-6's new comment says the classes are "exported for tests outside the module that build a connection directly". After the change that is false for three of the seven exports. `JellyfinProvider` and `SeerrProvider` were imported from the barrel only by Search. `TmdbProvider` is imported from it by nothing. Every module-owned test imports these classes by path. Under D2's rule the Jellyfin and Seerr exports go with Search. Left in place, they sit in a "designed contract, chosen export by export" with no consumer, under a comment that misstates why. Nothing would flag it: the repo has no unused-export check. | `server/modules/providers/index.ts:1-7,27-38`. `grep -rlw JellyfinProvider\|SeerrProvider\|TmdbProvider server src contract tests` outside `providers/` → only `media.search.procedures.ts`. Module tests import by path: `providerFactory.test.ts:4,7`, `actuatorTasks.test.ts:2`, `tmdbProvider.test.ts`. `package.json` has no knip or ts-prune. | Add to S-3/S-6: remove the `JellyfinProvider` and `SeerrProvider` barrel exports, since only Search used them. The comment should name only the exports that remain for outside tests: Plex, Radarr, Sonarr and Tautulli. Leave `TmdbProvider`'s export alone (out of scope, below), but make sure the comment does not claim a reason for it. |

Out of scope:
- `server/modules/providers/index.ts:36,38`: the `TautulliHistoryItem` and `TmdbProvider` barrel exports had no barrel importer before this change. Search never used either.
- `tmdbProvider.ts:180,216,247,257` (already listed in Draft 3).

Fractures noticed:
- `tests/factories/serverOnly.ts:7` imports `TautulliHistoryItem` from `providers/connections/tautulliProvider` by path, against `server/modules/providers/README.md:37-39` ("Module-owned tests … may reach internals directly; nothing else should").
- `server/modules/providers/index.ts:4-7`: the public contract is "everything the HTTP layer and other modules may consume", yet it carries exports that only tests consume. Nothing stops production code from building a connection with `new` outside the factory.

No target question: Draft 3's changes stay within belief 8 and the owner's 2026-11-15 decision.

## Round 3 · Proof

- **H8**, **H9** hold. Importers of each connection class from the providers barrel, outside Search (multi-line imports parsed): Plex 4 tests; Radarr 4 tests and `tests/helpers/library.ts` (type); Sonarr 1 test and `library.ts` (type); Tautulli 1 test; Jellyfin, Seerr, TMDB none.

## Draft 4

### Responses to round 3
| Finding | Response |
|---|---|
| H8 | The exports drew a major in rounds 1, 2 and 3, so the choice is settled from the design's root rule, not redrafted again: delete what only Search used, export by export (proof H8). The design amendment is corrected to say the same. |
| H9 | Applied by the same rule: Jellyfin, Seerr and TMDB exports go; the comment names only what stays. |

### Decisions
- **S-6** (D2) The providers barrel exports a connection class only while something outside the
  module imports it. After this change: Plex, Radarr, Sonarr and Tautulli stay (tests outside the
  module build them directly); Jellyfin, Seerr and TMDB go. The comment says the remaining exports
  serve tests outside the module, production callers ask through the role interfaces and the
  factory, and names no Search. No test moves; the module README's rule holds. Contradicts Draft 3
  S-6.

## Round 4 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H10 | nit | "no code, test or current doc holds Search" (design D2: "delete what only Search used") | yes | no | Draft 4's S-6 drops the `TmdbProvider` barrel export under a rule it states itself: a class is exported "only while something outside the module imports it". The design amendment keeps the narrower rule ("The rule is unchanged: delete what only Search used") and only notes in passing that "TMDB's had no importer". Round 3 listed that export as out of scope. So the spec and the design disagree about TMDB. The cost is small: removing the export breaks nothing, because `TmdbProvider`'s only importer is `providerClasses.ts`, inside the module, by path. Also, S-6's rule covers connection classes only, while the same barrel block keeps type exports that nothing outside the module imports. | `c7-design.md` amendment (last paragraph). `grep -rn TmdbProvider server --include='*.ts' \| grep import \| grep -v __tests__` → only `server/modules/providers/providerClasses.ts:11`. `server/modules/providers/index.ts:36` `TautulliHistoryItem`: its only importer is `tautulliProvider.test.ts:5`, inside the module. | Either name TMDB in the amendment as going ("TMDB's, which had no importer, goes too"), or keep the TMDB export, as Round 3 placed it out of scope. In S-6, say that the rule applies to connection classes and that the block's type exports are left as they are. |

Nothing rises above nit. Draft 4's S-6 matches the code: after Search is deleted, Plex, Radarr, Sonarr and Tautulli each still have importers outside the module (proof H8). Jellyfin and Seerr have none. No test moves, so `server/modules/providers/README.md`'s "Public interface" rule holds. The only other doc that mentions connection-class imports is `fracture-ledger.md:219`, a healed historical entry that does not depend on the export list.

Out of scope:
- `server/modules/providers/index.ts:16-25`: the barrel exports Jellyfin, Plex and Seerr answer types (`JellyfinItem`, `JellyfinMediaSource`, `JellyfinMediaStream`, `JellyfinUserData`, `PlexMedia`, `PlexMediaItem`, `PlexMediaPart`, `SeerrIssue`, `SeerrRequest`) that no file outside the module imports, before or after this change. Search imported none of them.

Fractures noticed:
- `server/modules/providers/index.ts:27-30`: the block comment says the block holds "payload types callers read", but `TautulliHistoryItem` (`:36`) has no caller outside the module.

No target question: Draft 4 stays within belief 8 and the owner's 2026-11-15 decision.

## Draft 5

### Responses to round 4
| Finding | Response |
|---|---|
| H10 | Applied: the design amendment already names TMDB ("TMDB's had no importer"); S-6 now says its rule covers connection classes only. |

### Decisions
- **S-6** (D2) The providers barrel exports a connection class only while something outside the
  module imports it; the rule covers connection classes, no other export. After this change: Plex,
  Radarr, Sonarr and Tautulli stay (tests outside the module build them directly); Jellyfin, Seerr
  and TMDB go. The comment says the remaining exports serve tests outside the module, production
  callers ask through the role interfaces and the factory, and names no Search. No test moves; the
  module README's rule holds.

## Closure check

Merged spec: Draft 1, with Decisions, Deliverables and Docs from Draft 2, SD2, Docs addition and Out
of scope from Draft 3, S-6 from Draft 5. Building it closes the problem: every production reference
to Search (`grep -rn "SearchResult\|createSearchProcedures\|useMetadataSearch\|search/metadata\|'/search'\|pages/search"`
over the repo) falls in a file the spec deletes or a line S-1/S-2/S-3/S-6/S-7 changes, and every
method only Search called (`media.search.procedures.ts:38,43,58-60,68,73`) is in S-3. Nothing
reverses the problem statement. Nothing moves away from the target: the deletion removes the one
live service read outside the copy (belief 4, "Every part of Warden answers from it") and the second
title lookup (belief 8).

- **minor** Key files and Expected end state were never redrafted, so they still list only Draft 1's
  scope. Missing: Jellyfin's `getLibraries`/`getLibraryContents` (`jellyfinProvider.ts:175-183`), the
  `JellyfinLibrary` schema, export, factory and mock route (`answers/jellyfin.ts:3-8`,
  `providers/index.ts:18`, `tests/factories/anyProgram.ts:423`, `tests/mocks/handlers/jellyfin.ts:11-26`)
  and their tests (`jellyfinProvider.test.ts:56,63,72`); the barrel exports (`providers/index.ts:27-38`,
  S-6); `server/modules/media/index.ts:31-32`; `providerTypeNames.test.ts:11`; `MobileNav.test.tsx:27`;
  `docs/architecture/server-architecture.md:113,124`. A builder working from the table leaves AC2
  unmet for Jellyfin. Fix: bring both sections in line with S-3, S-6 and S-7.
- **minor** Design AC6 ("`grep` over `docs/` finds none") cannot pass while the spec keeps dated
  records: `fracture-ledger.md:151` (a healed entry naming `media.search.*`), `plan.md:146` (F11 row,
  which Docs marks healed but keeps), `plan.md:707,717,724` (C7's defect list), `INVENTORY.md:425`
  (left as is). The builder either rewrites history or fails the check. Fix: scope the check to
  current-fact docs (`docs/architecture/` outside healed ledger entries, `GLOSSARY.md`).
- **nit** Two present-tense Search sentences are not among S-7's examples: `fracture-ledger.md:694`
  ("The Search page still reads live; it is deferred.") and `media-providers.md:95-96` ("search
  errors ... show the failure's message", Search's `error` field at `media.search.procedures.ts:81`).
  S-7 covers them by intent; naming them avoids a miss.

## Final spec

### Target
- `docs/north-star/purpose.md`, belief 8: one meaning per idea, one way of working per idea.
- Owner decision, 2026-11-15, on #238: "Search is deleted. It was a development tool for seeing what
  data each provider held and how it mapped to identity, never removed once that shape was known. It
  is not a product feature, so deleting it is not an exception to plan decision 7."

### Problem statement
Warden holds two ways to look up a title: the title filter over its own copy, and the Search page,
which queries each service live. Search is hidden but still built, tested and documented, so every
reader meets a second title lookup and the MVP plan cannot close (its fracture ledger entry is open).
Fixed when no code, test or current doc holds Search, and the records say it was deleted.

### Design
`docs/in_progress/mvp/c7-design.md` (D1–D3, its Amendment, acceptance criteria 1–6; criterion 6's
grep covers current-fact docs only: `docs/architecture/` outside healed or dated history, and
`GLOSSARY.md`. Dated records, the plan's finding rows and `INVENTORY.md` keep their history).

### Decisions
- **S-1** (D1) A test that used Search as its example of a deferred page keeps its claim with a
  remaining example. The page guard's "an un-deferred page" test lifts `/dashboard` and shows
  another page stays deferred with a declaration built in the test holding a second page path. The
  navigation test "offers a page again once it has no entry in the declaration" lifts `/dashboard`
  and expects the Dashboard entry. An assertion that Search is hidden (such as in the mobile nav
  test) is removed, not left empty.
- **S-2** (D1) The Search nav entry goes, and the `Search` icon import with it.
- **S-3** (D2) Each connection loses only the methods Search alone called, and any import, constant,
  answer schema, type, barrel export, factory, mock route and unit test only they used: Sonarr's and
  Radarr's title lookups, Tautulli's history search, Seerr's search with its answer schemas and
  factory, and Jellyfin's library list and library contents with the Jellyfin library schema, type,
  export, factory, mock route and tests. Plex's library methods stay: its catalog read calls them.
  A mock route stays if any remaining test or code hits it.
- **S-4** (D3) The commit that removes tests starts with `test:` and says "delete", as the
  commit-msg hook requires.
- **S-5** (D3) The fracture ledger entry "Title lookup — two mechanisms, one blocked" moves to
  Healed, rewritten to say Search was deleted on the owner's decision and the title filter is the
  one title lookup.
- **S-6** (D2) The providers barrel exports a connection class only while something outside the
  module imports it; the rule covers connection classes, no other export. Plex, Radarr, Sonarr and
  Tautulli stay (tests outside the module build them directly); Jellyfin, Seerr and TMDB go. The
  comment says the remaining exports serve tests outside the module, production callers ask
  through the role interfaces and the factory, and names no Search. No test moves.
- **S-7** (D3) Prose a name grep misses is fixed: comments and current-fact sentences that describe
  Search as present, including `providerTypeNames.test.ts`'s comment, `server/modules/media/index.ts`'s
  comment, `fracture-ledger.md`'s "The Search page still reads live" note, `media-providers.md`'s
  sentence on search errors, and `docs/architecture/server-architecture.md`.

### Key files
| File | Role |
|---|---|
| `src/pages/search/index.page.tsx`, `src/hooks/useMetadataSearch.ts` | deleted |
| `server/modules/media/media.search.procedures.ts` | deleted |
| `server/__tests__/integration/media.search.integration.test.ts` | deleted |
| `contract/media.ts` | modified: `search` procedure and `SearchResultSchema`/`SearchResult` removed |
| `contract/scope.ts` | modified: `/api/search/metadata` and `/search` removed |
| `server/modules/index.ts`, `server/modules/media/index.ts` | modified: registration, export and comment |
| `server/modules/providers/index.ts` | modified: S-3 type exports, S-6 class exports and comment |
| `src/lib/navigation.tsx` | modified: Search entry and icon |
| `server/modules/providers/connections/{sonarr,radarr,tautulli,seerr,jellyfin}Provider.ts` | modified: S-3 methods |
| `server/modules/providers/connections/answers/{seerr,jellyfin}.ts` | modified: S-3 schemas |
| `tests/factories/anyProgram.ts`, `tests/mocks/handlers/jellyfin.ts` | modified: S-3 factories and route |
| `server/__tests__/modules/providers/jellyfinProvider.test.ts` | modified: tests of removed methods deleted |
| `server/__tests__/integration/deferredProcedures.integration.test.ts` | modified: Search row removed |
| `server/__tests__/modules/providerTypeNames.test.ts` | modified: allow-list entry and comment |
| `src/lib/utils/__tests__/guardPage.test.ts`, `src/lib/__tests__/navigation.test.tsx`, mobile nav test | modified per S-1 |
| `docs/architecture/{scope-declaration,media-providers,server-architecture,fracture-ledger}.md`, `docs/in_progress/mvp/plan.md` | modified per Docs |

### Deliverables
- **SD1** (D1) Warden serves no Search page, nav entry or route, and its contract has no search
  procedure.
- **SD2** (D2) No connection carries a method that only Search called, and no code or comment names
  Search as a reason for what the providers module exports.
- **SD3** (D1) Every remaining deferred page and procedure is still refused, and un-deferring still
  works, as the existing tests prove with remaining examples.
- **SD4** (D3) The ledger, plan and architecture docs describe one title lookup and record the
  deletion.

### Expected end state
Everything in Key files marked deleted is gone; Search's scope entries, contract procedure, result
schema, the S-3 methods, schemas, factories and mock route, and the S-6 class exports are gone. Tests
of removed code are deleted; tests that used Search as an example are rewritten per S-1. Graph and
doc links refresh through the hooks.

### Tests to keep
None new: the change adds no behaviour. Existing scope tests keep guarding SD3.

### Docs and conventions
- `docs/architecture/scope-declaration.md`: lists only remaining entries.
- `docs/architecture/media-providers.md`, `docs/architecture/server-architecture.md`: no deleted
  method or Search procedure named (S-7).
- `docs/architecture/fracture-ledger.md`: entry Healed (S-5); present-tense notes per S-7.
- `docs/in_progress/mvp/plan.md`: decision 13 decided (Search deleted); C7's Behaviours says the
  slice deletes and adds none; C7 Done when met; the F11 row marked healed by C7; the Out-of-scope
  Search row removed; Post-MVP item 5 no longer names search; Post-MVP notes a per-title view read
  from the copy (owner note, 2026-11-15).
- `INVENTORY.md` is a dated snapshot that says so; left as is.

### Out of scope
- A per-title view of what Warden holds (post-MVP, owner note).
- Feature flags (#262).
- Four TMDB connection methods with no production caller (`tmdbProvider.ts:180,216,247,257`): not
  Search's.

### Open questions
None.

## Outcome

Converged after 4 rounds and a closure check. Its two minors and nit are folded into the Final spec.
No nits left standing.
