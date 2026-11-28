// panel/ui/dropzone.js — Whole-panel drop target with dragDepth counter, sync DataTransfer read,
// folder drop guard, web-dragged <img> fetcher, and paste image extraction.

import {
  decodeDataUri,
  extFromMime,
  isImageMime,
  newId,
  sanitizeFilename,
} from '../../core/util.js';

function extractImageSrcFromHtml(html) {
  if (!html) return null;
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const img = doc.querySelector('img[src]');
    return img?.getAttribute('src') || null;
  } catch {
    return null;
  }
}

function firstUriFromList(uriList) {
  if (!uriList) return '';
  for (const raw of uriList.split(/\r?\n/)) {
    const line = raw.trim();
    if (line && !line.startsWith('#')) return line;
  }
  return '';
}

function filenameFromUrl(urlStr, mime) {
  try {
    if (!urlStr.startsWith('data:')) {
      const u = new URL(urlStr);
      const tail = decodeURIComponent(u.pathname.split('/').pop() || '');
      if (tail && isImageMime(mime, tail)) {
        return sanitizeFilename(tail, { maxBytes: 200, keepExtension: true });
      }
    }
  } catch {
    // Fall back to generated name.
  }
  return `image-${newId()}${extFromMime(mime) || '.png'}`;
}

async function tryFetchWebImage(srcUrl) {
  if (!srcUrl) return null;
  if (srcUrl.startsWith('data:image/')) {
    const { blob, mime } = decodeDataUri(srcUrl);
    return { blob, mime, originalName: filenameFromUrl(srcUrl, mime) };
  }
  if (!/^https?:\/\//i.test(srcUrl)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(srcUrl, { signal: controller.signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    const mime = (blob.type || res.headers.get('content-type') || '').split(';')[0].trim();
    if (!isImageMime(mime, srcUrl)) return null;
    const finalMime = mime.startsWith('image/') ? mime : 'image/png';
    return { blob, mime: finalMime, originalName: filenameFromUrl(srcUrl, finalMime) };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Synchronously extract a pasted image File/Blob from ClipboardEvent.clipboardData. */
export function extractPastedImage(clipboardData) {
  if (!clipboardData) return null;
  const files = Array.from(clipboardData.files || []);
  for (const file of files) {
    if (isImageMime(file.type, file.name)) return file;
  }
  const items = Array.from(clipboardData.items || []);
  for (const item of items) {
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  return null;
}

/** Wire whole-document drag-and-drop with flicker-free dragDepth counter. */
export function initDropzone({ overlayEl, onItems, onEmpty, onError, onDragActive }) {
  let dragDepth = 0;

  const setActive = (active) => {
    if (overlayEl) overlayEl.hidden = !active;
    onDragActive?.(active);
  };

  const reset = () => {
    dragDepth = 0;
    setActive(false);
  };

  document.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth++;
    if (dragDepth === 1) setActive(true);
  });

  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  });

  document.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setActive(false);
  });

  window.addEventListener('blur', reset);
  document.addEventListener('dragend', reset);

  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    reset();

    const dt = e.dataTransfer;
    if (!dt) {
      onEmpty?.();
      return;
    }

    // DataTransfer contents expire after the drop turn; copy synchronously BEFORE any await.
    const rawFiles = Array.from(dt.files || []);
    const rawItems = Array.from(dt.items || []).map((item) => ({
      kind: item.kind,
      type: item.type,
      entry: typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null,
      file: item.kind === 'file' ? item.getAsFile() : null,
    }));
    const plainText = dt.getData('text/plain') || '';
    const uriList = dt.getData('text/uri-list') || '';
    const html = dt.getData('text/html') || '';

    const hasDirectory = rawItems.some((it) => it.entry?.isDirectory);
    if (hasDirectory) {
      onError?.('Folders not supported yet');
    }

    const regularFiles = [];
    if (rawItems.length > 0 && rawItems.some((it) => it.kind === 'file')) {
      for (const it of rawItems) {
        if (it.kind === 'file' && !it.entry?.isDirectory && it.file) {
          regularFiles.push(it.file);
        }
      }
    } else if (!hasDirectory) {
      regularFiles.push(...rawFiles);
    }

    if (regularFiles.length > 0) {
      await onItems?.(
        regularFiles.map((file) => ({
          kind: isImageMime(file.type, file.name) ? 'image' : 'file',
          file,
          originalName: file.name,
          mime: file.type || 'application/octet-stream',
        }))
      );
      return;
    }

    if (hasDirectory) return;

    const uri = firstUriFromList(uriList);
    const imgSrc = extractImageSrcFromHtml(html);
    const candidateImageUrl = imgSrc || (isImageMime('', uri) || uri.startsWith('data:image/') ? uri : '');

    if (candidateImageUrl) {
      const fetched = await tryFetchWebImage(candidateImageUrl);
      if (fetched) {
        await onItems?.([
          {
            kind: 'image',
            blob: fetched.blob,
            mime: fetched.mime,
            originalName: fetched.originalName,
            source: uri || candidateImageUrl,
          },
        ]);
        return;
      }
      const fallbackUrl = uri || (!candidateImageUrl.startsWith('data:') ? candidateImageUrl : '');
      if (fallbackUrl) {
        await onItems?.([{ kind: 'text', text: fallbackUrl, chipOverride: 'link' }]);
        return;
      }
    }

    const text = uri || plainText.trim();
    if (text) {
      await onItems?.([{ kind: 'text', text, chipOverride: uri ? 'link' : 'auto' }]);
      return;
    }

    onEmpty?.();
  });
}
