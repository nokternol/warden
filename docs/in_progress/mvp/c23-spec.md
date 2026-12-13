# C23 spec: a chosen tag or profile remembers its instance (log)

Issue #286. Design: `docs/in_progress/mvp/c23-design.md` (agreed 2026-12-13). Starting input:
`docs/in_progress/mvp/c23-spec-stale-choices.md` (its S2-D1–D3 and round 3 over-engineering cuts carry
over; its storage rules are replaced by the design's shape). No data migration: Warden is unreleased
(`CLAUDE.md`, Stored data).

## Draft 1

### Target
- `docs/north-star/purpose.md`, belief 5: "Warden owns only what the owner makes in it: connections,
  conditions, automations and the history of what Warden did. It must never lose these."
- Belief 7: "Destructive actions are the owner's choice, and accountable." A filter widened to an
  instance the owner did not choose makes an action act on titles they never chose.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."

### Problem statement
A tags or profiles filter can name at most one instance (`contract/schemas.ts:43-48`). With more than
one Radarr or Sonarr (each numbers its own tags and profiles from 1), a choice that spans instances is
squeezed into that shape: ticking tag 3 in one instance and tag 5 in another silently drops tag 3; with
three instances, unticking one id can remove the whole filter while other ids stay ticked; a value
stored without an instance matches any instance's id of the same number, including one added later.
The control and the summary also show a chosen value only when it matches a listed option, so a tag
the service deleted vanishes from the control while the filter still applies it, and the summary falls
back to "N selected". The owner loses parts of conditions they made and cannot see or clear others.
Fixed when every chosen tag or profile is stored with the instance that minted it, matches only there,
survives every other edit, and every chosen value shows in its control and the summary, listed or not.

### Design
`docs/in_progress/mvp/c23-design.md`, homes H1–H5 and acceptance criteria 1–10. This spec does not
restate or change it.

### Decisions
- **S-D1 Minted id.** `MintedIdSchema` in `contract/schemas.ts`: `{ providerId, id }`, both positive
  integers, strict. "An id and the configured instance that minted it." Owns no data. The value of an
  `instance-ids` filter is `MintedIdSchema[]`, at least one, with no two entries equal in both fields.
  `InstanceScopedValueSchema` and `InstanceScopedValue` are deleted; `INSTANCE_IDS.value` and the stored
  codec (`mediaQueryService.ts:95-98`) read the new schema. A stored row in the old shape fails to read
  (CR10); no migration.
- **S-D2 Meeting a copy.** `testOf` (`mediaQueryEngine.ts:37-47`) is the one place a minted-id choice
  meets a copy: for an `instance-ids` filter it passes the rule's predicate the ids the owner chose in
  that copy's instance (`copy.item._sourceIds.providerId`); a copy with none of its instance's ids
  chosen fails without calling the predicate. The five instance-scoped predicates
  (`ruleRegistry.ts`, tags ×2, quality profile ×2, language profile) take that list of plain ids. The
  rule value type a predicate receives for `instance-ids` rules is derived from the schema (CR2), not
  restated.
- **S-D3 Dependencies and readiness.** `catalogDependencies` (`automationExecutor.ts:637-658`) adds
  one catalog dependency per distinct instance an `instance-ids` filter's chosen ids name.
  `instanceFindings` (`filterReadiness.ts:184-201`) returns one `inactive-instance` finding per
  distinct named instance that is not an active source of the content type, none for the others.
- **S-D4 Media URL.** An `instance-ids` filter is one parameter, its chosen ids as
  `<providerId>:<id>` joined by commas, in stored order (`tagIds=2:5,1:3`). The `ProviderId` qualifier
  parameter goes (`mediaUrl.ts:25`, `:134-135`, `:223-228`, `:260`). Text that does not read as at
  least one such pair reads as no filter, as any unreadable parameter does today. A repeated pair is
  read once.
- **S-D5 One module for choices.** `src/lib/choiceList.ts` (new; pattern `src/lib/multiValueFilter.ts`)
  holds how chosen values meet a rule's options; it owns no data.
  - `choiceList(rule, value)`: "the items a rule's control lists for the owner's choice: its options,
    then each chosen value its options do not list". Each item is a descriptor option plus
    `chosen: boolean`, and `unlisted: true` only on a chosen value the options lack (round 3 O2). A
    chosen minted id matches the option with the same `providerId` and `value`; any other chosen value
    matches by `value` with `===`. With no rule or no option list, nothing is marked unlisted.
  - `optionKey` is `<providerId>:<id>` for an instance-ids item; `selectedKeys` is the keys of the
    chosen items, with no matching of its own (round 3 O4).
  - `storedValue(items, ticked)` for an `instance-ids` rule: the minted ids of the ticked keys, or
    undefined when none is ticked. There is no narrowing and no qualification rule.
  - `src/components/MediaFilterBar/instanceSelection.ts` and its test are removed.
- **S-D6 Unlisted items.** Label: the value itself for strings, the id for ids and numbers. An
  unlisted minted id is grouped under its instance's name from the media sources when that instance
  is active, otherwise under a heading that names no instance (wording in the UI pass). Controls mark
  an unlisted item; the wording is settled in the UI pass and claims no cause.
- **S-D7 Grouping.** An instance-ids control groups its items by instance exactly when they name more
  than one instance, read from the items. `hasMultipleInstances`, `SPANS_INSTANCES_NOTE` and
  `MultiSelectFilter`'s `spanNote` prop are deleted (no other user).
- **S-D8 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the option-list chip label and `summarizeFilters` read `choiceList`.
  Multi-value chips keep their count. The summary names each chosen value once, by its first matching
  label (round 3 O3); a count is never shown in place of names.

### Key files
| File | Role |
|---|---|
| `contract/schemas.ts` | modified: `MintedIdSchema`; `INSTANCE_IDS.value`; one-instance value deleted |
| `server/modules/media/mediaQueryEngine.ts` | modified: `testOf` hands each copy its instance's chosen ids |
| `server/modules/media/ruleRegistry.ts` | modified: five predicates over plain ids; re-export of the deleted type removed |
| `server/modules/media/index.ts` | modified: re-export of the deleted type removed |
| `server/modules/automations/automationExecutor.ts` | modified: one dependency per named instance |
| `server/modules/media/filterReadiness.ts` | modified: one finding per inactive named instance |
| `server/modules/mediaQueries/mediaQueryService.ts` | modified: stored codec reads the new schema |
| `src/lib/mediaUrl.ts` | modified: pairs in one parameter; qualifier parameter removed |
| `src/lib/choiceList.ts` | new: `choiceList`, `optionKey`, `selectedKeys`, `storedValue` (pattern `src/lib/multiValueFilter.ts`) |
| `src/components/MediaFilterBar/instanceSelection.ts` | removed |
| `src/components/MediaFilterBar/index.tsx` | modified: controls and the option-list chip read `choiceList`; grouping from items; span note removed |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders an unlisted item, marked; `spanNote` removed |
| `src/components/filters/OptionFilter/index.tsx` | modified: renders an unlisted item, marked |
| `src/lib/utils/filterSummary.ts` | modified: labels through `choiceList` |
| Stories: `MediaFilterBar.stories.tsx`, `MultiSelectFilter.stories.tsx`, `Media.stories.tsx` | modified: new value shape; an unlisted-value story |

### Deliverables
- **D1 (H1, H4; U1)** With two instances, ticking a tag in one and a tag in the other keeps both; each
  matches titles only through the instance it was ticked in.
- **D2 (H4; U2)** Unticking a value removes only that value; the filter goes only when nothing is
  ticked, whatever the number of instances.
- **D3 (H2; U1)** An id chosen in one instance never matches another instance's copy, including an
  instance configured after the choice.
- **D4 (H3; U1)** A run reads the catalog of every instance its tags and profiles name; readiness
  reports each named instance that is inactive, deleted or of the wrong type, and no other.
- **D5 (H1, H5; U3)** A choice survives a save and a reload of the query, and a round trip through the
  Media URL, unchanged.
- **D6 (H4; U4)** A tag or profile the service deleted, still chosen, shows in its control marked
  unlisted, under its instance when that instance is active, and unticking it removes it. The same
  holds for a string no title holds any more and a number option no longer listed; an option-list chip
  with such a value still shows, and clearing it removes the filter.
- **D7 (H4; U4)** A query's summary names every chosen value once, instead of a count.
- **D8 (H4; U5)** A tags or profiles control groups by instance exactly when its items name more than
  one instance; no note about spanning instances shows.

### Expected end state
One schema states a tags or profiles value; one place in the server meets it to a copy; one client
module matches chosen values to options and turns ticks into a stored value. Gone: the one-instance
value, the qualifier URL parameter, the narrowing selection logic, the span note, the
multi-instance check from media sources. Tests expected to change: engine, executor, readiness and
query service tests that build `{ providerId?, ids }` values;
`server/__tests__/database/filterInstanceScope.test.ts` cases that read the old shape;
`mediaUrl.test.ts`, `mediaUrlParameters.test.ts`, `filterSummary` tests (count fallback),
`MediaFilterBar.test.tsx`, `MultiSelectFilter.test.tsx` (span note), `instanceSelection.test.ts`
(removed).

### Tests to keep
None yet.

### Docs and conventions
- `docs/architecture/provider-roles-and-identity.md`: the instance-scoped values section and the client
  paragraph describe the minted-id value, the one gate, and grouping from items; the unqualified and
  single-instance-mode text goes.
- `docs/architecture/media-page.md`: a control lists its options and every chosen value, marking the
  unlisted.
- `GLOSSARY.md`: the Filter row's value shape; "minted id" (an id and the instance that minted it);
  "unlisted" (not among the rule's options, whatever the cause; unrelated to provider lists).
- `docs/in_progress/mvp/c23-spec-stale-choices.md`: deleted when this spec is final.

### Out of scope
- Final wording and look of an unlisted item and of the no-instance heading: the UI pass.
- Warning that a query holds an unlisted value (query health): not asked for.
- A string value containing a comma splitting in two: pre-existing.
- Old Media URLs carrying tags or profiles in the old form: read as no filter (design, What it makes
  wrong).

### Open questions
None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| OE1 | minor (`design`: AC7) | K2 / U4 | S-D6 places an unlisted minted id "under its instance's name from the media sources when that instance is active, otherwise under a heading that names no instance". That adds a second source of instance names for unlisted items (the options carry `providerName`, an unlisted id has none), a two-way branch, and a second heading kind, for an item that by definition is not in the library. | The owner can see and clear a deleted tag or profile (U4). | Put every unlisted item in one fixed "unlisted" group (or flat, marked) with no instance lookup. It is still shown, marked and clearable. The id's instance is kept in storage, which is what O1 to O3 need. If the owner wants the instance shown, keep it, but AC7's "under its instance when active" is the part that costs. |
| OE2 | nit | U1 | S-D2 adds "a copy with none of its instance's ids chosen fails without calling the predicate". A predicate over an empty id list already fails, so this is a second rule that restates it. | Copy meets only through its own instance's ids (D3). | Filter the ids to the copy's instance and call the predicate. An empty list fails by its own logic. |
| OE3 | nit | K2 / U3 | "No two entries equal in both fields" is enforced in the schema, and the URL reader dedupes separately ("read once"). `storedValue` builds from unique keys, so the schema refinement guards no producer other than the URL reader. | A choice round-trips unchanged (D5). | Dedupe once, in the URL reader, and leave the schema as a non-empty array. Or keep the schema check and make the reader rely on it. Either way, one place. |

No finding above minor on the plan itself: every part serves the problem statement. `choiceList.ts`, the single engine gate and the one-parameter URL are the simpler shape than the code they replace.

Fractures noticed: none.

## Round 1 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | "every chosen value shows in its control … listed or not" (U4, U5) | yes | yes | S-D5 says each `choiceList` item "is a descriptor option plus `chosen`", and S-D6 says an unlisted minted id is grouped "under its instance's name from the media sources when that instance is active". Neither says who supplies that name. A descriptor instance option requires `providerName`, and `choiceList(rule, value)` has no sources to fill it from. The builder has to guess: add a third parameter (which makes `choiceList` read data it says it does not own), put a fake `providerName` on the item, or map the name in the bar. Starting-spec round 2 H3 settled this ("entries carry `providerId` only; the filter bar names the group from the media sources"), but Draft 1 dropped that sentence. Without it, an unlisted id from an active instance can land under an empty heading, cut off from its own instance's options (U5). | `contract/media.ts:163-168` (`providerName: z.string()` required); `src/components/MediaFilterBar/index.tsx:37,290-301` (only the bar holds `sources`); `contract/media.ts:156` (`instances: {id, name}`); stale spec Draft 3 S2-D2 | State the item shape: an unlisted minted-id item carries `providerId` and no `providerName`. State that `MediaFilterBar`, the only holder of the media sources, turns an item's `providerId` into its group heading: the active instance's name, otherwise the no-instance heading. `choiceList` stays `(rule, value)`. |
| H2 | major (partly `design`) | "every chosen value shows in … the summary" (U4; design AC7, AC9) | yes | yes | Design AC7 says an unlisted value shows in "its control **and the summary**, marked unlisted, under its instance when that instance is active". The spec's D7 and S-D8 only say the summary names each value once. S-D6 marks unlisted values in controls only. So a builder working to AC7 has nothing to go on for the summary. The summary also can't place a value "under its instance": `QueryRow` has the rules but no media sources, and an unlisted id carries no instance name. There is a second gap. A minted id makes two chosen profiles in different instances with the same label normal, so the summary reads "Quality profile: 4K, 4K". To the owner that looks like one value shown twice, against AC9's "names each chosen value once", and it hides that the filter spans two instances. | `src/components/QueryRow/index.tsx:28-29` (rules only, no sources); `src/lib/utils/filterSummary.ts:50-61` (returns flat strings); design AC7; spec D7, S-D6 | Decide the summary's part explicitly. Suggestion: it marks an unlisted value (wording in the UI pass) and, when the chosen ids name more than one instance, names each value with its instance, taken from the listed options' `providerName` or shown as an unnamed instance. Mark AC7's "under its instance" as the control's job, and take that wording back to the design. Add a summary test with two instances holding the same label. |
| H3 | minor | "a stored instance-minted choice names at most one instance" (design root) | yes | no | The change removes the last reader of `instanceScoped` (`index.tsx:402`), and the spec doesn't mention the flag. The flag stays on `MediaRule` and on the descriptor with no reader. Its doc says "the client must qualify these per instance when more than one is active", which describes the one-instance shape this change deletes. The flag is also a second answer to "is this rule instance-scoped": `dataType === 'instance-ids'` already says so, and the engine, executor and readiness all use that. Belief 8: "Two ways of answering one question is a defect." | `grep -rn instanceScoped src server contract` gives no reader besides `src/components/MediaFilterBar/index.tsx:402`; `contract/media.ts:189-191`; `server/modules/media/ruleRegistry.ts:53-57`; `docs/architecture/provider-roles-and-identity.md:328-330` | Delete `instanceScoped` from `MediaRule`, the descriptor schema, the five rules and the stories. Add it to Expected end state's "Gone" list and to the docs edit. |
| H4 | minor | none (naming) | yes | no | Naming check on **`storedValue(items, ticked)`**. Definition: "the filter value a tags or profiles control's ticks make: the minted ids of the ticked items, or undefined when none". It owns no data. It interacts with `MultiSelectFilter.onChange`, the bar's `onChange`, `withFilterParams`, and from there the Media URL. Nothing stores it there: it goes to the address bar, and a query is stored only on save. On the server, "stored value" already means a row's text in `media_query_filter_values` (`STORED_VALUE_CODECS`, `invalidStoredValue`, "Stored filter value … does not read back"). So the name fails the interaction check and gives "stored value" two meanings. **`MintedIdSchema` / "minted id"** passes: "minted" already means this in `contract/media.ts:162` and `servedRules.ts:24`, and has no other meaning. **`choiceList`**, **`unlisted`** and **`optionKey`** pass, as settled in the starting spec. | `server/modules/mediaQueries/mediaQueryService.ts:58-99`; spec S-D5 | Rename it to something that names what the ticks make, e.g. `chosenValue(items, ticked)`. "Chosen value" is already the glossary's term for a filter's value (`GLOSSARY.md:72`). |
| H5 | minor | "matches only there" (U1, D1, D3) | yes | yes | Silent pass. The core fix only shows when two instances use the same id number, for example tag 3 in both. D1 and D3 don't require that collision. A test that ticks tag 3 in A and tag 5 in B, and checks that a B copy holding 3 is not matched, never holds 3 in B. Equally, a D3 test whose new instance holds different numbers passes against an engine that ignores `providerId` altogether. The starting spec's harness showed that the bug only appears on a collision. | spec D1, D3; stale spec Scope change ("two instances holding tags 3 and 5 …"); `server/modules/media/mediaQueryEngine.ts:42-46` | Make the D1 and D3 test definitions name the collision: the same id number is minted in both instances, chosen in one, and held by a copy of the other. The other instance's copy does not match, and the chosen instance's copy does. |
| H6 | minor | "groups its options by the instance each option names" (U5) | yes | no | S-D7 decides grouping by distinct instances, but the control's headings are keyed by `providerName`. `groupsOf` keys groups by the `group` string, and instance names are not unique. Two instances both named "Radarr" merge under one heading, which mixes their tags, while S-D7's instance count says the control is grouped. The owner then can't tell which instance's "4K" they tick, and that defeats U1/U5, because grouping is the only place this change shows the instance. | `src/components/filters/MultiSelectFilter/index.tsx:46-57`; `server/database/schema.ts:75` (`name` not unique, no unique index) | Group by `providerId` and use the name only as the heading. For example, the bar passes a group key that is unique per instance, or `MultiSelectFilter` takes a group id plus a heading. Add a test with two same-named instances. |
| H7 | nit (`design`) | none | yes | no | Design "What it makes wrong" says old Media URLs stop reading "(it is not something Warden owns; saved queries are migrated)". That contradicts the design's own "No data migration … the database is rebuilt" and the project fact. A builder could read it as asking for a migration. | `docs/in_progress/mvp/c23-design.md` What it makes wrong vs Homes footnote | Correct the design's wording: saved queries are rebuilt, not migrated. |
| H8 | nit | none | yes | no | S-D4 doesn't say what happens to part-readable text such as `tagIds=2:5,7` (kept as `[2:5]`, or no filter), or where the pair parser lives. `multiValueFilter.ts` says it is "the only place that string is read or written". | `src/lib/multiValueFilter.ts:1-5`; `src/lib/mediaUrl.ts:44-47` (`parseIds` drops bad parts today) | Say that unreadable parts are dropped, as `parseIds` does (this only narrows). Put the pair parser beside `parseIds`. |
| H9 | nit | none | yes | no | S-D8's "by its first matching label (round 3 O3)" is left over from unqualified ids. A minted id matches at most one option, since an option's identity is `providerId` + `value`, so "first" implies a choice that no longer exists. | `server/modules/media/ruleRegistry.ts:84-96` (one option per instance list entry) | Drop "first matching"; say "by its option's label, or its own label when unlisted". |

No target questions. Every remedy above keeps beliefs 5, 7 and 8. None moves the code away from `docs/north-star/purpose.md`.

Out of scope:
- When a destructive run's filter names a deleted instance, the run is skipped with "Provider N has not refreshed yet" (`server/modules/automations/automationExecutor.ts:165-171`). That message is misleading; the readiness `inactive-instance` finding is the accurate one. This predates the change.

Fractures noticed:
- A copy's instance has two homes: `LibraryCopy.providerId` (`server/modules/media/libraryCache.ts:45`) and `copy.item._sourceIds.providerId`, which the engine gate reads (`server/modules/media/mediaQueryEngine.ts:45`, and S-D2).
- One comma-separated codec, two parsers: `src/lib/multiValueFilter.ts:1-5` claims to be the only reader, but `server/modules/media/ruleRegistry.ts` (`parseCsvStrings`) splits the same string separately. Already noted in the starting spec.

## Round 1 · Proof

- **H1** holds: an instance option requires `providerName` (`contract/media.ts:163-168`); `choiceList(rule, value)` has nothing to name an unlisted id's instance from; only the bar holds sources (`MediaFilterBar/index.tsx:37`).
- **H2** holds: `QueryRow` passes only rules to `summarizeFilters` (`src/components/QueryRow/index.tsx:28-29`); with minted ids, two instances' "4K" profiles both chosen read "4K, 4K".
- **H3** holds: `grep -rn instanceScoped src server contract` → the only reader is `MediaFilterBar/index.tsx:402`, which this change deletes.
- **H4** holds by reading: "stored value" names the stored row text (`mediaQueryService.ts:58-99`).
- **H5** holds: the starting spec's harness (Scope change) showed the fault appears only when two instances mint the same number; a test without that collision passes against an engine that ignores the instance.
- **H6** holds: `groupsOf` keys groups by the heading string (`MultiSelectFilter/index.tsx:47-57`); provider `name` has no unique index (`server/database/schema.ts:75`).
- **H7**, **H8**, **H9** hold by reading.
- **OE1** holds against S-D6 as written (a second name source). It and H1 pull opposite ways on one part; settled in Draft 2 by naming groups from the items only (design criterion 7 amended).
- **OE2**, **OE3** hold by reading.

## Draft 2

### Responses to round 1
| Finding | Response |
|---|---|
| H1 | S-D6 rewritten: an unlisted minted-id item carries `providerId` only; its group comes from the other items of that instance, no media sources. `choiceList` stays `(rule, value)`. |
| OE1 | Taken with H1: no second source of instance names. Design criterion 7 amended (instance heading only when the control lists other options of that instance). |
| H2 | S-D8 states the summary's part: unlisted values marked; when the chosen ids name more than one instance, each value carries its instance's name from its option, or none when unlisted. Test case added. |
| H3 | `instanceScoped` deleted (S-D7, Expected end state, docs). |
| H4 | Renamed `chosenValue`. |
| H5 | D1 and D3 name the collision; Tests to keep lists it. |
| H6 | S-D7: groups keyed by instance id, the name only as heading. |
| H7 | Design wording fixed. |
| H8 | S-D4: unreadable parts dropped, as `parseIds` does; pair parser beside it. |
| H9 | S-D8: "its option's label". |
| OE2 | S-D2: the extra "fails without calling" rule dropped. |
| OE3 | S-D1 keeps the no-repeats rule in the schema only; S-D4's "read once" dropped (a repeat reads as no filter, like any unreadable parameter). |

### Decisions (replaces Draft 1 S-D1, S-D2, S-D4, S-D5, S-D6, S-D7, S-D8)
- **S-D1 Minted id.** `MintedIdSchema` in `contract/schemas.ts`: `{ providerId, id }`, both positive
  integers, strict. "An id and the configured instance that minted it." Owns no data. The value of an
  `instance-ids` filter is `MintedIdSchema[]`, at least one, no two entries equal in both fields (the
  one place repeats are refused). `InstanceScopedValueSchema` and `InstanceScopedValue` are deleted;
  `INSTANCE_IDS.value` and the stored codec (`mediaQueryService.ts:95-98`) read the new schema. A row
  in the old shape fails to read (CR10); no migration.
- **S-D2 Meeting a copy.** `testOf` (`mediaQueryEngine.ts:37-47`) is the one place a minted-id choice
  meets a copy: for an `instance-ids` filter it passes the rule's predicate the ids chosen in that
  copy's instance (`copy.item._sourceIds.providerId`). The five instance-scoped predicates take that
  list of plain ids; an empty list fails by their own logic. The type a predicate receives is derived
  (CR2), not restated.
- **S-D4 Media URL.** An `instance-ids` filter is one parameter, its chosen ids as `<providerId>:<id>`
  joined by commas, in stored order (`tagIds=2:5,1:3`). The pair parser sits beside `parseIds`
  (`mediaUrl.ts`); unreadable parts are dropped as `parseIds` drops them, and text with no readable pair
  reads as no filter. The `ProviderId` qualifier parameter goes (`mediaUrl.ts:25`, `:134-135`,
  `:223-228`, `:260`).
- **S-D5 One module for choices.** `src/lib/choiceList.ts` (new; pattern `src/lib/multiValueFilter.ts`)
  holds how chosen values meet a rule's options; it owns no data.
  - `choiceList(rule, value)`: "the items a rule's control lists for the owner's choice: its options,
    then each chosen value its options do not list". Each item is the option's value and label, its
    `providerId` and `providerName` when it is a listed minted id, `chosen: boolean`, and
    `unlisted: true` only on a chosen value the options lack. An unlisted minted id carries its
    `providerId` and no `providerName`. A chosen minted id matches the option with the same
    `providerId` and `value`; any other chosen value matches by `value` with `===`. With no rule or no
    option list, nothing is marked unlisted.
  - `optionKey` is `<providerId>:<id>` for a minted-id item; `selectedKeys` is the keys of the chosen
    items, with no matching of its own.
  - `chosenValue(items, ticked)` for an `instance-ids` rule: the minted ids of the ticked keys, or
    undefined when none is ticked. No narrowing, no qualification rule.
  - `src/components/MediaFilterBar/instanceSelection.ts` and its test are removed.
- **S-D6 Unlisted items.** Label: the value itself for strings, the id for ids and numbers. An
  unlisted minted id sits under its instance's heading when the control lists other items of that
  instance (the heading's name comes from those items); otherwise under one heading that names no
  instance. Controls mark an unlisted item; wording is settled in the UI pass and claims no cause.
- **S-D7 Grouping.** A minted-id control groups its items by instance, keyed by `providerId`, exactly
  when they name more than one instance; the instance's name is the heading only, so two instances with
  one name stay apart. `MultiSelectFilter` takes a group key separate from its heading.
  `hasMultipleInstances`, `SPANS_INSTANCES_NOTE`, `MultiSelectFilter`'s `spanNote` prop and the
  `instanceScoped` flag (on `MediaRule`, the descriptor schema, the five rules, stories) are deleted:
  `dataType === 'instance-ids'` is the one answer to "is this rule instance-scoped".
- **S-D8 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the option-list chip label and `summarizeFilters` read `choiceList`.
  Multi-value chips keep their count. The summary names each chosen value once by its option's label,
  or its own label when unlisted, and marks unlisted values (wording in the UI pass). When a filter's
  chosen ids name more than one instance, each listed value also carries its instance's name from its
  option, so two instances' same-named profiles read apart. A count is never shown in place of names.

### Deliverables (replaces Draft 1 D1, D3, D6, D7, D8)
- **D1 (H1, H4; U1)** With two instances that both mint tag 3, ticking tag 3 in one and tag 5 in the
  other keeps both; a copy in the other instance holding its own tag 3 does not match, and a copy in
  the chosen instance holding tag 3 does.
- **D3 (H2; U1)** An id chosen in one instance never matches another instance's copy holding the same
  number, including an instance configured after the choice.
- **D6 (H4; U4)** A tag or profile the service deleted, still chosen, shows in its control marked
  unlisted, under its instance when the control lists other options of that instance, and unticking it
  removes it. The same holds for a string no title holds any more and a number option no longer listed;
  an option-list chip with such a value still shows, and clearing it removes the filter.
- **D7 (H4; U4)** A query's summary names every chosen value once, marks unlisted ones, and tells
  same-named values from different instances apart, instead of a count.
- **D8 (H4; U5)** A tags or profiles control groups by instance exactly when its items name more than
  one instance, two instances with the same name in separate groups; no note about spanning instances
  shows.

### Expected end state (replaces Draft 1)
One schema states a tags or profiles value; one place in the server meets it to a copy; one client
module matches chosen values to options and turns ticks into a filter value. Gone: the one-instance
value, the qualifier URL parameter, the narrowing selection logic, the span note, the multi-instance
check from media sources, the `instanceScoped` flag. Tests expected to change: engine, executor,
readiness and query service tests that build `{ providerId?, ids }` values;
`server/__tests__/database/filterInstanceScope.test.ts` cases that read the old shape;
`mediaUrl.test.ts`, `mediaUrlParameters.test.ts`, `filterSummary` tests (count fallback),
`MediaFilterBar.test.tsx`, `MultiSelectFilter.test.tsx` (span note, grouping), `instanceSelection.test.ts`
(removed).

### Tests to keep (replaces Draft 1)
- Engine: two instances both mint id 3; chosen in instance 1 only; instance 2's copy holding 3 is not
  met, instance 1's is (H5).
- Summary: two instances' profiles both labelled "4K", both chosen, read apart (H2).
- Control: two instances with the same name group apart (H6).

### Docs and conventions (replaces Draft 1)
- `docs/architecture/provider-roles-and-identity.md`: the instance-scoped values section and the client
  paragraph describe the minted-id value, the one gate, grouping from items; the unqualified,
  single-instance-mode and `instanceScoped` text goes.
- `docs/architecture/media-page.md`: a control lists its options and every chosen value, marking the
  unlisted.
- `GLOSSARY.md`: the Filter row's value shape; "minted id" (an id and the instance that minted it);
  "unlisted" (not among the rule's options, whatever the cause; unrelated to provider lists).
- `docs/in_progress/mvp/c23-spec-stale-choices.md`: deleted when this spec is final.

## Round 2 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| R2-H1 | minor | "every chosen value shows in its control" (U4, U5) | yes | yes | S-D6 and S-D7 disagree on the group key of an unlisted id whose instance lists nothing else. S-D7 says groups are "keyed by `providerId`". S-D6 says such ids sit "under one heading that names no instance". Under S-D7's key, two such ids from two gone instances (B, C) make two groups with the same blank heading. Under S-D6, they make one group. The builder has to pick a key, and the D6 and D8 tests won't catch the wrong pick. S-D6's "under its instance's heading" also doesn't say what happens when the control isn't grouped (one instance named): then there are no headings at all. | spec Draft 2 S-D6 (l. 249-252) vs S-D7 (l. 253-255); `src/components/filters/MultiSelectFilter/index.tsx:47-57` (`groupsOf` makes one group per distinct key, in first-seen order) | State the key: `providerId` for an instance that has listed items, and one shared key for every unlisted id whose instance has none. Headings show only when S-D7 groups. Add the two-gone-instances case to the D6 test. |
| R2-H2 | minor | "each matches only in its own instance" (U1); belief 7: Warden "makes clear when an action is destructive" | yes | no | S-D8 names instances only "when a filter's chosen ids name more than one instance". Take two Radarrs that both list a "HD-1080p" profile, with the owner choosing it in one only. The summary reads "Quality profile: HD-1080p", the same as a choice that covers both. The summary is what the automations page shows for each query, so the owner can't tell from it which instance an automation acts in. The same label in two instances is the usual case for profiles, because each instance's whole list is offered. | spec l. 262-264; `server/modules/media/ruleRegistry.ts:83-95` (options are every active instance's entries, each named by instance); `src/pages/automations/index.page.tsx:220` (`QueryRow` → `summarizeFilters`) | Base the trigger on the rule's options, not on the chosen ids: name each listed value's instance when the rule's options name more than one instance. That still uses no media sources. Add a summary test with a one-instance choice whose label the other instance also lists. |
| R2-H3 | minor | "the multi-instance check from media sources" is gone (Expected end state) | yes | no | Removing `hasMultipleInstances` leaves `MediaFilterBar`'s `sources` prop with no reader. The spec doesn't remove the prop. Its doc comment still says it "drives grouped, instance-qualified rendering for `instanceScoped` rules", which describes the shape this change deletes. The Media page still passes it down, and so do three stories. | `src/components/MediaFilterBar/index.tsx:34-37` (doc), `:290`, `:301`, `:402` (only reader), `:597`, `:613`, `:780` (pass-throughs); `src/pages/media/index.page.tsx:122,367`; `MediaFilterBar.stories.tsx:651,755,841` | Delete the `sources` prop from `MediaFilterBar` and `RuleControl` and from the page and the stories. Add it to Key files and to Expected end state's "Gone" list. The page keeps `useMediaSources` for its other readers (`:145-187`). |
| R2-H4 | minor | belief 8, "one name and one way of working"; CLAUDE.md: on deleting a symbol, fix every doc hit | yes | no | The Docs list leaves out two docs that name the symbols this change deletes. `GLOSSARY.md`'s MediaRule row lists `instanceScoped` as presentation. `docs/intent/media-edition-model.md` cites `InstanceScopedValue.providerId` and `MediaRule.instanceScoped` as "the existing multi-instance model". The MSW mock also still sets `instanceScoped: true` on four rules, and S-D7's delete list doesn't name it. | `grep -rn instanceScoped docs GLOSSARY.md tests` → `GLOSSARY.md:71`, `docs/intent/media-edition-model.md:54`, `tests/mocks/handlers/media.ts:121,134,183` and one more | Add the GLOSSARY MediaRule row and the intent doc's point 4 to Docs and conventions (the intent doc should name the minted id as the instance qualifier). Add `tests/mocks/handlers/media.ts` to S-D7's delete list. |
| R2-H5 | nit | "survives every other edit" (U2) | yes | no | Draft 2's S-D4 now treats two kinds of bad text in opposite ways. A bad part is dropped and the rest of the filter is kept. A repeated pair passes the reader, the schema then refuses it, and the whole filter is dropped (`readMediaUrl` skips a value `FilterSchema` refuses). A hand-edited `tagIds=1:3,1:3` widens the view, and a Save query from that view saves the query without its tags filter. The app never writes a repeat. | spec l. 216 (OE3 response), l. 230-233; `src/lib/mediaUrl.ts:161-163` | Have the pair parser drop a repeated pair as it drops an unreadable one, and keep the schema's no-repeats rule as the guard. Or say that the widening is accepted for hand-edited URLs. |
| R2-H6 | nit | U5 | yes | no | The summary's instance names reopen round 1 H6 in a second place. With two instances both named "Radarr", the summary reads "4K (Radarr), 4K (Radarr)" even though the control keeps them apart. | spec S-D8 l. 262-264; `server/database/schema.ts:75` (name not unique) | Accept it (the owner can rename an instance), or say so in S-D8. |

No target questions. None of the remedies moves the code away from `docs/north-star/purpose.md`, and none conflicts with the design's criteria. R2-H2 refines S-D8's trigger within AC9.

Checked, no finding: `choiceList`, `optionKey`, `selectedKeys`, `chosenValue` and `MintedIdSchema` don't collide with any name in `src`, `server`, `contract` or `GLOSSARY.md`. `chosenValue` returns a whole filter value, which matches the glossary's "chosen value" (`GLOSSARY.md:72`). The five predicates fail on an empty id list (`ruleRegistry.ts:458,470,484,496,865` use `some`/`includes`), so S-D2's dropped rule isn't needed. Instance-ids options are always an array when the rule is served (`ruleRegistry.ts:83-95`), so S-D5's "no option list" case applies only when there is no rule (for example, before `QueryRow`'s rules have loaded). The summary then shows bare ids for a moment instead of "N selected".

Out of scope:
- An instance whose lists failed to read offers no options, so its chosen ids show as unlisted until the next good read. This follows from how options are read (`ruleRegistry.ts:89`, `library.lists.get(p.id)`), not from this change.

Fractures noticed:
- "Chosen value" has two meanings. It names a whole filter value (`GLOSSARY.md:72`, `chosenValue`) and also one element of it ("each chosen value its options do not list", S-D5 and S-D6, design AC7).

## Round 2 · Proof

- **R2-H3** holds: `grep -n sources src/components/MediaFilterBar/index.tsx` → every use feeds `hasMultipleInstances` (`:151-154`, `:402`) or passes the prop down (`:290`, `:301`, `:450`, `:597`, `:613`, `:780`); the page passes it at `src/pages/media/index.page.tsx:113`.
- **R2-H1**, **R2-H2**, **R2-H4** hold by reading.

## Draft 3

No in-scope blocker or major in round 2: this draft applies the minors and goes to closure.

### Responses to round 2
| Finding | Response |
|---|---|
| R2-H1 | S-D6 and S-D7 reconciled: an unlisted id whose instance lists nothing else sits under the one no-instance heading; every other item groups by its instance. |
| R2-H2 | S-D8: the summary names each listed minted id's instance whenever the rule's options name more than one instance, not only when the choice spans several. |
| R2-H3 | `MediaFilterBar`'s `sources` prop and the page's passing of it are deleted (Expected end state). |
| R2-H4 | Docs list adds the glossary's MediaRule row and `docs/intent/media-edition-model.md`; test mocks' `instanceScoped` flags go with the flag. |
| R2-H5 | Kept (nit): a repeated pair is refused in one place, the schema (round 1 OE3); a hand-edited URL is not something Warden owns. |
| R2-H6 | Kept (nit): same-named instances are told apart in the control (S-D7); the summary is the condensed view. |

### Decisions (replaces Draft 2 S-D6, S-D7, S-D8)
- **S-D6 Unlisted items.** Label: the value itself for strings, the id for ids and numbers. An
  unlisted minted id belongs to its instance's group when the control lists other items of that
  instance (the heading's name comes from those items). Unlisted minted ids whose instance lists
  nothing else share one group with a heading that names no instance. Controls mark an unlisted item;
  wording is settled in the UI pass and claims no cause.
- **S-D7 Grouping.** A minted-id control groups its items exactly when they name more than one
  instance (counting the no-instance group as one). Groups are keyed by `providerId`; the instance's
  name is the heading only, so two instances with one name stay apart. `MultiSelectFilter` takes a
  group key separate from its heading. Deleted: `hasMultipleInstances`, `SPANS_INSTANCES_NOTE`,
  `MultiSelectFilter`'s `spanNote` prop, `MediaFilterBar`'s `sources` prop and the Media page's passing
  of it, and the `instanceScoped` flag (on `MediaRule`, the descriptor schema, the five rules, stories
  and test mocks): `dataType === 'instance-ids'` is the one answer to "is this rule instance-scoped".
- **S-D8 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the option-list chip label and `summarizeFilters` read `choiceList`.
  Multi-value chips keep their count. The summary names each chosen value once by its option's label,
  or its own label when unlisted, and marks unlisted values (wording in the UI pass). When the rule's
  options name more than one instance, each listed minted id also carries its instance's name from its
  option. A count is never shown in place of names.

### Docs and conventions (replaces Draft 2)
- `docs/architecture/provider-roles-and-identity.md`: the instance-scoped values section and the client
  paragraph describe the minted-id value, the one gate, grouping from items; the unqualified,
  single-instance-mode and `instanceScoped` text goes.
- `docs/architecture/media-page.md`: a control lists its options and every chosen value, marking the
  unlisted.
- `GLOSSARY.md`: the Filter row's value shape; the MediaRule row loses `instanceScoped`; "minted id" (an
  id and the instance that minted it); "unlisted" (not among the rule's options, whatever the cause;
  unrelated to provider lists).
- `docs/intent/media-edition-model.md`: its reference to the one-instance value or `instanceScoped`
  updated.
- `docs/in_progress/mvp/c23-spec-stale-choices.md`: deleted when this spec is final.

## Closure check

Read against the merged latest sections: S-D1, S-D2, S-D4, S-D5 (Draft 2), S-D3 (Draft 1), S-D6–S-D8
(Draft 3); D2, D4, D5 (Draft 1), D1, D3, D6–D8 (Draft 2); Expected end state and Tests to keep (Draft 2);
Docs (Draft 3); Key files (Draft 1, never replaced).

1. **Closes the problem statement?** Yes. Each named fault has a decision and a deliverable: one-instance
   shape and the unqualified value matching a later instance (S-D1, S-D2, D3; today
   `contract/schemas.ts:43-48`, `server/modules/media/mediaQueryEngine.ts:42-46`); tick drops / untick
   removes the filter (S-D5 `chosenValue`, D1, D2; today `src/components/MediaFilterBar/index.tsx:414-419`);
   deleted value vanishing from the control (S-D6, D6); summary "N selected" (S-D8, D7; today
   `src/lib/utils/filterSummary.ts:23`).
2. **Reverses anything the problem statement relies on?** No.
3. **Moves away from a target statement?** No. Matching stays per copy and per title ("it meets a condition
   when any copy does", belief 3: the engine's `group.some` at `mediaQueryEngine.ts:75-76` is untouched);
   dependencies narrow to named instances, which is belief 7's "a fact about one service's copy depends
   only on that service"; nothing is lost from a condition the owner made (belief 5).
4. **Every design criterion delivered?** Yes: AC1 S-D1; AC2 S-D2/D1/D3; AC3 S-D5/D1/D2; AC4 S-D3/D4; AC5
   S-D1/D5; AC6 S-D4/D5; AC7 S-D6/S-D8/D6/D7; AC8 S-D7/D8; AC9 S-D8/D7; AC10 S-D5/S-D8 (the remaining
   `value.ids` reads at `MediaFilterBar/index.tsx:210,221` count or test emptiness, they match nothing).

Gaps:
- **minor** Docs list misses three docs that describe behaviour this change alters (CLAUDE.md: re-read
  every doc citing a changed file). `docs/architecture/media-query-engine.md:37-38` ("A value naming an
  instance (`providerId` set) is satisfied only by that instance's copy"); `docs/architecture/media-page.md:136-137`
  ("an instance-scoped rule names its instance in a `ProviderId` sibling"), where the spec's edit covers
  only the control; `GLOSSARY.md:151`, the old-name row on `providerId` in the value, which the design's
  "What it makes wrong" names and the Draft 3 glossary list drops.
- **nit** Key files (Draft 1, never replaced) and Expected end state (Draft 2) lag the later decisions.
  Key files omits `contract/media.ts` (`instanceScoped`, `:191`), `src/pages/media/index.page.tsx` (`sources`),
  `tests/mocks/handlers/media.ts`, `server/modules/media/ruleRegistry.ts`'s `MediaRule.instanceScoped` (`:53-57`).
  Draft 3's R2-H3 response says the `sources` prop is in Expected end state, but only S-D7 lists it.
  S-D4's line list leaves out `asContractValue` (`src/lib/mediaUrl.ts:177-184`) and the module doc's
  `ProviderId` sentence (`:20`).
- **nit** S-D7 counts every no-instance unlisted id as one instance; AC8 groups "exactly when they name
  more than one instance, from the items themselves". With no listed options and unlisted ids from two
  gone instances, the items name two instances but S-D7 renders flat. Nothing the owner loses.
- **nit** S-D8 names instances only for listed values. Two unlisted ids with the same number in two
  instances read as "3, 3" in the summary, against AC9's "names each chosen value once" in spirit (the
  owner sees one value twice). Close cousin of the accepted R2-H6.

## Final spec

### Target
- `docs/north-star/purpose.md`, belief 5: "Warden owns only what the owner makes in it: connections,
  conditions, automations and the history of what Warden did. It must never lose these."
- Belief 7: "Destructive actions are the owner's choice, and accountable." A filter widened to an
  instance the owner did not choose makes an action act on titles they never chose.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."

### Problem statement
A tags or profiles filter can name at most one instance (`contract/schemas.ts:43-48`). With more than
one Radarr or Sonarr (each numbers its own tags and profiles from 1), a choice that spans instances is
squeezed into that shape: ticking tag 3 in one instance and tag 5 in another silently drops tag 3; with
three instances, unticking one id can remove the whole filter while other ids stay ticked; a value
stored without an instance matches any instance's id of the same number, including one added later.
The control and the summary also show a chosen value only when it matches a listed option, so a tag
the service deleted vanishes from the control while the filter still applies it, and the summary falls
back to "N selected". The owner loses parts of conditions they made and cannot see or clear others.
Fixed when every chosen tag or profile is stored with the instance that minted it, matches only there,
survives every other edit, and every chosen value shows in its control and the summary, listed or not.

### Design
`docs/in_progress/mvp/c23-design.md`, homes H1–H5 and acceptance criteria 1–10. No data migration:
Warden is unreleased (`CLAUDE.md`, Stored data).

### Decisions
- **S-D1 Minted id.** `MintedIdSchema` in `contract/schemas.ts`: `{ providerId, id }`, both positive
  integers, strict. "An id and the configured instance that minted it." Owns no data. The value of an
  `instance-ids` filter is `MintedIdSchema[]`, at least one, no two entries equal in both fields (the
  one place repeats are refused). `InstanceScopedValueSchema` and `InstanceScopedValue` are deleted;
  `INSTANCE_IDS.value` and the stored codec (`mediaQueryService.ts:95-98`) read the new schema. A row
  in the old shape fails to read (CR10).
- **S-D2 Meeting a copy.** `testOf` (`mediaQueryEngine.ts:37-47`) is the one place a minted-id choice
  meets a copy: for an `instance-ids` filter it passes the rule's predicate the ids chosen in that
  copy's instance (`copy.item._sourceIds.providerId`). The five instance-scoped predicates
  (`ruleRegistry.ts`: tags ×2, quality profile ×2, language profile) take that list of plain ids; an
  empty list fails by their own logic. The type a predicate receives is derived (CR2), not restated.
- **S-D3 Dependencies and readiness.** `catalogDependencies` (`automationExecutor.ts:637-658`) adds one
  catalog dependency per distinct instance an `instance-ids` filter's chosen ids name.
  `instanceFindings` (`filterReadiness.ts:184-201`) returns one `inactive-instance` finding per distinct
  named instance that is not an active source of the content type, none for the others.
- **S-D4 Media URL.** An `instance-ids` filter is one parameter, its chosen ids as `<providerId>:<id>`
  joined by commas, in stored order (`tagIds=2:5,1:3`). The pair parser sits beside `parseIds`
  (`mediaUrl.ts`); unreadable parts are dropped as `parseIds` drops them, and text with no readable pair
  reads as no filter. The `ProviderId` qualifier parameter goes (`mediaUrl.ts:25`, `:134-135`,
  `:223-228`, `:260`).
- **S-D5 One module for choices.** `src/lib/choiceList.ts` (new; pattern `src/lib/multiValueFilter.ts`)
  holds how chosen values meet a rule's options; it owns no data.
  - `choiceList(rule, value)`: "the items a rule's control lists for the owner's choice: its options,
    then each chosen value its options do not list". Each item is the option's value and label, its
    `providerId` and `providerName` when it is a listed minted id, `chosen: boolean`, and
    `unlisted: true` only on a chosen value the options lack. An unlisted minted id carries its
    `providerId` and no `providerName`. A chosen minted id matches the option with the same
    `providerId` and `value`; any other chosen value matches by `value` with `===`. With no rule or no
    option list, nothing is marked unlisted.
  - `optionKey` is `<providerId>:<id>` for a minted-id item; `selectedKeys` is the keys of the chosen
    items, with no matching of its own.
  - `chosenValue(items, ticked)` for an `instance-ids` rule: the minted ids of the ticked keys, or
    undefined when none is ticked. No narrowing, no qualification rule.
  - `src/components/MediaFilterBar/instanceSelection.ts` and its test are removed.
- **S-D6 Unlisted items.** Label: the value itself for strings, the id for ids and numbers. An
  unlisted minted id belongs to its instance's group when the control lists other items of that
  instance (the heading's name comes from those items). Unlisted minted ids whose instance lists
  nothing else share one group with a heading that names no instance. Controls mark an unlisted item;
  wording is settled in the UI pass and claims no cause.
- **S-D7 Grouping.** A minted-id control groups its items exactly when they name more than one
  instance (counting the no-instance group as one). Groups are keyed by `providerId`; the instance's
  name is the heading only, so two instances with one name stay apart. `MultiSelectFilter` takes a
  group key separate from its heading. Deleted: `hasMultipleInstances`, `SPANS_INSTANCES_NOTE`,
  `MultiSelectFilter`'s `spanNote` prop, `MediaFilterBar`'s `sources` prop and the Media page's passing
  of it, and the `instanceScoped` flag (on `MediaRule`, the descriptor schema, the five rules, stories
  and test mocks): `dataType === 'instance-ids'` is the one answer to "is this rule instance-scoped".
- **S-D8 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the option-list chip label and `summarizeFilters` read `choiceList`.
  Multi-value chips keep their count. The summary names each chosen value once by its option's label,
  or its own label when unlisted, and marks unlisted values (wording in the UI pass). When the rule's
  options name more than one instance, each listed minted id also carries its instance's name from its
  option. A count is never shown in place of names.

### Key files
| File | Role |
|---|---|
| `contract/schemas.ts` | modified: `MintedIdSchema`; `INSTANCE_IDS.value`; one-instance value deleted |
| `contract/media.ts` | modified: `instanceScoped` removed from the descriptor |
| `server/modules/media/mediaQueryEngine.ts` | modified: `testOf` hands each copy its instance's chosen ids |
| `server/modules/media/ruleRegistry.ts` | modified: five predicates over plain ids; `instanceScoped` and the deleted type's re-export removed |
| `server/modules/media/index.ts` | modified: re-export of the deleted type removed |
| `server/modules/automations/automationExecutor.ts` | modified: one dependency per named instance |
| `server/modules/media/filterReadiness.ts` | modified: one finding per inactive named instance |
| `server/modules/mediaQueries/mediaQueryService.ts` | modified: stored codec reads the new schema |
| `src/lib/mediaUrl.ts` | modified: pairs in one parameter; qualifier parameter removed |
| `src/lib/choiceList.ts` | new: `choiceList`, `optionKey`, `selectedKeys`, `chosenValue` (pattern `src/lib/multiValueFilter.ts`) |
| `src/components/MediaFilterBar/instanceSelection.ts` | removed |
| `src/components/MediaFilterBar/index.tsx` | modified: controls and chip read `choiceList`; grouping from items; span note and `sources` removed |
| `src/pages/media/index.page.tsx` | modified: stops passing `sources` to the filter bar |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: group key apart from heading; renders an unlisted item, marked; `spanNote` removed |
| `src/components/filters/OptionFilter/index.tsx` | modified: renders an unlisted item, marked |
| `src/lib/utils/filterSummary.ts` | modified: labels through `choiceList`; instance names when several |
| Stories: `MediaFilterBar.stories.tsx`, `MultiSelectFilter.stories.tsx`, `Media.stories.tsx` | modified: new value shape; an unlisted-value story |

### Deliverables
- **D1 (H1, H4; U1)** With two instances that both mint tag 3, ticking tag 3 in one and tag 5 in the
  other keeps both; a copy in the other instance holding its own tag 3 does not match, and a copy in
  the chosen instance holding tag 3 does.
- **D2 (H4; U2)** Unticking a value removes only that value; the filter goes only when nothing is
  ticked, whatever the number of instances.
- **D3 (H2; U1)** An id chosen in one instance never matches another instance's copy holding the same
  number, including an instance configured after the choice.
- **D4 (H3; U1)** A run reads the catalog of every instance its tags and profiles name; readiness
  reports each named instance that is inactive, deleted or of the wrong type, and no other.
- **D5 (H1, H5; U3)** A choice survives a save and a reload of the query, and a round trip through the
  Media URL, unchanged.
- **D6 (H4; U4)** A tag or profile the service deleted, still chosen, shows in its control marked
  unlisted, under its instance when the control lists other options of that instance, and unticking it
  removes it. The same holds for a string no title holds any more and a number option no longer listed;
  an option-list chip with such a value still shows, and clearing it removes the filter.
- **D7 (H4; U4)** A query's summary names every chosen value once, marks unlisted ones, and tells
  same-named values from different instances apart, instead of a count.
- **D8 (H4; U5)** A tags or profiles control groups by instance exactly when its items name more than
  one instance, two instances with the same name in separate groups; no note about spanning instances
  shows.

### Expected end state
One schema states a tags or profiles value; one place in the server meets it to a copy; one client
module matches chosen values to options and turns ticks into a filter value. Gone: the one-instance
value, the qualifier URL parameter, the narrowing selection logic, the span note, the filter bar's
`sources` prop, the `instanceScoped` flag. Tests expected to change: engine, executor, readiness and
query service tests that build `{ providerId?, ids }` values;
`server/__tests__/database/filterInstanceScope.test.ts` cases that read the old shape;
`mediaUrl.test.ts`, `mediaUrlParameters.test.ts`, `filterSummary` tests (count fallback),
`MediaFilterBar.test.tsx`, `MultiSelectFilter.test.tsx` (span note, grouping), `instanceSelection.test.ts`
(removed).

### Tests to keep
- Engine: two instances both mint id 3; chosen in instance 1 only; instance 2's copy holding 3 is not
  met, instance 1's is.
- Summary: two instances' profiles both labelled "4K", both chosen, read apart.
- Control: two instances with the same name group apart.

### Docs and conventions
- `docs/architecture/provider-roles-and-identity.md`: the instance-scoped values section and the client
  paragraph describe the minted-id value, the one gate, grouping from items; the unqualified,
  single-instance-mode and `instanceScoped` text goes.
- `docs/architecture/media-query-engine.md` (around line 37): the gate meets each copy through its own
  instance's chosen ids.
- `docs/architecture/media-page.md`: a control lists its options and every chosen value, marking the
  unlisted; the `ProviderId` sibling parameter sentence (around line 136) describes the pair form.
- `GLOSSARY.md`: the Filter row's value shape; the MediaRule row loses `instanceScoped`; the old-name row
  on `providerId` in the value (around line 151) updated; "minted id" (an id and the instance that
  minted it); "unlisted" (not among the rule's options, whatever the cause; unrelated to provider lists).
- `docs/intent/media-edition-model.md`: its reference to the one-instance value or `instanceScoped`
  updated.
- `docs/in_progress/mvp/c23-spec-stale-choices.md`: deleted.

### Out of scope
- Final wording and look of an unlisted item and of the no-instance heading: the UI pass.
- Warning that a query holds an unlisted value (query health): not asked for.
- A string value containing a comma splitting in two: pre-existing.
- Old Media URLs carrying tags or profiles in the old form: read as no filter.
- A destructive run skipped for a deleted named instance says "has not refreshed yet"
  (`automationExecutor.ts:165-171`) instead of the readiness finding's wording: pre-existing.

### Open questions
- Owner to confirm S-D6: an unlisted tag whose instance lists nothing else goes under a heading that
  names no instance (instead of keeping a lookup of active instances to name it).

## Outcome

Converged after 2 rounds (round 2: no blocker or major; closure check: one minor docs gap, applied
above). Nits left standing: a repeated pair in a hand-edited URL loses the filter; same-named
instances read alike in the summary; two unlisted ids of one number in two instances read "3, 3" in
the summary. One owner confirmation open (S-D6).

## Owner answer (2026-12-13)

S-D6 confirmed as written: an unlisted tag or profile whose instance lists nothing else goes under the
one heading that names no instance. The Final spec has no open questions.
