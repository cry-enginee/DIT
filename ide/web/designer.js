'use strict';

/** HTML5 Visual DSG Form Designer backed by surgical `ide.dsg.*` RPCs. */
class DitFormDesigner {
  constructor(rpc, getCode, applySource, onAskAi) {
    this.rpc = rpc;
    this.getCode = getCode;
    this.applySource = applySource;
    this.onAskAi = onAskAi;
    this.dsg = null;
    this.selected = null;

    this.formBox = document.getElementById('dsgFormBox');
    this.formTitle = document.getElementById('dsgFormTitle');
    this.formBody = document.getElementById('dsgFormBody');
    this.propRows = document.getElementById('dsgPropRows');

    document.querySelectorAll('#dsgToolbar [data-add]').forEach((btn) => {
      btn.addEventListener('click', () => this.addControl(btn.dataset.add));
    });
    document.getElementById('dsgDeleteBtn').addEventListener('click', () => this.removeSelected());
    document.getElementById('dsgAskAiBtn').addEventListener('click', () => {
      if (this.onAskAi) this.onAskAi(this.selected, this.dsg);
    });
  }

  async refresh() {
    const code = this.getCode();
    const res = await this.rpc.call('ide.dsg.parse', { code });
    this.dsg = res && res.ok ? res : null;
    this.render();
    return !!this.dsg;
  }

  async patch(params) {
    const res = await this.rpc.call('ide.dsg.patch', { ...params, code: this.getCode() });
    if (res && res.ok && typeof res.source === 'string') {
      this.dsg = res.dsg;
      this.applySource(res.source);
      this.render();
    }
    return res;
  }

  async addControl(cls) {
    if (!this.dsg) return;
    const existing = new Set((this.dsg.controls || []).map((x) => x.name));
    let idx = (this.dsg.controls ? this.dsg.controls.length : 0) + 1;
    while (existing.has(`${cls}${idx}`)) idx++;
    const name = `${cls}${idx}`;
    const top = 16 + idx * 34;
    await this.patch({
      op: 'add_control',
      control: name,
      cls,
      props: { text: name, left: 24, top, right: 144, bottom: top + 28 }
    });
    this.selected = name;
    this.render();
  }

  async removeSelected() {
    if (!this.dsg || !this.selected) return;
    const nm = this.selected;
    this.selected = null;
    await this.patch({ op: 'remove_control', control: nm });
  }

