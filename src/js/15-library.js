const dedupeArtists=a=>{const parts=a.split(/\s*[,;]\s*/);if(parts.length<2)return a;const seen=new Set(),out=[];for(const x of parts){const k=x.toLowerCase().trim();if(k&&!seen.has(k)){seen.add(k);out.push(x.trim())}}return out.join(", ")};
const cleanArtist=a=>dedupeArtists(String(a||"").replace(/\s+-\s+Topic$/i,"").replace(/VEVO$/,"").trim());
const cleanTitle=t=>String(t||"").replace(/\s*[\(\[【][^\)\]】]*(official|audio|video|lyric|visuali[sz]er|\bmv\b|\bhd\b|4k|clip)[^\)\]】]*[\)\]】]/ig,"").trim()||String(t||"");
function fixTopic(){ // older imports: "Artist - Topic" from YouTube downloads
 const moves=[];for(const t of tracks){if(cleanArtist(t.artist)==(t.artist||"").trim()&&cleanArtist(t.albumArtist)==(t.albumArtist||"").trim())continue;
  const old=t.ak,single=old.includes("\u0001single\u0001");t.artist=cleanArtist(t.artist);t.albumArtist=cleanArtist(t.albumArtist);t.ak=keyFor(single?"":t.album,t.albumArtist,t.artist,t.title);
  if(t.lyrMiss)delete t.lyrMiss;put("tracks",t);if(old!=t.ak)moves.push([old,t.ak])}
 if(!moves.length)return;
 (async()=>{for(const[a,b]of moves){await moveCover(a,b);moveAlb(a,b)}build();render()})();
 dbg(moves.length+" şarkıda sanatçı adı temizlendi");build();
}
const keyFor=(album,aa,artist,title)=>(album?(aa||artist)+"\u0001"+album:artist+"\u0001single\u0001"+title).toLowerCase();
function build(){
 mixCache=null;byId={};tracks.forEach(t=>byId[t.id]=t);
 const m=new Map();
 for(const t of tracks){if(!m.has(t.ak))m.set(t.ak,[]);m.get(t.ak).push(t)}
 albums=[...m].map(([k,ts])=>{
  ts.sort((a,b)=>(a.disc||1)-(b.disc||1)||(a.no||999)-(b.no||999)||a.title.localeCompare(b.title,"tr"));
  const arts=[...new Set(ts.map(t=>t.artist))],t0=ts[0];
  return{k,title:t0.album||t0.title,artist:t0.albumArtist||(arts.length>1?"Various Artists":arts[0]),year:ts.find(t=>t.year)?.year||"",genre:ts.find(t=>t.genre)?.genre||"",ids:ts.map(t=>t.id),dur:ts.reduce((s,t)=>s+(t.dur||0),0),added:Math.max(...ts.map(t=>t.added)),s:covers[k]?.s||fallback(k)};
 }).sort((a,b)=>b.added-a.added);
 albIdx=new Map(albums.map(a=>[a.k,a]));
 if(!view||!coll())view=albums[0]?{t:"album",k:albums[0].k}:null;
}
function artists(){
 const m=new Map();
 for(const a of albums){const n=a.artist;if(!m.has(n))m.set(n,{name:n,albums:[],count:0,added:0});const r=m.get(n);r.albums.push(a);r.count+=a.ids.length;r.added=Math.max(r.added,a.added)}
 for(const t of tracks){if(!m.has(t.artist)){m.set(t.artist,{name:t.artist,albums:[],count:0,added:0})}const r=m.get(t.artist);if(!r.albums.some(a=>a.k==t.ak)){r.extra=(r.extra||[]);r.extra.push(t.id)}}
 return[...m.values()].filter(r=>r.count||r.extra);
}
function coll(){
 if(!view)return null;
 if(view.t=="album"){const a=albOf(view.k);if(!a)return null;return{kind:"album",title:a.title,artist:a.artist,ids:a.ids,s:a.s,art:art(a,true),k:a.k,
  chips:[a.ids.length>3?"Albüm":a.ids.length>1?"EP":"Single",a.genre].filter(Boolean),meta:`${a.year?esc(a.year)+" · ":""}${a.ids.length} şarkı · ${len(a.dur)}`+(a.ids.every(i=>quality(byId[i]).ll)?` · <span class="ll"><svg width="16" height="12" viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M2 14c3-8 6-8 9 0s6 8 9 0 6-8 10 0"/></svg>Lossless</span>`:"")}}
 if(view.t=="genre"){const ts=tracks.filter(t=>genreOf(t)==view.id).sort((a,b)=>a.artist.localeCompare(b.artist,"tr")||a.album.localeCompare(b.album,"tr")||(a.disc||1)-(b.disc||1)||(a.no||0)-(b.no||0));if(!ts.length)return null;
  const ids=ts.map(t=>t.id),a0=albOf(ts[0].ak);return{kind:"genre",title:view.id,artist:`${new Set(ts.map(t=>t.artist)).size} sanatçı`,ids,s:a0?a0.s:fallback("g"+view.id),art:idsArt(ids,view.id,"g"+view.id),chips:["Tür"],meta:`${ids.length} şarkı · ${len(ts.reduce((s,t)=>s+(t.dur||0),0))}`}}
 if(view.t=="mix"){const m=getMixes().find(x=>x.id==view.id);if(!m)return null;const ids=m.ids.filter(i=>byId[i]),a0=ids.length&&albOf(byId[ids[0]].ak);
  return{kind:"mix",title:m.title,artist:m.sub,ids,s:a0?a0.s:fallback(m.id),art:idsArt(ids,m.title,m.id),m,chips:["Mix","Bugün için"],meta:`${ids.length} şarkı · ${len(ids.reduce((s,i)=>s+(byId[i].dur||0),0))}`}}
 const p=pls.find(x=>x.id==view.id);if(!p)return null;
 const ids=p.ids.filter(i=>byId[i]),a0=ids.length&&albOf(byId[ids[0]].ak);
 return{kind:"pl",title:p.name,artist:"Playlist",ids,s:covers["pl:"+p.id]?.s||(a0?a0.s:fallback(p.id)),art:plArt(p,true),p,chips:["Playlist"],meta:`${ids.length} şarkı · ${len(ids.reduce((s,i)=>s+(byId[i].dur||0),0))}`};
}

