# Contributing to MagicBox

Thank you for checking out **MagicBox**! Keep contributions focused, lightweight, and faithful to the project's zero-dependency philosophy.

## Architecture & Rules
- **No build step:** Plain JavaScript ES modules, HTML, and CSS only. Never introduce npm runtime packages, bundlers, frameworks, or TypeScript.
- **Load unpacked locally:** Open `chrome://extensions` or `edge://extensions`, enable **Developer mode**, and click **Load unpacked** on the repository root.
- **Filesystem boundary:** All File System Access API calls stay strictly inside extension documents (`core/storage.js`, `core/writer.js`, `panel/`, `offscreen/`). `background/service-worker.js` never touches local disk handles.
- **Filename & write safety:** Every created filename must pass through `sanitizeFilename()` (`core/util.js`). Always use `createWritable()` atomic swaps and preserve existing comments/docstrings.
- **UI & motion craft (`docs/DESIGN.md`):** Follow the Tactile Daylight & Physical Mechanics system (`panel/theme.css`). Animate **only** `transform` and `opacity`, keep idle GPU layers `<= 6`, and ensure motion pauses when hidden or under `prefers-reduced-motion`.
- **Secrets rule:** Never `console.log`, toast, or send `Temp` item content to Google Drive.

## Pre-PR Verification
Before opening a pull request, verify every `.js` file parses cleanly and load the extension unpacked with zero console errors:

```powershell
Get-ChildItem -Recurse -Filter *.js | ForEach-Object { node --check $_.FullName; if ($LASTEXITCODE -ne 0) { exit 1 } }
```

Reference [docs/SRS.md](docs/SRS.md) and [docs/DECISIONS.md](docs/DECISIONS.md) before proposing new features.
