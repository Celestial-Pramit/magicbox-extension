// panel/ui/cards.js — Tactile index cards with unified dynamic inline editor (heading + content) & SVG sprite icons.

import { formatCountdown } from '../../core/expiry.js';
import { formatBytes, relativeTime } from '../../core/util.js';

function svgIcon(id, small = false) {
  return `<svg class="ic${small ? ' ic--sm' : ''}"><use href="#ic-${id}"/></svg>`;
}

function makeIconBtn(iconId, action, title, { disabled = false, danger = false, cls = '', text = null } = {}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `card-icon-btn${danger ? ' card-icon-btn--danger' : ''}${cls ? ` ${cls}` : ''}`;
  btn.dataset.action = action;
  btn.title = title;
  btn.setAttribute('aria-label', title);
  btn.disabled = disabled;
  if (text) btn.textContent = text;
  else btn.innerHTML = svgIcon(iconId);
  return btn;
}

export async function flushActiveNoteEdit() {
  // Explicit Save/Cancel in the unified edit tray handles commits; kept exported for panel lifecycle hooks.
}

export function tickCountdowns(listEl, onExpired) {
  let anyExpired = false;
  const now = Date.now();
  for (const el of listEl.querySelectorAll('[data-expires]')) {
    const label = formatCountdown(el.dataset.expires, now);
    el.textContent = label;
    const remMs = Date.parse(el.dataset.expires) - now;
    el.classList.toggle('card__badge--soon', remMs > 0 && remMs <= 5 * 60000);
    if (label === 'Expired') anyExpired = true;
  }
  if (anyExpired) onExpired?.();
}

function renderEmpty(listEl, { isTrash, connected, searchQuery }) {
  const box = document.createElement('div');
  box.className = 'empty-state';
  const strong = document.createElement('strong');
  const p = document.createElement('span');
  if (isTrash) {
    strong.textContent = connected ? 'Trash is empty' : 'Vault paused';
    p.textContent = connected ? 'Deleted items stay here for 30 days.' : 'Reconnect your folder to view Trash.';
  } else if (searchQuery) {
    strong.textContent = 'Nothing matched';
    p.textContent = 'Press Esc to clear search.';
  } else {
    strong.textContent = 'Drop anything into the box';
    p.textContent = 'Links, notes, todos, playlists, secrets, images, or files.';
    const actions = document.createElement('div');
    actions.className = 'empty-state__actions';
    const saveTabBtn = document.createElement('button');
    saveTabBtn.type = 'button'; saveTabBtn.className = 'btn btn--cyan'; saveTabBtn.dataset.action = 'empty-save-tab';
    saveTabBtn.textContent = 'Save current tab';
    const todoBtn = document.createElement('button');
    todoBtn.type = 'button'; todoBtn.className = 'btn btn--ghost'; todoBtn.dataset.action = 'empty-new-todo';
    todoBtn.textContent = 'Try a Todo';
    actions.append(saveTabBtn, todoBtn);
    const keys = document.createElement('div');
    keys.className = 'empty-state__keys';
    keys.innerHTML = '<span><code>Alt+Shift+M</code> panel</span><span><code>Alt+Shift+S</code> quick-save</span><span><code>/</code> search</span><span><code>?</code> keys</span>';
    box.append(strong, p, actions, keys);
    listEl.appendChild(box);
    return;
  }
  box.append(strong, p);
  listEl.appendChild(box);
}

function appendTagsRow(card, item, { connected, showTagInput }) {
  const tags = Array.isArray(item.tags) ? item.tags : [];
  if (!tags.length && !showTagInput) return;
  const row = document.createElement('div');
  row.className = 'card__tags';
  for (const tag of tags) {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.textContent = `#${tag}`;
    if (connected) {
      const rm = document.createElement('button');
      rm.type = 'button'; rm.className = 'tag-pill__x'; rm.dataset.action = 'remove-tag'; rm.dataset.tag = tag;
      rm.textContent = '×'; rm.title = `Remove #${tag}`;
      pill.appendChild(rm);
    }
    row.appendChild(pill);
  }
  if (showTagInput && connected) {
    const inp = document.createElement('input');
    inp.type = 'text'; inp.className = 'tag-input'; inp.placeholder = 'Add tag…';
    inp.setAttribute('list', 'tag-suggestions'); inp.dataset.role = 'tag-input';
    row.appendChild(inp);
  }
  card.appendChild(row);
}

