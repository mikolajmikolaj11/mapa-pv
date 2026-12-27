/* Bazant → Wizualizacja montażu. Jedyny plik, który wczytuje główna aplikacja; reszta modułu ładuje się dopiero po otwarciu.
   WizualizacjaMontazu.otworz({
     klient,        // stały identyfikator domu (np. id pinezki): przy innym domu formularz zaczyna się od nowa
     adres,         // tekst do pola „Adres nieruchomości”
     lat, lon,      // punkt domu; z niego widok z góry (ortofotomapa Geoportalu)
     lotnicze,      // opcjonalnie zamiast tego: async () => Blob ze zdjęciem z góry wyśrodkowanym na domu
     funkcja,       // adres funkcji: <adres Supabase>/functions/v1/wizualizacja
     apikey,        // publiczny klucz Supabase z config.js
     token,         // async () => aktualny access_token zalogowanej osoby
     naZamkniecie,  // opcjonalnie: wywołane po powrocie do mapy
     historia       // false, gdy Bazant sam obsługuje przycisk Wstecz
   }) */
(()=>{'use strict';
const WERSJA='202612271124',baza=new URL('.',document.currentScript.src).href;let okno=null,suwak='',hist=false;
const mozna=()=>{try{return okno.contentWindow.WIZ?.moznaZamknac?.()??true}catch(e){return true}};
const usun=()=>{const d=W.dane;okno.remove();okno=null;W.dane=null;document.body.style.overflow=suwak;removeEventListener('popstate',wstecz);try{d.naZamkniecie?.()}catch(e){console.error(e)}};
const wstecz=()=>{if(!okno)return;if(mozna()){hist=false;usun()}else history.pushState({wizualizacja:1},'')};
const W=window.WizualizacjaMontazu={wersja:WERSJA,dane:null,otwarta:()=>!!okno,
  otworz(d){if(okno)return;if(!d||!d.funkcja||typeof d.token!=='function')throw new Error('WizualizacjaMontazu.otworz: potrzebne są funkcja i token');
    W.dane=d;okno=document.createElement('iframe');okno.src=baza+'index.html?v='+WERSJA;okno.title='Wizualizacja montażu';okno.style.cssText='position:fixed;inset:0;width:100%;height:100%;border:0;margin:0;z-index:2147483000;background:#fff';
    suwak=document.body.style.overflow;document.body.style.overflow='hidden';document.body.append(okno);okno.addEventListener('load',()=>okno?.focus());
    hist=d.historia!==false;if(hist){history.pushState({wizualizacja:1},'');addEventListener('popstate',wstecz)}},
  zamknij(){if(!okno||!mozna())return false;const h=hist;hist=false;usun();if(h)history.back();return true},
  /* przy wylogowaniu: usuwa z urządzenia zdjęcia i formularz ostatniego klienta */
  wyczysc(){localStorage.removeItem('wiz_klient');return new Promise(ok=>{const r=indexedDB.deleteDatabase('wizualizacja');r.onsuccess=r.onerror=r.onblocked=()=>ok()})}};
})();
