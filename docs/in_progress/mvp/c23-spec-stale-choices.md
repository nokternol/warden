# C23 starting spec: a chosen value shows even when no longer offered (log)

Starting spec for issue #286 (C23), moved from issue #274 (C22, root R2) when its scope changed. Its
storage rules are replaced by C23's design, where each chosen id remembers its instance. It reads the
options every pickable rule now carries on its descriptor (built in C22).

The drafts below cite C22's design, `docs/in_progress/mvp/c22-filter-options.md`, deleted when C22
was built; read it with `git show 67e0fa9:docs/in_progress/mvp/c22-filter-options.md`.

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

## Round 2 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | R2 | S2-D2 files a not-offered id under its instance's name only when that instance is active. That needs `choiceOptions` to read the media sources, so the function takes a third input and has a second path: named group, or no group. The spec also says it "owns no data", which that input contradicts. | The owner sees a stale tag under its instance, as it was before it went stale. | Keep the held `providerId` on the entry and let the control group by it, with the name taken from the options already passed in or shown as "Instance N". Or leave every not-offered entry in a single trailing "Not offered" group, which needs no sources lookup. Clearing and display (U4) are unchanged. |
| O2 | minor | R2 | The matcher lives in a new `src/lib/choiceOptions.ts`, while its siblings `optionKey`, `selectedKeys` and `storedSelection` stay in `src/components/MediaFilterBar/instanceSelection.ts`. All four work on the same entries, but the matching and the storing sit in two files, and `selectedKeys` is now "derived from entries" in a file that does not own them. Belief 8 asks for one way of working. | One matcher, with no control doing its own matching. | Put `choiceOptions` in `instanceSelection.ts`, or move `selectedKeys` and `storedSelection` next to it. Then there is one module for "a held value against options". `filterSummary` imports it from there. |
| O3 | nit | R2 | `chosen` and `offered` are both on every entry. `chosen` is true for every not-offered entry and for each offered entry that is held, so the pair is partly redundant. | It lets controls and `selectedKeys` read entries without re-matching. | Fine as it is. A single `state: 'offered' \| 'chosen' \| 'notOffered'` field would be one flag fewer, but only if the multi-select needs no other combination. |

The narrowing in S2-D4, and the two tests kept from round 1 (proof H1), are the minimum that belief 7 requires. They are not excess. The doc updates match the design.

Fractures noticed: none that I checked beyond the above.

