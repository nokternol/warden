# C22 spec 1 of 2: a rule carries its options and bounds (log)

Append-only spec log for issue #274, root R1. Design: `docs/in_progress/mvp/c22-filter-options.md`
(agreed 2026-12-08). Built before spec 2 (`c22-spec-stale-choices.md`), which reads the options this
spec puts on the descriptor.

## Draft 1

### Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading
  (2026-12-06, #249): a filter carries what the page needs to show it, so a new filter appears with
  no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 6: "A successful answer from a service is its truth, even when empty."

### Problem statement
A served rule does not carry what its control needs (root R1). Its options come from one of 13 named
lookup procedures grouped by service, a fixed enum's options come on the descriptor instead (two
mechanisms for one idea), and the year bounds come with every results page. So the client fetches
13 lists, picks by service, decides by itself which rules to offer (hiding a rule with no values),
flattens movie and series lists for summaries (a series tag can take a movie tag's label, both rules
being keyed `tagIds`), and special-cases title and year by key. A new rule with pickable values
needs the contract, server, client hook and filter bar changed. Fixed when the filter bar and the
filter summary show any rule from its descriptor alone, and a new pickable rule is one registry entry.

### Design
`docs/in_progress/mvp/c22-filter-options.md`, homes H1, H2, H4, H5. This spec does not restate or
change it.

### Decisions
- **S1-D1 Option source on the rule.** `MediaRule` replaces `lookup` with `options`, which is either a
  fixed list or an `OptionSource`: a function from the library copy and the rule's content types to
  options. `OptionSource` is defined as "how a rule reads its pickable values from the copy"; it owns
  no data. Sources are built by three helpers beside the registry: instance lists (`tags`,
  `qualityProfiles`, `languageProfiles`) read from each active instance of the content type's source
  owner, labels kept, unused entries included, `value` the id as a number, tagged with
  `providerId`/`providerName`; distinct record values (genres, network, collection, release groups)
  over copies of the rule's content types; distinct fact values (studio, file container, codecs,
  resolution, labels) over copies of the rule's content types. The reading code moves from
  `media.procedures.ts` (`listOf`, `valuesOf`, `factValues`, the inline `distinct` readers) into the
  helpers; nothing else reads it.
- **S1-D2 One option shape.** Contract `RuleOptionSchema`: `{ value: string | number, label: string,
  providerId?: number, providerName?: string }`. `value` has the type of the filter value: number for
  `instance-ids` and `number` rules, string for `string` and `csv-strings`. `options` is required on
  `number`, `csv-strings` and `instance-ids` descriptors, optional on `string` (absent means free text).
  `requestStatus`'s options become numbers; the filter bar stops converting with `Number(v)`.
- **S1-D3 Bounds.** `MediaRule` gains optional `valueOf(item): number | undefined` for `range` rules.
  When present the registry builds the predicate as `inRange(valueOf(item), value)` (undefined never
  matches), and the rules procedure adds `bounds: { min, max } | null` to the descriptor: the span of
  `valueOf` over copies of the rule's content types, null when none. Year declares
  `valueOf: (item) => item.year >= 1888 ? item.year : undefined`. A range rule without `valueOf`
  carries no `bounds` field.
- **S1-D4 Resolution.** The rules procedure reads the copy once per call and resolves `suppliedFor`,
  `options` and `bounds` from that one read. `toDescriptor(rule, resolved)` takes them and still
  projects through the contract schema; a pickable rule with no options source fails the schema and
  is not served.
- **S1-D5 Placement.** The filter bar places rules by `group`; rules without one render in the top row
  through the same data-type control switch as grouped rules. A no-group `string` rule without
  options renders the search-box look; a `range` rule renders `NumberRangeFilter` on desktop and
  `MobileRangeInputs` on mobile with `bounds` (null shows "Min"/"Max"). `MobileYearInputs` is renamed
  `MobileRangeInputs` and takes a label and bounds.
- **S1-D6 Summary.** `summarizeFilters(filters, rules, contentType)` finds a rule by key and content
  type and labels values from the rule's options; the `lookups` parameter goes.
- **S1-D7 Rules failure.** The Media page's "filter options" failure row goes; a rules failure is
  already reported.

