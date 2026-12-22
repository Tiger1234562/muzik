// Tide for Windows: the Tide web app in a native window (system WebView2, no bundled Chromium),
// plus the native parts a web page can't do: music folders, tray, media keys, Discord presence.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod audio;

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::menu::{MenuBuilder, MenuItemBuilder};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};

const AUDIO_EXT: &[&str] = &["mp3", "m4a", "aac", "flac", "wav", "ogg", "opus", "aif", "aiff", "alac", "wma"];

// ---------------------------------------------------------------- music folders

#[derive(Serialize)]
struct FileStat {
    path: String,
    size: u64,
    mtime: u64,
}

#[derive(Serialize, Default)]
struct TagInfo {
    path: String,
    title: String,
    artist: String,
    album: String,
    album_artist: String,
    year: String,
    genre: String,
    track: u32,
    disc: u32,
    duration: f64,
    bitrate: u32,
    lyrics: String,
    has_cover: bool,
    ok: bool,
}

fn is_audio(p: &Path) -> bool {
    p.extension()
        .and_then(|e| e.to_str())
        .map(|e| AUDIO_EXT.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Every audio file under the folder (recursive), with size and modification time.
#[tauri::command]
async fn scan_folder(path: String) -> Result<Vec<FileStat>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let root = PathBuf::from(&path);
        if !root.is_dir() {
            return Err("missing".to_string());
        }
        let mut out = Vec::new();
        for e in walkdir::WalkDir::new(&root).follow_links(true).into_iter().filter_map(|e| e.ok()) {
            if !e.file_type().is_file() || !is_audio(e.path()) {
                continue;
            }
            let name = e.file_name().to_string_lossy();
            if name.starts_with("._") {
                continue;
            }
            if let Ok(m) = e.metadata() {
                let mtime = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
                out.push(FileStat { path: e.path().to_string_lossy().to_string(), size: m.len(), mtime });
            }
        }
        Ok(out)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn read_one(path: &str) -> TagInfo {
    use lofty::prelude::*;
    let mut info = TagInfo { path: path.to_string(), ..Default::default() };
    let Ok(file) = lofty::read_from_path(path) else { return info };
    let props = file.properties();
    info.duration = props.duration().as_secs_f64();
    info.bitrate = props.audio_bitrate().or(props.overall_bitrate()).unwrap_or(0);
    info.ok = true;
    if let Some(tag) = file.primary_tag().or_else(|| file.first_tag()) {
        let s = |k: &ItemKey| tag.get_string(k).unwrap_or("").trim().to_string();
        info.title = tag.title().map(|v| v.trim().to_string()).unwrap_or_default();
        info.artist = tag.artist().map(|v| v.trim().to_string()).unwrap_or_default();
        info.album = tag.album().map(|v| v.trim().to_string()).unwrap_or_default();
        info.genre = tag.genre().map(|v| v.trim().to_string()).unwrap_or_default();
        info.album_artist = s(&ItemKey::AlbumArtist);
        info.year = tag.year().map(|y| y.to_string()).unwrap_or_else(|| s(&ItemKey::RecordingDate).chars().take(4).collect());
        info.track = tag.track().unwrap_or(0);
        info.disc = tag.disk().unwrap_or(0);
        info.lyrics = s(&ItemKey::Lyrics);
        info.has_cover = !tag.pictures().is_empty();
    }
    if !info.has_cover {
        info.has_cover = file.tags().iter().any(|t| !t.pictures().is_empty());
    }
    info
}

/// Tags for a batch of files (title, artist, album, duration, lyrics...).
#[tauri::command]
async fn read_tags(paths: Vec<String>) -> Result<Vec<TagInfo>, String> {
    use rayon::prelude::*;
    tauri::async_runtime::spawn_blocking(move || paths.par_iter().map(|p| read_one(p)).collect())
        .await
        .map_err(|e| e.to_string())
}

fn cover_bytes(path: &str) -> Option<Vec<u8>> {
    use lofty::prelude::*;
    let file = lofty::read_from_path(path).ok()?;
    let tag = file.primary_tag().filter(|t| !t.pictures().is_empty()).or_else(|| file.tags().iter().find(|t| !t.pictures().is_empty()))?;
    let pics = tag.pictures();
    let pic = pics
        .iter()
        .find(|p| p.pic_type() == lofty::picture::PictureType::CoverFront)
        .or_else(|| pics.first())?;
    Some(pic.data().to_vec())
}

/// The embedded cover picture of a file as raw bytes (empty if there is none).
#[tauri::command]
async fn read_cover(path: String) -> tauri::ipc::Response {
    let data = tauri::async_runtime::spawn_blocking(move || cover_bytes(&path).unwrap_or_default())
        .await
        .unwrap_or_default();
    tauri::ipc::Response::new(data)
}

struct Watcher(Mutex<Option<notify::RecommendedWatcher>>);

/// Watch the music folders; the page gets a "folder-changed" event (debounced) when files change.
#[tauri::command]
fn watch_folders(app: AppHandle, state: State<Watcher>, paths: Vec<String>) -> Result<(), String> {
    use notify::{RecursiveMode, Watcher as _};
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    *guard = None;
    if paths.is_empty() {
        return Ok(());
    }
    let (tx, rx) = mpsc::channel::<()>();
    let mut w = notify::recommended_watcher(move |res: notify::Result<notify::Event>| {
        if let Ok(ev) = res {
            if ev.paths.iter().any(|p| is_audio(p) || p.extension().is_none()) {
                let _ = tx.send(());
            }
        }
    })
    .map_err(|e| e.to_string())?;
    for p in &paths {
        let _ = w.watch(Path::new(p), RecursiveMode::Recursive);
    }
    std::thread::spawn(move || {
        // wait until changes have been quiet for 2 seconds (copying many files fires many events)
        while rx.recv().is_ok() {
            while rx.recv_timeout(Duration::from_secs(2)).is_ok() {}
            let _ = app.emit("folder-changed", ());
        }
    });
    *guard = Some(w);
    Ok(())
}

// ---------------------------------------------------------------- tray / window

struct CloseToTray(AtomicBool);

#[tauri::command]
fn set_close_to_tray(state: State<CloseToTray>, on: bool) {
    state.0.store(on, Ordering::Relaxed);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

// ---------------------------------------------------------------- media keys / Windows media overlay

#[derive(Deserialize)]
struct MediaInfo {
    title: String,
    artist: String,
    album: String,
    duration: f64,
    position: f64,
    playing: bool,
    cover: Option<String>, // base64 JPEG/PNG
    path: Option<String>,  // music-folder file: cover is read from the file itself
}

#[cfg(windows)]
struct Media(Mutex<Option<souvlaki::MediaControls>>);
#[cfg(not(windows))]
struct Media(Mutex<Option<()>>);

fn b64_decode(s: &str) -> Vec<u8> {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut map = [255u8; 256];
    for (i, c) in T.iter().enumerate() {
        map[*c as usize] = i as u8;
    }
    let mut out = Vec::with_capacity(s.len() * 3 / 4);
    let (mut buf, mut bits) = (0u32, 0u32);
    for c in s.bytes() {
        let v = map[c as usize];
        if v == 255 {
            continue;
        }
        buf = (buf << 6) | v as u32;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((buf >> bits) as u8);
        }
    }
    out
}

/// Updates the Windows media overlay (title, artist, cover, play state). Returns the cover file path.
#[tauri::command]
fn set_media(app: AppHandle, state: State<Media>, info: MediaInfo) -> Option<String> {
    let cover_path = {
        let bytes = if let Some(c) = &info.cover {
            Some(b64_decode(c))
        } else {
            info.path.as_deref().and_then(cover_bytes)
        };
        bytes.filter(|b| !b.is_empty()).and_then(|b| {
            let dir = app.path().app_cache_dir().ok()?;
            let _ = std::fs::create_dir_all(&dir);
            let f = dir.join(format!("cover-{}.jpg", SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_millis() % 4));
            std::fs::write(&f, b).ok()?;
            Some(f.to_string_lossy().to_string())
        })
    };
    #[cfg(windows)]
    {
        use souvlaki::{MediaMetadata, MediaPlayback, MediaPosition};
        if let Ok(mut g) = state.0.lock() {
            if let Some(mc) = g.as_mut() {
                let url = cover_path.as_ref().map(|p| format!("file:///{}", p.replace('\\', "/")));
                let _ = mc.set_metadata(MediaMetadata {
                    title: Some(&info.title),
                    artist: Some(&info.artist),
                    album: Some(&info.album),
                    cover_url: url.as_deref(),
                    duration: if info.duration > 0.0 { Some(Duration::from_secs_f64(info.duration)) } else { None },
                });
                let pos = Some(MediaPosition(Duration::from_secs_f64(info.position.max(0.0))));
                let _ = mc.set_playback(if info.playing { MediaPlayback::Playing { progress: pos } } else { MediaPlayback::Paused { progress: pos } });
            }
        }
    }
    #[cfg(not(windows))]
    let _ = (&state, &info.playing, &info.position, &info.duration, &info.title, &info.artist, &info.album);
    cover_path
}

#[cfg(windows)]
fn setup_media(app: &tauri::App) {
    use souvlaki::{MediaControlEvent, MediaControls, PlatformConfig};
    let Some(w) = app.get_webview_window("main") else { return };
    let Ok(hwnd) = w.hwnd() else { return };
    let cfg = PlatformConfig { display_name: "Oynatıcı", dbus_name: "tide", hwnd: Some(hwnd.0 as *mut std::ffi::c_void) };
    let Ok(mut mc) = MediaControls::new(cfg) else { return };
    let handle = app.handle().clone();
    let _ = mc.attach(move |ev: MediaControlEvent| {
        let cmd = match ev {
            MediaControlEvent::Play => "play",
            MediaControlEvent::Pause => "pause",
            MediaControlEvent::Toggle => "toggle",
            MediaControlEvent::Next => "next",
            MediaControlEvent::Previous => "prev",
            MediaControlEvent::Stop => "pause",
            _ => return,
        };
        let _ = handle.emit("media-key", cmd);
    });
    if let Ok(mut g) = app.state::<Media>().0.lock() {
        *g = Some(mc);
    }
}

// ---------------------------------------------------------------- Discord "listening to"

#[derive(Deserialize)]
struct Presence {
    client_id: String,
    title: String,
    artist: String,
    album: String,
    image: String,
    start: i64,
    end: i64,
    playing: bool,
}

struct Discord(Mutex<Option<mpsc::Sender<Option<Presence>>>>, Arc<Mutex<String>>);

// Discord rejects strings shorter than 2 or longer than 128 characters (and then shows nothing at all)
fn dstr(s: &str, fallback: &str) -> String {
    let t = s.trim();
    let t = if t.is_empty() { fallback } else { t }; // a 1-letter title is padded, an empty one replaced
    let mut o: String = t.chars().take(128).collect();
    while o.chars().count() < 2 {
        o.push(' ');
    }
    o
}

// Discord answers every command; an answer with "evt":"ERROR" says why the status was not shown
fn discord_reply(c: &mut discord_rich_presence::DiscordIpcClient) -> Result<(), String> {
    use discord_rich_presence::DiscordIpc;
    match c.recv() {
        Ok((_, v)) => {
            if v.get("evt").and_then(|e| e.as_str()) == Some("ERROR") {
                let m = v.pointer("/data/message").and_then(|m| m.as_str()).unwrap_or("bilinmeyen hata");
                Err(format!("Discord reddetti: {m}"))
            } else {
                Ok(())
            }
        }
        Err(_) => Err("Discord bağlantıyı kapattı (Application ID yanlış olabilir)".into()),
    }
}

fn discord_thread(rx: mpsc::Receiver<Option<Presence>>, status: Arc<Mutex<String>>) {
    use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
    let set = |m: &str| {
        if let Ok(mut g) = status.lock() {
            *g = m.to_string();
        }
    };
    let mut client: Option<(String, DiscordIpcClient)> = None;
    let mut last: Option<Presence> = None;
    loop {
        // a new update, or every 15 s a retry when Discord was not reachable (e.g. started after Tide)
        match rx.recv_timeout(Duration::from_secs(15)) {
            Ok(mut msg) => {
                while let Ok(m) = rx.try_recv() {
                    msg = m; // only the latest update matters
                }
                last = msg;
            }
            Err(mpsc::RecvTimeoutError::Timeout) => {
                if client.is_some() || !last.as_ref().map(|p| p.playing).unwrap_or(false) {
                    continue;
                }
            }
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
        }
        let Some(p) = last.as_ref() else {
            if let Some((_, c)) = client.as_mut() {
                let _ = c.clear_activity();
                let _ = discord_reply(c);
            }
            set("kapalı");
            continue;
        };
        if client.as_ref().map(|(id, _)| id != &p.client_id).unwrap_or(true) {
            if let Some((_, mut c)) = client.take() {
                let _ = c.close();
            }
            match DiscordIpcClient::new(&p.client_id) {
                Ok(mut c) => {
                    if c.connect().is_ok() {
                        client = Some((p.client_id.clone(), c));
                    } else {
                        set("Discord bulunamadı: Discord masaüstü uygulaması açık mı?");
                    }
                }
                Err(_) => set("Application ID geçersiz"),
            }
        }
        let Some((_, c)) = client.as_mut() else { continue };
        let res = if !p.playing {
            if c.clear_activity().is_err() {
                Err("bağlantı koptu".to_string())
            } else {
                discord_reply(c)
            }
        } else {
            let details = dstr(&p.title, "Bilinmeyen şarkı");
            let state = dstr(&p.artist, "Oynatıcı");
            // no album (or the same as the title): leave the line out instead of repeating the title
            let large = dstr(&p.album, "");
            let mut assets = activity::Assets::new();
            if !p.album.trim().is_empty() {
                assets = assets.large_text(&large);
            }
            if p.image.starts_with("https://") && p.image.len() <= 256 {
                assets = assets.large_image(&p.image);
            }
            let mut act = activity::Activity::new()
                .activity_type(activity::ActivityType::Listening)
                .details(&details)
                .state(&state)
                .assets(assets);
            if p.start > 0 && p.end > p.start {
                act = act.timestamps(activity::Timestamps::new().start(p.start).end(p.end));
            }
            if c.set_activity(act).is_err() {
                Err("bağlantı koptu".to_string())
            } else {
                discord_reply(c)
            }
        };
        match res {
            Ok(()) => set(if p.playing { "bağlı · profilinde görünüyor" } else { "bağlı · duraklatıldı" }),
            Err(e) => {
                set(&e);
                if let Some((_, mut c)) = client.take() {
                    let _ = c.close(); // reconnect on the next update or retry
                }
            }
        }
    }
}

#[tauri::command]
fn set_presence(state: State<Discord>, presence: Option<Presence>) {
    let mut g = match state.0.lock() {
        Ok(g) => g,
        Err(_) => return,
    };
    if g.is_none() {
        let (tx, rx) = mpsc::channel();
        let st = state.1.clone();
        std::thread::spawn(move || discord_thread(rx, st));
        *g = Some(tx);
    }
    if let Some(tx) = g.as_ref() {
        let _ = tx.send(presence);
    }
}

#[tauri::command]
fn discord_status(state: State<Discord>) -> String {
    state.1.lock().map(|g| g.clone()).unwrap_or_default()
}

// ---------------------------------------------------------------- native audio engine

fn hdr<'a>(req: &'a tauri::ipc::Request, k: &str) -> &'a str {
    req.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("")
}

