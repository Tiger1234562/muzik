# Tide

Local-files music player: iPhone home-screen web app (https://tiger1234562.github.io/muzik/) and a Windows app (`desktop/`, Tauri + Rust).

## Editing

The app is one file (`index.html`), built from `src/`:

- `src/index.html` — page skeleton, with `@@include` lines
- `src/css/*.css` — styles, `src/js/*.js` — app code (one shared scope, files are joined in order)
- `src/js/38-queue.js` — the play queue: the only place that decides what plays next

After a change: `node build.mjs` (writes `index.html`; also checks the script parses).
Before a release bump `VERSION` in `sw.js`.

Tests: see `tests/README.md` (they run on every push).
