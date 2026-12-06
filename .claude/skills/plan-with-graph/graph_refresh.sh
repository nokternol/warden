#!/bin/sh
# Refreshes everything derived from the code graph, in the one order that works:
#   1. graphify update: re-extracts the code's AST into graphify-out/graph.json.
#      The rebuild writes graph.json from the AST alone, so it drops every
#      doc-to-code edge the linker added.
#   2. link_doc_to_code.py --apply for every markdown file with a ref: link,
#      so the docs are joined to the code again. The linker skips docs that
#      .graphifyignore excludes.
#   3. fracture_candidates.py: writes graphify-out/FRACTURE_CANDIDATES.md.
# One run at a time: a second run waits for the first. The git hooks run this
# in the background after a commit and after a branch switch.
set -e
cd "$(git rev-parse --show-toplevel)"
[ -d graphify-out ] || exit 0
GRAPHIFY=$(command -v graphify) || { echo "graph refresh: graphify is not on PATH" >&2; exit 0; }
PYTHON=$(head -1 "$GRAPHIFY" | sed 's/^#![[:space:]]*//')
case "$PYTHON" in */env\ *) PYTHON="${PYTHON#*/env }" ;; esac

exec 9>graphify-out/.refresh.lock
flock 9
export PYTHONHASHSEED=0

echo "[graph refresh] $(date -Iseconds) at $(git rev-parse --short HEAD)"
graphify update . >/dev/null
git ls-files -z -- '*.md' ':!:.claude/*' | xargs -0 grep -lE '\]\(ref:(path|label):' | while IFS= read -r doc; do
  "$PYTHON" .claude/skills/plan-with-graph/link_doc_to_code.py "$doc" --apply \
    | grep -E 'excluded|Unresolved|^  line' | sed "s|^|[graph refresh] $doc: |" || true
done
"$PYTHON" -I .claude/skills/fracture-audit/fracture_candidates.py | sed 's|^|[graph refresh] |'
