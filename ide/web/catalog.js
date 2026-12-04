'use strict';

/**
 * Standard Library (`标准库`) & Test Cases (`测试用例`) Drawer Controller:
 * - Browse & search DIT unified standard library (`lib/`) and curated test cases (`example/` + `tests/`)
 * - Click any item to open source code directly in the editor
 * - Single-item & batch compile check (`ide.check`), direct execution (`tests_run` / `launch_gui`),
 *   and 1-click interactive debugging (open + compile-check + pre-filled REPL)
 */
class DitCatalogDrawer {
  constructor(rpc, hooks) {
    this.rpc = rpc;
    this.hooks = hooks || {};

    this.stdlibGroup = 'aardio';
    this.stdlibMode = 'tree'; // 'tree' | 'search'
    this.stdlibBaseTag = 'lib';
    this.stdlibRootItems = [];
    this.stdlibSearchItems = [];
    this.stdlibExpanded = new Set(); // dir relPath -> expanded
    this.stdlibChildren = new Map(); // dir relPath -> items[]
    this.stdlibStatus = new Map();   // key (group:relPath) -> { ok, count, text }
    this.stdlibLoaded = false;

    this.testsGroup = 'all';
    this.testsItems = [];
    this.testsStatus = new Map(); // relPath -> { ok, text, ms }
    this.testsLoaded = false;

    this.elStdList = document.getElementById('stdlibList');
    this.elStdSearch = document.getElementById('stdlibSearchInput');
    this.elStdSummary = document.getElementById('stdlibSummary');

    this.elTestList = document.getElementById('testsList');
    this.elTestSearch = document.getElementById('testsSearchInput');
    this.elTestSummary = document.getElementById('testsSummary');

    this._bindEvents();
  }

