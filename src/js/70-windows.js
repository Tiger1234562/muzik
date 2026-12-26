const TA=window.__TAURI__&&window.__TAURI__.core&&window.__TAURI__.event?window.__TAURI__:null;
const baseNm=p=>p.split(/[\\/]/).pop();
let foldBusy=false,foldAgain=false;
async function folderCover(t){
 if(covers[t.ak])return true;
 try{const buf=await TA.core.invoke("read_cover",{path:t.path});const b=buf&&(buf.byteLength||buf.length)?new Blob([buf instanceof ArrayBuffer?buf:new Uint8Array(buf)]):null;if(b&&await setCover(t.ak,b))return true}catch(e){dbg("kapak okunamadı: "+e)}
 return false;
}
function trackFromTag(tg,st,i){
 const{fa,ft}=nameParts(baseNm(st.path).replace(/\.[^.]+$/,""));
 const artist=cleanArtist(tg.artist||fa)||"Unknown Artist",album=tg.album||"",albumArtist=cleanArtist(tg.album_artist||""),title=tg.title||ft;
 return{path:st.path,name:baseNm(st.path),size:st.size,mtime:st.mtime,title,artist,album:album||title,albumArtist,no:tg.track||0,disc:tg.disc||1,year:(tg.year||"").slice(0,4),genre:(tg.genre||"").replace(/^\(\d+\)/,""),
  dur:tg.duration||0,ak:keyFor(album,albumArtist,artist,title),lyr:tg.lyrics||""};
}
async function syncFolders(manualRun){
 if(!TA||!cfg.folders||!cfg.folders.length)return;
 if(foldBusy){foldAgain=true;return}foldBusy=true;
 try{
  const all=new Map(),online=[];
  for(const f of cfg.folders){try{const st=await TA.core.invoke("scan_folder",{path:f});online.push(f);st.forEach(x=>all.set(x.path,x))}catch(e){dbg("klasör bulunamadı: "+f)}}
  const ig=new Set(ls.get("ignored",[])),have=new Map(tracks.filter(t=>t.path).map(t=>[t.path,t]));
  const todo=[...all.values()].filter(st=>!ig.has(st.path)&&(!have.has(st.path)||have.get(st.path).size!=st.size||have.get(st.path).mtime!=st.mtime));
  const under=(p,f)=>p.toLowerCase().startsWith(f.toLowerCase().replace(/[\\/]+$/,"")+(f.includes("/")?"/":"\\"));
  const gone=[...have.values()].filter(t=>!all.has(t.path)&&online.some(f=>under(t.path,f)));
  let added=0,updated=0;
  for(let i=0;i<todo.length;i+=40){
   const part=todo.slice(i,i+40);if(todo.length>20)toast(`Klasör taranıyor ${Math.min(i+40,todo.length)}/${todo.length}`,true);
   const tags=await TA.core.invoke("read_tags",{paths:part.map(x=>x.path)});
   for(let j=0;j<part.length;j++){const st=part[j],tg=tags[j]||{};if(!tg.ok&&!tg.duration)continue;const nt=trackFromTag(tg,st,j),ex=have.get(st.path);
    if(!nt.lyr){try{const r=await fetch(TA.core.convertFileSrc(st.path.replace(/\.[^.]+$/,".lrc")));if(r.ok)nt.lyr=await r.text()}catch(e){}}
    if(ex&&ex.metaFix&&!tg.artist){["title","artist","album","albumArtist","year","genre","no","disc","ak"].forEach(k=>nt[k]=ex[k]);nt.metaFix=1}
    if(ex){const keep={id:ex.id,plays:ex.plays,last:ex.last,added:ex.added,wave:ex.wave,...(ex.viz&&{viz:ex.viz}),rms:ex.rms,peak:ex.peak,lyrSrc:ex.lyrSrc};if(!nt.lyr&&ex.lyr)nt.lyr=ex.lyr;Object.keys(ex).forEach(k=>delete ex[k]);Object.assign(ex,nt,keep);await put("tracks",ex);updated++;if(tg.has_cover)await folderCover(ex)}
    else{const t={id:uid(),...nt,added:Date.now()+i+j,plays:0,last:0};tracks.push(t);byId[t.id]=t;await put("tracks",t);added++;if(tg.has_cover)await folderCover(t)}
   }
   if(i%200==0){build();render()}
  }
  if(gone.length){const set=new Set(gone.map(t=>t.id));for(const t of gone)await del("tracks",t.id);tracks=tracks.filter(t=>!set.has(t.id));
   if(cur&&set.has(cur)){wantPlay=false;userPause=true;au.pause();au.removeAttribute("src");cur=null;if(np)openNP(false);toast("Çalan şarkının dosyası klasörden silindi")}
   qDrop(set)}
  build();render();
  const msg=[added&&`${added} şarkı eklendi`,updated&&`${updated} güncellendi`,gone.length&&`${gone.length} kaldırıldı`].filter(Boolean).join(" · ");
  if(msg)toast("Müzik klasörü: "+msg);else if(manualRun)toast("Klasör güncel");
  if(added&&cfg.autometa)setTimeout(()=>autoMeta(tracks.slice(-added)),1500);
  if(added&&cfg.autocover)(async()=>{for(const a of albums.filter(a=>!covers[a.k]).slice(0,30)){if(await fetchCover(a.k))afterCover(a.k);await new Promise(r=>setTimeout(r,1100))}})();
 }catch(e){dbg("klasör eşitleme hatası: "+e)}
 finally{foldBusy=false;if(foldAgain){foldAgain=false;setTimeout(syncFolders,500)}}
}
function watchFolders(){if(TA)TA.core.invoke("watch_folders",{paths:cfg.folders||[]}).catch(e=>dbg("izleme: "+e))}
async function addFolder(){
 if(!TA)return;let f=null;try{f=await TA.dialog.open({directory:true,multiple:false,title:"Müzik klasörünü seç"})}catch(e){}
 if(!f||typeof f!="string")return;if((cfg.folders||[]).includes(f))return toast("Bu klasör zaten ekli");
 cfg.folders=[...(cfg.folders||[]),f];saveCfg();watchFolders();await syncFolders(true);
}
async function removeFolder(i){
 const f=cfg.folders[i];cfg.folders=cfg.folders.filter((_,j)=>j!=i);saveCfg();watchFolders();
 const low=f.toLowerCase();const ids=tracks.filter(t=>t.path&&t.path.toLowerCase().startsWith(low)&&!cfg.folders.some(o=>t.path.toLowerCase().startsWith(o.toLowerCase()))).map(t=>t.id);
 if(ids.length){const keepIg=ls.get("ignored",[]);await removeIds(ids);ls.set("ignored",keepIg)}
}
// Windows media overlay + Discord
const coverB64={};
async function thumbB64(k){if(coverB64[k]!==undefined)return coverB64[k];const c=covers[k];if(!c||!(c.thumb||c.blob)){return coverB64[k]=null}
 try{const d=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=rej;r.readAsDataURL(c.thumb||c.blob)});return coverB64[k]=String(d).split(",")[1]||null}catch(e){return coverB64[k]=null}}