### Key files
| File | Role |
|---|---|
| `contract/media.ts` | modified: `RuleOptionSchema`, `options` on every pickable descriptor, `bounds` on range; `lookup`, both lookup enums, the 13 lookup procedures, `yearRange` removed |
| `server/modules/media/ruleRegistry.ts` | modified: `options` (fixed or source) and `valueOf` on `MediaRule`; `toDescriptor` takes resolved options and bounds |
| `server/modules/media/ruleOptions.ts` | new: the three option-source helpers (pattern: `ruleRegistry.ts` helpers) |
| `server/modules/media/media.rules.procedures.ts` | modified: resolves options and bounds from one copy read |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers, `listOf`, `valuesOf`, `factValues`, `computeYearRange` removed |
| `src/components/MediaFilterBar/index.tsx` | modified: options from the descriptor; no key lookups; `Lookups`, `bySource`, `hasChoices`, `idOptions`, `stringOptions` removed |
| `src/components/filters/MobileRangeInputs/` | renamed from `MobileYearInputs/` |
| `src/lib/utils/filterSummary.ts` | modified: rule by key and content type, labels from options |
| `src/components/QueryRow/index.tsx` | modified: no lookups hook |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/pages/media/index.page.tsx`, `src/lib/mediaPageFetcher.ts`, `src/hooks/useMediaResults.ts`, `src/components/BrowseResults/index.tsx` | modified: no `yearRange`, no lookups |
| `tests/mocks/handlers/media.ts` | modified: rules mock carries options and bounds; lookup handlers removed |

### Deliverables
- **S1-1 (H1; U1)** Every pickable filter offers the options the server sends on its rule; with two
  Radarr or Sonarr instances, each id option names its instance.
- **S1-2 (H1, H5; U2)** A saved series query's summary names its tags from the series instance's tags,
  even when a movie tag has the same id.
- **S1-3 (H1; U3)** A pickable rule whose source holds no values in the library is still served and
  offered in the picker, with an empty option list.
- **S1-4 (H2; U5)** The year control spans the years the library holds across movies and series;
  a title with year below 1888 neither sets the bounds nor matches a year range.
- **S1-5 (H1; U1)** A movie rule's string options come only from movie titles, a series rule's only
  from series titles.
- **S1-6 (H4; U5)** The filter bar shows title and year from their descriptors without naming them.

### Expected end state
- One option mechanism: the rule declares it, the rules procedure resolves it, the descriptor carries
  it. No lookup procedure, lookup enum, lookups hook or `Lookups` type remains.
- Browse pages carry no `yearRange`.
- Tests expected to change: `useMediaLookups.test.tsx` (deleted), lookup and `yearRange` cases in
  `media.handler.pinning.integration.test.ts`, `media.filter.integration.test.ts`,
  `library.copy.integration.test.ts`, `BrowseResults.test.tsx`, `useMovies.test.tsx`,
  `MediaFilterBar.test.tsx` (hidden-when-empty case rewritten to offered-when-empty),
  `filterSummary.test.ts`, the media page tests that mock lookups, `MobileYearInputs.test.tsx`
  (renamed), `asyncStates.test.tsx` and `system.page.test.tsx` where they mock lookups.

### Tests to keep
None yet.

### Docs and conventions
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone.
- `GLOSSARY.md`: the `options` entry replaces `lookup`.
- `docs/architecture/scope-declaration.md` and the fracture ledger: any citation of lookups.
- Delete `docs/in_progress/mvp/c22-filter-options.md` and both C22 spec files when the slice ships.

### Out of scope
- Showing a chosen value no longer among the options: spec 2.
- When the page asks for the rules again after the copy reloads: unchanged.
- Rules declared by providers (`docs/intent/provider-owned-fields.md`).

### Open questions
None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | R1 (H2) | S1-D3 puts the `>= 1888` guard into `valueOf`, and the predicate is built from `valueOf`. That changes year filtering. Today `predicate` is `item.year !== undefined && inRange(item.year, value)` (`ruleRegistry.ts:143`), and the 1888 guard lives only in the bounds code (`media.procedures.ts:35`). After the change, a title with year below 1888 stops matching any year range. S1-4 states this as intended. Nothing in the problem statement asks for a filtering change. It also adds a behaviour to pin with tests and a case for the hazard review. | Filtering and bounds read one value. | Keep the one `valueOf` and have the predicate read it, but make `valueOf` the plain `item.year`. Apply the guard when `bounds` is computed, or drop the guard if the bounds aren't hurt by it. Filtering behaviour then stays as it is and S1-4 loses its "nor matches" clause. If the owner wants the stricter match, say so, because the spec presents it as a side effect. |
| O2 | minor | R1 (S1-D5) | `MobileYearInputs` is renamed `MobileRangeInputs`, gaining a label parameter and bounds. This renames its test, stories and imports for a component that has one range rule (year), and no second range rule in the registry uses bounds. | The mobile range control reads its bounds from the descriptor (U5). | Keep the name `MobileYearInputs` and give it bounds from the descriptor. Rename when a second bounded range rule exists. This removes the rename and the label parameter. The design's H4 does agree the rename, so this is a spec-level cut that the owner can overrule. |
| O3 | minor | R1 (S1-D1) | Three source helpers are specified: instance lists, distinct record values, and distinct fact values. The last two are the same operation, "distinct values over copies of the rule's content types", and differ only in the reader. Today `listOf`, `valuesOf`, `factValues` and the inline `distinct` readers are separate. Spec'ing them as separate helpers keeps that split. | One reading mechanism for option sources. | Specify two helpers: instance lists, and `distinctOf(reader)` over the copies of the rule's content types. A rule passes its record reader or fact reader. |
| O4 | nit | R1 (S1-D2, S1-5) | S1-5 says a movie rule's "string options come only from movie titles". The rules in play (studio, genres, codecs and so on) are distinct values of fields, not titles, so the wording can mislead the builder. S1-D2 also makes `options` optional on `string` for the title rule only, so a `string` rule's text-or-pick behaviour hangs on whether the field is present. | The builder can tell what to build. | Reword S1-5 as "options come only from titles of the rule's own content types". Leave the optional `options` as is. |

Fractures noticed
- `server/modules/media/ruleRegistry.ts:763-774`: `requestStatus` compares `Number(value)` against a numeric fact, so its options are strings today. S1-D2 already removes this on the client side.
- `src/components/MediaFilterBar/index.tsx:445`: a hard-coded `1888` fallback for the year minimum duplicates the server guard. S1-D3 removes it as a side effect.

Nothing else rises above minor. The core design, a single `options` field with server-side resolution from one copy read, deleting the lookup procedures and moving bounds onto the descriptor, is proportionate to R1. No `design` finding and no target conflict or question. The spec is consistent with beliefs 8 and 9.

## Round 1 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | R1 (U3) | yes | yes | Under S1-3 an empty pickable rule appears in the picker, but picking it shows nothing. `MultiSelectFilter` returns `null` when it has no options, so the owner clicks "Tags", nothing appears, and the entry leaves the picker because the rule now counts as visible. That is worse than today, where the rule is simply hidden. The design's U3 says "its control says there are none", but S1-3 only asks for "an empty option list", and spec 2 doesn't cover it either. U3 stays open and the picker gets worse. | `src/components/filters/MultiSelectFilter/index.tsx`: `if (options.length === 0) return null;`. `MediaFilterBar/index.tsx` `handlePick` adds the key to `visibleKeys`, and `pickerEntries` filters out visible rules. Design line 20 (U3). | Extend S1-3: a picked rule with no options renders its control, on desktop and mobile, with a "none in the library" state. `MultiSelectFilter` (and `OptionFilter` if a fixed list can be empty) moves to Key files as modified. Add a test that picks an empty rule and finds its control saying there are none. |
| H2 | blocker | R1 (U5) | yes | yes | The name `valueOf` can't be built as the spec writes it, and a cast around it breaks every range filter. Every object inherits `Object.prototype.valueOf`, so a range rule never lacks it. Typed as optional on `MediaRule`, every rule without it fails `satisfies readonly MediaRule[]` (the inherited `valueOf` returns `Object`, not a number). If a builder casts past that, "when present" is always true: `rule.valueOf(item)` returns the rule object, and `inRange(object, {min:50})` is `true`. Every size, rating or days-ago range would then match every title, which is destructive for automations. A detached call (`items.map(rule.valueOf)`) throws instead and takes down `/api/rules`. | A scratch `tsc --strict` on `interface R { valueOf?: (i)=>number\|undefined }` with `[{key:'size'}] as const satisfies readonly R[]` fails with TS2322: "The types returned by 'valueOf(...)' are incompatible … 'Object' is not assignable to 'number'". In Node, `({}).valueOf !== undefined` is true, `inRange(rule.valueOf(item), {min:50})` is true, and the detached call throws "Cannot convert undefined or null to object". | Definition: "the one number a range rule reads from a title, or undefined when the title holds none; the predicate and the library's span both read it". It interacts with the rule's predicate, the rules procedure's span calculation and the year rule. Rename it, e.g. `numberOf(item)`: grep finds no other use in `server`, `src`, `contract`, `GLOSSARY.md` or `docs/architecture`. |
| H3 | major | R1 | yes | yes | `OptionSource` uses a word the glossary reserves for one meaning, and its three builder helpers have no names. The glossary says "Source" is reserved and `MediaSource` is the one place it is used. The instance-list helper also reads "each active instance of the content type's source owner", so "source" would mean two things in one function. `options` on `MediaRule` would also be either a list or a function, while `options` on the descriptor is always a list: one name for two shapes. | `GLOSSARY.md` rows "A query an automation includes or excludes" ("Source" is reserved for one meaning) and "A provider that owns media \| Source … `MediaSource` is the one place 'source' is used". Spec S1-D1: "Sources are built by three helpers" (unnamed). | Definition: "how a rule reads its pickable values from the library copy, given the content types; owns no data". It interacts with the library copy, the rules procedure, `ruleOptions.ts` and the rule's predicate field. Suggested names: a function type `OptionReader`, a `MediaRule` field `readOptions` (fixed lists stay in `options`, so `options` always means a list), and named helpers, e.g. `instanceListOptions(part)`, `distinctValues(pick)`, `factOptions(field)`. |
| H4 | major | R1 (U5) | yes | no | `bounds` already means the owner's chosen ends of a range across the filter code. The descriptor's `bounds` would mean the span of values the library holds. `MediaFilterBar` would read both `readRangeBound(value,'min')` (the owner's choice) and `rule.bounds.min` (the library's span) in one component. `NumberRangeFilter` already calls the library's span `dataMin`/`dataMax`. The name comes from the design (K2), so it may be a `design` item. | `src/components/MediaFilterBar/index.tsx:230-240` (`readRangeBound`, `rangePatch(…, bound…)`). `src/lib/mediaUrl.ts:58,84-85,144-148` (`bound: 'min'\|'max'` of the URL value). `NumberRangeFilter.test.tsx:43,66,108` ("current bounds" = the owner's choice). `ruleRegistry.ts:106`. `NumberRangeFilter/index.tsx:15-22` (`dataMin`). | Definition: "the lowest and highest value of the rule's number over the library copy's titles of its content types, or null when none holds one; owned by the rules answer". It interacts with the descriptor, `NumberRangeFilter`'s `dataMin`/`dataMax` and `MobileRangeInputs`. Suggested name: `heldRange: { min, max } \| null` (or `dataRange`, to match `dataMin`/`dataMax`). Raise it on the design if it is the design's term. |
| H5 | major | R1 (U5) | yes | no | S1-D5 can be read two ways for mobile, and the two readings lead to different builds. (a) Is it every range rule that renders `MobileRangeInputs` on mobile, or only the no-group ones? Today grouped ranges (size, runtime…) render `NumberRangeFilter` on mobile and write a whole value through `onChange`. The year's mobile inputs write through `onFilterType` with an updater (after a typing pause). (b) Mobile has no "top row": title sits at the top, and year sits in its own section headed "Year Range", placed after the picker. The builder has to guess which inputs, which write path and where no-group rules go. | `MediaFilterBar/index.tsx`: `RuleControl` `case 'range'` renders `NumberRangeFilter` with `onChange` for every grouped rule on both layouts. The mobile year block, placed after `{filterPicker}`, renders `MobileYearInputs` with `onFilterType(yearRule, (current)=>rangePatch(…))`. | State the scope: either all range rules on mobile use `MobileRangeInputs` through the typing-pause path, or only no-group ones do, with the reason. State where no-group rules render in the mobile sheet and what heading they take (`rule.label`, not a fixed "Year Range"). |
| H6 | minor | R1 | yes | no | The plan removes the Queries row's only failure message without replacing it. `QueryRow` shows "Couldn't load filter names, so some filters show a count instead" when lookups fail. Once names come from the rules answer, that flag no longer exists, and `QueryRow`/the automations page ignore the rules error. A rules failure would then leave summaries unnamed and Load disabled, with nothing said. S1-D7 covers only the Media page. | `src/components/QueryRow/index.tsx:29-30,81-85` (`lookups.failed`, and `const { rules } = useMediaRules()` with no error). `src/pages/automations/index.page.tsx:55`. | Add to S1-D7: `QueryRow` shows its note when the rules answer failed. |
| H7 | minor | R1 (U2) | yes | no | S1-D6 adds a second "rule by key and content type" lookup in `filterSummary.ts`. An identical private `ruleFor` already exists in `mediaUrl.ts`. That is two ways of answering one question, which belief 8 calls a defect ("Two ways of answering one question is a defect"). | `src/lib/mediaUrl.ts:96-99` `ruleFor(rules, ruleKey, contentType)`. `src/lib/utils/filterSummary.ts:81` `rules.find((r) => r.key === ruleKey)`. | Export `ruleFor` (or move it beside the descriptor type) and have `summarizeFilters` call it. |
| H8 | minor | R1 | yes | no | String option sources would read a different field from the one the predicate tests. The "distinct record values" helper reads the raw Radarr/Sonarr record (`m.statistics?.releaseGroups`, `m.collection?.name`), while the predicate reads the normalized item (`movie.releaseGroups`, `movie.collectionName`). That copies the mapping in `normalizeMedia` into a second place. The plan's own fix for year (H2: "filtering and bounds read one value") isn't applied to options. They agree today, but they drift silently if normalization ever changes. | `media.procedures.ts` `releaseGroups`/`collectionNames`/`genres`/`networks` read `movieRecords`/`seriesRecords`. `normalizeMedia.ts:34,38` maps those fields onto the item. The predicates are in `ruleRegistry.ts:433-436,486-489`. | Read every copy-held string option from `copy.item`, the field the predicate tests. Record values and fact values then become one helper (`distinctValues(pick)`). |
| H9 | minor | R1 | yes | no | The guard that keeps a rule with no option source unserved could be emptied without anyone noticing. `ruleScope.test.ts` and `ruleRegistry.test.ts` call `toDescriptor(rule, [])`. The new signature makes the builder invent resolved options for every rule. Give every rule `options: []` and certification becomes describable; the easy "fix" is then to drop it from `scope.deferred.rules`. That would serve a filter with no option source, against design H1. The spec says "Tests to keep: None yet". | `server/__tests__/modules/media/ruleScope.test.ts:11`. `server/__tests__/modules/media/ruleRegistry.test.ts:793-799` pins `['certification']`. `contract/scope.ts:53-54`. | State that resolution gives no `options` (undefined, not `[]`) to a rule with no option source. List those two tests under Tests to keep, with the rule they guard. |
| H10 | minor | R1 | yes | no | S1-D2 makes `requestStatus` option values numbers, which makes label matching type-strict. Today the summary and chip compare `o.value === String(value)`, and the predicate uses `Number(value)`, so a stored `"2"` still matches and still shows "Approved". After the change, a saved query holding a string would still filter correctly but show unlabelled (under spec 2, as "no longer in the library"). `OptionFilter` is also typed `T extends string`, so "stops converting with `Number(v)`" has no landing place as written. | `filterSummary.ts` `o.value === String(value)`. `ruleRegistry.ts:774` `Number(value)`. `src/components/filters/OptionFilter/index.tsx:29-46` `<T extends string>`. `FilterValueSchema` accepts string or number (`contract/schemas.ts:51-57`). | Say where number values are normalized when read (e.g. by the rule's data type at the summary and control) and that `OptionFilter` becomes generic over `string \| number`, or keep the conversion in one named place. |
| H11 | minor | R1 (U5) | yes | no | S1-6 can pass while the bar still names `title`. The active-condition loop skips `rule.key === 'title'` and pushes its own quoted chip from `titleRule`. "Shows title and year from their descriptors without naming them" can't be observed by a test, so this second path would survive. | `MediaFilterBar/index.tsx`, active conditions: `const titleValue = titleRule && …`, and `if (rule.key === 'title' \|\| seenKeys…) continue;`. | Make S1-6 observable: a no-group rule with any key (e.g. `foo`) renders in the top row with its data-type control, and its chip comes from the same `conditionLabel` path as every other rule. Remove the title chip special case. |
| H12 | minor | R1 | no | no | The year span leaves the browse page and moves to the rules answer, which carries no `libraryVersion` or refresh records. The span shown no longer comes from the same copy load, or carries the same freshness stamp, as the results. Belief 6: "Everything Warden shows or uses says how current it is." The design puts when the rules answer is re-asked out of scope. Options had the same gap before this change. | `media.procedures.ts` `browse()` computes `yearRange` beside `records`/`libraryVersion` from one `contentOf`. `contract/media.ts` `rules` output has no version. | Record it for the out-of-scope follow-up ("when the page asks for the rules again"). Nothing to do in this change. |

Fractures noticed:
- `src/components/MediaFilterBar/index.tsx:222-224`: `filterValueOf` reads a shared rule's value only from `rule.contentTypes[0]`'s filters, and `useMediaView.ts` `settingFilter` does the same.
- `server/modules/media/ruleRegistry.ts:57-59` / `contract/media.ts`: `certification` is deferred only for lack of an option list, though `item.certification` would feed a distinct-values reader like genres.
- `src/components/MediaFilterBar/index.tsx:189-196`: whether to group by instance comes from `sources` (`hasMultipleInstances`), while each option already carries its `providerId`, so there are two answers to "how many instances".

## Round 1 · Proof

- **H1** holds: `MultiSelectFilter/index.tsx:88` `if (options.length === 0) return null;`. A picked empty rule renders nothing.
- **H2** holds: every object inherits `Object.prototype.valueOf` (language fact; reviewer's `tsc --strict` scratch fails TS2322 on an optional `valueOf` field). The name is unbuildable; this changes a design term (design H2).
- **H3** holds: `GLOSSARY.md:28` reserves "source" for the `MediaSource` role. `OptionSource` would give it a second meaning.
- **H4** holds by reading: `readRangeBound`/`rangePatch` (`MediaFilterBar/index.tsx:226-240`) use "bound" for the owner's chosen ends; `NumberRangeFilter` calls the library span `dataMin`/`dataMax`. This changes a design term (design K2, H2).
- **H5** holds: grouped ranges render `NumberRangeFilter` on both layouts; year on mobile renders `MobileYearInputs` under a fixed "Year Range" heading (`index.tsx:853-866`), written through the typing path. Design H4 says no-group rules use "the same data-type controls as grouped rules" but then names a different mobile control for ranges: the design is ambiguous here; taken back to the owner.
- **H6** holds: `QueryRow/index.tsx:29-30` reads `lookups.failed` for its note and ignores the rules error.
- **H7** holds: `mediaUrl.ts` has a private `ruleFor(rules, ruleKey, contentType)`.
- **H8** holds: predicates read `item.genres`/`item.studio` (`ruleRegistry.ts:370,382`); the lookup handlers read raw records for genres, networks, collections and release groups (`media.procedures.ts:204-225`).
- **H9** holds by reading: `ruleRegistry.test.ts` pins the undescribable set to `['certification']`; giving every rule `options: []` would empty it.
- **H10** holds: `OptionFilter` is `<T extends string>`; chip and summary match `o.value === String(value)`.
- **H11** holds: the active-conditions loop skips `rule.key === 'title'` and builds the title chip separately.
- **O1** rests on intent: whether a pre-1888 year should match a year range. The guard exists to drop placeholder years (0 and similar) from the span; such a year is not a real year, so not matching is correct. Kept; stated as intended.
- **O2** depends on the owner's answer to H5.
- **O3** holds; merged with H8 into one distinct-values helper over the normalized item.

## Draft 2

### Responses to round 1
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | S1-3 now requires the picked empty rule's control to render and say there are none, on desktop and mobile; `MultiSelectFilter` and `OptionFilter` added to Key files. | Proof H1 |
| H2 | `valueOf` renamed `numberOf` (design amended). | Proof H2; owner agreed the amendment 2026-12-08 |
| H3 | Fixed lists stay in `options`; a copy-read list is `readOptions: OptionReader`; helpers named `instanceListOptions` and `distinctValues`. | Proof H3; design amended |
| H4 | Descriptor field renamed `heldRange` (design amended). | Proof H4 |
| H5 | Every range on mobile renders `MobileRangeInputs` through the typing path; no-group rules sit at the top of the mobile sheet, each under its own label. | Owner's answer 2026-12-08 |
| H6 | S1-D7 extended: `QueryRow` shows its note when the rules answer failed. | Proof H6 |
| H7 | `ruleFor` moves out of `mediaUrl.ts` beside the descriptor helpers and is the one lookup; the summary calls it. | Proof H7 |
| H8 | String options read the normalized `copy.item` field the predicate tests, through one `distinctValues(pick)`. | Proof H8 |
| H9 | Resolution gives no `options` to a pickable rule with neither `options` nor `readOptions`; the two certification tests listed under Tests to keep. | Proof H9 |
| H10 | `OptionFilter` becomes generic over `string \| number`; a number rule's held value is read with `Number()` where it is matched (one helper, `heldNumber`, in spec 1; spec 2 moves matching into one function). | Proof H10 |
| H11 | S1-6 made observable with an arbitrary no-group key; the title chip special case goes. | Proof H11 |
| H12 | Out of scope, recorded below. | Reviewer marked out of scope |
| O1 | Kept: a year below 1888 is a placeholder, not a year, so it neither sets the span nor matches. | Proof O1 |
| O2 | Superseded: the owner chose one mobile range control for every range, so the rename stands. | Owner's answer 2026-12-08 |
| O3 | Done with H8: two helpers. | Proof O3 |
| O4 | S1-5 reworded. | — |

### Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading
  (2026-12-06, #249): a filter carries what the page needs to show it, so a new filter appears with
  no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 6: "A successful answer from a service is its truth, even when empty."

### Problem statement
A served rule does not carry what its control needs (root R1). Its options come from one of 13 named
lookup procedures grouped by service, a fixed enum's options come on the descriptor instead (two
mechanisms for one idea), and the year bounds come with every results page. So the client fetches
13 lists, picks by service, decides by itself which rules to offer (hiding a rule with no values),
flattens movie and series lists for summaries (a series tag can take a movie tag's label, both rules
being keyed `tagIds`), and special-cases title and year by key. A new rule with pickable values
needs the contract, server, client hook and filter bar changed. Fixed when the filter bar and the
filter summary show any rule from its descriptor alone, and a new pickable rule is one registry entry.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its 2026-12-08 amendments), homes H1, H2, H4, H5.

### Decisions
- **S1-D1 Options on the rule.** `MediaRule` keeps `options` for a fixed list and gains
  `readOptions?: OptionReader`; `lookup` goes. `OptionReader` is "how a rule reads its pickable values
  from the library copy, given its content types"; it owns no data. Two helpers in
  `server/modules/media/ruleOptions.ts` build readers:
  - `instanceListOptions(part)`: each active instance of the content type's owning provider type, its
    stored list `part` (`tags`, `qualityProfiles`, `languageProfiles`), labels kept, unused entries
    included, `value` the id as a number, tagged `providerId`/`providerName`.
  - `distinctValues(pick)`: the distinct non-empty strings `pick(copy.item)` gives over copies of the
    rule's content types, sorted; array values contribute each element. `pick` reads the same
    normalized field the predicate tests.
  The reading code in `media.procedures.ts` (`listOf`, `valuesOf`, `factValues`, the inline
  `distinct` readers) is removed.
- **S1-D2 One option shape.** Contract `RuleOptionSchema`: `{ value: string | number, label: string,
  providerId?: number, providerName?: string }`. `value` has the type of the filter value: number for
  `instance-ids` and `number` rules, string for `string` and `csv-strings`. `options` is required on
  `number`, `csv-strings` and `instance-ids` descriptors, optional on `string` (absent means free
  text). `requestStatus`'s options become numbers. `OptionFilter` becomes generic over
  `string | number`, so the filter bar stops converting with `Number(v)`. A held number-rule value is
  read through one helper, `heldNumber(value)`, wherever it is matched to an option, so a saved
  `"2"` still matches `2`.
- **S1-D3 Held range.** `MediaRule` gains optional `numberOf(item): number | undefined` for `range`
  rules. When present, the registry builds the predicate as `inRange(numberOf(item), value)`
  (undefined never matches), and the rules procedure adds `heldRange: { min, max } | null` to the
  descriptor: the span of `numberOf` over copies of the rule's content types, null when none. Year
  declares `numberOf: (item) => (item.year !== undefined && item.year >= 1888 ? item.year : undefined)`:
  a year below 1888 is a placeholder, so it neither sets the span nor matches. A range rule without
  `numberOf` carries no `heldRange`.
- **S1-D4 Resolution.** The rules procedure reads the copy once per call and resolves `suppliedFor`,
  `options` (fixed, or from `readOptions`) and `heldRange` from that one read.
  `toDescriptor(rule, resolved)` projects through the contract schema. A pickable rule with neither
  `options` nor `readOptions` resolves to no `options` (undefined, not `[]`), fails the schema and is
  not served.
- **S1-D5 Placement.** The filter bar places rules by `group`. Rules without one render first: on
  desktop in the top row, on mobile at the top of the sheet, each under its own `label` (no fixed
  "Year Range" heading). They use the same data-type control switch as grouped rules. A no-group
  `string` rule without options keeps the search-box look. Every `range` rule renders
  `NumberRangeFilter` on desktop and `MobileRangeInputs` on mobile, both with `heldRange` (null shows
  "Min"/"Max"); on mobile it writes through the typing path (`onType`), as year does today.
  `MobileYearInputs` is renamed `MobileRangeInputs` and takes a label and the held range. The active
  conditions list builds every chip, title's included, through `conditionLabel`.
- **S1-D6 Summary.** `summarizeFilters(filters, rules, contentType)` finds a rule through `ruleFor(rules,
  key, contentType)`, moved from `mediaUrl.ts` to `src/lib/ruleFor.ts` and shared by both, and labels
  values from the rule's options. The `lookups` parameter goes.
- **S1-D7 Rules failure.** The Media page's "filter options" failure row goes; a rules failure is
  already reported there. `QueryRow` shows its "couldn't load filter names" note when the rules
  answer failed.

### Key files
| File | Role |
|---|---|
| `contract/media.ts` | modified: `RuleOptionSchema`, `options` on every pickable descriptor, `heldRange` on range; `lookup`, both lookup enums, the 13 lookup procedures, `yearRange` removed |
| `server/modules/media/ruleRegistry.ts` | modified: `readOptions` and `numberOf` on `MediaRule`; year declares `numberOf`; `toDescriptor` takes resolved options and held range |
| `server/modules/media/ruleOptions.ts` | new: `OptionReader`, `instanceListOptions`, `distinctValues` (pattern: helpers in `ruleRegistry.ts`) |
| `server/modules/media/media.rules.procedures.ts` | modified: resolves options and held range from one copy read |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers, `listOf`, `valuesOf`, `factValues`, `computeYearRange` removed |
| `src/components/MediaFilterBar/index.tsx` | modified: options from the descriptor; no key lookups; `Lookups`, `bySource`, `hasChoices`, `idOptions`, `stringOptions`, the title chip special case removed |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders with no options, saying there are none |
| `src/components/filters/OptionFilter/index.tsx` | modified: generic over `string \| number`; renders with no options, saying there are none |
| `src/components/filters/MobileRangeInputs/` | renamed from `MobileYearInputs/`; label and held range |
| `src/lib/ruleFor.ts` | new: `ruleFor` moved from `src/lib/mediaUrl.ts` |
| `src/lib/utils/filterSummary.ts` | modified: rule through `ruleFor`, labels from options |
| `src/components/QueryRow/index.tsx` | modified: no lookups hook; note on rules failure |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/pages/media/index.page.tsx`, `src/lib/mediaPageFetcher.ts`, `src/hooks/useMediaResults.ts`, `src/components/BrowseResults/index.tsx` | modified: no `yearRange`, no lookups |
| `tests/mocks/handlers/media.ts` | modified: rules mock carries options and held range; lookup handlers removed |