function buildActions(item, { connected, revealedSecrets }) {
  const actions = document.createElement('div');
  actions.className = 'card__actions';
  const hint = 'Reconnect folder first';
  const isBinary = item.type === 'file' || item.type === 'image';
  const editLabel = isBinary ? 'Edit heading' : 'Edit heading & content';

  if (item.type === 'temp') {
    const revealed = revealedSecrets?.has(item.id);
    actions.append(
      makeIconBtn('eye', 'toggle-reveal', revealed ? 'Hide secret' : 'Reveal secret', { disabled: !connected && !item.pending }),
      makeIconBtn('copy', 'copy', 'Copy secret'),
      makeIconBtn('edit', 'edit-item', editLabel, { disabled: !connected && !item.pending }),
      makeIconBtn('', 'extend-temp', 'Extend +20m', { disabled: !connected && !item.pending, text: '+20m' }),
      makeIconBtn('trash', 'delete', !connected ? hint : 'Delete permanently', { disabled: !connected, danger: true })
    );
    return actions;
  }

  const needFolderOpen = item.type !== 'link';
  actions.append(
    makeIconBtn('copy', 'copy', isBinary ? 'Copy path' : 'Copy'),
    makeIconBtn('edit', 'edit-item', editLabel, { disabled: !connected && !item.pending })
  );
  if (item.type !== 'todo') actions.append(makeIconBtn('open', 'open', needFolderOpen && !connected ? hint : 'Open', { disabled: needFolderOpen && (!connected || item.pending) }));
  actions.append(
    makeIconBtn('pin', 'toggle-pin', item.pinned ? 'Unpin' : 'Pin', { disabled: !connected, cls: `card-icon-btn--pin${item.pinned ? ' is-pinned' : ''}` }),
    makeIconBtn('tag', 'show-tag', 'Add tag', { disabled: !connected }),
    makeIconBtn('drive', 'send-drive', item.drive ? 'Send again to Drive' : 'Send to Drive', { disabled: !connected || item.pending, cls: `card-icon-btn--drive${item.drive ? ' is-sent' : ''}` }),
    makeIconBtn('path', 'copy-path', `Copy path (${item.path || ''})`),
    makeIconBtn('trash', 'delete', !connected ? hint : 'Move to Trash', { disabled: !connected, danger: true })
  );
  return actions;
}

const BODY_META = {
  link: { label: 'URL', singleLine: true, mono: true, placeholder: 'https://…' },
  note: { label: 'Content', singleLine: false, mono: false, rows: 3, placeholder: 'Write note…' },
  todo: { label: 'Checklist (- [ ] / - [x])', singleLine: false, mono: true, rows: 3, placeholder: '- [ ] Task item' },
  playlist: { label: 'YouTube URLs (one per line)', singleLine: false, mono: true, rows: 3, placeholder: 'https://youtube.com/…' },
  tabset: { label: 'Tab URLs (one per line)', singleLine: false, mono: true, rows: 3, placeholder: 'https://…' },
  temp: { label: 'Secret value', singleLine: false, mono: true, rows: 2, placeholder: 'Secret…' },
};

