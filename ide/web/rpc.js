'use strict';

/** Low-latency (< 1ms) WebSocket JSON-RPC 2.0 + LSP client for `dit serve`. */
class DitRpcClient {
  constructor() {
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.notifyHandlers = [];
    this.lastRttMs = 0;
    this.onStatus = null;
    this._switching = false;
    this._token = '';
    this._wsUrl = '';
  }

  get connected() {
    return !!(this.ws && this.ws.readyState === WebSocket.OPEN);
  }

  _isAllowedWsUrl(rawUrl) {
    try {
      const u = new URL(rawUrl, window.location.href);
      if (u.protocol !== 'ws:' && u.protocol !== 'wss:') return false;
      const host = u.hostname.toLowerCase();
      if (host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]') return true;
      return host === window.location.hostname.toLowerCase();
    } catch (_) {
      return false;
    }
  }

  _openSocket(url) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.ws = ws;
      this._wsUrl = url;
      ws.onopen = () => {
        if (this.ws !== ws) return;
        this._switching = false;
        if (this.onStatus) this.onStatus('connected');
        resolve();
      };
      ws.onerror = () => {
        if (this.ws !== ws) return;
        if (!this._switching && this.onStatus) this.onStatus('error');
        reject(new Error(`WebSocket connection failed (${url})`));
      };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        if (!this._switching && this.onStatus) this.onStatus('closed');
        for (const [, p] of this.pending) p.reject(new Error('WebSocket disconnected'));
        this.pending.clear();
      };
      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        let msg;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg.id !== undefined && this.pending.has(msg.id)) {
          const p = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          this.lastRttMs = performance.now() - p.t0;
          if (msg.error) p.reject(new Error(msg.error.message || 'RPC error'));
          else p.resolve(msg.result);
          return;
        }
        if (msg.method) {
          for (const h of this.notifyHandlers) h(msg);
        }
      };
    });
  }

  connect() {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || this._token || '';
    this._token = token;
    if (token && window.history && typeof window.history.replaceState === 'function') {
      try {
        const clean = new URL(window.location.href);
        clean.searchParams.delete('token');
        window.history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
      } catch (_) {}
    }
    const rawExtApi = params.get('api') || localStorage.getItem('dit.api.ws') || '';
    const extApi = (rawExtApi && this._isAllowedWsUrl(rawExtApi)) ? rawExtApi : '';
    let url;
    if (extApi) {
      const sep = extApi.includes('?') ? '&' : '?';
      url = token ? `${extApi}${sep}token=${encodeURIComponent(token)}` : extApi;
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      url = `${proto}//${window.location.host}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`;
    }
    return this._openSocket(url);
  }

  async reconnect(newWsUrl) {
    if (!newWsUrl || !this._isAllowedWsUrl(newWsUrl)) {
      throw new Error('Invalid target WebSocket URL');
    }
    const prevWs = this.ws;
    this._switching = true;
    for (const [, p] of this.pending) p.reject(new Error('Switching runtime'));
    this.pending.clear();
    try {
      await this._openSocket(newWsUrl);
    } catch (err) {
      this._switching = false;
      this.ws = prevWs;
      throw err;
    }
    if (prevWs && prevWs !== this.ws) {
      try { prevWs.onopen = prevWs.onerror = prevWs.onclose = prevWs.onmessage = null; } catch (_) {}
      try { prevWs.close(); } catch (_) {}
    }
  }

  onNotify(fn) {
    this.notifyHandlers.push(fn);
  }

  call(method, params, channel) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error('Not connected to dit serve'));
    }
    const id = this.nextId++;
    const payload = { jsonrpc: '2.0', id, method, params: params || {} };
    if (channel) payload.channel = channel;
    const t0 = performance.now();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject, t0 });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (e) {
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  notify(method, params, channel) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const payload = { jsonrpc: '2.0', method, params: params || {} };
    if (channel) payload.channel = channel;
    this.ws.send(JSON.stringify(payload));
  }
}

window.DitRpcClient = DitRpcClient;
