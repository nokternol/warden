# Spec log: rules typed by the content types they serve (#292, root R2)

## Draft 1

### Target

- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working."
- Belief 9: "Each content type is managed by one kind of service."
- Code rules CR1 (one source per fact), CR2 (derived types), CR3 (one entry holds the whole fact), CR7 (no type assertions), CR8 (lookups complete by construction) and CR12 (fix the starting shape).

### Problem statement

A rule says which content types it serves, but the type checker can't see that. So the rule's test, option reader and number reader are typed for any title:
- `server/modules/media/ruleRegistry.ts` holds 25 `as NormalizedMovie`/`as NormalizedSeries` casts. A rule listed for the wrong content type, or a record whose shape changes, compiles and fails at run time.
- The same loss shows where a copy's title is typed for any content type even though its record is typed by content type (`LibraryCopy<C>.item: MediaItem`). Casts follow in `libraryCache.ts` `contentOf` and in `media.procedures.ts`.

It is fixed when:
- a rule's content types are stated once, and its readers receive the title type of exactly those content types;
- the registry, query engine, filter readiness, library cache and media procedures hold no casts on titles or records;
- a movies-only rule that reads a series-only field fails to compile.

### Design

`docs/in_progress/mvp/290-295-design.md`, item D2 and acceptance criteria 5–6.

### Decisions

- **T1 A content type's title type.**
  - `interface MediaItemOf { movie: NormalizedMovie; series: NormalizedSeries }` in `server/modules/media/mediaItem.ts`, beside `MediaItem`.
  - `MediaItem` becomes `MediaItemOf[ContentType]`, so the union is derived from the map (CR2).
  - **Definition:** "The title type a copy of each content type is read as." It is a type only, owning no data. It mirrors `CopyRecord` in `libraryCache.ts`, which maps the provider's own record.
  - `LibraryCopy<C>.item` becomes `MediaItemOf[C]`.
- **T2 The registry holds rules by key, then by content type.**
  - `MEDIA_RULES` is typed as `{ [K in RuleKey]: { [C in ContentType]?: RuleOf<K, C> } }`.
  - A rule's content types are the slots that hold it. The `contentTypes` field is deleted from the rule's definition (CR1).
  - `RuleOf<K, C>` types `predicate`, `numberOf` and the option reader's pick by `MediaItemOf[C]`.
  - A rule that serves both content types is one definition, typed `RuleOf<K, ContentType>`, placed in both slots. Its readers take `MediaItem`, which accepts either title, so no cast is needed.
  - **Why slots and not a list:** a list can't narrow the reader's parameter without a type guard, which is an assertion (CR7). A slot keyed by the content type narrows by construction (CR3, CR8, CR12).
- **T3 Lookup.** `getRule(key, contentType)` reads the slot. With a generic `C` it returns `RuleOf<K, C> | undefined`.
- **T4 A rule's content types, for describing it.** `media.rules.procedures.ts` and `describeRule` need one descriptor per rule with the content types it serves.
  - One function in `ruleRegistry.ts` lists each rule definition once, with the content types whose slots hold it.
  - Definitions are compared by identity, so a shared definition is listed once with both types.
  - `describeRule`, `suppliersOf` and `readOptions` read the content types from that listing, not from a field.
  - The descriptor's `contentTypes` field, which the client reads, is unchanged.
- **T5 Typed all the way to the call.**
  - `MediaQueryEngine.select` and `testOf` are generic over the content type, taking `LibraryCopy<C>[]`. `SelectedTitle` carries `C`.
  - `libraryCache.contentOf` returns `library.copies[contentType]` without a cast.
  - `media.procedures.ts` reads `copy.record` as `CopyRecord[C]` without casts.
  - Where the compiler cannot follow a generic `C` through a correlated union, the builder stops and shows the error (CR7). The shape is then fixed, not cast.
- **T6 The compile-time proof.** A type test states that a movies-only slot rejects a predicate that reads a series-only field, with `expectTypeOf(...).not.toExtend` (CR15).

### Key files

| File | Role |
|---|---|
| `server/modules/media/mediaItem.ts` | modified. `MediaItemOf` (T1). |
| `server/modules/media/ruleRegistry.ts` | modified. Slots, `RuleOf<K, C>`, `getRule`, the rule listing, `distinctValues` typed by `C`, and the 25 casts removed. |
| `server/modules/media/libraryCache.ts` | modified. `LibraryCopy<C>.item` and `contentOf`. |
| `server/modules/media/mediaQueryEngine.ts` | modified. Generic over `C`. |
| `server/modules/media/media.procedures.ts` | modified. No record casts. |
| `server/modules/media/media.rules.procedures.ts` | modified. Reads the rule listing. |
| `server/modules/media/filterReadiness.ts` | modified only where `getRule`'s type change requires it. |
| `server/__tests__/modules/media/ruleRegistry.types.test.ts` | **new**. T6, following existing `*.types.test.ts` files if any (`git ls-files '*types.test.ts'`). |

### Deliverables

- **TR1** (D2 → U3) Each rule's test, option reader and number reader receive the title type of exactly the content types it serves. A movies-only rule reading a series-only field fails to compile.
- **TR2** (D2 → U3) No casts on titles or records remain in the rule registry, query engine, library cache, filter readiness or media procedures.
- **TR3** (D2) Every rule is still described once to the client, with the same content types as before.

### Expected end state

- `MediaRule.contentTypes` is gone. The registry's slots are the one statement of a rule's content types.
- `grep -nE " as (NormalizedMovie|NormalizedSeries|RadarrMovie|SonarrSeries|LibraryCopy|CopyRecord)" server/modules/media` finds nothing.
- Tests that build rules with `contentTypes` (`ruleRegistry.test.ts`, `ruleScope.test.ts` and others) change to the slot shape.
- The `/api/rules` output is the same as before. An existing endpoint test proves this; if none does, the builder adds one before the reshape.

### Tests to keep

None yet.

### Docs and conventions

- `docs/architecture/media-query-engine.md` and any doc that links `ruleRegistry.ts`: describe slots as where a rule's content types are stated.
- `GLOSSARY.md`: no new term. "Rule" keeps its meaning.

### Out of scope

- Casts elsewhere in the server. The no-casts lint rule decides those.
- The client's copy of the rule list in `MediaFilterBar.stories.tsx`, which the test-data work replaces.

### Open questions

None.

## Round 1 · Over-engineering review

Target check: no blocker against `purpose.md` beliefs 8 and 9 or CR1-CR12. No target question. The slot shape is the right core (a list cannot narrow a reader without a guard); the findings are about what T4 and T5 leave unresolved around it, and one cheap cut.

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| OE1 | major | R2 | T4 builds a listing that erases `C` (each definition with its content types), and `describeRule`, `heldRangeOf` and `optionsOf` then call `numberOf` / `readOptions` over `library.copies[c]` for a runtime list of `c`. A movies-only `numberOf` takes `NormalizedMovie`, but the loop over a `ContentType[]` yields a union of copies, so that call needs a cast (or a guard, CR7) in exactly the code TR2 says is cast-free. T5 names the engine and procedures as the stop-and-show points, but not this one, and the listing is the one place the spec adds new generic-erasing machinery. `OptionReader(library, contentTypes)` and `heldRangeOf(numberOf, contentTypes, library)` keep the same untyped shape. | Descriptors with `heldRange` and options, no casts, same `/api/rules` output. | Bind `C` where the slot is written, not where it is read. A slot's readers are built by a generic helper for its `C` (`distinctValues<C>(pick)` reads `library.copies[C]` itself), so the slot exposes `readOptions(library)` and `heldRange(library)` with no `contentTypes` argument and no per-`c` loop. The listing then only needs `{definition, contentTypes}` for naming, and `describeRule` calls closed readers. This also deletes the `contentTypes` parameter from `OptionReader` and `instanceListOptions`' filter-by-type input (it takes its `C` from the slot). Add this to T2/T4 before build, or the builder meets the error at the last step. |
| OE2 | nit | R2 | "If no `/api/rules` test exists, the builder adds one before the reshape" (Expected end state). `server/__tests__/integration/rules.integration.test.ts` and `rules.options.integration.test.ts` already exist. | TR3 proof. | Name those two tests as the proof and drop the conditional. |

Fractures noticed: `server/modules/media/libraryCache.ts:262,267` (`p.type as MetadataProviderType`) and `:291` (`library.copies[row.contentType] as LibraryCopy[]`, the push into a correlated union, which OE1's same principle (build per `C`) would also remove; the spec's grep catches `:212` and `:291` but not `:262,267`). `server/modules/media/media.procedures.ts:43` casts `copy.record as {...}` to a structural type the end-state grep pattern does not match, so TR2's grep is weaker than TR2's wording.

## Round 1 · Hazard review

Reviewed `## Draft 1` against `purpose.md` (beliefs 8, 9), the code rules and the design (D2, AC 5–6). Roots used below: **P1** readers typed for any title; **P2** a copy's title typed for any content type; **F1** content types stated once, readers get exactly those title types; **F2** no casts on titles or records; **F3** a movies-only rule reading a series-only field fails to compile. All are under design root R2.

The type probe for the claims below is `/tmp/claude-1000/s/716066475408/scratchpad/tr/probe.ts`, with its compiler config beside it. A repo hook blocks running the compiler, so the type claims are reasoned from the code and the compiler's rules, not compiled. The plan should run that probe or an equivalent before RED.

