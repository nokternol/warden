# C7 · Delete Search: design

Issue #238. Outcome agreed on the issue (2026-12-14) from the owner's decision of 2026-11-15:
"Search is deleted. It was a development tool ... It is not a product feature, so deleting it is not
an exception to plan decision 7."

## Outcome

- **U1** Warden has no Search: no page, nav entry, route, contract procedure, hook or scope entry,
  and no test of them.
- **U2** No connection method, answer schema or factory remains that only Search used.
- **U3** The fracture ledger entry is Healed; the plan records decision 13 as decided and C7 as met;
  Post-MVP notes the per-title data view as a possible later feature.

## Model

Warden knows one way to find titles: the title filter over its own copy (north-star belief 8, one
meaning per idea). It decides nothing new. The change removes a second mechanism; no fact or
decision moves, and no event changes behaviour, since Search is unreachable today (deferred).

## Homes

Unchanged. The title filter stays the one title lookup. The scope declaration stays the one home of
what is deferred; it loses the two Search entries and keeps the rest.

## Faults it removes

- **D1** (U1) Two title lookups: the Search page, its route, contract procedure, result schema, hook,
  server procedures and their registration and export.
- **D2** (U2) Connection methods with no caller once D1 is gone: the Sonarr and Radarr title lookups,
  the Tautulli history search, the Seerr search, and the Seerr search answer schemas and their unused
  test factory.
- **D3** (U3) Records describing Search as present or undecided: the ledger entry, decision 13, C7's
  Done when, the Post-MVP line on search, and the architecture docs naming Search or the D2 methods.

## What it makes wrong

- Tests of Search: its integration test, and its row in the deferred-procedures test.
- Tests that use Search as their example of a deferred page (page guard, navigation): they keep
  their claim with another example.
- The provider-type-names test's allow-list entry for the deleted file.
- `docs/architecture/scope-declaration.md`, `docs/architecture/media-providers.md`, the fracture
  ledger, and the plan.
- Untouched: `INVENTORY.md` is a dated snapshot that says it is not current fact.

## Next-change check

Bringing back a per-title view of what Warden holds (owner note, 2026-11-15) would read the copy
through the existing media module, never call services live, and needs no part of what this deletes.

## Open questions

None.

## Acceptance criteria

1. No source, contract, test or architecture doc names the Search page, its route, its procedure,
   its result type or its hook. (D1)
2. No connection keeps a method, and no answers module a schema, used only by Search; no factory
   builds a deleted schema. (D2, CR16)
3. The scope declaration lists no Search entry; every remaining entry still answers 404 or stays
   hidden, as its existing tests prove. (D1)
4. A test that used Search as its example of a deferred page still proves the same claim, with an
   example that exists. (D1)
5. The fracture ledger's "Title lookup — two mechanisms, one blocked" sits under Healed, saying
   Search was deleted; the plan records decision 13 as decided (Search deleted) with C7 met, and
   Post-MVP lists the per-title view as a later possibility, read from the copy. (D3)
6. Every doc that names a deleted file or method is fixed (`grep` over `docs/` finds none). (D3)

## Amendment (spec round 1)

D2 also covers Jellyfin's library list and library contents, which only Search called, and the
providers module's connection-class exports that only Search imported (Jellyfin, Seerr; TMDB's had
no importer). Exports tests outside the module still import stay, and their comment stops naming
Search (plan C7 defect list). The rule is unchanged: delete what only Search used.
