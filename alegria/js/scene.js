// The live 3D model: geometry from model.json (centimetres, four corners per face), positions from layout.json, day/night light from the baked maps in tex/
import * as THREE from '../vendor/three.module.min.js';
import {OrbitControls} from '../vendor/OrbitControls.js';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {CARS,PAINT} from './cars.js';
import {BLOCKS} from './status.js';

const V3=THREE.Vector3, lerp=(a,b,t)=>a+(b-a)*t, clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const SUN=new V3(-.30,.50,.81).normalize(), MOON=new V3(.45,.8,.25).normalize();
const DAY={hor:0xe4d2b6,sky:0x8fb9de,top:0x4a86c6,sun:0xffd9a4,hs:0xc9d8ea,hg:0xb79c78}, NIGHT={hor:0x141a2b,sky:0x0c1226,top:0x050814,sun:0x8ea6d8,hs:0x2c3450,hg:0x1c1610};
const shared={uMist:{value:0}, uMc:{value:new THREE.Color(0xf6ecdc)}, uN:{value:0}, uT:{value:0}, uSun:{value:SUN.clone()}};

// The world dissolves into the haze by distance from the centre of the site, not from the camera
THREE.ShaderChunk.fog_pars_vertex='#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif';
THREE.ShaderChunk.fog_vertex=`#ifdef USE_FOG
 vec4 fw=vec4(transformed,1.0);
 #ifdef USE_INSTANCING
 fw=instanceMatrix*fw;
 #endif
 vFogW=(modelMatrix*fw).xyz;
#endif`;
const MIST=`float mh(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float mn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mh(i),mh(i+vec2(1,0)),f.x),mix(mh(i+vec2(0,1)),mh(i+vec2(1,1)),f.x),f.y);}
float mistAt(vec2 p,float t){float d=length(max(abs(p)-vec2(159.,113.),0.));if(d<=0.)return 0.;vec2 q=p*.016+vec2(t*.018,t*.007);return smoothstep(2.,62.,d)*(.42+.58*smoothstep(.22,.78,mn(q)*.62+mn(q*2.7+7.)*.38));}`;
THREE.ShaderChunk.fog_pars_fragment='#ifdef USE_FOG\nuniform vec3 fogColor; varying vec3 vFogW; uniform float fogNear; uniform float fogFar; uniform float uMist; uniform float uT; uniform vec3 uMc;\n'+MIST+'\n#endif';
THREE.ShaderChunk.fog_fragment='';
THREE.ShaderChunk.opaque_fragment+='\n#ifdef USE_FOG\n vec3 fogLin=mix(pow((fogColor+.055)/1.055,vec3(2.4)),fogColor/12.92,step(fogColor,vec3(.04045))); if(uMist>.01)gl_FragColor.rgb=mix(gl_FragColor.rgb,uMc,uMist*mistAt(vFogW.xz,uT)*.74*exp(-max(vFogW.y,0.)/11.)); gl_FragColor.rgb=mix(gl_FragColor.rgb,fogLin,smoothstep(fogNear,fogFar,length(vFogW.xz*vec2(1.0,1.12))));\n#endif\n';

