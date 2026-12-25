'use strict';

/**
 * Multi-Project Runtime & Resource Manager:
 * - True directory-backed projects (`dit.toml` / folder) created or opened via pure-aardio runtime
 * - IDE itself is NEVER treated as a managed user project (zero phantom `dit-studio-main`!)
 * - Switching projects syncs active rootDir, File Explorer, editor tabs, AI thread, and VM target
 * - Left slide-out resource drawer + live bottom-left status bar metrics
 */
class DitRuntimeManager {
  constructor(rpc, callbacks) {
    this.rpc = rpc;
    this.cb = callbacks || {};
    this.lastStatus = null;
    this.lastGuiStatus = { count: 0, totalRssBytes: 0, tasks: [] };
    this.pollTimer = null;
    this.defaultProjectBase = '';
    this.dirManuallyEdited = false;

    // Registered real user projects: projectId -> { projectId, name, rootDir, mode, lang, entry }
    this.openProjects = new Map();
    this.selectedTarget = { mode: 'shared', projectId: '', rootDir: '', sessionId: null };

    this.elTabs = document.getElementById('aiProjectTabs');
    this.elAcc = document.getElementById('rtAccordion');
    this.elAccHead = document.getElementById('rtAccHeader');
    this.elAccSummary = document.getElementById('rtAccSummary');
    this.elStatusBtn = document.getElementById('statusRuntime');
    this.elKpis = document.getElementById('rtKpis');
    this.elGuiSec = document.getElementById('rtGuiSection');
    this.elGuiList = document.getElementById('rtGuiTaskList');
    this.elProjList = document.getElementById('rtProjectTable');
    this.elSessList = document.getElementById('rtSessionList');
    this.elAuto = document.getElementById('rtAutoRefresh');

    // New Project Modal elements
    this.modal = document.getElementById('newProjModal');
    this.inpName = document.getElementById('npName');
    this.inpDir = document.getElementById('npDir');
    this.selMode = document.getElementById('npMode');
    this.selTpl = document.getElementById('npTemplate');

    // Open Existing Project Modal elements
    this.openModal = document.getElementById('openProjModal');
    this.inpOpenDir = document.getElementById('opDir');
    this.selOpenMode = document.getElementById('opMode');

    this._bindEvents();
    if (window.ditI18n) {
      window.ditI18n.onChange(() => {
        if (this.lastStatus) this._render(this.lastStatus);
      });
    }
  }

  toggleDrawer(forceOpen) {
    if (!this.elAcc) return;
    const open = forceOpen != null ? forceOpen : this.elAcc.classList.contains('collapsed');
    this.elAcc.classList.toggle('collapsed', !open);
    if (open) this.refresh();
  }

  async _ensureDefaultBase() {
    if (this.defaultProjectBase) return this.defaultProjectBase;
    if (this.rpc && this.rpc.connected) {
      const r = await this.rpc.call('ide.runtime.call', { action: 'project_default_base' }).catch(() => null);
      if (r && r.ok && r.defaultBase) {
        this.defaultProjectBase = r.defaultBase;
        return this.defaultProjectBase;
      }
    }
    return '';
  }