function buildEditTray(item, editingItem) {
  const tray = document.createElement('div');
  tray.className = 'card-editor-tray';
  tray.dataset.role = 'edit-tray';

  const titleField = document.createElement('label');
  titleField.className = 'editor-field';
  const titleLbl = document.createElement('span');
  titleLbl.className = 'editor-field__label';
  titleLbl.textContent = 'Heading';
  const titleInput = document.createElement('input');
  titleInput.type = 'text';
  titleInput.className = 'editor-input';
  titleInput.maxLength = 120;
  titleInput.value = editingItem.title ?? item.title ?? '';
  titleInput.placeholder = 'Enter heading title…';
  titleInput.dataset.field = 'title';
  titleField.append(titleLbl, titleInput);
  tray.appendChild(titleField);

  let bodyControl = null;
  const spec = BODY_META[item.type];
  if (spec) {
    const bodyField = document.createElement('label');
    bodyField.className = 'editor-field';
    const bodyLbl = document.createElement('span');
    bodyLbl.className = 'editor-field__label';
    bodyLbl.textContent = spec.label;
    if (spec.singleLine) {
      bodyControl = document.createElement('input');
      bodyControl.type = 'text';
      bodyControl.className = `editor-input${spec.mono ? ' editor-input--mono' : ''}`;
    } else {
      bodyControl = document.createElement('textarea');
      bodyControl.rows = spec.rows || 3;
      bodyControl.className = `editor-textarea${spec.mono ? ' editor-textarea--mono' : ''}`;
    }
    bodyControl.value = editingItem.body ?? '';
    bodyControl.placeholder = spec.placeholder;
    bodyControl.dataset.field = 'body';
    bodyField.append(bodyLbl, bodyControl);
    tray.appendChild(bodyField);
  } else {
    const pill = document.createElement('div');
    pill.className = 'editor-file-pill';
    const info = [item.originalName || item.path, item.size != null ? formatBytes(item.size) : ''].filter(Boolean).join(' · ');
    pill.textContent = `File on disk (unchanged): ${info}`;
    tray.appendChild(pill);
  }

  const footer = document.createElement('div');
  footer.className = 'editor-actions';
  const hint = document.createElement('span');
  hint.className = 'editor-hint';
  hint.textContent = spec && !spec.singleLine ? 'Ctrl+Enter save · Esc cancel' : 'Enter save · Esc cancel';
  const btns = document.createElement('div');
  btns.className = 'editor-actions__btns';
  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button'; cancelBtn.className = 'btn btn--ghost'; cancelBtn.dataset.action = 'cancel-edit'; cancelBtn.textContent = 'Cancel';
  const saveBtn = document.createElement('button');
  saveBtn.type = 'button'; saveBtn.className = 'btn btn--primary'; saveBtn.dataset.action = 'save-edit'; saveBtn.textContent = 'Save';
  btns.append(cancelBtn, saveBtn);
  footer.append(hint, btns);
  tray.appendChild(footer);

  queueMicrotask(() => {
    const focusEl = editingItem.focusField === 'body' && bodyControl ? bodyControl : titleInput;
    focusEl.focus();
    if (focusEl === titleInput) focusEl.select();
  });
  return tray;
}