fn raw_body(req: &tauri::ipc::Request) -> Vec<u8> {
    match req.body() {
        tauri::ipc::InvokeBody::Raw(b) => b.clone(),
        _ => Vec::new(),
    }
}

#[tauri::command]
fn player_load(eng: State<audio::Engine>, id: String, path: String, start: f64, play: bool, follow: bool, gain: f32, dur: f64) {
    eng.send(audio::Cmd::Load { req: audio::TrackReq { id, input: audio::Input::Path(path), gain_db: gain, dur_hint: dur }, start, play, follow });
}

#[tauri::command]
fn player_load_bytes(eng: State<audio::Engine>, request: tauri::ipc::Request) {
    let id = hdr(&request, "x-id").to_string();
    let ext = hdr(&request, "x-ext").to_string();
    let start = hdr(&request, "x-start").parse().unwrap_or(0.0);
    let play = hdr(&request, "x-play") == "1";
    let follow = hdr(&request, "x-follow") == "1";
    let gain = hdr(&request, "x-gain").parse().unwrap_or(0.0);
    let dur = hdr(&request, "x-dur").parse().unwrap_or(0.0);
    let body = raw_body(&request);
    eng.send(audio::Cmd::Load { req: audio::TrackReq { id, input: audio::Input::Bytes(body, ext), gain_db: gain, dur_hint: dur }, start, play, follow });
}

