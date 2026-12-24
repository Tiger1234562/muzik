let sbTimer=0,sbWake=null,sbAuto=false,sbCtlT=0;
async function sbLock(){try{if(navigator.wakeLock&&!sbWake){const w=await navigator.wakeLock.request("screen");if(sbWake||!$("sb")?.classList.contains("open"))return w.release();sbWake=w;w.addEventListener("release",()=>{if(sbWake==w)sbWake=null})}}catch(e){}}
function openSB(auto){
 let el=$("sb");
 if(!el){document.body.insertAdjacentHTML("beforeend",`<div class="sb" id="sb"><div class="sbin" id="sbIn"><div class="sbleft"><div class="sbclock" id="sbT"></div><div class="sbdate" id="sbD"></div></div><div class="sbnow"><i class="sbcv" id="sbC"></i><div><b id="sbTi"></b><small id="sbAr"></small></div></div></div>
  <div class="sbctl"><button data-sb="red" aria-label="Gece kırmızısı">●</button><button data-sb="prev" aria-label="Önceki">⏮</button><button data-sb="play" aria-label="Çal/duraklat">⏯</button><button data-sb="next" aria-label="Sonraki">⏭</button><button data-sb="close" aria-label="Kapat">✕</button></div></div>`);el=$("sb");
  el.addEventListener("click",e=>{const b=e.target.closest("[data-sb]");
   if(!b){el.classList.toggle("ctl");clearTimeout(sbCtlT);sbCtlT=setTimeout(()=>el.classList.remove("ctl"),5000);return}
   const k=b.dataset.sb;clearTimeout(sbCtlT);sbCtlT=setTimeout(()=>el.classList.remove("ctl"),5000);
   if(k=="close")closeSB();else if(k=="play")toggle();else if(k=="next")next();else if(k=="prev")prev();else if(k=="red"){el.classList.toggle("red");ls.set("sbRed",el.classList.contains("red"))}});
 }
 el.classList.toggle("red",!!ls.get("sbRed",false));el.classList.add("open");sbAuto=!!auto;
 const tick=()=>{const d=new Date();$("sbT").textContent=d.toLocaleTimeString("tr",{hour:"2-digit",minute:"2-digit"});$("sbD").textContent=d.toLocaleDateString("tr",{weekday:"long",day:"numeric",month:"long"});
  const t=byId[cur];$("sbTi").textContent=t?t.title:"";$("sbAr").textContent=t?t.artist+(au.paused?" · duraklatıldı":""):"";const k=t?t.ak+(covers[t.ak]?.url||""):"";if($("sbC").dataset.k!=k){$("sbC").dataset.k=k;$("sbC").innerHTML=t?art(albOf(t.ak)):""}
  if(d.getSeconds()==0)$("sbIn").style.transform=`translate(${Math.round(Math.random()*16-8)}px,${Math.round(Math.random()*16-8)}px)`};
 tick();clearInterval(sbTimer);sbTimer=setInterval(tick,1000);sbLock();
}
function closeSB(){const el=$("sb");if(!el)return;el.classList.remove("open","ctl");clearInterval(sbTimer);try{sbWake&&sbWake.release()}catch(e){}sbWake=null}
document.addEventListener("visibilitychange",()=>{if(!document.hidden&&$("sb")?.classList.contains("open"))sbLock()});
matchMedia("(orientation: landscape)").addEventListener("change",e=>{
 if(e.matches&&cfg.sbAuto&&cur&&!au.paused)openSB(true);else if(!e.matches&&sbAuto&&$("sb")?.classList.contains("open"))closeSB();
});

