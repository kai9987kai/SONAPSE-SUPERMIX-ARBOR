# SONAPSE × SUPERMIX · ARBOR-1

A rate-based synthetic neuron with an entire 279-site multiplex graph inside its dendrites. One cell solves a delayed cue task. Two or three copies share context through the same numerical code used inside the cell. The design demonstrates a functioning signal path. It does not establish that these mechanisms beat simpler alternatives.

## Start here

Open **ARBOR-1.html** in a current browser with JavaScript enabled. Everything required for simulation is embedded. Desktop browsers are the simplest way to run a downloaded local HTML file. The lab opens just after the first observation in delayed-00. Use Restart for the unobserved initial state. Change cell count, cue, layout, environment or intervention to calculate a new episode.

1. Press Step until the cue disappears. Use the site selector or tap a dot. Isolate links shows the selected site's incident records. Gold lines leave the site, green lines enter. Degree counts describe the underlying topology even with delivery cut.
2. Select Architecture and Try the relay. A's sensor is blocked. Only B and C see the direction. Restart and step twice. Compare A's peer input and memory before and after muting peers. The same exercise works with two cells.
3. Test results presents precomputed Python-world outcomes. The live tab computes a new trajectory with the same controller and an independent JS world mirror. It precomputes the trajectory locally for scrubbing. The controller itself receives only one observation at a time. Export trace includes the scenario, the current prefix and source hashes. Export results saves the recorded controller and latch controls as CSV.

See the illustrated **ARBOR-1-Architecture.pdf**. The full mechanics and source links are below. This is a standalone experiment. No changes to existing SONAPSE or SUPERMIX projects are required.

## Reproduce

Extract the whole archive first. Use Python 3.10+ and a modern Node.js supporting CommonJS, built-in test modules and current JavaScript. The recorded versions were Python 3.12.16 and Node 24.24.0. No pip or npm packages, GPU, API keys, downloads or background service are required. Run from this directory. On Windows replace python3 with py -3 if needed.

~~~sh
python3 -B verify.py
python3 -B verify.py --rerun
~~~

The first command checks stored digests when SHA256SUMS is present, recompiles the graph in memory, reproduces the fitted readout, validates the assembled file and example, tests the engine and UI logic, and checks the original world and dataset. The second also runs training, evaluation and parity again in a temporary copy. It compares the records and action sequences, independent of runtime version metadata. Keep Python assertions enabled. Byte-level checks target the recorded runtime and LF file endings. Platform-dependent JSON or maths-library differences may need investigation on other versions.

For experiments, make a separate working copy. The following low-level commands regenerate files. Changing code or regenerating receipts will intentionally invalidate the distributed SHA256SUMS. Keep the original for comparison.

~~~sh
python3 -B compile_graph.py
python3 -B train.py
python3 -B evaluate.py --dev
python3 -B evaluate.py
python3 -B relay_control.py
node example.cjs
node parity.cjs
python3 -B build.py
node test_engine.cjs
node test_ui.cjs
~~~

The initial weights file is shipped and loaded by the module, even during feature extraction. Keep it in place when retraining. The encoding path does not read any action weights. For a new research split, isolate development data before judging results. The shipped held-out layouts are now public and have been inspected.

## Integration

~~~js
const {Network} = require('./engine.js');
const graph = require('./graph.json');
const policy = new Network(graph, {n: 3, mask: 1});
const action = policy.step([1, 0, 0, 0, 1]);
console.log(action, policy.cells[0].recall[0]);
policy.reset();
~~~

Use one new Network or call reset() at the start of **each** episode. Pass exactly five finite numbers bounded by ±1. Their order is cue, fork, lateral displacement divided by two, width flag and constant one. Action IDs are 0 forward, 1 left and 2 right. A new task needs a matching observation adapter, features and readout training. This is not a drop-in policy for arbitrary SUPERMIX environments.

