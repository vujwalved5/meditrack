/* ============================================================
   MediTrack — Ward Plan Interactive SVG Engine
   Three interactions only:
     1. Semantic zoom (floor / ward / bed) + +, -, Fit, wing jump
     2. Locate (Ctrl+K) -> zooms to bed, pulses ink ring, draws
        orthogonal corridor walking path from "You" with distance/time
     3. Room picker -> tap-the-bed mini-plan with occupied dimming
        and recent-bed chips
   ============================================================ */

(function () {
  const {
    STALE_CHECKOUT_HOURS,
    DEPARTMENTS,
    DEPT_ROOMS,
    EQUIPMENT,
    INITIAL_REQUESTS,
    getSemanticState,
    stateLabel,
    formatTimer,
    statePriority
  } = window.WARD_DATA;

  const {
    VIEWBOX,
    WARDS,
    CORRIDORS,
    LANDMARKS,
    ROOMS,
    NODES,
    findPath,
    findRoom,
    wrapLabel
  } = window.WARD_BLUEPRINT;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  // 24px+ safe breathing margin around the entire plan
  const FULL_VB = { x: -24, y: -42, w: VIEWBOX.w + 48, h: VIEWBOX.h + 68 };
  const REDUCED_MOTION = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Mutable prototype state
  const state = {
    theme: localStorage.getItem('meditrack_wardplan_theme') || 'light',
    equipment: EQUIPMENT.map(e => ({ ...e })),
    requests: INITIAL_REQUESTS.map(r => ({ ...r })),
    armedRejectId: null,
    selectedAssetId: null,
    selectedRoom: null, // { dept, room }
    statusFilter: 'all',
    activeWing: 'ALL',
    you: { dept: 'ICU', room: "Nurses' Station", node: 'icu_station' },
    activeRoute: null, // { targetId, targetDept, targetRoom, points, meters, seconds }
    recentRooms: {
      'ICU': ['Bed 3', 'Bed 6', "Nurses' Station"],
      'General Ward': ['Room 102', 'Room 105', 'Equipment Store'],
      'Emergency': ['Bay 2', 'Resus Bay', 'Triage'],
      'Operation Theatre': ['Theatre 2', 'Recovery Room', 'Scrub Area'],
      'Maternity Ward': ['Labour Room 2', 'Delivery Room 2', 'NICU'],
      'Radiology': ['X-Ray Room', 'Ultrasound Room', 'Reporting Room']
    },
    vb: { ...FULL_VB },
    animFrame: null,
    isMobile: window.innerWidth <= 780,
    sheetOpen: false,
    pickerAssetId: null,
    pickerChoice: null,
    locateActiveIndex: 0,
    locateItems: []
  };

  // DOM refs
  const $ = id => document.getElementById(id);
  const svgEl = $('floor-svg');
  const viewportEl = $('svg-viewport');
  const wbScrollEl = $('workbench-scroll');
  const wbEl = $('workbench');
  const tooltipEl = $('map-tooltip');
  const toastEl = $('toast');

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
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3200);
  }

  // Theme ("Linoleum and Ink" light / "Night shift" dark)
  function applyTheme(next) {
    state.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    localStorage.setItem('meditrack_wardplan_theme', next);
    const iconHref = next === 'dark' ? '#i-sun' : '#i-moon';
    const themeUse = $('theme-icon').querySelector('use');
    if (themeUse) themeUse.setAttribute('href', iconHref);
    const dockUse = $('dock-theme-icon').querySelector('use');
    if (dockUse) dockUse.setAttribute('href', iconHref);
    $('btn-theme').setAttribute('aria-label', next === 'dark' ? 'Switch to Light theme' : 'Switch to Night shift theme');
    renderFloor();
    if (!$('picker-modal').hidden) renderPickerSvg();
  }

  // Semantic zoom helpers + live counter-scale so map text stays >= 11px ON SCREEN at EVERY zoom!
  function currentPxScale() {
    const rect = viewportEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return 0.74;
    return Math.max(0.2, Math.min(rect.width / state.vb.w, rect.height / state.vb.h));
  }

  function uiUnits(targetScreenPx, maxSvgUnits = 26) {
    return Math.min(maxSvgUnits, targetScreenPx / currentPxScale());
  }

  function semanticZoomLevel(vb) {
    const ratio = FULL_VB.w / vb.w;
    if (ratio >= 2.8) return 'Bed';
    if (ratio >= 1.55) return 'Ward';
    return 'Floor';
  }

  function setViewBoxImmediate(target) {
    state.vb = { ...target };
    svgEl.setAttribute('viewBox', `${state.vb.x.toFixed(1)} ${state.vb.y.toFixed(1)} ${state.vb.w.toFixed(1)} ${state.vb.h.toFixed(1)}`);
    $('zoom-level-label').textContent = semanticZoomLevel(state.vb);
  }

  function animateViewBox(target, duration = 260) {
    if (state.animFrame) cancelAnimationFrame(state.animFrame);
    if (REDUCED_MOTION() || duration <= 0) {
      setViewBoxImmediate(target);
      renderFloor();
      return;
    }
    const start = { ...state.vb };
    const t0 = performance.now();
    function step(now) {
      const p = Math.min(1, (now - t0) / duration);
      const ease = 1 - Math.pow(1 - p, 3);
      const cur = {
        x: start.x + (target.x - start.x) * ease,
        y: start.y + (target.y - start.y) * ease,
        w: start.w + (target.w - start.w) * ease,
        h: start.h + (target.h - start.h) * ease
      };
      setViewBoxImmediate(cur);
      if (p < 1) {
        state.animFrame = requestAnimationFrame(step);
      } else {
        state.animFrame = null;
        renderFloor();
      }
    }
    state.animFrame = requestAnimationFrame(step);
  }

  function fitBoxToAspect(box, pad = 20) {
    const rect = viewportEl.getBoundingClientRect();
    const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : FULL_VB.w / FULL_VB.h;
    let w = box.w + pad * 2;
    let h = box.h + pad * 2;
    if (w / h > aspect) {
      h = w / aspect;
    } else {
      w = h * aspect;
    }
    const cx = box.x + box.w / 2;
    const cy = box.y + box.h / 2;
    return { x: cx - w / 2, y: cy - h / 2, w, h };
  }

  function zoomToWing(wing) {
    state.activeWing = wing;
    document.querySelectorAll('.wing-chip').forEach(btn => {
      const active = btn.dataset.wing === wing;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    const targetRooms = state.equipment.filter(e => e.dept === state.activeWing);
    void targetRooms;
    if (wing === 'ALL') {
      animateViewBox(FULL_VB);
    } else {
      const wb = WARDS[wing];
      if (!wb) return;
      const padH = state.isMobile ? 110 : 36;
      animateViewBox(fitBoxToAspect({ x: wb.x - 6, y: wb.y - 26, w: wb.w + 12, h: wb.h + padH }, state.isMobile ? 12 : 18));
    }
    renderFloor();
  }

  function zoomToRoom(dept, roomName) {
    const r = findRoom(dept, roomName);
    if (!r) return;
    if (state.isMobile) {
      state.activeWing = dept;
      syncWingChipUI();
      animateViewBox(fitBoxToAspect({ x: r.x - 40, y: r.y - 40, w: r.w + 80, h: r.h + 80 }, 24));
    } else {
      animateViewBox(fitBoxToAspect({ x: r.x - 95, y: r.y - 80, w: r.w + 190, h: r.h + 160 }, 20));
    }
  }

  function zoomByFactor(factor) {
    const cx = state.vb.x + state.vb.w / 2;
    const cy = state.vb.y + state.vb.h / 2;
    const nw = Math.min(FULL_VB.w * 1.15, Math.max(280, state.vb.w * factor));
    const nh = Math.min(FULL_VB.h * 1.15, Math.max(200, state.vb.h * factor));
    setViewBoxImmediate({ x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh });
    renderFloor();
  }

  function syncWingChipUI() {
    document.querySelectorAll('.wing-chip').forEach(btn => {
      const active = btn.dataset.wing === state.activeWing;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  // Group assets by dept::room
  function groupedAssets() {
    const map = {};
    for (const eq of state.equipment) {
      const key = `${eq.dept}::${eq.room}`;
      if (!map[key]) map[key] = [];
      map[key].push(eq);
    }
    for (const key in map) {
      map[key].sort((a, b) => statePriority(getSemanticState(b)) - statePriority(getSemanticState(a)));
    }
    return map;
  }

  // Filter visibility
  function matchesFilter(eq) {
    if (state.statusFilter === 'all') return true;
    return getSemanticState(eq) === state.statusFilter;
  }

  // Update counts in header, legend, footer, and mobile dock
  function updateCounts() {
    const counts = { all: state.equipment.length, ready: 0, in_use: 0, due: 0, fault: 0 };
    for (const eq of state.equipment) counts[getSemanticState(eq)]++;
    $('lg-all').textContent = counts.all;
    $('lg-ready').textContent = counts.ready;
    $('lg-inuse').textContent = counts.in_use;
    $('lg-due').textContent = counts.due;
    $('lg-fault').textContent = counts.fault;
    $('nav-eq-count').textContent = counts.all;

    const pending = state.requests.length;
    $('nav-req-count').textContent = pending;
    $('bell-count').textContent = pending;
    $('bell-count').style.display = pending ? '' : 'none';
    $('dock-req-badge').textContent = pending;
    $('dock-req-badge').style.display = pending ? '' : 'none';

    const attention = counts.fault + counts.due;

    // Mobile sheet peek text
    if (state.selectedAssetId) {
      const eq = state.equipment.find(e => e.id === state.selectedAssetId);
      $('sheet-peek-title').textContent = eq ? `${eq.id} ${eq.name}` : 'Selected device';
      $('sheet-peek-meta').textContent = eq ? `${eq.room}` : 'Tap to view';
    } else if (state.selectedRoom) {
      $('sheet-peek-title').textContent = `${state.selectedRoom.dept}, ${state.selectedRoom.room}`;
      $('sheet-peek-meta').textContent = 'Tap to inspect';
    } else {
      $('sheet-peek-title').textContent = `${attention} need attention, ${pending} pending`;
      $('sheet-peek-meta').textContent = state.sheetOpen ? 'Tap to close' : 'Tap to open';
    }
  }

  // Draw status shape SVG inside a parent group (mandatory colour-blind safe encoding!)
  function drawStatusGlyph(parent, st, cx, cy, size = 14) {
    const r = size / 2;
    if (st === 'ready') {
      // Outlined ring with check
      el('circle', {
        cx, cy, r: r - 1,
        fill: 'var(--room)',
        stroke: 'var(--st-ready)',
        'stroke-width': 2
      }, parent);
      el('path', {
        d: `M${cx - r * 0.42} ${cy + 0.3} L${cx - r * 0.1} ${cy + r * 0.35} L${cx + r * 0.44} ${cy - r * 0.32}`,
        fill: 'none',
        stroke: 'var(--st-ready)',
        'stroke-width': 1.75,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round'
      }, parent);
    } else if (st === 'in_use') {
      // Filled rounded square with clock
      const s = size - 1;
      el('rect', {
        x: cx - s / 2, y: cy - s / 2, width: s, height: s, rx: 3,
        fill: 'var(--st-inuse)'
      }, parent);
      el('circle', {
        cx, cy, r: s * 0.29,
        fill: 'none',
        stroke: 'var(--on-inuse)',
        'stroke-width': 1.25
      }, parent);
      el('path', {
        d: `M${cx} ${cy - s * 0.17} V${cy} L${cx + s * 0.13} ${cy + s * 0.09}`,
        fill: 'none',
        stroke: 'var(--on-inuse)',
        'stroke-width': 1.25,
        'stroke-linecap': 'round'
      }, parent);
    } else if (st === 'due') {
      // Triangle
      el('path', {
        d: `M${cx} ${cy - r} L${cx + r} ${cy + r - 0.8} L${cx - r} ${cy + r - 0.8} Z`,
        fill: 'var(--st-due)',
        stroke: 'var(--room)',
        'stroke-width': 0.5,
        'stroke-linejoin': 'round'
      }, parent);
      el('path', {
        d: `M${cx} ${cy - r * 0.28} V${cy + r * 0.24}`,
        stroke: 'var(--on-due)',
        'stroke-width': 1.5,
        'stroke-linecap': 'round'
      }, parent);
      el('circle', { cx, cy: cy + r * 0.55, r: 0.8, fill: 'var(--on-due)' }, parent);
    } else {
      // Fault: SOLID diamond with "!"
      el('path', {
        d: `M${cx} ${cy - r - 0.6} L${cx + r + 0.6} ${cy} L${cx} ${cy + r + 0.6} L${cx - r - 0.6} ${cy} Z`,
        fill: 'var(--st-fault)'
      }, parent);
      el('path', {
        d: `M${cx} ${cy - r * 0.45} V${cy + r * 0.12}`,
        stroke: 'var(--on-fault)',
        'stroke-width': 1.75,
        'stroke-linecap': 'round'
      }, parent);
      el('circle', { cx, cy: cy + r * 0.48, r: 0.9, fill: 'var(--on-fault)' }, parent);
    }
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

  // Draw crisp door gap (erases 3px wall) + 1px quarter-circle swing arc
  function drawDoor(parent, room) {
    const d = room.door;
    if (!d) return;
    const dw = d.w || 30;
    let x1, y1, x2, y2, arcPath, leafPath;

    if (d.side === 'bottom') {
      const cx = room.x + room.w * d.pos;
      x1 = cx - dw / 2; x2 = cx + dw / 2;
      y1 = y2 = room.y + room.h;
      el('line', { x1, y1, x2, y2, stroke: 'var(--corridor)', 'stroke-width': 5 }, parent);
      if (!d.open) {
        const rad = dw * 0.58;
        leafPath = `M${x1} ${y1} L${x1} ${y1 - rad}`;
        arcPath = `M${x1} ${y1 - rad} A${rad} ${rad} 0 0 1 ${x1 + rad} ${y1}`;
      }
    } else if (d.side === 'top') {
      const cx = room.x + room.w * d.pos;
      x1 = cx - dw / 2; x2 = cx + dw / 2;
      y1 = y2 = room.y;
      el('line', { x1, y1, x2, y2, stroke: 'var(--corridor)', 'stroke-width': 5 }, parent);
      if (!d.open) {
        const rad = dw * 0.58;
        leafPath = `M${x1} ${y1} L${x1} ${y1 + rad}`;
        arcPath = `M${x1} ${y1 + rad} A${rad} ${rad} 0 0 0 ${x1 + rad} ${y1}`;
      }
    } else if (d.side === 'left') {
      const cy = room.y + room.h * d.pos;
      x1 = x2 = room.x;
      y1 = cy - dw / 2; y2 = cy + dw / 2;
      el('line', { x1, y1, x2, y2, stroke: 'var(--corridor)', 'stroke-width': 5 }, parent);
      if (!d.open) {
        const rad = dw * 0.58;
        leafPath = `M${x1} ${y1} L${x1 + rad} ${y1}`;
        arcPath = `M${x1 + rad} ${y1} A${rad} ${rad} 0 0 1 ${x1} ${y1 + rad}`;
      }
    }
    if (leafPath) {
      el('path', { d: leafPath, stroke: 'var(--ink-2)', 'stroke-width': 1.25, fill: 'none' }, parent);
      el('path', { d: arcPath, stroke: 'var(--ink-3)', 'stroke-width': 1, fill: 'none', opacity: 0.75 }, parent);
    }
  }

  // Draw ICU plan-view bed with headwall strip, pillow, folded sheet & dashed empty outline
  function drawBedSymbol(parent, room, isOccupied) {
    const bw = 72;
    const bh = 46;
    const bx = room.x + (room.w - bw) / 2;
    const isTopHead = room.headwall === 'top';
    const by = isTopHead ? room.y + 58 : room.y + room.h - 58;
    const hwY = isTopHead ? room.y + 2 : room.y + room.h - 14;

    // Headwall strip behind the bed head (gas/monitor rail ticks)
    el('rect', {
      x: room.x + 12, y: hwY, width: room.w - 24, height: 12, rx: 1,
      fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.75
    }, parent);
    for (let i = 0; i < 3; i++) {
      const ox = room.x + 34 + i * 32;
      el('circle', { cx: ox, cy: hwY + 6, r: 2, fill: 'var(--room)', stroke: 'var(--ink-3)', 'stroke-width': 0.8 }, parent);
    }

    // Bed outline (dashed when empty!)
    if (isOccupied) {
      el('rect', {
        x: bx, y: by, width: bw, height: bh, rx: 4,
        fill: 'var(--fixture)', stroke: 'var(--ink-2)', 'stroke-width': 1.4
      }, parent);
      // Pillow
      const py = isTopHead ? by + 5 : by + bh - 17;
      el('rect', {
        x: bx + 16, y: py, width: bw - 32, height: 12, rx: 3,
        fill: 'var(--room)', stroke: 'var(--ink-3)', 'stroke-width': 0.9
      }, parent);
      // Folded sheet crease line
      const sy = isTopHead ? by + 25 : by + bh - 25;
      el('line', {
        x1: bx + 4, y1: sy, x2: bx + bw - 4, y2: sy,
        stroke: 'var(--ink-3)', 'stroke-width': 1
      }, parent);
    } else {
      el('rect', {
        x: bx, y: by, width: bw, height: bh, rx: 4,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.25, 'stroke-dasharray': '5 4'
      }, parent);
      const py = isTopHead ? by + 6 : by + bh - 16;
      el('rect', {
        x: bx + 18, y: py, width: bw - 36, height: 10, rx: 2,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.85, 'stroke-dasharray': '3 3', opacity: 0.7
      }, parent);
    }
  }

  // Draw placeholder architectural symbols for all 5 non-ICU wards (clean ink lines only!)
  function drawRoomFixture(parent, room, hasInUse) {
    const strokeMain = hasInUse ? 'var(--ink-2)' : 'var(--ink-3)';
    const dash = hasInUse ? null : '4 3';
    const cx = room.x + room.w / 2;
    const f = room.fixture;

    if (room.kind === 'station') {
      el('path', {
        d: `M${room.x + 12} ${room.y + room.h - 14} H${room.x + room.w - 14} V${room.y + 20}`,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.25, opacity: 0.45
      }, parent);
      el('circle', { cx: room.x + room.w - 28, cy: room.y + 34, r: 5, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.6 }, parent);
      return;
    }
    if (room.kind === 'store') {
      const rx = room.x + room.w - 22;
      el('rect', {
        x: rx, y: room.y + 10, width: 12, height: Math.min(44, room.h - 20), rx: 1,
        fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.55
      }, parent);
      for (let sy = room.y + 18; sy < room.y + Math.min(50, room.h - 12); sy += 9) {
        el('line', { x1: rx, y1: sy, x2: rx + 12, y2: sy, stroke: 'var(--ink-3)', 'stroke-width': 0.9, opacity: 0.55 }, parent);
      }
      return;
    }
    if (!f) return;

    const fy = room.y + (room.door && room.door.side === 'top' ? 56 : 52);

    if (f === 'op-table') {
      // Operating table with arm wings + overhead surgical lamp ring
      const tw = 30, th = 54;
      el('rect', { x: cx - tw / 2, y: fy, width: tw, height: th, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.3, 'stroke-dasharray': dash }, parent);
      el('line', { x1: cx - tw / 2 - 12, y1: fy + 22, x2: cx - tw / 2, y2: fy + 22, stroke: strokeMain, 'stroke-width': 2 }, parent);
      el('line', { x1: cx + tw / 2, y1: fy + 22, x2: cx + tw / 2 + 12, y2: fy + 22, stroke: strokeMain, 'stroke-width': 2 }, parent);
      el('circle', { cx, cy: fy + 24, r: 16, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, 'stroke-dasharray': '3 2', opacity: 0.7 }, parent);
      el('circle', { cx, cy: fy + 24, r: 3.5, fill: 'none', stroke: strokeMain, 'stroke-width': 1.1 }, parent);
    } else if (f === 'birthing-bed') {
      // Segmented birthing bed + small bassinet circle
      const bw = 42, bh = 52;
      el('rect', { x: cx - bw / 2 - 6, y: fy, width: bw, height: bh, rx: 4, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.3, 'stroke-dasharray': dash }, parent);
      el('rect', { x: cx - bw / 2 + 2, y: fy + 4, width: bw - 16, height: 10, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.9 }, parent);
      el('line', { x1: cx - bw / 2 - 6, y1: fy + 34, x2: cx + bw / 2 - 6, y2: fy + 34, stroke: 'var(--ink-3)', 'stroke-width': 1 }, parent);
      el('rect', { x: cx + bw / 2 + 2, y: fy + 8, width: 16, height: 22, rx: 4, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.75 }, parent);
    } else if (f === 'trolley') {
      // Emergency trolley bay outline + rounded head pad + privacy rail
      const bw = Math.min(46, room.w - 30), bh = 58;
      el('rect', { x: cx - bw / 2, y: fy, width: bw, height: bh, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.25, 'stroke-dasharray': dash }, parent);
      el('rect', { x: cx - bw / 2 + 8, y: fy + 5, width: bw - 16, height: 9, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.9 }, parent);
      el('line', { x1: cx - bw / 2 + 3, y1: fy + bh - 12, x2: cx + bw / 2 - 3, y2: fy + bh - 12, stroke: 'var(--ink-3)', 'stroke-width': 0.9 }, parent);
    } else if (f === 'gw-bed') {
      // General Ward single bed plan outline (dashed if empty or last-seen-only!)
      const bw = Math.min(48, room.w - 28), bh = 54;
      el('rect', { x: cx - bw / 2, y: fy, width: bw, height: bh, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.3, 'stroke-dasharray': dash }, parent);
      el('rect', { x: cx - bw / 2 + 9, y: fy + 5, width: bw - 18, height: 10, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 0.9 }, parent);
      el('line', { x1: cx - bw / 2 + 3, y1: fy + 26, x2: cx + bw / 2 - 3, y2: fy + 26, stroke: 'var(--ink-3)', 'stroke-width': 1 }, parent);
    } else if (f === 'xray') {
      // X-Ray table + overhead gantry tube track
      el('rect', { x: cx - 18, y: fy + 4, width: 36, height: 50, rx: 2, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.25 }, parent);
      el('line', { x1: cx - 28, y1: fy + 26, x2: cx + 28, y2: fy + 26, stroke: 'var(--ink-2)', 'stroke-width': 1.3 }, parent);
      el('rect', { x: cx - 9, y: fy + 18, width: 18, height: 16, rx: 2, fill: 'var(--room)', stroke: 'var(--ink-2)', 'stroke-width': 1.25 }, parent);
    } else if (f === 'ct') {
      // CT gantry ring + sliding patient table
      el('rect', { x: cx - 30, y: fy + 6, width: 60, height: 16, rx: 2, fill: 'none', stroke: strokeMain, 'stroke-width': 1.4 }, parent);
      el('circle', { cx, cy: fy + 14, r: 6, fill: 'var(--room)', stroke: strokeMain, 'stroke-width': 1.2 }, parent);
      el('rect', { x: cx - 12, y: fy + 22, width: 24, height: 34, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.2 }, parent);
    } else if (f === 'ultrasound') {
      // Exam couch + angled console unit
      el('rect', { x: cx - 22, y: fy + 4, width: 30, height: 50, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.25 }, parent);
      el('rect', { x: cx + 13, y: fy + 14, width: 14, height: 22, rx: 2, fill: 'none', stroke: 'var(--ink-2)', 'stroke-width': 1.2 }, parent);
    } else if (f === 'cot') {
      // Post-natal bed + baby cot beside it
      el('rect', { x: cx - 24, y: fy + 2, width: 32, height: 48, rx: 3, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, 'stroke-dasharray': '4 3' }, parent);
      el('rect', { x: cx + 12, y: fy + 10, width: 16, height: 22, rx: 5, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1 }, parent);
    } else if (f === 'nicu') {
      // Two tiny incubator outlines
      el('rect', { x: room.x + 12, y: room.y + 24, width: 24, height: 14, rx: 5, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.65 }, parent);
      el('rect', { x: room.x + 42, y: room.y + 24, width: 24, height: 14, rx: 5, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.65 }, parent);
    } else if (f === 'scrub') {
      // Double scrub sink trough
      el('rect', { x: cx - 28, y: fy + 6, width: 56, height: 18, rx: 2, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.2 }, parent);
      el('circle', { cx: cx - 12, cy: fy + 15, r: 2, fill: 'var(--ink-3)' }, parent);
      el('circle', { cx: cx + 12, cy: fy + 15, r: 2, fill: 'var(--ink-3)' }, parent);
    } else if (f === 'desk') {
      // Clean triage / reporting counter
      el('rect', { x: cx - 26, y: room.y + 28, width: 52, height: 14, rx: 1, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.1, opacity: 0.6 }, parent);
    }
  }

  // Draw architectural lift or stairwell symbol
  function drawLandmark(parent, lm) {
    const g = el('g', {}, parent);
    if (lm.kind === 'lift') {
      el('rect', {
        x: lm.x, y: lm.y, width: lm.w, height: lm.h,
        fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.2
      }, g);
      el('line', { x1: lm.x + 6, y1: lm.y + 6, x2: lm.x + lm.w - 6, y2: lm.y + lm.h - 6, stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.6 }, g);
      el('line', { x1: lm.x + lm.w - 6, y1: lm.y + 6, x2: lm.x + 6, y2: lm.y + lm.h - 6, stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.6 }, g);
      txt(lm.label, {
        x: lm.x + lm.w / 2, y: lm.y + lm.h / 2 + 4,
        'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: 'var(--ink)'
      }, g);
    } else if (lm.kind === 'stairs') {
      el('rect', {
        x: lm.x, y: lm.y, width: lm.w, height: lm.h,
        fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.2
      }, g);
      for (let ty = lm.y + 12; ty < lm.y + lm.h - 8; ty += 10) {
        el('line', { x1: lm.x + 6, y1: ty, x2: lm.x + lm.w - 6, y2: ty, stroke: 'var(--ink-3)', 'stroke-width': 1.1 }, g);
      }
      el('line', { x1: lm.x + lm.w / 2, y1: lm.y + lm.h - 14, x2: lm.x + lm.w / 2, y2: lm.y + 16, stroke: 'var(--ink)', 'stroke-width': 1.25 }, g);
      el('path', { d: `M${lm.x + lm.w / 2 - 4} ${lm.y + 22} L${lm.x + lm.w / 2} ${lm.y + 14} L${lm.x + lm.w / 2 + 4} ${lm.y + 22}`, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 1.25 }, g);
      txt(lm.label, {
        x: lm.x + lm.w / 2, y: lm.y + lm.h + 15,
        'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: 'var(--ink-2)'
      }, g);
    }
  }

  // Draw compact CORRIDOR PIN (never stretches a giant bar across the hallway!)
  function drawCorridorPin(parent, eq, stackExtra, room, isSelected) {
    const st = getSemanticState(eq);
    const isLastSeen = eq.status === 'Available' && eq.condition === 'Usable';
    const px = room.x + 210;
    const py = room.y + room.h / 2;
    const fs = uiUnits(11, 16.2);
    const idText = eq.id.replace('MT-', '');
    const chipW = Math.max(82, idText.length * fs * 0.64 + 28 + (stackExtra ? 24 : 0));
    const chipH = Math.max(24, fs * 1.9);

    const g = el('g', {
      class: 'svg-token',
      tabindex: '0',
      role: 'button',
      'aria-label': `${eq.id} ${eq.name}, ${stateLabel(st)}, ${eq.dept} ${eq.room}${stackExtra ? `, plus ${stackExtra} more` : ''}`
    }, parent);

    // Pin dot directly on corridor centerline + short stem
    el('circle', { cx: px - chipW / 2 - 10, cy: py, r: 5, fill: isLastSeen ? 'var(--room)' : statusColorVar(st), stroke: statusColorVar(st), 'stroke-width': 2 }, g);
    el('line', { x1: px - chipW / 2 - 5, y1: py, x2: px - chipW / 2, y2: py, stroke: statusColorVar(st), 'stroke-width': 1.5 }, g);

    if (isSelected) {
      el('rect', {
        x: px - chipW / 2 - 3, y: py - chipH / 2 - 3, width: chipW + 6, height: chipH + 6, rx: 6,
        fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5, class: 'selection-pulse'
      }, g);
    }

    el('rect', {
      class: 'token-bg',
      x: px - chipW / 2, y: py - chipH / 2, width: chipW, height: chipH, rx: 4,
      fill: 'var(--room)',
      stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
      'stroke-width': isSelected ? 2.2 : 1.5,
      'stroke-dasharray': isLastSeen ? '4 3' : null
    }, g);

    drawStatusGlyph(g, st, px - chipW / 2 + 12, py, Math.max(12, fs * 0.95));
    txt(idText, {
      x: px - chipW / 2 + 23, y: py + fs * 0.35,
      'font-family': 'Atkinson Hyperlegible Mono, monospace',
      'font-size': fs,
      'font-weight': 700,
      fill: isLastSeen ? 'var(--ink-3)' : 'var(--ink)'
    }, g);

    if (stackExtra > 0) {
      const bw = Math.max(20, fs * 1.85);
      const bh = Math.max(16, fs * 1.3);
      el('rect', { x: px + chipW / 2 - bw - 3, y: py - bh / 2, width: bw, height: bh, rx: 3, fill: 'var(--ink)' }, g);
      txt(`+${stackExtra}`, {
        x: px + chipW / 2 - bw / 2 - 3, y: py + fs * 0.32,
        'text-anchor': 'middle', 'font-family': 'Atkinson Hyperlegible Mono, monospace',
        'font-size': Math.max(9.5, fs * 0.8), 'font-weight': 700, fill: 'var(--on-ink)'
      }, g);
    }

    g.addEventListener('click', e => { e.stopPropagation(); selectAsset(eq.id); });
    g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectAsset(eq.id); } });
    g.addEventListener('mouseenter', e => showTooltip(e, `${eq.id} ${eq.name}\n${stateLabel(st)} — ${eq.room}${stackExtra ? ` (+${stackExtra} more)` : ''}`));
    g.addEventListener('mousemove', moveTooltip);
    g.addEventListener('mouseleave', hideTooltip);
  }

  // Draw FIXED-SIZE semantic device token docked with a small connector tab!
  // Floor zoom -> compact (shape + short ID >= 11px on screen)
  // Ward / Bed zoom -> expanded (icon + full ID + timer / holder / "last seen" + age bar)
  function drawToken(parent, eq, stackExtra, room, isSelected, zoomLevel) {
    if (room.kind === 'corridor-room') {
      drawCorridorPin(parent, eq, stackExtra, room, isSelected);
      return;
    }

    const st = getSemanticState(eq);
    const isFault = st === 'fault';
    const isDue = st === 'due';
    const isLastSeen = eq.status === 'Available' && eq.condition === 'Usable';
    const isCompactFloor = zoomLevel === 'Floor';

    // Counter-scaled font size so on-screen text is ALWAYS >= 11px!
    const fs = isCompactFloor ? uiUnits(11, 16.2) : 11;
    const cx = room.x + room.w / 2;

    // Fixed consistent token size (never stretches to full room width!)
    const idText = isCompactFloor ? eq.id.replace('MT-', '') : eq.id;
    const stackAbove = isCompactFloor && stackExtra > 0 && room.w < 126;
    const padRight = (stackExtra && !stackAbove) ? fs * 1.9 + 6 : 7;
    const rawTw = isCompactFloor
      ? idText.length * fs * 0.62 + 22 + padRight
      : 128;
    const tw = Math.min(room.w - 8, Math.max(isCompactFloor ? 78 : 116, rawTw));
    const th = isCompactFloor
      ? Math.max(24, fs * 1.65)
      : (room.h <= 86 ? 46 : 52);

    const tx = Math.max(room.x + 4, Math.min(room.x + room.w - tw - 4, cx - tw / 2));
    // Anchor neatly in lower clear zone of room, docked toward the bed/symbol edge
    const bottomAnchorY = room.isBed && room.headwall === 'bottom'
      ? room.y + 34
      : (room.h <= 62 ? room.y + room.h - th - 3 : (room.h <= 86 ? room.y + room.h - th - 4 : room.y + room.h - th - 14));
    const ty = Math.max(room.y + (room.h <= 62 ? 22 : 28), bottomAnchorY);

    const g = el('g', {
      class: 'svg-token',
      tabindex: '0',
      role: 'button',
      'aria-label': `${eq.id} ${eq.name}, ${stateLabel(st)}, ${eq.dept} ${eq.room}${stackExtra ? `, plus ${stackExtra} more` : ''}`
    }, parent);

    // Small connector tab docking the token to its bed / fixture edge!
    if (room.h > 66 && !isLastSeen) {
      const tabTop = room.isBed && room.headwall === 'bottom' ? ty + th : ty - 7;
      const tabBot = room.isBed && room.headwall === 'bottom' ? ty + th + 7 : ty;
      el('line', {
        x1: cx, y1: tabTop, x2: cx, y2: tabBot,
        stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
        'stroke-width': 2
      }, g);
    }

    // Selection pulse ring
    if (isSelected) {
      el('rect', {
        x: tx - 3, y: ty - 3, width: tw + 6, height: th + 6, rx: 6,
        fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5,
        class: 'selection-pulse'
      }, g);
    }

    // Token fill rule: Fault = solid fault fill (ONLY solid alarm!), Due = subtle due tint,
    // In use = solid room+status border, Last-seen/Available = DASHED border + Ink 3 text!
    let bgFill = 'var(--room)';
    if (isFault) bgFill = 'var(--st-fault)';
    else if (isDue) bgFill = 'var(--st-due-tint)';

    el('rect', {
      class: 'token-bg',
      x: tx, y: ty, width: tw, height: th, rx: 4,
      fill: bgFill,
      stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
      'stroke-width': isSelected ? 2.5 : (isLastSeen ? 1.4 : 1.75),
      'stroke-dasharray': isLastSeen ? '4 3' : null
    }, g);

    // Thin age bar along bottom filling toward 24h (amber from 12h, red at 24h+)
    if (!isCompactFloor && eq.status === 'In Use' && eq.hoursAgo != null) {
      const pct = Math.min(1, eq.hoursAgo / STALE_CHECKOUT_HOURS);
      const barCol = eq.hoursAgo >= 24 ? 'var(--st-fault)' : (eq.hoursAgo >= 12 ? 'var(--st-due)' : 'var(--st-inuse)');
      el('rect', { x: tx + 1, y: ty + th - 4, width: tw - 2, height: 3, rx: 1, fill: 'var(--corridor)' }, g);
      el('rect', { x: tx + 1, y: ty + th - 4, width: Math.max(4, (tw - 2) * pct), height: 3, rx: 1, fill: barCol }, g);
    }

    const glyphSize = isCompactFloor ? Math.max(11, fs * 0.9) : 14;
    const textFill = isFault ? 'var(--on-fault)' : (isDue ? 'var(--st-due-text)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink)'));

    if (isCompactFloor) {
      // Compact Floor zoom token: status shape + short ID (>= 11px on screen!)
      drawStatusGlyph(g, st, tx + 10, ty + th / 2, glyphSize);
      txt(idText, {
        x: tx + 19, y: ty + th / 2 + fs * 0.34,
        'font-family': 'Atkinson Hyperlegible Mono, monospace',
        'font-size': fs,
        'font-weight': isLastSeen ? 600 : 700,
        fill: textFill
      }, g);

      if (stackExtra > 0) {
        const bw = Math.max(22, fs * 1.65);
        const bh = Math.max(16, fs * 1.15);
        const stackAbove = tw < 118;
        const sbx = stackAbove ? tx + tw - bw + 2 : tx + tw - bw - 2;
        const sby = stackAbove ? ty - bh * 0.72 : ty + (th - bh) / 2;
        el('rect', {
          x: sbx, y: sby, width: bw, height: bh, rx: 3,
          fill: isFault ? 'var(--on-fault)' : 'var(--ink)'
        }, g);
        txt(`+${stackExtra}`, {
          x: sbx + bw / 2, y: sby + bh * 0.72,
          'text-anchor': 'middle', 'font-family': 'Atkinson Hyperlegible Mono, monospace',
          'font-size': Math.max(10.5, fs * 0.72), 'font-weight': 700,
          fill: isFault ? 'var(--st-fault)' : 'var(--on-ink)'
        }, g);
      }
    } else {
      // Full Ward / Bed zoom token: shape + product icon + full ID + timer/holder/"last seen"
      drawStatusGlyph(g, st, tx + 12, ty + 15, glyphSize);
      el('use', {
        href: `#${eq.icon}`,
        x: tx + 24, y: ty + 8, width: 14, height: 14,
        style: `color: ${isFault ? 'var(--on-fault)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink-2)')}`
      }, g);
      txt(idText, {
        x: tx + 42, y: ty + 19,
        'font-family': 'Atkinson Hyperlegible Mono, monospace',
        'font-size': 11,
        'font-weight': 700,
        fill: textFill
      }, g);

      const metaText = eq.status === 'In Use'
        ? `${formatTimer(eq.hoursAgo)}  ${eq.heldBy ? eq.heldBy.split('.').pop() : ''}`.trim()
        : (eq.locationKind === 'last_seen' ? 'last seen' : (eq.locationKind === 'holding' ? 'not set' : 'in store'));
      txt(metaText, {
        x: tx + 8, y: ty + 38,
        'font-family': eq.status === 'In Use' ? 'Atkinson Hyperlegible Mono, monospace' : 'Atkinson Hyperlegible Next, sans-serif',
        'font-size': 10.5,
        'font-weight': eq.status === 'In Use' ? 600 : 500,
        fill: isFault ? 'var(--on-fault)' : (isDue ? 'var(--st-due-text)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink-2)'))
      }, g);

      if (stackExtra > 0) {
        el('rect', {
          x: tx + tw - 26, y: ty + th - 21, width: 23, height: 15, rx: 3,
          fill: isFault ? 'var(--on-fault)' : 'var(--ink)'
        }, g);
        txt(`+${stackExtra}`, {
          x: tx + tw - 14.5, y: ty + th - 10,
          'text-anchor': 'middle', 'font-family': 'Atkinson Hyperlegible Mono, monospace',
          'font-size': 9.5, 'font-weight': 700,
          fill: isFault ? 'var(--st-fault)' : 'var(--on-ink)'
        }, g);
      }
    }

    // Interaction handlers
    const open = e => {
      e.stopPropagation();
      selectAsset(eq.id);
    };
    g.addEventListener('click', open);
    g.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open(e);
      }
    });
    g.addEventListener('mouseenter', e => {
      const extra = stackExtra > 0 ? ` (+${stackExtra} more in ${eq.room})` : '';
      const sub = eq.status === 'In Use' ? `${eq.heldBy || 'In use'} (${formatTimer(eq.hoursAgo)})` : (eq.locationKind === 'last_seen' ? `Last seen ${eq.lastSeenAt || ''}` : eq.room);
      showTooltip(e, `${eq.id} ${eq.name}\n${stateLabel(st)} — ${sub}${extra}`);
    });
    g.addEventListener('mousemove', moveTooltip);
    g.addEventListener('mouseleave', hideTooltip);
  }

  function showTooltip(e, text) {
    tooltipEl.textContent = text;
    tooltipEl.style.whiteSpace = 'pre-line';
    tooltipEl.hidden = false;
    moveTooltip(e);
  }

  function moveTooltip(e) {
    const pad = 12;
    const x = Math.min(window.innerWidth - 250, e.clientX + pad);
    const y = Math.max(8, e.clientY - 48);
    tooltipEl.style.left = `${x}px`;
    tooltipEl.style.top = `${y}px`;
  }

  function hideTooltip() {
    tooltipEl.hidden = true;
  }

  // MASTER SVG RENDER
  function renderFloor() {
    svgEl.innerHTML = '';
    const groups = groupedAssets();
    const zoomLevel = semanticZoomLevel(state.vb);
    const roomFontPx = zoomLevel === 'Floor' ? uiUnits(11, 16.2) : 11.5;

    // Defs: Fault diagonal hatch ONLY (holding areas get NO fill and NO hatch!)
    const defs = el('defs', {}, svgEl);
    const faultPat = el('pattern', {
      id: 'hatch-fault', width: 10, height: 10,
      patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)'
    }, defs);
    el('rect', { width: 10, height: 10, fill: 'var(--st-fault-tint)' }, faultPat);
    el('line', { x1: 0, y1: 0, x2: 0, y2: 10, stroke: 'var(--st-fault)', 'stroke-width': 2.2, opacity: 0.38 }, faultPat);

    // 1. Corridors layer (distinct linoleum floor tone) — on mobile show ONLY active ward!
    const mobileOnlyDept = state.isMobile && state.activeWing !== 'ALL' ? state.activeWing : null;
    const corrLayer = el('g', { id: 'layer-corridors' }, svgEl);
    if (mobileOnlyDept) {
      const wb = WARDS[mobileOnlyDept];
      if (wb) el('rect', { x: wb.x, y: wb.y, width: wb.w, height: wb.h, fill: 'var(--corridor)' }, corrLayer);
    } else {
      for (const c of CORRIDORS) {
        el('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: 'var(--corridor)' }, corrLayer);
        if (c.label) {
          txt(c.label, {
            x: c.lx, y: c.ly,
            'text-anchor': 'middle',
            'font-size': roomFontPx, 'font-weight': 600, fill: 'var(--ink-3)'
          }, corrLayer);
        }
      }
      // Main corridor outer framing edge lines
      el('line', { x1: 24, y1: 432, x2: 1376, y2: 432, stroke: 'var(--wall)', 'stroke-width': 3 }, corrLayer);
      el('line', { x1: 24, y1: 508, x2: 1376, y2: 508, stroke: 'var(--wall)', 'stroke-width': 3 }, corrLayer);
    }

    // 2. Rooms & Beds layer
    const roomLayer = el('g', { id: 'layer-rooms' }, svgEl);
    const roomsToDraw = mobileOnlyDept ? ROOMS.filter(r => r.dept === mobileOnlyDept) : ROOMS;
    for (const r of roomsToDraw) {
      const key = `${r.dept}::${r.room}`;
      const roomItems = (groups[key] || []).filter(matchesFilter);
      const topItem = roomItems[0] || null;
      const topState = topItem ? getSemanticState(topItem) : null;
      const hasInUse = roomItems.some(it => it.status === 'In Use');
      const isRoomSelected = state.selectedRoom && state.selectedRoom.dept === r.dept && state.selectedRoom.room === r.room;

      const rg = el('g', {
        class: 'svg-room-hit',
        tabindex: '0',
        role: 'button',
        'aria-label': `${r.dept}, ${r.room}${roomItems.length ? `, ${roomItems.length} devices` : ', empty'}`
      }, roomLayer);

      // STRICT fill semantics:
      //  - Fault -> diagonal hatch ONLY
      //  - Other / Unspecified ("Location not set") -> dashed outline, NO fill!
      //  - Due -> NO whole-room amber fill! Room stays clean --room + 4px amber wall bar!
      const isHolding = r.kind === 'holding';
      let fill = r.kind === 'corridor-room' ? 'var(--corridor)' : 'var(--room)';
      if (isHolding) fill = 'none';
      if (topState === 'fault') fill = 'url(#hatch-fault)';

      // Room rectangle (3px thick ink walls; holding area = dashed outline, no fill)
      el('rect', {
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill,
        stroke: isHolding ? 'var(--ink-2)' : 'var(--wall)',
        'stroke-width': r.kind === 'corridor-room' ? 1.25 : (isHolding ? 1.75 : 3),
        'stroke-dasharray': isHolding ? '6 4' : null
      }, rg);

      // 4px amber indicator bar on left wall for Due rooms (replaces whole-room amber fill!)
      if (topState === 'due') {
        el('rect', {
          x: r.x + 1.5, y: r.y + 1.5, width: 4, height: Math.max(8, r.h - 3),
          fill: 'var(--st-due)', 'pointer-events': 'none'
        }, rg);
      }

      // Draw ICU bed symbol OR placeholder architectural symbol for the other 5 wards
      // A bed with ONLY a "last seen" token is NOT drawn as occupied!
      if (r.isBed) {
        drawBedSymbol(rg, r, hasInUse);
        if (r.curtainRight) {
          el('line', {
            x1: r.x + r.w, y1: r.y + 18, x2: r.x + r.w, y2: r.y + r.h - 24,
            stroke: 'var(--ink-2)', 'stroke-width': 1.5, 'stroke-dasharray': '4 4'
          }, rg);
        }
      } else {
        drawRoomFixture(rg, r, hasInUse);
      }

      // Keyboard / selection outline
      el('rect', {
        class: 'room-focus-ring',
        x: r.x + 2, y: r.y + 2, width: r.w - 4, height: r.h - 4, rx: 2,
        fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5,
        opacity: isRoomSelected && !state.selectedAssetId ? 1 : 0,
        'pointer-events': 'none'
      }, rg);

      // Doorway opening & swing arc (skip on holding areas so dashed perimeter stays pure)
      if (!isHolding) drawDoor(roomLayer, r);

      // Room label — >= 11px on screen, wrapped up to 2 lines, "Location not set" for holding areas!
      const rawLabel = isHolding
        ? (r.h <= 62 && zoomLevel === 'Floor' ? 'Not set' : 'Location not set')
        : (r.h <= 62 && r.room === 'Equipment Store'
            ? 'Store'
            : (r.h <= 68 && zoomLevel === 'Floor' && r.room === 'Reporting Room' ? 'Reporting' : r.room));
      const maxChars = zoomLevel === 'Floor' ? (r.w < 116 ? 10 : 13) : (r.w < 116 ? 13 : 18);
      const lines = wrapLabel(rawLabel, maxChars).slice(0, 2);
      const lpX = r.x + (topState === 'due' ? 10 : 8);
      const lpY = r.isBed && r.headwall === 'top' ? r.y + 30 : (r.h <= 62 ? r.y + 16 : r.y + 21);
      lines.forEach((ln, idx) => {
        txt(ln, {
          x: lpX,
          y: lpY + idx * (roomFontPx * 1.04),
          'font-size': roomFontPx,
          'font-weight': r.isBed ? 700 : 600,
          fill: isHolding ? 'var(--ink-2)' : 'var(--ink)'
        }, rg);
      });

      // Clicking a room inspects it (or its top device)
      const onRoomClick = e => {
        e.stopPropagation();
        if (roomItems.length > 0) {
          selectAsset(roomItems[0].id);
        } else {
          state.selectedAssetId = null;
          state.selectedRoom = { dept: r.dept, room: r.room };
          if (state.isMobile) state.sheetOpen = true;
          updateSheetClass();
          renderWorkbench();
          renderFloor();
        }
      };
      rg.addEventListener('click', onRoomClick);
      rg.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onRoomClick(e);
        }
      });

      // Dock fixed-size device token(s)
      if (topItem) {
        const isSel = state.selectedAssetId === topItem.id ||
          (roomItems.some(it => it.id === state.selectedAssetId) && topItem.id === roomItems[0].id);
        const selItem = roomItems.find(it => it.id === state.selectedAssetId) || topItem;
        drawToken(roomLayer, selItem, roomItems.length - 1, r, isSel, zoomLevel);
      }
    }

    // Open corridor doorways into bottom wings (desktop / all wards)
    if (!mobileOnlyDept) {
      const entryLayer = el('g', {}, svgEl);
      [215, 598, 960, 1262].forEach(ex => {
        el('line', { x1: ex - 18, y1: 508, x2: ex + 18, y2: 508, stroke: 'var(--corridor)', 'stroke-width': 5 }, entryLayer);
      });

      // 3. Architectural landmarks (Lift A, Lift B, Stairs)
      const lmLayer = el('g', { id: 'layer-landmarks' }, svgEl);
      LANDMARKS.forEach(lm => drawLandmark(lmLayer, lm));
    }

    // 4. Ward titles (plain ink labels right OUTSIDE outer walls — zero overlap!)
    const titleLayer = el('g', { id: 'layer-titles' }, svgEl);
    const wardsToTitle = mobileOnlyDept ? [WARDS[mobileOnlyDept]].filter(Boolean) : Object.values(WARDS);
    wardsToTitle.forEach(w => {
      txt(w.label, {
        x: w.x, y: w.y - 10,
        'font-size': Math.max(14, uiUnits(13, 18)), 'font-weight': 700, fill: 'var(--ink)'
      }, titleLayer);
    });

    // 5. Clear "You" marker at Nurses' Station: filled ink dot, outer ring, and "You" label!
    const youNode = NODES[state.you.node];
    if (youNode && (!mobileOnlyDept || state.you.dept === mobileOnlyDept)) {
      const yg = el('g', { 'pointer-events': 'none' }, svgEl);
      el('circle', { cx: youNode.x, cy: youNode.y, r: 12, fill: 'var(--room)', stroke: 'var(--ink)', 'stroke-width': 2.5 }, yg);
      el('circle', { cx: youNode.x, cy: youNode.y, r: 5, fill: 'var(--ink)' }, yg);
      const yLblFs = Math.max(11, uiUnits(11, 14));
      el('rect', { x: youNode.x + 15, y: youNode.y - yLblFs * 0.72, width: yLblFs * 2.55, height: yLblFs * 1.4, rx: 4, fill: 'var(--ink)' }, yg);
      txt('You', {
        x: youNode.x + 15 + yLblFs * 1.275, y: youNode.y + yLblFs * 0.34,
        'text-anchor': 'middle', 'font-size': yLblFs * 0.9, 'font-weight': 700, fill: 'var(--on-ink)'
      }, yg);
    }

    // 6. Walking route path (drawn only during Locate!)
    if (state.activeRoute && state.activeRoute.points.length > 1) {
      const rpLayer = el('g', { id: 'layer-route', 'pointer-events': 'none' }, svgEl);
      const d = state.activeRoute.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
      // Paper halo under dashed path so it pops over corridors cleanly
      el('path', {
        d, fill: 'none', stroke: 'var(--route-halo)',
        'stroke-width': 6.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
      }, rpLayer);
      // Ink dashed route
      el('path', {
        d, fill: 'none', stroke: 'var(--route-ink)',
        'stroke-width': 2.8, 'stroke-dasharray': '7 5',
        'stroke-linecap': 'round', 'stroke-linejoin': 'round',
        class: 'route-flow'
      }, rpLayer);

      // End marker dot (subtle, clear of room label!)
      const last = state.activeRoute.points[state.activeRoute.points.length - 1];
      el('circle', { cx: last.x, cy: last.y, r: 5, fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 1.5 }, rpLayer);
    }

    // Keep current viewBox applied
    svgEl.setAttribute('viewBox', `${state.vb.x.toFixed(1)} ${state.vb.y.toFixed(1)} ${state.vb.w.toFixed(1)} ${state.vb.h.toFixed(1)}`);
    $('zoom-level-label').textContent = semanticZoomLevel(state.vb);
    updateCounts();
  }

  // Select asset & open inspector
  function selectAsset(id, options = {}) {
    const eq = state.equipment.find(e => e.id === id);
    if (!eq) return;
    state.selectedAssetId = eq.id;
    state.selectedRoom = { dept: eq.dept, room: eq.room };
    state.armedRejectId = null;

    if (options.drawRoute) {
      const targetRoomObj = findRoom(eq.dept, eq.room);
      if (targetRoomObj && targetRoomObj.routeNode) {
        const res = findPath(state.you.node, targetRoomObj.routeNode);
        state.activeRoute = {
          targetId: eq.id,
          targetDept: eq.dept,
          targetRoom: eq.room,
          ...res
        };
        $('route-banner-text').textContent = `${eq.id} to ${eq.room}: ${res.meters} m, about ${res.seconds}s walk`;
        $('route-banner').hidden = false;
      }
      zoomToRoom(eq.dept, eq.room);
    } else if (options.zoom) {
      zoomToRoom(eq.dept, eq.room);
    }

    if (state.isMobile) {
      state.sheetOpen = true;
      updateSheetClass();
    }
    renderWorkbench();
    renderFloor();
  }

  function clearRoute() {
    state.activeRoute = null;
    $('route-banner').hidden = true;
    renderFloor();
  }

  function clearSelection() {
    state.selectedAssetId = null;
    state.selectedRoom = null;
    state.armedRejectId = null;
    renderWorkbench();
    renderFloor();
  }

  function updateSheetClass() {
    wbEl.classList.toggle('sheet-open', state.sheetOpen);
    $('sheet-handle-btn').setAttribute('aria-expanded', String(state.sheetOpen));
  }

  // ============================================================
  // RIGHT WORKBENCH RENDERER (Triage OR Device/Room Inspector)
  // ============================================================
  function statusBadgeHtml(st) {
    const shapeSvg = {
      ready: `<svg width="13" height="13" viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="var(--room)" stroke="var(--st-ready)" stroke-width="2"></circle><path d="M5.2 8.2l1.8 1.8 3.8-3.8" fill="none" stroke="var(--st-ready)" stroke-width="1.8" stroke-linecap="round"></path></svg>`,
      in_use: `<svg width="13" height="13" viewBox="0 0 16 16"><rect x="2" y="2" width="12" height="12" rx="3" fill="var(--st-inuse)"></rect><circle cx="8" cy="8" r="3.2" fill="none" stroke="var(--on-inuse)" stroke-width="1.4"></circle></svg>`,
      due: `<svg width="13" height="13" viewBox="0 0 16 16"><path d="M8 2L14.5 13.5H1.5Z" fill="var(--st-due)"></path><path d="M8 6.2v3.2" stroke="var(--on-due)" stroke-width="1.6" stroke-linecap="round"></path></svg>`,
      fault: `<svg width="13" height="13" viewBox="0 0 16 16"><path d="M8 1.2L14.8 8L8 14.8L1.2 8Z" fill="var(--on-fault)" opacity="0.22"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="2" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="1" fill="var(--on-fault)"></circle></svg>`
    }[st];
    return `<span class="status-badge st-${st}">${shapeSvg}<span>${stateLabel(st)}</span></span>`;
  }

  function formatCheckoutClock(hoursAgo) {
    if (hoursAgo == null) return null;
    const d = new Date(Date.now() - hoursAgo * 3600 * 1000);
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function renderTriageView() {
    const reqs = [...state.requests].sort((a, b) => (a.priority === 'Urgent' ? -1 : 1) - (b.priority === 'Urgent' ? -1 : 1));

    // Needs attention: Fault, Due, held over 24h, and Urgent requests — each with one-sentence reason + Locate
    const deviceAlerts = state.equipment
      .map(eq => ({ eq, st: getSemanticState(eq) }))
      .filter(x => x.st === 'fault' || x.st === 'due' || (x.eq.status === 'In Use' && x.eq.hoursAgo >= STALE_CHECKOUT_HOURS))
      .sort((a, b) => {
        const diff = statePriority(b.st) - statePriority(a.st);
        if (diff !== 0) return diff;
        return (b.eq.hoursAgo || 0) - (a.eq.hoursAgo || 0);
      })
      .map(({ eq, st }) => {
        const roomLabel = eq.room === 'Other / Unspecified' ? 'location not set' : eq.room;
        let reason = '';
        if (st === 'fault') {
          reason = `Marked out of order in ${eq.dept} (${roomLabel}) and cannot be checked out.`;
        } else if (eq.status === 'In Use' && eq.hoursAgo >= STALE_CHECKOUT_HOURS) {
          reason = `Held in ${eq.dept}, ${roomLabel} for ${formatTimer(eq.hoursAgo)}, past the 24-hour mark.`;
        } else if (eq.condition === 'Needs Maintenance') {
          reason = `Marked needs maintenance in ${eq.dept} (${roomLabel}).`;
        } else {
          reason = `Needs review in ${eq.dept}, ${roomLabel}.`;
        }
        return {
          kind: 'device',
          eqId: eq.id,
          title: eq.name,
          subId: eq.id,
          badgeHtml: `<span class="status-badge st-${st}">${stateLabel(st)}</span>`,
          reason
        };
      });

    const urgentReqAlerts = reqs
      .filter(r => r.priority === 'Urgent')
      .map(r => {
        const eq = state.equipment.find(e => e.id === r.equipmentId);
        return {
          kind: 'request',
          eqId: r.equipmentId,
          title: eq ? eq.name : r.equipmentId,
          subId: r.equipmentId,
          badgeHtml: `<span class="priority-tag priority-urgent"><svg width="11" height="11"><use href="#i-flag"></use></svg><span>Urgent</span></span>`,
          reason: `Requested ${r.createdAgo} by ${r.requestedBy} for ${r.dept}: ${r.note}.`
        };
      });

    const attentionItems = [...deviceAlerts, ...urgentReqAlerts];

    const attentionHtml = attentionItems.length
      ? attentionItems.map(item => `
        <div class="attn-row">
          <div class="attn-top">
            <div class="attn-head-left">
              <span class="attn-title">${esc(item.title)}</span>
              <span class="mono-sm attn-id">${esc(item.subId)}</span>
            </div>
            ${item.badgeHtml}
          </div>
          <div class="attn-bottom">
            <p class="attn-reason">${esc(item.reason)}</p>
            <button type="button" class="req-btn-locate attn-locate" data-action="locate" data-eq="${esc(item.eqId)}">Locate</button>
          </div>
        </div>
      `).join('')
      : `<div class="req-meta" style="padding:12px 0">Nothing needs attention right now. Select a ward below to inspect equipment.</div>`;

    const reqHtml = reqs.length
      ? reqs.map(r => {
          const eq = state.equipment.find(e => e.id === r.equipmentId);
          const isArmed = state.armedRejectId === r.id;
          const isUrgent = r.priority === 'Urgent';
          const tagHtml = isUrgent
            ? `<span class="priority-tag priority-urgent"><svg width="11" height="11"><use href="#i-flag"></use></svg><span>Urgent</span></span>`
            : `<span class="priority-tag priority-normal">Normal</span>`;
          return `
            <div class="req-row" data-req-id="${esc(r.id)}">
              <div class="req-top">
                <div>
                  <div class="req-title">${eq ? esc(eq.name) : esc(r.equipmentId)}</div>
                  <div class="req-meta"><span class="mono">${esc(r.equipmentId)}</span>, ${esc(r.requestedBy)}, ${esc(r.createdAgo)}</div>
                  <div class="req-meta">${esc(r.dept)}: ${esc(r.note)}</div>
                </div>
                ${tagHtml}
              </div>
              <div class="req-actions">
                <button type="button" class="req-btn req-btn-approve" data-action="approve" data-req="${esc(r.id)}">Approve</button>
                <button type="button" class="req-btn req-btn-reject ${isArmed ? 'armed' : ''}" data-action="reject" data-req="${esc(r.id)}">${isArmed ? 'Tap again to confirm' : 'Reject'}</button>
                <button type="button" class="req-btn-locate" data-action="locate" data-eq="${esc(r.equipmentId)}">Locate</button>
              </div>
            </div>
          `;
        }).join('')
      : `<div class="req-meta" style="padding:12px 0">No pending requests. New ones appear here, or check Ready by ward below.</div>`;

    const wardRowsHtml = DEPARTMENTS.map(dept => {
      const items = state.equipment.filter(e => e.dept === dept);
      const total = items.length || 1;
      const c = { ready: 0, in_use: 0, due: 0, fault: 0 };
      items.forEach(e => c[getSemanticState(e)]++);
      return `
        <button type="button" class="ward-row" data-action="wing" data-wing="${esc(dept)}">
          <span class="ward-row-name">${esc(dept)}</span>
          <span class="ward-row-counts">${c.ready} of ${items.length} ready</span>
          <span class="ward-bar" aria-hidden="true">
            <span class="ward-bar-seg-ready" style="width:${(c.ready / total) * 100}%"></span>
            <span class="ward-bar-seg-inuse" style="width:${(c.in_use / total) * 100}%"></span>
            <span class="ward-bar-seg-due" style="width:${(c.due / total) * 100}%"></span>
            <span class="ward-bar-seg-fault" style="width:${(c.fault / total) * 100}%"></span>
          </span>
        </button>
      `;
    }).join('');

    wbScrollEl.innerHTML = `
      <div class="wb-section">
        <div class="wb-heading-row">
          <h2 class="wb-heading">Needs attention</h2>
          <span class="wb-subcount">${attentionItems.length} items</span>
        </div>
        <div class="triage-list">${attentionHtml}</div>
      </div>

      <div class="wb-section">
        <div class="wb-heading-row">
          <h2 class="wb-heading">Pending requests</h2>
          <span class="wb-subcount">${reqs.length} waiting</span>
        </div>
        <div class="triage-list">${reqHtml}</div>
      </div>

      <div class="wb-section">
        <div class="wb-heading-row">
          <h2 class="wb-heading">Ready by ward</h2>
          <span class="wb-subcount">${state.equipment.length} total</span>
        </div>
        <div class="triage-list">${wardRowsHtml}</div>
      </div>
    `;

    // Wire actions
    wbScrollEl.querySelectorAll('[data-action="approve"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.req;
        const r = state.requests.find(x => x.id === id);
        state.requests = state.requests.filter(x => x.id !== id);
        state.armedRejectId = null;
        showToast(`Approved ${r ? r.equipmentId : id} request`);
        renderWorkbench();
        updateCounts();
      });
    });

    wbScrollEl.querySelectorAll('[data-action="reject"]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.req;
        if (state.armedRejectId === id) {
          state.requests = state.requests.filter(x => x.id !== id);
          state.armedRejectId = null;
          showToast('Request rejected');
        } else {
          state.armedRejectId = id;
        }
        renderWorkbench();
        updateCounts();
      });
    });

    wbScrollEl.querySelectorAll('[data-action="locate"]').forEach(btn => {
      btn.addEventListener('click', () => selectAsset(btn.dataset.eq, { drawRoute: true }));
    });

    wbScrollEl.querySelectorAll('[data-action="inspect"]').forEach(btn => {
      btn.addEventListener('click', () => selectAsset(btn.dataset.eq, { zoom: true }));
    });

    wbScrollEl.querySelectorAll('[data-action="wing"]').forEach(btn => {
      btn.addEventListener('click', () => zoomToWing(btn.dataset.wing));
    });
  }

  function renderInspectorView() {
    if (!state.selectedAssetId && state.selectedRoom) {
      const { dept, room } = state.selectedRoom;
      const items = state.equipment.filter(e => e.dept === dept && e.room === room);
      wbScrollEl.innerHTML = `
        <button type="button" class="insp-back" id="btn-insp-back">
          <svg width="16" height="16"><use href="#i-back"></use></svg>
          <span>Back to triage</span>
        </button>
        <div class="insp-header">
          <div>
            <div class="insp-id">${esc(dept)}</div>
            <h2 class="insp-name">${esc(room)}</h2>
            <div class="insp-location">${items.length ? `${items.length} assigned` : 'No equipment currently at this room'}</div>
          </div>
        </div>
        <div class="insp-actions">
          <button type="button" class="btn-secondary" id="btn-route-room">Show walking path here</button>
        </div>
      `;
      $('btn-insp-back').addEventListener('click', clearSelection);
      $('btn-route-room').addEventListener('click', () => {
        const ro = findRoom(dept, room);
        if (!ro) return;
        const res = findPath(state.you.node, ro.routeNode);
        state.activeRoute = { targetId: null, targetDept: dept, targetRoom: room, ...res };
        $('route-banner-text').textContent = `Walk to ${room}: ${res.meters} m, about ${res.seconds}s`;
        $('route-banner').hidden = false;
        renderFloor();
      });
      return;
    }

    const eq = state.equipment.find(e => e.id === state.selectedAssetId);
    if (!eq) {
      renderTriageView();
      return;
    }

    const st = getSemanticState(eq);
    const roomObj = findRoom(eq.dept, eq.room);
    const pathInfo = roomObj ? findPath(state.you.node, roomObj.routeNode) : { meters: 0, seconds: 0 };
    const colocated = state.equipment.filter(e => e.dept === eq.dept && e.room === eq.room);

    const checkoutClock = formatCheckoutClock(eq.hoursAgo);
    const locationSourceLine = eq.room === 'Other / Unspecified'
      ? 'Room not set at last check-out'
      : (eq.status === 'In Use'
          ? `Room chosen at check-out${checkoutClock ? `, ${checkoutClock}` : ''}`
          : (eq.locationKind === 'last_seen'
              ? `Room chosen at last check-out, ${esc(eq.lastSeenAt || 'earlier')}`
              : 'In department store'));
    const lastSeenTag = `<span class="insp-source-line">${locationSourceLine}</span>`;

    const agePct = eq.hoursAgo != null ? Math.min(100, Math.round((eq.hoursAgo / STALE_CHECKOUT_HOURS) * 100)) : 0;
    const ageColor = eq.hoursAgo >= 24 ? 'var(--st-fault)' : (eq.hoursAgo >= 12 ? 'var(--st-due)' : 'var(--st-inuse)');
    const ageBlock = eq.status === 'In Use' ? `
      <div class="age-wrap">
        <div class="age-head">
          <span>Hold duration (24h review mark)</span>
          <span class="mono" style="font-weight:700">${formatTimer(eq.hoursAgo)}</span>
        </div>
        <div class="age-track"><div class="age-fill" style="width:${agePct}%;background:${ageColor}"></div></div>
      </div>
    ` : '';

    const colocatedHtml = colocated.length > 1 ? `
      <div class="wb-section" style="margin-top:14px">
        <div class="wb-heading-row">
          <h3 class="wb-heading">Also at ${esc(eq.room)}</h3>
          <span class="wb-subcount">${colocated.length} total</span>
        </div>
        <div class="colocated-list">
          ${colocated.map(it => {
            const ist = getSemanticState(it);
            return `
              <button type="button" class="colocated-btn ${it.id === eq.id ? 'current' : ''}" data-pick-eq="${esc(it.id)}">
                <div>
                  <div class="alert-title">${esc(it.name)}</div>
                  <div class="mono-sm">${esc(it.id)}</div>
                </div>
                <span class="status-badge st-${ist}" style="height:24px;padding:0 7px;font-size:11.5px">${stateLabel(ist)}</span>
              </button>
            `;
          }).join('')}
        </div>
      </div>
    ` : '';

    wbScrollEl.innerHTML = `
      <button type="button" class="insp-back" id="btn-insp-back">
        <svg width="16" height="16"><use href="#i-back"></use></svg>
        <span>Back to triage</span>
      </button>

      <div class="insp-header">
        <div>
          <div class="insp-id">${esc(eq.id)}</div>
          <h2 class="insp-name">${esc(eq.name)}</h2>
          <div class="insp-location">${esc(eq.dept)}, ${esc(eq.room)}</div>
          ${lastSeenTag}
        </div>
        ${statusBadgeHtml(st)}
      </div>

      <div class="insp-facts">
        <div>
          <div class="fact-label">Held by</div>
          <div class="fact-value">${eq.heldBy ? esc(eq.heldBy) : 'Unassigned'}</div>
        </div>
        <div>
          <div class="fact-label">Walk from you</div>
          <div class="fact-value mono">${pathInfo.meters} m, ${pathInfo.seconds}s</div>
        </div>
        <div>
          <div class="fact-label">Condition</div>
          <div class="fact-value">${esc(eq.condition)}</div>
        </div>
        <div>
          <div class="fact-label">Last room</div>
          <div class="fact-value">${esc(eq.lastSeenRoom || eq.room)}</div>
        </div>
      </div>

      ${ageBlock}

      <div class="cond-group">
        <div class="fact-label">Set condition (Manager)</div>
        <div class="cond-options">
          ${['Usable', 'Needs Maintenance', 'Out of Order'].map(c => `
            <button type="button" class="cond-btn ${eq.condition === c ? 'active' : ''}" data-set-cond="${esc(c)}">${esc(c)}</button>
          `).join('')}
        </div>
      </div>

      <div class="insp-actions">
        <button type="button" class="btn-primary" id="btn-open-picker">${eq.status === 'In Use' ? 'Move room' : 'Check out'}</button>
        <div class="insp-actions-row">
          <button type="button" class="btn-secondary" id="btn-draw-route">Show path</button>
          ${eq.status === 'In Use'
            ? `<button type="button" class="btn-secondary" id="btn-release-eq">Release equipment</button>`
            : `<button type="button" class="btn-secondary" id="btn-set-you">Set as You</button>`}
        </div>
      </div>

      ${colocatedHtml}
    `;

    $('btn-insp-back').addEventListener('click', clearSelection);
    $('btn-open-picker').addEventListener('click', () => openRoomPicker(eq.id));
    $('btn-draw-route').addEventListener('click', () => selectAsset(eq.id, { drawRoute: true }));

    const relBtn = $('btn-release-eq');
    if (relBtn) {
      relBtn.addEventListener('click', () => {
        eq.status = 'Available';
        eq.heldBy = null;
        eq.hoursAgo = null;
        eq.lastSeenRoom = eq.room;
        eq.locationKind = 'last_seen';
        eq.lastSeenAt = 'just now';
        showToast(`${eq.id} released, marked last seen at ${eq.room}`);
        renderWorkbench();
        renderFloor();
      });
    }

    const youBtn = $('btn-set-you');
    if (youBtn) {
      youBtn.addEventListener('click', () => {
        const ro = findRoom(eq.dept, eq.room);
        if (ro && ro.routeNode) {
          state.you = { dept: eq.dept, room: eq.room, node: ro.routeNode };
          $('you-location-label').textContent = `${eq.dept}, ${eq.room}`;
          $('locate-origin-label').textContent = `${eq.dept}, ${eq.room}`;
          showToast(`Origin updated to ${eq.dept}, ${eq.room}`);
          renderWorkbench();
          renderFloor();
        }
      });
    }

    wbScrollEl.querySelectorAll('[data-set-cond]').forEach(btn => {
      btn.addEventListener('click', () => {
        eq.condition = btn.dataset.setCond;
        showToast(`${eq.id} condition set to ${eq.condition}`);
        renderWorkbench();
        renderFloor();
      });
    });

    wbScrollEl.querySelectorAll('[data-pick-eq]').forEach(btn => {
      btn.addEventListener('click', () => selectAsset(btn.dataset.pickEq));
    });
  }

  function renderWorkbench() {
    if (state.selectedAssetId || state.selectedRoom) {
      renderInspectorView();
    } else {
      renderTriageView();
    }
    updateCounts();
  }

  // ============================================================
  // INTERACTION 2: CTRL+K LOCATE MODAL
  // ============================================================
  function openLocateModal() {
    $('locate-modal').hidden = false;
    const inp = $('locate-input');
    inp.value = '';
    state.locateActiveIndex = 0;
    renderLocateResults('');
    setTimeout(() => inp.focus(), 20);
  }

  function closeLocateModal() {
    $('locate-modal').hidden = true;
  }

  function renderLocateResults(query) {
    const q = query.trim().toLowerCase();
    const matches = state.equipment.filter(eq => {
      if (!q) return true;
      return eq.id.toLowerCase().includes(q)
        || eq.name.toLowerCase().includes(q)
        || eq.room.toLowerCase().includes(q)
        || eq.dept.toLowerCase().includes(q)
        || (eq.heldBy && eq.heldBy.toLowerCase().includes(q));
    }).slice(0, 12);

    state.locateItems = matches;
    if (state.locateActiveIndex >= matches.length) state.locateActiveIndex = 0;

    const listEl = $('locate-results');
    if (!matches.length) {
      listEl.innerHTML = `<div class="locate-empty">No equipment, room, or person matches "${esc(query)}".</div>`;
      return;
    }

    listEl.innerHTML = matches.map((eq, idx) => {
      const st = getSemanticState(eq);
      const ro = findRoom(eq.dept, eq.room);
      const path = ro ? findPath(state.you.node, ro.routeNode) : { meters: 0, seconds: 0 };
      return `
        <button type="button" class="locate-row ${idx === state.locateActiveIndex ? 'active' : ''}" role="option" aria-selected="${idx === state.locateActiveIndex}" data-loc-eq="${esc(eq.id)}">
          <div>
            <div class="alert-title"><span class="mono">${esc(eq.id)}</span> ${esc(eq.name)}</div>
            <div class="alert-meta">${esc(eq.dept)}, ${esc(eq.room)}${eq.heldBy ? `, ${esc(eq.heldBy)}` : ''}</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            <span class="status-badge st-${st}" style="height:22px;padding:0 7px;font-size:11.5px">${stateLabel(st)}</span>
            <div class="mono-sm" style="margin-top:2px">${path.meters} m</div>
          </div>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('[data-loc-eq]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeLocateModal();
        selectAsset(btn.dataset.locEq, { drawRoute: true });
      });
    });
  }

  // ============================================================
  // INTERACTION 3: TAP-THE-BED ROOM PICKER MINI-PLAN
  // ============================================================
  function openRoomPicker(assetId) {
    const eq = state.equipment.find(e => e.id === assetId);
    if (!eq) return;
    state.pickerAssetId = eq.id;
    state.pickerChoice = eq.room;
    $('picker-title').textContent = `Assign ${eq.id} ${eq.name}`;
    $('picker-subtitle').textContent = `${eq.dept} mini-plan: tap a bed or room`;
    $('picker-modal').hidden = false;
    renderPickerRecents(eq.dept);
    renderPickerSvg();
    updatePickerFooter();
  }

  function closeRoomPicker() {
    $('picker-modal').hidden = true;
    state.pickerAssetId = null;
    state.pickerChoice = null;
  }

  function renderPickerRecents(dept) {
    const recents = state.recentRooms[dept] || [];
    const elWrap = $('picker-recents');
    elWrap.innerHTML = `<span class="recent-label">Recent</span>` +
      recents.map(rn => `
        <button type="button" class="recent-chip ${state.pickerChoice === rn ? 'selected' : ''}" data-recent-room="${esc(rn)}">${esc(rn)}</button>
      `).join('');
    elWrap.querySelectorAll('[data-recent-room]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.pickerChoice = btn.dataset.recentRoom;
        renderPickerRecents(dept);
        renderPickerSvg();
        updatePickerFooter();
      });
    });
  }

  function renderPickerSvg() {
    const eq = state.equipment.find(e => e.id === state.pickerAssetId);
    if (!eq) return;
    const svg = $('picker-svg');
    svg.innerHTML = '';
    const wb = WARDS[eq.dept];
    if (!wb) return;
    svg.setAttribute('viewBox', `${wb.x - 10} ${wb.y - 12} ${wb.w + 20} ${wb.h + 24}`);

    // Background floorplate
    el('rect', { x: wb.x, y: wb.y, width: wb.w, height: wb.h, fill: 'var(--corridor)' }, svg);

    const wardRooms = ROOMS.filter(r => r.dept === eq.dept);
    for (const r of wardRooms) {
      const occ = state.equipment.filter(e => e.dept === r.dept && e.room === r.room && e.id !== eq.id && e.status === 'In Use');
      const isSelected = state.pickerChoice === r.room;
      const isHold = r.kind === 'holding';
      const rg = el('g', {
        class: 'svg-room-hit',
        tabindex: '0',
        role: 'button',
        'aria-label': `${r.room}${occ.length ? `, ${occ.length} in use` : ', open'}`
      }, svg);

      el('rect', {
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill: occ.length ? 'var(--corridor)' : 'var(--room)',
        stroke: isSelected ? 'var(--ink)' : (isHold ? 'var(--ink-2)' : 'var(--wall)'),
        'stroke-width': isSelected ? 4 : 2.5,
        'stroke-dasharray': isHold ? '6 4' : null,
        opacity: occ.length && !isSelected ? 0.62 : 1
      }, rg);

      if (r.isBed) drawBedSymbol(rg, r, occ.length > 0);
      else drawRoomFixture(rg, r, occ.length > 0);
      if (!isHold) drawDoor(svg, r);

      const rawLabel = isHold ? 'Location not set' : r.room;
      const maxChars = r.w < 112 ? 12 : (r.w < 140 ? 15 : 19);
      wrapLabel(rawLabel, maxChars).forEach((ln, i) => {
        txt(ln, {
          x: r.labelPos.x, y: r.labelPos.y + i * 13,
          'font-size': 11, 'font-weight': 700,
          fill: occ.length && !isSelected ? 'var(--ink-2)' : 'var(--ink)'
        }, rg);
      });

      // Occupancy / Open label positioned clear of bed headwall & doorway!
      const note = isSelected ? 'Selected' : (occ.length ? `${occ.length} in use` : (isHold ? 'Holding' : 'Open'));
      const noteY = r.isBed
        ? (r.headwall === 'bottom' ? r.y + 42 : r.y + r.h - 28)
        : (r.kind === 'holding' ? r.y + r.h - 16 : r.y + r.h - 18);
      txt(note, {
        x: r.x + r.w / 2, y: noteY,
        'text-anchor': 'middle',
        'font-size': 11, 'font-weight': isSelected ? 700 : 600,
        fill: isSelected ? 'var(--ink)' : 'var(--ink-2)'
      }, rg);

      const pick = () => {
        state.pickerChoice = r.room;
        renderPickerRecents(eq.dept);
        renderPickerSvg();
        updatePickerFooter();
      };
      rg.addEventListener('click', pick);
      rg.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pick();
        }
      });
    }
  }

  function updatePickerFooter() {
    $('picker-selection').textContent = state.pickerChoice ? `Selected: ${state.pickerChoice}` : 'No room selected yet';
    $('btn-confirm-picker').disabled = !state.pickerChoice;
  }

  function confirmRoomPicker() {
    const eq = state.equipment.find(e => e.id === state.pickerAssetId);
    if (!eq || !state.pickerChoice) return;
    eq.room = state.pickerChoice;
    eq.lastSeenRoom = state.pickerChoice;
    eq.status = 'In Use';
    eq.heldBy = 'dr.rao';
    if (eq.hoursAgo == null) eq.hoursAgo = 0.02;
    eq.locationKind = state.pickerChoice === 'Other / Unspecified' ? 'holding' : 'checked_out';

    // Update "You" proxy to last scanned/assigned room
    const ro = findRoom(eq.dept, eq.room);
    if (ro && ro.routeNode) {
      state.you = { dept: eq.dept, room: eq.room, node: ro.routeNode };
      $('you-location-label').textContent = `${eq.dept}, ${eq.room}`;
      $('locate-origin-label').textContent = `${eq.dept}, ${eq.room}`;
    }

    // Track recents
    const list = state.recentRooms[eq.dept] || [];
    state.recentRooms[eq.dept] = [eq.room, ...list.filter(x => x !== eq.room)].slice(0, 4);

    closeRoomPicker();
    showToast(`${eq.id} checked out to ${eq.room}`);
    selectAsset(eq.id, { zoom: true });
  }

  // ============================================================
  // PAN & WHEEL ZOOM ON FLOOR SVG
  // ============================================================
  let panState = null;
  viewportEl.addEventListener('pointerdown', e => {
    if (e.target.closest('.svg-token') || e.target.closest('.zoom-controls') || e.target.closest('.route-banner')) return;
    panState = { x: e.clientX, y: e.clientY, vb: { ...state.vb }, moved: false };
    viewportEl.classList.add('is-panning');
  });

  window.addEventListener('pointermove', e => {
    if (!panState) return;
    const dx = e.clientX - panState.x;
    const dy = e.clientY - panState.y;
    if (Math.hypot(dx, dy) > 4) panState.moved = true;
    const rect = viewportEl.getBoundingClientRect();
    const scaleX = state.vb.w / (rect.width || 1);
    const scaleY = state.vb.h / (rect.height || 1);
    setViewBoxImmediate({
      ...state.vb,
      x: panState.vb.x - dx * scaleX,
      y: panState.vb.y - dy * scaleY
    });
  });

  window.addEventListener('pointerup', () => {
    if (!panState) return;
    panState = null;
    viewportEl.classList.remove('is-panning');
  });

  viewportEl.addEventListener('wheel', e => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 1.14 : 0.87;
    zoomByFactor(factor);
  }, { passive: false });

  // ============================================================
  // WIRE EVENTS & INIT
  // ============================================================
  document.querySelectorAll('.wing-chip').forEach(btn => {
    btn.addEventListener('click', () => zoomToWing(btn.dataset.wing));
  });

  document.querySelectorAll('.legend-item').forEach(btn => {
    btn.addEventListener('click', () => {
      state.statusFilter = btn.dataset.filter;
      document.querySelectorAll('.legend-item').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
      renderFloor();
    });
  });

  $('btn-zoom-in').addEventListener('click', () => zoomByFactor(0.75));
  $('btn-zoom-out').addEventListener('click', () => zoomByFactor(1.32));
  $('btn-zoom-fit').addEventListener('click', () => zoomToWing('ALL'));
  $('btn-clear-route').addEventListener('click', clearRoute);

  $('btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('dock-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  $('btn-open-locate').addEventListener('click', openLocateModal);
  $('dock-search').addEventListener('click', openLocateModal);
  $('btn-close-locate').addEventListener('click', closeLocateModal);
  $('locate-modal').addEventListener('click', e => {
    if (e.target === $('locate-modal')) closeLocateModal();
  });

  $('locate-input').addEventListener('input', e => {
    state.locateActiveIndex = 0;
    renderLocateResults(e.target.value);
  });

  $('locate-input').addEventListener('keydown', e => {
    const items = state.locateItems;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      state.locateActiveIndex = Math.min(items.length - 1, state.locateActiveIndex + 1);
      renderLocateResults(e.target.value);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      state.locateActiveIndex = Math.max(0, state.locateActiveIndex - 1);
      renderLocateResults(e.target.value);
    } else if (e.key === 'Enter' && items[state.locateActiveIndex]) {
      e.preventDefault();
      const targetId = items[state.locateActiveIndex].id;
      closeLocateModal();
      selectAsset(targetId, { drawRoute: true });
    }
  });

  $('btn-close-picker').addEventListener('click', closeRoomPicker);
  $('btn-cancel-picker').addEventListener('click', closeRoomPicker);
  $('btn-confirm-picker').addEventListener('click', confirmRoomPicker);
  $('picker-modal').addEventListener('click', e => {
    if (e.target === $('picker-modal')) closeRoomPicker();
  });

  // Global keyboard shortcuts
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openLocateModal();
    } else if (e.key === 'Escape') {
      if (!$('locate-modal').hidden) closeLocateModal();
      else if (!$('picker-modal').hidden) closeRoomPicker();
    }
  });

  // Header & Dock actions (standalone single-screen prototype stubs clearly explained)
  document.querySelectorAll('[data-stub]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
    });
  });

  $('btn-bell').addEventListener('click', () => {
    clearSelection();
    if (state.isMobile) { state.sheetOpen = true; updateSheetClass(); }
  });

  $('dock-requests').addEventListener('click', () => {
    clearSelection();
    state.sheetOpen = true;
    updateSheetClass();
  });
  $('dock-map').addEventListener('click', () => {
    state.sheetOpen = false;
    updateSheetClass();
  });

  $('btn-scan-qr').addEventListener('click', openLocateModal);
  $('dock-scan-qr').addEventListener('click', openLocateModal);

  $('sheet-handle-btn').addEventListener('click', () => {
    state.sheetOpen = !state.sheetOpen;
    updateSheetClass();
    updateCounts();
  });

  window.addEventListener('resize', () => {
    const mobile = window.innerWidth <= 780;
    if (mobile !== state.isMobile) {
      state.isMobile = mobile;
      if (mobile) {
        zoomToWing(state.activeWing === 'ALL' ? 'ICU' : state.activeWing);
      } else {
        state.sheetOpen = false;
        updateSheetClass();
        zoomToWing('ALL');
      }
    }
  });

  // Boot: on mobile default to single-ward view (ICU hero ward); on desktop show full campus floor
  document.documentElement.setAttribute('data-theme', state.theme);
  const startIcon = state.theme === 'dark' ? '#i-sun' : '#i-moon';
  $('theme-icon').querySelector('use').setAttribute('href', startIcon);
  $('dock-theme-icon').querySelector('use').setAttribute('href', startIcon);

  renderWorkbench();
  if (state.isMobile) {
    state.activeWing = 'ICU';
    syncWingChipUI();
    const wb = WARDS['ICU'];
    setViewBoxImmediate(fitBoxToAspect({ x: wb.x - 4, y: wb.y - 26, w: wb.w + 8, h: wb.h + 110 }, 12));
  } else {
    setViewBoxImmediate(FULL_VB);
  }
  renderFloor();

  // Expose tiny verification hook for automated visual checks
  window.WARD_PLAN = {
    applyTheme,
    zoomToWing,
    selectAsset,
    openLocateModal,
    openRoomPicker,
    clearRoute,
    clearSelection,
    getState: () => state
  };
})();
