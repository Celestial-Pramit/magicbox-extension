// panel/panel.js — Side panel bootstrap, folder lifecycle, capture, search, tabs, Trash, and bulk Drive actions.

import { classify, parseTodoItems, toggleTodoLine } from '../core/classify.js';
import { getDriveStatus, pickDriveFolder, sendItemsToDrive, sendItemToDrive } from '../core/drive.js';
import { deleteTempItem, extendTempExpiry, filterNonExpired, purgeExpiredItems, scheduleClipboardClear, verifyAndClearClipboard } from '../core/expiry.js';
import { collectAllTags, filterByTab, filterByTag, loadIndex, paginate, readItemBody, searchItems } from '../core/index.js';
import { resetBinaryMetaCache } from '../core/meta.js';
import { getFile, getRoot, hasFileSystemAccess, permissionState, pickRoot, purgeOldTrash, readTrash, requestRootPermission, verifyRootExists } from '../core/storage.js';
import { formatBytes, normalizeUrl, nowIso, shortErrorMessage } from '../core/util.js';
import { captureItem, deleteItem, deleteTrashForever, emptyAllTrash, flush, getQueueStats, restoreItem, updateItem } from '../core/writer.js';
import { bindCardListEvents, flushActiveNoteEdit, renderCards, tickCountdowns } from './ui/cards.js';
import { extractPastedImage, initDropzone } from './ui/dropzone.js';
import { initOrb, setAnimationsEnabled, setOrbState, triggerOrbAbsorb } from './ui/orb.js';
import { openSettingsModal, syncSettingsDisplay, wireSettingsModal } from './ui/settings.js';
import { initToast, showToast } from './ui/toast.js';

const DEFAULT_SETTINGS = {
  animations: true, queueCapMb: 500, trashRetentionDays: 30,
  duplicateDetection: true, clearClipboard: true, tempNoticeShown: false, autoSendFilesToDrive: false,
};
const TOAST_FOLDERS = { link: 'Links', note: 'Notes', todo: 'Todos', playlist: 'Playlists', tabset: 'Links', temp: 'Temp', file: 'Files', image: 'Images' };
const state = {
  items: [], trash: [], tab: 'all', activeTag: '', query: '', page: 1, chip: 'auto',
  folderStatus: 'checking', folderName: '', root: null, driveStatus: { status: 'none', name: '', handle: null },
  queue: { count: 0, bytes: 0 }, settings: { ...DEFAULT_SETTINGS }, dragActive: false, emptyTrashArmed: false,
  revealedSecrets: new Map(), editingItem: null, tagInputId: null, selectedIds: new Set(),
};

const $ = (id) => document.getElementById(id);
const els = Object.fromEntries([
  'drop-overlay', 'banner-unsupported', 'banner-reconnect', 'banner-missing', 'temp-notice',
  'orb-container', 'onboarding-card', 'capture-input', 'save-btn', 'temp-toggle-btn', 'temp-ttl-row', 'temp-label-input', 'temp-tab-dot',
  'search-input', 'search-kbd', 'search-clear', 'tag-filter-bar', 'tag-suggestions',
  'bulk-bar', 'bulk-count', 'trash-toolbar', 'empty-trash-btn', 'list-scroll', 'scroll-sentinel',
  'card-list', 'load-more-wrap', 'load-more-btn', 'footer-queue', 'footer-folder', 'footer-folder-label',
  'confirm-dialog', 'confirm-message', 'shortcuts-dialog', 'settings-dialog', 'settings-folder-name',
  'settings-drive-name', 'settings-reconnect-drive', 'setting-auto-drive', 'setting-animations',
  'setting-dedupe', 'setting-clip-clear', 'setting-queue-cap',
].map((id) => [id.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), $(id)]));

const isConnected = () => state.folderStatus === 'connected';
const onClick = (id, fn) => $(id).addEventListener('click', fn);
const saveSettings = (patch) => { state.settings = { ...state.settings, ...patch }; chrome.storage.local.set(patch).catch(() => {}); };