## Round 2 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | R2 (S2-D4, S2-4) | yes | yes | S2-D4 doesn't say how a not-offered id with no instance counts. A held unqualified id gets an entry with no `providerId` (S2-D2). This is the normal case: a single-instance deployment always stores `{ids}` unqualified. Suppose tag 5 was deleted, and the owner ticks 1:7 in a one-instance control. The chosen entries' provider set is `{undefined, 1}`, so read literally, S2-D4's new clause ("unqualified storage of ids from more than one instance where any is not offered") narrows to instance 1 and drops 5. That breaks S2-4 in the commonest deployment. Today's `storedSelection` would keep `{ids:[5,7]}`, because `unfaithful` is false. Second case, grouped with a held unqualified `{ids:[5,7]}`, 7 live in instances 1 and 2, and 5 nowhere: the owner unticks 2:7. Chosen = `[1:7, ?:5]`, which spans, and `unfaithful` is true. `changed` = 2:7, so the narrowing keeps only provider 2, finds nothing, `ids=[]`, and `onChange(undefined)` removes the whole filter (belief 5: "It must never lose these"). Keeping an already-unqualified id unqualified never widens past what the owner chose, so narrowing it is not needed for D4. Both storage tests the spec names are qualified cases, so this would pass silently. | `instanceSelection.ts:35-47` (`providers` set counts `undefined`; narrowing `filter(o => o.providerId === changed.providerId)` drops instance-less entries); `index.tsx:396` (`ids.length === 0` → `onChange(undefined)`); `provider-roles-and-identity.md:362-363` (single-instance stores unqualified); S2-D2 | State that an instance-less not-offered id belongs to no instance. It neither makes a selection span nor counts toward `unfaithful`. When a selection narrows, it is kept (qualified to the narrowed instance) instead of dropped. Add `storedSelection` tests for (a) a single instance with an unqualified not-offered id plus a tick: kept; (b) grouped, unticking one instance's copy of a shared id while an instance-less not-offered id is held: the filter survives. |
| H2 | major | R2 (S2-D4, S2-5, D4) | yes | yes | Every widening path ends at the component's ungrouped branch, which strips `providerId`: `grouped && providerId !== undefined ? {providerId, ids} : {ids}`. S2-D4 says "grouped and ungrouped mode alike" but only about `storedSelection`, and the Key-files row doesn't say whether the strip stays. Two readings conflict. (a) S2-5 says a deleted-instance value plus a tick "is never stored unqualified". But after narrowing, the documented single-instance convention stores `{ids:[7]}` unqualified, so the builder must either break that convention or fail S2-5's wording. (b) This change creates a widening that doesn't exist today: held `{providerId:1, ids:[5]}` with 1:5 deleted, one active instance, a second instance inactive. The owner ticks 1:7, `storedSelection` gives `providerId:1`, and the strip stores `{ids:[5,7]}`. Id 5, which the owner qualified to instance 1, now matches the inactive instance's tag 5 once it is reactivated, or any instance added later. Today 5 is invisible and would be dropped, not widened. Design D4 forbids this: "never so that a held id could match another instance's id". `hasMultipleInstances` counts only active instances, so an inactive or deleted instance always puts the control in ungrouped mode. | `index.tsx:381,397`; `index.tsx:199-205`; `contract/media.ts:164-165` (`instances`: active only); `provider-roles-and-identity.md:336-338,362-363`; design D4 | Add one rule for the id control. When the held value names a `providerId`, or a chosen not-offered entry does, store the `providerId` `storedSelection` returns even in ungrouped mode. Otherwise keep the single-instance convention. Reword S2-5(a) to say what must never happen: the not-offered id is never stored unqualified alongside another instance's id (no `{ids:[5,7]}`). Add the test: one active instance, a held qualified value with a deleted id, a tick, and the result keeps `providerId`. |
| H3 | major | R2 (S2-D2, S2-D1) | yes | yes | S2-D2 needs the media sources to give a not-offered entry its instance's `providerName`, but S2-D1's signature is `choiceOptions(rule, value)`, which has no sources. The option list alone can't supply the name when the active instance has no options left (`instanceListOptions` gives `[]`). The summary (`QueryRow`) has no sources at all. The builder has to guess: add a third parameter, read names off sibling options, or attach them in the filter bar. That puts a second matching or labelling step outside the "one function". | S2-D1 vs S2-D2; `contract/media.ts:160-166` (names live only on the sources); `QueryRow/index.tsx:29-31` | Fix the signature. Either `choiceOptions(rule, value, instances?)` with the active instances `{id, name}`, or entries carry only `providerId` and the filter bar maps it to a group. Say which, and that the summary passes nothing. |
| H4 | major (`design`) | R2 (D1, naming, belief 8) | yes | no | Naming. **"offered" / "not offered"** already has a different meaning. The GLOSSARY defines *offered* as "not deferred by the scope declaration" (`isOfferedRule`, etc.), and the code says "offered rule" in that sense throughout (`mediaUrl.ts`). The spec adds `offered: boolean` on an entry and a GLOSSARY entry "not offered" meaning "absent from its rule's options". That is one word for two ideas, and belief 8 calls that a defect. It is design-level because the 2026-12-08 amendment chose "not offered". **`choiceOptions`**: "the entries a rule's control lists for the owner's choice: its options, then each chosen value not among them". It owns no data. It is read by `MultiSelectFilter`, `OptionFilter`, the option-list chip, `summarizeFilters` and `selectedKeys`/`storedSelection`. It returns things design K1 says are not options, so "options" then names two sets. Minor on its own. **`chosen`** is consistent with the GLOSSARY's "a chosen value". No code hits for `choiceOptions`. | `GLOSSARY.md:35,126` ("offered / deferred"); `src/lib/mediaUrl.ts:19,61,97,103,169`; design K1, Amendments | Raise with the design. Use a term free of the scope meaning, e.g. `listed: boolean` and "unlisted" (a held value its rule no longer lists). Name the function for its result, e.g. `choiceEntries`, or keep `choiceOptions` but define its result as "the choice's entries". Add the GLOSSARY row with a pointer that distinguishes it from offered/deferred. |
| H5 | minor | R2 (S2-3) | yes | no | S2-3 says the summary "names every chosen value". An unqualified held id that is live in two instances gives two chosen entries, so the summary reads "4K, 4K", or two different labels for one held id. Today `namesOf` gives one name per id (first match). The output changes silently. | `filterSummary.ts:35-40`; S2-D1 (an unqualified value matches every instance's option) | Say what the summary shows: one name per held value, or each instance's label. Add a summary test for an unqualified id live in two instances. |
| H6 | nit | R2 | yes | no | The not-offered entries' keys come from `optionKey`, which for an instance-less entry is `"undefined:5"`. That works, but it is an accidental format. | `instanceSelection.ts:9-11` | Give an instance-less key a deliberate form, or note that it is internal. |

No target questions. H1 and H2 are settled by belief 5 and design D4 as written.

Out of scope: an unqualified value saved in single-instance mode, which today's convention produces for every edit, matches a reactivated or newly added instance's coincident ids. This already happens before this change (`provider-roles-and-identity.md:336-338`). This change should only avoid extending it to values that were qualified (H2).

Fractures noticed:
- `GLOSSARY.md:35` / `contract/scope.ts`: "offered" means not deferred, and the spec reuses it for "listed among a rule's options" (H4).
- `src/lib/utils/filterSummary.ts:57-59` and `src/components/MediaFilterBar/index.tsx:255-259` each match an option-list value with `String(value)` against `options`. This spec removes both by moving them into one function.
- `src/components/MediaFilterBar/index.tsx:397`: the component, not `storedSelection`, decides whether a value is qualified. So the storage rule has two homes, and `instanceSelection.ts`'s doc comment ("One instance qualifies the ids") is overridden downstream.

## Round 2 · Proof

Harness (throwaway `src/components/MediaFilterBar/__tests__/zz-proof.test.ts`, deleted) on today's `storedSelection`, with an instance-less entry keyed `undefined:5`:
- **H1** holds. (a) one instance, instance-less 5 held, tick 1:7 → `{"ids":[7,5]}`: today keeps it, so only Draft 2's wording ("spans … where any is not offered") would drop it. (b) grouped, 7 live in 1 and 2, instance-less 5 held, untick 2:7 → `{"ids":[]}`: the control then calls `onChange(undefined)` (`index.tsx:396`) and the whole filter is lost.
- **H2** holds. Held `{providerId:1, ids:[5]}` with 1:5 not offered, tick 1:7 → `{"ids":[7,5],"providerId":1}`; the ungrouped branch (`index.tsx:397`) stores `{ids:[7,5]}`, dropping the qualification.
- **H3** holds by reading: S2-D1's signature has no instances; names live only on the media sources (`contract/media.ts:160-166`).
- **H4** holds: `GLOSSARY.md:35` defines *offered* as not deferred by the scope declaration.
- **H5** holds by reading: an unqualified id matches every instance's option.
- **O1** (round 2) and **H3** pull the same way: entries carry `providerId` only; the filter bar names the group from the media sources it already holds.
- **O2** (round 2) holds: matching and storing of held values against options belong in one module.

## Draft 3

### Responses to round 2
| Finding | What the redraft did | Rests on |
|---|---|---|
| H1 | An instance-less unlisted id belongs to no instance: it never makes a selection span and never counts toward the faithfulness check; when a selection narrows, it is kept, qualified to the narrowed instance. Two tests named. | Proof H1 (a, b) |
| H2 | Whether a value is qualified is decided in one place, `storedSelection`, which returns the stored value; the control's ungrouped strip goes. A value that named an instance, or a chosen unlisted entry that does, stays qualified in ungrouped mode; otherwise the single-instance convention (unqualified) holds. S2-5 reworded. Test named. | Proof H2 |
| H3 | Entries carry `providerId` only; the filter bar names a group from the media sources it already holds; the summary needs no names. | Proof H3; round 2 O1 |
| H4 | Design amended: "unlisted", field `listed`; function `choiceList(rule, value)`, returning the choice's items. | Proof H4; design amendment |
| H5 | The summary shows one name per chosen value; an unqualified id listed in several instances under different labels shows its distinct labels joined by " / ". Test named. | Proof H5 |
| H6 | An instance-less item's key is `*:<id>`, stated. | — |
| O1 | Done with H3. | — |
| O2 | `choiceList`, `optionKey`, `selectedKeys` and `storedSelection` live in one module, `src/lib/choiceList.ts`; `instanceSelection.ts` is removed. | Proof O2 |
| O3 | Kept: `chosen` and `listed` answer two questions every control asks. | nit |

### Target
- `docs/north-star/purpose.md`, belief 5: "Warden owns only what the owner makes in it: connections,
  conditions, automations and the history of what Warden did. It must never lose these."
- Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
  defect, however well each works."
- Belief 7: "Destructive actions are the owner's choice, and accountable." A filter widened to an
  instance the owner did not choose makes an action act on titles they never chose.

### Problem statement
A chosen value has no display of its own; it is shown only by matching a currently listed option
(root R2). When a service deletes a tag or profile, or no title holds a genre any more, the filter
still has and applies the value, but the control does not show it: an id vanishes from the
multi-select, a string can't be unticked on its own, an option-list chip has no label, and a summary
falls back to "N selected". The owner can neither see nor clear part of a condition they made.
Fixed when every pickable control and every summary shows each chosen value, listed or not, and the
owner can clear it there.

### Design
`docs/in_progress/mvp/c22-filter-options.md` (with its amendments), home H3 and decision D4.

### Decisions
- **S2-D1 One module.** `src/lib/choiceList.ts` (new) holds how a chosen value meets a rule's options;
  it owns no data. `choiceList(rule, value)`: "the items a rule shows for the owner's choice: its
  options, then each chosen value its options do not list". Each item is a descriptor option plus
  `chosen: boolean` and `listed: boolean`. It is the one place a chosen value is matched to an option:
  by `value` with `===`, and for an instance-minted id by the value's `providerId` when it names one.
  `listed` is false only when the rule has an option list that lacks the value; with no rule or no
  option list, chosen values come back chosen and listed, unmarked, as today. The module also holds
  `optionKey` (an instance-less item's key is `*:<id>`), `selectedKeys` (derived from the chosen
  items) and `storedSelection`. `src/components/MediaFilterBar/instanceSelection.ts` is removed.
- **S2-D2 Unlisted items.** Label: the value itself for strings, the id for ids and numbers. An id item
  carries the chosen value's `providerId` when it names one. The filter bar groups it under that
  instance's name from the media sources when the instance is active; otherwise it has no group.
  Controls mark it as unlisted; the wording is settled in the UI pass and claims no cause.
- **S2-D3 Readers.** `MultiSelectFilter` (instance-ids and csv-strings), `OptionFilter` (string and
  number with options), the option-list chip label and `summarizeFilters` read `choiceList`.
  Multi-value chips keep their count. The summary shows one name per chosen value; an unqualified id
  listed in several instances shows its distinct labels joined by " / ".
- **S2-D4 Storing.** `storedSelection(items, previous, next, grouped)` returns the value to store, or
  undefined when nothing is chosen; it is the one place that decides qualification, and the control's
  `grouped && providerId !== undefined ? … : { ids }` goes. Rules, per design D4:
  - An unlisted id qualified to an instance counts as that instance's option. An instance-less unlisted
    id belongs to no instance: it never makes a selection span instances and never counts toward the
    faithfulness check.
  - A selection that spans instances and cannot be stored faithfully narrows to the instance of the
    value just changed. Instance-less unlisted ids are kept through a narrowing, qualified to that
    instance.
  - The stored value names the instance when the chosen items share one and either the control is
    grouped, or the value being edited named an instance, or a chosen unlisted item does. Otherwise
    (one instance, nothing qualified) it is stored unqualified, as today.

### Key files
| File | Role |
|---|---|
| `src/lib/choiceList.ts` | new: `choiceList`, `optionKey`, `selectedKeys`, `storedSelection` (pattern: `src/lib/multiValueFilter.ts`) |
| `src/components/MediaFilterBar/instanceSelection.ts` | removed (moved into `choiceList.ts`) |
| `src/components/MediaFilterBar/index.tsx` | modified: controls and the option-list chip read `choiceList`; the id control stores what `storedSelection` returns; groups unlisted id items by the media sources |
| `src/components/filters/MultiSelectFilter/index.tsx` | modified: renders an unlisted item, marked |
| `src/components/filters/OptionFilter/index.tsx` | modified: renders an unlisted item, marked |
| `src/lib/utils/filterSummary.ts` | modified: labels through `choiceList` |

### Deliverables
- **S2-1 (H3; U4)** A tag or profile deleted in its service, still chosen in a filter, shows in the
  filter's control marked as unlisted, under its instance when that instance is active, and unticking
  it removes it from the filter.
- **S2-2 (H3; U4)** The same holds for a string no title holds any more and for a number option no
  longer listed; an option-list chip with such a value still shows, and clearing it removes the filter.
- **S2-3 (H3; U2)** A saved query's summary names every chosen value once, marking any unlisted,
  instead of falling back to a count; while the rules are loading, no value is marked.
- **S2-4 (H3, D4; U4)** Choosing or unchoosing another value keeps an unlisted value chosen, except
  where keeping it would let it match another instance's id; then the filter keeps only the instance
  just changed. No edit that leaves a value chosen removes the whole filter.
- **S2-5 (D4; U4)** A filter never ends up matching an id in an instance the owner did not choose: an
  unlisted id qualified to one instance is never stored unqualified, nor alongside another instance's
  ids.

### Expected end state
One module matches chosen values to options, decides a control's items and decides how a choice is
stored; no control, chip or summary does its own match, and no control decides qualification.
Tests expected to change: `MediaFilterBar.test.tsx`, `instanceSelection.test.ts` (moved to
`choiceList.test.ts`), `filterSummary.test.ts` cases that assert a count fallback for unknown ids.

### Tests to keep
`storedSelection` cases from the proofs:
- an unlisted id qualified to a deleted instance plus a tick in the remaining instance (round 1 H1);
- an unlisted id colliding with a live id in another instance (round 1 H1);
- one instance, an instance-less unlisted id plus a tick: kept (round 2 H1a);
- grouped, unticking one instance's copy of a shared id while an instance-less unlisted id is chosen:
  the filter survives (round 2 H1b);
- ungrouped, a value qualified to an instance with an unlisted id plus a tick: stays qualified
  (round 2 H2).
And a summary case: an unqualified id listed in two instances names it once (round 2 H5).

### Docs and conventions
- `docs/architecture/media-page.md`: a control lists its options and every chosen value, marking the
  unlisted.
- `docs/architecture/provider-roles-and-identity.md`: how an unlisted chosen value is shown and
  stored, that it never widens to another instance, and that `storedSelection` alone decides
  qualification.
- `GLOSSARY.md`: "unlisted" (a chosen value its rule's options do not list), with a pointer
  distinguishing it from offered/deferred.

### Out of scope
- Final wording and look of an unlisted item: the UI pass.
- Warning that a query holds an unlisted value (query health): not asked for.
- A string value containing a comma splitting in two: pre-existing.
- An unqualified value saved in single-instance mode matching a later instance's ids: pre-existing
  (`provider-roles-and-identity.md`); this change only stops extending it to qualified values.

### Open questions
None.

## Round 3 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | R2 | S2-D4 adds a second qualification rule on top of D4's narrowing. The stored value names the instance when the control is grouped, OR the edited value named one, OR a chosen unlisted item does, and otherwise stays unqualified. The "value being edited named an instance" branch exists only to keep an ungrouped qualified value qualified (S2-5, round 2 H2). The current code needs no such branch, because it stores `providerId` only when `grouped`. The spec's own S2-D4 adds a fix for a hazard it created: an unlisted id carries a `providerId`, so the extra clauses keep that id from being stored unqualified. | S2-5: no filter widens to an instance the owner did not choose. | Qualify when the control is grouped OR any chosen item (listed or unlisted) carries a `providerId` that came from the stored value. Both clauses reduce to "the previous stored value was qualified, or the control is grouped". That is one input, `previous.providerId`, not a three-way disjunction. Drop the "chosen unlisted item does" clause. Round 2 H2 and S2-5 still hold. |
| O2 | minor | R2 | `choiceList` carries two booleans, `chosen` and `listed`, and every item gets both. The spec says "kept: nit", but a third state is derivable. `listed` is false only for chosen items. So `chosen` is redundant for the unlisted case, and the only item that needs a two-valued mark is "unlisted", which is `chosen && !listed`. A single `unlisted` flag plus `chosen` is no simpler, but `listed` doubles as the "no rule or no option list, so nothing is marked" signal. That is an implicit third meaning (unmarked) hidden in a boolean, so a reader must know the rule-less case returns `listed: true`. | Controls and the summary can tell chosen, listed and unlisted apart. | Return `unlisted?: true` only on the unlisted items, with no `listed` field. The rule-less and loading cases need no special statement: they have no flag. S2-3's "while the rules are loading, no value is marked" then holds by construction. |
| O3 | minor | R2 | Summary join " / " for an unqualified id listed in several instances under different labels (H5) is a new display mechanism for a rare case. The summary shows one name per value, but it now has its own join rule and its own test. | The summary names a chosen value without lying about which instance. | Show the first matching label, or the label from `choiceList`'s first match, once. The tag or profile id colliding across instances with different labels is rare. The summary is a condensed view, and the control (the real display) still groups by instance. Cut the join and its test. |
| O4 | nit | R2 | `choiceList` matching includes a `providerId` clause "for an instance-minted id by the value's `providerId` when it names one". `selectedKeys` already filters by `providerId`, so `providerId` matching appears in two places inside the module (once in `choiceList`, once in `selectedKeys`). | One place matches a chosen value to an option. | Let `selectedKeys` be a plain filter over `choiceList`'s chosen items, as S2-D1 already says ("derived from the chosen items"). State that `selectedKeys` holds no matching of its own. |

Fractures noticed: none above nit in the surrounding code. `src/components/MediaFilterBar/instanceSelection.ts:23-48` is the only existing implementation of `storedSelection`. It is correct and short, and the spec's growth beyond it is from the unlisted-id rules (O1).

Target check: no blocker. The spec's remedy matches belief 5 (no condition lost), belief 7 (no widening to an unchosen instance) and belief 8 (one place matches a value to an option). No target question. No `design` finding: the design's D4 is sound. The extra clauses in S2-D4 come from the spec's reading of it, not from the design.

Overall: nothing rises above minor. The spec is proportionate to R2, and the single module with one `storedSelection` is the right shape. O1 is the only cut worth taking before building.

## Round 3 · Hazard review

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | R2 (S2-D4, S2-5, D4) | yes | yes | Draft 3 brings back the widening from round 1 H1, case 1. When Draft 2's narrowing trigger ("unqualified storage of ids from more than one instance where any is unlisted") was removed to fix round 2 H1a, nothing took its place for **qualified** unlisted ids. Under the Draft 3 rules, the only narrowing trigger is "cannot be stored faithfully", and faithfulness is today's collision check. Trace: the held value is `{providerId:2, ids:[5]}`, instance 2 is deleted or inactive, one instance is active (ungrouped), and 1:5 is not listed. The owner ticks 1:7. Items are 1:7 and 2:5 (unlisted, qualified). Next is [2:5, 1:7]. The selection spans {1,2}. The collision check passes, because no item shares 5 or 7 unchosen, so there is no narrowing. Rule 3: the chosen items don't share one instance, so the value is stored unqualified as `{ids:[7,5]}`. The engine then matches id 5 in instance 1's id space (and in any instance added or reactivated later). That breaks S2-5 ("never stored unqualified, nor alongside another instance's ids") and D4. The same thing happens in grouped mode: held `{providerId:2, ids:[5]}`, 2:5 deleted, instance 2 still active, owner ticks 1:9, and the result is `{ids:[5,9]}`. The kept test "an unlisted id qualified to a deleted instance plus a tick in the remaining instance" states no expected value, so a builder who follows the rules literally pins the widening. | Round 1 proof H1: today's `storedSelection([1:7, 2:5], ['2:5'], ['2:5','1:7'])` gives `{"ids":[7,5]}`, and none of the Draft 3 rules changes that path. `instanceSelection.ts:37-47` (collision-only `unfaithful`). `InstanceScopedValue` holds one `providerId` (`contract/schemas.ts:43-48`). Engine: unqualified means "each id in each copy's own instance" (`provider-roles-and-identity.md:333-337`). | Add a rule: a chosen unlisted id qualified to an instance cannot be stored faithfully alongside any other instance's item, so such a selection always narrows to the instance of the value just changed. Give each "Tests to keep" case its exact expected stored value. For this case the expected value is `{providerId:1, ids:[7]}`. |
| H2 | major | R2 (S2-D4 rule 3) | yes | yes | Rule 3 says "names the instance when the chosen items share one", but it doesn't say whether instance-less items take part. Rule 1 leaves them out of "span" only. If the builder computes the provider set the way today's code does (`new Set(chosen.map(o => o.providerId))`, which includes `undefined`), a selection widens silently. Trace (round 2 H1b case): grouped, held `{ids:[5,7]}` unqualified, 7 live in instances 1 and 2, 5 unlisted with no instance. The owner unticks 2:7. Next is [1:7, *:5]. With instance-less items left out there is no span and no narrowing. The provider set is still {1, undefined}, size 2, so rule 3 stores `{ids:[7,5]}` unqualified. Instance 2's 7, which the owner just unticked, matches again. The kept test only checks that "the filter survives", so this build passes. | `instanceSelection.ts:45-47` (`providers` set counts `undefined`). Spec Tests to keep: "the filter survives". | Say that instance-less items are ignored when deciding whether the chosen items share an instance, and that they are stored qualified with the rest. Change that test's expectation to `{providerId:1, ids:[7,5]}`. |
| H3 | major (partly `design`) | R2 (S2-4, D4; belief 5) | yes | yes | S2-4 promises "No edit that leaves a value chosen removes the whole filter", but with three or more instances the narrowing rule can still empty the selection. When an untick triggers narrowing, it narrows to the unticked item's instance, which may have nothing chosen left. Trace (today's code and the Draft 3 rules agree): grouped, held `{ids:[7,9]}` unqualified, 7 live in instances 1 and 2, 9 only in instance 3. Chosen is 1:7, 2:7, 3:9. The owner unticks 2:7. Next is [1:7, 3:9]. That spans {1,3} and is unfaithful (2:7), so `changed` = 2:7 and the selection narrows to instance 2, leaving `[]`. Then `ids.length === 0` → `onChange(undefined)`, and the whole filter is lost while 1:7 and 3:9 were still ticked. The bug already exists in today's code, but the spec now promises against it, and none of its rules or tests covers it. If an instance-less id is also chosen, the selection survives as `{providerId:2, ids:[5]}`: the owner's remaining choices are dropped and 5 is moved to an instance they just unticked. Design D4 ("narrows to the instance of the value just changed") doesn't cover an untick that leaves that instance empty. | `instanceSelection.ts:40-44` (`changed` falls back to the unticked option; `chosen.filter(o => o.providerId === changed.providerId)`); `index.tsx:395-396` | Ask the design, then state the rule. Suggestion: when the value just changed was an untick, narrow to an instance that still has a chosen item (for example, the one whose items come first), never to an empty set. Otherwise S2-4 has to admit the exception. Add a three-instance test. |
| H4 | minor | R2 (naming, belief 8) | yes | no | Naming. **`choiceList`**: fine as a function name. But the module `src/lib/choiceList.ts` also holds `storedSelection`, the one home of the qualification rule. Someone looking for "how a choice is stored" won't find it under a name that means "the list shown". **"listed"/"unlisted"**: grep finds no clash in production code. But the GLOSSARY already uses "list" for **Provider lists**, the `lists` refresh kind, and copies "the instance no longer lists" (marked *removed*). A tag that is still in an inactive instance's provider lists would be called "unlisted". The spec's GLOSSARY pointer distinguishes the term only from offered/deferred. **`chosen`**: matches GLOSSARY "a chosen value"; no clash. **`*:<id>`**: fine. | `GLOSSARY.md:32-33`, `:59`; grep for `choiceList`/`unlisted`/`'*:'`: no production hits | Name the module after its job, e.g. `src/lib/choice.ts` holding `choiceList` and `storedSelection`, or say in its header that it owns storing too. Make the GLOSSARY "unlisted" row say "not among the rule's options, whatever the cause; unrelated to Provider lists". |
| H5 | minor | R2 (S2-D4 rule 3) | yes | no | Rule 3's qualifier "the value being edited named an instance" doesn't say which instance it refers to. After a narrowing the stored instance can differ from the one the held value named (case in H1: held 2, stored 1). The rule only reads correctly as "store the shared instance". A builder could store the held `providerId` instead. | S2-D4 rule 3 wording | Reword: "stores the instance the chosen items share when …; the held value naming any instance is only the trigger." |

No target questions beyond H3's design gap. H1 and H2 are settled by design D4 and belief 7 as written.

Out of scope: an unqualified value saved in single-instance mode matching a later instance's ids. This already happens today and the spec lists it as out of scope.

Fractures noticed:
- `src/components/MediaFilterBar/instanceSelection.ts:40-44`: narrowing on an untick goes to the unticked option's instance, which can be empty, so the filter is removed via `src/components/MediaFilterBar/index.tsx:396` (H3).
- `docs/architecture/provider-roles-and-identity.md:352-358` says the bar reports an instance "if every currently-selected option resolves to exactly one instance" and that single-instance mode "saves unqualified values". Both go stale with S2-D4.

## Round 3 · Proof

- **H1** holds: round 1 proof H1's trace (`{"ids":[7,5]}`) passes through every Draft 3 rule unchanged; Draft 3 removed the only trigger that caught it.
- **H2** holds by reading: today's provider set counts `undefined` (`instanceSelection.ts:45-47`); Draft 3 rule 3 does not say to leave instance-less items out.
- **H3** holds, and is pre-existing. Harness (throwaway, deleted): `storedSelection([1:7, 2:7, 3:9], ['1:7','2:7','3:9'], ['1:7','3:9'])` → `{"ids":[]}`; the control then removes the whole filter (`index.tsx:396`). Design D4 does not say where to narrow when the changed instance has nothing chosen left: taken to the owner.
- **H4**, **H5** hold by reading.
- **Pattern.** The storage rule has moved every round (round 1 H1, round 2 H1/H2, round 3 H1/H2/H3), each fix opening the next case. Walked back to the root: a stored choice can name only one instance (`contract/schemas.ts:43-48`), so any choice spanning instances must be squeezed into that shape. The redraft states the rule once, as a decision on the set of instances the chosen items name, with every case's exact stored value in a table, instead of patching cases.
- **O1** (round 3) holds: "the held value was qualified, or the control is grouped" is one trigger. **O2** holds: a single `unlisted` mark, absent when unmarked. **O3** holds: the summary shows the first matching label once. **O4** holds.

## Scope change

Agreed by the owner 2026-12-08. Every round's storage findings (round 1 H1, round 2 H1/H2, round 3
H1/H2/H3) trace to one cause: a stored choice names at most one instance (`contract/schemas.ts:43-48`),
so choices spanning instances are narrowed. A further harness showed it is common, not rare: two
instances holding tags 3 and 5, tick 3 in one and 5 in the other → `{"ids":[5],"providerId":2}`, tag 3
dropped. The owner decided each chosen id remembers its instance, as the final shape.

Moved out: this spec, whole, to #286 (C23), which first changes the stored shape and then builds this
root on it. S2-D4's storage rules are replaced by the new shape; S2-D1–D3, the naming (`choiceList`,
`unlisted`) and the round 3 over-engineering responses carry over as starting input.

## Outcome

Not converged here: suspended by the scope change after 3 rounds. Draft 3 plus the round 3 reviews and
proof are the starting input for #286's own design and spec loop.
