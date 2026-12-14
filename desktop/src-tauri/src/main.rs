// Tide for Windows: the Tide web app in a native window (system WebView2, no bundled Chromium),
// plus the native parts a web page can't do: music folders, tray, media keys, Discord presence.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::sync::Mutex;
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
    tauri::async_runtime::spawn_blocking(move || paths.iter().map(|p| read_one(p)).collect())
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
    let cfg = PlatformConfig { display_name: "Tide", dbus_name: "tide", hwnd: Some(hwnd.0 as *mut std::ffi::c_void) };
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

struct Discord(Mutex<Option<mpsc::Sender<Option<Presence>>>>);

fn discord_thread(rx: mpsc::Receiver<Option<Presence>>) {
    use discord_rich_presence::{activity, DiscordIpc, DiscordIpcClient};
    let mut client: Option<(String, DiscordIpcClient)> = None;
    while let Ok(msg) = rx.recv() {
        // only the latest update matters
        let mut msg = msg;
        while let Ok(m) = rx.try_recv() {
            msg = m;
        }
        let Some(p) = msg else {
            if let Some((_, c)) = client.as_mut() {
                let _ = c.clear_activity();
            }
            continue;
        };
        if client.as_ref().map(|(id, _)| id != &p.client_id).unwrap_or(true) {
            if let Some((_, mut c)) = client.take() {
                let _ = c.close();
            }
            if let Ok(mut c) = DiscordIpcClient::new(&p.client_id) {
                if c.connect().is_ok() {
                    client = Some((p.client_id.clone(), c));
                }
            }
        }
        let Some((_, c)) = client.as_mut() else { continue };
        if !p.playing {
            if c.clear_activity().is_err() {
                client = None;
            }
            continue;
        }
        let details = if p.title.chars().count() < 2 { format!("{}  ", p.title) } else { p.title.clone() };
        let state = format!("{}", if p.artist.is_empty() { "Tide" } else { &p.artist });
        let assets = activity::Assets::new().large_image(&p.image).large_text(&p.album);
        let mut act = activity::Activity::new()
            .activity_type(activity::ActivityType::Listening)
            .details(&details)
            .state(&state)
            .assets(assets);
        if p.start > 0 && p.end > p.start {
            act = act.timestamps(activity::Timestamps::new().start(p.start).end(p.end));
        }
        if c.set_activity(act).is_err() {
            client = None; // Discord closed: reconnect on the next update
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
        std::thread::spawn(move || discord_thread(rx));
        *g = Some(tx);
    }
    if let Some(tx) = g.as_ref() {
        let _ = tx.send(presence);
    }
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
        .manage(Discord(Mutex::new(None)))
        .invoke_handler(tauri::generate_handler![
            scan_folder,
            read_tags,
            read_cover,
            watch_folders,
            set_close_to_tray,
            quit_app,
            set_media,
            set_presence
        ])
        .setup(|app| {
            let toggle = MenuItemBuilder::with_id("toggle", "Çal / Duraklat").build(app)?;
            let next = MenuItemBuilder::with_id("next", "Sonraki").build(app)?;
            let prev = MenuItemBuilder::with_id("prev", "Önceki").build(app)?;
            let show = MenuItemBuilder::with_id("show", "Tide'ı göster").build(app)?;
            let mini = MenuItemBuilder::with_id("mini", "Mini oynatıcı").build(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Çıkış").build(app)?;
            let menu = MenuBuilder::new(app).items(&[&toggle, &prev, &next]).separator().items(&[&show, &mini]).separator().item(&quit).build()?;
            let mut tray = TrayIconBuilder::with_id("tide").tooltip("Tide").menu(&menu).show_menu_on_left_click(false);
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
        .expect("Tide başlatılamadı");
}
