// background/service-worker.js — Commands, context menus, badge, alarms, title fetch, and offscreen coordination.
// Never touches the File System Access API; all folder I/O runs in side panel or offscreen document.

import { avoidPlannedCollision, indexAll, indexPut, queueAll, queuePut } from '../core/idb.js';
import { buildIndexRow, buildTargetPath, classify, isYouTubeUrl } from '../core/classify.js';
import { decodeDataUri, extFromMime, isImageMime, newId, nowIso, sanitizeFilename } from '../core/util.js';

const MENU_ID = 'send-to-magicbox';
const OFFSCREEN_URL = 'offscreen/offscreen.html';
const ALARM_EXPIRY = 'expiry-purge';
const ALARM_CLIP = 'clip-clear';

let badgeFlashTimer = null;
let creatingOffscreen = null;
let inFlightOffscreen = 0;

function ensurePanelBehavior() {
  chrome.sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
}

function setupAlarmsAndMenus() {
  chrome.alarms?.create?.(ALARM_EXPIRY, { periodInMinutes: 1 });
  chrome.contextMenus.removeAll(() => {
    void chrome.runtime.lastError;
    chrome.contextMenus.create({
      id: MENU_ID, title: 'Send to MagicBox', contexts: ['page', 'link', 'selection', 'image'],
    });
  });
}

async function isSidePanelOpen() {
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['SIDE_PANEL'] });
    return contexts.length > 0;
  } catch { return false; }
}

async function ensureOffscreenDocument() {
  const existing = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
  });
  if (existing.length > 0) return;
  if (creatingOffscreen) return creatingOffscreen;
  creatingOffscreen = chrome.offscreen.createDocument({
    url: OFFSCREEN_URL,
    reasons: ['CLIPBOARD', 'LOCAL_STORAGE'],
    justification: 'Flush queued captures, purge expired Temp items, and verify-clear clipboard.',
  });
  try { await creatingOffscreen; } finally { creatingOffscreen = null; }
}

async function runInOffscreen(action, payload = {}) {
  inFlightOffscreen++;
  try {
    await ensureOffscreenDocument();
    const res = await Promise.race([
      chrome.runtime.sendMessage({ target: 'offscreen', action, ...payload }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('Offscreen timeout')), 30000)),
    ]);
    return res;
  } catch {
    return null;
  } finally {
    inFlightOffscreen--;
    // Intentionally keep the lightweight offscreen document open for the browser session:
    // Chromium revokes FileSystemDirectoryHandle grants when the last extension document closes
    // (e.g., closing the side panel or switching tabs), which would otherwise force a Reconnect prompt every time.
  }
}

async function updateBadge() {
  try {
    if (badgeFlashTimer) return;
    const entries = await queueAll();
    await chrome.action.setBadgeBackgroundColor({ color: '#F59E0B' });
    await chrome.action.setBadgeText({ text: entries.length > 0 ? String(entries.length) : '' });
  } catch { /* Ignore badge errors during startup/teardown. */ }
}

async function flashSuccessBadge() {
  try {
    if (badgeFlashTimer) clearTimeout(badgeFlashTimer);
    await chrome.action.setBadgeBackgroundColor({ color: '#10B981' });
    await chrome.action.setBadgeText({ text: '✓' });
    badgeFlashTimer = setTimeout(() => { badgeFlashTimer = null; updateBadge(); }, 1500);
  } catch { /* Ignore badge errors. */ }
}

function notifyPanel(type, extra = {}) {
  chrome.runtime.sendMessage({ type, ...extra }).catch(() => {});
}

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#0*39;|&#x0*27;/gi, "'").replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)));
}

