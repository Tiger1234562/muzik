"""iPhone 14 Pro Max (430x932, iOS 18.7 user agent, safe areas 59/34) — the main target."""
import random
import pytest

ALL = ["a.mp3", "b.mp3", "c.mp3", "d.mp3", "e.mp3"]
AUDIT = (__import__("pathlib").Path(__file__).parent / "audit.js").read_text()


def seek_end(app, before=0.6):
    app.wait_for("isFinite(T.au.duration)&&T.au.duration>0", 6000, "duration known")
    app.js(f"T.seekTo(T.au.duration-{before})")


def settled(phone):
    """Wait until no transition is running (slow machines), endless animations aside."""
    phone.page.wait_for_function("document.getAnimations().every(a=>a.playState!='running'||a.effect.getTiming().iterations==Infinity||a.effect.getTiming().duration>5000)")


def test_import_and_tags(phone):
    phone.add(*ALL, "short.mp3", "topic.mp3", "xss.mp3", "a.lrc")
    t = phone.js("return T.tracks.map(x=>[x.title,x.artist,x.album])")
    assert ["Song A", "Band X", "Album One"] in t
    assert any(a == "Cool Artist" for _, a, _ in t), "' - Topic' should be cleaned from the artist"
    assert phone.js("return T.albums.find(a=>a.title=='Album One').ids.length") == 3
    assert phone.js("return !!T.tracks.find(x=>x.title=='Song A').lyr"), ".lrc next to the song should be attached"
    for sel in ["#tHome", "[data-lib=albums]", "[data-lib=artists]", "[data-lib=songs]", "#tSearch", "#tFeed"]:
        phone.page.tap(sel)
        phone.page.wait_for_timeout(150)
    phone.page.mouse.move(200, 400)
    assert phone.page.evaluate("window.__xss") is None, "song tags must never run as HTML"
    phone.check_ok()


def test_safe_areas_and_touch_targets(phone):
    phone.add(*ALL)
    phone.page.tap("#tHome")
    phone.page.tap("[data-lib=songs]")
    phone.page.tap("#hBody .row:has-text('Song B')")
    phone.page.wait_for_timeout(600)
    problems = {}
    def audit(name):
        phone.page.wait_for_timeout(450)
        settled(phone)
        p = phone.page.evaluate(AUDIT)
        if p:
            problems[name] = p
    audit("library")
    phone.page.tap("#mini .tx")
    audit("now playing")
    for b in ["#bLyr", "#bQ"]:
        phone.page.tap(b)
        audit("now playing " + b)
        phone.page.tap(b)
    phone.page.set_viewport_size({"width": 932, "height": 430})
    phone.insets(0, 21, 59, 59)
    audit("now playing landscape")
    phone.page.tap("#npClose")
    audit("library landscape")
    assert not problems, problems
    phone.check_ok()


def test_queue_stays_consistent_under_random_use(phone):
    phone.add(*ALL, "short.mp3")
    phone.play_titles(["Song A", "Song B", "Song C", "Song D", "Song E"])
    rnd = random.Random(7)
    ops = ["T.next()", "T.prev(true)", "T.prev()", "T.toggle()", "T.toggle()",
           "T.playNext([T.tracks[Math.floor(Math.random()*T.tracks.length)].id])",
           "T.addQueue([T.tracks[0].id,T.tracks[1].id])",
           "T.repeat=(T.repeat+1)%3",
           "document.getElementById('npShuf').click()",
           "T.queue.length>T.qi+1&&T.setQ(T.queue.filter((x,i)=>i!=T.qi+1),T.qi)",
           "T.planNext(true)", "T.prefetchNext()"]
    for i in range(80):
        phone.js(rnd.choice(ops))
        phone.page.wait_for_timeout(rnd.choice([20, 80, 200]))
        assert phone.js("return T.qOk()"), (i, phone.state())
    phone.check_ok()


