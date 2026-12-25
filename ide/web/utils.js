'use strict';

/**
 * Shared utility helpers for DIT Studio frontend modules.
 * Single source of truth for HTML escaping, formatting, language tagging, and i18n lookups.
 */
(function initUtils() {
  const HTML_ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => HTML_ESC[c]);
  }

  function fmtBytes(b) {
    const n = Number(b) || 0;
    if (n >= 1024 * 1024 * 1024) return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (n >= 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
  }

  function fmtUptime(ms) {
    const s = Math.floor((Number(ms) || 0) / 1000);
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m${s % 60}s`;
    return `${Math.floor(m / 60)}h${m % 60}m`;
  }

  function t(key, fallback) {
    return window.ditI18n ? window.ditI18n.t(key, fallback) : (fallback || key);
  }

  function pathToUri(p) {
    return 'file:///' + String(p || '').replace(/\\/g, '/').replace(/^\/+/, '');
  }

  function inferLang(p) {
    const low = String(p || '').toLowerCase();
    if (low.endsWith('.lua54')) return 'lua54';
    if (low.endsWith('.lua')) return 'lua';
    if (low.endsWith('.aardio') || low.endsWith('.aau') || low.endsWith('.aarjit') || low.endsWith('.aaspec')) return 'aardio';
    if (low.endsWith('.tl')) return 'teal';
    if (low.endsWith('.star') || low.endsWith('.bzl')) return 'starlark';
    if (low.endsWith('.js') || low.endsWith('.mjs')) return 'js';
    if (low.endsWith('.php') || low.endsWith('.phtml')) return 'php';
    return 'aardio';
  }

  const STDLIB_LANG_DIRS = new Set(['aardio', 'aardio-jit', 'aardio-spec', 'lua', 'lua54', 'teal', 'starlark', 'js', 'php']);

  /**
   * Format a file display name; for namespace index files named `_.<ext>` (e.g. `lib/aardio/fsys/excel/_.aardio`
   * or `fsys/excel/_.aardio`), automatically append its namespace as `_(fsys.excel).aardio`.
   */
  function formatDisplayFileName(filePath, fullPathHint) {
    const raw = String(filePath || '').replace(/\\/g, '/').replace(/\/+$/, '');
    if (!raw) return '';
    const parts = raw.split('/').filter(Boolean);
    const base = parts[parts.length - 1] || raw;
    const m = /^_\.(.+)$/.exec(base);
    if (!m) return base;
    const ext = m[1];

    let dirs = parts.slice(0, -1);
    let hasDrive = /^[A-Za-z]:$/.test(parts[0] || '');
    if (!dirs.length && fullPathHint) {
      const hintParts = String(fullPathHint).replace(/\\/g, '/').replace(/\/+$/, '').split('/').filter(Boolean);
      hasDrive = /^[A-Za-z]:$/.test(hintParts[0] || '');
      dirs = hintParts.slice(0, -1);
    }
    dirs = dirs.filter((seg) => seg && !/^[A-Za-z]:$/.test(seg) && seg !== '.' && seg !== '..');
    if (!dirs.length) return base;

    let nsParts = dirs.slice();
    // Strip leading `lib` / `lib-x64` and language stdlib root (`lib/aardio/...`, `lib/php/...`, etc.)
    let libIdx = -1;
    for (let i = nsParts.length - 1; i >= 0; i--) {
      const lo = nsParts[i].toLowerCase();
      if (lo === 'lib' || lo === 'lib-x64') {
        libIdx = i;
        break;
      }
    }
    if (libIdx >= 0) {
      nsParts = nsParts.slice(libIdx + 1);
      if (nsParts.length > 1 && STDLIB_LANG_DIRS.has(nsParts[0].toLowerCase())) {
        nsParts = nsParts.slice(1);
      }
      if (nsParts.length > 1 && (nsParts[0].toLowerCase() === 'lib' || nsParts[0].toLowerCase() === 'lib-x64')) {
        nsParts = nsParts.slice(1);
      }
    } else if (hasDrive && nsParts.length > 2) {
      nsParts = nsParts.slice(-2);
    }

    if (!nsParts.length) return base;
    return `_(${nsParts.join('.')}).${ext}`;
  }

  function fileLangTag(name) {
    const low = String(name || '').toLowerCase();
    if (low.endsWith('.aardio') || low.endsWith('.aau')) return { cls: 'aardio', label: 'AAU' };
    if (low.endsWith('.aarjit') || low.endsWith('.aaspec')) return { cls: 'aardio', label: 'AAU' };
    if (low.endsWith('.lua54')) return { cls: 'lua54', label: 'L54' };
    if (low.endsWith('.lua')) return { cls: 'lua', label: 'LUA' };
    if (low.endsWith('.tl')) return { cls: 'teal', label: 'TL' };
    if (low.endsWith('.star') || low.endsWith('.bzl')) return { cls: 'starlark', label: 'STAR' };
    if (low.endsWith('.js') || low.endsWith('.mjs')) return { cls: 'js', label: 'JS' };
    if (low.endsWith('.php') || low.endsWith('.phtml')) return { cls: 'php', label: 'PHP' };
    if (low.endsWith('.md')) return { cls: 'md', label: 'MD' };
    if (low.endsWith('.json')) return { cls: 'json', label: 'JSON' };
    return null;
  }

  function debounce(fn, ms) {
    let timer = null;
    return function debounced(...args) {
      clearTimeout(timer);
      timer = setTimeout(() => fn.apply(this, args), ms);
    };
  }

  /**
   * Reusable drag splitter for vertical (col-resize) and horizontal (row-resize) panes.
   * Persists size to localStorage and supports double-click to reset to default.
   */
  function bindSplitter(opts) {
    const handle = opts && opts.handle;
    const target = opts && opts.target;
    if (!handle || !target) return;
    const isVert = opts.axis !== 'y';
    const prop = isVert ? 'width' : 'height';
    const sign = opts.invert ? -1 : 1;
    const storeKey = opts.storageKey || '';

    const clamp = (v) => {
      const min = typeof opts.min === 'function' ? opts.min() : (opts.min || 120);
      const max = typeof opts.max === 'function' ? opts.max() : (opts.max || 1200);
      return Math.max(min, Math.min(max, Math.round(v)));
    };

    const applySize = (px, persist) => {
      const clamped = clamp(px);
      target.style[prop] = `${clamped}px`;
      if (persist && storeKey) {
        try { localStorage.setItem(storeKey, String(clamped)); } catch (_) {}
      }
    };

    if (storeKey) {
      try {
        const saved = Number(localStorage.getItem(storeKey));
        if (Number.isFinite(saved) && saved > 0) applySize(saved, false);
      } catch (_) {}
    }

    handle.addEventListener('dblclick', () => {
      target.style[prop] = opts.defaultCss || '';
      if (storeKey) {
        try { localStorage.removeItem(storeKey); } catch (_) {}
      }
    });

    handle.addEventListener('mousedown', (ev) => {
      if (ev.button !== 0) return;
      ev.preventDefault();
      const startPos = isVert ? ev.clientX : ev.clientY;
      const startSize = isVert ? target.getBoundingClientRect().width : target.getBoundingClientRect().height;
      const bodyCls = isVert ? 'resizing-v' : 'resizing-h';
      handle.classList.add('dragging');
      document.body.classList.add(bodyCls);

      const onMove = (mv) => {
        const cur = isVert ? mv.clientX : mv.clientY;
        applySize(startSize + (cur - startPos) * sign, false);
      };
      const onUp = (up) => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        handle.classList.remove('dragging');
        document.body.classList.remove(bodyCls);
        const cur = isVert ? up.clientX : up.clientY;
        applySize(startSize + (cur - startPos) * sign, true);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  async function pickFolder(rpc, opts) {
    opts = opts || {};
    if (typeof window.ditHostPickFolder === 'function') {
      try {
        const hr = await window.ditHostPickFolder(opts.title || '选择目录', opts.initialDir || '');
        if (hr && (hr.ok || hr.cancelled)) return hr;
      } catch (_) {}
    }
    if (rpc && rpc.connected) {
      return await rpc.call('ide.runtime.call', {
        action: 'pick_folder',
        title: opts.title || '',
        initialDir: opts.initialDir || ''
      }).catch(() => null);
    }
    return null;
  }

  async function pickFile(rpc, opts) {
    opts = opts || {};
    if (typeof window.ditHostPickFile === 'function') {
      try {
        const hr = await window.ditHostPickFile(opts.title || '选择文件', opts.initialDir || '', opts.extCsv || '');
        if (hr && (hr.ok || hr.cancelled)) return hr;
      } catch (_) {}
    }
    if (rpc && rpc.connected) {
      return await rpc.call('ide.runtime.call', {
        action: 'pick_file',
        title: opts.title || '',
        filter: opts.filter || '',
        initialDir: opts.initialDir || ''
      }).catch(() => null);
    }
    return null;
  }

  let _ctxMenuEl = null;

  function closeContextMenu() {
    if (_ctxMenuEl) {
      _ctxMenuEl.remove();
      _ctxMenuEl = null;
    }
  }

  function showContextMenu(x, y, items) {
    closeContextMenu();
    if (!Array.isArray(items) || !items.length) return;
    const menu = document.createElement('div');
    menu.className = 'ctx-menu';
    for (const it of items) {
      if (!it) continue;
      if (it.sep) {
        const hr = document.createElement('div');
        hr.className = 'ctx-sep';
        menu.appendChild(hr);
        continue;
      }
      const row = document.createElement('div');
      row.className = 'ctx-item' + (it.disabled ? ' disabled' : '');
      const lbl = document.createElement('span');
      lbl.textContent = it.label || '';
      row.appendChild(lbl);
      if (it.shortcut) {
        const sc = document.createElement('span');
        sc.className = 'ctx-k';
        sc.textContent = it.shortcut;
        row.appendChild(sc);
      }
      if (!it.disabled && typeof it.fn === 'function') {
        row.addEventListener('mousedown', (ev) => {
          // Preserve textarea/input selection until click commits
          ev.preventDefault();
        });
        row.addEventListener('click', (ev) => {
          ev.stopPropagation();
          closeContextMenu();
          it.fn();
        });
      }
      menu.appendChild(row);
    }
    menu.style.visibility = 'hidden';
    document.body.appendChild(menu);
    const mw = menu.offsetWidth || 200;
    const mh = menu.offsetHeight || 180;
    const left = Math.max(6, Math.min(x, window.innerWidth - mw - 6));
    const top = Math.max(6, Math.min(y, window.innerHeight - mh - 6));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    menu.style.visibility = 'visible';
    _ctxMenuEl = menu;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', closeContextMenu);
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeContextMenu();
    });
    window.addEventListener('blur', closeContextMenu);
    window.addEventListener('resize', closeContextMenu);
  }

  async function clipboardCopy(text) {
    const str = String(text == null ? '' : text);
    if (!str) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(str);
        return true;
      }
    } catch (_) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = str;
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return !!ok;
    } catch (_) {}
    return false;
  }

  async function clipboardReadText() {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        return await navigator.clipboard.readText();
      }
    } catch (_) {}
    return null;
  }

  function buildTextInputMenuItems(el, onMutate) {
    if (!el) return [];
    const s = el.selectionStart != null ? el.selectionStart : 0;
    const e = el.selectionEnd != null ? el.selectionEnd : 0;
    const hasSel = e > s;
    const readOnly = !!el.readOnly || !!el.disabled;
    const selText = hasSel ? String(el.value || '').slice(s, e) : '';
    const replaceSel = (text) => {
      el.focus();
      if (typeof onMutate === 'function') onMutate('before', el);
      if (typeof el.setRangeText === 'function') {
        el.setRangeText(text, s, e, 'end');
      } else {
        const v = String(el.value || '');
        el.value = v.slice(0, s) + text + v.slice(e);
      }
      if (typeof onMutate === 'function') onMutate('after', el);
      else el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    return [
      {
        label: '✂ 剪切',
        shortcut: 'Ctrl+X',
        disabled: readOnly || !hasSel,
        fn: async () => {
          await clipboardCopy(selText);
          replaceSel('');
        }
      },
      {
        label: '📋 复制',
        shortcut: 'Ctrl+C',
        disabled: !hasSel,
        fn: () => clipboardCopy(selText)
      },
      {
        label: '📥 粘贴',
        shortcut: 'Ctrl+V',
        disabled: readOnly,
        fn: async () => {
          const txt = await clipboardReadText();
          if (txt != null) {
            replaceSel(txt);
          } else {
            el.focus();
            try { document.execCommand('paste'); } catch (_) {}
          }
        }
      },
      { sep: true },
      {
        label: '全选',
        shortcut: 'Ctrl+A',
        disabled: !String(el.value || '').length,
        fn: () => {
          el.focus();
          el.select();
        }
      }
    ];
  }

  window.DitUtils = {
    escHtml,
    fmtBytes,
    fmtUptime,
    t,
    pathToUri,
    inferLang,
    formatDisplayFileName,
    fileLangTag,
    debounce,
    bindSplitter,
    pickFolder,
    pickFile,
    closeContextMenu,
    showContextMenu,
    clipboardCopy,
    buildTextInputMenuItems
  };
})();