| Option | Meaning |
|---|---|
| n | 1, 2 or 3 cells. A alone controls the world. |
| mask | Bit i erases the cue in cell i. The low bit is A. |
| blind | Same as setting A's bit. |
| mute | Discard all incoming peer packets. |
| cut | Suppress all graph deliveries. The sensors then have no path to the output. |
| reset | Clear all cell state and mail before each observation. |
| shuffle | Seed 1789 permutes source IDs within each layer, preserving both degrees. Repeated edges and self-loops are allowed. |
| scalar | Send a rotating single amplitude per source, with fourfold internal gain and no phase. The six-slot storage remains allocated. |
| plain | Joint intervention removing the custom recurrent and plastic grafts. The two-pass nonlinear graph and axon transforms remain. |

## Component inventory

One software neuron means one Cell object with one external action interface. It contains many interacting state variables. Multiplicity applies to the modelled functional parts. There is no simulation of every cellular organelle, membrane protein, nucleus, neurotransmitter or ion channel.

| Part per cell | Implemented function |
|---|---|
| 279 dendritic sites | Site index modulo 4 assigns 70 proximal, 70 distal, 70 apical and 69 basal sites. This assignment is synthetic. Each has four rate lanes and an oscillator state pair. |
| 5,863 route records | Three multiplex layers, with a fixed per-layer gain, two synchronous updates and four signed currents per destination. |
| Four local pools | Each pool integrates incoming currents, holds a 4 × 4 engram, a signed activity mask, calcium-like and energy-like traces, and two slow gain regulators. |
| Six vector somas | Fast, slow, context, predictive, integrator and burst, each with four components. Bidirectional old-state coupling prevents accidental same-step feedback. |
| Three axons | Three initiation stages, three adaptive two-tap conduction mixes, 12 retained segment states, and six side inputs. Each axon carries a four-component signal. |
| Terminals | Three action scores and one context release per cell. A group has no trained external coordinator, averaging of action scores or majority vote. |

There are 11,726 graph-record visits per cell per decision in the intact model. A trio has 837 independently evolving dendritic sites and 35,178 record visits per decision. The static routing table and frozen readout can be shared. Dynamic state is private. Each cell's message scratch space has 279 × 6 = 1,674 bytes. Its voltage, flux and oscillator arrays together hold 2,790 Float64 values or 22,320 bytes. These counts exclude graph tables, the rest of the state, JavaScript object overhead and the live viewer. This is a larger computation than a scalar neuron or the WAYFINDER latch.

## Signal path and equations

**Input and packets.** At the start of tick t the network snapshots the previous outboxes. A cell excludes its own packets and any packet whose source tick is not t−1. Peer payloads are averaged after an oscillator-alignment gate. The apical gains are [0.34, 0.018, 0.018, 0.018] for sustained context and transient telemetry. This is a task-specific inductive bias. Unattenuated peer feedback caused stale steering after a shove during development. No hidden cue, target, row identifier, displacement intervention or teacher output enters the cell. The observation mask only removes information.

For both internal and external signals, each lane uses q(x) = round(127 × clip(x,−1,1)). The first four lanes encode amplitudes. The last two encode real and imaginary oscillator components. The Hopf-inspired update rotates a damped two-component state and adds local drive. An alignment dot product changes conductance. There are no physical wave or quantum claims. A peer packet includes source and tick outside its six-byte payload. Topology and schedule supply that information for internal routes. A null peer packet contributes nothing and is excluded from the divisor. The protocol is a local adaptation of earlier work, with no wire compatibility claim.

**Routing.** Compile every source record once into a zero-based [source, destination, layer] triple, preserving row orientation and order. Incoming weights are normalised by the sum of the layer gains at each destination. Each graph pass freezes outgoing messages, sums all incoming currents, then updates site rates synchronously using a bounded tanh target and a drive-dependent leak. The second pass pools only transmitted currents. The full graph is therefore in the causal path. The sites are grouped by floor(index/4) modulo 4 for pooling. The selected file describes an undirected network but contains many reverse rows. There are 4,577 distinct ordered pairs across layers, including three self-loops. Row orientation is an engineering convention. No biological direction is inferred.

