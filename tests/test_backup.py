"""Full backup (.zip with the songs) and restore, on the phone layout."""
import json, zipfile
import pytest
from conftest import MEDIA, IPHONE_UA, App, _ctx

ALL = ["a.mp3", "b.mp3", "c.mp3", "d.mp3", "e.mp3"]


def new_phone(browser, base_url):
    ctx = _ctx(browser, base_url, viewport={"width": 430, "height": 932}, is_mobile=True, has_touch=True,
               user_agent=IPHONE_UA, locale="tr-TR", timezone_id="Europe/Berlin", accept_downloads=True)
    app = App(ctx.new_page())
    app.page.goto(base_url)
    app.page.wait_for_function("window.__T&&document.querySelector('.dock')")
    app.js("Object.assign(T.cfg,{autolyr:false,autocover:false,autometa:false})")
    return app


def make_backup(phone, tmp_path, part):
    phone.js(f"T.FB.part={part};T.fullBackup()")
    out = []
    n = phone.page.locator(".fbr2").count()
    for _ in range(n):
        phone.page.wait_for_selector("[data-fbs]", timeout=8000)
        with phone.page.expect_download() as d:
            phone.page.tap("[data-fbs]")
        p = tmp_path / d.value.suggested_filename
        d.value.save_as(p)
        out.append(str(p))
    phone.page.wait_for_function("document.querySelectorAll('.fbr2 em').length==document.querySelectorAll('.fbr2').length")
    phone.page.tap("[data-close]")
    return out


@pytest.fixture
def source(phone):
    """A small library with playlist order, favourites, lyrics and play counts."""
    phone.add(*ALL, "a.lrc")
    phone.js("""const id=t=>T.tracks.find(x=>x.title==t).id;T.pls.push({id:'p1',name:'Gece',ids:['Song E','Song A','Song C'].map(id),created:1});T.savePls();
      T.favs.add(id('Song B'));T.saveFavs();const t=T.byId[id('Song C')];t.plays=7;t.last=5;T.put('tracks',t)""")
    phone.page.evaluate("localStorage.setItem('tide.srch','[\"x\"]')")
    return phone


def snapshot(app):
    return app.js("const n=i=>T.byId[i].title;return {t:T.tracks.map(x=>[x.title,x.artist,x.album,x.plays,!!x.lyr]).sort(),"
                  "p:T.pls.map(p=>[p.name,p.ids.map(n)]),f:[...T.favs].map(n),c:Object.keys(T.covers).length}")


def restore(app, files, songs):
    app.page.set_input_files("#jsonFile", files)
    app.wait_for(f"T.tracks.length=={songs}&&document.getElementById('toast').textContent.match(/geri geldi|zaten|bozuk|yok/)", 15000, "restore")
    app.page.wait_for_timeout(500)


def test_backup_is_a_normal_zip_and_restores_everything(source, browser, base_url, tmp_path):
    files = make_backup(source, tmp_path, 10**9)
    assert len(files) == 1
    z = zipfile.ZipFile(files[0])
    assert z.testzip() is None
    names = z.namelist()
    assert "Sarkilar/Band X - Song A.mp3" in names
    assert z.read("Sarkilar/Band X - Song A.mp3") == (MEDIA / "a.mp3").read_bytes(), "songs must be byte-identical"
    assert json.loads(z.read("oynatici.json"))["full"] is True
    other = new_phone(browser, base_url)
    assert other.page.locator("#fBody [data-restore]").count() == 1, "an empty app should offer to restore"
    restore(other, files, 5)
    assert snapshot(other) == snapshot(source)
    other.page.reload()
    other.page.wait_for_function("window.__T&&window.__T.tracks.length==5")
    assert snapshot(other) == snapshot(source), "must survive a restart"
    other.play_titles(["Song D", "Song E"])
    other.check_ok()
    source.check_ok()
    other.page.context.close()


def test_parts_can_be_restored_one_by_one_in_any_order(source, browser, base_url, tmp_path):
    files = make_backup(source, tmp_path, 1)
    assert len(files) == 5 and len(set(files)) == 5
    want = snapshot(source)
    other = new_phone(browser, base_url)
    for k, i in enumerate([3, 0, 4, 2, 1]):
        restore(other, [files[i]], k + 1)
    assert snapshot(other) == want
    restore(other, files, 5)
    assert snapshot(other) == want, "restoring twice must not double anything"
    other.check_ok()
    other.page.context.close()


def test_restore_keeps_what_is_already_there(source, browser, base_url, tmp_path):
    files = make_backup(source, tmp_path, 10**9)
    other = new_phone(browser, base_url)
    other.add("topic.mp3", "a.mp3")
    other.js("const id=t=>T.tracks.find(x=>x.title==t).id;T.pls.push({id:'mine',name:'Benim',ids:[id('Topic Song'),id('Song A')],created:2});T.savePls();T.favs.add(id('Topic Song'));T.saveFavs();T.cfg.cols=3")
    restore(other, files, 6)
    s = snapshot(other)
    assert ["Benim", ["Topic Song", "Song A"]] in s["p"] and ["Gece", ["Song E", "Song A", "Song C"]] in s["p"]
    assert sorted(s["f"]) == ["Song B", "Topic Song"]
    assert other.js("return T.cfg.cols") == 3, "settings of a used app stay"
    other.check_ok()
    other.page.context.close()


def test_broken_or_foreign_zip(source, browser, base_url, tmp_path):
    files = make_backup(source, tmp_path, 10**9)
    raw = bytearray(open(files[0], "rb").read())
    at = raw.find((MEDIA / "c.mp3").read_bytes()[:400])
    raw[at + 5000] ^= 0xFF
    bad = tmp_path / "bad.zip"
    bad.write_bytes(raw)
    other = new_phone(browser, base_url)
    restore(other, [str(bad)], 4)
    assert "1 dosya bozuk" in other.page.inner_text("#toast")
    foreign = tmp_path / "x.zip"
    with zipfile.ZipFile(foreign, "w") as z:
        z.writestr("a.txt", "hi")
    other.page.set_input_files("#jsonFile", [str(foreign)])
    other.page.wait_for_function("document.getElementById('toast').textContent.includes('yedeği yok')")
    cut = tmp_path / "cut.zip"
    cut.write_bytes(bytes(raw[: len(raw) // 2]))
    other.page.set_input_files("#jsonFile", [str(cut)])
    other.page.wait_for_timeout(500)
    assert other.js("return T.tracks.length") == 4
    repacked = tmp_path / "re.zip"  # unpacked and zipped again with compression
    with zipfile.ZipFile(files[0]) as a, zipfile.ZipFile(repacked, "w", zipfile.ZIP_DEFLATED) as b:
        for n in a.namelist():
            b.writestr(n, a.read(n))
    restore(other, [str(repacked)], 5)
    other.check_ok()
    other.page.context.close()
