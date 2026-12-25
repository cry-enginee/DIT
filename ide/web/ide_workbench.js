'use strict';

/**
 * DIT Studio Standard IDE Workbench Suite (100% pure-source frontend + pure-aardio backend):
 * 1. DitSettingsStore   — Persistent %LOCALAPPDATA%\dit-studio\settings.json (survives random ports!)
 * 2. DitCommandPalette  — Unified Ctrl+Shift+P (Commands), Ctrl+P (Quick Open), Ctrl+G (Go to Line)
 * 3. DitProjectSearch   — Ctrl+Shift+F Global Project Search drawer
 * 4. DitGitPanel        — Git Source Control drawer (status, stage/unstage, Lua 5.5 Diff, commit, branch)
 * 5. DitTerminal        — Integrated Shell Terminal (CMD / PowerShell, stateful CWD, history)
 * 6. DitSplitEditor     — Side-by-Side Secondary Code Editor Pane (Ctrl+\)
 */

// ============================================================
// 1. Persistent IDE Settings Store (Disk-Backed via Pure aardio)
// ============================================================
class DitSettingsStore {
  constructor(rpc) {
    this.rpc = rpc;
    this.data = {
      theme: 'dark',
      locale: 'zh-CN',
      autoSave: false,
      wordWrap: false,
      aiCfg: null,
      aiPreset: 'standard',
      disabledPlugins: [],
      layout: {}
    };
    this.loaded = false;
    this._saveTimer = null;
  }

  async load() {
    try {
      const r = await this.rpc.call('ide.runtime.call', { action: 'settings_read' });
      if (r && r.ok && r.exists && r.json) {
        const parsed = JSON.parse(r.json);
        if (parsed && typeof parsed === 'object') {
          this.data = Object.assign(this.data, parsed);
        }
      }
    } catch (_) {}
    this.loaded = true;
    return this.data;
  }

  get(key, fallback) {
    return this.data[key] !== undefined ? this.data[key] : fallback;
  }

  set(key, val) {
    this.data[key] = val;
    this.scheduleSave();
  }

  patch(obj) {
    Object.assign(this.data, obj);
    this.scheduleSave();
  }

  scheduleSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.flush(), 250);
  }

  async flush() {
    if (!this.rpc || !this.rpc.connected) return;
    try {
      await this.rpc.call('ide.runtime.call', {
        action: 'settings_write',
        json: JSON.stringify(this.data, null, 2)
      });
    } catch (_) {}
  }
}