let medT=0,medKey="";
function nativeMedia(){if(!TA)return;clearTimeout(medT);medT=setTimeout(async()=>{const t=byId[cur];if(!t)return;
  const cover=await thumbB64(t.ak),info={title:t.title||"",artist:t.artist||"",album:t.album||"",duration:au.duration||t.dur||0,position:au.currentTime||0,playing:!au.paused,cover,path:cover?null:(t.path||null)};
  try{await TA.core.invoke("set_media",{info})}catch(e){}presence()},250)}
// Discord shows "Artist - Title" files better split up, and no album line that repeats the title
function presText(t){let title=(t.title||"").trim(),artist=(t.artist||"").trim();const low=x=>x.toLowerCase();
 const m=title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
 if(m&&(!artist||artist==UNK||low(m[1]).includes(low(artist))||low(artist).includes(low(m[1])))){artist=m[1].trim();title=m[2].trim()}
 let album=(t.album||"").trim();if(!album||[low(t.title||""),low(title)].includes(low(album))||/^unknown album$|^bilinmeyen/i.test(album))album="";
 return{title,artist:artist==UNK?"":artist,album}}
// Discord needs a web address for the cover: look the song up on iTunes (song first, then album). Cached per album.
const dArt=ls.get("dart2",{}),dartDown=new Set(); // dartDown: no answer from iTunes, asked again after the next start or when the internet is back
window.addEventListener("online",()=>dartDown.clear());
async function discordImage(t){const c=covers[t.ak];if(c&&c.remote)return c.remote;if(dArt[t.ak]!==undefined)return dArt[t.ak]||(t.ak.startsWith("x:")?ICONURL:await fallbackImage());
 if(dartDown.has(t.ak))return t.ak.startsWith("x:")?ICONURL:fallbackImage();
 const p=presText(t),big=u=>u.replace(/\/\d+x\d+bb\./,"/512x512bb."),low=x=>(x||"").toLowerCase().replace(/[^a-z0-9ğüşöçıİ]+/gi,"");
 let url="",down=false;
 try{const d=await jsonp(`https://itunes.apple.com/search?${new URLSearchParams({term:(p.artist+" "+p.title).trim(),media:"music",entity:"song",limit:"5"})}`);
  const rs=(d&&d.results)||[],hit=rs.find(r=>p.artist&&(low(r.artistName).includes(low(p.artist).slice(0,6))||low(p.artist).includes(low(r.artistName).slice(0,6))))||(p.artist?null:rs[0]);
  if(hit&&hit.artworkUrl100)url=big(hit.artworkUrl100)}catch(e){down=true}
 if(!url&&p.album)try{const d=await jsonp(`https://itunes.apple.com/search?${new URLSearchParams({term:(p.artist+" "+p.album).trim(),media:"music",entity:"album",limit:"1"})}`);
  const u=d&&d.results&&d.results[0]&&d.results[0].artworkUrl100;if(u)url=big(u)}catch(e){down=true}
 if(url||!down){dArt[t.ak]=url;ls.set("dart2",dArt)}else dartDown.add(t.ak);return url||(t.ak.startsWith("x:")?ICONURL:await fallbackImage())}
