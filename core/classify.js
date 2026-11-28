// core/classify.js — Item classification (link, note, todo, playlist, tabset, temp), path & index row builders.

import {
  extFromMime, fileStamp, makePreview, monthDir, normalizeUrl,
  sanitizeFilename, slugify, truncateText, truncateUtf8,
} from './util.js';

const TYPE_FOLDERS = {
  link: 'Links', note: 'Notes', file: 'Files', image: 'Images',
  todo: 'Todos', playlist: 'Playlists', tabset: 'Links', temp: 'Temp',
};

const TODO_LINE_RE = /^\s*([-*]\s*)?\[( |x|X)?\]\s+/;
const TODO_CHECKED_RE = /^\s*([-*]\s*)?\[[xX]\]\s+(.*)$/;
const TODO_UNCHECKED_RE = /^\s*([-*]\s*)?\[\s?\]\s+(.*)$/;
const BALLOT_RE = /^\s*([☐☑])\s*(.*)$/;
const TODO_HEADER_RE = /^todo:\s*/i;

export const folderForType = (type) => TYPE_FOLDERS[type] || 'Notes';

function parseSingleHttpUrl(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  const candidate = /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  if (!/^https?:\/\//i.test(candidate)) return null;
  try {
    const url = new URL(candidate);
    if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return null;
    return url;
  } catch {
    return null;
  }
}

export function isYouTubeUrl(urlObj) {
  const h = urlObj.hostname.toLowerCase();
  return h === 'youtu.be' || h === 'youtube.com' || h.endsWith('.youtube.com');
}

export function isYouTubePlaylistUrl(urlObj) {
  return isYouTubeUrl(urlObj) && (urlObj.searchParams.has('list') || urlObj.pathname.startsWith('/playlist'));
}

export function extractUrlsFromText(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const parsed = [];
  for (const line of lines) {
    const u = parseSingleHttpUrl(line);
    if (!u) return null;
    parsed.push(u);
  }
  return parsed;
}

function firstNonEmptyLine(text, fallback = 'Untitled') {
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const clean = line.trim();
    if (clean) return clean;
  }
  return fallback;
}

function isAutoTodo(raw) {
  const lines = String(raw ?? '').split(/\r?\n/);
  const first = lines.find((l) => l.trim())?.trim() || '';
  if (TODO_HEADER_RE.test(first)) return true;
  return lines.some((l) => TODO_LINE_RE.test(l) || BALLOT_RE.test(l));
}

export function normalizeTodoBody(raw) {
  const lines = String(raw ?? '').split(/\r?\n/);
  const out = [];
  let strippedHeader = false;
  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (!strippedHeader && TODO_HEADER_RE.test(trimmed)) {
      strippedHeader = true;
      const rest = trimmed.replace(TODO_HEADER_RE, '').trim();
      if (rest) out.push(`- [ ] ${rest}`);
      continue;
    }
    const ballot = trimmed.match(BALLOT_RE);
    if (ballot) {
      out.push(`- [${ballot[1] === '☑' ? 'x' : ' '}] ${ballot[2]}`);
      continue;
    }
    const checked = trimmed.match(TODO_CHECKED_RE);
    if (checked) { out.push(`- [x] ${checked[2]}`); continue; }
    const unchecked = trimmed.match(TODO_UNCHECKED_RE);
    if (unchecked) { out.push(`- [ ] ${unchecked[2]}`); continue; }
    out.push(`- [ ] ${trimmed}`);
  }
  return out.join('\n');
}

export function parseTodoItems(body) {
  const lines = String(body ?? '').split(/\r?\n/);
  const items = [];
  let done = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*[-*]\s*\[( |x|X)\]\s+(.*)$/);
    if (!m) continue;
    const checked = m[1].toLowerCase() === 'x';
    if (checked) done++;
    items.push({ lineIndex: i, checked, text: m[2] });
  }
  return { items, done, total: items.length };
}

