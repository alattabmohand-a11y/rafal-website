// Draws A4 plan sheets (plan, room sizes, areas) on canvas and wraps them in a PDF. No library: each page is one JPEG.
import {PLANS} from './data.js';
export const area=d=>{let s=0;for(const p of String(d||'').split('|')){const m=p.match(/([\d.]+)\s*×\s*([\d.]+)/);if(!m)return null;s+=m[1]*m[2]}return s||null};
export const num=(v,k=1)=>v==null?'':v.toFixed(k).replace(/\.0$/,'');
const load=u=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(Error(u));i.src=u});
const INK='#3a2c15',MUT='#76664a',GOLD='#8f6a2c',LINE='#dccfb8',W=1754,H=1240,K=1.4;
const DISP='Gilda,Markazi,"Times New Roman",serif',BODY='Plex,Arial,sans-serif';

// info: {name, sub, area, floors:[label], p:[plan page numbers]}; w: words in the current language
export async function sheets(info,w,rtl,phone){
  await Promise.all([['60px Gilda','97'],['60px Markazi','فيلا'],['400 20px Plex','غرفة 12'],['600 20px Plex','غرفة 12']].map(a=>document.fonts.load(...a))).catch(()=>{});
  const logo=await load('img/logo-dark.webp'), out=[];
  for(let n=0;n<info.p.length;n++){
    const m=PLANS[info.p[n]-1],im=await load(`plans/p${String(info.p[n]).padStart(2,'0')}.webp`),c=document.createElement('canvas');c.width=W*K;c.height=H*K;const g=c.getContext('2d');g.scale(K,K);
    const X=x=>rtl?W-x:x, text=(s,x,y,font,col,al='start')=>{g.font=font;g.fillStyle=col;g.direction=rtl?'rtl':'ltr';g.textAlign=al==='center'?'center':(al==='start')===rtl?'right':'left';g.fillText(s,X(x),y)}, ltr=(s,x,y,font,col)=>{g.font=font;g.fillStyle=col;g.direction='ltr';g.textAlign='center';g.fillText(s,X(x),y)}, line=(y,a,b,col=LINE)=>{g.fillStyle=col;g.fillRect(Math.min(X(a),X(b)),y,Math.abs(b-a),1.5)};
    g.fillStyle='#fbf8f2';g.fillRect(0,0,W,H);
    text(info.name,64,112,`64px ${DISP}`,INK);text((info.sub?info.sub+(rtl?'، ':', '):'')+info.floors[n],64,152,`400 23px ${BODY}`,MUT);
    const lw=190,lh=lw*logo.height/logo.width;g.drawImage(logo,rtl?64:W-64-lw,50,lw,lh);
    if(info.area){text(w.total,W-330,82,`400 20px ${BODY}`,MUT,'end');text(info.area,W-330,138,`54px ${DISP}`,GOLD,'end')}
    line(184,64,W-64);
    // table on the start side, plan on the other
    const T0=64,T1=640,rows=m.r,rh=Math.min(47,(H-184-190)/(rows.length+1)),y0=184+26,cD=430,cA=590;
    text(w.room,T0+44,y0+rh*.62,`600 19px ${BODY}`,INK);g.font=`600 19px ${BODY}`;g.fillStyle=INK;g.textAlign='center';g.direction=rtl?'rtl':'ltr';g.fillText(w.dims,X(cD),y0+rh*.62);g.fillText(w.area,X(cA),y0+rh*.62);line(y0+rh,T0,T1,INK);
    rows.forEach((r,i)=>{const y=y0+rh*(i+1)+rh*.63,a=area(r[2]),two=r[2].includes('|');ltr(String(i+1),T0+14,y,`23px ${DISP}`,GOLD);text(rtl?r[1]:r[0],T0+44,y,`400 20px ${BODY}`,INK);ltr(r[2]||'–',cD,y,`400 ${two?15:19}px ${BODY}`,MUT);ltr(a?num(a):'–',cA,y,`600 20px ${BODY}`,INK);line(y0+rh*(i+2),T0,T1)});
    const px=700,pw=W-64-px,py=214,ph=H-214-110,s=Math.min(pw/m.w,ph/m.h),dw=m.w*s,dh=m.h*s,ox=(rtl?64:px)+(pw-dw)/2,oy=py+(ph-dh)/2;g.drawImage(im,ox,oy,dw,dh);
    rows.forEach((r,i)=>{const x=ox+r[3]*dw,y=oy+r[4]*dh;g.beginPath();g.arc(x,y,15.5,0,7);g.fillStyle='#fff';g.fill();g.beginPath();g.arc(x,y,13.5,0,7);g.fillStyle=INK;g.fill();g.font=`600 15px ${BODY}`;g.fillStyle='#fff8ea';g.textAlign='center';g.direction='ltr';g.fillText(String(i+1),x,y+5.3)});
    line(H-84,64,W-64);text(w.foot,64,H-46,`400 17px ${BODY}`,MUT);g.font=`600 19px ${BODY}`;g.fillStyle=INK;g.direction='ltr';g.textAlign=rtl?'left':'right';g.fillText(phone+(info.p.length>1?`    ${n+1} / ${info.p.length}`:''),X(W-64),H-46);
    out.push(c)}
  return out}
export const jpeg=c=>new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error('jpeg')),'image/jpeg',.9));
export async function pdf(canvases,title){
  const enc=new TextEncoder(),parts=[],off=[];let len=0;const add=x=>{const b=typeof x==='string'?enc.encode(x):x;parts.push(b);len+=b.length},obj=(i,...xs)=>{off[i]=len;add(`${i} 0 obj\n`);xs.forEach(add);add('\nendobj\n')};
  add('%PDF-1.4\n');add(new Uint8Array([37,226,227,207,211,10]));const n=canvases.length,kids=canvases.map((_,i)=>`${4+i*3} 0 R`).join(' ');
  obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`);obj(3,`<< /Title <FEFF${[...title].map(c=>c.charCodeAt(0).toString(16).padStart(4,'0')).join('')}> >>`);
  for(let i=0;i<n;i++){const c=canvases[i],d=new Uint8Array(await(await jpeg(c)).arrayBuffer()),k=4+i*3,s='q 841.89 0 0 595.28 0 0 cm /I Do Q';
    obj(k,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /I ${k+2} 0 R >> >> /Contents ${k+1} 0 R >>`);obj(k+1,`<< /Length ${s.length} >>\nstream\n${s}\nendstream`);
    obj(k+2,`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${d.length} >>\nstream\n`,d,'\nendstream')}
  const x=len,N=4+n*3;add(`xref\n0 ${N}\n0000000000 65535 f \n`);for(let i=1;i<N;i++)add(String(off[i]).padStart(10,'0')+' 00000 n \n');add(`trailer\n<< /Size ${N} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${x}\n%%EOF`);return new Blob(parts,{type:'application/pdf'})}