function buildNormalCard(item, opts) {
  const { connected, revealedSecrets, editingItem, tagInputId, selectedIds } = opts;
  const isEditing = editingItem?.id === item.id;
  const isSelected = Boolean(selectedIds?.has(item.id));
  const card = document.createElement('article');
  card.className = `card card--${item.type || 'note'}${isSelected ? ' is-selected' : ''}${isEditing ? ' is-editing' : ''}${item.pending ? ' is-pending' : ''}${item.error ? ' is-failed' : ''}`;
  card.setAttribute('role', 'listitem');
  card.tabIndex = 0;
  card.dataset.id = item.id;

  const top = document.createElement('div');
  top.className = 'card__top';
  if (item.type !== 'temp') {
    const sel = document.createElement('input');
    sel.type = 'checkbox'; sel.className = 'card__select'; sel.checked = isSelected;
    sel.dataset.role = 'select-card'; sel.setAttribute('aria-label', 'Select item');
    top.appendChild(sel);
  }
  const icon = document.createElement('span');
  icon.className = 'card__icon';
  icon.innerHTML = svgIcon(item.type || 'note');
  const title = document.createElement('span');
  title.className = 'card__title';
  title.dataset.role = 'card-title';
  title.title = 'Double-click to edit';
  title.textContent = item.title || 'Untitled';
  top.append(icon, title);

  if (item.pinned && item.type !== 'temp') {
    const pin = document.createElement('span');
    pin.className = 'card__pin-mark'; pin.title = 'Pinned'; pin.innerHTML = svgIcon('pin', true);
    top.appendChild(pin);
  }
  if (item.drive && item.type !== 'temp') {
    const drv = document.createElement('span');
    drv.className = 'card__badge card__badge--drive';
    drv.title = 'Copied to Drive folder. Google Drive for desktop does the syncing.';
    drv.setAttribute('aria-label', 'Copied to Drive folder');
    drv.innerHTML = svgIcon('drive', true);
    top.appendChild(drv);
  }
  if (item.type === 'todo' && item.todoTotal > 0) {
    const prog = document.createElement('span');
    prog.className = 'card__badge tnum'; prog.textContent = `${item.todoDone || 0}/${item.todoTotal}`;
    top.appendChild(prog);
  } else if ((item.type === 'tabset' || item.type === 'playlist') && item.urlCount > 0) {
    const cnt = document.createElement('span');
    cnt.className = 'card__badge tnum'; cnt.textContent = `${item.urlCount} URL${item.urlCount === 1 ? '' : 's'}`;
    top.appendChild(cnt);
  } else if (item.type === 'temp' && item.expires) {
    const cd = document.createElement('span');
    const remMs = Date.parse(item.expires) - Date.now();
    cd.className = `card__badge card__badge--temp tnum${remMs > 0 && remMs <= 5 * 60000 ? ' card__badge--soon' : ''}`;
    cd.dataset.expires = item.expires;
    cd.textContent = formatCountdown(item.expires);
    top.appendChild(cd);
  }

  const time = document.createElement('span');
  time.className = 'card__time tnum'; time.textContent = relativeTime(item.updated || item.created);
  top.appendChild(time);
  card.appendChild(top);

  if (isEditing) {
    card.appendChild(buildEditTray(item, editingItem));
  } else {
    const actions = buildActions(item, opts);
    if (item.type === 'todo' && Array.isArray(item.todoItems) && item.todoItems.length) {
      const list = document.createElement('div');
      list.className = 'todo-list';
      for (const todo of item.todoItems) {
        const lbl = document.createElement('label');
        lbl.className = `todo-row${todo.checked ? ' is-done' : ''}`;
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = Boolean(todo.checked); cb.disabled = !connected;
        cb.dataset.lineIndex = String(todo.lineIndex);
        const span = document.createElement('span'); span.textContent = todo.text;
        lbl.append(cb, span); list.appendChild(lbl);
      }
      card.appendChild(list);
      const metaRow = document.createElement('div');
      metaRow.className = 'card__meta-row';
      const doneNote = document.createElement('span');
      doneNote.className = 'card__preview';
      const doneCount = item.todoDone || 0;
      const totalCount = item.todoTotal || item.todoItems.length;
      doneNote.textContent = doneCount === totalCount ? 'All tasks complete' : `${doneCount} of ${totalCount} complete`;
      metaRow.append(doneNote, actions);
      card.appendChild(metaRow);
    } else {
      const metaRow = document.createElement('div');
      metaRow.className = 'card__meta-row';
      const preview = document.createElement('div');
      const isTemp = item.type === 'temp';
      const revealed = isTemp && revealedSecrets?.has(item.id);
      const isMono = ['link', 'file', 'image', 'tabset', 'playlist'].includes(item.type);
      preview.className = isTemp ? (revealed ? 'card__preview--secret' : 'card__preview card__preview--mono') : `card__preview${isMono ? ' card__preview--mono' : ''}`;
      if (isTemp) preview.textContent = revealed ? revealedSecrets.get(item.id) : '••••••••';
      else if (item.type === 'file' || item.type === 'image') {
        preview.textContent = [item.size != null ? formatBytes(item.size) : '', item.source || item.path].filter(Boolean).join(' · ');
      } else preview.textContent = item.preview || item.source || item.path || '';
      if (item.type === 'note' && (connected || item.pending)) preview.dataset.action = 'edit-body';
      metaRow.append(preview, actions);
      card.appendChild(metaRow);
    }
  }

  if (item.error || item.pending) {
    const st = document.createElement('div');
    st.className = `card__status ${item.error ? 'card__status--error' : 'card__status--pending'}`;
    st.textContent = item.error ? `Not saved — ${item.error}` : 'Queued — waiting for folder';
    card.appendChild(st);
  }

  if (item.type !== 'temp') appendTagsRow(card, item, { connected, showTagInput: tagInputId === item.id });
  return card;
}

