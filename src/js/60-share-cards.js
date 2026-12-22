function loadImg(src){return new Promise(res=>{const i=new Image();i.crossOrigin="anonymous";i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src})}
async function coverImg(k){const c=covers[k];if(!c)return null;if(c.blob){try{return await createImageBitmap(c.blob)}catch(e){}}return loadImg(c.url)}
function wrapText(x,text,maxW){const words=String(text).split(/\s+/),lines=[];let l="";for(const w of words){const t=l?l+" "+w:w;if(x.measureText(t).width>maxW&&l){lines.push(l);l=w}else l=t}if(l)lines.push(l);return lines}
function roundRect(x,X,Y,W,H,r){x.beginPath();x.moveTo(X+r,Y);x.arcTo(X+W,Y,X+W,Y+H,r);x.arcTo(X+W,Y+H,X,Y+H,r);x.arcTo(X,Y+H,X,Y,r);x.arcTo(X,Y,X+W,Y,r);x.closePath()}
function download(blob,name){const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},8000)}
async function shareFile(file){
 if(!(navigator.canShare&&navigator.canShare({files:[file]})))return"unsupported";
 try{await navigator.share({files:[file]});return"ok"}catch(e){return e&&e.name=="AbortError"?"ok":"blocked"}
}
async function canvasOut(cv,name){
 let blob=null;try{blob=await new Promise(r=>cv.toBlob(r,"image/png"))}catch(e){}
 if(!blob)return toast("Görsel oluşturulamadı");
 const file=new File([blob],name,{type:"image/png"}),u=URL.createObjectURL(blob);
 dialog(`<h3>Kart hazır</h3><img src="${u}" alt="Paylaşım kartı" style="width:100%;border-radius:18px;display:block;margin-bottom:6px"><div class="dlgb"><button class="glass" data-close>Kapat</button><button class="ok" data-shr>Paylaş / Kaydet</button></div>`,box=>{
  box.addEventListener("click",async e=>{if(!e.target.closest("[data-shr]"))return;const r=await shareFile(file);if(r=="unsupported")download(blob,name);else if(r=="blocked")toast("Paylaşım açılamadı, tekrar dene")})});
}
function cardBase(s){
 const cv=document.createElement("canvas");cv.width=1080;cv.height=1920;const x=cv.getContext("2d");
 const g=x.createLinearGradient(0,0,1080,1920);g.addColorStop(0,s.c);g.addColorStop(1,s.d);x.fillStyle=g;x.fillRect(0,0,1080,1920);
 return{cv,x,ink:s.dark?"#141414":"#ffffff",soft:s.dark?"rgba(20,20,20,.7)":"rgba(255,255,255,.78)"};
}
function cardFooter(x,ink){x.fillStyle=ink;x.globalAlpha=.85;x.font='800 40px "Plus Jakarta Sans",sans-serif';x.textAlign="center";x.fillText("Oynatıcı",540,1830);x.globalAlpha=1}
async function shareCard(id){try{await shareCard0(id)}catch(e){toast("Kart oluşturulamadı")}}
function lyrTexts(t){const L=parseLRC(t.lyr);return(L?L.map(l=>l.s):String(t.lyr||"").split(/\r?\n/).map(x=>x.replace(/\[[^\]]*\]/g,"").trim())).map(x=>(x||"").trim())}
function lyrPicker(id,pre){
 const t=byId[id];if(!t||!t.lyr)return toast("Bu şarkının sözü yok");
 const lines=lyrTexts(t),sel=new Set(pre!=null&&lines[pre]?[pre]:[]);if(!lines.some(Boolean))return toast("Bu şarkının sözü yok");
 const cnt=()=>sel.size?`${sel.size} satır seçildi`:"Kart için satırlara dokun (en fazla 6)";
 dialog(`<h3>Söz kartı</h3><p class="hint" id="lpkN" style="margin:0">${cnt()}</p><div class="lpk">${lines.map((x,i)=>x?`<p data-pk="${i}" class="${sel.has(i)?"pk":""}">${esc(x)}</p>`:"").join("")}</div><div class="dlgb"><button class="glass" data-close>Vazgeç</button><button class="ok" data-pkgo>Kart oluştur</button></div>`,box=>{
  const first=box.querySelector("p.pk");if(first)setTimeout(()=>first.scrollIntoView({block:"center"}),30);
  box.addEventListener("click",async e=>{
   const p=e.target.closest("[data-pk]");if(p){const i=+p.dataset.pk;if(sel.has(i))sel.delete(i);else{if(sel.size>=6)return toast("En fazla 6 satır");sel.add(i)}p.classList.toggle("pk",sel.has(i));haptic();box.querySelector("#lpkN").textContent=cnt();return}
   if(e.target.closest("[data-pkgo]")){if(!sel.size)return toast("Önce en az bir satır seç");const pick=[...sel].sort((a,b)=>a-b).map(i=>lines[i]);closeDlg();try{await lyricCard(id,pick)}catch(err){toast("Kart oluşturulamadı")}}
  })});
}
function drawFallbackArt(x,X,Y,S,t){const al=albOf(t.ak),s=al&&al.s||fallback(t.ak),w=s.dark?"#141414":"#fff",k=S/200;
 const g=x.createLinearGradient(X,Y,X+S,Y+S);g.addColorStop(0,s.c);g.addColorStop(1,s.d);x.fillStyle=g;x.fillRect(X,Y,S,S);
 x.save();x.strokeStyle=w;x.lineWidth=10*k;for(let i=0;i<4;i++){x.globalAlpha=.3-i*.06;x.beginPath();x.arc(X+160*k,Y+40*k,(30+i*34)*k,0,Math.PI*2);x.stroke()}
 x.globalAlpha=.9;x.fillStyle=w;x.font=`800 ${88*k}px "Plus Jakarta Sans",sans-serif`;x.textAlign="left";x.fillText((((al&&al.title)||t.album||t.title||"?").trim()[0]||"?").toUpperCase(),X+22*k,Y+178*k);x.restore()}