**Memory.** A pool thresholds the magnitude of each of its four inputs at 0.05. Positive and negative evidence occupy distinct bits. Surprise is popcount(mask XOR previousMask)/8. Activity and surprise drive two slow regulators. All columns decay by 0.992. For each active receptor k the one-hot key selects a column and applies M[:,k] ← clip(M[:,k] + η (u − M[:,k])). The rate η combines Hamming surprise, energy and prediction error and is capped at 0.98. Readout takes the diagonal plus a small off-diagonal coactivation term. This is local online state, cleared at episode boundaries. Saturation and bounded traces are engineering limits, not a proof of asymptotic stability.

**Somas and axons.** The fast and slow channels are coupled through previous states. Context combines current and memory through bounded Möbius addition on the unit ball. The predictor takes two relaxation steps and disagreement attenuates its input to the integrator. Each of fast, context and integrator drives one axon. Burst, slow and predictor provide their side inputs, respectively. Segment 2 receives a mixture of the present and previous initiation signal. Segment 3 receives a collateral and bounded recurrence. All four segments advance in a fixed within-tick order. An external packet carries the context axon only. Internal graph passes and peer time are separate clocks.

**Fitting.** On 24 training layouts, collect the observation-history teacher's clean and one-cell training shove trajectories for both cues. The resulting 96 trajectories contain 1,584 labelled states. Features include the bias, 12 axon outputs, seven bilinear or squared terms, and an antisymmetric temporal cue–width feature, with 21 features total including all interaction terms. See engine.js project() for the exact ordering. Solve (XᵀX + 0.15 I)W = XᵀY using partial pivoting, one-hot targets and a regularised bias. Store three rows of 21 coefficients rounded to ten decimal places. Freeze these 63 coefficients for every condition. Nothing else is fitted offline. This is supervised imitation with custom features. The one-bit teacher is only used to generate training examples and compare baselines.

## Evidence and interpretation

The official measurements here use unmodified Python WAYFINDER from the pinned source, driven by bridge.cjs. The new study does not follow the full upstream promotion protocol. The browser uses world.js and the identical engine. parity.cjs checks that mirror against the Python receipts under Node. The 3,360 model episodes reproduce 69,600 decisions. The remaining 576 baseline episodes replay their actions through the mirrored world. The separate relay control adds 768 episodes. The 12 engine tests and five UI test groups are included. The UI checks use DOM and canvas stubs. No visual verification in a browser or phone is claimed.

| Frozen controller | Clean | Two-cell shove | Cue omitted |
|---|---:|---:|---:|
| Single, pair or trio, each | 96/96 | 96/96 | 48/96 |
| One-bit latch | 96/96 | 96/96 | 48/96 |
| Reactive rule | 48/96 | 48/96 | 48/96 |
| Reset each tick or plain, each | 48/96 | 48/96 | 48/96 |
| Graph cut | 0/96 | 0/96 | 0/96 |
| One shuffled graph or scalar, each | 96/96 | 96/96 | 48/96 |

In the three-cell shove experiment, with only A's cue erased, the connected trio won 96/96 and the muted trio 48/96. Connected cells solved both cues on 48/48 layout pairs, muted cells on 0/48. Every mask with at least one intact cue solved all 96. All three blind gave 48. The aggregate 720/768 equally weights all eight masks on the same layouts. A simple one-tick relay between three ternary latches matched 720/768. The cells demonstrate information transfer, and the result is compatible with straightforward redundancy.

This experiment has one environment seed, one fixed model, one topology shuffle and a narrow one-bit requirement. Repeated cues and masks share layouts. Cutting the graph disconnects sensors by construction. It cannot establish topological specificity. The rotating scalar control also changes the channel schedule and gain. It is not a bandwidth-matched compression benchmark. Frozen interventions test dependence, not the best accuracy of retrained alternatives.

