// core/writer.js — Idempotent capture queue, serialized disk write chain, in-place updates, and flush under navigator.locks.

import {
  avoidPlannedCollision, indexAll, indexDelete, indexGet, indexPut,
  queueAll, queueDelete, queueGet, queuePut,
} from './idb.js';
import { buildIndexRow, buildTargetPath, classify } from './classify.js';
import { parseFrontmatter, readBinaryMeta, serializeFrontmatter, updateBinaryMetaEntry } from './meta.js';
import {
  deleteTrashForever as storageDeleteTrashForever, emptyTrash as storageEmptyTrash,
  fileExists, getDirByPath, getFile, getRoot, moveToTrash, permissionState,
  readText, restoreFromTrash, splitRelPath, verifyRootExists, writeBlob, writeText,
} from './storage.js';
import { isImageMime, newId, nowIso, shortErrorMessage, uniqueName } from './util.js';

let diskChain = Promise.resolve();
const recentCaptures = new Map();
const DEDUPE_WINDOW_MS = 1500;

export function enqueueDiskOp(fn) {
  const next = diskChain.catch(() => {}).then(fn);
  diskChain = next.catch(() => {});
  return next;
}

export async function withFlushLock(fn) {
  if (globalThis.navigator?.locks?.request) return globalThis.navigator.locks.request('magicbox-flush', fn);
  return fn();
}

export async function getQueueStats() {
  const entries = await queueAll();
  return { count: entries.length, bytes: entries.reduce((s, e) => s + (Number(e.size) || 0), 0) };
}

function toBinaryMetaRecord(item) {
  return {
    id: item.id, title: item.title, originalName: item.originalName, mime: item.mime,
    size: item.size, created: item.created, updated: item.updated, tags: item.tags || [],
    pinned: Boolean(item.pinned), drive: Boolean(item.drive), source: item.source ?? null,
  };
}

function claimFingerprint(input) {
  const payload = input.file || input.blob;
  const fp = payload
    ? `bin|${input.originalName || payload.name || ''}|${payload.size ?? 0}|${input.file?.lastModified ?? 0}|${input.source || ''}`
    : `txt|${input.chipOverride || 'auto'}|${input.expires || ''}|${String(input.text ?? '')}`;
  const now = Date.now();
  for (const [k, rec] of recentCaptures.entries()) if (now - rec.ts > DEDUPE_WINDOW_MS) recentCaptures.delete(k);
  const existing = recentCaptures.get(fp);
  if (existing && now - existing.ts <= DEDUPE_WINDOW_MS) return { fp, dup: existing };
  recentCaptures.set(fp, { ts: now, item: null });
  return { fp, dup: null };
}

function buildCaptureData(input) {
  const id = newId();
  const created = nowIso();
  const payload = input.file || input.blob;
  if (payload) {
    const mime = input.mime || payload.type || 'application/octet-stream';
    const originalName = input.originalName || payload.name || '';
    const type = input.type || (isImageMime(mime, originalName) ? 'image' : 'file');
    const title = originalName || (type === 'image' ? `image-${id}` : `file-${id}`);
    const item = {
      id, type, title, originalName: originalName || title, mime, size: payload.size ?? 0,
      created, updated: created, tags: [], pinned: false, expires: null,
      source: input.source ?? null, drive: false,
    };
    return { isBinary: true, payload, item, body: null, targetPath: buildTargetPath(type, title, { id, date: created, originalName: item.originalName, mime }) };
  }

  const classified = classify(input.text, input.chipOverride || 'auto');
  const title = input.titleOverride || classified.title;
  const item = {
    id, type: classified.type, title, created, updated: created, tags: [], pinned: false,
    expires: input.expires ?? null, source: input.source ?? classified.url ?? null,
    normalizedUrl: classified.normalizedUrl ?? null, drive: false,
  };
  return {
    isBinary: false, payload: null, item, body: classified.body,
    targetPath: buildTargetPath(classified.type, title, { id, date: created }),
  };
}

