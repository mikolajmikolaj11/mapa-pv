/* Scena 3D: kamera ze zdjęcia, urządzenia, korytka i kable, cienie. Jednostki układu ściany: mm, x w prawo, y w dół, z od ściany do pokoju. */
'use strict';
const Scena=(()=>{
const DIM={inv3:{w:386,h:660,d:253},inv1:{w:330,h:580,d:232},deye:{w:440,h:540,d:133},dah:{w:520,h:742,d:232,floor:1},eco:{w:412,h:684,d:231,floor:1},n2:{w:310,h:400,d:140},n1:{w:205,h:438,d:115}};
/* moduły: rzad = obok siebie na ścianie, wieza = jeden na drugim na podłodze. gap i vgap to odstępy między modułami; p, n, zf, zb, ty: złącza na górze */
const MOD={deye:{typ:'rzad',w:440,h:540,d:133,gap:48,gap2:14,vgap:150,p:107,n:384,zf:97,zb:60,ty:17,max:6},
 fel:{typ:'rzad',w:440,h:663,d:178,gap:120,gap2:60,vgap:170,p:135,n:305,zf:59,zb:59,ty:9,max:6},
 fox:{typ:'rzad',w:380,h:625,d:165,gap:300,vgap:300,bok:300,max:4},
 sol:{typ:'wieza',w:630,h:320,d:220,z:35,base:55,top:0,kol:350,bok:350,max:4},
 sof:{typ:'wieza',w:708,h:420,d:185,z:15,base:60,top:200,kol:350,bok:300,max:4}};
// Sofar: przy czterech modułach producent każe zrobić dwie kolumny
const kolumny=(b,n)=>b==='sof'&&n===4?[2,2]:[n],wiezaH=(b,n)=>{const m=MOD[b];return m.base+m.top+m.h*Math.max(...kolumny(b,n))};
const batDim=(c,p)=>{const m=MOD[c.bat];if(!m)return DIM[c.bat];if(m.typ==='wieza'){const k=kolumny(c.bat,c.n).length;return{w:m.w*k+m.kol*(k-1),h:wiezaH(c.bat,c.n),d:m.d,floor:1}}return p?.col?{w:m.w,h:m.h*c.n+m.vgap*(c.n-1),d:m.d,floor:0}:{w:m.w*c.n+(p?.gap??m.gap)*(c.n-1),h:m.h,d:m.d,floor:0}};

/* ---------- modele ---------- */
let T3,ren,scene,cam3,mats=new Map(),lib={},tex={},wallMesh,floorMesh,wallU,floorU,key,dome,root,accMat,cmpMat,quad,qs,qc,env;
const b64=(s,C)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<u.length;i++)u[i]=b.charCodeAt(i);return new C(u.buffer)};
const loadTex=n=>tex[n]||(tex[n]=new Promise(ok=>{const i=new Image();i.onload=()=>{const t=new T3.Texture(i);t.encoding=T3.sRGBEncoding;t.anisotropy=8;t.generateMipmaps=true;t.minFilter=T3.LinearMipmapLinearFilter;t.needsUpdate=true;ok(t)};i.onerror=()=>ok(null);i.src='t/'+n}));
function mk(k,o){if(mats.has(k))return mats.get(k);const m=new T3.MeshStandardMaterial(o);m.envMapIntensity=o.metalness>.4?.9:.22;mats.set(k,m);return m}
async function model(n){
  if(lib[n])return lib[n];
  const j=await(await fetch('m/'+n+'.json')).json(),g=new T3.Group();
  for(const d of j){const p=b64(d.p,Int16Array),q=b64(d.q,Int8Array),e=new T3.BufferGeometry(),P=new Float32Array(p.length),N=new Float32Array(q.length);
    for(let i=0;i<p.length;i++){P[i]=p[i]/20000;N[i]=q[i]/127}
    e.setAttribute('position',new T3.BufferAttribute(P,3));e.setAttribute('normal',new T3.BufferAttribute(N,3));if(d.u)e.setAttribute('uv',new T3.BufferAttribute(b64(d.u,Float32Array),2));e.setIndex(new T3.BufferAttribute(b64(d.i,Uint32Array),1));
    let m;
    if(d.g)m=mk('glass',{name:'glass',color:0x0b0e10,roughness:.06,metalness:0,transparent:true,opacity:.26,depthWrite:false});
    else if(d.t){const t=await loadTex(d.t);const al=/logo|panel|warn|noark|opis|_led|_bok|_dol|_haslo|_ekran/.test(d.t);m=mk('t:'+d.t,{map:t,side:T3.DoubleSide,roughness:d.r,metalness:0,transparent:al,depthWrite:!al});if(d.e){m.emissive=new T3.Color(1,1,1);m.emissiveMap=t;m.emissiveIntensity=d.e}}
    else{m=mk(d.n+d.c.join(),{roughness:d.r,metalness:d.m});m.color.setRGB(...d.c);if(d.e){m.emissive.setRGB(...d.ec);m.emissiveIntensity=Math.min(1.2,d.e)}}
    const me=new T3.Mesh(e,m);me.castShadow=!(m.transparent);me.receiveShadow=true;if(d.t)me.renderOrder=1;if(d.g)me.renderOrder=2;g.add(me)}
  return lib[n]=g;
}
const COL={red:[.36,.014,.017],blk:[.014,.014,.016],wht:[.66,.66,.64],gy:[.50,.56,.05],yel:[.72,.48,.02],pvc:[.70,.69,.665],teal:[0,.22,.2],rib:[.022,.022,.024]};
const cm=(k,r=.4)=>{const m=mk('c:'+k,{roughness:r,metalness:0});m.color.setRGB(...COL[k]);return m};
const V=(x,y,z)=>new T3.Vector3(x/1000,-y/1000,z/1000);
function add(g,geo,m){const o=new T3.Mesh(geo,m);o.castShadow=o.receiveShadow=true;g.add(o);return o}
function tube(g,pts,r,k){const p=pts.filter((a,i)=>!i||Math.hypot(a[0]-pts[i-1][0],a[1]-pts[i-1][1],a[2]-pts[i-1][2])>6).map(a=>V(...a)),c=new T3.CatmullRomCurve3(p,false,'centripetal');add(g,new T3.TubeGeometry(c,Math.min(260,p.length*22),r/1000,12,false),cm(k,.36))}
function bx(g,x,y,w,h,d,k,z=0,b=1.6){ // korytko z fazowaną krawędzią
  const s=new T3.Shape();s.moveTo(b/1000,0);s.lineTo((w-b)/1000,0);s.lineTo(w/1000,-b/1000);s.lineTo(w/1000,-(h-b)/1000);s.lineTo((w-b)/1000,-h/1000);s.lineTo(b/1000,-h/1000);s.lineTo(0,-(h-b)/1000);s.lineTo(0,-b/1000);
  const e=new T3.ExtrudeGeometry(s,{depth:(d-b)/1000,bevelEnabled:true,bevelThickness:b/1000,bevelSize:b/1000,bevelOffset:-b/1000,bevelSegments:2});const o=add(g,e,cm(k,.42));o.position.set(x/1000,-y/1000,z/1000);
  if(k==='pvc'&&d>=40&&w>40&&h>40&&!g.userData.bezP){const q=Math.min(w,h)*.055,p=new T3.BoxGeometry((w>h?w-1:w-2*q)/1000,(w>h?h-2*q:h-1)/1000,.004),c=add(g,p,cm(k,.42));c.position.set((x+w/2)/1000,-(y+h/2)/1000,(z+d+1.6)/1000)}}
