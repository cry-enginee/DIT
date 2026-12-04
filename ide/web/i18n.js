'use strict';

/** Lightweight zero-dependency i18n engine (zh-CN default + en-US) for DIT Studio. */
(function initI18n() {
  const DICT = {
    'zh-CN': {
      'app.ready': '就绪',
      'left.explorer': '项目文件',
      'left.outline': '符号大纲',
      'left.docs': 'L1 文档',
      'left.docPlaceholder': '检索 L1 权威文档 (如 string.left)...',
      'ai.emptyTitle': 'DIT AI 编程助手',
      'ai.emptySub': '直接输入需求编写或修改代码，自动识别语言、编译自检并实时运行',
      'ai.promptPlaceholder': '描述你想实现的功能或修改（支持 @file / @error / @form / @doc，Ctrl+Enter 发送）...',
      'ai.q1': '🪟 Win32 登录窗体',
      'ai.q2': '⚡ JIT 高性能热循环',
      'ai.q3': '🌙 Lua + aardio 跨语言',
      'ai.q4': '🔧 自检与防幻觉修复',
      'ai.autoFix': '⚡ 修复',
      'ai.uiShot': '📷 截屏',
      'ai.send': '发送',
      'ai.cfgSave': '保存配置',
      'ai.cfgSaved': '已保存 BYOK 模型配置。',
      'ai.reviewDiff': '⇄ Diff 审阅',
      'ai.applyNewFile': '📄 创建并打开',
      'ai.offlineModel': '内置离线引擎',
      'rt.newProj': '+ 新项目',
      'rt.modeShared': '共享资源',
      'rt.modeIsolated': '独立资源',
      'rt.launch': '启动',
      'rt.sessions': '会话:',
      'rt.reset': '重置',
      'bot.output': '输出',
      'bot.problems': '问题',
      'bot.repl': '调试 / REPL',
      'bot.replPlaceholder': '在当前项目中求值 (如 shared.x = 42)...',
      'bot.eval': '执行',
      'dsg.props': '属性',
      'diff.applySel': '✓ 应用已选',
      'diff.acceptAll': '✓ 全部接受',
      'diff.reject': '✕ 放弃',
      'inline.placeholder': '描述 AI 改写指令 (Enter 生成 Diff, Esc 关闭)...',
      'inline.apply': '应用 ↵'
    },
    'en-US': {
      'app.ready': 'Ready',
      'left.explorer': 'Files',
      'left.outline': 'Outline',
      'left.docs': 'L1 Docs',
      'left.docPlaceholder': 'Search L1 docs (e.g. string.left)...',
      'ai.emptyTitle': 'DIT AI Assistant',
      'ai.emptySub': 'Describe what to build or refactor — auto-detects language, verifies syntax, and runs live',
      'ai.promptPlaceholder': 'Describe what to build or edit (@file / @error / @form / @doc, Ctrl+Enter to send)...',
      'ai.q1': '🪟 Win32 Login Form',
      'ai.q2': '⚡ JIT Hot Loop',
      'ai.q3': '🌙 Lua + aardio Interop',
      'ai.q4': '🔧 Auto-Fix & Lint',
      'ai.autoFix': '⚡ Fix',
      'ai.uiShot': '📷 Shot',
      'ai.send': 'Send',
      'ai.cfgSave': 'Save',
      'ai.cfgSaved': 'Saved BYOK model configuration.',
      'ai.reviewDiff': '⇄ Review Diff',
      'ai.applyNewFile': '📄 Create & Open',
      'ai.offlineModel': 'Built-in Offline',
      'rt.newProj': '+ Project',
      'rt.modeShared': 'Shared',
      'rt.modeIsolated': 'Isolated',
      'rt.launch': 'Launch',
      'rt.sessions': 'Sessions:',
      'rt.reset': 'Reset',
      'bot.output': 'Output',
      'bot.problems': 'Problems',
      'bot.repl': 'Debug / REPL',
      'bot.replPlaceholder': 'Eval in active project (e.g. shared.x = 42)...',
      'bot.eval': 'Eval',
      'dsg.props': 'Properties',
      'diff.applySel': '✓ Apply Selected',
      'diff.acceptAll': '✓ Accept All',
      'diff.reject': '✕ Reject',
      'inline.placeholder': 'Describe AI edit (Enter to diff, Esc to close)...',
      'inline.apply': 'Apply ↵'
    }
  };

  let locale = localStorage.getItem('dit.ui.locale') || 'zh-CN';
  if (!DICT[locale]) locale = 'zh-CN';
  const listeners = [];

  function t(key, fallback) {
    const table = DICT[locale] || DICT['zh-CN'];
    return table[key] || DICT['en-US'][key] || fallback || key;
  }

  function applyDom() {
    document.documentElement.lang = locale;
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.textContent = t(el.dataset.i18n, el.textContent);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      el.placeholder = t(el.dataset.i18nPlaceholder, el.placeholder);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      el.title = t(el.dataset.i18nTitle, el.title);
    });
    const btn = document.getElementById('btnUiLocale');
    if (btn) btn.title = locale === 'zh-CN' ? '当前：中文（点击切换 English）' : 'Current: English (Click for 中文)';
  }

  function setLocale(next) {
    if (!DICT[next]) return;
    locale = next;
    localStorage.setItem('dit.ui.locale', locale);
    applyDom();
    for (const fn of listeners) {
      try { fn(locale); } catch (_) {}
    }
  }

  function toggle() {
    setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN');
  }

  function getLocale() { return locale; }
  function onChange(fn) { listeners.push(fn); }

  window.ditI18n = { t, applyDom, setLocale, toggle, getLocale, onChange };
})();
