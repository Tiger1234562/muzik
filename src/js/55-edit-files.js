function motionCover(ak){
 $("mvFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;
  const video=/^video\//.test(f.type)||/\.(mp4|mov|m4v|webm)$/i.test(f.name);if(!video&&!/gif|image/.test(f.type))return toast("Video ya da GIF seç");
  if(f.size>40*1048576)return toast("Dosya çok büyük (en fazla 40 MB)");
  const k="mv:"+ak;let b=null;try{b=await fresh(f)}catch(e){}if(!b)return toast("Dosya okunamadı");if(covers[k]?.url)URL.revokeObjectURL(covers[k].url);
  covers[k]={k,blob:b,video,url:URL.createObjectURL(b)};await put("covers",{k,blob:b,video});$("heroArt").dataset.k="";renderColl();toast("Hareketli kapak eklendi")};
 $("mvFile").click();
}
async function moveCover(from,to){
 const mf=covers["mv:"+from];if(mf&&from!=to&&!covers["mv:"+to]){let b=null;try{b=await fresh(mf.blob)}catch(e){}if(b){covers["mv:"+to]={...mf,k:"mv:"+to,blob:b,url:URL.createObjectURL(b)};await put("covers",{k:"mv:"+to,blob:b,video:mf.video})}delete covers["mv:"+from];await del("covers","mv:"+from)}
 if(from==to||!covers[from]||covers[to])return;
 const c=covers[from];
 if(c.remote){covers[to]={...c,k:to};await put("covers",{k:to,remote:c.remote,s:c.s})}
 else{let b=null,th=null;try{b=await fresh(c.blob);th=c.thumb?await fresh(c.thumb):null}catch(e){}
  if(b){covers[to]={k:to,blob:b,thumb:th,s:c.s,url:URL.createObjectURL(b),turl:th?URL.createObjectURL(th):null};await put("covers",{k:to,blob:b,thumb:th,s:c.s})}}
 if(!tracks.some(t=>t.ak==from)){delete covers[from];await del("covers",from)}
}
function editTrack(id){
 const t=byId[id];
 form("Şarkıyı düzenle",[{k:"title",label:"Şarkı adı",v:t.title},{k:"artist",label:"Sanatçı",v:t.artist},{k:"album",label:"Albüm",v:t.album==t.title&&t.ak.includes("\u0001single\u0001")?"":t.album,ph:"Boş bırakırsan single olur"},
  {k:"albumArtist",label:"Albüm sanatçısı",v:t.albumArtist,ph:"Boşsa sanatçı kullanılır"},{k:"no",label:"Şarkı no",type:"number",v:t.no||""},{k:"year",label:"Yıl",type:"number",v:t.year},{k:"genre",label:"Tür",v:t.genre},
  {k:"lyr",label:"Sözler",type:"textarea",v:t.lyr||"",ph:"Düz metin ya da [00:12.50] formatında LRC"}],
  async v=>{
   const old=t.ak;t.edited=1;Object.assign(t,{title:v.title||t.title,artist:v.artist||"Unknown Artist",albumArtist:v.albumArtist,no:parseInt(v.no)||0,year:v.year.slice(0,4),genre:v.genre,lyr:v.lyr});
   t.album=v.album||t.title;t.ak=keyFor(v.album,v.albumArtist,t.artist,t.title);
   await put("tracks",t);await moveCover(old,t.ak);writeFileTags(t,false);
   if(view&&view.t=="album"&&view.k==old&&!tracks.some(x=>x.ak==old))view={t:"album",k:t.ak};
   lyrFor=null;build();render();if(cur==id)mediaMeta();toast("Kaydedildi");
  },TA&&t.path&&cfg.writeTags?"Değişiklikler müzik dosyasına da yazılır.":"Değişiklikler sadece Oynatıcı'da geçerli, dosyanın kendisi değişmez.");
}
function editAlbum(k){
 const a=albOf(k);if(!a)return;const t0=byId[a.ids[0]];
 form("Albümü düzenle",[{k:"title",label:"Albüm adı",v:a.title},{k:"artist",label:"Albüm sanatçısı",v:a.artist},{k:"year",label:"Yıl",type:"number",v:a.year},{k:"genre",label:"Tür",v:a.genre},{k:"img",label:"Kapak",type:"image",preview:art(a)}],
  async v=>{
   const nk=keyFor(v.title||a.title,v.artist,t0.artist,t0.title);
   for(const id of a.ids){const t=byId[id];t.album=v.title||a.title;t.albumArtist=v.artist;if(v.year)t.year=v.year.slice(0,4);t.genre=v.genre;t.ak=nk;await put("tracks",t)}
   if(v.img){const ok=await setCover(nk,v.img,true);if(!ok)toast("Görsel okunamadı")}
   if(nk!=k){await moveCover(k,nk);if(covers[k]&&!tracks.some(t=>t.ak==k)){delete covers[k];await del("covers",k)}}
   view={t:"album",k:nk};ls.set("view",view);bgK=null;build();render();mediaMeta();toast("Kaydedildi");
   (async()=>{for(const id of a.ids)await writeFileTags(byId[id],!!v.img)})();
  },"Değişiklikler sadece Oynatıcı'da geçerli.");
}
async function removeIds(ids){
 const set=new Set(ids);{const ig=new Set(ls.get("ignored",[]));ids.forEach(id=>{const t=byId[id];if(t&&t.path)ig.add(t.path)});ls.set("ignored",[...ig])}
 if(cur&&set.has(cur)){wantPlay=false;userPause=true;au.pause();au.removeAttribute("src");cur=null;if(np)openNP(false)}
 qDrop(set);
 for(const id of ids){await del("tracks",id);await del("files",id);favs.delete(id)}
 pls.forEach(p=>p.ids=p.ids.filter(i=>!set.has(i)));savePls();saveFavs();
 tracks=tracks.filter(t=>!set.has(t.id));
 for(const k of Object.keys(covers))if(!k.startsWith("pl:")&&!k.startsWith("bg:")&&!tracks.some(t=>t.ak==(k.startsWith("mv:")?k.slice(3):k))){if(covers[k].url)URL.revokeObjectURL(covers[k].url);delete covers[k];await del("covers",k)}
 build();go(tab=="coll"&&coll()?"coll":"home");toast(ids.length>1?`${ids.length} şarkı silindi`:"Silindi");
}