  _joinDir(base, name) {
    const b = String(base || '').replace(/[\\/]+$/, '');
    const n = String(name || '').trim().replace(/[<>:"/\\|?*]+/g, '_');
    if (!b) return n;
    return n ? `${b}\\${n}` : b;
  }

  async openNewProjectModal() {
    if (!this.modal) return;
    const base = await this._ensureDefaultBase();
    const idx = Math.floor(Math.random() * 90 + 10);
    const defName = `my-app-${idx}`;
    this.dirManuallyEdited = false;
    if (this.inpName) this.inpName.value = defName;
    if (this.inpDir) this.inpDir.value = this._joinDir(base, defName);
    this.modal.classList.remove('hidden');
    if (this.inpName) { this.inpName.focus(); this.inpName.select(); }
  }

  closeNewProjectModal() {
    if (this.modal) this.modal.classList.add('hidden');
  }

  async openExistingProjectModal() {
    if (!this.openModal) return;
    if (this.inpOpenDir && !this.inpOpenDir.value.trim()) {
      const base = await this._ensureDefaultBase();
      this.inpOpenDir.value = this.selectedTarget.rootDir || base || '';
    }
    this.openModal.classList.remove('hidden');
    if (this.inpOpenDir) { this.inpOpenDir.focus(); this.inpOpenDir.select(); }
  }

  closeExistingProjectModal() {
    if (this.openModal) this.openModal.classList.add('hidden');
  }

  registerProject(proj) {
    if (!proj || !proj.projectId) return;
    this.openProjects.set(proj.projectId, {
      projectId: proj.projectId,
      name: proj.name || proj.projectId,
      rootDir: proj.rootDir || '',
      mode: proj.mode || 'shared',
      lang: proj.lang || 'aardio',
      entry: proj.entry || ''
    });
  }

  unregisterProject(projectId) {
    this.openProjects.delete(projectId);
    if (this.selectedTarget.projectId === projectId) {
      const next = Array.from(this.openProjects.values())[0] || null;
      if (next) {
        this.selectTarget(next.mode, next.projectId, null, next.rootDir);
      } else {
        this.selectedTarget = { mode: 'shared', projectId: '', rootDir: '', sessionId: null };
        if (this.cb.onSelectProject) this.cb.onSelectProject(this.selectedTarget);
      }
    }
  }

  getProject(projectId) {
    return this.openProjects.get(projectId) || null;
  }

  _bindEvents() {
    if (this.elAccHead) this.elAccHead.addEventListener('click', () => this.toggleDrawer());
    if (this.elStatusBtn) this.elStatusBtn.addEventListener('click', () => this.toggleDrawer());
    const railRt = document.getElementById('btnRailRuntime');
    if (railRt) railRt.addEventListener('click', () => this.toggleDrawer());

    const btnOpenNew = document.getElementById('btnNewProject');
    if (btnOpenNew) btnOpenNew.addEventListener('click', () => this.openNewProjectModal());

    const btnOpenDir = document.getElementById('btnOpenProject');
    if (btnOpenDir) btnOpenDir.addEventListener('click', () => this.openExistingProjectModal());

    const btnCancelNew = document.getElementById('btnNpCancel');
    if (btnCancelNew) btnCancelNew.addEventListener('click', () => this.closeNewProjectModal());

    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.closeNewProjectModal();
      });
    }

    if (this.inpName) {
      this.inpName.addEventListener('input', () => {
        if (!this.dirManuallyEdited && this.inpDir && this.defaultProjectBase) {
          this.inpDir.value = this._joinDir(this.defaultProjectBase, this.inpName.value);
        }
      });
    }
    if (this.inpDir) {
      this.inpDir.addEventListener('input', () => { this.dirManuallyEdited = true; });
    }

    const btnNpBrowse = document.getElementById('btnNpBrowse');
    if (btnNpBrowse) {
      btnNpBrowse.addEventListener('click', async () => {
        const r = await window.DitUtils.pickFolder(this.rpc, {});
        if (r && r.ok && r.path && this.inpDir) {
          const nm = (this.inpName && this.inpName.value.trim()) || '';
          const p = r.path.replace(/[\\/]+$/, '');
          this.inpDir.value = nm && !p.toLowerCase().endsWith('\\' + nm.toLowerCase()) ? `${p}\\${nm}` : p;
          this.dirManuallyEdited = true;
        }
      });
    }

