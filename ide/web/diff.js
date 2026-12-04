'use strict';

/** Pending Diff Reviewer (Lua 5.5 hunks/apply_hunks) + Checkpoint Rollback Stack. */
class DitDiffReviewer {
  constructor(rpc, callbacks) {
    this.rpc = rpc;
    this.cb = callbacks || {};
    this.checkpoints = [];
    this.nextCpId = 1;
    this.pending = null;

    this.overlayEl = document.getElementById('diffOverlay');
    this.titleEl = document.getElementById('diffTitle');
    this.statsEl = document.getElementById('diffStats');
    this.bodyEl = document.getElementById('diffHunksBody');
    this.cpBtnEl = document.getElementById('btnRollbackCp');

    document.getElementById('btnDiffAcceptAll').addEventListener('click', () => this.applyAll());
    document.getElementById('btnDiffApplySel').addEventListener('click', () => this.applySelected());
    document.getElementById('btnDiffReject').addEventListener('click', () => this.close());

    if (this.cpBtnEl) {
      this.cpBtnEl.addEventListener('click', () => this.rollbackLatest());
    }
    this._updateRollbackButton();
  }

  saveCheckpoint(path, text, label) {
    if (!path || typeof text !== 'string') return null;
    const last = this.checkpoints[this.checkpoints.length - 1];
    if (last && last.path === path && last.text === text) return last;
    const cp = {
      id: this.nextCpId++,
      path,
      label: label || 'Snapshot',
      time: new Date().toLocaleTimeString(),
      text
    };
    this.checkpoints.push(cp);
    if (this.checkpoints.length > 30) this.checkpoints.shift();
    this._updateRollbackButton();
    return cp;
  }

  rollbackLatest() {
    if (!this.checkpoints.length) {
      if (this.cb.onStatus) this.cb.onStatus('暂无可回滚的检查点');
      return false;
    }
    const cp = this.checkpoints.pop();
    this._updateRollbackButton();
    if (this.cb.onRollback) this.cb.onRollback(cp);
    return true;
  }

  _updateRollbackButton() {
    if (!this.cpBtnEl) return;
    const last = this.checkpoints[this.checkpoints.length - 1];
    this.cpBtnEl.disabled = !last;
    this.cpBtnEl.title = last
      ? `回滚检查点 #${last.id} (${last.label} · ${last.time}) [共 ${this.checkpoints.length} 个]`
      : '回滚上一个检查点 (暂无记录)';
  }

  async open(title, oldCode, newCode, targetPath) {
    if (oldCode === newCode) {
      if (this.cb.onStatus) this.cb.onStatus('无代码差异。');
      return false;
    }
    const res = await this.rpc.call('ide.runtime.call', {
      action: 'hunks',
      oldCode,
      newCode
    });
    const hunks = (res && res.hunks) || [];
    if (!hunks.length) {
      if (this.cb.onStatus) this.cb.onStatus('未检测到有效差异块。');
      return false;
    }
    const accepted = new Set(hunks.map((h) => h.id));
    this.pending = {
      title: title || 'Proposed Edit',
      targetPath: targetPath || null,
      oldCode,
      newCode,
      hunks,
      accepted,
      added: res.added || 0,
      removed: res.removed || 0
    };
    this._renderPending();
    this.overlayEl.classList.remove('hidden');
    return true;
  }

  close() {
    this.pending = null;
    if (this.overlayEl) this.overlayEl.classList.add('hidden');
  }

  async applyAll() {
    if (!this.pending) return;
    this.pending.accepted = new Set(this.pending.hunks.map((h) => h.id));
    await this.applySelected();
  }

  async applySelected() {
    if (!this.pending) return;
    const ids = Array.from(this.pending.accepted).sort((a, b) => a - b);
    if (!ids.length) { this.close(); return; }
    const r = await this.rpc.call('ide.runtime.call', {
      action: 'apply_hunks',
      oldCode: this.pending.oldCode,
      newCode: this.pending.newCode,
      acceptIds: ids
    });
    const title = this.pending.title;
    const oldCode = this.pending.oldCode;
    const targetPath = this.pending.targetPath;
    this.close();
    if (r && r.ok && typeof r.code === 'string' && this.cb.onApply) {
      this.cb.onApply(r.code, oldCode, `Before ${title}`, `已应用 ${r.appliedCount}/${r.totalHunks} 处改动 (${title})`, targetPath);
    }
  }

  _renderPending() {
    if (!this.pending) return;
    const esc = window.DitUtils.escHtml;
    const p = this.pending;
    this.titleEl.textContent = `Diff 审阅: ${p.title}`;
    this.statsEl.textContent = `${p.hunks.length} hunks · +${p.added} / -${p.removed} · 已选 ${p.accepted.size} (Lua 5.5)`;
    this.bodyEl.innerHTML = p.hunks.map((h) => {
      const checked = p.accepted.has(h.id);
      const linesHtml = (h.lines || []).map((ln) => {
        const cls = ln.type === 'add' ? 'dline add' : (ln.type === 'del' ? 'dline del' : 'dline ctx');
        const sig = ln.type === 'add' ? '+' : (ln.type === 'del' ? '-' : ' ');
        const lno = ln.type === 'add' ? ln.newLine : ln.oldLine;
        return `<div class="${cls}"><span class="dlno">${lno || ''}</span><span class="dsig">${sig}</span><span class="dtxt">${esc(ln.text)}</span></div>`;
      }).join('');
      return `<div class="dhunk ${checked ? 'accepted' : 'rejected'}">
        <div class="dhunk-head">
          <span>Hunk #${h.id} (@@ -${h.oldStart},${h.oldCount} +${h.newStart},${h.newCount} @@)</span>
          <div class="dhunk-acts">
            <button class="mini-btn ${checked ? 'accent' : ''}" data-hunk-toggle="${h.id}">${checked ? '✓ 接受' : '✕ 忽略'}</button>
          </div>
        </div>
        <div class="dhunk-lines">${linesHtml}</div>
      </div>`;
    }).join('');

    this.bodyEl.querySelectorAll('[data-hunk-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.hunkToggle);
        if (p.accepted.has(id)) p.accepted.delete(id);
        else p.accepted.add(id);
        this._renderPending();
      });
    });
  }
}

window.DitDiffReviewer = DitDiffReviewer;
