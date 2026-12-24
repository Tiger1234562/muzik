"""Things that only go wrong on a real phone: dropped database connection, full storage, bad network, broken files."""
import functools, http.server, re, shutil, threading, time
from pathlib import Path
from conftest import OUT, ROOT, ASSETS

ALL = ["a.mp3", "b.mp3", "c.mp3", "d.mp3"]
DROP = """const o=IDBDatabase.prototype.transaction;let k=0;IDBDatabase.prototype.transaction=function(...a){
 if(!k++)throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again','UnknownError');return o.apply(this,a)};"""


def test_dropped_database_connection(phone):
    phone.add(*ALL)
    phone.page.evaluate("async()=>{" + DROP + "const t=__T.tracks[0];t.plays=77;await __T.put('tracks',t);IDBDatabase.prototype.transaction=o}")
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&__T.tracks.length==4")
    assert phone.js("return T.tracks[0].plays") == 77, "the write after a dropped connection has to be saved"


def test_full_storage_does_not_hang_the_import(phone):
    phone.add("a.mp3")
    phone.page.evaluate("""()=>{const o=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){
      const r=o.apply(this,a);if(this.name=='files')this.transaction.abort();return r}}""")
    phone.page.set_input_files("#file", str(OUT / "media" / "b.mp3"))
    phone.page.wait_for_function("document.getElementById('toast').textContent.includes('Depolama doldu')", timeout=8000)
    assert phone.js("return T.tracks.length") == 1


def test_readable_song_is_not_lost_forever(phone):
    phone.add(*ALL)
    # an earlier hiccup marked it as lost, the audio itself is still in the store
    phone.page.evaluate("async()=>{const t=__T.tracks[1];t.lost=true;await __T.put('tracks',t)}")
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&__T.tracks.length==4")
    phone.wait_for("!T.tracks.some(t=>t.lost)", 9000, "song found again")
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&__T.tracks.length==4")
    assert not phone.js("return T.tracks.some(t=>t.lost)")


def test_broken_files_stop_after_a_few(phone):
    phone.add(*ALL, "e.mp3", "topic.mp3")
    phone.js("T.tracks.forEach(t=>{t.blob=new Blob([new Uint8Array(4000)],{type:'audio/mpeg'})});"
             "window.__n=0;T.au.addEventListener('error',()=>window.__n++);T.playList(T.tracks.map(t=>t.id),T.tracks[0].id)")
    phone.page.wait_for_timeout(6000)
    n = phone.page.evaluate("window.__n")
    phone.page.wait_for_timeout(2000)
    assert 1 <= n <= 8 and phone.page.evaluate("window.__n") == n, f"has to give up, not loop forever ({n})"


def test_start_position_belongs_to_one_song(phone):
    phone.add(*ALL)
    t = phone.page.evaluate("""async()=>{const T=__T,ids=T.tracks.map(t=>t.id);T.setQ(ids,0);T.load(ids[0],true,8);T.load(ids[1],true);
      await new Promise(r=>setTimeout(r,1200));return [T.cur==ids[1],T.au.currentTime]}""")
    assert t[0] and t[1] < 4, t


def test_renaming_an_album_keeps_star_and_pin(phone):
    phone.add(*ALL)
    phone.js("window.__k=T.albums.find(a=>a.title=='Album One').k;T.openColl({t:'album',k:__k})")
    phone.page.tap("#cStar")
    phone.page.tap("#cMore")
    phone.page.get_by_text("Ana sayfaya sabitle").tap()
    phone.page.wait_for_timeout(400)
    phone.page.tap("#cMore")
    phone.page.get_by_text("Albümü düzenle").tap()
    phone.page.fill("#f_title", "Yeni Ad")
    phone.page.tap("#frm .ok")
    phone.page.wait_for_timeout(600)
    r = phone.page.evaluate("()=>{const k=__T.albums.find(a=>a.title=='Yeni Ad').k;return [JSON.parse(localStorage['tide.favAlb']).includes(k),JSON.parse(localStorage['tide.pins']).some(p=>p.k==k),document.getElementById('cTitle').textContent]}")
    assert r == [True, True, "Yeni Ad"], r


def test_large_interface_fits(phone):
    phone.add(*ALL)
    for scale in (100, 120, 130):
        phone.js(f"document.body.style.zoom={scale / 100};T.openColl({{t:'album',k:T.albums[0].k}})")
        phone.page.wait_for_timeout(400)
        out = phone.page.evaluate('''()=>[...document.querySelectorAll(".acts button,.dock .nav button")].filter(e=>{const r=e.getBoundingClientRect();
          return r.width&&(r.right>document.documentElement.clientWidth+1||r.left<-1||r.width<34)}).map(e=>e.id)''')
        assert not out, f"%{scale}: {out}"


def test_service_worker(browser):
    """Slow or broken network, and the other two apps on the same address."""
    d = OUT / "sw"
    shutil.rmtree(d, ignore_errors=True); d.mkdir(parents=True)
    for f in ASSETS + ["index.html"]:
        shutil.copy(OUT / f, d / f)
    mode = {"m": "ok"}

    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
        def do_GET(self):
            nav = self.path.split("?")[0] in ("/", "/index.html")
            if nav and mode["m"] == "slow": time.sleep(9)
            if nav and mode["m"] == "err":
                self.send_response(503); self.end_headers(); self.wfile.write(b"bakimda"); return
            super().do_GET()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(d)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    ctx = browser.new_context(); page = ctx.new_page()
    try:
        page.goto(url)
        page.evaluate("()=>caches.open('okuyucu-x').then(c=>c.put('x',new Response('1')))")
        page.wait_for_function("navigator.serviceWorker.controller")
        mode["m"] = "err"; page.reload(); assert page.evaluate("!!window.__T"), "an error page must not replace the app"
        mode["m"] = "slow"; t = time.time(); page.reload(wait_until="commit"); page.wait_for_function("window.__T")
        assert time.time() - t < 5, "slow network: the saved copy has to open"
        mode["m"] = "ok"
        sw = (d / "sw.js").read_text(); (d / "sw.js").write_text(re.sub(r"tide-v\d+", "tide-v999", sw))
        html = (d / "index.html").read_text(); (d / "index.html").write_text(html.replace("<title>", "<meta name=yeni><title>"))
        page.evaluate("()=>navigator.serviceWorker.getRegistration().then(r=>r.update())")
        page.wait_for_function("caches.keys().then(k=>k.includes('tide-v999')&&!k.includes('" + re.search(r"tide-v\d+", sw)[0] + "'))")
        assert page.evaluate("caches.has('okuyucu-x')"), "Okuyucu's offline files must survive our update"
        page.reload(); assert page.evaluate("!!document.querySelector('meta[name=yeni]')"), "an update shows at the next start"
    finally:
        ctx.close(); srv.shutdown()
