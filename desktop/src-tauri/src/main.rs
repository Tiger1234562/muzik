// Tide for Windows: the Tide web app in a native window (system WebView2, no bundled Chromium).
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("Tide başlatılamadı");
}
