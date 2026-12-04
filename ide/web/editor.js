'use strict';

/**
 * Dedicated Code Editor Module for DIT Studio:
 * - Real Tab / Shift+Tab indentation + Enter auto-indent
 * - Single-pass synced 8-language syntax highlighting backdrop (static helper shared with Split Editor)
 * - Inline Find & Replace (Ctrl+F / Ctrl+H: case, whole-word, regex, replace/all)
 * - Programmatic-safe Undo/Redo stack (Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z)
 * - Ctrl+/ comment toggle, Alt+Up/Down move lines, auto-close brackets/quotes, Alt+Z word wrap
 * - Clickable Breakpoint Gutter + Active Debug Line highlight (DAP integration)
 * - Auto-triggered caret-positioned IntelliSense (Lua 5.5 + LSP), Signature Help, Hover & F1/F12/Shift+F12
 */
class DitCodeEditor {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.input = document.getElementById('codeInput');
    this.hlEl = document.getElementById('codeHighlight');
    this.gutter = document.getElementById('gutter');
    this.popup = document.getElementById('completePopup');
    this.hoverEl = document.getElementById('hoverTip');
    this.sigEl = document.getElementById('sigHelpTip');

    // Find & Replace Bar elements
    this.findBar = document.getElementById('findBar');
    this.findInput = document.getElementById('findInput');
    this.replaceRow = document.getElementById('findReplaceRow');
    this.replaceInput = document.getElementById('replaceInput');
    this.findCountEl = document.getElementById('findCount');
    this.findOpts = { caseSens: false, wholeWord: false, regex: false };
    this.findMatches = [];
    this.findIdx = -1;

    this.compItems = [];
    this.compSel = 0;
    this.compReplaceLen = 0;
    this.compTimer = null;
    this.sigTimer = null;
    this.hoverTimer = null;
    this.hoverHideTimer = null;
    this.lastHoverKey = '';
    this.measureCtx = null;

    this.wordWrap = false;
    this.activeDebugLine = 0;
    this.activeDebugPath = '';
    this._undoMap = new Map();
    this._undoSnapTimer = null;
    this._inUndoRedo = false;

