function rowHTML(t,i,o={}){
 const isCur=cur==t.id,lead=o.thumb?`<i class="th">${artT(t)}</i>`:`<b>${isCur?'<span class="eq"><i></i><i></i><i></i></span>':(o.num||t.no||i+1)}</b>`;
 return`<div class="row${isCur?" cur":""}${t.lost?" lost":""}${selMode&&sel.has(t.id)?" sel":""}" role="button" tabindex="0" data-id="${t.id}">${lead}<div class="rt"><strong>${esc(t.title)}${favs.has(t.id)?' <span class="fv">★</span>':""}</strong><small>${esc(o.sub?t.artist+" · "+t.album:o.plays?t.plays+" kez çalındı":t.artist)}</small></div><em>${fmt(t.dur)}</em><button class="rm" data-more aria-label="Seçenekler">${ICON.dots}</button>${o.drag?`<span class="hd" aria-label="Sürükle">${ICON.grip}</span>`:""}</div>`;
}
const CHUNK=150,chunks={};
function listBox(ts,ctx,o){
 if(!ts.length)return"";const cid="c"+uid();
 if(ts.length>CHUNK)chunks[cid]={ts,o,n:CHUNK};
 return`<div class="res glass" data-ctx="${esc(ctx)}" data-q="${ts.map(t=>t.id).join(",")}" ${ts.length>CHUNK?`data-chunk="${cid}"`:""}>${ts.slice(0,CHUNK).map((t,i)=>rowHTML(t,i,o)).join("")}</div>${ts.length>CHUNK?`<div class="more-sent" data-for="${cid}"></div>`:""}`;
}
const chunkIO="IntersectionObserver" in window?new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting)moreRows(e.target)},{rootMargin:"900px 0px"}):null;
function moreRows(sent){
 const cid=sent.dataset.for;if(cid=="coll")return collMore();const c=chunks[cid],box=document.querySelector(`[data-chunk="${cid}"]`);if(!c||!box){sent.remove();return}
 const next=c.ts.slice(c.n,c.n+CHUNK);box.insertAdjacentHTML("beforeend",next.map((t,i)=>rowHTML(t,c.n+i,c.o)).join(""));c.n+=next.length;
 if(c.n>=c.ts.length){sent.remove();delete chunks[cid];chunkIO&&chunkIO.unobserve(sent)}
}
function watchChunks(root){for(const k of Object.keys(chunks))if(!document.querySelector(`[data-chunk="${k}"]`))delete chunks[k];
 root.querySelectorAll(".more-sent").forEach(s=>{if(chunkIO)chunkIO.observe(s);else while(s.isConnected)moreRows(s)})}
/* Song rows of the open album/playlist. Long lists are drawn in parts, and a song change or pause
   only touches the rows that really changed (a 1500-song playlist used to be rebuilt every time). */
const CL={key:"",ids:[],sig:[],n:0,o:{}},CLN=100;
const rowSig=(t,i,o)=>[t.id,cur==t.id,t.title,t.artist,o.sub?t.album:"",favs.has(t.id),!!t.lost,selMode&&sel.has(t.id),Math.round(t.dur||0),o.thumb?covers[t.ak]?.turl||covers[t.ak]?.url||albOf(t.ak)?.s?.c||"":o.num||t.no||i+1].join("|");
const collRow=i=>{const t=byId[CL.ids[i]];CL.sig[i]=rowSig(t,i,CL.o);return rowHTML(t,i,CL.o)};
function collSent(){let s=$("collSent");if(!s){$("tracks").insertAdjacentHTML("afterend",'<div class="more-sent" id="collSent" data-for="coll" style="height:1px"></div>');s=$("collSent")}
 const more=CL.n<CL.ids.length;s.hidden=!more;if(chunkIO){chunkIO.unobserve(s);if(more)chunkIO.observe(s)}else while(CL.n<CL.ids.length)collMore()}
