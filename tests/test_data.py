"""Data that must survive: whole artist in the queue, no false "not found", merging small backups, long history, visualizer store."""
import json, re

SEED = """async([n,viz])=>{const db=await new Promise(r=>{const q=indexedDB.open('tide',2);q.onsuccess=()=>r(q.result)});
 const t=db.transaction(['tracks','files'],'readwrite');for(let i=0;i<n;i++){const ar='Atlus Sound Team',al='Album '+Math.floor(i/12);
  const r={id:'t'+i,name:'s'+i+'.mp3',size:4e6+i,title:'Song '+i,artist:ar,album:al,albumArtist:'',no:i%12+1,disc:1,year:'2009',genre:'OST',dur:240,ak:(ar+'\\u0001'+al).toLowerCase(),added:1e12+i,plays:0,last:0,lyr:''};
  if(viz){r.wave=new Uint8Array(240).fill(9);r.viz=new Uint8Array(4800).map((_,j)=>(j+i)%255);r.rms=-14;r.peak=.9}
  t.objectStore('tracks').put(r);t.objectStore('files').put({id:'t'+i,blob:new Blob([new Uint8Array(64)],{type:'audio/mpeg'})})}
 await new Promise(r=>t.oncomplete=r);db.close()}"""
CORS = {"Access-Control-Allow-Origin": "*"}


def seed(app, n, viz=False):
    app.page.evaluate(SEED, [n, viz])
    app.page.reload()
    app.page.wait_for_function(f"window.__T&&__T.tracks.length=={n}")


def test_artist_page_plays_every_song(phone):
    seed(phone, 400)
    p = phone.page
    p.click("#tHome")
    p.click("[data-lib=artists]")
    p.click("[data-artist]")
    p.click("[data-artplay]")
    assert phone.js("return T.queue.length") == 400, "only the rows drawn so far were queued"
    assert phone.js("return new Set(T.queue).size") == 400
    p.click("[data-artshuf]")
    assert phone.js("return T.queue.length") == 400


def net(app, status):
    """status None = no connection, 503 = server busy, 200 = server answers "nothing found"."""
    ctx = app.page.context
    ctx.unroute_all()

    def answer(r):
        if status is None:
            return r.abort()
        if status != 200:
            return r.fulfill(status=status, body="busy", headers=CORS)
        u = r.request.url
        cb = re.search(r"callback=(\w+)", u)
        if cb:
            return r.fulfill(body=cb[1] + '({"results":[]})', content_type="text/javascript", headers=CORS)
        if "lrclib" in u:
            return r.fulfill(status=404, body="{}", headers=CORS) if "/get" in u else r.fulfill(body="[]", content_type="application/json", headers=CORS)
        r.fulfill(body='{"recordings":[],"release-groups":[]}', content_type="application/json", headers=CORS)
    ctx.route(re.compile("lrclib|itunes|musicbrainz|coverartarchive"), answer)


ASK = """async()=>{const t=__T.tracks[0];t.album='';await __T.fetchLyrics(t);await __T.fetchCover(t.ak);await __T.autoMeta([t]);
 return{lyr:!!t.lyrMiss,meta:!!t.metaTried,cover:t.ak in JSON.parse(localStorage.getItem('tide.coverMiss')||'{}')}}"""


def test_no_connection_is_not_recorded_as_not_found(phone):
    seed(phone, 1)
    for status in (None, 503):
        net(phone, status)
        assert phone.page.evaluate(ASK) == {"lyr": False, "meta": False, "cover": False}, status


def test_real_not_found_is_recorded(phone):
    seed(phone, 1)
    net(phone, 200)
    assert phone.page.evaluate(ASK) == {"lyr": True, "meta": True, "cover": True}


