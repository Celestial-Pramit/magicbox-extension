// panel/ui/settings.js — Settings modal UI bindings, Drive folder status display, and switch handlers.

import { requestDrivePermission } from '../../core/drive.js';
import { rebuildIndex } from '../../core/index.js';
import { shortErrorMessage } from '../../core/util.js';
import { setAnimationsEnabled } from './orb.js';
import { showToast } from './toast.js';

export function syncSettingsDisplay(els, state, connected) {
  els.settingsFolderName.textContent = state.folderName || (connected ? 'Connected' : 'Not set');
  const ds = state.driveStatus;
  els.settingsDriveName.textContent = ds.status === 'connected'
    ? (ds.name || 'Connected')
    : ds.status === 'permission-needed'
      ? `${ds.name || 'Drive'} (reconnect)`
      : ds.status === 'missing' ? 'Missing' : 'Not set';
  els.settingsReconnectDrive.hidden = ds.status !== 'permission-needed';
}

export function openSettingsModal(els, state) {
  els.settingAnimations.checked = Boolean(state.settings.animations);
  els.settingAutoDrive.checked = Boolean(state.settings.autoSendFilesToDrive);
  els.settingDedupe.checked = Boolean(state.settings.duplicateDetection);
  els.settingClipClear.checked = Boolean(state.settings.clearClipboard);
  els.settingQueueCap.value = String(state.settings.queueCapMb || 500);
  els.settingsDialog.showModal();
}

export function wireSettingsModal({ $, els, state, isConnected, maybeAutoReconnect, handlePickFolder, reloadData, saveSettings }) {
  const on = (id, fn) => $(id).addEventListener('click', fn);

  on('settings-btn', () => openSettingsModal(els, state));
  on('settings-close', () => els.settingsDialog.close());
  on('settings-change-folder', () => handlePickFolder(false));
  on('settings-pick-drive', () => handlePickFolder(true));

  on('settings-reconnect-drive', async () => {
    if (!state.driveStatus.handle) return handlePickFolder(true);
    try {
      if ((await requestDrivePermission(state.driveStatus.handle)) === 'granted') {
        await reloadData();
        showToast('Drive reconnected');
      }
    } catch (err) {
      showToast(shortErrorMessage(err), { type: 'error' });
    }
  });

  const runRescan = async () => {
    await maybeAutoReconnect?.();
    if (!isConnected() || !state.root) return showToast('Connect folder first', { type: 'warn' });
    try {
      const res = await rebuildIndex(state.root);
      await reloadData();
      showToast(`Indexed ${res.count} items${res.binaryMetaMissing ? ' (binary-meta.json missing)' : ''}`, { duration: 4000 });
    } catch (err) {
      showToast(`Rescan failed: ${shortErrorMessage(err)}`, { type: 'error' });
    }
  };
  on('rebuild-index-btn', runRescan);
  on('rescan-folder-btn', runRescan);

  els.settingAnimations.addEventListener('change', () => {
    saveSettings({ animations: els.settingAnimations.checked });
    setAnimationsEnabled(els.settingAnimations.checked);
  });
  els.settingAutoDrive.addEventListener('change', () => saveSettings({ autoSendFilesToDrive: els.settingAutoDrive.checked }));
  els.settingDedupe.addEventListener('change', () => saveSettings({ duplicateDetection: els.settingDedupe.checked }));
  els.settingClipClear.addEventListener('change', () => saveSettings({ clearClipboard: els.settingClipClear.checked }));
  els.settingQueueCap.addEventListener('change', () => {
    const val = Math.max(50, Math.min(5000, Number(els.settingQueueCap.value) || 500));
    els.settingQueueCap.value = String(val);
    saveSettings({ queueCapMb: val });
  });
}