/** Fetch YouTube oEmbed or up to 64 KB of text/html (5 s timeout) for page title (SRS §8.2). */
async function fetchPageTitle(rawUrl) {
  let u;
  try { u = new URL(rawUrl); } catch { return null; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;

  if (isYouTubeUrl(u)) {
    const ytCtrl = new AbortController();
    const ytTimer = setTimeout(() => ytCtrl.abort(), 5000);
    try {
      const oembed = `https://www.youtube.com/oembed?url=${encodeURIComponent(u.toString())}&format=json`;
      const res = await fetch(oembed, { signal: ytCtrl.signal });
      if (res.ok) {
        const data = await res.json();
        if (data?.title) {
          return data.author_name ? `${data.title} — ${data.author_name}` : String(data.title);
        }
      }
    } catch { /* Fall back to HTML title fetch. */ } finally { clearTimeout(ytTimer); }
  }

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(u.toString(), { signal: ctrl.signal });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (!ct.includes('text/html') && !ct.includes('application/xhtml')) return null;

    const reader = res.body?.getReader();
    let html = '';
    if (reader) {
      const decoder = new TextDecoder();
      let total = 0;
      while (total < 65536) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        html += decoder.decode(value, { stream: true });
        if (/<\/title>/i.test(html)) break;
      }
      reader.cancel().catch(() => {});
    } else {
      html = (await res.text()).slice(0, 65536);
    }
    const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!m) return null;
    const clean = decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim();
    return clean || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function flushFromWorker() {
  if (await isSidePanelOpen()) notifyPanel('flush');
  else await runInOffscreen('flush');
  await updateBadge();
}

async function applyTitleFromWorker(id, title) {
  if (!title) return;
  if (await isSidePanelOpen()) notifyPanel('title-fetched', { id, title });
  else await runInOffscreen('apply-title', { id, title });
}

async function enqueueTextItem({ text, chipOverride = 'auto', titleOverride = null, source = null }) {
  const classified = classify(text, chipOverride);
  const settings = await chrome.storage.local.get({ duplicateDetection: true }).catch(() => ({ duplicateDetection: true }));
  if (settings.duplicateDetection && classified.normalizedUrl) {
    const existing = (await indexAll()).find((r) =>
      r.normalizedUrl === classified.normalizedUrl && (!r.expires || Date.parse(r.expires) > Date.now())
    );
    if (existing) {
      const updated = nowIso();
      await indexPut({ ...existing, updated });
      if (await isSidePanelOpen()) notifyPanel('bump-item', { id: existing.id });
      return;
    }
  }

  const id = newId();
  const created = nowIso();
  const title = (titleOverride && String(titleOverride).trim()) || classified.title;
  const item = {
    id, type: classified.type, title, created, updated: created, tags: [], pinned: false,
    expires: null, source: source ?? classified.url ?? null,
    normalizedUrl: classified.normalizedUrl ?? null, drive: false,
  };
  const targetPath = await avoidPlannedCollision(buildTargetPath(classified.type, title, { id, date: created }), false);
  await queuePut({
    id, targetPath, item, body: classified.body, blob: null, mime: 'text/markdown',
    size: new Blob([classified.body || '']).size, createdAt: Date.now(), tries: 0, lastError: null,
  });
  await indexPut(buildIndexRow(item, targetPath, classified.body || '', { pending: true }));
  await updateBadge();
  await flushFromWorker();

  if (!titleOverride && (classified.type === 'link' || classified.type === 'playlist') && classified.url) {
    fetchPageTitle(classified.url).then((fetched) => applyTitleFromWorker(id, fetched)).catch(() => {});
  }
}

async function enqueueImageItem(srcUrl, pageUrl) {
  let blob; let mime;
  if (srcUrl.startsWith('data:')) {
    ({ blob, mime } = decodeDataUri(srcUrl));
    if (!isImageMime(mime)) throw new Error('Not an image data URI');
  } else {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await fetch(srcUrl, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      blob = await res.blob();
      mime = (blob.type || res.headers.get('content-type') || '').split(';')[0].trim() || 'image/png';
      if (!isImageMime(mime, srcUrl)) throw new Error('Not an image');
    } finally { clearTimeout(timer); }
  }

  const { queueCapMb } = await chrome.storage.local.get({ queueCapMb: 500 }).catch(() => ({ queueCapMb: 500 }));
  const queuedBytes = (await queueAll()).reduce((sum, e) => sum + (Number(e.size) || 0), 0);
  if (queuedBytes + blob.size > (Number(queueCapMb) || 500) * 1024 * 1024) throw new Error('Queue cap reached');

  const id = newId();
  const created = nowIso();
  let originalName = `image-${id}${extFromMime(mime) || '.png'}`;
  try {
    if (!srcUrl.startsWith('data:')) {
      const tail = decodeURIComponent(new URL(srcUrl).pathname.split('/').pop() || '');
      if (tail && isImageMime(mime, tail)) originalName = sanitizeFilename(tail, { maxBytes: 200, keepExtension: true });
    }
  } catch {}
  const item = {
    id, type: 'image', title: originalName, originalName, mime, size: blob.size,
    created, updated: created, tags: [], pinned: false, expires: null,
    source: pageUrl || srcUrl, drive: false,
  };
  const targetPath = await avoidPlannedCollision(
    buildTargetPath('image', originalName, { id, date: created, originalName, mime }), true
  );
  await queuePut({ id, targetPath, item, body: null, blob, mime, size: blob.size, createdAt: Date.now(), tries: 0, lastError: null });
  await indexPut(buildIndexRow(item, targetPath, '', { pending: true }));
  await updateBadge();
  await flushFromWorker();
}

