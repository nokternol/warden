"""Lists fracture candidates: code that may do one job under two names.

A search for one name never finds the other, so a duplicate under a different
name is found by its connections, not its name. This reads the code graph's AST
(graphify-out/graph.json, no LLM) and pairs up production symbols, and
production files, that are connected to nearly the same things: what they call
or reference, and which files use them. Each neighbour is weighted by how rare
it is, so a logger or a schema file that everything touches counts for little.

Left out: pairs in one file, a pair where one uses the other (delegation, not
duplication), pairs of classes that share an ancestor (one interface or base
class implemented twice), and method names (structural typing hides most of
their interfaces from the AST).

Every candidate is checked by reading both sides against GLOSSARY.md and
docs/north-star/. A confirmed one goes in docs/architecture/fracture-ledger.md
under Open, citing both sides with ref:label: links. A rejected one goes in
accepted.tsv beside this script (key, a tab, the reason) and stays out of later
reports.

Writes graphify-out/FRACTURE_CANDIDATES.md.
"""

import argparse
import collections
import itertools
import json
import math
import re
from pathlib import Path

ACCEPTED = Path(__file__).parent / "accepted.tsv"
LINKER = "plan-with-graph-linker"
NOT_PRODUCTION = re.compile(
    r"(__tests__/|\.test\.|\.typecheck\.|\.stories\.|^tests/|^scripts/|^cypress/|^\.claude/|^graphify-out/|\.d\.ts$|\.json$|\.sh$|\.md$)"
)
FILE_LABEL = re.compile(r"\.(ts|tsx|js|jsx|mjs|cjs)$")
USES = {"calls", "references", "indirect_call"}
ANCESTRY = {"inherits", "implements"}
MIN_NEIGHBOURS = 3
COMMON_NEIGHBOUR = 25  # a neighbour shared by more than this many nodes never seeds a pair
SYMBOL_ALIGNED = 0.45
FILE_ALIGNED = 0.5


def load_accepted():
    accepted = {}
    if ACCEPTED.exists():
        for line in ACCEPTED.read_text(encoding="utf-8").splitlines():
            if line.strip() and not line.startswith("#"):
                key, _, reason = line.partition("\t")
                accepted[key.strip()] = reason.strip()
    return accepted


class Graph:
    def __init__(self, path):
        raw = json.loads(path.read_text(encoding="utf-8"))
        self.commit = str(raw.get("built_at_commit", "?"))[:8]
        self.nodes = {n["id"]: n for n in raw["nodes"]}
        self.links = [e for e in raw["links"] if e["source"] in self.nodes and e["target"] in self.nodes]
        self.parents = collections.defaultdict(set)
        for e in self.links:
            if e["relation"] in ANCESTRY:
                self.parents[e["source"]].add(e["target"])

    def file(self, node_id):
        return self.nodes[node_id].get("source_file", "")

    def is_file(self, node_id):
        return bool(FILE_LABEL.search(self.nodes[node_id]["label"]))

    def production(self, node_id):
        n = self.nodes[node_id]
        return n.get("file_type") == "code" and not NOT_PRODUCTION.search(n.get("source_file", ""))

    def ancestors(self, node_id):
        seen, todo = set(), list(self.parents[node_id])
        while todo:
            a = todo.pop()
            if a not in seen:
                seen.add(a)
                todo.extend(self.parents[a])
        return seen

    def where(self, node_id):
        n = self.nodes[node_id]
        return f"{n.get('source_file')}:{n.get('source_location', 'L1').lstrip('L')}"


def aligned(features, threshold, skip):
    """Pairs whose rarity-weighted shared neighbours reach the threshold."""
    count = collections.Counter(x for f in features.values() for x in f)
    total = len(features)

    def weight(x):
        return math.log(total / count[x])

    seeds = collections.defaultdict(set)
    for key, f in features.items():
        for x in f:
            if count[x] <= COMMON_NEIGHBOUR:
                seeds[x].add(key)
    pairs = set()
    for keys in seeds.values():
        pairs.update(itertools.combinations(sorted(keys), 2))
    found = []
    for a, b in pairs:
        if skip(a, b):
            continue
        shared, union = features[a] & features[b], features[a] | features[b]
        score = sum(weight(x) for x in shared) / sum(weight(x) for x in union)
        if score >= threshold and any(kind == "uses" for kind, _ in shared):
            found.append((score, a, b, shared))
    return sorted(found, key=lambda p: (-p[0], p[1], p[2]))


