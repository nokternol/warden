# C22 design: a filter's value is checked against its own rule's type

Design for issue #274 (PR #288), added after review. Measured against `docs/north-star/purpose.md`,
belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a
defect, however well each works."

## Outcome

- **O1** A filter's value is checked against the type of value its own rule takes, and nothing else:
  by TypeScript wherever a filter is written, and at every place a filter enters.
- **O2** A filter whose value is the wrong type for its rule is refused where it enters, with an
  error; it never silently matches nothing. (A request-status filter sent as the text "2" is refused.)
- **O3** Each fact has one home. Every type that follows from another fact is derived from it in the
  type system, never restated by hand.
- **Out of scope:** how a tag or profile choice records its instance (C23, #286); a comma inside a
  text value splitting it (pre-existing).

## Root

- **R1** A filter's value is one loose type for every rule (`FilterValueSchema`, a union of text,
  number, true/false, range and ids). Nothing ties a value to its rule's type, so TypeScript catches
  nothing and each reader guesses the shape at run time.

## Model

What the system must know:
- **M1** Each rule key's data type. Every key has exactly one, for every content type (46 keys, 50 rules).
- **M2** Each data type's value shape: what a text, number, true/false, range, text-list or
  instance-ids value is.
- **M3** A filter: a rule key and a value of that key's data type's shape.
- **M4** How a value is written down: in the address bar, and in a stored saved query.

What it must decide:
- **D1** Whether a filter that arrives is well formed: its key is known and its value has its key's
  shape.
- **D2** Which control the filter bar shows for a rule, and what type of value that control gives.

