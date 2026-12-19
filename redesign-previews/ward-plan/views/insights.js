/* ============================================================
   MediTrack — AI Insights View (#/insights)
   Live findings, Fleet by ward, Held longer than usual,
   Weekly analysis (Manager only). Staff blocked.
   Every finding links to its device detail, room, and Locate.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const {
    DEPARTMENTS,
    STALE_CHECKOUT_HOURS,
    SAMPLE_TYPICAL_HOLD_HOURS,
    CHECKOUT_DAYS,
    formatTimer
  } = window.WARD_DATA;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, statusGlyphHtml, showToast } = ui;

  window.MEDI_VIEWS.insights = function mountInsights(root) {
    let genTimer = null;

    root.innerHTML = `
      <div class="ai-main">
        <section class="ai-blocked" id="ai-blocked" hidden aria-label="Access restricted">
          <span class="ai-blocked-icon" aria-hidden="true">
            <svg width="26" height="26"><use href="#i-lock"></use></svg>
          </span>
          <h1 class="ai-blocked-title">Insights are for managers and senior doctors.</h1>
          <p class="ai-blocked-sub">Return to the floor map to find or request equipment.</p>
          <button type="button" class="ai-btn-primary" id="ai-go-map">Go to Floor Map</button>
        </section>

        <div id="ai-workspace">
          <div class="ai-page-head">
            <div>
              <h1 class="ai-title">AI Insights</h1>
              <p class="ai-sub" id="ai-role-sub"></p>
            </div>
            <span class="ai-role-tag" id="ai-role-tag"></span>
          </div>

          <section class="ai-today-section" aria-label="Today's findings">
            <div class="ai-section-head">
              <h2 class="ai-section-title">Today</h2>
              <span class="ai-section-meta">19 Dec 2026</span>
            </div>
            <div class="ai-findings" id="ai-findings"></div>
          </section>

          <section class="ai-today-section" aria-label="Fleet by ward">
            <div class="ai-section-head">
              <h2 class="ai-section-title">Fleet by ward</h2>
              <span class="ai-section-meta" id="ai-fleet-meta"></span>
            </div>
            <div class="ai-table-panel" id="ai-fleet-table"></div>
          </section>

          <section class="ai-today-section" aria-label="Held longer than usual">
            <div class="ai-section-head">
              <h2 class="ai-section-title">Held longer than usual</h2>
              <span class="ai-sample-tag">Sample typical holds</span>
            </div>
            <div class="ai-findings" id="ai-long-holds"></div>
          </section>

          <section class="ai-today-section" aria-label="Check-outs this week">
            <div class="ai-section-head">
              <h2 class="ai-section-title">Check-outs this week</h2>
              <span class="ai-sample-tag">Sample</span>
            </div>
            <div class="ai-chart-panel" id="ai-week-checkouts"></div>
          </section>

          <section class="ai-weekly-section" id="ai-weekly-section" aria-label="Weekly analysis">
            <div class="ai-weekly-bar">
              <h2 class="ai-section-title">Weekly analysis</h2>
              <div id="ai-weekly-control"></div>
            </div>
            <div id="ai-weekly-body"></div>
          </section>
        </div>
      </div>
    `;

    const q = sel => root.querySelector(sel);

    function computeDailyFindings() {
      const s = store.getState();
      const findings = [];

      s.equipment.forEach(eq => {
        const st = store.getEffectiveSemanticState(eq);
        if (eq.condition === 'Out of Order') {
          findings.push({
            text: `${eq.name} is marked Out of Order at ${eq.room} and cannot be checked out.`,
            eq, status: 'fault'
          });
        } else if (eq.status === 'In Use' && (store.getElapsedSeconds(eq) || 0) / 3600 >= STALE_CHECKOUT_HOURS) {
          findings.push({
            text: `${eq.name} has been checked out for ${formatTimer((store.getElapsedSeconds(eq) || 0) / 3600)} and passed the 24-hour review mark.`,
            eq, status: 'due'
          });
        } else if (eq.condition === 'Needs Maintenance') {
          findings.push({
            text: `${eq.name} needs maintenance and is recorded at ${eq.room}.`,
            eq, status: 'due'
          });
        } else if (st === 'in_use' && s.requests.some(r => r.status === 'Pending' && r.priority === 'Urgent' && r.equipmentId === eq.id)) {
          const req = s.requests.find(r => r.status === 'Pending' && r.priority === 'Urgent' && r.equipmentId === eq.id);
          findings.push({
            text: `${eq.name} is requested urgently by ${req.dept} while actively in use at ${eq.room}.`,
            eq, status: 'in_use'
          });
        }
      });

      const order = { fault: 4, due: 3, in_use: 2, ready: 1 };
      return findings.sort((a, b) => (order[b.status] || 0) - (order[a.status] || 0)).slice(0, 6);
    }

    function renderFindingRow(eq, st, text) {
      return `
        <div class="ai-finding">
          <div>
            <p class="ai-finding-text">${esc(text)}</p>
            <div class="ai-finding-refs">
              <button type="button" class="ai-ref-link" data-ai-detail="${esc(eq.id)}">
                ${statusGlyphHtml(st, 13)}
                <span class="mono">${esc(eq.id)}</span>
              </button>
              <button type="button" class="ai-ref-link" data-ai-room="${esc(eq.id)}">${esc(eq.dept)}, ${esc(eq.room)}</button>
            </div>
          </div>
          <button type="button" class="ai-locate-btn" data-ai-locate="${esc(eq.id)}">
            <svg width="15" height="15" aria-hidden="true"><use href="#i-pin"></use></svg>
            <span>Locate</span>
          </button>
        </div>
      `;
    }

    function wireFindingLinks(container) {
      container.querySelectorAll('[data-ai-detail]').forEach(btn => {
        btn.addEventListener('click', () => window.MEDI_APP.openDetail(btn.dataset.aiDetail));
      });
      container.querySelectorAll('[data-ai-room]').forEach(btn => {
        btn.addEventListener('click', () => {
          const eq = store.getDevice(btn.dataset.aiRoom);
          if (eq) window.MEDI_APP.locateRoom(eq.dept, eq.room);
        });
      });
      container.querySelectorAll('[data-ai-locate]').forEach(btn => {
        btn.addEventListener('click', () => window.MEDI_APP.locate(btn.dataset.aiLocate));
      });
    }

    function buildWeeklyReportHtml() {
      const s = store.getState();
      const counts = store.getCounts();
      const total = counts.total || 1;
      const holdingCount = s.equipment.filter(e => e.room === 'Other / Unspecified').length;
      const deptLoads = DEPARTMENTS.map(dept => ({
        dept,
        active: s.equipment.filter(e => e.dept === dept && e.status === 'In Use').length
      }));
      const maxActive = Math.max(1, ...deptLoads.map(d => d.active));

      return `
        <article class="ai-doc">
          <header class="ai-doc-header">
            <h3 class="ai-doc-title">Weekly equipment report</h3>
            <div class="ai-doc-meta">
              <span>Period: 12 Dec to 19 Dec 2026</span>
              <span class="mono">Generated ${esc(s.weeklyGeneratedAt)}</span>
            </div>
            <p class="ai-doc-disclosure">Generated from this hospital's own check-out, condition, and request records on ${esc(s.weeklyGeneratedAt)}.</p>
          </header>
          <section class="ai-doc-section">
            <h4 class="ai-doc-h3">Active holds by department</h4>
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
            <p class="ai-doc-p">Out of ${counts.total} registered devices, ${counts.ready} are ready for immediate use, ${counts.in_use} are actively held, ${counts.due} are due for maintenance or past the 24-hour review mark, and ${counts.fault} ${counts.fault === 1 ? 'is' : 'are'} out of order.</p>
            <div class="ai-chart-wrap">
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
              <li>Assign confirmed rooms for ${holdingCount} items currently recorded under Other / Unspecified.</li>
              <li>Review pending queue (${counts.pendingRequests} waiting requests).</li>
            </ul>
          </section>
        </article>
      `;
    }

    function startGeneration() {
      store.setWeeklyState('generating');
      clearTimeout(genTimer);
      genTimer = setTimeout(() => {
        store.setWeeklyState('cooldown', `19 Dec 2026, ${store.nowAbsTime().split(', ')[1]}`);
        showToast('Weekly analysis generated.');
      }, 900);
    }

    function render() {
      const s = store.getState();
      const allowed = store.canViewInsights();
      q('#ai-blocked').hidden = allowed;
      q('#ai-workspace').hidden = !allowed;
      if (!allowed) return;

      q('#ai-role-tag').textContent = s.user.role;
      q('#ai-role-sub').textContent = s.user.role === 'Manager'
        ? 'Daily findings, fleet by ward, usage patterns, and weekly analysis from hospital records.'
        : 'Daily findings, fleet by ward, and usage patterns from hospital records.';

      // Today findings
      const findings = computeDailyFindings();
      const findingsEl = q('#ai-findings');
      findingsEl.innerHTML = findings.length
        ? findings.map(f => renderFindingRow(f.eq, f.status, f.text)).join('')
        : `<div class="ai-finding"><div><p class="ai-finding-text">All devices are operating normally. Open Floor Map to view current locations.</p></div><button type="button" class="ai-locate-btn" id="ai-open-map">Open Floor Map</button></div>`;
      wireFindingLinks(findingsEl);
      const openMap = findingsEl.querySelector('#ai-open-map');
      if (openMap) openMap.addEventListener('click', () => window.MEDI_APP.navigate('#/map'));

      // Fleet by ward
      const counts = store.getCounts();
      q('#ai-fleet-meta').textContent = `${counts.total} devices`;
      const rowsHtml = DEPARTMENTS.map(dept => {
        const items = s.equipment.filter(e => e.dept === dept);
        const c = { ready: 0, in_use: 0, due: 0, fault: 0 };
        items.forEach(e => c[store.getEffectiveSemanticState(e)]++);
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
      q('#ai-fleet-table').innerHTML = `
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
          <tbody>${rowsHtml}</tbody>
        </table>
      `;

      // Held longer than usual
      const longEl = q('#ai-long-holds');
      const longList = s.equipment
        .filter(e => e.status === 'In Use' && SAMPLE_TYPICAL_HOLD_HOURS[e.id] && ((store.getElapsedSeconds(e) || 0) / 3600) > SAMPLE_TYPICAL_HOLD_HOURS[e.id])
        .sort((a, b) => ((store.getElapsedSeconds(b) || 0) / 3600 - SAMPLE_TYPICAL_HOLD_HOURS[b.id]) - ((store.getElapsedSeconds(a) || 0) / 3600 - SAMPLE_TYPICAL_HOLD_HOURS[a.id]));
      longEl.innerHTML = longList.length
        ? longList.map(eq => {
            const hrs = (store.getElapsedSeconds(eq) || 0) / 3600;
            return renderFindingRow(eq, store.getEffectiveSemanticState(eq), `${eq.name} has been held for ${formatTimer(hrs)} (typical ${formatTimer(SAMPLE_TYPICAL_HOLD_HOURS[eq.id])}, Sample).`);
          }).join('')
        : `<div class="ai-finding"><div><p class="ai-finding-text">No active holds exceed their typical duration.</p></div></div>`;
      wireFindingLinks(longEl);

      // Check-outs this week
      const maxDay = Math.max(...CHECKOUT_DAYS.map(d => d.count));
      const bars = CHECKOUT_DAYS.map((d, i) => {
        const x = 18 + i * 74;
        const h = Math.round((d.count / maxDay) * 76);
        const y = 96 - h;
        return `
          <rect x="${x}" y="${y}" width="40" height="${h}" rx="3" fill="var(--ink)"></rect>
          <text x="${x + 20}" y="${y - 6}" text-anchor="middle" font-family="Atkinson Hyperlegible Mono, ui-monospace, monospace" font-size="11" font-weight="700" fill="var(--ink)">${d.count}</text>
          <text x="${x + 20}" y="114" text-anchor="middle" font-size="11" fill="var(--ink-2)">${d.day}</text>
        `;
      }).join('');
      q('#ai-week-checkouts').innerHTML = `
        <div class="ai-chart-caption">Daily check-outs recorded in the audit log (13 Dec to 19 Dec, Sample series)</div>
        <svg class="ai-col-chart" viewBox="0 0 540 124" role="img" aria-label="Bar chart of daily check-outs over 7 days">
          <line x1="12" y1="96" x2="528" y2="96" stroke="var(--hairline-strong)" stroke-width="1"></line>
          ${bars}
        </svg>
      `;

      // Weekly analysis
      const ctrl = q('#ai-weekly-control');
      const body = q('#ai-weekly-body');
      if (s.user.role !== 'Manager') {
        ctrl.innerHTML = '';
        body.innerHTML = `<div class="ai-state-panel"><h3 class="ai-state-title">Weekly analysis is for managers</h3><p class="ai-state-text">Senior doctors can review Today, Fleet by ward, Held longer than usual, and Check-outs this week above.</p></div>`;
      } else if (s.weeklyState === 'generating') {
        ctrl.innerHTML = `<span class="ai-progress-inline" role="status" aria-live="polite"><span>Generating analysis…</span></span>`;
        body.innerHTML = `<div class="ai-state-panel"><h3 class="ai-state-title">Reading this week's records</h3><p class="ai-state-text">Summarizing checkouts, maintenance flags, and request activity across all six departments.</p></div>`;
      } else if (s.weeklyState === 'cooldown') {
        ctrl.innerHTML = `<span class="ai-cooldown-text">Available again in ${s.weeklyCooldownMin} min</span>`;
        body.innerHTML = buildWeeklyReportHtml();
      } else {
        ctrl.innerHTML = `<button type="button" class="ai-btn-primary" id="ai-gen-btn">Generate weekly analysis</button>`;
        q('#ai-gen-btn').addEventListener('click', startGeneration);
        body.innerHTML = buildWeeklyReportHtml();
      }
    }

    q('#ai-go-map').addEventListener('click', () => window.MEDI_APP.navigate('#/map'));

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'weekly' || evt.type === 'reset') render();
    });

    render();
    return () => {
      clearTimeout(genTimer);
      unsub();
    };
  };
})();
