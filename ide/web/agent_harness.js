'use strict';

/**
 * DSH / Cordis-Inspired Modular Agent Harness for DIT Studio Frontend:
 * - Scoped Plugin Lifecycle (`AgentScope` with idempotent `effect` disposers)
 * - Built-in Core Plugins (compiler / docs / win-ui-agent / runtime / workspace) — all toggleable live
 * - Seamless bridge to Backend Multi-Language Dynamic Plugins (`ide_agents.lua`: Lua / aardio / aardio-jit / JS)
 * - Ordered System Prompt Assembly + `system-prompt/assemble` waterfall integration
 * - Composable Agent Presets (`standard` / `gui-designer` / `jit-perf` / `minimal`) + Ranked Skills Catalog
 */

class AgentScope {
  constructor(id) {
    this.id = id;
    this.disposed = false;
    this._effects = [];
  }
  effect(fn) {
    if (typeof fn !== 'function') return () => {};
    if (this.disposed) {
      try { fn(); } catch (_) {}
      return () => {};
    }
    const entry = { fn, active: true };
    this._effects.push(entry);
    return () => {
      if (!entry.active) return;
      entry.active = false;
      try { entry.fn(); } catch (_) {}
    };
  }
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (let i = this._effects.length - 1; i >= 0; i--) {
      const e = this._effects[i];
      if (e && e.active) {
        e.active = false;
        try { e.fn(); } catch (_) {}
      }
    }
    this._effects = [];
  }
}

class DitAgentHarness {
  constructor(rpc, aiWorkbench, hooks) {
    this.rpc = rpc;
    this.ai = aiWorkbench;
    this.hooks = hooks || {};

    this.localPlugins = new Map(); // id -> { id, name, description, version, lang, enabled, scope, tools[], sections[], apply }
    this.localTools = new Map();   // name -> { name, description, parameters, execute, owner }
    this.localSections = new Map();// id -> { id, order, content, owner }
    this.beforeToolHooks = [];
    this.afterToolHooks = [];

    this.remotePlugins = [];
    this.remoteTools = [];
    this.presets = [
      { id: 'standard', name: '全能编程助手', toolPolicy: 'all', maxTurns: 8, temperature: 0.2 },
      { id: 'gui-designer', name: 'Win32 窗体专家', toolPolicy: 'all', maxTurns: 8, temperature: 0.15 },
      { id: 'jit-perf', name: 'JIT 与多语言性能', toolPolicy: 'all', maxTurns: 6, temperature: 0.15 },
      { id: 'minimal', name: '极简对话模式', toolPolicy: 'none', maxTurns: 1, temperature: 0.3 }
    ];
    this.skills = [];
    this.activePreset = localStorage.getItem('dit.agent.preset') || 'standard';
    this.synced = false;

    this.elDrawerList = document.getElementById('agentPluginsList');
    this.elDrawerSummary = document.getElementById('agentPluginsSummary');
    this.elPresetSel = document.getElementById('aiPresetSelect');

    this._registerBuiltinPlugins();
    this._bindUi();
  }

  _bindUi() {
    if (this.elPresetSel) {
      this.elPresetSel.value = this.activePreset;
      this.elPresetSel.addEventListener('change', () => {
        this.setPreset(this.elPresetSel.value);
      });
    }
    const btnRef = document.getElementById('btnPluginsRefresh');
    if (btnRef) btnRef.addEventListener('click', () => this.syncRemote(true));

    const btnPrev = document.getElementById('btnPluginsPromptPreview');
    if (btnPrev) btnPrev.addEventListener('click', () => this.openPromptPreview());
  }

  setPreset(presetId) {
    this.activePreset = presetId || 'standard';
    localStorage.setItem('dit.agent.preset', this.activePreset);
    if (this.elPresetSel && this.elPresetSel.value !== this.activePreset) {
      this.elPresetSel.value = this.activePreset;
    }
    if (this.hooks.onPresetChanged) this.hooks.onPresetChanged(this.activePreset);
    if (this.hooks.onStatus) {
      const p = this.getActivePresetObj();
      this.hooks.onStatus(`Agent 预设切换: ${(p && p.name) || this.activePreset}`);
    }
  }

  applySavedSettings(preset, disabledIds) {
    this._applyingSaved = true;
    try {
      if (preset) {
        this.activePreset = preset;
        if (this.elPresetSel) this.elPresetSel.value = preset;
      }
      if (Array.isArray(disabledIds)) {
        const off = new Set(disabledIds);
        for (const [id, rec] of this.localPlugins.entries()) {
          if (off.has(id) && rec.enabled) this.disableLocalPlugin(id);
          else if (!off.has(id) && !rec.enabled) this.enableLocalPlugin(id);
        }
      }
    } finally {
      this._applyingSaved = false;
    }
  }

  getDisabledPluginIds() {
    const out = [];
    for (const [id, rec] of this.localPlugins.entries()) {
      if (!rec.enabled) out.push(id);
    }
    return out;
  }

  getActivePresetObj() {
    return this.presets.find((p) => p.id === this.activePreset) || this.presets[0];
  }

  // ==================== CORDIS-STYLE FRONTEND PLUGIN LIFECYCLE ====================

  registerPlugin(pluginDef) {
    const id = pluginDef.id;
    const savedDisabled = localStorage.getItem(`dit.plugin.off.${id}`) === '1';
    const rec = {
      id,
      name: pluginDef.name || id,
      version: pluginDef.version || '1.0.0',
      description: pluginDef.description || '',
      lang: 'js (builtin)',
      builtin: true,
      enabled: !savedDisabled,
      status: 'disabled',
      scope: null,
      tools: [],
      sections: [],
      apply: pluginDef.apply
    };
    this.localPlugins.set(id, rec);
    if (rec.enabled) this.enableLocalPlugin(id);
  }

