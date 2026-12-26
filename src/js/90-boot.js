(async()=>{
 tab="";go(cfg.start=="home"?"home":"feed",true);
 if("serviceWorker" in navigator&&!DESK)navigator.serviceWorker.register("sw.js").catch(()=>{});
 try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist()}catch(e){}
 db=await idb();
 if(db){
  const cs=await getAll("covers")||[];for(const c of cs){const s=c.s&&c.s.c?scheme(...rgb2hsl(...unhex(c.s.c))):c.s;covers[c.k]={...c,s,url:c.remote||URL.createObjectURL(c.blob),turl:c.thumb?URL.createObjectURL(c.thumb):null}}
  tracks=(await getAll("tracks")||[]).sort((a,b)=>a.added-b.added);
  const fl=await getAll("files")||[],fm={};fl.forEach(f=>fm[f.id]=f.blob);
  // songs from a music folder (Windows) have no stored copy: they play from their path, and folder sync removes them if the file is gone
  for(const t of tracks){if(t.path){delete t.lost;continue}if(fm[t.id])t.blob=fm[t.id];else if(t.blob)legacy.add(t.id);else t.lost=true}
 }
 fixTopic();build();
 const last=ls.get("last",null);
 if(last&&byId[last]){const al=albOf(byId[last].ak);if(!ls.get("view",null))view={t:"album",k:al.k};
  const sq=ls.get("q",null);queue=sq&&sq.ids&&sq.ids.includes(last)?sq.ids.filter(i=>byId[i]):al.ids.slice();qi=sq&&sq.ids&&sq.ids[sq.qi]===last?sq.ids.slice(0,sq.qi+1).filter(i=>byId[i]).length-1:queue.indexOf(last);
  cur=last;mediaMeta();const pos=ls.get("pos",null);resumeAt=pos&&pos.id==last&&pos.t>2?pos.t:0}
 dbg("iOS "+(iosVer()||"?")+(standalone()?" · ana ekran":" · tarayıcı")+" · açılış · ses oturumu: "+((navigator.audioSession&&navigator.audioSession.type)||"yok")+(cur?" · bekleyen: "+(byId[cur].title||"").slice(0,24):""));
 applyCfg();
 tab="";go(cfg.start=="home"?"home":"feed",true);
 if(TA){setTimeout(()=>{syncFolders();watchFolders()},1200);setTimeout(()=>checkUpdate(false),6000);setInterval(()=>{if(!updInfo&&online())checkUpdate(false)},6*36e5)}
 setTimeout(()=>{if(cfg.autometa)autoMeta(tracks)},20000);
 // the page is only drawn again if a cover really changed, otherwise it would jump under the finger 3 seconds after opening
 setTimeout(()=>migrateFiles().then(checkFiles).then(migrateViz).then(migrateCovers).then(async n=>n+await cropOldCovers()).then(async n=>{await checkCovers();if(n){bgK=null;$("heroArt").dataset.k="";$("mArt").dataset.k="";render()}}),2500);
})();
