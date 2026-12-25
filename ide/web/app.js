'use strict';

(async function main() {
  const { escHtml, pathToUri, inferLang, formatDisplayFileName, fileLangTag, debounce } = window.DitUtils;
  const rpc = new window.DitRpcClient();

  // Unified tab store: key -> code doc ({ kind:'code', path, uri, lang, ... }) OR doc viewer ({ kind:'doc', docId, title, markdown })
  const tabs = new Map();
  // Per-project isolated workspace tab lists: projectId (or '__scratch__') -> { keys: string[], activeKey: string | null }
  const projectSpaces = new Map();
  let activeProjectId = '';
  let activeProjectDir = '';
  let activeKey = null;
  let replSessionId = null;
  let replProjectId = '';
  let designerMode = false;

  const docTabsEl = document.getElementById('docTabs');
  const langSelect = document.getElementById('langSelect');
  const langAutoBadge = document.getElementById('langAutoBadge');
  const outputLog = document.getElementById('outputLog');
  const wsLog = document.getElementById('wsLog');
  const replLog = document.getElementById('replLog');
  const statusBarEl = document.getElementById('statusbar');
  const statusLeft = document.getElementById('statusLeft');
  const statusRight = document.getElementById('statusRight');
  const statusToastEl = document.getElementById('statusToast');
  const statusToastIcon = document.getElementById('statusToastIcon');
  const statusToastMsg = document.getElementById('statusToastMsg');
  const statusToastClose = document.getElementById('statusToastClose');
  let _statusToastTimer = null;

  const ERROR_MSG_RE = /(失败|错误|出错|无法|无效|不存在|未授权|越界|拒绝|异常|报错|Error|FAIL)/i;
  const WARN_MSG_RE = /(警告|未打开项目|请先|不能为空|取消)/i;

  function applyStatusVisual(text, forcedLevel) {
    const msg = String(text || '').trim();
    const level = forcedLevel || (ERROR_MSG_RE.test(msg) ? 'error' : (WARN_MSG_RE.test(msg) ? 'warn' : 'info'));
    if (statusBarEl) {
      statusBarEl.classList.remove('is-error', 'is-warn');
      if (level === 'error') {
        void statusBarEl.offsetWidth;
        statusBarEl.classList.add('is-error');
      } else if (level === 'warn') {
        statusBarEl.classList.add('is-warn');
      }
    }
    if (statusToastEl && statusToastMsg) {
      if (_statusToastTimer) { clearTimeout(_statusToastTimer); _statusToastTimer = null; }
      if (level === 'error' || level === 'warn') {
        statusToastMsg.textContent = msg;
        statusToastEl.classList.toggle('is-warn', level === 'warn');
        if (statusToastIcon) statusToastIcon.textContent = level === 'warn' ? '▲' : '⚠';
        statusToastEl.classList.remove('hidden');
        _statusToastTimer = setTimeout(() => {
          statusToastEl.classList.add('hidden');
          if (statusBarEl) statusBarEl.classList.remove('is-error', 'is-warn');
        }, level === 'error' ? 8000 : 4500);
      } else {
        statusToastEl.classList.add('hidden');
      }
    }
  }
  if (statusToastClose && statusToastEl) {
    statusToastClose.addEventListener('click', () => {
      statusToastEl.classList.add('hidden');
      if (statusBarEl) statusBarEl.classList.remove('is-error', 'is-warn');
    });
  }
  if (statusLeft && typeof MutationObserver !== 'undefined') {
    new MutationObserver(() => applyStatusVisual(statusLeft.textContent)).observe(statusLeft, {
      childList: true, characterData: true, subtree: true
    });
  }
  window.DitSetStatus = (msg, level) => {
    if (statusLeft) statusLeft.textContent = String(msg || '');
    applyStatusVisual(msg, level);
  };
  const lspBadge = document.getElementById('lspBadge');
  const archSwitchEl = document.getElementById('archSwitch');
  const btnArchX64 = document.getElementById('btnArchX64');
  const btnArchX86 = document.getElementById('btnArchX86');
  const bottomPane = document.getElementById('bottomPane');
  const sideDrawer = document.getElementById('sideDrawer');
  const drawerTitle = document.getElementById('drawerTitle');

  // Starter templates for new projects — canonical default entry names (`main.<ext>`) across all languages!
  const TEMPLATES = {
    win_gui: (name) => ({
      path: 'main.aardio',
      lang: 'aardio',
      code: [
        'import win.ui;',
        '/*DSG{{*/',
        `var winform = win.form(text="${name} - DIT Studio";right=440;bottom=240;)`,
        'winform.add(',
        'lblTitle={cls="static";text="输入名称后点击按钮体验原生 Win32 交互:";left=24;top=22;right=380;bottom=44;};',
        'editName={cls="edit";text="DIT Studio";left=24;top=54;right=280;bottom=82;};',
        'btnHello={cls="button";text="打个招呼";left=292;top=52;right=408;bottom=84;};',
        'lblOut={cls="static";text="就绪：按 F5 运行即可弹出真实桌面窗口";left=24;top=108;right=408;bottom=136;};',
        ')',
        '/*}}*/',
        '',
        'var greet = function(who) {',
        '\treturn "Hello, " ++ who ++ "!";',
        '}',
        '',
        'winform.btnHello.oncommand = function() {',
        '\tvar msg = greet(winform.editName.text);',
        '\twinform.lblOut.text = msg;',
        '\twin.msgbox(msg, "DIT Studio");',
        '}',
        '',
        'winform.show();',
        'win.loopMessage();',
        ''
      ].join('\n')
    }),
    win_gui_lua: (name) => ({
      files: [
        {
          path: 'logic.lua',
          lang: 'lua',
          code: [
            '-- @lang lua',
            `-- Project: ${name} — Lua 5.5 业务模块（与 aardio Win32 窗体共享同一个 RtProject VM 与 shared 表）`,
            'shared.clicks = 0',
            'function shared.calcFromLua(inputText)',
            '  shared.clicks = (shared.clicks or 0) + 1',
            '  local n = tonumber(inputText) or 10',
            '  local sum = 0',
            '  for i = 1, n do sum = sum + i end',
            '  return string.format("Lua 5.5 计算 1..%d = %d（第 %d 次同 VM 零拷贝互调）", n, sum, shared.clicks)',
            'end',
            ''
          ].join('\n')
        },
        {
          path: 'main.aardio',
          lang: 'aardio',
          code: [
            'import win.ui;',
            '/*DSG{{*/',
            `var winform = win.form(text="${name} — Win32 + Lua 5.5 同 VM 协同";right=460;bottom=240;)`,
            'winform.add(',
            'lblTip={cls="static";text="输入正整数 N，点击按钮直接调用同项目 Lua 5.5 函数 (shared):";left=20;top=20;right=430;bottom=42;};',
            'editN={cls="edit";text="100";left=20;top=52;right=260;bottom=80;};',
            'btnCalc={cls="button";text="调用 Lua 5.5 计算";left=276;top=50;right=436;bottom=82;};',
            'lblResult={cls="static";text="就绪：aardio 窗体与 Lua 5.5 共享同一个 RtProject VM";left=20;top=104;right=436;bottom=148;};',
            ')',
            '/*}}*/',
            '',
            'winform.btnCalc.oncommand = function() {',
            '\t// 同项目 Lua 5.5 已自动预加载进同一个 RtProject VM，零拷贝直调 shared.calcFromLua',
            '\tvar msg = shared.calcFromLua(winform.editN.text);',
            '\twinform.lblResult.text = msg;',
            '}',
            '',
            'winform.show();',
            'win.loopMessage();',
            ''
          ].join('\n')
        }
      ]
    }),
    aardio_jit: (name) => ({
      path: 'main.aardio',
      lang: 'aardio',
      code: [
        '// @lang aardio',
        `// Project: ${name} — aardio Tier B x64 Loop JIT 性能测试`,
        'var t0 = time.tick();',
        'var sum = 0;',
        'for(i = 1; 5000000; 1) { sum = sum + i; }',
        'var ms1 = time.tick() - t0;',
        '',
        'var t1 = time.tick();',
        'var pi = 0.0; var sign = 1.0;',
        'for(i = 0; 1999999; 1) { pi = pi + sign / (2.0 * i + 1.0); sign = -sign; }',
        'var ms2 = time.tick() - t1;',
        '',
        'shared.lastSum = sum;',
        'io.print("[aardio-jit JIT 基准]");',
        'io.print("  1. 整数累加 (500万) :", ms1, "ms, sum =", sum);',
        'io.print("  2. 浮点 π 逼近 (200万):", ms2, "ms, pi =", string.format("%.6f", pi * 4.0));',
        'return sum;',
        ''
      ].join('\n')
    }),
    lua_script: (name) => ({
      path: 'main.lua',
      lang: 'lua',
      code: [
        '-- @lang lua',
        `-- Project: ${name} — Lua 5.5 Tier B x64 Loop JIT 性能测试`,
        `shared.project = "${name}"`,
        'local t0 = os.clock()',
        'local sum = 0',
        'for i = 1, 5000000 do sum = sum + i end',
        'local ms1 = (os.clock() - t0) * 1000.0',
        '',
        'local t1 = os.clock()',
        'local pi, sign = 0.0, 1.0',
        'for i = 0, 1999999 do pi = pi + sign / (2.0 * i + 1.0); sign = -sign end',
        'local ms2 = (os.clock() - t1) * 1000.0',
        '',
        'shared.total = sum',
        'print("[Lua 5.5 JIT 基准]")',
        'print(string.format("  1. 整数累加 (500万) : %.2f ms (sum=%d)", ms1, sum))',
        'print(string.format("  2. 浮点 π 逼近 (200万): %.2f ms (pi=%.6f)", ms2, pi * 4.0))',
        'return sum',
        ''
      ].join('\n')
    }),
    teal_script: (name) => ({
      path: 'main.tl',
      lang: 'teal',
      code: [
        '-- @lang teal',
        `-- Project: ${name} — Teal 静态类型 + Tier B x64 Loop JIT 性能测试`,
        'local function sum_to(n: integer): integer',
        '  local acc: integer = 0',
        '  for i = 1, n do acc = acc + i end',
        '  return acc',
        'end',
        '',
        'local function sieve(n: integer): integer',
        '  local comp: {integer:boolean} = {}',
        '  local cnt: integer = 0',
        '  for i = 2, n do',
        '    if not comp[i] then',
        '      cnt = cnt + 1',
        '      local j: integer = i * i',
        '      while j <= n do comp[j] = true; j = j + i end',
        '    end',
        '  end',
        '  return cnt',
        'end',
        '',
        'local t0: number = os.clock()',
        'local r1: integer = sum_to(5000000)',
        'local ms1: number = (os.clock() - t0) * 1000.0',
        'local t1: number = os.clock()',
        'local r2: integer = sieve(50000)',
        'local ms2: number = (os.clock() - t1) * 1000.0',
        'print("[Teal JIT 基准]")',
        'print(string.format("  1. 整数累加 (500万) : %.2f ms (sum=%d)", ms1, r1))',
        'print(string.format("  2. 埃氏素数筛 (5万) : %.2f ms (primes=%d)", ms2, r2))',
        'return r1',
        ''
      ].join('\n')
    }),
    starlark_script: (name) => ({
      path: 'main.star',
      lang: 'starlark',
      code: [
        `# Project: ${name} — Starlark 性能与列表推导基准测试`,
        'def sum_loop(n):',
        '    acc = 0',
        '    for i in range(1, n + 1):',
        '        acc += i',
        '    return acc',
        '',
        'def count_primes(limit):',
        '    sieve = [True] * (limit + 1)',
        '    cnt = 0',
        '    for i in range(2, limit + 1):',
        '        if sieve[i]:',
        '            cnt += 1',
        '            j = i * i',
        '            for k in range(j, limit + 1, i):',
        '                sieve[k] = False',
        '    return cnt',
        '',
        'r1 = sum_loop(100000)',
        'r2 = count_primes(10000)',
        'print("[Starlark 性能基准]")',
        'print("  1. 整数累加 (10万) :", r1)',
        'print("  2. 埃氏素数筛 (1万):", r2)',
        ''
      ].join('\n')
    }),
    js_script: (name) => ({
      path: 'main.js',
      lang: 'js',
      code: [
        `// Project: ${name} — DIT JS 性能基准测试`,
        'const t0 = Date.now();',
        'let sum = 0;',
        'for (let i = 1; i <= 500000; i++) sum += i;',
        'const ms1 = Date.now() - t0;',
        '',
        'const t1 = Date.now();',
        'const limit = 20000;',
        'const comp = new Array(limit + 1);',
        'let primes = 0;',
        'for (let i = 2; i <= limit; i++) {',
        '  if (!comp[i]) {',
        '    primes++;',
        '    for (let j = i * i; j <= limit; j += i) comp[j] = true;',
        '  }',
        '}',
        'const ms2 = Date.now() - t1;',
        'console.log("[DIT JS 性能基准]");',
        'console.log("  1. 整数累加 (50万) :", ms1 + " ms, sum =", sum);',
        'console.log("  2. 埃氏素数筛 (2万):", ms2 + " ms, primes =", primes);',
        ''
      ].join('\n')
    }),
    polyglot_bundle: (name) => ({
      files: [
        {
          path: 'worker.lua',
          lang: 'lua',
          code: [
            '-- @lang lua',
            `-- 跨语言预加载模块：打包时勾选为 --preload，在同一个 RtProject VM 中先于入口执行`,
            'function shared.formatReport(cfgText)',
            '  return "[Lua 5.5] 已读取内嵌配置 (" .. tostring(#cfgText) .. " 字节): " .. cfgText',
            'end',
            ''
          ].join('\n')
        },
        {
          path: 'config.json',
          lang: 'js',
          code: JSON.stringify({ app: name, version: '1.0.0', mode: 'DITPK01-standalone' }, null, 2) + '\n'
        },
        {
          path: 'main.aardio',
          lang: 'aardio',
          code: [
            `// Project: ${name} — 多语言混合 + 内嵌资源 / DLL 单 EXE 打包模板`,
            '// 打包提示：点击顶部「📦 打包」，勾选 worker.lua 为预加载 (--preload)，勾选 config.json / *.dll 为内嵌资源 (--asset)',
            'var cfg = (bundle && bundle.exists("config.json")) ? bundle.read("config.json") : "{\"mode\":\"dev\"}";',
            'io.print("App:", bundle ? bundle.info().name : "dev");',
            'if(shared.formatReport){',
            '\tio.print(shared.formatReport(cfg));',
            '} else {',
            '\tio.print("配置内容:", cfg);',
            '}',
            '// 若打包了原生 DLL（--asset mylib.dll），单 EXE 运行时可直接加载：',
            '// var dll = raw.loadDll("mylib.dll", "cdecl");       // 自动回退读取 EXE 内嵌 DLL',
            '// 或 var dll = bundle.loadDll("mylib.dll", "cdecl"); // 跨语言通用 FFI 加载',
            ''
          ].join('\n')
        }
      ]
    }),
    php_script: (name) => ({
      path: 'main.php',
      lang: 'php',
      code: [
        '<?php',
        `// Project: ${name} — PHP 8 Tier B x64 Loop JIT 性能测试`,
        '$t0 = microtime(true);',
        '$sum = 0;',
        'for ($i = 1; $i <= 5000000; $i++) {',
        '    $sum += $i;',
        '}',
        '$ms1 = round((microtime(true) - $t0) * 1000, 2);',
        '',
        '$t1 = microtime(true);',
        '$n = 50000; $comp = []; $cnt = 0;',
        'for ($i = 2; $i <= $n; $i++) {',
        '    if (empty($comp[$i])) {',
        '        $cnt++;',
        '        for ($j = $i * $i; $j <= $n; $j += $i) $comp[$j] = true;',
        '    }',
        '}',
        '$ms2 = round((microtime(true) - $t1) * 1000, 2);',
        '$s = dit_shared();',
        `$s["phpProject"] = "${name}";`,
        '$s["phpSum"] = $sum;',
        'echo "[PHP 8 JIT 基准]\\n";',
        'echo "  1. 整数累加 (500万) : {$ms1} ms (sum={$sum})\\n";',
        'echo "  2. 埃氏素数筛 (5万) : {$ms2} ms (primes={$cnt})\\n";',
        ''
      ].join('\n')
    }),
    blank: (name) => ({
      path: 'main.aardio',
      lang: 'aardio',
      code: [
        `// Project: ${name} — aardio 性能测试`,
        'var t0 = time.tick();',
        'var sum = 0;',
        'for(i = 1; 5000000; 1) { sum = sum + i; }',
        'io.print("[aardio 基准] 整数累加 (500万):", time.tick() - t0, "ms, sum =", sum);',
        ''
      ].join('\n')
    })
  };

  function getSpace(pid) {
    const id = pid || '__scratch__';
    if (!projectSpaces.has(id)) projectSpaces.set(id, { keys: [], activeKey: null });
    return projectSpaces.get(id);
  }

  function getActiveTab() {
    return activeKey ? tabs.get(activeKey) : null;
  }

  function getActiveCodeDoc() {
    const cur = getActiveTab();
    if (cur && cur.kind === 'code') return cur;
    const sp = getSpace(activeProjectId);
    for (const k of sp.keys) {
      const t = tabs.get(k);
      if (t && t.kind === 'code') return t;
    }
    return null;
  }

  function bindTabToProject(pid, key) {
    const sp = getSpace(pid);
    if (!sp.keys.includes(key)) sp.keys.push(key);
    sp.activeKey = key;
  }

  // Single canonical LSP didChange notifier (zero copy-paste)
  function notifyLspChange(doc) {
    if (!doc || doc.kind !== 'code' || !rpc.connected) return;
    rpc.notify('textDocument/didChange', {
      textDocument: { uri: doc.uri, version: ++doc.version },
      contentChanges: [{ text: doc.text }]
    }, 'lsp');
  }

  function reopenLspDoc(doc) {
    if (!doc || doc.kind !== 'code' || !rpc.connected) return;
    rpc.notify('textDocument/didClose', { textDocument: { uri: doc.uri } }, 'lsp');
    rpc.notify('textDocument/didOpen', {
      textDocument: { uri: doc.uri, languageId: doc.lang, version: ++doc.version, text: doc.text }
    }, 'lsp');
  }

  function logWs(msg) {
    wsLog.textContent += `[${new Date().toLocaleTimeString()}] ${msg}\n`;
    wsLog.scrollTop = wsLog.scrollHeight;
  }

  // Append-only console output (never overwrites previous run/build/exit logs!)
  function appendOutput(text, withTs) {
    if (!outputLog || text == null) return;
    const raw = String(text);
    if (!raw) return;
    const prefix = withTs ? `[${new Date().toLocaleTimeString()}] ` : '';
    const line = raw.endsWith('\n') ? `${prefix}${raw}` : `${prefix}${raw}\n`;
    let next = outputLog.textContent + line;
    if (next.length > 120000) next = next.slice(next.length - 100000);
    outputLog.textContent = next;
    outputLog.scrollTop = outputLog.scrollHeight;
  }

  const btnClearOut = document.getElementById('btnClearOutput');
  if (btnClearOut) {
    btnClearOut.addEventListener('click', () => {
      if (outputLog) outputLog.textContent = '';
    });
  }

  // i18n
  if (window.ditI18n) {
    window.ditI18n.applyDom();
    const btnLoc = document.getElementById('btnUiLocale');
    if (btnLoc) {
      btnLoc.addEventListener('click', () => {
        window.ditI18n.toggle();
        if (typeof settingsStore !== 'undefined' && settingsStore) {
          settingsStore.set('locale', window.ditI18n.getLocale());
        }
      });
    }
  }

  // Layout switcher (split | ai | code)
  function setWorkspaceView(view) {
    document.body.classList.remove('layout-ai', 'layout-split', 'layout-code');
    document.body.classList.add(`layout-${view}`);
    document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  }
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.addEventListener('click', () => setWorkspaceView(b.dataset.view));
  });

  // Far-Right Collapsible Drawer
  let activeDrawerTab = null;
  const splitDrawer = document.getElementById('splitDrawer');
  const splitBottom = document.getElementById('splitBottom');

  function toggleSideDrawer(tab) {
    if (!tab || (activeDrawerTab === tab && !sideDrawer.classList.contains('collapsed'))) {
      sideDrawer.classList.add('collapsed');
      if (splitDrawer) splitDrawer.classList.add('collapsed');
      activeDrawerTab = null;
      document.querySelectorAll('.rail-btn[data-drawer]').forEach((b) => b.classList.remove('active'));
      return;
    }
    activeDrawerTab = tab;
    sideDrawer.classList.remove('collapsed');
    if (splitDrawer) splitDrawer.classList.remove('collapsed');
    document.querySelectorAll('.rail-btn[data-drawer]').forEach((b) => b.classList.toggle('active', b.dataset.drawer === tab));
    document.querySelectorAll('#sideDrawer .pane-body').forEach((p) => p.classList.toggle('active', p.id === `drawer-${tab}`));
    const titles = {
      explorer: '项目文件', search: '全局搜索', debug: '断点调试', git: 'Git 版本控制',
      stdlib: '标准库', tests: '测试用例', plugins: 'Agent 插件', history: '历史记录', outline: '符号大纲', docs: 'L1 文档'
    };
    if (drawerTitle) drawerTitle.textContent = titles[tab] || tab;
    if (typeof catalogDrawer !== 'undefined' && catalogDrawer) catalogDrawer.onOpenTab(tab);
    if (tab === 'plugins' && typeof agentHarness !== 'undefined' && agentHarness) agentHarness.syncRemote(true);
    if (tab === 'history' && typeof historyMgr !== 'undefined' && historyMgr) historyMgr.render();
    if (tab === 'search' && typeof projSearch !== 'undefined' && projSearch) projSearch.focus();
    if (tab === 'debug' && typeof debuggerUi !== 'undefined' && debuggerUi) debuggerUi.renderPanel();
    if (tab === 'git' && typeof gitPanel !== 'undefined' && gitPanel) gitPanel.refresh();
  }
  document.querySelectorAll('.rail-btn[data-drawer]').forEach((b) => {
    b.addEventListener('click', () => toggleSideDrawer(b.dataset.drawer));
  });
  document.getElementById('btnCloseDrawer').addEventListener('click', () => toggleSideDrawer(null));

  // Bottom console collapse toggle & tabs
  const btnToggleBottom = document.getElementById('btnToggleBottom');
  btnToggleBottom.addEventListener('click', () => {
    const col = bottomPane.classList.toggle('collapsed');
    if (splitBottom) splitBottom.classList.toggle('collapsed', col);
    btnToggleBottom.textContent = col ? '▴' : '▾';
  });

  function switchBottomTab(tab) {
    bottomPane.classList.remove('collapsed');
    if (splitBottom) splitBottom.classList.remove('collapsed');
    btnToggleBottom.textContent = '▾';
    document.querySelectorAll('.ptab[data-pane="bottom"]').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('#bottomPane .pane-body').forEach((p) => p.classList.toggle('active', p.id === `bottom-${tab}`));
  }
  document.querySelectorAll('.ptab').forEach((btn) => {
    btn.addEventListener('click', () => switchBottomTab(btn.dataset.tab));
  });

  // Drag Splitters: Left AI <-> Right Code, Code <-> Bottom Console, Work <-> Far-Right Drawer
  const workbenchEl = document.getElementById('workbench');
  const workColEl = document.getElementById('workCol');
  window.DitUtils.bindSplitter({
    handle: document.getElementById('splitMain'),
    target: document.getElementById('aiCol'),
    axis: 'x',
    min: 280,
    max: () => Math.max(320, workbenchEl.clientWidth - 360),
    defaultCss: '42%',
    storageKey: 'dit.layout.aiWidth'
  });
  window.DitUtils.bindSplitter({
    handle: splitBottom,
    target: bottomPane,
    axis: 'y',
    invert: true,
    min: 80,
    max: () => Math.max(160, Math.floor(workColEl.clientHeight * 0.65)),
    defaultCss: '180px',
    storageKey: 'dit.layout.bottomHeight'
  });
  window.DitUtils.bindSplitter({
    handle: splitDrawer,
    target: sideDrawer,
    axis: 'x',
    invert: true,
    min: 180,
    max: 480,
    defaultCss: '250px',
    storageKey: 'dit.layout.drawerWidth'
  });

  // Stage view switcher (code | doc | designer)
  function showStage(mode) {
    designerMode = (mode === 'designer');
    document.getElementById('btnDesigner').classList.toggle('active', designerMode);
    document.getElementById('codeView').classList.toggle('active', mode === 'code');
    document.getElementById('docView').classList.toggle('active', mode === 'doc');
    document.getElementById('designerView').classList.toggle('active', mode === 'designer');
  }

  function updateLangPill(doc) {
    if (!langAutoBadge || !doc) return;
    const isManual = !!doc.langManual;
    langAutoBadge.classList.toggle('manual', isManual);
    langAutoBadge.title = isManual
      ? `手动语言 (${doc.lang}) — 点击恢复自动识别`
      : `自动识别: ${doc.lang} (${doc.langReason || 'auto'}, ${doc.langConfidence || 90}%)`;
  }

  async function detectAndApplyLang(doc, forceAuto) {
    if (!doc || doc.kind !== 'code') return;
    if (doc.langManual && !forceAuto) { updateLangPill(doc); return; }
    try {
      const det = await rpc.call('ide.detectLang', { path: doc.path, code: doc.text });
      if (det && det.ok && det.lang) {
        const prev = doc.lang;
        doc.lang = det.lang;
        doc.langReason = det.reason || 'auto';
        doc.langConfidence = det.confidence || 90;
        doc.langManual = false;
        if (doc.path === activeKey) {
          langSelect.value = doc.lang;
          updateLangPill(doc);
          editor.renderHighlight();
          ai.updateContextBadge(doc.path, doc.lang);
        }
        if (prev && prev !== doc.lang) reopenLspDoc(doc);
      }
    } catch (_) {}
  }

  function renderTabs() {
    const sp = getSpace(activeProjectId);
    docTabsEl.innerHTML = '';
    for (const key of sp.keys) {
      const item = tabs.get(key);
      if (!item) continue;
      const el = document.createElement('div');
      el.className = `dtab${key === activeKey ? ' active' : ''}${item.kind === 'doc' ? ' is-doc' : ''}`;
      const label = item.kind === 'doc' ? `📖 ${item.title}` : formatDisplayFileName(item.path, item.savedFullPath);
      el.title = item.kind === 'doc' ? item.docId : (item.savedFullPath || item.path);
      const memTag = item.isScratch ? '<span class="mem-badge" title="未保存的内存临时文件，可直接按 F5 运行，切换解析器自动更新后缀">内存</span>' : '';
      el.innerHTML = `<span>${escHtml(label)}</span>${memTag}${item.dirty ? '<span class="dirty"></span>' : ''}<span class="x">×</span>`;
      el.addEventListener('click', (e) => {
        if (e.target.classList.contains('x')) {
          closeTab(key);
          return;
        }
        switchTab(key);
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        showTabContextMenu(e.clientX, e.clientY, key);
      });
      docTabsEl.appendChild(el);
    }
    const wel = document.getElementById('editorWelcome');
    if (wel) wel.classList.toggle('hidden', !!activeKey && tabs.has(activeKey));
  }

  function closeTabContextMenu() {
    if (window.DitUtils && window.DitUtils.closeContextMenu) window.DitUtils.closeContextMenu();
  }
  function showTabContextMenu(x, y, targetKey) {
    const item = tabs.get(targetKey);
    const copyPath = (item && (item.savedFullPath || item.path)) || '';
    window.DitUtils.showContextMenu(x, y, [
      { label: '💾 保存当前文件', shortcut: 'Ctrl+S', fn: () => { switchTab(targetKey); saveActive(); } },
      { label: '💾 全部保存', shortcut: 'Ctrl+Shift+S', fn: () => saveAll() },
      { label: '📋 复制文件路径', disabled: !copyPath, fn: () => window.DitUtils.clipboardCopy(copyPath) },
      { sep: true },
      { label: '关闭当前标签', fn: () => closeTab(targetKey) },
      { label: '关闭其他标签', fn: () => closeOtherTabs(targetKey) },
      { label: '关闭全部标签', fn: () => closeAllTabs() }
    ]);
  }

  function closeOtherTabs(keepKey) {
    const sp = getSpace(activeProjectId);
    for (const k of [...sp.keys]) {
      if (k !== keepKey) closeTab(k);
    }
    if (tabs.has(keepKey)) switchTab(keepKey);
  }

  function closeAllTabs() {
    const sp = getSpace(activeProjectId);
    for (const k of [...sp.keys]) closeTab(k);
  }

  function closeTab(key, force) {
    const closingItem = tabs.get(key);
    if (!force && closingItem && closingItem.kind === 'code' && closingItem.dirty) {
      if (!window.confirm(`文件 "${closingItem.path}" 有未保存的修改，确定放弃修改并关闭吗？`)) {
        return;
      }
    }
    const sp = getSpace(activeProjectId);
    sp.keys = sp.keys.filter((k) => k !== key);
    const stillUsed = Array.from(projectSpaces.values()).some((s) => s.keys.includes(key));
    if (!stillUsed) {
      const item = tabs.get(key);
      if (item && item.kind === 'code' && rpc.connected) {
        rpc.notify('textDocument/didClose', { textDocument: { uri: item.uri } }, 'lsp');
      }
      tabs.delete(key);
    }
    if (activeKey === key) {
      const next = sp.keys[sp.keys.length - 1] || null;
      if (next) switchTab(next);
      else {
        activeKey = null;
        sp.activeKey = null;
        editor.setValue('', []);
        showStage('code');
        renderTabs();
      }
    } else {
      renderTabs();
    }
    if (typeof splitEditor !== 'undefined' && splitEditor) {
      splitEditor.refreshDocList();
      splitEditor.syncFromDoc();
    }
  }

  function renderProblems() {
    const doc = getActiveCodeDoc();
    const diags = (doc && doc.diagnostics) || [];
    const pill = document.getElementById('probCount');
    pill.textContent = String(diags.length);
    pill.className = `pill${diags.length ? ' err' : ''}`;
    lspBadge.textContent = diags.length ? `LSP · ${diags.length} Err` : 'LSP ✓';
    lspBadge.className = `sb-btn ${diags.length ? 'err' : 'ok'}`;

    const list = document.getElementById('problemsList');
    list.innerHTML = '';
    for (const d of diags) {
      const row = document.createElement('div');
      row.className = 'tree-row';
      const ln = (d && d.range && d.range.start) ? (d.range.start.line + 1) : (Number(d && d.line) || 1);
      row.innerHTML = `<span class="kind" style="color:#ff6b6b">L${ln}</span><span style="flex:1">[${escHtml(d.code || 'ERR')}] ${escHtml(d.message)}</span><button class="mini-btn accent">✦ 修复</button>`;
      row.querySelector('button').addEventListener('click', (ev) => {
        ev.stopPropagation();
        ai.send(`@error 修复第 ${ln} 行 [${d.code || 'ERR'}]: ${d.message}`);
      });
      row.addEventListener('click', () => {
        if (doc) switchTab(doc.path);
        editor.jumpToLine(ln);
      });
      list.appendChild(row);
    }
  }

  async function refreshOutline() {
    const doc = getActiveCodeDoc();
    const list = document.getElementById('outlineList');
    list.innerHTML = '';
    if (!doc || !rpc.connected) return;
    const syms = await rpc.call('textDocument/documentSymbol', { textDocument: { uri: doc.uri } }, 'lsp').catch(() => []);
    const kindName = { 12: 'func', 5: 'class', 3: 'ns', 2: 'import', 8: 'ctrl', 13: 'var' };
    for (const s of (syms || [])) {
      const row = document.createElement('div');
      row.className = 'tree-row';
      const ln = s.range.start.line + 1;
      row.innerHTML = `<span class="kind">${escHtml(kindName[s.kind] || 'sym')}</span><span>${escHtml(s.name)}</span><span class="muted" style="margin-left:auto">:${ln}</span>`;
      row.addEventListener('click', () => {
        switchTab(doc.path);
        editor.jumpToLine(ln);
      });
      list.appendChild(row);
    }
  }

  function resolveRelativeDocId(baseDocId, href) {
    const clean = String(href || '').split('#')[0].trim();
    if (!clean) return baseDocId;
    if (!baseDocId || !clean.startsWith('.')) return clean.replace(/^\/+/, '');
    const parts = baseDocId.split('/');
    parts.pop();
    for (const seg of clean.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') parts.pop();
      else parts.push(seg);
    }
    return parts.join('/');
  }

  /** Open an L1 Markdown reference doc inside the MAIN editor stage (Fixes Screenshot B!). */
  async function openDocTab(docId, sectionHint) {
    if (!docId || !rpc.connected) return;
    const normId = String(docId).replace(/\\/g, '/').replace(/^\/+/, '');
    const key = `doc:${normId}`;
    const rd = await rpc.call('ide.doc.read', { docId: normId, section: sectionHint || undefined, maxLines: 400 }).catch(() => null);
    let md = (rd && rd.content) || '';
    if (!md) {
      // Fallback: full doc without section filter
      const rd2 = await rpc.call('ide.doc.read', { docId: normId, maxLines: 400 }).catch(() => null);
      md = (rd2 && rd2.content) || (rd && rd.error) || `未能读取文档：${normId}`;
    }
    const title = normId.split('/').pop();
    tabs.set(key, { kind: 'doc', docId: normId, title, markdown: md });
    bindTabToProject(activeProjectId, key);
    if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
    switchTab(key);
  }

  function switchTab(key) {
    const item = tabs.get(key);
    if (!item) return;
    activeKey = key;
    bindTabToProject(activeProjectId, key);

    if (item.kind === 'doc') {
      document.getElementById('docViewPath').textContent = `📖 ${item.docId}`;
      const bodyEl = document.getElementById('docViewBody');
      window.DitMarkdown.renderInto(bodyEl, item.markdown, { showApply: false }, {
        onOpenDocLink: (href) => {
          const targetId = resolveRelativeDocId(item.docId, href);
          openDocTab(targetId);
        }
      });
      bodyEl.scrollTop = 0;
      showStage('doc');
      renderTabs();
      statusLeft.textContent = `L1 文档: ${item.docId}`;
      return;
    }

    // Code tab
    langSelect.value = item.lang;
    updateLangPill(item);
    editor.setValue(item.text, item.diagnostics);
    ai.updateContextBadge(item.path, item.lang);
    showStage(designerMode ? 'designer' : 'code');
    renderTabs();
    renderProblems();
    refreshOutline();
    if (designerMode) designer.refresh();
    statusLeft.textContent = activeProjectId ? `[${activeProjectId}] ${item.path} (${item.lang})` : `${item.path} (${item.lang})`;
  }

  function openCodeBuffer(path, code, langHint, dirty, opts) {
    const existing = tabs.get(path);
    const isScratch = !!(opts && opts.isScratch);
    const savedFullPath = (opts && opts.savedFullPath) || '';
    const doc = existing && existing.kind === 'code' ? existing : {
      kind: 'code',
      path,
      tabKey: path,
      uri: pathToUri(savedFullPath || path),
      lang: langHint || inferLang(path),
      langReason: isScratch ? 'scratch' : 'template',
      langConfidence: 100,
      langManual: isScratch,
      isScratch,
      savedFullPath,
      text: code,
      dirty: !!dirty,
      version: 1,
      diagnostics: []
    };
    doc.text = code;
    doc.dirty = !!dirty;
    if (isScratch) doc.isScratch = true;
    if (savedFullPath) {
      doc.savedFullPath = savedFullPath;
      doc.isScratch = false;
      doc.uri = pathToUri(savedFullPath);
    }
    if (langHint) doc.lang = langHint;
    tabs.set(path, doc);
    bindTabToProject(activeProjectId, path);
    if (rpc.connected) {
      rpc.notify('textDocument/didOpen', {
        textDocument: { uri: doc.uri, languageId: doc.lang, version: ++doc.version, text: doc.text }
      }, 'lsp');
    }
    if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
    switchTab(path);
    if (!isScratch) detectAndApplyLang(doc, false);
    if (typeof splitEditor !== 'undefined' && splitEditor) splitEditor.refreshDocList();
    return doc;
  }

  const SCRATCH_LANG_INFO = {
    aardio: {
      ext: 'aardio',
      code: '// aardio 性能测试示例（按 F5 运行 · Ctrl+S 保存 · 切换顶部解析器可自动换后缀）\nvar t0 = time.tick();\nvar sum = 0;\nfor(i = 1; 5000000; 1) { sum = sum + i; }\nio.print("[aardio] 500万整数累加:", time.tick() - t0, "ms, sum =", sum);\n'
    },
    'aardio-jit': {
      ext: 'aarjit',
      code: '// aardio-jit (Tier B x64 Loop JIT) 性能测试示例（按 F5 运行 · 点 🔥 看 JIT 剖析）\nvar t0 = time.tick();\nvar sum = 0;\nfor(i = 1; 5000000; 1) { sum = sum + i; }\nio.print("[aardio-jit JIT] 500万整数累加:", time.tick() - t0, "ms, sum =", sum);\n'
    },
    lua: {
      ext: 'lua',
      code: '-- Lua 5.5 (Tier B x64 Loop JIT) 性能测试示例（按 F5 运行 · 点 🔥 看 JIT 剖析）\nlocal t0 = os.clock()\nlocal sum = 0\nfor i = 1, 5000000 do sum = sum + i end\nprint(string.format("[Lua 5.5 JIT] 500万整数累加: %.2f ms (sum=%d)", (os.clock() - t0) * 1000, sum))\n'
    },
    lua54: {
      ext: 'lua54',
      code: '-- Lua 5.4 性能测试示例（按 F5 直接运行）\nlocal t0 = os.clock()\nlocal sum = 0\nfor i = 1, 5000000 do sum = sum + i end\nprint(string.format("[Lua 5.4] 500万整数累加: %.2f ms (sum=%d)", (os.clock() - t0) * 1000, sum))\n'
    },
    teal: {
      ext: 'tl',
      code: '-- Teal 静态类型 (Tier B JIT) 性能测试示例（按 F5 直接运行）\nlocal t0: number = os.clock()\nlocal sum: integer = 0\nfor i = 1, 5000000 do sum = sum + i end\nprint(string.format("[Teal JIT] 500万整数累加: %.2f ms (sum=%d)", (os.clock() - t0) * 1000, sum))\n'
    },
    starlark: {
      ext: 'star',
      code: '# Starlark 性能测试示例（按 F5 直接运行，底部输出显示耗时）\ndef bench_sum(n):\n    acc = 0\n    for i in range(1, n + 1):\n        acc += i\n    return acc\nprint("[Starlark] 10万整数累加 =", bench_sum(100000))\n'
    },
    js: {
      ext: 'js',
      code: '// DIT JS 性能测试示例（按 F5 直接运行）\nconst t0 = Date.now();\nlet sum = 0;\nfor (let i = 1; i <= 500000; i++) sum += i;\nconsole.log("[JS] 50万整数累加:", (Date.now() - t0) + " ms, sum =", sum);\n'
    },
    php: {
      ext: 'php',
      code: '<?php\n// PHP 8 (Tier B x64 Loop JIT) 性能测试示例（按 F5 直接运行）\n$t0 = microtime(true);\n$sum = 0;\nfor ($i = 1; $i <= 5000000; $i++) { $sum += $i; }\n$ms = round((microtime(true) - $t0) * 1000, 2);\necho "[PHP 8 JIT] 500万整数累加: {$ms} ms (sum={$sum})\\n";\n'
    }
  };

  function isDefaultScratchContent(text) {
    if (!text || !text.trim()) return true;
    return Object.values(SCRATCH_LANG_INFO).some((info) => info.code === text);
  }

  function nextScratchFileName(ext) {
    let idx = 1;
    while (true) {
      const prefix = `new${idx}.`;
      let conflict = false;
      for (const k of tabs.keys()) {
        if (String(k).toLowerCase().startsWith(prefix)) {
          conflict = true;
          break;
        }
      }
      if (!conflict) return `New${idx}.${ext}`;
      idx += 1;
    }
  }

  function createScratchFile(lang) {
    const rawLang = lang || (langSelect && langSelect.value) || 'aardio';
    const chosen = SCRATCH_LANG_INFO[rawLang] ? rawLang : 'aardio';
    const info = SCRATCH_LANG_INFO[chosen];
    const name = nextScratchFileName(info.ext);
    openCodeBuffer(name, info.code, chosen, true, { isScratch: true });
    editor.focus();
    statusLeft.textContent = `已新建临时文件 ${name} (${chosen}) · 切换语言解析器可自动调整后缀`;
  }

  async function openFile(relPath) {
    if (!activeProjectDir) {
      statusLeft.textContent = '请先新建或打开一个项目目录';
      return;
    }
    const tabKey = `${activeProjectId}:${relPath}`;
    if (tabs.has(tabKey)) {
      bindTabToProject(activeProjectId, tabKey);
      switchTab(tabKey);
      return;
    }
    const r = await rpc.call('ide.runtime.call', {
      action: 'project_fs_read',
      rootDir: activeProjectDir,
      rel: relPath
    });
    if (!r || !r.ok) {
      statusLeft.textContent = `打开失败: ${(r && r.error) || relPath}`;
      return;
    }
    const content = r.content || '';
    const stat = await rpc.call('ide.runtime.call', { action: 'project_fs_stat', rootDir: activeProjectDir, rel: relPath }).catch(() => null);
    const det = await rpc.call('ide.detectLang', { path: relPath, code: content }).catch(() => null);
    const doc = {
      kind: 'code',
      path: relPath,
      tabKey,
      rootDir: activeProjectDir,
      uri: pathToUri(r.fullPath || relPath),
      lang: (det && det.lang) || inferLang(relPath),
      langReason: (det && det.reason) || 'extension',
      langConfidence: (det && det.confidence) || 90,
      langManual: false,
      text: content,
      dirty: false,
      mtimeKey: (stat && stat.ok && stat.mtimeKey) || '',
      version: 1,
      diagnostics: []
    };
    tabs.set(tabKey, doc);
    bindTabToProject(activeProjectId, tabKey);
    rpc.notify('textDocument/didOpen', {
      textDocument: { uri: doc.uri, languageId: doc.lang, version: 1, text: doc.text }
    }, 'lsp');
    if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
    switchTab(tabKey);
    if (typeof splitEditor !== 'undefined' && splitEditor) splitEditor.refreshDocList();
    if (typeof historyMgr !== 'undefined' && historyMgr) {
      historyMgr.recordFile({ path: relPath, rootDir: activeProjectDir, projectId: activeProjectId, lang: doc.lang });
    }
  }

  async function saveDoc(doc, isAuto) {
    if (!doc || doc.kind !== 'code') return false;
    // Standalone file already saved outside a project
    if (doc.savedFullPath) {
      const r = await rpc.call('ide.runtime.call', {
        action: 'scratch_save_as',
        fullPath: doc.savedFullPath,
        content: doc.text
      });
      if (r && r.ok) {
        doc.dirty = false;
        doc.isScratch = false;
        renderTabs();
        statusLeft.textContent = isAuto ? `已自动保存 ${doc.savedFullPath}` : `已保存 ${doc.savedFullPath}`;
        return true;
      }
      if (!isAuto) statusLeft.textContent = `保存失败: ${(r && r.error) || doc.path}`;
      return false;
    }

    const targetRoot = doc.rootDir || activeProjectDir;
    // In-memory scratch file (never auto-prompts on auto-save!)
    if (doc.isScratch) {
      if (isAuto) return false;
      if (targetRoot) {
        const rel = window.prompt('保存到当前项目目录（输入相对文件名）:', doc.path);
        if (!rel || !rel.trim()) return false;
        const cleanRel = rel.trim();
        const wr = await rpc.call('ide.runtime.call', {
          action: 'project_fs_write',
          rootDir: targetRoot,
          rel: cleanRel,
          content: doc.text
        });
        if (!wr || !wr.ok) {
          statusLeft.textContent = `保存失败: ${(wr && wr.error) || cleanRel}`;
          return false;
        }
        doc.path = cleanRel;
        doc.rootDir = targetRoot;
        doc.isScratch = false;
        doc.dirty = false;
        renderTabs();
        await refreshProjectExplorer();
        statusLeft.textContent = `已保存到项目: ${cleanRel}`;
        return true;
      }
      // No project open: pop native Windows Save As dialog via pure aardio!
      const sr = await rpc.call('ide.runtime.call', {
        action: 'scratch_save_as',
        suggestedName: doc.path,
        content: doc.text
      });
      if (sr && sr.ok) {
        doc.isScratch = false;
        doc.dirty = false;
        doc.savedFullPath = sr.fullPath;
        doc.path = sr.name || doc.path;
        renderTabs();
        if (typeof splitEditor !== 'undefined' && splitEditor) splitEditor.refreshDocList();
        statusLeft.textContent = `已保存到磁盘: ${sr.fullPath}`;
        return true;
      }
      if (sr && sr.cancelled) return false;
      statusLeft.textContent = `保存失败: ${(sr && sr.error) || doc.path}`;
      return false;
    }

    if (!targetRoot) {
      if (!isAuto) statusLeft.textContent = '当前未打开项目目录，无法保存到磁盘（请先新建或打开项目）';
      return false;
    }
    const r = await rpc.call('ide.runtime.call', {
      action: 'project_fs_write',
      rootDir: targetRoot,
      rel: doc.path,
      content: doc.text
    });
    if (r && r.ok) {
      doc.dirty = false;
      const st = await rpc.call('ide.runtime.call', { action: 'project_fs_stat', rootDir: targetRoot, rel: doc.path }).catch(() => null);
      if (st && st.ok && st.mtimeKey) doc.mtimeKey = st.mtimeKey;
      const extBar = document.getElementById('externalChangeBar');
      if (extBar) extBar.classList.add('hidden');
      renderTabs();
      if (typeof splitEditor !== 'undefined' && splitEditor) splitEditor.refreshDocList();
      statusLeft.textContent = isAuto ? `已自动保存 ${doc.path}` : `已保存 ${doc.path}`;
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordSnapshot({
          path: doc.path,
          rootDir: targetRoot,
          projectId: activeProjectId,
          lang: doc.lang,
          label: isAuto ? '自动保存' : '保存',
          content: doc.text
        });
      }
      return true;
    }
    if (!isAuto) statusLeft.textContent = `保存失败: ${(r && r.error) || doc.path}`;
    return false;
  }

  async function saveActive() {
    const doc = getActiveCodeDoc();
    if (doc) await saveDoc(doc, false);
  }

  async function saveAll() {
    const sp = getSpace(activeProjectId);
    let savedCount = 0;
    for (const k of sp.keys) {
      const item = tabs.get(k);
      if (item && item.kind === 'code' && item.dirty && !item.isScratch) {
        const ok = await saveDoc(item, false);
        if (ok !== false) savedCount++;
      }
    }
    statusLeft.textContent = savedCount ? `已保存 ${savedCount} 个修改文件` : '所有磁盘文件均已是最新';
  }

  async function preflightActive() {
    const doc = getActiveCodeDoc();
    if (!doc) return;
    switchBottomTab('output');
    const buildRoot = doc.rootDir || activeProjectDir || '';
    appendOutput(`🔎 [启动前检查 · Ctrl+F5] 正在校验语法与依赖关系 ${doc.path} (${doc.lang})（不拉起程序）...`, true);
    const t0 = performance.now();
    const r = await rpc.call('ide.preflight', {
      code: doc.text,
      path: doc.savedFullPath || doc.path,
      lang: doc.lang,
      rootDir: buildRoot
    }).catch((err) => ({ ok: false, error: String(err && err.message || err) }));
    const ms = Number((r && r.elapsedMs) || (performance.now() - t0)).toFixed(1);
    if (!r || r.error) {
      appendOutput(`✗ [启动前检查失败] ${(r && r.error) || 'RPC error'}`, true);
      statusLeft.textContent = `预检失败: ${doc.path}`;
      return;
    }
    const osName = (runtimeMgr && runtimeMgr.lastStatus && runtimeMgr.lastStatus.process && runtimeMgr.lastStatus.process.os) || '';
    const isMac = (osName === 'macos');
    const isLinux = (osName === 'linux');
    const conLabel = isMac ? 'macOS 终端弹窗' : (isLinux ? 'Linux 终端' : 'Win32 控制台弹窗');
    const guiLabel = isMac ? 'macOS GUI 窗口' : (isLinux ? 'Linux GUI 窗口' : 'Win32 GUI 零黑窗');
    const modeLabel = r.launchMode === 'console' ? conLabel : (r.launchMode === 'gui' ? guiLabel : '内嵌运行');
    const issues = Array.isArray(r.issues) ? r.issues : [];
    const deps = Array.isArray(r.deps) ? r.deps : [];
    if (r.ok) {
      appendOutput(
        `✓ [启动前检查通过 · ${ms} ms · 未启动程序]\n` +
        `  入口: ${doc.path} (${r.lang}) · 预计运行模式: ${modeLabel}\n` +
        `  已递归校验 ${r.checkedFiles || 1} 个文件（项目库 ${r.projectLibs || 0} 个 · 标准库 ${r.stdLibs || 0} 个 · 0 错误）`,
        true
      );
      if (deps.length > 0) {
        const preview = deps.slice(0, 12).map((d) => `${d.scope === 'project' ? '[项目]' : '[标准]'} ${d.path}`).join(', ');
        appendOutput(`  已验证依赖: ${preview}${deps.length > 12 ? ` ... 等共 ${deps.length} 个` : ''}`, false);
      }
      renderProblems([]);
      statusLeft.textContent = `预检通过: ${doc.path} (${r.checkedFiles || 1} 文件, 0 错误)`;
    } else {
      appendOutput(
        `✗ [启动前检查未通过 · 发现 ${issues.length} 处问题 · ${ms} ms · 未启动程序]\n` +
        `  入口: ${doc.path} (${r.lang}) · 项目根: ${r.projectRoot || '(无)'}`,
        true
      );
      for (const it of issues) {
        const tag = it.kind === 'missing_dep' ? '缺失依赖' : '语法错误';
        appendOutput(`  [${tag}] ${it.file}:${it.line}: ${it.message}`, false);
      }
      renderProblems(issues.map((it) => ({
        severity: 1,
        line: it.line || 1,
        col: it.col || 1,
        message: `[${it.file}] ${it.message}`
      })));
      statusLeft.textContent = `预检失败: ${doc.path} (${issues.length} 处问题)`;
    }
  }

  async function runActive() {
    const doc = getActiveCodeDoc();
    if (!doc) return;
    // In-memory scratch files run directly from memory without forcing a disk save!
    if (doc.dirty && !doc.isScratch && (doc.rootDir || doc.savedFullPath)) await saveActive();
    switchBottomTab('output');

    // Classify interactive Win32 GUI / Interactive Console aardio scripts into the 4 launch modes:
    //   1. Pure Console (`import console` / `console.*` / `io.open()`, no WinUI) -> CREATE_NEW_CONSOLE (pops real interactive black console)
    //   2. Pure WinUI (`win.form(` / `win.loopMessage()`, no console)            -> DETACHED_PROCESS   (zero black console, pure Win32 form)
    //   3. Console first -> WinUI (console.open/log/setTitle/io.open before win.form) -> CREATE_NEW_CONSOLE (pops console first, then WinUI)
    //   4. WinUI first -> Console (win.form before console.open/log)             -> DETACHED_PROCESS   (zero console at startup; AllocConsole pops on demand!)
    const isAardioLang = (doc.lang === 'aardio' || doc.lang === 'aardio-jit' || doc.lang === 'aardio-spec');
    const srcText = doc.text || '';
    const hasWinUi = isAardioLang && (
      /\bimport\s+win\.ui\b/.test(srcText) ||
      /\bwin\.loopMessage\s*\(/.test(srcText) ||
      /\bwin\.form\s*\(/.test(srcText) ||
      /\bwin\.loadForm\s*\(/.test(srcText)
    );
    const hasConsole = isAardioLang && (
      /\bimport\s+console\b/.test(srcText) ||
      /\bconsole\.(open|log|pause|more|getText|setTitle|setColor|writeColorText|writeText|loading|askYesNo|choice)\s*\(/.test(srcText) ||
      /\bio\.open\s*\(\s*\)/.test(srcText)
    );
    if (hasWinUi || hasConsole) {
      let launchMode = 'gui';
      if (hasConsole && !hasWinUi) {
        launchMode = 'console';
      } else if (hasConsole && hasWinUi) {
        const mCon = /\b(?:console\.(?:open|log|print|printf|dump|varDump|write|writeText|writeColorText|setTitle|setColor|box|loading|pause|more|getText)|io\.open)\s*\(/.exec(srcText);
        const mWin = /\b(?:import\s+win\.ui|win\.form\s*\()/.exec(srcText);
        if (mCon && mWin && mCon.index < mWin.index) {
          launchMode = 'console';
        } else {
          launchMode = 'gui';
        }
      }

      const sp = getSpace(activeProjectId);
      const preloads = [];
      for (const k of sp.keys) {
        if (k === (doc.tabKey || doc.path) || k === doc.path) continue;
        const sib = tabs.get(k);
        if (!sib || sib.kind !== 'code' || !sib.text) continue;
        // Only preload cross-language sibling scripts (e.g. Lua/JS/PHP/Teal/Starlark);
        // aardio project modules/pages are loaded on demand via `import` / `loadcode`.
        if (sib.lang === 'aardio' || sib.lang === 'aardio-jit' || sib.lang === 'aardio-spec') continue;
        if (/\bimport\s+win\.ui\b/.test(sib.text) || /\bwin\.loopMessage\s*\(/.test(sib.text) || /\bwin\.form\s*\(/.test(sib.text)) continue;
        if (/\bimport\s+console\b/.test(sib.text) || /\bconsole\.(open|log|pause|more|setTitle|writeColorText)\s*\(/.test(sib.text)) continue;
        preloads.push({ path: sib.path, lang: sib.lang, code: sib.text });
      }
      const osName = (runtimeMgr && runtimeMgr.lastStatus && runtimeMgr.lastStatus.process && runtimeMgr.lastStatus.process.os) || '';
      const modeTag = (osName === 'macos')
        ? (launchMode === 'console' ? 'macOS 终端' : 'macOS GUI')
        : ((osName === 'linux')
          ? (launchMode === 'console' ? 'Linux 终端' : 'Linux GUI')
          : (launchMode === 'console' ? 'Win32 控制台' : 'Win32 GUI'));
      appendOutput(`[${modeTag}] ▶ 正在独立窗口启动 ${doc.path}${preloads.length ? ` (+${preloads.map((p) => p.path).join(', ')})` : ''} ...`, true);
      const gr = await rpc.call('ide.runtime.call', {
        action: 'launch_gui',
        launchMode,
        useDiskFile: !doc.isScratch && !doc.dirty && preloads.length === 0,
        projectId: activeProjectId,
        rootDir: doc.rootDir || activeProjectDir,
        path: doc.savedFullPath || doc.path,
        code: doc.text,
        preloads
      });
      if (gr && gr.ok) {
        const plInfo = preloads.length ? ` · 预加载: ${preloads.map((p) => p.path).join(', ')}` : '';
        appendOutput(`[${modeTag}] ✓ 已启动 ${doc.path} (PID ${gr.pid})${plInfo}`, true);
        statusLeft.textContent = `已启动: ${doc.path} (PID ${gr.pid})`;
        runtimeMgr.refresh();
        setTimeout(() => runtimeMgr.refresh(), 250);
        setTimeout(() => runtimeMgr.refresh(), 900);
      } else {
        appendOutput(`[${modeTag}] ✗ 启动失败: ${(gr && gr.error) || 'unknown error'}`, true);
      }
      return;
    }

    const target = runtimeMgr.getRunTarget();
    const runPid = target.projectId || '';
    const runMode = runPid ? (target.mode || 'shared') : 'isolated';
    const t0 = performance.now();
    appendOutput(`▶ 运行 ${doc.path} (${doc.lang})${runPid ? ` @ ${runPid}` : ' [临时隔离 VM]'} ...`, true);
    const r = await runtimeMgr.launch({
      mode: runMode,
      projectId: runPid,
      rootDir: doc.rootDir || target.rootDir || activeProjectDir,
      lang: doc.lang,
      label: doc.path,
      code: doc.text,
      keepAlive: !!runPid
    });
    const elapsedMs = Math.round(performance.now() - t0);
    if (r && r.stdout) appendOutput(r.stdout, false);
    if (r && r.results && r.results.length) appendOutput(`=> ${JSON.stringify(r.results)}`, false);
    if (!r || !r.ok) {
      appendOutput((r && (r.traceback || r.error)) || 'Execution failed', false);
      appendOutput(`■ 异常退出 ${doc.path} (exit=1, ${elapsedMs}ms)`, true);
      statusLeft.textContent = `运行失败: ${doc.path}`;
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordRun({ kind: 'run', path: doc.path, projectId: runPid, rootDir: doc.rootDir || activeProjectDir, lang: doc.lang, ok: false, exitCode: 1, elapsedMs, summary: (r && r.error) || 'Execution failed' });
      }
    } else {
      appendOutput(`■ 运行结束 ${doc.path} (exit=0, ${elapsedMs}ms)`, true);
      statusLeft.textContent = `运行完成: ${doc.path} (${elapsedMs}ms)`;
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordRun({ kind: 'run', path: doc.path, projectId: runPid, rootDir: doc.rootDir || activeProjectDir, lang: doc.lang, ok: true, exitCode: 0, elapsedMs, summary: ((r.stdout || '').trim().split('\n')[0] || 'OK') });
      }
    }
  }

  // Dedicated Code Editor module
  const debouncedLspSync = debounce(async (doc) => {
    await detectAndApplyLang(doc, false);
    notifyLspChange(doc);
    refreshOutline();
  }, 160);

  let autoSaveEnabled = false;
  let autoSaveTimer = null;

  const editor = new window.DitCodeEditor(rpc, {
    getActiveDoc: () => getActiveCodeDoc(),
    onCursor: ({ line1, col1, bracket }) => {
      const br = bracket ? ` · ${bracket}` : '';
      statusRight.textContent = `Ln ${line1}, Col ${col1}${br} · WS ${rpc.lastRttMs.toFixed(1)}ms`;
    },
    onInput: (newText) => {
      const doc = getActiveCodeDoc();
      if (!doc) return;
      doc.text = newText;
      doc.dirty = true;
      renderTabs();
      debouncedLspSync(doc);
      if (typeof splitEditor !== 'undefined' && splitEditor && splitEditor.docKey === (doc.tabKey || doc.path)) {
        splitEditor.syncFromDoc();
      }
      if (autoSaveEnabled && doc.rootDir) {
        clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(() => {
          if (doc.dirty) saveDoc(doc, true);
        }, 1500);
      }
    },
    onSave: saveActive,
    onRun: (isPreflight) => {
      if (isPreflight) { preflightActive(); return; }
      if (typeof debuggerUi !== 'undefined' && debuggerUi && debuggerUi.active) debuggerUi.continueRun();
      else runActive();
    },
    onInlineAi: () => toggleInlineAi(true),
    onOpenDoc: (docId, symbol) => openDocTab(docId, symbol),
    onSearchHelp: async (query) => {
      toggleSideDrawer('docs');
      const inp = document.getElementById('docSearchInput');
      if (inp) inp.value = query;
      await runDocSearch(query);
    },
    onGoToLine: () => { if (typeof cmdPalette !== 'undefined' && cmdPalette) cmdPalette.open('line'); },
    onToggleWordWrap: () => { if (typeof toggleWordWrapPref === 'function') toggleWordWrapPref(); },
    onFindRefs: (word) => {
      toggleSideDrawer('search');
      if (typeof projSearch !== 'undefined' && projSearch) projSearch.focus(word);
    },
    getBreakpoints: (doc) => (typeof debuggerUi !== 'undefined' && debuggerUi ? debuggerUi.getBreakpointsForDoc(doc) : null),
    onToggleBreakpoint: (line1) => {
      const doc = getActiveCodeDoc();
      if (doc && typeof debuggerUi !== 'undefined' && debuggerUi) debuggerUi.toggleBreakpoint(doc, line1);
    }
  });

  function renderRecentProjectsList(container, recent, onPick) {
    if (!container) return;
    if (!recent || !recent.length) {
      container.innerHTML = '';
      return;
    }
    const items = recent.slice(0, 6);
    container.innerHTML = `<div class="plug-sec-title" style="margin-top:8px;border-radius:4px">最近项目 (${items.length})</div>` +
      items.map((p, idx) => `<div class="cat-row" data-quick-proj="${idx}" title="${escHtml(p.rootDir)}">
        <div class="cat-row-main">
          <span class="cat-name truncate">📁 ${escHtml(p.name)}</span>
          <span class="cat-sub truncate">${escHtml(p.rootDir)}</span>
        </div>
        <span class="cat-badge gui">${escHtml(p.lang || 'aardio')}</span>
      </div>`).join('');
    container.querySelectorAll('[data-quick-proj]').forEach((row) => {
      row.addEventListener('click', () => {
        const it = items[Number(row.dataset.quickProj)];
        if (it && onPick) onPick(it);
      });
    });
  }

  async function refreshProjectExplorer() {
    const lbl = document.getElementById('wsRootLabel');
    const tree = document.getElementById('fileTree');
    if (!activeProjectDir) {
      if (lbl) { lbl.textContent = '未打开项目'; lbl.title = '当前未打开任何项目目录'; }
      if (tree) {
        tree.innerHTML = `<div class="tree-empty-cta">
          <div>当前未打开项目目录</div>
          <div class="muted">IDE 本身不是项目；点击下方新建项目（指定目录）或打开已有文件夹</div>
          <div class="cta-btns">
            <button id="btnTreeNewProj" class="mini-btn accent">+ 新建项目</button>
            <button id="btnTreeOpenProj" class="mini-btn">📂 打开目录</button>
          </div>
        </div><div id="treeRecentWrap"></div>`;
        const bNew = document.getElementById('btnTreeNewProj');
        const bOpen = document.getElementById('btnTreeOpenProj');
        if (bNew) bNew.addEventListener('click', () => runtimeMgr.openNewProjectModal());
        if (bOpen) bOpen.addEventListener('click', () => runtimeMgr.openExistingProjectModal());
        if (typeof historyMgr !== 'undefined' && historyMgr) {
          renderRecentProjectsList(document.getElementById('treeRecentWrap'), historyMgr.getRecentProjects(), (it) => {
            runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: it.mode || 'shared' });
          });
        }
      }
      return;
    }
    if (lbl) { lbl.textContent = activeProjectDir; lbl.title = activeProjectDir; }
    await loadDir('', tree, 0);
  }

  // Multi-Project Runtime Manager — true directory-backed projects via pure-aardio runtime!
  const runtimeMgr = new window.DitRuntimeManager(rpc, {
    onCreateProject: async ({ mode, name, dir, template, lang }) => {
      const safeName = (name || dir.split(/[\\/]/).filter(Boolean).pop() || 'my_app').replace(/[^A-Za-z0-9_-]/g, '_');
      const tplFn = TEMPLATES[template] || TEMPLATES.win_gui;
      const starter = tplFn(safeName);
      const files = Array.isArray(starter.files)
        ? starter.files
        : [{ path: starter.path, lang: starter.lang, code: starter.code }];
      const entryFile = files[files.length - 1].path;

      const cr = await rpc.call('ide.runtime.call', {
        action: 'project_create',
        name: name || safeName,
        dir,
        lang,
        mode: mode || 'shared',
        entry: entryFile,
        files: files.map((f) => ({ path: f.path, code: f.code }))
      });
      if (!cr || !cr.ok) {
        statusLeft.textContent = `创建项目失败: ${(cr && cr.error) || dir}`;
        return;
      }

      const pid = cr.name || safeName;
      const rootDir = cr.rootDir || dir;
      const r = await runtimeMgr.launch({
        mode,
        projectId: mode === 'shared' ? pid : '',
        rootDir,
        lang,
        label: pid,
        keepAlive: true
      });
      const finalPid = (r && r.projectId) || pid;
      const sid = (r && r.sessionId) || null;
      runtimeMgr.registerProject({
        projectId: finalPid,
        name: cr.name || finalPid,
        rootDir,
        mode,
        lang,
        entry: entryFile
      });
      runtimeMgr.selectTarget(mode, finalPid, sid, rootDir);
      for (const f of files) {
        await openFile(f.path);
      }
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordProject({ name: cr.name || finalPid, rootDir, mode, lang, entry: entryFile });
      }
      statusLeft.textContent = `已创建项目 ${cr.name} (${rootDir})`;
    },
    onOpenProject: async ({ dir, mode }) => {
      const op = await rpc.call('ide.runtime.call', { action: 'project_open', dir });
      if (!op || !op.ok) {
        statusLeft.textContent = `打开目录失败: ${(op && op.error) || dir}`;
        return;
      }
      const pid = op.name || 'project';
      const rootDir = op.rootDir || dir;
      const lang = op.lang || 'aardio';
      const effMode = mode || op.mode || 'shared';
      const r = await runtimeMgr.launch({
        mode: effMode,
        projectId: (effMode === 'isolated') ? '' : pid,
        rootDir,
        lang,
        label: pid,
        keepAlive: true
      });
      const finalPid = (r && r.projectId) || pid;
      const sid = (r && r.sessionId) || null;
      runtimeMgr.registerProject({
        projectId: finalPid,
        name: op.name || finalPid,
        rootDir,
        mode: effMode,
        lang,
        entry: op.entry || ''
      });
      runtimeMgr.selectTarget(effMode, finalPid, sid, rootDir);
      if (op.entry) {
        await openFile(op.entry);
      } else {
        toggleSideDrawer('explorer');
      }
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordProject({ name: op.name || finalPid, rootDir, mode: mode || 'shared', lang, entry: op.entry || '' });
      }
      statusLeft.textContent = `已打开项目 ${op.name} (${rootDir})`;
    },
    onSelectProject: async (t) => {
      activeProjectId = (t && t.projectId) || '';
      activeProjectDir = (t && t.rootDir) || '';
      ai.switchProject(activeProjectId, (t && t.mode) || 'shared');

      // Sync REPL target
      if (!activeProjectId) {
        replProjectId = '';
        replSessionId = null;
      } else if (t.mode === 'shared' && activeProjectId !== replProjectId) {
        replProjectId = activeProjectId;
        replSessionId = null;
        replLog.textContent += `[REPL → ${replProjectId}]\n`;
      } else if (t.mode === 'isolated' && t.sessionId) {
        replProjectId = activeProjectId;
        replSessionId = t.sessionId;
        replLog.textContent += `[REPL → isolated ${replProjectId}]\n`;
      }

      await refreshProjectExplorer();

      // Sync right-side workspace tabs to this project (or empty editor if no tabs)
      const sp = getSpace(activeProjectId);
      if (sp.keys.length > 0) {
        const nextKey = (sp.activeKey && tabs.has(sp.activeKey)) ? sp.activeKey : sp.keys[0];
        if (nextKey) switchTab(nextKey);
      } else {
        activeKey = null;
        renderTabs();
        editor.setValue('', []);
        ai.updateContextBadge('', '');
      }
    },
    onCloseProject: async (pid) => {
      projectSpaces.delete(pid);
      if (replProjectId === pid) { replProjectId = ''; replSessionId = null; }
      if (activeProjectId === pid) {
        const cur = runtimeMgr.getRunTarget();
        activeProjectId = cur.projectId || '';
        activeProjectDir = cur.rootDir || '';
        await refreshProjectExplorer();
      }
    },
    onGuiOutput: (outList) => {
      const osName = (runtimeMgr && runtimeMgr.lastStatus && runtimeMgr.lastStatus.process && runtimeMgr.lastStatus.process.os) || '';
      const guiTag = (osName === 'macos') ? 'macOS GUI' : ((osName === 'linux') ? 'Linux GUI' : 'Win32 GUI');
      for (const o of outList) {
        const txt = String(o && o.output || '').replace(/\r\n/g, '\n').trimEnd();
        if (!txt) continue;
        appendOutput(`[${guiTag} · PID ${o.pid}] ${txt}`, true);
        if (/\b(?:Traceback|E_[A-Z0-9_]+)\b/.test(txt)) {
          switchBottomTab('output');
          window.DitSetStatus(`运行时报错: ${o.path || 'main.aardio'} (已捕获到输出台)`, 'warn');
        }
      }
    },
    onGuiExited: (exitedList) => {
      const osName = (runtimeMgr && runtimeMgr.lastStatus && runtimeMgr.lastStatus.process && runtimeMgr.lastStatus.process.os) || '';
      const guiTag = (osName === 'macos') ? 'macOS GUI' : ((osName === 'linux') ? 'Linux GUI' : 'Win32 GUI');
      for (const t of exitedList) {
        const dur = window.DitUtils.fmtUptime(t.uptimeMs || 0);
        const ec = t.exitCode != null ? t.exitCode : 0;
        const outTxt = (t.output && String(t.output).trim()) ? String(t.output).trim() : '';
        const msg = `[${guiTag}] ■ 已退出 ${t.path || 'main.aardio'} (PID ${t.pid}, exit=${ec}, 运行 ${dur})`;
        appendOutput(msg, true);
        if (outTxt) {
          appendOutput(outTxt, true);
        }
        if (ec !== 0 || (outTxt && /\b(?:Traceback|E_[A-Z0-9_]+)\b/.test(outTxt))) {
          switchBottomTab('output');
          window.DitSetStatus(`运行出错退出: ${t.path || 'main.aardio'} (exit=${ec})`, 'err');
        } else {
          statusLeft.textContent = `窗体已退出: ${t.path || 'main.aardio'} (PID ${t.pid})`;
        }
        if (typeof historyMgr !== 'undefined' && historyMgr) {
          historyMgr.recordRun({ kind: 'gui', path: t.path || 'main.aardio', projectId: t.projectId || '', rootDir: activeProjectDir, lang: 'aardio', ok: ec === 0, exitCode: ec, elapsedMs: t.uptimeMs || 0, summary: `PID ${t.pid} 退出 (${dur})` });
        }
      }
    },
    onStatusMsg: (msg) => { statusLeft.textContent = msg; }
  });

  // Pending Diff Reviewer & Checkpoint Rollback
  const diffReviewer = new window.DitDiffReviewer(rpc, {
    onStatus: (msg) => { statusLeft.textContent = msg; },
    onApply: (newCode, oldCode, cpLabel, msg, targetPath) => {
      const doc = (targetPath && tabs.get(targetPath)) || getActiveCodeDoc();
      if (!doc || doc.kind !== 'code') return;
      diffReviewer.saveCheckpoint(doc.path, oldCode, cpLabel);
      doc.text = newCode;
      doc.dirty = true;
      if (activeKey === doc.path) editor.setValue(newCode, doc.diagnostics);
      renderTabs();
      notifyLspChange(doc);
      if (designerMode) designer.refresh();
      statusLeft.textContent = msg;
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordSnapshot({ path: doc.path, rootDir: doc.rootDir || activeProjectDir, projectId: activeProjectId, lang: doc.lang, label: cpLabel || 'Diff 前', content: oldCode });
      }
    },
    onRollback: (cp) => {
      const doc = tabs.get(cp.path) || getActiveCodeDoc();
      if (!doc || doc.kind !== 'code') return;
      doc.text = cp.text;
      doc.dirty = true;
      if (activeKey === doc.path) editor.setValue(cp.text, doc.diagnostics);
      renderTabs();
      notifyLspChange(doc);
      if (designerMode) designer.refresh();
      statusLeft.textContent = `已回滚至检查点 #${cp.id} (${cp.label})`;
    }
  });

  // Visual DSG Designer
  const designer = new window.DitFormDesigner(
    rpc,
    () => { const d = getActiveCodeDoc(); return d ? d.text : ''; },
    (newSrc) => {
      const doc = getActiveCodeDoc();
      if (!doc) return;
      const oldText = doc.text;
      diffReviewer.saveCheckpoint(doc.path, oldText, 'DSG Edit');
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordSnapshot({ path: doc.path, rootDir: doc.rootDir || activeProjectDir, projectId: activeProjectId, lang: doc.lang, label: 'DSG 修改前', content: oldText });
      }
      doc.text = newSrc;
      doc.dirty = true;
      editor.setValue(newSrc, doc.diagnostics);
      renderTabs();
      notifyLspChange(doc);
    },
    (ctrlName) => ai.insertTag(ctrlName ? `@form @ctrl:${ctrlName} ` : '@form ')
  );

  function showDesignerWin32Shot(res) {
    const box = document.getElementById('dsgWin32Box');
    const img = document.getElementById('dsgWin32Img');
    const meta = document.getElementById('dsgWin32Meta');
    if (!box || !img || !res || !res.ok) return;
    meta.textContent = `Win32 (${res.width}×${res.height} · ${res.controlCount} ctrls)`;
    img.src = res.dataUrl;
    box.classList.remove('hidden');
  }
  document.getElementById('dsgWin32ShotBtn').addEventListener('click', async () => {
    const r = await ai.captureWin32Preview();
    if (r && r.ok) showDesignerWin32Shot(r);
  });
  document.getElementById('dsgWin32Close').addEventListener('click', () => {
    document.getElementById('dsgWin32Box').classList.add('hidden');
  });

  // Multi-Project AI Workbench
  const ai = new window.DitAiWorkbench(rpc, () => {
    const doc = getActiveCodeDoc();
    return {
      path: doc ? doc.path : '<unsaved>',
      lang: doc ? doc.lang : langSelect.value,
      code: doc ? doc.text : '',
      diagnostics: doc ? doc.diagnostics : [],
      dsg: designer.dsg
    };
  }, {
    proposeDiff: (title, oldCode, newCode) => {
      const curDoc = getActiveCodeDoc();
      if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
      return diffReviewer.open(title, oldCode, newCode, curDoc ? (curDoc.tabKey || curDoc.path) : null);
    },
    getProjectDir: () => activeProjectDir,
    onUiShot: (res) => { if (designerMode) showDesignerWin32Shot(res); },
    openGeneratedDoc: (p, code, lang) => openCodeBuffer(p, code, lang, true),
    onOpenDoc: (docId) => openDocTab(docId),
    onRuntimeChanged: () => runtimeMgr.refresh(),
    onAiExchange: (rec) => {
      if (typeof historyMgr !== 'undefined' && historyMgr) historyMgr.recordAiExchange(rec);
    },
    onSaveAiCfg: (cfg) => {
      if (typeof settingsStore !== 'undefined' && settingsStore) settingsStore.set('aiCfg', cfg);
    }
  });

  // Doc Viewer Toolbar Actions
  document.getElementById('btnDocCopyAll').addEventListener('click', async () => {
    const item = getActiveTab();
    if (!item || item.kind !== 'doc') return;
    try {
      await navigator.clipboard.writeText(item.markdown);
      statusLeft.textContent = `已复制文档全文: ${item.docId}`;
    } catch (_) {}
  });
  document.getElementById('btnDocBackCode').addEventListener('click', () => {
    const doc = getActiveCodeDoc();
    if (doc) switchTab(doc.path);
    else showStage('code');
  });

  // Ctrl+K Inline AI Bar
  const inlineAiBar = document.getElementById('inlineAiBar');
  const inlineAiInput = document.getElementById('inlineAiInput');
  function toggleInlineAi(open) {
    const show = open != null ? open : inlineAiBar.classList.contains('hidden');
    inlineAiBar.classList.toggle('hidden', !show);
    if (show) { inlineAiInput.focus(); inlineAiInput.select(); }
  }
  document.getElementById('btnInlineAi').addEventListener('click', () => toggleInlineAi(true));
  document.getElementById('btnInlineClose').addEventListener('click', () => toggleInlineAi(false));
  document.getElementById('btnInlineAutoFix').addEventListener('click', () => { toggleInlineAi(false); ai.localAutoFix(); });
  document.getElementById('btnInlineSend').addEventListener('click', () => {
    const q = inlineAiInput.value.trim();
    if (!q) return;
    inlineAiInput.value = '';
    toggleInlineAi(false);
    ai.send(`@file [Ctrl+K] ${q}`);
  });
  inlineAiInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('btnInlineSend').click();
    if (e.key === 'Escape') toggleInlineAi(false);
  });

  // DSH-Inspired Scoped Agent Plugin Harness (Built-in + Dynamic Multi-Language Plugins + Presets + Skills)
  const agentHarness = new window.DitAgentHarness(rpc, ai, {
    onStatus: (msg) => { statusLeft.textContent = msg; },
    openBuffer: (path, code, lang, dirty) => openCodeBuffer(path, code, lang, dirty),
    showOutput: (text) => {
      switchBottomTab('output');
      appendOutput(text, true);
    },
    openPreviewMarkdown: (id, title, markdown) => {
      const key = `doc:${id}`;
      tabs.set(key, { kind: 'doc', docId: id, title: title || id, markdown: markdown || '' });
      bindTabToProject(activeProjectId, key);
      if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
      switchTab(key);
    },
    onPresetChanged: (preset) => {
      if (typeof settingsStore !== 'undefined' && settingsStore) settingsStore.set('aiPreset', preset);
    },
    onPluginsChanged: (disabledIds) => {
      if (typeof settingsStore !== 'undefined' && settingsStore) settingsStore.set('disabledPlugins', disabledIds);
    },
    getProjectDir: () => activeProjectDir,
    recordSnapshot: async (rel, root, content, label) => {
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        await historyMgr.recordSnapshot({
          path: rel,
          rootDir: root || activeProjectDir,
          projectId: activeProjectId,
          lang: inferLang(rel),
          label: label || 'AI 修改前备份',
          content
        });
      }
    },
    onFileWritten: async (rel, content, lang) => {
      const tabKey = `${activeProjectId}:${rel}`;
      const existing = tabs.get(tabKey);
      const st = activeProjectDir
        ? await rpc.call('ide.runtime.call', { action: 'project_fs_stat', rootDir: activeProjectDir, rel }).catch(() => null)
        : null;
      if (existing && existing.kind === 'code') {
        existing.text = content;
        existing.dirty = false;
        if (lang) existing.lang = lang;
        if (st && st.ok && st.mtimeKey) existing.mtimeKey = st.mtimeKey;
        if (activeKey === tabKey) editor.setValue(content, existing.diagnostics, true);
        renderTabs();
        notifyLspChange(existing);
        if (typeof splitEditor !== 'undefined' && splitEditor && splitEditor.docKey === tabKey) splitEditor.syncFromDoc();
      } else if (activeProjectDir) {
        await openFile(rel);
      }
      await refreshProjectExplorer();
      if (typeof gitPanel !== 'undefined' && gitPanel && activeDrawerTab === 'git') gitPanel.refresh();
    }
  });
  ai.setHarness(agentHarness);

  // Standard Library (`标准库`) & Test Cases (`测试用例`) Drawer
  const catalogDrawer = new window.DitCatalogDrawer(rpc, {
    openBuffer: (path, code, lang, dirty) => openCodeBuffer(path, code, lang, dirty),
    onStatus: (msg) => { statusLeft.textContent = msg; },
    showOutput: (text) => {
      switchBottomTab('output');
      appendOutput(text, true);
    },
    showDiagnostics: (path, lang, content, diags, ok) => {
      const existing = tabs.get(path);
      if (existing && existing.kind === 'code') {
        existing.diagnostics = diags;
        if (activeKey === path) {
          editor.setValue(existing.text, diags);
          renderProblems();
        }
      }
      statusLeft.textContent = ok ? `编译检查通过: ${path}` : `编译发现 ${diags.length} 个问题: ${path}`;
      if (!ok) {
        openCodeBuffer(path, content, lang, false);
        const cur = tabs.get(path);
        if (cur && cur.kind === 'code') {
          cur.diagnostics = diags;
          editor.setValue(cur.text, diags);
          renderProblems();
        }
        switchBottomTab('problems');
      }
    },
    runGuiCode: async (path, code) => {
      switchBottomTab('output');
      const osName = (runtimeMgr && runtimeMgr.lastStatus && runtimeMgr.lastStatus.process && runtimeMgr.lastStatus.process.os) || '';
      const guiTag = (osName === 'macos') ? 'macOS GUI' : ((osName === 'linux') ? 'Linux GUI' : 'Win32 GUI');
      appendOutput(`[${guiTag}] ▶ 正在独立窗口启动 ${path} ...`, true);
      const gr = await rpc.call('ide.runtime.call', {
        action: 'launch_gui',
        projectId: activeProjectId,
        rootDir: activeProjectDir,
        path,
        code
      });
      if (gr && gr.ok) {
        appendOutput(`[${guiTag}] ✓ 已启动 ${path} (PID ${gr.pid})`, true);
        statusLeft.textContent = `已启动: ${path} (PID ${gr.pid})`;
        runtimeMgr.refresh();
      } else {
        appendOutput(`[${guiTag}] ✗ 启动失败: ${(gr && gr.error) || 'unknown error'}`, true);
      }
    },
    openDebugRepl: (lang, prefillExpr) => {
      switchBottomTab('repl');
      const sel = document.getElementById('replLang');
      const inp = document.getElementById('replInput');
      if (sel && Array.from(sel.options).some((o) => o.value === lang)) {
        sel.value = lang;
      }
      if (inp) {
        if (prefillExpr) inp.value = prefillExpr;
        inp.focus();
        inp.select();
      }
    }
  });

  // Complete Persistent IDE History Manager (Local File Timeline / Recent Projects & Files / Runs / AI / REPL)
  const historyMgr = new window.DitHistoryManager(rpc, {
    getActiveDoc: () => getActiveCodeDoc(),
    getActiveProjectId: () => activeProjectId,
    onStatus: (msg) => { statusLeft.textContent = msg; },
    onRecentChanged: (recent) => {
      renderRecentProjectsList(document.getElementById('opRecentList'), recent, (it) => {
        runtimeMgr.closeExistingProjectModal();
        runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: it.mode || 'shared' });
      });
      renderRecentProjectsList(document.getElementById('welcomeRecentWrap'), recent, (it) => {
        runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: it.mode || 'shared' });
      });
      if (typeof renderRecentPopover === 'function') renderRecentPopover(recent);
      if (!activeProjectDir) {
        renderRecentProjectsList(document.getElementById('treeRecentWrap'), recent, (it) => {
          runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: it.mode || 'shared' });
        });
      }
    },
    openProject: (it) => runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: it.mode || 'shared' }),
    openRecentFile: async (it) => {
      if (it.rootDir && it.rootDir !== activeProjectDir) {
        await runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: 'shared' });
      }
      if (it.path) await openFile(it.path);
    },
    diffSnapshot: async (meta, snapText) => {
      let curDoc = getActiveCodeDoc();
      if (!curDoc || curDoc.path !== meta.path) {
        if (meta.rootDir && meta.rootDir !== activeProjectDir) {
          await runtimeMgr.cb.onOpenProject({ dir: meta.rootDir, mode: 'shared' });
        }
        if (meta.rootDir) await openFile(meta.path);
        curDoc = getActiveCodeDoc();
      }
      if (!curDoc) {
        openCodeBuffer(meta.path, snapText, meta.lang || inferLang(meta.path), false);
        return;
      }
      if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
      await diffReviewer.open(`历史快照 (${meta.label}) → 当前`, curDoc.text, snapText, curDoc.tabKey || curDoc.path);
    },
    restoreSnapshot: async (meta, snapText) => {
      let curDoc = getActiveCodeDoc();
      if (!curDoc || curDoc.path !== meta.path) {
        if (meta.rootDir && meta.rootDir !== activeProjectDir) {
          await runtimeMgr.cb.onOpenProject({ dir: meta.rootDir, mode: 'shared' });
        }
        if (meta.rootDir) await openFile(meta.path);
        curDoc = getActiveCodeDoc();
      }
      if (!curDoc) {
        openCodeBuffer(meta.path, snapText, meta.lang || inferLang(meta.path), true);
        return;
      }
      await historyMgr.recordSnapshot({
        path: curDoc.path,
        rootDir: curDoc.rootDir || activeProjectDir,
        projectId: activeProjectId,
        lang: curDoc.lang,
        label: '恢复前备份',
        content: curDoc.text
      });
      diffReviewer.saveCheckpoint(curDoc.path, curDoc.text, 'Before Restore');
      curDoc.text = snapText;
      curDoc.dirty = true;
      if (activeKey === (curDoc.tabKey || curDoc.path)) editor.setValue(snapText, curDoc.diagnostics);
      renderTabs();
      notifyLspChange(curDoc);
      statusLeft.textContent = `已恢复快照 (${meta.label}) 到 ${curDoc.path}（按 Ctrl+S 保存）`;
    },
    openPreviewMarkdown: (id, title, markdown) => {
      const key = `doc:${id}`;
      tabs.set(key, { kind: 'doc', docId: id, title: title || id, markdown: markdown || '' });
      bindTabToProject(activeProjectId, key);
      if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
      switchTab(key);
    },
    reusePrompt: (prompt) => {
      const el = document.getElementById('aiPrompt');
      if (el) { el.value = prompt; el.focus(); }
    }
  });

  // Topbar Icon Actions (Ctrl+Click Run = Pre-flight Check Only!)
  document.getElementById('btnRun').addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey) preflightActive();
    else runActive();
  });
  document.getElementById('btnSave').addEventListener('click', saveActive);
  document.getElementById('btnHelpFn').addEventListener('click', () => editor.openHelpAtCaret());
  lspBadge.addEventListener('click', () => switchBottomTab('problems'));

  document.getElementById('btnFormat').addEventListener('click', async () => {
    const doc = getActiveCodeDoc();
    if (!doc) { window.DitSetStatus('请先打开或新建一个代码文件后再格式化', 'warn'); return; }
    const res = await rpc.call('ide.runtime.call', { action: 'format', code: doc.text, lang: doc.lang });
    if (res && typeof res.formatted === 'string' && res.changed) {
      const oldText = doc.text;
      diffReviewer.saveCheckpoint(doc.path, oldText, 'Before Format');
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordSnapshot({ path: doc.path, rootDir: doc.rootDir || activeProjectDir, projectId: activeProjectId, lang: doc.lang, label: '格式化前', content: oldText });
      }
      doc.text = res.formatted;
      doc.dirty = true;
      if (activeKey === (doc.tabKey || doc.path)) editor.setValue(doc.text, doc.diagnostics);
      renderTabs();
      notifyLspChange(doc);
      statusLeft.textContent = `已格式化 (+${res.added}/-${res.removed})`;
    } else {
      statusLeft.textContent = '代码格式已是规范状态';
    }
  });

  document.getElementById('btnCheck').addEventListener('click', async () => {
    const doc = getActiveCodeDoc();
    if (!doc) { window.DitSetStatus('请先打开或新建一个代码文件后再执行检查', 'warn'); return; }
    const r = await rpc.call('ide.check', { code: doc.text, path: doc.path, lang: doc.lang });
    const l = await rpc.call('ide.runtime.call', { action: 'lint', code: doc.text, lang: doc.lang });
    statusLeft.textContent = r.ok ? `编译检查通过 (${r.lang}, 警告=${(l && l.count) || 0})` : `发现 ${(r.diagnostics || []).length} 个编译错误`;
    if (l && l.warnings && l.warnings.length) {
      appendOutput(`[静态检查警告 · ${doc.path}]\n` + l.warnings.map((w) => `  L${w.line} [${w.rule}]: ${w.message}`).join('\n'), true);
      switchBottomTab('output');
    } else {
      switchBottomTab('problems');
    }
  });

  document.getElementById('btnDesigner').addEventListener('click', async () => {
    const next = !designerMode;
    showStage(next ? 'designer' : 'code');
    if (next) await designer.refresh();
  });

  document.getElementById('btnProfile').addEventListener('click', async () => {
    const doc = getActiveCodeDoc();
    if (!doc) { window.DitSetStatus('请先打开或新建一个代码文件后再执行性能剖析', 'warn'); return; }
    switchBottomTab('output');
    appendOutput(`▶ 正在剖析 ${doc.path} (${doc.lang})...`, true);
    const r = await rpc.call('ide.profile.jit', { code: doc.text, path: doc.path, lang: doc.lang });
    if (r && r.ok) {
      const j = r.jit || {};
      const g = r.gc || {};
      appendOutput(
        `[Tier B JIT 性能剖析 · ${r.lang} · jit=${r.jitActive}]\n` +
        `  耗时: ${Number(r.elapsedMs || 0).toFixed(2)} ms · 指令步数: ${r.steps || 0}\n` +
        `  JIT: compiles=${j.compilesOk || 0}, entries=${j.entries || 0}, deopts=${j.deopts || 0}, code=${j.codeBytes || 0} B\n` +
        `  GC: live=${g.liveBytes || 0} B, alloc=${g.totalAllocBytes || 0} B, gc=${g.collections || 0}` +
        (r.stdout ? `\n${r.stdout}` : ''),
        true
      );
      statusLeft.textContent = `剖析完成: ${Number(r.elapsedMs || 0).toFixed(2)} ms`;
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordRun({
          kind: 'profile',
          path: doc.path,
          projectId: activeProjectId,
          rootDir: doc.rootDir || activeProjectDir,
          lang: r.lang || doc.lang,
          ok: true,
          exitCode: 0,
          elapsedMs: Number(r.elapsedMs || 0),
          summary: `JIT=${j.compilesOk || 0} entries=${j.entries || 0} deopts=${j.deopts || 0} steps=${r.steps || 0}`
        });
      }
    } else {
      appendOutput(`✗ 剖析失败: ${(r && r.error) || 'failed'}`, true);
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordRun({
          kind: 'profile',
          path: doc.path,
          projectId: activeProjectId,
          rootDir: doc.rootDir || activeProjectDir,
          lang: doc.lang,
          ok: false,
          exitCode: 1,
          elapsedMs: 0,
          summary: (r && r.error) || 'profile failed'
        });
      }
    }
    runtimeMgr.refresh();
  });

  const buildModal = document.getElementById('buildModal');
  const bmScopeHint = document.getElementById('bmScopeHint');
  const bmPublishMode = document.getElementById('bmPublishMode');
  const bmPayloadFormat = document.getElementById('bmPayloadFormat');
  const bmTarget = document.getElementById('bmTarget');
  const bmSubsystem = document.getElementById('bmSubsystem');
  const bmOutDir = document.getElementById('bmOutDir');
  const btnBmBrowseOut = document.getElementById('btnBmBrowseOut');
  const bmIconInfo = document.getElementById('bmIconInfo');
  const btnBmPickIcon = document.getElementById('btnBmPickIcon');
  const btnBmClearIcon = document.getElementById('btnBmClearIcon');
  const btnBmEditProps = document.getElementById('btnBmEditProps');
  const bmPreloadWrap = document.getElementById('bmPreloadWrap');
  const bmAssetWrap = document.getElementById('bmAssetWrap');
  const bmPreloadList = document.getElementById('bmPreloadList');
  const bmAssetList = document.getElementById('bmAssetList');
  const bmInspectWrap = document.getElementById('bmInspectWrap');
  const bmInspectOut = document.getElementById('bmInspectOut');
  let lastBuiltExePath = '';
  let standaloneBuildIcon = '';

  const SCRIPT_EXT_RE = /\.(aardio|aarjit|aaspec|aau|lua|tl|star|bzl|js|mjs|php)$/i;
  const SKIP_BUNDLE_RE = /^(dist|runtime|\.git|node_modules)\//i;

  // Project Properties Modal (Shared/Isolated Runtime Mode + Executable Icon + Default Publish Mode)
  const projPropsModal = document.getElementById('projPropsModal');
  const ppRootHint = document.getElementById('ppRootHint');
  const ppName = document.getElementById('ppName');
  const ppLang = document.getElementById('ppLang');
  const ppEntry = document.getElementById('ppEntry');
  const ppMode = document.getElementById('ppMode');
  const ppIcon = document.getElementById('ppIcon');
  const ppPublishMode = document.getElementById('ppPublishMode');
  let reopenBuildAfterProps = false;

  async function openProjectPropsModal(returnToBuild) {
    if (!activeProjectDir) {
      statusLeft.textContent = '请先新建或打开一个项目目录再查看项目属性';
      return;
    }
    reopenBuildAfterProps = !!returnToBuild;
    const pr = await rpc.call('ide.runtime.call', { action: 'project_get_props', rootDir: activeProjectDir }).catch(() => null);
    const curTarget = runtimeMgr.getRunTarget();
    if (ppRootHint) ppRootHint.textContent = `项目目录：${activeProjectDir}`;
    if (ppName) ppName.value = (pr && pr.name) || activeProjectId || '';
    if (ppLang) ppLang.value = (pr && pr.lang) || 'aardio';
    if (ppEntry) ppEntry.value = (pr && pr.entry) || 'main.aardio';
    if (ppMode) ppMode.value = (curTarget && curTarget.mode) || (pr && pr.mode) || 'shared';
    if (ppIcon) ppIcon.value = (pr && pr.icon) || '';
    if (ppPublishMode) ppPublishMode.value = (pr && pr.publishMode) || 'single';
    if (projPropsModal) projPropsModal.classList.remove('hidden');
  }

  const btnProjProps = document.getElementById('btnProjProps');
  const btnTreeProjProps = document.getElementById('btnTreeProjProps');
  if (btnProjProps) btnProjProps.addEventListener('click', () => openProjectPropsModal(false));
  if (btnTreeProjProps) btnTreeProjProps.addEventListener('click', () => openProjectPropsModal(false));
  if (btnBmEditProps) {
    btnBmEditProps.addEventListener('click', () => {
      if (buildModal) buildModal.classList.add('hidden');
      openProjectPropsModal(true);
    });
  }
  const btnPpPickIcon = document.getElementById('btnPpPickIcon');
  if (btnPpPickIcon) {
    btnPpPickIcon.addEventListener('click', async () => {
      const r = await window.DitUtils.pickFile(rpc, {
        title: '选择可执行程序图标 (.ico)',
        filter: 'ico',
        extCsv: 'ico',
        initialDir: activeProjectDir
      });
      if (r && r.ok && r.path && ppIcon) {
        let p = String(r.path);
        const normRoot = activeProjectDir.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase() + '\\';
        if (p.replace(/\//g, '\\').toLowerCase().startsWith(normRoot)) {
          p = p.slice(normRoot.length).replace(/\\/g, '/');
        }
        ppIcon.value = p;
      }
    });
  }
  const btnPpClearIcon = document.getElementById('btnPpClearIcon');
  if (btnPpClearIcon) btnPpClearIcon.addEventListener('click', () => { if (ppIcon) ppIcon.value = ''; });
  const btnPpCancel = document.getElementById('btnPpCancel');
  if (btnPpCancel) btnPpCancel.addEventListener('click', () => { if (projPropsModal) projPropsModal.classList.add('hidden'); });
  if (projPropsModal) projPropsModal.addEventListener('click', (e) => { if (e.target === projPropsModal) projPropsModal.classList.add('hidden'); });
  const btnPpSave = document.getElementById('btnPpSave');
  if (btnPpSave) {
    btnPpSave.addEventListener('click', async () => {
      if (!activeProjectDir) return;
      const newName = (ppName ? ppName.value : '').trim() || activeProjectId || 'project';
      const newLang = (ppLang ? ppLang.value : 'aardio');
      const newEntry = (ppEntry ? ppEntry.value : '').trim() || 'main.aardio';
      const newMode = (ppMode && ppMode.value === 'isolated') ? 'isolated' : 'shared';
      const newIcon = (ppIcon ? ppIcon.value : '').trim();
      const newPubMode = (ppPublishMode && ppPublishMode.value === 'multi') ? 'multi' : 'single';
      const sr = await rpc.call('ide.runtime.call', {
        action: 'project_save_props',
        rootDir: activeProjectDir,
        name: newName,
        lang: newLang,
        entry: newEntry,
        mode: newMode,
        icon: newIcon,
        publishMode: newPubMode
      });
      if (projPropsModal) projPropsModal.classList.add('hidden');
      if (!sr || !sr.ok) {
        statusLeft.textContent = `保存项目属性失败: ${(sr && sr.error) || ''}`;
        return;
      }
      // If shared/isolated mode changed, switch live runtime session immediately!
      const prevMeta = runtimeMgr.getProject(activeProjectId);
      const oldMode = (prevMeta && prevMeta.mode) || runtimeMgr.getRunTarget().mode || 'shared';
      if (oldMode !== newMode) {
        const oldPid = activeProjectId;
        const lr = await runtimeMgr.launch({
          mode: newMode,
          projectId: newMode === 'shared' ? newName : '',
          rootDir: activeProjectDir,
          lang: newLang,
          label: newName,
          keepAlive: true
        });
        const nextPid = (lr && lr.projectId) || newName;
        const nextSid = (lr && lr.sessionId) || null;
        if (oldPid && oldPid !== nextPid) {
          const oldSp = projectSpaces.get(oldPid);
          if (oldSp) {
            projectSpaces.set(nextPid, oldSp);
            projectSpaces.delete(oldPid);
          }
          runtimeMgr.openProjects.delete(oldPid);
        }
        runtimeMgr.registerProject({
          projectId: nextPid,
          name: newName,
          rootDir: activeProjectDir,
          mode: newMode,
          lang: newLang,
          entry: newEntry
        });
        runtimeMgr.selectTarget(newMode, nextPid, nextSid, activeProjectDir);
      } else if (prevMeta) {
        prevMeta.name = newName;
        prevMeta.lang = newLang;
        prevMeta.entry = newEntry;
        await runtimeMgr.refresh();
      }
      statusLeft.textContent = `已保存项目属性（模式=${newMode === 'isolated' ? '独立' : '共享'}，图标=${sr.icon || '无图标'}，发布=${newPubMode === 'multi' ? '多文件' : '单文件'}）`;
      if (reopenBuildAfterProps) {
        reopenBuildAfterProps = false;
        const doc = getActiveCodeDoc();
        if (doc && buildModal) {
          buildModal.classList.remove('hidden');
          populateBuildFiles(doc);
        }
      }
    });
  }

  if (btnBmBrowseOut) {
    btnBmBrowseOut.addEventListener('click', async () => {
      const r = await window.DitUtils.pickFolder(rpc, {
        title: '选择可执行程序输出目录',
        initialDir: (bmOutDir && bmOutDir.value) || activeProjectDir || ''
      });
      if (r && r.ok && r.path && bmOutDir) bmOutDir.value = r.path;
    });
  }
  if (btnBmPickIcon) {
    btnBmPickIcon.addEventListener('click', async () => {
      const r = await window.DitUtils.pickFile(rpc, {
        title: '选择可执行程序图标 (.ico)',
        filter: 'ico',
        extCsv: 'ico',
        initialDir: activeProjectDir || ''
      });
      if (r && r.ok && r.path) {
        standaloneBuildIcon = r.path;
        if (bmIconInfo) {
          bmIconInfo.textContent = `程序图标：${standaloneBuildIcon}`;
          bmIconInfo.title = standaloneBuildIcon;
        }
      }
    });
  }
  if (btnBmClearIcon) {
    btnBmClearIcon.addEventListener('click', () => {
      standaloneBuildIcon = '';
      if (bmIconInfo) {
        bmIconInfo.textContent = '程序图标：无图标（默认）';
        bmIconInfo.title = '默认不嵌入图标';
      }
    });
  }

  let pendingBuildTarget = null;

  async function resolveBuildTarget(doc) {
    if (activeProjectDir) {
      const pr = await rpc.call('ide.runtime.call', { action: 'project_get_props', rootDir: activeProjectDir }).catch(() => null);
      let entry = (pr && pr.entry) ? String(pr.entry).trim().replace(/\\/g, '/') : '';
      if (!entry && doc && doc.rootDir === activeProjectDir) {
        entry = doc.path;
      }
      if (!entry) {
        const fsRes = await rpc.call('ide.runtime.call', { action: 'project_fs_all_files', rootDir: activeProjectDir }).catch(() => null);
        const all = (fsRes && fsRes.ok && Array.isArray(fsRes.files)) ? fsRes.files.map((f) => String(f).replace(/\\/g, '/')) : [];
        const mainCand = all.find((f) => /^main\.(aardio|aarjit|aau|lua|lua54|tl|star|js|php)$/i.test(f));
        entry = mainCand || all.find((f) => SCRIPT_EXT_RE.test(f)) || 'main.aardio';
      }
      const lang = (pr && pr.lang) || (doc && doc.path === entry ? doc.lang : inferLang(entry));
      return { rootDir: activeProjectDir, entry, lang, doc: (doc && doc.rootDir === activeProjectDir) ? doc : null };
    }
    if (!doc) return null;
    return { rootDir: '', entry: doc.path, lang: doc.lang, doc };
  }

  async function populateBuildFiles(targetInfo) {
    if (!bmPreloadList || !bmAssetList) return;
    if (bmInspectWrap) bmInspectWrap.classList.add('hidden');
    if (bmPayloadFormat) bmPayloadFormat.value = 'bytecode';
    const buildRoot = (targetInfo && targetInfo.rootDir) || '';
    const entryPath = (targetInfo && targetInfo.entry) || '';
    const entryLang = (targetInfo && targetInfo.lang) || 'aardio';
    const doc = targetInfo ? targetInfo.doc : null;

    if (!buildRoot) {
      // Standalone single-file packaging mode (no project required!)
      if (bmScopeHint && doc) {
        bmScopeHint.textContent = `单文件独立打包：${doc.path} (${doc.lang})${doc.isScratch ? ' [内存文件将自动暂存编译]' : ''} — 无需新建项目，自动按需裁剪引入必要 lib`;
      }
      if (bmPublishMode) bmPublishMode.value = 'single';
      if (bmOutDir && doc) {
        const savedDir = doc.savedFullPath ? doc.savedFullPath.replace(/[\\/][^\\/]+$/, '') : '';
        bmOutDir.value = '';
        bmOutDir.placeholder = savedDir ? `默认输出到：${savedDir}\\dist（或点击右侧浏览自定义）` : '默认输出到：桌面\\dit-dist（或点击右侧浏览自定义）';
      }
      if (bmIconInfo) {
        bmIconInfo.textContent = standaloneBuildIcon ? `程序图标：${standaloneBuildIcon}` : '程序图标：无图标（默认）';
        bmIconInfo.title = standaloneBuildIcon || '默认不嵌入图标，可点击右侧选择 .ico';
      }
      if (btnBmPickIcon) btnBmPickIcon.classList.remove('hidden');
      if (btnBmClearIcon) btnBmClearIcon.classList.remove('hidden');
      if (btnBmEditProps) btnBmEditProps.classList.add('hidden');
      if (bmPreloadWrap) bmPreloadWrap.classList.add('hidden');
      if (bmAssetWrap) bmAssetWrap.classList.add('hidden');
      bmPreloadList.innerHTML = '';
      bmAssetList.innerHTML = '';
      return;
    }

    if (bmScopeHint) {
      bmScopeHint.textContent = `项目打包：${activeProjectId || buildRoot} · 入口 ${entryPath} (${entryLang}) — 按项目打包并自动按需裁剪引入必要 lib`;
    }
    if (bmOutDir) bmOutDir.value = `${buildRoot}\\dist`;
    if (btnBmPickIcon) btnBmPickIcon.classList.add('hidden');
    if (btnBmClearIcon) btnBmClearIcon.classList.add('hidden');
    if (btnBmEditProps) btnBmEditProps.classList.remove('hidden');
    if (bmPreloadWrap) bmPreloadWrap.classList.remove('hidden');
    if (bmAssetWrap) bmAssetWrap.classList.remove('hidden');
    bmPreloadList.innerHTML = '<div class="muted">正在扫描项目文件...</div>';
    bmAssetList.innerHTML = '<div class="muted">正在扫描项目文件...</div>';

    const [r, pr] = await Promise.all([
      rpc.call('ide.runtime.call', { action: 'project_fs_all_files', rootDir: buildRoot }).catch(() => null),
      rpc.call('ide.runtime.call', { action: 'project_get_props', rootDir: buildRoot }).catch(() => null)
    ]);
    if (bmPublishMode && pr && pr.ok && pr.publishMode) {
      bmPublishMode.value = pr.publishMode === 'multi' ? 'multi' : 'single';
    }
    if (bmIconInfo) {
      const ico = (pr && pr.ok && pr.icon) ? pr.icon : '';
      bmIconInfo.textContent = ico ? `程序图标：${ico}` : '程序图标：无图标（默认）';
      bmIconInfo.title = ico || '默认不嵌入图标，可在项目属性中选择 .ico';
    }
    const files = ((r && r.ok && Array.isArray(r.files)) ? r.files : [])
      .map((f) => String(f).replace(/\\/g, '/'))
      .filter((f) => f && f !== entryPath && !SKIP_BUNDLE_RE.test(f) && !/^lib\//i.test(f) && !/\.exe$/i.test(f));

    const scripts = files.filter((f) => SCRIPT_EXT_RE.test(f));
    if (!scripts.length) {
      bmPreloadList.innerHTML = '<div class="muted">暂无其他脚本文件（项目 lib/ 中的依赖模块会自动按需分析并引入，无需勾选）</div>';
    } else {
      bmPreloadList.innerHTML = scripts.map((f) => {
        const autoCheck = /\.(lua|tl)$/i.test(f) && !/\bmain\./i.test(f) ? ' checked' : '';
        return `<label style="display:flex;align-items:center;gap:6px;padding:2px 0;cursor:pointer"><input type="checkbox" class="bm-preload-chk" value="${escHtml(f)}"${autoCheck}/><span>${escHtml(f)}</span></label>`;
      }).join('');
    }
    if (!files.length) {
      bmAssetList.innerHTML = '<div class="muted">暂无可附带资源/DLL 文件（放入项目目录的 .dll / .json / .txt / 图片等均可发布）</div>';
    } else {
      bmAssetList.innerHTML = files.map((f) => {
        const isDllOrData = /\.(dll|so|json|toml|txt|csv|xml|html|css|png|db|sqlite)$/i.test(f) && !/^dit\.toml$/i.test(f);
        return `<label style="display:flex;align-items:center;gap:6px;padding:2px 0;cursor:pointer"><input type="checkbox" class="bm-asset-chk" value="${escHtml(f)}"${isDllOrData ? ' checked' : ''}/><span>${escHtml(f)}</span></label>`;
      }).join('');
    }
  }

  document.getElementById('btnBuild').addEventListener('click', async () => {
    const targetInfo = await resolveBuildTarget(getActiveCodeDoc());
    if (!targetInfo) {
      window.DitSetStatus('未打开项目，单文件打包请先打开或新建一个代码文件（可点击标签栏 ➕）', 'warn');
      return;
    }
    pendingBuildTarget = targetInfo;
    if (buildModal) buildModal.classList.remove('hidden');
    populateBuildFiles(targetInfo);
  });
  document.getElementById('btnBmCancel').addEventListener('click', () => buildModal.classList.add('hidden'));
  buildModal.addEventListener('click', (e) => { if (e.target === buildModal) buildModal.classList.add('hidden'); });
  const btnBmInspect = document.getElementById('btnBmInspect');
  if (btnBmInspect) {
    btnBmInspect.addEventListener('click', async () => {
      const doc = getActiveCodeDoc();
      const buildRoot = activeProjectDir || (doc && doc.rootDir) || '';
      if (bmInspectWrap) bmInspectWrap.classList.remove('hidden');
      if (bmInspectOut) bmInspectOut.textContent = '正在执行 dit build --inspect 校验内嵌清单与 CRC-32...';
      const ir = await rpc.call('ide.runtime.call', {
        action: 'project_inspect_exe',
        path: lastBuiltExePath || '',
        rootDir: buildRoot || ''
      });
      if (ir && ir.ok) {
        if (bmInspectOut) bmInspectOut.textContent = `✓ ${ir.path}\n${ir.output || ''}`;
        appendOutput(`🔍 [DITPK01 检验通过] ${ir.path}\n${ir.output || ''}`, true);
      } else {
        const msg = (ir && ir.error) || '未找到可检验的单文件 EXE（仅单文件模式支持 DITPK01 CRC 检验）';
        if (bmInspectOut) bmInspectOut.textContent = `✗ ${msg}`;
      }
    });
  }
  document.getElementById('btnBmBuild').addEventListener('click', async () => {
    const targetInfo = pendingBuildTarget || (await resolveBuildTarget(getActiveCodeDoc()));
    if (!targetInfo) { window.DitSetStatus('未打开项目，单文件打包请先打开一个代码文件', 'warn'); return; }
    const doc = targetInfo.doc || getActiveCodeDoc();
    const publishMode = (bmPublishMode && bmPublishMode.value === 'multi') ? 'multi' : 'single';
    const payloadFormat = (bmPayloadFormat && bmPayloadFormat.value === 'source') ? 'source' : 'bytecode';
    const requestedTarget = (bmTarget && bmTarget.value) || 'auto';
    const target = (requestedTarget === 'auto' && currentRuntimeArch === 'x86') ? 'win-x86' : requestedTarget;
    const subsystem = (bmSubsystem && bmSubsystem.value) || 'auto';
    const outDir = (bmOutDir && bmOutDir.value.trim()) || '';
    const buildRoot = targetInfo.rootDir || '';
    const entryPath = targetInfo.entry || (doc ? doc.path : '');
    const entryLang = targetInfo.lang || (doc ? doc.lang : 'aardio');
    const preloads = buildRoot ? Array.from(document.querySelectorAll('.bm-preload-chk:checked')).map((el) => el.value) : [];
    const assets = buildRoot ? Array.from(document.querySelectorAll('.bm-asset-chk:checked')).map((el) => el.value) : [];
    buildModal.classList.add('hidden');
    if (buildRoot) {
      await saveAll();
    } else if (doc && doc.dirty && !doc.isScratch && doc.savedFullPath) {
      await saveActive();
    }
    switchBottomTab('output');
    const modeLbl = publishMode === 'multi' ? '多文件模式 (DITDIR01)' : '单文件模式 (DITPK01)';
    const fmtLbl = payloadFormat === 'source' ? '源码' : '编译字节码';
    appendOutput(`▶ 正在发布 [${modeLbl} · ${fmtLbl}] (${entryPath} · target=${target} · subsys=${subsystem}${buildRoot ? '' : ' · 单文件独立打包'})...`, true);
    const req = {
      action: 'project_build',
      rootDir: buildRoot,
      entry: entryPath,
      fullPath: (!buildRoot && doc && doc.savedFullPath) ? doc.savedFullPath : '',
      code: (!buildRoot && doc && (doc.isScratch || doc.dirty || !doc.savedFullPath)) ? doc.text : null,
      outDir,
      lang: entryLang,
      target,
      subsystem,
      publishMode,
      payloadFormat,
      preloads,
      assets,
      name: buildRoot ? (activeProjectId || '') : ''
    };
    if (!buildRoot) req.icon = standaloneBuildIcon;
    const r = await rpc.call('ide.runtime.call', req);
    if (r && r.ok) {
      lastBuiltExePath = publishMode === 'single' ? (r.outPath || '') : '';
      const locLine = r.outDir ? `  发布目录: ${r.outDir}\n  启动程序: ${r.outPath}` : `  输出文件: ${r.outPath}`;
      appendOutput(
        `✓ [${modeLbl} · ${fmtLbl} 发布成功 · ${Number(r.elapsedMs || 0).toFixed(0)} ms]\n` +
        `${locLine} (${(Number(r.totalBytes || 0) / 1024).toFixed(1)} KB)\n` +
        `  目标: ${r.target} · 子系统: ${r.subsystem || subsystem} · 图标: ${r.icon || '无图标'} · 入口: ${r.entry} (${r.lang})\n` +
        `  精简依赖: 按需引入 ${r.libCount || 0} 个 lib · 编译字节码 ${r.compiledCount || 0} 个 · 总文件 ${r.fileCount || 1} 个`,
        true
      );
      statusLeft.textContent = `发布完成: ${r.outDir || r.outPath}`;
      historyMgr.recordRun({ kind: 'build', path: entryPath, projectId: activeProjectId, rootDir: buildRoot, lang: entryLang, ok: true, exitCode: 0, elapsedMs: r.elapsedMs || 0, summary: `[${publishMode}/${payloadFormat}] ${r.target} -> ${r.outDir || r.outPath}` });
      if (buildRoot) await refreshProjectExplorer();
    } else {
      appendOutput(`✗ 发布失败: ${(r && r.error) || 'unknown error'}`, true);
      statusLeft.textContent = `发布失败: ${entryPath}`;
      historyMgr.recordRun({ kind: 'build', path: entryPath, projectId: activeProjectId, rootDir: buildRoot, lang: entryLang, ok: false, exitCode: 1, elapsedMs: (r && r.elapsedMs) || 0, summary: (r && r.error) || 'build failed' });
    }
  });

  document.getElementById('btnTheme').addEventListener('click', () => {
    document.body.classList.toggle('theme-light');
    document.body.classList.toggle('theme-dark');
    const isLight = document.body.classList.contains('theme-light');
    if (typeof settingsStore !== 'undefined' && settingsStore) settingsStore.set('theme', isLight ? 'light' : 'dark');
  });

  // Topbar P0-P2 Action Buttons
  const btnFindTop = document.getElementById('btnFind');
  if (btnFindTop) btnFindTop.addEventListener('click', () => editor.openFind(false));
  const btnDebugTop = document.getElementById('btnDebug');
  if (btnDebugTop) {
    btnDebugTop.addEventListener('click', () => {
      toggleSideDrawer('debug');
      if (typeof debuggerUi !== 'undefined' && debuggerUi) debuggerUi.start(false);
    });
  }
  const btnSplitTop = document.getElementById('btnSplitEditor');
  if (btnSplitTop) {
    btnSplitTop.addEventListener('click', () => {
      if (typeof splitEditor !== 'undefined' && splitEditor) {
        const on = splitEditor.toggle();
        btnSplitTop.classList.toggle('active', on);
      }
    });
  }
  const btnPalTop = document.getElementById('btnCmdPalette');
  if (btnPalTop) {
    btnPalTop.addEventListener('click', () => {
      if (typeof cmdPalette !== 'undefined' && cmdPalette) cmdPalette.open('commands');
    });
  }

  langSelect.addEventListener('change', () => {
    const doc = getActiveCodeDoc();
    if (!doc) {
      statusLeft.textContent = `已选语言解析器: ${langSelect.value}（点击标签栏 ➕ 将新建对应语言的临时文件）`;
      return;
    }
    doc.lang = langSelect.value;
    doc.langManual = true;
    if (doc.isScratch) {
      const info = SCRATCH_LANG_INFO[doc.lang];
      if (info) {
        const dotIdx = doc.path.lastIndexOf('.');
        const stem = dotIdx > 0 ? doc.path.slice(0, dotIdx) : doc.path;
        let nextName = `${stem}.${info.ext}`;
        if (nextName !== doc.path && tabs.has(nextName)) {
          nextName = nextScratchFileName(info.ext);
        }
        if (nextName !== doc.path) {
          const oldKey = doc.tabKey || doc.path;
          tabs.delete(oldKey);
          doc.path = nextName;
          doc.tabKey = nextName;
          doc.uri = pathToUri(nextName);
          tabs.set(nextName, doc);
          const sp = getSpace(activeProjectId);
          sp.keys = sp.keys.map((k) => (k === oldKey ? nextName : k));
          if (sp.activeKey === oldKey) sp.activeKey = nextName;
          if (activeKey === oldKey) activeKey = nextName;
        }
        if (isDefaultScratchContent(doc.text)) {
          doc.text = info.code;
          if ((doc.tabKey || doc.path) === activeKey) editor.setValue(doc.text, doc.diagnostics);
        }
        renderTabs();
        if (typeof splitEditor !== 'undefined' && splitEditor) splitEditor.refreshDocList();
        statusLeft.textContent = `临时文件已随解析器切换为 ${doc.path} (${doc.lang})`;
      }
    }
    updateLangPill(doc);
    editor.renderHighlight();
    ai.updateContextBadge(doc.path, doc.lang);
    reopenLspDoc(doc);
  });

  langAutoBadge.addEventListener('click', () => {
    const doc = getActiveCodeDoc();
    if (doc) detectAndApplyLang(doc, true);
  });

  // File Tree Drawer (100% pure-aardio scoped project FS with full CRUD: New Folder / Rename / Delete / Copy Path / Reveal!)
  async function loadDir(rel, container, depth) {
    if (!activeProjectDir || !container) return false;
    const r = await rpc.call('ide.runtime.call', {
      action: 'project_fs_list',
      rootDir: activeProjectDir,
      rel: rel || ''
    }).catch((err) => ({ ok: false, error: String(err && err.message || err) }));
    if (!r || !r.ok) {
      statusLeft.textContent = `展开目录失败: ${(r && r.error) || rel || activeProjectDir}`;
      return false;
    }
    container.innerHTML = '';
    for (const e of (r.entries || [])) {
      const childPath = rel ? `${rel}/${e.name}` : e.name;
      const row = document.createElement('div');
      row.className = 'tree-row';
      row.style.paddingLeft = `${10 + depth * 12}px`;
      const tag = e.isDir ? null : fileLangTag(e.name);
      const labelSpan = document.createElement('span');
      labelSpan.className = 'truncate';
      labelSpan.style.flex = '1';
      labelSpan.textContent = e.isDir ? `▸ ${e.name}` : `  ${formatDisplayFileName(childPath)}`;
      row.appendChild(labelSpan);
      if (tag) {
        const tEl = document.createElement('span');
        tEl.className = `file-lang-tag ${tag.cls}`;
        tEl.textContent = tag.label;
        row.appendChild(tEl);
      }
      const acts = document.createElement('span');
      acts.className = 'tree-row-acts';
      acts.innerHTML = (e.isDir ? '<button class="tree-act-btn" data-fa="new" title="在此目录新建文件">+</button>' : '') +
        '<button class="tree-act-btn" data-fa="rename" title="重命名">✎</button>' +
        '<button class="tree-act-btn" data-fa="copy" title="复制路径">📋</button>' +
        '<button class="tree-act-btn" data-fa="reveal" title="在资源管理器中定位">↗</button>' +
        '<button class="tree-act-btn danger" data-fa="delete" title="删除">🗑</button>';
      acts.addEventListener('click', async (ev) => {
        ev.stopPropagation();
        const b = ev.target.closest('[data-fa]');
        if (!b) return;
        const fa = b.dataset.fa;
        if (fa === 'new') {
          openNewFileModal(childPath);
        } else if (fa === 'rename') {
          const next = window.prompt('重命名为（项目内相对路径）:', childPath);
          if (!next || next.trim() === childPath) return;
          const rr = await rpc.call('ide.runtime.call', {
            action: 'project_fs_rename',
            rootDir: activeProjectDir,
            oldRel: childPath,
            newRel: next.trim()
          });
          if (rr && rr.ok) {
            statusLeft.textContent = `已重命名: ${childPath} → ${next.trim()}`;
            await refreshProjectExplorer();
          } else {
            statusLeft.textContent = `重命名失败: ${(rr && rr.error) || ''}`;
          }
        } else if (fa === 'copy') {
          const full = `${activeProjectDir}\\${childPath.replace(/\//g, '\\')}`;
          try { await navigator.clipboard.writeText(full); } catch (_) {}
          statusLeft.textContent = `已复制路径: ${full}`;
        } else if (fa === 'reveal') {
          await rpc.call('ide.runtime.call', { action: 'project_fs_reveal', rootDir: activeProjectDir, rel: childPath });
        } else if (fa === 'delete') {
          if (!window.confirm(`确定永久删除 "${childPath}"${e.isDir ? ' 及其所有子文件' : ''} 吗？`)) return;
          const dr = await rpc.call('ide.runtime.call', { action: 'project_fs_delete', rootDir: activeProjectDir, rel: childPath });
          if (dr && dr.ok) {
            const tabKey = `${activeProjectId}:${childPath}`;
            if (tabs.has(tabKey)) closeTab(tabKey, true);
            statusLeft.textContent = `已删除: ${childPath}`;
            await refreshProjectExplorer();
          } else {
            statusLeft.textContent = `删除失败: ${(dr && dr.error) || ''}`;
          }
        }
      });
      row.appendChild(acts);
      container.appendChild(row);
      if (e.isDir) {
        const sub = document.createElement('div');
        sub.style.display = 'none';
        container.appendChild(sub);
        let loaded = false;
        row.addEventListener('click', async () => {
          const open = sub.style.display !== 'none';
          if (open) {
            sub.style.display = 'none';
            labelSpan.textContent = `▸ ${e.name}`;
            return;
          }
          sub.style.display = 'block';
          labelSpan.textContent = `▾ ${e.name}`;
          if (!loaded) {
            const ok = await loadDir(childPath, sub, depth + 1);
            if (ok) {
              loaded = true;
            } else {
              sub.style.display = 'none';
              labelSpan.textContent = `▸ ${e.name}`;
            }
          }
        });
      } else {
        row.draggable = true;
        row.title = `${childPath}（点击打开 · 拖入左侧 AI 附加上下文 · 拖入分屏对照）`;
        row.addEventListener('dragstart', (ev) => {
          ev.dataTransfer.setData('application/x-dit-file', JSON.stringify({ rel: childPath, rootDir: activeProjectDir }));
          ev.dataTransfer.effectAllowed = 'copy';
        });
        row.addEventListener('click', () => openFile(childPath));
      }
    }
    return true;
  }
  document.getElementById('btnRefreshTree').addEventListener('click', () => refreshProjectExplorer());
  const btnNewFolder = document.getElementById('btnNewFolder');
  if (btnNewFolder) {
    btnNewFolder.addEventListener('click', async () => {
      if (!activeProjectDir) { statusLeft.textContent = '请先打开项目目录'; return; }
      const rel = window.prompt('新建文件夹（项目内相对路径，如 src/utils）:', 'src');
      if (!rel || !rel.trim()) return;
      const r = await rpc.call('ide.runtime.call', { action: 'project_fs_mkdir', rootDir: activeProjectDir, rel: rel.trim() });
      statusLeft.textContent = r && r.ok ? `已创建文件夹: ${rel.trim()}` : `创建失败: ${(r && r.error) || ''}`;
      await refreshProjectExplorer();
    });
  }
  const btnRevealRoot = document.getElementById('btnRevealRoot');
  if (btnRevealRoot) {
    btnRevealRoot.addEventListener('click', async () => {
      if (!activeProjectDir) { statusLeft.textContent = '请先打开项目目录'; return; }
      await rpc.call('ide.runtime.call', { action: 'project_fs_reveal', rootDir: activeProjectDir, rel: '' });
    });
  }
  const newFileModal = document.getElementById('newFileModal');
  const nfDir = document.getElementById('nfDir');
  const nfName = document.getElementById('nfName');
  const btnNfBrowse = document.getElementById('btnNfBrowse');

  async function openNewFileModal(initialSubdir) {
    if (!newFileModal) return;
    const curLang = (langSelect && langSelect.value) || 'aardio';
    const ext = (SCRATCH_LANG_INFO[curLang] && SCRATCH_LANG_INFO[curLang].ext) || 'aardio';
    if (nfDir) {
      if (activeProjectDir) {
        const sub = String(initialSubdir || '').replace(/\//g, '\\').replace(/^\\+|\\+$/g, '');
        nfDir.value = sub ? `${activeProjectDir.replace(/[\\/]+$/, '')}\\${sub}` : activeProjectDir;
      } else if (!nfDir.value.trim()) {
        const base = await runtimeMgr._ensureDefaultBase();
        nfDir.value = base || '';
      }
    }
    if (nfName) {
      nfName.value = `demo.${ext}`;
    }
    newFileModal.classList.remove('hidden');
    if (nfName) {
      nfName.focus();
      const dot = nfName.value.lastIndexOf('.');
      nfName.setSelectionRange(0, dot > 0 ? dot : nfName.value.length);
    }
  }

  if (btnNfBrowse) {
    btnNfBrowse.addEventListener('click', async () => {
      const r = await window.DitUtils.pickFolder(rpc, {});
      if (r && r.ok && r.path && nfDir) {
        nfDir.value = r.path;
      }
    });
  }

  document.getElementById('btnNewFile').addEventListener('click', () => {
    openNewFileModal('');
  });
  document.getElementById('btnNfCancel').addEventListener('click', () => newFileModal.classList.add('hidden'));
  newFileModal.addEventListener('click', (e) => { if (e.target === newFileModal) newFileModal.classList.add('hidden'); });
  const doCreateFile = async () => {
    const rawDir = (nfDir ? nfDir.value : '').trim().replace(/[\\/]+$/, '');
    const name = (nfName ? nfName.value : '').trim();
    if (!name) {
      statusLeft.textContent = '请输入文件名';
      if (nfName) nfName.focus();
      return;
    }
    newFileModal.classList.add('hidden');
    const lo = name.toLowerCase();
    let initCode = 'io.print("hello aardio");\n';
    if (lo.endsWith('.lua') || lo.endsWith('.lua54')) initCode = 'print("hello lua")\n';
    else if (lo.endsWith('.tl')) initCode = 'local msg: string = "hello teal"\nprint(msg)\n';
    else if (lo.endsWith('.star') || lo.endsWith('.bzl')) initCode = 'print("hello starlark")\n';
    else if (lo.endsWith('.js') || lo.endsWith('.mjs')) initCode = 'console.log("hello js");\n';
    else if (lo.endsWith('.php') || lo.endsWith('.phtml')) initCode = '<?php\necho "hello php 8\\n";\n';

    // Check if target directory is inside the active project directory
    if (activeProjectDir && rawDir) {
      const normRoot = activeProjectDir.replace(/[\\/]+$/, '').replace(/\//g, '\\').toLowerCase();
      const normDir = rawDir.replace(/\//g, '\\').toLowerCase();
      if (normDir === normRoot || normDir.startsWith(normRoot + '\\')) {
        const subRel = normDir === normRoot ? '' : rawDir.slice(activeProjectDir.replace(/[\\/]+$/, '').length + 1).replace(/\\/g, '/');
        const rel = subRel ? `${subRel}/${name.replace(/\\/g, '/')}` : name.replace(/\\/g, '/');
        const wr = await rpc.call('ide.runtime.call', {
          action: 'project_fs_write',
          rootDir: activeProjectDir,
          rel,
          content: initCode
        });
        if (!wr || !wr.ok) {
          statusLeft.textContent = `创建文件失败: ${(wr && wr.error) || rel}`;
          return;
        }
        await refreshProjectExplorer();
        await openFile(rel);
        return;
      }
    }

    // Outside project or no project open: create real file at chosen path (or pop native Save As if path empty)
    const isPosixDir = rawDir.startsWith('/');
    const sep = isPosixDir ? '/' : '\\';
    const cleanName = isPosixDir ? name.replace(/\\/g, '/') : name.replace(/\//g, '\\');
    const fullTarget = rawDir ? `${rawDir}${sep}${cleanName}` : '';
    const sr = await rpc.call('ide.runtime.call', {
      action: 'scratch_save_as',
      fullPath: fullTarget,
      suggestedName: name,
      content: initCode,
      createNew: true
    });
    if (sr && sr.ok) {
      const normPath = String(sr.fullPath || fullTarget || name).replace(/\\/g, '/');
      const fileLang = inferLang(normPath);
      openCodeBuffer(normPath, initCode, fileLang, false, { savedFullPath: sr.fullPath });
      if (typeof historyMgr !== 'undefined' && historyMgr) {
        historyMgr.recordFile({ path: sr.name || name, rootDir: sr.dir || rawDir, projectId: '', lang: fileLang });
      }
      statusLeft.textContent = `已创建文件: ${sr.fullPath}`;
    } else if (!sr || !sr.cancelled) {
      statusLeft.textContent = `创建文件失败: ${(sr && sr.error) || name}`;
    }
  };
  document.getElementById('btnNfCreate').addEventListener('click', doCreateFile);
  if (nfName) nfName.addEventListener('keydown', (e) => { if (e.key === 'Enter') doCreateFile(); if (e.key === 'Escape') newFileModal.classList.add('hidden'); });
  if (nfDir) nfDir.addEventListener('keydown', (e) => { if (e.key === 'Enter') doCreateFile(); if (e.key === 'Escape') newFileModal.classList.add('hidden'); });

  // L1 Docs Drawer — clicking opens rendered Markdown tab in MAIN editor area!
  async function loadDocsList() {
    const r = await rpc.call('ide.doc.list', {});
    const list = document.getElementById('docList');
    list.innerHTML = '';
    for (const d of (r.docs || [])) {
      const row = document.createElement('div');
      row.className = 'tree-row';
      row.innerHTML = `<span class="kind">${escHtml(d.category)}</span><span class="truncate">${escHtml(d.docId)}</span>`;
      row.addEventListener('click', () => openDocTab(d.docId));
      list.appendChild(row);
    }
  }

  async function runDocSearch(q) {
    if (!q) { await loadDocsList(); return; }
    const r = await rpc.call('ide.doc.search', { query: q, maxResults: 15 });
    const list = document.getElementById('docList');
    list.innerHTML = '';
    for (const m of (r.matches || [])) {
      const row = document.createElement('div');
      row.className = 'tree-row';
      row.innerHTML = `<span class="kind">L${m.line}</span><span class="truncate">${escHtml(m.docId)} · ${escHtml(m.section)}</span>`;
      row.addEventListener('click', () => openDocTab(m.docId, m.section));
      list.appendChild(row);
    }
  }

  document.getElementById('docSearchInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') runDocSearch(e.target.value.trim());
  });

  // Multi-Language REPL
  async function ensureRepl() {
    if (replSessionId) return replSessionId;
    const r = await rpc.call('session.open', { lang: 'lua', projectId: replProjectId || '' });
    replSessionId = r.sessionId;
    await runtimeMgr.refresh();
    return replSessionId;
  }
  document.getElementById('btnReplRun').addEventListener('click', async () => {
    const inp = document.getElementById('replInput');
    const code = inp.value.trim();
    if (!code) return;
    inp.value = '';
    historyMgr.recordReplCommand(code);
    const lang = document.getElementById('replLang').value;
    const sid = await ensureRepl();
    const r = await rpc.call('session.eval', { sessionId: sid, lang, code });
    replLog.textContent += `[${replProjectId || '临时'}·${lang}] > ${code}\n`;
    if (r.stdout) replLog.textContent += r.stdout;
    if (r.results && r.results.length) replLog.textContent += `=> ${JSON.stringify(r.results)}\n`;
    if (!r.ok) replLog.textContent += `ERR: ${r.error}\n`;
    replLog.scrollTop = replLog.scrollHeight;
    runtimeMgr.refresh();
  });
  document.getElementById('replInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      document.getElementById('btnReplRun').click();
    } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const prev = historyMgr.navigateRepl(e.key === 'ArrowUp' ? -1 : 1);
      if (prev != null) {
        e.preventDefault();
        e.target.value = prev;
        e.target.setSelectionRange(prev.length, prev.length);
      }
    }
  });
  document.getElementById('btnReplReset').addEventListener('click', async () => {
    if (replSessionId) await rpc.call('session.reset', { sessionId: replSessionId });
    replLog.textContent = `(已重置 ${replProjectId})\n`;
    runtimeMgr.refresh();
  });

  // ============================================================
  // P0-P2 Standard IDE Workbench Modules (100% Pure Source!)
  // ============================================================
  const settingsStore = new window.DitSettingsStore(rpc);

  const debuggerUi = new window.DitDebugger(rpc, {
    getActiveDoc: () => getActiveCodeDoc(),
    getProjectDir: () => activeProjectDir,
    saveActive,
    onStatus: (msg) => { statusLeft.textContent = msg; },
    onOutput: (msg, withTs) => {
      switchBottomTab('output');
      appendOutput(msg, withTs !== false);
    },
    onDebugLocation: (filePath, line1) => {
      editor.setDebugLocation(filePath, line1);
      if (line1 > 0) editor.jumpToLine(line1);
    },
    onBreakpointsChanged: () => editor.renderGutter(),
    openAt: async (relPath, line1, col1) => {
      await openFile(relPath);
      editor.jumpToLine(line1, col1);
    }
  });

  const projSearch = new window.DitProjectSearch(rpc, {
    getProjectDir: () => activeProjectDir,
    openAt: async (relPath, line1, col1) => {
      await openFile(relPath);
      editor.jumpToLine(line1, col1);
    }
  });

  const gitPanel = new window.DitGitPanel(rpc, {
    getProjectDir: () => activeProjectDir,
    onStatus: (msg) => { statusLeft.textContent = msg; },
    openDiff: (title, headText, workText, rel) => {
      if (document.body.classList.contains('layout-ai')) setWorkspaceView('split');
      diffReviewer.open(title, headText, workText, `${activeProjectId}:${rel}`);
    }
  });

  const terminal = new window.DitTerminal(rpc, {
    getProjectDir: () => activeProjectDir
  });

  const splitEditor = new window.DitSplitEditor({
    getCodeDocs: () => {
      const out = [];
      for (const [key, item] of tabs.entries()) {
        if (item && item.kind === 'code') {
          out.push({ key, path: item.path, dirty: item.dirty, isPrimary: key === activeKey });
        }
      }
      return out;
    },
    getDocByKey: (key) => tabs.get(key) || null,
    onEditDoc: (key, newText) => {
      const doc = tabs.get(key);
      if (!doc || doc.kind !== 'code') return;
      doc.text = newText;
      doc.dirty = true;
      renderTabs();
      notifyLspChange(doc);
      if (key === activeKey) editor.setValue(newText, doc.diagnostics, true);
    },
    onSaveDoc: async (key) => {
      const doc = tabs.get(key);
      if (doc) await saveDoc(doc, false);
    }
  });

  // Auto-Save & Word Wrap status bar toggles (disk-persisted via settingsStore)
  const btnAutoSave = document.getElementById('btnAutoSave');
  const btnWordWrap = document.getElementById('btnWordWrap');
  function applyAutoSavePref(on, persist) {
    autoSaveEnabled = !!on;
    if (btnAutoSave) {
      btnAutoSave.textContent = autoSaveEnabled ? '自动保存: 开' : '自动保存: 关';
      btnAutoSave.classList.toggle('ok', autoSaveEnabled);
    }
    if (persist) settingsStore.set('autoSave', autoSaveEnabled);
  }
  function applyWordWrapPref(on, persist) {
    editor.setWordWrap(!!on);
    if (btnWordWrap) {
      btnWordWrap.textContent = on ? '换行: 开' : '换行: 关';
      btnWordWrap.classList.toggle('ok', !!on);
    }
    if (persist) settingsStore.set('wordWrap', !!on);
  }
  function toggleWordWrapPref() { applyWordWrapPref(!editor.wordWrap, true); }
  if (btnAutoSave) btnAutoSave.addEventListener('click', () => applyAutoSavePref(!autoSaveEnabled, true));

  // Custom IDE Context Menu Controller (disables browser Back/Reload/Inspect menu everywhere)
  function getLine1AtTextareaY(ta, clientY) {
    if (!ta) return 1;
    const rect = ta.getBoundingClientRect();
    const relY = clientY - rect.top + ta.scrollTop - 8;
    const total = Math.max(1, String(ta.value || '').split('\n').length);
    return Math.max(1, Math.min(total, Math.floor(relY / 20) + 1));
  }

  function showCodeEditorContextMenu(x, y, textareaEl, doc, line1, isSplit) {
    const mutateHook = (phase) => {
      if (!isSplit) {
        if (phase === 'before') editor.pushUndoSnapshot(false);
        else {
          editor.pushUndoSnapshot(false);
          editor.renderHighlight();
          editor.renderGutter();
          if (editor.hooks.onInput) editor.hooks.onInput(textareaEl.value);
        }
      } else if (phase === 'after' && doc) {
        doc.text = textareaEl.value;
        doc.dirty = true;
        renderTabs();
        notifyLspChange(doc);
        splitEditor._renderHl();
        if ((doc.tabKey || doc.path) === activeKey) editor.setValue(doc.text, doc.diagnostics, true);
      }
    };
    const editItems = window.DitUtils.buildTextInputMenuItems(textareaEl, mutateHook);
    const hasBp = !!(doc && line1 > 0 && debuggerUi.getBreakpointsForDoc(doc).has(line1));
    const tabKey = (doc && (doc.tabKey || doc.path)) || activeKey;
    const menuItems = [
      ...editItems,
      { sep: true },
      {
        label: hasBp ? `⚪ 移除断点 (第 ${line1} 行)` : `🔴 插入断点 (第 ${line1} 行)`,
        disabled: !doc,
        fn: () => {
          if (!doc) return;
          debuggerUi.toggleBreakpoint(doc, line1);
          editor.renderGutter();
        }
      },
      { sep: true },
      {
        label: '▶ 运行当前文件',
        shortcut: 'F5',
        disabled: !doc,
        fn: () => {
          if (isSplit && doc) switchTab(tabKey);
          runActive();
        }
      },
      {
        label: '🔎 跳转到行...',
        shortcut: 'Ctrl+G',
        disabled: !doc || isSplit,
        fn: () => {
          if (typeof cmdPalette !== 'undefined' && cmdPalette) cmdPalette.open('line');
        }
      },
      { sep: true },
      {
        label: '💾 保存当前文件',
        shortcut: 'Ctrl+S',
        disabled: !doc,
        fn: () => (isSplit && doc ? saveDoc(doc, false) : saveActive())
      },
      {
        label: '✕ 关闭当前标签',
        disabled: !tabKey,
        fn: () => { if (tabKey) closeTab(tabKey); }
      },
      {
        label: '关闭其他标签',
        disabled: !tabKey,
        fn: () => { if (tabKey) closeOtherTabs(tabKey); }
      }
    ];
    window.DitUtils.showContextMenu(x, y, menuItems);
  }

  document.addEventListener('contextmenu', (e) => {
    if (e.defaultPrevented) return;
    e.preventDefault();
    const target = e.target;
    if (!target) {
      window.DitUtils.closeContextMenu();
      return;
    }
    const gutterLine = target.closest && target.closest('.gline[data-line]');
    if (target === editor.input || target === editor.gutter || gutterLine) {
      const doc = getActiveCodeDoc();
      const ln = gutterLine
        ? Math.max(1, Number(gutterLine.dataset.line) || 1)
        : getLine1AtTextareaY(editor.input, e.clientY);
      showCodeEditorContextMenu(e.clientX, e.clientY, editor.input, doc, ln, false);
      return;
    }
    if (splitEditor && splitEditor.input && target === splitEditor.input) {
      const doc = splitEditor.docKey ? tabs.get(splitEditor.docKey) : null;
      const ln = getLine1AtTextareaY(splitEditor.input, e.clientY);
      showCodeEditorContextMenu(e.clientX, e.clientY, splitEditor.input, doc, ln, true);
      return;
    }
    if (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT') {
      window.DitUtils.showContextMenu(e.clientX, e.clientY, window.DitUtils.buildTextInputMenuItems(target));
      return;
    }
    const sel = window.getSelection ? String(window.getSelection().toString() || '') : '';
    if (sel.trim().length > 0) {
      window.DitUtils.showContextMenu(e.clientX, e.clientY, [
        { label: '📋 复制', shortcut: 'Ctrl+C', fn: () => window.DitUtils.clipboardCopy(sel) }
      ]);
      return;
    }
    window.DitUtils.closeContextMenu();
  });
  if (btnWordWrap) btnWordWrap.addEventListener('click', () => toggleWordWrapPref());

  // Keyboard Shortcuts Cheat Sheet Modal
  const shortcutsModal = document.getElementById('shortcutsModal');
  const openShortcutsModal = () => { if (shortcutsModal) shortcutsModal.classList.remove('hidden'); };
  const closeShortcutsModal = () => { if (shortcutsModal) shortcutsModal.classList.add('hidden'); };
  const btnShortcuts = document.getElementById('btnShortcuts');
  const btnShortcutsClose = document.getElementById('btnShortcutsClose');
  if (btnShortcuts) btnShortcuts.addEventListener('click', openShortcutsModal);
  if (btnShortcutsClose) btnShortcutsClose.addEventListener('click', closeShortcutsModal);
  if (shortcutsModal) shortcutsModal.addEventListener('click', (e) => { if (e.target === shortcutsModal) closeShortcutsModal(); });

  // Unified Command Palette (Ctrl+Shift+P / Ctrl+P / Ctrl+G)
  const cmdPalette = new window.DitCommandPalette(rpc, {
    getProjectDir: () => activeProjectDir,
    openFile: (rel) => openFile(rel),
    jumpToLine: (ln, col) => editor.jumpToLine(ln, col),
    getCommands: () => [
      { icon: '➕', title: '新建临时文件 (New1.* · 随解析器调整后缀)', shortcut: 'Ctrl+N', keywords: 'new scratch file temp', run: () => createScratchFile(langSelect.value) },
      { icon: '📄', title: '新建文件（选择路径与文件名）', shortcut: '', keywords: 'new file create path', run: () => openNewFileModal('') },
      { icon: '▶', title: '运行当前文件', shortcut: 'F5', keywords: 'run execute', run: () => runActive() },
    { icon: '🔎', title: '启动前语法与依赖检查（不启动程序）', shortcut: 'Ctrl+F5', keywords: 'preflight check dry run deps', run: () => preflightActive() },
      { icon: '🐞', title: '启动断点调试 (DAP)', shortcut: 'Debug', keywords: 'dap debug breakpoint', run: () => { toggleSideDrawer('debug'); debuggerUi.start(false); } },
      { icon: '🐞', title: '启动断点调试（首行暂停）', shortcut: 'Debug', keywords: 'dap entry stop', run: () => { toggleSideDrawer('debug'); debuggerUi.start(true); } },
      { icon: '🔍', title: '文件内查找', shortcut: 'Ctrl+F', keywords: 'find search', run: () => editor.openFind(false) },
      { icon: '⇄', title: '文件内查找并替换', shortcut: 'Ctrl+H', keywords: 'replace', run: () => editor.openFind(true) },
      { icon: '🔎', title: '项目全局搜索', shortcut: 'Ctrl+Shift+F', keywords: 'global search grep', run: () => toggleSideDrawer('search') },
      { icon: '↵', title: '跳转到行号', shortcut: 'Ctrl+G', keywords: 'goto line', run: () => cmdPalette.open('line') },
      { icon: '≡', title: '格式化当前代码 (Lua 5.5)', shortcut: '', keywords: 'format beautify', run: () => document.getElementById('btnFormat').click() },
      { icon: '✓', title: '编译检查与静态审计', shortcut: '', keywords: 'check lint', run: () => document.getElementById('btnCheck').click() },
      { icon: '🔥', title: 'Tier B JIT 性能剖析', shortcut: '', keywords: 'profile jit benchmark', run: () => document.getElementById('btnProfile').click() },
      { icon: '📦', title: '发布 / 打包可执行程序 (单文件 / 多文件)', shortcut: '', keywords: 'build package publish single multi exe', run: () => document.getElementById('btnBuild').click() },
      { icon: '⚙', title: '项目属性（共享/独立模式 · 图标 · 发布模式）', shortcut: '', keywords: 'project properties icon mode shared isolated', run: () => openProjectPropsModal(false) },
      { icon: '◫', title: '切换分屏对照编辑', shortcut: 'Ctrl+\\', keywords: 'split editor side', run: () => splitEditor.toggle() },
      { icon: '↩', title: '切换自动换行', shortcut: 'Alt+Z', keywords: 'word wrap', run: () => toggleWordWrapPref() },
      { icon: '💾', title: `切换自动保存（当前：${autoSaveEnabled ? '开' : '关'}）`, shortcut: '', keywords: 'autosave save', run: () => applyAutoSavePref(!autoSaveEnabled, true) },
      { icon: '🌿', title: '打开 Git 版本控制面板', shortcut: '', keywords: 'git source control commit', run: () => toggleSideDrawer('git') },
      { icon: '💻', title: '打开集成终端 (CMD / PowerShell)', shortcut: '', keywords: 'terminal shell cmd powershell', run: () => { switchBottomTab('terminal'); const ti = document.getElementById('termInput'); if (ti) ti.focus(); } },
      { icon: '🕘', title: '打开历史记录与本地时间线', shortcut: '', keywords: 'history timeline snapshot', run: () => toggleSideDrawer('history') },
      { icon: '📂', title: '打开已有项目目录', shortcut: '', keywords: 'open project folder', run: () => runtimeMgr.openExistingProjectModal() },
      { icon: '➕', title: '新建项目', shortcut: '', keywords: 'new project create', run: () => runtimeMgr.openNewProjectModal() },
      { icon: '◐', title: '切换深色 / 浅色主题', shortcut: '', keywords: 'theme dark light', run: () => document.getElementById('btnTheme').click() },
      { icon: '⌨', title: '查看全部快捷键速查表', shortcut: '', keywords: 'keyboard shortcuts help', run: () => openShortcutsModal() }
    ]
  });

  // External Disk File Watcher (polls active file mtime every 3s via pure aardio GetFileAttributesExA)
  let extChangedPending = null;
  const extChangeBar = document.getElementById('externalChangeBar');
  const extChangeMsg = document.getElementById('extChangeMsg');
  const btnExtReload = document.getElementById('btnExtReload');
  const btnExtDiff = document.getElementById('btnExtDiff');
  const btnExtIgnore = document.getElementById('btnExtIgnore');
  if (btnExtIgnore) {
    btnExtIgnore.addEventListener('click', () => {
      if (extChangedPending && extChangedPending.doc) extChangedPending.doc.mtimeKey = extChangedPending.newKey;
      extChangedPending = null;
      if (extChangeBar) extChangeBar.classList.add('hidden');
    });
  }
  if (btnExtReload) {
    btnExtReload.addEventListener('click', async () => {
      if (!extChangedPending || !extChangedPending.doc) return;
      const { doc, newKey } = extChangedPending;
      const r = await rpc.call('ide.runtime.call', { action: 'project_fs_read', rootDir: doc.rootDir, rel: doc.path });
      if (r && r.ok) {
        doc.text = r.content || '';
        doc.dirty = false;
        doc.mtimeKey = newKey;
        if ((doc.tabKey || doc.path) === activeKey) editor.setValue(doc.text, doc.diagnostics, true);
        renderTabs();
        notifyLspChange(doc);
        statusLeft.textContent = `已从磁盘重新加载 ${doc.path}`;
      }
      extChangedPending = null;
      if (extChangeBar) extChangeBar.classList.add('hidden');
    });
  }
  if (btnExtDiff) {
    btnExtDiff.addEventListener('click', async () => {
      if (!extChangedPending || !extChangedPending.doc) return;
      const { doc } = extChangedPending;
      const r = await rpc.call('ide.runtime.call', { action: 'project_fs_read', rootDir: doc.rootDir, rel: doc.path });
      if (r && r.ok) {
        await diffReviewer.open(`外部磁盘变更: ${doc.path}`, doc.text, r.content || '', doc.tabKey || doc.path);
      }
      if (extChangeBar) extChangeBar.classList.add('hidden');
    });
  }
  setInterval(async () => {
    if (!rpc.connected) return;
    const doc = getActiveCodeDoc();
    if (!doc || !doc.rootDir || !doc.mtimeKey) return;
    try {
      const st = await rpc.call('ide.runtime.call', { action: 'project_fs_stat', rootDir: doc.rootDir, rel: doc.path });
      if (st && st.ok && st.exists && st.mtimeKey && st.mtimeKey !== doc.mtimeKey) {
        if (!extChangedPending || extChangedPending.newKey !== st.mtimeKey) {
          extChangedPending = { doc, newKey: st.mtimeKey };
          if (extChangeMsg) extChangeMsg.textContent = `磁盘文件 "${doc.path}" 已被外部修改`;
          if (extChangeBar) extChangeBar.classList.remove('hidden');
        }
      }
    } catch (_) {}
  }, 3000);

  // Global IDE Keyboard Shortcuts (Command Palette, Quick Open, Global Search, Split Editor, New Scratch, DAP Stepping)
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); saveAll(); return; }
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'n') { e.preventDefault(); createScratchFile(langSelect.value); return; }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); cmdPalette.open('commands'); return; }
    if (e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === 'p') { e.preventDefault(); cmdPalette.open('files'); return; }
    if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') { e.preventDefault(); toggleSideDrawer('search'); return; }
    if (e.ctrlKey && !e.shiftKey && e.key === '\\') { e.preventDefault(); splitEditor.toggle(); return; }
    if (e.key === 'F5' && !e.shiftKey && !e.altKey) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { preflightActive(); return; }
      if (debuggerUi.active) debuggerUi.continueRun();
      else runActive();
      return;
    }
    if (debuggerUi.active) {
      if (e.key === 'F10') { e.preventDefault(); debuggerUi.stepOver(); return; }
      if (e.key === 'F11' && !e.shiftKey) { e.preventDefault(); debuggerUi.stepIn(); return; }
      if (e.key === 'F11' && e.shiftKey) { e.preventDefault(); debuggerUi.stepOut(); return; }
      if (e.key === 'F5' && e.shiftKey) { e.preventDefault(); debuggerUi.stop(); return; }
    }
  });

  // Flush pending disk-persisted history & settings on close + Unsaved-Changes Window Close Guard (P2-9)
  const flushStudioState = () => {
    if (typeof historyMgr !== 'undefined' && historyMgr && historyMgr.saveTimer) {
      clearTimeout(historyMgr.saveTimer);
      historyMgr.saveTimer = null;
      historyMgr.persistNow();
    }
    if (typeof settingsStore !== 'undefined' && settingsStore && settingsStore._saveTimer) {
      clearTimeout(settingsStore._saveTimer);
      settingsStore._saveTimer = null;
      settingsStore.flush();
    }
  };
  window.addEventListener('pagehide', flushStudioState);
  window.addEventListener('beforeunload', (e) => {
    flushStudioState();
    for (const [, item] of tabs.entries()) {
      if (item && item.kind === 'code' && item.dirty) {
        e.preventDefault();
        e.returnValue = '';
        return;
      }
    }
  });

  // ============================================================
  // Prominent Recent Projects Popover + Welcome Screen Actions
  // ============================================================
  const btnRecentProj = document.getElementById('btnRecentProjects');
  const recentProjMenu = document.getElementById('recentProjMenu');
  function renderRecentPopover(recent) {
    if (!recentProjMenu) return;
    const list = (recent || []).slice(0, 10);
    if (!list.length) {
      recentProjMenu.innerHTML = `<div class="recent-menu-head"><span>最近项目</span><button id="btnRecAllHist" class="mini-btn">历史面板 →</button></div>` +
        `<div class="muted" style="padding:10px;font-size:11.5px">暂无最近项目（新建或打开目录后自动记录）</div>`;
    } else {
      recentProjMenu.innerHTML = `<div class="recent-menu-head"><span>最近项目 (${list.length})</span><button id="btnRecAllHist" class="mini-btn">全部历史 →</button></div>` +
        list.map((p, idx) => `<div class="cat-row" data-rec-idx="${idx}" title="${escHtml(p.rootDir)}">
          <div class="cat-row-main">
            <span class="cat-name truncate">📁 ${escHtml(p.name)}</span>
            <span class="cat-sub truncate">${escHtml(p.rootDir)}</span>
          </div>
          <span class="cat-badge gui">${escHtml(p.lang || 'aardio')}</span>
        </div>`).join('');
      recentProjMenu.querySelectorAll('[data-rec-idx]').forEach((row) => {
        row.addEventListener('click', () => {
          const it = list[Number(row.dataset.recIdx)];
          recentProjMenu.classList.add('hidden');
          if (it) runtimeMgr.cb.onOpenProject({ dir: it.rootDir, mode: it.mode || 'shared' });
        });
      });
    }
    const btnAll = recentProjMenu.querySelector('#btnRecAllHist');
    if (btnAll) {
      btnAll.addEventListener('click', () => {
        recentProjMenu.classList.add('hidden');
        toggleSideDrawer('history');
      });
    }
  }
  if (btnRecentProj && recentProjMenu) {
    btnRecentProj.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = recentProjMenu.classList.contains('hidden');
      if (willOpen) renderRecentPopover(historyMgr.getRecentProjects());
      recentProjMenu.classList.toggle('hidden', !willOpen);
    });
    document.addEventListener('click', (e) => {
      if (!recentProjMenu.classList.contains('hidden') && !recentProjMenu.contains(e.target) && e.target !== btnRecentProj) {
        recentProjMenu.classList.add('hidden');
      }
    });
  }
  const btnWelNewFile = document.getElementById('btnWelNewFile');
  const btnWelNew = document.getElementById('btnWelNewProj');
  const btnWelOpen = document.getElementById('btnWelOpenProj');
  const btnWelPal = document.getElementById('btnWelCmdPal');
  const btnNewScratch = document.getElementById('btnNewScratch');
  if (btnNewScratch) {
    btnNewScratch.addEventListener('click', () => {
      createScratchFile(langSelect.value);
    });
  }
  if (btnWelNewFile) btnWelNewFile.addEventListener('click', () => openNewFileModal(''));
  if (btnWelNew) btnWelNew.addEventListener('click', () => runtimeMgr.openNewProjectModal());
  if (btnWelOpen) btnWelOpen.addEventListener('click', () => runtimeMgr.openExistingProjectModal());
  if (btnWelPal) btnWelPal.addEventListener('click', () => cmdPalette.open('commands'));

  // ============================================================
  // Smart Zone-Aware File Drag & Drop (Prevents WebView2 raw-file popup!)
  // Drop on Left AI Panel (#aiCol) -> Attach file(s) to AI Context
  // Drop on Right Editor (#workCol / #splitCodePane) -> Open in Code Editor
  // ============================================================
  const aiColEl = document.getElementById('aiCol');
  const aiDropOv = document.getElementById('aiDropOverlay');
  const edDropOv = document.getElementById('editorDropOverlay');
  const edDropLbl = document.getElementById('editorDropLabel');

  function hasDroppablePayload(dt) {
    if (!dt || !dt.types) return false;
    const types = Array.from(dt.types);
    return types.includes('Files') || types.includes('application/x-dit-file');
  }

  function hideDropOverlays() {
    if (aiDropOv) aiDropOv.classList.add('hidden');
    if (edDropOv) edDropOv.classList.add('hidden');
  }

  function isLikelyBinary(text) {
    return text.indexOf('\u0000') !== -1;
  }

  async function extractDroppedItems(dt) {
    const out = [];
    const ditJson = dt.getData('application/x-dit-file');
    if (ditJson) {
      try {
        const meta = JSON.parse(ditJson);
        if (meta && meta.rel && meta.rootDir) {
          const r = await rpc.call('ide.runtime.call', { action: 'project_fs_read', rootDir: meta.rootDir, rel: meta.rel });
          if (r && r.ok) {
            out.push({ name: meta.rel, rel: meta.rel, rootDir: meta.rootDir, content: r.content || '', size: (r.content || '').length, isProjectFile: true });
          }
        }
      } catch (_) {}
      return out;
    }
    const files = Array.from(dt.files || []);
    for (const f of files) {
      if (f.size > 1048576) {
        statusLeft.textContent = `文件过大 (>1MB)，已跳过: ${f.name}`;
        continue;
      }
      try {
        const text = await f.text();
        if (isLikelyBinary(text)) {
          out.push({ name: f.name, content: `[二进制文件 ${f.name}, ${window.DitUtils.fmtBytes(f.size)}]`, size: f.size, binary: true });
        } else {
          out.push({ name: f.name, content: text, size: f.size, binary: false });
        }
      } catch (_) {
        statusLeft.textContent = `无法读取拖入文件（若是文件夹请使用「📂 打开目录」）: ${f.name}`;
      }
    }
    return out;
  }

  // Always block default WebView2/Browser file navigation on window so dropping NEVER pops an independent window!
  window.addEventListener('dragenter', (e) => {
    if (!hasDroppablePayload(e.dataTransfer)) return;
    e.preventDefault();
  }, true);

  window.addEventListener('dragover', (e) => {
    if (!hasDroppablePayload(e.dataTransfer)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const overAi = aiColEl && aiColEl.contains(e.target);
    const overWork = workColEl && workColEl.contains(e.target);
    const overSplit = splitEditor && splitEditor.active && splitEditor.pane && splitEditor.pane.contains(e.target);
    if (aiDropOv) aiDropOv.classList.toggle('hidden', !overAi);
    if (edDropOv) edDropOv.classList.toggle('hidden', !overWork);
    if (edDropLbl) edDropLbl.textContent = overSplit ? '◫ 释放文件以在分屏编辑器中打开' : '📄 释放文件以在代码编辑器中打开';
  }, true);

  window.addEventListener('dragleave', (e) => {
    if (e.relatedTarget === null || e.clientX <= 0 || e.clientY <= 0 || e.clientX >= window.innerWidth || e.clientY >= window.innerHeight) {
      hideDropOverlays();
    }
  }, true);

  window.addEventListener('drop', async (e) => {
    if (!hasDroppablePayload(e.dataTransfer)) return;
    e.preventDefault();
    e.stopPropagation();
    const overAi = aiColEl && aiColEl.contains(e.target);
    const overSplit = splitEditor && splitEditor.active && splitEditor.pane && splitEditor.pane.contains(e.target);
    hideDropOverlays();

    const items = await extractDroppedItems(e.dataTransfer);
    if (!items.length) return;

    if (overAi) {
      for (const it of items) {
        const lang = inferLang(it.name);
        ai.attachFile({ name: it.name, content: it.content, lang, size: it.size });
      }
      statusLeft.textContent = `已将 ${items.length} 个文件附加到 AI 对话上下文`;
      return;
    }

    // Default / Right Code Editor drop: open in Code Editor (or Split Editor pane)
    for (const it of items) {
      if (it.binary) {
        statusLeft.textContent = `不支持在代码编辑器打开二进制文件: ${it.name}`;
        continue;
      }
      if (it.isProjectFile && it.rootDir === activeProjectDir) {
        await openFile(it.rel);
        if (overSplit) splitEditor.open(`${activeProjectId}:${it.rel}`);
      } else {
        const det = await rpc.call('ide.detectLang', { path: it.name, code: it.content }).catch(() => null);
        const lang = (det && det.lang) || inferLang(it.name);
        openCodeBuffer(it.name, it.content, lang, false);
        if (overSplit) splitEditor.open(it.name);
      }
    }
    statusLeft.textContent = `已在${overSplit ? '分屏' : '代码'}编辑器中打开 ${items.map((x) => x.name).join(', ')}`;
  }, true);

  // LSP Push Diagnostics
  rpc.onNotify((msg) => {
    if (msg.method === 'textDocument/publishDiagnostics' && msg.params) {
      for (const [, item] of tabs) {
        if (item.kind === 'code' && item.uri === msg.params.uri) {
          item.diagnostics = msg.params.diagnostics || [];
          if ((item.tabKey || item.path) === activeKey) {
            editor.renderGutter(item.diagnostics);
            renderProblems();
          }
        }
      }
      logWs(`LSP diagnostics (${(msg.params.diagnostics || []).length}) ${msg.params.uri}`);
    }
  });

  // Runtime Architecture Switcher (x64 <-> x86)
  let currentRuntimeArch = 'x64';
  let availableRuntimeExes = {};
  let runtimeSwitching = false;
  let activeServeOrigin = window.location.origin;
  let activeServeToken = '';

  // WebSocket Connection Status Feedback
  rpc.onStatus = (st) => {
    if (st === 'connected') {
      lspBadge.textContent = `LSP · ${currentRuntimeArch.toUpperCase()}`;
      lspBadge.className = 'sb-btn ok';
    } else if (st === 'closed' || st === 'error') {
      lspBadge.textContent = 'Offline';
      lspBadge.className = 'sb-btn err';
      statusLeft.textContent = st === 'closed' ? 'WebSocket 连接已断开' : 'WebSocket 连接错误';
    }
  };

  function renderArchSwitch(arch, available, exePath) {
    const norm = (String(arch || '').toLowerCase() === 'x86') ? 'x86' : 'x64';
    currentRuntimeArch = norm;
    if (available && typeof available === 'object') {
      availableRuntimeExes = available;
    }
    const hasX64 = !!(availableRuntimeExes.x64 || norm === 'x64');
    const hasX86 = !!(availableRuntimeExes.x86 || norm === 'x86');
    if (btnArchX64) {
      btnArchX64.classList.toggle('active', norm === 'x64');
      btnArchX64.disabled = runtimeSwitching || !hasX64;
      btnArchX64.title = norm === 'x64'
        ? `当前运行时: x64${exePath ? ` (${exePath})` : ''} · 点击切换到 x86`
        : (hasX64 ? `点击切换到 64 位运行时 (${availableRuntimeExes.x64})` : '未找到 64 位运行时可执行文件');
    }
    if (btnArchX86) {
      btnArchX86.classList.toggle('active', norm === 'x86');
      btnArchX86.disabled = runtimeSwitching || !hasX86;
      btnArchX86.title = norm === 'x86'
        ? `当前运行时: x86${exePath ? ` (${exePath})` : ''} · 点击切换到 x64`
        : (hasX86 ? `点击切换到 32 位运行时 (${availableRuntimeExes.x86})` : '未找到 32 位运行时可执行文件');
    }
    if (archSwitchEl) {
      archSwitchEl.classList.toggle('switching', runtimeSwitching);
    }
    if (rpc.connected && lspBadge) {
      lspBadge.textContent = `LSP · ${norm.toUpperCase()}`;
      lspBadge.className = 'sb-btn ok';
    }
    const bmAutoOpt = document.querySelector('#bmTarget option[value="auto"]');
    if (bmAutoOpt) {
      bmAutoOpt.textContent = norm === 'x86'
        ? '自动匹配当前运行时 (win-x86)'
        : '自动匹配当前运行时 (win-x64-jit)';
    }
  }

  async function syncRuntimeArchInfo(engineInfo) {
    let infoRes = null;
    if (typeof window.ditHostRuntimeInfo === 'function') {
      infoRes = await window.ditHostRuntimeInfo().catch(() => null);
    }
    if (!infoRes || !infoRes.ok) {
      infoRes = await rpc.call('ide.runtime.call', { action: 'runtime_info' }).catch(() => null);
    }
    const arch = (infoRes && infoRes.arch) || (engineInfo && engineInfo.arch) || 'x64';
    const av = (infoRes && infoRes.available) || {};
    const exe = (infoRes && infoRes.exe) || '';
    renderArchSwitch(arch, av, exe);
  }

  async function switchRuntimeArch(requestedArch) {
    if (runtimeSwitching) return;
    // Clicking the already-active half toggles to the other runtime; clicking the inactive half switches directly to it
    const otherArch = currentRuntimeArch === 'x64' ? 'x86' : 'x64';
    const targetArch = (requestedArch === currentRuntimeArch) ? otherArch : requestedArch;
    if (targetArch !== 'x64' && targetArch !== 'x86') return;
    if (!availableRuntimeExes[targetArch]) {
      statusLeft.textContent = `无法切换：未找到 ${targetArch} 运行时可执行文件`;
      return;
    }

    const prevArch = currentRuntimeArch;
    runtimeSwitching = true;
    renderArchSwitch(prevArch, availableRuntimeExes);
    statusLeft.textContent = `正在切换运行时: ${prevArch} → ${targetArch} ...`;
    appendOutput(`[Runtime] ⇄ 正在切换运行时: ${prevArch} → ${targetArch} ...`, true);

    try {
      // Save current open projects, active tab, and unsaved buffers so the new runtime origin restores seamlessly
      const activeDoc = getActiveCodeDoc();
      const handoff = {
        ts: Date.now(),
        fromArch: prevArch,
        targetArch,
        projects: Array.from((runtimeMgr && runtimeMgr.openProjects) ? runtimeMgr.openProjects.values() : [])
          .filter((p) => p && p.rootDir)
          .map((p) => ({ dir: p.rootDir, mode: p.mode || 'shared' })),
        activeProjectDir: activeProjectDir || '',
        activeTabPath: activeDoc ? activeDoc.path : '',
        dirtyTabs: Array.from(tabs.values())
          .filter((t) => t && t.kind === 'code' && (t.isScratch || t.dirty))
          .map((t) => ({
            path: t.path,
            lang: t.lang,
            text: t.text || '',
            rootDir: t.rootDir || '',
            savedFullPath: t.savedFullPath || '',
            isScratch: !!t.isScratch,
            dirty: !!t.dirty
          }))
      };
      await rpc.call('ide.runtime.call', {
        action: 'runtime_handoff_save',
        json: JSON.stringify(handoff)
      }).catch(() => null);

      const useHost = (typeof window.ditHostSwitchRuntime === 'function');
      const sw = useHost
        ? await window.ditHostSwitchRuntime(targetArch)
        : await rpc.call('ide.runtime.call', {
            action: 'runtime_switch',
            arch: targetArch,
            workspace: activeProjectDir || ''
          });
      if (!sw || !sw.ok) {
        throw new Error((sw && sw.error) || `切换到 ${targetArch} 失败`);
      }

      if (sw.url && !sw.unchanged) {
        // Shut down the old `dit serve` cleanly over its active WebSocket, then navigate to the new same-origin URL
        rpc._switching = true;
        await rpc.call('gateway.shutdown').catch(() => {});
        window.location.replace(sw.url);
        return;
      }

      // Already on target runtime (unchanged)
      const info = await rpc.call('engine.info');
      runtimeSwitching = false;
      renderArchSwitch(info.arch || targetArch, sw.available || availableRuntimeExes, sw.exe || '');
      appendOutput(`[Runtime] ✓ 当前已在 ${info.arch} 运行时 (${sw.exe || info.name}, jit=${info.jit})`, true);
      statusLeft.textContent = `当前运行时: ${String(info.arch || targetArch).toUpperCase()}${info.jit ? ' (JIT)' : ''}`;
    } catch (err) {
      runtimeSwitching = false;
      renderArchSwitch(prevArch, availableRuntimeExes);
      appendOutput(`[Runtime] ✗ 切换运行时失败: ${err.message || err}`, true);
      statusLeft.textContent = `切换运行时失败: ${err.message || err}`;
    }
  }

  if (btnArchX64) btnArchX64.addEventListener('click', () => switchRuntimeArch('x64'));
  if (btnArchX86) btnArchX86.addEventListener('click', () => switchRuntimeArch('x86'));

  // Bootstrap — starts clean with 0 user projects (NEVER creates a fake dit-studio-main project!).
  // Only auto-opens a project if the startup workspace explicitly contains `dit.toml` or `default.aproj`.
  try {
    await rpc.connect();
    const info = await rpc.call('engine.info');
    logWs(`Connected: ${info.name} ${info.version} (${info.os}/${info.arch}, jit=${info.jit})`);
    await rpc.call('initialize', {}, 'lsp');
    await syncRuntimeArchInfo(info);
    await loadDocsList();
    // Restore disk-persisted IDE settings (%LOCALAPPDATA%\dit-studio\settings.json)
    const savedSettings = await settingsStore.load();
    if (savedSettings.theme === 'light') {
      document.body.classList.remove('theme-dark');
      document.body.classList.add('theme-light');
    }
    if (savedSettings.locale && window.ditI18n && window.ditI18n.setLocale) {
      window.ditI18n.setLocale(savedSettings.locale);
    }
    applyAutoSavePref(!!savedSettings.autoSave, false);
    applyWordWrapPref(!!savedSettings.wordWrap, false);
    if (savedSettings.aiCfg) ai.applySavedCfg(savedSettings.aiCfg);
    agentHarness.applySavedSettings(savedSettings.aiPreset, savedSettings.disabledPlugins);

    await historyMgr.load();
    await agentHarness.syncRemote(false);

    // Restore pending runtime-switch handoff (open projects, active file, unsaved scratch/dirty tabs)
    let handoff = null;
    const hRes = await rpc.call('ide.runtime.call', { action: 'runtime_handoff_take' }).catch(() => null);
    if (hRes && hRes.ok && hRes.exists && hRes.json) {
      try {
        const parsed = JSON.parse(hRes.json);
        if (parsed && (!parsed.ts || (Date.now() - parsed.ts) < 60000)) {
          handoff = parsed;
        }
      } catch (_) {}
    }

    let openedInitial = false;
    if (handoff && Array.isArray(handoff.projects) && handoff.projects.length > 0) {
      for (const p of handoff.projects) {
        if (p && p.dir) {
          await runtimeMgr.cb.onOpenProject({ dir: p.dir, mode: p.mode || 'shared' }).catch(() => null);
          openedInitial = true;
        }
      }
      if (handoff.activeProjectDir) {
        for (const [pid, proj] of runtimeMgr.openProjects) {
          if (proj.rootDir && proj.rootDir.toLowerCase() === handoff.activeProjectDir.toLowerCase()) {
            runtimeMgr.selectTarget(proj.mode || 'shared', pid, null, proj.rootDir);
            terminal.setCwd(proj.rootDir);
            break;
          }
        }
      }
      if (handoff.activeTabPath && activeProjectDir) {
        await openFile(handoff.activeTabPath).catch(() => null);
      }
    } else {
      const rootInfo = await rpc.call('ide.fs.root').catch(() => null);
      if (rootInfo && rootInfo.ok && rootInfo.root) {
        const probe = await rpc.call('ide.runtime.call', { action: 'project_open', dir: rootInfo.root }).catch(() => null);
        if (probe && probe.ok && probe.hasConfig) {
          openedInitial = true;
          await runtimeMgr.cb.onOpenProject({ dir: probe.rootDir, mode: 'shared' });
          terminal.setCwd(probe.rootDir);
        }
      }
    }

    if (handoff && Array.isArray(handoff.dirtyTabs) && handoff.dirtyTabs.length > 0) {
      for (const dt of handoff.dirtyTabs) {
        if (dt.isScratch) {
          openCodeBuffer(dt.path || 'New1.aardio', dt.text || '', dt.lang || 'aardio', true);
          const sc = getActiveCodeDoc();
          if (sc) sc.dirty = true;
        } else if (dt.rootDir && dt.path) {
          const k = `${activeProjectId}:${dt.path}`;
          const existing = tabs.get(k);
          if (existing && existing.kind === 'code') {
            existing.text = dt.text;
            existing.dirty = true;
            if (activeKey === k) editor.setText(existing.text, existing.lang);
          }
        }
      }
      renderTabs();
    }

    if (!openedInitial) {
      await refreshProjectExplorer();
      await runtimeMgr.refresh();
      statusLeft.textContent = '就绪 · 未打开项目（点击「+ 新项目」或「📂 打开目录」）';
    }
    if (handoff) {
      const swMsg = `[Runtime] ✓ 已切换运行时: ${handoff.fromArch || '?'} → ${info.arch} (jit=${info.jit})`;
      appendOutput(swMsg, true);
      statusLeft.textContent = `已切换运行时: ${String(info.arch || '').toUpperCase()}${info.jit ? ' (JIT)' : ''}`;
    }
    runtimeMgr.setAutoPoll(true);

    const aiPromptEl = document.getElementById('aiPrompt');
    if (aiPromptEl) aiPromptEl.focus();
  } catch (e) {
    lspBadge.textContent = 'Offline';
    lspBadge.className = 'sb-btn err';
    statusLeft.textContent = `未连接: ${e.message}`;
  }
})();
