function theme(s){
 if(cfg.mode=="fixed")s=scheme(...rgb2hsl(...unhex(cfg.color)));
 s=s||{c:"#1d5bd8",d:"#0a2466",dark:false,ai:"#1d5bd8"};const r=document.documentElement.style,dk=s.dark;
 r.setProperty("--c",s.c);r.setProperty("--d",s.d);
 r.setProperty("--ink",dk?"#141414":"#fff");r.setProperty("--acc",dk?"#141414":"#fff");r.setProperty("--acc-ink",dk?"#fff":s.ai);
 r.setProperty("--soft",dk?"rgba(20,20,20,.66)":"rgba(255,255,255,.74)");
 r.setProperty("--glass",dk?"rgba(255,255,255,.34)":"rgba(255,255,255,.16)");
 r.setProperty("--line",dk?"rgba(255,255,255,.6)":"rgba(255,255,255,.28)");
 r.setProperty("--sheet",dk?`color-mix(in srgb,${s.c} 45%,#fff)`:s.d);
 r.colorScheme=dk?"light":"dark";setTimeout(readColors,0);
 if(cfg.amoled){r.setProperty("--c","#000");r.setProperty("--d","#000");r.setProperty("--sheet","#161616");r.setProperty("--ink","#fff");r.setProperty("--soft","rgba(255,255,255,.66)");
  r.setProperty("--glass","rgba(255,255,255,.09)");r.setProperty("--line","rgba(255,255,255,.16)");r.setProperty("--acc",s.c);r.setProperty("--acc-ink",dk?"#141414":"#fff");r.colorScheme="dark"}
 document.querySelector('meta[name=theme-color]').setAttribute("content",cfg.amoled?"#000":s.c);
}

