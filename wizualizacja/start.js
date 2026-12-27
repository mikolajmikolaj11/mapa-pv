/* Wizualizacja montażu w Bazancie. Łączy tę stronę z kartą domu (most.js) i z funkcją na serwerze.
   Musi być wczytany przed silnik.js, scene.js i app.js. Sam moduł (app.js itd.) nie wie nic o Bazancie. */
'use strict';
(()=>{
const WIZ=window.WIZ={pobrano:0};
const P=(()=>{try{return window.parent!==window&&window.parent.WizualizacjaMontazu?.dane||null}catch(e){return null}})();
const el=i=>document.getElementById(i),blad=(code,opis)=>Object.assign(new Error(opis||code),{code,opis});
const b64=b=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=()=>no(r.error);r.readAsDataURL(b)});
const czekaj=ms=>new Promise(r=>setTimeout(r,ms));

/* ---------- odczyt zdjęć: funkcja „wizualizacja” w Supabase ---------- */
const HTTP={401:'session_expired',403:'not_granted',429:'rate_limited',503:'sampling_disabled'};
async function wyslij(body){for(let k=0;;k++){const token=await P.token();if(!token)throw blad('session_expired','Sesja wygasła. Wróć do mapy, zaloguj się i otwórz wizualizację jeszcze raz.');
  try{return await fetch(P.funkcja,{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token,...(P.apikey?{apikey:P.apikey}:{})},body})}
  catch(e){if(k===2)throw blad('sampling_disabled','Nie udało się połączyć z serwerem. Sprawdź internet i kliknij Generuj raport jeszcze raz.');await czekaj(1500*(k+1))}}}
const probka={limits:async()=>({images:{maxCount:4}}),
  async json(z,{images,onText}){
    const r=await wyslij(JSON.stringify({...z,obrazy:await Promise.all(images.map(b64))}));
    if(!r.ok){let d=null;try{d=await r.json()}catch(e){}throw blad(HTTP[r.status]||'serwer_'+r.status,d?.opis)}
    /* odpowiedź przychodzi wierszami JSON: t = kolejny fragment, od_nowa = zacznij tekst od początku, blad, koniec */
    const c=r.body.getReader(),dk=new TextDecoder();let buf='',text='',koniec=0;
    const wiersz=l=>{if(!l)return;const d=JSON.parse(l);if(d.blad)throw blad(d.blad,d.opis);if(d.od_nowa)text='';if(d.t){text+=d.t;onText?.({text})}if(d.koniec)koniec=1};
    try{for(;;){const{done,value}=await c.read();if(done)break;buf+=dk.decode(value,{stream:true});const L=buf.split('\n');buf=L.pop();L.forEach(wiersz)}wiersz(buf)}catch(e){c.cancel().catch(()=>{});throw e.code?e:blad('przerwa','połączenie zostało przerwane')}
    if(!koniec&&!text)throw blad('przerwa','połączenie zostało przerwane');
    const a=text.indexOf('{'),b=text.lastIndexOf('}');try{return JSON.parse(text.slice(a,b+1))}catch(e){throw Object.assign(blad('invalid_json'),{text})}}};

/* ---------- PDF: zwykłe pobranie, a na telefonie także „Wyślij PDF” ---------- */
const pobieranie={async save({filename,data}){const f=new File([data],filename,{type:'application/pdf'}),a=document.createElement('a');a.href=URL.createObjectURL(f);a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000);WIZ.pobrano=1;
  el('wyslij')?.remove();if(navigator.canShare?.({files:[f]})){const b=document.createElement('button');b.type='button';b.id='wyslij';b.textContent='Wyślij PDF';b.onclick=()=>navigator.share({files:[f],title:filename}).catch(()=>{});el('pdf').after(b)}}};

/* ---------- dane z karty domu ---------- */
const szkic=()=>new Promise(ok=>{const r=indexedDB.open('wizualizacja',1);r.onupgradeneeded=()=>r.result.createObjectStore('s');r.onerror=()=>ok();r.onsuccess=()=>{const t=r.result.transaction('s','readwrite');t.objectStore('s').delete('szkic');t.oncomplete=t.onerror=()=>{r.result.close();ok()}}});
/* widok z góry: własna funkcja Bazanta albo ortofotomapa Geoportalu wokół punktu domu (70 m szerokości) */
async function zGory(){if(P.lotnicze)return P.lotnicze();const la=+P.lat,lo=+P.lon;if(!la||!lo)return null;
  const R=6378137,x=R*lo*Math.PI/180,y=R*Math.log(Math.tan(Math.PI/4+la*Math.PI/360)),w=35/Math.cos(la*Math.PI/180),h=w*.75;
  const q=new URLSearchParams({SERVICE:'WMS',REQUEST:'GetMap',VERSION:'1.3.0',LAYERS:'Raster',STYLES:'',CRS:'EPSG:3857',BBOX:[x-w,y-h,x+w,y+h].join(','),WIDTH:1200,HEIGHT:900,FORMAT:'image/jpeg'});
  const r=await fetch((P.wms||'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution')+'?'+q,{signal:AbortSignal.timeout(15000)});const b=await r.blob();return r.ok&&/^image\//.test(b.type)?b:null}
window.claude={use:async n=>n==='sample'?P&&probka:n==='downloads'?pobieranie:null,
  hot:{ready:async start=>{const k=String(P?.klient??P?.adres??''),inny=P&&localStorage.getItem('wiz_klient')!==k;
    /* inny dom niż ostatnio: poprzednie zdjęcia i kwoty znikają */
    if(inny){await szkic();localStorage.setItem('wiz_klient',k)}
    await start(inny?{f:{adres:P.adres||''}}:{});WIZ.gotowe=1;
    if(P&&!WIZ.S.air)try{const b=await zGory();if(b&&!WIZ.S.air)await WIZ.setAir(b)}catch(e){console.warn('widok z góry',e.message||e)}}}};

/* ---------- powrót do mapy ---------- */
WIZ.moznaZamknac=()=>WIZ.S?.busy?confirm('Raport jeszcze się tworzy. Zamknąć wizualizację?'):!el('repSec').hidden&&!WIZ.pobrano?confirm('PDF nie został pobrany. Zamknąć wizualizację?'):true;
addEventListener('DOMContentLoaded',()=>{const w=el('wroc');if(P)w.onclick=()=>window.parent.WizualizacjaMontazu.zamknij();else{w.hidden=true;el('st0').hidden=false}el('go').addEventListener('click',()=>{WIZ.pobrano=0;el('wyslij')?.remove()})});
})();
