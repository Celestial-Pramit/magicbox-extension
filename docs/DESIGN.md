# MagicBox Design System (`Tactile Daylight & Physical Mechanics`)

> **Design thesis:** MagicBox is a tactile daylight desk instrument built on warm drafting paper (`#FAF7F0`), chalk-white index cards (`#FFFFFF`), intentional espresso-ink border weights (`#1B1918`), and 3D-lipped push buttons that snap cleanly on press—paired with a wire-rim-glasses crate mascot and live type-reactive controls.

## 1. Visual Tokens (`panel/theme.css`)
- **Surfaces:** `--paper: #FAF7F0` with static `16px × 16px` drafting dot grid (`radial-gradient`), `--parchment: #F3EFE5`, `--surface: #FFFFFF`, `--card-hover: #FFFDF8`.
- **Border-Weight Hierarchy:** Primary interactive modules (capture dock, dialogs, 3D buttons, active tabs, toasts) carry `--b-ink: 2px solid #1B1918`; resting cards and secondary tools use `--card-border: rgba(27, 25, 24, 0.24)` + `--card-lip: #D9D2C4`, snapping crisply to `var(--ink)` + `translateY(-1px)` on hover/focus.
- **Muted & Unrecorded:** `--ink-soft: #44403C`, `--muted: #57534E` (> 7:1 contrast), `--unrecorded: #94A3B8` (dashed wireframe empty/pending slots), `--rule: #E2DDD2`.
- **Semantic Accents (+ 3D Lip Shades):**
  - **Canopy Green** `#2D9D67` (`#1D6B45`): Default **Store** / **Todo**, connected dot, ON toggles, Drive badge.
  - **Cobalt Blue** `#3478F6` (`#2151AD`): **Links / Tabsets**, active filter tab, Undo & bulk Drive actions.
  - **Roast Coral** `#ED644A` (`#B83E20`): **Playlists**, destructive actions, error speech bubbles.
  - **Amber Telemetry** `#F5B841` (`#B7791F`): **Temp** secrets, countdown badges, live Temp tab dot, queued/Sync alerts.
  - **Berry** `#6D5BD0` (`#4C3B9E`) for **Notes** · **Slate** `#64748B` (`#475569`) for **Files / Images**.

## 2. Dynamic Signature Components
- **Mascot Vessel (`panel/orb.css`, `panel/ui/orb.js`):** Flat-vector crate mascot (`16/32/48/128px` icons match) with wire-rim specs, red sneakers, hinged lid (opens on drag, chomps on store), live mood pill, and speech-bubble warnings only when queued items need flushing.
- **Type-Reactive Store Button (`panel/panel.js`, `panel/components.css`):** Live `classify()` feedback updates `#save-btn` label (`Store Link`, `Store Note`, `Store Todo`, `Store List`, `Store Tabs`, `Store Temp`) and shifts its 3D button accent to match.
- **Unified Inline Edit Tray (`panel/ui/cards.js`):** Double-clicking any heading or clicking Edit opens a dynamic tray adapted to each item type (URL, Note, Todo lines, Playlist/Tabset URLs, Secret, or File title), hiding hover actions mid-edit.
- **Zero-Overflow Nav, Empty Starter & Shortcuts (`panel/panel.html`):** Search bar (live count placeholder) + 3 utility toggles, 6 primary tabs, 1-click empty-state starter buttons, single-slot docked toast, clickable `<folder> · Sync` footer, `?` Shortcuts dialog, and Settings modal.

## 3. Motion, Performance & Anti-Patterns
- **GPU-only:** Animate **only** `transform` and `opacity` (1 idle GPU layer; budget ≤ 6). Auto-pause when hidden, `prefers-reduced-motion`, or Settings → Animations off.
- **Forbidden:** Dark-mode neon/cyan/purple glows, ambient gradient blurs, `backdrop-filter`, soft gradient drop shadows, emojis as UI chrome, or > 6 text tabs in one row.
