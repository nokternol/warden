# C22 spec 2 of 2: a chosen value shows even when no longer offered (log)

Append-only spec log for issue #274, root R2. Design: `docs/in_progress/mvp/c22-filter-options.md`
(agreed 2026-12-08). Built after spec 1 (`c22-spec-options.md`), whose descriptor options it reads.

## Draft 1

### Target
- `docs/north-star/purpose.md`, belief 5: "Warden owns only what the owner makes in it: connections,
  conditions, automations and the history of what Warden did. It must never lose these."
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."

### Problem statement
A chosen value has no display of its own; it is shown only by matching a currently offered option
(root R2). When a service deletes a tag or profile, or no title holds a genre any more, the filter
still holds and applies the value, but the control does not show it: an id vanishes from the
multi-select, a string can't be unticked on its own, an option-list chip has no label, and a summary
falls back to "N selected". The owner can neither see nor clear part of a condition they made.
Fixed when every pickable control and every summary shows each chosen value, offered or not, and the
owner can clear it there.

### Design
`docs/in_progress/mvp/c22-filter-options.md`, home H3. This spec does not restate or change it.

### Decisions
- **S2-D1 One function.** `controlEntries(rule, value)` in `src/lib/ruleEntries.ts` (new): "the entries
  a control for this rule lists, given the value held". It owns no data. It returns the rule's options,
  then one entry per chosen value not among them, `{ value, label, providerId?, gone: true }`. Matching
  uses the option identity: value and, for an instance-minted id, the value's `providerId` when it
  names one. An unqualified id that matches no option yields one gone entry with no instance.
- **S2-D2 Gone label.** A gone entry's label is the value itself for strings, and the id for ids and
  numbers; controls mark it as no longer in the library. Final wording is settled in the UI pass.
- **S2-D3 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the active-filter chip label, and `summarizeFilters` all read
  `controlEntries`. `selectedKeys` keeps gone ids selected.
- **S2-D4 Keeping.** Editing a selection keeps a gone value unless the owner deselects it;
  `storedSelection` treats a gone id as chosen in its stored instance.

### Key files
| File | Role |
|---|---|
| `src/lib/ruleEntries.ts` | new: `controlEntries` (pattern: `src/lib/utils/filterSummary.ts`) |
| `src/components/MediaFilterBar/index.tsx` | modified: controls and chip labels read `controlEntries` |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: gone ids stay selected and stored |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders a gone entry, marked |
| `src/components/filters/OptionFilter/index.tsx` | modified: renders a gone entry, marked |
| `src/lib/utils/filterSummary.ts` | modified: labels through `controlEntries` |

### Deliverables
- **S2-1 (H3; U4)** A tag or profile deleted in its service, still chosen in a filter, shows in the
  filter's control marked as no longer in the library, and unticking it removes it from the filter.
- **S2-2 (H3; U4)** The same holds for a genre or other string no title holds any more, and for a
  number option no longer offered.
- **S2-3 (H3; U2)** A saved query's summary names every chosen value, marking any no longer in the
  library, instead of falling back to a count.
- **S2-4 (H3; U4)** Choosing another value in a filter keeps a gone value chosen.

### Expected end state
One function decides a control's entries; no control or summary builds its own list from options.
Tests expected to change: `MediaFilterBar.test.tsx`, `instanceSelection` tests, `filterSummary.test.ts`
cases that assert a count fallback for unknown ids.

### Tests to keep
None yet.

### Docs and conventions
`docs/architecture/media-page.md`: a control lists its options and every chosen value, marking those
no longer in the library.

### Out of scope
- Final wording and look of a gone entry: the UI pass.
- Warning that a query holds a gone value (query health): not asked for.

