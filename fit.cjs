'use strict';
const {Session}=require('./v2.js'), fs=require('node:fs'), path=require('node:path');
// No observation from the test set. The demonstration policy has its own history.
const X=[],Y=[];let count=0;
for(let seed=101;seed<=148;seed++){
 const split=seed%2===0;
 const task=new Session({seed,split,mode:['relay','storm','reverse'][seed%3],n:split?3:1});
 const b=[0,0,0],w=task.world;
 while(!w.end){
  const obs=w.observe();
  for(const e of obs.events)if(e.valid)b[e.key]=e.sign;
  let a=-Math.sign(obs.offset);
  if(obs.gate)a=b[obs.gate.priority?obs.gate.first:obs.gate.second];
  const x=task.controller.encode(obs);
  X.push(x);Y.push([0,-1,1].indexOf(a));count++;
  // Three masked feature views per fork to keep missing evidence in distribution.
  if(obs.gate) for(const mask of [1,2,3]){
   const view=x.slice();
   if(mask&1)view[5]=view[8]=0;
   if(mask&2)view[6]=view[9]=0;
   view[7]=0;X.push(view);Y.push([0,-1,1].indexOf(a));
  }
  w.advance(a);
 }
 if(w.end!=='success') throw Error('Teacher failed');
}
const d=X[0].length,alpha=.1;
const A=Array.from({length:d},(_,i)=>Array.from({length:d+3},(_,j)=>i===j?alpha:0));
X.forEach((x,t)=>x.forEach((u,i)=>{
 x.forEach((v,j)=>A[i][j]+=u*v);A[i][d+Y[t]]+=u;
}));
for(let i=0;i<d;i++){
 let k=i;
 for(let j=i+1;j<d;j++)if(Math.abs(A[j][i])>Math.abs(A[k][i]))k=j;
 [A[i],A[k]]=[A[k],A[i]];
 const divisor=A[i][i];if(Math.abs(divisor)<1e-12)throw Error('Singular fit');
 A[i]=A[i].map(x=>x/divisor);
 for(let j=0;j<d;j++)if(j!==i)A[j]=A[j].map((v,l)=>v-A[j][i]*A[i][l]);
}
const W=[0,1,2].map(j=>A.map(row=>+row[d+j].toFixed(10)));
const file=path.join(__dirname,'trained.json'),payload=JSON.stringify(W)+'\n';
if(process.argv.includes('--verify'))require('node:assert/strict').equal(fs.readFileSync(file,'utf8'),payload);
else fs.writeFileSync(file,payload);
console.log(JSON.stringify({decisions:count,rows:X.length,features:d,alpha,coefficients:3*d,seeds:[101,148]}));
