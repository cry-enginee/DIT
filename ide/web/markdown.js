'use strict';

/**
 * Zero-dependency, XSS-safe Markdown renderer for DIT Studio:
 * - Powers both AI Chat messages and Main-Stage L1 Documentation tabs
 * - Supports headings, GFM pipe tables, blockquotes, lists, links, inline code,
 *   and fenced code blocks with Copy / Apply-Diff action buttons.
 */
(function initMarkdown() {
  const esc = (s) => (window.DitUtils ? window.DitUtils.escHtml(s) : String(s || ''));

  function renderInline(raw) {
    // Protect inline code spans first
    const codeSpans = [];
    let s = String(raw || '').replace(/`([^`\n]+)`/g, (_, code) => {
      const idx = codeSpans.length;
      codeSpans.push(`<code class="md-inline-code">${esc(code)}</code>`);
      return `\x00C${idx}\x00`;
    });

    s = esc(s);

    // Links: [label](href) — protect generated <a> tags from bold/italic & strip placeholders in href
    const links = [];
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, href) => {
      const cleanHref = href.replace(/\x00C\d+\x00/g, '');
      const idx = links.length;
      if (/^https?:\/\//i.test(cleanHref)) {
        links.push(`<a class="md-ext-link" href="${cleanHref}" target="_blank" rel="noopener noreferrer">${label}</a>`);
      } else {
        links.push(`<a class="md-doc-link" href="#" data-doc-href="${cleanHref}">${label}</a>`);
      }
      return `\x00L${idx}\x00`;
    });

    // Bold & italic
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');

    // Restore links, then inline code spans
    s = s.replace(/\x00L(\d+)\x00/g, (_, i) => links[Number(i)] || '');
    s = s.replace(/\x00C(\d+)\x00/g, (_, i) => codeSpans[Number(i)] || '');
    return s;
  }

  function isTableSep(line) {
    return /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line);
  }

  function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
    if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
    return trimmed.split('|').map((c) => c.trim());
  }

  function render(mdText, opts) {
    const options = opts || {};
    const lines = String(mdText || '').replace(/\r\n/g, '\n').split('\n');
    const out = [];
    const codeStore = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      const fence = /^```([^\s`]*)/.exec(line.trim());
      if (fence) {
        const lang = fence[1] || 'text';
        const codeLines = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) i++;
        const rawCode = codeLines.join('\n');
        const cidx = codeStore.length;
        codeStore.push({ lang, code: rawCode });
        const applyBtn = options.showApply
          ? `<button class="mini-btn accent md-apply-btn" data-code-idx="${cidx}">⇄ Diff</button>`
          : '';
        out.push(
          `<div class="md-code-block">` +
            `<div class="md-code-head">` +
              `<span class="md-code-lang">${esc(lang)}</span>` +
              `<div class="md-code-acts">${applyBtn}<button class="mini-btn md-copy-btn" data-code-idx="${cidx}">复制</button></div>` +
            `</div>` +
            `<pre class="md-pre"><code>${esc(rawCode)}</code></pre>` +
          `</div>`
        );
        continue;
      }

      // Blank line
      if (!line.trim()) {
        i++;
        continue;
      }

      // Horizontal rule
      if (/^\s*([-*_])\1{2,}\s*$/.test(line)) {
        out.push('<hr class="md-hr" />');
        i++;
        continue;
      }

      // Heading
      const hm = /^(#{1,6})\s+(.*)$/.exec(line);
      if (hm) {
        const lvl = Math.min(4, hm[1].length);
        out.push(`<h${lvl} class="md-h${lvl}">${renderInline(hm[2])}</h${lvl}>`);
        i++;
        continue;
      }

      // Blockquote
      if (/^\s*>\s?/.test(line)) {
        const qLines = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          qLines.push(lines[i].replace(/^\s*>\s?/, ''));
          i++;
        }
        out.push(`<blockquote class="md-quote">${qLines.map((l) => renderInline(l)).join('<br />')}</blockquote>`);
        continue;
      }

      // GFM Pipe Table
      if (line.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const headers = splitTableRow(line);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th>${renderInline(h)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${rows.map((r) => `<tr>${headers.map((_, ci) => `<td>${renderInline(r[ci] || '')}</td>`).join('')}</tr>`).join('')}</tbody>`;
        out.push(`<div class="md-table-wrap"><table class="md-table">${thead}${tbody}</table></div>`);
        continue;
      }

      // Unordered list
      if (/^\s*[-*+]\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*[-*+]\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ul class="md-list">${items.join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\s*\d+\.\s+/.test(line)) {
        const items = [];
        while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
          items.push(`<li>${renderInline(lines[i].replace(/^\s*\d+\.\s+/, ''))}</li>`);
          i++;
        }
        out.push(`<ol class="md-list">${items.join('')}</ol>`);
        continue;
      }

      // Paragraph
      const pLines = [];
      const startIdx = i;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{1,6}\s|```|>\s?|\s*[-*+]\s+|\s*\d+\.\s+|\s*([-*_])\1{2,}\s*$)/.test(lines[i]) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        pLines.push(renderInline(lines[i]));
        i++;
      }
      if (i === startIdx && i < lines.length) {
        pLines.push(renderInline(lines[i]));
        i++;
      }
      out.push(`<p class="md-p">${pLines.join('<br />')}</p>`);
    }

    return { html: out.join('\n'), codeBlocks: codeStore };
  }

  function renderInto(el, mdText, opts, hooks) {
    if (!el) return { codeBlocks: [] };
    const { html, codeBlocks } = render(mdText, opts);
    el.innerHTML = html;
    el.classList.add('md-body');

    const cb = hooks || {};
    el.querySelectorAll('.md-copy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const blk = codeBlocks[Number(btn.dataset.codeIdx)];
        if (!blk) return;
        try {
          await navigator.clipboard.writeText(blk.code);
          const old = btn.textContent;
          btn.textContent = '已复制 ✓';
          setTimeout(() => { btn.textContent = old; }, 1200);
        } catch (_) {
          btn.textContent = '复制失败';
        }
      });
    });

    el.querySelectorAll('.md-apply-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const blk = codeBlocks[Number(btn.dataset.codeIdx)];
        if (blk && cb.onApplyCode) cb.onApplyCode(blk.code, blk.lang);
      });
    });

    el.querySelectorAll('.md-doc-link').forEach((a) => {
      a.addEventListener('click', (ev) => {
        ev.preventDefault();
        if (cb.onOpenDocLink) cb.onOpenDocLink(a.dataset.docHref || '');
      });
    });

    return { codeBlocks };
  }

  window.DitMarkdown = { render, renderInto };
})();
