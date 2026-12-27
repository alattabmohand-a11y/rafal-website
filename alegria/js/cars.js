// Six everyday car shapes, lofted from a few numbers each. No makes or models: only proportions differ. Front of the car is +z, metres.
import * as THREE from '../vendor/three.module.min.js';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
const KINDS={
  sedan:{L:4.72,W:1.84,sill:.26,nose:.74,cowl:.93,tail:.99,roof:1.45,zc:1.02,r0:.22,r1:-.98,zb:-1.78,R:.33,ax:[1.42,-1.40]},
  suv:{L:5.05,W:2.0,sill:.40,nose:1.04,cowl:1.17,tail:1.2,roof:1.87,zc:1.18,r0:.62,r1:-2.16,zb:-2.42,R:.41,ax:[1.55,-1.50],rails:1},
  crossover:{L:4.52,W:1.88,sill:.32,nose:.90,cowl:1.05,tail:1.1,roof:1.64,zc:1.12,r0:.38,r1:-1.30,zb:-2.04,R:.36,ax:[1.38,-1.34],rails:1},
  pickup:{L:5.42,W:1.94,sill:.42,nose:1.02,cowl:1.13,tail:1.13,roof:1.82,zc:1.28,r0:.72,r1:-.52,zb:-.80,R:.41,ax:[1.74,-1.68],bed:[-.98,-2.56]},
  coupe:{L:4.48,W:1.90,sill:.22,nose:.62,cowl:.83,tail:.92,roof:1.28,zc:.80,r0:-.05,r1:-.66,zb:-1.88,R:.35,ax:[1.36,-1.34]},
  van:{L:5.08,W:1.95,sill:.30,nose:.92,cowl:1.14,tail:1.16,roof:1.93,zc:1.86,r0:1.10,r1:-2.30,zb:-2.50,R:.35,ax:[1.62,-1.50]}};
const lerp=(a,b,t)=>a+(b-a)*t, cl=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)), seg=(z,a,b)=>cl((z-a)/(b-a));

function sheet(rows,flip){ // rows of points -> smooth surface
  const n=rows[0].length,p=rows.flat(2),ix=[];
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<n-1;j++){const a=i*n+j,b=a+n;flip?ix.push(a,a+1,b,a+1,b+1,b):ix.push(a,b,a+1,a+1,b,b+1)}
  const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(ix);g.computeVertexNormals();return g}
// c = colour, l = light it gives at night, r = roughness
const dress=(g,c,l=[0,0,0],r=.5)=>{g=g.index?g.toNonIndexed():g;for(const k of Object.keys(g.attributes))if(k!=='position'&&k!=='normal')g.deleteAttribute(k);const n=g.attributes.position.count,a=new Float32Array(n*3),x=new Float32Array(n*4);for(let i=0;i<n;i++){a.set(c,i*3);x.set([...l,r],i*4)}g.setAttribute('color',new THREE.BufferAttribute(a,3));g.setAttribute('aX',new THREE.BufferAttribute(x,4));return g};
const box=(w,h,d,x,y,z,rx=0)=>{const g=new THREE.BoxGeometry(w,h,d);if(rx)g.rotateX(rx);g.translate(x,y,z);return g};

