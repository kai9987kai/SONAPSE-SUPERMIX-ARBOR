/**
 * ARBOR-2 · voltage field and route inspector.
 * The four arbors are a drawing scaffold for site roles, not anatomical positions
 * or inferred graph edges. Signals, incident routes and grafts come from state.
 * Geometry is deterministic, independent of model RNG and cached across frames.
 */
const drawActivity = (() => {
  const ink='#0a1720', mint='#64ebcb', coral='#ff916f', gold='#f1ca79';
  const palette=[mint,'#6bc9ff','#bbabff',gold];
  const names=['Proximal','Distal','Apical','Basal'];
  const {abs,max,min,sqrt,hypot,cos,sin,PI}=Math, TAU=2*PI;
  const clamp=(a,l=0,h=1)=>max(l,min(a,h));
  const point=(a,b,u)=>[a[0]+u*(b[0]-a[0]),a[1]+u*(b[1]-a[1])];
  function along([a,b,c,d],t){
    const s=1-t, A=s*s*s, B=3*s*s*t, C=3*s*t*t, D=t*t*t;
    return [A*a[0]+B*b[0]+C*c[0]+D*d[0],A*a[1]+B*b[1]+C*c[1]+D*d[1]];
  }
  const cached = new Map();
  function layout(W,H,N){
    const key=[W,H,N].join('/');
    if(cached.has(key)) return cached.get(key);
    // Use a fixed local generator exclusively for the blue-noise site layout.
    let seed=596042;
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
    const small=W<510, scale=clamp(min(W/650,H/390),.55,1.4);
    const radius=min(W*.031,H*.050,24);
    const x=W*.529,y=H*.5,rx=W*.5,ry=max(H*.22,H*.5-(small?38:45));
    const sy=min(ry*.44,W*.114);
    // Left-hand side inputs B,S,P pair with the three initiation somas F,C,I.
    const somas=[[.616,-.94],[.517,-.07],[.639,.06],[.540,1.04],[.613,.97],[.543,-1.04]]
      .map(([u,v])=>[W*u,y+sy*v]);
    const sites=Array(N), tree=[];
    for(let role=0;role<4;role++) {
      const centre=(role-1.5)*.932;
      const root=[x-rx*.045,y+sy*[-1,-.27,.28,1][role]];
      const nodes=[];
      for(let i=role;i<N;i+=4) {
        let best=-1, pick;
        // Best of seeded candidates. The hollow centre leaves room for the somas.
        for(let trial=0;trial<32;trial++) {
          const t=centre+(random()-.5)*.85;
          const r=(nodes.length||trial>5?sqrt(.095+.905*random()):.304)*(1-.038*cos(8*t)-.035*sin(17*t));
          const q=[x-rx*cos(t)*r,y+ry*sin(t)*r];
          // Keep the core clear even at the widest aspect ratio.
          let gap=1e6;
          const clearance=1.44*radius+3;
          for(const soma of somas) if((soma[0]-q[0])**2+(soma[1]-q[1])**2<clearance**2) {
            gap=-.5; break;
          }
          for(const old of nodes) {
            gap=min(gap,(q[0]-old.q[0])**2+(q[1]-old.q[1])**2);
            if(gap<=best) break;
          }
          if(gap>best) {best=gap;pick={i,q,r,weight:1,children:0};}
        }
        nodes.push(pick); sites[i]=pick.q;
      }
      nodes.sort((a,b)=>a.r-b.r);
      const origin={q:root,r:0,weight:0,children:0,dx:-cos(centre),dy:sin(centre)};
      for(let j=0;j<nodes.length;j++){
        const n=nodes[j];
        let cost=Infinity;
        for(let k=-1;k<j;k++){
          const p=k<0?origin:nodes[k];
          const dx=n.q[0]-p.q[0],dy=n.q[1]-p.q[1],d=hypot(dx,dy);
          const alignment=(p.dx*dx+p.dy*dy)/d;
          const score=d*(1+.52*(1-alignment)+.13*p.children**2);
          if(score<cost){cost=score;n.parent=p;n.dx=dx/d;n.dy=dy/d;n.d=d;}
        }
        const p=n.parent;
        p.children++;
        const bend=(random()-.5)*.32*n.d;
        const a=p.q,b=[a[0]+p.dx*n.d*.54,a[1]+p.dy*n.d*.54];
        const c=[n.q[0]-.34*n.dx*n.d-n.dy*bend,n.q[1]-.34*n.dy*n.d+n.dx*bend];
        n.path=[a,b,c,n.q]; n.role=role;
      }
      for(let j=nodes.length-1;j>=0;j--)nodes[j].parent.weight+=nodes[j].weight;
      const som=somas[[5,1,1,3][role]];
      tree.push({role,weight:70,path:[som,point(som,root,.47),point(som,root,.72),root],i:nodes[0].i},...nodes);
    }
    // Axon centre lines and their three release collaterals.
    const axons=[0,1,2].map(i=>{
      const sign=i-1,p=somas[i*2], level=y+ry*sign*.68;
      const end=[W*.895,level];
      return [p,[W*.729,p[1]+sy*sign*.18+sy*(i===1?-.38:.21)],
        [W*.775,level+sy*(i===1?.44:-.18)],end];
    });
    const result={sites,somas,tree,axons,small,scale,radius,sy,ry};
    if(cached.size>=3)cached.delete(cached.keys().next().value);
    cached.set(key,result);return result;
  }
  function strongest(v,lane,base=0) {
    if(!v)return 0;
    if(lane>=0)return v[base+lane]||0;
    let q=0;
    for(let i=0;i<4;i++)if(abs(v[i+base])>abs(q))q=v[i+base];
    return q;
  }
  function renderer(ctx,W,H,state) {
    const {top,v,prev,shortcuts=[],lane=-1,cut=false}=state;
    const N=Math.floor(v.length/4);
    if(!W||!H||!N)return [];
    const {sites,somas,tree,axons,small,scale:S,radius:R,sy,ry}=layout(W,H,N);
    const chosen=Number.isInteger(state.chosen)&&state.chosen>=0&&state.chosen<N?state.chosen:-1;
    const isolate=chosen>=0&&state.isolate;
    const phase=clamp(state.phase??1),t=phase*phase*(3-2*phase);
    const volts=new Float64Array(N),delta=new Float64Array(N);
    for(let j=0;j<N;j++){
      const a=strongest(v,lane,4*j), b=prev?strongest(prev,lane,4*j):a;
      volts[j]=b+(a-b)*t;delta[j]=abs(a-b)*(1-t);
    }
    const curve=(p,color,thick,alpha=1)=>{
      ctx.beginPath();ctx.moveTo(...p[0]);ctx.bezierCurveTo(...p[1],...p[2],...p[3]);
      ctx.strokeStyle=color;ctx.lineWidth=thick;ctx.globalAlpha=alpha;ctx.stroke();
    };
    const disc=(p,r,color,alpha=1,stroke=0)=>{
      ctx.beginPath();ctx.arc(...p,r,0,TAU);ctx.globalAlpha=alpha;
      if(stroke){ctx.lineWidth=stroke;ctx.strokeStyle=color;ctx.stroke();}
      else{ctx.fillStyle=color;ctx.fill();}
    };
    const text=(x,y,value,col,size=10,align='center')=>{
      ctx.globalAlpha=1;ctx.fillStyle=col;ctx.font='500 '+size+'px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace';
      ctx.textAlign=align;ctx.textBaseline='middle';ctx.fillText(value,x,y);
    };
    const glow=(p,r,col,a)=>{
      if(!ctx.createRadialGradient)return;
      const g=ctx.createRadialGradient(...p,0,...p,r);
      g.addColorStop(0,col);g.addColorStop(1,col+'00');disc(p,r,g,a);
    };
    const wire=(p,col,w,a)=>{curve(p,col,w*2.7,a*.1);curve(p,col,w,a);};
    const pulse=(p,u,color,gain)=>{
      if(gain<.006)return;
      const q=along(p,u),r=(1.3+gain*1.4)*S;
      disc(q,3.4*r,color,.10+.15*gain);disc(q,r,color,.90);disc(q,r*.51,'#ffffff',.86);
    };
    ctx.save();
    ctx.lineJoin='round';ctx.lineCap='round';ctx.setLineDash([]);
    ctx.globalAlpha=1;ctx.fillStyle=ink;ctx.fillRect(0,0,W,H);
    glow([W*.415,H*.47],H*.88,'#123849',.58);
    // Small registration marks on a dark field.
    ctx.globalAlpha=.24;ctx.fillStyle='#6594a7';
    const pitch=small?17:21;
    for(let x=W*.5%pitch;x<W;x+=pitch)for(let y=H*.5%pitch;y<H;y+=pitch)ctx.fillRect(x,y,1,1);
    for(const n of tree){
      const g=sqrt(abs(volts[n.i]));
      const diameter=max(.67,S*(.56+.38*sqrt(n.weight)+.5*g));
      curve(n.path,palette[n.role],diameter,(isolate?.068:.46)+(isolate?.04:.40)*g);
    }
    // The soma membrane is a schematic outline. It has no independent dynamics.
    const sx=W*.578,sy0=H*.50;
    const skin=[
      [sx-W*.041,sy0-1.47*sy],[sx+W*.048,sy0-1.39*sy],[sx+W*.081,sy0-.58*sy],
      [sx+W*.104,sy0+.05*sy],[sx+W*.071,sy0+.70*sy],[sx+W*.045,sy0+1.35*sy],
      [sx-W*.051,sy0+1.46*sy],[sx-W*.080,sy0+.61*sy],[sx-W*.112,sy0-.07*sy],
      [sx-W*.073,sy0-.8*sy]];
    ctx.beginPath();ctx.moveTo(...point(skin[0],skin[1],.5));
    for(let i=1;i<=skin.length;i++){
      const a=skin[i%skin.length],b=skin[(i+1)%skin.length];
      ctx.quadraticCurveTo(...a,...point(a,b,.5));
    }
    ctx.globalAlpha=isolate?.27:.66;ctx.fillStyle='#173d46';ctx.fill();
    ctx.lineWidth=1;ctx.strokeStyle='#427585';ctx.stroke();
    const somaValues=state.h.map(row=>strongest(row,lane));
    for(const [a,b] of [[5,0],[1,2],[3,4],[0,1],[1,3],[1,5],[2,4],[3,2],[4,5]]){
      const p=somas[a],q=somas[b],k=point(p,q,.5);k[0]+=((a+b)%2?6:-6)*S;
      const g=abs(somaValues[a]);
      wire([p,k,k,q],mint,S*(1+g),isolate?.1:.36+.39*g);
    }
    for(let i=0;i<3;i++) {
      const p=axons[i],seg=state.segments[i],base=[mint,'#6bc9ff','#bbabff'][i];
      const faded=isolate?.32:1;
      wire(p,base,1.8*S,.53*faded);
      for(let j=0;j<4;j++) {
        const v=strongest(seg[j],lane),a=abs(v),c=v<0?coral:base;
        const start=.19+j*.201,end=start+.133;
        const branch=[start,start+.047,end-.047,end].map(f=>along(p,f));
        wire(branch,c,(5+2*a)*S,(.36+.55*a)*faded);
        curve(branch,'#e6ffff',1.05*S,(.29+.53*a)*faded);
      }
      const delivered=strongest(seg[3],lane);
      const value=abs(delivered),color=delivered<0?coral:base;
      for(let j=-1;j<=1;j++) {
        const tip=[W*(j?.95:.973),p[3][1]+ry*.146*j];
        const twig=[p[3],[W*.925,p[3][1]],[W*.918,tip[1]],tip];
        wire(twig,color,S*(1.22+value),faded*(.48+.5*value));
        if(value>.03)disc(tip,S*8,color,faded*.16*value);
        disc(tip,S*(2.7+value*1.5),color,faded*(.54+.45*value));
      }
      if(!isolate)pulse(p,phase,color,abs(strongest(seg[min(3,Math.floor(4*phase))],lane)));
    }
    const connected=new Uint8Array(N);
    let ins=0,outs=0;
    // Focus renders every incident row, including parallel layers and loops.
    // Overview retains the strongest weighted source activity in each bucket.
    const focus=[],best=Array(20),counts=new Map();
    // ARBOR-2 reserves extra capacity after the fixed multiplex. The newest
    // plastic links are supplied separately and become effective next tick.
    const fixed=top?min(top.E??top.src.length,top.src.length,5863):0;
    if(!cut)for(let e=0;e<fixed;e++) {
      if(top.w&&top.w[e]===0)continue;
      const a=top.src[e], b=top.dst[e];
      const g=abs(volts[a])*(top.w?.[e]??1);
      if(a===chosen||b===chosen){
        if(b===chosen)ins++;
        if(a===chosen)outs++;
        connected[a]=connected[b]=1;
        const id=a*N+b,slot=counts.get(id)||0;
        counts.set(id,slot+1);focus.push({a,b,g,slot});
      } else if(chosen<0&&g>.0005){
        const bucket=((a*613+b*271)%20);
        if(!best[bucket]||best[bucket].g<g)best[bucket]={a,b,g,slot:0};
      }
    }
    function arc(a,b,slot=0,mult=1) {
      const p=sites[a], q=sites[b];
      if(a===b) {
        const r=S*(13+slot*4);
        return [p,[p[0]+r,p[1]-r*1.9],[p[0]-r,p[1]-r*1.9],q];
      }
      const d=hypot(q[0]-p[0],q[1]-p[1])||1;
      const k=mult*(min(.23*d,29*S)+(slot*4)*S);
      const fx=(p[1]-q[1])*k/d,fy=(q[0]-p[0])*k/d;
      return [p,[p[0]*.72+q[0]*.28+fx,p[1]*.72+q[1]*.28+fy],
        [p[0]*.28+q[0]*.72+fx,p[1]*.28+q[1]*.72+fy],q];
    }
    for(const item of chosen<0?best:focus){
      if(!item)continue;
      const {a,b,g,slot}=item,path=arc(a,b,slot);
      const c=chosen>=0?(a===chosen?coral:mint):volts[a]<0?coral:mint;
      const amount=min(1,g*6),opacity=chosen<0?.09+.23*amount:(isolate?.40:.26)+.32*amount;
      curve(path,c,(chosen<0?.70:1.05)+amount*.36,opacity);
      if(g>.0005)pulse(path,phase,c,amount);
    }
    let plastic=0;
    if(!cut)for(const {src:a,dst:b,weight,age} of shortcuts) {
      const incident=a===chosen||b===chosen;
      if(!sites[a]||!sites[b]||!weight||(isolate&&!incident))continue;
      if(incident) {plastic++;connected[a]=connected[b]=1;}
      const path=arc(a,b,0,-1.12), amount=clamp(abs(weight));
      const strength=abs(volts[a]), fresh=age===0||shortcuts.length<=4;
      const alpha=incident?.97:chosen>=0?.085:fresh?.68:.105+.12*amount;
      if(fresh||incident)curve(path,gold,4*S,alpha*.09);
      ctx.setLineDash([3.4,4.2]);curve(path,gold,(incident?1.8:fresh?1.2:.8)*S,alpha);ctx.setLineDash([]);
      disc(sites[b],(fresh?5:3.3)*S,gold,alpha,1);
      // A newborn edge cannot have carried the previous pass.
      if(age!==0&&strength>.004&&(incident||strength>.16))pulse(path,phase,gold,amount*strength);
    }
    for(let j=0;j<N;j++) {
      const p=sites[j],amount=abs(volts[j]),d=min(1,delta[j]);
      const color=palette[j%4],opacity=chosen===j||connected[j]?1:isolate?.135:1;
      const r=(1.85+1.14*sqrt(amount)+.45*d)*max(.63,S);
      if(amount>.025||d>.025) {
        disc(p,r*3.35,color,(.086*sqrt(amount)+.068*d)*opacity);
        disc(p,r*1.86,color,(.16*sqrt(amount)+.09*d)*opacity);
      }
      disc(p,r,color,(.78+.22*amount)*opacity);
      if(amount>.17)disc(p,r*.55,volts[j]<0?'#ffd4c9':'#eeffff',opacity*.96*amount);
    }
    const shorts=['F','S','C','P','I','B'];
    for(let i=0;i<6;i++) {
      const p=somas[i], val=somaValues[i], g=abs(val),c=val<0?coral:palette[[0,1,1,2,2,0][i]];
      const a=isolate?.42:1;
      glow(p,R*2.1,c,a*(.18+.39*sqrt(g)));
      disc(p,R*1.14,c,a*.11);
      disc(p,R,ink,a*.86);disc(p,R,c,a*(.64+.36*g),1);
      disc(p,R*.74,c,a*(.22+.48*sqrt(g)));
      if(g>.002) {
        ctx.globalAlpha=a;ctx.lineWidth=2*S;ctx.strokeStyle=c;ctx.beginPath();
        ctx.arc(...p,R*1.12,-PI*.5,-PI*.5+TAU*g);ctx.stroke();
      }
      text(p[0],p[1]+.45,shorts[i],isolate?'#739ba5':'#f1fffd',clamp(R*.75,9,14));
    }
    if(chosen>=0){
      const p=sites[chosen];
      disc(p,max(5,S*7),ink,.85,3);disc(p,max(5,S*7),'#fffcef',.98,1.45);
    }
    const fs=small?9.5:11;
    const muted='#89a9b6';
    text(14,16,N+' SITES',muted,fs,'left');
    text(W*.573,16,'6 SOMAS',muted,fs);
    text(W-14,16,'3 AXONS',muted,fs,'right');
    if(chosen>=0){
      const val=strongest(v,lane,4*chosen);
      text(14,H-16,'#'+(chosen+1)+'   '+(val>=0?'+':'')+val.toFixed(3),'#e3fafb',fs+1,'left');
      text(plastic?W*.46:W*.55,H-16,ins+' in',mint,fs+1);
      text(plastic?W*.67:W-14,H-16,outs+' out',coral,fs+1,plastic?'center':'right');
      if(plastic)text(W-14,H-16,'+'+plastic+' aux',gold,fs+1,'right');
    } else {
      const span=min(415,W-8),start=W/2-span/2;
      for(let j=0;j<4;j++) {
        const at=start+span*(j+.5)/4;
        const tw=names[j].length*fs*.602;
        disc([at-tw/2-5,H-16],2.55,palette[j]);
        text(at+4,H-16,names[j],'#abc3ce',fs);
      }
    }
    ctx.restore();
    return sites;
  }
  return renderer;
})();