/* ---------- multi-select ---------- */
let selMode=false,sel=new Set();
function enterSel(id){selMode=true;document.documentElement.classList.add("selmode");if(id)sel.add(id);if(np)openNP(false);sheet(null);updateSel();haptic()}
function exitSel(){selMode=false;sel.clear();document.documentElement.classList.remove("selmode");document.querySelectorAll(".row.sel").forEach(r=>r.classList.remove("sel"))}
function updateSel(){
 $("selN").textContent=sel.size?`${sel.size} şarkı seçili`:"Şarkılara dokun";
 document.querySelectorAll(".row[data-id]").forEach(r=>r.classList.toggle("sel",sel.has(r.dataset.id)));
 const allFav=sel.size&&[...sel].every(i=>favs.has(i));
 $("selA").innerHTML=[["next",ICON.next,"Sıradaki"],["queue",ICON.queue,"Sıraya"],["pl",ICON.list,"Playlist"],["fav",ICON.star,allFav?"Favoriden çık":"Favori"],["edit",ICON.edit,"Düzenle"],["del",ICON.trash,"Sil"]]
  .map(([k,ic,l])=>`<button data-sa="${k}" class="${k=="del"?"warn":""}" ${sel.size?"":"disabled style=\"opacity:.4\""}>${ic}${l}</button>`).join("");
}
function viewIds(){
 const boxes=tab=="coll"?[$("tracks")]:tab=="search"?[$("res")]:tab=="feed"?[...$("fBody").querySelectorAll("[data-q]")]:[...$("hBody").querySelectorAll("[data-q]")];
 return[...new Set(boxes.flatMap(b=>(b.dataset.q||"").split(",").filter(i=>byId[i])))];
}
$("selbar").addEventListener("click",e=>{
 if(e.target.closest("[data-sx]"))return exitSel();
 if(e.target.closest("[data-sall]")){const ids=viewIds();if(ids.length&&ids.every(i=>sel.has(i)))ids.forEach(i=>sel.delete(i));else ids.forEach(i=>sel.add(i));return updateSel()}
 const b=e.target.closest("[data-sa]");if(!b||!sel.size)return;const ids=[...sel],k=b.dataset.sa;
 if(k=="next"){playNext(ids);exitSel()}
 else if(k=="queue"){addQueue(ids);exitSel()}
 else if(k=="pl"){exitSel();plPicker(ids)}
 else if(k=="fav"){const all=ids.every(i=>favs.has(i));ids.forEach(i=>all?favs.delete(i):favs.add(i));saveFavs();toast(all?`${ids.length} şarkı favorilerden çıktı`:`${ids.length} şarkı favorilere eklendi`);exitSel();render()}
 else if(k=="edit")bulkEdit(ids);
 else if(k=="del")sheet([{title:`${ids.length} şarkı silinecek`},{label:`${ids.length} şarkıyı sil`,icon:ICON.trash,warn:1,run:()=>{exitSel();removeIds(ids)}}]);
});
function bulkEdit(ids){
 const ts=ids.map(i=>byId[i]).filter(Boolean),same=k=>ts.every(t=>t[k]==ts[0][k])?ts[0][k]:"";
 form(`${ts.length} şarkıyı düzenle`,[{k:"artist",label:"Sanatçı",v:same("artist"),ph:"Değiştirme"},{k:"album",label:"Albüm",v:same("album"),ph:"Değiştirme"},{k:"albumArtist",label:"Albüm sanatçısı",v:same("albumArtist"),ph:"Değiştirme"},{k:"genre",label:"Tür",v:same("genre"),ph:"Değiştirme"},{k:"year",label:"Yıl",type:"number",v:same("year"),ph:"Değiştirme"}],
  async v=>{
   for(const t of ts){
    const single=t.ak.includes("\u0001single\u0001"),old=t.ak;
    if(v.artist)t.artist=v.artist;if(v.albumArtist)t.albumArtist=v.albumArtist;if(v.genre)t.genre=v.genre;if(v.year)t.year=v.year.slice(0,4);
    const alb=v.album||(single?"":t.album);t.album=alb||t.title;t.ak=keyFor(alb,t.albumArtist,t.artist,t.title);
    await put("tracks",t);await moveCover(old,t.ak);moveAlb(old,t.ak);
   }
   exitSel();mixCache=null;build();render();toast(`${ts.length} şarkı güncellendi`);
  },"Boş bıraktığın alanlar değişmez. Değişiklikler sadece Oynatıcı'da geçerli.");
}