/* ---------- lyrics ---------- */
// "Artist - Title" from a file name. A leading track number ("01 - ", "3. ", "07 ") is dropped, but "50 Cent - ..." stays an artist.
function nameParts(base){const b=base.replace(/^(?:\d{1,2}\s*[.)_\-]+\s*|0\d\s+)(?=\S)/,""),m=b.match(/^(.+?)\s+-\s+(.+)$/);return m?{fa:m[1],ft:m[2]}:{fa:"",ft:b}}
function parseLRC(txt){
 if(!txt||!/\[\d+:\d+/.test(txt))return null;
 const out=[],off=(+(txt.match(/\[offset:\s*([+-]?\d+)\s*\]/i)||[])[1]||0)/1000; // [offset:+500] = show half a second earlier
 for(const line of txt.split(/\r?\n/)){const tags=[...line.matchAll(/\[(\d+):(\d+(?:[.:]\d+)?)\]/g)];if(!tags.length)continue;const s=line.replace(/\[[^\]]*\]/g,"").replace(/<\d+:\d+(?:[.:]\d+)?>/g,"").replace(/\s+/g," ").trim();for(const m of tags)out.push({t:Math.max(0,+m[1]*60+parseFloat(m[2].replace(":","."))-off),s})}
 return out.length?out.sort((a,b)=>a.t-b.t):null;
}
const baseName=n=>n.replace(/\.[^.]+$/,"").toLowerCase();

