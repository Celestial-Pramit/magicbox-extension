// core/util.js — Shared helpers: IDs, dates, sanitizeFilename, URL normalization, formatting.

const encoder = new TextEncoder();

const BLOCKED_EXTENSIONS = [
  '.searchconnector-ms',
  '.library-ms',
  '.lnk',
  '.url',
  '.ini',
  '.local',
  '.scf',
];

const RESERVED_STEM_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const RESERVED_FULL_RE = /^(desktop\.ini|thumbs\.db)(\.bin)?$/i;

const MIME_TO_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
};

const IMAGE_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.avif', '.bmp', '.ico',
]);

/** Generate a permanent base36 ID: timestamp + 5 random base36 chars. */
export function newId() {
  const ts = Date.now().toString(36);
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  let rand = '';
  for (const b of bytes) {
    rand += (b % 36).toString(36);
  }
  return ts + rand;
}

function toDate(input) {
  if (input instanceof Date) return Number.isNaN(input.getTime()) ? new Date() : input;
  if (input !== undefined && input !== null) {
    const d = new Date(input);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

const pad2 = (n) => String(n).padStart(2, '0');

/** Local ISO-8601 timestamp with local UTC offset, e.g. 2026-11-28T23:14:05+06:00. */
export function nowIso(dateInput = new Date()) {
  const d = toDate(dateInput);
  const offMin = -d.getTimezoneOffset();
  const sign = offMin >= 0 ? '+' : '-';
  const abs = Math.abs(offMin);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` +
    `T${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}` +
    `${sign}${pad2(Math.floor(abs / 60))}:${pad2(abs % 60)}`;
}

/** Month subfolder name in local time: YYYY-MM. */
export function monthDir(dateInput = new Date()) {
  const d = toDate(dateInput);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
}

/** Filename timestamp prefix in local time: YYYY-MM-DD_HHmm. */
export function fileStamp(dateInput = new Date()) {
  const d = toDate(dateInput);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}`;
}

export function utf8Length(str) { return encoder.encode(String(str ?? '')).length; }

/** Truncate string to at most maxBytes UTF-8 bytes without splitting surrogate pairs. */
export function truncateUtf8(str, maxBytes) {
  const input = String(str ?? '');
  if (maxBytes <= 0) return '';
  let out = '';
  let bytes = 0;
  for (const ch of input) {
    const chBytes = encoder.encode(ch).length;
    if (bytes + chBytes > maxBytes) break;
    out += ch;
    bytes += chBytes;
  }
  return out;
}

/** Truncate string to at most maxChars Unicode code points. */
export function truncateText(str, maxChars) {
  const input = String(str ?? '');
  if (maxChars <= 0) return '';
  let out = '';
  let count = 0;
  for (const ch of input) {
    if (count >= maxChars) break;
    out += ch;
    count++;
  }
  return out;
}

function splitNameParts(clean, keepExtension) {
  if (!keepExtension) return { stem: clean, ext: '' };
  const lower = clean.toLowerCase();
  for (const blocked of BLOCKED_EXTENSIONS) {
    if (lower.endsWith(`${blocked}.bin`) && clean.length > blocked.length + 4) {
      const splitAt = clean.length - (blocked.length + 4);
      return { stem: clean.slice(0, splitAt), ext: clean.slice(splitAt) };
    }
  }
  const dot = clean.lastIndexOf('.');
  if (dot > 0 && dot < clean.length - 1 && clean.length - dot <= 24) {
    return { stem: clean.slice(0, dot), ext: clean.slice(dot) };
  }
  return { stem: clean, ext: '' };
}

/**
 * Sanitize a file or folder name per SRS §5.5 for Chromium's File System Access API.
 * Strips ~, control/format chars (incl. ZWJ), illegal path chars, enforces UTF-8 byte cap,
 * prefixes Windows reserved names with _, and appends .bin to Chromium-blocked extensions.
 */
export function sanitizeFilename(name, { maxBytes = 200, keepExtension = true } = {}) {
  let clean = String(name ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    // Chromium rejects ~, control chars, Unicode format chars (\p{Cf} like ZWJ), and path chars.
    .replace(/[~\\/:*?"<>|\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '');

  if (!clean) return 'untitled';

  const lower = clean.toLowerCase();
  if (keepExtension && BLOCKED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    clean += '.bin';
  }

  let { stem, ext } = splitNameParts(clean, keepExtension);
  if (ext && utf8Length(ext) >= maxBytes) {
    ext = '';
    stem = clean;
  }

  const budget = Math.max(1, maxBytes - utf8Length(ext));
  stem = truncateUtf8(stem, budget).replace(/^[.\s]+|[.\s]+$/g, '');
  if (!stem) stem = 'untitled';

  let candidate = stem + ext;
  const firstDot = stem.indexOf('.');
  const baseStem = firstDot > 0 ? stem.slice(0, firstDot) : stem;
  if (RESERVED_STEM_RE.test(baseStem) || RESERVED_FULL_RE.test(candidate)) {
    stem = '_' + stem;
    stem = truncateUtf8(stem, budget).replace(/[.\s]+$/g, '') || '_untitled';
    candidate = stem + ext;
  }

  return candidate || 'untitled';
}

/** Build a filesystem-safe slug from a title (<= 40 code points, <= 120 UTF-8 bytes). */
export function slugify(title) {
  const cleaned = sanitizeFilename(title, { maxBytes: 120, keepExtension: false })
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  const short = truncateText(cleaned || 'untitled', 40).replace(/^[-.]+|[-.]+$/g, '');
  return sanitizeFilename(short || 'untitled', { maxBytes: 120, keepExtension: false });
}

/** Normalize URL per SRS §6 (scheme+host lowercase, strip default port/hash/trailing slash/tracking). */
export function normalizeUrl(rawUrl) {
  let s = String(rawUrl ?? '').trim();
  if (!s) return '';
  if (/^www\./i.test(s)) s = `https://${s}`;
  try {
    const url = new URL(s);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return s;
    url.hash = '';
    for (const key of Array.from(url.searchParams.keys())) {
      const k = key.toLowerCase();
      if (k.startsWith('utm_') || k === 'fbclid' || k === 'gclid' || k === 'si') {
        url.searchParams.delete(key);
      }
    }
    const path = url.pathname.replace(/\/+$/, '');
    const search = url.searchParams.toString();
    return `${url.protocol}//${url.host}${path}${search ? `?${search}` : ''}`;
  } catch {
    return s;
  }
}

/** Find a non-colliding filename inside dirHandle ('paren' -> " (2)", 'dash' -> "-2"). */
export async function uniqueName(dirHandle, name, style = 'paren', maxBytes = 200) {
  const safe = sanitizeFilename(name, { maxBytes, keepExtension: true });
  const exists = async (candidate) => {
    try {
      await dirHandle.getFileHandle(candidate);
      return true;
    } catch (err) {
      return err?.name !== 'NotFoundError';
    }
  };
  if (!(await exists(safe))) return safe;

  const { stem, ext } = splitNameParts(safe, true);
  for (let i = 2; i < 10000; i++) {
    const suffix = style === 'dash' ? `-${i}` : ` (${i})`;
    const budget = Math.max(1, maxBytes - utf8Length(suffix) - utf8Length(ext));
    const trimmedStem = truncateUtf8(stem, budget).replace(/[.\s]+$/g, '') || 'untitled';
    const candidate = `${trimmedStem}${suffix}${ext}`;
    if (!(await exists(candidate))) return candidate;
  }
  return sanitizeFilename(`${stem}-${newId()}${ext}`, { maxBytes, keepExtension: true });
}

export function extFromMime(mime) {
  const clean = String(mime ?? '').split(';')[0].trim().toLowerCase();
  if (MIME_TO_EXT[clean]) return MIME_TO_EXT[clean];
  if (clean.startsWith('image/')) return '.png';
  return '';
}

export function isImageMime(mime, filename = '') {
  const clean = String(mime ?? '').split(';')[0].trim().toLowerCase();
  if (clean.startsWith('image/')) return true;
  const dot = String(filename).lastIndexOf('.');
  return dot >= 0 && IMAGE_EXTENSIONS.has(String(filename).slice(dot).toLowerCase());
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function relativeTime(iso) {
  if (!iso) return '';
  const diffSec = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (Number.isNaN(diffSec)) return '';
  if (diffSec < 45) return 'just now';
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.round(months / 12)}y ago`;
}

export function makePreview(text, maxChars = 300) {
  const singleLine = String(text ?? '').replace(/\s+/g, ' ').trim();
  return truncateText(singleLine, maxChars);
}

/** Decode a data: URI into a Blob + mime without using fetch() in restricted contexts. */
export function decodeDataUri(dataUri) {
  const str = String(dataUri ?? '');
  const comma = str.indexOf(',');
  if (!str.startsWith('data:') || comma < 0) {
    throw new Error('Invalid data URI');
  }
  const header = str.slice(5, comma);
  const payload = str.slice(comma + 1);
  const parts = header.split(';');
  const mime = parts[0] || 'application/octet-stream';
  const isBase64 = parts.some((p) => p.toLowerCase() === 'base64');
  if (isBase64) {
    const bin = atob(payload);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { blob: new Blob([bytes], { type: mime }), mime };
  }
  const text = decodeURIComponent(payload);
  return { blob: new Blob([text], { type: mime }), mime };
}

export function shortErrorMessage(err) {
  if (!err) return 'Unknown error';
  if (err.name === 'NotAllowedError') return 'Folder permission required';
  if (err.name === 'NotFoundError') return 'Folder or file not found';
  if (err.name === 'QuotaExceededError') return 'Disk or storage full';
  return truncateText(String(err.message || err).replace(/\s+/g, ' ').trim(), 80);
}
