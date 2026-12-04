'use strict';

/**
 * Complete Persistent IDE History Manager (`🕘 历史记录`):
 * Backed by pure-aardio disk storage (`%LOCALAPPDATA%\dit-studio\history\`) so all history
 * survives across IDE restarts regardless of ephemeral `dit serve --port 0` ports:
 *   1. File Local History Timeline (`snapshots`: Save / Format / AI Diff / DSG / Manual) with Diff & Restore
 *   2. Recent Projects (`recentProjects`: 1-click reopen in Drawer, Explorer empty state & Open Modal)
 *   3. Recent Files (`recentFiles`: 1-click reopen across projects)
 *   4. Run / GUI / Profile / Build History (`runHistory`: status, exit code, elapsed ms, re-run)
 *   5. AI Conversation History (`aiHistory`: searchable prompts & replies, view Markdown / reuse)
 *   6. REPL Command History (`replHistory`: ArrowUp / ArrowDown persistence)
 */
class DitHistoryManager {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.loaded = false;
    this.activeTab = 'timeline'; // 'timeline' | 'projects' | 'files' | 'runs' | 'ai'
    this.onlyCurrentFile = false;
    this.saveTimer = null;

    this.state = {
      version: 1,
      recentProjects: [], // { name, rootDir, mode, lang, entry, ts }
      recentFiles: [],    // { path, rootDir, projectId, lang, ts }
      runHistory: [],     // { id, kind, path, projectId, rootDir, lang, ok, exitCode, elapsedMs, summary, ts }
      aiHistory: [],      // { id, projectId, preset, prompt, reply, ts }
      replHistory: [],    // string[]
      snapshots: []       // { id, path, rootDir, projectId, lang, label, bytes, hash, ts }
    };

    this.replCursor = -1;

    this.elList = document.getElementById('historyList');
    this.elSearch = document.getElementById('historySearchInput');
    this.elSummary = document.getElementById('historySummary');
    this.elCurOnly = document.getElementById('chkHistCurFile');

