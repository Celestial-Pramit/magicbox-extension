// core/expiry.js — Authoritative Temp expiry checks, countdown formatting, physical purge, and clipboard clear.

import { indexAll, indexDelete, queueAll, queueDelete } from './idb.js';
import { parseFrontmatter } from './meta.js';
import { getRoot, permissionState, removeFile, verifyRootExists } from './storage.js';
import { nowIso } from './util.js';
import { enqueueDiskOp, updateItem, withFlushLock } from './writer.js';

export function isExpired(item, now = Date.now()) {
  if (!item?.expires) return false;
  const ts = Date.parse(item.expires);
  return !Number.isNaN(ts) && ts <= now;
}

export function filterNonExpired(items, now = Date.now()) {
  return items.filter((item) => !isExpired(item, now));
}

export function formatCountdown(expiresIso, now = Date.now()) {
  const diffMs = Date.parse(expiresIso) - now;
  if (Number.isNaN(diffMs) || diffMs <= 0) return 'Expired';
  const totalSec = Math.ceil(diffMs / 1000);
  if (totalSec < 3600) {
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Store SHA-256 hash of copied Temp secret (never plaintext) and ask SW to schedule alarm. */
export async function scheduleClipboardClear(secretText, delaySec = 30) {
  if (!secretText) return;
  const hash = await sha256Hex(secretText);
  await chrome.storage.session?.set?.({ clipClear: { hash, copiedAt: Date.now() } });
  await chrome.runtime?.sendMessage?.({ type: 'schedule-clip-clear', delaySec }).catch(() => {});
}

async function readClipboardFallback() {
  if (typeof document === 'undefined' || !document.body) return null;
  const ta = document.createElement('textarea');
  ta.style.cssText = 'position:fixed;opacity:0;pointer-events:none;';
  document.body.appendChild(ta);
  ta.focus();
  let ok = false;
  try {
    ok = document.execCommand('paste');
  } catch {
    ok = false;
  }
  const val = ok ? ta.value : null;
  ta.remove();
  return val;
}

async function clearClipboardText() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText('');
      return true;
    }
  } catch {
    // Unfocused document fallback below.
  }
  if (typeof document === 'undefined') return false;
  const onCopy = (e) => {
    e.preventDefault();
    e.clipboardData?.setData('text/plain', '');
  };
  document.addEventListener('copy', onCopy, { once: true });
  try {
    return document.execCommand('copy');
  } catch {
    document.removeEventListener('copy', onCopy);
    return false;
  }
}

/** Verify clipboard still matches expectedHash before clearing it (FR-24). */
export async function verifyAndClearClipboard(expectedHash) {
  if (!expectedHash) return { cleared: false, reason: 'no-hash' };
  let current = null;
  try {
    if (navigator.clipboard?.readText) {
      current = await navigator.clipboard.readText();
    }
  } catch {
    current = await readClipboardFallback();
  }
  if (current === null || current === '') {
    return { cleared: false, reason: 'unreadable' };
  }
  const currentHash = await sha256Hex(current);
  if (currentHash !== expectedHash) {
    return { cleared: false, reason: 'changed' };
  }
  const cleared = await clearClipboardText();
  return { cleared, reason: cleared ? 'cleared' : 'write-failed' };
}

/** Permanently delete expired Temp items from queue, disk (never Trash), and index. */
export async function purgeExpiredItems(now = Date.now()) {
  return withFlushLock(() => enqueueDiskOp(async () => {
    let purged = 0;

    const queued = await queueAll();
    for (const q of queued) {
      if (isExpired(q.item, now)) {
        await queueDelete(q.id);
        await indexDelete(q.id);
        purged++;
      }
    }

    const root = await getRoot();
    const perm = root ? await permissionState(root) : 'none';
    const connected = perm === 'granted' && (await verifyRootExists(root).catch(() => false));

    const rows = await indexAll();
    for (const row of rows) {
      if (!isExpired(row, now)) continue;
      if (connected && row.path) {
        await removeFile(root, row.path, { ignoreMissing: true }).catch(() => {});
      }
      if (connected || !row.pending) {
        await indexDelete(row.id);
        purged++;
      }
    }

    if (connected) {
      try {
        const tempDir = await root.getDirectoryHandle('Temp', { create: false });
        const toDelete = [];
        for await (const [name, handle] of tempDir.entries()) {
          if (handle.kind !== 'file' || !name.endsWith('.md')) continue;
          const parsed = parseFrontmatter(await (await handle.getFile()).text());
          if (parsed.hasFrontmatter && isExpired(parsed.meta, now)) {
            toDelete.push(name);
          }
        }
        for (const name of toDelete) {
          await tempDir.removeEntry(name).catch(() => {});
          purged++;
        }
      } catch (err) {
        if (err?.name !== 'NotFoundError') throw err;
      }
    }

    try {
      globalThis.chrome?.runtime?.sendMessage?.({ type: 'update-badge' })?.catch?.(() => {});
    } catch { /* Ignore outside extension context. */ }
    return { purged };
  }));
}

export async function extendTempExpiry(id, currentExpires, minutes = 20) {
  const baseMs = Math.max(Date.now(), Date.parse(currentExpires || '') || Date.now());
  return updateItem(id, ({ meta, body }) => ({
    meta: { ...meta, expires: nowIso(baseMs + minutes * 60000) },
    body,
  }), { allowDisconnected: true });
}

export async function deleteTempItem(id, relPath, root) {
  if (root && relPath) await removeFile(root, relPath, { ignoreMissing: true }).catch(() => {});
  await queueDelete(id);
  await indexDelete(id);
}