#[tauri::command]
fn player_preload(eng: State<audio::Engine>, id: Option<String>, path: Option<String>, gain: f32, dur: f64) {
    match (id, path) {
        (Some(id), Some(path)) => eng.send(audio::Cmd::Preload(Some(audio::TrackReq { id, input: audio::Input::Path(path), gain_db: gain, dur_hint: dur }))),
        _ => eng.send(audio::Cmd::Preload(None)),
    }
}

#[tauri::command]
fn player_preload_bytes(eng: State<audio::Engine>, request: tauri::ipc::Request) {
    let id = hdr(&request, "x-id").to_string();
    let ext = hdr(&request, "x-ext").to_string();
    let gain = hdr(&request, "x-gain").parse().unwrap_or(0.0);
    let dur = hdr(&request, "x-dur").parse().unwrap_or(0.0);
    let body = raw_body(&request);
    eng.send(audio::Cmd::Preload(Some(audio::TrackReq { id, input: audio::Input::Bytes(body, ext), gain_db: gain, dur_hint: dur })));
}

#[tauri::command]
fn player_ctl(eng: State<audio::Engine>, cmd: String, value: Option<f64>) {
    let v = value.unwrap_or(0.0);
    match cmd.as_str() {
        "play" => eng.send(audio::Cmd::Play),
        "pause" => eng.send(audio::Cmd::Pause),
        "seek" => eng.send(audio::Cmd::Seek(v)),
        "volume" => eng.set_volume(v as f32),
        "xfade" => eng.send(audio::Cmd::Xfade(v as f32)),
        "tick" => eng.send(audio::Cmd::Tick(v as u64)),
        _ => {}
    }
}