def test_small_backup_is_merged(phone):
    seed(phone, 4)
    now = phone.page.evaluate("Date.now()")
    r = phone.page.evaluate("""async now=>{const T=__T,k=i=>T.byId['t'+i].name+'|'+T.byId['t'+i].size;
      T.byId.t0.plays=9;T.byId.t1.lyr='';T.hist.push(['t0',now-1000]);T.favs.add('t0');T.saveFavs();T.pls.push({id:'p1',name:'P',ids:['t0']});T.cfg.folders=['C:/M'];
      const d={app:'tide',v:1,favs:[k(1)],favAlb:[],pls:[{id:'p1',name:'P',ids:[k(2)]},{id:'p2',name:'Q',ids:[k(3)]}],hist:[[k(1),now-9000],[k(0),now-1000]],listenSec:50,daily:{'2026-01-01':60},cfg:{amoled:true},
       meta:{[k(0)]:{title:'Song 0',artist:'Atlus Sound Team',year:'2006',plays:2,last:5},[k(1)]:{title:'Song 1',artist:'Atlus Sound Team',plays:4,lyr:'la'}}};
      await T.importData(new File([JSON.stringify(d)],'y.json'));
      return{favs:[...T.favs].sort(),hist:T.hist.map(h=>h[0]),plays:[T.byId.t0.plays,T.byId.t1.plays],year:T.byId.t0.year,lyr:T.byId.t1.lyr,pls:T.pls.map(p=>p.ids),amoled:T.cfg.amoled,folders:T.cfg.folders}}""", now)
    assert r == {"favs": ["t0", "t1"], "hist": ["t1", "t0"], "plays": [9, 4], "year": "2006", "lyr": "la",
                 "pls": [["t2", "t0"], ["t3"]], "amoled": True, "folders": ["C:/M"]}


def test_history_keeps_more_than_3000_plays(phone):
    seed(phone, 1)
    phone.page.evaluate("localStorage.setItem('tide.hist',JSON.stringify(Array.from({length:6000},(_,i)=>['t0',1.76e12+i*6e4])))")
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&__T.tracks.length==1")
    phone.js("T.logPlay(T.tracks[0])")
    assert phone.page.evaluate("JSON.parse(localStorage.getItem('tide.hist')).length") == 6001


STORED = """async()=>{const db=await new Promise(r=>{const q=indexedDB.open('tide-viz');q.onsuccess=()=>r(q.result)});
 const l=await new Promise(r=>{const q=db.transaction('viz').objectStore('viz').getAll();q.onsuccess=()=>r(q.result)});db.close();
 const old=(await __T.getAll('tracks')).filter(t=>t.viz).length;return{moved:l.length,old,ok:l.every(x=>x.v.length==4800&&x.v[1]==(1+ +x.id.slice(1))%255)}}"""


def test_visualizer_data_moves_out_of_the_track_records(phone):
    seed(phone, 45, viz=True)
    phone.page.wait_for_function("__T.tracks.every(t=>!t.viz)", timeout=15000)
    phone.page.wait_for_timeout(300)
    assert phone.page.evaluate(STORED) == {"moved": 45, "old": 0, "ok": True}
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&__T.tracks.length==45")
    assert phone.js("return T.vizOf(T.byId.t7)") is None, "read from the store, not from memory"
    phone.page.wait_for_function("__T.vizOf(__T.byId.t7)&&__T.vizOf(__T.byId.t7)[1]==8")
    phone.page.evaluate("__T.removeIds(['t7'])")
    phone.page.wait_for_timeout(300)
    assert phone.page.evaluate(STORED)["moved"] == 44


def test_new_analysis_is_stored_and_a_missing_one_is_made_again(phone):
    phone.add("a.mp3")
    phone.page.evaluate("async()=>{const t=__T.tracks[0];__T.cfg.analyze=true;await __T.analyze(t)}")
    has = "()=>{const t=__T.tracks[0],v=__T.vizOf(t);return!!(t.wave&&v&&v.length>100&&!t.viz)}"
    phone.page.wait_for_function(has)
    phone.page.evaluate("()=>new Promise(r=>{const q=indexedDB.open('tide-viz');q.onsuccess=()=>{const t=q.result.transaction('viz','readwrite');t.objectStore('viz').clear();t.oncomplete=()=>{q.result.close();r()}}})")
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&__T.tracks.length==1")
    phone.page.evaluate("__T.vizOf(__T.tracks[0])")
    phone.page.wait_for_timeout(300)
    phone.page.evaluate("async()=>{__T.cfg.analyze=true;await __T.analyze(__T.tracks[0])}")
    phone.page.wait_for_function(has)


def test_discord_cover_is_asked_again_after_an_outage(phone):
    seed(phone, 1)
    kept = "async()=>{await __T.discordImage(__T.tracks[0]);return Object.keys(JSON.parse(localStorage.getItem('tide.dart2')||'{}')).length}"
    net(phone, None)
    assert phone.page.evaluate(kept) == 0
    net(phone, 200)
    phone.page.evaluate("dispatchEvent(new Event('online'))")
    assert phone.page.evaluate(kept) >= 1
