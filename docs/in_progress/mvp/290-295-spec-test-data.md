# Spec log: test data built from schemas (#295, root R4)

## Draft 1

### Target

- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a defect."
- Code rule CR16, as the owner sharpened it on 2026-12-14: "Every modelled shape is a Zod schema, and test data comes from it. … One factory over each schema builds fake data: the caller gives only the fields its outcome depends on, and gets the full shape back, with realistic defaults where the faking library's defaults are not. Every test, fixture, story and mock handler builds data through these factories … The app need not parse with the schema for this to hold."
- CR2 (derived types).

### Problem statement

Test data has no single source:
- Contract shapes have schemas, but nothing generates data from them.
- Table rows are typed only by Drizzle.
- Service replies are hand-written interfaces with no schema.

So tests, fixtures, MSW handlers and stories write full object literals, and each shape change edits every copy. In #293, test-side files took 772 added lines against 406 in production code, mostly rewriting literals whose shape didn't matter to the test.

It is fixed when:
- every shape a test, fixture, story or mock handler builds is a Zod schema with its type inferred from it;
- one generator turns any schema into a factory;
- every one of those files builds its data through factories, giving only what its outcome depends on;
- adding a field to a schema needs no test edits outside the tests that give that field.

### Design

`docs/in_progress/mvp/290-295-design.md`, item D5 and acceptance criteria 9–13.

### Decisions

- **F1 The generator.** `factoryOf` in the new file `tests/factories/factoryOf.ts`.
  - **Definition:** "Turns a Zod schema into a factory for fake values of its output type." It owns no data.
  - **Input:** a schema, and optionally realistic defaults: a function returning some of the shape's fields, for fields where faker's choice is unrealistic.
  - **Output:** a factory. Called with the fields the caller gives (any depth of nested objects), it returns the full output type of the schema.
  - **Order of values:** fake values from zod-schema-faker, then the realistic defaults, then the given fields.
  - **Merging:** objects merge field by field. Arrays, dates and other values are replaced whole.
  - **Validity:** the result is parsed with the schema, and a value that doesn't fit throws, naming the schema's path. A given field can't silently make a shape the app would never see.
  - **Discriminated unions:** when the given fields include the discriminator, the matching option is faked. Otherwise an option is picked at random.
  - **Input vs output:** zod-schema-faker returns the schema's input type. The factory decodes it, so codecs and transforms (CR14) hand back what the app holds.
  - It interacts with zod-schema-faker, @faker-js/faker and the schema.
- **F2 Ids and seeding.**
  - `nextId()` in `factoryOf.ts` gives sequential ids, starting at 1 in each test.
  - Realistic defaults use it for id fields, so two built values never collide by chance.
  - The server and client vitest setup files call `resetFakes()` in `beforeEach`. It seeds faker with a fixed number and resets `nextId`, so a test's data is the same on every run and in any order.
  - Ladle seeds once at load in `.ladle/components.tsx`.
- **F3 Where each schema lives.**
  - **Table rows:** `server/database/tableSchemas.ts` (new) derives a select schema and an insert schema per table with drizzle-zod. The Drizzle table stays the source (CR2). Insert schemas are for seeding a database, select schemas for building rows the code reads.
  - **Service replies:** one leaf module per service in `server/modules/providers/connections/replies/` (`radarr.ts`, `sonarr.ts`, `plex.ts`, `jellyfin.ts`, `tautulli.ts`, `seerr.ts`, `tmdb.ts`, `tvmaze.ts`, `omdb.ts`), importing only Zod.
    - Each reply interface in the provider files becomes `z.infer` of its schema.
    - The provider files import the types from there, and the app does not parse with them.
    - Each schema covers the fields Warden reads. Its object schemas are loose (`z.looseObject`), so a real reply's extra fields still fit.
  - **Contract data:** the existing `contract/` schemas.
  - **App config:** the schema in `server/kernel/config.ts`.
  - **Any other shape a test builds data for:** its interface becomes a schema with `z.infer` in the file that defines it today, for example `MovieCatalogRecord`, `ReportedFacts`, `NormalizedMovie` and `NormalizedSeries`.
    - A file the client also compiles must not import server modules for this. If a shape's file would, the builder stops and reports it.
- **F4 Factories.** `tests/factories/` holds one module per area, each exporting factories named for the shape, such as `radarrMovie`, `plexMediaItem`, `providerRow` and `managedMovie`:
  - `replies.ts`, `tables.ts`, `contract.ts`, `media.ts` and `config.ts`.
  - `tests/factories/index.ts` re-exports them.
  - `createRadarrMovie`, `createSonarrSeries` and `createMockConfig` are replaced by `radarrMovie`, `sonarrSeries` and `appConfig`. Their call sites move over.
  - `generateId`, `resetIdCounter`, `randomString`, `randomEmail`, `timestamp` and `createMockError` are deleted where the generator replaces them, and their callers move over.
  - `wait` is not test data. It moves to `tests/helpers/`.
- **F5 What counts as hand-built data.** A full object literal of a modelled shape is one that writes the shape's fields out to make a value of it. These are not hand-built:
  - an object passed to a factory as given fields;
  - a partial written for `expect.objectContaining`, or another assertion's expected value;
  - recorded replies from a real service, as files.
- **F6 Recorded Plex replies.** `tests/fixtures/plex/*.json` stay. `server/__tests__/modules/providers/plexReplies.test.ts` (new) parses each recording with its reply schema and must pass. This keeps the schemas true to a real Plex server, since the app does not parse.
- **F7 Order of work.** Each step is its own commit, and all tests pass after each:
  1. The generator (test-first).
  2. Schemas: tables, replies, other shapes. The type check proves each inferred type matches what the code used before.
  3. Factories.
  4. MSW handlers.
  5. Fixtures and stories.
  6. Tests, area by area.
  - Test cases are never removed: the commit-msg hook refuses it.

### Key files

| File | Role |
|---|---|
| `tests/factories/factoryOf.ts` | **new**. F1, F2. |
| `tests/factories/{replies,tables,contract,media,config}.ts` | **new**. F4. |
| `tests/factories/index.ts` | modified. Re-exports, and the hand-built helpers are deleted. |
| `tests/factories/__tests__/factoryOf.test.ts` | **new**. Runs in the server project; add `tests/factories/__tests__/**` to its include. |
| `server/database/tableSchemas.ts` | **new**. drizzle-zod schemas. |
| `server/modules/providers/connections/replies/*.ts` | **new**. Reply schemas. |
| `server/modules/providers/connections/*Provider.ts` | modified. Types come from the reply schemas. |
| `tests/setup/vitest.ts`, `tests/setup/vitest.server.ts`, `.ladle/components.tsx` | modified. Seeding. |
| `tests/mocks/handlers/*.ts`, `tests/mocks/stories.ts`, `tests/fixtures/*.ts`, `**/*.stories.tsx`, `**/__tests__/**` | modified. Build through factories. |
| `server/__tests__/modules/providers/plexReplies.test.ts` | **new**. F6. |
| `package.json` | modified. Dev dependencies zod-schema-faker, @faker-js/faker and randexp. Dependency drizzle-zod. |

### Deliverables

- **TD1** (D5 → U6) One generator turns any schema into a factory. Given fields win at any depth, the full valid shape comes back, ids are unique, and data is the same on every run.
- **TD2** (D5 → U6) Every shape that tests, fixtures, stories or mock handlers build is a Zod schema with its type inferred: table rows, service replies, contract data, app config and domain records.
- **TD3** (D5 → U6) Every test, fixture, story and mock handler builds its data through factories. None writes a full literal of a modelled shape.
- **TD4** (D5 → U6) Adding a field to a schema needs no test edits outside the tests that give that field.
- **TD5** (D5) The Plex reply schemas accept every recorded Plex reply.

### Expected end state

- `tests/factories/` holds the generator and per-area factories. The hand-built helpers are gone.
- No `interface` remains for a reply shape in `server/modules/providers/connections/`.
- Every MSW handler, story and test builds data through factories.
- The proof for TD4: on a scratch branch, add a required field to the Radarr movie reply schema and to a contract schema. Run the suites, and only tests that give that field (none) need changes. The outcome is recorded in the PR.

### Tests to keep

None yet.

### Docs and conventions

- `tests/README.md`: how to build test data, with the generator, factories, seeding and what counts as hand-built (F5).
- `GLOSSARY.md`: "Factory": a function that builds a fake value of one schema from only the fields given.
- CR16 is already in the owner's code rules.

### Out of scope

- The app parsing replies with their schemas.
- A lint rule that detects hand-built literals: a lint rule sees syntax, not which shape a literal makes. U5 decides the lint rules.

### Open questions

None.

## Round 1 · Over-engineering review

| ID | Severity | Root | Finding | Value it delivers | Simpler way to the same value |
|---|---|---|---|---|---|
| O1 | minor | R4 | F3 makes every reply object schema `z.looseObject`. The app never parses, and the one parse (F6) only needs extra keys to be tolerated. A plain `z.object` already accepts and strips unknown keys. In Zod 4, `looseObject` also puts an index signature (`[x: string]: unknown`) on the inferred type. The reply types the code reads and the F7 step 2 type check ("inferred type matches what the code used before") would then differ. | Real replies with extra fields still pass the Plex recording test. | Use plain `z.object` and no strict mode. The recording test still passes, and the inferred types stay exact. |
| O2 | minor | R4 | F3 derives both a select and an insert schema for every table. Factories exist to build values the code reads or seeds, but the spec never says which tests need which. Insert schemas may serve few or no tests. | Table rows, and a way to seed a database. | Derive a select schema for every table, and an insert schema only when a test or fixture seeds that table. Add it when the first caller needs it. |
| O3 | minor | R4 | F3/F4 create nine reply modules (including `omdb`, `tvmaze` and `tmdb`) and five factory modules plus an `index.ts` re-export. Reply modules are justified by the client-compile constraint (the existing comment in `tests/factories/index.ts:5-8`), but only for services whose tests, handlers or stories build data. The `index.ts` re-export is a second path to the same factory. | Leaf modules that keep the server graph out of the client program. | Create a reply module only when a handler, test or story builds that service's data. Drop `index.ts` and import from the area module (the 51 importers move over anyway under F4). |
| O4 | minor | R4 | F1 specifies discriminated-union handling (a given discriminator picks the option, otherwise random). The spec names no modelled shape that is a union. A random pick also makes a test's value depend on the seed, which is the fragility CR16 and the design's "seeded data shifts" event warn about. | Faking a union schema. | Leave union handling to zod-schema-faker's own behaviour. Add the discriminator rule only when a real schema needs it, driven by that test. |
| O5 | nit | R4 | F2 has two determinism mechanisms (faker seed and `nextId` reset) and a `resetFakes()` in two setup files. | Same data every run, and unique ids. | None needed. The two are different jobs, and the cost is small. |
| O6 | nit | R4 | The TD4 proof (a scratch branch adding a required field to two schemas, recorded in the PR) is a one-off manual step. It is a useful check once but the "only tests that give that field (none) need changes" outcome is not a repeatable test. | Evidence that the factories do what the design claims. | Keep it, but as a PR note only. Do not make it a deliverable the builder has to maintain. |

Design check: none of the findings says the design is wrong. D5 and CR16 as written require the schemas, the factories and the Plex recording test, so those are not excess. No target statement is contradicted by any remedy above. No target question.

Fractures noticed: none that this change builds on. `tests/factories/index.ts:60-81` (`createMockConfig` returns `Record<string, unknown>`) restates the config shape and is replaced by `appConfig` under F4.

## Round 1 · Hazard review

Reviewed Draft 1 against `docs/north-star/purpose.md` (belief 8), CR1, CR2, CR7, CR16 and the design (D5, AC 9–13). Library claims were proven in a scratch install of zod 4.3.6, zod-schema-faker 3.0.1, @faker-js/faker 10.6.0, drizzle-zod 0.8.3 and drizzle-orm 0.44.7. The scripts are in `/tmp/claude-1000/s/716066475408/scratchpad/zf/t1.ts` to `t8.ts`.