Events that bring a filter in: the owner sets a control; the address bar is read; a browse request
arrives; a saved query is created; a saved query is read back from storage (including one saved
before a rule's type changed); an automation runs a saved query.

## Code today (`file:line`)

- M1: each registry entry's `dataType` (`server/modules/media/ruleRegistry.ts`, 50 entries), served
  on the descriptor (`contract/media.ts:210`).
- M2: `FilterValueSchema` (`contract/schemas.ts:51`), loose; the address-bar reader's per-type text
  rules (`src/lib/mediaUrl.ts:29`); the stored reader (`mediaQueryService.ts:50` `coerceValue`); the
  predicate helpers that cope with any shape (`ruleRegistry.ts:180-218` `instanceIds`,
  `parseCsvStrings`, `asBool`, `inRange`); run-time guards `isInstanceScopedValue`/`isRangeValue`
  (`contract/schemas.ts:60-66`), used in 8 files.
- M3: `FilterSchema` (`contract/schemas.ts:68`), and a second, hand-written `interface Filter`
  (`ruleRegistry.ts:22`).
- D1: the address-bar reader drops a bad value (`mediaUrl.ts:152`); saving a query checks only range
  and ids shapes by hand (`mediaQueryService.ts:129-162`); a browse request checks nothing per rule.

## Faults (all one fault: M1 and M2 have no single home, so M3 has no exact type)

- **F1** The value type is not tied to the rule key, so TypeScript cannot check a value (R1).
- **F2** D1 is made in three places, partly, and not at all for browse.
- **F3** `Filter` is declared twice (contract and registry).
- **F4** Run-time shape guards and tolerant predicate helpers stand in for a type the compiler should
  know.

## Homes

- **H1** (M1) One table in the contract, `RULE_DATA_TYPES`: each rule key and its data type. `RuleKey`
  is its keys. Serves O1, O3.
- **H2** (M2) One schema per data type in the contract, `RuleValueSchemas`, beside the per-type option
  schemas. Each value type is `z.infer` of its schema. Serves O1, O3.
- **H3** (M3) `FilterSchema` becomes a discriminated union on `ruleKey`, built from H1 and H2; `Filter`
  is its `z.infer`. The registry's own `Filter` is deleted. Serves O1, O3.
- **H4** (D1) The contract decides whether a filter is well formed: a browse request, a saved query's
  create input and its stored read-back all parse through `FilterSchema`. Saving keeps only what is not
  shape: the rule applies to the query's content type, and is offered. Serves O1, O2.
- **H5** (registry) A rule names its key; its data type is read from H1, and its predicate takes that
  data type's value type, so `inRange`, `asBool` and the rest take exact types and the shape guards
  go. Serves O1, O3.
- **H6** (D2) The descriptor's data type comes from H1, so the control the bar picks and the value it
  gives have one source; a control's value is typed by its descriptor's data type. Serves O1.
- **H7** (M4) Each way of writing a value down (address-bar text, stored text) is one codec per data
  type, typed as a mapping over the data types so the compiler requires every type and each codec's
  result is the value type from H2. Serves O1, O3.

One place cannot be proven by the compiler alone: running a filter calls the rule found at run time
for its key, so the value is handed to that rule's predicate in one function, with one narrowing
there. Everything else is derived.

## What this makes wrong

- Delete: `FilterValueSchema`'s loose union, `isInstanceScopedValue`, `isRangeValue`, the registry's
  `Filter`, each registry entry's `dataType` field, the hand checks in `mediaQueryService.create`.
- Change: the address-bar reader and the stored reader (H7); the predicate helpers (H5); the filter
  bar's change handlers and `useMediaView` (H6); the summary and readiness readers.
- Tests that send a wrong-typed value and expect it accepted, or that assert the hand-written save
  errors, change to expect the contract's refusal.
- Docs: `docs/architecture/media-page.md`, `api-contract.md`, the glossary entry for rules and
  filters.

## Next-change check

A new rule: add its key and data type to H1 and its registry entry. Its filter type, its value check
at every boundary, its codecs and its control follow with no other edit; a predicate written for the
wrong type fails to compile. A new data type: add its schema to H2; every codec in H7 and the control
switch fail to compile until they handle it.

## Decided

- **Q1** (owner, 2026-12-13) No stored data needs migrating or tolerating. A stored value is written
  only through `FilterSchema`, so reading it back parses strictly; one that fails is a defect and
  errors, with no guessing and no fallback.
- **Q2** (owner, 2026-12-13) A filter can stop being usable to a saved query in two separate ways,
  each with its own process. A rule removed from Warden's code takes a data migration of saved queries
  with it (once released); a stored key not in the table is a defect and errors on read. A provider
  deleted while a saved query uses one of its filters leaves the key and its value valid, and the
  query shows as broken through the readiness findings it has today (inactive instance, no provider).

## Amendment (owner, 2026-12-13): the source joins each key to its value schema

Replaces H1, H2 and H3's shape; the outcome, model and other homes stand. A key paired with a type
name, then a separate lookup from type name to schema, spread one fact across two maps and could only
be joined again with an assertion. The source is reshaped so each entry holds the whole fact.

- **H1′** `DataTypes` (`contract/schemas.ts`): an object naming each data type (`DataTypes.range ===
  'range'`), so no code matches a bare type string. Each data type is one constant joining its name
  from `DataTypes` and its value schema.
- **H2′** `FILTER_RULES` (`contract/schemas.ts`): a fixed list, one entry per rule key, each joining the
  key, its data type's name and its value schema in a single declaration. It is the one source.
- **H3′** `FilterSchema` is `z.discriminatedUnion('ruleKey', FILTER_RULES)`; `Filter` is its `z.infer`.
  `RuleKey`, each key's value type and each key's data type name are derived from `FILTER_RULES` in
  the type system; a key's data type is read at run time from the same entries. No assertion and no
  lookup between separate maps.
- Proven in a scratch model (`check.cjs` and `tsx`): a request-status filter of `'2'` fails to compile
  and is refused by the schema at run time; a year range parses; a key's data type name is typed and
  readable at run time.
- **H1″** (owner, 2026-12-13) `RuleKeys` (`contract/schemas.ts`): an object naming each rule key
  (`RuleKeys.year === 'year'`). `FILTER_RULES` entries, the registry and every other reference to a
  key read it, so no code matches a bare key string.
- **H3″** (follows the owner's rules: derive from one source, no guessing a shape) Each filter carries
  its data type: every `FILTER_SHAPES` entry declares `dataType` as its data type's literal, defaulted
  from the same entry, so a caller need not send it and a wrong one is refused. Code that handles a
  filter by its kind switches on `filter.dataType`, and TypeScript narrows the value.
- **H5′** The registry is keyed by rule key, each key holding its rules per content type, typed so
  every rule key has rules and each rule's predicate takes its key's value type.
- The list formerly called `FILTER_RULES` is `FILTER_SHAPES` (an entry is a filter's shape, not a rule).

## Amendment (owner, 2026-12-13): the filter bar writes the address, the address makes filters

- A change in the filter bar is written straight into the Media URL as text, through the per-data-type
  codec (H7). The bar and the page's view never build a filter themselves.
- Every filter on the page is made by reading the Media URL back, through the same `FilterSchema` the
  browse request and saved queries use; a value it refuses is dropped there (A8).
- Codecs are used because the app both writes and reads the Media URL. Text that only comes in uses a
  shared one-way reader instead (CR14).

## Acceptance criteria

The code meets the general code rules (`~/.claude/code-rules.md`) CR1–CR10, and these, which are
specific to this change. Each is checked by reading the code or by a test.

- **A1** Each rule key, its data type and the shape of its value are stated together, once, in the
  shared contract between the browser and the server (CR1, CR3).
- **A2** Every rule key and every data type is named in a constant object; nothing else spells one
  out as text (CR6).
- **A3** A filter is one case per rule key. A value is checked only against its own rule's shape,
  by the compiler wherever a filter is written and by the shared contract wherever one arrives (CR4).
- **A4** A filter carries its data type, filled in from its rule's entry when it is not sent; a data
  type that is not its rule's is refused. Code that handles a filter by kind reads that field (CR5).
- **A5** The list of rules is keyed by rule key and typed so that a rule key with no rule, or a rule
  whose test takes another data type's value, fails to compile (CR8).
- **A6** A filter is checked in three places only: a browse request, saving a query, and reading a
  saved query back. Saving adds only the checks that are not shape: the rule applies to the query's
  content type, and the rule is offered (CR9).
- **A7** Reading a saved query back decodes each stored value exactly for its data type. Anything
  else, including a rule key the contract does not know, is an error (CR10).
- **A8** Each way a value is written down (the Media URL, the stored record) has one reader and
  writer per data type, typed so a missing data type fails to compile; the Media URL drops a value
  the contract would refuse (CR8, CR9).
- **A9** A yes/no filter's value is true or false everywhere; only the control's own wording differs.
- **A10** Nothing remains of the loose value type, the run-time shape guards, the rule list's own
  filter type or data type field, or the hand-written shape checks on save.