#[tauri::command]
fn player_gain(eng: State<audio::Engine>, id: String, db: f32) {
    eng.send(audio::Cmd::Gain { id, db });
}

#[tauri::command]
fn player_eq(eng: State<audio::Engine>, on: bool, gains: Vec<f32>, preamp: f32) {
    eng.send(audio::Cmd::Eq { on, gains, preamp_db: preamp });
}

/// Waveform, visualizer bands and loudness for a file in a music folder.
#[tauri::command]
async fn analyze_file(path: String) -> Result<audio::Analysis, String> {
    tauri::async_runtime::spawn_blocking(move || audio::analyze(audio::Input::Path(path))).await.map_err(|e| e.to_string())?
}

/// Same for an imported song (bytes sent from the page).
#[tauri::command]
async fn analyze_bytes(request: tauri::ipc::Request<'_>) -> Result<audio::Analysis, String> {
    let ext = hdr(&request, "x-ext").to_string();
    let body = raw_body(&request);
    tauri::async_runtime::spawn_blocking(move || audio::analyze(audio::Input::Bytes(body, ext))).await.map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------- write tags into files

#[derive(Deserialize)]
struct NewTags {
    title: Option<String>,
    artist: Option<String>,
    album: Option<String>,
    album_artist: Option<String>,
    year: Option<String>,
    genre: Option<String>,
    track: Option<u32>,
    disc: Option<u32>,
    cover: Option<String>, // base64 JPEG
}

/// Saves the song info (and cover) into the file itself. Returns the new size and modification time.
#[tauri::command]
async fn write_tags(path: String, tags: NewTags) -> Result<FileStat, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use lofty::config::WriteOptions;
        use lofty::picture::{MimeType, Picture, PictureType};
        use lofty::prelude::*;
        use lofty::tag::Tag;
        let mut file = lofty::read_from_path(&path).map_err(|e| e.to_string())?;
        if file.primary_tag().is_none() {
            let tt = file.primary_tag_type();
            file.insert_tag(Tag::new(tt));
        }
        let tag = file.primary_tag_mut().ok_or("no tag")?;
        let set = |tag: &mut Tag, k: ItemKey, v: &Option<String>| {
            if let Some(v) = v {
                if v.trim().is_empty() {
                    tag.remove_key(&k);
                } else {
                    tag.insert_text(k, v.trim().to_string());
                }
            }
        };
        set(tag, ItemKey::TrackTitle, &tags.title);
        set(tag, ItemKey::TrackArtist, &tags.artist);
        set(tag, ItemKey::AlbumTitle, &tags.album);
        set(tag, ItemKey::AlbumArtist, &tags.album_artist);
        set(tag, ItemKey::Genre, &tags.genre);
        if let Some(y) = &tags.year {
            set(tag, ItemKey::Year, &Some(y.clone()));
            set(tag, ItemKey::RecordingDate, &Some(y.clone()));
        }
        if let Some(n) = tags.track.filter(|n| *n > 0) {
            tag.set_track(n);
        }
        if let Some(n) = tags.disc.filter(|n| *n > 0) {
            tag.set_disk(n);
        }
        if let Some(c) = &tags.cover {
            let data = b64_decode(c);
            if !data.is_empty() {
                tag.remove_picture_type(PictureType::CoverFront);
                tag.push_picture(Picture::new_unchecked(PictureType::CoverFront, Some(MimeType::Jpeg), None, data));
            }
        }
        file.save_to_path(&path, WriteOptions::default()).map_err(|e| e.to_string())?;
        let m = std::fs::metadata(&path).map_err(|e| e.to_string())?;
        let mtime = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map(|d| d.as_millis() as u64).unwrap_or(0);
        Ok(FileStat { path: path.clone(), size: m.len(), mtime })
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---------------------------------------------------------------- self update

/// Downloads the new installer, runs it (passive mode) once Tide has closed, then starts Tide again.
#[tauri::command]
async fn install_update(app: AppHandle, url: String) -> Result<(), String> {
    let app2 = app.clone();
    let file = tauri::async_runtime::spawn_blocking(move || -> Result<PathBuf, String> {
        use std::io::{Read, Write};
        let resp = ureq::get(&url).call().map_err(|e| e.to_string())?;
        let total: u64 = resp.header("Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
        let dir = std::env::temp_dir().join("tide-update");
        let _ = std::fs::create_dir_all(&dir);
        let path = dir.join("Tide-Setup.exe");
        let mut out = std::fs::File::create(&path).map_err(|e| e.to_string())?;
        let mut rd = resp.into_reader();
        let mut buf = vec![0u8; 64 * 1024];
        let (mut got, mut last) = (0u64, 0u64);
        loop {
            let n = rd.read(&mut buf).map_err(|e| e.to_string())?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            got += n as u64;
            if total > 0 && got * 100 / total != last {
                last = got * 100 / total;
                let _ = app2.emit("upd", last);
            }
        }
        if got < 100_000 {
            return Err("download too small".into());
        }
        Ok(path)
    })
    .await
    .map_err(|e| e.to_string())??;
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        let script = format!(
            "timeout /t 2 /nobreak >nul & start \"\" /wait \"{}\" /P & start \"\" \"{}\"",
            file.display(),
            exe.display()
        );
        // raw_arg: Rust's normal quoting turns "" into \"\" which cmd.exe can't read ("Die Datei \\ wurde nicht gefunden")
        std::process::Command::new("cmd").raw_arg(format!("/C \"{}\"", script)).creation_flags(0x08000000).spawn().map_err(|e| e.to_string())?;
        app.exit(0);
    }
    #[cfg(not(windows))]
    let _ = (file, app);
    Ok(())
}

// ---------------------------------------------------------------- background sleep (WebView2 memory)

#[tauri::command]
fn set_low_memory(app: AppHandle, on: bool) {
    #[cfg(windows)]
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.with_webview(move |pw| unsafe {
            use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL};
            use windows_core::Interface;
            if let Ok(core) = pw.controller().CoreWebView2() {
                if let Ok(c19) = core.cast::<ICoreWebView2_19>() {
                    let _ = c19.SetMemoryUsageTargetLevel(if on { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
                }
            }
        });
    }
    #[cfg(not(windows))]
    let _ = (app, on);
}

// ---------------------------------------------------------------- app

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Watcher(Mutex::new(None)))
        .manage(CloseToTray(AtomicBool::new(true)))
        .manage(Media(Mutex::new(None)))
        .manage(Discord(Mutex::new(None), Arc::new(Mutex::new(String::new()))))
        .invoke_handler(tauri::generate_handler![
            scan_folder,
            read_tags,
            read_cover,
            watch_folders,
            set_close_to_tray,
            quit_app,
            set_media,
            set_presence,
            discord_status,
            player_load,
            player_load_bytes,
            player_preload,
            player_preload_bytes,
            player_ctl,
            player_gain,
            player_eq,
            analyze_file,
            analyze_bytes,
            write_tags,
            install_update,
            set_low_memory
        ])
        .setup(|app| {
            let h = app.handle().clone();
            app.manage(audio::Engine::start(move |ev| {
                let _ = h.emit("pl", ev);
            }));
            let toggle = MenuItemBuilder::with_id("toggle", "Çal / Duraklat").build(app)?;
            let next = MenuItemBuilder::with_id("next", "Sonraki").build(app)?;
            let prev = MenuItemBuilder::with_id("prev", "Önceki").build(app)?;
            let show = MenuItemBuilder::with_id("show", "Oynatıcı'yı göster").build(app)?;
            let mini = MenuItemBuilder::with_id("mini", "Mini oynatıcı").build(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Çıkış").build(app)?;
            let menu = MenuBuilder::new(app).items(&[&toggle, &prev, &next]).separator().items(&[&show, &mini]).separator().item(&quit).build()?;
            let mut tray = TrayIconBuilder::with_id("tide").tooltip("Oynatıcı").menu(&menu).show_menu_on_left_click(false);
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.on_menu_event(|app, ev| match ev.id().as_ref() {
                "quit" => app.exit(0),
                "show" => show_main(app),
                "mini" => {
                    show_main(app);
                    let _ = app.emit("tray", "mini");
                }
                other => {
                    let _ = app.emit("tray", other.to_string());
                }
            })
            .on_tray_icon_event(|tray, ev| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                    let app = tray.app_handle();
                    if let Some(w) = app.get_webview_window("main") {
                        if w.is_visible().unwrap_or(false) && !w.is_minimized().unwrap_or(false) {
                            let _ = w.hide();
                        } else {
                            show_main(app);
                        }
                    }
                }
            })
            .build(app)?;
            #[cfg(windows)]
            setup_media(app);
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" && window.app_handle().state::<CloseToTray>().0.load(Ordering::Relaxed) {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("Oynatıcı başlatılamadı");
}