  enableLocalPlugin(id) {
    const rec = this.localPlugins.get(id);
    if (!rec) return;
    if (rec.scope) rec.scope.dispose();
    rec.tools = [];
    rec.sections = [];
    const scope = new AgentScope(`builtin:${id}`);
    const ctx = {
      pluginId: id,
      effect: (fn) => scope.effect(fn),
      tools: {
        register: (def) => {
          const entry = { ...def, owner: id };
          this.localTools.set(def.name, entry);
          rec.tools.push(def.name);
          return scope.effect(() => {
            if (this.localTools.get(def.name) === entry) this.localTools.delete(def.name);
          });
        }
      },
      systemPrompt: {
        registerSection: (sec) => {
          const entry = { ...sec, owner: id };
          this.localSections.set(sec.id, entry);
          rec.sections.push(sec.id);
          return scope.effect(() => {
            if (this.localSections.get(sec.id) === entry) this.localSections.delete(sec.id);
          });
        }
      },
      hooks: {
        beforeTool: (fn) => {
          const h = { fn, active: true };
          this.beforeToolHooks.push(h);
          return scope.effect(() => { h.active = false; });
        },
        afterTool: (fn) => {
          const h = { fn, active: true };
          this.afterToolHooks.push(h);
          return scope.effect(() => { h.active = false; });
        }
      }
    };
    try {
      const cleanup = rec.apply(ctx);
      if (typeof cleanup === 'function') scope.effect(cleanup);
      rec.scope = scope;
      rec.enabled = true;
      rec.status = 'loaded';
      localStorage.removeItem(`dit.plugin.off.${id}`);
      if (!this._applyingSaved && this.hooks.onPluginsChanged) {
        this.hooks.onPluginsChanged(this.getDisabledPluginIds());
      }
    } catch (e) {
      scope.dispose();
      rec.status = 'error';
      rec.error = e.message;
    }
  }

  disableLocalPlugin(id) {
    const rec = this.localPlugins.get(id);
    if (!rec) return;
    if (rec.scope) {
      rec.scope.dispose();
      rec.scope = null;
    }
    rec.tools = [];
    rec.sections = [];
    rec.enabled = false;
    rec.status = 'disabled';
    localStorage.setItem(`dit.plugin.off.${id}`, '1');
    if (!this._applyingSaved && this.hooks.onPluginsChanged) {
      this.hooks.onPluginsChanged(this.getDisabledPluginIds());
    }
  }

  // ==================== 5 BUILT-IN CORE PLUGINS ====================