/* ---------- iPhone touches ---------- */
function haptic(){try{$("hapL").click()}catch(e){}}
if(window.visualViewport){const vv=visualViewport,kb=()=>document.documentElement.style.setProperty("--kb",Math.max(0,innerHeight-vv.height-vv.offsetTop)+"px");vv.addEventListener("resize",kb);vv.addEventListener("scroll",kb)}
{ // swipe from the left edge = back, like a native iPhone app
 let sx=null,sy=0,done=false;
 document.addEventListener("touchstart",e=>{const t=e.touches[0];sx=null;if(t.clientX>22||np||$("dlg").classList.contains("open")||$("sheet").classList.contains("open")||$("wr")?.classList.contains("open")||$("sb")?.classList.contains("open")||selMode||e.target.closest(".hs,.qp,.seg,.seek,.mini,input"))return;sx=t.clientX;sy=t.clientY;done=false},{passive:true});
 document.addEventListener("touchmove",e=>{if(sx==null||done)return;const t=e.touches[0];if(Math.abs(t.clientY-sy)>50){sx=null;return}if(t.clientX-sx>70){done=true;haptic();$("back").click()}},{passive:true});
}

{ // row swipe actions
 let r=null,x0=0,y0=0,dx=0,mode=0;
 const boxes=["tracks","hBody","res","fBody"].map(id=>$(id)),on=(ev,f,o)=>boxes.forEach(b=>b.addEventListener(ev,f,o));
 on("touchstart",e=>{const row=e.target.closest(".row[data-id]");r=null;mode=0;if(selMode)return;
  if(!row||row.closest(".qp,#npQ,.dlgc")||e.target.closest("button,.hd")||e.touches[0].clientX<24)return;r=row;x0=e.touches[0].clientX;y0=e.touches[0].clientY;dx=0},{passive:true});
 on("touchmove",e=>{if(!r)return;const t=e.touches[0],ddx=t.clientX-x0,ddy=t.clientY-y0;
  if(!mode){if(Math.abs(ddy)>10){r=null;return}if(Math.abs(ddx)>12&&Math.abs(ddx)>Math.abs(ddy)*1.5)mode=1;else return}
  e.preventDefault();dx=Math.max(-150,Math.min(150,ddx*.85));r.style.transition="none";r.style.transform=`translateX(${dx}px)`;
  r.style.background=dx>80?"rgba(52,199,89,.45)":dx<-80?"rgba(10,132,255,.45)":"rgba(255,255,255,.12)"},{passive:false});
 const end=()=>{if(!r||!mode){r=null;return}const row=r,id=row.dataset.id;r=null;swallowOn(row);
  row.style.transition="transform .25s,background .25s";row.style.transform="";setTimeout(()=>{row.style.background="";row.style.transition=""},260);
  if(dx>80){haptic();playNext([id])}else if(dx<-80){haptic();addQueue([id])}};
 on("touchend",end);on("touchcancel",end);
}

