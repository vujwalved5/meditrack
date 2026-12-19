/* ============================================================
   MediTrack — Audit Log View (#/audit-log)
   Live entries from shared store. Staff blocked.
   Row opens Equipment Detail; Locate opens Floor Map.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const { DEPARTMENTS, ACTION_OPTIONS } = window.WARD_DATA;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, statusGlyphHtml } = ui;

  window.MEDI_VIEWS.auditLog = function mountAuditLog(root) {
    const filters = {
      search: '',
      person: 'all',
      action: 'all',
      dept: 'all',
      date: 'all'
    };

    root.innerHTML = `
      <div class="al-main">
        <section class="al-blocked" id="al-blocked" hidden aria-label="Access restricted">
          <span class="al-blocked-icon" aria-hidden="true">
            <svg width="26" height="26"><use href="#i-lock"></use></svg>
          </span>
          <h1 class="al-blocked-title">The audit log is for managers and senior doctors.</h1>
          <p class="al-blocked-sub">Return to the floor map to locate equipment or check device availability.</p>
          <button type="button" class="al-btn-primary" id="al-go-map">Go to Floor Map</button>
        </section>

        <section id="al-workspace">
          <div class="al-page-head">
            <div>
              <h1 class="al-title">Audit Log</h1>
              <p class="al-sub" id="al-count-sub"></p>
            </div>
            <button type="button" class="al-mobile-filter-btn al-mobile-only" id="al-open-filters">
              <svg width="18" height="18"><use href="#i-filter"></use></svg>
              <span>Filters</span>
            </button>
          </div>

          <div class="al-filters al-desktop-only" aria-label="Filter audit log">
            <label class="al-field">
              <span class="sr-only">Device or asset ID</span>
              <input type="text" id="al-f-search" class="al-input" placeholder="Device or asset ID">
            </label>
            <label class="al-field">
              <span class="sr-only">Person</span>
              <select id="al-f-person" class="al-select" aria-label="Filter by person"></select>
            </label>
            <label class="al-field">
              <span class="sr-only">Action</span>
              <select id="al-f-action" class="al-select" aria-label="Filter by action"></select>
            </label>
            <label class="al-field">
              <span class="sr-only">Department</span>
              <select id="al-f-dept" class="al-select" aria-label="Filter by department"></select>
            </label>
            <label class="al-field">
              <span class="sr-only">Date range</span>
              <select id="al-f-date" class="al-select" aria-label="Filter by date range">
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </label>
          </div>

          <div class="al-chips-bar" id="al-chips-bar" hidden>
            <div class="al-chips" id="al-chips"></div>
            <button type="button" class="al-clear-btn" id="al-clear-filters">Clear filters</button>
          </div>

          <div class="al-table-wrap al-desktop-only" id="al-table-wrap">
            <table class="al-table" aria-label="Equipment audit log">
              <thead>
                <tr>
                  <th class="col-time">Time</th>
                  <th class="col-action">Action</th>
                  <th class="col-device">Device</th>
                  <th class="col-room">Room</th>
                  <th class="col-person">Person</th>
                  <th class="col-dept">Department</th>
                </tr>
              </thead>
              <tbody id="al-tbody"></tbody>
            </table>
          </div>

          <div class="al-mobile-list al-mobile-only" id="al-mobile-list"></div>
          <div class="al-state-box" id="al-state-box" hidden></div>
        </section>
      </div>

      <div class="al-overlay al-overlay-bottom" id="al-filter-sheet" hidden>
        <div class="al-sheet-panel" role="dialog" aria-modal="true" aria-labelledby="al-fs-title">
          <div class="al-sheet-grab" aria-hidden="true"><span></span></div>
          <div class="al-sheet-head">
            <h2 id="al-fs-title" class="al-sheet-title">Filters</h2>
            <button type="button" class="icon-btn" id="al-close-filters" aria-label="Close filters">
              <svg width="20" height="20"><use href="#i-close"></use></svg>
            </button>
          </div>
          <div class="al-sheet-body">
            <label class="al-sheet-field">
              <span>Device or asset ID</span>
              <input type="text" id="al-m-search" class="al-input" placeholder="MT-ICU-003 or Ventilator">
            </label>
            <label class="al-sheet-field">
              <span>Person</span>
              <select id="al-m-person" class="al-select"></select>
            </label>
            <label class="al-sheet-field">
              <span>Action</span>
              <select id="al-m-action" class="al-select"></select>
            </label>
            <label class="al-sheet-field">
              <span>Department</span>
              <select id="al-m-dept" class="al-select"></select>
            </label>
            <label class="al-sheet-field">
              <span>Date range</span>
              <select id="al-m-date" class="al-select">
                <option value="all">All dates</option>
                <option value="today">Today</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
            </label>
          </div>
          <div class="al-sheet-foot">
            <button type="button" class="al-btn-secondary" id="al-m-clear">Clear filters</button>
            <button type="button" class="al-btn-primary" id="al-m-apply">Apply filters</button>
          </div>
        </div>
      </div>
    `;

    const q = sel => root.querySelector(sel);

    function populateDropdowns() {
      const log = store.getState().auditLog;
      const people = [...new Set(log.map(e => e.person))].sort();
      const personOpts = `<option value="all">All people</option>` + people.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
      const actionOpts = `<option value="all">All actions</option>` + ACTION_OPTIONS.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
      const deptOpts = `<option value="all">All departments</option>` + DEPARTMENTS.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');

      q('#al-f-person').innerHTML = personOpts;
      q('#al-m-person').innerHTML = personOpts;
      q('#al-f-action').innerHTML = actionOpts;
      q('#al-m-action').innerHTML = actionOpts;
      q('#al-f-dept').innerHTML = deptOpts;
      q('#al-m-dept').innerHTML = deptOpts;
    }

    function syncInputs() {
      q('#al-f-search').value = filters.search;
      q('#al-f-person').value = filters.person;
      q('#al-f-action').value = filters.action;
      q('#al-f-dept').value = filters.dept;
      q('#al-f-date').value = filters.date;

      q('#al-m-search').value = filters.search;
      q('#al-m-person').value = filters.person;
      q('#al-m-action').value = filters.action;
      q('#al-m-dept').value = filters.dept;
      q('#al-m-date').value = filters.date;
    }

    function clearFilters() {
      filters.search = '';
      filters.person = 'all';
      filters.action = 'all';
      filters.dept = 'all';
      filters.date = 'all';
      syncInputs();
      render();
    }

    function statusMark(hint) {
      if (hint === 'fault') return statusGlyphHtml('fault', 13, false);
      if (hint === 'due') return statusGlyphHtml('due', 13, false);
      return '';
    }

    function renderChips() {
      const active = [];
      if (filters.search.trim()) active.push({ key: 'search', label: `Search: ${filters.search.trim()}` });
      if (filters.person !== 'all') active.push({ key: 'person', label: `Person: ${filters.person}` });
      if (filters.action !== 'all') active.push({ key: 'action', label: `Action: ${filters.action}` });
      if (filters.dept !== 'all') active.push({ key: 'dept', label: `Dept: ${filters.dept}` });
      if (filters.date !== 'all') {
        const labels = { today: 'Today', '7': 'Last 7 days', '30': 'Last 30 days' };
        active.push({ key: 'date', label: `Date: ${labels[filters.date]}` });
      }
      q('#al-chips-bar').hidden = active.length === 0;
      q('#al-chips').innerHTML = active.map(c => `
        <span class="al-chip">
          <span>${esc(c.label)}</span>
          <button type="button" class="al-chip-x" data-remove="${c.key}" aria-label="Remove ${esc(c.label)} filter">
            <svg width="12" height="12"><use href="#i-close"></use></svg>
          </button>
        </span>
      `).join('');
      q('#al-chips').querySelectorAll('[data-remove]').forEach(btn => {
        btn.addEventListener('click', () => {
          const k = btn.dataset.remove;
          filters[k] = k === 'search' ? '' : 'all';
          syncInputs();
          render();
        });
      });
    }

    function render() {
      const allowed = store.canViewAudit();
      q('#al-blocked').hidden = allowed;
      q('#al-workspace').hidden = !allowed;
      if (!allowed) return;

      renderChips();

      const term = filters.search.trim().toLowerCase();
      const rows = store.getState().auditLog.filter(row => {
        if (term && !`${row.device} ${row.equipmentId} ${row.action} ${row.person}`.toLowerCase().includes(term)) return false;
        if (filters.person !== 'all' && row.person !== filters.person) return false;
        if (filters.action !== 'all' && !row.action.startsWith(filters.action)) return false;
        if (filters.dept !== 'all' && row.dept !== filters.dept) return false;
        if (filters.date === 'today' && row.daysAgo !== 0) return false;
        if (filters.date === '7' && row.daysAgo > 7) return false;
        if (filters.date === '30' && row.daysAgo > 30) return false;
        return true;
      });

      q('#al-count-sub').textContent = rows.length === 1 ? '1 entry' : `${rows.length} entries`;

      if (!rows.length) {
        q('#al-table-wrap').style.display = 'none';
        q('#al-mobile-list').style.display = 'none';
        q('#al-state-box').hidden = false;
        q('#al-state-box').innerHTML = `
          <h2 class="al-state-title">Nothing matches these filters</h2>
          <p class="al-state-text">Remove a filter or clear all filters to see the full log.</p>
          <button type="button" class="al-btn-primary" id="al-empty-clear">Clear filters</button>
        `;
        q('#al-empty-clear').addEventListener('click', clearFilters);
        return;
      }

      q('#al-state-box').hidden = true;
      q('#al-table-wrap').style.display = '';
      q('#al-mobile-list').style.display = '';

      q('#al-tbody').innerHTML = rows.map(row => {
        const actionLabel = row.detail && row.action === 'Condition Changed'
          ? `${row.action} (${row.detail})`
          : row.action;
        return `
          <tr class="al-row" tabindex="0" data-eq="${esc(row.equipmentId)}">
            <td class="al-time-cell" title="${esc(row.relTime || '')}">${esc(row.absTime)}</td>
            <td title="${esc(actionLabel)}"><span class="al-action-inner">${statusMark(row.statusHint)}<span>${esc(actionLabel)}</span></span></td>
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
        `;
      }).join('');

      q('#al-tbody').querySelectorAll('.al-row').forEach(tr => {
        tr.addEventListener('click', e => {
          if (e.target.closest('[data-locate]')) return;
          window.MEDI_APP.openDetail(tr.dataset.eq);
        });
        tr.addEventListener('keydown', e => {
          if (e.key === 'Enter') window.MEDI_APP.openDetail(tr.dataset.eq);
        });
      });

      q('#al-tbody').querySelectorAll('[data-locate]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          window.MEDI_APP.locate(btn.dataset.locate);
        });
      });

      q('#al-mobile-list').innerHTML = rows.map(row => `
        <button type="button" class="al-m-row" data-eq="${esc(row.equipmentId)}">
          <span class="al-m-line1">
            ${statusMark(row.statusHint)}
            <span>${esc(row.action.length > 26 ? 'Added equipment' : row.action)}, ${esc(row.device)}</span>
          </span>
          <span class="al-m-line2">
            <span>${row.room ? esc(row.room) : '—'}</span>
            <span>${esc(row.person)}</span>
            <span class="mono">${esc(row.absTime)}</span>
          </span>
        </button>
      `).join('');

      q('#al-mobile-list').querySelectorAll('.al-m-row').forEach(btn => {
        btn.addEventListener('click', () => window.MEDI_APP.openDetail(btn.dataset.eq));
      });
    }

    q('#al-go-map').addEventListener('click', () => window.MEDI_APP.navigate('#/map'));
    q('#al-f-search').addEventListener('input', e => { filters.search = e.target.value; syncInputs(); render(); });
    q('#al-f-person').addEventListener('change', e => { filters.person = e.target.value; syncInputs(); render(); });
    q('#al-f-action').addEventListener('change', e => { filters.action = e.target.value; syncInputs(); render(); });
    q('#al-f-dept').addEventListener('change', e => { filters.dept = e.target.value; syncInputs(); render(); });
    q('#al-f-date').addEventListener('change', e => { filters.date = e.target.value; syncInputs(); render(); });
    q('#al-clear-filters').addEventListener('click', clearFilters);

    q('#al-open-filters').addEventListener('click', () => { q('#al-filter-sheet').hidden = false; });
    q('#al-close-filters').addEventListener('click', () => { q('#al-filter-sheet').hidden = true; });
    q('#al-filter-sheet').addEventListener('click', e => { if (e.target.id === 'al-filter-sheet') q('#al-filter-sheet').hidden = true; });
    q('#al-m-apply').addEventListener('click', () => {
      filters.search = q('#al-m-search').value;
      filters.person = q('#al-m-person').value;
      filters.action = q('#al-m-action').value;
      filters.dept = q('#al-m-dept').value;
      filters.date = q('#al-m-date').value;
      syncInputs();
      q('#al-filter-sheet').hidden = true;
      render();
    });
    q('#al-m-clear').addEventListener('click', () => {
      clearFilters();
      q('#al-filter-sheet').hidden = true;
    });

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'reset') {
        populateDropdowns();
        syncInputs();
        render();
      }
    });

    populateDropdowns();
    syncInputs();
    render();
    return () => unsub();
  };
})();