function fitText(x,s,maxW){if(x.measureText(s).width<=maxW)return s;while(s.length>1&&x.measureText(s+"…").width>maxW)s=s.slice(0,-1);return s+"…"}
async function lyricCard(id,pick){
 const t=byId[id];if(!t)return;toast("Kart hazırlanıyor…",true);try{await document.fonts.ready}catch(e){}
 const al=albOf(t.ak),s=al?al.s:fallback(t.ak),{cv,x,ink,soft}=cardBase(s),img=await coverImg(t.ak);
 if(img){x.save();x.globalAlpha=.3;x.filter="blur(40px)";const r=Math.max(1080/img.width,1920/img.height)*1.2;x.drawImage(img,(1080-img.width*r)/2,(1920-img.height*r)/2,img.width*r,img.height*r);x.restore()}
 const F='"Plus Jakarta Sans",sans-serif',PX=150,MW=780;
 let fs=76,wl=[];for(;fs>=44;fs-=6){x.font=`800 ${fs}px ${F}`;wl=[];pick.forEach((l,i)=>{if(i&&wl.length)wl.push(null);wl.push(...wrapText(x,l,MW))});if(wl.length*fs*1.22<=980)break}
 const lh=Math.round(fs*1.22),gap=Math.round(fs*.45),textH=wl.reduce((h,l)=>h+(l===null?gap:lh),0);
 const H=70+120+56+textH+70,Y=Math.round((1920-H)/2)-30;
 x.save();x.shadowColor="rgba(0,0,0,.35)";x.shadowBlur=60;x.shadowOffsetY=20;roundRect(x,90,Y,900,H,56);x.fillStyle=s.c;x.fill();x.restore();
 x.save();roundRect(x,90,Y,900,H,56);x.clip();const g=x.createLinearGradient(0,Y,0,Y+H);g.addColorStop(0,"rgba(255,255,255,.14)");g.addColorStop(1,"rgba(0,0,0,.12)");x.fillStyle=g;x.fillRect(90,Y,900,H);x.restore();
 x.save();roundRect(x,PX,Y+70,120,120,22);x.clip();if(img){const r=Math.max(120/img.width,120/img.height);x.drawImage(img,PX+(120-img.width*r)/2,Y+70+(120-img.height*r)/2,img.width*r,img.height*r)}else drawFallbackArt(x,PX,Y+70,120,t);x.restore();
 x.textAlign="left";x.fillStyle=ink;x.font=`800 44px ${F}`;x.fillText(fitText(x,t.title,620),PX+150,Y+120);
 x.fillStyle=soft;x.font=`700 36px ${F}`;x.fillText(fitText(x,t.artist||"",620),PX+150,Y+170);
 x.fillStyle=ink;x.font=`800 ${fs}px ${F}`;let yy=Y+70+120+56+fs*.95;for(const l of wl){if(l===null){yy+=gap;continue}x.fillText(l,PX,yy);yy+=lh}
 cardFooter(x,ink);$("toast").classList.remove("show");await canvasOut(cv,"oynatici-soz-"+norm(t.title).replace(/ /g,"-").slice(0,40)+".png");
}
async function shareCard0(id){
 const t=byId[id];if(!t)return;toast("Kart hazırlanıyor…",true);
 try{await document.fonts.ready}catch(e){}
 const al=albOf(t.ak),s=al?al.s:fallback(t.ak),{cv,x,ink,soft}=cardBase(s),img=await coverImg(t.ak);
 if(img){x.globalAlpha=.28;const r=Math.max(1080/img.width,1920/img.height);x.drawImage(img,(1080-img.width*r)/2,(1920-img.height*r)/2,img.width*r,img.height*r);x.globalAlpha=1;
  const g2=x.createLinearGradient(0,0,0,1920);g2.addColorStop(0,"rgba(0,0,0,0)");g2.addColorStop(1,s.dark?"rgba(255,255,255,.25)":"rgba(0,0,0,.45)");x.fillStyle=g2;x.fillRect(0,0,1080,1920)}
 x.save();x.shadowColor="rgba(0,0,0,.4)";x.shadowBlur=60;x.shadowOffsetY=24;roundRect(x,160,260,760,760,48);x.fillStyle=s.d;x.fill();x.restore();
 x.save();roundRect(x,160,260,760,760,48);x.clip();if(img){const r=Math.max(760/img.width,760/img.height);x.drawImage(img,160+(760-img.width*r)/2,260+(760-img.height*r)/2,img.width*r,img.height*r)}else drawFallbackArt(x,160,260,760,t);x.restore();
 x.textAlign="center";x.fillStyle=ink;x.font='800 68px "Plus Jakarta Sans",sans-serif';let y=1130;
 for(const l of wrapText(x,t.title,900).slice(0,2)){x.fillText(l,540,y);y+=80}
 x.fillStyle=soft;x.font='700 44px "Plus Jakarta Sans",sans-serif';x.fillText(t.artist,540,y+10);y+=40;
 const L=parseLRC(t.lyr);let line="";if(L&&cur==id){const ct=au.currentTime;for(const l of L){if(l.t<=ct+.25&&l.s)line=l.s}}
 if(line){x.fillStyle=ink;x.font='800 56px "Plus Jakarta Sans",sans-serif';y+=110;for(const l of wrapText(x,"“"+line+"”",880).slice(0,4)){x.fillText(l,540,y);y+=70}}
 cardFooter(x,ink);$("toast").classList.remove("show");await canvasOut(cv,"oynatici-"+norm(t.title).replace(/ /g,"-").slice(0,40)+".png");
}

