/* ============================================================
   MediTrack — Shared UI Helpers ("Linoleum and Ink")
   SVG helpers, mandatory status shapes, live timers, count roll,
   toast, reduced motion check.
   ============================================================ */

(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const { stateLabel } = window.WARD_DATA;

  function prefersReducedMotion() {
    return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isNarrowScreen() {
    return window.innerWidth <= 780;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function svgEl(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) node.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function svgTxt(content, attrs = {}, parent = null) {
    const node = svgEl('text', attrs, parent);
    node.textContent = content;
    return node;
  }

  function statusColorVar(st) {
    return {
      ready: 'var(--st-ready)',
      in_use: 'var(--st-inuse)',
      due: 'var(--st-due)',
      fault: 'var(--st-fault)'
    }[st] || 'var(--ink)';
  }

  function statusTintVar(st) {
    return {
      ready: 'var(--st-ready-tint)',
      in_use: 'var(--st-inuse-tint)',
      due: 'var(--st-due-tint)',
      fault: 'var(--st-fault-tint)'
    }[st] || 'var(--room)';
  }

  // Mandatory status shapes:
  // Ready = outlined ring with check
  // In use = filled rounded square with clock
  // Due = triangle
  // Fault = solid fill, diamond with "!"
  function statusGlyphHtml(st, size = 14, onDarkBadge = false) {
    if (st === 'ready') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><circle cx="8" cy="8" r="6" fill="var(--room)" stroke="var(--st-ready)" stroke-width="2"></circle><path d="M5.2 8.2l1.8 1.8 3.8-3.8" fill="none" stroke="var(--st-ready)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
    }
    if (st === 'in_use') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><rect x="2" y="2" width="12" height="12" rx="3" fill="var(--st-inuse)"></rect><circle cx="8" cy="8" r="3.2" fill="none" stroke="var(--on-inuse)" stroke-width="1.4"></circle><path d="M8 6.2V8l1.3.8" fill="none" stroke="var(--on-inuse)" stroke-width="1.4" stroke-linecap="round"></path></svg>`;
    }
    if (st === 'due') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><path d="M8 2L14.5 13.5H1.5Z" fill="var(--st-due)" stroke="var(--room)" stroke-width="0.5" stroke-linejoin="round"></path><path d="M8 6.1v3.2" stroke="var(--on-due)" stroke-width="1.6" stroke-linecap="round"></path><circle cx="8" cy="11.3" r="0.85" fill="var(--on-due)"></circle></svg>`;
    }
    if (onDarkBadge) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><path d="M8 1.2L14.8 8L8 14.8L1.2 8Z" fill="var(--on-fault)" opacity="0.24"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><path d="M8 1L15 8L8 15L1 8Z" fill="var(--st-fault)"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
  }

  function drawStatusGlyphSvg(parent, st, cx, cy, size = 14, onDarkFill = false) {
    const r = size / 2;
    if (st === 'ready') {
      svgEl('circle', {
        cx, cy, r: r - 1,
        fill: 'var(--room)',
        stroke: 'var(--st-ready)',
        'stroke-width': 2
      }, parent);
      svgEl('path', {
        d: `M${cx - r * 0.42} ${cy + 0.3} L${cx - r * 0.1} ${cy + r * 0.35} L${cx + r * 0.44} ${cy - r * 0.32}`,
        fill: 'none',
        stroke: 'var(--st-ready)',
        'stroke-width': 1.75,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }, parent);
    } else if (st === 'in_use') {
      const s = size - 1;
      svgEl('rect', {
        x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: 3,
        fill: 'var(--st-inuse)'
      }, parent);
      svgEl('circle', {
        cx, cy, r: s * 0.29,
        fill: 'none',
        stroke: 'var(--on-inuse)',
        'stroke-width': 1.25
      }, parent);
      svgEl('path', {
        d: `M${cx} ${cy - s * 0.17} V${cy} L${cx + s * 0.13} ${cy + s * 0.09}`,
        fill: 'none',
        stroke: 'var(--on-inuse)',
        'stroke-width': 1.25,
        'stroke-linecap': 'round'
      }, parent);
    } else if (st === 'due') {
      svgEl('path', {
        d: `M${cx} ${cy - r} L${cx + r} ${cy + r - 0.8} L${cx - r} ${cy + r - 0.8} Z`,
        fill: 'var(--st-due)',
        stroke: 'var(--room)',
        'stroke-width': 0.5,
        'stroke-linejoin': 'round'
      }, parent);
      svgEl('path', {
        d: `M${cx} ${cy - r * 0.28} V${cy + r * 0.24}`,
        stroke: 'var(--on-due)',
        'stroke-width': 1.5,
        'stroke-linecap': 'round'
      }, parent);
      svgEl('circle', { cx, cy: cy + r * 0.55, r: 0.8, fill: 'var(--on-due)' }, parent);
    } else {
      svgEl('path', {
        d: `M${cx} ${cy - r - 0.6} L${cx + r + 0.6} ${cy} L${cx} ${cy + r + 0.6} L${cx - r - 0.6} ${cy} Z`,
        fill: onDarkFill ? 'var(--on-fault)' : 'var(--st-fault)',
        opacity: onDarkFill ? 0.24 : 1
      }, parent);
      svgEl('path', {
        d: `M${cx} ${cy - r * 0.45} V${cy + r * 0.12}`,
        stroke: 'var(--on-fault)',
        'stroke-width': 1.75,
        'stroke-linecap': 'round'
      }, parent);
      svgEl('circle', { cx, cy: cy + r * 0.48, r: 0.9, fill: 'var(--on-fault)' }, parent);
    }
  }

  function statusBadgeHtml(st, extraClass = '') {
    return `<span class="status-badge st-${st} ${extraClass}">${statusGlyphHtml(st, 13, st === 'fault')}<span>${stateLabel(st)}</span></span>`;
  }

  function formatLiveTimer(sec) {
    if (sec == null) return '—';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }

  function formatShortTimer(sec) {
    if (sec == null) return '—';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  }

  // Short vertical roll (120ms) when a count value changes
  function setCountText(el, nextValue) {
    if (!el) return;
    const str = String(nextValue);
    if (el.textContent === str) return;
    const prev = el.textContent;
    el.textContent = str;
    if (prev !== '' && !prefersReducedMotion()) {
      el.classList.remove('count-roll');
      void el.offsetWidth; // trigger reflow for single 120ms roll
      el.classList.add('count-roll');
    }
  }

  // Collapse a request card smoothly (height + opacity, 200ms) before running callback
  function collapseCard(cardEl, done) {
    if (!cardEl || prefersReducedMotion()) {
      done();
      return;
    }
    const rect = cardEl.getBoundingClientRect();
    cardEl.style.maxHeight = `${rect.height}px`;
    cardEl.style.overflow = 'hidden';
    cardEl.style.transition = 'max-height 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease, margin 200ms ease, padding 200ms ease';
    void cardEl.offsetHeight;
    cardEl.style.opacity = '0';
    cardEl.style.maxHeight = '0px';
    cardEl.style.marginTop = '0px';
    cardEl.style.marginBottom = '0px';
    cardEl.style.paddingTop = '0px';
    cardEl.style.paddingBottom = '0px';
    setTimeout(done, 210);
  }

  // Toast notification
  let toastTimer = null;
  function showToast(msg) {
    const t = document.getElementById('app-toast');
    if (!t) return;
    t.textContent = msg;
    t.hidden = false;
    t.classList.remove('is-leaving');
    if (!prefersReducedMotion()) {
      t.classList.remove('is-entering');
      void t.offsetWidth;
      t.classList.add('is-entering');
    }
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      t.hidden = true;
      t.classList.remove('is-entering');
    }, 4000);
  }

  function animateWalkingPath(pathEl) {
    if (!pathEl || prefersReducedMotion()) return;
    try {
      const len = pathEl.getTotalLength();
      if (!len || !isFinite(len)) return;
      pathEl.style.strokeDasharray = `${len}`;
      pathEl.style.strokeDashoffset = `${len}`;
      pathEl.style.transition = 'none';
      void pathEl.getBoundingClientRect();
      pathEl.style.transition = 'stroke-dashoffset 400ms cubic-bezier(0.22, 1, 0.36, 1)';
      pathEl.style.strokeDashoffset = '0';
      // Once drawn, restore crisp dashed corridor style (no infinite loop!)
      setTimeout(() => {
        pathEl.style.transition = '';
        pathEl.style.strokeDasharray = '7 5';
        pathEl.style.strokeDashoffset = '0';
      }, 420);
    } catch (_) {
      // SVG getTotalLength unavailable
    }
  }

  window.MEDI_UI = {
    SVG_NS,
    prefersReducedMotion,
    isNarrowScreen,
    esc,
    svgEl,
    svgTxt,
    statusColorVar,
    statusTintVar,
    statusGlyphHtml,
    drawStatusGlyphSvg,
    statusBadgeHtml,
    formatLiveTimer,
    formatShortTimer,
    setCountText,
    collapseCard,
    showToast,
    animateWalkingPath
  };
})();