### Open questions
None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | R2 | S2-D1 matches a chosen value to an option by value and `providerId` in `controlEntries`. `selectedKeys` in `src/components/MediaFilterBar/instanceSelection.ts:13-21` already does the same match (`ids.includes(o.id) && (providerId === undefined \|\| o.providerId === providerId)`). The spec keeps both. That is two ways to answer "which option does this value select", and belief 8 calls that a defect. | A chosen id that is not offered is still found and shown. | Give `controlEntries` the one matcher. Derive `selectedKeys`, and the gone-entry test, from it. Or make `selectedKeys` the matcher and have `controlEntries` call it. |
| O2 | minor | R2 | S2-D3 and S2-D4 describe a second step beyond S2-D1. They say "selectedKeys keeps gone ids selected" and "storedSelection treats a gone id as chosen in its stored instance". Both fall out for free if the id control passes `controlEntries` output (options plus gone entries) into the existing `selectedKeys` and `storedSelection`, since gone entries carry `providerId` from the value. The spec presents this as separate rework of the faithful-storage logic, and the builder may rewrite `storedSelection` when it needs no change. An unqualified gone entry (`providerId` undefined) is the one case that needs a check. | S2-4: choosing another value keeps a gone value chosen. | Say that `instanceSelection.ts` stays unchanged. The id control feeds it the merged entries. Add one test for the unqualified gone id, and change the module only if that test fails. |
| O3 | nit | R2 | `controlEntries` builds the full entry list (options plus gone). The chip label and the summary only need one value's label. The summary would copy the whole option list per filter, which is trivial at these sizes. | One answer for every reader (D1). | Keep the single function. No change needed beyond naming what it returns. |
| O4 | nit | R2 | The new file is `ruleEntries.ts` but the function is `controlEntries`, so there are two names for one idea. | Findability by grep or graph. | Name the file after the function, for example `controlEntries.ts`. |

Nothing rises above minor. The spec is lean and consistent with the design. It adds no mechanism beyond H3, and it reaches no blocker against belief 5 or 8. I found no design-level finding and no target question.

Fractures noticed: `src/lib/utils/filterSummary.ts:20-40` (`namesOf`) and `src/components/MediaFilterBar/instanceSelection.ts:13-21` both match an id to an option on id and `providerId`. Spec 1 and this spec remove the first.