/* ---------- wrapped ---------- */
let wrPeriod="year";
function wrapStats(period){
 const now=new Date(),from=period=="month"?new Date(now.getFullYear(),now.getMonth(),1).getTime():period=="year"?new Date(now.getFullYear(),0,1).getTime():0;
 const ev=hist.filter(([id,ts])=>ts>=from&&byId[id]);
 const cnt=(f)=>{const m={};ev.forEach(([id])=>{const k=f(byId[id]);if(k)m[k]=(m[k]||0)+1});return Object.entries(m).sort((a,b)=>b[1]-a[1])};
 const hours=Array(24).fill(0),days=Array(7).fill(0);ev.forEach(([,ts])=>{const d=new Date(ts);hours[d.getHours()]++;days[(d.getDay()+6)%7]++});
 return{ev,plays:ev.length,mins:Math.round(ev.reduce((s,[id])=>s+(byId[id].dur||0),0)/60),songs:cnt(t=>t.id),artists:cnt(t=>t.artist),albums:cnt(t=>t.ak),genres:cnt(t=>t.genre),hours,days,first:ev[0]&&byId[ev[0][0]]};
}
const PNAME={month:new Date().toLocaleDateString("tr",{month:"long"}),year:String(new Date().getFullYear()),all:"Tüm zamanlar"};
function openWrapped(){
 let el=$("wr");if(!el){document.body.insertAdjacentHTML("beforeend",`<div class="wr" id="wr"><div class="wrtop"><div class="chipset" id="wrP"></div><button class="ic glass" id="wrX" aria-label="Kapat">${ICON.x}</button></div><div class="wrs" id="wrS"></div><div class="wrdots" id="wrD"></div></div>`);el=$("wr");
  $("wrX").onclick=()=>el.classList.remove("open");
  $("wrP").onclick=e=>{const b=e.target.closest("[data-wp]");if(b){wrPeriod=b.dataset.wp;renderWrapped()}};
  $("wrS").addEventListener("scroll",()=>{const i=Math.round($("wrS").scrollLeft/$("wrS").clientWidth);[...$("wrD").children].forEach((d,k)=>d.classList.toggle("on",k==i))},{passive:true});
  $("wrS").addEventListener("click",e=>{if(e.target.closest("[data-wshare]"))shareWrapped();const r=e.target.closest("[data-wplay]");if(r){const ids=r.dataset.wplay.split(",");playList(ids,ids[0],false);el.classList.remove("open")}});}
 renderWrapped();el.classList.add("open");
}
function renderWrapped(){
 $("wrP").innerHTML=[["month","Bu ay"],["year","Bu yıl"],["all","Tüm zamanlar"]].map(([k,l])=>`<button data-wp="${k}" class="${wrPeriod==k?"on":""}">${l}</button>`).join("");
 const W=wrapStats(wrPeriod),P=PNAME[wrPeriod],sc=k=>(albOf(k)||{s:fallback(k)}).s;
 const slide=(s,inner)=>`<section class="wsl" style="--wc:${s.c};--wd:${s.d};--wi:${s.dark?"#141414":"#fff"}">${inner}</section>`;
 let h="";
 if(W.plays<3){h=slide(fallback("w"),`<h2>${esc(P)}</h2><p class="wbig" style="font-size:44px">Biraz daha dinle</p><p>Özetin için en az birkaç şarkının sayılması gerekiyor. Bir şarkı 30 saniye çalınca sayılır.</p>`)}
 else{
  const ts=byId[W.songs[0][0]],ta=W.artists[0],tal=albOf(W.albums[0][0]),tg=W.genres[0];
  const peak=W.hours.indexOf(Math.max(...W.hours)),persona=peak<5?"Gece kuşu":peak<11?"Sabahçı":peak<17?"Gündüz dinleyicisi":peak<22?"Akşam keyifçisi":"Gece kuşu";
  const dayN=["Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi","Pazar"][W.days.indexOf(Math.max(...W.days))];
  const mx=Math.max(...W.hours)||1;
  h+=slide(sc(ts.ak),`<p class="wk">Oynatıcı Wrapped</p><h2 class="wbig">${esc(P)}</h2><p>Kaydır ve dinleme özetini gör →</p>`);
  h+=slide(fallback("min"+P),`<p class="wk">Dinleme süren</p><p class="wbig">${W.mins.toLocaleString("tr")}</p><h3>dakika</h3><p>${W.plays} çalma · ${W.songs.length} farklı şarkı · ${W.artists.length} sanatçı</p>`);
  h+=slide(sc(ts.ak),`<p class="wk">En çok dinlediğin şarkı</p><div class="wcv">${art(albOf(ts.ak),true)}</div><h3>${esc(ts.title)}</h3><p>${esc(ts.artist)} · ${W.songs[0][1]} kez</p><button class="pillbtn glass" data-wplay="${ts.id}">${ICON.play.replace('width="26" height="26"','width="16" height="16"')}Çal</button>`);
  const t5=W.songs.slice(0,5);
  h+=slide(sc(byId[t5[t5.length-1][0]].ak),`<p class="wk">Top 5 şarkı</p><ol class="wl">${t5.map(([id,n])=>`<li><i class="th">${artT(byId[id])}</i><span><b>${esc(byId[id].title)}</b><small>${esc(byId[id].artist)} · ${n}×</small></span></li>`).join("")}</ol><button class="pillbtn glass" data-wplay="${t5.map(x=>x[0]).join(",")}">${ICON.play.replace('width="26" height="26"','width="16" height="16"')}Hepsini çal</button>`);
  const ar=albums.find(a=>a.artist==ta[0]);
  h+=slide(ar?ar.s:fallback(ta[0]),`<p class="wk">Bir numaralı sanatçın</p><h2 class="wbig" style="font-size:52px">${esc(ta[0])}</h2><p>${ta[1]} çalma</p><ol class="wl">${W.artists.slice(1,5).map(([n,c],i)=>`<li><em>${i+2}</em><span><b>${esc(n)}</b><small>${c} çalma</small></span></li>`).join("")}</ol>`);
  if(tal)h+=slide(tal.s,`<p class="wk">En çok dinlediğin albüm</p><div class="wcv">${art(tal,true)}</div><h3>${esc(tal.title)}</h3><p>${esc(tal.artist)}${tg?` · En sevdiğin tür: <b>${esc(tg[0])}</b>`:""}</p>`);
  h+=slide(fallback("clock"+peak),`<p class="wk">Dinleme saatin</p><h2 class="wbig" style="font-size:44px">${persona}</h2><p>En çok ${String(peak).padStart(2,"0")}:00 civarı ve ${dayN} günleri dinliyorsun.</p><div class="wclock">${W.hours.map((v,i)=>`<i style="height:${Math.max(4,v/mx*100)}%" class="${i==peak?"on":""}"></i>`).join("")}</div><div class="wcl"><span>00</span><span>06</span><span>12</span><span>18</span><span>23</span></div>`);
  h+=slide(sc(ts.ak),`<p class="wk">${esc(P)} özeti</p><ul class="wsum"><li><small>Dakika</small><b>${W.mins.toLocaleString("tr")}</b></li><li><small>Şarkı</small><b>${esc(ts.title)}</b></li><li><small>Sanatçı</small><b>${esc(ta[0])}</b></li><li><small>Tarz</small><b>${persona}</b></li></ul><button class="bigadd" data-wshare>Paylaş</button>`);
 }
 $("wrS").innerHTML=h;$("wrS").scrollLeft=0;
 $("wrD").innerHTML=[...$("wrS").children].map((_,i)=>`<i class="${i?"":"on"}"></i>`).join("");
}
async function shareWrapped(){
 const W=wrapStats(wrPeriod);if(W.plays<3)return;try{await document.fonts.ready}catch(e){}
 const ts=byId[W.songs[0][0]],al=albOf(ts.ak),s=al?al.s:fallback("w"),{cv,x,ink,soft}=cardBase(s),img=await coverImg(ts.ak);
 x.textAlign="left";x.fillStyle=soft;x.font='800 44px "Plus Jakarta Sans",sans-serif';x.fillText("OYNATICI WRAPPED",100,200);
 x.fillStyle=ink;x.font='800 120px "Plus Jakarta Sans",sans-serif';x.fillText(PNAME[wrPeriod],100,330);
 if(img){x.save();roundRect(x,100,420,880,880,44);x.clip();const r=Math.max(880/img.width,880/img.height);x.drawImage(img,100+(880-img.width*r)/2,420+(880-img.height*r)/2,img.width*r,img.height*r);x.restore()}
 const rows=[["Dakika",W.mins.toLocaleString("tr")],["Şarkı",ts.title],["Sanatçı",W.artists[0][0]]];let y=img?1400:520;
 for(const[k,v]of rows){x.fillStyle=soft;x.font='700 40px "Plus Jakarta Sans",sans-serif';x.fillText(k,100,y);x.fillStyle=ink;x.font='800 64px "Plus Jakarta Sans",sans-serif';x.fillText(wrapText(x,v,880)[0],100,y+72);y+=150}
 cardFooter(x,ink);await canvasOut(cv,`oynatici-wrapped-${PNAME[wrPeriod]}.png`);
}