  render() {
    if (!this.dsg) {
      this.formTitle.textContent = '当前文件未包含 /*DSG{{*/ 窗体定义';
      this.formBody.innerHTML = '<div style="padding:20px;color:#555">请打开包含 /*DSG{{*/ ... /*}}*/ 的 aardio 窗体文件进行可视化编辑。</div>';
      this.formBox.style.width = '480px';
      this.formBox.style.height = '260px';
      this.propRows.innerHTML = '';
      return;
    }

    const f = this.dsg.form || {};
    const w = Math.max(200, Number(f.right || 480));
    const h = Math.max(120, Number(f.bottom || 320));
    this.formBox.style.width = `${w}px`;
    this.formBox.style.height = `${h + 26}px`;
    this.formTitle.textContent = f.text !== undefined ? String(f.text) : 'win.form';
    this.formBody.innerHTML = '';

    for (const c of (this.dsg.controls || [])) {
      const p = c.props || {};
      const l = (p.left !== undefined && Number.isFinite(Number(p.left))) ? Number(p.left) : 10;
      const t = (p.top !== undefined && Number.isFinite(Number(p.top))) ? Number(p.top) : 10;
      const r = (p.right !== undefined && Number.isFinite(Number(p.right))) ? Number(p.right) : (l + 96);
      const b = (p.bottom !== undefined && Number.isFinite(Number(p.bottom))) ? Number(p.bottom) : (t + 28);
      const el = document.createElement('div');
      el.className = `dsg-ctrl cls-${c.cls || 'custom'}${c.name === this.selected ? ' selected' : ''}`;
      el.style.left = `${l}px`;
      el.style.top = `${t}px`;
      el.style.width = `${Math.max(16, r - l)}px`;
      el.style.height = `${Math.max(16, b - t)}px`;
      el.textContent = p.text !== undefined ? String(p.text) : c.name;

      el.addEventListener('mousedown', (ev) => {
        ev.stopPropagation();
        this.selected = c.name;
        this.renderProps();
        document.querySelectorAll('.dsg-ctrl.selected').forEach((n) => n.classList.remove('selected'));
        el.classList.add('selected');
        if (ev.target.classList.contains('resize-handle')) return;

        const sx = ev.clientX, sy = ev.clientY;
        const onMove = (mv) => {
          const dx = Math.round((mv.clientX - sx) / 4) * 4;
          const dy = Math.round((mv.clientY - sy) / 4) * 4;
          el.style.left = `${Math.max(0, l + dx)}px`;
          el.style.top = `${Math.max(0, t + dy)}px`;
        };
        const onUp = async (up) => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          const dx = Math.round((up.clientX - sx) / 4) * 4;
          const dy = Math.round((up.clientY - sy) / 4) * 4;
          if (dx === 0 && dy === 0) return;
          const nl = Math.max(0, l + dx);
          const nt = Math.max(0, t + dy);
          await this.patch({ op: 'set_prop', control: c.name, prop: 'left', value: nl });
          await this.patch({ op: 'set_prop', control: c.name, prop: 'top', value: nt });
          await this.patch({ op: 'set_prop', control: c.name, prop: 'right', value: nl + (r - l) });
          await this.patch({ op: 'set_prop', control: c.name, prop: 'bottom', value: nt + (b - t) });
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });

      const rz = document.createElement('div');
      rz.className = 'resize-handle';
      rz.addEventListener('mousedown', (ev) => {
        ev.stopPropagation();
        const sx = ev.clientX, sy = ev.clientY;
        const onMove = (mv) => {
          const dx = Math.round((mv.clientX - sx) / 4) * 4;
          const dy = Math.round((mv.clientY - sy) / 4) * 4;
          el.style.width = `${Math.max(20, (r - l) + dx)}px`;
          el.style.height = `${Math.max(18, (b - t) + dy)}px`;
        };
        const onUp = async (up) => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          const dx = Math.round((up.clientX - sx) / 4) * 4;
          const dy = Math.round((up.clientY - sy) / 4) * 4;
          if (dx === 0 && dy === 0) return;
          await this.patch({ op: 'set_prop', control: c.name, prop: 'right', value: Math.max(l + 20, r + dx) });
          await this.patch({ op: 'set_prop', control: c.name, prop: 'bottom', value: Math.max(t + 18, b + dy) });
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
      el.appendChild(rz);
      this.formBody.appendChild(el);
    }
    this.renderProps();
  }

  renderProps() {
    this.propRows.innerHTML = '';
    if (!this.dsg) return;
    const c = (this.dsg.controls || []).find((x) => x.name === this.selected);
    if (!c) {
      this._addPropGroup('窗体 (win.form)', this.dsg.form || {}, ['text', 'right', 'bottom'], async (k, val) => {
        await this.patch({ op: 'set_form_prop', prop: k, value: val });
      });
      return;
    }
    this._addPropGroup(`${c.name} (${c.cls})`, c.props || {}, ['text', 'left', 'top', 'right', 'bottom'], async (k, val) => {
      await this.patch({ op: 'set_prop', control: c.name, prop: k, value: val });
    });
  }

  _addPropGroup(title, obj, keys, onSave) {
    const hdr = document.createElement('div');
    hdr.style.cssText = 'margin-bottom:6px;color:#dcdcaa;font-weight:600;font-size:12px';
    hdr.textContent = title;
    this.propRows.appendChild(hdr);

    for (const k of keys) {
      const row = document.createElement('div');
      row.className = 'prop-row';
      const lab = document.createElement('label');
      lab.textContent = k;
      const inp = document.createElement('input');
      inp.value = obj[k] !== undefined ? String(obj[k]) : '';
      inp.addEventListener('change', () => {
        const val = k === 'text' ? inp.value : Number(inp.value);
        if (k !== 'text' && !Number.isFinite(val)) return;
        onSave(k, val);
      });
      row.appendChild(lab);
      row.appendChild(inp);
      this.propRows.appendChild(row);
    }
  }
}

window.DitFormDesigner = DitFormDesigner;