// ============================================================
// 2. Unified Command Palette (Ctrl+Shift+P / Ctrl+P / Ctrl+G)
// ============================================================
class DitCommandPalette {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.modal = document.getElementById('cmdPaletteModal');
    this.input = document.getElementById('cmdPaletteInput');
    this.listEl = document.getElementById('cmdPaletteList');
    this.hintEl = document.getElementById('cmdPaletteHint');
    this.items = [];
    this.filtered = [];
    this.sel = 0;
    this.mode = 'commands'; // 'commands' | 'files' | 'line'
    this.fileCache = [];
    this._bind();
  }

  _bind() {
    if (!this.modal || !this.input) return;
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.close();
    });
    this.input.addEventListener('input', () => this._refreshList());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.filtered.length) { this.sel = (this.sel + 1) % this.filtered.length; this._render(); }
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (this.filtered.length) { this.sel = (this.sel - 1 + this.filtered.length) % this.filtered.length; this._render(); }
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        this._executeSelected();
      }
    });
  }

  async open(mode) {
    if (!this.modal || !this.input) return;
    this.mode = mode || 'commands';
    this.modal.classList.remove('hidden');
    if (this.mode === 'commands') {
      this.input.value = '>';
    } else if (this.mode === 'line') {
      this.input.value = ':';
    } else {
      this.input.value = '';
      await this._loadProjectFiles();
    }
    this.input.focus();
    this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    this._refreshList();
  }

  close() {
    if (this.modal) this.modal.classList.add('hidden');
  }

  async _loadProjectFiles() {
    const root = this.hooks.getProjectDir ? this.hooks.getProjectDir() : '';
    if (!root) { this.fileCache = []; return; }
    try {
      const r = await this.rpc.call('ide.runtime.call', { action: 'project_fs_all_files', rootDir: root, limit: 800 });
      this.fileCache = (r && r.ok && Array.isArray(r.files)) ? r.files : [];
    } catch (_) {
      this.fileCache = [];
    }
  }

  _fuzzyScore(text, query) {
    if (!query) return 1;
    const t = text.toLowerCase();
    const q = query.toLowerCase();
    const idx = t.indexOf(q);
    if (idx !== -1) return 1000 - idx * 2 - (t.length - q.length);
    let qi = 0, score = 0;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) { score += 10; qi++; }
    }
    return qi === q.length ? score : -1;
  }

  _refreshList() {
    const raw = (this.input && this.input.value) || '';
    if (raw.startsWith('>')) {
      const q = raw.slice(1).trim();
      if (this.hintEl) this.hintEl.textContent = '命令面板（输入关键词筛选 · 删去 > 切换文件快开 · 输入 : 跳行）';
      const cmds = this.hooks.getCommands ? this.hooks.getCommands() : [];
      this.filtered = cmds
        .map((c) => ({ kind: 'cmd', cmd: c, score: this._fuzzyScore(`${c.title} ${c.keywords || ''}`, q) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 40);
    } else if (raw.startsWith(':')) {
      const ln = parseInt(raw.slice(1).trim(), 10);
      if (this.hintEl) this.hintEl.textContent = '跳转行号（例如 :42 或 :42:10，按 Enter 跳转）';
      this.filtered = [{ kind: 'line', line: isNaN(ln) ? 1 : Math.max(1, ln), raw: raw.slice(1).trim() }];
    } else {
      const q = raw.trim();
      if (this.hintEl) this.hintEl.textContent = '快速打开项目文件（输入 > 切命令面板 · 输入 : 跳转行号）';
      this.filtered = this.fileCache
        .map((f) => ({ kind: 'file', file: f, score: this._fuzzyScore(f.path, q) }))
        .filter((x) => x.score >= 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 40);
    }
    this.sel = 0;
    this._render();
  }

  _render() {
    if (!this.listEl) return;
    const esc = window.DitUtils.escHtml;
    if (!this.filtered.length) {
      this.listEl.innerHTML = '<div class="palette-empty">无匹配项（若未打开项目目录，请先打开目录或输入 &gt; 执行命令）</div>';
      return;
    }
    this.listEl.innerHTML = this.filtered.map((it, idx) => {
      const cls = `palette-item${idx === this.sel ? ' sel' : ''}`;
      if (it.kind === 'cmd') {
        return `<div class="${cls}" data-idx="${idx}">
          <span class="pal-main">${esc(it.cmd.icon || '▸')} ${esc(it.cmd.title)}</span>
          <span class="pal-kbd">${esc(it.cmd.shortcut || '')}</span>
        </div>`;
      }
      if (it.kind === 'line') {
        return `<div class="${cls}" data-idx="${idx}">
          <span class="pal-main">↵ 跳转到第 ${it.line} 行</span>
          <span class="pal-kbd">Ctrl+G</span>
        </div>`;
      }
      return `<div class="${cls}" data-idx="${idx}">
        <span class="pal-main">📄 ${esc(it.file.path)}</span>
        <span class="pal-kbd">${window.DitUtils.fmtBytes(it.file.size || 0)}</span>
      </div>`;
    }).join('');
    this.listEl.querySelectorAll('.palette-item').forEach((row) => {
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        this.sel = Number(row.dataset.idx);
        this._executeSelected();
      });
    });
  }

  _executeSelected() {
    const it = this.filtered[this.sel];
    this.close();
    if (!it) return;
    if (it.kind === 'cmd' && it.cmd.run) it.cmd.run();
    else if (it.kind === 'file' && this.hooks.openFile) this.hooks.openFile(it.file.path);
    else if (it.kind === 'line' && this.hooks.jumpToLine) {
      const parts = (it.raw || '').split(':');
      this.hooks.jumpToLine(parseInt(parts[0], 10) || 1, parseInt(parts[1], 10) || 1);
    }
  }
}

