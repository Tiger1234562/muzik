const scrollMem={};const memKey=()=>tab=="home"?"h:"+lib+":"+(libArtist||""):tab=="coll"?"c:"+JSON.stringify(view):tab;
const keepScroll=()=>{scrollMem[memKey()]=window.scrollY};const restoreScroll=()=>{const y=scrollMem[memKey()]||0;let g=0;while(y>document.documentElement.scrollHeight-innerHeight&&g++<40){const st=[...document.querySelectorAll(".more-sent")].find(x=>x.offsetParent);if(!st)break;moreRows(st)}window.scrollTo(0,y)};
let navStack=[];
function go(v,noPush,noKeep){
 if(v=="coll"&&!coll())v="home";
 if(!noPush&&tab&&tab!=v){navStack.push({tab,view,lib,libArtist});if(navStack.length>40)navStack.shift()}
 if(!noKeep)keepScroll();tab=v;$("app").className="app"+(v=="coll"?"":" "+v)+(cur?" hasmini":"");
 [["tFeed","feed"],["tHome","home"],["tColl","coll"],["tSearch","search"]].forEach(([b,k])=>$(b).classList.toggle("on",k==v));
 render();restoreScroll();
 if(v=="search"){if(DESK)setTimeout(()=>$("q").focus(),60);else if(!noPush&&!$("q").value)$("q").focus({preventScroll:true})} // iPhone opens the keyboard only right inside the tap
}
function openNP(o){np=o;document.documentElement.classList.toggle("npopen",!!o);if(o){wantAnalyze();const d=au.duration||byId[cur]?.dur||0,ct=au.getAttribute("src")?au.currentTime:resumeAt,p=d?ct/d:0;$("seek").value=Math.round(p*1000);$("seek").style.setProperty("--p",p*100+"%");$("tCur").textContent=fmt(ct);$("tLeft").textContent="-"+fmt(d-ct)}$("np").classList.toggle("open",o);$("np").setAttribute("aria-hidden",!o);$("np").style.transform="";lyrFor=null;if(o)qShown=QN;
 if(!o&&!underDirty&&!document.documentElement.classList.contains("wide")){renderPlayer();const c=coll();theme(c?c.s:null)}else render()}
function openColl(v){keepScroll();navStack.push({tab,view,lib,libArtist});view=v;ls.set("view",v);scrollMem["c:"+JSON.stringify(v)]=0;go("coll",true,true)}

