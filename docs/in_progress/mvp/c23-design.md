# C23 design: a chosen tag or profile remembers its instance

Issue #286. Target: `docs/north-star/purpose.md` beliefs 5 (never lose what the owner made), 7 (an
action acts only on titles the owner chose) and 8 (one meaning per idea).

## Outcome

From #286 (agreed 2026-12-13).

| ID | Outcome | Serves |
|---|---|---|
| U1 | Different tags or profiles chosen in different instances are all kept, and each matches only in its own instance. | O1, O3 |
| U2 | No edit drops a choice the owner did not untick, or removes a filter that still has a choice. | O2, O3 |
| U3 | The query engine, stored queries, the Media URL and the filter summary read the new shape. | O3 |
| U4 | A chosen value its rule no longer lists still shows, marked unlisted, and can be cleared. | O4 |
| U5 | A tag or profile control groups its options by the instance each option names. | O5 |

Root (known, O3): a stored instance-minted choice names at most one instance, so a choice spanning
instances is squeezed into that shape and narrowed.

## Model

What the system must know:
- **K1 Minted id.** A tag, quality profile or language profile is an id and the instance that minted it.
  Neither part means anything alone.
- **K2 Chosen ids.** The value of a tags or profiles filter is the set of minted ids the owner chose,
  at least one, no repeats. Nothing else: no "any instance" form, no one-instance form.
- **K3 Options.** The minted ids the library lists for a rule, each with its label and its instance's
  name (built in C22).

What the system must decide:
- **D-meet** Whether one copy meets the filter: its item holds an id the owner chose *in that copy's
  instance*.
- **D-store** What a control's ticks store: exactly the ticked minted ids.
- **D-show** What a control lists: its options, then each chosen value the options do not list, marked
  unlisted; grouped by instance when the items name more than one instance.
- **D-depend** Which catalogs a run depends on, and which instances readiness checks: every instance a
  chosen id names.

Events: the owner ticks or unticks an option; a service deletes a tag or profile; an instance is
added, deactivated or deleted; the library reloads; a stored query or a Media URL is read back; an
automation runs.

Replay: ticks and unticks in any order store the set of ticked ids, so no order narrows or drops
another (U1, U2). A deleted tag stays chosen with its instance and matches nothing (U4). A deleted or
inactive instance's chosen ids match nothing and readiness reports that instance; ids chosen in other
instances keep matching. A new instance matches nothing it was not chosen for (belief 7).

## Homes

| ID | Fact or decision | Home | Serves |
|---|---|---|---|
| H1 | K1, K2: the shape of a minted id and of a tags or profiles value | The contract's filter value schema, replacing the one-instance value; the glossary names it | U1, U2, U3 |
| H2 | D-meet | The query engine, where a filter becomes a test of one copy: it hands the rule's predicate only the chosen ids minted by that copy's instance. Predicates see plain ids and know nothing of instances | U1 |
| H3 | D-depend | The automation executor's catalog dependencies (one per named instance) and filter readiness (one inactive-instance finding per named instance that is not an active source) | U1, U3 |
| H4 | D-store, D-show | One client module for how chosen values meet a rule's options: the items a control lists (options, then unlisted chosen values, marked) and the value its ticks store. Carries the starting spec's choice list (S2-D1–D3, with round 3's O2–O4 cuts); its storage rules are replaced by "store what is ticked" | U2, U4, U5 |
| H5 | The Media URL form of a value | The Media URL's one codec per data type: each chosen id written with its instance in the one parameter | U3 |

No data migration: Warden is unreleased, so stored values in the old shape are not kept (the database
is rebuilt).

## Faults it removes

One fault, on K2: a stored choice names at most one instance. It shows as O1 (a tick in a second
instance drops the first), O2 (an untick removes the whole filter), O4 (an unlisted id widens to
another instance), the "spans instances, matches within each item's own instance" note, the
single-instance mode that saves unqualified values (which a later instance then matches), and every
storage hazard in the starting spec's three rounds. All go with the shape.

## What it makes wrong

- The one-instance value schema and its type; the glossary's Filter row and the old-name row that
  describe `{ providerId?, ids }`.
- The query engine's single-instance gate; the five instance-scoped predicates' reading of the value.
- The executor's and readiness's single-`providerId` reads.
- The stored codec reads the new schema.
- The client's narrowing selection logic and its module (`instanceSelection.ts`) and tests; the
  control's span note and its multi-instance check fed by the separately fetched source list; the
  summary's own id-to-label match.
- The Media URL's separate instance parameter for these rules. A Media URL in the old form no longer
  reads its tags or profiles (it is not something Warden owns).
- Tests that pin unqualified or one-instance values: engine, executor, readiness, query service,
  Media URL, summary, filter bar, stories.
- `docs/architecture/provider-roles-and-identity.md` (the instance-scoped values section and the client
  paragraph), `docs/architecture/media-page.md` (a control lists every chosen value), `GLOSSARY.md`
  (the value shape; "unlisted": not among the rule's options, whatever the cause, unrelated to provider
  lists).
- `docs/in_progress/mvp/c23-spec-stale-choices.md`: replaced by this slice's spec, then deleted.

## Next-change check

- A new instance-scoped rule (say, a series' release profile): declares its predicate over plain ids;
  the value shape, the instance gate, storage, URL, dependencies and readiness come for free.
- A third instance of Radarr: nothing to change; its options group under its name.
- Un-deferring a hosted source type: nothing here keys on type.

## Open questions

None.

## Acceptance criteria

Code rules relied on: CR1, CR2, CR4, CR9, CR10.

1. A tags or profiles filter's value is a non-empty set of minted ids, each naming its instance; no
   other shape is accepted where a filter arrives or is read back from storage.
2. A copy meets such a filter only through an id the owner chose in that copy's instance; an id chosen
   in another instance never matches it.
3. Ticking ids in several instances, in any order, stores all of them; unticking one removes only that
   one; the filter is removed only when nothing is ticked.
4. A run depends on the catalog of every instance its filters' chosen ids name; readiness reports each
   named instance that is not an active source, and only those.
5. A stored query reads back as the same choice it was saved with.
6. A Media URL written from a choice reads back as the same choice.
7. A chosen value its rule no longer lists shows in its control and the summary, marked unlisted, and
   unticking it removes it. In the control it sits under its instance when the control lists other
   options of that instance (amended in the spec loop, round 1: instance names come from the items
   only).
8. A tag or profile control groups its items by instance exactly when they name more than one instance,
   from the items themselves.
9. The summary names each chosen value once instead of a count.
10. Exactly one client place matches chosen values to options; no control, chip or summary does its own.
