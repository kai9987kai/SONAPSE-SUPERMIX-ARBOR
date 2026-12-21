const $=s=>document.getElementById(s), all=s=>[...document.querySelectorAll(s)], names=['A','B','C'];
const ink=['#13776e','#ad522c','#5e55b2'], accent=['#76edd5','#fdc27f','#b4a3fa','#75bce8'];
const somas=['Fast','Slow','Context','Predict','Integrate','Burst'];
const actions=['Forward','Left','Right'], roles=['Proximal','Distal','Apical','Basal'];
const short=x=>(x>0?'+':'')+x.toFixed(2);
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
let n=1,frames=[],at=0,timer=null,current=0,top,sites=[],focusOnly=false,scenario;
function select(button,yes) {
  button.classList.toggle('active',yes);
  button.setAttribute('aria-pressed',String(yes));
}
function tab(id) {
  stop();
  for(const t of all('[data-tab]')){
    select(t,t.dataset.tab===id);$(t.dataset.tab).hidden=t.dataset.tab!==id;
  }
  $('export').hidden=id!=='lab';
  if(id==='lab') requestAnimationFrame(draw);
}
all('[data-tab]').forEach(t=>t.onclick=()=>tab(t.dataset.tab));
function addItems(id,pairs){$(id).replaceChildren(...pairs.map(([name,val])=>new Option(name,val)));}
addItems('layout',bench.manifest.map((r,i)=>[r.pair,i]));
addItems('node',graph.labels.map((s,i)=>[s,i]));
$('node').value=String(graph.labels.indexOf('AVAL')>=0?graph.labels.indexOf('AVAL'):0);
$('layout').value='24';
function series(row,mode,cue,opts) {
  const w=new Wayfinder(row,cue,mode),net=new Arbor.Network(graph,opts), data=[];
  top=net.top;
  const capture=(action,obs)=>{
    const cells=net.cells.map(c=>({
      v:c.v.slice(),soma:c.h.map(h=>h[0]),axons:c.axons.map(x=>x[0]),
      memory:mean(c.pools.map(p=>p.held[0])),segments:c.segments.map(a=>a.map(x=>x[0])),
      incoming:c.incoming[0],packet:c.sent?Array.from(c.sent.data):null,scores:c.logits.slice(),
      atp:mean(c.pools.map(p=>p.atp)),surprise:mean(c.pools.map(p=>p.surprise))
    }));
    data.push({x:w.x,y:w.y,t:w.t,end:w.end,action,obs,cells,pushed:w.pushed,recovered:w.recovered});
  };
  capture(null,null);
  while(!w.end){const obs=w.observe(),a=net.step(obs);w.advance(a);capture(a,obs);}
  return data;
}
function rebuild(first=0) {
  stop();
  $('mute').disabled=n===1;
  all('[data-n]').forEach(b=>select(b,+b.dataset.n===n));
  if(current>=n) current=0;
  $('cells').replaceChildren();
  for(let i=0;i<n;i++) {
    const b=document.createElement('button'); b.textContent=names[i]+(i?'':' · motor');
    b.onclick=()=>{current=i;render();};$('cells').append(b);
  }
  const row=bench.manifest[+$('layout').value],mode=$('mode').value,cue=+$('cue').value;
  const opts={n,blind:$('blind').checked,mute:n>1&&$('mute').checked};
  if($('variant').value!=='full') opts[$('variant').value]=true;
  scenario={row,mode,cue,opts};frames=series(row,mode,cue,opts);
  $('scrub').max=frames.length-1;at=first;render();
}
function stop() {clearInterval(timer);timer=null;$('play').textContent='▶ Run';}
function tick(){if(at<frames.length-1)at++; if(at>=frames.length-1)stop();render();}
function start(){if(at===frames.length-1)at=0;stop();$('play').textContent='Ⅱ Pause';timer=setInterval(tick,+$('speed').value);render();}
$('play').onclick=()=>timer?stop():start();
$('next').onclick=()=>{stop();tick();};
$('restart').onclick=()=>{stop();at=0;render();};
$('speed').onchange=()=>{if(timer)start();};
$('scrub').oninput=()=>{stop();at=+$('scrub').value;render();};
$('node').onchange=()=>draw();
$('focus').onclick=()=>{focusOnly=!focusOnly;select($('focus'),focusOnly);$('focus').textContent=focusOnly?'All links':'Isolate links';draw();};
all('[data-n]').forEach(b=>b.onclick=()=>{n=+b.dataset.n;rebuild();});
for(const id of ['layout','variant','blind','mute','cue','mode']) $(id).onchange=()=>rebuild();
$('demo').onclick=()=>{
  n=3; current=0;$('layout').value='24';$('blind').checked=true;$('mute').checked=false;
  $('mode').value='detour';$('cue').value='1';$('variant').value='full';
  tab('lab');rebuild(2);window.scrollTo(0,0);
};
function meter(id,pairs,scale=1) {
  $(id).replaceChildren();
  for(const [label,value] of pairs) {
    const m=document.createElement('div'),rail=document.createElement('div'),bar=document.createElement('span'),v=document.createElement('em');
    m.className='meter';rail.className='rail';
    const s=50*Math.max(-1,Math.min(1,value/scale));
    bar.style.cssText='width:'+Math.abs(s)+'%;left:'+(50+Math.min(0,s))+'%;background:'+ink[+(s<0)];
    v.textContent=short(value);rail.append(bar);m.append(label,rail,v);$(id).append(m);
  }
}
function guide(f) {
  const {mode,opts,row,cue}=scenario;
  if(f.end==='timeout')return 'The time limit expired before A could make a turn.';
  if(f.end)return 'A turned '+actions[f.action].toLowerCase()+'. The target was '+(cue===1?'right.':'left.')+(mode==='miss'?' No cell saw the cue.':'');
  if(!at) return 'Press Step to deliver the first observation. The cue lasts for one tick.';
  if(f.pushed===at)return 'A two-cell shove moved the agent off centre. It must steer back before going forward.';
  if(f.x)return 'The agent is correcting its position. Forward only works on the centre line.';
  if(f.y===row.widths.length)return 'At the fork. The next action tests whether A retained the direction.';
  if(f.recovered>0&&at===f.pushed+f.recovered)return 'Back on the centre line after '+f.recovered+' moves.';
  if(mode==='miss')return 'No cue reached any cell. Opposite targets now look identical.';
  if(opts.plain)return 'Without memory grafts, cue recall stays at zero. The fast signal lasts only during observation.';
  if(opts.cut)return 'All incoming graph currents are zero. The readout only has its bias.';
  if(opts.reset&&at>1)return 'All state is cleared at each observation. The entrance cue has gone.';
  if(opts.blind) {
    if(n===1||opts.mute)return 'A missed the entry cue and has no incoming peer messages.';
    if(at===1)return 'A saw no cue. Its neighbours can send their first packet on the next tick.';
    if(Math.abs(f.cells[0].memory)>.02)return 'A received the cue through a peer. Compare the trace with muted peers.';
    return 'A has not retained a cue. Inspect the peer input and memory traces.';
  }
  return at===1?'The cue reached the dendrites. From the next step on, that sensor is silent.':'The direction is hidden. Watch the memory trace as the agent approaches the fork.';
}
function render(){
  const f=frames[at], c=f.cells[current], opts=scenario.opts;
  $('networkSize').textContent='279 sites · '+(opts.cut?'0 enabled':opts.shuffle?'5,863 shuffled':'5,863')+' routes';
  $('cellTitle').textContent='Cell '+names[current]+' · internal wiring';
  [...$('cells').children].forEach((b,i)=>select(b,i===current));
  $('pos').textContent=f.y+' / '+scenario.row.widths.length;
  $('offset').textContent=(f.x>0?'+':'')+f.x;
  $('move').textContent=at?actions[f.action]:'—';
  $('guide').textContent=guide(f);
  $('status').textContent=f.end||(f.x?'Off axis':!at?'Ready':f.y===scenario.row.widths.length?'At fork':'In transit');
  $('status').className='status'+(f.end&&f.end!=='success'?' bad':'');
  $('next').disabled=!!f.end;
  $('scrub').value=at;$('time').textContent='Tick '+at+' / '+(frames.length-1);
  $('somaTitle').textContent='Cell '+names[current]+' · somas';
  meter('soma',somas.map((s,i)=>[s,c.soma[i]]));
  meter('scores',actions.map((s,i)=>[s,f.cells[0].scores[i]]),1.5);
  meter('peer',[['Peer → A',f.cells[0].incoming]]);
  $('legend').innerHTML=f.cells.map((v,i)=>'<b style="color:'+ink[i]+'">'+names[i]+' '+short(v.memory)+'</b>').join('');
  draw();
}
function prep(id) {
  const c=$(id), r=c.getBoundingClientRect(), d=Math.min(window.devicePixelRatio||1,2.5), ctx=c.getContext('2d');
  const W=r.width,H=r.height;
  c.width=Math.round(W*d);c.height=Math.round(H*d);ctx.setTransform(d,0,0,d,0,0);
  ctx.lineJoin=ctx.lineCap='round';return [ctx,W,H];
}
function circle(ctx,x,y,r,c,stroke='',w=1) {
  ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);if(c){ctx.fillStyle=c;ctx.fill();}
  if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=w;ctx.stroke();}
}
function line(ctx,x,y,u,v,c,w=1,bend=false) {
  ctx.strokeStyle=c;ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(x,y);
  if(bend)ctx.bezierCurveTo(x+(u-x)*.6,y,u-(u-x)*.6,v,u,v);else ctx.lineTo(u,v);
  ctx.stroke();
}
function label(ctx,x,y,value,c,size=11,align='center') {
  ctx.fillStyle=c;ctx.textBaseline='middle';ctx.textAlign=align;ctx.font='550 '+size+'px ui-monospace,Consolas,monospace';ctx.fillText(value,x,y);
}
function wiring() {
  if(!frames.length||$('lab').hidden)return;
  const f=frames[at],c=f.cells[current],chosen=+$('node').value;
  const [ctx,W,H]=prep('map');
  const small=W<525&&H>330, y=small?H*.32:H*.49,x=small?W*.5:W*.235;
  const r=Math.min(W*(small?.32:.21),H*(small?.292:.411));
  const col='#bed6d9',fs=W<620?10:12;
  sites=graph.labels.map((_,id)=>{
    const j=id>>2,group=id%4,a=group*Math.PI/2+Math.PI*.25+(j*2.399963)%1.46-.73;
    const radius=r*(.17+.83*Math.sqrt((j+1)/70));
    return [x+radius*Math.cos(a),y+radius*Math.sin(a)];
  });
  circle(ctx,x,y,r*1.045,'','#a2dee033');
  circle(ctx,x,y,r*.57,'','#a2dee01c');
  const s0=small?W*.21:W*.552,sy=small?H*.802:y;
  const colGap=small?W*.173:W*.136,rowGap=small?H*.122:Math.min(92,H*.27);
  const rr=Math.min(21,colGap*.21,rowGap*.318);
  // Left = modulatory branch, right = axon initiation soma, in axon order.
  const placement=[5,0,1,2,3,4];
  const points=somas.map((_,j)=>[s0+j%2*colGap,sy+(Math.floor(j/2)-1)*rowGap]);
  const endX=W*.93;
  if(!scenario.opts.cut) {
    ctx.strokeStyle=focusOnly?'#00000000':'#a3e0eb19';ctx.lineWidth=.55;
    if(!focusOnly) {
      for(let l=0;l<3;l++) {
        ctx.beginPath();ctx.strokeStyle=['#83eed924','#94d3ff16','#97d7e80e'][l];
        for(let e=0;e<top.E;e++) {
          if(graph.arcs[e][2]!==l)continue;
          const a=sites[top.src[e]], b=sites[top.dst[e]];
          ctx.moveTo(...a);ctx.quadraticCurveTo(x*.44+.28*(a[0]+b[0]),y*.44+.28*(a[1]+b[1]),...b);
        }
        ctx.stroke();
      }
    }
    for(let e=0;e<top.E;e++) {
      const a=top.src[e], b=top.dst[e];
      if(a!==chosen&&b!==chosen)continue;
      line(ctx,...sites[a],...sites[b],a===chosen?'#fcbb7d90':'#9affd894',focusOnly?1.25:.76);
    }
  }
  for(let k=0;k<6;k++){
    const [px,py]=points[k];
    const p=small?[x+(k-2.5)*r*.15,y+r*.77]:[x+r*.8,y+(k-2.5)*r*.16];
    line(ctx,...p,px,py,'#74cfbe55',1.2,true);
    if(k%2)line(ctx,...points[k-1],px,py,'#85d1db78',1.3);
    if(k>=2)line(ctx,...points[k-2],px,py,'#aac9e955',1.2);
  }
  const siteSize=Math.min(2.5,Math.max(1.35,r/60));
  for(let j=0;j<sites.length;j++) {
    const [px,py]=sites[j];
    let mag=0;for(let k=0;k<4;k++)mag=Math.max(mag,Math.abs(c.v[j*4+k]));
    ctx.globalAlpha=(focusOnly?.36:.64)+.35*mag;
    circle(ctx,px,py,siteSize*(1+.6*mag),accent[j%4]);ctx.globalAlpha=1;
  }
  const [cx,cy]=sites[chosen];circle(ctx,cx,cy,6,'#142f35','#fff',1.5);circle(ctx,cx,cy,3,'#fbbb7b');
  const inN=top.dst.reduce((a,t)=>a+(t===chosen),0),outN=top.src.reduce((a,t)=>a+(t===chosen),0);
  $('siteInfo').textContent=roles[chosen%4]+' · '+inN+' in / '+outN+' out · cue '+short(c.v[chosen*4]);
  if(!small) {
    label(ctx,x,H-14,'DENDRITES',col,fs);label(ctx,s0+colGap/2,H-14,'SOMAS',col,fs);label(ctx,(endX+s0+colGap)/2+6,H-14,'AXONS',col,fs);
  }
  for(let a=0;a<3;a++) {
    const [px,py]=points[2*a+1],color=accent[a],start=px+rr+6;
    line(ctx,px,py,endX,py,color+'80',2);
    for(let j=0;j<4;j++) {
      const sx=start+(endX-start)*(j+.6)/4.8;
      const w=(endX-start)*.12;
      line(ctx,sx-w*.5,py,sx+w*.5,py,color,4+4*Math.abs(c.segments[a][j]));
    }
    circle(ctx,endX,py,5,'#173742',color,1.6);
    if(!small&&W>650)label(ctx,(start+endX)/2,py-18,['Fast','Context','Integrator'][a],col,11);
    if(small)label(ctx,endX,py-13,['I','II','III'][a],col,10);
  }
  for(let j=0;j<6;j++) {
    const [px,py]=points[j], h=c.soma[placement[j]], color=h<0?'#ffba84':'#72e1c9';
    circle(ctx,px,py,rr,'#183e47',color,1.4);
    circle(ctx,px,py,rr*(.25+.67*Math.abs(h)),color+'aa');
    label(ctx,px,py+rr+10,somas[placement[j]],col,fs);
  }
}
$('map').onclick=ev=>{
  const r=$('map').getBoundingClientRect(),x=ev.clientX-r.left,y=ev.clientY-r.top;
  const distances=sites.map(p=>(x-p[0])**2+(y-p[1])**2),d=Math.min(...distances);
  if(d<324){$('node').value=distances.indexOf(d);draw();}
};
function track(){
  const [ctx,W,H]=prep('track'), f=frames[at], {row,mode,cue}=scenario,L=row.widths.length;
  const dy=(H-48)/L,dx=Math.min(W*.135,36),mid=W/2;
  const point=(x,y)=>[mid+x*dx,H-20-y*dy];
  for(let k=0;k<L;k++) {
    const w=row.widths[k];
    for(let i=-w;i<=w;i++) {
      const [px,py]=point(i,k);
      ctx.fillStyle=i===0?'#c8ddd5':'#e0e9e3';
      ctx.fillRect(px-dx*.46,py-dy*.41,dx*.92,dy*.82);
    }
  }
  for(const dir of [-1,1]){
    const [x,y]=point(dir,L);ctx.fillStyle='#d6e3dc';ctx.fillRect(x-dx*.46,y-6,dx*.92,12);
    label(ctx,x,12,dir<0?'L':'R','#405c5c',11);
  }
  if(mode==='detour'&&W>210)label(ctx,9,point(0,12)[1],'Push','#a45b36',10,'left');
  if(W>205)label(ctx,9,H-19,'Start','#476964',10,'left');
  const path=frames.slice(0,at+1);
  for(let j=1;j<path.length;j++){
    const a=path[j-1],b=path[j];
    line(ctx,...point(a.x,a.y),...point(b.x,b.y),j===f.pushed?'#cc7540':'#1b8277',2.5);
  }
  if(f.end==='success'||f.end==='wrong')circle(ctx,...point(cue,L),8,'','#1d8471',1.5);
  const [x,y]=point(f.x,f.y);
  circle(ctx,x,y,7.5,'#fff','#112f34',1.6);circle(ctx,x,y,4.5,'#12343a');
}
function trace(){
  const [ctx,W,H]=prep('trace'),last=frames.length-1;
  const px=i=>28+(W-38)*i/last,py=v=>H*.5-v*(H*.44);
  for(const k of [1,0,-1]){
    label(ctx,8,py(k),String(k),'#56716e',10);
    line(ctx,24,py(k),W-4,py(k),'#d9e3dc');
  }
  for(let i=n-1;i>=0;i--) {
    ctx.setLineDash(i?[3+i*2,4]:[]);
    for(let t=1;t<=at;t++)line(ctx,px(t-1),py(frames[t-1].cells[i].memory),px(t),py(frames[t].cells[i].memory),ink[i],2+i);
    ctx.setLineDash([]);
    circle(ctx,px(at),py(frames[at].cells[i].memory),3+i,ink[i]);
  }
}
function draw(){if(!$('lab').hidden){wiring();track();trace();}}