def test_end_of_queue(phone):
    phone.add("a.mp3", "b.mp3", "c.mp3")
    phone.js("T.cfg.autoplay=false;T.repeat=0")
    phone.play_titles(["Song A", "Song B"], start="Song B")
    seek_end(phone)
    phone.wait_for("T.au.paused", 6000, "stop at the end of the queue")
    assert phone.title() == "Song B"
    # repeat all: wraps to the first song
    phone.js("T.repeat=1;T.toggle()")
    phone.page.wait_for_timeout(300)
    seek_end(phone)
    phone.wait_for("T.cur&&T.byId[T.cur].title=='Song A'&&!T.au.paused", 6000, "repeat-all wraps")
    # repeat one: same song again
    phone.js("T.repeat=2")
    seek_end(phone)
    phone.page.wait_for_timeout(2500)
    assert phone.title() == "Song A" and not phone.js("return T.au.paused")
    assert phone.js("return T.au.currentTime") < 3
    # autoplay: similar songs are added when the queue runs out
    phone.js("T.repeat=0;T.cfg.autoplay=true")
    phone.play_titles(["Song A", "Song B"], start="Song B")
    seek_end(phone)
    phone.wait_for("T.qi==2&&T.queue.length>2&&!T.au.paused", 6000, "autoplay continues with similar songs")
    phone.check_ok()


def test_seek_to_the_end_goes_to_next_song(phone):
    phone.add("a.mp3", "b.mp3", "c.mp3")
    phone.play_titles(["Song A", "Song B", "Song C"])
    phone.page.wait_for_timeout(1500)
    seek_end(phone, 1)
    phone.wait_for("T.cur&&T.byId[T.cur].title=='Song B'", 6000, "advance after seeking near the end")
    phone.page.wait_for_timeout(1500)
    assert phone.title() == "Song B", "must not loop or skip twice"
    phone.check_ok()


def test_very_short_song_advances(phone):
    phone.add("short.mp3", "a.mp3")
    phone.play_titles(["Tiny Jingle", "Song A"])
    phone.wait_for("T.cur&&T.byId[T.cur].title=='Song A'", 8000, "short song ends")
    phone.check_ok()


def test_repeat_all_shuffle_plan_is_stable(phone):
    phone.add(*ALL)
    phone.js("T.cfg.autoplay=false")
    phone.play_titles(["Song A", "Song B", "Song C", "Song D", "Song E"], shuffle=True)
    phone.js("T.repeat=1;T.setQ(T.queue,T.queue.length-1);T.load(T.queue[T.qi],true)")
    phone.page.wait_for_timeout(500)
    last = phone.js("return T.cur")
    first = phone.js("const p=T.planNext(true);return T.queue[p.i]")
    again = phone.js("const p=T.planNext(true);return T.queue[p.i]")
    assert first == again, "asking twice must give the same next song"
    assert first != last
    phone.js("T.prefetchNext()")
    phone.wait_for(f"T.mem.has('{first}')", 6000, "next song cached in memory")
    seek_end(phone)
    phone.wait_for(f"T.cur=='{first}'", 6000, "the planned song plays")
    phone.check_ok()


def test_delete_playing_song(phone):
    phone.add("a.mp3", "b.mp3", "c.mp3")
    phone.play_titles(["Song A", "Song B", "Song C"], start="Song B")
    phone.js("T.removeIds([T.cur])")
    phone.wait_for("T.cur===null&&T.tracks.length==2", 5000, "song removed")
    assert phone.js("return T.queue.map(i=>T.byId[i]?.title)") == ["Song A", "Song C"]
    phone.js("T.next()")
    phone.wait_for("T.cur&&T.byId[T.cur].title=='Song C'", 5000, "next plays the song after the deleted one")
    phone.check_ok()


def test_survives_reload(phone):
    phone.add("a.mp3", "b.mp3", "c.mp3")
    phone.play_titles(["Song A", "Song B", "Song C"], start="Song B")
    phone.page.wait_for_timeout(1500)
    phone.js("T.toggle()")
    phone.page.wait_for_timeout(300)
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&window.__T.tracks.length==3")
    phone.page.wait_for_timeout(800)
    assert phone.title() == "Song B"
    assert phone.js("return T.queue.map(i=>T.byId[i].title)") == ["Song A", "Song B", "Song C"]
    phone.js("T.toggle()")
    phone.wait_for("!T.au.paused&&T.au.currentTime>0.3", 8000, "stored file still plays after reload")
    phone.check_ok()


