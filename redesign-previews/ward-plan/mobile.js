/* ============================================================
   MediTrack — Mobile Floor Map Engine ("Linoleum and Ink")
   Reuses window.WARD_DATA (all 61 items, 4 requests, helpers).
   Purpose-built phone ward strip plans, 3-snap bottom sheet,
   pinch/double-tap zoom, live timer, and role-gated More menu.
   ============================================================ */

(function () {
  const {
    STALE_CHECKOUT_HOURS,
    DEPARTMENTS,
    EQUIPMENT,
    INITIAL_REQUESTS,
    getSemanticState,
    stateLabel,
    statePriority
  } = window.WARD_DATA;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const REDUCED_MOTION = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const params = new URLSearchParams(window.location.search);

  // Role visibility for More menu pages (Insights second, hidden for Staff)
  const ROLE_PAGES = {
    'Manager': [
      { id: 'ai', label: 'Insights', desc: 'Daily findings, fleet by ward, and weekly analysis', icon: 'i-spark', href: 'ai-insights.html' },
      { id: 'audit', label: 'Audit Log', desc: 'Check-outs, releases, and condition updates', icon: 'i-log', href: 'audit-log.html' },
      { id: 'users', label: 'Users', desc: 'Accounts and role permissions', icon: 'i-users', href: 'users.html' }
    ],
    'Senior Doctor': [
      { id: 'ai', label: 'Insights', desc: 'Daily findings and fleet by ward', icon: 'i-spark', href: 'ai-insights.html' },
      { id: 'audit', label: 'Audit Log', desc: 'Check-outs, releases, and condition updates', icon: 'i-log', href: 'audit-log.html' }
    ],
    'Staff': [
      { id: 'audit', label: 'Audit Log', desc: 'Recent equipment moves', icon: 'i-log', href: 'audit-log.html' }
    ]
  };

  // App state
  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    role: ROLE_PAGES[params.get('role')] ? params.get('role') : 'Manager',
    ward: params.get('ward') && (params.get('ward') === 'ALL' || DEPARTMENTS.includes(params.get('ward')))
      ? params.get('ward')
      : 'ICU',
    snap: ['peek', 'half', 'full'].includes(params.get('snap')) ? params.get('snap') : 'peek',
    equipment: EQUIPMENT.map(e => ({
      ...e,
      baseSeconds: e.hoursAgo != null ? Math.round(e.hoursAgo * 3600) : null
    })),
    startedAtMs: Date.now(),
    requests: INITIAL_REQUESTS.map(r => ({ ...r })),
    armedRejectId: null,
    selectedAssetId: params.get('asset') || null,
    currentRooms: [], // rendered room geometries for active ward
    fullVb: { x: 0, y: 0, w: 360, h: 520 },
    vb: { x: 0, y: 0, w: 360, h: 520 },
    animFrame: null
  };

  const $ = id => document.getElementById(id);
  const svgEl = $('m-plan-svg');
  const viewportEl = $('m-viewport');
  const sheetEl = $('m-sheet');
  const toastEl = $('m-toast');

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

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 2800);
  }

  // Parse request relative age to minutes so we reliably surface the OLDEST request
  function parseAgeMinutes(str) {
    const s = String(str || '').trim().toLowerCase();
    const h = s.match(/(\d+)\s*h/);
    if (h) return Number(h[1]) * 60;
    const m = s.match(/(\d+)\s*m/);
    if (m) return Number(m[1]);
    return 0;
  }

  function getOldestPendingRequest() {
    if (!state.requests.length) return null;
    return [...state.requests].sort((a, b) => parseAgeMinutes(b.createdAgo) - parseAgeMinutes(a.createdAgo))[0];
  }

  // Live timer (ticks every second for active checkouts)
  function getElapsedSeconds(eq) {
    if (eq.status !== 'In Use' || eq.baseSeconds == null) return null;
    const extra = Math.floor((Date.now() - state.startedAtMs) / 1000);
    return eq.baseSeconds + extra;
  }

  function formatLiveTimer(eq) {
    const totalSec = getElapsedSeconds(eq);
    if (totalSec == null) return 'Not checked out';
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }

  function formatShortTimer(eq) {
    const totalSec = getElapsedSeconds(eq);
    if (totalSec == null) return null;
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m`;
  }

  // Status visual helpers (colour + mandatory shape)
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

  function statusGlyphHtml(st, size = 14) {
    if (st === 'ready') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="var(--room)" stroke="var(--st-ready)" stroke-width="2"></circle><path d="M5.2 8.2l1.8 1.8 3.8-3.8" fill="none" stroke="var(--st-ready)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
    }
    if (st === 'in_use') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="3" fill="var(--st-inuse)"></rect><circle cx="8" cy="8" r="3.2" fill="none" stroke="var(--on-inuse)" stroke-width="1.4"></circle><path d="M8 6.2V8l1.3.8" fill="none" stroke="var(--on-inuse)" stroke-width="1.4" stroke-linecap="round"></path></svg>`;
    }
    if (st === 'due') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2L14.5 13.5H1.5Z" fill="var(--st-due)" stroke="var(--room)" stroke-width="0.5" stroke-linejoin="round"></path><path d="M8 6.1v3.2" stroke="var(--on-due)" stroke-width="1.6" stroke-linecap="round"></path><circle cx="8" cy="11.3" r="0.85" fill="var(--on-due)"></circle></svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2L14.8 8L8 14.8L1.2 8Z" fill="var(--on-fault)" opacity="0.24"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
  }

  function statusBadgeHtml(st, large = false) {
    return `<span class="m-status-badge st-${st}${large ? ' m-status-badge-lg' : ''}">${statusGlyphHtml(st, large ? 15 : 13)}<span>${stateLabel(st)}</span></span>`;
  }

  function drawStatusGlyphSvg(parent, st, cx, cy, size = 13) {
    const r = size / 2;
    if (st === 'ready') {
      el('circle', {
        cx, cy, r: r - 0.8,
        fill: 'var(--room)',
        stroke: 'var(--st-ready)',
        'stroke-width': 1.9
      }, parent);
      el('path', {
        d: `M${cx - r * 0.42} ${cy + 0.3} L${cx - r * 0.08} ${cy + r * 0.36} L${cx + r * 0.45} ${cy - r * 0.3}`,
        fill: 'none', stroke: 'var(--st-ready)', 'stroke-width': 1.75,
        'stroke-linecap': 'round', 'stroke-linejoin': 'round'
      }, parent);
    } else if (st === 'in_use') {
      const s = size - 1;
      el('rect', { x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: 3, fill: 'var(--st-inuse)' }, parent);
      el('circle', { cx, cy, r: s * 0.28, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.2 }, parent);
      el('path', {
        d: `M${cx} ${cy - s * 0.16} V${cy} L${cx + s * 0.13} ${cy + s * 0.08}`,
        fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.2, 'stroke-linecap': 'round'
      }, parent);
    } else if (st === 'due') {
      el('path', {
        d: `M${cx} ${cy - r} L${cx + r} ${cy + r - 0.8} L${cx - r} ${cy + r - 0.8} Z`,
        fill: 'var(--st-due)', stroke: 'var(--room)', 'stroke-width': 0.5, 'stroke-linejoin': 'round'
      }, parent);
      el('path', { d: `M${cx} ${cy - r * 0.26} V${cy + r * 0.22}`, stroke: 'var(--on-due)', 'stroke-width': 1.5, 'stroke-linecap': 'round' }, parent);
      el('circle', { cx, cy: cy + r * 0.55, r: 0.78, fill: 'var(--on-due)' }, parent);
    } else {
      el('path', {
        d: `M${cx} ${cy - r - 0.5} L${cx + r + 0.5} ${cy} L${cx} ${cy + r + 0.5} L${cx - r - 0.5} ${cy} Z`,
        fill: 'var(--on-fault)', opacity: 0.22
      }, parent);
      el('path', {
        d: `M${cx} ${cy - r * 0.45} V${cy + r * 0.14}`,
        stroke: 'var(--on-fault)', 'stroke-width': 1.8, 'stroke-linecap': 'round'
      }, parent);
      el('circle', { cx, cy: cy + r * 0.48, r: 0.88, fill: 'var(--on-fault)' }, parent);
    }
  }

  // Theme
  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('m-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    $('m-theme-label').textContent = state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    renderPlan();
    renderSheet();
  }

  // Role visibility
  function applyRole(role) {
    if (!ROLE_PAGES[role]) return;
    state.role = role;
    $('m-menu-role-label').textContent = role;
    $('m-more-role-sub').textContent = `Shown for ${role}`;
    document.querySelectorAll('.m-role-btn').forEach(btn => {
      const active = btn.dataset.role === role;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    renderRoleMenus();
  }

  function renderRoleMenus() {
    const pages = ROLE_PAGES[state.role];
    const hiddenNote = state.role === 'Manager'
      ? ''
      : (state.role === 'Senior Doctor'
        ? 'Users is for managers.'
        : 'Insights and Users are for senior doctors and managers.');

    $('m-more-list').innerHTML = pages.map(p => `
      <button type="button" class="m-more-row" data-nav-page="${esc(p.label)}" data-href="${esc(p.href || '')}">
        <svg width="20" height="20"><use href="#${esc(p.icon)}"></use></svg>
        <div>
          <div class="m-more-row-title">${esc(p.label)}</div>
          <div class="m-more-row-desc">${esc(p.desc)}</div>
        </div>
      </button>
    `).join('') + (hiddenNote ? `<div class="m-more-note">${esc(hiddenNote)}</div>` : '');

    $('m-menu-pages').innerHTML = `
      <div class="m-menu-label">Pages</div>
      <button type="button" class="m-menu-row" data-nav-page="Floor Map"><svg width="18" height="18"><use href="#i-map"></use></svg><span>Floor Map</span></button>
      ${state.role !== 'Staff' ? `<button type="button" class="m-menu-row" data-nav-page="Insights" data-href="ai-insights.html"><svg width="18" height="18"><use href="#i-spark"></use></svg><span>Insights</span></button>` : ''}
      <button type="button" class="m-menu-row" data-nav-page="Equipment"><svg width="18" height="18"><use href="#i-grid"></use></svg><span>Equipment (${state.equipment.length})</span></button>
      <button type="button" class="m-menu-row" data-nav-page="Requests"><svg width="18" height="18"><use href="#i-inbox"></use></svg><span>Requests (${state.requests.length})</span></button>
      ${pages.filter(p => p.id !== 'ai').map(p => `<button type="button" class="m-menu-row" data-nav-page="${esc(p.label)}" data-href="${esc(p.href || '')}"><svg width="18" height="18"><use href="#${esc(p.icon)}"></use></svg><span>${esc(p.label)}</span></button>`).join('')}
    `;

    document.querySelectorAll('[data-nav-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        const page = btn.dataset.navPage;
        const href = btn.dataset.href;
        closeAllOverlays();
        if (page === 'Floor Map') return;
        if (page === 'Requests') {
          openOverlay('m-req-overlay');
          renderRequestsOverlay();
          return;
        }
        if (href) {
          window.location.href = href;
          return;
        }
        showToast(`Select a device on the floor map to inspect it.`);
      });
    });
  }

  // ============================================================
  // PHONE WARD STRIP BLUEPRINTS (360-unit base width)
  // Every room name matches real DEPT_ROOMS from data.js
  // ============================================================
  function buildWardLayout(ward) {
    // Shared strip geometry: left 10..152 (w=142), aisle 152..208 (w=56), right 208..350 (w=142)
    if (ward === 'ICU') {
      return {
        viewH: 526,
        aisles: [
          { x: 152, y: 68, w: 56, h: 446 }
        ],
        rooms: [
          // Nurses' Station anchored at top end opening straight down central aisle
          { dept: 'ICU', room: "Nurses' Station", x: 10, y: 12, w: 340, h: 56, kind: 'station',
            door: { side: 'bottom', x1: 152, x2: 208, open: true }, showYou: true },
          // Left column: Beds 1–4 with headwalls on outer left wall
          { dept: 'ICU', room: 'Bed 1', x: 10, y: 68, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 2', x: 10, y: 160, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 3', x: 10, y: 252, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 4', x: 10, y: 344, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          // Right column: Beds 5–8 mirrored around central aisle
          { dept: 'ICU', room: 'Bed 5', x: 208, y: 68, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 6', x: 208, y: 160, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 7', x: 208, y: 252, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 8', x: 208, y: 344, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          // Support & unknown holding at bottom end (doors low so text stays clear)
          { dept: 'ICU', room: 'Equipment Store', x: 10, y: 444, w: 142, h: 70, kind: 'store', door: { side: 'right', pos: 0.66, w: 24, swing: 'in' } },
          { dept: 'ICU', room: 'Other / Unspecified', x: 208, y: 444, w: 142, h: 70, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
        ]
      };
    }

    if (ward === 'General Ward') {
      return {
        viewH: 374,
        aisles: [
          { x: 152, y: 12, w: 56, h: 350 }
        ],
        rooms: [
          { dept: ward, room: "Nurses' Station", x: 10, y: 12, w: 142, h: 62, kind: 'station', door: { side: 'right', pos: 0.62, w: 22, open: true } },
          { dept: ward, room: 'Equipment Store', x: 208, y: 12, w: 142, h: 62, kind: 'store', door: { side: 'left', pos: 0.64, w: 22, open: true } },
          { dept: ward, room: 'Corridor', x: 152, y: 74, w: 56, h: 288, kind: 'corridor-room' },
          { dept: ward, room: 'Room 101', x: 10, y: 74, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 102', x: 208, y: 74, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 103', x: 10, y: 170, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 104', x: 208, y: 170, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 105', x: 10, y: 266, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Other / Unspecified', x: 208, y: 266, w: 142, h: 96, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
        ]
      };
    }

    if (ward === 'Emergency') {
      return {
        viewH: 462,
        aisles: [
          { x: 152, y: 12, w: 56, h: 364 }
        ],
        rooms: [
          { dept: ward, room: 'Triage', x: 10, y: 12, w: 142, h: 72, fixture: 'desk', door: { side: 'right', pos: 0.56, w: 28, open: true } },
          { dept: ward, room: 'Equipment Store', x: 208, y: 12, w: 142, h: 72, kind: 'store', door: { side: 'left', pos: 0.64, w: 24, swing: 'in' } },
          { dept: ward, room: 'Resus Bay', x: 10, y: 84, w: 142, h: 96, fixture: 'trolley', door: { side: 'right', pos: 0.54, w: 30, open: true } },
          { dept: ward, room: 'Trauma Room', x: 208, y: 84, w: 142, h: 96, fixture: 'trolley', door: { side: 'left', pos: 0.54, w: 30, open: true } },
          { dept: ward, room: 'Bay 1', x: 10, y: 180, w: 142, h: 92, fixture: 'trolley', door: { side: 'right', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Bay 2', x: 208, y: 180, w: 142, h: 92, fixture: 'trolley', door: { side: 'left', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Bay 3', x: 10, y: 272, w: 142, h: 92, fixture: 'trolley', door: { side: 'right', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Bay 4', x: 208, y: 272, w: 142, h: 92, fixture: 'trolley', door: { side: 'left', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Other / Unspecified', x: 10, y: 376, w: 340, h: 74, kind: 'holding', door: { side: 'top', x1: 156, x2: 204, swing: 'in' } }
        ]
      };
    }

    if (ward === 'Operation Theatre') {
      return {
        viewH: 410,
        aisles: [
          { x: 152, y: 12, w: 56, h: 312 }
        ],
        rooms: [
          { dept: ward, room: 'Scrub Area', x: 10, y: 12, w: 142, h: 76, fixture: 'scrub', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { dept: ward, room: 'Equipment Store', x: 208, y: 12, w: 142, h: 76, kind: 'store', door: { side: 'left', pos: 0.64, w: 24, swing: 'in' } },
          { dept: ward, room: 'Theatre 1', x: 10, y: 88, w: 142, h: 112, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 30, swing: 'in' } },
          { dept: ward, room: 'Theatre 2', x: 208, y: 88, w: 142, h: 112, fixture: 'op-table', door: { side: 'left', pos: 0.56, w: 30, swing: 'in' } },
          { dept: ward, room: 'Theatre 3', x: 10, y: 200, w: 142, h: 112, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 30, swing: 'in' } },
          { dept: ward, room: 'Recovery Room', x: 208, y: 200, w: 142, h: 112, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 30, open: true } },
          { dept: ward, room: 'Other / Unspecified', x: 10, y: 324, w: 340, h: 74, kind: 'holding', door: { side: 'top', x1: 156, x2: 204, swing: 'in' } }
        ]
      };
    }

    if (ward === 'Maternity Ward') {
      return {
        viewH: 416,
        aisles: [
          { x: 152, y: 12, w: 56, h: 392 }
        ],
        rooms: [
          { dept: ward, room: 'Labour Room 1', x: 10, y: 12, w: 142, h: 100, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Labour Room 2', x: 208, y: 12, w: 142, h: 100, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Delivery Room 1', x: 10, y: 112, w: 142, h: 104, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Delivery Room 2', x: 208, y: 112, w: 142, h: 104, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Post-natal Bay', x: 10, y: 216, w: 142, h: 98, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { dept: ward, room: 'NICU', x: 208, y: 216, w: 142, h: 98, fixture: 'nicu', door: { side: 'left', pos: 0.56, w: 26, open: true } },
          { dept: ward, room: 'Equipment Store', x: 10, y: 326, w: 142, h: 78, kind: 'store', door: { side: 'right', pos: 0.64, w: 24, swing: 'in' } },
          { dept: ward, room: 'Other / Unspecified', x: 208, y: 326, w: 142, h: 78, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
        ]
      };
    }

    // Radiology
    return {
      viewH: 348,
      aisles: [
        { x: 152, y: 12, w: 56, h: 324 }
      ],
      rooms: [
        { dept: ward, room: 'X-Ray Room', x: 10, y: 12, w: 142, h: 110, fixture: 'xray', door: { side: 'right', pos: 0.56, w: 28, swing: 'in' } },
        { dept: ward, room: 'CT Suite', x: 208, y: 12, w: 142, h: 110, fixture: 'ct', door: { side: 'left', pos: 0.56, w: 28, swing: 'in' } },
        { dept: ward, room: 'Ultrasound Room', x: 10, y: 122, w: 142, h: 110, fixture: 'ultrasound', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
        { dept: ward, room: 'Reporting Room', x: 208, y: 122, w: 142, h: 110, fixture: 'desk', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
        { dept: ward, room: 'Equipment Store', x: 10, y: 244, w: 142, h: 92, kind: 'store', door: { side: 'right', pos: 0.64, w: 26, swing: 'in' } },
        { dept: ward, room: 'Other / Unspecified', x: 208, y: 244, w: 142, h: 92, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
      ]
    };
  }

  function groupedByRoom(ward) {
    const map = {};
    for (const eq of state.equipment) {
      if (ward !== 'ALL' && eq.dept !== ward) continue;
      if (!map[eq.room]) map[eq.room] = [];
      map[eq.room].push(eq);
    }
    for (const room in map) {
      map[room].sort((a, b) => {
        const dp = statePriority(getSemanticState(b)) - statePriority(getSemanticState(a));
        if (dp !== 0) return dp;
        return a.id.localeCompare(b.id);
      });
    }
    return map;
  }

  // Draw crisp door gap (erases 3px wall) + optional 1px swing arc
  function drawDoor(parent, room) {
    const d = room.door;
    if (!d) return;
    if (d.side === 'bottom' && d.x1 != null) {
      el('line', { x1: d.x1, y1: room.y + room.h, x2: d.x2, y2: room.y + room.h, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      return;
    }
    if (d.side === 'top' && d.x1 != null) {
      el('line', { x1: d.x1, y1: room.y, x2: d.x2, y2: room.y, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      return;
    }
    const dw = d.w || 28;
    const cy = room.y + room.h * (d.pos || 0.5);
    const y1 = cy - dw / 2;
    const y2 = cy + dw / 2;
    if (d.side === 'right') {
      const x = room.x + room.w;
      el('line', { x1: x, y1, x2: x, y2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      if (d.swing === 'in') {
        const rad = Math.min(14, dw * 0.55);
        el('path', { d: `M${x} ${y1} L${x - rad} ${y1}`, stroke: 'var(--ink-2)', 'stroke-width': 1.2, fill: 'none' }, parent);
        el('path', { d: `M${x - rad} ${y1} A${rad} ${rad} 0 0 0 ${x} ${y1 + rad}`, stroke: 'var(--ink-3)', 'stroke-width': 1, fill: 'none', opacity: 0.72 }, parent);
      }
    } else if (d.side === 'left') {
      const x = room.x;
      el('line', { x1: x, y1, x2: x, y2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      if (d.swing === 'in') {
        const rad = Math.min(14, dw * 0.55);
        el('path', { d: `M${x} ${y1} L${x + rad} ${y1}`, stroke: 'var(--ink-2)', 'stroke-width': 1.2, fill: 'none' }, parent);
        el('path', { d: `M${x + rad} ${y1} A${rad} ${rad} 0 0 1 ${x} ${y1 + rad}`, stroke: 'var(--ink-3)', 'stroke-width': 1, fill: 'none', opacity: 0.72 }, parent);
      }
    }
  }

  // Draw ICU headwall strip + mirrored plan-view bed symbol
  function drawIcuBed(parent, room, isOccupied) {
    const isLeftCol = room.headwall === 'left';
    const hwX = isLeftCol ? room.x + 2 : room.x + room.w - 10;
    const hwY = room.y + 8;
    const hwH = room.h - 16;

    // Headwall strip with 3 gas/monitor outlets
    el('rect', {
      x: hwX, y: hwY, width: 8, height: hwH, rx: 1,
      fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.75
    }, parent);
    for (let i = 0; i < 3; i++) {
      el('circle', {
        cx: hwX + 4, cy: hwY + 14 + i * 24, r: 1.8,
        fill: 'var(--room)', stroke: 'var(--ink-3)', 'stroke-width': 0.75
      }, parent);
    }

    // Bed protruding perpendicularly from headwall
    const bw = 48;
    const bh = 30;
    const bx = isLeftCol ? hwX + 10 : hwX - 2 - bw;
    const by = room.y + 24;

    if (isOccupied) {
      el('rect', {
        x: bx, y: by, width: bw, height: bh, rx: 3,
        fill: 'var(--fixture)', stroke: 'var(--ink-2)', 'stroke-width': 1.3
      }, parent);
      const px = isLeftCol ? bx + 4 : bx + bw - 14;
      el('rect', {
        x: px, y: by + 6, width: 10, height: bh - 12, rx: 2,
        fill: 'var(--room)', stroke: 'var(--ink-3)', 'stroke-width': 0.85
      }, parent);
      const sx = isLeftCol ? bx + 20 : bx + bw - 20;
      el('line', { x1: sx, y1: by + 3, x2: sx, y2: by + bh - 3, stroke: 'var(--ink-3)', 'stroke-width': 0.9 }, parent);
    } else {
      el('rect', {
        x: bx, y: by, width: bw, height: bh, rx: 3,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.15, 'stroke-dasharray': '4 3'
      }, parent);
      const px = isLeftCol ? bx + 5 : bx + bw - 13;
      el('rect', {
        x: px, y: by + 7, width: 8, height: bh - 14, rx: 2,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.8, 'stroke-dasharray': '3 2', opacity: 0.7
      }, parent);
    }
  }

  // Minimal ink fixtures for non-ICU rooms
  function drawFixture(parent, room, hasInUse) {
    const f = room.fixture;
    if (!f) return;
    const cx = room.x + room.w / 2;
    const fy = room.y + 26;
    const dash = hasInUse ? null : '4 3';
    const stroke = hasInUse ? 'var(--ink-2)' : 'var(--ink-3)';

    if (f === 'gw-bed' || f === 'trolley') {
      el('rect', { x: cx - 22, y: fy, width: 44, height: 26, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke, 'stroke-width': 1.15, 'stroke-dasharray': dash }, parent);
      el('rect', { x: cx - 18, y: fy + 5, width: 9, height: 16, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.8 }, parent);
    } else if (f === 'op-table') {
      el('rect', { x: cx - 16, y: fy + 2, width: 32, height: 34, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke, 'stroke-width': 1.2 }, parent);
      el('line', { x1: cx - 26, y1: fy + 18, x2: cx + 26, y2: fy + 18, stroke, 'stroke-width': 1.5 }, parent);
      el('circle', { cx, cy: fy + 18, r: 10, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.9, 'stroke-dasharray': '3 2' }, parent);
    } else if (f === 'xray') {
      el('rect', { x: cx - 18, y: fy + 4, width: 36, height: 28, rx: 2, fill: hasInUse ? 'var(--fixture)' : 'none', stroke, 'stroke-width': 1.15 }, parent);
      el('line', { x1: cx - 26, y1: fy + 18, x2: cx + 26, y2: fy + 18, stroke: 'var(--ink-2)', 'stroke-width': 1.2 }, parent);
    } else if (f === 'ct') {
      el('rect', { x: cx - 24, y: fy + 4, width: 48, height: 12, rx: 2, fill: 'none', stroke, 'stroke-width': 1.25 }, parent);
      el('circle', { cx, cy: fy + 10, r: 4.5, fill: 'var(--room)', stroke, 'stroke-width': 1 }, parent);
      el('rect', { x: cx - 10, y: fy + 16, width: 20, height: 20, rx: 2, fill: hasInUse ? 'var(--fixture)' : 'none', stroke, 'stroke-width': 1.1 }, parent);
    } else if (f === 'ultrasound') {
      el('rect', { x: cx - 20, y: fy + 4, width: 24, height: 30, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke, 'stroke-width': 1.15 }, parent);
      el('rect', { x: cx + 10, y: fy + 10, width: 12, height: 18, rx: 2, fill: 'none', stroke: 'var(--ink-2)', 'stroke-width': 1 }, parent);
    } else if (f === 'scrub') {
      el('rect', { x: cx - 24, y: fy + 6, width: 48, height: 14, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1 }, parent);
      el('circle', { cx: cx - 10, cy: fy + 13, r: 1.8, fill: 'var(--ink-3)' }, parent);
      el('circle', { cx: cx + 10, cy: fy + 13, r: 1.8, fill: 'var(--ink-3)' }, parent);
    } else if (f === 'nicu') {
      el('rect', { x: cx - 24, y: fy + 4, width: 20, height: 14, rx: 4, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1 }, parent);
      el('rect', { x: cx + 4, y: fy + 4, width: 20, height: 14, rx: 4, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1 }, parent);
    } else if (f === 'desk') {
      el('rect', { x: cx - 24, y: fy + 6, width: 48, height: 12, rx: 1, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1 }, parent);
    }
  }

  // Draw compact mobile token: status shape + short ID (always >= 11px on screen)
  function drawToken(parent, eq, extraCount, room, slotX, slotY, maxW) {
    const st = getSemanticState(eq);
    const isFault = st === 'fault';
    const isDue = st === 'due';
    const isLastSeen = eq.status === 'Available' && eq.condition === 'Usable';
    const isSelected = eq.id === state.selectedAssetId;

    const shortId = eq.id.replace('MT-', '');
    const badgeW = extraCount > 0 ? 25 : 0;
    const w = Math.min(maxW, Math.max(88, shortId.length * 7.5 + 27 + badgeW));
    const h = 25;

    const g = el('g', {
      class: 'm-token-g',
      tabindex: '0',
      role: 'button',
      'aria-label': `${eq.id} ${eq.name}, ${stateLabel(st)}, ${eq.room}${extraCount ? `, plus ${extraCount} more` : ''}`
    }, parent);

    // Selection ink ring
    el('rect', {
      class: 'm-token-ring',
      x: slotX - 3, y: slotY - 3, width: w + 6, height: h + 6, rx: 6,
      fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5,
      opacity: isSelected ? 1 : 0
    }, g);

    let bg = 'var(--room)';
    if (isFault) bg = 'var(--st-fault)';
    else if (isDue) bg = 'var(--st-due-tint)';

    el('rect', {
      x: slotX, y: slotY, width: w, height: h, rx: 4,
      fill: bg,
      stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
      'stroke-width': isSelected ? 2 : (isLastSeen ? 1.3 : 1.75),
      'stroke-dasharray': isLastSeen ? '4 3' : null
    }, g);

    drawStatusGlyphSvg(g, st, slotX + 12, slotY + h / 2, 13);

    const textFill = isFault ? 'var(--on-fault)' : (isDue ? 'var(--st-due-text)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink)'));
    txt(shortId, {
      x: slotX + 22, y: slotY + 16.5,
      'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
      'font-size': 11.8,
      'font-weight': 700,
      fill: textFill
    }, g);

    if (extraCount > 0) {
      const bx = slotX + w - 23;
      el('rect', {
        x: bx, y: slotY + 4, width: 19, height: 17, rx: 4,
        fill: isFault ? 'var(--on-fault)' : 'var(--ink)'
      }, g);
      txt(`+${extraCount}`, {
        x: bx + 9.5, y: slotY + 16.2,
        'text-anchor': 'middle',
        'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
        'font-size': 11.5,
        'font-weight': 700,
        fill: isFault ? 'var(--st-fault)' : 'var(--on-ink)'
      }, g);
    }

    g.addEventListener('click', e => {
      e.stopPropagation();
      selectAsset(eq.id, { openFull: true, recenter: true });
    });
    g.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectAsset(eq.id, { openFull: true, recenter: true });
      }
    });
  }

  function addHatchDefs(svg) {
    const defs = el('defs', {}, svg);
    // Diagonal hatch strictly reserved for Fault (and light amber hatch for Due)
    const pFault = el('pattern', {
      id: 'm-hatch-fault', width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'
    }, defs);
    el('rect', { width: 9, height: 9, fill: 'var(--st-fault-tint)' }, pFault);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 9, stroke: 'var(--st-fault)', 'stroke-width': 2, opacity: 0.30 }, pFault);

    const pDue = el('pattern', {
      id: 'm-hatch-due', width: 10, height: 10, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'
    }, defs);
    el('rect', { width: 10, height: 10, fill: 'var(--st-due-tint)' }, pDue);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 10, stroke: 'var(--st-due)', 'stroke-width': 1.1, opacity: 0.18 }, pDue);
  }

  // Render "All wards" architectural overview fitted to 360px phone width
  function renderAllWardsPlan() {
    svgEl.innerHTML = '';
    addHatchDefs(svgEl);

    const viewH = 446;
    state.currentRooms = [];
    state.fullVb = { x: 0, y: 0, w: 360, h: viewH };

    // Architectural corridor spine connecting the 6 wards
    el('rect', { x: 170, y: 12, width: 20, height: 422, fill: 'var(--corridor)' }, svgEl);
    el('rect', { x: 10, y: 146, width: 340, height: 16, fill: 'var(--corridor)' }, svgEl);
    el('rect', { x: 10, y: 288, width: 340, height: 16, fill: 'var(--corridor)' }, svgEl);

    const positions = [
      { ward: 'ICU', x: 10, y: 12, w: 160, h: 134, door: 'right' },
      { ward: 'Emergency', x: 190, y: 12, w: 160, h: 134, door: 'left' },
      { ward: 'General Ward', x: 10, y: 162, w: 160, h: 126, door: 'right' },
      { ward: 'Operation Theatre', x: 190, y: 162, w: 160, h: 126, door: 'left' },
      { ward: 'Maternity Ward', x: 10, y: 304, w: 160, h: 130, door: 'right' },
      { ward: 'Radiology', x: 190, y: 304, w: 160, h: 130, door: 'left' }
    ];

    positions.forEach(p => {
      const items = state.equipment.filter(e => e.dept === p.ward);
      const counts = { ready: 0, in_use: 0, due: 0, fault: 0 };
      items.forEach(e => counts[getSemanticState(e)]++);
      const total = items.length || 1;

      const g = el('g', {
        class: 'm-ward-card',
        tabindex: '0',
        role: 'button',
        'aria-label': `${p.ward}, ${items.length} devices, ${counts.fault} fault, ${counts.due} due`
      }, svgEl);

      // Room fill (fault hatch / due tint / clean room floor)
      const fill = counts.fault > 0
        ? 'url(#m-hatch-fault)'
        : (counts.due > 0 ? 'url(#m-hatch-due)' : 'var(--room)');

      el('rect', {
        class: 'm-ward-outline',
        x: p.x, y: p.y, width: p.w, height: p.h,
        fill, stroke: 'var(--wall)', 'stroke-width': 2.5
      }, g);

      // Door opening onto central spine corridor
      const dx = p.door === 'right' ? p.x + p.w : p.x;
      el('line', { x1: dx, y1: p.y + p.h / 2 - 12, x2: dx, y2: p.y + p.h / 2 + 12, stroke: 'var(--corridor)', 'stroke-width': 5 }, g);

      // Subtle architectural partition hint lines inside
      el('line', { x1: p.x + 12, y1: p.y + p.h - 46, x2: p.x + p.w - 12, y2: p.y + p.h - 46, stroke: 'var(--ink-3)', 'stroke-width': 0.9, opacity: 0.35, 'stroke-dasharray': '3 3' }, g);

      txt(p.ward, {
        x: p.x + 12, y: p.y + 26,
        'font-size': 13.5, 'font-weight': 700, fill: 'var(--ink)'
      }, g);

      txt(`${items.length} devices`, {
        x: p.x + 12, y: p.y + 44,
        'font-size': 11.5, 'font-weight': 500, fill: 'var(--ink-2)'
      }, g);

      // Readiness bar
      const bw = p.w - 24;
      const by = p.y + 56;
      el('rect', { x: p.x + 12, y: by, width: bw, height: 7, rx: 4, fill: 'var(--corridor)' }, g);
      let curX = p.x + 12;
      [['fault', 'var(--st-fault)'], ['due', 'var(--st-due)'], ['in_use', 'var(--st-inuse)'], ['ready', 'var(--st-ready)']].forEach(([k, col]) => {
        if (!counts[k]) return;
        const sw = (counts[k] / total) * bw;
        el('rect', { x: curX, y: by, width: Math.max(4, sw), height: 7, rx: 2, fill: col }, g);
        curX += sw;
      });

      // Attention counts at bottom with mandatory status shapes
      let chipX = p.x + 12;
      const chipY = p.y + p.h - 24;
      if (counts.fault > 0) {
        el('rect', { x: chipX, y: chipY - 12, width: 64, height: 22, rx: 4, fill: 'var(--st-fault)' }, g);
        drawStatusGlyphSvg(g, 'fault', chipX + 11, chipY - 1, 12);
        txt(`${counts.fault} fault`, { x: chipX + 20, y: chipY + 3, 'font-size': 11, 'font-weight': 700, fill: 'var(--on-fault)' }, g);
        chipX += 70;
      }
      if (counts.due > 0) {
        el('rect', { x: chipX, y: chipY - 12, width: 58, height: 22, rx: 4, fill: 'var(--st-due-tint)', stroke: 'var(--st-due)', 'stroke-width': 1 }, g);
        drawStatusGlyphSvg(g, 'due', chipX + 11, chipY - 1, 11);
        txt(`${counts.due} due`, { x: chipX + 20, y: chipY + 3, 'font-size': 11, 'font-weight': 700, fill: 'var(--st-due-text)' }, g);
      } else if (counts.fault === 0) {
        txt(`${counts.ready} ready, ${counts.in_use} in use`, { x: chipX, y: chipY + 3, 'font-size': 11, 'font-weight': 600, fill: 'var(--ink-2)' }, g);
      }

      g.addEventListener('click', () => setWard(p.ward));
      g.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setWard(p.ward); }
      });
    });

    svgEl.setAttribute('aria-label', 'All six hospital wards overview map');
    $('m-zoom-ward-label').textContent = 'All wards';
    setViewBoxImmediate(state.fullVb);
  }

  // Render active single ward strip plan
  function renderPlan() {
    if (state.ward === 'ALL') {
      renderAllWardsPlan();
      return;
    }

    const layout = buildWardLayout(state.ward);
    const byRoom = groupedByRoom(state.ward);
    state.currentRooms = layout.rooms;
    state.fullVb = { x: 0, y: 0, w: 360, h: layout.viewH };

    svgEl.innerHTML = '';
    addHatchDefs(svgEl);

    // 1. Aisles (corridor linoleum tone)
    const aisleG = el('g', {}, svgEl);
    layout.aisles.forEach(a => {
      el('rect', { x: a.x, y: a.y, width: a.w, height: a.h, fill: 'var(--corridor)' }, aisleG);
    });

    // Subtle aisle label (ICU only? keep crisp & clean, vertical 11px ink-3)
    if (state.ward === 'ICU') {
      txt('Central aisle', {
        x: 180, y: 256,
        'text-anchor': 'middle',
        'font-size': 11.8,
        'font-weight': 600,
        fill: 'var(--ink-3)',
        transform: 'rotate(-90 180 256)'
      }, aisleG);
    }

    // 2. Rooms (floor tint / fault hatch / crisp 2.5px–3px ink walls)
    const roomG = el('g', {}, svgEl);
    const doorG = el('g', {}, svgEl);
    const detailG = el('g', {}, svgEl);
    const tokenG = el('g', {}, svgEl);

    layout.rooms.forEach(r => {
      const items = byRoom[r.room] || [];
      const hasFault = items.some(e => getSemanticState(e) === 'fault');
      const hasDue = items.some(e => getSemanticState(e) === 'due');
      const hasInUse = items.some(e => e.status === 'In Use');

      if (r.kind === 'corridor-room') {
        // Real General Ward "Corridor" room sits cleanly inside the central aisle
        txt('Corridor', {
          x: r.x + r.w / 2, y: r.y + r.h - 14,
          'text-anchor': 'middle',
          'font-size': 11,
          'font-weight': 600,
          fill: 'var(--ink-3)',
          transform: `rotate(-90 ${r.x + r.w / 2} ${r.y + r.h - 14})`
        }, detailG);
        if (items.length) {
          const primary = items[0];
          const extra = items.length - 1;
          const px = r.x + r.w / 2;
          const py = r.y + 84;
          const isSelected = primary.id === state.selectedAssetId;
          const st = getSemanticState(primary);
          const pinG = el('g', {
            class: 'm-token-g',
            tabindex: '0',
            role: 'button',
            'aria-label': `${primary.id} ${primary.name}, ${stateLabel(st)}, Corridor${extra ? `, plus ${extra} more` : ''}`
          }, tokenG);
          el('rect', {
            class: 'm-token-ring',
            x: px - 26, y: py - 24, width: 52, height: 50, rx: 6,
            fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5,
            opacity: isSelected ? 1 : 0
          }, pinG);
          el('rect', {
            x: px - 23, y: py - 21, width: 46, height: 44, rx: 4,
            fill: 'var(--room)',
            stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
            'stroke-width': isSelected ? 2 : 1.5,
            'stroke-dasharray': primary.status === 'Available' ? '4 3' : null
          }, pinG);
          drawStatusGlyphSvg(pinG, st, px, py - 6, 13);
          txt(primary.id.replace('MT-GW-', 'GW-'), {
            x: px, y: py + 15,
            'text-anchor': 'middle',
            'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
            'font-size': 11, 'font-weight': 700, fill: 'var(--ink)'
          }, pinG);
          if (extra > 0) {
            el('rect', { x: px + 8, y: py - 28, width: 19, height: 16, rx: 4, fill: 'var(--ink)' }, pinG);
            txt(`+${extra}`, {
              x: px + 17.5, y: py - 16.5,
              'text-anchor': 'middle',
              'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
              'font-size': 11, 'font-weight': 700, fill: 'var(--on-ink)'
            }, pinG);
          }
          pinG.addEventListener('click', e => {
            e.stopPropagation();
            selectAsset(primary.id, { openFull: true, recenter: true });
          });
        }
        return;
      }

      // Room floor fill
      let fill = 'var(--room)';
      if (hasFault) fill = 'url(#m-hatch-fault)';
      else if (hasDue) fill = 'url(#m-hatch-due)';
      else if (r.kind === 'station' || r.kind === 'store') fill = 'var(--panel)';

      const rect = el('rect', {
        class: 'm-room-hit',
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill,
        stroke: 'var(--wall)',
        'stroke-width': r.kind === 'holding' ? 2 : 2.75,
        'stroke-dasharray': r.kind === 'holding' ? '6 4' : null
      }, roomG);

      rect.addEventListener('click', () => {
        if (items.length) {
          selectAsset(items[0].id, { openFull: true, recenter: true });
        } else {
          showToast(`${r.room}: no equipment assigned`);
        }
      });

      drawDoor(doorG, r);

      // Bed / architectural fixtures
      if (r.isBed) {
        drawIcuBed(detailG, r, hasInUse);
      } else if (r.fixture) {
        drawFixture(detailG, r, hasInUse);
      }

      // Room label (never under 11px)
      const labelX = r.isBed
        ? (r.headwall === 'left' ? r.x + 18 : r.x + r.w - 18)
        : r.x + 10;
      const labelAnchor = r.isBed && r.headwall === 'right' ? 'end' : 'start';
      txt(r.room, {
        x: labelX, y: r.y + 18,
        'text-anchor': labelAnchor,
        'font-size': 11.8,
        'font-weight': 700,
        fill: 'var(--ink)'
      }, detailG);

      if (r.kind === 'holding') {
        txt('Location unknown', {
          x: r.x + 10, y: r.y + 33,
          'font-size': 11.8,
          'font-weight': 500,
          fill: 'var(--ink-2)'
        }, detailG);
      }

      // Nurses' station "You" dot
      if (r.showYou) {
        const yx = 180;
        const yy = r.y + r.h - 14;
        el('circle', { cx: yx, cy: yy, r: 5, fill: 'var(--ink)' }, detailG);
        txt('You', { x: yx + 10, y: yy + 4, 'font-size': 11.8, 'font-weight': 700, fill: 'var(--ink-2)' }, detailG);
      }

      // Compact token placement inside room (status shape + short ID)
      if (items.length) {
        const primary = items[0];
        const extra = items.length - 1;
        let tx = r.x + 10;
        let ty = r.y + r.h - 32;
        let maxW = r.w - 20;

        if (r.isBed) {
          tx = r.headwall === 'left' ? r.x + 17 : r.x + 12;
          maxW = r.w - 28;
          ty = r.y + r.h - 31;
        } else if (r.kind === 'station' && r.w > 200) {
          // ICU wide Nurses' Station: put token neatly on the right side
          tx = r.x + r.w - 116;
          ty = r.y + 16;
          maxW = 104;
        } else if (r.kind === 'holding' && r.w > 200) {
          tx = r.x + r.w - 122;
          ty = r.y + 24;
          maxW = 110;
        }
        drawToken(tokenG, primary, extra, r, tx, ty, maxW);
      }
    });

    svgEl.setAttribute('aria-label', `${state.ward} floor plan strip`);
    $('m-zoom-ward-label').textContent = state.ward === 'ALL' ? 'All wards' : state.ward;
    // Keep current viewBox if valid inside same ward; otherwise fit
    const isSameWidth = Math.abs(state.vb.w - state.fullVb.w) < 4 && Math.abs(state.vb.h - state.fullVb.h) < 4;
    if (isSameWidth || state.vb.w <= 0) {
      setViewBoxImmediate(state.fullVb);
    } else {
      setViewBoxImmediate(state.vb);
    }
  }

  // ============================================================
  // VIEWBOX ZOOM & PAN (Pinch, Double-tap, +, -, Fit)
  // ============================================================
  function clampViewBox(vb) {
    const fw = state.fullVb.w;
    const fh = state.fullVb.h;
    const w = Math.min(fw, Math.max(fw * 0.42, vb.w));
    const h = (w / fw) * fh;
    const x = Math.max(-24, Math.min(fw - w + 24, vb.x));
    const y = Math.max(-24, Math.min(fh - h + 24, vb.y));
    return { x, y, w, h };
  }

  function setViewBoxImmediate(vb) {
    state.vb = { ...vb };
    svgEl.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
  }

  function animateViewBox(target, duration = 220) {
    if (state.animFrame) cancelAnimationFrame(state.animFrame);
    const dest = clampViewBox(target);
    if (REDUCED_MOTION() || duration <= 0) {
      setViewBoxImmediate(dest);
      return;
    }
    const start = { ...state.vb };
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      setViewBoxImmediate({
        x: start.x + (dest.x - start.x) * ease,
        y: start.y + (dest.y - start.y) * ease,
        w: start.w + (dest.w - start.w) * ease,
        h: start.h + (dest.h - start.h) * ease
      });
      if (p < 1) state.animFrame = requestAnimationFrame(step);
      else state.animFrame = null;
    }
    state.animFrame = requestAnimationFrame(step);
  }

  function fitPlan(animate = true) {
    if (animate) animateViewBox(state.fullVb);
    else setViewBoxImmediate(state.fullVb);
  }

  function zoomBy(factor, focalSvgPt = null) {
    const cx = focalSvgPt ? focalSvgPt.x : state.vb.x + state.vb.w / 2;
    const cy = focalSvgPt ? focalSvgPt.y : state.vb.y + state.vb.h / 2;
    const nw = state.vb.w * factor;
    const nh = state.vb.h * factor;
    const rx = (cx - state.vb.x) / state.vb.w;
    const ry = (cy - state.vb.y) / state.vb.h;
    animateViewBox({ x: cx - nw * rx, y: cy - nh * ry, w: nw, h: nh }, 160);
  }

  function clientToSvg(clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    const rx = (clientX - rect.left) / (rect.width || 1);
    const ry = (clientY - rect.top) / (rect.height || 1);
    return {
      x: state.vb.x + rx * state.vb.w,
      y: state.vb.y + ry * state.vb.h
    };
  }

  function recenterOnRoom(roomName) {
    const r = state.currentRooms.find(rm => rm.room === roomName);
    if (!r) return;
    const targetW = Math.min(state.fullVb.w, Math.max(state.fullVb.w * 0.68, r.w * 1.9));
    const targetH = (targetW / state.fullVb.w) * state.fullVb.h;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    animateViewBox({ x: cx - targetW / 2, y: cy - targetH / 2, w: targetW, h: targetH });
  }

  // Touch / Pointer pinch, pan, and double-tap
  const activePointers = new Map();
  let panStart = null;
  let pinchStart = null;
  let lastTapAt = 0;

  viewportEl.addEventListener('pointerdown', e => {
    if (e.target.closest('.m-token-g') || e.target.closest('.m-ward-card')) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      const now = Date.now();
      if (now - lastTapAt < 280) {
        const pt = clientToSvg(e.clientX, e.clientY);
        const isZoomed = state.vb.w < state.fullVb.w * 0.88;
        if (isZoomed) fitPlan(true);
        else zoomBy(0.62, pt);
        lastTapAt = 0;
        return;
      }
      lastTapAt = now;
      panStart = { x: e.clientX, y: e.clientY, vb: { ...state.vb } };
    } else if (activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      pinchStart = { dist, vb: { ...state.vb }, midSvg: clientToSvg(midX, midY) };
      panStart = null;
    }
  });

  viewportEl.addEventListener('pointermove', e => {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pinchStart && activePointers.size === 2) {
      const pts = [...activePointers.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (pinchStart.dist > 8 && dist > 8) {
        const scale = pinchStart.dist / dist;
        const nw = pinchStart.vb.w * scale;
        const nh = (nw / state.fullVb.w) * state.fullVb.h;
        const rx = (pinchStart.midSvg.x - pinchStart.vb.x) / pinchStart.vb.w;
        const ry = (pinchStart.midSvg.y - pinchStart.vb.y) / pinchStart.vb.h;
        setViewBoxImmediate(clampViewBox({
          x: pinchStart.midSvg.x - nw * rx,
          y: pinchStart.midSvg.y - nh * ry,
          w: nw,
          h: nh
        }));
      }
    } else if (panStart && activePointers.size === 1) {
      const rect = svgEl.getBoundingClientRect();
      const dx = ((e.clientX - panStart.x) / (rect.width || 1)) * panStart.vb.w;
      const dy = ((e.clientY - panStart.y) / (rect.height || 1)) * panStart.vb.h;
      if (Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y) > 4) {
        setViewBoxImmediate(clampViewBox({
          x: panStart.vb.x - dx,
          y: panStart.vb.y - dy,
          w: panStart.vb.w,
          h: panStart.vb.h
        }));
      }
    }
  });

  function clearPointer(e) {
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) pinchStart = null;
    if (activePointers.size === 0) panStart = null;
  }
  viewportEl.addEventListener('pointerup', clearPointer);
  viewportEl.addEventListener('pointercancel', clearPointer);
  viewportEl.addEventListener('pointerleave', clearPointer);

  // ============================================================
  // WARD SELECTION & ASSET SELECTION
  // ============================================================
  function setWard(ward, options = {}) {
    state.ward = ward;
    document.querySelectorAll('.m-chip').forEach(btn => {
      const active = btn.dataset.ward === ward;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
      if (active) btn.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: REDUCED_MOTION() ? 'auto' : 'smooth' });
    });
    const layout = ward === 'ALL' ? { viewH: 446 } : buildWardLayout(ward);
    state.fullVb = { x: 0, y: 0, w: 360, h: layout.viewH };
    state.vb = { ...state.fullVb };
    renderPlan();
    renderSheet();
    if (!options.keepSnap && state.snap === 'full') setSnap('half');
  }

  function selectAsset(id, options = {}) {
    const eq = state.equipment.find(e => e.id === id);
    if (!eq) return;
    state.selectedAssetId = eq.id;

    if (state.ward !== eq.dept) {
      setWard(eq.dept, { keepSnap: true });
    } else {
      renderPlan();
    }

    if (options.recenter !== false) {
      recenterOnRoom(eq.room);
    }
    if (options.openFull) {
      setSnap('full');
    } else {
      renderSheet();
    }

    // Highlight and scroll matching row into view when viewing list
    const row = document.querySelector(`.m-device-row[data-eq="${CSS.escape(eq.id)}"]`);
    if (row && state.snap === 'half') {
      row.scrollIntoView({ block: 'nearest', behavior: REDUCED_MOTION() ? 'auto' : 'smooth' });
    }
  }

  // ============================================================
  // BOTTOM SHEET (3 SNAP POINTS: peek | half | full)
  // ============================================================
  function setSnap(next) {
    state.snap = next;
    sheetEl.dataset.snap = next;
    $('m-sheet-half').hidden = next !== 'half';
    $('m-sheet-full').hidden = next !== 'full';
    $('m-sheet-handle').setAttribute('aria-expanded', String(next !== 'peek'));
    renderSheet();
  }

  function updateCounts() {
    const pending = state.requests.length;
    $('m-bell-count').textContent = pending;
    $('m-bell-count').style.display = pending ? '' : 'none';
    $('m-dock-req-count').textContent = pending;
    $('m-dock-req-count').style.display = pending ? '' : 'none';
    $('m-req-sub').textContent = `${pending} waiting on an answer`;
  }

  function renderPeek() {
    const scoped = state.ward === 'ALL'
      ? state.equipment
      : state.equipment.filter(e => e.dept === state.ward);
    const attention = scoped.filter(e => {
      const st = getSemanticState(e);
      return st === 'fault' || st === 'due';
    }).length;

    const oldest = getOldestPendingRequest();
    const oldestEq = oldest ? state.equipment.find(e => e.id === oldest.equipmentId) : null;
    const attnLabel = attention === 1 ? '1 needs attention' : `${attention} need attention`;

    const reqHtml = oldest
      ? `
        <button type="button" class="m-peek-req" id="m-peek-oldest-btn">
          <span class="m-peek-req-main">
            <span class="m-peek-req-title">${oldestEq ? esc(oldestEq.name) : esc(oldest.equipmentId)}</span>
            <span class="m-peek-req-meta"><span class="mono">${esc(oldest.equipmentId)}</span>, ${esc(oldest.requestedBy)}, ${esc(oldest.dept)}</span>
          </span>
          <span class="m-peek-req-age">${esc(oldest.createdAgo)}</span>
        </button>
      `
      : `<div class="m-peek-empty">No pending requests. Tap a device to inspect it.</div>`;

    $('m-sheet-peek').innerHTML = `
      <div class="m-peek-top">
        <span class="m-peek-attn">
          ${attention > 0 ? `<span class="m-status-badge st-due" style="width:auto;height:22px;padding:0 6px;font-size:11px">${statusGlyphHtml('due', 11)}<span>${attention}</span></span>` : ''}
          <span>${esc(attnLabel)}</span>
        </span>
        <button type="button" class="m-peek-hint" id="m-peek-open-list">Show list</button>
      </div>
      ${reqHtml}
    `;

    $('m-peek-open-list').addEventListener('click', () => setSnap('half'));
    const oldestBtn = $('m-peek-oldest-btn');
    if (oldestBtn && oldest) {
      oldestBtn.addEventListener('click', () => selectAsset(oldest.equipmentId, { openFull: true, recenter: true }));
    }
  }

  function renderHalf() {
    const items = (state.ward === 'ALL'
      ? [...state.equipment]
      : state.equipment.filter(e => e.dept === state.ward)
    ).sort((a, b) => {
      const dp = statePriority(getSemanticState(b)) - statePriority(getSemanticState(a));
      if (dp !== 0) return dp;
      return a.id.localeCompare(b.id);
    });

    const heading = state.ward === 'ALL' ? 'All wards' : state.ward;
    const rowsHtml = items.map(eq => {
      const st = getSemanticState(eq);
      const isSelected = eq.id === state.selectedAssetId;
      const roomLabel = eq.room === 'Other / Unspecified' ? 'Location unknown' : eq.room;
      const right = eq.status === 'In Use'
        ? `<span class="mono">${esc(formatShortTimer(eq))}</span>`
        : esc(eq.condition === 'Usable' ? (eq.lastSeenAt || 'Store') : eq.condition);
      return `
        <button type="button" class="m-device-row${isSelected ? ' is-selected' : ''}" data-eq="${esc(eq.id)}">
          ${statusBadgeHtml(st)}
          <span class="m-device-info">
            <span class="m-device-name" style="display:block">${esc(eq.name)}</span>
            <span class="m-device-meta">
              <span class="mono">${esc(eq.id)}</span>
              <span>${esc(roomLabel)}</span>
            </span>
          </span>
          <span class="m-device-right">${right}</span>
        </button>
      `;
    }).join('');

    $('m-sheet-half').innerHTML = `
      <div class="m-sheet-head">
        <div>
          <h2 class="m-sheet-title">${esc(heading)}</h2>
          <div class="m-sheet-sub">${items.length} devices, sorted Fault, Due, In use, Ready</div>
        </div>
        <button type="button" class="m-text-action" id="m-half-collapse">Plan</button>
      </div>
      <div class="m-device-list">${rowsHtml}</div>
    `;

    $('m-half-collapse').addEventListener('click', () => setSnap('peek'));
    $('m-sheet-half').querySelectorAll('.m-device-row').forEach(btn => {
      btn.addEventListener('click', () => selectAsset(btn.dataset.eq, { openFull: true, recenter: true }));
    });
  }

  function renderFull() {
    const eq = state.equipment.find(e => e.id === state.selectedAssetId);
    if (!eq) {
      $('m-sheet-full').innerHTML = `
        <div class="m-empty-state">
          <h2 class="m-empty-title">No device selected</h2>
          <p class="m-empty-text">Select a device on the floor plan or in the ward list to inspect it, release it, or check its history.</p>
          <button type="button" class="m-btn-primary" id="m-empty-open-list" style="max-width:240px">Open ward list</button>
        </div>
      `;
      $('m-empty-open-list').addEventListener('click', () => setSnap('half'));
      return;
    }

    const st = getSemanticState(eq);
    const inUse = eq.status === 'In Use';
    const roomLabel = eq.room === 'Other / Unspecified' ? 'Other / Unspecified' : eq.room;
    const roomNote = eq.room === 'Other / Unspecified'
      ? 'Room not set at last check-out'
      : (eq.status === 'In Use'
          ? `Room chosen at check-out`
          : (eq.locationKind === 'last_seen'
              ? `Room chosen at last check-out, ${eq.lastSeenAt || 'earlier'}`
              : 'In department store'));

    const elapsedSec = getElapsedSeconds(eq);
    const pct = elapsedSec != null ? Math.min(100, Math.round((elapsedSec / (STALE_CHECKOUT_HOURS * 3600)) * 100)) : 0;
    const barColor = elapsedSec != null && elapsedSec >= STALE_CHECKOUT_HOURS * 3600
      ? 'var(--st-fault)'
      : (elapsedSec != null && elapsedSec >= 12 * 3600 ? 'var(--st-due)' : 'var(--st-inuse)');

    $('m-sheet-full').innerHTML = `
      <div class="m-insp-nav">
        <button type="button" class="m-insp-back" id="m-insp-to-list">
          <svg width="18" height="18"><use href="#i-back"></use></svg>
          <span>Ward list</span>
        </button>
        <button type="button" class="m-text-action" id="m-insp-to-plan">Show on plan</button>
      </div>

      <div class="m-insp-head">
        <div style="min-width:0">
          <div class="m-insp-id">${esc(eq.id)}</div>
          <h2 class="m-insp-name">${esc(eq.name)}</h2>
          <div class="m-insp-dept">${esc(eq.dept)}</div>
        </div>
        ${statusBadgeHtml(st, true)}
      </div>

      <div class="m-insp-facts">
        <div>
          <div class="m-fact-label">Condition</div>
          <div class="m-fact-value">${esc(eq.condition)}</div>
        </div>
        <div>
          <div class="m-fact-label">Held by</div>
          <div class="m-fact-value">${eq.heldBy ? esc(eq.heldBy) : 'Unassigned'}</div>
        </div>
        <div>
          <div class="m-fact-label">Room</div>
          <div class="m-fact-value">${esc(roomLabel)}</div>
          ${roomNote ? `<div class="m-fact-note">${esc(roomNote)}</div>` : ''}
        </div>
        <div>
          <div class="m-fact-label">Status</div>
          <div class="m-fact-value">${esc(stateLabel(st))}</div>
        </div>
      </div>

      <div class="m-timer-block">
        <div class="m-timer-row">
          <span class="m-fact-label" style="margin:0">Live timer (24h threshold)</span>
          <span class="m-timer-readout" data-live-timer="${esc(eq.id)}">${esc(formatLiveTimer(eq))}</span>
        </div>
        ${inUse ? `<div class="m-age-track" aria-hidden="true"><div class="m-age-fill" style="width:${pct}%;background:${barColor}"></div></div>` : ''}
      </div>

      <div class="m-insp-actions">
        <button type="button" class="m-btn-primary" id="m-btn-release"${inUse ? '' : ' disabled'}>Release Equipment</button>
        <button type="button" class="m-btn-secondary" id="m-btn-history">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View Full History</span>
        </button>
      </div>
    `;

    $('m-insp-to-list').addEventListener('click', () => setSnap('half'));
    $('m-insp-to-plan').addEventListener('click', () => {
      setSnap('peek');
      recenterOnRoom(eq.room);
    });

    $('m-btn-release').addEventListener('click', () => {
      if (eq.status !== 'In Use') return;
      eq.status = 'Available';
      eq.heldBy = null;
      eq.hoursAgo = null;
      eq.baseSeconds = null;
      eq.lastSeenRoom = eq.room;
      eq.locationKind = 'last_seen';
      eq.lastSeenAt = 'just now';
      showToast(`Released ${eq.id} from ${eq.room}.`);
      renderPlan();
      renderSheet();
    });

    $('m-btn-history').addEventListener('click', () => {
      openHistoryOverlay(eq);
    });
  }

  function renderSheet() {
    updateCounts();
    renderPeek();
    if (state.snap === 'half') renderHalf();
    if (state.snap === 'full') renderFull();
  }

  // Sheet grabber drag + tap-to-cycle
  const handleBtn = $('m-sheet-handle');
  let dragStartY = null;
  let dragMoved = false;

  handleBtn.addEventListener('pointerdown', e => {
    dragStartY = e.clientY;
    dragMoved = false;
    sheetEl.classList.add('is-dragging');
    handleBtn.setPointerCapture(e.pointerId);
  });

  handleBtn.addEventListener('pointermove', e => {
    if (dragStartY == null) return;
    if (Math.abs(e.clientY - dragStartY) > 10) dragMoved = true;
  });

  handleBtn.addEventListener('pointerup', e => {
    if (dragStartY == null) return;
    const dy = e.clientY - dragStartY;
    dragStartY = null;
    sheetEl.classList.remove('is-dragging');

    if (!dragMoved) {
      // Simple tap cycles peek -> half -> full -> peek
      const next = state.snap === 'peek' ? 'half' : (state.snap === 'half' ? 'full' : 'peek');
      setSnap(next);
      return;
    }

    if (dy < -42) {
      setSnap(state.snap === 'peek' ? 'half' : 'full');
    } else if (dy > 42) {
      setSnap(state.snap === 'full' ? 'half' : 'peek');
    }
  });

  handleBtn.addEventListener('pointercancel', () => {
    dragStartY = null;
    sheetEl.classList.remove('is-dragging');
  });

  // ============================================================
  // OVERLAYS: Menu, More, Requests, History, Search
  // ============================================================
  function closeAllOverlays() {
    ['m-menu-overlay', 'm-more-overlay', 'm-req-overlay', 'm-history-overlay', 'm-search-overlay'].forEach(id => {
      $(id).hidden = true;
    });
    $('m-btn-menu').setAttribute('aria-expanded', 'false');
    $('m-dock-more').setAttribute('aria-expanded', 'false');
  }

  function openOverlay(id) {
    closeAllOverlays();
    $(id).hidden = false;
    if (id === 'm-menu-overlay') $('m-btn-menu').setAttribute('aria-expanded', 'true');
    if (id === 'm-more-overlay') $('m-dock-more').setAttribute('aria-expanded', 'true');
  }

  function renderRequestsOverlay() {
    if (!state.requests.length) {
      $('m-req-list').innerHTML = `<div class="m-empty-state"><h3 class="m-empty-title">All caught up</h3><p class="m-empty-text">No pending requests need an answer. Check the floor map to inspect active holds.</p></div>`;
      return;
    }

    $('m-req-list').innerHTML = state.requests.map(r => {
      const eq = state.equipment.find(e => e.id === r.equipmentId);
      const isArmed = state.armedRejectId === r.id;
      const isUrgent = r.priority === 'Urgent';
      return `
        <div class="m-req-row">
          <div class="m-req-top">
            <div>
              <div class="m-req-title">${eq ? esc(eq.name) : esc(r.equipmentId)}</div>
              <div class="m-req-meta"><span class="mono">${esc(r.equipmentId)}</span>, ${esc(r.requestedBy)}, ${esc(r.createdAgo)}</div>
              <div class="m-req-meta">${esc(r.dept)}: ${esc(r.note)}</div>
            </div>
            <span class="m-priority-tag ${isUrgent ? 'm-priority-urgent' : 'm-priority-normal'}">${isUrgent ? '<svg width="11" height="11"><use href="#i-flag"></use></svg>' : ''}${esc(r.priority)}</span>
          </div>
          <div class="m-req-actions">
            <button type="button" class="m-req-btn m-req-approve" data-approve="${esc(r.id)}">Approve</button>
            <button type="button" class="m-req-btn m-req-reject${isArmed ? ' armed' : ''}" data-reject="${esc(r.id)}">${isArmed ? 'Confirm reject' : 'Reject'}</button>
            <button type="button" class="m-req-locate" data-locate="${esc(r.equipmentId)}">Locate</button>
          </div>
        </div>
      `;
    }).join('');

    $('m-req-list').querySelectorAll('[data-approve]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.approve;
        const r = state.requests.find(x => x.id === id);
        state.requests = state.requests.filter(x => x.id !== id);
        state.armedRejectId = null;
        showToast(`Approved ${r ? r.equipmentId : id}.`);
        updateCounts();
        renderRoleMenus();
        renderPeek();
        renderRequestsOverlay();
      });
    });

    $('m-req-list').querySelectorAll('[data-reject]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.reject;
        if (state.armedRejectId === id) {
          state.requests = state.requests.filter(x => x.id !== id);
          state.armedRejectId = null;
          showToast('Request rejected.');
          updateCounts();
          renderRoleMenus();
          renderPeek();
        } else {
          state.armedRejectId = id;
        }
        renderRequestsOverlay();
      });
    });

    $('m-req-list').querySelectorAll('[data-locate]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeAllOverlays();
        selectAsset(btn.dataset.locate, { openFull: true, recenter: true });
      });
    });
  }

  function openHistoryOverlay(eq) {
    $('m-hist-sub').textContent = `${eq.id} ${eq.name}`;
    const events = [];
    if (eq.status === 'In Use') {
      events.push({
        action: `Checked out to ${eq.room}`,
        meta: `${eq.heldBy || 'Staff'}, ${formatShortTimer(eq)} ago`
      });
    } else if (eq.lastSeenRoom) {
      events.push({
        action: eq.locationKind === 'holding' ? 'Moved to Other / Unspecified' : `Returned near ${eq.lastSeenRoom}`,
        meta: `${eq.dept}, ${eq.lastSeenAt || 'earlier'}`
      });
    }
    if (eq.condition !== 'Usable') {
      events.push({
        action: `Condition set to ${eq.condition}`,
        meta: 'Logged by Manager review'
      });
    }
    events.push(
      { action: 'Routine inspection logged', meta: `Condition recorded as Usable, ${eq.dept}` },
      { action: 'Asset registered in MediTrack', meta: `${eq.id}, assigned to ${eq.dept}` }
    );

    $('m-hist-list').innerHTML = events.map(ev => `
      <div class="m-hist-row">
        <div class="m-hist-action">${esc(ev.action)}</div>
        <div class="m-hist-meta">${esc(ev.meta)}</div>
      </div>
    `).join('');
    openOverlay('m-history-overlay');
  }

  function renderSearchResults(query) {
    const q = query.trim().toLowerCase();
    const matches = state.equipment
      .filter(eq => {
        if (!q) return true;
        return `${eq.id} ${eq.name} ${eq.dept} ${eq.room} ${eq.heldBy || ''}`.toLowerCase().includes(q);
      })
      .sort((a, b) => statePriority(getSemanticState(b)) - statePriority(getSemanticState(a)))
      .slice(0, 14);

    if (!matches.length) {
      $('m-search-results').innerHTML = `<div class="m-empty-state"><p class="m-empty-text">No matches for "${esc(query)}". Try an asset ID like MT-ICU-003 or a room name.</p></div>`;
      return;
    }

    $('m-search-results').innerHTML = matches.map(eq => {
      const st = getSemanticState(eq);
      return `
        <button type="button" class="m-search-item" data-pick="${esc(eq.id)}">
          <div>
            <div class="m-device-name">${esc(eq.name)}</div>
            <div class="m-device-meta"><span class="mono">${esc(eq.id)}</span><span>${esc(eq.dept)}, ${esc(eq.room)}</span></div>
          </div>
          ${statusBadgeHtml(st)}
        </button>
      `;
    }).join('');

    $('m-search-results').querySelectorAll('[data-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeAllOverlays();
        selectAsset(btn.dataset.pick, { openFull: true, recenter: true });
      });
    });
  }

  // ============================================================
  // WIRE EVENTS
  // ============================================================
  document.querySelectorAll('.m-chip').forEach(btn => {
    btn.addEventListener('click', () => setWard(btn.dataset.ward));
  });

  $('m-zoom-in').addEventListener('click', () => zoomBy(0.76));
  $('m-zoom-out').addEventListener('click', () => zoomBy(1.3));
  $('m-zoom-fit').addEventListener('click', () => fitPlan(true));

  $('m-btn-bell').addEventListener('click', () => {
    openOverlay('m-req-overlay');
    renderRequestsOverlay();
  });
  $('m-btn-menu').addEventListener('click', () => openOverlay('m-menu-overlay'));
  $('m-close-menu').addEventListener('click', closeAllOverlays);
  $('m-close-more').addEventListener('click', closeAllOverlays);
  $('m-close-req').addEventListener('click', closeAllOverlays);
  $('m-close-history').addEventListener('click', closeAllOverlays);
  $('m-close-search').addEventListener('click', closeAllOverlays);

  ['m-menu-overlay', 'm-more-overlay', 'm-req-overlay', 'm-history-overlay', 'm-search-overlay'].forEach(id => {
    $(id).addEventListener('click', e => {
      if (e.target.id === id) closeAllOverlays();
    });
  });

  $('m-menu-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('m-menu-locate').addEventListener('click', () => {
    openOverlay('m-search-overlay');
    $('m-search-input').value = '';
    renderSearchResults('');
    $('m-search-input').focus();
  });

  $('m-search-input').addEventListener('input', e => renderSearchResults(e.target.value));

  document.querySelectorAll('.m-role-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      applyRole(btn.dataset.role);
      showToast(`Previewing as ${btn.dataset.role}.`);
    });
  });

  $('m-dock-map').addEventListener('click', () => {
    closeAllOverlays();
    setSnap('peek');
    fitPlan(true);
  });
  $('m-dock-eq').addEventListener('click', () => {
    closeAllOverlays();
    setSnap('half');
  });
  $('m-dock-scan').addEventListener('click', () => {
    showToast('Camera QR scanner opens on this action.');
  });
  $('m-dock-req').addEventListener('click', () => {
    openOverlay('m-req-overlay');
    renderRequestsOverlay();
  });
  $('m-dock-more').addEventListener('click', () => {
    openOverlay('m-more-overlay');
    renderRoleMenus();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAllOverlays();
  });

  // Live timer ticker (updates only the visible timer readout once per second)
  setInterval(() => {
    const node = document.querySelector('[data-live-timer]');
    if (!node) return;
    const eq = state.equipment.find(e => e.id === node.dataset.liveTimer);
    if (eq && eq.status === 'In Use') {
      node.textContent = formatLiveTimer(eq);
    }
  }, 1000);

  // ============================================================
  // INITIALIZE
  // ============================================================
  applyTheme(state.theme);
  applyRole(state.role);
  document.querySelectorAll('.m-chip').forEach(btn => {
    const active = btn.dataset.ward === state.ward;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  renderPlan();
  setSnap(state.snap);
  if (state.selectedAssetId) {
    const eq = state.equipment.find(e => e.id === state.selectedAssetId);
    if (eq && eq.dept === state.ward) recenterOnRoom(eq.room);
  }
})();
