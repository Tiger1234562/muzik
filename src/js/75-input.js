document.addEventListener("keydown",e=>{
 const tg=e.target;if(tg&&(tg.tagName=="INPUT"&&!/range|checkbox/.test(tg.type)||tg.tagName=="TEXTAREA"))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()=="f"){e.preventDefault();openNP(false);go("search");setTimeout(()=>$("q").focus(),50);return}
 if(e.ctrlKey||e.metaKey||e.altKey)return;
 const seekBy=d=>{if(!cur||!au.duration)return;seekTo(Math.max(0,Math.min(au.duration-.5,au.currentTime+d)))};
 if(e.code=="Space"&&!(tg&&tg.tagName=="BUTTON")){e.preventDefault();toggle()}
 else if(e.key=="ArrowRight"){e.preventDefault();e.shiftKey?next():seekBy(5)}
 else if(e.key=="ArrowLeft"){e.preventDefault();e.shiftKey?prev(true):seekBy(-5)}
 else if(e.key.toLowerCase()=="l"&&cur){if(!np)openNP(true);npMode=npMode=="lyr"?"art":"lyr";renderPlayer()}
 else if(e.key.toLowerCase()=="s"&&cur)$("npShuf").click();
 else if(e.key=="ArrowUp"){e.preventDefault();setVol(vol+.05);toast("Ses %"+Math.round(vol*100))}
 else if(e.key=="ArrowDown"){e.preventDefault();setVol(vol-.05);toast("Ses %"+Math.round(vol*100))}
 else if(e.key.toLowerCase()=="m"){muted=!muted;applyVol(true);toast(muted?"Ses kapalı":"Ses açık")}
 else if(e.key=="Escape"){if($("sheet").classList.contains("open"))sheet(null);else if(document.documentElement.classList.contains("minimode"))miniMode(false);else if($("dlg").classList.contains("open"))closeDlg();else if(np)openNP(false)}
});
$("hAdd").onclick=pick;
let swallow=null;const swallowOn=el=>{swallow=el;setTimeout(()=>{if(swallow==el)swallow=null},700)};
document.addEventListener("click",e=>{
 if(swallow&&swallow.contains(e.target)){swallow=null;e.stopPropagation();e.preventDefault();return}
 if(selMode){const r=e.target.closest(".row[data-id]");if(r&&!r.closest("#npQ,.dlgc,#selbar")){e.stopPropagation();e.preventDefault();sel.has(r.dataset.id)?sel.delete(r.dataset.id):sel.add(r.dataset.id);updateSel();return}}
 if(e.target.closest(".hd"))return;
 if(e.target.closest("[data-add]"))return pick();
 const r=e.target.closest(".row[data-id]");
 if(r&&!r.closest("#npQ")){
  const box=r.closest("[data-q],[data-ctx]");
  if(e.target.closest("[data-more]"))return trackMenu(r.dataset.id,box?.dataset.ctx);
  if(cur==r.dataset.id&&!r.closest("[data-ctx=queue]"))return toggle();
  const ids=box&&box.dataset.q?box.dataset.q.split(","):[r.dataset.id];
  return playList(ids,r.dataset.id);
 }
},true);
{ // long press on rows opens the menu
 let lp=null,sx=0,sy=0;
 document.addEventListener("pointerdown",e=>{const r=e.target.closest(".row[data-id]");if(selMode||!r||e.target.closest("button,.hd"))return;sx=e.clientX;sy=e.clientY;
  lp=setTimeout(()=>{lp=null;swallowOn(r);haptic();trackMenu(r.dataset.id,r.closest("[data-ctx]")?.dataset.ctx)},550)});
 document.addEventListener("pointermove",e=>{if(lp&&(Math.abs(e.clientX-sx)>8||Math.abs(e.clientY-sy)>8)){clearTimeout(lp);lp=null}});
 ["pointerup","pointercancel"].forEach(ev=>document.addEventListener(ev,()=>{if(lp){clearTimeout(lp);lp=null}}));
}
$("hBody").addEventListener("click",e=>{
 const s=e.target.closest("[data-lib]");if(s){keepScroll();lib=s.dataset.lib;libArtist=null;ls.set("lib",lib);renderHome();restoreScroll();return}
 if(e.target.closest("[data-sort]")){const opts=SORTS[lib];return sheet([{title:"Sırala"},...opts.map(([k,l])=>({label:l,sel:sorts[lib]==k,run:()=>{sorts[lib]=k;ls.set("sorts",sorts);renderHome()}}))])}
 if(e.target.closest("[data-newpl]"))return newPlaylist();
 if(e.target.closest("[data-artback]")){libArtist=null;renderHome();return restoreScroll()}
 const gr=e.target.closest("[data-genre]");if(gr)return openColl({t:"genre",id:gr.dataset.genre});
 const ar=e.target.closest("[data-artist]");if(ar){keepScroll();libArtist=ar.dataset.artist;window.scrollTo(0,0);return renderHome()}
 if(e.target.closest("[data-artplay],[data-artshuf]")){const r=artists().find(x=>x.name==libArtist);if(!r)return;return playList([...r.albums.flatMap(a=>a.ids),...(r.extra||[])],null,!!e.target.closest("[data-artshuf]"))}
 if(e.target.closest("[data-wrapped]"))return openWrapped();
 if(e.target.closest("[data-hist]"))return histPanel();
 const cl=e.target.closest("[data-cal]");if(cl){const k=cl.dataset.cal,d=new Date(k+"T12:00:00"),sec=(daily||{})[k]||0,pl=hist.filter(([,ts])=>dayKey(ts)==k).length;
  return toast(`${d.getDate()} ${TRM[d.getMonth()]} ${["Paz","Pzt","Sal","Çar","Per","Cum","Cmt"][d.getDay()]} · ${[sec>=60?Math.round(sec/60)+" dk":"",pl?pl+" çalma":""].filter(Boolean).join(" · ")||"dinleme yok"}`)}
 if(e.target.closest("[data-albview]")){cfg.albView=cfg.albView=="list"?"grid":"list";saveCfg();return renderHome()}
 if(e.target.closest("[data-randalb]")){const a=albums[Math.floor(Math.random()*albums.length)];openColl({t:"album",k:a.k});return playList(a.ids,a.ids[0],false)}
 if(e.target.closest("[data-selstart]"))return enterSel(null);
 if(e.target.closest("[data-allshuf]"))return playList(tracks.map(t=>t.id),null,true);
 const c=e.target.closest(".card[data-k],.row[data-k]");if(c)return openColl({t:"album",k:c.dataset.k});
 const p=e.target.closest(".card[data-pl]");if(p)return openColl({t:"pl",id:p.dataset.pl});
});
const cardNav=e=>{const c=e.target.closest(".card[data-k]");if(c)return openColl({t:"album",k:c.dataset.k});
 const p=e.target.closest(".card[data-pl]");if(p)return openColl({t:"pl",id:p.dataset.pl});
 const m=e.target.closest(".card[data-mix]");if(m)return openColl({t:"mix",id:m.dataset.mix});
 const g=e.target.closest("[data-genre]");if(g)return openColl({t:"genre",id:g.dataset.genre})};
