// Speech bubble, status chip, mail badge, ask box and little particles.

const $ = (id) => document.getElementById(id);

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Tiny, safe markdown: **bold**, *italic*, `code`, [text](url), bare urls, bullet lists. */
export function renderMarkdown(text) {
  const lines = escapeHtml(text || '').split(/\n/);
  let html = '', inList = false;
  for (let raw of lines) {
    const m = raw.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    let line = m ? m[1] : raw;
    line = line
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/(^|\W)\*(?!\s)(.+?)\*(?=\W|$)/g, '$1<i>$2</i>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="#" data-href="$2">$1</a>')
      .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, (all, pre, url) => `${pre}<a href="#" data-href="${url}">${shortUrl(url)}</a>`);
    if (m) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${line}</li>`;
    } else {
      if (inList) { html += '</ul>'; inList = false; }
      html += line.trim() ? `<p>${line}</p>` : '';
    }
  }
  if (inList) html += '</ul>';
  return html;
}
function shortUrl(u) {
  try { const x = new URL(u.replace(/&amp;/g, '&')); return x.hostname.replace(/^www\./, '') + (x.pathname.length > 1 ? '/…' : ''); } catch { return u; }
}

export class UI {
  constructor({ onLink, onAsk, onInteractiveChange }) {
    this.bubble = $('bubble');
    this.content = $('bubble-content');
    this.actions = $('bubble-actions');
    this.header = $('bubble-header');
    this.chip = $('chip');
    this.badge = $('badge');
    this.askForm = $('ask');
    this.askInput = $('ask-input');
    this.zzz = $('zzz');
    this.fx = $('fx');
    this.onAsk = onAsk;
    this.onInteractiveChange = onInteractiveChange;
    this.hideTimer = null;
    this.hovered = false;
    this.anchor = { x: 200, y: 200, top: 100, bottom: 300 };
    this.bubble.addEventListener('mouseenter', () => { this.hovered = true; });
    this.bubble.addEventListener('mouseleave', () => { this.hovered = false; });
    $('bubble-close').addEventListener('click', () => this.hideBubble(true));
    this.bubble.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-href]');
      if (a) { e.preventDefault(); onLink(a.dataset.href.replace(/&amp;/g, '&')); }
    });
    this.askForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.askInput.value.trim();
      this.askInput.value = '';
      this.hideAsk();
      if (text) this.onAsk(text);
    });
    this.askInput.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.hideAsk(); });
    this.chipTimer = null;
  }

  get bubbleOpen() { return !this.bubble.classList.contains('hidden'); }
  get askOpen() { return !this.askForm.classList.contains('hidden'); }

  /** Rects (screen coords) of the interactive overlay elements, for hit testing. */
  interactiveRects() {
    const out = [];
    for (const el of [this.bubble, this.askForm, this.badge]) {
      if (!el.classList.contains('hidden')) out.push(el.getBoundingClientRect());
    }
    return out;
  }

  showBubble(text, opts = {}) {
    clearTimeout(this.hideTimer);
    this.bubble.className = 'bubble ' + (opts.kind || 'answer');
    this.header.textContent = opts.header || '';
    this.header.classList.toggle('hidden', !opts.header);
    this.content.innerHTML = opts.html ? text : renderMarkdown(text);
    this.content.scrollTop = 0;
    this.actions.innerHTML = '';
    this.sticky = !!opts.sticky;
    if (opts.actions) {
      for (const a of opts.actions) {
        const b = document.createElement('button');
        b.textContent = a.label;
        if (a.primary) b.className = 'primary';
        if (a.danger) b.className = 'danger';
        b.onclick = () => { a.onClick && a.onClick(); };
        this.actions.appendChild(b);
      }
    }
    if (opts.input) {
      const f = document.createElement('form');
      f.className = 'inline-ask';
      const i = document.createElement('input');
      i.placeholder = opts.input.placeholder || 'Type your answer…';
      const b = document.createElement('button'); b.textContent = 'Send'; b.className = 'primary';
      f.append(i, b);
      f.onsubmit = (e) => { e.preventDefault(); const v = i.value.trim(); if (v) opts.input.onSubmit(v); };
      this.actions.appendChild(f);
      setTimeout(() => this.onInteractiveChange && this.onInteractiveChange('focus'), 0);
      setTimeout(() => i.focus(), 60);
    }
    this.place();
    if (!this.sticky) this.scheduleHide(opts.timeout || this.readTime(text));
  }

  readTime(text) {
    const words = (text || '').split(/\s+/).length;
    return Math.min(45000, Math.max(6000, words * 420));
  }

  scheduleHide(ms) {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      if (this.hovered) { this.scheduleHide(3000); return; }
      this.hideBubble();
    }, ms);
  }

  hideBubble(force = false) {
    if (this.sticky && !force) return;
    clearTimeout(this.hideTimer);
    this.bubble.classList.add('hidden');
    this.sticky = false;
    this.hovered = false;
    this.onInteractiveChange && this.onInteractiveChange('blur-if-idle');
  }

  /** anchor = robot geometry in screen px: {x (center), top (head top), bottom (feet), left, right} */
  setAnchor(a) { this.anchor = a; this.place(); }

  place() {
    const a = this.anchor, W = innerWidth, H = innerHeight, m = 10;
    if (this.bubbleOpen) {
      const b = this.bubble;
      const bw = b.offsetWidth, bh = b.offsetHeight;
      let left = a.x - bw / 2, top = a.top - bh - 18, side = 'top';
      if (top < m) { // not enough room above: go beside the robot
        top = Math.max(m, Math.min(H - bh - m, a.top + 10));
        if (a.right + bw + 14 < W - m) { left = a.right + 6; side = 'left'; } else { left = a.left - bw - 6; side = 'right'; }
      }
      left = Math.max(m, Math.min(W - bw - m, left));
      b.style.left = Math.round(left) + 'px'; b.style.top = Math.round(top) + 'px';
      b.dataset.tail = side;
      const tail = Math.max(18, Math.min(bw - 18, a.x - left));
      b.style.setProperty('--tail-x', tail + 'px');
    }
    if (this.askOpen) {
      const f = this.askForm;
      const fw = f.offsetWidth, fh = f.offsetHeight || 44;
      let left, top;
      if (this.bubbleOpen) {
        // bubble is above the head, so put the ask box beside the robot
        top = Math.max(m, Math.min(H - fh - m, a.top + (a.bottom - a.top) * 0.45));
        left = a.right + fw + 10 < W - m ? a.right + 10 : a.left - fw - 10;
      } else {
        top = a.top - fh - 12;
        left = a.x - fw / 2;
        if (top < m) { top = Math.max(m, a.top + 20); left = a.right + fw + 10 < W - m ? a.right + 10 : a.left - fw - 10; }
      }
      left = Math.max(m, Math.min(W - fw - m, left));
      f.style.left = Math.round(left) + 'px'; f.style.top = Math.round(top) + 'px';
    }
    const c = this.chip;
    if (!c.classList.contains('hidden')) {
      const cw = c.offsetWidth;
      const top = Math.min(H - 30, a.bottom - 2);
      c.style.left = Math.round(Math.max(4, Math.min(W - cw - 4, a.x - cw / 2))) + 'px'; c.style.top = Math.round(top - 26) + 'px';
    }
    if (!this.badge.classList.contains('hidden')) {
      this.badge.style.left = Math.round(a.right - 18) + 'px'; this.badge.style.top = Math.round(a.top + 8) + 'px';
    }
    this.zzz.style.left = Math.round(a.x + 20) + 'px'; this.zzz.style.top = Math.round(a.top - 10) + 'px';
  }

  setChip(text, kind = '') {
    clearTimeout(this.chipTimer);
    if (!text) { this.chip.classList.add('hidden'); return; }
    this.chip.className = 'chip ' + kind;
    this.chip.innerHTML = (kind === 'listening' ? '<span class="bars"><i></i><i></i><i></i><i></i></span>' :
      kind === 'thinking' || kind === 'working' ? '<span class="spin"></span>' : '') + `<span>${escapeHtml(text)}</span>`;
    this.place();
  }
  flashChip(text, ms = 3500, kind = 'heard') {
    this.setChip(text, kind);
    this.chipTimer = setTimeout(() => this.setChip(''), ms);
  }

  setBadge(count) {
    this.badge.classList.toggle('hidden', !count);
    this.badge.querySelector('span').textContent = count > 9 ? '9+' : String(count);
    this.place();
  }

  showAsk() {
    this.askForm.classList.remove('hidden');
    this.place();
    setTimeout(() => this.askInput.focus(), 50);
  }
  hideAsk() {
    this.askForm.classList.add('hidden');
    this.onInteractiveChange && this.onInteractiveChange('blur-if-idle');
  }

  setSleeping(on) { this.zzz.classList.toggle('on', !!on); }

  burst(kind = 'heart', x = this.anchor.x, y = this.anchor.top + 30, n = 5) {
    const glyph = { heart: '💗', star: '⭐', note: '🎵', spark: '✨' }[kind] || '✨';
    for (let i = 0; i < n; i++) {
      const p = document.createElement('div');
      p.className = 'particle';
      p.textContent = glyph;
      p.style.left = (x + (Math.random() - 0.5) * 70) + 'px';
      p.style.top = (y + (Math.random() - 0.5) * 30) + 'px';
      p.style.animationDelay = (i * 0.12) + 's';
      p.style.setProperty('--dx', ((Math.random() - 0.5) * 80) + 'px');
      this.fx.appendChild(p);
      setTimeout(() => p.remove(), 2200 + i * 120);
    }
  }
}
