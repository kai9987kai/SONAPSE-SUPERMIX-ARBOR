'use strict';
// Exercise the assembled file under Node, with a small DOM double and a manually
// advanced display clock. No browser, back-end service or network is used.
// Optional native Canvas2D via @napi-rs/canvas. --stub forces standard Node only.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {Session}=require('./v2.js');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const text=read('ARBOR-2.html'), legacy=read('legacy/ARBOR-1.html');
const markup=text.slice(0,text.indexOf('<script>'));
const scripts=[...text.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length,1);
let createCanvas;
if(!process.argv.includes('--stub')) {
  try {({createCanvas}=require('@napi-rs/canvas'));}
  catch(err) {if(err.code!=='MODULE_NOT_FOUND') throw err;}
}
const sizes={activity:[680,360],scene:[480,360],plot:[360,105]};
const ids=new Map(),elements=[],downloads=[],blobs=new Map(),raf=new Map(),timers=new Map(),observers=[];
const get=id=>{assert.ok(ids.has(id),'Unknown element '+id);return ids.get(id);};
let now=200,next=1,clocks=0,decisions=0;
function paint(dt=16) {
  now+=dt; clocks++;
  for(const [id,v] of [...timers]) if(v.when<=now&&timers.delete(id)) v.fn();
  const ready=[...raf];raf.clear();
  for(const [,fn] of ready)fn(now);
}
function attachSurface(el) {
  const native=createCanvas?.(300,150), target=native?.getContext('2d')||{globalAlpha:1};
  const stats=el.spies={calls:0,curves:0,arcs:[],labels:[]};
  const methods='beginPath closePath moveTo lineTo bezierCurveTo quadraticCurveTo fill stroke save restore translate scale rotate setTransform setLineDash fillRect strokeRect clearRect fillText arc ellipse rect clip createLinearGradient createRadialGradient'.split(' ');
  const wrappers={};
  for(const name of methods) wrappers[name]=(...args)=>{
    stats.calls++;
    if(name==='fillText') stats.labels.push(String(args[0]));
    if(name==='bezierCurveTo')stats.curves++;
    if(name==='arc')stats.arcs.push(args.slice(0,3));
    if(name==='setTransform'){stats.labels=[];stats.arcs=[];}
    for(const n of args) if(typeof n==='number') assert.ok(Number.isFinite(n),'nonfinite '+name);
    if(native) return target[name](...args);
    if(name.endsWith('Gradient')) return {addColorStop(){}};
  };
  const ctx=new Proxy(target,{
    get(t,k){return wrappers[k]||t[k];},
    set(t,k,v){if(typeof v==='number') assert.ok(Number.isFinite(v));t[k]=v;return true;}
  });
  if(native) for(const attr of ['width','height']) Object.defineProperty(el,attr,{
    get:()=>native[attr], set:v=>{native[attr]=v;}
  });
  el.getContext=kind=>{assert.equal(kind,'2d');return ctx;};
  el.hasColour=()=>{
    if(!native)return;
    const bytes=target.getImageData(0,0,el.width,el.height).data;
    const colors=new Set(new Uint32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4));
    assert.ok(colors.size>12,el.id+' has very little colour variation');
  };
}
class Target {
  constructor(){this.listeners={};}
  addEventListener(name,fn){(this.listeners[name]??=[]).push(fn);}
  emit(type,extra={}) {
    const event={type,target:this,currentTarget:this,preventDefault(){},...extra};
    this['on'+type]?.(event);
    for(const f of this.listeners[type]||[])f.call(this,event);
  }
}
class Element extends Target {
  constructor(tag,attrs=''){
    super();this.tagName=tag.toUpperCase(); this.children=[];this.style={};this.dataset={};
    this.className='';this.attributes={};this.value='';this.text='';this.innerHTML='';
    for(const [,k,v] of attrs.matchAll(/([\w-]+)="([^"]*)"/g)) this.setAttribute(k,v);
    for(const k of ['hidden','checked','disabled','selected'])this[k]=new RegExp('(?:^|\\s)'+k+'(?:$|\\s)').test(attrs);
    const classes=()=>new Set(this.className.split(/\s+/).filter(Boolean));
    this.classList={
      contains:k=>classes().has(k),
      toggle:(k,on=!classes().has(k))=>{const set=classes(); if(on)set.add(k);else set.delete(k);this.className=[...set].join(' ');return on;},
      add:k=>this.classList.toggle(k,true),remove:k=>this.classList.toggle(k,false)
    };
    if(tag==='canvas')attachSurface(this);
  }
  setAttribute(k,v){
    this.attributes[k]=String(v);
    if(k.startsWith('data-'))this.dataset[k.slice(5)]=String(v);
    else if(k==='class')this.className=String(v);
    else if(!k.startsWith('aria-'))this[k]=String(v);
  }
  getAttribute(k){return this.attributes[k]??null;}
  get textContent(){return this.text+this.children.map(c=>c.textContent??c).join('');}
  set textContent(x){this.text=String(x);this.children=[];}
  append(...items){this.children.push(...items);}
  appendChild(el){this.append(el);return el;}
  replaceChildren(...items){
    this.textContent='';this.append(...items);
    if(this.tagName==='SELECT')this.value=(items.find(x=>x.selected)||items[0])?.value??'';
  }
  getBoundingClientRect(){const [width,height]=sizes[this.id]; return {left:30,top:54,width,height};}
  click(extra={}){
    assert.ok(!this.disabled && !this.hidden,'Unavailable control '+(this.id||JSON.stringify(this.dataset)));
    if(this.tagName==='A'){
      assert.ok(blobs.has(this.href));
      downloads.push({name:this.download,...blobs.get(this.href)});
    }else this.emit('click',extra);
  }
  remove(){const a=document.body.children;if(a.includes(this))a.splice(a.indexOf(this),1);}
  focus(){document.activeElement=this;}
}
class Option extends Element {
  constructor(label,value){super('option');this.textContent=label;this.value=String(value);}
}
for(const [,tag,attrs] of markup.matchAll(/<(\w+)\b([^>]*)>/g)){
  const e=new Element(tag,attrs);elements.push(e);
  if(e.id){assert.ok(!ids.has(e.id));ids.set(e.id,e);}
}
for(const [,id,s] of markup.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)){
  get(id).replaceChildren(...[...s.matchAll(/<option([^>]*)>([^<]+)<\/option>/g)].map(([,a,b])=>{
    const e=new Element('option',a);e.textContent=b;return e;
  }));
}
const selectors=s=>{
  if(s.startsWith('#'))return [get(s.slice(1))];
  const [,key,value]=s.match(/^(?:button)?\[data-(\w+)(?:="([^"]+)")?\]$/);
  return elements.filter(e=>Object.hasOwn(e.dataset,key)&&(value===undefined||e.dataset[key]===value));
};
const document=Object.assign(new Target(),{
  body:new Element('body'),documentElement:new Element('html'),hidden:false,
  getElementById:get,createElement:t=>new Element(t),querySelectorAll:selectors,querySelector:s=>selectors(s)[0]
});
const env=Object.assign(new Target(),{
  document,Option,devicePixelRatio:1,scrollTo(){},matchMedia:()=>({matches:false}),
  performance:{now:()=>now},requestAnimationFrame:fn=>{raf.set(++next,fn);return next;},
  cancelAnimationFrame:id=>raf.delete(id),
  ResizeObserver:class {constructor(fn){this.fn=fn;} observe(el){observers.push([el,this.fn]);}},
  setTimeout:(fn,ms=0)=>{timers.set(++next,{fn,when:now+ms});return next;},clearTimeout:id=>timers.delete(id),
  Blob:class{constructor(parts,{type}){this.text=parts.join('');this.type=type;}},
  URL:{createObjectURL:blob=>{const key='stub:'+ ++next;blobs.set(key,blob);return key;},
    revokeObjectURL:key=>blobs.delete(key)}
});
env.window=env;
Object.defineProperty(env,'top',{value:env,writable:false});
// Instrument only the in-memory test copy. Count actual session advances, not
// repaint callbacks. Timeline branching deliberately recomputes an old prefix.
const core=read('v2.js').trim();
assert.ok(scripts[0][1].includes(core),'assembled core is stale');
env.testStep=()=>{decisions++;};
env.atob=atob;env.TextDecoder=TextDecoder;
const src=scripts[0][1].replace(core,()=>core+`
const originalStep=ArborTwo.Session.prototype.step;
ArborTwo.Session.prototype.step=function(...args){testStep();return originalStep.apply(this,args);};
`);
vm.runInNewContext(src,env,{filename:'ARBOR-2.html',timeout:15000});
const click=id=>get(id).click();
const button=(k,v)=>selectors('[data-'+k+'="'+v+'"]')[0];
const tab=id=>button('tab',id).click();
const edit=key=>button('change',key).click();
const preset=p=>button('preset',p).click();
const change=(id,v)=>{
  const e=get(id);
  if(typeof v==='boolean')e.checked=v;
  else {
    if(e.tagName==='SELECT')assert.ok(e.children.some(c=>c.value===String(v)),id+' option '+v);
    e.value=String(v);
  }
  e.emit('change');
};
const seek=i=>{get('timeline').value=String(i);get('timeline').emit('input');};
const tick=()=>+get('timeline').value;
const checkTick=t=>{
  assert.equal(tick(),t);
  assert.equal(get('tick').textContent,'Tick '+t);
};
const save=id=>{
  const m=downloads.length;click(id);assert.equal(downloads.length,m+1);
  return downloads.pop();
};
// Reproduce an exported prefix with the independently loaded Node engine.
// Apply edits at boundaries *after* each recorded decision.
const trace=(id='trace')=>{
  const file=save(id), r=JSON.parse(file.text), ref=new Session(r.settings);
  assert.equal(r.schema,'arbor-2.trace/1');
  assert.equal(r.frames.length,r.throughTick+1);
  assert.ok(r.edits.every(e=>e.at<=r.throughTick));
  assert.ok(r.hashes['v2.js'] && r.labels.length===279);
  for(const [i,f] of r.frames.entries()){
    if(i)ref.step();
    for(const e of r.edits)if(e.at===i)assert.ok(ref.intervene(e.kind));
    const w=ref.world;
    assert.deepEqual([f.t,f.y,f.x,f.action,f.points,f.end],[i,w.y,w.x,i?ref.action:null,w.points,w.end]);
    assert.deepEqual(f.history,w.history);
    assert.deepEqual(f.obs,ref.observation);
    assert.deepEqual(f.flags,ref.o);
    assert.equal(f.cells.length,ref.o.n);
    for(const [j,cell] of ref.controller.cells.entries()){
      assert.deepEqual(f.cells[j].bank,Array.from(cell.bank));
      assert.equal(f.cells[j].v.length,279*4);
      assert.deepEqual(f.cells[j].packet,cell.sent?[...cell.sent.data]:null);
    }
  }
  return r;
};
const A=get('activity'), S=get('scene'), P=get('plot');
const surfaces=()=>{
  assert.ok(A.spies.labels.includes('279 SITES'));
  assert.ok(A.spies.labels.includes('6 SOMAS'));
  assert.ok(A.spies.arcs.length>=279 && A.spies.curves>=279);
  assert.ok(S.spies.calls>100 && P.spies.arcs.length===3);
  A.hasColour();S.hasColour();
};
paint();
assert.equal(decisions,0);checkTick(0);
assert.equal(+get('count').value,3);assert.equal(+get('seed').value,87);
assert.equal(get('node').children.length,280);assert.equal(get('soma').children.length,6);
assert.equal(get('memory').children.length,3);assert.equal(get('scores').children.length,3);
surfaces();
if(get('state').textContent==='Live')click('run');
click('step');assert.equal(decisions,1);checkTick(1);
paint(2200);assert.equal(decisions,1);
click('run');paint(619);assert.equal(decisions,1);
paint(1);assert.equal(decisions,2);checkTick(2);
paint(55);assert.equal(decisions,2);
click('run');paint(5000);checkTick(2);
change('speed',100);click('run');paint(100);checkTick(3);
document.hidden=true;document.emit('visibilitychange');paint(3100);checkTick(3);
document.hidden=false;document.emit('visibilitychange');paint(100);checkTick(4);
click('run');assert.equal(decisions,4);
assert.equal(trace().throughTick,4);
console.log('PASS Fresh steps, pause, resume, speed, hidden-tab suspension and replay');
sizes.activity=[318,246];sizes.scene=[318,255];sizes.plot=[280,95];
env.devicePixelRatio=3;env.emit('resize');
for(const [el,fn] of observers)fn([{target:el}]);
paint();
assert.equal(A.width,636);surfaces();
button('cell','2').click();assert.match(get('celltitle').textContent,/Cell C/);
for(const lane of [0,1,2,3,-1])change('lane',lane);
change('node',278);
assert.ok(A.spies.labels.some(s=>s.startsWith('#279 ')));
click('isolate');assert.equal(get('isolate').getAttribute('aria-pressed'),'true');
const [px,py]=A.spies.arcs.at(-1);
change('node',-1);A.click({clientX:px+30,clientY:py+54});assert.equal(+get('node').value,278);
click('compact');assert.ok(get('panels').classList.contains('compact'));click('compact');
assert.equal(decisions,4);checkTick(4);
console.log('PASS Desktop and narrow redraw, cell C, signal lanes, site hit test and compact view');
click('restart');checkTick(0);
change('seed',0);checkTick(0);
for(const seed of ['','-1','0.5','4294967296']){
  change('seed',seed);assert.equal(+get('seed').value,0);assert.match(get('editInfo').textContent,/seed/);
}
change('seed',4294967295);click('step');click('nextSeed');assert.equal(+get('seed').value,0);
assert.equal(trace('previous').settings.seed,4294967295);
change('seed',87);
for(const n of [1,2,3]){change('count',n);click('step');assert.equal(trace().settings.n,n);}
for(const mode of ['blackout','reverse','relay','storm']){
  change('mode',mode);checkTick(0);assert.equal(trace().settings.mode,mode);
}
change('sensors','full');assert.equal(trace().settings.split,false);
for(const k of ['reset','shuffle','scalar']){change(k,true);click('step');assert.ok(trace().settings[k]);}
click('undoChanges');assert.ok(!get('reset').checked&&!get('shuffle').checked&&!get('scalar').checked);
for(const k of ['solo','fixed','repair','trio']){
  preset(k);const o=trace().settings;
  assert.equal(o.n,k==='solo'?1:3);assert.equal(o.lesion,k==='fixed'||k==='repair');
  assert.equal(o.plastic,k!=='fixed');assert.equal(o.split,k!=='solo');
}
console.log('PASS Unsigned seed bounds, saved previous run, 1–3 cells, all modes, presets and model settings');
get('loop').checked=false;
click('run');paint(100);edit('blind');paint(100);edit('blind');edit('mute');paint(100);
edit('lesion');edit('plastic');edit('cut');paint(100);
assert.equal(get('state').textContent,'Live');
click('run');checkTick(4);
const changed=trace();
assert.equal(changed.edits.length,6);assert.ok(changed.frames[4].flags.cut);
seek(2);checkTick(2);assert.equal(get('state').textContent,'Review');
const shortened=trace();
assert.equal(shortened.throughTick,2);assert.equal(shortened.edits.length,3);
assert.deepEqual(shortened.frames,changed.frames.slice(0,3));
click('returnLive');checkTick(4);
seek(2);edit('left');assert.equal(+get('timeline').max,2);
click('step');checkTick(3);const branched=trace();
assert.equal(branched.edits.at(-1).kind,'left');
assert.equal(branched.frames[2].x,-2);assert.equal(branched.frames[3].x,-1);
assert.ok(!branched.frames[3].flags.cut && branched.frames[3].flags.mute);
seek(1);click('run');paint(100);click('run');checkTick(2);
assert.equal(trace().edits.length,1);
click('undoChanges');edit('right');click('step');assert.equal(trace().frames[1].x,1);
console.log('PASS Live edits, review prefix, latest, both pushes and deterministic branching');
preset('trio');
const baseline=decisions;
click('run');
for(let i=1;i<=55;i++){
  paint(100);checkTick(i);
  if(i===13)assert.equal(get('gates').getAttribute('aria-label'),'1 correct of 1 visited gates');
}
assert.equal(decisions,baseline+55);assert.equal(get('state').textContent,'Finished');
assert.ok(get('step').disabled);assert.equal(get('points').textContent,'20 pts');
assert.equal(get('gates').getAttribute('aria-label'),'6 correct of 6 visited gates');
assert.equal(trace().frames.at(-1).end,'success');paint(3000);checkTick(55);
for(const t of [12,13]){
  seek(t);edit('left');checkTick(t);
  assert.match(get('editInfo').textContent,/gate/);
  assert.equal(+get('timeline').max,55);
  assert.ok(!get('returnLive').hidden);
  click('returnLive');checkTick(55);
}
get('loop').checked=true;click('run');checkTick(0);
for(let i=0;i<55;i++)paint(100);
checkTick(55);paint(1700);checkTick(0);
assert.equal(+get('seed').value,88);assert.equal(get('state').textContent,'Live');
assert.equal(trace('previous').throughTick,55);
assert.match(get('totals').textContent,/1 \/ 1/);
console.log('PASS All six gates, one decision per tick, rejected history edits and continuous rollover');
tab('results');assert.ok(get('studio').hidden && !get('results').hidden && get('trace').hidden);
paint(900);checkTick(0);
const bench=JSON.parse(read('results/benchmark.json'));
assert.equal(get('bars').children.length,bench.summary.length);
assert.equal(get('paired').children.length,bench.comparison.length);
for(const [key,n,d] of [['accuracy','correct','gates'],['wins','wins','total']]) {
  click(key);
  for(const [i,row] of bench.summary.entries())
    assert.equal(get('bars').children[i].children[2].textContent,row[n]+' / '+row[d]);
}
const csv=save('csv').text.trim().split(/\r?\n/),cols=csv.shift().split(',');
assert.equal(csv.length,20);
for(const [i,row] of bench.summary.entries()){
  assert.equal(csv[i],cols.map(k=>'"'+String(row[k]).replaceAll('"','""')+'"').join(','));
}
get('bars').children[0].children.at(-1).click();checkTick(0);
assert.equal(+get('seed').value,bench.seeds[0]);assert.equal(+get('count').value,1);
tab('guide');
const db=JSON.parse(save('saveGraph').text);
assert.equal(db.labels.length,279);assert.equal(db.arcs.length,5863);assert.ok(db.notices.includes('ODbL'));
click('try');assert.ok(!get('studio').hidden);assert.equal(+get('count').value,3);
tab('classic');
assert.ok(get('old').srcdoc===legacy,'Legacy iframe data changed');
assert.ok(save('saveOld').text===legacy,'Legacy download changed');
tab('studio');paint(3000);assert.equal(blobs.size,0);
console.log('PASS Metric toggle, measured seed launch, exact CSV, topology, original ARBOR-1 bytes and tab transitions');
console.log(JSON.stringify({clockFrames:clocks,decisionsIncludingBranchReplay:decisions,
  canvas:createCanvas?'@napi-rs/canvas':'call spies',scope:'Node UI logic with DOM doubles, no browser layout'}));
