const iosVer=()=>{const m=navigator.userAgent.match(/OS (\d+)_(\d+)(?:_(\d+))?/);return m?`${m[1]}.${m[2]}${m[3]?"."+m[3]:""}`:""};
const standalone=()=>!!(navigator.standalone||matchMedia("(display-mode: standalone)").matches);
function bgCheck(){
 claimSession();
 const v=iosVer(),[ma,mi]=v.split(".").map(Number),bad26=ma==26&&mi<2,ses=navigator.audioSession&&navigator.audioSession.type;
 const day=Date.now()-864e5,sysStops=dbgLog.filter(([t,m])=>t>day&&/durdu \(sistem\)|başlamadı|reddedildi/.test(m)).length;
 const items=[
  [!!v&&!bad26,"iOS sürümü: "+(v||"bilinmiyor"),bad26?"iOS 26.0 ve 26.1'de ana ekran uygulamalarında ses çıkmama hatası var. Ayarlar → Genel → Yazılım Güncelleme'den güncelle.":"Sorun bilinmiyor."],
  [standalone(),standalone()?"Ana ekrandan açılmış":"Safari'de açılmış","Arka plan çalma için Oynatıcı'yı ana ekrandaki ikondan aç."],
  [ses=="playback","Ses oturumu: "+(ses||"desteklenmiyor"),ses=="playback"?"Kilitliyken ses kısılmamalı.":"Bu iOS sürümü ses oturumunu desteklemiyor; kilitliyken ses kısılabilir."],
  [!eq.on,eq.on?"Ekolayzır açık":"Ekolayzır kapalı","Ekolayzır açıkken iPhone arka planda sesi kesebilir."],
  [sysStops==0,`Son 24 saatte ${sysStops} beklenmeyen durma`,sysStops?"Ayrıntılar Tanılama günlüğünde.":"Günlükte sorun yok."]];
 dialog(`<h3>Arka plan çalma kontrolü</h3>${items.map(([ok,t,h])=>`<div class="row" style="cursor:default;align-items:flex-start"><b style="width:26px;font-size:18px;color:${ok?"#34c759":"#ff9f0a"}">${ok?"✓":"!"}</b><div class="rt"><strong style="white-space:normal">${esc(t)}</strong><small style="white-space:normal">${esc(h)}</small></div></div>`).join("")}
  <p class="hint">Test: bir albümü uygulamanın içinden başlat, sesi duy, ekranı kilitle ve en az bir şarkı geçişini bekle.</p><div class="dlgb"><button class="glass" data-dbg2>Günlüğü aç</button><button class="ok" data-close>Tamam</button></div>`,box=>box.addEventListener("click",e=>{if(e.target.closest("[data-dbg2]"))showDbg()}));
}
function showDbg(){
 const txt=dbgLog.slice().reverse().map(([t,m,ct,h,r,n])=>`${new Date(t).toLocaleTimeString("tr")} ${h?"🔒":"  "} ${m} @${ct}s${r!=null?` r${r}n${n}`:""}`).join("\n")||"Henüz kayıt yok.";
 dialog(`<h3>Tanılama günlüğü</h3><p class="hint" style="margin-top:0">Müzik kendi kendine durursa bu listeyi kopyalayıp bana gönder. 🔒 = ekran kilitliyken.</p><textarea readonly style="min-height:46vh;font-size:12px;font-family:ui-monospace,monospace">${esc(txt)}</textarea><div class="dlgb"><button class="glass" data-dclr>Temizle</button><button class="ok" data-dcp>Kopyala</button></div>`,box=>{
  box.addEventListener("click",async e=>{
   if(e.target.closest("[data-dcp]")){try{await navigator.clipboard.writeText(txt);toast("Kopyalandı")}catch(_){box.querySelector("textarea").select();toast("Seçili, Kopyala'ya dokun")}}
   if(e.target.closest("[data-dclr]")){dbgLog=[];ls.set("dbg",dbgLog);closeDlg();toast("Günlük temizlendi")}
  })});
}

function histPanel(){
 const ev=hist.filter(([id])=>byId[id]).sort((a,b)=>b[1]-a[1]).slice(0,400);
 const dayName=ts=>{const d=new Date(ts),t=new Date();t.setHours(0,0,0,0);const diff=Math.round((t-new Date(d.getFullYear(),d.getMonth(),d.getDate()))/864e5);return diff==0?"Bugün":diff==1?"Dün":d.toLocaleDateString("tr",{day:"numeric",month:"long",weekday:"long"})};
 let h="",last="";
 for(const[id,ts]of ev){const dn=dayName(ts);if(dn!=last){h+=`${last?"</div>":""}<h4>${esc(dn)}</h4><div class="res glass" style="margin-top:6px">`;last=dn}const t=byId[id];
  h+=`<div class="row" style="cursor:default"><i class="th">${artT(t)}</i><div class="rt"><strong>${esc(t.title)}</strong><small>${esc(t.artist)}</small></div><em>${new Date(ts).toLocaleTimeString("tr",{hour:"2-digit",minute:"2-digit"})}</em></div>`}
 if(last)h+="</div>";
 dialog(`<h3>Dinleme geçmişi</h3>${h||'<p class="hint">Henüz geçmiş yok.</p>'}<div class="dlgb"><button class="ok" data-close>Tamam</button></div>`);
}

function plCover(p){
 $("imgFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;toast("Kapak hazırlanıyor…",true);
  const ok=await setCover("pl:"+p.id,f,true);toast(ok?"Kapak güncellendi":"Bu görsel okunamadı");$("heroArt").dataset.k="";bgK=null;render()};
 $("imgFile").click();
}

/* ---------- settings ---------- */
const SWATCH=["#1d5bd8","#e0233b","#ff5fa8","#8b5cf6","#0ea5a4","#2f8f5b","#f59e0b","#475569"];
const FONTS={jakarta:['"Plus Jakarta Sans",system-ui,sans-serif',"Oynatıcı (varsayılan)"],system:['-apple-system,system-ui,sans-serif',"iPhone (SF Pro)"],rounded:['ui-rounded,"SF Pro Rounded",-apple-system,sans-serif',"Yuvarlak"],serif:['ui-serif,"New York",Georgia,serif',"Serif"],mono:['ui-monospace,"SF Mono",Menlo,monospace',"Mono"]};
function applyCfg(){const h=document.documentElement;h.style.setProperty("--font",(FONTS[cfg.font]||FONTS.jakarta)[0]);
 ["r-sharp","r-round"].forEach(c=>h.classList.remove(c));if(cfg.radius!="normal")h.classList.add("r-"+cfg.radius);
 ["bg-flat","bg-deep"].forEach(c=>h.classList.remove(c));if(cfg.bg!="grad")h.classList.add("bg-"+cfg.bg);h.classList.toggle("noblur",!cfg.blur);applyLook();h.classList.toggle("liquid",cfg.look=="liquid");h.classList.toggle("noanim",!cfg.anim);h.classList.toggle("c3",cfg.cols==3);h.style.setProperty("--lyr",cfg.lyr+"px");saveCfg();bgK=null;render()}
function applyLook(){
 const h=document.documentElement;
 document.body.style.zoom=cfg.scale&&cfg.scale!=100?cfg.scale/100:"";
 h.classList.toggle("compact",cfg.density=="compact");
 ["side-icons","side-hidden"].forEach(c=>h.classList.remove(c));if(cfg.side!="full")h.classList.add("side-"+cfg.side);
 h.classList.toggle("npc",cfg.npLayout=="center");
 h.style.setProperty("--bgb",cfg.bgBlur+"px");h.style.setProperty("--bgd",cfg.bgDim/100);
 let st=$("ucss");if(!st){st=document.createElement("style");st.id="ucss";document.body.appendChild(st)}if(st.textContent!=cfg.css)st.textContent=cfg.css||"";
 ["pbLyr","pbQ","pbEq","pbMini"].forEach(k=>{const b=$(k);if(b)b.style.display=cfg[k]===false||(k=="pbMini"&&!DESK)?"none":""});
 bgLayer();
 if(DESK)try{TA.core.invoke("set_close_to_tray",{on:!!cfg.tray})}catch(e){}
 if(ENGINE)try{TA.core.invoke("player_ctl",{cmd:"xfade",value:cfg.xfade=="auto"?-1:Number(cfg.xfade)||0})}catch(e){}
}
let bgShown="";
function bgLayer(){
 let src="",video=false;
 if(cfg.bgMode=="custom"){const c=covers["bg:custom"];if(c){src=c.url;video=!!c.video}}
 else if(cfg.bgMode=="cover"){const t=byId[cur],k=t?t.ak:(view&&view.t=="album"?view.k:null);src=k&&covers[k]?covers[k].url:""}
 document.documentElement.classList.toggle("hasbg",!!src);
 if(src==bgShown)return;bgShown=src;
 $("ubg").innerHTML=!src?"":video?`<video src="${src}" muted autoplay loop playsinline></video>`:`<img src="${src}" alt="">`;
 const v=$("ubg").querySelector("video");if(v){v.muted=true;v.play().catch(()=>{})}
}
$("bgFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;if(f.size>60*1048576)return toast("Dosya çok büyük (en fazla 60 MB)");
 let b=null;try{b=await fresh(f)}catch(err){}if(!b)return toast("Dosya okunamadı");const video=/^video\//.test(f.type);
 const k="bg:custom";if(covers[k]?.url)URL.revokeObjectURL(covers[k].url);covers[k]={k,blob:b,video,url:URL.createObjectURL(b)};await put("covers",{k,blob:b,video});
 cfg.bgMode="custom";bgShown="";applyCfg();toast("Arka plan ayarlandı")};
const THEMEKEYS=["mode","color","amoled","blur","anim","font","radius","bg","look","scale","density","bgMode","bgBlur","bgDim","side","npLayout","pbLyr","pbQ","pbEq","pbMini","css","lyr","cols"];
function exportTheme(){
 const data={app:"tide-theme",v:1,date:new Date().toISOString(),cfg:Object.fromEntries(THEMEKEYS.map(k=>[k,cfg[k]]))};
 const name="oynatici-tema.json",blob=new Blob([JSON.stringify(data,null,2)],{type:"application/json"}),file=new File([blob],name,{type:"application/json"});
 if(DESK)return download(blob,name);shareFile(file).then(r=>{if(r!="ok")download(blob,name)});
}
$("themeFile").onchange=async e=>{const f=e.target.files[0];e.target.value="";if(!f)return;let d;try{d=JSON.parse(await f.text())}catch(err){return toast("Bu dosya okunamadı")}
 if(!d||d.app!="tide-theme"||!d.cfg)return toast("Bu bir Oynatıcı teması değil");THEMEKEYS.forEach(k=>{if(k in d.cfg)cfg[k]=d.cfg[k]});if(cfg.bgMode=="custom"&&!covers["bg:custom"])cfg.bgMode="none";applyCfg();closeDlg();toast("Tema yüklendi")};
function settings(){
 const sw=(k,l,hint)=>`<label class="sw">${l}<input type="checkbox" data-cb="${k}" ${cfg[k]?"checked":""}></label>${hint?`<p class="hint" style="margin-top:0">${hint}</p>`:""}`;
 const ch=(k,opts)=>`<div class="chipset">${opts.map(([v,l])=>`<button data-ch="${k}" data-v="${v}" class="${String(cfg[k])==String(v)?"on":""}">${l}</button>`).join("")}</div>`;
 const html=()=>`<h3>Ayarlar</h3>
  <h4>Renk</h4>${ch("mode",[["album","Albüm rengi"],["fixed","Sabit renk"]])}
  ${cfg.mode=="fixed"?`<div class="sws">${SWATCH.map(c=>`<button data-col="${c}" class="${cfg.color==c?"on":""}" style="background:${c}" aria-label="${c}"></button>`).join("")}<label class="colpick ${SWATCH.includes(cfg.color)?"":"on"}" aria-label="Özel renk"><input type="color" id="colIn" value="${cfg.color}"></label></div><p class="hint" style="margin-top:0">Gökkuşağı daireye dokunup istediğin rengi seçebilirsin.</p>`:""}
  <h4>Tema</h4><label>Stil</label>${ch("look",[["classic","Klasik"],["liquid","Liquid Glass"]])}
  <label>Yazı tipi</label>${ch("font",Object.entries(FONTS).map(([k,[,l]])=>[k,l]))}
  <label>Köşeler</label>${ch("radius",[["sharp","Keskin"],["normal","Normal"],["round","Yuvarlak"]])}
  <label>Arka plan</label>${ch("bg",[["grad","Gradyan"],["flat","Düz renk"],["deep","Koyu"]])}
  ${sw("amoled","Saf siyah arka plan","OLED ekranda pil dostu; renk sadece butonlarda kalır.")}
  <label>Arayüz boyutu</label>${ch("scale",[[80,"%80"],[90,"%90"],[100,"%100"],[110,"%110"],[120,"%120"],[130,"%130"]])}
  <label>Yoğunluk</label>${ch("density",[["normal","Ferah"],["compact","Sık"]])}
  <label>Arka plan resmi</label>${ch("bgMode",[["none","Yok"],["cover","Çalan kapak"],["custom","Kendi resmim / videom"]])}
  ${cfg.bgMode=="custom"||covers["bg:custom"]?`<div class="row2"><button class="glass" data-bgpick>${covers["bg:custom"]?"Resmi / videoyu değiştir":"Resim ya da video seç"}</button>${covers["bg:custom"]?`<button class="glass" data-bgdel>Kaldır</button>`:""}</div>`:""}
  ${cfg.bgMode!="none"?`<div class="band"><span>Bulanıklık</span><input class="seek" type="range" min="0" max="60" step="2" value="${cfg.bgBlur}" data-rg="bgBlur" style="--p:${cfg.bgBlur/60*100}%"><em>${cfg.bgBlur}</em></div>
  <div class="band"><span>Karartma</span><input class="seek" type="range" min="0" max="85" step="5" value="${cfg.bgDim}" data-rg="bgDim" style="--p:${cfg.bgDim/85*100}%"><em>%${cfg.bgDim}</em></div>`:""}
  <h4>Görünüm</h4>${sw("blur","Cam efekti")}${sw("anim","Hareketli arka plan","Çalma ekranındaki akan kapak.")}
  ${sw("sbAuto","Yan çevirince StandBy","Müzik çalarken telefonu yan çevirince büyük saat ekranı açılır.")}
  <div class="row2"><button class="glass" data-feed>Ana sayfa bölümleri</button></div>
  <label>Albüm ızgarası</label>${ch("cols",[[2,"2 sütun"],[3,"3 sütun"]])}
  <label>Söz yazı boyutu</label>${ch("lyr",[[19,"Küçük"],[24,"Orta"],[30,"Büyük"]])}
  <h4>Çalma</h4>${sw("autoplay","Otomatik oynatma","Sıra bitince benzer şarkılarla devam eder.")}${sw("smartShuf","Akıllı karıştırma","Aynı sanatçı arka arkaya gelmez. Favorilerin ve çok dinlediklerin biraz daha sık çıkar, uzun süredir dinlemediklerin araya girer, az önce dinlediklerin sona kayar.")}
  <label>Açılış ekranı</label>${ch("start",[["feed","Ana sayfa"],["home","Library"]])}
  <h4>İnternet</h4>${sw("autolyr","Sözleri otomatik bul","Sözü olmayan şarkılar için LRCLIB'de arar.")}${sw("autometa","Eksik şarkı bilgilerini bul","Sanatçısı ya da albümü olmayan şarkıları iTunes'ta arar; sadece adı ve süresi tutarsa bilgileri doldurur.")}${sw("autocover","Eksik kapakları bul","Kapağı olmayan albümler için iTunes ve MusicBrainz'de arar.")}
  <p class="hint" style="margin-top:0">Arama için sadece şarkı adı, sanatçı ve albüm adı gönderilir. Müzik dosyaların telefonundan çıkmaz.</p>
  <h4>Ses analizi</h4>${sw("analyze","Dalga formu ve görselleştirici","Şarkı ilk çalındığında telefonda bir kez analiz edilir (birkaç saniye, internet gerekmez). Çalan sese dokunmadığı için kilit ekranında çalmayı etkilemez.")}
  ${DESK?`<h4>Masaüstü</h4>
  <label>Müzik klasörleri</label><p class="hint" style="margin-top:0">Klasöre attığın her şarkı otomatik eklenir, sildiğin çıkar. Dosyalar kopyalanmaz, yerinden çalınır.</p>
  ${(cfg.folders||[]).map((f,i)=>`<div class="fold"><span>${esc(f)}</span><button data-fdel="${i}" aria-label="Klasörü kaldır">✕</button></div>`).join("")}
  <div class="row2"><button class="glass" data-fadd>Klasör ekle</button>${(cfg.folders||[]).length?`<button class="glass" data-fscan>Şimdi tara</button>`:""}</div>
  <label>Ses motoru</label>${ch("engine",[["rust","Oynatıcı (Rust)"],["web","Tarayıcı"]])}
  <p class="hint" style="margin-top:0">Oynatıcı motoru boşluksuz çalar, geçiş efektleri yapar ve daha az kaynak kullanır. Değişiklik uygulamayı yeniden açınca geçerli olur.</p>
  ${ENGINE?`<label>Şarkı geçişi</label>${ch("xfade",[["0","Boşluksuz"],["3","3 sn"],["6","6 sn"],["10","10 sn"],["auto","AutoMix"]])}
  <p class="hint" style="margin-top:0">AutoMix şarkının sessiz bitişini atlar ve sonrakini DJ gibi yumuşakça bindirir.</p>`:""}
  ${sw("writeTags","Değişiklikleri müzik dosyasına da yaz","Klasördeki şarkılarda düzenlediğin ya da internetten bulunan bilgiler ve kapak MP3'ün içine kaydedilir. Başka programlarda da doğru görünür.")}
  <label>Kenar çubuğu</label>${ch("side",[["full","Tam"],["icons","Sadece ikonlar"],["hidden","Gizli"]])}
  <label>Çalma ekranı</label>${ch("npLayout",[["side","Yan yana"],["center","Ortada"]])}
  <label>Alt çubuktaki butonlar</label>${sw("pbLyr","Sözler")}${sw("pbQ","Sıradaki")}${sw("pbEq","Ekolayzır")}${sw("pbMini","Mini oynatıcı")}
  ${sw("tray","Kapatınca tepside çalmaya devam et","Pencereyi kapatınca müzik durmaz, Oynatıcı saatin yanındaki tepside kalır. Çıkmak için tepsi ikonuna sağ tıkla → Çıkış.")}
  ${sw("discord","Discord'da dinliyor göster","Discord profilinde çalan şarkı, sanatçı ve kalan süre görünür.")}
  ${cfg.discord?`<label>Discord Application ID</label><input class="cssed" style="min-height:0;height:40px" id="dcId" placeholder="örn. 1234567890123456789" value="${esc(cfg.discordId||"")}">
  <p class="hint" style="margin-top:4px">discord.com/developers/applications → New Application → istediğin adı ver (örn. player) → Application ID'yi kopyala ve buraya yapıştır. Profilinde "… dinliyor" kısmında bu ad yazar; adı sonradan Developer Portal'dan değiştirebilirsin. Discord'da Ayarlar → Etkinlik Gizliliği → "Algılanan etkinlikleri paylaş" açık olmalı.</p><p class="hint" id="dcSt" style="margin-top:2px;font-weight:700"></p>
  <details class="dcfb"><summary>Kapak bulunamazsa: <b>${esc(cfg.dcFallback&&albOf(cfg.dcFallback)?albOf(cfg.dcFallback).title:"Oynatıcı logosu")}</b></summary>
  <div class="dcfbl"><button class="glass${cfg.dcFallback?"":" on"}" data-dcfb="">Oynatıcı logosu</button>${[...albums].sort((a,b)=>a.title.localeCompare(b.title,"tr")).map(a=>`<button class="glass${cfg.dcFallback==a.k?" on":""}" data-dcfb="${esc(a.k)}">${esc(a.title)}<small> · ${esc(a.artist)}</small></button>`).join("")}</div></details>`:""}
  <div class="row2"><button class="glass" data-upd>Güncellemeleri kontrol et</button></div>`:""}
  <h4>Özel CSS ve tema</h4><p class="hint" style="margin-top:0">Kendi CSS'ini yaz (Vencord temaları gibi). Örnek: <code>.np{--ink:#ffe}</code></p>
  <textarea class="cssed" id="cssIn" spellcheck="false" placeholder="/* CSS buraya */">${esc(cfg.css||"")}</textarea>
  <div class="row2"><button class="glass" data-cssok>CSS'i uygula</button><button class="glass" data-cssclr>Temizle</button></div>
  <div class="row2"><button class="glass" data-thexp>Temayı dışa aktar</button><button class="glass" data-thimp>Tema yükle</button></div>
  <h4>Veriler</h4><p class="hint" style="margin-top:0"><b>Tam yedek</b> şarkıların kendisini de içerir: telefon değişirse ya da ikon silinirse her şey geri gelir. ${fullInfo()}</p>
  <div class="row2"><button class="ok" data-fbk>Tam yedek al</button><button class="glass" data-imp>Geri yükle</button></div>
  <div class="row2"><button class="glass" data-exp>Şarkısız küçük yedek</button></div>
  <div class="row2"><button class="glass" data-reset>Ayarları sıfırla</button><button class="glass" data-dbg>Tanılama günlüğü</button></div>
  <div class="row2"><button class="glass" data-bgc>Arka plan çalma kontrolü</button></div>
  <p class="hint">Oynatıcı · sürüm 42 · Sözler: LRCLIB · Kapaklar: iTunes, Cover Art Archive</p>
  <div class="dlgb"><button class="ok" data-close>Tamam</button></div>`;
 dialog(html(),box=>{
  let dc=null;const redo=()=>{const y=box.scrollTop;box.innerHTML=html();box.scrollTop=y;dc&&dc()};
  if(TA){dc=async()=>{if(!box.isConnected)return clearInterval(dcT);const el=box.querySelector("#dcSt");if(el)el.textContent="Durum: "+await dcState()};const dcT=setInterval(dc,1500);dc()}
  box.addEventListener("input",e=>{if(e.target.id=="colIn"){cfg.color=e.target.value;applyCfg()}
   const rg=e.target.dataset.rg;if(rg){cfg[rg]=+e.target.value;const mx=+e.target.max;e.target.style.setProperty("--p",cfg[rg]/mx*100+"%");e.target.nextElementSibling.textContent=(rg=="bgDim"?"%":"")+cfg[rg];applyLook();saveCfg()}
   if(e.target.id=="dcId"){cfg.discordId=e.target.value.replace(/\D/g,"");saveCfg();presence(true)}});
  box.addEventListener("change",e=>{if(e.target.id=="colIn"){cfg.color=e.target.value;applyCfg();return redo()}const k=e.target.dataset.cb;if(!k)return;cfg[k]=e.target.checked;applyCfg();if(k=="discord"){presence(true);redo()}});
  box.addEventListener("click",e=>{
   const c=e.target.closest("[data-ch]");if(c){const k=c.dataset.ch,v=c.dataset.v;const was=cfg[k];cfg[k]=typeof CFG0[k]=="number"?+v:v;applyCfg();if(k=="engine"&&was!=cfg[k])toast("Yeni ses motoru uygulamayı yeniden açınca devreye girer");return redo()}
   const col=e.target.closest("[data-col]");if(col){cfg.color=col.dataset.col;applyCfg();return redo()}
   if(e.target.closest("[data-feed]"))return feedEdit();
   if(e.target.closest("[data-dbg]"))return showDbg();
   if(e.target.closest("[data-bgc]"))return bgCheck();
   if(e.target.closest("[data-bgpick]"))return $("bgFile").click();
   if(e.target.closest("[data-bgdel]")){(async()=>{const k="bg:custom";if(covers[k]?.url)URL.revokeObjectURL(covers[k].url);delete covers[k];await del("covers",k);if(cfg.bgMode=="custom")cfg.bgMode="none";bgShown="?";applyCfg();redo()})();return}
   if(e.target.closest("[data-cssok]")){cfg.css=box.querySelector("#cssIn").value;applyCfg();return toast("CSS uygulandı")}
   if(e.target.closest("[data-cssclr]")){cfg.css="";applyCfg();return redo()}
   if(e.target.closest("[data-thexp]"))return exportTheme();
   if(e.target.closest("[data-thimp]"))return $("themeFile").click();
   if(e.target.closest("[data-fadd]"))return addFolder().then(redo);
   if(e.target.closest("[data-fscan]")){syncFolders(true);return}
   const fd=e.target.closest("[data-fdel]");if(fd){if(!fd.classList.contains("arm")){fd.classList.add("arm");fd.textContent="?";return toast("Bu klasörün şarkıları kütüphaneden çıkacak. Emin misen tekrar dokun")}removeFolder(+fd.dataset.fdel).then(redo);return}
   if(e.target.closest("[data-upd]"))return checkUpdate(true);
   {const b=e.target.closest("[data-dcfb]");if(b){cfg.dcFallback=b.dataset.dcfb;saveCfg();redo();return presence(true)}}
   if(e.target.closest("[data-fbk]"))return fullBackup();
   if(e.target.closest("[data-exp]"))return exportData();
   if(e.target.closest("[data-imp]"))return $("jsonFile").click();
   const r=e.target.closest("[data-reset]");if(r){if(!r.classList.contains("arm")){r.classList.add("arm");r.textContent="Emin misin? Tekrar dokun";return}cfg={...CFG0};applyCfg();redo()}
  });
 });
}
const tkey=t=>t.name+"|"+t.size;
function backupData(){
 const k=id=>byId[id]?tkey(byId[id]):null;
 return{app:"tide",v:1,date:new Date().toISOString(),cfg,eq,sorts,
  favs:[...favs].map(k).filter(Boolean),favAlb:[...favAlb],pins,
  pls:pls.map(p=>({...p,ids:p.ids.map(k).filter(Boolean)})),
  hist:hist.map(([id,ts])=>[k(id),ts]).filter(x=>x[0]),listenSec:listenSec+sessListen,daily,
  meta:Object.fromEntries(tracks.map(t=>[tkey(t),{title:t.title,artist:t.artist,album:t.album,albumArtist:t.albumArtist,no:t.no,year:t.year,genre:t.genre,lyr:t.lyr,plays:t.plays,last:t.last,ak:t.ak}]))};
}
function exportData(){
 const data=backupData();
 const name=`oynatici-yedek-${new Date().toLocaleDateString("sv")}.json`,blob=new Blob([JSON.stringify(data)],{type:"application/json"}),file=new File([blob],name,{type:"application/json"});
 shareFile(file).then(r=>{if(r!="ok")download(blob,name);toast("Yedek hazır, Dosyalar'a kaydet")});
}
async function importData(file){
 let d;try{d=JSON.parse(await file.text())}catch(e){return toast("Bu dosya okunamadı")}
 if(!d||d.app!="tide")return toast("Bu bir Oynatıcı yedeği değil");
 const idOf={};tracks.forEach(t=>idOf[tkey(t)]=t.id);const m=x=>idOf[x];
 let n=0;for(const[key,v]of Object.entries(d.meta||{})){const id=idOf[key];if(!id)continue;Object.assign(byId[id],v);await put("tracks",byId[id]);n++}
 favs=new Set((d.favs||[]).map(m).filter(Boolean));favAlb=new Set(d.favAlb||[]);saveFavs();
 const ex=new Set(pls.map(p=>p.id));(d.pls||[]).forEach(p=>{const q={...p,ids:p.ids.map(m).filter(Boolean)};if(ex.has(p.id))pls=pls.map(x=>x.id==p.id?q:x);else pls.push(q)});savePls();
 hist=(d.hist||[]).map(([k,ts])=>[m(k),ts]).filter(x=>x[0]);ls.set("hist",hist);
 if(d.listenSec){listenSec=d.listenSec;sessListen=0;ls.set("listenSec",listenSec)}
 if(d.daily){daily=d.daily;ls.set("daily",daily)}else{daily=null;ls.set("daily",null);initDaily()}
 if(d.pins){pins=d.pins;ls.set("pins",pins)}if(d.cfg)cfg={...CFG0,...d.cfg};if(d.eq){eq=d.eq;ls.set("eq",eq)}if(d.sorts){sorts=d.sorts;ls.set("sorts",sorts)}
 mixCache=null;build();applyCfg();closeDlg();toast(`Yedek yüklendi · ${n} şarkı eşleşti`);
}

/* ---------- events ---------- */
const pick=()=>$("file").click();
$("file").onchange=e=>{const f=e.target.files;if(f&&f.length)addFiles(f);e.target.value=""};
/* ---------- Windows app bridge: music folders, tray, media keys, Discord, updates, mini player ---------- */
