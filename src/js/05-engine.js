const ENGINE=!!(window.__TAURI__&&window.__TAURI__.core&&window.__TAURI__.event)&&cfg.engine!="web";
class RustAudio extends EventTarget{
 constructor(){super();const T=window.__TAURI__;this.T=T;this._src="";this._id=null;this._t=0;this._d=NaN;this._paused=true;this._want=false;this._vol=1;this._at=0;this._gen=0;this._loading=null;
  this.preload="auto";this.loop=false;this.readyState=0;this.networkState=1;this._err=null;this.mode="rust";this.track=null;this.follow=null;this.h=null;this._pre=null;
  T.event.listen("pl",e=>this._ev(e.payload));}
 _inv(c,a,o){return this.T.core.invoke(c,a,o).catch(e=>{dbg("motor: "+c+" "+e)})}
 _fire(n){this.dispatchEvent(new Event(n))}
 _html(){if(this.h)return this.h;const h=new Audio();h.preload="auto";this.h=h;
  ["loadedmetadata","canplay","playing","play","pause","timeupdate","ended","seeked","error","waiting","stalled","emptied"].forEach(n=>h.addEventListener(n,()=>{if(this.mode=="html")this._fire(n)}));return h}
 get src(){return this._src}
 set src(v){this._setSrc(v)}
 getAttribute(n){return n=="src"?(this._src||null):null}
 setAttribute(n,v){if(n=="src")this.src=v}
 removeAttribute(n){if(n!="src")return;this._src="";this._id=null;this._want=false;this._paused=true;if(this.h){this.h.pause();this.h.removeAttribute("src")}this._inv("player_ctl",{cmd:"pause"})}
 get error(){return this.mode=="html"&&this.h?this.h.error:this._err}
 get currentTime(){if(this.mode=="html"&&this.h)return this.h.currentTime;if(!this._paused&&this._at){const t=this._t+(performance.now()-this._at)/1000;return isFinite(this._d)?Math.min(this._d,t):t}return this._t}
 set currentTime(v){if(this.mode=="html"&&this.h){this.h.currentTime=v;return}v=Math.max(0,+v||0);this._t=v;this._at=performance.now();if(this._id)this._inv("player_ctl",{cmd:"seek",value:v})}
 get duration(){return this.mode=="html"&&this.h?this.h.duration:this._d}
 get paused(){return this.mode=="html"&&this.h?this.h.paused:this._paused}
 get volume(){return this._vol}
 set volume(v){this._vol=v;this._inv("player_ctl",{cmd:"volume",value:v});if(this.h)this.h.volume=v}
 load(){}
 play(){this._want=true;if(this.mode=="html")return this._html().play();
  if(this._paused){this._paused=false;this._at=performance.now();this._fire("play")}
  if(!this._loading&&this._id)this._inv("player_ctl",{cmd:"play"});return Promise.resolve()}
 pause(){this._want=false;if(this.mode=="html"){if(this.h)this.h.pause();return}
  if(!this._paused){this._t=this.currentTime;this._paused=true;this._fire("pause")}if(!this._loading)this._inv("player_ctl",{cmd:"pause"})}
 _setSrc(url){
  this._src=url||"";const t=this.track;this.track=null;
  if(this.mode=="html"&&this.h){this.h.pause();this.h.removeAttribute("src")}this.mode="rust";this._err=null;
  if(!t){return}
  const gen=++this._gen,follow=this.follow==t.id;this.follow=null;
  if(!follow){this._paused=true;this._t=0;this._at=0}this._id=t.id;this._d=t.dur||NaN;this.readyState=0;
  const gain=engGain(t),head={"x-id":t.id,"x-ext":(t.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase(),"x-gain":String(gain),"x-dur":String(t.dur||0),"x-follow":follow?"1":"0"};
  const done=()=>{if(this._gen!=gen)return;this._loading=null;if(this._want)this._inv("player_ctl",{cmd:"play"})};
  if(t.path){this._loading=this._inv("player_load",{id:t.id,path:t.path,start:0,play:false,follow,gain,dur:t.dur||0}).then(done)}
  else if(t.blob){this._loading=t.blob.arrayBuffer().then(buf=>{if(this._gen!=gen)return;head["x-play"]="0";head["x-start"]="0";
    return this._inv("player_load_bytes",new Uint8Array(buf),{headers:head})}).then(done).catch(()=>{this._loading=null})}
 }
 preloadTrack(t){
  const key=t?t.id:"";if(this._pre===key)return;this._pre=key;
  if(!t)return this._inv("player_preload",{id:null,path:null,gain:0,dur:0});
  const gain=engGain(t);
  if(t.path)return this._inv("player_preload",{id:t.id,path:t.path,gain,dur:t.dur||0});
  if(t.blob)t.blob.arrayBuffer().then(buf=>{if(this._pre!==key)return;this._inv("player_preload_bytes",new Uint8Array(buf),{headers:{"x-id":t.id,"x-ext":(t.name.match(/\.([^.]+)$/)||[,""])[1].toLowerCase(),"x-gain":String(gain),"x-dur":String(t.dur||0)}})}).catch(()=>{});
 }
 _ev(p){
  if(this.mode=="html")return;
  const mine=p.id==null||p.id===this._id;
  switch(p.k){
   case"loaded":if(!mine)return;if(p.d)this._d=p.d;if(!this._paused){}else{this._t=p.t||0}this._at=performance.now();this.readyState=4;this._fire("loadedmetadata");this._fire("canplay");break;
   case"playing":if(!mine)return;this._paused=false;this._at=performance.now();this._fire("playing");break;
   case"pos":if(!mine)return;this._t=p.t;if(p.d)this._d=p.d;this._at=performance.now();this._fire("timeupdate");break;
   case"seeked":if(!mine)return;this._t=p.t;this._at=performance.now();this._fire("seeked");this._fire("timeupdate");break;
   case"ended":if(!mine)return;
    if(p.prev){this.follow=p.prev;this._t=0;this._at=performance.now();this.dispatchEvent(new CustomEvent("follow",{detail:p.prev}));break}
    this._t=this._d||this._t;this._paused=true;this._fire("ended");break;
   case"error":if(p.id&&!mine)return;dbg("ses motoru: "+(p.msg||""));
    if(/unsupported/.test(p.msg||"")&&this._src){this.mode="html";const h=this._html();h.src=this._src;h.volume=this._vol;if(this._want)h.play().catch(()=>{});return}
    this._err={code:4,message:p.msg||""};this._fire("error");break;
  }
 }
}
function engGain(t){try{return eq.norm?normDb(t):0}catch(e){return 0}}
const au=ENGINE?new RustAudio():new Audio();au.preload="auto";au.loop=!ENGINE;
let manualAt=0,lastCT=0,maxCT=0,advId=null,userPause=false,loadAt=0,resumeTries=0;let manualTo=0;const manual=()=>{manualAt=Date.now();maxCT=0;manualTo=0};
const seekTo=t=>{manual();manualTo=t;au.currentTime=t};
let dbgLog=ls.get("dbg",[]);
function dbg(m){dbgLog.push([Date.now(),m,Math.round((au.currentTime||0)*10)/10,document.hidden?1:0,au.readyState,au.networkState]);if(dbgLog.length>80)dbgLog=dbgLog.slice(-80);ls.set("dbg",dbgLog)}
function claimSession(){try{if(navigator.audioSession&&navigator.audioSession.type!="playback")navigator.audioSession.type="playback"}catch(e){}}
claimSession();