new ResizeObserver(()=>draw()).observe($('map'));
window.addEventListener('resize',draw);
function table(id,headers,rows) {
  $(id).innerHTML='<table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td class="stat '+(v.wins===v.total?'good':'warn')+'">'+v.wins+' / '+v.total+'</td>':'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}
const summary=bench.summary;
table('scoresTable',['Controller','Clean','Shove','No cue'],[
  ['single','One cell'],['duo','Two cells'],['trio','Three cells'],['latch','One-bit latch'],['rule','Reactive rule'],['reset','Reset every tick'],['cut','Cut all routes'],['plain','No grafts'],['shuffle','Shuffle routes'],['scalar','Scalar packets']
].map(([k,name])=>[name,summary[k].clean,summary[k].detour,summary[k].miss]));
table('stressTable',['Controller','Shove'],[['One cell',summary.blind.detour],['Three cells, muted',summary.trio_blind_mute.detour],['Three cells, connected',summary.trio_blind.detour],['Three cells, scalar',summary.trio_blind_scalar.detour],['Three simple latches',bench.relay['1']]]);
const aggregate=['trio','trio_blind','mask2','mask3','mask4','mask5','mask6','mask7'].reduce((s,k)=>s+summary[k].detour.wins,0);
$('masknote').textContent='Across all eight ways of blocking the cue in three cells, ARBOR-1 won '+aggregate+' of 768 trials. Three communicating latches won '+Object.values(bench.relay).reduce((a,s)=>a+s.wins,0)+'. Each blocking pattern has equal weight.';
$('pin').textContent='WAYFINDER revision '+bench.wayfinder_commit.slice(0,12)+' · world seed '+bench.world_seed+' · Python '+bench.versions.python+' · Node '+bench.versions.node;
$('credits').textContent=notices;
function save(filename,payload,type='application/json') {
  const blob=new Blob([typeof payload==='string'?payload:JSON.stringify(payload,(_,v)=>ArrayBuffer.isView(v)?Array.from(v):v)],{type});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
$('export').onclick=()=>save('ARBOR-trace.json',{scenario,throughTick:at,frames:frames.slice(0,at+1),hashes:bench.sha256,notices,labels:graph.labels});
$('db').onclick=()=>save('ARBOR-topology.json',{...graph,notices});
$('csv').onclick=()=>{
  const out=['controller,mode,wins,episodes,both_cues,layout_pairs,wrong,timeouts'];
  for(const [k,modes] of Object.entries(summary)) for(const [mode,s] of Object.entries(modes))
    out.push([k,mode,s.wins,s.total,s.both,s.pairs,s.wrong,s.timeouts].join(','));
  for(const [k,s] of Object.entries(bench.relay))out.push(['relay_mask'+k,'detour',s.wins,s.total,s.both,s.pairs,s.wrong,s.timeouts].join(','));
  save('ARBOR-results.csv',out.join('\r\n'),'text/csv');
};
rebuild(1);
