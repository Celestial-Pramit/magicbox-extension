# MagicBox — SRS v1.2 (v1.0.0 Public Release)

Status: shipped v1.0.0 (`https://github.com/Celestial-Pramit/magicbox-extension`). Where this file and any other doc disagree, this file and `docs/DESIGN.md` win.
Author: Pramit Datta (`@Celestial-Pramit` · Celestial Orion) · Updated: 2026-12-04.

---

## 1. Purpose and scope

**Problem:** the bookmarks bar is overloaded; short-lived things (a password needed 20 minutes later, a status draft, a todo plan, tonight's YouTube playlist) have no good home.

**Product:** a side panel in the owner's own Chromium browser. Drop, paste or type anything. It is auto-typed, filed into a local folder as plain files, searchable, and can self-destruct. Google Drive copy is optional per item.

**In scope:** capture, local storage, organization, search, expiry, copy/open, optional Drive copy, tactile daylight animated UI.
**Non-goals (do not build):** Chrome Web Store paid accounts, backend servers, cross-device sync service, encryption, collections/folders management UI, AI features, dashboards, command palette, drag-to-recategorize. See `DECISIONS.md`.

**Security stance:** own PC, owner accepts plaintext. Temp is *convenience storage, not a password manager*. It is masked on screen only. Do not add encryption.

## 2. Principles

1. No backend, no daemon, no build step, no npm dependencies. Plain ES modules.
2. Disk is the source of truth. Item files are human-readable and usable without the extension.
3. Capture takes < 2 s and never loses data (idempotent pipeline, §7).
4. Simplest design that meets the requirement wins.

## 3. Key technical decisions

| ID | Decision | Reason |
|---|---|---|
| D1 | Manifest V3, Chromium ≥ 122 (Chrome or Edge, owner's daily browser is primary) | Side panel + persistent folder permission |
| D2 | **Side panel** is the main UI | Popup closes during drags; panel stays open and accepts drops |
| D3 | **File System Access API**; root folder handle stored in IndexedDB | Only way to write to a user-chosen folder without a native helper |
| D4 | Folder I/O only in extension documents (side panel; offscreen document from Phase 2). Service worker never touches the folder | Worker cannot request permission; documents can |
| D5 | **One capture queue in IndexedDB** (holds text and Blobs). `chrome.storage.local` only for settings and tiny flags | `chrome.storage` is JSON-only; IndexedDB stores Blobs natively |
| D6 | **Working index lives in IndexedDB**; there is no `index.json` on disk. Disk files are truth; "Rebuild index" rescans them | Instant panel start, works while folder is disconnected, no big file rewritten on each save |
| D7 | Text-like items = Markdown + frontmatter (one JSON value per key). Binary items = original file + entry in `_meta/binary-meta.json` | Readable, robust parser, recoverable metadata |
| D8 | Drive = copy into a second folder the owner picks inside **Google Drive for desktop**. No OAuth, no API | Zero cloud setup |
| D9 | Writes use `createWritable()` (atomic via browser swap file). Deletes go to `_meta/trash/` with id-prefixed names | Native atomicity, no collisions |

**Folder permission lifecycle:** at onboarding show the tip *"When Chromium asks, choose **Allow on every visit**."* Keep `offscreen/offscreen.html` open for the browser session once connected so side-panel closes across websites do not drop session grants. On panel open call `queryPermission`: if `'prompt'` with `queue === 0`, keep the UI calm without a blocking banner and display a clickable `<folder> · Sync` pill in the footer while `maybeAutoReconnect()` grants permission seamlessly inside Save / Card Action / Rescan click gestures. Only show the speech-bubble **Vault paused / Reconnect** banner when `queue > 0`. While disconnected, captures queue safely in IndexedDB.

## 4. Architecture: who runs what

```
 Drag/Drop · Paste · Type          Right-click · Alt+Shift+S
          │                                  │
          ▼                                  ▼
   SIDE PANEL (document) ◄── messages ── SERVICE WORKER (no folder access)
   UI · classify · writer ·              context menus, commands, alarms,
   folder picker/permission              badge, title/image fetch, routing
          │                                  │ enqueue only
          ▼                                  ▼
      core/writer.js  ── flush ──►  IndexedDB: queue · index · handles
          │                                  ▲
          ▼                                  │ (Phase 2)
   LOCAL FOLDER  MagicBox/         OFFSCREEN DOCUMENT: same writer, runs
          │                        flush · expiry purge · clipboard clear
          ▼ (Phase 3, optional)    while the panel is closed
   DRIVE FOLDER (Drive for desktop)
```

- **Side panel:** all UI; folder picker and permission requests; runs the writer whenever open.
- **Service worker:** `commands`, `contextMenus`, `alarms`, badge, `runtime.onStartup`, title/image `fetch`. It only **enqueues** captures into IndexedDB and messages the panel/offscreen to flush. It never calls File System Access APIs.
- **Offscreen document (Phase 2):** hidden extension page that imports the same `core/writer.js`; flushes the queue, purges expired items, verifies/clears clipboard. Rules: only one offscreen document may exist (guard creation with `chrome.runtime.getContexts` + a shared in-flight promise); every request has a 30 s timeout; if folder permission is not `granted` it does nothing and the badge shows the pending count. **Fallback if offscreen proves unreliable:** flush and purge at panel open and browser startup only (expiry is still authoritative, §8.4).
- **Single flusher:** all flush/purge work runs inside `navigator.locks.request('magicbox-flush', …)` so two contexts never write at once. Inside a context, all disk writes are serialized through one promise chain.

## 5. Data on disk

### 5.1 Layout (folders created lazily on first use)

```
MagicBox/
├─ Links/     2026-11/   2026-11-28_2314_react-docs.md       (link, tabset)
├─ Notes/     2026-11/
├─ Todos/     2026-11/
├─ Playlists/ 2026-11/
├─ Temp/                 2026-11-28_2314_temp-a1b2c3.md      (flat, never named from content)
├─ Files/     2026-11/   <original filename>
├─ Images/    2026-11/   <original or generated filename>
└─ _meta/
   ├─ binary-meta.json    metadata for Files/ and Images/ items
   ├─ trash.json          trash records
   └─ trash/              <id>__<original filename>
```

### 5.2 Item file (Markdown types)

```markdown
---
id: "m3k9x2ab7q"
type: "link"
title: "React docs: intro"
created: "2026-11-28T23:14:05+06:00"
updated: "2026-11-28T23:14:05+06:00"
tags: ["dev", "reading"]
pinned: false
expires: null
source: "https://react.dev"
drive: false
---
https://react.dev
```

- **Frontmatter format:** one `key: <JSON value>` per line. Parse by splitting on the first `: ` and `JSON.parse`. Block ends at the first line that is exactly `---`. Unknown keys are preserved on rewrite. Never hand-roll YAML.
- **id:** `Date.now().toString(36)` + 5 random base36 chars. Permanent; never reused.
- **Body by type:** link = URL · tabset = one URL per line · playlist = first line title, then one URL per line · todo = `- [ ]` / `- [x]` lines · temp = raw secret · note = text.
- **Filename:** `YYYY-MM-DD_HHmm_<slug>.md`, slug from title via §5.5, ≤ 40 chars; collision → `-2`, `-3`. **Temp** names use `temp-<last 6 of id>` and never any content.

### 5.3 Binary items (Files/, Images/)
Stored untouched under their original name (collision → ` (2)`). Dropped web images without a name get `image-<id>.<ext>`. Metadata lives in `_meta/binary-meta.json`: `{ "<relativePath>": { id, title, originalName, mime, size, created, updated, tags, pinned, drive, source } }`, written debounced (1 s) through `createWritable()`. Rebuild reads it; if it is missing, binaries come back with title = filename and no tags/pin/drive flag (accepted limitation, documented in UI).

### 5.4 Trash
Delete = move file to `_meta/trash/<id>__<filename>` (keep extension) using `move()` or, if unsupported, stream-copy + `removeEntry()`. Append `{ id, trashName, originalRelPath, deletedAt, meta }` to `trash.json`. Undo/restore uses it. Entries older than 30 days are purged on panel open. Temp items are **not** trashed on expiry: permanently deleted.

### 5.5 `sanitizeFilename(name, {maxBytes})` (mandatory, in `core/util.js`)
Applies to every file or folder name the extension creates:
1. Remove `~`, control chars, Unicode format chars (`\p{Cf}`, incl. zero-width joiner), and `\ / : * ? " < > |`.
2. Trim spaces/dots at the ends; collapse repeated whitespace.
3. Truncate by **UTF-8 bytes** (≤ 120 for slug, ≤ 200 for full name) without splitting surrogate pairs (iterate by code point).
4. Windows reserved names (`CON PRN AUX NUL COM1-9 LPT1-9`, `desktop.ini`, `thumbs.db`) → prefix `_`.
5. Extensions Chromium blocks (`.lnk .url .ini .local .scf .library-ms .searchConnector-ms`) → append `.bin`; keep the original name in metadata.
6. Empty result → `untitled`.
Wrap folder-picker `AbortError` quietly: tell the user to pick a normal folder (not Desktop/Documents/Downloads/drive root).

## 6. Item types and detection

| Type | Folder | Phase | Rule (first match wins; chips can override) |
|---|---|---|---|
| link | Links | 1 | single `http(s)://` URL, or `www.` (add https) |
| note | Notes | 1 | any other text |
| file | Files | 1 | dropped file |
| image | Images | 1 | image file/blob, pasted image, or web-dragged `<img>` |
| todo | Todos | 2 | any line matches `^\s*([-*]\s*)?\[( |x|X)?\]\s+` or starts with `☐`/`☑`, or first line starts with `todo:` (colon required, case-insensitive) |
| playlist | Playlists | 2 | YouTube URL with `list=` or path `/playlist`; or ≥ 2 lines that are all YouTube URLs |
| tabset | Links | 2 | ≥ 2 lines that are all URLs (not all YouTube), or "Save all tabs" |
| temp | Temp | 2 | **never auto-detected**; only via Temp chip or ⏱ buttons |

Phase 1 behavior for multi-URL text: saved as a note.
Titles: link/tabset/playlist → fetched page title (async, §8.2); note/todo → first line ≤ 60 chars; file/image → file name; temp → `Temp · HH:mm` or the owner's label.
**URL normalization** (duplicate check): lowercase scheme+host, drop default ports and fragment, trim trailing `/`, remove `utm_*`, `fbclid`, `gclid`, `si`; keep everything else (`v`, `list`, `q`, `id` …). Trashed items are ignored.

## 7. Capture pipeline (idempotent, never loses data)

1. **Capture** (panel drop/paste/type, or service worker menu/shortcut) → build item: new `id`, `type`, `title`, **final target path computed now and stored**, body text or Blob.
2. **Enqueue** in IndexedDB `queue` store: `{ id, targetPath, item, body | blob, mime, size, createdAt, tries, lastError }` and add an index row with `pending: true` so the card appears instantly.
3. **Flush** (panel on open/after capture/on message; offscreen in Phase 2) under the lock, in order, per entry:
   a. If folder permission ≠ `granted` → stop, leave queue untouched.
   b. If a file already exists at `targetPath` whose frontmatter `id` matches (md) or whose size matches (binary) → treat as already written.
   c. Else write (`createWritable`; blobs via `blob.stream().pipeTo(writable)` — never read whole file into memory). When folder is granted at capture time and the item is a file/image, stream the dropped `File` directly and skip storing a Blob copy.
   d. Upsert index row (`pending: false`, `path`), update `binary-meta.json` if binary.
   e. Delete the queue entry **only after d**. On failure: `tries++`, `lastError`, keep entry, show error state on the card; retry on next flush.
4. **Crash safety:** because the path and id are fixed at capture, a crash between c and e simply hits rule b on retry — no duplicates.
5. **Queue cap:** total queued Blob bytes ≤ 500 MB (setting). Over the cap while disconnected → refuse the drop with toast "Reconnect folder first". Footer shows queue count and size.
6. **Edits** (note edit, todo tick, pin, tag, delete) require a connected folder; they write the file first, then the index. Todo ticks and other edits to the same file are serialized by the write chain (no lost updates). Note edits autosave on blur and on `visibilitychange`.
7. **Disk full / write error:** entry stays queued, card shows "Not saved — <short reason>", never displayed as saved.

## 8. Functional requirements

Phase tags: P1/P2/P3.

### 8.1 Capture
| ID | Requirement | Ph |
|---|---|---|
| FR-1 | Whole panel is a drop target. Full-panel overlay "Release to store" on drag-over, driven by a `dragDepth` counter (enter +1, leave −1, drop resets to 0) so it never flickers | 1 |
| FR-2 | Accept drops of text, links (hyperlink or address-bar site icon), images, any files. **Not** browser tab-strip drags (Chromium consumes them). In the `drop` handler copy `files`, `getData('text/plain'/'text/uri-list'/'text/html')` and items into variables synchronously before any `await`. Folder drop → toast "Folders not supported yet" (P1–P2) | 1 |
| FR-2b | **Web-dragged image:** if `files` is empty and `text/html` contains an `<img src>` (or the URL's Content-Type is `image/*`), fetch the bytes (`data:` URIs decoded directly) and save as image with `source` = page/image URL; on fetch failure save as link | 1 |
| FR-3 | Smart input box: type/paste; **Enter** saves, **Shift+Enter** newline; pasted image blob saves as image | 1 |
| FR-4 | Chips under input: Auto (default) · Link · Note · Todo · Playlist · Temp. Chip overrides detection for that save. P1 shows Auto/Link/Note only | 1 (Todo/Playlist/Temp chips: 2) |
| FR-5 | Temp quick buttons 5m · 20m · 1h · 1d + optional heading label input: save as temp with `expires`. One-time notice on first Temp use: "Temp is convenience storage in plain text, not a password manager." Live amber dot shown on the `Temp` tab while active secrets exist | 2 |
| FR-6 | Right-click "Send to MagicBox" on page, link, selection, image. Service worker enqueues; page → link with tab title; image → fetched blob | 1 |
| FR-7 | Shortcuts: `Alt+Shift+M` open panel (synchronous `sidePanel.open`, then focus the input); `Alt+Shift+S` save current tab as link silently (badge ✓ 1.5 s, no panel); `?` opens Shortcuts cheat-sheet dialog. Toolbar icon opens the panel (`setPanelBehavior`) | 1 |
| FR-8 | 1-click "Save current tab" and "Save all tabs in this window" buttons in the capture rail (`tabset` item) | 2 |
| FR-9 | Toast on every save ("Stored in Links"). Absorb animation | toast 1, animation 3 |
| FR-10 | Duplicate URL (normalized) → no new file; bump existing item (`updated` = now, sorted by `updated ?? created`), toast "Already in box" | 2 |

### 8.2 Titles (Phase 2)
Link saved immediately with hostname as title; background fetch updates title and file. YouTube: `https://www.youtube.com/oembed?url=<encoded>&format=json` (title, author) first; else HTML. General URLs: only `http(s)`, require `text/html`, read at most 64 KB, 5 s `AbortController`; failure → keep hostname silently.

### 8.3 Browse and use
| ID | Requirement | Ph |
|---|---|---|
| FR-11 | Onboarding: one button "Choose MagicBox folder" → `showDirectoryPicker({ mode: 'readwrite', id: 'magicbox' })`; store handle in IndexedDB; create `_meta/` | 1 |
| FR-12 | List = cards, newest (`updated ?? created`) first, pinned on top; paginate 100 at a time ("Load more"/scroll). Primary filter tabs (≤ 6 at 320 px, no horizontal scroll): All · Links · Notes · Todos · Files (files+images) · Temp, plus utility icon filter toggles in the search row for Playlists · Pinned · Trash | 1 (Pinned/Todos/Playlists/Temp appear with their features) |
| FR-13 | Search over title, tags, source URL, `searchText` (first 4 KB of body). Live, in-memory over the IndexedDB index; `/` focuses search | 1 |
| FR-14 | Card actions: **Copy** (URL/text; for files copies the relative path) · **Open** · **Delete** (P1); **Pin** · **Tag** (P2) | 1/2 |
| FR-14b | **Open:** link → new tab; playlist → first URL; tabset → confirm if > 10 then open all; file/image → `getFile()` → `URL.createObjectURL` → `chrome.tabs.create`, revoke after 60 s | 1 |
| FR-15 | Delete → trash (§5.4) with 8 s Undo toast. **Trash tab:** list, Restore, Delete forever, Empty trash | 1 |
| FR-16 | Reveal path: card menu "Copy path" (relative path inside MagicBox) | 1 |
| FR-17 | Todo cards: tick inline, writes `.md`; progress "2/5" | 2 |
| FR-18 | Unified inline Edit Tray: double-click any card heading or click Edit to modify heading + content dynamically per item type (URL, Note, Todo checklist lines, Playlist/Tabset URLs, Temp secret, or File display heading) with `Enter` / `Ctrl+Enter` save | 2 |
| FR-19 | Tags: free text, autocomplete from existing; stored in frontmatter / binary-meta; tag chips row filter | 2 |
| FR-20 | Settings: root folder (changing warns that old data is not moved), animations on/off, Temp behavior, clipboard clear, queue cap, Rebuild index, Rescan folder | 1 basic, 3 full |
| FR-21 | **Rebuild index:** scan type folders, parse frontmatter + `binary-meta.json`, rebuild IndexedDB index, drop expired temp, apply 4 KB `searchText` cap. Non-md files without metadata → `file` items. Non-frontmatter `.md` → `note` | 1 |

### 8.4 Temp and expiry (Phase 2)
| ID | Requirement |
|---|---|
| FR-22 | Temp card: value masked `••••••••`, eye to reveal, Copy, live countdown ("14:32"), **+20 m** extend |
| FR-23 | **`expires` timestamp is authoritative.** Expired items are never shown (filtered in UI at render and search) even if the file still exists. Physical purge runs on: panel open, `runtime.onStartup`, and a 1-minute `chrome.alarms` tick (via offscreen or panel). Purge permanently deletes the file, queue entry, and index row. Expiry is best-effort in time if the browser is closed or the PC sleeps |
| FR-24 | **Clipboard clear (best effort, default on, 30 s):** after Copy on a Temp item store a SHA-256 hash of the secret + time in `chrome.storage.session`; create alarm `clip-clear` (0.5 min). On fire, a document (panel if open, else offscreen with clipboard reason) reads the clipboard; **only if its hash equals the stored hash**, write `''`. If the clipboard cannot be read, do nothing silently. UI note: "Windows Clipboard History (Win+V) may still keep a copy" |
| FR-25 | Temp never appears in Drive actions, bulk actions, or auto-send |

### 8.5 Drive (Phase 3)
| ID | Requirement |
|---|---|
| FR-26 | Settings → "Choose Drive folder": picker; hint: pick a folder inside Google Drive for desktop and, in Explorer, right-click it → **Available offline** so real bytes are local |
| FR-27 | Card action "Send to Drive": one-way push copy of the item file (or original file) to `<Drive>/<Type>/<filename>`; name collision → ` (2)`. Sets `drive: true` (frontmatter / binary-meta). Badge ☁ with tooltip "Copied to Drive folder. Google Drive for desktop does the syncing." Local edits/deletes afterwards do **not** propagate. The app never claims the file reached Google's servers |
| FR-28 | Wrap Drive writes in 3 attempts (0.5 s, 1.5 s, 3 s backoff) for `NoModificationAllowedError` / `InvalidModificationError`; then show "Drive folder busy — retry" |
| FR-29 | Setting "Auto-send dropped files and images to Drive" (default off). Text/links/todos/playlists/temp are never auto-sent |
| FR-30 | Multi-select cards → "Send to Drive" (not offered when any selected item is Temp; they are skipped). Partial failure reports "N sent, M failed" and keeps failures selected |
| FR-31 | No Drive folder / folder missing → prompt to configure; never blocks local capture |

## 9. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-1 | Panel interactive in < 300 ms: UI boots from the IndexedDB index only; folder checks run after first paint. 5,000 items stay smooth (100-card pages) |
| NFR-2 | Save feels < 500 ms (title fetch is async) |
| NFR-3 | No data loss on crash/close: §7 queue + idempotent flush |
| NFR-4 | Network only for: titles/oEmbed, web-dragged images. No analytics |
| NFR-5 | Animations pause when panel hidden (`visibilitychange`) and under `prefers-reduced-motion` or the setting; idle CPU < 2 % |
| NFR-6 | Plain ES modules, ≤ ~300 lines/file, commented |
| NFR-7 | Chromium ≥ 122. Primary: owner's browser; the other (Chrome/Edge) best-effort. Feature-detect `showDirectoryPicker` and show a clear message if missing |
| NFR-8 | Large files stream; the extension imposes no size limit when the folder is connected. Queue cap applies only while disconnected (§7.5). Partial writes are safe because `createWritable` swaps atomically on `close()` |

## 10. Phase plan (one-to-one FR allocation)

| Phase | Scope | Requirements |
|---|---|---|
| **1 — Core Box** | Scaffold, manifest, onboarding + permission lifecycle, IndexedDB (handles/queue/index), writer + idempotent flush, `sanitizeFilename`, classify (link/note/file/image), drop/paste/type, web-image drag, list + search + tabs + pagination, Copy/Open/Delete/Undo/Trash tab, context menu, shortcuts, rebuild index, base dark theme + static orb, toasts | FR-1–4, 6, 7, 9 (toast), 11–16, 20 (basic), 21; §5, §7 |
| **2 — Daily Hassle** | Offscreen writer, Temp + expiry + countdown, clipboard clear, todo, playlist, tabset/Save all tabs, title fetch + oEmbed, duplicate detection, pin, tags, inline note edit, queue badge | FR-4 (chips), 5, 8, 10, 14 (Pin/Tag), 17–19, 22–25; §8.2 |
| **3 — Drive + Magic polish** | Drive folder + Send to Drive (single, bulk, auto-send), ☁ badge, full orb animation set, card glow styling, empty state, full settings, performance pass, README (load unpacked, shortcuts, folder tip) | FR-9 (animation), 20 (full), 26–31; §13 |

## 11. Acceptance tests

**Phase 1**
1. Fresh install → onboarding → pick folder → `_meta/` exists; type folders appear on first use.
2. Drop: address-bar URL, text selection, a PDF, a local image, an image dragged from a website → correct files in correct folders; web image has `source`.
3. Restart browser: list shows instantly from IndexedDB; if permission lapsed, Reconnect works and captures made meanwhile are written exactly once.
4. Disconnected folder: drop a 50 MB file → queued; reconnect → written, queue empty, no duplicate.
5. Crash simulation (throw after file write, before queue delete) → on retry no duplicate file.
6. Weird names: title with `~`, ZWJ emoji, `CON`, 300 chars of CJK, dropped `a.lnk` → all save without error.
7. Delete → trash, Undo restores, Trash tab Restore/Delete forever work, same-named files from different months do not collide.
8. Clear IndexedDB index → Rebuild restores list (binary tags lost only if `binary-meta.json` missing).
9. Two identical drops at once → one file. Unsupported drag (e.g., from an app with no data) → toast, no crash.
10. `Alt+Shift+M` opens panel with input focused; `Alt+Shift+S` saves tab with ✓ badge; context menu works on link, selection, image.

**Phase 2**
1. Temp 20 m → masked, countdown; expired item disappears from UI immediately and the file is deleted by next purge (also test with panel closed).
2. Copy Temp, then copy something else within 30 s → clipboard untouched. Copy Temp, do nothing → cleared after ~30 s.
3. YouTube playlist link → typed playlist, real title; Open launches it; deleted/unavailable videos keep their URLs.
4. Paste `- [ ] a` / `- [ ] b` → todo; tick both quickly → both saved in the file.
5. Same URL twice (one with `utm_source`) → one file, bumped.
6. Edit note, close panel immediately → edit saved.
7. Save all tabs → one tabset; Open all asks when > 10.
8. Shortcut-saved tab with panel closed ends up on disk (offscreen) or on next panel open (fallback), exactly once.

**Phase 3**
1. Pick Drive folder → Send to Drive on a PDF → file in Drive folder, ☁ shown, no "synced" claim.
2. Auto-send on: dropped images/files copied; note/link/temp never.
3. Temp card has no Drive action; bulk selection with Temp skips it.
4. Same name already in Drive folder → ` (2)`. Drive folder unavailable → error, local intact. Simulated lock → retry then message.
5. All orb states animate; reduced-motion and setting stop them; hidden panel pauses; idle CPU low.
6. 5,000 seeded items: list/search smooth.

## 12. Extension structure and manifest

```
manifest.json
background/service-worker.js     menus, commands, alarms, badge, onStartup, fetch helpers, enqueue + message routing
panel/panel.html  theme.css  orb.css  components.css  panel.js   bootstrap, event wiring
panel/ui/orb.js  cards.js  toast.js  dropzone.js  settings.js
offscreen/offscreen.html  offscreen.js     Phase 2: background flush / purge / clipboard
core/classify.js   core/storage.js (folder handles, read/write/move/trash)   core/writer.js (queue flush, locks)
core/idb.js (handles, queue, index stores)  core/index.js (search, rebuild)    core/meta.js (frontmatter, binary-meta)
core/expiry.js   core/drive.js (P3)   core/util.js (ids, dates, sanitizeFilename, url normalize)
icons/16.png 32.png 48.png 128.png
README.md                        Phase 3
```

**manifest.json:** `manifest_version: 3`; `minimum_chrome_version: "122"`; `permissions`: `sidePanel, storage, unlimitedStorage, contextMenus, clipboardRead, clipboardWrite, alarms, tabs` (+ `offscreen` in Phase 2); `host_permissions`: `<all_urls>` (title/image fetch only); `side_panel.default_path`; `background.service_worker` with `type: "module"`; `commands` for the two shortcuts (`_execute_action` not used); `action` with title; icons. **No `activeTab`.**

## 13. Visual design — "Tactile Daylight & Physical Mechanics" (see `docs/DESIGN.md`)

Warm daylight desk-box playground with crisp vector mechanics, `2px` espresso ink borders, and chunky 3D-lipped push buttons (zero dark-mode neon glows, zero glassmorphism, zero soft drop-shadow gradients).
- **Palette (`panel/theme.css`):** paper `#FAF7F0`, parchment `#F3EFE5`, chalk surface `#FFFFFF`, structural ink `#1B1918`, muted `#57534E` (> 7:1 contrast), Canopy Green `#2D9D67` (lip `#1D6B45`), Cobalt Blue `#3478F6` (lip `#2151AD`), Roast Coral `#ED644A` (lip `#B83E20`), Amber `#F5B841` (lip `#B7791F`), Berry `#6D5BD0`, Slate `#64748B`, unrecorded dashed `#94A3B8`.
- **Mascot Vessel (`panel/orb.css`, `panel/ui/orb.js`):** Flat-vector MagicBox crate mascot wearing oversized wire-rim spectacles and tiny sneakers, paired with `MAGICBOX.` + live mood pill (`Ready` / `Open!` / `Queued` / `Paused`); compacts on list scroll via `IntersectionObserver` (`body.is-scrolled`). **Performance rule:** animate only `transform` and `opacity` (1 idle GPU layer; budget ≤ 6).
- **States:** idle (gentle bob) · drag-hover (hinged lid pops open + dashed paper drop-chute overlay) · absorbing (400 ms lid chomp & squish) · warning (folder disconnected: worried eyes + amber banner) · queue-pending (amber dot badge).
- **Cards (`panel/components.css`, `panel/ui/cards.js`):** Chalk-white `#FFFFFF`, `2px solid #1B1918`, `0 3px 0 0 #1B1918` bevel, `5px` left type stripe, `contain: layout paint` + `content-visibility: auto`, inline SVG sprite icons (no UI emojis), full-width preview at rest; hover/focus action buttons reveal cleanly in `.card__meta-row` only (never covering title or time). Empty vault and queued/pending cards use honest `2px dashed #94A3B8` slots.
- **Layout top→bottom:** mascot header · chalk-white capture dock (input + 3D-lipped Canopy `[Store]` button + single-row chips + inline Temp TTL drawer) · search bar (with Playlists/Pinned/Trash icon push-buttons) · 6 primary index tabs · card list · single-slot docked toast (never covers cards) · ledger footer (queue/item count, folder status dot, Settings button).
- **Settings (`panel/ui/settings.js`):** Hardware-bound privacy vault modal with `Local-First · Private by Default` badge, `2px` ink section dividers, chunky Canopy Green toggle switches, and 3D-lipped action buttons.
- **Type & Keyboard:** Offline system geometric UI (`13px`) + monospace (`tabular-nums`). Visible focus rings; `/` search, `Esc` clears search/closes dialogs, arrow keys move between cards, `Enter` opens.

## 14. Platform gotchas (must be coded as stated)

1. `sidePanel.open()` needs a live user gesture: first synchronous statement in the handler, using the `tab` argument of `commands.onCommand`. Never `await` before it. Focus the input via a message after open.
2. Toolbar click: `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })`.
3. Folder picker and `requestPermission` need a user click in a document; never call them from the service worker.
4. `DataTransfer` is only readable during the `drop` event — copy first, `await` later.
5. Chromium's file-name filter is stricter than the OS: use `sanitizeFilename` (§5.5).
6. `createWritable()` writes to a swap file and replaces the target on `close()`; always `close()` or `abort()` in `finally`.
7. Alarms minimum 30 s; service worker timers die when it sleeps. Use alarms for expiry and clipboard.
8. Do not depend on very new Chrome-only APIs (e.g. service-worker clipboard write, `sidePanel.close`, `onOpened`); keep to Chromium ≥ 122 APIs.
9. Persistent folder permission can still lapse (long disuse, user revokes): the Reconnect flow is a permanent feature, not a workaround.
10. Drive for desktop in "Stream files" mode may hold sync locks on files; see FR-28.

## 15. Error and edge-case behavior

| Situation | Behavior |
|---|---|
| Folder disconnected/permission `prompt` | Banner + Reconnect; capture continues into queue; edits/open/delete disabled with hint |
| Folder deleted/moved | "Folder not found" banner, ask to re-pick; queue kept |
| Write fails (disk full, locked, name rejected) | Entry stays queued, card shows "Not saved — reason", retried at next flush |
| Title/image fetch fails or times out | Hostname title / save as link; no error shown |
| Text > 1 MB | Saved as note; preview and `searchText` truncated |
| Empty drop / unsupported drag | Toast "Nothing to store", no crash |
| Extension reloaded in dev | Handle, queue and index persist in IndexedDB |
| Expired Temp still in queue | Dropped from queue, never written |
| Duplicate id found at target on flush | Treated as already written (§7.3b) |

## 16. Settings and defaults

Stored in `chrome.storage.local` (no copy on disk).

| Setting | Default |
|---|---|
| Root folder | none (onboarding) |
| Drive folder | none |
| Auto-send files/images to Drive | off |
| Clear clipboard after Temp copy | on, 30 s, verify-before-clear |
| Duplicate detection | on |
| Queue cap (disconnected) | 500 MB |
| Trash retention | 30 days |
| Animations | on (respects reduced-motion) |

## 17. Risks

| Risk | Mitigation |
|---|---|
| Permission lapses | Reconnect flow, queue, index in IndexedDB |
| Offscreen document flaky | Defined fallback: flush/purge at panel open + startup |
| Drag sources provide no usable data | Paste fallback, clear toast |
| Over-building | Phase gates, non-goals list, `DECISIONS.md` |
| Binary metadata lost | Accepted; documented; small file written atomically |