### Deliverables
- **S1-1 (H1; U1)** Every pickable filter offers the options the server sends on its rule; with two
  Radarr or Sonarr instances, each id option names its instance.
- **S1-2 (H1, H5; U2)** A saved series query's summary names its tags from the series instance's tags,
  even when a movie tag has the same id.
- **S1-3 (H1, H4; U3)** A pickable rule whose reader finds no values is still served and offered; picked,
  its control shows on desktop and mobile and says there are none.
- **S1-4 (H2; U5)** The year control spans the years the library holds across movies and series;
  a year below 1888 neither sets the span nor matches a year range.
- **S1-5 (H1; U1)** A rule's copy-read options come only from titles of the rule's own content types.
- **S1-6 (H4; U5)** A rule with no group, whatever its key, renders first with its data-type control on
  desktop and mobile, and its chip comes from the same path as every other rule's.
- **S1-7 (H4; U5)** Every range filter on mobile uses the From/To inputs, bounded by its held range
  when it has one.

### Expected end state
- One option mechanism: the rule declares it, the rules procedure resolves it, the descriptor carries
  it. No lookup procedure, lookup enum, lookups hook or `Lookups` type remains; nothing in the client
  names a rule key.
- Browse pages carry no `yearRange`.
- Tests expected to change: `useMediaLookups.test.tsx` (deleted), lookup and `yearRange` cases in
  `media.handler.pinning.integration.test.ts`, `media.filter.integration.test.ts`,
  `library.copy.integration.test.ts`, `BrowseResults.test.tsx`, `useMovies.test.tsx`,
  `MediaFilterBar.test.tsx` (hidden-when-empty case rewritten to offered-when-empty),
  `filterSummary.test.ts`, the media page tests that mock lookups, `MobileYearInputs.test.tsx`
  (renamed), `asyncStates.test.tsx` and `system.page.test.tsx` where they mock lookups.

### Tests to keep
- `server/__tests__/modules/media/ruleRegistry.test.ts` (undescribable rules are exactly
  `['certification']`) and `server/__tests__/modules/media/ruleScope.test.ts`: they guard that a
  pickable rule with no reader is not served. Update their `toDescriptor` calls; never satisfy them by
  giving a rule an empty list.

### Docs and conventions
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone; one
  range control per layout.
- `GLOSSARY.md`: the `options` entry replaces `lookup`; add `heldRange` and `readOptions`.
- `docs/architecture/scope-declaration.md` and the fracture ledger: any citation of lookups.
- Delete `docs/in_progress/mvp/c22-filter-options.md` and both C22 spec files when the slice ships.

### Out of scope
- Showing a chosen value not among the options: spec 2.
- When the page asks for the rules again after the copy reloads, and the held range carrying the
  copy's freshness (round 1 H12): unchanged.
- Rules declared by providers (`docs/intent/provider-owned-fields.md`).

### Open questions
None.

## Round 2 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O5 | nit | R1 (S1-D2) | The new `heldNumber(value)` helper is a one-line `Number()` wrapper. Spec 1 introduces it and spec 2 moves matching into one function, so it can end up as a second name for one step. The only call site today is `MediaFilterBar/index.tsx:363`. | A saved `"2"` still matches option `2`. | Write the `Number()` coercion inside the single matching function that spec 2 creates, and don't export a helper from spec 1. If spec 1 needs it alone, keep it private beside `OptionFilter`. |
| O6 | nit | R1 (S1-D6) | `ruleFor` moves into a new `src/lib/ruleFor.ts`. It is a 5-line function, currently unexported at `src/lib/mediaUrl.ts:98`. | The summary and the URL code share one rule lookup (belief 8). | Export it from `mediaUrl.ts` and import it in `filterSummary.ts`. The one lookup stays and no file is added. The new file is justified only if importing the URL module into the summary creates a cycle or dependency-cruiser breaks. |
| O7 | nit | R1 (S1-D1) | The new `ruleOptions.ts` holds only two helpers and the `OptionReader` type. The first review pointed to `ruleRegistry.ts` as the existing home for helpers. | One home for option readers. | Put them in `ruleRegistry.ts` unless that file's size is the reason for the split. The spec gives no such reason. |

Nothing rises above nit.

- The round 1 over-engineering items are resolved. O1 is kept with a reason. O2 is overruled by the owner's answer. O3 is done. O4 was reworded.
- The mechanism is proportionate to R1: one `options` field, one copy read, and a deleted lookup layer.
- No `design` finding, no target blocker, no target question. The spec agrees with beliefs 8 and 9.

Fractures noticed: none new. The earlier ones still stand: the `Number(value)` on `requestStatus` at `server/modules/media/ruleRegistry.ts:763-774`, and the hard-coded `1888` fallback at `src/components/MediaFilterBar/index.tsx:445`. Both are removed by this slice.

