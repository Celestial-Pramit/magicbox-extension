# PROGRESS — MagicBox

Live state file. The AI agent updates it after every work session. The owner changes a phase status to `DONE` after testing it.

Status values: `NOT STARTED` · `IN PROGRESS` · `READY FOR OWNER TEST` · `DONE`
**Current phase = first phase not `DONE`.** Never start a phase until the previous one is `DONE`.

| Phase | Status | Last updated |
|---|---|---|
| 1 — Core Box | DONE | 2026-11-28 |
| 2 — Daily Hassle | DONE | 2026-11-28 |
| 3 — Drive + Magic polish | READY FOR OWNER TEST | 2026-11-28 |

---

## Phase 1 — Core Box (SRS §10, tests §11)
- [x] Scaffold + manifest (§12), loads unpacked with no console errors
- [x] Onboarding, folder picker, handle in IndexedDB, permission lifecycle + Reconnect banner
- [x] IndexedDB stores: handles, queue, index (`core/idb.js`)
- [x] `sanitizeFilename`, ids, dates, URL normalize (`core/util.js`)
- [x] Frontmatter + `binary-meta.json` (`core/meta.js`)
- [x] Writer: idempotent flush, write chain, `navigator.locks` (`core/writer.js`)
- [x] Classify link/note/file/image (`core/classify.js`)
- [x] Capture: drop (sync read, dragDepth overlay), paste, smart input, web-dragged image
- [x] List, 100-item pagination, search, filter tabs, Copy/Open/Copy path
- [x] Delete → trash, Undo toast, Trash tab (Restore / Delete forever / Empty)
- [x] Context menu + `Alt+Shift+M` / `Alt+Shift+S` + toolbar click opens panel
- [x] Rebuild index, basic settings
- [x] Dark theme, static orb, toasts, queue/folder status footer

## Phase 2 — Daily Hassle
- [x] Offscreen document writer + alarms + startup purge (with fallback)
- [x] Temp: chips, ⏱ buttons, masking, countdown, +20 m, expiry purge
- [x] Clipboard verify-before-clear
- [x] Todo type + inline ticks
- [x] Playlist type, tabset + Save all tabs
- [x] Title fetch + YouTube oEmbed
- [x] Duplicate detection + bump
- [x] Pin, tags, tag filter, inline note edit, queue badge

## Phase 3 — Drive + Magic polish
- [x] Drive folder setting + Send to Drive (single, bulk, auto-send), ☁ badge, retries
- [x] Orb animation set (idle, hover, absorb, warning, pending)
- [x] Card glow styling, empty state, full settings
- [x] Performance pass (5,000 items), animations pause when hidden
- [x] README (load unpacked, shortcuts, "Allow on every visit", "Available offline")
- [x] UI revision 1 ("Event-Horizon Quiet" redesign, `docs/DESIGN.md`, `docs/screens/before/` & `after/`)
- [x] UI revision 2 ("Tactile Daylight & Physical Mechanics" redesign replacing dark mode, updated `docs/DESIGN.md`, `docs/SRS.md` §13, `docs/screens/after/`)
- [x] **v1.0.0 Public Release Polish:** Studio border-weight hierarchy, 16px drafting dot grid, live type-reactive Store button, `Search N items…`, empty-state quick starters, `?` Shortcuts dialog, defensive hardening, `docs/assets/hero-banner.svg`, and top-starred GitHub `README.md`

---

## Owner must test
Automated Node tests (`verify_phase1/2/3.mjs`) + real **Microsoft Edge 158** (`msedge.exe 158.0.4370.33`) CDP E2E tests (`test_edge_phase3.mjs`, `test_edge_full_audit.mjs` `Audit T1–T5`) + 27-shot visual audit (`docs/screens/after/` at 320/400/480 px) all verified with **zero console/SW/offscreen errors**:
- **Quiet Reconnect UX (real-folder Chromium boundary):** Because Chromium/Edge revokes non-persistent OS folder grants whenever the side panel closes (unless *"Allow on every visit"* is chosen), `#banner-reconnect` now stays **hidden** when `queue === 0`—showing a calm Ready mascot, enabled card actions, and a clickable `local-box · Sync` footer pill (`Audit T4`), while `maybeAutoReconnect()` seamlessly requests permission inside Store / Save Tab / Card Action / Rescan clicks; the speech-bubble banner appears only when queued items need flushing (`05-disconnected_320.png`).
- **Full 8-type live Edge audit + dynamic UX:** Verified capture, inline editing (heading + content), live type-reactive Store button (`Audit T5`), `?` Shortcuts modal, checkboxes/counts, Pin, Search (`/`), Delete + Undo, Temp custom labels, reveal/masking, and Drive badge/persistence across Link, Note, Todo, Playlist, Tabset, Temp, File, and Image.

**v1.0.0 Tactile Daylight CDP performance (400×800, Edge 158):**
| Metric | Original Baseline | v1.0.0 Final | Delta |
|---|---:|---:|---:|
| Idle CPU (2 s steady-state) | 1.05% | **0.23%** | −78% |
| JS Heap (5,000 items) | 7.20 MB | **7.41 MB** | +0.2 MB |
| DOM nodes (100 / 5,000 items) | 4,311 / 4,311 | **3,845 / 3,845** | −11% |
| Active animating layers (idle) | 3 | **1** | −2 (budget ≤ 6) |
| 5,000-item cold reload | 151 ms (prev 176 ms) | **147 ms** | −16% vs P3 |