## Round 1 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | R2 (U4, S2-D4, S2-4) | yes | yes | S2-D4 says `storedSelection` "treats a gone id as chosen in its stored instance", but it doesn't say how a gone id is stored. As written, an edit can widen the filter to match a different tag. Case 1: the value names a deleted instance (`{providerId:2, ids:[5]}`) and one instance is left, so the control is ungrouped. The owner ticks 1:7. The chosen ids span two providers, so `providerId` comes out undefined, and ungrouped controls always store `{ids}`. The result is `{ids:[5,7]}`, and id 5 now matches instance 1's tag 5, which the owner never chose. Saved as a query, this changes what an automation deletes. Case 2 (grouped): if the gone id's number is also a live id in another instance, the existing "unfaithful" check narrows to the changed instance and silently drops the gone value. That contradicts S2-4. `InstanceScopedValue` holds only one `providerId`, so a qualified gone id plus another instance's id cannot be stored faithfully. S2-4 cannot hold in every case. | `src/components/MediaFilterBar/index.tsx:395-397` (`grouped && providerId !== undefined ? {providerId, ids} : {ids}`); `src/components/MediaFilterBar/instanceSelection.ts:35-47`; `contract/schemas.ts:43-48`; `docs/architecture/provider-roles-and-identity.md:348-350` ("Deleting a provider leaves the `providerId` … it never widens to another instance's ids") | State the storage rule. A gone id joins the faithfulness and qualification checks as an option of its own `providerId`, in ungrouped mode too. A value is never stored unqualified when doing so would let a held id match another instance. Where both can't be kept, the existing narrowing rule decides and drops the gone value, and S2-4 gets that exception. Add tests: (a) a value qualified to a deleted instance, plus a tick in the remaining instance, never stores `{ids}` unqualified; (b) grouped, with an id collision. |
| H2 | major | R2 (D1, belief 8) | yes | yes | `controlEntries` returns the list of entries but doesn't mark which are chosen. Each reader (`selectedKeys`, the chip, the summary) would still match held values against the entries itself. S2-D3 even asks `selectedKeys` to find gone ids on its own. So "is this held value among the options, and which entry is it" gets answered in three or four places, while the Expected end state claims there is one. | `instanceSelection.ts:14-22` (`selectedKeys` matches ids and providerId itself); `filterSummary.ts:35-40` and `index.tsx:257-259` each run their own `find`; S2-D1 entry shape has no chosen flag | Each entry carries `chosen` (plus offered or not). `selectedKeys` is then derived from the entries or deleted. The chip and the summary read the chosen entries, and no reader matches values itself. |
| H3 | major | R2 (U2, S2-3) | yes | yes | The spec only defines `controlEntries` for a rule that has options. The summary formats every filter, and it often has no rule (rules still loading: `rules` is undefined and defaults to `[]`; or the rule isn't served) or a rule without options (free-text title, boolean, range). If missing options are read as an empty list, every held value is marked "no longer in the library". That happens on the queries list while rules load, and to title text always. It fails silently. | `src/components/QueryRow/index.tsx:29-33` (`rules` undefined until loaded, summary computed anyway); `filterSummary.ts:72-83` (`rules = []` default, `rule` may be undefined); title is a no-options `string` rule (`index.tsx:315-323`) | State that a value is marked not offered only against a served rule that has an option list. With no rule, or a rule without options, the value shows as held, unmarked, as today. Add a summary test with rules not yet loaded. |
| H4 | major | R2 | yes | no | Naming. **`controlEntries`**: "the entries a pickable control lists for a rule, given the held value". Owns no data. Interacts with descriptor `options`, the filter value, `MultiSelectFilter`, `OptionFilter`, `conditionLabel`, `summarizeFilters`, `selectedKeys`/`storedSelection`. It fails as a name: the chip and the summary read it and aren't controls; the file `ruleEntries.ts` names it differently from the function; and "entries" already means `PickerEntry` and section entries in the same component. **`gone`**: "a held value not among the rule's current options". It names a state, which the glossary's naming principle rejects, and the glossary already uses "removed" for copies no longer held. It also asserts a cause the function can't know (see H6). | `GLOSSARY.md:10-13` ("states are not names"); `GLOSSARY.md:99` ("marked removed"); `src/components/MediaFilterBar/index.tsx:120,126,540-550` (`entries`, `PickerEntry`); grep for `controlEntries`, `ruleEntries`, `gone` in src, server and contract: no hits | Use `choiceOptions(rule, value)` in `src/lib/choiceOptions.ts`: "the options a rule shows for the owner's choice: its offered options, then each chosen value not offered". "Choice" is the design's K3 term. Each entry carries `chosen: boolean` and `offered: boolean` in place of `gone: true`. Add a GLOSSARY entry. |
| H5 | minor | R2 (S2-D3) | yes | no | "The active-filter chip label reads `controlEntries`" doesn't say which chip. Multi-value chips show a count (`label · N`) and work today. Only the option-list chip breaks: it returns null, so the whole chip disappears and the "Filtering by N conditions" count is off by one. A builder may rewrite the multi-value chips to list names, which is out of scope. | `index.tsx:257-259` (null when not found); `index.tsx:263-268` (count); `index.tsx:668-669` (`if (!label) continue`) | Name the option-list (`string`/`number`) chip. State that multi-value chips keep the count. Add a test that a held option-list value not offered still has a chip and clearing it removes the filter. |
| H6 | minor (`design`) | R2 (D1) | yes | no | Design D1 labels every held value that isn't offered "no longer in the library". That is false in two cases: (a) a value qualified to an inactive instance. Instance options come only from active instances, so the tag still exists, and filter readiness already reports `inactive-instance`. (b) Fixed-list values (`requestStatus`, `seriesType`, `radarrStatus`) were never library data. Showing something untrue works against belief 6 ("Everything Warden shows … says how current it is"). | Design H1 ("each active instance's stored lists"); `docs/architecture/provider-roles-and-identity.md:346-350`; `server/modules/media/ruleRegistry.ts:512-518, 592-596, 745-750` | Raise with the design. The function should decide only "not offered". The wording is left to the UI pass, which must not claim deletion. |
| H7 | minor | R2 | yes | no | The gone-entry shape has no `providerName`. When a tag is deleted but its instance is still active and the control is grouped by instance, the entry falls under a headingless group, cut off from the instance it belongs to. | S2-D1 shape `{ value, label, providerId?, gone }`; `MultiSelectFilter/index.tsx:47-57` (groups by `group`); `index.tsx:389-391` (group = `providerName`) | A not-offered entry takes its instance's name from the active sources when that instance is active. Otherwise it is listed without a heading. |
| H8 | minor | R2 | yes | no | The spec's Docs section names only `media-page.md`. `provider-roles-and-identity.md` describes how the client selects and stores instance-qualified values, which S2-D4 changes. There is also no GLOSSARY entry for the new term. | `docs/architecture/provider-roles-and-identity.md:352-358`; CLAUDE.md "Editing the behavior of a file" trigger | Add that doc (how a held value that isn't offered is shown and stored, and that it never widens), and the GLOSSARY entry from H4. |

No target questions: H1 can be decided from belief 5 and the documented "never widens" rule, with no new north-star statement.

Fractures noticed:
- One comma-separated codec, two parsers: `src/lib/multiValueFilter.ts:15-22` says it is "the only place that string is read", but `server/modules/media/ruleRegistry.ts:93-98` (`parseCsvStrings`) splits the same string separately. Neither handles a value containing a comma, so a chosen studio like "X, Inc." splits in two. After this change it will show as two not-offered entries, "X" and "Inc." (out of scope).
- `src/components/filters/MultiSelectFilter/index.tsx:85` renders nothing when there are no options. This bears on U3 in the sibling spec, and it would also hide a control holding only not-offered values if the entries weren't passed in.