## Round 2 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | R1 (S1-D2; U2) | yes | yes | `heldNumber(value)` has no work to do, has no home, and its name gives "held" a second meaning. **Definition:** "the owner's number-rule value read as a number". It owns no data. It interacts with `OptionFilter`'s value, `conditionLabel`, `summarizeFilters` and spec 2's `choiceOptions`. **No work:** a number rule's value is already a number at every point where it enters the client. Saved queries are coerced on every read, the URL is parsed as a number, and the bar writes `Number(v)`. Round 1 H10 assumed a saved `"2"` could reach the client; it can't. **No home:** no file in Key files holds it, so the builder has to guess where it lives and whether spec 2 imports it. **Name:** in `heldRange`, "held" means what the library's titles hold. Here it means what the owner's filter holds. Grep finds no existing use of the name. | `server/modules/mediaQueries/mediaQueryService.ts:50-53` (`if (dataType === 'number') return Number(raw)`) and `:101-104` (applied to every stored value on `list()`). `src/lib/mediaUrl.ts:29-30` (`URL_VALUE.number: UrlNumber`). `src/components/MediaFilterBar/index.tsx:368` (`Number(v)`). Spec 2 S2-D1 cites `heldNumber`. | Drop `heldNumber`. Match a number rule's value to its options with `===`. In Tests to keep, name the existing case showing that a saved number-rule value comes back as a number, so the assumption is pinned. Tell spec 2 that S2-D1 loses the reference. |
| H2 | minor | R1 (design K2 vs K3/D4) | partly (the design term) | no | `design`: "held" now means two things in C22. `heldRange` (amended design K2) is the span the library's titles hold. Design D4 ("a held id"), K3 ("the values a filter holds") and spec 2 throughout ("held value") use "held" for the owner's choice. One component will read both: the range control takes `heldRange` beside the owner's held bounds. This is the same kind of clash round 1 H4 fixed for "bounds". Grep finds no existing `heldRange`. | Design K2 and H2 against design D4 and K3. `c22-spec-stale-choices.md` Draft 2, S2-D1, S2-D2 and S2-D4. `MediaFilterBar/index.tsx:230` (`readRangeBound`, the owner's ends). | Keep `heldRange`, which the owner agreed. On the design, ask that the owner's side say "chosen" (K3's own word, and D1's "chosen value") in place of "held" in D4 and spec 2. If the owner prefers, rename the library side instead (`dataRange`, matching `NumberRangeFilter`'s `dataMin`/`dataMax`). |
| H3 | minor | R1 (S1-D2, D3) | yes | no | One `RuleOptionSchema` with `value: string \| number` and optional `providerId`/`providerName` doesn't enforce what S1-D2 promises ("value has the type of the filter value"). It also doesn't require the instance an id option needs. If a reader serves an id as `"5"`, or leaves out `providerId`, it still passes the contract. The id control then fails silently: the option never shows as selected, and options no longer stay apart by instance (D3). The client also has to cast `value` to a number to build an `InstanceOption`, and the cast hides the fault. | `src/components/MediaFilterBar/instanceSelection.ts:13-21` (`ids.includes(o.id)` with `===`, and the `providerId` match). `contract/schemas.ts:43-48` (ids are positive integers). `index.tsx:161-167` (`InstanceOption` needs `id: number`, `providerId`, `providerName`). | Give each pickable variant its own option schema: `instance-ids` gets `{ value: int positive, label, providerId, providerName }` with every field required; `number` gets `{ value: number, label }`; `string` and `csv-strings` get `{ value: string, label }`. The types then follow the data type and the client needs no casts. |
| H4 | minor | R1 (S1-D4) | yes | no | A fault in one option entry silently removes the whole rule. S1-D4 lets the one `safeParse` in `toDescriptor` decide "not served" for a rule with no option source, a fixed property of the registry. That same check now also validates the options read from the copy at runtime. The stored lists are cast from JSON, not validated. One entry with a null or missing label makes the whole rule fail the schema and drop out of `/api/rules`, with no error. Saved queries using it then say "Uses a filter that is no longer available", and the Media URL drops its parameter. Today the same fault fails the lookup procedure's output validation, and the page shows a "filter options" error. | `server/modules/providers/providerLists.ts:16` (`JSON.parse(row.data) as ProviderListsData`). `ruleRegistry.ts:79-85` (`safeParse`, which gives `undefined` on failure). `QueryRow/index.tsx:33,84-87`. `mediaUrl.ts:123-125` (a parameter with no rule is skipped). | Decide "not served" only from the declaration (neither `options` nor `readOptions`). Make each reader emit only valid entries: it skips entries whose id is not a positive integer or whose label is not a non-empty string. Add a test that a malformed stored tag leaves `tagIds` served with the other tags. |
| H5 | minor | R1 (S1-D5, S1-7) | yes | no | Moving every range on mobile to the typing path breaks returning a picked range to the picker when it is cleared. The two inputs need a per-bound updater (`FilterChange` as a function), because each edits one bound of the newest address, as year does today. `RuleControl`'s `onType` takes only a value. `handleRuleType` passes what it gets to `returnToPoolIfCleared`, which acts only on `value === undefined`. With an updater, a picked size or runtime range whose bounds are both cleared on mobile stays shown and empty. Today `NumberRangeFilter`'s Clear sends `undefined` and the rule goes back to the picker. | `MediaFilterBar/index.tsx:310` (`onType: (value: FilterValue \| undefined) => void`), `:464-481` (`returnToPoolIfCleared` and `handleRuleType`), `:858-866` (year's updater, `rangePatch`). `src/hooks/useMediaView.ts:11-14` (`FilterChange`). | State that `onType` carries a `FilterChange`. State that a picked range whose two bounds are cleared goes back to the picker on mobile as on desktop, decided from the value that results, not from the change passed. Add one test. |
| H6 | minor | R1 (S1-7; U5) | yes | no | "Bounded by its held range" can be read as limiting what the owner can type. Today the library's span is only a placeholder. If the builder clamps the inputs (`min`/`max` attributes or clamping code), the owner can't set a bound outside what the library holds now, such as next year for upcoming titles or a size an automation should catch later. That would change saved conditions without telling the owner. | `src/components/filters/MobileYearInputs/index.tsx` (`placeholder={String(globalMin)}`, no `min`/`max`). `NumberRangeFilter/index.tsx` (`fromPlaceholder = dataMin ?? 'Min'`). | Reword S1-7 and S1-D5: the held range shows as the inputs' placeholders on both layouts and never limits what can be entered. |
| H7 | minor | R1 (S1-1, S1-3) | yes (spec 1 wording); design D1 part out of scope (spec 2) | no | "Offered" already has one meaning. GLOSSARY makes **offered / deferred** the canonical name for whether a rule can be reached by scope, and the rules procedure filters by `isOfferedRule`. S1-3's "still served and offered" means "listed in the filter picker". A rule with no values is offered in the glossary's sense either way, so a builder or test writer can read S1-3 as a scope assertion. Design D1's "not offered" (spec 2's root) has the same clash. | `GLOSSARY.md:124` ("Whether a provider type, rule, task … can be reached \| **offered / deferred**"). `contract/scope.ts:85` (`isOfferedRule`). `server/modules/media/media.rules.procedures.ts:28`. | S1-1: "every pickable filter lists the options…". S1-3: "…is still served and listed in the filter picker". On the design (spec 2's root), raise "not offered" against the glossary term and propose e.g. "not among its options". |
| H8 | minor | R1 | yes | no | `design` (target cost). The north star says: "neither the owner's browser nor the server carries more work or memory than what the owner is looking at needs". Every rules answer now carries every rule's full option list. That includes release groups and collection names, which grow with the library. Consumers that need only keys and labels receive all of it: the queries and automations lists (`QueryRow`, which until now fetched only tags and profiles) and `useMediaView`. The server also resolves every list on each rules call. The sizes are likely tens of KB, so this is not a blocker, but the spec doesn't mention the cost. | `src/hooks/useMediaLookups.ts:9-22` (`useFilterSummaryLookups`: tags and profiles only). `QueryRow/index.tsx:29`. `src/pages/automations/index.page.tsx:55`. `useMediaView.ts:31`. | Record the cost in the spec's Out of scope as accepted, with the owner's agreement. Otherwise raise it on the design: whether options ride on the rules answer or are read per rule when a control opens. |
| H9 | minor | R1 | yes | no | Several things that go stale are not listed. (a) `docs/architecture/api-contract.md:90` describes "provider lookup entries" as loose provider records. (b) The contract row doesn't remove `MediaTagSchema`, `MediaProfileSchema`, `MediaTag` and `MediaProfile`. The design says to remove them if unread, and after this change nothing reads them. (c) `contract/scope.ts:53` defers certification as "a multi-value rule with no lookup". (d) GLOSSARY's "Deprecated names" table needs `lookup`, `useMediaLookups`, `yearRange` and `MobileYearInputs`. (e) Stories that declare `lookup:` are missing from Key files, and the S1-3 empty state and `MobileRangeInputs` need story states under CLAUDE.md's "Ladle story first". | `contract/media.ts:156-157,331-332`. `src/pages/media/Media.stories.tsx:75,84,93,132,141,150,173`. `src/components/MediaFilterBar/MediaFilterBar.stories.tsx`. `GLOSSARY.md:130`. | Add (a) to (d) to Docs and conventions and to the contract row, and (e) to Key files. |
| H10 | nit | R1 (S1-D6) | yes | no | Naming check for `ruleFor` and `src/lib/ruleFor.ts`. **Definition:** "the served descriptor a filter of a content type is read by". It owns no data. It interacts with `mediaUrlFor`, `canOpenInMedia` and `summarizeFilters`. The server's `getRule(key, contentType)` does the same job over `MediaRule` under another name. A file named after a function with a preposition also breaks `src/lib`'s noun-named modules. | `server/modules/media/ruleRegistry.ts:827`. `src/lib/mediaUrl.ts:98`. `ls src/lib` (`addressBar.ts`, `mediaUrl.ts`, `multiValueFilter.ts`, `pagedResult.ts` …). | Put it in a noun module (e.g. `src/lib/servedRules.ts`), or keep the name and note the `getRule` pair in the fracture ledger. |
| H11 | nit | R1 | yes | no | The other new names pass. `OptionReader`, `readOptions`, `instanceListOptions(part)` (typed as `keyof ProviderListsData`, it would also accept `rootFolders`, which has neither `label` nor `name`), `distinctValues(pick)`, `numberOf`, `RuleOptionSchema`, `ruleOptions.ts`, `MobileRangeInputs`. Grep finds none of them in use. | `grep -rnw` for each name; `server/modules/providers/providerLists.ts:6-11`. | Narrow `part` to the labelled lists (`'tags' \| 'qualityProfiles' \| 'languageProfiles'`). |

Fractures noticed
- `server/modules/media/media.procedures.ts:233-236`: `sources` reads `providerSettingsService.list()`, while option readers read `library.providers` from the copy. Two answers to "which instances are active", against belief 4 ("Every part of Warden answers from it").
- `server/modules/mediaQueries/mediaQueryService.ts:50-53` (`coerceValue`) and `src/lib/mediaUrl.ts:29-33` (`URL_VALUE`): two readers of a filter value's shape by data type.
- `contract/scope.ts:53`: certification is deferred only for lack of an option source; a `distinctValues` reader over `item.certification` would serve it.

## Round 2 · Proof

- **H1** holds: `mediaQueryService.ts:50-53` coerces a number rule's stored value with `Number(raw)` on every `list()` (`:99-104`); the URL parses numbers; the bar writes numbers. `heldNumber` is dropped.
- **H3** holds by reading: one optional-field option schema cannot require `providerId` on id options.
- **H4** holds: `providerLists.ts:16` casts stored lists from JSON unvalidated; `toDescriptor`'s `safeParse` returns undefined on any failure.
- **H5** holds by reading: `onType` takes a value; `returnToPoolIfCleared` checks `value === undefined`.
- **H6** holds: today's span is a placeholder only (`MobileYearInputs`, `NumberRangeFilter`).
- **H7** holds: `GLOSSARY.md:35` defines offered/deferred by scope.
- **H8** rests on intent: the cost against the north star's "fast and light" constraint is the owner's call.
- **H2**, **H9**, **H10**, **H11** hold by reading.
- **O5** agrees with H1. **O6** holds: export `ruleFor` from `mediaUrl.ts` instead of a new file (H10's naming point falls away). **O7** holds: helpers go in `ruleRegistry.ts`.

## Draft 3

### Responses to round 2
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | `heldNumber` dropped; a number rule's value is matched to its options with `===`. No existing test pins that a saved number-rule value comes back as a number, so S1-D2 adds one. | Proof H1 (`mediaQueryService.ts:50-53`; grep of its test file finds no number case) |
| H2 | Design amended: the owner's side says "chosen", the library's says "held" (`heldRange`). | Design amendment |
| H3 | One option schema per pickable data type; id options require `providerId` and `providerName`. | Proof H3 |
| H4 | "Not served" is decided from the declaration only; readers emit only valid entries. Test named. | Proof H4 |
| H5 | `onType` carries a `FilterChange`; a picked range cleared on mobile returns to the picker, judged from the resulting value. Test named. | Proof H5 |
| H6 | The held range is the inputs' placeholder on both layouts and never limits what can be entered. | Proof H6 |
| H7 | "Listed" replaces "offered" in S1-1 and S1-3; design D1 says "unlisted". | Proof H7; design amendment |
| H8 | Accepted by the owner 2026-12-08; recorded in the design's Accepted cost and in Out of scope. | Owner's answer |
| H9 | (a)–(d) added to Docs and the contract row; (e) stories added to Key files. | Proof H9 |
| H10 | `ruleFor` is exported from `mediaUrl.ts` (O6); no new file. | O6 |
| H11 | `instanceListOptions`'s `part` narrowed to the labelled lists. | Proof H11 |
| O5 | Same as H1. | — |
| O6 | Done. | — |
| O7 | `OptionReader` and the two helpers live in `ruleRegistry.ts`. | — |

### Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading
  (2026-12-06, #249): a filter carries what the page needs to show it, so a new filter appears with
  no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 6: "A successful answer from a service is its truth, even when empty."

### Problem statement
A served rule does not carry what its control needs (root R1). Its options come from one of 13 named
lookup procedures grouped by service, a fixed enum's options come on the descriptor instead (two
mechanisms for one idea), and the year bounds come with every results page. So the client fetches
13 lists, picks by service, decides by itself which rules to offer (hiding a rule with no values),
flattens movie and series lists for summaries (a series tag can take a movie tag's label, both rules
being keyed `tagIds`), and special-cases title and year by key. A new rule with pickable values
needs the contract, server, client hook and filter bar changed. Fixed when the filter bar and the
filter summary show any rule from its descriptor alone, and a new pickable rule is one registry entry.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its amendments and accepted cost), homes H1, H2,
H4, H5.

### Decisions
- **S1-D1 Options on the rule.** `MediaRule` keeps `options` for a fixed list and gains
  `readOptions?: OptionReader`; `lookup` goes. `OptionReader` is "how a rule reads its options from
  the library copy, given its content types"; it owns no data. Two helpers in `ruleRegistry.ts` build
  readers:
  - `instanceListOptions(part)`, `part` one of `'tags' | 'qualityProfiles' | 'languageProfiles'`: each
    active instance of the content type's owning provider type, its stored list `part`, labels kept,
    unused entries included, `value` the id, tagged `providerId`/`providerName`.
  - `distinctValues(pick)`: the distinct non-empty strings `pick(copy.item)` gives over copies of the
    rule's content types, sorted; array values contribute each element. `pick` reads the same
    normalized field the predicate tests.
  Readers emit only valid entries: an id that is not a positive integer, or a label that is not a
  non-empty string, is skipped, so one bad stored entry never removes a rule. The reading code in
  `media.procedures.ts` (`listOf`, `valuesOf`, `factValues`, the inline `distinct` readers) is removed.
- **S1-D2 Option shapes.** One option schema per pickable data type, each `{ value, label }` with
  `value` of the filter value's type: `instance-ids` → `{ value: positive int, label, providerId,
  providerName }`, all required; `number` → `{ value: number, label }`; `string` and `csv-strings` →
  `{ value: string, label }`. `options` is required on `number`, `csv-strings` and `instance-ids`
  descriptors, optional on `string` (absent means free text). `requestStatus`'s options become
  numbers. `OptionFilter` becomes generic over `string | number`, so the filter bar stops converting
  with `Number(v)`; a number rule's value is matched with `===` (saved values are already numbers:
  `mediaQueryService.ts` coerces them on read; add a test that pins it).
- **S1-D3 Held range.** `MediaRule` gains optional `numberOf(item): number | undefined` for `range`
  rules. When present, the registry builds the predicate as `inRange(numberOf(item), value)`
  (undefined never matches), and the rules procedure adds `heldRange: { min, max } | null` to the
  descriptor: the span of `numberOf` over copies of the rule's content types, null when none. Year
  declares `numberOf: (item) => (item.year !== undefined && item.year >= 1888 ? item.year : undefined)`:
  a year below 1888 is a placeholder, so it neither sets the span nor matches. A range rule without
  `numberOf` carries no `heldRange`.
- **S1-D4 Resolution.** The rules procedure reads the copy once per call and resolves `suppliedFor`,
  `options` (fixed, or from `readOptions`) and `heldRange` from that one read. Whether a rule is
  served is decided from its declaration: a pickable rule with neither `options` nor `readOptions` is
  not served (certification, which the scope declaration defers). `toDescriptor(rule, resolved)`
  projects through the contract schema.
- **S1-D5 Placement.** The filter bar places rules by `group`. Rules without one render first: on
  desktop in the top row, on mobile at the top of the sheet, each under its own `label`. They use the
  same data-type control switch as grouped rules. A no-group `string` rule without options keeps the
  search-box look. Every `range` rule renders `NumberRangeFilter` on desktop and `MobileRangeInputs`
  on mobile; the held range is the inputs' placeholder ("Min"/"Max" when null) and never limits what
  can be entered. On mobile a range writes through the typing path: `onType` carries a `FilterChange`
  (a value or an updater of the newest value), and a picked rule whose resulting value is cleared
  returns to the picker, on mobile as on desktop. `MobileYearInputs` is renamed `MobileRangeInputs`
  and takes a label and the held range. The active conditions list builds every chip, title's
  included, through `conditionLabel`.
- **S1-D6 Summary.** `summarizeFilters(filters, rules, contentType)` finds a rule through `ruleFor(rules,
  key, contentType)`, exported from `mediaUrl.ts`, and labels values from the rule's options. The
  `lookups` parameter goes.
- **S1-D7 Rules failure.** The Media page's "filter options" failure row goes; a rules failure is
  already reported there. `QueryRow` shows its "couldn't load filter names" note when the rules
  answer failed.

### Key files
| File | Role |
|---|---|
| `contract/media.ts` | modified: per-type option schemas, `options` on every pickable descriptor, `heldRange` on range; `lookup`, both lookup enums, the 13 lookup procedures, `yearRange`, `MediaTagSchema`, `MediaProfileSchema`, `MediaTag`, `MediaProfile` removed |
| `contract/scope.ts` | modified: certification's deferral reason says it has no option reader |
| `server/modules/media/ruleRegistry.ts` | modified: `OptionReader`, `instanceListOptions`, `distinctValues`; `readOptions` and `numberOf` on `MediaRule`; year declares `numberOf`; `toDescriptor` takes resolved options and held range |
| `server/modules/media/media.rules.procedures.ts` | modified: resolves options and held range from one copy read |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers, `listOf`, `valuesOf`, `factValues`, `computeYearRange` removed |
| `src/components/MediaFilterBar/index.tsx` | modified: options from the descriptor; no key lookups; `Lookups`, `bySource`, `hasChoices`, `idOptions`, `stringOptions`, the title chip special case removed; `onType` carries a `FilterChange` |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders with no options, saying there are none |
| `src/components/filters/OptionFilter/index.tsx` | modified: generic over `string \| number`; renders with no options, saying there are none |
| `src/components/filters/MobileRangeInputs/` | renamed from `MobileYearInputs/`; label and held range |
| `src/lib/mediaUrl.ts` | modified: exports `ruleFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule through `ruleFor`, labels from options |
| `src/components/QueryRow/index.tsx` | modified: no lookups hook; note on rules failure |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/pages/media/index.page.tsx`, `src/lib/mediaPageFetcher.ts`, `src/hooks/useMediaResults.ts`, `src/components/BrowseResults/index.tsx` | modified: no `yearRange`, no lookups |
| `src/pages/media/Media.stories.tsx`, `src/components/MediaFilterBar/MediaFilterBar.stories.tsx`, `MobileRangeInputs` stories | modified: descriptors carry options and held range; states for an empty filter and mobile ranges |
| `tests/mocks/handlers/media.ts` | modified: rules mock carries options and held range; lookup handlers removed |

### Deliverables
- **S1-1 (H1; U1)** Every pickable filter lists the options the server sends on its rule; with two
  Radarr or Sonarr instances, each id option names its instance.
- **S1-2 (H1, H5; U2)** A saved series query's summary names its tags from the series instance's tags,
  even when a movie tag has the same id.
- **S1-3 (H1, H4; U3)** A pickable rule whose reader finds no values is still served and listed in the
  filter picker; picked, its control shows on desktop and mobile and says there are none.
- **S1-4 (H2; U5)** The year control's placeholder spans the years the library holds across movies and
  series; a year below 1888 neither sets the span nor matches a year range.
- **S1-5 (H1; U1)** A rule's copy-read options come only from titles of the rule's own content types.
- **S1-6 (H4; U5)** A rule with no group, whatever its key, renders first with its data-type control on
  desktop and mobile, and its chip comes from the same path as every other rule's.
- **S1-7 (H4; U5)** Every range filter on mobile uses the From/To inputs, with the held range as
  placeholder; clearing both bounds of a picked range returns it to the picker.
- **S1-8 (H1; U1)** A malformed entry in a stored list leaves its rule served with the other entries.

### Expected end state
- One option mechanism: the rule declares it, the rules procedure resolves it, the descriptor carries
  it. No lookup procedure, lookup enum, lookups hook or `Lookups` type remains; nothing in the client
  names a rule key.
- Browse pages carry no `yearRange`.
- Tests expected to change: `useMediaLookups.test.tsx` (deleted), lookup and `yearRange` cases in
  `media.handler.pinning.integration.test.ts`, `media.filter.integration.test.ts`,
  `library.copy.integration.test.ts`, `BrowseResults.test.tsx`, `useMovies.test.tsx`,
  `MediaFilterBar.test.tsx` (hidden-when-empty case rewritten to listed-when-empty),
  `filterSummary.test.ts`, the media page tests that mock lookups, `MobileYearInputs.test.tsx`
  (renamed), `asyncStates.test.tsx` and `system.page.test.tsx` where they mock lookups.

### Tests to keep
- `server/__tests__/modules/media/ruleRegistry.test.ts` (undescribable rules are exactly
  `['certification']`) and `server/__tests__/modules/media/ruleScope.test.ts`: they guard that a
  pickable rule with no reader is not served. Update their `toDescriptor` calls; never satisfy them by
  giving a rule an empty list.
- New: a saved number-rule value comes back from the query service as a number.

### Docs and conventions
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone; one
  range control per layout; the held range is a placeholder, never a limit.
- `docs/architecture/api-contract.md`: "provider lookup entries" replaced by per-type rule options.
- `GLOSSARY.md`: the `options` entry replaces `lookup`; add `heldRange` and `readOptions`; deprecated
  names `lookup`, `useMediaLookups`, `yearRange`, `MobileYearInputs`.
- `docs/architecture/scope-declaration.md` and the fracture ledger: any citation of lookups.
- Delete `docs/in_progress/mvp/c22-filter-options.md` and both C22 spec files when the slice ships.

### Out of scope
- Showing a chosen value that its rule no longer lists: spec 2.
- When the page asks for the rules again after the copy reloads, and the held range carrying the
  copy's freshness (round 1 H12): unchanged.
- The size of the rules answer on pages that only summarise filters: accepted by the owner
  (design, Accepted cost).
- Serving certification through a `distinctValues` reader: a scope decision, not this root.
- Rules declared by providers (`docs/intent/provider-owned-fields.md`).

### Open questions
None.

## Round 3 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O8 | nit | R1 (S1-D5) | S1-D5 bundles a mobile-input rework into the options root. The rework is: `onType` carries a `FilterChange` (a value or an updater), clearing a picked range on mobile returns it to the picker, `MobileYearInputs` is renamed, and the held range becomes a placeholder on both layouts. The options root only needs the no-group rule to render through the data-type switch and the held range to come from the descriptor. The design (H4 and its amendments) and the owner already agreed this, and S1-7 and the hazard H5 depend on it, so I'm not asking for it to be cut. | Placement and range controls with no key lookups (U5), and one mobile range control (belief 8). | Keep it. Build it as its own test-first cycle with its own tests, separate from the options cycles, so a failure there does not block the options work. |
| O9 | nit | R1 (S1-D1, S1-8) | Readers skip invalid entries one by one (non-positive ids, empty labels). This is a second validation layer beside the contract schema. It is cheap, and it guards a real failure, because a bad stored entry would otherwise fail the whole rules answer. | One bad stored entry never removes a rule. | Keep it. Put the skip inside the two shared helpers only, so a rule declaring a custom reader has no second path. The spec already does this. |

Nothing rises above nit. I found no `design` finding, no target blocker and no target question. The mechanism is proportionate to R1: one `options` field, one copy read per rules call, and the 13 lookup procedures and the lookups hook deleted. The round 2 trims (`heldNumber`, the new `ruleFor.ts` and `ruleOptions.ts` files) are gone.

Fractures noticed:
- `src/components/MediaFilterBar/index.tsx:616` and `:854`: the year rule has its own `onType` and `MobileYearInputs` path beside the generic rule path at `:634` and `:831`. This slice removes it.
- `src/components/MediaFilterBar/index.tsx:310`: `onType` takes `FilterValue | undefined` only. S1-D5 changes it.

## Round 3 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | major | R1 (S1-7, S1-D5; U5) | yes | yes | Built as S1-7 says, a picked range on mobile disappears while the owner is still editing it. `MobileRangeInputs` writes on every keystroke. If a bound becomes empty (backspacing "50" to type "60", or a partial entry like "0." that the input can't parse), the resulting value is cleared, so `returnToPoolIfCleared` takes the rule out of `visibleKeys` straight away. After the 300 ms typing pause the URL drops the filter, `isRuleVisible` turns false, and the focused input unmounts: the keyboard closes and the owner has to pick the rule again. On touch, a gap of more than 300 ms is normal. Today this can't happen: year is never sent back to the picker, and desktop's `NumberRangeFilter` commits only on close or Clear. Round 2 H5 asked for the return to the picker; its timing is the new problem. | `src/lib/addressBar.ts:22` (`TYPING_PAUSE_MS = 300`). `MediaFilterBar/index.tsx:464-481` (`returnToPoolIfCleared` runs on every `handleRuleType` call) and `:486` (visible = shown value active, or in `visibleKeys`). `MobileYearInputs/index.tsx` (`onChange` on each keystroke; `valueAsNumber` NaN becomes `undefined`). `rangePatch` (`index.tsx:232-239`) collapses both-empty to `undefined`. | Say when a picked range on mobile returns to the picker: when the sheet closes (Done) or the inputs lose focus with both bounds empty, never while one of its inputs has focus. Rewrite the S1-7 test as: clear both bounds, close the sheet, the rule is in the picker. Add a test that emptying a bound mid-edit keeps the inputs mounted. |
| H2 | minor | R1 (problem statement; S1-1) | yes | no | The problem statement's own test of done is not met. The filter bar still decides whether to group id options by instance from the separate `sources` request, not from the descriptor. The draft's done condition is "the filter bar … show any rule from its descriptor alone", and its media-page.md doc line repeats it, but `RuleControl` groups only when `hasMultipleInstances(scope, sources)`. If the sources request fails or hasn't arrived, two instances' tags that share a label render as identical, ungrouped options, even though every option now carries `providerId`/`providerName`. The doc line would then be false. | `MediaFilterBar/index.tsx:68` (`sources` prop), `:199-205` (`hasMultipleInstances`), `:381` (`grouped`). `server/modules/media/media.procedures.ts:233-236` (`sources` reads `providerSettingsService.list()`, not the copy). | Decide grouping from the rule's options (more than one distinct `providerId`) and drop `sources` from `MediaFilterBar`. Or, if it is kept, name it as an exception in the problem statement and in media-page.md. |
| H3 | minor | R1 (S1-3; U3) | yes | no | The new "there are none" state is also what an owner sees when the list was never read. A stored list part that never refreshed successfully is absent, and the reader turns it into `[]`. A fact whose reporter has never answered gives no distinct values either. Either way the control says the library has none, which is a failure shown as an empty result. That goes against the codebase's own pattern and belief 6 ("only an error or no answer is a failure"). Today the rule is hidden, so it makes no claim. | `server/modules/providers/providerLists.ts:5` ("A part never read successfully is absent"). `media.procedures.ts:126` (`?? []`). `src/components/AsyncBoundary/index.tsx:62` ("A failure never reads as an empty result"). `libraryCache.ts:90` (lists are a separately recorded refresh part). | State what the empty state claims: "none as of the last refresh", with a list that was never read covered by the page's existing refresh-failure report (cite it). Or have `instanceListOptions` tell an absent part from an empty one. Pin whichever is chosen in the S1-3 test. |
| H4 | minor | R1 (S1-D3; U5) | yes | no | "The registry builds the predicate" from `numberOf` has no stated mechanism, so the builder has to guess. `MediaRule.predicate` is required, the registry is an `as const satisfies` literal, and the engine calls `rule.predicate` directly. Making `predicate` optional means changing the engine, and a plain wrapper function can lose the literal types the URL-parameter derivations depend on. | `server/modules/media/ruleRegistry.ts:68`, `:800`. `server/modules/media/mediaQueryEngine.ts:45`. `media.rules.procedures.ts:7-11`. | Name the mechanism: for example, a helper in `ruleRegistry.ts` returning `{ numberOf, predicate }` that year spreads into its entry. `predicate` then stays required and the engine is unchanged. |
| H5 | minor | R1 (S1-D4; Tests to keep) | yes | no | Two places could answer "is this rule served", and the guard tests can't be updated as written. S1-D4 says the declaration decides, but `toDescriptor` still projects through `safeParse`, which is what returns `undefined` for certification. Both guard tests call `toDescriptor(rule, [])`. The spec doesn't say what resolved input to pass. A builder who passes `options: []` for every rule empties the guard; one who adds a separate declaration check creates a second decider. | `ruleScope.test.ts:11`. `ruleRegistry.test.ts:796`. `ruleRegistry.ts:79-85`. `contract/scope.ts:53-54`. | Name the one decider: resolution gives `options: undefined` to a pickable rule with neither `options` nor `readOptions`, and the schema parse in `toDescriptor` is the only verdict. The two tests resolve through that same resolution over an empty library copy. |
| H6 | minor | R1 | yes | no | The test and doc lists are incomplete: `media.lookupRoutes.integration.test.ts` (cases move to `/api/rules`), `rules.integration.test.ts` (pins `lookup`), `mediaUrl.test.ts`, `useMediaView.test.tsx`, `BrowseResults/index.stories.tsx`, `MobileYearInputs.stories.tsx`, `cypress/e2e/media-poster-abort.cy.ts:58,71` (`yearRange` stubs); docs `media-providers.md:159` (language-profiles lookup route), `GLOSSARY.md:71,159`. | `grep -rln "instance-ids\|csv-strings\|yearRange\|lookup"` across `src`, `server`, `tests`, `cypress`. | Add these to "Tests expected to change" and Docs. |

Fractures noticed
- `server/modules/providers/providers.procedures.ts:47-61`: `storedChoices` reads an instance's stored tags and quality profiles as labelled choices for task parameters; `instanceListOptions` reads the same lists as labelled options. Two readers for one question (belief 8).
- `server/modules/media/media.procedures.ts:233-236` / `MediaFilterBar/index.tsx:199-205`: two answers to "how many instances are active": `sources` from provider settings, and the copy's `library.providers`.

## Round 3 · Proof

- **H1** holds by reading: `returnToPoolIfCleared` runs on every typed change (`MediaFilterBar/index.tsx:464-481`); an emptied bound collapses to undefined (`rangePatch`, `:232-239`); the address bar commits after 300 ms (`addressBar.ts:22`).
- **H2** holds: `sources` is used in `MediaFilterBar` only to decide grouping (`grep -n sources` → lines 68, 201-204, 298, 312, 381, 432, 617, 635, 832). Every id option now names its instance, so grouping can come from the options.
- **H3** holds in part: an absent list part reads as empty. Each active source records its `lists` refresh (`libraryCache.ts:88-93`, `refreshedKinds`), and browse answers carry those records, so a list never read or failed is already reported beside the results. The empty state therefore claims "none as of the last refresh", and the records cover the rest.
- **H4**, **H5**, **H6** hold by reading.
- **O8**, **O9**: no change; O8's separate cycle is a builder's choice.

## Draft 4

### Responses to round 3
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | A picked range on mobile returns to the picker when the sheet closes, or its inputs lose focus with both bounds empty; never while one of its inputs has focus. S1-7 and its tests rewritten. | Proof H1 |
| H2 | The filter bar groups id options by instance when a rule's options name more than one instance; `sources` leaves `MediaFilterBar`. | Proof H2 |
| H3 | S1-3's empty state claims "none as of the last refresh"; a list never read or failed is reported by the existing refresh records beside the results. | Proof H3 |
| H4 | Mechanism named: `rangeRule(numberOf)` in `ruleRegistry.ts` returns `{ numberOf, predicate }`, which year spreads into its entry; `predicate` stays required, the engine is unchanged. | Proof H4 |
| H5 | One decider named: resolution gives `options: undefined` to a pickable rule with neither field, and the schema parse in `toDescriptor` is the only verdict; the two guard tests resolve through that resolution over an empty library copy. | Proof H5 |
| H6 | Lists completed. | Proof H6 |
| O8, O9 | No change. | nits |
| Scope | Showing a chosen value its rule no longer lists moved to #286 (C23) with the stored shape (Scope change in `c22-spec-stale-choices.md`). Spec 1 is unaffected. | Owner, 2026-12-08 |

### Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading
  (2026-12-06, #249): a filter carries what the page needs to show it, so a new filter appears with
  no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 6: "A successful answer from a service is its truth, even when empty."

### Problem statement
A served rule does not carry what its control needs (root R1). Its options come from one of 13 named
lookup procedures grouped by service, a fixed enum's options come on the descriptor instead (two
mechanisms for one idea), and the year bounds come with every results page. So the client fetches
13 lists, picks by service, decides by itself which rules to offer (hiding a rule with no values),
flattens movie and series lists for summaries (a series tag can take a movie tag's label, both rules
being keyed `tagIds`), and special-cases title and year by key. A new rule with pickable values
needs the contract, server, client hook and filter bar changed. Fixed when the filter bar and the
filter summary show any rule from its descriptor alone, and a new pickable rule is one registry entry.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its amendments and accepted cost), homes H1, H2,
H4, H5.

### Decisions
- **S1-D1 Options on the rule.** `MediaRule` keeps `options` for a fixed list and gains
  `readOptions?: OptionReader`; `lookup` goes. `OptionReader` is "how a rule reads its options from
  the library copy, given its content types"; it owns no data. Two helpers in `ruleRegistry.ts` build
  readers:
  - `instanceListOptions(part)`, `part` one of `'tags' | 'qualityProfiles' | 'languageProfiles'`: each
    active instance of the content type's owning provider type, its stored list `part`, labels kept,
    unused entries included, `value` the id, tagged `providerId`/`providerName`.
  - `distinctValues(pick)`: the distinct non-empty strings `pick(copy.item)` gives over copies of the
    rule's content types, sorted; array values contribute each element. `pick` reads the same
    normalized field the predicate tests.
  Readers emit only valid entries: an id that is not a positive integer, or a label that is not a
  non-empty string, is skipped, so one bad stored entry never removes a rule. The reading code in
  `media.procedures.ts` (`listOf`, `valuesOf`, `factValues`, the inline `distinct` readers) is removed.
- **S1-D2 Option shapes.** One option schema per pickable data type, each `{ value, label }` with
  `value` of the filter value's type: `instance-ids` → `{ value: positive int, label, providerId,
  providerName }`, all required; `number` → `{ value: number, label }`; `string` and `csv-strings` →
  `{ value: string, label }`. `options` is required on `number`, `csv-strings` and `instance-ids`
  descriptors, optional on `string` (absent means free text). `requestStatus`'s options become
  numbers. `OptionFilter` becomes generic over `string | number`, so the filter bar stops converting
  with `Number(v)`; a number rule's value is matched with `===` (saved values are already numbers:
  `mediaQueryService.ts` coerces them on read; add a test that pins it).
- **S1-D3 Held range.** `rangeRule(numberOf)` in `ruleRegistry.ts` returns `{ numberOf, predicate }`
  with `predicate = (item, value) => inRange(numberOf(item), value)` (undefined never matches); a range
  rule spreads it into its entry, so `predicate` stays required and the engine is unchanged. The rules
  procedure adds `heldRange: { min, max } | null` to a descriptor whose rule declares `numberOf`: the
  span over copies of the rule's content types, null when none. Year spreads
  `rangeRule((item) => (item.year !== undefined && item.year >= 1888 ? item.year : undefined))`: a year
  below 1888 is a placeholder, so it neither sets the span nor matches. A range rule without
  `numberOf` carries no `heldRange`.
- **S1-D4 Resolution.** The rules procedure reads the copy once per call and resolves `suppliedFor`,
  `options` (fixed, or from `readOptions`) and `heldRange` from that one read. A pickable rule with
  neither `options` nor `readOptions` resolves to `options: undefined`; the contract schema parse in
  `toDescriptor(rule, resolved)` is the one verdict on whether a rule is served, so such a rule
  (certification, which the scope declaration defers) is not served.
- **S1-D5 Placement.** The filter bar places rules by `group`. Rules without one render first: on
  desktop in the top row, on mobile at the top of the sheet, each under its own `label`. They use the
  same data-type control switch as grouped rules. A no-group `string` rule without options keeps the
  search-box look. An `instance-ids` control groups its options by instance when they name more than
  one instance; the bar takes no `sources`. Every `range` rule renders `NumberRangeFilter` on desktop
  and `MobileRangeInputs` on mobile; the held range is the inputs' placeholder ("Min"/"Max" when null)
  and never limits what can be entered. On mobile a range writes through the typing path: `onType`
  carries a `FilterChange` (a value or an updater of the newest value). A picked rule whose value is
  cleared returns to the picker: on desktop when the control commits; on mobile when the sheet closes
  or its inputs lose focus with the value cleared, never while one of its inputs has focus.
  `MobileYearInputs` is renamed `MobileRangeInputs` and takes a label and the held range. The active
  conditions list builds every chip, title's included, through `conditionLabel`.
- **S1-D6 Summary.** `summarizeFilters(filters, rules, contentType)` finds a rule through `ruleFor(rules,
  key, contentType)`, exported from `mediaUrl.ts`, and labels values from the rule's options. The
  `lookups` parameter goes.
- **S1-D7 Rules failure.** The Media page's "filter options" failure row goes; a rules failure is
  already reported there. `QueryRow` shows its "couldn't load filter names" note when the rules
  answer failed.

### Key files
| File | Role |
|---|---|
| `contract/media.ts` | modified: per-type option schemas, `options` on every pickable descriptor, `heldRange` on range; `lookup`, both lookup enums, the 13 lookup procedures, `yearRange`, `MediaTagSchema`, `MediaProfileSchema`, `MediaTag`, `MediaProfile` removed |
| `contract/scope.ts` | modified: certification's deferral reason says it has no option reader |
| `server/modules/media/ruleRegistry.ts` | modified: `OptionReader`, `instanceListOptions`, `distinctValues`, `rangeRule`; `readOptions` and `numberOf` on `MediaRule`; year spreads `rangeRule`; `toDescriptor` takes resolved options and held range |
| `server/modules/media/media.rules.procedures.ts` | modified: resolves options and held range from one copy read |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers, `listOf`, `valuesOf`, `factValues`, `computeYearRange` removed |
| `src/components/MediaFilterBar/index.tsx` | modified: options from the descriptor; grouping from options; no `sources` prop; no key lookups; `Lookups`, `bySource`, `hasChoices`, `idOptions`, `stringOptions`, `hasMultipleInstances`, the title chip special case removed; `onType` carries a `FilterChange` |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders with no options, saying there are none |
| `src/components/filters/OptionFilter/index.tsx` | modified: generic over `string \| number`; renders with no options, saying there are none |
| `src/components/filters/MobileRangeInputs/` | renamed from `MobileYearInputs/` (component, test, stories); label and held range |
| `src/lib/mediaUrl.ts` | modified: exports `ruleFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule through `ruleFor`, labels from options |
| `src/components/QueryRow/index.tsx` | modified: no lookups hook; note on rules failure |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/pages/media/index.page.tsx`, `src/lib/mediaPageFetcher.ts`, `src/hooks/useMediaResults.ts`, `src/components/BrowseResults/index.tsx` | modified: no `yearRange`, no lookups, no `sources` to the bar |
| `src/pages/media/Media.stories.tsx`, `src/components/MediaFilterBar/MediaFilterBar.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: descriptors carry options and held range; states for an empty filter and mobile ranges |
| `tests/mocks/handlers/media.ts` | modified: rules mock carries options and held range; lookup handlers removed |

