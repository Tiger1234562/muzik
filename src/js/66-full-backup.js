/* ---------- full backup: songs, covers, playlists and stats in ordinary .zip files ----------
   - Songs are stored uncompressed, so the zip only points at the saved files: nothing big has to fit into memory.
   - Big libraries are split into parts. Every part carries all playlists/stats, so the parts can be
     restored in any order, together or one by one. Restoring adds to what is there, it never deletes. */
const FB={part:500*1048576,name:"oynatici.json"};
const CRCT=(()=>{const T=[new Uint32Array(256)];for(let n=0;n<256;n++){let c=n;for(let k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;T[0][n]=c>>>0}
 for(let t=1;t<4;t++){T[t]=new Uint32Array(256);for(let n=0;n<256;n++)T[t][n]=(T[0][T[t-1][n]&255]^(T[t-1][n]>>>8))>>>0}return T})();
function crcAdd(c,b){const[a0,a1,a2,a3]=CRCT;let i=0;for(const e=b.length-3;i<e;i+=4){c^=b[i]|b[i+1]<<8|b[i+2]<<16|b[i+3]<<24;c=a3[c&255]^a2[c>>>8&255]^a1[c>>>16&255]^a0[c>>>24]}for(;i<b.length;i++)c=a0[(c^b[i])&255]^(c>>>8);return c}
const crcOf=b=>(crcAdd(-1,b)^-1)>>>0;
async function crcBlob(blob,tick){let c=-1;for(let p=0;p<blob.size;p+=4194304){const b=new Uint8Array(await blob.slice(p,p+4194304).arrayBuffer());c=crcAdd(c,b);tick&&tick(b.length)}return(c^-1)>>>0}
// entries: [{name,blob}] → {zip,lost:[names that could not be read]}
async function zipMake(entries,tick){
 const enc=new TextEncoder(),parts=[],dir=[],lost=[];let off=0;const d=new Date(),dt=((d.getFullYear()-1980)<<9|(d.getMonth()+1)<<5|d.getDate())<<16|d.getHours()<<11|d.getMinutes()<<5|d.getSeconds()>>1;
 for(const e of entries){let crc;try{crc=await crcBlob(e.blob,tick)}catch(x){lost.push(e.name);continue}
  const nm=enc.encode(e.name),h=new DataView(new ArrayBuffer(30)),c=new DataView(new ArrayBuffer(46)),n=e.blob.size;
  h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x800,true);h.setUint32(10,dt,true);h.setUint32(14,crc,true);h.setUint32(18,n,true);h.setUint32(22,n,true);h.setUint16(26,nm.length,true);
  c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x800,true);c.setUint32(12,dt,true);c.setUint32(16,crc,true);c.setUint32(20,n,true);c.setUint32(24,n,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
  parts.push(h.buffer,nm,e.blob);dir.push(c.buffer,nm);off+=30+nm.length+n}
 const ds=dir.reduce((s,x)=>s+x.byteLength,0),e=new DataView(new ArrayBuffer(22));e.setUint32(0,0x06054b50,true);e.setUint16(8,dir.length/2,true);e.setUint16(10,dir.length/2,true);e.setUint32(12,ds,true);e.setUint32(16,off,true);
 return{zip:new Blob([...parts,...dir,e.buffer],{type:"application/zip"}),lost}
}
async function zipOpen(file){
 const tl=Math.min(file.size,65557),t=new DataView(await file.slice(file.size-tl).arrayBuffer());let p=tl-22;while(p>=0&&t.getUint32(p,true)!=0x06054b50)p--;if(p<0)throw new Error("zip değil");
 const n=t.getUint16(p+10,true),ds=t.getUint32(p+12,true),at=t.getUint32(p+16,true),D=new DataView(await file.slice(at,at+ds).arrayBuffer()),dec=new TextDecoder(),M=new Map();let q=0;
 for(let i=0;i<n;i++){if(q+46>D.byteLength||D.getUint32(q,true)!=0x02014b50)throw new Error("zip bozuk");const l=D.getUint16(q+28,true);
  M.set(dec.decode(new Uint8Array(D.buffer,q+46,l)),{how:D.getUint16(q+10,true),crc:D.getUint32(q+16,true),size:D.getUint32(q+20,true),off:D.getUint32(q+42,true)});q+=46+l+D.getUint16(q+30,true)+D.getUint16(q+32,true)}
 return{names:[...M.keys()],async read(name){const e=M.get(name);if(!e)return null;const h=new DataView(await file.slice(e.off,e.off+30).arrayBuffer()),s=e.off+30+h.getUint16(26,true)+h.getUint16(28,true);let b=file.slice(s,s+e.size);
  if(e.how==8)b=await new Response(b.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();else if(e.how)return null;
  const buf=await b.arrayBuffer();return crcOf(new Uint8Array(buf))==e.crc?buf:null}}
}
const mb=n=>n>=1073741824?(n/1073741824).toFixed(1).replace(".",",")+" GB":Math.max(1,Math.round(n/1048576))+" MB";
const extOf=t=>(t.name.match(/\.([^.]+)$/)||[,"mp3"])[1].toLowerCase();
const hasFile=t=>!!t.blob&&!t.lost&&!t.path;
function fbPlan(){ // songs per part
 const P=[];let c=null;for(const t of tracks.filter(hasFile)){if(!c||c.size+t.blob.size>FB.part&&c.ts.length){c={ts:[],size:0};P.push(c)}c.ts.push(t);c.size+=t.blob.size}return P}
async function fbPart(P,i,tick){
 const E=[],used=new Set(),cv=[],seen=new Set(),songs=[],idx=new Map(tracks.map((t,k)=>[t.id,k]));
 const nm=(dir,s,x)=>{s=String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").replace(/^\.+/,"").trim().slice(0,110)||"dosya";let n=`${dir}/${s}.${x}`,k=2;while(used.has(n.toLowerCase()))n=`${dir}/${s} (${k++}).${x}`;used.add(n.toLowerCase());return n};
 const ks=[];P[i].ts.forEach(t=>ks.push(t.ak,"mv:"+t.ak));
 if(!i){const later=new Set(P.slice(1).flatMap(p=>p.ts.flatMap(t=>[t.ak,"mv:"+t.ak])));Object.keys(covers).forEach(k=>{if(!later.has(k))ks.push(k)})}
 else{const before=new Set(P.slice(0,i).flatMap(p=>p.ts.map(t=>t.ak)));for(let j=ks.length;j--;)if(before.has(ks[j].replace(/^mv:/,"")))ks.splice(j,1)}
 for(const k of ks){const c=covers[k];if(!c||seen.has(k))continue;seen.add(k);const o={k,s:c.s,video:c.video,remote:c.remote};
  if(c.blob){o.type=c.blob.type;o.f=nm("Kapaklar",(albOf(k)?.title||k.replace(/\u0001/g," ")),(c.blob.type.split("/")[1]||"jpg").replace("jpeg","jpg").replace(/[^a-z0-9]/g,""));E.push({name:o.f,blob:c.blob});if(c.thumb){o.t=nm("Kapaklar/kucuk",String(cv.length),"jpg");E.push({name:o.t,blob:c.thumb})}}
  cv.push(o)}
 for(const t of P[i].ts){const f=nm("Sarkilar",t.artist+" - "+t.title,extOf(t));songs.push([idx.get(t.id),f]);E.push({name:f,blob:t.blob})}
 const list=tracks.map(t=>{const{blob,path,wave,viz,rms,peak,lost,...r}=t;return r});
 const m={...backupData(),v:2,full:true,part:i+1,of:P.length,tracks:list,songs,covers:cv};
 const r=await zipMake([{name:FB.name,blob:new Blob([JSON.stringify(m)],{type:"application/json"})},...E],tick);
 const day=new Date().toLocaleDateString("sv");return{file:new File([r.zip],`oynatici-tam-yedek-${day}${P.length>1?`-${i+1}of${P.length}`:""}.zip`,{type:"application/zip"}),lost:r.lost.length}
}
async function saveBig(file){
 if(navigator.canShare&&navigator.canShare({files:[file]}))try{await navigator.share({files:[file]});return true}catch(e){if(e&&e.name=="AbortError")return false}
 download(file,file.name);return true}
let fbRun=0;
function fullBackup(){
 const P=fbPlan(),n=P.reduce((s,p)=>s+p.ts.length,0);if(!n)return toast("Yedeklenecek şarkı yok");
 const run=++fbRun,total=P.reduce((s,p)=>s+p.size,0),st=P.map(()=>"wait");let ready=null,cur0=-1,wl=null,lost=0;
 const html=()=>{const done=st.filter(x=>x=="ok").length;return`<h3>Tam yedek</h3><p class="hint" style="margin-top:0">${n} şarkı · ${mb(total)}${P.length>1?` · ${P.length} parça`:""}. Şarkılar, kapaklar, playlistler, favoriler, istatistikler ve ayarlar.</p>
  <div class="res glass" style="max-height:38vh;overflow:auto">${P.map((p,i)=>`<div class="fbr2"><span><strong>${P.length>1?`Parça ${i+1}`:"Yedek"}</strong><small>${p.ts.length} şarkı · ${mb(p.size)}</small></span>${st[i]=="ok"?"<em>✓ kaydedildi</em>":st[i]=="prep"?`<em id="fbP">hazırlanıyor…</em>`:st[i]=="ready"?`<button class="ok" data-fbs>Kaydet</button>`:`<em>sırada</em>`}</div>`).join("")}</div>
  <p class="hint">${done==P.length?`Bitti. ${P.length>1?"Parçaların hepsini sakla, geri yüklerken birlikte seç.":"Dosyayı güvenli bir yerde sakla."}`:`“Kaydet”e dokununca <b>Dosyalar'a Kaydet</b>'i seç; iCloud Drive ya da bilgisayar en güvenlisi. Bu ekran açık kalsın.`}${lost?` ${lost} dosya okunamadı ve yedeğe girmedi.`:""}</p>
  <div class="dlgb"><button class="${done==P.length?"ok":"glass"}" data-close>${done==P.length?"Tamam":"Kapat"}</button></div>`};
 dialog(html(),box=>{
  const alive=()=>box.isConnected&&run==fbRun,free=()=>{try{wl&&wl.release()}catch(x){}wl=null},wt=setInterval(()=>{if(!alive()){clearInterval(wt);free()}},2000), // closed half way: let the screen sleep again
   draw=()=>{if(alive()){const l=box.querySelector(".res"),y=l?l.scrollTop:0;box.innerHTML=html();box.querySelector(".res").scrollTop=y}};
  const prep=async i=>{cur0=i;ready=null;st[i]="prep";draw();try{wl=wl||await navigator.wakeLock?.request("screen")}catch(e){}
   let got=0,at=0;try{const r=await fbPart(P,i,b=>{got+=b;if(Date.now()-at>200){at=Date.now();const e=box.querySelector("#fbP");if(e)e.textContent="hazırlanıyor %"+Math.min(99,Math.round(got/P[i].size*100))}});if(!alive())return;ready=r.file;lost+=r.lost;st[i]="ready";draw()}
   catch(e){dbg("tam yedek: "+(e&&e.message));if(alive()){closeDlg();toast("Yedek hazırlanamadı. Telefonda yer açıp tekrar dene")}}};
  box.addEventListener("click",async e=>{const b=e.target.closest("[data-fbs]");if(!b||!ready)return;b.disabled=true;const ok=await saveBig(ready);if(!alive())return;if(!ok){b.disabled=false;return}
   st[cur0]="ok";ready=null;if(cur0+1<P.length)prep(cur0+1);else{ls.set("fullBk",{t:Date.now(),n});free();draw()}});
  prep(0)});
}
const fullInfo=()=>{const b=ls.get("fullBk",null);if(!b)return"Henüz tam yedek almadın.";const nw=tracks.filter(t=>hasFile(t)&&t.added>b.t).length;return`Son tam yedek: ${new Date(b.t).toLocaleDateString("tr",{day:"numeric",month:"long",year:"numeric"})} · ${b.n} şarkı${nw?` · o günden beri ${nw} yeni şarkı`:""}.`};
/* --- restore --- */
let fbBusy=false;
async function restoreZips(files){
 if(fbBusy)return;fbBusy=true;try{await restoreZips0(files)}catch(e){dbg("geri yükleme: "+(e&&e.message));build();render();toast("Geri yükleme yarıda kaldı, tekrar dene. Eklenenler yerinde")}finally{fbBusy=false}}
async function restoreZips0(files){
 const empty=!tracks.length,Z=[];for(const f of files){try{const z=await zipOpen(f),b=await z.read(FB.name),m=b&&JSON.parse(new TextDecoder().decode(b));if(m&&m.app=="tide"&&m.full)Z.push({z,m})}catch(e){dbg("zip: "+e.message)}}
 if(!Z.length)return toast("Bu dosyada Oynatıcı yedeği yok ya da dosya bozuk");
 const all=Z.reduce((s,x)=>s+x.m.songs.length,0);let i=0,add=0,back=0,had=0,bad=0,full=false;
 const byKey=new Map(tracks.map(t=>[tkey(t),t])),ids=new Set(tracks.map(t=>t.id));
 out:for(const{z,m}of Z){
  for(const c of m.covers||[]){if(covers[c.k])continue;const o={k:c.k,s:c.s};if(c.video)o.video=c.video;
   if(c.f){const b=await z.read(c.f);if(!b)continue;o.blob=new Blob([b],{type:c.type||"image/jpeg"});const t=c.t&&await z.read(c.t);if(t)o.thumb=new Blob([t],{type:"image/jpeg"})}else if(c.remote)o.remote=c.remote;else continue;
   if(db&&(await put("covers",o))==null){full=true;break out}covers[c.k]={...o,url:o.remote||URL.createObjectURL(o.blob),turl:o.thumb?URL.createObjectURL(o.thumb):null}}
  for(const[k,f]of m.songs){toast(`Geri yükleniyor ${++i}/${all}`,true);const r=m.tracks[k];if(!r)continue;const ex=byKey.get(tkey(r));
   if(ex&&(ex.path||!ex.lost&&await readable(ex.blob))){had++;continue}
   const b=await z.read(f);if(!b){bad++;continue}const t=ex||{...r,id:ids.has(r.id)?uid():r.id};t.blob=new Blob([b],{type:mimeOf(t)});delete t.lost;
   if(db&&(await put("files",{id:t.id,blob:t.blob}))==null||db&&(await put("tracks",t))==null){if(!ex)await del("files",t.id);full=true;break out}
   if(ex){legacy.delete(ex.id);mem.delete(ex.id);back++}else{tracks.push(t);ids.add(t.id);byKey.set(tkey(t),t);add++}
   if(add==1||add&&add%25==0){build();render()}}}
 await mergeBackup(Z[Z.length-1].m,byKey,empty);
 tracks.sort((a,b)=>a.added-b.added);mixCache=null;build();applyCfg();go("home");
 const of=Z[0].m.of,miss=of-new Set(Z.map(x=>x.m.part)).size;
 toast([full&&"Depolama doldu, kalanı eklenemedi",add&&`${add} şarkı geri geldi`,back&&`${back} kayıp dosya onarıldı`,had&&`${had} zaten vardı`,bad&&`${bad} dosya bozuk`,!full&&miss>0&&`${miss} parça daha var`].filter(Boolean).join(" · ")||"Yedek yüklendi",false);
}
async function mergeBackup(d,byKey,empty){ // union of both sides; settings only when the library was empty
 const id=k=>byKey.get(k)?.id,ids=l=>(l||[]).map(id).filter(Boolean);
 for(const r of d.tracks||[]){const t=byKey.get(tkey(r));if(!t)continue;const p=Math.max(t.plays||0,r.plays||0),l=Math.max(t.last||0,r.last||0);if(p!=(t.plays||0)||l!=(t.last||0)||!t.lyr&&r.lyr){t.plays=p;t.last=l;if(!t.lyr&&r.lyr){t.lyr=r.lyr;t.lyrSrc=r.lyrSrc}await put("tracks",t)}}
 ids(d.favs).forEach(i=>favs.add(i));(d.favAlb||[]).forEach(k=>favAlb.add(k));saveFavs();
 for(const p of d.pls||[]){const l=ids(p.ids),ex=pls.find(x=>x.id==p.id);if(ex)ex.ids=[...l,...ex.ids.filter(i=>!l.includes(i))];else pls.push({...p,ids:l})}savePls();
 const hk=new Set(hist.map(h=>h[0]+h[1]));(d.hist||[]).forEach(([k,ts])=>{const i=id(k);if(i&&!hk.has(i+ts))hist.push([i,ts])});hist=hist.sort((a,b)=>a[1]-b[1]).slice(-HISTMAX);ls.set("hist",hist);
 listenSec=Math.max(listenSec+sessListen,d.listenSec||0);sessListen=0;ls.set("listenSec",listenSec);
 if(!daily)initDaily();for(const k in d.daily||{})daily[k]=Math.max(daily[k]||0,d.daily[k]);ls.set("daily",daily);
 (d.pins||[]).forEach(v=>{if(!isPinned(v))pins.push(v)});ls.set("pins",pins);
 if(empty){if(d.cfg)cfg={...CFG0,...d.cfg,folders:cfg.folders||[]};if(d.eq){eq=d.eq;ls.set("eq",eq)}if(d.sorts){sorts=d.sorts;ls.set("sorts",sorts)}saveCfg()}
}
$("jsonFile").onchange=e=>{const f=[...e.target.files];e.target.value="";if(!f.length)return;const z=f.filter(x=>/\.zip$/i.test(x.name)||/zip/.test(x.type));if(z.length){closeDlg();restoreZips(z)}else importData(f[0])};
document.addEventListener("click",e=>{if(e.target.closest("[data-restore]"))$("jsonFile").click()});