## Round 1 · Proof

- **H1** holds, both cases. Harness (throwaway, `src/components/MediaFilterBar/__tests__/zz-proof-h1.test.ts`, deleted): `storedSelection([live 1:7, notOffered 2:5], ['2:5'], ['2:5','1:7'])` → `{"ids":[7,5]}` (unqualified; the control's ungrouped branch stores `{ids}`), so id 5 would match instance 1's id space. With a live 1:5 also offered: → `{"ids":[7],"providerId":1}`, dropping 2:5. Today the not-offered id is not selected at all, so ticking 1:7 already stores `{ids:[7]}` and silently drops it.
- **H2** holds by reading: `selectedKeys` (`instanceSelection.ts:14-22`), the option-list chip (`index.tsx:257-263`) and `namesOf` (`filterSummary.ts:35-40`) each match a value to options themselves; S2-D1's entry has no chosen flag. Rests on the spec's own wording, not behaviour.
- **H3** holds: `QueryRow/index.tsx:29-31` calls `summarizeFilters(query.filters, rules, …)` while `rules` is undefined; `filterSummary.ts:75-81` defaults to `[]`, so `rule` is undefined. A rule-less value read as not offered would be marked on every row while rules load.
- **H5** holds: `index.tsx:263` returns null for an option-list value not among options; `index.tsx:668-669` skips a null label, so the chip and its count vanish.
- **H6** holds: instance options come only from active instances (design H1), and filter readiness reports an inactive instance separately; fixed-list values are not library data. Settled within the design: the function decides "not offered" only; the design's wording "no longer in the library" was already left to the UI pass.
- **H7** holds: `MultiSelectFilter` groups by `group` (`index.tsx:389-391` passes `providerName`); a not-offered entry has none.
- **O1** (= H2) and **O2** hold in part: matching moves to one function (H2). `storedSelection` does need a rule change for H1, so O2's "unchanged" is disproven by H1's harness.
- **H4** holds: `GLOSSARY.md:10-13` states are not names; "entries" already names `PickerEntry` and section entries in `MediaFilterBar`.
- **H8** holds: `docs/architecture/provider-roles-and-identity.md` describes how instance-qualified values are selected and stored.

## Draft 2

### Responses to round 1
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | S2-D4 states the storage rule (design D4): never stored so that a held id could match another instance; a choice that can't be stored faithfully, a not-offered id included, narrows to the instance of the value just changed. S2-4 states that exception. Two tests named. | Proof H1; design D4, agreed 2026-12-08 |
| H2 | Each entry carries `chosen` and `offered`; `selectedKeys` is derived from the entries; no reader matches a value to options itself. | Proof H2 |
| H3 | A value is marked not offered only against a served rule with an option list; with no rule, or no list, it shows unmarked as today. Test named. | Proof H3 |
| H4 | Renamed `choiceOptions(rule, value)` in `src/lib/choiceOptions.ts`; `chosen` and `offered` replace `gone`. GLOSSARY entry added. | Proof H4 |
| H5 | Only the option-list (`string`/`number`) chip changes; multi-value chips keep their count. Test named. | Proof H5 |
| H6 | "Not offered" in place of "no longer in the library" (design amended). | Proof H6; design amended |
| H7 | A not-offered id entry takes its instance's name when that instance is active, else no group. | Proof H7 |
| H8 | `provider-roles-and-identity.md` and GLOSSARY added to Docs. | Proof H8 |
| O1 | Done with H2: `choiceOptions` is the one matcher. | Proof H2 |
| O2 | Disproven: `storedSelection` must change for H1. | Proof H1 |
| O3 | No change. | nit |
| O4 | File named after the function. | — |

### Target
- `docs/north-star/purpose.md`, belief 5: "Warden owns only what the owner makes in it: connections,
  conditions, automations and the history of what Warden did. It must never lose these."
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 7: "Destructive actions are the owner's choice, and accountable." A filter widened to an
  instance the owner did not choose makes an action act on titles they never chose.

### Problem statement
A chosen value has no display of its own; it is shown only by matching a currently offered option
(root R2). When a service deletes a tag or profile, or no title holds a genre any more, the filter
still holds and applies the value, but the control does not show it: an id vanishes from the
multi-select, a string can't be unticked on its own, an option-list chip has no label, and a summary
falls back to "N selected". The owner can neither see nor clear part of a condition they made.
Fixed when every pickable control and every summary shows each chosen value, offered or not, and the
owner can clear it there.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its 2026-12-08 amendments), home H3 and decision D4.

