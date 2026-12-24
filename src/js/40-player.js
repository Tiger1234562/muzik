function shuffled(ids,first){const a=ids.filter(x=>x!=first);let o;
 if(cfg.smartShuf&&a.length>2)o=smartOrder(a,first);
 else{o=a;for(let i=o.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[o[i],o[j]]=[o[j],o[i]]}}
 return first?[first,...o]:o}
const artK=id=>{const t=byId[id];return t?(t.artist||"").toLowerCase().trim():""};
function smartOrder(a,first){
 const now=Date.now(),recent=new Set();for(let i=hist.length-1,n=0;i>=0&&n<40;i--,n++){if(now-hist[i][1]<6*36e5||n<15)recent.add(hist[i][0])}
 const keyed=a.map(id=>{const t=byId[id];let w=1;if(t){
   if(favs.has(id)||favAlb.has(t.ak))w+=.7;
   w+=Math.min(t.plays||0,20)/20*.6;
   if(t.plays&&t.last&&now-t.last>30*864e5)w+=.5;
   if(!t.plays)w+=.25;
   if(recent.has(id))w*=.25}
  return[id,Math.pow(Math.random(),1/w)]});
 keyed.sort((x,y)=>y[1]-x[1]);const o=keyed.map(x=>x[0]);
 let prev=first?artK(first):"";
 for(let i=0;i<o.length;i++){const k=artK(o[i]);
  if(k&&k==prev){for(let j=i+1;j<Math.min(o.length,i+60);j++){const kj=artK(o[j]);if(kj!=prev){[o[i],o[j]]=[o[j],o[i]];break}}}
  prev=artK(o[i])}
 return o}