function torus(g,x,y,z){const o=add(g,new T3.TorusGeometry(.022,.0085,14,36),cm('blk'));o.position.copy(V(x,y,z));o.rotation.x=Math.PI/2.4}

/* ---------- układ ---------- */
/* złącza jednego modułu: po dwa punkty (przód i tył) dla plusa i minusa */
const zlacza=(m,x,y)=>({x,y,p:[[x+m.p,y,m.zf],[x+m.p,y,m.zb]],n:[[x+m.n,y,m.zf],[x+m.n,y,m.zb]]});
/* przewody między dwoma modułami: obok siebie górą; jeden pod drugim bokami, plus po lewej, minus po prawej */
function mostek(G,m,A,C,col){const{zf,zb,ty}=m;
  if(col){for(const[q,sd,c]of[['p',-1,'red'],['n',1,'blk']]){const a=A[q][1],e=C[q][1],xs=sd<0?Math.min(A.x,C.x)-24:Math.max(A.x,C.x)+m.w+24,ya=a[1]-ty,ye=e[1]-ty;tube(G,[[a[0]+sd*12,ya,zb],[a[0]+sd*50,ya,zb-2],[xs-sd*22,ya+4,44],[xs,ya+44,30],[xs,(ya+ye)/2,28],[xs,ye-52,30],[xs-sd*20,ye-8,44],[e[0]+sd*52,ye,zb-2],[e[0]+sd*12,ye,zb]],7.4,c)}return}
  // daleko od siebie: przewody idą po ścianie w białym korytku
  if(C.x-A.x-m.w>m.gap+230){const x0=A.x+m.w+46,x1=C.x-46,y=Math.min(A.y,C.y)-ty-14;bx(G,x0,y,x1-x0,40,40,'pvc');
    [['n',1,'blk',-6],['p',1,'red',6]].forEach(([q,s,c,o])=>{const a=A[q][q==='n'?0:1],h=a[1]-ty;tube(G,[[a[0]+12,h,a[2]],[a[0]+50,h,a[2]],...(q==='p'?[[a[0]+150,h-12,a[2]+26],[A.x+m.w-30,h-12,a[2]]]:[]),[x0-16,y+20+o,24],[x0+30,y+20+o,22]],7.4,c)});
    [['p','red',-6],['n','blk',6]].forEach(([q,c,o])=>{const a=C[q][1],h=a[1]-ty;tube(G,[[a[0]-12,h,a[2]],[a[0]-46,h,a[2]],...(q==='n'?[[a[0]-140,h-12,a[2]+26],[C.x+30,h-12,a[2]]]:[]),[x1+16,y+20+o,24],[x1-30,y+20+o,22]],7.4,c)});return}
  const ya=A.y-ty,yc=C.y-ty,ym=Math.min(ya,yc),d=C.p[1][0]-A.p[1][0],e=C.n[1][0]-A.n[0][0];
  tube(G,[[C.p[1][0]-12,yc,zb],[C.p[1][0]-46,yc,zb],[C.p[1][0]-Math.min(110,d*.24),yc,zb-14],[A.p[1][0]+Math.min(190,d*.4),ym-4,zb-24],[A.p[1][0]+64,ya,zb],[A.p[1][0]+12,ya,zb]],7.4,'red');
  tube(G,[[C.n[1][0]-14,yc,zb],[C.n[1][0]-54,yc,zb],[C.n[1][0]-Math.min(150,e*.32),yc-4,zb+24],[A.n[0][0]+Math.max(100,e-330),ym-6,zf-9],[A.n[0][0]+88,ya-3,zf+3],[A.n[0][0]+50,ya,zf],[A.n[0][0]+12,ya,zf]],7.4,'blk')}