export function toggleTodoLine(body, lineIndex) {
  const lines = String(body ?? '').split(/\r?\n/);
  const line = lines[lineIndex];
  if (line === undefined) return String(body ?? '');
  lines[lineIndex] = line.replace(/^(\s*[-*]\s*\[)( |x|X)(\]\s+)/, (_m, a, ch, c) =>
    `${a}${ch.toLowerCase() === 'x' ? ' ' : 'x'}${c}`
  );
  return lines.join('\n');
}

function makeTempTitle(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `Temp · ${hh}:${mm}`;
}

function buildLinkResult(urlObj) {
  const urlStr = urlObj.toString();
  return {
    type: 'link', title: urlObj.hostname.replace(/^www\./i, '') || urlObj.hostname,
    url: urlStr, normalizedUrl: normalizeUrl(urlStr), body: urlStr,
  };
}

function buildPlaylistResult(urls) {
  const urlStrs = urls.map((u) => u.toString());
  const first = urls[0];
  const title = urls.length === 1
    ? (first.hostname.replace(/^www\./i, '') || 'YouTube playlist')
    : `${urls.length} YouTube videos`;
  return {
    type: 'playlist', title, url: urlStrs[0],
    normalizedUrl: urls.length === 1 ? normalizeUrl(urlStrs[0]) : null,
    body: `${title}\n${urlStrs.join('\n')}`,
  };
}

function buildTabsetResult(urls) {
  const urlStrs = urls.map((u) => u.toString());
  const firstHost = urls[0].hostname.replace(/^www\./i, '') || 'tabs';
  return {
    type: 'tabset',
    title: `${urls.length} links · ${firstHost}`,
    url: urlStrs[0],
    normalizedUrl: null,
    body: urlStrs.join('\n'),
  };
}

/** Classify text per SRS §6 (first match wins; chipOverride forces type; Temp never auto-detected). */
export function classify(text, chipOverride = 'auto') {
  const raw = String(text ?? '');
  const trimmed = raw.trim();

  if (chipOverride === 'temp') {
    return { type: 'temp', title: makeTempTitle(), url: null, normalizedUrl: null, body: raw };
  }
  if (chipOverride === 'todo') {
    const body = normalizeTodoBody(raw);
    const title = truncateText(firstNonEmptyLine(body, 'Todo').replace(/^-\s*\[[ x]\]\s*/i, ''), 60);
    return { type: 'todo', title: title || 'Todo', url: null, normalizedUrl: null, body };
  }
  if (chipOverride === 'playlist') {
    const urls = extractUrlsFromText(trimmed);
    if (urls?.length) return buildPlaylistResult(urls);
    const title = truncateText(firstNonEmptyLine(raw, 'Playlist'), 60);
    return { type: 'playlist', title, url: null, normalizedUrl: null, body: `${title}\n${trimmed}` };
  }
  if (chipOverride === 'tabset') {
    const urls = extractUrlsFromText(trimmed);
    if (urls?.length) return buildTabsetResult(urls);
    return { type: 'tabset', title: truncateText(firstNonEmptyLine(raw, 'Tabset'), 60), url: null, normalizedUrl: null, body: trimmed };
  }
  if (chipOverride === 'link') {
    let urlObj = parseSingleHttpUrl(trimmed);
    if (!urlObj && trimmed && !/\s/.test(trimmed) && /^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(trimmed)) {
      urlObj = parseSingleHttpUrl(`https://${trimmed}`);
    }
    if (urlObj) return buildLinkResult(urlObj);
    return { type: 'link', title: truncateText(trimmed || 'Untitled link', 60), url: trimmed, normalizedUrl: normalizeUrl(trimmed), body: trimmed };
  }
  if (chipOverride === 'note') {
    return { type: 'note', title: truncateText(firstNonEmptyLine(raw, 'Untitled note'), 60), url: null, normalizedUrl: null, body: raw };
  }

  // Auto-detection (SRS §6): single link / playlist / multi-URL playlist / tabset / todo / note
  const singleUrl = parseSingleHttpUrl(trimmed);
  if (singleUrl) {
    return isYouTubePlaylistUrl(singleUrl) ? buildPlaylistResult([singleUrl]) : buildLinkResult(singleUrl);
  }
  const multiUrls = extractUrlsFromText(trimmed);
  if (multiUrls && multiUrls.length >= 2) {
    return multiUrls.every(isYouTubeUrl) ? buildPlaylistResult(multiUrls) : buildTabsetResult(multiUrls);
  }
  if (isAutoTodo(raw)) {
    const body = normalizeTodoBody(raw);
    const title = truncateText(firstNonEmptyLine(body, 'Todo').replace(/^-\s*\[[ x]\]\s*/i, ''), 60);
    return { type: 'todo', title: title || 'Todo', url: null, normalizedUrl: null, body };
  }
  return { type: 'note', title: truncateText(firstNonEmptyLine(raw, 'Untitled note'), 60), url: null, normalizedUrl: null, body: raw };
}

