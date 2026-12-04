'use strict';

/**
 * Visual Breakpoint & DAP Debugger UI for DIT Studio
 * Drives the native `dit dap` engine via 100% pure-aardio Win32 pipe bridge (`aau.dap_*`)!
 * Supports:
 * - Clickable gutter breakpoints per file
 * - Debug floating toolbar (Continue F5, Step Over F10, Step Into F11, Step Out Shift+F11, Stop)
 * - Live Call Stack frame switching
 * - Local Variables inspection & inline value modification (`setVariable`)
 * - Watch Expressions (`evaluate`)
 */
class DitDebugger {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};
    this.breakpoints = new Map(); // fileKey -> Set<number>
    this.watches = [];
    this.active = false;
    this.paused = false;
    this.seq = 0;
    this.programPath = '';
    this.frames = [];
    this.selectedFrameId = 0;
    this.locals = [];
    this.varRef = 0;
    this.pollTimer = null;

    this.toolbar = document.getElementById('debugToolbar');
    this.statusEl = document.getElementById('dbgStatus');
    this.framesEl = document.getElementById('dbgFrames');
    this.varsEl = document.getElementById('dbgVars');
    this.watchEl = document.getElementById('dbgWatches');
    this.bpEl = document.getElementById('dbgBreakpoints');
    this.watchInput = document.getElementById('dbgWatchInput');
    this._bind();
  }

  _bind() {
    const bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    bind('btnDbgStart', () => this.start(false));
    bind('btnDbgStartEntry', () => this.start(true));
    bind('btnDbgContinue', () => this.continueRun());
    bind('btnDbgNext', () => this.stepOver());
    bind('btnDbgStepIn', () => this.stepIn());
    bind('btnDbgStepOut', () => this.stepOut());
    bind('btnDbgStop', () => this.stop());
    bind('btnDbgClearBps', () => {
      this.breakpoints.clear();
      this.renderPanel();
      if (this.hooks.onBreakpointsChanged) this.hooks.onBreakpointsChanged();
    });
    bind('btnDbgAddWatch', () => this._addWatch());
    if (this.watchInput) {
      this.watchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this._addWatch();
      });
    }
  }

  _docKey(doc) {
    return doc ? (doc.path || '') : '';
  }

  getBreakpointsForDoc(doc) {
    const k = this._docKey(doc);
    return (k && this.breakpoints.get(k)) || new Set();
  }

  toggleBreakpoint(doc, line1) {
    const k = this._docKey(doc);
    if (!k || !line1) return;
    let set = this.breakpoints.get(k);
    if (!set) { set = new Set(); this.breakpoints.set(k, set); }
    if (set.has(line1)) set.delete(line1);
    else set.add(line1);
    if (!set.size) this.breakpoints.delete(k);
    this.renderPanel();
    if (this.active && this.paused) {
      this._syncActiveBreakpoints(doc);
    }
  }

  async _syncActiveBreakpoints(doc) {
    if (!this.active || !doc) return;
    const bps = Array.from(this.getBreakpointsForDoc(doc)).sort((a, b) => a - b).map((line) => ({ line }));
    await this._sendDap('setBreakpoints', {
      source: { path: this.programPath },
      breakpoints: bps
    }, 300);
  }

  async _sendDap(command, args, waitMs) {
    this.seq += 1;
    const req = { seq: this.seq, type: 'request', command, arguments: args || {} };
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'dap_cmd',
      json: JSON.stringify(req),
      waitMs: waitMs || 400
    });
    const parsed = this._processMessages((r && r.messages) || []);
    if (r && !r.alive && this.active) {
      this._onSessionEnded();
    }
    return parsed.find((m) => m.type === 'response' && m.request_seq === req.seq) || null;
  }

  _processMessages(rawList) {
    const parsed = [];
    for (const raw of rawList) {
      try {
        const msg = JSON.parse(raw);
        parsed.push(msg);
        if (msg.type === 'event') {
          if (msg.event === 'output' && msg.body && msg.body.output) {
            if (this.hooks.onOutput) this.hooks.onOutput(`[DAP] ${msg.body.output.replace(/\r?\n$/, '')}`);
          } else if (msg.event === 'stopped') {
            this.paused = true;
            this._onStopped(msg.body || {});
          } else if (msg.event === 'terminated' || msg.event === 'exited') {
            this._onSessionEnded();
          }
        }
      } catch (_) {}
    }
    return parsed;
  }

  async start(stopOnEntry) {
    const doc = this.hooks.getActiveDoc ? this.hooks.getActiveDoc() : null;
    if (!doc) {
      if (this.hooks.onStatus) this.hooks.onStatus('请先打开要调试的代码文件');
      return;
    }
    if (doc.dirty && this.hooks.saveActive) await this.hooks.saveActive();
    const rootDir = doc.rootDir || (this.hooks.getProjectDir ? this.hooks.getProjectDir() : '');
    if (!rootDir) {
      if (this.hooks.onStatus) this.hooks.onStatus('调试需先在项目目录中保存文件');
      return;
    }

    await this.stop();
    const st = await this.rpc.call('ide.runtime.call', {
      action: 'dap_start',
      rootDir,
      program: doc.path
    });
    if (!st || !st.ok) {
      if (this.hooks.onStatus) this.hooks.onStatus(`启动调试失败: ${(st && st.error) || ''}`);
      return;
    }
    this.active = true;
    this.paused = false;
    this.seq = 0;
    this.programPath = st.program;
    if (this.toolbar) this.toolbar.classList.remove('hidden');
    if (this.hooks.onOutput) this.hooks.onOutput(`[DAP] ▶ 启动调试 ${doc.path} (${doc.lang}, PID ${st.pid})`, true);

    await this._sendDap('initialize', { adapterID: 'dit', linesStartAt1: true, columnsStartAt1: true }, 450);
    const bpLines = Array.from(this.getBreakpointsForDoc(doc)).sort((a, b) => a - b);
    const shouldStopEntry = stopOnEntry || bpLines.length === 0;
    if (bpLines.length > 0) {
      await this._sendDap('setBreakpoints', {
        source: { path: this.programPath },
        breakpoints: bpLines.map((line) => ({ line }))
      }, 350);
    }
    await this._sendDap('launch', {
      program: this.programPath,
      lang: doc.lang || 'lua',
      stopOnEntry: shouldStopEntry
    }, 500);
    await this._sendDap('configurationDone', {}, 500);

    this._startPolling();
    this.renderPanel();
  }

  _startPolling() {
    clearInterval(this.pollTimer);
    this.pollTimer = setInterval(async () => {
      if (!this.active) { clearInterval(this.pollTimer); return; }
      try {
        const r = await this.rpc.call('ide.runtime.call', { action: 'dap_poll' });
        if (r && Array.isArray(r.messages) && r.messages.length) {
          this._processMessages(r.messages);
        }
        if (r && !r.alive && this.active) {
          this._onSessionEnded();
        }
      } catch (_) {}
    }, 350);
  }

  async _onStopped(body) {
    const reason = body.reason || 'paused';
    if (this.statusEl) this.statusEl.textContent = `已暂停 (${reason})`;
    const stResp = await this._sendDap('stackTrace', { threadId: 1 }, 450);
    this.frames = (stResp && stResp.body && stResp.body.stackFrames) || [];
    if (this.frames.length > 0) {
      const top = this.frames[0];
      this.selectedFrameId = top.id || 0;
      if (this.hooks.onDebugLocation) {
        this.hooks.onDebugLocation((top.source && top.source.path) || this.programPath, top.line || 1);
      }
      await this._inspectFrame(this.selectedFrameId);
    }
    this.renderPanel();
  }

  async _inspectFrame(frameId) {
    this.selectedFrameId = frameId;
    const scResp = await this._sendDap('scopes', { frameId }, 400);
    const scopes = (scResp && scResp.body && scResp.body.scopes) || [];
    this.locals = [];
    this.varRef = 0;
    if (scopes.length > 0 && scopes[0].variablesReference) {
      this.varRef = scopes[0].variablesReference;
      const vResp = await this._sendDap('variables', { variablesReference: this.varRef }, 400);
      this.locals = (vResp && vResp.body && vResp.body.variables) || [];
    }
    for (const w of this.watches) {
      const er = await this._sendDap('evaluate', { expression: w.expr, frameId }, 350);
      w.result = (er && er.success && er.body) ? `${er.body.result} (${er.body.type || ''})` : ((er && er.message) || '<err>');
    }
    this.renderPanel();
  }

  async continueRun() {
    if (!this.active) { await this.start(false); return; }
    this.paused = false;
    if (this.hooks.onDebugLocation) this.hooks.onDebugLocation('', 0);
    await this._sendDap('continue', { threadId: 1 }, 450);
    this.renderPanel();
  }

  async stepOver() {
    if (!this.active) return;
    this.paused = false;
    await this._sendDap('next', { threadId: 1 }, 450);
  }

  async stepIn() {
    if (!this.active) return;
    this.paused = false;
    await this._sendDap('stepIn', { threadId: 1 }, 450);
  }

  async stepOut() {
    if (!this.active) return;
    this.paused = false;
    await this._sendDap('stepOut', { threadId: 1 }, 450);
  }

  async stop() {
    clearInterval(this.pollTimer);
    if (this.active) {
      await this.rpc.call('ide.runtime.call', { action: 'dap_stop' }).catch(() => null);
    }
    this._onSessionEnded();
  }

  _onSessionEnded() {
    const wasActive = this.active;
    clearInterval(this.pollTimer);
    this.active = false;
    this.paused = false;
    this.frames = [];
    this.locals = [];
    if (this.toolbar) this.toolbar.classList.add('hidden');
    if (this.hooks.onDebugLocation) this.hooks.onDebugLocation('', 0);
    if (wasActive && this.hooks.onOutput) this.hooks.onOutput('[DAP] ■ 调试会话已结束', true);
    this.renderPanel();
  }

  async _addWatch() {
    if (!this.watchInput) return;
    const expr = this.watchInput.value.trim();
    if (!expr) return;
    this.watchInput.value = '';
    const w = { expr, result: '(未运行)' };
    this.watches.push(w);
    if (this.active && this.paused) {
      const er = await this._sendDap('evaluate', { expression: expr, frameId: this.selectedFrameId }, 350);
      w.result = (er && er.success && er.body) ? `${er.body.result} (${er.body.type || ''})` : ((er && er.message) || '<err>');
    }
    this.renderPanel();
  }

  renderPanel() {
    const esc = window.DitUtils.escHtml;
    if (this.statusEl) {
      this.statusEl.textContent = this.active
        ? (this.paused ? `⏸ 已暂停 (${this.frames.length} 帧)` : '▶ 调试运行中...')
        : '未启动调试（点击行号设断点后按 启动调试）';
    }
    if (this.framesEl) {
      if (!this.frames.length) {
        this.framesEl.innerHTML = '<div class="muted" style="padding:6px 8px">暂无调用栈</div>';
      } else {
        this.framesEl.innerHTML = this.frames.map((f) => `<div class="cat-row${f.id === this.selectedFrameId ? ' sel' : ''}" data-fid="${f.id}">
          <div class="cat-row-main">
            <span class="cat-name truncate">${esc(f.name || '<frame>')}</span>
            <span class="cat-sub truncate">L${f.line || 1} · ${esc((f.source && f.source.path) || '')}</span>
          </div>
        </div>`).join('');
        this.framesEl.querySelectorAll('[data-fid]').forEach((row) => {
          row.addEventListener('click', () => this._inspectFrame(Number(row.dataset.fid)));
        });
      }
    }
    if (this.varsEl) {
      if (!this.locals.length) {
        this.varsEl.innerHTML = '<div class="muted" style="padding:6px 8px">暂无局部变量</div>';
      } else {
        this.varsEl.innerHTML = this.locals.map((v) => `<div class="cat-row" data-vname="${esc(v.name)}" title="点击修改变量值">
          <div class="cat-row-main">
            <span class="cat-name truncate"><strong>${esc(v.name)}</strong> = ${esc(v.value)}</span>
            <span class="cat-sub">${esc(v.type || '')}</span>
          </div>
        </div>`).join('');
        this.varsEl.querySelectorAll('[data-vname]').forEach((row) => {
          row.addEventListener('click', async () => {
            if (!this.active || !this.paused || !this.varRef) return;
            const name = row.dataset.vname;
            const nextVal = window.prompt(`修改变量 ${name} 的新值:`, '');
            if (nextVal === null) return;
            await this._sendDap('setVariable', { variablesReference: this.varRef, name, value: nextVal }, 400);
            await this._inspectFrame(this.selectedFrameId);
          });
        });
      }
    }
    if (this.watchEl) {
      if (!this.watches.length) {
        this.watchEl.innerHTML = '<div class="muted" style="padding:6px 8px">输入表达式添加监视</div>';
      } else {
        this.watchEl.innerHTML = this.watches.map((w, idx) => `<div class="cat-row">
          <div class="cat-row-main">
            <span class="cat-name truncate">${esc(w.expr)}</span>
            <span class="cat-sub truncate">${esc(w.result || '')}</span>
          </div>
          <button class="mini-btn" data-wdel="${idx}">✕</button>
        </div>`).join('');
        this.watchEl.querySelectorAll('[data-wdel]').forEach((btn) => {
          btn.addEventListener('click', () => {
            this.watches.splice(Number(btn.dataset.wdel), 1);
            this.renderPanel();
          });
        });
      }
    }
    if (this.bpEl) {
      const allBps = [];
      for (const [file, set] of this.breakpoints.entries()) {
        for (const ln of Array.from(set).sort((a, b) => a - b)) {
          allBps.push({ file, line: ln });
        }
      }
      if (!allBps.length) {
        this.bpEl.innerHTML = '<div class="muted" style="padding:6px 8px">点击编辑器左侧行号添加红点断点</div>';
      } else {
        this.bpEl.innerHTML = allBps.map((b) => `<div class="cat-row" data-bp-file="${esc(b.file)}" data-bp-line="${b.line}">
          <div class="cat-row-main"><span class="cat-name truncate">🔴 ${esc(b.file)}:${b.line}</span></div>
          <button class="mini-btn" data-bp-rm="${esc(b.file)}" data-bp-ln="${b.line}">✕</button>
        </div>`).join('');
        this.bpEl.querySelectorAll('[data-bp-rm]').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const set = this.breakpoints.get(btn.dataset.bpRm);
            if (set) { set.delete(Number(btn.dataset.bpLn)); if (!set.size) this.breakpoints.delete(btn.dataset.bpRm); }
            this.renderPanel();
            if (this.hooks.onBreakpointsChanged) this.hooks.onBreakpointsChanged();
          });
        });
        this.bpEl.querySelectorAll('.cat-row[data-bp-file]').forEach((row) => {
          row.addEventListener('click', () => {
            if (this.hooks.openAt) this.hooks.openAt(row.dataset.bpFile, Number(row.dataset.bpLine), 1);
          });
        });
      }
    }
  }
}

window.DitDebugger = DitDebugger;
