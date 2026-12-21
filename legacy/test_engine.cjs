'use strict';

// Deterministic architecture tests. No benchmark worlds or labels are loaded.
// Run with node test_engine.cjs from the unpacked project.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const graph = require('./graph.json');
const {Network, Pool, pack, compile, mobius} = require('./engine.js');
let passed = 0;
function check(name, run) {
  run();
  console.log('PASS ' + (++passed) + '  ' + name);
}
const zero = x => x.every(y => y === 0);
const near = (x,y) => assert.ok(Math.abs(x-y)<1e-12, 'Expected ' + x + ' near ' + y);
const bounded = (xs, lo=-1, hi=1) => assert.ok(xs.every(x => Number.isFinite(x) && lo<=x && x<=hi));
const arbitrary = cue => Array.from({length:16}, (_,t) =>
  Object.freeze([t===0 ? cue : 0, +(t===15), 0, t%2, 1]));
const run = (net, frames) => frames.map(obs => net.step(obs));
const table = file => fs.readFileSync(path.join(__dirname, 'connectome_data','source',
  'celegans_connectome_'+file), 'utf8').trim().split(/\r?\n/).map(line => line.trim().split(/\s+/));

check('All source rows, layer IDs and node labels survive compilation in order', () => {
  const labels = table('nodes.txt').slice(1);
  const layers = table('layers.txt').slice(1);
  const rows = table('multiplex.edges');
  assert.equal(labels.length,279);
  assert.equal(new Set(graph.labels).size,279);
  assert.equal(rows.length,5863);
  for (const [j, [id, label]] of labels.entries()) {
    assert.equal(+id,j+1);
    assert.equal(label,graph.labels[j]);
  }
  assert.deepEqual(layers.map(r => r[1]),graph.layers);
  const t = compile(graph,false);
  assert.equal(t.N,279);
  assert.equal(t.E,5863);
  const sums = new Float64Array(t.N);
  for (const [j,row] of rows.entries()) {
    const [l,a,b,w] = row.map(Number);
    assert.equal(w,1);
    assert.deepEqual(graph.arcs[j],[a-1,b-1,l-1]);
    assert.equal(t.src[j],a-1);
    assert.equal(t.dst[j],b-1);
    assert.ok(t.w[j]>0);
    sums[b-1] += t.w[j];
  }
  for (const x of sums) near(x,1);
});

check('Shuffle changes origins and preserves both degrees per site per layer', () => {
  const a=compile(graph,false), b=compile(graph,true);
  assert.deepEqual(b,compile(graph,true));
  assert.deepEqual(a.dst,b.dst);
  assert.deepEqual(a.w,b.w);
  for (let l=0;l<3;l++) {
    const edges = graph.arcs.map((_,j)=>j).filter(j=>graph.arcs[j][2]===l);
    assert.equal(edges.length, [1031,1639,3193][l]);
    assert.ok(edges.some(j=>a.src[j]!==b.src[j]));
    const counts = ids => {
      const histogram = new Uint32Array(a.N);
      for (const e of edges) histogram[ids[e]]++;
      return histogram;
    };
    for (const dir of ['src','dst']) assert.deepEqual(counts(a[dir]),counts(b[dir]));
  }
});

check('Invalid routes, illegal configurations and non-finite signals fail explicitly', () => {
  assert.throws(()=>compile({labels:[],arcs:[]}));
  for (const route of [[0,1,0],[-1,0,1],[0,0,3],[0,0,.5]]) {
    assert.throws(()=>compile({labels:['A'],arcs:[route]}));
  }
  for (const options of [{n:0},{n:4},{n:2.5},{n:3,mask:8},{mask:-1},{mask:1.1}]) {
    assert.throws(()=>new Network(graph,options));
  }
  const net = new Network(graph);
  for (const obs of [null,[],[0,0,0,0], [0,0,0,0,0,1],...[NaN,Infinity,-1.1,2,'1'].map(x=>[0,x,0,0,1])]) {
    assert.throws(()=>net.step(obs));
  }
  assert.equal(net.stepIndex,0);
  assert.throws(()=>new Network(graph,{},[[1],[2],[3]]).step(arbitrary(1)[0]));
  assert.throws(()=>new Network(graph,{},Array(3).fill(Array(21).fill(NaN))).step(arbitrary(1)[0]));
});