function notifyBadgeUpdate() {
  try { globalThis.chrome?.runtime?.sendMessage?.({ type: 'update-badge' })?.catch?.(() => {}); } catch {}
}

async function enqueueAndIndex(entry, item, bodyText) {
  await queuePut(entry);
  await indexPut(buildIndexRow(item, entry.targetPath, bodyText, { pending: true, error: entry.lastError || null }));
}

async function isFolderConnected(root) {
  return Boolean(root) && (await permissionState(root)) === 'granted' && (await verifyRootExists(root).catch(() => false));
}

export async function captureItem(input, { queueCapMb = 500, duplicateDetection = true } = {}) {
  const { fp, dup } = claimFingerprint(input);
  if (dup) return { ok: true, deduplicated: true, item: dup.item };

  try {
    const { isBinary, payload, item, body, targetPath: initialPath } = buildCaptureData(input);
    if (!isBinary && duplicateDetection && item.normalizedUrl) {
      const existing = (await indexAll()).find((r) =>
        r.normalizedUrl === item.normalizedUrl && (!r.expires || Date.parse(r.expires) > Date.now())
      );
      if (existing) {
        const bumped = await updateItem(existing.id, ({ meta, body: oldBody }) => ({ meta, body: oldBody }), {
          touchUpdated: true, allowDisconnected: true,
        });
        recentCaptures.delete(fp);
        return { ok: true, duplicate: true, item: bumped };
      }
    }

    let targetPath = await avoidPlannedCollision(initialPath, isBinary);
    recentCaptures.set(fp, { ts: Date.now(), item });
    const root = await getRoot();
    const connected = await isFolderConnected(root);
    const capBytes = (Number(queueCapMb) || 500) * 1024 * 1024;

    if (isBinary && connected) {
      await indexPut(buildIndexRow(item, targetPath, '', { pending: true }));
      try {
        await withFlushLock(() => enqueueDiskOp(async () => {
          const { dirPath, fileName } = splitRelPath(targetPath);
          const dir = await getDirByPath(root, dirPath, true);
          targetPath = `${dirPath}/${await uniqueName(dir, fileName, 'paren', 200)}`;
          await writeBlob(root, targetPath, payload);
          await updateBinaryMetaEntry(root, targetPath, toBinaryMetaRecord(item));
          await indexPut(buildIndexRow(item, targetPath, '', { pending: false }));
        }));
        notifyBadgeUpdate();
        return { ok: true, item, path: targetPath, queued: false };
      } catch (err) {
        const reason = shortErrorMessage(err);
        if ((await getQueueStats()).bytes + item.size > capBytes) {
          await indexDelete(item.id);
          return { ok: false, error: 'queue-cap', message: 'Reconnect folder first' };
        }
        await enqueueAndIndex({
          id: item.id, targetPath, item, body: null, blob: payload, mime: item.mime,
          size: item.size, createdAt: Date.now(), tries: 1, lastError: reason,
        }, item, '');
        notifyBadgeUpdate();
        return { ok: false, queued: true, error: reason, item };
      }
    }

    const entrySize = isBinary ? item.size : new Blob([body || '']).size;
    if (isBinary && (await getQueueStats()).bytes + entrySize > capBytes) {
      recentCaptures.delete(fp);
      return { ok: false, error: 'queue-cap', message: 'Reconnect folder first' };
    }
    await enqueueAndIndex({
      id: item.id, targetPath, item, body: isBinary ? null : body,
      blob: isBinary ? payload : null, mime: isBinary ? item.mime : 'text/markdown',
      size: entrySize, createdAt: Date.now(), tries: 0, lastError: null,
    }, item, body || '');

    const flushRes = await flush();
    notifyBadgeUpdate();
    return { ok: true, item, path: targetPath, queued: flushRes.remaining > 0, flushRes };
  } catch (err) {
    recentCaptures.delete(fp);
    throw err;
  }
}