// chosen in settings: an album of the library whose cover stands in when a song has none on iTunes
async function fallbackImage(){
 if(cfg.dcFallback===undefined){const a=albums.find(a=>/persona\s*3\s*reload/i.test(a.title));cfg.dcFallback=a?a.k:"";saveCfg()}
 const a=cfg.dcFallback&&albOf(cfg.dcFallback);if(!a)return ICONURL;const c=covers[a.k];if(c&&c.remote)return c.remote;
 const key="fb:"+a.k;if(dArt[key]!==undefined)return dArt[key]||ICONURL;if(dartDown.has(key))return ICONURL;let url="",down=false;
 try{const d=await jsonp(`https://itunes.apple.com/search?${new URLSearchParams({term:(a.artist==UNK?"":a.artist)+" "+a.title,media:"music",entity:"album",limit:"1"})}`);
  const u=d&&d.results&&d.results[0]&&d.results[0].artworkUrl100;if(u)url=u.replace(/\/\d+x\d+bb\./,"/512x512bb.")}catch(e){down=true}
 if(!url){const t=byId[a.ids[0]];if(t){const u=await discordImage({...t,ak:"x:"+t.ak});if(u!==ICONURL)url=u}}
 if(url||!down){dArt[key]=url;ls.set("dart2",dArt)}else dartDown.add(key);return url||ICONURL}
const ICONURL="https://tiger1234562.github.io/muzik/icon-512.png";
let presKey="";
// what Discord said last time (shown under the setting)
async function dcState(){if(!/^\d{15,22}$/.test(cfg.discordId||""))return "Application ID gir (15–22 rakam)";if(!byId[cur])return "bir şarkı çal";
 try{return await TA.core.invoke("discord_status")||"bağlanıyor…"}catch(e){return "bu özellik için Oynatıcı'yı güncelle"}}
