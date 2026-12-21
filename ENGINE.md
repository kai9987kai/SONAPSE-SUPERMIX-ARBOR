# ARBOR-2 engine reference

[Crosscurrent](v2.js) runs one discrete decision per call. The seed determines a course. A controller with one to three cells drives a single rover, and only cell A selects actions. Each cell is a stateful software unit with many internal calculations. The graph and compartment names describe an engineering model.

## Run or replay a session

From the extracted kit directory, run this example with Node.js. The action codes are 0 for forward or wait, −1 for left and +1 for right. These differ from the original WAYFINDER codes. The example records edit boundaries before advancing the simulation. A second run with the same options and edits should produce an identical trace.

~~~js
const assert = require('node:assert/strict');
const { Session } = require('./v2.js');

function episode(options, edits = []) {
  const s = new Session(options);
  const trace = [];
  let next = 0;
  while (!s.world.end) {
    while (next < edits.length && edits[next].tick === s.world.t) {
      assert.ok(s.intervene(edits[next++].kind));
    }
    const action = s.step();
    const { t, x, y, points } = s.world;
    const bank = s.controller.cells[0]?.bank;
    trace.push({ t, x, y, action, points, memory: bank ? Array.from(bank) : null });
  }
  assert.equal(next, edits.length);
  return { outcome: s.world.end, points: s.world.points, trace };
}

const opts = { seed: 201, mode: 'storm', n: 3, split: true };
const log = [{tick: 0, kind: 'left'}, {tick: 4, kind: 'mute'},
             {tick: 9, kind: 'mute'}];
const first = episode(opts, log);
assert.deepEqual(first, episode(opts, log));
for (const policy of ['arbor', 'latch', 'last', 'reactive']) {
  const r = episode({ ...opts, policy });
  console.log(policy, r.outcome, r.points, r.trace.length);
}
~~~

Use a new Session for each independent trial. Calling step after termination throws. With no options, the defaults are seed 87, Storm, three cells, split sensors, the neural controller and plasticity enabled. Other switches start off. Seeds are unsigned 32-bit integers. The other challenge names are `relay`, `reverse` and `blackout`. The programmatic edit log above is a minimal example, independent of the viewer’s export format.

## Data and timing

All runtime state lives in JavaScript objects and typed arrays. JSON files store the fixed topology, learned coefficients and evaluation records. No database, SQL service or model server is required.

| Owner | Data and access |
|---|---|
| World | The seeded course, true signs, position, tick, pending events, gate outcomes and score remain outside the controller. Inspect them from the experiment harness only. |
| Observation | A signed offset, current events with key, sign and validity, and an optional two-key gate with a priority flag. No event is emitted twice while waiting on a row. |
| Cell | Private site voltages, incoming currents, oscillators, memory pools, somas, axons, three cue registers, source timestamps, structural eligibility traces and local links. |
| Peer mail | Source ID, emission tick, three-bit validity mask and six signed 8-bit lanes. The metadata is additional to the six-byte payload. |
| Evaluation | [Benchmark JSON](results/benchmark.json) groups episode records by condition and seed. Each records a course digest, decisions at gates, time, scores and link counts. [Protocol](PROTOCOL.md) defines comparisons and denominators. |

One step reads the current observation, computes all cells from the previous outboxes, selects an action and advances the world. The stored observation precedes the updated position. Cell timestamps count from zero. The Session strips seed and challenge name from controller options. In split mode cell index 0, 1 or 2 receives only the corresponding signal. A group of fewer than three cells therefore lacks some direct sensors. Full mode broadcasts every available event. All cells observe steering and gate metadata.

A gate orders two keys and explicitly marks which takes priority. Matching its latest valid direction earns three points. Matching the secondary direction adds one. When they conflict, the maximum is three. The best current choice is always the primary direction. This tests keyed recall, interference and priority selection. It cannot demonstrate long-term trade-off planning. Six correct primary turns and a finish are required. A run times out at course length plus 20 decisions.

## Computation inside a cell

