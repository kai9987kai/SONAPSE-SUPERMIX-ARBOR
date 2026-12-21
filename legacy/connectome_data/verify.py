"""Audit the unmodified CoMuNeLab data and notices with only the standard library."""
from pathlib import Path
from collections import Counter, defaultdict
import hashlib
import json


ROOT = Path(__file__).resolve().parent
FILES = {
    "celegans_connectome_multiplex.edges": "04ca397e2d46a23def3c5ffb39c4a7ac61e04e9b647bfa15b64e62c6d4839807",
    "celegans_connectome_layers.txt": "30e2b854fee7206899dce2e9182ee8eee30a74217ea4129f17c3de0d2692d749",
    "celegans_connectome_nodes.txt": "36ad8ddf92d1b340d275ddda602f7af96b506ff19c7df8b34200de4d547d78c8",
    "README.md": "8c460c2d5a69f64f32a26a6d9345be1c1cab9343ed49159a836bf05f4e666a76",
    "LICENSE_dbcl-10.txt": "4ba29303b8f63348bd6488219ebf3c7684f5ce16cd2616f3935c94e3c5853380",
    "LICENSE_odbl-10.txt": "d9685b90fa7d223f5cb0e7f57d00d5b63de69638c9de0340be2e7cf4dc6ecab3",
}


def reachable(graph, origin=1):
    pending, seen = [origin], {origin}
    while pending:
        for node in graph[pending.pop()]:
            if node not in seen:
                seen.add(node)
                pending.append(node)
    return seen


def audit():
    files = {}
    for name, expected in FILES.items():
        blob = (ROOT / "source" / name).read_bytes()
        if hashlib.sha256(blob).hexdigest() != expected:
            raise ValueError(f"SHA-256 mismatch in {name}")
        files[name] = blob.decode("utf-8-sig").splitlines()

    def labels(field):
        return {int(i): label for i, label in (
            line.split() for line in files[f"celegans_connectome_{field}.txt"][1:]
        )}

    nodes = labels("nodes")
    layers = labels("layers")
    if set(nodes) != set(range(1, 280)) or len(set(nodes.values())) != 279:
        raise ValueError("Node labels must be unique and IDs must run from 1 to 279")
    if layers != {1: "ElectrJ", 2: "MonoSyn", 3: "PolySyn"}:
        raise ValueError("Unexpected layers")

    arcs = {key: set() for key in layers}
    counts, fwd, rev = Counter(), defaultdict(set), defaultdict(set)
    for row in files["celegans_connectome_multiplex.edges"]:
        key, left, right, weight = map(int, row.split())
        if left not in nodes or right not in nodes or key not in layers or weight != 1:
            raise ValueError(f"Invalid row {row}")
        if (left, right) in arcs[key]:
            raise ValueError(f"Repeated ordered pair in one layer {row}")
        arcs[key].add((left, right))
        counts[left, right] += 1
        fwd[left].add(right)
        rev[right].add(left)
    return {
        "verified_files": len(FILES),
        "nodes": len(nodes),
        "total_rows": sum(counts.values()),
        "distinct_ordered_pairs": len(counts),
        "ordered_pairs_by_layer_count": dict(sorted(Counter(counts.values()).items())),
        "all_nodes_in_both_columns": set(fwd) == set(rev) == set(nodes),
        "strongly_connected_as_ordered": reachable(fwd) == reachable(rev) == set(nodes),
        "layers": {
            layers[key]: {
                "rows": len(pairs),
                "rows_with_reciprocal_including_self": sum((b, a) in pairs for a, b in pairs),
                "unique_unordered_pairs_including_self": len({(min(a, b), max(a, b)) for a, b in pairs}),
                "self_loops": sorted(nodes[a] for a, b in pairs if a == b),
            }
            for key, pairs in arcs.items()
        },
    }


if __name__ == "__main__":
    print(json.dumps(audit(), indent=2))