Library claims confirmed: `zod-schema-faker/v4` exports `fake`, `seed`, `setFaker` and `custom`, and `fake` returns `z.input`. Its README marks `.refine` ❌ and `.codec` 🚧. `z.looseObject` fakes without extra keys. Discriminated unions pick a random option. Seeded output is repeatable. 2,000 `ManagedMovie`s faked and parsed take about 120 ms. Importing faker costs about 110 ms per test file.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H1 | blocker | R4: "every one of those files builds its data through factories, giving only what its outcome depends on" | yes | yes | `appConfig` can silently point a test at the owner's real database. zod-schema-faker leaves a `.default()` field out about half the time, and decoding then fills in the schema default. `DB_PATH`'s default is `./config/db/warden.db`. The other seeds give a lorem-ipsum path, which creates a stray SQLite file in the repo. The existing callers pass `DB_PATH: ':memory:'` only because `createMockConfig` lacked a safe default. F5 and CR16 tell the builder to drop every field the outcome doesn't depend on, and `DB_PATH` is such a field. The 39 migrated call sites would then run `loadConfig()` and `initializeDatabase()` against `config/db/`, which CLAUDE.md forbids ("never against `config/db/`, which holds real provider config"). | Scratch `t3.ts`: `z.string().default('./config/db/warden.db')` faked and parsed over seeds 0–19 gives `./config/db/warden.db` 11 times and lorem 9 times. `server/kernel/config.ts:7,24`. `tests/factories/index.ts:70`: `DB_PATH: ':memory:'`. `server/__tests__/integration/providers.types.integration.test.ts:21-30` writes the config to `process.env`, then calls `loadConfig()` and `initializeDatabase`. | F4 states `appConfig`'s fixed defaults: `DB_PATH: ':memory:'`, `NODE_ENV: 'test'`, `LOG_LEVEL: 'error'`, `DB_LOGGING: false`, `BYPASS_AUTH: false`. These are realistic defaults that no seed can override. Add a `factoryOf`/`appConfig` test that proves `DB_PATH` is `:memory:` whatever the seed. |
| H2 | major | R4: "one generator turns any schema into a factory" | yes | yes | F1's validity step can't be built for schemas whose output differs from their input. F1 merges the given fields into the *decoded output*, then "the result is parsed with the schema". `parse` takes the input. For `AppConfig`, `DB_LOGGING`, `TRUST_PROXY` and `BYPASS_AUTH` are `string → boolean` transforms, so every `appConfig()` would throw. Zod 4 has no generic way to check a value against a schema's output. `z.encode` works only for codecs and throws on one-way transforms. Codecs fail earlier, at decode: zod-schema-faker fakes a codec's input as random text (README `.codec 🚧`). | Scratch `t2.ts`: `cfg.safeParse({ DB_LOGGING: true }).success` is `false`. A `z.codec(z.string().trim().min(1), z.number(), …)` fakes to `"Succedo convoco…"` and doesn't parse. `server/kernel/config.ts:24-33,47-50`, and `configSchema` isn't exported (`:9`). Codecs: `src/lib/mediaUrl.ts:28,40`. | Say what validity means when input ≠ output. One option: merge the given fields, then check each given leaf against its own field schema's output. Another: restrict factories to schemas whose output parses unchanged, and fake the config through its input (env strings), since that is what the callers write to `process.env`. Say that a codec or `z.custom` schema gets a faker registered with zod-schema-faker's `custom()`. |
| H3 | major | R4: "every … story and mock handler builds its data through factories" | yes | yes | The single barrel `tests/factories/index.ts` puts server-only modules in client and browser programs. `config.ts` → `server/kernel/config.ts` → `logger.ts` loads winston and `winston-daily-rotate-file`, plus `node:path`. A value schema for `MovieCatalogRecord` has to import `ReportedFactsSchema` through `server/modules/providers/index.ts`, because the depcruise rule `no-module-internal-reach-in` forbids a deep import. That pulls in the whole providers graph. Client tests and Ladle load every MSW handler through `tests/mocks/server` and `tests/mocks/browser`. Once a handler imports the barrel, Ladle's Vite browser bundle includes winston, and the client type check (target es5) compiles server code. Stories have the same problem, and a written rule forbids them importing `tests/` at all. F3's guard ("the builder stops") covers only the files that define shapes. The factory modules that import them are not covered. | `tests/factories/index.ts:5-7` (the existing warning: "compiled by the client tsconfig too … would pull the whole server graph into that program"). `tests/mocks/stories.ts:58-61` ("Stories live under `src/`, which the Next build type-checks without `tests/`, so a story names its mocks rather than importing them"). `.ladle/config.mjs:9` (uses the vitest Vite config). `server/kernel/logger.ts:1-2`. `server/modules/media/movie.ts:1`. `.dependency-cruiser.cjs:106-113`. `tsconfig.json:3` (`"target": "es5"`). `server/kernel/cache.ts:43` (iterates a `Set`, which fails TS2802 under es5). 27 `src` files import `@tests/mocks/server`. | Split the factories by who may load them. One client-safe entry holds the answer and contract factories, whose schemas import only Zod. A server-only entry holds tables, config and domain records. Handlers, `tests/mocks/stories.ts` and stories may import only the client-safe entry. State how a story reaches factories: either lift the `stories.ts:58-61` rule for that entry and confirm `next build` still type-checks, or keep the rule and have stories receive factory-built data through named mock sets. Add a check that the client-safe entry imports nothing under `server/` except the answer-schema folder. |
| H4 | major | R4: TD1 "ids are unique, and data is the same on every run" | yes | yes | F2 seeds and resets only in `beforeEach`, so data built anywhere else misses it. **(a) Unseeded.** Module-scope data in test files, handler modules and `tests/mocks/stories.ts` is built at import. Imports are hoisted above the setup file's `beforeEach` and above any `seed()` call in `.ladle/components.tsx`. So that data comes from an unseeded faker and changes on every run. **(b) Id clashes.** `beforeAll` data takes ids 1…n, then `beforeEach` resets `nextId` to 1. A test's own insert then reuses id 1, and the primary key clashes, or two copies share an id in one answer. **(c) Data that changes between requests.** A handler that calls a factory inside its resolver returns new ids and values on every request. A test that lists and then acts by id, or that SWR revalidates, sees the data change under it. | `tests/setup/vitest.server.ts:2` (static import of `../mocks/server`, which loads every handler before any hook). `.ladle/components.tsx:5-6` (imports `stories`, whose `LARGE_MOVIES` is built at module scope, `stories.ts:14`). 40 test files use `beforeAll`, for example `providers.types.integration.test.ts:20`. 34 test files declare module-level data constants. `tests/mocks/handlers/radarr.ts:6-24` builds its answer inside the resolver. | F2 says: (1) `resetFakes()` also runs at the top level of each setup file and of `.ladle/components.tsx`, before any import that builds data. The data-building modules must be imported after it. (2) `nextId` is not reset between tests (it only grows per file), or ids built outside a test come from a separate range. (3) A handler's default data is built once at module scope, not per request. A test that needs other data replaces the handler with `server.use`. |
| H5 | major | R4: "every shape … is a Zod schema with its type inferred from it"; AC9 | yes | yes | drizzle-zod's derived schemas don't match the Drizzle types for this repo's columns. Custom columns (`createdAt`, `updatedAt`, `ranAt` and `bit`) become `z.any()` at runtime, but `ZodDate` in the types. Faked rows leave them out, so `row.createdAt.toISOString()` throws. Faked dates fall around the year −271759. `$type<AutomationStatus>()` and `$type<ContentType>()` become `z.string()`, which infers `string`. A factory row then isn't assignable to `Automation` without a cast (CR7), and it holds a lorem status. Nullable foreign keys fake to random integers about half the time, which breaks foreign keys on insert. Text columns holding a closed set (`type`, `role`, `kind`, `status`) fake to lorem. | Scratch `t1.ts`: the column types print as `createdAt any`, `b nullable any` and `status string`. The faked row has no `createdAt` key. Scratch `t6.ts`: refinements work: `createSelectSchema(t, { status: z.enum(...), createdAt: z.date() })` parses, and `createdAt` fakes to `-271759-12-05`. `server/database/columns/datetime.ts:5`, `bit.ts:4`. `server/database/schema.ts:75,180,207,238,261`. | F3: `tableSchemas.ts` passes drizzle-zod refinements for every custom column (`z.date()` for datetime, `z.boolean()` for bit). For every `$type<>` column it reads the contract's schema (`ContentTypeSchema`, the automation status schema), so the set isn't stated twice (CR1). Add one type test per table: the select schema's inferred type equals `$inferSelect` (CR15). F4: realistic defaults for table rows give recent dates, leave nullable foreign keys null, and fill provider `type` from `MetadataProviderType`. |
| H6 | major | R4: "adding a field to a schema needs no test edits outside the tests that give that field"; TD3, TD4 | yes | yes | The TD4 proof passes whether or not the hand-built data was replaced. The app doesn't parse answers, and MSW handlers send untyped JSON (`HttpResponse.json([...])`). A handler that still writes a full Radarr literal fails no test and no type check when a required field is added. TD3 has no done-check at all, and the lint rule is out of scope. 250 test files (94 with object literals carrying id or title fields), 50 stories and 16 handlers could end with an unknown number unconverted, and the proof would still pass. | `tests/mocks/handlers/radarr.ts:11-23` (untyped literal). The spec's Expected end state ("Run the suites, and only tests that give that field (none) need changes"). `find src server -path "*__tests__*" -name "*.test.ts*" \| wc -l` gives 250. The design's Out of scope says the app parses no answers. | Make literals visible to the type checker: each handler types its body with the answer type (`HttpResponse.json<RadarrMovie[]>`) or builds it through the factory. Redefine the proof: on a scratch branch, add one required field to **every** object schema (tables, answers, contract, config, domain records), then run the type check and every suite. Every error or failure outside a test that gives that field is a hand-built literal, and the count must be zero. Record the count in the PR. |
| H7 | major (`design`) | R4 | yes | no | The plan's name for what a service sends back, "reply", is a second name for something the codebase already calls an "answer". The new names are the `replies/` directory, "reply schema" and `plexReplies.test.ts`. Belief 8: "Each idea has one name … in … how services are reached." **Definition:** `replies/<service>.ts` is "the Zod schemas of what a service answers to the calls Warden makes; owns no data". **Interacts with:** the provider connections, `tests/factories`, and the Plex recordings test. The design introduced the word ("Service replies", D5). | `grep -ohiwE "repl(y\|ies)\|answers?" server/modules/providers/connections/*.ts`: 42 "answer", 4 "answers", 0 "reply". GLOSSARY.md:22,27 (`ErrorAnswer`, `NoAnswerInTime`, "its answer is read once"). North star belief 6: "A successful answer from a service". | Use the existing word: `connections/answers/`, "answer schema", `plexAnswers.test.ts`, and the same wording in `tests/README.md`. |
| H8 | major | R4 | yes | no | GLOSSARY.md would define "Factory" as a test-data builder, but "factory" already means something else in production code. `ProviderFactory` builds provider connections from rows, and `CatalogRefreshJobFactory` and `EnrichmentJobFactory` build jobs. One word would name two ideas (belief 8). **Definitions:** `factoryOf`: "turns a Zod schema into a function that builds fake values of its output type; owns no data". A factory such as `radarrMovie`: "builds one fake value of its schema from only the fields given; owns no data". **Interacts with:** zod-schema-faker, faker, `nextId`, every test, handler and story. The bare factory names (`radarrMovie`, `managedMovie`, `appConfig`) clash with nothing (grep: 0 hits). | `grep -rhoE "\b\w*[Ff]actor(y\|ies)\w*\b" server src contract`: `providerFactory` 83, `ProviderFactory` 30, `IProviderFactory` 21, `enrichmentJobFactory` 17, `catalogRefreshJobFactory` 16, and others. GLOSSARY.md:143 already lists `CatalogRefreshJobFactory`. | Make the glossary term qualified and unique, such as **Test-data factory** ("builds a fake value of one schema from only the fields given; test code only"). Say it is distinct from the provider and job factories. `factoryOf` may stay if its doc comment uses the qualified term. |
| H9 | minor | R4: TD1 "data is the same on every run" | yes | no | F2 says `resetFakes()` "seeds faker". zod-schema-faker draws regex-constrained strings through randexp, which faker's seed doesn't control. A builder who calls `faker.seed(n)` gets regex fields (and email or uuid formats) that differ on every run, silently. Only the library's own `seed(n)` seeds both. | Scratch `t8.ts`: after `faker.seed(5)` twice, the numbers and lorem match but the regex field differs (`rcorhndw220` vs `cwtzhhmc092`). Scratch `t7.ts`: after zod-schema-faker's `seed(5)` twice, everything matches, and `faker.seed(5)` gives a different value than `seed(5)`. | F2: `resetFakes()` calls zod-schema-faker's `seed(FIXED)` after `setFaker(faker)`, not `faker.seed`. Add a `factoryOf` test that builds a regex-constrained field twice under one seed. |
| H10 | minor | R4: "one generator turns any schema into a factory" | yes | no | zod-schema-faker ignores `.refine`. A factory over a refined schema throws on F1's validity parse, or not, depending on the seed. A schema change elsewhere shifts the stream, and an unrelated test starts throwing. That breaks TD4 for a reason that is the factory's fault, not the test's. Examples: `CreateAutomationInputSchema` needs an `include` query, and `role` fakes at random. `ProviderPatchSchema` has a refine, and so does `MintedIdListSchema`. | The README's Unsupported list for v4: `.refine ❌`. Scratch `t2.ts`: `z.object({a}).refine(a > 1e12)` fakes `6691639102208919`, which passes this seed only by luck. Scratch `t5.ts`: adding one field changes the next field's faked value. `contract/automations.ts:50`, `contract/providers.ts:96`, `contract/schemas.ts:66`. | F1: a factory over a refined schema must give realistic defaults that satisfy the refine, and its factory test proves it across several seeds. |
| H11 | minor | R4: "every shape … with its type inferred from it" | yes | no | F7 step 2 claims the type check proves each inferred type matches what the code used before. With `z.looseObject`, the inferred type gains `[k: string]: unknown`. A field the schema leaves out then reads as `unknown` instead of failing to compile, so a dropped field passes the check. `keyof` of a loose type becomes `string`. | `server/modules/providers/connections/radarrProvider.ts:29-76` (a closed type today). `tmdbProvider.ts:82` (`Record<number, keyof TmdbStreamingServices>`). | Step 2: before deleting each interface, a temporary type test checks that the inferred type, without its index signature, equals the old interface. Shapes Warden doesn't receive from a service (`TmdbStreamingServices`, the `*Enriched` types) use `z.object`, not loose. |
| H12 | minor | R4 | yes | no | For a discriminated union, F1 returns "the full output type of the schema". A test that gives `ruleKey: 'year'` gets back `Filter`, not the year filter, so it has to narrow before passing the value on, and a builder may cast (CR7). F1 also doesn't say whether matching by discriminator happens at nested depth. Merging a nested partial into a randomly picked option of another case gives a mixed object that fails validity. | `contract/schemas.ts:235` (`FilterSchema`, discriminated on `ruleKey`, 20+ options). `contract/providers.ts:16`. | F1: when the given fields hold the discriminator, the return type narrows to that option. Matching by discriminator applies at every depth where a union-typed field is given as an object. |
| H13 | minor | R4 | yes | no | F5 doesn't classify copies of fixed reference data. The typed-rules spec hands one over to this work: "The client's copy of the rule list in `MediaFilterBar.stories.tsx`, which the test-data work replaces". This spec never mentions it. A faked rule list would hold random keys and render nonsense. The `PINNED_MEDIA_URL_PARAMETERS` list is a pinned expectation, not test data, but F5's wording ("assertion's expected value") doesn't clearly cover a shared fixture. | `docs/in_progress/mvp/290-295-spec-typed-rules.md:90`. `src/components/MediaFilterBar/MediaFilterBar.stories.tsx:116`. `tests/fixtures/mediaUrlParameters.ts:7`. | F5: a copy of a fixed list the app defines is read from its source, or served by the mock, never faked or retyped. A pinned compatibility list is an expected value. Name `MediaFilterBar.stories.tsx`'s `ALL_RULES` as a deliverable. |
| H14 | minor | R4 | yes | no | `tests/factories/**` isn't in `forceRerunTriggers`. Once handlers build their data through factories, a change to a factory changes what every client test receives. The pre-push `vitest run --changed` reruns only tests that import the factory directly, so the push gate silently misses broken client tests, and only CI catches them. | `vitest.config.ts:12-17`. The comment there explains why `tests/mocks/**` is already listed. | Key files: add `'**/tests/factories/**'` to `forceRerunTriggers`. |
| H15 | minor | R4 | yes | no | F3 gives every table a select schema and an insert schema, but F4 names one factory per shape (`providerRow`). The name doesn't follow the table (`metadataProviders`) or its type (`RawMetadataProvider`), and no insert-factory name is given. With 17 tables and inconsistent row-type names, the builder must invent a convention mid-build. | `server/database/schema.ts:96-104,216-222,247-248` (`User`, `RawMetadataProvider`, `AutomationQueryRow`, `Automation`, `AutomationRun`). `grep -c "sqliteTable(" server/database/schema.ts` gives 17. | F4: state the rule, for example `<table>Row` for the select factory and `new<Table>Row` for the insert factory, named from the table variable. |
| H16 | nit | R4 | yes | no | `resetFakes` doesn't reset any fakes. It seeds the generator and restarts the id sequence, so `seedFakes` would fit better. F1 says the generator "owns no data", but `factoryOf.ts` also holds the `nextId` counter, which is state. **Definitions:** `nextId`: "the next id in the current sequence; owns the counter". `resetFakes`: "restarts the seeded fake-data sequence and the id counter". `tableSchemas.ts`: "derives select and insert schemas from each Drizzle table; owns no facts". These names pass (grep: 0 existing uses). | Spec F1, F2. | Rename to `seedFakes`, or keep the name and state in F2 that the module owns the id counter. |
| H17 | nit | R4 | yes | no | "No `interface` remains for a reply shape" is unclear for derived or generic types in the same files: `TmdbMovieEnriched`, `TmdbStreamingServices`, `TautulliResponse<T>`, `FailureDetails`, `ProviderConfig`. | `server/modules/providers/connections/tmdbProvider.ts:28-75`, `tautulliProvider.ts:40`, `providerCallFailure.ts:10`. | List which interfaces are answer shapes, and say that a generic envelope becomes a schema function. |

### Out of scope

- The app parsing answers with their schemas, as the design says. Until it does, H6's type-visible handlers are the only check that keeps the answer schemas true, apart from Plex (F6).
- The Ladle visuals of faked lorem titles and 16-digit years. That's realistic-defaults detail for the builder.
- Paged-read tests need page size + 1 items (`290-295-spec-paged-read.md`, H4). At 500 items they're cheap with the generator (about 30 ms).

### Fractures noticed

- `contract/media.ts:105-118`: `ManagedMovieSchema` ("One movie as Radarr describes it") repeats fields of `RadarrMovie` (`server/modules/providers/connections/radarrProvider.ts:29`). Once both are Zod, one could derive from the other, but the contract may not import `server/`.
- `server/database/schema.ts:102-112`: the hand-written `MetadataProvider` repeats the `metadataProviders` columns, which departs from CR2.
- `server/database/schema.ts:207,238,239`: closed sets are typed `string` with a comment (`// 'include' | 'exclude'`, `// 'success' | 'error' | 'skipped'`), while `:180` and `:261` use `$type<>`. That is two ways of typing one kind of column (CR6).
- `tests/factories/index.ts:56-80`: `createMockConfig` repeats the config keys by hand, and returns `Record<string, unknown>`.

### Target questions

None. CR16 and belief 8 settle every point raised.

## Round 1 · Proof

The hazard reviewer's scratch scripts (`/tmp/claude-1000/s/716066475408/scratchpad/zf/t1.ts`–`t8.ts`) ran against the exact library versions and are the proof for H1, H2, H5, H9 and H10. The rest are proven by reading the cited lines:
- **H1** holds (`t3.ts`): a defaulted field is left out on 9 of 20 seeds, and the real default `./config/db/warden.db` fills it.
- **H2** holds (`t2.ts`): a decoded config does not parse again, and a codec fakes undecodable text.
- **H3** holds:
  - `tests/factories/index.ts:5-7`;
  - `tests/mocks/stories.ts:58-61`;
  - `server/kernel/logger.ts:1-2` (winston);
  - root `tsconfig.json` targets es5 and maps `@tests/*`. So a story importing a module that pulls in Zod alone compiles, but one that pulls in the server graph does not.
  - The depcruise rule `no-module-internal-reach-in` applies only `from: ^server/modules/`, so `tests/` may import a leaf under `server/modules/providers/connections/answers/`.
- **H4** holds:
  - `tests/setup/vitest.server.ts:2` imports the handlers before any hook;
  - `.ladle/components.tsx:4-5` imports `stories` (module-scope data) before any statement.
  - ES modules evaluate in import order, so a seeding module imported first runs before the handler modules.
- **H5** holds (`t1.ts`, `t6.ts`): custom columns become `z.any()`, `$type<>` becomes `z.string()`, and refinements fix both.
- **H6** holds: `tests/mocks/handlers/radarr.ts:11-23` sends an untyped literal.
- **H7** holds: `grep` finds 42 uses of "answer" and none of "reply" in `connections/`, and belief 6 says "answer".
- **H8** holds: `GLOSSARY.md:143` lists `CatalogRefreshJobFactory`, and `ProviderFactory` has 30 uses.
- **H9** holds (`t7.ts`, `t8.ts`): `faker.seed` leaves randexp unseeded, while zod-schema-faker's `seed()` seeds both.
- **H10** holds (`t2.ts`, `t5.ts`).
- **H12 vs O4:** the two reviewers pull opposite ways on union handling. The least-friction answer for root R4 is to keep union logic out of the generator: tests build a union's option from that option's own schema, which narrows the type and needs no seed luck.
- **O6 vs H6:** H6's stronger proof wins, because the weak one passes vacuously (proven above). It is recorded as a PR note, not maintained.

## Draft 2

### Responses to round 1

| Finding | Response |
|---|---|
| H1 | Handled. F4 fixes the config factory's safe defaults, and a test proves `DB_PATH` is `:memory:` on every seed. |
| H2 | Handled. F1 drops the after-merge parse. An output factory decodes a faked input, then merges the given fields, which the type checker checks. An input factory (`as: 'input'`) serves data the code under test parses itself, such as environment and request bodies. Codec and `z.custom` schemas register a faker through zod-schema-faker's `custom()`. |
| H3 | Handled. F4 splits the factories into a client-safe entry and a server entry, and the story rule is lifted for the client-safe entry only. |
| H4 | Handled. F2 seeds through a first import, keeps one id sequence per test file, and has handlers build default data once. |
| H5 | Handled. F3 refines custom and `$type<>` columns from the contract's schemas, and adds a type test per table. |
| H6 | Handled. Handlers type their answer bodies. The TD4 proof covers one schema of each kind, and Expected end state gives a done-check for TD3. |
| H7 | Handled. "Answer" replaces "reply" throughout: `connections/answers/`, "answer schema", `plexAnswers.test.ts`. |
| H8 | Handled. The glossary term is "Test-data factory". |
| H9 | Handled. Seeding uses zod-schema-faker's `seed()`. |
| H10 | Handled. A refined schema's factory gives defaults that meet the refine, tested over several seeds. |
| H11, O1 | Handled. Plain `z.object`. A temporary type test checks each inferred type against the interface it replaces. |
| H12, O4 | Handled by Proof H12 vs O4: no union logic in the generator. A test builds the option it needs from that option's schema. |
| H13 | Handled. F5 covers copies of fixed app data. The rule list in `MediaFilterBar.stories.tsx` becomes a pinned fixture that a server test checks against the registry. |
| H14 | Handled. `forceRerunTriggers` gains `**/tests/factories/**`. |
| H15, O2 | Handled. F4 names the table factories. Insert schemas are added only when a test seeds that table. |
| H16 | Handled. Renamed `seedFakes`, and F2 says the module owns the id counter. |
| H17 | Handled. F3 lists what counts as an answer shape. |
| O3 | Handled. An answer module exists only for a service whose answers a test, handler or story builds. There is no single barrel. |
| O5 | Kept. Seed and id counter are different jobs. |
| O6 | Superseded by H6. |

### Decisions

- **F1 The generator.** `factoryOf` in `tests/factories/factoryOf.ts`.
  - **Definition:** "Turns a Zod schema into a test-data factory: a function that builds fake values of the schema from only the fields given." It owns no data.
  - `factoryOf(schema, defaults?)` returns `(given?: DeepPartial<z.output<S>>) => z.output<S>`:
    1. Fake the schema's input with zod-schema-faker.
    2. Decode it with the schema.
    3. Merge the realistic `defaults()`, then the given fields.
  - `factoryOf(schema, defaults?, { as: 'input' })` returns `z.input<S>` the same way, without decoding. It is for data the code under test parses itself: environment variables, request bodies.
  - **Merging:** objects merge field by field. Arrays, dates and every other value are replaced whole.
  - **No validity parse after the merge:** the type checker checks the given fields. A test may build a value that breaks a refinement on purpose.
  - **Codecs and `z.custom`:** these register a faker once with zod-schema-faker's `custom()`, in `factoryOf.ts`, so they decode.
  - **Unions:** no special handling. A test that needs one option of a union uses a factory over that option's schema.
  - **Refined schemas:** a factory over one gives defaults that meet the refinement. Its test builds it under at least five seeds.
- **F2 Seeding and ids.** In `tests/factories/seed.ts`:
  - **`seedFakes()`:** "Restarts the seeded fake-data stream". It calls `setFaker(faker)` and zod-schema-faker's `seed(FAKE_SEED)`, which seeds faker and randexp together.
  - **`nextId()`:** "The next id in this test file's one sequence". The module owns that counter. It is never reset during a file, so ids built at module scope, in `beforeAll` and in a test never collide.
  - **Seeding before data is built:** the module calls `seedFakes()` when it is first loaded. The client and server vitest setup files and `.ladle/components.tsx` import it **first**, so it runs before any handler or story module builds data.
  - **Per test:** setup files call `seedFakes()` again in `beforeEach`, so a test's own data doesn't depend on which tests ran before it.
  - **Handlers:** each builds its default data once at module scope, never per request. A test that needs other data replaces the handler with `server.use`.
- **F3 Where each schema lives.**
  - **Table rows:** `server/database/tableSchemas.ts` derives a select schema per table with drizzle-zod.
    - It refines custom datetime columns to `z.date()` and bit columns to `z.boolean()`.
    - Every `$type<>` or closed-set column reads its contract schema (`ContentTypeSchema`, the automation status schema), so a set is not stated twice (CR1).
    - An insert schema is added only when a test seeds that table.
    - One type test per table proves the select schema's output equals `$inferSelect` (CR15).
  - **Service answers:** `server/modules/providers/connections/answers/<service>.ts` holds what that service answers to Warden's calls, as plain `z.object`, importing only Zod.
    - A module exists only for a service whose answers a test, handler or story builds.
    - An answer interface becomes `z.infer` of its schema.
    - A generic envelope (`TautulliResponse<T>`) becomes a function from an item schema to an envelope schema.
    - Shapes Warden computes itself (`TmdbMovieEnriched`, `ProviderConfig`, `FailureDetails`) are not answers and stay where they are, unless a test builds them.
    - Before an interface is deleted, a temporary type test proves the inferred type equals it.
  - **Contract data:** the existing `contract/` schemas.
  - **App config:** `configSchema` in `server/kernel/config.ts` is exported.
  - **Domain records** a test builds (`MovieCatalogRecord`, `ReportedFacts`, `NormalizedMovie`, `NormalizedSeries`): each interface becomes a schema with `z.infer`, in its own file.
- **F4 Factories, split by who may load them.**
  - **`tests/factories/client.ts`:** factories over Zod-only schemas: the answer modules and `contract/`. Handlers, `tests/mocks/stories.ts`, stories and client tests import only this.
    - A test in `tests/factories/__tests__/` fails if the file, followed through its imports, reaches anything under `server/` other than `server/modules/providers/connections/answers/`.
  - **`tests/factories/server.ts`:** tables, config and domain records. Server tests only.
  - **Naming:** a factory is named for its shape: `radarrMovie`, `plexMediaItem`, `managedMovie`, `normalizedMovie`. A table's is `<table>Row`, from the table variable (`metadataProvidersRow`); an insert factory, when needed, is `new<Table>Row`.
  - **Config:** `appEnv` is an input factory over `configSchema`, with fixed defaults `DB_PATH: ':memory:'`, `NODE_ENV: 'test'`, `LOG_LEVEL: 'error'`, `DB_LOGGING: 'false'` and `BYPASS_AUTH: 'false'`. A test proves `DB_PATH` is `:memory:` under every seed. `createMockConfig` and its 39 callers move to it.
  - `createRadarrMovie` and `createSonarrSeries` move to `radarrMovie` and `sonarrSeries`.
  - Helpers the generator replaces (`generateId`, `resetIdCounter`, `randomString`, `randomEmail`, `timestamp`, `createMockError`) are deleted, and their callers move over.
  - `wait` moves to `tests/helpers/`.
  - `tests/factories/index.ts` is deleted.
  - **Stories:** may import `@tests/factories/client` only. The rule in `tests/mocks/stories.ts:58-61` is reworded to say so, and the client type check proves the import compiles.
- **F5 What counts as hand-built data.** A full object literal of a modelled shape, written out to make a value of it. These are not hand-built:
  - given fields passed to a factory;
  - an assertion's expected value;
  - a recorded answer from a real service;
  - a copy of fixed app data.
    - Such a copy is read from its source where the file may import it.
    - Otherwise it is a pinned fixture, checked against its source by a server test.
    - `ALL_RULES` in `MediaFilterBar.stories.tsx` moves to `tests/fixtures/ruleDescriptors.ts`, and a server test checks its keys, labels and content types against the rule registry's descriptors.
- **F6 Recorded Plex answers.** `tests/fixtures/plex/*.json` stay. `server/__tests__/modules/providers/plexAnswers.test.ts` parses each recording with its answer schema.
- **F7 Order of work.** Each step is a commit, and all tests pass after each:
  1. The generator, seeding and the config factory (test-first).
  2. Schemas, each with its temporary type test.
  3. Factories.
  4. Handlers, typed.
  5. Fixtures and stories.
  6. Tests, area by area.
  - Test cases are never removed.

### Key files

| File | Role |
|---|---|
| `tests/factories/{factoryOf,seed,client,server}.ts` | **new**. F1, F2, F4. |
| `tests/factories/__tests__/*.test.ts` | **new**. Included in the server vitest project. |
| `tests/factories/index.ts` | **deleted**. |
| `server/database/tableSchemas.ts` | **new**. |
| `server/modules/providers/connections/answers/*.ts` | **new**, only for services that need them. |
| `server/kernel/config.ts` | modified. Exports `configSchema`. |
| `tests/setup/vitest.ts`, `tests/setup/vitest.server.ts`, `.ladle/components.tsx` | modified. Import `seed.ts` first, and reseed in `beforeEach`. |
| `vitest.config.ts` | modified. `forceRerunTriggers` gains `**/tests/factories/**`. |
| `tests/mocks/handlers/*.ts` | modified. Typed bodies, built once at module scope. |
| `tests/mocks/stories.ts` | modified. Factory-built, with the reworded rule. |
| `tests/fixtures/ruleDescriptors.ts` | **new**. Pinned, and checked by a server test. |
| `server/__tests__/modules/providers/plexAnswers.test.ts` | **new**. |
| `package.json` | modified. Dev dependencies zod-schema-faker, @faker-js/faker and randexp. Dependency drizzle-zod. |

### Deliverables

- **TD1** (D5 → U6) One generator turns any schema into a test-data factory:
  - given fields win at any depth;
  - the full shape comes back;
  - ids never collide within a file;
  - data is the same on every run, including data built at import;
  - the config factory never points at a real database.
- **TD2** (D5 → U6) Every shape tests, fixtures, stories or mock handlers build is a Zod schema with its type inferred. Each table schema's type equals its Drizzle row type.
- **TD3** (D5 → U6) Every test, fixture, story and mock handler builds its data through factories. Handlers' answer bodies are typed.
- **TD4** (D5 → U6) Adding a field to a schema needs no test edits outside the tests that give that field.
- **TD5** (D5) The Plex answer schemas accept every recorded Plex answer.

### Expected end state

- `tests/factories/` holds the generator, the seed, and the client and server entries. `index.ts` and the hand-built helpers are gone.
- **Done-check for TD3:** every `HttpResponse.json(` in `tests/mocks/` has a type argument or a factory-built body. A review of the diff finds no full literal of a modelled shape (F5).
- **TD4 proof, recorded in the PR:**
  - On a scratch branch, add a required field to one schema of each kind: the most-used table, answer, contract and domain schema, and the config.
  - Run the type check and every suite.
  - Count the failures outside tests that give that field. The count must be zero.

### Tests to keep

- `appEnv` keeps `DB_PATH` at `:memory:` under every seed.
- A regex-constrained field built twice under one seed is the same.
- The client entry reaches no server module beyond the answer schemas.
- The table schema type tests.

### Docs and conventions

- `tests/README.md`: building test data. Cover the two entries, seeding, ids, input and output factories, and F5.
- `GLOSSARY.md`:
  - "Test-data factory": builds a fake value of one schema from only the fields given; test code only. It is distinct from `ProviderFactory` and the job factories.
  - "Answer schema": the Zod schema of what a service answers to a Warden call; the app does not parse with it.

### Out of scope

As Draft 1.

## Round 2 · Hazard review

Reviewed Draft 2 against belief 8, CR1, CR2, CR7, CR15, CR16 and the design (D5, AC 9–13). New scratch proofs are in `/tmp/claude-1000/s/716066475408/scratchpad/zf/t9.ts` to `t11.ts` (same library versions as round 1).

Checked and sound, no finding: a bare `import '…/seed'` placed first stays first (Biome 2 treats side-effect imports as barriers and doesn't reorder them, checked on a scratch file); ES module order runs it before `../mocks/server` in both setup files; Vitest's default `isolate: true` gives each test file a fresh module graph, so "one id sequence per file" holds. No handler mutates its data (`grep -nE "\.push\(|\.splice\(|let " tests/mocks/handlers/*.ts` finds nothing), so module-scope handler data is safe. `seedFakes`, `nextId`, `appEnv` and `FAKE_SEED` clash with nothing (grep: 0 hits). "Answer schema" and "Test-data factory" fit GLOSSARY.md.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H18 | blocker | R4: "every … story … builds its data through factories" | yes | yes | Stories importing `@tests/factories/client` break the production image build. The Docker build runs `next build` with only `contract/`, `public/` and `src/` copied. Next type-checks every file in the tsconfig except `__tests__/` and `*.test.*`/`*.spec.*`, so stories are checked. `tests/` and `server/` (where the answer schemas live) are not there yet, and the story's import fails to resolve. F4's proof ("the client type check proves the import compiles") runs locally, where `tests/` exists, so it passes while the image build fails. This is the reason behind the rule in `stories.ts:58-61`. F5's `ruleDescriptors.ts` has the same problem. | `Dockerfile:36-39` (copies `contract`, `public` and `src`, then `RUN yarn build:next`), and `:42-43` (copies `tests` and `server` only afterwards). `node_modules/next/dist/lib/typescript/runTypeCheck.js:60-67` (it ignores only `__tests__`/`__mocks__` and `.test.`/`.spec.` files). `tsconfig.json` includes `src/**/*.tsx`, so it includes stories. | State how stories reach factories in the Docker layout. Option 1: the builder stage copies `tests/factories`, `tests/fixtures` and `server/modules/providers/connections/answers` before `build:next`, accepting the cache-layering cost that the `Dockerfile:6-8` comment describes. Option 2: stories are excluded from Next's type check and checked by the client typecheck only. Make the done-check `next build` run with the Docker file set (or `docker build --target builder`), not the local client typecheck. |
| H19 | major | R4: "one generator turns any schema into a factory" | yes | yes | H10's fix can't work in F1's order. Step 2 decodes the faked input with the schema, and decoding runs the schema's refinements. Step 3 merges the realistic defaults only after that. So defaults that meet a refinement come too late: the decode has already thrown, depending on the seed. This hits `configSchema` (two `.refine`s), `MintedIdListSchema`, the provider patch schema and any contract schema with a refinement. | Scratch `t10.ts`: `z.object({from,to}).refine(from <= to)` with defaults `{from: 1, to: 2}` merged after decode throws on 8 of 20 seeds. `server/kernel/config.ts:52-66`. `contract/schemas.ts:62-66`. | F1: realistic defaults are given in input form and merged into the faked input **before** the decode. Given fields are merged after the decode, as now. The refined-schema test (five seeds) then proves the order. |
| H20 | major | R4, TD1 "the config factory never points at a real database" | yes | yes | `appEnv()` breaks the callers' env-writing loop on some seeds. zod-schema-faker leaves a `.default()` field as a **present key with value `undefined`**. Every `createMockConfig` caller does `for (const [key, value] of Object.entries(cfg)) process.env[key] = String(value)`, which writes the string `"undefined"`. Then `PORT` fails `z.coerce.number().int()`, and `loadConfig()` throws. `LOG_DIR`, `SESSION_SECRET` and `COMMIT_TAG` become `"undefined"`. Tests pass or fail by seed, and adding a config field shifts which ones fail (breaks TD4). | Scratch `t11.ts`: all 7 keys present on every seed, and `PORT` is `undefined` on 4 of 8. `'PORT' in v0` is `true`, `String(v0.PORT)` is `"undefined"`, and the coerce fails. `server/__tests__/integration/providers.types.integration.test.ts:26-28` (the loop, repeated in all 37 caller files). | F4: `appEnv` returns only defined entries, each a string (environment variables are strings). Its test proves that, as well as `DB_PATH`, under every seed. |
| H21 | major | R4, TD3 | yes | yes | 32 test files hand-write a full `AppConfig` **output** literal (`const testConfig: AppConfig = {…}`) and pass it to `initializeDatabase` and similar functions. F4 gives only the input factory `appEnv`, so these files have nothing to build through. The builder will cast (CR7), invent an output factory without H1's safe defaults, or leave the literals in place. | `server/__tests__/database.test.ts:8-20`. `grep -rln ": AppConfig\b\|AppConfig = {" server/__tests__ \| wc -l` gives 32. | F4: also an output factory over `configSchema` (for example `appConfig`), with the same fixed safe defaults as `appEnv` (H1). Or say that these callers build through `loadConfig()` after `appEnv`. Add both to the `DB_PATH` test. |
| H22 | major | R4, TD1 "ids never collide within a file" | yes | yes | Reseeding in every `beforeEach` replays the same stream, so every test fakes the same **identifying** values: `tmdbId`, `tvdbId`, `externalId`, `email`, setting `key`. Draft 2 dropped Draft 1's "realistic defaults use `nextId` for id fields", so only the counter differs. In files that keep one database across tests, a later test's movies share a `tmdbId` with an earlier test's movies and merge into one title group without any error, or hit a unique index. Handler data built at load also starts from the same seed as the first test's data. | `server/database/schema.ts:41,275-278,311,349` (unique `email`, `tmdbId`, `tvdbId`, `(providerId, externalId)` and `key`). `server/__tests__/integration/media.sources.integration.test.ts:96` ("sharing one group for a shared tmdbId"). 37 integration files set up a database in `beforeAll` with no per-test reset (grep heuristic). | F2/F4: every field that identifies a record (primary ids, external ids such as `tmdbId`/`tvdbId`/`externalId`, emails, setting keys) defaults from `nextId()`, never from faker. Add a generator test: values built in two tests of one file differ in those fields. |
| H23 | major | R4, TD2 "each table schema's type equals its Drizzle row type" | yes | yes | F3 asks for two things that can't both hold. "Every … closed-set column reads its contract schema" refines plain `text` columns to an enum, but their `$inferSelect` type is `string`, so the per-table type test fails. The contract also has no exported schema for `role` or `kind` (they are inline), and `AutomationRunStatusSchema` includes `'running'`, which the `status` column's comment leaves out. The builder must choose which set is true. | Scratch `t9.ts`: `Equal<output['role'], $inferSelect['role']>` is false for a refined plain `text` column, and true for a `$type<>` one. `server/database/schema.ts:144,181,202,236,239` (closed sets as `text` with a comment). `contract/schemas.ts:352,363,450`. | F3: those columns gain `$type<>` from an exported contract schema in `schema.ts` (this also closes round 1's CR6 fracture), so the refinement and the type test agree. Name the schema for each column, and decide whether a stored run can be `'running'`. |
| H24 | major | R4, belief 8: "Two ways of answering one question is a defect." | yes | yes | F5 moves only `ALL_RULES` into a pinned fixture. `MOCK_RULES` in the media handler is a second copy of the same registry descriptors, used by 4+ client tests, so the change ends with two pinned copies of one list. F4 also lets stories import only `@tests/factories/client`, so `MediaFilterBar.stories.tsx` can't import `tests/fixtures/ruleDescriptors.ts`. The spec contradicts itself. | `tests/mocks/handlers/media.ts:57-60` ("Mirrors media.rules' MediaRuleDescriptor projection"). `grep -rn MOCK_RULES src` (QueryRow, media.page.url, browseEncoding and unsupplied tests). `src/components/MediaFilterBar/MediaFilterBar.stories.tsx:116,549`. | F5: one pinned rule-descriptor fixture serves the handler, the client tests and the story, and the server test checks it. Derive the story's `suppliedFor` gating from it. F4: say which entry the story imports it through (subject to H18). |
| H25 | minor | R4, TD2 | yes | yes | Type tests in `tests/factories/__tests__/` never run, and they pass without a word. Vitest's typecheck includes only `server/__tests__/**/*.test-d.ts`. No tsconfig includes `tests/` (root: `src` and `contract`; server: `server/**`), and nothing imports a test file. The Key files point new tests at that folder, and neither the per-table type tests nor the temporary interface type tests have a stated home. | `vitest.config.ts:52-56`. `tsconfig.json` `include`. `server/tsconfig.json` `include: ["**/*.ts"]`. | F3: the table and temporary type tests are `server/__tests__/**/*.test-d.ts`. Say that `tests/factories/__tests__/*.test.ts` hold runtime checks only. |
| H26 | minor | R4, TD1 "data is the same on every run, including data built at import" | yes | no | Ladle lazy-loads each story file, so module-scope factory data in a story is built when that story is first opened, from wherever the stream has reached. Its values depend on which stories were viewed before, so the same story renders different data on different visits. | `node_modules/@ladle/react/lib/cli/vite-plugin/generate/get-story-imports.js:14` (`lazy(() =>`). `.ladle/components.tsx:4-5` (loaded eagerly). | F2: the Ladle Provider calls `seedFakes()` when the story changes, and stories build their data inside the story, not at module scope. Or limit TD1's "at import" to Vitest. |
| H27 | minor | R4, TD4 | yes | no | The TD4 proof can't reach zero as written. A required column on a table needs a migration, because tests build the database from `migrations/`, so every insert fails without one. A required contract field breaks the production code that builds that shape. Both count as "failures outside tests that give that field". | `server/database/index.ts:85` (`migrate(`). `server/database/migrations/0047_…sql`. | Expected end state: the scratch branch generates the migration and the production edits needed to produce the field. Count only failures in tests, fixtures, stories and handlers. |
| H28 | minor | R4, belief 8 | yes | no | `tests/factories/server.ts` would put a second meaning on "server" in `tests/`. There, `tests/mocks/server.ts` is the MSW node server, imported as `@tests/mocks/server` by 27 client test files. `@tests/factories/server` reads like "the MSW server's factories". **Definitions:** `client.ts`: "factories any program may load: schemas that import only Zod". `server.ts`: "factories only server tests may load". | `grep -rl "@tests/mocks/server" src \| wc -l`. `tests/mocks/server.ts`, `tests/mocks/browser.ts`. | Name the entries by who may load them, without reusing MSW's words, for example `anyProgram.ts`/`serverOnly.ts`. |
| H29 | nit | R4 | yes | no | F1 types `given` only as `DeepPartial<z.output<S>>`. For `as: 'input'`, it should be `DeepPartial<z.input<S>>` (for example `DB_LOGGING: 'false'`, not `false`). | Spec F1. | State the given type for the input form. |

