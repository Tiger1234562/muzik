function seeded(arr,seed){let x=hash(seed)||1;const rnd=()=>(x=(Math.imul(x,1103515245)+12345)>>>0)/4294967296;const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a}
let mixCache=null;
function getMixes(){
 const day=new Date().toDateString();
 if(mixCache&&mixCache.day==day&&mixCache.n==tracks.length)return mixCache.list;
 const L=[],add=(id,title,sub,ts)=>{const ids=[...new Set(ts.map(t=>t.id))];if(ids.length>=3)L.push({id,title,sub,ids})};
 const fav=tracks.filter(t=>favs.has(t.id)||favAlb.has(t.ak)||(t.plays||0)>=3);
 add("fav","Favori Mix","Favorilerin ve sık dinlediklerin",seeded(fav,day+"f").slice(0,40));
 add("disc","Keşfet Mix","Az dinlediğin şarkılar",seeded(tracks.filter(t=>(t.plays||0)<=1),day+"d").slice(0,30));
 add("replay","Tekrar dinle","En çok çalınanlar",tracks.filter(t=>t.plays).sort((a,b)=>b.plays-a.plays).slice(0,30));
 add("new","Yeni eklenenler","Son eklediğin 30 şarkı",[...tracks].sort((a,b)=>b.added-a.added).slice(0,30));
 const g={};tracks.forEach(t=>{const k=(t.genre||"").trim();if(k)(g[k]=g[k]||[]).push(t)});
 Object.entries(g).filter(x=>x[1].length>=4).sort((a,b)=>b[1].length-a[1].length).slice(0,4).forEach(([k,ts])=>add("g:"+k,k+" Mix","Tür mixi",seeded(ts,day+k).slice(0,40)));
 const dc={};tracks.forEach(t=>{const y=parseInt(t.year);if(y>1900)(dc[Math.floor(y/10)*10]=dc[Math.floor(y/10)*10]||[]).push(t)});
 Object.entries(dc).filter(x=>x[1].length>=4).sort((a,b)=>b[0]-a[0]).forEach(([d,ts])=>add("y:"+d,(d%100==0?"2000":String(d).slice(2))+"'ler Mix","On yıl mixi",seeded(ts,day+d).slice(0,40)));
 const ap={};tracks.forEach(t=>{if(t.plays)ap[t.artist]=(ap[t.artist]||0)+t.plays});
 Object.entries(ap).sort((a,b)=>b[1]-a[1]).slice(0,3).forEach(([a])=>{const own=tracks.filter(t=>t.artist==a),gs=new Set(own.map(t=>t.genre).filter(Boolean));
  add("a:"+a,a+" Radyo","Sanatçı ve benzerleri",seeded([...own,...seeded(tracks.filter(t=>t.artist!=a&&gs.has(t.genre)),day+a).slice(0,15)],day+"r"+a).slice(0,40))});
 mixCache={day,n:tracks.length,list:L};return L;
}
function idsArt(ids,title,key){
 const ks=[...new Set(ids.filter(i=>byId[i]).map(i=>byId[i].ak))];
 if(ks.length>=4)return`<div class="mos">${ks.slice(0,4).map(k=>`<div>${art(albOf(k))}</div>`).join("")}</div>`;
 if(ks.length)return art(albOf(ks[0]));
 return art({k:null,title,s:fallback(key)});
}
function initDaily(){if(daily)return;daily={};hist.forEach(([id,ts])=>{const t=byId[id];if(!t)return;const k=dayKey(ts);daily[k]=(daily[k]||0)+Math.min(t.dur||180,900)});ls.set("daily",daily)}
function calData(){
 initDaily();const plays={},night=[0,0];hist.forEach(([id,ts])=>{const k=dayKey(ts);plays[k]=(plays[k]||0)+1;const h=new Date(ts).getHours();if(h<5)night[0]++;else if(h>=5&&h<9)night[1]++});
 const act=k=>(daily[k]||0)>=60||(plays[k]||0)>0;
 const today=new Date();today.setHours(12,0,0,0);
 let cur=0;{const d=new Date(today);if(!act(dayKey(d)))d.setDate(d.getDate()-1);while(act(dayKey(d))){cur++;d.setDate(d.getDate()-1)}}
 const keys=new Set([...Object.keys(daily),...Object.keys(plays)]);const sorted=[...keys].filter(act).sort();
 let best=0,run=0,prevT=null;for(const k of sorted){const t=new Date(k+"T12:00:00").getTime();run=prevT!=null&&Math.round((t-prevT)/864e5)==1?run+1:1;prevT=t;if(run>best)best=run}
 const y=String(today.getFullYear());const activeYear=sorted.filter(k=>k.startsWith(y)).length;
 let bestDay=null;for(const k of Object.keys(daily))if(!bestDay||daily[k]>daily[bestDay])bestDay=k;
 return{plays,act,cur,best,activeYear,bestDay,night}
}
const TRM=["Oca","Şub","Mar","Nis","May","Haz","Tem","Ağu","Eyl","Eki","Kas","Ara"];
function calHTML(){
 const D=calData(),W=26,today=new Date();today.setHours(12,0,0,0);
 const start=new Date(today);start.setDate(start.getDate()-((today.getDay()+6)%7)-(W-1)*7);
 let cells="",months="",lastM=-1;
 for(let w=0;w<W;w++){const wd=new Date(start);wd.setDate(start.getDate()+w*7);
  const m=wd.getMonth();months+=`<span>${m!=lastM&&wd.getDate()<=7?TRM[m]:""}</span>`;if(wd.getDate()<=7)lastM=m;
  for(let r=0;r<7;r++){const d=new Date(start);d.setDate(start.getDate()+w*7+r);const k=dayKey(d),sec=daily[k]||0,pl=D.plays[k]||0;
   const fut=d>today,lv=fut?"fut":!sec&&!pl?"":sec<900?"l1":sec<2700?"l2":sec<5400?"l3":"l4";
   cells+=`<i class="${lv}${k==dayKey(today)?" td":""}" data-cal="${k}"></i>`}}
 const fm=s=>s>=3600?(s/3600).toFixed(1).replace(".0","")+" sa":Math.round(s/60)+" dk";
 const bd=D.bestDay&&daily[D.bestDay]>=60?new Date(D.bestDay+"T12:00:00"):null;
 return`<div class="h3">Dinleme takvimi</div><div class="cal glass"><div class="calm">${months}</div><div class="calg">${cells}</div>
  <div class="calk">Az<i style="opacity:.1"></i><i style="opacity:.32"></i><i style="opacity:.55"></i><i style="opacity:.78"></i><i></i>Çok</div>
  <div class="cals"><div><b>${D.cur} gün</b><span>şu anki seri</span></div><div><b>${D.best} gün</b><span>en uzun seri</span></div>
  <div><b>${D.activeYear}</b><span>bu yıl aktif gün</span></div><div><b>${bd?fm(daily[D.bestDay]):"—"}</b><span>${bd?"en iyi gün · "+bd.getDate()+" "+TRM[bd.getMonth()]:"en iyi gün"}</span></div></div></div>`+badgesHTML(D);
}
function badgesHTML(D){
 const plays=tracks.reduce((s,t)=>s+(t.plays||0),0),hrs=(listenSec+sessListen)/3600,uniq=tracks.filter(t=>t.plays).length,top=Math.max(0,...tracks.map(t=>t.plays||0));
 const fullAlb=albums.some(a=>a.ids.length>=5&&a.ids.every(id=>(byId[id]?.plays||0)>0));
 const B=[["🎧","İlk adım",plays,1,"çalma"],["💯","Yüzlük",plays,100,"çalma"],["🏆","Binlik",plays,1000,"çalma"],
  ["⏱️","10 saat",hrs,10,"saat"],["🌊","100 saat",hrs,100,"saat"],["🔥","Haftalık seri",D.best,7,"gün"],
  ["⚡","Aylık seri",D.best,30,"gün"],["🌙","Gece kuşu",D.night[0],50,"gece çalması"],["🌅","Erkenci",D.night[1],50,"sabah çalması"],
  ["🧭","Kaşif",uniq,100,"farklı şarkı"],["💘","Sadık",top,50,"aynı şarkı"],["💿","Albüm sever",fullAlb?1:0,1,"tam albüm"]];
 const got=B.filter(b=>b[2]>=b[3]).length;
 return`<div class="h3">Rozetler · ${got}/${B.length}</div><div class="bdg">${B.map(([e,n,v,g,u])=>{const ok=v>=g;return`<div class="glass${ok?"":" lk"}"><b>${e}</b><strong>${n}</strong><small>${ok?"Kazanıldı":(u=="saat"?v.toFixed(1):Math.floor(v))+"/"+g+" "+u}</small></div>`}).join("")}</div>`;
}
const HISTMAX=20000; // more than a year of heavy listening (~600 KB); with 3000 the yearly summary lost its first months
function logPlay(t){hist.push([t.id,Date.now()]);if(hist.length>HISTMAX)hist=hist.slice(-HISTMAX);ls.set("hist",hist)}
function radio(id){
 const t=byId[id];if(!t)return[];
 const N=tracks.length,yr=parseInt(t.year)||0,lim=Math.max(1,Math.min(N-2,400));
 const recent=new Set([...queue.slice(-lim),...hist.slice(-lim).map(h=>h[0])]);
 const sc=x=>(x.artist==t.artist?3:0)+(x.albumArtist&&x.albumArtist==t.albumArtist?1:0)+(x.genre&&x.genre==t.genre?2:0)+(yr&&Math.abs((parseInt(x.year)||0)-yr)<6?1:0)+(favs.has(x.id)?1:0)+Math.random()*1.5;
 let pool=tracks.filter(x=>x.id!=id&&!recent.has(x.id));
 if(pool.length<Math.min(5,N-1)){const last=new Set(queue.slice(-Math.ceil(N/3)));pool=tracks.filter(x=>x.id!=id&&!last.has(x.id))}
 if(!pool.length)pool=tracks.filter(x=>x.id!=id);
 const o=pool.map(x=>[sc(x),x.id]).sort((a,b)=>b[0]-a[0]).slice(0,15).map(x=>x[1]);
 let pa=artK(id);for(let i=0;i<o.length;i++){if(artK(o[i])&&artK(o[i])==pa){for(let j=i+1;j<o.length;j++)if(artK(o[j])!=pa){[o[i],o[j]]=[o[j],o[i]];break}}pa=artK(o[i])}
 return o;
}
function quality(t){
 const ext=(t.name.match(/\.([^.]+)$/)||[,""])[1].toUpperCase(),kb=t.dur?Math.round(t.size*8/t.dur/1000):0;
 const ll=/^(FLAC|WAV|AIFF?|ALAC)$/.test(ext)||(ext=="M4A"&&kb>500);
 return{ll,label:(ext||"?")+(ll?" · Lossless":kb?` · ${kb} kbps`:"")};
}
const isPinned=v=>pins.some(x=>JSON.stringify(x)==JSON.stringify(v));
function togglePin(v){if(isPinned(v))pins=pins.filter(x=>JSON.stringify(x)!=JSON.stringify(v));else pins.unshift(v);ls.set("pins",pins);toast(isPinned(v)?"Ana sayfaya sabitlendi":"Sabitleme kaldırıldı")}
function viewCard(v){
 if(v.t=="album"){const a=albOf(v.k);if(!a)return"";return`<button class="card" data-k="${esc(a.k)}"><div class="cv">${art(a)}</div><strong>${esc(a.title)}</strong><small>${esc(a.artist)}</small></button>`}
 if(v.t=="pl"){const p=pls.find(x=>x.id==v.id);if(!p)return"";return`<button class="card" data-pl="${p.id}"><div class="cv">${plArt(p)}</div><strong>${esc(p.name)}</strong><small>Playlist</small></button>`}
 if(v.t=="genre"){const ts=tracks.filter(t=>genreOf(t)==v.id);if(!ts.length)return"";return`<button class="card" data-genre="${esc(v.id)}"><div class="cv">${idsArt(ts.map(t=>t.id),v.id,"g"+v.id)}</div><strong>${esc(v.id)}</strong><small>Tür · ${ts.length} şarkı</small></button>`}
 const m=getMixes().find(x=>x.id==v.id);if(!m)return"";return mixCard(m);
}
const mixCard=m=>`<button class="card" data-mix="${esc(m.id)}"><div class="cv mixt">${idsArt(m.ids,m.title,m.id)}<b>${esc(m.title)}</b></div><strong>${esc(m.title)}</strong><small>${esc(m.sub)}</small></button>`;

/* ---------- render ---------- */
