# C22: A filter carries what the page needs to show it (design)

Issue #274. The agreed design for this slice. The spec and the cycles take it as given; anything that
contradicts it comes back here. Delete this file when C22 ships.

## Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading for the
  Media page (2026-12-06): a filter carries what the page needs to show it, so a new filter appears
  with no page change.
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 5: Warden owns what the owner makes in it (conditions), and must never lose these.

## Outcome (on #274)
- **U1** Each served rule carries its options; with two instances of a content type, each option names
  its instance.
- **U2** A saved query's summary labels its values from its own content type's options.
- **U3** A rule with no values in the library is still offered; its control says there are none.
- **U4** A selected value no longer among the options still shows and can be cleared.
- **U5** The year control's bounds come from the year rule, spanning the years the library holds across
  its content types; the filter bar finds no rule by key.

Roots (on #274): **R1** a served rule does not carry what its control needs; **R2** a chosen value is
shown only by matching a currently offered option.

## Model
What Warden must know:
- **K1 A rule's options:** the values the owner can pick for a rule, each with its label and, for an
  instance-minted id, the instance it belongs to. Either fixed by the rule or read from the copy.
- **K2 A rule's bounds:** for a range rule that reads one number per title, the span of that number
  over the copy's titles of the rule's content types, or none when no title holds one.
- **K3 The owner's choice:** the values a filter holds. Owned by the address bar on the Media page
  (C14) and by the saved query elsewhere. Unchanged here.

What Warden must decide:
- **D1 What a control shows:** the rule's options, plus every chosen value that is not among them,
  marked as no longer in the library. Shared by every pickable control and every summary.
- **D2 Where a rule is placed:** by its group; a rule with no group sits in the bar's top row.
- **D3 How an option is identified:** by value, and by instance for an instance-minted id
  (`optionKey`, unchanged).

Events:
- The copy reloads (scheduled refresh, provider saved or removed, a run): options and bounds change.
  One rules answer reads one copy, so the rules, their options and bounds always agree with each other.
  When the page asks for the rules again is unchanged by this slice.
- A service deletes a tag or profile: after the next refresh its option is gone; a filter holding it
  shows it as no longer in the library (D1) until the owner clears it.
- The owner selects or deselects: written to the choice's owner (K3). A chosen value not offered is
  kept unless the owner deselects it.
- Two instances mint the same id: options stay apart by instance (D3).
- The rules answer fails: the page reports the rules failure, as today; there is no separate
  "filter options" failure.

## Homes
- **H1 (K1; U1, U3; R1)** The rule in the rule registry declares its options: a fixed list, or a source
  that reads them from the copy (each active instance's stored lists for instance-minted ids, labels
  kept, unused ones included; distinct values held by titles of the rule's own content types for
  strings). The rules procedure resolves every rule's options from the one copy it reads for
  `suppliedFor`. The descriptor carries `options` for every pickable data type in one shape:
  `{ value, label, providerId?, providerName? }`, where `value` has the type of the filter value
  (number for instance ids and number rules, string for strings). An empty list is a valid answer.
  A pickable rule with no option source has no descriptor, so it is not served; the scope declaration
  defers it (`certification`), and the scope test keeps the two equal.
- **H2 (K2; U5; R1)** A range rule may declare `valueOf(item)`. Its predicate is built from it, so
  filtering and bounds read one value. The rules procedure gives its descriptor `bounds: { min, max } |
  null`. Year declares it, and its `>= 1888` guard moves into it.
- **H3 (D1; U2, U4; R2)** One pure client function gives a control's entries from a rule and a chosen
  value: the options, then each chosen value not among them, labelled as no longer in the library.
  Every pickable control (multi-select, option list) and the filter summary read it.
- **H4 (D2; U5; R1)** The filter bar places a rule by its group alone; no-group rules render with the
  same data-type controls as grouped rules, on desktop and mobile. A range renders `NumberRangeFilter`
  on desktop and `MobileRangeInputs` (renamed from `MobileYearInputs`) on mobile, with bounds from the
  descriptor; null bounds show "Min"/"Max". A no-group string rule keeps the search-box look.
- **H5 (U2; R1)** The filter summary finds a rule by key and content type, and labels values through H3.

## Faults it removes
- One fault, R1: 13 lookup procedures; the client hooks calling them; the filter bar's per-lookup
  switches and by-service picking; the summary flattening movie and series lists and finding a rule by
  key alone (so a series tag takes a movie tag's label: both rules are keyed `tagIds`); the client
  deciding which rules to offer from lookup results; year bounds riding every results page; title and
  year found by key. Fixed and copy-read options become one field.
- One fault, R2: a stale id vanishes from the multi-select; a stale string can't be deselected one by
  one; an option-list chip with a stale value shows no label.

## What it makes wrong
- `contract/media.ts`: the 13 lookup procedures, `lookup` on the descriptor, `InstanceIdLookupSchema`,
  `StringLookupSchema`, `MediaTagSchema`/`MediaProfileSchema` if nothing else reads them,
  `yearRange` in the browse page, `_everyLookupIsAProcedure`.
- `server/modules/media/media.procedures.ts`: the lookup handlers (their reading becomes option
  sources), `computeYearRange`.
- `server/modules/media/ruleRegistry.ts`: `lookup` on `MediaRule`; `toDescriptor` takes resolved
  options and bounds.
- `src/hooks/useMediaLookups.ts` (deleted), `useFilterSummaryLookups`, `FilterSummaryLookups`, both
  `Lookups` declarations, `bySource`, `hasChoices`, `idOptions`, `stringOptions`, the "filter options"
  error row on the Media page, `yearRange` in `mediaPageFetcher.ts`, `useMediaResults.ts`,
  `BrowseResults`.
- `src/components/MediaFilterBar/index.tsx` lines finding title and year by key.
- Tests and stories that pin lookups, `hasChoices`, `yearRange` or string-valued number options.
- Docs: `docs/architecture/media-page.md` (the filter bar renders every rule from its descriptor
  alone), `GLOSSARY.md` (`options`/`lookup` entry), `docs/architecture/scope-declaration.md` if it
  cites the lookup list.

## Next-change check
A new provider fact with pickable values: add one rule to the registry with its option source. No
contract, procedure, hook, filter bar or summary change. Moving rules into providers themselves is the
later step in `docs/intent/provider-owned-fields.md`.

## Open questions
None about intent. The wording for a value no longer in the library is settled in the UI pass.

## Out of scope
- Rules declared by providers rather than one server list (`docs/intent/provider-owned-fields.md`).
- "Status" sorting on a different fact per content type (`media.sort.ts`).
- When the page asks for the rules again after the copy reloads.