/** Compute fixed target path inside MagicBox root. Temp is flat and never named from content. */
export function buildTargetPath(type, title, { id, date = new Date(), originalName = '', mime = '' } = {}) {
  const folder = folderForType(type);
  if (type === 'temp') {
    const suffix = String(id || '').slice(-6) || 'secret';
    return `${folder}/${fileStamp(date)}_temp-${suffix}.md`;
  }
  const month = monthDir(date);
  if (type === 'file' || type === 'image') {
    const fallbackName = `image-${id}${extFromMime(mime) || '.png'}`;
    const rawName = originalName || (type === 'image' ? fallbackName : `file-${id}`);
    return `${folder}/${month}/${sanitizeFilename(rawName, { maxBytes: 200, keepExtension: true })}`;
  }
  const filename = sanitizeFilename(`${fileStamp(date)}_${slugify(title || type)}.md`, { maxBytes: 200, keepExtension: true });
  return `${folder}/${month}/${filename}`;
}

/** Build standardized IndexedDB index row (masks Temp content; indexes todo progress & URL counts). */
export function buildIndexRow(item, path, bodyText = '', { pending = false, error = null } = {}) {
  const isBinary = item.type === 'file' || item.type === 'image';
  const isTemp = item.type === 'temp';
  const previewSource = isTemp ? '••••••••' : (isBinary ? (item.source || item.originalName || path) : (bodyText || item.source || item.title));
  const rawSearch = isTemp ? '' : (isBinary ? `${item.title || ''} ${item.originalName || ''} ${item.mime || ''} ${item.source || ''} ${path}` : String(bodyText || ''));

  const extra = {};
  if (item.type === 'todo') {
    const parsed = parseTodoItems(bodyText);
    extra.todoDone = parsed.done;
    extra.todoTotal = parsed.total;
    extra.todoItems = parsed.items;
  } else if (item.type === 'tabset' || item.type === 'playlist') {
    const lines = String(bodyText || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const urls = item.type === 'playlist' ? lines.slice(1) : lines;
    extra.urlCount = urls.length;
  }

  return {
    id: item.id, type: item.type, title: item.title || 'Untitled',
    created: item.created, updated: item.updated || item.created,
    tags: Array.isArray(item.tags) ? item.tags : [], pinned: Boolean(item.pinned),
    expires: item.expires ?? null, source: item.source ?? null,
    normalizedUrl: item.normalizedUrl ?? null, drive: Boolean(item.drive),
    path, originalName: item.originalName ?? null, mime: item.mime ?? null, size: item.size ?? null,
    preview: isTemp ? '••••••••' : makePreview(previewSource, 300),
    searchText: isTemp ? '' : truncateUtf8(rawSearch, 4096),
    pending: Boolean(pending), error: error || null, ...extra,
  };
}
