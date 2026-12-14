# Spec #280: the Runs page goes through the address bar

## Draft 1

### Target
- Belief 8 (`docs/north-star/purpose.md`): "One meaning per idea. Each idea has one name and one way of working, in what the owner sees, how services are reached and how Warden is built. Two ways of answering one question is a defect, however well each works."
- MVP definition of done, part 3 (`docs/in_progress/mvp/plan.md`): each concept has one name and one mechanism across UI, API, code and docs.
- The plan's "One mechanism" lens: prefer extending the existing authority; a slice that adds a control beside an existing one is rejected.

### Problem statement
The Runs page reaches its own address its own way: it reads the router query by hand and sends its own router replace from the Automation box, beside the address bar the Media page uses. Two ways of doing one job (belief 8, DoD part 3).

The Runs URL has no home; its one parameter is defined three times with no codec: the page's whole-number pattern (restating the contract's rule), the page's writer (wipes every other parameter), the automation row's hand-built link.

This costs maintainers, not users: users see no difference today (O4).

Fixed when:
- R1: the Runs page reads and changes its chosen automation only through the address bar; no page writes its own address any other way.
- R2: a change keeps the rest of the address.
- R3: choosing an automation, "All automations", opening from an automation's link and going Back behave as today; the page's tests prove it through the mechanism, not the router call.

### Design
`docs/in_progress/mvp/280-design.md` (K1–K7, D1–D9, H1–H4, F1–F2, W1–W5, AC1–AC12). Outcome R1–R3, O1–O7 on #280. This spec does not change the design.

### Decisions
- **SD1 The Runs URL module** (H1; D1, D2, D9; K5)
  - `src/lib/runsUrl.ts`, beside `src/lib/mediaUrl.ts`. Definition: "The Runs URL: the Runs page's address, the only holder of the chosen automation. This module is its one reader and writer. The router owns the data." Pure: no router, React or storage.
  - `readRunsUrl(address)` → chosen automation; `runsUrlOver(address, chosen)` → address with the chosen automation written over it, keeping every other parameter; `runsUrlFor(automationId)` → one automation's Runs address as link text. Verbs match the Media URL's.
  - Parameter name `automationId` stated once as a named constant (CR1, CR6); unchanged, so the row's href and `honesty.test.tsx:77-78` stay.
  - Address type is the address bar's `AddressParams` (CR1).