async function presence(force){
 if(!TA)return;const t=byId[cur];
 if(!cfg.discord||!/^\d{15,22}$/.test(cfg.discordId||"")||!t){if(presKey!=="off"){presKey="off";TA.core.invoke("set_presence",{presence:null}).catch(()=>{})}return}
 const now=Date.now(),start=Math.round((now-(au.currentTime||0)*1000)/1000),dur=au.duration||t.dur||0,playing=!au.paused;
 const key=[t.id,playing,Math.round(start/5)].join("|");if(key==presKey&&!force)return;presKey=key;
 const image=await discordImage(t);
 const pt=presText(t);TA.core.invoke("set_presence",{presence:{client_id:cfg.discordId,title:pt.title,artist:pt.artist,album:pt.album,image,start,end:dur?start+Math.round(dur):0,playing}}).catch(()=>{});
}
if(TA){
 ["play","pause","loadedmetadata","seeked"].forEach(ev=>au.addEventListener(ev,nativeMedia));
 try{TA.event.listen("media-key",e=>{const c=e.payload;if(c=="toggle")toggle();else if(c=="play"){if(au.paused)toggle()}else if(c=="pause"){if(!au.paused)toggle()}else if(c=="next")next();else if(c=="prev")prev(true)});
 TA.event.listen("tray",e=>{const c=e.payload;if(c=="toggle")toggle();else if(c=="next")next();else if(c=="prev")prev(true);else if(c=="mini")miniMode(true)});
 TA.event.listen("folder-changed",()=>syncFolders());}catch(e){dbg("tauri olayları: "+e)}
}
// update notice (at start, then every few hours: the app can stay open in the tray for days)
async function checkUpdate(manualRun){
 if(!TA)return;try{
  const cur=await TA.app.getVersion(),r=await fetch("https://api.github.com/repos/Tiger1234562/muzik/releases/tags/windows");if(!r.ok)throw 0;const d=await r.json();
  const m=(d.name||"").match(/\((\d+\.\d+\.\d+)\)/),latest=m&&m[1];const newer=(a,b)=>{const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<3;i++){if(x[i]!=y[i])return x[i]>y[i]}return false};
  if(latest&&newer(latest,cur)){updInfo={v:latest,url:(d.assets||[]).find(a=>/\.exe$/i.test(a.name))?.browser_download_url||d.html_url};deskSide();if(manualRun)toast("Yeni sürüm var: "+latest)}
  else if(manualRun)toast("Oynatıcı güncel ("+cur+")");
 }catch(e){if(manualRun)toast("Güncelleme kontrol edilemedi")}
}
let updInfo=null,updBusy=false;
async function selfUpdate(){
 if(!updInfo||updBusy)return;updBusy=true;toast("Güncelleme indiriliyor…",true);
 let un=null;try{un=await TA.event.listen("upd",e=>toast(`Güncelleme indiriliyor %${e.payload}`,true))}catch(e){}
 try{await TA.core.invoke("install_update",{url:updInfo.url});toast("Kuruluyor, Oynatıcı birazdan yeniden açılacak",true)}
 catch(e){dbg("güncelleme: "+e);toast("Otomatik güncelleme olmadı, indirme sayfası açılıyor");try{TA.opener.openUrl(updInfo.url)}catch(err){}}
 finally{updBusy=false;un&&un()}
}
// mini player window
let miniPrev=null;
async function miniMode(on){
 if(!TA)return;const W=TA.window.getCurrentWindow(),D=TA.dpi;
 try{
  if(on){if(document.documentElement.classList.contains("minimode"))return;const sf=await W.scaleFactor(),sz=await W.innerSize();miniPrev={w:sz.width/sf,h:sz.height/sf};
   openNP(false);document.documentElement.classList.add("minimode");deskBar();
   await W.setMinSize(new D.LogicalSize(300,100));await W.setDecorations(false);await W.setSize(new D.LogicalSize(380,112));await W.setAlwaysOnTop(true);await W.setResizable(false);
  }else{document.documentElement.classList.remove("minimode");
   await W.setAlwaysOnTop(false);await W.setResizable(true);await W.setDecorations(true);await W.setMinSize(new D.LogicalSize(380,600));await W.setSize(new D.LogicalSize(miniPrev?.w||1200,miniPrev?.h||780));wideCheck();deskBar()}
 }catch(e){dbg("mini: "+e);toast("Mini oynatıcı açılamadı")}
}
/* ---------- sleep mode: hidden / minimized window uses almost nothing ---------- */
let sleeping=false;
function setSleep(on){
 if(!TA||sleeping==on)return;sleeping=on;document.documentElement.classList.toggle("sleeping",on);
 if(ENGINE)TA.core.invoke("player_ctl",{cmd:"tick",value:on?1000:250}).catch(()=>{});
 TA.core.invoke("set_low_memory",{on}).catch(()=>{});
 if(!on){deskBar();if(np)renderPlayer()}
}
if(TA){document.addEventListener("visibilitychange",()=>setSleep(document.hidden));
 try{const W=TA.window.getCurrentWindow();W.onResized(async()=>{try{setSleep(document.hidden||await W.isMinimized())}catch(e){}})}catch(e){}}
/* ---------- volume (works where the system lets a web page change it: Windows, not iPhone) ---------- */
let vol=ls.get("vol",1),muted=ls.get("muted",false);
const VOLI={m:'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h3l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
 l:'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h3l5-4v14l-5-4H4z"/><path d="M15.5 9.5a3.5 3.5 0 010 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
 h:'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M4 9h3l5-4v14l-5-4H4z"/><path d="M15.5 9.5a3.5 3.5 0 010 5M18 7a7 7 0 010 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'};