    this._bindEvents();
    this._bindFindBar();
  }

  _getDoc() {
    return this.hooks.getActiveDoc ? this.hooks.getActiveDoc() : null;
  }

  _getLang() {
    const doc = this._getDoc();
    return (doc && doc.lang) || 'aardio';
  }

  _isLua() {
    const lang = this._getLang();
    return lang === 'lua' || lang === 'lua54' || lang === 'teal';
  }

  _indentUnit() {
    const lang = this._getLang();
    if (lang === 'lua' || lang === 'lua54' || lang === 'teal' || lang === 'js') return '  ';
    if (lang === 'starlark' || lang === 'php') return '    ';
    return '\t';
  }

  _commentPrefix() {
    const lang = this._getLang();
    if (lang === 'lua' || lang === 'lua54' || lang === 'teal') return '-- ';
    if (lang === 'starlark') return '# ';
    return '// ';
  }

  _charWidth() {
    if (!this.measureCtx) {
      const c = document.createElement('canvas');
      this.measureCtx = c.getContext('2d');
      this.measureCtx.font = '13px Consolas, "Courier New", monospace';
    }
    return this.measureCtx.measureText('M').width || 7.8;
  }

  // ============================================================
  // Programmatic-Safe Per-Document Undo / Redo Stack
  // ============================================================

  _undoKey() {
    const doc = this._getDoc();
    return (doc && (doc.tabKey || doc.path)) || '__default__';
  }

  _getUndoState() {
    const k = this._undoKey();
    let st = this._undoMap.get(k);
    if (!st) {
      st = { undo: [{ val: this.input.value, s: 0, e: 0 }], redo: [] };
      this._undoMap.set(k, st);
    }
    return st;
  }

  pushUndoSnapshot(force) {
    if (this._inUndoRedo) return;
    const st = this._getUndoState();
    const cur = { val: this.input.value, s: this.input.selectionStart || 0, e: this.input.selectionEnd || 0 };
    const top = st.undo[st.undo.length - 1];
    if (top && top.val === cur.val && !force) return;
    st.undo.push(cur);
    if (st.undo.length > 150) st.undo.shift();
    st.redo = [];
  }

  undo() {
    const st = this._getUndoState();
    const top = st.undo[st.undo.length - 1];
    if (top && top.val !== this.input.value) {
      st.undo.push({ val: this.input.value, s: this.input.selectionStart || 0, e: this.input.selectionEnd || 0 });
    }
    if (st.undo.length <= 1) return false;
    const cur = st.undo.pop();
    st.redo.push(cur);
    const prev = st.undo[st.undo.length - 1];
    this._applyUndoEntry(prev);
    return true;
  }

  redo() {
    const st = this._getUndoState();
    if (!st.redo.length) return false;
    const next = st.redo.pop();
    st.undo.push(next);
    this._applyUndoEntry(next);
    return true;
  }

  _applyUndoEntry(entry) {
    this._inUndoRedo = true;
    this.input.value = entry.val;
    this.input.setSelectionRange(entry.s, entry.e);
    this.renderHighlight();
    this.renderGutter();
    this._emitCursor();
    if (this.hooks.onInput) this.hooks.onInput(this.input.value);
    this._inUndoRedo = false;
  }

  getValue() {
    return this.input.value;
  }

  setValue(text, diagnostics, preserveUndo) {
    if (preserveUndo) this.pushUndoSnapshot(false);
    this.input.value = text || '';
    const k = this._undoKey();
    if (!preserveUndo && !this._undoMap.has(k)) {
      this._undoMap.set(k, { undo: [{ val: this.input.value, s: 0, e: 0 }], redo: [] });
    } else if (preserveUndo) {
      this.pushUndoSnapshot(false);
    }
    this.hidePopups();
    this.renderHighlight();
    this.renderGutter(diagnostics);
    this._emitCursor();
    if (this.findBar && !this.findBar.classList.contains('hidden')) this._runFind(false);
  }

  setDebugLocation(path, line1) {
    this.activeDebugPath = path || '';
    this.activeDebugLine = Number(line1) || 0;
    this.renderGutter();
  }

  setWordWrap(on) {
    this.wordWrap = !!on;
    this.input.classList.toggle('wrap-on', this.wordWrap);
    if (this.hlEl) this.hlEl.classList.toggle('wrap-on', this.wordWrap);
    this._syncScroll();
  }

  toggleWordWrap() {
    this.setWordWrap(!this.wordWrap);
    return this.wordWrap;
  }

  focus() {
    this.input.focus();
  }

  getCaretLineCol() {
    const pos = this.input.selectionStart || 0;
    const before = this.input.value.slice(0, pos);
    const lines = before.split('\n');
    const col0 = lines[lines.length - 1].length;
    return {
      pos,
      line0: lines.length - 1,
      col0,
      line1: lines.length,
      col1: col0 + 1
    };
  }

  _visualCol(lineStr, col0) {
    let v = 0;
    const lim = Math.min(lineStr.length, col0);
    for (let i = 0; i < lim; i++) {
      v += lineStr[i] === '\t' ? (4 - (v % 4)) : 1;
    }
    return v;
  }

  getCaretPixelPos() {
    const { line0, col0 } = this.getCaretLineCol();
    const curLine = (this.input.value.split('\n')[line0] || '');
    const vcol = this._visualCol(curLine, col0);
    const cw = this._charWidth();
    const x = 12 + vcol * cw - this.input.scrollLeft;
    const y = 8 + (line0 + 1) * 20 - this.input.scrollTop;
    const maxW = Math.max(120, this.input.clientWidth - 300);
    const maxH = Math.max(40, this.input.clientHeight - 230);
    return {
      left: Math.max(8, Math.min(x, maxW)),
      top: Math.max(24, Math.min(y, maxH)),
      rawTop: 8 + line0 * 20 - this.input.scrollTop
    };
  }

  jumpToLine(line1, col1) {
    const lines = this.input.value.split('\n');
    const li = Math.min(Math.max(0, (Number(line1) || 1) - 1), Math.max(0, lines.length - 1));
    let off = 0;
    for (let i = 0; i < li; i++) {
      off += lines[i].length + 1;
    }
    const c = Math.max(0, Math.min((Number(col1) || 1) - 1, (lines[li] || '').length));
    off += c;
    this.input.focus();
    this.input.setSelectionRange(off, off);
    this.input.scrollTop = Math.max(0, (li - 4) * 20);
    this._syncScroll();
    this.renderGutter();
    this._emitCursor();
  }

  hideCompletion() {
    this.compItems = [];
    this.compSel = 0;
    if (this.popup) this.popup.classList.add('hidden');
  }

  hideSignature() {
    if (this.sigEl) this.sigEl.classList.add('hidden');
  }

  hideHover() {
    if (this.hoverEl) this.hoverEl.classList.add('hidden');
    this.lastHoverKey = '';
  }

  hidePopups() {
    this.hideCompletion();
    this.hideSignature();
    this.hideHover();
  }

  _syncScroll() {
    if (this.gutter) this.gutter.scrollTop = this.input.scrollTop;
    if (this.hlEl) {
      this.hlEl.scrollTop = this.input.scrollTop;
      this.hlEl.scrollLeft = this.input.scrollLeft;
    }
  }

  _findMatchingBracketLine() {
    const s = this.input.value;
    const pos = this.input.selectionStart || 0;
    const pairs = { '(': ')', '[': ']', '{': '}', ')': '(', ']': '[', '}': '{' };
    let idx = -1;
    if (pairs[s[pos]]) idx = pos;
    else if (pos > 0 && pairs[s[pos - 1]]) idx = pos - 1;
    if (idx === -1) return '';
    const ch = s[idx];
    const target = pairs[ch];
    const dir = (ch === '(' || ch === '[' || ch === '{') ? 1 : -1;
    let depth = 0;
    for (let i = idx; i >= 0 && i < s.length; i += dir) {
      if (s[i] === ch) depth++;
      else if (s[i] === target) {
        depth--;
        if (depth === 0) {
          const ln = s.slice(0, i).split('\n').length;
          return `配对 ${ch}${target} @L${ln}`;
        }
      }
    }
    return `未闭合 ${ch}`;
  }

  _emitCursor() {
    if (this.hooks.onCursor) {
      const info = this.getCaretLineCol();
      info.bracket = this._findMatchingBracketLine();
      this.hooks.onCursor(info);
    }
  }

  renderGutter(diagnostics) {
    if (!this.gutter) return;
    const doc = this._getDoc();
    const diags = diagnostics || (doc && doc.diagnostics) || [];
    const nlines = Math.max(1, this.input.value.split('\n').length);
    const errLines = new Set(diags.map((d) => (d && d.range && d.range.start) ? (d.range.start.line + 1) : (Number(d && d.line) || 1)));
    const curLine = this.getCaretLineCol().line1;
    const bps = this.hooks.getBreakpoints ? this.hooks.getBreakpoints(doc) : null;
    const isDebugDoc = !!(doc && this.activeDebugLine > 0 && (!this.activeDebugPath || this.activeDebugPath.endsWith(doc.path) || doc.path.endsWith(this.activeDebugPath)));

    const parts = [];
    for (let i = 1; i <= nlines; i++) {
      let cls = 'gline';
      if (errLines.has(i)) cls += ' has-err';
      if (i === curLine) cls += ' cur';
      if (bps && bps.has(i)) cls += ' has-bp';
      if (isDebugDoc && i === this.activeDebugLine) cls += ' dbg-cur';
      parts.push(`<div class="${cls}" data-line="${i}" title="点击切换第 ${i} 行断点">${i}</div>`);
    }
    this.gutter.innerHTML = parts.join('');
    this.gutter.scrollTop = this.input.scrollTop;
  }

  /** Static single-pass lexical highlighter (XSS-safe, shared with Split Editor). */
  static highlightSource(src, lang) {
    const esc = window.DitUtils.escHtml;
    const s = src || '';
    const isLua = (lang === 'lua' || lang === 'lua54' || lang === 'teal');
    const isStar = (lang === 'starlark');
    const isPhp = (lang === 'php');
    const isJs = (lang === 'js');
    const isAau = (lang === 'aardio' || lang === 'aardio-jit' || lang === 'aardio-spec');

    let KW;
    if (isLua) {
      KW = new Set(['local', 'global', 'record', 'enum', 'type', 'interface', 'function', 'end', 'if', 'then', 'elseif', 'else', 'for', 'in', 'while', 'do', 'repeat', 'until', 'return', 'break', 'as', 'is', 'nil', 'true', 'false', 'and', 'or', 'not', 'require']);
    } else if (isPhp) {
      KW = new Set(['function', 'class', 'interface', 'trait', 'extends', 'implements', 'namespace', 'use', 'public', 'protected', 'private', 'static', 'readonly', 'const', 'var', 'if', 'elseif', 'else', 'switch', 'case', 'match', 'for', 'foreach', 'as', 'while', 'do', 'try', 'catch', 'finally', 'throw', 'return', 'yield', 'fn', 'new', 'echo', 'print', 'require', 'require_once', 'include', 'include_once', 'array', 'true', 'false', 'null']);
    } else if (isJs) {
      KW = new Set(['const', 'let', 'var', 'function', 'async', 'await', 'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'try', 'catch', 'finally', 'throw', 'class', 'extends', 'new', 'this', 'typeof', 'instanceof', 'import', 'export', 'null', 'undefined', 'true', 'false']);
    } else if (isStar) {
      KW = new Set(['def', 'return', 'if', 'elif', 'else', 'for', 'in', 'and', 'or', 'not', 'pass', 'break', 'continue', 'load', 'lambda', 'True', 'False', 'None']);
    } else {
      KW = new Set(['var', 'function', 'class', 'ctor', 'this', 'owner', 'namespace', 'import', 'if', 'elseif', 'else', 'select', 'case', 'for', 'while', 'try', 'catch', 'return', 'break', 'continue', 'null', 'true', 'false']);
    }
    const NS = new Set(['string', 'table', 'math', 'io', 'os', 'raw', 'thread', 'fiber', 'time', 'win', 'JSON', 'console', 'aio', 'sync', 'bundle', 'crypto', 'dit', 'shared', 'com', 'zlib', 'dns', 'ssh', 'sftp', 'fsys', 'winform', 'mainForm', 'Promise', 'Math', 'Array', 'Object', 'dit_shared']);

    const out = [];
    let i = 0;
    const n = s.length;
    while (i < n) {
      const ch = s[i];
      const nx = s[i + 1] || '';

      if (isAau && s.startsWith('/*DSG{{*/', i)) { out.push('<span class="hl-dsg">/*DSG{{*/</span>'); i += 9; continue; }
      if (isAau && s.startsWith('/*}}*/', i)) { out.push('<span class="hl-dsg">/*}}*/</span>'); i += 6; continue; }

      if (isPhp && (s.startsWith('<?php', i) || s.startsWith('<?=', i))) {
        const tlen = s.startsWith('<?php', i) ? 5 : 3;
        out.push(`<span class="hl-dsg">${esc(s.slice(i, i + tlen))}</span>`);
        i += tlen; continue;
      }
      if (isPhp && ch === '?' && nx === '>') { out.push('<span class="hl-dsg">?&gt;</span>'); i += 2; continue; }

      if (((!isLua && !isStar) && ch === '/' && nx === '/') ||
          (isLua && ch === '-' && nx === '-') ||
          ((isStar || isPhp) && ch === '#')) {
        let j = s.indexOf('\n', i);
        if (j === -1) j = n;
        out.push(`<span class="hl-com">${esc(s.slice(i, j))}</span>`);
        i = j; continue;
      }

      if (!isLua && !isStar && ch === '/' && nx === '*') {
        let j = s.indexOf('*/', i + 2);
        j = j === -1 ? n : j + 2;
        out.push(`<span class="hl-com">${esc(s.slice(i, j))}</span>`);
        i = j; continue;
      }

      if (ch === '"' || ch === "'" || (isJs && ch === '`')) {
        let j = i + 1;
        while (j < n) {
          if (s[j] === '\\' && (ch === "'" || !isAau)) { j += 2; continue; }
          if (s[j] === ch) { j++; break; }
          if (s[j] === '\n' && ch !== '`') break;
          j++;
        }
        out.push(`<span class="hl-str">${esc(s.slice(i, j))}</span>`);
        i = j; continue;
      }

      if (isPhp && ch === '$' && /[A-Za-z_]/.test(nx)) {
        let j = i + 2;
        while (j < n && /[A-Za-z0-9_]/.test(s[j])) j++;
        out.push(`<span class="hl-ns">${esc(s.slice(i, j))}</span>`);
        i = j; continue;
      }

      if ((ch >= '0' && ch <= '9') && (i === 0 || !/[A-Za-z0-9_]/.test(s[i - 1]))) {
        let j = i + 1;
        if (ch === '0' && (s[j] === 'x' || s[j] === 'X')) {
          j++;
          while (j < n && /[0-9a-fA-F]/.test(s[j])) j++;
        } else {
          while (j < n && /[0-9._]/.test(s[j])) j++;
        }
        out.push(`<span class="hl-num">${esc(s.slice(i, j))}</span>`);
        i = j; continue;
      }

      if (/[A-Za-z_]/.test(ch)) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_]/.test(s[j])) j++;
        const word = s.slice(i, j);
        if (KW.has(word)) out.push(`<span class="hl-kw">${esc(word)}</span>`);
        else if (NS.has(word)) out.push(`<span class="hl-ns">${esc(word)}</span>`);
        else out.push(esc(word));
        i = j; continue;
      }

      out.push(esc(ch));
      i++;
    }
    return out.join('') + (s.endsWith('\n') ? ' ' : '');
  }

  renderHighlight() {
    if (!this.hlEl) return;
    this.hlEl.innerHTML = DitCodeEditor.highlightSource(this.input.value || '', this._getLang());
    this._syncScroll();
  }

  // ============================================================
  // Inline Find & Replace (Ctrl+F / Ctrl+H)
  // ============================================================

  openFind(showReplace) {
    if (!this.findBar) return;
    this.findBar.classList.remove('hidden');
    if (this.replaceRow) this.replaceRow.classList.toggle('hidden', !showReplace);
    const sel = this.input.value.slice(this.input.selectionStart, this.input.selectionEnd);
    if (sel && !sel.includes('\n') && sel.length <= 80 && this.findInput) {
      this.findInput.value = sel;
    }
    if (this.findInput) {
      this.findInput.focus();
      this.findInput.select();
    }
    this._runFind(true);
  }

  closeFind() {
    if (this.findBar) this.findBar.classList.add('hidden');
    this.findMatches = [];
    this.findIdx = -1;
    this.input.focus();
  }

  _buildFindRegex(q) {
    if (!q) return null;
    try {
      let pat = this.findOpts.regex ? q : q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (this.findOpts.wholeWord) pat = `\\b${pat}\\b`;
      return new RegExp(pat, this.findOpts.caseSens ? 'g' : 'gi');
    } catch (_) {
      return null;
    }
  }

  _runFind(jumpFirst) {
    const q = (this.findInput && this.findInput.value) || '';
    this.findMatches = [];
    if (!q) {
      if (this.findCountEl) this.findCountEl.textContent = '0/0';
      return;
    }
    const re = this._buildFindRegex(q);
    if (!re) {
      if (this.findCountEl) this.findCountEl.textContent = '正则错误';
      return;
    }
    const text = this.input.value;
    let m;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) { re.lastIndex++; continue; }
      this.findMatches.push({ start: m.index, end: m.index + m[0].length });
      if (this.findMatches.length >= 2000) break;
    }
    if (!this.findMatches.length) {
      this.findIdx = -1;
      if (this.findCountEl) this.findCountEl.textContent = '无匹配';
      return;
    }
    if (jumpFirst) {
      const caret = this.input.selectionStart || 0;
      let idx = this.findMatches.findIndex((x) => x.start >= caret);
      if (idx === -1) idx = 0;
      this.findIdx = idx;
      this._focusMatch(false);
    } else {
      this.findIdx = Math.min(Math.max(0, this.findIdx), this.findMatches.length - 1);
      if (this.findCountEl) this.findCountEl.textContent = `${this.findIdx + 1}/${this.findMatches.length}`;
    }
  }

  _focusMatch(keepEditorFocus) {
    if (!this.findMatches.length) return;
    if (this.findIdx < 0) this.findIdx = this.findMatches.length - 1;
    if (this.findIdx >= this.findMatches.length) this.findIdx = 0;
    const m = this.findMatches[this.findIdx];
    const line1 = this.input.value.slice(0, m.start).split('\n').length;
    this.input.setSelectionRange(m.start, m.end);
    this.input.scrollTop = Math.max(0, (line1 - 5) * 20);
    this._syncScroll();
    this.renderGutter();
    this._emitCursor();
    if (this.findCountEl) this.findCountEl.textContent = `${this.findIdx + 1}/${this.findMatches.length}`;
    if (keepEditorFocus) this.input.focus();
  }

  findStep(delta) {
    if (!this.findMatches.length) { this._runFind(true); return; }
    this.findIdx = (this.findIdx + delta + this.findMatches.length) % this.findMatches.length;
    this._focusMatch(false);
  }

  replaceOne() {
    if (!this.findMatches.length || this.findIdx < 0) return;
    const m = this.findMatches[this.findIdx];
    const rep = (this.replaceInput && this.replaceInput.value) || '';
    this.pushUndoSnapshot(false);
    this.input.setRangeText(rep, m.start, m.end, 'end');
    this.pushUndoSnapshot(false);
    this._triggerInput();
    this._runFind(true);
  }

  replaceAll() {
    const q = (this.findInput && this.findInput.value) || '';
    const re = this._buildFindRegex(q);
    if (!re) return;
    const rep = (this.replaceInput && this.replaceInput.value) || '';
    const oldVal = this.input.value;
    const nextVal = oldVal.replace(re, rep);
    if (nextVal === oldVal) return;
    this.pushUndoSnapshot(false);
    this.input.value = nextVal;
    this.pushUndoSnapshot(false);
    this._triggerInput();
    this._runFind(false);
  }

  _bindFindBar() {
    if (!this.findBar) return;
    if (this.findInput) {
      this.findInput.addEventListener('input', () => this._runFind(true));
      this.findInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.findStep(e.shiftKey ? -1 : 1); }
        if (e.key === 'Escape') { e.preventDefault(); this.closeFind(); }
      });
    }
    if (this.replaceInput) {
      this.replaceInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.replaceOne(); }
        if (e.key === 'Escape') { e.preventDefault(); this.closeFind(); }
      });
    }
    const bindBtn = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bindBtn('btnFindPrev', () => this.findStep(-1));
    bindBtn('btnFindNext', () => this.findStep(1));
    bindBtn('btnFindClose', () => this.closeFind());
    bindBtn('btnFindToggleRep', () => {
      if (this.replaceRow) this.replaceRow.classList.toggle('hidden');
    });
    bindBtn('btnReplaceOne', () => this.replaceOne());
    bindBtn('btnReplaceAll', () => this.replaceAll());

    const bindOpt = (id, key) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('click', () => {
        this.findOpts[key] = !this.findOpts[key];
        el.classList.toggle('active', this.findOpts[key]);
        this._runFind(true);
      });
    };
    bindOpt('btnFindCase', 'caseSens');
    bindOpt('btnFindWord', 'wholeWord');
    bindOpt('btnFindRegex', 'regex');
  }

  // ============================================================
  // Editing Ergonomics (Indent, Comment Toggle, Move Lines, Auto-Close)
  // ============================================================

  _handleTabIndent(isShift) {
    const el = this.input;
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const unit = this._indentUnit();
    this.pushUndoSnapshot(false);

    if (!isShift && start === end) {
      el.setRangeText(unit, start, end, 'end');
      this.pushUndoSnapshot(false);
      this._triggerInput();
      return;
    }

    const lineStart = start > 0 ? val.lastIndexOf('\n', start - 1) + 1 : 0;
    let lineEnd = val.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = val.length;
    if (end > start && val[end - 1] === '\n') lineEnd = end - 1;
    if (lineEnd < lineStart) lineEnd = lineStart;

    const block = val.slice(lineStart, lineEnd);
    const lines = block.split('\n');
    let deltaStart = 0;
    let deltaTotal = 0;

    const updated = lines.map((ln, idx) => {
      if (!isShift) {
        if (idx === 0) deltaStart = unit.length;
        deltaTotal += unit.length;
        return unit + ln;
      }
      if (ln.startsWith('\t')) {
        if (idx === 0) deltaStart = -1;
        deltaTotal -= 1;
        return ln.slice(1);
      }
      const sp = /^ {1,2}/.exec(ln);
      if (sp) {
        const rm = sp[0].length;
        if (idx === 0) deltaStart = -rm;
        deltaTotal -= rm;
        return ln.slice(rm);
      }
      return ln;
    }).join('\n');

    el.setRangeText(updated, lineStart, lineEnd, 'preserve');
    const newStart = Math.max(lineStart, start + deltaStart);
    const newEnd = Math.max(newStart, end + deltaTotal);
    el.setSelectionRange(newStart, newEnd);
    this.pushUndoSnapshot(false);
    this._triggerInput();
  }

  toggleLineComment() {
    const el = this.input;
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const pref = this._commentPrefix();
    const prefTrim = pref.trim();

    const lineStart = start > 0 ? val.lastIndexOf('\n', start - 1) + 1 : 0;
    let lineEnd = val.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = val.length;
    if (end > start && val[end - 1] === '\n') lineEnd = end - 1;

    const lines = val.slice(lineStart, lineEnd).split('\n');
    const allCommented = lines.every((ln) => ln.trim() === '' || ln.trimStart().startsWith(prefTrim));
    const updated = lines.map((ln) => {
      if (ln.trim() === '') return ln;
      if (allCommented) {
        const m = ln.match(/^([\t ]*)/)[1];
        const rest = ln.slice(m.length);
        if (rest.startsWith(pref)) return m + rest.slice(pref.length);
        if (rest.startsWith(prefTrim)) return m + rest.slice(prefTrim.length);
        return ln;
      }
      return pref + ln;
    }).join('\n');

    this.pushUndoSnapshot(false);
    el.setRangeText(updated, lineStart, lineEnd, 'select');
    this.pushUndoSnapshot(false);
    this._triggerInput();
  }

  moveLines(dir) {
    const el = this.input;
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const lines = val.split('\n');
    const startLine = val.slice(0, start).split('\n').length - 1;
    let endLine = val.slice(0, end).split('\n').length - 1;
    if (end > start && val[end - 1] === '\n') endLine = Math.max(startLine, endLine - 1);

    if (dir < 0 && startLine === 0) return;
    if (dir > 0 && endLine >= lines.length - 1) return;

    this.pushUndoSnapshot(false);
    if (dir < 0) {
      const above = lines[startLine - 1];
      lines.splice(startLine - 1, 1);
      lines.splice(endLine, 0, above);
      const shift = -(above.length + 1);
      el.value = lines.join('\n');
      el.setSelectionRange(Math.max(0, start + shift), Math.max(0, end + shift));
    } else {
      const below = lines[endLine + 1];
      lines.splice(endLine + 1, 1);
      lines.splice(startLine, 0, below);
      const shift = below.length + 1;
      el.value = lines.join('\n');
      el.setSelectionRange(start + shift, end + shift);
    }
    this.pushUndoSnapshot(false);
    this._triggerInput();
  }

  _handleAutoIndentEnter() {
    const el = this.input;
    const val = el.value;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const lineStart = start > 0 ? val.lastIndexOf('\n', start - 1) + 1 : 0;
    const curBefore = val.slice(lineStart, start);
    const leadMatch = /^[\t ]*/.exec(curBefore);
    let indent = leadMatch ? leadMatch[0] : '';

    const trimmed = curBefore.trimEnd();
    const isLua = this._isLua();
    const openBlock = (!isLua && (trimmed.endsWith('{') || trimmed.endsWith('(')))
      || (isLua && /(\bthen|\bdo|\bfunction\s*\([^)]*\)|\{|\()\s*$/.test(trimmed));
    const betweenBraces = (start === end && val[start - 1] === '{' && val[start] === '}');
    if (openBlock) indent += this._indentUnit();

    this.pushUndoSnapshot(false);
    if (betweenBraces) {
      const outer = leadMatch ? leadMatch[0] : '';
      const ins = '\n' + indent + '\n' + outer;
      el.setRangeText(ins, start, end, 'end');
      const caret = start + 1 + indent.length;
      el.setSelectionRange(caret, caret);
    } else {
      el.setRangeText('\n' + indent, start, end, 'end');
    }
    this.pushUndoSnapshot(false);
    this._triggerInput();
  }

  _triggerInput() {
    this.input.dispatchEvent(new Event('input', { bubbles: true }));
  }

  getWordAtCaret() {
    const { line0, col0 } = this.getCaretLineCol();
    const ln = (this.input.value.split('\n')[line0] || '');
    let s = col0, e = col0;
    while (s > 0 && /[\w_]/.test(ln[s - 1])) s--;
    while (e < ln.length && /[\w_]/.test(ln[e])) e++;
    return ln.slice(s, e);
  }

  // ============================================================
  // Caret-Positioned IntelliSense (Lua 5.5 + LSP)
  // ============================================================

  applyCompletion(item) {
    if (!item) return;
    const end = this.input.selectionStart;
    const start = Math.max(0, end - this.compReplaceLen);
    this.pushUndoSnapshot(false);
    this.input.setRangeText(item.label, start, end, 'end');
    this.pushUndoSnapshot(false);
    this.hideCompletion();
    this.input.focus();
    this._triggerInput();
  }

  _renderCompletionPopup() {
    if (!this.compItems.length) { this.hideCompletion(); return; }
    const esc = window.DitUtils.escHtml;
    const { left, top } = this.getCaretPixelPos();
    this.popup.style.left = `${left}px`;
    this.popup.style.top = `${top}px`;
    this.popup.innerHTML = '';

    this.compItems.forEach((it, idx) => {
      const div = document.createElement('div');
      div.className = `popup-item${idx === this.compSel ? ' sel' : ''}`;
      div.innerHTML = `<span class="pk">${esc(it.kind || 'sym')}</span><span>${esc(it.label)}</span><span class="pd">${esc(it.detail || '')}</span>`;
      div.addEventListener('mousedown', (ev) => {
        ev.preventDefault();
        this.applyCompletion(it);
      });
      this.popup.appendChild(div);
    });
    this.popup.classList.remove('hidden');
  }

  async triggerCompletion(explicit) {
    const doc = this._getDoc();
    if (!doc || !this.rpc.connected) return;
    const reqSeq = (this._compSeq = (this._compSeq || 0) + 1);
    const { line0, col0 } = this.getCaretLineCol();
    const curLine = (this.input.value.split('\n')[line0] || '').slice(0, col0);
    const hasDot = /[\w_]\.[\w_]*$/.test(curLine);
    const wordMatch = /([A-Za-z_][\w_]*)$/.exec(curLine);
    if (!explicit && !hasDot && (!wordMatch || wordMatch[1].length < 2)) {
      this.hideCompletion();
      return;
    }

    const merged = [];
    const seen = new Set();
    let repLen = hasDot ? (curLine.split('.').pop() || '').length : (wordMatch ? wordMatch[1].length : 0);

    try {
      const lr = await this.rpc.call('ide.runtime.call', {
        action: 'complete',
        code: this.input.value,
        line: line0,
        col: col0,
        lang: doc.lang
      });
      if (reqSeq !== this._compSeq) return;
      if (lr && lr.ok && Array.isArray(lr.items)) {
        if (typeof lr.replaceLen === 'number') repLen = lr.replaceLen;
        for (const it of lr.items) {
          if (!seen.has(it.label)) { seen.add(it.label); merged.push(it); }
        }
      }
    } catch (_) {}

    try {
      const lspRes = await this.rpc.call('textDocument/completion', {
        textDocument: { uri: doc.uri },
        position: { line: line0, character: col0 }
      }, 'lsp');
      if (reqSeq !== this._compSeq) return;
      for (const it of ((lspRes && lspRes.items) || [])) {
        if (!seen.has(it.label)) {
          seen.add(it.label);
          merged.push({ label: it.label, kind: it.kind === 3 ? 'func' : 'sym', detail: it.detail || 'LSP' });
        }
      }
    } catch (_) {}

    if (!merged.length) { this.hideCompletion(); return; }
    this.compItems = merged.slice(0, 16);
    this.compSel = 0;
    this.compReplaceLen = repLen;
    this._renderCompletionPopup();
  }

  // ============================================================
  // Live Signature Help (`(` / `,`)
  // ============================================================

  async triggerSignatureHelp() {
    const doc = this._getDoc();
    if (!doc || !this.rpc.connected || !this.sigEl) return;
    const { line0, col0 } = this.getCaretLineCol();
    try {
      const r = await this.rpc.call('ide.runtime.call', {
        action: 'signature',
        code: this.input.value,
        line: line0,
        col: col0,
        lang: doc.lang
      });
      if (!r || !r.ok) { this.hideSignature(); return; }
      const esc = window.DitUtils.escHtml;
      const { left, rawTop } = this.getCaretPixelPos();
      this.sigEl.style.left = `${left}px`;
      this.sigEl.style.top = `${Math.max(6, rawTop - 52)}px`;
      const docBtn = r.docId
        ? `<button class="mini-btn accent sig-doc-btn" data-doc-id="${esc(r.docId)}">📖 文档</button>`
        : '';
      this.sigEl.innerHTML =
        `<div class="sig-row"><code class="sig-code">${esc(r.signature || r.func)}</code>${docBtn}</div>` +
        (r.doc && r.doc !== r.signature ? `<div class="sig-desc">${esc(r.doc)}</div>` : '');
      const btn = this.sigEl.querySelector('.sig-doc-btn');
      if (btn) {
        btn.addEventListener('mousedown', (ev) => {
          ev.preventDefault();
          if (this.hooks.onOpenDoc) this.hooks.onOpenDoc(btn.dataset.docId, r.func);
        });
      }
      this.sigEl.classList.remove('hidden');
    } catch (_) {
      this.hideSignature();
    }
  }

  // ============================================================
  // Hover Function Help (Mouse Hover / Ctrl+I) & F1 Instant Help
  // ============================================================

  async _queryHoverAt(line0, col0) {
    const doc = this._getDoc();
    if (!doc || !this.rpc.connected) return null;
    try {
      const hr = await this.rpc.call('ide.runtime.call', {
        action: 'hover',
        code: this.input.value,
        line: line0,
        col: col0,
        lang: doc.lang
      });
      if (hr && hr.ok && hr.content) return hr;
    } catch (_) {}
    try {
      const lh = await this.rpc.call('textDocument/hover', {
        textDocument: { uri: doc.uri },
        position: { line: line0, character: col0 }
      }, 'lsp');
      if (lh && lh.contents) {
        const txt = typeof lh.contents === 'string' ? lh.contents : (lh.contents.value || '');
        if (txt) return { ok: true, symbol: '', content: txt, docId: '' };
      }
    } catch (_) {}
    return null;
  }

  async showHoverAt(line0, col0, anchorPx) {
    const res = await this._queryHoverAt(line0, col0);
    if (!res || !res.content) { this.hideHover(); return; }

    this.hoverEl.innerHTML = '';
    const body = document.createElement('div');
    window.DitMarkdown.renderInto(body, res.content, { showApply: false }, {
      onOpenDocLink: (href) => {
        if (this.hooks.onOpenDoc) this.hooks.onOpenDoc(href);
      }
    });
    this.hoverEl.appendChild(body);

    if (res.docId && this.hooks.onOpenDoc) {
      const foot = document.createElement('div');
      foot.className = 'hover-foot';
      const btn = document.createElement('button');
      btn.className = 'mini-btn accent';
      btn.textContent = `📖 打开完整文档 (${res.docId})`;
      btn.addEventListener('click', () => {
        this.hideHover();
        this.hooks.onOpenDoc(res.docId, res.symbol);
      });
      foot.appendChild(btn);
      this.hoverEl.appendChild(foot);
    }

    const pos = anchorPx || this.getCaretPixelPos();
    this.hoverEl.style.left = `${Math.max(8, Math.min(pos.left, Math.max(80, this.input.clientWidth - 360)))}px`;
    this.hoverEl.style.top = `${Math.max(8, pos.top)}px`;
    this.hoverEl.classList.remove('hidden');
  }

  async openHelpAtCaret() {
    const { line0, col0 } = this.getCaretLineCol();
    const res = await this._queryHoverAt(line0, col0);
    if (res && res.docId && this.hooks.onOpenDoc) {
      this.hooks.onOpenDoc(res.docId, res.symbol);
      return;
    }
    const sig = await this.rpc.call('ide.runtime.call', {
      action: 'signature',
      code: this.input.value,
      line: line0,
      col: col0,
      lang: (this._getDoc() && this._getDoc().lang) || 'aardio'
    }).catch(() => null);
    if (sig && sig.ok && sig.docId && this.hooks.onOpenDoc) {
      this.hooks.onOpenDoc(sig.docId, sig.func);
      return;
    }
    const word = this.getWordAtCaret();
    if (this.hooks.onSearchHelp) this.hooks.onSearchHelp(word || 'global');
  }

  _bindEvents() {
    if (this.gutter) {
      this.gutter.addEventListener('click', (ev) => {
        const lineEl = ev.target.closest('.gline[data-line]');
        if (!lineEl) return;
        const ln = Number(lineEl.dataset.line);
        if (ln > 0 && this.hooks.onToggleBreakpoint) {
          this.hooks.onToggleBreakpoint(ln);
          this.renderGutter();
        }
      });
    }

    this.input.addEventListener('scroll', () => {
      this._syncScroll();
      this.hidePopups();
    });

    this.input.addEventListener('click', () => {
      this.hideCompletion();
      this.hideHover();
      this.renderGutter();
      this._emitCursor();
      this.triggerSignatureHelp();
    });

    this.input.addEventListener('keyup', (e) => {
      this._emitCursor();
      if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) {
        this.renderGutter();
      }
    });

    this.input.addEventListener('input', () => {
      if (!this._inUndoRedo) {
        clearTimeout(this._undoSnapTimer);
        this._undoSnapTimer = setTimeout(() => this.pushUndoSnapshot(false), 380);
      }
      this.renderHighlight();
      this.renderGutter();
      this._emitCursor();
      if (this.hooks.onInput) this.hooks.onInput(this.input.value);

      clearTimeout(this.compTimer);
      clearTimeout(this.sigTimer);
      const ch = this.input.value[this.input.selectionStart - 1] || '';
      if (ch === '(' || ch === ',') {
        this.hideCompletion();
        this.sigTimer = setTimeout(() => this.triggerSignatureHelp(), 20);
      } else if (ch === ')') {
        this.hideSignature();
      } else {
        this.compTimer = setTimeout(() => this.triggerCompletion(false), ch === '.' ? 10 : 80);
        this.sigTimer = setTimeout(() => this.triggerSignatureHelp(), 120);
      }
    });

    this.input.addEventListener('mousemove', (ev) => {
      clearTimeout(this.hoverTimer);
      const rect = this.input.getBoundingClientRect();
      const relX = ev.clientX - rect.left - 12 + this.input.scrollLeft;
      const relY = ev.clientY - rect.top - 8 + this.input.scrollTop;
      const line0 = Math.floor(relY / 20);
      const vcol = Math.floor(relX / this._charWidth());
      if (line0 < 0 || vcol < 0) return;

      const lines = this.input.value.split('\n');
      const ln = lines[line0];
      if (!ln) return;
      let v = 0, col0 = 0;
      while (col0 < ln.length && v < vcol) {
        v += ln[col0] === '\t' ? (4 - (v % 4)) : 1;
        col0++;
      }
      if (col0 >= ln.length || !/[\w_.]/.test(ln[col0])) return;

      const key = `${line0}:${col0}`;
      if (key === this.lastHoverKey) return;
      const anchor = {
        left: ev.clientX - rect.left + 8,
        top: ev.clientY - rect.top + 18
      };
      this.hoverTimer = setTimeout(() => {
        this.lastHoverKey = key;
        this.showHoverAt(line0, col0, anchor);
      }, 360);
    });

    this.input.addEventListener('mouseleave', () => {
      clearTimeout(this.hoverTimer);
      this.hoverHideTimer = setTimeout(() => this.hideHover(), 280);
    });

    if (this.hoverEl) {
      this.hoverEl.addEventListener('mouseenter', () => clearTimeout(this.hoverHideTimer));
      this.hoverEl.addEventListener('mouseleave', () => this.hideHover());
    }

    const OPEN_PAIRS = { '(': ')', '[': ']', '{': '}', '"': '"', "'": "'" };
    const CLOSE_CHARS = new Set([')', ']', '}', '"', "'"]);

    this.input.addEventListener('keydown', async (e) => {
      // 1. Active IntelliSense popup navigation
      if (!this.popup.classList.contains('hidden') && this.compItems.length > 0) {
        if (e.key === 'ArrowDown') { e.preventDefault(); this.compSel = (this.compSel + 1) % this.compItems.length; this._renderCompletionPopup(); return; }
        if (e.key === 'ArrowUp') { e.preventDefault(); this.compSel = (this.compSel - 1 + this.compItems.length) % this.compItems.length; this._renderCompletionPopup(); return; }
        if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); this.applyCompletion(this.compItems[this.compSel]); return; }
        if (e.key === 'Escape') { e.preventDefault(); this.hideCompletion(); return; }
      }

      // 2. Undo / Redo (programmatic-safe!)
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) this.redo();
        else this.undo();
        return;
      }
      if (e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        this.redo();
        return;
      }

      // 3. Find / Replace / Go to Line / Comment / Move Lines / Word Wrap
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); this.openFind(false); return; }
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); this.openFind(true); return; }
      if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'g') { e.preventDefault(); if (this.hooks.onGoToLine) this.hooks.onGoToLine(); return; }
      if (e.ctrlKey && e.key === '/') { e.preventDefault(); this.toggleLineComment(); return; }
      if (e.altKey && !e.ctrlKey && e.key === 'ArrowUp') { e.preventDefault(); this.moveLines(-1); return; }
      if (e.altKey && !e.ctrlKey && e.key === 'ArrowDown') { e.preventDefault(); this.moveLines(1); return; }
      if (e.altKey && !e.ctrlKey && e.key.toLowerCase() === 'z') { e.preventDefault(); if (this.hooks.onToggleWordWrap) this.hooks.onToggleWordWrap(); else this.toggleWordWrap(); return; }

      // 4. Auto-close brackets/quotes & skip-over & backspace pair delete
      if (!e.ctrlKey && !e.altKey && !e.metaKey) {
        const s = this.input.selectionStart;
        const end = this.input.selectionEnd;
        const v = this.input.value;
        if (e.key === 'Backspace' && s === end && s > 0 && OPEN_PAIRS[v[s - 1]] && v[s] === OPEN_PAIRS[v[s - 1]]) {
          e.preventDefault();
          this.pushUndoSnapshot(false);
          this.input.setRangeText('', s - 1, s + 1, 'end');
          this.pushUndoSnapshot(false);
          this._triggerInput();
          return;
        }
        if (s === end && CLOSE_CHARS.has(e.key) && v[s] === e.key && (e.key !== '"' && e.key !== "'" || v[s - 1] !== '\\')) {
          if (e.key === ')' || e.key === ']' || e.key === '}' || v[s] === e.key) {
            e.preventDefault();
            this.input.setSelectionRange(s + 1, s + 1);
            this._emitCursor();
            return;
          }
        }
        if (OPEN_PAIRS[e.key]) {
          const close = OPEN_PAIRS[e.key];
          const nextCh = v[end] || '';
          const shouldAuto = (s !== end) || !nextCh || /[\s)\]},;:]/.test(nextCh);
          if (shouldAuto) {
            e.preventDefault();
            this.pushUndoSnapshot(false);
            if (s !== end) {
              const sel = v.slice(s, end);
              this.input.setRangeText(e.key + sel + close, s, end, 'preserve');
              this.input.setSelectionRange(s + 1, end + 1);
            } else {
              this.input.setRangeText(e.key + close, s, end, 'end');
              this.input.setSelectionRange(s + 1, s + 1);
            }
            this.pushUndoSnapshot(false);
            this._triggerInput();
            return;
          }
        }
      }

      // 5. Real Tab / Shift+Tab indentation
      if (e.key === 'Tab') {
        e.preventDefault();
        this._handleTabIndent(e.shiftKey);
        return;
      }

      // 6. Auto-indent on Enter
      if (e.key === 'Enter' && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        this._handleAutoIndentEnter();
        return;
      }

      // 7. Standard IDE Shortcuts
      if (e.ctrlKey && e.key.toLowerCase() === 's') { e.preventDefault(); if (this.hooks.onSave) this.hooks.onSave(); return; }
      if (e.ctrlKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (this.hooks.onInlineAi) this.hooks.onInlineAi(); return; }
      if (e.ctrlKey && e.key.toLowerCase() === 'i') { e.preventDefault(); const c = this.getCaretLineCol(); this.showHoverAt(c.line0, c.col0); return; }
      if (e.key === 'F1') { e.preventDefault(); this.openHelpAtCaret(); return; }
      if (e.key === 'F5' && !e.shiftKey) { e.preventDefault(); e.stopPropagation(); if (this.hooks.onRun) this.hooks.onRun(!!(e.ctrlKey || e.metaKey)); return; }
      if (e.ctrlKey && e.key === ' ') { e.preventDefault(); this.triggerCompletion(true); return; }
      if (e.key === 'F12' && e.shiftKey) {
        e.preventDefault();
        const word = this.getWordAtCaret();
        if (word && this.hooks.onFindRefs) this.hooks.onFindRefs(word);
        return;
      }
      if (e.key === 'F12') {
        e.preventDefault();
        const doc = this._getDoc();
        if (!doc) return;
        const { line0, col0 } = this.getCaretLineCol();
        const loc = await this.rpc.call('textDocument/definition', {
          textDocument: { uri: doc.uri },
          position: { line: line0, character: col0 }
        }, 'lsp').catch(() => null);
        if (loc && loc.range) this.jumpToLine(loc.range.start.line + 1);
        return;
      }
      if (e.key === 'Escape') {
        this.hidePopups();
      }
    });
  }
}

window.DitCodeEditor = DitCodeEditor;