    const btnConfirmNew = document.getElementById('btnNpCreate');
    if (btnConfirmNew) {
      btnConfirmNew.addEventListener('click', async () => {
        const mode = this.selMode ? this.selMode.value : 'shared';
        const rawName = (this.inpName ? this.inpName.value : '').trim();
        const rawDir = (this.inpDir ? this.inpDir.value : '').trim();
        const template = this.selTpl ? this.selTpl.value : 'win_gui';
        if (!rawDir) {
          if (this.cb.onStatusMsg) this.cb.onStatusMsg('请指定项目目录');
          if (this.inpDir) this.inpDir.focus();
          return;
        }
        const langMap = {
          win_gui: 'aardio',
          win_gui_lua: 'aardio',
          polyglot_bundle: 'aardio',
          aardio_jit: 'aardio',
          aarjit_jit: 'aardio',
          aaspec_jit: 'aardio',
          lua_script: 'lua',
          teal_script: 'teal',
          starlark_script: 'starlark',
          js_script: 'js',
          php_script: 'php',
          blank: 'aardio'
        };
        const lang = langMap[template] || 'aardio';
        this.closeNewProjectModal();

        if (this.cb.onCreateProject) {
          await this.cb.onCreateProject({ mode, name: rawName, dir: rawDir, template, lang });
        }
      });
    }