### Deliverables
- **S1-1 (H1; U1)** Every pickable filter lists the options the server sends on its rule; with two
  Radarr or Sonarr instances, each id option names its instance and the control groups by instance.
- **S1-2 (H1, H5; U2)** A saved series query's summary names its tags from the series instance's tags,
  even when a movie tag has the same id.
- **S1-3 (H1, H4; U3)** A pickable rule whose reader finds no values is still served and listed in the
  filter picker; picked, its control shows on desktop and mobile and says there are none as of the
  last refresh.
- **S1-4 (H2; U5)** The year control's placeholder spans the years the library holds across movies and
  series; a year below 1888 neither sets the span nor matches a year range.
- **S1-5 (H1; U1)** A rule's copy-read options come only from titles of the rule's own content types.
- **S1-6 (H4; U5)** A rule with no group, whatever its key, renders first with its data-type control on
  desktop and mobile, and its chip comes from the same path as every other rule's.
- **S1-7 (H4; U5)** Every range filter on mobile uses the From/To inputs, with the held range as
  placeholder; emptying a bound mid-edit keeps the inputs on screen; a picked range left with both
  bounds empty returns to the picker when the sheet closes.
- **S1-8 (H1; U1)** A malformed entry in a stored list leaves its rule served with the other entries.

### Expected end state
- One option mechanism: the rule declares it, the rules procedure resolves it, the descriptor carries
  it. No lookup procedure, lookup enum, lookups hook or `Lookups` type remains; nothing in the client
  names a rule key; the filter bar reads nothing but the descriptors and the choice.
