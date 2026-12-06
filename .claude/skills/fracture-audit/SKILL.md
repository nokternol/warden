---
name: fracture-audit
description: Find code in Warden that does one job under two names, from the code graph's AST, and record each confirmed case in the fracture ledger with links to both sides, so a search for either name leads to the other. Use at the start and end of every MVP slice, before planning a refactor, when asked to audit code quality or look for duplication, or when the fracture candidates report lists pairs nobody has checked.
---

# Fracture audit

A search for one name never finds code doing the same job under another name. The code graph can: two pieces of code connected to nearly the same things are candidates for one job done twice. This audit reads those candidates and makes each confirmed one findable from either side.

1. Read `docs/north-star/purpose.md` and `GLOSSARY.md`.
2. Open `graphify-out/FRACTURE_CANDIDATES.md`. If it is older than HEAD or reports no doc-to-code edges, run `.claude/skills/plan-with-graph/graph_refresh.sh` first.
3. For each pair, read both sides and what the report says they share. Run `graphify explain "<label>"` on each side to see its links, including any doc that already explains it.
4. Decide one question: does each side answer the same question, or do the same job, for its callers? Sharing a dependency is not enough.
5. If it does, add an Open entry to `docs/architecture/fracture-ledger.md`:
   - The heading names the job, not either name.
   - **Departure:** the north-star statement it departs from, quoted.
   - **Sides:** each side as `[name](ref:label:<label>)` in `[file](ref:path:<file>)`, so the graph joins the entry to both. Every code mention in the entry is a `ref:` link, never backticks alone.
   - **Heals by:** the one owner both sides should derive from.
6. If it does not, add a line to `.claude/skills/fracture-audit/accepted.tsv`: the pair's key from the report, a tab, and why the two do different jobs.
7. Commit the ledger and `accepted.tsv`. The commit hook relinks the docs and regenerates the report, which then leaves out what you settled.
8. Report the confirmed fractures to the owner in plain words, one line each, and stop. Healing one is a separate piece of work.