chrome.runtime.onInstalled.addListener(() => { ensurePanelBehavior(); setupAlarmsAndMenus(); updateBadge(); });
chrome.runtime.onStartup.addListener(async () => {
  ensurePanelBehavior();
  chrome.alarms?.create?.(ALARM_EXPIRY, { periodInMinutes: 1 });
  if (!(await isSidePanelOpen())) await runInOffscreen('maintain');
  await updateBadge();
});
ensurePanelBehavior();

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_EXPIRY) {
    if (await isSidePanelOpen()) notifyPanel('purge-expired');
    else { await runInOffscreen('maintain'); await updateBadge(); }
  } else if (alarm.name === ALARM_CLIP) {
    const sess = await chrome.storage.session?.get?.('clipClear').catch(() => null);
    await chrome.storage.session?.remove?.('clipClear').catch(() => {});
    const hash = sess?.clipClear?.hash;
    if (!hash) return;
    if (await isSidePanelOpen()) notifyPanel('clip-clear', { hash });
    else await runInOffscreen('clip-clear', { hash });
  }
});

chrome.commands.onCommand.addListener((command, tab) => {
  if (command === 'open-panel') {
    if (tab?.windowId !== undefined) chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
    chrome.storage.session?.set?.({ focusInputAt: Date.now() }).catch?.(() => {});
    notifyPanel('focus-input');
    setTimeout(() => notifyPanel('focus-input'), 250);
    return;
  }
  if (command === 'save-tab' && tab?.url) {
    enqueueTextItem({ text: tab.url, chipOverride: 'link', titleOverride: tab.title || null, source: tab.url })
      .then(() => flashSuccessBadge()).catch(() => {});
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  try {
    if (info.mediaType === 'image' && info.srcUrl) {
      try { await enqueueImageItem(info.srcUrl, info.pageUrl || tab?.url || null); }
      catch { await enqueueTextItem({ text: info.srcUrl, chipOverride: 'link', source: info.srcUrl }); }
    } else if (info.linkUrl) {
      await enqueueTextItem({ text: info.linkUrl, chipOverride: 'link', titleOverride: info.selectionText?.trim() || null, source: info.linkUrl });
    } else if (info.selectionText) {
      await enqueueTextItem({ text: info.selectionText, chipOverride: 'auto', source: info.pageUrl || tab?.url || null });
    } else if (info.pageUrl || tab?.url) {
      const pageUrl = info.pageUrl || tab?.url;
      await enqueueTextItem({ text: pageUrl, chipOverride: 'link', titleOverride: tab?.title || null, source: pageUrl });
    }
  } catch { /* Ignore invalid URLs. */ }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'keep-alive') { ensureOffscreenDocument().catch(() => {}); return false; }
  if (msg?.type === 'update-badge') { updateBadge(); return false; }
  if (msg?.type === 'schedule-clip-clear') {
    const delayInMinutes = Math.max(0.5, (Number(msg.delaySec) || 30) / 60);
    chrome.alarms?.create?.(ALARM_CLIP, { delayInMinutes });
    return false;
  }
  if (msg?.type === 'fetch-title' && msg.url) {
    fetchPageTitle(msg.url).then((title) => sendResponse({ title })).catch(() => sendResponse({ title: null }));
    return true;
  }
  return false;
});