### Out of scope

- The reach test in F4 counts as passing only if it follows `import type` as well, because the client compile is what pulls the server graph in. If it misses one, the client typecheck fails visibly, so the builder will see it.

### Fractures noticed

- `contract/schemas.ts:352` and `contract/automations.ts:19` each state `z.enum(['include', 'exclude'])` inline, and `:363`/`automations.ts:113` do the same for `['user', 'system']`: one closed set stated twice.
- `contract/schemas.ts:450` `AutomationRunStatusSchema` has `'running'`, while `server/database/schema.ts:236` says the stored status is `'success' | 'error' | 'skipped'`.
- 32 server test files hand-write the full `AppConfig` (H21), restating `configSchema`.

### Target questions

None. CR16, belief 8 and the design settle every point. H18's Option 2 is not a move away from CR16: stories still build through factories, and only where they are type-checked changes.

## Round 2 · Proof

The reviewer's scratch scripts `zf/t9.ts`–`t11.ts` prove H19, H20 and H23. The rest hold by reading:
- **H18** holds. `Dockerfile:36-39` builds Next with only `contract`, `public` and `src` copied, and Next type-checks stories.
- **H21** holds. `grep -rln ": AppConfig\b\|AppConfig = {" server/__tests__ | wc -l` gives 32.
- **H22** holds. `schema.ts` has unique `email`, `tmdbId`, `tvdbId`, `(providerId, externalId)` and `key`.
- **H23, 'running'**: `automationRunService.ts:177` stores `status: 'running'`. The contract's `AutomationRunStatusSchema` is right, and the column comment is wrong.
- **H24** holds. `tests/mocks/handlers/media.ts:57-60` holds `MOCK_RULES`.
- **H25** holds. `vitest.config.ts:52-56` type-checks only `server/__tests__/**/*.test-d.ts`.
- **H26** holds. Ladle lazy-loads story files.
- **H27** holds. Tests migrate from `migrations/`.