/* moduły na ukos od siebie: korytko w kształcie litery Z między ich bokami, A z lewej, C z prawej */
function naroz(G,m,A,C){const{ty}=m,x0=A.x+m.w+44,x1=C.x-44,ya=A.y-ty-14,yc=C.y-ty-14,x=Math.max(x0+20,(x0+x1)/2);if(x1-x0<60)return mostek(G,m,A.y<C.y?A:C,A.y<C.y?C:A,1);
  bx(G,x0,ya,x-x0+20,40,40,'pvc');bx(G,x-20,Math.min(ya,yc),40,Math.abs(ya-yc)+40,40,'pvc');bx(G,x-20,yc,x1-x+20,40,40,'pvc');
  [['n','blk',-6,0],['p','red',6,1]].forEach(([q,c,o,g2])=>{const a=A[q][g2],h=a[1]-ty;tube(G,[[a[0]+12,h,a[2]],[a[0]+50,h,a[2]],...(g2?[[a[0]+150,h-12,a[2]+26],[A.x+m.w-30,h-12,a[2]]]:[]),[x0-16,ya+20+o,24],[x0+30,ya+20+o,22]],7.4,c)});
  [['p','red',-6,0],['n','blk',6,1]].forEach(([q,c,o,g2])=>{const a=C[q][1],h=a[1]-ty;tube(G,[[a[0]-12,h,a[2]],[a[0]-46,h,a[2]],...(g2?[[a[0]-140,h-12,a[2]+26],[C.x+30,h-12,a[2]]]:[]),[x1+16,yc+20+o,24],[x1-30,yc+20+o,22]],7.4,c)})}
