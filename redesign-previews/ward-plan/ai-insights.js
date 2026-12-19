/* ============================================================
   MediTrack — Insights Engine ("Linoleum and Ink")
   Computes real counts directly from window.WARD_DATA (61 devices).
   Sections: Today, Fleet by ward, Held longer than usual,
   Check-outs this week, Weekly analysis (Manager only).
   Staff: "Insights are for managers and senior doctors."
   ============================================================ */

(function () {
  const { DEPARTMENTS, EQUIPMENT, getSemanticState, formatTimer } = window.WARD_DATA;
  const params = new URLSearchParams(window.location.search);

  const USERS = {
    'Manager': { name: 'Dr. Rao', initials: 'DR', role: 'Manager' },
    'Senior Doctor': { name: 'Dr. Mehta', initials: 'DM', role: 'Senior Doctor' },
    'Staff': { name: 'Nurse Priya', initials: 'NP', role: 'Staff' }
  };

  // Daily findings grounded directly in real WARD_DATA records
  const DAILY_FINDINGS = [
    {
      text: 'Hospital Bed A has been checked out for 48 hours and passed the 24-hour review mark.',
      assetId: 'MT-GW-006',
      room: 'General Ward, Room 101',
      status: 'due'
    },
    {
      text: 'Portable Monitor B is marked Out of Order with its location unset and cannot be checked out.',
      assetId: 'MT-RD-008',
      room: 'Radiology, Other / Unspecified',
      status: 'fault'
    },
    {
      text: 'Hospital Bed C reached 24 hours 30 minutes on its current hold and should be confirmed with ward staff.',
      assetId: 'MT-GW-008',
      room: 'General Ward, Room 104',
      status: 'due'
    },
    {
      text: 'Patient Monitor B needs maintenance and is sitting in holding with no confirmed bed.',
      assetId: 'MT-ICU-008',
      room: 'ICU, Other / Unspecified',
      status: 'due'
    },
    {
      text: 'Ventilator C is requested urgently by Emergency while actively in use with Syringe Pump A at the same bed.',
      assetId: 'MT-ICU-003',
      room: 'ICU, Bed 4',
      status: 'in_use'
    }
  ];

  // Sample typical hold baselines (hours) for active devices — labeled Sample in UI
  const SAMPLE_TYPICAL_HOLD_HOURS = {
    'MT-GW-006': 18.0,
    'MT-GW-008': 18.0,
    'MT-MW-006': 8.0,
    'MT-ICU-007': 6.0
  };

  // Sample 7-day check-out counts (audit log sample series, labeled Sample in UI)
  const CHECKOUT_DAYS = [
    { day: '13 Dec', count: 14 },
    { day: '14 Dec', count: 18 },
    { day: '15 Dec', count: 21 },
    { day: '16 Dec', count: 19 },
    { day: '17 Dec', count: 24 },
    { day: '18 Dec', count: 22 },
    { day: '19 Dec', count: 16 }
  ];

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    role: USERS[params.get('role')] ? params.get('role') : 'Manager',
    weeklyState: ['ready', 'cooldown', 'empty', 'generating', 'failed'].includes(params.get('state'))
      ? params.get('state')
      : 'ready',
    cooldownMinutes: 24,
    generatedAt: '19 Dec 2026, 18:52'
  };

  const $ = id => document.getElementById(id);

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('ai-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('ai-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    $('ai-menu-theme').textContent = state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  }

  function statusGlyphHtml(st, size = 13) {
    if (st === 'ready') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="var(--room)" stroke="var(--st-ready)" stroke-width="2"></circle><path d="M5.2 8.2l1.8 1.8 3.8-3.8" fill="none" stroke="var(--st-ready)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
    }
    if (st === 'in_use') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="3" fill="var(--st-inuse)"></rect><circle cx="8" cy="8" r="3.2" fill="none" stroke="var(--on-inuse)" stroke-width="1.4"></circle><path d="M8 6.2V8l1.3.8" fill="none" stroke="var(--on-inuse)" stroke-width="1.4" stroke-linecap="round"></path></svg>`;
    }
    if (st === 'due') {
      return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2L14.5 13.5H1.5Z" fill="var(--st-due)"></path><path d="M8 6.1v3.2" stroke="var(--on-due)" stroke-width="1.6" stroke-linecap="round"></path><circle cx="8" cy="11.3" r="0.85" fill="var(--on-due)"></circle></svg>`;
    }
    return `<svg width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1L15 8L8 15L1 8Z" fill="var(--st-fault)"></path><path d="M8 4.4v4" stroke="var(--on-fault)" stroke-width="1.9" stroke-linecap="round"></path><circle cx="8" cy="11.2" r="0.95" fill="var(--on-fault)"></circle></svg>`;
  }

  function buildWeeklyReportHtml() {
    // Live counts straight from WARD_DATA
    const counts = { ready: 0, in_use: 0, due: 0, fault: 0 };
    const holdingCount = EQUIPMENT.filter(e => e.room === 'Other / Unspecified').length;
    EQUIPMENT.forEach(e => counts[getSemanticState(e)]++);
    const total = EQUIPMENT.length || 1;

    const deptLoads = DEPARTMENTS.map(dept => ({
      dept,
      active: EQUIPMENT.filter(e => e.dept === dept && e.status === 'In Use').length
    }));
    const maxActive = Math.max(1, ...deptLoads.map(d => d.active));

    // Small ink-only 7-day SVG column chart
    return `
      <article class="ai-doc">
        <header class="ai-doc-header">
          <h3 class="ai-doc-title">Weekly equipment report</h3>
          <div class="ai-doc-meta">
            <span>Period: 12 Dec to 19 Dec 2026</span>
            <span class="mono">Generated ${esc(state.generatedAt)}</span>
          </div>
          <p class="ai-doc-disclosure">Generated from this hospital's own check-out, condition, and request records on ${esc(state.generatedAt)}.</p>
        </header>

        <section class="ai-doc-section">
          <h4 class="ai-doc-h3">Active holds by department</h4>
          <p class="ai-doc-p">Operation Theatre currently holds the most checked-out devices (${deptLoads.find(d => d.dept === 'Operation Theatre').active}), while General Ward (${deptLoads.find(d => d.dept === 'General Ward').active}) and Maternity Ward (${deptLoads.find(d => d.dept === 'Maternity Ward').active}) sit next. ICU (${deptLoads.find(d => d.dept === 'ICU').active}), Emergency (${deptLoads.find(d => d.dept === 'Emergency').active}), and Radiology (${deptLoads.find(d => d.dept === 'Radiology').active}) each carry three active holds.</p>
          <div class="ai-chart-wrap">
            <div class="ai-chart-caption">Devices currently in use by department</div>
            <div class="ai-bar-list">
              ${deptLoads.map(d => `
                <div class="ai-bar-row">
                  <span class="ai-bar-label">${esc(d.dept)}</span>
                  <span class="ai-bar-track"><span class="ai-bar-ink" style="display:block;width:${Math.round((d.active / maxActive) * 100)}%"></span></span>
                  <span class="ai-bar-val">${d.active}</span>
                </div>
              `).join('')}
            </div>
          </div>
        </section>

        <section class="ai-doc-section">
          <h4 class="ai-doc-h3">Fleet status</h4>
          <p class="ai-doc-p">Out of ${total} registered devices, ${counts.ready} are ready for immediate use, ${counts.in_use} are actively held, ${counts.due} are due for maintenance or past the 24-hour review mark, and ${counts.fault} is out of order.</p>
          <div class="ai-chart-wrap">
            <div class="ai-chart-caption">Current equipment status across all six departments</div>
            <div class="ai-status-bar" role="img" aria-label="${counts.ready} ready, ${counts.in_use} in use, ${counts.due} due, ${counts.fault} fault">
              <span class="ai-sb-ready" style="width:${(counts.ready / total) * 100}%"></span>
              <span class="ai-sb-inuse" style="width:${(counts.in_use / total) * 100}%"></span>
              <span class="ai-sb-due" style="width:${(counts.due / total) * 100}%"></span>
              <span class="ai-sb-fault" style="width:${(counts.fault / total) * 100}%"></span>
            </div>
            <div class="ai-status-key">
              <span class="ai-sk-item">${statusGlyphHtml('ready', 13)}<span>Ready ${counts.ready}</span></span>
              <span class="ai-sk-item">${statusGlyphHtml('in_use', 13)}<span>In use ${counts.in_use}</span></span>
              <span class="ai-sk-item">${statusGlyphHtml('due', 13)}<span>Due ${counts.due}</span></span>
              <span class="ai-sk-item">${statusGlyphHtml('fault', 13)}<span>Fault ${counts.fault}</span></span>
            </div>
          </div>
        </section>

        <section class="ai-doc-section">
          <h4 class="ai-doc-h3">Follow-up items</h4>
          <ul class="ai-doc-list">
            <li>Verify two General Ward bed holds past 24 hours (<span class="mono">MT-GW-006</span>, <span class="mono">MT-GW-008</span>) and release them if returned.</li>
            <li>Assign confirmed rooms for ${holdingCount} items currently recorded under Other / Unspecified.</li>
            <li>Review repair status for <span class="mono">MT-RD-008</span> (Portable Monitor B, Out of Order).</li>
          </ul>
        </section>
      </article>
    `;
  }

  function startGeneration() {
    state.weeklyState = 'generating';
    render();
    setTimeout(() => {
      state.weeklyState = 'cooldown';
      state.cooldownMinutes = 30;
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      state.generatedAt = `19 Dec 2026, ${hh}:${mm}`;
      render();
      showToast('Weekly analysis generated.');
    }, 1600);
  }

  function renderFleetByWard() {
    $('ai-fleet-meta').textContent = `${EQUIPMENT.length} devices`;
    const rows = DEPARTMENTS.map(dept => {
      const items = EQUIPMENT.filter(e => e.dept === dept);
      const c = { ready: 0, in_use: 0, due: 0, fault: 0 };
      items.forEach(e => c[getSemanticState(e)]++);
      return `
        <tr>
          <td>${esc(dept)}</td>
          <td class="ai-num-mono">${c.ready}</td>
          <td class="ai-num-mono">${c.in_use}</td>
          <td class="ai-num-mono${c.due ? '' : ' ai-num-muted'}">${c.due}</td>
          <td class="ai-num-mono${c.fault ? '' : ' ai-num-muted'}">${c.fault}</td>
          <td class="ai-num-mono ai-num-muted">${items.length}</td>
        </tr>
      `;
    }).join('');

    $('ai-fleet-table').innerHTML = `
      <table class="ai-ward-table">
        <thead>
          <tr>
            <th>Ward</th>
            <th><span class="ai-th-inner">${statusGlyphHtml('ready', 12)}<span>Ready</span></span></th>
            <th><span class="ai-th-inner">${statusGlyphHtml('in_use', 12)}<span>In use</span></span></th>
            <th><span class="ai-th-inner">${statusGlyphHtml('due', 12)}<span>Due</span></span></th>
            <th><span class="ai-th-inner">${statusGlyphHtml('fault', 12)}<span>Fault</span></span></th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    `;
  }

  function renderLongHolds() {
    const list = EQUIPMENT
      .filter(e => e.status === 'In Use' && e.hoursAgo != null && SAMPLE_TYPICAL_HOLD_HOURS[e.id] && e.hoursAgo > SAMPLE_TYPICAL_HOLD_HOURS[e.id])
      .sort((a, b) => (b.hoursAgo - SAMPLE_TYPICAL_HOLD_HOURS[b.id]) - (a.hoursAgo - SAMPLE_TYPICAL_HOLD_HOURS[a.id]));

    if (!list.length) {
      $('ai-long-holds').innerHTML = `<div class="ai-finding"><div><p class="ai-finding-text">No active holds exceed their typical duration. Open Floor Map to check current rooms.</p></div><a class="ai-locate-btn" href="index.html">Open Floor Map</a></div>`;
      return;
    }

    $('ai-long-holds').innerHTML = list.map(eq => {
      const st = getSemanticState(eq);
      const typical = SAMPLE_TYPICAL_HOLD_HOURS[eq.id];
      return `
        <div class="ai-finding">
          <div>
            <p class="ai-finding-text">${esc(eq.name)} has been held for <span class="mono">${esc(formatTimer(eq.hoursAgo))}</span> (typical <span class="mono">${esc(formatTimer(typical))}</span>, Sample).</p>
            <div class="ai-finding-refs">
              <span class="ai-finding-status">${statusGlyphHtml(st, 13)}<span class="mono">${esc(eq.id)}</span></span>
              <span>${esc(eq.dept)}, ${esc(eq.room)}</span>
              <span>${esc(eq.heldBy || 'Unassigned')}</span>
            </div>
          </div>
          <a class="ai-locate-btn" href="index.html" data-locate="${esc(eq.id)}">
            <svg width="15" height="15" aria-hidden="true"><use href="#i-pin"></use></svg>
            <span>Locate</span>
          </a>
        </div>
      `;
    }).join('');
  }

  function renderWeekCheckouts() {
    const maxDay = Math.max(...CHECKOUT_DAYS.map(d => d.count));
    const colSvgBars = CHECKOUT_DAYS.map((d, i) => {
      const x = 18 + i * 74;
      const h = Math.round((d.count / maxDay) * 76);
      const y = 96 - h;
      return `
        <rect x="${x}" y="${y}" width="40" height="${h}" rx="3" fill="var(--ink)"></rect>
        <text x="${x + 20}" y="${y - 6}" text-anchor="middle" font-family="Atkinson Hyperlegible Mono, ui-monospace, monospace" font-size="11" font-weight="700" fill="var(--ink)">${d.count}</text>
        <text x="${x + 20}" y="114" text-anchor="middle" font-size="11" fill="var(--ink-2)">${d.day}</text>
      `;
    }).join('');

    $('ai-week-checkouts').innerHTML = `
      <div class="ai-chart-caption">Daily check-outs recorded in the audit log (13 Dec to 19 Dec, Sample series)</div>
      <svg class="ai-col-chart" viewBox="0 0 540 124" role="img" aria-label="Bar chart of daily check-outs over 7 days">
        <line x1="12" y1="96" x2="528" y2="96" stroke="var(--hairline-strong)" stroke-width="1"></line>
        ${colSvgBars}
      </svg>
    `;
  }

  function renderFindings() {
    $('ai-findings').innerHTML = DAILY_FINDINGS.map(f => `
      <div class="ai-finding">
        <div>
          <p class="ai-finding-text">${esc(f.text)}</p>
          <div class="ai-finding-refs">
            <span class="ai-finding-status">${statusGlyphHtml(f.status, 13)}<span class="mono">${esc(f.assetId)}</span></span>
            <span>${esc(f.room)}</span>
          </div>
        </div>
        <a class="ai-locate-btn" href="index.html" data-locate="${esc(f.assetId)}">
          <svg width="15" height="15" aria-hidden="true"><use href="#i-pin"></use></svg>
          <span>Locate</span>
        </a>
      </div>
    `).join('');
  }

  function renderWeekly() {
    const section = $('ai-weekly-section');
    const control = $('ai-weekly-control');
    const body = $('ai-weekly-body');

    // Senior Doctor sees Today findings only; weekly deep analysis is Manager only
    if (state.role !== 'Manager') {
      control.innerHTML = '';
      body.innerHTML = `
        <div class="ai-state-panel">
          <h3 class="ai-state-title">Weekly analysis is for managers</h3>
          <p class="ai-state-text">Senior doctors can review Today, Fleet by ward, Held longer than usual, and Check-outs this week above.</p>
        </div>
      `;
      section.hidden = false;
      return;
    }

    if (state.weeklyState === 'empty') {
      control.innerHTML = '';
      body.innerHTML = `
        <div class="ai-state-panel">
          <h3 class="ai-state-title">No weekly analysis yet. Generate one to see this week's patterns.</h3>
          <p class="ai-state-text">Generating reads the last 7 days of hospital checkout, condition, and request records.</p>
          <button type="button" class="ai-btn-primary" id="ai-gen-empty">Generate weekly analysis</button>
        </div>
      `;
      $('ai-gen-empty').addEventListener('click', startGeneration);
      return;
    }

    if (state.weeklyState === 'generating') {
      // Progress shown in control ONLY (not repeated)
      control.innerHTML = `
        <span class="ai-progress-inline" role="status" aria-live="polite">
          <span class="ai-prog-track" aria-hidden="true"><span class="ai-prog-fill"></span></span>
          <span>Generating analysis…</span>
        </span>
      `;
      body.innerHTML = `
        <div class="ai-state-panel">
          <h3 class="ai-state-title">Reading this week's records</h3>
          <p class="ai-state-text">Summarizing checkouts, maintenance flags, and request activity across all six departments.</p>
          <div class="ai-gen-bar" aria-hidden="true"><div class="ai-gen-fill"></div></div>
        </div>
      `;
      return;
    }

    if (state.weeklyState === 'failed') {
      control.innerHTML = '';
      body.innerHTML = `
        <div class="ai-state-panel">
          <h3 class="ai-state-title">Weekly analysis did not finish</h3>
          <p class="ai-state-text">The report service timed out before returning a summary. No hospital records were changed.</p>
          <button type="button" class="ai-btn-primary" id="ai-retry-btn">Retry</button>
        </div>
      `;
      $('ai-retry-btn').addEventListener('click', startGeneration);
      return;
    }

    if (state.weeklyState === 'cooldown') {
      // Plain text (NOT a disabled grey button)
      control.innerHTML = `<span class="ai-cooldown-text">Available again in ${state.cooldownMinutes} min</span>`;
      body.innerHTML = buildWeeklyReportHtml();
      return;
    }

    // ready
    control.innerHTML = `<button type="button" class="ai-btn-primary" id="ai-gen-btn">Generate weekly analysis</button>`;
    $('ai-gen-btn').addEventListener('click', startGeneration);
    body.innerHTML = buildWeeklyReportHtml();
  }

  function render() {
    const u = USERS[state.role];
    $('ai-user-initials').textContent = u.initials;
    $('ai-user-name').textContent = u.name;
    $('ai-role-tag').textContent = state.role;

    document.querySelectorAll('[data-role]').forEach(b => b.classList.toggle('is-active', b.dataset.role === state.role));
    document.querySelectorAll('[data-wstate]').forEach(b => b.classList.toggle('is-active', b.dataset.wstate === state.weeklyState));

    const allowed = state.role === 'Manager' || state.role === 'Senior Doctor';
    document.querySelectorAll('[data-nav-insights]').forEach(el => { el.hidden = !allowed; });
    $('ai-blocked').hidden = allowed;
    $('ai-workspace').hidden = !allowed;
    if (!allowed) return;

    $('ai-role-sub').textContent = state.role === 'Manager'
      ? 'Daily findings, fleet by ward, usage patterns, and weekly analysis from hospital records.'
      : 'Daily findings, fleet by ward, and usage patterns from hospital records.';

    renderFindings();
    renderFleetByWard();
    renderLongHolds();
    renderWeekCheckouts();
    renderWeekly();
  }

  // Events
  const openMenu = () => { $('ai-menu-overlay').hidden = false; };
  const closeMenu = () => { $('ai-menu-overlay').hidden = true; };
  $('ai-btn-user').addEventListener('click', openMenu);
  $('ai-btn-menu').addEventListener('click', openMenu);
  $('ai-menu-close').addEventListener('click', closeMenu);
  $('ai-menu-overlay').addEventListener('click', e => { if (e.target.id === 'ai-menu-overlay') closeMenu(); });

  $('ai-btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('ai-menu-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  document.querySelectorAll('[data-role]').forEach(btn => {
    btn.addEventListener('click', () => { state.role = btn.dataset.role; closeMenu(); render(); });
  });
  document.querySelectorAll('[data-wstate]').forEach(btn => {
    btn.addEventListener('click', () => { state.weeklyState = btn.dataset.wstate; closeMenu(); render(); });
  });

  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });

  applyTheme(state.theme);
  render();
})();
