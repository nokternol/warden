# C22 spec: a filter's value is checked against its own rule's type (log)

Append-only spec log for issue #274 (PR #288), root R1. Design:
`docs/in_progress/mvp/c22-filter-values.md` (agreed 2026-12-13).

## Draft 1

### Target
- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working … Two ways of
  answering one question is a defect, however well each works."
- Owner rule (2026-12-13): a type that follows from another fact is derived from it in the type
  system, never restated by hand; a loose catch-all type is replaced by a discriminated union so each
  value is checked only against its own case.

### Problem statement
A filter's value has one loose type for every rule (text, number, true/false, range or ids), so
nothing ties a value to its rule's type (R1). TypeScript catches no wrong-typed value anywhere a
filter is written, and each reader guesses the shape at run time. An API caller can send a
request-status filter as the text "2": the contract accepts it and the filter silently matches
nothing. Fixed when each filter's value type follows from its rule key alone, TypeScript refuses a
wrong-typed filter, and every place a filter enters refuses one at run time.

### Design
`docs/in_progress/mvp/c22-filter-values.md`: outcome O1–O3, root R1, homes H1–H7, decision Q1. This
spec builds on it and does not restate or change it.

### Decisions
- **SD1 Where the table and schemas live (H1, H2, H3).** `contract/schemas.ts`, beside the value
  shapes it already holds: `RULE_DATA_TYPES` (a const object: every rule key the registry declares,
  offered or not, to its data type), `RuleKey` (its keys), `DataType` (its values),
  `RuleValueSchemas` (one Zod schema per data type: `string` → text, `number` → number, `boolean` →
  true/false, `range` → `RangeValueSchema`, `csv-strings` → text, `instance-ids` →
  `InstanceScopedValueSchema`), `RuleValue<T extends DataType>` (`z.infer` of its schema), and
  `FilterSchema`, a `z.discriminatedUnion('ruleKey', …)` built from the two tables, with `Filter` its
  `z.infer`. `FilterValue` is deleted; a place that needs "any filter's value" uses `Filter['value']`.
  `RuleOptionSchemas` stays in `contract/media.ts`.
- **SD2 The descriptor (H6).** The descriptor's `key` is `RuleKey`. Its `dataType` stays the
  discriminant that picks the control; the server sets it from `RULE_DATA_TYPES`, never from a field
  of its own.
- **SD3 The registry (H5).** A registry entry names its `key` and no `dataType`. `MediaRule` is a
  union over rule keys whose predicate takes `RuleValue<RULE_DATA_TYPES[K]>`, so a predicate written
  for the wrong value type fails to compile. `inRange`, `asBool`, `parseCsvStrings` and
  `instanceIds` take their exact value types; `isInstanceScopedValue` and `isRangeValue` are deleted.
  The registry's own `interface Filter` is deleted.
- **SD4 The two run-time narrowings.** A filter's key is known only at run time where a filter is
  built from a served descriptor (client) and where a rule is looked up for a filter (server engine).
  Each side narrows in one named function: on the client, a filter is made from a descriptor and a
  value by parsing it through `FilterSchema` (a refusal is a defect and throws); on the server, the
  engine hands a filter's value to its rule's predicate in `testOf`, with the one cast commented
  there. No other cast of a filter value remains.
- **SD5 Where a filter enters (H4).** The browse request and the saved-query create input already
  parse `FilterSchema`, so the discriminated union refuses a wrong type or an unknown key there with
  the contract's error. `MediaQueryService.create` keeps only the checks that are not shape: the rule
  applies to the query's content type, and it is offered.
- **SD6 Read-back (H4, H7, Q1).** A stored filter row is decoded by its key's data type through the
  stored codec, then parsed through `FilterSchema`; a value that fails is a defect and errors. A row
  whose key is no longer in `RULE_DATA_TYPES` keeps today's path: it reads back as stored and the
  query shows the existing unknown-rule readiness finding (rules can be removed; their saved queries
  must not vanish).
- **SD7 Codecs (H7).** Two, each one object typed `{ [T in DataType]: … }` so the compiler requires
  every data type: the address-bar codec (text → `RuleValue<T>`, refusing text its type cannot read,
  as `URL_VALUE` does now) in `src/lib/mediaUrl.ts`, and the stored codec (value ↔ stored text, the
  encodings unchanged) in `server/modules/mediaQueries/mediaQueryService.ts`.

### Key files
| File | Role |
|---|---|
| `contract/schemas.ts` | modified: `RULE_DATA_TYPES`, `RuleKey`, `DataType`, `RuleValueSchemas`, `RuleValue`, keyed `FilterSchema`; `FilterValueSchema` and the shape guards deleted. Pattern: `RuleOptionSchemas` in `contract/media.ts`. |
| `contract/media.ts` | modified: descriptor `key` is `RuleKey`. |
| `contract/scope.ts` | modified: the unoffered rule keys typed `RuleKey`. |
| `server/modules/media/ruleRegistry.ts` | modified: entries without `dataType`; keyed `MediaRule`; exact-typed helpers; `toDescriptor` takes `dataType` from the table; own `Filter` deleted. |
| `server/modules/media/mediaQueryEngine.ts` | modified: `testOf` is the one server narrowing. |
| `server/modules/mediaQueries/mediaQueryService.ts` | modified: stored codec; read-back parses; hand shape checks deleted. |
| `server/modules/media/filterReadiness.ts`, `server/modules/automations/automationExecutor.ts` | modified: read the instance qualifier from the typed value, not a guard. |
| `src/lib/mediaUrl.ts` | modified: address-bar codec; filters built through the client narrowing. |
| `src/hooks/useMediaView.ts`, `src/components/MediaFilterBar/index.tsx`, `src/pages/media/index.page.tsx`, `src/lib/utils/filterSummary.ts` | modified: a control's value typed by its descriptor's data type; no shape guards. |

### Deliverables
- **V1** A browse request whose filter value is the wrong type for its rule, or names no rule, is
  refused with the contract's error naming the filter; a request-status filter sent as "2" is refused,
  sent as 2 it matches. (O1, O2; H3, H4)
- **V2** Creating a saved query with a wrong-typed filter value is refused the same way; a filter for
  the wrong content type or an unoffered rule is still refused by the service. (O2; H4)
- **V3** Writing a filter whose value is the wrong type for its key fails to compile, in client and
  server code alike. (O1; H1–H3)
- **V4** A registry predicate written for the wrong value type fails to compile, and no registry entry
  declares a data type. (O1, O3; H5)
- **V5** Every served descriptor's data type is its key's entry in the table. (O3; H6)
- **V6** A saved query reads back with every value in its key's type; a stored value its type cannot
  read errors; a filter whose rule was removed still shows the unknown-rule finding. (O1; H4, H7, Q1)
- **V7** The address bar reads each value through its data type's codec; text its type cannot read is
  dropped, as today. (O1; H7)

### Expected end state
- One table of rule keys to data types and one schema per data type, both in the contract; every
  value type, `Filter`, `RuleKey`, the registry's predicate parameter types and the codecs' types are
  derived from them.
- Deleted: `FilterValueSchema`, `FilterValue`, `isInstanceScopedValue`, `isRangeValue`, the registry's
  `Filter`, every registry entry's `dataType`, `coerceValue`'s guessing, `mediaQueryService.create`'s
  hand shape checks.
- Tests expected to change: those asserting the service's shape errors (now the contract's refusal),
  and any fixture building a filter with a loose value or an untyped key.

### Tests to keep
None yet.

### Docs and conventions
- `docs/architecture/media-page.md` and `docs/architecture/api-contract.md`: a filter's value type
  follows from its rule key, through the contract's table.
- `GLOSSARY.md`: the rules entry names `RULE_DATA_TYPES`, `RuleValueSchemas` and the keyed `Filter`;
  deprecated: `FilterValue`, `isInstanceScopedValue`, `isRangeValue`, a registry entry's `dataType`.

