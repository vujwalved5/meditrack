/* ============================================================
   MediTrack — Equipment Detail Engine ("Linoleum and Ink")
   Sample device: Ventilator B, MT-ICU-003, ICU, Bed 4,
   held by Nurse Priya for 4h 18m.
   Reuses WARD_BLUEPRINT (ICU room geometry + findPath) and
   exact role permission rules from app.js.
   ============================================================ */

(function () {
  const { STALE_CHECKOUT_HOURS, getSemanticState, stateLabel } = window.WARD_DATA;
  const { WARDS, ROOMS, CORRIDORS, findPath } = window.WARD_BLUEPRINT;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const params = new URLSearchParams(window.location.search);

  const USERS = {
    'Manager': { name: 'Dr. Rao', username: 'dr.rao', initials: 'DR', role: 'Manager' },
    'Senior Doctor': { name: 'Dr. Mehta', username: 'dr.mehta', initials: 'DM', role: 'Senior Doctor' },
    'Staff': { name: 'Staff User', username: 'staff.kumar', initials: 'SK', role: 'Staff' }
  };

  function makeScenario(key) {
    if (key === 'lastseen') {
      return {
        id: 'MT-ICU-003', name: 'Ventilator B', dept: 'ICU', room: 'Bed 4', lastSeenRoom: 'Bed 4',
        status: 'Available', condition: 'Usable', heldBy: null, baseSeconds: null,
        sinceLabel: '—', locationKind: 'last_seen', lastSeenAt: '2h ago'
      };
    }
    if (key === 'overdue') {
      return {
        id: 'MT-ICU-003', name: 'Ventilator B', dept: 'ICU', room: 'Bed 4', lastSeenRoom: 'Bed 4',
        status: 'In Use', condition: 'Usable', heldBy: 'Nurse Priya', baseSeconds: (27 * 3600) + (14 * 60),
        sinceLabel: 'Yesterday, 12:47', locationKind: 'checked_out'
      };
    }
    if (key === 'fault') {
      return {
        id: 'MT-ICU-003', name: 'Ventilator B', dept: 'ICU', room: 'Bed 4', lastSeenRoom: 'Bed 4',
        status: 'Available', condition: 'Out of Order', heldBy: null, baseSeconds: null,
        sinceLabel: '—', locationKind: 'last_seen', lastSeenAt: '6h ago'
      };
    }
    // Default sample device requested by user
    return {
      id: 'MT-ICU-003', name: 'Ventilator B', dept: 'ICU', room: 'Bed 4', lastSeenRoom: 'Bed 4',
      status: 'In Use', condition: 'Usable', heldBy: 'Nurse Priya', baseSeconds: (4 * 3600) + (18 * 60),
      sinceLabel: 'Today, 11:43', locationKind: 'checked_out'
    };
  }

  const initialScenario = ['active', 'lastseen', 'overdue', 'fault'].includes(params.get('scenario'))
    ? params.get('scenario')
    : 'active';
  const initialRole = USERS[params.get('role')] ? params.get('role') : 'Manager';

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    role: initialRole,
    scenario: initialScenario,
    startedAtMs: Date.now(),
    device: makeScenario(initialScenario),
    history: [
      { action: 'Checked out', room: 'Bed 4', person: 'Nurse Priya', time: 'Today, 11:43' },
      { action: 'Released', room: 'Bed 2', person: 'Dr. Mehta', time: 'Today, 07:10' },
      { action: 'Checked out', room: 'Bed 2', person: 'Dr. Mehta', time: 'Yesterday, 22:15' },
      { action: 'Routine inspection passed', room: 'Equipment Store', person: 'Biomedical team', time: '16 Dec, 14:30' }
    ]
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

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('ed-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('ed-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    $('ed-menu-theme-text').textContent = state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    renderCropSvg();
  }

  function elapsedSeconds() {
    if (state.device.status !== 'In Use' || state.device.baseSeconds == null) return null;
    return state.device.baseSeconds + Math.floor((Date.now() - state.startedAtMs) / 1000);
  }

  function formatLiveTimer(sec) {
    if (sec == null) return '—';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  }

  function currentSemanticState() {
    const sec = elapsedSeconds();
    return getSemanticState({
      ...state.device,
      hoursAgo: sec != null ? sec / 3600 : null
    });
  }

  function statusGlyphHtml(st, size = 14, solidFault = false) {
    if (st === 'ready') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="var(--room)" stroke="var(--st-ready)" stroke-width="2"></circle><path d="M5.2 8.2l1.8 1.8 3.8-3.8" fill="none" stroke="var(--st-ready)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
    }
    if (st === 'in_use') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="3" fill="var(--st-inuse)"></rect><circle cx="8" cy="8" r="3.2" fill="none" stroke="var(--on-inuse)" stroke-width="1.4"></circle><path d="M8 6.2V8l1.3.8" fill="none" stroke="var(--on-inuse)" stroke-width="1.4" stroke-linecap="round"></path></svg>`;
    }
    if (st === 'due') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2L14.5 13.5H1.5Z" fill="var(--st-due)" stroke="var(--room)" stroke-width="0.5" stroke-linejoin="round"></path><path d="M8 6.1v3.2" stroke="var(--on-due)" stroke-width="1.6" stroke-linecap="round"></path><circle cx="8" cy="11.3" r="0.85" fill="var(--on-due)"></circle></svg>`;
    }
    if (solidFault) {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1L15 8L8 15L1 8Z" fill="var(--st-fault)"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.2L14.8 8L8 14.8L1.2 8Z" fill="var(--on-fault)" opacity="0.24"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
  }

  function statusGlyphSvg(parent, st, cx, cy, size = 14) {
    const r = size / 2;
    if (st === 'ready') {
      el('circle', { cx, cy, r: r - 0.8, fill: 'var(--room)', stroke: 'var(--st-ready)', 'stroke-width': 2 }, parent);
      el('path', { d: `M${cx - r * 0.42} ${cy + 0.3} L${cx - r * 0.08} ${cy + r * 0.36} L${cx + r * 0.45} ${cy - r * 0.3}`, fill: 'none', stroke: 'var(--st-ready)', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
    } else if (st === 'in_use') {
      const s = size - 1;
      el('rect', { x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: 3, fill: 'var(--st-inuse)' }, parent);
      el('circle', { cx, cy, r: s * 0.28, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.25 }, parent);
      el('path', { d: `M${cx} ${cy - s * 0.16} V${cy} L${cx + s * 0.13} ${cy + s * 0.08}`, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.25, 'stroke-linecap': 'round' }, parent);
    } else if (st === 'due') {
      el('path', { d: `M${cx} ${cy - r} L${cx + r} ${cy + r - 0.8} L${cx - r} ${cy + r - 0.8} Z`, fill: 'var(--st-due)', stroke: 'var(--room)', 'stroke-width': 0.5, 'stroke-linejoin': 'round' }, parent);
      el('path', { d: `M${cx} ${cy - r * 0.26} V${cy + r * 0.22}`, stroke: 'var(--on-due)', 'stroke-width': 1.6, 'stroke-linecap': 'round' }, parent);
      el('circle', { cx, cy: cy + r * 0.55, r: 0.85, fill: 'var(--on-due)' }, parent);
    } else {
      el('path', { d: `M${cx} ${cy - r - 0.6} L${cx + r + 0.6} ${cy} L${cx} ${cy + r + 0.6} L${cx - r - 0.6} ${cy} Z`, fill: 'var(--on-fault)', opacity: 0.22 }, parent);
      el('path', { d: `M${cx} ${cy - r * 0.45} V${cy + r * 0.14}`, stroke: 'var(--on-fault)', 'stroke-width': 1.85, 'stroke-linecap': 'round' }, parent);
      el('circle', { cx, cy: cy + r * 0.48, r: 0.9, fill: 'var(--on-fault)' }, parent);
    }
  }

  function statusColorVar(st) {
    return { ready: 'var(--st-ready)', in_use: 'var(--st-inuse)', due: 'var(--st-due)', fault: 'var(--st-fault)' }[st] || 'var(--ink)';
  }

  // Draw ICU department crop reusing WARD_BLUEPRINT geometry + findPath
  function renderCropSvg() {
    const svg = $('ed-crop-svg');
    svg.innerHTML = '';

    const wb = WARDS['ICU'];
    const pad = 14;
    svg.setAttribute('viewBox', `${wb.x - pad} ${wb.y - pad} ${wb.w + pad * 2} ${wb.h + pad * 2}`);

    const defs = el('defs', {}, svg);
    const pFault = el('pattern', { id: 'ed-hatch-fault', width: 10, height: 10, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 10, height: 10, fill: 'var(--st-fault-tint)' }, pFault);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 10, stroke: 'var(--st-fault)', 'stroke-width': 2.2, opacity: 0.34 }, pFault);

    const pDue = el('pattern', { id: 'ed-hatch-due', width: 11, height: 11, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
    el('rect', { width: 11, height: 11, fill: 'var(--st-due-tint)' }, pDue);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 11, stroke: 'var(--st-due)', 'stroke-width': 1.2, opacity: 0.22 }, pDue);

    // Corridors inside ICU box
    CORRIDORS.forEach(c => {
      if (c.x < wb.x + wb.w && c.x + c.w > wb.x && c.y < wb.y + wb.h && c.y + c.h > wb.y) {
        const cx = Math.max(c.x, wb.x);
        const cy = Math.max(c.y, wb.y);
        const cw = Math.min(c.x + c.w, wb.x + wb.w) - cx;
        const ch = Math.min(c.y + c.h, wb.y + wb.h) - cy;
        el('rect', { x: cx, y: cy, width: cw, height: ch, fill: 'var(--corridor)' }, svg);
      }
    });

    const st = currentSemanticState();
    const isLastSeen = state.device.status === 'Available';
    const icuRooms = ROOMS.filter(r => r.dept === 'ICU');
    const targetRoom = icuRooms.find(r => r.room === state.device.room);

    // Rooms
    icuRooms.forEach(r => {
      const isTarget = r.room === state.device.room;
      let fill = 'var(--room)';
      if (isTarget && st === 'fault') fill = 'url(#ed-hatch-fault)';
      else if (isTarget && st === 'due') fill = 'url(#ed-hatch-due)';
      else if (r.kind === 'station' || r.kind === 'store') fill = 'var(--panel)';

      el('rect', {
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill,
        stroke: 'var(--wall)',
        'stroke-width': r.kind === 'holding' ? 2 : 3,
        'stroke-dasharray': r.kind === 'holding' ? '6 4' : null
      }, svg);

      // Door gap
      if (r.door) {
        const dw = r.door.w || 34;
        if (r.door.side === 'bottom') {
          const dcx = r.x + r.w * r.door.pos;
          el('line', { x1: dcx - dw / 2, y1: r.y + r.h, x2: dcx + dw / 2, y2: r.y + r.h, stroke: 'var(--corridor)', 'stroke-width': 6 }, svg);
        } else if (r.door.side === 'top') {
          const dcx = r.x + r.w * r.door.pos;
          el('line', { x1: dcx - dw / 2, y1: r.y, x2: dcx + dw / 2, y2: r.y, stroke: 'var(--corridor)', 'stroke-width': 6 }, svg);
        }
      }

      // ICU bed + headwall
      if (r.isBed) {
        const bw = 72, bh = 44;
        const bx = r.x + (r.w - bw) / 2;
        const topHead = r.headwall === 'top';
        const by = topHead ? r.y + 58 : r.y + r.h - 56;
        const hwY = topHead ? r.y + 2 : r.y + r.h - 14;
        el('rect', { x: r.x + 12, y: hwY, width: r.w - 24, height: 12, rx: 1, fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.8 }, svg);
        const occupied = isTarget && !isLastSeen;
        el('rect', {
          x: bx, y: by, width: bw, height: bh, rx: 4,
          fill: occupied ? 'var(--fixture)' : 'none',
          stroke: occupied ? 'var(--ink-2)' : 'var(--ink-3)',
          'stroke-width': 1.3,
          'stroke-dasharray': occupied ? null : '5 4'
        }, svg);
      }

      // Room label
      txt(r.room, {
        x: r.labelPos.x, y: r.labelPos.y,
        'font-size': 12.5,
        'font-weight': isTarget ? 700 : 600,
        fill: isTarget ? 'var(--ink)' : 'var(--ink-2)'
      }, svg);
    });

    // Walking path (dashed) from "You" (Nurses' Station) to Bed 4
    const route = findPath('icu_station', targetRoom ? targetRoom.routeNode : 'icu_b4');
    if (route.points.length > 1) {
      const d = route.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
      el('path', { d, fill: 'none', stroke: 'var(--route-halo)', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.9 }, svg);
      el('path', { d, fill: 'none', stroke: 'var(--route-ink)', 'stroke-width': 3, 'stroke-dasharray': '7 6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);

      // "You" start dot (label tucked cleanly clear of the wall line)
      const start = route.points[0];
      el('circle', { cx: start.x, cy: start.y, r: 7, fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 2 }, svg);
      txt('You', { x: start.x + 12, y: start.y - 10, 'font-size': 13, 'font-weight': 700, fill: 'var(--ink)' }, svg);
    }

    $('ed-distance-text').textContent = `${route.meters} m, ${route.seconds}s walk`;
    $('ed-plan-caption').innerHTML = isLastSeen
      ? `Last seen at <strong>${esc(state.device.room)}</strong> (${esc(state.device.lastSeenAt || 'earlier')}). Dashed marker shows the last known location.`
      : `Dashed path from <strong>You</strong> (ICU, Nurses' Station) to <strong>${esc(state.device.room)}</strong>.`;

    // Ring the target bed + draw marker (SOLID if In Use, DASHED if Available / last seen!)
    if (targetRoom) {
      el('rect', {
        x: targetRoom.x + 3, y: targetRoom.y + 3, width: targetRoom.w - 6, height: targetRoom.h - 6, rx: 4,
        fill: 'none', stroke: 'var(--ink)', 'stroke-width': 3,
        'stroke-dasharray': isLastSeen ? '8 5' : null
      }, svg);

      const tw = 114, th = 32;
      const tx = targetRoom.x + (targetRoom.w - tw) / 2;
      const ty = targetRoom.y + targetRoom.h - th - 12;
      const isFault = st === 'fault';
      const fill = isFault ? 'var(--st-fault)' : (isLastSeen ? 'var(--room)' : 'var(--room)');
      const textFill = isFault ? 'var(--on-fault)' : (isLastSeen ? 'var(--ink-2)' : 'var(--ink)');

      el('rect', {
        x: tx, y: ty, width: tw, height: th, rx: 4,
        fill,
        stroke: isLastSeen ? 'var(--ink-2)' : statusColorVar(st),
        'stroke-width': isLastSeen ? 2 : 2.2,
        'stroke-dasharray': isLastSeen ? '5 3' : null
      }, svg);
      statusGlyphSvg(svg, st, tx + 16, ty + th / 2, 15);
      txt(state.device.id.replace('MT-', ''), {
        x: tx + 30, y: ty + 20.5,
        'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
        'font-size': 13.5, 'font-weight': 700, fill: textFill
      }, svg);
    }
  }

  function renderTimerAndBar() {
    const sec = elapsedSeconds();
    const timerStr = formatLiveTimer(sec);
    $('ed-timer-bar-readout').textContent = timerStr;
    const factTimer = $('ed-fact-timer');
    if (factTimer) factTimer.textContent = timerStr;

    const pct = sec != null ? Math.min(100, (sec / (STALE_CHECKOUT_HOURS * 3600)) * 100) : 0;
    const isOver = sec != null && sec >= STALE_CHECKOUT_HOURS * 3600;
    const fill = $('ed-age-fill');
    fill.style.width = `${pct}%`;
    fill.style.background = isOver ? 'var(--st-due)' : (sec != null && sec >= 12 * 3600 ? 'var(--st-due)' : 'var(--st-inuse)');
    $('ed-age-track').setAttribute('aria-valuenow', sec != null ? String(Math.min(24, Math.round(sec / 3600))) : '0');
    $('ed-timer-section').hidden = state.device.status !== 'In Use';
  }

  function renderActions(container) {
    const role = state.role;
    const inUse = state.device.status === 'In Use';
    const isOutOfOrder = state.device.condition === 'Out of Order';

    // Exact app.js rules:
    // - Manager: Release Equipment (can release even someone else's hold), NO Request button!
    // - Staff & Senior Doctor: Request equipment when held by someone else (disabled if Out of Order)
    let primaryHtml = '';
    if (role === 'Manager') {
      primaryHtml = `<button type="button" class="ed-btn-primary" data-act="release"${inUse ? '' : ' disabled'}>Release Equipment</button>`;
    } else if (inUse) {
      primaryHtml = `<button type="button" class="ed-btn-primary" data-act="request"${isOutOfOrder ? ' disabled' : ''}>Request equipment</button>`;
    } else {
      primaryHtml = `<button type="button" class="ed-btn-primary" data-act="request"${isOutOfOrder ? ' disabled' : ''}>Request equipment</button>`;
    }

    const secondaryHtml = `<button type="button" class="ed-btn-secondary" data-act="history"><svg width="17" height="17"><use href="#i-history"></use></svg><span>View Full History</span></button>`;
    container.innerHTML = primaryHtml + secondaryHtml;

    const rel = container.querySelector('[data-act="release"]');
    if (rel) {
      rel.addEventListener('click', () => {
        if (state.device.status !== 'In Use') return;
        state.device.status = 'Available';
        state.device.heldBy = null;
        state.device.baseSeconds = null;
        state.device.sinceLabel = '—';
        state.device.lastSeenAt = 'just now';
        state.device.locationKind = 'last_seen';
        state.history.unshift({
          action: 'Released',
          room: state.device.room,
          person: USERS[state.role].name,
          time: 'Just now'
        });
        showToast(`Released ${state.device.id} from ${state.device.room}.`);
        renderAll();
      });
    }

    const req = container.querySelector('[data-act="request"]');
    if (req) {
      req.addEventListener('click', () => {
        showToast(`Request sent for ${state.device.name} (${state.device.id}).`);
      });
    }

    container.querySelector('[data-act="history"]').addEventListener('click', () => {
      $('ed-history-section').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function parseLogTimeMinutes(label) {
    // Handles "Today, HH:MM" and "Yesterday, HH:MM" from this device's audit log
    const m = /^(Today|Yesterday),\s*(\d{2}):(\d{2})$/.exec(label || '');
    if (!m) return null;
    const dayOffset = m[1] === 'Today' ? 1440 : 0;
    return dayOffset + Number(m[2]) * 60 + Number(m[3]);
  }

  function formatHoldMinutes(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  function computeUsageFromLog(history) {
    // History is newest-first. Count check-outs and pair Checked out -> Released durations.
    const checkouts = history.filter(h => h.action === 'Checked out').length;
    const chronological = [...history].reverse();
    let openStart = null;
    const completedMins = [];
    for (const entry of chronological) {
      const t = parseLogTimeMinutes(entry.time);
      if (entry.action === 'Checked out' && t != null) {
        openStart = t;
      } else if (entry.action === 'Released' && openStart != null && t != null && t >= openStart) {
        completedMins.push(t - openStart);
        openStart = null;
      }
    }
    if (!completedMins.length) {
      return { checkouts, typical: null, longest: null };
    }
    const sorted = [...completedMins].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 1 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
    const longest = sorted[sorted.length - 1];
    return { checkouts, typical: median, longest };
  }

  function renderAll() {
    const u = USERS[state.role];
    const st = currentSemanticState();
    const isLastSeen = state.device.status === 'Available';

    document.querySelectorAll('[data-nav-insights]').forEach(el => { el.hidden = state.role === 'Staff'; });
    $('ed-user-initials').textContent = u.initials;
    $('ed-user-name').textContent = u.name;
    $('ed-role-indicator').textContent = state.role;

    $('ed-device-name').textContent = state.device.name;
    $('ed-device-id').textContent = state.device.id;

    $('ed-status-row').innerHTML = `
      <span class="ed-status-badge st-${st}">${statusGlyphHtml(st, 14)}<span>${stateLabel(st)}</span></span>
      <span class="ed-condition-text">${esc(state.device.condition)}</span>
    `;

    const roomDisplay = isLastSeen ? `Last seen at ${state.device.room}` : state.device.room;
    const timeMatch = /(\d{2}:\d{2})/.exec(state.device.sinceLabel || '');
    const roomSourceLine = isLastSeen
      ? `Room chosen at last check-out, ${state.device.lastSeenAt || 'earlier'}`
      : `Room chosen at check-out${timeMatch ? `, ${timeMatch[1]}` : ''}`;
    $('ed-facts').innerHTML = `
      <div class="ed-fact-row"><dt>Department</dt><dd>${esc(state.device.dept)}</dd></div>
      <div class="ed-fact-row"><dt>Room</dt><dd>${esc(roomDisplay)}<span class="ed-fact-note">${esc(roomSourceLine)}</span></dd></div>
      <div class="ed-fact-row"><dt>Held by</dt><dd>${state.device.heldBy ? esc(state.device.heldBy) : 'Unassigned'}</dd></div>
      <div class="ed-fact-row"><dt>Since</dt><dd>${esc(state.device.sinceLabel)}</dd></div>
      <div class="ed-fact-row"><dt>Timer</dt><dd class="mono" id="ed-fact-timer">${esc(formatLiveTimer(elapsedSeconds()))}</dd></div>
    `;

    // Manager-only 3-way condition segmented control with mandatory status shapes
    const condBlock = $('ed-cond-block');
    condBlock.hidden = state.role !== 'Manager';
    if (state.role === 'Manager') {
      const options = [
        { value: 'Usable', st: 'ready' },
        { value: 'Needs Maintenance', st: 'due' },
        { value: 'Out of Order', st: 'fault' }
      ];
      $('ed-cond-control').innerHTML = options.map(o => {
        const active = state.device.condition === o.value;
        return `<button type="button" class="ed-seg-btn${active ? ' is-active' : ''}" data-cond="${esc(o.value)}" role="radio" aria-checked="${active}">${statusGlyphHtml(o.st, 15, o.st === 'fault')}<span>${esc(o.value)}</span></button>`;
      }).join('');
      $('ed-cond-control').querySelectorAll('.ed-seg-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const next = btn.dataset.cond;
          if (state.device.condition === next) return;
          state.device.condition = next;
          state.history.unshift({
            action: `Condition set to ${next}`,
            room: state.device.room,
            person: USERS[state.role].name,
            time: 'Just now'
          });
          showToast(`Condition updated to ${next}.`);
          renderAll();
        });
      });
    }

    // Actions (desktop + pinned mobile bar)
    renderActions($('ed-actions-desktop'));
    renderActions($('ed-mobile-bar'));

    // Usage block (only figures the audit log can produce)
    const usage = computeUsageFromLog(state.history);
    const usageRows = [
      `<div class="ed-usage-cell"><dt>Times checked out</dt><dd>${usage.checkouts}</dd></div>`
    ];
    if (usage.typical != null) {
      usageRows.push(`<div class="ed-usage-cell"><dt>Typical hold</dt><dd>${esc(formatHoldMinutes(usage.typical))}</dd></div>`);
    }
    if (usage.longest != null) {
      usageRows.push(`<div class="ed-usage-cell"><dt>Longest hold</dt><dd>${esc(formatHoldMinutes(usage.longest))}</dd></div>`);
    }
    $('ed-usage-grid').innerHTML = usageRows.join('');

    // Audit history timeline
    $('ed-history-count').textContent = `${state.history.length} entries`;
    $('ed-timeline').innerHTML = state.history.map(h => `
      <li class="ed-tl-item">
        <span class="ed-tl-dot" aria-hidden="true"></span>
        <div>
          <div class="ed-tl-action">${esc(h.action)}</div>
          <div class="ed-tl-meta">${esc(h.room)}, ${esc(h.person)}</div>
        </div>
        <div class="ed-tl-time">${esc(h.time)}</div>
      </li>
    `).join('');

    // Sync menu buttons
    document.querySelectorAll('[data-role]').forEach(b => b.classList.toggle('is-active', b.dataset.role === state.role));
    document.querySelectorAll('[data-scenario]').forEach(b => b.classList.toggle('is-active', b.dataset.scenario === state.scenario));

    renderTimerAndBar();
    renderCropSvg();
  }

  // Wire menu & theme
  const openMenu = () => { $('ed-menu-overlay').hidden = false; };
  const closeMenu = () => { $('ed-menu-overlay').hidden = true; };

  $('ed-btn-user').addEventListener('click', openMenu);
  $('ed-btn-menu').addEventListener('click', openMenu);
  $('ed-menu-close').addEventListener('click', closeMenu);
  $('ed-menu-overlay').addEventListener('click', e => { if (e.target.id === 'ed-menu-overlay') closeMenu(); });

  $('ed-btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('ed-menu-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('[data-role]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.role = btn.dataset.role;
      closeMenu();
      renderAll();
      showToast(`Previewing as ${state.role}.`);
    });
  });

  document.querySelectorAll('[data-scenario]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.scenario = btn.dataset.scenario;
      state.device = makeScenario(state.scenario);
      state.startedAtMs = Date.now();
      closeMenu();
      renderAll();
    });
  });

  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  // Live timer ticker (1s)
  setInterval(renderTimerAndBar, 1000);

  // Init
  applyTheme(state.theme);
  renderAll();
})();