$("fBody").addEventListener("click",e=>{if(e.target.closest("[data-wrapped]"))return openWrapped();if(e.target.closest("[data-feededit]"))return feedEdit();cardNav(e)});$("moreBy").addEventListener("click",cardNav);
let qT=0;$("q").addEventListener("input",()=>{clearTimeout(qT);qT=setTimeout(renderSearch,140)});
const saveSearch=()=>{const q=$("q").value.trim();if(!q)return;srch=[q,...srch.filter(x=>x.toLocaleLowerCase("tr")!=q.toLocaleLowerCase("tr"))].slice(0,8);ls.set("srch",srch)};
$("sF").addEventListener("click",e=>{const b=e.target.closest("[data-sf]");if(b){sFilter=b.dataset.sf;renderSearch()}});
$("resA").addEventListener("click",e=>{
 const ar=e.target.closest("[data-artist]");if(ar){saveSearch();lib="artists";libArtist=ar.dataset.artist;ls.set("lib",lib);return go("home")}
 const sq=e.target.closest("[data-sq]");if(sq){$("q").value=sq.dataset.sq;return renderSearch()}
 if(e.target.closest("[data-sqclear]")){srch=[];ls.set("srch",srch);return renderSearch()}
 const c=e.target.closest(".card[data-k]");if(c){saveSearch();openColl({t:"album",k:c.dataset.k})}});