async function resolveFlushTarget(root, entry, isBinary) {
  if (!(await fileExists(root, entry.targetPath))) return { targetPath: entry.targetPath, alreadyWritten: false };
  const matches = isBinary
    ? (await getFile(root, entry.targetPath)).size === entry.size
    : parseFrontmatter(await readText(root, entry.targetPath)).meta?.id === entry.id;
  if (matches) return { targetPath: entry.targetPath, alreadyWritten: true };
  const { dirPath, fileName } = splitRelPath(entry.targetPath);
  const dir = await getDirByPath(root, dirPath, true);
  const resolved = await uniqueName(dir, fileName, isBinary ? 'paren' : 'dash', 200);
  entry.targetPath = dirPath ? `${dirPath}/${resolved}` : resolved;
  await queuePut(entry);
  return { targetPath: entry.targetPath, alreadyWritten: false };
}

export async function flush(options = {}) {
  return withFlushLock(() => enqueueDiskOp(async () => {
    const entries = await queueAll();
    const root = await getRoot();
    if (!root) return { flushed: 0, failed: 0, remaining: entries.length, status: 'no-folder' };
    if ((await permissionState(root)) !== 'granted') return { flushed: 0, failed: 0, remaining: entries.length, status: 'permission-needed' };
    if (!(await verifyRootExists(root).catch(() => false))) return { flushed: 0, failed: 0, remaining: entries.length, status: 'folder-missing' };
    if (!entries.length) return { flushed: 0, failed: 0, remaining: 0, status: 'connected' };

    let flushed = 0;
    let failed = 0;
    for (const entry of entries) {
      if (entry.item?.expires && Date.parse(entry.item.expires) <= Date.now()) {
        await queueDelete(entry.id);
        await indexDelete(entry.id);
        continue;
      }
      const isBinary = entry.item.type === 'file' || entry.item.type === 'image';
      try {
        const { targetPath, alreadyWritten } = await resolveFlushTarget(root, entry, isBinary);
        if (!alreadyWritten) {
          if (isBinary) await writeBlob(root, targetPath, entry.blob);
          else await writeText(root, targetPath, serializeFrontmatter(entry.item, entry.body ?? ''));
        }
        if (typeof options._afterWriteHook === 'function') await options._afterWriteHook(entry);
        await indexPut(buildIndexRow(entry.item, targetPath, entry.body ?? '', { pending: false }));
        if (isBinary) await updateBinaryMetaEntry(root, targetPath, toBinaryMetaRecord(entry.item));
        await queueDelete(entry.id);
        flushed++;
      } catch (err) {
        failed++;
        entry.tries = (entry.tries || 0) + 1;
        entry.lastError = shortErrorMessage(err);
        await enqueueAndIndex(entry, entry.item, entry.body ?? '');
        if (err?.name === 'NotAllowedError' || err?.name === 'NotFoundError') break;
      }
    }
    notifyBadgeUpdate();
    return { flushed, failed, remaining: (await queueAll()).length, status: 'connected' };
  }));
}

async function requireConnectedRoot() {
  const root = await getRoot();
  if (!root) throw new Error('No MagicBox folder selected');
  if ((await permissionState(root)) !== 'granted') throw new Error('Folder permission required');
  if (!(await verifyRootExists(root))) throw new Error('MagicBox folder not found');
  return root;
}