/* ---------- gestures ---------- */
{ // swipe the mini player left/right to skip
 let x0=0,y0=0,dx=0,on=false,id=null;const mv=$("mv");
 $("mini").addEventListener("pointerdown",e=>{if(e.target.closest("button"))return;x0=e.clientX;y0=e.clientY;dx=0;on=false;id=e.pointerId});
 $("mini").addEventListener("pointermove",e=>{if(id!==e.pointerId)return;const ddx=e.clientX-x0,ddy=e.clientY-y0;
  if(!on&&Math.abs(ddx)>10&&Math.abs(ddx)>Math.abs(ddy)){on=true;mv.classList.add("drag");try{$("mini").setPointerCapture(id)}catch(_){}}
  if(!on&&ddy<-35&&Math.abs(ddy)>Math.abs(ddx)*1.5){id=null;swallowOn($("mini"));openNP(true);return}
  if(on){dx=ddx;mv.style.transform=`translateX(${dx}px)`;mv.style.opacity=1-Math.min(.6,Math.abs(dx)/250)}});
 const end=()=>{if(id==null)return;id=null;mv.classList.remove("drag");mv.style.transform="";mv.style.opacity="";
  if(on){swallowOn($("mini"));if(dx<-60){haptic();next()}else if(dx>60){haptic();prev(true)}}on=false};
 $("mini").addEventListener("pointerup",end);$("mini").addEventListener("pointercancel",end);
}
{ // now playing: pull down (or flick) to close, swipe the cover left/right to skip
 const el=$("np"),art=$("npArt");let y0=null,x0=0,dx=0,dy=0,t0=0,mode="",onArt=false;
 const base=()=>el.classList.contains("paused")?" scale(.88)":"";
 const reset=()=>{y0=null;mode="";el.classList.remove("drag")};
 el.addEventListener("touchstart",e=>{const t=e.target;if(e.touches.length>1||t.closest(".pane,.seek,.npbar,.ctr")){y0=null;return}y0=e.touches[0].clientY;x0=e.touches[0].clientX;dx=dy=0;mode="";t0=Date.now();onArt=!!t.closest(".npart")},{passive:true});
 el.addEventListener("touchmove",e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;dx=e.touches[0].clientX-x0;
  if(!mode){if(Math.abs(dx)<8&&Math.abs(dy)<8){if(e.cancelable)e.preventDefault();return}if(onArt&&Math.abs(dx)>Math.abs(dy)*1.2)mode="skip";else if(dy>0&&dy>Math.abs(dx))mode="close";else{y0=null;return}}
  if(e.cancelable)e.preventDefault();
  if(mode=="close"){el.classList.add("drag");el.style.transform=`translateY(${Math.max(0,dy)}px)`}
  else{art.style.transition="none";art.style.transform=`translateX(${dx}px) rotate(${(dx/45).toFixed(2)}deg)`+base();art.style.opacity=1-Math.min(.5,Math.abs(dx)/500)}},{passive:false});
 const back=()=>{art.style.transition="";art.style.transform="";art.style.opacity=""};
 el.addEventListener("touchend",()=>{if(y0==null)return;const m=mode,fast=ms=>Date.now()-t0<ms;reset();
  if(m=="close"){if(dy>120||dy>45&&fast(220)){haptic();openNP(false)}else el.style.transform="";return}
  if(m!="skip")return;
  if(!(Math.abs(dx)>90||Math.abs(dx)>35&&fast(240))||queue.length<2)return back();
  const d=dx<0?-1:1;haptic();if(!cfg.anim){back();d<0?next():prev(true);return}
  art.style.transition="transform .16s ease-in,opacity .16s";art.style.transform=`translateX(${d*115}%) rotate(${d*8}deg)`+base();art.style.opacity=0;
  setTimeout(()=>{d<0?next():prev(true);art.style.transition="none";art.style.transform=`translateX(${-d*55}%)`+base();void art.offsetWidth;art.style.transition="transform .34s cubic-bezier(.2,.8,.2,1),opacity .25s";art.style.transform="";art.style.opacity="";setTimeout(()=>{if(y0==null)back()},360)},160)});
 el.addEventListener("touchcancel",()=>{if(y0==null)return;reset();el.style.transform="";back()});
}
{ // menus: pull down to close
 const el=$("sheet");let y0=null,dy=0,t0=0;
 el.addEventListener("touchstart",e=>{y0=el.scrollTop<=0&&e.touches.length==1?e.touches[0].clientY:null;dy=0;t0=Date.now()},{passive:true});
 el.addEventListener("touchmove",e=>{if(y0==null)return;dy=e.touches[0].clientY-y0;if(dy>0&&e.cancelable)e.preventDefault(); // claim the gesture from the first move, or the browser starts scrolling and cancels it
  if(dy<6&&!el.style.transform){if(dy<-6)y0=null;return}el.style.transition="none";el.style.transform=`translate(-50%,${Math.max(0,dy)}px)`},{passive:false});
 const end=()=>{if(y0==null)return;y0=null;if(!el.style.transform)return;void el.offsetWidth;el.style.transition="";el.style.transform="";if(dy>90||dy>35&&Date.now()-t0<220){haptic();sheet(null)}};
 el.addEventListener("touchend",end);el.addEventListener("touchcancel",end);
}

/* ---------- start ---------- */