## Draft 3

### Responses to round 2

| Finding | Response |
|---|---|
| H18 | Handled by Option 2. Next's build type-checks through `tsconfig.next.json`, which excludes `**/*.stories.tsx`, and the root tsconfig's client type check still checks stories. Done-check: `docker build --target builder .` passes. |
| H19 | Handled. F1 merges realistic defaults, in input form, before the decode. Given fields are merged after it. |
| H20 | Handled. `appEnv` returns only defined entries, each a string. |
| H21 | Handled. `appConfig` is an output factory, built by decoding `appEnv`, so the safe defaults have one home. |
| H22 | Handled. Identifying fields default from `nextId()`. |
| H23 | Handled. Closed-set text columns gain `$type<>` from exported contract schemas. `automation_runs.status` is `AutomationRunStatus`, including `'running'`. |
| H24 | Handled. One pinned rule-descriptor fixture serves the handler, client tests and story. |
| H25 | Handled. Type tests live in `server/__tests__/**/*.test-d.ts`. |
| H26 | Handled. The Ladle provider reseeds when the story changes, and stories build data inside the story. |
| H27 | Handled. The TD4 proof includes the migration and production edits, and counts only test-side failures. |
| H28 | Handled. The entries are `anyProgram.ts` and `serverOnly.ts`. |
| H29 | Handled. An input factory takes `DeepPartial<z.input<S>>`. |

