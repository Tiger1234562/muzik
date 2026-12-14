// Copies the Tide web app (repo root) into desktop/dist so Tauri can bundle it.
import { mkdirSync, rmSync, copyFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), root = join(here, ".."), dist = join(here, "dist");
const files = ["index.html", "manifest.webmanifest", "jsmediatags.min.js", "font-latin.woff2", "font-latin-ext.woff2", "icon-180.png", "icon-192.png", "icon-512.png"];
rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
for (const f of files) {
  if (!existsSync(join(root, f))) { console.error("missing " + f); process.exit(1); }
  copyFileSync(join(root, f), join(dist, f));
}
console.log("web app copied to desktop/dist (" + files.length + " files)");