#[cfg(all(test, unix))]
mod discord_tests {
    use super::*;
    use std::io::{Read, Write};
    use std::os::unix::net::UnixListener;

    fn read_msg(s: &mut std::os::unix::net::UnixStream) -> Option<serde_json::Value> {
        let mut h = [0u8; 8];
        s.read_exact(&mut h).ok()?;
        let n = u32::from_le_bytes([h[4], h[5], h[6], h[7]]) as usize;
        let mut b = vec![0u8; n];
        s.read_exact(&mut b).ok()?;
        serde_json::from_slice(&b).ok()
    }
    fn write_msg(s: &mut std::os::unix::net::UnixStream, v: serde_json::Value) {
        let b = v.to_string();
        let mut h = 1u32.to_le_bytes().to_vec();
        h.extend((b.len() as u32).to_le_bytes());
        let _ = s.write_all(&h);
        let _ = s.write_all(b.as_bytes());
    }
    fn wait(st: &Arc<Mutex<String>>, want: &str) -> String {
        for _ in 0..100 {
            let s = st.lock().unwrap().clone();
            if s.contains(want) {
                return s;
            }
            std::thread::sleep(Duration::from_millis(30));
        }
        st.lock().unwrap().clone()
    }

    #[test]
    fn presence_status_and_limits() {
        let dir = std::env::temp_dir().join(format!("tide-dc-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::env::set_var("XDG_RUNTIME_DIR", &dir);
        let st = Arc::new(Mutex::new(String::new()));
        let (tx, rx) = mpsc::channel();
        let s2 = st.clone();
        std::thread::spawn(move || discord_thread(rx, s2));
        let p = |album: &str| Presence { client_id: "123456789012345678".into(), title: "A".into(), artist: "".into(), album: album.into(), image: "https://x.y/c.png".into(), start: 100, end: 300, playing: true };
        // Discord not running
        tx.send(Some(p(""))).unwrap();
        assert!(wait(&st, "bulunamadı").contains("bulunamadı"));
        // fake Discord: accepts the handshake, records activities, rejects when told to
        let sock = dir.join("discord-ipc-0");
        let _ = std::fs::remove_file(&sock);
        let l = UnixListener::bind(&sock).unwrap();
        let seen = Arc::new(Mutex::new(Vec::<serde_json::Value>::new()));
        let seen2 = seen.clone();
        std::thread::spawn(move || {
            for c in l.incoming() {
                let mut c = c.unwrap();
                let seen = seen2.clone();
                std::thread::spawn(move || {
                    read_msg(&mut c);
                    write_msg(&mut c, serde_json::json!({"cmd":"DISPATCH","evt":"READY"}));
                    while let Some(m) = read_msg(&mut c) {
                        let bad = m.pointer("/args/activity/details").and_then(|d| d.as_str()) == Some("reject me");
                        seen.lock().unwrap().push(m);
                        write_msg(&mut c, if bad { serde_json::json!({"evt":"ERROR","data":{"message":"child \"details\" fails"}}) } else { serde_json::json!({"evt":null}) });
                    }
                });
            }
        });
        tx.send(Some(p(""))).unwrap();
        assert!(wait(&st, "görünüyor").contains("görünüyor"), "{}", st.lock().unwrap());
        let a = seen.lock().unwrap().last().unwrap()["args"]["activity"].clone();
        assert_eq!(a["details"], "A ");
        assert_eq!(a["state"], "Oynatıcı");
        assert!(a["assets"].get("large_text").is_none(), "no album → no repeated line");
        assert_eq!(a["type"], 2);
        let mut bad = p("Album");
        bad.title = "reject me".into();
        tx.send(Some(bad)).unwrap();
        assert!(wait(&st, "reddetti").contains("reddetti"));
        // reconnects after the error
        tx.send(Some(p("Album"))).unwrap();
        assert!(wait(&st, "görünüyor").contains("görünüyor"));
        assert_eq!(seen.lock().unwrap().last().unwrap()["args"]["activity"]["assets"]["large_text"], "Album");
        let mut paused = p("Album");
        paused.playing = false;
        tx.send(Some(paused)).unwrap();
        assert!(wait(&st, "duraklatıldı").contains("duraklatıldı"));
    }
}
