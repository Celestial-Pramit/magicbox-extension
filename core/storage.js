// core/storage.js — File System Access API wrapper: root folder, reads, atomic writes, Trash.
// Must ONLY be imported in extension documents (side panel / offscreen), never the service worker.

import { getHandle, setHandle } from './idb.js';
import { nowIso, sanitizeFilename, uniqueName } from './util.js';

export const META_DIR = '_meta';
export const TRASH_DIR = '_meta/trash';
export const TRASH_JSON = '_meta/trash.json';

export function hasFileSystemAccess() {
  return typeof globalThis.showDirectoryPicker === 'function';
}

/** Open Chromium's folder picker and store the granted handle in IndexedDB. */
export async function pickRoot() {
  if (!hasFileSystemAccess()) {
    throw new Error('File System Access API is unavailable in this browser.');
  }
  try {
    const handle = await globalThis.showDirectoryPicker({ mode: 'readwrite', id: 'magicbox' });
    await handle.getDirectoryHandle(META_DIR, { create: true });
    await setHandle(handle, 'root');
    return { handle, cancelled: false };
  } catch (err) {
    if (err?.name === 'AbortError') {
      return { handle: null, cancelled: true };
    }
    if (err?.name === 'SecurityError') {
      return {
        handle: null,
        cancelled: false,
        restricted: true,
        error: 'Pick a normal folder (not Desktop, Documents, Downloads, or a drive root).',
      };
    }
    throw err;
  }
}

export async function getRoot() {
  return (await getHandle('root')) || null;
}

export async function permissionState(handle) {
  if (!handle) return 'none';
  return handle.queryPermission({ mode: 'readwrite' });
}

/** Request readwrite permission; MUST be invoked directly inside a user click handler. */
export async function requestRootPermission(handle) {
  if (!handle) return 'denied';
  return handle.requestPermission({ mode: 'readwrite' });
}

/** Verify the underlying folder still exists on disk (false if deleted or moved). */
export async function verifyRootExists(handle) {
  if (!handle) return false;
  try {
    await handle.entries().next();
    return true;
  } catch (err) {
    if (err?.name === 'NotFoundError') return false;
    throw err;
  }
}

export function splitRelPath(relPath) {
  const parts = String(relPath).split('/').filter(Boolean);
  const fileName = parts.pop() || '';
  return { dirPath: parts.join('/'), fileName };
}

/** Walk a slash-separated relative directory path from root, optionally creating segments. */
export async function getDirByPath(root, relDirPath, create = false) {
  let dir = root;
  const parts = String(relDirPath || '').split('/').filter(Boolean);
  for (const part of parts) {
    dir = await dir.getDirectoryHandle(part, { create });
  }
  return dir;
}

export async function getFileHandleByPath(root, relPath, create = false) {
  const { dirPath, fileName } = splitRelPath(relPath);
  if (!fileName) throw new Error(`Invalid file path: ${relPath}`);
  const dir = await getDirByPath(root, dirPath, create);
  return dir.getFileHandle(fileName, { create });
}

export async function fileExists(root, relPath) {
  try {
    await getFileHandleByPath(root, relPath, false);
    return true;
  } catch (err) {
    if (err?.name === 'NotFoundError') return false;
    throw err;
  }
}

export async function getFile(root, relPath) {
  const fh = await getFileHandleByPath(root, relPath, false);
  return fh.getFile();
}

export async function readText(root, relPath) {
  const file = await getFile(root, relPath);
  return file.text();
}

/** Write text atomically using createWritable() with abort() cleanup on error. */
export async function writeText(root, relPath, text) {
  const fh = await getFileHandleByPath(root, relPath, true);
  const writable = await fh.createWritable();
  let closed = false;
  try {
    await writable.write(text);
    await writable.close();
    closed = true;
  } finally {
    if (!closed) {
      await writable.abort().catch(() => {});
    }
  }
}

/** Stream a Blob/File to disk without buffering the whole payload in memory. */
export async function writeBlob(root, relPath, blob) {
  const fh = await getFileHandleByPath(root, relPath, true);
  const writable = await fh.createWritable();
  let completed = false;
  try {
    // pipeTo() closes the destination writable stream automatically upon completion.
    await blob.stream().pipeTo(writable);
    completed = true;
  } finally {
    if (!completed) {
      await writable.abort().catch(() => {});
    }
  }
}

export async function removeFile(root, relPath, { ignoreMissing = true } = {}) {
  const { dirPath, fileName } = splitRelPath(relPath);
  if (!fileName) return;
  try {
    const dir = await getDirByPath(root, dirPath, false);
    await dir.removeEntry(fileName);
  } catch (err) {
    if (ignoreMissing && err?.name === 'NotFoundError') return;
    throw err;
  }
}