/* ---------- online: lyrics & covers ---------- */
const norm=x=>String(x||"").toLowerCase().replace(/ı/g,"i").normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/\(.*?\)|\[.*?\]/g,"").replace(/feat\..*$/,"").replace(/[^\p{L}\p{N}\p{M}]+/gu," ").trim();
const near=(a,b)=>{a=norm(a);b=norm(b);return!!a&&!!b&&(a==b||a.includes(b)||b.includes(a))};
const online=()=>navigator.onLine!==false;
const tfetch=(u,o={})=>fetch(u,{...o,signal:AbortSignal.timeout?AbortSignal.timeout(9000):undefined});
const lyrBusy=new Set(),netFail=new Set();window.addEventListener("online",()=>netFail.clear());
// "not found" is only written down when the server really answered; a busy or unreachable server is asked again at the next start
const okJson=async r=>{if(r.ok)return r.json();if(r.status==404||r.status==400)return null;throw new Error("http "+r.status)};
const LYRV=Date.UTC(2026,11,22,12);
async function fetchLyrics(t,force){
 if(!t||t.lyr||!online()||lyrBusy.has(t.id))return!!(t&&t.lyr);
 if(!force&&(netFail.has(t.id)||t.lyrMiss&&t.lyrMiss>LYRV&&Date.now()-t.lyrMiss<7*864e5))return false;
 lyrBusy.add(t.id);
 try{
  const base="https://lrclib.net/api/",q=new URLSearchParams({track_name:t.title,artist_name:t.artist});
  if(t.album&&t.album!=t.title)q.set("album_name",t.album);if(t.dur)q.set("duration",Math.round(t.dur));
  let j=null,down=false;try{j=await okJson(await tfetch(base+"get?"+q))}catch(e){down=true}
  const A=cleanArtist(t.artist),T=cleanTitle(t.title),has=x=>x&&(x.syncedLyrics||x.plainLyrics),pick=arr=>arr.find(x=>x.syncedLyrics)||arr.find(x=>x.plainLyrics)||null;
  const durOk=(x,tol)=>!t.dur||!x.duration||Math.abs(x.duration-t.dur)<tol;
  if(!has(j)){
   const arr=await okJson(await tfetch(base+"search?"+new URLSearchParams({track_name:T,artist_name:A})));
   j=pick((arr||[]).filter(x=>near(x.artistName,A)&&near(x.trackName,T)&&durOk(x,4)));
  }
  if(!has(j)){ // free-text search: artist names often differ (feat., romanized names, "- Topic"); trust title + duration
   const arr=await okJson(await tfetch(base+"search?"+new URLSearchParams({q:T+" "+A})))||[];
   j=pick(arr.filter(x=>near(x.trackName,T)&&durOk(x,4)&&(near(x.artistName,A)||durOk(x,2))));
   if(!has(j)){const a2=await okJson(await tfetch(base+"search?"+new URLSearchParams({q:T})));j=pick((a2||[]).filter(x=>near(x.trackName,T)&&t.dur&&x.duration&&Math.abs(x.duration-t.dur)<2&&(near(x.artistName,A)||norm(x.trackName)==norm(T))))}
  }
  const ly=j&&(j.syncedLyrics||j.plainLyrics);
  if(ly){t.lyr=ly;t.lyrSrc="LRCLIB";delete t.lyrMiss;await put("tracks",t);return true}
  if(down){netFail.add(t.id);return false}
  t.lyrMiss=Date.now();await put("tracks",t);return false;
 }catch(e){netFail.add(t.id);return false}finally{lyrBusy.delete(t.id)}
}
function jsonp(url){return new Promise((res,rej)=>{const cb="tj"+uid(),sc=document.createElement("script");const clean=()=>{delete window[cb];sc.remove();clearTimeout(to)};const to=setTimeout(()=>{clean();rej(new Error("timeout"))},9000);window[cb]=d=>{clean();res(d)};sc.onerror=()=>{clean();rej(new Error("load"))};sc.src=url+(url.includes("?")?"&":"?")+"callback="+cb;document.head.appendChild(sc)})}
async function blobFrom(url,st){try{const r=await tfetch(url,{mode:"cors"});if(!r.ok){if(st&&r.status!=404)st.down=true;return null}const b=await r.blob();return b.type.startsWith("image/")?b:null}catch(e){if(st)st.down=true;return null}}
const coverMiss=ls.get("coverMiss",{}),coverBusy=new Set();
/* ---------- write song info into the music file (Windows, music-folder songs) ---------- */
const tagQ=new Set();
async function writeFileTags(t,withCover){
 if(!TA||!t||!t.path||!cfg.writeTags)return false;
 if(t.id==cur&&!au.paused){tagQ.add(t.id+(withCover?"|c":""));return false} // the playing file is written when the song changes
 const single=t.ak.includes("\u0001single\u0001");let cover=null;
 if(withCover&&covers[t.ak]&&covers[t.ak].blob){try{cover=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(String(r.result).split(",")[1]);r.onerror=rej;r.readAsDataURL(covers[t.ak].blob)})}catch(e){}}
 try{const st=await TA.core.invoke("write_tags",{path:t.path,tags:{title:t.title,artist:t.artist,album:single?null:t.album,album_artist:t.albumArtist||"",year:t.year||"",genre:t.genre||"",track:t.no||null,disc:t.disc||null,cover}});
  t.size=st.size;t.mtime=st.mtime;delete t.edited;await put("tracks",t);return true}catch(e){dbg("etiket yazılamadı: "+e);toast("Dosyaya yazılamadı: "+t.name);return false}
}
function flushTagWrites(){if(!tagQ.size)return;const L=[...tagQ];tagQ.clear();setTimeout(async()=>{for(const k of L){const[id,c]=k.split("|");const t=byId[id];if(t&&t.id!=cur)await writeFileTags(t,!!c);else if(t)tagQ.add(k)}},800)}
/* ---------- song info from the internet (for files without tags) ---------- */
const UNK="Unknown Artist";
async function metaSearch(t,st={}){
 const T=cleanTitle(t.title),A=t.artist==UNK?"":cleanArtist(t.artist),out=[],seen=new Set();
 const q=async term=>{try{const d=await jsonp(`https://itunes.apple.com/search?${new URLSearchParams({term,media:"music",entity:"song",limit:"15"})}`);
  for(const r of d.results||[]){const k=r.trackId;if(seen.has(k))continue;seen.add(k);
   out.push({title:r.trackName||"",artist:r.artistName||"",album:r.collectionName||"",albumArtist:r.collectionArtistName||"",year:(r.releaseDate||"").slice(0,4),genre:r.primaryGenreName||"",no:r.trackNumber||0,disc:r.discNumber||1,dur:(r.trackTimeMillis||0)/1000,art:(r.artworkUrl100||"").replace(/\/\d+x\d+bb\./,"/600x600bb.")})}}catch(e){st.down=true}};
 await q((A+" "+T).trim());
 const T2=T.replace(/\s*[\(\[【][^\)\]】]*[\)\]】]/g,"").replace(/\s+-\s+.*$/,"").trim();
 if(T2&&T2!=T)await q((A+" "+T2).trim());
 if(A&&out.length<3)await q(T2||T);
 const score=c=>(near(c.title,T)||near(c.title,T2)?3:0)+(norm(c.title)==norm(T2||T)?1:0)+(t.dur&&c.dur&&Math.abs(c.dur-t.dur)<3?3:t.dur&&c.dur&&Math.abs(c.dur-t.dur)<8?1:0)+(A&&near(c.artist,A)?2:0);
 return out.map(c=>({...c,score:score(c)})).sort((a,b)=>b.score-a.score);
}
async function applyMeta(t,c){
 const old=t.ak,single=!c.album;
 t.artist=cleanArtist(c.artist)||t.artist;if(c.album)t.album=c.album;t.albumArtist=c.albumArtist&&c.albumArtist!=c.artist?c.albumArtist:"";
 if(c.year)t.year=c.year;if(c.genre)t.genre=c.genre;if(c.no)t.no=c.no;if(c.disc)t.disc=c.disc;t.metaFix=1;delete t.lyrMiss;
 t.ak=keyFor(single?"":t.album,t.albumArtist,t.artist,t.title);await put("tracks",t);
 if(old!=t.ak){if(covers[old]&&!covers[t.ak]&&!tracks.some(x=>x!=t&&x.ak==old))await moveCover(old,t.ak);moveAlb(old,t.ak)}
 if(!covers[t.ak]&&c.art){const b=await blobFrom(c.art);if(b)await setCover(t.ak,b)}
 build();writeFileTags(t,true);
}
async function autoMeta(list,manualRun){
 if(!online())return manualRun&&toast("İnternet bağlantısı yok");
 const L=list.filter(t=>t&&(t.artist==UNK||!t.album||t.album==t.title)&&(manualRun||!t.metaTried));let fixed=0,i=0,fails=0;
 for(const t of L){if(manualRun)toast(`Şarkı bilgileri aranıyor ${++i}/${L.length}`,true);
  const st={},c=(await metaSearch(t,st))[0],hit=c&&c.score>=6;
  if(st.down&&!hit){if(++fails>=3)break;await new Promise(r=>setTimeout(r,1200));continue} // no answer: try again next time, and stop asking after three in a row
  fails=0;t.metaTried=Date.now();
  if(hit){await applyMeta(t,c);fixed++}else await put("tracks",t);
  await new Promise(r=>setTimeout(r,1200))}
 if(fixed){build();render()}
 if(manualRun)toast(fails>=3?"Şarkı bilgisi sunucusuna ulaşılamadı, sonra yeniden dene":L.length?`${fixed}/${L.length} şarkının bilgisi bulundu`:"Eksik bilgili şarkı yok");else if(fixed)toast(`${fixed} şarkının bilgisi internetten bulundu`);
}
async function metaPicker(id){
 const t=byId[id];if(!t)return;if(!online())return toast("İnternet bağlantısı yok");toast("Aranıyor…",true);
 const C=(await metaSearch(t)).slice(0,8);$("toast").classList.remove("show");
 if(!C.length)return toast("Bir şey bulunamadı. ⋯ → Düzenle'den elle girebilirsin");
 dialog(`<h3>Bu şarkı hangisi?</h3><p class="hint" style="margin-top:0">${esc(t.title)}${t.dur?" · "+fmt(t.dur):""}. Doğru olana dokun, sanatçı, albüm, yıl, tür ve kapak gelsin.</p>
  <div class="res glass" style="max-height:52vh;overflow:auto">${C.map((c,i)=>`<div class="row" data-mi="${i}"><i class="th">${c.art?`<img class="cover" src="${esc(c.art.replace("600x600","100x100"))}" alt="">`:""}</i><div class="rt"><strong>${esc(c.title)}</strong><small>${esc(c.artist)} · ${esc(c.album)}${c.year?" · "+c.year:""}</small></div><span class="du">${c.dur?fmt(c.dur):""}</span></div>`).join("")}</div>
  <div class="dlgb"><button class="glass" data-close>Vazgeç</button></div>`,box=>{
  box.addEventListener("click",async e=>{const r=e.target.closest("[data-mi]");if(!r)return;closeDlg();await applyMeta(t,C[+r.dataset.mi]);render();toast("Bilgiler güncellendi")})});
}
async function fetchCover(k,force){
 const a=albOf(k);if(!a||covers[k]||!online()||coverBusy.has(k))return false;
 if(!force&&(netFail.has(k)||coverMiss[k]&&Date.now()-coverMiss[k]<7*864e5))return false;
 coverBusy.add(k);
 try{
  const single=k.includes("\u0001single\u0001"),t0=byId[a.ids[0]],title=single?t0.title:a.title,artist=a.artist=="Various Artists"||a.artist==UNK?"":a.artist;
  let art=null;const st={};
  try{const d=await jsonp(`https://itunes.apple.com/search?${new URLSearchParams({term:(artist+" "+title).trim(),media:"music",entity:single?"song":"album",limit:"10"})}`);
   const hit=(d.results||[]).find(r=>near(single?r.trackName:r.collectionName,title)&&(!artist||near(r.artistName,artist)));
   if(hit&&hit.artworkUrl100)art=hit.artworkUrl100.replace(/\/\d+x\d+bb\./,"/600x600bb.")}catch(e){st.down=true}
  let blob=art?await blobFrom(art):null;
  if(!blob){try{
   const qq=single?`recording:"${title}"${artist?` AND artist:"${artist}"`:""}`:`releasegroup:"${title}"${artist?` AND artist:"${artist}"`:""}`;
   const r=await tfetch(`https://musicbrainz.org/ws/2/${single?"recording":"release-group"}/?fmt=json&limit=3&query=${encodeURIComponent(qq)}`);
   if(!r.ok)st.down=true;else{const j=await r.json();let id=null;
    if(single){const rec=(j.recordings||[])[0];const rel=rec&&rec.releases&&rec.releases[0];id=rel&&rel["release-group"]&&rel["release-group"].id}
    else{const g=(j["release-groups"]||[]).find(x=>near(x.title,title));id=g&&g.id}
    if(id)blob=await blobFrom(`https://coverartarchive.org/release-group/${id}/front-500`,st)}}catch(e){st.down=true}}
  if(blob&&await setCover(k,blob)){delete coverMiss[k];ls.set("coverMiss",coverMiss);return true}
  if(art){const s=fallback(k);covers[k]={k,remote:art,url:art,s};await put("covers",{k,remote:art,s});delete artCache[k];return true}
  if(st.down){netFail.add(k);return false}
  coverMiss[k]=Date.now();ls.set("coverMiss",coverMiss);return false;
 }catch(e){netFail.add(k);return false}finally{coverBusy.delete(k)}
}
const afterCover=k=>{bgK=null;if(cfg.bgMode=="cover")bgLayer();build();if(tab=="coll"&&coll()&&(coll().k==k||coll().kind!="album"))renderColl();else if(tab!="coll")render();if(cur&&byId[cur]&&byId[cur].ak==k){renderPlayer();mediaMeta()}};
let bulkRun=false;
async function bulk(kind){
 if(bulkRun)return toast("Zaten çalışıyor");if(!online())return toast("İnternet bağlantısı yok");
 bulkRun=true;let n=0,f=0;
 try{
  if(kind=="lyr"){const list=tracks.filter(t=>!t.lyr);for(const t of list){toast(`Sözler aranıyor ${++n}/${list.length}`,true);if(await fetchLyrics(t,true))f++;await new Promise(r=>setTimeout(r,250))}toast(`${f} şarkının sözü bulundu`+(list.length-f?` · ${list.length-f} bulunamadı`:""))}
  else{const list=albums.filter(a=>!covers[a.k]);for(const a of list){toast(`Kapaklar aranıyor ${++n}/${list.length}`,true);if(await fetchCover(a.k,true)){f++;afterCover(a.k)}await new Promise(r=>setTimeout(r,1100))}toast(list.length?`${f} kapak bulundu`+(list.length-f?` · ${list.length-f} bulunamadı`:""):"Bütün albümlerin kapağı var")}
 }finally{bulkRun=false;lyrFor=null;render()}
}

/* ---------- mixes, history, radio ---------- */
