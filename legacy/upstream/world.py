"""WAYFINDER. Only tuples produced by observe() enter a student."""
import hashlib
import json
import random
import struct
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "results"
PLAN = json.loads((ROOT / "protocol.json").read_text())
LEFT, RIGHT = 1, 2


def dump(path, data):
    path.write_bytes((json.dumps(data, indent=2, sort_keys=True, allow_nan=False) + "\n").encode())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def layout_codes():
    # Parity check columns 1..12 are distinct and nonzero, so d_min >= 3.
    for n in range(4096):
        syndrome = 0
        for i in range(12):
            if n & (1 << i):
                syndrome ^= i + 1
        if syndrome == 0:
            yield f"{n:012b}"


def manifest(delayed=False):
    rng = random.Random(PLAN["world_seed"])
    codes = list(layout_codes())
    rng.shuffle(codes)
    rows = []
    for split, count in PLAN["splits"].items():
        if split == "delayed" and not delayed:
            continue
        for i in range(count):
            code = codes.pop()
            # Fixed wide service bays at y=2 and y=12.
            widths = "1" + code[:1] + "1" + code[1:10] + "1" + code[10:]
            if split == "delayed":
                widths += "010101"
            rows.append(dict(split=split, pair=f"{split}-{i:02d}", code=code,
                             widths=[int(b)+1 for b in widths],
                             side=(-1, 1)[i % 2], first=(-1, 1)[(i // 2) % 2]))
    return rows


def variants(row):
    return (row["first"], -row["first"])


@dataclass
class World:
    row: dict
    cue: int
    mode: str = "clean"
    x: int = 0
    y: int = 0
    t: int = 0
    end: str = ""
    pushed: int = -1
    recovered: int = -1

    @property
    def length(self):
        return len(self.row["widths"])

    def observe(self):
        cue = self.cue if self.t == 0 and self.mode != "miss" else 0
        wide = self.y < self.length and self.row["widths"][self.y] == 2
        return (float(cue), float(self.y == self.length), self.x / 2, float(wide), 1.)

    def advance(self, a):
        assert not self.end and a in (0, 1, 2)
        self.t += 1
        if self.y == self.length:
            if a:
                self.x = 2*a - 3
                self.end = "success" if self.x == self.cue else "wrong"
        elif a:
            w = self.row["widths"][self.y]
            self.x = max(-w, min(w, self.x+2*a-3))
        elif self.x == 0:
            self.y += 1
            if (self.mode == "train_push" and self.y == 2) or (self.mode == "detour" and self.y == 12):
                self.x = self.row["side"] * (1 if self.mode == "train_push" else 2)
                self.pushed = self.t
        if self.pushed >= 0 and not self.x and self.recovered < 0:
            self.recovered = self.t - self.pushed
        if not self.end and self.t >= self.length + 9:
            self.end = "timeout"

    def record(self):
        return dict(pair=self.row["pair"], family=self.row["split"], cue=self.cue,
                    mode=self.mode, outcome=self.end, steps=self.t,
                    injected=self.pushed >= 0, recovery=self.recovered if self.recovered >= 0 else None)


def teacher(obs, bit):
    if obs[1]:
        if not bit:
            return None
        return LEFT if bit < 0 else RIGHT
    return LEFT if obs[2] > 0 else RIGHT if obs[2] < 0 else 0


def baseline(w, name):
    bit = 0
    actions = []
    while not w.end:
        o = w.observe()
        bit = o[0] or bit
        info = {"oracle": w.cue, "latch": bit, "rule": -1}[name]
        a = teacher(o, info or -1)
        actions.append(a)
        w.advance(a)
    return {**w.record(), "actions": actions}


def audit(rows):
    assert len(rows) == len({r["code"] for r in rows})
    for i, row in enumerate(rows):
        assert all((int(row["code"], 2) ^ int(r["code"], 2)).bit_count() >= 3 for r in rows[:i])
        for mode in ("clean", "train_push", "detour", "miss"):
            a, b = [World(row, c, mode) for c in variants(row)]
            while True:
                x, y = a.observe(), b.observe()
                if a.t or mode == "miss":
                    assert struct.pack("<5f", *x) == struct.pack("<5f", *y)
                else:
                    assert x[0] == -y[0] and x[1:] == y[1:]
                if x[1]:
                    break
                for w in (a, b):
                    w.advance(teacher(w.observe(), -1))
        for name in ("latch", "oracle", "rule"):
            wins = [baseline(World(row, c), name)["outcome"] == "success" for c in variants(row)]
            assert sum(wins) == (1 if name == "rule" else 2)
    for family in {r["split"] for r in rows}:
        group = [r for r in rows if r["split"] == family]
        assert sum(r["first"] for r in group) == sum(r["side"] for r in group) == 0
        assert sum(r["first"] * r["side"] for r in group) == 0


def smoke():
    primary = manifest()
    assert primary == manifest()
    audit(primary)
    rows = manifest(True)
    assert rows[:len(primary)] == primary
    audit(rows)
    fixture = json.loads((ROOT/"fixture.json").read_text())
    assert baseline(World(fixture["layout"], -1, "detour"), "latch") == fixture["expected"]
    return rows


if __name__ == "__main__":
    rows = smoke()
    print(f"PASS: {len(rows)} geometry groups, clean/miss/both pushes, paired forks, three rules and fixed replay. No training.")