### Out of scope
- How a tag or profile choice records its instance (C23, #286).
- A comma inside a text-list value splitting it (pre-existing).
- Whether `instanceScoped` follows from the data type (not part of R1).

### Open questions
None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | "nothing ties a value to its rule's type" / Q1 | SD6 keeps a second read-back path for a stored row whose key left `RULE_DATA_TYPES`: it "reads back as stored" and shows the unknown-rule finding. Q1 says no tolerance and no fallback, and a typed `Filter` cannot hold an unknown key, so this path needs either a loose second filter type or a cast. That brings back the loose shape R1 removes, for rule removal, which the problem statement does not carry. | A saved query survives a rule's removal. | Target question, not a design change: ask the owner whether removal of a rule is in scope. If not, strict parse everywhere and let an unknown key error like any defect (Q1). If it stays, say how it is typed so the loose value stays out of `Filter`. |
| O2 | nit | "each reader guesses the shape" | SD4 client narrowing parses every constructed filter through `FilterSchema` at run time and throws. This repeats a check the compiler already makes where the descriptor's data type is known. | A filter built from a served descriptor is checked. | Acceptable as one named function, since the key is only known at run time. Keep it to a single call site. |
| O3 | nit | none | SD1 lists `RuleValue<T>` as a generic beside `RuleValueSchemas`. | A name for a value type. | `z.infer<(typeof RuleValueSchemas)[T]>` inline at its two uses, if the alias ends up with fewer than three. |

Nothing above minor. The shape (one table, one schema map, a derived discriminated union, two typed codecs) is the smallest that delivers V1-V7. Every deleted piece (`FilterValueSchema`, the guards, the registry's `Filter` and `dataType`) is a net reduction.

Fractures noticed:
- `server/modules/mediaQueries/mediaQueryService.ts:50` `coerceValue` and `src/lib/mediaUrl.ts:29` `URL_VALUE` are two per-type readers of one value. The spec's H7 codecs cover this.

## Round 1 · Hazard review

Scratch experiments (zod 4.3.6, TypeScript 5.9.3) are in `/tmp/claude-1000/s/502910482166/scratchpad/ts/` (`exp1.ts` contract union and narrowing, `exp2.ts` keyed `MediaRule`, `exp3.ts` zod error paths). What they confirm: a keyed `MediaRule` union under `as const satisfies readonly MediaRule[]` does type each predicate's `value` from its literal `key`. Duplicate keys (`tagIds` movie and series) work too, and a wrong-typed predicate fails (`exp2.ts(15)`: "types 'number' and 'string' have no overlap"). The findings below are what does not work as the spec states it.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | "every place a filter enters refuses one at run time" | yes | yes | SD6 says a stored row whose key has left `RULE_DATA_TYPES` "reads back as stored". It cannot be built that way. Such a row cannot be a `Filter` (the keyed union has no member for it). The record goes out through `MediaQueryRecordSchema`, whose `filters` is `z.array(FilterSchema)`. oRPC checks every handler's output, so the row fails the output check, and `GET /api/media-queries` answers 500 for **every** saved query once any one of them names a removed rule. `getById` fails the same way, and with it every automation run that loads the query. So the unknown-rule finding V6 promises is never shown. This is new evidence for O1: the output check makes the cost a broken query list, not only a loose type. O1's other option, "let an unknown key error like any defect", leads to the same broken list. It moves away from belief 5: "Warden owns only what the owner makes in it: connections, conditions, automations … It must never lose these." The target therefore settles it: the path stays. | `contract/schemas.ts:90` (`filters: z.array(FilterSchema)`), `contract/mediaQueries.ts:9,14` (outputs), `server/kernel/api.ts:66` ("a handler result that breaks the contract's output, is a logged 500"), `server/modules/mediaQueries/mediaQueryService.ts:39-46,103-104,205-207`, `server/modules/automations/automationExecutor.ts:435`, `src/lib/utils/filterSummary.ts:51-55` (`labelFromKey`: the client already shows removed-rule chips) | Keep SD6's path, and give the read-back a named shape that the type and the response schema both carry, without loosening `Filter`. For example, a saved query's record holds `filters: Filter[]` plus `removedRuleKeys: string[]` (or one `RemovedRuleFilter { ruleKey: string; stored: string }` list). Each gets its own response schema, and readiness, the executor and `summarizeFilters` each read it. Say which, and add it to V6. |
| H2 | major | "each reader guesses the shape at run time" | yes | yes | Deleting `isInstanceScopedValue`/`isRangeValue` leaves no way to narrow a `Filter`'s value by its key. Narrowing on `RULE_DATA_TYPES[f.ruleKey] === 'instance-ids'` does **not** narrow `f.value`. Only a structural test (`'ids' in f.value`, which is the deleted guard written inline) does. Seven readers branch on a filter's value type. In each, the builder will either rewrite the guard inline (the same guessing R1 removes) or cast, which breaks SD4's "No other cast of a filter value remains". | `exp1.ts(37)`: `Property 'providerId' does not exist on type 'string \| number \| boolean \| {…} \| {…}'` after the table check. Readers: `server/modules/media/mediaQueryEngine.ts:42`, `server/modules/media/filterReadiness.ts:195`, `server/modules/automations/automationExecutor.ts:645`, `src/lib/mediaUrl.ts:191-203`, `src/lib/utils/filterSummary.ts:33-48`, `src/components/MediaFilterBar/index.tsx:193-225,400` | Add one contract narrowing derived from the table: `FilterOf<T extends DataType>` (the members of `Filter` whose key's type is `T`), and `filterOfType(filter, dataType): FilterOf<T> \| undefined`, implemented as `RULE_DATA_TYPES[filter.ruleKey] === dataType`. Its one assertion is commented there. Every reader above uses it. Count it in SD4 (three narrowings, not two), and list the readers in Key files. |
| H3 | major | "TypeScript refuses a wrong-typed filter" | yes | yes | SD1 says `FilterSchema` is "built from the two tables, with `Filter` its `z.infer`". Built by mapping over the table, `z.infer` is the loose union: `{ ruleKey: 'requestStatus', value: '2' }` compiles. The keyed type only appears through a mapped schema type plus an `as unknown as` assertion. Likewise, `getRule` returns the `MediaRule` union, so `getRule(k, c)!.predicate(item, v)` takes `never`. The ~200 direct predicate calls in the registry tests then fail to compile. The spec offers no lookup for a caller that knows the key, and its "no other cast" claim rules one out. | `exp1.ts` attempt A: no error on line 24 (`FilterA`); attempt B (`FilterSchemaOf` mapped type + assertion) errors on line 31 as intended. `exp2.ts(21)`: "Argument of type 'number' is not assignable to parameter of type 'never'". Calls: `server/__tests__/modules/media/ruleRegistry.test.ts:209-779` | State the contract's construction: a mapped type over `RuleKey` gives each member's schema, and one commented assertion builds the array. V3's compile check proves it. Add a keyed lookup for static keys, `ruleOf<K extends RuleKey>(key: K, contentType): MediaRuleOf<K> \| undefined`, with its one assertion, or say the tests go through the engine instead. Then SD4's count of casts must include both. |
| H4 | major | "every place a filter enters refuses one at run time" | yes | yes | Today the client carries a boolean filter's value as the **text** `'true'`/`'false'` from end to end: the control's options, the Media URL reader, the view, and every test fixture. Under `boolean → z.boolean()`, every boolean filter the bar sends to browse or save is refused (400). The spec never states that the client's representation changes. The compiler catches the codec's result type, but not the comparisons that silently stop matching. `conditionLabel` compares `o.value === value` against the union and compiles, so the active chip disappears. `OptionFilter` is fed `value as 'true' \| 'false'`, a cast that hides the mismatch. `filtersWith` takes `Record<string, FilterValue>` with `'true'` fixtures, so those tests keep passing while testing nothing real. | `src/components/MediaFilterBar/index.tsx:129-134` (`value: 'true' as const`), `:197`, `:345`; `src/lib/mediaUrl.ts:31` (`boolean: z.enum(['true','false'])`); `src/hooks/__tests__/useMediaView.test.tsx:92-94`; `src/components/MediaFilterBar/__tests__/MediaFilterBar.test.tsx:562-570,880,1142` | State it in SD7 and the deliverables. A boolean filter's value is `true`/`false` everywhere. The Media URL codec maps the text `'true'`/`'false'` to and from it. The boolean control maps its option strings at the control and nowhere else. Test fixtures are typed `Filter` (keyed), so a string boolean fails to compile. Add a deliverable: a boolean filter set in the bar is sent as `true`, and its chip shows. |
| H5 | major | "each reader guesses the shape at run time" | yes | yes | SD7's Media URL codec, `{ [T in DataType]: text → RuleValue<T> }`, cannot express two of the six types. A range is read from two parameters (`…Min`, `…Max`) that build up one value. An instance-ids value is a CSV plus a `…ProviderId` sibling. The codec also covers only reading. The writer `mediaUrlFor` makes the same per-type decision a second way, by `typeof value` and the deleted guard. So after the change there would still be two ways of encoding one value, which belief 8 calls a defect. | `src/lib/mediaUrl.ts:83-88` (range parameters), `:118-123,157-165` (qualifier), `:148-150` (bounds build up), `:186-204` (writer) | Define each data type's Media URL codec over the rule's parameters, in both directions. For example, `read(param: (suffix: '' \| 'Min' \| 'Max' \| 'ProviderId') => string \| undefined): RuleValue<T> \| undefined` and `write(value: RuleValue<T>): Partial<Record<suffix, string>>`. `readMediaUrl` and `mediaUrlFor` both go through it, and `asContractValue` goes. Extend V7 to the writer. |
| H6 | major | "nothing ties a value to its rule's type" | yes | no | The new things are placeholders. SD7 introduces "the address-bar codec" and "the stored codec", and SD4 "one named function" on the client, none of them named. "Address bar" is also a second name for the glossary's **Media URL**. | `GLOSSARY.md:73` (**Media URL**); `grep -rn "filterFor\|MEDIA_URL_VALUES\|STORED_VALUES"` finds no clash | (1) `MEDIA_URL_VALUES` in `src/lib/mediaUrl.ts`: how each data type's value is written to and read from a rule's Media URL parameters. It owns no data, and works with `readMediaUrl`, `mediaUrlFor` and `computeFieldIndex`. (2) `STORED_VALUES` in `mediaQueryService.ts`: how each data type's value is written to and read from a stored filter row's `value` text. It owns no data, and works with `create`, `list`, `getById` and `mediaQueryFilterValues`. (3) `filterFor(rule: MediaRuleDescriptor, value: unknown): Filter`: makes a filter from a served rule and a value, throwing when the value is not of the rule's type. It owns no data, and works with `readMediaUrl` and `useMediaView`'s change handlers. Use "Media URL" in the spec, not "address bar". |
| H7 | major | "every place a filter enters refuses one at run time" | yes | yes | V1 says the refusal is "the contract's error naming the filter", and V2 says save is refused "the same way". The contract's error does not name the filter. Zod gives the path `['filters', 0, 'value']` with "Invalid input: expected number, received string", or a bare "Invalid input" for an unknown key. `invalidInput` keeps only the top-level field, so the owner or an API caller sees `errors.filters: ['Invalid input: expected number, received string']`, with no rule. The service's errors today name the key. V1 cannot pass as written, and the builder would have to choose between kernel-wide error formatting and a per-option message. | `exp3.ts` output: `[{"path":["filters",0,"value"],"message":"Invalid input: expected number, received string"}]`, `[{"path":["filters",0,"ruleKey"],"message":"Invalid input"}]`; `server/kernel/api.ts:104-115`; `server/modules/mediaQueries/mediaQueryService.ts:137-160` | Decide where the rule's key enters the message. For example, each option's `value` schema carries an error naming its key (built from the table, so it is still derived). Or drop "naming the filter" from V1 and V2 and accept a field-level error, saying so as a change from the save errors of today. |
| H8 | minor | "each filter's value type follows from its rule key alone" | yes | no | The set of rule keys now lives in two lists, `RULE_DATA_TYPES` and `MEDIA_RULES`. `key: K` stops a rule whose key is missing from the table, but nothing stops a table key that no rule has. A stale table key then passes the contract on browse, and is refused later as "a filter that no longer exists". It also bypasses SD6's unknown-key path, which is decided by table membership. The glossary still calls `MEDIA_RULES` "the single authority". | `server/modules/media/mediaQueryEngine.ts:40-41`; pattern to follow: `server/modules/media/ruleRegistry.ts:937-942` (`_everyReportedFactHasARule`); `GLOSSARY.md:71` | Add a compile check beside the existing one: `Record<Exclude<RuleKey, (typeof MEDIA_RULES)[number]['key']>, never>`. Add to Docs: the glossary names the table as the authority for keys and data types, and `MEDIA_RULES` as the authority for rules. |
| H9 | minor | "each reader guesses the shape at run time" | yes | no | SD7 keeps the stored encodings "unchanged" but deletes `coerceValue`'s guessing, without saying what the stored decoder accepts. Today a boolean reads `'true'` or `'1'` as true and anything else as false, and a number reads `''` as 0. A decoder that keeps those rules still guesses, and the stored value reads back silently wrong instead of erroring as Q1 requires. `'1'` was writable, because the loose schema accepted a number for a boolean rule. | `server/modules/mediaQueries/mediaQueryService.ts:50-59` | State each type's stored decoding exactly. Boolean: `'true'` gives true, `'false'` gives false, anything else errors. Number: non-empty finite numeric text, anything else errors. Range and ids: JSON, then the schema. Text: as stored. Put a stored `'1'` for a boolean rule into V6's failing case. |
| H10 | nit | "every place a filter enters refuses one at run time" | yes | no | SD4's client narrowing throws on a refused value, and it also runs on owner input. A range box accepts `1e999` (`parseFloat` gives `Infinity`, which is not NaN), and zod 4's `z.number()` refuses it, so typing it throws in a change handler. | `src/components/filters/NumberRangeFilter/index.tsx:6-8` | The range inputs drop a non-finite number (`Number.isFinite`), as they already drop NaN. |

Out of scope:
- Browse accepts a known key for the wrong content type, or a rule that is deferred. The engine then refuses it as "a filter that no longer exists" (`server/modules/media/mediaQueryEngine.ts:40-41`): a misleading message, and browse never checks that a rule is offered.
- An empty range `{}` is accepted and matches every title that holds the number. The comment at `src/components/MediaFilterBar/index.tsx:174` says the server rejects it.
- Under Q1 (settled), one defective stored row makes `list()` fail for every saved query, not just its own.

Fractures noticed:
- `server/modules/mediaQueries/mediaQueryService.ts:39` declares `MediaQueryRecord` by hand beside `contract/schemas.ts:307` (`z.infer`), and `mediaQueryService.ts:21` `MediaQueryValue` beside `MediaQueryValueSchema` (`contract/schemas.ts:154`).
- `server/modules/media/ruleRegistry.ts:495` (and every movie-only or series-only predicate) casts `item as NormalizedMovie`, because the item a rule's predicate takes does not follow from the rule's content types.

## Round 1 · Proof

- **H1** holds: a handler result that breaks the contract's output is a 500 (`server/kernel/api.ts:60-67`), and a saved query's record carries `filters: z.array(FilterSchema)`. Settled by the owner instead of by a second record shape: see the design's Q2.
- **H2** holds: reviewer's `scratchpad/ts/exp1.ts(37)`: a table check on `ruleKey` does not narrow `value`.
- **H3** holds: `exp1.ts` attempt A compiles `{ ruleKey: 'requestStatus', value: '2' }` when the union is mapped from the table at run time; attempt B (a mapped schema type plus one assertion) refuses it. `exp2.ts(21)`: a predicate reached through `getRule` takes `never`.
- **H4** holds: the boolean control's options are the text `'true'`/`'false'` (`src/components/MediaFilterBar/index.tsx:129-134`) and the Media URL reader keeps the text (`src/lib/mediaUrl.ts:31`).
- **H7** holds: `exp3.ts`: Zod's error path is `['filters', 0, 'value']` with no rule key.
- **O1** resolved by the owner (design Q2): a stored key not in the table is a defect.

## Draft 2

### Responses to round 1
| Finding | Response |
|---|---|
| H1 (blocker) | Taken to the owner (design Q2). A rule removed from code takes a data migration; a stored key not in the table errors on read (SD6). A deleted provider leaves the key valid; readiness shows it as today. No second record shape. |
| H2 (major) | SD4: one contract narrowing by data type, `filterOfType`, derived from the table; every reader that branches on a value's type uses it. |
| H3 (major) | SD1 states the construction: a mapped schema type over `RuleKey` and one commented assertion. SD4 adds `ruleOf` for a caller that knows its key. |
| H4 (major) | SD8: a boolean filter's value is `true`/`false` everywhere; the control maps its option text at the control only. V8 added. |
| H5 (major) | SD7: `MEDIA_URL_VALUES` reads and writes each data type over the rule's parameters; `readMediaUrl` and `mediaUrlFor` both use it; `asContractValue` goes. V7 extended to writing. |
| H6 (major) | Named: `MEDIA_URL_VALUES`, `STORED_VALUES`, `filterFor`; "Media URL" replaces "address bar". |
| H7 (major) | SD9: each key's value schema carries an error naming the rule key, built from the table. |
| H8 (minor) | SD10: a compile check that every table key has a registry rule; glossary names the table as the authority for keys and data types. |
| H9 (minor) | SD7: `STORED_VALUES` decodes exactly; anything else errors. V6 includes a stored `'1'` for a boolean. |
| H10 (nit) | SD11: the range inputs drop a non-finite number. |
| O1 (minor) | Resolved by design Q2 (see H1). |
| O2 (nit) | Kept: `filterFor` is the one client site. |
| O3 (nit) | Left to the builder: `RuleValue<T>` stays only if used in three or more places. |

### Decisions
- **SD1 Where the table and schemas live (H1, H2, H3).** `contract/schemas.ts`: `RULE_DATA_TYPES` (a
  const object: every rule key the registry declares, offered or not, to its data type), `RuleKey`
  (its keys), `DataType` (its values), `RuleValueSchemas` (one Zod schema per data type: `string` →
  text, `number` → finite number, `boolean` → true/false, `range` → `RangeValueSchema`, `csv-strings`
  → text, `instance-ids` → `InstanceScopedValueSchema`), and `FilterSchema`, a
  `z.discriminatedUnion('ruleKey', …)`. Its type is a mapped type over `RuleKey` giving each member
  `z.object({ ruleKey: z.literal(K), value: RuleValueSchemas[RULE_DATA_TYPES[K]] })`; the array of
  members is built from the table at run time and given that type by one commented assertion. `Filter`
  is `z.infer<typeof FilterSchema>`. `FilterValue` is deleted; "any filter's value" is
  `Filter['value']`.
- **SD2 The descriptor (H6).** Its `key` is `RuleKey`. Its `dataType` stays the discriminant that picks
  the control; the server sets it from `RULE_DATA_TYPES`.
- **SD3 The registry (H5).** An entry names its `key` and no `dataType`. `MediaRule` is a union over rule
  keys whose predicate takes its key's value type (`MEDIA_RULES … as const satisfies readonly
  MediaRule[]` types each predicate from its literal key). The helpers take exact value types;
  `isInstanceScopedValue`, `isRangeValue` and the registry's own `Filter` are deleted.
- **SD4 Narrowing, each in one named function with its one commented assertion; no other cast of a
  filter value remains.**
  - `filterOfType(filter, dataType)` (contract): the filter, typed as one of `dataType`'s keys, or
    undefined. Used by every reader that branches on a value's type (engine, readiness, executor,
    summary, Media URL, filter bar).
  - `filterFor(rule, value)` (`src/lib/filterFor.ts`): makes a filter from a served rule and a value by
    parsing it through `FilterSchema`; a refusal is a defect and throws. The client builds filters only
    here.
  - `testOf` (engine): hands a filter's value to its rule's predicate.
  - `ruleOf(key, contentType)` (registry): the rule for a key known at compile time, typed by that key;
    for callers such as the registry tests.
- **SD5 Where a filter enters (H4).** Browse and the saved-query create input parse `FilterSchema`, so a
  wrong type or an unknown key is refused there. `MediaQueryService.create` keeps only what is not
  shape: the rule applies to the query's content type, and it is offered.
- **SD6 Read-back (H4, H7, Q1, Q2).** A stored filter row is decoded through `STORED_VALUES` by its
  key's data type and parsed through `FilterSchema`. A key not in the table, or a value that fails, is
  a defect and errors. A deleted provider leaves key and value valid; readiness reports it as today.
- **SD7 Codecs (H7), each typed `{ [T in DataType]: … }` so the compiler requires every data type.**
  - `MEDIA_URL_VALUES` (`src/lib/mediaUrl.ts`): how each data type's value is written to and read from
    its rule's Media URL parameters (the value's own parameter, and for a range `…Min`/`…Max`, for ids
    the `…ProviderId` qualifier). Owns no data. `readMediaUrl` and `mediaUrlFor` both use it;
    `URL_VALUE` and `asContractValue` go. Text its type cannot read is dropped, as today.
  - `STORED_VALUES` (`server/modules/mediaQueries/mediaQueryService.ts`): how each data type's value is
    written to and read from a stored filter row's text, encodings unchanged. Owns no data. Decoding is
    exact: boolean `'true'`/`'false'`; number non-empty finite numeric text; range and ids JSON then
    their schema; text as stored. Anything else errors.
- **SD8 Booleans (H4).** A boolean filter's value is `true`/`false` in every layer. The boolean control
  maps its option text to and from it at the control and nowhere else; the Media URL holds
  `'true'`/`'false'` through `MEDIA_URL_VALUES`.
- **SD9 Errors name the filter (H7).** Each member's value schema carries an error message naming its
  rule key, built from the table, so a refusal reads which filter was wrong.
- **SD10 Keys stay one list (H8).** A compile check beside `_everyReportedFactHasARule`: every
  `RuleKey` has a rule in `MEDIA_RULES`, and every rule's key is a `RuleKey`.
- **SD11 Range inputs (H10).** The range controls drop a non-finite number as they drop NaN.

### Key files
| File | Role |
|---|---|
| `contract/schemas.ts` | modified: table, `RuleKey`, `DataType`, `RuleValueSchemas`, keyed `FilterSchema`, `filterOfType`; `FilterValueSchema` and the guards deleted. Pattern: `RuleOptionSchemas` in `contract/media.ts`. |
| `contract/media.ts`, `contract/scope.ts` | modified: descriptor `key` and unoffered keys typed `RuleKey`. |
| `server/modules/media/ruleRegistry.ts` | modified: entries without `dataType`; keyed `MediaRule`; `ruleOf`; key check; descriptor data type from the table. |
| `server/modules/media/mediaQueryEngine.ts` | modified: `testOf` narrowing; instance qualifier through `filterOfType`. |
| `server/modules/mediaQueries/mediaQueryService.ts` | modified: `STORED_VALUES`; strict read-back; hand shape checks deleted. |
| `server/modules/media/filterReadiness.ts`, `server/modules/automations/automationExecutor.ts` | modified: through `filterOfType`. |
| `src/lib/filterFor.ts` | new: `filterFor`. Pattern: `src/lib/mediaUrl.ts`. |
| `src/lib/mediaUrl.ts` | modified: `MEDIA_URL_VALUES` both directions. |
| `src/hooks/useMediaView.ts`, `src/components/MediaFilterBar/index.tsx`, `src/pages/media/index.page.tsx`, `src/lib/utils/filterSummary.ts`, `src/components/filters/NumberRangeFilter/index.tsx`, `src/components/filters/MobileRangeInputs/index.tsx` | modified: typed values, booleans, `filterFor`, finite ranges. |

### Deliverables
- **V1** A browse request whose filter value is the wrong type for its rule, or names no rule, is
  refused with an error naming the filter; a request-status filter sent as "2" is refused, as 2 it
  matches. (O1, O2; H3, H4)
- **V2** Creating a saved query with a wrong-typed filter value is refused the same way; a filter for
  the wrong content type or an unoffered rule is still refused by the service. (O2; H4)
- **V3** Writing a filter whose value is the wrong type for its key fails to compile, in client and
  server code alike. (O1; H1–H3)
- **V4** A registry predicate written for the wrong value type fails to compile; no registry entry
  declares a data type; a table key with no rule fails to compile. (O1, O3; H5)
- **V5** Every served descriptor's data type is its key's entry in the table. (O3; H6)
- **V6** A saved query reads back with every value in its key's type; a stored value its type cannot
  read (such as `'1'` for a boolean) errors, as does a stored key not in the table; a query whose
  provider was deleted still shows as broken. (O1; H4, H7, Q1, Q2)
- **V7** The Media URL reads and writes each value through its data type's codec; text its type cannot
  read is dropped, as today. (O1; H7)
- **V8** A boolean filter set in the filter bar is sent as `true` or `false` and its chip shows. (O1, O2;
  H3, H6)

### Expected end state
- One table of rule keys to data types and one schema per data type in the contract; `Filter`,
  `RuleKey`, the predicates' value types and the codecs' types derive from them, with the four named
  narrowings the only assertions.
- Deleted: `FilterValueSchema`, `FilterValue`, `isInstanceScopedValue`, `isRangeValue`, the registry's
  `Filter`, every registry entry's `dataType`, `coerceValue`, `URL_VALUE`, `asContractValue`,
  `mediaQueryService.create`'s hand shape checks.
- Tests expected to change: those asserting the service's shape errors; fixtures with text booleans or
  loose values; registry tests calling predicates through `getRule` (to `ruleOf`).

## Round 2 · Hazard review

Scratch experiments are in `/tmp/claude-1000/s/502910482166/scratchpad/ts/`, checked with the TypeScript API (`check.cjs`) and run with `tsx`. `exp4.ts` covers `filterOfType`, codec dispatch and a generic lookup; `exp5.ts` covers SD9's error messages; `exp6.ts` covers id bounds; `exp7.ts` covers a sound generic `getRule`. Confirmed working as Draft 2 states: `filterOfType` with `FilterOf<T> = Extract<Filter, { ruleKey: <keys whose type is T> }>` and one assertion narrows `value` (`exp4.ts` lines 11–12 compile; given an un-narrowed `DataType` it returns the union, line 15). The mapped `FilterSchema` with one assertion refuses `{ ruleKey: 'requestStatus', value: '2' }` (round 1 `exp1.ts`). SD10's check is expressible as `Record<Exclude<RuleKey, (typeof MEDIA_RULES)[number]['key']>, never>`.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| R2-H1 | blocker | "nothing ties a value to its rule's type" (registry side) | yes | yes | SD4 adds `ruleOf(key, contentType)` beside `getRule(key, contentType)`. Both answer the same question over the same rules, "the rule for this key and content type". Belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a defect, however well each works." A production function added for the tests is also a second way. Once `Filter.ruleKey` and the stored key are `RuleKey`, every `getRule` caller already passes a `RuleKey`. One generic lookup serves both static and run-time keys. Its return type matters: typed `MediaRuleOf<K>` (the shape round 1's H3 suggested), a run-time key gives a predicate that takes any value, and it compiles with no cast. That silently bypasses `testOf`'s narrowing. Typed `Extract<MediaRule, { key: K }>`, a run-time key gives `never`, so `testOf` keeps its one assertion. The name `ruleOf` also sits next to the client's `ruleFor` (`src/lib/mediaUrl.ts:98`), which does a different job. | `server/modules/media/ruleRegistry.ts:928` (`getRule(key: string, …)`). Callers: `mediaQueryEngine.ts:39`, `filterReadiness.ts:138`, `automationExecutor.ts:648,687`, `mediaQueryService.ts:102,135,205`. `exp4.ts(36)`: `getRule(f.ruleKey,'movie')!.predicate(item, f.value)` compiles under `MediaRuleOf<K>`. `exp7.ts(12)`: under `Extract<MediaRule,{key:K}>` the same call errors (`parameter of type 'never'`), and `exp7.ts(11)`: a static key types its value. | Drop `ruleOf`. Make `getRule<K extends RuleKey>(key: K, contentType): Extract<MediaRule, { key: K }> \| undefined` the one lookup, with its one commented assertion (it replaces today's widening cast). Count it in SD4 in place of `ruleOf`, and have the registry tests call `getRule`. |
| R2-H2 | major | "each reader guesses the shape at run time" | yes | yes | SD7 types each codec `{ [T in DataType]: … }`, and SD4 claims "four named narrowings … the only assertions". Neither says how a `Filter` reaches its codec's write side: `STORED_VALUES` encoding in `create`, `MEDIA_URL_VALUES` writing in `mediaUrlFor`. Indexing directly does not compile, because the parameter becomes `never`. A generic helper `encodeAs<T>(dt: T, v: RuleValue<T>)` compiles with **no** assertion and is unsound: `T` is inferred as the whole union, so it accepts any value for any type. That is the cast the spec forbids, hidden by inference. The builder will either stop, add a fifth unnamed assertion, take the silent unsound helper, or write six `filterOfType` branches at each site. The read-back has a related gap. SD6 indexes `RULE_DATA_TYPES` by a stored `string` key, and `in` does not narrow a string to `RuleKey`. | `exp4.ts(20)`: `STORED_VALUES[RULE_DATA_TYPES[f.ruleKey]].encode(f.value)` gives "not assignable to parameter of type 'never'". `exp4.ts(22)`: `encodeAs(RULE_DATA_TYPES[f.ruleKey], f.value)` compiles. `exp4.ts(23)`: the helper does refuse a mismatched literal. Write sites: `mediaQueryService.ts:58,176`, `src/lib/mediaUrl.ts:186-204`. Read site: `mediaQueryService.ts:100-104,204-207` (`fv.ruleKey: string`). | Name the dispatch. For example, one contract function `valueOf`-style or a per-codec `encode(filter: Filter)` built on a single generic dispatch, with its commented assertion counted in SD4 (five narrowings). Alternatively, state that the write sites go through `filterOfType` per data type. For the read-back, narrow the stored key with a `RuleKeySchema` (`z.enum` over the table's keys) before indexing the table. SD2's descriptor `key` needs that schema anyway. |
| R2-H3 | major | "every place a filter enters refuses one at run time" (V1, V2) | yes | yes | SD9's mechanism, "each member's value schema carries an error message naming its rule key", cannot name the key for range or instance-ids values. Zod gives a nested issue its own schema's message, not the member's: `{ min: 'x' }`, `{ lo: 1 }` and `{ ids: [-1] }` all reach the owner without the key. `RuleValueSchemas` is also one shared schema per data type, so it cannot carry a per-key message. That means building each value schema per key (every leaf), which changes SD1's table and the mapped type it feeds. `invalidInput` keeps only the message, under the top-level field, so whatever the message lacks is lost. Only the unknown-key case works as stated, through the union's own `error`. | `exp5.ts`, member-level `error` on `z.object`: `["filters",0,"value","min"] "Invalid input: expected number, received string"`, `["filters",0,"value"] "Unrecognized key: \"lo\""`, `["filters",0,"value","ids",0] "Too small: expected number to be >0"`; union-level `error`: `["filters",0,"ruleKey"] "unknown filter \"nope\""`. A per-leaf `z.number({ error })` names the key only for a top-level scalar (`B`). `server/kernel/api.ts:104-115`. | Choose one. (a) A value-schema factory per key (`valueSchemaFor(key)`) whose every leaf, including the range bounds, ids, `providerId` and the strict object, takes an error naming the key. `RuleValueSchemas` and the mapped type are then stated in its terms. (b) The union's `error` names an unknown key, and value errors stay field-level (`errors.filters: [...]`). V1 and V2 then drop "naming the filter" for wrong values, as a stated change from today's save errors (`mediaQueryService.ts:137-160`). |
| R2-H4 | major | "TypeScript refuses a wrong-typed filter" (V3, design H6) | yes | yes | SD4 gives `filterFor(rule, value)` no value type, and round 1 suggested `value: unknown`. The client builds filters only there, so with an untyped value nothing on the client fails to compile. V3's "in client and server code alike" cannot pass, and design H6, "a control's value is typed by its descriptor's data type", is lost at the one place it lands. H4's kind of bug is exactly what would slip through: a control handing `'true'` to a boolean rule compiles and only throws at run time. The bar already has the typing it needs: `DescriptorOf<D>`. | `src/components/MediaFilterBar/index.tsx:123-126` (`DescriptorOf<D> = Extract<MediaRuleDescriptor, { dataType: D }>`), `:34` and `src/hooks/useMediaView.ts:11-14,63` (`onFilterChange`/`FilterChange` take `FilterValue`), `src/pages/media/index.page.tsx:56` | Give the signature: `filterFor<T extends DataType>(rule: DescriptorOf<T>, value: RuleValue<T>): Filter`, parsing at run time as stated. Type `onFilterChange`, `changeFilter` and `FilterChange` by the same `T`, so each control's value is checked against its descriptor's data type. Add to V3: a control passing a value of another data type fails to compile. |
| R2-H5 | minor | "every place a filter enters refuses one at run time" (V7) | yes | no | `readMediaUrl` runs during render, and SD4 has `filterFor` throw on a refused value. A Media URL value that `MEDIA_URL_VALUES` reads but `FilterSchema` refuses therefore crashes the Media page instead of being dropped as V7 promises. Example: `?tagIds=9007199254740993`. `parseIds` keeps it (`Number.isInteger` is true), and `z.number().int()` refuses unsafe integers. Today the same URL gives a browse 400. The throw is owner input, not a defect. | `src/hooks/useMediaView.ts:33-34` (`useMemo(() => readMediaUrl(…))`), `src/lib/multiValueFilter.ts` `parseIds`, `exp6.ts`: `ids.safeParse([9007199254740993]).success` → `false` | Each `MEDIA_URL_VALUES` reader ends with `RuleValueSchemas[T].safeParse`, so it drops exactly what the schema refuses. `filterFor`'s throw is then reached only by a defect. Add the case to V7. |
| R2-H6 | minor | "every place a filter enters refuses one at run time" | yes | no | SD1's member sketch, `z.object({ ruleKey: z.literal(K), value: … })`, drops today's `.strict()`. Zod 4 strips unknown keys by default, so a filter carrying an extra field is silently accepted and the field discarded, where today it is refused. Example: `{ ruleKey: 'tagIds', value: { ids: [1] }, providerId: 3 }`, the pre-0029 place for the instance, would now be accepted unqualified. | `contract/schemas.ts:68-73` (`FilterSchema … .strict()`), `server/database/migrations/0029_filter_instance_scope.sql:1-4` | Say each member is `.strict()`, and that the mapped type carries `z.core.$strict`, as round 1's `exp1.ts` attempt B does. |
| R2-H7 | minor | "nothing ties a value to its rule's type" | yes | no | Draft 2 has no Docs section, and Draft 1's does not carry what the H8 response promises. `GLOSSARY.md` would go on calling `MEDIA_RULES` "the single authority" and listing `dataType` among `MediaRule`'s fields. The new names (`filterOfType`, `filterFor`, `MEDIA_URL_VALUES`, `STORED_VALUES`, the generic `getRule`) and the Media URL entry's reader and writer would go undocumented. | `GLOSSARY.md:71` ("`MEDIA_RULES` is the single authority", "`key`, `label`, `contentTypes`, `dataType`"), `GLOSSARY.md:73` | Add a Docs section listing these: the table owns keys and data types, `MEDIA_RULES` owns rules, and each new name is entered beside **Media URL** and the rules entry. |
| R2-H8 | nit | none | yes | no | `STORED_VALUES` reads as the stored values themselves, beside the `mediaQueryFilterValues` table that holds them. It is a codec. `FilterOf<T>`, the return type of `filterOfType`, is unnamed. | `server/database/schema.ts` (`mediaQueryFilterValues`) | Consider a name that says codec (for example `STORED_VALUE_CODECS`), and name `FilterOf<T>` in SD4. |
| R2-H9 | nit | none | yes | no | Key files misses three files. `storyFilters.ts` builds filters outside `filterFor`, against SD4's "the client builds filters only here". `server/__tests__/contract/filterValueGuards.test.ts` goes with the guards. `server/modules/media/index.ts` re-exports `FilterValue`. All three fail to compile, so the builder will find them. | `src/components/MediaFilterBar/storyFilters.ts:24`, `server/modules/media/index.ts` | List them. |

Naming check, with no clashes in the code or `GLOSSARY.md` (`grep -rnwE` over `server src contract tests` finds only `ruleFor`, at `src/lib/mediaUrl.ts:98` and `src/lib/utils/filterSummary.ts`):
- `filterOfType`, `RULE_DATA_TYPES`, `RuleKey`, `DataType`, `RuleValueSchemas`, `MEDIA_URL_VALUES`: fit their definitions.
- `filterFor` and `src/lib/filterFor.ts`: the name fits; its signature is R2-H4.
- `ruleOf`: fails (R2-H1).
- `STORED_VALUES`: R2-H8.

Out of scope:
- `formatValue` in `src/lib/utils/filterSummary.ts:32-48` still branches with `typeof value === 'boolean'`. That is sound narrowing, not guessing, but SD4's "every reader … uses it" leaves it unclear whether a `typeof` test on a primitive is allowed.

Fractures noticed: none new.

## Round 2 · Proof

- **R2-H1** holds: reviewer's `scratchpad/ts/exp7.ts(12)`: `getRule` typed `Extract<MediaRule, { key: K }>` gives a static key its predicate type and a run-time key `never`; `exp4.ts(36)`: the `MediaRuleOf<K>` typing lets a run-time key through uncast.
- **R2-H2** holds: `exp4.ts(20)` indexing a codec by a filter's data type gives `never`; `exp4.ts(22)` a generic helper compiles unsoundly.
- **R2-H3** holds: `exp5.ts`: a member's error does not reach nested range or ids issues.
- **R2-H5** holds: `exp6.ts`: `ids.safeParse([9007199254740993])` → refused, while `parseIds` keeps it.

## Draft 3

### Responses to round 2
| Finding | Response |
|---|---|
| R2-H1 (blocker) | `ruleOf` dropped. SD4: `getRule` is the one lookup, generic over its key and typed `Extract<MediaRule, { key: K }>`; its one assertion replaces today's widening cast. Registry tests call `getRule`. |
| R2-H2 (major) | SD4 adds one named dispatch, `byDataType(filter, cases)`: a case per data type, each given the filter typed for it. Every write side of a codec and every reader that handles all types goes through it. Read-back parses the stored key with `RuleKeySchema` before indexing the table. |
| R2-H3 (major) | Chose the field-level error (option b). An unknown key's error names it; a wrong value is refused with the contract's validation error on `filters`. A change from today's save errors, which name the key: stated in SD9. Per-key value schemas would duplicate every leaf for an error message only a defect or a hand-written API call can reach. |
| R2-H4 (major) | SD4: `filterFor<T extends DataType>(rule: DescriptorOf<T>, value: RuleValue<T>)`; `onFilterChange`, `changeFilter` and `FilterChange` are typed by the same `T`. V3 covers a control passing another type's value. |
| R2-H5 (minor) | SD7: each Media URL reader ends with its type's `RuleValueSchemas` parse, so it drops exactly what the contract refuses; `filterFor`'s throw is reached only by a defect. Case added to V7. |
| R2-H6 (minor) | SD1: each member is `.strict()`, and the mapped type says so. |
| R2-H7 (minor) | Docs section added. |
| R2-H8 (nit) | Renamed `STORED_VALUE_CODECS` and `MEDIA_URL_CODECS`; `FilterOf<T>` named in SD4. |
| R2-H9 (nit) | Files added to Key files. |
| Out of scope (`typeof` on a primitive) | Allowed: a `typeof` test on a primitive is TypeScript's own narrowing, not a guess. SD4's rule covers values that need the table to narrow. |

### Decisions (replaces SD1, SD4, SD6, SD7, SD9 of Draft 2; the rest stand)
- **SD1** As Draft 2, plus: `RuleKeySchema` (`z.enum` over the table's keys) is the run-time key check;
  each member is `z.object({ ruleKey: z.literal(K), value: … }).strict()`, and the mapped type carries
  the strict object type.
- **SD4 Narrowing: five named functions, each with its one commented assertion; no other cast of a
  filter value remains.**
  - `getRule<K extends RuleKey>(key: K, contentType)` (registry): `Extract<MediaRule, { key: K }> |
    undefined`. The one lookup, for static and run-time keys.
  - `filterOfType(filter, dataType)` (contract): the filter as `FilterOf<T>` (the members of `Filter`
    whose key's data type is `T`), or undefined. For a reader that cares about one type.
  - `byDataType(filter, cases)` (contract): calls the case for the filter's data type with the filter
    typed as `FilterOf<T>`; `cases` is typed `{ [T in DataType]: (filter: FilterOf<T>) => R }`. For
    every place that handles all types: each codec's write side, the summary, chips.
  - `filterFor<T extends DataType>(rule: DescriptorOf<T>, value: RuleValue<T>)` (`src/lib/filterFor.ts`):
    the client's one way to make a filter, parsed through `FilterSchema`; a refusal is a defect and
    throws. `DescriptorOf` moves from the filter bar to `contract/media.ts`.
  - `testOf` (engine): hands a filter's value to its rule's predicate.
  `typeof` tests on primitive values are TypeScript's own narrowing and stay allowed.
- **SD6 Read-back.** A stored row's key is parsed with `RuleKeySchema`, its value decoded by
  `STORED_VALUE_CODECS` for that key's data type, and the filter parsed through `FilterSchema`. A key
  not in the table, or a value that fails, is a defect and errors (Q1, Q2).
- **SD7 Codecs, each typed `{ [T in DataType]: { read, write } }` so the compiler requires every data
  type; each write side is reached through `byDataType`.**
  - `MEDIA_URL_CODECS` (`src/lib/mediaUrl.ts`): each data type's value written to and read from its
    rule's Media URL parameters (its own parameter; a range's `…Min`/`…Max`; ids' `…ProviderId`). Each
    reader ends with its type's `RuleValueSchemas` parse, so text the contract would refuse is dropped.
    `readMediaUrl` and `mediaUrlFor` both use it; `URL_VALUE` and `asContractValue` go.
  - `STORED_VALUE_CODECS` (`server/modules/mediaQueries/mediaQueryService.ts`): each data type's value
    written to and read from a stored filter row's text, encodings unchanged, decoding exact: boolean
    `'true'`/`'false'`; number non-empty finite numeric text; range and ids JSON then their schema;
    text as stored. Anything else errors.
- **SD9 Errors.** An unknown rule key is refused with an error naming the key (the union's own error).
  A wrong value is refused with the contract's validation error on `filters`, not naming the rule: a
  change from today's save errors, which name it.

### Key files (adds to Draft 2's table)
| File | Role |
|---|---|
| `src/components/MediaFilterBar/storyFilters.ts` | modified: builds filters through `filterFor`. |
| `server/__tests__/contract/filterValueGuards.test.ts` | deleted with the guards; its cases move to `filterOfType` and `byDataType`. |
| `server/modules/media/index.ts` | modified: re-exports the new types, not `FilterValue`. |

### Deliverables (replaces V1, V3, V7)
- **V1** A browse request whose filter value is the wrong type for its rule is refused with a
  validation error on its filters, and one naming no rule is refused with an error naming the key; a
  request-status filter sent as "2" is refused, as 2 it matches. (O1, O2; H3, H4)
- **V3** Writing a filter whose value is the wrong type for its key fails to compile, in client and
  server code alike, including a control handing a value of another data type. (O1; H1–H3, H6)
- **V7** The Media URL reads and writes each value through its data type's codec; a value the contract
  would refuse (text a number cannot read, an id past the safe integer range) is dropped, as today.
  (O1; H7)

### Docs and conventions
- `GLOSSARY.md`: the table (`RULE_DATA_TYPES`) is the authority for rule keys and their data types;
  `MEDIA_RULES` is the authority for rules. The rules entry drops `dataType` from `MediaRule`'s fields
  and names `RuleValueSchemas`, the keyed `Filter`, `getRule`, `filterOfType`, `byDataType`,
  `filterFor`. The **Media URL** entry names `MEDIA_URL_CODECS` as its one reader and writer of values.
  Deprecated: `FilterValue`, `isInstanceScopedValue`, `isRangeValue`, a registry entry's `dataType`,
  `URL_VALUE`, `coerceValue`.
- `docs/architecture/media-page.md`, `docs/architecture/api-contract.md`: a filter's value type follows
  from its rule key through the contract's table; a wrong value is refused where it enters.

## Owner direction after round 2 (2026-12-13)

Round 3's review was stopped unread: the owner rejected Draft 3's narrowing helpers and assertions.
Zod declares the discriminated union and `z.infer` gives the type; the assertions came from a source
that split each key's fact across two maps (a key-to-type-name table, then a type-name-to-schema map).
The design is amended (design doc, "Amendment"): one list, `FILTER_RULES`, each entry joining key,
data type and value schema; data type names held in `DataTypes`, so no code matches a bare string.
Proven in `scratchpad/ts/exp11.ts`.

## Draft 4

### Responses to the owner's direction
| Point | Response |
|---|---|
| A run-time sequence of checks instead of a Zod schema | Dropped. Zod's union over `FILTER_RULES` is the schema; every type is `z.infer` or derived from it. SD4 replaced: no assertions. |
| The source must join key and value | SD1 replaced: `FILTER_RULES` entries hold key, data type and value schema together. |
| No bare data type strings | SD1: `DataTypes`; every comparison or table keyed by data type reads it. |

### Decisions (replaces SD1, SD3, SD4, SD6, SD7 of Drafts 2–3; SD2, SD5, SD8–SD11 stand)
- **SD1 The source (design H1′–H3′).** In `contract/schemas.ts`:
  - `DataTypes`: `{ string: 'string', number: 'number', boolean: 'boolean', range: 'range',
    'csv-strings': 'csv-strings', 'instance-ids': 'instance-ids' } as const`; `DataType` is its values.
  - One constant per data type joining its name from `DataTypes` and its value schema (number:
    finite number; boolean: true/false; range: `RangeValueSchema`; instance-ids:
    `InstanceScopedValueSchema`; string and csv-strings: text).
  - `filterRule(key, dataType)`: one union member, `z.object({ ruleKey: z.literal(key), value })
    .strict()`, carrying its data type's name.
  - `FILTER_RULES`: a fixed list (`as const`), one `filterRule` per rule key the registry declares,
    offered or not. The only place a rule key's data type is stated.
  - `FilterSchema = z.discriminatedUnion('ruleKey', FILTER_RULES)` with an error naming an unknown key;
    `Filter`, `RuleKey`, each key's value type and each key's data type name derive from it in the type
    system. `RuleKeySchema` is derived from it for a key read on its own.
  - Deleted: `FilterValueSchema`, `FilterValue`, `isInstanceScopedValue`, `isRangeValue`.
- **SD3 The registry.** An entry's `key` is a `RuleKey` and it declares no data type; its predicate's
  value type is its key's, derived from `FILTER_RULES`. The descriptor's `dataType` is read from
  `FILTER_RULES`. SD10's key check compares `RuleKey` with the registry's keys.
- **SD4 No assertions.** No `as` on a filter, a value, a key or a rule. Where code pairs a filter with
  something found by its key (its rule's predicate, a codec, a control), it does so in a function
  generic over the key, which TypeScript checks (proven: `scratchpad/ts/exp9.ts` `test` and `encode`).
  A `typeof` test on a primitive is allowed. If TypeScript cannot follow a pairing, the builder stops
  and brings the case back to the design with the failing compile output; no cast is added.
- **SD6 Read-back.** A stored row's key is parsed with `RuleKeySchema`; its text is decoded by its data
  type's stored codec; the filter is parsed through `FilterSchema`. A key not in `FILTER_RULES`, or a
  value that fails, is a defect and errors (design Q1, Q2).
- **SD7 Codecs.** `MEDIA_URL_CODECS` (`src/lib/mediaUrl.ts`) and `STORED_VALUE_CODECS`
  (`server/modules/mediaQueries/mediaQueryService.ts`), each an object keyed by `DataTypes` with a
  read and a write per data type, typed so the compiler requires every data type. The Media URL codec
  works over the rule's parameters (its own; a range's `…Min`/`…Max`; ids' `…ProviderId`) and ends each
  read with the type's value schema, dropping what the contract would refuse. Stored decoding is exact
  as Draft 3 states. `URL_VALUE`, `asContractValue` and `coerceValue` go.
- **SD12 The client.** A filter is made from a served descriptor and a control's value in one function
  generic over the descriptor's data type, which parses it through `FilterSchema`; a refusal is a
  defect and throws. `onFilterChange`, `changeFilter` and `FilterChange` are typed by the same data
  type, so a control handing another type's value fails to compile.

### Deliverables (adds)
- **V9** The type checks are proven in the tests: a test file states, with `@ts-expect-error`, that a
  request-status filter of `'2'`, a predicate written for another type, and a control handing another
  type's value each fail to compile, so the commit hook's type check fails if any starts compiling.
  (O1, O3)

### Owner decision during round 3 (2026-12-13)
- **SD13 Rule keys.** `RuleKeys` (`contract/schemas.ts`): `{ title: 'title', year: 'year', … } as const`,
  one entry per rule key. `FILTER_RULES` is written `filterRule(RuleKeys.year, RANGE)`; registry entries,
  tests, the Media URL, the summary and every other place that names a key read `RuleKeys`. No code
  compares or passes a bare key string. (Design H1″.)

## Round 3 · Hazard review

The scratch experiments are in `/tmp/claude-1000/s/502910482166/scratchpad/ts/` and are checked with `check.cjs`:
- `exp12.ts`: Draft 4's source, the tuple of `exp11.ts`, tried against each pairing site.
- `exp13.ts` and `exp15.ts`: a source in which each parsed filter carries its data type.
- `exp14.ts`: the client's current-value pairing, and `RuleKeySchema`.
- `exp16.ts`: a registry keyed by rule key.

Confirmed as Draft 4 states:
- A flat `as const satisfies readonly MediaRule[]` registry types each predicate from its literal key, and refuses a predicate written for the wrong type (`exp12.ts(43)`).
- `case DataTypes.boolean:` narrows a descriptor (`exp12.ts` line 125 compiles).
- `RuleKeySchema = z.literal(FILTER_RULES.map((r) => r.shape.ruleKey.value))` is derived with no assertion, and refuses an unknown key at run time (`exp14.ts`).

SD4's proof, `exp9.ts` `test` and `encode`, does not carry over. Both read records keyed by rule key (`predicates: { [K in RuleKey]: … }` and `RULE_DATA_TYPES[key]`). Draft 4 has no record keyed by rule key: `FILTER_RULES` is a tuple, and `MEDIA_RULES` is a flat array that repeats keys.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| R3-H1 | blocker | R1, registry side: "nothing ties a value to its rule's type" | yes | yes | **`testOf` cannot hand a filter's value to its rule's predicate without an assertion while `MEDIA_RULES` stays a flat array.** A rule found by `.find` over the array is the union of all rules, so its predicate takes `never`. A `getRule` typed `Extract<MediaRule, { key: K }>` cannot be returned from that `find` without a cast. SD4's "builder stops" then fires on the first file of the build. It also fires on the registry tests: 192 calls of the form `getRule('year', 'movie')!.predicate(item, value)` stop compiling, because the value parameter is `never`. Draft 4 says nothing about how they call a predicate. Today's widening cast `MEDIA_RULES as readonly MediaRule[]`, a cast on a rule, is also left unresolved. | Run-time key over the flat array: `exp12.ts(51)` "not assignable to parameter of type 'never'". Typed return with no cast: `exp12.ts(55)`. Keyed by rule key, `testC` compiles (`exp12.ts` line 75), and a wrong predicate still fails (`exp12.ts(79)`). `exp16.ts` compiles clean with these properties: `testOf` is generic over the key with no assertion; `select(fs: Filter[])` calls it; a static key in a test gets a typed predicate, and a wrong value for it fails; a missing key fails; `reads` literals survive for `_everyReportedFactHasARule`. Sites: `ruleRegistry.ts:928-933`, `mediaQueryEngine.ts:38-46`, `server/__tests__/modules/media/ruleRegistry.test.ts:208-` (192 `predicate(` calls), and its lines 810 and 827 (`as readonly MediaRule[]`). | **Reshape the registry, the cause the owner's principle points to.** Key `MEDIA_RULES` by rule key, holding each key's rules with one entry per content type: `{ title: [...], tagIds: [movieRule, seriesRule], … } as const satisfies { readonly [K in RuleKey]: readonly RuleOf<K>[] }`. Give `getRule<K extends RuleKey>(key: K, contentType)` the body `RULES[key].find((r) => r.contentTypes.some((c) => c === contentType))`, read through `const RULES: RulesByKey = MEDIA_RULES`. That line is a sound assignment, not an assertion. Code that walks every rule uses `Object.values(RULES).flat()`. The mapped type is SD10's key check, so SD10 needs no separate check. `_everyReportedFactHasARule` reads `(typeof MEDIA_RULES)[RuleKey][number]['reads']`. State SD3 in these terms, and update the GLOSSARY's **Rule** and **MediaRule** entries. |
| R3-H2 | blocker | R1: "each reader guesses the shape at run time" | yes | yes | **Every reader that pairs a filter with something found by its key, other than its predicate, depends on the filter's data type. The tuple gives no typed way to find that data type from a filter.** `FILTER_RULES.find(…)?.dataType` is an uncorrelated `DataType \| undefined`. It cannot be typed `DataTypeOf<K>`, even with `!`. Indexing a codec by it gives `never`. Comparing it with a data type name does not narrow the filter's value. A descriptor's `dataType` narrows the descriptor, but not the value of a filter found by its key. SD12's function generic over `T` cannot type the current value it reads by key. **Sites where this stops the build:** each codec's per-type write side (SD7); the stored write; `mediaUrlFor`; the summary; the chip labels; each control's current value; `isValueActive`; the instance qualifier in the engine, readiness and the executor; `useMediaView`'s `settingFilter`. **What the tuple does allow:** testing the value's own shape (`typeof`, `'providerId' in value`) compiles. SD4 allows only `typeof` on a primitive, though, and testing a value's shape is the fault the problem statement names. The builder will stop at roughly ten sites, or put back `isInstanceScopedValue` inline. | `exp12.ts(83)` `\| undefined`. `exp12.ts(85)` not assignable to `DataTypeOf<K>`, even with `!`. `exp12.ts(97,102)` codec write gives `never`. `exp12.ts(110)` the data type comparison does not narrow. `exp12.ts(120)` the descriptor's narrowing does not narrow the filter. `exp14.ts(24)` SD12's generic `settingFilter`. `exp14.ts(30)` a control under `case DataTypes.range`. Shape test compiles: `exp12.ts` line 107. Sites: `src/components/MediaFilterBar/index.tsx:194-216, 222-226, 305-424` (`value as RangeValue`, `as 'true' \| 'false'`, `as string \| number`, `current as RangeValue`); `src/lib/utils/filterSummary.ts:22-46`; `src/lib/mediaUrl.ts:166, 186-204`; `src/hooks/useMediaView.ts:52-56`; `mediaQueryEngine.ts:42`; `filterReadiness.ts:195`; `automationExecutor.ts:645`. | **Reshape the source so a parsed filter carries its data type. This is a design amendment for the owner.** Each `FILTER_RULES` member also declares `dataType: z.literal(type.name).default(type.name)`, from the same entry. `Filter` is then discriminated by `dataType` as well as `ruleKey`. **Proven in `exp13.ts`, which compiles clean:** a reader narrows by `f.dataType === DataTypes['instance-ids']`; a codec keyed by `DataTypes` is reached through a function generic over `T`, with no assertion; `'2'` for request status is still refused; the wire needs no `dataType`; a mismatched `dataType` is refused at compile time and at run time. `exp15.ts` (Q1) shows a control narrowing the current filter by its own `dataType` inside its descriptor's case. A function generic over `T` still cannot do this (`exp15.ts(28)`). So SD12 hands a control the current filter, not a value typed by `T`, and each case narrows that filter. **The alternative:** keep the tuple, make every write side one total function over `Filter['value']` (today's `serializeValue`, `exp13.ts` Y), and allow `in`/`typeof` narrowing on the value. That is a target question for the owner: does a compiler-checked shape test on a precisely typed union count as "guessing the shape"? Either way, SD4 and SD7 must name the mechanism. "Generic over the key" does not reach these sites. |
| R3-H3 | minor | R1, the owner's direction: no bare data type strings | yes | no | **The rule against bare data type strings does not reach the sites that hold them.** SD1 defines `DataTypes`. "Every comparison or table keyed by data type reads it" is said only in the response table, no deliverable checks it, and no file is listed for it. The sites below would keep their bare strings. `RuleOptionSchemas` is partial, so indexing it by a `DataType` read from `FILTER_RULES` needs either a cast or a narrowing the draft does not name. That is the cast `optionsOf` has today. | `contract/media.ts:174-179` (`RuleOptionSchemas`) and `:213-240` (`z.literal('boolean')` and the other literals); `ruleRegistry.ts` `optionsOf` (`rule.dataType as keyof typeof RuleOptionSchemas`); `MediaFilterBar/index.tsx:139, 195-210, 305-421, 754-782`; `filterSummary.ts:22-46`; `mediaUrl.ts:83`; `mediaQueryService.ts:51-53, 146-159`. `case DataTypes.x` narrows (`exp12.ts` line 125). | Move the rule into SD1 and list these sites. Make `RuleOptionSchemas` an object keyed by `DataTypes` and total over them: no option schema for boolean or range, so `optionsOf` indexes it with no cast. Add one line to V9 or V5: the descriptor's data type literals are `DataTypes` members. |
| R3-H4 | minor | belief 8: "Each idea has one name" | yes | no | **`FILTER_RULES` and `filterRule` name their entries "rules".** GLOSSARY.md:122 gives that word to `MediaRule`/`MEDIA_RULES`: "A rule is the engine's definition; a filter is a rule's key paired with a value". An entry of `FILTER_RULES` has no predicate, label or reads. It is a filter's shape for one key. Two lists keyed by the same rule keys, both called rules, will read as two homes for one idea. | GLOSSARY.md:71 ("`MEDIA_RULES` is the single authority"), GLOSSARY.md:122; SD1 | Name it for what an entry is, for example `FILTER_SHAPES` with `filterShape(key, dataType)`. State in the GLOSSARY that it owns each key's data type and value shape, and that `MEDIA_RULES` owns rules. |
| R3-H5 | nit | none | yes | no | SD3 reads the descriptor's `dataType` from `FILTER_RULES` with a `find`, which gives `\| undefined`. `toDescriptor`'s `safeParse` would then drop the rule silently. This can be reached only if a registry key were missing from the source, and R3-H1's mapped type or SD10 stops that at compile time. If R3-H2's amendment is taken, the data type can be read from the keyed source with no `undefined`. | `exp12.ts(83)`; `ruleRegistry.ts` `toDescriptor` (`safeParse` returning `undefined` on failure) | Say where the descriptor reads its data type, so it is not a `find` that can silently miss. |

Naming check: no clashes in `server src contract tests GLOSSARY.md docs/architecture` (`grep -rnwE` finds none of the new names).
- `DataTypes`, `RuleKeySchema`, `MEDIA_URL_CODECS` and `STORED_VALUE_CODECS` fit what they define. `RuleKeySchema` derives without an assertion (`exp14.ts`).
- `FILTER_RULES` and `filterRule`: R3-H4.

Out of scope:
- Casts on things other than a filter, its value, key or rule: `row.contentType as ContentType` (`mediaQueryService.ts:205` and others) and `rule.contentTypes[0] as ContentType` (`MediaFilterBar/index.tsx`, `useMediaView.ts:53`).
- The non-null assertions `getRule(…)!` in the registry tests. These are not `as`, but they are assertions on a rule. R3-H1's keyed `getRule` keeps them unless the tests read `RULES.key` directly.

Fractures noticed: none new.

## Round 3 · Proof

- **R3-H1** holds: reviewer's `scratchpad/ts/exp12.ts(51,55)`: a flat `MEDIA_RULES` gives the predicate `never`; `exp16.ts` compiles clean with the registry keyed by rule key.
- **R3-H2** holds: `exp12.ts`, `exp14.ts`: no typed way to a filter's data type from the tuple; `exp13.ts`, `exp15.ts` compile clean with `dataType` defaulted on each member.
- R3-H2's choice is settled by the owner's stated rules (no guessing a value's shape; derive from one source): the filter carries its data type. Design H3″.

## Draft 5

### Responses to round 3
| Finding | Response |
|---|---|
| R3-H1 (blocker) | SD3 replaced: the registry is keyed by rule key; `getRule` reads it with no assertion; the mapped type is the key check (SD10 folds into it). |
| R3-H2 (blocker) | SD1 and SD12 changed: each filter carries `dataType`, defaulted from its entry; readers switch on it; a control is handed the current filter, narrowed by its own `dataType` in its descriptor's case. |
| R3-H3 (minor) | SD1: `RuleOptionSchemas` keyed by `DataTypes`, total, no option schema for boolean or range; descriptor literals are `DataTypes` members; every site comparing a data type reads `DataTypes`. |
| R3-H4 (minor) | Renamed `FILTER_SHAPES` / `filterShape`; glossary states it owns each key's data type and value shape, and `MEDIA_RULES` owns rules. |
| R3-H5 (nit) | SD2: the descriptor's `dataType` is read from the key's entry in an object derived from `FILTER_SHAPES` keyed by `RuleKey`, total by type. |

### Decisions (replaces SD1, SD2, SD3, SD10, SD12; SD13 renamed; the rest stand)
- **SD1 The source.** In `contract/schemas.ts`: `DataTypes` and `RuleKeys` (objects naming each data
  type and each rule key); one constant per data type joining its name and value schema;
  `filterShape(key, dataType)`: `z.object({ ruleKey: z.literal(key), dataType:
  z.literal(name).default(name), value }).strict()`; `FILTER_SHAPES`, a fixed list with one
  `filterShape(RuleKeys.x, X)` per rule key; `FilterSchema = z.discriminatedUnion('ruleKey',
  FILTER_SHAPES)`. `Filter`, `RuleKey`, each key's value type and data type derive from it. Code that
  handles a filter by kind switches on `filter.dataType`. `RuleOptionSchemas` (`contract/media.ts`) is
  keyed by `DataTypes`. No code compares or passes a bare data type or key string.
- **SD2 The descriptor.** Its `key` is `RuleKey` and its `dataType` literals are `DataTypes` members. The
  server reads a key's data type from `FILTER_DATA_TYPES`, an object derived from `FILTER_SHAPES` and
  typed `{ [K in RuleKey]: … }`, so no lookup can miss.
- **SD3 The registry.** `MEDIA_RULES` is an object keyed by `RuleKeys`, each key holding its rules (one
  per content type), typed `{ readonly [K in RuleKey]: readonly RuleOf<K>[] }`, so every key has rules
  and each predicate takes its key's value type. `getRule(key, contentType)` is generic over the key and
  reads it with no assertion; code walking every rule reads its values. A registry entry declares no
  data type.
- **SD10** Folded into SD3's type.
- **SD12 The client.** A control is handed the current filter, narrowed by its own `dataType` within its
  descriptor's case; it makes a new filter through `FilterSchema`, so a control producing another
  type's value fails to compile; a refusal at run time is a defect and throws.
