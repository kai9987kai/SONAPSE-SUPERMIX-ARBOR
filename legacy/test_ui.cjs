'use strict';
// Logic-only smoke test for our assembled offline file. No browser or pixel/layout
// engine. Canvas spies check numeric geometry and trace which operations ran.
const assert=require('node:assert/strict');
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm');
const html=fs.readFileSync(path.join(__dirname,'ARBOR-1.html'),'utf8');
const scripts=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
assert.equal(scripts.length,1);
const markup=html.slice(0,scripts[0].index);
const boxes={map:[840,362],track:[240,216],trace:[440,105]};
const ids=new Map(), buttons=[], downloads=[], blobs=new Map(), intervals=new Map(), raf=[];
const paint=()=>{for(const fn of raf.splice(0)) fn(0);};
let resize, watched, nextId=0, draws=0, curves=0;
const get=id=>{assert.ok(ids.has(id),'unknown ID '+id); return ids.get(id);};
function canvasSpy() {
  const finite=(...xs)=>{if(!xs.every(Number.isFinite)) assert.fail('Bad drawing arguments '+xs);};
  return {
    setTransform(...args){finite(...args); this.arcs=[]; this.labels=[]; this.links=0; this.rects=0; draws++;},
    arc(x,y,r,a,b){finite(x,y,r,a,b); assert.ok(r>=0); this.arcs.push([x,y,r]);},
    moveTo:finite,lineTo:finite,bezierCurveTo:finite,setLineDash:xs=>finite(...xs),
    quadraticCurveTo(...xs){finite(...xs); this.links++; curves++;},
    fillRect(...xs){finite(...xs); this.rects++;},
    fillText(text,x,y){finite(x,y); this.labels.push(text);},
    beginPath(){},stroke(){},fill(){}
  };
}
class Element {
  constructor(tag,attrs='') {
    this.tag=tag; this.children=[]; this.style={}; this.dataset={}; this.attributes={};
    this.id=attrs.match(/\bid="([^"]+)"/)?.[1];
    this.checked=/\bchecked\b/.test(attrs); this.hidden=/\bhidden\b/.test(attrs);
    this.disabled=/\bdisabled\b/.test(attrs);
    this.value=attrs.match(/\bvalue="([^"]+)"/)?.[1]??'';
    this.classes=new Set();
    this.classList={toggle:(key,on)=>on?this.classes.add(key):this.classes.delete(key)};
    for (const [,k,v] of attrs.matchAll(/data-(\w+)="([^"]+)"/g)) this.dataset[k]=v;
    if (tag==='canvas') this.ctx=canvasSpy();
  }
  setAttribute(k,v){this.attributes[k]=String(v);}
  append(...children){this.children.push(...children);}
  replaceChildren(...children){this.children=children; if(this.tag==='select')this.value=children[0]?.value??'';}
  remove(){const a=document.body.children; a.splice(a.indexOf(this),1);}
  click(ev={}){
    assert.ok(!this.disabled,'disabled '+this.id);
    if(this.tag==='a') {
      assert.ok(blobs.has(this.href)); downloads.push({name:this.download,...blobs.get(this.href)});
    } else this.onclick(ev);
    paint();
  }
  getContext(type){assert.equal(type,'2d'); return this.ctx;}
  getBoundingClientRect(){const [width,height]=boxes[this.id];return {left:41,top:32,width,height};}
}
class Option {constructor(text,value){this.text=text;this.value=String(value);}}
const document={
  body:new Element('body'),getElementById:get,createElement:tag=>new Element(tag),
  querySelectorAll(sel){const [,k]=sel.match(/^\[data-(\w+)\]$/); return buttons.filter(b=>k in b.dataset);}
};
// Discover real element IDs and option defaults instead of inventing them in the mock.
for (const [,tag,attrs] of markup.matchAll(/<(\w+)\b([^>]*)>/g)) {
  const e=new Element(tag,attrs);
  if(e.id){assert.ok(!ids.has(e.id)); ids.set(e.id,e);}
  if(tag==='button') buttons.push(e);
}
for (const [,id,body] of markup.matchAll(/<select[^>]*id="([^"]+)"[^>]*>([\s\S]*?)<\/select>/g)) {
  get(id).replaceChildren(...[...body.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(m=>new Option(m[2],m[1])));
}
const env={
  document,Option,devicePixelRatio:1.25,scrollTo(){},
  addEventListener(k,f){assert.equal(k,'resize'); resize=f;},
  ResizeObserver:class { constructor(f){this.fn=f;} observe(el){assert.equal(el.id,'map'); watched=this.fn;} },
  requestAnimationFrame:fn=>raf.push(fn),
  setInterval(fn,ms){intervals.set(++nextId,{fn,ms});return nextId;},
  clearInterval:id=>intervals.delete(id),setTimeout:fn=>fn(),
  Blob:class {constructor(parts,{type}){this.text=parts.join(''); this.type=type;}},
  URL:{
    createObjectURL(blob){const key='stub:'+ ++nextId;blobs.set(key,blob);return key;},
    revokeObjectURL:key=>assert.ok(blobs.delete(key))
  }
};
env.window=env;
Object.defineProperty(env,'top',{value:env,writable:false});
vm.runInNewContext(scripts[0][1],env,{filename:'ARBOR-1.html',timeout:10000});
const tab=id=>buttons.find(b=>b.dataset.tab===id).click();
const count=n=>buttons.find(b=>b.dataset.n===String(n)).click();
const change=(id,value)=>{
  const e=get(id);
  if(typeof value==='boolean') e.checked=value;
  else {
    assert.ok(e.children.some(c=>c.value===String(value)),'unknown option '+value);
    e.value=String(value);
  }
  e.onchange();
};
const seek=t=>{get('scrub').value=String(t);get('scrub').oninput();};
const end=()=>seek(get('scrub').max);
const interval=()=>{assert.equal(intervals.size,1);return intervals.values().next().value;};
const save=id=>{get(id).click();assert.equal(blobs.size,0);assert.equal(document.body.children.length,0);return downloads.at(-1);};
const map=get('map'),ctx=map.ctx;
assert.equal(get('node').children.length,279);
assert.equal(get('layout').children.length,48);
assert.equal(get('cells').children.length,1);
assert.ok(get('mute').disabled);
assert.equal(get('soma').children.length,6);
assert.equal(get('scores').children.length,3);
assert.equal(ctx.links,5863);
assert.ok(ctx.labels.includes('DENDRITES') && ctx.arcs.length>=279);
assert.ok(get('track').ctx.rects>30 && get('trace').ctx.arcs.length===1);
assert.equal(map.width,1050);
console.log('PASS desktop startup, 279 sites, 5,863 routes and three canvases');
get('restart').click();
assert.equal(get('status').textContent,'Ready');
get('next').click(); assert.equal(+get('scrub').value,1);
get('play').click(); assert.equal(interval().ms,590);
interval().fn(); assert.equal(+get('scrub').value,2);
change('speed',80); assert.equal(interval().ms,80);
get('play').click(); assert.equal(intervals.size,0);
seek(12);
assert.equal(Math.abs(+get('offset').textContent),2);
seek(14); assert.equal(+get('offset').textContent,0);
get('play').click();
for(let j=0;j<32 && intervals.size;j++) interval().fn();
assert.equal(intervals.size,0); assert.ok(get('next').disabled);
assert.equal(get('status').textContent,'success');
get('play').click(); assert.equal(+get('scrub').value,0);
seek(3); assert.equal(intervals.size,0);
console.log('PASS step, restart, play, speed change, pause, shove, recovery, scrub and stop');
boxes.map=[335,402];boxes.track=[142,175];boxes.trace=[302,105];
env.devicePixelRatio=3;resize();watched();
assert.equal(map.width,838);assert.equal(map.height,1005);
assert.ok(ctx.labels.includes('III') && !ctx.labels.includes('DENDRITES'));
assert.ok(ctx.arcs.every(([x,y])=>x>=0&&x<=335&&y>=0&&y<=402));
change('node',278); assert.match(get('siteInfo').textContent,/\d+ in \/ \d+ out/);
const [x,y]=ctx.arcs[2]; // First site follows the two reference rings.
map.click({clientX:41+x,clientY:32+y});
assert.equal(+get('node').value,0);
assert.match(get('siteInfo').textContent,/Proximal/);
get('focus').click();assert.equal(ctx.links,0);
assert.equal(get('focus').attributes['aria-pressed'],'true');
get('focus').click();assert.equal(ctx.links,5863);
console.log('PASS narrow redraw, capped pixel ratio, site selection, hit testing and link isolation');
count(2); assert.equal(get('cells').children.length,2);assert.ok(!get('mute').disabled);
get('cells').children[1].click();assert.match(get('cellTitle').textContent,/Cell B/);
count(1);assert.match(get('cellTitle').textContent,/Cell A/);
change('layout',0);change('cue',-1);change('mode','clean');end();
assert.equal(get('move').textContent,'Left');assert.equal(get('status').textContent,'success');
change('mode','miss');seek(1);assert.match(get('guide').textContent,/No cue/);
for(const variant of ['reset','cut','shuffle','scalar','plain','full']) {
  change('variant',variant);end();
  if(variant==='cut'){assert.equal(ctx.links,0);assert.equal(get('status').textContent,'timeout');}
  if(variant==='shuffle')assert.match(get('networkSize').textContent,/shuffled/);
}
get('play').click();tab('design');assert.equal(intervals.size,0);
assert.ok(get('export').hidden && get('lab').hidden && !get('design').hidden);
get('demo').click();
assert.ok(!get('lab').hidden && get('blind').checked && !get('mute').checked);
assert.equal(get('cells').children.length,3);assert.equal(+get('scrub').value,2);
assert.equal(get('trace').ctx.arcs.length,3);
const trace=save('export');
assert.equal(trace.name,'ARBOR-trace.json');
const r=JSON.parse(trace.text);
assert.equal(r.throughTick,2);assert.equal(r.frames.length,3);assert.equal(r.labels.length,279);
assert.equal(r.frames[1].cells[0].incoming,0);assert.ok(r.frames[2].cells[0].incoming>0);
assert.equal(r.frames[2].cells[0].v.length,279*4);
assert.equal(r.frames[1].cells[1].packet.length,6);
assert.ok(r.hashes['engine.js'] && r.notices.includes('ODbL'));
change('mute',true);seek(2);assert.equal(+get('peer').children[0].children[2].textContent,0);
change('blind',false);assert.equal(+get('scrub').value,0);
console.log('PASS 1–3 cells, six variants, modes, layout, relay demo and prefix-only trace export');
tab('evidence');
assert.ok(!get('evidence').hidden && get('export').hidden);
assert.match(get('scoresTable').innerHTML,/One-bit latch/);
assert.match(get('stressTable').innerHTML,/Three cells, connected/);
const csv=save('csv');assert.equal(csv.name,'ARBOR-results.csv');
const rows=csv.text.trim().split(/\r?\n/);
assert.equal(rows.length,50);assert.ok(rows.every(s=>s.split(',').length===8));
assert.ok(rows.some(s=>s.startsWith('relay_mask7,detour,')));
const db=save('db');assert.equal(db.name,'ARBOR-topology.json');
const g=JSON.parse(db.text);
assert.equal(g.labels.length,279);assert.equal(g.arcs.length,5863);assert.ok(g.notices.includes('ODbL'));
tab('lab');assert.ok(!get('export').hidden);assert.equal(intervals.size,0);
assert.equal(downloads.length,3);
console.log('PASS tab visibility, data tables, 49 CSV rows and full topology export');
console.log(JSON.stringify({draws,curves,downloads:downloads.length,scope:'Node logic and canvas spies only'}));