function applyVol(save){const v=muted?0:vol;try{au.volume=Math.pow(v,2)}catch(e){}
 const pct=Math.round(vol*100),ic=muted||!vol?VOLI.m:vol<.5?VOLI.l:VOLI.h;
 [["pbVol","pbMute"],["npVolR","npMute"]].forEach(([r,m])=>{const el=$(r);if(!el)return;el.value=muted?0:pct;el.style.setProperty("--p",(muted?0:pct)+"%");$(m).innerHTML=ic;$(m).setAttribute("aria-label",muted?"Sesi aç":"Sesi kapat")});
 if(save){ls.set("vol",vol);ls.set("muted",muted)}}
function setVol(v){vol=Math.max(0,Math.min(1,v));muted=false;applyVol(true)}
["pbVol","npVolR"].forEach(id=>{const el=$(id);el.addEventListener("input",()=>setVol(el.value/100));el.addEventListener("wheel",e=>{e.preventDefault();setVol(vol+(e.deltaY<0?.05:-.05))},{passive:false})});
["pbMute","npMute"].forEach(id=>$(id).onclick=()=>{muted=!muted;if(!muted&&!vol)vol=.5;applyVol(true)});
applyVol(false);
/* ---------- desktop wide layout: sidebar + bottom bar ---------- */
const SIDEI={feed:'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.2l9 7.6V20a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1v-9.2z"/></svg>',
 home:'<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="3" y="4" width="4" height="16" rx="1.2"/><rect x="9" y="4" width="4" height="16" rx="1.2"/><path d="M15.2 5.3l3.8-1 3.6 13.6-3.8 1z"/></svg>',
 search:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>',
 pl:'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 6h12M4 12h12M4 18h8"/><circle cx="18" cy="17" r="2.5"/><path d="M20.5 17V7"/></svg>',
 add:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
 set:'<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/></svg>'};
function wideCheck(){const w=DESK&&innerWidth>=820;const h=document.documentElement;if(h.classList.contains("wide")!=w){h.classList.toggle("wide",w);if(w){deskSide();deskBar()}}}
function deskSide(){
 if(!document.documentElement.classList.contains("wide"))return;
 const vw=tab=="coll"&&view?JSON.stringify(view):"";
 $("side").innerHTML=`<div class="brand">${LOGO}<span>Oynatıcı</span></div>
  <button data-sg="feed" class="${tab=="feed"?"on":""}">${SIDEI.feed}Ana sayfa</button>
  <button data-sg="home" class="${tab=="home"?"on":""}">${SIDEI.home}Library</button>
  <button data-sg="search" class="${tab=="search"?"on":""}">${SIDEI.search}Ara</button>
  <h5>Playlistler</h5><div class="pls">${pls.map(p=>`<button data-spl="${esc(p.id)}" class="${vw==JSON.stringify({t:"pl",id:p.id})?"on":""}">${SIDEI.pl}<span>${esc(p.name)}</span></button>`).join("")}
  <button data-snew>${SIDEI.add}<span>Yeni playlist</span></button></div>
  <div class="sp"></div>${updInfo?`<button class="updbar" data-supd>Yeni sürüm ${esc(updInfo.v)} · Güncelle</button>`:""}<button data-sadd>${SIDEI.add}Müzik ekle</button><button data-sset>${SIDEI.set}Ayarlar</button>`;
}
$("side").addEventListener("click",e=>{const g=e.target.closest("[data-sg]");if(g){openNP(false);return go(g.dataset.sg)}
 const p=e.target.closest("[data-spl]");if(p){openNP(false);return openColl({t:"pl",id:p.dataset.spl})}
 if(e.target.closest("[data-supd]")){selfUpdate();return}
 if(e.target.closest("[data-snew]"))return newPlaylist();if(e.target.closest("[data-sadd]"))return pick();if(e.target.closest("[data-sset]"))return settings()});