  _registerBuiltinPlugins() {
    // 1. Compiler & Anti-Hallucination Linter Plugin
    this.registerPlugin({
      id: 'dit-core-compiler',
      name: '编译器与防幻觉静态检查',
      description: '提供零执行语法检查 (`dit_check`) 与 aardio-jit 防幻觉/DSG 审查 (`dit_lint`)',
      apply: (ctx) => {
        ctx.tools.register({
          name: 'dit_check',
          description: 'Run zero-execution compiler syntax check and symbol extraction on code.',
          parameters: { type: 'object', properties: { code: { type: 'string' }, lang: { type: 'string' } }, required: ['code'] },
          execute: async (args, c) => {
            const r = await this.rpc.call('ide.check', { code: args.code || c.code, path: c.path, lang: args.lang || c.lang });
            this.ai.appendToolTrace('dit_check', `ok=${r.ok}, errors=${(r.diagnostics || []).length}`);
            return r;
          }
        });
        ctx.tools.register({
          name: 'dit_lint',
          description: 'Run aardio-jit anti-hallucination linter and DSG geometry/overlap audit on code.',
          parameters: { type: 'object', properties: { code: { type: 'string' }, lang: { type: 'string' } }, required: ['code'] },
          execute: async (args, c) => {
            const src = args.code || c.code;
            const lang = args.lang || c.lang;
            const lint = await this.rpc.call('ide.runtime.call', { action: 'lint', code: src, lang });
            let dsgAudit = null;
            if (src.includes('/*DSG{{*/')) {
              const parsed = await this.rpc.call('ide.dsg.parse', { code: src });
              if (parsed && parsed.ok) {
                dsgAudit = await this.rpc.call('ide.runtime.call', { action: 'dsg_audit', dsg: parsed });
              }
            }
            this.ai.appendToolTrace('dit_lint', `lint=${(lint && lint.count) || 0}, dsgIssues=${(dsgAudit && dsgAudit.issues && dsgAudit.issues.length) || 0}`);
            return { lint, dsgAudit };
          }
        });
        ctx.systemPrompt.registerSection({
          id: 'tool:compiler',
          order: 1100,
          content: 'Compiler Tools: Always validate non-trivial edits with `dit_check` and `dit_lint` before finishing.'
        });
      }
    });

    // 2. Authoritative L1 Documentation Plugin
    this.registerPlugin({
      id: 'dit-core-docs',
      name: 'L1 权威文档检索',
      description: '检索与读取 L1 官方实测文档 (`dit_doc_search` / `dit_doc_read`) 防止 API 幻觉',
      apply: (ctx) => {
        ctx.tools.register({
          name: 'dit_doc_search',
          description: 'Search authoritative L1 aardio reference docs to avoid hallucinating APIs.',
          parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
          execute: async (args) => {
            const r = await this.rpc.call('ide.doc.search', { query: args.query || '', maxResults: 5 });
            this.ai.appendToolTrace('dit_doc_search', `"${args.query}" → ${(r.matches || []).length} matches`);
            return r;
          }
        });
        ctx.tools.register({
          name: 'dit_doc_read',
          description: 'Read a specific authoritative L1 aardio reference doc (e.g. README.md, recipes.md, functions/stdlib.md, functions/string.md).',
          parameters: { type: 'object', properties: { docId: { type: 'string' }, section: { type: 'string' } }, required: ['docId'] },
          execute: async (args) => {
            const r = await this.rpc.call('ide.doc.read', { docId: args.docId || 'README.md', section: args.section || undefined, maxLines: 140 });
            this.ai.appendToolTrace('dit_doc_read', `${args.docId || 'README.md'} → ${r && r.ok ? 'OK' : 'err'}`);
            return r;
          }
        });
        ctx.systemPrompt.registerSection({
          id: 'tool:docs',
          order: 1200,
          content: 'L1 Docs: Consult at most 1-2 `dit_doc_search`/`dit_doc_read` calls only when unsure of exact aardio signatures.'
        });
      }
    });

    // 3. Win32 UI Semantic Agent & DSG Designer Plugin
    this.registerPlugin({
      id: 'dit-core-win-ui-agent',
      name: 'Win32 语义 UI 驱动 (win.ui.agent)',
      description: '零截图语义树审查 (`dit_ui_inspect`)、确定性控件交互 (`dit_ui_interact`)、DSG 补丁与离屏预览',
      apply: (ctx) => {
        ctx.tools.register({
          name: 'dit_dsg_patch',
          description: 'Surgically mutate active aardio form /*DSG{{*/ block (set_prop, set_form_prop, add_control, remove_control).',
          parameters: {
            type: 'object',
            properties: {
              op: { type: 'string', enum: ['set_prop', 'set_form_prop', 'add_control', 'remove_control'] },
              control: { type: 'string' },
              prop: { type: 'string' },
              value: {},
              cls: { type: 'string' },
              props: { type: 'object' }
            },
            required: ['op']
          },
          execute: async (args, c) => {
            const r = await this.rpc.call('ide.dsg.patch', { ...args, code: c.code });
            this.ai.appendToolTrace('dit_dsg_patch', `${args.op} ${args.control || ''} → ok=${r.ok}`);
            const nextSrc = (r && (r.source || r.code)) || '';
            if (r && r.ok && nextSrc && this.ai.hooks.proposeDiff) {
              await this.ai.hooks.proposeDiff(`AI DSG ${args.op} (${args.control || 'form'})`, c.code, nextSrc);
            }
            return { ok: r.ok, error: r.error };
          }
        });
        ctx.tools.register({
          name: 'dit_ui_inspect',
          description: 'Silently instantiate the Win32 form via win.ui.agent (no screenshot needed!) and return the structured UI semantic tree plus GDI text-clipping, overlap, bounds, unbound-button, and margin symmetry audits.',
          parameters: { type: 'object', properties: { code: { type: 'string' } } },
          execute: async (args, c) => {
            const src = (args && args.code) || c.code;
            const r = await this.rpc.call('ide.runtime.call', { action: 'ui_agent_run', code: src, stepsJson: '[]' });
            if (r && r.ok && r.reportJson) {
              let rep = null;
              try { rep = JSON.parse(r.reportJson); } catch (_) {}
              if (rep) {
                const audN = (rep.initialSnapshot && rep.initialSnapshot.audit && rep.initialSnapshot.audit.length) || 0;
                const ctrlN = (rep.initialSnapshot && rep.initialSnapshot.stats && rep.initialSnapshot.stats.controlCount) || 0;
                this.ai.appendToolTrace('dit_ui_inspect', `ok=${rep.ok}, ctrls=${ctrlN}, audits=${audN} (${r.elapsedMs}ms)`);
                return { ok: rep.ok, elapsedMs: r.elapsedMs, ...rep };
              }
            }
            this.ai.appendToolTrace('dit_ui_inspect', `failed: ${(r && r.error) || 'error'}`);
            return r || { ok: false, error: 'ui_agent_run failed' };
          }
        });
        ctx.tools.register({
          name: 'dit_ui_interact',
          description: 'Drive and verify a Win32 form deterministically by control UID via win.ui.agent (setText, click, toggle, select, get, assert) without stealing mouse/keyboard.',
          parameters: {
            type: 'object',
            properties: {
              code: { type: 'string' },
              steps: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    op: { type: 'string', enum: ['setText', 'click', 'toggle', 'select', 'get', 'assert', 'snapshot'] },
                    uid: { type: 'string' },
                    value: {},
                    index: { type: 'integer' },
                    equals: { type: 'string' },
                    contains: { type: 'string' },
                    notEmpty: { type: 'boolean' },
                    checked: { type: 'boolean' },
                    enabled: { type: 'boolean' }
                  },
                  required: ['op']
                }
              }
            },
            required: ['steps']
          },
          execute: async (args, c) => {
            const src = (args && args.code) || c.code;
            const steps = Array.isArray(args && args.steps) ? args.steps : [];
            const r = await this.rpc.call('ide.runtime.call', { action: 'ui_agent_run', code: src, stepsJson: JSON.stringify(steps) });
            if (r && r.ok && r.reportJson) {
              let rep = null;
              try { rep = JSON.parse(r.reportJson); } catch (_) {}
              if (rep) {
                this.ai.appendToolTrace('dit_ui_interact', `ok=${rep.ok}, steps=${steps.length} (${r.elapsedMs}ms)`);
                return { ok: rep.ok, elapsedMs: r.elapsedMs, ...rep };
              }
            }
            this.ai.appendToolTrace('dit_ui_interact', `failed: ${(r && r.error) || 'error'}`);
            return r || { ok: false, error: 'ui_agent_run failed' };
          }
        });
        ctx.tools.register({
          name: 'dit_ui_capture',
          description: 'Optional visual PNG preview of a DSG form for human display (prefer dit_ui_inspect and dit_ui_interact for automated verification).',
          parameters: { type: 'object', properties: { code: { type: 'string' } } },
          execute: async (args) => {
            const r = await this.ai.captureWin32Preview(args && args.code ? args.code : undefined);
            this.ai.appendToolTrace('dit_ui_capture', r && r.ok ? `${r.width}x${r.height} (${r.controlCount} ctrls)` : (r && r.error) || 'failed');
            return r ? { ok: r.ok, width: r.width, height: r.height, controlCount: r.controlCount, error: r.error } : { ok: false };
          }
        });
        ctx.systemPrompt.registerSection({
          id: 'tool:win-ui-agent',
          order: 1500,
          content: 'Win32 GUI Workflow: Wrap `win.form(...)` + `winform.add(...)` inside `/*DSG{{*/` ... `/*}}*/` ending with `winform.show(); win.loopMessage();`. Always verify forms with `dit_ui_inspect` and `dit_ui_interact` (no screenshot needed!).'
        });
      }
    });

    // 4. Multi-Language VM Runtime Execution Plugin
    this.registerPlugin({
      id: 'dit-core-runtime',
      name: '多语言 VM 运行与互调',
      description: '在当前共享/独立 `RtProject` VM 中直接运行多语言代码并检查输出 (`dit_runtime_launch`)',
      apply: (ctx) => {
        ctx.tools.register({
          name: 'dit_runtime_launch',
          description: 'Execute non-GUI code in DIT VM (shared or isolated project) and inspect stdout/results/traceback.',
          parameters: {
            type: 'object',
            properties: {
              mode: { type: 'string', enum: ['shared', 'isolated'] },
              projectId: { type: 'string' },
              lang: { type: 'string' },
              code: { type: 'string' }
            },
            required: ['code']
          },
          execute: async (args, c) => {
            const pid = args.projectId || this.ai.activeProjectId || '';
            const r = await this.rpc.call('runtime.launch', {
              mode: args.mode || (pid ? (this.ai.activeMode || 'shared') : 'isolated'),
              projectId: pid,
              lang: args.lang || c.lang,
              label: 'ai-agent',
              code: args.code,
              keepAlive: !!pid
            });
            this.ai.appendToolTrace('dit_runtime_launch', `ok=${r.ok}, proj=${r.projectId}, out=${(r.stdout || '').slice(0, 60)}`);
            if (this.ai.hooks.onRuntimeChanged) this.ai.hooks.onRuntimeChanged();
            return r;
          }
        });
      }
    });

    // 5. Workspace, Multi-File Disk FS, Search, Terminal & Git Plugin
    this.registerPlugin({
      id: 'dit-core-workspace',
      name: '工作区、项目文件读写、搜索、终端与 Git',
      description: '提供跨文件探索 (`dit_list_files`/`dit_read_file`/`dit_search_project`)、真实磁盘修改 (`dit_write_file`/`dit_edit_file`)、交互 Diff (`dit_propose_edit`)、终端命令 (`dit_run_terminal`) 与 Git 状态 (`dit_git_status`)',
      apply: (ctx) => {
        const getRoot = () => (this.hooks.getProjectDir ? this.hooks.getProjectDir() : '');
        const requireRoot = () => {
          const root = getRoot();
          if (!root) return { root: '', err: { ok: false, error: '当前未打开项目目录，请先在 IDE 中新建或打开一个项目目录。' } };
          return { root, err: null };
        };

        ctx.tools.register({
          name: 'dit_list_files',
          description: 'List all files in the open project directory (excludes .git, node_modules, dist). Use this to understand multi-file project layout.',
          parameters: { type: 'object', properties: { limit: { type: 'integer' } } },
          execute: async (args) => {
            const { root, err } = requireRoot();
            if (err) return err;
            const r = await this.rpc.call('ide.runtime.call', { action: 'project_fs_all_files', rootDir: root, limit: (args && args.limit) || 300 });
            const files = (r && r.files) || [];
            this.ai.appendToolTrace('dit_list_files', `${files.length} files in project`);
            return { ok: !!(r && r.ok), rootDir: root, count: files.length, files: files.map((f) => f.path) };
          }
        });

        ctx.tools.register({
          name: 'dit_read_file',
          description: 'Read a file from the open project directory by relative path, optionally sliced by 1-based startLine..endLine.',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              startLine: { type: 'integer' },
              endLine: { type: 'integer' }
            },
            required: ['path']
          },
          execute: async (args) => {
            const { root, err } = requireRoot();
            if (err) return err;
            const rel = String((args && args.path) || '').trim();
            const r = await this.rpc.call('ide.runtime.call', { action: 'project_fs_read', rootDir: root, rel });
            if (!r || !r.ok) {
              this.ai.appendToolTrace('dit_read_file', `${rel} → failed`);
              return { ok: false, error: (r && r.error) || 'read failed' };
            }
            const lines = String(r.content || '').replace(/\r\n/g, '\n').split('\n');
            const s = Math.max(1, Number(args && args.startLine) || 1);
            const e = Math.min(lines.length, Number(args && args.endLine) || Math.min(lines.length, s + 249));
            const slice = lines.slice(s - 1, e).map((ln, idx) => `${s + idx}: ${ln}`).join('\n');
            this.ai.appendToolTrace('dit_read_file', `${rel} (L${s}-L${e}/${lines.length})`);
            return { ok: true, path: rel, totalLines: lines.length, startLine: s, endLine: e, content: slice };
          }
        });

        ctx.tools.register({
          name: 'dit_search_project',
          description: 'Search text across all source files in the open project directory (returns file path, line, col, preview).',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string' },
              caseSensitive: { type: 'boolean' },
              maxResults: { type: 'integer' }
            },
            required: ['query']
          },
          execute: async (args) => {
            const { root, err } = requireRoot();
            if (err) return err;
            const q = String((args && args.query) || '');
            const r = await this.rpc.call('ide.runtime.call', {
              action: 'project_search',
              rootDir: root,
              query: q,
              caseSensitive: !!(args && args.caseSensitive),
              maxResults: (args && args.maxResults) || 60
            });
            this.ai.appendToolTrace('dit_search_project', `"${q}" → ${(r && r.count) || 0} matches`);
            return r || { ok: false, error: 'search failed' };
          }
        });

        ctx.tools.register({
          name: 'dit_write_file',
          description: 'Create or overwrite a file on disk inside the open project directory (auto-backs up previous version in Local History, runs compiler check, refreshes explorer, and opens/updates the editor tab).',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              content: { type: 'string' },
              lang: { type: 'string' }
            },
            required: ['path', 'content']
          },
          execute: async (args) => {
            const { root, err } = requireRoot();
            if (err) return err;
            const rel = String((args && args.path) || '').trim();
            const content = String((args && args.content) || '');
            const prev = await this.rpc.call('ide.runtime.call', { action: 'project_fs_read', rootDir: root, rel }).catch(() => null);
            if (prev && prev.ok && this.hooks.recordSnapshot) {
              await this.hooks.recordSnapshot(rel, root, prev.content || '', 'AI 写入前备份');
            }
            const wr = await this.rpc.call('ide.runtime.call', { action: 'project_fs_write', rootDir: root, rel, content });
            if (!wr || !wr.ok) {
              this.ai.appendToolTrace('dit_write_file', `${rel} → failed`);
              return wr || { ok: false, error: 'write failed' };
            }
            const det = await this.rpc.call('ide.detectLang', { path: rel, code: content }).catch(() => null);
            const lang = (args && args.lang) || (det && det.lang) || 'aardio';
            const chk = await this.rpc.call('ide.check', { code: content, path: rel, lang }).catch(() => ({ ok: true, diagnostics: [] }));
            if (this.hooks.onFileWritten) await this.hooks.onFileWritten(rel, content, lang);
            this.ai.appendToolTrace('dit_write_file', `${rel} (${content.length} B, check=${chk.ok})`);
            return { ok: true, path: rel, lang, bytes: content.length, checkOk: chk.ok, diagnostics: chk.diagnostics || [] };
          }
        });

        ctx.tools.register({
          name: 'dit_edit_file',
          description: 'Surgically replace an exact substring `oldText` with `newText` inside any project file on disk (auto-backs up previous version in Local History and runs compiler check).',
          parameters: {
            type: 'object',
            properties: {
              path: { type: 'string' },
              oldText: { type: 'string' },
              newText: { type: 'string' },
              replaceAll: { type: 'boolean' }
            },
            required: ['path', 'oldText', 'newText']
          },
          execute: async (args) => {
            const { root, err } = requireRoot();
            if (err) return err;
            const rel = String((args && args.path) || '').trim();
            const oldText = String((args && args.oldText) || '');
            const newText = String((args && args.newText) || '');
            if (!oldText) return { ok: false, error: 'oldText cannot be empty' };
            const rd = await this.rpc.call('ide.runtime.call', { action: 'project_fs_read', rootDir: root, rel });
            if (!rd || !rd.ok) return { ok: false, error: (rd && rd.error) || `cannot read ${rel}` };
            const src = String(rd.content || '');
            if (!src.includes(oldText)) {
              this.ai.appendToolTrace('dit_edit_file', `${rel} → oldText not found`);
              return { ok: false, error: `oldText not found in ${rel}; call dit_read_file first to verify exact text.` };
            }
            const next = (args && args.replaceAll) ? src.split(oldText).join(newText) : src.replace(oldText, newText);
            if (this.hooks.recordSnapshot) {
              await this.hooks.recordSnapshot(rel, root, src, 'AI 编辑前备份');
            }
            const wr = await this.rpc.call('ide.runtime.call', { action: 'project_fs_write', rootDir: root, rel, content: next });
            if (!wr || !wr.ok) return wr || { ok: false, error: 'write failed' };
            const det = await this.rpc.call('ide.detectLang', { path: rel, code: next }).catch(() => null);
            const lang = (det && det.lang) || 'aardio';
            const chk = await this.rpc.call('ide.check', { code: next, path: rel, lang }).catch(() => ({ ok: true, diagnostics: [] }));
            if (this.hooks.onFileWritten) await this.hooks.onFileWritten(rel, next, lang);
            this.ai.appendToolTrace('dit_edit_file', `${rel} (check=${chk.ok})`);
            return { ok: true, path: rel, lang, checkOk: chk.ok, diagnostics: chk.diagnostics || [] };
          }
        });

        ctx.tools.register({
          name: 'dit_propose_edit',
          description: 'Propose updated source code for the active file and open interactive per-hunk Pending Diff Review for user approval.',
          parameters: { type: 'object', properties: { title: { type: 'string' }, newCode: { type: 'string' } }, required: ['newCode'] },
          execute: async (args, c) => {
            const newCode = String(args.newCode || '');
            const chk = await this.rpc.call('ide.check', { code: newCode, path: c.path, lang: c.lang });
            this.ai.appendToolTrace('dit_propose_edit', `checked ok=${chk.ok}, opening diff`);
            if (this.ai.hooks.proposeDiff) {
              await this.ai.hooks.proposeDiff(args.title || 'AI Proposed Edit', c.code, newCode);
            }
            return { ok: true, checkOk: chk.ok, diagnostics: chk.diagnostics || [] };
          }
        });

        ctx.tools.register({
          name: 'dit_create_file',
          description: 'Create a new code file (writes to disk if a project directory is open, otherwise opens a new editor buffer) with auto-detected language.',
          parameters: { type: 'object', properties: { path: { type: 'string' }, code: { type: 'string' }, lang: { type: 'string' } }, required: ['path', 'code'] },
          execute: async (args) => {
            const p = String(args.path || 'ai_generated.aardio');
            const code = String(args.code || '');
            const det = await this.rpc.call('ide.detectLang', { path: p, code });
            const lang = args.lang || (det && det.lang) || 'aardio';
            const chk = await this.rpc.call('ide.check', { code, path: p, lang });
            const root = getRoot();
            if (root) {
              const wr = await this.rpc.call('ide.runtime.call', { action: 'project_fs_write', rootDir: root, rel: p, content: code });
              if (wr && wr.ok && this.hooks.onFileWritten) {
                await this.hooks.onFileWritten(p, code, lang);
                this.ai.appendToolTrace('dit_create_file', `${p} (${lang}, saved to disk, ok=${chk.ok})`);
                return { ok: true, saved: true, path: p, lang, checkOk: chk.ok, diagnostics: chk.diagnostics || [] };
              }
            }
            this.ai.appendToolTrace('dit_create_file', `${p} (${lang}) ok=${chk.ok}`);
            if (this.ai.hooks.openGeneratedDoc) this.ai.hooks.openGeneratedDoc(p, code, lang);
            return { ok: true, saved: false, path: p, lang, checkOk: chk.ok, diagnostics: chk.diagnostics || [] };
          }
        });

        ctx.tools.register({
          name: 'dit_run_terminal',
          description: 'Run a shell command (CMD or PowerShell) inside the open project directory and capture stdout/stderr + exitCode.',
          parameters: {
            type: 'object',
            properties: {
              command: { type: 'string' },
              shell: { type: 'string', enum: ['cmd', 'powershell'] }
            },
            required: ['command']
          },
          execute: async (args) => {
            const cmd = String((args && args.command) || '').trim();
            if (!cmd) return { ok: false, error: 'empty command' };
            const cwd = getRoot() || '';
            const shell = (args && args.shell) || 'cmd';
            const r = await this.rpc.call('ide.runtime.call', { action: 'terminal_exec', cwd, shell, command: cmd });
            this.ai.appendToolTrace('dit_run_terminal', `${cmd.slice(0, 48)} → exit=${r ? r.exitCode : -1} (${r ? r.elapsedMs : 0}ms)`);
            const out = String((r && r.output) || '');
            return {
              ok: !!(r && r.ok),
              exitCode: r ? r.exitCode : -1,
              elapsedMs: r ? r.elapsedMs : 0,
              cwd: (r && r.cwd) || cwd,
              output: out.length > 8000 ? (out.slice(0, 8000) + '\n...[truncated]') : out
            };
          }
        });

        ctx.tools.register({
          name: 'dit_git_status',
          description: 'Inspect current Git branch and modified/staged/untracked files in the open project directory.',
          parameters: { type: 'object', properties: {} },
          execute: async () => {
            const { root, err } = requireRoot();
            if (err) return err;
            const r = await this.rpc.call('ide.runtime.call', { action: 'git_status', rootDir: root });
            this.ai.appendToolTrace('dit_git_status', r && r.isRepo ? `${r.branch} (${r.count || 0} changes)` : 'not a git repo');
            return r || { ok: false, error: 'git_status failed' };
          }
        });

        ctx.systemPrompt.registerSection({
          id: 'tool:workspace',
          order: 1300,
          content: 'Project Workspace Tools: You have full multi-file project access via `dit_list_files`, `dit_search_project`, `dit_read_file`, `dit_edit_file`, `dit_write_file`, `dit_run_terminal`, and `dit_git_status`. Explore before editing, prefer surgical `dit_edit_file` for existing files, and verify changes with `dit_check` or `dit_runtime_launch` / `dit_run_terminal`.'
        });
      }
    });
  }

  // ==================== BACKEND DYNAMIC PLUGIN SYNC ====================

  async syncRemote(rescan) {
    if (!this.rpc || !this.rpc.connected) return;
    try {
      const [pl, tl, pr, sk] = await Promise.all([
        this.rpc.call('ide.runtime.call', { action: 'agent_plugins_list', rescan: !!rescan }).catch(() => null),
        this.rpc.call('ide.runtime.call', { action: 'agent_tools_list' }).catch(() => null),
        this.rpc.call('ide.runtime.call', { action: 'agent_presets_list' }).catch(() => null),
        this.rpc.call('ide.runtime.call', { action: 'agent_skills_list' }).catch(() => null)
      ]);
      if (pl && pl.ok) this.remotePlugins = Array.isArray(pl.plugins) ? pl.plugins : [];
      if (tl && tl.ok) this.remoteTools = Array.isArray(tl.tools) ? tl.tools : [];
      if (pr && pr.ok && Array.isArray(pr.presets) && pr.presets.length) {
        this.presets = pr.presets;
        this._syncPresetSelect();
      }
      if (sk && sk.ok) this.skills = Array.isArray(sk.skills) ? sk.skills : [];
      this.synced = true;
      this.renderDrawer();
    } catch (_) {}
  }

  _syncPresetSelect() {
    if (!this.elPresetSel) return;
    const esc = window.DitUtils.escHtml;
    this.elPresetSel.innerHTML = this.presets.map((p) =>
      `<option value="${esc(p.id)}" ${p.id === this.activePreset ? 'selected' : ''}>${esc(p.name)}</option>`
    ).join('');
  }

  // ==================== UNIFIED TOOL SCHEMA, PROMPT ASSEMBLY & EXECUTION ====================

  getToolsSchema(presetId) {
    const p = this.presets.find((x) => x.id === (presetId || this.activePreset)) || this.getActivePresetObj();
    if (p && p.toolPolicy === 'none') return [];
    const allowSet = (p && Array.isArray(p.toolPolicy)) ? new Set(p.toolPolicy) : null;

    const merged = new Map();
    for (const [name, t] of this.localTools.entries()) {
      merged.set(name, { name, description: t.description, parameters: t.parameters });
    }
    for (const rt of this.remoteTools) {
      if (rt && rt.name) {
        merged.set(rt.name, { name: rt.name, description: rt.description || '', parameters: rt.parameters || { type: 'object', properties: {} } });
      }
    }

    const out = [];
    for (const t of merged.values()) {
      if (allowSet && !allowSet.has(t.name)) continue;
      out.push({
        type: 'function',
        function: { name: t.name, description: t.description, parameters: t.parameters }
      });
    }
    return out;
  }

  async assembleSystemPrompt(presetId, context) {
    const pid = presetId || this.activePreset;
    let backendRes = null;
    if (this.rpc && this.rpc.connected) {
      backendRes = await this.rpc.call('ide.runtime.call', {
        action: 'agent_prompt_assemble',
        preset: pid,
        context: context || {}
      }).catch(() => null);
    }

    // Merge local plugin prompt sections with backend assembled prompt & sections
    const localSecs = Array.from(this.localSections.values())
      .sort((a, b) => (a.order || 1000) - (b.order || 1000));
    const parts = [];
    const sectionMeta = [];
    if (backendRes && backendRes.ok && backendRes.prompt) {
      parts.push(backendRes.prompt);
      if (Array.isArray(backendRes.sections)) sectionMeta.push(...backendRes.sections);
    }
    for (const s of localSecs) {
      if (s.content) {
        parts.push(s.content);
        sectionMeta.push({ id: s.id, order: s.order, owner: s.owner, bytes: s.content.length });
      }
    }
    parts.push('Reply in concise Markdown in the user\'s language.');
    return {
      preset: pid,
      prompt: parts.join('\n\n'),
      sections: sectionMeta
    };
  }

  async executeTool(name, args, callCtx) {
    if (typeof name !== 'string' || !name) {
      return { ok: false, denied: true, error: 'Invalid tool name' };
    }
    // Enforce active preset toolPolicy so restricted presets cannot bypass tool allowlists
    const presetObj = this.getActivePresetObj();
    if (presetObj) {
      const policy = presetObj.toolPolicy;
      if (policy === 'none') {
        return { ok: false, denied: true, error: `Active preset '${presetObj.id}' disables all tool calls` };
      }
      if (Array.isArray(policy) && !policy.includes(name)) {
        return { ok: false, denied: true, error: `Tool '${name}' is not allowed under preset '${presetObj.id}'` };
      }
    }

    let env = { name, args: (args && typeof args === 'object' && !Array.isArray(args)) ? args : {}, context: callCtx || {}, denied: false };
    for (const h of this.beforeToolHooks) {
      if (h.active) env = (await h.fn(env)) || env;
    }
    if (env.denied) return { ok: false, denied: true, error: env.denyReason || 'denied' };

    let res;
    if (this.localTools.has(name)) {
      const lt = this.localTools.get(name);
      if (lt.owner && this.localPlugins.has(lt.owner) && !this.localPlugins.get(lt.owner).enabled) {
        return { ok: false, denied: true, error: `Plugin '${lt.owner}' is disabled` };
      }
      res = await lt.execute(env.args, env.context);
    } else if (this.rpc && this.rpc.connected) {
      const isRemoteRegistered = this.remoteTools.some((rt) => rt && rt.name === name);
      if (!isRemoteRegistered) {
        return { ok: false, denied: true, error: `Tool '${name}' is not registered or plugin is disabled` };
      }
      res = await this.rpc.call('ide.runtime.call', {
        action: 'agent_tool_exec',
        name,
        args: env.args,
        context: { path: env.context.path, lang: env.context.lang }
      });
      this.ai.appendToolTrace(name, `plugin(${(res && res.owner) || 'dynamic'}) → ok=${!!(res && res.ok)} (${(res && res.elapsedMs) || 0}ms)`);
    } else {
      res = { ok: false, error: `Unknown tool: ${name}` };
    }

    for (const h of this.afterToolHooks) {
      if (h.active) res = (await h.fn(res, env)) || res;
    }
    return res;
  }

  // ==================== PLUGINS & SKILLS MANAGEMENT DRAWER UI ====================

  async openPromptPreview() {
    const asm = await this.assembleSystemPrompt(this.activePreset, {});
    const md = [
      `# System Prompt 组装预览（预设：\`${asm.preset}\`）`,
      '',
      `共组装 **${asm.sections.length}** 个有序段（含插件段与 \`system-prompt/assemble\` 瀑布流钩子结果）：`,
      '',
      '| Order | Section ID | Owner | Bytes |',
      '|---:|---|---|---:|',
      ...asm.sections.map((s) => `| ${s.order} | \`${s.id}\` | \`${s.owner}\` | ${s.bytes} |`),
      '',
      '## 完整组装文本',
      '',
      '```markdown',
      asm.prompt,
      '```'
    ].join('\n');
    if (this.hooks.openPreviewMarkdown) {
      this.hooks.openPreviewMarkdown(`prompt-preview:${asm.preset}`, `Prompt 预览 (${asm.preset})`, md);
    }
  }

  renderDrawer() {
    if (!this.elDrawerList) return;
    const esc = window.DitUtils.escHtml;
    const activeDyn = this.remotePlugins.filter((p) => p.status === 'loaded').length;
    const activeBuilt = Array.from(this.localPlugins.values()).filter((p) => p.enabled).length;
    const totalTools = this.getToolsSchema(this.activePreset).length;
    if (this.elDrawerSummary) {
      this.elDrawerSummary.textContent = `${activeDyn} 动态 · ${activeBuilt} 内置 · ${totalTools} 工具`;
    }

    const parts = [];

    // 1. Dynamic Multi-Language Filesystem Plugins (`plugins/`)
    parts.push('<div class="plug-sec-title">动态脚本插件 (plugins/ · 热加载)</div>');
    if (!this.remotePlugins.length) {
      parts.push('<div class="cat-empty">未发现 plugins/*/plugin.json</div>');
    } else {
      for (const p of this.remotePlugins) {
        const loaded = p.status === 'loaded';
        const isErr = p.status === 'error';
        const tools = Array.isArray(p.tools) ? p.tools : [];
        const hooks = Array.isArray(p.hooks) ? p.hooks : [];
        parts.push(`<div class="plug-card ${loaded ? 'on' : ''}">
          <div class="plug-top">
            <strong class="truncate" title="${esc(p.id)}">${esc(p.name || p.id)}</strong>
            <span class="cat-badge ${loaded ? 'ok' : (isErr ? 'err' : 'gui')}">${esc(p.lang || 'lua')}</span>
            <label class="plug-sw" title="${loaded ? '点击动态卸载' : '点击动态加载'}">
              <input type="checkbox" data-dyn-toggle="${esc(p.id)}" ${loaded ? 'checked' : ''} />
            </label>
          </div>
          <div class="plug-desc">${esc(p.description || '')}</div>
          ${isErr ? `<div class="plug-err">${esc(p.error || 'load error')}</div>` : ''}
          <div class="plug-meta">
            <span>v${esc(p.version || '1.0.0')}</span>
            <span>工具: ${tools.length ? esc(tools.join(', ')) : '-'}</span>
            ${hooks.length ? `<span>钩子: ${hooks.length}</span>` : ''}
          </div>
          <div class="plug-acts">
            <button class="mini-btn" data-dyn-act="reload" data-pid="${esc(p.id)}" title="热重载 (Unload → Load)">↻ 热重载</button>
            <button class="mini-btn" data-dyn-act="source" data-pid="${esc(p.id)}" title="在编辑器中查看插件源码">📄 源码</button>
            ${tools.length ? `<button class="mini-btn accent" data-dyn-act="test" data-pid="${esc(p.id)}" data-tool="${esc(tools[0])}" title="立即试调 ${esc(tools[0])}">▶ 试调</button>` : ''}
          </div>
        </div>`);
      }
    }

    // 2. Built-in Core Plugins (Toggleable Scoped Plugins)
    parts.push('<div class="plug-sec-title">内置核心插件 (Scoped Built-in)</div>');
    for (const p of this.localPlugins.values()) {
      parts.push(`<div class="plug-card ${p.enabled ? 'on' : ''}">
        <div class="plug-top">
          <strong class="truncate">${esc(p.name)}</strong>
          <span class="cat-badge ${p.enabled ? 'ok' : 'gui'}">${p.tools.length} 工具</span>
          <label class="plug-sw" title="${p.enabled ? '停用插件并卸载工具' : '启用插件'}">
            <input type="checkbox" data-loc-toggle="${esc(p.id)}" ${p.enabled ? 'checked' : ''} />
          </label>
        </div>
        <div class="plug-desc">${esc(p.description)}</div>
      </div>`);
    }

    // 3. Discovered Skills (`dsh-skill`)
    parts.push(`<div class="plug-sec-title">已注册 Skills (${this.skills.length})</div>`);
    if (!this.skills.length) {
      parts.push('<div class="cat-empty">无已注册 Skill</div>');
    } else {
      for (const sk of this.skills) {
        parts.push(`<div class="cat-row" data-skill-open="${esc(sk.name)}" title="${esc(sk.path || '')}">
          <div class="cat-row-main">
            <span class="cat-name truncate">✦ ${esc(sk.name)}</span>
            <span class="cat-sub truncate">${esc(sk.description || sk.source)}</span>
          </div>
          <span class="cat-badge gui">${esc(sk.source || 'skill')}</span>
        </div>`);
      }
    }

    this.elDrawerList.innerHTML = parts.join('');

    // Wire dynamic plugin toggle / reload / source / test
    this.elDrawerList.querySelectorAll('[data-dyn-toggle]').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const id = chk.dataset.dynToggle;
        await this.rpc.call('ide.runtime.call', { action: 'agent_plugins_toggle', id, enabled: chk.checked });
        await this.syncRemote(false);
        if (this.hooks.onStatus) this.hooks.onStatus(`插件 ${id} 已${chk.checked ? '动态加载' : '动态卸载'}`);
      });
    });
    this.elDrawerList.querySelectorAll('[data-dyn-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const act = btn.dataset.dynAct;
        const id = btn.dataset.pid;
        if (act === 'reload') {
          const r = await this.rpc.call('ide.runtime.call', { action: 'agent_plugins_reload', id });
          await this.syncRemote(false);
          if (this.hooks.onStatus) this.hooks.onStatus(r && r.ok ? `热重载成功: ${id}` : `热重载失败: ${(r && r.error) || id}`);
        } else if (act === 'source') {
          const r = await this.rpc.call('ide.runtime.call', { action: 'agent_plugins_read', id, file: 'entry' });
          if (r && r.ok && this.hooks.openBuffer) {
            this.hooks.openBuffer(r.path, r.content || '', r.lang || 'lua', false);
          }
        } else if (act === 'test') {
          const tool = btn.dataset.tool;
          const r = await this.rpc.call('ide.runtime.call', { action: 'agent_tool_exec', name: tool, args: {} });
          if (this.hooks.showOutput) {
            this.hooks.showOutput(`[动态插件工具试调] ${tool} (插件: ${id})\n${JSON.stringify(r, null, 2)}\n`);
          }
        }
      });
    });

    // Wire built-in plugin toggle
    this.elDrawerList.querySelectorAll('[data-loc-toggle]').forEach((chk) => {
      chk.addEventListener('change', () => {
        const id = chk.dataset.locToggle;
        if (chk.checked) this.enableLocalPlugin(id);
        else this.disableLocalPlugin(id);
        this.renderDrawer();
        if (this.hooks.onStatus) this.hooks.onStatus(`内置插件 ${id} 已${chk.checked ? '启用' : '停用'}`);
      });
    });

    // Wire skill preview
    this.elDrawerList.querySelectorAll('[data-skill-open]').forEach((row) => {
      row.addEventListener('click', async () => {
        const name = row.dataset.skillOpen;
        const r = await this.rpc.call('ide.runtime.call', { action: 'agent_skills_read', name }).catch(() => null);
        if (r && r.ok && this.hooks.openPreviewMarkdown) {
          this.hooks.openPreviewMarkdown(`skill:${name}`, `Skill: ${name}`, r.content || '');
        }
      });
    });
  }
}

window.DitAgentHarness = DitAgentHarness;