export async function readTrash(root) {
  try {
    const raw = await readText(root, TRASH_JSON);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    if (err?.name === 'NotFoundError') return [];
    if (err instanceof SyntaxError) return [];
    throw err;
  }
}

export async function writeTrash(root, records) {
  await writeText(root, TRASH_JSON, JSON.stringify(records, null, 2));
}

async function moveFileHandle(root, srcRelPath, destDir, destName, destRelPath) {
  const { dirPath: srcDirPath, fileName: srcName } = splitRelPath(srcRelPath);
  const srcDir = await getDirByPath(root, srcDirPath, false);
  const fh = await srcDir.getFileHandle(srcName, { create: false });
  if (typeof fh.move === 'function') {
    try {
      await fh.move(destDir, destName);
      return;
    } catch {
      // Fall back to stream copy + remove if move() is unsupported across handles.
    }
  }
  const file = await fh.getFile();
  await writeBlob(root, destRelPath, file);
  await srcDir.removeEntry(srcName);
}

/** Move an item file into _meta/trash/<id>__<filename> and record it in _meta/trash.json. */
export async function moveToTrash(root, relPath, id, meta) {
  const { fileName } = splitRelPath(relPath);
  const trashDir = await getDirByPath(root, TRASH_DIR, true);
  const baseTrashName = sanitizeFilename(`${id}__${fileName}`, { maxBytes: 200, keepExtension: true });
  const trashName = await uniqueName(trashDir, baseTrashName, 'paren', 200);
  const trashRelPath = `${TRASH_DIR}/${trashName}`;

  if (await fileExists(root, relPath)) {
    await moveFileHandle(root, relPath, trashDir, trashName, trashRelPath);
  }

  const record = {
    id,
    trashName,
    originalRelPath: relPath,
    deletedAt: nowIso(),
    meta,
  };
  const records = await readTrash(root);
  records.unshift(record);
  await writeTrash(root, records);
  return record;
}

/** Restore a trashed file back to its original path (resolving collisions if occupied). */
export async function restoreFromTrash(root, trashId) {
  const records = await readTrash(root);
  const idx = records.findIndex((r) => r.id === trashId);
  if (idx < 0) throw new Error('Trash item not found');
  const record = records[idx];

  const { dirPath, fileName } = splitRelPath(record.originalRelPath);
  const targetDir = await getDirByPath(root, dirPath, true);
  const style = record.originalRelPath.endsWith('.md') ? 'dash' : 'paren';
  const finalName = await uniqueName(targetDir, fileName, style, 200);
  const restoredRelPath = dirPath ? `${dirPath}/${finalName}` : finalName;
  const trashRelPath = `${TRASH_DIR}/${record.trashName}`;

  if (await fileExists(root, trashRelPath)) {
    await moveFileHandle(root, trashRelPath, targetDir, finalName, restoredRelPath);
  }

  records.splice(idx, 1);
  await writeTrash(root, records);
  return { record, restoredRelPath };
}

export async function deleteTrashForever(root, trashId) {
  const records = await readTrash(root);
  const idx = records.findIndex((r) => r.id === trashId);
  if (idx < 0) return false;
  const [record] = records.splice(idx, 1);
  await removeFile(root, `${TRASH_DIR}/${record.trashName}`, { ignoreMissing: true });
  await writeTrash(root, records);
  return true;
}

export async function emptyTrash(root) {
  try {
    const trashDir = await getDirByPath(root, TRASH_DIR, false);
    const names = [];
    for await (const [name] of trashDir.entries()) {
      names.push(name);
    }
    for (const name of names) {
      await trashDir.removeEntry(name, { recursive: true }).catch(() => {});
    }
  } catch (err) {
    if (err?.name !== 'NotFoundError') throw err;
  }
  await writeTrash(root, []);
}

/** Purge trash entries older than retentionDays (default 30) on panel open. */
export async function purgeOldTrash(root, retentionDays = 30) {
  const records = await readTrash(root);
  if (!records.length) return 0;
  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const kept = [];
  let purged = 0;
  for (const record of records) {
    const ts = new Date(record.deletedAt).getTime();
    if (!Number.isNaN(ts) && ts < cutoff) {
      await removeFile(root, `${TRASH_DIR}/${record.trashName}`, { ignoreMissing: true });
      purged++;
    } else {
      kept.push(record);
    }
  }
  if (purged > 0) {
    await writeTrash(root, kept);
  }
  return purged;
}
