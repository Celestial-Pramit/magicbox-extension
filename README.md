# MAGICBOX.

### Stop opening 6 heavy apps just to save one thing.

**A tactile, zero-friction, local-first drop-box side panel for Chromium (`Chrome` / `Edge` ≥ 122).**  
Crafted by **Pramit Datta** ([@Celestial-Pramit](https://github.com/Celestial-Pramit)) · *Celestial Orion*

> **One side panel. One click. Everything you grab while browsing—links, notes, checklists, YouTube playlists, open-tab snapshots, images, files, and self-destructing temporary credentials—sorted automatically into plain files on your own computer.**

---

## Why I Built MagicBox (When Notion, Todo Apps & Bookmarks Already Exist)

We don't have a shortage of productivity apps. Most of us already have **Notion**, **Obsidian**, **Todoist**, **Google Keep**, **browser bookmarks**, **password managers**, and **Slack-to-self**.

**The real problem isn't storage—it's context-switching tax.**

Think about what happens 20 times a day while you're deep in work:
- You want to save a quick link or research tab—**browser bookmarks** turn into an unsearchable graveyard.
- You need to jot a 2-line idea or 3-step checklist—opening **Notion** means waiting for a workspace to load, picking a page, and losing your train of thought.
- You get a **staging password, one-time API key, Wi-Fi code, or temporary credential** you only need for 20 minutes—opening a full password manager or saving it in an unencrypted sticky note you'll forget to delete is pure hassle.
- You want to grab a PDF, a webpage image, or **all 14 open tabs** before closing a window—switching between Explorer, Google Drive, and 3 different tools breaks your momentum every single time.

**MagicBox eliminates the friction.** It sits silently in your browser's side panel—always 1 keystroke (`Alt+Shift+M`) or 1 drag away—acting as your universal **all-in-one browser catch-all and one-click capture engine**.

| Everyday Hassle | The Old Way (Slow & Fragmented) | The MagicBox Way (< 1 Second) |
|---|---|---|
| **Save current tab** | Click star → pick folder → forget it forever | Press **`Alt+Shift+S`** — saved silently with a `✓` badge |
| **Save 12 research tabs** | Bookmark each or install a tab-clutter extension | One click on **Save All Tabs** → clean single Tabset card |
| **Temporary credentials / tokens** | Open password manager OR leave in Notepad forever | Click **`5m / 20m / 1h / 1d`** → masked `••••••••`, auto-clears clipboard after 30 s, self-destructs on disk |
| **Quick note or checklist** | Open Notion / Todo app → wait → pick database | Type or paste → auto-classified as **Note** or interactive **Todo** |
| **Web images, PDFs & files** | Right-click → Save As → hunt folders → rename | Drag straight into the side panel → auto-filed in `Images/` or `Files/` |
| **YouTube playlists** | Lose them in Watch Later or random bookmarks | Paste or drop → auto-typed **Playlist** with fetched title |

---

## Preview

| Tactile Vault & Index Cards (400 px) | Whole-Panel Drop Chute | Hardware Privacy Vault Settings |
| :---: | :---: | :---: |
| ![MagicBox Vault](docs/screens/after/02-5-items_400.png) | ![MagicBox Drop Chute](docs/screens/after/04-drag-hover_400.png) | ![MagicBox Settings](docs/screens/after/08-settings_320.png) |

---

## What Makes MagicBox Different

- **One-Click Browser Automation:** Right-click any page, link, text selection, or image → **Send to MagicBox**. Press `Alt+Shift+S` to silently capture the active tab without even opening the panel. Snapshot every open tab in your window in one click.
- **Disposable Temp Secrets (Zero Bloat):** Built for the real-world credentials you only need for an hour—staging logins, OTPs, bearer tokens, temporary codes. Masked on screen (`••••••••`), never auto-detected, never synced to Drive, live countdown with `+20m` extend, **SHA-256 verify-before-clear clipboard** after 30 s, and permanently deleted when expired.
- **100% Local-First, Plain Files, Zero Lock-In:** Every note, link, todo, and playlist is a clean `.md` file with readable frontmatter; every file and image is stored untouched in organized `YYYY-MM` folders on your disk. Open them in VS Code, Obsidian, Explorer, or `grep`—your data stays yours even if you uninstall the extension.
- **Never Loses a Capture:** Every drop receives a permanent ID and runs through an idempotent IndexedDB queue + `navigator.locks` writer. Even if your folder disconnects or Chromium restarts mid-write, queued drops flush safely with zero duplicates.
- **Selective One-Way Google Drive Copy:** Keep 99% of your clutter local. When a PDF, image, or note matters across devices, send it to your **Google Drive for desktop** folder in one click (or auto-send dropped files/images only).
- **Tactile Daylight UI & Featherweight Engine:** Warm cream paper (`#FAF7F0`), chalk-white index cards (`#FFFFFF`), `2px` espresso ink borders (`#1B1918`), 3D-lipped push buttons, and an expressive wire-rim-glasses crate mascot. **Zero npm packages, zero bundler, zero frameworks, ~`0.18%` idle CPU, and `~150 ms` reload with 5,000 items.**

---

## Installation (Load Unpacked)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/Celestial-Pramit/magicbox-extension.git
   ```
2. Open `chrome://extensions` (Chrome) or `edge://extensions` (Edge).
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select the `magicbox-extension` folder.
5. Click the **MagicBox** toolbar icon or press **`Alt+Shift+M`** to open the side panel.

---

## Folder Setup Tips

- **Local MagicBox folder:** Click **Choose MagicBox folder** and pick a normal folder (not Desktop, Documents, Downloads, or a drive root). When Chromium prompts for persistent permission, choose **Allow on every visit**.
- **Google Drive folder (optional):** Open **Settings → Choose Drive** and pick a folder inside **Google Drive for desktop**. In Windows Explorer, right-click that folder and enable **Available offline** so real bytes live on disk. Sending an item to Drive performs a one-way copy (`<Drive>/<Type>/<filename>`); later local edits or deletes do not propagate.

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
| `/` | Focus live search |
| `Esc` | Close settings, finish note edit, or clear search |
| `↑` / `↓` / `Enter` | Navigate cards and open the focused item |

---

## Architecture & Engineering Docs

- [docs/SRS.md](docs/SRS.md) — Full Software Requirements Specification, idempotent capture pipeline, and acceptance tests
- [docs/DESIGN.md](docs/DESIGN.md) — "Tactile Daylight & Physical Mechanics" visual tokens, component & motion rules
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture review log (accepted & rejected ideas)
- [PROGRESS.md](PROGRESS.md) — Phase completion checklist and Microsoft Edge CDP performance benchmarks

## Temp Secrets Notice

Temp items are **convenience storage in plain text**, not a replacement for a dedicated password manager. They are masked on screen, never auto-detected, never sent to Google Drive, and permanently deleted (never trashed) when expired. When clipboard auto-clear (30 s) is enabled, MagicBox verifies the SHA-256 hash of the clipboard before clearing; Windows Clipboard History (`Win+V`) may still retain a copy.

---

## Author & License

Built by **Pramit Datta** ([@Celestial-Pramit](https://github.com/Celestial-Pramit)) · *Celestial Orion*.  
Released under the [MIT License](LICENSE).
