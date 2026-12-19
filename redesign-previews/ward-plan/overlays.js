/* ============================================================
   MediTrack — Shared Overlays ("Linoleum and Ink")
   1. Ctrl+K Search / Locate Palette (devices, rooms, people)
   2. QR Scanner (viewfinder, manual ID entry, errors, result card)
   3. Room Picker (tap-the-bed mini-plan scoped to DEPT_ROOMS)
   4. Request Equipment dialog (Staff & Senior Doctor)
   All actions mutate window.MEDI_STORE directly.
   ============================================================ */

(function () {
  const { DEPT_ROOMS, stateLabel, formatTimer } = window.WARD_DATA;
  const { ROOMS, findPath, findRoom } = window.WARD_BLUEPRINT;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, svgEl, svgTxt, statusColorVar, statusTintVar, statusGlyphHtml, drawStatusGlyphSvg, statusBadgeHtml, showToast } = ui;

  const ASSET_ID_RE = /^MT-[A-Z]{2,4}-\d{3}$/i;

  // ============================================================
  // 1. CTRL+K LOCATE PALETTE
  // ============================================================
  let locateItems = [];
  let locateIndex = 0;

  function openLocate() {
    const modal = document.getElementById('locate-modal');
    const origin = store.getState().you;
    document.getElementById('locate-origin-label').textContent = `${origin.dept}, ${origin.room}`;
    const inp = document.getElementById('locate-input');
    inp.value = '';
    locateIndex = 0;
    modal.hidden = false;
    renderLocateResults('');
    setTimeout(() => inp.focus(), 20);
  }

  function closeLocate() {
    document.getElementById('locate-modal').hidden = true;
  }

  function renderLocateResults(query) {
    const s = store.getState();
    const q = String(query || '').trim().toLowerCase();
    const matches = s.equipment.filter(eq => {
      if (!q) return true;
      return eq.id.toLowerCase().includes(q)
        || eq.name.toLowerCase().includes(q)
        || eq.room.toLowerCase().includes(q)
        || eq.dept.toLowerCase().includes(q)
        || (eq.heldBy && eq.heldBy.toLowerCase().includes(q));
    }).slice(0, 12);

    locateItems = matches;
    if (locateIndex >= matches.length) locateIndex = 0;

    const listEl = document.getElementById('locate-results');
    if (!matches.length) {
      listEl.innerHTML = `<div class="locate-empty">No equipment, room, or person matches "${esc(query)}". Try an asset ID like MT-ICU-003.</div>`;
      return;
    }

    listEl.innerHTML = matches.map((eq, idx) => {
      const st = store.getEffectiveSemanticState(eq);
      const ro = findRoom(eq.dept, eq.room);
      const path = ro && ro.routeNode ? findPath(s.you.node, ro.routeNode) : { meters: 0, seconds: 0 };
      return `
        <button type="button" class="locate-row ${idx === locateIndex ? 'active' : ''}" role="option" aria-selected="${idx === locateIndex}" data-loc-eq="${esc(eq.id)}">
          <div>
            <div class="alert-title"><span class="mono">${esc(eq.id)}</span> ${esc(eq.name)}</div>
            <div class="alert-meta">${esc(eq.dept)}, ${esc(eq.room)}${eq.heldBy ? `, ${esc(eq.heldBy)}` : ''}</div>
          </div>
          <div style="text-align:right;flex-shrink:0">
            ${statusBadgeHtml(st)}
            <div class="mono-sm" style="margin-top:2px">${path.meters} m</div>
          </div>
        </button>
      `;
    }).join('');

    listEl.querySelectorAll('[data-loc-eq]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeLocate();
        window.MEDI_APP.locate(btn.dataset.locEq);
      });
    });
  }

  // ============================================================
  // 2. QR SCANNER OVERLAY
  // ============================================================
  let scSelectedEqId = null;

  function showScanScreen(mode) {
    document.getElementById('sc-shell').dataset.mode = mode;
    document.getElementById('sc-overlay').hidden = false;
    document.getElementById('sc-viewfinder').hidden = !['viewfinder', 'result'].includes(mode);
    document.getElementById('sc-result-sheet').hidden = mode !== 'result';
    document.getElementById('sc-manual-screen').hidden = mode !== 'manual';
    document.getElementById('sc-error-screen').hidden = !mode.startsWith('error-');

    const guide = document.getElementById('sc-guide-status');
    if (mode === 'viewfinder') {
      guide.hidden = false;
      guide.textContent = 'Camera ready';
    } else if (mode === 'result') {
      guide.hidden = true;
    }
  }

  function openScanner(mode = 'viewfinder') {
    if (mode === 'manual') {
      openManualScreen();
      return;
    }
    showScanScreen(mode);
  }

  function closeScanner() {
    document.getElementById('sc-overlay').hidden = true;
  }

  function openManualScreen() {
    const inp = document.getElementById('sc-manual-input');
    const err = document.getElementById('sc-manual-error');
    err.hidden = true;
    inp.classList.remove('is-invalid');
    inp.removeAttribute('aria-invalid');
    showScanScreen('manual');
    setTimeout(() => inp.focus(), 40);
  }

  function validateManualInput() {
    const inp = document.getElementById('sc-manual-input');
    const err = document.getElementById('sc-manual-error');
    const raw = inp.value.trim();
    if (!raw) {
      inp.classList.add('is-invalid');
      inp.setAttribute('aria-invalid', 'true');
      err.textContent = 'Enter an asset ID, for example MT-ICU-002.';
      err.hidden = false;
      return false;
    }
    if (!ASSET_ID_RE.test(raw)) {
      inp.classList.add('is-invalid');
      inp.setAttribute('aria-invalid', 'true');
      err.textContent = `Use the format MT-ICU-002 (department code and three digits). "${raw}" does not match.`;
      err.hidden = false;
      return false;
    }
    inp.classList.remove('is-invalid');
    inp.setAttribute('aria-invalid', 'false');
    err.hidden = true;
    err.textContent = '';
    return true;
  }

  function handleDecodedValue(rawValue) {
    const trimmed = String(rawValue || '').trim();
    if (!ASSET_ID_RE.test(trimmed)) {
      renderUnrecognisedError(trimmed);
      showScanScreen('error-unrecognised');
      return;
    }
    const eq = store.getState().equipment.find(e => e.id.toLowerCase() === trimmed.toLowerCase());
    if (!eq) {
      renderNotFoundError(trimmed.toUpperCase());
      showScanScreen('error-notfound');
      return;
    }
    scSelectedEqId = eq.id;
    renderScanResult(eq);
    showScanScreen('result');
  }

  function renderUnrecognisedError(readValue) {
    document.getElementById('sc-error-header').textContent = 'Code not recognised';
    document.getElementById('sc-error-body').innerHTML = `
      <span class="sc-error-icon" aria-hidden="true">
        <svg width="26" height="26"><use href="#i-alert"></use></svg>
      </span>
      <h3 class="sc-error-title">Code not recognised</h3>
      <p class="sc-error-text">This QR label is not a MediTrack asset ID. Scan the hospital equipment label formatted like <span class="mono">MT-ICU-003</span>.</p>
      <div class="sc-read-box">
        <div class="sc-read-label">What was read</div>
        <div class="sc-read-value">${esc(readValue || '(empty code)')}</div>
      </div>
      <div class="sc-error-actions">
        <button type="button" class="sc-btn-primary" id="sc-err-rescan">Scan again</button>
        <button type="button" class="sc-btn-secondary" id="sc-err-manual">Type the asset ID instead</button>
      </div>
    `;
    document.getElementById('sc-err-rescan').addEventListener('click', () => showScanScreen('viewfinder'));
    document.getElementById('sc-err-manual').addEventListener('click', openManualScreen);
  }

  function renderNotFoundError(idValue) {
    document.getElementById('sc-error-header').textContent = 'Device not found';
    document.getElementById('sc-error-body').innerHTML = `
      <span class="sc-error-icon is-fault" aria-hidden="true">
        <svg width="26" height="26"><use href="#i-alert"></use></svg>
      </span>
      <h3 class="sc-error-title">Device not found</h3>
      <p class="sc-error-text">No registered device matches this asset ID. Check the digits on the equipment label or contact a Manager if the label is new.</p>
      <div class="sc-read-box">
        <div class="sc-read-label">Asset ID checked</div>
        <div class="sc-read-value">${esc(idValue)}</div>
      </div>
      <div class="sc-error-actions">
        <button type="button" class="sc-btn-primary" id="sc-err-edit">Edit asset ID</button>
        <button type="button" class="sc-btn-secondary" id="sc-err-rescan">Scan again</button>
      </div>
    `;
    document.getElementById('sc-err-edit').addEventListener('click', () => {
      document.getElementById('sc-manual-input').value = idValue;
      openManualScreen();
    });
    document.getElementById('sc-err-rescan').addEventListener('click', () => showScanScreen('viewfinder'));
  }

  function formatSince(eq) {
    const sec = store.getElapsedSeconds(eq);
    if (sec == null) return eq.hoursAgo != null ? `${formatTimer(eq.hoursAgo)} ago` : 'Unknown time';
    return `${formatTimer(sec / 3600)} ago`;
  }

  function renderScanResult(eq) {
    const user = store.getState().user;
    const st = store.getEffectiveSemanticState(eq);
    const isAvailable = eq.status === 'Available';
    const isMine = eq.status === 'In Use' && eq.heldBy === user.username;
    const isOther = eq.status === 'In Use' && !isMine;
    const isOutOfOrder = eq.condition === 'Out of Order';

    let noticeHtml = '';
    let actionsHtml = '';

    if (isOutOfOrder) {
      noticeHtml = `<div class="sc-res-notice is-fault">This device is marked Out of Order and cannot be checked out. Ask a Manager to review its condition after repair.</div>`;
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-detail">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
        <button type="button" class="sc-btn-secondary" id="sc-res-scan-again">Scan another device</button>
      `;
    } else if (isAvailable) {
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-checkout">Check out</button>
        <button type="button" class="sc-btn-secondary" id="sc-res-detail">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
      `;
    } else if (isMine || user.role === 'Manager') {
      noticeHtml = `<div class="sc-res-notice">${isMine ? 'Checked out to you' : `In use by <strong>${esc(eq.heldBy || 'another user')}</strong>`} in <strong>${esc(eq.room)}</strong> since ${esc(formatSince(eq))}.</div>`;
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-release">Release equipment</button>
        <button type="button" class="sc-btn-secondary" id="sc-res-detail">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
      `;
    } else if (isOther) {
      noticeHtml = `<div class="sc-res-notice">In use by <strong>${esc(eq.heldBy || 'another staff member')}</strong> since ${esc(formatSince(eq))} in <strong>${esc(eq.room)}</strong>. You cannot check out a device while someone else holds it.</div>`;
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-request">Request equipment</button>
        <button type="button" class="sc-btn-secondary" id="sc-res-detail">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
      `;
    }

    const holderVal = eq.heldBy ? eq.heldBy : 'Unassigned';
    const sinceVal = eq.status === 'In Use' ? formatSince(eq) : (eq.lastSeenAt ? `Last seen ${eq.lastSeenAt}` : eq.room);

    document.getElementById('sc-result-content').innerHTML = `
      <div class="sc-res-head">
        <span class="sc-prod-icon" aria-hidden="true">
          <svg width="24" height="24"><use href="#${esc(eq.icon || 'pt-monitor')}"></use></svg>
        </span>
        <div class="sc-res-title-wrap">
          <h2 class="sc-res-name">${esc(eq.name)}</h2>
          <div class="sc-res-id">${esc(eq.id)}</div>
        </div>
        <button type="button" class="sc-icon-btn" id="sc-res-close" aria-label="Close result">
          <svg width="20" height="20"><use href="#i-close"></use></svg>
        </button>
      </div>
      <div class="sc-res-facts">
        <div>
          <div class="sc-fact-label">Status</div>
          <div>${statusBadgeHtml(st)}</div>
        </div>
        <div>
          <div class="sc-fact-label">Condition</div>
          <div class="sc-fact-value">${esc(eq.condition)}</div>
        </div>
        <div>
          <div class="sc-fact-label">${eq.status === 'In Use' ? 'Held by' : 'Department'}</div>
          <div class="sc-fact-value">${eq.status === 'In Use' ? esc(holderVal) : esc(eq.dept)}</div>
        </div>
        <div>
          <div class="sc-fact-label">${eq.status === 'In Use' ? 'Since' : 'Location'}</div>
          <div class="sc-fact-value">${esc(sinceVal)}</div>
        </div>
      </div>
      ${noticeHtml}
      <div class="sc-res-actions">${actionsHtml}</div>
    `;

    document.getElementById('sc-res-close').addEventListener('click', () => showScanScreen('viewfinder'));
    const scanAgain = document.getElementById('sc-res-scan-again');
    if (scanAgain) scanAgain.addEventListener('click', () => showScanScreen('viewfinder'));

    const detailBtn = document.getElementById('sc-res-detail');
    if (detailBtn) {
      detailBtn.addEventListener('click', () => {
        closeScanner();
        window.MEDI_APP.openDetail(eq.id);
      });
    }

    const checkoutBtn = document.getElementById('sc-res-checkout');
    if (checkoutBtn) {
      checkoutBtn.addEventListener('click', () => {
        closeScanner();
        openRoomPicker(eq.id, { locateAfter: true });
      });
    }

    const releaseBtn = document.getElementById('sc-res-release');
    if (releaseBtn) {
      releaseBtn.addEventListener('click', () => {
        const res = store.releaseDevice(eq.id);
        if (!res.ok) { showToast(res.error); return; }
        showToast(`${eq.id} released. Audit log updated.`);
        renderScanResult(store.getDevice(eq.id));
      });
    }

    const reqBtn = document.getElementById('sc-res-request');
    if (reqBtn) {
      reqBtn.addEventListener('click', () => {
        closeScanner();
        openRequestModal(eq.id);
      });
    }
  }

  // ============================================================
  // 3. ROOM PICKER (Tap-the-bed mini-plan scoped to DEPT_ROOMS)
  // ============================================================
  let rpAssetId = null;
  let rpSelectedRoom = null;
  let rpOptions = {};
  let rpRenderedRooms = [];

  function buildDeptLayout(dept) {
    if (dept === 'Emergency') {
      return {
        viewH: 368,
        aisles: [{ x: 158, y: 8, w: 44, h: 352 }],
        rooms: [
          { room: 'Triage', x: 6, y: 8, w: 152, h: 80, fixture: 'desk', door: { side: 'right', pos: 0.58, w: 26, open: true } },
          { room: 'Equipment Store', x: 202, y: 8, w: 152, h: 80, kind: 'store', door: { side: 'left', pos: 0.62, w: 24, swing: 'in' } },
          { room: 'Resus Bay', x: 6, y: 88, w: 152, h: 94, fixture: 'trolley', door: { side: 'right', pos: 0.56, w: 28, open: true } },
          { room: 'Trauma Room', x: 202, y: 88, w: 152, h: 94, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 28, open: true } },
          { room: 'Bay 1', x: 6, y: 182, w: 152, h: 89, fixture: 'trolley', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { room: 'Bay 2', x: 202, y: 182, w: 152, h: 89, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 26, open: true } },
          { room: 'Bay 3', x: 6, y: 271, w: 152, h: 89, fixture: 'trolley', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { room: 'Bay 4', x: 202, y: 271, w: 152, h: 89, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 26, open: true } }
        ]
      };
    }
    if (dept === 'ICU') {
      return {
        viewH: 432,
        aisles: [{ x: 158, y: 66, w: 44, h: 358 }],
        rooms: [
          { room: "Nurses' Station", x: 6, y: 8, w: 348, h: 58, kind: 'station', door: { side: 'bottom', x1: 158, x2: 202, open: true } },
          { room: 'Bed 1', x: 6, y: 66, w: 152, h: 72, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 5', x: 202, y: 66, w: 152, h: 72, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 2', x: 6, y: 138, w: 152, h: 72, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 6', x: 202, y: 138, w: 152, h: 72, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 3', x: 6, y: 210, w: 152, h: 72, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 7', x: 202, y: 210, w: 152, h: 72, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 4', x: 6, y: 282, w: 152, h: 72, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.55, w: 26, open: true } },
          { room: 'Bed 8', x: 202, y: 282, w: 152, h: 72, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.55, w: 26, open: true } },
          { room: 'Equipment Store', x: 6, y: 358, w: 348, h: 66, kind: 'store', door: { side: 'top', x1: 158, x2: 202, open: true } }
        ]
      };
    }
    if (dept === 'General Ward') {
      return {
        viewH: 348,
        aisles: [{ x: 154, y: 8, w: 52, h: 332 }],
        rooms: [
          { room: "Nurses' Station", x: 6, y: 8, w: 148, h: 68, kind: 'station', door: { side: 'right', pos: 0.62, w: 22, open: true } },
          { room: 'Equipment Store', x: 206, y: 8, w: 148, h: 68, kind: 'store', door: { side: 'left', pos: 0.62, w: 22, open: true } },
          { room: 'Corridor', x: 154, y: 76, w: 52, h: 264, kind: 'corridor-room' },
          { room: 'Room 101', x: 6, y: 76, w: 148, h: 88, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 102', x: 206, y: 76, w: 148, h: 88, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 103', x: 6, y: 164, w: 148, h: 88, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 104', x: 206, y: 164, w: 148, h: 88, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 24, swing: 'in' } },
          { room: 'Room 105', x: 6, y: 252, w: 148, h: 88, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 24, swing: 'in' } }
        ]
      };
    }
    if (dept === 'Operation Theatre') {
      return {
        viewH: 300,
        aisles: [{ x: 158, y: 8, w: 44, h: 284 }],
        rooms: [
          { room: 'Scrub Area', x: 6, y: 8, w: 152, h: 76, fixture: 'scrub', door: { side: 'right', pos: 0.58, w: 24, open: true } },
          { room: 'Equipment Store', x: 202, y: 8, w: 152, h: 76, kind: 'store', door: { side: 'left', pos: 0.62, w: 24, swing: 'in' } },
          { room: 'Theatre 1', x: 6, y: 84, w: 152, h: 104, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 28, swing: 'in' } },
          { room: 'Theatre 2', x: 202, y: 84, w: 152, h: 104, fixture: 'op-table', door: { side: 'left', pos: 0.56, w: 28, swing: 'in' } },
          { room: 'Theatre 3', x: 6, y: 188, w: 152, h: 104, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 28, swing: 'in' } },
          { room: 'Recovery Room', x: 202, y: 188, w: 152, h: 104, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 28, open: true } }
        ]
      };
    }
    if (dept === 'Maternity Ward') {
      return {
        viewH: 368,
        aisles: [{ x: 158, y: 8, w: 44, h: 352 }],
        rooms: [
          { room: 'Labour Room 1', x: 6, y: 8, w: 152, h: 90, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Labour Room 2', x: 202, y: 8, w: 152, h: 90, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Delivery Room 1', x: 6, y: 98, w: 152, h: 94, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Delivery Room 2', x: 202, y: 98, w: 152, h: 94, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { room: 'Post-natal Bay', x: 6, y: 192, w: 152, h: 90, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { room: 'NICU', x: 202, y: 192, w: 152, h: 90, fixture: 'nicu', door: { side: 'left', pos: 0.56, w: 26, open: true } },
          { room: 'Equipment Store', x: 6, y: 286, w: 348, h: 74, kind: 'store', door: { side: 'top', x1: 158, x2: 202, open: true } }
        ]
      };
    }
    return {
      viewH: 292,
      aisles: [{ x: 158, y: 8, w: 44, h: 276 }],
      rooms: [
        { room: 'X-Ray Room', x: 6, y: 8, w: 152, h: 98, fixture: 'xray', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'CT Suite', x: 202, y: 8, w: 152, h: 98, fixture: 'ct', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'Ultrasound Room', x: 6, y: 106, w: 152, h: 98, fixture: 'ultrasound', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'Reporting Room', x: 202, y: 106, w: 152, h: 98, fixture: 'desk', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
        { room: 'Equipment Store', x: 6, y: 210, w: 348, h: 74, kind: 'store', door: { side: 'top', x1: 158, x2: 202, open: true } }
      ]
    };
  }

  function rpDrawDoor(parent, room) {
    const d = room.door;
    if (!d) return;
    if (d.side === 'bottom' && d.x1 != null) {
      svgEl('line', { x1: d.x1, y1: room.y + room.h, x2: d.x2, y2: room.y + room.h, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      return;
    }
    if (d.side === 'top' && d.x1 != null) {
      svgEl('line', { x1: d.x1, y1: room.y, x2: d.x2, y2: room.y, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
      return;
    }
    const dw = d.w || 24;
    const cy = room.y + room.h * (d.pos || 0.56);
    const y1 = cy - dw / 2;
    const y2 = cy + dw / 2;
    if (d.side === 'right') {
      const x = room.x + room.w;
      svgEl('line', { x1: x, y1, x2: x, y2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
    } else if (d.side === 'left') {
      const x = room.x;
      svgEl('line', { x1: x, y1, x2: x, y2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
    }
  }

  function rpDrawFixture(parent, r, isOccupied) {
    if (r.isBed) {
      const isLeft = r.headwall === 'left';
      const hwX = isLeft ? r.x + 2 : r.x + r.w - 9;
      svgEl('rect', { x: hwX, y: r.y + 8, width: 7, height: r.h - 16, rx: 1, fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.75 }, parent);
      const bw = 42, bh = 26;
      const bx = isLeft ? hwX + 9 : hwX - 2 - bw;
      svgEl('rect', {
        x: bx, y: r.y + 24, width: bw, height: bh, rx: 3,
        fill: isOccupied ? 'var(--fixture)' : 'none',
        stroke: 'var(--ink-3)', 'stroke-width': 1.15,
        'stroke-dasharray': isOccupied ? null : '4 3',
        opacity: isOccupied ? 0.55 : 0.85
      }, parent);
      return;
    }
    if (!r.fixture) return;
    const cx = r.x + r.w / 2;
    const fy = r.y + 28;
    const op = isOccupied ? 0.45 : 0.75;
    svgEl('rect', {
      x: cx - 20, y: fy, width: 40, height: 26, rx: 3,
      fill: isOccupied ? 'var(--fixture)' : 'none',
      stroke: 'var(--ink-3)', 'stroke-width': 1.1,
      'stroke-dasharray': isOccupied ? null : '4 3',
      opacity: op
    }, parent);
  }

  function openRoomPicker(assetId, options = {}) {
    const eq = store.getDevice(assetId);
    if (!eq) return;
    if (eq.condition === 'Out of Order') {
      showToast('This device is marked Out of Order and cannot be checked out.');
      return;
    }
    rpAssetId = eq.id;
    rpSelectedRoom = null;
    rpOptions = options;
    document.getElementById('rp-overlay').hidden = false;
    renderRoomPicker();
  }

  function closeRoomPicker() {
    document.getElementById('rp-overlay').hidden = true;
    rpAssetId = null;
    rpSelectedRoom = null;
  }

  function renderRoomPicker() {
    const eq = store.getDevice(rpAssetId);
    if (!eq) return;
    const s = store.getState();
    const projState = store.getEffectiveSemanticState({ ...eq, status: 'In Use', hoursAgo: 0.05, baseSeconds: 30, timerStartedAtMs: Date.now() });

    document.getElementById('rp-title').textContent = `Where is ${eq.name} going?`;
    document.getElementById('rp-sub').innerHTML = `<span class="mono">${esc(eq.id)}</span>, ${esc(eq.dept)}`;

    const recents = s.recentRooms[eq.dept] || [];
    const recWrap = document.getElementById('rp-recents-chips');
    recWrap.innerHTML = recents.map(room => {
      const active = rpSelectedRoom === room;
      return `<button type="button" class="rp-chip${active ? ' is-selected' : ''}" data-recent="${esc(room)}" aria-pressed="${active}">${esc(room)}</button>`;
    }).join('');
    recWrap.querySelectorAll('.rp-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const occ = s.equipment.filter(e => e.dept === eq.dept && e.room === btn.dataset.recent && e.id !== eq.id && e.status === 'In Use');
        if (occ.length) {
          showToast(`${btn.dataset.recent} is occupied by ${occ[0].name}. Choose a free room.`);
          return;
        }
        rpSelectedRoom = btn.dataset.recent;
        renderRoomPicker();
      });
    });

    const unkBtn = document.getElementById('rp-unknown-btn');
    const unkSelected = rpSelectedRoom === 'Other / Unspecified';
    unkBtn.classList.toggle('is-selected', unkSelected);
    unkBtn.setAttribute('aria-pressed', String(unkSelected));

    const confirmBtn = document.getElementById('rp-btn-confirm');
    if (rpSelectedRoom) {
      confirmBtn.disabled = false;
      confirmBtn.textContent = eq.status === 'In Use' ? `Move to ${rpSelectedRoom}` : `Check out to ${rpSelectedRoom}`;
    } else {
      confirmBtn.disabled = true;
      confirmBtn.textContent = 'Select a room';
    }

    const layout = buildDeptLayout(eq.dept);
    const svg = document.getElementById('rp-plan-svg');
    svg.innerHTML = '';
    svg.setAttribute('viewBox', `0 0 360 ${layout.viewH}`);
    svg.setAttribute('aria-label', `${eq.dept} mini-plan for choosing a room`);

    const aisleG = svgEl('g', {}, svg);
    layout.aisles.forEach(a => svgEl('rect', { x: a.x, y: a.y, width: a.w, height: a.h, fill: 'var(--corridor)' }, aisleG));

    const roomG = svgEl('g', {}, svg);
    const doorG = svgEl('g', {}, svg);
    const topG = svgEl('g', {}, svg);
    rpRenderedRooms = [];

    layout.rooms.forEach(r => {
      const occ = s.equipment.filter(e => e.dept === eq.dept && e.room === r.room && e.id !== eq.id && e.status === 'In Use');
      const isOccupied = occ.length > 0;
      const isSelected = rpSelectedRoom === r.room;
      rpRenderedRooms.push({ ...r, occupied: isOccupied });

      const g = svgEl('g', {
        class: `rp-room-g${isOccupied ? ' is-occupied' : ''}${isSelected ? ' is-selected' : ''}`,
        'data-room': r.room,
        tabindex: isOccupied ? '-1' : '0',
        role: 'button',
        'aria-disabled': isOccupied ? 'true' : 'false',
        'aria-pressed': isSelected ? 'true' : 'false',
        'aria-label': isOccupied ? `${r.room}, occupied by ${occ[0].name}` : `${r.room}${isSelected ? ', selected' : ', free'}`
      }, roomG);

      const fill = isOccupied
        ? 'var(--corridor)'
        : (isSelected ? 'var(--room)' : (r.kind === 'station' || r.kind === 'store' ? 'var(--panel)' : 'var(--room)'));

      svgEl('rect', {
        x: r.x, y: r.y, width: r.w, height: r.h,
        fill,
        stroke: isOccupied ? 'var(--ink-3)' : (isSelected ? 'var(--ink)' : 'var(--wall)'),
        'stroke-width': isSelected ? 2.5 : (isOccupied ? 1.5 : 2.2),
        'stroke-dasharray': isOccupied ? '5 3' : null
      }, g);

      if (r.kind === 'corridor-room') {
        svgTxt('Corridor', {
          x: r.x + r.w / 2, y: r.y + r.h / 2,
          'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700,
          fill: isOccupied ? 'var(--ink-3)' : 'var(--ink)',
          transform: `rotate(-90 ${r.x + r.w / 2} ${r.y + r.h / 2})`
        }, g);
      } else {
        rpDrawDoor(doorG, r);
        rpDrawFixture(g, r, isOccupied);

        const labelX = r.isBed && r.headwall === 'right' ? r.x + r.w - 14 : (r.isBed ? r.x + 14 : r.x + 10);
        const anchor = r.isBed && r.headwall === 'right' ? 'end' : 'start';
        svgTxt(r.room, {
          x: labelX, y: r.y + 19,
          'text-anchor': anchor, 'font-size': 12.2, 'font-weight': 700,
          fill: isOccupied ? 'var(--ink-3)' : 'var(--ink)'
        }, g);

        if (isOccupied) {
          const holdLabel = occ.length > 1 ? `${occ[0].name} +${occ.length - 1}` : occ[0].name;
          svgTxt(holdLabel.length > 18 ? holdLabel.slice(0, 17) + '…' : holdLabel, {
            x: r.isBed && r.headwall === 'left' ? r.x + 14 : r.x + 10,
            y: r.y + r.h - 12,
            'font-size': 11, 'font-weight': 600, fill: 'var(--ink-3)'
          }, g);
        } else if (isSelected) {
          svgEl('rect', {
            x: r.x + 1.5, y: r.y + 1.5, width: r.w - 3, height: r.h - 3,
            fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5
          }, topG);
          const bx = r.isBed && r.headwall === 'left' ? r.x + 14 : r.x + 10;
          const by = r.y + r.h - 30;
          const label = stateLabel(projState);
          const bw = Math.min(r.w - 20, label.length * 7.2 + 34);
          svgEl('rect', {
            x: bx, y: by, width: bw, height: 22, rx: 4,
            fill: statusTintVar(projState), stroke: statusColorVar(projState), 'stroke-width': 1.25
          }, topG);
          drawStatusGlyphSvg(topG, projState, bx + 11, by + 11, 12);
          svgTxt(label, {
            x: bx + 21, y: by + 15,
            'font-size': 11, 'font-weight': 700, fill: 'var(--ink)'
          }, topG);
        } else {
          svgTxt('Free', {
            x: labelX, y: r.y + r.h - 12,
            'text-anchor': anchor, 'font-size': 11, 'font-weight': 500, fill: 'var(--ink-2)'
          }, g);
        }
      }

      g.addEventListener('click', () => {
        if (isOccupied) {
          showToast(`${r.room} is occupied by ${occ[0].name}. Choose a free room.`);
          return;
        }
        rpSelectedRoom = r.room;
        renderRoomPicker();
      });

      g.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (!isOccupied) {
            rpSelectedRoom = r.room;
            renderRoomPicker();
          }
        }
      });
    });
  }

  function confirmRoomPicker() {
    const id = rpAssetId;
    const room = rpSelectedRoom;
    const opts = rpOptions;
    if (!id || !room) return;
    const res = store.checkoutDevice(id, room);
    if (!res.ok) {
      showToast(res.error);
      return;
    }
    closeRoomPicker();
    showToast(`${id} checked out to ${room}.`);
    if (typeof opts.onConfirmed === 'function') {
      opts.onConfirmed(res.device);
    } else if (opts.locateAfter !== false) {
      window.MEDI_APP.locate(id);
    }
  }

  // ============================================================
  // 4. REQUEST EQUIPMENT MODAL
  // ============================================================
  let rqModalEqId = null;
  let rqModalPriority = 'Normal';

  function openRequestModal(eqId) {
    const eq = store.getDevice(eqId);
    if (!eq) return;
    if (!store.canSubmitRequests()) {
      showToast('Managers review requests and cannot submit new ones.');
      return;
    }
    rqModalEqId = eq.id;
    rqModalPriority = 'Normal';
    document.getElementById('req-modal-device-summary').innerHTML = `
      Requesting <strong>${esc(eq.name)}</strong> (<span class="mono">${esc(eq.id)}</span>) currently in <strong>${esc(eq.dept)}, ${esc(eq.room)}</strong>${eq.heldBy ? ` held by ${esc(eq.heldBy)}` : ''}.
    `;
    document.getElementById('req-modal-note').value = '';
    document.getElementById('req-modal-error').hidden = true;
    document.querySelectorAll('[data-req-pri]').forEach(b => {
      const act = b.dataset.reqPri === 'Normal';
      b.classList.toggle('is-active', act);
      b.setAttribute('aria-checked', String(act));
    });
    document.getElementById('request-modal').hidden = false;
    setTimeout(() => document.getElementById('req-modal-note').focus(), 20);
  }

  function closeRequestModal() {
    document.getElementById('request-modal').hidden = true;
    rqModalEqId = null;
  }

  // ============================================================
  // INIT ALL OVERLAYS ONCE
  // ============================================================
  function init() {
    // Locate
    document.getElementById('btn-close-locate').addEventListener('click', closeLocate);
    document.getElementById('locate-modal').addEventListener('click', e => {
      if (e.target.id === 'locate-modal') closeLocate();
    });
    document.getElementById('locate-input').addEventListener('input', e => {
      locateIndex = 0;
      renderLocateResults(e.target.value);
    });
    document.getElementById('locate-input').addEventListener('keydown', e => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        locateIndex = Math.min(locateItems.length - 1, locateIndex + 1);
        renderLocateResults(e.target.value);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        locateIndex = Math.max(0, locateIndex - 1);
        renderLocateResults(e.target.value);
      } else if (e.key === 'Enter' && locateItems[locateIndex]) {
        e.preventDefault();
        const id = locateItems[locateIndex].id;
        closeLocate();
        window.MEDI_APP.locate(id);
      }
    });

    // Scanner
    document.getElementById('sc-btn-close').addEventListener('click', closeScanner);
    document.getElementById('sc-manual-close').addEventListener('click', closeScanner);
    document.getElementById('sc-error-close').addEventListener('click', closeScanner);
    document.getElementById('sc-btn-to-manual').addEventListener('click', openManualScreen);
    document.getElementById('sc-manual-back').addEventListener('click', () => showScanScreen('viewfinder'));
    document.getElementById('sc-manual-camera').addEventListener('click', () => showScanScreen('viewfinder'));
    document.getElementById('sc-manual-input').addEventListener('blur', validateManualInput);
    document.getElementById('sc-manual-form').addEventListener('submit', e => {
      e.preventDefault();
      if (!validateManualInput()) return;
      handleDecodedValue(document.getElementById('sc-manual-input').value);
    });
    document.getElementById('sc-overlay').addEventListener('click', e => {
      if (e.target.id === 'sc-overlay' && window.innerWidth >= 761) closeScanner();
    });

    // Room Picker
    document.getElementById('rp-unknown-btn').addEventListener('click', () => {
      rpSelectedRoom = 'Other / Unspecified';
      renderRoomPicker();
    });
    document.getElementById('rp-btn-confirm').addEventListener('click', confirmRoomPicker);
    document.getElementById('rp-btn-cancel').addEventListener('click', closeRoomPicker);
    document.getElementById('rp-btn-close').addEventListener('click', closeRoomPicker);
    document.getElementById('rp-overlay').addEventListener('click', e => {
      if (e.target.id === 'rp-overlay') closeRoomPicker();
    });

    // Request modal
    document.getElementById('req-modal-close').addEventListener('click', closeRequestModal);
    document.getElementById('req-modal-cancel').addEventListener('click', closeRequestModal);
    document.getElementById('request-modal').addEventListener('click', e => {
      if (e.target.id === 'request-modal') closeRequestModal();
    });
    document.querySelectorAll('[data-req-pri]').forEach(btn => {
      btn.addEventListener('click', () => {
        rqModalPriority = btn.dataset.reqPri;
        document.querySelectorAll('[data-req-pri]').forEach(b => {
          const act = b.dataset.reqPri === rqModalPriority;
          b.classList.toggle('is-active', act);
          b.setAttribute('aria-checked', String(act));
        });
      });
    });
    document.getElementById('req-modal-form').addEventListener('submit', e => {
      e.preventDefault();
      const note = document.getElementById('req-modal-note').value.trim();
      const err = document.getElementById('req-modal-error');
      const res = store.submitRequest({
        equipmentId: rqModalEqId,
        note,
        priority: rqModalPriority
      });
      if (!res.ok) {
        err.textContent = res.error;
        err.hidden = false;
        return;
      }
      closeRequestModal();
      showToast(`Request ${res.request.id} submitted for ${res.request.equipmentId}.`);
    });

    // Escape closes top overlay
    window.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      if (!document.getElementById('request-modal').hidden) closeRequestModal();
      else if (!document.getElementById('rp-overlay').hidden) closeRoomPicker();
      else if (!document.getElementById('sc-overlay').hidden) closeScanner();
      else if (!document.getElementById('locate-modal').hidden) closeLocate();
    });
  }

  window.MEDI_OVERLAYS = {
    init,
    openLocate,
    closeLocate,
    openScanner,
    closeScanner,
    openRoomPicker,
    closeRoomPicker,
    openRequestModal,
    closeRequestModal
  };
})();
