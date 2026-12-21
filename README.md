# ARBOR-2 · SONAPSE × SUPERMIX

Open **ARBOR-2.html** in a current browser. The file contains the controller, two live visualisations, fitted parameters, the topology and licences, the results and an exact copy of ARBOR-1. No install, server or network is required for the lab. A downloaded HTML file needs a JavaScript-capable browser. Some mobile document previews display only static content.

## See the mechanism

1. Start the default three-cell run on seed 87. If reduced motion is enabled, press **Run**. Pause or use **Step** to inspect one tick at a time. Continuous mode advances to a new seed after a finish. Turn it off to hold a single episode.
2. Watch channel 2 arrive in B on tick 3 and reach A on tick 4. The three memory cards display what each cell currently holds. A steers the rover. A new valid signal overwrites only its addressed channel. A crossed-out token is a tagged distractor.
3. Pause at a gate. Examine the priority and secondary requests, motor scores, and stored directions. Select a cell then a site on its diagram. Use **Isolate** to see the incident routes. Change the lane to inspect a single signal or the motor response.
4. Drag the timeline to an earlier boundary. **Latest** restores the current endpoint. Stepping, resuming or performing an accepted intervention at that boundary creates a branch. The lab reconstructs the state from the initial conditions and retained edits. Export first if you want the discarded future.
5. Try **Damage + fixed** and **Damage + repair** under model controls using the same seed. Gold links are new routes. They are eligible on the following tick. You can toggle damage, plasticity or peer messages during the run or push the rover on a straight tile. Previously written memory survives a mute.
6. Open **Results**. Compare complete deliveries with gate accuracy. **Try** runs the selected neural setting on measured seed 70001. The CSV contains all twenty conditions. **ARBOR-1** restores the original WAYFINDER lab, experiments, inspector, playback, exports and instructions. If embedded documents are blocked, use Save ARBOR-1 or open legacy/ARBOR-1.html directly.

## Live and recorded data

The simulation makes one new decision at a time. The displayed position is the state after that decision. Tokens describe the observation before the move. The diagrams interpolate measured values. The branch shapes are a layout aid, with a sample of active routes in overview and all enabled incident routes in focus. Light pulses are a rendering of rate changes. They are not measured biological spikes.

The current run export is JSON with initial settings, ordered edit boundaries, a prefix of observed frames, site activity, register values, messages, scores, structural changes, source hashes, site names and notices. The controller is deterministic on the tested runtime. To reconstruct internal state, instantiate Session with the saved settings. At each boundary apply edits where at equals the current tick, in array order, then step until throughTick. Include edits at the final boundary. The compact previous-run download retains only the immediately preceding seed after an advance. No data is sent to a service.

A video of seed 87 is supplied separately for quick viewing. It uses the same state transitions and canvas routines, with additional labels and a shortened playback clock.

## Evidence

Crosscurrent is a new local tester built for ARBOR-2. The unchanged upstream WAYFINDER tester and results remain in legacy. All 960 ARBOR-2 benchmark episodes use the same frozen neural readout or an explicit control. Each setting runs 48 seeds with six priority gates per course. A successful delivery requires a finish and six correct primary choices.

| Signal storm setting | Deliveries | Correct gates |
|---|---:|---:|
| Full sensors, 1, 2 or 3 cells, each | 48/48 | 288/288 |
| Split sensors, 1 cell | 10/48 | 206/288 |
| Split sensors, 2 cells | 19/48 | 243/288 |
| Split sensors, 3 cells | 48/48 | 288/288 |
| Split trio, no peer messages | 10/48 | 206/288 |
| Split trio, damage and growth | 48/48 | 288/288 |
| Split trio, damage and fixed wiring | 0/48 | 0/288 |
| Split trio, shuffled wiring | 48/48 | 288/288 |
| Simple three-slot latch | 48/48 | 288/288 |

The trio has access to more sensor channels than a single split cell. The full-sensor control shows that one cell can solve the task when given all three signals. The lesion is deliberately severe and specific. It disconnects the original receptor outputs, so a successful bypass cannot establish general self-repair. The simple latch and one topology shuffle match the intact design. Validity tags and priorities are provided by the environment. These are functional tests of memory, communication and growth, with no claim of superior intelligence. Every failure remains in [the episode records](results/benchmark.json).

## Reproduce

Use Node.js 22 or newer. Recorded runs used Node 24.24.0. Run commands from the extracted root. The main verification path uses built-in Node modules only.

~~~sh
node verify.cjs
node verify.cjs --rerun
~~~

The quick command checks checksums, recompiles the offline file in memory, refits the 30 coefficients in memory, tests the controller and UI logic and checks the saved summaries. The second command also recalculates all 960 episodes and compares the entire receipt digest. The original kit needs Python 3.10+ and Node. To also repeat the original 3,936-episode WAYFINDER evaluation, its 768 auxiliary controls and parity checks run the following command.

~~~sh
node verify.cjs --legacy
~~~

Set the PYTHON environment variable if your Python command has a different name. Keep assertions enabled. Use an untouched extraction for digest checks. The benchmark, fit and build commands without verification flags regenerate files, which will invalidate the distribution manifest. Node tests can use @napi-rs/canvas if installed, otherwise they use instrumented drawing calls. The optional film generator needs @napi-rs/canvas and ffmpeg with libx264 available.

~~~sh
node test_lab.cjs
node film.cjs demo.mp4
~~~

The test environment exercised native canvas drawing and inspected rendered frames. Interface tests use a simulated display clock and DOM doubles. They do not verify the whole CSS layout in a real browser or on an iPhone.

## Source map

- [Engine reference](ENGINE.md) covers the state equations, protocol, fitting and editable experiments. [Paired benchmark](PROTOCOL.md) covers controls, uncertainty and limitations.
- **v2.js**, **fit.cjs**, **trained.json** and **bench.cjs** contain the controller, course, training and evaluation. The controller extends the original cell implementation in legacy/engine.js.
- **activity.js** and **scene.js** render the two views. **template.html**, **style.css**, **interface.js** and **build.cjs** assemble the application. **test_lab.cjs**, **test_v2.cjs** and **verify.cjs** reproduce the checks.
- **results/** contains the raw measured results, CSV, fit metadata, test logs and legacy regression log. **legacy/** contains the complete unmodified ARBOR-1 kit and its own SHA256SUMS. The original HTML digest is f335aa63b3950740fa61c9c2810396c2d67765b0af3eae30ceb78e41b2298c86.
- The [CoMuNeLab multiplex dataset](legacy/connectome_data/README.md) is used via SONAPSE-ONEIRIS. The adapted database retains ODbL 1.0 and DbCL 1.0. The [original MIT notice](legacy/upstream/LICENSE) accompanies WAYFINDER. The included data covers 279 nonpharyngeal sites and preserves all 5,863 records in file orientation. Computational roles and geometry are synthetic.
