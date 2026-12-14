const BANDS=[[32,"lowshelf","32"],[64,"peaking","64"],[125,"peaking","125"],[250,"peaking","250"],[500,"peaking","500"],[1000,"peaking","1k"],[2000,"peaking","2k"],[4000,"peaking","4k"],[8000,"peaking","8k"],[16000,"highshelf","16k"]];
const PRESETS={flat:["Düz",[0,0,0,0,0,0,0,0,0,0]],bass:["Bass Boost",[6,5,4,2,0,0,0,0,0,0]],vocal:["Vokal",[-2,-2,-1,0,2,3,3,2,1,0]],treble:["Tiz",[0,0,0,0,0,0,1,3,4,5]],
 pop:["Pop",[-1,0,1,3,3,2,1,0,-1,-1]],rock:["Rock",[4,3,1,0,-1,-1,1,2,3,3]],hiphop:["Hip-Hop",[5,4,2,2,-1,-1,1,0,1,2]],edm:["Elektronik",[5,4,1,0,-1,1,0,1,3,4]],
 acoustic:["Akustik",[3,3,2,1,0,0,1,2,2,2]],loud:["Gece",[4,3,1,0,-1,-1,0,1,2,3]]};
let actx=null,filters=[],preamp=null,normG=null,limiter=null;
const dbLin=d=>Math.pow(10,d/20);
function eqHeadroom(){const m=Math.max(0,...(eq.on?eq.g:[0]));return m?-(m*.8+.5):0} // keep boosted bands from clipping
function normDb(t){if(!eq.norm||!t||t.rms==null)return 0;let g=-16-t.rms;if(t.peak)g=Math.min(g,-20*Math.log10(t.peak)+1.5);return Math.max(-10,Math.min(6,g))}
function applyNorm(){if(ENGINE){const t=byId[cur];if(t)TA.core.invoke("player_gain",{id:t.id,db:engGain(t)}).catch(()=>{});return}if(!normG||!actx)return;const g=dbLin(normDb(byId[cur]));try{normG.gain.setTargetAtTime(g,actx.currentTime,.05)}catch(e){normG.gain.value=g}}
function engineEq(){if(ENGINE)TA.core.invoke("player_eq",{on:!!eq.on,gains:eq.g.map(Number),preamp:eqHeadroom()}).catch(()=>{})}
function ensureEQ(){
 if(ENGINE)return engineEq();
 if(actx){if(actx.state=="suspended")actx.resume().catch(()=>{});return}
 if(!eq.on||document.hidden)return; // never build the audio graph in the background: it would start silent
 claimSession();
 try{const AC=window.AudioContext||window.webkitAudioContext;actx=new AC();const src=actx.createMediaElementSource(au);
  preamp=actx.createGain();normG=actx.createGain();limiter=actx.createDynamicsCompressor();
  limiter.threshold.value=-1.5;limiter.knee.value=1;limiter.ratio.value=20;limiter.attack.value=.002;limiter.release.value=.12;
  filters=BANDS.map(([f,type])=>{const b=actx.createBiquadFilter();b.type=type;b.frequency.value=f;b.Q.value=type=="peaking"?1.41:.71;return b});
  src.connect(preamp);filters.reduce((a,b)=>(a.connect(b),b),preamp).connect(normG);normG.connect(limiter);limiter.connect(actx.destination);applyEQ();applyNorm();
 }catch(e){actx=null;toast("Ekolayzır bu cihazda açılamadı")}
}
function applyEQ(){if(ENGINE){engineEq();applyNorm();ls.set("eq",eq);return}filters.forEach((b,i)=>b.gain.value=eq.on?eq.g[i]:0);if(preamp)preamp.gain.value=dbLin(eqHeadroom());applyNorm();ls.set("eq",eq)}
document.addEventListener("visibilitychange",()=>{dbg(document.hidden?"ekran kapandı / arka plan":"uygulama açıldı");if(document.hidden){savePos();return}claimSession();if(wantPlay&&au.paused&&cur)au.play().then(()=>{wantPlay=false}).catch(()=>{});if(actx&&actx.state!="running"&&!au.paused)actx.resume().catch(()=>{})});
function eqPanel(){
 const html=()=>`<h3>Ekolayzır</h3><label class="sw">Açık<input type="checkbox" id="eqOn" ${eq.on?"checked":""}></label>
  <p class="hint" ${DESK?'hidden':''}>iPhone'da ekolayzır açıkken ekran kilitlenince müzik durabilir. Sorun olursa kapat ve uygulamayı yeniden başlat.</p>
  <div class="chipset">${Object.entries(PRESETS).map(([k,[n]])=>`<button data-p="${k}" class="${eq.p==k?"on":""}">${n}</button>`).join("")}</div>
  <label class="sw">Ses seviyesini eşitle<input type="checkbox" id="eqNorm" ${eq.norm?"checked":""}></label>
  <p class="hint" style="margin-top:0">Ekolayzır açıkken şarkılar arasındaki ses farkını dengeler (şarkı bir kez analiz edildikten sonra). Ön kazanç ve sınırlayıcı, yükseltilen bantlarda cızırtıyı önler.</p>
  ${BANDS.map(([,,l],i)=>`<div class="band"><span>${l}${i?"":" Hz"}</span><input class="seek" type="range" min="-12" max="12" step="1" value="${eq.g[i]}" data-b="${i}" style="--p:${(eq.g[i]+12)/24*100}%"><em>${eq.g[i]>0?"+":""}${eq.g[i]} dB</em></div>`).join("")}
  <div class="dlgb"><button class="ok" data-close>Tamam</button></div>`;
 dialog(html(),box=>{
  box.addEventListener("change",e=>{if(e.target.id=="eqOn"){eq.on=e.target.checked;if(eq.on)ensureEQ();applyEQ();renderPlayer()}if(e.target.id=="eqNorm"){eq.norm=e.target.checked;applyEQ();if(eq.norm)analyze(byId[cur])}});
  box.addEventListener("input",e=>{const b=e.target.dataset.b;if(b==null)return;eq.g[+b]=+e.target.value;eq.p="custom";e.target.style.setProperty("--p",(eq.g[+b]+12)/24*100+"%");e.target.nextElementSibling.textContent=(eq.g[+b]>0?"+":"")+eq.g[+b]+" dB";box.querySelectorAll("[data-p]").forEach(x=>x.classList.remove("on"));applyEQ()});
  box.addEventListener("click",e=>{const p=e.target.closest("[data-p]");if(!p)return;eq.p=p.dataset.p;eq.g=PRESETS[eq.p][1].slice();if(!eq.on){eq.on=true;ensureEQ()}applyEQ();box.innerHTML=html();renderPlayer()});
 });
}

/* ---------- sleep ---------- */
function checkSleep(){if(sleepAt&&Date.now()>=sleepAt){sleepAt=0;wantPlay=false;userPause=true;au.pause();toast("Uyku zamanlayıcı: müzik durdu");render()}}
setInterval(()=>{checkSleep();if(np&&(sleepAt))renderPlayer()},15000);
function sleepMenu(){
 const set=(m,end)=>{sleepAt=m?Date.now()+m*60000:0;sleepEnd=!!end;saveQ();renderPlayer();toast(m?`${m} dakika sonra duracak`:end?"Şarkı bitince duracak":"Uyku zamanlayıcı kapalı")};
 sheet([{title:"Uyku zamanlayıcı"+(sleepAt?` · ${Math.ceil((sleepAt-Date.now())/60000)} dk kaldı`:"")},
  ...[15,30,45,60,90].map(m=>({label:`${m} dakika`,run:()=>set(m)})),
  {label:"Şarkı bitince",run:()=>set(0,true)},
  ...(sleepAt||sleepEnd?[{label:"Kapat",run:()=>set(0)}]:[])]);
}

/* ---------- navigation ---------- */
