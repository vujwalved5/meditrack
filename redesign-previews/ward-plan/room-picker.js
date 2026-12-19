/* ============================================================
   MediTrack — Room Picker (Tap-the-bed) Engine
   Reuses window.WARD_DATA (all 61 items, real DEPT_ROOMS).
   IMPORTANT: app.js:3396 scopes DEPT_ROOMS strictly to the
   equipment's own department -> NO ward switcher.
   "Other / Unspecified" is excluded from the plan and rendered
   below as the quiet text button "Not sure of the room".
   ============================================================ */

(function () {
  const {
    EQUIPMENT,
    getSemanticState,
    stateLabel
  } = window.WARD_DATA;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const params = new URLSearchParams(window.location.search);

  // Recent 3 rooms per department (this user's last 3 used rooms)
  const RECENT_ROOMS = {
    'Emergency': ['Resus Bay', 'Bay 2', 'Triage'],
    'ICU': ['Bed 3', 'Bed 6', "Nurses' Station"],
    'General Ward': ['Room 102', 'Room 105', 'Equipment Store'],
    'Operation Theatre': ['Theatre 2', 'Recovery Room', 'Scrub Area'],
    'Maternity Ward': ['Labour Room 2', 'Delivery Room 2', 'NICU'],
    'Radiology': ['X-Ray Room', 'Ultrasound Room', 'Reporting Room']
  };

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    equipment: EQUIPMENT.map(e => ({ ...e })),
    assetId: params.get('asset') || 'MT-EM-001', // Default: Ventilator B (Emergency)
    selectedRoom: params.get('selected') || null,
    rooms: [] // current department tappable/occupied rooms on plan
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
    const t = $('rp-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('rp-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    render();
  }

  function activeDevice() {
    return state.equipment.find(e => e.id === state.assetId) || state.equipment.find(e => e.id === 'MT-EM-001');
  }

  // What status the device WILL have once placed at the selected room
  function projectedState(eq) {
    return getSemanticState({ ...eq, status: 'In Use', hoursAgo: 0.05 });
  }

  function statusColorVar(st) {
    return { ready: 'var(--st-ready)', in_use: 'var(--st-inuse)', due: 'var(--st-due)', fault: 'var(--st-fault)' }[st] || 'var(--ink)';
  }

  function statusTintVar(st) {
    return { ready: 'var(--st-ready-tint)', in_use: 'var(--st-inuse-tint)', due: 'var(--st-due-tint)', fault: 'var(--st-fault-tint)' }[st] || 'var(--room)';
  }

  function statusTextVar(st) {
    return { ready: 'var(--st-ready-text)', in_use: 'var(--st-inuse-text)', due: 'var(--st-due-text)', fault: 'var(--st-fault-text)' }[st] || 'var(--ink)';
  }

  function drawStatusGlyph(parent, st, cx, cy, size = 12) {
    const r = size / 2;
    if (st === 'in_use') {
      const s = size - 1;
      el('rect', { x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: 3, fill: 'var(--st-inuse)' }, parent);
      el('circle', { cx, cy, r: s * 0.28, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.2 }, parent);
      el('path', { d: `M${cx} ${cy - s * 0.16} V${cy} L${cx + s * 0.13} ${cy + s * 0.08}`, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.2, 'stroke-linecap': 'round' }, parent);
    } else if (st === 'due') {
      el('path', { d: `M${cx} ${cy - r} L${cx + r} ${cy + r - 0.8} L${cx - r} ${cy + r - 0.8} Z`, fill: 'var(--st-due)', stroke: 'var(--room)', 'stroke-width': 0.5, 'stroke-linejoin': 'round' }, parent);
      el('path', { d: `M${cx} ${cy - r * 0.26} V${cy + r * 0.22}`, stroke: 'var(--on-due)', 'stroke-width': 1.5, 'stroke-linecap': 'round' }, parent);
      el('circle', { cx, cy: cy + r * 0.55, r: 0.78, fill: 'var(--on-due)' }, parent);
    } else {
      el('circle', { cx, cy, r: r - 0.8, fill: 'var(--room)', stroke: 'var(--st-ready)', 'stroke-width': 1.8 }, parent);
      el('path', { d: `M${cx - r * 0.42} ${cy + 0.3} L${cx - r * 0.08} ${cy + r * 0.36} L${cx + r * 0.45} ${cy - r * 0.3}`, fill: 'none', stroke: 'var(--st-ready)', 'stroke-width': 1.7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, parent);
    }
  }

  // Architectural mini-plan layouts (360-unit base width -> every room >= 142×66px on 390px!)
  // "Other / Unspecified" is intentionally EXCLUDED from every plan.
  function buildDeptLayout(dept) {
    // Shared grid: left 6..158 (w=152), aisle 158..202 (w=44), right 202..354 (w=152)
    if (dept === 'Emergency') {
      return {
        viewH: 368,
        aisles: [{ x: 158, y: 8, w: 44, h: 352 }],
        rooms: [
          { room: 'Triage', x: 6, y: 8, w: 152, h: 80, row: 0, col: 0, fixture: 'desk', door: { side: 'right', pos: 0.58, w: 26, open: true } },
          { room: 'Equipment Store', x: 202, y: 8, w: 152, h: 80, row: 0, col: 1, kind: 'store', door: { side: 'left', pos: 0.62, w: 24, swing: 'in' } },
          { room: 'Resus Bay', x: 6, y: 88, w: 152, h: 94, row: 1, col: 0, fixture: 'trolley', door: { side: 'right', pos: 0.56, w: 28, open: true } },
          { room: 'Trauma Room', x: 202, y: 88, w: 152, h: 94, row: 1, col: 1, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 28, open: true } },
          { room: 'Bay 1', x: 6, y: 182, w: 152, h: 89, row: 2, col: 0, fixture: 'trolley', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { room: 'Bay 2', x: 202, y: 182, w: 152, h: 89, row: 2, col: 1, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 26, open: true } },
          { room: 'Bay 3', x: 6, y: 271, w: 152, h: 89, row: 3, col: 0, fixture: 'trolley', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { room: 'Bay 4', x: 202, y: 271, w: 152, h: 89, row: 3, col: 1, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 26, open: true } }
        ]
      };
    }

    if (dept === 'ICU') {
      return {
        viewH: 432,
        aisles: [{ x: 158, y: 66, w: 44, h: 358 }],
        rooms: [
          { room: "Nurses' Station", x: 6, y: 8, w: 348, h: 58, row: 0, col: 0, kind: 'station', door: { side: 'bottom', x1: 158, x2: 202, open: true } },
          { room: 'Bed 1', x: 6, y: 66, w: 152, h: 72, row: 1, col: 0, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 5', x: 202, y: 66, w: 152, h: 72, row: 1, col: 1, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 2', x: 6, y: 138, w: 152, h: 72, row: 2, col: 0, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 6', x: 202, y: 138, w: 152, h: 72, row: 2, col: 1, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 3', x: 6, y: 210, w: 152, h: 72, row: 3, col: 0, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 7', x: 202, y: 210, w: 152, h: 72, row: 3, col: 1, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 4', x: 6, y: 282, w: 152, h: 72, row: 4, col: 0, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 8', x: 202, y: 282, w: 152, h: 72, row: 4, col: 1, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Equipment Store', x: 6, y: 358, w: 348, h: 66, row: 5, col: 0, kind: 'store', door: { side: 'top', x1: 158, x2: 202, open: true } }
        ]
      };
    }

    if (dept === 'General Ward') {
      return {
        viewH: 348,
        aisles: [{ x: 154, y: 8, w: 52, h: 332 }],
        rooms: [
          { room: "Nurses' Station", x: 6, y: 8, w: 148, h: 68, row: 0, col: 0, kind: 'station', door: { side: 'right', pos: 0.62, w: 22, open: true } },
          { room: 'Equipment Store', x: 206, y: 8, w: 148, h: 68, row: 0, col: 2, kind: 'store', door: { side: 'left', pos: 0.62, w: 22, open: true } },
          { room: 'Corridor', x: 154, y: 76, w: 52, h: 264, row: 1, col: 1, kind: 'corridor-room' },
          { room: 'Room 101', x: 6, y: 76, w: 148, h: 88, row: 1, col: 0, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 102', x: 206, y: 76, w: 148, h: 88, row: 1, col: 2, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 103', x: 6, y: 164, w: 148, h: 88, row: 2, col: 0, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 104', x: 206, y: 164, w: 148, h: 88, row: 2, col: 2, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 105', x: 6, y: 252, w: 148, h: 88, row: 3, col: 0, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 24, swing: 'in' } }
        ]
      };
    }

    if (dept === 'Operation Theatre') {
      return {
        viewH: 300,
        aisles: [{ x: 158, y: 8, w: 44, h: 284 }],
        rooms: [
          { room: 'Scrub Area', x: 6, y: 8, w: 152, h: 76, row: 0, col: 0, fixture: 'scrub', door: { side: 'right', pos: 0.58, w: 24, open: true } },
          { room: 'Equipment Store', x: 202, y: 8, w: 152, h: 76, row: 0, col: 1, kind: 'store', door: { side: 'left', pos: 0.62, w: 24, swing: 'in' } },
          { room: 'Theatre 1', x: 6, y: 84, w: 152, h: 104, row: 1, col: 0, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 28, swing: 'in' } },
          { room: 'Theatre 2', x: 202, y: 84, w: 152, h: 104, row: 1, col: 1, fixture: 'op-table', door: { side: 'left', pos: 0.56, w: 28, swing: 'in' } },
          { room: 'Theatre 3', x: 6, y: 188, w: 152, h: 104, row: 2, col: 0, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 28, swing: 'in' } },
          { room: 'Recovery Room', x: 202, y: 188, w: 152, h: 104, row: 2, col: 1, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 28, open: true } }
        ]
      };
    }

    if (dept === 'Maternity Ward') {
      return {
        viewH: 368,
        aisles: [{ x: 158, y: 8, w: 44, h: 352 }],
        rooms: [
          { room: 'Labour Room 1', x: 6, y: 8, w: 152, h: 90, row: 0, col: 0, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Labour Room 2', x: 202, y: 8, w: 152, h: 90, row: 0, col: 1, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Delivery Room 1', x: 6, y: 98, w: 152, h: 94, row: 1, col: 0, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Delivery Room 2', x: 202, y: 98, w: 152, h: 94, row: 1, col: 1, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Post-natal Bay', x: 6, y: 192, w: 152, h: 90, row: 2, col: 0, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { room: 'NICU', x: 202, y: 192, w: 152, h: 90, row: 2, col: 1, fixture: 'nicu', door: { side: 'left', pos: 0.56, w: 26, open: true } },
          { room: 'Equipment Store', x: 6, y: 286, w: 348, h: 74, row: 3, col: 0, kind: 'store', door: { side: 'top', x1: 158, x2: 202, open: true } }
        ]
      };
    }

    // Radiology
    return {
      viewH: 292,
      aisles: [{ x: 158, y: 8, w: 44, h: 276 }],
      rooms: [
        { room: 'X-Ray Room', x: 6, y: 8, w: 152, h: 98, row: 0, col: 0, fixture: 'xray', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'CT Suite', x: 202, y: 8, w: 152, h: 98, row: 0, col: 1, fixture: 'ct', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'Ultrasound Room', x: 6, y: 106, w: 152, h: 98, row: 1, col: 0, fixture: 'ultrasound', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'Reporting Room', x: 202, y: 106, w: 152, h: 98, row: 1, col: 1, fixture: 'desk', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'Equipment Store', x: 6, y: 210, w: 348, h: 74, row: 2, col: 0, kind: 'store', door: { side: 'top', x1: 158, x2: 202, open: true } }
      ]
    };
  }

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
    const dw = d.w || 24;
    const cy = room.y + room.h * (d.pos || 0.56);
    const y1 = cy - dw / 2;
    const y2 = cy + dw / 2;
    if (d.side === 'right') {
      const x = room.x + room.w;
      el('line', { x1: x, y1, x2: x, y2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      if (d.swing === 'in') {
        const rad = Math.min(13, dw * 0.52);
        el('path', { d: `M${x} ${y1} L${x - rad} ${y1}`, stroke: 'var(--ink-2)', 'stroke-width': 1.15, fill: 'none' }, parent);
        el('path', { d: `M${x - rad} ${y1} A${rad} ${rad} 0 0 0 ${x} ${y1 + rad}`, stroke: 'var(--ink-3)', 'stroke-width': 1, fill: 'none', opacity: 0.7 }, parent);
      }
    } else if (d.side === 'left') {
      const x = room.x;
      el('line', { x1: x, y1, x2: x, y2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      if (d.swing === 'in') {
        const rad = Math.min(13, dw * 0.52);
        el('path', { d: `M${x} ${y1} L${x + rad} ${y1}`, stroke: 'var(--ink-2)', 'stroke-width': 1.15, fill: 'none' }, parent);
        el('path', { d: `M${x + rad} ${y1} A${rad} ${rad} 0 0 1 ${x} ${y1 + rad}`, stroke: 'var(--ink-3)', 'stroke-width': 1, fill: 'none', opacity: 0.7 }, parent);
      }
    }
  }

  function drawFixture(parent, r, isOccupied) {
    if (r.isBed) {
      const isLeft = r.headwall === 'left';
      const hwX = isLeft ? r.x + 2 : r.x + r.w - 9;
      el('rect', { x: hwX, y: r.y + 8, width: 7, height: r.h - 16, rx: 1, fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.75 }, parent);
      const bw = 42, bh = 26;
      const bx = isLeft ? hwX + 9 : hwX - 2 - bw;
      const by = r.y + 24;
      el('rect', {
        x: bx, y: by, width: bw, height: bh, rx: 3,
        fill: isOccupied ? 'var(--fixture)' : 'none',
        stroke: isOccupied ? 'var(--ink-3)' : 'var(--ink-3)',
        'stroke-width': 1.15,
        'stroke-dasharray': isOccupied ? null : '4 3',
        opacity: isOccupied ? 0.55 : 0.85
      }, parent);
      return;
    }

    const f = r.fixture;
    if (!f) return;
    const cx = r.x + r.w / 2;
    const fy = r.y + 28;
    const op = isOccupied ? 0.45 : 0.75;
    if (f === 'trolley' || f === 'gw-bed') {
      el('rect', { x: cx - 22, y: fy, width: 44, height: 26, rx: 3, fill: isOccupied ? 'var(--fixture)' : 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, 'stroke-dasharray': isOccupied ? null : '4 3', opacity: op }, parent);
      el('rect', { x: cx - 18, y: fy + 5, width: 8, height: 16, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.8, opacity: op }, parent);
    } else if (f === 'op-table') {
      el('rect', { x: cx - 15, y: fy + 2, width: 30, height: 32, rx: 3, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, opacity: op }, parent);
      el('line', { x1: cx - 24, y1: fy + 18, x2: cx + 24, y2: fy + 18, stroke: 'var(--ink-3)', 'stroke-width': 1.3, opacity: op }, parent);
    } else if (f === 'xray') {
      el('rect', { x: cx - 18, y: fy + 4, width: 36, height: 26, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, opacity: op }, parent);
    } else if (f === 'ct') {
      el('rect', { x: cx - 22, y: fy + 4, width: 44, height: 12, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, opacity: op }, parent);
    } else if (f === 'ultrasound') {
      el('rect', { x: cx - 18, y: fy + 4, width: 22, height: 28, rx: 3, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, opacity: op }, parent);
    } else if (f === 'desk') {
      el('rect', { x: cx - 22, y: fy + 4, width: 44, height: 12, rx: 1, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.05, opacity: op }, parent);
    } else if (f === 'scrub') {
      el('rect', { x: cx - 22, y: fy + 4, width: 44, height: 12, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.05, opacity: op }, parent);
    } else if (f === 'nicu') {
      el('rect', { x: cx - 22, y: fy + 4, width: 18, height: 14, rx: 4, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: op }, parent);
      el('rect', { x: cx + 4, y: fy + 4, width: 18, height: 14, rx: 4, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: op }, parent);
    }
  }

  function occupantsFor(dept, roomName) {
    return state.equipment.filter(e => e.dept === dept && e.room === roomName && e.status === 'In Use');
  }

  function shortName(name) {
    if (name.length <= 21) return name;
    return name.slice(0, 20).trim() + '…';
  }

  function selectRoom(roomName) {
    state.selectedRoom = roomName;
    render();
  }

  function moveFocusByArrow(currentRoom, key) {
    const free = state.rooms.filter(r => !r.occupied);
    if (!free.length) return;
    const cur = free.find(r => r.room === currentRoom) || free[0];
    const cx = cur.x + cur.w / 2;
    const cy = cur.y + cur.h / 2;

    let best = null;
    let bestScore = Infinity;

    for (const r of free) {
      if (r.room === cur.room) continue;
      const rx = r.x + r.w / 2;
      const ry = r.y + r.h / 2;
      const dx = rx - cx;
      const dy = ry - cy;
      let valid = false;
      let primary = 0;
      let cross = 0;
      if (key === 'ArrowRight' && dx > 20) { valid = true; primary = dx; cross = Math.abs(dy); }
      if (key === 'ArrowLeft' && dx < -20) { valid = true; primary = -dx; cross = Math.abs(dy); }
      if (key === 'ArrowDown' && dy > 20) { valid = true; primary = dy; cross = Math.abs(dx); }
      if (key === 'ArrowUp' && dy < -20) { valid = true; primary = -dy; cross = Math.abs(dx); }
      if (!valid) continue;
      const score = primary + cross * 2.1;
      if (score < bestScore) { bestScore = score; best = r; }
    }

    if (best) {
      const node = document.querySelector(`.rp-room-g[data-room="${CSS.escape(best.room)}"]`);
      if (node) node.focus();
    }
  }

  function render() {
    const eq = activeDevice();
    if (!eq) return;

    const projState = projectedState(eq);
    $('rp-title').textContent = `Where is ${eq.name} going?`;
    $('rp-sub').innerHTML = `<span class="mono">${eq.id}</span>, ${eq.dept}`;

    // Recent chips (last 3 rooms this person used in this department)
    const recents = RECENT_ROOMS[eq.dept] || [];
    $('rp-recents-chips').innerHTML = recents.map(room => {
      const active = state.selectedRoom === room;
      return `<button type="button" class="rp-chip${active ? ' is-selected' : ''}" data-recent="${room}" aria-pressed="${active}">${room}</button>`;
    }).join('');
    $('rp-recents-chips').querySelectorAll('.rp-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const occ = occupantsFor(eq.dept, btn.dataset.recent);
        if (occ.length) {
          showToast(`${btn.dataset.recent} is occupied by ${occ[0].name}. Choose a free room.`);
          return;
        }
        selectRoom(btn.dataset.recent);
      });
    });

    // "Not sure of the room" button (Other / Unspecified)
    const unkBtn = $('rp-unknown-btn');
    const unkSelected = state.selectedRoom === 'Other / Unspecified';
    unkBtn.classList.toggle('is-selected', unkSelected);
    unkBtn.setAttribute('aria-pressed', String(unkSelected));

    // Footer button label dynamically updates
    const confirmBtn = $('rp-btn-confirm');
    if (state.selectedRoom) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = `Check out to ${state.selectedRoom}`;
    } else {
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Select a room';
    }

    // Build SVG mini-plan
    const layout = buildDeptLayout(eq.dept);
    const svg = $('rp-plan-svg');
    svg.innerHTML = '';
    svg.setAttribute('viewBox', `0 0 360 ${layout.viewH}`);
    svg.setAttribute('aria-label', `${eq.dept} mini-plan for choosing a room`);

    const aisleG = el('g', {}, svg);
    layout.aisles.forEach(a => el('rect', { x: a.x, y: a.y, width: a.w, height: a.h, fill: 'var(--corridor)' }, aisleG));

    const roomG = el('g', {}, svg);
    const doorG = el('g', {}, svg);
    const topG = el('g', {}, svg);

    state.rooms = [];

    layout.rooms.forEach(r => {
      const occ = occupantsFor(eq.dept, r.room);
      const isOccupied = occ.length > 0;
      const isSelected = state.selectedRoom === r.room;
      state.rooms.push({ ...r, occupied: isOccupied });

      const g = el('g', {
        class: `rp-room-g${isOccupied ? ' is-occupied' : ''}${isSelected ? ' is-selected' : ''}`,
        'data-room': r.room,
        tabindex: isOccupied ? '-1' : '0',
        role: 'button',
        'aria-disabled': isOccupied ? 'true' : 'false',
        'aria-pressed': isSelected ? 'true' : 'false',
        'aria-label': isOccupied
          ? `${r.room}, occupied by ${occ[0].name}`
          : `${r.room}${isSelected ? ', selected' : ', free'}`
      }, roomG);

      // Room fill & wall stroke
      const fill = isOccupied
        ? 'var(--corridor)'
        : (isSelected ? 'var(--room)' : (r.kind === 'station' || r.kind === 'store' ? 'var(--panel)' : 'var(--room)'));

      el('rect', {
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill,
        stroke: isOccupied ? 'var(--ink-3)' : (isSelected ? 'var(--ink)' : 'var(--wall)'),
        'stroke-width': isSelected ? 2.5 : (isOccupied ? 1.5 : 2.2),
        'stroke-dasharray': isOccupied ? '5 3' : null
      }, g);

      // Keyboard focus outline inside room
      el('rect', {
        class: 'rp-focus-ring',
        x: r.x + 3, y: r.y + 3, width: r.w - 6, height: r.h - 6, rx: 3,
        fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5, 'stroke-dasharray': '3 2',
        opacity: 0
      }, g);

      if (r.kind === 'corridor-room') {
        txt('Corridor', {
          x: r.x + r.w / 2, y: r.y + r.h / 2,
          'text-anchor': 'middle',
          'font-size': 11.5, 'font-weight': 700,
          fill: isOccupied ? 'var(--ink-3)' : 'var(--ink)',
          transform: `rotate(-90 ${r.x + r.w / 2} ${r.y + r.h / 2})`
        }, g);
        if (isOccupied) {
          el('circle', { cx: r.x + r.w / 2, cy: r.y + 42, r: 10, fill: 'var(--panel)', stroke: 'var(--ink-3)', 'stroke-width': 1.2 }, g);
          txt(`${occ.length}`, { x: r.x + r.w / 2, y: r.y + 46, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: 'var(--ink-2)' }, g);
        }
        if (isSelected) {
          el('rect', { x: r.x + 3, y: r.y + 3, width: r.w - 6, height: r.h - 6, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5 }, topG);
        }
      } else {
        drawDoor(doorG, r);
        drawFixture(g, r, isOccupied);

        // Room label
        const labelX = r.isBed && r.headwall === 'right' ? r.x + r.w - 14 : (r.isBed ? r.x + 14 : r.x + 10);
        const anchor = r.isBed && r.headwall === 'right' ? 'end' : 'start';
        txt(r.room, {
          x: labelX, y: r.y + 19,
          'text-anchor': anchor,
          'font-size': 12.2,
          'font-weight': 700,
          fill: isOccupied ? 'var(--ink-3)' : 'var(--ink)'
        }, g);

        if (isOccupied) {
          // Occupied: dimmed, showing the device holding it (clear of headwall strip)
          const holdLabel = occ.length > 1 ? `${shortName(occ[0].name)} +${occ.length - 1}` : shortName(occ[0].name);
          const ox = r.isBed && r.headwall === 'left' ? r.x + 14 : r.x + 10;
          txt(holdLabel, {
            x: ox, y: r.y + r.h - 12,
            'font-size': 11,
            'font-weight': 600,
            fill: 'var(--ink-3)'
          }, g);
        } else if (isSelected) {
          // Selected: crisp 2.5px ink outline + status badge of what WILL be there
          el('rect', {
            x: r.x + 1.5, y: r.y + 1.5, width: r.w - 3, height: r.h - 3,
            fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5
          }, topG);

          const bx = r.isBed && r.headwall === 'left' ? r.x + 14 : r.x + 10;
          const by = r.y + r.h - 30;
          const label = stateLabel(projState);
          const badgeW = Math.min(r.w - 20, label.length * 7.2 + 34);
          el('rect', {
            x: bx, y: by, width: badgeW, height: 22, rx: 4,
            fill: statusTintVar(projState),
            stroke: statusColorVar(projState),
            'stroke-width': 1.25
          }, topG);
          drawStatusGlyph(topG, projState, bx + 11, by + 11, 12);
          txt(label, {
            x: bx + 21, y: by + 15,
            'font-size': 11.2, 'font-weight': 700, fill: statusTextVar(projState)
          }, topG);
        } else {
          txt('Free', {
            x: r.isBed && r.headwall === 'right' ? r.x + r.w - 14 : (r.isBed ? r.x + 14 : r.x + 10),
            y: r.y + r.h - 12,
            'text-anchor': anchor,
            'font-size': 11, 'font-weight': 500, fill: 'var(--ink-2)'
          }, g);
        }
      }

      // Click & keyboard handlers
      g.addEventListener('click', () => {
        if (isOccupied) {
          showToast(`${r.room} is occupied by ${occ[0].name}. Choose a free room.`);
          return;
        }
        selectRoom(r.room);
      });

      g.addEventListener('keydown', e => {
        if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
          e.preventDefault();
          moveFocusByArrow(r.room, e.key);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!isOccupied) selectRoom(r.room);
        }
      });
    });
  }

  // Events
  $('rp-unknown-btn').addEventListener('click', () => {
    selectRoom('Other / Unspecified');
  });

  $('rp-btn-confirm').addEventListener('click', () => {
    const eq = activeDevice();
    if (!eq || !state.selectedRoom) return;
    eq.status = 'In Use';
    eq.room = state.selectedRoom;
    eq.heldBy = 'dr.mehta';
    eq.hoursAgo = 0.01;
    showToast(`${eq.name} (${eq.id}) checked out to ${state.selectedRoom}.`);
    $('rp-overlay').hidden = true;
  });

  function closePicker() {
    $('rp-overlay').hidden = true;
  }

  $('rp-btn-cancel').addEventListener('click', closePicker);
  $('rp-btn-close').addEventListener('click', closePicker);
  $('rp-open-btn').addEventListener('click', () => {
    $('rp-overlay').hidden = false;
    render();
  });
  $('rp-theme-btn').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('.rp-bd-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.assetId = btn.dataset.openEq;
      state.selectedRoom = null;
      $('rp-overlay').hidden = false;
      render();
    });
  });

  $('rp-overlay').addEventListener('click', e => {
    if (e.target.id === 'rp-overlay') closePicker();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !$('rp-overlay').hidden) {
      closePicker();
    }
  });

  // Init
  applyTheme(state.theme);
  render();
})();