/* ---------- duplicates ---------- */
function dupGroups(){
 const m={};tracks.forEach(t=>{const k=norm(t.title)+"|"+norm(t.artist);if(norm(t.title))(m[k]=m[k]||[]).push(t)});
 return Object.values(m).filter(g=>g.length>1).map(g=>g.filter(t=>g.some(o=>o!==t&&(!t.dur||!o.dur||Math.abs(t.dur-o.dur)<4)))).filter(g=>g.length>1);
}
const qscore=t=>{const q=quality(t);return(q.ll?1e6:0)+(t.dur?t.size*8/t.dur:0)+(t.plays||0)};
async function keepBest(g){
 const best=g.slice().sort((a,b)=>qscore(b)-qscore(a))[0],rest=g.filter(t=>t!==best),ids=rest.map(t=>t.id);
 best.plays=(best.plays||0)+rest.reduce((s,t)=>s+(t.plays||0),0);best.last=Math.max(best.last||0,...rest.map(t=>t.last||0));
 if(!best.lyr){const l=rest.find(t=>t.lyr);if(l){best.lyr=l.lyr;best.lyrSrc=l.lyrSrc}}
 if(rest.some(t=>favs.has(t.id)))favs.add(best.id);
 pls.forEach(p=>{p.ids=[...new Set(p.ids.map(i=>ids.includes(i)?best.id:i))]});
 hist=hist.map(([i,ts])=>[ids.includes(i)?best.id:i,ts]);ls.set("hist",hist);
 await put("tracks",best);await removeIds(ids);
}
/* ---------- replace a song's file with a better version (keeps plays, lyrics, favorites, playlists) ---------- */
const sameSong=(a,b)=>a!==b&&norm(cleanTitle(a.title))==norm(cleanTitle(b.title))&&norm(cleanArtist(a.artist))==norm(cleanArtist(b.artist))&&(!a.dur||!b.dur||Math.abs(a.dur-b.dur)<=4);
const qlabel=t=>quality(t).label;
async function swapFile(old,src){ // src: another track (just imported / scanned) whose file becomes old's file
 const wasCur=cur==old.id,at=wasCur?au.currentTime:0,playing=wasCur&&!au.paused;
 if(src.path){const ig=new Set(ls.get("ignored",[]));if(old.path&&old.path!=src.path)ig.add(old.path);ls.set("ignored",[...ig]);old.path=src.path;old.mtime=src.mtime;delete old.blob}
 else{if((await put("files",{id:old.id,blob:src.blob}))==null)return toast("Depolama dolu, değiştirilemedi");old.blob=src.blob;if(old.path){const ig=new Set(ls.get("ignored",[]));ig.add(old.path);ls.set("ignored",[...ig]);delete old.path}}
 old.name=src.name;old.size=src.size;old.dur=src.dur||old.dur;delete old.lost;delete old.wave;delete old.viz;delete old.rms;delete old.peak;
 old.plays=(old.plays||0)+(src.plays||0);if(!old.lyr&&src.lyr)old.lyr=src.lyr;
 if(!covers[old.ak]&&covers[src.ak]&&!tracks.some(x=>x!==src&&x.ak==src.ak))await moveCover(src.ak,old.ak);
 await put("tracks",old);
 // drop the temporary record of the new file
 tracks=tracks.filter(x=>x!==src);delete byId[src.id];await del("tracks",src.id);if(!src.path)await del("files",src.id);
 if(src.id==cur)cur=old.id;queue=queue.map(x=>x==src.id?old.id:x);saveQ();
 mem.delete(old.id);if(legacy)legacy.delete(old.id);
 if(wasCur){load(old.id,playing,at)}
 build();render();
}
function offerUpgrades(fresh){
 const pairs=[];for(const n of fresh){const o=tracks.find(x=>sameSong(x,n)&&!fresh.includes(x));const qq=x=>qscore(x)-(x.plays||0);if(o&&(o.lost||qq(n)>qq(o)*1.15))pairs.push([o,n])}
 if(!pairs.length)return;
 dialog(`<h3>Daha iyi sürümler bulundu</h3><p class="hint" style="margin-top:0">Bu şarkıların daha kaliteli dosyasını ekledin. Değiştirirsen çalma sayısı, sözler, favoriler ve playlistler korunur, eski dosya kütüphaneden çıkar.</p>
  <div class="res glass" style="max-height:44vh;overflow:auto">${pairs.map(([o,n],i)=>`<label class="row" style="cursor:pointer"><input type="checkbox" data-up="${i}" checked style="width:20px;height:20px;flex:none;margin-right:10px"><div class="rt"><strong>${esc(o.title)}</strong><small>${esc(o.lost?"Dosya kayıp":qlabel(o))} → ${esc(qlabel(n))}</small></div></label>`).join("")}</div>
  <div class="dlgb"><button class="glass" data-close>İkisini de tut</button><button class="ok" data-upgo>Değiştir</button></div>`,box=>{
  box.querySelector("[data-upgo]").onclick=async()=>{const sel=[...box.querySelectorAll("[data-up]:checked")].map(x=>pairs[+x.dataset.up]);closeDlg();
   for(const[o,n]of sel)await swapFile(o,n);toast(`${sel.length} şarkı daha iyi dosyayla değiştirildi`)}});
}
let repFor=null;
function replacePick(id){
 const t=byId[id];if(!t)return;repFor=id;
 if(TA&&t.path){(async()=>{let f=null;try{f=await TA.dialog.open({multiple:false,title:"Daha iyi dosyayı seç",filters:[{name:"Müzik",extensions:["mp3","m4a","flac","wav","aac","alac","ogg","opus","aiff","aif"]}]})}catch(e){}
  if(!f||typeof f!="string")return;
  try{const [tg]=await TA.core.invoke("read_tags",{paths:[f]});const st={path:f,size:0,mtime:0};try{const ls2=await TA.core.invoke("scan_folder",{path:f.replace(/[\\/][^\\/]+$/,"")});const m=ls2.find(x=>x.path==f);if(m){st.size=m.size;st.mtime=m.mtime}}catch(e){}
   const other=tracks.find(x=>x.path==f);const src=other||{id:"tmp",path:f,name:baseNm(f),size:st.size,mtime:st.mtime,dur:tg.duration||t.dur,ak:"",plays:0};
   const nq=quality({...src,name:baseNm(f)}).label;await swapFile(t,src);toast(`Dosya değiştirildi · ${nq}`)}catch(e){toast("Bu dosya okunamadı")}})();return}
 $("repFile").click();
}
$("repFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";const t=byId[repFor];if(!f||!t)return;toast("Dosya hazırlanıyor…",true);
 const dur=await readDur(f);if(dur<0)return toast("Bu dosya bu cihazda çalınamıyor");
 let blob=null;try{blob=new Blob([await f.arrayBuffer()],{type:MIME[(f.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase()]||f.type||"audio/mpeg"})}catch(err){}
 if(!blob)return toast("Dosya okunamadı");
 const before=t.lost?"Dosya kayıp":qlabel(t),src={id:"tmp",name:f.name,size:f.size,dur:dur||t.dur,blob,ak:"",plays:0};
 await swapFile(t,src);toast(`Değiştirildi: ${before} → ${qlabel(t)}`)};
function dupPanel(){
 const html=()=>{const G=dupGroups();return`<h3>Yinelenen şarkılar</h3>${G.length?`<p class="hint" style="margin-top:0">${G.length} grup bulundu. "En iyisini tut" en kaliteli kopyayı saklar; çalma sayısı, favori ve playlist'ler ona aktarılır.</p>
  ${G.length>1?`<div class="row2"><button class="glass" data-dall>Hepsinde en iyisini tut</button></div>`:""}
  ${G.map((g,gi)=>`<h4>${esc(g[0].title)} · ${esc(g[0].artist)}</h4><div class="res glass" style="margin-top:6px">${g.map(t=>`<div class="row" style="cursor:default"><i class="th">${artT(t)}</i><div class="rt"><strong>${esc(t.album)}</strong><small>${esc(quality(t).label)} · ${fmt(t.dur)}${t.plays?` · ${t.plays} çalma`:""}</small></div><button class="pillbtn glass" data-ddel="${t.id}" style="height:34px;font-size:12px">Sil</button></div>`).join("")}</div><div class="row2"><button class="glass" data-dkeep="${gi}">En iyisini tut</button></div>`).join("")}`
  :`<p class="hint" style="margin-top:0">Yinelenen şarkı yok, library'n temiz.</p>`}<div class="dlgb"><button class="ok" data-close>Tamam</button></div>`};
 dialog(html(),box=>{box.addEventListener("click",async e=>{
  const redo=()=>{box.innerHTML=html()};
  const d=e.target.closest("[data-ddel]");if(d){if(!d.classList.contains("arm")){d.classList.add("arm");d.textContent="Emin?";return}await removeIds([d.dataset.ddel]);return redo()}
  const k=e.target.closest("[data-dkeep]");if(k){await keepBest(dupGroups()[+k.dataset.dkeep]);return redo()}
  if(e.target.closest("[data-dall]")){for(const g of dupGroups())await keepBest(g);toast("Kopyalar temizlendi");return redo()}
 })});
}

/* ---------- share card ---------- */