- Browse pages carry no `yearRange`.
- Tests expected to change: `useMediaLookups.test.tsx` (deleted);
  `media.lookupRoutes.integration.test.ts` (its release-group and collection cases move to rules-answer
  tests); `rules.integration.test.ts` (pins `lookup`); lookup and `yearRange` cases in
  `media.handler.pinning.integration.test.ts`, `media.filter.integration.test.ts`,
  `library.copy.integration.test.ts`, `BrowseResults.test.tsx`, `useMovies.test.tsx`;
  `MediaFilterBar.test.tsx` (hidden-when-empty case rewritten to listed-when-empty);
  `filterSummary.test.ts`; `mediaUrl.test.ts`; `useMediaView.test.tsx`; the media page tests that mock
  lookups; `MobileYearInputs.test.tsx` (renamed); `asyncStates.test.tsx` and `system.page.test.tsx`
  where they mock lookups; `cypress/e2e/media-poster-abort.cy.ts` (`yearRange` stubs).

### Tests to keep
- `server/__tests__/modules/media/ruleRegistry.test.ts` (undescribable rules are exactly
  `['certification']`) and `server/__tests__/modules/media/ruleScope.test.ts`: they guard that a
  pickable rule with no reader is not served. They resolve through S1-D4's resolution over an empty
  library copy; never satisfy them by giving a rule an empty list.
- New: a saved number-rule value comes back from the query service as a number.

### Docs and conventions
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone; one
  range control per layout; the held range is a placeholder, never a limit.
- `docs/architecture/api-contract.md`: "provider lookup entries" replaced by per-type rule options.
- `docs/architecture/media-providers.md`: the language-profiles lookup route is gone; options ride on
  the rule.
- `GLOSSARY.md`: the `options` entry replaces `lookup` (rows that describe `lookup` as the option
  source); add `heldRange` and `readOptions`; deprecated names `lookup`, `useMediaLookups`, `yearRange`,
  `MobileYearInputs`.
- `docs/architecture/scope-declaration.md` and the fracture ledger: any citation of lookups.
- Delete `docs/in_progress/mvp/c22-filter-options.md` and this spec when the slice ships;
  `c22-spec-stale-choices.md` moves to #286 as its starting input.

### Out of scope
- Showing a chosen value that its rule no longer lists, and how a choice is stored: #286 (C23).
- When the page asks for the rules again after the copy reloads, and the held range carrying the
  copy's freshness: unchanged.
- The size of the rules answer on pages that only summarise filters: accepted by the owner.
- Serving certification through a `distinctValues` reader: a scope decision, not this root.
- Task parameters reading the same stored lists through `storedChoices`
  (`providers.procedures.ts:47-61`): a second reader, recorded in the fracture ledger, not this root.
- Rules declared by providers (`docs/intent/provider-owned-fields.md`).

### Open questions
None.

## Round 4 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | major | R1 (U5, H4) | S1-D5 and S1-7 add a lifecycle for a picked range on mobile. The rule returns to the picker when the sheet closes, or when its inputs lose focus with both bounds empty, and never while an input has focus. That needs focus tracking, sheet-close wiring and a `FilterChange` updater on `onType`. Today the mobile year section is a fixed block (`MediaFilterBar/index.tsx` ~L850) with none of this. Desktop already has a commit-time return. The lifecycle is only needed because every range becomes a picked rule on mobile. | Mobile ranges use one From/To control, and the filter bar finds no rule by key (U5). Emptying a bound mid-edit doesn't unmount the inputs. | Keep a picked range's inputs on screen on mobile until the owner removes the condition (the chip, or the picker's remove). Drop the focus tracking and the close-time return from S1-7. Rendering and typing stay as drafted. The return rule is then a single desktop-commit rule, as today, and "never while focused" is not needed. This still delivers U5 and the held-range placeholder. |
| O2 | minor | R1 (H2) | `rangeRule(numberOf)` is a new exported helper in `ruleRegistry.ts` with one consumer. Year is the only range rule that declares `numberOf`; the other ~9 range rules are untouched. A shared helper that spreads `{ numberOf, predicate }` is a mechanism for one use. | Filtering and the held range read one value for year (H2). | Year declares `numberOf` on its entry and a one-line predicate, `inRange(numberOf(item), v)`, built from the same const, with no helper. Add the helper when a second rule declares `numberOf`. Marked `design`: H2 says the predicate "is built from it", and a shared const satisfies that. |
| O3 | minor | R1 | S1-D7 adds a `QueryRow` "couldn't load filter names" note and keeps a per-row failure display. `QueryRow` currently shows that note from `useFilterSummaryLookups().failed` (L81). Once the hook goes, that is new state on a list row, in a different place from the Media page's rules-failure row. | The owner learns that summaries lack labels when the rules answer fails. | Reuse the one rules-failure display the page already has. If the list pages show nothing today for a failed rules answer, a summary that falls back to raw ids is acceptable. State the fallback in S1-6 and drop the row-level note. Check that the target's belief about a failed answer doesn't require it. |
| O4 | minor | R1 | S1-D1 has the readers validate every entry: skip a non-positive-integer id and skip a non-string or empty label. S1-8 gives this a deliverable and a test. The contract schema parse in `toDescriptor` is already "the one verdict". Two validators now exist for one idea: the reader's inline checks and the descriptor schema. | A bad stored entry doesn't remove a whole rule (S1-8). | Reuse the option schema. Each reader builds raw entries and the resolution runs `safeParse` per entry, dropping failures. That is one validator, in one place, with no inline checks per helper. |
| O5 | nit | R1 | The "Tests expected to change" list in S1-Expected end state is long (about 14 files) and speculative. | None for the builder. | Keep the guard tests; let the typechecker and the tests that fail show the rest. |

Fractures noticed
- `server/modules/media/ruleRegistry.ts:141-243`, `:391-422`: about ten range rules each repeat `inRange(<expr>, value)` with their own undefined-guard. This is a candidate for `numberOf` later, not this root.
- `server/modules/providers/providers.procedures.ts:47-61` (`storedChoices`) is a second reader of the same stored lists. The spec already records it as out of scope.

No blocker: no remedy moves away from a target statement. No target question.

## Round 4 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | R1 (S1-D5, S1-1; round 3 H2's fix) | yes (this change causes it) | yes | Draft 4 groups id options when the options name more than one instance. Today that same grouping flag also decides whether a stored choice records its instance. So a missing setup list now makes a filter match tags the owner never chose. Example: two Radarr instances are active, and instance B's tag list was never read or failed to load. B then has no options, so the control isn't grouped, and choosing A's tag id 3 is stored as `{ ids: [3] }` with no instance. The engine matches every copy in its own instance's id space, so B's titles carrying B's tag 3 match too. A saved query or a destructive automation keeps the unqualified value after B's lists recover. Today grouping counts active instances from `sources`, so this can't happen. | `MediaFilterBar/index.tsx:381`, `:392-394`. `instanceSelection.ts:25-29`. `catalogRefreshJob.ts:236-273`. `providerLists.ts:5`. `mediaQueryEngine.ts:35-44`. | Separate "record the instance" from "show the options grouped": store `{ providerId, ids }` whenever the chosen options name one instance, whatever the grouping (towards #286's final shape). Or keep counting active instances until #286 lands, and say so in the problem statement and media-page.md. Add a test: two active instances, only one has a tag list, a chosen tag is stored with its instance. |
| H2 | major | R1 (S1-D3, S1-D5; U5) | yes | no | `design`: the spec contradicts design H4. H4 says every range gets "the held range from the descriptor; none shows 'Min'/'Max'". S1-D5 says the placeholder is "Min"/"Max" when the held range is null, and S1-D3 gives `numberOf` only to year. Built as written, about 19 other ranges show "Min"/"Max", which H4 rules out. The design also says a range rule "may declare" `numberOf`. | Design H4 and its amendment; spec S1-D3, S1-D5. `ruleRegistry.ts`: 20 `dataType: 'range'` rules (`:165-797`). `NumberRangeFilter/index.tsx:105-106`. | Ask the owner which reading holds: every range rule declares `numberOf`, or the design's line applies to year only. Make spec, S1-7 and media-page.md agree. |
| H3 | minor | R1 (S1-D5, S1-7) | yes | no | The blur-based return fires when the owner moves from From to To: during the blur `document.activeElement` is the body, so the rule returns to the picker and To unmounts under the owner's finger. | `MobileYearInputs/index.tsx` (two separate inputs, no shared focus container). | If O1's simplification is not taken, judge focus across the pair; add a test. |
| H4 | nit | R1 (S1-D3) | yes | no | Naming: `rangeRule` reads as "a rule with `dataType: 'range'`", which it doesn't build. | `docs/architecture/media-page.md:119`, `src/lib/mediaUrl.ts:19`, `mediaQueryService.ts:131`. | Rename (`numberRange`) or drop it as O2 suggests. |

Fractures noticed
- `src/components/MediaFilterBar/index.tsx:381,394`: whether a stored id records its instance is decided by the display-grouping flag (H1).
- `src/components/MediaFilterBar/index.tsx:449-450` (`globalMin = dataMin ?? 1888`) and `media.procedures.ts:35`: two homes for the earliest-real-year rule; the client fallback should go with `MobileYearInputs`.
- `server/modules/media/ruleRegistry.ts:165-797`: 20 range rules each repeat `inRange(<expr>, value)` with their own missing-value check.

## Round 4 · Proof

- **H1** holds by reading: `index.tsx:392-394` stores the instance only when `grouped`; a list part never read is absent (`providerLists.ts:5`). Draft 4's grouping change opens this; it is a storage question, which moved to #286.
- **H2** is disproven as a contradiction: design H4's "none shows 'Min'/'Max'" means a range with no held range shows "Min"/"Max", as S1-D5 says; today only year has a span (`MediaFilterBar/index.tsx:449-450`). Giving the other range rules a held range is new value outside R1; recorded as a fracture (20 `inRange` copies). The design's wording is made unambiguous.
- **H3** holds by reading; moot if O1 is taken.
- **O1** holds: the mobile return-to-picker rules (round 2 H5 → round 3 H1 → round 4 O1/H3) moved every round. Walked back to R1: the root needs a range rendered from its descriptor, not a new picker lifecycle.
- **O2/H4** hold: one user.
- **O3** disproven: the "couldn't load filter names" note exists today (`QueryRow/index.tsx:81-85`); keeping it on a rules failure keeps today's failure report ("A failure never reads as an empty result", `AsyncBoundary/index.tsx:62`).
- **O4** holds: one validator, the option schema, per entry.
- **Stuck check.** In-scope blockers and majors rose from 1 (round 3) to 3 (round 4); all sit on two peripheral parts this spec's own fixes added: the mobile range lifecycle and grouping by options. Shrink proposed to the owner.

## Scope change

Agreed by the owner 2026-12-08. Moved out:
- **Mobile picker lifecycle.** A picked range returns to the filter picker as today, on a committed
  clear; typed changes on mobile never return it (as year's inputs never do today). The rules for
  returning on blur or sheet close (round 2 H5, round 3 H1, round 4 O1/H3) are dropped, not deferred.
- **Grouping id options by the options.** Stays on the active-instance list (`sources`) until #286
  (C23), because today the grouping flag also decides whether a stored choice records its instance
  (round 4 H1). Tracked on #286.
The problem statement is narrowed to say so. The round count restarts.

## Draft 5

### Responses to round 4
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | Grouping stays on `sources` (scope change); the problem statement names the exception. | Proof H1; owner |
| H2 | Disproven as a contradiction; design wording made unambiguous. Other range rules keep "Min"/"Max"; the 20 `inRange` copies are a fracture-ledger entry. | Proof H2 |
| H3 | Moot: blur rule dropped. | Scope change |
| H4, O2 | `rangeRule` dropped: year declares `numberOf` and builds its predicate from the same function. | Proof O2 |
| O1 | Taken (scope change). | Owner |
| O3 | Kept: the note keeps today's failure report. | Proof O3 |
| O4 | Resolution parses each option with its schema and drops failures; readers do no checks of their own. | Proof O4 |
| O5 | No change. | nit |

### Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading
  (2026-12-06, #249): a filter carries what the page needs to show it, so a new filter appears with
  no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 6: "A successful answer from a service is its truth, even when empty."

### Problem statement
A served rule does not carry what its control needs (root R1). Its options come from one of 13 named
lookup procedures grouped by service, a fixed enum's options come on the descriptor instead (two
mechanisms for one idea), and the year bounds come with every results page. So the client fetches
13 lists, picks by service, decides by itself which rules to offer (hiding a rule with no values),
flattens movie and series lists for summaries (a series tag can take a movie tag's label, both rules
being keyed `tagIds`), and special-cases title and year by key. A new rule with pickable values
needs the contract, server, client hook and filter bar changed. Fixed when the filter bar and the
filter summary show any rule from its descriptor alone, and a new pickable rule is one registry entry.
One exception stays until #286: whether an id control groups its options by instance still reads the
active-instance list, because that flag also decides how a choice is stored.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its amendments, scope changes and accepted cost),
homes H1, H2, H4, H5.

