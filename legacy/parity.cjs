'use strict';
const assert=require('node:assert/strict'),Wayfinder=require('./world.js'),{Network}=require('./engine.js');
const graph=require('./graph.json'), r=require('./results/benchmark.json');
let steps=0, episodes=0, baseline=0;
for(const [key,modes] of Object.entries(r.episodes)) for(const rows of Object.values(modes)) for(const ep of rows) {
  const w=new Wayfinder(r.manifest.find(row=>row.pair===ep.pair),ep.cue,ep.mode);
  const net=r.baselines.includes(key)?null:new Network(graph,r.options[key]);
  for(const a of ep.actions) {
    if(net){assert.equal(net.step(w.observe()),a); steps++;}
    w.advance(a);
  }
  assert.equal(w.end,ep.outcome); assert.equal(w.t,ep.steps);
  assert.equal(w.pushed>=0,ep.injected); assert.equal(w.recovered<0?null:w.recovered,ep.recovery);
  net?episodes++:baseline++;
}
console.log(JSON.stringify({episodes,steps,baseline_world_replays:baseline,discrepancies:0}));