/** Atomically mutate an item on disk (or in queue if allowDisconnected), then update index. */
export async function updateItem(id, mutator, { touchUpdated = true, allowDisconnected = false } = {}) {
  return withFlushLock(() => enqueueDiskOp(async () => {
    const row = await indexGet(id);
    if (!row) throw new Error('Item not found');
    const root = await getRoot();
    const connected = await isFolderConnected(root);
    const isBinary = row.type === 'file' || row.type === 'image';

    if (connected && !row.pending && (await fileExists(root, row.path))) {
      if (isBinary) {
        const binMap = await readBinaryMeta(root);
        const curMeta = binMap[row.path] || toBinaryMetaRecord(row);
        const next = await mutator({ meta: { ...curMeta }, body: '', row });
        if (touchUpdated) next.meta.updated = nowIso();
        await updateBinaryMetaEntry(root, row.path, next.meta, { immediate: true });
        const updatedRow = buildIndexRow({ ...row, ...next.meta }, row.path, '');
        await indexPut(updatedRow);
        return updatedRow;
      }
      const parsed = parseFrontmatter(await readText(root, row.path));
      const curMeta = parsed.meta || {
        id: row.id, type: row.type, title: row.title, created: row.created, updated: row.updated,
        tags: row.tags || [], pinned: Boolean(row.pinned), expires: row.expires ?? null,
        source: row.source ?? null, drive: Boolean(row.drive),
      };
      const next = await mutator({ meta: { ...curMeta }, body: parsed.body, row });
      if (touchUpdated) next.meta.updated = nowIso();
      await writeText(root, row.path, serializeFrontmatter(next.meta, next.body ?? ''));
      const updatedRow = buildIndexRow({
        ...next.meta,
        normalizedUrl: next.meta.normalizedUrl !== undefined ? next.meta.normalizedUrl : row.normalizedUrl,
      }, row.path, next.body ?? '');
      await indexPut(updatedRow);
      return updatedRow;
    }

    if (!allowDisconnected) throw new Error('Folder permission required');
    const q = await queueGet(id);
    const curMeta = { ...(q?.item || row) };
    const next = await mutator({ meta: curMeta, body: q?.body ?? row.searchText ?? '', row });
    if (touchUpdated) next.meta.updated = nowIso();
    if (q) {
      q.item = next.meta;
      if (!isBinary && next.body !== undefined) q.body = next.body;
      await queuePut(q);
    }
    const updatedRow = buildIndexRow(next.meta, row.path, next.body ?? '', {
      pending: Boolean(row.pending), error: row.error || null,
    });
    await indexPut(updatedRow);
    return updatedRow;
  }));
}

export async function deleteItem(id) {
  return withFlushLock(() => enqueueDiskOp(async () => {
    const root = await requireConnectedRoot();
    const row = await indexGet(id);
    if (!row) throw new Error('Item not found');
    if (row.pending && !(await fileExists(root, row.path))) {
      await queueDelete(id); await indexDelete(id); notifyBadgeUpdate();
      return { discarded: true, id };
    }
    const record = await moveToTrash(root, row.path, row.id, row);
    if (row.type === 'file' || row.type === 'image') await updateBinaryMetaEntry(root, row.path, null, { immediate: true });
    await queueDelete(id); await indexDelete(id); notifyBadgeUpdate();
    return { discarded: false, record };
  }));
}

export async function restoreItem(trashId) {
  return withFlushLock(() => enqueueDiskOp(async () => {
    const root = await requireConnectedRoot();
    const { record, restoredRelPath } = await restoreFromTrash(root, trashId);
    const restoredRow = { ...record.meta, path: restoredRelPath, pending: false, error: null };
    if (restoredRow.type === 'file' || restoredRow.type === 'image') {
      await updateBinaryMetaEntry(root, restoredRelPath, toBinaryMetaRecord(restoredRow), { immediate: true });
    }
    await indexPut(restoredRow);
    return restoredRow;
  }));
}

export async function deleteTrashForever(trashId) {
  return withFlushLock(() => enqueueDiskOp(async () => storageDeleteTrashForever(await requireConnectedRoot(), trashId)));
}

export async function emptyAllTrash() {
  return withFlushLock(() => enqueueDiskOp(async () => storageEmptyTrash(await requireConnectedRoot())));
}
