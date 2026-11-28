// offscreen/offscreen.js — Background document runner for queue flush, expired Temp purge, clipboard clear, and title updates.

import { purgeExpiredItems, verifyAndClearClipboard } from '../core/expiry.js';
import { flush, updateItem } from '../core/writer.js';

async function applyFetchedTitle(id, title) {
  if (!id || !title) return null;
  return updateItem(id, ({ meta, body }) => {
    const nextBody = meta.type === 'playlist'
      ? `${title}\n${String(body ?? '').split(/\r?\n/).slice(1).join('\n')}`
      : body;
    return { meta: { ...meta, title }, body: nextBody };
  }, { touchUpdated: false, allowDisconnected: true });
}

async function handleAction(msg) {
  switch (msg.action) {
    case 'flush':
      return { ok: true, result: await flush() };
    case 'purge-expired':
      return { ok: true, result: await purgeExpiredItems() };
    case 'maintain': {
      const purge = await purgeExpiredItems();
      const flushResult = await flush();
      return { ok: true, purge, flush: flushResult };
    }
    case 'clip-clear':
      return { ok: true, result: await verifyAndClearClipboard(msg.hash) };
    case 'apply-title':
      return { ok: true, result: await applyFetchedTitle(msg.id, msg.title) };
    default:
      return { ok: false, error: 'Unknown offscreen action' };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return false;
  handleAction(msg)
    .then((res) => sendResponse(res))
    .catch((err) => sendResponse({ ok: false, error: err?.message || 'Offscreen error' }));
  return true;
});
