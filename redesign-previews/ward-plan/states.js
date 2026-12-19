/* ============================================================
   MediTrack — System States Reference Engine
   ============================================================ */

(function () {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const params = new URLSearchParams(window.location.search);

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    conn: ['live', 'offline', 'reconnecting'].includes(params.get('conn')) ? params.get('conn') : 'offline',
    tokensVisible: params.get('tokens') === '1'
  };

  const $ = id => document.getElementById(id);

  function el(tag, attrs = {}, parent = null) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v != null) node.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  function txt(content, attrs = {}, parent = null) {
    const node = el('text', attrs, parent);
    node.textContent = content;
    return node;
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('st-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2400);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    $('st-theme-icon').querySelector('use').setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    drawSkeletonMap();
    drawEmptyMap();
  }

  function applyConn(next) {
    state.conn = next;
    const pill = $('st-conn-pill');
    const label = $('st-conn-label');
    const banner = $('st-net-banner');
    const text = $('st-net-text');
    const icon = $('st-net-icon').querySelector('use');

    pill.classList.toggle('is-offline', next === 'offline');
    pill.classList.toggle('is-reconnecting', next === 'reconnecting');

    if (next === 'live') {
      label.textContent = 'Live';
      banner.hidden = true;
    } else if (next === 'offline') {
      label.textContent = 'Offline';
      icon.setAttribute('href', '#i-wifi-off');
      text.textContent = "You're offline. Showing data from 14:32. Check-outs, releases, condition changes, requests, and approvals are queued locally and sync when you reconnect.";
      banner.hidden = false;
    } else {
      label.textContent = 'Reconnecting';
      icon.setAttribute('href', '#i-refresh');
      text.textContent = 'Reconnecting. Syncing queued changes from this device.';
      banner.hidden = false;
    }

    document.querySelectorAll('.st-mode-pill').forEach(btn => {
      const active = btn.dataset.conn === next;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  // Skeleton map: walls, doors, room names FIRST (zero tokens), then tokens fade in smoothly
  function drawSkeletonMap() {
    const svg = $('st-skel-map');
    svg.innerHTML = '';

    // Corridor
    el('rect', { x: 10, y: 140, width: 400, height: 38, fill: 'var(--corridor)' }, svg);

    const rooms = [
      { name: 'Bed 1', x: 10, w: 128 },
      { name: 'Bed 2', x: 146, w: 128 },
      { name: 'Bed 3', x: 282, w: 128 }
    ];

    rooms.forEach(r => {
      el('rect', { x: r.x, y: 12, width: r.w, height: 128, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.5 }, svg);
      el('line', { x1: r.x + r.w / 2 - 16, y1: 140, x2: r.x + r.w / 2 + 16, y2: 140, stroke: 'var(--corridor)', 'stroke-width': 5 }, svg);
      el('rect', { x: r.x + 12, y: 14, width: r.w - 24, height: 9, fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.7 }, svg);
      txt(r.name, { x: r.x + 12, y: 44, 'font-size': 12.5, 'font-weight': 700, fill: 'var(--ink)' }, svg);
    });

    // Token group fades in when toggled (starts hidden with opacity: 0)
    const tg = el('g', { class: 'st-tok-group', opacity: state.tokensVisible ? 1 : 0 }, svg);
    // Bed 1 Ready token
    el('rect', { x: 24, y: 92, width: 100, height: 28, rx: 4, fill: 'var(--room)', stroke: 'var(--st-ready)', 'stroke-width': 1.75, 'stroke-dasharray': '4 3' }, tg);
    el('circle', { cx: 39, cy: 106, r: 6, fill: 'var(--room)', stroke: 'var(--st-ready)', 'stroke-width': 1.8 }, tg);
    el('path', { d: 'M36 106.2l2 2 4-4', fill: 'none', stroke: 'var(--st-ready)', 'stroke-width': 1.7, 'stroke-linecap': 'round' }, tg);
    txt('ICU-001', { x: 51, y: 110.5, 'font-family': 'Atkinson Hyperlegible Mono, monospace', 'font-size': 11.5, 'font-weight': 700, fill: 'var(--ink-2)' }, tg);

    // Bed 3 In use token
    el('rect', { x: 296, y: 92, width: 100, height: 28, rx: 4, fill: 'var(--room)', stroke: 'var(--st-inuse)', 'stroke-width': 1.75 }, tg);
    el('rect', { x: 305, y: 99.5, width: 13, height: 13, rx: 3, fill: 'var(--st-inuse)' }, tg);
    el('circle', { cx: 311.5, cy: 106, r: 3.5, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.2 }, tg);
    txt('ICU-003', { x: 324, y: 110.5, 'font-family': 'Atkinson Hyperlegible Mono, monospace', 'font-size': 11.5, 'font-weight': 700, fill: 'var(--ink)' }, tg);

    $('st-toggle-tokens').textContent = state.tokensVisible ? 'Reset to skeleton' : 'Fade tokens in';
  }

  function drawEmptyMap() {
    const svg = $('st-empty-map');
    svg.innerHTML = '';
    el('rect', { x: 10, y: 98, width: 400, height: 30, fill: 'var(--corridor)' }, svg);
    [{ n: 'Bed 1', x: 10 }, { n: 'Bed 2', x: 146 }, { n: 'Bed 3', x: 282 }].forEach(r => {
      el('rect', { x: r.x, y: 10, width: 128, height: 88, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.2 }, svg);
      el('line', { x1: r.x + 48, y1: 98, x2: r.x + 80, y2: 98, stroke: 'var(--corridor)', 'stroke-width': 5 }, svg);
      txt(r.n, { x: r.x + 12, y: 32, 'font-size': 12, 'font-weight': 600, fill: 'var(--ink-2)' }, svg);
    });
  }

  // Events
  $('st-btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('st-conn-pill').addEventListener('click', () => {
    const order = ['live', 'offline', 'reconnecting'];
    applyConn(order[(order.indexOf(state.conn) + 1) % order.length]);
  });
  document.querySelectorAll('.st-mode-pill').forEach(btn => {
    btn.addEventListener('click', () => applyConn(btn.dataset.conn));
  });
  $('st-toggle-tokens').addEventListener('click', () => {
    state.tokensVisible = !state.tokensVisible;
    drawSkeletonMap();
  });
  $('st-demo-clear').addEventListener('click', () => showToast('Filters cleared.'));
  $('st-retry-btn').addEventListener('click', () => showToast('Retrying device load…'));
  $('st-save-btn').addEventListener('click', () => showToast(`Kept "${$('st-room-input').value}" after failed save.`));

  applyTheme(state.theme);
  applyConn(state.conn);
})();
