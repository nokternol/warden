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
- **U3** A rule with no values in the library is still listed in the filter picker; its control says there are none.
- **U4** A selected value no longer among the options still shows and can be cleared.
- **U5** The year control's bounds come from the year rule, spanning the years the library holds across
  its content types; the filter bar finds no rule by key.

Roots (on #274): **R1** a served rule does not carry what its control needs; **R2** a chosen value is
shown only by matching a currently listed option.

## Model
What Warden must know:
- **K1 A rule's options:** the values the owner can pick for a rule, each with its label and, for an
  instance-minted id, the instance it belongs to. Either fixed by the rule or read from the copy.
- **K2 A rule's held range:** for a range rule that reads one number per title, the span of that
  number over the copy's titles of the rule's content types, or none when no title holds one.
  ("Bounds" already means the owner's chosen ends of a range.)
- **K3 The owner's choice:** the values chosen in a filter. Owned by the address bar on the Media page
  (C14) and by the saved query elsewhere. Unchanged here.

What Warden must decide:
- **D1 What a control shows:** the rule's options, plus every chosen value that is not among them,
  marked as unlisted. Shared by every pickable control and every summary. "Unlisted" claims
  no cause: the value may be deleted, its instance inactive, or a fixed value retired.
- **D2 Where a rule is placed:** by its group; a rule with no group sits in the bar's top row.
- **D3 How an option is identified:** by value, and by instance for an instance-minted id
  (`optionKey`, unchanged).
- **D4 How a choice is stored:** never so that a chosen id could match another instance's id. A
  selection that cannot be stored faithfully, an unlisted id included, narrows to the instance of
  the value just changed (the existing narrowing rule), dropping the rest.

Events:
- The copy reloads (scheduled refresh, provider saved or removed, a run): options and held ranges change.
  One rules answer reads one copy, so the rules, their options and held ranges always agree with each other.
  When the page asks for the rules again is unchanged by this slice.
- A service deletes a tag or profile: after the next refresh its option is gone; a filter that has chosen it
  shows it as unlisted (D1) until the owner clears it.
- The owner selects or deselects: written to the choice's owner (K3). An unlisted chosen value is
  kept unless the owner deselects it.
- Two instances mint the same id: options stay apart by instance (D3).
- The rules answer fails: the page reports the rules failure, as today; there is no separate
  "filter options" failure.

## Homes
- **H1 (K1; U1, U3; R1)** The rule in the rule registry declares its options: a fixed list (`options`),
  or a reader (`readOptions`) that reads them from the copy (each active instance's stored lists for instance-minted ids, labels
  kept, unused ones included; distinct values held by titles of the rule's own content types for
  strings). The rules procedure resolves every rule's options from the one copy it reads for
  `suppliedFor`. The descriptor carries `options` for every pickable data type in one shape:
  `{ value, label, providerId?, providerName? }`, where `value` has the type of the filter value
  (number for instance ids and number rules, string for strings). An empty list is a valid answer.
  A pickable rule with no option source has no descriptor, so it is not served; the scope declaration
  defers it (`certification`), and the scope test keeps the two equal.
- **H2 (K2; U5; R1)** A range rule may declare `numberOf(item)`. Its predicate is built from it, so
  filtering and the held range read one value. The rules procedure gives its descriptor
  `heldRange: { min, max } | null`. Year declares it, and its `>= 1888` guard moves into it.
- **H3 (D1; U2, U4; R2)** One pure client function gives a control's entries from a rule and a chosen
  value: the options, then each chosen value not among them, marked as unlisted (D1).
  The id control stores through D4.
  Every pickable control (multi-select, option list) and the filter summary read it.
- **H4 (D2; U5; R1)** The filter bar places a rule by its group alone; no-group rules render with the
  same data-type controls as grouped rules, on desktop and mobile. Every range renders
  `NumberRangeFilter` on desktop and `MobileRangeInputs` (renamed from `MobileYearInputs`) on mobile,
  with the held range from the descriptor as placeholder; a range with no held range shows
  "Min"/"Max". (Owner, 2026-12-08: the touch-
  friendly From/To inputs year has on mobile become the one mobile range control.) A no-group string rule keeps the search-box look.
- **H5 (U2; R1)** The filter summary finds a rule by key and content type, and labels values through H3.

## Faults it removes
- One fault, R1: 13 lookup procedures; the client hooks calling them; the filter bar's per-lookup
  switches and by-service picking; the summary flattening movie and series lists and finding a rule by
  key alone (so a series tag takes a movie tag's label: both rules are keyed `tagIds`); the client
  deciding which rules to offer from lookup results; year span riding every results page; title and
  year found by key. Fixed and copy-read options become one field.
- One fault, R2: a stale id vanishes from the multi-select; a stale string can't be deselected one by
  one; an option-list chip with a stale value shows no label.

## What it makes wrong
- `contract/media.ts`: the 13 lookup procedures, `lookup` on the descriptor, `InstanceIdLookupSchema`,
  `StringLookupSchema`, `MediaTagSchema`/`MediaProfileSchema` if nothing else reads them,
  `yearRange` in the browse page, `_everyLookupIsAProcedure`.
- `server/modules/media/media.procedures.ts`: the lookup handlers (their reading becomes option
  readers), `computeYearRange`.
- `server/modules/media/ruleRegistry.ts`: `lookup` on `MediaRule`; `toDescriptor` takes resolved
  options and held range.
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

## Amendments
- 2026-12-08, from the spec reviews, agreed by the owner: names `numberOf`, `heldRange`, `readOptions`
  ("source" is reserved for the media-source role, "bounds" for the owner's chosen ends, `valueOf`
  is inherited by every object); "unlisted" in place of "no longer in the library" ("offered" already means not deferred by the scope declaration); "chosen", never "held", for the owner's side ("held" is the library's, as in `heldRange`); D4; every
  range uses one control per layout.

- 2026-12-08, scope change agreed by the owner: root R2, outcome U4, home H3 and decision D4 move to
  #286 (C23). A stored choice naming at most one instance drops choices across instances; the owner
  decided each chosen id remembers its instance, the final shape. H3 is built there on that shape and
  D4 is replaced by it. This slice builds R1 (U1, U2, U3, U5; H1, H2, H4, H5).

- 2026-12-08, scope cut agreed by the owner: a picked range returns to the filter picker as today
  (on a committed clear), with no new mobile lifecycle; id options keep grouping by the active
  instances until #286, where grouping moves to the options once storage no longer depends on it.

## Accepted cost
Every rules answer carries every rule's full option list, so pages that only summarise filters (the
queries and automations lists) download more than they show, likely tens of KB per visit. Accepted by
the owner 2026-12-08: one answer and one way of working outweigh it; a second, lazy way to fetch long
lists would reopen R1.

## Open questions
None about intent. The wording for an unlisted value is settled in the UI pass.

## Out of scope
- Rules declared by providers rather than one server list (`docs/intent/provider-owned-fields.md`).
- "Status" sorting on a different fact per content type (`media.sort.ts`).
- When the page asks for the rules again after the copy reloads.
