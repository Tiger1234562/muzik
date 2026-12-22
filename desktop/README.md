# Oynatıcı for Windows

Oynatıcı web uygulamasının Tauri (Rust + WebView2) ile Windows masaüstü sürümü. Electron yok: sistemdeki WebView2 kullanılır.

- Kurulum: Releases → `windows` → `Tide-Setup.exe`
- Derleme: `main` dalına her push'ta GitHub Actions (`.github/workflows/windows.yml`) Windows'ta derler ve sürümü yayınlar.
- Yerelde: `cd desktop && npm ci && npm run build` (Rust + Node gerekir).

Kısayollar: Boşluk çal/duraklat · ←/→ 5 sn · Shift+←/→ önceki/sonraki · L sözler · S karıştır · Ctrl+F ara · Esc kapat. Şarkıları pencereye sürükleyip bırakarak eklenebilir.
