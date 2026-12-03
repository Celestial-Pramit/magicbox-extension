# DECISIONS — review log for SRS v1.0 → v1.1

Two independent reviews of v1.0 were evaluated (R1 = GPT review, R2 = Google deep-research review) against the owner's real need: a **simple personal daily tool**, own PC, no security concern, no publishing. Rule used: keep anything that prevents data loss or a feature that silently does not work; reject anything that adds machinery without a daily benefit.

**For AI agents:** items under REJECTED are final. Do not re-add them unless the owner asks.

## ACCEPTED (now in SRS v1.1)

| Source | Idea | Where | Why kept |
|---|---|---|---|
| R1 | Folder I/O belongs in extension documents, not the service worker | D4, §4 | Worker cannot request permission; avoids "works once, fails after restart" |
| R1+R2 | Queue must hold binary files → IndexedDB, not `chrome.storage.local` | D5, §7 | `chrome.storage` is JSON-only; big drops would crash/slow it (v1.0 bug) |
| R1 | Idempotent capture: fixed id + fixed target path, check-before-write, dequeue last | §7 | Crash between write and index update would duplicate files |
| R1 | Tag Temp as convenience storage, not a password manager; no Drive/logs for Temp | §1, FR-5/25, AGENTS | Free, honest, prevents accidental cloud push |
| R1+R2 | Clipboard clear must verify the clipboard still holds the copied secret | FR-24 | Otherwise it erases something the owner copied later |
| R1 | Metadata must be recoverable; binaries had metadata only in the index | D7, §5.3 | v1.0 contradiction (index "rebuildable" but held unique data) |
| R1 | Add `tabset` type for Save all tabs | §6 | v1.0 type enum had a gap |
| R1 | Expiry timestamp authoritative; hide expired immediately; check on open/startup/alarm | FR-23 | Browser may be closed or asleep |
| R1 | Drive status must not claim cloud sync happened | FR-27 | Extension only copies into the Drive-for-desktop folder |
| R1 | Trash view with Restore; Pinned filter | FR-12, FR-15 | Cheap, prevents accidental loss |
| R1 | Serialize writes (one write chain) | §4, §7 | Prevents races (double drops, todo ticks) |
| R1 | Remove `activeTab`; review permissions | §12 | Redundant with `tabs` + host permissions |
| R1 | Test cases: crash, disconnected big file, disk full, simultaneous drops, clipboard race | §11 | Cover the real failure modes |
| R2 | Offscreen document as background writer for closed-panel expiry/flush | §4, Phase 2 | Without it a "20 min" Temp password stays on disk until the panel opens. **Modified:** Phase 2 (not Phase 1) and with a defined fallback |
| R2 | Cap per-item indexed text (4 KB) | FR-13, FR-21 | Keeps index small and fast |
| R2 | Boot UI from an IndexedDB index | D6, NFR-1 | Instant start, works while disconnected. **Modified:** went further — no `index.json` on disk at all (simpler) |
| R2 | Rely on `createWritable()` atomicity, drop manual temp+rename | D9 | Less code, fewer security prompts |
| R2 | Trash names `<id>__<name>` + `trash.json` | §5.4 | Same-named files from different months would collide |
| R2 | Raise minimum to Chromium ≥ 122; "Allow on every visit" onboarding tip | D1, §3 | Persistent folder permission removes most re-grant annoyance |
| R2 | `sidePanel.open()` synchronously first; `setPanelBehavior` | §14 | Classic bug: panel silently doesn't open from the shortcut |
| R2 | No tab-strip drags; web-dragged `<img>` fetched into Images; read `DataTransfer` synchronously; `dragDepth` counter | FR-1/2/2b | Real silent failures |
| R2 | Strict `sanitizeFilename()` (`~`, `\p{Cf}`/ZWJ emoji, UTF-8 byte limit, reserved names, blocked extensions) | §5.5 | Chromium rejects names the OS accepts; YouTube titles trigger it |
| R2 | `chrome.alarms` for expiry and clipboard timer | FR-23/24 | `setTimeout` dies with the panel/worker |
| R2 | Frontmatter as one JSON value per key; closing `---` on its own line | §5.2 | Titles with `:`/`#`/quotes break naive YAML |
| R2 | `updated` field; URL normalization; strict todo regex (`todo:` needs colon) | §5.2, §6 | Duplicate bump needs a sort key; avoids false todos |
| R2 | YouTube oEmbed; 64 KB / 5 s / text-html cap for title fetch | §8.2 | Reliable titles, bounded fetch |
| R2 | Open local files via `createObjectURL` | FR-14b | Concrete, works for PDF/images |
| R2 | Drive: "Available offline" tip, 3-try retry on lock errors, one-way push, Temp excluded | §8.5 | Real Drive-for-desktop behavior |
| R2 | Orb: animate only `transform`/`opacity`; pause when hidden | §13 | Meets idle-CPU target |
| R2 | Clean one-to-one FR → phase allocation; FR-34 (Collections) moved to non-goals | §10 | v1.0 had unassigned and duplicated FRs |
| R2 | Root `AGENTS.md` | AGENTS.md | Works with Antigravity and most agents |

