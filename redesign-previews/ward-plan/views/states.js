/* ============================================================
   MediTrack — System States Reference View (#/states)
   Connected to shared header Live / Offline / Reconnecting pill.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { svgEl, svgTxt, showToast } = ui;

  window.MEDI_VIEWS.states = function mountStates(root) {
    let tokensVisible = false;

    root.innerHTML = `
      <div class="st-main">
        <div class="st-page-head">
          <div>
            <h1 class="st-title">System states reference</h1>
            <p class="st-sub">Skeleton, empty, offline, and error states across Floor Map and list pages. Fault red is reserved strictly for device faults; system errors use ink with an alert icon.</p>
          </div>
          <div class="st-conn-switcher" role="tablist" aria-label="Preview connection status">
            <button type="button" class="st-mode-pill" data-conn="live" role="tab">Live</button>
            <button type="button" class="st-mode-pill" data-conn="offline" role="tab">Offline</button>
            <button type="button" class="st-mode-pill" data-conn="reconnecting" role="tab">Reconnecting</button>
          </div>
        </div>

        <section class="st-section" aria-labelledby="h-skel">
          <div class="st-section-head">
            <div>
              <h2 id="h-skel" class="st-section-title">1. Skeleton</h2>
              <p class="st-section-desc">Walls, doors, and room names draw first with no tokens, then tokens fade in. Lists use static bars with no shimmer.</p>
            </div>
            <button type="button" class="st-btn-secondary" id="st-toggle-tokens">Fade tokens in</button>
          </div>
          <div class="st-pair">
            <div class="st-panel">
              <div class="st-panel-label">Floor Map</div>
              <svg id="st-skel-map" viewBox="0 0 420 190" class="st-mini-svg" role="img" aria-label="ICU bed skeleton plan with walls, doors, and room names before tokens fade in"></svg>
            </div>
            <div class="st-panel">
              <div class="st-panel-label">List page</div>
              <div class="st-skel-list" aria-label="Static loading rows">
                <div class="st-skel-row"><span class="st-skel-bar" style="width:56%"></span><span class="st-skel-bar" style="width:22%"></span></div>
                <div class="st-skel-row"><span class="st-skel-bar" style="width:48%"></span><span class="st-skel-bar" style="width:28%"></span></div>
                <div class="st-skel-row"><span class="st-skel-bar" style="width:62%"></span><span class="st-skel-bar" style="width:18%"></span></div>
                <div class="st-skel-row"><span class="st-skel-bar" style="width:44%"></span><span class="st-skel-bar" style="width:24%"></span></div>
              </div>
            </div>
          </div>
        </section>

        <section class="st-section" aria-labelledby="h-empty">
          <div class="st-section-head">
            <div>
              <h2 id="h-empty" class="st-section-title">2. Empty</h2>
              <p class="st-section-desc">Empty states name what is missing and say what to do next.</p>
            </div>
          </div>
          <div class="st-triple">
            <div class="st-panel st-center">
              <div class="st-panel-label st-left">Ward with no devices</div>
              <svg id="st-empty-map" viewBox="0 0 420 140" class="st-mini-svg" role="img" aria-label="Empty ICU ward plan"></svg>
              <p class="st-msg-title">No devices in ICU.</p>
              <p class="st-msg-sub">Check out equipment to a bed or clear ward filters.</p>
            </div>
            <div class="st-panel st-center">
              <div class="st-panel-label st-left">Filter with no matches</div>
              <div class="st-empty-spacer">
                <svg width="24" height="24" aria-hidden="true"><use href="#i-search"></use></svg>
                <p class="st-msg-title">Nothing matches these filters</p>
                <p class="st-msg-sub">Remove a filter to see all ${store.getCounts().total} devices.</p>
                <button type="button" class="st-btn-secondary" id="st-demo-clear">Clear filters</button>
              </div>
            </div>
            <div class="st-panel st-center">
              <div class="st-panel-label st-left">Role-restricted page</div>
              <div class="st-empty-spacer">
                <svg width="24" height="24" aria-hidden="true"><use href="#i-lock"></use></svg>
                <p class="st-msg-title">The audit log is for managers and senior doctors.</p>
              </div>
            </div>
          </div>
        </section>

        <section class="st-section" aria-labelledby="h-offline">
          <div class="st-section-head">
            <div>
              <h2 id="h-offline" class="st-section-title">3. Offline and reconnecting</h2>
              <p class="st-section-desc">Switch modes above to preview the live pill and banner in the shared header. The pill uses Ink 2 with an ink outline (never red).</p>
            </div>
          </div>
          <div class="st-pair">
            <div class="st-panel">
              <div class="st-panel-label">Offline state pill and banner</div>
              <div class="st-specimen-banner">
                <div class="st-spec-pill"><span class="st-offline-dot" aria-hidden="true"></span>Offline</div>
                <div class="st-spec-bar">
                  <svg width="16" height="16" aria-hidden="true"><use href="#i-wifi-off"></use></svg>
                  <span>You're offline. Check-outs, releases, condition changes, requests, and approvals are queued locally and sync when you reconnect.</span>
                </div>
              </div>
            </div>
            <div class="st-panel">
              <div class="st-panel-label">Reconnecting state pill and banner</div>
              <div class="st-specimen-banner">
                <div class="st-spec-pill"><svg width="13" height="13" aria-hidden="true"><use href="#i-refresh"></use></svg>Reconnecting</div>
                <div class="st-spec-bar">
                  <svg width="16" height="16" aria-hidden="true"><use href="#i-refresh"></use></svg>
                  <span>Reconnecting. Syncing queued changes from this device.</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section class="st-section" aria-labelledby="h-error">
          <div class="st-section-head">
            <div>
              <h2 id="h-error" class="st-section-title">4. Error</h2>
              <p class="st-section-desc">System errors use ink with an alert icon. Messages explain what happened and how to fix it without apologising.</p>
            </div>
          </div>
          <div class="st-pair">
            <div class="st-panel st-center">
              <div class="st-panel-label st-left">Failed load (Floor Map / list)</div>
              <div class="st-empty-spacer">
                <span class="st-alert-box" aria-hidden="true">
                  <svg width="24" height="24"><use href="#i-alert"></use></svg>
                </span>
                <p class="st-msg-title">Couldn't load devices. Check your connection and try again.</p>
                <button type="button" class="st-btn-primary" id="st-retry-btn">Retry</button>
              </div>
            </div>
            <div class="st-panel">
              <div class="st-panel-label">Failed action (keeps input, inline next to control)</div>
              <div class="st-action-err-demo">
                <label class="st-field-label" for="st-room-input">Assign room for <span class="mono">MT-ICU-003</span></label>
                <div class="st-inline-form">
                  <input type="text" id="st-room-input" class="st-input" value="Bed 4">
                  <button type="button" class="st-btn-primary" id="st-save-btn">Save</button>
                </div>
                <div class="st-inline-error" role="alert">
                  <svg width="16" height="16" aria-hidden="true"><use href="#i-alert"></use></svg>
                  <span>Couldn't save room. Another user updated this device. Reload the device status and try again.</span>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    `;

    const q = sel => root.querySelector(sel);

    function drawSkeletonMap() {
      const svg = q('#st-skel-map');
      svg.innerHTML = '';
      svgEl('rect', { x: 10, y: 140, width: 400, height: 38, fill: 'var(--corridor)' }, svg);
      [{ name: 'Bed 1', x: 10, w: 128 }, { name: 'Bed 2', x: 146, w: 128 }, { name: 'Bed 3', x: 282, w: 128 }].forEach(r => {
        svgEl('rect', { x: r.x, y: 12, width: r.w, height: 128, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.5 }, svg);
        svgEl('line', { x1: r.x + r.w / 2 - 16, y1: 140, x2: r.x + r.w / 2 + 16, y2: 140, stroke: 'var(--corridor)', 'stroke-width': 5 }, svg);
        svgEl('rect', { x: r.x + 12, y: 14, width: r.w - 24, height: 9, fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.7 }, svg);
        svgTxt(r.name, { x: r.x + 12, y: 44, 'font-size': 12.5, 'font-weight': 700, fill: 'var(--ink)' }, svg);
      });
      const tg = svgEl('g', { class: 'st-tok-group', opacity: tokensVisible ? 1 : 0 }, svg);
      svgEl('rect', { x: 24, y: 92, width: 100, height: 28, rx: 4, fill: 'var(--room)', stroke: 'var(--st-ready)', 'stroke-width': 1.75, 'stroke-dasharray': '4 3' }, tg);
      svgEl('circle', { cx: 39, cy: 106, r: 6, fill: 'var(--room)', stroke: 'var(--st-ready)', 'stroke-width': 1.8 }, tg);
      svgEl('path', { d: 'M36 106.2l2 2 4-4', fill: 'none', stroke: 'var(--st-ready)', 'stroke-width': 1.7, 'stroke-linecap': 'round' }, tg);
      svgTxt('ICU-001', { x: 51, y: 110.5, 'font-family': 'Atkinson Hyperlegible Mono, monospace', 'font-size': 11.5, 'font-weight': 700, fill: 'var(--ink-2)' }, tg);
      svgEl('rect', { x: 296, y: 92, width: 100, height: 28, rx: 4, fill: 'var(--room)', stroke: 'var(--st-inuse)', 'stroke-width': 1.75 }, tg);
      svgEl('rect', { x: 305, y: 99.5, width: 13, height: 13, rx: 3, fill: 'var(--st-inuse)' }, tg);
      svgEl('circle', { cx: 311.5, cy: 106, r: 3.5, fill: 'none', stroke: 'var(--on-inuse)', 'stroke-width': 1.2 }, tg);
      svgTxt('ICU-003', { x: 324, y: 110.5, 'font-family': 'Atkinson Hyperlegible Mono, monospace', 'font-size': 11.5, 'font-weight': 700, fill: 'var(--ink)' }, tg);
      q('#st-toggle-tokens').textContent = tokensVisible ? 'Reset to skeleton' : 'Fade tokens in';
    }

    function drawEmptyMap() {
      const svg = q('#st-empty-map');
      svg.innerHTML = '';
      svgEl('rect', { x: 10, y: 98, width: 400, height: 30, fill: 'var(--corridor)' }, svg);
      [{ n: 'Bed 1', x: 10 }, { n: 'Bed 2', x: 146 }, { n: 'Bed 3', x: 282 }].forEach(r => {
        svgEl('rect', { x: r.x, y: 10, width: 128, height: 88, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.2 }, svg);
        svgEl('line', { x1: r.x + 48, y1: 98, x2: r.x + 80, y2: 98, stroke: 'var(--corridor)', 'stroke-width': 5 }, svg);
        svgTxt(r.n, { x: r.x + 12, y: 32, 'font-size': 12, 'font-weight': 600, fill: 'var(--ink-2)' }, svg);
      });
    }

    function syncConnButtons() {
      const conn = store.getState().connState;
      root.querySelectorAll('.st-mode-pill').forEach(btn => {
        const active = btn.dataset.conn === conn;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
    }

    root.querySelectorAll('.st-mode-pill').forEach(btn => {
      btn.addEventListener('click', () => {
        store.setConnState(btn.dataset.conn);
        syncConnButtons();
      });
    });

    q('#st-toggle-tokens').addEventListener('click', () => {
      tokensVisible = !tokensVisible;
      drawSkeletonMap();
    });
    q('#st-demo-clear').addEventListener('click', () => showToast('Filters cleared.'));
    q('#st-retry-btn').addEventListener('click', () => showToast('Retrying device load.'));
    q('#st-save-btn').addEventListener('click', () => showToast(`Kept "${q('#st-room-input').value}" after failed save.`));

    drawSkeletonMap();
    drawEmptyMap();
    syncConnButtons();

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'conn') syncConnButtons();
    });

    return () => unsub();
  };
})();