export async function createScene(canvas,{onProgress,onPick,onHover,onMove}){
  const mobile=matchMedia('(pointer:coarse)').matches||innerWidth<760, calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const R=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  let ratio=Math.min(devicePixelRatio||1,mobile?1.75:2); R.setPixelRatio(ratio);
  R.toneMapping=THREE.ACESFilmicToneMapping; R.toneMappingExposure=1; R.shadowMap.enabled=true; R.shadowMap.type=THREE.PCFSoftShadowMap; R.shadowMap.autoUpdate=false;
  const scene=new THREE.Scene(); scene.fog=new THREE.Fog(DAY.hor,205,318);
  const cam=new THREE.PerspectiveCamera(32,1,2,2200);
  const ctl=new OrbitControls(cam,canvas); Object.assign(ctl,{enableDamping:true,dampingFactor:.07,minDistance:34,maxDistance:mobile?600:470,minPolarAngle:.12,maxPolarAngle:1.44,zoomSpeed:.9,rotateSpeed:.55,panSpeed:.9,screenSpacePanning:false,zoomToCursor:!mobile});

  // ---------------------------------------------------------------- loading
  const files={}, sizes=[['model.json',1100],['layout.json',86]], texN=['plaster','plaster_n','stone','stone_n','gravel','gravel_n','deck','pave','walk','asphalt','grass','sand','yard','screen','screen_e','mscreen','mscreen_e','frond','leaf','ground_ao','ground_nt',...['villaA','villaB','residence','commercial','mosque'].flatMap(n=>[n+'_ao',n+'_nt'])];
  const total=sizes.reduce((a,b)=>a+b[1],0)+texN.length*42; let done=0; const tick=k=>{done+=k;onProgress(Math.min(1,done/total))};
  const get=async(u,k,kind)=>{const r=await fetch(u);if(!r.ok)throw Error(u+' '+r.status);
    if(!r.body){const x=await r[kind]();tick(k);return x}
    const rd=r.body.getReader(),parts=[];let n=0;for(;;){const{done:d,value}=await rd.read();if(d)break;parts.push(value);const s=value.length/1024;if(n+s<=k){tick(s);n+=s}}
    tick(Math.max(0,k-n));const b=new Blob(parts);return JSON.parse(await b.text())};
  const TL=new THREE.TextureLoader(), T={};
  const loadTex=n=>new Promise((ok,no)=>TL.load(`tex/${n}.webp`,t=>{t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=mobile?4:8;if(!/_n$|_ao$/.test(n))t.colorSpace=THREE.SRGBColorSpace;
    if(/_(ao|nt)$/.test(n)){t.channel=1;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.anisotropy=2}T[n]=t;tick(42);ok()},undefined,()=>no(Error(n))));
  const [model,L]=await Promise.all([get('model.json',1100,'json'),get('layout.json',86,'json'),...texN.map(loadTex)]);

  // ---------------------------------------------------------------- sky
  const skyU={uH:{value:new THREE.Color()},uS:{value:new THREE.Color()},uTp:{value:new THREE.Color()},uN:shared.uN,uSun:shared.uSun};
  const skyMat=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,fog:false,uniforms:skyU,vertexShader:'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 d;uniform vec3 uH,uS,uTp,uSun;uniform float uN;
    float h(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}
    void main(){vec3 n=normalize(d);float y=n.y;vec3 c=mix(uH,uS,smoothstep(0.02,.28,y));c=mix(c,uTp,smoothstep(.22,.9,y));
      float s=max(dot(n,uSun),0.);c+=(vec3(1.,.72,.42)*pow(s,7.)*.28*step(-.02,y)*smoothstep(-.02,.12,y)+vec3(1.,.9,.7)*pow(s,900.)*5.)*(1.-uN);
      vec3 q=floor(n*190.);float st=step(.9965,h(q))*smoothstep(.08,.4,y)*uN;c+=st*vec3(.8,.86,1.)*h(q+3.)*.8;
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`});
  const sky=new THREE.Mesh(new THREE.SphereGeometry(1500,32,24),skyMat); sky.frustumCulled=false; scene.add(sky);
  const setSky=t=>{const m=(k)=>new THREE.Color(DAY[k]).lerp(new THREE.Color(NIGHT[k]),t);skyU.uH.value=m('hor');skyU.uS.value=m('sky');skyU.uTp.value=m('top');const dusk=Math.sin(Math.PI*clamp(t,0,1));skyU.uH.value.lerp(new THREE.Color(0xe88a4e),dusk*.62);skyU.uS.value.lerp(new THREE.Color(0x7d6a93),dusk*.4);scene.fog.color.copy(skyU.uH.value)};
  const pm=new THREE.PMREMGenerator(R), env=[]; {const es=new THREE.Scene(),b=sky.clone();es.add(b);const g=new THREE.Mesh(new THREE.CircleGeometry(1400,24),new THREE.MeshBasicMaterial({side:2}));g.rotation.x=-Math.PI/2;g.position.y=-30;es.add(g);
    for(const t of[0,1]){shared.uN.value=t;setSky(t);g.material.color.set(t?0x0a0a10:0xa58c6a);env.push(pm.fromScene(es,.02,1,2000).texture)} shared.uN.value=0;setSky(0)}

  // ---------------------------------------------------------------- light
  const sun=new THREE.DirectionalLight(DAY.sun,3.6), hemi=new THREE.HemisphereLight(DAY.hs,DAY.hg,1.15); scene.add(sun,sun.target,hemi);
  const sm=mobile?2048:4096; sun.castShadow=true; sun.shadow.mapSize.set(sm,sm); Object.assign(sun.shadow.camera,{left:-215,right:215,top:165,bottom:-165,near:50,far:900}); sun.shadow.bias=-.0004; sun.shadow.normalBias=mobile?.45:.22; sun.shadow.radius=2.2;
  sun.target.position.set(5,0,2);

  // ---------------------------------------------------------------- materials
  const std=(o,patch)=>{const m=new THREE.MeshStandardMaterial({roughness:.92,metalness:0,envMapIntensity:.35,...o});m.onBeforeCompile=s=>{Object.assign(s.uniforms,shared);patch&&patch(s)};m.customProgramCacheKey=()=>patch?patch.key||patch.toString():'std';return m};
  const rep=(t,s)=>{const c=t.clone();c.repeat.set(1/s,1/s);c.needsUpdate=true;return c};
  const TX={plaster:rep(T.plaster,4),plaster_n:rep(T.plaster_n,4),stone:rep(T.stone,2.4),stone_n:rep(T.stone_n,2.4),gravel:rep(T.gravel,2),gravel_n:rep(T.gravel_n,2),deck:rep(T.deck,2),pave:rep(T.pave,2.4),walk:rep(T.walk,2),asphalt:rep(T.asphalt,6),grass:rep(T.grass,4),sand:rep(T.sand,16),yard:rep(T.yard,4.8)};
  for(const n of['screen','screen_e']){TX[n]=T[n].clone();TX[n].repeat.set(1/5,1/2.5);TX[n].needsUpdate=true}
  for(const n of['mscreen','mscreen_e'])TX[n]=rep(T[n],2);
  // lit windows: every pane has its own number in uv.x, every building its own seed
  const glassPatch=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 vW;flat varying float vS;').replace('#include <begin_vertex>',`#include <begin_vertex>
      vW=uv;
      #ifdef USE_INSTANCING
      vS=fract(sin(dot(instanceMatrix[3].xz,vec2(12.99,78.23)))*4375.5);
      #else
      vS=.37;
      #endif`);
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 vW;flat varying float vS;uniform float uN;').replace('#include <emissivemap_fragment>',`
      float id=floor(vW.x),fx=fract(vW.x);float r=fract(sin(id*91.7+vS*413.1)*9341.3),r2=fract(r*57.31);
      float cur=smoothstep(.30,.24,abs(fx-.5)*-1.+.5)*.55;
      vec3 room=mix(vec3(1.,.50,.17),vec3(1.,.68,.36),r2)*(.30+.75*pow(clamp(vW.y,0.,1.),1.5));
      totalEmissiveRadiance+=room*(1.-cur*.45)*step(.46,r)*smoothstep(.25+.5*r2,.35+.5*r2,uN)*1.15;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.42,.38,.33),cur*.5);`)}; glassPatch.key='glass';
  const emi=k=>{const f=s=>{s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float uN;').replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>\n totalEmissiveRadiance*=uN*${k};`)};f.key='emi'+k;return f};
  const defs={
    plaster:()=>std({color:0xf1e5da,map:TX.plaster,normalMap:TX.plaster_n,normalScale:new THREE.Vector2(.55,.55)}),
    stone:()=>std({map:TX.stone,normalMap:TX.stone_n,normalScale:new THREE.Vector2(.7,.7)}),
    gold:()=>std({color:0xb08d52,roughness:.45,metalness:.55,envMapIntensity:.9}), garage:()=>std({color:0x9c7d42,roughness:.55,metalness:.45,envMapIntensity:.8}),
    screen:()=>std({map:TX.screen,roughness:.42,metalness:.55,envMapIntensity:.95,emissive:0xffffff,emissiveMap:TX.screen_e},emi('1.1')),
    mscreen:()=>std({map:TX.mscreen,roughness:.8,emissive:0xffffff,emissiveMap:TX.mscreen_e},emi('1.7')),
    gravel:()=>std({map:TX.gravel,normalMap:TX.gravel_n,color:0xd9dcdf}), deck:()=>std({map:TX.deck,roughness:.7}), pave:()=>std({map:TX.pave}), yard:()=>std({map:TX.yard}),
    terr:()=>std({map:TX.pave,color:0xd6dae2}), roofw:()=>std({map:TX.pave,color:0xf2efe8}), roofl:()=>std({color:0xe9e2d5}), roofd:()=>std({color:0x34363a,roughness:.7}),
    glass:()=>std({color:0x1c2630,roughness:.08,metalness:.25,envMapIntensity:1.5},glassPatch), green:()=>std({map:TX.grass,color:0xb9c78a}), dark:()=>std({color:0x26231f,roughness:.6}), cloth:()=>std({color:0xd8cdbd}), water:()=>std({color:0x2f8fa3,roughness:.05,envMapIntensity:1.6}), rail:()=>std({color:0xbfd0d2,roughness:.1,metalness:.1,transparent:true,opacity:.4,envMapIntensity:1.4})};
  const nightMats=[];

  // ---------------------------------------------------------------- buildings
  const q=new THREE.Quaternion(), up=new V3(0,1,0), M=(x,z,r,y=.15,s=1)=>new THREE.Matrix4().compose(new V3(x,y,z),q.setFromAxisAngle(up,r).clone(),new V3(s,s,s));
  const groups={}; const parts=n=>Object.entries(model[n]).map(([key,m])=>{const c=m.p.length/3,p=new Float32Array(m.p.length),u=new Float32Array(c*2),l=new Float32Array(c*2),nr=new Float32Array(m.p.length),ix=new Uint32Array(c/4*6),a=new V3(),b=new V3(),o=new V3();
    for(let i=0;i<m.p.length;i++)p[i]=m.p[i]/100;for(let i=0;i<c*2;i++){u[i]=m.u[i]/100;l[i]=m.l[i]/8192}
    for(let q=0;q<c/4;q++){const k=q*4;o.fromArray(p,k*3);a.fromArray(p,k*3+3).sub(o);b.fromArray(p,k*3+6).sub(o);a.cross(b).normalize();for(let j=0;j<4;j++)a.toArray(nr,(k+j)*3);ix.set([k,k+1,k+2,k,k+2,k+3],q*6)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(p,3));g.setAttribute('normal',new THREE.BufferAttribute(nr,3));g.setAttribute('uv',new THREE.BufferAttribute(u,2));g.setAttribute('uv1',new THREE.BufferAttribute(l,2));g.setIndex(new THREE.BufferAttribute(ix,1));return{key,geometry:g}});
  function place(name,list,k){const n=list.length, tint=new THREE.InstancedBufferAttribute(new Float32Array(n*3).fill(1),3), g=groups[name]={tint,list,k:list.map(()=>1),to:list.map(()=>1)};
    for(const p of parts(name)){const key=p.key,m=defs[key](); m.aoMap=T[name+'_ao'];m.aoMapIntensity=1; m.lightMap=T[name+'_nt'];m.lightMapIntensity=0; m.userData.k=k*(key==='gold'||key==='garage'||key==='screen'?1.7:1); nightMats.push(m);
      const im=new THREE.InstancedMesh(p.geometry,m,n); list.forEach((v,i)=>im.setMatrixAt(i,M(...v.t))); im.instanceColor=tint; im.castShadow=!['pave','water','rail','yard','roofl','deck','terr'].includes(key); im.receiveShadow=true; im.computeBoundingSphere(); scene.add(im)}}
  const vA=L.villas.filter(v=>!v.b), vB=L.villas.filter(v=>v.b), res=L.res;
  place('villaA',vA,3.4); place('villaB',vB,3.4); place('residence',res,3.6); place('commercial',[L.com],3.8); place('mosque',[{t:L.mosque.t}],4);

  // ---------------------------------------------------------------- ground
  const EX=[-330,-270,660,540], uv1=(g)=>{const p=g.attributes.position,a=new Float32Array(p.count*2),b=new Float32Array(p.count*2);for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);a[2*i]=x;a[2*i+1]=z;b[2*i]=(x-EX[0])/EX[2];b[2*i+1]=(z-EX[1])/EX[3]}g.setAttribute('uv',new THREE.BufferAttribute(a,2));g.setAttribute('uv1',new THREE.BufferAttribute(b,2));return g};
  const flat=(pts,y)=>{const s=new THREE.Shape(pts.map(p=>new THREE.Vector2(p[0],-p[1]))),g=new THREE.ShapeGeometry(s);g.rotateX(-Math.PI/2);g.translate(0,y,0);return uv1(g)};
  const curb=(pts,y0,y1)=>{const v=[],n=[],ix=[];let A=0;pts.forEach((p,i)=>{const r=pts[(i+1)%pts.length];A+=p[0]*r[1]-r[0]*p[1]});const s=A>0?1:-1;
    pts.forEach((p,i)=>{const r=pts[(i+1)%pts.length],dx=r[0]-p[0],dz=r[1]-p[1],l=Math.hypot(dx,dz)||1,nx=s*dz/l,nz=-s*dx/l,k=v.length/3;v.push(p[0],y0,p[1],r[0],y0,r[1],r[0],y1,r[1],p[0],y1,p[1]);for(let j=0;j<4;j++)n.push(nx,0,nz);ix.push(...(s>0?[k,k+1,k+2,k,k+2,k+3].reverse():[k,k+1,k+2,k,k+2,k+3]))});
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setIndex(ix);return uv1(g)};
  const gm=(o)=>{const m=std({aoMap:T.ground_ao,lightMap:T.ground_nt,lightMapIntensity:0,...o});m.userData.k=8;nightMats.push(m);return m};
  const addG=(gs,m,cast)=>{const x=new THREE.Mesh(gs.length>1?mergeGeometries(gs):gs[0],m);x.receiveShadow=true;x.castShadow=!!cast;scene.add(x);return x};
  const ring=(g)=>g; const plane=(x,z,w,d,y,r=0)=>{const g=new THREE.PlaneGeometry(w,d);g.rotateX(-Math.PI/2);if(r)g.rotateY(r);g.translate(x,y,z);return uv1(g)};
  addG([plane(0,0,660,660,0)],gm({map:TX.asphalt,color:0xf2e6d6,roughness:.86,envMapIntensity:.25}));
  const outWalk=L.outer.filter((_,i)=>!L.sandb.includes(i)), outSand=L.outer.filter((_,i)=>L.sandb.includes(i));
  addG(L.islands.map(p=>flat(p,.15)),gm({map:TX.walk,color:0xd8cfc2})); addG(outWalk.map(p=>flat(p,.15)),gm({map:TX.walk,color:0xb5a692})); addG(outSand.map(p=>flat(p,.15)),gm({map:TX.sand}));
  addG([...L.islands,...L.outer,L.median,L.park].map(p=>curb(p,0,.16)),gm({color:0xd9d3c7}));
  addG([L.median,L.garden,...L.beds].map((p,i)=>flat(p,i?.19:.17)).concat([flat(L.park3,.19)]),gm({map:TX.grass}));
  addG([flat(L.plaza,.175)],gm({map:TX.pave,color:0xe6ded0})); addG([flat(L.park,.15)],gm({map:TX.grass,color:0xd8d2a8}));
  { // paths: garden walk, park walks, playground, pool, pavilion
    const rib=(f,n,w,y)=>{const v=[],ix=[];for(let i=0;i<=n;i++){const a=f(i/n),b=f(i/n+.001),dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);v.push(a[0]-dz/l*w,y,a[1]+dx/l*w,a[0]+dz/l*w,y,a[1]-dx/l*w);if(i<n){const k=i*2;ix.push(k,k+2,k+1,k+1,k+2,k+3)}}const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(v.map((_,i)=>i%3===1?1:0),3));g.setIndex(ix);return uv1(g)};
    const cir=(x,z,r,y)=>{const g=new THREE.CircleGeometry(r,40);g.rotateX(-Math.PI/2);g.translate(x,y,z);return uv1(g)};
    addG([rib(t=>[-85.4+t*49,Math.sin(t*9.4)*1.9],60,1.15,.215),rib(t=>[53+t*17,41-Math.sin(t*2.4)*13],30,.9,.215),rib(t=>[120+t*60,140-Math.sin(t*3.1)*46],50,2,.2),rib(t=>[88+t*130,176-t*96+Math.sin(t*7)*10],60,1.8,.2),cir(148,118,13,.205),cir(72,24.5,3.9,.21)],gm({map:TX.pave,color:0xf3ede0}));
    addG([cir(148,118,8,.24)],gm({map:TX.grass})); addG([cir(80.6,15.2,5.5,.22)],gm({map:TX.pave,color:0xf6f0e4}));
    const pool=new THREE.Mesh(cir(80.6,15.2,4.7,.25),std({color:0x3aa0b4,roughness:.05,envMapIntensity:1.6,emissive:0x59cfe0},emi('.55')));scene.add(pool);
    const gz=[];for(let i=0;i<8;i++){const a=i*Math.PI/4,g=new THREE.BoxGeometry(.16,2.8,.16);g.translate(72+Math.cos(a)*2.7,1.6,24.5+Math.sin(a)*2.7);gz.push(g)}const rf=new THREE.ConeGeometry(3.6,1.3,8);rf.translate(72,3.6,24.5);gz.push(rf);
    const gz2=new THREE.Mesh(mergeGeometries(gz.map(g=>g.toNonIndexed())),std({color:0x8b8a86}));gz2.castShadow=gz2.receiveShadow=true;scene.add(gz2);
    const pl=[[58.2,29,2.2,2.2,2.2,0xc9923e],[60.6,29.4,1.6,1.4,.5,0x3f7f9b],[61.8,33,.5,1.8,3.4,0xb75a3a],[57.4,34.4,2.6,.5,.5,0x5d8a4a]];
    for(const [x,z,w,h,d,c]of pl){const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),std({color:c,roughness:.6}));m.position.set(x,h/2+.2,z);m.castShadow=true;scene.add(m)}
  }
  // road paint
  { const g=[], bar=(x,z,w,d,r)=>g.push(plane(x,z,w,d,.02,r));
    for(const [x,z,h,len]of L.cw){const n=Math.floor(len/1.15);for(let i=0;i<n;i++){const o=(i-(n-1)/2)*1.15;h?bar(x,z+o,5.4,.55):bar(x+o,z,.55,5.4)}}
    for(const [[x0,z0],[x1,z1]]of L.dash){const l=Math.hypot(x1-x0,z1-z0),v=Math.abs(x1-x0)<.1;for(let s=3;s<l-3;s+=7.5){const x=x0+(x1-x0)*s/l,z=z0+(z1-z0)*s/l;if(L.cw.some(c=>Math.abs(c[0]-x)<7&&Math.abs(c[1]-z)<6))continue;v?bar(x,z,.16,2.8):bar(x,z,2.8,.16)}}
    for(let z=-105;z<106;z+=6.4)bar(-159.4,z,2.4,.13); bar(-160.7,0,.13,212);
    const a=[144.6,53.6],b=[98.6,99.9],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz),ux=dx/l,uz=dz/l,nx=-uz,nz=ux,ang=Math.atan2(nx,nz);
    for(let i=0;i<=24;i++){const s=1+i*(l-2)/24;bar(a[0]+ux*s-nx*2.6,a[1]+uz*s-nz*2.6,.13,5.2,ang)}
    L.bays=[...Array(24)].map((_,i)=>{const s=1+(i+.5)*(l-2)/24;return[a[0]+ux*s-nx*2.7,a[1]+uz*s-nz*2.7,ang]});
    const pm_=gm({color:0xece6d8,roughness:.8,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});addG(g,pm_)}
  // street names painted on the road
  const roadText=(txt,x,z,w,r)=>{const c=document.createElement('canvas');c.width=1024;c.height=128;const k=c.getContext('2d');k.font='600 84px Plex,"IBM Plex Sans Arabic",sans-serif';k.textAlign='center';k.textBaseline='middle';k.fillStyle='#fff';k.direction='rtl';k.fillText(txt,512,64);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;
    const m=new THREE.Mesh(new THREE.PlaneGeometry(w,w/8),new THREE.MeshBasicMaterial({map:t,transparent:true,opacity:.8,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4}));m.rotation.set(-Math.PI/2,0,r);m.position.set(x,.05,z);scene.add(m)};
  for(const z of[-62,58])roadText('شارع الفضائل',-164,z,44,-Math.PI/2);

  // ---------------------------------------------------------------- neighbours (indicative blocks)
  { const mk=(boxes)=>{const w=[],gl=[];let id=0;for(const [x0,x1,z0,z1,y0,y1,c]of boxes){const g=new THREE.BoxGeometry(x1-x0,y1-y0,z1-z0);g.translate((x0+x1)/2,(y0+y1)/2,(z0+z1)/2);const p=g.attributes.position,n=g.attributes.normal,a=new Float32Array(p.count*3);for(let i=0;i<p.count;i++){const s=n.getY(i)>.5?c*.93:c*lerp(.62,1,clamp(p.getY(i)/5,0,1));a.set([s,s*.965,s*.905],i*3)}g.setAttribute('color',new THREE.BufferAttribute(a,3));w.push(g);
        if(y1-y0>2.6)for(const [nx,nz]of[[0,1],[0,-1],[1,0],[-1,0]]){const len=nx?z1-z0:x1-x0,k=Math.floor(len/3.4);for(let i=0;i<k;i++)for(let y=y0+1;y<y1-1.6;y+=3.3){const o=(i-(k-1)/2)*3.4,pg=new THREE.PlaneGeometry(1.25,1.7),uv=pg.attributes.uv;for(let j=0;j<4;j++)uv.setX(j,id+.02+uv.getX(j)*.96);id++;pg.rotateY(Math.atan2(nx,nz));pg.translate(nx?(nx>0?x1+.04:x0-.04):(x0+x1)/2+o,y+.9,nz?(nz>0?z1+.04:z0-.04):(z0+z1)/2+o);gl.push(pg)}}}
      return[mergeGeometries(w),mergeGeometries(gl)]};
    const kinds=[[[-5.2,5.2,-8,6,0,7,.95],[-5.2,2,-8,1,7,10.2,.98],[-6.2,6.2,9.6,9.9,0,2.6,.85],[-6.2,-5.9,-10,9.6,0,2.6,.85]],[[-5.6,5.6,-7,8,0,3.6,.86],[-5.6,3,-7,7,3.6,7.2,.97],[-1,5.6,-7,1,7.2,10.4,.93],[-6.2,6.2,-10.2,-9.9,0,2.6,.85]],[[-5.8,5.8,-8.5,8,0,10.6,.9],[-3,3,-6,0,10.6,13,.88]]];
    kinds.forEach((b,k)=>{const li=L.ctx.filter(c=>c[3]===k),[w,g]=mk(b),m1=std({vertexColors:true,color:0xb9a98f}),m2=std({color:0x222a33,roughness:.15,metalness:.2,envMapIntensity:1.2},glassPatch);m1.userData.k=0;
      for(const [geo,mat]of[[w,m1],[g,m2]]){const im=new THREE.InstancedMesh(geo,mat,li.length);li.forEach((c,i)=>{im.setMatrixAt(i,M(c[0],c[1],c[2]?Math.PI:0));im.setColorAt(i,new THREE.Color(c[4],c[4],c[4]*.985))});im.castShadow=geo===w;im.receiveShadow=true;im.frustumCulled=false;scene.add(im)}})}

  // ---------------------------------------------------------------- planting
  const leafMat=(map,c)=>{const p=s=>{s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>','vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;').replace('#include <common>','#include <common>\nuniform float uN;').replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=diffuseColor.rgb*uN*vec3(.15,.11,.055);')};p.key='leaf';return std({map,color:c,alphaTest:.42,side:THREE.DoubleSide,envMapIntensity:.25},p)};
  const inst=(geo,mat,list,f,cast=true)=>{const m=new THREE.InstancedMesh(geo,mat,list.length);list.forEach((a,i)=>f(m,i,a));m.castShadow=cast;m.receiveShadow=true;m.frustumCulled=false;scene.add(m);return m};
  { let sd=5;const rnd=()=>(sd=(sd*16807)%2147483647)/2147483647;
    const cards=[];for(let i=0;i<(mobile?20:30);i++){const y=rnd()*1.7-.7,a=rnd()*6.283,r=Math.sqrt(Math.max(0,1-Math.min(1,y*y*.9)))*(1.25+rnd()*.55),s=1.7+rnd()*.7,g=new THREE.PlaneGeometry(s,s);g.rotateX((rnd()-.5)*1.7);g.rotateY(rnd()*6.283);const c=new V3(Math.cos(a)*r*.86,4+y*1.45,Math.sin(a)*r*.86);g.translate(c.x,c.y,c.z);const n=g.attributes.normal,p=g.attributes.position;for(let j=0;j<n.count;j++){const v=new V3(p.getX(j),(p.getY(j)-3.4)*1.15,p.getZ(j)).normalize();n.setXYZ(j,v.x,v.y*.8+.35,v.z)}cards.push(g)}
    const crown=mergeGeometries(cards), trunk=new THREE.CylinderGeometry(.09,.17,3.6,6);trunk.translate(0,1.8,0);
    const put=(m,i,a)=>{const s=a[2]*1.25,r=(i*2.399)%6.283;m.setMatrixAt(i,new THREE.Matrix4().compose(new V3(a[0],.12,a[1]),new THREE.Quaternion().setFromAxisAngle(up,r),new V3(s,s*(.9+(i%5)*.05),s)));m.setColorAt(i,new THREE.Color().setHSL(.21+(i%7)*.008,.32,.78+(i%5)*.045))};
    inst(crown,leafMat(T.leaf,0xffffff),L.trees,put); inst(trunk,std({color:0x6b5540}),L.trees,(m,i,a)=>{put(m,i,a);m.setColorAt(i,new THREE.Color(1,1,1))});
    const fr=[];for(let i=0;i<24;i++){const a=i*2.399,el=1.15-i*.068,len=3.3+rnd()*.5,seg=5,v=[],uv=[],n=[],ix=[];let x=0,y=0,e=el;for(let k=0;k<=seg;k++){const t=k/seg,w=.62*Math.sin(Math.PI*Math.min(1,.2+t*.8))+.06;v.push(x,y-.12,-w,x,y+.05,0,x,y-.12,w);uv.push(t,0,t,.5,t,1);for(let j=0;j<3;j++)n.push(.35*Math.cos(e),.9,(j-1)*.3);x+=Math.cos(e)*len/seg;y+=Math.sin(e)*len/seg;e-=.40;if(k<seg){const b=k*3;ix.push(b,b+1,b+3,b+1,b+4,b+3,b+1,b+2,b+4,b+2,b+5,b+4)}}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(v,3));g.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex(ix);g.rotateY(a);g.translate(0,6.7,0);fr.push(g)}
    const pt=new THREE.CylinderGeometry(.2,.3,6.8,7,6);pt.translate(0,3.4,0);{const p=pt.attributes.position;for(let i=0;i<p.count;i++){const k=1+.16*((Math.round(p.getY(i)/1.13))%2);p.setX(i,p.getX(i)*k);p.setZ(i,p.getZ(i)*k)}pt.computeVertexNormals()}
    const pp=(m,i,a)=>{const s=a[2]*1.12;m.setMatrixAt(i,new THREE.Matrix4().compose(new V3(a[0],.1,a[1]),new THREE.Quaternion().setFromAxisAngle(up,i*1.7),new V3(s,s*(.88+(i%6)*.05),s)))};
    inst(mergeGeometries(fr),leafMat(T.frond,0xf4ffd8),L.palms,pp); inst(pt,std({color:0x6a5238}),L.palms,pp);
    // roof garden trees on the apartment buildings
    const rt=[];for(const r of L.res)for(const [w,d]of[[10.3,9.8],[16.8,9.8],[12.8,13.8],[9.8,43.8],[17.3,43.8]])rt.push([r.t[0]+d,r.t[1]+w,.42]);
    inst(crown,leafMat(T.leaf,0xffffff),rt,(m,i,a)=>{m.setMatrixAt(i,new THREE.Matrix4().compose(new V3(a[0],10.9,a[1]),new THREE.Quaternion().setFromAxisAngle(up,i),new V3(.62,.55,.62)));m.setColorAt(i,new THREE.Color(1,1,1))});
  }

  // ---------------------------------------------------------------- lamps, glows
  const dot=(()=>{const c=document.createElement('canvas');c.width=c.height=64;const k=c.getContext('2d'),g=k.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.18,'rgba(255,255,255,.55)');g.addColorStop(.5,'rgba(255,255,255,.12)');g.addColorStop(1,'rgba(255,255,255,0)');k.fillStyle=g;k.fillRect(0,0,64,64);return new THREE.CanvasTexture(c)})();
  { const a=new THREE.CylinderGeometry(.06,.1,7,6);a.translate(0,3.5,0);const b=new THREE.BoxGeometry(.09,.09,1.9);b.translate(0,6.95,.85);const c=new THREE.BoxGeometry(.32,.08,.75);c.translate(0,6.92,1.9);
    inst(mergeGeometries([a,b,c]),std({color:0x3a3733,roughness:.5,metalness:.4}),L.lamps,(m,i,l)=>m.setMatrixAt(i,M(l[0],l[1],l[2],.1)));}
  const glowPts=(pos,size,col,op)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos.flat(),3));const m=new THREE.PointsMaterial({size,map:dot,color:col,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false});m.userData.o=op;const p=new THREE.Points(g,m);p.frustumCulled=false;p.visible=false;scene.add(p);glows.push(p);return p};
  const glows=[]; glowPts(L.lamps.map(l=>[l[0]+Math.sin(l[2])*1.9,6.95,l[1]+Math.cos(l[2])*1.9]),11,0xffb060,.95);
  { const wl=(v,x,z,y)=>{const c=Math.cos(v.t[2]),s=Math.sin(v.t[2]);return[v.t[0]+x*c+z*s,y,v.t[1]-x*s+z*c]};glowPts([...vA.flatMap(v=>[wl(v,1,.25,2.1),wl(v,5.8,.25,2.1)]),...vB.flatMap(v=>[wl(v,.9,.25,2.1),wl(v,5.6,.25,2.1)])],2.6,0xffa650,.7)}

  // ---------------------------------------------------------------- cars
  const carPaint=s=>{s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nuniform float uN;').replace('#include <emissivemap_fragment>','totalEmissiveRadiance+=diffuseColor.rgb*vec3(.20,.145,.085)*uN;')};carPaint.key='paint';
  const paintM=std({roughness:.24,metalness:.25,envMapIntensity:1.6},carPaint), detP=k=>{const f=s=>{s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nattribute vec4 aX;varying vec4 vX;').replace('#include <begin_vertex>','#include <begin_vertex>\nvX=aX;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec4 vX;uniform float uN;').replace('#include <roughnessmap_fragment>','float roughnessFactor=vX.a;').replace('#include <emissivemap_fragment>',`totalEmissiveRadiance+=vX.rgb*(uN*${k});`)};f.key='car'+k;return f};
  const detStill=std({vertexColors:true,metalness:.1,envMapIntensity:1.4},detP('.05')), detMove=std({vertexColors:true,metalness:.1,envMapIntensity:1.4},detP('1.5'));
  // which shape and colour each car gets: a fixed shuffle, so neighbours differ
  const KIND=[0,1,2,0,3,2,1,5,0,2,4,1,0,3,2,1,0,5,2,1], kindOf=i=>KIND[(i*7+3)%KIND.length], paintOf=i=>PAINT[(i*5+Math.floor(i/3))%PAINT.length];
  const fleet=(list,off,mat,cast,place)=>CARS.map((c,k)=>{const l=list.map((a,i)=>({a,i})).filter(o=>kindOf(o.i+off)===k);if(!l.length)return null;const p=inst(c.paint,paintM,l,(m,j,o)=>{place(m,j,o.a);m.setColorAt(j,new THREE.Color(paintOf(o.i+off)))},cast),d=inst(c.detail,mat,l,(m,j,o)=>place(m,j,o.a),false);return{l,p,d}}).filter(Boolean);
  { const pk=[];L.bays.forEach((b,i)=>{if(![2,3,7,12,13,18,21].includes(i))pk.push([b[0],b[1],b[2]+(i%3?0:Math.PI)])});for(let z=-101.6;z<104;z+=6.4)if(((z*7)|0)%5)pk.push([-159.4,z,((z|0)%3)?0:Math.PI]);
    pk.push([-90.8,-30,Math.PI],[-90.8,14,Math.PI],[-27,24,0],[36,-20,0],[-40,-53.4,Math.PI/2],[20,-53.4,Math.PI/2],[99.2,-70,0],[-20,47,Math.PI/2]);
    fleet(pk,0,detStill,true,(m,j,a)=>m.setMatrixAt(j,M(a[0],a[1],a[2],0)));L.parked=pk}
  const lanes=[[-165.2,-300,-165.2,300],[-162.4,-300,-162.4,300],[-174.6,300,-174.6,-300],[-178.2,300,-178.2,-300],[-290,-115.6,290,-115.6],[290,-120.2,-290,-120.2],[-290,120.6,90,120.6],[90,115.9,-290,115.9],[161.2,-290,161.2,50],[166,50,166,-290],[-91.8,-104,-91.8,40],[92,-48.4,-90,-48.4]];
  const mov=[];lanes.forEach((l,i)=>{const n=i<8?2:1;for(let k=0;k<n;k++)mov.push({l,p:(k/n+i*.137)%1,v:(i<10?9:4.5)+(i%3)})});
  const movers=fleet(mov,5,detMove,false,()=>{}), slot=[];movers.forEach(f=>f.l.forEach((o,j)=>slot[o.i]=[f,j]));
  const beam=(()=>{const c=document.createElement('canvas');c.width=64;c.height=128;const k=c.getContext('2d'),im=k.createImageData(64,128);for(let y=0;y<128;y++)for(let x=0;x<64;x++){const t=y/127,u=(x-31.5)/32,w=.35+.6*t,a=Math.max(0,1-(u/w)**2)*Math.pow(1-t,1.6)*Math.min(1,t*9);im.data.set([255,255,255,a*255],(y*64+x)*4)}k.putImageData(im,0,0);const t=new THREE.CanvasTexture(c);t.flipY=false;return t})();
  const bg=new THREE.PlaneGeometry(4.6,13);bg.rotateX(-Math.PI/2);bg.rotateY(Math.PI);bg.translate(0,.07,8.6); const bm=new THREE.MeshBasicMaterial({map:beam,color:0xffd9a0,transparent:true,opacity:0,blending:THREE.AdditiveBlending,depthWrite:false,fog:false}); const beams=inst(bg,bm,mov,()=>{},false); beams.receiveShadow=false;
  const blob=new THREE.PlaneGeometry(3,5.8);blob.rotateX(-Math.PI/2);blob.translate(.35,.035,-.2);const blobs=inst(blob,new THREE.MeshBasicMaterial({map:dot,color:0,transparent:true,opacity:.75,depthWrite:false}),mov,()=>{},false);blobs.receiveShadow=false;inst(blob,blobs.material,L.parked,(m,i,a)=>m.setMatrixAt(i,M(a[0],a[1],a[2],0)),false).receiveShadow=false;
  let farCars=null;const carDetail=()=>{const fr=cam.position.distanceTo(ctl.target)>150;if(fr!==farCars){farCars=fr;for(const c of CARS)c.detail.setDrawRange(0,fr?c.detail.userData.far:Infinity)}};
  const driveCars=dt=>{mov.forEach((c,i)=>{const[x0,z0,x1,z1]=c.l,len=Math.hypot(x1-x0,z1-z0);c.p=(c.p+c.v*dt/len)%1;const f=Math.min(1,Math.min(c.p,1-c.p)*30),m=M(lerp(x0,x1,c.p),lerp(z0,z1,c.p),Math.atan2(x1-x0,z1-z0),0,Math.max(.001,f));slot[i][0].p.setMatrixAt(slot[i][1],m);slot[i][0].d.setMatrixAt(slot[i][1],m);beams.setMatrixAt(i,m);blobs.setMatrixAt(i,m)});for(const f of movers)f.p.instanceMatrix.needsUpdate=f.d.instanceMatrix.needsUpdate=true;beams.instanceMatrix.needsUpdate=blobs.instanceMatrix.needsUpdate=true}; driveCars(0);

  // ---------------------------------------------------------------- thin mist drifting around the project
  const mistM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,uniforms:{uMist:shared.uMist,uT:shared.uT,uMc:shared.uMc},vertexShader:'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
    fragmentShader:`varying vec3 w;uniform float uMist,uT;uniform vec3 uMc;${MIST}
    void main(){vec2 p=w.xz+w.y*vec2(3.1,-2.3);float d=length(max(abs(w.xz)-vec2(159.,113.),0.)),a=smoothstep(4.,58.,d)*(1.-smoothstep(250.,325.,length(w.xz*vec2(1.,1.12))));if(a<.004)discard;
      vec2 q=p*.011+vec2(uT*.024,-uT*.009);float n=mn(q)*.6+mn(q*2.3+3.)*.4;a*=smoothstep(.40,.80,n)*.34*uMist;gl_FragColor=vec4(uMc,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const mist=(mobile?[8,17]:[6,12,19]).map(y=>{const m=new THREE.Mesh(new THREE.PlaneGeometry(660,600).rotateX(-Math.PI/2),mistM);m.position.y=y;m.renderOrder=6;scene.add(m);return m});

  // ---------------------------------------------------------------- selection: glowing plot edge and floor slabs
  const selM=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending,uniforms:{o:{value:0},uT:shared.uT,uN:shared.uN},vertexShader:'varying float h;void main(){h=uv.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'varying float h;uniform float o,uT,uN;void main(){float a=pow(clamp(1.-h,0.,1.),2.4)*(.75+.18*sin(uT*2.4));gl_FragColor=vec4(vec3(1.,.74,.32)*a*o*(.32+uN*.8),1.);}'});
  const selB=new THREE.Group();scene.add(selB); let selO=0;
  const frame=(w,d,h)=>{const g=[];for(const[x,z,l,r]of[[0,d/2,w,0],[0,-d/2,w,0],[w/2,0,d,Math.PI/2],[-w/2,0,d,Math.PI/2]]){const p=new THREE.PlaneGeometry(l,h);p.rotateY(r);p.translate(x,h/2,z);g.push(p)}return mergeGeometries(g)};
  const slabM=new THREE.MeshBasicMaterial({color:0xffb84d,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}), slab=new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),slabM,6); slab.visible=false; slab.frustumCulled=false; scene.add(slab); let slabO=0;
  const FL=[[.1,4,6,47,0,26.4],[4,7.6,6,47,0,26.4],[7.6,11.2,6,47,0,26.4],[11.3,15,18.5,31,1,25.4]];

  // ---------------------------------------------------------------- number tags (one draw call)
  const tags=[...L.villas.map(v=>({k:'v',n:v.n,s:String(v.n),b:v.b,p:[(v.r[0]+v.r[2])/2,12.6,(v.r[1]+v.r[3])/2],r:v.r})),...L.res.map(r=>({k:'r',n:r.n,s:BLOCKS[r.n]||String(r.n),p:[-131,17.5,r.t[1]+13],r:r.r})),{k:'c',n:20,s:'20',p:[-129,16.5,-2],r:L.com.r}];
  const AT=12,CW=128,CH=80,ac=document.createElement('canvas');ac.width=AT*CW;ac.height=AT*CH;{const k=ac.getContext('2d');k.textAlign='center';k.textBaseline='middle';tags.forEach((t,i)=>{const x=(i%AT)*CW,y=Math.floor(i/AT)*CH;k.save();k.translate(x+CW/2,y+CH/2-6);const w=88,h=52;k.fillStyle=t.k==='v'?(t.b?'#8a6428':'#fffdf8'):'#3c2e17';k.beginPath();k.roundRect(-w/2,-h/2,w,h,16);k.fill();k.beginPath();k.moveTo(-9,h/2-1);k.lineTo(9,h/2-1);k.lineTo(0,h/2+11);k.fill();k.fillStyle=t.k==='v'&&!t.b?'#3c2e17':'#fff6e4';k.font='500 36px Plex,"IBM Plex Sans Arabic",sans-serif';k.fillText(t.s,0,3);k.restore()})}
  const aT=new THREE.CanvasTexture(ac);aT.colorSpace=THREE.SRGBColorSpace;aT.generateMipmaps=true;aT.anisotropy=4;
  const tg=new THREE.InstancedBufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3));tg.setAttribute('uv',new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));tg.setIndex([0,1,2,0,2,3]);tg.instanceCount=tags.length;
  const tP=new THREE.InstancedBufferAttribute(new Float32Array(tags.flatMap(t=>t.p)),3),tU=new THREE.InstancedBufferAttribute(new Float32Array(tags.flatMap((_,i)=>[i%AT,Math.floor(i/AT)])),2),tS=new THREE.InstancedBufferAttribute(new Float32Array(tags.length),1);tg.setAttribute('ip',tP);tg.setAttribute('iu',tU);tg.setAttribute('is',tS);const tA=new THREE.InstancedBufferAttribute(new Float32Array(tags.length).fill(-1),1);tg.setAttribute('ia',tA);
  const tM=new THREE.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,uniforms:{m:{value:aT},vp:{value:new THREE.Vector2(1,1)},sc:{value:.8}},vertexShader:`attribute vec3 ip;attribute vec2 iu;attribute float is;attribute float ia;uniform vec2 vp;uniform float sc;varying vec2 u;varying vec2 l;varying float o;varying float av;void main(){av=ia;l=(uv-.5)*vec2(128.,80.);vec4 c=projectionMatrix*modelViewMatrix*vec4(ip,1.);float s=min(is,1.)*(is>1.?1.45:sc);c.xy+=position.xy*vec2(${CW/2},${CH/2}.)*s/vp*2.*c.w;u=vec2((iu.x+uv.x)/${AT}.,1.-(iu.y+1.-uv.y)/${AT}.);o=min(is,1.);gl_Position=c;}`,fragmentShader:'uniform sampler2D m;varying vec2 u;varying vec2 l;varying float o;varying float av;void main(){vec4 c=texture2D(m,u);if(av>-.5&&av<.5){c.rgb=mix(vec3(dot(c.rgb,vec3(.3,.6,.1))),vec3(.34,.31,.27),.62);c.a*=.72;}if(av>.5){float d=length(l-vec2(-38.,25.));c=mix(c,vec4(1.),1.-smoothstep(11.,12.6,d));c=mix(c,vec4(.05,.42,.17,1.),1.-smoothstep(8.,9.6,d));}if(c.a*o<.02)discard;gl_FragColor=vec4(c.rgb,c.a*o);\n#include <colorspace_fragment>\n}'});
  const tagMesh=new THREE.Mesh(tg,tM);tagMesh.frustumCulled=false;const top=new THREE.Scene();top.add(tagMesh); const tagTo=new Float32Array(tags.length); let tagW=1;

  // ---------------------------------------------------------------- outline of one building, and a soft lens blur behind it
  const tri=new THREE.BufferGeometry();tri.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const qv='varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', full=m=>{const s=new THREE.Scene(),q=new THREE.Mesh(tri,m);q.frustumCulled=false;s.add(q);return s}, flatCam=new THREE.Camera();
  const hull={},ownerOf={v:t=>[t.b?'villaB':'villaA',t.n],r:t=>['residence',t.n],c:()=>['commercial',20],m:()=>['mosque',0]};
  const hullGeo=n=>hull[n]||(hull[n]=mergeGeometries(parts(n).filter(p=>!['pave','yard','water'].includes(p.key)).map(p=>p.geometry)));
  const hm=new THREE.Mesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial({color:0xffffff,side:THREE.DoubleSide,depthTest:false,fog:false,toneMapped:false}));hm.matrixAutoUpdate=false;hm.frustumCulled=false;const maskScene=new THREE.Scene();maskScene.add(hm);
  let maskRT=null,sceneRT=null; const canBlur=R.extensions.has('EXT_color_buffer_float')||R.extensions.has('EXT_color_buffer_half_float');
  const outM=new THREE.ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,toneMapped:false,uniforms:{m:{value:null},px:{value:new THREE.Vector2()},o:{value:0}},vertexShader:qv,fragmentShader:`varying vec2 u;uniform sampler2D m;uniform vec2 px;uniform float o;
    void main(){float c=texture2D(m,u).r,a=0.,g=0.;for(int i=0;i<16;i++){float t=float(i)*.3927;vec2 d=vec2(cos(t),sin(t));a=max(a,texture2D(m,u+d*px*1.9).r);g+=texture2D(m,u+d*px*5.).r+texture2D(m,u+d*px*9.).r*.6;}
      float line=a*(1.-c),glow=(g/25.6)*(1.-c);float al=clamp(line*.95+glow*.42,0.,1.)*o+c*.05*o;if(al<.004)discard;gl_FragColor=vec4(mix(vec3(1.,.78,.36),vec3(1.,.97,.88),line),al);}`}), outS=full(outM);
  const N=mobile?18:34, dofM=new THREE.ShaderMaterial({depthTest:false,depthWrite:false,uniforms:{c:{value:null},d:{value:null},px:{value:new THREE.Vector2()},fd:{value:60},k:{value:0},rng:{value:120}},vertexShader:qv,fragmentShader:`varying vec2 u;uniform sampler2D c,d;uniform vec2 px;uniform float fd,k,rng;
    float z(vec2 p){float x=texture2D(d,p).r;return 4400./(2200.-x*2198.);} float coc(float v){return smoothstep(fd+8.,fd+8.+rng,v);}
    void main(){float z0=z(u),r0=coc(z0)*k;vec3 s=texture2D(c,u).rgb;float w=1.;
      if(r0>.03)for(int i=0;i<${N};i++){float f=float(i)+.5,a=f*2.39996;vec2 q=u+vec2(cos(a),sin(a))*sqrt(f/${N}.)*r0*9.*px;float zi=z(q),wi=zi>z0-5.?1.:clamp(coc(zi)*k/r0,0.,1.);s+=min(texture2D(c,q).rgb,vec3(5.))*wi;w+=wi;}
      gl_FragColor=vec4(s/w,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`}), dofS=full(dofM);
  const buf=new THREE.Vector2(); let blurK=0, outK=0, hov=null, drawn=null; R.info.autoReset=false;
  function paint(){carDetail();R.info.reset();R.getDrawingBufferSize(buf);const pr=buf.x/Math.max(1,W);
    if(blurK>.02&&canBlur){if(!sceneRT||sceneRT.width!==buf.x||sceneRT.height!==buf.y){sceneRT?.dispose();sceneRT=new THREE.WebGLRenderTarget(buf.x,buf.y,{type:THREE.HalfFloatType,samples:mobile?2:4,depthTexture:new THREE.DepthTexture(buf.x,buf.y,THREE.UnsignedIntType)})}
      const fc=scene.fog.color.clone();scene.fog.color.convertLinearToSRGB();R.setRenderTarget(sceneRT);R.render(scene,cam);R.setRenderTarget(null);scene.fog.color.copy(fc);
      const u=dofM.uniforms;u.c.value=sceneRT.texture;u.d.value=sceneRT.depthTexture;u.px.value.set(pr/buf.x,pr/buf.y);u.fd.value=cam.position.distanceTo(ctl.target);u.k.value=blurK;u.rng.value=u.fd.value*1.05;R.render(dofS,flatCam)}
    else R.render(scene,cam);
    R.autoClear=false;
    if(outK>.01&&drawn){const w=Math.round(W*Math.min(pr,1.5)),h=Math.round(H*Math.min(pr,1.5));if(!maskRT||maskRT.width!==w||maskRT.height!==h){maskRT?.dispose();maskRT=new THREE.WebGLRenderTarget(w,h,{depthBuffer:false,samples:4})}
      const [n,id]=drawn,g=groups[n],v=g.list.find(a=>(a.n||0)===id)||g.list[0];hm.geometry=hullGeo(n);hm.matrix.copy(M(...v.t));hm.matrixWorldNeedsUpdate=true;
      const cc=R.getClearColor(new THREE.Color()),ca=R.getClearAlpha();R.setClearColor(0,1);R.setRenderTarget(maskRT);R.clear();R.render(maskScene,cam);R.setRenderTarget(null);R.setClearColor(cc,ca);
      outM.uniforms.m.value=maskRT.texture;outM.uniforms.px.value.set(1/W,1/H);outM.uniforms.o.value=outK;R.render(outS,flatCam)}
    R.render(top,cam);R.autoClear=true}

  // ---------------------------------------------------------------- state
  const S={off:null,only:false,spot:null,t:0,tTo:0,sel:null,filter:null,dirty:4,last:performance.now(),night:false}; let fly=null, W=1,H=1, off=[0,0], offTo=[0,0];
  const home={t:[14,0,14],d:mobile?345:404,az:.80,pol:.95};
  const sph=(o)=>{const sp=Math.sin(o.pol);return new V3(o.t[0]+o.d*sp*Math.sin(o.az),(o.t[1]||0)+o.d*Math.cos(o.pol),o.t[2]+o.d*sp*Math.cos(o.az))};
  const cur=()=>{const v=cam.position.clone().sub(ctl.target),d=v.length();return{t:ctl.target.toArray(),d,az:Math.atan2(v.x,v.z),pol:Math.acos(clamp(v.y/d,-1,1))}};
  const setCam=o=>{ctl.target.fromArray(o.t);cam.position.copy(sph(o));cam.lookAt(ctl.target)};
  function flyTo(o,ms=1500){const a=cur(),b={...a,...o};let da=(b.az-a.az)%(2*Math.PI);if(da>Math.PI)da-=2*Math.PI;if(da<-Math.PI)da+=2*Math.PI;b.az=a.az+da;const aspect=cam.aspect<1?clamp(1.15/cam.aspect*.72,1,1.65):1;b.d=clamp(b.d*aspect,34,ctl.maxDistance);if(calm){setCam(b);S.dirty=3;return}fly={a,b,s:performance.now(),ms};ctl.enabled=false}
  const tintAll=()=>{for(const n of['villaA','villaB','residence','commercial','mosque']){const g=groups[n];g.list.forEach((v,i)=>{let k=1;const f=S.filter;if(f){const ty=n==='villaA'?'A':n==='villaB'?'B':n==='residence'?'R':n==='commercial'?'C':'M';k=f.includes(ty)&&!(S.only&&S.off&&S.off.has('v'+v.n)&&n.startsWith('villa'))?1.06:.5}if(S.sel&&n.startsWith('villa'))k=v.n===S.sel?1.12:(f?.62:.8);g.to[i]=k})}};
  const tagRule=()=>{tags.forEach((t,i)=>{let o=0;const f=S.filter;if(f&&t.k==='v')o=f.includes(t.b?'B':'A')&&!(S.only&&S.off&&S.off.has('v'+t.n))?1:0;if(f&&BLOCKS[t.n]&&t.k==='r')o=f.includes('R')?1:0;if(S.sel)o=t.k==='v'&&t.n===S.sel?1.6:t.k==='v'&&f?.55*o:0;tagTo[i]=o})};
  function applyTime(){const t=S.t,e=t*t*(3-2*t);shared.uN.value=e;const el=clamp(1-t*2.1,0,1), nightHalf=t>.5;
    const dir=nightHalf?MOON:SUN.clone().setY(lerp(.05,SUN.y,el)).normalize();shared.uSun.value.copy(dir);sun.position.copy(sun.target.position).addScaledVector(dir,420);
    sun.color.set(nightHalf?NIGHT.sun:DAY.sun);if(!nightHalf)sun.color.lerp(new THREE.Color(0xff8a3c),(1-el)*.75);sun.intensity=nightHalf?lerp(0,.42,clamp((t-.55)/.45,0,1)):3.5*Math.pow(el,.6);
    hemi.color.set(DAY.hs).lerp(new THREE.Color(NIGHT.hs),e);hemi.groundColor.set(DAY.hg).lerp(new THREE.Color(NIGHT.hg),e);hemi.intensity=lerp(1.2,.72,e);
    scene.environment=env[nightHalf?1:0];scene.environmentIntensity=nightHalf?lerp(.3,.9,(t-.5)*2):lerp(1,.3,t*2);
    shared.uMc.value.set(0xf6ecdc).lerp(new THREE.Color(0x262d40),e);setSky(e);R.toneMappingExposure=lerp(.92,1.34,e);
    for(const m of nightMats)m.lightMapIntensity=e*(m.userData.k||0);for(const g of glows){g.visible=e>.02;g.material.opacity=e*g.material.userData.o}bm.opacity=e*.75;beams.visible=e>.05;R.shadowMap.needsUpdate=true}
  applyTime();
  function size(){W=canvas.clientWidth||innerWidth;H=canvas.clientHeight||innerHeight;R.setSize(W,H,false);cam.aspect=W/H;cam.fov=W/H<.8?42:32;applyOff();tM.uniforms.vp.value.set(W,H);tM.uniforms.sc.value=W<760?.62:.8;S.dirty=3}
  function applyOff(){if(Math.abs(off[0])+Math.abs(off[1])>.5)cam.setViewOffset(W,H,off[0],off[1],W,H);else cam.clearViewOffset();cam.updateProjectionMatrix()}

  // picking against plot boxes: exact and free of geometry cost
  const ray=new THREE.Raycaster(),boxes=tags.map(t=>new THREE.Box3(new V3(t.r[0],0,t.r[1]),new V3(t.r[2],t.k==='v'?10.5:14,t.r[3])));const mbox=new THREE.Box3(new V3(82,0,38),new V3(130,14,86));
  function pick(x,y){const r=canvas.getBoundingClientRect(),px=x-r.left,py=y-r.top;let best=null,bd=W<760?16:19;const v=new V3();
    tags.forEach((t,i)=>{if(tS.array[i]<.5)return;v.fromArray(t.p).project(cam);const sx=(v.x+1)/2*W,sy=(1-v.y)/2*H-14,d=Math.hypot((sx-px)*.8,sy-py);if(v.z<1&&d<bd){bd=d;best=t}});if(best)return best;
    ray.setFromCamera(new THREE.Vector2(px/W*2-1,1-py/H*2),cam);let td=1e9;const h=new V3();boxes.forEach((b,i)=>{if(ray.ray.intersectBox(b,h)){const d=h.distanceTo(cam.position);if(d<td){td=d;best=tags[i]}}});if(ray.ray.intersectBox(mbox,h)&&h.distanceTo(cam.position)<td)best={k:'m'};return best}
  let down=null,moved=0;canvas.addEventListener('pointerleave',()=>onHover&&onHover(null));canvas.addEventListener('pointerdown',e=>{down=[e.clientX,e.clientY,performance.now()];moved=0;fly=null;ctl.enabled=true;wake();onMove&&onMove()});
  canvas.addEventListener('pointermove',e=>{wake();if(down)moved=Math.max(moved,Math.hypot(e.clientX-down[0],e.clientY-down[1]));else if(e.pointerType==='mouse'){const p=pick(e.clientX,e.clientY);canvas.style.cursor=p?'pointer':'grab';onHover&&onHover(p,e.clientX,e.clientY)}});
  canvas.addEventListener('pointerup',e=>{if(down&&moved<7&&performance.now()-down[2]<600)onPick(pick(e.clientX,e.clientY));down=null});canvas.addEventListener('pointercancel',()=>down=null);canvas.addEventListener('wheel',()=>{fly=null;ctl.enabled=true;wake();onMove&&onMove()},{passive:true});
  ctl.addEventListener('change',()=>S.dirty=Math.max(S.dirty,2)); let awake=performance.now(); const wake=()=>awake=performance.now();

  let slow=0,acc=0,manual=false;
  function step(now){const dt=Math.min(.05,(now-S.last)/1000);S.last=now;let run=S.dirty>0;
    if(S.t!==S.tTo){const d=Math.sign(S.tTo-S.t)*dt/(calm?.05:2.6);S.t=Math.abs(S.tTo-S.t)<=Math.abs(d)?S.tTo:S.t+d;applyTime();run=true}
    if(fly){const k=clamp((now-fly.s)/fly.ms,0,1),e=ease(k),o={t:fly.a.t.map((v,i)=>lerp(v,fly.b.t[i],e)),d:lerp(fly.a.d,fly.b.d,e)+Math.sin(Math.PI*k)*Math.min(60,Math.hypot(fly.a.t[0]-fly.b.t[0],fly.a.t[2]-fly.b.t[2])*.25),az:lerp(fly.a.az,fly.b.az,e),pol:lerp(fly.a.pol,fly.b.pol,e)};setCam(o);if(k>=1){fly=null;ctl.enabled=true}run=true;wake()}else{const tx=ctl.target.x,tz=ctl.target.z,cx=clamp(tx,-165,165),cz=clamp(tz,-120,120);if(cx!==tx||cz!==tz||ctl.target.y!==0&&!S.sel){const dy=S.sel?0:-ctl.target.y*.2;ctl.target.add(new V3(cx-tx,dy,cz-tz));cam.position.add(new V3(cx-tx,dy,cz-tz));if(Math.abs(ctl.target.y)<.01)ctl.target.y=0}ctl.update()}
    for(let i=0;i<2;i++)if(Math.abs(off[i]-offTo[i])>.5){off[i]=lerp(off[i],offTo[i],calm?1:1-Math.exp(-dt*6));if(Math.abs(off[i]-offTo[i])<=.5)off[i]=offTo[i];applyOff();run=true}
    let ch=false;for(const n in groups){const g=groups[n];let c=false;g.to.forEach((to,i)=>{if(Math.abs(g.k[i]-to)>.003){g.k[i]=lerp(g.k[i],to,1-Math.exp(-dt*7));if(Math.abs(g.k[i]-to)<=.003)g.k[i]=to;const k=g.k[i];g.tint.setXYZ(i,k,k*(k>1.07?.99:1),k*(k>1.07?.95:1));c=true}});if(c){g.tint.needsUpdate=true;ch=true}}
    for(let i=0;i<tagTo.length;i++)if(Math.abs(tS.array[i]-tagTo[i])>.01){tS.array[i]=lerp(tS.array[i],tagTo[i],1-Math.exp(-dt*9));if(Math.abs(tS.array[i]-tagTo[i])<=.01)tS.array[i]=tagTo[i];tS.needsUpdate=true;ch=true}
    const so=S.sel||S.bld?1:0;if(Math.abs(selO-so)>.004||so){selO=lerp(selO,so,1-Math.exp(-dt*6));selM.uniforms.o.value=selO;ch=ch||Math.abs(selO-so)>.004}selB.visible=selO>.01;
    const fo=S.floor!=null?.22:0;if(Math.abs(slabO-fo)>.003){slabO=lerp(slabO,fo,1-Math.exp(-dt*7));ch=true}slabM.opacity=slabO;slab.visible=slabO>.005;
    {const cd=cam.position.distanceTo(ctl.target),far=x=>{const v=clamp((x-130)/170,0,1);return v*v*(3-2*v)};shared.uMist.value=far(cd);for(const m of mist)m.visible=shared.uMist.value>.02;
      const bt=(S.sel||S.bld||S.spot)?1-clamp((cd-190)/90,0,1):0;if(Math.abs(blurK-bt)>.004){blurK=calm?bt:lerp(blurK,bt,1-Math.exp(-dt*2.6));if(Math.abs(blurK-bt)<=.004)blurK=bt;ch=true}
      const want=hov,same=want&&drawn&&want[0]===drawn[0]&&want[1]===drawn[1],ot=want?1:0;
      if(want&&!same){drawn=want;outK=Math.min(outK,.25);ch=true}if(Math.abs(outK-ot)>.01){outK=lerp(outK,ot,1-Math.exp(-dt*14));if(Math.abs(outK-ot)<=.01)outK=ot;ch=true}}
    if(ch)run=true;
    const idle=now-awake>25000,alive=!calm&&!idle&&!document.hidden;if(alive){acc+=dt;shared.uT.value+=dt;if(run||acc>1/34){driveCars(acc);acc=0;run=true}}
    if(run){const t0=performance.now();paint();S.dirty=Math.max(0,S.dirty-1);api.frames++;
      if(!manual&&dt>.045&&!document.hidden){if(++slow>40&&ratio>1){ratio=Math.max(1,ratio-.35);R.setPixelRatio(ratio);size();slow=0}}else slow=Math.max(0,slow-1)}}
  const loop=n=>{if(!manual){step(n);requestAnimationFrame(loop)}};
  const setSel=(w,d,x,z,r,h)=>{selB.clear();const m=new THREE.Mesh(frame(w,d,h),selM);m.position.set(x,.2,z);m.rotation.y=r;m.renderOrder=5;selB.add(m)};
  const api={frames:0,L,tags,
    night(b){S.night=b;S.tTo=b?1:0;wake()}, isNight:()=>S.night,
    home(ms){S.spot=null;S.sel=null;S.filter=null;S.floor=null;S.bld=null;tintAll();tagRule();flyTo({...home},ms)},
    filter(f){S.filter=f;tintAll();tagRule();S.dirty=2;wake()},
    overview(k){S.spot=null;const o={villas:{t:[8,0,-4],d:330,az:.62,pol:.66},apts:{t:[-128,3,-2],d:215,az:-1.02,pol:1.12},place:{t:[0,0,0],d:430,az:.8,pol:.82}}[k];flyTo(o)},
    villa(n){const v=L.villas.find(a=>a.n===n);if(!v)return;S.spot=null;S.sel=n;S.floor=null;S.bld=null;tintAll();tagRule();const[x0,z0,x1,z1]=v.r;setSel(x1-x0,z1-z0,(x0+x1)/2,(z0+z1)/2,0,4.2);const c=Math.sin(v.t[2]),s=Math.cos(v.t[2]);flyTo({t:[(x0+x1)/2,3.5,(z0+z1)/2],d:64,az:v.t[2]+.62,pol:1.02},1700);wake()},
    building(n){const r=n===20?L.com:L.res.find(a=>a.n===n);S.spot=null;S.sel=null;S.bld=n;tagRule();const[x0,z0,x1,z1]=r.r;setSel(x1-x0,z1-z0,(x0+x1)/2,(z0+z1)/2,0,5);flyTo({t:[(x0+x1)/2-6,5,(z0+z1)/2],d:98,az:-1.0,pol:1.14},1600);wake()},
    floor(i){S.floor=i;if(i!=null){const f=FL[i];L.res.forEach((r,k)=>{const h=f[1]-f[0];slab.setMatrixAt(k,new THREE.Matrix4().compose(new V3(r.t[0]+(f[2]+f[3])/2,.15+(f[0]+f[1])/2,r.t[1]+(f[4]+f[5])/2),new THREE.Quaternion(),new V3(f[3]-f[2]+.9,h-.15,f[5]-f[4]+.9)))});slab.instanceMatrix.needsUpdate=true}S.dirty=2;wake()},
    clear(){S.spot=null;S.sel=null;S.floor=null;S.bld=null;tintAll();tagRule();S.dirty=2},
    spot(k){const o={center:{t:[-138,5,-2],d:92,az:-1.05,pol:1.2},mosque:{t:[106,7,62],d:128,az:.72,pol:1.12},garden:{t:[-61,0,0],d:74,az:.55,pol:.86},park:{t:[72,0,25],d:82,az:.75,pol:.9},fadail:{t:[-160,0,0],d:240,az:-1.2,pol:1.05}}[k];S.sel=null;S.bld=null;S.spot=k==='fadail'?null:k;tagRule();flyTo(o,1700);wake()},
    // availability: off = Set of keys such as 'v24' that are taken, or null while unknown; only = show just the available ones
    status(off,only){S.off=off;S.only=!!only;tags.forEach((t,i)=>{tA.array[i]=off&&t.k==='v'?(off.has('v'+t.n)?0:1):-1});tA.needsUpdate=true;tintAll();tagRule();S.dirty=2;wake()},
    hover(p){const w=p?ownerOf[p.k](p.k==='v'?tags.find(t=>t.k==='v'&&t.n===p.n):p):null;if(String(w)!==String(hov)){hov=w;S.dirty=2;wake()}},
    project(p){const v=new V3(...p).project(cam),r=canvas.getBoundingClientRect();return[r.left+(v.x+1)/2*W,r.top+(1-v.y)/2*H]},
    offset(x,y){offTo=[x,y];wake();S.dirty=2}, size, wake,
    // used by the checks only: draw one frame in a given state
    still(o){manual=true;if(o.night!=null){S.t=S.tTo=o.night;applyTime()}if(o.cam)setCam({...cur(),...o.cam});if(o.off){off=[...o.off];offTo=[...o.off];applyOff()}for(const n in groups){const g=groups[n];g.k=g.to.slice();g.to.forEach((k,i)=>g.tint.setXYZ(i,k,k,k));g.tint.needsUpdate=true}tS.array.set(tagTo);tS.needsUpdate=true;selO=S.sel||S.bld?1:0;selM.uniforms.o.value=selO;selB.visible=!!selO;slabO=S.floor!=null?.22:0;slabM.opacity=slabO;slab.visible=slabO>0;cam.updateMatrixWorld();{const cd=cam.position.distanceTo(ctl.target),v=clamp((cd-130)/170,0,1);shared.uMist.value=v*v*(3-2*v);for(const m of mist)m.visible=v>.02;blurK=(S.sel||S.bld||S.spot)?1-clamp((cd-190)/90,0,1):0;drawn=hov;outK=hov?1:0}paint();return{calls:R.info.render.calls,tris:R.info.render.triangles}},
    resume(){if(manual){manual=false;S.last=performance.now();requestAnimationFrame(loop)}}, settle(){if(fly){setCam(fly.b);fly=null;ctl.enabled=true}}
  };
  addEventListener('resize',size); size(); setCam({...home,az:home.az-.55,d:home.d*1.35,pol:.75}); tintAll(); tagRule();
  paint(); requestAnimationFrame(loop); return api;
}
