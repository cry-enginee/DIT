'use strict';

const vscode = require('vscode');
const cp = require('child_process');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');

const activeProcs = new Set();

function resolveDitBinary() {
  const cfg = vscode.workspace.getConfiguration('dit');
  const configured = cfg.get('executablePath') || '';
  if (configured && fs.existsSync(configured)) return configured;

  const names = process.platform === 'win32'
    ? ['dit-win-x64.exe', 'dit-win-x86.exe', 'dit.exe']
    : (process.arch === 'arm64'
      ? ['dit-linux-arm64-headless', 'dit-linux-x64-headless', 'dit']
      : ['dit-linux-x64-headless', 'dit']);

  if (vscode.workspace.isTrusted) {
    const folders = vscode.workspace.workspaceFolders || [];
    for (const f of folders) {
      for (const rel of ['runtime/build', 'example/aardio', '.']) {
        for (const n of names) {
          const cand = path.join(f.uri.fsPath, rel, n);
          if (fs.existsSync(cand)) return cand;
        }
      }
    }
  }
  return configured || names[0];
}

function frameMessage(obj) {
  const raw = Buffer.from(JSON.stringify(obj), 'utf8');
  return Buffer.concat([Buffer.from(`Content-Length: ${raw.length}\r\n\r\n`, 'ascii'), raw]);
}

/** Zero-dependency stdio LSP client speaking to `dit lsp`. */
class DitLspClient {
  constructor(binPath, docsRoot, diagnostics, outChan) {
    this.binPath = binPath;
    this.docsRoot = docsRoot;
    this.diagnostics = diagnostics;
    this.outChan = outChan;
    this.proc = null;
    this.buf = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
  }

  start() {
    const args = ['lsp'];
    if (this.docsRoot) args.push('--docs-root', this.docsRoot);
    this.proc = cp.spawn(this.binPath, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    activeProcs.add(this.proc);
    this.proc.stdout.on('data', (chunk) => this._onData(chunk));
    this.proc.stderr.on('data', (chunk) => {
      if (this.outChan) this.outChan.append(chunk.toString('utf8'));
    });
    this.proc.on('error', (err) => {
      activeProcs.delete(this.proc);
      for (const [, p] of this.pending) p.reject(err);
      this.pending.clear();
    });
    this.proc.on('exit', () => {
      activeProcs.delete(this.proc);
      for (const [, p] of this.pending) p.reject(new Error('dit lsp exited'));
      this.pending.clear();
    });
    return this.request('initialize', {
      processId: process.pid,
      rootUri: (vscode.workspace.workspaceFolders && vscode.workspace.workspaceFolders[0])
        ? vscode.workspace.workspaceFolders[0].uri.toString() : null,
      capabilities: {}
    }).then(() => {
      this.notify('initialized', {});
    });
  }

  _onData(chunk) {
    this.buf = Buffer.concat([this.buf, chunk]);
    while (true) {
      const sep = this.buf.indexOf('\r\n\r\n');
      if (sep < 0) break;
      const hdr = this.buf.slice(0, sep).toString('ascii');
      const m = /content-length:\s*(\d+)/i.exec(hdr);
      if (!m) {
        this.buf = this.buf.slice(sep + 4);
        continue;
      }
      const cl = parseInt(m[1], 10);
      if (this.buf.length < sep + 4 + cl) break;
      const body = this.buf.slice(sep + 4, sep + 4 + cl).toString('utf8');
      this.buf = this.buf.slice(sep + 4 + cl);
      try {
        this._handleMessage(JSON.parse(body));
      } catch (_) {}
    }
  }

  _handleMessage(msg) {
    if (msg.id !== undefined && this.pending.has(msg.id)) {
      const p = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message || 'LSP error'));
      else p.resolve(msg.result);
      return;
    }
    if (msg.method === 'textDocument/publishDiagnostics' && msg.params) {
      const uri = vscode.Uri.parse(msg.params.uri);
      const list = (msg.params.diagnostics || []).map((d) => {
        const range = new vscode.Range(
          d.range.start.line, d.range.start.character,
          d.range.end.line, d.range.end.character
        );
        const sev = d.severity === 2 ? vscode.DiagnosticSeverity.Warning
          : d.severity === 3 ? vscode.DiagnosticSeverity.Information
            : vscode.DiagnosticSeverity.Error;
        const diag = new vscode.Diagnostic(range, d.message, sev);
        diag.source = 'dit';
        diag.code = d.code;
        return diag;
      });
      this.diagnostics.set(uri, list);
    }
  }

  request(method, params) {
    if (!this.proc || !this.proc.stdin.writable) return Promise.resolve(null);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.proc.stdin.write(frameMessage({ jsonrpc: '2.0', id, method, params }));
    });
  }

  notify(method, params) {
    if (!this.proc || !this.proc.stdin.writable) return;
    this.proc.stdin.write(frameMessage({ jsonrpc: '2.0', method, params }));
  }

  stop() {
    if (!this.proc) return;
    try {
      this.notify('exit', {});
      this.proc.kill();
    } catch (_) {}
    this.proc = null;
  }
}