let pbSeeking=false;
function deskBar(){
 const mini=document.documentElement.classList.contains("minimode");
 if(mini){const t=byId[cur],al=t&&albOf(t.ak);if(t){const mk=t.ak+(covers[t.ak]?.url||"");if($("mmArt").dataset.k!=mk){$("mmArt").dataset.k=mk;$("mmArt").innerHTML=art(al)}$("mmT").textContent=t.title;$("mmA").textContent=t.artist}
  $("mmPlay").innerHTML=au.paused?ICON.play:ICON.pause;if(!$("mmPrev").innerHTML){$("mmPrev").innerHTML=$("npPrev").innerHTML;$("mmNext").innerHTML=$("npNext").innerHTML}deskTime();return}
 if(!document.documentElement.classList.contains("wide"))return;
 const t=byId[cur],al=t&&albOf(t.ak);
 if(t){const mk=t.ak+(covers[t.ak]?.url||"");if($("pbArt").dataset.k!=mk){$("pbArt").dataset.k=mk;$("pbArt").innerHTML=art(al)}$("pbT").textContent=t.title;$("pbA").textContent=t.artist}
 $("pbPlay").innerHTML=au.paused?ICON.play:ICON.pause;$("pbPlay").setAttribute("aria-label",au.paused?"Çal":"Duraklat");
 if(!$("pbPrev").innerHTML){$("pbPrev").innerHTML=$("npPrev").innerHTML;$("pbNext").innerHTML=$("npNext").innerHTML;$("pbLyr").innerHTML=$("bLyr").innerHTML;$("pbQ").innerHTML=$("bQ").innerHTML;$("pbEq").innerHTML=$("bEq").innerHTML}
 $("pbShuf").innerHTML=$("npShuf").innerHTML;$("pbShuf").classList.toggle("dim",!shuffle);$("pbRep").innerHTML=$("npRep").innerHTML;$("pbRep").classList.toggle("dim",!repeat);
 $("pbLyr").classList.toggle("on",np&&npMode=="lyr");$("pbQ").classList.toggle("on",np&&npMode=="q");$("pbEq").classList.toggle("on",!!eq.on);
 deskTime();
}
function deskTime(){if(document.documentElement.classList.contains("minimode")){const d=au.duration||0;$("mmBar").style.width=(d?au.currentTime/d*100:0)+"%";return}if(pbSeeking||!document.documentElement.classList.contains("wide"))return;const d=au.duration||byId[cur]?.dur||0,c=au.getAttribute("src")?au.currentTime:resumeAt,p=d?c/d:0;
 $("pbSeek").value=Math.round(p*1000);$("pbSeek").style.setProperty("--p",p*100+"%");$("pbCur").textContent=fmt(c);$("pbDur").textContent=fmt(d)}
$("pbL").onclick=()=>{if(cur)openNP(!np)};$("pbMini").onclick=()=>miniMode(true);$("mmEx").onclick=()=>miniMode(false);
$("mmPlay").onclick=()=>toggle();$("mmPrev").onclick=()=>prev(true);$("mmNext").onclick=()=>next();$("pbPlay").onclick=()=>toggle();$("pbPrev").onclick=()=>prev();$("pbNext").onclick=()=>next();
$("pbShuf").onclick=()=>$("npShuf").click();$("pbRep").onclick=()=>$("npRep").click();$("pbEq").onclick=()=>eqPanel();
const pbMode=m=>{if(!cur)return;if(np&&npMode==m){npMode="art";openNP(false)}else{npMode=m;if(!np)openNP(true)}renderPlayer()};
$("pbLyr").onclick=()=>pbMode("lyr");$("pbQ").onclick=()=>pbMode("q");
$("pbSeek").addEventListener("input",()=>{pbSeeking=true;const d=au.duration||0;$("pbSeek").style.setProperty("--p",$("pbSeek").value/10+"%");$("pbCur").textContent=fmt($("pbSeek").value/1000*d)});
$("pbSeek").addEventListener("change",()=>{const d=au.duration||0;if(d)seekTo($("pbSeek").value/1000*d);pbSeeking=false;deskTime()});
au.addEventListener("timeupdate",deskTime);
window.addEventListener("resize",wideCheck);wideCheck();
/* ---------- desktop (Windows app): drag & drop, keyboard ---------- */
const isFileDrag=e=>e.dataTransfer&&[...(e.dataTransfer.types||[])].includes("Files");
document.addEventListener("dragover",e=>{if(isFileDrag(e)){e.preventDefault();document.documentElement.classList.add("dropping")}});
document.addEventListener("dragleave",e=>{if(!e.relatedTarget)document.documentElement.classList.remove("dropping")});
document.addEventListener("drop",e=>{if(!isFileDrag(e))return;e.preventDefault();document.documentElement.classList.remove("dropping");const f=e.dataTransfer.files;if(f&&f.length)addFiles(f)});