function updateChrome() {
  const connected = isConnected();
  const needsPrompt = state.folderStatus === 'permission-needed';
  const showReconnectBanner = needsPrompt && state.queue.count > 0;
  els.bannerUnsupported.hidden = hasFileSystemAccess();
  els.onboardingCard.hidden = !hasFileSystemAccess() || state.folderStatus !== 'no-folder';
  els.bannerReconnect.hidden = !showReconnectBanner;
  els.bannerMissing.hidden = state.folderStatus !== 'folder-missing';
  els.trashToolbar.hidden = state.tab !== 'trash' || !connected || state.trash.length === 0;
  els.bulkBar.hidden = state.selectedIds.size === 0 || state.tab === 'trash';
  els.bulkCount.textContent = `${state.selectedIds.size} selected`;
  if (els.tempTabDot) els.tempTabDot.hidden = !filterNonExpired(state.items).some((i) => i.type === 'temp');

  const dot = els.footerFolder.querySelector('.status-dot');
  const map = {
    connected: ['is-ok', state.folderName || 'Connected'],
    'permission-needed': ['is-warn', showReconnectBanner ? `${state.folderName || 'Folder'} (reconnect)` : `${state.folderName || 'Folder'} · Sync`],
    'folder-missing': ['is-err', 'Folder missing'],
  };
  const [cls, label] = map[state.folderStatus] || ['', 'No folder'];
  dot.className = `status-dot ${cls}`.trim();
  els.footerFolderLabel.textContent = label;
  els.footerQueue.textContent = state.queue.count > 0 ? `${state.queue.count} queued (${formatBytes(state.queue.bytes)})` : `${state.items.length} item${state.items.length === 1 ? '' : 's'}`;
  els.searchInput.placeholder = state.items.length ? `Search ${state.items.length} item${state.items.length === 1 ? '' : 's'}…` : 'Search vault…';
  syncSettingsDisplay(els, state, connected);
  const orbWarning = state.folderStatus === 'folder-missing' || showReconnectBanner;
  setOrbState(els.orbContainer, { mode: state.dragActive ? 'drag' : (orbWarning ? 'warning' : 'idle'), pending: state.queue.count > 0 });

  const allTags = collectAllTags(state.items);
  els.tagSuggestions.replaceChildren(...allTags.map((t) => {
    const opt = document.createElement('option');
    opt.value = t;
    return opt;
  }));
  els.tagFilterBar.hidden = allTags.length === 0 || state.tab === 'trash';
  if (!els.tagFilterBar.hidden) {
    els.tagFilterBar.innerHTML = '';
    for (const tag of allTags) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = `tag-pill${state.activeTag === tag ? ' is-active' : ''}`; btn.textContent = `#${tag}`;
      btn.onclick = () => { state.activeTag = state.activeTag === tag ? '' : tag; state.page = 1; updateChrome(); renderList(); };
      els.tagFilterBar.appendChild(btn);
    }
  }
}

function renderList() {
  const isTrash = state.tab === 'trash';
  const base = isTrash
    ? state.trash.map((r) => ({ ...r, title: r.meta?.title || r.originalRelPath, path: r.originalRelPath }))
    : filterByTag(filterByTab(filterNonExpired(state.items), state.tab), state.activeTag);
  const paged = paginate(searchItems(base, state.query), state.page, 100);
  const canWrite = isConnected() || state.folderStatus === 'permission-needed';
  renderCards(els.cardList, {
    items: paged.slice, isTrash, connected: canWrite, searchQuery: state.query,
    revealedSecrets: state.revealedSecrets, editingItem: state.editingItem,
    tagInputId: state.tagInputId, selectedIds: state.selectedIds,
  });
  els.loadMoreWrap.hidden = !paged.hasMore;
  els.loadMoreBtn.textContent = `Load more (${paged.remaining} left)`;
}

async function reloadData() {
  const [items, queue, driveStatus] = await Promise.all([loadIndex(), getQueueStats(), getDriveStatus().catch(() => ({ status: 'none', name: '', handle: null }))]);
  state.items = items; state.queue = queue; state.driveStatus = driveStatus;
  state.trash = isConnected() && state.root ? await readTrash(state.root).catch(() => []) : [];
  if (state.activeTag && !collectAllTags(items).includes(state.activeTag)) state.activeTag = '';
  for (const id of Array.from(state.selectedIds)) {
    const it = items.find((r) => r.id === id);
    if (!it || it.type === 'temp') state.selectedIds.delete(id);
  }
  updateChrome(); renderList();
}

