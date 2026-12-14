# #280 design: the Runs page goes through the address bar

Outcome: R1–R3 and observations O1–O7 on issue #280. Out of scope: O6 (runs page number in the address).

## Model

The Runs page's address holds the **chosen automation** (not a "filter": the glossary's Filter is a rule key plus a value). New glossary name: **Runs URL**.

Facts
- **K1** Chosen automation as shown: one automation or every automation, as the Runs URL holds it now. Read by the runs list, the empty-state wording and the page reset.
- **K2** Chosen automation as asked: the same, read from the newest address asked for. Shown by the Automation box.
- **K3** The rest of the Runs URL: every other parameter.
- **K4** Address in flight (confirmed, on its way, next): owned by the address bar.
- **K5** How the Runs URL spells the chosen automation: one parameter, a whole number.
- **K6** Automations offered in the box: read only.
- **K7** Runs page number: local state (out of scope); listed only because D8 resets it.

Decisions
- **D1** Read: a whole number is that automation; absent, empty, not a whole number or repeated means every automation. Read once, where the address enters.
- **D2** Write: choosing an automation sets the parameter; "All automations" removes it. Both apply over the newest address asked for and keep K3.
- **D3** Order changes: the address bar.
- **D4** Accept outside navigation (Back, a link, a reload): the address bar.
- **D5** Results read the address as shown; the Automation box reads it as asked (the Media view's split).
- **D6** A change replaces the history entry, never adds one: the address bar's send.
- **D7** A page writes its own address only through the address bar. Moving to another page is navigation, not such a write.
- **D8** The runs list starts from its first page when the shown chosen automation changes.
- **D9** The page's reader, its writer and each automation row's Runs link use one definition of the parameter.

## Homes

- **H1 Runs URL** (new; R1, R2, R3; owns K5, D1, D2, D9). The one reader and writer of the Runs page's address, as [mediaUrl.ts](ref:path:src/lib/mediaUrl.ts) is for the Media page. Reads an address into the chosen automation, dropping unreadable input where it enters. Writes a chosen automation over an address, keeping every other parameter. Writes one automation's Runs address for the automation row's link. One codec both ways (CR14); the parameter name stated once (CR1, CR6). The whole-number rule is not restated: it decodes with the contract's query-integer schema ([schemas.ts](ref:path:contract/schemas.ts):25-29), which the runs API input already uses; the contract exposes the rule's text side for H1 (CR1). Pure: no router, React or storage.
- **H2 Address bar + `useAddressBar`** (existing, unchanged; R1; owns K4, D3, D4, D6, D7). The Runs page becomes its second user.
- **H3 Runs page** (existing; R1, R3; owns D5). Binds H1 to H2: K1 is H1 over the shown address, K2 is H1 over the asked address, the box's change is the address bar's change with H1's write. Holds no copy of the chosen automation; makes no router call. No Runs view hook: one control, no derived state.
- **H4 `useAutomationRuns`** (existing, unchanged; owns K7, D8 and the request key). Given the chosen automation as shown.

## Faults removed

- **F1** (K1, K2, D3, D7; O1, O2): the Runs page reaches its address its own way: reads the router query (`src/pages/runs/index.page.tsx:25-26`) and sends a router replace from the select (`:50-57`). The only own-address write outside the address bar in the repo. Removed by H2, H3.
- **F2** (K3, K5, D1, D2, D9; O5): the Runs URL has no home; the parameter is defined three times with no codec: the page's whole-number pattern (`:27`, restating the contract's rule), the page's writer that wipes other parameters (`:53`), the automation row's hand-built link (`src/components/AutomationRow/index.tsx:69`). Removed by H1.

Not a fault: the runs API's reading of the same id (`contract/automations.ts:157-161`): the server's input boundary and the one statement of the whole-number rule, which H1 reads.

## What it makes wrong

- **W1** `src/pages/runs/index.page.tsx`: router reads, router replace and its number pattern go.
- **W2** `src/components/AutomationRow/index.tsx:69`: the hand-built link uses H1's writer; the href is unchanged, so `honesty.test.tsx:77-78` stays.
- **W3** `contract/schemas.ts` query-integer schema: its text side becomes nameable for H1; runs API behaviour unchanged.
- **W4** `src/pages/runs/__tests__/runs.filter.test.tsx`: its router mock (`:12-18`) gives way to the shared fake in `tests/mocks/next/router.tsx`; the test pinning router replace arguments (`:56-66`) is replaced by tests of the address and the runs asked for; the deep-link test (`:42-54`) stays on the shared fake.
- **W5** Docs: `docs/architecture/media-page.md`'s "The address bar orders every change" becomes the app's address bar doc naming both users, linked from media-page.md. GLOSSARY.md gains a Runs URL row; re-read the Address bar row. `docs/architecture/system-vs-user-automations.md:109` links to H1's writer. The fracture ledger records this case against belief 8 as healed.

## Next-change check

- A second Runs parameter: lands in H1; its control calls the address bar. Passes.
- A third page keeping state in its address: its own URL module beside H1, using H2; the address bar doc tells its author. Passes.
- Renaming the parameter: one place, H1; the link follows. Passes.

## Settled without owner questions

- Unreadable input shows every automation; the next change overwrites it (R3, CR9, the Media URL's precedent).
- The automation row's link uses H1's writer (CR1, CR14).
- No "changing" indicator: nothing the user sees changes (R3); the runs list already shows loading.
- A chosen automation not (yet) among those offered: the box behaves as today.

## Acceptance criteria

Builder follows CR1, CR6, CR7, CR9, CR14, CR16.

- **AC1** (R1, D7, F1): the Runs page has no router call and does not read the router query; across `src/` no page writes its own address except through the address bar.
- **AC2** (R1, D9, F2): the Runs URL is the only place in app source that names the parameter or turns it to or from text; the page and the automation row's link go through it.
- **AC3** (D1): reading gives that automation for a whole number, every automation for absent, empty, non-numeric or repeated; the whole-number rule is stated once, shared with the runs API input. Unit-tested.
- **AC4** (R2, D2): choosing an automation and "All automations" each keep every other parameter. Unit-tested and page-tested with an extra parameter.
- **AC5** (R3, D5): opening an automation's Runs address shows it in the box and asks only for its runs; choosing an automation or "All automations" changes the address and the runs asked for to match. Page-tested.
- **AC6** (R3, D4): an outside address change while open (Back, a link) moves the box and the runs with it. Page-tested on the shared fake.
- **AC7** (D3, D5): two choices while the first is on its way end with address, box and runs on the second; the box shows the second at once. Page-tested by holding router writes. No ordering, guard or retry of the page's own.
- **AC8** (D8): a later runs page, then another automation, shows that automation's first page. Page-tested.
- **AC9** (D6): a choice adds no history entry (the address bar's send).
- **AC10** (R3, O7): the Runs page tests use the shared router fake; no test asserts router call arguments.
- **AC11** (R3): nothing the user sees changes: box, options, automation-names error, empty-state wording, loading, each row's link.
- **AC12** (W5): the address bar doc names both users; GLOSSARY has Runs URL; the fracture ledger records the case healed; every added `ref:` link resolves.

## Amendments (spec, round 1 and closure)

- **W3:** the contract does not change. The Runs URL reads the number with the contract's existing `QueryIntSchema`.
- **H1:** the contract does not expose the rule's text side; the Runs URL's own codec reads with `QueryIntSchema`.
- **AC7:** the address bar's own tests prove the ordering of choices; the Runs page test proves only that the box reads the newest address asked for and the page adds no ordering of its own.