    // Open Existing Project Modal bindings
    const btnOpCancel = document.getElementById('btnOpCancel');
    if (btnOpCancel) btnOpCancel.addEventListener('click', () => this.closeExistingProjectModal());
    if (this.openModal) {
      this.openModal.addEventListener('click', (e) => {
        if (e.target === this.openModal) this.closeExistingProjectModal();
      });
    }
    const btnOpBrowse = document.getElementById('btnOpBrowse');
    if (btnOpBrowse) {
      btnOpBrowse.addEventListener('click', async () => {
        const r = await window.DitUtils.pickFolder(this.rpc, {});
        if (r && r.ok && r.path && this.inpOpenDir) {
          this.inpOpenDir.value = r.path;
        }
      });
    }
    const btnOpOpen = document.getElementById('btnOpOpen');
    if (btnOpOpen) {
      btnOpOpen.addEventListener('click', async () => {
        const dir = (this.inpOpenDir ? this.inpOpenDir.value : '').trim();
        const mode = this.selOpenMode ? this.selOpenMode.value : 'shared';
        if (!dir) {
          if (this.cb.onStatusMsg) this.cb.onStatusMsg('请输入或选择项目目录');
          if (this.inpOpenDir) this.inpOpenDir.focus();
          return;
        }
        this.closeExistingProjectModal();
        if (this.cb.onOpenProject) {
          await this.cb.onOpenProject({ dir, mode });
        }
      });
    }
    if (this.inpOpenDir) {
      this.inpOpenDir.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && btnOpOpen) btnOpOpen.click();
        if (e.key === 'Escape') this.closeExistingProjectModal();
      });
    }

    const btnRefresh = document.getElementById('btnRtRefresh');
    if (btnRefresh) btnRefresh.addEventListener('click', () => this.refresh());

    const btnClose = document.getElementById('btnRtClose');
    if (btnClose) btnClose.addEventListener('click', () => this.toggleDrawer(false));

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.elAcc && !this.elAcc.classList.contains('collapsed')) {
        this.toggleDrawer(false);
      }
    });

    const btnKillAllGui = document.getElementById('btnRtKillAllGui');
    if (btnKillAllGui) {
      btnKillAllGui.addEventListener('click', async () => {
        const r = await this.rpc.call('ide.runtime.call', { action: 'gui_kill', all: true }).catch(() => null);
        if (this.cb.onStatusMsg && r && r.ok) {
          this.cb.onStatusMsg(`已停止 ${r.killed || 0} 个 Win32 窗体进程`);
        }
        await this.refresh();
      });
    }

    const btnGcAll = document.getElementById('btnRtGcAll');
    if (btnGcAll) {
      btnGcAll.addEventListener('click', async () => {
        const r = await this.rpc.call('runtime.project.gc', { projectId: '*' });
        if (this.cb.onStatusMsg && r && r.ok) {
          this.cb.onStatusMsg(`GC: ${r.projectsCollected} VM, 释放 ${window.DitUtils.fmtBytes(r.freedBytes)}`);
        }
        await this.refresh();
      });
    }

    if (this.elAuto) {
      this.elAuto.addEventListener('change', () => this.setAutoPoll(this.elAuto.checked));
    }
  }

  setAutoPoll(enabled) {
    if (this.pollTimer) { clearInterval(this.pollTimer); this.pollTimer = null; }
    if (enabled) {
      this.pollTimer = setInterval(() => {
        if (this.rpc.connected) this.refresh();
      }, 2000);
    }
  }

  getRunTarget() {
    return { ...this.selectedTarget };
  }

  selectTarget(mode, projectId, sessionId, rootDir) {
    const reg = projectId ? this.openProjects.get(projectId) : null;
    this.selectedTarget = {
      mode: mode || (reg && reg.mode) || 'shared',
      projectId: projectId || '',
      rootDir: rootDir != null ? rootDir : ((reg && reg.rootDir) || ''),
      sessionId: sessionId || null
    };
    if (this.cb.onSelectProject) this.cb.onSelectProject(this.selectedTarget);
    if (this.lastStatus) this._render(this.lastStatus);
  }

  async launch(opts) {
    const pid = opts.projectId || '';
    const mode = pid ? (opts.mode || 'shared') : 'isolated';
    const r = await this.rpc.call('runtime.launch', {
      mode,
      projectId: pid,
      rootDir: opts.rootDir || '',
      lang: opts.lang || 'aardio',
      label: opts.label || '',
      code: opts.code,
      keepAlive: opts.keepAlive != null ? opts.keepAlive : !!pid
    });
    if (r && r.ok !== false && r.projectId && pid && this.cb.onStatusMsg) {
      const tag = r.mode === 'isolated' ? '独立项目' : (r.reused ? '共享复用' : '新建共享');
      this.cb.onStatusMsg(`${tag}: ${r.projectId}`);
    }
    await this.refresh();
    return r;
  }

  async refresh() {
    try {
      const [st, gui] = await Promise.all([
        this.rpc.call('runtime.status', {}),
        this.rpc.call('ide.runtime.call', { action: 'gui_status' }).catch(() => null)
      ]);
      if (!st || !st.ok) return null;
      this.lastStatus = st;
      this.lastGuiStatus = (gui && gui.ok)
        ? {
            count: gui.count || 0,
            totalRssBytes: gui.totalRssBytes || 0,
            tasks: Array.isArray(gui.tasks) ? gui.tasks : []
          }
        : { count: 0, totalRssBytes: 0, tasks: [] };
      if (gui && gui.ok && Array.isArray(gui.outputs) && gui.outputs.length && this.cb.onGuiOutput) {
        this.cb.onGuiOutput(gui.outputs);
      }
      if (gui && gui.ok && Array.isArray(gui.exited) && gui.exited.length && this.cb.onGuiExited) {
        this.cb.onGuiExited(gui.exited);
      }
      this._render(st);
      return st;
    } catch (_) {
      return null;
    }
  }

  _render(st) {
    const { escHtml, fmtBytes, fmtUptime } = window.DitUtils;
    const proc = st.process || {};
    const sum = st.summary || {};
    const sp = st.sharedPool || {};
    const jit = st.jit || {};
    const projs = st.projects || [];
    const sessions = st.sessions || [];
    const userProjs = projs.filter((p) => !p.system);
    const sysProjs = projs.filter((p) => p.system);
    const gui = this.lastGuiStatus || { count: 0, totalRssBytes: 0, tasks: [] };
    const guiTasks = Array.isArray(gui.tasks) ? gui.tasks : [];
    const guiCount = guiTasks.length;
    const totalRss = (proc.rssBytes || 0) + (gui.totalRssBytes || 0);

    // Merge registered directory-backed projects with live non-system VM projects
    const tabMap = new Map();
    for (const [pid, meta] of this.openProjects.entries()) {
      tabMap.set(pid, { ...meta });
    }
    for (const p of userProjs) {
      if (!tabMap.has(p.projectId)) {
        tabMap.set(p.projectId, {
          projectId: p.projectId,
          name: p.projectId,
          rootDir: p.rootDir || '',
          mode: p.mode || 'shared'
        });
      } else if (p.rootDir && !tabMap.get(p.projectId).rootDir) {
        tabMap.get(p.projectId).rootDir = p.rootDir;
      }
    }
    const tabItems = Array.from(tabMap.values());

    // 1. Multi-Project Switcher Tabs in AI Header (NO fake dit-studio-main!)
    if (this.elTabs) {
      if (!tabItems.length) {
        this.elTabs.innerHTML = '<span class="proj-empty-badge" title="IDE 本身不是项目；点击右侧新建或打开项目目录">未打开项目</span>';
      } else {
        this.elTabs.innerHTML = tabItems.map((p) => {
          const active = (p.projectId === this.selectedTarget.projectId);
          const isIso = p.mode === 'isolated';
          const tip = p.rootDir
            ? `${p.name || p.projectId}\n目录: ${p.rootDir}\n模式: ${isIso ? '独立资源' : '共享资源'}`
            : `${p.name || p.projectId} (${isIso ? '独立资源' : '共享资源'})`;
          return `<button class="proj-tab ${active ? 'active' : ''}" data-ptab="${escHtml(p.projectId)}" data-pmode="${escHtml(p.mode)}" title="${escHtml(tip)}">
            <span class="pdot ${isIso ? 'iso' : ''}"></span>
            <span>${escHtml(p.name || p.projectId)}</span>
            <span class="rt-tag ${isIso ? 'iso' : 'shared'}">${isIso ? '独立' : '共享'}</span>
            <span class="ptab-x" data-pclose="${escHtml(p.projectId)}" title="关闭项目">×</span>
          </button>`;
        }).join('');

        this.elTabs.querySelectorAll('[data-pclose]').forEach((x) => {
          x.addEventListener('click', async (e) => {
            e.stopPropagation();
            const pid = x.dataset.pclose;
            await this.rpc.call('ide.runtime.call', { action: 'gui_kill', projectId: pid }).catch(() => null);
            await this.rpc.call('runtime.project.close', { projectId: pid }).catch(() => null);
            this.unregisterProject(pid);
            if (this.cb.onCloseProject) this.cb.onCloseProject(pid);
            await this.refresh();
          });
        });

        this.elTabs.querySelectorAll('[data-ptab]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const pid = btn.dataset.ptab;
            const mode = btn.dataset.pmode;
            const matchSess = sessions.find((s) => s.projectId === pid);
            const meta = tabMap.get(pid);
            this.selectTarget(mode, pid, matchSess ? matchSess.sessionId : null, meta ? meta.rootDir : '');
          });
        });
      }
    }

    // 2. Unified single summary in bottom-left status bar (counts ONLY real user projects!)
    const projCount = tabItems.length;
    const sharedN = tabItems.filter((p) => p.mode !== 'isolated').length;
    const isoN = tabItems.length - sharedN;
    const guiPart = guiCount ? ` · ${guiCount} 窗体` : '';
    const projPart = projCount ? `${projCount} 项目(${sharedN}共/${isoN}独)` : '0 项目';
    const shortTxt = `⚙ ${projPart}${guiPart} · ${proc.threads || 1} 线程 · ${fmtBytes(totalRss)}`;
    if (this.elStatusBtn) this.elStatusBtn.textContent = shortTxt;
    if (this.elAccSummary) {
      this.elAccSummary.textContent = `${fmtBytes(totalRss)}${guiCount ? ` (含 ${guiCount} 窗体)` : ''}`;
    }

    // 3. Expanded Drawer KPIs, Managed GUI Subprocesses & User VM Project Cards
    if (this.elKpis) {
      const cpu = ((proc.cpuUserMs || 0) + (proc.cpuKernelMs || 0)).toFixed(0);
      this.elKpis.innerHTML = `
        <div class="rt-kpi"><div class="rt-kpi-label">用户项目</div><div class="rt-kpi-val">${projCount}</div><div class="rt-kpi-meta">${sharedN}共 / ${isoN}独</div></div>
        <div class="rt-kpi"><div class="rt-kpi-label">窗体 / 线程</div><div class="rt-kpi-val">${guiCount} 窗体</div><div class="rt-kpi-meta">${proc.threads || 1}Thr · ${cpu}ms</div></div>
        <div class="rt-kpi"><div class="rt-kpi-label">总内存 RSS</div><div class="rt-kpi-val">${fmtBytes(totalRss)}</div><div class="rt-kpi-meta">IDE ${fmtBytes(proc.rssBytes)}</div></div>
        <div class="rt-kpi"><div class="rt-kpi-label">JIT / 共享池</div><div class="rt-kpi-val">${jit.active ? `JIT ${jit.compilesOk || 0}` : 'Interp'}</div><div class="rt-kpi-meta">省 ${fmtBytes(sp.blobBytesSaved)}</div></div>
      `;
    }

    if (this.elGuiSec && this.elGuiList) {
      this.elGuiSec.classList.toggle('hidden', guiCount === 0);
      if (guiCount > 0) {
        this.elGuiList.innerHTML = guiTasks.map((t) => `<div class="rt-card">
          <div class="rt-card-top">
            <strong class="truncate">${escHtml(t.path || 'gui.aardio')}</strong>
            <span class="rt-tag gui">窗体</span>
            ${t.projectId ? `<span class="rt-tag shared">${escHtml(t.projectId)}</span>` : '<span class="rt-tag iso">临时</span>'}
            <span class="muted" style="margin-left:auto">${fmtUptime(t.uptimeMs)}</span>
          </div>
          <div class="rt-card-meta">
            <span>PID: ${escHtml(t.pid)}</span>
            <span>RSS: ${fmtBytes(t.rssBytes)}</span>
            <span>${Array.isArray(t.preloaded) && t.preloaded.length ? `同 VM 协同: ${escHtml(t.preloaded.join(', '))}` : '独立 Win32 进程'}</span>
          </div>
          <div class="rt-card-acts">
            <button class="mini-btn" data-gui-win="show" data-gui-pid="${escHtml(t.pid)}" title="恢复并前置显示窗体">显示</button>
            <button class="mini-btn ${t.topmost ? 'accent' : ''}" data-gui-win="topmost" data-gui-pid="${escHtml(t.pid)}" title="${t.topmost ? '取消窗体置顶' : '将窗体始终顶置'}">${t.topmost ? '📌 已顶置' : '顶置'}</button>
            <button class="mini-btn danger" data-gui-kill="${escHtml(t.pid)}">停止窗体</button>
          </div>
        </div>`).join('');

        this.elGuiList.querySelectorAll('[data-gui-win]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const winPid = Number(btn.dataset.guiPid);
            const op = btn.dataset.guiWin;
            const r = await this.rpc.call('ide.runtime.call', { action: 'gui_window', pid: winPid, op }).catch(() => null);
            if (this.cb.onStatusMsg) {
              if (r && r.ok) {
                this.cb.onStatusMsg(op === 'topmost'
                  ? (r.topmost ? `窗体 PID ${winPid} 已顶置` : `窗体 PID ${winPid} 已取消顶置`)
                  : `已显示窗体 PID ${winPid}`);
              } else {
                this.cb.onStatusMsg(`窗体操作失败: ${(r && r.error) || '未找到窗体'}`);
              }
            }
            await this.refresh();
          });
        });

        this.elGuiList.querySelectorAll('[data-gui-kill]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const killPid = Number(btn.dataset.guiKill);
            await this.rpc.call('ide.runtime.call', { action: 'gui_kill', pid: killPid }).catch(() => null);
            if (this.cb.onStatusMsg) this.cb.onStatusMsg(`已停止窗体进程 PID ${killPid}`);
            await this.refresh();
          });
        });
      } else {
        this.elGuiList.innerHTML = '';
      }
    }

    if (this.elProjList) {
      const userCards = userProjs.length
        ? userProjs.map((p) => {
            const isCur = (p.projectId === this.selectedTarget.projectId);
            const cls = (p.mode === 'shared' ? 'shared' : 'iso');
            const txt = (p.mode === 'shared' ? '共享' : '独立');
            const meta = tabMap.get(p.projectId);
            const rdir = p.rootDir || (meta && meta.rootDir) || '';
            return `<div class="rt-card ${isCur ? 'rt-active-card' : ''}">
              <div class="rt-card-top">
                <strong class="truncate">${escHtml(p.projectId)}</strong>
                <span class="rt-tag ${cls}">${txt}</span>
                <span class="muted" style="margin-left:auto">${fmtUptime(p.uptimeMs)}</span>
              </div>
              ${rdir ? `<div class="rt-dir-path" title="${escHtml(rdir)}">📁 ${escHtml(rdir)}</div>` : ''}
              <div class="rt-card-meta">
                <span>语言: ${escHtml((p.langs || []).join(',') || '-')}</span>
                <span>会话: ${(p.sessions || []).length}</span>
                <span>GC: ${fmtBytes(p.gcLiveBytes)} / Arena: ${fmtBytes(p.arenaBytes)}</span>
                <span>shared: ${p.sharedKeys || 0}</span>
              </div>
              <div class="rt-card-acts">
                <button class="mini-btn ${isCur ? 'accent' : ''}" data-rt-act="use" data-pid="${escHtml(p.projectId)}" data-pmode="${escHtml(p.mode)}">切换</button>
                <button class="mini-btn" data-rt-act="gc" data-pid="${escHtml(p.projectId)}">GC</button>
                <button class="mini-btn" data-rt-act="reset" data-pid="${escHtml(p.projectId)}">重置</button>
                <button class="mini-btn danger" data-rt-act="close" data-pid="${escHtml(p.projectId)}">停止</button>
              </div>
            </div>`;
          }).join('')
        : '<div class="cat-empty">当前无运行中的用户项目（点击「+ 新项目」或「📂 打开目录」创建/打开项目）</div>';

      // IDE internal runtime shown ONLY as a compact non-project footer status
      const sysFooter = sysProjs.length
        ? sysProjs.map((spj) => `<div class="rt-sys-footer" title="IDE 自举运行时（不属于受管用户项目）">
            <span class="rt-tag sys">IDE 引擎</span>
            <span class="truncate">${escHtml((spj.langs || []).join(' + '))} · GC ${fmtBytes(spj.gcLiveBytes)}</span>
            <button class="mini-btn" style="margin-left:auto" data-rt-act="gc" data-pid="${escHtml(spj.projectId)}">GC</button>
          </div>`).join('')
        : '';

      this.elProjList.innerHTML = userCards + sysFooter;

      this.elProjList.querySelectorAll('[data-rt-act]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const act = btn.dataset.rtAct;
          const pid = btn.dataset.pid;
          if (act === 'use') {
            const meta = tabMap.get(pid);
            this.selectTarget(btn.dataset.pmode || 'shared', pid, null, meta ? meta.rootDir : '');
          } else if (act === 'gc') {
            await this.rpc.call('runtime.project.gc', { projectId: pid });
            await this.refresh();
          } else if (act === 'reset') {
            await this.rpc.call('runtime.project.reset', { projectId: pid });
            await this.refresh();
          } else if (act === 'close') {
            await this.rpc.call('ide.runtime.call', { action: 'gui_kill', projectId: pid }).catch(() => null);
            await this.rpc.call('runtime.project.close', { projectId: pid });
            this.unregisterProject(pid);
            if (this.cb.onCloseProject) this.cb.onCloseProject(pid);
            await this.refresh();
          }
        });
      });
    }

    if (this.elSessList) {
      this.elSessList.innerHTML = sessions.length
        ? sessions.map((s) => `<span class="rt-sess-chip"><b>${escHtml(s.sessionId)}</b><span class="muted">${escHtml(s.projectId)}</span><button class="rt-sess-x" data-csid="${escHtml(s.sessionId)}">×</button></span>`).join('')
        : '<span class="muted">-</span>';
      this.elSessList.querySelectorAll('[data-csid]').forEach((b) => {
        b.addEventListener('click', async () => {
          await this.rpc.call('session.close', { sessionId: b.dataset.csid });
          await this.refresh();
        });
      });
    }
  }
}

window.DitRuntimeManager = DitRuntimeManager;
