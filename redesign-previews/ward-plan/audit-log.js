/* ============================================================
   MediTrack — Audit Log Engine ("Linoleum and Ink")
   Uses ONLY the exact actions logged by app.js today:
     - Checked Out (populates Room)
     - Released
     - Condition Changed (status mark)
     - Request Submitted
     - Request Approved
     - Request Rejected
     - Added new equipment "..." (MT-...)
   Access: Manager and Senior Doctor only.
   ============================================================ */

(function () {
  const { DEPARTMENTS } = window.WARD_DATA;
  const params = new URLSearchParams(window.location.search);

  const USERS = {
    'Manager': { name: 'Dr. Rao', initials: 'DR', role: 'Manager' },
    'Senior Doctor': { name: 'Dr. Mehta', initials: 'DM', role: 'Senior Doctor' },
    'Staff': { name: 'Nurse Priya', initials: 'NP', role: 'Staff' }
  };

  // Real sample entries using ONLY app.js action strings & real rooms
  const LOG_ENTRIES = [
    { id: 18, equipmentId: 'MT-ICU-003', device: 'Ventilator C', dept: 'ICU', action: 'Checked Out', room: 'Bed 4', person: 'dr.mehta', absTime: '19 Dec, 18:14', relTime: '38m ago', daysAgo: 0 },
    { id: 17, equipmentId: 'MT-ICU-003', device: 'Ventilator C', dept: 'ICU', action: 'Request Submitted', room: null, person: 'dr.rajeev', absTime: '19 Dec, 18:10', relTime: '42m ago', daysAgo: 0 },
    { id: 16, equipmentId: 'MT-RD-008', device: 'Portable Monitor B', dept: 'Radiology', action: 'Condition Changed', statusHint: 'fault', room: null, person: 'dr.rao', absTime: '19 Dec, 16:40', relTime: '2h ago', daysAgo: 0 },
    { id: 15, equipmentId: 'MT-MW-006', device: 'Birthing Bed A', dept: 'Maternity Ward', action: 'Request Submitted', room: null, person: 'nurse.deepa', absTime: '19 Dec, 15:52', relTime: '3h ago', daysAgo: 0 },
    { id: 14, equipmentId: 'MT-ICU-005', device: 'Syringe Pump A', dept: 'ICU', action: 'Checked Out', room: 'Bed 4', person: 'nurse.priya', absTime: '19 Dec, 15:30', relTime: '3h ago', daysAgo: 0 },
    { id: 13, equipmentId: 'MT-EM-006', device: 'Crash Cart B', dept: 'Emergency', action: 'Checked Out', room: 'Trauma Room', person: 'dr.rajeev', absTime: '19 Dec, 14:45', relTime: '4h ago', daysAgo: 0 },
    { id: 12, equipmentId: 'MT-OT-007', device: 'Infusion Pump C', dept: 'Operation Theatre', action: 'Request Submitted', room: null, person: 'dr.anand', absTime: '19 Dec, 14:20', relTime: '4h ago', daysAgo: 0 },
    { id: 11, equipmentId: 'MT-ICU-008', device: 'Patient Monitor B', dept: 'ICU', action: 'Condition Changed', statusHint: 'due', room: null, person: 'dr.rao', absTime: '19 Dec, 12:08', relTime: '6h ago', daysAgo: 0 },
    { id: 10, equipmentId: 'MT-OT-001', device: 'Anaesthesia Machine A', dept: 'Operation Theatre', action: 'Checked Out', room: 'Theatre 1', person: 'dr.sharma', absTime: '19 Dec, 11:30', relTime: '7h ago', daysAgo: 0 },
    { id: 9, equipmentId: 'MT-RD-001', device: 'Portable X-Ray Unit A', dept: 'Radiology', action: 'Checked Out', room: 'X-Ray Room', person: 'tech.arjun', absTime: '19 Dec, 10:15', relTime: '8h ago', daysAgo: 0 },
    { id: 8, equipmentId: 'MT-ICU-002', device: 'Infusion Pump A', dept: 'ICU', action: 'Request Approved', room: null, person: 'dr.rao', absTime: '19 Dec, 09:40', relTime: '9h ago', daysAgo: 0 },
    { id: 7, equipmentId: 'MT-EM-003', device: 'Portable Monitor', dept: 'Emergency', action: 'Request Rejected', room: null, person: 'dr.rao', absTime: '18 Dec, 22:12', relTime: '20h ago', daysAgo: 1 },
    { id: 6, equipmentId: 'MT-GW-006', device: 'Hospital Bed A', dept: 'General Ward', action: 'Checked Out', room: 'Room 101', person: 'nurse.sunita', absTime: '17 Dec, 18:00', relTime: '2d ago', daysAgo: 2 },
    { id: 5, equipmentId: 'MT-GW-011', device: 'Nebulizer A', dept: 'General Ward', action: 'Condition Changed', statusHint: 'due', room: null, person: 'dr.rao', absTime: '17 Dec, 14:22', relTime: '2d ago', daysAgo: 2 },
    { id: 4, equipmentId: 'MT-ICU-001', device: 'Ventilator A', dept: 'ICU', action: 'Released', room: null, person: 'dr.mehta', absTime: '16 Dec, 16:05', relTime: '3d ago', daysAgo: 3 },
    { id: 3, equipmentId: 'MT-MW-001', device: 'Foetal Monitor A', dept: 'Maternity Ward', action: 'Checked Out', room: 'Labour Room 1', person: 'nurse.deepa', absTime: '15 Dec, 09:18', relTime: '4d ago', daysAgo: 4 },
    { id: 2, equipmentId: 'MT-RD-009', device: 'Oxygen Concentrator B', dept: 'Radiology', action: 'Added new equipment "Oxygen Concentrator B" (MT-RD-009)', room: null, person: 'dr.rao', absTime: '11 Dec, 11:02', relTime: '8d ago', daysAgo: 8 },
    { id: 1, equipmentId: 'MT-OT-013', device: 'Suction Unit C', dept: 'Operation Theatre', action: 'Condition Changed', statusHint: 'due', room: null, person: 'dr.rao', absTime: '02 Dec, 15:44', relTime: '17d ago', daysAgo: 17 }
  ];

  const ACTION_OPTIONS = [
    'Checked Out',
    'Released',
    'Condition Changed',
    'Request Submitted',
    'Request Approved',
    'Request Rejected',
    'Added new equipment'
  ];

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    role: USERS[params.get('role')] ? params.get('role') : 'Manager',
    viewState: params.get('state') || 'ready', // ready | loading | error
    filters: {
      search: params.get('q') || '',
      person: params.get('person') || 'all',
      action: params.get('action') || 'all',
      dept: params.get('dept') || 'all',
      date: params.get('date') || 'all'
    }
  };

  const $ = id => document.getElementById(id);

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('al-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('al-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    $('al-menu-theme').textContent = state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  }

  // Mandatory status shape marks ONLY for status/condition/fault rows
  function statusMarkHtml(hint) {
    if (!hint) return '';
    if (hint === 'fault') {
      return `<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><path d="M8 1L15 8L8 15L1 8Z" fill="var(--st-fault)"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
    }
    if (hint === 'due') {
      return `<svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" style="flex-shrink:0"><path d="M8 2L14.5 13.5H1.5Z" fill="var(--st-due)"></path><path d="M8 6.1v3.2" stroke="var(--on-due)" stroke-width="1.6" stroke-linecap="round"></path><circle cx="8" cy="11.3" r="0.85" fill="var(--on-due)"></circle></svg>`;
    }
    return '';
  }

  function populateFilterDropdowns() {
    const people = [...new Set(LOG_ENTRIES.map(e => e.person))].sort();
    const personOpts = `<option value="all">All people</option>` + people.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
    const actionOpts = `<option value="all">All actions</option>` + ACTION_OPTIONS.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
    const deptOpts = `<option value="all">All departments</option>` + DEPARTMENTS.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');

    $('al-f-person').innerHTML = personOpts;
    $('al-m-person').innerHTML = personOpts;
    $('al-f-action').innerHTML = actionOpts;
    $('al-m-action').innerHTML = actionOpts;
    $('al-f-dept').innerHTML = deptOpts;
    $('al-m-dept').innerHTML = deptOpts;
  }

  function syncFilterInputs() {
    $('al-f-search').value = state.filters.search;
    $('al-f-person').value = state.filters.person;
    $('al-f-action').value = state.filters.action;
    $('al-f-dept').value = state.filters.dept;
    $('al-f-date').value = state.filters.date;

    $('al-m-search').value = state.filters.search;
    $('al-m-person').value = state.filters.person;
    $('al-m-action').value = state.filters.action;
    $('al-m-dept').value = state.filters.dept;
    $('al-m-date').value = state.filters.date;
  }

  function clearFilters() {
    state.filters = { search: '', person: 'all', action: 'all', dept: 'all', date: 'all' };
    syncFilterInputs();
    render();
  }

  function filteredRows() {
    const q = state.filters.search.trim().toLowerCase();
    return LOG_ENTRIES.filter(row => {
      if (q && !`${row.device} ${row.equipmentId}`.toLowerCase().includes(q)) return false;
      if (state.filters.person !== 'all' && row.person !== state.filters.person) return false;
      if (state.filters.action !== 'all' && !row.action.startsWith(state.filters.action)) return false;
      if (state.filters.dept !== 'all' && row.dept !== state.filters.dept) return false;
      if (state.filters.date === 'today' && row.daysAgo !== 0) return false;
      if (state.filters.date === '7' && row.daysAgo > 7) return false;
      if (state.filters.date === '30' && row.daysAgo > 30) return false;
      return true;
    });
  }

  function renderChips() {
    const active = [];
    if (state.filters.search.trim()) active.push({ key: 'search', label: `Search: ${state.filters.search.trim()}` });
    if (state.filters.person !== 'all') active.push({ key: 'person', label: `Person: ${state.filters.person}` });
    if (state.filters.action !== 'all') active.push({ key: 'action', label: `Action: ${state.filters.action}` });
    if (state.filters.dept !== 'all') active.push({ key: 'dept', label: `Dept: ${state.filters.dept}` });
    if (state.filters.date !== 'all') {
      const dateLabels = { today: 'Today', '7': 'Last 7 days', '30': 'Last 30 days' };
      active.push({ key: 'date', label: `Date: ${dateLabels[state.filters.date]}` });
    }

    $('al-chips-bar').hidden = active.length === 0;
    $('al-chips').innerHTML = active.map(c => `
      <span class="al-chip">
        <span>${esc(c.label)}</span>
        <button type="button" class="al-chip-x" data-remove="${c.key}" aria-label="Remove ${esc(c.label)} filter">
          <svg width="12" height="12"><use href="#i-close"></use></svg>
        </button>
      </span>
    `).join('');

    $('al-chips').querySelectorAll('[data-remove]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.remove;
        state.filters[k] = k === 'search' ? '' : 'all';
        syncFilterInputs();
        render();
      });
    });
  }

  function openDetail(row) {
    window.location.href = `equipment-detail.html?id=${encodeURIComponent(row.equipmentId)}`;
  }

  function render() {
    const u = USERS[state.role];
    $('al-user-initials').textContent = u.initials;
    $('al-user-name').textContent = u.name;
    document.querySelectorAll('[data-role]').forEach(b => b.classList.toggle('is-active', b.dataset.role === state.role));

    // Staff cannot open the audit log or Insights
    const allowed = state.role === 'Manager' || state.role === 'Senior Doctor';
    document.querySelectorAll('[data-nav-insights]').forEach(el => { el.hidden = !allowed; });
    $('al-blocked').hidden = allowed;
    $('al-workspace').hidden = !allowed;
    if (!allowed) return;

    renderChips();

    const tbody = $('al-tbody');
    const mobileList = $('al-mobile-list');
    const stateBox = $('al-state-box');
    const tableWrap = $('al-table-wrap');

    // Loading state: skeleton rows
    if (state.viewState === 'loading') {
      $('al-count-sub').textContent = 'Loading entries';
      stateBox.hidden = true;
      tableWrap.style.display = '';
      mobileList.style.display = '';
      tbody.innerHTML = Array.from({ length: 8 }).map(() => `
        <tr class="al-skel-row">
          <td><span class="al-skel-bar" style="width:76%"></span></td>
          <td><span class="al-skel-bar" style="width:68%"></span></td>
          <td><span class="al-skel-bar" style="width:82%"></span></td>
          <td><span class="al-skel-bar" style="width:52%"></span></td>
          <td><span class="al-skel-bar" style="width:64%"></span></td>
          <td><span class="al-skel-bar" style="width:70%"></span></td>
        </tr>
      `).join('');
      mobileList.innerHTML = Array.from({ length: 6 }).map(() => `
        <div class="al-m-row"><span class="al-skel-bar" style="width:65%;margin-bottom:6px"></span><span class="al-skel-bar" style="width:45%"></span></div>
      `).join('');
      return;
    }

    // Error state with Retry
    if (state.viewState === 'error') {
      $('al-count-sub').textContent = 'Could not load log';
      tableWrap.style.display = 'none';
      mobileList.style.display = 'none';
      stateBox.hidden = false;
      stateBox.innerHTML = `
        <h2 class="al-state-title">Could not load the audit log</h2>
        <p class="al-state-text">The server did not return the activity history. Check your connection and try again.</p>
        <button type="button" class="al-btn-primary" id="al-retry-btn">Retry</button>
      `;
      $('al-retry-btn').addEventListener('click', () => {
        state.viewState = 'ready';
        render();
      });
      return;
    }

    const rows = filteredRows();
    $('al-count-sub').textContent = rows.length === 1 ? '1 entry' : `${rows.length} entries`;

    // Empty state
    if (!rows.length) {
      tableWrap.style.display = 'none';
      mobileList.style.display = 'none';
      stateBox.hidden = false;
      stateBox.innerHTML = `
        <h2 class="al-state-title">Nothing matches these filters</h2>
        <p class="al-state-text">Remove a filter or clear all filters to see the full log.</p>
        <button type="button" class="al-btn-primary" id="al-empty-clear">Clear filters</button>
      `;
      $('al-empty-clear').addEventListener('click', clearFilters);
      return;
    }

    stateBox.hidden = true;
    tableWrap.style.display = '';
    mobileList.style.display = '';

    // Desktop table rows (40px dense)
    tbody.innerHTML = rows.map(row => `
      <tr class="al-row" tabindex="0" data-eq="${esc(row.equipmentId)}" data-room="${esc(row.room || '')}">
        <td class="al-time-cell" title="${esc(row.relTime)}">${esc(row.absTime)}</td>
        <td title="${esc(row.action)}"><span class="al-action-inner">${statusMarkHtml(row.statusHint)}<span>${esc(row.action)}</span></span></td>
        <td class="al-device-cell">
          <span class="al-device-name">${esc(row.device)}</span>
          <span class="al-device-id">${esc(row.equipmentId)}</span>
        </td>
        <td>${row.room ? esc(row.room) : '—'}</td>
        <td>${esc(row.person)}</td>
        <td class="al-dept-td">
          <span>${esc(row.dept)}</span>
          <button type="button" class="al-locate-hover" data-locate="${esc(row.equipmentId)}">
            <svg width="12" height="12"><use href="#i-pin"></use></svg>
            <span>Locate</span>
          </button>
        </td>
      </tr>
    `).join('');

    tbody.querySelectorAll('.al-row').forEach(tr => {
      tr.addEventListener('click', e => {
        if (e.target.closest('[data-locate]')) return;
        const eqId = tr.dataset.eq;
        showToast(`Opening Equipment Detail for ${eqId}`);
        window.location.href = `equipment-detail.html?id=${encodeURIComponent(eqId)}`;
      });
      tr.addEventListener('keydown', e => {
        if (e.key === 'Enter') openDetail({ equipmentId: tr.dataset.eq });
      });
    });

    tbody.querySelectorAll('[data-locate]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        showToast(`Locating ${btn.dataset.locate} on Floor Map`);
      });
    });

    // Mobile two-line rows
    mobileList.innerHTML = rows.map(row => `
      <button type="button" class="al-m-row" data-eq="${esc(row.equipmentId)}">
        <span class="al-m-line1">
          ${statusMarkHtml(row.statusHint)}
          <span>${esc(row.action.length > 26 ? 'Added equipment' : row.action)}, ${esc(row.device)}</span>
        </span>
        <span class="al-m-line2">
          <span>${row.room ? esc(row.room) : '—'}</span>
          <span>${esc(row.person)}</span>
          <span class="mono">${esc(row.absTime)}</span>
        </span>
      </button>
    `).join('');

    mobileList.querySelectorAll('.al-m-row').forEach(btn => {
      btn.addEventListener('click', () => openDetail({ equipmentId: btn.dataset.eq }));
    });
  }

  // Wire desktop filter controls
  $('al-f-search').addEventListener('input', e => { state.filters.search = e.target.value; syncFilterInputs(); render(); });
  $('al-f-person').addEventListener('change', e => { state.filters.person = e.target.value; syncFilterInputs(); render(); });
  $('al-f-action').addEventListener('change', e => { state.filters.action = e.target.value; syncFilterInputs(); render(); });
  $('al-f-dept').addEventListener('change', e => { state.filters.dept = e.target.value; syncFilterInputs(); render(); });
  $('al-f-date').addEventListener('change', e => { state.filters.date = e.target.value; syncFilterInputs(); render(); });
  $('al-clear-filters').addEventListener('click', clearFilters);

  // Mobile filter sheet
  $('al-open-filters').addEventListener('click', () => { $('al-filter-sheet').hidden = false; });
  $('al-close-filters').addEventListener('click', () => { $('al-filter-sheet').hidden = true; });
  $('al-filter-sheet').addEventListener('click', e => { if (e.target.id === 'al-filter-sheet') $('al-filter-sheet').hidden = true; });
  $('al-m-apply').addEventListener('click', () => {
    state.filters.search = $('al-m-search').value;
    state.filters.person = $('al-m-person').value;
    state.filters.action = $('al-m-action').value;
    state.filters.dept = $('al-m-dept').value;
    state.filters.date = $('al-m-date').value;
    syncFilterInputs();
    $('al-filter-sheet').hidden = true;
    render();
  });
  $('al-m-clear').addEventListener('click', () => {
    clearFilters();
    $('al-filter-sheet').hidden = true;
  });

  // Menu / Role / Theme
  const openMenu = () => { $('al-menu-overlay').hidden = false; };
  const closeMenu = () => { $('al-menu-overlay').hidden = true; };
  $('al-btn-user').addEventListener('click', openMenu);
  $('al-btn-menu').addEventListener('click', openMenu);
  $('al-menu-close').addEventListener('click', closeMenu);
  $('al-menu-overlay').addEventListener('click', e => { if (e.target.id === 'al-menu-overlay') closeMenu(); });
  $('al-btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('al-menu-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('[data-role]').forEach(btn => {
    btn.addEventListener('click', () => {
      state.role = btn.dataset.role;
      closeMenu();
      render();
    });
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeMenu();
      $('al-filter-sheet').hidden = true;
    }
  });

  populateFilterDropdowns();
  syncFilterInputs();
  applyTheme(state.theme);
  render();
})();
