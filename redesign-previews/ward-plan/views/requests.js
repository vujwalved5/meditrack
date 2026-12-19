/* ============================================================
   MediTrack — Requests Queue View (#/requests)
   Live from shared store. Approve, two-step Reject with reasons,
   card collapse (200ms), self-approval guard, Locate -> Floor Map,
   device link -> Equipment Detail.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const { REJECT_REASONS } = window.WARD_DATA;
  const { WARDS, CORRIDORS, LANDMARKS, ROOMS, findPath, findRoom } = window.WARD_BLUEPRINT;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, svgEl, svgTxt, showToast, collapseCard, setCountText } = ui;

  window.MEDI_VIEWS.requests = function mountRequests(root, opts = {}) {
    let tab = 'Pending';
    let selectedId = null;
    let armedRejectId = null;
    let armedReason = null;

    root.innerHTML = `
      <div class="rq-main">
        <div class="rq-page-head">
          <div>
            <h1 class="rq-title">Requests</h1>
            <p class="rq-sub" id="rq-role-note"></p>
          </div>
          <span class="rq-sample-tag">Sample routes marked</span>
        </div>

        <div class="rq-grid">
          <section class="rq-list-col" aria-label="Request queue list">
            <div class="rq-tabs" role="tablist" aria-label="Request status">
              <button type="button" class="rq-tab active" data-tab="Pending" role="tab" aria-selected="true">
                <span>Pending</span>
                <span class="rq-tab-count" id="tab-count-pending">0</span>
              </button>
              <button type="button" class="rq-tab" data-tab="Approved" role="tab" aria-selected="false">
                <span>Approved</span>
                <span class="rq-tab-count" id="tab-count-approved">0</span>
              </button>
              <button type="button" class="rq-tab" data-tab="Rejected" role="tab" aria-selected="false">
                <span>Rejected</span>
                <span class="rq-tab-count" id="tab-count-rejected">0</span>
              </button>
            </div>

            <div class="rq-cards" id="rq-cards"></div>
          </section>

          <aside class="rq-preview-col" aria-label="Route preview">
            <div class="rq-preview-card" id="rq-preview-panel"></div>
          </aside>
        </div>
      </div>
    `;

    const q = sel => root.querySelector(sel);

    function filteredSorted(targetTab) {
      return store.getState().requests
        .filter(r => r.status === targetTab)
        .sort((a, b) => {
          if (a.priority !== b.priority) return a.priority === 'Urgent' ? -1 : 1;
          return b.id.localeCompare(a.id);
        });
    }

    function shortenPointsEnd(points, shrinkPx) {
      if (points.length < 2) return points;
      const out = points.map(p => ({ ...p }));
      const a = out[out.length - 2];
      const b = out[out.length - 1];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      const safe = Math.min(shrinkPx, Math.max(4, len * 0.42));
      if (len > safe) {
        const ratio = (len - safe) / len;
        out[out.length - 1] = { x: a.x + (b.x - a.x) * ratio, y: a.y + (b.y - a.y) * ratio };
      }
      return out;
    }

    function doorInteriorPoint(roomObj, inset = 12) {
      if (!roomObj) return null;
      const cx = roomObj.x + roomObj.w / 2;
      const cy = roomObj.y + roomObj.h / 2;
      const d = roomObj.door;
      if (!d) return { x: cx, y: cy };
      if (d.side === 'bottom') {
        const px = roomObj.x + roomObj.w * (d.pos != null ? d.pos : 0.5);
        return { x: px, y: roomObj.y + roomObj.h - inset };
      }
      if (d.side === 'top') {
        const px = roomObj.x + roomObj.w * (d.pos != null ? d.pos : 0.5);
        return { x: px, y: roomObj.y + inset };
      }
      if (d.side === 'left') {
        const py = roomObj.y + roomObj.h * (d.pos != null ? d.pos : 0.5);
        return { x: roomObj.x + inset, y: py };
      }
      if (d.side === 'right') {
        const py = roomObj.y + roomObj.h * (d.pos != null ? d.pos : 0.5);
        return { x: roomObj.x + roomObj.w - inset, y: py };
      }
      return { x: cx, y: cy };
    }

    function plainRouteTime(routeMeta) {
      if (!routeMeta) return '';
      const timeWords = routeMeta.seconds < 60
        ? 'under 1 min'
        : `${Math.round(routeMeta.seconds / 60)} min`;
      return `${routeMeta.meters} m, ${timeWords}`;
    }

    function displayRoomName(name) {
      return name === 'Other / Unspecified' ? 'Location not set' : name;
    }

    function buildRouteSvg(req) {
      const svg = document.createElementNS(ui.SVG_NS, 'svg');
      svg.setAttribute('role', 'img');
      svg.setAttribute('data-route-status', req.status.toLowerCase());

      const eq = store.getDevice(req.equipmentId) || { id: req.equipmentId, name: req.equipmentId, dept: req.dept, room: req.originRoom || 'Bed 4' };
      const originDept = req.originDept || eq.dept;
      const originRoomName = req.originRoom || eq.room;
      const originObj = findRoom(originDept, originRoomName);
      const hasDest = Boolean(req.destinationDept && req.destinationRoom);
      const destObj = hasDest ? findRoom(req.destinationDept, req.destinationRoom) : null;

      const isApproved = req.status === 'Approved';
      const isRejected = req.status === 'Rejected';
      const routeColor = isRejected ? 'var(--ink-3)' : 'var(--ink)';
      const isDashed = !isApproved;

      const margin = 16;
      const includedDepts = new Set();
      if (originObj && WARDS[originDept]) includedDepts.add(originDept);
      if (destObj && WARDS[destObj.dept]) includedDepts.add(destObj.dept);

      let box;
      if (includedDepts.size > 0) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        includedDepts.forEach(dName => {
          const w = WARDS[dName];
          minX = Math.min(minX, w.x);
          minY = Math.min(minY, w.y);
          maxX = Math.max(maxX, w.x + w.w);
          maxY = Math.max(maxY, w.y + w.h);
        });
        box = { x: minX - margin, y: minY - margin, w: (maxX - minX) + margin * 2, h: (maxY - minY) + margin * 2 };
      } else {
        box = { x: 0, y: 0, w: 720, h: 460 };
      }

      svg.setAttribute('viewBox', `${box.x} ${box.y} ${box.w} ${box.h}`);
      svg.setAttribute('aria-label', destObj ? `Route from ${displayRoomName(originRoomName)} to ${displayRoomName(req.destinationRoom)}` : `Origin room: ${displayRoomName(originRoomName)}`);

      const defs = svgEl('defs', {}, svg);
      const marker = svgEl('marker', {
        id: `rq-arrow-${req.id}`, viewBox: '0 0 10 10', refX: 8, refY: 5,
        markerWidth: 6, markerHeight: 6, orient: 'auto'
      }, defs);
      svgEl('path', { d: 'M1 1.5L9 5L1 8.5Z', fill: routeColor }, marker);

      // Only draw corridors, landmarks & rooms belonging to included wards (ZERO half-cut rooms at edge!)
      CORRIDORS.forEach(c => {
        const inside = c.x >= box.x - 1 && c.y >= box.y - 1 && c.x + c.w <= box.x + box.w + 1 && c.y + c.h <= box.y + box.h + 1;
        if (inside) {
          svgEl('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: 'var(--corridor)' }, svg);
        }
      });

      LANDMARKS.forEach(lm => {
        const inside = lm.x >= box.x && lm.y >= box.y && lm.x + lm.w <= box.x + box.w && lm.y + lm.h <= box.y + box.h;
        if (inside) {
          svgEl('rect', { x: lm.x, y: lm.y, width: lm.w, height: lm.h, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2 }, svg);
          svgTxt(lm.label, { x: lm.x + lm.w / 2, y: lm.y + lm.h / 2 + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: 'var(--ink-3)' }, svg);
        }
      });

      const scale = Math.max(12, Math.min(18, box.w / 46));
      const markerR = Math.max(6, Math.min(10, box.w * 0.011));
      const doorInset = Math.max(14, markerR + 6);

      ROOMS.filter(r => includedDepts.has(r.dept)).forEach(r => {
        const isStart = originObj && r.dept === originObj.dept && r.room === originObj.room;
        const isEnd = destObj && r.dept === destObj.dept && r.room === destObj.room;
        const isHolding = r.kind === 'holding';
        svgEl('rect', {
          x: r.x, y: r.y, width: r.w, height: r.h,
          fill: isStart || isEnd ? 'var(--room)' : (isHolding ? 'none' : 'var(--panel)'),
          stroke: isStart || isEnd ? routeColor : (isHolding ? 'var(--ink-2)' : 'var(--wall)'),
          'stroke-width': isStart || isEnd ? 3 : (isHolding ? 1.5 : 1.75),
          'stroke-dasharray': isHolding && !(isStart || isEnd) ? '5 4' : null,
          opacity: isStart || isEnd ? 1 : 0.85
        }, svg);

        // Room name + plain 12px role label ("Start" / "Destination") — NEVER a pill/button
        if (isStart || isEnd) {
          const roomLabel = displayRoomName(r.room);
          const roleText = isStart ? 'Start' : 'Destination';
          const doorAtTop = r.door && r.door.side === 'top';
          const labelY = doorAtTop ? r.y + r.h - 26 : r.y + scale + 10;
          const roleY = doorAtTop ? r.y + r.h - 10 : labelY + Math.max(14, scale * 0.92);
          svgTxt(roomLabel, {
            x: r.x + 10, y: labelY,
            'font-size': scale, 'font-weight': 700, fill: routeColor
          }, svg);
          svgTxt(roleText, {
            x: r.x + 10, y: roleY,
            'font-size': Math.max(12, scale * 0.78), 'font-weight': 600, fill: 'var(--ink-2)',
            'data-route-role-label': isStart ? 'start' : 'destination'
          }, svg);
        }
      });

      let routeMeta = null;
      if (originObj && destObj && originObj !== destObj) {
        const route = findPath(originObj.routeNode, destObj.routeNode);
        routeMeta = route;
        const startIn = doorInteriorPoint(originObj, doorInset);
        const endIn = doorInteriorPoint(destObj, doorInset);
        const fullPts = [startIn, ...route.points, endIn];
        // Arrowhead stops 6px short of the destination marker (+ marker radius)
        const pts = shortenPointsEnd(fullPts, markerR + 6);
        if (pts.length > 1) {
          const d = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
          svgEl('path', { d, fill: 'none', stroke: 'var(--route-halo)', 'stroke-width': Math.max(7, box.w * 0.008), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
          const pathAttrs = {
            d, fill: 'none', stroke: routeColor,
            'stroke-width': Math.max(2.8, box.w * 0.004),
            'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            'marker-end': `url(#rq-arrow-${req.id})`,
            'data-route-line': 'true',
            'data-dashed': String(isDashed)
          };
          if (isDashed) {
            pathAttrs['stroke-dasharray'] = `${Math.max(8, box.w * 0.01)} ${Math.max(6, box.w * 0.008)}`;
          }
          svgEl('path', pathAttrs, svg);
        }
        // Start filled dot inside origin room at its door
        svgEl('circle', {
          cx: startIn.x, cy: startIn.y, r: markerR,
          fill: routeColor, stroke: 'var(--room)', 'stroke-width': 2.2,
          'data-route-marker': 'start'
        }, svg);
        // End outlined marker inside destination room at its door
        svgEl('circle', {
          cx: endIn.x, cy: endIn.y, r: markerR,
          fill: 'var(--room)', stroke: routeColor, 'stroke-width': 2.6,
          'data-route-marker': 'destination'
        }, svg);
      } else if (originObj) {
        const startIn = doorInteriorPoint(originObj, doorInset);
        svgEl('circle', {
          cx: startIn.x, cy: startIn.y, r: markerR + 1,
          fill: routeColor, stroke: 'var(--room)', 'stroke-width': 2.4,
          'data-route-marker': 'start'
        }, svg);
      }

      return { svg, routeMeta, destObj, originDept, originRoomName };
    }

    function renderPreview() {
      const list = filteredSorted(tab);
      const req = selectedId ? (list.find(r => r.id === selectedId) || null) : null;
      const panel = q('#rq-preview-panel');
      if (!req) {
        panel.innerHTML = `<div class="rq-empty"><p class="rq-empty-title">No request selected</p><p class="rq-empty-text">Select a request to see its route.</p></div>`;
        return;
      }
      const eq = store.getDevice(req.equipmentId) || { id: req.equipmentId, name: req.equipmentId, dept: req.dept, room: req.originRoom || '—' };
      const { svg, routeMeta, destObj, originDept, originRoomName } = buildRouteSvg(req);
      const statText = plainRouteTime(routeMeta);

      let statusHtml = '';
      if (req.status === 'Approved') {
        statusHtml = `<div class="rq-pv-status">Approved</div>`;
      } else if (req.status === 'Rejected') {
        const storedReason = req.rejectReason && req.rejectReason !== 'No reason selected' ? req.rejectReason : '';
        const rejectedMsg = storedReason
          ? `Not moved. Request rejected. Reason: ${storedReason}`
          : 'Not moved. Request rejected.';
        statusHtml = `<div class="rq-pv-status is-rejected">${esc(rejectedMsg)}</div>`;
      }

      panel.innerHTML = `
        <div class="rq-pv-head">
          <div style="min-width:0">
            <h2 class="rq-pv-title">${esc(eq.name)} (${esc(req.id)})</h2>
            <p class="rq-pv-sub">${esc(destObj ? `${originDept}, ${originRoomName} to ${req.destinationDept}, ${req.destinationRoom}` : `${originDept}, ${originRoomName}`)}</p>
          </div>
          ${statText ? `<span class="rq-pv-stat"><svg width="14" height="14" aria-hidden="true"><use href="#i-route"></use></svg>${esc(statText)}</span>` : ''}
        </div>
        ${statusHtml}
        <div class="rq-pv-svg-wrap"></div>
        ${!destObj
          ? `<div class="rq-pv-note">Destination not set on this request. Showing the origin room only.</div>`
          : (req.isSampleRoute ? `<div class="rq-pv-sub">Sample origin and destination snapshot shown for prototype preview.</div>` : '')}
        <button type="button" class="rq-pv-open-map" id="rq-pv-open-map">
          <svg width="16" height="16"><use href="#i-pin"></use></svg>
          <span>Locate on Floor Map</span>
        </button>
      `;
      panel.querySelector('.rq-pv-svg-wrap').appendChild(svg);
      panel.querySelector('#rq-pv-open-map').addEventListener('click', () => window.MEDI_APP.locate(req.equipmentId));
    }

    function selectRequest(reqId, { focusCard = false, syncUrl = true } = {}) {
      selectedId = reqId || null;
      const cardsEl = q('#rq-cards');
      if (cardsEl) {
        let targetCard = null;
        cardsEl.querySelectorAll('.rq-card').forEach(c => {
          const active = c.dataset.reqCard === selectedId;
          c.classList.toggle('is-selected', active);
          c.setAttribute('aria-current', active ? 'true' : 'false');
          if (active) targetCard = c;
        });
        if (focusCard && targetCard) targetCard.focus();
      }
      if (syncUrl) window.MEDI_APP.syncRequestUrl(selectedId);
      renderPreview();
    }

    function applyRouteRequestId(reqId) {
      if (reqId) {
        const match = store.getState().requests.find(r => r.id === reqId);
        if (match) {
          tab = match.status;
          selectedId = match.id;
          return true;
        }
      }
      const first = filteredSorted(tab)[0];
      selectedId = first ? first.id : null;
      return false;
    }

    function render() {
      const s = store.getState();
      const counts = store.getCounts();

      q('#rq-role-note').textContent = s.user.role === 'Manager'
        ? `Signed in as ${s.user.name} (Manager). Managers review requests and cannot submit new ones.`
        : (s.user.role === 'Staff'
            ? `Signed in as ${s.user.name} (Staff). Requests are approved by a Senior Doctor or Manager.`
            : `Signed in as ${s.user.name} (Senior Doctor). You can review requests submitted by other people.`);

      setCountText(q('#tab-count-pending'), counts.pendingRequests);
      setCountText(q('#tab-count-approved'), counts.approvedRequests);
      setCountText(q('#tab-count-rejected'), counts.rejectedRequests);

      root.querySelectorAll('.rq-tab').forEach(btn => {
        const active = btn.dataset.tab === tab;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });

      const list = filteredSorted(tab);
      const prevSelectedId = selectedId;
      if (!list.length) {
        selectedId = null;
      } else if (!list.find(r => r.id === selectedId)) {
        selectedId = list[0].id;
      }
      if (selectedId !== prevSelectedId) {
        window.MEDI_APP.syncRequestUrl(selectedId);
      }

      const cardsEl = q('#rq-cards');
      if (!list.length) {
        const msg = tab === 'Pending'
          ? 'No pending requests. New ones appear here as they arrive.'
          : (tab === 'Approved' ? 'No approved requests yet. Open Pending to review waiting requests.' : 'No rejected requests yet. Open Pending to review waiting requests.');
        cardsEl.innerHTML = `<div class="rq-empty"><svg width="24" height="24" aria-hidden="true"><use href="#i-inbox"></use></svg><p class="rq-empty-title">${esc(msg)}</p></div>`;
        renderPreview();
        return;
      }

      const canApprove = store.canApproveRequests();

      cardsEl.innerHTML = list.map(req => {
        const eq = store.getDevice(req.equipmentId) || { id: req.equipmentId, name: req.equipmentId, room: req.originRoom || '—' };
        const isSelected = req.id === selectedId;
        const isOwn = req.requestedBy === s.user.username;
        const isArmed = armedRejectId === req.id;

        const priHtml = req.priority === 'Urgent'
          ? `<span class="rq-pri-urgent"><svg width="12" height="12" aria-hidden="true"><use href="#i-flag"></use></svg><span>Urgent</span></span>`
          : `<span class="rq-pri-normal">Normal</span>`;

        const originRoom = req.originRoom || eq.room;
        const routeLine = req.destinationRoom
          ? `<div class="rq-route-line"><span>${esc(originRoom)} to ${esc(req.destinationRoom)}</span>${req.isSampleRoute ? '<span class="rq-sample-inline">Sample</span>' : ''}</div>`
          : `<div class="rq-route-line"><span>Current room: ${esc(originRoom)}, destination not set</span></div>`;

        let actionHtml = '';
        if (req.status === 'Pending') {
          if (isOwn) {
            actionHtml = `
              <div class="rq-actions">
                <span class="rq-waiting">Waiting for another approver</span>
                <button type="button" class="rq-btn-locate" data-locate="${esc(req.equipmentId)}"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
              </div>
            `;
          } else if (!canApprove) {
            actionHtml = `
              <div class="rq-actions">
                <span class="rq-waiting">Waiting for Senior Doctor or Manager</span>
                <button type="button" class="rq-btn-locate" data-locate="${esc(req.equipmentId)}"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
              </div>
            `;
          } else {
            actionHtml = `
              <div class="rq-actions">
                <button type="button" class="rq-btn-approve" data-approve="${esc(req.id)}">Approve</button>
                <button type="button" class="rq-btn-reject${isArmed ? ' is-armed' : ''}" data-reject="${esc(req.id)}">${isArmed ? 'Tap again to confirm' : 'Reject'}</button>
                <button type="button" class="rq-btn-locate" data-locate="${esc(req.equipmentId)}"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
              </div>
              ${isArmed ? `
                <div class="rq-reject-reasons">
                  <div class="rq-rr-label">Choose a reason (optional), then tap confirm</div>
                  <div class="rq-rr-chips">
                    ${REJECT_REASONS.map(reason => `<button type="button" class="rq-rr-chip${armedReason === reason ? ' is-selected' : ''}" data-reason="${esc(reason)}">${esc(reason)}</button>`).join('')}
                  </div>
                </div>
              ` : ''}
            `;
          }
        } else {
          const extra = req.status === 'Rejected' && req.rejectReason && req.rejectReason !== 'No reason selected' ? `. Reason: ${req.rejectReason}` : '';
          actionHtml = `
            <div class="rq-decided-line">${esc(req.status)} by ${esc(req.decidedBy || 'Dr. Rao')}, ${esc(req.decidedAgo || 'just now')}${esc(extra)}</div>
            <div class="rq-actions">
              <button type="button" class="rq-btn-locate" data-locate="${esc(req.equipmentId)}" style="margin-left:0"><svg width="15" height="15"><use href="#i-pin"></use></svg><span>Locate</span></button>
            </div>
          `;
        }

        return `
          <article class="rq-card${isSelected ? ' is-selected' : ''}" data-req-card="${esc(req.id)}" tabindex="0" aria-current="${isSelected ? 'true' : 'false'}" aria-label="${esc(`${eq.name} (${req.id}), ${req.priority}, ${req.status}`)}">
            <div class="rq-card-top">
              <div>
                <h2 class="rq-eq-name"><button type="button" class="ink-link rq-eq-link" data-open-eq="${esc(req.equipmentId)}">${esc(eq.name)}</button></h2>
                <div class="rq-meta">
                  <button type="button" class="ink-link mono" data-open-eq="${esc(req.equipmentId)}">${esc(req.equipmentId)}</button>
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

      cardsEl.querySelectorAll('.rq-card').forEach(card => {
        card.addEventListener('click', e => {
          if (e.target.closest('button')) return;
          selectRequest(card.dataset.reqCard, { focusCard: false });
        });
        card.addEventListener('keydown', e => {
          if (e.target !== card) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            selectRequest(card.dataset.reqCard, { focusCard: false });
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const cards = Array.from(cardsEl.querySelectorAll('.rq-card'));
            const idx = cards.indexOf(card);
            if (idx === -1 || !cards.length) return;
            const nextIdx = e.key === 'ArrowDown'
              ? Math.min(cards.length - 1, idx + 1)
              : Math.max(0, idx - 1);
            const nextCard = cards[nextIdx];
            if (nextCard && nextCard !== card) {
              selectRequest(nextCard.dataset.reqCard, { focusCard: true });
            }
          }
        });
      });

      cardsEl.querySelectorAll('[data-open-eq]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          window.MEDI_APP.openDetail(btn.dataset.openEq);
        });
      });

      cardsEl.querySelectorAll('[data-locate]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          window.MEDI_APP.locate(btn.dataset.locate);
        });
      });

      cardsEl.querySelectorAll('[data-approve]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const reqId = btn.dataset.approve;
          const card = btn.closest('.rq-card');
          btn.disabled = true;
          collapseCard(card, () => {
            const res = store.approveRequest(reqId);
            if (!res.ok) showToast(res.error);
            else {
              const eq = store.getDevice(res.request.equipmentId);
              showToast(`Approved ${eq ? eq.name : res.request.equipmentId}`);
            }
            armedRejectId = null;
            armedReason = null;
          });
        });
      });

      cardsEl.querySelectorAll('[data-reject]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const reqId = btn.dataset.reject;
          if (armedRejectId === reqId) {
            const card = btn.closest('.rq-card');
            btn.disabled = true;
            const reason = armedReason;
            collapseCard(card, () => {
              const res = store.rejectRequest(reqId, reason);
              if (!res.ok) showToast(res.error);
              else {
                const eq = store.getDevice(res.request.equipmentId);
                showToast(`Rejected ${eq ? eq.name : res.request.equipmentId}`);
              }
              armedRejectId = null;
              armedReason = null;
            });
          } else {
            armedRejectId = reqId;
            armedReason = null;
            render();
          }
        });
      });

      cardsEl.querySelectorAll('[data-reason]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          armedReason = armedReason === btn.dataset.reason ? null : btn.dataset.reason;
          render();
        });
      });

      renderPreview();
    }

    root.querySelectorAll('.rq-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        tab = btn.dataset.tab;
        armedRejectId = null;
        armedReason = null;
        const first = filteredSorted(tab)[0];
        selectedId = first ? first.id : null;
        window.MEDI_APP.syncRequestUrl(selectedId);
        render();
      });
    });

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'reset') render();
    });

    window.MEDI_REQUESTS_API = {
      selectById(reqId) {
        const prevTab = tab;
        applyRouteRequestId(reqId);
        if (tab !== prevTab) {
          armedRejectId = null;
          armedReason = null;
          render();
        } else {
          selectRequest(selectedId, { focusCard: false, syncUrl: false });
        }
      }
    };

    applyRouteRequestId(opts.requestId);
    window.MEDI_APP.syncRequestUrl(selectedId);
    render();
    return () => {
      unsub();
      if (window.MEDI_REQUESTS_API) window.MEDI_REQUESTS_API = null;
    };
  };
})();
