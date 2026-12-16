// Stands in for the Tauri bridge and the Rust audio engine in desktop tests.
// The engine plays 3 s songs and, like the real one, starts the preloaded song itself when one ends.
window.__calls=[];window.__ev={};
const st=f=>({path:'/music/'+f,size:1000+f.length,mtime:1});
window.__files=['a.mp3','b.mp3','c.mp3','d.mp3','e.mp3'].map(st);
const TAGS={'a.mp3':{title:'Song A',artist:'Band X',album:'Album One',duration:3,track:1},'b.mp3':{title:'Song B',artist:'Band X',album:'Album One',duration:3,track:2},'c.mp3':{title:'Song C',artist:'Band X',album:'Album One',duration:3,track:3},'d.mp3':{title:'Song D',artist:'Solo Y',album:'Album Two',duration:3,track:1},'e.mp3':{title:'Song E',artist:'Solo Y',album:'Album Two',duration:3,track:2}};
// fake Rust engine
const E={cur:null,t:0,d:0,playing:false,next:null,timer:null};
const emit=p=>{const f=window.__ev['pl'];f&&f({payload:p})};
function tick(){if(!E.playing||!E.cur)return;E.t+=0.25;
 if(E.t>=E.d){const old=E.cur;if(E.next){E.cur=E.next;E.next=null;E.t=0;E.d=3;emit({k:'ended',id:old,prev:E.cur,t:0,d:0})}else{E.playing=false;emit({k:'ended',id:old,t:0,d:0})}return}
 emit({k:'pos',id:E.cur,t:E.t,d:E.d})}
setInterval(tick,250);
window.__TAURI__={core:{invoke:async(c,a,o)=>{const rec=[c,a instanceof Uint8Array?'<bytes>':JSON.stringify(a||{}).slice(0,140),o&&o.headers?JSON.stringify(o.headers):''];window.__calls.push(rec);(window.__last=window.__last||{})[c]=a;
  if(c=='scan_folder')return window.__files.slice();
  if(c=='read_tags')return a.paths.map(p=>({...(TAGS[p.split('/').pop()]||{}),path:p,ok:true,disc:1,year:'2024',genre:'',lyrics:'',album_artist:''}));
  if(c=='read_cover')return new ArrayBuffer(0);
  if(c=='player_load'){if(a.follow&&E.cur==a.id){emit({k:'loaded',id:a.id,t:0,d:E.d})}else{E.cur=a.id;E.t=0;E.d=a.dur||3;E.playing=false;E.next=null;setTimeout(()=>emit({k:'loaded',id:a.id,t:0,d:E.d}),10)}return null}
  if(c=='player_preload'){E.next=a.id;return null}
  if(c=='player_ctl'){if(a.cmd=='play'){E.playing=true;emit({k:'playing',id:E.cur,t:E.t,d:E.d})}if(a.cmd=='pause')E.playing=false;if(a.cmd=='seek'){E.t=a.value;emit({k:'seeked',id:E.cur,t:E.t,d:E.d})}return null}
  if(c=='analyze_file')return {wave:Array(240).fill(100),viz:Array(160).fill(50),rms:-12,peak:0.9,dur:3};
  if(c=='write_tags')return {path:a.path,size:2000,mtime:5};
  return null},convertFileSrc:p=>'/media/'+p.split('/').pop()},
 event:{listen:(n,f)=>{window.__ev[n]=f;return Promise.resolve(()=>{})}},dialog:{open:async()=>'/music'},opener:{revealItemInDir:()=>{},openUrl:()=>{}},
 app:{getVersion:async()=>'0.1.9'},dpi:{LogicalSize:function(w,h){this.width=w;this.height=h}},
 window:{getCurrentWindow:()=>({onResized:()=>Promise.resolve(()=>{}),isMinimized:async()=>false,scaleFactor:async()=>1,innerSize:async()=>({width:1200,height:780}),setMinSize:async()=>{},setDecorations:async()=>{},setSize:async()=>{},setAlwaysOnTop:async()=>{},setResizable:async()=>{}})}};
