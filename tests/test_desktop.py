"""Windows app with a fake Rust engine: the engine moves to the next song on its own,
the app has to follow it and always preload what planNext() says comes next."""


def test_engine_and_queue_agree(desktop):
    d = desktop
    assert d.js("return T.au.constructor.name") == "RustAudio"
    d.js("T.cfg.autoplay=false;const ids=['Song A','Song B','Song C'].map(t=>T.tracks.find(x=>x.title==t).id);T.playList(ids,ids[0],false)")
    seen = []
    for _ in range(40):
        d.page.wait_for_timeout(250)
        t = d.title()
        if not seen or seen[-1] != t:
            seen.append(t)
        assert d.js("return T.qOk()"), d.state()
        if t == "Song C":
            break
    assert seen == ["Song A", "Song B", "Song C"], seen
    # at the last song: turning on repeat-all must change what the engine preloads
    d.js("T.repeat=1")
    d.page.wait_for_timeout(600)
    pre = d.js("const c=window.__calls.filter(c=>c[0]=='player_preload').pop();return JSON.parse(c[1]).id")
    assert pre == d.js("const p=T.planNext(true);return T.queue[p.i]")
    d.wait_for("T.cur&&T.byId[T.cur].title=='Song A'", 6000, "engine wraps to the first song")
    d.check_ok()


def test_deleting_next_song_updates_engine(desktop):
    d = desktop
    d.js("T.cfg.autoplay=false;const ids=['Song A','Song B','Song C'].map(t=>T.tracks.find(x=>x.title==t).id);T.playList(ids,ids[0],false)")
    d.page.wait_for_timeout(700)
    b = d.js("return T.tracks.find(x=>x.title=='Song B').id")
    d.js(f"T.removeIds(['{b}'])")
    d.page.wait_for_timeout(700)
    pre = d.js("const c=window.__calls.filter(c=>c[0]=='player_preload').pop();return JSON.parse(c[1]).id")
    assert pre == d.js("return T.tracks.find(x=>x.title=='Song C').id"), "engine must not keep a deleted song lined up"
    d.check_ok()


def test_folder_songs_survive_restart(desktop):
    """Songs from the music folder have no stored copy: a restart must not mark them as lost."""
    d = desktop
    d.page.wait_for_timeout(1500)
    d.page.reload()
    d.page.wait_for_function("window.__T&&window.__T.tracks.length>=5", timeout=15000)
    d.page.wait_for_timeout(2500)
    assert d.js("return T.tracks.filter(t=>t.path&&t.lost).map(t=>t.title)") == []
    d.js("T.playList([T.tracks.find(x=>x.title=='Song B').id],null,false)")
    d.wait_for("T.cur&&T.byId[T.cur].title=='Song B'&&!T.au.paused", 6000, "folder song plays after restart")
    d.check_ok()
