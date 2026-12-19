/* ============================================================
   MediTrack — Equipment Detail View (#/equipment/:id)
   Works dynamically for ALL 61 devices across ALL 6 wards.
   Room opens Floor Map; actions update shared store & Audit Log.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const { STALE_CHECKOUT_HOURS, stateLabel } = window.WARD_DATA;
  const { WARDS, ROOMS, CORRIDORS, findPath, findRoom } = window.WARD_BLUEPRINT;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, svgEl, svgTxt, statusColorVar, statusGlyphHtml, drawStatusGlyphSvg, formatLiveTimer, showToast, animateWalkingPath } = ui;

  window.MEDI_VIEWS.equipmentDetail = function mountEquipmentDetail(root, opts = {}) {
    const assetId = opts.assetId || store.getState().selectedAssetId || 'MT-ICU-003';
    const initialDevice = store.getDevice(assetId);

    if (!initialDevice) {
      root.innerHTML = `
        <div class="ed-main">
          <div class="al-state-box">
            <h1 class="al-state-title">Device not found</h1>
            <p class="al-state-text">No registered device matches ${esc(assetId)}. Return to Equipment to choose a device.</p>
            <button type="button" class="btn-primary" id="ed-notfound-back">Go to Equipment</button>
          </div>
        </div>
      `;
      root.querySelector('#ed-notfound-back').addEventListener('click', () => window.MEDI_APP.navigate('#/equipment'));
      return null;
    }

    store.setSelectedAsset(initialDevice.id);

    root.innerHTML = `
      <div class="ed-main">
        <div class="ed-top-row">
          <button type="button" class="ed-back-link" id="ed-back-eq">
            <svg width="18" height="18"><use href="#i-back"></use></svg>
            <span>Back to Equipment</span>
          </button>
          <span class="ed-role-pill" id="ed-role-indicator"></span>
        </div>

        <div class="ed-grid">
          <section class="ed-col-left" aria-label="Location and audit history">
            <div class="ed-section">
              <div class="ed-section-head">
                <h2 class="ed-section-title">Where it is</h2>
                <span class="ed-route-meta">
                  <svg width="15" height="15" aria-hidden="true"><use href="#i-route"></use></svg>
                  <span class="mono" id="ed-distance-text">—</span>
                </span>
              </div>
              <div class="ed-plan-frame">
                <svg id="ed-crop-svg" role="img" aria-label="Department floor plan crop" xmlns="http://www.w3.org/2000/svg"></svg>
              </div>
              <div class="ed-plan-caption" id="ed-plan-caption"></div>
            </div>

            <div class="ed-section" id="ed-timer-section">
              <div class="ed-section-head">
                <h2 class="ed-section-title">Hold timer</h2>
                <span class="ed-timer-big mono" id="ed-timer-bar-readout">—</span>
              </div>
              <div class="ed-age-wrap">
                <div class="ed-age-track" role="progressbar" aria-label="Hold duration against 24-hour threshold" aria-valuemin="0" aria-valuemax="24" id="ed-age-track">
                  <div class="ed-age-fill" id="ed-age-fill"></div>
                  <span class="ed-age-mark" aria-hidden="true"></span>
                </div>
                <div class="ed-age-labels">
                  <span class="mono">0h</span>
                  <span class="mono">12h</span>
                  <span class="mono ed-mark-label">24h mark</span>
                </div>
              </div>
            </div>

            <div class="ed-section" id="ed-usage-section">
              <div class="ed-section-head">
                <h2 class="ed-section-title">Usage</h2>
                <span class="ed-section-sub">From audit log</span>
              </div>
              <dl class="ed-usage-grid" id="ed-usage-grid"></dl>
            </div>

            <div class="ed-section" id="ed-history-section">
              <div class="ed-section-head">
                <h2 class="ed-section-title">History</h2>
                <span class="ed-section-sub" id="ed-history-count"></span>
              </div>
              <ol class="ed-timeline" id="ed-timeline" aria-label="Audit log history"></ol>
            </div>
          </section>

          <aside class="ed-col-right" aria-label="Device summary and actions">
            <div class="ed-identity">
              <span class="ed-prod-icon" aria-hidden="true">
                <svg width="26" height="26"><use id="ed-prod-use" href="#pt-monitor"></use></svg>
              </span>
              <div class="ed-id-copy">
                <h1 class="ed-device-name" id="ed-device-name"></h1>
                <div class="ed-device-id mono" id="ed-device-id"></div>
              </div>
            </div>

            <div class="ed-status-row" id="ed-status-row"></div>
            <dl class="ed-facts" id="ed-facts"></dl>

            <div class="ed-cond-block" id="ed-cond-block" hidden>
              <div class="ed-cond-label" id="ed-cond-label">Condition</div>
              <div class="ed-segmented" role="radiogroup" aria-labelledby="ed-cond-label" id="ed-cond-control"></div>
            </div>

            <div class="ed-actions-desktop" id="ed-actions-desktop"></div>
          </aside>
        </div>
      </div>

      <div class="ed-mobile-bar" id="ed-mobile-bar" aria-label="Device actions"></div>
    `;

    const q = sel => root.querySelector(sel);

    function renderCropSvg(eq, animateRoute = false) {
      const svg = q('#ed-crop-svg');
      svg.innerHTML = '';

      const wb = WARDS[eq.dept] || WARDS['ICU'];
      const pad = 16;
      svg.setAttribute('viewBox', `${wb.x - pad} ${wb.y - pad} ${wb.w + pad * 2} ${wb.h + pad * 2}`);
      svg.setAttribute('aria-label', `${eq.dept} floor plan crop showing ${eq.room}`);

      const defs = svgEl('defs', {}, svg);
      const pFault = svgEl('pattern', { id: 'ed-hatch-fault', width: 10, height: 10, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
      svgEl('rect', { width: 10, height: 10, fill: 'var(--st-fault-tint)' }, pFault);
      svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 10, stroke: 'var(--st-fault)', 'stroke-width': 2.2, opacity: 0.34 }, pFault);

      CORRIDORS.forEach(c => {
        if (c.x < wb.x + wb.w && c.x + c.w > wb.x && c.y < wb.y + wb.h && c.y + c.h > wb.y) {
          const cx = Math.max(c.x, wb.x);
          const cy = Math.max(c.y, wb.y);
          const cw = Math.min(c.x + c.w, wb.x + wb.w) - cx;
          const ch = Math.min(c.y + c.h, wb.y + wb.h) - cy;
          svgEl('rect', { x: cx, y: cy, width: cw, height: ch, fill: 'var(--corridor)' }, svg);
        }
      });

      const st = store.getEffectiveSemanticState(eq);
      const isLastSeen = eq.status === 'Available';
      const deptRooms = ROOMS.filter(r => r.dept === eq.dept);
      const targetRoom = findRoom(eq.dept, eq.room) || deptRooms[0];

      deptRooms.forEach(r => {
        const isTarget = targetRoom && r.room === targetRoom.room;
        let fill = r.kind === 'holding' ? 'none' : 'var(--room)';
        if (isTarget && st === 'fault') fill = 'url(#ed-hatch-fault)';
        else if (r.kind === 'station' || r.kind === 'store') fill = 'var(--panel)';

        svgEl('rect', {
          x: r.x, y: r.y, width: r.w, height: r.h,
          fill,
          stroke: 'var(--wall)',
          'stroke-width': r.kind === 'holding' ? 2 : 3,
          'stroke-dasharray': r.kind === 'holding' ? '6 4' : null
        }, svg);

        if (isTarget && st === 'due') {
          svgEl('rect', { x: r.x + 1.5, y: r.y + 1.5, width: 4, height: Math.max(8, r.h - 3), fill: 'var(--st-due)' }, svg);
        }

        if (r.door) {
          const dw = r.door.w || 30;
          if (r.door.side === 'bottom') {
            const dcx = r.x + r.w * r.door.pos;
            svgEl('line', { x1: dcx - dw / 2, y1: r.y + r.h, x2: dcx + dw / 2, y2: r.y + r.h, stroke: 'var(--corridor)', 'stroke-width': 6 }, svg);
          } else if (r.door.side === 'top') {
            const dcx = r.x + r.w * r.door.pos;
            svgEl('line', { x1: dcx - dw / 2, y1: r.y, x2: dcx + dw / 2, y2: r.y, stroke: 'var(--corridor)', 'stroke-width': 6 }, svg);
          }
        }

        svgTxt(r.room === 'Other / Unspecified' ? 'Location not set' : (r.room.length > 16 ? r.room.replace('Equipment Store', 'Store') : r.room), {
          x: r.labelPos.x, y: r.labelPos.y,
          'font-size': 11.5, 'font-weight': isTarget ? 700 : 600,
          fill: isTarget ? 'var(--ink)' : 'var(--ink-2)'
        }, svg);
      });

      const youNode = store.getState().you.node;
      const route = targetRoom && targetRoom.routeNode ? findPath(youNode, targetRoom.routeNode) : { points: [], meters: 0, seconds: 0 };
      if (route.points.length > 1 && eq.dept === store.getState().you.dept) {
        const d = route.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
        svgEl('path', { d, fill: 'none', stroke: 'var(--route-halo)', 'stroke-width': 7, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
        const p = svgEl('path', { d, fill: 'none', stroke: 'var(--route-ink)', 'stroke-width': 3, 'stroke-dasharray': '7 5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
        if (animateRoute) animateWalkingPath(p);
        const start = route.points[0];
        svgEl('circle', { cx: start.x, cy: start.y, r: 7, fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 2 }, svg);
      }

      q('#ed-distance-text').textContent = `${route.meters} m, ${route.seconds}s walk`;
      q('#ed-plan-caption').innerHTML = isLastSeen
        ? `Last seen at <button type="button" class="ink-link" id="ed-cap-room">${esc(eq.dept)}, ${esc(eq.room)}</button> (${esc(eq.lastSeenAt || 'earlier')}).`
        : `Checked out to <button type="button" class="ink-link" id="ed-cap-room">${esc(eq.dept)}, ${esc(eq.room)}</button>. Click room to open Floor Map.`;
      const capBtn = q('#ed-cap-room');
      if (capBtn) capBtn.addEventListener('click', () => window.MEDI_APP.locateRoom(eq.dept, eq.room));

      if (targetRoom) {
        svgEl('rect', {
          x: targetRoom.x + 3, y: targetRoom.y + 3, width: targetRoom.w - 6, height: targetRoom.h - 6, rx: 4,
          fill: 'none', stroke: 'var(--ink)', 'stroke-width': 3,
          'stroke-dasharray': isLastSeen ? '8 5' : null
        }, svg);
        const tw = Math.min(targetRoom.w - 10, 108);
        const th = 30;
        const tx = targetRoom.x + (targetRoom.w - tw) / 2;
        const ty = targetRoom.y + targetRoom.h - th - 10;
        const isFault = st === 'fault';
        svgEl('rect', {
          x: tx, y: ty, width: tw, height: th, rx: 4,
          fill: isFault ? 'var(--st-fault)' : 'var(--room)',
          stroke: isLastSeen ? 'var(--ink-2)' : statusColorVar(st),
          'stroke-width': isLastSeen ? 2 : 2.2,
          'stroke-dasharray': isLastSeen ? '5 3' : null
        }, svg);
        drawStatusGlyphSvg(svg, st, tx + 14, ty + th / 2, 14, isFault);
        svgTxt(eq.id.replace('MT-', ''), {
          x: tx + 26, y: ty + 19.5,
          'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
          'font-size': 12.5, 'font-weight': 700,
          fill: isFault ? 'var(--on-fault)' : (isLastSeen ? 'var(--ink-2)' : 'var(--ink)')
        }, svg);
      }

      svg.style.cursor = 'pointer';
      svg.onclick = () => window.MEDI_APP.locate(eq.id);
    }

    function renderTimer(eq) {
      const sec = store.getElapsedSeconds(eq);
      const timerStr = formatLiveTimer(sec);
      const readout = q('#ed-timer-bar-readout');
      if (readout) readout.textContent = timerStr;
      const factTimer = q('#ed-fact-timer');
      if (factTimer) factTimer.textContent = timerStr;

      const pct = sec != null ? Math.min(100, (sec / (STALE_CHECKOUT_HOURS * 3600)) * 100) : 0;
      const fill = q('#ed-age-fill');
      if (fill) {
        fill.style.width = `${pct}%`;
        fill.style.background = sec != null && sec >= 12 * 3600 ? 'var(--st-due)' : 'var(--st-inuse)';
      }
      const track = q('#ed-age-track');
      if (track) track.setAttribute('aria-valuenow', sec != null ? String(Math.min(24, Math.round(sec / 3600))) : '0');
      const secEl = q('#ed-timer-section');
      if (secEl) secEl.hidden = eq.status !== 'In Use';
    }

    function renderActions(container, eq) {
      const user = store.getState().user;
      const inUse = eq.status === 'In Use';
      const isMine = inUse && eq.heldBy === user.username;
      const isOutOfOrder = eq.condition === 'Out of Order';

      let primaryHtml = '';
      if (!inUse) {
        primaryHtml = `<button type="button" class="ed-btn-primary" data-act="checkout"${isOutOfOrder ? ' disabled' : ''}>Check out</button>`;
      } else if (user.role === 'Manager' || isMine) {
        primaryHtml = `<button type="button" class="ed-btn-primary" data-act="release">Release equipment</button>`;
      } else {
        primaryHtml = `<button type="button" class="ed-btn-primary" data-act="request"${isOutOfOrder ? ' disabled' : ''}>Request equipment</button>`;
      }

      const secondaryHtml = `
        <button type="button" class="ed-btn-secondary" data-act="locate">
          <svg width="17" height="17"><use href="#i-pin"></use></svg>
          <span>Locate on map</span>
        </button>
      `;

      container.innerHTML = primaryHtml + secondaryHtml;

      const co = container.querySelector('[data-act="checkout"]');
      if (co) co.addEventListener('click', () => window.MEDI_OVERLAYS.openRoomPicker(eq.id, { locateAfter: false, onConfirmed: () => render(false) }));

      const rel = container.querySelector('[data-act="release"]');
      if (rel) {
        rel.addEventListener('click', () => {
          const res = store.releaseDevice(eq.id);
          if (!res.ok) showToast(res.error);
          else showToast(`Released ${eq.id} from ${res.device.lastSeenRoom}.`);
        });
      }

      const req = container.querySelector('[data-act="request"]');
      if (req) req.addEventListener('click', () => window.MEDI_OVERLAYS.openRequestModal(eq.id));

      container.querySelector('[data-act="locate"]').addEventListener('click', () => window.MEDI_APP.locate(eq.id));
    }

    function render(animateRoute = false) {
      const eq = store.getDevice(assetId);
      if (!eq) return;
      const s = store.getState();
      const st = store.getEffectiveSemanticState(eq);
      const isLastSeen = eq.status === 'Available';

      q('#ed-role-indicator').textContent = s.user.role;
      q('#ed-prod-use').setAttribute('href', `#${eq.icon || 'pt-monitor'}`);
      q('#ed-device-name').textContent = eq.name;
      q('#ed-device-id').textContent = eq.id;

      q('#ed-status-row').innerHTML = `
        <span class="ed-status-badge st-${st}">${statusGlyphHtml(st, 14, st === 'fault')}<span>${stateLabel(st)}</span></span>
        <span class="ed-condition-text">${esc(eq.condition)}</span>
      `;

      const roomDisplay = isLastSeen ? `Last seen at ${eq.room}` : eq.room;
      q('#ed-facts').innerHTML = `
        <div class="ed-fact-row"><dt>Department</dt><dd>${esc(eq.dept)}</dd></div>
        <div class="ed-fact-row"><dt>Room</dt><dd><button type="button" class="ed-room-link" id="ed-fact-room-btn"><svg width="14" height="14"><use href="#i-pin"></use></svg><span>${esc(roomDisplay)}</span></button></dd></div>
        <div class="ed-fact-row"><dt>Held by</dt><dd>${eq.heldBy ? esc(eq.heldBy) : 'Unassigned'}</dd></div>
        <div class="ed-fact-row"><dt>Timer</dt><dd class="mono" id="ed-fact-timer">${esc(formatLiveTimer(store.getElapsedSeconds(eq)))}</dd></div>
      `;
      q('#ed-fact-room-btn').addEventListener('click', () => window.MEDI_APP.locateRoom(eq.dept, eq.room));

      // Manager-only condition control
      const condBlock = q('#ed-cond-block');
      condBlock.hidden = !store.canEditCondition();
      if (store.canEditCondition()) {
        const optsList = [
          { value: 'Usable', st: 'ready' },
          { value: 'Needs Maintenance', st: 'due' },
          { value: 'Out of Order', st: 'fault' }
        ];
        q('#ed-cond-control').innerHTML = optsList.map(o => {
          const active = eq.condition === o.value;
          return `<button type="button" class="ed-seg-btn${active ? ' is-active' : ''}" data-cond="${esc(o.value)}" role="radio" aria-checked="${active}">${statusGlyphHtml(o.st, 15, false)}<span>${esc(o.value)}</span></button>`;
        }).join('');
        q('#ed-cond-control').querySelectorAll('.ed-seg-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const res = store.setDeviceCondition(eq.id, btn.dataset.cond);
            if (!res.ok) showToast(res.error);
            else showToast(`Condition updated to ${btn.dataset.cond}.`);
          });
        });
      }

      renderActions(q('#ed-actions-desktop'), eq);
      renderActions(q('#ed-mobile-bar'), eq);

      // History & Usage directly from shared Audit Log!
      const history = store.getDeviceHistory(eq.id);
      const checkouts = history.filter(h => h.action === 'Checked Out').length;
      const releases = history.filter(h => h.action === 'Released').length;
      const reqCount = history.filter(h => h.action.startsWith('Request')).length;
      q('#ed-usage-grid').innerHTML = `
        <div class="ed-usage-cell"><dt>Check-outs logged</dt><dd>${checkouts}</dd></div>
        <div class="ed-usage-cell"><dt>Releases logged</dt><dd>${releases}</dd></div>
        <div class="ed-usage-cell"><dt>Requests logged</dt><dd>${reqCount}</dd></div>
      `;

      q('#ed-history-count').textContent = history.length === 1 ? '1 entry' : `${history.length} entries`;
      q('#ed-timeline').innerHTML = history.length
        ? history.map(h => `
            <li class="ed-tl-item">
              <span class="ed-tl-dot" aria-hidden="true"></span>
              <div>
                <div class="ed-tl-action">${esc(h.detail && h.action === 'Condition Changed' ? `${h.action} (${h.detail})` : h.action)}</div>
                <div class="ed-tl-meta">${h.room ? `${esc(h.room)}, ` : ''}${esc(h.person)}</div>
              </div>
              <div class="ed-tl-time">${esc(h.absTime)}</div>
            </li>
          `).join('')
        : `<li class="ed-tl-item"><span class="ed-tl-dot" aria-hidden="true"></span><div><div class="ed-tl-action">Asset registered in MediTrack</div><div class="ed-tl-meta">${esc(eq.dept)}</div></div><div class="ed-tl-time">—</div></li>`;

      renderTimer(eq);
      renderCropSvg(eq, animateRoute);
    }

    q('#ed-back-eq').addEventListener('click', () => window.MEDI_APP.navigate('#/equipment'));

    const tick = setInterval(() => {
      const eq = store.getDevice(assetId);
      if (eq) renderTimer(eq);
    }, 1000);

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'theme' || evt.type === 'reset') {
        render(false);
      }
    });

    render(true);
    return () => {
      clearInterval(tick);
      unsub();
    };
  };
})();