$("res").addEventListener("click",saveSearch,true);
$("q").addEventListener("keydown",e=>{if(e.key=="Enter"){saveSearch();$("q").blur()}});
$("bigPlay").onclick=()=>{const c=coll();if(!c||!c.ids.length)return;if(cur&&c.ids.includes(cur))toggle();else playList(c.ids,c.ids[0],false)};
$("shufPlay").onclick=()=>{const c=coll();if(c&&c.ids.length)playList(c.ids,null,true)};
$("cStar").onclick=()=>{const c=coll();if(!c||c.kind!="album")return;haptic();favAlb.has(c.k)?favAlb.delete(c.k):favAlb.add(c.k);saveFavs();renderColl();toast(favAlb.has(c.k)?"Albüm favorilere eklendi":"Favorilerden çıkarıldı")};
$("cArtist").onclick=()=>{const c=coll();if(c&&c.kind=="album"){lib="artists";libArtist=c.artist;go("home")}};
$("cAdd").onclick=()=>{const c=coll();if(c&&c.ids.length)plPicker(c.ids)};$("cMore").onclick=collMenu;$("hMore").onclick=collMenu;$("hSet").onclick=()=>settings();$("fSet").onclick=()=>settings();
$("mPlay").onclick=e=>{e.stopPropagation();toggle()};
$("mNext").onclick=e=>{e.stopPropagation();next()};
$("mini").onclick=e=>{if(e.target.closest("button"))return;openNP(true)};
$("mini").onkeydown=e=>{if(e.key=="Enter")openNP(true)};
$("npClose").onclick=()=>openNP(false);
$("npMore").onclick=()=>cur&&trackMenu(cur,"np");
$("npArtist").onclick=()=>{const t=byId[cur];if(!t)return;openNP(false);lib="artists";libArtist=albOf(t.ak)?.artist||t.artist;ls.set("lib",lib);go("home")};
$("npAlbum").onclick=()=>{const t=byId[cur];if(!t)return;openNP(false);openColl({t:"album",k:t.ak})};
$("npPlay").onclick=toggle;$("npNext").onclick=()=>next();$("npPrev").onclick=()=>prev();
$("npShuf").onclick=()=>{shuffle=!shuffle;ls.set("shuffle",shuffle);if(queue.length&&cur){const rest=queue.slice(qi+1);queue=[...queue.slice(0,qi+1),...(shuffle?shuffled(rest):(()=>{const after=queueBase.slice(queueBase.indexOf(cur)+1);const ord=after.filter(i=>rest.includes(i));return ord.concat(rest.filter(i=>!ord.includes(i)))})())];saveQ()}renderPlayer();toast(shuffle?"Karışık çalma açık":"Karışık çalma kapalı")};
$("npRep").onclick=()=>{repeat=(repeat+1)%3;ls.set("repeat",repeat);saveQ();renderPlayer();toast(["Tekrar kapalı","Hepsini tekrarla","Bu şarkıyı tekrarla"][repeat])};
$("npFav").onclick=()=>{if(!cur)return;haptic();favs.has(cur)?favs.delete(cur):favs.add(cur);saveFavs();render();toast(favs.has(cur)?"Favorilere eklendi":"Favorilerden çıkarıldı")};
$("bLyr").onclick=()=>{npMode=npMode=="lyr"?"art":"lyr";lyrFor=null;lyrIdx=-1;renderPlayer()};
$("bQ").onclick=()=>{qShown=QN;npMode=npMode=="q"?"art":"q";renderPlayer()};
$("bViz").onclick=()=>{npMode=npMode=="viz"?"art":"viz";renderPlayer();if(npMode=="viz")analyze(byId[cur])};
$("bSleep").onclick=sleepMenu;$("bEq").onclick=eqPanel;
const seek=$("seek");
seek.addEventListener("input",()=>{seeking=true;drawWave();const d=au.duration||0;seek.style.setProperty("--p",seek.value/10+"%");$("tCur").textContent=fmt(seek.value/1000*d)});
seek.addEventListener("change",()=>{const d=au.duration||0;if(d)seekTo(seek.value/1000*d);seeking=false;lyrUser=0});
$("back").onclick=()=>{if(selMode)return exitSel();if(np)return openNP(false);if($("dlg").classList.contains("open"))return closeDlg();
 const st=navStack.pop();if(st){keepScroll();view=st.view;lib=st.lib;libArtist=st.libArtist;if(st.tab=="coll"&&!coll())st.tab="home";go(st.tab,true,true);return}
 if(tab=="home"&&libArtist){libArtist=null;return renderHome()}if(tab!=cfg.start)go(cfg.start,true)};
$("sheetBg").onclick=()=>sheet(null);
$("tFeed").onclick=()=>go("feed");$("tHome").onclick=()=>go("home");$("tColl").onclick=()=>go("coll");$("tSearch").onclick=()=>go("search");

/* ---------- audio analysis: waveform + visualizer data (offline, never touches the playing audio) ---------- */
