# Tide tests

Run automatically on every push (GitHub Actions → "Tests").

Local run:

```
pip install pytest playwright && python -m playwright install chromium
tests/make_media.sh        # needs ffmpeg, makes small test songs
python -m pytest tests
```

- `test_phone.py` — iPhone 14 Pro Max (430×932, safe areas 59/34, landscape 59/59/21): import and tags,
  notch/home-indicator overlap, queue consistency, end of queue and repeat modes, seeking to the end,
  very short songs, deleting the playing song, surviving a reload, random tapping.
- `test_backup.py` — full backup (.zip with the songs): valid zip, parts in any order, merging, broken files.
- `test_robust.py` — dropped database connection, full storage, bad network, broken files, renamed albums.
- `test_desktop.py` — Windows layout with a fake Rust engine (`fake_engine.js`): the engine and the
  queue always agree on what plays next.

The tests use a test build (`node build.mjs --test`) that exposes the app's internals as `window.__T`
(`hook.js`). They run in Chromium, so they don't replace a quick check on the real phone.