async function refreshFolderState() {
  if (!hasFileSystemAccess()) { state.folderStatus = 'unsupported'; return updateChrome(); }
  try {
    const root = await getRoot();
    state.root = root; state.folderName = root?.name || '';
    if (!root) { state.folderStatus = 'no-folder'; return updateChrome(); }
    if ((await permissionState(root)) !== 'granted') { state.folderStatus = 'permission-needed'; return reloadData(); }
    if (!(await verifyRootExists(root))) { state.folderStatus = 'folder-missing'; return reloadData(); }
    state.folderStatus = 'connected';
    chrome.runtime?.sendMessage?.({ type: 'keep-alive' })?.catch?.(() => {});
    await purgeExpiredItems().catch(() => {});
    const flushRes = await flush();
    await purgeOldTrash(root, state.settings.trashRetentionDays).catch(() => 0);
    await reloadData();
    if (flushRes.flushed > 0) showToast(`Saved ${flushRes.flushed} queued item${flushRes.flushed === 1 ? '' : 's'}`);
  } catch (err) { showToast(`Folder check failed: ${shortErrorMessage(err)}`, { type: 'error' }); }
}

async function handlePickFolder(isDrive = false) {
  try {
    const res = isDrive ? await pickDriveFolder() : await pickRoot();
    if (res.cancelled) return;
    if (res.restricted) return showToast(res.error, { type: 'warn', duration: 5000 });
    if (!isDrive) resetBinaryMetaCache();
    await (isDrive ? reloadData() : refreshFolderState());
    showToast(`${isDrive ? 'Drive folder' : 'Folder'} connected: ${res.handle.name || 'Connected'}`);
  } catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
}

const STORE_LABELS = { link: 'Store Link', note: 'Store Note', todo: 'Store Todo', playlist: 'Store List', tabset: 'Store Tabs', temp: 'Store Temp' };
function updateSaveButtonHint() {
  if (!els.saveBtn) return;
  const raw = els.captureInput.value;
  if (!raw.trim()) {
    els.saveBtn.textContent = 'Store';
    delete els.saveBtn.dataset.detected;
    return;
  }
  const detected = classify(raw, state.chip).type;
  els.saveBtn.textContent = STORE_LABELS[detected] || 'Store';
  els.saveBtn.dataset.detected = detected;
}

function setChip(chip) {
  state.chip = chip;
  document.querySelectorAll('.chip[data-chip]').forEach((b) => b.classList.toggle('is-active', b.dataset.chip === chip));
  els.tempTtlRow.hidden = chip !== 'temp';
  els.tempToggleBtn.classList.toggle('is-active', !els.tempTtlRow.hidden);
  updateSaveButtonHint();
}

async function fetchTitleAsync(item) {
  if (!item || (item.type !== 'link' && item.type !== 'playlist') || !item.source) return;
  try {
    const res = await chrome.runtime.sendMessage({ type: 'fetch-title', url: item.source });
    if (!res?.title) return;
    await updateItem(item.id, ({ meta, body }) => ({
      meta: { ...meta, title: res.title },
      body: meta.type === 'playlist' ? `${res.title}\n${String(body ?? '').split(/\r?\n/).slice(1).join('\n')}` : body,
    }), { touchUpdated: false, allowDisconnected: true });
    await reloadData();
  } catch { /* Keep hostname title silently. */ }
}

