"""Shared setup: builds the test version of the app, serves it locally and opens it
in Chromium emulating an iPhone 14 Pro Max (or a Windows desktop window with a fake
Rust engine). Run:  pip install pytest playwright && playwright install chromium
                    tests/make_media.sh && pytest tests"""
import functools, http.server, os, shutil, subprocess, threading
from pathlib import Path
import pytest
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "tests" / ".out"
MEDIA = OUT / "media"
ASSETS = ["manifest.webmanifest", "jsmediatags.min.js", "font-latin.woff2", "font-latin-ext.woff2",
          "icon-180.png", "icon-192.png", "icon-512.png", "sw.js"]
IPHONE_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1")
BLOCK = ("lrclib", "itunes", "musicbrainz", "coverartarchive", "api.github")


@pytest.fixture(scope="session")
def base_url():
    OUT.mkdir(exist_ok=True)
    if not (MEDIA / "01 - Quiet Song.mp3").exists():
        subprocess.run([str(ROOT / "tests" / "make_media.sh"), str(MEDIA)], check=True)
    subprocess.run(["node", str(ROOT / "build.mjs"), "--test", str(OUT / "index.html")], check=True)
    for f in ASSETS:
        shutil.copy(ROOT / f, OUT / f)
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    handler = functools.partial(Quiet, directory=str(OUT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}/"
    srv.shutdown()


@pytest.fixture(scope="session")
def browser():
    with sync_playwright() as p:
        b = p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        yield b
        b.close()


class App:
    """A page plus helpers. errors collects uncaught exceptions and console errors."""
    def __init__(self, page):
        self.page, self.errors = page, []
        page.on("pageerror", lambda e: self.errors.append("PAGE " + str(e)[:300]))
        page.on("console", lambda m: self.errors.append("CONSOLE " + m.text[:300])
                if m.type == "error" and "net::" not in m.text and "Failed to load resource" not in m.text else None)
        page.on("dialog", lambda d: d.dismiss())

    def js(self, code):
        """Run code with the app internals in scope (T = window.__T)."""
        return self.page.evaluate("(()=>{const T=window.__T;" + code + "})()")

    def wait_for(self, cond, timeout=8000, msg=""):
        try:
            self.page.wait_for_function("(()=>{const T=window.__T;return " + cond + "})()", timeout=timeout)
        except Exception:
            raise AssertionError(f"timed out waiting for {msg or cond}; state: " + str(self.state()))

    def state(self):
        return self.js("return {cur:T.cur&&T.byId[T.cur]?.title,q:T.queue.map(i=>T.byId[i]?.title),qi:T.qi,ok:T.qOk(),"
                       "paused:T.au.paused,t:T.au.currentTime,rep:T.repeat}")

    def title(self):
        return self.js("return T.cur?T.byId[T.cur].title:null")

    def add(self, *names):
        n = self.js("return T.tracks.length")
        self.page.set_input_files("#file", [str(MEDIA / x) for x in names])
        audio = len([x for x in names if not x.endswith(".lrc")])
        self.wait_for(f"T.tracks.length>={n + audio}", 20000, "import")
        self.page.wait_for_timeout(800)

    def play_titles(self, titles, start=None, shuffle=False):
        self.js(f"const ids={titles!r}.map(t=>T.tracks.find(x=>x.title==t).id);"
                f"T.playList(ids,{('ids[' + str(titles.index(start)) + ']') if start else 'null'},{str(shuffle).lower()})")
        self.wait_for("!T.au.paused&&T.au.currentTime>0.1", 8000, "playback start")

    def check_ok(self):
        assert self.js("return T.qOk()"), self.state()
        assert not self.errors, self.errors


def _ctx(browser, base_url, **kw):
    ctx = browser.new_context(**kw)
    ctx.route(lambda u: any(b in u for b in BLOCK), lambda r: r.abort())
    return ctx


@pytest.fixture
def phone(browser, base_url):
    ctx = _ctx(browser, base_url, viewport={"width": 430, "height": 932}, device_scale_factor=3, is_mobile=True,
               has_touch=True, user_agent=IPHONE_UA, locale="tr-TR", timezone_id="Europe/Berlin", accept_downloads=True)
    page = ctx.new_page()
    app = App(page)
    app.cdp = ctx.new_cdp_session(page)
    app.insets = lambda t, b, l, r: (app.cdp.send("Emulation.setSafeAreaInsetsOverride",
                                                  {"insets": {"top": t, "bottom": b, "left": l, "right": r}}),
                                     page.evaluate(f"window.__ins={{t:{t},b:{b},l:{l},r:{r}}}"))
    page.goto(base_url)
    app.insets(59, 34, 0, 0)
    page.wait_for_function("window.__T&&document.querySelector('.dock')")
    app.js("Object.assign(T.cfg,{autolyr:false,autocover:false,autometa:false})")
    yield app
    ctx.close()


FAKE_ENGINE = (ROOT / "tests" / "fake_engine.js").read_text() if (ROOT / "tests" / "fake_engine.js").exists() else ""


@pytest.fixture
def desktop(browser, base_url):
    ctx = _ctx(browser, base_url, viewport={"width": 1200, "height": 780})
    ctx.add_init_script(FAKE_ENGINE)
    ctx.add_init_script("if(!localStorage.getItem('tide.cfg'))localStorage.setItem('tide.cfg',"
                        "JSON.stringify({folders:['/music'],autometa:false,autolyr:false,autocover:false}))")
    page = ctx.new_page()
    app = App(page)
    page.goto(base_url)
    page.wait_for_function("window.__T&&window.__T.tracks.length>=5", timeout=15000)
    yield app
    ctx.close()
