# MagicBox

**A tactile, local-first drop-box side panel for Chromium (`Chrome` / `Edge` ≥ 122).**  
Built by **Pramit Datta** ([@Celestial-Pramit](https://github.com/Celestial-Pramit)) · *Celestial Orion*

Drag, paste, or type URLs, notes, todos, YouTube playlists, tabsets, short-lived Temp secrets, images, and files — saved immediately as plain, human-readable files in a local folder you own, with optional one-way copy to Google Drive for desktop.

- **Zero dependencies:** Plain ES modules, HTML, and CSS. No npm, no bundler, no framework, no build step.
- **Local-first & private by default:** Zero cloud telemetry or analytics. Network is used only for optional page/YouTube title lookups and fetching web-dragged images.
- **Never loses a capture:** Every drop gets a permanent ID and flows through an idempotent IndexedDB queue + `navigator.locks` flush pipeline, even if your local folder is temporarily disconnected.

---

## Preview

| Vault & Index Cards (400 px) | Drag-Hover Drop Chute | Hardware Privacy Vault Settings |
| :---: | :---: | :---: |
| ![MagicBox Vault](docs/screens/after/02-5-items_400.png) | ![MagicBox Drop Chute](docs/screens/after/04-drag-hover_400.png) | ![MagicBox Settings](docs/screens/after/08-settings_320.png) |

---

## Features

- **Tactile Daylight UI:** Warm cream paper (`#FAF7F0`), chalk-white index cards (`#FFFFFF`), `2px` espresso ink borders (`#1B1918`), 3D-lipped push buttons, and an animated MagicBox crate mascot (`1` idle GPU layer, ~`0.18%` idle CPU, auto-pauses when hidden).
- **7 Smart Item Types:** Auto-detects **Links**, **Notes**, **Todos** (with inline checkboxes & progress), **YouTube Playlists** (with oEmbed title fetch), **Tabsets** ("Save all open tabs"), **Files**, and **Images** (including web-dragged `<img>`), plus explicit **Temp** expiring secrets.
- **Expiring Temp Secrets:** Masked on screen (`••••••••`), live countdown (`5m` / `20m` / `1h` / `1d` + `+20m` extend), permanent deletion on expiry (never trashed, never sent to Drive), and optional 30 s verify-before-clear clipboard purge (SHA-256 hash check).
- **Optional One-Way Google Drive Copy:** Pick a folder inside **Google Drive for desktop** to copy individual items, bulk selections, or auto-send dropped files/images (`<Drive>/<Type>/<filename>`) with automatic lock-retry backoff.
- **Fast at Scale:** Boots directly from IndexedDB (`~150 ms` reload with 5,000 items), 100-item pagination, live search (`/`), tags, pinning, inline note editing, and 30-day Trash with Undo.

---

## Installation (Load Unpacked)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/Celestial-Pramit/magicbox-extension.git
   ```
2. Open `chrome://extensions` or `edge://extensions` in your browser.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select the `magicbox-extension` folder.
5. Click the **MagicBox** toolbar icon or press `Alt+Shift+M` to open the side panel.

---

## Folder Setup Tips

- **Local MagicBox folder:** Click **Choose MagicBox folder** and pick a normal folder (not Desktop, Documents, Downloads, or a drive root). When Chromium prompts for persistent permission, select **Allow on every visit**.
- **Google Drive folder (optional):** In **Settings → Choose Drive**, pick a folder inside **Google Drive for desktop**. In Windows Explorer, right-click that folder and select **Available offline** so real bytes live on disk. Sending an item to Drive performs a one-way copy; later local edits or deletes do not propagate.

## Local Folder Layout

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

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Alt+Shift+M` | Open MagicBox side panel and focus the capture input |
| `Alt+Shift+S` | Silently save the active tab as a link (`✓` badge) |
| `Enter` / `Shift+Enter` | Store capture / insert newline |
| `/` | Focus search |
| `Esc` | Close settings, finish note edit, or clear search |
| `↑` / `↓` / `Enter` | Navigate cards and open the focused item |

---

## Architecture & Documentation

- [docs/SRS.md](docs/SRS.md) — Full Software Requirements Specification, capture pipeline, and acceptance tests
- [docs/DESIGN.md](docs/DESIGN.md) — "Tactile Daylight & Physical Mechanics" visual tokens, component & motion rules
- [docs/DECISIONS.md](docs/DECISIONS.md) — Engineering review log (accepted & rejected ideas)
- [PROGRESS.md](PROGRESS.md) — Phase completion log and Edge CDP performance benchmarks

## Temp Secrets Notice

Temp items are **convenience storage in plain text**, not a password manager. They are masked in the UI, never auto-detected, never sent to Google Drive, and permanently deleted when expired. When clipboard auto-clear (30 s) is enabled, MagicBox verifies the SHA-256 hash of the clipboard before clearing; Windows Clipboard History (`Win+V`) may still retain a copy.

---

## Author & License

Created by **Pramit Datta** ([@Celestial-Pramit](https://github.com/Celestial-Pramit)) · *Celestial Orion*.  
Released under the [MIT License](LICENSE).