function buildTrashCard(record, connected) {
  const meta = record.meta || {};
  const card = document.createElement('article');
  card.className = `card card--${meta.type || 'file'}`;
  card.setAttribute('role', 'listitem');
  card.tabIndex = 0;
  card.dataset.trashId = record.id;

  const top = document.createElement('div');
  top.className = 'card__top';
  const icon = document.createElement('span');
  icon.className = 'card__icon'; icon.innerHTML = svgIcon(meta.type || 'file');
  const title = document.createElement('span');
  title.className = 'card__title'; title.textContent = meta.title || record.originalRelPath || record.trashName;
  const time = document.createElement('span');
  time.className = 'card__time tnum'; time.textContent = `Deleted ${relativeTime(record.deletedAt)}`;
  top.append(icon, title, time);

  const metaRow = document.createElement('div');
  metaRow.className = 'card__meta-row';
  const preview = document.createElement('div');
  preview.className = 'card__preview card__preview--mono';
  preview.textContent = record.originalRelPath || record.trashName;
  const actions = document.createElement('div');
  actions.className = 'card__actions';
  actions.append(
    makeIconBtn('restore', 'restore', 'Restore', { disabled: !connected }),
    makeIconBtn('trash', 'delete-forever', 'Delete forever', { disabled: !connected, danger: true })
  );
  metaRow.append(preview, actions);
  card.append(top, metaRow);
  return card;
}

export function renderCards(listEl, opts) {
  listEl.innerHTML = '';
  if (!opts.items.length) return renderEmpty(listEl, opts);
  const frag = document.createDocumentFragment();
  for (const entry of opts.items) {
    frag.appendChild(opts.isTrash ? buildTrashCard(entry, opts.connected) : buildNormalCard(entry, opts));
  }
  listEl.appendChild(frag);
}

function readTrayValues(card) {
  const title = card.querySelector('[data-field="title"]')?.value ?? '';
  const bodyEl = card.querySelector('[data-field="body"]');
  return { title, body: bodyEl ? bodyEl.value : undefined };
}

export function bindCardListEvents(listEl, { onAction }) {
  listEl.addEventListener('click', (e) => {
    const target = e.target.closest('[data-action]');
    if (!target || target.disabled) return;
    const card = target.closest('.card');
    if (!card) {
      if (target.dataset.action?.startsWith('empty-')) onAction(target.dataset.action, null, {});
      return;
    }
    const id = card.dataset.id || card.dataset.trashId;
    if (target.dataset.action === 'save-edit') onAction('save-edit', id, readTrayValues(card));
    else onAction(target.dataset.action, id, { tag: target.dataset.tag });
  });
  listEl.addEventListener('dblclick', (e) => {
    const titleEl = e.target.closest('[data-role="card-title"]');
    if (!titleEl) return;
    const card = titleEl.closest('.card');
    if (card?.dataset.id) onAction('edit-title', card.dataset.id);
  });
  listEl.addEventListener('change', (e) => {
    const card = e.target.closest('.card');
    if (!card) return;
    if (e.target.matches('.todo-row input[type="checkbox"]')) onAction('toggle-todo', card.dataset.id, { lineIndex: Number(e.target.dataset.lineIndex) });
    else if (e.target.matches('input[data-role="select-card"]')) onAction('toggle-select', card.dataset.id, { selected: e.target.checked });
  });
  listEl.addEventListener('keydown', (e) => {
    const tray = e.target.closest('[data-role="edit-tray"]');
    if (tray) {
      const card = tray.closest('.card');
      if (e.key === 'Escape') {
        e.preventDefault(); e.stopPropagation();
        if (card?.dataset.id) onAction('cancel-edit', card.dataset.id);
      } else if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (card?.dataset.id) onAction('save-edit', card.dataset.id, readTrayValues(card));
      }
      return;
    }
    if (e.target.matches('input[data-role="tag-input"]') && e.key === 'Enter') {
      e.preventDefault();
      const card = e.target.closest('.card');
      if (card) onAction('add-tag', card.dataset.id, { tag: e.target.value.trim() });
      return;
    }
    const card = e.target.closest('.card');
    if (!card || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT') return;
    if (e.key === 'ArrowDown') { e.preventDefault(); card.nextElementSibling?.focus?.(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); card.previousElementSibling?.focus?.(); }
    else if (e.key === 'Enter' && e.target === card && card.dataset.id) { e.preventDefault(); onAction('open', card.dataset.id); }
  });
}