**Next falsifiable question.** Can the graph preserve several independently timed cues through collisions and late contradictory messages at equal state and communication cost? Test independent layout families with regenerated seeds. Compare pooled latches, a small recurrent network, many degree-matched shuffles, and single-graft removals with and without refitting. Measure paired success, both-cue completion, timeouts, state bytes, payload and end-to-end latency. Reserve the new test set before tuning. Only a repeatable advantage against these controls would support a stronger architectural claim.

## Design lineage and data rights

These are CPU adaptations of selected mechanisms. The project does not import every previous implementation or claim to reproduce their original benchmark results.

- [Sonapse-LAB custom neuron families](https://github.com/kai9987kai/Sonapse-LAB/blob/738ffb8eafe89dd20b9c927537ac231e33387c81/synapse/custom_neurons.py) inspired fast weights, prospective relaxation, myelin-like delay, Hopf dynamics, metabolic gating and hyperbolic coincidence. [DSAG](https://github.com/kai9987kai/Sonapse-LAB/blob/738ffb8eafe89dd20b9c927537ac231e33387c81/synapse/dsag/model.py) supplied the coupled soma and axon branch pattern.
- [SONAPSE-CONNECTOME](https://github.com/kai9987kai/SONAPSE-CONNECTOME/blob/a2be712a4fe0dac8e360069edc7740b4e9e37595/sonapse_connectome/neurons/multi_soma.py) informed the four roles and six soma channels. The secondary role here is predictive.
- [SPECTRA packets](https://github.com/kai9987kai/SONAPSE-SPECTRA/blob/e8ff99a7609a09672b93a8bbe21266356b53cb35/src/sonapse_spectra/protocol/packet.py), [NeuroWave-X2](https://github.com/kai9987kai/Sonapse-LAB/blob/738ffb8eafe89dd20b9c927537ac231e33387c81/synapse/neurowave_x2/packets.py) and [PARALLAX](https://github.com/kai9987kai/SONAPSE-SUPERMIX-PARALLAX/blob/8fa39f85664ad89b6d35033883e03b14a6f0c362/v1/parallax/packet.py) informed the vector, clock and missing-data conventions.
- [BTSP](https://github.com/kai9987kai/Sonapse-LAB/blob/738ffb8eafe89dd20b9c927537ac231e33387c81/synapse/frontier/btsp.py) informed the bit-mask comparison. Its use here to gate a local delta update is a design choice. [GEOMETRIA](https://github.com/kai9987kai/SONAPSE-SUPERMIX-GEOMETRIA/tree/8121afe9b90d825aa3edff739eef28a852866a01) inspired the antisymmetric temporal feature.
- [WAYFINDER](https://github.com/kai9987kai/SONAPSE-SUPERMIX-WAYFINDER/tree/9799fb2563106ff5ede52ff033dc218daedb95e6) supplied the tester. See upstream/LICENSE and WAYFINDER-source.json.
- [CoMuNeLab C. elegans Multiplex Connectome](https://github.com/CoMuNeLab/C-elegans-Multiplex-Connectome/tree/9d6d48af4eb6acef31ad9999e22fbd27c2ce210b) via [SONAPSE-ONEIRIS](https://github.com/kai9987kai/SONAPSE-ONEIRIS/tree/c56db8fe2608a09ee3699bb5efa363a37af41dfa/datasets/celegans). See connectome_data/README.md for data attribution, source papers, integrity checks and the included ODbL and DbCL 1.0 texts. Adapted database tables retain those terms. This is the complete selected 279-node multiplex dataset, a subset of the animal's nervous system.
- For the biological motivation only, [Polsky, Mel & Schiller (2004)](https://doi.org/10.1038/nn1253) measured nonlinear dendritic integration. The synthetic arrangement in this project goes substantially beyond that finding.
