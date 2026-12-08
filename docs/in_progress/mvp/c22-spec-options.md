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