/* ---------- toast, sheet, dialog ---------- */
function toast(m,stay){const e=$("toast");e.textContent=m;e.classList.add("show");clearTimeout(toast.h);if(!stay)toast.h=setTimeout(()=>e.classList.remove("show"),1900)}
function sheet(items){
 if(!items){$("sheet").classList.remove("open");$("sheetBg").classList.remove("open");return}
 $("sheet").innerHTML=items.map((it,i)=>it.title?`<div class="st">${esc(it.title)}</div>`:`<button data-s="${i}" class="${it.warn?"warn":""}${it.sel?" sel":""}" role="menuitem">${it.icon||""}<span>${esc(it.label)}</span></button>`).join("");
 $("sheet").onclick=e=>{const b=e.target.closest("button");if(!b)return;const it=items[+b.dataset.s];
  if(it.warn&&!b.classList.contains("arm")){b.classList.add("arm");b.querySelector("span").textContent="Emin misin? Tekrar dokun";return}
  sheet(null);it.run()};
 $("sheet").scrollTop=0;$("sheet").classList.add("open");$("sheetBg").classList.add("open");
}
function dialog(html,mount){
 const box=$("dlgc");box.innerHTML=html;$("dlg").classList.add("open");dlgAt=Date.now();
 box.onclick=e=>{if(e.target.closest("[data-close]"))closeDlg()};
 mount&&mount(box);
 setTimeout(()=>box.querySelector("input[type=text]")?.focus(),80);
}
function closeDlg(){$("dlg").classList.remove("open");const b=$("dlgc"),c=b.cloneNode(false);b.replaceWith(c)}
let dlgAt=0;$("dlg").addEventListener("click",e=>{if(e.target.id=="dlg"&&Date.now()-dlgAt>500)closeDlg()});
function form(title,fields,save,hint){
 const f=fields.map(x=>x.type=="image"?`<label>${x.label}</label><div class="imgf"><i id="fImg">${x.preview||""}</i><button class="pillbtn glass" type="button" data-img>Görsel seç</button></div>`:
  x.type=="textarea"?`<label for="f_${x.k}">${x.label}</label><textarea id="f_${x.k}" placeholder="${esc(x.ph||"")}">${esc(x.v)}</textarea>`:
  `<label for="f_${x.k}">${x.label}</label><input type="${x.type||"text"}" id="f_${x.k}" value="${esc(x.v)}" placeholder="${esc(x.ph||"")}" ${x.type=="number"?'inputmode="numeric"':""}>`).join("");
 dialog(`<h3>${esc(title)}</h3><form id="frm">${f}${hint?`<p class="hint">${hint}</p>`:""}<div class="dlgb"><button type="button" class="glass" data-close>Vazgeç</button><button type="submit" class="ok">Kaydet</button></div></form>`,box=>{
  let img=null;
  box.querySelector("[data-img]")?.addEventListener("click",()=>{$("imgFile").onchange=e=>{const fl=e.target.files[0];e.target.value="";if(!fl)return;img=fl;box.querySelector("#fImg").innerHTML=`<img class="cover" src="${URL.createObjectURL(fl)}" alt="">`};$("imgFile").click()});
  box.querySelector("#frm").addEventListener("submit",async e=>{e.preventDefault();const v={};fields.forEach(x=>{if(x.type!="image")v[x.k]=box.querySelector("#f_"+x.k).value.trim()});v.img=img;closeDlg();await save(v)});
 });
}