// ============================================================
// 3. Global Project Search Panel (Ctrl+Shift+F)
// ============================================================
class DitProjectSearch {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.input = document.getElementById('projSearchInput');
    this.caseBtn = document.getElementById('btnProjSearchCase');
    this.goBtn = document.getElementById('btnProjSearchGo');
    this.summaryEl = document.getElementById('projSearchSummary');
    this.listEl = document.getElementById('projSearchList');
    this.caseSensitive = false;
    this._bind();
  }

  _bind() {
    if (this.caseBtn) {
      this.caseBtn.addEventListener('click', () => {
        this.caseSensitive = !this.caseSensitive;
        this.caseBtn.classList.toggle('active', this.caseSensitive);
        if (this.input && this.input.value.trim()) this.search(this.input.value.trim());
      });
    }
    if (this.goBtn) {
      this.goBtn.addEventListener('click', () => this.search((this.input && this.input.value) || ''));
    }
    if (this.input) {
      this.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.search(this.input.value);
      });
    }
  }

  focus(prefill) {
    if (this.input) {
      if (typeof prefill === 'string' && prefill) this.input.value = prefill;
      this.input.focus();
      this.input.select();
      if (prefill) this.search(prefill);
    }
  }

  async search(query) {
    const q = (query || '').trim();
    const root = this.hooks.getProjectDir ? this.hooks.getProjectDir() : '';
    if (!root) {
      if (this.summaryEl) this.summaryEl.textContent = '请先打开一个项目目录';
      if (this.listEl) this.listEl.innerHTML = '';
      return;
    }
    if (!q) {
      if (this.summaryEl) this.summaryEl.textContent = '输入关键词后按 Enter 搜索整个项目';
      if (this.listEl) this.listEl.innerHTML = '';
      return;
    }
    if (this.summaryEl) this.summaryEl.textContent = `正在搜索 "${q}" ...`;
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'project_search',
      rootDir: root,
      query: q,
      caseSensitive: this.caseSensitive,
      maxResults: 200
    });
    if (!r || !r.ok) {
      if (this.summaryEl) this.summaryEl.textContent = `搜索失败: ${(r && r.error) || ''}`;
      return;
    }
    const matches = r.matches || [];
    if (this.summaryEl) this.summaryEl.textContent = `${matches.length} 处匹配（扫描 ${r.scanned || 0} 文件）`;
    const esc = window.DitUtils.escHtml;
    if (!matches.length) {
      this.listEl.innerHTML = '<div class="muted" style="padding:12px">未找到匹配内容</div>';
      return;
    }
    // Group by file
    const groups = new Map();
    for (const m of matches) {
      if (!groups.has(m.path)) groups.set(m.path, []);
      groups.get(m.path).push(m);
    }
    let html = '';
    for (const [path, list] of groups.entries()) {
      html += `<div class="plug-sec-title">📄 ${esc(path)} (${list.length})</div>`;
      for (const m of list) {
        html += `<div class="cat-row" data-sp="${esc(m.path)}" data-sl="${m.line}" data-sc="${m.col}">
          <div class="cat-row-main">
            <span class="cat-name truncate"><span class="muted">L${m.line}:${m.col}</span> ${esc(m.preview)}</span>
          </div>
        </div>`;
      }
    }
    this.listEl.innerHTML = html;
    this.listEl.querySelectorAll('.cat-row[data-sp]').forEach((row) => {
      row.addEventListener('click', () => {
        if (this.hooks.openAt) {
          this.hooks.openAt(row.dataset.sp, Number(row.dataset.sl), Number(row.dataset.sc));
        }
      });
    });
  }
}