/* ---------- import ---------- */
const AUDIO=/\.(mp3|m4a|aac|flac|wav|ogg|oga|opus|mp4)$/i;
const readTags=f=>new Promise(res=>{if(!window.jsmediatags)return res({});const to=setTimeout(()=>res({}),8000);try{jsmediatags.read(f,{onSuccess:t=>{clearTimeout(to);res(t.tags||{})},onError:()=>{clearTimeout(to);res({})}})}catch(e){clearTimeout(to);res({})}});
const readDur=f=>new Promise(res=>{const a=new Audio(),u=URL.createObjectURL(f.slice(0,f.size,MIME[(f.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase()]||f.type||"audio/mpeg")),done=v=>{clearTimeout(to);URL.revokeObjectURL(u);res(v<0?-1:isFinite(v)?v:0)},to=setTimeout(()=>done(0),7000);a.preload="metadata";a.onloadedmetadata=()=>done(a.duration);a.onerror=()=>done(-1);a.src=u});
const txt=v=>typeof v=="string"?v.trim():(v&&typeof v.data=="string"?v.data.trim():"");
const trackNo=tg=>{let v=tg.track;if(v&&typeof v=="object")v=v.data??v.track;if(v&&typeof v=="object")v=v.track;return parseInt(v)||0};
const lyricsOf=tg=>{let v=tg.lyrics||(tg.USLT&&tg.USLT.data);if(!v)return"";if(typeof v=="string")return v;if(v.lyrics)return v.lyrics;if(v.data)return typeof v.data=="string"?v.data:(v.data.lyrics||"");return""};
async function scaled(blob,max,q){
 try{const bmp=await createImageBitmap(blob);const r=Math.min(1,max/Math.max(bmp.width,bmp.height));
  if(r==1&&blob.size<400000&&max>400){bmp.close&&bmp.close();return await fresh(blob)}
  const c=document.createElement("canvas");c.width=Math.round(bmp.width*r);c.height=Math.round(bmp.height*r);c.getContext("2d").drawImage(bmp,0,0,c.width,c.height);bmp.close&&bmp.close();
  return await new Promise(res=>c.toBlob(b=>res(b||blob),"image/jpeg",q||.86));
 }catch(e){return blob}
}
async function autoCrop(blob){
 try{const bmp=await createImageBitmap(blob),W=bmp.width,H=bmp.height,sc=160/Math.max(W,H),w=Math.max(16,Math.round(W*sc)),h=Math.max(16,Math.round(H*sc));
  const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(bmp,0,0,w,h);const D=x.getImageData(0,0,w,h).data;
  const uni=(x0,x1,y0,y1)=>{let n=0,s=[0,0,0],q=[0,0,0];for(let y=y0;y<y1;y++)for(let xx=x0;xx<x1;xx++){const i=(y*w+xx)*4;for(let k=0;k<3;k++){s[k]+=D[i+k];q[k]+=D[i+k]*D[i+k]}n++}
   let v=0;for(let k=0;k<3;k++){const m=s[k]/n;v+=q[k]/n-m*m}return Math.sqrt(Math.max(0,v/3))<11};
  const sideCols=(y0,y1)=>{let l=0,r=w-1;while(l<w*.45&&uni(l,l+1,y0,y1))l++;while(r>w*.55&&uni(r,r+1,y0,y1))r--;return[l,r]};
  let box=null;const ar=W/H;
  if(ar>1.5&&ar<2){const[l,r]=sideCols(0,h);box=[l,0,r-l+1,h]}
  else if(ar>.85&&ar<1.18){let t=0,b=h-1;while(t<h*.4&&uni(0,w,t,t+1))t++;while(b>h*.6&&uni(0,w,b,b+1))b--;
   if(t>h*.05&&h-1-b<h*.05)b=h-1-t;if(h-1-b>h*.05&&t<h*.05)t=h-1-b;
   const bh=b-t+1,bar=w/bh;if(t>h*.05&&bar>1.5&&bar<2){const[l,r]=sideCols(t,b+1);box=[l,t,r-l+1,bh]}}
  if(!box){bmp.close&&bmp.close();return blob}
  let[bx,by,bw,bh]=box;if(bw/bh>1.2||bh/bw>1.2){const sz=Math.min(bw,bh);bx+=(bw-sz)/2;by+=(bh-sz)/2;bw=bh=sz}
  const ix=bw*.01;bx+=ix;by+=ix;bw-=2*ix;bh-=2*ix;
  const X=bx/sc,Y=by/sc,S=Math.min(bw,bh)/sc,o=Math.min(1000,Math.round(S));if(S<120){bmp.close&&bmp.close();return blob}
  const c2=document.createElement("canvas");c2.width=c2.height=o;c2.getContext("2d").drawImage(bmp,X,Y,S,S,0,0,o,o);bmp.close&&bmp.close();
  const out=await new Promise(r=>c2.toBlob(r,"image/jpeg",.9));if(out)dbg("kapak kenar boşluğu kırpıldı");return out||blob;
 }catch(e){return blob}
}
async function setCover(k,blob,raw){
 try{blob=await fresh(blob)}catch(e){return false}
 if(!raw)blob=await autoCrop(blob);
 const big=await scaled(blob,1000),thumb=await scaled(big,300,.8),s=await paletteOf(thumb);if(!s)return false;
 const o=covers[k];if(o){if(o.url&&!o.remote)URL.revokeObjectURL(o.url);if(o.turl)URL.revokeObjectURL(o.turl)}
 covers[k]={k,blob:big,thumb,s,url:URL.createObjectURL(big),turl:URL.createObjectURL(thumb)};delete artCache[k];await put("covers",{k,blob:big,thumb,s});return true;
}
async function migrateFiles(){ // move audio out of the track records into their own store (written once, never rewritten)
 if(!legacy.size||!db)return;const L=tracks.filter(t=>legacy.has(t.id));let i=0;dbg("dosyalar yeni kayda taşınıyor: "+L.length);
 for(const t of L){
  if(L.length>5&&!document.hidden)toast(`Kütüphane güvenli kayda taşınıyor ${++i}/${L.length}`,true);
  let nb=null;try{nb=new Blob([await t.blob.arrayBuffer()],{type:mimeOf(t)})}catch(e){}
  if(!nb){legacy.delete(t.id);t.lost=true;await put("tracks",t);continue}
  if((await put("files",{id:t.id,blob:nb}))==null){dbg("taşıma durdu (depolama?)");break}
  t.blob=nb;legacy.delete(t.id);await put("tracks",t);
 }
 if(L.length>5)$("toast").classList.remove("show");
}
async function checkFiles(){ // find songs whose stored audio can no longer be read
 let n=0,back=0;for(const t of tracks){if(t.path)continue;if(await readable(t.blob)){if(t.lost){delete t.lost;put("tracks",t);back++}continue}if(await reread(t)){back++;continue}if(!t.lost){t.lost=true;put("tracks",t)}n++}
 if(back){dbg(back+" şarkının dosyası yeniden bulundu");build();render()}
 if(n){dbg(n+" şarkının dosyası okunamıyor");build();render();toast(`${n} şarkının dosyası kayıp · Library ⋯ → Kayıp dosyalar`)}
}
async function checkCovers(){ // covers whose image data was lost: drop them and rebuild from the song's own tags
 let n=0;for(const c of Object.values(covers)){if(c.remote||!c.blob)continue;if(await readable(c.blob)&&(!c.thumb||await readable(c.thumb)))continue;
  const k=c.k;if(c.url)URL.revokeObjectURL(c.url);if(c.turl)URL.revokeObjectURL(c.turl);delete covers[k];delete artCache[k];await del("covers",k);n++;
  if(k.startsWith("mv:")||k.startsWith("pl:")||k.startsWith("bg:"))continue;
  const t=tracks.find(x=>x.ak==k&&!x.lost);if(t&&t.path){await folderCover(t);continue}if(t&&t.blob){const tg=await readTags(t.blob);if(tg.picture&&tg.picture.data)await setCover(k,new Blob([new Uint8Array(tg.picture.data)],{type:tg.picture.format||"image/jpeg"}))}}
 if(n){dbg(n+" bozuk kapak onarıldı");bgK=null;$("heroArt").dataset.k="";$("mArt").dataset.k="";build();render()}
}
function kbps(t){return t.dur?Math.round(t.size*8/t.dur/1000):0}
function tierOf(t){const q=quality(t),k=kbps(t),ext=(t.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase();if(q.ll)return 0;const eff=ext=="m4a"||ext=="aac"||ext=="opus"||ext=="ogg"?k*1.4:k;return eff>=250?1:eff>=170?2:3}
function qualityPanel(){
 const T=[["Kayıpsız (FLAC/ALAC/WAV)","CD kalitesi ya da üstü"],["Yüksek","≈256–320 kbps, kulakla ayırt etmesi zor"],["Orta","≈160–250 kbps, iyi kulaklıkta fark edilir"],["Düşük","160 kbps altı, tizler ve davullar bulanık"]];
 const G=[[],[],[],[]];tracks.forEach(t=>G[tierOf(t)].push(t));
 const low=G[3].sort((a,b)=>kbps(a)-kbps(b));
 dialog(`<h3>Ses kalitesi</h3><p class="hint" style="margin-top:0">Oynatıcı dosyaları olduğu gibi, işlemeden çalar (ekolayzır kapalıyken). Duyduğun kalite dosyanın kalitesi kadardır.</p>
  <div class="cals" style="margin-top:6px">${T.map((x,i)=>`<div><b>${G[i].length}</b><span>${x[0]}<br>${x[1]}</span></div>`).join("")}</div>
  ${low.length?`<h4>En düşük kaliteli şarkılar</h4><div class="res glass" style="max-height:34vh;overflow:auto">${low.slice(0,60).map(t=>`<div class="row" style="cursor:default"><div class="rt"><strong>${esc(t.title)}</strong><small>${esc(t.artist)} · ${esc(quality(t).label)}</small></div></div>`).join("")}</div>
  <p class="hint">Daha iyi ses için bu şarkıları daha yüksek kaliteli bir kaynaktan indirip tekrar ekle. YouTube'dan indiriyorsan MP3'e dönüştürmek yerine M4A (AAC) seç: her dönüştürme kaliteyi biraz daha düşürür.</p>`:`<p class="hint">Düşük kaliteli şarkı yok.</p>`}
  <div class="dlgb"><button class="ok" data-close>Tamam</button></div>`);
}
function lostPanel(){
 const L=tracks.filter(t=>t.lost);
 if(!L.length)return toast("Kayıp dosya yok, hepsi yerinde");
 dialog(`<h3>Kayıp dosyalar · ${L.length}</h3><p class="hint" style="margin-top:0">Bu şarkıların ses dosyası telefonun depolamasında artık okunamıyor. Aynı dosyaları tekrar seçersen istatistikleri, favorileri ve playlistleriyle birlikte geri gelir.</p>
  <div class="res glass" style="max-height:40vh;overflow:auto">${L.map(t=>`<div class="row" style="cursor:default"><div class="rt"><strong>${esc(t.title)}</strong><small>${esc(t.artist)} · ${esc(t.name)}</small></div></div>`).join("")}</div>
  <div class="dlgb"><button class="glass" data-lrm>Listeden sil</button><button class="ok" data-lre>Dosyaları yeniden ekle</button></div>`,box=>{
  box.addEventListener("click",e=>{if(e.target.closest("[data-lre]")){closeDlg();pick()}if(e.target.closest("[data-lrm]")){closeDlg();removeIds(L.map(t=>t.id))}})});
}
async function cropOldCovers(){
 if(ls.get("crop1",false))return 0;let n=0;
 for(const c of Object.values(covers)){if(c.remote||!c.blob||c.k.startsWith("mv:")||c.k.startsWith("pl:")||c.k.startsWith("bg:"))continue;
  const nb=await autoCrop(c.blob);if(nb!==c.blob){const big=await scaled(nb,1000),thumb=await scaled(big,300,.8),s=await paletteOf(thumb)||c.s;
   if(c.url)URL.revokeObjectURL(c.url);if(c.turl)URL.revokeObjectURL(c.turl);Object.assign(c,{blob:big,thumb,s,url:URL.createObjectURL(big),turl:URL.createObjectURL(thumb)});delete artCache[c.k];
   await put("covers",{k:c.k,blob:big,thumb,s});n++}
  await new Promise(r=>setTimeout(r,30))}
 ls.set("crop1",true);if(n){dbg(n+" kapak kırpıldı");build()}
 return n;
}
async function migrateCovers(){ // older covers: full-size art and no thumbnail; shrink them once in the background
 let n=0;
 for(const c of Object.values(covers)){
  if(c.remote||c.thumb||!c.blob||c.k.startsWith("mv:")||c.k.startsWith("bg:"))continue;
  const big=await scaled(c.blob,1000),thumb=await scaled(big,300,.8);
  if(c.url)URL.revokeObjectURL(c.url);Object.assign(c,{blob:big,thumb,url:URL.createObjectURL(big),turl:URL.createObjectURL(thumb)});
  await put("covers",{k:c.k,blob:big,thumb,s:c.s});n++;await new Promise(r=>setTimeout(r,60));
 }
 return n;
}
async function addFiles(list){try{await addFiles0(list)}catch(e){dbg("ekleme hatası: "+(e&&e.message));toast("Eklerken bir hata oldu, tekrar dene");build();render()}}
async function addFiles0(list){
 const all=[...list],lrcs=all.filter(f=>/\.lrc$/i.test(f.name)),files=all.filter(f=>!/\.lrc$/i.test(f.name)&&(f.type.startsWith("audio/")||AUDIO.test(f.name)));
 const lrcMap={};for(const f of lrcs){try{lrcMap[baseName(f.name)]=await f.text()}catch(e){}}
 if(!files.length&&!lrcs.length)return toast("Ses dosyası bulunamadı");
 let lyrN=0;
 for(const t of tracks){const l=lrcMap[baseName(t.name)];if(l){t.lyr=l;lyrN++;await put("tracks",t)}}
 const seen=new Set(tracks.map(t=>t.name+"|"+t.size));let n=0,skip=0,bad=0,full=false,firstAk=null,restored=0;
 for(const f of files){
  if(seen.has(f.name+"|"+f.size)){const ex=tracks.find(t=>t.name==f.name&&t.size==f.size);
   if(ex&&(ex.lost||!(await readable(ex.blob)))){let nb=null;try{nb=new Blob([await f.arrayBuffer()],{type:mimeOf(ex)})}catch(e){}
    if(nb&&(await put("files",{id:ex.id,blob:nb}))!=null){ex.blob=nb;delete ex.lost;legacy.delete(ex.id);await put("tracks",ex);mem.delete(ex.id);restored++;continue}}
   skip++;continue}
  toast(`Ekleniyor ${n+skip+bad+1}/${files.length}`,true);
  const dur=await readDur(f);if(dur<0){bad++;continue}
  const tg=await readTags(f);
  const{fa,ft}=nameParts(f.name.replace(/\.[^.]+$/,""));
  const artist=cleanArtist(txt(tg.artist)||fa)||"Unknown Artist",album=txt(tg.album),albumArtist=cleanArtist(txt(tg.TPE2)||txt(tg.aART)||""),title=txt(tg.title)||ft;
  const ak=keyFor(album,albumArtist,artist,title);
  let blob=null;const fty=MIME[(f.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase()]||f.type||"audio/mpeg";try{blob=new Blob([await f.arrayBuffer()],{type:fty})}catch(e){}
  if(!blob){bad++;continue}
  const t={id:uid(),name:f.name,size:f.size,blob,title,artist,album:album||title,albumArtist,no:trackNo(tg),disc:parseInt(txt(tg.TPOS)||"")||1,
   year:(txt(tg.year)||"").slice(0,4),genre:txt(tg.genre).replace(/^\(\d+\)/,""),dur,ak,added:Date.now()+n,plays:0,last:0,lyr:lrcMap[baseName(f.name)]||lyricsOf(tg)||""};
  if(t.lyr)lyrN++;
  if(!covers[ak]&&tg.picture&&tg.picture.data)await setCover(ak,new Blob([new Uint8Array(tg.picture.data)],{type:tg.picture.format||"image/jpeg"}));
  if(db&&(await put("files",{id:t.id,blob}))==null){full=true;break}
  if(db&&(await put("tracks",t))==null){await del("files",t.id);full=true;break}
  if(!firstAk)firstAk=ak;tracks.push(t);seen.add(f.name+"|"+f.size);n++;
  if(n==1||n%5==0){build();render()}
 }
 build();
 if(restored&&!n)render();
 if(firstAk){view={t:"album",k:firstAk};go("coll")}else render();
 if(cfg.autometa&&n)setTimeout(()=>autoMeta(tracks.slice(-n)),1500);
 if(cfg.autocover&&n)(async()=>{for(const a of albums.filter(a=>!covers[a.k]).slice(0,30)){if(await fetchCover(a.k))afterCover(a.k);await new Promise(r=>setTimeout(r,1100))}})();
 const parts=[full&&"Depolama doldu, kalanlar eklenemedi",restored&&`${restored} kayıp dosya geri geldi`,n&&`${n} şarkı eklendi`,skip&&`${skip} zaten vardı`,bad&&`${bad} dosya bu cihazda çalınamıyor`,lyrN&&`${lyrN} söz`].filter(Boolean);
 toast(parts.length?parts.join(" · "):"Hepsi zaten library'de");
 if(n)setTimeout(()=>offerUpgrades(tracks.slice(-n)),900);
}

/* ---------- theme ---------- */