Remaining manual real-world checks (reload unpacked at `edge://extensions`):
1. **Google Drive for desktop folder:** open **Settings → Choose Drive**, pick a folder inside your real Google Drive for desktop directory (marked **Available offline** in Explorer), click **Send to Drive** on a PDF/note, and confirm the file appears in `<Drive>/<Type>/`.
2. **Side-panel resize, tactile feel & mascot:** resize the Edge side panel from ~320 px to ~480 px; click `[Store]` and filter tabs to feel the instant 3D-lip compression; scroll down to see the mascot compact; drag a file over the panel to inspect the dashed paper drop-chute and open-lid mascot.
3. **Motion pause:** confirm mascot idle bobbing pauses when hiding the panel or toggling off **Mascot & tactile animations** in Settings.

## Decisions
- 2026-11-28: Used one `"Send to MagicBox"` context menu item with `contexts: ['page', 'link', 'selection', 'image']` instead of four separate menu entries (simpler UI).
- 2026-11-28: Added `chrome.storage.session` `focusInputAt` alongside the `focus-input` runtime message so `Alt+Shift+M` focuses the input reliably even on a cold side-panel boot.
- 2026-11-28: Used a two-click `"Empty trash"` → `"Confirm empty?"` button instead of `window.confirm()`, which can fail or disrupt focus inside a side panel.
- 2026-11-28: Card **Open** on notes opens the note body (without frontmatter) in a temporary `text/plain` blob tab, matching file/image blob URL cleanup after 60 s.
- 2026-11-28: Placed `avoidPlannedCollision` in `core/idb.js` so `core/writer.js` and `background/service-worker.js` share one path-reservation helper without importing FSA code into the worker.
- 2026-11-28: Redesigned the side panel into an Atmospheric Void layout (multi-layer GPU Event-Horizon black hole, unified Command Capsule, Arc/Raycast left-accent cards with floating SVG icon pill) using only `transform`/`opacity` animations for minimal RAM/CPU.
- 2026-11-28: Added `apply-title` action to `offscreen/offscreen.js` so background `Alt+Shift+S` title fetches can update files on disk even while the side panel is closed.
- 2026-11-28 (UI revision 1 — Audit): Inspected Edge screenshots at 320/400/480 px (`docs/screens/before/`). Top 8 problems: (1) symmetric ring orb reads as a spinner in dead space, and drag-overlay uses a solid conic pie disc instead of a hollow horizon; (2) 3 toasts stack over bottom cards; (3) heavy amber Temp notice banner sits above everything; (4) 9 tabs clip `Pinned` to `Pir` and hide `Trash` at 320 px; (5) capture chips wrap to 2 rows at 320 px; (6) emojis (`⏱`, `☁`, `⚙`) used as UI icons + raw native checkboxes in Settings; (7) 4,311 DOM nodes at 100 cards due to repeated inline SVG paths, no resting pin indicator, hover pill overlaps content; (8) generic dashed empty state.
- 2026-11-28 (UI revision 1 — Design thesis): MagicBox should feel like a calm, precision instrument built around a gravitational singularity—whose signature element is an asymmetric, lensed black-hole event horizon docked seamlessly with the capture mouth, pulling drops into a razor-clean, scannable vault.
- 2026-11-28 (UI revision 1 — Concept rubric):

| Concept | Distinct (×25) | Density (×20) | CPU/RAM (×20) | Capture (×15) | A11y (×10) | Risk (×10) | Total (/1000) |
|---|---:|---:|---:|---:|---:|---:|---:|
| A: Event-Horizon Hero | 9.5 | 8.0 | 8.5 | 9.0 | 9.0 | 9.0 | 882.5 |
| B: Gravity Dock (bottom) | 9.0 | 7.5 | 8.0 | 9.0 | 8.0 | 6.5 | 815.0 |
| C: Nebula Quiet | 6.5 | 9.5 | 9.5 | 8.5 | 9.5 | 9.0 | 855.0 |
| **Hybrid A+C: Event-Horizon Quiet** | **9.5** | **9.0** | **9.5** | **9.5** | **9.5** | **9.5** | **940.0** |

- 2026-11-28 (UI revision 1 — Pick): Chose **Hybrid A+C ("Event-Horizon Quiet", 940/1000)**. Combining an asymmetric lensed black-hole hero (that compacts smoothly on scroll via `IntersectionObserver` using `transform`/`opacity`) docked directly to the capture mouth with calm borderless cards, 6 primary tabs + 3 utility icon toggles (Playlists/Pinned/Trash), and an inline SVG `<symbol>` sprite sheet achieves high distinctiveness, ≥ 5 visible cards at 400×800, ~40% fewer DOM nodes, and only 2 idle animating composited layers. Keeping top-down flow avoids scroll-anchor regressions across all Phase 1–3 tests.
- 2026-12-04: Kept `offscreen/offscreen.html` open for the browser session (via `keep-alive` when connected and removing `closeDocument()` in `runInOffscreen`) so Chromium/Edge does not revoke `FileSystemDirectoryHandle` grants every time the side panel closes or switches websites; added `maybeAutoReconnect()` inside Store / Save Tab / Card Action click gestures and hid `#banner-reconnect` when `queue === 0` (replacing it with a subtle clickable `<folder> · Sync` footer button so the user is never nagged on reopen across websites).

## Proposals
_(none)_

## Known issues
- `panel/panel.js` is 410 lines and `panel/ui/cards.js` is 330 lines (slightly above the ~300-line guideline due to wiring all Phase 1–3 handlers and card variants cleanly without introducing extra indirection).