    this._bindUi();
  }

  _bindUi() {
    const debounce = window.DitUtils.debounce;
    document.querySelectorAll('[data-hist-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTab = btn.dataset.histTab || 'timeline';
        document.querySelectorAll('[data-hist-tab]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        this.render();
      });
    });

    if (this.elSearch) {
      this.elSearch.addEventListener('input', debounce(() => this.render(), 140));
    }
    if (this.elCurOnly) {
      this.elCurOnly.addEventListener('change', () => {
        this.onlyCurrentFile = !!this.elCurOnly.checked;
        this.render();
      });
    }
    const btnSnap = document.getElementById('btnHistManualSnap');
    if (btnSnap) {
      btnSnap.addEventListener('click', async () => {
        const doc = this.hooks.getActiveDoc ? this.hooks.getActiveDoc() : null;
        if (!doc) {
          if (this.hooks.onStatus) this.hooks.onStatus('请先打开一个代码文件再创建快照');
          return;
        }
        await this.recordSnapshot({
          path: doc.path,
          rootDir: doc.rootDir || '',
          projectId: this.hooks.getActiveProjectId ? this.hooks.getActiveProjectId() : '',
          lang: doc.lang,
          label: '手动快照',
          content: doc.text,
          force: true
        });
        if (this.hooks.onStatus) this.hooks.onStatus(`已创建文件快照: ${doc.path}`);
      });
    }
    const btnClear = document.getElementById('btnHistClearTab');
    if (btnClear) {
      btnClear.addEventListener('click', () => this.clearActiveTab());
    }
  }

  _hashStr(s) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h.toString(16);
  }

  _fmtTime(ts) {
    try {
      const d = new Date(ts || Date.now());
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      if (d.toDateString() === now.toDateString()) return hm;
      return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`;
    } catch (_) {
      return '';
    }
  }

  async load() {
    if (!this.rpc || !this.rpc.connected) return;
    try {
      const r = await this.rpc.call('ide.runtime.call', { action: 'history_read_json', name: 'state' }).catch(() => null);
      if (r && r.ok && r.exists && r.json) {
        const parsed = JSON.parse(r.json);
        if (parsed && typeof parsed === 'object') {
          this.state.recentProjects = Array.isArray(parsed.recentProjects) ? parsed.recentProjects : [];
          this.state.recentFiles = Array.isArray(parsed.recentFiles) ? parsed.recentFiles : [];
          this.state.runHistory = Array.isArray(parsed.runHistory) ? parsed.runHistory : [];
          this.state.aiHistory = Array.isArray(parsed.aiHistory) ? parsed.aiHistory : [];
          this.state.replHistory = Array.isArray(parsed.replHistory) ? parsed.replHistory : [];
          this.state.snapshots = Array.isArray(parsed.snapshots) ? parsed.snapshots : [];
        }
      }
      this.loaded = true;
      this.replCursor = this.state.replHistory.length;
      this.render();
      if (this.hooks.onRecentChanged) this.hooks.onRecentChanged(this.state.recentProjects);
    } catch (_) {}
  }

  _schedulePersist() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.persistNow(), 180);
  }

  async persistNow() {
    if (!this.rpc || !this.rpc.connected) return;
    try {
      await this.rpc.call('ide.runtime.call', {
        action: 'history_write_json',
        name: 'state',
        json: JSON.stringify(this.state)
      });
    } catch (_) {}
  }

  // ==================== RECORDERS ====================

  recordProject({ name, rootDir, mode, lang, entry }) {
    if (!rootDir) return;
    const norm = String(rootDir).replace(/[\\/]+$/, '');
    const lo = norm.toLowerCase();
    this.state.recentProjects = this.state.recentProjects.filter((p) => (p.rootDir || '').replace(/[\\/]+$/, '').toLowerCase() !== lo);
    this.state.recentProjects.unshift({
      name: name || norm.split(/[\\/]/).pop() || 'project',
      rootDir: norm,
      mode: mode || 'shared',
      lang: lang || 'aardio',
      entry: entry || '',
      ts: Date.now()
    });
    if (this.state.recentProjects.length > 25) this.state.recentProjects.length = 25;
    this._schedulePersist();
    this.render();
    if (this.hooks.onRecentChanged) this.hooks.onRecentChanged(this.state.recentProjects);
  }

  removeRecentProject(rootDir) {
    const lo = String(rootDir || '').replace(/[\\/]+$/, '').toLowerCase();
    this.state.recentProjects = this.state.recentProjects.filter((p) => (p.rootDir || '').replace(/[\\/]+$/, '').toLowerCase() !== lo);
    this._schedulePersist();
    this.render();
    if (this.hooks.onRecentChanged) this.hooks.onRecentChanged(this.state.recentProjects);
  }

  getRecentProjects() {
    return this.state.recentProjects.slice();
  }

  recordFile({ path, rootDir, projectId, lang }) {
    if (!path) return;
    const key = `${(rootDir || '').toLowerCase()}::${path.toLowerCase()}`;
    this.state.recentFiles = this.state.recentFiles.filter((f) => `${(f.rootDir || '').toLowerCase()}::${(f.path || '').toLowerCase()}` !== key);
    this.state.recentFiles.unshift({
      path,
      rootDir: rootDir || '',
      projectId: projectId || '',
      lang: lang || 'aardio',
      ts: Date.now()
    });
    if (this.state.recentFiles.length > 60) this.state.recentFiles.length = 60;
    this._schedulePersist();
    this.render();
  }

  recordRun({ kind, path, projectId, rootDir, lang, ok, exitCode, elapsedMs, summary }) {
    this.state.runHistory.unshift({
      id: `run_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind: kind || 'run',
      path: path || '',
      projectId: projectId || '',
      rootDir: rootDir || '',
      lang: lang || 'aardio',
      ok: !!ok,
      exitCode: exitCode != null ? exitCode : (ok ? 0 : 1),
      elapsedMs: Number(elapsedMs || 0),
      summary: String(summary || '').slice(0, 260),
      ts: Date.now()
    });
    if (this.state.runHistory.length > 120) this.state.runHistory.length = 120;
    this._schedulePersist();
    this.render();
  }

  recordAiExchange({ projectId, preset, prompt, reply }) {
    if (!prompt && !reply) return;
    this.state.aiHistory.unshift({
      id: `ai_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      projectId: projectId || '',
      preset: preset || 'standard',
      prompt: String(prompt || '').slice(0, 1000),
      reply: String(reply || '').slice(0, 4000),
      ts: Date.now()
    });
    if (this.state.aiHistory.length > 80) this.state.aiHistory.length = 80;
    this._schedulePersist();
    this.render();
  }

  recordReplCommand(cmd) {
    const c = String(cmd || '').trim();
    if (!c) return;
    const list = this.state.replHistory;
    if (list[list.length - 1] !== c) {
      list.push(c);
      if (list.length > 100) list.shift();
    }
    this.replCursor = list.length;
    this._schedulePersist();
  }

  navigateRepl(dir) {
    const list = this.state.replHistory;
    if (!list.length) return null;
    if (this.replCursor < 0 || this.replCursor > list.length) this.replCursor = list.length;
    this.replCursor = Math.max(0, Math.min(list.length, this.replCursor + dir));
    return this.replCursor < list.length ? list[this.replCursor] : '';
  }

  async recordSnapshot({ path, rootDir, projectId, lang, label, content, force }) {
    if (!path || typeof content !== 'string') return null;
    const hash = this._hashStr(content);
    const sameFileLatest = this.state.snapshots.find((s) => s.path === path && (s.rootDir || '') === (rootDir || ''));
    if (!force && sameFileLatest && sameFileLatest.hash === hash) {
      return sameFileLatest;
    }
    const id = `snap_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    if (this.rpc && this.rpc.connected) {
      const r = await this.rpc.call('ide.runtime.call', {
        action: 'history_snapshot_save',
        id,
        content
      }).catch(() => null);
      if (!r || !r.ok) return null;
    }
    const rec = {
      id,
      path,
      rootDir: rootDir || '',
      projectId: projectId || '',
      lang: lang || 'aardio',
      label: label || '保存',
      bytes: content.length,
      hash,
      ts: Date.now()
    };
    this.state.snapshots.unshift(rec);

    // Prune per-file > 30 and global > 200 (delete orphaned .snap files on disk)
    const perFile = new Map();
    const keep = [];
    const removed = [];
    for (const s of this.state.snapshots) {
      const fk = `${(s.rootDir || '').toLowerCase()}::${(s.path || '').toLowerCase()}`;
      const cnt = (perFile.get(fk) || 0) + 1;
      if (cnt <= 30 && keep.length < 200) {
        perFile.set(fk, cnt);
        keep.push(s);
      } else {
        removed.push(s);
      }
    }
    this.state.snapshots = keep;
    for (const rm of removed) {
      if (this.rpc && this.rpc.connected) {
        this.rpc.call('ide.runtime.call', { action: 'history_snapshot_delete', id: rm.id }).catch(() => null);
      }
    }
    this._schedulePersist();
    this.render();
    return rec;
  }

  async readSnapshotContent(id) {
    if (!id || !this.rpc || !this.rpc.connected) return null;
    const r = await this.rpc.call('ide.runtime.call', { action: 'history_snapshot_read', id }).catch(() => null);
    return (r && r.ok) ? (r.content || '') : null;
  }

  async clearActiveTab() {
    if (this.activeTab === 'timeline') {
      const old = this.state.snapshots.slice();
      this.state.snapshots = [];
      for (const s of old) {
        if (this.rpc && this.rpc.connected) {
          this.rpc.call('ide.runtime.call', { action: 'history_snapshot_delete', id: s.id }).catch(() => null);
        }
      }
    } else if (this.activeTab === 'projects') {
      this.state.recentProjects = [];
      if (this.hooks.onRecentChanged) this.hooks.onRecentChanged([]);
    } else if (this.activeTab === 'files') {
      this.state.recentFiles = [];
    } else if (this.activeTab === 'runs') {
      this.state.runHistory = [];
    } else if (this.activeTab === 'ai') {
      this.state.aiHistory = [];
    }
    this._schedulePersist();
    this.render();
    if (this.hooks.onStatus) this.hooks.onStatus('已清空当前分类的历史记录');
  }

  // ==================== RENDERING ====================

  render() {
    if (!this.elList) return;
    const esc = window.DitUtils.escHtml;
    const q = (this.elSearch ? this.elSearch.value : '').trim().toLowerCase();
    const activeDoc = this.hooks.getActiveDoc ? this.hooks.getActiveDoc() : null;

    const filterRow = document.getElementById('histTimelineFilter');
    if (filterRow) filterRow.classList.toggle('hidden', this.activeTab !== 'timeline');

    if (this.activeTab === 'timeline') {
      let items = this.state.snapshots;
      if (this.onlyCurrentFile && activeDoc) {
        items = items.filter((s) => s.path === activeDoc.path && (!activeDoc.rootDir || !s.rootDir || s.rootDir === activeDoc.rootDir));
      }
      if (q) {
        items = items.filter((s) => (s.path || '').toLowerCase().includes(q) || (s.label || '').toLowerCase().includes(q));
      }
      if (this.elSummary) this.elSummary.textContent = `${items.length} 份本地快照`;
      if (!items.length) {
        this.elList.innerHTML = '<div class="cat-empty">暂无文件快照（保存、格式化、AI Diff 或点击「+ 快照」将自动记录）</div>';
        return;
      }
      this.elList.innerHTML = items.map((s) => `<div class="plug-card">
        <div class="plug-top">
          <strong class="truncate" title="${esc(s.rootDir ? `${s.rootDir}\\${s.path}` : s.path)}">📄 ${esc(s.path)}</strong>
          <span class="cat-badge gui">${esc(s.label)}</span>
        </div>
        <div class="plug-meta">
          <span>${esc(this._fmtTime(s.ts))}</span>
          <span>${window.DitUtils.fmtBytes(s.bytes)}</span>
          ${s.projectId ? `<span>${esc(s.projectId)}</span>` : ''}
        </div>
        <div class="plug-acts">
          <button class="mini-btn" data-snap-act="diff" data-snap-id="${esc(s.id)}">⇄ 对比当前</button>
          <button class="mini-btn accent" data-snap-act="restore" data-snap-id="${esc(s.id)}">↶ 恢复此版本</button>
        </div>
      </div>`).join('');

      this.elList.querySelectorAll('[data-snap-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const act = btn.dataset.snapAct;
          const id = btn.dataset.snapId;
          const meta = this.state.snapshots.find((x) => x.id === id);
          if (!meta) return;
          const text = await this.readSnapshotContent(id);
          if (text == null) {
            if (this.hooks.onStatus) this.hooks.onStatus('无法读取快照内容（文件可能已被清理）');
            return;
          }
          if (act === 'diff' && this.hooks.diffSnapshot) {
            await this.hooks.diffSnapshot(meta, text);
          } else if (act === 'restore' && this.hooks.restoreSnapshot) {
            await this.hooks.restoreSnapshot(meta, text);
          }
        });
      });
      return;
    }

    if (this.activeTab === 'projects') {
      let items = this.state.recentProjects;
      if (q) items = items.filter((p) => (p.name || '').toLowerCase().includes(q) || (p.rootDir || '').toLowerCase().includes(q));
      if (this.elSummary) this.elSummary.textContent = `${items.length} 个最近项目`;
      if (!items.length) {
        this.elList.innerHTML = '<div class="cat-empty">暂无最近打开或新建的项目</div>';
        return;
      }
      this.elList.innerHTML = items.map((p, idx) => `<div class="plug-card">
        <div class="plug-top">
          <strong class="truncate">📁 ${esc(p.name)}</strong>
          <span class="cat-badge ok">${esc(p.lang || 'aardio')}</span>
          <button class="mini-btn" style="margin-left:auto" data-rproj-del="${idx}" title="从历史移除">×</button>
        </div>
        <div class="rt-dir-path" title="${esc(p.rootDir)}">${esc(p.rootDir)}</div>
        <div class="plug-meta">
          <span>${esc(this._fmtTime(p.ts))}</span>
          <span>${p.mode === 'isolated' ? '独立资源' : '共享资源'}</span>
          <button class="mini-btn accent" style="margin-left:auto" data-rproj-open="${idx}">打开</button>
        </div>
      </div>`).join('');

      this.elList.querySelectorAll('[data-rproj-open]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const it = items[Number(btn.dataset.rprojOpen)];
          if (it && this.hooks.openProject) this.hooks.openProject(it);
        });
      });
      this.elList.querySelectorAll('[data-rproj-del]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const it = items[Number(btn.dataset.rprojDel)];
          if (it) this.removeRecentProject(it.rootDir);
        });
      });
      return;
    }

    if (this.activeTab === 'files') {
      let items = this.state.recentFiles;
      if (q) items = items.filter((f) => (f.path || '').toLowerCase().includes(q) || (f.projectId || '').toLowerCase().includes(q));
      if (this.elSummary) this.elSummary.textContent = `${items.length} 个最近文件`;
      if (!items.length) {
        this.elList.innerHTML = '<div class="cat-empty">暂无最近打开的文件</div>';
        return;
      }
      this.elList.innerHTML = items.map((f, idx) => `<div class="cat-row" data-rfile-idx="${idx}" title="${esc(f.rootDir ? `${f.rootDir}\\${f.path}` : f.path)}">
        <div class="cat-row-main">
          <span class="cat-name truncate">📄 ${esc(f.path)}</span>
          <span class="cat-sub truncate">${esc(f.projectId || f.rootDir || '临时')} · ${esc(this._fmtTime(f.ts))}</span>
        </div>
        <span class="cat-badge gui">${esc(f.lang || 'aardio')}</span>
      </div>`).join('');

      this.elList.querySelectorAll('[data-rfile-idx]').forEach((row) => {
        row.addEventListener('click', () => {
          const it = items[Number(row.dataset.rfileIdx)];
          if (it && this.hooks.openRecentFile) this.hooks.openRecentFile(it);
        });
      });
      return;
    }

    if (this.activeTab === 'runs') {
      let items = this.state.runHistory;
      if (q) items = items.filter((r) => (r.path || '').toLowerCase().includes(q) || (r.summary || '').toLowerCase().includes(q) || (r.kind || '').toLowerCase().includes(q));
      if (this.elSummary) this.elSummary.textContent = `${items.length} 条运行/打包记录`;
      if (!items.length) {
        this.elList.innerHTML = '<div class="cat-empty">暂无运行、窗体或打包历史</div>';
        return;
      }
      const kindMap = { run: '运行', gui: 'GUI 窗体', profile: 'JIT 剖析', build: 'DITPK01 打包' };
      this.elList.innerHTML = items.map((r, idx) => `<div class="plug-card ${r.ok ? 'on' : ''}">
        <div class="plug-top">
          <strong class="truncate">${esc(kindMap[r.kind] || r.kind)} · ${esc(r.path || '-')}</strong>
          <span class="cat-badge ${r.ok ? 'ok' : 'err'}">${r.ok ? `✓ ${r.elapsedMs}ms` : `✗ exit=${r.exitCode}`}</span>
        </div>
        ${r.summary ? `<div class="plug-desc truncate" title="${esc(r.summary)}">${esc(r.summary)}</div>` : ''}
        <div class="plug-meta">
          <span>${esc(this._fmtTime(r.ts))}</span>
          <span>${esc(r.lang || '')}</span>
          ${r.projectId ? `<span>${esc(r.projectId)}</span>` : ''}
          ${r.path ? `<button class="mini-btn" style="margin-left:auto" data-run-open="${idx}">打开文件</button>` : ''}
        </div>
      </div>`).join('');

      this.elList.querySelectorAll('[data-run-open]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const it = items[Number(btn.dataset.runOpen)];
          if (it && this.hooks.openRecentFile) this.hooks.openRecentFile(it);
        });
      });
      return;
    }

    if (this.activeTab === 'ai') {
      let items = this.state.aiHistory;
      if (q) items = items.filter((a) => (a.prompt || '').toLowerCase().includes(q) || (a.reply || '').toLowerCase().includes(q));
      if (this.elSummary) this.elSummary.textContent = `${items.length} 条 AI 对话`;
      if (!items.length) {
        this.elList.innerHTML = '<div class="cat-empty">暂无 AI 对话历史</div>';
        return;
      }
      this.elList.innerHTML = items.map((a, idx) => `<div class="plug-card">
        <div class="plug-top">
          <strong class="truncate">✦ ${esc(a.prompt || '(对话)')}</strong>
          <span class="cat-badge gui">${esc(a.preset || 'standard')}</span>
        </div>
        <div class="plug-desc truncate">${esc((a.reply || '').replace(/\s+/g, ' ').slice(0, 120))}</div>
        <div class="plug-meta">
          <span>${esc(this._fmtTime(a.ts))}</span>
          ${a.projectId ? `<span>${esc(a.projectId)}</span>` : ''}
          <button class="mini-btn" style="margin-left:auto" data-ai-view="${idx}">查看全文</button>
          <button class="mini-btn accent" data-ai-reuse="${idx}">复用提问</button>
        </div>
      </div>`).join('');

      this.elList.querySelectorAll('[data-ai-view]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const it = items[Number(btn.dataset.aiView)];
          if (it && this.hooks.openPreviewMarkdown) {
            const md = `# AI 对话历史 (${this._fmtTime(it.ts)})\n\n**项目**：\`${it.projectId || '无'}\` · **预设**：\`${it.preset || 'standard'}\`\n\n## 提问\n\n${it.prompt}\n\n## 回答\n\n${it.reply}`;
            this.hooks.openPreviewMarkdown(`ai-hist:${it.id}`, `AI 历史`, md);
          }
        });
      });
      this.elList.querySelectorAll('[data-ai-reuse]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const it = items[Number(btn.dataset.aiReuse)];
          if (it && this.hooks.reusePrompt) this.hooks.reusePrompt(it.prompt || '');
        });
      });
    }
  }
}

window.DitHistoryManager = DitHistoryManager;
