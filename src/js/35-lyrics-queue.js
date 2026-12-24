let lyrFor=null,lyrLines=null,lyrUser=0;
let ly=null;
const lrcT=x=>`[${String(Math.floor(x/60)).padStart(2,"0")}:${(x%60).toFixed(2).padStart(5,"0")}]`;
function startSync(id){
 const t=byId[id];if(!t)return;
 if(!t.lyr){toast("Önce sözleri yapıştır");return editTrack(id)}
 const L=parseLRC(t.lyr),lines=L?L.map(l=>l.s).filter(Boolean):t.lyr.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!lines.length)return toast("Söz satırı bulunamadı");
 ly={id,lines,st:[],i:0};
 if(cur!=id)playList([id],id);else{manual();au.currentTime=0;if(au.paused)toggle()}
 npMode="lyr";lyrFor=null;if(!np)openNP(true);else renderPlayer();
 toast("Satır başladığı an İşaretle'ye dokun");
}
function renderSync(){
 const el=$("npLyr");
 el.innerHTML=`<div class="sync"><div class="slines">${ly.lines.map((l,i)=>`<p class="${i<ly.i?"done":i==ly.i?"on":""}">${ly.st[i]!=null?`<small>${lrcT(ly.st[i])}</small> `:""}${esc(l)}</p>`).join("")}</div>
 <div class="sbt"><button data-sy="undo">Geri al</button><button data-sy="back">−5 sn</button><button data-sy="cancel">İptal</button><button data-sy="save">Kaydet</button><button class="mk" data-sy="mark">${ly.i<ly.lines.length?`İşaretle (${ly.i+1}/${ly.lines.length})`:"Bitti, kaydet"}</button></div></div>`;
 const on=el.querySelector(".slines p.on");if(on)on.scrollIntoView({block:"center"});
}
async function syncAct(k){
 const t=byId[ly.id];
 if(k=="mark"){if(ly.i>=ly.lines.length)return syncAct("save");ly.st[ly.i]=Math.max(0,au.currentTime-.15);ly.i++;haptic()}
 else if(k=="undo"){if(ly.i>0){ly.i--;const back=ly.st[ly.i];ly.st[ly.i]=null;manual();au.currentTime=Math.max(0,(back||0)-2)}}
 else if(k=="back"){manual();au.currentTime=Math.max(0,au.currentTime-5)}
 else if(k=="cancel"){ly=null;lyrFor=null;return renderPlayer()}
 else if(k=="save"){const out=ly.lines.map((l,i)=>ly.st[i]!=null?lrcT(ly.st[i])+l:null).filter(Boolean);
  if(!out.length)return toast("Henüz hiç satır işaretlemedin");
  t.lyr=out.join("\n");t.lyrSrc="Kendin";delete t.lyrMiss;await put("tracks",t);ly=null;lyrFor=null;toast(`Sözler senkronlandı (${out.length} satır)`);return renderPlayer()}
 renderSync();
}
function renderLyrics(){
 const t=byId[cur];if(!t)return;
 if(ly){if(ly.id==cur)return renderSync();ly=null;toast("Şarkı değişti, senkronlama iptal edildi")}
 if(lyrFor==t.id+"|"+(t.lyr||"").length)return;
 lyrFor=t.id+"|"+(t.lyr||"").length;lyrLines=parseLRC(t.lyr);
 const el=$("npLyr");
 if(lyrLines)el.innerHTML=lyrLines.map((l,i)=>`<p data-i="${i}">${esc(l.s)||"♪"}</p>`).join("")+'<div style="height:40%"></div>';
 else if(t.lyr)el.innerHTML=`<div style="margin-bottom:14px"><button class="pillbtn glass" data-sync>Satır satır senkronla</button></div><div class="plain">${esc(t.lyr)}</div>`;
 else el.innerHTML=`<div class="none">${lyrBusy.has(t.id)?"Sözler aranıyor…":"Bu şarkının sözü yok."}<br><br><button class="pillbtn glass" data-lyrfind>İnternette ara</button><br><br>Şarkıyla aynı adlı .lrc dosyasını da ekleyebilir ya da ⋯ → Düzenle'den sözleri yapıştırabilirsin.</div>`;
 if(t.lyr&&t.lyrSrc)el.insertAdjacentHTML("beforeend",`<p class="src">Sözler: ${esc(t.lyrSrc)}</p>`);
 el.scrollTop=0;syncLyrics(true);
}
let lyrIdx=-1;
function syncLyrics(force){
 if(ly)return;
 if(!np||npMode!="lyr"||!lyrLines)return;
 const ct=au.currentTime+.25;let i=-1;for(let k=0;k<lyrLines.length;k++){if(lyrLines[k].t<=ct)i=k;else break}
 if(i==lyrIdx&&!force)return;lyrIdx=i;
 const el=$("npLyr");el.querySelectorAll("p.on").forEach(p=>p.classList.remove("on"));
 const p=el.querySelector(`p[data-i="${i}"]`);if(!p)return;p.classList.add("on");
 if(Date.now()-lyrUser>3000)el.scrollTo({top:p.offsetTop-el.clientHeight*.35,behavior:force?"auto":"smooth"});
}
$("npLyr").addEventListener("click",async e=>{
 const sy=e.target.closest("[data-sy]");if(sy&&ly)return syncAct(sy.dataset.sy);
 if(e.target.closest("[data-sync]"))return startSync(cur);
 if(e.target.closest("[data-lyrfind]")){const t=byId[cur];if(!t)return;if(!online())return toast("İnternet bağlantısı yok");toast("Sözler aranıyor…",true);const ok=await fetchLyrics(t,true);toast(ok?"Sözler bulundu":"Söz bulunamadı");lyrFor=null;return renderPlayer()}const p=e.target.closest("p[data-i]");if(p&&lyrLines){seekTo(lyrLines[+p.dataset.i].t);lyrUser=0;if(au.paused)toggle()}});