/* ---------- menus ---------- */
function plPicker(ids){
 sheet([{title:"Playlist'e ekle"},{label:"Yeni playlist",icon:ICON.add,run:()=>newPlaylist(ids)},
  ...pls.map(p=>({label:p.name,icon:ICON.list,run:()=>{const add=ids.filter(i=>!p.ids.includes(i));p.ids.push(...add);savePls();render();toast(add.length?`"${p.name}" listesine eklendi`:"Zaten listede")}}))]);
}
function newPlaylist(ids=[]){
 form("Yeni playlist",[{k:"name",label:"Ad",v:"",ph:"Örn. Gece sürüşü"}],v=>{const p={id:uid(),name:v.name||"Playlist "+(pls.length+1),ids:ids.slice(),created:Date.now()};pls.unshift(p);savePls();
  if(ids.length){toast(`"${p.name}" oluşturuldu`);render()}else openColl({t:"pl",id:p.id})});
}
function trackMenu(id,ctx){
 const t=byId[id];if(!t)return;const items=[{title:t.title+" · "+t.artist}];
 items.push({label:"Sıradaki olarak çal",icon:ICON.next,run:()=>playNext([id])},{label:"Sıranın sonuna ekle",icon:ICON.queue,run:()=>addQueue([id])},
  {label:"Playlist'e ekle",icon:ICON.list,run:()=>plPicker([id])},
  {label:favs.has(id)?"Favorilerden çıkar":"Favorilere ekle",icon:ICON.star,run:()=>{favs.has(id)?favs.delete(id):favs.add(id);saveFavs();render()}});
 if(ctx&&ctx.startsWith("pl:")){const p=pls.find(x=>x.id==ctx.slice(3));if(p)items.push({label:"Playlist'ten çıkar",icon:ICON.minus,run:()=>{p.ids=p.ids.filter(x=>x!=id);savePls();render()}})}
 items.push({label:"Albüme git",icon:ICON.disc,run:()=>{openNP(false);openColl({t:"album",k:t.ak})}},
  {label:"Sanatçıya git",icon:ICON.user,run:()=>{openNP(false);lib="artists";libArtist=albOf(t.ak)?.artist||t.artist;ls.set("lib",lib);go("home")}},
  {label:"Birden fazla seç",icon:ICON.list,run:()=>enterSel(id)},
  ...(t.lyr?[{label:"Sözleri senkronla",icon:ICON.edit,run:()=>startSync(id)}]:[]),
  {label:"Gece / StandBy modu",icon:ICON.disc,run:()=>{if(cur!=id)playList([id],id);openSB()}},
  {label:"Paylaşım kartı",icon:ICON.disc,run:()=>shareCard(id)},
  ...(t.lyr?[{label:"Söz kartı paylaş",icon:ICON.list,run:()=>lyrPicker(id)}]:[]),
  ...(t.path?[{label:"Klasörde göster",icon:ICON.queue,run:()=>{try{TA.opener.revealItemInDir(t.path)}catch(e){toast("Açılamadı")}}}]:[]),
  {label:"Dosyayı paylaş (AirDrop, Dosyalar…)",icon:ICON.queue,run:()=>{if(!t.blob)return toast("Bu şarkının dosyası kayıp");const f=new File([t.blob],t.name,{type:t.blob.type||"audio/mpeg"});shareFile(f).then(r=>{if(r=="unsupported")download(t.blob,t.name)})}},
  ...(!t.lyr?[{label:"Sözleri internette ara",icon:ICON.list,run:async()=>{toast("Sözler aranıyor…",true);const ok=await fetchLyrics(t,true);toast(ok?"Sözler bulundu":"Söz bulunamadı");lyrFor=null;renderPlayer()}}]:[]),
  {label:"Dosyayı daha iyisiyle değiştir",icon:ICON.queue,run:()=>replacePick(id)},
  {label:"Bilgileri internetten bul",icon:ICON.disc,run:()=>metaPicker(id)},
  {label:"Düzenle (ad, sanatçı, sözler)",icon:ICON.edit,run:()=>editTrack(id)},
  {label:"Şarkıyı sil",icon:ICON.trash,warn:1,run:()=>removeIds([id])});
 sheet(items);
}
function collMenu(){
 const c=coll();
 if(tab!="coll"||!c){
  return sheet([{label:"Müzik ekle",icon:ICON.add,run:pick},{label:"Yeni playlist",icon:ICON.list,run:()=>newPlaylist()},{label:"Ayarlar",icon:ICON.edit,run:settings},
   {label:"Oynatıcı Wrapped",icon:ICON.star,run:openWrapped},
   {label:"Tüm şarkıları analiz et",icon:ICON.disc,run:async()=>{if(!cfg.analyze)return toast("Önce Ayarlar'dan ses analizini aç");const L=tracks.filter(t=>!t.lost&&(!t.wave||t.rms==null));let n=0;
    if(TA&&ENGINE){let i=0;const work=async()=>{while(i<L.length){const t=L[i++];toast(`Analiz ${++n}/${L.length}`,true);try{await analyze(t)}catch(e){}}};await Promise.all([work(),work(),work(),work()]);return toast(L.length?"Analiz tamamlandı":"Bütün şarkılar zaten analiz edilmiş")}
    for(const t of L){if(document.hidden){toast("Uygulama arka plana geçti, analiz durdu");break}toast(`Analiz ${++n}/${L.length} · ekranı açık tut`,true);await analyze(t)}if(!document.hidden)toast(L.length?"Analiz tamamlandı":"Bütün şarkılar zaten analiz edilmiş")}},
   {label:"Eksik şarkı bilgilerini bul",icon:ICON.disc,run:()=>autoMeta(tracks,true)},
   ...(TA?[{label:"Bilgileri müzik dosyalarına yaz",icon:ICON.edit,run:async()=>{const L=tracks.filter(t=>t.path&&(t.metaFix||t.edited));if(!L.length)return toast("Yazılacak değişiklik yok");let n=0,i=0;for(const t of L){toast(`Dosyalara yazılıyor ${++i}/${L.length}`,true);if(await writeFileTags(t,true))n++}toast(`${n} dosya güncellendi`)}}]:[]),
   {label:"Tüm eksik sözleri bul",icon:ICON.list,run:()=>bulk("lyr")},{label:"Eksik kapakları bul",icon:ICON.disc,run:()=>bulk("cover")},
   {label:"Ses kalitesi raporu",icon:ICON.disc,run:qualityPanel},
   {label:"Yinelenen şarkılar",icon:ICON.queue,run:dupPanel},
   {label:"Kayıp dosyalar"+(tracks.some(t=>t.lost)?" · "+tracks.filter(t=>t.lost).length:""),icon:ICON.disc,run:async()=>{await checkFiles();lostPanel()}},
   {label:"Depolama kullanımı",icon:ICON.disc,run:async()=>{try{const e=await navigator.storage.estimate();toast(`${(e.usage/1048576).toFixed(0)} MB kullanılıyor · ${tracks.length} şarkı`)}catch(_){toast(`${tracks.length} şarkı`)}}},
   ...(tracks.length?[{label:"Tüm library'yi sil",icon:ICON.trash,warn:1,run:()=>removeIds(tracks.map(t=>t.id))}]:[])]);
 }
 const items=[{title:c.title},{label:"Sıradaki olarak çal",icon:ICON.next,run:()=>playNext(c.ids)},{label:"Sıranın sonuna ekle",icon:ICON.queue,run:()=>addQueue(c.ids)},
  {label:isPinned(view)?"Ana sayfadan kaldır":"Ana sayfaya sabitle",icon:ICON.star,run:()=>togglePin({...view})}];
 if(c.kind=="mix"||c.kind=="genre")items.push({label:"Playlist olarak kaydet",icon:ICON.list,run:()=>newPlaylist(c.ids)});
 if(c.kind=="album"&&!covers[c.k])items.push({label:"Kapağı internette ara",icon:ICON.disc,run:async()=>{toast("Kapak aranıyor…",true);const ok=await fetchCover(c.k,true);toast(ok?"Kapak bulundu":"Kapak bulunamadı");if(ok)afterCover(c.k)}});
 if(c.kind=="album")items.push({label:covers["mv:"+c.k]?"Hareketli kapağı değiştir":"Hareketli kapak ekle (video / GIF)",icon:ICON.disc,run:()=>motionCover(c.k)},
  ...(covers["mv:"+c.k]?[{label:"Hareketli kapağı kaldır",icon:ICON.minus,run:async()=>{const k="mv:"+c.k;if(covers[k]?.url)URL.revokeObjectURL(covers[k].url);delete covers[k];await del("covers",k);$("heroArt").dataset.k="";renderColl();toast("Hareketli kapak kaldırıldı")}}]:[]));
 if(c.kind=="album")items.push({label:"Playlist'e ekle",icon:ICON.list,run:()=>plPicker(c.ids)},{label:"Albümü düzenle / kapak değiştir",icon:ICON.edit,run:()=>editAlbum(c.k)},{label:"Albümü sil",icon:ICON.trash,warn:1,run:()=>removeIds(c.ids)});
 else if(c.kind=="pl")items.push({label:"Yeniden adlandır",icon:ICON.edit,run:()=>form("Playlist adı",[{k:"name",label:"Ad",v:c.p.name}],v=>{if(v.name){c.p.name=v.name;savePls();render()}})},
  {label:covers["pl:"+c.p.id]?"Kapak fotoğrafını değiştir":"Kapak fotoğrafı seç",icon:ICON.disc,run:()=>plCover(c.p)},
  ...(covers["pl:"+c.p.id]?[{label:"Kapak fotoğrafını kaldır",icon:ICON.minus,run:async()=>{const k="pl:"+c.p.id,o=covers[k];if(o){if(o.url)URL.revokeObjectURL(o.url);if(o.turl)URL.revokeObjectURL(o.turl)}delete covers[k];await del("covers",k);$("heroArt").dataset.k="";render();toast("Kapak kaldırıldı")}}]:[]),
  {label:"Playlist'i sil",icon:ICON.trash,warn:1,run:async()=>{const k="pl:"+c.p.id;if(covers[k]){delete covers[k];await del("covers",k)}pls=pls.filter(p=>p!=c.p);savePls();view=null;build();go("home")}});
 items.push({label:"Şarkıları seç",icon:ICON.list,run:()=>enterSel(null)},{label:"Müzik ekle",icon:ICON.add,run:pick});
 sheet(items);
}

/* ---------- editing ---------- */