check('Signed packet saturation, scalar slots and quantisation precision', () => {
  const out = new Int8Array(8).fill(9);
  pack(out,1,[55,-3,-.25,.25,3],1,1,-1,-1);
  assert.deepEqual([...out],[9,-127,-32,32,127,127,-127,9]);
  for (let i=-500;i<=500;i++) {
    const x=i/500;
    pack(out,1,[x,x,x,x],0,x,x,-1);
    for (const q of out.slice(1,7)) {
      assert.ok(Math.abs(q)<=127 && Math.abs(q/127-x)<=.5/127+1e-12);
    }
  }
  for (let k=0;k<4;k++) {
    pack(out,1,[-1,1,-1,1],0,1,1,k);
    assert.deepEqual([...out.slice(1,7)],Array.from({length:6},(_,j)=>j===k?(k%2?127:-127):0));
  }
});

check('One-tick peer inbox excludes self, stale and future packets and distinguishes zero from silence', () => {
  const cell = new Network(graph,{n:3}).cells[0];
  cell.tick=4;
  const data = Int8Array.from([127,-127,0,0,0,0]);
  const valid = {src:1,tick:3,data};
  cell.receive([null,{...valid,tick:2},{...valid,tick:4},{...valid,tick:5},
    {...valid,src:0},{...valid,data:data.slice(1)}]);
  assert.ok(zero(cell.incoming));
  cell.receive([valid,null]);
  const active=cell.incoming[0];
  near(active,.34*.94);
  cell.receive([valid,{src:2,tick:3,data:new Int8Array(6)}]);
  near(cell.incoming[0],active/2);
  cell.receive([]);
  assert.ok(zero(cell.incoming));
});

check('Synchronous update is independent of the order in which cells advance', () => {
  const x = new Network(graph,{n:3}), y = new Network(graph,{n:3});
  for (const frame of arbitrary(-1)) {
    const mail = y.cells.map(c=>c.sent);
    x.encode(frame);
    for (const cell of y.cells.slice().reverse()) cell.advance(frame,mail);
    assert.deepEqual(x.cells,y.cells);
  }
});

check('A cue reaches a blind actuator at t+1 only, with no peer vote in the readout', () => {
  const a = new Network(graph,{n:3,blind:true});
  const b = new Network(graph,{n:3,blind:true});
  a.step(arbitrary(-1)[0]);
  b.step(arbitrary(1)[0]);
  assert.deepEqual(a.cells[0],b.cells[0]);
  assert.ok(a.cells[1].sent.data[0]<0 && b.cells[1].sent.data[0]>0);
  a.step(arbitrary(1)[1]);
  b.step(arbitrary(1)[1]);
  assert.ok(a.cells[0].incoming[0]<0 && b.cells[0].incoming[0]>0);
  assert.ok(a.cells[0].recall[0]<0 && b.cells[0].recall[0]>0);
  const W = Array.from({length:3},()=>Array(21).fill(0));
  W[0][0]=.01;
  W[1][5]=-1;
  W[2][5]=1;
  const custom = new Network(graph,{n:3,blind:true},W);
  assert.equal(custom.step(arbitrary(1)[0]),0);
  assert.ok(custom.cells.slice(1).every(c=>c.logits[2]>c.logits[0]));
});

check('All cue masks for 1–3 cells on a synthetic sequence, plus muted peer control', () => {
  for (const n of [1,2,3]) for (let mask=0;mask<2**n;mask++) {
    const pair = [-1,1].map(cue=>run(new Network(graph,{n,mask}),arbitrary(cue)));
    if (mask===2**n-1) assert.deepEqual(pair[0],pair[1]);
    else {
      assert.ok(pair.every(xs=>zero(xs.slice(0,15))));
      assert.deepEqual(pair.map(xs=>xs[15]),[1,2]);
    }
  }
  const muted = new Network(graph,{n:3,blind:true,mute:true});
  const twin = new Network(graph,{n:3,blind:true,mute:true});
  for (let i=0;i<16;i++) {
    assert.equal(muted.step(arbitrary(-1)[i]),twin.step(arbitrary(1)[i]));
    assert.deepEqual(muted.cells[0],twin.cells[0]);
  }
});

