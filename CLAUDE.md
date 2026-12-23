# Claude Instructions

## How every change is made

The current goal is the MVP: its definition of done, scope and slice protocol are in `docs/in_progress/mvp/plan.md`, and its work is the `MVP` milestone on GitHub.

0. Pick up the next task (`next-task`): match the open issues to the goal's definition of done, distil the chosen issue into verified observations, and agree the outcome with the owner.
1. Diagnose every proposed change first (`design-diagnosis`). An over-scoped change splits here into the separate roots it hides.
2. Design the change and agree it with the owner (`code-design`): one home for every fact and decision the roots and the outcome touch.
3. Write one spec per root on that design and harden it (`spec-loop`), so its flaws show before anything is built.
4. Build every code change with `pm-loop`, which decides who implements each step and which gates must pass. A flaw in the design found later goes back to step 2.
5. Follow every UI change with `impeccable`.
6. Review every PR (`/code-review`): did the build walk the path it planned, and did each step have enough rigour. Every finding the PR introduced, or that blocks the problem it fixes, is resolved before merge.

## Stored data

Warden is unreleased: no stored data has to be kept. A change to a stored shape changes the schema and needs no data migration; the database is rebuilt. Designs, specs and reviews raise no migration work or findings.

## Process hygiene

Always stop any server or dev process you start before ending your response. This includes:

- `yarn dev` (Next.js)
- `yarn ladle` (Ladle component server)
- `npx tsx server/index.ts` (Express server)
- Any other long-running process started during the session

Use `pkill -f "<process pattern>"` or track the PID at start and kill it explicitly. Do not leave background processes running — the user will find stale `yarn dev` or `yarn ladle` instances after every session otherwise.

## Gates run in git hooks