function execDit(bin, args, input) {
  return new Promise((resolve, reject) => {
    const p = cp.spawn(bin, args, { stdio: ['pipe', 'pipe', 'pipe'] });
    activeProcs.add(p);
    let out = '';
    let err = '';
    p.stdout.on('data', (c) => { out += c.toString('utf8'); });
    p.stderr.on('data', (c) => { err += c.toString('utf8'); });
    p.on('error', (e) => { activeProcs.delete(p); reject(e); });
    p.on('close', (code) => { activeProcs.delete(p); resolve({ code, out, err }); });
    if (input !== undefined) p.stdin.write(input);
    p.stdin.end();
  });
}

function escapeHtmlText(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function isSafeDsgIdent(s) {
  return typeof s === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s);
}

function designerWebviewHtml(dsgJson, fileName) {
  const safeJson = JSON.stringify(dsgJson).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  const safeFile = escapeHtmlText(fileName);
  const nonce = crypto.randomBytes(16).toString('hex');
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';"/>
<style>
  :root { --bg:#1e1e1e; --panel:#252526; --border:#3c3c3c; --fg:#d4d4d4; --accent:#007acc; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:"Segoe UI","Microsoft YaHei",sans-serif; font-size:12px; background:var(--bg); color:var(--fg); display:flex; height:100vh; overflow:hidden; }
  #toolbar { position:fixed; top:0; left:0; right:0; height:36px; background:var(--panel); border-bottom:1px solid var(--border); display:flex; align-items:center; gap:8px; padding:0 12px; z-index:10; }
  #toolbar button { background:#2d2d30; color:var(--fg); border:1px solid var(--border); border-radius:4px; padding:4px 10px; cursor:pointer; }
  #toolbar button:hover { background:#3e3e42; border-color:var(--accent); }
  #canvasWrap { flex:1; margin-top:36px; overflow:auto; padding:24px; background-image:radial-gradient(#333 1px, transparent 1px); background-size:16px 16px; }
  #formBox { position:relative; background:#f0f0f0; color:#111; border:1px solid #666; box-shadow:0 8px 28px rgba(0,0,0,.45); }
  #formTitle { height:28px; background:#2b2b2b; color:#fff; display:flex; align-items:center; padding:0 10px; font-weight:600; user-select:none; }
  #formBody { position:relative; width:100%; height:calc(100% - 28px); }
  .dc { position:absolute; cursor:move; user-select:none; display:flex; align-items:center; justify-content:center; font-size:12px; overflow:hidden; }
  .dc.sel { outline:2px solid #007acc; outline-offset:1px; }
  .dc-button { background:linear-gradient(#fff,#e6e6e6); border:1px solid #adadad; border-radius:2px; color:#111; }
  .dc-edit { background:#fff; border:1px solid #7a7a7a; justify-content:flex-start; padding:0 6px; color:#222; }
  .dc-static { background:transparent; justify-content:flex-start; color:#111; }
  .dc-checkbox, .dc-radiobutton { background:transparent; justify-content:flex-start; gap:5px; color:#111; }
  .dc-progress { background:#e6e6e6; border:1px solid #bcbcbc; }
  .dc-progress::before { content:""; position:absolute; left:0; top:0; bottom:0; width:35%; background:#06b025; }
  .dc-groupbox { background:transparent; border:1px solid #bbb; align-items:flex-start; justify-content:flex-start; padding:4px 8px; }
  .dc-plus { background:rgba(0,122,204,.08); border:1px dashed #007acc; color:#005a9e; }
  #props { width:280px; margin-top:36px; background:var(--panel); border-left:1px solid var(--border); padding:12px; overflow:auto; }
  .prow { display:flex; align-items:center; margin-bottom:8px; gap:6px; }
  .prow label { width:82px; color:#9cdcfe; overflow:hidden; text-overflow:ellipsis; }
  .prow input { flex:1; background:#1e1e1e; color:#fff; border:1px solid var(--border); padding:4px 6px; border-radius:3px; }
</style>
</head>
<body>
  <div id="toolbar">
    <strong>DSG Designer: ${safeFile}</strong>
    <button data-add="button">+ Button</button>
    <button data-add="edit">+ Edit</button>
    <button data-add="static">+ Label</button>
    <button data-add="plus">+ Plus</button>
    <button id="btnDelSel">Delete Selected</button>
  </div>
  <div id="canvasWrap"><div id="formBox"><div id="formTitle"></div><div id="formBody"></div></div></div>
  <div id="props"><h3>Properties</h3><div id="propList">Select a control</div></div>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
let dsg = ${safeJson};
let selName = null;

function render() {
  const f = dsg.form || {};
  const w = Number(f.right !== undefined ? f.right : 480), h = Number(f.bottom !== undefined ? f.bottom : 320);
  const box = document.getElementById('formBox');
  box.style.width = w + 'px';
  box.style.height = (h + 28) + 'px';
  document.getElementById('formTitle').textContent = f.text || 'win.form';
  const body = document.getElementById('formBody');
  body.textContent = '';
  for (const c of (dsg.controls || [])) {
    const p = c.props || {};
    const el = document.createElement('div');
    const safeCls = String(c.cls || 'custom').replace(/[^A-Za-z0-9_-]/g, '');
    el.className = 'dc dc-' + safeCls + (c.name === selName ? ' sel' : '');
    const l = p.left !== undefined ? Number(p.left) : 10;
    const t = p.top !== undefined ? Number(p.top) : 10;
    const r = p.right !== undefined ? Number(p.right) : (l + 90);
    const b = p.bottom !== undefined ? Number(p.bottom) : (t + 28);
    el.style.left = l + 'px'; el.style.top = t + 'px';
    el.style.width = Math.max(16, r - l) + 'px'; el.style.height = Math.max(16, b - t) + 'px';
    el.textContent = p.text !== undefined ? String(p.text) : c.name;
    el.onclick = (e) => { e.stopPropagation(); selName = c.name; render(); };
    body.appendChild(el);
  }
  renderProps();
}

function renderProps() {
  const list = document.getElementById('propList');
  list.textContent = '';
  const c = (dsg.controls || []).find(x => x.name === selName);
  if (!c) {
    const msg = document.createElement('div');
    msg.style.color = '#888';
    msg.textContent = 'Click a control on canvas to edit properties surgically.';
    list.appendChild(msg);
    return;
  }
  const hdr = document.createElement('div');
  hdr.style.marginBottom = '8px';
  hdr.style.color = '#dcdcaa';
  const bEl = document.createElement('b');
  bEl.textContent = String(c.name || '');
  hdr.appendChild(bEl);
  hdr.appendChild(document.createTextNode(' (' + String(c.cls || '') + ')'));
  list.appendChild(hdr);
  for (const key of ['text', 'left', 'top', 'right', 'bottom']) {
    const row = document.createElement('div');
    row.className = 'prow';
    const lab = document.createElement('label'); lab.textContent = key;
    const inp = document.createElement('input');
    inp.value = (c.props && c.props[key] !== undefined) ? String(c.props[key]) : '';
    inp.onchange = () => {
      const val = (key === 'text') ? inp.value : Number(inp.value);
      if (key !== 'text' && !Number.isFinite(val)) return;
      vscode.postMessage({ op: 'set_prop', control: c.name, prop: key, value: val });
    };
    row.appendChild(lab); row.appendChild(inp); list.appendChild(row);
  }
}

function addCtrl(cls) {
  const existing = new Set((dsg.controls || []).map(x => x.name));
  let n = (dsg.controls ? dsg.controls.length : 0) + 1;
  while (existing.has(cls + n)) n++;
  const name = cls + n;
  const top = 16 + n * 34;
  vscode.postMessage({ op: 'add_control', control: name, cls, props: { text: name, left: 20, top, right: 140, bottom: top + 28 } });
}

function delSel() {
  if (!selName) return;
  vscode.postMessage({ op: 'remove_control', control: selName });
  selName = null;
}

document.querySelectorAll('#toolbar button[data-add]').forEach((btn) => {
  btn.addEventListener('click', () => addCtrl(btn.getAttribute('data-add')));
});
document.getElementById('btnDelSel').addEventListener('click', delSel);

window.addEventListener('message', (ev) => {
  if (ev.data && ev.data.type === 'dsgUpdate') { dsg = ev.data.dsg; render(); }
});
render();
</script>
</body>
</html>`;
}

function activate(context) {
  const binPath = resolveDitBinary();
  const cfg = vscode.workspace.getConfiguration('dit');
  const docsRoot = cfg.get('docsRoot') || '';
  const diagnostics = vscode.languages.createDiagnosticCollection('dit');
  const outChan = vscode.window.createOutputChannel('DIT');
  const selector = [{ language: 'aardio' }, { language: 'aardio-jit' }, { language: 'lua' }];

  const lsp = new DitLspClient(binPath, docsRoot, diagnostics, outChan);
  lsp.start().catch((e) => outChan.appendLine(`[dit-lsp] start failed: ${e.message}`));

  const syncDoc = (doc, method) => {
    if (!['aardio', 'aardio-jit', 'lua'].includes(doc.languageId)) return;
    if (method === 'didOpen') {
      lsp.notify('textDocument/didOpen', {
        textDocument: { uri: doc.uri.toString(), languageId: doc.languageId, version: doc.version, text: doc.getText() }
      });
    } else if (method === 'didChange') {
      lsp.notify('textDocument/didChange', {
        textDocument: { uri: doc.uri.toString(), version: doc.version },
        contentChanges: [{ text: doc.getText() }]
      });
    } else if (method === 'didSave') {
      lsp.notify('textDocument/didSave', {
        textDocument: { uri: doc.uri.toString() },
        text: doc.getText()
      });
    } else if (method === 'didClose') {
      lsp.notify('textDocument/didClose', { textDocument: { uri: doc.uri.toString() } });
    }
  };

  vscode.workspace.textDocuments.forEach((d) => syncDoc(d, 'didOpen'));

  context.subscriptions.push(
    diagnostics,
    outChan,
    vscode.workspace.onDidOpenTextDocument((d) => syncDoc(d, 'didOpen')),
    vscode.workspace.onDidChangeTextDocument((e) => syncDoc(e.document, 'didChange')),
    vscode.workspace.onDidSaveTextDocument((d) => syncDoc(d, 'didSave')),
    vscode.workspace.onDidCloseTextDocument((d) => syncDoc(d, 'didClose')),

    vscode.languages.registerDocumentSymbolProvider(selector, {
      async provideDocumentSymbols(doc) {
        const res = await lsp.request('textDocument/documentSymbol', { textDocument: { uri: doc.uri.toString() } });
        if (!Array.isArray(res)) return [];
        return res.map((s) => new vscode.DocumentSymbol(
          s.name, '', s.kind || vscode.SymbolKind.Variable,
          new vscode.Range(s.range.start.line, 0, s.range.end.line, 0),
          new vscode.Range(s.selectionRange.start.line, 0, s.selectionRange.end.line, 0)
        ));
      }
    }),

    vscode.languages.registerCompletionItemProvider(selector, {
      async provideCompletionItems(doc, pos) {
        const res = await lsp.request('textDocument/completion', {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character }
        });
        const items = (res && res.items) ? res.items : [];
        return items.map((it) => {
          const ci = new vscode.CompletionItem(it.label, it.kind || vscode.CompletionItemKind.Text);
          if (it.detail) ci.detail = it.detail;
          return ci;
        });
      }
    }, '.', ':'),

    vscode.languages.registerHoverProvider(selector, {
      async provideHover(doc, pos) {
        const res = await lsp.request('textDocument/hover', {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character }
        });
        if (!res || !res.contents) return null;
        const val = typeof res.contents === 'string' ? res.contents : res.contents.value;
        return new vscode.Hover(new vscode.MarkdownString(val));
      }
    }),

    vscode.languages.registerDefinitionProvider(selector, {
      async provideDefinition(doc, pos) {
        const res = await lsp.request('textDocument/definition', {
          textDocument: { uri: doc.uri.toString() },
          position: { line: pos.line, character: pos.character }
        });
        if (!res || !res.uri) return null;
        return new vscode.Location(vscode.Uri.parse(res.uri), new vscode.Position(res.range.start.line, 0));
      }
    }),

    vscode.debug.registerDebugAdapterDescriptorFactory('dit', {
      createDebugAdapterDescriptor() {
        return new vscode.DebugAdapterExecutable(binPath, ['dap']);
      }
    }),

    vscode.commands.registerCommand('dit.runFile', async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      await ed.document.save();
      outChan.show(true);
      outChan.appendLine(`> ${binPath} run "${ed.document.fileName}"`);
      const r = await execDit(binPath, ['run', ed.document.fileName]);
      if (r.out) outChan.append(r.out);
      if (r.err) outChan.append(r.err);
      outChan.appendLine(`[exit ${r.code}]`);
    }),

    vscode.commands.registerCommand('dit.checkFile', async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      const r = await execDit(binPath, ['check', ed.document.fileName, '--json']);
      outChan.show(true);
      outChan.appendLine(r.out || r.err);
    }),

    vscode.commands.registerCommand('dit.openDesigner', async () => {
      const ed = vscode.window.activeTextEditor;
      if (!ed) return;
      await ed.document.save();
      const filePath = ed.document.fileName;
      const parsed = await execDit(binPath, ['dsg', 'parse', filePath, '--json']);
      if (parsed.code !== 0) {
        vscode.window.showWarningMessage('No /*DSG{{*/ form section found in current file.');
        return;
      }
      const dsg = JSON.parse(parsed.out);
      const panel = vscode.window.createWebviewPanel(
        'ditDsgDesigner', `DSG: ${path.basename(filePath)}`, vscode.ViewColumn.Beside, { enableScripts: true }
      );
      panel.webview.html = designerWebviewHtml(dsg, path.basename(filePath));
      panel.webview.onDidReceiveMessage(async (msg) => {
        if (!msg || typeof msg !== 'object') return;
        let args = null;
        if (msg.op === 'set_prop') {
          if (!isSafeDsgIdent(msg.control) || !isSafeDsgIdent(msg.prop)) return;
          args = ['dsg', 'set-prop', filePath, msg.control, msg.prop, JSON.stringify(msg.value), '--write'];
        } else if (msg.op === 'add_control') {
          if (!isSafeDsgIdent(msg.control) || !isSafeDsgIdent(msg.cls)) return;
          args = ['dsg', 'add', filePath, msg.control, msg.cls, JSON.stringify(msg.props || {}), '--write'];
        } else if (msg.op === 'remove_control') {
          if (!isSafeDsgIdent(msg.control)) return;
          args = ['dsg', 'remove', filePath, msg.control, '--write'];
        }
        if (!args) return;
        const wr = await execDit(binPath, args);
        if (wr.code === 0) {
          const rep = await execDit(binPath, ['dsg', 'parse', filePath, '--json']);
          if (rep.code === 0) panel.webview.postMessage({ type: 'dsgUpdate', dsg: JSON.parse(rep.out) });
        } else {
          vscode.window.showErrorMessage(`DSG update failed: ${wr.err}`);
        }
      });
    }),

    vscode.commands.registerCommand('dit.copyMcpConfig', async () => {
      const snippet = JSON.stringify({
        mcpServers: {
          dit: { command: binPath, args: ['mcp'] }
        }
      }, null, 2);
      await vscode.env.clipboard.writeText(snippet);
      vscode.window.showInformationMessage('Copied DIT MCP v2 server config to clipboard.');
    }),

    { dispose: () => lsp.stop() }
  );
}

function deactivate() {
  for (const p of activeProcs) {
    try { p.kill(); } catch (_) {}
  }
  activeProcs.clear();
}

module.exports = { activate, deactivate };
