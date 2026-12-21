/* ARBOR-2 live causeway. Draws public geometry, delivered events and past actions.
   No hidden target or environment ID is needed to render the two alternatives. */
function drawScene(ctx,w,h,state) {
  if(w<2||h<2) return;
  const {row,x,y,prevX=x,prevY=y,history=[],events=[],end=false}=state;
  const gates=row.gates||[], gusts=row.gusts||[];
  const mint='#64ebcb', coral='#ff916f', violet='#bbabff', gold='#f1ca79', sky='#6bc9ff';
  const hues=[mint,coral,violet], signs=['L','R'];
  const {sin,cos,min,max,abs,floor,PI}=Math;
  const bound=(t,a=0,b=1)=>max(a,min(t,b));
  const u=bound(state.phase??1), k=u*u*(3-2*u);
  const cam=prevY+(y-prevY)*k, lane=prevX+(x-prevX)*k;
  const mid=w/2, unit=min(w*.182,h*.224), focus=h*.696;
  const pan=lane*.16, f=5.55, range=12;
  const project=z=>f/max(.5,f+z-cam);
  const px=(a,z)=>mid+(a-pan)*unit*project(z);
  const py=z=>focus*project(z);
  const base=ctx.globalAlpha;
  const alpha=v=>{ctx.globalAlpha=base*bound(v);};
  const stroke=(x1,y1,x2,y2,c,l=1)=>{
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);
    ctx.lineWidth=l;ctx.strokeStyle=c;ctx.stroke();
  };
  function path(points,c,border,l=1) {
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
    ctx.closePath();
    if(c){ctx.fillStyle=c;ctx.fill();}
    if(border){ctx.strokeStyle=border;ctx.lineWidth=l;ctx.stroke();}
  }
  function ellipse(X,Y,rx,ry,c,border,l=1) {
    ctx.beginPath();ctx.ellipse(X,Y,max(0,rx),max(0,ry),0,0,2*PI);
    if(c){ctx.fillStyle=c;ctx.fill();}
    if(border){ctx.strokeStyle=border;ctx.lineWidth=l;ctx.stroke();}
  }
  function light(X,Y,r,c,a='5c'){
    const v=ctx.createRadialGradient(X,Y,0,X,Y,r);
    v.addColorStop(0,c+a);v.addColorStop(1,c+'00');ctx.fillStyle=v;
    ctx.fillRect(X-r,Y-r,2*r,2*r);
  }
  function caption(X,Y,text,col,size){
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+size+'px ui-monospace,Consolas,monospace';
    ctx.fillStyle=col;ctx.fillText(text,X,Y);
  }
  const slab=(a,z,dx,dz,H,fill,edge,bevel=.09)=>{
    const b=min(bevel,dx*.45,dz*.45);
    const pts=[[a-dx,z+dz-b],[a-dx+b,z+dz],[a+dx-b,z+dz],[a+dx,z+dz-b],
      [a+dx,z-dz+b],[a+dx-b,z-dz],[a-dx+b,z-dz],[a-dx,z-dz+b]].map(([m,n])=>[px(m,n),py(n)]);
    const low=pts.map(([x,y])=>[x,y+H]);
    path(low,'#050f19','#102837',.7);
    for(let i=3;i<7;i++)path([pts[i],pts[i+1],low[i+1],low[i]],['#193447','#18313a','#102734','#224556'][i-3]);
    path(pts,fill,edge,1);
  };
  const water=ctx.createLinearGradient(0,0,0,h);
  water.addColorStop(0,'#091621');water.addColorStop(.38,'#123346');
  water.addColorStop(.75,'#0b2432');water.addColorStop(1,'#071822');
  ctx.save();ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  ctx.lineCap='round';ctx.lineJoin='round';
  ctx.fillStyle=water;ctx.fillRect(0,0,w,h);
  // Distant reefs and water contours drift more slowly than the causeway.
  for(const side of [-1,1]){
    for(let d=0;d<13;d++){
      ctx.beginPath();
      for(let j=0;j<=50;j++) {
        const t=j/50, z=(t+cam*.023), curl=sin(12*z+d*.22+side*2)*.049+cos(23*z+d*.34)*.031;
        const X=(side<0?0:w)-side*w*(.016+d*.013+curl)-pan*8;
        if(!j)ctx.moveTo(X,0);else ctx.lineTo(X,t*h);
      }
      ctx.strokeStyle=d%4===0?'#4a9abd38':'#478baa22';ctx.lineWidth=d%4===0?1.2:.7;ctx.stroke();
    }
  }
  for(let i=0;i<160;i++){
    const X=((i*.618034)%1)*w;
    const v=(i*.32177+cam*.021)%1;
    const Y=v*h+cos(i*7.94+cam*.22)*3;
    stroke(X-pan*8,Y,X+(1+v*7)*(.66+.55*cos(i*2))-pan*8,Y, i%7?'#97d8ee2a':'#b1e4ec50',.6+v*.6);
  }
  // Repeating faceted outcrops, placed outside the playable five lanes.
  for(let j=floor(cam)+10;j>=floor(cam)-2;j--) for(const side of [-1,1]){
    if((j+(side<0?1:0))%3!==0)continue;
    const d=project(j),s=unit*d, X=px(side*(2.65+.54*cos(j*74.5)),j),Y=py(j);
    if(X<-s*1.1||X>w+s*1.1)continue;
    alpha(.7*bound(1-(j-cam)/11));
    ellipse(X,Y,s*.88,s*.22,null,'#39738c68');ellipse(X,Y,s*.65,s*.16,null,'#3464789c');
    for(let a=0;a<4;a++){
      const t=.21+.06*cos(j*.8+a*4.5),b=s*t,rx=X+(a-1.5)*s*.32,ry=Y+sin(a*4)*s*.06,z=ry-(1.18+.8*sin(a*15+j*8))*b;
      path([[rx-b,ry],[rx+b,ry],[rx+b*.48,z],[rx-b*.34,z-b*.15]],'#153646','#26576c');
      path([[rx-b,ry],[rx,ry+b*.36],[rx-b*.34,z-b*.15]],'#26566b');
      path([[rx,ry+b*.36],[rx+b,ry],[rx+b*.48,z],[rx-b*.34,z-b*.15]],'#0d2432');
      stroke(rx-b*.34,z-b*.15,rx+b*.48,z,'#49798b',.95);
    }
  }
  alpha(1);
  // Deck shadows and the branching undercarriage. The camera advances continuously.
  const start=max(0,floor(cam)-3),far=min(row.length,floor(cam)+range);
  const marker=z=>gates.find(g=>g.y===z);
  const gust=z=>gusts.find(g=>g.y===z);
  function branch(z,side,colour) {
    const a=px(0,z),b=px(side,z+1),c=px(0,z+2);
    const Y=py(z),J=py(z+1),K=py(z+2),S=project(z)*unit;
    for(const [width,tint,offset] of [[.67,'#071620',.12],[.66,'#203c4d',0],[.57,colour+'50',0],[.53,'#183544',0],[.044,colour,.002]]){
      const O=offset*S;
      ctx.beginPath();ctx.moveTo(a,Y+O);ctx.bezierCurveTo(a+(b-a)*.35,Y+O,b,J+(Y-J)*.54+O,b,J+O);
      ctx.bezierCurveTo(b,J+(K-J)*.53+O,c+(b-c)*.36,K+O,c,K+O);
      ctx.strokeStyle=tint;ctx.lineWidth=max(.7,width*S);ctx.stroke();
    }
  }
  for(let z=far;z>=start;z--) {
    const gate=marker(z), S=project(z)*unit;
    alpha(bound(1-(z-cam-4)*.12));
    if(gate) {
      const recent=history.find(g=>g.y===z);
      for(const side of [-1,1])branch(z,side,recent&&recent.side===side?(recent.ok?mint:coral):hues[gate.key]);
    } else if(!marker(z-1)&&z<row.length) {
      stroke(px(0,z),py(z)+S*.15,px(0,z+1),py(z+1)+S*.12,'#07141c',S*.76);
    }
  }
  function post(X,Y,s,col,lit) {
    const size=s*.46;
    ellipse(X,Y,.09*s,.035*s,'#051b24','#6a8c9a',.6);
    stroke(X,Y,X,Y-size,'#122533',s*.061);
    stroke(X-s*.018,Y-size*.14,X-s*.018,Y-size,'#80a0b2',s*.014);
    if(lit)light(X,Y-size,s*.26,col,'8f');
    stroke(X,Y-size*.83,X,Y-size,col,s*.051);
    ellipse(X,Y-size,s*.031,s*.023,'#e9ffff');
  }
  for(let z=far;z>=start;z--){
    const dist=z-cam, S=project(z)*unit, X=px(0,z),Y=py(z), gate=marker(z),fork=marker(z-1),wind=gust(z);
    if(Y-S*.9>h)continue;
    alpha(bound(1-(dist-4)*.12));
    if(fork) {
      const colour=hues[fork.key], past=history.find(e=>e.y===fork.y);
      for(const side of [-1,1]){
        const cx=px(side,z),taken=past&&past.side===side,blip=taken?(past.ok?mint:coral):colour;
        slab(side,z,.46,.39,S*.12,'#193945',blip);
        slab(side,z,.39,.31,S*.025,blip+(taken?'68':'27'),blip+'aa');
        if(dist<6.5){
          caption(cx,Y,signs[+(side>0)],'#eafaf8',bound(.22*S,10,18));
          post(px(side*1.47,z),Y,S*.83,blip,true);
        }
      }
    } else if(wind) {
      // The displaced vehicle remains supported all the way out to x = ±2.
      for(let lane=-2;lane<=2;lane++){
        slab(lane,z,.49,.457,S*.12,'#2e3e43','#746749');
        for(let a=-1;a<=1;a++){
          const cx=px(lane+a*.212,z), s=wind.side;
          stroke(cx-s*S*.05,Y-S*.08,cx+s*S*.028,Y,gold+'ce',S*.034);
          stroke(cx-s*S*.05,Y+S*.08,cx+s*S*.028,Y,gold+'ce',S*.034);
        }
      }
      if(abs(dist)<2.8){
        const q=(cam+k)*.3;
        for(let i=0;i<8;i++){
          const sx=X+wind.side*S*((i*.76+q)%3.7-1.85),sy=Y-S*(.26+sin(i*4)*.23);
          stroke(sx,sy,sx+wind.side*S*(.14+.25*abs(cos(i))),sy,gold+'b0',1.3);
        }
      }
    } else {
      const cap=z===row.length, launch=z===0, special=cap||!!gate||launch;
      const c=gate?hues[gate.key]:cap?gold:launch?mint:sky;
      if(launch) {
        ellipse(X,Y+S*.23,S*1.34,S*.57,null,'#61d6c95e');
        ellipse(X,Y+S*.23,S*1.58,S*.72,null,'#61d6c936');
        slab(0,z,1.14,.78,S*.15,'#15313d','#355d68',.2);
        for(const a of [-1,1]) {
          slab(a*.91,z,.171,.5,S*.065,'#123146','#376370');
          post(px(a*.91,z+.22),py(z+.22),S*1.14,mint,true);
          for(let i=0;i<3;i++){
            const t=z-.23-i*.1;
            stroke(px(a*.83,t),py(t),px(a*.98,t),py(t),mint+'ba',S*.023);
          }
          stroke(px(a*.13,z-.605),py(z-.605),px(a*.79,z-.605),py(z-.605),mint+'8f',S*.022);
        }
      }
      const shadow=ctx.createLinearGradient(0,Y-S*.4,0,Y+S*.4);
      shadow.addColorStop(0,special?'#355565':'#2a485c');shadow.addColorStop(1,'#102531');
      slab(0,z,special ? .65 : .54,special ? .414 : .452,S*.12,shadow,special?c:'#44667b');
      const right=special ? .55 : .46;
      slab(0,z,right,special ? .34 : .364,0,special?c+'28':'#193849',special?c+'8c':'#305260');
      for(const side of [-1,1]){
        const a=(right+.025)*side;
        stroke(px(a,z+.25),py(z+.25),px(a,z-.25),py(z-.25),c+(special?'fd':'b8'),max(.7,S*.024));
        stroke(px(side*.27,z-.46),py(z-.46)+S*.05,px(side*.4,z-.46),py(z-.46)+S*.05,c+'9f',S*.018);
        if(!special&&z%4===0&&!marker(z-2)&&dist<7)post(px(side*.53,z),Y,S*.47,sky,false);
      }
      if(cap) {
        for(const a of [-1,1])post(px(a*.6,z),Y,S*1.46,gold,true);
        stroke(px(-.6,z),Y-S*.665,px(.6,z),Y-S*.665,gold,S*.036);
        for(let i=0;i<10;i++)for(let j=0;j<2;j++){
          ctx.fillStyle=(i+j)%2?'#e8f8fa':'#18252e';
          ctx.fillRect(X+S*(i*.114-.57),Y+S*(-.65+j*.069),S*.116,S*.07);
        }
      } else if(gate) {
        ellipse(X,Y,S*.27,S*.124,'#102532',c,S*.022);
        ellipse(X,Y,S*.17,S*.077,c+'56',c+'cd');
      } else {
        const L=bound(S*.025,.7,2.4);
        for(const side of [-1,1])stroke(X+side*S*.1,Y+S*.035,X,Y-S*.033,'#90bfd49a',L);
      }
    }
  }
  alpha(1);
  // A single queried-channel badge sits over the median, never over one branch.
  for(const gate of gates) {
    const dist=gate.y-cam;
    if(dist<-.55||dist>7.7)continue;
    const X=px(0,gate.y+1.25),Y=py(gate.y+1.25)-unit*project(gate.y)*.22;
    const c=hues[gate.key],R=bound(unit*project(gate.y)*.19,9,16);
    alpha(bound((dist+.55)*2)*bound((7.7-dist)*.72));light(X,Y,R*2.45,c,'66');
    ellipse(X,Y,R,R,'#0b2029',c,1.6);caption(X,Y+.5,String(gate.key+1),c,max(11,R*1.12));
  }
  alpha(1);
  const haze=ctx.createLinearGradient(0,0,0,h*.36);
  haze.addColorStop(0,'#0a1720');haze.addColorStop(.38,'#0a1720ad');haze.addColorStop(1,'#0a172000');
  ctx.fillStyle=haze;ctx.fillRect(0,0,w,h*.36);
  // Rover in local deck coordinates. Motion only interpolates committed samples.
  const RX=px(lane,cam),RY=py(cam);
  if(events.length) {
    const primary=events[0], colour=primary.valid===false?'#9cabb4':hues[primary.key];
    if(colour) {
      const r=unit*(.62+k*.21);
      ellipse(RX,RY,r,r*.45,null,colour+'cf',1.6);
      ellipse(RX,RY,r*1.2,r*.54,null,colour+'66',1);
      light(RX,RY,r*1.3,colour,'50');
    }
  }
  if(end&&y>=row.length) {
    for(let i=0;i<14;i++){
      const a=i*PI/7,t=unit*(.83+.23*sin(i*4.3));
      const X=RX+cos(a)*t,Y=RY-.22*unit+sin(a)*t*.57;
      stroke(X,Y,X+cos(a)*7,Y+sin(a)*5,i%3?gold:mint,1.8);
    }
  }
  ctx.save();ctx.translate(RX,RY);ctx.scale(unit/100,unit/100);
  ctx.rotate(.11*bound(x-prevX,-1,1)*sin(PI*k));
  ellipse(0,6,45,21,'#020c16aa');light(0,1,55,mint,'3c');
  for(const dir of [-1,1]){
    for(let q=0;q<3;q++){
      const l=dir*33,Y=-18+q*13;
      ellipse(l,Y,7,9,'#07161e','#547486',1.3);
      stroke(l-4,Y+2,l+4,Y+2,'#223849',3);
    }
  }
  path([[-26,-33],[26,-33],[32,-13],[28,11],[15,17],[-15,17],[-28,11],[-32,-13]],'#122d3a','#07141b',2.5);
  path([[-23,-40],[23,-40],[31,-26],[30,1],[18,8],[-18,8],[-30,1],[-31,-26]],'#96b7c7','#061823',1.7);
  path([[-21,-42],[21,-42],[28,-29],[21,-1],[-21,-1],[-28,-29]],'#e0f1f1');
  for(const dir of [-1,1]){
    stroke(dir*25,-32,dir*23,-7,'#7897a4',2.8);
    stroke(dir*22,7,dir*14,9,mint,4);light(dir*18,8,14,mint,'9b');
    stroke(dir*21,-39,dir*15,-41,'#f4ffff',4);
  }
  path([[-15,-32],[-9,-37],[9,-37],[15,-32],[14,-13],[-14,-13]],'#102732','#557283',1.5);
  stroke(-8,-30,8,-30,'#5eb8c8',2.6);
  ellipse(0,-20,6.4,4.5,'#134e53',mint,1.4);ellipse(0,-20,2.6,2,mint);
  stroke(-8,6,8,6,'#0d2834',4);
  ctx.restore();
  // Only tokens actually supplied in state.events are shown. Hollow crossed marks mean invalid.
  const tokens=events.filter(e=>e&&hues[e.key]).slice(0,3);
  const width=bound(w*.115,35,49),gap=5;
  for(let j=0;j<tokens.length;j++){
    const e=tokens[j],X=bound(RX,mid*.45,mid*1.55)+(j-(tokens.length-1)/2)*(width+gap);
    const Y=RY+unit*.53+6,c=e.valid===false?'#9cabb4':hues[e.key],b=width/2;
    path([[X-b+4,Y-11],[X+b-4,Y-11],[X+b,Y-7],[X+b,Y+7],[X+b-4,Y+11],[X-b+4,Y+11],[X-b,Y+7],[X-b,Y-7]],'#0b1c28',c,1.2);
    caption(X,Y+.5,(e.key+1)+(e.sign<0?' L':' R'),c,12);
    if(e.valid===false)stroke(X-b+3,Y+9,X+b-3,Y-9,c,1.6);
  }
  ctx.restore();
}
