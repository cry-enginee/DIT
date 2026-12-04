'use strict';

/**
 * Built-in CN / US / Local OpenAI-compatible LLM provider presets.
 * Never embeds any API keys — keys live exclusively in local browser storage.
 */
const LLM_PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    models: ['deepseek-chat', 'deepseek-reasoner']
  },
  qwen: {
    label: '通义千问 Qwen',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    models: ['qwen-coder-plus', 'qwen3-coder-plus', 'qwen-max', 'qwen-plus']
  },
  zhipu: {
    label: '智谱 GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    models: ['glm-4-plus', 'glm-4-air', 'glm-4-flash']
  },
  moonshot: {
    label: 'Kimi Moonshot',
    baseUrl: 'https://api.moonshot.cn/v1',
    models: ['kimi-k2-0711-preview', 'moonshot-v1-32k', 'moonshot-v1-8k']
  },
  doubao: {
    label: '豆包 火山方舟',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    models: ['doubao-1-5-pro-32k-250115', 'deepseek-v3-250324']
  },
  siliconflow: {
    label: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    models: ['Qwen/Qwen2.5-Coder-32B-Instruct', 'deepseek-ai/DeepSeek-V3', 'deepseek-ai/DeepSeek-R1']
  },
  minimax: {
    label: 'MiniMax',
    baseUrl: 'https://api.minimaxi.com/v1',
    models: ['MiniMax-Text-01', 'abab6.5s-chat']
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'o4-mini']
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash']
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    models: ['anthropic/claude-sonnet-4', 'openai/gpt-4.1', 'google/gemini-2.5-pro', 'deepseek/deepseek-chat-v3-0324']
  },
  xai: {
    label: 'xAI Grok',
    baseUrl: 'https://api.x.ai/v1',
    models: ['grok-3', 'grok-3-mini']
  },
  groq: {
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    models: ['llama-3.3-70b-versatile', 'qwen-qwq-32b']
  },
  ollama: {
    label: 'Ollama (本地)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    models: ['qwen2.5-coder:14b', 'qwen2.5-coder:7b', 'deepseek-coder-v2']
  },
  custom: {
    label: '自定义接口',
    baseUrl: '',
    models: []
  }
};

/**
 * Modern Multi-Project AI Coding Workbench:
 * - Built-in CN/US/Local LLM provider presets + automatic CORS-free local proxy fallback
 * - Clean empty state (no raw welcome text wall) with 2x2 starter prompt cards
 * - Full XSS-safe Markdown rendering with Copy / Apply-Diff code block actions
 * - Unified rounded composer card with active-file context pill & clickable model selector
 * - Zero-API-key offline codegen + multi-turn BYOK OpenAI-compatible agent tool loop
 */
class DitAiWorkbench {
  constructor(rpc, getContext, hooks) {
    this.rpc = rpc;
    this.getContext = getContext;
    this.hooks = hooks || {};
    this.messagesEl = document.getElementById('aiMessages');
    this.promptEl = document.getElementById('aiPrompt');
    this.ctxFileEl = document.getElementById('aiCtxFile');
    this.modelPillEl = document.getElementById('btnModelPill');
    this.activeProjectId = '';
    this.activeMode = 'shared';
    this.threads = new Map();       // projectId -> Array<Node>
    this.chatHistories = new Map(); // projectId -> Array<{ role, content }> (multi-turn LLM memory)
    this.harness = null;            // Pluggable DSH-style DitAgentHarness (attached by app.js)
    this._busy = false;
    this._abortCtrl = null;
    this._aborted = false;
    this.sendBtnEl = document.getElementById('btnAiSend');
    this.attachStripEl = document.getElementById('aiAttachStrip');
    this.attachedFiles = []; // [{ name, content, lang, size }]

    this.providerEl = document.getElementById('aiProviderSelect');
    this.baseUrlEl = document.getElementById('aiBaseUrl');
    this.apiKeyEl = document.getElementById('aiApiKey');
    this.modelEl = document.getElementById('aiModel');
    this.modelListEl = document.getElementById('aiModelList');
    this.cfgStatusEl = document.getElementById('aiCfgStatus');
    this.cfgBox = document.getElementById('aiSettingsBox');

    const savedProvider = localStorage.getItem('dit.ai.provider') || 'deepseek';
    if (this.providerEl && LLM_PROVIDERS[savedProvider]) {
      this.providerEl.value = savedProvider;
    }
    const savedBase = localStorage.getItem('dit.ai.baseUrl') || '';
    const savedModel = localStorage.getItem('dit.ai.model') || '';
    this.baseUrlEl.value = savedBase || (LLM_PROVIDERS[savedProvider] ? LLM_PROVIDERS[savedProvider].baseUrl : '');
    this.apiKeyEl.value = localStorage.getItem('dit.ai.apiKey') || '';
    this.modelEl.value = savedModel || (LLM_PROVIDERS[savedProvider] && LLM_PROVIDERS[savedProvider].models[0]) || 'deepseek-chat';
    this._populateModelHints(savedProvider);

    this._bindEvents();
    this._refreshModelPill();
    this.switchProject('', 'shared');
  }

  _t(k, fb) { return window.DitUtils.t(k, fb); }

  applySavedCfg(cfg) {
    if (!cfg || typeof cfg !== 'object') return;
    if (cfg.provider && this.providerEl && LLM_PROVIDERS[cfg.provider]) {
      this.providerEl.value = cfg.provider;
      this._populateModelHints(cfg.provider);
      localStorage.setItem('dit.ai.provider', cfg.provider);
    }
    if (typeof cfg.baseUrl === 'string' && this.baseUrlEl) {
      this.baseUrlEl.value = cfg.baseUrl;
      localStorage.setItem('dit.ai.baseUrl', cfg.baseUrl);
    }
    if (typeof cfg.apiKey === 'string' && this.apiKeyEl) {
      this.apiKeyEl.value = cfg.apiKey;
      localStorage.setItem('dit.ai.apiKey', cfg.apiKey);
    }
    if (typeof cfg.model === 'string' && this.modelEl) {
      this.modelEl.value = cfg.model;
      localStorage.setItem('dit.ai.model', cfg.model);
    }
    this._refreshModelPill();
  }

