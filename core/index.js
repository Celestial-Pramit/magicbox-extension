// core/index.js — In-memory index loading, authoritative expiry filter, sorting, tag/tab filtering, search, rebuild.

import { indexAll, indexClear, indexPutMany, queueAll, queueGet } from './idb.js';
import { buildIndexRow } from './classify.js';
import { filterNonExpired, isExpired } from './expiry.js';
import { parseFrontmatter, readBinaryMetaWithStatus } from './meta.js';
import { fileExists, readText } from './storage.js';
import { isImageMime, normalizeUrl, truncateText, truncateUtf8 } from './util.js';
import { enqueueDiskOp, withFlushLock } from './writer.js';

const TYPE_DIRS = ['Links', 'Notes', 'Todos', 'Playlists', 'Temp', 'Files', 'Images'];

export function sortItems(items) {
  return [...items].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    const tA = a.updated || a.created || '';
    const tB = b.updated || b.created || '';
    return tB.localeCompare(tA);
  });
}

export async function loadIndex() {
  return sortItems(filterNonExpired(await indexAll()));
}

/** Read full body text for a text-based item from disk if available, else queue/searchText. */
export async function readItemBody(row, root) {
  if (root && !row.pending && (await fileExists(root, row.path).catch(() => false))) {
    const raw = await readText(root, row.path).catch(() => null);
    if (raw !== null) return parseFrontmatter(raw).body;
  }
  const q = await queueGet(row.id);
  return q?.body ?? row.searchText ?? '';
}

export function filterByTab(items, tab) {
  switch (tab) {
    case 'links': return items.filter((i) => i.type === 'link' || i.type === 'tabset');
    case 'notes': return items.filter((i) => i.type === 'note');
    case 'todos': return items.filter((i) => i.type === 'todo');
    case 'playlists': return items.filter((i) => i.type === 'playlist');
    case 'temp': return items.filter((i) => i.type === 'temp');
    case 'files': return items.filter((i) => i.type === 'file' || i.type === 'image');
    case 'pinned': return items.filter((i) => Boolean(i.pinned));
    case 'all':
    default: return items;
  }
}

export function filterByTag(items, tag) {
  if (!tag) return items;
  return items.filter((i) => Array.isArray(i.tags) && i.tags.includes(tag));
}

export function collectAllTags(items) {
  const set = new Set();
  for (const item of items) {
    if (Array.isArray(item.tags)) {
      for (const t of item.tags) if (t) set.add(t);
    }
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function searchItems(items, query) {
  const clean = String(query ?? '').trim().toLowerCase();
  if (!clean) return items;
  const terms = clean.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = [
      item.title || '',
      Array.isArray(item.tags) ? item.tags.join(' ') : '',
      item.source || '',
      item.searchText || '',
      item.originalName || '',
      item.path || '',
    ].join('\n').toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function paginate(items, page = 1, pageSize = 100) {
  const limit = Math.max(1, page) * pageSize;
  const slice = items.slice(0, limit);
  return { slice, total: items.length, hasMore: items.length > slice.length, remaining: Math.max(0, items.length - slice.length) };
}

async function collectFiles(dirHandle, prefix, out) {
  for await (const [name, handle] of dirHandle.entries()) {
    const relPath = `${prefix}/${name}`;
    if (handle.kind === 'directory') {
      if (name === '_meta') continue;
      await collectFiles(handle, relPath, out);
    } else if (handle.kind === 'file') {
      out.push({ relPath, name, handle });
    }
  }
}

function inferTypeFromFolder(relPath, mime, name) {
  return relPath.startsWith('Images/') || isImageMime(mime, name) ? 'image' : 'file';
}

export async function rebuildIndex(rootHandle) {
  if (!rootHandle) throw new Error('No MagicBox folder selected');
  return withFlushLock(() => enqueueDiskOp(async () => {
    const { data: binaryMeta, missing: binaryMetaMissing } = await readBinaryMetaWithStatus(rootHandle, { forceReload: true });
    const discovered = [];
    for (const folderName of TYPE_DIRS) {
      try {
        const dir = await rootHandle.getDirectoryHandle(folderName, { create: false });
        await collectFiles(dir, folderName, discovered);
      } catch (err) {
        if (err?.name !== 'NotFoundError') throw err;
      }
    }

    const rows = [];
    const seenIds = new Set();
    for (const entry of discovered) {
      const file = await entry.handle.getFile();
      if (entry.name.toLowerCase().endsWith('.md')) {
        const text = await file.text();
        const { meta, body, hasFrontmatter } = parseFrontmatter(text);
        if (hasFrontmatter && meta) {
          if (isExpired(meta)) continue;
          const id = meta.id || `rebuilt-${entry.relPath}`;
          const created = meta.created || new Date(file.lastModified).toISOString();
          const type = meta.type || 'note';
          const normalizedUrl = (type === 'link' || type === 'playlist') && meta.source ? normalizeUrl(meta.source) : null;
          const item = {
            id, type, title: meta.title || entry.name.replace(/\.md$/i, ''),
            created, updated: meta.updated || created,
            tags: Array.isArray(meta.tags) ? meta.tags : [], pinned: Boolean(meta.pinned),
            expires: meta.expires ?? null, source: meta.source ?? null, normalizedUrl,
            drive: Boolean(meta.drive),
          };
          seenIds.add(id);
          rows.push(buildIndexRow(item, entry.relPath, type === 'temp' ? '' : truncateUtf8(body, 4096)));
        } else {
          const firstLine = body.split(/\r?\n/).find((l) => l.trim()) || entry.name;
          const created = new Date(file.lastModified).toISOString();
          const id = `md-${entry.relPath}`;
          seenIds.add(id);
          rows.push(buildIndexRow({
            id, type: 'note', title: truncateText(firstLine.trim(), 60),
            created, updated: created, tags: [], pinned: false, expires: null, source: null, drive: false,
          }, entry.relPath, truncateUtf8(body, 4096)));
        }
        continue;
      }

      const meta = binaryMeta[entry.relPath];
      const mime = meta?.mime || file.type || 'application/octet-stream';
      const id = meta?.id || `bin-${entry.relPath}`;
      const created = meta?.created || new Date(file.lastModified).toISOString();
      seenIds.add(id);
      rows.push(buildIndexRow({
        id, type: inferTypeFromFolder(entry.relPath, mime, entry.name),
        title: meta?.title || entry.name, originalName: meta?.originalName || entry.name,
        mime, size: meta?.size ?? file.size, created, updated: meta?.updated || created,
        tags: Array.isArray(meta?.tags) ? meta.tags : [], pinned: Boolean(meta?.pinned),
        expires: null, source: meta?.source ?? null, drive: Boolean(meta?.drive),
      }, entry.relPath, ''));
    }

    for (const q of await queueAll()) {
      if (!seenIds.has(q.id) && !isExpired(q.item)) {
        rows.push(buildIndexRow(q.item, q.targetPath, q.body ?? '', { pending: true, error: q.lastError || null }));
      }
    }

    await indexClear();
    await indexPutMany(rows);
    return { count: rows.length, binaryMetaMissing };
  }));
}