function collMore(){const a=CL.n,b=Math.min(CL.ids.length,a+CLN);let h="";for(let i=a;i<b;i++)h+=collRow(i);CL.n=b;$("tracks").insertAdjacentHTML("beforeend",h);collSent()}
function collPatch(){const el=$("tracks");el.classList.toggle("paused",au.paused);
 for(let i=0;i<CL.n;i++){const t=byId[CL.ids[i]];if(t&&CL.sig[i]!==rowSig(t,i,CL.o)){const r=el.children[i];if(r)r.outerHTML=collRow(i)}}}
function collList(ids,o,key){const el=$("tracks"),same=CL.key==key&&CL.ids.length==ids.length&&el.children.length==CL.n&&ids.every((x,i)=>x==CL.ids[i]&&(i>=CL.n||el.children[i].dataset.id==x));
 if(same)return collPatch();
 const n=CL.key==key?Math.max(CLN,CL.n):CLN;Object.assign(CL,{key,ids:ids.slice(),sig:[],n:Math.min(n,ids.length),o});let h="";for(let i=0;i<CL.n;i++)h+=collRow(i);el.innerHTML=h;collSent()}
// play/pause or a new song while this list is open
function collPlaying(){const c=CL.ids.length&&view&&CL.key==JSON.stringify(view);if(!c)return renderColl();
 $("bigPlay").innerHTML=cur&&!au.paused&&CL.ids.includes(cur)?ICON.pause:ICON.play;collPatch()}
let moreK="";
function renderColl(){
 const c=coll();if(!c)return;
 const mv=c.kind=="album"&&covers["mv:"+c.k];
 const hk=JSON.stringify(view)+"|"+(mv?mv.url:"")+(c.kind=="album"?(covers[c.k]?.url||""):(c.kind=="pl"&&covers["pl:"+c.p.id]?.url||"")+c.ids.slice(0,4).join());if($("heroArt").dataset.k!=hk){$("heroArt").dataset.k=hk;
  $("heroArt").innerHTML=mv?(mv.video?`<video src="${mv.url}" muted autoplay loop playsinline disablepictureinpicture disableremoteplayback preload="auto"></video>`:`<img class="cover" src="${mv.url}" alt="">`):c.art;
  const v=$("heroArt").querySelector("video");if(v){v.muted=true;v.play().catch(()=>{})}
  $("cAvatar").innerHTML=c.kind=="album"?art(albOf(c.k)):c.art}
 $("cTitle").textContent=c.title;$("cArtist").textContent=c.artist;
 $("cChips").innerHTML=c.chips.map(g=>`<span class="glass">${esc(g)}</span>`).join("");
 $("cMeta").innerHTML=c.kind=="album"?c.meta:esc(c.meta);$("cAdd").style.display=c.kind=="pl"?"none":"";
 $("cStar").style.display=c.kind=="album"?"":"none";$("cStar").classList.toggle("on",c.kind=="album"&&favAlb.has(c.k));
 const mine=cur&&c.ids.includes(cur)&&!au.paused;$("bigPlay").innerHTML=mine?ICON.pause:ICON.play;
 const el=$("tracks");el.className="list glass"+(au.paused?" paused":"");
 el.dataset.ctx=c.kind=="pl"?"pl:"+c.p.id:"album";el.dataset.q=c.ids.join(",");
 if(c.kind=="album"&&!covers[c.k]&&cfg.autocover)fetchCover(c.k).then(ok=>{if(ok)afterCover(c.k)});
 const mb=$("moreBy");
 if(c.kind=="album"){const others=albums.filter(a=>a.artist==c.artist&&a.k!=c.k),mk=c.k+"|"+others.map(a=>a.k+a.title+a.year+favAlb.has(a.k)+(covers[a.k]?.turl||"")).join();if(mk!=moreK){moreK=mk;mb.innerHTML=others.length?`<div class="h3">${esc(c.artist)} · daha fazlası</div><div class="hs">${albGridItems(others)}</div>`:""}}else{moreK="";mb.innerHTML=""}
 if(c.ids.length)collList(c.ids,c.kind=="pl"?{thumb:1,drag:1}:c.kind=="mix"||c.kind=="genre"?{thumb:1,sub:1}:{},JSON.stringify(view));
 else{Object.assign(CL,{key:"",ids:[],sig:[],n:0});collSent();el.innerHTML=`<div class="nores">Boş. Bir şarkının ⋯ menüsünden "Playlist'e ekle" de.</div>`}
}
const SEGS=[["albums","Albümler"],["artists","Sanatçılar"],["songs","Şarkılar"],["genres","Türler"],["pls","Playlistler"],["favs","Favoriler"],["stats","İstatistik"]];
const genreOf=t=>(t.genre||"").trim();
function genres(){const m={};tracks.forEach(t=>{const g=genreOf(t);if(g)(m[g]=m[g]||[]).push(t)});return Object.entries(m).map(([g,ts])=>({g,ts,arts:new Set(ts.map(t=>t.artist)).size})).sort((a,b)=>b.ts.length-a.ts.length)}
const SORTS={albums:[["recent","Son eklenen"],["az","A-Z"],["year","Yıl"],["artist","Sanatçı"]],songs:[["recent","Son eklenen"],["az","A-Z"],["plays","En çok çalınan"]],artists:[["az","A-Z"],["count","Şarkı sayısı"]]};
function sortAlbums(a){const s=sorts.albums;return[...a].sort(s=="az"?(x,y)=>x.title.localeCompare(y.title,"tr"):s=="year"?(x,y)=>(y.year||0)-(x.year||0):s=="artist"?(x,y)=>x.artist.localeCompare(y.artist,"tr")||x.title.localeCompare(y.title,"tr"):(x,y)=>y.added-x.added)}
const albGridItems=as=>as.map(a=>`<button class="card" data-k="${esc(a.k)}"><div class="cv">${art(a)}</div><strong>${esc(a.title)}${favAlb.has(a.k)?" ★":""}</strong><small>${esc(a.artist)}${a.year?" · "+esc(a.year):""}</small></button>`).join("");
const AGN=90,agChunks={};
const albGrid=as=>{if(as.length<=AGN*1.5)return`<div class="grid">${albGridItems(as)}</div>`;const id="ag"+uid();agChunks[id]={as,n:AGN};
 return`<div class="grid" data-ag="${id}">${albGridItems(as.slice(0,AGN))}</div><div class="more-ag" data-for="${id}" style="height:1px"></div>`};
