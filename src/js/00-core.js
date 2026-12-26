const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[m]));
const fmt=s=>{s=Math.max(0,Math.floor(s||0));const h=Math.floor(s/3600),m=Math.floor(s%3600/60);return(h?h+":"+String(m).padStart(2,"0"):m)+":"+String(s%60).padStart(2,"0")};
const len=s=>{const m=Math.round((s||0)/60);return m>=60?`${Math.floor(m/60)} sa ${m%60} dk`:`${Math.max(s?1:0,m)} dk`};
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const P=(d,w=20,extra='')=>`<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON={
 play:'<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4.6v14.8a1 1 0 001.5.9l12-7.4a1 1 0 000-1.8l-12-7.4A1 1 0 007 4.6z"/></svg>',
 pause:'<svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor"><rect x="5" y="4" width="5" height="16" rx="1.6"/><rect x="14" y="4" width="5" height="16" rx="1.6"/></svg>',
 rep:P('<path d="M17 2l3 3-3 3M4 11V9a4 4 0 014-4h12M7 22l-3-3 3-3M20 13v2a4 4 0 01-4 4H4"/>',22),
 add:P('<path d="M12 5v14M5 12h14"/>'),
 trash:P('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
 next:P('<path d="M4 7h11M4 12h11M4 17h7M17 14l4 3-4 3"/>'),
 queue:P('<path d="M4 6h16M4 12h16M4 18h9M18 15v6M15 18h6"/>'),
 list:P('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>'),
 star:P('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>'),
 disc:P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>'),
 user:P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>'),
 edit:P('<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>'),
 minus:P('<path d="M5 12h14"/>'),
 shuf:P('<path d="M3 7h3.5c2 0 3.3 1 4.5 3l2 4c1.2 2 2.5 3 4.5 3H21M18 14l3 3-3 3M3 17h3.5c1.3 0 2.3-.4 3.2-1.2M13.3 8.2C14.2 7.4 15.2 7 16.5 7H21M18 4l3 3-3 3"/>'),
 dots:'<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
 grip:'<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
 x:P('<path d="M6 6l12 12M18 6L6 18"/>',18),
 back:P('<path d="M15 5l-7 7 7 7"/>',18),
 sort:P('<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',18),
 note:'<svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor" style="margin:0 auto"><path d="M9 17.5V6.2a1 1 0 01.8-1l9-2A1 1 0 0120 4.2V15.5a3 3 0 11-2-2.8V8.3l-7 1.6v7.6a3 3 0 11-2-2.8z"/></svg>'
};
const LOGO=`<svg class="logo" viewBox="96 64 372 404" aria-hidden="true"><path d="M184.4 84.0L115.6 428.0L185.9 386.6L239.2 120.0ZM210.8 371.9L276.6 333.2L309.9 166.4L258.6 132.8ZM301.5 318.5L360.4 283.8L375.3 209.4L329.4 179.2ZM385.4 269.1L428.0 244.0L394.8 222.2Z" fill="#ff4a6e" transform="translate(20 22)"/><path d="M184.4 84.0L115.6 428.0L185.9 386.6L239.2 120.0ZM210.8 371.9L276.6 333.2L309.9 166.4L258.6 132.8ZM301.5 318.5L360.4 283.8L375.3 209.4L329.4 179.2ZM385.4 269.1L428.0 244.0L394.8 222.2Z" fill="#d8ff3e"/></svg>`;

/* ---------- storage ---------- */
let db=null;
const idb=()=>new Promise(res=>{try{const r=indexedDB.open("tide",2);r.onupgradeneeded=()=>{const d=r.result,has=n=>d.objectStoreNames.contains(n);if(!has("tracks"))d.createObjectStore("tracks",{keyPath:"id"});if(!has("covers"))d.createObjectStore("covers",{keyPath:"k"});if(!has("files"))d.createObjectStore("files",{keyPath:"id"})};r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}});
// One transaction. onabort matters: when the storage is full only "abort" arrives, without it an import would hang forever.
const txOn=(d,st,mode,fn)=>new Promise((res,rej)=>{try{const t=d.transaction(st,mode),r=fn(t.objectStore(st));t.oncomplete=()=>res(r&&r.result);t.onerror=t.onabort=()=>rej(t.error||r&&r.error)}catch(e){rej(e)}});
// iPhone can drop the database connection while the app is in the background. Connect again and repeat the
// transaction once, otherwise everything after that (play counts, new songs) is silently not saved.
let dbRe=null;const reDb=old=>db!==old?Promise.resolve(db):dbRe||(dbRe=idb().then(n=>{dbRe=null;if(n){try{old.close()}catch(e){}db=n;dbg("kayıt bağlantısı yenilendi")}return n}));
async function tx(st,mode,fn){if(!db)return null;const d=db;
 try{return await txOn(d,st,mode,fn)}catch(e){if(!/InvalidState|Unknown/.test(e&&e.name))return null;const n=await reDb(d);if(!n)return null;try{return await txOn(n,st,mode,fn)}catch(e2){return null}}}
const getAll=st=>tx(st,"readonly",s=>s.getAll());
const legacy=new Set(); // tracks whose audio still lives inside the track record (old format), until moved
const put=(st,v)=>{if(st=="tracks"&&v&&"blob" in v&&!legacy.has(v.id)){const{blob,...r}=v;v=r}if(st=="tracks"&&v&&"viz" in v){const{viz,...r}=v;if(viz)saveViz(v.id,viz);v=r}return tx(st,"readwrite",s=>s.put(v))};
const fresh=async b=>b?new Blob([await b.arrayBuffer()],{type:b.type||""}):b;
const readable=async b=>{if(!b)return false;try{await b.slice(0,16).arrayBuffer();return true}catch(e){return false}};
const del=(st,k)=>{const L=Array.isArray(k)?k:[k];if(st=="tracks")dropViz(L);return tx(st,"readwrite",s=>{L.forEach(x=>s.delete(x))})};
// Visualizer data (~75 KB a song) has its own database and is read only for the song on screen. Inside the track
// records it was all loaded at every start: 1000 songs = 73 MB. A separate database needs no version step of "tide".
let vdbP=null,vizC={id:null,v:null,none:false};
const vdb=()=>vdbP||(vdbP=new Promise(res=>{try{const r=indexedDB.open("tide-viz",1);r.onupgradeneeded=()=>r.result.createObjectStore("viz",{keyPath:"id"});r.onsuccess=()=>res(r.result);r.onerror=()=>res(null)}catch(e){res(null)}}));
async function vtx(mode,fn){for(let i=0;i<2;i++){const d=await vdb();if(!d){vdbP=null;return null}try{return await txOn(d,"viz",mode,fn)}catch(e){vdbP=null;try{d.close()}catch(x){}if(!/InvalidState|Unknown/.test(e&&e.name))return null}}return null}
const saveViz=(id,v)=>{if(vizC.id==id)vizC={id,v,none:false};return vtx("readwrite",s=>s.put({id,v}))};
const dropViz=ids=>{if(ids.includes(vizC.id))vizC={id:null,v:null,none:false};return vtx("readwrite",s=>{ids.forEach(i=>s.delete(i))})};
function vizOf(t){if(vizC.id!=t.id){const c=vizC={id:t.id,v:t.viz||null,none:false};if(!c.v)vtx("readonly",s=>s.get(t.id)).then(r=>{if(vizC!==c||c.v)return;if(r&&r.v)c.v=r.v;else{c.none=true;if(t.wave&&npMode=="viz")analyze(t)}})}return vizC.v}
// older versions kept it in the track record: moved over once, a few songs at a time
async function migrateViz(){const L=tracks.filter(t=>t.viz);for(let i=0;i<L.length;i+=20){const p=L.slice(i,i+20);
 if((await vtx("readwrite",s=>{let r;p.forEach(t=>r=s.put({id:t.id,v:t.viz}));return r}))==null)return;
 for(const t of p){delete t.viz;await put("tracks",t)}await new Promise(r=>setTimeout(r,30))}}
// a song whose audio reference went stale: take a new one from the store before calling the file lost
async function reread(t){if(!t||t.path||!db)return false;const f=await tx("files","readonly",s=>s.get(t.id));if(!f||!(await readable(f.blob)))return false;t.blob=f.blob;if(t.lost){delete t.lost;put("tracks",t)}return true}
const DESK=!!window.__TAURI__;if(DESK)document.documentElement.classList.add("desk");
const ls={get(k,d){try{const v=localStorage.getItem("tide."+k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem("tide."+k,JSON.stringify(v))}catch(e){}}};

/* ---------- state ---------- */
let tracks=[],covers={},albums=[],byId={},view=ls.get("view",null),tab="home",lib=ls.get("lib","albums"),libArtist=null;
let favs=new Set(ls.get("favs",[])),favAlb=new Set(ls.get("favAlb",[])),pls=ls.get("pls",[]),sorts=ls.get("sorts",{albums:"recent",songs:"recent",artists:"az"});
let shuffle=ls.get("shuffle",false),repeat=ls.get("repeat",0);
const dayKey=ts=>{const d=new Date(ts);return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")};
let daily=ls.get("daily",null);
let queue=[],qi=-1,cur=null,url=null,npMode="art",np=false,listenSec=ls.get("listenSec",0),sessListen=0,counted=false;
let eq=ls.get("eq",{on:false,g:[0,0,0,0,0,0,0,0,0,0],p:"flat"}),sleepAt=0,sleepEnd=false;
if(!eq.g||eq.g.length!=10){ // older 5-band settings → 10 bands (interpolated on a log-frequency scale)
 const of=[60,230,910,3600,14000],og=(eq.g||[]).concat([0,0,0,0,0]).slice(0,5),nf=[32,64,125,250,500,1000,2000,4000,8000,16000];
 eq.g=nf.map(f=>{const x=Math.log(f);if(x<=Math.log(of[0]))return og[0];if(x>=Math.log(of[4]))return og[4];for(let i=0;i<4;i++){const a=Math.log(of[i]),b=Math.log(of[i+1]);if(x<=b)return Math.round(og[i]+(og[i+1]-og[i])*(x-a)/(b-a))}return 0});
 if(eq.p!="flat")eq.p="custom";ls.set("eq",eq)}
if(eq.norm==null)eq.norm=true;
const CFG0={mode:"album",color:"#1d5bd8",amoled:false,blur:true,anim:true,cols:2,lyr:24,autoplay:true,start:"feed",autolyr:true,autocover:true,albView:"grid",sbAuto:false,feed:null,font:"jakarta",radius:"normal",bg:"grad",analyze:true,smartShuf:true,autometa:true,look:"classic",scale:100,density:"normal",bgMode:"none",bgBlur:24,bgDim:35,side:"full",npLayout:"side",pbLyr:true,pbQ:true,pbEq:true,pbMini:true,tray:true,discord:false,discordId:"",css:"",folders:[],engine:"rust",xfade:"0",writeTags:true};
let cfg={...CFG0,...ls.get("cfg",{})},pins=ls.get("pins",[]),hist=ls.get("hist",[]),srch=ls.get("srch",[]);
const saveCfg=()=>ls.set("cfg",cfg);
/* Windows: playback runs in the Rust engine (gapless, crossfade, EQ). RustAudio looks like an <audio> element to the rest of the app. */