BAD = ["sil", "Sil", "sıfırla", "Sıfırla", "yeniden ekle", "Müzik ekle", "Yedekle", "Geri yükle", "Kapak fotoğrafı",
       "Hareketli kapak", "kapak değiştir", "Dosyayı paylaş", "Tanılama", "Kapağı değiştir", "Görsel seç", "Listeden",
       "daha iyisiyle", "Paylaş", "paylaş", "Kaydet"]
PICK = """(BAD)=>{const W=innerWidth,H=innerHeight,out=[];
document.querySelectorAll('button,[data-id],.card,input[type=checkbox],[data-lib],[data-cal],[data-pk],.mini .tx,label.sw').forEach(e=>{
 const r=e.getBoundingClientRect();if(r.width<4||r.height<4)return;const x=r.left+r.width/2,y=r.top+r.height/2;if(x<0||y<0||x>W||y>H)return;
 const h=document.elementFromPoint(x,y);if(!h||!(h==e||e.contains(h)))return;const t=(e.textContent||'')+(e.getAttribute('aria-label')||'');
 if(BAD.some(b=>t.includes(b))||e.closest('[data-add],[data-imp],[data-exp],[data-reset],[data-img]'))return;out.push([x,y])});return out}"""


@pytest.mark.parametrize("seed", [1, 2])
def test_monkey(phone, seed):
    phone.add(*ALL, "short.mp3", "a.lrc")
    phone.page.on("filechooser", lambda fc: None)
    rnd = random.Random(seed)
    for i in range(140):
        els = phone.page.evaluate(PICK, BAD)
        if not els:
            phone.page.keyboard.press("Escape")
            phone.page.wait_for_timeout(300)
            continue
        x, y = rnd.choice(els)
        try:
            phone.page.touchscreen.tap(x, y)
        except Exception:
            pass
        phone.page.wait_for_timeout(rnd.choice([50, 120, 300]))
        assert not phone.errors, (i, phone.errors)
        assert phone.js("return T.qOk()"), (i, phone.state())


def test_custom_home_title(phone):
    phone.add("a.mp3")
    phone.page.tap("#tFeed")
    phone.page.tap("#fTitle")
    phone.page.fill("#f_g", "Selam Tiger")
    phone.page.tap("#frm .ok")
    phone.page.wait_for_timeout(300)
    assert phone.page.text_content("#fTitle") == "Selam Tiger"
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&window.__T.tracks.length==1")
    phone.page.tap("#tFeed")
    assert phone.page.text_content("#fTitle") == "Selam Tiger", "kept after reload"
    phone.page.tap("#fTitle")
    phone.page.fill("#f_g", "")
    phone.page.tap("#frm .ok")
    phone.page.wait_for_timeout(300)
    assert phone.page.text_content("#fTitle") in ("İyi geceler", "Günaydın", "İyi günler", "İyi akşamlar")
    phone.check_ok()


def restart(phone):
    phone.page.wait_for_timeout(400)
    phone.page.reload()
    phone.page.wait_for_function("window.__T&&window.__T.cur")
    phone.page.wait_for_timeout(300)


def test_names_from_untagged_files(phone):
    """'01 - Title' is a track number, '50 Men - Title' is an artist."""
    phone.add("01 - Quiet Song.mp3", "50 Men - Loud Song.mp3", "03. Duo Z - Third Song.mp3")
    t = {tuple(x) for x in phone.js("return T.tracks.map(x=>[x.title,x.artist])")}
    assert t == {("Quiet Song", "Unknown Artist"), ("Loud Song", "50 Men"), ("Third Song", "Duo Z")}


def test_shuffle_off_after_restart_restores_order(phone):
    phone.add(*ALL)
    names = ["Song A", "Song B", "Song C", "Song D", "Song E"]
    phone.play_titles(names, "Song A")
    phone.js("const id=t=>T.tracks.find(x=>x.title==t).id;T.shuffle=true;localStorage.setItem('tide.shuffle','true');"
             "T.setQ(['Song A','Song D','Song B','Song E','Song C'].map(id),0)")
    restart(phone)
    phone.page.evaluate("document.getElementById('npShuf').click()")
    assert phone.state()["q"] == names


def test_same_song_twice_keeps_its_place_after_restart(phone):
    phone.add(*ALL)
    phone.play_titles(["Song A", "Song B", "Song A", "Song C"])
    phone.js("T.next();T.next()")
    phone.page.wait_for_timeout(500)
    assert phone.state()["qi"] == 2
    restart(phone)
    assert phone.state()["qi"] == 2


