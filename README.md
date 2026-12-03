<p align="center">
  <a href="https://github.com/Celestial-Pramit/magicbox-extension">
    <img src="docs/assets/hero-banner.svg" alt="MagicBox — Tactile, local-first drop-box side panel" width="820">
  </a>
</p>

<p align="center">
  <b>One tactile side panel for Chromium (Chrome &amp; Edge ≥ 122). Save links, notes, interactive todos, YouTube playlists, open-tab snapshots, files, images &amp; self-destructing Temp secrets straight to plain local files.</b>
</p>

<p align="center">
  <a href="#why-magicbox-exists">Why MagicBox</a>
  ·
  <a href="#preview">Live Preview</a>
  ·
  <a href="#what-makes-magicbox-different">Features</a>
  ·
  <a href="#quick-start-60-seconds">Quick Start</a>
  ·
  <a href="#keyboard-shortcuts">Shortcuts</a>
  ·
  <a href="#architecture--engineering-docs">Docs</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-3478F6?style=flat-square&labelColor=1B1918" alt="Manifest V3">
  <img src="https://img.shields.io/badge/Dependencies-Zero-2D9D67?style=flat-square&labelColor=1B1918" alt="Zero Dependencies">
  <img src="https://img.shields.io/badge/Storage-Local--First-F5B841?style=flat-square&labelColor=1B1918&color=F5B841" alt="Local-First">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-ED644A?style=flat-square&labelColor=1B1918" alt="License: MIT"></a>
  <a href="https://github.com/Celestial-Pramit/magicbox-extension/stargazers"><img src="https://img.shields.io/github/stars/Celestial-Pramit/magicbox-extension?style=flat-square&labelColor=1B1918&color=2D9D67" alt="GitHub Stars"></a>
</p>

---

## Preview

| Tactile Vault & Dynamic Cards (400 px) | Whole-Panel Drop Chute | Hardware Privacy Vault Settings |
| :---: | :---: | :---: |
| ![MagicBox Vault](docs/screens/after/02-5-items_400.png) | ![MagicBox Drop Chute](docs/screens/after/04-drag-hover_400.png) | ![MagicBox Settings](docs/screens/after/08-settings_320.png) |

---

## Why MagicBox Exists

We don't lack productivity apps. Most people already juggle **Notion**, **Obsidian**, **Todoist**, **Google Keep**, **browser bookmarks**, **password managers**, and **messaging yourself on Slack/WhatsApp**.

**The real problem isn't storage—it's context-switching tax.**

- **Browser bookmarks** turn into an unsearchable graveyard.
- **Notion / Note apps** force you to wait for workspaces to load just to jot down a 2-line thought.
- **Temporary credentials** (a staging DB password, one-time API key, OTP, or Wi-Fi code needed for 20 minutes) don't belong in your permanent password manager—and leaving them in Notepad means forgetting to delete them.
- **Grabbing 12 research tabs, PDFs, or webpage images** across Explorer and cloud drives breaks your focus 20 times a day.

**MagicBox kills the friction.** Press `Alt+Shift+M` (or drag straight from any webpage) to capture in under a second—while **everything lands on your own disk as plain Markdown and untouched binary files.**

| Everyday Hassle | The Old Way (Slow & Fragmented) | The MagicBox Way (< 1 Second) |
|---|---|---|
| **Save current tab** | Star → pick folder → lose it forever | Click **Save Current Tab** or press `Alt+Shift+S` (silent `✓` badge) |
| **Save 12 open tabs** | Bookmark one by one or clutter a tab extension | 1 click on **Save All Tabs** → one clean **Tabset** card |
| **Temp secrets / API keys** | Open password manager OR leave plain text forever | `5m / 20m / 1h / 1d` TTL → optional name, `••••••••` mask, 30 s clipboard clear, auto-destructs |
| **Notes, todos & playlists** | Open Notion / Todo app / Watch Later | Paste/type → live auto-detection shifts the **Store** button color & saves instantly |
| **Web images & PDFs** | Right-click → Save As → hunt folders | Drag anywhere over the panel → auto-filed in `Images/` or `Files/` |
| **Rename or edit later** | Open file manager & external editor | Double-click any card heading (or click pencil) → dynamic inline **Edit Tray** |

---

## What Makes MagicBox Different

