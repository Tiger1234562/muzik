// Lists controls that sit under the notch / home indicator (window.__ins), are too small to tap,
// or make the page scroll sideways.
()=>{const W=innerWidth,H=innerHeight,cs=getComputedStyle(document.documentElement);
const ins={t:+cs.getPropertyValue('--sat')||0};
const out=[];const T=window.__ins;
function vis(e){const r=e.getBoundingClientRect();if(r.width<1||r.height<1)return null;const s=getComputedStyle(e);if(s.visibility=="hidden"||+s.opacity<.05)return null;
 for(let p=e;p;p=p.parentElement){const ps=getComputedStyle(p);if(ps.display=="none"||+ps.opacity<.05||ps.visibility=="hidden")return null}
 if(r.bottom<=0||r.top>=H||r.right<=0||r.left>=W)return null;return r}
function topLayer(e,r){const x=Math.min(W-1,Math.max(0,r.left+r.width/2)),y=Math.min(H-1,Math.max(0,r.top+r.height/2));const h=document.elementFromPoint(x,y);return h&&(h==e||e.contains(h)||h.contains(e))}
const hscroll=e=>{for(let p=e.parentElement;p&&p!=document.body;p=p.parentElement){const o=getComputedStyle(p).overflowX;if((o=='auto'||o=='scroll')&&p.scrollWidth>p.clientWidth+1)return true}return false};
const lab=e=>(e.id?'#'+e.id:'')+(e.getAttribute('aria-label')||e.textContent||e.className||e.tagName).toString().trim().replace(/\s+/g,' ').slice(0,28);
document.querySelectorAll('button,input,select,textarea,[data-id],[role=button],a,label.sw').forEach(e=>{const r=vis(e);if(!r||!topLayer(e,r))return;
 if(r.top<T.t-1&&r.bottom>2)out.push(['ÜST güvenli alan',lab(e),Math.round(r.top)]);
 if(r.bottom>H-T.b+1&&r.top<H-2)out.push(['ALT güvenli alan',lab(e),Math.round(r.bottom)]);
 const hs=hscroll(e);
 if(!hs&&r.left<T.l-1&&r.right>2)out.push(['SOL güvenli alan',lab(e),Math.round(r.left)]);
 if(!hs&&r.right>W-T.r+1&&r.left<W-2)out.push(['SAĞ güvenli alan',lab(e),Math.round(r.right)]);
 if(e.tagName!="INPUT"&&(r.width<34||r.height<30))out.push(['küçük dokunma',lab(e),Math.round(r.width)+'x'+Math.round(r.height)]);
});
const sw=document.scrollingElement.scrollWidth;if(sw>W+1)out.push(['yatay taşma',String(sw)]);
let wide=[];document.querySelectorAll('body *').forEach(e=>{const r=vis(e);if(r&&r.right>W+2&&getComputedStyle(e).position!="fixed"){let clip=false;for(let p=e.parentElement;p&&p!=document.body;p=p.parentElement){const o=getComputedStyle(p);if(/(auto|scroll|hidden|clip)/.test(o.overflowX)){const pr=p.getBoundingClientRect();if(pr.right<=W+2){clip=true;break}}}if(!clip)wide.push(lab(e))}});
if(wide.length)out.push(['ekran dışına taşan',wide.slice(0,4).join(' | ')]);
return out}
