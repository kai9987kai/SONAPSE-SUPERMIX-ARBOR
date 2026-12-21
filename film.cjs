// Optional offline preview of a recorded trajectory. Node, @napi-rs/canvas and FFmpeg only.
'use strict';
const {createCanvas}=require('@napi-rs/canvas'),fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process'), {once}=require('node:events');
const {Session}=require('./v2.js'),assert=require('node:assert/strict');
const get=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const {drawActivity,drawScene}=new Function(get('activity.js')+'\n'+get('scene.js')+'\nreturn {drawActivity,drawScene};')();
const W=1440,H=856,rate=24;
const canvas=createCanvas(W,H),c=canvas.getContext('2d');
const mint='#64ebcb',ink='#0a1720',coral='#ff916f',violet='#bbabff',gold='#f1ca79',muted='#a9c1cf',white='#eef9fd';
const palette=[mint,coral,violet];
function box(x,y,w,h,col,rad=0){
 c.beginPath();c.fillStyle=col;c.roundRect(x,y,w,h,rad);c.fill();
}
function text(x,y,s,r=18,col=white,b=false,align='left'){
 c.textBaseline='middle';c.textAlign=align;c.fillStyle=col;c.font=(b?'bold ':'')+r+'px "DejaVu Sans",sans-serif';c.fillText(String(s),x,y);
}
function embed(x,y,w,h,fn,d){
 c.save();c.translate(x,y);c.beginPath();c.rect(0,0,w,h);c.clip();fn(c,w,h,d);c.restore();
}
function line(x,y,u,v,col,l=2){
 c.lineWidth=l;c.strokeStyle=col;c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke();
}
function heading(x,y,s){text(x,y,s,16,muted,true);}
function make(p,phase,from,cells,w,s,info){
 const f=cells[0];box(0,0,W,H,'#050e15');
 text(34,47,'ARBOR–2',33,white,true);
 text(244,47,'SONAPSE  ×  SUPERMIX',17,mint,true);
 text(1404,46,'SIGNAL STORM     /     SPLIT TRIO     /     SEED 87',16,muted,true,'right');
 line(34,83,1406,83,'#1f3a46');
 for(const [x,b] of [[32,796],[845,563]]){
  box(x,105,b,494,'#112531',15);box(x+1,165,b-2,416,ink);
 }
 text(55,135,'Cell A    /    Dendritic activity',23,white,true);text(806,135,f.shortcuts.length+' new links',17,gold,false,'right');
 text(868,135,'Causeway',23,white,true);
 for(let i=0;i<6;i++){
  const x=1163+39*i,ok=w.history[i]?.ok;
  box(x,120,30,30,ok?'#185344':'#223a49',15);text(x+15,135,ok?'✓':i+1,15,ok?mint:muted,true,'center');
 }
 embed(33,165,794,416,drawActivity,{...f,prev:from.v,lane:-1,chosen:-1,isolate:false,phase,cut:false});
 embed(846,165,561,416,drawScene,{row:w.row,x:w.x,y:w.y,prevX:from.x,prevY:from.y,phase,history:w.history,events:s.observation?.events||[],end:!!w.end});
 text(38,634,info,21,w.end?mint:white,true);
 text(1403,634,'Tick '+String(w.t).padStart(2,'0')+' / 55     •     '+w.points+' points',18,gold,true,'right');
 box(32,664,796,157,'#0d1e29',13);box(845,664,563,157,'#0d1e29',13);
 for(let k=0;k<3;k++){
  const x=55+k*259;
  heading(x,698,'CELL '+['A','B','C'][k]+(k?'    /    SENSOR':'    /    MOTOR'));
  for(let j=0;j<3;j++){
   const v=cells[k].bank[j],xp=x+j*76;
   box(xp,722,63,74,'#152d39',9);
   text(xp+31,743,j+1,15,palette[j],true,'center');
   text(xp+31,774,v===0?'·':v>0?'R':'L',24,v===0?muted:white,true,'center');
  }
 }
 heading(869,698,'MOTOR SCORES    /    CELL A');
 for(let i=0;i<3;i++){
  const y=735+i*30,t=f.logits[i];text(869,y,['Forward','Left','Right'][i],16,white);
  box(978,y-4,314,8,'#203744',4);line(1135,y-6,1135,y+6,muted,1);
  const width=Math.min(157,Math.abs(t)*146);if(width>.5)box(t>0?1135:1135-width,y-4,width,8,t>0?mint:coral,3);
  text(1383,y,t.toFixed(2),16,white,false,'right');
 }
 const pos=1400*((p-1)+phase)/55;
 box(32,837,Math.min(1376,pos*1376/1400),3,mint);
}
async function main(){
 const out=process.argv[2],s=new Session({seed:87}),w=s.world;
 const ff=out?spawn('ffmpeg',['-loglevel','error','-y','-f','rawvideo','-pixel_format','rgba','-video_size',W+'x'+H,'-framerate',String(rate),'-i','-','-an','-c:v','libx264','-threads','4','-crf','17','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',out],{stdio:['pipe','inherit','inherit']}):null;
 const done=ff?once(ff,'close'):null;let total=0;
 while(!w.end){
  const a=s.controller.cells[0];
  const from={x:w.x,y:w.y,v:a.v.slice()};s.step();
  const obs=s.observation;
  const act=['left','forward','right'][s.action+1];
  const info=w.end?'Delivered    /    All six priority choices correct':
    w.last?'Gate '+w.history.length+'    /    Signal '+(w.last.key+1)+' has priority. A turns '+act+'.':
    obs.events.length?obs.events.map(e=>'Signal '+(e.key+1)+'    /    '+(e.valid?'Store '+(e.sign>0?'right':'left'):'Distractor ignored')).join('  ·  '):
    a.received?'A receives a signal from its neighbours, one tick later.':
    w.x&&!w.branched&&Math.abs(w.x)===2?'Side gust    /    The rover is two tiles off centre.':
    obs.offset?'Recovery    /    A steers '+act+'.':'On course    /    Approaching the next gate';
  let frames=(w.end?34:w.last?15:(obs.events.length||a.received||w.x)?11:6);
  if(!out && ![4,7,13,20,55].includes(w.t))continue;
  for(let i=0;i<(out?frames:1);i++){
   const p=out?Math.min(1,(i+1)/Math.min(9,frames)):.78;
   make(w.t,p,from,s.controller.cells,w,s,info);total++;
   if(!out)fs.writeFileSync('../preview'+w.t+'.png',canvas.toBuffer('image/png'));
   else if(!ff.stdin.write(canvas.data()))await once(ff.stdin,'drain');
  }
 }
 assert.equal(w.t,55);assert.equal(w.end,'success');
 if(ff){ff.stdin.end();const [code]=await done;assert.equal(code,0);console.log(total+' frames, '+(total/rate).toFixed(2)+' seconds');}
}
main().catch(e=>{console.error(e);process.exitCode=1});
