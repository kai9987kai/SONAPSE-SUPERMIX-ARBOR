'use strict';
const {Network}=require('./engine.js'),g=require('./graph.json'),W=require('./world.js'),report=require('./results/benchmark.json'),assert=require('node:assert/strict');
const runs={};
for (const key of ['single','trio_blind','trio_blind_mute']){
 const row=report.manifest.find(r=>r.pair==='delayed-00'), net=new Network(g,report.options[key]);
 const world=new W(row,1,'detour'), frames=[];
 while(!world.end) {
    const obs=world.observe(), action=net.step(obs);
    world.advance(action);
    const cells=net.cells.map(c=>({input:c.input[0],recall:c.recall[0],mail:c.incoming[0],release:c.sent.data[0],scores:c.logits}));
    frames.push({tick:world.t,obs,action,x:world.x,y:world.y,end:world.end,cells});
 }
 assert.deepEqual(frames.map(f=>f.action),report.episodes[key].detour.find(r=>r.pair===row.pair&&r.cue===1).actions);
 runs[key]=frames;
}
console.log(JSON.stringify(runs));
