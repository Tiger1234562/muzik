const saveFavs=()=>{ls.set("favs",[...favs]);ls.set("favAlb",[...favAlb])};
const savePls=()=>ls.set("pls",pls);

/* ---------- colour ---------- */
function hsl2rgb(h,s,l){const k=n=>(n+h/30)%12,a=s*Math.min(l,1-l),f=n=>l-a*Math.max(-1,Math.min(k(n)-3,9-k(n),1));return[f(0),f(8),f(4)].map(x=>Math.round(x*255))}
function rgb2hsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2;let h=0,s=0;if(mx!=mn){const d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn);h=mx==r?(g-b)/d+(g<b?6:0):mx==g?(b-r)/d+2:(r-g)/d+4;h*=60}return[h,s,l]}
const hex=a=>"#"+a.map(x=>x.toString(16).padStart(2,"0")).join("");
const unhex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
function scheme(h,s,l){
 s=s<.12?s:Math.max(s,.5);l=Math.min(.62,Math.max(.34,l));
 const c=hsl2rgb(h,s,l),lum=(.2126*c[0]+.7152*c[1]+.0722*c[2])/255,dark=lum>.6;
 const d=dark?hsl2rgb(h,s,Math.max(.45,l*.8)):hsl2rgb(h,Math.min(1,s+.05),Math.max(.1,l*.42));
 return{c:hex(c),d:hex(d),dark,ai:dark?hex(hsl2rgb(h,Math.min(1,s),.22)):hex(c)};
}
async function paletteOf(blob){
 try{const bmp=await createImageBitmap(blob),cv=document.createElement("canvas");cv.width=cv.height=36;const x=cv.getContext("2d");x.drawImage(bmp,0,0,36,36);
  const p=x.getImageData(0,0,36,36).data,bins=Array.from({length:12},()=>({w:0,r:0,g:0,b:0}));let ar=0,ag=0,ab=0;
  for(let i=0;i<p.length;i+=4){const[r,g,b]=[p[i],p[i+1],p[i+2]];ar+=r;ag+=g;ab+=b;const[h,s,l]=rgb2hsl(r,g,b);if(s<.2||l<.12||l>.9)continue;const w=s*(1-Math.abs(l-.5)),k=bins[Math.floor(h/30)%12];k.w+=w;k.r+=r*w;k.g+=g*w;k.b+=b*w}
  const best=bins.reduce((a,b)=>b.w>a.w?b:a),n=p.length/4;
  return scheme(...rgb2hsl(...(best.w>n*.04?[best.r/best.w,best.g/best.w,best.b/best.w]:[ar/n,ag/n,ab/n])));
 }catch(e){return null}
}
const hash=s=>{let h=0;for(const ch of String(s))h=(h*31+ch.charCodeAt(0))>>>0;return h};
const fallback=k=>scheme(hash(k)%360,.62,.48);

/* ---------- art ---------- */
function art(o,big){
 if(!o)return"";
 const cv=o.k&&covers[o.k];
 if(cv&&cv.url)return`<img class="cover" src="${big?cv.url:(cv.turl||cv.url)}" alt="" loading="lazy" decoding="async">`;
 const s=o.s||fallback(o.k||o.title),w=s.dark?"#141414":"#fff",id="g"+Math.random().toString(36).slice(2,8),letter=esc(((o.title||"?").trim()[0]||"?").toUpperCase());
 return`<svg viewBox="0 0 200 200" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s.c}"/><stop offset="1" stop-color="${s.d}"/></linearGradient></defs><rect width="200" height="200" fill="url(#${id})"/>${[0,1,2,3].map(i=>`<circle cx="160" cy="40" r="${30+i*34}" fill="none" stroke="${w}" stroke-opacity="${.3-i*.06}" stroke-width="10"/>`).join("")}<text x="22" y="178" font-family="Plus Jakarta Sans,sans-serif" font-weight="800" font-size="88" fill="${w}" fill-opacity=".9">${letter}</text></svg>`;
}
// an album got a new name: its star, pin and the open page follow it
function moveAlb(a,b){if(a==b||tracks.some(t=>t.ak==a))return;if(favAlb.has(a)){favAlb.delete(a);favAlb.add(b);saveFavs()}
 if(pins.some(v=>v.t=="album"&&v.k==a)){const had=pins.some(v=>v.t=="album"&&v.k==b);pins=pins.filter(v=>!(had&&v.t=="album"&&v.k==a)).map(v=>v.t=="album"&&v.k==a?{t:"album",k:b}:v);ls.set("pins",pins)}
 if(view&&view.t=="album"&&view.k==a){view={t:"album",k:b};ls.set("view",view)}if(cfg.dcFallback==a){cfg.dcFallback=b;saveCfg()}}
let albIdx=new Map();const albOf=k=>albIdx.get(k);
const artT=t=>art(t&&albOf(t.ak));
function plArt(p,big){
 if(covers["pl:"+p.id])return art({k:"pl:"+p.id},big);
 const ks=[...new Set(p.ids.filter(i=>byId[i]).map(i=>byId[i].ak))];
 if(ks.length>=4)return`<div class="mos">${ks.slice(0,4).map(k=>`<div>${art(albOf(k))}</div>`).join("")}</div>`;
 if(ks.length)return art(albOf(ks[0]));
 return art({k:null,title:p.name,s:fallback(p.id)});
}

/* ---------- library ---------- */