### Decisions
- **S2-D1 One function.** `choiceOptions(rule, value)` in `src/lib/choiceOptions.ts` (new): "the options
  a rule shows for the owner's choice: its offered options, then each chosen value not offered". It
  owns no data. Each entry is a descriptor option plus `chosen: boolean` and `offered: boolean`. It is
  the one place a held value is matched to an option: by value (a number rule's value read with
  `heldNumber`), and for an instance-minted id by the value's `providerId` when it names one. `offered`
  is false only when the rule has an option list that lacks the value; with no rule or no option list,
  held values come back chosen and offered, unmarked, as today.
- **S2-D2 Not-offered entries.** Label: the value itself for strings, the id for ids and numbers. An id
  entry carries the held value's `providerId` when it names one, and that instance's `providerName`
  when the instance is active (from the media sources), so a grouped control files it under its
  instance; otherwise it has no group. Controls mark it as not offered; the wording is settled in the
  UI pass and claims no cause.
- **S2-D3 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the option-list chip label and `summarizeFilters` read `choiceOptions`.
  `selectedKeys` is derived from the chosen entries. Multi-value chips keep their count.
- **S2-D4 Storing.** `storedSelection` takes the entries, not-offered ones included, and stores per
  design D4, in grouped and ungrouped mode alike: a not-offered id qualified to an instance counts as
  that instance's option. If the chosen entries span instances and storing them would let a held id
  match another instance's id (unqualified storage of ids from more than one instance where any is not
  offered, or the existing id-collision case), the selection narrows to the instance of the value just
  changed. Otherwise a gone value stays chosen when another value is picked.

### Key files
| File | Role |
|---|---|
| `src/lib/choiceOptions.ts` | new: `choiceOptions` (pattern: `src/lib/utils/filterSummary.ts`) |
| `src/components/MediaFilterBar/index.tsx` | modified: controls and the option-list chip read `choiceOptions`; the id control stores through `storedSelection` per S2-D4 |
| `src/components/MediaFilterBar/instanceSelection.ts` | modified: `selectedKeys` derived from entries; `storedSelection` applies S2-D4 |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders a not-offered entry, marked |
| `src/components/filters/OptionFilter/index.tsx` | modified: renders a not-offered entry, marked |
| `src/lib/utils/filterSummary.ts` | modified: labels through `choiceOptions` |

### Deliverables
- **S2-1 (H3; U4)** A tag or profile deleted in its service, still chosen in a filter, shows in the
  filter's control marked as not offered, under its instance when that instance is active, and
  unticking it removes it from the filter.
- **S2-2 (H3; U4)** The same holds for a string no title holds any more and for a number option no
  longer offered; an option-list chip holding such a value still shows, and clearing it removes the
  filter.
- **S2-3 (H3; U2)** A saved query's summary names every chosen value, marking any not offered, instead
  of falling back to a count; while the rules are loading, no value is marked.
- **S2-4 (H3, D4; U4)** Choosing another value keeps a not-offered value chosen, except where keeping
  both would let it match another instance's id; then the filter keeps only the instance just changed.
- **S2-5 (D4; U4)** A filter never ends up matching an id in an instance the owner did not choose:
  a value qualified to a deleted instance plus a tick in the remaining instance is never stored
  unqualified; a not-offered id whose number is live in another instance is never stored so as to
  match it.

### Expected end state
One function matches held values to options and decides a control's entries; no control, chip or
summary does its own match. Tests expected to change: `MediaFilterBar.test.tsx`,
`instanceSelection.test.ts`, `filterSummary.test.ts` cases that assert a count fallback for unknown ids.

### Tests to keep
- The two storage cases proven in round 1 (proof H1), as tests of `storedSelection`: deleted-instance
  value plus a live tick; not-offered id colliding with a live id.

### Docs and conventions
- `docs/architecture/media-page.md`: a control lists its options and every chosen value, marking those
  not offered.
- `docs/architecture/provider-roles-and-identity.md`: how a held value not offered is shown and stored,
  and that it never widens to another instance.
- `GLOSSARY.md`: "not offered" (a held value absent from its rule's options).

### Out of scope
- Final wording and look of a not-offered entry: the UI pass.
- Warning that a query holds a not-offered value (query health): not asked for.
- A string value containing a comma splitting in two (round 1 fractures): pre-existing.

### Open questions
None.
