"""Run the pinned WAYFINDER world against independent JS controllers.

Python 3.10+ and Node.js, no third-party packages. Use --dev for train/tune
layouts only. The default benchmark uses test and delayed layouts only.
"""
import argparse
import hashlib
import json
import platform
import statistics
import subprocess
import tempfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent
BATCH_SIZE = 48
OPTIONS = {
    "single": {},
    "duo": {"n": 2},
    "trio": {"n": 3},
    "reset": {"reset": True},
    "cut": {"cut": True},
    "scalar": {"scalar": True},
    "plain": {"plain": True},
    "shuffle": {"shuffle": True},
}
STRESS = {
    "blind": {"blind": True},
    "trio_blind": {"n": 3, "blind": True},
    "trio_blind_mute": {"n": 3, "blind": True, "mute": True},
    "trio_blind_scalar": {"n": 3, "blind": True, "scalar": True},
    "trio_mute": {"n": 3, "mute": True},
    **{f"mask{i}": {"n": 3, "mask": i} for i in range(2, 8)},
}
BASELINES = ("rule", "latch")


def file_hash(path):
    return hashlib.sha256((ROOT / path).read_bytes()).hexdigest()


def verify_sources():
    source = json.loads((ROOT / "WAYFINDER-source.json").read_bytes())
    pinned = {item["path"]: item["sha256"] for item in source["files"]}
    if set(pinned) != {f"upstream/{f}" for f in ("world.py", "protocol.json", "fixture.json", "LICENSE")}:
        raise ValueError("Incomplete WAYFINDER manifest")
    for path, digest in pinned.items():
        if file_hash(path) != digest:
            raise ValueError(f"WAYFINDER source mismatch: {path}")
    paths = ["evaluate.py", "bridge.cjs", "engine.js", "graph.json", "weights.json", "WAYFINDER-source.json"]
    return source["commit"], {**pinned, **{path: file_hash(path) for path in paths}}


def exchange(worker, request):
    worker.stdin.write(json.dumps(request, separators=(",", ":"), allow_nan=False) + "\n")
    worker.stdin.flush()
    reply = worker.stdout.readline()
    if not reply:
        raise RuntimeError("Node worker stopped before returning its batch")
    return json.loads(reply)


def play(worker, worlds, options):
    """Send no world metadata or labels to the agent, even during stress tests."""
    records = []
    for i in range(0, len(worlds), BATCH_SIZE):
        batch = worlds[i:i + BATCH_SIZE]
        count = exchange(worker, {"count": len(batch), "options": options})
        if count != len(batch):
            raise RuntimeError("Worker rejected session initialisation")
        actions = [[] for _ in batch]
        while any(not w.end for w in batch):
            obs = [None if w.end else w.observe() for w in batch]
            reply = exchange(worker, obs)
            if not isinstance(reply, list) or len(reply) != len(batch):
                raise RuntimeError("Batch alignment error")
            for w, a, history in zip(batch, reply, actions):
                if w.end:
                    if a is not None:
                        raise RuntimeError("Action after termination")
                    continue
                if type(a) is not int or a not in (0, 1, 2):
                    raise ValueError("Invalid action")
                history.append(a)
                w.advance(a)
        records.extend({**w.record(), "actions": a} for w, a in zip(batch, actions))
    return records


def counts(episodes):
    pairs = defaultdict(list)
    for e in episodes:
        pairs[e["pair"]].append(e)
    if any(sorted(e["cue"] for e in p) != [-1, 1] for p in pairs.values()):
        raise ValueError("Every layout must have two opposite cues")
    times = [e["recovery"] for e in episodes if e["recovery"] is not None]
    return {
        "wins": sum(e["outcome"] == "success" for e in episodes),
        "total": len(episodes),
        "both": sum(all(e["outcome"] == "success" for e in p) for p in pairs.values()),
        "pairs": len(pairs),
        "wrong": sum(e["outcome"] == "wrong" for e in episodes),
        "timeouts": sum(e["outcome"] == "timeout" for e in episodes),
        "mean_steps": statistics.mean(e["steps"] for e in episodes),
        "injected": sum(e["injected"] for e in episodes),
        "recovered": len(times),
        "median_recovery": statistics.median(times) if times else None,
    }