["touchmove","wheel"].forEach(ev=>$("npLyr").addEventListener(ev,()=>lyrUser=Date.now(),{passive:true}));
{let lpT=0,lpFired=0;const el=$("npLyr"),clr=()=>{clearTimeout(lpT);lpT=0};
 el.addEventListener("touchstart",e=>{if(ly)return;const p=e.target.closest("p[data-i]"),pl=e.target.closest(".plain");if(!p&&!pl)return;clr();
  lpT=setTimeout(()=>{lpT=0;lpFired=Date.now();haptic();lyrPicker(cur,p?+p.dataset.i:null)},520)},{passive:true});
 ["touchmove","touchcancel"].forEach(ev=>el.addEventListener(ev,clr,{passive:true}));
 el.addEventListener("touchend",e=>{clr();if(Date.now()-lpFired<1500&&e.cancelable)e.preventDefault()},{passive:false});
 el.addEventListener("contextmenu",e=>e.preventDefault());
 el.addEventListener("click",e=>{if(Date.now()-lpFired<700){e.stopImmediatePropagation();e.preventDefault()}},true);}

/* ---------- queue view ---------- */
const QN=60;let qShown=QN,qKey=""; // rows drawn so far; more follow while scrolling
const queueKey=()=>[cur,qi,qShown,favs.has(cur),!!byId[cur]?.lost,queue.length,queue.slice(qi+1,qi+1+qShown).join()].join("|");
function queueSync(){if(qKey!=queueKey())renderQueue()}
const qRow=(id,i)=>`<div class="row qrow" data-qi="${qi+1+i}" data-id="${id}" role="button" tabindex="0"><i class="th">${artT(byId[id])}</i><div class="rt"><strong>${esc(byId[id].title)}</strong><small>${esc(byId[id].artist)}</small></div><button class="rm" data-qdel aria-label="Sıradan çıkar">${ICON.x}</button><span class="hd" aria-label="Sürükle">${ICON.grip}</span></div>`;
$("npQ").addEventListener("scroll",()=>{const el=$("npQ");if(npMode!="q"||el.scrollTop+el.clientHeight<el.scrollHeight-900)return;const up=queue.slice(qi+1);if(qShown>=up.length||el.querySelector(".lift"))return;
 el.insertAdjacentHTML("beforeend",up.slice(qShown,qShown+QN).map((id,i)=>qRow(id,qShown+i)).join(""));qShown+=QN;qKey=queueKey()},{passive:true});