async function saveCaptures(inputs) {
  if (!Array.isArray(inputs) || !inputs.length) return;
  let savedCount = 0; let dupCount = 0; let lastType = 'note';
  const autoDriveIds = [];
  for (const entry of inputs) {
    try {
      const payload = entry.kind === 'text'
        ? { text: entry.text, chipOverride: entry.chipOverride || state.chip, titleOverride: entry.titleOverride, expires: entry.expires }
        : { file: entry.file, blob: entry.blob, originalName: entry.originalName, mime: entry.mime, type: entry.kind, source: entry.source };
      const res = await captureItem(payload, { queueCapMb: state.settings.queueCapMb, duplicateDetection: state.settings.duplicateDetection });
      if (res.deduplicated) continue;
      if (res.duplicate) { dupCount++; continue; }
      if (!res.ok && res.error === 'queue-cap') showToast(res.message || 'Reconnect folder first', { type: 'error', duration: 4000 });
      else if (!res.ok && res.queued) showToast(`Not saved — ${res.error}`, { type: 'error' });
      else {
        savedCount++; lastType = res.item?.type || lastType;
        if (entry.kind === 'text' && !entry.titleOverride) fetchTitleAsync(res.item);
        if (state.settings.autoSendFilesToDrive && !res.queued && (res.item?.type === 'file' || res.item?.type === 'image')) autoDriveIds.push(res.item.id);
      }
    } catch (err) { showToast(`Save failed: ${shortErrorMessage(err)}`, { type: 'error' }); }
  }
  if (savedCount > 0 || dupCount > 0) triggerOrbAbsorb(els.orbContainer);
  await reloadData();
  if (dupCount > 0 && savedCount === 0) showToast('Already in box');
  else if (savedCount === 1) showToast(isConnected() ? `Stored in ${TOAST_FOLDERS[lastType] || 'MagicBox'}` : 'Queued locally');
  else if (savedCount > 1) showToast(`${isConnected() ? 'Stored' : 'Queued'} ${savedCount} items`);
  if (autoDriveIds.length) {
    const dRes = await sendItemsToDrive(autoDriveIds);
    await reloadData();
    if (dRes.needConfig) showToast('Configure Drive folder in Settings for auto-send', { type: 'warn' });
    else if (dRes.failedIds.length) showToast(`Drive: ${dRes.sentIds.length} sent, ${dRes.failedIds.length} failed`, { type: 'warn' });
  }
}

async function maybeAutoReconnect() {
  if (state.folderStatus !== 'permission-needed' || !state.root) return;
  try {
    if ((await requestRootPermission(state.root)) === 'granted') {
      await refreshFolderState();
    }
  } catch { /* User dismissed or no live gesture; capture still queues safely. */ }
}

async function submitTextInput(overrideChip = null, ttlMin = null) {
  const text = els.captureInput.value;
  if (!text.trim()) return ttlMin ? showToast('Type or paste a secret first', { type: 'warn' }) : null;
  await maybeAutoReconnect();
  const chip = overrideChip || state.chip;
  const showHint = chip === 'temp' && !state.settings.tempNoticeShown;
  if (showHint) {
    els.tempNotice.hidden = false;
    saveSettings({ tempNoticeShown: true });
  }
  const expires = chip === 'temp' ? nowIso(Date.now() + (ttlMin || 20) * 60000) : null;
  const titleOverride = chip === 'temp' ? (els.tempLabelInput?.value.trim() || undefined) : undefined;
  els.captureInput.value = '';
  if (els.tempLabelInput) els.tempLabelInput.value = '';
  setChip('auto');
  if (showHint) { els.tempTtlRow.hidden = false; els.tempToggleBtn.classList.add('is-active'); }
  await saveCaptures([{ kind: 'text', text, chipOverride: chip, titleOverride, expires }]);
}