def test_lrc_offset_and_word_times(phone):
    r = phone.js("return T.parseLRC('[offset:+500]\\n[00:10.00]<00:10.00>one <00:10.50>two\\n[00:12.00]three')")
    assert [x["s"] for x in r] == ["one two", "three"]
    assert [x["t"] for x in r] == [9.5, 11.5]


def test_name_matching_turkish_and_korean(phone):
    assert phone.js("return T.norm('Yalnızlık')") == "yalnizlik"
    assert phone.js("return T.near('봄날','봄날')")
    assert not phone.js("return T.near('봄날','눈물')")


def test_repeat_one_leaves_a_lost_song(phone):
    """With repeat-one on, a song whose file is lost must not play another song's audio under its name."""
    phone.add(*ALL)
    phone.play_titles(["Song A", "Song B", "Song C"])
    phone.js("T.repeat=2;const b=T.tracks.find(x=>x.title=='Song B');b.lost=true;T.next()")
    phone.page.wait_for_timeout(1800)
    assert phone.title() == "Song C", phone.state()


def big_library(phone, n=420):
    """n songs in one playlist (they share one small audio file) — the long-list case."""
    phone.add("a.mp3", "d.mp3")
    phone.js(f"""const b=T.tracks[0].blob;for(let i=0;i<{n};i++)T.tracks.push({{id:'z'+i,name:'z'+i+'.mp3',size:9,blob:b,title:'Z '+i,artist:'Art '+(i%30),
      album:'Alb '+(i/10|0),albumArtist:'',no:i%10+1,disc:1,year:'',genre:'',dur:12,ak:'alb'+(i/10|0),added:i,plays:0,last:0,lyr:''}});
      T.pls.push({{id:'big',name:'Big',ids:T.tracks.filter(t=>t.id[0]=='z').map(t=>t.id),created:1}});T.build();T.openColl({{t:'pl',id:'big'}})""")
    phone.page.wait_for_timeout(400)


def rows(phone, sel):
    return phone.page.evaluate("s=>[...document.querySelectorAll(s)].map(r=>r.dataset.id)", sel)


def touch(phone, x0, y0, x1, y1, steps=8, ms=12):
    ev = lambda t, x, y: phone.cdp.send("Input.dispatchTouchEvent", {"type": t, "touchPoints": [] if t == "touchEnd" else [{"x": x, "y": y}]})
    ev("touchStart", x0, y0)
    for i in range(1, steps + 1):
        ev("touchMove", x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)
        phone.page.wait_for_timeout(ms)
    ev("touchEnd", 0, 0)


def test_long_playlist_is_drawn_in_parts(phone):
    big_library(phone)
    assert len(rows(phone, "#tracks .row")) < 420, "a long playlist should not be drawn at once"
    first = phone.page.evaluate("window.__r=document.querySelectorAll('#tracks .row')[5];__r.dataset.id")
    phone.page.tap("#tracks .row >> nth=0")
    phone.wait_for("!T.au.paused", 8000, "playing")
    phone.page.wait_for_timeout(300)
    assert phone.page.evaluate("[...document.querySelectorAll('#tracks .row.cur')].map(r=>r.dataset.id)") == ["z0"]
    phone.js("T.next()")
    phone.page.wait_for_timeout(300)
    assert phone.page.evaluate("[...document.querySelectorAll('#tracks .row.cur')].map(r=>r.dataset.id)") == ["z1"]
    assert phone.page.evaluate("__r.isConnected"), "rows that did not change must stay in place"
    assert first == "z5" and len(phone.state()["q"]) == 420, "the whole list plays, not only the drawn part"
    for _ in range(12):
        phone.page.evaluate("scrollTo(0,1e6)")
        phone.page.wait_for_timeout(120)
    assert rows(phone, "#tracks .row") == [f"z{i}" for i in range(420)]
    phone.check_ok()


