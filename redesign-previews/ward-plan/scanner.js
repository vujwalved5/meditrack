/* ============================================================
   MediTrack — QR Scanner Interactive Flow ("Linoleum and Ink")
   Mirrors real actions & permission rules from app.js:
     - Available (Usable / Needs Maintenance) -> "Check out" -> Room Picker
     - Available (Out of Order) -> blocked (cannot check out)
     - In Use by signed-in user -> "Release equipment"
     - In Use by someone else -> who + since when + "View full history" (NO check-out)
     - Manual asset-ID entry (MT-ICU-003 format), validation on blur
     - Error states: camera permission denied, code not recognised, device not found
   ============================================================ */

(function () {
  const {
    DEPT_ROOMS,
    EQUIPMENT,
    getSemanticState,
    stateLabel,
    formatTimer
  } = window.WARD_DATA;

  const params = new URLSearchParams(window.location.search);
  const ASSET_ID_RE = /^MT-[A-Z]{2,4}-\d{3}$/i;

  const USERS = {
    'dr.mehta': { username: 'dr.mehta', role: 'Senior Doctor', initials: 'DM' },
    'dr.rao': { username: 'dr.rao', role: 'Manager', initials: 'DR' },
    'nurse.priya': { username: 'nurse.priya', role: 'Staff', initials: 'NP' }
  };

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    user: USERS[params.get('user')] || USERS['dr.mehta'],
    equipment: EQUIPMENT.map(e => ({ ...e })),
    selectedEqId: null,
    selectedRoom: null,
    lastReadValue: '',
    mode: params.get('state') || 'viewfinder',
    recentRooms: {
      'ICU': ['Bed 3', 'Bed 6', "Nurses' Station"],
      'General Ward': ['Room 102', 'Room 105', 'Equipment Store'],
      'Emergency': ['Bay 2', 'Resus Bay', 'Triage'],
      'Operation Theatre': ['Theatre 2', 'Recovery Room', 'Scrub Area'],
      'Maternity Ward': ['Labour Room 2', 'Delivery Room 2', 'NICU'],
      'Radiology': ['X-Ray Room', 'Ultrasound Room', 'Reporting Room']
    }
  };

  const $ = id => document.getElementById(id);

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('sc-toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 2800);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('sc-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
  }

  function syncUserUI() {
    $('sc-user-initials').textContent = state.user.initials;
    $('sc-user-label').textContent = state.user.username;
    $('sc-bd-user').textContent = state.user.username;
    $('sc-bd-role').textContent = state.user.role;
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

  function statusBadgeHtml(st) {
    return `<span class="sc-status-badge st-${st}">${statusGlyphHtml(st, 14)}<span>${stateLabel(st)}</span></span>`;
  }

  function formatSince(hoursAgo) {
    if (hoursAgo == null) return 'Unknown time';
    return `${formatTimer(hoursAgo)} ago`;
  }

  // Screen switcher (keeps viewfinder behind result card)
  function showScreen(mode) {
    state.mode = mode;
    $('sc-shell').dataset.mode = mode;
    $('sc-overlay').hidden = false;

    $('sc-viewfinder').hidden = !['viewfinder', 'result'].includes(mode);
    $('sc-result-sheet').hidden = mode !== 'result';
    $('sc-manual-screen').hidden = mode !== 'manual';
    $('sc-error-screen').hidden = !mode.startsWith('error-');
    $('sc-picker-screen').hidden = mode !== 'room-picker';
    $('sc-history-screen').hidden = mode !== 'history';

    if (mode === 'viewfinder') {
      $('sc-guide-status').hidden = false;
      $('sc-guide-status').textContent = 'Camera ready';
    } else if (mode === 'result') {
      $('sc-guide-status').hidden = true;
    }
  }

  function closeModal() {
    $('sc-overlay').hidden = true;
  }

  // Handle a scanned or manually submitted code (real app.js rules!)
  function handleDecodedValue(rawValue) {
    const trimmed = String(rawValue || '').trim();
    state.lastReadValue = trimmed;

    // 1. Check format first for non-matching QR codes (e.g. URLs, random strings)
    if (!ASSET_ID_RE.test(trimmed)) {
      renderUnrecognisedError(trimmed);
      showScreen('error-unrecognised');
      return;
    }

    // 2. Look up asset case-insensitively (mirrors app.js:3657)
    const eq = state.equipment.find(e => e.id.toLowerCase() === trimmed.toLowerCase());
    if (!eq) {
      renderNotFoundError(trimmed.toUpperCase());
      showScreen('error-notfound');
      return;
    }

    state.selectedEqId = eq.id;
    renderResultCard(eq);
    showScreen('result');
  }

  // (2) Result card (Available / Mine / Someone else / Out of Order)
  function renderResultCard(eq) {
    const st = getSemanticState(eq);
    const isAvailable = eq.status === 'Available';
    const isMine = eq.status === 'In Use' && eq.heldBy === state.user.username;
    const isOther = eq.status === 'In Use' && !isMine;
    const isOutOfOrder = isAvailable && eq.condition === 'Out of Order';

    let noticeHtml = '';
    let actionsHtml = '';

    if (isOutOfOrder) {
      // app.js:3675: Cannot check out an item that is Out of Order
      noticeHtml = `<div class="sc-res-notice is-fault">This device is marked Out of Order and cannot be checked out. Ask a Manager to review its condition after repair.</div>`;
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-history">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
        <button type="button" class="sc-btn-secondary" id="sc-res-scan-again">Scan another device</button>
      `;
    } else if (isAvailable) {
      // Available -> Check out opens Room Picker
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-checkout">Check out</button>
        <button type="button" class="sc-btn-secondary" id="sc-res-history">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
      `;
    } else if (isMine) {
      // In use by signed-in user -> Release equipment
      noticeHtml = `<div class="sc-res-notice">Checked out to you in <strong>${esc(eq.room)}</strong> since ${esc(formatSince(eq.hoursAgo))}.</div>`;
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-release">Release equipment</button>
        <button type="button" class="sc-btn-secondary" id="sc-res-history">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
      `;
    } else if (isOther) {
      // Held by someone else -> show who and since when + View full history; NO check-out button!
      noticeHtml = `<div class="sc-res-notice">In use by <strong>${esc(eq.heldBy || 'another staff member')}</strong> since ${esc(formatSince(eq.hoursAgo))} in <strong>${esc(eq.room)}</strong>. You cannot check out a device while someone else holds it.</div>`;
      actionsHtml = `
        <button type="button" class="sc-btn-primary" id="sc-res-history">
          <svg width="18" height="18"><use href="#i-history"></use></svg>
          <span>View full history</span>
        </button>
        <button type="button" class="sc-btn-secondary" id="sc-res-scan-again">Scan another device</button>
      `;
    }

    const holderVal = eq.heldBy ? esc(eq.heldBy) : 'Unassigned';
    const sinceVal = eq.status === 'In Use' ? formatSince(eq.hoursAgo) : (eq.lastSeenAt ? `Last seen ${eq.lastSeenAt}` : eq.room);

    $('sc-result-content').innerHTML = `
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
          <div class="sc-fact-value">${eq.status === 'In Use' ? holderVal : esc(eq.dept)}</div>
        </div>
        <div>
          <div class="sc-fact-label">${eq.status === 'In Use' ? 'Since' : 'Location'}</div>
          <div class="sc-fact-value">${esc(sinceVal)}</div>
        </div>
      </div>

      ${noticeHtml}

      <div class="sc-res-actions">${actionsHtml}</div>
    `;

    $('sc-res-close').addEventListener('click', () => showScreen('viewfinder'));
    const scanAgain = $('sc-res-scan-again');
    if (scanAgain) scanAgain.addEventListener('click', () => showScreen('viewfinder'));

    const histBtn = $('sc-res-history');
    if (histBtn) histBtn.addEventListener('click', () => {
      renderHistory(eq);
      showScreen('history');
    });

    const checkoutBtn = $('sc-res-checkout');
    if (checkoutBtn) checkoutBtn.addEventListener('click', () => {
      renderRoomPicker(eq);
      showScreen('room-picker');
    });

    const releaseBtn = $('sc-res-release');
    if (releaseBtn) releaseBtn.addEventListener('click', () => {
      eq.status = 'Available';
      eq.heldBy = null;
      eq.hoursAgo = null;
      eq.lastSeenRoom = eq.room;
      eq.locationKind = 'last_seen';
      eq.lastSeenAt = 'just now';
      showToast(`${eq.id} released. Audit log updated.`);
      renderResultCard(eq);
    });
  }

  // (3) Manual Entry validation (runs on blur + submit)
  function validateManualInput() {
    const input = $('sc-manual-input');
    const errEl = $('sc-manual-error');
    const raw = input.value.trim();

    if (!raw) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      errEl.textContent = 'Enter an asset ID, for example MT-ICU-003.';
      errEl.hidden = false;
      return false;
    }

    if (!ASSET_ID_RE.test(raw)) {
      input.classList.add('is-invalid');
      input.setAttribute('aria-invalid', 'true');
      errEl.textContent = `Use the format MT-ICU-003 (department code and three digits). "${raw}" does not match.`;
      errEl.hidden = false;
      return false;
    }

    input.classList.remove('is-invalid');
    input.setAttribute('aria-invalid', 'false');
    errEl.hidden = true;
    errEl.textContent = '';
    return true;
  }

  // (4) Errors — plain, direct, say what happened and how to fix it (no apologising)
  function renderPermissionError() {
    $('sc-error-header').textContent = 'Camera blocked';
    $('sc-error-body').innerHTML = `
      <span class="sc-error-icon" aria-hidden="true">
        <svg width="26" height="26"><use href="#i-camera-off"></use></svg>
      </span>
      <h3 class="sc-error-title">Camera permission denied</h3>
      <p class="sc-error-text">MediTrack cannot open the camera until browser permission is allowed on this device.</p>
      <ol class="sc-steps-list">
        <li>Open your browser site settings for this page.</li>
        <li>Change <strong>Camera</strong> to <strong>Allow</strong>.</li>
        <li>Reload the page to scan again.</li>
      </ol>
      <div class="sc-error-actions">
        <button type="button" class="sc-btn-primary" id="sc-err-manual">
          <svg width="20" height="20"><use href="#i-keyboard"></use></svg>
          <span>Type the asset ID instead</span>
        </button>
        <button type="button" class="sc-btn-secondary" id="sc-err-retry">Try camera again</button>
      </div>
    `;
    $('sc-err-manual').addEventListener('click', openManualScreen);
    $('sc-err-retry').addEventListener('click', () => showScreen('viewfinder'));
  }

  function renderUnrecognisedError(readValue) {
    $('sc-error-header').textContent = 'Code not recognised';
    $('sc-error-body').innerHTML = `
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
    $('sc-err-rescan').addEventListener('click', () => showScreen('viewfinder'));
    $('sc-err-manual').addEventListener('click', openManualScreen);
  }

  function renderNotFoundError(idValue) {
    $('sc-error-header').textContent = 'Device not found';
    $('sc-error-body').innerHTML = `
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
    $('sc-err-edit').addEventListener('click', () => {
      $('sc-manual-input').value = idValue;
      openManualScreen();
    });
    $('sc-err-rescan').addEventListener('click', () => showScreen('viewfinder'));
  }

  // (5) Room Picker (matches DEPT_ROOMS in app.js / data.js)
  function renderRoomPicker(eq) {
    const rooms = DEPT_ROOMS[eq.dept] || ['Other / Unspecified'];
    state.selectedRoom = null;

    const gridHtml = rooms.map(room => {
      const occCount = state.equipment.filter(e => e.dept === eq.dept && e.room === room && e.status === 'In Use').length;
      const isHolding = room === 'Other / Unspecified';
      const sub = isHolding
        ? 'Location unknown'
        : (occCount ? `${occCount} active` : 'Open');
      return `
        <button type="button" class="sc-room-btn${isHolding ? ' is-holding' : ''}" data-room="${esc(room)}" aria-pressed="false">
          <span class="sc-room-name">${esc(room)}</span>
          <span class="sc-room-sub">${esc(sub)}</span>
        </button>
      `;
    }).join('');

    $('sc-picker-body').innerHTML = `
      <div class="sc-picker-device">
        <div class="sc-res-name" style="font-size:16px">${esc(eq.name)}</div>
        <div class="sc-res-id">${esc(eq.id)}, ${esc(eq.dept)}</div>
      </div>
      <div class="sc-fact-label" style="margin:0">Select room to check out to</div>
      <div class="sc-room-grid">${gridHtml}</div>
      <div class="sc-picker-foot">
        <button type="button" class="sc-btn-primary" id="sc-picker-confirm" disabled>Check out to room</button>
      </div>
    `;

    const confirmBtn = $('sc-picker-confirm');
    $('sc-picker-body').querySelectorAll('.sc-room-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedRoom = btn.dataset.room;
        $('sc-picker-body').querySelectorAll('.sc-room-btn').forEach(b => {
          const active = b.dataset.room === state.selectedRoom;
          b.classList.toggle('is-selected', active);
          b.setAttribute('aria-pressed', String(active));
        });
        confirmBtn.disabled = false;
        confirmBtn.textContent = `Check out to ${state.selectedRoom}`;
      });
    });

    confirmBtn.addEventListener('click', () => {
      if (!state.selectedRoom) return;
      eq.status = 'In Use';
      eq.heldBy = state.user.username;
      eq.room = state.selectedRoom;
      eq.hoursAgo = 0.01;
      eq.locationKind = 'checked_out';
      showToast(`${eq.id} checked out to ${state.selectedRoom}.`);
      renderResultCard(eq);
      showScreen('result');
    });
  }

  // (6) Full History
  function renderHistory(eq) {
    const events = [];
    if (eq.status === 'In Use') {
      events.push({
        action: `Checked out to ${eq.room}`,
        meta: `${eq.heldBy || 'Staff'}, ${formatSince(eq.hoursAgo)}`
      });
    } else if (eq.lastSeenRoom) {
      events.push({
        action: eq.locationKind === 'holding' ? 'Moved to Other / Unspecified' : `Returned near ${eq.lastSeenRoom}`,
        meta: `${eq.dept}, ${eq.lastSeenAt || 'earlier'}`
      });
    }
    if (eq.condition !== 'Usable') {
      events.push({
        action: `Condition updated to ${eq.condition}`,
        meta: 'Logged by Manager review'
      });
    }
    events.push(
      { action: 'Routine inspection logged', meta: `Condition recorded as Usable, ${eq.dept}` },
      { action: 'Asset registered in MediTrack', meta: `${eq.id}, assigned to ${eq.dept}` }
    );

    $('sc-history-body').innerHTML = `
      <div class="sc-picker-device" style="margin-bottom:8px">
        <div class="sc-res-name" style="font-size:16px">${esc(eq.name)}</div>
        <div class="sc-res-id">${esc(eq.id)}</div>
      </div>
      ${events.map(ev => `
        <div class="sc-hist-row">
          <div class="sc-hist-action">${esc(ev.action)}</div>
          <div class="sc-hist-meta">${esc(ev.meta)}</div>
        </div>
      `).join('')}
    `;
  }

  function openManualScreen() {
    $('sc-manual-error').hidden = true;
    $('sc-manual-input').classList.remove('is-invalid');
    showScreen('manual');
    setTimeout(() => $('sc-manual-input').focus(), 40);
  }

  // Jump helper for URL params + desktop backdrop switcher
  function jumpToState(key) {
    if (key === 'viewfinder') return showScreen('viewfinder');
    if (key === 'manual') return openManualScreen();
    if (key === 'error-permission') { renderPermissionError(); return showScreen('error-permission'); }
    if (key === 'error-unrecognised') { renderUnrecognisedError('https://vendor.example/tag/99482'); return showScreen('error-unrecognised'); }
    if (key === 'error-notfound') { renderNotFoundError('MT-ICU-999'); return showScreen('error-notfound'); }
    if (key === 'result-available') return handleDecodedValue('MT-ICU-001');
    if (key === 'result-mine') return handleDecodedValue('MT-ICU-003');
    if (key === 'result-other') return handleDecodedValue('MT-ICU-007');
    if (key === 'result-fault') return handleDecodedValue('MT-RD-008');
    if (key === 'room-picker') {
      const eq = state.equipment.find(e => e.id === 'MT-ICU-001');
      if (eq) { state.selectedEqId = eq.id; renderRoomPicker(eq); showScreen('room-picker'); }
      return;
    }
    if (key === 'history') {
      const eq = state.equipment.find(e => e.id === 'MT-ICU-007');
      if (eq) { state.selectedEqId = eq.id; renderHistory(eq); showScreen('history'); }
      return;
    }
    showScreen('viewfinder');
  }

  // Wire UI events
  $('sc-btn-close').addEventListener('click', closeModal);
  $('sc-manual-close').addEventListener('click', closeModal);
  $('sc-error-close').addEventListener('click', closeModal);
  $('sc-picker-close').addEventListener('click', closeModal);
  $('sc-history-close').addEventListener('click', closeModal);
  $('sc-reopen-modal').addEventListener('click', () => showScreen('viewfinder'));
  $('sc-desktop-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  $('sc-btn-to-manual').addEventListener('click', openManualScreen);
  $('sc-manual-back').addEventListener('click', () => showScreen('viewfinder'));
  $('sc-manual-camera').addEventListener('click', () => showScreen('viewfinder'));

  $('sc-picker-back').addEventListener('click', () => {
    const eq = state.equipment.find(e => e.id === state.selectedEqId);
    if (eq) renderResultCard(eq);
    showScreen('result');
  });
  $('sc-history-back').addEventListener('click', () => {
    const eq = state.equipment.find(e => e.id === state.selectedEqId);
    if (eq) renderResultCard(eq);
    showScreen('result');
  });

  $('sc-manual-input').addEventListener('blur', validateManualInput);
  $('sc-manual-form').addEventListener('submit', e => {
    e.preventDefault();
    if (!validateManualInput()) return;
    handleDecodedValue($('sc-manual-input').value);
  });

  document.querySelectorAll('.sc-bd-chip').forEach(btn => {
    btn.addEventListener('click', () => jumpToState(btn.dataset.jump));
  });

  $('sc-overlay').addEventListener('click', e => {
    if (e.target.id === 'sc-overlay' && window.innerWidth >= 761) closeModal();
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModal();
  });

  // Init
  applyTheme(state.theme);
  syncUserUI();
  jumpToState(state.mode);
})();