/* rozbudowa: obecny falownik i moduły są na zdjęciu naprawdę, dochodzą nowe moduły albo cała podwyższona wieża */
function dobuduj(cfg,pos){const g=new T3.Group(),b=pos.bat,m=MOD[cfg.bat],B=batDim(cfg,b),put=(n,x,y,z=0)=>{const o=lib[n].clone();o.position.copy(V(x,y,z));g.add(o)};
  if(m.typ==='wieza'){const F=b.y+B.h,K=kolumny(cfg.bat,cfg.n),T=cfg.bat;let y0=F;K.forEach((n,k)=>{const x=b.x+(b.lewo?K.length-1-k:k)*(m.w+m.kol);put(T+'b',x,F-m.base,m.z);for(let i=0;i<n;i++)put(T,x,F-m.base-(i+1)*m.h,m.z);if(!k){y0=F-m.base-n*m.h;if(m.top)put(T+'t',x,y0-m.top,m.z);
      // wyjście przewodów z boku najwyższej części i za wieżę
      const xr=x+m.w,ys=m.top?y0-m.top+92:y0+120,zs=m.z+(m.top?42:40);[['red',0],['blk',26]].forEach(([c,o])=>tube(g,[[xr-6,ys+o,zs],[xr+18,ys+o,zs],[xr+34,ys+16+o,zs-6],[xr+34,ys+52+o,zs-20],[xr+14,ys+84+o,10],[xr-24,ys+92+o,8]],4.4,c));tube(g,[[xr-6,ys+58,zs],[xr+14,ys+58,zs],[xr+24,ys+76,zs-10],[xr+22,ys+112,18],[xr-16,ys+134,8]],2.7,'gy')}});
    if(K.length>1){const x=b.x+m.w-6;bx(g,x,F-m.base-m.h-28,m.kol+12,56,40,'pvc')}return g}
  const col=!!b.col,gp=b.gap??m.gap,L=[...Array(cfg.n)].map((_,k)=>({x:b.x+(col?0:k*(m.w+gp)),y:b.y+(col?k*(m.h+m.vgap):0),n:1}));for(const q of L)put(cfg.bat,q.x,q.y);
  // połączenia: nowe między sobą i najbliższy obecny z najbliższym nowym, gdziekolwiek wiszą
  const E=(pos.ist?.ok?pos.ist.L:[]).map(q=>({x:q.x,y:q.y})),rodz=(q,e)=>Math.abs(q.y-e.y)<70?'rzad':Math.abs(q.y-e.y)>m.h*.9&&Math.abs(q.x-e.x)<m.w+110?'pion':'skos',P=[];for(let k=0;k+1<L.length;k++)P.push([L[k],L[k+1]]);
  {let nb=null;for(const q of E)for(const e of L){const v=Math.hypot(q.x-e.x,q.y-e.y)+({rzad:0,pion:200,skos:500})[rodz(q,e)];if(!nb||v<nb.v)nb={v,p:[q,e]}}if(nb)P.push(nb.p)}
  const pary=P.map(p=>{const t=rodz(...p);return{t,p:p.slice().sort((a,b)=>t==='pion'?a.y-b.y:a.x-b.x)}});
  if(cfg.bat!=='fox'){for(const{t,p:[q,e]}of pary){const A=zlacza(m,q.x,q.y),C=zlacza(m,e.x,e.y);if(t!=='skos')mostek(g,m,A,C,t==='pion');else naroz(g,m,A,C)}return g}
  // FoxESS: prąd z prawego boku, komunikacja z lewego; w przerwach korytko, przy obecnym module skrzynka przyłączeniowa
  const jest=new Set(),dc=(q,X,Y)=>{jest.add(q);[['red',64],['blk',88]].forEach(([c,z],k)=>tube(g,[[q.x+m.w+10,q.y+92,z],[q.x+m.w+30,q.y+93,z],[X-8+k*16,q.y+112,z-22],[X-8+k*16,(q.y+112+Y)/2+4,34],[X-8+k*16,Y,22]],3.6,c))},kom=(q,X,Y)=>tube(g,[[q.x-10,q.y+92,64],[q.x-28,q.y+93,64],[X,q.y+114,42],[X,(q.y+114+Y)/2+4,32],[X,Y,22]],3.2,'blk'),
    konc=q=>[['red',64],['blk',88]].forEach(([c,z],k)=>tube(g,[[q.x+m.w+10,q.y+92,z],[q.x+m.w+28,q.y+93,z],[q.x+m.w+40+k*8,q.y+112,z-22],[q.x+m.w+34+k*8,q.y+142,18],[q.x+m.w-14,q.y+150+k*10,9]],3.6,c)),skrz=(x,y)=>{bx(g,x-75,y,150,170,70,'pvc',0,5);bx(g,x-68,y+7,136,156,8,'wht',70,2)};
  for(const{t,p:[q,e]}of pary){const st=!q.n||!e.n;
    if(t==='rzad'){const x0=q.x+m.w,x1=e.x,y=(q.y+e.y)/2+156;if(x1-x0<70)continue;bx(g,x0+2,y,x1-x0-4,40,40,'pvc');if(q.n)dc(q,x0+50,y+8);if(e.n)kom(e,x1-46,y+8);if(st){const x=(x0+x1)/2;bx(g,x-20,y+38,40,56,38,'pvc');skrz(x,y+92)}}
    else if(t==='pion'){const x=Math.max(q.x,e.x)+m.w+34,y0=q.y+158,y1=e.y+210;bx(g,x,y0,40,y1-y0,40,'pvc');if(q.n)dc(q,x+20,y0+8);if(e.n)dc(e,x+20,e.y+130);if(st)skrz(x+20,(q.y+m.h+e.y)/2-85)}
    else{const x0=q.x+m.w,x1=e.x,a=q.y+156,b=e.y+156,x=(x0+x1)/2;if(x1-x0>70){bx(g,x0+2,a,x-x0+18,40,40,'pvc');bx(g,x-20,Math.min(a,b),40,Math.abs(b-a)+40,40,'pvc');bx(g,x-20,b,x1-x+18,40,40,'pvc');if(q.n)dc(q,x0+46,a+8);if(e.n)kom(e,x1-46,b+8);if(st)skrz(x,(a+b)/2-65)}}}
  for(const q of L)if(!jest.has(q))konc(q);
  return g}