function build(k){
  const h=k.L/2,hw=z=>{const s=Math.abs(z)/h;return k.W/2*(1-.03*s*s-.13*Math.pow(s,7))};
  const top=z=>{if(z>k.zc){const t=seg(z,k.zc,h-.28);return z>h-.28?k.nose-.26*Math.pow(seg(z,h-.28,h),2.2):lerp(k.cowl,k.nose,Math.pow(t,1.5))}
    if(z<k.zb){const e=seg(z,-h+.16,-h);return lerp(k.cowl,k.tail,seg(z,k.zc,k.zb))-.16*e*e}return lerp(k.cowl,k.tail,seg(z,k.zc,k.zb))};
  const low=z=>{let y=k.sill+.10*Math.pow(Math.abs(z)/h,8);for(const a of k.ax){const ra=k.R+.075,d=Math.abs(z-a);if(d<ra)y=Math.max(y,k.R+Math.sqrt(ra*ra-d*d))}return y};
  const zs=new Set([h,h-.05,h-.14,h-.28,-h,-h+.05,-h+.15,k.zc,k.zb,0]);for(const a of k.ax)for(let i=-4;i<=4;i++)zs.add(+(a+Math.sin(i/4*Math.PI/2)*(k.R+.076)).toFixed(4));for(let z=-h+.5;z<h-.4;z+=1.1)zs.add(z);
  const Z=[...zs].filter(z=>Math.abs(z)<=h+1e-6).sort((a,b)=>b-a), side=(z,s)=>{const w=hw(z),b=low(z),t=top(z),u=Math.max(b+.03,t-.13);return[[s*w*.94,b,z],[s*w*.995,Math.min(b+.07,u),z],[s*w,lerp(b,u,.6),z],[s*w*.985,u,z],[s*w*.93,t-.025,z],[s*w*.74,t+.003,z],[0,t+.03,z]]};
  const paint=[],det=[],fine=[];
  for(const s of[1,-1])paint.push(sheet(Z.map(z=>side(z,s)),s<0));
  for(const e of[h,-h]){const r=side(e,1),l=side(e,-1),pts=[...r,...l.slice(0,-1).reverse()],c=[0,(low(e)+top(e))/2,e+Math.sign(e)*.035],v=[];for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];e>0?v.push(...c,...a,...b):v.push(...c,...b,...a)}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();paint.push(g)}
  // cabin: glass all round, painted roof and pillars
  const gw=z=>hw(z)*.915, tw=k.W/2*(k.roof>1.7?.79:.72), Y=z=>z>k.r0?lerp(k.roof,top(k.zc),Math.pow(seg(z,k.r0,k.zc),1.12)):z<k.r1?lerp(k.roof,top(k.zb),Math.pow(seg(z,k.r1,k.zb),1.12)):k.roof+.025*Math.sin(Math.PI*seg(z,k.r0,k.r1));
  const wt=z=>lerp(tw,gw(z),cl((k.roof-Y(z))/(k.roof-top(z)+.001)));
  const cz=[];for(let i=0;i<=5;i++)cz.push(lerp(k.zc,k.r0,i/5));for(let i=1;i<=6;i++)cz.push(lerp(k.r0,k.r1,i/6));for(let i=1;i<=5;i++)cz.push(lerp(k.r1,k.zb,i/5));
  const glass=[.045,.055,.065];
  for(const s of[1,-1])det.push(dress(sheet(cz.map(z=>[[s*gw(z),top(z)-.05,z],[s*lerp(gw(z),wt(z),.5)*1.012,lerp(top(z)-.05,Y(z)-.05,.5),z],[s*wt(z),Y(z)-.045,z]]),s<0),glass,[0,0,0],.06));
  const over=(list)=>sheet(list.map(z=>[1,.86,.45,0,-.45,-.86,-1].map((f,i)=>[wt(z)*f,Y(z)-(Math.abs(f)===1?.045:0)+.02*(1-f*f),z])));
  det.push(dress(over(cz.slice(0,6)),glass,[0,0,0],.06),dress(over(cz.slice(11)),glass,[0,0,0],.06)); paint.push(over(cz.slice(5,12)));
  const strip=(a,b,w)=>{const v=[];for(const s of[1,-1]){const P=(p,o)=>[s*(p[0]+.013),p[1]+.01,p[2]+o];const q=[P(a,-w),P(a,w),P(b,w*.8),P(b,-w*.8)];const t=s>0?[0,2,1,0,3,2]:[0,1,2,0,2,3];for(const i of t)v.push(...q[i])}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();return g};
  const B=z=>[gw(z),top(z)-.05,z],U=z=>[wt(z),Y(z)-.03,z],mid=lerp(k.zc,k.zb,.47);
  paint.push(strip(B(k.zc-.02),U(k.r0),.045),strip(B(k.zb+.12),U(k.r1),k.roof>1.5?.09:.12)); det.push(dress(strip([gw(mid),top(mid)-.05,mid],[tw,k.roof-.04,mid+.04],.05),[.03,.03,.035],[0,0,0],.4));
  if(k.L>5&&!k.bed){const m2=lerp(k.zc,k.zb,.74);det.push(dress(strip([gw(m2),top(m2)-.05,m2],[tw,k.roof-.04,m2],.05),[.03,.03,.035],[0,0,0],.4))}
  // mirrors, handles, rails, bed cover
  for(const s of[1,-1]){paint.push(box(.20,.13,.11,s*(gw(k.zc-.32)+.13),top(k.zc)+.10,k.zc-.36));if(k.rails)det.push(dress(box(.045,.05,(k.r0-k.r1)*.86,s*tw*.90,k.roof+.045,(k.r0+k.r1)/2),[.11,.11,.12],[0,0,0],.35));
    for(const z of[mid+.18,mid-.78])if(z>k.zb-.1)fine.push(dress(box(.03,.03,.17,s*(hw(z)+.004),top(z)-.17,z),[.45,.45,.46],[0,0,0],.25))}
  if(k.bed)det.push(dress(box(k.W*.80,.05,k.bed[0]-k.bed[1],0,k.tail+.028,(k.bed[0]+k.bed[1])/2),[.035,.036,.04],[0,0,0],.75));
  // face and tail
  const n=k.nose, nx=k.W*.335, tall=k.roof>1.7;
  det.push(dress(box(k.W*.44,tall?.24:.13,.06,0,n-(tall?.36:.32),h+.012),[.03,.03,.034],[0,0,0],.3),dress(box(k.W*.72,.13,.07,0,k.sill+.12,h-.005),[.05,.05,.055],[0,0,0],.7),dress(box(k.W*.72,.13,.07,0,k.sill+.12,-h+.005),[.05,.05,.055],[0,0,0],.7),);fine.push(dress(box(.46,.12,.02,0,k.tail-.44,-h-.036),[.82,.82,.8]),dress(box(.46,.11,.02,0,k.sill+.13,h+.04),[.82,.82,.8]));
  for(const s of[1,-1]){det.push(dress(box(tall?.36:.40,tall?.15:.10,.20,s*nx,n-(tall?.24:.20),h-.085),[.86,.88,.9],[1.9,1.75,1.45],.1),dress(tall?box(.17,.34,.12,s*k.W*.385,k.tail-.26,-h+.045):box(.44,.12,.14,s*k.W*.31,k.tail-.24,-h+.045),[.42,.02,.025],[1.7,.06,.04],.18))}
  // wheels with five-spoke rims
  for(const z of k.ax)for(const s of[1,-1]){const x=s*(k.W/2-.105),t=new THREE.CylinderGeometry(k.R,k.R,.21,14);t.rotateZ(Math.PI/2);t.translate(x,k.R,z);det.push(dress(t,[.028,.028,.03],[0,0,0],.85));
    const d=(r0,r1,a0,a1,c,o)=>{const g=new THREE.RingGeometry(r0,r1,a1-a0>6?12:1,1,a0,a1-a0);g.rotateY(s*Math.PI/2);g.translate(x+s*(.106+o),k.R,z);fine.push(dress(g,c,[0,0,0],.3))};
    d(k.R*.01,k.R*.70,0,6.283,[.09,.09,.1],.002);d(k.R*.60,k.R*.70,0,6.283,[.62,.63,.65],.006);d(k.R*.01,k.R*.17,0,6.283,[.55,.56,.58],.008);for(let i=0;i<5;i++)d(k.R*.12,k.R*.62,i*1.2566,i*1.2566+.42,[.62,.63,.65],.005)}
  for(const s of[1,-1])for(const a of k.ax){const g=new THREE.CylinderGeometry(k.R+.07,k.R+.07,.5,8,1,true,0,Math.PI);g.rotateZ(Math.PI/2);g.translate(s*(k.W/2-.30),k.R,a);const f=g.toNonIndexed();fine.push(dress(f,[.02,.02,.022],[0,0,0],.9))}
  det.push(dress(box(k.W*.84,.06,k.L*.86,0,k.sill+.05,0),[.025,.025,.027],[0,0,0],.9));
  const pg=mergeGeometries(paint.map(g=>{g=g.index?g.toNonIndexed():g;for(const a of Object.keys(g.attributes))if(a!=='position'&&a!=='normal')g.deleteAttribute(a);return g}));
  const all=mergeGeometries([...det,...fine]);all.userData.far=det.reduce((n,g)=>n+g.attributes.position.count,0);return{paint:pg,detail:all}}
export const CARS=Object.entries(KINDS).map(([name,k])=>({name,...build(k)}));
// roughly what is on the road here: mostly white, silver and black, a few colours
export const PAINT=[0xf1f0ec,0x17191c,0xb4b8bc,0xf4f3f0,0x4a4e54,0xe3ddd0,0x1f3350,0xf1f0ec,0x6e1f26,0x8d9298,0x2b2d30,0x9c8a6b,0x25483f];
