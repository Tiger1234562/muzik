const VZR=20,VZB=16;
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
 for(let len=2;len<=n;len<<=1){const ang=-2*Math.PI/len,wr=Math.cos(ang),wi=Math.sin(ang),h=len>>1;for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<h;j++){const a=i+j,b=a+h,xr=re[b]*cr-im[b]*ci,xi=re[b]*ci+im[b]*cr;re[b]=re[a]-xr;im[b]=im[a]-xi;re[a]+=xr;im[a]+=xi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}}
let anBusy=null;
async function analyze(t){
 if(!cfg.analyze||!t||(!t.blob&&!t.path)||(t.wave&&t.rms!=null&&!(vizC.id==t.id&&vizC.none))||(anBusy&&!(TA&&ENGINE))||document.hidden&&!(TA&&ENGINE))return false;
 anBusy=t.id;if(npMode=="viz")kickViz();
 try{
  if(TA&&ENGINE){
   const r=t.path?await TA.core.invoke("analyze_file",{path:t.path}):await t.blob.arrayBuffer().then(b=>TA.core.invoke("analyze_bytes",new Uint8Array(b),{headers:{"x-ext":(t.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase()}}));
   t.wave=Uint8Array.from(r.wave);await saveViz(t.id,Uint8Array.from(r.viz));t.rms=r.rms;t.peak=r.peak;if(!t.dur||!isFinite(t.dur))t.dur=r.dur;await put("tracks",t);
   if(cur==t.id){drawWave();applyNorm()}return true}
  const OAC=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!OAC)return false;
  const buf=t.path?await (await fetch(TA.core.convertFileSrc(t.path))).arrayBuffer():await t.blob.arrayBuffer();let ab;
  try{ab=await new OAC(1,1,22050).decodeAudioData(buf.slice(0))}catch(e){ab=await new OAC(1,1,44100).decodeAudioData(buf)}
  const sr=ab.sampleRate,ch=ab.numberOfChannels,N=ab.length,mono=new Float32Array(N);
  for(let c=0;c<ch;c++){const d=ab.getChannelData(c);for(let i=0;i<N;i++)mono[i]+=d[i]/ch}
  const W=240,wave=new Uint8Array(W),seg=Math.max(1,Math.floor(N/W)),wt=new Float32Array(W);let wmax=0;
  for(let k=0;k<W;k++){let m=0;for(let i=k*seg,e=Math.min(N,i+seg);i<e;i+=3){const v=mono[i]<0?-mono[i]:mono[i];if(v>m)m=v}wt[k]=m;if(m>wmax)wmax=m}
  for(let k=0;k<W;k++)wave[k]=Math.round(255*Math.sqrt(wt[k]/(wmax||1)));
  {const B=Math.max(1,Math.round(sr*.4)),es=[];for(let o=0;o+B<=N;o+=B){let q=0;for(let i=o;i<o+B;i+=2)q+=mono[i]*mono[i];es.push(q/(B/2))}
   const gated=es.filter(e=>e>1e-5),mean=gated.length?gated.reduce((a,b)=>a+b,0)/gated.length:1e-9;t.rms=Math.round(10*Math.log10(mean)*10)/10;t.peak=Math.round(wmax*1000)/1000}
  const F=1024,hop=Math.round(sr/VZR),frames=Math.max(1,Math.floor((N-F)/hop)),re=new Float32Array(F),im=new Float32Array(F),win=new Float32Array(F);
  for(let i=0;i<F;i++)win[i]=.5-.5*Math.cos(2*Math.PI*i/(F-1));
  const edges=[];for(let b=0;b<=VZB;b++)edges.push(Math.min(F/2,Math.max(1,Math.round(40*Math.pow(Math.min(11000,sr/2)/40,b/VZB)/(sr/F)))));
  const raw=new Float32Array(frames*VZB),bmax=new Float32Array(VZB);
  for(let f=0;f<frames;f++){
   if(f%250==0){await new Promise(r=>setTimeout(r,0));if(document.hidden)throw new Error("hidden")}
   const o=f*hop;for(let i=0;i<F;i++){re[i]=mono[o+i]*win[i];im[i]=0}fft(re,im);
   for(let b=0;b<VZB;b++){let sum=0;const a=edges[b],e=Math.max(a+1,edges[b+1]);for(let i=a;i<e;i++)sum+=Math.sqrt(re[i]*re[i]+im[i]*im[i]);const v=Math.log10(1+sum/(e-a));raw[f*VZB+b]=v;if(v>bmax[b])bmax[b]=v}
  }
  const viz=new Uint8Array(frames*VZB);for(let f=0;f<frames;f++)for(let b=0;b<VZB;b++)viz[f*VZB+b]=Math.round(255*Math.min(1,raw[f*VZB+b]/(bmax[b]||1)));
  t.wave=wave;await saveViz(t.id,viz);if(!t.dur||!isFinite(t.dur))t.dur=ab.duration;await put("tracks",t);
  if(cur==t.id){drawWave();applyNorm()}return true;
 }catch(e){if(e.message!="hidden")dbg("analiz hatası: "+(e&&(e.name||e.message)));return false}finally{anBusy=null}
}
function wantAnalyze(){const t=byId[cur];if(t&&(!t.wave||t.rms==null)&&cfg.analyze)setTimeout(()=>{if(cur==t.id)analyze(t)},1200)}
let inkC="#fff",accC="#fff";
function readColors(){const cs=getComputedStyle(document.documentElement);inkC=cs.getPropertyValue("--ink").trim()||"#fff";accC=cs.getPropertyValue("--c").trim()||"#1d5bd8"}
function drawWave(){
 const cv=$("wave"),t=byId[cur],sk=$("seek"),wv=t&&t.wave;sk.classList.toggle("wv",!!wv);cv.style.display=wv?"block":"none";
 if(!wv||!np)return;const w=cv.clientWidth,h=cv.clientHeight;if(!w)return;const dpr=devicePixelRatio||1;
 if(cv.width!=Math.round(w*dpr)||cv.height!=Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
 const x=cv.getContext("2d");x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
 const step=4,bars=Math.floor(w/step),d=au.duration||t.dur||0,p=seeking?sk.value/1000:(d?au.currentTime/d:0);x.fillStyle=inkC;
 for(let i=0;i<bars;i++){const v=wv[Math.floor(i/bars*wv.length)]/255,bh=Math.max(3,v*(h-4));x.globalAlpha=i/bars<=p?1:.32;x.fillRect(i*step,(h-bh)/2,2.6,bh)}
 x.globalAlpha=1;
}
let vizRaf=0;const vizCur=new Float32Array(VZB);let vizImg=null,vizImgK="";
function kickViz(){if(!vizRaf&&np&&npMode=="viz")vizRaf=requestAnimationFrame(vizLoop)}
function vizLoop(){vizRaf=0;if(!np||npMode!="viz"||document.hidden)return;drawViz();vizRaf=requestAnimationFrame(vizLoop)}
function drawViz(){
 const cv=$("viz"),t=byId[cur];const w=cv.clientWidth,h=cv.clientHeight;if(!w||!h)return;const dpr=devicePixelRatio||1;
 if(cv.width!=Math.round(w*dpr)||cv.height!=Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
 const x=cv.getContext("2d");x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);
 const cx=w/2,cy=h/2,R=Math.min(w,h)*.27;
 if(t){const k=covers[t.ak]?.turl||covers[t.ak]?.url||"";if(k!=vizImgK){vizImgK=k;vizImg=null;if(k){const im=new Image();im.src=k;vizImg=im}}}
 const V=t&&vizOf(t),fl=V?V.length/VZB:0;
 for(let b=0;b<VZB;b++){let tv=0;if(V&&!au.paused){const pos=au.currentTime*VZR,f=Math.min(fl-1,Math.floor(pos)),g=Math.min(fl-1,f+1),fr=pos-f;tv=(V[f*VZB+b]+(V[g*VZB+b]-V[f*VZB+b])*fr)/255}
  vizCur[b]=tv>vizCur[b]?vizCur[b]+(tv-vizCur[b])*.55:vizCur[b]*.88+tv*.12}
 const n=72;x.lineCap="round";x.lineWidth=Math.max(2.5,R*.055);x.strokeStyle=inkC;
 for(let i=0;i<n;i++){const k=i<n/2?i:n-1-i,b=Math.min(VZB-1,Math.floor(k/(n/2)*VZB)),v=vizCur[b],len=R*.08+v*R*.85,a=i/n*Math.PI*2-Math.PI/2,r0=R+8;
  x.globalAlpha=.3+v*.7;x.beginPath();x.moveTo(cx+Math.cos(a)*r0,cy+Math.sin(a)*r0);x.lineTo(cx+Math.cos(a)*(r0+len),cy+Math.sin(a)*(r0+len));x.stroke()}
 x.globalAlpha=1;const bass=(vizCur[0]+vizCur[1]+vizCur[2])/3,r=R*(1+bass*.07);
 x.save();x.beginPath();x.arc(cx,cy,r,0,Math.PI*2);x.closePath();x.fillStyle=accC;x.fill();x.clip();
 if(vizImg&&vizImg.complete&&vizImg.naturalWidth){const sc=Math.max(2*r/vizImg.naturalWidth,2*r/vizImg.naturalHeight);x.drawImage(vizImg,cx-vizImg.naturalWidth*sc/2,cy-vizImg.naturalHeight*sc/2,vizImg.naturalWidth*sc,vizImg.naturalHeight*sc)}
 x.restore();
 if(!V){x.fillStyle=inkC;x.globalAlpha=.85;x.font="700 15px "+(getComputedStyle(document.body).fontFamily);x.textAlign="center";
  x.fillText(!cfg.analyze?"Ses analizi kapalı (Ayarlar)":anBusy==cur?"Şarkı analiz ediliyor…":"Çalarken analiz edilecek",cx,Math.min(h-12,cy+R*1.95));x.globalAlpha=1}
}
window.addEventListener("resize",()=>{if(np){drawWave()}});

/* ---------- StandBy ---------- */
