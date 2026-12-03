# Changelog

All notable changes to **MagicBox** are documented in this file.

## [1.0.0] — 2026-12-04

### Added
- **Local-First Capture Pipeline:** Idempotent IndexedDB queue + `navigator.locks` atomic disk writer (`createWritable()`) supporting URLs, Notes, Todos, YouTube Playlists, Open-Tab Snapshots (`Tabset`), Temp Secrets, Files, and Images (including web-dragged `<img>`).
- **Tactile Daylight & Physical Mechanics UI:**
  - `16px` drafting-paper canvas (`#FAF7F0`), chalk-white cards (`#FFFFFF`), intentional border-weight hierarchy (`1.5px` resting → `2px` espresso ink on hover), and instant-depress 3D-lipped push buttons.
  - Animated wire-rim-glasses crate mascot with matching `16/32/48/128px` toolbar icons, scroll compaction, whole-panel drop chute, and speech-bubble warnings.
  - Live type-reactive **Store** button (`Store Link`, `Store Note`, `Store Todo`, `Store List`, `Store Tabs`, `Store Temp`), live item count search placeholder, empty-state quick starters, and `?` Shortcuts dialog.
- **Unified Dynamic Inline Edit Tray:** Double-click any card heading (or click Edit) to modify headings and contents tailored to every type without altering file structure on disk.
- **Expiring Temp Credentials:** Optional heading input, `5m / 20m / 1h / 1d` TTL, `+20m` extend, `••••••••` masking, live amber indicator dot on the `Temp` tab, permanent purge on expiry, and optional 30 s SHA-256 verify-before-clear clipboard purge.
- **1-Click Browser Automation & Drive Sync:** `Alt+Shift+M`, `Alt+Shift+S`, `Send to MagicBox` context menu, `Save Current Tab`, `Save All Tabs`, and optional one-way copy to a **Google Drive for desktop** folder with 3-step lock-retry backoff.
- **Quiet Reconnect UX:** Session-persistent offscreen anchor + click-gesture `maybeAutoReconnect()` + subtle `<folder> · Sync` footer pill when `queue === 0`.

### Verified Performance (Microsoft Edge 158, 400×800)
- `0.23%` steady-state idle CPU · `1` idle GPU animating layer · `~147 ms` reload with 5,000 items · `0` console/SW errors across all Phase 1–3 Node & Edge E2E suites.
