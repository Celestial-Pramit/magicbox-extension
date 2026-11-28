# MagicBox Design System (`Tactile Daylight & Physical Mechanics`)

> **Design thesis:** MagicBox is a tactile daylight desk box—warm cream paper (`#FAF7F0`), chalk-white index cards (`#FFFFFF`), solid `2px` espresso ink borders (`#1B1918`), and chunky 3D-lipped push buttons that physically depress on click, paired with an expressive glasses-wearing crate mascot and honest local-first telemetry.

## 1. Visual Tokens (`panel/theme.css`)
- **Surfaces:** `--paper: #FAF7F0` (canvas), `--parchment: #F3EFE5` (recessed chips/pills), `--surface: #FFFFFF` (cards, capture dock, dialogs), `--card-hover: #FFFDF8`.
- **Structural Ink & Rules:** `--ink: #1B1918` (`2px solid` borders, headings, strokes, hard card bevels), `--ink-soft: #44403C`, `--muted: #57534E` (> 7:1 contrast on white/paper), `--unrecorded: #94A3B8` (dashed wireframe empty/pending slots), `--rule: #E2DDD2`.
- **Semantic Accents (+ 3D Lip Shades):**
  - **Canopy Green** `#2D9D67` (`#1D6B45`): Primary **Store** button, **Todos**, connected status, ON toggles, Drive-copied stamp.
  - **Cobalt Blue** `#3478F6` (`#2151AD`): **Links / Tabsets**, active filter tab, Undo & bulk Drive actions.
  - **Roast Coral** `#ED644A` (`#B83E20`): **Playlists**, destructive actions (Delete, Empty Trash, Rebuild Index), error states.
  - **Amber Telemetry** `#F5B841` (`#B7791F`): **Temp** secrets, countdown badges, disconnected & queued badges.
  - **Berry** `#6D5BD0` (`#4C3B9E`) for **Notes** · **Slate** `#64748B` (`#475569`) for **Files / Images**.
- **Typography:** 100% offline system geometric display/UI stack (`Segoe UI Variable` / `system-ui`) + monospace (`Cascadia Mono` / `Consolas`) with `tabular-nums` (`.tnum`) for counts, timers, and timestamps.

## 2. Signature Components
- **Mascot Crate Vessel (`panel/orb.css`, `panel/ui/orb.js`):** Flat-vector illustrated desk crate wearing oversized wire-rim spectacles and tiny red sneakers (`2px` `#1B1918` strokes) alongside `MAGICBOX.` + live mood badge (`Ready`, `Open!`, `Queued`, `Paused`). Hinged lid pops open on drag-hover, squishes/chomps on save (400 ms), switches to worried X-eyes on disconnect, and compacts smoothly on list scroll via `IntersectionObserver` (`body.is-scrolled`).
- **3D-Lipped Push Buttons (`panel/components.css`):** `2px solid #1B1918` border + `3px` solid lip (`box-shadow: 0 3px 0 0 <lip>`). On `:active`, immediately compresses (`transform: translateY(2px); box-shadow: 0 1px 0 0 <lip>`) with zero transition lag.
- **Navigation (`320–480px` zero-overflow):** Chalk-white search input with `/` keycap + 3 ink-bordered utility icon buttons (`Playlists`, `Pinned`, `Trash`) and 6 primary filter tabs (`All · Links · Notes · Todos · Files · Temp`) that snap to Cobalt Blue when active.
- **Physical Index Cards (`panel/ui/cards.js`):** Chalk-white `#FFFFFF`, `2px solid #1B1918`, `0 3px 0 0 #1B1918` hard bevel, `5px` left type stripe, `contain: layout paint; content-visibility: auto`. Full-width preview at rest; snappy solid-background hover actions reveal in `.card__meta-row` only—never covering titles or timestamps.
- **Honest Dashed Slots:** Empty vault and queued/pending cards render with `2px dashed #94A3B8` borders over `#FAF7F0` paper so empty/unwritten state is visually unmistakable.
- **Docked Single-Slot Toast & Hardware Privacy Vault Settings:** Toast docks above the footer (`role="status"`, never covers cards). Settings features stacked white rows separated by `2px` ink dividers, a `🔒 Local-First · Private by Default` badge, and chunky Canopy Green physical toggle switches.

## 3. Motion, Performance & Anti-Patterns
- **GPU-only:** Animate **only** `transform` and `opacity` (1 idle GPU layer; budget ≤ 6). Pause on `visibilitychange` (`hidden`), `prefers-reduced-motion`, or Settings → Animations off.
- **Anti-patterns (forbidden):** Dark-mode neon/cyan/purple glows, ambient gradient blurs, translucent glassmorphism (`backdrop-filter`), soft drop-shadow gradients, emojis as UI chrome, or > 6 text tabs in one row.
