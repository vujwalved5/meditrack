/* ============================================================
   MediTrack — Request Queue Engine ("Linoleum and Ink")
   Reuses WARD_DATA + WARD_BLUEPRINT.findPath for corridor routes.
   IMPORTANT DATA GAP NOTE:
     Real requests have no origin or destination room today.
     Sample origin/destination snapshots are explicitly flagged
     `isSampleRoute: true`. Requests without a destination render
     ONLY the device's current room + "Destination not set on this request".
   ============================================================ */

(function () {
  const { EQUIPMENT } = window.WARD_DATA;
  const { WARDS, CORRIDORS, LANDMARKS, ROOMS, findPath, findRoom } = window.WARD_BLUEPRINT;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const params = new URLSearchParams(window.location.search);

  const USERS = {
    'dr.rao': { username: 'dr.rao', name: 'Dr. Rao', role: 'Manager', initials: 'DR' },
    'dr.anand': { username: 'dr.anand', name: 'dr.anand', role: 'Senior Doctor', initials: 'DA' },
    'nurse.priya': { username: 'nurse.priya', name: 'nurse.priya', role: 'Staff', initials: 'NP' }
  };

  const REJECT_REASONS = [
    'Device needed here',
    'Already returned',
    'Duplicate request',
    'Wrong device'
  ];

  // Sample requests based on real INITIAL_REQUESTS IDs from data.js
  // Explicitly flagged with isSampleRoute when origin/destination are added for prototype demonstration!
  const SEED_REQUESTS = [
    {
      id: 'REQ-104',
      equipmentId: 'MT-ICU-003',
      requestedBy: 'dr.rajeev',
      dept: 'Emergency',
      priority: 'Urgent',
      status: 'Pending',
      createdAgo: '4m ago',
      note: 'Trauma intake needs ventilator support',
      originDept: 'ICU', originRoom: 'Bed 4',
      destinationDept: 'Emergency', destinationRoom: 'Trauma Room',
      isSampleRoute: true
    },
    {
      id: 'REQ-103',
      equipmentId: 'MT-MW-006',
      requestedBy: 'nurse.deepa',
      dept: 'Maternity Ward',
      priority: 'Urgent',
      status: 'Pending',
      createdAgo: '18m ago',
      note: 'Confirming status after 12h hold',
      originDept: 'Maternity Ward', originRoom: 'Delivery Room 1',
      destinationDept: null, destinationRoom: null,
      isSampleRoute: false // intentionally missing destination (matches real schema today)
    },
    {
      id: 'REQ-102',
      equipmentId: 'MT-OT-007',
      requestedBy: 'dr.anand',
      dept: 'Operation Theatre',
      priority: 'Normal',
      status: 'Pending',
      createdAgo: '32m ago',
      note: 'Scheduled case in Theatre 3',
      originDept: 'Operation Theatre', originRoom: 'Recovery Room',
      destinationDept: 'Operation Theatre', destinationRoom: 'Theatre 3',
      isSampleRoute: true
    },
    {
      id: 'REQ-101',
      equipmentId: 'MT-GW-006',
      requestedBy: 'nurse.sunita',
      dept: 'General Ward',
      priority: 'Normal',
      status: 'Pending',
      createdAgo: '1h ago',
      note: '48h check-in review requested',
      originDept: 'General Ward', originRoom: 'Room 101',
      destinationDept: 'General Ward', destinationRoom: 'Room 104',
      isSampleRoute: true
    },
    {
      id: 'REQ-099',
      equipmentId: 'MT-ICU-002',
      requestedBy: 'nurse.priya',
      dept: 'ICU',
      priority: 'Normal',
      status: 'Approved',
      createdAgo: '3h ago',
      decidedBy: 'Dr. Rao',
      decidedAgo: '2h ago',
      note: 'Moved for infusion setup',
      originDept: 'ICU', originRoom: 'Equipment Store',
      destinationDept: 'ICU', destinationRoom: 'Bed 2',
      isSampleRoute: true
    },
    {
      id: 'REQ-098',
      equipmentId: 'MT-EM-003',
      requestedBy: 'dr.rajeev',
      dept: 'Emergency',
      priority: 'Urgent',
      status: 'Rejected',
      createdAgo: '5h ago',
      decidedBy: 'Dr. Rao',
      decidedAgo: '4h ago',
      rejectReason: 'Device needed here',
      note: 'Requested for Triage backup',
      originDept: 'Emergency', originRoom: 'Triage',
      destinationDept: null, destinationRoom: null,
      isSampleRoute: false
    }
  ];

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    user: USERS[params.get('user')] || USERS['dr.rao'],
    tab: ['Pending', 'Approved', 'Rejected'].includes(params.get('tab')) ? params.get('tab') : 'Pending',
    requests: params.get('empty') === '1'
      ? SEED_REQUESTS.filter(r => r.status !== 'Pending')
      : SEED_REQUESTS.map(r => ({ ...r })),
    selectedId: params.get('req') || 'REQ-104',
    armedRejectId: null,
    armedReason: null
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
    const t = $('rq-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('rq-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    $('rq-menu-theme').textContent = state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
    renderPreviewInto($('rq-preview-panel'));
    if (!$('rq-sheet-backdrop').hidden) renderPreviewInto($('rq-sheet-body'));
  }

  function eqFor(id) {
    return EQUIPMENT.find(e => e.id === id) || { id, name: id, dept: 'ICU', room: 'Bed 4' };
  }

  function formatWalkTime(meters, seconds) {
    if (seconds >= 55) {
      const mins = Math.max(1, Math.round(seconds / 60));
      return `${meters} m, ${mins} min`;
    }
    return `${meters} m, ${seconds}s`;
  }

  // Shorten final path segment safely so the arrowhead ALWAYS preserves direction and stops short of the destination pin
  function shortenPointsEnd(points, shrinkPx) {
    if (points.length < 2) return points;
    const out = points.map(p => ({ ...p }));
    const a = out[out.length - 2];
    const b = out[out.length - 1];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const safeShrink = Math.min(shrinkPx, Math.max(4, len * 0.42));
    if (len > safeShrink) {
      const ratio = (len - safeShrink) / len;
      out[out.length - 1] = { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
    }
    return out;
  }

  // Build architectural SVG route crop (fixes arrowhead gap, start dot clear of labels, label pills off route!)
  function buildRouteSvg(req) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('role', 'img');

    const eq = eqFor(req.equipmentId);
    const originDept = req.originDept || eq.dept;
    const originRoomName = req.originRoom || eq.room;
    const originObj = findRoom(originDept, originRoomName);
    const hasDest = Boolean(req.destinationDept && req.destinationRoom);
    const destObj = hasDest ? findRoom(req.destinationDept, req.destinationRoom) : null;

    // Compute tight architectural crop bounding box covering start (and dest if present)
    let box;
    if (originObj && destObj) {
      const minX = Math.min(originObj.x, destObj.x, WARDS[originDept].x, WARDS[destObj.dept].x);
      const minY = Math.min(originObj.y, destObj.y, WARDS[originDept].y, WARDS[destObj.dept].y);
      const maxX = Math.max(originObj.x + originObj.w, destObj.x + destObj.w, WARDS[originDept].x + WARDS[originDept].w, WARDS[destObj.dept].x + WARDS[destObj.dept].w);
      const maxY = Math.max(originObj.y + originObj.h, destObj.y + destObj.h, WARDS[originDept].y + WARDS[originDept].h, WARDS[destObj.dept].y + WARDS[destObj.dept].h);
      box = { x: minX - 24, y: minY - 28, w: maxX - minX + 48, h: maxY - minY + 56 };
    } else if (originObj && WARDS[originDept]) {
      const w = WARDS[originDept];
      // Ensure crop aspect stays comfortable on tall narrow wards (e.g. Maternity Ward)
      const minW = Math.max(w.w + 40, (w.h + 48) * 1.15);
      const cx = w.x + w.w / 2;
      box = { x: cx - minW / 2, y: w.y - 24, w: minW, h: w.h + 48 };
    } else {
      box = { x: 0, y: 0, w: 720, h: 460 };
    }

    svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
    svg.setAttribute('aria-label', destObj ? `Route from ${originRoomName} to ${req.destinationRoom}` : `Current location: ${originRoomName}`);

    // Arrowhead marker (ink)
    const defs = el('defs', {}, svg);
    const marker = el('marker', {
      id: `rq-arrow-${req.id}`,
      viewBox: '0 0 10 10',
      refX: 8, refY: 5,
      markerWidth: 6, markerHeight: 6,
      orient: 'auto'
    }, defs);
    el('path', { d: 'M1 1.5L9 5L1 8.5Z', fill: 'var(--ink)' }, marker);

    // Corridors inside crop
    CORRIDORS.forEach(c => {
      if (c.x < box.x + box.w && c.x + c.w > box.x && c.y < box.y + box.h && c.y + c.h > box.y) {
        el('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: 'var(--corridor)' }, svg);
      }
    });

    // Landmarks (lifts/stairs) inside crop
    LANDMARKS.forEach(lm => {
      if (lm.x < box.x + box.w && lm.x + lm.w > box.x && lm.y < box.y + box.h && lm.y + lm.h > box.y) {
        el('rect', { x: lm.x, y: lm.y, width: lm.w, height: lm.h, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2 }, svg);
        txt(lm.label, { x: lm.x + lm.w / 2, y: lm.y + lm.h / 2 + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: 'var(--ink-3)' }, svg);
      }
    });

    // Rooms inside crop
    const visibleRooms = ROOMS.filter(r => r.x < box.x + box.w && r.x + r.w > box.x && r.y < box.y + box.h && r.y + r.h > box.y);
    const sameSizeScale = Math.max(11, Math.min(20, box.w / 52));

    visibleRooms.forEach(r => {
      const isStart = originObj && r.dept === originObj.dept && r.room === originObj.room;
      const isEnd = destObj && r.dept === destObj.dept && r.room === destObj.room;
      el('rect', {
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill: isStart || isEnd ? 'var(--room)' : 'var(--panel)',
        stroke: isStart || isEnd ? 'var(--ink)' : 'var(--wall)',
        'stroke-width': isStart || isEnd ? 3.5 : 2,
        opacity: isStart || isEnd ? 1 : 0.88
      }, svg);

      // Door gap
      if (r.door) {
        const dw = r.door.w || 30;
        if (r.door.side === 'bottom') {
          const cx = r.x + r.w * r.door.pos;
          el('line', { x1: cx - dw / 2, y1: r.y + r.h, x2: cx + dw / 2, y2: r.y + r.h, stroke: 'var(--corridor)', 'stroke-width': 6 }, svg);
        } else if (r.door.side === 'top') {
          const cx = r.x + r.w * r.door.pos;
          el('line', { x1: cx - dw / 2, y1: r.y, x2: cx + dw / 2, y2: r.y, stroke: 'var(--corridor)', 'stroke-width': 6 }, svg);
        }
      }

      // Draw room label only for start/end or when room is big enough so plan stays clean
      if (isStart || isEnd) {
        // Place room label strictly at opposite edge away from doorway anchor!
        const doorBottom = r.door && r.door.side === 'bottom';
        const ly = doorBottom ? r.y + sameSizeScale + 12 : r.y + r.h - 14;
        txt(r.room, {
          x: r.x + 12, y: ly,
          'font-size': sameSizeScale,
          'font-weight': 700,
          fill: 'var(--ink)'
        }, svg);
      } else if (r.w > 95) {
        const short = r.room.length > 14 ? r.room.replace('Equipment Store', 'Store').replace('Other / Unspecified', 'Unknown') : r.room;
        txt(short, {
          x: r.x + 8, y: r.y + Math.min(22, r.h * 0.45),
          'font-size': Math.max(11, sameSizeScale * 0.72),
          'font-weight': 500,
          fill: 'var(--ink-3)'
        }, svg);
      }
    });

    // Corridor route line + arrowhead stopping short of destination threshold/label
    let routeMeta = null;
    if (originObj && destObj && originObj !== destObj) {
      const route = findPath(originObj.routeNode, destObj.routeNode);
      routeMeta = route;
      const arrowPts = shortenPointsEnd(route.points, 14);

      if (arrowPts.length > 1) {
        const d = arrowPts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
        // Crisp halo keeps dashed route legible over corridor & walls
        el('path', { d, fill: 'none', stroke: 'var(--route-halo)', 'stroke-width': Math.max(7, box.w * 0.008), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
        el('path', {
          d, fill: 'none',
          stroke: 'var(--ink)',
          'stroke-width': Math.max(3, box.w * 0.0042),
          'stroke-dasharray': `${Math.max(8, box.w * 0.01)} ${Math.max(6, box.w * 0.008)}`,
          'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          'marker-end': `url(#rq-arrow-${req.id})`
        }, svg);
      }

      // Start dot placed at doorway threshold (NEVER covers the room label!)
      const sp = route.points[0];
      el('circle', {
        cx: sp.x, cy: sp.y, r: Math.max(7, box.w * 0.01),
        fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 2.5
      }, svg);

      // Destination hollow square pin at doorway threshold
      const ep = route.points[route.points.length - 1];
      const es = Math.max(13, box.w * 0.018);
      el('rect', {
        x: ep.x - es / 2, y: ep.y - es / 2, width: es, height: es, rx: 3,
        fill: 'var(--room)', stroke: 'var(--ink)', 'stroke-width': 2.5
      }, svg);

      // Non-overlapping Start & Dest pills anchored INSIDE opposite sides away from path!
      function drawLabelPill(roomObj, labelText, isDark) {
        const fs = Math.max(12, sameSizeScale * 0.85);
        const pw = labelText.length * fs * 0.62 + 20;
        const ph = fs + 14;
        const doorBottom = roomObj.door && roomObj.door.side === 'bottom';
        const px = Math.max(box.x + 6, Math.min(box.x + box.w - pw - 6, roomObj.x + roomObj.w / 2 - pw / 2));
        const py = doorBottom ? roomObj.y + roomObj.h * 0.34 : roomObj.y + 12;
        el('rect', {
          x: px, y: py, width: pw, height: ph, rx: 4,
          fill: isDark ? 'var(--ink)' : 'var(--room)',
          stroke: 'var(--ink)', 'stroke-width': 1.75
        }, svg);
        txt(labelText, {
          x: px + pw / 2, y: py + ph / 2 + fs * 0.34,
          'text-anchor': 'middle',
          'font-size': fs, 'font-weight': 700,
          fill: isDark ? 'var(--on-ink)' : 'var(--ink)'
        }, svg);
      }

      drawLabelPill(originObj, 'Start', true);
      drawLabelPill(destObj, 'Destination', false);
    } else if (originObj) {
      // Missing destination -> show ONLY current room marker (clear of label)
      const mx = originObj.x + originObj.w / 2;
      const my = originObj.y + originObj.h * 0.56;
      el('circle', { cx: mx, cy: my, r: Math.max(9, box.w * 0.016), fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 3 }, svg);
    }

    return { svg, routeMeta, originObj, destObj };
  }

  function renderPreviewInto(container) {
    const req = state.requests.find(r => r.id === state.selectedId) || state.requests.find(r => r.status === state.tab) || state.requests[0];
    if (!req) {
      container.innerHTML = `<div class="rq-empty"><p class="rq-empty-title">No request selected</p><p class="rq-empty-text">Select a request to preview its room or corridor route.</p></div>`;
      return;
    }

    const eq = eqFor(req.equipmentId);
    const { svg, routeMeta, destObj } = buildRouteSvg(req);
    const statHtml = routeMeta
      ? `<span class="rq-pv-stat"><svg width="14" height="14" aria-hidden="true"><use href="#i-route"></use></svg>${esc(formatWalkTime(routeMeta.meters, routeMeta.seconds))}</span>`
      : '';

    const subText = destObj
      ? `${req.originDept}, ${req.originRoom} to ${req.destinationDept}, ${req.destinationRoom}`
      : `${req.originDept || eq.dept}, ${req.originRoom || eq.room}`;

    const missingNote = !destObj
      ? `<div class="rq-pv-note">Destination not set on this request. Showing the device's current room only.</div>`
      : (req.isSampleRoute ? `<div class="rq-pv-sub">Sample origin and destination snapshot shown for prototype preview.</div>` : '');

    container.innerHTML = `
      <div class="rq-pv-head">
        <div style="min-width:0">
          <h2 class="rq-pv-title">${esc(eq.name)} (${esc(req.id)})</h2>
          <p class="rq-pv-sub">${esc(subText)}</p>
        </div>
        ${statHtml}
      </div>
      <div class="rq-pv-svg-wrap" id="rq-svg-slot-${Math.random().toString(36).slice(2, 6)}"></div>
      ${missingNote}
      <div class="rq-pv-legend">
        <span class="rq-pv-key"><span class="rq-dot-start"></span>Current room</span>
        ${destObj ? `<span class="rq-pv-key"><span class="rq-dot-end"></span>Destination room</span>` : ''}
      </div>
    `;
    container.querySelector('.rq-pv-svg-wrap').appendChild(svg);
  }

  function filteredSortedRequests(tab) {
    return state.requests
      .filter(r => r.status === tab)
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority === 'Urgent' ? -1 : 1;
        return b.id.localeCompare(a.id);
      });
  }

  function updateCounts() {
    const p = state.requests.filter(r => r.status === 'Pending').length;
    const a = state.requests.filter(r => r.status === 'Approved').length;
    const rej = state.requests.filter(r => r.status === 'Rejected').length;
    $('tab-count-pending').textContent = p;
    $('tab-count-approved').textContent = a;
    $('tab-count-rejected').textContent = rej;
    $('rq-nav-count').textContent = p;
    $('rq-bell-count').textContent = p;
    $('rq-bell-count').style.display = p ? '' : 'none';
  }

  function renderCards() {
    updateCounts();

    const list = filteredSortedRequests(state.tab);
    if (!list.length) {
      const emptyMsg = state.tab === 'Pending'
        ? 'No pending requests. New ones appear here as they arrive.'
        : (state.tab === 'Approved'
            ? 'No approved requests yet. Open Pending to review waiting requests.'
            : 'No rejected requests yet. Open Pending to review waiting requests.');
      $('rq-cards').innerHTML = `
        <div class="rq-empty">
          <svg width="24" height="24" aria-hidden="true"><use href="#i-inbox"></use></svg>
          <p class="rq-empty-title">${esc(emptyMsg)}</p>
        </div>
      `;
      return;
    }

    const canApprove = state.user.role === 'Manager' || state.user.role === 'Senior Doctor';

    $('rq-cards').innerHTML = list.map(req => {
      const eq = eqFor(req.equipmentId);
      const isSelected = req.id === state.selectedId;
      const isOwn = req.requestedBy === state.user.username;
      const isArmed = state.armedRejectId === req.id;

      const priHtml = req.priority === 'Urgent'
        ? `<span class="rq-pri-urgent"><svg width="12" height="12" aria-hidden="true"><use href="#i-flag"></use></svg><span>Urgent</span></span>`
        : `<span class="rq-pri-normal">Normal</span>`;

      const routeLine = req.destinationRoom
        ? `<div class="rq-route-line"><span>${esc(req.originRoom)} to ${esc(req.destinationRoom)}</span>${req.isSampleRoute ? '<span class="rq-sample-inline">Sample</span>' : ''}</div>`
        : `<div class="rq-route-line"><span>Current room: ${esc(req.originRoom || eq.room)}, destination not set</span></div>`;

      let actionHtml = '';
      if (req.status === 'Pending') {
        if (isOwn) {
          actionHtml = `
            <div class="rq-actions">
              <span class="rq-waiting">Waiting for another approver</span>
              <button type="button" class="rq-btn-locate" data-locate="${esc(req.id)}"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
            </div>
          `;
        } else if (!canApprove) {
          actionHtml = `
            <div class="rq-actions">
              <span class="rq-waiting">Waiting for Senior Doctor or Manager</span>
              <button type="button" class="rq-btn-locate" data-locate="${esc(req.id)}"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
            </div>
          `;
        } else {
          actionHtml = `
            <div class="rq-actions">
              <button type="button" class="rq-btn-approve" data-approve="${esc(req.id)}">Approve</button>
              <button type="button" class="rq-btn-reject${isArmed ? ' is-armed' : ''}" data-reject="${esc(req.id)}">${isArmed ? 'Tap again to confirm' : 'Reject'}</button>
              <button type="button" class="rq-btn-locate" data-locate="${esc(req.id)}"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
            </div>
            ${isArmed ? `
              <div class="rq-reject-reasons">
                <div class="rq-rr-label">Choose a reason (optional), then tap confirm</div>
                <div class="rq-rr-chips">
                  ${REJECT_REASONS.map(reason => `<button type="button" class="rq-rr-chip${state.armedReason === reason ? ' is-selected' : ''}" data-reason="${esc(reason)}">${esc(reason)}</button>`).join('')}
                </div>
              </div>
            ` : ''}
          `;
        }
      } else {
        const extra = req.status === 'Rejected' && req.rejectReason ? `. Reason: ${req.rejectReason}` : '';
        actionHtml = `
          <div class="rq-decided-line">${esc(req.status)} by ${esc(req.decidedBy || 'Dr. Rao')}, ${esc(req.decidedAgo || 'just now')}${esc(extra)}</div>
          <div class="rq-actions">
            <button type="button" class="rq-btn-locate" data-locate="${esc(req.id)}" style="margin-left:0"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
          </div>
        `;
      }

      return `
        <article class="rq-card${isSelected ? ' is-selected' : ''}" data-req-card="${esc(req.id)}">
          <div class="rq-card-top">
            <div>
              <h2 class="rq-eq-name">${esc(eq.name)}</h2>
              <div class="rq-meta">
                <span class="mono">${esc(req.equipmentId)}</span>
                <span>${esc(req.requestedBy)}</span>
                <span>${esc(req.createdAgo)}</span>
              </div>
            </div>
            ${priHtml}
          </div>
          <p class="rq-reason">${esc(req.note)}</p>
          ${routeLine}
          ${actionHtml}
        </article>
      `;
    }).join('');

    // Wire events
    $('rq-cards').querySelectorAll('[data-approve]').forEach(btn => {
      btn.addEventListener('click', () => {
        const req = state.requests.find(r => r.id === btn.dataset.approve);
        if (!req || req.requestedBy === state.user.username) return;
        req.status = 'Approved';
        req.decidedBy = state.user.name;
        req.decidedAgo = 'just now';
        state.armedRejectId = null;
        state.armedReason = null;
        showToast(`Approved ${req.equipmentId} request.`);
        renderAll();
      });
    });

    $('rq-cards').querySelectorAll('[data-reject]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.reject;
        const req = state.requests.find(r => r.id === id);
        if (!req) return;
        if (state.armedRejectId === id) {
          req.status = 'Rejected';
          req.decidedBy = state.user.name;
          req.decidedAgo = 'just now';
          req.rejectReason = state.armedReason || 'No reason selected';
          state.armedRejectId = null;
          state.armedReason = null;
          showToast(`Rejected ${req.equipmentId} request.`);
        } else {
          state.armedRejectId = id;
          state.armedReason = null;
        }
        renderAll();
      });
    });

    $('rq-cards').querySelectorAll('[data-reason]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.armedReason = state.armedReason === btn.dataset.reason ? null : btn.dataset.reason;
        renderCards();
      });
    });

    $('rq-cards').querySelectorAll('[data-locate]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedId = btn.dataset.locate;
        renderCards();
        renderPreviewInto($('rq-preview-panel'));
        if (window.innerWidth <= 960) {
          renderPreviewInto($('rq-sheet-body'));
          $('rq-sheet-backdrop').hidden = false;
        }
      });
    });
  }

  function renderAll() {
    document.querySelectorAll('[data-nav-insights]').forEach(el => { el.hidden = state.user.role === 'Staff'; });
    $('rq-user-initials').textContent = state.user.initials;
    $('rq-user-name').textContent = state.user.name;
    $('rq-role-note').textContent = state.user.role === 'Manager'
      ? `Signed in as ${state.user.name} (Manager). Managers review requests and cannot submit new ones.`
      : `Signed in as ${state.user.name} (${state.user.role}).`;

    document.querySelectorAll('.rq-tab').forEach(btn => {
      const active = btn.dataset.tab === state.tab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('[data-user]').forEach(btn => {
      btn.classList.toggle('is-active', btn.dataset.user === state.user.username);
    });

    renderCards();
    renderPreviewInto($('rq-preview-panel'));
  }

  // Events
  document.querySelectorAll('.rq-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      state.armedRejectId = null;
      state.armedReason = null;
      const first = filteredSortedRequests(state.tab)[0];
      if (first) state.selectedId = first.id;
      renderAll();
    });
  });

  $('rq-sheet-close').addEventListener('click', () => { $('rq-sheet-backdrop').hidden = true; });
  $('rq-sheet-backdrop').addEventListener('click', e => { if (e.target.id === 'rq-sheet-backdrop') $('rq-sheet-backdrop').hidden = true; });

  const openMenu = () => { $('rq-menu-overlay').hidden = false; };
  const closeMenu = () => { $('rq-menu-overlay').hidden = true; };
  $('rq-btn-user').addEventListener('click', openMenu);
  $('rq-btn-menu').addEventListener('click', openMenu);
  $('rq-menu-close').addEventListener('click', closeMenu);
  $('rq-menu-overlay').addEventListener('click', e => { if (e.target.id === 'rq-menu-overlay') closeMenu(); });

  $('rq-btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('rq-menu-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('[data-user]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.user = USERS[btn.dataset.user];
      state.armedRejectId = null;
      closeMenu();
      renderAll();
      showToast(`Previewing as ${state.user.name} (${state.user.role}).`);
    });
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeMenu();
      $('rq-sheet-backdrop').hidden = true;
    }
  });

  applyTheme(state.theme);
  renderAll();
})();