- **SD2 Shape of the chosen automation** (K1, K2): an automation id, or `undefined` for every automation — the shape `useAutomationRuns` and the runs API input already take (CR12).
- **SD3 One statement of the whole-number rule** (W3; D1; CR1, CR14)
  - `contract/schemas.ts` names the rule's text side as a two-way codec `QueryIntText` (digit-only text ↔ non-negative whole number). `QueryIntSchema`'s text branch becomes that codec; the number side is stated once, shared by both.
  - Definition: "A non-negative whole number as query-string text, both ways: the one statement of the whole-number rule, read by the runs API input and the Runs URL."
  - The Runs URL decodes and encodes with it; restates no pattern.
  - P1 (probe, zod 4.3.6): the runs input still accepts `3`, `"3"`, `"007"` (→ 7); reads `""` and absent as unset; refuses `"x"`, `"-1"`, `"1.5"`; Standard Schema validation (oRPC's server check) decodes `"5"` to 5.
- **SD4 From the box's option to an automation** (K6): the page parses no text into a number; a picked option resolves against the automations offered; "All automations" is every automation. An option's value text is a rendering detail of the box, not the Runs URL's spelling.
- **SD5 How the page binds to the address bar** (H3; D5)
  - The page calls `useAddressBar` directly (no Runs view hook).
  - Runs URL read over `shown` is K1: runs list, empty-state wording, page reset (via `useAutomationRuns`).
  - Runs URL read over `asked` is K2: the Automation box.
  - A choice calls `change` with a rewrite applying `runsUrlOver` to the address it is given.
  - No `changeAfterPause` (a select has no typing), no typing keys; no `changing` read (no indicator).
- **SD6 Where the address bar's doc lives** (W5): new `docs/architecture/address-bar.md`, written fresh. `media-page.md` keeps only how the Media view uses the bar and links to it.

### Key files
| File | Status | Role | Pattern |
|---|---|---|---|
| `src/lib/runsUrl.ts` | new | Runs URL (SD1) | `src/lib/mediaUrl.ts` |
| `src/lib/__tests__/runsUrl.test.ts` | new | V3, V4 | `src/lib/__tests__/mediaUrl.test.ts` |
| `contract/schemas.ts` | modified | `QueryIntText`; `QueryIntSchema` uses it (SD3) | `UrlNumber` in `mediaUrl.ts` |
| `server/__tests__/contract/queryInt.test.ts` | new | TK1 | `server/__tests__/contract/contentType.test.ts` |
| `src/pages/runs/index.page.tsx` | modified | SD5 | `src/hooks/useMediaView.ts` |
| `src/components/AutomationRow/index.tsx` | modified | href from `runsUrlFor` (W2) | — |
| `src/pages/runs/__tests__/runs.filter.test.tsx` | modified | V5–V8, V10 on the shared fake | `src/pages/media/__tests__/media.page.url.test.tsx` |
| `src/hooks/useAutomationRuns.ts` | comment only | DC4 | — |
| `src/lib/addressBar.ts`, `src/hooks/useAddressBar.ts`, `tests/mocks/next/router.tsx` | unchanged | H2, shared fake | — |
| `docs/architecture/address-bar.md` | new | DC1 | `media-page.md` |
| `media-page.md`, `system-vs-user-automations.md`, `fracture-ledger.md`, `GLOSSARY.md`, `src/pages/README.md` | modified | DC1–DC5 | — |

### Deliverables
- **V1** (R1, O1, O2, F1, H2, H3, W1, D7; AC1): the Runs page imports no router, reads no router query, sends no router call. The only own-address write in `src/` is the address bar's send. `router.push` to other pages is navigation and stays.
- **V2** (R1, F2, D9, K5, H1, W2; AC2): the Runs URL is the only place in app source that names the parameter or turns it to or from text; the page's reader, writer and the row's Runs link go through it. The href is unchanged.
- **V3** (D1, K5, W3; AC3): a whole number reads as that automation; absent, empty, non-whole or repeated reads as every automation, dropped where it enters. The whole-number rule is stated once, shared with the runs API input, which accepts and refuses exactly what it did before.
- **V4** (R2, O5, D2, K3; AC4): choosing an automation sets the parameter; "All automations" removes it; both apply over the newest address asked for and keep every other parameter — in the module and on the page, with a parameter the page does not know.
- **V5** (R3, D5, K1; AC5): opening an automation's Runs address shows it in the box and asks the API only for its runs; choosing an automation or "All automations" changes the address and the runs asked for to match.
- **V6** (R3, D4; AC6): an outside address change while open (Back, a link) moves the box and the runs with it.
- **V7** (O3, D3, D5, K2, K4; AC7): two choices while the first is on its way end with address, box and runs on the second; the box shows the second at once; no ordering, guard or retry of the page's own.
- **V8** (D8, K7, H4; AC8): after a later runs page, choosing another automation shows its first page.
- **V9** (D6; AC9): a choice adds no history entry; the address bar's send replaces, and the page adds no send of its own.
- **V10** (R3, O7, W4; AC10): the Runs page tests use the shared router fake, observe the address the page ends on and the runs asked of the API; no test pins the router's method, options or call shape.
- **V11** (R3, O4; AC11): nothing the user sees changes: box, options, automation-names error, empty-state wording, loading, each row's link.
- **V12** (W5; AC12): DC1–DC3 are true; every added `ref:` link resolves.

### Expected end state
- `src/lib/runsUrl.ts` and its unit tests exist.
- `contract/schemas.ts`: `QueryIntText` is the one statement of the whole-number rule; `QueryIntSchema` reads it; runs API input behaviour unchanged.
- `src/pages/runs/index.page.tsx` has no `next/router` import, `router.query`, `router.replace`, number pattern or text-to-number conversion.
- `src/components/AutomationRow/index.tsx` builds no Runs address by hand.
- `runs.filter.test.tsx`: local `vi.mock('next/router')` (`:12-18`) deleted; "choosing an automation updates the URL" (`:56-66`) replaced by address and runs-asked tests; "a deep link shows only that automation" (`:42-54`) rewritten onto the shared fake; "the header and statuses read consistently" stays.
- Unchanged: `runs.page.test.tsx`, `honesty.test.tsx:77-78`.
- `docs/in_progress/mvp/280-design.md` and this spec are deleted when the change ships; durable content lives in DC1–DC3; the record stays on #280.

### Tests to keep
- **TK1** (P1; W3, V3): contract test of the runs API input's `automationId`: accepts `3`, `"3"`; reads `""` and absent as unset; refuses `"x"`, `"-1"`, `"1.5"`.

### Docs and conventions
- **DC1** (W5; D3, D4, D6, D7): `docs/architecture/address-bar.md`: the mechanism (one address on its way, the next address, typing per key, the overtaken rule); both users (Media view, Runs page) and what each reads as shown and asked; the rule that a page writes its own address only through the address bar, and moving to another page is navigation; a page keeping state in its address has one URL module as reader and writer (Media URL, Runs URL), bound to the address bar. `media-page.md` links to it.
- **DC2** (W5; H1): GLOSSARY Runs URL row (chosen automation, one parameter, three verbs, linked to `src/lib/runsUrl.ts`); Address bar row re-read for both users, linked to DC1.
- **DC3** (W5; D9): `system-vs-user-automations.md:109` links to `runsUrlFor`; fracture ledger Healed entry ("recorded and healed", date, #280) against belief 8, naming both ways and linking the Runs URL and the address bar.
- **DC4** (design naming): `useAutomationRuns` comment "A new filter starts from its first page" names the chosen automation.
- **DC5** (D7, R1): `src/pages/README.md`'s page example reads `router.query` by hand; it points to DC1 instead.

### Out of scope
- **OS1** (O6, K7): runs page number in the address.
- **OS2**: page paths stated both in `src/lib/navigation.tsx` and in each URL module — the Media URL's existing pattern; belongs to #250 (C15).
- **OS3** (D6): no test pins the address bar's send to replace rather than push; H2 unchanged here.

### Open questions
None.

### Trace
R1 → V1, V2; R2 → V4; R3 → V5, V6, V10, V11; O1, O2 → V1; O3 → V7; O4 → V11; O5 → V4; O6 → OS1; O7 → V10; K1 → V5, SD2; K2 → V7, SD2; K3 → V4; K4 → V7; K5 → V2, V3; K6 → SD4; K7 → V8, OS1; D1 → V3; D2 → V4; D3 → V7; D4 → V6; D5 → V5, V7, SD5; D6 → V9; D7 → V1, DC1, DC5; D8 → V8; D9 → V2, SD1; H1 → SD1–SD3; H2 → V1; H3 → SD5; H4 → V8; F1 → V1; F2 → V2; W1 → V1; W2 → V2; W3 → SD3, TK1; W4 → V10; W5 → DC1–DC3; AC1–AC12 → V1–V12.

### Proofs this draft rests on
- **P1**: a codec inside the `QueryIntSchema` union keeps the runs input's results (SD3); probed on the repo's zod.
- **P2**: the only own-address router write in `src/` is `src/pages/runs/index.page.tsx:50`; other router calls push to other pages (`automations/index.page.tsx:67`, `dashboard/index.page.tsx:29`, `DashboardContent:65,83,84`).
- **P3**: `vitest.config.ts:70` points `next/router` at the shared fake; `tests/setup/vitest.ts:41` resets it after each test; only `runs.filter.test.tsx` overrides it.
- **P4**: no test pins `useAddressBar`'s send to `replace`.

## Round 1 · Reviews (summary)
- Scope: blocker 0, major 0, minor 2, nit 3. O1 (minor): the contract is reshaped only so the Runs URL can read the rule; read with the existing `QueryIntSchema` and write with `String` inside `runsUrl.ts`, as `UrlNumber` does. O2 (minor): V6/V7/V9 re-prove the address bar's own ordering through the page. O3 (nit): `runsUrlFor` vs `runsUrlOver`. O4 (nit): DC4 edits a file the design calls unchanged. O5 (nit): DC3, DC5 not carried by R1–R3.
- Hazard: blocker 0, major 0, minor 3, nit 2. H1 (minor): V9 promises no history entry but W4 deletes the only test pinning `replace`; the shared fake has `push: write, replace: write` and `back: () => {}` (`tests/mocks/next/router.tsx:133-136`), so nothing guards it. H2 (minor): "the one statement" is false; `IdSchema` (`contract/schemas.ts:15-21`) restates the rule. H3 (minor): `QueryIntText` clashes with the product term Query. H4 (nit): sharing the number side would refuse unsafe integers on `limit`/`offset` too. H5 (nit): `runsUrlFor` returns link text, `mediaUrlFor` returns `{pathname, query}`.
- Out of scope (hazard): `automationId=0`; nothing automatic enforces AC1. Fractures noticed: `IdSchema` restates `QueryIntSchema`'s digit rule and accepts `"0"`; `useAddressBar.ts:52` type assertion; `mediaUrl.ts:52` and the router fake restate `AddressParams`; `QueryIntSchema` accepts 1e20.

## Round 1 · Responses
| Finding | Response |
|---|---|
| O1 | Contract untouched. The Runs URL has its own codec reading with `QueryIntSchema`, writing with `String`. `QueryIntText`, TK1, the contract test and old P1 dropped. W3 amended (below). |
| H2, H3, H4 | Retired: the contract does not change. |
| H1, O2 | No Runs page test of choices in flight (the address bar's tests own ordering). The shared fake gains a history (SD7); V9 gets one page test. OS3 narrowed to "shallow is not tested". |
| H5, O3 | `runsUrlFor` kept; its doc comment says it returns the text a plain link uses; "verbs match the Media URL's" dropped. |
| O4 | DC4 dropped. |
| O5 | DC3 (project rule: fracture ledger) and DC5 kept. |
| Hazard out-of-scope notes | OS4, OS5. |

## Draft 2 (changes to Draft 1; every section not listed stands)

### Design
Design amendment, recorded in spec round 1: **W3** becomes "the Runs URL reads with the contract's existing query-integer schema; the contract does not change."

### Decisions
- **SD1** as Draft 1, except: `runsUrlFor(automationId)` returns one automation's Runs address; its doc comment says it returns the text a plain link uses. Naming check: "Runs URL" is the glossary name; each function's name says what it returns (no claim of matching the Media URL's verbs).
- **SD3 The Runs URL's codec** (W3 amended; D1; CR1, CR14): `runsUrl.ts` defines its own two-way codec between the parameter's text and an automation id, built like `UrlNumber` in `src/lib/mediaUrl.ts`. The reader handles an absent or repeated parameter first, as every automation; a single text value is read with the contract's existing `QueryIntSchema`; text it refuses, including empty text, fails to read and means every automation. Writing uses `String`. The rule stays stated once, in `QueryIntSchema`; the contract does not change. A refused reading goes through the codec's own failure path, no cast (CR7). P1.
- **SD7 History in the shared router fake** (D6; R3): `tests/mocks/next/router.tsx` keeps a history: push adds an entry, replace overwrites the current one, setting the address from outside (a link) adds an entry, Back moves to the previous entry and shows it. Back is an outside navigation, so it overtakes held writes as setting the address from outside does now. Resetting the router clears the history. Current users keep their behaviour: writes are still recorded and land as now.

### Key files (changed rows)
| File | Status | Role | Pattern |
|---|---|---|---|
| `src/lib/runsUrl.ts` | new | Runs URL and its codec (SD1, SD3) | `src/lib/mediaUrl.ts` |
| `src/pages/runs/__tests__/runs.filter.test.tsx` | modified | V5, V6, V8, V9, V10 on the shared fake | `src/pages/media/__tests__/media.page.url.test.tsx` |
| `tests/mocks/next/router.tsx` | modified | History (SD7) | its own `holdRouterWrites`, `setRouterAddress` |
| `contract/schemas.ts`, `src/lib/addressBar.ts`, `src/hooks/useAddressBar.ts`, `src/hooks/useAutomationRuns.ts` | unchanged | rule, H2, H4 | — |

Removed rows: `server/__tests__/contract/queryInt.test.ts`; `contract/schemas.ts` as modified; `useAutomationRuns.ts` comment.

### Deliverables (changed)
- **V3** (D1, K5, W3; AC3): a whole number reads as that automation; absent, empty, non-whole or repeated reads as every automation, dropped where it enters. The rule is stated once: the Runs URL reads with `QueryIntSchema`, which does not change.
- **V7** (O3, D3, D5, K2, K4; AC7): the address bar orders quick successive choices; the page adds no ordering, guard or retry of its own, and the box reads the newest address asked for (SD5). The address bar's own tests cover ordering; no Runs page test repeats it.
- **V9** (D6; AC9): a choice adds no history entry (the address bar's send replaces; the page adds no send). Page-tested on the fake's history (SD7): from a page before Runs, open Runs, make two choices, go Back: the router shows the page before Runs.
- **V10** (R3, O7, W4; AC10): the Runs page tests use the shared router fake; they observe the address the page ends on, the history and the runs asked of the API; no test pins the router's method, options or call shape.

### Expected end state (changed)
- `contract/schemas.ts` does not change.
- `tests/mocks/next/router.tsx` keeps a history (SD7); the Media tests that use it pass unchanged.
- `runs.filter.test.tsx`: "choosing an automation updates the URL" (`:56-66`) is replaced by tests of the address, the runs asked for and the history.

### Tests to keep
None beyond the deliverables' tests; the `runsUrl` unit tests (V3) cover what P1 showed.

### Docs and conventions
DC4 dropped. DC1–DC3, DC5 stand.

### Out of scope (changed and added)
- **OS3** (D6): shallow sending is not tested; the shared fake has no server step.
- **OS4**: `automationId=0` reads as automation 0, which none has; the box behaves as for any automation not offered, as today.
- **OS5**: nothing automatic (a lint or dependency rule) enforces AC1; DC1 and code review hold it.

### Trace (changed)
R3 → V5, V6, V9, V10, V11, SD7; K5 → V2, V3, SD3; D1 → V3, SD3; D6 → V9, SD7, OS3; D7 → V1, DC1, DC5, OS5; H1 → SD1, SD3; W3 (amended) → SD3, V3.

### Proofs (changed)
- **P1**: a codec in `runsUrl.ts` reading with `QueryIntSchema` (failure through its own context) and writing with `String`, on the repo's zod: `"3"` → 3, `"007"` → 7; `""`, `"x"`, `"-1"`, `"1.5"` fail to read; 7 → `"7"`.
- **P4**: in the shared fake `push` and `replace` are the same write (`tests/mocks/next/router.tsx:124-125`) and `back` does nothing; no history is observable today and no test pins `useAddressBar`'s send to `replace`. SD7 makes V9 testable.

## Closure check
Closes R1–R3; blocker 0, major 0, minor 2, nit 2. Minor: design amendments to H1 and AC7 unrecorded; "the rule is stated once" false while `IdSchema` (`contract/schemas.ts:15-21`) restates it, with no ledger entry. Nit: SD7 left Back and held-write kind to the builder; SD4's option-text match pulls against V2. All four applied in the final spec.

## Final spec

(Final spec for #280.)

### Target
- Belief 8 (`docs/north-star/purpose.md`): "One meaning per idea. Each idea has one name and one way of working, in what the owner sees, how services are reached and how Warden is built. Two ways of answering one question is a defect, however well each works."
- MVP definition of done, part 3 (`docs/in_progress/mvp/plan.md`): each concept has one name and one mechanism across UI, API, code and docs.
- The plan's "One mechanism" lens: prefer extending the existing authority. A slice that adds a control beside an existing one is rejected.

### Problem statement
The Runs page reaches its own address its own way: it reads the router query by hand and sends its own router replace from the Automation box, beside the address bar the Media page uses. Two ways of doing one job (belief 8, DoD part 3).

The Runs URL has no home; its one parameter is defined three times with no codec: the page's whole-number pattern (restating the contract's rule), the page's writer (wipes every other parameter), the automation row's hand-built link.

This costs maintainers, not users: users see no difference today (O4).

Fixed when:
- R1: the Runs page reads and changes its chosen automation only through the address bar; no page writes its own address any other way.
- R2: a change keeps the rest of the address.
- R3: choosing an automation, "All automations", opening from an automation's link and going Back behave as today; the page's tests prove it through the mechanism, not the router call.

### Design
The agreed design is `docs/in_progress/mvp/280-design.md`, also posted as the "Design (agreed)" comment on #280. It defines K1–K7, D1–D9, H1–H4, F1–F2, W1–W5 and AC1–AC12. The outcome is R1–R3, with observations O1–O7, on #280.

**Design amendments (spec)**
- **W3:** the contract does not change. The Runs URL reads the number with the contract's existing `QueryIntSchema`.
- **H1:** the contract does not expose the text side of the whole-number rule. The Runs URL has its own codec, which reads with `QueryIntSchema`.
- **AC7:** the address bar's own tests prove the ordering of choices. The Runs page test proves only two things: the box reads the newest address asked for, and the page adds no ordering of its own.

### Decisions
- **SD1 The Runs URL module** (H1; D1, D2, D9; K5)
  - The module lives in `src/lib/runsUrl.ts`, beside `src/lib/mediaUrl.ts`.
  - Its definition: "The Runs URL: the Runs page's address, the only holder of the chosen automation. This module is its one reader and writer. The router owns the data." It is pure: no router, no React, no storage.
  - It has three functions:
    - `readRunsUrl(address)` returns the chosen automation.
    - `runsUrlOver(address, chosen)` returns the address with the chosen automation written over it. Every other parameter is kept.
    - `runsUrlFor(automationId)` returns one automation's Runs address. Its doc comment says it returns the text a plain link uses.
  - Naming check: "Runs URL" is the glossary name, and each function's name says what it returns.
  - The parameter name `automationId` is stated once, as a named constant (CR1, CR6). The name does not change, so the automation row's href and `honesty.test.tsx:77-78` stay as they are.
  - The address type is the address bar's `AddressParams`, not a local copy (CR1).
- **SD2 Shape of the chosen automation** (K1, K2)
  - The chosen automation is an automation id, or `undefined` for every automation.
  - This is the shape `useAutomationRuns` and the runs API input already take, so nothing has to reshape it to reach its reader (CR12).
- **SD3 The Runs URL's codec** (H1 and W3 as amended; D1; CR1, CR7, CR14)
  - `runsUrl.ts` defines its own two-way codec between the parameter's text and an automation id. It is built like `UrlNumber` in `src/lib/mediaUrl.ts`.
  - Reading:
    - The reader treats an absent or repeated parameter as every automation.
    - It reads a single text value with the contract's existing `QueryIntSchema`.
    - If that schema refuses the text (including empty text), the read fails, and the result is every automation.
  - Writing uses `String`.
  - The Runs URL restates no pattern. It reads with `QueryIntSchema`, and the contract does not change.
  - A refused read is reported through the codec's own failure path, with no cast (P1).
- **SD4 From the box's option to an automation** (K6)
  - The picked option is resolved by its position among the options:
    - the first option is "All automations", which means every automation;
    - each later option is the next automation offered, in the order offered.
  - The page converts no text, and an option's value text has no meaning to the Runs URL.
- **SD5 How the page binds to the address bar** (H3; D5)
  - The page calls `useAddressBar` directly. Per H3, there is no Runs view hook.
  - The Runs URL read over `shown` is K1. The runs list, the empty-state wording and the page reset (through `useAutomationRuns`) use it.
  - The Runs URL read over `asked` is K2. The Automation box uses it.
  - Each choice calls `change` with a rewrite that applies `runsUrlOver` to the address it is given.
  - The page does not use these:
    - `changeAfterPause`, because a select has no typing;
    - typing keys;
    - `changing`, because the design settles that there is no indicator.
- **SD6 Where the address bar's doc lives** (W5)
  - A new `docs/architecture/address-bar.md`, written fresh rather than moved and re-tensed.
  - `docs/architecture/media-page.md` keeps only how the Media view uses the address bar: what it reads as shown or as asked, typing keys per rule, and "Updating results…". It links to the new doc.
- **SD7 History in the shared router fake** (D6; R3)
  - `tests/mocks/next/router.tsx` keeps a history:
    - a push adds an entry, and a replace overwrites the current entry;
    - setting the address from outside (a link) adds an entry;
    - going Back moves to the previous entry and shows it.
  - Going Back:
    - The fake exports a `goBack()` test helper, and the router object's `back` does the same thing.
    - Going Back counts as an outside navigation, so it overtakes held writes, just as setting the address from outside does.
  - Each held write records whether it was a push or a replace. When released, it adds an entry or overwrites the current one accordingly.
  - Resetting the router clears the history.
  - The fake's current users keep their behaviour: writes are still recorded and land as they do now.

### Key files
| File | Status | Role | Pattern |
|---|---|---|---|
| `src/lib/runsUrl.ts` | new | The Runs URL and its codec (SD1, SD3) | `src/lib/mediaUrl.ts` |
| `src/lib/__tests__/runsUrl.test.ts` | new | V3, V4 | `src/lib/__tests__/mediaUrl.test.ts` |
| `src/pages/runs/index.page.tsx` | modified | SD4, SD5 | `src/hooks/useMediaView.ts` |
| `src/components/AutomationRow/index.tsx` | modified | Link href from `runsUrlFor` (W2) | (none) |
| `src/pages/runs/__tests__/runs.filter.test.tsx` | modified | V5–V10 on the shared fake | `src/pages/media/__tests__/media.page.url.test.tsx` |
| `tests/mocks/next/router.tsx` | modified | History and `goBack()` (SD7) | its own `holdRouterWrites`, `setRouterAddress` |
| `contract/schemas.ts`, `src/lib/addressBar.ts`, `src/hooks/useAddressBar.ts`, `src/hooks/useAutomationRuns.ts` | unchanged | The rule, H2, H4 | (none) |
| `docs/architecture/address-bar.md` | new | DC1 | `docs/architecture/media-page.md` |
| `docs/architecture/media-page.md`, `docs/architecture/system-vs-user-automations.md`, `docs/architecture/fracture-ledger.md`, `GLOSSARY.md`, `src/pages/README.md` | modified | DC1–DC4 | (none) |

### Deliverables
- **V1** (R1, O1, O2, F1, H2, H3, W1, D7; AC1)
  - The Runs page imports no router, reads no router query and sends no router call.
  - The only write of a page's own address anywhere in `src/` is the address bar's send.
  - `router.push` to other pages is navigation, and it stays.
- **V2** (R1, F2, D9, K5, H1, W2; AC2)
  - The Runs URL is the only place in app source that names the chosen automation's parameter or turns it to or from text.
  - The page's reader, the page's writer and the automation row's Runs link all go through it.
  - The link's href is unchanged.
- **V3** (D1, K5, W3; AC3)
  - A whole number reads as that automation.
  - An absent, empty, non-whole or repeated parameter reads as every automation. Unreadable input is dropped where it enters.
  - The Runs URL restates no pattern. It reads with the contract's `QueryIntSchema`, and the contract does not change.
- **V4** (R2, O5, D2, K3; AC4)
  - Choosing an automation sets the parameter, and choosing "All automations" removes it.
  - Both apply over the newest address asked for and keep every other parameter.
  - This holds in the module and on the page, tested with a parameter the page does not know.
- **V5** (R3, D5, K1; AC5)
  - Opening an automation's Runs address shows that automation in the box, and asks the runs API only for its runs.
  - Choosing an automation or "All automations" changes the address, and the runs asked for, to match.
- **V6** (R3, D4; AC6): when the address changes from outside while the page is open (Back, a link), the box and the runs follow it.
- **V7** (O3, D3, D5, K2, K4; AC7 as amended)
  - The address bar orders quick successive choices. Its own tests prove that ordering, and no Runs page test repeats it.
  - The Runs page test proves two things:
    - while a choice is still on its way, the box already shows it (the box reads the newest address asked for);
    - the page adds no ordering, guard or retry of its own.
- **V8** (D8, K7, H4; AC8): after the owner moves to a later page of runs, choosing another automation shows that automation's first page.
- **V9** (D6; AC9)
  - A choice adds no history entry. The address bar's send replaces the entry, and the page adds no send of its own.
  - Page test, on the fake's history (SD7):
    1. Start on a page before Runs.
    2. Open Runs.
    3. Make two choices.
    4. Go Back. The router shows the page before Runs.
- **V10** (R3, O7, W4; AC10)
  - The Runs page tests use the shared router fake.
  - They observe the address the page ends on, the history, and the runs asked of the API.
  - No test pins the router's method, its options or the shape of its call.
- **V11** (R3, O4; AC11): nothing the user sees changes: the box, its options, the automation-names error, the empty-state wording, loading, and each row's link.
- **V12** (W5; AC12): the docs in DC1–DC3 are true, and every `ref:` link they add resolves.

### Expected end state
- `src/lib/runsUrl.ts` exists, with its codec and its unit tests.
- `contract/schemas.ts` does not change.
- `src/pages/runs/index.page.tsx` contains none of these:
  - a `next/router` import;
  - a read of `router.query`;
  - a call to `router.replace`;
  - a number pattern;
  - any conversion of text to a number.
- `src/components/AutomationRow/index.tsx` builds no Runs address by hand.
- `tests/mocks/next/router.tsx` keeps a history and exports `goBack()` (SD7). The Media tests that use the fake pass unchanged.
- Tests expected to change, in `src/pages/runs/__tests__/runs.filter.test.tsx`:
  - The local `vi.mock('next/router')` (`:12-18`) is deleted.
  - "choosing an automation updates the URL" (`:56-66`) is replaced by tests of the address, the runs asked for, and the history.
  - "a deep link shows only that automation" (`:42-54`) is rewritten onto the shared fake.
  - "the header and statuses read consistently" stays.
- `runs.page.test.tsx` and `honesty.test.tsx:77-78` do not change.
- When the change ships, `docs/in_progress/mvp/280-design.md` and this spec are deleted. Their durable content lives in DC1–DC3, and the record stays on #280.

### Tests to keep
None beyond the deliverables' tests. The `runsUrl` unit tests (V3) cover the codec behaviour that P1 showed.

### Docs and conventions
- **DC1** (W5; D3, D4, D6, D7): `docs/architecture/address-bar.md` describes:
  - the mechanism: one address on its way, the next address, typing per key, and the rule that an outside navigation overtakes what is unconfirmed;
  - both users, the Media view and the Runs page, and what each reads as shown and as asked;
  - the rule that a page writes its own address only through the address bar, and that moving to another page is navigation;
  - the rule that a page keeping state in its address has one URL module as its reader and writer (the Media URL, the Runs URL), bound to the address bar.

  `media-page.md` links to it.
- **DC2** (W5; H1): `GLOSSARY.md` gains a Runs URL row: the chosen automation, its one parameter and the three functions, linked to `src/lib/runsUrl.ts`. The Address bar row is re-read so it holds for both users, and links to DC1.
- **DC3** (W5; D9; belief 8)
  - `docs/architecture/system-vs-user-automations.md:109` links to `runsUrlFor` instead of spelling out the address.
  - `docs/architecture/fracture-ledger.md` gains a **Healed** entry, marked "recorded and healed" with the date it lands and #280, against belief 8. The entry:
    - names the two ways the Runs page reached its address;
    - links to the Runs URL and the address bar.
  - The fracture ledger also gains an **Open** entry against belief 8, which this change does not fix:
    - `IdSchema` (`contract/schemas.ts:15-21`) restates `QueryIntSchema`'s digit rule (`:25-31`);
    - its text branch accepts `"0"`, though its number branch accepts only positive numbers.
- **DC4** (D7, R1): the page example in `src/pages/README.md` reads `router.query` by hand. It points to DC1 instead, so the next page does not copy the departure.

### Out of scope
- **OS1** (O6, K7): putting the runs page number in the address. That is a separate change, if wanted.
- **OS2:** page paths are stated both in `src/lib/navigation.tsx` and in each URL module. This is the Media URL's existing pattern, and it belongs to #250 (C15, remaining duplication).
- **OS3** (D6): shallow sending is not tested, because the shared fake has no server step.
- **OS4:** `automationId=0` reads as a whole number, so it names automation 0, which no automation has. The box behaves as it does for any automation not offered, as it does today.
- **OS5:** nothing automatic (a lint rule or a dependency rule) enforces AC1. DC1 and code review hold it.
- **OS6:** `IdSchema`'s restated digit rule is recorded in the fracture ledger (DC3), not fixed here.

### Open questions
None.

### Trace
| Design item | Served by |
|---|---|
| R1 | V1, V2 |
| R2 | V4 |
| R3 | V5, V6, V9, V10, V11, SD7 |
| O1, O2 | V1 |
| O3 | V7 |
| O4 | V11 |
| O5 | V4 |
| O6 | OS1 |
| O7 | V10 |
| K1 | V5, SD2 |
| K2 | V7, SD2 |
| K3 | V4 |
| K4 | V7 |
| K5 | V2, V3, SD3 |
| K6 | SD4 |
| K7 | V8, OS1 |
| D1 | V3, SD3 |
| D2 | V4 |
| D3 | V7 |
| D4 | V6 |
| D5 | V5, V7, SD5 |
| D6 | V9, SD7, OS3 |
| D7 | V1, DC1, DC4, OS5 |
| D8 | V8 |
| D9 | V2, SD1 |
| H1 (amended) | SD1, SD3 |
| H2 | V1 |
| H3 | SD5 |
| H4 | V8 |
| F1 | V1 |
| F2 | V2, SD4 |
| W1 | V1 |
| W2 | V2 |
| W3 (amended) | SD3, V3, DC3, OS6 |
| W4 | V10 |
| W5 | DC1–DC3 |
| AC1–AC6 | V1–V6, in order |
| AC7 (amended) | V7 |
| AC8–AC12 | V8–V12, in order |

### Proofs this spec rests on
- **P1:** this codec works on the repo's zod: it is defined in `runsUrl.ts`, reads with `QueryIntSchema`, reports a failure through its own context with no cast, and writes with `String`.
  - `"3"` reads as 3, and `"007"` reads as 7.
  - `""`, `"x"`, `"-1"` and `"1.5"` all fail to read.
  - 7 writes as `"7"`.
- **P2:** the only write of a page's own address in `src/` is `src/pages/runs/index.page.tsx:50`. The other router calls push to other pages:
  - `automations/index.page.tsx:67`;
  - `dashboard/index.page.tsx:29`;
  - `DashboardContent:65,83,84`.
- **P3:** `vitest.config.ts:70` points `next/router` at the shared fake, and `tests/setup/vitest.ts:41` resets it after each test. Only `runs.filter.test.tsx` overrides it.
- **P4:** in the shared fake today, `push` and `replace` are the same write (`tests/mocks/next/router.tsx:124-125`), and `back` does nothing. So no history can be observed. SD7 is what makes V9 testable.