// ============================================================
// 4. Git Source Control Panel (Pure aardio -> git)
// ============================================================
class DitGitPanel {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.branchSel = document.getElementById('gitBranchSelect');
    this.summaryEl = document.getElementById('gitSummary');
    this.commitInput = document.getElementById('gitCommitMsg');
    this.listEl = document.getElementById('gitChangesList');
    this._bind();
  }

  _bind() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('btnGitRefresh', () => this.refresh());
    bind('btnGitStageAll', () => this._act('stage_all'));
    bind('btnGitCommit', () => this._commit());
    if (this.branchSel) {
      this.branchSel.addEventListener('change', async () => {
        const b = this.branchSel.value;
        if (b) await this._act('checkout', { branch: b });
      });
    }
    if (this.commitInput) {
      this.commitInput.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key === 'Enter') this._commit();
      });
    }
  }

  async _act(op, extra) {
    const root = this.hooks.getProjectDir ? this.hooks.getProjectDir() : '';
    if (!root) return;
    const r = await this.rpc.call('ide.runtime.call', Object.assign({ action: 'git_action', rootDir: root, op }, extra || {}));
    if (this.hooks.onStatus) {
      this.hooks.onStatus(r && r.ok ? `Git ${op} 完成` : `Git ${op} 失败: ${(r && r.error) || ''}`);
    }
    await this.refresh();
  }

  async _commit() {
    const msg = (this.commitInput && this.commitInput.value || '').trim();
    if (!msg) { if (this.hooks.onStatus) this.hooks.onStatus('请填写 Git 提交说明'); return; }
    await this._act('commit', { message: msg });
    if (this.commitInput) this.commitInput.value = '';
  }

  async refresh() {
    const root = this.hooks.getProjectDir ? this.hooks.getProjectDir() : '';
    if (!root) {
      if (this.summaryEl) this.summaryEl.textContent = '请先打开一个项目目录';
      if (this.listEl) this.listEl.innerHTML = '';
      return;
    }
    const st = await this.rpc.call('ide.runtime.call', { action: 'git_status', rootDir: root });
    if (!st || !st.ok) {
      if (this.summaryEl) this.summaryEl.textContent = (st && st.error) || 'Git 状态查询失败';
      return;
    }
    const esc = window.DitUtils.escHtml;
    if (!st.isRepo) {
      if (this.summaryEl) this.summaryEl.textContent = st.message || '当前目录不是 Git 仓库';
      if (this.branchSel) this.branchSel.innerHTML = '<option value="">(无仓库)</option>';
      this.listEl.innerHTML = st.gitInstalled
        ? `<div class="tree-empty-cta"><div>当前目录尚未初始化 Git</div><button id="btnGitInitRepo" class="mini-btn accent">初始化 Git 仓库</button></div>`
        : `<div class="muted" style="padding:12px">${esc(st.message || '未检测到 git.exe')}</div>`;
      const btnInit = document.getElementById('btnGitInitRepo');
      if (btnInit) btnInit.addEventListener('click', () => this._act('init'));
      return;
    }

    const files = st.files || [];
    if (this.summaryEl) this.summaryEl.textContent = `分支 ${st.branch} · ${files.length} 项变更`;
    // Populate branches
    const br = await this.rpc.call('ide.runtime.call', { action: 'git_action', rootDir: root, op: 'branches' }).catch(() => null);
    if (this.branchSel) {
      const list = (br && br.ok && Array.isArray(br.branches) && br.branches.length) ? br.branches : [st.branch];
      this.branchSel.innerHTML = list.map((b) => `<option value="${esc(b)}"${b === st.branch ? ' selected' : ''}>🌿 ${esc(b)}</option>`).join('');
    }
    if (!files.length) {
      this.listEl.innerHTML = '<div class="muted" style="padding:12px">工作区干净，暂无未提交改动</div>';
      return;
    }
    const staged = files.filter((f) => f.staged);
    const unstaged = files.filter((f) => f.unstaged);
    let html = '';
    if (staged.length) {
      html += `<div class="plug-sec-title">已暂存 (${staged.length})</div>`;
      html += staged.map((f) => `<div class="cat-row" data-git-diff="${esc(f.path)}">
        <div class="cat-row-main"><span class="cat-name truncate">${esc(f.path)}</span></div>
        <span class="cat-badge gui">${esc(f.xy.trim())}</span>
        <button class="mini-btn" data-git-op="unstage" data-git-path="${esc(f.path)}" title="取消暂存">-</button>
      </div>`).join('');
    }
    if (unstaged.length) {
      html += `<div class="plug-sec-title">未暂存更改 (${unstaged.length})</div>`;
      html += unstaged.map((f) => `<div class="cat-row" data-git-diff="${esc(f.path)}">
        <div class="cat-row-main"><span class="cat-name truncate">${esc(f.path)}</span></div>
        <span class="cat-badge">${esc(f.xy.trim())}</span>
        <button class="mini-btn" data-git-op="stage" data-git-path="${esc(f.path)}" title="暂存">+</button>
        ${f.untracked ? '' : `<button class="mini-btn danger" data-git-op="discard" data-git-path="${esc(f.path)}" title="放弃更改">↶</button>`}
      </div>`).join('');
    }
    this.listEl.innerHTML = html;
    this.listEl.querySelectorAll('[data-git-op]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const op = btn.dataset.gitOp;
        const p = btn.dataset.gitPath;
        if (op === 'discard' && !window.confirm(`确定放弃 ${p} 的未提交修改吗？`)) return;
        this._act(op, { path: p });
      });
    });
    this.listEl.querySelectorAll('[data-git-diff]').forEach((row) => {
      row.addEventListener('click', async () => {
        const rel = row.dataset.gitDiff;
        const dr = await this.rpc.call('ide.runtime.call', { action: 'git_diff', rootDir: root, path: rel });
        if (dr && dr.ok && this.hooks.openDiff) {
          this.hooks.openDiff(`Git Diff: ${rel} (HEAD → Working)`, dr.headText || '', dr.workText || '', rel);
        }
      });
    });
  }
}