function renderQueue(){
 const el=$("npQ"),t=byId[cur];if(!t){el.innerHTML="";return}
 const up=queue.slice(qi+1).filter(id=>byId[id]);
 el.innerHTML=`<div class="qh">Şimdi çalıyor</div>`+rowHTML(t,0,{thumb:1,sub:1})+`<div class="qh">Sıradaki · ${up.length}${up.length>1?`<button class="pillbtn glass" data-qshuf>${ICON.shuf}Karıştır</button><button class="pillbtn glass" data-qclear>Temizle</button>`:""}</div>`+
  (up.length?up.slice(0,qShown).map(qRow).join(""):`<div class="nores">Sıra boş</div>`);qKey=queueKey();
}
$("npQ").addEventListener("click",e=>{
 const r=e.target.closest(".row")||e.target.closest(".qh");if(!r)return;
 if(e.target.closest("[data-qshuf]")){queue=[...queue.slice(0,qi+1),...shuffled(queue.slice(qi+1))];saveQ();return renderQueue()}
 if(e.target.closest("[data-qclear]")){queue=queue.slice(0,qi+1);saveQ();toast("Sıra temizlendi");return renderQueue()}
 if(e.target.closest("[data-qdel]")){queue.splice(+r.dataset.qi,1);saveQ();renderQueue();return}
 if(e.target.closest("[data-more]"))return trackMenu(r.dataset.id,"queue");
 if(r.dataset.qi){qi=+r.dataset.qi;load(queue[qi],true)}else toggle();
});
function makeDrag(el,rowSel,done,inner){
 let drag=null;
 el.addEventListener("pointerdown",e=>{const h=e.target.closest(".hd");if(!h)return;const r=h.closest(rowSel);if(!r)return;e.preventDefault();drag={r};r.classList.add("lift");try{h.setPointerCapture(e.pointerId)}catch(_){}});
 el.addEventListener("pointermove",e=>{if(!drag)return;
  const L=el.querySelectorAll(rowSel);let a=0,z=L.length-1; // rows are in order: halve the list instead of measuring every row on every move
  while(a<=z){const m=a+z>>1,o=L[m],b=o.getBoundingClientRect();if(e.clientY<=b.top)z=m-1;else if(e.clientY>=b.bottom)a=m+1;else{if(o!=drag.r){if(e.clientY<b.top+b.height/2)o.before(drag.r);else o.after(drag.r)}break}}
  if(inner){const pb=el.getBoundingClientRect();if(e.clientY<pb.top+40)el.scrollTop-=8;if(e.clientY>pb.bottom-40)el.scrollTop+=8}
  else{if(e.clientY<90)window.scrollBy(0,-10);if(e.clientY>innerHeight-220)window.scrollBy(0,10)}});
 const end=()=>{if(!drag)return;drag.r.classList.remove("lift");drag=null;haptic();done([...el.querySelectorAll(rowSel)].map(r=>r.dataset.id))};
 el.addEventListener("pointerup",end);el.addEventListener("pointercancel",end);
}
makeDrag($("npQ"),".qrow",ids=>{queue=[...queue.slice(0,qi+1),...ids,...queue.slice(qi+1+ids.length)];saveQ();renderQueue()},true);
makeDrag($("tracks"),".row[data-id]",ids=>{const c=coll();if(c&&c.kind=="pl"){c.p.ids=ids.concat(c.p.ids.filter(i=>!ids.includes(i)));savePls();renderColl()}});

/* ---------- player ---------- */
