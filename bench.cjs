// ARBOR-2 deterministic paired evaluation. Node standard library only.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {Session} = require('./v2.js');

const seeds = Array.from({length:48}, (_,i) => 70001+i);
const defaults = {mode:'storm',n:3,split:true,policy:'arbor',plastic:true,
  mute:false,blind:false,lesion:false,shuffle:false,scalar:false,cut:false,reset:false};
const conditions = [
  ...[1,2,3].map(n=>['full'+n,'Full sensors · '+n,{n,split:false}]),
  ...[1,2,3].map(n=>['split'+n,'Split sensors · '+n,{n}]),
  ['mute','Peers muted',{mute:true}],
  ['fixed','Fixed graph',{plastic:false}],
  ['lesion','Damage + plasticity',{lesion:true}],
  ['lesionFixed','Damage + fixed graph',{lesion:true,plastic:false}],
  ['shuffle','Shuffled graph',{shuffle:true}],
  ['scalar','Scalar messages',{scalar:true}],
  ['cut','Graph cut',{cut:true}],
  ['reset','Reset each tick',{reset:true}],
  ['latch','Three-slot latch',{policy:'latch'}],
  ['last','One-slot latch',{policy:'last'}],
  ['reactive','Reactive',{policy:'reactive'}],
  ['reverse','Reversal',{mode:'reverse'}],
  ['relay','Relay',{mode:'relay'}],
  ['blackout','Blackout',{mode:'blackout'}]
].map(([id,label,changes])=>({id,label,opts:{...defaults,...changes}}));
const contrasts = [
  ['repair','Structural plasticity after damage','lesion','lesionFixed'],
  ['intact','Structural plasticity while intact','split3','fixed'],
  ['memory','Trio vs three-slot latch','split3','latch'],
  ['mail','Trio vs muted trio','split3','mute'],
  ['sensors','Trio vs one cell, split sensors','split3','split1'],
  ['capacity','Trio vs one cell, full sensors','full3','full1']
];
const digest=data=>createHash('sha256').update(data).digest('hex');
const hashes=()=>Object.fromEntries(['bench.cjs','v2.js','fit.cjs','trained.json',
  'legacy/engine.js','legacy/graph.json','legacy/weights.json']
  .map(f=>[f,digest(fs.readFileSync(path.join(__dirname,f)))]));
const sum=(rows,key)=>rows.reduce((s,row)=>s+row[key],0);
const round=n=>Math.round(n*1e6)/1e6;

function run(opts,seed) {
  const sim=new Session({...opts,seed}), w=sim.world;
  const gates=w.row.gates.length;
  const layout=digest(JSON.stringify(w.row));
  let ticks=0, grown=0, pruned=0;
  while(!w.end) {
    assert.ok(++ticks<=1024,'Unterminated run');
    sim.step();
    // Reset mode replaces every cell each tick, resetting internal counters too.
    if(opts.reset||w.end) {
      grown+=sum(sim.controller.cells,'grown');
      pruned+=sum(sim.controller.cells,'pruned');
    }
  }
  const h=w.history, reached=h.length;
  assert.ok(['success','partial','timeout'].includes(w.end));
  assert.ok(gates===6 && reached<=gates && w.t===ticks);
  assert.ok(h.every(g=>typeof g.ok==='boolean' && Number.isFinite(g.points) &&
    Number.isFinite(g.maxPoints) && g.points<=g.maxPoints));
  const correct=h.filter(g=>g.ok).length;
  if(w.end==='success') assert.equal(correct,gates);
  const reachedMax=sum(h,'maxPoints'),maxPoints=w.maxPoints;
  assert.ok(Number.isFinite(maxPoints)&&maxPoints>=reachedMax);
  if(reached===gates) assert.equal(maxPoints,reachedMax);
  assert.ok(Number.isSafeInteger(grown)&&Number.isSafeInteger(pruned));
  return {seed,layout,outcome:w.end,ticks,correct,reached,gates,
    points:sum(h,'points'),maxPoints,reachedMax,grown,pruned,
    choices:h.map(g=>[g.y,g.side,+g.ok,g.points,g.maxPoints])};
}

function summaryOf(condition,rows) {
  const total=rows.length, wins=rows.filter(r=>r.outcome==='success').length;
  return {...condition,wins,total,correct:sum(rows,'correct'),gates:sum(rows,'gates'),
    reached:sum(rows,'reached'),meanTicks:round(sum(rows,'ticks')/total),
    points:sum(rows,'points'),maxPoints:sum(rows,'maxPoints'),reachedMax:sum(rows,'reachedMax'),
    timeouts:rows.filter(r=>r.outcome==='timeout').length,
    grown:sum(rows,'grown'),pruned:sum(rows,'pruned')};
}

const bootstrap={seed:5043,replicates:4096,unit:'paired episode seed',metric:'success fraction A minus B'};
function compare([id,label,a,b],episodes) {
  const d=episodes[a].map((u,i)=>{
    const v=episodes[b][i];
    assert.equal(u.seed,v.seed);
    assert.equal(u.layout,v.layout,'Unmatched layout');
    return Number(u.outcome==='success')-Number(v.outcome==='success');
  });
  let state=bootstrap.seed;
  // Mulberry32, identical resampling indices across contrasts.
  const pick=()=>{
    let t=state=(state+0x6D2B79F5)>>>0;
    t=Math.imul(t^(t>>>15),t|1);
    t^=t+Math.imul(t^(t>>>7),t|61);
    return Math.floor(((t^(t>>>14))>>>0)/4294967296*d.length);
  };
  const samples=Array.from({length:bootstrap.replicates},()=>{
    let s=0;
    for(let i=0;i<d.length;i++) s+=d[pick()];
    return s/d.length;
  }).sort((a,b)=>a-b);
  const percentile=q=>round(samples[Math.floor((samples.length-1)*q)]);
  const better=d.filter(x=>x>0).length,worse=d.filter(x=>x<0).length;
  return {id,label,a,b,delta:round((better-worse)/d.length),
    low:percentile(.025),high:percentile(.975),better,worse,tied:d.length-better-worse};
}

function evaluate() {
  const sha256=hashes(), episodes={}, summary=[];
  for(const condition of conditions) {
    const {id,opts}=condition;
    const rows=episodes[id]=seeds.map(seed=>run(opts,seed));
    if(opts.mode==='storm') assert.deepEqual(rows.map(r=>r.layout),episodes.full1.map(r=>r.layout));
    const s=summaryOf(condition,rows);
    summary.push(s);
    console.log(id.padEnd(14),s.wins+'/'+s.total,'success,',s.correct+'/'+s.gates,'gates,',s.timeouts,'timeouts');
  }
  assert.deepEqual(hashes(),sha256,'Source files changed during evaluation');
  const comparison=contrasts.map(c=>compare(c,episodes));
  return {schema:1,seeds,sha256,summary,comparison,bootstrap,episodes};
}
if(require.main===module) {
  const result=evaluate();
  const data=JSON.stringify(result)+'\n';
  const out=path.join(__dirname,'results','benchmark.json');
  fs.mkdirSync(path.dirname(out),{recursive:true});
  fs.writeFileSync(out,data);
  console.log('benchmark.json SHA-256',digest(data));
}
module.exports={seeds,conditions,compare,evaluate};