Checked and safe, so not findings:
- `testOf` with `Filter` as a union over keys: `getRule(ruleKey, c)` infers `K = RuleKey`, and the predicate takes the union of values. This is the same as today (`mediaQueryEngine.ts:37-50`, no casts).
- Shared definitions under `strictFunctionTypes`: `predicate`, `numberOf` and `readOptions` are declared as properties (`ruleRegistry.ts:31,60,63`), so their parameters are checked contravariantly. A `(item: MediaItem) => …` is assignable to a `(item: NormalizedMovie) => …` slot. A slot typed `{[C in ContentType]?: RuleOf<K,C>}` indexed by generic `K` and then `C` gives `RuleOf<K,C> | undefined`, the same mapped-type substitution `RULES_BY_KEY[key]` already relies on (`ruleRegistry.ts:947-948`).
- `contentOf` reads `library.copies[contentType]`, which is `{[C in ContentType]: LibraryCopy<C>[]}[C]` = `LibraryCopy<C>[]`. The cast at `libraryCache.ts:212` is already redundant.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | F1, F2 | yes | yes | T4 cannot be built without a cast, and it is a reverse lookup that CR12 forbids. The identity listing turns slots back into one entry per definition with `contentTypes: ContentType[]`. Each entry's rule is only known as one of the slot types `RuleOf<K,'movie'>` or `RuleOf<K,'series'>`, and `===` between two object values narrows neither to `RuleOf<K, ContentType>`. So `rule.readOptions(library, contentTypes)` and `heldRangeOf(rule.numberOf, contentTypes, library)` need a parameter type that is the intersection of the slot types (`readonly 'movie'[] & readonly 'series'[]`), and `ContentType[]` does not fit it. Walking the slots with `Object.entries` also yields `string` keys, which needs `as ContentType`. CR12: "Never bridge the gap with a cast, a reverse lookup or pass-through props". CR3: "Never split a fact across two lookups that code must join again", because such a fact "can only be joined again with an assertion". A shared rule's content types are split across two slots and joined again by identity. If this is ignored, the builder stops at T4, or adds a cast that the end-state grep does not catch (H7), and F2 fails silently. | `ruleRegistry.ts:117-130` (`describeRule` calls `readOptions` and `numberOf` with the rule's content types); `ruleRegistry.ts:158-163`; `ruleRegistry.ts:135-149`; probe `describe()` | Make each definition's content types one entry of the registry, so describing never joins slots. For two content types: `{ [K in RuleKey]: { both: RuleOf<K, ContentType> } \| { movie?: RuleOf<K,'movie'>; series?: RuleOf<K,'series'> } }` (CR4: one case per shape). `getRule` narrows with `'both' in entry` and then reads `entry.both` or `entry[c]`. Both are assignable to `RuleOf<K,C>` because `MediaItemOf[C]` extends `MediaItem`. Describing walks the entries: one descriptor for `both` with `[movie, series]`, one per filled slot otherwise, each through a describer generic over `C`. Alternatively, keep plain slots, describe each slot generically, and merge only the runtime results; the merge rule for options (dedupe, order) and held range (min/max) then has to be stated. Either way, state that `Object.entries` is not used to walk content types. |
| H2 | major | F1 | yes | yes | Annotating a shared definition as `RuleOf<K, ContentType>` (T2) widens its `reads` to `'catalog' \| ReportedFactKey`. `_ReadFact` then holds every reported fact, `_ReportedFactWithNoRule` is `never`, and the "every reported fact has a rule" check passes whatever the rules read. It fails silently. The same happens if `MEDIA_RULES` is annotated rather than checked with `satisfies`. The check's own index, `[RuleKey][number]`, also has to change for slots. | `ruleRegistry.ts:961-963`; `ruleRegistry.ts:49` (`reads: 'catalog' \| ReportedFactKey`); `docs/architecture/enrichment-field-completeness.md:52-55`: "a widened array would read every fact and the check would pass vacuously" | Require shared definitions to be checked with `satisfies RuleOf<K, ContentType>` (or built by a helper with a `const` type parameter), never annotated. Keep `MEDIA_RULES … satisfies RulesByKey`. Restate the compile check over the new shape (`NonNullable<…[ContentType]>['reads']`, or over the H1 entries). Add a type test that a registry with a reported fact no rule reads does not compile. |
| H3 | major | F3 | yes | yes | T6 names a new `ruleRegistry.types.test.ts` "following existing `*.types.test.ts` files if any". There are none: type tests are `*.test-d.ts`, which vitest checks with the compiler. A `*.test.ts` file is run, not type-checked, and `expectTypeOf` does nothing at run time, so the T6 test passes whatever the types are and RED is never seen. The existing type test also breaks: it uses one-argument `RuleOf<…>` and the old `RulesByKey`. | `git ls-files '*test-d.ts'` → `server/__tests__/contract/filterSchema.test-d.ts`, `server/__tests__/modules/media/ruleRegistry.test-d.ts`; `vitest.config.ts:48-54` (`include … *.test.ts`, `typecheck.include … *.test-d.ts`); `ruleRegistry.test-d.ts:6,11` | Put T6 in the existing `server/__tests__/modules/media/ruleRegistry.test-d.ts`, list that file under Key files, and say how its current tests change: `RuleOf<K, C>` arity, and the "missing key" test against the new `RulesByKey`. |
| H4 | major | F3 | yes | yes | T6's obvious form, `expectTypeOf<(item: NormalizedSeries, …) => boolean>().not.toExtend<RuleOf<'studio','movie'>['predicate']>()`, fails: the title types are mutually assignable. Outside `title` and `_sourceIds` every field is optional, the shared fields have the same types, and there is no content-type tag, so `NormalizedMovie` is assignable to `NormalizedSeries` and back. F3 holds only for readers written inline, where `item.network` on `NormalizedMovie` is a missing property. The builder writes the test, it fails for this reason, and they stop or guess. Marking the invalid code with `@ts-expect-error` is what CR15 forbids. | `series.ts:6-53`, `movie.ts:6-62` (field lists); CR15 | State T6's claim as a matcher the types can meet, for example `expectTypeOf<Parameters<RuleOf<'studio','movie'>['predicate']>[0]>().not.toHaveProperty('network')` with a positive twin for `'series'`, and the same for `numberOf` and the option reader's pick. See H13 for the gap that remains. |
| H5 | major | P2, F2 | yes | yes | T5 treats a stop in `media.procedures.ts` as a possibility; it is certain, in two places. (a) `contentType === 'movie' ? copy.record.hasFile : copy.record.monitored` does not narrow `copy.record: CopyRecord[C]`, because checking `contentType` never narrows another generic value. (b) Without the inline cast, `sortTitle` cannot be destructured, because `SonarrSeries` declares no `sortTitle` (Sonarr returns it). That fix sits in `sonarrProvider.ts`, which is not a Key file and which D5 turns into a Zod schema. | `media.procedures.ts:39-55`; `sonarrProvider.ts:20-35` (no `sortTitle`); `radarrProvider.ts:68` (`sortTitle?: string`) | Name both fixes in T5. (a) Use a lookup typed `{ [C in ContentType]: (r: CopyRecord[C]) => boolean }` and call `SORT_FLAG[contentType](copy.record)` (CR8, CR12). (b) Add `sortTitle?: string` to `SonarrSeries` (or to its D5 schema), and add that file to Key files, noting the overlap with D5. |
| H6 | major | F1 | yes | no | Naming: T4's listing function, a new public function of `ruleRegistry.ts` that the procedures and tests call, has no name. Its definition would be: "Each rule definition once, with the content types it serves; owns no data, derived from `MEDIA_RULES`." Interactions: `media.rules.procedures.ts:8`, `describeRule`, `ruleRegistry.test.ts:15`, `ruleScope.test.ts:7`, `mediaUrlParameters.test.ts:7`, which today all use `Object.values(MEDIA_RULES).flat()`. | spec T4; `grep -rn "Object.values(MEDIA_RULES)"` → the 4 sites above | Name it, or remove it with H1. If the H1 entry shape is adopted, the rule list is the registry's own entries and needs no reverse listing. |
| H7 | minor | F2 | yes | no | The end-state grep cannot prove TR2. It misses `copy.record as { title: string; … }` (`as {`), and every cast a T4 workaround would add (`as RuleOf`, `as ContentType`, `as OptionReader`, `as MediaItem`). | `media.procedures.ts:43`; spec "Expected end state" | Grep `' as '` in the listed files, excluding `as const`, and list the known non-title casts that remain for U5 (`libraryCache.ts:262,267`). |
| H8 | minor | P2, F2 | yes | no | T5 does not cover the load loop's cast, `(library.copies[row.contentType] as LibraryCopy[]).push(copy)`, which the end-state grep matches. Once `item` is `MediaItemOf[C]`, the push needs the record's normalising and pushing split by content type. | `libraryCache.ts:272-291` | Add to T5: the load builds and pushes each copy inside its own content-type branch (or through a lookup keyed by content type), with no cast. |
| H9 | minor | F1 | yes | no | The spec does not say what `MediaRule` keeps. If it keeps `numberOf?: (item: MediaItem)…` and `readOptions?: OptionReader` (over `ContentType[]`), then `RuleOf<K,'movie'> = MediaRule & {…}` intersects the readers, and a movies-only reader fails to fit. | `ruleRegistry.ts:29-32,43-66` | State that `MediaRule` becomes the part of a rule that does not depend on content type (key, label, reads, presentation), and that `predicate`, `numberOf` and `readOptions` live only in `RuleOf<K, C>`. Say whether `OptionReader` becomes `OptionReader<C>`. |
| H10 | minor | F1 | yes | no | T4 has `suppliersOf` read content types from the listing. Every production caller already passes a content type; only tests omit it. | `grep -rn "suppliersOf(" server` → `ruleRegistry.ts:942`, `libraryCache.ts:131`, `filterReadiness.ts:165` (all pass one); `ruleScope.test.ts:22`, `ruleRegistry.test.ts:82,107,108,465,576,577` omit it | Make `contentType` required and change those tests. This removes a reverse-lookup reader. |
| H11 | minor | F1 (TR3) | yes | no | "Tests to keep: None yet" overlooks the existing proof of TR3. `mediaUrlParameters.test.ts` pins every offered rule's `key` and `contentTypes` and checks the count, so a shared definition listed twice, or with changed types, fails it. | `mediaUrlParameters.test.ts:9-26`; `rules.integration.test.ts:155-190` | List `mediaUrlParameters.test.ts` and `rules.integration.test.ts` under Tests to keep, as the guard on TR3 before the reshape. |
| H12 | minor | F1 | yes | no | "GLOSSARY.md: no new term" is wrong on two counts. GLOSSARY's MediaRule entry lists `contentTypes` as a field, and its MediaItem entry defines the union by hand. The docs step also introduces "slot" undefined. `enrichment-field-completeness.md` describes `contentTypes` and the registry's typing and is not listed. | `GLOSSARY.md:55,71`; `docs/architecture/enrichment-field-completeness.md:50-57` | Update both GLOSSARY entries (add `MediaItemOf` to MediaItem) and that doc. Either define the registry's per-content-type entry in the MediaRule entry or avoid the word "slot". |
| H13 | minor (design) | P1, F1 | yes | no | Because the title types are mutually assignable (H4), a reader typed explicitly for series (for example `const networkOf = (s: NormalizedSeries) => s.network`) compiles in a movies slot. "A rule listed for the wrong content type … compiles" stays open for any reader not written inline. D2 assumes the title types are distinct. | `series.ts`, `movie.ts`: no tag field; `normalizeMedia.ts` builds both | Design note: closing this needs a content-type tag on the normalised title (CR5: "The tag travels with the value"). Otherwise, state in the spec that F3 covers inline readers only. |
| H14 | nit | P2 | yes | no | Naming `MediaItemOf`: "the title type each content type's copies are read as; a type map that owns no data." Interactions: `MediaItem` (derived from it), `LibraryCopy<C>.item`, `RuleOf<K,C>`, the readers. The name fits, and grep finds no other `MediaItemOf`. Its twin `CopyRecord` lives in `libraryCache.ts` without the `Of` suffix. `SelectedTitle<C>` and `LibraryCopy<C>` need a default of `ContentType`, so `automationExecutor.ts:22,569-605` and `actuatorIdResolver.ts:15` compile unchanged. | `libraryCache.ts:36-39`; `grep -rn MediaItemOf` → none | Optional: note the parallel with `CopyRecord`, and the defaults. |

### Out of scope

- With `C` instantiated as the whole `ContentType` union (every caller passing `query.contentType: ContentType`), `select` accepts copies and conditions of different content types, and `getRule` returns a predicate claiming to take any title. This is the same as today. `mediaQueries.procedures.ts:29-30`, `automationExecutor.ts:553-562`.
- `libraryCache.ts:262,267` `p.type as MetadataProviderType`: U5 decides these.

### Fractures noticed

- `docs/architecture/enrichment-field-completeness.md:50-57` says `MEDIA_RULES` is `as const satisfies readonly MediaRule[]` and that `getRule` widens to `readonly MediaRule[]`. The code is `satisfies RulesByKey` (`ruleRegistry.ts:920`) and `RULES_BY_KEY: RulesByKey` (`ruleRegistry.ts:948`).
- `docs/architecture/fracture-ledger.md:68` cites `filterRegistry.ts`, which no longer exists.
- `src/components/MediaFilterBar/__tests__/MediaFilterBar.test.tsx:17` and `MediaFilterBar.stories.tsx:111` each hold a hand copy of `MEDIA_RULES`.

### Target questions

None.

In scope: 1 blocker, 5 major, 7 minor, 1 nit.

## Round 1 · Proof

- **H1 / OE1** hold by the compiler's rules. An identity listing yields a rule known only as `RuleOf<K,'movie'> | RuleOf<K,'series'>`. Calling its reader with copies of a runtime `ContentType[]` needs the intersection of the reader parameters, which a union of copies does not meet. The compiler is blocked by a repo hook here, so this is proven at RED by the type test (`*.test-d.ts`), not before.
- **H4** holds. `movie.ts` and `series.ts` each require only `_sourceIds` and `title` (`grep -nE '^\s+[a-zA-Z_]+: '` → lines 7 and 18/20). Every other field is optional and there is no tag, so the two title types are mutually assignable.
- **H5 (b)** holds. `grep -n sortTitle sonarrProvider.ts` → no hits.
- **H3** holds. `git ls-files '*test-d.ts'` → `filterSchema.test-d.ts` and `ruleRegistry.test-d.ts`. Vitest type-checks only `*.test-d.ts`.
- **H13** rests on CR5 ("A value carries its own tag, filled in from the one source"), an owner rule, so the drafter adopts the tag without a question.

## Draft 2

### Responses to round 1

| Finding | Response |
|---|---|
| H1 | Handled. T2 uses the entry shape the review proposes, so a rule's content types are one entry and describing never joins slots (CR3, CR4, CR12). |
| OE1 | Handled with H1. Readers take the copies they read, typed by `C`, and the describer passes the entry's own copies. |
| H2 | Handled. Shared definitions and `MEDIA_RULES` use `satisfies`, never an annotation. The reported-fact check is restated over entries, and a type test proves it still fails for an unread fact. |
| H3 | Handled. T6 goes in the existing `ruleRegistry.test-d.ts`, whose current tests are updated. |
| H4, H13 | Handled. T1 adds a content-type tag to the title (CR5), so the title types are distinct and T6's `not.toExtend` holds for any reader, not only inline ones. |
| H5 | Handled. T5 names both fixes, and `sonarrProvider.ts` is a Key file. |
| H6 | Handled. No listing exists: the registry's entries are the list. |
| H7 | Handled. The end state greps `' as '` and lists the casts that remain. |
| H8 | Handled. T5 covers the load loop. |
| H9 | Handled. T2 states what `MediaRule` keeps. |
| H10 | Handled. `suppliersOf` takes a required content type. |
| H11, OE2 | Handled. Tests to keep names them, and the conditional is dropped. |
| H12 | Handled. Docs list both glossary entries and `enrichment-field-completeness.md`. "Slot" is not used. |
| H14 | Handled. `LibraryCopy` and `SelectedTitle` default `C` to `ContentType`. |

### Decisions

- **T1 A title carries its content type.**
  - `NormalizedMovie` gains `contentType: 'movie'` and `NormalizedSeries` gains `contentType: 'series'`. `normalizeRadarrMovie` and `normalizeSonarrSeries` set it (CR5).
  - `interface MediaItemOf { movie: NormalizedMovie; series: NormalizedSeries }` lives in `mediaItem.ts`, and `MediaItem = MediaItemOf[ContentType]` (CR2).
  - **Definition of `MediaItemOf`:** "The title type each content type's copies are read as." It is a type map that owns no data, and the twin of `CopyRecord`.
  - `LibraryCopy<C = ContentType>.item` becomes `MediaItemOf[C]`.
- **T2 A rule entry holds a rule's content types.**
  - `RulesByKey = { [K in RuleKey]: RuleEntry<K> }`, where `RuleEntry<K> = { both: RuleOf<K, ContentType> } | { [C in ContentType]?: RuleOf<K, C> }`. These are the two cases: one definition serving every content type, or one per content type (CR4).
  - `MEDIA_RULES` is checked with `satisfies RulesByKey`, and so is each shared definition (`satisfies RuleOf<K, ContentType>`), so `reads` keeps its literal.
  - `MediaRule` keeps only what does not depend on content type: `key`, `label`, `reads`, `valueLabels`, `options`, `shortLabel` and `group`. Its `contentTypes` field is deleted.
  - `RuleOf<K, C> = MediaRule & { key: K; predicate(item: MediaItemOf[C], value): boolean; numberOf?(item: MediaItemOf[C]); readOptions?(copies: readonly LibraryCopy<C>[], library: Library, contentTypes: readonly C[]): unknown[] }`. Each reader is declared as a property, so its parameters are checked contravariantly.
  - `distinctValues` and `instanceListOptions` are generic over `C`.
  - The reported-fact compile check reads `reads` from every case of every entry.
- **T3 Lookup.** `getRule<K, C>(key, contentType: C): RuleOf<K, C> | undefined` reads `entry.both` when present, otherwise `entry[contentType]`.
- **T4 Describing.** `describeRule` takes one entry and returns its descriptors:
  - one with `contentTypes: ['movie', 'series']` for `both`, read over both content types' copies;
  - one per filled case otherwise, read over that type's copies.
  - Each case is read through explicit branches. `Object.entries` is not used to walk content types.
  - `media.rules.procedures.ts` describes every entry of `MEDIA_RULES`. The client's descriptor is unchanged.
  - `suppliersOf(rule, contentType)` requires its content type.
- **T5 Typed to the call.**
  - `MediaQueryEngine.select` and `testOf` are generic over `C`. `SelectedTitle<C = ContentType>` carries it.
  - `libraryCache.contentOf` drops its redundant cast.
  - The load loop builds and pushes each copy inside its own content-type branch.
  - `media.procedures.ts`:
    - reads its sort flag through `const SORT_FLAG: { [C in ContentType]: (record: CopyRecord[C]) => boolean }` (CR8, CR12);
    - reads `title`, `sortTitle` and `year` from `CopyRecord[C]` without a cast;
    - `SonarrSeries` gains `sortTitle?: string`, which Sonarr returns. The test-data work turns that interface into a schema; this field is part of that schema.
- **T6 Compile-time proofs.** In `server/__tests__/modules/media/ruleRegistry.test-d.ts`:
  - A movie rule's predicate does not accept a reader typed for `NormalizedSeries`, by `expectTypeOf(...).not.toExtend` (CR15). This holds because of T1's tag.
  - The same holds for `numberOf` and `readOptions`.
  - A registry whose rules read no rule for some reported fact fails the reported-fact check.
  - The file's existing tests move to `RuleOf<K, C>` and `RuleEntry`.

### Key files

| File | Role |
|---|---|
| `server/modules/media/{mediaItem,movie,series,normalizeMedia}.ts` | modified. T1. |
| `server/modules/media/ruleRegistry.ts` | modified. T2–T4. |
| `server/modules/media/{libraryCache,mediaQueryEngine,media.procedures,media.rules.procedures,filterReadiness}.ts` | modified. T4, T5. |
| `server/modules/providers/connections/sonarrProvider.ts` | modified. `sortTitle?`. |
| `server/__tests__/modules/media/ruleRegistry.test-d.ts` | modified. T6. |

### Expected end state

- `grep -n " as " server/modules/media/{ruleRegistry,mediaQueryEngine,libraryCache,media.procedures,filterReadiness}.ts | grep -v "as const"` finds only `libraryCache.ts`'s two `p.type as MetadataProviderType`, which U5 decides.
- Tests that build rules with `contentTypes`, or call `suppliersOf` without a content type, move to the entry shape.
- Tests and literals that build a normalised title give its `contentType`.

### Tests to keep

- `server/__tests__/modules/media/mediaUrlParameters.test.ts` and `server/__tests__/integration/rules.integration.test.ts` guard TR3: every rule is described once, with the same content types. Both must pass unchanged in what they assert.

### Docs and conventions

- `GLOSSARY.md`: the MediaRule entry drops `contentTypes` and describes a rule entry's two cases. The MediaItem entry is derived from `MediaItemOf` and names the tag.
- `docs/architecture/enrichment-field-completeness.md` and `docs/architecture/media-query-engine.md`: the registry's shape and its compile check.

## Round 2 · Hazard review

Reviewed Draft 2's T1–T6, Key files, Expected end state, Tests to keep and Docs, against `purpose.md` beliefs 8 and 9, CR1–CR15 and design D2 (AC 5–6). Roots as in round 1: **P1** readers typed for any title; **P2** a copy's title typed for any content type; **F1** content types stated once, readers get exactly those title types; **F2** no casts on titles or records; **F3** a movies-only rule reading a series-only field fails to compile.

Target check: no remedy below moves away from a target statement. No target question.

The compiler runs from the scratchpad (`node_modules/.bin/tsc -p /tmp/claude-1000/s/716066475408/scratchpad/r2probe`, TS 5.9.3, `strict`). The probe models Draft 2's shapes (`model.ts`, `rules.ts`, `fix.ts`, `checks.ts`, `strict.ts`, `eneg.ts`): two tagged title types, `MediaItemOf`, `LibraryCopy<C>`, `CopyRecord`, `RuleOf<K, C>`, `RuleEntry<K>`, `RulesByKey` and a registry checked with `satisfies`. It is a model of the repo's types, not the repo itself; the generic mechanics below are compiled, not reasoned.

Checked and safe, so not findings (each compiled in the probe):
- Returning `entry.both: RuleOf<K, ContentType>` as `RuleOf<K, C>` for generic `K` and `C`, with readers declared as properties. `MediaItemOf[C]` and `LibraryCopy<C>` widen to their `ContentType` forms, and `readonly C[]` to `readonly ContentType[]`.
- Contextual typing through `satisfies RulesByKey` into both cases: an inline `both` predicate gets `MediaItem`, an inline `series` predicate gets `NormalizedSeries`, and an inline movie predicate reading `network` is refused.
- The reported-fact check over entries (a distributive `ReadsOf<E>` reading `both.reads` or each case's `reads`) keeps the literals and fails when a reported fact is read by no rule (`eneg.ts`).
- `titleRows<C>`: destructuring `title`, `sortTitle` and `year` from `CopyRecord[C]`, `SORT_FLAG[contentType](copy.record)`, and spreading `copy.record` into `CopyRecord[C] & {…}`, all with no cast, once `SonarrSeries` has `sortTitle?`. The load loop pushing per branch and `contentOf` returning `library.copies[c]` also compile.
- Where the tag leaks: nowhere outside the server's media module and tests. `copy.item` is never projected into an API reply (`grep -rn "copy\.item\|\.\.\.item" server/modules` → only `mediaQueryEngine.ts:45-50` and `ruleRegistry.ts:143,172`). `media_item_payload` stores the provider's raw record (`catalogRefreshJob.ts:372-391`), not the normalised title. The enrichment merge assigns only `ReportedFacts` (`libraryCache.ts:279`). The client reads descriptors, which do not change. No story builds a normalised title. The tests that build one are `ruleRegistry.test.ts:19,36`, `automationRunService.test.ts:78`, `mediaQueryEngine.test.ts` and `filterReadiness.proofs.test.ts:418`, which uses `as unknown as` and so compiles either way. `normalizeMedia.test.ts` asserts field by field, so a new field breaks nothing there.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H15 | major | F1, F3 | yes | yes | T2 says "Each reader is declared as a property, so its parameters are checked contravariantly", but the signature it gives uses method shorthand: `predicate(item: …, value): boolean; numberOf?(item…); readOptions?(…)`. Method shorthand is checked bivariantly even under `strictFunctionTypes`. A builder who copies the signature gets a `both` case that accepts a movies-only reader, because `NormalizedMovie` is assignable to `MediaItem`. The rule then reads `undefined` fields on every series title at run time. That is the round-1 hole H13 in a new place, and it fails silently: T6 tests only a series reader in a movie case, which is refused under either syntax because the tag makes the two title types unrelated. | Probe `methodsyntax.ts` (method shorthand): `const bothWithMovieReader: RuleOf<'studio', ContentType> = { …, predicate: (m: NormalizedMovie, v: string) => … }` compiles. Probe `rules.ts:13-14` (property syntax): the same line is refused (its `@ts-expect-error` is used). | Write the signature in property form (`predicate: (item: MediaItemOf[C], value: PredicateValue<K>) => boolean`, the same for `numberOf?` and `readOptions?`), as `ruleRegistry.ts:31` does today. Add to T6: a `both` definition does not accept a reader typed for `NormalizedMovie` or `NormalizedSeries` (`not.toExtend<RuleOf<K, ContentType>['predicate']>`), for `numberOf` too. |
| H16 | major | F1 (target CR1) | yes | yes | T1 says `NormalizedMovie` "gains `contentType: 'movie'`", but `NormalizedMovie` is a type alias, `MovieCatalogRecord & Partial<ReportedFacts>` (`movie.ts:61`). The obvious home is the interface `MovieCatalogRecord` (and `SeriesCatalogRecord`). With the tag there, `MovieCatalogRecord & SeriesCatalogRecord` reduces to `never`, because the two tags are disjoint literals. `NoReportedFacts<never>` is then `{}`, so the existing compile check that a catalog record holds no reported-fact key (`mediaItem.ts:15-17`) passes whatever the records hold. Its fixture (`catalogRecords.typecheck.ts`) uses its own untagged record, so it keeps passing and nothing shows the check has gone vacuous. The tag is also not a catalog fact (GLOSSARY "Fact": "a value the content type's source supplies in its catalog record"). | Probe `checks.ts`: `[MovieCatalogRecord & SeriesCatalogRecord] extends [never]` is true; `NoReportedFacts<MovieCatalogRecord & {playCount: number} & SeriesCatalogRecord> = {}` compiles; the untagged twin is refused. `mediaItem.ts:13-17`; `catalogRecords.typecheck.ts:14`; `docs/architecture/enrichment-field-completeness.md:20-23` | State where the tag lives: on the normalised title, never on the catalog record, for example `NormalizedMovie = MovieCatalogRecord & Partial<ReportedFacts> & { contentType: 'movie' }`. Or, if it must sit on the record, restate the check per record (`NoReportedFacts<MovieCatalogRecord> & NoReportedFacts<SeriesCatalogRecord>`). Either way, add a type test that a tagged record holding `playCount` is refused. |
| H17 | major | F2 | yes | yes | T3's lookup does not compile as written. `RULES_BY_KEY[key]` has type `RulesByKey[K]`, and `'both' in entry` does not narrow that generic indexed access in the false branch. `entry[contentType]` then fails with TS2536, at the one lookup every query goes through. A builder who meets this with no stated fix may well cast. Draft 2 dropped Draft 1's "the builder stops and shows the error" from T5. | Probe `rules.ts:56-59` → `error TS2536: Type 'C' cannot be used to index type 'RulesByKey[K]'`. Probe `fix.ts:6-10`: with `const entry: RuleEntry<K> = RULES_BY_KEY[key]` (a widening annotation, not an assertion) both branches compile, and `entry.both` returns as `RuleOf<K, C>`. | Write the annotation into T3: `const entry: RuleEntry<K> = RULES_BY_KEY[key]`, then `'both' in entry ? entry.both : entry[contentType]`. Restore the stop-and-show line for any other generic the compiler can't follow. |
| H18 | minor | F1 (CR4) | yes | no | `RuleEntry<K>` is not an exclusive choice. `{ both: …, movie: … }` passes `satisfies RuleEntry<K>`, because excess-property checking against a union accepts a key that any member declares. `getRule` then returns `both` and the movie definition is dead; the describer emits only the `both` descriptor. CR4: "a tagged choice, one case per tag, so each value is checked only against its own case". | Probe `rules.ts:45-49` (`mixed`) compiles. Probe `strict.ts`: with `{ both: RuleOf<K, ContentType>; movie?: never; series?: never } \| { [C in ContentType]?: RuleOf<K, C> }` the same literal is refused (TS2353), and `getRule` (with H17's annotation), a `series`-only entry and a `both` entry still compile. (`both?: never` on the second case breaks `entry[c]`, TS2322, so it must not be added.) | Give the `both` case `{ [C in ContentType]?: never }` (derived, CR2) and add a type test that an entry with both cases is refused. |
| H19 | minor | F1 | yes | no | T4's describer must take one non-generic entry type. A generic `describeRule<K>(entry: RuleEntry<K>)` called over `Object.values(MEDIA_RULES)` or `Object.values(RULES_BY_KEY)` fails, because `K` is inferred as the whole `RuleKey` union and `RuleEntry<RuleKey>` does not distribute. | Probe `rules.ts:90,93` → TS2345 (`…RuleEntry<"title">… is not assignable to … RuleEntry<"title" \| "studio" \| …>`). Probe `fix.ts:17-28`: `type AnyRuleEntry = { [K in RuleKey]: RuleEntry<K> }[RuleKey]` compiles over both, including the `entry.movie` and `entry.series` branches and their `readOptions` calls. | State the describer's parameter as that distributed entry type (it needs a name and a one-line definition if exported). |
| H20 | minor | F1 (TR3) | yes | no | Tests to keep says `mediaUrlParameters.test.ts` "must pass unchanged in what they assert". But it builds its side of the comparison from `Object.values(MEDIA_RULES).flat()` and each rule's `contentTypes` field, and Draft 2 deletes both. The spec does not say what it reads instead. If the test re-derives content types from entries the way the describer does, it repeats the code under test and stops guarding TR3. `ruleScope.test.ts:7` and `ruleRegistry.test.ts:15,65,78,389` read the same field. | `mediaUrlParameters.test.ts:7,12-16`; `grep -rn "Object.values(MEDIA_RULES)\|\.contentTypes" server/__tests__` | Say that the guard compares the pinned list with the descriptors `describeRule` gives for every entry (the client's view, `contentTypes` included), so the code under test is the describer, not a copy of it. |
| H21 | nit | F1 (TR3) | yes | no | `toDescriptor` gets `contentTypes` today from `...rule` (`ruleRegistry.ts:103-107`). Once `MediaRule` has no `contentTypes`, the describer must pass it in `resolved`, whose type does not list it. Parsing takes `unknown`, so if it is forgotten the code compiles and every rule fails `MediaRuleDescriptorSchema` (`contract/media.ts:185`, required) and is not served. The kept tests would catch it. | `ruleRegistry.ts:91-108` | Add `contentTypes: readonly ContentType[]` to `toDescriptor`'s `resolved` parameter so the compiler asks for it. |
| H22 | nit | F1 | yes | no | T4 reads a `both` rule "over both content types' copies". The natural form, `[...library.copies.movie, ...library.copies.series]`, copies every reference in the library once per range or option rule on each `/api/rules` call. `heldRangeOf` is written to walk the copies "in one pass, holding no list" (`ruleRegistry.ts:133-134`), and the target asks Warden to stay "fast and light at any library size". | `ruleRegistry.ts:133-149,168-177` | Let a reader take the copies as a list of per-type lists (`readonly (readonly LibraryCopy<C>[])[]`), or say that concatenation is accepted. |

### Out of scope

- `Conditions.contentType` stays `ContentType` unless T5 makes it `C`. Then `select<C>` still accepts a rule looked up for another content type than its copies. This is the same as today (round 1 Out of scope).
- `OptionReader`'s fate (removed, or `OptionReader<C>`) is not stated. The GLOSSARY MediaRule entry names it (`GLOSSARY.md:71`). This is builder-discoverable.

### Fractures noticed

- The test-data spec (`290-295-spec-test-data.md:55`) turns `MovieCatalogRecord` and `NormalizedMovie` into Zod schemas. H16's placement of the tag decides which of those schemas carries `z.literal('movie')`, and the two specs should agree.
- `normalizeMedia.ts:75,77` cast `s.seriesType`/`s.status` `as NormalizedSeries[…]`. This sits outside TR2's grep set; U5 decides it.
- No constant object for content types exists (`contract/schemas.ts:33`, `ContentTypeSchema` only). The new tag literals, like the rest of the code, use bare `'movie'`/`'series'` (CR6).

### Target questions

None.

In scope: 0 blocker, 3 major, 3 minor, 2 nit.

## Round 2 · Proof

The reviewer compiled a model of the repo's types with TS 5.9.3 strict (`/tmp/claude-1000/s/716066475408/scratchpad/r2probe`). That is the proof for H15–H19: each finding and its fix compiled as reported. H20–H22 hold by reading the cited lines.

## Draft 3

### Responses to round 2

| Finding | Response |
|---|---|
| H15 | Handled. T2 writes every reader as a property (`predicate: (item, value) => boolean`), never in method shorthand, and says why. |
| H16 | Handled. T1 puts the tag on `NormalizedMovie` and `NormalizedSeries`, the normalised titles, not on the catalog record interfaces. The "catalog records hold no reported fact" check stays meaningful. |
| H17 | Handled. T3 reads the entry through a declared `const entry: RuleEntry<K>` before narrowing. |
| H18 | Handled. The `both` case is `{ both: RuleOf<K, ContentType> } & { [C in ContentType]?: never }`, so the two cases exclude each other (CR4). |
| H19 | Handled. The describer takes `AnyRuleEntry`. |
| H20 | Handled. Tests to keep says what the guards compare. |
| H21 | Handled. `toDescriptor`'s `resolved` requires `contentTypes`. |
| H22 | Handled. Readers take a list of per-type copy lists and walk them in one pass, with no concatenation. |

### Decisions

- **T1** As Draft 2, with the tag on `NormalizedMovie` (`contentType: 'movie'`) and `NormalizedSeries` (`contentType: 'series'`). `MovieCatalogRecord` and `SeriesCatalogRecord` are untouched.
- **T2** As Draft 2, with these changes:
  - `RuleEntry<K> = ({ both: RuleOf<K, ContentType> } & { [C in ContentType]?: never }) | { [C in ContentType]?: RuleOf<K, C> }`.
  - Every reader in `RuleOf<K, C>` is a property, not a method, so the compiler checks its parameter strictly. Method shorthand would let a shared rule accept a movies-only reader.
  - `readOptions: (copies: readonly (readonly LibraryCopy<C>[])[], library: Library, contentTypes: readonly C[]) => unknown[]`. `heldRangeOf` takes the same list of lists. Both walk it in one pass.
- **T3** `getRule` declares `const entry: RuleEntry<K> = RULES_BY_KEY[key]`, then reads `entry.both ?? entry[contentType]`, whichever the compiler accepts. No cast.
- **T4** As Draft 2, with these changes:
  - `type AnyRuleEntry = { [K in RuleKey]: RuleEntry<K> }[RuleKey]`. **Definition:** "Any one rule key's entry." It is a type that owns no data, and is exported for `media.rules.procedures.ts` and tests.
  - `describeRule(entry: AnyRuleEntry, library, scope)` returns that entry's descriptors.
  - `toDescriptor`'s `resolved` parameter requires `contentTypes: readonly ContentType[]`.

### Tests to keep

- `mediaUrlParameters.test.ts` and `rules.integration.test.ts` guard TR3. Their pinned side stays as written.
- The side under test becomes the descriptors `describeRule` gives for every entry of `MEDIA_RULES`: the client's view, `contentTypes` included. It is never content types re-derived from entries in the test.
- `ruleScope.test.ts` and `ruleRegistry.test.ts` read rules through `describeRule` or `getRule` in the same way.

## Round 3 · Hazard review

Reviewed Draft 3's T1–T4 changes and its Tests to keep, against Drafts 1–2, `purpose.md`, CR1–CR15 and design D2. Roots as in rounds 1–2: **P1** readers typed for any title; **P2** a copy's title typed for any content type; **F1** content types stated once, readers get exactly those title types; **F2** no casts on titles or records; **F3** a movies-only rule reading a series-only field fails to compile.

Target check: no remedy below moves away from a target statement. No target question.

Probe: `/tmp/claude-1000/s/716066475408/scratchpad/r3probe` (round 2's `model.ts`, plus `d3.ts`, `d3fix.ts` and `d3excl.ts`), compiled with `node_modules/.bin/tsc -p …/r3probe`, TS 5.9.3 strict. `d3.ts` models Draft 3's `RuleOf` (property readers, list-of-lists `readOptions`), the exclusive `RuleEntry`, `AnyRuleEntry`, a registry checked with `satisfies`, `getRule` in both of T3's forms, and a describer.

Checked and safe, so not findings (each compiled):
- The exclusive `RuleEntry` (H18): a literal with `both` and `movie` is refused under `satisfies` (`d3.ts:44`, TS2353). Contextual typing still reaches inline `both` and per-type readers, including `numberOf` and `readOptions: distinctValues(…)`. An inline movie predicate reading `network` is still refused (`d3.ts:50-52`).
- Property-declared readers (H15): `both` refuses a movie-typed `predicate` and a movie-typed `readOptions` (`d3.ts:107-111`, both `@ts-expect-error` used).
- `getRule` with the declared entry and `'both' in entry` (`d3.ts:59-63`) returns `RuleOf<K, C> | undefined` with no cast.
- `describeRule(entry: AnyRuleEntry, …)` over `Object.values(MEDIA_RULES)` (`d3.ts:102`). `heldRangeOf` over a list of lists, and `toDescriptor` with a required `contentTypes`, take the union of rules `entry.both` gives.
- The reported-fact check (`ReadsOf`) over the new entry type (`d3.ts:114-116`).
- `toDescriptor` has no caller outside `ruleRegistry.ts` (`grep -rn "toDescriptor(" server src tests`).

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H23 | major | F2, F1 | yes | yes | Draft 2 removes `readOptions` and `numberOf` from `MediaRule`, so today's `optionsOf(rule: MediaRule, …)` (`ruleRegistry.ts:158-164`) can no longer read them. Neither draft says what type the describer's per-case helpers take. The describer repeats one job in three branches (suppliers, options, held range, `toDescriptor`), so the builder will factor out a helper, and the natural type for it, `RuleOf<K, C>` with `K` generic, fails. `entry.both` (or `entry.movie`) from an `AnyRuleEntry` is a union over every key, `K` is inferred as `RuleKey`, and `RuleOf<'title', C>` is not a `RuleOf<RuleKey, C>`, because `predicate` (now a property) is checked contravariantly in its value. The builder stops, or casts at the one place every rule is described. | `d3.ts:91` and `d3.ts:95` → TS2345 (`RuleOf<"title", ContentType> \| … is not assignable to … RuleOf<"title" \| "studio" \| …, …>`; `Types of property 'predicate' are incompatible`). `d3fix.ts` compiles: `type DescribedRule<C> = MediaRule & Pick<RuleOf<RuleKey, C>, 'numberOf' \| 'readOptions'>` and `describeCase<C>(rule: DescribedRule<C>, copies, library, contentTypes)`, called from all three branches. | Add to T4: the describer's per-case work takes the part of a rule that does not depend on its key, `MediaRule & Pick<RuleOf<RuleKey, C>, 'numberOf' \| 'readOptions'>` (derived, CR2), never `RuleOf<K, C>`. Give that type a name and a one-line definition (it owns no data). |
| H24 | minor | F2 | yes | no | T3 writes `entry.both ?? entry[contentType]` and adds "whichever the compiler accepts", but that form does not compile. `both` is absent from the per-type case, so the union has no property `both`. The form that compiles (`'both' in entry`) is not written in Draft 3, only in the round-2 table. The builder has to find it, and with no stated stop the easy way out is a cast. Draft 1's "the builder stops and shows the error" is still missing (H17 asked for it back). | `d3.ts:57` → `TS2339: Property 'both' does not exist on type 'RuleEntry<K>'`. `d3.ts:59-63` (`if ('both' in entry) return entry.both; return entry[contentType];`) compiles. | Write T3 as `const entry: RuleEntry<K> = RULES_BY_KEY[key]; if ('both' in entry) return entry.both; return entry[contentType];` and drop "whichever the compiler accepts". Add: for any generic the compiler can't follow, the builder stops and shows the error. |
| H25 | minor | F1, F3 | yes | no | The proofs H15 and H18 asked for are not in T6. T6 still tests only a series reader in a movie case, which is refused under method shorthand too (round 2, H15). So no test fails if a reader is later written in method shorthand, or the `both` case loses its `never` keys. The `both` case would then quietly accept a movies-only reader or a dead second definition. The exclusivity also holds only for object literals. A type with both cases *does* extend `RuleEntry<K>`, so a T6 test written as `expectTypeOf<…>().not.toExtend<RuleEntry<K>>()` would fail against correct code, and the builder would weaken the type to make it pass. | `d3excl.ts`: `Mixed extends RuleEntry<'studio'> ? 'extends' : 'refused'` is `'extends'`, and `const viaValue: RuleEntry<'studio'> = m` compiles. `d3.ts:44` (literal refused). `d3.ts:107-111` (property readers refuse movie readers in `both`). | Add to T6: (1) a `both` definition refuses a reader typed for `NormalizedMovie`, for `predicate`, `numberOf` and `readOptions` (`not.toExtend<RuleOf<K, ContentType>['predicate']>` and the like). (2) An entry *literal* with `both` and `movie` is refused, written as `satisfies RuleEntry<K>` under `@ts-expect-error`, never `not.toExtend`. State that the exclusivity is a check on the registry literal. |
| H26 | minor | F1 (TR3) | yes | no | "`ruleScope.test.ts` … read rules through `describeRule` or `getRule` in the same way" does not say how its check is rebuilt. `cannotBeOffered` asks whether a rule has no supplier of an offered type over all its content types, using `suppliersOf(rule)` with no content type (`ruleScope.test.ts:19-23`), which T4 deletes. Descriptors carry no suppliers: `suppliedFor` is filtered by active providers, so it is empty on the test's `EMPTY_LIBRARY`. A descriptor's `key` is a `string` (`contract/media.ts`, `ruleDescriptorBase.key: z.string()`), so `getRule(descriptor.key, c)` needs a cast or a parse. Nor does T4 say whether `describeRule` keeps a case that cannot be described (as `undefined`) or drops it. The test's "cannot be described" half depends on that, and so does today's any-rule-of-the-key behaviour (`ruleScope.test.ts:28`). The builder guesses, or re-derives content types in the test, which Draft 3 forbids. `ruleRegistry.test.ts:107-108` likewise asserts the no-content-type union being deleted. | `ruleScope.test.ts:7,19-28`; `ruleRegistry.ts:117-131` (`suppliedFor` filtered by `activeTypes`); `contract/media.ts` (`key: z.string()`); `ruleRegistry.test.ts:107-108`. | State `describeRule`'s return: `(MediaRuleDescriptor \| undefined)[]`, one per case, or descriptors only. State the ruleScope check: walk `RuleKeys` (typed keys, no cast). A key cannot be offered when a case of `MEDIA_RULES[key]` is not described, or when no content type `c` of its descriptors has an offered supplier, read as `offeredSuppliersOf(getRule(key, c)!, c, scope)`. Say that `ruleRegistry.test.ts:107-108` is deleted with the union behaviour. |

### Out of scope

- `getRule<K, C>` called with a non-literal `ContentType` (`mediaQueryEngine.ts:39`, `filterReadiness.ts:132`, `automationExecutor.ts:648,687`, `mediaQueryService.ts:104,192`) returns `RuleOf<K, ContentType>`. That types a movies-only definition as accepting any title (`d3.ts:65-68`: `getRuleB('studio', someType)?.predicate(anItem, 'x')` compiles). It is the same hole round 2 put out of scope (`Conditions.contentType`). It is no worse than today, where every reader takes `MediaItem`.
- `automationExecutor.ts` and `mediaQueryService.ts` call `getRule` but are not Key files. Their calls compile unchanged (non-generic `K` and `C`), so this is builder-discoverable.

### Fractures noticed

- `readOptions` gets both the copies and `contentTypes`, two statements of which content types it reads. Only the describer calls it, from one branch at a time, so they cannot disagree today.
- The test-data spec still lists `NormalizedMovie`/`NormalizedSeries` as schemas (`290-295-spec-test-data.md:270`). With T1's tag on the normalised title, that schema carries `contentType: z.literal(…)` and the catalog-record schemas do not. The two specs should say so in the same words.

### Target questions

None.

In scope: 0 blocker, 1 major, 3 minor, 0 nit.

## Round 3 · Proof

The reviewer compiled every claim with TS 5.9.3 strict in `/tmp/claude-1000/s/716066475408/scratchpad/r3probe`:
- `d3.ts` proves H23 and H24 fail as drafted.
- `d3fix.ts` proves the fixes compile.
- `d3excl.ts` proves H25's claim that exclusivity holds only for object literals.

H26 holds by reading `ruleScope.test.ts:7,19-28`.

## Draft 4

### Responses to round 3

| Finding | Response |
|---|---|
| H23 | Handled. T4 names `DescribedRule<C>` for the describer's per-case work. |
| H24 | Handled. T3 is written exactly, with the stop-and-show line. |
| H25 | Partly handled. T6 adds the `both`-refuses-a-movie-reader tests (1). Test (2), the mixed-literal check, is not added. It could only be written as a compile-error comment, which CR15 rules out for type tests, and the exclusivity is proven by the round 3 probe (`d3excl.ts`). |
| H26 | Handled. T4 states `describeRule`'s return, and Tests to keep states how `ruleScope.test.ts` is rebuilt. |

### Decisions

- **T3** `getRule`:
  ```
  const entry: RuleEntry<K> = RULES_BY_KEY[key];
  if ('both' in entry) return entry.both;
  return entry[contentType];
  ```
  This is the only acceptable shape: no cast. Wherever the compiler can't follow a generic in T3–T5, the builder stops and shows the error (CR7).
- **T4** As Draft 3, with these changes:
  - `type DescribedRule<C extends ContentType> = MediaRule & Pick<RuleOf<RuleKey, C>, 'numberOf' | 'readOptions'>`.
    - **Definition:** "The part of a rule its description reads: everything but its key-typed predicate." It is a type that owns no data.
    - The describer's per-case helper takes a `DescribedRule<C>`, never `RuleOf<K, C>`.
  - `describeRule(entry, library, scope)` returns `MediaRuleDescriptor[]`: one per case that can be described. A case with no control is dropped, as `undefined` is dropped today.
- **T6** As Draft 2, plus: a `both` definition refuses a `predicate`, `numberOf` or `readOptions` typed for `NormalizedMovie` (`expectTypeOf<…>().not.toExtend<RuleOf<K, ContentType>['predicate']>()` and the like).

### Tests to keep

As Draft 3, plus:
- `ruleScope.test.ts` walks `RuleKeys`, which are typed keys, so no cast is needed. A key cannot be offered when either holds:
  - the number of descriptors `describeRule(MEDIA_RULES[key], …)` gives is less than its number of cases;
  - for every content type `c` its descriptors list, `getRule(key, c)` has no offered supplier (`offeredSuppliersOf`). The result is checked for `undefined` with a guard, never asserted.
- `ruleRegistry.test.ts:107-108`, which asserts the suppliers across all content types, is deleted along with that behaviour. The commit says so.

## Round 4 · Hazard review

Reviewed Draft 4's T3, T4, T6 and Tests to keep, against Drafts 1–3, `purpose.md`, CR1–CR15 and design D2. Roots as in rounds 1–3: **P1** readers typed for any title; **P2** a copy's title typed for any content type; **F1** content types stated once, readers get exactly those title types; **F2** no casts on titles or records; **F3** a movies-only rule reading a series-only field fails to compile.

Target check: no remedy below moves away from a target statement. No target question.

Probe: `/tmp/claude-1000/s/716066475408/scratchpad/r3probe`, extended with `d4.ts`, `d4m.ts`, `d4v.ts` and `d4x.ts` (and a `node_modules` link to the repo's, so `expectTypeOf` from vitest 3.2.4 / expect-type 1.3.0 is checked). Compiled with `node_modules/.bin/tsc -p …/r3probe`, TS 5.9.3 strict. `d4.ts` and `d4x.ts` compile with no error; `d4m.ts` and `d4v.ts` are conditional-type checks whose outcomes are quoted below. The `d3*.ts` errors are round 3's, unchanged.

Checked and safe, so not findings:
- T3 exactly as Draft 4 writes it (`const entry: RuleEntry<K> = RULES_BY_KEY[key]; if ('both' in entry) return entry.both; return entry[contentType];`) compiles, returning `RuleOf<K, C> | undefined` with no cast (`d4.ts` `getRule`).
- `DescribedRule<C>` as Draft 4 writes it (Pick of `numberOf | readOptions` only, `options` read from `MediaRule`) is taken from all three describer branches: `entry.both` (a union over every key, `C` inferred as `ContentType`), `entry.movie` and `entry.series`. The helper calls `suppliersOf(rule, c)`, `toDescriptor(rule, …)`, `heldRangeOf(rule.numberOf, copies)` and `rule.readOptions(copies, library, contentTypes)` with no cast (`d4.ts` `describeCase`, `describeRule`).
- `describeRule(entry: AnyRuleEntry, …): MediaRuleDescriptor[]`, dropping a case with no control, and `Object.values(MEDIA_RULES).flatMap(…)` compile (`d4.ts` `all`).
- The ruleScope rebuild compiles: `Object.values(RuleKeys)` gives typed keys, `MEDIA_RULES[key]` passes as `AnyRuleEntry`, and `getRule(key, c)` with a union key and a guard for `undefined` needs no cast (`d4.ts` `unofferable`; its one `as` only stands in for the probe's descriptor type, which lacks `contentTypes`).
- T6's property-form proofs hold, and they are real guards: written in method shorthand, a movie-typed `predicate`, `numberOf` and `readOptions` each *extend* `RuleOfM<'studio', ContentType>[…]` (`d4m.ts:14-16` all report `'extends'`), so T6's `not.toExtend` would fail on that regression.
- Deleting `ruleRegistry.test.ts:107-108` loses no production behaviour. Every production caller passes a content type: `ruleRegistry.ts:124` (`offeredSuppliersOf(rule, c, …)`), `libraryCache.ts:131`, `filterReadiness.ts:165` (`grep -rn "suppliersOf(" server src tests`).

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H27 | minor | F1, F3 | yes | yes | T6's snippet leaves the reader's value type open (`expectTypeOf<…>().not.toExtend<RuleOf<K, ContentType>['predicate']>()`). If the test's movie reader takes a value type other than K's own, `not.toExtend` holds because of the value, not the title, so it passes even when readers regress to method shorthand. It then guards nothing, and it is the only guard H15 has. | `d4v.ts`: method-shorthand `predicate` for `'watched'` (boolean), movie reader with `v: string` → `'refused'` (test passes vacuously); the same reader with `v: Parameters<…['predicate']>[1]` → `'extends'` (test catches it). | Derive the value type from the target, `Parameters<RuleOf<K, ContentType>['predicate']>[1]` (CR2), and pair each negative with a positive: the same reader typed for `MediaItem` `toExtend`s the same target, as `ruleRegistry.test-d.ts:14-19` already pairs them. |
| H28 | minor | F1 (CR4) | yes | no | Draft 4 drops H25(2) because the mixed-literal check "could only be written as a compile-error comment". New evidence: it can be written as a CR15 matcher. The `both` case is `Extract<RuleEntry<K>, { both: unknown }>`; a type with `both` and `movie` does not extend it, and a `both`-only type does. Dropping the `never` keys makes that matcher fail. Without it, nothing fails if the `never` keys are later removed, and a second, dead definition beside `both` compiles again. | `d4x.ts` compiles: `expectTypeOf<Shared>().toExtend<BothCase<'studio'>>()` and `expectTypeOf<Mixed>().not.toExtend<BothCase<'studio'>>()`. Its `loose` line shows `Mixed` extends the case without the `never` keys. CR15 (`~/.claude/code-rules.md:19`). | Add to T6: a type with `both` and a content-type case does not extend the `both` case of `RuleEntry<K>`, and a `both`-only type does, each its own test. |
| H29 | minor | F1 (TR3) | yes | no | Draft 4 names only `ruleRegistry.test.ts:107-108` as deleted, but the same file has other tests that read the deleted shape, and Draft 3's "read rules through `describeRule` or `getRule` in the same way" can't express all of them. `:465` asserts the same union (`suppliersOf(rule)` → `[RADARR, SONARR]`), so the builder must guess whether to delete it or turn it into `[RADARR]`. `:61-72` checks that no key has two rules for one content type. The entry type makes that impossible, and neither `getRule` nor `describeRule` can observe it. `:75-83` iterates `ALL_RULES` (`:15`, `Object.values(MEDIA_RULES).flat()`, which now yields entries) and reads `contentTypes` and `suppliersOf(rule)`. | `ruleRegistry.test.ts:15,61-83,465,576-578,766,783` | Name each one. `:465`'s union line goes with `:107-108`. `:61-72` is deleted, because `RuleEntry` rules out duplicates. `:82` and `:576-577` pass a content type. `:75` and `:578` walk `RuleKeys` and `getRule`. `:766` uses the ruleScope count, and `:783` reads `describeRule(MEDIA_RULES.year, …)[0]`. |
| H30 | nit | F1 (TR3) | yes | no | The ruleScope check compares the descriptor count with an entry's "number of cases", but the spec does not say how the test counts them. Draft 3 forbids re-deriving content types from entries in a test, so the builder may hesitate. `Object.keys(entry).length` works with no cast. | `d4.ts` `casesOf`; Draft 3, Tests to keep | Say how cases are counted, for example `Object.keys(entry).length`. |
| H31 | nit | F1 (TR3) | yes | no | The rebuilt supplier half changes the guard from "any rule of the key has no offered supplier" (`ruleScope.test.ts:22,28`) to "no content type of the key has one". For a shared rule they agree. For a split key they differ, but no current key differs: the deferred keys are `certification` (no control) and `productionStatus` (reported only by TMDB, `contract/scope.ts:52-56`). | `ruleScope.test.ts:19-28`; `contract/scope.ts:20-23,52-56` | State that the change is intended (a key is served while any of its content types is), or check each content type. |

### Out of scope

- `ruleRegistry.test.ts` reads rules through `getRule(…)!` throughout (for example `:97-108`, `:455-465`). Those non-null assertions predate this change. Draft 4's guard rule binds only the ruleScope rebuild.

### Fractures noticed

- The test's case count (H30) and the describer's branches each walk an entry's cases on their own. If a third case is ever added, the count and the describer can disagree, and the ruleScope test would read that as "cannot be described".

### Target questions

None.

In scope: 0 blocker, 0 major, 3 minor, 2 nit.

## Draft 5

### Responses to round 4

| Finding | Response |
|---|---|
| H27 | Handled. T6 derives the value type from the target, and pairs each negative with a positive. |
| H28 | Handled. T6 adds the exclusivity matchers on `Extract<RuleEntry<K>, { both: unknown }>`. |
| H29 | Handled. Tests to keep names each `ruleRegistry.test.ts` change. |
| H30 | Handled. Cases are counted with `Object.keys(entry).length`. |
| H31 | Handled. Stated as intended: a key is served while any of its content types is. |

## Final spec

### Target

- Belief 8: "Each idea has one name and one way of working."
- Belief 9: "Each content type is managed by one kind of service."
- Code rules CR1, CR2, CR3, CR4, CR5, CR7, CR8, CR12 and CR15.

### Problem statement

A rule says which content types it serves, but the type checker can't see that, so the rule's test, option reader and number reader are typed for any title:
- `ruleRegistry.ts` holds 25 `as NormalizedMovie`/`as NormalizedSeries` casts.
- The same loss shows in `LibraryCopy<C>.item: MediaItem`, with casts in `libraryCache.ts` and `media.procedures.ts`.

It is fixed when:
- a rule's content types are stated once, and its readers receive exactly those title types;
- the registry, query engine, filter readiness, library cache and media procedures hold no casts on titles or records;
- a movies-only rule reading a series-only field fails to compile.

### Design

`docs/in_progress/mvp/290-295-design.md` D2, acceptance criteria 5–6.

### Decisions

- **T1 A title carries its content type.**
  - `NormalizedMovie` gains `contentType: 'movie'` and `NormalizedSeries` gains `contentType: 'series'`. The normalisers set it (CR5). The catalog record interfaces are untouched.
  - `interface MediaItemOf { movie: NormalizedMovie; series: NormalizedSeries }` lives in `mediaItem.ts`. **Definition:** "The title type each content type's copies are read as." It is a type map that owns no data.
  - `MediaItem = MediaItemOf[ContentType]`.
  - `LibraryCopy<C = ContentType>.item: MediaItemOf[C]`.
- **T2 A rule entry holds a rule's content types.**
  - `RuleEntry<K> = ({ both: RuleOf<K, ContentType> } & { [C in ContentType]?: never }) | { [C in ContentType]?: RuleOf<K, C> }`.
  - `RulesByKey = { [K in RuleKey]: RuleEntry<K> }`.
  - `MEDIA_RULES` and each shared definition are checked with `satisfies`, never annotated.
  - `MediaRule` keeps `key`, `label`, `reads`, `valueLabels`, `options`, `shortLabel` and `group`. `contentTypes` is deleted.
  - `RuleOf<K, C> = MediaRule & { key: K; predicate: (item: MediaItemOf[C], value: PredicateValue<K>) => boolean; numberOf?: (item: MediaItemOf[C]) => number | undefined; readOptions?: (copies: readonly (readonly LibraryCopy<C>[])[], library: Library, contentTypes: readonly C[]) => unknown[] }`.
    - Every reader is a property, never method shorthand, so its parameter is checked strictly.
  - `distinctValues`, `instanceListOptions` and `heldRangeOf` are generic over `C`, and walk the per-type lists in one pass.
  - The reported-fact compile check reads `reads` from every case of every entry.
- **T3 Lookup.**
  ```
  const entry: RuleEntry<K> = RULES_BY_KEY[key];
  if ('both' in entry) return entry.both;
  return entry[contentType];
  ```
  No cast. Wherever the compiler can't follow a generic, the builder stops and shows the error (CR7).
- **T4 Describing.**
  - `type AnyRuleEntry = { [K in RuleKey]: RuleEntry<K> }[RuleKey]`, exported.
  - `type DescribedRule<C> = MediaRule & Pick<RuleOf<RuleKey, C>, 'numberOf' | 'readOptions'>`. **Definition:** "The part of a rule its description reads." The per-case helper takes it.
  - `describeRule(entry: AnyRuleEntry, library, scope): MediaRuleDescriptor[]` gives one descriptor per case that can be described. A `both` case reads both types' copies, and the others read their own type's, through explicit branches. No `Object.entries`.
  - `toDescriptor`'s `resolved` requires `contentTypes`.
  - `suppliersOf(rule, contentType)` requires its content type.
  - `media.rules.procedures.ts` describes every entry of `MEDIA_RULES`. The client's descriptor is unchanged.
- **T5 Typed to the call.**
  - `MediaQueryEngine.select` and `testOf` are generic over `C`, and `SelectedTitle<C = ContentType>` carries it.
  - `contentOf` drops its redundant cast.
  - The load loop builds and pushes each copy inside its own content-type branch.
  - `media.procedures.ts` reads its sort flag through `SORT_FLAG: { [C in ContentType]: (record: CopyRecord[C]) => boolean }`, and reads `title`, `sortTitle` and `year` from `CopyRecord[C]` without casts.
  - `SonarrSeries` gains `sortTitle?: string`.
- **T6 Type tests**, in `server/__tests__/modules/media/ruleRegistry.test-d.ts` (CR15):
  - A movie case's `predicate`, `numberOf` and `readOptions` don't accept a reader typed for `NormalizedSeries`, and a `both` case doesn't accept one typed for `NormalizedMovie`.
    - Each value type comes from the target (`Parameters<…>[1]`).
    - Each negative is paired with a positive: the same reader typed for the right title, or `MediaItem`, does extend.
  - A type with `both` and a content-type case does not extend `Extract<RuleEntry<K>, { both: unknown }>`. A `both`-only type does. Each is its own test.
  - A registry with a reported fact no rule reads fails the reported-fact check.
  - The file's existing tests move to `RuleOf<K, C>` and `RuleEntry`.

### Key files

| File | Role |
|---|---|
| `server/modules/media/{mediaItem,movie,series,normalizeMedia}.ts` | modified. T1. |
| `server/modules/media/ruleRegistry.ts` | modified. T2–T4. |
| `server/modules/media/{libraryCache,mediaQueryEngine,media.procedures,media.rules.procedures,filterReadiness}.ts` | modified. T4, T5. |
| `server/modules/providers/connections/sonarrProvider.ts` | modified. `sortTitle?`. |
| `server/__tests__/modules/media/ruleRegistry.test-d.ts` | modified. T6. |

### Deliverables

- **TR1** (D2 → U3) Each rule's readers receive exactly the title types of the content types it serves. A movies-only rule reading a series-only field fails to compile.
- **TR2** (D2 → U3) No casts on titles or records remain in the rule registry, query engine, library cache, filter readiness or media procedures.
- **TR3** (D2) Every rule is still described to the client with the same content types as before.

### Expected end state

- `grep -n " as " server/modules/media/{ruleRegistry,mediaQueryEngine,libraryCache,media.procedures,filterReadiness}.ts | grep -v "as const"` finds only `libraryCache.ts`'s two `p.type as MetadataProviderType`.
- Tests that build normalised titles give `contentType`.

### Tests to keep

- `mediaUrlParameters.test.ts` and `rules.integration.test.ts` guard TR3. Their pinned side is unchanged, and their side under test is `describeRule` over every entry.
- `ruleScope.test.ts` walks `RuleKeys`. A key can't be offered when:
  - fewer descriptors come back than `Object.keys(entry).length`; or
  - no content type `c` of its descriptors has an offered supplier for `getRule(key, c)`, which is checked with a guard.

  The change from "any rule" to "any content type" is intended: a key is served while any of its content types is.
- `ruleRegistry.test.ts`:
  - `:107-108` and the union line at `:465` are deleted with that behaviour.
  - `:61-72` is deleted, because `RuleEntry` rules out two rules for one content type.
  - `:82` and `:576-577` pass a content type.
  - `:75` and `:578` walk `RuleKeys` with `getRule`.
  - `:766` uses the ruleScope count.
  - `:783` reads `describeRule(MEDIA_RULES.year, …)[0]`.

### Docs and conventions

- `GLOSSARY.md`: the MediaRule entry drops `contentTypes` and describes the two cases of a rule entry. The MediaItem entry is derived from `MediaItemOf` and names the tag.
- `docs/architecture/enrichment-field-completeness.md` and `media-query-engine.md`: the registry's shape and its compile check.

### Out of scope

- Casts elsewhere, which the no-casts lint decision covers.
- `ALL_RULES` in `MediaFilterBar.stories.tsx`, which the test-data work replaces.

### Open questions

None.

## Outcome

Converged after 4 hazard rounds: blockers and majors went 6, 3, 1, then 0. The minors are applied in Draft 5. Nits left standing: none. A closure check follows.

## Closure check

Checked `## Final spec` against Draft 1's problem statement, `docs/north-star/purpose.md` and `README.md`, `~/.claude/code-rules.md` and design D2 (AC 5–6).

1. **Does building it close the problem?** Yes. T1 types each copy's title by its content type. T2's entry holds a rule's content types once and types its readers by them. T3 looks rules up with no cast. T5 removes the casts at `libraryCache.ts:212,291` and `media.procedures.ts:43,53,54,62`. T6 proves AC 6 with CR15 matchers. `filterReadiness.ts` holds no title or record cast today. The grep in Expected end state covers every file the problem names.
2. **Does anything reverse what the problem relies on?** No. TR3 keeps the client's descriptor and its `contentTypes`: one `both` descriptor with `['movie', 'series']`, and one descriptor for each filled per-type case, as today.
3. **Does anything move away from a target statement?** No. The entry shape serves belief 8 ("Each idea has one name and one way of working") and CR1, CR3, CR4 and CR12. The tag on the title serves CR5. Reading copies as a list of lists keeps the constraint "Warden stays fast and light at any library size".

Faithfulness to the drafts. The decisions from rounds 1–4 (H1–H31, OE1–OE2) all carry into the Final spec, except for these gaps:

1. **The hand-off to the test-data spec was dropped.** Draft 2 T5 said of `SonarrSeries.sortTitle?`: "The test-data work turns that interface into a schema; this field is part of that schema." The Final spec cut that sentence. Round 2 and round 3 each noted under Fractures that the two specs must agree that `NormalizedMovie` and `NormalizedSeries` carry the `contentType` literal tag and the catalog-record schemas do not. `290-295-spec-test-data.md:55,270` turns `NormalizedMovie`, `NormalizedSeries` and the reply interfaces into `z.infer` schemas, and it mentions neither the tag nor `sortTitle` (`grep -n "sortTitle\|contentType" 290-295-spec-test-data.md` finds no such line). If that work builds after this one and rebuilds the types from schemas without them, T1's tag is lost and T6's proofs fail. The `sortTitle` destructure in `media.procedures.ts` would also stop compiling. The Final spec should state both as constraints on the D5 schemas, and the test-data spec should name them.
2. **The docs list misses docs that the change makes wrong.** (a) `docs/architecture/provider-roles-and-identity.md:244-245` documents `suppliersOf(rule, contentType?)` with an optional content type, but T4 makes it required. CLAUDE.md requires a grep of `docs/` for every changed path, and `ruleRegistry.ts` is cited by `warden-core-model.md`, `media-enrichment-eav-model.md`, `filter-readiness.md`, `media-providers.md`, `provider-roles-and-identity.md` and `server-architecture.md`. (b) The `GLOSSARY.md:71` MediaRule entry needs more than dropping `contentTypes`. It says `MediaRule` "pairs a `predicate`", but `predicate`, `numberOf` and `readOptions` move to `RuleOf<K, C>` (T2). It also says the registry "intentionally reuses keys … across movie/series", where there is now one entry per key. And it names `OptionReader`, whose fate no draft states (round 2 Out of scope). The Docs section should name `provider-roles-and-identity.md`, and say the GLOSSARY entry is rewritten around `MediaRule`, `RuleOf`, `RuleEntry` and `OptionReader`.
3. **Out of scope dropped the exclusions the reviews settled.** Rounds 1–3 put these out of scope as "no worse than today". `getRule` called with a non-literal `ContentType` (`mediaQueryEngine.ts:39`, `filterReadiness.ts:132`, `automationExecutor.ts:648,687`, `mediaQueryService.ts:104,192`) returns `RuleOf<K, ContentType>`, which types a movies-only definition as taking any title. `Conditions.contentType` stays wide, so `select<C>` accepts a rule looked up for another type. The Final spec lists only "Casts elsewhere" and `ALL_RULES`. A builder or code reviewer reading only the Final spec would take these open holes against TR1's "readers receive exactly the title types" as defects of this change. They should be restored to Out of scope.

## Final spec amendments (closure check)

These amend the Final spec above, and the builder reads them with it:

1. **Hand-off to the test-data work.**
   - When the test-data work turns `NormalizedMovie`, `NormalizedSeries` and `SonarrSeries` into schemas, the schemas keep T1's `contentType` literal on the normalised titles only, and keep `sortTitle?` on `SonarrSeries`.
   - The test-data spec records the same constraint.
2. **Docs, added to Docs and conventions.**
   - `docs/architecture/provider-roles-and-identity.md:244-245`: `suppliersOf(rule, contentType)` now requires its content type.
   - Grep `docs/` for `ruleRegistry.ts`, and re-read each hit against T2–T4: `warden-core-model.md`, `media-enrichment-eav-model.md`, `filter-readiness.md`, `media-providers.md` and `server-architecture.md`.
   - `GLOSSARY.md` MediaRule:
     - `MediaRule` is the part of a rule that is the same for every content type it serves.
     - The test and readers live in `RuleOf<K, C>`.
     - Each key has one entry, with either one definition for both content types or one per content type.
     - `OptionReader` is replaced by the `readOptions` property, and the name is deleted.
3. **Out of scope, restored.**
   - `getRule` called with a non-literal `ContentType` (`mediaQueryEngine.ts:39`, `filterReadiness.ts:132`, `automationExecutor.ts:648,687`, `mediaQueryService.ts:104,192`) returns `RuleOf<K, ContentType>`.
   - `Conditions.contentType` stays wide, so `select<C>` can be given a rule looked up for another type.
   - Both are as today, and are not defects of this change. Narrowing them needs callers typed by content type, a later change.