### Decisions
- **S1-D1 Options on the rule.** `MediaRule` keeps `options` for a fixed list and gains
  `readOptions?: OptionReader`; `lookup` goes. `OptionReader` is "how a rule reads its options from
  the library copy, given its content types"; it owns no data. Two helpers in `ruleRegistry.ts` build
  readers:
  - `instanceListOptions(part)`, `part` one of `'tags' | 'qualityProfiles' | 'languageProfiles'`: each
    active instance of the content type's owning provider type, its stored list `part`, labels kept,
    unused entries included, `value` the id, tagged `providerId`/`providerName`.
  - `distinctValues(pick)`: the distinct non-empty strings `pick(copy.item)` gives over copies of the
    rule's content types, sorted; array values contribute each element. `pick` reads the same
    normalized field the predicate tests.
  The reading code in `media.procedures.ts` (`listOf`, `valuesOf`, `factValues`, the inline
  `distinct` readers) is removed.
- **S1-D2 Option shapes.** One option schema per pickable data type, each `{ value, label }` with
  `value` of the filter value's type: `instance-ids` → `{ value: positive int, label, providerId,
  providerName }`, all required; `number` → `{ value: number, label }`; `string` and `csv-strings` →
  `{ value: string, label }`. `options` is required on `number`, `csv-strings` and `instance-ids`
  descriptors, optional on `string` (absent means free text). `requestStatus`'s options become
  numbers. `OptionFilter` becomes generic over `string | number`, so the filter bar stops converting
  with `Number(v)`; a number rule's value is matched with `===` (saved values are already numbers:
  `mediaQueryService.ts` coerces them on read; add a test that pins it).
- **S1-D3 Held range.** `MediaRule` gains optional `numberOf(item): number | undefined` for `range`
  rules. The rules procedure adds `heldRange: { min, max } | null` to a descriptor whose rule declares
  it: the span of `numberOf` over copies of the rule's content types, null when none. Year declares
  `numberOf` as a named function in `ruleRegistry.ts`,
  `(item) => (item.year !== undefined && item.year >= 1888 ? item.year : undefined)`, and its
  predicate is `inRange(numberOf(item), value)` with that same function (undefined never matches):
  a year below 1888 is a placeholder, so it neither sets the span nor matches. Other range rules
  declare no `numberOf` and carry no `heldRange`.
- **S1-D4 Resolution.** The rules procedure reads the copy once per call and resolves `suppliedFor`,
  `options` (fixed, or from `readOptions`) and `heldRange` from that one read. Each copy-read option is
  parsed with its data type's option schema and dropped if it fails, so one bad stored entry never
  removes a rule. A pickable rule with neither `options` nor `readOptions` resolves to
  `options: undefined`; the contract schema parse in `toDescriptor(rule, resolved)` is the one verdict
  on whether a rule is served, so such a rule (certification, which the scope declaration defers) is
  not served.
- **S1-D5 Placement.** The filter bar places rules by `group`. Rules without one render first: on
  desktop in the top row, on mobile at the top of the sheet, each under its own `label`. They use the
  same data-type control switch as grouped rules. A no-group `string` rule without options keeps the
  search-box look. Every `range` rule renders `NumberRangeFilter` on desktop and `MobileRangeInputs`
  on mobile; the held range is the inputs' placeholder ("Min"/"Max" when none) and never limits what
  can be entered. On mobile a range writes through the typing path: `onType` carries a `FilterChange`
  (a value or an updater of the newest value), so each input edits one bound. A picked rule returns to
  the picker only on a committed clear, as today; a typed change never returns it. `MobileYearInputs`
  is renamed `MobileRangeInputs` and takes a label and the held range; its `1888` fallback goes. An id
  control groups by instance as today (from `sources`). The active conditions list builds every chip,
  title's included, through `conditionLabel`.
- **S1-D6 Summary.** `summarizeFilters(filters, rules, contentType)` finds a rule through `ruleFor(rules,
  key, contentType)`, exported from `mediaUrl.ts`, and labels values from the rule's options. The
  `lookups` parameter goes.
- **S1-D7 Rules failure.** The Media page's "filter options" failure row goes; a rules failure is
  already reported there. `QueryRow` shows its "couldn't load filter names" note when the rules
  answer failed.

### Key files
| File | Role |
|---|---|
| `contract/media.ts` | modified: per-type option schemas, `options` on every pickable descriptor, `heldRange` on range; `lookup`, both lookup enums, the 13 lookup procedures, `yearRange`, `MediaTagSchema`, `MediaProfileSchema`, `MediaTag`, `MediaProfile` removed |
| `contract/scope.ts` | modified: certification's deferral reason says it has no option reader |
| `server/modules/media/ruleRegistry.ts` | modified: `OptionReader`, `instanceListOptions`, `distinctValues`; `readOptions` and `numberOf` on `MediaRule`; year declares `numberOf`; `toDescriptor` takes resolved options and held range |
| `server/modules/media/media.rules.procedures.ts` | modified: resolves options (parsed per entry) and held range from one copy read |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers, `listOf`, `valuesOf`, `factValues`, `computeYearRange` removed |
| `src/components/MediaFilterBar/index.tsx` | modified: options from the descriptor; no key lookups; `Lookups`, `bySource`, `hasChoices`, `idOptions`, `stringOptions`, the title chip special case and the `1888` fallback removed; `onType` carries a `FilterChange` |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders with no options, saying there are none |
| `src/components/filters/OptionFilter/index.tsx` | modified: generic over `string \| number`; renders with no options, saying there are none |
| `src/components/filters/MobileRangeInputs/` | renamed from `MobileYearInputs/` (component, test, stories); label and held range |
| `src/lib/mediaUrl.ts` | modified: exports `ruleFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule through `ruleFor`, labels from options |
| `src/components/QueryRow/index.tsx` | modified: no lookups hook; note on rules failure |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/pages/media/index.page.tsx`, `src/lib/mediaPageFetcher.ts`, `src/hooks/useMediaResults.ts`, `src/components/BrowseResults/index.tsx` | modified: no `yearRange`, no lookups |
| `src/pages/media/Media.stories.tsx`, `src/components/MediaFilterBar/MediaFilterBar.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: descriptors carry options and held range; states for an empty filter and mobile ranges |
| `tests/mocks/handlers/media.ts` | modified: rules mock carries options and held range; lookup handlers removed |

### Deliverables
- **S1-1 (H1; U1)** Every pickable filter lists the options the server sends on its rule; with two
  Radarr or Sonarr instances, each id option names its instance.
- **S1-2 (H1, H5; U2)** A saved series query's summary names its tags from the series instance's tags,
  even when a movie tag has the same id.
- **S1-3 (H1, H4; U3)** A pickable rule whose reader finds no values is still served and listed in the
  filter picker; picked, its control shows on desktop and mobile and says there are none as of the
  last refresh (a list never read or failed is reported by the refresh records beside the results).
- **S1-4 (H2; U5)** The year control's placeholder spans the years the library holds across movies and
  series; a year below 1888 neither sets the span nor matches a year range.
- **S1-5 (H1; U1)** A rule's copy-read options come only from titles of the rule's own content types.
- **S1-6 (H4; U5)** A rule with no group, whatever its key, renders first with its data-type control on
  desktop and mobile, and its chip comes from the same path as every other rule's.
- **S1-7 (H4; U5)** Every range filter on mobile uses the From/To inputs, each editing one bound, with
  the held range as placeholder when there is one.
- **S1-8 (H1; U1)** A malformed entry in a stored list leaves its rule served with the other entries.

### Expected end state
- One option mechanism: the rule declares it, the rules procedure resolves it, the descriptor carries
  it. No lookup procedure, lookup enum, lookups hook or `Lookups` type remains; nothing in the client
  names a rule key.
- Browse pages carry no `yearRange`.
- Tests expected to change: `useMediaLookups.test.tsx` (deleted);
  `media.lookupRoutes.integration.test.ts` (its release-group and collection cases move to rules-answer
  tests); `rules.integration.test.ts` (pins `lookup`); lookup and `yearRange` cases in
  `media.handler.pinning.integration.test.ts`, `media.filter.integration.test.ts`,
  `library.copy.integration.test.ts`, `BrowseResults.test.tsx`, `useMovies.test.tsx`;
  `MediaFilterBar.test.tsx` (hidden-when-empty case rewritten to listed-when-empty);
  `filterSummary.test.ts`; `mediaUrl.test.ts`; `useMediaView.test.tsx`; the media page tests that mock
  lookups; `MobileYearInputs.test.tsx` (renamed); `asyncStates.test.tsx` and `system.page.test.tsx`
  where they mock lookups; `cypress/e2e/media-poster-abort.cy.ts` (`yearRange` stubs).

### Tests to keep
- `server/__tests__/modules/media/ruleRegistry.test.ts` (undescribable rules are exactly
  `['certification']`) and `server/__tests__/modules/media/ruleScope.test.ts`: they guard that a
  pickable rule with no reader is not served. They resolve through S1-D4's resolution over an empty
  library copy; never satisfy them by giving a rule an empty list.
- New: a saved number-rule value comes back from the query service as a number.

