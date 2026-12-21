'use strict';
// Development-only tests. No held-out layout or evaluation output is read.
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {Session,course,graph}=require('./v2.js');
const legacy=require('./legacy/engine.js');
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex');
const before=hash(graph), reference=legacy.compile(graph,false);
const original=new legacy.Network(graph);
const originalDigest=hash(original.top);
const blank=()=>({events:[],offset:0,gate:null});
const event=(key,sign,valid=true)=>({key,sign,valid});
const pulse=(...events)=>({...blank(),events});
const zero=a=>a.every(x=>x===0);
const first=s=>s.controller.cells[0];
const keys=(o,ks)=>assert.deepEqual(Object.keys(o).sort(),ks.slice().sort());
let passed=0;
function test(name,fn){fn();console.log('PASS',++passed,name);}
function run(s,callback=()=>{}){
  while(!s.world.end){
    const t=s.world.t;
    assert.ok(t<s.world.row.length+20);
    const a=s.step();
    assert.equal(s.world.t,t+1);
    assert.ok([-1,0,1].includes(a));
    callback(s);
  }
  return s;
}
function fingerprint(s) {
  return hash([s.world.t,s.world.x,s.world.y,s.world.end,s.world.history,
    s.action,s.observation,s.controller.packets,s.controller.cells.map(c=>[
      c.logits,c.bank,c.stamp,c.sent,c.h,c.myelin,c.shortcuts,c.grown,c.pruned,c.top.E,
      createHash('sha256').update(c.v).update(c.flux).digest('hex')])]);
}

test('Separate sessions have reproducible dynamics and private state',()=>{
  const a=new Session({seed:201}), b=new Session({seed:201}), noise=new Session({seed:202});
  assert.deepEqual(a.world.row,b.world.row);
  assert.notDeepEqual(a.world.row,noise.world.row);
  for(const [x,y] of [[first(a),first(b)],[first(a),a.controller.cells[1]]]){
    for(const name of ['v','bank','stamp','flux','elig','myelin']) assert.notEqual(x[name].buffer,y[name].buffer);
    for(const name of ['src','dst','w']) assert.notEqual(x.top[name].buffer,y.top[name].buffer);
    assert.notEqual(x.pools[0].memory.buffer,y.pools[0].memory.buffer);
    assert.notEqual(x.shortcuts,y.shortcuts);
  }
  const fresh=fingerprint(b);
  const saved=first(a).top.w[0];first(a).top.w[0]=9;
  assert.equal(first(b).top.w[0],saved);first(a).top.w[0]=saved;
  run(a,s=>{
    if(s.world.t===1) assert.equal(fingerprint(b),fresh);
    if(!noise.world.end) noise.step();
    b.step();
    assert.equal(fingerprint(b),fingerprint(s));
  });
  assert.equal(a.world.end,'success');assert.equal(b.world.end,'success');
  assert.throws(()=>a.step(),/finished/i);
});

test('Controller cannot see seed, course or answer via options or observations',()=>{
  const forbid=['seed','mode','row','answers','history','world','maxPoints'];
  for(const policy of ['arbor','latch','last','reactive']){
    const s=new Session({seed:203,policy,mode:'reverse'});
    for(const c of [s.controller,...s.controller.cells]){
      for(const prop of forbid) {
        assert.ok(!(prop in c.o));assert.ok(!(prop in c));
      }
    }
    run(s,({observation:o})=>{
      keys(o,['events','offset','gate']);
      if(o.gate) keys(o.gate,['first','second','priority']);
      for(const e of o.events)keys(e,['key','sign','valid']);
    });
  }
  const x=new Session({seed:204}),y=new Session({seed:205,mode:'blackout'});
  const obs=pulse(event(0,1),event(1,-1));
  for(const frame of [obs,blank(),blank()]){
    assert.equal(x.controller.step(frame),y.controller.step(frame));
    assert.deepEqual(first(x).bank,first(y).bank);
    assert.deepEqual(first(x).flux,first(y).flux);
  }
});

test('Channel slices, full reception, blocked actuator and tagged decoys',()=>{
  const obs=pulse(event(0,1),event(1,-1),event(2,1));
  for(const n of [1,2,3])for(const split of [true,false])for(const blind of [true,false]){
    const s=new Session({seed:206,n,split,blind});
    s.controller.step(obs);
    for(const [i,c] of s.controller.cells.entries()){
      const expected=blind&&i===0?[]:split?[obs.events[i]]:obs.events;
      assert.deepEqual(c.lastEvents,expected);
      assert.deepEqual(c.changed,expected.map(e=>e.key));
      for(const e of expected)assert.equal(Math.sign(c.bank[e.key]),e.sign);
    }
  }
  const s=new Session({seed:206,n:1,split:false});
  s.controller.step(obs);
  const c=first(s),prior=c.bank[0];
  s.controller.step(pulse(event(0,-1,false)));
  assert.ok(c.lastEvents.length===1&&c.lastEvents[0].valid===false);
  assert.equal(c.sent.mask,0);assert.deepEqual(c.changed,[]);
  assert.equal(c.bank[0],prior*.995);assert.equal(c.stamp[0],0);
  s.controller.step(pulse(event(0,-1,true)));
  assert.ok(c.bank[0]<0);assert.equal(c.stamp[0],2);
});

