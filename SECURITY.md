# Security & Privacy Policy

## Privacy Guarantee
MagicBox is **100% local-first**:
- **Zero accounts, zero analytics, zero telemetry, zero remote servers.**
- Network requests occur **only** when you save an `http(s)` link (optional YouTube oEmbed / `<title>` HTML lookup up to 64 KB with a 5 s timeout) or drag a web `<img>` directly onto the panel.
- Optional **Google Drive** support copies files locally into a **Google Drive for desktop** folder you explicitly select; MagicBox never uses OAuth tokens or calls Google Drive APIs.

## Permissions Justification (`manifest.json`)

| Permission | Purpose |
|---|---|
| `sidePanel` | Host MagicBox in Chromium's persistent side panel so drag-and-drop stays open. |
| `storage`, `unlimitedStorage` | Persist user preferences and IndexedDB offline capture queue/index safely. |
| `contextMenus` | Provide right-click **Send to MagicBox** on pages, links, selections, and images. |
| `tabs` | Enable `Alt+Shift+S`, **Save Current Tab**, **Save All Tabs**, and **Open** actions. |
| `clipboardRead`, `clipboardWrite` | Enable Copy actions and SHA-256 verify-before-clear clipboard purge 30 s after copying a Temp secret. |
| `alarms`, `offscreen` | Run reliable 1-minute Temp expiry purges, 30 s clipboard verification, and queue flushes in an extension document. |
| `host_permissions: <all_urls>` | Fetch page `<title>` metadata and drag-dropped web `<img>` bytes directly from arbitrary pages. |

## Temp Secrets Notice
- **Temp items are convenience storage in plain text on disk, not a cryptographic password manager.**
- Temp items are masked on screen (`••••••••`), never logged to console/toasts/errors, never exported to Google Drive, and permanently deleted (never moved to Trash) upon expiry.
- On Windows, copying a secret to the clipboard may still be recorded by **Windows Clipboard History (`Win+V`)** even after MagicBox clears the active clipboard.

## Reporting a Vulnerability
If you discover a security or privacy issue, please open a **GitHub Security Advisory** or an issue at https://github.com/Celestial-Pramit/magicbox-extension/issues with reproduction steps.