let queueBase=ls.get("qb",[]); // the list in its own order, for switching shuffle off (also after a restart)
function playList(ids,startId,shuf){
 ids=ids.filter(i=>byId[i]);if(!ids.length)return;queueBase=ids.slice();ls.set("qb",queueBase);
 if(shuf!=null){shuffle=shuf;ls.set("shuffle",shuffle)}
 queue=shuffle?shuffled(ids,startId||null):ids.slice();
 qi=startId?Math.max(0,queue.indexOf(startId)):0;
 load(queue[qi],true);
}
const MIME={mp3:"audio/mpeg",m4a:"audio/mp4",mp4:"audio/mp4",aac:"audio/aac",flac:"audio/flac",wav:"audio/wav",aif:"audio/aiff",aiff:"audio/aiff",ogg:"audio/ogg",oga:"audio/ogg",opus:"audio/ogg"};
const mimeOf=t=>MIME[(t.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase()]||(t.blob&&t.blob.type)||"audio/mpeg";
const mem=new Map(),memBusy=new Map(); // id -> {url}
function memKeep(){const keep=new Set([cur,queue[qi+1],prefFor].filter(Boolean));for(const[id,m]of mem)if(!keep.has(id)&&m.url!=url){URL.revokeObjectURL(m.url);mem.delete(id)}}
function memLoad(id){
 if(mem.has(id))return Promise.resolve(mem.get(id));if(memBusy.has(id))return memBusy.get(id);
 const t=byId[id];if(!t)return Promise.resolve(null);
 if(!t.blob||t.path)return Promise.resolve(null);
 const p=t.blob.arrayBuffer().then(buf=>{const m={url:URL.createObjectURL(new Blob([buf],{type:mimeOf(t)}))};mem.set(id,m);memKeep();return m}).catch(async e=>{dbg("belleğe alınamadı: "+(e&&e.name));if(!(await readable(t.blob))&&!(await reread(t))){t.lost=true;put("tracks",t);build()}return null}).finally(()=>memBusy.delete(id));
 memBusy.set(id,p);return p;
}
let srcKind="",prefFor=null;
function engineNext(){if(!ENGINE)return;
 const p=planNext(true),n=p?(p.same?cur:p.i!=null?queue[p.i]:null):null,t=n&&byId[n];
 au.preloadTrack(t&&!t.lost&&(t.path||t.blob)?t:null)}
function prefetchNext(){if(ENGINE)return engineNext();
 const p=planNext(true),n=p&&p.i!=null?queue[p.i]:null;
 if(n&&prefFor!=n&&byId[n]){prefFor=n;memLoad(n).then(m=>m&&dbg("sıradaki belleğe alındı"))}}
let lostRun=0;
function load(id,autoplay,startAt){
 const t=byId[id];if(!t)return;
 if(t.lost||(!t.blob&&!t.path)){cur=id;refreshPlaying();toast("Bu şarkının dosyası kayıp, aynı dosyayı tekrar eklersen geri gelir");dbg("kayıp dosya: "+(t.title||"").slice(0,30));
  if(autoplay&&queue.length>1&&++lostRun<queue.length)setTimeout(()=>{if(cur==id)next(repeat!=2)},900);else{lostRun=0;wantPlay=false;userPause=true;au.pause();au.removeAttribute("src")}return} // the song before it must not go on under this title
 lostRun=0;
 dbg("yükle: "+(t.title||"").slice(0,30)+(autoplay?"":" (beklet)"));cur=id;counted=false;lastT=0;lastCT=0;advId=null;manual();loadAt=Date.now();resumeTries=0;if(autoplay)userPause=false;const old=url,m=mem.get(id);
 if(ENGINE)srcKind="motor";
 if(t.path){url=TA.core.convertFileSrc(t.path);if(!ENGINE)srcKind="disk"}else if(m){url=m.url;if(!ENGINE)srcKind="bellek"}else{url=URL.createObjectURL(t.blob.slice(0,t.blob.size,mimeOf(t)));srcKind="depo"}
 if(ENGINE){au.track=t;flushTagWrites()}
 au.src=url;if(startAt>0)au.addEventListener("loadedmetadata",()=>{if(cur!=id)return;try{manual();au.currentTime=startAt}catch(e){}},{once:true});if(old&&![...mem.values()].some(x=>x.url==old))setTimeout(()=>{if(old!=url&&![...mem.values()].some(x=>x.url==old))URL.revokeObjectURL(old)},10000);
 if(autoplay){claimSession();ensureEQ();playSafe()}
 ls.set("last",id);saveQ();mediaMeta();refreshPlaying();
 // started from storage: copy it into memory and switch over while we are still near the start
 if(!ENGINE&&srcKind=="depo")memLoad(id).then(m2=>{if(!m2||cur!=id||url==m2.url)return;const at=au.currentTime;
  if(at<5){const wasPlaying=!au.paused;dbg("belleğe geçildi @"+at.toFixed(1)+"s");const prevUrl=url;manual();url=m2.url;srcKind="bellek";au.src=url;
   au.addEventListener("loadedmetadata",()=>{if(cur!=id)return;try{manual();if(at>.3)au.currentTime=at}catch(e){}},{once:true});if(wasPlaying)playSafe();
   setTimeout(()=>{if(prevUrl!=url&&![...mem.values()].some(x=>x.url==prevUrl))URL.revokeObjectURL(prevUrl)},10000)}});
 memKeep();applyNorm();if(cfg.bgMode=="cover")bgLayer();
 if(cfg.autolyr&&!t.lyr)fetchLyrics(t).then(ok=>{if(ok&&cur==t.id){lyrFor=null;renderPlayer()}});
 if(cfg.autocover&&!covers[t.ak])fetchCover(t.ak).then(ok=>{if(ok)afterCover(t.ak)});
}
function refreshPlaying(){
 renderPlayer();
 if(tab=="coll")collPlaying();
 else document.querySelectorAll("#hBody .row[data-id],#res .row[data-id],#fBody .row[data-id]").forEach(r=>r.classList.toggle("cur",r.dataset.id==cur));
 const c=coll();theme(np&&byId[cur]?(albOf(byId[cur].ak)?.s):tab=="coll"&&c?c.s:(c?c.s:null));
}
function savePos(){if(cur)ls.set("pos",{id:cur,t:au.currentTime||0})}
const artCache={};
async function artData(k){
 if(artCache[k])return artCache[k];const cv=covers[k];if(!cv)return null;if(cv.remote)return cv.remote;
 try{const bmp=await createImageBitmap(cv.blob),c=document.createElement("canvas");c.width=c.height=512;const x=c.getContext("2d"),r=Math.max(512/bmp.width,512/bmp.height);
  x.drawImage(bmp,(512-bmp.width*r)/2,(512-bmp.height*r)/2,bmp.width*r,bmp.height*r);return artCache[k]=c.toDataURL("image/jpeg",.85)}catch(e){return null}
}
async function mediaMeta(){
 const t=byId[cur];if(!t||!("mediaSession" in navigator))return;
 const set=src=>{try{navigator.mediaSession.metadata=new MediaMetadata({title:t.title,artist:t.artist,album:t.album,artwork:src?[{src,sizes:"512x512",type:"image/jpeg"}]:[]})}catch(e){}};
 set(artCache[t.ak]||null);const d=await artData(t.ak);if(d&&cur==t.id)set(d);
}
function next(auto){
 const p=planNext(auto);if(!p)return;
 if(p.stop=="sleep"){sleepEnd=false;wantPlay=false;userPause=true;au.pause();manual();au.currentTime=0;advId=null;toast("Uyku zamanlayıcı: müzik durdu");refreshPlaying();return}
 if(p.same){counted=false;manual();au.currentTime=0;playSafe();return}
 if(p.stop=="end"){wantPlay=false;userPause=true;au.pause();manual();au.currentTime=0;advId=null;dbg("sıra bitti");refreshPlaying();return}
 if(auto&&radioFirst&&queue[p.i]===radioFirst){radioFirst=null;toast("Sıra bitti, benzer şarkılarla devam ediliyor")}
 qi=p.i;load(queue[qi],true);
}
function prev(force){if((!force&&au.currentTime>3)||!queue.length){manual();au.currentTime=0;return}qi=(qi-1+queue.length)%queue.length;load(queue[qi],true)}
let wantPlay=false;
let started=false,dogFor=null;
au.addEventListener("playing",()=>{started=true});
function watchdog(){const id=cur,u=au.src;started=false;setTimeout(()=>{
 if(started||au.paused||cur!=id||au.src!=u)return;dbg("başlamadı, takıldı");
 if(!document.hidden&&dogFor!=id){dogFor=id;const at=au.currentTime;dbg("yeniden yükleniyor");load(id,true,at)}},5000)}
function playSafe(){wantPlay=true;userPause=false;watchdog();const u=au.src;au.play().then(()=>{wantPlay=false}).catch(e=>{dbg("çalma reddedildi: "+e.name);setTimeout(()=>{if(au.src==u&&au.paused&&wantPlay)au.play().then(()=>{wantPlay=false}).catch(()=>{})},600)})}
let resumeAt=0;
function toggle(){if(!cur)return;if(au.paused){if(!au.getAttribute("src")){const at=resumeAt;resumeAt=0;return load(cur,true,at)}claimSession();ensureEQ();playSafe()}else{wantPlay=false;userPause=true;au.pause()}}
function playNext(ids){ids=ids.filter(i=>byId[i]);if(!ids.length)return;if(!cur||!queue.length)return playList(ids,ids[0]);queue.splice(qi+1,0,...ids);saveQ();toast(ids.length>1?`${ids.length} şarkı sıradaki`:"Sıradaki olarak eklendi");if(npMode=="q")renderQueue()}
function addQueue(ids){ids=ids.filter(i=>byId[i]);if(!ids.length)return;if(!cur||!queue.length)return playList(ids,ids[0]);queue.push(...ids);saveQ();toast(ids.length>1?`${ids.length} şarkı sıraya eklendi`:"Sıraya eklendi");if(npMode=="q")renderQueue()}
au.addEventListener("play",()=>{userPause=false;refreshPlaying()});
au.addEventListener("playing",()=>{errRun=0;dbg("çalıyor ("+srcKind+")");wantAnalyze();if(npMode=="viz")kickViz();setTimeout(prefetchNext,3000)});
["waiting","stalled","emptied"].forEach(ev=>au.addEventListener(ev,()=>dbg(ev)));au.addEventListener("canplay",()=>{if(Date.now()-loadAt<15000)dbg("hazır (canplay)")});
au.addEventListener("pause",()=>{ls.set("listenSec",listenSec+sessListen);ls.set("daily",daily);savePos();refreshPlaying();
 dbg(userPause?"durdu (sen)":"durdu (sistem)");
 if(!userPause&&cur&&Date.now()-loadAt<8000&&resumeTries<2){resumeTries++;setTimeout(()=>{if(au.paused&&!userPause){claimSession();au.play().then(()=>dbg("yeniden başladı")).catch(e=>dbg("yeniden başlatılamadı: "+e.name))}},500)}});
au.addEventListener("ended",()=>next(true));
// Windows engine already started the next song (gapless/crossfade): line the queue up with it
au.addEventListener("follow",e=>{const id=e.detail;if(!byId[id])return;
 let i=queue.indexOf(id,qi+1);if(i<0)i=queue.indexOf(id);if(i<0){queue.splice(qi+1,0,id);i=qi+1}
 qi=i;dbg("geçiş → "+(byId[id].title||"").slice(0,30));
 if(sleepEnd){sleepEnd=false;load(id,false);wantPlay=false;userPause=true;au.pause();au.currentTime=0;toast("Uyku zamanlayıcı: müzik durdu");return}
 load(id,true)});
let errRun=0;
au.addEventListener("error",async()=>{const c=au.error&&au.error.code,id=cur;dbg("dosya hatası "+c);if(!cur||!au.src||au.src!=url||(c!=3&&c!=4))return;
 const t=byId[id];if(!ENGINE&&t&&t.blob&&!t.path&&!(await readable(t.blob))&&await reread(t)){if(cur==id)load(id,true);return}if(cur!=id)return; // only the reference was stale
 if(++errRun<Math.min(5,queue.length)){toast("Bu dosya çalınamadı, atlanıyor");setTimeout(()=>next(),400);return}
 errRun=0;wantPlay=false;userPause=true;au.pause();toast(queue.length>1?"Art arda dosyalar çalınamadı, durduruldu":"Bu dosya çalınamadı")});
au.addEventListener("loadedmetadata",()=>{if(!ENGINE)au.loop=!(isFinite(au.duration)&&au.duration>0&&au.duration<6);const t=byId[cur];if(t)dbg(`süre ${isFinite(au.duration)?au.duration.toFixed(0):au.duration}s (kayıtlı ${Math.round(t.dur||0)}s) · ${srcKind} · ${mimeOf(t)}`);if(t&&isFinite(au.duration)&&au.duration>0&&Math.abs((t.dur||0)-au.duration)>1){t.dur=au.duration;put("tracks",t);build();if(tab=="coll")renderColl()}});
let seeking=false,lastT=0,lastSave=0;
function advanceOnce(why){if(advId==cur)return;advId=cur;dbg("şarkı bitti → sıradaki ("+why+")");claimSession();next(true)}
const dRef=()=>{const a=au.duration,b=byId[cur]?.dur;return a&&isFinite(a)&&a>0?a:(b&&isFinite(b)?b:0)};
// The element loops (au.loop), so the end of a song shows up as a jump back to the start.
// Only trust it if we really played close to the end: iOS can briefly report 0 while locked.
function looped(why){
 const d=dRef(),ct=au.currentTime;
 if((Date.now()-manualAt<1500&&!(manualTo>0&&d&&manualTo>=d*.7))||ct>=Math.min(1.5,(d||3)*.4)||!cur)return false;
 if(d?maxCT<d*.7:maxCT<3){if(maxCT>2)dbg(`yanlış bitiş sinyali yok sayıldı (${why}, en fazla ${Math.round(maxCT)}s / ${Math.round(d)}s)`);return false}
 const info=`${why}, ${Math.round(maxCT)}/${Math.round(d)}s`;maxCT=0;lastCT=0;if(repeat==2){counted=false;return true}advanceOnce(info);return true;
}
au.addEventListener("seeked",()=>looped("döngü"));
au.addEventListener("timeupdate",()=>{
 {const ct=au.currentTime;
  {const dd=dRef();if(!au.paused&&lastCT-ct>Math.min(2,(dd||5)*.4)&&ct<Math.min(1.5,(dd||5)*.4)&&looped("zaman"))return}
  lastCT=ct;if(ct>maxCT)maxCT=ct}
 const t=byId[cur],d=au.duration||t?.dur||0,p=d?au.currentTime/d:0,dt=au.currentTime-lastT;lastT=au.currentTime;
 if(dt>0&&dt<2&&!au.paused){sessListen+=dt;if(!daily)initDaily();const dk=dayKey(Date.now());daily[dk]=(daily[dk]||0)+dt;if(Date.now()-lastSave>10000){lastSave=Date.now();ls.set("listenSec",listenSec+sessListen);ls.set("daily",daily);savePos()}}
 if(t&&!counted&&au.currentTime>=Math.min(30,d*.5||30)){counted=true;t.plays=(t.plays||0)+1;t.last=Date.now();put("tracks",t);logPlay(t);mixCache=null}
 $("bar").style.width=(p*100)+"%";
 if(np&&!document.hidden){drawWave();if(!seeking){$("seek").value=Math.round(p*1000);$("seek").style.setProperty("--p",(p*100)+"%")}
 $("tCur").textContent=fmt(au.currentTime);$("tLeft").textContent="-"+fmt(d-au.currentTime)}
 if("mediaSession" in navigator&&d&&navigator.mediaSession.setPositionState)try{navigator.mediaSession.setPositionState({duration:d,position:Math.min(au.currentTime,d),playbackRate:1})}catch(e){}
 syncLyrics();checkSleep();
});
if("mediaSession" in navigator){const ms=navigator.mediaSession,h=(a,f)=>{try{ms.setActionHandler(a,f)}catch(e){}};
 h("play",()=>{dbg("kilit ekranı: çal");if(au.paused)toggle()});h("pause",()=>{dbg("kilit ekranı: duraklat");wantPlay=false;userPause=true;au.pause()});h("nexttrack",()=>{dbg("kilit ekranı: sonraki");next()});h("previoustrack",()=>{dbg("kilit ekranı: önceki");prev()});h("seekto",e=>seekTo(e.seekTime))}

/* ---------- equalizer ---------- */