test('One-hop peer delivery is delayed, mute blocks it, stale and future packets are excluded',()=>{
  for(const fault of ['clean','mute','stale','future']){
    const s=new Session({seed:207,mute:fault==='mute'});
    const c=s.controller,[a,b]=c.cells;
    c.step(pulse(event(1,-1)));
    assert.ok(b.bank[1]<0);assert.equal(a.bank[1],0);assert.equal(a.received,0);
    assert.equal(b.sent.tick,0);assert.equal(b.sent.mask,2);
    if(fault==='stale') b.sent.tick=-1;
    if(fault==='future') b.sent.tick=1;
    c.step(blank());
    const delivered=fault==='clean';
    assert.equal(a.received,+delivered);
    assert.equal(a.stamp[1],delivered?0:-1);
    assert.equal(Math.sign(a.bank[1]),delivered?-1:0);
    assert.equal(a.sent.mask,0);
    c.step(blank());assert.equal(a.received,0);
  }
  // A local correction arriving with an earlier peer message wins.
  const full=new Session({seed:207,split:false});
  full.controller.step(pulse(event(1,1)));
  full.controller.step(pulse(event(1,-1)));
  assert.ok(first(full).bank[1]<0);
  assert.equal(first(full).stamp[1],1);
  assert.equal(first(full).inmask,0);
});

test('Only the following tick can use new links and their current is measurable',()=>{
  const make=plastic=>new Session({seed:208,n:1,split:false,plastic,lesion:true});
  const a=make(true), fixed=make(false), ablated=make(true), obs=pulse(event(0,1));
  for(const s of [a,fixed,ablated]){
    s.controller.step(obs);
    assert.ok(zero(first(s).flux));assert.equal(first(s).top.E,reference.E);
  }
  const newLinks=first(a).shortcuts.map(x=>({...x}));
  assert.ok(newLinks.length>0);
  assert.deepEqual(newLinks,first(ablated).shortcuts);
  assert.deepEqual(first(a).v,first(fixed).v);
  assert.equal(first(fixed).shortcuts.length,0);
  // Same past internal states, remove only the proposed edges before the next tick.
  first(ablated).shortcuts=[];
  for(const s of [a,fixed,ablated]) s.controller.step(obs);
  const c=first(a);
  assert.equal(c.top.E,reference.E+newLinks.length);
  assert.ok(!zero(c.flux));assert.ok(c.bank[0]>0);
  assert.ok(zero(first(fixed).flux));assert.ok(zero(first(ablated).flux));
  assert.equal(first(fixed).bank[0],0);assert.equal(first(ablated).bank[0],0);
  for(const [i,link] of newLinks.entries()){
    const j=reference.E+i;
    assert.equal(c.top.src[j],link.src);assert.equal(c.top.dst[j],link.dst);
    assert.equal(c.top.w[j],link.weight);
    assert.ok(c.flux[4*link.dst]>0);
  }
  for(let j=0;j<reference.E;j++){
    assert.equal(c.top.w[j],reference.src[j]%2?reference.w[j]:0);
  }
});

test('Growth, expiry and competition stay bounded and conserve link counts',()=>{
  const s=new Session({seed:209,mode:'reverse'});
  const existing=new Set(graph.arcs.map(([i,j])=>i*reference.N+j));
  let peak=0;
  run(s,()=>{
    for(const c of s.controller.cells){
      peak=Math.max(peak,c.shortcuts.length);
      assert.ok(c.shortcuts.length<=36&&c.top.E<=reference.E+36);
      assert.equal(c.grown-c.pruned,c.shortcuts.length);
      assert.equal(new Set(c.shortcuts.map(x=>x.dst)).size,c.shortcuts.length);
      for(const q of c.shortcuts){
        assert.ok(q.age>=0&&q.age<15&&q.weight>.25&&q.weight<=1.1);
        assert.equal(q.src%2,0);assert.equal(q.dst%2,1);
        assert.ok(!existing.has(q.src*reference.N+q.dst));
      }
      for(const arr of [c.v,c.bank,c.flux,c.logits,c.elig,...c.h])assert.ok(arr.every(Number.isFinite));
    }
  });
  assert.equal(peak,36);
  for(const c of s.controller.cells)assert.ok(c.pruned>0&&c.grown>36);
  const cut=new Session({seed:209,cut:true});
  run(cut,()=>{
    for(const c of cut.controller.cells){
      assert.ok(zero(c.flux)&&zero(c.bank));assert.equal(c.grown,0);assert.equal(c.top.E,reference.E);
    }
  });
  assert.equal(cut.world.end,'timeout');assert.equal(cut.world.t,cut.world.row.length+20);
});