- Each check runs at the earliest hook its cost allows.
- A commit runs Biome on the staged files, refuses `biome-ignore`, and runs both typechecks when it stages TypeScript, typings or dependencies (incremental, seconds).
- After a commit or a branch switch, `.claude/skills/plan-with-graph/graph_refresh.sh` runs in the background: it rebuilds the graph, relinks every doc to the code it cites, and writes the fracture candidates report.
- A push checks only what it adds (commits since the branch's last push, or since main for a first push): the tests that import a changed file (`vitest run --changed`, every test after a deletion), and dependency-cruiser on the whole repo (seconds).
- CI runs every check on the whole repo.
- When a hook fails, fix the cause and commit or push again.

## Writing: comments, commits, PRs

Everything written into the repo must be **durable**: useful to a future reader who has none of the session's context. Each artifact describes its own subject, and nothing about the session that produced it.

- **Code comments** describe the code: what it does, why, and its constraints. Change language ("changed from…", "now we…", "fixed so that…") doesn't belong here, because once the change merges the comment is narrating a past that the reader can't see.
- **Commits & PR bodies** describe the change they contain: what changed and why — What / Why / Changes / Testing. Change language ("X now requires sign-in") is correct here, since a commit *is* a change. What's excluded is the session's process: attempts, mistakes fixed along the way, "first… then…", RED/GREEN/REFACTOR steps, cycle-by-cycle evolution, or review back-and-forth.

## Running the app

`BYPASS_AUTH=true` is refused on the default database. Run with `DB_PATH=:memory:` or a scratch file, never against `config/db/`, which holds real provider config.

## UI changes

Ladle story first, then in-place. (1) Create/update the component's `.stories.tsx`; `yarn ladle serve` + `playwright-cli` to iterate in isolation. (2) Then `yarn dev` + `playwright-cli` to verify in context. Don't skip the story step for non-trivial component work.

## Docs convention

| Directory | What it means | How to treat it |
|---|---|---|
| `docs/north-star/` | The owner's purpose, intent, beliefs and constraints for Warden; never architecture | **Read first, before code, reviews or plans. The fact every change aligns on. Only the owner changes it.** |
| `docs/in_progress/` | Active implementation plans | Read as current intent. Deleted when the phase ships. |
| `docs/intent/` | Unbuilt architectural decisions | Read as future state, not current fact. Moved to `docs/architecture/` when implemented. |
| `docs/architecture/` | Implemented patterns | Read as current fact: what the code does now, not what it should do. |

**`docs/north-star/` is the target; everything else is measured against it.** Rules (full text in `docs/north-star/README.md`):
- **Never edit a north-star doc as part of a change**, a review, a plan or a docs update, including to match the code. Only the owner changes it, by an explicit decision about the target. If a change seems to need one edited, stop and ask.
- **Code that contradicts the north star is a departure, not the design.** Record it in the fracture ledger's Open section, citing the north-star statement it departs from, and fix it toward the north star. An architecture doc describing a departure says it is one; it never presents it as the design.
- **A fracture closes only toward the north star.** A fix, review finding or diagnosis whose remedy moves the code away from it is rejected, however clean it looks locally. Review findings and earlier agents' proposed fixes are symptoms to check against the north star, never conclusions.
- **It holds the why, never the rule.** A north-star statement says what Warden values in the way it operates, and steers decisions nobody has met yet. A rule about one provider, field or feature goes in the plan, then in `docs/architecture/`.

**When work meets the north star: sort it, then ask in plain English.** Every skill that plans, diagnoses, specs, reviews or builds uses this one procedure. First sort what you found:
1. **The work departs from a clear statement.** Not a question: the work changes, the target doesn't. Say which statement and what the work does instead.
2. **The north star is silent** on something the work has to decide.
3. **The north star is ambiguous:** two readings both fit, and they lead to different work.
4. **The north star looks wrong:** following it would cause a real problem you can show.

For 2, work through the silence before asking:
1. **What could Warden do?** List the real options, as the owner would see them.
2. **What should it do?** Pick one.
3. **Why?** Keep asking until the answer names no provider, field or feature, only the value Warden holds in the way it operates.

If an existing belief already holds that why, the north star is not silent: do what it steers to, record the decision in the plan and carry on. If none does, the why is what's missing. Check that it would also steer other decisions; if it settles only this one, it is still a feature rule, so keep asking why.

For a missing why, and for 3 and 4, stop that part of the work and ask the owner, one question at a time, in everyday words with no code names:
- **The situation:** what the work needs to decide, as the owner would see it in the product.
- **What the north star says now:** quoted, or "nothing".
- **Why it doesn't settle it:** for ambiguity, both readings and what each would mean for this work; for "looks wrong", the evidence.
- **Options, each with what it would change,** and your recommendation with its reason.
- **The why** the north star is missing or has wrong, in one plain sentence, and two other decisions it would steer. Never the rule for the work at hand.

The owner's answer is written into `docs/north-star/` in the wording they approved, before anything builds on it. Never apply it only to the work at hand, since the next piece of work would meet the same gap.

**Do not treat `docs/intent/` or `docs/in_progress/` as descriptions of what is built.** When implementing something described in either folder, update the doc status as part of completion — delete `in_progress` files, move `intent` files to `docs/architecture/`.

**`docs/intent/` is the input queue for future `in_progress/` plans — stale entries are dead weight, not harmless.** An intent doc whose stated problem gets solved (whether by the phase meant to solve it, or incidentally by unrelated work) must be deleted, not left marked done — every doc still sitting in `docs/intent/` reads as "still worth picking up" to whoever browses it next, and a solved-but-not-deleted entry wastes their attention or, worse, gets built again. When a change lands, check whether it happens to have solved an existing intent doc's problem even if that wasn't the doc being implemented — this bit a real doc in this repo (`filter-ui.md` said "delete when Phase 4 ships" in its own header, Phase 4 shipped, nobody deleted it).

**`docs/architecture/` staying "current fact" is an ongoing duty, not a one-time promotion.** Keeping an architecture doc current means describing what the code does; if what it does departs from `docs/north-star/`, the doc names the departure rather than restating it as design. A resolvable `ref:path:`/`ref:label:` link is not proof a doc is accurate — the target can still exist while the behavior it describes changed underneath it, and a valid-but-stale link is worse than a dangling one because nothing flags it as suspect. Two triggers, both required:
- **Relocating, renaming, or deleting** a file or symbol: `grep -rl <old-path-or-symbol> docs/` and fix or triage every hit, not just the docs the change's own plan already names as related.
- **Editing the behavior of a file** without moving it: `grep -rl <path> docs/architecture/`; if any doc links to it via `ref:path:`, re-read that doc's surrounding prose against your change, not just its link target.

Skipping either is how a doc silently goes stale one change at a time. Use the `docs-lifecycle` skill for the mechanics.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- For codebase questions, first run `graphify query "<question>"` when graphify-out/graph.json exists. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- The graph is built from the code's AST: cheap, deterministic and no LLM. Lean on it, not on graphify's LLM semantic extraction.
- The git hooks keep the graph current. To query changes not yet committed, run `.claude/skills/plan-with-graph/graph_refresh.sh`, never `graphify update .` on its own: a rebuild drops every doc-to-code edge, and the refresh script relinks them.
- Docs join the graph only through `ref:` links: `[text](ref:label:ExactNodeLabel)` for a symbol, `[text](ref:path:repo/relative/path.ts)` for a file. A code name in backticks alone makes no edge. Every code mention in `docs/architecture/` and `GLOSSARY.md` is a `ref:` link.
- `docs/architecture/` facts are edge-linked to the code they cite — querying a file/symbol can surface the doc explaining *why* it's built that way, which grep cannot. A truncated or code-only result doesn't mean no doc exists: before concluding, narrow the query (name the file/symbol directly, or `graphify explain "<concept>"`) rather than falling back to grep on the first pass.
- Before changing a symbol, run `graphify explain "<symbol>"`. A fracture ledger entry linked to it names the code doing the same job under another name, which a search for this name cannot find.
- Code that does one job under two names is found by the fracture audit (`.claude/skills/fracture-audit/`), from code connected to nearly the same things. Run it at the start and end of every MVP slice. Each confirmed case goes in the fracture ledger, with `ref:` links to both sides; each rejected one goes in `accepted.tsv` with its reason.
- **Do not run graphify's incremental LLM semantic-extraction pass** (`/graphify --update`'s subagent dispatch for doc/paper/image files, i.e. the `plan-with-graph`/`update.md` flow's Part B + `build_merge`) just to get a doc linked — it is not needed for `ref:` resolution (see above) and is the risky, non-durable path regardless: re-confirmed 2026-07-05 after three prior sessions hit the same thing, `build_merge` cannot reliably fold new semantic nodes back into an existing `graph.json` without dropping unrelated files' previously-extracted nodes, so that token spend does not survive to the next session — see `link_doc_to_code.py`'s module docstring for the full history (fixing it inside graphify was tried and rejected). Only reach for that pass if you deliberately want the extra concept/rationale/hyperedge nodes it produces, and accept they may not survive the next incremental update.