- **One-Click Browser Automation:** Right-click any page, link, text selection, or image → **Send to MagicBox**. Click **Save Current Tab** (`Alt+Shift+S`), snapshot every open tab in one click, or drop directly from webpages (`<img>` drags decode/fetch automatically).
- **Dynamic Live Store & Inline Editor:** As you type or paste, the **Store** button shifts color and label (`Store Link`, `Store Todo`, `Store List`, `Store Temp`). Click the pencil icon or **double-click any card heading** to edit headings and content (URLs, notes, interactive todo lines, playlists, or Temp secrets) in place.
- **Disposable Temp Credentials:** Explicit-only (`5m / 20m / 1h / 1d` + custom label + `+20m` extend), masked `••••••••`, live amber dot on the `Temp` tab, **SHA-256 verify-before-clear clipboard** after 30 s, never sent to Google Drive, and permanently deleted when expired.
- **Zero Lock-In Local Files + Crash-Safe Queue:** Every capture gets a permanent ID and flows through an idempotent IndexedDB queue + `navigator.locks` flush pipeline (`createWritable()` atomic swaps), so drops never vanish even if your folder is temporarily disconnected.
- **Optional One-Way Google Drive Copy:** Keep day-to-day noise local, and push important PDFs/notes/images to a **Google Drive for desktop** folder in 1 click (single, bulk, or auto-send for dropped files/images only) with automatic lock-retry backoff.
- **Crafted Tactile Daylight Engine:** Drafting-paper canvas (`#FAF7F0`), intentional border-weight hierarchy (`1.5px` resting cards → crisp `2px` espresso ink on hover), 3D-lipped push buttons, custom wire-rim-glasses crate mascot, **zero npm/bundler dependencies**, **`~0.3%` idle CPU**, and **`~150 ms` reload with 5,000 items**.

---

## Quick Start (60 Seconds)

**Option A — Download Release ZIP (Recommended):**
1. Download **`magicbox-extension-v1.0.0.zip`** from the [Releases](https://github.com/Celestial-Pramit/magicbox-extension/releases/latest) page and unzip it.
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge) and enable **Developer mode** (top right).
3. Click **Load unpacked** and select the unzipped folder.

**Option B — Clone from Git:**
```bash
git clone https://github.com/Celestial-Pramit/magicbox-extension.git
```
Then load the `magicbox-extension` folder via **Developer mode → Load unpacked**.

Click the **MagicBox** toolbar mascot or press **`Alt+Shift+M`** → pick a normal local folder (avoid Desktop, Documents, Downloads, or drive roots) and choose **Allow on every visit** if prompted.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Alt+Shift+M` | Open MagicBox side panel and focus capture input |
| `Alt+Shift+S` | Silently save active tab (`✓` toolbar badge) |
| `Enter` / `Shift+Enter` | Store capture / insert newline |
| `/` | Focus live search |
| `?` | Open in-panel Shortcuts cheat sheet |
| `Double-click heading` | Open dynamic inline editor (Heading + Content) |
| `Ctrl+Enter` | Save multiline inline card edit |
| `↑` / `↓` / `Enter` | Navigate cards / open item |
| `Esc` | Close dialogs, cancel edit, or clear search |

---

## Architecture & Engineering Docs

<details>
<summary><b>Folder Structure on Disk & Optional Google Drive Setup</b></summary>
<br>

```text
MagicBox/
├─ Links/     YYYY-MM/   YYYY-MM-DD_HHmm_<slug>.md   (links & tabsets)
├─ Notes/     YYYY-MM/
├─ Todos/     YYYY-MM/
├─ Playlists/ YYYY-MM/
├─ Temp/                 YYYY-MM-DD_HHmm_temp-<id>.md  (flat, never named from content)
├─ Files/     YYYY-MM/   <original filename>
├─ Images/    YYYY-MM/   <original or generated filename>
└─ _meta/
   ├─ binary-meta.json   metadata for Files/ and Images/
   ├─ trash.json         trash records (auto-purged after 30 days)
   └─ trash/             <id>__<original filename>
```

**Google Drive for desktop tip:** Open **Settings → Choose Drive**, select a folder inside Google Drive for desktop, and right-click that folder in Windows Explorer → **Available offline** so real bytes live on disk. Sends are strictly one-way (`<Drive>/<Type>/<filename>`).

</details>

<details>
<summary><b>Temp Secrets Security Model</b></summary>
<br>

Temp items are **convenience storage in plain text**, not a replacement for a dedicated password manager. They are masked on screen, never logged/toasted, never auto-detected, never sent to Google Drive, and permanently deleted (never trashed) upon expiry. When 30 s clipboard auto-clear is enabled, MagicBox compares the SHA-256 hash before clearing; Windows Clipboard History (`Win+V`) may still retain a copy.

</details>

<details>
<summary><b>Specs, Design System & Edge Performance Benchmarks</b></summary>
<br>

- [docs/SRS.md](docs/SRS.md) — Software Requirements Specification, idempotent pipeline, and acceptance tests
- [docs/DESIGN.md](docs/DESIGN.md) — *Tactile Daylight & Physical Mechanics* design tokens, border hierarchy, and motion budget
- [docs/DECISIONS.md](docs/DECISIONS.md) — Engineering decisions log
- [PROGRESS.md](PROGRESS.md) — Phase completion log & Edge CDP telemetry (`0.23%` idle CPU, `1` idle GPU layer, `~147 ms` 5,000-item load)
- [CHANGELOG.md](CHANGELOG.md) · [SECURITY.md](SECURITY.md) · [CONTRIBUTING.md](CONTRIBUTING.md)

</details>

---

## Author & License

Crafted with care by **Pramit Datta** ([@Celestial-Pramit](https://github.com/Celestial-Pramit)) · *Celestial Orion*.  
Licensed under the [MIT License](LICENSE).