// ============================================================
// 5. Integrated Shell Terminal (CMD / PowerShell, Stateful CWD)
// ============================================================
class DitTerminal {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.logEl = document.getElementById('termLog');
    this.cwdEl = document.getElementById('termCwd');
    this.shellSel = document.getElementById('termShell');
    this.input = document.getElementById('termInput');
    this.cwd = '';
    this.history = [];
    this.histIdx = -1;
    this._bind();
  }

  setCwd(dir) {
    if (dir) {
      this.cwd = dir;
      if (this.cwdEl) {
        this.cwdEl.textContent = dir;
        this.cwdEl.title = dir;
      }
    }
  }

  _bind() {
    const runBtn = document.getElementById('btnTermRun');
    const clrBtn = document.getElementById('btnTermClear');
    if (runBtn) runBtn.addEventListener('click', () => this.runInput());
    if (clrBtn) clrBtn.addEventListener('click', () => { if (this.logEl) this.logEl.textContent = ''; });
    if (this.input) {
      this.input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); this.runInput(); return; }
        if (e.key === 'ArrowUp' && this.history.length) {
          e.preventDefault();
          if (this.histIdx === -1) this.histIdx = this.history.length - 1;
          else if (this.histIdx > 0) this.histIdx--;
          this.input.value = this.history[this.histIdx] || '';
        } else if (e.key === 'ArrowDown' && this.histIdx !== -1) {
          e.preventDefault();
          this.histIdx++;
          if (this.histIdx >= this.history.length) { this.histIdx = -1; this.input.value = ''; }
          else this.input.value = this.history[this.histIdx] || '';
        }
      });
    }
  }

  async runInput() {
    if (!this.input) return;
    const cmd = this.input.value.trim();
    if (!cmd) return;
    this.input.value = '';
    this.history.push(cmd);
    if (this.history.length > 80) this.history.shift();
    this.histIdx = -1;
    if (cmd.toLowerCase() === 'cls' || cmd.toLowerCase() === 'clear') {
      if (this.logEl) this.logEl.textContent = '';
      return;
    }

    const shell = (this.shellSel && this.shellSel.value) || 'cmd';
    const cwd = this.cwd || (this.hooks.getProjectDir ? this.hooks.getProjectDir() : '');
    if (this.logEl) {
      this.logEl.textContent += `\n[${shell}] ${cwd || '.'}> ${cmd}\n`;
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'terminal_exec',
      cwd,
      shell,
      command: cmd
    });
    if (r && r.cwd) this.setCwd(r.cwd);
    if (this.logEl) {
      if (r && r.output) this.logEl.textContent += r.output + (r.output.endsWith('\n') ? '' : '\n');
      if (!r || !r.ok || r.exitCode !== 0) {
        this.logEl.textContent += `[exit=${r ? r.exitCode : -1}, ${r ? r.elapsedMs : 0}ms]\n`;
      }
      this.logEl.scrollTop = this.logEl.scrollHeight;
    }
  }
}