### Decisions

- **F1** As Draft 2, with these changes:
  - **Order:**
    1. Fake the input.
    2. Merge the realistic `defaults()`, given in input form.
    3. Decode.
    4. Merge the given fields.
  - An output factory's given fields are `DeepPartial<z.output<S>>`. An input factory's are `DeepPartial<z.input<S>>`, and it merges them before returning, with no decode.
  - **Identifying fields:** every field that identifies a record defaults from `nextId()` in the shape's realistic defaults, never from faker. That covers primary ids, external ids (`tmdbId`, `tvdbId`, `externalId`, `ratingKey`, `Id`), emails (`user-<n>@test.invalid`) and setting keys.
- **F2** As Draft 2, plus: the Ladle provider in `.ladle/components.tsx` calls `seedFakes()` whenever the story changes. Stories build their data inside the story function, not at module scope.
- **F3** As Draft 2, with these changes:
  - Every closed-set `text` column in `schema.ts` gains `$type<>` from an exported contract schema. This is a type-only change with no migration.
  - The inline enums used for these become exported schemas in `contract/schemas.ts`: query role (`include`/`exclude`), run kind (`user`/`system`) and provider role.
  - `automation_runs.status` takes `AutomationRunStatus`, including `'running'`. Its wrong comment goes.
  - Table and temporary interface type tests are `server/__tests__/**/*.test-d.ts`.
  - `tests/factories/__tests__/*.test.ts` holds runtime checks only.
- **F4** As Draft 2, with these changes:
  - **Entries:**
    - `tests/factories/anyProgram.ts`: "factories any program may load". These are schemas that import only Zod.
    - `tests/factories/serverOnly.ts`: "factories only server tests may load".
  - **`appEnv`:** an input factory over `configSchema`. It returns only defined entries, each a string, with the fixed safe defaults.
  - **`appConfig`:** an output factory equal to `configSchema.parse(appEnv(...))` merged with the given fields. The 32 hand-written `AppConfig` literals move to it.
  - A test proves both give `DB_PATH: ':memory:'` and no `"undefined"` value, under every seed.
  - **Stories:** may import `@tests/factories/anyProgram` and `@tests/fixtures/*`.
  - `tsconfig.next.json` extends the root tsconfig and excludes `**/*.stories.tsx`, and `next.config.js` points `typescript.tsconfigPath` at it.
- **F5** As Draft 2, with these changes:
  - `tests/fixtures/ruleDescriptors.ts` is the one pinned copy of the rule descriptors. It imports only `@contract`.
  - `MOCK_RULES` in `tests/mocks/handlers/media.ts`, the client tests that read it, and `ALL_RULES` in `MediaFilterBar.stories.tsx` all read the fixture.
  - A server test checks the fixture against `describeRule` over every registry entry.

### Key files

As Draft 2, with these changes:
- `tests/factories/{client,server}.ts` become `anyProgram.ts` and `serverOnly.ts`.
- **New:** `tsconfig.next.json`.
- **Modified:**
  - `next.config.js`;
  - `server/database/schema.ts` (`$type<>`);
  - `contract/schemas.ts` (the exported closed-set schemas);
  - `tests/mocks/handlers/media.ts`.

### Expected end state

As Draft 2, with these changes:
- **TD4 proof:** the scratch branch adds the field with its migration and the production edits that produce it. The count covers only failures in tests, fixtures, stories and handlers, and must be zero.
- **Done-check:** `docker build --target builder .` passes.

### Tests to keep

As Draft 2, plus:
- Identifying fields built in two tests of one file differ.
- `appEnv` holds no `undefined` value.

## Round 3 · Hazard review

Reviewed Draft 3's changes against belief 8, CR1, CR7, CR15, CR16 and the design (D5). No new scratch script was needed. Each claim below is grounded in a file line or a command.