async function openTabWithBlob(blob) {
  const url = URL.createObjectURL(blob);
  await chrome.tabs.create({ url });
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function confirmOpenMany(count) {
  els.confirmMessage.textContent = `Open all ${count} links in new tabs?`;
  els.confirmDialog.showModal();
  return new Promise((resolve) => {
    const done = (val) => { els.confirmDialog.close(); resolve(val); };
    $('confirm-ok').onclick = () => done(true);
    $('confirm-cancel').onclick = () => done(false);
  });
}

async function handleCardAction(action, id, extra = {}) {
  if (state.folderStatus === 'permission-needed' && !['toggle-select', 'cancel-edit', 'copy-path'].includes(action)) {
    await maybeAutoReconnect();
  }
  const row = state.items.find((x) => x.id === id);
  const bodyOf = (r) => readItemBody(r, isConnected() ? state.root : null);
  try {
    if (action === 'toggle-select' && row && row.type !== 'temp') {
      if (extra.selected) state.selectedIds.add(id); else state.selectedIds.delete(id);
      updateChrome(); renderList();
    } else if (action === 'copy' && row) {
      const isText = ['note', 'todo', 'tabset', 'playlist', 'temp'].includes(row.type);
      const text = row.type === 'link' ? (row.source || row.preview || row.path) : (isText ? await bodyOf(row) : row.path);
      await navigator.clipboard.writeText(text || '');
      const btn = els.cardList.querySelector(`[data-id="${id}"] [data-action="copy"]`);
      if (btn) {
        btn.classList.add('is-copied');
        btn.innerHTML = '<svg class="ic"><use href="#ic-check"/></svg>';
        setTimeout(() => { btn.classList.remove('is-copied'); btn.innerHTML = '<svg class="ic"><use href="#ic-copy"/></svg>'; }, 900);
      }
      if (row.type === 'temp' && state.settings.clearClipboard && text) { await scheduleClipboardClear(text, 30); showToast('Copied secret (clears in 30s)'); }
      else showToast(row.type === 'file' || row.type === 'image' ? 'Copied path' : 'Copied to clipboard');
    } else if (action === 'copy-path' && row) {
      await navigator.clipboard.writeText(row.path || ''); showToast('Copied relative path');
    } else if (action === 'send-drive' && row) {
      const res = await sendItemToDrive(id);
      if (res.skipped) return showToast('Temp items cannot be sent to Drive', { type: 'warn' });
      if (!res.ok) {
        const cfg = ['NO_DRIVE_FOLDER', 'DRIVE_PERMISSION', 'DRIVE_MISSING'].includes(res.code);
        return showToast(res.error, { type: cfg ? 'warn' : 'error', duration: 4000, actionLabel: cfg ? 'Settings' : null, onAction: cfg ? () => openSettingsModal(els, state) : null });
      }
      await reloadData(); showToast('Copied to Drive folder');
    } else if (action === 'open' && row) {
      if (row.type === 'link') { if (row.source || row.preview) await chrome.tabs.create({ url: row.source || row.preview }); }
      else if (!isConnected() || !state.root) showToast('Reconnect folder first', { type: 'warn' });
      else if (row.type === 'playlist' || row.type === 'tabset') {
        const lines = (await bodyOf(row)).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const urls = (row.type === 'playlist' ? lines.slice(1) : lines).filter((u) => /^https?:\/\//i.test(u));
        if (!urls.length) return showToast('No valid URLs in item', { type: 'warn' });
        if (row.type === 'playlist') await chrome.tabs.create({ url: urls[0] });
        else if (urls.length <= 10 || (await confirmOpenMany(urls.length))) for (const u of urls) await chrome.tabs.create({ url: u });
      } else if (row.type === 'note') await openTabWithBlob(new Blob([await bodyOf(row)], { type: 'text/plain;charset=utf-8' }));
      else await openTabWithBlob(await getFile(state.root, row.path));
    } else if (action === 'toggle-todo' && row) {
      await updateItem(id, ({ meta, body }) => { const nb = toggleTodoLine(body, extra.lineIndex); return { meta: { ...meta }, body: nb, ...parseTodoItems(nb) }; });
      await reloadData();
    } else if ((action === 'edit-item' || action === 'edit-title' || action === 'edit-body') && row) {
      if (state.editingItem?.id === id && action === 'edit-item') { state.editingItem = null; renderList(); }
      else {
        const isBin = row.type === 'file' || row.type === 'image';
        let body = isBin ? '' : await bodyOf(row);
        if (row.type === 'link') body = row.source || body || '';
        else if (row.type === 'playlist') body = String(body || '').split(/\r?\n/).slice(1).join('\n');
        state.editingItem = { id, title: row.title || '', body, focusField: action === 'edit-body' ? 'body' : 'title' };
        renderList();
      }
    } else if (action === 'cancel-edit') {
      state.editingItem = null; renderList();
    } else if (action === 'save-edit' && row) {
      const cleanTitle = String(extra.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || row.title || 'Untitled';
      const rawBody = extra.body !== undefined ? String(extra.body) : null;
      state.editingItem = null;
      await updateItem(id, ({ meta, body }) => {
        const nextMeta = { ...meta, title: cleanTitle };
        let nextBody = rawBody !== null ? rawBody : body;
        if (row.type === 'link' && rawBody !== null) {
          const t = rawBody.trim();
          if (t) {
            const url = /^www\./i.test(t) ? `https://${t}` : t;
            nextMeta.source = url;
            nextMeta.normalizedUrl = normalizeUrl(url);
            nextBody = url;
          }
        } else if (row.type === 'playlist' && rawBody !== null) {
          const urls = rawBody.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          nextBody = [cleanTitle, ...urls].join('\n');
        } else if (row.type === 'tabset' && rawBody !== null) {
          nextBody = rawBody.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).join('\n');
        }
        return { meta: nextMeta, body: nextBody };
      }, { touchUpdated: false, allowDisconnected: true });
      if (row.type === 'temp' && rawBody !== null && state.revealedSecrets.has(id)) state.revealedSecrets.set(id, rawBody);
      await reloadData(); showToast('Saved changes');
    } else if (action === 'toggle-pin' && row) {
      await updateItem(id, ({ meta, body }) => ({ meta: { ...meta, pinned: !meta.pinned }, body }), { touchUpdated: false }); await reloadData();
    } else if (action === 'show-tag' && row) {
      state.tagInputId = state.tagInputId === id ? null : id; renderList();
      els.cardList.querySelector(`[data-id="${id}"] input[data-role="tag-input"]`)?.focus();
    } else if (action === 'add-tag' && row && extra.tag) {
      const cleanTag = extra.tag.replace(/^#/, '').trim().slice(0, 32); state.tagInputId = null;
      if (cleanTag) await updateItem(id, ({ meta, body }) => ({ meta: { ...meta, tags: Array.from(new Set([...(meta.tags || []), cleanTag])) }, body }), { touchUpdated: false });
      await reloadData();
    } else if (action === 'remove-tag' && row) {
      await updateItem(id, ({ meta, body }) => ({ meta: { ...meta, tags: (meta.tags || []).filter((t) => t !== extra.tag) }, body }), { touchUpdated: false }); await reloadData();
    } else if (action === 'toggle-reveal' && row) {
      if (state.revealedSecrets.has(id)) state.revealedSecrets.delete(id); else state.revealedSecrets.set(id, await bodyOf(row));
      renderList();
    } else if (action === 'extend-temp' && row) {
      await extendTempExpiry(id, row.expires, 20); await reloadData(); showToast('Extended +20m');
    } else if (action === 'delete' && row) {
      if (row.type === 'temp') { await deleteTempItem(id, row.path, isConnected() ? state.root : null); state.revealedSecrets.delete(id); await reloadData(); showToast('Deleted Temp item'); }
      else {
        const res = await deleteItem(id); await reloadData();
        if (res.discarded) showToast('Discarded queued item');
        else showToast('Moved to Trash', { duration: 8000, actionLabel: 'Undo', onAction: async () => { await restoreItem(res.record.id); await reloadData(); showToast('Restored item'); } });
      }
    } else if (action === 'restore') { await restoreItem(id); await reloadData(); showToast('Restored from Trash'); }
    else if (action === 'delete-forever') { await deleteTrashForever(id); await reloadData(); showToast('Deleted permanently'); }
    else if (action === 'empty-save-tab') { await saveCurrentTab(); }
    else if (action === 'empty-new-todo') {
      els.captureInput.value = '- [ ] ';
      setChip('todo');
      els.captureInput.focus();
      els.captureInput.setSelectionRange(6, 6);
    }
  } catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
}

async function saveCurrentTab() {
  await maybeAutoReconnect();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.url || !/^https?:\/\//i.test(tab.url)) return showToast('Current tab cannot be saved', { type: 'warn' });
  await saveCaptures([{ kind: 'text', text: tab.url, titleOverride: tab.title || undefined, chipOverride: 'link' }]);
}

function wireEvents() {
  wireSettingsModal({ $, els, state, isConnected, maybeAutoReconnect, handlePickFolder, reloadData, saveSettings });
  onClick('shortcuts-btn', () => els.shortcutsDialog.showModal());
  onClick('shortcuts-close', () => els.shortcutsDialog.close());
  onClick('pick-folder-btn', () => handlePickFolder(false)); onClick('reconnect-pick-btn', () => handlePickFolder(false));
  onClick('missing-pick-btn', () => handlePickFolder(false));
  onClick('reconnect-btn', async () => {
    if (!state.root) return handlePickFolder(false);
    try { if ((await requestRootPermission(state.root)) === 'granted') { await refreshFolderState(); showToast('Folder reconnected'); } }
    catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
  });
  onClick('footer-reconnect-btn', async () => {
    if (state.folderStatus === 'permission-needed' && state.root) {
      try { if ((await requestRootPermission(state.root)) === 'granted') { await refreshFolderState(); showToast('Folder connected'); } }
      catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
    } else if (state.folderStatus === 'no-folder' || state.folderStatus === 'folder-missing') {
      await handlePickFolder(false);
    } else {
      openSettingsModal(els, state);
    }
  });
  onClick('temp-notice-dismiss', () => { els.tempNotice.hidden = true; if (state.chip !== 'temp') els.tempTtlRow.hidden = true; });
  onClick('temp-toggle-btn', () => { els.tempTtlRow.hidden = !els.tempTtlRow.hidden; els.tempToggleBtn.classList.toggle('is-active', !els.tempTtlRow.hidden); });
  onClick('save-btn', () => submitTextInput());
  els.tempLabelInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitTextInput('temp', 20); }
  });
  onClick('save-current-tab-btn', async () => {
    try { await saveCurrentTab(); } catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
  });
  onClick('save-tabs-btn', async () => {
    try {
      await maybeAutoReconnect();
      const urls = (await chrome.tabs.query({ currentWindow: true })).map((t) => t.url).filter((u) => /^https?:\/\//i.test(u || ''));
      if (!urls.length) return showToast('No http(s) tabs to save', { type: 'warn' });
      await saveCaptures([{ kind: 'text', text: urls.join('\n'), chipOverride: 'tabset' }]);
    } catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
  });
  onClick('bulk-clear-btn', () => { state.selectedIds.clear(); updateChrome(); renderList(); });
  onClick('bulk-drive-btn', async () => {
    const res = await sendItemsToDrive(Array.from(state.selectedIds));
    state.selectedIds = new Set(res.failedIds); await reloadData();
    if (res.needConfig) showToast(res.lastError || 'Configure Drive folder in Settings', { type: 'warn', actionLabel: 'Settings', onAction: () => openSettingsModal(els, state) });
    else if (res.failedIds.length) showToast(`${res.sentIds.length} sent, ${res.failedIds.length} failed`, { type: 'warn' });
    else showToast(`Sent ${res.sentIds.length} item${res.sentIds.length === 1 ? '' : 's'} to Drive`);
  });

  els.captureInput.addEventListener('input', updateSaveButtonHint);
  els.captureInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitTextInput(); } });
  document.addEventListener('paste', async (e) => {
    if (e.target !== els.captureInput && (e.target === els.searchInput || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT')) return;
    const img = extractPastedImage(e.clipboardData);
    if (img) { e.preventDefault(); await saveCaptures([{ kind: 'image', file: img, originalName: img.name, mime: img.type }]); }
  });
  document.querySelectorAll('.chip[data-chip]').forEach((b) => b.addEventListener('click', () => setChip(b.dataset.chip)));
  document.querySelectorAll('.chip[data-ttl]').forEach((b) => b.addEventListener('click', () => submitTextInput('temp', Number(b.dataset.ttl))));

  let searchTimer = null;
  const applySearch = (val) => {
    state.query = val; state.page = 1; els.searchClear.hidden = !val; els.searchKbd.hidden = Boolean(val);
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    if (state.items.length > 500 && val) searchTimer = setTimeout(renderList, 80); else renderList();
  };
  els.searchInput.addEventListener('input', () => applySearch(els.searchInput.value));
  onClick('search-clear', () => { els.searchInput.value = ''; applySearch(''); });
  document.querySelectorAll('.tab[data-tab]').forEach((tabBtn) => tabBtn.addEventListener('click', () => {
    state.tab = tabBtn.dataset.tab; state.page = 1;
    document.querySelectorAll('.tab[data-tab]').forEach((b) => { b.classList.toggle('is-active', b === tabBtn); b.setAttribute('aria-selected', String(b === tabBtn)); });
    updateChrome(); renderList();
  }));
  onClick('load-more-btn', () => { state.page++; renderList(); });
  onClick('empty-trash-btn', async () => {
    if (!state.emptyTrashArmed) {
      state.emptyTrashArmed = true; els.emptyTrashBtn.textContent = 'Confirm empty?';
      return setTimeout(() => { state.emptyTrashArmed = false; els.emptyTrashBtn.textContent = 'Empty trash'; }, 4000);
    }
    state.emptyTrashArmed = false; els.emptyTrashBtn.textContent = 'Empty trash';
    try { await emptyAllTrash(); await reloadData(); showToast('Trash emptied'); } catch (err) { showToast(shortErrorMessage(err), { type: 'error' }); }
  });

  document.addEventListener('keydown', (e) => {
    const inField = e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA';
    if (e.key === '/' && !inField && !els.settingsDialog.open && !els.shortcutsDialog.open) { e.preventDefault(); els.searchInput.focus(); }
    else if (e.key === '?' && !inField && !els.settingsDialog.open) { e.preventDefault(); if (els.shortcutsDialog.open) els.shortcutsDialog.close(); else els.shortcutsDialog.showModal(); }
    else if (e.key === 'Escape') {
      if (els.shortcutsDialog.open) els.shortcutsDialog.close();
      else if (els.settingsDialog.open) els.settingsDialog.close();
      else if (state.editingItem) { state.editingItem = null; renderList(); }
      else if (state.query || document.activeElement === els.searchInput) { els.searchInput.value = ''; applySearch(''); els.searchInput.blur(); }
    }
  });

  bindCardListEvents(els.cardList, { onAction: handleCardAction });
  initDropzone({
    overlayEl: els.dropOverlay, onItems: saveCaptures,
    onEmpty: () => showToast('Nothing to store', { type: 'warn' }),
    onError: (msg) => showToast(msg, { type: 'warn' }),
    onDragActive: (active) => { state.dragActive = active; updateChrome(); },
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushActiveNoteEdit().catch(() => {});
    else purgeExpiredItems().then(() => reloadData()).catch(() => {});
  });
  window.addEventListener('pagehide', () => { flushActiveNoteEdit().catch(() => {}); });
  setInterval(() => {
    if (document.visibilityState !== 'hidden' && state.items.some((i) => i.type === 'temp')) {
      tickCountdowns(els.cardList, () => purgeExpiredItems().then(() => reloadData()).catch(() => {}));
    }
  }, 1000);
  chrome.runtime?.onMessage?.addListener((msg) => {
    if (msg?.type === 'focus-input') els.captureInput.focus();
    else if (msg?.type === 'flush') refreshFolderState().then(() => reloadData()).catch(() => {});
    else if (msg?.type === 'purge-expired') purgeExpiredItems().then(() => reloadData()).catch(() => {});
    else if (msg?.type === 'clip-clear' && msg.hash) verifyAndClearClipboard(msg.hash).catch(() => {});
    else if (msg?.type === 'title-fetched' && msg.id && msg.title) {
      updateItem(msg.id, ({ meta, body }) => ({
        meta: { ...meta, title: msg.title },
        body: meta.type === 'playlist' ? `${msg.title}\n${String(body ?? '').split(/\r?\n/).slice(1).join('\n')}` : body,
      }), { touchUpdated: false, allowDisconnected: true }).then(() => reloadData()).catch(() => {});
    } else if (msg?.type === 'bump-item' && msg.id) {
      updateItem(msg.id, ({ meta, body }) => ({ meta, body }), { touchUpdated: true, allowDisconnected: true }).then(() => reloadData()).catch(() => {});
    }
  });
}

async function boot() {
  initOrb(els.orbContainer, els.listScroll, els.scrollSentinel); initToast($('toast-container')); wireEvents();
  try { state.settings = { ...DEFAULT_SETTINGS, ...(await chrome.storage.local.get(DEFAULT_SETTINGS)) }; } catch { state.settings = { ...DEFAULT_SETTINGS }; }
  setAnimationsEnabled(state.settings.animations);
  await reloadData();
  try {
    const sess = await chrome.storage.session?.get?.('focusInputAt');
    if (sess?.focusInputAt && Date.now() - sess.focusInputAt < 2500) {
      await chrome.storage.session.remove('focusInputAt').catch(() => {}); els.captureInput.focus();
    }
  } catch {}
  await refreshFolderState();
}

boot();
