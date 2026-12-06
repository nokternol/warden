# C14 · Media page — spec log

Append-only log for the spec loop (`spec-loop` skill). Builder reads only the last draft. Delete this
file when C14 merges.

## Draft 1

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden offers** (content types and whether each is configured, the filters with a live
  supplier, each filter's choices) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the address bar's.

The page holds a React copy of the choice, read from the address bar once, plus a delayed copy of the
title for browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the address bar while the page is open (a link from Automations, back/forward) is
   ignored; the tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unoffered sort in the address bar gets a 400
   and the page shows "couldn't load movies".
5. The offer is not generic: each filter's choices come from one of 13 named lookup procedures, two of
   them split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a
   switch per lookup. A filter with a new choice list needs the contract, server, client hook and
   filter bar changed.

Fixed when: results and Save read one filter list; the page holds no copy of the address bar or the
offer; the sort vocabulary and filter values are the contract's; the filter bar shows any filter from
its descriptor alone.

### Decisions
1. **The address bar is the only holder of the owner's choice.** The page reads it on every render;
   every control writes it. A delayed copy is not kept: the title search box holds typed text until
   typing pauses, then writes the address bar. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader/writer of the address**, `src/lib/mediaAddress.ts` (new): turns the address into each
   content type's contract `Filter[]` and `Sort`, and back. It reads through the offer: a parameter for
   a filter not offered for that content type, a non-number range bound, or an unoffered sort is
   dropped where it enters (unoffered sort → the contract's default). Today's parameter names are kept
   so shared links keep working. The Automations page's "open in Media" link uses its writer
   (replaces `mediaHref`'s own encoding).
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab and,
   per content type, `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls
   call (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and
   the offered rules. State per content type is keyed by `ContentType` once; no movie/series pairs.
4. **Browse and Save read `filtersOf(tab)`.** Save is offered only when that list is not empty. The
   filter badge counts the same list. One answer to "is anything filtered".
5. **The contract owns the sort vocabulary**: fields, directions, the `Sort` type and the default, in
   `contract/media.ts`. Server `sortMedia`, the address reader and the sort control read it. No literal
   `title_asc` outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue` (`contract/schemas.ts`).
   An instance-minted value (tags, quality and language profiles) carries its own instance
   (`{ providerId?, ids }`). Client `FilterValue`, `RangeValue`, `MediaFilters`, `ScopedFilterValues`,
   `FilterState` and `toFilters` go.
7. **A filter's choices come with the offer.** The rules procedure (`api.media.rules`, per content type)
   returns, for each multi-value rule, its choices for that content type: `{ value, label }`, and for an
   instance-minted rule also `{ providerId, providerName }`. The server maps a rule's `lookup` to its
   source; the client never names a lookup or a service. The 13 lookup procedures, the `_everyLookupIsAProcedure`
   check, `useMediaLookups`, `useFilterSummaryLookups`, both `Lookups` declarations, `bySource` and the
   per-lookup switches go. The saved-query summary (`QueryRow`) labels its ids from the same offer for
   the query's content type.
8. **Which services supply a filter stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow from that, and fact precedence picks one value. The
   descriptor carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `LibrarySection` per
   content type, and Save. The sort picker, sort bar and grid icons move to `src/components/SortBar`;
   `useSentinel` to `src/hooks`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | modified, renamed: the one view |
| `src/lib/mediaAddress.ts` | new: address ↔ contract filters and sort |
| `src/lib/mediaQueryAdapters.ts` | modified or deleted: `toFilters`, `mediaHref` encoding go |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/LibrarySection/` | new (story first) |
| `src/components/SortBar/` | new, moved from the page (story first) |
| `src/components/MediaFilterBar/index.tsx` | modified: renders choices from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: labels from the offer |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted if empty |
| `contract/media.ts` | modified: sort vocabulary exported; descriptor gains choices; lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: returns choices per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers removed (their sources move behind the rules procedure) |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save is offered only when the results on screen are filtered; the filter badge counts the same filters.
4. A sort named in the address bar orders the results and shows in the sort control.
5. Following a link to Media while already on it shows the filters the address bar now names.
6. The page shows the tab the address bar names, also when it changes while the page is open.
7. A title search reaches the address bar once typing pauses, not on every key.
8. A sort Warden does not offer, named in the address bar, shows titles in the default order.
9. A filter the address bar names that is not offered for that content type is not applied.
10. A multi-value filter offers the choices the server sends for it; with two instances, each choice
    names its instance.
11. A saved query's summary names its tags and profiles by label.

### Expected end state
- No React copy of the address bar; no rules-loaded re-parse; no `lastSyncedQueryRef`.
- One "is filtered" answer.
- Contract owns sort vocabulary and filter values; no client re-declarations.
- One rules procedure carries filters and their choices; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Existing tests: `useMediaFilters.test.tsx` moves with the rename (calls updated, checks unchanged);
  tests of the lookup procedures and `useMediaLookups` are rewritten against the rules procedure;
  `mediaHref.test` keeps its checks through the new writer.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None yet.

### Docs and conventions
- `docs/architecture/media-page.md`: the address bar owns the choice, the server owns the offer, the
  page holds neither; where short-lived UI state lives; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the address bar holds them);
  **Offer** if it is used as a term in code.
- `docs/intent/provider-owned-fields.md` (new): a provider brings its own filters and choices when it
  is enabled; the owner's precedence idea (a default per filter, reconfigurable on a settings page,
  post-MVP), noting it would change belief 3's "fixed precedence of kinds of service".

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): later, per the intent doc.
- Precedence configuration.

### Open questions
None.

## Round 1 · Hazard review

| ID | Severity | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|
| H1 | blocker | yes | yes | Decision 2 says keeping today's parameter names keeps shared links working. They don't, because today's names depend on which rules the server currently offers. A key reused across content types (`tagIds`, `qualityProfileIds`, `genres`, `studio`) gets a `movie`/`series` prefix only when both content types' rules are being offered. With Radarr only, the link is `?tagIds=1`; add Sonarr and the reader expects `movieTagIds`. Because Decision 2 also drops any parameter the reader doesn't recognise, an old link silently opens a wider, unfiltered set. Worse, Decision 7 serves rules per content type. If the reader is given one content type's rules, nothing ever collides, so every prefixed name changes and the reader and writer disagree. | `src/hooks/useMediaFilters.ts:72-90` (prefix only `collides` within the given rules); `server/modules/media/media.rules.procedures.ts:22-35` (rules filtered by live supplier). Experiment with `computeFieldIndex`: one movie `tagIds` rule → `tagIds`; movie + series `tagIds` rules → `movieTagIds`, and `reverse.has('tagIds')` is `false`. | Base each parameter name on the rule itself, never on what is currently offered. Either the server descriptor carries its parameter name, or the name comes from the full rule list rather than the served one. State that the reader and writer use the same name source whatever is configured. Add a behaviour: a link written with one provider still opens filtered after a second provider is added. |
| H2 | major | yes | yes | Decision 7 returns each filter's choices "for that content type", but every current client call to the rules procedure passes no content type, and the input allows none. The spec doesn't say what choices the all-content-types answer carries, or whether the page now fetches rules once per content type. That second choice feeds straight into H1. There is also a silent case. A shared rule (`fileContainer`, `videoCodec`, `audioCodec`, `fileResolution`, `labels`) has one address parameter for both tabs, but would get different choices per tab. A value picked on the movie tab may not be in the series tab's choices, so the series control cannot show or clear a filter that is still applied. Today those choices are one union, so this doesn't happen. | `src/hooks/useMediaRules.ts:12`; callers `src/pages/automations/index.page.tsx:55`, `src/components/QueryRow/index.tsx:29`, `src/hooks/useMediaFilters.ts:207`, `src/pages/media/index.page.tsx:745` all call it with no content type; `contract/media.ts:227-230` (`contentType` optional); `server/modules/media/media.procedures.ts:94-108` (`valuesOf` takes the union of movie and series); `server/modules/media/ruleRegistry.ts:240-298` (shared multi-value rules) | Decide: either the content type becomes required and each caller names it, or the answer without one gives each rule its choices across the content types it covers. State the choices for a shared rule (the union across the content types it covers). State how the address reader gets every rule it needs (see H1). |
| H3 | major | yes | no | Naming: "choices" is a second name for an idea the descriptor already names `options`. Definition: the values a filter's control lets the owner pick, each with a label. The server owns them and the filter bar reads them. The descriptor already has `options: {value,label}[]` for string and number enums, and the glossary says `lookup` is where "a multi-value rule's options come from". With two words for one idea, the filter bar keeps two code paths. That breaks belief 8: "Each idea has one name and one way of working… Two ways of answering one question is a defect". | `contract/media.ts:155,179-186`; `GLOSSARY.md:66` ("`options` (an enum's values)… `lookup` (the `media` procedure a multi-value rule's options come from)") | Use `options` for every rule that offers a fixed set of values: `{ value, label }`, plus `providerId`/`providerName` for an instance-minted rule. The filter bar then reads one field for string, number and multi-value rules alike. |
| H4 | major | yes | no | Naming: "offer", "offered" and "unoffered" already have a meaning here: something the scope declaration doesn't defer (`isOfferedRule`, `isOfferedProviderType`, glossary "offered / deferred"). The spec uses "the offer" for the rules and their choices served to the page, "unoffered sort" for a sort outside the contract, and proposes a glossary entry **Offer**. That gives one word two meanings (belief 8), and a reader of "a filter not offered" can't tell the deferred-by-scope case from the not-served-for-this-content-type case. | `contract/scope.ts:78`; `GLOSSARY.md:35,118`; `media.rules.procedures.ts:31` (`isOfferedRule` used in the same function that would build "the offer") | Call it what it is: the rules served for a content type, "served" being the word the glossary already uses ("a rule that has none is not served", `GLOSSARY.md:66`). Call a sort outside the contract an "unknown sort". Drop the **Offer** glossary entry. |
| H5 | major | yes | no | Naming: `mediaAddress.ts`. Definition: turns the Media page URL's query parameters into each content type's contract filters and sort, and back. The router owns that data; this module only reads and writes it. It is called by `useMediaView` and by the Automations "open in Media" link. "Address" already means **Service address** (where a service is reached) in the glossary and in `providerInput.ts`. | `GLOSSARY.md:23-24` | Name it for the Media page URL, e.g. `src/lib/mediaUrl.ts` with a reader (URL → filters and sort per content type) and `mediaUrlFor(query)` as the writer. Use "the Media URL" in the architecture doc too. |
| H6 | major | yes | no | The spec says `useMediaFilters.test.tsx` moves with the rename with its "checks unchanged". Several of those checks assert behaviour this spec removes. One encodes problem 2: Save offered from another content type's filter. One asserts the delayed title copy, which goes. One asserts a value read back with no address write, and the mock router's `replace` never updates `query`. If they are kept, they fail. If they are adapted carelessly, a static mock lets the verb tests pass while only checking that `replace` was called. | `src/hooks/__tests__/useMediaFilters.test.tsx:309` ("is true when only a series-scoped value is set"), `:161` (debounced title lags), `:139` / `:26-37` (static `mockRouterQuery`, `replace` is `vi.fn`) | Say which checks change: is-filtered becomes per tab, the delayed-copy checks go, and the rest are re-asserted against a router mock whose `replace` updates `query`. That way a control change is proven by what the view reads back, not by the call to `replace`. |
| H7 | major | yes | no | With per-tab "is anything filtered", the spec doesn't say what Clear clears or when it shows. Today the filter summary row (Clear and Save) shows when any content type is filtered, and Clear empties every content type's filters, shared ones included. Under Decision 4, if only movie filters are set, the series tab hides Clear. Does Clear on the movie tab still wipe series filters? Shared filters (title, year, codecs) belong to both tabs. The builder would have to guess. | `src/components/MediaFilterBar/index.tsx:667,696,722`; `src/hooks/useMediaFilters.ts:303` (`clearAll` → `EMPTY_FILTER_STATE`) | Define `clearFilters`: which filters it clears (this tab's own, plus or minus shared) and the condition for showing it (the same `filtersOf(tab)` as Save and the badge). Add a behaviour for it. |
| H8 | minor | yes | no | With the address bar as the only state, Next's `router.replace` is async and `router.query` doesn't update in the same tick. Two writes from one event therefore lose one. The filter bar does exactly that for instance-scoped filters: `onRuleChange` and then `onQualifierChange`. Decision 6 makes the instance part of the value, which removes this case only if `changeFilter` takes the whole contract value in one write. The shared test router (static `query`) would never show the lost write. | `src/components/MediaFilterBar/index.tsx:395-397`; `tests/mocks/next/router.tsx:1-8`; comment at `src/hooks/useMediaFilters.ts:236-238` ("shallow-routed replaces don't reliably reflect back synchronously") | State that one control change is one address write carrying the full contract value, ids and instance together, and that no control makes two writes for one change. |
| H9 | minor | yes | no | Decision 1 keeps typed title text in the search box until typing pauses. That is a local copy of the address's title. Nothing says it follows the address when the address changes some other way: back/forward, a link, or Clear. There are two title inputs (desktop and mobile), so two drafts. Left as is, problem 3 comes back for the title: the box shows stale text while the results show the address's title. | `src/components/MediaFilterBar/index.tsx:594,800,645` | State that the box shows the address's title whenever the address changes and holds a draft only while typing, with one draft shared by both inputs. Extend behaviour 5 to cover the title box. |
| H10 | minor | yes | no | The reader needs the served rules to parse the address, so until they load, or if they fail, the page's filters are empty. Browse then fetches and shows the whole library for a filtered link, and Save is hidden. The Automations writer has the same dependency. It encodes with `rules ?? []`, so a click on a saved query before rules load opens an unfiltered `/media`. `QueryRow` counts missing rules as openable. | `src/pages/automations/index.page.tsx:67`; `src/components/QueryRow/index.tsx:32`; `src/lib/mediaQueryAdapters.ts:91-93` (`if (!rule) continue`) | Browse waits until the rules have loaded. Make the writer independent of the served rules (follows from H1), or have it refuse until they load. |
| H11 | minor | yes | no | The saved-query summary fails silently on two counts. (a) Decision 7 gives choices as `{ value, label }` without saying the value's type. Instance ids are numbers, and `namesOf` matches with `e.id === id`, so string values never match and the chip reads "2 selected" instead of names. (b) `summarizeFilters` finds a rule by key alone, so a series query's `tagIds` is labelled from the movie rule's choices. Radarr and Sonarr ids overlap, so the names can be wrong, not just missing. `filterSummary.ts` (and its `FilterSummaryLookups`, a third lookups type) isn't in Key files. | `src/lib/utils/filterSummary.ts:6-10,23-36,76` | State the value type of an instance-minted choice (the id as a number, or say who converts it). Put `filterSummary.ts` in Key files: it finds rules by key and content type, labels ids from those rules' choices, and `FilterSummaryLookups` goes. Behaviour 11 should cover a series query whose tag ids clash with movie tag ids. |
| H12 | minor | yes | no | The filter bar decides separately whether a filter is shown: it hides a multi-value rule whose choices are empty. That is a second answer to "is this filter offered" beside the server's, against belief 8. Under Decision 2 the reader keeps an address filter for a served rule with no choices, so it is applied and counted but has no control to show or clear it. | `src/components/MediaFilterBar/index.tsx:204-209,501` | The server doesn't serve a multi-value rule with no choices, and the client's `hasChoices` goes. "Served" then has one answer for the reader and the bar. |
| H13 | minor | yes | no | Decision 5 moves sort fields and directions to the contract but not their labels. The client keeps `SORT_FIELDS` with "Title / Year / Status", the kind of client presentation table C2 deleted. "Status" also sorts on a different fact per content type (has file for movies, monitored for series), which only the server knows. | `src/pages/media/index.page.tsx:139-145`; `server/modules/media/media.sort.ts:3-5`; `GLOSSARY.md:151` | Put each sort field's label in the contract vocabulary too, worded per content type if "status" differs, so the sort control reads labels and declares none. |
| H14 | nit | yes | no | "Media view" sits beside `BrowseView` (sort, page and page size of a browse) in the media procedures, two "views" that both hold sort. | `server/modules/media/media.procedures.ts:41-46` | Accept, or have the glossary entry for Media view say how it differs from a browse view. |

**Fractures noticed**
- `server/modules/media/media.procedures.ts:94-108`: `valuesOf` pools movie and series copies for every fact lookup, so movie-only `studio` choices include series studios.
- `server/modules/media/media.sort.ts:3-5`: "status" sorts on `hasFile` for movies and `monitored` for series under one name.
- `src/hooks/useMediaQueries.ts:12-13`: re-exports the contract's `Filter`/`FilterValue` under a client module; `usePaginatedMedia.ts:1` and `filterSummary.ts:1` import `Filter` from there, not the contract.
- `src/components/QueryRow/index.tsx:32`: `!rules ||` treats "not yet known" as "openable".
- `src/pages/media/index.page.tsx` (`ActiveTab` `'movies'`) vs `ContentType` `'movie'`: two names for the tab's content type.
- `contract/scope.ts:49-52`: `certification` is deferred only because it has no lookup procedure. Once choices come with the rules, that reason goes away.

**Target questions**
1. The new intent doc (`docs/intent/provider-owned-fields.md`) would record the owner's idea of a default precedence per filter, reconfigurable on a settings page. Belief 3 says now: "when services disagree, a fixed precedence of kinds of service decides, and between two of one kind the owner's choice wins, or the first connected until they choose." A precedence set per filter departs from "a fixed precedence of kinds of service". Options: (a) the owner changes belief 3 first, then the intent doc is written against the new wording; (b) the intent doc records the idea as a departure that needs the owner's decision before it can be planned; (c) drop it from this slice. My recommendation is (a) or (b): an intent doc that quietly contradicts a belief would read as approved future work.

## Round 1 · Over-engineering review

| ID | Severity | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|
| O1 | minor | Decision 9 restructures the page: it moves the sort picker, sort bar and grid icons into a new `src/components/SortBar`, moves `useSentinel` into `src/hooks`, and adds a new `LibrarySection` component. Each new component gets a Ladle story. None of the five problems in the problem statement needs this. The sort control reads the contract's vocabulary wherever it sits, and keying state by `ContentType` is a hook concern. `src/pages/media/index.page.tsx` is 887 lines, so this is a large diff on top of the real fix. | A smaller page file and reusable components. | Leave the page's structure alone. Extract a component only where the fix forces it, for example one `LibrarySection` if it removes the movie/series pairs. Record any structure that changes in `docs/architecture/media-page.md`. |
| O2 | minor | Decision 2 gives `mediaAddress.ts` a new file for reading and writing the address. Its key-files table lists `mediaQueryAdapters.ts` as "modified or deleted". `useMediaFilters.ts` already holds `buildQuery`, the parsing and `computeFieldIndex`, and `mediaQueryAdapters.ts` already holds `toFilters` and `mediaHref`. That adds a third home for address logic, and "modified or deleted" leaves the builder unable to tell what to build. Decision 2 also adds behaviour 9, which drops a filter that is not offered, and the problem statement does not carry it. The one exception is the unoffered sort in problem 4, which is carried. | One reader and writer of the address, and one "is filtered" answer. | Put the address-to-`Filter[]`/`Sort` reader and writer into `mediaQueryAdapters.ts`, which is already the adapter module, and delete the parts the contract replaces. Decide delete-or-modify in the spec. Keep the sort fallback to the default. Keep the drop of unoffered filters only if the existing "can Media show this query" check does not already do it. |
| O3 | minor | The plan adds `docs/intent/provider-owned-fields.md`. It covers rules declared by providers, a precedence default per filter and a settings page, all post-MVP, and the spec itself puts all of them out of scope. The note would also change belief 3's "fixed precedence of kinds of service". The project's own rule is that an intent doc is a queue entry that must be deleted once solved. Nothing in C14's problem statement needs this doc, and it records a possible conflict with the target. | Preserves the owner's idea for later. | Leave the doc out of C14. If the owner wants the idea kept, raise it as a separate owner decision. |
| O4 | nit | Decision 3 renames `useMediaFilters` to `useMediaView`, and the plan adds a glossary entry for "Media view", plus "Offer" if code uses it. The rename touches every import and the test file and adds no behaviour. The same stateless-view shape would work under the old name. | A name that matches the new role. | Keep the file name and change the contents. Add the glossary term only if it does not duplicate an existing entry. |

**Fractures noticed**
- `contract/media.ts:228` and `contract/media.ts:260-268`: nine string lookups are each a `lookup()` route, besides the tag, profile and genre routes at `contract/media.ts:243-258`. This is the same job as `ruleDescriptor.lookup` at `contract/media.ts:202-207`. C14 already removes it.
- `server/modules/media/ruleRegistry.ts:63` and `ruleRegistry.ts:809`: the `lookup?: MediaLookup` field and a separate Lookup section. This is a second description of a rule's choices, next to the descriptor.
- `src/components/MediaFilterBar/index.tsx:32` and `src/pages/media/index.page.tsx:435`: `Lookups` is declared twice.
- `src/hooks/useMediaLookups.ts:9` and `useMediaLookups.ts:24`: two lookup hooks over the same procedures.
- `src/hooks/useMediaFilters.ts:29` and `src/lib/mediaQueryAdapters.ts:85`: the default sort is a literal in several places. `src/pages/media/index.page.tsx:148` and `:287`, plus the stories, repeat it.

Beyond the table, the core of the plan earns its place and has no simpler route: one address-bar owner, the contract's sort and `Filter` types, and choices carried with the rules response. I found no blocker.

Target questions: none.

## Round 1 · Proof

- **H1** holds: throwaway test calling `computeFieldIndex` with one movie `tagIds` rule gives param `tagIds`; with movie and series `tagIds` rules gives `movieTagIds`, and `reverse.has('tagIds')` is false. A Radarr-only link stops filtering once Sonarr is connected.
- **H2** holds: `grep -rn 'useMediaRules(' src` → four callers (`media/index.page.tsx:745`, `automations/index.page.tsx:55`, `QueryRow/index.tsx:29`, `useMediaFilters.ts:207`), none passing a content type. `valuesOf` (`media.procedures.ts:92-101`) pools movie and series copies.
- **O1** fails on scope: issue #249's scope lists "The page's structure (sections, primitives out of the page), decided in the slice and recorded in `docs/architecture/`". Draft 1's problem statement omitted it; Draft 2 restores it from the issue.
- **Target question 1** rests on owner intent: the owner asked for provider-owned fields to be handled later. Draft 2 keeps the intent doc to provider-owned fields and records precedence as undecided, with belief 3 governing until the owner changes it.

## Draft 2

### Responses to round 1
| ID | Response | Rests on |
|---|---|---|
| H1 | A rule's URL parameter is named from the rule alone: its key when it covers every content type, else the content type's prefix plus the key (`movieTagIds`). Reader and writer use the same rule whatever is configured. Old bookmarks with an unprefixed single-type name stop filtering once; saved queries are stored as filters, not URLs, so their links are regenerated. Behaviour 12 added. | Proof H1 |
| H2 | The rules procedure keeps one call with no content type. Each served rule's options are drawn from the copies of the content types it covers, so a shared rule's options are the union. The page reads every served rule from that one call. | Proof H2 |
| H3 | `options` is the one name for a rule's pickable values, for every data type that has them. `choices` is not used. | |
| H4 | "Offer" dropped. The server's side is "the served rules". A sort outside the contract is an "unknown sort". | |
| H5 + O2 | One module, the existing `src/lib/mediaQueryAdapters.ts`, renamed `src/lib/mediaUrl.ts`: reader `readMediaUrl` and writer `mediaUrlFor`. `toFilters` and the old encoding go; `computeFieldIndex`/`parseQuery`/`buildQuery` move into it. | |
| H6 | Expected end state names the test changes. | |
| H7 | Clear clears every filter applying to the tab on screen, shared ones included; the other tab's own filters stay. It shows on the same condition as Save. Behaviour 4. | |
| H8 | Decision 6: one control change is one URL write carrying the whole contract value. | |
| H9 | Decision 1: one title draft shared by both inputs; it follows the URL whenever the URL changes, and holds a draft only while typing. Behaviour 6. | |
| H10 | Browse waits for the served rules. The Automations "open in Media" link waits for them too (no link while unknown). Behaviour 10. | |
| H11 | Instance-minted options carry `id: number`; `filterSummary.ts` in Key files, finds a rule by key and content type. Behaviour 13. | |
| H12 | The server serves no multi-value rule with empty options; `hasChoices` goes. | |
| H13 | Sort labels move to the contract with the fields. "Status" keeps one label; what it sorts on per content type is a fracture noted, not this slice. | |
| H14 | Glossary entry for Media view says how it differs from a browse view. | |
| O1 | Kept: page structure is in the issue's scope; the problem statement now carries it. | Proof O1 |
| O3 + target question | Intent doc kept to provider-owned fields; precedence recorded as undecided, belief 3 governing until the owner changes it. | Proof, owner intent |
| O4 | Rename kept: the hook returns tab and sort as well as filters, so "filters" no longer says what it is. | |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the rules with a live
  supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every
   control writes it. No delayed copy: one title draft, shared by the desktop and mobile inputs, holds
   typed text until typing pauses, then writes the URL. Whenever the URL's title changes another way
   (back/forward, a link, Clear) the draft follows it. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`; `mediaUrlFor(...)` writes them back. A rule's parameter is named from the rule
   alone: its key when the rule covers every content type, else the content type plus the key
   (`movieTagIds`, `seriesTagIds`), with `Min`/`Max` for ranges and `ProviderId` for an instance.
   Reading drops, where it enters, a parameter for a rule not served for that content type, a
   non-number range bound, and an unknown sort (→ the contract's default). The Automations "open in
   Media" link uses `mediaUrlFor`.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and shared ones); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves each rule
   with `options` for every data type that has pickable values: `{ value: string, label }` for
   string/number/csv-strings rules, `{ id: number, label, providerId, providerName }` for instance-ids
   rules. Options are drawn from the copies of the content types the rule covers. A multi-value rule
   with no options is not served. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `LibrarySection` per
   content type, and Save. The sort picker, sort bar and grid icons move to `src/components/SortBar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/LibrarySection/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/SortBar/` | new, moved from the page (story first) |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names that is not served for that content type is not applied.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Round 2 · Hazard review

(Reported in session; key findings, verbatim severities.)
| ID | Severity | Load-bearing | Finding (summary) |
|---|---|---|---|
| H1 | blocker | yes | Dropping URL filters whose rule has no live supplier gives the page its own answer beside filter readiness; a `watched` link with no Plex/Jellyfin/Tautulli shows the whole library and the readiness no-provider warning can never fire. `canOpenInMedia` is a third answer. Belief 8. Evidence: `media.rules.procedures.ts:22-33`, `filterReadiness.ts:167-185,213-219`, `media.page.test.tsx:193-210`, ledger "Filter readiness — four sources for one answer". |
| H2 | blocker | yes | "A multi-value rule with no options is not served" makes serving depend on what titles hold now, against belief 6 ("A successful answer from a service is its truth, even when empty"); a refresh with no labels makes saved queries unopenable and URL filters silently dropped. Also `selectedKeys` hides a selected id with no option (`instanceSelection.ts:14-23`). |
| H3 | major | no | `mediaUrlFor(...)` is a placeholder; replace (view) and push (Automations) need one stated signature. |
| H4 | minor | no | Option sources: instance-ids from stored instance lists, not title copies; string options per the rule's own content types (`valuesOf` pools both). |
| H5 | minor | no | `LibrarySection` collides with the filter bar's `Library` section and the library copy; name it `BrowseResults`. |
| H6 | nit | no | Prefixing every single-content-type rule stutters (`seriesSeriesStatus`). |

Fractures noticed: `providers.procedures.ts:48` `storedChoices` lists instance tags a second way; `mediaQueryService.ts:141` saves on `isOfferedRule` while the client gated on served rules; `instanceSelection.ts:14-23`.
Target questions: none.

## Round 2 · Over-engineering review

| ID | Severity | Finding (summary) | Simpler way |
|---|---|---|---|
| O1 | minor | Two option shapes (`value` vs `id`) give every reader two paths; belief 8. | One shape `{ value: string \| number, label, providerId?, providerName? }`. |
| O2 | nit | Deleting the `useMediaQueries` re-export. | Fine to keep. |
| O3 | nit | Rules procedure computes every rule's options per call. | Fine for MVP (in-memory copy). |

Nothing above minor. Target questions: none.

## Round 2 · Proof

- **H1** holds: `filterReadiness.ts:168-185` raises `no-provider` for a filter whose rule has no active offered supplier, and `filterAnswer` (`:213-219`) maps it to `mediaPage: 'warns'`; `media.page.test.tsx:193-210` pins the page notice. The client reader drops such a filter before it reaches the server (`useMediaFilters.ts:136-137`), so the notice cannot fire for a URL filter. Supply is computed twice: `media.rules.procedures.ts:24-27` and `filterReadiness.ts:168-172`, both over `suppliersOf`.
- **H2** holds: `filterReadiness.ts:148-150` documents belief 6 ("a fact no title holds raises nothing"); string options come from `valuesOf` over titles (`media.procedures.ts:92-101`), so an empty library value set is a normal refresh outcome.
- **H6**: offered rules (scope only) do not change with connected providers, so the collision-based naming from today's `computeFieldIndex` becomes stable when computed over offered rules; Draft 3 returns to it, which also keeps today's two-provider names.

## Draft 3

### Responses to round 2
| ID | Response | Rests on |
|---|---|---|
| H1 | Rules procedure serves every offered rule with `suppliedFor`, from one supply function readiness also uses. Reader keeps filters on unsupplied rules; readiness warns. Behaviour 14 replaced. `canOpenInMedia` goes. | Proof H1 |
| H2 | Empty options are a valid answer; the rule is served and its control says none. A selected value not among options shows as a removable chip. Behaviours 15–16. | Proof H2 |
| H3 | `mediaUrlFor` signature stated; one writer for replace and push. | |
| H4 | Option sources stated per data type. | |
| H5 | `BrowseResults`. | |
| H6 | Collision naming over offered rules; stable, no stutter, today's two-provider names kept. | Proof H6 |
| O1 | One option shape. | |
| O2, O3 | Kept as is. | |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the offered rules, which
  of them have a live supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every
   control writes it. No delayed copy: one title draft, shared by the desktop and mobile inputs, holds
   typed text until typing pauses, then writes the URL. Whenever the URL's title changes another way
   (back/forward, a link, Clear) the draft follows it. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`. `mediaUrlFor({ tab, filters: Partial<Record<ContentType, Filter[]>>, sort?:
   Partial<Record<ContentType, Sort>> }, rules): { pathname, query }` writes them; the view's verbs pass
   it to `router.replace`, the Automations "open in Media" link to `router.push`. A parameter is the
   rule's key, prefixed with the content type (`movieTagIds`) only when the key is used by rules of
   different content types among the offered rules; `Min`/`Max` for ranges, `ProviderId` for an
   instance. Because offered rules do not depend on which providers are connected, names are stable
   whatever is configured; names are recorded in `media-page.md` so nobody renames them. Reading drops,
   where it enters, only a parameter that names no offered rule for that content type, a malformed
   value, and an unknown sort (→ the contract's default). A filter on a rule with no live supplier is
   kept, browsed and saved; the server's filter readiness says why it selects nothing.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and shared ones); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves every
   offered rule. Each descriptor carries `suppliedFor: ContentType[]`, the content types it has a live
   supplier for, from one server function that filter readiness's no-provider finding also uses; and
   `options` for every data type with pickable values, one shape: `{ value: string | number, label,
   providerId?, providerName? }`. Sources: instance-ids options come from each active instance of the
   content type's source, from its stored lists (labels kept, unused tags included), with the id as a
   number `value`; string options are the distinct values held by titles of the rule's own content
   types. An empty options list is a valid answer (belief 6): the rule is still served and its control
   says there are none in the library. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The filter bar shows a control for a rule supplied for the tab; any
   filter in the view without a control, or with a selected value not among the options, shows as a
   removable chip, so every applied filter can be seen and cleared. `canOpenInMedia` goes: every saved
   query opens. The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices`, `canOpenInMedia` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `BrowseResults` per
   content type (one content type's browse results: grid, paging sentinel, readiness notice, As-of
   line; owns no data), and Save. The sort picker, sort bar and grid icons move to `src/components/SortBar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/BrowseResults/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/SortBar/` | new, moved from the page (story first) |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load; `canOpenInMedia` goes |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: a selected id with no option stays shown |
| `server/modules/media/filterReadiness.ts` | modified: no-provider reads the shared supply function |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names whose service is not active is applied, and the page warns which service
    it needs.
15. A filter whose rule holds no values in the library still shows its control, saying there are none.
16. A selected value that is no longer among a filter's options still shows and can be cleared.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Round 3 · Hazard review

(Summarised; severities verbatim.)
| ID | Severity | Load-bearing | Finding (summary) |
|---|---|---|---|
| H1 | minor | yes | Controlled typed inputs read from an async-updating URL lose digits; the title draft can't tell its own echo from a real change once `lastSyncedQueryRef` goes (`MobileYearInputs/index.tsx:31-35`, `TextFilter/index.tsx:17-18`). One typed-input rule needed. |
| H2 | major | yes | Dropping `lookup` and serving empty options breaks `ruleScope.test.ts:9-20`, which pins `certification` deferred for having no control; spec must separate "no option source" from "source holds no values". |
| H3 | minor | yes | A saved filter on a rule deferred after saving widens silently once `canOpenInMedia` goes (`mediaQueryAdapters.ts:58-69`, `mediaQueryService.ts:135-143` checks only on create). Keep one guard on the reader's predicate. |
| H4 | minor | yes | Number rules' options are strings (`ruleRegistry.ts:56-58`, `requestStatus` `'1'..'4'`) while the reader gives numbers; behaviour 16 would chip every selection. |
| H5 | minor | no | Collision naming renames a parameter when a new rule reuses a key; pin names with a test. |
| H6 | minor | no | Shared router mock's `query` is `{}` and `replace` does nothing (`tests/mocks/next/router.tsx:1-8`); page tests would pass vacuously. |
| H7 | nit | no | `SortBar` also holds count and density; name `ResultsToolbar`. |

Fractures noticed: `media.procedures.ts:226-229` `sources` reads provider settings while rules/readiness read the library copy's providers; `filterReadiness.ts:137` `getRule` ignores scope; `languageProfiles` lookup has no rule (`contract/media.ts:142`); two year-input patterns (`MobileYearInputs` vs `NumberRangeFilter`); option lists carry no as-of (belief 6). Target questions: none.

## Round 3 · Over-engineering review

| ID | Severity | Finding (summary) |
|---|---|---|
| O1 | minor | Chip and in-control display both cover "selected value not among options": two answers. Pick one per case. |
| O2 | minor | Shared supply function: no new module; share beside `suppliersOf`. |
| O3 | nit | Intent doc and renames (settled). |
| O4 | nit | Ledger Open-then-Healed is two edits. |

Nothing above minor. Target questions: none.

## Round 3 · Proof

- **H1** holds: `MobileYearInputs/index.tsx:31-35` sets the value from props on every keystroke; the shared router mock and the hook comment (`useMediaFilters.ts:233-239`) confirm `replace` does not reflect synchronously.
- **H2** holds: `ruleScope.test.ts:9-20` asserts deferred rules equal those with no descriptor or no offered supplier; `contract/scope.ts:51-53` defers `certification` for having no lookup.
- **H3** holds: `mediaQueryService.ts:135-143` checks `isOfferedRule` only when saving.
- **H4** holds: `ruleRegistry.ts:762-764` `requestStatus` options are `'1'`..`'4'`.

## Draft 4

### Responses to round 3
| ID | Response | Rests on |
|---|---|---|
| H1 | Decision 1: one typed-input rule with a draft that follows the URL only when it differs from its own last write. Behaviour 17. | Proof H1 |
| H2 | Decision 7: no option source → no descriptor, not offered; empty values → served, says none. | Proof H2 |
| H3 | One guard on the reader's predicate; behaviour 18. | Proof H3 |
| H4 | Number options carry numbers; behaviour 16 covers a number rule. | Proof H4 |
| H5 | Parameter names pinned by a test. | |
| H6 | Router mock updates `query`; Expected end state. | |
| H7 | `ResultsToolbar`. | |
| O1 | One mechanism per case: the control shows its own stale selections; a chip only for a filter with no control. | |
| O2 | Supply function beside `suppliersOf`, no new module. | |
| O3 | Settled in round 1. | |
| O4 | Kept: the plan's slice protocol requires Open at start, Healed at merge. | plan.md Slice protocol |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the offered rules, which
  of them have a live supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every
   control writes it. No delayed copy. One rule for typed inputs (title, number bounds, free-text
   rules): the input holds a draft while the owner types and writes the URL when typing pauses or the
   value is committed; desktop and mobile inputs for one filter share the draft. A draft follows the URL
   only when the URL differs from what that draft last wrote, so a write landing mid-typing never
   replaces newer text. Proven with a router whose `replace` resolves on a later tick. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`. `mediaUrlFor({ tab, filters: Partial<Record<ContentType, Filter[]>>, sort?:
   Partial<Record<ContentType, Sort>> }, rules): { pathname, query }` writes them; the view's verbs pass
   it to `router.replace`, the Automations "open in Media" link to `router.push`. A parameter is the
   rule's key, prefixed with the content type (`movieTagIds`) only when the key is used by rules of
   different content types among the offered rules; `Min`/`Max` for ranges, `ProviderId` for an
   instance. Because offered rules do not depend on which providers are connected, names are stable
   whatever is configured; names are recorded in `media-page.md` so nobody renames them. A test pins every offered rule's parameter name, so a rule addition that would
   rename an existing parameter fails the build. Reading drops,
   where it enters, only a parameter that names no offered rule for that content type, a malformed
   value, and an unknown sort (→ the contract's default). A filter on a rule with no live supplier is
   kept, browsed and saved; the server's filter readiness says why it selects nothing.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and shared ones); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves every
   offered rule. Each descriptor carries `suppliedFor: ContentType[]`, the content types it has a live
   supplier for, from one function beside `suppliersOf` in `ruleRegistry.ts` that filter readiness's
   no-provider finding also calls (no new module); and
   `options` for every data type with pickable values, one shape: `{ value: string | number, label,
   providerId?, providerName? }`. Sources: instance-ids options come from each active instance of the
   content type's source, from its stored lists (labels kept, unused tags included), with the id as a
   number `value`; a number rule's options carry numbers, so an option's `value` always has the type of
   the filter value; string options are the distinct values held by titles of the rule's own content
   types. A multi-value rule with no option source has no descriptor and is not offered (so `certification`
   stays deferred and the scope test holds). A source that returns no values is a valid answer
   (belief 6): the rule is served and its control says there are none in the library. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The filter bar shows a control for a rule supplied for the tab. A
   control shows a selected value that is not among its options as selected, so it can be cleared
   there. A filter in the view with no control shows as a removable chip. A saved query opens in Media
   unless a filter names no offered rule for its content type, decided by the same predicate the
   reader drops by (`canOpenInMedia` moves into `mediaUrl.ts` on that predicate). The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `BrowseResults` per
   content type (one content type's browse results: grid, paging sentinel, readiness notice, As-of
   line; owns no data), and Save. The sort picker, direction toggle, result count and density control (today's `SortBar`) and
   the grid icons move to `src/components/ResultsToolbar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/BrowseResults/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/ResultsToolbar/` | new, moved from the page (story first) |
| `tests/mocks/next/router.tsx` | modified: keeps `query`; `replace`/`push` update it |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load; openable by `mediaUrl`'s predicate |
| `src/components/filters/MobileYearInputs/`, `src/components/filters/TextFilter/` | modified: typed-input draft rule |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: a selected id with no option stays shown |
| `server/modules/media/filterReadiness.ts` | modified: no-provider reads the shared supply function |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names whose service is not active is applied, and the page warns which service
    it needs.
15. A filter whose rule holds no values in the library still shows its control, saying there are none.
16. A selected value that is no longer among a filter's options still shows and can be cleared,
    for an instance-ids rule and for a number rule.
17. Typing quickly into a filter never loses or reorders characters, even when the URL updates late.
18. A saved query naming a filter that is no longer offered has no "open in Media" link.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: the shared router mock keeps `query` and `replace`/`push` update it, for every test;
  behaviour 4's test starts from a URL holding the other tab's filter and asserts it is still read
  after Clear. `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Round 4 · Hazard review

(Summarised; severities verbatim.)
| ID | Severity | Load-bearing | Finding (summary) |
|---|---|---|---|
| H1 | major | yes | Two writes in one gesture (title blur then click; year popover's outside `mousedown` then click; pause timer then click) each rebuild the URL from `router.query` read at render; Next's `replace` lands later, so the second wipes the first. "Holds no state" rules out the fix. (`useMediaFilters.ts:233-237`, `NumberRangeFilter/index.tsx:67-77`) |
| H2 | minor | yes | "Follow the URL only when it differs from the draft's last write" leaves the box empty after Clear then Back; where the shared draft lives is unstated. |
| H3 | major | no | The shared supply function is unnamed, and a yes/no shape leaves readiness computing offered suppliers a second way. |
| H4 | minor | no | A number value of the right type but not among options: malformed or stale? Unstated. |
| H5 | nit | no | Editing a selection drops stale ids (`instanceSelection.ts:31-48`). |
| H6 | nit | no | "Not offered" misused for "no descriptor". |

Fractures noticed: `filterReadiness.ts:169` imported scope vs injected scope in `media.rules.procedures.ts:19` (open ledger entry, #262); `index.page.tsx:771-778` tab and filter writers can already overwrite each other; `ruleRegistry.ts:58` number options typed as strings. Target questions: none.

## Round 4 · Over-engineering review

| ID | Severity | Finding (summary) |
|---|---|---|
| O1 | nit | Names pinned by a test and listed in the doc: list only the rule in the doc. |
| O2 | nit | Two router fakes: give the shared one a deferred mode. |
| O3 | nit | Behaviours 15–16 per data type: use one test table. |

Nothing above nit.

## Round 4 · Proof

- **H1** holds on recorded behaviour, not a run: the hook's own comment (`useMediaFilters.ts:233-237`) records that shallow-routed replaces don't reflect back synchronously, and `NumberRangeFilter/index.tsx:67-77` commits on any outside `mousedown`, so a commit and a click's write start in one gesture. Behaviour 19's test with the later-tick router is the run that proves it.
- **H2** holds by trace: write "abc" → Clear → Back gives a URL title equal to the draft's last write, so a "differs from last write" draft does not follow.

## Step 3 · Converged?

In-scope blockers and majors: round 3 had 1, round 4 has 2, so the count did not fall and the loop is stuck by its own rule. Shrinking the scope would not help: both majors sit on the core change (the URL as the only holder), not on connected code, and neither repeats an earlier finding. Draft 5 applies them and goes to the closure check.

## Draft 5

### Responses to round 4
| ID | Response | Rests on |
|---|---|---|
| H1 | Decision 1: writes build on the newest URL asked for; one pending write held until it lands. Behaviour 19. | Proof H1 |
| H2 | Decision 1: draft in the filter bar per rule key; ignores the URL only while its own write is pending, then follows every change. Behaviour 20. | Proof H2 |
| H3 | `offeredSuppliersOf(rule, contentType, scope)`, used by both callers. | |
| H4 | Right type, not among options → kept and shown; wrong type → dropped. | |
| H5 | Editing keeps a stale value unless deselected. | |
| H6 | Wording fixed. | |
| O1 | Doc states the rule and points to the test. | |
| O2 | Shared mock gains a later-tick mode. | |
| O3 | Left to the builder's test design. | |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the offered rules, which
  of them have a live supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every control writes it. Each write is built on the newest URL the view has asked for, not on `router.query` as read at render: the view keeps the one write it has asked for and not yet seen land, and drops it once the router reports it. That pending write is a write queue, not a copy of the choice. Proven with a router whose `replace` resolves on a later tick. No delayed copy. One rule for typed inputs (title, number bounds, free-text
   rules): the input holds a draft while the owner types and writes the URL when typing pauses or the
   value is committed; desktop and mobile inputs for one filter share the draft, held in the filter bar, one per rule key. While its own write is pending the draft ignores the URL, so a write landing mid-typing never replaces newer text; once the URL shows that write the draft forgets it and follows every URL change (Clear, back/forward, a link). Proven with a router whose `replace` resolves on a later tick. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`. `mediaUrlFor({ tab, filters: Partial<Record<ContentType, Filter[]>>, sort?:
   Partial<Record<ContentType, Sort>> }, rules): { pathname, query }` writes them; the view's verbs pass
   it to `router.replace`, the Automations "open in Media" link to `router.push`. A parameter is the
   rule's key, prefixed with the content type (`movieTagIds`) only when the key is used by rules of
   different content types among the offered rules; `Min`/`Max` for ranges, `ProviderId` for an
   instance. Because offered rules do not depend on which providers are connected, names are stable
   whatever is configured; `media-page.md` states the naming rule and points to the pinning test. A test pins every offered rule's parameter name, so a rule addition that would
   rename an existing parameter fails the build. Reading drops,
   where it enters, only a parameter that names no offered rule for that content type, a value of the wrong type (a value of the right type not among the options is kept and shown as selected), and an unknown sort (→ the contract's default). A filter on a rule with no live supplier is
   kept, browsed and saved; the server's filter readiness says why it selects nothing.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and shared ones); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves every
   offered rule. Each descriptor carries `suppliedFor: ContentType[]`, the content types it has a live
   supplier for, from `offeredSuppliersOf(rule, contentType, scope)` beside `suppliersOf` in `ruleRegistry.ts`, which returns the offered supplier types; the rules procedure and filter readiness's no-provider finding both call it and apply `.some(isActive)`, readiness also using it for its labels (no new module); and
   `options` for every data type with pickable values, one shape: `{ value: string | number, label,
   providerId?, providerName? }`. Sources: instance-ids options come from each active instance of the
   content type's source, from its stored lists (labels kept, unused tags included), with the id as a
   number `value`; a number rule's options carry numbers, so an option's `value` always has the type of
   the filter value; string options are the distinct values held by titles of the rule's own content
   types. A multi-value rule with no option source has no descriptor, so it is not served; the scope declaration defers it (`certification`), and the scope test keeps the two equal. A source that returns no values is a valid answer
   (belief 6): the rule is served and its control says there are none in the library. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The filter bar shows a control for a rule supplied for the tab. A
   control shows a selected value that is not among its options as selected, so it can be cleared there; editing the selection keeps such a value unless the owner deselects it. A filter in the view with no control shows as a removable chip. A saved query opens in Media
   unless a filter names no offered rule for its content type, decided by the same predicate the
   reader drops by (`canOpenInMedia` moves into `mediaUrl.ts` on that predicate). The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `BrowseResults` per
   content type (one content type's browse results: grid, paging sentinel, readiness notice, As-of
   line; owns no data), and Save. The sort picker, direction toggle, result count and density control (today's `SortBar`) and
   the grid icons move to `src/components/ResultsToolbar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/BrowseResults/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/ResultsToolbar/` | new, moved from the page (story first) |
| `tests/mocks/next/router.tsx` | modified: keeps `query`; `replace`/`push` update it; an optional mode resolves writes on a later tick |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load; openable by `mediaUrl`'s predicate |
| `src/components/filters/MobileYearInputs/`, `src/components/filters/TextFilter/` | modified: typed-input draft rule |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: a selected id with no option stays shown |
| `server/modules/media/filterReadiness.ts` | modified: no-provider reads the shared supply function |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names whose service is not active is applied, and the page warns which service
    it needs.
15. A filter whose rule holds no values in the library still shows its control, saying there are none.
16. A selected value that is no longer among a filter's options still shows and can be cleared,
    for an instance-ids rule and for a number rule.
17. Typing quickly into a filter never loses or reorders characters, even when the URL updates late.
18. A saved query naming a filter that is no longer offered has no "open in Media" link.
19. Typing a title and then clicking another filter keeps both.
20. Clear, then Back, shows the title again in the title box.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: the shared router mock keeps `query` and `replace`/`push` update it, for every test;
  behaviour 4's test starts from a URL holding the other tab's filter and asserts it is still read
  after Clear. `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Closure check (Draft 5)

- **Q1 major:** range bounds and the title/year special cases are uncovered. The filter bar finds `title`/`year` by key (`MediaFilterBar/index.tsx:448-449, 573-600, 838-856`) and draws year bounds from `movieYearRange`/`seriesYearRange` (`:437-446`), which come from each browse response (`media.procedures.ts:154`, `usePaginatedMedia.ts:100`, `index.page.tsx:534-535`). Decision 7 gives range bounds no home; a new range rule gets none. Short of belief 9 ("no special cases") and the owner's reading.
- **Q1 minor:** readiness's fallback to all suppliers, `offered` flag and catalog exemption (`filterReadiness.ts:171-181, 173`) must stay.
- **Q2:** closed. Nit: the filter bar's `shared` scope (`MediaFilterBar/index.tsx:594, 842`) vs "no movie/series pairs".
- **Q3:** closed apart from the Q1 gap.

## Closure · Proof

- **Q1 major** holds: `MediaFilterBar/index.tsx:437-449` reads year bounds from browse-response props and finds title and year by key; `grep -c "dataType: 'range'" ruleRegistry.ts` → 19 range rules, only year has bounds. The descriptor already marks title and year by having no `group` (`contract/media.ts` `ruleDescriptorBase.group`: "absent for the universal title and year").

## Draft 6

### Responses to the closure check
| ID | Response | Rests on |
|---|---|---|
| Q1 major | Decision 7: every range descriptor carries `bounds` from the library copy; `yearRange` leaves browse; the top row is chosen by no `group`, no key lookups. Behaviour 21. | Closure proof |
| Q1 minor | Decision 7: readiness's fallback, flag and catalog exemption stay. | |
| Q2 nit | Decision 3: no `shared` scope; the bar shows a tab every rule covering it. | |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the offered rules, which
  of them have a live supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every control writes it. Each write is built on the newest URL the view has asked for, not on `router.query` as read at render: the view keeps the one write it has asked for and not yet seen land, and drops it once the router reports it. That pending write is a write queue, not a copy of the choice. Proven with a router whose `replace` resolves on a later tick. No delayed copy. One rule for typed inputs (title, number bounds, free-text
   rules): the input holds a draft while the owner types and writes the URL when typing pauses or the
   value is committed; desktop and mobile inputs for one filter share the draft, held in the filter bar, one per rule key. While its own write is pending the draft ignores the URL, so a write landing mid-typing never replaces newer text; once the URL shows that write the draft forgets it and follows every URL change (Clear, back/forward, a link). Proven with a router whose `replace` resolves on a later tick. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`. `mediaUrlFor({ tab, filters: Partial<Record<ContentType, Filter[]>>, sort?:
   Partial<Record<ContentType, Sort>> }, rules): { pathname, query }` writes them; the view's verbs pass
   it to `router.replace`, the Automations "open in Media" link to `router.push`. A parameter is the
   rule's key, prefixed with the content type (`movieTagIds`) only when the key is used by rules of
   different content types among the offered rules; `Min`/`Max` for ranges, `ProviderId` for an
   instance. Because offered rules do not depend on which providers are connected, names are stable
   whatever is configured; `media-page.md` states the naming rule and points to the pinning test. A test pins every offered rule's parameter name, so a rule addition that would
   rename an existing parameter fails the build. Reading drops,
   where it enters, only a parameter that names no offered rule for that content type, a value of the wrong type (a value of the right type not among the options is kept and shown as selected), and an unknown sort (→ the contract's default). A filter on a rule with no live supplier is
   kept, browsed and saved; the server's filter readiness says why it selects nothing.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. The filter bar shows, on a tab, every served rule whose `contentTypes` include it; there is no `shared` scope. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and shared ones); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves every
   offered rule. Each descriptor carries `suppliedFor: ContentType[]`, the content types it has a live
   supplier for, from `offeredSuppliersOf(rule, contentType, scope)` beside `suppliersOf` in `ruleRegistry.ts`, which returns the offered supplier types; the rules procedure and filter readiness's no-provider finding both call it and apply `.some(isActive)`, readiness also using it for its labels (no new module); and
   `options` for every data type with pickable values, one shape: `{ value: string | number, label,
   providerId?, providerName? }`. Sources: instance-ids options come from each active instance of the
   content type's source, from its stored lists (labels kept, unused tags included), with the id as a
   number `value`; a number rule's options carry numbers, so an option's `value` always has the type of
   the filter value; string options are the distinct values held by titles of the rule's own content
   types. A multi-value rule with no option source has no descriptor, so it is not served; the scope declaration defers it (`certification`), and the scope test keeps the two equal. A source that returns no values is a valid answer
   (belief 6): the rule is served and its control says there are none in the library. A range rule's descriptor carries `bounds: { min, max } | null`, the smallest and largest value titles of its content types hold in the library copy, so every range control gets its bounds from its own rule; `yearRange` leaves the browse response and `computeYearRange` becomes the general bounds source. A rule with no `group` (today title and year) is placed in the bar's top row by that absence, rendered by its data type; the filter bar finds no rule by key. Filter readiness keeps its fallback to all suppliers when none is offered, its `offered` flag and its catalog-rule exemption. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The filter bar shows a control for a rule supplied for the tab. A
   control shows a selected value that is not among its options as selected, so it can be cleared there; editing the selection keeps such a value unless the owner deselects it. A filter in the view with no control shows as a removable chip. A saved query opens in Media
   unless a filter names no offered rule for its content type, decided by the same predicate the
   reader drops by (`canOpenInMedia` moves into `mediaUrl.ts` on that predicate). The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `BrowseResults` per
   content type (one content type's browse results: grid, paging sentinel, readiness notice, As-of
   line; owns no data), and Save. The sort picker, direction toggle, result count and density control (today's `SortBar`) and
   the grid icons move to `src/components/ResultsToolbar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/BrowseResults/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/ResultsToolbar/` | new, moved from the page (story first) |
| `tests/mocks/next/router.tsx` | modified: keeps `query`; `replace`/`push` update it; an optional mode resolves writes on a later tick |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load; openable by `mediaUrl`'s predicate |
| `src/components/filters/MobileYearInputs/`, `src/components/filters/TextFilter/` | modified: typed-input draft rule |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: a selected id with no option stays shown |
| `server/modules/media/filterReadiness.ts` | modified: no-provider reads the shared supply function |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names whose service is not active is applied, and the page warns which service
    it needs.
15. A filter whose rule holds no values in the library still shows its control, saying there are none.
16. A selected value that is no longer among a filter's options still shows and can be cleared,
    for an instance-ids rule and for a number rule.
17. Typing quickly into a filter never loses or reorders characters, even when the URL updates late.
18. A saved query naming a filter that is no longer offered has no "open in Media" link.
19. Typing a title and then clicking another filter keeps both.
20. Clear, then Back, shows the title again in the title box.
21. Every range filter's control spans the values the library holds for its content types, year included.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: the shared router mock keeps `query` and `replace`/`push` update it, for every test;
  behaviour 4's test starts from a URL holding the other tab's filter and asserts it is still read
  after Clear. `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Round 5 · Hazard review

(Summarised; severities verbatim.)
| ID | Severity | Load-bearing | Finding (summary) |
|---|---|---|---|
| H1 | major | yes | Range `bounds` can't be built: a range rule's value exists only inside its boolean predicate (`ruleRegistry.ts:34-36, 163-166, 187-189`); `computeYearRange` reads `.year` (`media.procedures.ts:28-37`). A second per-key reader would drift from the predicate (belief 8) and be a key special case (belief 9). Fix: each such rule declares `valueOf`, its predicate built from it. |
| H2 | major | yes | With no `shared` scope, `mediaUrlFor`'s per-content-type lists can hold two values for one unprefixed parameter; which lands depends on loop order. Fix: a rule covering several content types has one value; `changeFilter` sets it in each; one parameter per rule; test it. |
| H3 | minor | no | No-group rules' mobile rendering, title's search-box look and null bounds unstated (`MediaFilterBar/index.tsx:445-446, 573-600, 838-856`). |
| H4 | minor | no | Decisions 3 and 7 state the bar's control rule two ways. |

Fractures noticed: title search box is a third free-text input; year `>= 1888` guard in the browse handler; `NumberRangeFilter` keeps its own draft refs; Automations and `QueryRow` fetch options they don't need. Target questions: none.

## Round 5 · Over-engineering review

| ID | Severity | Finding (summary) |
|---|---|---|
| O1 | minor | Bounds for all 19 range rules is new behaviour; only year needs it. Make `bounds` optional, carried by a rule that declares a source. |
| O2 | minor | The draft tied to the view's pending write is a second state machine. Let the draft ignore the URL only while its input is focused or holds an uncommitted edit; commit on pause and blur. |

## Round 5 · Proof

- **H1** holds: `ruleRegistry.ts:34-36` types `Predicate` as `(item, value) => boolean`; days and GiB are derived inside predicates (`:163-166`, `:187-189`); `media.procedures.ts:28-37` reads `.year` only.
- **H2** holds by trace: Draft 6 Decision 2's writer takes per-content-type lists while Decision 2 names one unprefixed parameter for a rule covering both; today `buildQuery` (`useMediaFilters.ts:160-171`) writes such a parameter once from the `shared` bucket.
- **O2** checked against round 4's H1/H2: a focused input ignores URL echoes mid-typing; after Clear (blur) then Back the unfocused box follows the URL. Both cases hold without reading the pending write.

## Step 3 · Converged?

Round 5 is the loop's last round and it has two in-scope majors, so the loop ends unconverged. Neither repeats an earlier finding; both have proven, contained fixes, applied in Draft 7, which goes to the closure check.

## Draft 7

### Responses to round 5
| ID | Response | Rests on |
|---|---|---|
| H1 + O1 | A range rule may declare `valueOf(item)`; its predicate is built from it and its descriptor then carries `bounds`. Year declares it (the 1888 guard moves into it); `computeYearRange` goes. Other range rules carry no bounds until they declare `valueOf`. | Proof H1 |
| H2 | One value per rule: `changeFilter` sets a rule's value in every content type it covers; `mediaUrlFor` writes one parameter per rule. Behaviour 22. | Proof H2 |
| H3 | No-group rules render with the same data-type controls on desktop and mobile; `MobileYearInputs` becomes `MobileRangeInputs`; null bounds show "Min"/"Max"; a no-group string rule keeps the search-box look. | |
| H4 | One sentence, in Decision 7. | |
| O2 | Draft ignores the URL while focused or holding an uncommitted edit; commits on pause and blur. The pending write stays for behaviour 19 only. | O2 check |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the offered rules, which
  of them have a live supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every control writes it. Each write is built on the newest URL the view has asked for, not on `router.query` as read at render: the view keeps the one write it has asked for and not yet seen land, and drops it once the router reports it. That pending write is a write queue, not a copy of the choice. Proven with a router whose `replace` resolves on a later tick. No delayed copy. One rule for typed inputs (title, number bounds, free-text
   rules): the input holds a draft while the owner types and writes the URL when typing pauses or the
   value is committed; desktop and mobile inputs for one filter share the draft, held in the filter bar, one per rule key. The draft ignores the URL while its input is focused or holds an uncommitted edit, so a write landing mid-typing never replaces newer text; otherwise it follows every URL change (Clear, back/forward, a link). It commits on pause and on blur. Proven with a router whose `replace` resolves on a later tick. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`. `mediaUrlFor({ tab, filters: Partial<Record<ContentType, Filter[]>>, sort?:
   Partial<Record<ContentType, Sort>> }, rules): { pathname, query }` writes them; the view's verbs pass
   it to `router.replace`, the Automations "open in Media" link to `router.push`. A parameter is the
   rule's key, prefixed with the content type (`movieTagIds`) only when the key is used by rules of
   different content types among the offered rules; `Min`/`Max` for ranges, `ProviderId` for an
   instance. Because offered rules do not depend on which providers are connected, names are stable
   whatever is configured; `media-page.md` states the naming rule and points to the pinning test. A test pins every offered rule's parameter name, so a rule addition that would
   rename an existing parameter fails the build. Reading drops,
   where it enters, only a parameter that names no offered rule for that content type, a value of the wrong type (a value of the right type not among the options is kept and shown as selected), and an unknown sort (→ the contract's default). A filter on a rule with no live supplier is
   kept, browsed and saved; the server's filter readiness says why it selects nothing.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. There is no `shared` scope: a rule covering several content types has one value, `changeFilter` sets it in every content type the rule covers, and `mediaUrlFor` writes one parameter per rule. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and shared ones); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves every
   offered rule. Each descriptor carries `suppliedFor: ContentType[]`, the content types it has a live
   supplier for, from `offeredSuppliersOf(rule, contentType, scope)` beside `suppliersOf` in `ruleRegistry.ts`, which returns the offered supplier types; the rules procedure and filter readiness's no-provider finding both call it and apply `.some(isActive)`, readiness also using it for its labels (no new module); and
   `options` for every data type with pickable values, one shape: `{ value: string | number, label,
   providerId?, providerName? }`. Sources: instance-ids options come from each active instance of the
   content type's source, from its stored lists (labels kept, unused tags included), with the id as a
   number `value`; a number rule's options carry numbers, so an option's `value` always has the type of
   the filter value; string options are the distinct values held by titles of the rule's own content
   types. A multi-value rule with no option source has no descriptor, so it is not served; the scope declaration defers it (`certification`), and the scope test keeps the two equal. A source that returns no values is a valid answer
   (belief 6): the rule is served and its control says there are none in the library. A range rule may declare `valueOf(item): number | undefined`; its predicate is then built from it (`inRange(valueOf(item), value)`), so filtering and bounds read one value, and its descriptor carries `bounds: { min, max } | null`, the span of `valueOf` over the copies of its content types. Year declares it (the `>= 1888` guard moves into it); other range rules carry no bounds until they declare one. `yearRange` leaves the browse response and `computeYearRange` goes. A rule with no `group` (today title and year) is placed in the bar's top row by that absence; it renders with the same data-type controls as grouped rules on desktop and mobile (a range uses `NumberRangeFilter` on desktop and `MobileRangeInputs`, renamed from `MobileYearInputs`, on mobile; null bounds show "Min"/"Max"; a no-group string rule keeps the search-box look). The filter bar finds no rule by key. Filter readiness keeps its fallback to all suppliers when none is offered, its `offered` flag and its catalog-rule exemption. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The filter bar shows a control for each served rule whose `suppliedFor` includes the tab, and a removable chip for any other filter in the view. A
   control shows a selected value that is not among its options as selected, so it can be cleared there; editing the selection keeps such a value unless the owner deselects it.  A saved query opens in Media
   unless a filter names no offered rule for its content type, decided by the same predicate the
   reader drops by (`canOpenInMedia` moves into `mediaUrl.ts` on that predicate). The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `BrowseResults` per
   content type (one content type's browse results: grid, paging sentinel, readiness notice, As-of
   line; owns no data), and Save. The sort picker, direction toggle, result count and density control (today's `SortBar`) and
   the grid icons move to `src/components/ResultsToolbar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/BrowseResults/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/ResultsToolbar/` | new, moved from the page (story first) |
| `tests/mocks/next/router.tsx` | modified: keeps `query`; `replace`/`push` update it; an optional mode resolves writes on a later tick |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load; openable by `mediaUrl`'s predicate |
| `src/components/filters/MobileYearInputs/`, `src/components/filters/TextFilter/` | modified: typed-input draft rule |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: a selected id with no option stays shown |
| `server/modules/media/filterReadiness.ts` | modified: no-provider reads the shared supply function |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names whose service is not active is applied, and the page warns which service
    it needs.
15. A filter whose rule holds no values in the library still shows its control, saying there are none.
16. A selected value that is no longer among a filter's options still shows and can be cleared,
    for an instance-ids rule and for a number rule.
17. Typing quickly into a filter never loses or reorders characters, even when the URL updates late.
18. A saved query naming a filter that is no longer offered has no "open in Media" link.
19. Typing a title and then clicking another filter keeps both.
20. Clear, then Back, shows the title again in the title box.
21. The year control spans the years the library holds for the tab's content type.
22. Changing a filter that covers both tabs changes it on both, and the URL holds the new value.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: the shared router mock keeps `query` and `replace`/`push` update it, for every test;
  behaviour 4's test starts from a URL holding the other tab's filter and asserts it is still read
  after Clear. `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Closure check (Draft 7)

- **Q1:** closed. Minor: Key files miss `MobileYearInputs` → `MobileRangeInputs`, `NumberRangeFilter`, `yearRange`/`computeYearRange` leaving browse (`media.procedures.ts:28,154,163`), and the year-range props (`index.page.tsx:422,534-535`, `MediaFilterBar/index.tsx:27,59-60`).
- **Q2 major:** behaviour 21 says per tab; Decision 7 gives one span over the rule's content types (year covers both, `ruleRegistry.ts:134-137`; today's span is merged, `MediaFilterBar/index.tsx:437-446`). Nit: Decision 4 still says "shared ones".
- **Q3:** closed; moves toward beliefs 4, 6, 8, 9 and §7.

## Draft 8

### Responses to the closure check
| ID | Response | Rests on |
|---|---|---|
| Q2 major | Behaviour 21 reworded to one span across the rule's content types, matching Decision 7 and today's merged span. A wording contradiction with no design choice left, so no further review round. | `MediaFilterBar/index.tsx:437-446` |
| Q2 nit | Decision 4 wording. | |
| Q1 minor | Key files rows added. | |

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working, in what the
  owner sees, how services are reached and how Warden is built. Two ways of answering one question is
  a defect, however well each works."
- Belief 9: "Adding a service adds facts and actions, and changes nothing else. It needs no new kinds of
  condition or automation and no special cases." Owner's reading for this page (2026-12-06): the system
  reads the configured providers and reacts; a filter carries what the page needs to show it, so a new
  filter appears with no page change.
- `docs/in_progress/mvp/system-design.md` §7: "Save saves the filters behind the results on screen."
  "One source of truth for each piece of state: filters and sort in the address bar, library data from
  the server, nothing duplicated between them." §8: component boundaries on the Media page are chosen
  in the slice and recorded in `docs/architecture/`.

### Problem statement
The Media page sits between two owners and keeps its own copy instead of reading them.
- **What Warden serves** (content types and whether each is configured, the offered rules, which
  of them have a live supplier, each rule's options) is the server's.
- **What the owner chose** (tab, filters, sort per content type) is the URL's.

The page holds a React copy of the choice, read from the URL once, plus a delayed copy of the title for
browsing. So:
1. Save saves the live copy while results show the delayed one: a title typed just before Save is saved
   though the results on screen don't reflect it.
2. "Is anything filtered" has two answers: Save is offered when any content type is filtered; the badge
   counts only this tab. Save appears on the series tab when only movie filters are set.
3. A change to the URL while the page is open (a link from Automations, back/forward) is ignored; the
   tab is held the same way.
4. The client re-declares the contract's vocabulary: the sort list in five places, the default sort in
   four, its own filter value types plus a conversion. An unknown sort in the URL gets a 400 and the
   page shows "couldn't load movies".
5. Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
   split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
   lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
6. The page's structure (issue #249 scope): the page file holds its own primitives (sort picker, grid
   icons, scroll sentinel) and two copied per-content-type sections.

Fixed when: results and Save read one filter list; the page holds no copy of the URL or of what is
served; the sort vocabulary and filter values are the contract's; the filter bar shows any rule from
its descriptor alone; the page file composes sections and holds no primitives.

### Decisions
1. **The URL is the only holder of the owner's choice.** The page reads it on every render; every control writes it. Each write is built on the newest URL the view has asked for, not on `router.query` as read at render: the view keeps the one write it has asked for and not yet seen land, and drops it once the router reports it. That pending write is a write queue, not a copy of the choice. Proven with a router whose `replace` resolves on a later tick. No delayed copy. One rule for typed inputs (title, number bounds, free-text
   rules): the input holds a draft while the owner types and writes the URL when typing pauses or the
   value is committed; desktop and mobile inputs for one filter share the draft, held in the filter bar, one per rule key. The draft ignores the URL while its input is focused or holds an uncommitted edit, so a write landing mid-typing never replaces newer text; otherwise it follows every URL change (Clear, back/forward, a link). It commits on pause and on blur. Proven with a router whose `replace` resolves on a later tick. Short-lived UI state (dialog open, selected card,
   density) stays in the component that shows it.
2. **One reader and writer of the Media URL**, `src/lib/mediaUrl.ts` (renamed from
   `src/lib/mediaQueryAdapters.ts`; `computeFieldIndex`, `parseQuery`, `buildQuery` move in from the
   hook; `toFilters` goes). `readMediaUrl(query, rules)` gives the tab and each content type's contract
   `Filter[]` and `Sort`. `mediaUrlFor({ tab, filters: Partial<Record<ContentType, Filter[]>>, sort?:
   Partial<Record<ContentType, Sort>> }, rules): { pathname, query }` writes them; the view's verbs pass
   it to `router.replace`, the Automations "open in Media" link to `router.push`. A parameter is the
   rule's key, prefixed with the content type (`movieTagIds`) only when the key is used by rules of
   different content types among the offered rules; `Min`/`Max` for ranges, `ProviderId` for an
   instance. Because offered rules do not depend on which providers are connected, names are stable
   whatever is configured; `media-page.md` states the naming rule and points to the pinning test. A test pins every offered rule's parameter name, so a rule addition that would
   rename an existing parameter fails the build. Reading drops,
   where it enters, only a parameter that names no offered rule for that content type, a value of the wrong type (a value of the right type not among the options is kept and shown as selected), and an unknown sort (→ the contract's default). A filter on a rule with no live supplier is
   kept, browsed and saved; the server's filter readiness says why it selects nothing.
3. **One view of the page**, `useMediaView` (renamed from `src/hooks/useMediaFilters.ts`): the tab, and
   per content type `filtersOf(contentType)` and `sortOf(contentType)`, plus the verbs the controls call
   (`changeFilter`, `changeSort`, `showTab`, `clearFilters`). Holds no state: reads the router and the
   served rules. Keyed by `ContentType` once; no movie/series pairs. There is no `shared` scope: a rule covering several content types has one value, `changeFilter` sets it in every content type the rule covers, and `mediaUrlFor` writes one parameter per rule. Until the rules have loaded the
   view is not ready and nothing is browsed.
4. **Browse, Save, the badge and Clear read `filtersOf(tab)`.** Save and Clear show only when it is not
   empty. Clear removes every filter that applies to the tab on screen (its own and rules covering several content types); the
   other tab's own filters stay.
5. **The contract owns the sort vocabulary**: fields with their labels, directions, `Sort` and the
   default, in `contract/media.ts`. Server `sortMedia`, the URL reader and the sort control read it. No
   literal `title_asc` or sort label outside the contract.
6. **The client's filter values are the contract's** `Filter` / `FilterValue`, imported from the
   contract. An instance-minted value carries its instance (`{ providerId?, ids }`). One control change
   is one URL write with the whole value; no control writes twice for one change. Client `FilterValue`,
   `RangeValue`, `MediaFilters`, `ScopedFilterValues`, `FilterState`, `toFilters` and the
   `useMediaQueries` re-export go.
7. **A rule's options come with it.** `api.media.rules` (one call, no content type) serves every
   offered rule. Each descriptor carries `suppliedFor: ContentType[]`, the content types it has a live
   supplier for, from `offeredSuppliersOf(rule, contentType, scope)` beside `suppliersOf` in `ruleRegistry.ts`, which returns the offered supplier types; the rules procedure and filter readiness's no-provider finding both call it and apply `.some(isActive)`, readiness also using it for its labels (no new module); and
   `options` for every data type with pickable values, one shape: `{ value: string | number, label,
   providerId?, providerName? }`. Sources: instance-ids options come from each active instance of the
   content type's source, from its stored lists (labels kept, unused tags included), with the id as a
   number `value`; a number rule's options carry numbers, so an option's `value` always has the type of
   the filter value; string options are the distinct values held by titles of the rule's own content
   types. A multi-value rule with no option source has no descriptor, so it is not served; the scope declaration defers it (`certification`), and the scope test keeps the two equal. A source that returns no values is a valid answer
   (belief 6): the rule is served and its control says there are none in the library. A range rule may declare `valueOf(item): number | undefined`; its predicate is then built from it (`inRange(valueOf(item), value)`), so filtering and bounds read one value, and its descriptor carries `bounds: { min, max } | null`, the span of `valueOf` over the copies of its content types. Year declares it (the `>= 1888` guard moves into it); other range rules carry no bounds until they declare one. `yearRange` leaves the browse response and `computeYearRange` goes. A rule with no `group` (today title and year) is placed in the bar's top row by that absence; it renders with the same data-type controls as grouped rules on desktop and mobile (a range uses `NumberRangeFilter` on desktop and `MobileRangeInputs`, renamed from `MobileYearInputs`, on mobile; null bounds show "Min"/"Max"; a no-group string rule keeps the search-box look). The filter bar finds no rule by key. Filter readiness keeps its fallback to all suppliers when none is offered, its `offered` flag and its catalog-rule exemption. The server maps a rule's `lookup` to its source internally; the
   descriptor carries no `lookup`. The filter bar shows a control for each served rule whose `suppliedFor` includes the tab, and a removable chip for any other filter in the view. A
   control shows a selected value that is not among its options as selected, so it can be cleared there; editing the selection keeps such a value unless the owner deselects it.  A saved query opens in Media
   unless a filter names no offered rule for its content type, decided by the same predicate the
   reader drops by (`canOpenInMedia` moves into `mediaUrl.ts` on that predicate). The 13 lookup procedures, `_everyLookupIsAProcedure`,
   `useMediaLookups`, `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations,
   `bySource`, `hasChoices` and the per-lookup switches go.
8. **Which services supply a rule stays on the server.** The page sends a filter's key and value; the
   rule says what it reads, its suppliers follow, and fact precedence picks one value. The descriptor
   carries no provenance.
9. **Page structure:** the page file composes tabs, filter bar, sort bar, one `BrowseResults` per
   content type (one content type's browse results: grid, paging sentinel, readiness notice, As-of
   line; owns no data), and Save. The sort picker, direction toggle, result count and density control (today's `SortBar`) and
   the grid icons move to `src/components/ResultsToolbar`;
   `useSentinel` to `src/hooks/useSentinel.ts`. Each new component has a Ladle story. Recorded in
   `docs/architecture/media-page.md` (new).

### Key files
| File | Role |
|---|---|
| `src/hooks/useMediaFilters.ts` → `src/hooks/useMediaView.ts` | renamed, rewritten: the one view |
| `src/lib/mediaQueryAdapters.ts` → `src/lib/mediaUrl.ts` | renamed: URL ↔ contract filters and sort |
| `src/pages/media/index.page.tsx` | modified: composes only |
| `src/components/BrowseResults/` | new (story first), pattern: `src/components/ProviderCard` |
| `src/components/ResultsToolbar/` | new, moved from the page (story first) |
| `tests/mocks/next/router.tsx` | modified: keeps `query`; `replace`/`push` update it; an optional mode resolves writes on a later tick |
| `src/components/MediaFilterBar/index.tsx` | modified: renders options from the descriptor |
| `src/components/filters/MobileYearInputs/` → `src/components/filters/MobileRangeInputs/` | renamed: mobile range inputs for any range rule |
| `src/components/filters/NumberRangeFilter/index.tsx` | modified: used for no-group ranges, bounds from the descriptor |
| `server/modules/media/media.procedures.ts` (browse) and `contract/media.ts` browse output | modified: `yearRange` and `computeYearRange` go |
| `src/components/QueryRow/index.tsx` | modified: no link until rules load; openable by `mediaUrl`'s predicate |
| `src/components/filters/MobileYearInputs/`, `src/components/filters/TextFilter/` | modified: typed-input draft rule |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: a selected id with no option stays shown |
| `server/modules/media/filterReadiness.ts` | modified: no-provider reads the shared supply function |
| `src/pages/automations/index.page.tsx` | modified: `mediaUrlFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/hooks/usePaginatedMedia.ts` | modified: takes `Sort`, no cast |
| `src/types/media.ts` | deleted |
| `contract/media.ts` | modified: sort vocabulary with labels; descriptor `options` for all; `lookup` and lookup procedures removed |
| `server/modules/media/media.rules.procedures.ts` | modified: serves options per rule |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers become option sources behind the rules procedure |
| `server/modules/media/ruleRegistry.ts` | modified: `toDescriptor` takes the rule's options |
| `server/modules/media/media.sort.ts` | modified: reads the contract's vocabulary |
| `docs/architecture/media-page.md` | new |
| `docs/intent/provider-owned-fields.md` | new |

### Behaviours
1. Save saves the filters the results on screen were browsed with, even straight after a title is typed.
2. Save on the series tab saves the series filters on screen as a series query.
3. Save and the badge reflect only the filters applying to the tab on screen.
4. Clear removes the filters applying to the tab on screen and leaves the other tab's own filters.
5. A sort named in the URL orders the results and shows in the sort control.
6. Following a link to Media while already on it shows the filters and title the URL now names.
7. The page shows the tab the URL names, also when it changes while the page is open.
8. A title search reaches the URL once typing pauses, not on every key.
9. An unknown sort named in the URL shows titles in the default order.
10. Until the served rules have loaded, the page browses nothing and offers no "open in Media" link.
11. A multi-value filter offers the options the server sends for it; with two instances, each option
    names its instance.
12. A link written with one provider connected still filters the same after a second is connected.
13. A saved series query's summary names its tags from the series instance, even when a movie tag has
    the same id.
14. A filter the URL names whose service is not active is applied, and the page warns which service
    it needs.
15. A filter whose rule holds no values in the library still shows its control, saying there are none.
16. A selected value that is no longer among a filter's options still shows and can be cleared,
    for an instance-ids rule and for a number rule.
17. Typing quickly into a filter never loses or reorders characters, even when the URL updates late.
18. A saved query naming a filter that is no longer offered has no "open in Media" link.
19. Typing a title and then clicking another filter keeps both.
20. Clear, then Back, shows the title again in the title box.
21. The year control spans the years the library holds across the content types the year rule covers.
22. Changing a filter that covers both tabs changes it on both, and the URL holds the new value.

### Expected end state
- No React copy of the URL; no rules-loaded re-parse; no `lastSyncedQueryRef`; no delayed filters.
- One "is filtered" answer.
- Contract owns sort vocabulary, labels and filter values; no client re-declarations.
- One rules procedure serves rules with their options; no lookup procedures.
- Page file composes only; structure in `docs/architecture/media-page.md`.
- Tests: the shared router mock keeps `query` and `replace`/`push` update it, for every test;
  behaviour 4's test starts from a URL holding the other tab's filter and asserts it is still read
  after Clear. `useMediaFilters.test.tsx` becomes `useMediaView.test.tsx` against a router mock whose
  `replace` updates `query`, so a control change is proven by what the view reads back. Its
  any-content-type is-filtered check (`:309`) becomes per tab; its delayed-title checks (`:161`) go;
  URL encoding checks move to `mediaUrl` tests and change only where behaviour 12 changes a name.
  Lookup procedure and `useMediaLookups` tests are rewritten against the rules procedure. `mediaHref`
  tests keep their checks through `mediaUrlFor`.
- Fracture ledger: an entry for the page's copy of the view, Open at the first commit, Healed at the end.

### Tests to keep
None.

### Docs and conventions
- `docs/architecture/media-page.md`: the URL owns the choice, the server owns what is served, the page
  holds neither; where short-lived UI state lives; parameter naming; page structure.
- `GLOSSARY.md`: **Media view** (the page's tab, filters and sort as the URL holds them; unlike a browse
  view, it covers every content type and holds no paging); update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md`: a provider brings its own rules and options when enabled.
  Precedence under that model is undecided; belief 3 governs until the owner changes it.

### Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts:3-5`).
- `certification` deferred only for lack of a lookup (`contract/scope.ts:49-52`).

### Open questions
None.

## Outcome

Unconverged by the loop's rule: round 5, its last, still had two in-scope majors, and the count rose from round 3 to round 4. No finding returned across rounds; each round's majors were new, proven and given a contained fix, and both closure checks found the problem statement closed and nothing moving away from the north star once their gaps were applied. **Draft 8 is the spec.** Rounds 2–5 and the closure checks are logged as summaries with verbatim severities, not verbatim reports. Nits left standing: test layout (one table per data type, builder's choice).

## Scope change

Owner decision (2026-12-06): split by root. Draft 8 holds two roots that meet at one point: the page keeping its own copy of the owner's choice, and filters not carrying what the page needs to show them. Fixes to one kept raising findings on the other at their meeting point: the reader deciding what to keep from a served rule list that changed with connected providers and library contents.

- **C14 keeps:** the meeting point (every offered rule is served whatever is connected, each naming the content types it is supplied for; parameter names pinned; a filter on an unsupplied rule is kept and readiness warns), the URL as the only holder (Decisions 1–6, 8 of Draft 8), and the page structure (Decision 9).
- **Moves to C22 (#274):** Decision 7's options, option sources, empty options, stale selections, bounds and `valueOf`, the lookup deletions, and `filterSummary` labelling; Behaviours 11, 13, 15, 16 and 21. C22 runs its own diagnosis and spec loop from Draft 8's text.
- Until C22, multi-value controls keep today's lookup procedures for their options, and the year control keeps its browse-fed bounds.