const agIO="IntersectionObserver" in window?new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting)moreAlb(e.target)},{rootMargin:"1200px 0px"}):null;
function moreAlb(sent){const id=sent.dataset.for,c=agChunks[id],g=document.querySelector(`[data-ag="${id}"]`);if(!c||!g){sent.remove();return}
 g.insertAdjacentHTML("beforeend",albGridItems(c.as.slice(c.n,c.n+AGN)));c.n+=AGN;if(c.n>=c.as.length){agIO&&agIO.unobserve(sent);sent.remove();delete agChunks[id]}}
function watchAlb(root){for(const k of Object.keys(agChunks))if(!document.querySelector(`[data-ag="${k}"]`))delete agChunks[k];root.querySelectorAll(".more-ag").forEach(s=>{if(agIO)agIO.observe(s);else while(s.isConnected)moreAlb(s)})}
function renderHome(){
 const n=tracks.length,segX=$("hBody").querySelector(".seg")?.scrollLeft||0;
 $("hSub").textContent=n?`${albums.length} albüm · ${n} şarkı${db?"":" · bu tarayıcı kaydetmiyor"}`:"Telefonundaki müziklerle çalışır";
 if(!n){$("hBody").innerHTML=`<div class="empty glass">${ICON.note}<h3>Henüz müzik yok</h3><p>MP3, M4A veya FLAC dosyalarını seç. Şarkıyla aynı adlı .lrc dosyalarını da seçersen sözler gelir.</p><button class="bigadd" data-add>${ICON.add}Müzik ekle</button><button class="lnk2" data-restore>Yedekten geri yükle</button></div>`;return}
 let h=`<div class="seg glass">${SEGS.map(([k,l])=>`<button data-lib="${k}" class="${lib==k?"on":""}">${l}</button>`).join("")}</div>`;
 const tool=SORTS[lib]&&!(lib=="artists"&&libArtist)?`<button class="pillbtn glass" data-sort>${ICON.sort}${SORTS[lib].find(x=>x[0]==sorts[lib])[1]}</button>`:"";
 if(lib=="albums"){const as=sortAlbums(albums);h+=`<div class="tools">${tool}<button class="pillbtn glass" data-albview aria-label="Görünüm">${cfg.albView=="list"?P('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',18)+"Izgara":P('<path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/>',18)+"Liste"}</button><button class="pillbtn glass" data-randalb>${ICON.shuf}Rastgele</button></div>`+
  (cfg.albView=="list"?`<div class="res glass">${as.map(a=>`<div class="row" role="button" tabindex="0" data-k="${esc(a.k)}"><i class="th">${art(a)}</i><div class="rt"><strong>${esc(a.title)}${favAlb.has(a.k)?" ★":""}</strong><small>${esc(a.artist)}${a.year?" · "+esc(a.year):""} · ${a.ids.length} şarkı</small></div><em>${len(a.dur)}</em></div>`).join("")}</div>`:albGrid(as))}
 else if(lib=="artists"){
  const as=artists();
  if(libArtist){const r=as.find(x=>x.name==libArtist);
   if(!r){libArtist=null;return renderHome()}
   const ts=[...r.albums.flatMap(a=>a.ids),...(r.extra||[])].map(i=>byId[i]);
   h+=`<button class="back glass" data-artback>${ICON.back}Sanatçılar</button><h3 class="vt" style="font-size:30px;margin:0 4px 6px">${esc(r.name)}</h3><p class="vs">${r.albums.length} albüm · ${ts.length} şarkı</p>`+
    `<div class="tools"><button class="pillbtn glass" data-artplay>${ICON.play.replace('width="26" height="26"','width="16" height="16"')}Çal</button><button class="pillbtn glass" data-artshuf>${ICON.shuf}Karışık</button></div>`+
    (r.albums.length?albGrid(r.albums):"")+`<div class="h3">Şarkılar</div>`+listBox(ts,"list",{thumb:1,sub:1});
  }else{
   const s=sorts.artists;as.sort(s=="count"?(a,b)=>b.count-a.count:(a,b)=>a.name.localeCompare(b.name,"tr"));
   h+=`<div class="tools">${tool}</div><div class="res glass">${as.map(r=>`<div class="row" role="button" tabindex="0" data-artist="${esc(r.name)}"><i class="th round">${art(r.albums[0]||{title:r.name,k:null})}</i><div class="rt"><strong>${esc(r.name)}</strong><small>${r.albums.length} albüm · ${r.count+(r.extra||[]).length} şarkı</small></div></div>`).join("")}</div>`;
  }
 }
 else if(lib=="songs"){const s=sorts.songs;const ts=[...tracks].sort(s=="az"?(a,b)=>a.title.localeCompare(b.title,"tr"):s=="plays"?(a,b)=>(b.plays||0)-(a.plays||0):(a,b)=>b.added-a.added);h+=`<div class="tools">${tool}<button class="pillbtn glass" data-allshuf>${ICON.shuf}Karışık</button><button class="pillbtn glass" data-selstart>Seç</button></div>`+listBox(ts,"list",{thumb:1,sub:1})}
 else if(lib=="genres"){const G=genres();h+=G.length?`<div class="res glass">${G.map(x=>`<div class="row" role="button" tabindex="0" data-genre="${esc(x.g)}"><i class="th">${idsArt(x.ts.map(t=>t.id),x.g,"g"+x.g)}</i><div class="rt"><strong>${esc(x.g)}</strong><small>${x.ts.length} şarkı · ${x.arts} sanatçı</small></div><em>${len(x.ts.reduce((s,t)=>s+(t.dur||0),0))}</em></div>`).join("")}</div>`:`<div class="nores glass">Şarkılarında tür bilgisi yok. ⋯ → Düzenle'den tür ekleyebilirsin.</div>`}
 else if(lib=="pls")h+=`<div class="grid"><button class="card" data-newpl><div class="cv new">${P('<path d="M12 5v14M5 12h14"/>',34)}</div><strong>Yeni playlist</strong><small>&nbsp;</small></button>${pls.map(p=>`<button class="card" data-pl="${p.id}"><div class="cv">${plArt(p)}</div><strong>${esc(p.name)}</strong><small>${p.ids.filter(i=>byId[i]).length} şarkı</small></button>`).join("")}</div>`;
 else if(lib=="favs"){const ts=tracks.filter(t=>favs.has(t.id)),fa=albums.filter(a=>favAlb.has(a.k));
  h+=(fa.length?`<div class="h3" style="margin-top:4px">Albümler</div>`+albGrid(fa):"")+(ts.length?`<div class="h3">Şarkılar</div>`+listBox(ts,"list",{thumb:1,sub:1}):"")||`<div class="nores glass">Bir şarkıda ya da albümde ★'a dokun, burada görünsün</div>`}
 else if(lib=="stats"){
  const plays=tracks.reduce((s,t)=>s+(t.plays||0),0),top=tracks.filter(t=>t.plays).sort((a,b)=>b.plays-a.plays).slice(0,10),rec=tracks.filter(t=>t.last).sort((a,b)=>b.last-a.last).slice(0,10);
  const ac={};tracks.forEach(t=>{if(t.plays)ac[t.artist]=(ac[t.artist]||0)+t.plays});const ta=Object.entries(ac).sort((a,b)=>b[1]-a[1])[0];
  const lt=listenSec+sessListen;h+=`<button class="wrban" data-wrapped><span style="font-size:30px">✦</span><span><b>Oynatıcı Wrapped</b><small>Bu ay, bu yıl ve tüm zamanlar</small></span></button>`;
  h+=`<div class="stats"><div class="stat glass"><b>${plays}</b><span>toplam çalma</span></div><div class="stat glass"><b>${lt>=3600?(lt/3600).toFixed(1)+" sa":Math.round(lt/60)+" dk"}</b><span>dinleme süresi</span></div><div class="stat glass" style="grid-column:1/-1"><b style="font-size:22px">${ta?esc(ta[0]):"Henüz yok"}</b><span>en çok dinlediğin sanatçı${ta?` · ${ta[1]} çalma`:""}</span></div></div>`+
   calHTML()+(top.length?`<div class="h3">En çok çalınanlar</div>`+listBox(top,"list",{thumb:1,plays:1}):"")+(rec.length?`<div class="h3">Son çalınanlar</div>`+listBox(rec,"list",{thumb:1,sub:1}):"")+
   (!plays&&!hist.length?`<p class="vs" style="margin-top:16px">Bir şarkı 30 saniye çalınca sayılır.</p>`:`<div class="row2" style="display:flex;margin-top:14px"><button class="pillbtn glass" data-hist>Tüm dinleme geçmişi</button></div>`);
 }
 $("hBody").innerHTML=h;
 {const s=$("hBody").querySelector(".seg"),b=s.querySelector(".on");if(b){s.scrollLeft=segX;const r=b.getBoundingClientRect(),q=s.getBoundingClientRect();s.scrollTo({left:segX+r.left-q.left-(q.width-r.width)/2,behavior:cfg.anim?"smooth":"auto"})}} // keep the chosen tab in view
 watchChunks($("hBody"));watchAlb($("hBody"));
}
const FEEDSEC=[["wrapped","Oynatıcı Wrapped"],["pins","Sabitlenenler"],["quick","Hızlı seçimler"],["mixes","Senin için mixler"],["recent","Son dinlenenler"],["newalb","Son eklenen albümler"],["pls","Playlistlerin"],["genres","Türler"]];
function feedOrder(){const saved=(cfg.feed||[]).filter(([k])=>FEEDSEC.some(f=>f[0]==k));for(const[k]of FEEDSEC)if(!saved.some(x=>x[0]==k))saved.push([k,k!="genres"]);return saved}
// own text instead of "Günaydın": tap the title (or "Başlık" in the home editor)
function greetEdit(){form("Ana sayfa başlığı",[{k:"g",label:"Başlık",v:cfg.greet||"",ph:"Örn. Selam Tiger"}],v=>{cfg.greet=v.g.slice(0,40);saveCfg();renderFeed();toast(cfg.greet?"Başlık değişti":"Saate göre selamlama geri geldi")},"Boş bırakırsan saate göre selamlar (Günaydın, İyi akşamlar…).")}
$("fTitle").addEventListener("click",greetEdit);
function feedEdit(){
 const html=()=>`<h3>Ana sayfayı düzenle</h3><p class="hint" style="margin-top:0">Bölümleri aç/kapa, okla sırala.</p>${feedOrder().map(([k,on],i,a)=>`<div class="feedrow"><span>${esc(FEEDSEC.find(f=>f[0]==k)[1])}</span><button data-fu="${i}" ${i?"":"disabled style=\"opacity:.3\""} aria-label="Yukarı">↑</button><button data-fd="${i}" ${i<a.length-1?"":"disabled style=\"opacity:.3\""} aria-label="Aşağı">↓</button><label class="sw" style="margin:0"><input type="checkbox" data-fo="${i}" ${on?"checked":""}></label></div>`).join("")}<div class="dlgb"><button class="glass" data-freset>Varsayılan</button><button class="glass" data-fgreet>Başlık</button><button class="ok" data-close>Tamam</button></div>`;
 dialog(html(),box=>{
  const apply=f=>{const o=feedOrder();f(o);cfg.feed=o;saveCfg();if(tab=="feed")renderFeed();box.innerHTML=html()};
  box.addEventListener("change",e=>{const i=e.target.dataset.fo;if(i!=null)apply(o=>{o[+i][1]=e.target.checked})});
  box.addEventListener("click",e=>{const u=e.target.closest("[data-fu]"),d=e.target.closest("[data-fd]");
   if(u)apply(o=>{const i=+u.dataset.fu;[o[i-1],o[i]]=[o[i],o[i-1]]});if(d)apply(o=>{const i=+d.dataset.fd;[o[i+1],o[i]]=[o[i],o[i+1]]});
   if(e.target.closest("[data-fgreet]")){closeDlg();setTimeout(greetEdit,250);return}
   if(e.target.closest("[data-freset]"))apply(o=>{o.splice(0,o.length,...FEEDSEC.map(([k])=>[k,k!="genres"]))})});
 });
}
function renderFeed(){
 const h=new Date().getHours(),g=(cfg.greet||"").trim();$("fTitle").textContent=g||(h<5?"İyi geceler":h<12?"Günaydın":h<18?"İyi günler":"İyi akşamlar");
 if(!tracks.length){$("fSub").textContent="Hadi başlayalım";$("fBody").innerHTML=`<div class="empty glass">${LOGO}<h3>Henüz müzik yok</h3><p>MP3, M4A veya FLAC dosyalarını ekle. Ana sayfa dinledikçe sana göre dolacak.</p><button class="bigadd" data-add>${ICON.add}Müzik ekle</button><button class="lnk2" data-restore>Yedekten geri yükle</button></div>`;return}
 $("fSub").innerHTML=`<span class="fbr">${LOGO}<b>Oynatıcı</b> · </span>${tracks.length} şarkı · ${albums.length} albüm`;
 const recentIds=[...new Set(hist.slice().reverse().map(x=>x[0]))].filter(i=>byId[i]),day=new Date().toDateString();
 const B={
  wrapped:()=>hist.length>=3?`<button class="wrban" data-wrapped><span style="font-size:30px">✦</span><span><b>Oynatıcı Wrapped ${new Date().getFullYear()}</b><small>Dinleme özetin hazır, bak →</small></span></button>`:"",
  pins:()=>{const pc=pins.map(viewCard).filter(Boolean);return pc.length?`<div class="h3">Sabitlenenler</div><div class="hs">${pc.join("")}</div>`:""},
  quick:()=>{let qp=[...recentIds.slice(0,6),...seeded(tracks.filter(t=>!recentIds.slice(0,6).includes(t.id)),day+"q").map(t=>t.id)].slice(0,12);qp=seeded(qp,day+"p");
   return`<div class="h3">Hızlı seçimler</div><div class="qp" data-ctx="list" data-q="${qp.join(",")}">${qp.map((id,i)=>rowHTML(byId[id],i,{thumb:1})).join("")}</div>`},
  mixes:()=>{const mx=getMixes();return mx.length?`<div class="h3">Senin için mixler</div><div class="hs">${mx.map(mixCard).join("")}</div>`:""},
  recent:()=>{const ra=[...new Set(recentIds.map(i=>byId[i].ak))].slice(0,10).map(albOf).filter(Boolean);return ra.length?`<div class="h3">Son dinlenenler</div><div class="hs">${albGridItems(ra)}</div>`:""},
  newalb:()=>`<div class="h3">Son eklenen albümler</div><div class="hs">${albGridItems(albums.slice(0,10))}</div>`,
  pls:()=>pls.length?`<div class="h3">Playlistlerin</div><div class="hs">${pls.slice(0,10).map(p=>viewCard({t:"pl",id:p.id})).join("")}</div>`:"",
  genres:()=>{const G=genres().slice(0,10);return G.length?`<div class="h3">Türler</div><div class="hs">${G.map(x=>viewCard({t:"genre",id:x.g})).join("")}</div>`:""}};
 let o=feedOrder().filter(([,on])=>on).map(([k])=>B[k]()).join("");
 o=o.replace('<div class="h3">','<div class="h3" style="margin-top:4px">');
 $("fBody").innerHTML=o+`<div style="display:flex;justify-content:center;margin:22px 0 4px"><button class="pillbtn glass" data-feededit>Ana sayfayı düzenle</button></div>`;
}
const fold=x=>String(x||"").toLocaleLowerCase("tr").replace(/ı/g,"i").normalize("NFD").replace(/[\u0300-\u036f]/g,"");
let sFilter="all";
function renderSearch(){
 const q=fold($("q").value.trim());
 $("sF").innerHTML=q?[["all","Tümü"],["songs","Şarkılar"],["albums","Albümler"],["artists","Sanatçılar"]].map(([k,l])=>`<button data-sf="${k}" class="${sFilter==k?"on":""}">${l}</button>`).join(""):"";
 if(!q){$("res").innerHTML="";$("resA").innerHTML=srch.length?`<div class="h3" style="margin-top:0">Son aramalar</div><div class="chipsx">${srch.map(x=>`<button class="glass" data-sq="${esc(x)}">${esc(x)}</button>`).join("")}<button class="glass" data-sqclear>Temizle</button></div>`:"";return}
 const words=q.split(/\s+/),has=x=>{const f=fold(x);return words.every(w=>f.includes(w))};
 const F=sFilter,hits=F=="all"||F=="songs"?tracks.filter(t=>has(t.title+" "+t.artist+" "+t.album)).slice(0,F=="all"?60:150):[];
 const al=F=="all"||F=="albums"?albums.filter(a=>has(a.title+" "+a.artist)).slice(0,F=="all"?4:40):[];
 const ar=F=="all"||F=="artists"?artists().filter(r=>has(r.name)).slice(0,F=="all"?3:30):[];
 let a="";
 if(ar.length)a+=`<div class="h3" style="margin-top:0">Sanatçılar</div><div class="res glass" style="margin-bottom:6px">${ar.map(r=>`<div class="row" role="button" tabindex="0" data-artist="${esc(r.name)}"><i class="th round">${art(r.albums[0]||{title:r.name,k:null})}</i><div class="rt"><strong>${esc(r.name)}</strong><small>${r.albums.length} albüm · ${r.count+(r.extra||[]).length} şarkı</small></div></div>`).join("")}</div>`;
 if(al.length)a+=`<div class="h3"${ar.length?"":' style="margin-top:0"'}>Albümler</div>`+albGrid(al);
 if(hits.length&&(al.length||ar.length))a+=`<div class="h3">Şarkılar</div>`;
 $("resA").innerHTML=a;watchAlb($("resA"));
 $("res").innerHTML=hits.length?hits.map((t,i)=>rowHTML(t,i,{thumb:1,sub:1})).join(""):(a?"":'<div class="nores">Sonuç yok</div>');
 $("res").dataset.q=hits.map(t=>t.id).join(",");
}
let bgK=null;
function renderPlayer(){
 const t=byId[cur],al=t&&albOf(t.ak);
 $("app").classList.toggle("hasmini",!!t);
 if(!t)return;
 const mk=t.ak+(covers[t.ak]?.url||"");if($("mArt").dataset.k!=mk){$("mArt").dataset.k=mk;$("mArt").innerHTML=art(al)}$("mTitle").textContent=t.title;$("mSub").textContent=t.artist;
 const ic=au.paused?ICON.play:ICON.pause;$("mPlay").innerHTML=ic;$("npPlay").innerHTML=ic;
 $("mPlay").setAttribute("aria-label",au.paused?"Çal":"Duraklat");$("npPlay").setAttribute("aria-label",au.paused?"Çal":"Duraklat");
 if($("npArt").dataset.k!=t.ak||$("npArt").dataset.v!=(covers[t.ak]?.url||"")){$("npArt").innerHTML=art(al,true);$("npArt").dataset.k=t.ak;$("npArt").dataset.v=covers[t.ak]?.url||""}
 $("npTitle").textContent=t.title;$("npArtist").textContent=t.artist;$("npAlbum").textContent=t.album;$("npQual").textContent=quality(t).label;
 $("npFav").classList.toggle("on",favs.has(t.id));
 $("np").classList.toggle("paused",au.paused);
 $("npShuf").classList.toggle("dim",!shuffle);queueMicrotask(()=>{try{deskBar()}catch(e){}});
 $("npRep").innerHTML=ICON.rep+(repeat==2?'<span class="one">1</span>':"");$("npRep").classList.toggle("dim",!repeat);
 const bgk=t.ak+(covers[t.ak]?.url||"");
 if(bgk!=bgK){bgK=bgk;const cv=covers[t.ak],s=al?al.s:fallback(t.ak);
  [...$("npBg").children].forEach((e,i)=>{e.style.backgroundImage=cv?`url("${cv.turl||cv.url}")`:`radial-gradient(circle,${i?s.d:s.c},transparent 70%)`});}
 ["art","lyr","q","viz"].forEach(m=>$("np").classList.toggle("m-"+m,npMode==m));$("bViz").classList.toggle("on",npMode=="viz");if(np){drawWave();kickViz()}
 $("bLyr").classList.toggle("on",npMode=="lyr");$("bLyr").querySelector(".badge")?.remove();if(t.lyr&&npMode!="lyr")$("bLyr").insertAdjacentHTML("beforeend",'<span class="badge">•</span>');$("bQ").classList.toggle("on",npMode=="q");
 $("bEq").classList.toggle("on",eq.on);
 const left=sleepAt?Math.max(1,Math.ceil((sleepAt-Date.now())/60000)):0;
 $("bSleep").classList.toggle("on",!!(sleepAt||sleepEnd));
 $("bSleep").querySelector(".badge")?.remove();
 if(sleepAt||sleepEnd)$("bSleep").insertAdjacentHTML("beforeend",`<span class="badge">${sleepEnd?"♪":left}</span>`);
 if(npMode=="lyr")renderLyrics();
 if(npMode=="q"&&np)queueSync();
}
// phone: the now-playing screen covers everything, so the page below is only redrawn once it is closed
const npCovers=()=>np&&!document.documentElement.classList.contains("wide");let underDirty=false;
function render(){
 renderPlayer();deskSide();
 if(npCovers()){underDirty=true;const s=byId[cur]&&albOf(byId[cur].ak)?.s;if(s)theme(s);return}
 underDirty=false;
 if(tab=="coll")renderColl();if(tab=="home")renderHome();if(tab=="search")renderSearch();if(tab=="feed")renderFeed();
 const c=coll();theme(np&&byId[cur]?(albOf(byId[cur].ak)?.s):c?c.s:null);
}

/* ---------- lyrics view ---------- */