test('Changing an observable priority reverses the chosen side under conflict',()=>{
  for(const policy of ['arbor','latch','last','reactive']){
    for(const priority of [false,true]){
      const s=new Session({seed:210,policy,n:1,split:false});
      const c=s.controller;
      c.step(pulse(event(0,1),event(1,-1)));
      c.step(pulse(event(0,-1,false)));
      const a=c.step({...blank(),gate:{first:0,second:1,priority}});
      assert.equal(a,priority&&['arbor','latch'].includes(policy)?1:-1);
      if(policy==='arbor'){
        assert.equal(Math.sign(first(s).features[5]),priority?1:-1);
        assert.equal(Math.sign(first(s).features[6]),priority?-1:1);
      }
    }
  }
});

test('All modes score six gates from the last valid signal and ignore distractors',()=>{
  let conflicts=0,aligned=0,flips=0,hidden=0;
  for(const mode of ['storm','relay','reverse','blackout']){
    const s=new Session({seed:211,mode,policy:'latch'}), w=s.world;
    const row=course(211,mode);
    const signs=[0,0,0];
    run(s,()=>{
      if(mode==='blackout')assert.ok(!s.observation.events.some(e=>e.key===row.blackout));
    });
    assert.equal(w.history.length,6);assert.equal(w.pushes,3);
    assert.deepEqual(w.row,row);
    let total=0,max=0;
    const schedule=row.events.slice();
    for(const [i,g] of row.gates.entries()){
      while(schedule.length&&schedule[0].y<=g.y){
        const e=schedule.shift();
        if(e.valid){
          if(signs[e.key]&&signs[e.key]!==e.sign)flips++;
          signs[e.key]=e.sign;
        }
      }
      const h=w.history[i], primary=signs[g.key], secondary=signs[g.alt];
      if(primary!==secondary)conflicts++;else aligned++;
      if(g.key===row.blackout){assert.equal(h.side,-1);hidden++;}
      else assert.equal(h.side,primary);
      assert.equal(h.ok,h.side===primary);
      assert.equal(h.extra,h.side===secondary);
      assert.equal(h.points,3*Number(h.ok)+Number(h.extra));
      assert.equal(h.maxPoints,primary===secondary?4:3);
      total+=h.points;max+=h.maxPoints;
    }
    assert.equal(w.points,total);assert.equal(w.maxPoints,max);
    if(mode!=='blackout')assert.equal(total,max);
  }
  assert.ok(conflicts&&aligned&&flips&&hidden);
});

test('Interventions apply with no tick advancement and replay at exact boundaries',()=>{
  const options={seed:212,n:3};
  const plan=[[0,'left'],[1,'right'],[2,'mute'],[3,'blind'],[4,'mute'],
    [4,'plastic'],[5,'lesion'],[6,'plastic'],[7,'lesion'],[7,'blind'],[8,'cut'],[9,'cut']];
  const log=[];
  function execute(events,record){
    const s=new Session({...options}),frames=[];
    let idx=0;
    while(!s.world.end){
      const t=s.world.t;
      while(idx<events.length&&events[idx][0]===t){
        const [tick,kind]=events[idx++];
        const old=s.o[kind];
        assert.equal(s.intervene(kind),true);
        assert.equal(s.world.t,t);
        if(kind==='left'||kind==='right')assert.equal(s.world.x,kind==='left'?-2:2);
        else{
          assert.equal(s.o[kind],!old);
          for(const c of s.controller.cells)assert.equal(c.o[kind],!old);
        }
        if(record)log.push([tick,kind]);
      }
      s.step();frames.push(fingerprint(s));
      if(events.length&&t===4)assert.equal(first(s).top.E,reference.E);
      if(events.length&&t===8)assert.ok(zero(first(s).flux));
    }
    assert.equal(idx,events.length);
    assert.equal(s.intervene('left'),false);
    assert.equal(s.intervene('mute'),false);
    return frames;
  }
  const a=execute(plan,true);
  assert.deepEqual(log,plan);
  assert.deepEqual(execute(JSON.parse(JSON.stringify(log)),false),a);
  assert.notDeepEqual(execute([],false),a);
  const other=new Session({seed:213,policy:'latch'});
  assert.equal(other.intervene('invalid'),false);
  assert.equal(other.intervene('plastic'),false);
  while(!other.world.observe().gate)other.step();
  assert.equal(other.intervene('left'),false);
  other.step();assert.ok(other.world.branched);
  assert.equal(other.intervene('right'),false);
});

test('No legacy wiring, reference weights or shared graph mutation',()=>{
  const fresh=new Session({seed:214,shuffle:false});
  const b=first(fresh).top;
  assert.equal(b.E,reference.E);
  for(const key of ['src','dst','w'])assert.deepEqual(b[key].slice(0,b.E),reference[key]);
  assert.equal(hash(graph),before);
  assert.equal(hash(original.top),originalDigest);
  assert.equal(hash(new legacy.Network(graph).top),originalDigest);
  const obs=[1,0,0,1,1];
  assert.equal(original.step(obs),new legacy.Network(graph).step(obs));
  assert.throws(()=>new Session({seed:215,n:4}),/invalid/i);
  assert.throws(()=>new Session({seed:215,mode:'bad'}),/invalid/i);
});
console.log(passed+' ARBOR-2 engine test groups passed.');