### Docs and conventions
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone,
  except id-option grouping (active instances, until #286); one range control per layout; the held
  range is a placeholder, never a limit.
- `docs/architecture/api-contract.md`: "provider lookup entries" replaced by per-type rule options.
- `docs/architecture/media-providers.md`: the language-profiles lookup route is gone; options ride on
  the rule.
- `GLOSSARY.md`: the `options` entry replaces `lookup`; add `heldRange` and `readOptions`; deprecated
  names `lookup`, `useMediaLookups`, `yearRange`, `MobileYearInputs`.
- Fracture ledger: the 20 range rules each repeating `inRange(<expr>)` (candidates for `numberOf`);
  `storedChoices` (`providers.procedures.ts:47-61`) as a second reader of the stored lists; grouping
  deciding storage (to #286).
- `docs/architecture/scope-declaration.md`: any citation of lookups.
- Delete `docs/in_progress/mvp/c22-filter-options.md` and this spec when the slice ships;
  `c22-spec-stale-choices.md` moves to #286 as its starting input.

### Out of scope
- Showing a chosen value its rule no longer lists, how a choice is stored, and grouping id options by
  the options: #286 (C23).
- A held range for range rules other than year.
- When the page asks for the rules again after the copy reloads, and the held range carrying the
  copy's freshness: unchanged.
- The size of the rules answer on pages that only summarise filters: accepted by the owner.
- Serving certification through a `distinctValues` reader: a scope decision, not this root.
- Rules declared by providers (`docs/intent/provider-owned-fields.md`).

### Open questions
None.

## Round 1 (after scope change) · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | R1 (H1) | S1-D4 and S1-8 add per-entry schema parsing of copy-read options, dropping bad entries, so that "one bad stored entry never removes a rule". The stored lists are already normalized on write: `catalogRefreshJob.ts:246` runs `named(await provider.getProfiles())`, and `providerLists.ts:8` types them. The existing consumer, `storedChoices` (`providers.procedures.ts:47-61`), does no per-entry checks. This adds a second validation path plus a deliverable and a test for a case the refresh job already rules out. | A malformed entry can't hide a whole rule. | Keep the single verdict at `toDescriptor`'s contract parse, which is already there. Drop S1-8 and the per-entry drop, unless someone can show a stored entry that can be malformed after the refresh job normalizes it. |
| O2 | minor | R1 (H2) | `numberOf` is added to `MediaRule` as a general range-rule hook, plus an optional `heldRange` field on the descriptor and a fracture-ledger note about 20 `inRange` copies "candidates for `numberOf`". Only year uses it, and year is the only value that needs a placeholder span (U5). It is `design` (H2). | The year placeholder and the year predicate read the same number. The 1888 guard lives in one place. | Keep it only if year stays the sole user. Year can export one named `yearOf` function used by its predicate and by the span computation, with `heldRange` served for that rule alone. The generic `MediaRule` field can wait for the second user. |
| O3 | minor | R1 (D2/D5) | `OptionFilter` is made generic over `string \| number`, and `requestStatus` options change from strings to numbers. The spec then needs a new test for the `mediaQueryService.ts` number coercion, and the filter bar drops `Number(v)`. Three places change to remove one conversion. It is `design` (H1: "value has the type of the filter value"). | One option shape for every type, with no conversion in the filter bar. | Leave `requestStatus` and the number-rule options as strings at the control, and convert in one place (the descriptor option mapper). If the typed shape stays, accept it as a design cost. |
| O4 | nit | R1 (S1-D7) | The `QueryRow` "couldn't load filter names" note on a rules failure is a new UI state that earlier lookup failures already covered. | Keeps today's failure report. | Could reuse the existing rules-failure row as-is. The cost is small. |

Nothing rises above minor. I found no blocker against the target. Beliefs 8 and 9 are served by the one-mechanism removal of the 13 lookups. The surviving id-grouping exception (until #286) is named in the problem statement, so the builder can tell what to build.

Fractures noticed:
- `server/modules/media/media.procedures.ts:173-231` has the inline `distinct` readers and `factValues` repeating the same "distinct values from the copy" job under several names. The spec removes these.
- `server/modules/providers/providers.procedures.ts:47-61` (`storedChoices`) reads the same stored lists as `instanceListOptions`. The spec already ledgers it.

## Round 1 (after scope change) · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | minor | R1 (S1-D5, S1-7, S1-3; U3, U5) | yes (the change makes it worse) | no | Draft 5 leaves two kinds of picked rule with no way back to the picker. Year was never pickable: `sectionsOf` skips rules with no group. Today a picked grouped range on mobile (size, runtime…) renders `NumberRangeFilter` inside `RuleControl` through `handleRuleChange`; its Clear returns the rule to the picker. Under S1-D5 and S1-7, every mobile range writes only through the typing path, which never returns a rule, and `MobileRangeInputs` has no Clear. The same happens to a picked rule with no options (S1-3). The chips can't do it either: their remove calls `onFilterChange` directly, not `handleRuleChange`. | `MediaFilterBar/index.tsx:464-481`, `:318-330`, ~`:833-852`, `:656`, `:673`; `NumberRangeFilter/index.tsx` `clearAndClose`; `MultiSelectFilter/index.tsx:88`; `MobileYearInputs/index.tsx` (no clear) | Either (a) a chip's remove is a committed clear (route it through `handleRuleChange`), plus a line for the empty rule; or (b) state that on mobile a picked range, and anywhere a picked empty rule, stays until the page is left. Add a test for whichever is chosen. |
| H2 | nit | R1 (S1-D4; Tests to keep) | yes | no | The resolution the guard tests must call has no name or home; year's `numberOf` function is unnamed. | `media.rules.procedures.ts:20-34`; `ruleScope.test.ts:2,11`; `ruleRegistry.test.ts:793-798` | Name the exported pure resolution and its file, and year's function. |
| H3 | nit | R1 (S1-D3; S1-4) | yes | no | `inRange(actual: number, …)` returns `true` for `undefined`. "(undefined never matches)" holds only if `inRange` gains a guard; otherwise a title with no year matches every year range, silently, into automations. | `ruleRegistry.ts:118-123`, `:143` | Say where the undefined check lives; add the no-year case to S1-4's test. |
| H4 | nit | R1 (S1-D5, S1-6) | yes | no | Building the title chip through `conditionLabel` drops today's quotes: `“dune”` becomes `dune`. | `MediaFilterBar/index.tsx:259-263`, `:651-657` | `conditionLabel` quotes a free-text string rule's value. |
| H5 | minor | R1 (S1-D1 `distinctValues`) | no (already true today) | no | A `csv-strings` option whose value contains a comma can be offered but never chosen faithfully (e.g. "Lions Gate Films, Inc."). | `src/lib/multiValueFilter.ts:15-27`; `ruleRegistry.ts:93-98` | Out of scope; record it. |

Nothing rises above minor: no blocker, major, or target question.

Fractures noticed
- `src/components/MediaFilterBar/index.tsx:656,673` vs `:475-478`: two ways to clear a rule; the chip leaves a picked rule on screen, the control's own clear returns it.
- `src/lib/multiValueFilter.ts:15` and `server/modules/media/ruleRegistry.ts:93`: two readers of one multi-value encoding.

## Round 1 (after scope change) · Proof

- **H1** holds by reading: chips clear through `onFilterChange` (`index.tsx:656,673`), the control's clear through `handleRuleChange` (`:475-478`).
- **H3** holds: `inRange(actual: number, …)` (`ruleRegistry.ts:118-123`) has no undefined guard.
- **H4** holds: today's title chip is quoted (`index.tsx:651-657`).
- **H2**, **H5** hold by reading.
- **O1** rests on time: stored list rows outlive the refresh code that wrote them (`providerLists.ts:16` casts unvalidated JSON), so the per-entry parse stays; it is the option schema, one validator.
- **O2**: kept; the rules procedure reads `numberOf` generically, so a field on `MediaRule` is the one way it can, and design H2 agreed it.
- **O3**: kept as a design cost (design H1, typed option values).
- **O4**: nit, kept.

## Converged?

No in-scope blocker or major in either report. The next draft applies the in-scope minors and nits; then the closure check.

## Draft 6

### Responses to round 1 (after scope change)
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | (a): a chip's remove is a committed clear, so it returns a picked rule to the picker, as a control's own clear does; one clearing path. A picked rule with no value (an empty rule, or a range emptied by typing) stays shown until the page is left. Test named. | Proof H1 |
| H2 | Resolution named `describeRule(rule, library, scope)` in `ruleRegistry.ts`; year's function `yearOf`. | Proof H2 |
| H3 | `inRange` takes `number \| undefined` and returns false for undefined; S1-4 adds the no-year case. | Proof H3 |
| H4 | `conditionLabel` quotes a free-text string rule's value. | Proof H4 |
| H5 | Out of scope; noted for the PR. | Reviewer |
| O1–O4 | Kept, per proof. | Proof |

### Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading
  (2026-12-06, #249): a filter carries what the page needs to show it, so a new filter appears with
  no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 6: "A successful answer from a service is its truth, even when empty."

### Problem statement
A served rule does not carry what its control needs (root R1). Its options come from one of 13 named
lookup procedures grouped by service, a fixed enum's options come on the descriptor instead (two
mechanisms for one idea), and the year bounds come with every results page. So the client fetches
13 lists, picks by service, decides by itself which rules to offer (hiding a rule with no values),
flattens movie and series lists for summaries (a series tag can take a movie tag's label, both rules
being keyed `tagIds`), and special-cases title and year by key. A new rule with pickable values
needs the contract, server, client hook and filter bar changed. Fixed when the filter bar and the
filter summary show any rule from its descriptor alone, and a new pickable rule is one registry entry.
One exception stays until #286: whether an id control groups its options by instance still reads the
active-instance list, because that flag also decides how a choice is stored.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its amendments, scope changes and accepted cost),
homes H1, H2, H4, H5.

### Decisions
- **S1-D1 Options on the rule.** `MediaRule` keeps `options` for a fixed list and gains
  `readOptions?: OptionReader`; `lookup` goes. `OptionReader` is "how a rule reads its options from
  the library copy, given its content types"; it owns no data. Two helpers in `ruleRegistry.ts` build
  readers:
  - `instanceListOptions(part)`, `part` one of `'tags' | 'qualityProfiles' | 'languageProfiles'`: each
    active instance of the content type's owning provider type, its stored list `part`, labels kept,
    unused entries included, `value` the id, tagged `providerId`/`providerName`.
  - `distinctValues(pick)`: the distinct non-empty strings `pick(copy.item)` gives over copies of the
    rule's content types, sorted; array values contribute each element. `pick` reads the same
    normalized field the predicate tests.
  The reading code in `media.procedures.ts` (`listOf`, `valuesOf`, `factValues`, the inline
  `distinct` readers) is removed.
- **S1-D2 Option shapes.** One option schema per pickable data type, each `{ value, label }` with
  `value` of the filter value's type: `instance-ids` → `{ value: positive int, label, providerId,
  providerName }`, all required; `number` → `{ value: number, label }`; `string` and `csv-strings` →
  `{ value: string, label }`. `options` is required on `number`, `csv-strings` and `instance-ids`
  descriptors, optional on `string` (absent means free text). `requestStatus`'s options become
  numbers. `OptionFilter` becomes generic over `string | number`, so the filter bar stops converting
  with `Number(v)`; a number rule's value is matched with `===` (saved values are already numbers:
  `mediaQueryService.ts` coerces them on read; add a test that pins it).
- **S1-D3 Held range.** `MediaRule` gains optional `numberOf(item): number | undefined` for `range`
  rules. The rules procedure adds `heldRange: { min, max } | null` to a descriptor whose rule declares
  it: the span of `numberOf` over copies of the rule's content types, null when none. `inRange` takes
  `number | undefined` and returns false for undefined. Year declares `numberOf: yearOf`, a named
  function in `ruleRegistry.ts`,
  `(item) => (item.year !== undefined && item.year >= 1888 ? item.year : undefined)`, and its
  predicate is `inRange(yearOf(item), value)` (undefined never matches):
  a year below 1888 is a placeholder, so it neither sets the span nor matches. Other range rules
  declare no `numberOf` and carry no `heldRange`.
- **S1-D4 Resolution.** `describeRule(rule, library, scope)` in `ruleRegistry.ts`, pure, is "the
  descriptor a rule is served as, given one read of the library copy, or undefined when it is not
  served"; it owns no data. The rules procedure reads the copy once per call and maps every offered
  rule through it, resolving `suppliedFor`, `options` (fixed, or from `readOptions`) and `heldRange`
  from that one read. Each copy-read option is
  parsed with its data type's option schema and dropped if it fails, so one bad stored entry never
  removes a rule. A pickable rule with neither `options` nor `readOptions` resolves to
  `options: undefined`; the contract schema parse in `toDescriptor(rule, resolved)` is the one verdict
  on whether a rule is served, so such a rule (certification, which the scope declaration defers) is
  not served.
- **S1-D5 Placement.** The filter bar places rules by `group`. Rules without one render first: on
  desktop in the top row, on mobile at the top of the sheet, each under its own `label`. They use the
  same data-type control switch as grouped rules. A no-group `string` rule without options keeps the
  search-box look. Every `range` rule renders `NumberRangeFilter` on desktop and `MobileRangeInputs`
  on mobile; the held range is the inputs' placeholder ("Min"/"Max" when none) and never limits what
  can be entered. On mobile a range writes through the typing path: `onType` carries a `FilterChange`
  (a value or an updater of the newest value), so each input edits one bound. A picked rule returns to
  the picker on a committed clear: a control's own clear, or removing its chip (both go through one
  path, `handleRuleChange`). A typed change never returns it, and a picked rule with no value (an
  empty rule, or a range emptied by typing) stays shown until the page is left. `MobileYearInputs`
  is renamed `MobileRangeInputs` and takes a label and the held range; its `1888` fallback goes. An id
  control groups by instance as today (from `sources`). The active conditions list builds every chip,
  title's included, through `conditionLabel`, which quotes a free-text string rule's value.
- **S1-D6 Summary.** `summarizeFilters(filters, rules, contentType)` finds a rule through `ruleFor(rules,
  key, contentType)`, exported from `mediaUrl.ts`, and labels values from the rule's options. The
  `lookups` parameter goes.
- **S1-D7 Rules failure.** The Media page's "filter options" failure row goes; a rules failure is
  already reported there. `QueryRow` shows its "couldn't load filter names" note when the rules
  answer failed.

### Key files
| File | Role |
|---|---|
| `contract/media.ts` | modified: per-type option schemas, `options` on every pickable descriptor, `heldRange` on range; `lookup`, both lookup enums, the 13 lookup procedures, `yearRange`, `MediaTagSchema`, `MediaProfileSchema`, `MediaTag`, `MediaProfile` removed |
| `contract/scope.ts` | modified: certification's deferral reason says it has no option reader |
| `server/modules/media/ruleRegistry.ts` | modified: `OptionReader`, `instanceListOptions`, `distinctValues`; `readOptions` and `numberOf` on `MediaRule`; `describeRule`; `inRange` accepts undefined; year declares `numberOf: yearOf`; `toDescriptor` takes resolved options and held range |
| `server/modules/media/media.rules.procedures.ts` | modified: reads the copy once and maps rules through `describeRule` |
| `server/modules/media/media.procedures.ts` | modified: lookup handlers, `listOf`, `valuesOf`, `factValues`, `computeYearRange` removed |
| `src/components/MediaFilterBar/index.tsx` | modified: options from the descriptor; no key lookups; `Lookups`, `bySource`, `hasChoices`, `idOptions`, `stringOptions`, the title chip special case and the `1888` fallback removed; `onType` carries a `FilterChange` |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders with no options, saying there are none |
| `src/components/filters/OptionFilter/index.tsx` | modified: generic over `string \| number`; renders with no options, saying there are none |
| `src/components/filters/MobileRangeInputs/` | renamed from `MobileYearInputs/` (component, test, stories); label and held range |
| `src/lib/mediaUrl.ts` | modified: exports `ruleFor` |
| `src/lib/utils/filterSummary.ts` | modified: rule through `ruleFor`, labels from options |
| `src/components/QueryRow/index.tsx` | modified: no lookups hook; note on rules failure |
| `src/hooks/useMediaLookups.ts` | deleted |
| `src/pages/media/index.page.tsx`, `src/lib/mediaPageFetcher.ts`, `src/hooks/useMediaResults.ts`, `src/components/BrowseResults/index.tsx` | modified: no `yearRange`, no lookups |
| `src/pages/media/Media.stories.tsx`, `src/components/MediaFilterBar/MediaFilterBar.stories.tsx`, `src/components/BrowseResults/index.stories.tsx` | modified: descriptors carry options and held range; states for an empty filter and mobile ranges |
| `tests/mocks/handlers/media.ts` | modified: rules mock carries options and held range; lookup handlers removed |

### Deliverables
- **S1-1 (H1; U1)** Every pickable filter lists the options the server sends on its rule; with two
  Radarr or Sonarr instances, each id option names its instance.
- **S1-2 (H1, H5; U2)** A saved series query's summary names its tags from the series instance's tags,
  even when a movie tag has the same id.
- **S1-3 (H1, H4; U3)** A pickable rule whose reader finds no values is still served and listed in the
  filter picker; picked, its control shows on desktop and mobile and says there are none as of the
  last refresh (a list never read or failed is reported by the refresh records beside the results).
- **S1-4 (H2; U5)** The year control's placeholder spans the years the library holds across movies and
  series; a title with no year, or a year below 1888, neither sets the span nor matches a year range.
- **S1-5 (H1; U1)** A rule's copy-read options come only from titles of the rule's own content types.
- **S1-6 (H4; U5)** A rule with no group, whatever its key, renders first with its data-type control on
  desktop and mobile, and its chip comes from the same path as every other rule's; a free-text chip
  reads quoted, as the title chip does today. Removing any chip of a picked rule returns the rule to
  the picker.
- **S1-7 (H4; U5)** Every range filter on mobile uses the From/To inputs, each editing one bound, with
  the held range as placeholder when there is one.
- **S1-8 (H1; U1)** A malformed entry in a stored list leaves its rule served with the other entries.

### Expected end state
- One option mechanism: the rule declares it, the rules procedure resolves it, the descriptor carries
  it. No lookup procedure, lookup enum, lookups hook or `Lookups` type remains; nothing in the client
  names a rule key.
- Browse pages carry no `yearRange`.
- Tests expected to change: `useMediaLookups.test.tsx` (deleted);
  `media.lookupRoutes.integration.test.ts` (its release-group and collection cases move to rules-answer
  tests); `rules.integration.test.ts` (pins `lookup`); lookup and `yearRange` cases in
  `media.handler.pinning.integration.test.ts`, `media.filter.integration.test.ts`,
  `library.copy.integration.test.ts`, `BrowseResults.test.tsx`, `useMovies.test.tsx`;
  `MediaFilterBar.test.tsx` (hidden-when-empty case rewritten to listed-when-empty);
  `filterSummary.test.ts`; `mediaUrl.test.ts`; `useMediaView.test.tsx`; the media page tests that mock
  lookups; `MobileYearInputs.test.tsx` (renamed); `asyncStates.test.tsx` and `system.page.test.tsx`
  where they mock lookups; `cypress/e2e/media-poster-abort.cy.ts` (`yearRange` stubs).

### Tests to keep
- `server/__tests__/modules/media/ruleRegistry.test.ts` (undescribable rules are exactly
  `['certification']`) and `server/__tests__/modules/media/ruleScope.test.ts`: they guard that a
  pickable rule with no reader is not served. They call `describeRule` over an empty library copy; never satisfy them by giving a rule an empty list.
- New: a saved number-rule value comes back from the query service as a number.

### Docs and conventions
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone,
  except id-option grouping (active instances, until #286); one range control per layout; the held
  range is a placeholder, never a limit.
- `docs/architecture/api-contract.md`: "provider lookup entries" replaced by per-type rule options.
- `docs/architecture/media-providers.md`: the language-profiles lookup route is gone; options ride on
  the rule.
- `GLOSSARY.md`: the `options` entry replaces `lookup`; add `heldRange` and `readOptions`; deprecated
  names `lookup`, `useMediaLookups`, `yearRange`, `MobileYearInputs`.
- Fracture ledger: the 20 range rules each repeating `inRange(<expr>)` (candidates for `numberOf`);
  `storedChoices` (`providers.procedures.ts:47-61`) as a second reader of the stored lists; grouping
  deciding storage (to #286).
- `docs/architecture/scope-declaration.md`: any citation of lookups.
- Delete `docs/in_progress/mvp/c22-filter-options.md` and this spec when the slice ships;
  `c22-spec-stale-choices.md` moves to #286 as its starting input.

### Out of scope
- Showing a chosen value its rule no longer lists, how a choice is stored, and grouping id options by
  the options: #286 (C23).
- A held range for range rules other than year.
- When the page asks for the rules again after the copy reloads, and the held range carrying the
  copy's freshness: unchanged.
- The size of the rules answer on pages that only summarise filters: accepted by the owner.
- Serving certification through a `distinctValues` reader: a scope decision, not this root.
- Rules declared by providers (`docs/intent/provider-owned-fields.md`).
- A multi-value string option containing a comma can't be chosen faithfully: pre-existing (two CSV
  readers, `multiValueFilter.ts` and `parseCsvStrings`); a note in the PR.

### Open questions
None.

## Closure check

Fresh reviewer (Opus), against Draft 6, the problem statement and the north star:
1. **Closes the problem statement:** holds. Every named symptom maps to a decision or deliverable that removes it; the only thing left is id grouping reading the active instances, the named #286 exception.
2. **Reverses nothing the problem relies on:** holds. Chip removal through `handleRuleChange` merges two clearing paths; grouping on `sources` keeps the storage #286 depends on; the certification guard survives through `describeRule`.
3. **Moves toward the target:** holds (beliefs 8, 9; belief 6 for the empty state). Nit: the held range carries no freshness of its own, out of scope and unchanged from today.
Trace holds: S1-1–S1-8 serve H1, H2, H4, H5 and U1, U2, U3, U5; H3, U4, D4 moved to #286.

Closed.

## Outcome

Converged. Four rounds, a scope change, then one round and the closure check. **Draft 6 is the spec.**
Nits left standing: the held range's freshness (out of scope); the comma-in-a-value CSV split
(pre-existing, a PR note).
