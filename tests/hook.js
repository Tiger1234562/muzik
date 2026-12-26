// Test builds only (node build.mjs --test): lets the tests read and drive the app's internals.
window.__T={get tracks(){return tracks},get byId(){return byId},get albums(){return albums},get cfg(){return cfg},get au(){return au},get cur(){return cur},
 get queue(){return queue},get qi(){return qi},get repeat(){return repeat},set repeat(v){repeat=v;saveQ()},get shuffle(){return shuffle},set shuffle(v){shuffle=v},
 get sleepEnd(){return sleepEnd},set sleepEnd(v){sleepEnd=v;saveQ()},get hist(){return hist},get covers(){return covers},get mem(){return mem},get prefFor(){return prefFor},
 get np(){return np},get favs(){return favs},
 qOk,planNext,setQ,saveQ,seekTo,playList,load,next,prev,toggle,removeIds,prefetchNext,engineNext,playNext,addQueue,artK,put,getAll,openNP,parseLRC,norm,near,get pls(){return pls},CL,openColl,build,go,sheet,trackMenu,get npMode(){return npMode},FB,fullBackup,get pls0(){return pls},get listenSec(){return listenSec},saveFavs,savePls,
 fetchLyrics,fetchCover,autoMeta,importData,logPlay,vizOf,analyze,discordImage};
