// Real-time controls. The UI retains at most a single trajectory plus one compact receipt.
const $=id=>document.getElementById(id),each=s=>Array.from(document.querySelectorAll(s));
const colours=['#64ebcb','#ff916f','#bbabff'],names=['A','B','C'];
const configs=['shuffle','reset','scalar'],flags=['mute','blind','plastic','lesion','cut'];
const fmt=x=>x.toFixed(2), mean=a=>a.reduce((p,x)=>p+x,0)/a.length;
const movement=a=>a===1?'Right':a===-1?'Left':'Forward';
const sumOk=f=>f.history.filter(g=>g.ok).length;
const strongest=(vs,i)=>i>=0?vs[i]:vs.reduce((a,b)=>Math.abs(a)>=Math.abs(b)?a:b,0);
const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const classicText=()=>new TextDecoder().decode(Uint8Array.from(atob(LEGACY),s=>s.charCodeAt(0)));
function toggle(el,b){el.classList.toggle('on',!!b);el.setAttribute('aria-pressed',String(!!b));}
function file(name,data,mime='application/json'){
 const src=typeof data==='string'?data:JSON.stringify(data,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v);
 const link=document.createElement('a'),u=URL.createObjectURL(new Blob([src],{type:mime}));
 link.download=name;link.href=u;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);
}
let sim,config,frames=[],pointer=0,edits=[],selected=0,chosen=-1,channel=-1,isolate=false,sites=[],lastRun=null;
let active='studio',running=false,due=0,anim=0,painted=0,request=0,sleeping=false;
let wins=0,finished=0;
const F=()=>frames[pointer], speed=()=>+$('speed').value;
const clock=()=>performance.now();
const signed=x=>x>0?'+'+fmt(x):fmt(x);
const snapshot=()=>{
 const w=sim.world;
 return {t:w.t,x:w.x,y:w.y,end:w.end,history:w.history.slice(),last:w.last,points:w.points,action:w.t?sim.action:null,
  obs:sim.observation,delivered:sim.controller.packets,flags:{...sim.o},
  cells:sim.controller.cells.map(c=>({
   v:c.v.slice(),h:c.h.map(a=>Array.from(a)),segments:c.segments.map(a=>a.map(z=>Array.from(z))),
   top:c.top,shortcuts:sim.o.plastic&&!sim.o.cut?c.shortcuts.map(a=>({...a})):[],
   bank:Array.from(c.bank),scores:c.logits.slice(),packet:c.sent?Array.from(c.sent.data):null,
   received:c.received,mask:c.inmask,valid:c.sent?.mask||0,local:c.lastEvents,changed:c.changed.slice(),
   grown:c.grown,pruned:c.pruned,energy:mean(c.pools.map(p=>p.atp)),surprise:mean(c.pools.map(p=>p.surprise))
  }))};
};
function receipt(){
 return {schema:'arbor-2.trace/1',settings:config,throughTick:pointer,edits:edits.filter(a=>a.at<=pointer),
  frames:frames.slice(0,pointer+1).map(f=>({...f,cells:f.cells.map(({top,...rest})=>rest)})),
  hashes:EXPERIMENT.sha256,labels:ARBOR_GRAPH.labels,notices:NOTICES};
}
function downloadRun(r){file('ARBOR-2-seed-'+r.settings.seed+'-t'+r.throughTick+'.json',r);}
function status(){
 const past=pointer<frames.length-1;
 $('returnLive').hidden=!past;
 $('state').textContent=past?'Review':running?'Live':F().end?'Finished':'Paused';
 $('state').classList.toggle('live',running&&!past);
 $('run').textContent=running?'Ⅱ Pause':F().end?'▶ Replay':'▶ Run';
 $('tick').textContent='Tick '+pointer;
 $('step').disabled=!!F().end;
 $('timeline').max=Math.max(1,frames.length-1);
 $('timeline').value=pointer;
 $('timeline').disabled=frames.length===1;
}
function setupUI(){
 $('seed').value=config.seed;$('mode').value=config.mode;$('count').value=config.n;
 $('sensors').value=config.split?'split':'full';
 for(const id of configs)$(id).checked=!!config[id];
 if(selected>=config.n)selected=0;
 for(const b of each('[data-cell]'))b.hidden=+b.dataset.cell>=config.n;
}
function initialise(options,play=false){
 stop();config={...ArborTwo.defaults,...options};sim=new ArborTwo.Session(config);
 edits=[];pointer=0;frames=[snapshot()];setInfo('');setupUI();render();
 if(play)start();
}
function refresh(options={}){
 const seed=Number($('seed').value);
 if(!$('seed').value.toString().length||!Number.isInteger(seed)||seed<0||seed>4294967295){
  $('seed').value=config.seed;setInfo('Use a whole seed from 0 to 4,294,967,295.');return;
 }
 const opts={...F().flags,seed,n:+$('count').value,mode:$('mode').value,split:$('sensors').value==='split',...options};
 for(const k of configs)opts[k]=$(k).checked;
 initialise(opts,running);
}
function setInfo(t){$('editInfo').textContent=t;}
function nextCourse(play){
 lastRun=receipt();$('previous').hidden=false;
 if(F().end){finished++;wins+=+(F().end==='success');}
 const opts={...F().flags,seed:(config.seed+1)>>>0};
 initialise(opts,play);
}
// On a branch, rebuild the internal state up to exactly the chosen boundary.
function branch(){
 if(pointer===frames.length-1)return;
 edits=edits.filter(e=>e.at<=pointer);
 sim=new ArborTwo.Session(config);
 for(let t=0;t<=pointer;t++){
  if(t)sim.step();
  for(const e of edits)if(e.at===t)sim.intervene(e.kind);
 }
 frames.length=pointer+1;
}
function intervene(kind){
 if(F().end){setInfo('Restart or scrub to an earlier tick first.');return;}
 if((kind==='left'||kind==='right')&&(F().last||sim.world.row.gates.some(g=>g.y===F().y))){
  setInfo('Push from a straight tile, clear of a gate.');return;
 }
 branch();
 if(!sim.intervene(kind)){setInfo('Push from a straight tile, clear of a gate.');return;}
 edits.push({at:pointer,kind});frames[pointer]=snapshot();
 setInfo('Applied at tick '+pointer+'.');render();
}
function single(animate){
 if(F().end)return;
 branch();sim.step();frames.push(snapshot());pointer++;
 if(F().end&&!$('loop').checked)running=false;
 anim=animate&&!reduceMotion?clock():-1;
 render(animate&&!reduceMotion?0:1);
}
function stop(){
 running=false;anim=-1;
 if(request){cancelAnimationFrame(request);request=0;}
 if(frames.length)status();
}
function start(){
 if(F().end){initialise({...F().flags},true);return;}
 branch();running=true;due=clock()+speed();anim=-1;status();
 if(!request)request=requestAnimationFrame(pump);
}
function pump(now){
 request=0;
 if(!running||document.hidden||active!=='studio')return;
 if(now>=due){
  if(F().end){
   if($('loop').checked)nextCourse(true);else stop();
   return;
  }
  single(true);
  due=now+(F().end?Math.max(1700,speed()):speed());
  if(!running){draw(1);status();return;}
 }else if(anim>=0&&now-painted>=32){
  const p=Math.max(0,Math.min(1,(now-anim)/Math.max(80,speed()*.84)));
  draw(p);painted=now;if(p===1)anim=-1;
 }
 if(running&&!request)request=requestAnimationFrame(pump);
}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){sleeping=running;stop();}
 else if(sleeping&&active==='studio'){sleeping=false;start();}
});
$('run').onclick=()=>{if(running){stop();draw(1);}else start();};
$('step').onclick=()=>{stop();single(false);};
$('restart').onclick=()=>initialise({...F().flags},false);
$('undoChanges').onclick=()=>initialise({...ArborTwo.defaults,n:config.n,mode:config.mode,seed:config.seed,split:config.split},false);
$('nextSeed').onclick=()=>nextCourse(running);
$('speed').onchange=()=>{due=clock()+speed();};
$('timeline').oninput=()=>{const dest=+$('timeline').value;stop();pointer=Math.max(0,Math.min(frames.length-1,dest));render();};
$('returnLive').onclick=()=>{pointer=frames.length-1;render();};
$('trace').onclick=()=>downloadRun(receipt());
$('previous').onclick=()=>{if(lastRun)downloadRun(lastRun);};
for(const id of ['mode','count','sensors','seed',...configs])$(id).onchange=()=>refresh();
for(const b of each('[data-change]'))b.onclick=()=>intervene(b.dataset.change);
for(const b of each('[data-cell]'))b.onclick=()=>{selected=+b.dataset.cell;render();};
function preset(p){
 const o={seed:config.seed,n:p==='solo'?1:3,split:p!=='solo',lesion:p==='fixed'||p==='repair',plastic:p!=='fixed'};
 selected=0;initialise(o,false);
}
for(const b of each('[data-preset]'))b.onclick=()=>preset(b.dataset.preset);
function setSite(i){
 chosen=i;$('node').value=String(i);
 if(i<0)isolate=false;
 toggle($('isolate'),isolate);draw(1);
}
$('node').replaceChildren(new Option('All sites','-1'),...ARBOR_GRAPH.labels.map((v,i)=>new Option((i+1)+' · '+v,i)));
$('node').onchange=()=>setSite(+$('node').value);
$('lane').onchange=()=>{channel=+$('lane').value;render();};
$('isolate').onclick=()=>{isolate=!isolate;setSite(chosen<0?0:chosen);};
$('activity').onclick=e=>{
 const r=$('activity').getBoundingClientRect();
 let k=-1,d=22**2;sites.forEach(([x,y],i)=>{const dist=(e.clientX-r.left-x)**2+(e.clientY-r.top-y)**2;if(dist<d){k=i;d=dist;}});
 setSite(k);
};
let compact=window.matchMedia('(max-width: 560px)').matches;
if(compact){
 toggle($('compact'),true);$('panels').classList.toggle('compact',true);
 $('compact').textContent='Full view';
}
$('compact').onclick=()=>{
 compact=!compact;toggle($('compact'),compact);$('panels').classList.toggle('compact',compact);
 $('compact').textContent=compact?'Full view':'Compact view';draw(1);
};
function canvas(id){
 const el=$(id),rect=el.getBoundingClientRect(),d=Math.min(2,window.devicePixelRatio||1);
 const w=Math.max(1,rect.width),h=Math.max(1,rect.height),ctx=el.getContext('2d');
 const cw=Math.round(w*d),ch=Math.round(h*d);
 if(el.width!==cw||el.height!==ch){el.width=cw;el.height=ch;}
 ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);
 return [ctx,w,h];
}
function draw(phase=1){
 if(active!=='studio'||!frames.length)return;
 const f=F(),prev=frames[Math.max(0,pointer-1)],c=f.cells[selected];
 const [ctx,w,h]=canvas('activity');
 if(w<2||h<2)return;
 sites=drawActivity(ctx,w,h,{...c,prev:prev.cells[selected].v,phase,cut:f.flags.cut,chosen,isolate,lane:channel});
 const row=sim.world.row;
 drawScene(...canvas('scene'),{row:{length:row.length,gates:row.gates,gusts:row.gusts},x:f.x,y:f.y,prevX:prev.x,prevY:prev.y,phase,
  events:f.obs?.events||[],history:f.history,end:!!f.end});
}
function plot(){
 const [ctx,w,h]=canvas('plot'),left=Math.max(0,pointer-31);
 const X=i=>4+(w-8)*(i-left)/Math.max(8,pointer-left),Y=v=>h*.5-v*h*.43;
 ctx.lineWidth=1;
 for(const v of [-1,0,1]){ctx.strokeStyle=v?'#243944':'#355565';ctx.beginPath();ctx.moveTo(0,Y(v));ctx.lineTo(w,Y(v));ctx.stroke();}
 for(let i=left;i<=pointer;i++)if(frames[i].last){ctx.fillStyle='#f1ca7950';ctx.fillRect(X(i),0,1,h);}
 for(let k=0;k<3;k++){
  ctx.strokeStyle=ctx.fillStyle=colours[k];ctx.lineWidth=1.8;ctx.beginPath();
  const y=i=>Y(frames[i].cells[selected].bank[k])+(k-1)*2;
  for(let i=left;i<=pointer;i++) i===left?ctx.moveTo(X(i),y(i)):ctx.lineTo(X(i),y(i));
  ctx.stroke();ctx.beginPath();ctx.arc(X(pointer),y(pointer),2.5,0,2*Math.PI);ctx.fill();
 }
 $('plotRange').textContent='Ticks '+left+'–'+pointer+'   ·   Gold marks a gate decision';
}
function meters(id,labels,values,memory=false){
 $(id).replaceChildren(...values.map((v,i)=>{
  const el=document.createElement('div'),r=document.createElement('span'),u=document.createElement('span'),t=document.createElement('b'),a=document.createElement('span');
  a.textContent=labels[i];el.className='meter';r.className='rail';
  const strength=Math.min(50,Math.abs(v)*50),colour=memory?colours[i]:v>=0?colours[0]:colours[1];
  if(memory)a.style.color=colour;
  u.style.width=strength+'%';u.style.left=(v>=0?50:50-strength)+'%';u.style.background=colour;
  t.textContent=memory?(v===0?'—':v>0?'R ':'L ')+(v===0?'':fmt(Math.abs(v))):signed(v);
  r.append(u);el.append(a,r,t);return el;
 }));
}
function annotation(f){
 if(f.end)return [f.end==='success'?'Delivered':f.end==='timeout'?'Timed out':'Partial delivery',sumOk(f)+' of 6 priority choices correct. '+($('loop').checked&&running?'Next seed starts shortly.':'Use the timeline to inspect a decision.')];
 if(f.last)return [f.last.ok?'Gate matched':'Gate missed','Signal '+(f.last.key+1)+' took priority over '+(f.last.alt+1)+'. '+movement(f.action)+' earned '+f.last.points+' of '+f.last.maxPoints+' available points.'];
 if(f.flags.cut)return ['Routes cut','Every dendritic current is blocked. Restore the links to let the cells sense again.'];
 if(f.x)return ['Off centre','The rover is '+Math.abs(f.x)+' tile'+(Math.abs(f.x)>1?'s':'')+' off centre. It must steer back before moving forward.'];
 if(f.obs?.events.length)return ['Signal received',f.obs.events.map(e=>'Channel '+(e.key+1)+' · '+movement(e.sign)+(e.valid?'':' (distractor, no write)')).join('   /   ')];
 if(f.cells[0].received)return ['Message to A','A received '+f.cells[0].received+' peer signal'+(f.cells[0].received===1?'':'s')+' sent on the last tick.'];
 const g=sim.world.row.gates.find(g=>g.y>=f.y);
 if(g&&g.y-f.y<=2)return ['Gate '+(f.history.length+1)+' ahead','Channel '+(g.key+1)+' is worth 3 points. Channel '+(g.alt+1)+' is worth 1. Only A steers.'];
 if(f.flags.lesion)return ['Routes damaged',f.flags.plastic?'New links can bridge the disabled receptor outputs.':'Growth is off. Enable plasticity to allow a bypass.'];
 return [f.t?'Holding course':'Ready to drive',f.flags.split?'A reads 1, B reads 2, C reads 3. A needs its neighbours to recover the other signals.':'Every cell can see all available signals. Watch the three memory traces below.'];
}
function logEntry(f){
 if(f.end)return f.end+' · '+sumOk(f)+' / 6 gates';
 if(f.last)return 'Gate '+f.history.length+' · '+movement(f.action)+' · '+(f.last.ok?'matched':'missed');
 if(f.obs?.events.length)return f.obs.events.map(e=>(e.valid?'Write ':'Decoy ')+(e.key+1)+' '+movement(e.sign)).join(' / ');
 if(f.x)return 'Drift · '+f.x+' tiles';
 if(f.cells[0].received)return 'A received '+f.cells[0].received+' peer value(s)';
 if(f.t===0)return 'Started seed '+config.seed;
 return '';
}
function cellStrip(f){
 const root=$('ensemble');
 if(root.children.length!==f.cells.length){
  root.replaceChildren(...f.cells.map((c,i)=>{
   const b=document.createElement('button'),tag=document.createElement('strong'),values=document.createElement('span'),badge=document.createElement('span');
   b.className='stripcell';b.onclick=()=>{selected=i;render();};
   tag.textContent=names[i];values.className='lanevalues';badge.className='linkstate';
   for(let k=0;k<3;k++){
    const a=document.createElement('span');a.style.color=colours[k];values.append(a);
   }
   b.append(tag,values,badge);return b;
  }));
 }
 f.cells.forEach((c,i)=>{
  const b=root.children[i],values=b.children[1],badge=b.children[2];
  toggle(b,i===selected);let list=[];
  for(let k=0;k<3;k++){
   const a=values.children[k],v=c.bank[k],s=v===0?'·':v>0?'R':'L';
   a.textContent=(k+1)+' '+s;
   a.classList.toggle('new',c.changed.includes(k));
   list.push('Channel '+(k+1)+' '+(v===0?'empty':v>0?'right':'left'));
  }
  const sending=c.valid?('Out '+[0,1,2].filter(k=>c.valid&(1<<k)).map(k=>k+1).join('+')):'';
  badge.textContent=f.cells.length===1?'Solo':f.flags.mute?'Muted':c.received?'In ×'+c.received:sending||'Linked';
  badge.classList.toggle('active',!!(c.received||sending)&&!f.flags.mute&&f.cells.length>1);
  b.setAttribute('aria-label','Inspect cell '+names[i]+'. '+list.join('. ')+'. '+badge.textContent);
 });
}
function render(phase=1){
 const f=F(),c=f.cells[selected],member=names[selected],lane=channel;
 status();
 for(const b of each('[data-cell]'))toggle(b,+b.dataset.cell===selected);
 for(const b of each('[data-change]')){
  const k=b.dataset.change;if(flags.includes(k))toggle(b,f.flags[k]);
  b.disabled=!!f.end;
 }
 $('celltitle').textContent='Cell '+member+' · '+(selected?'sensor':'motor');
 $('plasticStat').textContent=c.shortcuts.length+' links · '+c.pruned+' pruned';
 $('position').textContent='Row '+f.y+' / '+sim.world.row.length;
 $('move').textContent=f.action===null?'At start':movement(f.action);
 $('points').textContent=f.points+' pts';
 $('gates').replaceChildren(...Array.from({length:6},(_,i)=>{
  const e=document.createElement('i'),h=f.history[i];e.className=h?(h.ok?'hit':'miss'):i===f.history.length?'pending':'';
  e.textContent=h?(h.ok?'✓':'×'):String(i+1);e.title='Gate '+(i+1)+(h?(h.ok?' matched':' missed'):' pending');return e;
 }));
 $('gates').setAttribute('aria-label',sumOk(f)+' correct of '+f.history.length+' visited gates');
 cellStrip(f);const ann=annotation(f);$('eventName').textContent=ann[0];$('eventText').textContent=ann[1];
 $('memoryTitle').textContent='Cell '+member+' · memory';$('source').textContent=f.flags.split?'Sensor '+(selected+1):'Full sensors';
 meters('memory',['Signal 1','Signal 2','Signal 3'],c.bank,true);
 $('somaTitle').textContent=member+' · Six somas';$('reading').textContent=lane<0?'Signed peak':lane===3?'Motor':'Signal '+(lane+1);
 meters('soma',['Fast','Slow','Context','Predict','Integrate','Burst'],c.h.map(row=>strongest(row,lane)));
 $('energy').textContent='Energy '+fmt(c.energy);$('surprise').textContent='Surprise '+fmt(c.surprise);
 meters('scores',['Forward','Left','Right'],f.cells[0].scores);
 $('linkSummary').textContent=f.flags.mute?'Peers muted':config.n===1?'A only':config.n===2?'A ⇄ B':'A ⇄ B ⇄ C ⇄ A';
 $('packets').textContent=f.delivered+' values';
 $('peerDetail').textContent='This tick · '+c.received+' received by '+member+' · '+(c.changed.length?'wrote '+c.changed.map(k=>k+1).join(', '):'no fresh write')+'.';
 const list=[];
 for(let i=pointer;i>=0&&list.length<6;i--){
  for(const e of edits.filter(z=>z.at===i).reverse())list.push([i,'Edit · '+e.kind]);
  const msg=logEntry(frames[i]);if(msg)list.push([i,msg]);
 }
 $('log').replaceChildren(...list.slice(0,6).map(([t,s])=>{const li=document.createElement('li'),b=document.createElement('span');b.textContent='T'+String(t).padStart(2,'0');li.append(b,s);return li;}));
 $('logcount').textContent='Seed '+config.seed;
 $('totals').textContent='Previous completed runs · '+wins+' / '+finished+' wins';
 draw(phase);plot();
}
function tab(name){
 stop();active=name;
 for(const b of each('[data-tab]')){
  const on=b.dataset.tab===name;toggle(b,on);$(b.dataset.tab).hidden=!on;
 }
 $('trace').hidden=name!=='studio';
 if(name==='classic'&&!$('old').srcdoc){
  const box=$('old');
  box.onload=()=>{
   try{const body=box.contentDocument.body;const adjust=()=>{box.style.height=Math.max(850,Math.ceil(body.getBoundingClientRect().height)+12)+'px';};
    new ResizeObserver(adjust).observe(body);adjust();
   }catch{box.style.height='90vh';}
  };
  box.srcdoc=classicText();
 }
 if(name==='studio')render();
}
each('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('try').onclick=()=>{tab('studio');preset('trio');};
$('saveOld').onclick=()=>file('ARBOR-1.html',classicText(),'text/html');
$('saveGraph').onclick=()=>file('ARBOR-2-topology.json',{...ARBOR_GRAPH,notices:NOTICES});
$('notices').textContent=NOTICES;
const rows=EXPERIMENT.summary;
const result=id=>rows.find(s=>s.id===id);
function populate(metric){
 toggle($('wins'),metric==='wins');toggle($('accuracy'),metric==='correct');
 $('bars').replaceChildren(...rows.map(s=>{
  const el=document.createElement('div'),key=document.createElement('span'),val=document.createElement('b'),track=document.createElement('span'),fill=document.createElement('i');
  el.className='benchline';key.textContent=s.label;track.className='benchtrack';
  const total=metric==='wins'?s.total:s.gates;
  val.textContent=s[metric]+' / '+total;
  fill.style.width=(100*s[metric]/total)+'%';if(s.opts.policy!=='arbor')fill.style.background='#bbabff';
  track.append(fill);el.append(key,track,val);
  if(s.opts.policy==='arbor'){
   const b=document.createElement('button');b.textContent='Try ↗';b.setAttribute('aria-label','Try '+s.label);
   b.onclick=()=>{tab('studio');selected=0;initialise({...s.opts,seed:EXPERIMENT.seeds[0]},false);window.scrollTo(0,0);};el.append(b);
  }else{const label=document.createElement('small');label.textContent='Control';el.append(label);}
  return el;
 }));
}
$('wins').onclick=()=>populate('wins');$('accuracy').onclick=()=>populate('correct');
$('headline').replaceChildren(...[['split3','Split trio'],['mute','Trio with peers muted'],['latch','Three-slot latch']].map(([k,title])=>{
 const s=result(k),a=document.createElement('article'),b=document.createElement('b'),p=document.createElement('p');
 a.className='panel block summary';b.textContent=s.wins+' / '+s.total;p.textContent=title;a.append(b,p);return a;
}));
const pp=x=>(x>0?'+':'')+(x*100).toFixed(1);
$('paired').replaceChildren(...EXPERIMENT.comparison.map(s=>{
 const el=document.createElement('div'),v=document.createElement('b');
 el.className='comparison';v.textContent=pp(s.delta)+' pp   ['+pp(s.low)+', '+pp(s.high)+']';el.append(s.label,v);return el;
}));
$('takeaway').textContent='The split trio completed '+result('split3').wins+' of 48. A simple three-slot latch and the shuffled graph matched this score. After targeted damage, growth enabled '+result('lesion').wins+' completions, versus '+result('lesionFixed').wins+' with fixed wiring. Fixed wiring under that damage has no path from the receptors. This is a bypass test, and other reconnection rules may work as well.';
$('csv').onclick=()=>{
 const fields=['id','label','wins','total','correct','gates','reached','points','maxPoints','timeouts','meanTicks','grown','pruned'];
 const q=v=>'"'+String(v).replaceAll('"','""')+'"';
 file('ARBOR-2-results.csv',[fields.join(','),...rows.map(s=>fields.map(k=>q(s[k])).join(','))].join('\r\n'),'text/csv');
};
function resize(){if(active==='studio'&&frames.length){draw(1);plot();}}
const ro=new ResizeObserver(resize);
for(const id of ['scene','activity','plot'])ro.observe($(id));
window.addEventListener('resize',resize);
populate('wins');initialise(ArborTwo.defaults,!reduceMotion&&!document.hidden);