def summarise(episodes, splits, variant, mode):
    # Equal observations on both cue twins should give identical actions
    # without a cue path. This is a check for leakage or state carryover.
    if mode == "miss" or variant in ("blind", "trio_blind_mute", "mask7"):
        for a, b in zip(episodes[::2], episodes[1::2]):
            if a["pair"] != b["pair"] or a["actions"] != b["actions"]:
                raise ValueError(f"Unequal actions on indistinguishable cue twins: {variant} {mode}")
    return {
        **counts(episodes),
        "by_split": {s: counts([e for e in episodes if e["family"] == s]) for s in splits},
    }


def evaluate(dev):
    if not __debug__:
        raise RuntimeError("The upstream audit needs Python assertions. Run without -O.")
    commit, hashes = verify_sources()
    from upstream import world

    splits = ("train", "tune") if dev else ("test", "delayed")
    modes = ("clean", "train_push", "detour", "miss") if dev else ("clean", "detour", "miss")
    manifest = world.manifest() if dev else world.smoke()
    rows = [r for r in manifest if r["split"] in splits]
    if dev:
        world.audit(rows)
    for s in splits:
        if sum(r["split"] == s for r in rows) != world.PLAN["splits"][s]:
            raise ValueError(f"Incorrect number of layouts in {s}")

    options = {**OPTIONS, **STRESS}
    summary, episodes = {}, {}
    node_version = subprocess.check_output(["node", "--version"], text=True).strip()
    with subprocess.Popen(
        ["node", "bridge.cjs"], cwd=ROOT, text=True, encoding="utf-8",
        stdin=subprocess.PIPE, stdout=subprocess.PIPE,
    ) as worker:
        try:
            for variant in (*BASELINES, *options):
                summary[variant], episodes[variant] = {}, {}
                for mode in (("detour",) if variant in STRESS else modes):
                    worlds = [world.World(r, cue, mode) for r in rows for cue in world.variants(r)]
                    if variant in BASELINES:
                        records = [world.baseline(w, variant) for w in worlds]
                    else:
                        records = play(worker, worlds, options[variant])
                    result = summarise(records, splits, variant, mode)
                    summary[variant][mode] = result
                    episodes[variant][mode] = records
                    print(f"{variant:18} {mode:11} {result['wins']:3}/{result['total']}  "
                          f"both cues {result['both']:2}/{result['pairs']}", flush=True)
            worker.stdin.close()
            if worker.wait(timeout=10):
                raise RuntimeError("Node worker exited with an error")
        finally:
            if worker.poll() is None:
                worker.kill()
    if hashes != verify_sources()[1]:
        raise RuntimeError("Source files changed during evaluation")
    return {
        "schema": 1, "run": "dev" if dev else "benchmark",
        "wayfinder_commit": commit, "sha256": hashes,
        "versions": {"python": platform.python_version(), "node": node_version},
        "world_seed": world.PLAN["world_seed"], "splits": splits, "manifest": rows,
        "baselines": BASELINES, "options": options, "summary": summary, "episodes": episodes,
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dev", action="store_true", help="Use only train and tune layouts")
    report = evaluate(parser.parse_args().dev)
    path = ROOT / "results" / (report["run"] + ".json")
    path.parent.mkdir(exist_ok=True)
    data = (json.dumps(report, separators=(",", ":"), allow_nan=False) + "\n").encode()
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        temporary.write(data)
    Path(temporary.name).replace(path)
    print(f"{path.name}  SHA-256 {file_hash(path)}")


if __name__ == "__main__":
    main()
