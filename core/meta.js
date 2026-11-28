// core/meta.js — JSON-valued frontmatter parser/serializer and debounced _meta/binary-meta.json I/O.

import { readText, writeText } from './storage.js';

export const BINARY_META_PATH = '_meta/binary-meta.json';

const CANONICAL_KEYS = [
  'id',
  'type',
  'title',
  'created',
  'updated',
  'tags',
  'pinned',
  'expires',
  'source',
  'drive',
];

let cachedRoot = null;
let cachedBinaryMeta = null;
let pendingFlush = null;
let debounceTimer = null;
let writeChain = Promise.resolve();

/**
 * Parse MagicBox frontmatter: starts with "---", ends on the first line that is exactly "---",
 * each line is "key: <JSON value>". Unknown keys are preserved.
 */
export function parseFrontmatter(text) {
  const normalized = String(text ?? '').replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) {
    return { meta: null, body: normalized, hasFrontmatter: false };
  }
  const lines = normalized.split('\n');
  let endLine = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i] === '---') {
      endLine = i;
      break;
    }
  }
  if (endLine < 0) {
    return { meta: null, body: normalized, hasFrontmatter: false };
  }

  const meta = {};
  for (let i = 1; i < endLine; i++) {
    const line = lines[i];
    if (!line.trim()) continue;
    const sep = line.indexOf(': ');
    if (sep <= 0) continue;
    const key = line.slice(0, sep).trim();
    const rawVal = line.slice(sep + 2);
    try {
      meta[key] = JSON.parse(rawVal);
    } catch {
      meta[key] = rawVal;
    }
  }
  const body = lines.slice(endLine + 1).join('\n');
  return { meta, body, hasFrontmatter: true };
}

/** Serialize frontmatter + body, preserving any unknown keys in meta. */
export function serializeFrontmatter(meta, body = '') {
  const lines = ['---'];
  const emitted = new Set();

  for (const key of CANONICAL_KEYS) {
    if (meta[key] === undefined) continue;
    lines.push(`${key}: ${JSON.stringify(meta[key])}`);
    emitted.add(key);
  }
  for (const [key, val] of Object.entries(meta)) {
    if (emitted.has(key) || val === undefined) continue;
    lines.push(`${key}: ${JSON.stringify(val)}`);
  }

  lines.push('---');
  return `${lines.join('\n')}\n${body ?? ''}`;
}

export function resetBinaryMetaCache() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  cachedRoot = null;
  cachedBinaryMeta = null;
  pendingFlush = null;
}

/** Read _meta/binary-meta.json and report whether the file existed on disk. */
export async function readBinaryMetaWithStatus(rootHandle, { forceReload = false } = {}) {
  if (!rootHandle) return { data: {}, missing: true };
  if (!forceReload && cachedRoot === rootHandle && cachedBinaryMeta) {
    return { data: cachedBinaryMeta, missing: false };
  }
  try {
    const raw = await readText(rootHandle, BINARY_META_PATH);
    const parsed = JSON.parse(raw);
    const data = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    cachedRoot = rootHandle;
    cachedBinaryMeta = data;
    return { data, missing: false };
  } catch (err) {
    if (err?.name === 'NotFoundError' || err instanceof SyntaxError) {
      cachedRoot = rootHandle;
      cachedBinaryMeta = {};
      return { data: {}, missing: true };
    }
    throw err;
  }
}

export async function readBinaryMeta(rootHandle, opts = {}) {
  const { data } = await readBinaryMetaWithStatus(rootHandle, opts);
  return data;
}

function enqueueMetaWrite(rootHandle, snapshot) {
  const text = JSON.stringify(snapshot, null, 2);
  writeChain = writeChain
    .catch(() => {})
    .then(() => writeText(rootHandle, BINARY_META_PATH, text));
  return writeChain;
}

/**
 * Write _meta/binary-meta.json debounced by 1 s (or immediately when immediate: true).
 * Pending writes are flushed automatically when the document becomes hidden.
 */
export async function writeBinaryMeta(rootHandle, data, { immediate = false } = {}) {
  cachedRoot = rootHandle;
  cachedBinaryMeta = data;

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }

  if (immediate) {
    pendingFlush = null;
    await enqueueMetaWrite(rootHandle, { ...data });
    return;
  }

  pendingFlush = { rootHandle, data };
  debounceTimer = setTimeout(() => {
    flushBinaryMeta().catch(() => {});
  }, 1000);
}

export async function updateBinaryMetaEntry(rootHandle, relPath, recordOrNull, opts = {}) {
  const data = await readBinaryMeta(rootHandle);
  if (recordOrNull === null) {
    delete data[relPath];
  } else {
    data[relPath] = recordOrNull;
  }
  await writeBinaryMeta(rootHandle, data, opts);
}

export async function flushBinaryMeta() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  if (!pendingFlush) {
    return writeChain.catch(() => {});
  }
  const { rootHandle, data } = pendingFlush;
  pendingFlush = null;
  await enqueueMetaWrite(rootHandle, { ...data });
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushBinaryMeta().catch(() => {});
    }
  });
}
