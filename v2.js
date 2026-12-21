/* ARBOR-2: one-tick streaming engine, shared by the offline lab and Node experiments. */
'use strict';
const ArborTwo=(()=>{
 const node=typeof module!=='undefined' && module.exports;
 const base=node?require('./legacy/engine.js'):Arbor;
 const graph=node?require('./legacy/graph.json'):ARBOR_GRAPH;
 const weights=node?require('./trained.json'):ARBOR_TRAINED;
 const {abs,min,max,tanh,sign}=Math, arr=(n,f)=>Array.from({length:n},(_,i)=>f(i));
 const zeros=n=>new Float64Array(n),clip=v=>min(1,max(-1,v));
 const defaults={seed:87,n:3,mode:'storm',split:true,policy:'arbor',mute:false,blind:false,
  plastic:true,lesion:false,shuffle:false,scalar:false,cut:false,reset:false};
 const validOptions=o=>{
  if(!Number.isInteger(o.seed)||o.seed<0||o.seed>0xffffffff||![1,2,3].includes(o.n)
    ||!['relay','storm','reverse','blackout'].includes(o.mode)
    ||!['arbor','latch','last','reactive'].includes(o.policy))throw Error('Invalid experiment configuration');
  return o;
 };
 function rng(seed){
  let a=seed>>>0;
  return ()=>{a=(a+0x6d2b79f5)|0;let x=Math.imul(a^(a>>>15),1|a);
   x=(x+Math.imul(x^(x>>>7),61|x))^x;return ((x^(x>>>14))>>>0)/4294967296;};
 }
 function course(seed,mode){
  const r=rng(seed), pick=n=>Math.floor(n*r()),flip=()=>r()<.5?-1:1;
  const signals=arr(3,flip),first=pick(3),dir=flip(), gates=[],gusts=[],events=[];
  const order=arr(3,i=>(3+first+i*dir)%3);
  const pulse=(y,key,value,valid)=>events.push({y,key,sign:value,valid});
  for(let i=0;i<3;i++){
   const k=order[i];pulse(2+i,k,signals[k],true);
  }
  const gap=mode==='relay'?5:6+pick(2);
  for(let i=0;i<6;i++){
   const y=10+gap*i,key=order[i%3],alt=order[(i+1+pick(2))%3];
   const priority=!!pick(2);
   gates.push({y,key,alt,priority});
   if(i%2===0)gusts.push({y:y-3,side:flip()});
   if(mode!=='relay'){
    const distract=(key+1+pick(2))%3;
    pulse(y-2,distract,-signals[distract],false);
    if(i>0 && (mode==='reverse'||i%2===1)){
     const which=mode==='reverse'?key:order[(i+1)%3];
     signals[which]*=-1;pulse(y-4,which,signals[which],true);
     if(mode==='reverse'){
      signals[alt]*=-1;pulse(y-4,alt,signals[alt],true);
     }
    }
   }
  }
  // Only the world sees this event schedule. Scores use the latest valid value.
  return {length:gates.at(-1).y+4,gates,gusts,events:events.sort((a,b)=>a.y-b.y),blackout:mode==='blackout'?order[1]:-1};
 }
 class World {
  constructor(o){
   this.row=course(o.seed,o.mode);this.x=0;this.y=0;this.t=0;this.end='';this.history=[];
   const ref=[0,0,0];this.maxPoints=0;
   for(const g of this.row.gates){
    for(const e of this.row.events)if(e.valid&&e.y<=g.y)ref[e.key]=e.sign;
    this.maxPoints+=3+(ref[g.key]===ref[g.alt]);
   }
   this.branched=false;this.answers=[0,0,0];this.delivered=-1;this.pushes=0;this.points=0;this.last=null;
  }
  observe(){
   if(this.end) throw Error('Episode finished');
   const events=this.delivered===this.y?[]:this.row.events.filter(e=>e.y===this.y&&e.key!==this.row.blackout);
   const g=this.row.gates.find(x=>x.y===this.y);
   // No seed, answers, row position, end state, future events or outcome supplied.
   return {offset:this.branched?0:this.x/2,events:events.map(({key,sign,valid})=>({key,sign,valid})),
     gate:g?{first:g.priority?g.key:g.alt, second:g.priority?g.alt:g.key,priority:g.priority}:null};
  }
  advance(action){
   if(this.end||![-1,0,1].includes(action))throw Error('Invalid transition');
   if(this.delivered!==this.y){
    for(const e of this.row.events) if(e.y===this.y&&e.valid)this.answers[e.key]=e.sign;
    this.delivered=this.y;
   }
   const g=this.row.gates.find(q=>q.y===this.y);
   this.t++;this.last=null;
   if(this.branched){this.branched=false;this.x=0;}
   if(g&&this.x===0){
    if(action){
     const ok=action===this.answers[g.key],extra=action===this.answers[g.alt];
     this.last={y:this.y,key:g.key,alt:g.alt,side:action,ok,extra,points:3*(+ok)+(+extra),maxPoints:3+(this.answers[g.key]===this.answers[g.alt])};
     this.history.push(this.last);this.points+=this.last.points;this.branched=true;this.x=action;this.y++;
    }
   }else if(action)this.x=max(-2,min(2,this.x+action));
   else if(!this.x){
    this.y++;
    const gust=this.row.gusts.find(q=>q.y===this.y);
    if(gust){this.x=2*gust.side;this.pushes++;}
   }
   if(this.y>=this.row.length)this.end=this.history.length===6&&this.history.every(q=>q.ok)?'success':'partial';
   else if(this.t>=this.row.length+20)this.end='timeout';
  }
 }
 function filter(obs,o,id){
  const events=obs.events.filter(e=>(!o.split||id===e.key)&&!(o.blind&&id===0));
  return {events,offset:obs.offset,gate:obs.gate};
 }
 const cap=36;
 const baseGraphs=[];
 function topology(o) {
  const b=baseGraphs[+o.shuffle]||(baseGraphs[+o.shuffle]=base.compile(graph,o.shuffle));
  const t={N:b.N,E:b.E,src:new Uint32Array(b.E+cap),dst:new Uint32Array(b.E+cap),w:zeros(b.E+cap)};
  t.src.set(b.src);t.dst.set(b.dst);t.w.set(b.w);
  // A targeted disconnection of the two receptor classes, leaving other records intact.
  if(o.lesion) for(let j=0;j<b.E;j++) if(!(t.src[j]%2)) t.w[j]=0;
  return t;
 }
 const existing=new Set(graph.arcs.map(([s,d])=>s*graph.labels.length+d));
 class Cell extends base.Cell{
  constructor(id,o){
   super(topology(o),id,o);
   this.original=this.top.E;this.shortcuts=[];this.grown=0;this.pruned=0;
   this.bank=zeros(3);this.stamp=new Int32Array(3).fill(-1);this.elig=zeros(this.top.N);
   this.lastEvents=[];this.received=0;this.sent=null;this.changed=[];this.inmask=0;
   this.input=zeros(4);this.recall=zeros(4);this.logits=[0,0,0];
  }
  wire(){
   const t=this.top;t.E=this.original;
   if(!this.o.plastic||this.o.cut)return;
   for(const link of this.shortcuts){
    t.src[t.E]=link.src;t.dst[t.E]=link.dst;t.w[t.E]=link.weight;t.E++;
   }
  }
  remodel(){
   const {v,top:t,elig}=this;
   if(!this.o.plastic||this.o.cut)return;
   const ranks=[[],[]],targets=[];
   for(let i=0;i<t.N;i++){
    const a=max(abs(v[i*4]),abs(v[i*4+1]),abs(v[i*4+2]),abs(v[i*4+3]));
    elig[i]=.70*elig[i]+.30*a;
    if(i%2===0)ranks[(i%4)/2].push(i);else targets.push(i);
   }
   for(const s of this.shortcuts){
    s.age++;
    const co=elig[s.src]*elig[s.dst];
    s.weight=min(1.1,s.weight*.986+.12*co);
   }
   // Homeostatic growth from active receptors towards the quietest non-receptors.
   // Competition at a fixed cap and finite lifetime prevent unbounded accumulation.
   const old=this.shortcuts.length;
   this.shortcuts=this.shortcuts.filter(s=>s.age<15&&s.weight>.25);
   this.pruned+=old-this.shortcuts.length;
   targets.sort((a,b)=>elig[a]-elig[b]||a-b);
   const occupied=new Set(this.shortcuts.map(s=>s.dst));
   const added=[];
   for(const group of ranks){
    group.sort((a,b)=>elig[b]-elig[a]||a-b);
    if(elig[group[0]]<.002)continue;
    for(let k=0;k<4;k++){
     const src=group[(k+this.tick*3)%min(14,group.length)];
     const dst=targets.find(d=>!occupied.has(d)&&!existing.has(src*t.N+d));
     if(dst===undefined||elig[src]<.001)continue;
     occupied.add(dst);added.push({src,dst,weight:min(.98,.70+elig[src]*.4),age:0});
    }
   }
   this.grown+=added.length;this.shortcuts.push(...added);
   if(this.shortcuts.length>cap){
    this.shortcuts.sort((a,b)=>(b.weight-b.age*.035)-(a.weight-a.age*.035));
    this.pruned+=this.shortcuts.length-cap;this.shortcuts.length=cap;
   }
  }
  process(local,mail) {
   this.lastEvents=local.events;
   this.incoming.fill(0);this.received=0;this.inmask=0;
   const counts=[0,0,0],drive=[0,0,0,local.offset!==0?sign(local.offset)*.95:local.gate ? .80 : .025,1];
   let own=0;
   for(const e of local.events){
    // Tagged distractors really reach the fast pathway but cannot commit a write.
    if(e.valid){own|=1<<e.key;drive[e.key]=e.sign;}
    else if(!(own&(1<<e.key)))drive[e.key]=e.sign*.23;
   }
   for(const p of mail){
    if(!p||p.src===this.id||p.tick!==this.tick-1||!p.mask)continue;
    const phase=.96+.04*clip((p.data[4]*this.phase[0]+p.data[5]*this.phase[1])/127);
    for(let j=0;j<3;j++)if((p.mask&(1<<j))&&!(own&(1<<j))){
     this.incoming[j]+=p.data[j]/127*phase;counts[j]++;this.received++;
    }
   }
   for(let j=0;j<3;j++) if(counts[j]){
    this.incoming[j]/=counts[j];this.inmask|=1<<j; drive[j]=0;
   }
   this.wire();this.dendrites(drive);this.soma();this.project();
   const data=new Int8Array(6);
   base.pack(data,0,this.h[0],0,...this.phase,this.o.scalar?this.tick%4:-1);
   // Only fresh local writes are eligible for one hop. No feedback latching.
   const mask=this.o.scalar?own&(1<<(this.tick%4)):own;
   this.sent={src:this.id,tick:this.tick,data,mask};
   this.changed=[];
   for(let j=0;j<3;j++){
    this.bank[j]*=.995;
    const fresh=own&(1<<j), valid=fresh||(this.inmask&(1<<j));
    const z=this.h[0][j];
    if(valid&&abs(z)>.002){
     // The fast response determines sign. Context and integrator axons
     // provide gain without forcing a stale sign on a reversal.
     const gain=1+.20*abs(this.axons[1][j])+.14*abs(this.axons[2][j]);
     this.bank[j]=tanh(86*z*gain);
     this.stamp[j]=this.tick-(fresh?0:1);this.changed.push(j);
    }
   }
   this.remodel();
   const gate=local.gate,a=gate?this.bank[gate.first]:0,b=gate?this.bank[gate.second]:0;
   const primary=gate?(gate.priority?a:b):0,secondary=gate?(gate.priority?b:a):0;
   const visible=+(!!gate&&abs(this.input[3])>.001);
   // The two observable priority fields choose which stored evidence to read.
   // Movement is learned from motor telemetry, its magnitude and keyed evidence.
   let peak=0;
   for(let j=3;j<this.flux.length;j+=4) if(abs(this.flux[j])>abs(peak)) peak=this.flux[j];
   const z=sign(peak)*tanh(8*max(0,abs(peak)-.12))*(.96+.04*abs(this.axons[0][3]));
   this.features=[1,z,abs(z),z*z,visible,primary,secondary,primary*secondary,abs(primary),abs(secondary)];
   this.tick++;
  }
 }
 class Controller{
  constructor(o,W=weights){this.o=o;this.W=W;this.reset();}
  reset(){this.cells=arr(this.o.n,i=>new Cell(i,this.o));this.mail=[];this.action=0;this.packets=0;}
  encode(obs){
   if(this.o.reset)this.reset();
   const mail=this.o.mute?[]:this.mail;
   for(const c of this.cells)c.process(filter(obs,this.o,c.id),mail);
   this.packets+=this.cells.reduce((s,c)=>s+c.received,0);
   this.mail=this.cells.map(c=>c.sent);return this.cells[0].features;
  }
  step(obs){
   this.encode(obs);
   for(const c of this.cells){
    if(this.W.length!==3||this.W.some(w=>w.length!==c.features.length))throw Error('Invalid terminal weights');
    c.logits=this.W.map(w=>w.reduce((s,v,i)=>s+v*c.features[i],0));
    if(!c.logits.every(Number.isFinite))throw Error('Nonfinite action');
   }
   const scores=this.cells[0].logits;
   this.action=[0,-1,1][scores.indexOf(max(...scores))];return this.action;
  }
 }
 class Control{
  constructor(o){this.o=o;this.cells=[];this.banks=arr(o.n,()=>[0,0,0]);this.mail=[];this.packets=0;}
  step(obs){
   const now=arr(this.o.n,id=>filter(obs,this.o,id).events.filter(e=>e.valid));
   for(let id=0;id<this.o.n;id++){
    const b=this.banks[id];if(this.o.policy==='reactive')b.fill(0);
    const inbox=this.o.mute?[]:this.mail.flatMap((xs,i)=>id===i?[]:xs);
    this.packets+=inbox.length;
    for(const e of [...inbox,...now[id]]){
     if(this.o.policy==='last')b.fill(0);
     b[e.key]=e.sign;
    }
   }
   this.mail=now;
   if(obs.offset)return -sign(obs.offset);
   if(!obs.gate)return 0;
   const {first,second,priority}=obs.gate;
   return this.banks[0][priority?first:second]||-1;
  }
 }
 class Session{
  constructor(options={},W=weights){
   this.o=validOptions({...defaults,...options});
   const {seed,mode,...runtime}=this.o;
   this.world=new World(this.o);this.controller=runtime.policy==='arbor'?new Controller(runtime,W):new Control(runtime);
   this.observation=null;this.action=0;
  }
  intervene(kind){
   const w=this.world;
   if(w.end) return false;
   if(kind==='left'||kind==='right'){
    if(w.branched||w.row.gates.some(g=>g.y===w.y))return false;
    w.x=kind==='left'?-2:2;return true;
   }
   if(!['mute','blind','plastic','lesion','cut'].includes(kind)||this.o.policy!=='arbor')return false;
   this.controller.o[kind]=this.o[kind]=!this.o[kind];
   for(const c of this.controller.cells){
    if(kind==='lesion')c.top=topology(this.o);
    if(kind==='plastic'||kind==='lesion')c.wire();
   }
   return true;
  }
  step(){
   const obs=this.world.observe();
   this.observation=obs;this.action=this.controller.step(obs);this.world.advance(this.action);
   return this.action;
  }
 }
 return {Session,World,Controller,Control,Cell,course,defaults,rng,graph};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ArborTwo;