// ============================================================
// 6. Side-by-Side Split Editor Pane (Ctrl+\)
// ============================================================
class DitSplitEditor {
  constructor(hooks) {
    this.hooks = hooks || {};
    this.pane = document.getElementById('splitCodePane');
    this.select = document.getElementById('splitDocSelect');
    this.input = document.getElementById('splitCodeInput');
    this.hlEl = document.getElementById('splitCodeHighlight');
    this.active = false;
    this.docKey = null;
    this._bind();
  }

  _bind() {
    const closeBtn = document.getElementById('btnSplitClose');
    if (closeBtn) closeBtn.addEventListener('click', () => this.close());
    if (this.select) {
      this.select.addEventListener('change', () => {
        this.docKey = this.select.value || null;
        this.syncFromDoc();
      });
    }
    if (this.input) {
      this.input.addEventListener('scroll', () => {
        if (this.hlEl) {
          this.hlEl.scrollTop = this.input.scrollTop;
          this.hlEl.scrollLeft = this.input.scrollLeft;
        }
      });
      this.input.addEventListener('input', () => {
        if (!this.docKey || !this.hooks.onEditDoc) return;
        this.hooks.onEditDoc(this.docKey, this.input.value);
        this._renderHl();
      });
      this.input.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.key.toLowerCase() === 's') {
          e.preventDefault();
          if (this.docKey && this.hooks.onSaveDoc) this.hooks.onSaveDoc(this.docKey);
        }
      });
    }
  }

  toggle() {
    if (this.active) this.close();
    else this.open();
    return this.active;
  }

  open(preferredKey) {
    if (!this.pane) return;
    this.active = true;
    this.pane.classList.remove('hidden');
    if (preferredKey) this.docKey = preferredKey;
    this.refreshDocList();
    this.syncFromDoc();
  }

  close() {
    if (!this.pane) return;
    this.active = false;
    this.pane.classList.add('hidden');
  }

  refreshDocList() {
    if (!this.active || !this.select || !this.hooks.getCodeDocs) return;
    const docs = this.hooks.getCodeDocs();
    const esc = window.DitUtils.escHtml;
    if (!docs.length) {
      this.select.innerHTML = '<option value="">(无打开代码文件)</option>';
      this.docKey = null;
      return;
    }
    if (!this.docKey || !docs.some((d) => d.key === this.docKey)) {
      const alt = docs.find((d) => !d.isPrimary) || docs[0];
      this.docKey = alt ? alt.key : null;
    }
    const fmtName = window.DitUtils.formatDisplayFileName;
    this.select.innerHTML = docs.map((d) => `<option value="${esc(d.key)}"${d.key === this.docKey ? ' selected' : ''}>${esc(fmtName ? fmtName(d.path) : d.path)}${d.dirty ? ' *' : ''}</option>`).join('');
  }

  syncFromDoc() {
    if (!this.active || !this.input || !this.hooks.getDocByKey) return;
    const doc = this.docKey ? this.hooks.getDocByKey(this.docKey) : null;
    if (!doc) {
      this.input.value = '';
      if (this.hlEl) this.hlEl.innerHTML = '';
      return;
    }
    if (this.input.value !== doc.text) this.input.value = doc.text || '';
    this._renderHl();
  }

  _renderHl() {
    if (!this.hlEl || !this.hooks.getDocByKey) return;
    const doc = this.docKey ? this.hooks.getDocByKey(this.docKey) : null;
    const lang = (doc && doc.lang) || 'aardio';
    this.hlEl.innerHTML = window.DitCodeEditor.highlightSource(this.input.value || '', lang);
  }
}

window.DitSettingsStore = DitSettingsStore;
window.DitCommandPalette = DitCommandPalette;
window.DitProjectSearch = DitProjectSearch;
window.DitGitPanel = DitGitPanel;
window.DitTerminal = DitTerminal;
window.DitSplitEditor = DitSplitEditor;
