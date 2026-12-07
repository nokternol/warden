# C22 — Filters carry their own options (starting design)

Issue #274. The starting design for this slice's own diagnosis and spec loop: the parts of the C14
spec's Draft 8 that belong to this root, taken as they were hardened there. It is input, not a
hardened spec; delete this file when C22 ships.

## Target
- `docs/north-star/purpose.md`, belief 9: "Adding a service adds facts and actions, and changes nothing
  else. It needs no new kinds of condition or automation and no special cases." Owner's reading for the
  Media page (2026-12-06): the system reads the configured providers and reacts; a filter carries what
  the page needs to show it, so a new filter appears with no page change.
- Belief 8: "Each idea has one name and one way of working, in what the owner sees, how services are
  reached and how Warden is built. Two ways of answering one question is a defect, however well each
  works."

## Problem
Serving is not generic: each rule's options come from one of 13 named lookup procedures, two of them
split by service (`radarr`/`sonarr`), and the client declares a `Lookups` type twice and a switch per
lookup. A rule with a new option list needs the contract, server, client hook and filter bar changed.
The year control's bounds come from the browse response, and the filter bar finds title and year by
key.

Fixed when: the filter bar shows any rule from its descriptor alone.

## Built by C14 (stands)
- `api.media.rules` (one call, no content type) serves every offered rule, each with `suppliedFor`,
  from `offeredSuppliersOf` beside `suppliersOf` in `ruleRegistry.ts`; filter readiness's no-provider
  finding uses the same function.
- The Media URL (`src/lib/mediaUrl.ts`) is the only holder of the owner's choice; `canOpenInMedia`
  lives there. The page structure is in `docs/architecture/media-page.md`.

## Draft 8's decision on options (to harden here)
- **Options for every data type with pickable values, one shape:** `{ value: string | number, label,
  providerId?, providerName? }`.
- **Sources:** instance-ids options come from each active instance of the content type's source, from
  its stored lists (labels kept, unused tags included), with the id as a number `value`. A number
  rule's options carry numbers, so an option's `value` always has the type of the filter value. String
  options are the distinct values held by titles of the rule's own content types.
- A multi-value rule with no option source has no descriptor, so it is not served; the scope
  declaration defers it (`certification`), and the scope test keeps the two equal.
- **An empty source is a valid answer** (belief 6): the rule is served and its control says there are
  none in the library.
- **Bounds:** a range rule may declare `valueOf(item): number | undefined`; its predicate is then built
  from it (`inRange(valueOf(item), value)`), so filtering and bounds read one value, and its descriptor
  carries `bounds: { min, max } | null`, the span of `valueOf` over the copies of its content types.
  Year declares it (the `>= 1888` guard moves into it); other range rules carry no bounds until they
  declare one. `yearRange` leaves the browse response and `computeYearRange` goes.
- **Placement by absence:** a rule with no `group` (today title and year) is placed in the bar's top
  row; it renders with the same data-type controls as grouped rules on desktop and mobile (a range uses
  `NumberRangeFilter` on desktop and `MobileRangeInputs`, renamed from `MobileYearInputs`, on mobile;
  null bounds show "Min"/"Max"; a no-group string rule keeps the search-box look). The filter bar finds
  no rule by key.
- The server maps a rule's `lookup` to its source internally; the descriptor carries no `lookup`.
- **Stale selections:** a control shows a selected value that is not among its options as selected, so
  it can be cleared there; editing the selection keeps such a value unless the owner deselects it.
- **Deletes:** the 13 lookup procedures, `_everyLookupIsAProcedure`, `useMediaLookups`,
  `useFilterSummaryLookups`, `FilterSummaryLookups`, both `Lookups` declarations, `bySource`,
  `hasChoices` and the per-lookup switches.
- Which services supply a rule stays on the server; the descriptor carries no provenance.

## Behaviours
1. A multi-value filter offers the options the server sends for it; with two instances, each option
   names its instance.
2. A saved series query's summary names its tags from the series instance, even when a movie tag has
   the same id.
3. A filter whose rule holds no values in the library still shows its control, saying there are none.
4. A selected value that is no longer among a filter's options still shows and can be cleared, for an
   instance-ids rule and for a number rule.
5. The year control spans the years the library holds across the content types the year rule covers.

## Key files
| File | Role |
|---|---|
| `contract/media.ts` | descriptor `options` for all, `bounds`; `lookup` and lookup procedures removed; browse output loses `yearRange` |
| `server/modules/media/media.rules.procedures.ts` | serves options per rule |
| `server/modules/media/media.procedures.ts` | lookup handlers become option sources behind the rules procedure; `computeYearRange` goes |
| `server/modules/media/ruleRegistry.ts` | `toDescriptor` takes the rule's options |
| `src/components/MediaFilterBar/index.tsx` | renders options from the descriptor; finds no rule by key |
| `src/components/MediaFilterBar/instanceSelection.ts` | a selected id with no option stays shown |
| `src/components/filters/MobileYearInputs/` → `src/components/filters/MobileRangeInputs/` | mobile range inputs for any range rule |
| `src/components/filters/NumberRangeFilter/index.tsx` | used for no-group ranges, bounds from the descriptor |
| `src/lib/utils/filterSummary.ts` | rule by key and content type, labels from options |
| `src/hooks/useMediaLookups.ts` | deleted |

## Docs
- `docs/architecture/media-page.md`: the filter bar renders every rule from its descriptor alone.
- `GLOSSARY.md`: update the `options`/`lookup` entry.
- `docs/intent/provider-owned-fields.md` holds the later step, a provider bringing its own rules and
  options; out of scope here.

## Out of scope
- Rules declared by providers rather than one server list (`MEDIA_RULES`): the intent doc.
- "Status" sorting on a different fact per content type (`media.sort.ts`).
