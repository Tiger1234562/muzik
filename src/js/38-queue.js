/* ---------- play queue: the one place that decides what plays ----------
   queue = song ids, qi = position of the current song (cur).
   - Every change ends in saveQ() (or setQ/qDrop, which call it). saveQ repairs the queue
     (no deleted songs, queue[qi] is always cur), stores it and tells the preloader
     (phone: memory cache, Windows: audio engine) what comes next.
   - planNext() is the only place that decides what plays after the current song.
     next(), the phone preloader and the Windows engine all ask it, so they can't disagree.
     Random choices (radio songs, reshuffle on repeat-all) are written into the queue
     right away, so asking twice gives the same answer. */
function qFix(){
 if(queue.some(id=>!byId[id])){let n=-1;queue=queue.filter((id,i)=>{if(!byId[id])return false;if(i<=qi)n++;return true});qi=n}
 if(cur&&byId[cur]&&queue[qi]!==cur){
  let best=-1;for(let i=0;i<queue.length;i++)if(queue[i]===cur&&(best<0||Math.abs(i-qi)<Math.abs(best-qi)))best=i;
  if(best<0){best=Math.max(0,Math.min(qi+1,queue.length));queue.splice(best,0,cur)}
  qi=best}
 if(qi>=queue.length)qi=queue.length-1;if(qi<-1)qi=-1;
}
const qOk=()=>(!cur||queue[qi]===cur)&&qi<queue.length&&queue.every(id=>byId[id]);
let engQT=0;
function saveQ(){qFix();ls.set("q",{ids:queue,qi});clearTimeout(engQT);
 if(ENGINE)engQT=setTimeout(engineNext,250);
 else if(cur&&!au.paused&&Date.now()-loadAt>3000)engQT=setTimeout(prefetchNext,600)}
function setQ(ids,i){queue=ids;qi=i;saveQ()}
// remove songs from the queue, keeping the position: after the current song is removed, "next" plays the one after it
function qDrop(ids){const s=ids instanceof Set?ids:new Set(ids);let n=-1;queue=queue.filter((x,i)=>{if(s.has(x))return false;if(i<=qi)n++;return true});qi=n;saveQ()}
let planKey="",radioFirst=null;
function planNext(auto){
 if(!queue.length)return null;
 if(auto&&sleepEnd)return{stop:"sleep"};
 if(auto&&repeat==2)return{same:true};
 if(qi>=queue.length-1&&repeat!=1&&cfg.autoplay&&cur){const add=radio(cur);if(add.length){radioFirst=add[0];setQ([...queue,...add],qi);if(np&&npMode=="q")renderQueue()}}
 if(qi<queue.length-1)return{i:qi+1};
 if(repeat==1||!auto){
  if(repeat==1&&shuffle&&queue.length>2&&planKey!=cur+"|"+qi+"|"+queue.length){const last=queue[qi],a=[...shuffled(queue.filter(x=>x!=last)),last];setQ(a,a.length-1);planKey=cur+"|"+qi+"|"+queue.length}
  return{i:0}}
 return{stop:"end"};
}