def symbol_features(g):
    uses = collections.defaultdict(set)
    used_by = collections.defaultdict(set)
    members = collections.defaultdict(set)
    for e in g.links:
        s, t, rel = e["source"], e["target"], e["relation"]
        if rel in USES and g.production(s):
            uses[s].add(t)
            used_by[t].add(g.file(s))
        elif rel == "imports" and g.is_file(s) and g.production(s):
            used_by[t].add(g.file(s))
        elif rel in {"contains", "method"} and not g.is_file(s):
            members[s].add(t)
    for owner, ms in members.items():
        for m in ms:
            uses[owner] |= uses[m]
    features = {}
    for i, n in g.nodes.items():
        if not g.production(i) or g.is_file(i) or n["label"].startswith("."):
            continue
        own = g.file(i)
        f = {("uses", t) for t in uses[i] if g.file(t) != own} | {("used by", f) for f in used_by[i] if f != own}
        if len(f) >= MIN_NEIGHBOURS:
            features[i] = f
    return features, uses


def file_features(g):
    deps = collections.defaultdict(set)
    classes = collections.defaultdict(set)
    for e in g.links:
        s, t, rel = e["source"], e["target"], e["relation"]
        if not g.production(s):
            continue
        if rel in USES | {"imports", "imports_from"} and g.file(t) != g.file(s):
            deps[g.file(s)].add(t)
        elif rel in ANCESTRY:
            classes[g.file(s)].add(s)
    features = {f: {("uses", t) for t in d} for f, d in deps.items() if len(d) >= MIN_NEIGHBOURS and not f.endswith("/index.ts")}
    return features, classes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--graph", type=Path, default=Path("graphify-out/graph.json"))
    ap.add_argument("--out", type=Path, default=Path("graphify-out/FRACTURE_CANDIDATES.md"))
    args = ap.parse_args()
    g = Graph(args.graph)
    accepted = load_accepted()

    def symbol_key(i):
        return f"{g.nodes[i]['label']}@{g.file(i)}"

    sym_features, uses = symbol_features(g)

    def skip_symbols(a, b):
        return (
            g.file(a) == g.file(b)
            or b in uses[a]
            or a in uses[b]
            or bool(g.ancestors(a) & g.ancestors(b))
            or f"pair:{'|'.join(sorted([symbol_key(a), symbol_key(b)]))}" in accepted
        )

    symbols = aligned(sym_features, SYMBOL_ALIGNED, skip_symbols)

    f_features, f_classes = file_features(g)

    def skip_files(a, b):
        related = any(g.ancestors(x) & g.ancestors(y) for x in f_classes[a] for y in f_classes[b])
        return related or f"pair:{a}|{b}" in accepted

    files = aligned(f_features, FILE_ALIGNED, skip_files)
    files = [p for p in files if len(p[3]) >= 5]

    doc_edges = sum(1 for e in g.links if e.get("contributor") == LINKER)

    def shared_text(shared):
        names = sorted(f"{kind} {g.nodes[x]['label'] if x in g.nodes else x}" for kind, x in shared)
        return "; ".join(names[:6]) + ("; …" if len(names) > 6 else "")

    out = [
        "# Fracture candidates",
        "",
        f"From `graph.json` at commit `{g.commit}`, AST only. Pairs connected to nearly the same things, "
        "so a search for one name misses the other. Read both sides of each pair against `GLOSSARY.md` "
        "and `docs/north-star/`. If they do one job, add an Open entry to `docs/architecture/fracture-ledger.md` "
        "citing both with `ref:label:` links. If not, add the key and the reason to "
        "`.claude/skills/fracture-audit/accepted.tsv`.",
        "",
        f"{len(symbols)} aligned symbol pairs · {len(files)} aligned file pairs · {len(accepted)} accepted · "
        f"{doc_edges} doc-to-code edges in the graph",
        "",
    ]
    if doc_edges == 0:
        out += ["**The graph holds no doc-to-code edges. Run `.claude/skills/plan-with-graph/graph_refresh.sh`.**", ""]
    out += ["## Aligned symbols", ""]
    for score, a, b, shared in symbols:
        key = "|".join(sorted([symbol_key(a), symbol_key(b)]))
        out.append(f"- {score:.2f} `{g.nodes[a]['label']}` `{g.where(a)}` and `{g.nodes[b]['label']}` `{g.where(b)}`")
        out.append(f"  - shared: {shared_text(shared)}")
        out.append(f"  - key: `pair:{key}`")
    out += ["", "## Aligned files", ""]
    for score, a, b, shared in files:
        out.append(f"- {score:.2f} `{a}` and `{b}`")
        out.append(f"  - shared: {shared_text(shared)}")
        out.append(f"  - key: `pair:{a}|{b}`")
    args.out.write_text("\n".join(out) + "\n", encoding="utf-8")
    print(f"{args.out}: {len(symbols)} symbol pairs, {len(files)} file pairs, {doc_edges} doc edges")


if __name__ == "__main__":
    main()