function build(cfg,pos){if(cfg.rozb)return dobuduj(cfg,pos);
  const m=MOD[cfg.bat],R_=m?.typ==='rzad',GAP=pos.bat.gap??m?.gap,col=!!pos.bat.col,mx=k=>col?0:k*(m.w+GAP),my=k=>col?k*(m.h+m.vgap):0,zf=m?.zf,zb=m?.zb,ty_=m?.ty;
  const g=new T3.Group(),I=DIM[cfg.inv],B=batDim(cfg,pos.bat),three=cfg.inv==='inv3',i=pos.inv,b=pos.bat,yb=i.y+I.h,ty=yb+(three?84:76);
  const bf=b.f,G=bf?new T3.Group():g,put=(n,x,y,t=g)=>{const o=lib[n].clone();o.position.copy(V(x,y,0));t.add(o)};
  if(bf){const[a,,c]=bf.n;G.matrixAutoUpdate=false;G.matrix.set(c,0,a,a*bf.d,0,1,0,0,-a,0,c,c*bf.d,0,0,0,1);g.add(G)}
  put(cfg.inv,i.x,i.y);
  if(R_)for(let k=0;k<cfg.n;k++)put(cfg.bat,b.x+mx(k),b.y+my(k),G);else put(cfg.bat,b.x,b.y,G);
  // korytko pod falownikiem i do skrzynki
  let x0=i.x-22,x1=i.x+I.w+22;
  if(pos.box){const N=DIM[cfg.box],q=pos.box,c=q.x+N.w/2;put(cfg.box,q.x,q.y);if(c<x0)x0=c-30;if(c>x1)x1=c+30;
    const bot=q.y+N.h;if(bot<ty-34)for(const dx of N.w>250?[-62,62]:[0])bx(g,c+dx-30,bot-6,60,ty-30-bot+7,45,'pvc');else if(q.y>ty+34)bx(g,c-30,ty+30,60,q.y-ty-26,45,'pvc')}
  // magazyn na innej ścianie: gdzie korytko schodzi z listwy pod falownikiem
  let rt=null;const dol=R_?b.y-95-ty>150&&i.x+I.w/2>b.x-420&&i.x+I.w/2<b.x+B.w+420:b.y+(cfg.bat==='dah'?150:20)-ty>170;
  // moduły obok falownika: korytko dochodzi do tego modułu, którego złącza są najbliżej listwy
  let kk=0;if(col)for(let k=1;k<cfg.n;k++)if(Math.abs(b.y+my(k)-95-ty)<Math.abs(b.y+my(kk)-95-ty))kk=k;const by=b.y+my(kk),obok=R_&&!bf&&!dol&&(b.x+B.w+130<i.x||b.x>i.x+I.w+130)&&(x=>{const N=pos.box&&DIM[cfg.box],q=pos.box;return!q||x+40<q.x||x-40>q.x+N.w||Math.max(ty,by-95)<q.y-20||Math.min(ty,by-95)>q.y+N.h+20})(b.x+B.w/2>i.x+I.w/2?b.x-60:b.x+B.w+60);if(!obok)kk=0;
  if(bf||dol||obok){const par=!bf||bf.n[2]>.95,D=R_,R=cfg.bat==='dah',s=R?1:-1,cx=b.x+B.w/2,side=(R?b.x+B.w:b.x)+s*82,Ye=D?(obok?by:b.y)-95:b.y+(R?150:20);
    if(par){const lo=b.x+80,hi=b.x+B.w-80,x=D?(b.y-95>ty?Math.max(lo,Math.min(hi,Math.max(x0+40,Math.min(x1-40,cx)))):cx>(x0+x1)/2?b.x-60:b.x+B.w+60):side;rt={par,x,Ye};x0=Math.min(x0,x-30);x1=Math.max(x1,x+30)}
    else if(Math.abs(bf.n[0])>.3){const Xc=bf.n[2]*bf.d/bf.n[0],xc=bf.n[2]*Xc+bf.n[0]*bf.d;rt={x:D?(b.y-95>ty?cx:Math.abs(b.x-Xc*1000)<Math.abs(b.x+B.w-Xc*1000)?b.x-60:b.x+B.w+60):side,Xc:Xc*1000,Ye};x0=Math.min(x0,xc*1000);x1=Math.max(x1,xc*1000)}
    else rt={x:D?cx:side,Ye,up:1}}
  bx(g,x0,ty-30,x1-x0,60,46,'pvc');
  // przewody AC, PV
  const ac=three?[240,280,320]:[232,276],az=three?150:135;
  for(const a of ac)tube(g,[[i.x+a,yb+34,az],[i.x+a,yb+58,az+2],[i.x+a+4,yb+78,az-20],[i.x+a+8,yb+88,az-68],[i.x+a+8,ty,48],[i.x+a+8,ty-2,30]],7.2,'wht');
  const px=three?150:28,pz=three?118:150,sx=three?-34:-10;
  ['red','blk'].forEach((c,k)=>tube(g,[[i.x+px+k*20,yb+46,pz],[i.x+px+k*20-2,yb+72,pz+4],[i.x+px+k*20+sx*.5,yb+92,pz-24],[i.x+px+sx+k*16,ty+8,56],[i.x+px+sx+k*16,ty,28]],3,c));
  // przewody bateryjne
  const pz2=three?150:135,p=[i.x+(three?70:80),yb+36,pz2],n=[i.x+(three?112:122),yb+36,pz2],pe=[i.x+(three?205:158),yb+28,three?165:135];
  const down=(q,k)=>[q,[q[0],q[1]+26,q[2]]];
  const clipAt=(x,y,v)=>bx(g,x-(v?26:5),y-(v?5:26),v?52:10,v?10:52,30,'blk',0,1);
  // z falownika do listwy, korytkiem przez uskok albo narożnik, z końca korytka do złączy
  function run(P,N,sd){const Y=rt.Ye,x=rt.x,v=(a,b,z=0,t=G)=>{const lo=Math.min(a,b),h=Math.abs(b-a);if(h>25)bx(t,x-30,lo,60,h,45,'pvc',z)};
    for(const[q,c,o]of[[p,'red',0],[n,'blk',14]])tube(g,[...down(q),[q[0]-4,q[1]+44,q[2]-14],[q[0]-10-o,yb+82,q[2]-60],[q[0]-14-o,ty,48],[q[0]-14-o,ty-2,30]],7.4,c);torus(g,p[0]-3,p[1]+40,pz2-6);tube(g,[pe,[pe[0],pe[1]+40,pe[2]-10],[pe[0]-6,ty-6,60],[pe[0]-6,ty,30]],2.7,'gy');
    if(rt.par){const dz=(bf?.d||0)*1000,top=Math.max(ty+60,Math.min(b.top??b.y,Y)),z0=Math.min(0,dz);if(obok){v(ty,Y);}else{v(ty+20,top-45,0,g);if(Math.abs(dz)>12)bx(g,x-30,top-46,60,46,Math.abs(dz)+45,'pvc',z0);v(top-46,Y)}}
    else if(rt.up)v(Y,Y-600);else{const a=Math.min(rt.Xc,x-30),e=Math.max(rt.Xc,x+30);bx(G,a,ty-30,e-a,60,45,'pvc');v(ty,Y)}
    const dn=Y>(obok?ty:rt.par?Math.min(b.top??b.y,Y)-46:ty)?1:-1,yy=(obok?by:b.y)-(ty_??17);
    if(sd==null)for(const[t,c,o]of[[P,'red',-13],[N,'blk',13]]){const s=x>t[0]?1:-1;tube(G,[[x+o,Y-dn*20,22],[x+o,Y+dn*8,26],[x+o-s*22,(Y+yy)/2-6,64],[t[0]+s*Math.min(120,Math.abs(x-t[0])*.6+50),yy-14,zf-5],[t[0]+s*48,yy,zf],[t[0]+s*10,yy,zf]],7.4,c)}
    else for(const[t,c,o]of[[P,'red',-11],[N,'blk',11]])tube(G,[[x+o,Y-dn*20,22],[x+o,Y+10,30],[x+sd*o,(Y+t[1])/2+14,t[2]*.7],[t[0]+sd*40,t[1]+3,t[2]],[t[0]+sd*20,t[1]+1,t[2]],t],7.4,c)}
  let P0,N0,ap;                                 // złącza na magazynie
  const bl=b.x,br=b.x+B.w,mid=i.x+I.w/2;
  if(R_){
    const M=[...Array(cfg.n)].map((_,k)=>zlacza(m,b.x+mx(k),b.y+my(k))),yy=b.y-ty_;
    for(let k=0;k+1<cfg.n;k++)mostek(G,m,M[k],M[k+1],col);
    if(rt){run(M[kk].p[0],M[col?kk:cfg.n-1].n[0]);return g}
    const last=M[col?0:cfg.n-1],first=M[0],below=b.y>yb+110&&mid>bl-120&&mid<br+120;
    if(below){ // prosto w dół, z luźnym łukiem
      const tp=first.p[0],tn=last.n[0],yo=b.y-46,L=(q,t,dz,c,side)=>{const s=side;tube(g,[...down(q),[q[0]-8*s,q[1]+58,q[2]+22],[q[0]+(t[0]-q[0])*.25,Math.min(yo-30,q[1]+110),q[2]+34],[t[0]+s*140,yo+dz,150],[t[0]+s*86,b.y-20,zf+3],[t[0]+s*48,yy,zf],[t[0]+s*10,yy,zf]],7.4,c)};
      L(p,tp,-6,'red',p[0]>tp[0]?1:-1);L(n,tn,-14,'blk',n[0]>tn[0]?1:-1);torus(g,p[0]-4,p[1]+52,pz2+16);
      tube(g,[pe,[pe[0],pe[1]+46,pe[2]],[pe[0]-40,Math.min(yo-20,pe[1]+110),160],[tp[0]-70,b.y-40,120],[tp[0]-86,b.y-2,108]],2.7,'gy');
    }else{
      const left=(bl+br)/2<mid,s=left?1:-1,xe=left?Math.max(br+34,Math.min(br+70,(pos.box&&pos.box.x+DIM[cfg.box].w<br?i.x:x0)-26)):Math.min(bl-34,Math.max(bl-70,(pos.box&&pos.box.x>bl?i.x+I.w:x1)+26)),yr=ty+52;  // poziomo pod korytkiem, pionem przy magazynie
      if(Math.abs(x0-xe)>60||1){const a=left?xe+30:p[0]-60,e=left?p[0]+60:xe-30;if(e-a>120)bx(g,a,yr-24,e-a,48,40,'pvc')}
      const tp=left?last.p[0]:first.p[0],tn=left?last.n[1]:first.n[1],mk2=(q,t,o,c,zt)=>tube(g,[...down(q),[q[0]-4*s,q[1]+52,q[2]-22],[q[0]-22*s,yr-8,70],[q[0]-40*s,yr+o*.3,34],[q[0]-90*s,yr+o*.3,22]],7.4,c)||tube(g,[[xe+40*s,yr+o*.6,22],[xe+16*s,yr+o*.6,23],[xe+o*.5,yr-22*(yr>b.y?1:-1),25],[xe+o*.5,(yr+b.y)/2,26],[xe+o*.5,b.y+(yr>b.y?34:-60),34],[xe-14*s+o*.5,b.y-8,Math.min(64,zt)],[xe-60*s,yy-2,zt],[t[0]+s*90,yy,zt],[t[0]+s*50,yy,t[2]],[t[0]+s*12,yy,t[2]]],7.4,c);
      mk2(p,tp,-14,'red',114);mk2(n,tn,14,'blk',28);torus(g,p[0]-2,p[1]+34,pz2-4);
      const lo=Math.min(yr,b.y),hi=Math.max(yr,b.y);for(let y=lo+70;y<hi-30;y+=130)clipAt(xe,y,1);
    }
  }else{
    const R=cfg.bat==='dah',s=R?1:-1,xs=R?br:bl;P0=[xs+s*(R?36:16),b.y+(R?215:126),R?116:107];N0=[xs+s*(R?36:16),b.y+(R?315:84),R?116:107];if(rt){run(P0,N0,s);return g}
    [[p,P0,'red',0],[n,N0,'blk',1]].forEach(([q,t,c,k])=>{const xe=xs+s*(66+k*16);let m;
      const out=(q[0]-xe)*s;                    // >0: falownik po stronie złączy
      if(out>-30)m=[[q[0]-s*8,q[1]+60,q[2]+10],[(q[0]+xe)/2+s*20,Math.max(q[1]+96,Math.min(t[1]+120,q[1]+170))+k*16,q[2]-6],[xe+s*10,t[1]+(t[1]>q[1]?-40:90)+k*10,t[2]]];
      else if(b.y>yb+70)m=[[q[0]+s*6,q[1]+56,q[2]-10],[q[0]+s*50,b.y-26-k*12,70],[xs-s*70,b.y-20-k*14,40],[xe,b.y+60+k*20,60+k*14]];
      else m=[[q[0]+s*6,q[1]+60,q[2]-30],[q[0]+(R?-60:60),yb+128+k*18,60],[R?bl-34-k*18:br+34+k*18,yb+60,34],[R?bl-34-k*18:br+34+k*18,b.y+120,32],[R?bl+30:br-30,b.y-26-k*16,34],[xs-s*60,b.y-28-k*16,34],[xe,b.y+40+k*14,60]];
      tube(g,[...down(q),...m,[t[0]+s*26,t[1]+2,t[2]],t],7.6,c)});
    torus(g,p[0]-2,p[1]+44,pz2+4);
    const e=[R?br-90:bl+90,b.y-4,130];if(b.y>yb-300&&(e[0]-pe[0])*s<900)tube(g,[pe,[pe[0],pe[1]+50,pe[2]-10],[(pe[0]+e[0])/2,Math.max(pe[1]+80,Math.min(b.y-60,pe[1]+140)),90],[e[0]-s*20,b.y-50,110],e],2.7,R?'yel':'teal');
  }
  return g;
}

async function group(T,cfg,pos){T3=T;const w=MOD[cfg.bat]?.typ==='wieza';await Promise.all([!cfg.rozb&&cfg.inv,cfg.bat,w&&cfg.bat+'b',w&&MOD[cfg.bat].top&&cfg.bat+'t',!cfg.rozb&&pos.box&&cfg.box].filter(Boolean).map(model));return build(cfg,pos)}
return{group,DIM,MOD,batDim,kolumny,wiezaH,model};
})();
if(typeof module!=='undefined')module.exports=Scena;
