/* ============================================================
   MediTrack — Equipment Directory View (#/equipment)
   Full schema + migration columns, Columns menu, Filters menu
   (desktop popover + phone bottom sheet), ward/status chips
   matching Floor Map, sticky header + sticky Device & Asset ID,
   Table / Grouped by ward, Compact / Comfortable, hover/focus
   Locate & Open, mobile expandable cards, loading/empty/error.
   Read-only list driven strictly by shared MEDI_STORE.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const {
    DEPARTMENTS,
    STALE_CHECKOUT_HOURS,
    SAMPLE_TYPICAL_HOLD_HOURS,
    statePriority
  } = window.WARD_DATA;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const {
    esc,
    statusGlyphHtml,
    statusBadgeHtml,
    formatShortTimer,
    isNarrowScreen
  } = ui;

  const PREFS_KEY = 'meditrack_eq_prefs_v1';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // Exact seeded product_types from migration_v3.sql
  const SEEDED_PRODUCT_TYPES = {
    'Ventilator': { id: 1, imageUrl: 'images/ventilator.png' },
    'Wheelchair': { id: 2, imageUrl: 'images/wheelchair.png' },
    'Infusion Pump': { id: 3, imageUrl: 'images/infusion-pump.png' },
    'Defibrillator': { id: 4, imageUrl: 'images/defibrillator.png' },
    'Portable Monitor': { id: 5, imageUrl: 'images/portable-monitor.png' }
  };

  // Exact product-type derivation from production app.js
  function getProductTypeName(eq) {
    if (!eq) return 'Equipment';
    if (eq.product_types && eq.product_types.name) return eq.product_types.name;
    const rawName = String(eq.name || '').trim();
    const base = rawName.replace(/\s+([A-Za-z0-9])$/, '').trim();
    if (base.toLowerCase() === 'wheel chair' || base.toLowerCase() === 'wheelchair') return 'Wheelchair';
    return base || rawName;
  }

  function formatSince(eq) {
    if (eq.status !== 'In Use' || eq.baseSeconds == null) return '—';
    const startMs = (eq.timerStartedAtMs || Date.now()) - eq.baseSeconds * 1000;
    const d = new Date(startMs);
    const dd = String(d.getDate()).padStart(2, '0');
    const mmm = MONTHS[d.getMonth()];
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${dd} ${mmm}, ${hh}:${mm}`;
  }

  function sinceTimestamp(eq) {
    if (eq.status !== 'In Use' || eq.baseSeconds == null) return 0;
    return (eq.timerStartedAtMs || Date.now()) - eq.baseSeconds * 1000;
  }

  function locationKindLabel(kind) {
    return {
      checked_out: 'Checked out',
      last_seen: 'Last seen',
      store: 'Equipment Store',
      holding: 'Unspecified'
    }[kind] || '—';
  }

  // Every column from schema.sql + migrations v3..v6 + live audit/request joins
  const COLUMN_DEFS = [
    { key: 'device', label: 'Device', defaultOn: true, stickyLeft: true, width: 196, sortVal: r => r.name.toLowerCase() },
    { key: 'id', label: 'Asset ID', defaultOn: true, stickyLeft: true, width: 122, sortVal: r => r.id },
    { key: 'dept', label: 'Ward', defaultOn: true, sortVal: r => r.dept.toLowerCase() },
    { key: 'room', label: 'Room', defaultOn: true, sortVal: r => r.room.toLowerCase() },
    { key: 'status', label: 'Status', defaultOn: true, sortVal: r => statePriority(r.semanticState) },
    { key: 'condition', label: 'Condition', defaultOn: true, sortVal: r => r.condition.toLowerCase() },
    { key: 'heldBy', label: 'Held by', defaultOn: true, sortVal: r => (r.heldBy || '').toLowerCase() },
    { key: 'heldFor', label: 'Held for', defaultOn: true, sortVal: r => (r.elapsedSeconds != null ? r.elapsedSeconds : -1) },
    { key: 'since', label: 'Since', defaultOn: true, sortVal: r => r.sinceMs },
    { key: 'timesCheckedOut', label: 'Times checked out', defaultOn: true, sortVal: r => r.timesCheckedOut },
    { key: 'lastAction', label: 'Last action', defaultOn: true, sortVal: r => (r.lastActionObj ? r.lastActionObj.id : 0) },
    { key: 'pendingRequest', label: 'Pending request', defaultOn: true, sortVal: r => r.pendingCount },
    // Extra schema, migration & derived columns available in Columns menu
    { key: 'productType', label: 'Product type', defaultOn: false, source: 'v3', sortVal: r => r.productType.toLowerCase() },
    { key: 'typicalHold', label: 'Typical hold', defaultOn: false, source: 'Sample', sortVal: r => (r.typicalHoldHours != null ? r.typicalHoldHours : -1) },
    { key: 'qrId', label: 'QR ID', defaultOn: false, source: 'schema', sortVal: r => r.qrCodeId },
    { key: 'dbId', label: 'Record ID', defaultOn: false, source: 'schema', sortVal: r => r.dbId },
    { key: 'departmentId', label: 'Department ID', defaultOn: false, source: 'schema', sortVal: r => r.departmentId },
    { key: 'dbStatus', label: 'Raw status', defaultOn: false, source: 'schema', sortVal: r => r.status.toLowerCase() },
    { key: 'productTypeId', label: 'Product type ID', defaultOn: false, source: 'v3', sortVal: r => (r.productTypeId != null ? r.productTypeId : 9999) },
    { key: 'productImage', label: 'Type image URL', defaultOn: false, source: 'v3', sortVal: r => (r.productImage || '').toLowerCase() },
    { key: 'hospitalId', label: 'Hospital ID', defaultOn: false, source: 'v6', sortVal: r => r.hospitalId },
    { key: 'lastSeenRoom', label: 'Last known room', defaultOn: false, source: 'v4/v5', sortVal: r => (r.lastSeenRoom || '').toLowerCase() },
    { key: 'locationKind', label: 'Location source', defaultOn: false, source: 'derived', sortVal: r => r.locationKindLabel.toLowerCase() }
  ];

  const DEFAULT_VISIBLE_COLS = COLUMN_DEFS.filter(c => c.defaultOn).map(c => c.key);

  function loadPrefs() {
    try {
      const raw = sessionStorage.getItem(PREFS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.visibleCols) && parsed.visibleCols.length > 0) {
          const valid = parsed.visibleCols.filter(k => COLUMN_DEFS.some(c => c.key === k));
          return {
            visibleCols: valid.length ? valid : DEFAULT_VISIBLE_COLS.slice(),
            viewMode: parsed.viewMode === 'grouped' ? 'grouped' : 'table',
            density: parsed.density === 'comfortable' ? 'comfortable' : 'compact'
          };
        }
      }
    } catch (_) { /* ignore */ }
    return {
      visibleCols: DEFAULT_VISIBLE_COLS.slice(),
      viewMode: 'table',
      density: 'compact'
    };
  }

  function savePrefs(prefs) {
    try {
      sessionStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch (_) { /* ignore */ }
  }

  function readStateParamFromHash() {
    const raw = window.location.hash || '';
    const qIdx = raw.indexOf('?');
    if (qIdx === -1) return 'ready';
    const params = new URLSearchParams(raw.slice(qIdx + 1));
    const st = (params.get('state') || '').toLowerCase();
    return (st === 'loading' || st === 'error') ? st : 'ready';
  }

  window.MEDI_VIEWS.equipment = function mountEquipment(root) {
    const prefs = loadPrefs();
    let visibleCols = new Set(prefs.visibleCols);
    let viewMode = prefs.viewMode;
    let density = prefs.density;
    let viewState = readStateParamFromHash(); // 'ready' | 'loading' | 'error'

    // Filters
    let search = '';
    let wardFilter = 'all';
    let statusFilter = 'all';
    let condFilter = 'all';
    let typeFilter = 'all';
    let holderFilter = 'all';
    let onlyOver24 = false;
    let onlyUnknownLoc = false;
    let onlyHasPending = false;

    // Sort (default: status priority desc, then Asset ID asc)
    let sortKey = 'status';
    let sortDir = 'desc';

    // UI transient state
    let openMenu = null; // 'filters' | 'columns' | null
    const expandedCards = new Set();

    document.querySelectorAll('#eq-filter-sheet').forEach(el => el.remove());
    root.innerHTML = `
      <div class="eq-main">
        <div class="eq-head">
          <div>
            <h1 class="eq-title">Equipment</h1>
            <p class="eq-sub" id="eq-sub"></p>
          </div>
          <p class="eq-head-note">Read-only list. Open a device to check out, release, or edit condition.</p>
        </div>

        <div class="eq-chip-bar" aria-label="Ward and status filters">
          <div class="wing-chips" id="eq-ward-chips" role="tablist" aria-label="Filter by ward"></div>
          <div class="legend-strip" id="eq-status-chips" role="group" aria-label="Filter by status"></div>
        </div>

        <div class="eq-toolbar">
          <div class="eq-search-wrap">
            <svg width="16" height="16" class="eq-search-icon" aria-hidden="true"><use href="#i-search"></use></svg>
            <input type="text" class="eq-input" id="eq-search" placeholder="Search name, asset ID, holder, or room" aria-label="Search equipment">
          </div>

          <div class="eq-toolbar-right">
            <div class="eq-menu-anchor" id="eq-filters-anchor">
              <button type="button" class="eq-tool-btn" id="eq-filters-btn" aria-haspopup="dialog" aria-expanded="false">
                <svg width="16" height="16" aria-hidden="true"><use href="#i-filter"></use></svg>
                <span>Filters</span>
                <span class="eq-btn-badge" id="eq-filters-count" hidden>0</span>
              </button>
              <div class="eq-popover" id="eq-filters-popover" role="dialog" aria-label="Filter equipment" hidden></div>
            </div>

            <div class="eq-menu-anchor" id="eq-columns-anchor">
              <button type="button" class="eq-tool-btn" id="eq-columns-btn" aria-haspopup="dialog" aria-expanded="false">
                <svg width="16" height="16" aria-hidden="true"><use href="#i-columns"></use></svg>
                <span>Columns</span>
              </button>
              <div class="eq-popover eq-popover-wide" id="eq-columns-popover" role="dialog" aria-label="Show or hide columns" hidden></div>
            </div>

            <div class="eq-seg" id="eq-view-seg" role="radiogroup" aria-label="View layout">
              <button type="button" class="eq-seg-btn" data-eq-view="table" role="radio">Table</button>
              <button type="button" class="eq-seg-btn" data-eq-view="grouped" role="radio">Grouped by ward</button>
            </div>

            <div class="eq-seg" id="eq-density-seg" role="radiogroup" aria-label="Row density">
              <button type="button" class="eq-seg-btn" data-eq-density="compact" role="radio">Compact</button>
              <button type="button" class="eq-seg-btn" data-eq-density="comfortable" role="radio">Comfortable</button>
            </div>
          </div>
        </div>

        <div class="eq-active-bar" id="eq-active-bar" hidden></div>

        <div class="eq-table-wrap" id="eq-table-wrap">
          <table class="eq-table" id="eq-table" aria-label="Hospital equipment directory">
            <thead id="eq-thead"></thead>
            <tbody id="eq-tbody"></tbody>
          </table>
        </div>

        <div class="eq-mobile-list" id="eq-mobile-list"></div>
        <div class="eq-state-box" id="eq-state-box" hidden></div>
      </div>

      <div class="eq-sheet-backdrop" id="eq-filter-sheet" role="dialog" aria-modal="true" aria-label="Filter equipment" hidden>
        <div class="eq-sheet">
          <div class="eq-sheet-grab" aria-hidden="true"><span></span></div>
          <div class="eq-sheet-head">
            <h2 class="eq-sheet-title">Filters</h2>
            <button type="button" class="icon-btn" id="eq-sheet-close" aria-label="Close filters">
              <svg width="20" height="20"><use href="#i-close"></use></svg>
            </button>
          </div>
          <div class="eq-sheet-body" id="eq-sheet-body"></div>
          <div class="eq-sheet-foot">
            <button type="button" class="btn-secondary" id="eq-sheet-clear">Clear filters</button>
            <button type="button" class="btn-primary" id="eq-sheet-apply">Show devices</button>
          </div>
        </div>
      </div>
    `;

    const sheetEl = root.querySelector('#eq-filter-sheet');
    document.body.appendChild(sheetEl);
    const q = sel => root.querySelector(sel) || (sel === '#eq-filter-sheet' ? sheetEl : sheetEl.querySelector(sel));

    function persistViewPrefs() {
      savePrefs({
        visibleCols: Array.from(visibleCols),
        viewMode,
        density
      });
    }

    function enrichAll() {
      const s = store.getState();
      const pendingByEq = new Map();
      for (const r of s.requests) {
        if (r.status === 'Pending') {
          if (!pendingByEq.has(r.equipmentId)) pendingByEq.set(r.equipmentId, []);
          pendingByEq.get(r.equipmentId).push(r);
        }
      }
      const auditByEq = new Map();
      for (const a of s.auditLog) {
        if (!auditByEq.has(a.equipmentId)) auditByEq.set(a.equipmentId, []);
        auditByEq.get(a.equipmentId).push(a);
      }

      return s.equipment.map((eq, idx) => {
        const ptName = getProductTypeName(eq);
        const ptSeed = SEEDED_PRODUCT_TYPES[ptName] || null;
        const hist = auditByEq.get(eq.id) || [];
        const timesCheckedOut = hist.filter(h => h.action === 'Checked Out').length;
        const lastActionObj = hist.length ? hist[0] : null;
        const pendingReqs = pendingByEq.get(eq.id) || [];
        const elapsedSeconds = store.getElapsedSeconds(eq);
        const semanticState = store.getEffectiveSemanticState(eq);
        const isOver24 = eq.status === 'In Use' && elapsedSeconds != null && elapsedSeconds >= STALE_CHECKOUT_HOURS * 3600;
        const typicalHoldHours = SAMPLE_TYPICAL_HOLD_HOURS[eq.id] != null ? SAMPLE_TYPICAL_HOLD_HOURS[eq.id] : null;
        const deptIdx = DEPARTMENTS.indexOf(eq.dept);

        return {
          ...eq,
          dbId: idx + 1,
          qrCodeId: eq.id,
          departmentId: deptIdx >= 0 ? deptIdx + 1 : 0,
          hospitalId: 1,
          productType: ptName,
          productTypeId: ptSeed ? ptSeed.id : null,
          productImage: ptSeed ? ptSeed.imageUrl : null,
          typicalHoldHours,
          elapsedSeconds,
          sinceMs: sinceTimestamp(eq),
          sinceLabel: formatSince(eq),
          semanticState,
          isOver24,
          timesCheckedOut,
          lastActionObj,
          pendingReqs,
          pendingCount: pendingReqs.length,
          locationKindLabel: locationKindLabel(eq.locationKind)
        };
      });
    }

    function matchesFilters(r) {
      if (wardFilter !== 'all' && r.dept !== wardFilter) return false;
      if (statusFilter !== 'all' && r.semanticState !== statusFilter) return false;
      if (condFilter !== 'all' && r.condition !== condFilter) return false;
      if (typeFilter !== 'all' && r.productType !== typeFilter) return false;
      if (holderFilter === '__unassigned__' && r.heldBy) return false;
      if (holderFilter !== 'all' && holderFilter !== '__unassigned__' && r.heldBy !== holderFilter) return false;
      if (onlyOver24 && !r.isOver24) return false;
      if (onlyUnknownLoc && r.room !== 'Other / Unspecified') return false;
      if (onlyHasPending && r.pendingCount === 0) return false;

      const term = search.trim().toLowerCase();
      if (term) {
        const hay = `${r.name} ${r.id} ${r.heldBy || ''} ${r.room} ${r.lastSeenRoom || ''} ${r.dept} ${r.productType}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    }

    function sortRows(rows) {
      const def = COLUMN_DEFS.find(c => c.key === sortKey) || COLUMN_DEFS[4];
      const mult = sortDir === 'asc' ? 1 : -1;
      return rows.slice().sort((a, b) => {
        const va = def.sortVal(a);
        const vb = def.sortVal(b);
        let cmp = 0;
        if (typeof va === 'number' && typeof vb === 'number') cmp = va - vb;
        else cmp = String(va).localeCompare(String(vb));
        if (cmp !== 0) return cmp * mult;
        return a.id.localeCompare(b.id);
      });
    }

    function getFilterOptions(allRows) {
      const types = Array.from(new Set(allRows.map(r => r.productType))).sort((a, b) => a.localeCompare(b));
      const holders = Array.from(new Set(allRows.map(r => r.heldBy).filter(Boolean))).sort((a, b) => a.localeCompare(b));
      return { types, holders };
    }

    function extraFilterCount() {
      let n = 0;
      if (condFilter !== 'all') n++;
      if (typeFilter !== 'all') n++;
      if (holderFilter !== 'all') n++;
      if (onlyOver24) n++;
      if (onlyUnknownLoc) n++;
      if (onlyHasPending) n++;
      return n;
    }

    function activeFilterChips() {
      const chips = [];
      if (wardFilter !== 'all') chips.push({ key: 'ward', label: `Ward: ${wardFilter}` });
      if (statusFilter !== 'all') chips.push({ key: 'status', label: `Status: ${window.WARD_DATA.stateLabel(statusFilter)}` });
      if (search.trim()) chips.push({ key: 'search', label: `Search: ${search.trim()}` });
      if (condFilter !== 'all') chips.push({ key: 'cond', label: `Condition: ${condFilter}` });
      if (typeFilter !== 'all') chips.push({ key: 'type', label: `Type: ${typeFilter}` });
      if (holderFilter === '__unassigned__') chips.push({ key: 'holder', label: 'Holder: Unassigned' });
      else if (holderFilter !== 'all') chips.push({ key: 'holder', label: `Holder: ${holderFilter}` });
      if (onlyOver24) chips.push({ key: 'over24', label: 'Held over 24h' });
      if (onlyUnknownLoc) chips.push({ key: 'unknown', label: 'Location not set' });
      if (onlyHasPending) chips.push({ key: 'pending', label: 'Has pending request' });
      return chips;
    }

    function removeFilter(key) {
      if (key === 'ward') wardFilter = 'all';
      else if (key === 'status') statusFilter = 'all';
      else if (key === 'search') { search = ''; q('#eq-search').value = ''; }
      else if (key === 'cond') condFilter = 'all';
      else if (key === 'type') typeFilter = 'all';
      else if (key === 'holder') holderFilter = 'all';
      else if (key === 'over24') onlyOver24 = false;
      else if (key === 'unknown') onlyUnknownLoc = false;
      else if (key === 'pending') onlyHasPending = false;
      render();
    }

    function clearAllFilters() {
      search = '';
      q('#eq-search').value = '';
      wardFilter = 'all';
      statusFilter = 'all';
      condFilter = 'all';
      typeFilter = 'all';
      holderFilter = 'all';
      onlyOver24 = false;
      onlyUnknownLoc = false;
      onlyHasPending = false;
      render();
    }

    function filterControlsHtml(allRows, idPrefix) {
      const { types, holders } = getFilterOptions(allRows);
      return `
        <label class="eq-pop-field">
          <span>Condition</span>
          <select class="eq-pop-select" id="${idPrefix}-cond">
            <option value="all"${condFilter === 'all' ? ' selected' : ''}>All conditions</option>
            <option value="Usable"${condFilter === 'Usable' ? ' selected' : ''}>Usable</option>
            <option value="Needs Maintenance"${condFilter === 'Needs Maintenance' ? ' selected' : ''}>Needs Maintenance</option>
            <option value="Out of Order"${condFilter === 'Out of Order' ? ' selected' : ''}>Out of Order</option>
          </select>
        </label>

        <label class="eq-pop-field">
          <span>Product type</span>
          <select class="eq-pop-select" id="${idPrefix}-type">
            <option value="all"${typeFilter === 'all' ? ' selected' : ''}>All product types</option>
            ${types.map(t => `<option value="${esc(t)}"${typeFilter === t ? ' selected' : ''}>${esc(t)}</option>`).join('')}
          </select>
        </label>

        <label class="eq-pop-field">
          <span>Holder</span>
          <select class="eq-pop-select" id="${idPrefix}-holder">
            <option value="all"${holderFilter === 'all' ? ' selected' : ''}>Anyone</option>
            <option value="__unassigned__"${holderFilter === '__unassigned__' ? ' selected' : ''}>Unassigned</option>
            ${holders.map(h => `<option value="${esc(h)}"${holderFilter === h ? ' selected' : ''}>${esc(h)}</option>`).join('')}
          </select>
        </label>

        <div class="eq-check-list" role="group" aria-label="Quick filters">
          <label class="eq-check-row">
            <input type="checkbox" id="${idPrefix}-over24"${onlyOver24 ? ' checked' : ''}>
            <span>Held over 24h</span>
          </label>
          <label class="eq-check-row">
            <input type="checkbox" id="${idPrefix}-unknown"${onlyUnknownLoc ? ' checked' : ''}>
            <span>Location not set</span>
          </label>
          <label class="eq-check-row">
            <input type="checkbox" id="${idPrefix}-pending"${onlyHasPending ? ' checked' : ''}>
            <span>Has pending request</span>
          </label>
        </div>
      `;
    }

    function bindFilterControls(container, idPrefix) {
      container.querySelector(`#${idPrefix}-cond`).addEventListener('change', e => { condFilter = e.target.value; render(); });
      container.querySelector(`#${idPrefix}-type`).addEventListener('change', e => { typeFilter = e.target.value; render(); });
      container.querySelector(`#${idPrefix}-holder`).addEventListener('change', e => { holderFilter = e.target.value; render(); });
      container.querySelector(`#${idPrefix}-over24`).addEventListener('change', e => { onlyOver24 = e.target.checked; render(); });
      container.querySelector(`#${idPrefix}-unknown`).addEventListener('change', e => { onlyUnknownLoc = e.target.checked; render(); });
      container.querySelector(`#${idPrefix}-pending`).addEventListener('change', e => { onlyHasPending = e.target.checked; render(); });
    }

    function renderFiltersPopover(allRows) {
      const pop = q('#eq-filters-popover');
      pop.innerHTML = `
        <div class="eq-pop-head">
          <h2 class="eq-pop-title">Filters</h2>
          <button type="button" class="eq-clear-inline" id="eq-pop-clear-filters">Clear all</button>
        </div>
        ${filterControlsHtml(allRows, 'eq-fp')}
      `;
      bindFilterControls(pop, 'eq-fp');
      pop.querySelector('#eq-pop-clear-filters').addEventListener('click', e => {
        e.stopPropagation();
        clearAllFilters();
        syncFilterInputs(pop, 'eq-fp');
      });
    }

    function syncFilterInputs(container, idPrefix) {
      if (!container) return;
      const cond = container.querySelector(`#${idPrefix}-cond`);
      const type = container.querySelector(`#${idPrefix}-type`);
      const holder = container.querySelector(`#${idPrefix}-holder`);
      const over24 = container.querySelector(`#${idPrefix}-over24`);
      const unknown = container.querySelector(`#${idPrefix}-unknown`);
      const pending = container.querySelector(`#${idPrefix}-pending`);
      if (cond) cond.value = condFilter;
      if (type) type.value = typeFilter;
      if (holder) holder.value = holderFilter;
      if (over24) over24.checked = onlyOver24;
      if (unknown) unknown.checked = onlyUnknownLoc;
      if (pending) pending.checked = onlyHasPending;
    }

    function renderFiltersSheet(allRows, filteredCount) {
      const body = q('#eq-sheet-body');
      body.innerHTML = filterControlsHtml(allRows, 'eq-sh');
      bindFilterControls(body, 'eq-sh');
      q('#eq-sheet-apply').textContent = `Show ${filteredCount} ${filteredCount === 1 ? 'device' : 'devices'}`;
    }

    function renderColumnsPopover() {
      const pop = q('#eq-columns-popover');
      pop.innerHTML = `
        <div class="eq-pop-head">
          <h2 class="eq-pop-title">Columns</h2>
          <button type="button" class="eq-clear-inline" id="eq-cols-reset">Reset defaults</button>
        </div>
        <div class="eq-check-list">
          ${COLUMN_DEFS.map(col => {
            const checked = visibleCols.has(col.key);
            const disabled = checked && visibleCols.size === 1;
            const meta = col.source ? `<span class="eq-check-meta">${esc(col.source)}</span>` : '';
            return `
              <label class="eq-check-row">
                <input type="checkbox" data-col-toggle="${esc(col.key)}"${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}>
                <span>${esc(col.label)}</span>
                ${meta}
              </label>
            `;
          }).join('')}
        </div>
      `;
      pop.querySelectorAll('[data-col-toggle]').forEach(cb => {
        cb.addEventListener('change', () => {
          const key = cb.dataset.colToggle;
          if (cb.checked) visibleCols.add(key);
          else if (visibleCols.size > 1) visibleCols.delete(key);
          persistViewPrefs();
          pop.querySelectorAll('[data-col-toggle]').forEach(other => {
            other.checked = visibleCols.has(other.dataset.colToggle);
            other.disabled = other.checked && visibleCols.size === 1;
          });
          render();
        });
      });
      pop.querySelector('#eq-cols-reset').addEventListener('click', e => {
        e.stopPropagation();
        visibleCols = new Set(DEFAULT_VISIBLE_COLS);
        persistViewPrefs();
        pop.querySelectorAll('[data-col-toggle]').forEach(other => {
          other.checked = visibleCols.has(other.dataset.colToggle);
          other.disabled = other.checked && visibleCols.size === 1;
        });
        render();
      });
    }

    function syncMenuVisibility() {
      const fp = q('#eq-filters-popover');
      const cp = q('#eq-columns-popover');
      const sh = q('#eq-filter-sheet');
      const narrow = isNarrowScreen();

      if (openMenu === 'filters') {
        if (narrow) {
          fp.hidden = true;
          cp.hidden = true;
          sh.hidden = false;
        } else {
          sh.hidden = true;
          cp.hidden = true;
          fp.hidden = false;
        }
      } else if (openMenu === 'columns' && !narrow) {
        sh.hidden = true;
        fp.hidden = true;
        cp.hidden = false;
      } else {
        fp.hidden = true;
        cp.hidden = true;
        sh.hidden = true;
      }
      q('#eq-filters-btn').setAttribute('aria-expanded', String(openMenu === 'filters'));
      q('#eq-columns-btn').setAttribute('aria-expanded', String(openMenu === 'columns'));
    }

    function cellHtml(colKey, r) {
      if (colKey === 'device') {
        return `<div class="eq-cell-wrap"><svg width="18" height="18" class="eq-device-icon" aria-hidden="true"><use href="#${esc(r.icon || 'pt-monitor')}"></use></svg><span class="eq-device-name">${esc(r.name)}</span></div>`;
      }
      if (colKey === 'id') return `<span class="eq-mono">${esc(r.id)}</span>`;
      if (colKey === 'dept') return esc(r.dept);
      if (colKey === 'room') {
        const roomLabel = r.status === 'In Use' ? 'Checked out to' : 'Last seen';
        return `<div class="eq-room-stack"><span class="eq-room-label">${esc(roomLabel)}</span><button type="button" class="ink-link eq-room-btn" data-room-locate="${esc(r.id)}">${esc(r.room)}</button></div>`;
      }
      if (colKey === 'status') return statusBadgeHtml(r.semanticState);
      if (colKey === 'condition') return esc(r.condition);
      if (colKey === 'heldBy') return r.heldBy ? esc(r.heldBy) : '—';
      if (colKey === 'heldFor') {
        if (r.status !== 'In Use' || r.elapsedSeconds == null) return '—';
        const pct = Math.min(100, (r.elapsedSeconds / (STALE_CHECKOUT_HOURS * 3600)) * 100);
        const over = r.elapsedSeconds >= STALE_CHECKOUT_HOURS * 3600;
        return `
          <div class="eq-held-stack" data-timer-cell="${esc(r.id)}">
            <span class="eq-mono" data-timer-text>${esc(formatShortTimer(r.elapsedSeconds))}</span>
            <div class="eq-age-track" role="progressbar" aria-label="Hold duration against 24-hour threshold" aria-valuemin="0" aria-valuemax="24" aria-valuenow="${Math.min(24, Math.round(r.elapsedSeconds / 3600))}">
              <div class="eq-age-fill${over ? ' is-due' : ''}" data-timer-fill style="width:${pct.toFixed(1)}%"></div>
            </div>
          </div>
        `;
      }
      if (colKey === 'since') return `<span class="eq-mono">${esc(r.sinceLabel)}</span>`;
      if (colKey === 'timesCheckedOut') return `<span class="eq-mono">${r.timesCheckedOut}</span>`;
      if (colKey === 'lastAction') {
        if (!r.lastActionObj) return '—';
        const actionTxt = r.lastActionObj.detail && r.lastActionObj.action === 'Condition Changed'
          ? `${r.lastActionObj.action} (${r.lastActionObj.detail})`
          : r.lastActionObj.action;
        return `<div class="eq-last-stack"><span>${esc(actionTxt)}</span><span class="eq-last-when">${esc(r.lastActionObj.relTime || r.lastActionObj.absTime)}</span></div>`;
      }
      if (colKey === 'pendingRequest') {
        if (!r.pendingCount) return '—';
        const first = r.pendingReqs[0];
        const label = r.pendingCount === 1 ? first.id : `${r.pendingCount} pending`;
        return `<button type="button" class="eq-req-badge" data-open-req="${esc(first.id)}">${esc(label)}</button>`;
      }
      if (colKey === 'productType') return esc(r.productType);
      if (colKey === 'typicalHold') {
        return r.typicalHoldHours != null
          ? `<span class="eq-mono">${r.typicalHoldHours}h</span><span class="eq-sample-tag">Sample</span>`
          : '—';
      }
      if (colKey === 'qrId') return `<span class="eq-mono">${esc(r.qrCodeId)}</span>`;
      if (colKey === 'dbId') return `<span class="eq-mono">${r.dbId}</span>`;
      if (colKey === 'departmentId') return `<span class="eq-mono">${r.departmentId || '—'}</span>`;
      if (colKey === 'dbStatus') return esc(r.status);
      if (colKey === 'productTypeId') return r.productTypeId != null ? `<span class="eq-mono">${r.productTypeId}</span>` : '—';
      if (colKey === 'productImage') return r.productImage ? `<span class="eq-mono">${esc(r.productImage)}</span>` : '—';
      if (colKey === 'hospitalId') return `<span class="eq-mono">${r.hospitalId}</span>`;
      if (colKey === 'lastSeenRoom') return esc(r.lastSeenRoom || '—');
      if (colKey === 'locationKind') return esc(r.locationKindLabel);
      return '—';
    }

    function mobileDetailRows(r) {
      const lastTxt = r.lastActionObj
        ? `${r.lastActionObj.action}, ${r.lastActionObj.relTime || r.lastActionObj.absTime}`
        : '—';
      const pendingTxt = r.pendingCount
        ? r.pendingReqs.map(p => `${p.id} (${p.priority})`).join(', ')
        : 'None';
      return [
        ['Condition', r.condition],
        ['Raw status', r.status],
        ['Since', r.sinceLabel],
        ['Times checked out', String(r.timesCheckedOut)],
        ['Last action', lastTxt],
        ['Pending request', pendingTxt],
        ['Product type', r.productType],
        ['Product type ID', r.productTypeId != null ? String(r.productTypeId) : '—'],
        ['Type image URL', r.productImage || '—'],
        ['Typical hold', r.typicalHoldHours != null ? `${r.typicalHoldHours}h (Sample)` : '—'],
        ['QR ID', r.qrCodeId],
        ['Record ID', String(r.dbId)],
        ['Department ID', r.departmentId ? String(r.departmentId) : '—'],
        ['Hospital ID', String(r.hospitalId)],
        ['Last known room', r.lastSeenRoom || '—'],
        ['Location source', r.locationKindLabel]
      ];
    }

    function sortIconHtml(colKey) {
      if (sortKey !== colKey) return `<svg width="13" height="13" aria-hidden="true" style="opacity:0.45;flex-shrink:0"><use href="#i-sort"></use></svg>`;
      const href = sortDir === 'asc' ? '#i-chevron-up' : '#i-chevron-down';
      return `<svg width="13" height="13" aria-hidden="true" style="flex-shrink:0"><use href="${href}"></use></svg>`;
    }

    function renderSkeleton(activeCols) {
      const tableWrap = q('#eq-table-wrap');
      const mobileList = q('#eq-mobile-list');
      const stateBox = q('#eq-state-box');
      stateBox.hidden = true;
      tableWrap.style.display = '';
      mobileList.hidden = false;

      q('#eq-thead').innerHTML = `<tr>${activeCols.map(c => `<th class="eq-col-${c.key}"><span class="eq-th-static">${esc(c.label)}</span></th>`).join('')}<th class="eq-col-actions is-sticky-right"><span class="eq-th-static">Actions</span></th></tr>`;
      const skelWidths = ['68%', '76%', '54%', '62%', '70%', '60%', '52%', '74%', '58%', '40%', '64%', '52%'];
      q('#eq-tbody').innerHTML = Array.from({ length: 8 }).map((_, i) => `
        <tr class="eq-row" aria-hidden="true">
          ${activeCols.map((c, j) => `<td class="eq-col-${c.key}"><div class="eq-cell-wrap"><span class="eq-skel-bar" style="width:${skelWidths[(i + j) % skelWidths.length]}"></span></div></td>`).join('')}
          <td class="eq-col-actions is-sticky-right"><span class="eq-skel-bar" style="width:72%"></span></td>
        </tr>
      `).join('');

      mobileList.innerHTML = Array.from({ length: 5 }).map(() => `
        <div class="eq-m-card" aria-hidden="true">
          <span class="eq-skel-bar" style="width:58%;height:16px"></span>
          <span class="eq-skel-bar" style="width:36%"></span>
          <span class="eq-skel-bar" style="width:78%"></span>
        </div>
      `).join('');
    }

    function renderError() {
      q('#eq-table-wrap').style.display = 'none';
      q('#eq-mobile-list').hidden = true;
      const box = q('#eq-state-box');
      box.hidden = false;
      box.innerHTML = `
        <svg width="26" height="26" aria-hidden="true"><use href="#i-alert"></use></svg>
        <h2 class="eq-state-title">Couldn't load equipment</h2>
        <p class="eq-state-text">The equipment list failed to load. Check your connection and retry.</p>
        <button type="button" class="btn-primary" id="eq-retry-btn">Retry</button>
      `;
      box.querySelector('#eq-retry-btn').addEventListener('click', () => {
        viewState = 'ready';
        if (window.location.hash.includes('state=')) {
          history.replaceState(null, '', '#/equipment');
        }
        render();
      });
    }

    function renderRowHtml(r, activeCols, stickyOffsets, lastStickyKey) {
      const cells = activeCols.map(c => {
        const isSticky = stickyOffsets.has(c.key);
        const cls = [
          `eq-col-${c.key}`,
          isSticky ? 'is-sticky-col' : '',
          c.key === lastStickyKey ? 'is-sticky-edge' : ''
        ].filter(Boolean).join(' ');
        const style = isSticky ? ` style="left:${stickyOffsets.get(c.key)}px"` : '';
        return `<td class="${cls}"${style}>${cellHtml(c.key, r)}</td>`;
      }).join('');

      return `
        <tr class="eq-row" tabindex="0" data-eq-id="${esc(r.id)}">
          ${cells}
          <td class="eq-col-actions is-sticky-right">
            <div class="eq-row-actions">
              <button type="button" class="eq-act-btn" data-eq-locate="${esc(r.id)}">Locate</button>
              <button type="button" class="eq-act-btn is-primary" data-eq-open="${esc(r.id)}">Open</button>
            </div>
          </td>
        </tr>
      `;
    }

    function renderMobileCardHtml(r) {
      const expanded = expandedCards.has(r.id);
      const roomLabel = r.status === 'In Use' ? 'Checked out to' : 'Last seen';
      const duration = r.status === 'In Use' && r.elapsedSeconds != null
        ? formatShortTimer(r.elapsedSeconds)
        : '—';

      return `
        <article class="eq-m-card" data-eq-m-card="${esc(r.id)}">
          <div class="eq-m-card-top">
            <div class="eq-m-id-group">
              <svg width="20" height="20" class="eq-device-icon" style="margin-top:2px" aria-hidden="true"><use href="#${esc(r.icon || 'pt-monitor')}"></use></svg>
              <div style="min-width:0">
                <div class="eq-m-title">${esc(r.name)}</div>
                <div class="eq-m-id">${esc(r.id)}</div>
              </div>
            </div>
            ${statusBadgeHtml(r.semanticState)}
          </div>

          <div class="eq-m-summary">
            <div>
              <div class="eq-m-kv-label">Ward</div>
              <div class="eq-m-kv-val">${esc(r.dept)}</div>
            </div>
            <div>
              <div class="eq-m-kv-label">${esc(roomLabel)}</div>
              <div class="eq-m-kv-val">${esc(r.room)}</div>
            </div>
            <div>
              <div class="eq-m-kv-label">Held by</div>
              <div class="eq-m-kv-val">${r.heldBy ? esc(r.heldBy) : '—'}</div>
            </div>
            <div>
              <div class="eq-m-kv-label">Duration</div>
              <div class="eq-m-kv-val eq-mono" data-m-timer="${esc(r.id)}">${esc(duration)}</div>
            </div>
          </div>

          <dl class="eq-m-details" id="eq-md-${esc(r.id)}"${expanded ? '' : ' hidden'}>
            ${mobileDetailRows(r).map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}
          </dl>

          <div class="eq-m-actions">
            <button type="button" class="eq-m-toggle-btn" data-m-toggle="${esc(r.id)}" aria-expanded="${expanded}" aria-controls="eq-md-${esc(r.id)}">
              <span>${expanded ? 'Hide details' : 'Show all details'}</span>
              <svg width="15" height="15" aria-hidden="true"><use href="${expanded ? '#i-chevron-up' : '#i-chevron-down'}"></use></svg>
            </button>
            <button type="button" class="eq-act-btn" data-eq-locate="${esc(r.id)}">Locate</button>
            <button type="button" class="eq-act-btn is-primary" data-eq-open="${esc(r.id)}">Open</button>
          </div>
        </article>
      `;
    }

    function render() {
      const counts = store.getCounts();
      const allRows = enrichAll();
      const rows = sortRows(allRows.filter(matchesFilters));
      const activeCols = COLUMN_DEFS.filter(c => visibleCols.has(c.key));

      // Sticky left offsets computed dynamically if either Device or Asset ID is hidden
      const stickyOffsets = new Map();
      let leftCursor = 0;
      let lastStickyKey = null;
      for (const c of activeCols) {
        if (c.stickyLeft) {
          stickyOffsets.set(c.key, leftCursor);
          leftCursor += c.width;
          lastStickyKey = c.key;
        }
      }

      // Header subtitle: "61 devices, showing N"
      q('#eq-sub').textContent = `${counts.total} devices, showing ${rows.length}`;

      // Ward chips with counts (matching Floor Map .wing-chip style)
      const wardCounts = new Map();
      for (const r of allRows) wardCounts.set(r.dept, (wardCounts.get(r.dept) || 0) + 1);
      q('#eq-ward-chips').innerHTML = [
        `<button type="button" class="wing-chip${wardFilter === 'all' ? ' active' : ''}" data-eq-ward="all" role="tab" aria-selected="${wardFilter === 'all'}"><span>All wards</span><span class="eq-chip-count">${counts.total}</span></button>`,
        ...DEPARTMENTS.map(d => `<button type="button" class="wing-chip${wardFilter === d ? ' active' : ''}" data-eq-ward="${esc(d)}" role="tab" aria-selected="${wardFilter === d}"><span>${esc(d)}</span><span class="eq-chip-count">${wardCounts.get(d) || 0}</span></button>`)
      ].join('');
      q('#eq-ward-chips').querySelectorAll('[data-eq-ward]').forEach(btn => {
        btn.addEventListener('click', () => {
          wardFilter = btn.dataset.eqWard;
          render();
        });
      });

      // Status chips with counts & shapes (matching Floor Map .legend-item style)
      const statusDefs = [
        { key: 'all', label: 'All', count: counts.total, shape: '' },
        { key: 'ready', label: 'Ready', count: counts.ready, shape: statusGlyphHtml('ready', 13) },
        { key: 'in_use', label: 'In use', count: counts.in_use, shape: statusGlyphHtml('in_use', 13) },
        { key: 'due', label: 'Due', count: counts.due, shape: statusGlyphHtml('due', 13) },
        { key: 'fault', label: 'Fault', count: counts.fault, shape: statusGlyphHtml('fault', 13) }
      ];
      q('#eq-status-chips').innerHTML = statusDefs.map(p => `
        <button type="button" class="legend-item" data-eq-status="${p.key}" aria-pressed="${statusFilter === p.key}">
          ${p.shape}
          <span>${p.label}</span>
          <span class="legend-count">${p.count}</span>
        </button>
      `).join('');
      q('#eq-status-chips').querySelectorAll('[data-eq-status]').forEach(btn => {
        btn.addEventListener('click', () => {
          statusFilter = btn.dataset.eqStatus;
          render();
        });
      });

      // Filter button badge
      const fCount = extraFilterCount();
      const badge = q('#eq-filters-count');
      badge.textContent = String(fCount);
      badge.hidden = fCount === 0;
      q('#eq-filters-btn').classList.toggle('has-active', fCount > 0);

      // View & density segmented states
      q('#eq-view-seg').querySelectorAll('[data-eq-view]').forEach(btn => {
        const active = btn.dataset.eqView === viewMode;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', String(active));
      });
      q('#eq-density-seg').querySelectorAll('[data-eq-density]').forEach(btn => {
        const active = btn.dataset.eqDensity === density;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-checked', String(active));
      });
      q('#eq-table').classList.toggle('is-comfortable', density === 'comfortable');

      // Active filter removable chips
      const activeChips = activeFilterChips();
      const activeBar = q('#eq-active-bar');
      if (activeChips.length) {
        activeBar.hidden = false;
        activeBar.innerHTML = activeChips.map(ch => `
          <span class="eq-active-chip">
            <span>${esc(ch.label)}</span>
            <button type="button" class="eq-active-chip-x" data-rm-filter="${esc(ch.key)}" aria-label="Remove filter ${esc(ch.label)}">
              <svg width="13" height="13" aria-hidden="true"><use href="#i-close"></use></svg>
            </button>
          </span>
        `).join('') + `<button type="button" class="eq-clear-inline" id="eq-bar-clear">Clear filters</button>`;
        activeBar.querySelectorAll('[data-rm-filter]').forEach(btn => {
          btn.addEventListener('click', () => removeFilter(btn.dataset.rmFilter));
        });
        activeBar.querySelector('#eq-bar-clear').addEventListener('click', clearAllFilters);
      } else {
        activeBar.hidden = true;
        activeBar.innerHTML = '';
      }

      // Sync open popover/sheet live state WITHOUT wiping DOM/focus
      if (openMenu === 'filters') {
        if (isNarrowScreen()) {
          syncFilterInputs(q('#eq-sheet-body'), 'eq-sh');
          q('#eq-sheet-apply').textContent = `Show ${rows.length} ${rows.length === 1 ? 'device' : 'devices'}`;
        } else {
          syncFilterInputs(q('#eq-filters-popover'), 'eq-fp');
        }
      }

      // Loading / Error states
      if (viewState === 'loading') {
        renderSkeleton(activeCols);
        return;
      }
      if (viewState === 'error') {
        renderError();
        return;
      }

      // Empty state
      const tableWrap = q('#eq-table-wrap');
      const mobileList = q('#eq-mobile-list');
      const stateBox = q('#eq-state-box');
      if (!rows.length) {
        tableWrap.style.display = 'none';
        mobileList.hidden = true;
        stateBox.hidden = false;
        stateBox.innerHTML = `
          <svg width="24" height="24" aria-hidden="true"><use href="#i-search"></use></svg>
          <h2 class="eq-state-title">Nothing matches these filters</h2>
          <p class="eq-state-text">Clear filters to see all ${counts.total} devices.</p>
          <button type="button" class="btn-primary" id="eq-empty-clear">Clear filters</button>
        `;
        stateBox.querySelector('#eq-empty-clear').addEventListener('click', clearAllFilters);
        return;
      }

      stateBox.hidden = true;
      tableWrap.style.display = '';
      mobileList.hidden = false;

      // Table thead
      q('#eq-thead').innerHTML = `
        <tr>
          ${activeCols.map(c => {
            const isSticky = stickyOffsets.has(c.key);
            const cls = [
              `eq-col-${c.key}`,
              isSticky ? 'is-sticky-col' : '',
              c.key === lastStickyKey ? 'is-sticky-edge' : ''
            ].filter(Boolean).join(' ');
            const style = isSticky ? ` style="left:${stickyOffsets.get(c.key)}px"` : '';
            const ariaSort = sortKey === c.key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';
            return `<th class="${cls}"${style} aria-sort="${ariaSort}"><button type="button" class="eq-sort-btn${sortKey === c.key ? ' is-sorted' : ''}" data-sort-col="${esc(c.key)}"><span>${esc(c.label)}</span>${sortIconHtml(c.key)}</button></th>`;
          }).join('')}
          <th class="eq-col-actions is-sticky-right"><span class="eq-th-static">Actions</span></th>
        </tr>
      `;
      q('#eq-thead').querySelectorAll('[data-sort-col]').forEach(btn => {
        btn.addEventListener('click', () => {
          const key = btn.dataset.sortCol;
          if (sortKey === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
          else { sortKey = key; sortDir = key === 'status' || key === 'heldFor' || key === 'timesCheckedOut' || key === 'pendingRequest' ? 'desc' : 'asc'; }
          render();
        });
      });

      // Table tbody (flat or grouped by ward)
      const colSpan = activeCols.length + 1;
      if (viewMode === 'grouped') {
        const chunks = [];
        for (const dept of DEPARTMENTS) {
          const grp = rows.filter(r => r.dept === dept);
          if (!grp.length) continue;
          const readyN = grp.filter(r => r.semanticState === 'ready').length;
          const inUseN = grp.filter(r => r.semanticState === 'in_use').length;
          const dueN = grp.filter(r => r.semanticState === 'due').length;
          const faultN = grp.filter(r => r.semanticState === 'fault').length;
          const parts = [
            `${grp.length} ${grp.length === 1 ? 'device' : 'devices'}`,
            readyN ? `${readyN} ready` : '',
            inUseN ? `${inUseN} in use` : '',
            dueN ? `${dueN} due` : '',
            faultN ? `${faultN} fault` : ''
          ].filter(Boolean).join(', ');
          chunks.push(`<tr class="eq-group-row"><td colspan="${colSpan}"><div class="eq-group-inner"><span>${esc(dept)}</span><span class="eq-group-meta">${esc(parts)}</span></div></td></tr>`);
          for (const r of grp) chunks.push(renderRowHtml(r, activeCols, stickyOffsets, lastStickyKey));
        }
        q('#eq-tbody').innerHTML = chunks.join('');
      } else {
        q('#eq-tbody').innerHTML = rows.map(r => renderRowHtml(r, activeCols, stickyOffsets, lastStickyKey)).join('');
      }

      // Bind desktop row actions
      q('#eq-tbody').querySelectorAll('.eq-row').forEach(tr => {
        tr.addEventListener('click', e => {
          if (e.target.closest('button')) return;
          window.MEDI_APP.openDetail(tr.dataset.eqId);
        });
        tr.addEventListener('keydown', e => {
          if (e.target !== tr) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            window.MEDI_APP.openDetail(tr.dataset.eqId);
          }
        });
      });
      q('#eq-tbody').querySelectorAll('[data-eq-locate]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          window.MEDI_APP.locate(btn.dataset.eqLocate);
        });
      });
      q('#eq-tbody').querySelectorAll('[data-eq-open]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          window.MEDI_APP.openDetail(btn.dataset.eqOpen);
        });
      });
      q('#eq-tbody').querySelectorAll('[data-room-locate]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const eq = store.getDevice(btn.dataset.roomLocate);
          if (eq) window.MEDI_APP.locateRoom(eq.dept, eq.room);
        });
      });
      q('#eq-tbody').querySelectorAll('[data-open-req]').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          window.MEDI_APP.navigate(`#/requests/${encodeURIComponent(btn.dataset.openReq)}`);
        });
      });

      // Mobile cards
      mobileList.innerHTML = rows.map(renderMobileCardHtml).join('');
      mobileList.querySelectorAll('[data-m-toggle]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.mToggle;
          const next = !expandedCards.has(id);
          if (next) expandedCards.add(id);
          else expandedCards.delete(id);
          const dl = q(`#eq-md-${CSS.escape(id)}`);
          if (dl) dl.hidden = !next;
          btn.setAttribute('aria-expanded', String(next));
          btn.querySelector('span').textContent = next ? 'Hide details' : 'Show all details';
          btn.querySelector('use').setAttribute('href', next ? '#i-chevron-up' : '#i-chevron-down');
        });
      });
      mobileList.querySelectorAll('[data-eq-locate]').forEach(btn => {
        btn.addEventListener('click', () => window.MEDI_APP.locate(btn.dataset.eqLocate));
      });
      mobileList.querySelectorAll('[data-eq-open]').forEach(btn => {
        btn.addEventListener('click', () => window.MEDI_APP.openDetail(btn.dataset.eqOpen));
      });
    }

    // Update live timers in place every 10s without resetting hover/focus/scroll
    function tickTimers() {
      if (viewState !== 'ready') return;
      root.querySelectorAll('[data-timer-cell]').forEach(cell => {
        const eq = store.getDevice(cell.dataset.timerCell);
        if (!eq || eq.status !== 'In Use') return;
        const sec = store.getElapsedSeconds(eq);
        if (sec == null) return;
        const txt = cell.querySelector('[data-timer-text]');
        if (txt) txt.textContent = formatShortTimer(sec);
        const fill = cell.querySelector('[data-timer-fill]');
        if (fill) {
          fill.style.width = `${Math.min(100, (sec / (STALE_CHECKOUT_HOURS * 3600)) * 100).toFixed(1)}%`;
          fill.classList.toggle('is-due', sec >= STALE_CHECKOUT_HOURS * 3600);
        }
      });
      root.querySelectorAll('[data-m-timer]').forEach(el => {
        const eq = store.getDevice(el.dataset.mTimer);
        if (!eq || eq.status !== 'In Use') return;
        const sec = store.getElapsedSeconds(eq);
        if (sec != null) el.textContent = formatShortTimer(sec);
      });
    }

    // Bind static controls
    q('#eq-search').addEventListener('input', e => {
      search = e.target.value;
      render();
    });

    q('#eq-filters-btn').addEventListener('click', e => {
      e.stopPropagation();
      openMenu = openMenu === 'filters' ? null : 'filters';
      if (openMenu === 'filters') {
        const allRows = enrichAll();
        if (isNarrowScreen()) renderFiltersSheet(allRows, allRows.filter(matchesFilters).length);
        else renderFiltersPopover(allRows);
      }
      syncMenuVisibility();
    });

    q('#eq-columns-btn').addEventListener('click', e => {
      e.stopPropagation();
      openMenu = openMenu === 'columns' ? null : 'columns';
      if (openMenu === 'columns') renderColumnsPopover();
      syncMenuVisibility();
    });

    q('#eq-view-seg').querySelectorAll('[data-eq-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        viewMode = btn.dataset.eqView;
        persistViewPrefs();
        render();
      });
    });

    q('#eq-density-seg').querySelectorAll('[data-eq-density]').forEach(btn => {
      btn.addEventListener('click', () => {
        density = btn.dataset.eqDensity;
        persistViewPrefs();
        render();
      });
    });

    q('#eq-sheet-close').addEventListener('click', () => { openMenu = null; syncMenuVisibility(); });
    q('#eq-sheet-apply').addEventListener('click', () => { openMenu = null; syncMenuVisibility(); });
    q('#eq-sheet-clear').addEventListener('click', () => {
      clearAllFilters();
      const allRows = enrichAll();
      renderFiltersSheet(allRows, allRows.filter(matchesFilters).length);
    });
    q('#eq-filter-sheet').addEventListener('click', e => {
      if (e.target.id === 'eq-filter-sheet') { openMenu = null; syncMenuVisibility(); }
    });

    function onDocClick(e) {
      if (!openMenu) return;
      if (!e.target || !e.target.isConnected) return;
      if (e.target.closest('#eq-filters-anchor') || e.target.closest('#eq-columns-anchor') || e.target.closest('.eq-sheet')) return;
      openMenu = null;
      syncMenuVisibility();
    }
    function onKeyDown(e) {
      if (e.key === 'Escape' && openMenu) {
        openMenu = null;
        syncMenuVisibility();
      }
    }
    function onResize() {
      if (openMenu) syncMenuVisibility();
    }

    function onHashChange() {
      const nextState = readStateParamFromHash();
      if (nextState !== viewState && window.location.hash.startsWith('#/equipment')) {
        viewState = nextState;
        render();
      }
    }

    document.addEventListener('click', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('hashchange', onHashChange);

    const timerHandle = setInterval(tickTimers, 10000);
    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'reset') render();
    });

    // Public state switcher for state verification (#/equipment?state=loading|error)
    window.MEDI_EQUIPMENT_API = {
      setViewState(next) {
        viewState = (next === 'loading' || next === 'error') ? next : 'ready';
        render();
      }
    };

    render();
    return () => {
      clearInterval(timerHandle);
      unsub();
      document.removeEventListener('click', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('hashchange', onHashChange);
      if (sheetEl && sheetEl.parentNode) sheetEl.parentNode.removeChild(sheetEl);
      if (window.MEDI_EQUIPMENT_API) window.MEDI_EQUIPMENT_API = null;
    };
  };
})();