1. **Inherited graph.** ARBOR-2 extends [ARBOR-1’s Cell](legacy/engine.js). It reuses the 279 sites, 5,863 source records, two synchronous passes, four fast-weight pools, six coupled soma channels and three segmented axons. Each cell receives private routing arrays. Site roles cycle through proximal, distal, apical and basal. Each record is traversed in file orientation. [Data notes](legacy/connectome_data/README.md) explain the original graph’s scope and direction ambiguity. The previous lab, controller and fitted terminals remain separate.
2. **Signals.** Keys 0–2 use the first three rate lanes. Lane 3 encodes steering and gate context. Quadrature lanes carry oscillator state. A tagged decoy stimulates a receptor at 23% amplitude but cannot authorise a register write. The validity tag is supplied by the world. The model does not learn to detect false evidence.
3. **Relay.** A fresh local key takes precedence over older peer information. Other eligible inputs are phase-weighted and averaged by key. Only locally observed valid events can travel onward. Self, stale and future packets are ignored. Peer data therefore travels one hop with a one-tick delay. Scalar mode selects a rotating single amplitude and changes the timing of successful delivery.
4. **Registers.** Every tick multiplies each stored value by 0.995. Fresh local or relayed evidence can overwrite the addressed register when the magnitude of the fast soma response exceeds 0.002. The new value is tanh of 86 times that signed response, scaled by a positive gain from the context and integrator axons. The stored timestamp identifies the source tick. This local state resets with the session.
5. **Structural changes.** Each site tracks a moving activity estimate from 70% of its previous estimate and 30% of the strongest current lane magnitude. Active receptor sites propose up to four shortcuts per receptor class to quiet non-receptors. Existing links compete by weight and age. Links expire at age 15 or weight at most 0.25. At most 36 shortcuts survive per cell. The next tick installs the retained links. The current flux and the newly proposed list can therefore describe successive graph states.

Disabling structural changes removes the extra pathways from computation and preserves their list for reactivation. A lesion zeros original outgoing weights from proximal and apical sites. New shortcuts can bypass this targeted disconnection. A complete cut blocks all deliveries, including shortcuts. The experiment does not model anatomical injury or regeneration.

## Fitting and motor decision

[fit.cjs](fit.cjs) uses training seeds 101–148. It alternates single-cell full sensing with three-cell split sensing across Relay, Storm and Reversals. An observation-history teacher tracks all valid keys and steers against displacement. The teacher supplies actions only during fitting. There are 2,395 teacher decisions. Each of 288 gate examples adds three masked feature views, omitting primary, secondary or both pieces of evidence while keeping the original target. These are training augmentations. They bring the design matrix to 3,259 rows without adding independent trajectories.

The ten features are bias, signed motor response, its magnitude and square, gate visibility, primary and secondary register values, their product and both absolute values. The motor response uses the strongest signed steering current with a dead zone and fast-axon gain. The observable priority flag determines register order. A linear readout fits one-hot actions by ridge regression with penalty 0.1, including the intercept. [trained.json](trained.json) contains three rows of ten coefficients rounded to ten decimals. The first maximum score selects forward, left or right in that order. Oscillators, structural rules, address selection and memory gains are engineered. Only the 30 terminal coefficients are fitted offline.

## Verification and limits

Run these commands in the kit root. The first two are read-only. The benchmark replaces the stored evaluation receipt, so retain the original for comparison. Running fit.cjs without the verification flag replaces the weights.

~~~sh
node fit.cjs --verify
node test_v2.cjs
node bench.cjs
~~~

The engine checks use development seeds 201–215. The paired benchmark evaluates 20 conditions on seeds 70001–70048. The three-cell split policy won 48/48 Storm courses, compared with 10/48 when muted. A three-register latch also won 48/48, as did one cell with all channels available. The damaged fixed graph timed out 48 times. Structural bypasses restored all 48 finishes with correct choices. The intact fixed and shuffled controls also solved every course. These results show that the relay and bypasses function on the tested generator. They leave superiority over simpler keyed memory and the need for this specific biological wiring unproven.

## Live edits

Apply edits before the next decision and record their order, including multiple edits at the same tick. An accepted edit returns true and consumes no tick. An edit after termination returns false.

| Kind | Effect |
|---|---|
| left, right | Set the offset to −2 or +2. Rejected on gates and while traversing the chosen branch. |
| mute | Toggle delivery of peer outboxes. Existing register values remain. |
| blind | Toggle A’s direct event stream. It can still receive peer mail. |
| plastic | Toggle use and adaptation of additional links. |
| lesion | Toggle the receptor disconnection and rebuild the base routing arrays. |
| cut | Toggle all graph delivery. Existing memory is retained and decays. |

Only the neural policy accepts the five toggles. For replay, preserve the initial options separately from the mutable session options and apply the accepted edits in order. To branch, replay to the chosen boundary, discard later edits and issue a new command. A display frame alone cannot recover the oscillator, memory and routing states.
