/* ARBOR-1. Shared browser / Node engine. No environment, teacher or answer state. */
'use strict';
const Arbor = (() => {
  const {tanh, exp, abs, sqrt, min, max, cos, sin} = Math;
  const vec = n => new Float64Array(n), clip=(x,m=1)=>max(-m,min(m,x));
  const dot=(a,b)=>a.reduce((s,v,k)=>s+v*b[k],0);
  const quant=x=>Math.round(127*clip(x));
  const decode=q=>q/127;
  const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const norm=x=>sqrt(dot(x,x));
  function ball(v,r=.8) {
    const scale=r/max(r,norm(v));
    return v.map(x=>x*scale);
  }
  function mobius(x,y) {
    const a=dot(x,x), b=dot(y,y), c=dot(x,y), d=max(1e-8,1+2*c+a*b);
    return ball(x.map((v,i)=>((1+2*c+b)*v+(1-a)*y[i])/d),.9999);
  }
  function bits(x) {let n=0; while(x){x &= x-1; ++n;} return n;}
  // Synchronous fixed ports. Null indicates an absent envelope. A zero vector is valid.
  // First four amplitudes are signed. Last two lanes are quadratures.
  function pack(out,k,v,start,r,i,lane) {
    if(lane<0) {
      for(let j=0;j<4;j++) out[k+j]=quant(v[start+j]);
      out[k+4]=quant(r); out[k+5]=quant(i);
    } else {
      for(let j=0;j<6;j++) out[k+j]=0;
      out[k+lane]=quant(v[start+lane]);
    }
  }
  function compile(g,shuffle) {
    const N=g.labels.length, E=g.arcs.length;
    if(!N || !E) throw Error('Empty graph');
    let seed=1789;
    const rand=()=> (seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296;
    const src=new Uint32Array(E), dst=new Uint32Array(E), w=vec(E), total=vec(N);
    const buckets=[[],[],[]];
    g.arcs.forEach(([a,b,l],e)=>{
      if(![a,b,l].every(Number.isInteger)||a<0||b<0||a>=N||b>=N||l<0||l>2) throw Error('Invalid route');
      src[e]=a; dst[e]=b; buckets[l].push(e);
      w[e]=[1,.84,.68][l]; total[b]+=w[e];
    });
    // Permute origins within each layer. In/out row counts preserved, duplicates allowed.
    if(shuffle) for(const ids of buckets) for(let i=ids.length-1;i>0;i--) {
      const a=ids[i], b=ids[Math.floor(rand()*(i+1))];
      [src[a],src[b]]=[src[b],src[a]];
    }
    for(let e=0;e<E;e++) w[e]/=total[dst[e]];
    return {N,E,src,dst,w};
  }
  const cache=new WeakMap();
  function routes(g,shuffle) {
    if(!cache.has(g)) cache.set(g,[]);
    const a=cache.get(g), index=+!!shuffle;
    return a[index]||(a[index]=compile(g,shuffle));
  }
  class Pool {
    constructor() {
      this.memory=vec(16); this.held=vec(4); this.mask=0;
      this.regulator=vec(2); this.amp=vec(4); this.ca=0; this.atp=1; this.surprise=0;
    }
    integrate(input,plain) {
      this.amp=input;
      let mask=0;
      for(let j=0;j<4;j++) if(abs(input[j])>.05) mask|=1<<(2*j+(input[j]>0?1:0));
      this.surprise=bits(mask^this.mask)/8;
      this.mask=mask;
      if(plain) return;
      const load=norm(input)*.5;
      // Two slow nuclear regulators per pool, tracking activity and surprise.
      this.regulator[0]=.96*this.regulator[0]+.04*load;
      this.regulator[1]=.94*this.regulator[1]+.06*this.surprise;
      this.ca=min(1,.88*this.ca+.25*max(0,load-.12));
      this.atp=clip(this.atp+(.05+.03*this.regulator[0])*(1-this.atp)-.018*load);
      const gain=(this.atp/(this.atp+.25))*(1-.2*this.ca);
      // Four local one-hot keys. Each column predicts the coincident signal.
      // A quiet receptor causes passive decay, never an observed zero target.
      for(let q=0;q<16;q++) this.memory[q]*=.992;
      for(let k=0;k<4;k++) {
        if(abs(input[k])>.05) {
          let err=0;
          for(let j=0;j<4;j++) err+=(input[j]-this.memory[4*j+k])**2;
          const lr=min(.98,gain*(.87+.05*this.regulator[1]+.5*this.surprise+.12*err));
          for(let j=0;j<4;j++) {
            const p=4*j+k;
            this.memory[p]=clip(this.memory[p]+lr*(input[j]-this.memory[p]));
          }
        }
        let context=0;
        for(let j=0;j<4;j++) if(j!==k) context+=abs(input[j])*this.memory[4*k+j]/3;
        this.held[k]=clip(this.memory[5*k]+.08*context);
      }
    }
  }
  class Cell {
    constructor(top,id,opts) {
      this.top=top; this.id=id; this.o=opts;
      const N=top.N;
      this.v=vec(N*4); this.msg=new Int8Array(N*6);
      this.flux=vec(N*4); this.osc=vec(N*2);
      this.pools=seq(4,()=>new Pool()); this.h=seq(6,()=>vec(4));
      this.segments=seq(3,()=>seq(4,()=>vec(4))); this.taps=seq(3,()=>vec(4)); this.axons=seq(3,()=>vec(4));
      this.myelin=Float64Array.from([.8,.45,.2]);
      this.last=vec(4); this.tick=0; this.phase=[0,0]; this.incoming=vec(4);
      this.sent=null; this.features=[]; this.logits=[0,0,0];
    }
    receive(mail) {
      this.incoming.fill(0);
      let count=0;
      for(const p of mail) {
        if(!p||p.src===this.id||p.tick!==this.tick-1||p.data.length!==6) continue;
        const match=clip(p.data[4]/127*this.phase[0]+p.data[5]/127*this.phase[1]);
        const gate=.94+.06*match;
        for(let k=0;k<4;k++) this.incoming[k]+=gate*decode(p.data[k]);
        count++;
      }
      // The first receptor encodes persistent context. The other three are
      // local telemetry. Strong recurrent telemetry causes stale corrections.
      if(count) for(let k=0;k<4;k++) this.incoming[k]*=(k===0 ? .34 : .018)/count;
    }
    dendrites(obs) {
      const {N,E,src,dst,w}=this.top, {plain,scalar,cut}=this.o;
      const {v,msg,osc,flux,tick}=this;
      let re=0,im=0;
      // Proximal receptors (0), distal recurrence (1), apical mail (2), basal (3).
      // Proximal input and peer packets have no direct route to the somas.
      for(let j=0;j<N;j++) {
        const role=j%4, z=j*2, p=j*4;
        let drive=0;
        for(let k=0;k<4;k++) {
          const u=role===0?obs[k]*obs[4]:role===2?this.incoming[k]:0;
          v[p+k]=tanh(1.25*u+(plain?0:.035*v[p+k]));
          drive+=v[p+k]*.25;
        }
        if(!plain) {
          const x=osc[z], y=osc[z+1], a=exp(.25*(-.12-x*x-y*y)), omega=.24+.13*role+.03*this.id;
          osc[z]=clip(a*(cos(omega)*x-sin(omega)*y)+.25*drive);
          osc[z+1]=clip(a*(sin(omega)*x+cos(omega)*y));
          re+=osc[z]; im+=osc[z+1];
        }
      }
      this.phase=[re/N,im/N];
      for(let round=0;round<2;round++) {
        flux.fill(0);
        for(let j=0;j<N;j++) pack(msg,j*6,v,j*4,osc[2*j],osc[2*j+1],scalar?((j>>2)+tick+round)%4:-1);
        if(!cut) for(let e=0;e<E;e++) {
          const s=src[e]*6, b=dst[e], f=b*4;
          const align=(msg[s+4]*osc[2*b]+msg[s+5]*osc[2*b+1])/127;
          const weight=w[e]*(scalar?4:1)*(plain?1:.95+.05*clip(align))/127;
          for(let k=0;k<4;k++) flux[f+k]+=weight*msg[s+k];
        }
        for(let j=0;j<N;j++) {
          const role=j%4, p=j*4;
          for(let k=0;k<4;k++) {
            const x=flux[p+k];
            const tau=.14+.035*role+.12/(1+exp(6*abs(x)));
            const leak=plain?0:exp(-1/tau);
            const target=tanh(1.6*x+((role===0||role===2) ? .55 : .2)*v[p+k]);
            v[p+k]=leak*v[p+k]+(1-leak)*target;
          }
        }
      }
      const sums=seq(4,()=>vec(4)), counts=[0,0,0,0];
      // Pool only received currents, never local injections.
      for(let j=0;j<N;j++) {
        const b=(j>>2)%4;
        counts[b]++;
        for(let k=0;k<4;k++) sums[b][k]+=flux[4*j+k];
      }
      this.pools.forEach((p,b)=>p.integrate(sums[b].map(x=>tanh(2.7*x/max(1,counts[b]))),plain));
    }
    soma() {
      const plain=this.o.plain, [f,s,c,p,i,b]=this.h;
      const u=vec(4), memory=vec(4);
      for(const pool of this.pools) for(let k=0;k<4;k++) {
        u[k]+=.25*pool.amp[k];
        memory[k]+=.25*pool.held[k];
      }
      const joint=plain?u:mobius(ball(u.map(x=>.5*x)),ball(memory.map(x=>.34*x)));
      const h=seq(6,()=>vec(4));
      for(let k=0;k<4;k++) {
        // Old-state coupling for fast / slow; two local relaxations in predictive soma.
        h[0][k]=tanh(1.4*u[k]+(plain?0:.04*s[k]));
        h[1][k]=plain?u[k]:.82*s[k]+.18*tanh(1.3*memory[k]+.15*f[k]);
        h[2][k]=plain?u[k]:tanh(1.45*memory[k]+.32*joint[k]+.08*i[k]);
        let pred=p[k];
        for(let r=0;r<2;r++) pred=.5*pred+.5*tanh(.5*f[k]+.45*c[k]-.3*(pred-f[k]));
        h[3][k]=plain?u[k]:pred;
        const trust=1/(1+abs(f[k]-p[k]));
        h[4][k]=plain?u[k]:tanh(.6*joint[k]+.3*trust*pred+.18*b[k]);
        h[5][k]=plain?u[k]:tanh(2.1*(u[k]-.4*f[k])+.14*b[k]);
      }
      this.h=h; this.input=u; this.recall=memory;
      this.wedge=this.last[0]*u[3]-this.last[3]*u[0];
      this.last=u;
    }
    project() {
      const [f,s,c,p,i,b]=this.h, plain=this.o.plain;
      const starts=[f,c,i], aux=[b,s,p];
      for(let a=0;a<3;a++) {
        const old=this.taps[a], y=this.axons[a], m=plain?1:this.myelin[a];
        for(let k=0;k<4;k++) {
          const ais=tanh(1.45*starts[a][k]);
          const delayed=m*ais+(1-m)*old[k];
          old[k]=ais;
          const branch=plain?0:.16*aux[a][k]+.025*y[k];
          // Four forward sub-segments, two receiving collaterals on each axon.
          let z=ais;
          for(let r=0;r<4;r++) {
            const segment=this.segments[a][r];
            z=tanh(1.08*z+(r===1 ? .18*delayed : r===2 ? branch : 0)+(plain?0:.012*segment[k]));
            segment[k]=z;
          }
          y[k]=z;
        }
        if(!plain) this.myelin[a]=max(.08,min(.98,m+.015*(norm(y)*.5-.38)));
      }
      const [a,d,e]=this.axons, gate=a[1];
      // The classifier is a learned terminal inside the cell. No environment rules.
      this.features=[1,...a,...d,...e, gate*d[0],gate*e[0],gate*a[2],
        a[2]*d[0],this.wedge,gate*a[0],gate*gate,a[2]*a[2]];
      const data=new Int8Array(6);
      pack(data,0,d,0,...this.phase,this.o.scalar?(this.tick+this.id)%4:-1);
      this.sent={src:this.id,tick:this.tick,data};
    }
    advance(obs,mail) {
      this.receive(mail); this.dendrites(obs); this.soma(); this.project();
      this.tick++;
    }
  }
  const defaultWeights=typeof module!=='undefined'&&module.exports?require('./weights.json'):ARBOR_WEIGHTS;
  class Network {
    constructor(graph,options={},weights=defaultWeights) {
      this.o={n:1,mask:0,...options};
      if(![1,2,3].includes(this.o.n)||!Number.isInteger(this.o.mask)||this.o.mask<0||this.o.mask>=2**this.o.n)
        throw Error('Expected 1–3 cells and a valid erasure mask');
      this.weights=weights; this.top=routes(graph,this.o.shuffle);
      this.reset();
    }
    reset() {
      this.cells=seq(this.o.n,i=>new Cell(this.top,i,this.o));
      this.stepIndex=0;
    }
    encode(obs) {
      if(!obs||obs.length!==5||!Array.from(obs).every(x=>Number.isFinite(x)&&abs(x)<=1)) throw Error('Expected five bounded sensory values');
      if(this.o.reset) this.reset();
      const mail=this.o.mute?[]:this.cells.map(c=>c.sent);
      const mask=this.o.mask|(this.o.blind?1:0);
      for(const c of this.cells) {
        const input=Array.from(obs);
        if(mask & (1<<c.id)) input[0]=0;
        c.advance(input,mail);
      }
      this.stepIndex++;
      return this.cells[0].features;
    }
    step(obs) {
      const x=this.encode(obs), W=this.weights;
      if(W.length!==3||W.some(w=>w.length!==x.length)) throw Error('Train or supply a valid terminal readout');
      for(const c of this.cells) {
        c.logits=W.map(w=>dot(w,c.features));
        if(!c.logits.every(Number.isFinite)) throw Error('Invalid action scores');
      }
      const y=this.cells[0].logits;
      return y.indexOf(max(...y));
    }
  }
  return {Network,pack,mobius,compile,Cell,Pool};
})();
if(typeof module!=='undefined'&&module.exports) module.exports=Arbor;
