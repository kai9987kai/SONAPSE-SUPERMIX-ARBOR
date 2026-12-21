# ARBOR-2 paired benchmark

Run `node bench.cjs` from this directory with the shipped readout. The command replaces `results/benchmark.json` after all conditions finish. It performs no fitting. The same simulation code drives the live lab. This is a new environment. The original WAYFINDER measurements remain in the legacy kit.

## Fixed evaluation panel

Use the 48 consecutive seeds 70001 through 70048 for every condition. All 20 conditions start with fresh sessions, giving 960 episodes. Each seed reuses the identical course within Storm. The evaluator checks the SHA-256 of the entire generated course before stepping each session. A changed controller, sensor layout or link setting must leave this digest unchanged. The evaluator never passes the course, answers or seed to the decision method.

The default is three cells with split sensors, working communication and structural plasticity on Storm. Unless stated otherwise each row changes only the listed setting. Every controller has the same opportunity to observe lateral displacement and gate queries. Sensor access changes which signals each cell can receive directly. Only A drives.

| Condition IDs | Change | Purpose |
|---|---|---|
| full1, full2, full3 | One, two or three cells, each observing every available channel | Compare group size without expanding sensor coverage |
| split1, split2, split3 | One, two or three cells, one channel per cell | Measure the joint effect of group size and channel access |
| mute | Suppress peer delivery | Isolate what A can do without the relay |
| fixed | Disable structural changes | Intact graph control |
| lesion, lesionFixed | Disconnect base routes from proximal and apical sites, plasticity on or off | Measure the value of extra routes under this specific fault |
| shuffle, scalar, cut, reset | Individually shuffle base routes, restrict signal lanes, cut graph delivery or clear state each tick | Probe dependence on each mechanism |
| latch, last, reactive | Replace the neural policy by three slots per cell, one slot per cell or current-step evidence including one-tick mail | Compare with simpler keyed-memory controls |
| reverse, relay, blackout | Use a different event schedule or hide a channel | Separate challenges, each with all three cells and split sensors |

All routes in the graph use numerical messages. The simple controls use the same visible event fields with a one-tick relay and hand-written steering. They do not pay for the graph, quantisation or a fitted motor readout. These are functional reference points. They do not match compute cost. Shuffled wiring is a single perturbation. Scalar mode changes both signal content and transmission cadence. Damage targets a known set of receptors and the plastic mechanism can add bypasses around that cut. A successful repair result alone would not establish generic damage tolerance.

## Outcomes and data

* **Episode success** requires reaching the finish with all six primary decisions correct. Both partial runs and timeouts count as failures. The main comparison is wins divided by 48.
* **Gate accuracy** counts correct primary decisions over all scheduled gates. Each condition has 288 opportunities. Unreached gates get no credit. The reached field distinguishes wrong decisions from missing ones.
* **Points** give three for the primary preference and one for the secondary. If the two directions conflict the attainable maximum is three. Otherwise it is four. maxPoints includes every scheduled gate, including unvisited ones. reachedMax is the maximum for gates visited. Choosing every primary direction is optimal, so this measures priority handling under interference and gives no evidence of independent long-horizon planning.
* **Ticks** count every simulation decision through termination. meanTicks includes failures. **grown** and **pruned** are cumulative cell counters summed over the condition. They include links created and then removed by the cap. Reset runs sum per-tick counters because reset discards those counters. No change is carried into another episode.
* **Receipt** stores one summary per condition and one episode record per seed in episodes[id]. Each choices entry is [gate position, chosen sign, primary correct as 0 or 1, earned points, attainable points]. The source and weight digests in sha256 distinguish evaluation versions. No clock times enter the receipt.

## Paired uncertainty

Each contrast uses the same seed for A and B. For each seed subtract the success indicator of B from A. delta is the mean of those 48 differences. Multiply delta, low and high by 100 to express percentage points. better and worse count the discordant pairs, and tied counts agreements including joint failures.

The six contrasts are plastic versus fixed after damage, plastic versus fixed while intact, trio versus three-slot latch, trio versus muted trio, then trio versus one cell for split and full sensors separately. The percentile bootstrap draws 4,096 samples of 48 paired seeds with replacement using Mulberry32 seeded with 5043. Each draw keeps the whole course together. The 2.5th and 97.5th percentiles use the floor of the quantile times 4,095 as a zero-based rank. A zero-width interval can arise when every observed difference agrees. It gives no guarantee about unseen seeds. The intervals describe seed variation only, without correction for multiple contrasts or uncertainty across training runs.

These seed results become development data if used for tuning. For a new confirmatory run reserve a fresh panel and freeze the readout and protocol before inspection.
