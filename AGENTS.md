# AGENTS.md — MagicBox

You are an AI coding agent in the project folder of **MagicBox**: an open-source local-first Chromium (Chrome/Edge) Manifest V3 side-panel extension by Pramit Datta (`@Celestial-Pramit`). It is a Tactile Daylight desk-box companion (`docs/DESIGN.md`) where users drag/paste/type URLs, notes, todos, YouTube playlists, short-lived secrets and files, saved as organized plain files in a local folder with optional one-way Google Drive copy.

You need no extra prompt. Follow this file, then the SRS.

## Startup procedure (every session, automatically)

1. Read `docs/SRS.md` fully. It is the authority on **what** to build.
2. Read `docs/DECISIONS.md`. It lists ideas that were reviewed and **rejected**. Do not re-add them.
3. Read `PROGRESS.md`. The **current phase** is the first phase whose status is not `DONE`.
4. If the folder has no code yet, create the scaffold from SRS §12 first.
5. Build **only** the current phase's scope (SRS §10). Finish any unchecked items in `PROGRESS.md` before anything new.
6. When coding is done, verify against that phase's acceptance tests (SRS §11). Anything you cannot verify without a real browser goes to `PROGRESS.md → Owner must test` as short numbered steps.
7. Update `PROGRESS.md` (checkboxes, date, what changed, known issues). Set the phase status to `READY FOR OWNER TEST`. **Stop.** Do not start the next phase until the owner sets it to `DONE` or tells you so.

## Hard rules

- **Stack:** plain JavaScript ES modules, HTML, CSS. No npm packages, no bundler, no framework, no build step, no TypeScript. Must load via `chrome://extensions → Developer mode → Load unpacked` on the project root.
- **Scope:** implement what the SRS says. Do not add features, libraries, or architecture changes on your own. If you believe the design is wrong, do not implement the change: write a short proposal under `PROGRESS.md → Proposals` (problem, option, cost) and continue with the SRS version.
- **Simplicity wins:** when two options both satisfy the SRS, pick the simpler one and note it in `PROGRESS.md → Decisions`. Do not ask the owner things you can decide yourself.
- **File size:** each source file ≤ ~300 lines, with a short header comment saying what it does. Comment non-obvious browser workarounds with the reason.
- **Filesystem access** (File System Access API: folder picker, permission requests, reads, writes) happens only in extension *documents* (side panel, offscreen document), through `core/storage.js` and `core/writer.js`. The service worker never touches the folder.
- **Never lose a capture.** Every capture gets a permanent id and goes through the idempotent pipeline (SRS §7). A capture is shown as saved only after the file exists on disk.
- **Secrets:** never `console.log` Temp item content. Temp items never go to Drive and never appear in logs, toasts or error messages.
- **Errors:** every FSA / network / storage call is wrapped; failures become a short toast and a state in the UI (SRS §15), never a silent failure or a crash.
- **UI language:** English, short labels. Tactile Daylight theme per `docs/DESIGN.md` and SRS §13.
- **Git:** if a git repo exists, commit after each logical step with message `P<phase>: <what>`.

## Platform gotchas you must respect (details in SRS §14)

1. In `chrome.commands.onCommand` call `chrome.sidePanel.open({ windowId: tab.windowId })` as the **first synchronous line**, before any `await` (the user-gesture token expires).
2. Call `chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true })` on install/startup.
3. In the `drop` handler read `dataTransfer.files`, `getData(...)`, and `items` **synchronously** into local variables before any `await`.
4. All filenames pass through `sanitizeFilename()` (SRS §5.5). Chromium rejects names the OS accepts (`~`, invisible format chars, reserved names, `.lnk/.url/.ini` …).
5. Use `createWritable()` for writes (it is already atomic). No manual temp-file-and-rename.
6. Do not rely on `setTimeout` for anything that must outlive the panel; use `chrome.alarms` (min 30 s).
7. Use `navigator.locks` ('magicbox-flush') so panel and offscreen document never flush the queue at the same time.
8. Animate only `transform` and `opacity`. Never animate `filter: blur()` or gradient angles.

## Project map

```
AGENTS.md          this file
PROGRESS.md        live state: phase status, checklists, decisions, proposals
docs/SRS.md        full requirements (authority)
docs/DESIGN.md     visual system: thesis, tokens, component & motion rules
docs/DECISIONS.md  review log: accepted / rejected ideas and why
CHANGELOG.md       version history (v1.0.0+)
SECURITY.md        privacy stance, permissions audit & reporting
CONTRIBUTING.md    developer setup & coding guidelines
manifest.json, background/, panel/, offscreen/, core/, icons/   the extension (SRS §12)
```

## Definition of Done for a phase

All phase items implemented, acceptance tests either verified or listed under `Owner must test`, `PROGRESS.md` updated, extension still loads with zero console errors on a fresh profile, and no out-of-scope code added.
