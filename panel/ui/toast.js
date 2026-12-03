// panel/ui/toast.js — Single-slot docked status toast (newest replaces previous, never covers cards).

let containerEl = null;
let activeTimer = null;

export function initToast(el) {
  containerEl = el;
}

/** Show a single toast in the dedicated footer-docked slot (default 2.2 s, Undo uses 8 s). */
export function showToast(message, { type = 'info', duration = 2200, actionLabel = null, onAction = null } = {}) {
  if (!containerEl) return () => {};
  if (activeTimer) {
    clearTimeout(activeTimer);
    activeTimer = null;
  }
  containerEl.innerHTML = '';

  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  toast.setAttribute('role', 'status');

  const msgSpan = document.createElement('span');
  msgSpan.textContent = String(message ?? '');
  toast.appendChild(msgSpan);

  let dismissed = false;
  const dismiss = () => {
    if (dismissed) return;
    dismissed = true;
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    toast.remove();
  };

  if (actionLabel && typeof onAction === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast__action';
    btn.textContent = actionLabel;
    btn.addEventListener('click', async () => {
      dismiss();
      try { await onAction(); } catch {}
    });
    toast.appendChild(btn);
  }

  containerEl.appendChild(toast);
  if (duration > 0) {
    activeTimer = setTimeout(dismiss, duration);
  }
  return dismiss;
}