Checked and sound, no finding:
- **`schema.ts` importing the contract breaks no rule.** `.dependency-cruiser.cjs` forbids only `src→server`, `server→src`, `contract→(src|server)` and contract packages other than zod and @orpc/contract. `server/database/schema.ts:1` already imports `@contract/schemas`. The new closed-set schemas are `z.enum`s, so `contract/` still imports nothing local.
- **Next supports `typescript.tsconfigPath`.** The installed Next is 15.5.12, and `node_modules/next/dist/server/config-schema.js:648` accepts `tsconfigPath`. `writeConfigurationDefaults.js:196,229` reads the resolved config, so an `extends` file that inherits `include` and the compiler options is not rewritten. `runTypeCheck.js:48` checks the config's `fileNames`, so `exclude` works. No non-story file under `src/` or `contract/` imports `tests/` (`grep -rlnE "from '(@tests|(\.\./)+tests)/" src contract`, excluding tests and stories, finds only two READMEs). `next-env.d.ts` stays in the inherited `include`.
- **Ladle resolves `@tests`.** `.ladle/config.mjs` uses `vitest.config.ts` as its Vite config, and that file has the alias. Ladle does not render in StrictMode (grep of `@ladle/react/lib/app/src`).
- **F1's new order fixes H19.** `appConfig` as `parse(appEnv(…))` gives the safe defaults one home.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H30 | major | R4, TD1 "ids never collide within a file" | yes | yes | Default ids from `nextId()` collide with ids that tests give. F2's counter starts low and counts up (today's `generateId` starts at 1). The tests being migrated give small literal ids as given fields: 1019 of them in 128 files. In a file that keeps one database, `managedMovie()` and then `managedMovie({ id: 1 })` give the same primary key or `tmdbId`. The result is a unique-index error, or rows silently merged into one title group, which is the H22 failure again. Whether it happens depends on build order, so the builder meets it in some files and not others. | `grep -rnoE "\b(id\|tmdbId\|tvdbId\|providerId\|externalId\|ratingKey\|movieId\|seriesId): ['\"]?[0-9]{1,3}['\"]?\b" server/__tests__ src tests \| wc -l` → 1019, in 128 files. `server/__tests__/integration/migration0037.integration.test.ts:54-55`. `tests/factories/index.ts:11` (`let idCounter = 1`). | F2: state that `nextId()` starts far above any id a test gives by hand (for example 100 000), so a given id and a default id can never meet. Add that case to the "identifying fields differ" test. |
| H31 | major | R4, TD2 "each table schema's type equals its Drizzle row type"; CR1 | yes | yes | F3's list of closed-set columns doesn't match `schema.ts`. "Provider role" names no column: the only `role` is the query role (`:202`). The list misses closed-set `text` columns that the per-table type test will meet: `metadata_provider.type` (`:75`, `ProviderTypeSchema` exists), `provider_refresh.kind` (`:416`, its set is inline at `contract/schemas.ts:459`), `media_query.contentType` (`:144`, `ContentTypeSchema` exists), `users.userType` (`:47`; `UserType` is a TS `enum` in `schema.ts:18`, not in the contract) and `settings.primaryMediaServer` (`:132`). "From an exported contract schema" can't be followed for `userType` without moving a server enum into the contract, which F3 doesn't say. The builder has to decide column by column. | `grep -nF '$type<' server/database/schema.ts` → only `:180` and `:261`. `sed -n` of `schema.ts:47,75,132,144,416`. `grep -n "export enum UserType" server/database/schema.ts` → `:18`. | F3: list every closed-set `text` column with the contract schema it takes: `type` → `ProviderTypeSchema`; `contentType` → `ContentTypeSchema`; `automations.kind` and `automation_runs.kind` → run kind; `automation_queries.role` → query role; `automation_runs.status` → `AutomationRunStatusSchema`; `provider_refresh.kind` → a new exported refresh-kind schema. Decide where `UserType` and `primaryMediaServer` get their sets. Drop "provider role". |
| H32 | major | R4, belief 8 "Two ways of answering one question is a defect." | yes | yes | The single rule-descriptor fixture has no stated shape, and its server check can't be run as written. (1) The story gates rules by configured provider, so it needs each rule's providers. `ALL_RULES` carries a `providers` field that is not part of `MediaRuleDescriptor`, while the handler needs `suppliedFor` worked out for Radarr and Sonarr. (2) `describeRule(rule, library, scope)` needs a `Library` and a `Scope`. Its `suppliedFor`, `options` and `heldRange` depend on the library, so the fixture's pinned values (for example `heldRange` 2000–2029) can't equal them. (3) Today's two copies differ: `MOCK_RULES` has 25 rules and `ALL_RULES` has 43. Four client test files read `MOCK_RULES`, and nothing says which set they get. The builder must invent the fixture's shape, the fields compared and the library used. | `src/components/MediaFilterBar/MediaFilterBar.stories.tsx:113,548-552` (`GatedRule`, `rulesFor`). `server/modules/media/ruleRegistry.ts:117-131`. `grep -c "key:"`: 25 in `tests/mocks/handlers/media.ts`, 43 in `ALL_RULES`. `grep -rln MOCK_RULES src` gives 4 files. | F5: the fixture holds the library-independent fields of each registry rule, with its suppliers per content type. One function in the fixture works out `suppliedFor` from a set of configured providers, and the handler (Radarr and Sonarr) and the story both use it. The server test compares `key`, `label`, `contentTypes`, `dataType`, `group` and `shortLabel`, plus the suppliers against `offeredSuppliersOf` for a scope with every provider. It says how the client tests that read `MOCK_RULES` meet the full list. |
| H33 | minor | R4, H18's done-check | yes | yes | The production image's builder stage copies only `tsconfig.json`. Without `tsconfig.next.json`, `next build` gets an unknown `tsconfigPath`. Next then writes a bare default config there (`include: **/*.ts`, no `paths`), and every `@app`/`@contract` import fails. The done-check catches it, but Key files leave out `Dockerfile`, so the builder learns this only at the end. | `Dockerfile:33` (`COPY tsconfig.json next.config.js …`). `node_modules/next/dist/lib/typescript/writeConfigurationDefaults.js:189,229-240` (writes `{}`, then the default `include`). | Key files: `Dockerfile` (modified), and its line 33 also copies `tsconfig.next.json`. |
| H34 | minor | R4, TD1 "the same on every run" (Ladle) | yes | no | "Calls `seedFakes()` whenever the story changes" doesn't say when. The obvious `useEffect([story])` runs after the story has rendered, so the first render of each story still builds from wherever the stream has reached. The Provider also re-renders the story on a theme or control change. The story function then rebuilds its data from the advanced stream, so the data changes when the theme is switched. `nextId()` also keeps counting across stories. | `.ladle/components.tsx:33-36` (mocks applied synchronously in render, for this same reason). `globalState.theme` re-renders the Provider (`:15`). | F2: reseed synchronously in the Provider's render body on every render, not in an effect and not only when the story changes, so a story's builds repeat. Say whether story ids may differ between visits. |
| H35 | minor | R4, TD4 | yes | yes | TD4's zero count conflicts with F5 and F6 by design. A pinned fixture is a full literal of a contract shape, and a recording is a real answer. Adding a required field to `MediaRuleDescriptorSchema` breaks `ruleDescriptors.ts`. Adding one to a Plex answer schema fails `plexAnswers.test.ts` on every recording. If the proof picks either schema, its count can't reach zero, and those failures are correct. | Draft 3 F5 (one pinned copy) and F6 (recordings stay). Expected end state: "The count covers only failures in tests, fixtures, stories and handlers, and must be zero." | TD4 and its proof: pinned copies and recordings change with their source and are left out of the count. Or the proof picks schemas that neither pins, and says so. |
| H36 | nit | R4 | yes | no | In TypeScript, a child config's `exclude` replaces its parent's whole list. Some string ids (`ratingKey`, Jellyfin `Id`) are strings, while `nextId()` gives a number. | `tsconfig.json` `exclude`. Draft 3 F1's list of identifying fields. | `tsconfig.next.json` repeats the root's excludes and adds stories. String identifying fields take `String(nextId())`. |

### Out of scope

- Moving `$type<>` onto columns may turn production writes of plain `string` into type errors. The commit hook's typecheck shows each one, and fixing them is ordinary work.

### Fractures noticed

- `UserType` is a TS `enum` in `server/database/schema.ts:18`, outside the contract, while the other closed sets live in `contract/`.
- `provider_refresh.kind`'s set is stated twice: a comment at `schema.ts:415` and an inline `z.enum` at `contract/schemas.ts:459`.
- `media_query.contentType` (`schema.ts:144`) states `'movie' | 'series'` in a comment, while `ContentTypeSchema` exists, and `:261` already uses `$type<ContentType>`.

### Target questions

None. Belief 8, CR1, CR16 and the design settle every point.

## Round 3 · Proof

- **H30** holds by reading the code. Tests give small literal ids, and a counter starting at 1 meets them.
- **H31** holds. `schema.ts:47` `userType` uses the server enum `UserType`. `:132` `primaryMediaServer` has its set at `contract/appSettings.ts:6`. `:416` `provider_refresh.kind` has its set inline at `contract/schemas.ts:459`. The role and kind sets are stated twice in `contract/` (`automations.ts:19,113`, `schemas.ts:352,363`).
- **H32**, **H33**, **H34**, **H35** and **H36** hold by reading the cited lines.

## Draft 4

### Responses to round 3

| Finding | Response |
|---|---|
| H30 | Handled. `nextId()` starts at 1,000,001, above any literal id a test gives. |
| H31 | Handled. F3 lists every closed-set column and its schema. |
| H32 | Handled. F5 gives the fixture's shape, its suppliers function and the server check. |
| H33 | Handled. The Dockerfile copies `tsconfig.next.json`. |
| H34 | Handled. The Ladle provider reseeds synchronously in its render body. |
| H35 | Handled. Pinned copies and recordings are left out of TD4's count. |
| H36 | Handled. |

### Decisions

- **F2** As Draft 3, with these changes:
  - `nextId()` starts at 1,000,001 in each file. String identifying fields take `String(nextId())`.
  - The Ladle provider calls `seedFakes()` synchronously at the top of its render body, so every render of a story builds the same data. Story ids may differ between visits, which is accepted because a story checks how data looks, not which id it has.
- **F3 Closed-set columns.** Each gains `$type<>` from the one place its set is defined, and the table schema refines from that place:

  | Column | Set from |
  |---|---|
  | `metadata_providers.type` | `ProviderTypeSchema` (contract) |
  | `media_queries.contentType` | `ContentTypeSchema` (contract) |
  | `automation_queries.role`, and `role` in `contract/automations.ts:19` and `schemas.ts:352` | new `QueryRoleSchema` (contract) |
  | `automations.kind`, `automation_runs.kind`, and `kind` in `automations.ts:113` and `schemas.ts:363` | new `AutomationKindSchema` (contract) |
  | `automation_runs.status` | `AutomationRunStatusSchema` (contract), including `'running'` |
  | `provider_refresh.kind`, and `schemas.ts:459` | new `RefreshKindSchema` (contract) |
  | `app_settings.primaryMediaServer`, and `appSettings.ts:6,21` | new `PrimaryMediaServerSchema` (contract) |
  | `users.userType` | `UserType` (server enum, `schema.ts:18`), refined with `z.enum(UserType)` |

  The comments that restate these sets go. No migration is needed.
- **F4** `tsconfig.next.json` repeats the root's `exclude` list and adds `**/*.stories.tsx`.
- **F5 The rule-descriptor fixture.** `tests/fixtures/ruleDescriptors.ts` imports only `@contract`:
  - **`RULE_DESCRIPTORS`:** each offered registry rule's library-independent fields (`key`, `label`, `dataType`, `contentTypes`, `group`, `shortLabel`, `valueLabels`, fixed `options`), with `suppliers: { [C in ContentType]?: ProviderType[] }`.
  - **`describedFor(configured: ProviderType[]): MediaRuleDescriptor[]`:** works out each rule's `suppliedFor` from the configured provider types.
  - **Who uses it:**
    - The media handler serves `describedFor([RADARR, SONARR])`.
    - The story uses `describedFor`.
    - The client tests that read `MOCK_RULES` read the handler's answer, so they meet the full list. A test whose outcome depends on which rules exist gives its own list to `server.use`.
  - **Server check:** `server/__tests__/fixtures/ruleDescriptors.test.ts` compares the fixed fields above, plus each content type's suppliers against `offeredSuppliersOf` under a scope that offers every type. It builds descriptors from the registry with `describeRule` over an empty library, and compares only those fields.

### Key files

As Draft 3, plus `Dockerfile` (modified: line 33 also copies `tsconfig.next.json`), and `server/__tests__/fixtures/ruleDescriptors.test.ts` (new).

### Expected end state

As Draft 3, plus: pinned copies (`ruleDescriptors.ts`) and recordings (`tests/fixtures/plex/`) change with their source by design. TD4's count leaves them out.

## Constraint from the typed-rules spec

When this work turns `NormalizedMovie`, `NormalizedSeries` and `SonarrSeries` into schemas, it keeps:
- the `contentType` literal on `NormalizedMovie` (`'movie'`) and `NormalizedSeries` (`'series'`), on the normalised titles only, not on the catalog records;
- `sortTitle?: string` on `SonarrSeries`.

## Round 4 · Hazard review

Reviewed Draft 4 (F2, F3's table, F4, F5, Key files, Expected end state) against Drafts 1–3, belief 8, CR16 and the design's done-checks 10–12. Probe: `/tmp/claude-1000/s/716066475408/scratchpad/zf/r4_options.ts`, run with `npx tsx --tsconfig server/tsconfig.json`. The commit-gate typecheck is blocked for agents by a hook, so the type claims in H39 rest on TypeScript's assignability rules and the cited lines, not on a compile run.

Checked and sound, no finding:
- **`describeRule` over an empty library drops no offered rule.** The probe gives: 50 registry entries, 48 offered, and 0 dropped. With no library, a rule whose options come from the library gets `options: []`, which the schema accepts, so only rules that never have a control are dropped, and those are the deferred ones. `server/__tests__/modules/media/ruleScope.test.ts:10-21` already pins this.
- **Readers of the closed-set columns.** Every `eq`/`inArray` on these columns passes a typed value (`automationRunService.ts:202,223`, `providerSettingsService.ts:226` takes `MetadataProviderType[]`, and `automationService.ts:223` uses the `'user' | 'system'` option). When a read's type narrows from `string` to a union, no reader that accepts `string` breaks. The casts at `automationService.ts:105,204,266`, `automationRunService.ts:102` and `providerRefresh.ts:23` stop being needed. Writes to `automation_runs.status` already take `AutomationRunStatus` (`automationRunService.ts:26,48,184`). The members of `MetadataProviderType` (`schema.ts:22-32`) are the nine values of `ProviderTypeSchema` (`contract/schemas.ts:389-399`), so enum writes still assign.
- **`nextId()` from 1,000,001.** `IdSchema` and `MintedIdSchema` need only positive integers (`contract/schemas.ts:15,42`). No test uses snapshots (`git ls-files | grep -c __snapshots__` → 0, and no `toMatch*Snapshot` anywhere). Vitest's default isolation runs each file in a fresh module graph, so the counter starts again in each file.

| ID | Severity | Root | In scope | Load-bearing | Finding | Evidence | What the plan should do |
|---|---|---|---|---|---|---|---|
| H37 | major | R4, belief 8: "Two ways of answering one question is a defect." Design done-check 11 | yes | yes | Two more hand-pinned copies of the rule descriptors exist, and F5 doesn't name them, so "one pinned copy" is not what gets built. `MediaFilterBar.test.tsx` has its own `ALL_RULES` (45 entries), which is the `GatedRule` + `providers` + `rulesFor(configuredTypes)` pattern that F5's `describedFor` replaces. `Media.stories.tsx` has `FIXTURE_RULES` (22 entries) for a Radarr + Sonarr + Tautulli library. If this is ignored, three copies remain. The builder either leaves them, which fails done-check 11, or guesses a migration for them. | `src/components/MediaFilterBar/__tests__/MediaFilterBar.test.tsx:17-23` ("Mirrors MEDIA_RULES", `GatedRule`), `:487-492` (`rulesFor`). Count of `^    key:` in `:23-486` → 45. `src/pages/media/Media.stories.tsx:22-25` ("Mirrors GET /api/rules' … projection for a RADARR + SONARR + TAUTULLI library"). | F5 "Who uses it": `MediaFilterBar.test.tsx` uses `describedFor` in place of `ALL_RULES`/`rulesFor`/`GatedRule`. `Media.stories.tsx` uses `describedFor(['RADARR','SONARR','TAUTULLI'])`. Add both to Key files. |
| H38 | major | R4, CR16 "the caller gives only the fields its outcome depends on, and gets the full shape back" | yes | yes | F5 doesn't say what `describedFor` gives for the parts of a descriptor that depend on the library. The fixture holds only "fixed options", but `MediaRuleDescriptorSchema` requires `options` for `csv-strings`, `instance-ids` and `number`. 17 offered registry entries read their options from the library (tags, profiles, genres, networks, codecs and others). `year` carries `heldRange`. Without a stated rule, `describedFor` can't return a valid `MediaRuleDescriptor[]`. The default handler also loses the tag, genre and network options it serves today, and nothing says where those come from. The builder has to invent both. | Probe: `csv-strings without options parses: false`. 17 entries come back with `options: []` over an empty library: `fileContainer videoCodec audioCodec fileResolution labels tagIds×2 qualityProfileIds×2 genres×2 studio×2 releaseGroups collectionName network languageProfileIds`. `year` → `heldRange: null`. `contract/media.ts:216-232` (options required). `tests/mocks/handlers/media.ts:117-141` (served tag and genre options). `src/components/MediaFilterBar/servedRules.ts:13-23` (`servedWith` already adds options to descriptors). | F5: `describedFor` gives what `describeRule` gives over an empty library, which is `options: []` for library-read rules and `heldRange: null` for `year`. The handler and stories that need options add them with `servedWith`. The server check can then compare whole descriptors: `describedFor([])` against `describeRule(rule, emptyLibrary, scope)` for each offered entry, plus the suppliers check. That replaces the list of compared fields. |
| H39 | minor | R4, F3 (`users.userType`) | yes | yes | `$type<UserType>` makes `PublicUser.userType` the TypeScript string enum. The string `'plex'` (including `'plex' as const`) is not assignable to a string enum. 15 test files give `userType: 'plex'` to a `PublicUser` (`req.user`) or to a mock user, so the commit hook's typecheck fails at whichever commit adds this `$type` before those files move to the user factory. If this is ignored, the builder meets 15 failures in one commit and must choose between reordering and casting. | `server/database/schema.ts:47,99` (`PublicUser = Omit<User,'plexToken'>`). `server/types/express.d.ts:11`. `grep -rlE "userType: ['\"]plex['\"]" server src tests \| wc -l` → 15, for example `providers.crud.integration.test.ts:60` and `media.sources.integration.test.ts:32`. | F3: the `users.userType` `$type` lands in the same step that moves those mock users to the user factory, or in a later one. State this order. |
| H40 | minor | R4, belief 8; F3 "from the one place its set is defined" | yes | yes | The refresh-kind set has a third home that F3's row doesn't name. The server's exported type `RefreshKind` in `providerRefresh.ts:5` (re-exported at `providers/index.ts:66`) states the same four values. F3 adds `RefreshKindSchema` in the contract, so the builder must guess which of the two the column's `$type` takes. Either way, two named homes remain. | `server/modules/providers/providerRefresh.ts:5` (`export type RefreshKind = 'catalog' \| 'links' \| 'lists' \| 'facts'`), `:23` (`row.kind as RefreshKind`). `contract/schemas.ts:459`. `server/database/schema.ts:415-416`. | F3 row for `provider_refresh.kind`: `RefreshKind` becomes `z.infer<typeof RefreshKindSchema>`, re-exported from the contract, and the cast at `providerRefresh.ts:23` goes. Add `providerRefresh.ts` to Key files. |
| H41 | minor | R4, TD1 "the same on every run" (Ladle) | yes | no | F2's claim that "every render of a story builds the same data" doesn't hold. (1) `nextId()` is never reset in Ladle, so identifying fields such as ids, emails and keys change on every render, including the re-render after a theme switch. List keys then change and their items remount. (2) A story that holds its own state re-renders without the Provider rendering again, so it rebuilds its data from wherever the stream has reached. For example, `SendsTheEditedAddressAsParts` would get a new `provider` (new name and URL) after each `setSent`, while the user is editing. If this is ignored, interactive stories show data that changes as they are used. | `.ladle/components.tsx:11-38` (Provider). `src/components/ProviderCard/index.stories.tsx:186-205` (`useState` in the story function, `provider` passed in). 8 exported story functions hold state, including `Media.stories.tsx:368` `LargeLibrary` (awk over `*.stories.tsx`). | F2: a story builds its data once per mount, for example `useState(() => build())`, or the Provider's reseed also restarts `nextId`, and stories that hold state build their data outside the stateful component. Reword the claim to match. |
| H42 | nit | R4 | yes | no | The handler's `describedFor([RADARR, SONARR])` serves the Tautulli-, Plex- and Seerr-supplied rules (watched, last watched, requests, issues) as unsupplied, where today `MOCK_RULES` serves every rule as supplied. `MediaFilterBar` hides an unsupplied rule's control. No client test found depends on those controls being present, but the default Media page in tests loses its Play History and Requests sections. | `tests/mocks/handlers/media.ts:77-83` (`watched` supplied for both). `src/components/MediaFilterBar/index.tsx:102-108`. Grep for `/watched\|/request\|/issue` in client tests gives no hits that need the controls. | Say that this default is deliberate, or serve every offered type. |
| H43 | nit | R4 | yes | no | Key files leave out the files F3 and F5 edit: `contract/automations.ts`, `contract/appSettings.ts`, and the four client test files that read `MOCK_RULES`. F3's table names tables `metadata_providers` and `media_queries` by their Drizzle export names, while the SQL table is `metadata_provider`. | `schema.ts:71-72`. F3 rows that cite `automations.ts:19,113` and `appSettings.ts:6,21`. | List them. Name columns by their Drizzle export (`metadataProviders.type`). |

### Out of scope

- The sets are also restated inline in production service signatures: `'user' | 'system'` about 10 times (`eventBus.ts:7,13`, `automationExecutor.ts:251,708`, `automationRunService.ts:51,171`, `automationService.ts:58,222`, `src/hooks/useAutomations.ts:18`), `'include' | 'exclude'` 4 times (`automationService.ts:35,51,204,266`), and `primaryMediaServer` once (`appSettingsService.ts:7`). Moving them onto the new contract schemas is production work outside R4.

### Fractures noticed

- `MetadataProviderType` (server enum, `schema.ts:22`) and `ProviderTypeSchema` (`contract/schemas.ts:389`) state the same nine provider types. F3 types the column from the contract one, and the server enum remains.
- `src/components/MediaFilterBar/servedRules.ts:4` ("Fixture data for stories and tests") holds test-fixture helpers in the production tree, beside `tests/fixtures/`.
- `EMPTY_LIBRARY` in `server/__tests__/modules/media/ruleScope.test.ts:10` is a hand literal of `Library`. F5's new server check needs the same value, so it is about to be written a second time.
- Not in `docs/architecture/fracture-ledger.md` (grep for `MetadataProviderType|RefreshKind|servedRules` → none).

### Target questions

None. Belief 8, CR16 and the design's done-checks settle every point.

## Round 4 · Proof

- **H37** holds: `grep -n "ALL_RULES\|FIXTURE_RULES" src/` finds hand copies in `MediaFilterBar.test.tsx` and `Media.stories.tsx` that Draft 4 does not name.
- **H38** holds, per the reviewer's probe `/tmp/claude-1000/s/716066475408/scratchpad/zf/r4_options.ts`: 17 rules read their options from the library, so a library-free fixture cannot give them.
- **H39**, **H40** and **H41** hold, by reading the cited lines.

## Scope change

- **What moved out:** the single rule-descriptor fixture (F5, and Draft 2's pinned copy).
- **Why:**
  - The copies of the rule list (`MOCK_RULES`, two `ALL_RULES` and `FIXTURE_RULES`) are the app's fixed data, not test data built from a schema.
  - Joining them needs decisions this spec can't make: the shape of options read from the library, held ranges, and which client tests need the full list.
  - The same part drew a major in rounds 3 and 4.
- **Where it is tracked:** issue #296.
- **What stays:** `MediaRuleDescriptor` data built for a single test still comes from `ruleDescriptor()`, the factory over `MediaRuleDescriptorSchema`.

## Draft 5

### Responses to round 4

| Finding | Response |
|---|---|
| H37 | Out of scope: moved to #296 (Scope change). |
| H38 | Out of scope: moved to #296. |
| H39 | Handled. `users.userType` takes `$type<\`${UserType}\`>`, so the string `'plex'` and the enum both fit. |
| H40 | Handled. `RefreshKind` in `providerRefresh.ts:5` becomes `z.infer<typeof RefreshKindSchema>`, so there is one set. |
| H41 | Handled. The Ladle provider calls `seedFakes()`, which also resets `nextId()`, on each render. A story that holds its own state builds its data once, through `useState(() => …)` or at module scope. |
| H42 | Moot: F5 left this spec. |
| H43 | Handled. Key files gain `contract/automations.ts` and `contract/appSettings.ts`. Columns are named by their Drizzle export. |

### Decisions

- **F2:** `seedFakes()` reseeds the faker and resets `nextId()` to 1,000,001. Everything else is as Draft 4.
- **F3:** as Draft 4, with these changes:
  - Columns are named by their Drizzle export.
  - `users.userType` takes `` $type<`${UserType}`> ``.
  - `RefreshKind` is inferred from `RefreshKindSchema`.
- **F5:** withdrawn (Scope change).

## Closure check

Merged Drafts 1–5 and checked them against the problem statement less the rule-descriptor copies (Scope change), `docs/north-star/purpose.md`, CR1/CR6/CR16, and the design's D4, D5 and acceptance criteria 9–13.

1. **Draft 5's `seedFakes()` resets `nextId()`, and the setup files call it in every `beforeEach`. That brings back the id collisions that rounds 1 and 2 settled (Q2, Q4).** Draft 2 F2 (H4b) decided that `nextId()` "is never reset during a file, so ids built at module scope, in `beforeAll` and in a test never collide". Draft 3 F1 (H22) made every identifying field (`tmdbId`, `tvdbId`, `externalId`, emails, keys) default from `nextId()`. Draft 5 F2 changes this to "`seedFakes()` reseeds the faker and resets `nextId()` to 1,000,001. Everything else is as Draft 4", and Draft 2 F2's "setup files call `seedFakes()` again in `beforeEach`" still stands. The result:
   - Rows inserted in `beforeAll` (37 integration files keep one database) get the same primary ids, `tmdbId`s and emails as each test's own rows. Those are the unique-index clashes and silent title-group merges that H4 and H22 proved.
   - Handler data built at load shares ids with the first test's data.
   - TD1's "ids never collide within a file" and its kept test ("identifying fields built in two tests of one file differ") can't both hold.
   - The problem statement relies on this: a test can leave ids out only if the defaults never collide.
   - H41 needs the reset only in Ladle. A fix: the Ladle provider restarts the id counter itself (for example `seedFakes({ restartIds: true })`, or a separate `restartIds()`), and Vitest's per-test reseed leaves the counter alone.
2. **`` $type<`${UserType}`> `` breaks the per-table type test, and it moves `users.userType` away from CR6 (Q3, Q4).** Draft 4 F3 refines the column with `z.enum(UserType)`, and Zod infers the enum type `UserType` from that. Draft 5's `$type` makes `$inferSelect['userType']` the string `'plex'`. `UserType` (`server/database/schema.ts:18-20`) and `'plex'` are not equal, so the CR15 type test that every table must pass (Draft 2 F3, H5, TD2: "Each table schema's type equals its Drizzle row type") fails for `users`. This is H23's conflict again. The change also makes production code accept bare text for a closed set. CR6 says: "Every fixed name the code compares, passes or switches on … is a member of a named constant object, and code uses the member, never the bare text. Why: A typo in bare text compiles; a missing member does not." H39's problem was test files that write `'plex'`, and those files move to the user factory anyway. Fix: keep `$type<UserType>`, and land it in the step that moves those mock users to the factory (H39's own remedy). Or say which refinement makes the type test pass, and why the looser type doesn't go against CR6.
3. **"F5: withdrawn" removes the whole of F5, but the Scope change moved out only the rule-descriptor fixture (Q4).** F5 also held the definition of hand-built data, from Draft 1 F5 and Draft 2 F5 (H13). It said these are not hand-built: given fields, an assertion's expected value, recorded answers, and copies of fixed app data (read from the source, or pinned and checked). Several things still rest on that definition:
   - TD3's done-check: "A review of the diff finds no full literal of a modelled shape (F5)".
   - TD4's count, which leaves out pinned copies and recordings.
   - The classification of `PINNED_MEDIA_URL_PARAMETERS` (`tests/fixtures/mediaUrlParameters.ts:7`).
   - The Scope change itself, which keeps the rule lists only by calling them "the app's fixed data, not test data".

   Without F5, the builder has no rule for any of these. Fix: keep F5's definition and the fixed-app-data rule, and withdraw only the `ruleDescriptors.ts` bullet (Draft 3/4 F5).
4. **The merged Key files, Expected end state and Docs still describe the withdrawn fixture.** Key files still list:
   - `tests/fixtures/ruleDescriptors.ts` as new and pinned (Draft 2);
   - `tests/mocks/handlers/media.ts` (Draft 3);
   - `server/__tests__/fixtures/ruleDescriptors.test.ts` as new (Draft 4).

   Draft 4's Expected end state still says "pinned copies (`ruleDescriptors.ts`) … TD4's count leaves them out". Draft 3 F4 still lets stories import `@tests/fixtures/*`, a rule that Draft 3 added for the fixture. Draft 5 changes none of these. A builder working from the merged spec would build the file that #296 owns. Fix: Draft 5 drops these rows and lines, or names them as going to #296.
5. **The Scope change leaves acceptance criterion 11, and the matching part of U6, unmet (Q1, Q5).**
   - AC11 says: "No test, fixture, story or mock handler writes a full object literal of a modelled shape (CR16)". U6 says "Every test, fixture, story and mock handler builds its data through these factories".
   - `MediaRuleDescriptor` is a modelled shape (`MediaRuleDescriptorSchema`, `contract/media.ts`). After this spec is built, four hand-written full copies remain:
     - `MOCK_RULES` (`tests/mocks/handlers/media.ts:57-60`, 25 rules);
     - `ALL_RULES` in `src/components/MediaFilterBar/MediaFilterBar.stories.tsx:116` (43);
     - `ALL_RULES` in `src/components/MediaFilterBar/__tests__/MediaFilterBar.test.tsx:17-23` (45);
     - `FIXTURE_RULES` in `src/pages/media/Media.stories.tsx:22-25` (22).
   - Under CR16 as written, these copies are still full literals. CR16 makes no exception for fixed app data, and the design doesn't either. Belief 8 also stays broken for them: "Two ways of answering one question is a defect, however well each works". This change adds no departure, but it doesn't close this one.
   - So building this spec doesn't fully close #295. D4 says lint-rule severities go to the owner "after D2 and D5 land". D5 lands except for these copies.
   - **The PR must say:**
     - AC11 and U6 are met except for those four rule-descriptor copies, which stay hand-written and are tracked in #296.
     - #295 is therefore referenced, not closed ("Part of #295", not "Closes #295"). Or the PR states that #296 now owns that remainder of #295's criterion.
     - The TD4 proof's count leaves out those four files.
     - The U5/D4 counts are taken with #296 still open.

## Draft 6

### Responses to the closure check

| Gap | Response |
|---|---|
| 1 | Handled. `seedFakes()` reseeds only the faker. `restartIds()` is separate: only the Ladle provider calls it. Within a Vitest file, `nextId()` never restarts (Draft 2 F2 stands). |
| 2 | Handled. Draft 5's `` `${UserType}` `` is withdrawn, so `users.userType` takes `$type<UserType>`, refined with `z.enum(UserType)` (Draft 4). The 15 test files that write `'plex'` use `UserType.PLEX` (CR6), in the same commit as the `$type`. |
| 3 | Handled. F5's definition of hand-built data, and its rule for fixed app data, stand. Only the `ruleDescriptors.ts` fixture is withdrawn. |
| 4 | Handled. Key files drop `tests/fixtures/ruleDescriptors.ts`, `server/__tests__/fixtures/ruleDescriptors.test.ts` and the `media.ts` handler's rule list. Expected end state drops the pinned rule copy. Stories import `@tests/factories/*` only. |
| 5 | Accepted. AC11 and U6 are met except for the four hand copies of the rule list (`MOCK_RULES`, two `ALL_RULES` and `FIXTURE_RULES`), which #296 owns. The PR says "Part of #295", leaves those four files out of the TD4 count, and states that lint counts were taken with #296 open. |

## Final spec

### Target

- `docs/north-star/purpose.md`, belief 8: "Each idea has one name and one way of working … Two ways of answering one question is a defect."
- Code rule CR16, as the owner sharpened it on 2026-12-14: "Every modelled shape is a Zod schema, and test data comes from it. … One factory over each schema builds fake data: the caller gives only the fields its outcome depends on, and gets the full shape back, with realistic defaults where the faking library's defaults are not. Every test, fixture, story and mock handler builds data through these factories … The app need not parse with the schema for this to hold."
- CR2 (derived types).
- CR6 (fixed names are members of a named constant, never bare text).
- CR1 (one home for a fact).
- CR15 (type tests).

### Problem statement

Test data has no single source:
- Contract shapes have schemas, but nothing generates data from them.
- Table rows are typed only by Drizzle.
- Service answers are hand-written interfaces with no schema.

So tests, fixtures, MSW handlers and stories write full object literals, and each shape change edits every copy. In #293, test-side files took 772 added lines against 406 in production code, mostly rewriting literals whose shape didn't matter to the test.

It is fixed when:
- every shape a test, fixture, story or mock handler builds is a Zod schema with its type inferred from it;
- one generator turns any schema into a factory;
- every one of those files builds its data through factories, giving only what its outcome depends on;
- adding a field to a schema needs no test edits outside the tests that give that field.

One exception: the four hand-written copies of the rule list (`MOCK_RULES` in `tests/mocks/handlers/media.ts`, `ALL_RULES` in `MediaFilterBar.stories.tsx`, `ALL_RULES` in `MediaFilterBar.test.tsx`, `FIXTURE_RULES` in `Media.stories.tsx`). They are the app's fixed data, not test data built from a schema. Issue #296 owns them.

### Design

`docs/in_progress/mvp/290-295-design.md`, item D5 and acceptance criteria 9–13.

### Decisions

- **F1 The generator.** `factoryOf` in `tests/factories/factoryOf.ts`.
  - **Definition:** "Turns a Zod schema into a test-data factory: a function that builds fake values of the schema from only the fields given." It owns no data.
  - **Output factory:** `factoryOf(schema, defaults?)` returns `(given?: DeepPartial<z.output<S>>) => z.output<S>`. It works in this order:
    1. Fake the schema's input with zod-schema-faker.
    2. Merge the realistic `defaults()`, given in input form.
    3. Decode with the schema.
    4. Merge the given fields.
  - **Input factory:** `factoryOf(schema, defaults?, { as: 'input' })` returns `z.input<S>`. Its given fields are `DeepPartial<z.input<S>>`. It fakes, merges the defaults, merges the given fields, and returns with no decode. It is for data the code under test parses itself: environment variables, request bodies.
  - **Merging:** objects merge field by field. Arrays, dates and every other value are replaced whole.
  - **No validity parse after the merge:** the type checker checks the given fields. A test may build a value that breaks a refinement on purpose.
  - **Codecs and `z.custom`:** these register a faker once with zod-schema-faker's `custom()`, in `factoryOf.ts`, so they decode.
  - **Unions:** no special handling. A test that needs one option of a union uses a factory over that option's schema.
  - **Refined schemas:** a factory over one gives defaults that meet the refinement. Defaults go in before the decode, so the decode never throws. Its test builds it under at least five seeds.
  - **Identifying fields:** every field that identifies a record defaults from `nextId()` in the shape's realistic defaults, never from faker. That covers primary ids, external ids (`tmdbId`, `tvdbId`, `externalId`, `ratingKey`, `Id`), emails (`user-<n>@test.invalid`) and setting keys. A string identifying field takes `String(nextId())`.
- **F2 Seeding and ids.** In `tests/factories/seed.ts`:
  - **`seedFakes()`:** "Restarts the seeded fake-data stream". It calls `setFaker(faker)` and zod-schema-faker's `seed(FAKE_SEED)`, which seeds faker and randexp together. It does not touch the id counter.
  - **`nextId()`:** "The next id in this test file's one sequence". The module owns that counter. It starts at 1,000,001, above any literal id a test gives by hand, so a given id and a default id never meet.
  - **`restartIds()`:** restarts the counter at 1,000,001. Only the Ladle provider calls it. Within a Vitest file, `nextId()` is never restarted, so ids built at module scope, in `beforeAll` and in a test never collide.
  - **Seeding before data is built:** the module calls `seedFakes()` when it is first loaded. The client and server vitest setup files and `.ladle/components.tsx` import it first, so it runs before any handler or story module builds data.
  - **Per test:** the setup files call `seedFakes()` again in `beforeEach`, so a test's own data doesn't depend on which tests ran before it.
  - **Handlers:** each builds its default data once at module scope, never per request. A test that needs other data replaces the handler with `server.use`.
  - **Ladle:** the provider in `.ladle/components.tsx` calls `seedFakes()` and `restartIds()` synchronously at the top of its render body, on every render, so a story's builds repeat. A story builds its data inside the story function. A story that holds its own state builds its data once, through `useState(() => …)` or at module scope.
- **F3 Where each schema lives.**
  - **Table rows:** `server/database/tableSchemas.ts` derives a select schema per table with drizzle-zod.
    - It refines custom datetime columns to `z.date()` and bit columns to `z.boolean()`.
    - Every closed-set column takes its set from the one place that defines it (table below), so a set is not stated twice (CR1).
    - An insert schema is added only when a test seeds that table.
    - One type test per table proves the select schema's output equals `$inferSelect` (CR15).
    - The table and temporary type tests are `server/__tests__/**/*.test-d.ts`. `tests/factories/__tests__/*.test.ts` holds runtime checks only.
  - **Closed-set columns.** Each gains `$type<>` from its set, and the table schema refines from the same place. Columns are named by their Drizzle export. The comments that restate these sets go. No migration is needed.

    | Column | Set from |
    |---|---|
    | `metadataProviders.type` | `ProviderTypeSchema` (contract) |
    | `mediaQueries.contentType` | `ContentTypeSchema` (contract) |
    | `automationQueries.role`, and `role` in `contract/automations.ts:19` and `contract/schemas.ts:352` | new `QueryRoleSchema` (contract) |
    | `automations.kind`, `automationRuns.kind`, and `kind` in `contract/automations.ts:113` and `contract/schemas.ts:363` | new `AutomationKindSchema` (contract) |
    | `automationRuns.status` | `AutomationRunStatusSchema` (contract), including `'running'`. The wrong comment goes. |
    | `providerRefresh.kind`, and `contract/schemas.ts:459` | new `RefreshKindSchema` (contract). `RefreshKind` in `providerRefresh.ts:5` becomes `z.infer<typeof RefreshKindSchema>`, re-exported from the contract, and the cast at `providerRefresh.ts:23` goes. |
    | `appSettings.primaryMediaServer`, and `contract/appSettings.ts:6,21` | new `PrimaryMediaServerSchema` (contract) |
    | `users.userType` | `UserType` (server enum, `schema.ts:18`), refined with `z.enum(UserType)`, typed `$type<UserType>` |

    - The `users.userType` `$type` lands in the same commit that moves the 15 test files writing `userType: 'plex'` to the user factory and `UserType.PLEX` (CR6).
    - The new schemas are `z.enum`s, so `contract/` still imports nothing local.
  - **Service answers:** `server/modules/providers/connections/answers/<service>.ts` holds what that service answers to Warden's calls, as plain `z.object`, importing only Zod.
    - A module exists only for a service whose answers a test, handler or story builds.
    - An answer interface becomes `z.infer` of its schema.
    - A generic envelope (`TautulliResponse<T>`) becomes a function from an item schema to an envelope schema.
    - Shapes Warden computes itself (`TmdbMovieEnriched`, `TmdbStreamingServices`, `ProviderConfig`, `FailureDetails`) are not answers and stay where they are, unless a test builds them.
    - Before an interface is deleted, a temporary type test proves the inferred type equals it.
    - The provider files import the types from here, and the app does not parse with them.
  - **Contract data:** the existing `contract/` schemas.
  - **App config:** `configSchema` in `server/kernel/config.ts` is exported.
  - **Domain records** a test builds (`MovieCatalogRecord`, `ReportedFacts`, `NormalizedMovie`, `NormalizedSeries`): each interface becomes a schema with `z.infer`, in its own file. A file the client also compiles must not import server modules for this. If a shape's file would, the builder stops and reports it.
  - **Typed-rules constraint.** When `NormalizedMovie`, `NormalizedSeries` and `SonarrSeries` become schemas, they keep:
    - the `contentType` literal on `NormalizedMovie` (`'movie'`) and `NormalizedSeries` (`'series'`), on the normalised titles only, not on the catalog records;
    - `sortTitle?: string` on `SonarrSeries`.
- **F4 Factories, split by who may load them.**
  - **`tests/factories/anyProgram.ts`:** "factories any program may load". These are factories over Zod-only schemas: the answer modules and `contract/`. It includes `ruleDescriptor()`, the factory over `MediaRuleDescriptorSchema`. Handlers, `tests/mocks/stories.ts`, stories and client tests import only this.
    - A test in `tests/factories/__tests__/` fails if the file, followed through its imports (including `import type`), reaches anything under `server/` other than `server/modules/providers/connections/answers/`.
  - **`tests/factories/serverOnly.ts`:** "factories only server tests may load". Tables, config and domain records.
  - **Naming:** a factory is named for its shape: `radarrMovie`, `plexMediaItem`, `managedMovie`, `normalizedMovie`. A table's is `<table>Row`, from the table variable (`metadataProvidersRow`). An insert factory, when needed, is `new<Table>Row`.
  - **`appEnv`:** an input factory over `configSchema`. It returns only defined entries, each a string, with fixed safe defaults: `DB_PATH: ':memory:'`, `NODE_ENV: 'test'`, `LOG_LEVEL: 'error'`, `DB_LOGGING: 'false'` and `BYPASS_AUTH: 'false'`. `createMockConfig` and its callers move to it.
  - **`appConfig`:** an output factory equal to `configSchema.parse(appEnv(...))` merged with the given fields. The 32 hand-written `AppConfig` literals move to it.
  - A test proves both give `DB_PATH: ':memory:'` and no `"undefined"` value, under every seed.
  - `createRadarrMovie` and `createSonarrSeries` move to `radarrMovie` and `sonarrSeries`.
  - Helpers the generator replaces (`generateId`, `resetIdCounter`, `randomString`, `randomEmail`, `timestamp`, `createMockError`) are deleted, and their callers move over.
  - `wait` moves to `tests/helpers/`.
  - `tests/factories/index.ts` is deleted.
  - **Stories:** may import `@tests/factories/*` only. The rule in `tests/mocks/stories.ts:58-61` is reworded to say so.
  - **Next build:** `tsconfig.next.json` extends the root tsconfig, repeats the root's `exclude` list and adds `**/*.stories.tsx`. `next.config.js` points `typescript.tsconfigPath` at it. The root tsconfig's client type check still checks stories. The `Dockerfile` copies `tsconfig.next.json` with `tsconfig.json` (line 33).
- **F5 What counts as hand-built data.** A full object literal of a modelled shape, written out to make a value of it. These are not hand-built:
  - given fields passed to a factory;
  - an assertion's expected value;
  - a recorded answer from a real service;
  - a copy of fixed app data.
    - Such a copy is read from its source where the file may import it.
    - Otherwise it is a pinned fixture, checked against its source by a server test (for example `PINNED_MEDIA_URL_PARAMETERS` in `tests/fixtures/mediaUrlParameters.ts`).
    - The four copies of the rule list are the exception: they stay hand-written and #296 owns them.
- **F6 Recorded Plex answers.** `tests/fixtures/plex/*.json` stay. `server/__tests__/modules/providers/plexAnswers.test.ts` parses each recording with its answer schema.
- **F7 Order of work.** Each step is a commit, and all tests pass after each:
  1. The generator, seeding and the config factory (test-first).
  2. Schemas, each with its temporary type test. The `users.userType` `$type` waits for the commit in F3 that moves its mock users.
  3. Factories.
  4. Handlers, typed.
  5. Fixtures and stories.
  6. Tests, area by area.
  - Test cases are never removed: the commit-msg hook refuses it.

### Key files

| File | Role |
|---|---|
| `tests/factories/{factoryOf,seed,anyProgram,serverOnly}.ts` | **new**. F1, F2, F4. |
| `tests/factories/__tests__/*.test.ts` | **new**. Runtime checks, included in the server vitest project. |
| `tests/factories/index.ts` | **deleted**. |
| `server/database/tableSchemas.ts` | **new**. |
| `server/__tests__/**/*.test-d.ts` | **new**. Table type tests and temporary interface type tests. |
| `server/modules/providers/connections/answers/*.ts` | **new**, only for services that need them. |
| `server/modules/providers/connections/*Provider.ts` | modified. Types come from the answer schemas. |
| `server/modules/providers/providerRefresh.ts` | modified. `RefreshKind` inferred from `RefreshKindSchema`. |
| `server/kernel/config.ts` | modified. Exports `configSchema`. |
| `server/database/schema.ts` | modified. `$type<>` on closed-set columns. |
| `contract/schemas.ts`, `contract/automations.ts`, `contract/appSettings.ts` | modified. Exported closed-set schemas. |
| `tests/setup/vitest.ts`, `tests/setup/vitest.server.ts`, `.ladle/components.tsx` | modified. Import `seed.ts` first, reseed in `beforeEach`, Ladle provider reseeds and restarts ids. |
| `vitest.config.ts` | modified. `forceRerunTriggers` gains `**/tests/factories/**`. |
| `tests/mocks/handlers/*.ts` | modified. Typed bodies, built once at module scope. |
| `tests/mocks/stories.ts` | modified. Factory-built, with the reworded rule. |
| `tests/fixtures/*.ts`, `**/*.stories.tsx`, `**/__tests__/**` | modified. Build through factories. |
| `tsconfig.next.json` | **new**. |
| `next.config.js`, `Dockerfile` | modified. F4. |
| `server/__tests__/modules/providers/plexAnswers.test.ts` | **new**. F6. |
| `tests/README.md`, `GLOSSARY.md` | modified. |
| `package.json` | modified. Dev dependencies zod-schema-faker, @faker-js/faker and randexp. Dependency drizzle-zod. |

### Deliverables

- **TD1** (D5 → U6) One generator turns any schema into a test-data factory:
  - given fields win at any depth;
  - the full shape comes back;
  - ids never collide within a file;
  - data is the same on every run, including data built at import;
  - the config factory never points at a real database.
- **TD2** (D5 → U6) Every shape tests, fixtures, stories or mock handlers build is a Zod schema with its type inferred. Each table schema's type equals its Drizzle row type.
- **TD3** (D5 → U6) Every test, fixture, story and mock handler builds its data through factories, except the four rule-list copies owned by #296. Handlers' answer bodies are typed.
- **TD4** (D5 → U6) Adding a field to a schema needs no test edits outside the tests that give that field.
- **TD5** (D5) The Plex answer schemas accept every recorded Plex answer.

### Expected end state

- `tests/factories/` holds the generator, the seed, and the `anyProgram` and `serverOnly` entries. `index.ts` and the hand-built helpers are gone.
- No `interface` remains for an answer shape in `server/modules/providers/connections/`. Shapes Warden computes itself are not answer shapes (F3).
- **Done-check for TD3:** every `HttpResponse.json(` in `tests/mocks/` has a type argument or a factory-built body. A review of the diff finds no full literal of a modelled shape (F5), apart from the four rule-list copies.
- **Done-check for the build:** `docker build --target builder .` passes.
- **TD4 proof, recorded in the PR:**
  - On a scratch branch, add a required field to one schema of each kind: the most-used table, answer, contract and domain schema, and the config. Add the field with its migration and the production edits that produce it.
  - Run the type check and every suite.
  - Count the failures in tests, fixtures, stories and handlers outside tests that give that field. The count must be zero.
  - Pinned copies and recordings (`tests/fixtures/plex/`) change with their source by design, and the four rule-list copies are #296's. The count leaves them out.
- **PR wording:** the PR says "Part of #295", not "Closes #295". It says AC11 and U6 are met except for the four rule-list copies tracked in #296, and that the lint counts (U5, D4) were taken with #296 open.

### Tests to keep

- `appEnv` and `appConfig` keep `DB_PATH` at `:memory:` and hold no `"undefined"` value under every seed.
- A regex-constrained field built twice under one seed is the same.
- Identifying fields built in two tests of one file differ, and a default id never meets a small id a test gives.
- A factory over a refined schema builds under at least five seeds.
- The `anyProgram` entry reaches no server module beyond the answer schemas.
- The table schema type tests.
- `plexAnswers.test.ts` over every recording.

### Docs and conventions

- `tests/README.md`: building test data. Cover the two entries, seeding, ids, input and output factories, and F5.
- `GLOSSARY.md`:
  - "Test-data factory": builds a fake value of one schema from only the fields given; test code only. It is distinct from `ProviderFactory` and the job factories.
  - "Answer schema": the Zod schema of what a service answers to a Warden call; the app does not parse with it.
- CR16 is already in the owner's code rules.

### Out of scope

- The app parsing answers with their schemas.
- A lint rule that detects hand-built literals: a lint rule sees syntax, not which shape a literal makes. U5 decides the lint rules.
- Issue #296: the single rule-descriptor fixture, and the four hand-written rule-list copies (`MOCK_RULES`, the two `ALL_RULES` and `FIXTURE_RULES`).
- Moving the sets that production service signatures restate inline (`'user' | 'system'`, `'include' | 'exclude'`, `primaryMediaServer`) onto the new contract schemas.

### Open questions

None.

## Outcome

Converged after 4 hazard rounds and a closure check; the rule-descriptor fixture moved to #296 by a scope change; closure gaps fixed in Draft 6. Nits left standing: none.