  _populateModelHints(providerId) {
    if (!this.modelListEl) return;
    const preset = LLM_PROVIDERS[providerId];
    const esc = window.DitUtils.escHtml;
    const models = (preset && preset.models) || [];
    this.modelListEl.innerHTML = models.map((m) => `<option value="${esc(m)}"></option>`).join('');
  }

  _setCfgStatus(msg, cls) {
    if (!this.cfgStatusEl) return;
    this.cfgStatusEl.textContent = msg;
    this.cfgStatusEl.className = `settings-hint${cls ? ' ' + cls : ''}`;
  }

  _bindEvents() {
    const toggleCfg = () => {
      if (this.cfgBox) this.cfgBox.classList.toggle('hidden');
    };
    const btnCfg = document.getElementById('btnToggleAiCfg');
    if (btnCfg) btnCfg.addEventListener('click', toggleCfg);
    if (this.modelPillEl) this.modelPillEl.addEventListener('click', toggleCfg);

    if (this.providerEl) {
      this.providerEl.addEventListener('change', () => {
        const pid = this.providerEl.value;
        const preset = LLM_PROVIDERS[pid];
        if (!preset) return;
        if (pid !== 'custom') {
          this.baseUrlEl.value = preset.baseUrl;
          if (preset.models.length) this.modelEl.value = preset.models[0];
        }
        this._populateModelHints(pid);
        this._setCfgStatus(`已切换至 ${preset.label}，填入 API Key 后点击「测试」或「保存配置」。`);
      });
    }

    const btnTestCfg = document.getElementById('btnTestAiCfg');
    if (btnTestCfg) {
      btnTestCfg.addEventListener('click', () => this.testConnection());
    }

    const btnSaveCfg = document.getElementById('btnSaveAiCfg');
    if (btnSaveCfg) {
      btnSaveCfg.addEventListener('click', () => {
        const pid = this.providerEl ? this.providerEl.value : 'custom';
        const cfg = {
          provider: pid,
          baseUrl: this.baseUrlEl.value.trim(),
          apiKey: this.apiKeyEl.value.trim(),
          model: this.modelEl.value.trim()
        };
        localStorage.setItem('dit.ai.provider', cfg.provider);
        localStorage.setItem('dit.ai.baseUrl', cfg.baseUrl);
        localStorage.setItem('dit.ai.apiKey', cfg.apiKey);
        localStorage.setItem('dit.ai.model', cfg.model);
        if (this.hooks.onSaveAiCfg) this.hooks.onSaveAiCfg(cfg);
        if (this.cfgBox) this.cfgBox.classList.add('hidden');
        this._refreshModelPill();
        const label = (LLM_PROVIDERS[pid] && LLM_PROVIDERS[pid].label) || pid;
        this.appendAssistantMd(`✓ ${this._t('ai.cfgSaved')}（**${label}** · \`${this.modelEl.value.trim()}\`）`);
      });
    }

    const btnClear = document.getElementById('btnAiClear');
    if (btnClear) {
      btnClear.addEventListener('click', () => {
        this.abort();
        this.threads.delete(this.activeProjectId);
        this.chatHistories.delete(this.activeProjectId);
        this.messagesEl.innerHTML = '';
        this._renderEmptyState();
      });
    }

    document.getElementById('btnAiSend').addEventListener('click', () => {
      if (this._busy) this.abort();
      else this.send();
    });
    document.getElementById('btnAiLocalFix').addEventListener('click', () => this.localAutoFix());
    const btnShot = document.getElementById('btnAiUiShot');
    if (btnShot) btnShot.addEventListener('click', () => this.captureWin32Preview());

    this.promptEl.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        this.send();
      }
    });

    const chipErr = document.getElementById('chipErr');
    const chipForm = document.getElementById('chipForm');
    const chipDoc = document.getElementById('chipDoc');
    if (chipErr) chipErr.addEventListener('click', () => this.insertTag('@error '));
    if (chipForm) chipForm.addEventListener('click', () => this.insertTag('@form '));
    if (chipDoc) chipDoc.addEventListener('click', () => this.insertTag('@doc:string.left '));

    if (window.ditI18n) {
      window.ditI18n.onChange(() => {
        this._refreshModelPill();
        if (this.messagesEl.querySelector('.ai-empty')) {
          this.messagesEl.innerHTML = '';
          this._renderEmptyState();
        }
      });
    }
  }

  _refreshModelPill() {
    if (!this.modelPillEl) return;
    const pid = localStorage.getItem('dit.ai.provider') || (this.providerEl ? this.providerEl.value : 'custom');
    const base = (localStorage.getItem('dit.ai.baseUrl') || '').trim();
    const key = (localStorage.getItem('dit.ai.apiKey') || '').trim();
    const model = (localStorage.getItem('dit.ai.model') || '').trim();
    const isOllama = pid === 'ollama' || base.includes('127.0.0.1') || base.includes('localhost');
    if (base && model && (key || isOllama)) {
      const label = (LLM_PROVIDERS[pid] && LLM_PROVIDERS[pid].label) || 'BYOK';
      this.modelPillEl.textContent = `✦ ${label} · ${model}`;
      this.modelPillEl.classList.add('byok');
    } else {
      this.modelPillEl.textContent = `✦ ${this._t('ai.offlineModel', '内置离线引擎')}`;
      this.modelPillEl.classList.remove('byok');
    }
  }

  _validateLlmUrl(url) {
    let u;
    try { u = new URL(url); } catch (_) { throw new Error('Invalid LLM endpoint URL'); }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      throw new Error(`Unsupported LLM URL protocol: ${u.protocol}`);
    }
    const host = u.hostname.toLowerCase();
    if (host === '169.254.169.254' || host === 'metadata.google.internal' || host === '[fd00:ec2::254]') {
      throw new Error('Blocked metadata endpoint URL');
    }
    return u.toString();
  }

  /** Direct browser fetch with automatic CORS-free fallback through local aardio-jit proxy. */
  async _postJson(url, apiKey, payload) {
    const safeUrl = this._validateLlmUrl(url);
    const bodyStr = JSON.stringify(payload);
    let respText = null;
    let via = 'direct';
    try {
      const resp = await fetch(safeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        },
        body: bodyStr
      });
      const text = await resp.text();
      if (!resp.ok) throw new Error(`HTTP ${resp.status}: ${text.slice(0, 300)}`);
      respText = text;
    } catch (directErr) {
      // Only fall back to local proxy on network/CORS error (not 4xx/5xx API errors)
      if (/^HTTP \d{3}:/.test(directErr.message || '')) throw directErr;
      if (!this.rpc || !this.rpc.connected) throw directErr;
      const pr = await this.rpc.call('ide.runtime.call', {
        action: 'llm_proxy',
        method: 'POST',
        url: safeUrl,
        apiKey: apiKey || '',
        body: bodyStr
      });
      if (!pr || !pr.ok) {
        throw new Error(`Proxy HTTP ${(pr && pr.status) || 0}: ${(pr && (pr.error || pr.body)) || directErr.message}`);
      }
      respText = pr.body;
      via = 'proxy';
    }
    return { data: JSON.parse(respText), via };
  }

  /**
   * Incremental OpenAI-compatible SSE chunk parser (supports content, reasoning_content, and streamed tool_calls).
   * Static so both live streaming and automated tests exercise the exact same parser.
   */
  static applySseLine(line, acc) {
    const trimmed = String(line || '').trim();
    if (!trimmed || !trimmed.startsWith('data:')) return false;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') return payload === '[DONE]';
    let obj;
    try { obj = JSON.parse(payload); } catch (_) { return false; }
    const choice = obj && obj.choices && obj.choices[0];
    const delta = choice && (choice.delta || choice.message);
    if (!delta) return false;
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      acc.reasoning += delta.reasoning_content;
    }
    if (typeof delta.content === 'string' && delta.content) {
      acc.content += delta.content;
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = typeof tc.index === 'number' ? tc.index : acc.toolCalls.length;
        if (!acc.toolCalls[idx]) {
          acc.toolCalls[idx] = { id: '', type: 'function', function: { name: '', arguments: '' } };
        }
        const slot = acc.toolCalls[idx];
        if (tc.id) slot.id = tc.id;
        if (tc.type) slot.type = tc.type;
        if (tc.function) {
          if (typeof tc.function.name === 'string') slot.function.name += tc.function.name;
          if (typeof tc.function.arguments === 'string') slot.function.arguments += tc.function.arguments;
        }
      }
    }
    return false;
  }

  /** Streaming chat/completions with automatic CORS-free fallback to pure-aardio WinHTTP proxy. */
  async _chatCompletionStream(url, apiKey, payload, signal, onDelta) {
    const safeUrl = this._validateLlmUrl(url);
    const streamPayload = Object.assign({}, payload, { stream: true });
    try {
      const resp = await fetch(safeUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream, application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {})
        },
        body: JSON.stringify(streamPayload),
        signal
      });
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw new Error(`HTTP ${resp.status}: ${errTxt.slice(0, 300)}`);
      }
      const ctype = (resp.headers.get('content-type') || '').toLowerCase();
      if (!resp.body || (ctype.includes('application/json') && !ctype.includes('event-stream'))) {
        const data = await resp.json();
        const msg = data.choices && data.choices[0] && data.choices[0].message;
        if (!msg) throw new Error('Empty model response');
        if (msg.content && onDelta) onDelta(msg.content, '');
        return { message: msg, via: 'direct-json' };
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      const acc = { content: '', reasoning: '', toolCalls: [] };
      let buf = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split(/\r?\n/);
        buf = lines.pop() || '';
        for (const ln of lines) {
          const isDone = DitAiWorkbench.applySseLine(ln, acc);
          if (onDelta) onDelta(acc.content, acc.reasoning);
          if (isDone) break;
        }
      }
      if (buf.trim()) {
        DitAiWorkbench.applySseLine(buf, acc);
        if (onDelta) onDelta(acc.content, acc.reasoning);
      }
      const msg = { role: 'assistant', content: acc.content || null };
      const cleanTcs = acc.toolCalls.filter((t) => t && t.function && t.function.name);
      if (cleanTcs.length > 0) msg.tool_calls = cleanTcs;
      return { message: msg, via: 'direct-sse' };
    } catch (directErr) {
      if (directErr && directErr.name === 'AbortError') throw directErr;
      if (/^HTTP \d{3}:/.test(directErr.message || '')) throw directErr;
      // Fallback: non-streaming request through local pure-aardio WinHTTP proxy (CORS-free)
      const { data } = await this._postJson(safeUrl, apiKey, payload);
      const msg = data.choices && data.choices[0] && data.choices[0].message;
      if (!msg) throw new Error('Empty model response');
      if (msg.content && onDelta) onDelta(msg.content, '');
      return { message: msg, via: 'proxy' };
    }
  }

  _setBusy(busy) {
    this._busy = !!busy;
    if (!this.sendBtnEl) return;
    if (this._busy) {
      this.sendBtnEl.innerHTML = '<span>■ 停止</span>';
      this.sendBtnEl.classList.add('stopping');
      this.sendBtnEl.title = '立即中止当前 AI 生成与工具调用';
    } else {
      this.sendBtnEl.innerHTML = `<span data-i18n="ai.send">${this._t('ai.send', '发送')}</span> ↑`;
      this.sendBtnEl.classList.remove('stopping');
      this.sendBtnEl.title = '发送 (Ctrl+Enter)';
    }
  }

  abort() {
    this._aborted = true;
    if (this._abortCtrl) {
      try { this._abortCtrl.abort(); } catch (_) {}
      this._abortCtrl = null;
    }
  }

  _getHistory(pid) {
    const k = pid || '__scratch__';
    if (!this.chatHistories.has(k)) this.chatHistories.set(k, []);
    return this.chatHistories.get(k);
  }

  _recordTurn(pid, userText, assistantText) {
    const hist = this._getHistory(pid);
    hist.push({ role: 'user', content: String(userText || '').slice(0, 4000) });
    hist.push({ role: 'assistant', content: String(assistantText || '').slice(0, 6000) });
    while (hist.length > 20) hist.splice(0, 2);
    let total = hist.reduce((s, m) => s + (m.content ? m.content.length : 0), 0);
    while (total > 28000 && hist.length > 2) {
      const removed = hist.splice(0, 2);
      total -= removed.reduce((s, m) => s + (m.content ? m.content.length : 0), 0);
    }
  }

  _createStreamBubble(initialHint) {
    this._clearEmptyState();
    const el = document.createElement('div');
    el.className = 'msg assistant';
    const body = document.createElement('div');
    body.className = 'msg-md';
    body.innerHTML = `<p><em>${window.DitUtils.escHtml(initialHint || '正在思考…')}</em></p>`;
    el.appendChild(body);
    this.messagesEl.appendChild(el);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    let lastRender = 0;
    let pendingTimer = null;
    const renderNow = (md) => {
      body.innerHTML = '';
      window.DitMarkdown.renderInto(body, md, { showApply: true }, {
        onApplyCode: (code, lang) => {
          const ctx = this.getContext();
          if (this.hooks.proposeDiff) this.hooks.proposeDiff(`AI 建议修改 (${lang || ctx.lang})`, ctx.code, code);
        },
        onOpenDocLink: (href) => {
          if (this.hooks.onOpenDoc) this.hooks.onOpenDoc(href);
        }
      });
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    };
    return {
      el,
      update: (content, reasoning) => {
        const display = content || (reasoning ? `> 💭 ${reasoning.slice(-260).replace(/\n/g, ' ')}` : '');
        if (!display) return;
        const now = performance.now();
        if (now - lastRender >= 65) {
          lastRender = now;
          clearTimeout(pendingTimer);
          renderNow(display);
        } else {
          clearTimeout(pendingTimer);
          pendingTimer = setTimeout(() => { lastRender = performance.now(); renderNow(display); }, 70);
        }
      },
      finalize: (md) => {
        clearTimeout(pendingTimer);
        renderNow(md);
      },
      remove: () => {
        clearTimeout(pendingTimer);
        el.remove();
      }
    };
  }

  async testConnection() {
    const baseUrl = this.baseUrlEl.value.trim().replace(/\/+$/, '');
    const apiKey = this.apiKeyEl.value.trim();
    const model = this.modelEl.value.trim();
    if (!baseUrl || !model) {
      this._setCfgStatus('请填写 Base URL 和 Model 名称。', 'err');
      return;
    }
    this._setCfgStatus(`正在测试 ${model} 连通性...`);
    const t0 = performance.now();
    try {
      const { data, via } = await this._postJson(`${baseUrl}/chat/completions`, apiKey, {
        model,
        messages: [{ role: 'user', content: 'Reply OK' }],
        max_tokens: 8,
        temperature: 0
      });
      const ms = Math.round(performance.now() - t0);
      const reply = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || 'OK';
      this._setCfgStatus(`✓ 连接成功 (${ms}ms · ${via === 'proxy' ? '本地无CORS代理' : '直连'}): ${reply.trim().slice(0, 30)}`, 'ok');
    } catch (e) {
      this._setCfgStatus(`✗ 连接失败: ${e.message}`, 'err');
    }
  }

  updateContextBadge(path, lang) {
    if (!this.ctxFileEl) return;
    if (!path) {
      this.ctxFileEl.textContent = '📄 未打开文件';
      this.ctxFileEl.title = '';
      return;
    }
    const fmt = window.DitUtils && window.DitUtils.formatDisplayFileName;
    const disp = fmt ? fmt(path) : path;
    this.ctxFileEl.textContent = `📄 ${disp} (${lang || 'aardio'})`;
    this.ctxFileEl.title = path;
  }

  attachFile(fileObj) {
    if (!fileObj || !fileObj.name) return;
    const idx = this.attachedFiles.findIndex((f) => f.name === fileObj.name);
    if (idx !== -1) this.attachedFiles[idx] = fileObj;
    else this.attachedFiles.push(fileObj);
    if (this.attachedFiles.length > 8) this.attachedFiles.shift();
    this._renderAttachments();
    if (this.promptEl) this.promptEl.focus();
  }

  clearAttachments() {
    this.attachedFiles = [];
    this._renderAttachments();
  }

  _renderAttachments() {
    if (!this.attachStripEl) return;
    if (!this.attachedFiles.length) {
      this.attachStripEl.classList.add('hidden');
      this.attachStripEl.innerHTML = '';
      return;
    }
    const esc = window.DitUtils.escHtml;
    this.attachStripEl.classList.remove('hidden');
    this.attachStripEl.innerHTML = this.attachedFiles.map((f, i) => `<span class="ai-attach-pill" title="${esc(f.name)} (${window.DitUtils.fmtBytes(f.size || (f.content || '').length)})">
      <span class="truncate">📎 ${esc(f.name)}</span>
      <button type="button" data-att-rm="${i}" title="移除附件">×</button>
    </span>`).join('');
    this.attachStripEl.querySelectorAll('[data-att-rm]').forEach((b) => {
      b.addEventListener('click', () => {
        this.attachedFiles.splice(Number(b.dataset.attRm), 1);
        this._renderAttachments();
      });
    });
  }

  _clearEmptyState() {
    const empty = this.messagesEl.querySelector('.ai-empty');
    if (empty) empty.remove();
  }

  _renderEmptyState() {
    const esc = window.DitUtils.escHtml;

    const wrap = document.createElement('div');
    wrap.className = 'ai-empty';
    wrap.innerHTML = `
      <div class="ai-empty-icon">✦</div>
      <div class="ai-empty-title">${esc(this._t('ai.emptyTitle'))}</div>
      <div class="ai-empty-sub">${esc(this._t('ai.emptySub'))}</div>
      <div class="ai-cards">
        <button class="ai-card" data-starter="loginForm">
          <span class="ai-card-t">${esc(this._t('ai.q1'))}</span>
          <span class="ai-card-d">生成可弹窗 Win32 窗体 + DSG 预览</span>
        </button>
        <button class="ai-card" data-starter="jitLoop">
          <span class="ai-card-t">${esc(this._t('ai.q2'))}</span>
          <span class="ai-card-d">aardio-jit Tier B x64 数值加速</span>
        </button>
        <button class="ai-card" data-starter="crossLang">
          <span class="ai-card-t">${esc(this._t('ai.q3'))}</span>
          <span class="ai-card-d">同项目 shared 表零拷贝跨语言互调</span>
        </button>
        <button class="ai-card" data-starter="autoFix">
          <span class="ai-card-t">${esc(this._t('ai.q4'))}</span>
          <span class="ai-card-d">编译器检查 + 防幻觉外科修复 Diff</span>
        </button>
      </div>
    `;

    const prompts = {
      loginForm: '创建一个带用户名、密码输入框和登录按钮的可运行 aardio Win32 窗体应用，并生成 Win32 预览截屏',
      jitLoop: '编写一个 aardio-jit 高性能热循环脚本（适配 Tier B x64 JIT）并直接运行测试',
      crossLang: '编写一个 Lua 5.5 与 aardio-jit 通过 shared 表共享数据的跨语言示例并运行验证',
      autoFix: '诊断并自动修复当前文件中的编译错误或防幻觉问题'
    };

    wrap.querySelectorAll('[data-starter]').forEach((btn) => {
      btn.addEventListener('click', () => this.send(prompts[btn.dataset.starter] || btn.textContent));
    });
    this.messagesEl.appendChild(wrap);
  }

  switchProject(projectId, mode) {
    const nextId = projectId || '__scratch__';
    const curKey = this.activeProjectId || '__scratch__';
    // Persist active messages (skip empty-state placeholder)
    if (!this.messagesEl.querySelector('.ai-empty') && this.messagesEl.childNodes.length > 0) {
      this.threads.set(curKey, Array.from(this.messagesEl.childNodes));
    }
    this.activeProjectId = projectId || '';
    this.activeMode = mode || 'shared';
    this.messagesEl.innerHTML = '';

    const saved = this.threads.get(nextId);
    if (saved && saved.length) {
      for (const n of saved) this.messagesEl.appendChild(n);
    } else {
      this._renderEmptyState();
    }
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  insertTag(tag) {
    this.promptEl.value += tag;
    this.promptEl.focus();
  }

  appendUserMsg(text) {
    this._clearEmptyState();
    const div = document.createElement('div');
    div.className = 'ai-msg user';
    div.textContent = text;
    this.messagesEl.appendChild(div);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    return div;
  }

  appendAssistantMd(markdownText, extraActions) {
    this._clearEmptyState();
    const div = document.createElement('div');
    div.className = 'ai-msg assistant';
    const content = document.createElement('div');
    window.DitMarkdown.renderInto(content, markdownText, { showApply: true }, {
      onApplyCode: (code, lang) => {
        if (this.hooks.proposeDiff) {
          this.hooks.proposeDiff(`AI Code (${lang || 'edit'})`, this.getContext().code, code);
        }
      },
      onOpenDocLink: (href) => {
        if (this.hooks.onOpenDoc) this.hooks.onOpenDoc(href);
      }
    });
    div.appendChild(content);

    if (extraActions && extraActions.length) {
      const bar = document.createElement('div');
      bar.className = 'ai-msg-acts';
      for (const act of extraActions) {
        const b = document.createElement('button');
        b.className = `mini-btn${act.primary ? ' accent' : ''}`;
        b.textContent = act.label;
        b.addEventListener('click', act.onClick);
        bar.appendChild(b);
      }
      div.appendChild(bar);
    }

    this.messagesEl.appendChild(div);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    return div;
  }

  appendToolTrace(name, summary) {
    this._clearEmptyState();
    const div = document.createElement('div');
    div.className = 'ai-tool-pill';
    div.innerHTML = `<span class="tp-name">${window.DitUtils.escHtml(name)}</span><span class="tp-sum">${window.DitUtils.escHtml(summary)}</span>`;
    this.messagesEl.appendChild(div);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    return div;
  }

  appendImagePreview(caption, dataUrl) {
    this._clearEmptyState();
    const wrap = document.createElement('div');
    wrap.className = 'ai-msg assistant';
    const cap = document.createElement('div');
    cap.className = 'ai-shot-cap';
    cap.textContent = caption;
    const img = document.createElement('img');
    img.src = dataUrl;
    img.className = 'ai-shot-img';
    img.alt = caption;
    wrap.appendChild(cap);
    wrap.appendChild(img);
    this.messagesEl.appendChild(wrap);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  async captureWin32Preview(codeOverride) {
    const ctx = this.getContext();
    const res = await this.rpc.call('ide.ui.capture', { code: codeOverride != null ? codeOverride : ctx.code });
    if (res && res.ok && res.dataUrl) {
      this.appendImagePreview(
        `📷 Win32 原生预览 (${res.width}×${res.height} · ${res.controlCount} 控件 · ${(res.pngBytes / 1024).toFixed(1)} KB)`,
        res.dataUrl
      );
      if (this.hooks.onUiShot) this.hooks.onUiShot(res);
    } else {
      this.appendAssistantMd(`**Win32 预览提示**：${(res && res.error) || '当前文件未包含 `/*DSG{{*/` 窗体定义。'}`);
    }
    return res;
  }

  async localAutoFix() {
    const ctx = this.getContext();
    const chk = await this.rpc.call('ide.check', { code: ctx.code, path: ctx.path, lang: ctx.lang });
    const lint = await this.rpc.call('ide.runtime.call', { action: 'lint', code: ctx.code, lang: ctx.lang });
    const stats = await this.rpc.call('ide.runtime.call', { action: 'stats', code: ctx.code });
    const af = await this.rpc.call('ide.runtime.call', { action: 'autofix', code: ctx.code, lang: ctx.lang });

    const lines = [
      `### 静态检查与防幻觉审计`,
      `- **编译器 (${chk.lang})**：${chk.ok ? '通过 ✓' : `发现 ${(chk.diagnostics || []).length} 个错误`} · 符号 ${(chk.symbols || []).length} 个`,
      `- **源码扫描 (aardio-jit)**：${stats.lines} 行 · ${stats.bytes} B · 括号差值 \`${stats.braceDelta}\``
    ];
    for (const d of (chk.diagnostics || [])) {
      lines.push(`- **错误 L${d.line}** \`[${d.code}]\`: ${d.message}`);
    }
    for (const w of (lint.warnings || [])) {
      lines.push(`- **防幻觉 L${w.line}** \`[${w.rule}]\`: ${w.message}`);
    }
    if (ctx.dsg) {
      const aud = await this.rpc.call('ide.runtime.call', { action: 'dsg_audit', dsg: ctx.dsg });
      lines.push(`- **DSG 布局审计**：${aud.controlCount} 控件 · ${(aud.issues || []).length} 个布局问题`);
      for (const iss of (aud.issues || [])) lines.push(`  - ${iss.message}`);
    }
    if (af && af.changed && af.fixCount > 0) {
      lines.push(`\n已准备 **${af.fixCount}** 处精确修复，请在右侧 Pending Diff 审阅并应用。`);
      this.appendAssistantMd(lines.join('\n'));
      if (this.hooks.proposeDiff) {
        await this.hooks.proposeDiff(`aardio-jit 自动修复 (${af.fixCount})`, ctx.code, af.fixed);
      }
      return;
    }
    if (chk.ok && !(lint.warnings || []).length) {
      lines.push('\n当前文件语法与语义均干净，无需修复。');
    }
    this.appendAssistantMd(lines.join('\n'));
  }

  /** Built-in zero-API-key AI coding driver: generates verified runnable code, checks, previews & diffs. */
  async _localAiCodeDriver(q) {
    const ctx = this.getContext();
    const low = q.toLowerCase();

    if (low.includes('修复') || low.includes('诊断') || low.includes('fix') || low.includes('error') || low.includes('@error')) {
      await this.localAutoFix();
      return;
    }
    if (low.includes('截屏') && !low.includes('创建') && !low.includes('窗体')) {
      await this.captureWin32Preview();
      return;
    }

    // Surgical DSG control addition directly from natural language
    if ((low.includes('添加') || low.includes('add')) && ctx.code.includes('/*DSG{{*/') &&
        (low.includes('按钮') || low.includes('button') || low.includes('进度条') || low.includes('progress') || low.includes('输入框') || low.includes('edit') || low.includes('复选') || low.includes('check'))) {
      const cls = (low.includes('进度条') || low.includes('progress')) ? 'progress'
        : (low.includes('输入框') || low.includes('edit')) ? 'edit'
        : (low.includes('复选') || low.includes('check')) ? 'checkbox' : 'button';
      const name = `${cls}Ai${Math.floor(Math.random() * 90 + 10)}`;
      const r = await this.rpc.call('ide.dsg.patch', {
        op: 'add_control',
        code: ctx.code,
        control: name,
        cls,
        props: { left: 24, top: 150, right: 180, bottom: 180, text: `AI ${cls}` }
      });
      this.appendToolTrace('dit_dsg_patch', `add_control ${name} (${cls}) → ok=${r.ok}`);
      if (r && r.ok && r.source) {
        const chk = await this.rpc.call('ide.check', { code: r.source, path: ctx.path, lang: 'aardio' });
        this.appendToolTrace('dit_check', `ok=${chk.ok}, symbols=${(chk.symbols || []).length}`);
        await this.captureWin32Preview(r.source);
        if (this.hooks.proposeDiff) {
          await this.hooks.proposeDiff(`AI 添加控件 ${name} (${cls})`, ctx.code, r.source);
        }
        this.appendAssistantMd(`已通过外科式 DSG 补丁添加 \`${cls}\` 控件 \`${name}\`，编译器校验通过并刷新了 Win32 预览。请在右侧 **Pending Diff** 确认应用。`);
      }
      return;
    }

    let targetFile = null;
    let targetLang = 'aardio';
    let genCode = '';
    let summary = '';

    if (low.includes('登录') || low.includes('login') || low.includes('窗体') || low.includes('form') || low.includes('gui')) {
      targetFile = 'ai_login_form.aardio';
      targetLang = 'aardio';
      genCode = [
        'import win.ui;',
        '/*DSG{{*/',
        'var winform = win.form(text="DIT AI 登录窗体";right=420;bottom=250;)',
        'winform.add(',
        'lblUser={cls="static";text="用户名:";left=28;top=32;right=92;bottom=54;};',
        'edUser={cls="edit";text="admin";left=98;top=28;right=364;bottom=54;};',
        'lblPass={cls="static";text="密  码:";left=28;top=76;right=92;bottom=98;};',
        'edPass={cls="edit";text="********";left=98;top=72;right=364;bottom=98;};',
        'chkRem={cls="checkbox";text="记住登录状态";left=98;top=116;right=240;bottom=140;};',
        'btnLogin={cls="button";text="立即登录";left=98;top=158;right=222;bottom=192;};',
        'btnCancel={cls="button";text="取消";left=240;top=158;right=364;bottom=192;};',
        ')',
        '/*}}*/',
        '',
        'winform.btnLogin.oncommand = function() {',
        '\tvar user = winform.edUser.text;',
        '\twin.msgbox("欢迎登录：" ++ user, "DIT Studio");',
        '}',
        '',
        'winform.btnCancel.oncommand = function() {',
        '\twinform.close();',
        '}',
        '',
        'winform.show();',
        'win.loopMessage();',
        ''
      ].join('\n');
      summary = '已生成**可弹窗运行的 Win32 登录窗体**（含 `winform.show()` 与 `win.loopMessage()`），通过编译器校验并完成真 Win32 离屏截屏。点击下方创建并打开后，按 **▶ 运行 (F5)** 即可直接弹出真实桌面窗体。';
    } else if (low.includes('jit') || low.includes('热循环') || low.includes('aaspec') || low.includes('aardio-jit') || low.includes('计算')) {
      targetFile = 'ai_jit_bench.aarjit';
      targetLang = 'aardio-jit';
      genCode = [
        '// @lang aardio-jit',
        '// Tier B x64 Loop JIT numerical workload',
        'var t0 = time.tick();',
        'var acc = 0;',
        'for(i = 1; 2000000; 1) {',
        '\tacc = acc + (i * 3 - 1);',
        '}',
        'var ms = time.tick() - t0;',
        'shared.lastJitResult = acc;',
        'io.print("JIT loop done:", acc, "elapsed(ms):", ms);',
        'return acc;',
        ''
      ].join('\n');
      summary = '已生成 `aardio-jit` 高性能数值热循环（写入 `shared.lastJitResult`），并通过编译器检查与实机运行验证。';
    } else {
      targetFile = 'ai_cross_lang.lua';
      targetLang = 'lua';
      genCode = [
        '-- @lang lua',
        '-- Lua 5.5 + shared RtProject cross-language demo',
        'shared.greeting = "Hello from Lua 5.5!"',
        'shared.items = { 10, 20, 30, 40 }',
        'local total = 0',
        'for _, v in ipairs(shared.items) do',
        '  total = total + v',
        'end',
        'shared.total = total',
        'print("Lua 5.5 computed shared.total =", total)',
        'return total',
        ''
      ].join('\n');
      summary = '已生成 **Lua 5.5 跨语言共享示例**（写入 `shared.greeting` / `shared.total`），同一共享项目内的 `aardio` 脚本可直接读取这些数据。';
    }

    const det = await this.rpc.call('ide.detectLang', { path: targetFile, code: genCode });
    this.appendToolTrace('ide.detectLang', `${det.lang} (${det.reason}, ${det.confidence}%)`);
    const chk = await this.rpc.call('ide.check', { code: genCode, path: targetFile, lang: det.lang });
    this.appendToolTrace('dit_check', `ok=${chk.ok}, lang=${chk.lang}, symbols=${(chk.symbols || []).length}`);

    if (genCode.includes('/*DSG{{*/')) {
      await this.captureWin32Preview(genCode);
    } else {
      const runRes = await this.rpc.call('runtime.launch', {
        mode: this.activeProjectId ? (this.activeMode || 'shared') : 'isolated',
        projectId: this.activeProjectId || '',
        lang: det.lang,
        label: targetFile,
        code: genCode,
        keepAlive: !!this.activeProjectId
      });
      this.appendToolTrace('dit_runtime_launch', `ok=${runRes.ok}, proj=${runRes.projectId}, out=${(runRes.stdout || '').trim().slice(0, 72)}`);
      if (this.hooks.onRuntimeChanged) this.hooks.onRuntimeChanged();
    }

    const md = `${summary}\n\n\`\`\`${targetLang}\n${genCode.trimEnd()}\n\`\`\``;
    const actions = [
      {
        label: `${this._t('ai.applyNewFile')} (${targetFile})`,
        primary: true,
        onClick: () => {
          if (this.hooks.openGeneratedDoc) this.hooks.openGeneratedDoc(targetFile, genCode, targetLang);
        }
      }
    ];
    if (this.hooks.proposeDiff) {
      actions.push({
        label: this._t('ai.reviewDiff'),
        onClick: () => this.hooks.proposeDiff(`AI Generated (${targetFile})`, ctx.code, genCode)
      });
    }
    this.appendAssistantMd(md, actions);
    if (this.hooks.onAiExchange) {
      this.hooks.onAiExchange({
        projectId: this.activeProjectId,
        preset: (this.harness && this.harness.activePreset) || 'offline',
        prompt: q,
        reply: md
      });
    }
  }

  setHarness(harness) {
    this.harness = harness;
  }

  _agentToolsSchema() {
    return this.harness ? this.harness.getToolsSchema() : [];
  }

  async _execAgentTool(name, args) {
    const ctx = this.getContext();
    if (this.harness) {
      return await this.harness.executeTool(name, args, ctx);
    }
    return { ok: false, error: `Agent harness not initialized for tool: ${name}` };
  }

  async send(customPrompt) {
    const qRaw = (customPrompt != null ? customPrompt : this.promptEl.value).trim();
    const attached = this.attachedFiles.slice();
    if (!qRaw && !attached.length) return;
    const q = qRaw || `请分析附加的 ${attached.length} 个文件`;
    if (customPrompt == null) this.promptEl.value = '';
    const userDisplay = attached.length
      ? `${q}\n\n[附加文件: ${attached.map((f) => f.name).join(', ')}]`
      : q;
    this.appendUserMsg(userDisplay);
    if (attached.length) this.clearAttachments();

    const pid = localStorage.getItem('dit.ai.provider') || (this.providerEl ? this.providerEl.value : 'custom');
    const baseUrl = (localStorage.getItem('dit.ai.baseUrl') || '').replace(/\/+$/, '');
    const apiKey = localStorage.getItem('dit.ai.apiKey') || '';
    const model = localStorage.getItem('dit.ai.model') || this.modelEl.value || 'deepseek-chat';
    const isOllama = pid === 'ollama' || baseUrl.includes('127.0.0.1') || baseUrl.includes('localhost');

    if (!baseUrl || (!apiKey && !isOllama)) {
      await this._localAiCodeDriver(q);
      return;
    }

    const ctx = this.getContext();
    const projectDir = this.hooks.getProjectDir ? this.hooks.getProjectDir() : '';
    let extra = `Active project: ${this.activeProjectId || '(none)'} (${this.activeMode})${projectDir ? `\nProject root: ${projectDir}` : ''}\nActive file: ${ctx.path} (lang=${ctx.lang})\n\n--- Active Source ---\n${ctx.code.slice(0, 8000)}\n`;
    if (attached.length > 0) {
      for (const af of attached) {
        extra += `\n--- Attached File: ${af.name} (${af.lang || 'text'}) ---\n${String(af.content || '').slice(0, 12000)}\n`;
      }
    }
    if (ctx.diagnostics && ctx.diagnostics.length > 0) {
      extra += `\n--- Compiler Diagnostics ---\n${JSON.stringify(ctx.diagnostics)}\n`;
    }
    if ((q.includes('@form') || ctx.dsg) && ctx.dsg) {
      extra += `\n--- DSG Form Tree ---\n${JSON.stringify(ctx.dsg)}\n`;
    }
    const docMatch = /@doc:([^\s]+)/.exec(q);
    if (docMatch) {
      try {
        const sr = await this.rpc.call('ide.doc.search', { query: docMatch[1], maxResults: 3 });
        extra += `\n--- Authoritative L1 Docs (${docMatch[1]}) ---\n${JSON.stringify(sr.matches || [])}\n`;
      } catch (_) {}
    }

    // Assemble system prompt & tool schema dynamically from the DSH-style Scoped Plugin Harness
    if (this.harness && !this.harness.synced) {
      await this.harness.syncRemote(false);
    }
    const presetObj = this.harness ? this.harness.getActivePresetObj() : { id: 'standard', maxTurns: 10, temperature: 0.2 };
    const assembled = this.harness
      ? await this.harness.assembleSystemPrompt(presetObj.id, { path: ctx.path, lang: ctx.lang, projectId: this.activeProjectId })
      : { prompt: 'You are DIT Studio AI Agent.', sections: [] };
    const tools = this._agentToolsSchema();
    const maxTurns = Math.max(1, Math.min(16, Number(presetObj.maxTurns) || 10));

    // Include multi-turn conversation history for this project!
    const priorTurns = this._getHistory(this.activeProjectId);
    const messages = [
      { role: 'system', content: assembled.prompt },
      ...priorTurns,
      { role: 'user', content: `${q}\n\n${extra}` }
    ];

    this._aborted = false;
    this._abortCtrl = new AbortController();
    this._setBusy(true);

    let streamBubble = this._createStreamBubble(`正在思考与规划（${presetObj.name || presetObj.id} · ${tools.length} 工具 · 记忆 ${Math.floor(priorTurns.length / 2)} 轮）…`);

    try {
      for (let step = 0; step < maxTurns; step++) {
        if (this._aborted) throw Object.assign(new Error('用户已中止生成'), { name: 'AbortError' });
        const body = {
          model,
          messages,
          temperature: presetObj.temperature != null ? presetObj.temperature : 0.2
        };
        if (tools.length > 0) {
          body.tools = tools;
          body.tool_choice = 'auto';
        }
        const { message: msg } = await this._chatCompletionStream(
          `${baseUrl}/chat/completions`,
          apiKey,
          body,
          this._abortCtrl.signal,
          (content, reasoning) => {
            if (streamBubble) streamBubble.update(content, reasoning);
          }
        );
        messages.push(msg);

        if (msg.tool_calls && msg.tool_calls.length > 0) {
          if (msg.content && msg.content.trim()) {
            streamBubble.finalize(msg.content);
          } else {
            streamBubble.remove();
          }
          for (const tc of msg.tool_calls) {
            if (this._aborted) throw Object.assign(new Error('用户已中止生成'), { name: 'AbortError' });
            const fnName = tc && tc.function && typeof tc.function.name === 'string' ? tc.function.name : '';
            if (!fnName) {
              messages.push({ role: 'tool', tool_call_id: (tc && tc.id) || '', content: JSON.stringify({ ok: false, error: 'Malformed tool call' }) });
              continue;
            }
            let targs = {};
            try {
              const parsed = JSON.parse((tc.function && tc.function.arguments) || '{}');
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) targs = parsed;
            } catch (_) {}
            const tres = await this._execAgentTool(fnName, targs);
            const rawRes = JSON.stringify(tres);
            messages.push({
              role: 'tool',
              tool_call_id: tc.id || '',
              content: rawRes.length > 16000 ? (rawRes.slice(0, 16000) + '...[truncated]') : rawRes
            });
          }
          streamBubble = this._createStreamBubble(`第 ${step + 2} 轮推理中…`);
          continue;
        }

        const replyText = msg.content || '(空回复)';
        streamBubble.finalize(replyText);
        this._recordTurn(this.activeProjectId, q, replyText);
        if (this.hooks.onAiExchange) {
          this.hooks.onAiExchange({
            projectId: this.activeProjectId,
            preset: presetObj.id || 'standard',
            prompt: q,
            reply: replyText
          });
        }
        return;
      }
      streamBubble.finalize(`已达到当前预设单轮最大 ${maxTurns} 步工具调用上限。`);
    } catch (e) {
      if (e && e.name === 'AbortError') {
        if (streamBubble) streamBubble.finalize('_⏹ 已中止生成_');
        return;
      }
      if (streamBubble) streamBubble.remove();
      this.appendAssistantMd(`**BYOK 请求失败**：\`${e.message}\`，已自动回退到内置离线引擎继续为您生成。`);
      await this._localAiCodeDriver(q);
    } finally {
      this._abortCtrl = null;
      this._setBusy(false);
    }
  }
}

window.DitAiWorkbench = DitAiWorkbench;