## MODIFIED (taken in simpler form)

| Idea | Change |
|---|---|
| R2 dual-track pipeline with OPFS binary queue | Replaced by **one** IndexedDB queue that stores Blobs; stream directly to disk when connected. Same safety, one mechanism |
| R2/R1 sidecar metadata files for binaries | One `_meta/binary-meta.json` instead of a `.json` beside every file (keeps Explorer folders clean) |
| R1 "warn before saving a secret" | One-time notice on first Temp use only |
| R1 larger queue rules (retry counts, status, capacity UI) | `tries`, `lastError`, 500 MB cap, footer count — nothing more |
| R2 explicit file-size promise | "No limit when connected; cap only for the disconnected queue" |

## REJECTED (do not build)

| Source | Idea | Why rejected for this owner |
|---|---|---|
| R1 | Optional encryption (Web Crypto) | Owner explicitly does not need security; adds key management |
| R1 | Quick-capture command palette | `Alt+Shift+S`, context menu and the side panel already cover it |
| R1 | Storage dashboard / usage charts | Footer with queue count is enough |
| R1 | Import existing Markdown, export selected | Items are already plain files in a folder |
| R1 | Recently opened, drag card to other category, Markdown preview/editor | Not a daily-hassle need; plain textarea is enough |
| R1 | Chrome *and* Edge must both pass every test | Owner uses one browser; the other is best-effort |
| R1 | Optional host permissions to minimize trust surface | Personal unpacked extension; `<all_urls>` is simpler |
| R1 | Sidecar `.json` per binary, sync-status state machine for Drive | Over-engineered; see MODIFIED |
| R2 | OPFS streaming queue | One IndexedDB queue is enough |
| R2 | `index.json` on disk, debounced flushes, IndexedDB full-text mirror | No disk index at all; 4 KB `searchText` in the IndexedDB index |
| R2 | `_meta/settings.json` mirror of settings | Settings only in `chrome.storage.local` |
| R2 | Service-worker clipboard write (Chrome 157+), `sidePanel.close`/`onOpened` toggle (Chrome 141+), `chrome.offscreen.hasDocument` (Chrome 150+) | Version-specific claims not verified; design avoids depending on them |
| R2 | `.agents/rules/*.md` with YAML triggers, `.agents/skills/verify-phase` | Tool-specific details not verified; root `AGENTS.md` + `PROGRESS.md` are portable and enough |
| R2 | Offscreen document in Phase 1 | Phase 1 stays small; offscreen arrives in Phase 2 |
| Both | AI categorization, accounts, sync, backend, collections, sharing | Out of vision |

## Notes on source quality
Both reviews found the same core flaw (queue in `chrome.storage.local` plus service-worker disk writes). R1 is stronger on data integrity and product tests, weaker on platform specifics, and over-scores itself. R2 is stronger on Chromium behavior but proposes extra machinery (OPFS, disk index, tool-specific rule files) and cites version numbers that were not verified; those were not adopted as dependencies.

---

## v1.0.0 Public Release Addendum (Owner-Approved)

| Change | Rationale |
|---|---|
| Open-source MIT release (`v1.0.0`) on GitHub (`@Celestial-Pramit`) | Shipped clean Load-Unpacked distribution + release archive while keeping zero external runtime dependencies or telemetry. |
| **Tactile Daylight & Physical Mechanics** visual system (`docs/DESIGN.md`) | Replaced dark glow aesthetics with drafting-paper canvas, architectural border-weight hierarchy, 3D-lipped buttons, wire-rim-glasses crate mascot, and type-reactive **Store** button (~`0.23%` idle CPU, `1` GPU layer). |
| Unified dynamic inline Edit Tray (heading + content across all 8 types) | Lets users rename headings or update URLs/notes/todos/playlists/Temp secrets cleanly in place without editing raw `.md` files manually. |
| Quiet Reconnect UX + session-persistent offscreen anchor | Eliminated recurring "Vault paused" nags when closing/reopening the side panel across tabs (`queue === 0` shows a quiet `<folder> · Sync` pill + gesture auto-reconnect). |
