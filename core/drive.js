// core/drive.js — Optional one-way push copy to a local Google Drive for desktop folder (FR-26..31).

import { folderForType } from './classify.js';
import { getHandle, indexGet, setHandle } from './idb.js';
import {
  getDirByPath, getFile, getRoot, hasFileSystemAccess, permissionState,
  requestRootPermission, splitRelPath, verifyRootExists, writeBlob,
} from './storage.js';
import { shortErrorMessage, uniqueName } from './util.js';
import { updateItem } from './writer.js';

const DRIVE_KEY = 'drive';
const LOCK_ERRORS = new Set(['NoModificationAllowedError', 'InvalidModificationError']);
const DEFAULT_RETRY_DELAYS = [500, 1500, 3000];

export async function pickDriveFolder() {
  if (!hasFileSystemAccess()) {
    throw new Error('File System Access API is unavailable in this browser.');
  }
  try {
    const handle = await globalThis.showDirectoryPicker({ mode: 'readwrite', id: 'magicbox-drive' });
    await setHandle(handle, DRIVE_KEY);
    return { handle, cancelled: false };
  } catch (err) {
    if (err?.name === 'AbortError') return { handle: null, cancelled: true };
    if (err?.name === 'SecurityError') {
      return {
        handle: null,
        cancelled: false,
        restricted: true,
        error: 'Pick a normal folder inside Google Drive for desktop (not a drive root).',
      };
    }
    throw err;
  }
}

export async function getDriveRoot() {
  return (await getHandle(DRIVE_KEY)) || null;
}

export async function requestDrivePermission(handle) {
  return requestRootPermission(handle);
}

export async function getDriveStatus() {
  const handle = await getDriveRoot();
  if (!handle) return { status: 'none', handle: null, name: '' };
  const perm = await permissionState(handle);
  if (perm !== 'granted') return { status: 'permission-needed', handle, name: handle.name || 'Drive' };
  const exists = await verifyRootExists(handle).catch(() => false);
  if (!exists) return { status: 'missing', handle, name: handle.name || 'Drive' };
  return { status: 'connected', handle, name: handle.name || 'Drive' };
}

/** Retry transient Drive-for-desktop sync locks with 0.5 s / 1.5 s / 3 s backoff (FR-28). */
export async function writeWithDriveRetry(fn, { delays = DEFAULT_RETRY_DELAYS } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (!LOCK_ERRORS.has(err?.name)) throw err;
      lastErr = err;
      if (attempt < delays.length) {
        await new Promise((r) => setTimeout(r, delays[attempt]));
      }
    }
  }
  const busy = new Error('Drive folder busy — retry');
  busy.code = 'DRIVE_BUSY';
  busy.cause = lastErr;
  throw busy;
}

/** One-way copy of a local MagicBox item to <Drive>/<Type>/<filename> (never Temp). */
export async function sendItemToDrive(itemId, { delays = DEFAULT_RETRY_DELAYS } = {}) {
  const row = await indexGet(itemId);
  if (!row) return { ok: false, error: 'Item not found' };
  if (row.type === 'temp') return { ok: false, skipped: true, reason: 'temp-excluded' };

  const localRoot = await getRoot();
  if (!localRoot || (await permissionState(localRoot)) !== 'granted' || !(await verifyRootExists(localRoot).catch(() => false))) {
    return { ok: false, code: 'LOCAL_DISCONNECTED', error: 'Reconnect local MagicBox folder first' };
  }

  const drive = await getDriveStatus();
  if (drive.status === 'none') return { ok: false, code: 'NO_DRIVE_FOLDER', error: 'Choose a Drive folder in Settings' };
  if (drive.status === 'permission-needed') return { ok: false, code: 'DRIVE_PERMISSION', error: 'Reconnect Drive folder in Settings' };
  if (drive.status === 'missing') return { ok: false, code: 'DRIVE_MISSING', error: 'Drive folder not found — pick it again' };

  const localFile = await getFile(localRoot, row.path);
  const typeFolder = folderForType(row.type);
  const baseName = row.originalName || splitRelPath(row.path).fileName;

  let destPath = '';
  try {
    await writeWithDriveRetry(async () => {
      const destDir = await getDirByPath(drive.handle, typeFolder, true);
      const finalName = await uniqueName(destDir, baseName, 'paren', 200);
      destPath = `${typeFolder}/${finalName}`;
      await writeBlob(drive.handle, destPath, localFile);
    }, { delays });
  } catch (err) {
    return {
      ok: false,
      code: err?.code || 'DRIVE_WRITE_ERROR',
      error: err?.code === 'DRIVE_BUSY' ? 'Drive folder busy — retry' : shortErrorMessage(err),
    };
  }

  const updated = await updateItem(itemId, ({ meta, body }) => ({
    meta: { ...meta, drive: true },
    body,
  }), { touchUpdated: false });

  return { ok: true, destPath, item: updated };
}

/** Bulk copy selected items to Drive, always skipping Temp items (FR-30). */
export async function sendItemsToDrive(itemIds, opts = {}) {
  const sentIds = [];
  const failedIds = [];
  const skippedIds = [];
  let lastError = null;
  let needConfig = null;

  for (const id of itemIds) {
    const res = await sendItemToDrive(id, opts);
    if (res.skipped) {
      skippedIds.push(id);
    } else if (res.ok) {
      sentIds.push(id);
    } else {
      failedIds.push(id);
      lastError = res.error;
      if (['NO_DRIVE_FOLDER', 'DRIVE_PERMISSION', 'DRIVE_MISSING'].includes(res.code)) {
        needConfig = res.code;
        break;
      }
    }
  }
  return { sentIds, failedIds, skippedIds, lastError, needConfig };
}