def test_reorder_in_long_lists_keeps_the_rest(phone):
    big_library(phone)
    phone.page.evaluate("document.querySelector('#tracks .row').scrollIntoView({block:'center'})")
    phone.page.wait_for_timeout(200)
    def drag(box, a, b):
        p = phone.page.evaluate("([s,a,b])=>[a,b].map(i=>{const r=document.querySelectorAll(s)[i].querySelector('.hd').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})", [box, a, b])
        m = phone.page.mouse
        m.move(*p[0]); m.down(); m.move(p[1][0], p[1][1] + 14, steps=8); m.up()
        phone.page.wait_for_timeout(300)
    drag("#tracks .row", 0, 2)
    ids = phone.js("return T.pls[0].ids")
    assert ids[:4] == ["z1", "z2", "z0", "z3"] and len(ids) == 420 and ids[-1] == "z419"
    phone.js("T.playList(T.pls[0].ids,'z1',false)")
    phone.wait_for("!T.au.paused", 8000, "playing")
    phone.js("T.openNP(true)")
    phone.page.wait_for_timeout(500)
    phone.page.tap("#bQ")
    phone.page.wait_for_timeout(300)
    assert len(rows(phone, "#npQ .qrow")) == 60
    drag("#npQ .qrow", 0, 1)
    q = phone.js("return T.queue")
    assert q[:4] == ["z1", "z0", "z2", "z3"] and len(q) == 420 and q[-1] == "z419"
    phone.page.evaluate("document.getElementById('npQ').scrollTo(0,1e6)")
    phone.page.wait_for_timeout(300)
    r = phone.page.evaluate("[...document.querySelectorAll('#npQ .qrow')].map(r=>[+r.dataset.qi,r.dataset.id])")
    assert len(r) == 120 and all(q[i] == id for i, id in r)
    phone.check_ok()


def test_swipe_cover_and_pull_down(phone):
    phone.add(*ALL)
    phone.play_titles(["Song A", "Song B", "Song C"])
    phone.js("T.openNP(true)")
    phone.page.wait_for_timeout(600)
    b = phone.page.evaluate("(()=>{const r=document.getElementById('npArt').getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()")
    touch(phone, b[0] + 100, b[1], b[0] - 90, b[1] + 6)
    phone.page.wait_for_timeout(900)
    assert phone.title() == "Song B"
    touch(phone, b[0] - 100, b[1], b[0] + 90, b[1] + 6)
    phone.page.wait_for_timeout(900)
    assert phone.title() == "Song A"
    touch(phone, b[0], b[1], b[0] - 25, b[1], steps=10, ms=40)
    phone.page.wait_for_timeout(600)
    assert phone.title() == "Song A", "a tiny move must not skip"
    assert phone.page.evaluate("document.getElementById('npArt').style.transform") == ""
    phone.js("T.trackMenu(T.cur,'np')")
    phone.page.wait_for_timeout(500)
    settled(phone)
    s = phone.page.evaluate("(()=>{const r=document.getElementById('sheet').getBoundingClientRect();return[r.x+r.width/2,r.y+20]})()")
    touch(phone, s[0], s[1], s[0], s[1] + 200)
    phone.page.wait_for_timeout(500)
    assert not phone.page.evaluate("document.getElementById('sheet').classList.contains('open')")
    assert phone.js("return T.np"), "closing the menu must not close the player"
    touch(phone, b[0], b[1], b[0], b[1] + 260)
    phone.page.wait_for_timeout(500)
    assert not phone.js("return T.np")
    phone.check_ok()


def test_page_below_is_fresh_after_closing_the_player(phone):
    phone.add(*ALL)
    phone.play_titles(["Song A", "Song B"])
    phone.page.tap("#tHome")
    phone.page.tap("[data-lib=favs]")
    phone.js("T.openNP(true)")
    phone.page.wait_for_timeout(500)
    phone.page.tap("#npFav")
    phone.js("T.openNP(false)")
    phone.page.wait_for_timeout(500)
    assert phone.page.locator("#hBody .row:has-text('Song A')").count() == 1
    phone.page.tap("[data-lib=stats]")
    phone.page.wait_for_timeout(700)
    v = phone.page.evaluate("(()=>{const s=document.querySelector('.seg'),b=s.querySelector('.on').getBoundingClientRect(),q=s.getBoundingClientRect();return b.left>=q.left-1&&b.right<=q.right+1})()")
    assert v, "the chosen library tab should be scrolled into view"
    phone.check_ok()