check('Graph cut leaves activated receptors but blocks all currents and sensory readout', () => {
  const a = new Network(graph,{cut:true}), b = new Network(graph,{cut:true});
  for (const frame of arbitrary(1)) {
    a.step(frame);
    b.step([0,0,0,0,1]);
    assert.deepEqual(a.cells[0].features,b.cells[0].features);
    assert.ok(zero(a.cells[0].flux));
    assert.ok(a.cells[0].h.every(zero));
  }
  assert.ok(!zero(a.cells[0].msg));
  const chain = new Network({labels:['A','B','C','D'],arcs:[[0,1,0],[1,2,1],[2,3,2]]});
  chain.step([1,0,0,0,1]);
  const f=chain.cells[0].flux;
  assert.ok(f[4]>0 && f[8]>0 && f[12]===0); // Two rounds, no same-round cascade.
});

check('Memory, surprise and plain ablation operate independently', () => {
  const pool = new Pool();
  pool.integrate([1,0,0,0],false);
  near(pool.surprise,1/8);
  const initial = pool.held[0];
  assert.ok(initial>0);
  pool.integrate([0,0,0,0],false);
  near(pool.held[0],initial*.992);
  pool.integrate([1,0,0,0],false);
  pool.integrate([-1,0,0,0],false);
  near(pool.surprise,2/8);
  assert.ok(pool.held[0]<0);
  const x=mobius([.45,0],[.1,.2]);
  assert.ok(x[0]>.45 && x[1]>0 && Math.hypot(...x)<1);
  const plain=new Network(graph,{plain:true});
  run(plain,arbitrary(-1));
  assert.ok(plain.cells[0].pools.every(p=>zero(p.memory)));
  assert.ok(zero(plain.cells[0].osc));
});

check('New network isolation, full reset, exact replay and per-step reset ablation', () => {
  const a=new Network(graph,{n:3}), b=new Network(graph,{n:3});
  const frames=arbitrary(1);
  const first=run(a,frames);
  assert.deepEqual(b.cells,new Network(graph,{n:3}).cells);
  a.reset();
  assert.equal(a.stepIndex,0);
  assert.deepEqual(a.cells,b.cells);
  assert.deepEqual(run(a,frames),first);
  run(b,frames);
  assert.deepEqual(a.cells,b.cells);
  const forget=new Network(graph,{reset:true});
  for (const obs of frames) {
    const fresh=new Network(graph);
    assert.equal(forget.step(obs),fresh.step(obs));
    assert.deepEqual(forget.cells[0].features,fresh.cells[0].features);
    assert.equal(forget.cells[0].tick,1);
  }
});

check('Finite, bounded states and independent compartments during 512 synthetic ticks', () => {
  let seed=819;
  const draw=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/2147483648)-1;
  for (const scalar of [false,true]) {
    const net=new Network(graph,{n:3,scalar});
    for (let t=0;t<256;t++) {
      const action=net.step([draw(),draw(),draw(),draw(),1]);
      assert.ok([0,1,2].includes(action));
      for (const c of net.cells) {
        assert.equal(c.tick,t+1);
        assert.equal(c.pools.length,4);
        assert.equal(c.h.length,6);
        assert.equal(c.segments.length,3);
        assert.ok(c.segments.every(x=>x.length===4));
        assert.equal(c.features.length,21);
        assert.equal(c.msg.length,279*6);
        assert.equal(c.sent.tick,t);
        assert.equal(c.sent.src,c.id);
        assert.equal(c.sent.data.length,6);
        bounded(c.msg,-127,127);
        bounded(c.sent.data,-127,127);
        if (scalar) assert.ok(c.sent.data.filter(x=>x!==0).length<=1);
        bounded(c.flux,scalar?-4.00001:-1.00001,scalar?4.00001:1.00001);
        bounded(c.myelin,.08,.98);
        for (const v of [c.v,c.osc,c.phase,c.incoming,c.recall,...c.h,...c.segments.flat(),...c.taps,...c.axons]) {
          bounded(v);
        }
        for (const pool of c.pools) {
          bounded(pool.held);
          bounded(pool.memory);
          bounded([pool.atp,pool.ca,pool.surprise,...pool.regulator],0,1);
        }
        bounded(c.features,-2,2); // The signed two-point determinant can span [-2,2].
        assert.ok(c.logits.every(Number.isFinite));
      }
    }
  }
});

console.log(passed + ' architecture checks passed');