  _bindEvents() {
    const debounce = window.DitUtils.debounce;

    // Stdlib language group filter pills (`aardio` | `lua` | `dit-core`)
    document.querySelectorAll('[data-stdlib-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.stdlibGroup = btn.dataset.stdlibGroup || 'aardio';
        this.stdlibExpanded.clear();
        this.stdlibChildren.clear();
        document.querySelectorAll('[data-stdlib-group]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        this.loadStdlib();
      });
    });

    if (this.elStdSearch) {
      this.elStdSearch.addEventListener('input', debounce(() => this.loadStdlib(), 180));
    }
    const btnStdRef = document.getElementById('btnStdlibRefresh');
    if (btnStdRef) {
      btnStdRef.addEventListener('click', () => {
        this.stdlibChildren.clear();
        this.loadStdlib();
      });
    }

    const btnStdCheckAll = document.getElementById('btnStdlibCheckAll');
    if (btnStdCheckAll) btnStdCheckAll.addEventListener('click', () => this.checkVisibleStdlib());

    // Tests group filter pills
    document.querySelectorAll('[data-tests-group]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.testsGroup = btn.dataset.testsGroup || 'all';
        document.querySelectorAll('[data-tests-group]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        this.loadTests();
      });
    });

    if (this.elTestSearch) {
      this.elTestSearch.addEventListener('input', debounce(() => this.loadTests(), 180));
    }
    const btnTestRef = document.getElementById('btnTestsRefresh');
    if (btnTestRef) btnTestRef.addEventListener('click', () => this.loadTests());

    const btnTestCheckAll = document.getElementById('btnTestsCheckAll');
    if (btnTestCheckAll) btnTestCheckAll.addEventListener('click', () => this.checkAllTests());

    const btnTestRunAll = document.getElementById('btnTestsRunAll');
    if (btnTestRunAll) btnTestRunAll.addEventListener('click', () => this.runAllTests());
  }

  onOpenTab(tab) {
    if (tab === 'stdlib' && !this.stdlibLoaded) this.loadStdlib();
    if (tab === 'tests' && !this.testsLoaded) this.loadTests();
  }

  // ==================== STANDARD LIBRARY (LANGUAGE-GROUPED LAZY TREE) ====================

  _stdKey(relPath) {
    return `${this.stdlibGroup}:${relPath}`;
  }

  async loadStdlib() {
    if (!this.rpc.connected || !this.elStdList) return;
    const query = (this.elStdSearch ? this.elStdSearch.value : '').trim();
    this.elStdList.innerHTML = '<div class="cat-empty">加载中...</div>';
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'stdlib_tree',
      group: this.stdlibGroup,
      dir: '',
      query
    }).catch(() => null);
    if (!r || !r.ok) {
      this.elStdList.innerHTML = `<div class="cat-empty">加载失败: ${window.DitUtils.escHtml((r && r.error) || '未连接')}</div>`;
      return;
    }
    this.stdlibLoaded = true;
    this.stdlibMode = r.mode || (query ? 'search' : 'tree');
    this.stdlibBaseTag = r.baseTag || 'lib';
    const items = Array.isArray(r.items) ? r.items : [];
    if (this.stdlibMode === 'search') {
      this.stdlibSearchItems = items;
      if (this.elStdSummary) this.elStdSummary.textContent = `匹配 ${items.length} 个文件`;
    } else {
      this.stdlibRootItems = items;
      const dirsN = items.filter((x) => x.isDir).length;
      const filesN = items.length - dirsN;
      if (this.elStdSummary) {
        this.elStdSummary.textContent = `${dirsN} 目录 · ${filesN} 文件`;
      }
    }
    this._renderStdlib();
  }

  async toggleStdlibDir(relPath) {
    if (this.stdlibExpanded.has(relPath)) {
      this.stdlibExpanded.delete(relPath);
      this._renderStdlib();
      return;
    }
    this.stdlibExpanded.add(relPath);
    if (!this.stdlibChildren.has(relPath)) {
      this.stdlibChildren.set(relPath, null); // loading sentinel
      this._renderStdlib();
      const r = await this.rpc.call('ide.runtime.call', {
        action: 'stdlib_tree',
        group: this.stdlibGroup,
        dir: relPath
      }).catch(() => null);
      this.stdlibChildren.set(relPath, (r && r.ok && Array.isArray(r.items)) ? r.items : []);
    }
    this._renderStdlib();
  }

  _collectVisibleStdlibFiles(items, out) {
    for (const it of items) {
      if (it.isDir) {
        if (this.stdlibExpanded.has(it.relPath)) {
          const ch = this.stdlibChildren.get(it.relPath);
          if (Array.isArray(ch)) this._collectVisibleStdlibFiles(ch, out);
        }
      } else {
        out.push(it);
      }
    }
  }

  _renderStdlibNodesHtml(items, depth, flatRegistry) {
    const esc = window.DitUtils.escHtml;
    let html = '';
    for (const it of items) {
      const pad = 8 + depth * 14;
      if (it.isDir) {
        const exp = this.stdlibExpanded.has(it.relPath);
        html += `<div class="cat-dir" style="padding-left:${pad}px" data-std-dir="${esc(it.relPath)}" title="${esc(this.stdlibBaseTag)}/${esc(it.relPath)}">
          <span class="cat-caret">${exp ? '▾' : '▸'}</span>
          <span>📁</span>
          <span class="cat-dir-name">${esc(it.name)}</span>
        </div>`;
        if (exp) {
          const ch = this.stdlibChildren.get(it.relPath);
          if (ch === null) {
            html += `<div class="cat-empty" style="padding:4px 0 4px ${pad + 18}px;text-align:left">加载中...</div>`;
          } else if (Array.isArray(ch) && ch.length) {
            html += this._renderStdlibNodesHtml(ch, depth + 1, flatRegistry);
          } else {
            html += `<div class="cat-empty" style="padding:4px 0 4px ${pad + 18}px;text-align:left">(空目录)</div>`;
          }
        }
      } else {
        const idx = flatRegistry.length;
        flatRegistry.push(it);
        const st = this.stdlibStatus.get(this._stdKey(it.relPath));
        const badge = st
          ? `<span class="cat-badge ${st.ok ? 'ok' : 'err'}">${esc(st.text)}</span>`
          : '';
        const dispName = window.DitUtils.formatDisplayFileName(it.relPath || it.name);
        const label = (this.stdlibMode === 'search')
          ? ((/^_\./.test(it.name || '')) ? dispName : (it.moduleName || it.relPath))
          : dispName;
        const sub = (this.stdlibMode === 'search') ? `${this.stdlibBaseTag}/${it.relPath}` : (it.moduleName && it.moduleName !== label && it.moduleName !== it.name ? it.moduleName : '');
        html += `<div class="cat-row" style="padding-left:${pad}px" data-std-idx="${idx}" title="${esc(this.stdlibBaseTag)}/${esc(it.relPath)} (${it.size} B)">
          <div class="cat-row-main">
            <span class="cat-name truncate">📄 ${esc(label)}</span>
            ${sub ? `<span class="cat-sub truncate">${esc(sub)}</span>` : ''}
          </div>
          ${badge}
          <div class="cat-acts">
            <button class="cat-btn" data-std-act="check" data-std-idx="${idx}" title="编译检查">✓</button>
            <button class="cat-btn" data-std-act="debug" data-std-idx="${idx}" title="查看并进入 REPL 调试">🐞</button>
          </div>
        </div>`;
      }
    }
    return html;
  }

  _renderStdlib() {
    if (!this.elStdList) return;
    const roots = (this.stdlibMode === 'search') ? this.stdlibSearchItems : this.stdlibRootItems;
    if (!roots.length) {
      this.elStdList.innerHTML = '<div class="cat-empty">无匹配文件</div>';
      return;
    }
    const flatFiles = [];
    this.elStdList.innerHTML = this._renderStdlibNodesHtml(roots, 0, flatFiles);

    this.elStdList.querySelectorAll('[data-std-dir]').forEach((dirEl) => {
      dirEl.addEventListener('click', () => this.toggleStdlibDir(dirEl.dataset.stdDir));
    });
    this.elStdList.querySelectorAll('.cat-row[data-std-idx]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.cat-acts')) return;
        const it = flatFiles[Number(row.dataset.stdIdx)];
        if (it) this.openStdlibItem(it, false);
      });
    });
    this.elStdList.querySelectorAll('[data-std-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const it = flatFiles[Number(btn.dataset.stdIdx)];
        if (!it) return;
        if (btn.dataset.stdAct === 'check') this.checkStdlibItem(it, true);
        if (btn.dataset.stdAct === 'debug') this.openStdlibItem(it, true);
      });
    });
  }

  async openStdlibItem(it, enterDebug) {
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'stdlib_read',
      group: it.group || this.stdlibGroup,
      relPath: it.relPath
    }).catch(() => null);
    if (!r || !r.ok) {
      if (this.hooks.onStatus) this.hooks.onStatus(`打开失败: ${(r && r.error) || it.relPath}`);
      return null;
    }
    const tabKey = `${r.baseTag || this.stdlibBaseTag}/${it.relPath}`;
    if (this.hooks.openBuffer) {
      this.hooks.openBuffer(tabKey, r.content || '', r.lang || it.lang || 'aardio', false);
    }
    if (enterDebug) {
      await this.checkStdlibItem(it, true, r.content);
      if (this.hooks.openDebugRepl) {
        const mod = it.moduleName || it.relPath;
        let importExpr;
        if (r.lang === 'lua' || r.lang === 'lua54' || r.lang === 'teal') {
          importExpr = `local m = require("${mod}"); print("loaded:", m)`;
        } else if (r.lang === 'php') {
          importExpr = `<?php require_once '${it.relPath}'; echo "loaded ${it.relPath}\\n";`;
        } else if (this.stdlibGroup === 'aardio') {
          importExpr = `import ${mod}; io.print("${mod} loaded:", type(${mod.split('.')[0]}))`;
        } else {
          importExpr = `io.print("shared.ide:", shared.ide)`;
        }
        this.hooks.openDebugRepl(r.lang || 'aardio', importExpr);
      }
    }
    return r;
  }

  async checkStdlibItem(it, showProblems, cachedContent) {
    let content = cachedContent;
    let lang = it.lang || 'aardio';
    if (content == null) {
      const r = await this.rpc.call('ide.runtime.call', {
        action: 'stdlib_read',
        group: it.group || this.stdlibGroup,
        relPath: it.relPath
      }).catch(() => null);
      if (!r || !r.ok) return false;
      content = r.content || '';
      lang = r.lang || lang;
    }
    const tabKey = `${this.stdlibBaseTag}/${it.relPath}`;
    const ck = await this.rpc.call('ide.check', {
      code: content,
      path: tabKey,
      lang
    }).catch(() => null);
    const diags = (ck && ck.diagnostics) || [];
    const ok = !!(ck && ck.ok);
    this.stdlibStatus.set(this._stdKey(it.relPath), {
      ok,
      count: diags.length,
      text: ok ? '✓' : `✗ ${diags.length}`
    });
    this._renderStdlib();
    if (showProblems && this.hooks.showDiagnostics) {
      this.hooks.showDiagnostics(tabKey, lang, content, diags, ok);
    }
    return ok;
  }

  async checkVisibleStdlib() {
    const files = [];
    if (this.stdlibMode === 'search') {
      files.push(...this.stdlibSearchItems);
    } else {
      this._collectVisibleStdlibFiles(this.stdlibRootItems, files);
    }
    if (!files.length) {
      if (this.hooks.onStatus) this.hooks.onStatus('请先展开至少一个目录后再执行自检');
      return;
    }
    const cap = Math.min(files.length, 60);
    let pass = 0, fail = 0;
    for (let i = 0; i < cap; i++) {
      const ok = await this.checkStdlibItem(files[i], false);
      if (ok) pass++; else fail++;
      if (this.elStdSummary) {
        this.elStdSummary.textContent = `自检 ${i + 1}/${cap} · ✓${pass}${fail ? ` ✗${fail}` : ''}`;
      }
    }
    if (this.hooks.onStatus) {
      this.hooks.onStatus(`已展开库文件编译检查完成: ✓ ${pass} 通过, ✗ ${fail} 失败`);
    }
  }

  // ==================== TEST CASES ====================

  async loadTests() {
    if (!this.rpc.connected || !this.elTestList) return;
    const query = (this.elTestSearch ? this.elTestSearch.value : '').trim();
    this.elTestList.innerHTML = '<div class="cat-empty">正在扫描测试用例...</div>';
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'tests_list',
      group: this.testsGroup,
      query,
      limit: 300
    }).catch(() => null);
    if (!r || !r.ok) {
      this.elTestList.innerHTML = `<div class="cat-empty">加载失败: ${window.DitUtils.escHtml((r && r.error) || '未连接')}</div>`;
      return;
    }
    this.testsLoaded = true;
    this.testsItems = Array.isArray(r.items) ? r.items : [];
    if (this.elTestSummary) {
      this.elTestSummary.textContent = `${this.testsItems.length} 项用例`;
    }
    this._renderTests();
  }

  _renderTests() {
    const esc = window.DitUtils.escHtml;
    if (!this.elTestList) return;
    if (!this.testsItems.length) {
      this.elTestList.innerHTML = '<div class="cat-empty">无匹配测试用例</div>';
      return;
    }
    this.elTestList.innerHTML = this.testsItems.map((it, idx) => {
      const st = this.testsStatus.get(it.relPath);
      const badge = st
        ? `<span class="cat-badge ${st.ok ? 'ok' : 'err'}">${esc(st.text)}</span>`
        : (it.isGui ? '<span class="cat-badge gui">GUI</span>' : '');
      return `<div class="cat-row" data-tst-idx="${idx}" title="${esc(it.relPath)} (${esc(it.lang)})">
        <div class="cat-row-main">
          <span class="cat-name truncate">${esc(it.name)}</span>
          <span class="cat-sub truncate">${esc(it.group)} · ${esc(it.lang)}</span>
        </div>
        ${badge}
        <div class="cat-acts">
          <button class="cat-btn" data-tst-act="check" data-tst-idx="${idx}" title="编译检查">✓</button>
          <button class="cat-btn run" data-tst-act="run" data-tst-idx="${idx}" title="${it.isGui ? '运行 Win32 窗体' : '运行测试'}">▶</button>
          <button class="cat-btn" data-tst-act="debug" data-tst-idx="${idx}" title="打开源代码并调试">🐞</button>
        </div>
      </div>`;
    }).join('');

    this.elTestList.querySelectorAll('.cat-row').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('.cat-acts')) return;
        const it = this.testsItems[Number(row.dataset.tstIdx)];
        if (it) this.openTestItem(it, false);
      });
    });
    this.elTestList.querySelectorAll('[data-tst-act]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const it = this.testsItems[Number(btn.dataset.tstIdx)];
        if (!it) return;
        const act = btn.dataset.tstAct;
        if (act === 'check') this.checkTestItem(it, true);
        if (act === 'run') this.runTestItem(it, true);
        if (act === 'debug') this.openTestItem(it, true);
      });
    });
  }

  async openTestItem(it, enterDebug) {
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'tests_read',
      relPath: it.relPath
    }).catch(() => null);
    if (!r || !r.ok) {
      if (this.hooks.onStatus) this.hooks.onStatus(`打开用例失败: ${(r && r.error) || it.relPath}`);
      return null;
    }
    if (this.hooks.openBuffer) {
      this.hooks.openBuffer(it.relPath, r.content || '', r.lang || it.lang || 'aardio', false);
    }
    if (enterDebug) {
      await this.checkTestItem(it, true, r.content);
      if (this.hooks.openDebugRepl) {
        let hint = 'io.print("ready to debug:", shared)';
        if (r.lang === 'lua' || r.lang === 'lua54' || r.lang === 'teal') hint = 'print("shared keys:", shared)';
        else if (r.lang === 'php') hint = '<?php echo json_encode(dit_shared());';
        else if (r.lang === 'js') hint = 'console.log("shared:", Object.keys(shared));';
        else if (r.lang === 'starlark') hint = 'print("ready")';
        this.hooks.openDebugRepl(r.lang || 'aardio', hint);
      }
    }
    return r;
  }

  async checkTestItem(it, showProblems, cachedContent) {
    let content = cachedContent;
    let lang = it.lang || 'aardio';
    if (content == null) {
      const r = await this.rpc.call('ide.runtime.call', {
        action: 'tests_read',
        relPath: it.relPath
      }).catch(() => null);
      if (!r || !r.ok) return false;
      content = r.content || '';
      lang = r.lang || lang;
    }
    const ck = await this.rpc.call('ide.check', {
      code: content,
      path: it.relPath,
      lang
    }).catch(() => null);
    const diags = (ck && ck.diagnostics) || [];
    const ok = !!(ck && ck.ok);
    this.testsStatus.set(it.relPath, {
      ok,
      text: ok ? '✓ 编译' : `✗ ${diags.length}`
    });
    this._renderTests();
    if (showProblems && this.hooks.showDiagnostics) {
      this.hooks.showDiagnostics(it.relPath, lang, content, diags, ok);
    }
    return ok;
  }

  async runTestItem(it, focusOutput) {
    if (it.isGui) {
      const r = await this.openTestItem(it, false);
      if (!r || !r.ok) return false;
      if (this.hooks.runGuiCode) {
        await this.hooks.runGuiCode(it.relPath, r.content || '');
      }
      this.testsStatus.set(it.relPath, { ok: true, text: 'GUI ▶' });
      this._renderTests();
      return true;
    }
    this.testsStatus.set(it.relPath, { ok: true, text: '...' });
    this._renderTests();
    const res = await this.rpc.call('ide.runtime.call', {
      action: 'tests_run',
      relPath: it.relPath,
      lang: it.lang
    }).catch(() => null);
    const ok = !!(res && res.ok);
    const ms = (res && res.elapsedMs != null) ? res.elapsedMs : 0;
    this.testsStatus.set(it.relPath, {
      ok,
      text: ok ? `✓ ${ms}ms` : '✗ FAIL'
    });
    this._renderTests();
    if (focusOutput && this.hooks.showOutput) {
      const hdr = `[测试 ${ok ? 'PASS' : 'FAIL'}] ${it.relPath} (${it.lang}, ${ms}ms)\n`;
      this.hooks.showOutput(hdr + ((res && (res.output || res.error)) || '(无输出)') + '\n');
    }
    return ok;
  }

  async checkAllTests() {
    if (!this.testsItems.length) return;
    let pass = 0, fail = 0;
    for (let i = 0; i < this.testsItems.length; i++) {
      const ok = await this.checkTestItem(this.testsItems[i], false);
      if (ok) pass++; else fail++;
      if (this.elTestSummary) {
        this.elTestSummary.textContent = `编译 ${i + 1}/${this.testsItems.length} · ✓${pass}${fail ? ` ✗${fail}` : ''}`;
      }
    }
    if (this.hooks.onStatus) {
      this.hooks.onStatus(`测试用例编译检查完成: ✓ ${pass} 通过, ✗ ${fail} 失败`);
    }
  }

  async runAllTests() {
    if (!this.testsItems.length) return;
    let pass = 0, fail = 0, skippedGui = 0;
    const logs = [];
    for (let i = 0; i < this.testsItems.length; i++) {
      const it = this.testsItems[i];
      if (it.isGui) {
        skippedGui++;
        continue;
      }
      const res = await this.rpc.call('ide.runtime.call', {
        action: 'tests_run',
        relPath: it.relPath,
        lang: it.lang
      }).catch(() => null);
      const ok = !!(res && res.ok);
      const ms = (res && res.elapsedMs != null) ? res.elapsedMs : 0;
      if (ok) pass++; else fail++;
      this.testsStatus.set(it.relPath, {
        ok,
        text: ok ? `✓ ${ms}ms` : '✗ FAIL'
      });
      logs.push(`${ok ? '✓' : '✗'} [${ms}ms] ${it.relPath}${ok ? '' : '\n  ' + ((res && (res.output || res.error)) || '').split('\n').slice(0, 3).join('\n  ')}`);
      this._renderTests();
      if (this.elTestSummary) {
        this.elTestSummary.textContent = `运行中 · ✓${pass} ✗${fail}${skippedGui ? ` (跳过${skippedGui} GUI)` : ''}`;
      }
    }
    if (this.hooks.showOutput) {
      this.hooks.showOutput(`[批量测试完成] 通过 ${pass} / 失败 ${fail}${skippedGui ? ` / 跳过交互 GUI ${skippedGui}` : ''}\n${logs.join('\n')}\n`);
    }
  }
}

window.DitCatalogDrawer = DitCatalogDrawer;
