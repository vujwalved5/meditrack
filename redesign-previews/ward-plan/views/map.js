/* ============================================================
   MediTrack — Unified Floor Map View (#/map)
   Desktop (> 780px): full 6-ward architectural SVG blueprint,
     wing chips, status legend strip, walking path, right workbench.
   Phone (<= 780px): automatic single-ward strip plans, ward chips,
     3-snap bottom sheet (peek | half | full), thumb dock.
   One shared store, zero infinite animations, reduced-motion safe.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const {
    STALE_CHECKOUT_HOURS,
    DEPARTMENTS,
    stateLabel,
    formatTimer,
    statePriority
  } = window.WARD_DATA;
  const {
    VIEWBOX,
    WARDS,
    CORRIDORS,
    LANDMARKS,
    ROOMS,
    NODES,
    findPath,
    findRoom,
    wrapLabel
  } = window.WARD_BLUEPRINT;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const {
    esc,
    svgEl,
    svgTxt,
    statusColorVar,
    statusGlyphHtml,
    drawStatusGlyphSvg,
    statusBadgeHtml,
    formatLiveTimer,
    formatShortTimer,
    setCountText,
    collapseCard,
    showToast,
    animateWalkingPath,
    prefersReducedMotion,
    isNarrowScreen
  } = ui;

  const FULL_VB = { x: -24, y: -42, w: VIEWBOX.w + 48, h: VIEWBOX.h + 68 };

  // Phone single-ward strip layouts (exact geometries from mobile.js)
  function buildMobileWardLayout(ward) {
    if (ward === 'ICU') {
      return {
        viewH: 526,
        aisles: [{ x: 152, y: 68, w: 56, h: 446 }],
        rooms: [
          { dept: 'ICU', room: "Nurses' Station", x: 10, y: 12, w: 340, h: 56, kind: 'station', door: { side: 'bottom', x1: 152, x2: 208, open: true }, showYou: true },
          { dept: 'ICU', room: 'Bed 1', x: 10, y: 68, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 2', x: 10, y: 160, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 3', x: 10, y: 252, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 4', x: 10, y: 344, w: 142, h: 92, isBed: true, headwall: 'left', door: { side: 'right', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 5', x: 208, y: 68, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 6', x: 208, y: 160, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 7', x: 208, y: 252, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Bed 8', x: 208, y: 344, w: 142, h: 92, isBed: true, headwall: 'right', door: { side: 'left', pos: 0.52, w: 34, open: true } },
          { dept: 'ICU', room: 'Equipment Store', x: 10, y: 444, w: 142, h: 70, kind: 'store', door: { side: 'right', pos: 0.66, w: 24, swing: 'in' } },
          { dept: 'ICU', room: 'Other / Unspecified', x: 208, y: 444, w: 142, h: 70, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
        ]
      };
    }
    if (ward === 'General Ward') {
      return {
        viewH: 374,
        aisles: [{ x: 152, y: 12, w: 56, h: 350 }],
        rooms: [
          { dept: ward, room: "Nurses' Station", x: 10, y: 12, w: 142, h: 62, kind: 'station', door: { side: 'right', pos: 0.62, w: 22, open: true } },
          { dept: ward, room: 'Equipment Store', x: 208, y: 12, w: 142, h: 62, kind: 'store', door: { side: 'left', pos: 0.64, w: 22, open: true } },
          { dept: ward, room: 'Corridor', x: 152, y: 74, w: 56, h: 288, kind: 'corridor-room' },
          { dept: ward, room: 'Room 101', x: 10, y: 74, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 102', x: 208, y: 74, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 103', x: 10, y: 170, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 104', x: 208, y: 170, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Room 105', x: 10, y: 266, w: 142, h: 96, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Other / Unspecified', x: 208, y: 266, w: 142, h: 96, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
        ]
      };
    }
    if (ward === 'Emergency') {
      return {
        viewH: 462,
        aisles: [{ x: 152, y: 12, w: 56, h: 364 }],
        rooms: [
          { dept: ward, room: 'Triage', x: 10, y: 12, w: 142, h: 72, fixture: 'desk', door: { side: 'right', pos: 0.56, w: 28, open: true } },
          { dept: ward, room: 'Equipment Store', x: 208, y: 12, w: 142, h: 72, kind: 'store', door: { side: 'left', pos: 0.64, w: 24, swing: 'in' } },
          { dept: ward, room: 'Resus Bay', x: 10, y: 84, w: 142, h: 96, fixture: 'trolley', door: { side: 'right', pos: 0.54, w: 30, open: true } },
          { dept: ward, room: 'Trauma Room', x: 208, y: 84, w: 142, h: 96, fixture: 'trolley', door: { side: 'left', pos: 0.54, w: 30, open: true } },
          { dept: ward, room: 'Bay 1', x: 10, y: 180, w: 142, h: 92, fixture: 'trolley', door: { side: 'right', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Bay 2', x: 208, y: 180, w: 142, h: 92, fixture: 'trolley', door: { side: 'left', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Bay 3', x: 10, y: 272, w: 142, h: 92, fixture: 'trolley', door: { side: 'right', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Bay 4', x: 208, y: 272, w: 142, h: 92, fixture: 'trolley', door: { side: 'left', pos: 0.54, w: 28, open: true } },
          { dept: ward, room: 'Other / Unspecified', x: 10, y: 376, w: 340, h: 74, kind: 'holding', door: { side: 'top', x1: 156, x2: 204, swing: 'in' } }
        ]
      };
    }
    if (ward === 'Operation Theatre') {
      return {
        viewH: 410,
        aisles: [{ x: 152, y: 12, w: 56, h: 312 }],
        rooms: [
          { dept: ward, room: 'Scrub Area', x: 10, y: 12, w: 142, h: 76, fixture: 'scrub', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { dept: ward, room: 'Equipment Store', x: 208, y: 12, w: 142, h: 76, kind: 'store', door: { side: 'left', pos: 0.64, w: 24, swing: 'in' } },
          { dept: ward, room: 'Theatre 1', x: 10, y: 88, w: 142, h: 112, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 30, swing: 'in' } },
          { dept: ward, room: 'Theatre 2', x: 208, y: 88, w: 142, h: 112, fixture: 'op-table', door: { side: 'left', pos: 0.56, w: 30, swing: 'in' } },
          { dept: ward, room: 'Theatre 3', x: 10, y: 200, w: 142, h: 112, fixture: 'op-table', door: { side: 'right', pos: 0.56, w: 30, swing: 'in' } },
          { dept: ward, room: 'Recovery Room', x: 208, y: 200, w: 142, h: 112, fixture: 'trolley', door: { side: 'left', pos: 0.56, w: 30, open: true } },
          { dept: ward, room: 'Other / Unspecified', x: 10, y: 324, w: 340, h: 74, kind: 'holding', door: { side: 'top', x1: 156, x2: 204, swing: 'in' } }
        ]
      };
    }
    if (ward === 'Maternity Ward') {
      return {
        viewH: 416,
        aisles: [{ x: 152, y: 12, w: 56, h: 392 }],
        rooms: [
          { dept: ward, room: 'Labour Room 1', x: 10, y: 12, w: 142, h: 100, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Labour Room 2', x: 208, y: 12, w: 142, h: 100, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Delivery Room 1', x: 10, y: 112, w: 142, h: 104, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Delivery Room 2', x: 208, y: 112, w: 142, h: 104, fixture: 'gw-bed', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
          { dept: ward, room: 'Post-natal Bay', x: 10, y: 216, w: 142, h: 98, fixture: 'gw-bed', door: { side: 'right', pos: 0.56, w: 26, open: true } },
          { dept: ward, room: 'NICU', x: 208, y: 216, w: 142, h: 98, fixture: 'nicu', door: { side: 'left', pos: 0.56, w: 26, open: true } },
          { dept: ward, room: 'Equipment Store', x: 10, y: 326, w: 142, h: 78, kind: 'store', door: { side: 'right', pos: 0.64, w: 24, swing: 'in' } },
          { dept: ward, room: 'Other / Unspecified', x: 208, y: 326, w: 142, h: 78, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
        ]
      };
    }
    return {
      viewH: 348,
      aisles: [{ x: 152, y: 12, w: 56, h: 324 }],
      rooms: [
        { dept: ward, room: 'X-Ray Room', x: 10, y: 12, w: 142, h: 110, fixture: 'xray', door: { side: 'right', pos: 0.56, w: 28, swing: 'in' } },
        { dept: ward, room: 'CT Suite', x: 208, y: 12, w: 142, h: 110, fixture: 'ct', door: { side: 'left', pos: 0.56, w: 28, swing: 'in' } },
        { dept: ward, room: 'Ultrasound Room', x: 10, y: 122, w: 142, h: 110, fixture: 'ultrasound', door: { side: 'right', pos: 0.56, w: 26, swing: 'in' } },
        { dept: ward, room: 'Reporting Room', x: 208, y: 122, w: 142, h: 110, fixture: 'desk', door: { side: 'left', pos: 0.56, w: 26, swing: 'in' } },
        { dept: ward, room: 'Equipment Store', x: 10, y: 244, w: 142, h: 92, kind: 'store', door: { side: 'right', pos: 0.64, w: 26, swing: 'in' } },
        { dept: ward, room: 'Other / Unspecified', x: 208, y: 244, w: 142, h: 92, kind: 'holding', door: { side: 'left', pos: 0.68, w: 24, swing: 'in' } }
      ]
    };
  }

  // ============================================================
  // DESKTOP FLOOR MAP
  // ============================================================
  function mountDesktopMap(root, opts = {}) {
    let vb = { ...FULL_VB };
    let animFrame = null;
    let armedRejectId = null;
    let activeRoute = store.getState().activeRoute || null;
    let lastInspectorKey = null;
    let firstLoadFade = Boolean(opts.showLoadingFade && !prefersReducedMotion());
    let pendingRouteAnim = false;

    root.innerHTML = `
      <div class="map-desktop-root">
        <div class="workspace">
          <section class="map-stage" aria-label="Hospital Ward Plan">
            <div class="map-topbar">
              <div class="wing-chips" id="wing-chips" role="tablist" aria-label="Jump to ward">
                <button type="button" class="wing-chip active" data-wing="ALL" role="tab" aria-selected="true">All wards</button>
                ${DEPARTMENTS.map(d => `<button type="button" class="wing-chip" data-wing="${esc(d)}" role="tab" aria-selected="false">${esc(d)}</button>`).join('')}
              </div>

              <div class="legend-strip" aria-label="Equipment status key">
                <button type="button" class="legend-item" data-filter="all" aria-pressed="true">
                  <span>All</span>
                  <span class="legend-count" id="lg-all">0</span>
                </button>
                <button type="button" class="legend-item" data-filter="ready" aria-pressed="false">
                  ${statusGlyphHtml('ready', 14)}
                  <span>Ready</span>
                  <span class="legend-count" id="lg-ready">0</span>
                </button>
                <button type="button" class="legend-item" data-filter="in_use" aria-pressed="false">
                  ${statusGlyphHtml('in_use', 14)}
                  <span>In use</span>
                  <span class="legend-count" id="lg-inuse">0</span>
                </button>
                <button type="button" class="legend-item" data-filter="due" aria-pressed="false">
                  ${statusGlyphHtml('due', 14)}
                  <span>Due</span>
                  <span class="legend-count" id="lg-due">0</span>
                </button>
                <button type="button" class="legend-item" data-filter="fault" aria-pressed="false">
                  ${statusGlyphHtml('fault', 14, false)}
                  <span>Fault</span>
                  <span class="legend-count" id="lg-fault">0</span>
                </button>
              </div>
            </div>

            <div class="svg-viewport" id="svg-viewport">
              <svg id="floor-svg" role="img" aria-label="Ward Plan architectural floor map showing six hospital departments, beds, corridors, and equipment positions" xmlns="http://www.w3.org/2000/svg"></svg>
              <div class="route-banner" id="route-banner" hidden>
                <svg width="16" height="16"><use href="#i-route"></use></svg>
                <span id="route-banner-text"></span>
                <button type="button" class="text-btn" id="btn-clear-route">Clear path</button>
              </div>
            </div>

            <div class="map-bottombar" aria-label="Map zoom and current location">
              <div class="zoom-controls" aria-label="Map zoom controls">
                <div class="zoom-level-readout" id="zoom-level-label">Floor</div>
                <button type="button" class="zoom-btn" id="btn-zoom-out" aria-label="Zoom out">
                  <svg width="16" height="16"><use href="#i-minus"></use></svg>
                </button>
                <button type="button" class="zoom-btn" id="btn-zoom-in" aria-label="Zoom in">
                  <svg width="16" height="16"><use href="#i-plus"></use></svg>
                </button>
                <button type="button" class="zoom-btn zoom-fit" id="btn-zoom-fit" aria-label="Fit entire floor plan">
                  <svg width="15" height="15"><use href="#i-fit"></use></svg>
                  <span>Fit</span>
                </button>
              </div>
              <div class="you-chip" id="you-chip">
                <span class="you-dot" aria-hidden="true"></span>
                <span>You are at <strong id="you-location-label"></strong></span>
              </div>
            </div>
          </section>

          <aside class="workbench" id="workbench" aria-label="Triage and device inspector">
            <div class="workbench-scroll" id="workbench-scroll"></div>
          </aside>
        </div>
      </div>
    `;

    const q = sel => root.querySelector(sel);
    const svgNode = q('#floor-svg');
    const viewportEl = q('#svg-viewport');
    const wbScrollEl = q('#workbench-scroll');
    const tooltipEl = document.getElementById('map-tooltip');

    function currentPxScale() {
      const rect = viewportEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return 0.74;
      return Math.max(0.2, Math.min(rect.width / vb.w, rect.height / vb.h));
    }

    function uiUnits(targetScreenPx, maxSvgUnits = 26) {
      return Math.min(maxSvgUnits, targetScreenPx / currentPxScale());
    }

    function semanticZoomLevel(box) {
      const ratio = FULL_VB.w / box.w;
      if (ratio >= 2.8) return 'Bed';
      if (ratio >= 1.55) return 'Ward';
      return 'Floor';
    }

    function setVb(target) {
      vb = { ...target };
      svgNode.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
      q('#zoom-level-label').textContent = semanticZoomLevel(vb);
    }

    function animateVb(target, duration = 300) {
      if (animFrame) cancelAnimationFrame(animFrame);
      if (prefersReducedMotion() || duration <= 0) {
        setVb(target);
        renderFloor();
        return;
      }
      const start = { ...vb };
      const t0 = performance.now();
      function step(now) {
        const p = Math.min(1, (now - t0) / duration);
        const ease = 1 - Math.pow(1 - p, 3);
        setVb({
          x: start.x + (target.x - start.x) * ease,
          y: start.y + (target.y - start.y) * ease,
          w: start.w + (target.w - start.w) * ease,
          h: start.h + (target.h - start.h) * ease
        });
        if (p < 1) {
          animFrame = requestAnimationFrame(step);
        } else {
          animFrame = null;
          renderFloor();
        }
      }
      animFrame = requestAnimationFrame(step);
    }

    function fitBoxToAspect(box, pad = 20) {
      const rect = viewportEl.getBoundingClientRect();
      const aspect = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : FULL_VB.w / FULL_VB.h;
      let w = box.w + pad * 2;
      let h = box.h + pad * 2;
      if (w / h > aspect) h = w / aspect;
      else w = h * aspect;
      return { x: box.x + box.w / 2 - w / 2, y: box.y + box.h / 2 - h / 2, w, h };
    }

    function zoomToWing(wing) {
      store.setActiveWing(wing);
      root.querySelectorAll('.wing-chip').forEach(btn => {
        const active = btn.dataset.wing === wing;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      if (wing === 'ALL') animateVb(FULL_VB, 300);
      else if (WARDS[wing]) {
        const wb = WARDS[wing];
        animateVb(fitBoxToAspect({ x: wb.x - 6, y: wb.y - 26, w: wb.w + 12, h: wb.h + 36 }, 18), 300);
      }
    }

    function zoomToRoom(dept, roomName) {
      const r = findRoom(dept, roomName);
      if (!r) return;
      animateVb(fitBoxToAspect({ x: r.x - 95, y: r.y - 80, w: r.w + 190, h: r.h + 160 }, 20), 300);
    }

    function zoomBy(factor) {
      const cx = vb.x + vb.w / 2;
      const cy = vb.y + vb.h / 2;
      const nw = Math.min(FULL_VB.w * 1.15, Math.max(280, vb.w * factor));
      const nh = Math.min(FULL_VB.h * 1.15, Math.max(200, vb.h * factor));
      setVb({ x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh });
      renderFloor();
    }

    function showTip(e, text) {
      tooltipEl.textContent = text;
      tooltipEl.style.whiteSpace = 'pre-line';
      tooltipEl.hidden = false;
      moveTip(e);
    }
    function moveTip(e) {
      tooltipEl.style.left = `${Math.min(window.innerWidth - 250, e.clientX + 12)}px`;
      tooltipEl.style.top = `${Math.max(8, e.clientY - 48)}px`;
    }
    function hideTip() { tooltipEl.hidden = true; }

    function updateLegendCounts() {
      const c = store.getCounts();
      setCountText(q('#lg-all'), c.total);
      setCountText(q('#lg-ready'), c.ready);
      setCountText(q('#lg-inuse'), c.in_use);
      setCountText(q('#lg-due'), c.due);
      setCountText(q('#lg-fault'), c.fault);
      const you = store.getState().you;
      q('#you-location-label').textContent = `${you.dept}, ${you.room}`;
    }

    function drawDoor(parent, room) {
      const d = room.door;
      if (!d) return;
      const dw = d.w || 30;
      let x1, y1, x2, y2, arcPath, leafPath;
      if (d.side === 'bottom') {
        const cx = room.x + room.w * d.pos;
        x1 = cx - dw / 2; x2 = cx + dw / 2; y1 = y2 = room.y + room.h;
        svgEl('line', { x1, y1, x2, y2, stroke: 'var(--corridor)', 'stroke-width': 5 }, parent);
        if (!d.open) {
          const rad = dw * 0.58;
          leafPath = `M${x1} ${y1} L${x1} ${y1 - rad}`;
          arcPath = `M${x1} ${y1 - rad} A${rad} ${rad} 0 0 1 ${x1 + rad} ${y1}`;
        }
      } else if (d.side === 'top') {
        const cx = room.x + room.w * d.pos;
        x1 = cx - dw / 2; x2 = cx + dw / 2; y1 = y2 = room.y;
        svgEl('line', { x1, y1, x2, y2, stroke: 'var(--corridor)', 'stroke-width': 5 }, parent);
        if (!d.open) {
          const rad = dw * 0.58;
          leafPath = `M${x1} ${y1} L${x1} ${y1 + rad}`;
          arcPath = `M${x1} ${y1 + rad} A${rad} ${rad} 0 0 0 ${x1 + rad} ${y1}`;
        }
      } else if (d.side === 'left') {
        const cy = room.y + room.h * d.pos;
        x1 = x2 = room.x; y1 = cy - dw / 2; y2 = cy + dw / 2;
        svgEl('line', { x1, y1, x2, y2, stroke: 'var(--corridor)', 'stroke-width': 5 }, parent);
        if (!d.open) {
          const rad = dw * 0.58;
          leafPath = `M${x1} ${y1} L${x1 + rad} ${y1}`;
          arcPath = `M${x1 + rad} ${y1} A${rad} ${rad} 0 0 1 ${x1} ${y1 + rad}`;
        }
      }
      if (leafPath) {
        svgEl('path', { d: leafPath, stroke: 'var(--ink-2)', 'stroke-width': 1.25, fill: 'none' }, parent);
        svgEl('path', { d: arcPath, stroke: 'var(--ink-3)', 'stroke-width': 1, fill: 'none', opacity: 0.75 }, parent);
      }
    }

    function drawBedSymbol(parent, room, isOccupied) {
      const bw = 72, bh = 46;
      const bx = room.x + (room.w - bw) / 2;
      const isTop = room.headwall === 'top';
      const by = isTop ? room.y + 58 : room.y + room.h - 58;
      const hwY = isTop ? room.y + 2 : room.y + room.h - 14;
      svgEl('rect', { x: room.x + 12, y: hwY, width: room.w - 24, height: 12, rx: 1, fill: 'var(--headwall)', stroke: 'var(--ink-3)', 'stroke-width': 0.75 }, parent);
      for (let i = 0; i < 3; i++) {
        svgEl('circle', { cx: room.x + 34 + i * 32, cy: hwY + 6, r: 2, fill: 'var(--room)', stroke: 'var(--ink-3)', 'stroke-width': 0.8 }, parent);
      }
      if (isOccupied) {
        svgEl('rect', { x: bx, y: by, width: bw, height: bh, rx: 4, fill: 'var(--fixture)', stroke: 'var(--ink-2)', 'stroke-width': 1.4 }, parent);
        const py = isTop ? by + 5 : by + bh - 17;
        svgEl('rect', { x: bx + 16, y: py, width: bw - 32, height: 12, rx: 3, fill: 'var(--room)', stroke: 'var(--ink-3)', 'stroke-width': 0.9 }, parent);
      } else {
        svgEl('rect', { x: bx, y: by, width: bw, height: bh, rx: 4, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.25, 'stroke-dasharray': '5 4' }, parent);
      }
    }

    function drawRoomFixture(parent, room, hasInUse) {
      const strokeMain = hasInUse ? 'var(--ink-2)' : 'var(--ink-3)';
      const dash = hasInUse ? null : '4 3';
      const cx = room.x + room.w / 2;
      if (room.kind === 'station') {
        svgEl('path', { d: `M${room.x + 12} ${room.y + room.h - 14} H${room.x + room.w - 14} V${room.y + 20}`, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1.25, opacity: 0.45 }, parent);
        return;
      }
      if (room.kind === 'store') {
        const rx = room.x + room.w - 22;
        svgEl('rect', { x: rx, y: room.y + 10, width: 12, height: Math.min(44, room.h - 20), rx: 1, fill: 'none', stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.55 }, parent);
        return;
      }
      if (!room.fixture) return;
      const fy = room.y + (room.door && room.door.side === 'top' ? 56 : 52);
      svgEl('rect', { x: cx - 22, y: fy, width: 44, height: 50, rx: 3, fill: hasInUse ? 'var(--fixture)' : 'none', stroke: strokeMain, 'stroke-width': 1.25, 'stroke-dasharray': dash }, parent);
    }

    function drawLandmark(parent, lm) {
      const g = svgEl('g', {}, parent);
      svgEl('rect', { x: lm.x, y: lm.y, width: lm.w, height: lm.h, fill: 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.2 }, g);
      if (lm.kind === 'lift') {
        svgEl('line', { x1: lm.x + 6, y1: lm.y + 6, x2: lm.x + lm.w - 6, y2: lm.y + lm.h - 6, stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.6 }, g);
        svgEl('line', { x1: lm.x + lm.w - 6, y1: lm.y + 6, x2: lm.x + 6, y2: lm.y + lm.h - 6, stroke: 'var(--ink-3)', 'stroke-width': 1, opacity: 0.6 }, g);
        svgTxt(lm.label, { x: lm.x + lm.w / 2, y: lm.y + lm.h / 2 + 4, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: 'var(--ink)' }, g);
      } else {
        for (let ty = lm.y + 12; ty < lm.y + lm.h - 8; ty += 10) {
          svgEl('line', { x1: lm.x + 6, y1: ty, x2: lm.x + lm.w - 6, y2: ty, stroke: 'var(--ink-3)', 'stroke-width': 1.1 }, g);
        }
        svgTxt(lm.label, { x: lm.x + lm.w / 2, y: lm.y + lm.h + 15, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: 'var(--ink-2)' }, g);
      }
    }

    function drawToken(parent, eq, stackExtra, room, isSelected, zoomLevel) {
      const st = store.getEffectiveSemanticState(eq);
      const isFault = st === 'fault';
      const isDue = st === 'due';
      const isLastSeen = eq.status === 'Available' && eq.condition === 'Usable';
      const changed = store.consumeStatusChanged(eq.id);
      const isHolding = room.kind === 'holding';
      const roomDisplay = isHolding ? 'Location not set' : room.room;
      const tipText = `${eq.id} ${eq.name}\n${stateLabel(st)}, ${roomDisplay}\nHeld by: ${eq.heldBy || 'Unassigned'}${stackExtra ? ` (+${stackExtra} more)` : ''}`;

      function attachEvents(gNode, targetBox) {
        const open = e => { e.stopPropagation(); selectAsset(eq.id, { zoom: true }); };
        gNode.addEventListener('click', open);
        gNode.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } });
        gNode.addEventListener('mouseenter', e => showTip(e, tipText));
        gNode.addEventListener('mousemove', moveTip);
        gNode.addEventListener('mouseleave', hideTip);
        gNode.addEventListener('focus', () => {
          const r = svgNode.getBoundingClientRect();
          const fakeEvt = {
            clientX: r.left + ((targetBox.x + targetBox.w - vb.x) / vb.w) * r.width,
            clientY: r.top + ((targetBox.y - vb.y) / vb.h) * r.height + 10
          };
          showTip(fakeEvt, tipText);
        });
        gNode.addEventListener('blur', hideTip);
      }

      function drawStackBadge(gNode, tx, ty, tw) {
        if (stackExtra <= 0) return;
        const badgeText = `+${stackExtra}`;
        const bw = Math.max(22, badgeText.length * 7 + 8);
        const bh = 16;
        // Sit strictly on the token's top-right corner, outside the text
        const sbx = Math.min(room.x + room.w - bw - 2, tx + tw - bw + 6);
        const sby = Math.max(room.y + 24, ty - 8);
        svgEl('rect', {
          x: sbx, y: sby, width: bw, height: bh, rx: 4,
          fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 1.25
        }, gNode);
        svgTxt(badgeText, {
          x: sbx + bw / 2, y: sby + 11.5, 'text-anchor': 'middle',
          'font-family': 'Atkinson Hyperlegible Mono, monospace',
          'font-size': 11, 'font-weight': 700, fill: 'var(--on-ink)'
        }, gNode);
      }

      // Compute safe token zone strictly BELOW label zone and INSIDE walls
      const pad = 6;
      const tb = room.tokenBox || {
        x: room.x + pad,
        y: room.y + 30,
        w: room.w - pad * 2,
        h: Math.max(26, room.h - 36)
      };
      const labelBottom = room.labelZoneBottom != null
        ? room.labelZoneBottom
        : (room.kind === 'corridor-room' ? room.y + 4 : Math.max(tb.y, room.y + (room.isBed && room.headwall === 'top' ? 38 : (room.room.length > 13 && room.w < 126 && !isHolding ? 38 : 28))));

      const zoneX = Math.max(room.x + pad, tb.x);
      const zoneY = Math.max(labelBottom + 2, tb.y);
      const zoneW = Math.max(24, Math.min(room.x + room.w - pad, tb.x + tb.w) - zoneX);
      const zoneH = Math.max(22, Math.min(room.y + room.h - pad, tb.y + tb.h) - zoneY);

      if (room.kind === 'corridor-room') {
        const chipW = Math.min(118, Math.max(84, eq.id.replace('MT-', '').length * 7.2 + 28));
        const chipH = 26;
        const px = room.x + room.w - chipW - 14;
        const py = room.y + (room.h - chipH) / 2;
        const g = svgEl('g', {
          class: `svg-token${changed ? ' token-status-fade' : ''}`,
          tabindex: '0', role: 'button',
          'data-token-id': eq.id,
          'data-token-mode': 'compact',
          'aria-label': `${eq.id} ${eq.name}, ${stateLabel(st)}, ${eq.dept} ${roomDisplay}`
        }, parent);
        if (isSelected) {
          svgEl('rect', { x: px - 3, y: py - 3, width: chipW + 6, height: chipH + 6, rx: 6, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.2, class: 'selection-pulse' }, g);
        }
        svgEl('rect', { class: 'token-bg', x: px, y: py, width: chipW, height: chipH, rx: 4, fill: isFault ? 'var(--st-fault)' : (isDue ? 'var(--st-due-tint)' : 'var(--room)'), stroke: isSelected ? 'var(--ink)' : statusColorVar(st), 'stroke-width': isSelected ? 2.2 : 1.6, 'stroke-dasharray': isLastSeen ? '4 3' : null }, g);
        drawStatusGlyphSvg(g, st, px + 11, py + chipH / 2, 12, isFault);
        svgTxt(eq.id.replace('MT-', ''), { x: px + 22, y: py + 17, 'font-family': 'Atkinson Hyperlegible Mono, monospace', 'font-size': 11, 'font-weight': 700, fill: isFault ? 'var(--on-fault)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink)') }, g);
        drawStackBadge(g, px, py, chipW);
        attachEvents(g, { x: px, y: py, w: chipW, h: chipH });
        return;
      }

      // Determine token tier: full (2-line) | compact (1-line) | count chip
      const canFullSvg = (zoneW >= 96 && zoneH >= 42) || isHolding;
      const canCompactSvg = zoneW >= 68 && zoneH >= 24;
      const mode = (zoomLevel === 'Floor' && !isHolding && zoneW < 104)
        ? (canCompactSvg ? 'compact' : 'count')
        : (canFullSvg ? 'full' : (canCompactSvg ? 'compact' : 'count'));

      const g = svgEl('g', {
        class: `svg-token${changed ? ' token-status-fade' : ''}`,
        tabindex: '0', role: 'button',
        'data-token-id': eq.id,
        'data-token-mode': mode,
        'aria-label': `${eq.id} ${eq.name}, ${stateLabel(st)}, ${eq.dept} ${roomDisplay}${stackExtra ? `, plus ${stackExtra} more` : ''}`
      }, parent);

      let bgFill = 'var(--room)';
      if (isFault) bgFill = 'var(--st-fault)';
      else if (isDue) bgFill = 'var(--st-due-tint)';
      const textFill = isFault ? 'var(--on-fault)' : (isDue ? 'var(--st-due-text)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink)'));
      const metaFill = isFault ? 'var(--on-fault)' : (isDue ? 'var(--st-due-text)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink-2)'));

      if (mode === 'count') {
        const countNum = 1 + stackExtra;
        const tw = Math.min(zoneW, 44);
        const th = Math.min(zoneH, 24);
        const tx = zoneX + (zoneW - tw) / 2;
        const ty = zoneY + (zoneH - th) / 2;
        if (isSelected) {
          svgEl('rect', { x: tx - 3, y: ty - 3, width: tw + 6, height: th + 6, rx: 6, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.2, class: 'selection-pulse' }, g);
        }
        svgEl('rect', { class: 'token-bg', x: tx, y: ty, width: tw, height: th, rx: 4, fill: bgFill, stroke: isSelected ? 'var(--ink)' : statusColorVar(st), 'stroke-width': 1.75 }, g);
        drawStatusGlyphSvg(g, st, tx + 11, ty + th / 2, 11, isFault);
        svgTxt(String(countNum), { x: tx + 26, y: ty + th / 2 + 4, 'font-family': 'Atkinson Hyperlegible Mono, monospace', 'font-size': 11, 'font-weight': 700, fill: textFill }, g);
        attachEvents(g, { x: tx, y: ty, w: tw, h: th });
        return;
      }

      if (mode === 'compact') {
        const shortId = eq.id.replace('MT-', '');
        const tw = Math.min(zoneW, Math.max(76, shortId.length * 6.9 + 26));
        const th = Math.min(zoneH, 26);
        const tx = zoneX + (zoneW - tw) / 2;
        const ty = zoneY + (zoneH - th) / 2;
        if (isSelected) {
          svgEl('rect', { x: tx - 3, y: ty - 3, width: tw + 6, height: th + 6, rx: 6, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.2, class: 'selection-pulse' }, g);
        }
        svgEl('rect', {
          class: 'token-bg', x: tx, y: ty, width: tw, height: th, rx: 4,
          fill: bgFill,
          stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
          'stroke-width': isSelected ? 2.2 : (isLastSeen ? 1.4 : 1.75),
          'stroke-dasharray': isLastSeen ? '4 3' : null
        }, g);
        drawStatusGlyphSvg(g, st, tx + 11, ty + th / 2, 12, isFault);
        svgTxt(shortId, {
          x: tx + 21, y: ty + th / 2 + 3.8,
          'font-family': 'Atkinson Hyperlegible Mono, monospace',
          'font-size': 11, 'font-weight': isLastSeen ? 600 : 700, fill: textFill
        }, g);
        drawStackBadge(g, tx, ty, tw);
        attachEvents(g, { x: tx, y: ty, w: tw, h: th });
        return;
      }

      // FULL 2-line token: Line 1 = shape + product icon + asset ID; Line 2 = timer OR "last seen" OR "in store" (NO holder name!)
      const tw = Math.min(zoneW, Math.min(134, Math.max(98, zoneW)));
      const th = Math.min(zoneH, 46);
      const tx = isHolding ? zoneX : (zoneX + (zoneW - tw) / 2);
      const ty = Math.min(room.y + room.h - th - pad, Math.max(zoneY, room.y + room.h - th - (room.h > 110 ? 10 : 6)));

      if (isSelected) {
        svgEl('rect', {
          x: tx - 3, y: ty - 3, width: tw + 6, height: th + 6, rx: 6,
          fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5,
          class: 'selection-pulse'
        }, g);
      }

      svgEl('rect', {
        class: 'token-bg', x: tx, y: ty, width: tw, height: th, rx: 4,
        fill: bgFill,
        stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
        'stroke-width': isSelected ? 2.5 : (isLastSeen ? 1.4 : 1.75),
        'stroke-dasharray': isLastSeen ? '4 3' : null
      }, g);

      const showProdIcon = tw >= 112;
      const idText = tw >= 118 ? eq.id : eq.id.replace('MT-', '');
      drawStatusGlyphSvg(g, st, tx + 11, ty + 14, 13, isFault);
      if (showProdIcon) {
        svgEl('use', {
          href: `#${eq.icon || 'pt-monitor'}`,
          x: tx + 21, y: ty + 7.5, width: 13, height: 13,
          style: `color: ${isFault ? 'var(--on-fault)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink-2)')}`
        }, g);
      }
      svgTxt(idText, {
        x: showProdIcon ? tx + 38 : tx + 22, y: ty + 18,
        'font-family': 'Atkinson Hyperlegible Mono, monospace',
        'font-size': 11, 'font-weight': 700, fill: textFill
      }, g);

      const sec = store.getElapsedSeconds(eq);
      const metaText = eq.status === 'In Use'
        ? formatShortTimer(sec)
        : (eq.locationKind === 'store' ? 'in store' : 'last seen');
      svgTxt(metaText, {
        x: tx + 8, y: ty + th - 10,
        'font-family': eq.status === 'In Use' ? 'Atkinson Hyperlegible Mono, monospace' : 'Atkinson Hyperlegible Next, sans-serif',
        'font-size': 11, 'font-weight': eq.status === 'In Use' ? 600 : 500,
        fill: metaFill
      }, g);

      drawStackBadge(g, tx, ty, tw);
      attachEvents(g, { x: tx, y: ty, w: tw, h: th });
    }

    function renderFloor() {
      const s = store.getState();
      svgNode.innerHTML = '';

      const zoomLevel = semanticZoomLevel(vb);
      const roomFontPx = zoomLevel === 'Floor' ? uiUnits(11, 16.2) : 11.5;

      // Group assets by dept::room
      const groups = {};
      for (const eq of s.equipment) {
        const key = `${eq.dept}::${eq.room}`;
        if (!groups[key]) groups[key] = [];
        groups[key].push(eq);
      }
      for (const key in groups) {
        groups[key].sort((a, b) => statePriority(store.getEffectiveSemanticState(b)) - statePriority(store.getEffectiveSemanticState(a)));
      }

      const defs = svgEl('defs', {}, svgNode);
      const faultPat = svgEl('pattern', { id: 'hatch-fault', width: 10, height: 10, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
      svgEl('rect', { width: 10, height: 10, fill: 'var(--st-fault-tint)' }, faultPat);
      svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 10, stroke: 'var(--st-fault)', 'stroke-width': 2.2, opacity: 0.38 }, faultPat);

      // Corridors
      const corrLayer = svgEl('g', { id: 'layer-corridors' }, svgNode);
      for (const c of CORRIDORS) {
        svgEl('rect', { x: c.x, y: c.y, width: c.w, height: c.h, fill: 'var(--corridor)' }, corrLayer);
        if (c.label) {
          svgTxt(c.label, { x: c.lx, y: c.ly, 'text-anchor': 'middle', 'font-size': roomFontPx, 'font-weight': 600, fill: 'var(--ink-3)' }, corrLayer);
        }
      }
      svgEl('line', { x1: 24, y1: 432, x2: 1376, y2: 432, stroke: 'var(--wall)', 'stroke-width': 3 }, corrLayer);
      svgEl('line', { x1: 24, y1: 508, x2: 1376, y2: 508, stroke: 'var(--wall)', 'stroke-width': 3 }, corrLayer);

      // Rooms layer & Tokens layer (separate so walls draw first, then tokens fade in!)
      const roomLayer = svgEl('g', { id: 'layer-rooms' }, svgNode);
      const tokenLayer = svgEl('g', {
        id: 'layer-tokens',
        class: firstLoadFade ? 'floor-tokens-loading' : 'floor-tokens-ready'
      }, svgNode);

      const matchesFilter = eq => s.statusFilter === 'all' || store.getEffectiveSemanticState(eq) === s.statusFilter;

      for (const r of ROOMS) {
        const key = `${r.dept}::${r.room}`;
        const roomItems = (groups[key] || []).filter(matchesFilter);
        const topItem = roomItems[0] || null;
        const topState = topItem ? store.getEffectiveSemanticState(topItem) : null;
        const hasInUse = roomItems.some(it => it.status === 'In Use');
        const isRoomSelected = s.selectedRoom && s.selectedRoom.dept === r.dept && s.selectedRoom.room === r.room;
        const isHolding = r.kind === 'holding';

        const rg = svgEl('g', {
          class: 'svg-room-hit', tabindex: '0', role: 'button',
          'aria-label': `${r.dept}, ${r.room}${roomItems.length ? `, ${roomItems.length} devices` : ', empty'}`
        }, roomLayer);

        let fill = r.kind === 'corridor-room' ? 'var(--corridor)' : 'var(--room)';
        if (isHolding) fill = 'none';
        if (topState === 'fault') fill = 'url(#hatch-fault)';

        svgEl('rect', {
          x: r.x, y: r.y, width: r.w, height: r.h, fill,
          stroke: isHolding ? 'var(--ink-2)' : 'var(--wall)',
          'stroke-width': r.kind === 'corridor-room' ? 1.25 : (isHolding ? 1.75 : 3),
          'stroke-dasharray': isHolding ? '6 4' : null
        }, rg);

        if (topState === 'due') {
          svgEl('rect', { x: r.x + 1.5, y: r.y + 1.5, width: 4, height: Math.max(8, r.h - 3), fill: 'var(--st-due)', 'pointer-events': 'none' }, rg);
        }

        if (r.isBed) drawBedSymbol(rg, r, hasInUse);
        else drawRoomFixture(rg, r, hasInUse);

        svgEl('rect', {
          class: 'room-focus-ring', x: r.x + 2, y: r.y + 2, width: r.w - 4, height: r.h - 4, rx: 2,
          fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5,
          opacity: isRoomSelected && !s.selectedAssetId ? 1 : 0, 'pointer-events': 'none'
        }, rg);

        if (!isHolding) drawDoor(roomLayer, r);

        const rawLabel = isHolding
          ? 'Location not set'
          : (r.room === 'Equipment Store' && r.w < 110 ? 'Store' : r.room);
        const maxChars = isHolding ? 24 : (r.w < 116 ? 14 : 18);
        const lines = isHolding ? [rawLabel] : wrapLabel(rawLabel, maxChars).slice(0, 2);
        const labelFont = isHolding ? 11.2 : (r.w < 116 && zoomLevel === 'Floor' ? 11.2 : 11.5);
        const lpX = r.x + (topState === 'due' ? 10 : 8);
        const lpY = r.isBed && r.headwall === 'top' ? r.y + 30 : r.y + 19;
        lines.forEach((ln, idx) => {
          svgTxt(ln, {
            x: lpX, y: lpY + idx * (labelFont * 1.1),
            'font-size': labelFont,
            'font-weight': r.isBed ? 700 : 600,
            fill: isHolding ? 'var(--ink-2)' : 'var(--ink)',
            'data-room-label': r.room
          }, rg);
        });
        r.labelZoneBottom = lpY + (lines.length - 1) * (labelFont * 1.1) + 6;

        const onRoomClick = e => {
          e.stopPropagation();
          if (roomItems.length > 0) selectAsset(roomItems[0].id, { zoom: true });
          else {
            store.setSelectedRoom({ dept: r.dept, room: r.room });
            renderWorkbench();
            renderFloor();
          }
        };
        rg.addEventListener('click', onRoomClick);
        rg.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onRoomClick(e); } });

        if (topItem) {
          const selItem = roomItems.find(it => it.id === s.selectedAssetId) || topItem;
          const isSel = s.selectedAssetId === selItem.id;
          drawToken(tokenLayer, selItem, roomItems.length - 1, r, isSel, zoomLevel);
        }
      }

      [215, 598, 960, 1262].forEach(ex => {
        svgEl('line', { x1: ex - 18, y1: 508, x2: ex + 18, y2: 508, stroke: 'var(--corridor)', 'stroke-width': 5 }, svgNode);
      });
      const lmLayer = svgEl('g', { id: 'layer-landmarks' }, svgNode);
      LANDMARKS.forEach(lm => drawLandmark(lmLayer, lm));

      const titleLayer = svgEl('g', { id: 'layer-titles' }, svgNode);
      Object.values(WARDS).forEach(w => {
        svgTxt(w.label, { x: w.x, y: w.y - 10, 'font-size': Math.max(14, uiUnits(13, 18)), 'font-weight': 700, fill: 'var(--ink)' }, titleLayer);
      });

      // You marker
      const youNode = NODES[s.you.node];
      if (youNode) {
        const yg = svgEl('g', { 'pointer-events': 'none' }, svgNode);
        svgEl('circle', { cx: youNode.x, cy: youNode.y, r: 12, fill: 'var(--room)', stroke: 'var(--ink)', 'stroke-width': 2.5 }, yg);
        svgEl('circle', { cx: youNode.x, cy: youNode.y, r: 5, fill: 'var(--ink)' }, yg);
        const yLblFs = Math.max(11, uiUnits(11, 14));
        svgEl('rect', { x: youNode.x + 15, y: youNode.y - yLblFs * 0.72, width: yLblFs * 2.55, height: yLblFs * 1.4, rx: 4, fill: 'var(--ink)' }, yg);
        svgTxt('You', { x: youNode.x + 15 + yLblFs * 1.275, y: youNode.y + yLblFs * 0.34, 'text-anchor': 'middle', 'font-size': Math.max(11, yLblFs * 0.9), 'font-weight': 700, fill: 'var(--on-ink)' }, yg);
      }

      // Active walking route
      if (activeRoute && activeRoute.points && activeRoute.points.length > 1) {
        const rpLayer = svgEl('g', { id: 'layer-route', 'pointer-events': 'none' }, svgNode);
        const d = activeRoute.points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
        svgEl('path', { d, fill: 'none', stroke: 'var(--route-halo)', 'stroke-width': 6.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, rpLayer);
        const routePath = svgEl('path', {
          d, fill: 'none', stroke: 'var(--route-ink)', 'stroke-width': 2.8,
          'stroke-dasharray': '7 5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
          class: 'route-flow'
        }, rpLayer);
        const last = activeRoute.points[activeRoute.points.length - 1];
        svgEl('circle', { cx: last.x, cy: last.y, r: 5, fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 1.5 }, rpLayer);
        if (pendingRouteAnim) {
          pendingRouteAnim = false;
          animateWalkingPath(routePath);
        }
      }

      svgNode.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
      q('#zoom-level-label').textContent = semanticZoomLevel(vb);
      updateLegendCounts();

      if (firstLoadFade) {
        firstLoadFade = false;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            tokenLayer.classList.remove('floor-tokens-loading');
            tokenLayer.classList.add('floor-tokens-ready');
          });
        });
      }
    }

    function renderTriageView() {
      const s = store.getState();
      const pendingReqs = s.requests
        .filter(r => r.status === 'Pending')
        .sort((a, b) => {
          if (a.priority !== b.priority) return a.priority === 'Urgent' ? -1 : 1;
          return b.id.localeCompare(a.id);
        });

      const deviceAlerts = s.equipment
        .map(eq => ({ eq, st: store.getEffectiveSemanticState(eq) }))
        .filter(x => x.st === 'fault' || x.st === 'due')
        .sort((a, b) => statePriority(b.st) - statePriority(a.st))
        .map(({ eq, st }) => ({
          eqId: eq.id,
          title: eq.name,
          badgeHtml: statusBadgeHtml(st),
          reason: st === 'fault'
            ? `Marked out of order in ${eq.dept} (${eq.room}).`
            : (eq.status === 'In Use' ? `Held in ${eq.dept}, ${eq.room} past the 24-hour mark.` : `Needs maintenance in ${eq.dept} (${eq.room}).`)
        }));

      const attnHtml = deviceAlerts.length ? deviceAlerts.map(item => `
        <div class="attn-row">
          <div class="attn-top">
            <div class="attn-head-left">
              <button type="button" class="ink-link attn-title" data-open-detail="${esc(item.eqId)}">${esc(item.title)}</button>
              <span class="mono-sm attn-id">${esc(item.eqId)}</span>
            </div>
            ${item.badgeHtml}
          </div>
          <div class="attn-bottom">
            <p class="attn-reason">${esc(item.reason)}</p>
            <button type="button" class="req-btn-locate attn-locate" data-action="locate" data-eq="${esc(item.eqId)}">Locate</button>
          </div>
        </div>
      `).join('') : `<div class="req-meta" style="padding:12px 0">Nothing needs attention right now.</div>`;

      const canApprove = store.canApproveRequests();
      const reqHtml = pendingReqs.length ? pendingReqs.map(r => {
        const eq = store.getDevice(r.equipmentId);
        const isArmed = armedRejectId === r.id;
        const isOwn = r.requestedBy === s.user.username;
        const tagHtml = r.priority === 'Urgent'
          ? `<span class="priority-tag priority-urgent"><svg width="11" height="11"><use href="#i-flag"></use></svg><span>Urgent</span></span>`
          : `<span class="priority-tag priority-normal">Normal</span>`;
        let actions = '';
        if (isOwn) {
          actions = `<span class="rq-waiting">Waiting for another approver</span><button type="button" class="req-btn-locate" data-action="locate" data-eq="${esc(r.equipmentId)}">Locate</button>`;
        } else if (!canApprove) {
          actions = `<span class="rq-waiting">Waiting for Senior Doctor or Manager</span><button type="button" class="req-btn-locate" data-action="locate" data-eq="${esc(r.equipmentId)}">Locate</button>`;
        } else {
          actions = `
            <button type="button" class="req-btn req-btn-approve" data-action="approve" data-req="${esc(r.id)}">Approve</button>
            <button type="button" class="req-btn req-btn-reject ${isArmed ? 'armed' : ''}" data-action="reject" data-req="${esc(r.id)}">${isArmed ? 'Tap again to confirm' : 'Reject'}</button>
            <button type="button" class="req-btn-locate" data-action="locate" data-eq="${esc(r.equipmentId)}">Locate</button>
          `;
        }
        return `
          <div class="req-row" data-req-id="${esc(r.id)}">
            <div class="req-top">
              <div>
                <div class="req-title"><button type="button" class="ink-link" data-open-detail="${esc(r.equipmentId)}">${eq ? esc(eq.name) : esc(r.equipmentId)}</button></div>
                <div class="req-meta"><span class="mono">${esc(r.equipmentId)}</span>, ${esc(r.requestedBy)}, ${esc(r.createdAgo)}</div>
                <div class="req-meta">${esc(r.dept)}: ${esc(r.note)}</div>
              </div>
              ${tagHtml}
            </div>
            <div class="req-actions">${actions}</div>
          </div>
        `;
      }).join('') : `<div class="req-meta" style="padding:12px 0">No pending requests.</div>`;

      const wardRowsHtml = DEPARTMENTS.map(dept => {
        const items = s.equipment.filter(e => e.dept === dept);
        const total = items.length || 1;
        const c = { ready: 0, in_use: 0, due: 0, fault: 0 };
        items.forEach(e => c[store.getEffectiveSemanticState(e)]++);
        return `
          <button type="button" class="ward-row" data-action="wing" data-wing="${esc(dept)}">
            <span class="ward-row-name">${esc(dept)}</span>
            <span class="ward-row-counts">${c.ready} of ${items.length} ready</span>
            <span class="ward-bar" aria-hidden="true">
              <span class="ward-bar-seg-ready" style="width:${(c.ready / total) * 100}%"></span>
              <span class="ward-bar-seg-inuse" style="width:${(c.in_use / total) * 100}%"></span>
              <span class="ward-bar-seg-due" style="width:${(c.due / total) * 100}%"></span>
              <span class="ward-bar-seg-fault" style="width:${(c.fault / total) * 100}%"></span>
            </span>
          </button>
        `;
      }).join('');

      wbScrollEl.innerHTML = `
        <div class="wb-section">
          <div class="wb-heading-row">
            <h2 class="wb-heading">Needs attention</h2>
            <span class="wb-subcount">${deviceAlerts.length} items</span>
          </div>
          <div class="triage-list">${attnHtml}</div>
        </div>
        <div class="wb-section">
          <div class="wb-heading-row">
            <h2 class="wb-heading">Pending requests</h2>
            <span class="wb-subcount">${pendingReqs.length} waiting</span>
          </div>
          <div class="triage-list">${reqHtml}</div>
        </div>
        <div class="wb-section">
          <div class="wb-heading-row">
            <h2 class="wb-heading">Ready by ward</h2>
            <span class="wb-subcount">${s.equipment.length} total</span>
          </div>
          <div class="triage-list">${wardRowsHtml}</div>
        </div>
      `;

      wbScrollEl.querySelectorAll('[data-open-detail]').forEach(btn => {
        btn.addEventListener('click', () => window.MEDI_APP.openDetail(btn.dataset.openDetail));
      });
      wbScrollEl.querySelectorAll('[data-action="locate"]').forEach(btn => {
        btn.addEventListener('click', () => selectAsset(btn.dataset.eq, { drawRoute: true }));
      });
      wbScrollEl.querySelectorAll('[data-action="wing"]').forEach(btn => {
        btn.addEventListener('click', () => zoomToWing(btn.dataset.wing));
      });
      wbScrollEl.querySelectorAll('[data-action="approve"]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.req;
          const row = btn.closest('.req-row');
          btn.disabled = true;
          collapseCard(row, () => {
            const res = store.approveRequest(id);
            if (!res.ok) showToast(res.error);
            else {
              const eq = store.getDevice(res.request.equipmentId);
              showToast(`Approved ${eq ? eq.name : res.request.equipmentId}`);
            }
            armedRejectId = null;
          });
        });
      });
      wbScrollEl.querySelectorAll('[data-action="reject"]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.req;
          if (armedRejectId === id) {
            const row = btn.closest('.req-row');
            btn.disabled = true;
            collapseCard(row, () => {
              const res = store.rejectRequest(id, 'Device needed here');
              if (!res.ok) showToast(res.error);
              else {
                const eq = store.getDevice(res.request.equipmentId);
                showToast(`Rejected ${eq ? eq.name : res.request.equipmentId}`);
              }
              armedRejectId = null;
            });
          } else {
            armedRejectId = id;
            renderWorkbench();
          }
        });
      });
    }

    function renderInspectorView() {
      const s = store.getState();
      if (!s.selectedAssetId && s.selectedRoom) {
        const { dept, room } = s.selectedRoom;
        const items = s.equipment.filter(e => e.dept === dept && e.room === room);
        wbScrollEl.innerHTML = `
          <button type="button" class="insp-back" id="btn-insp-back">
            <svg width="16" height="16"><use href="#i-back"></use></svg>
            <span>Back to triage</span>
          </button>
          <div class="insp-header">
            <div>
              <div class="insp-id">${esc(dept)}</div>
              <h2 class="insp-name">${esc(room)}</h2>
              <div class="insp-location">${items.length ? `${items.length} assigned` : 'No equipment currently at this room'}</div>
            </div>
          </div>
          <div class="insp-actions">
            <button type="button" class="btn-secondary" id="btn-route-room">Show walking path here</button>
          </div>
        `;
        q('#btn-insp-back').addEventListener('click', clearSelection);
        q('#btn-route-room').addEventListener('click', () => {
          const ro = findRoom(dept, room);
          if (!ro) return;
          const res = findPath(s.you.node, ro.routeNode);
          activeRoute = { targetId: null, targetDept: dept, targetRoom: room, ...res };
          store.setActiveRoute(activeRoute);
          pendingRouteAnim = true;
          q('#route-banner-text').textContent = `Walk to ${room}: ${res.meters} m, about ${res.seconds}s`;
          q('#route-banner').hidden = false;
          renderFloor();
        });
        return;
      }

      const eq = store.getDevice(s.selectedAssetId);
      if (!eq) { renderTriageView(); return; }

      const st = store.getEffectiveSemanticState(eq);
      const roomObj = findRoom(eq.dept, eq.room);
      const pathInfo = roomObj ? findPath(s.you.node, roomObj.routeNode) : { meters: 0, seconds: 0 };
      const sec = store.getElapsedSeconds(eq);
      const agePct = sec != null ? Math.min(100, Math.round((sec / (STALE_CHECKOUT_HOURS * 3600)) * 100)) : 0;
      const inUse = eq.status === 'In Use';
      const isMine = inUse && eq.heldBy === s.user.username;
      const canActHold = s.user.role === 'Manager' || isMine;
      const colocated = s.equipment.filter(e => e.dept === eq.dept && e.room === eq.room);

      const primaryBtn = !inUse
        ? `<button type="button" class="btn-primary" id="btn-open-picker"${eq.condition === 'Out of Order' ? ' disabled' : ''}>Check out</button>`
        : (canActHold
            ? `<button type="button" class="btn-primary" id="btn-open-picker">Move room</button>`
            : `<button type="button" class="btn-primary" id="btn-request-eq"${eq.condition === 'Out of Order' ? ' disabled' : ''}>Request equipment</button>`);

      wbScrollEl.innerHTML = `
        <button type="button" class="insp-back" id="btn-insp-back">
          <svg width="16" height="16"><use href="#i-back"></use></svg>
          <span>Back to triage</span>
        </button>

        <div class="insp-header">
          <div>
            <div class="insp-id">${esc(eq.id)}</div>
            <h2 class="insp-name">${esc(eq.name)}</h2>
            <div class="insp-location">${esc(eq.dept)}, ${esc(eq.room)}</div>
          </div>
          ${statusBadgeHtml(st)}
        </div>

        <div class="insp-facts">
          <div><div class="fact-label">Held by</div><div class="fact-value">${eq.heldBy ? esc(eq.heldBy) : 'Unassigned'}</div></div>
          <div><div class="fact-label">Walk from you</div><div class="fact-value mono">${pathInfo.meters} m, ${pathInfo.seconds}s</div></div>
          <div><div class="fact-label">Condition</div><div class="fact-value">${esc(eq.condition)}</div></div>
          <div><div class="fact-label">Last room</div><div class="fact-value">${esc(eq.lastSeenRoom || eq.room)}</div></div>
        </div>

        ${inUse ? `
          <div class="age-wrap">
            <div class="age-head"><span>Hold duration (24h review mark)</span><span class="mono" style="font-weight:700">${esc(formatShortTimer(sec))}</span></div>
            <div class="age-track"><div class="age-fill" style="width:${agePct}%;background:${sec >= 12 * 3600 ? 'var(--st-due)' : 'var(--st-inuse)'}"></div></div>
          </div>
        ` : ''}

        ${store.canEditCondition() ? `
          <div class="cond-group">
            <div class="fact-label">Set condition (Manager)</div>
            <div class="cond-options">
              ${['Usable', 'Needs Maintenance', 'Out of Order'].map(c => `<button type="button" class="cond-btn ${eq.condition === c ? 'active' : ''}" data-set-cond="${esc(c)}">${esc(c)}</button>`).join('')}
            </div>
          </div>
        ` : ''}

        <div class="insp-actions">
          ${primaryBtn}
          <button type="button" class="btn-secondary" id="btn-open-detail">Open full details</button>
          <div class="insp-actions-row">
            <button type="button" class="btn-secondary" id="btn-draw-route">Show path</button>
            ${inUse && canActHold
              ? `<button type="button" class="btn-secondary" id="btn-release-eq">Release equipment</button>`
              : `<button type="button" class="btn-secondary" id="btn-set-you">Set as You</button>`}
          </div>
        </div>

        ${colocated.length > 1 ? `
          <div class="wb-section" style="margin-top:14px">
            <div class="wb-heading-row"><h3 class="wb-heading">Also at ${esc(eq.room)}</h3><span class="wb-subcount">${colocated.length} total</span></div>
            <div class="colocated-list">
              ${colocated.map(it => `
                <button type="button" class="colocated-btn ${it.id === eq.id ? 'current' : ''}" data-pick-eq="${esc(it.id)}">
                  <div><div class="alert-title">${esc(it.name)}</div><div class="mono-sm">${esc(it.id)}</div></div>
                  ${statusBadgeHtml(store.getEffectiveSemanticState(it))}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      `;

      q('#btn-insp-back').addEventListener('click', clearSelection);
      q('#btn-open-detail').addEventListener('click', () => window.MEDI_APP.openDetail(eq.id));
      q('#btn-draw-route').addEventListener('click', () => selectAsset(eq.id, { drawRoute: true }));
      const pk = q('#btn-open-picker');
      if (pk) pk.addEventListener('click', () => window.MEDI_OVERLAYS.openRoomPicker(eq.id, { locateAfter: false, onConfirmed: d => selectAsset(d.id, { drawRoute: true }) }));
      const rq = q('#btn-request-eq');
      if (rq) rq.addEventListener('click', () => window.MEDI_OVERLAYS.openRequestModal(eq.id));
      const rel = q('#btn-release-eq');
      if (rel) rel.addEventListener('click', () => {
        const res = store.releaseDevice(eq.id);
        if (!res.ok) showToast(res.error);
        else showToast(`${eq.id} released from ${res.device.lastSeenRoom}.`);
      });
      const sy = q('#btn-set-you');
      if (sy) sy.addEventListener('click', () => {
        const ro = findRoom(eq.dept, eq.room);
        if (ro && ro.routeNode) {
          store.setYou(eq.dept, eq.room, ro.routeNode);
          showToast(`Origin updated to ${eq.dept}, ${eq.room}.`);
          renderWorkbench();
          renderFloor();
        }
      });
      wbScrollEl.querySelectorAll('[data-set-cond]').forEach(btn => {
        btn.addEventListener('click', () => {
          const res = store.setDeviceCondition(eq.id, btn.dataset.setCond);
          if (!res.ok) showToast(res.error);
          else showToast(`${eq.id} condition set to ${btn.dataset.setCond}.`);
        });
      });
      wbScrollEl.querySelectorAll('[data-pick-eq]').forEach(btn => {
        btn.addEventListener('click', () => selectAsset(btn.dataset.pickEq, { zoom: false }));
      });
    }

    function renderWorkbench() {
      const s = store.getState();
      const nextKey = s.selectedAssetId ? `asset:${s.selectedAssetId}` : (s.selectedRoom ? `room:${s.selectedRoom.dept}:${s.selectedRoom.room}` : 'triage');
      const changed = nextKey !== lastInspectorKey;
      lastInspectorKey = nextKey;

      if (s.selectedAssetId || s.selectedRoom) renderInspectorView();
      else renderTriageView();

      if (changed && !prefersReducedMotion() && (s.selectedAssetId || s.selectedRoom)) {
        wbScrollEl.classList.remove('insp-enter');
        void wbScrollEl.offsetWidth;
        wbScrollEl.classList.add('insp-enter');
      }
      updateLegendCounts();
    }

    function selectAsset(id, options = {}) {
      const eq = store.getDevice(id);
      if (!eq) return;
      store.setSelectedAsset(eq.id);
      armedRejectId = null;

      if (options.drawRoute) {
        const targetRoomObj = findRoom(eq.dept, eq.room);
        if (targetRoomObj && targetRoomObj.routeNode) {
          const res = findPath(store.getState().you.node, targetRoomObj.routeNode);
          activeRoute = { targetId: eq.id, targetDept: eq.dept, targetRoom: eq.room, ...res };
          store.setActiveRoute(activeRoute);
          pendingRouteAnim = true;
          q('#route-banner-text').textContent = `${eq.id} at ${eq.room}: ${res.meters} m, about ${res.seconds}s walk`;
          q('#route-banner').hidden = false;
        }
        zoomToRoom(eq.dept, eq.room);
      } else if (options.zoom) {
        zoomToRoom(eq.dept, eq.room);
      }
      renderWorkbench();
      renderFloor();
    }

    function clearSelection() {
      store.setSelectedAsset(null);
      store.setSelectedRoom(null);
      armedRejectId = null;
      renderWorkbench();
      renderFloor();
    }

    function applyLocate(loc) {
      if (!loc) return;
      if (loc.assetId) selectAsset(loc.assetId, { drawRoute: loc.drawRoute !== false });
      else if (loc.dept && loc.room) {
        store.setSelectedRoom({ dept: loc.dept, room: loc.room });
        const ro = findRoom(loc.dept, loc.room);
        if (ro && ro.routeNode) {
          const res = findPath(store.getState().you.node, ro.routeNode);
          activeRoute = { targetId: null, targetDept: loc.dept, targetRoom: loc.room, ...res };
          store.setActiveRoute(activeRoute);
          pendingRouteAnim = true;
          q('#route-banner-text').textContent = `Walk to ${loc.room}: ${res.meters} m, about ${res.seconds}s`;
          q('#route-banner').hidden = false;
        }
        zoomToRoom(loc.dept, loc.room);
        renderWorkbench();
        renderFloor();
      }
    }

    // Wire events
    root.querySelectorAll('.wing-chip').forEach(btn => btn.addEventListener('click', () => zoomToWing(btn.dataset.wing)));
    root.querySelectorAll('.legend-item').forEach(btn => {
      btn.addEventListener('click', () => {
        store.setStatusFilter(btn.dataset.filter);
        root.querySelectorAll('.legend-item').forEach(b => b.setAttribute('aria-pressed', String(b === btn)));
        renderFloor();
      });
    });
    q('#btn-zoom-in').addEventListener('click', () => zoomBy(0.75));
    q('#btn-zoom-out').addEventListener('click', () => zoomBy(1.32));
    q('#btn-zoom-fit').addEventListener('click', () => zoomToWing('ALL'));
    q('#btn-clear-route').addEventListener('click', () => {
      activeRoute = null;
      store.setActiveRoute(null);
      q('#route-banner').hidden = true;
      renderFloor();
    });

    // Pan & wheel zoom
    let panState = null;
    viewportEl.addEventListener('pointerdown', e => {
      if (e.target.closest('.svg-token') || e.target.closest('.route-banner')) return;
      panState = { x: e.clientX, y: e.clientY, vb: { ...vb } };
      viewportEl.classList.add('is-panning');
    });
    const onMove = e => {
      if (!panState) return;
      const dx = e.clientX - panState.x;
      const dy = e.clientY - panState.y;
      const rect = viewportEl.getBoundingClientRect();
      setVb({ ...vb, x: panState.vb.x - dx * (vb.w / (rect.width || 1)), y: panState.vb.y - dy * (vb.h / (rect.height || 1)) });
    };
    const onUp = () => { panState = null; viewportEl.classList.remove('is-panning'); };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    viewportEl.addEventListener('wheel', e => {
      e.preventDefault();
      zoomBy(e.deltaY > 0 ? 1.14 : 0.87);
    }, { passive: false });

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'reset') {
        renderWorkbench();
        renderFloor();
      }
    });

    window.MEDI_MAP_API = { applyLocate, refreshTheme: () => renderFloor() };

    // Init
    setVb(FULL_VB);
    if (store.getState().activeRoute) {
      activeRoute = store.getState().activeRoute;
      q('#route-banner-text').textContent = `${activeRoute.targetId ? `${activeRoute.targetId} at ` : 'Walk to '}${activeRoute.targetRoom}: ${activeRoute.meters} m, about ${activeRoute.seconds}s walk`;
      q('#route-banner').hidden = false;
    }
    renderWorkbench();
    renderFloor();
    if (opts.locate) {
      requestAnimationFrame(() => applyLocate(opts.locate));
    }

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      hideTip();
      unsub();
      if (window.MEDI_MAP_API) window.MEDI_MAP_API = null;
    };
  }

  // ============================================================
  // PHONE FLOOR MAP (auto-served <= 780px)
  // ============================================================
  function mountMobileMap(root, opts = {}) {
    let ward = store.getState().mobileWard || 'ICU';
    let snap = 'peek';
    let fullVb = { x: 0, y: 0, w: 360, h: 526 };
    let vb = { ...fullVb };
    let currentRooms = [];
    let animFrame = null;
    let activeRouteTarget = null;
    let pendingRouteAnim = false;

    root.innerHTML = `
      <div class="map-mobile-root">
        <div class="m-chips-bar" role="tablist" aria-label="Select ward">
          <button type="button" class="m-chip${ward === 'ALL' ? ' active' : ''}" data-ward="ALL" role="tab" aria-selected="${ward === 'ALL'}">All wards</button>
          ${DEPARTMENTS.map(d => `<button type="button" class="m-chip${ward === d ? ' active' : ''}" data-ward="${esc(d)}" role="tab" aria-selected="${ward === d}">${esc(d)}</button>`).join('')}
        </div>

        <div class="m-stage" id="m-stage">
          <div class="m-viewport" id="m-viewport">
            <svg id="m-plan-svg" role="img" aria-label="Ward floor plan" xmlns="http://www.w3.org/2000/svg"></svg>
          </div>
          <div class="m-zoom-strip" aria-label="Map zoom controls">
            <span class="m-zoom-ward" id="m-zoom-ward-label">${esc(ward)}</span>
            <div class="m-zoom-bar">
              <button type="button" class="m-zoom-btn" id="m-zoom-out" aria-label="Zoom out"><svg width="18" height="18"><use href="#i-minus"></use></svg></button>
              <button type="button" class="m-zoom-btn" id="m-zoom-in" aria-label="Zoom in"><svg width="18" height="18"><use href="#i-plus"></use></svg></button>
              <button type="button" class="m-zoom-btn m-zoom-fit" id="m-zoom-fit" aria-label="Fit ward plan"><svg width="16" height="16"><use href="#i-fit"></use></svg><span>Fit</span></button>
            </div>
          </div>
        </div>

        <section class="m-sheet" id="m-sheet" data-snap="peek" aria-label="Ward devices and inspector">
          <button type="button" class="m-sheet-handle" id="m-sheet-handle" aria-label="Cycle sheet height" aria-expanded="false">
            <span class="m-grabber" aria-hidden="true"></span>
          </button>
          <div class="m-sheet-peek" id="m-sheet-peek"></div>
          <div class="m-sheet-body" id="m-sheet-half" hidden></div>
          <div class="m-sheet-body" id="m-sheet-full" hidden></div>
        </section>
      </div>
    `;

    const q = sel => root.querySelector(sel);
    const svgNode = q('#m-plan-svg');
    const sheetEl = q('#m-sheet');

    function setVb(next) {
      vb = { ...next };
      svgNode.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
    }

    function clampVb(box) {
      const w = Math.min(fullVb.w, Math.max(fullVb.w * 0.45, box.w));
      const h = (w / fullVb.w) * fullVb.h;
      return {
        x: Math.max(-20, Math.min(fullVb.w - w + 20, box.x)),
        y: Math.max(-20, Math.min(fullVb.h - h + 20, box.y)),
        w, h
      };
    }

    function animateVb(target, duration = 260) {
      if (animFrame) cancelAnimationFrame(animFrame);
      const dest = clampVb(target);
      if (prefersReducedMotion() || duration <= 0) { setVb(dest); return; }
      const start = { ...vb };
      const t0 = performance.now();
      function step(now) {
        const p = Math.min(1, (now - t0) / duration);
        const ease = 1 - Math.pow(1 - p, 3);
        setVb({
          x: start.x + (dest.x - start.x) * ease,
          y: start.y + (dest.y - start.y) * ease,
          w: start.w + (dest.w - start.w) * ease,
          h: start.h + (dest.h - start.h) * ease
        });
        if (p < 1) animFrame = requestAnimationFrame(step);
        else animFrame = null;
      }
      animFrame = requestAnimationFrame(step);
    }

    function recenterOnRoom(roomName) {
      const r = currentRooms.find(rm => rm.room === roomName);
      if (!r) return;
      const tw = Math.min(fullVb.w, Math.max(fullVb.w * 0.72, r.w * 2.0));
      const th = (tw / fullVb.w) * fullVb.h;
      animateVb({ x: r.x + r.w / 2 - tw / 2, y: r.y + r.h / 2 - th / 2, w: tw, h: th }, 260);
    }

    function drawMobileDoor(parent, room) {
      const d = room.door;
      if (!d) return;
      if (d.side === 'bottom' && d.x1 != null) { svgEl('line', { x1: d.x1, y1: room.y + room.h, x2: d.x2, y2: room.y + room.h, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent); return; }
      if (d.side === 'top' && d.x1 != null) { svgEl('line', { x1: d.x1, y1: room.y, x2: d.x2, y2: room.y, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent); return; }
      const dw = d.w || 28;
      const cy = room.y + room.h * (d.pos || 0.5);
      const x = d.side === 'right' ? room.x + room.w : room.x;
      svgEl('line', { x1: x, y1: cy - dw / 2, x2: x, y2: cy + dw / 2, stroke: 'var(--corridor)', 'stroke-width': 6 }, parent);
    }

    function drawMobileToken(parent, eq, extraCount, tx, ty, maxW) {
      const st = store.getEffectiveSemanticState(eq);
      const isFault = st === 'fault';
      const isDue = st === 'due';
      const isLastSeen = eq.status === 'Available' && eq.condition === 'Usable';
      const isSelected = eq.id === store.getState().selectedAssetId;
      const changed = store.consumeStatusChanged(eq.id);

      const shortId = eq.id.replace('MT-', '');
      const w = Math.min(maxW, Math.max(88, shortId.length * 7.5 + 27 + (extraCount > 0 ? 25 : 0)));
      const h = 25;

      const g = svgEl('g', {
        class: `m-token-g${changed ? ' token-status-fade' : ''}`,
        tabindex: '0', role: 'button',
        'data-token-id': eq.id,
        'aria-label': `${eq.id} ${eq.name}, ${stateLabel(st)}, ${eq.room}`
      }, parent);

      if (isSelected) {
        svgEl('rect', { class: 'm-token-ring selection-pulse', x: tx - 3, y: ty - 3, width: w + 6, height: h + 6, rx: 6, fill: 'none', stroke: 'var(--ink)', 'stroke-width': 2.5 }, g);
      }
      svgEl('rect', {
        x: tx, y: ty, width: w, height: h, rx: 4,
        fill: isFault ? 'var(--st-fault)' : (isDue ? 'var(--st-due-tint)' : 'var(--room)'),
        stroke: isSelected ? 'var(--ink)' : statusColorVar(st),
        'stroke-width': isSelected ? 2 : (isLastSeen ? 1.3 : 1.75),
        'stroke-dasharray': isLastSeen ? '4 3' : null
      }, g);
      drawStatusGlyphSvg(g, st, tx + 12, ty + h / 2, 13, isFault);
      svgTxt(shortId, {
        x: tx + 22, y: ty + 16.5,
        'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace',
        'font-size': 11.5, 'font-weight': 700,
        fill: isFault ? 'var(--on-fault)' : (isDue ? 'var(--st-due-text)' : (isLastSeen ? 'var(--ink-3)' : 'var(--ink)'))
      }, g);
      if (extraCount > 0) {
        const bx = tx + w - 23;
        svgEl('rect', { x: bx, y: ty + 4, width: 19, height: 17, rx: 4, fill: isFault ? 'var(--on-fault)' : 'var(--ink)' }, g);
        svgTxt(`+${extraCount}`, { x: bx + 9.5, y: ty + 16.2, 'text-anchor': 'middle', 'font-family': 'Atkinson Hyperlegible Mono, ui-monospace, monospace', 'font-size': 11, 'font-weight': 700, fill: isFault ? 'var(--st-fault)' : 'var(--on-ink)' }, g);
      }

      g.addEventListener('click', e => { e.stopPropagation(); selectAsset(eq.id, { openFull: true, recenter: true }); });
      g.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectAsset(eq.id, { openFull: true, recenter: true }); } });
    }

    function renderPlan() {
      const s = store.getState();
      svgNode.innerHTML = '';
      const defs = svgEl('defs', {}, svgNode);
      const pFault = svgEl('pattern', { id: 'm-hatch-fault', width: 9, height: 9, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' }, defs);
      svgEl('rect', { width: 9, height: 9, fill: 'var(--st-fault-tint)' }, pFault);
      svgEl('line', { x1: 0, y1: 0, x2: 0, y2: 9, stroke: 'var(--st-fault)', 'stroke-width': 2, opacity: 0.3 }, pFault);

      if (ward === 'ALL') {
        currentRooms = [];
        fullVb = { x: 0, y: 0, w: 360, h: 446 };
        svgEl('rect', { x: 170, y: 12, width: 20, height: 422, fill: 'var(--corridor)' }, svgNode);
        const positions = [
          { ward: 'ICU', x: 10, y: 12, w: 160, h: 134 },
          { ward: 'Emergency', x: 190, y: 12, w: 160, h: 134 },
          { ward: 'General Ward', x: 10, y: 162, w: 160, h: 126 },
          { ward: 'Operation Theatre', x: 190, y: 162, w: 160, h: 126 },
          { ward: 'Maternity Ward', x: 10, y: 304, w: 160, h: 130 },
          { ward: 'Radiology', x: 190, y: 304, w: 160, h: 130 }
        ];
        positions.forEach(p => {
          const items = s.equipment.filter(e => e.dept === p.ward);
          const c = { ready: 0, in_use: 0, due: 0, fault: 0 };
          items.forEach(e => c[store.getEffectiveSemanticState(e)]++);
          const g = svgEl('g', { class: 'm-ward-card', tabindex: '0', role: 'button', 'aria-label': `${p.ward}, ${items.length} devices` }, svgNode);
          svgEl('rect', { x: p.x, y: p.y, width: p.w, height: p.h, fill: c.fault ? 'url(#m-hatch-fault)' : 'var(--room)', stroke: 'var(--wall)', 'stroke-width': 2.5 }, g);
          svgTxt(p.ward, { x: p.x + 12, y: p.y + 26, 'font-size': 13, 'font-weight': 700, fill: 'var(--ink)' }, g);
          svgTxt(`${items.length} devices`, { x: p.x + 12, y: p.y + 44, 'font-size': 11.5, fill: 'var(--ink-2)' }, g);
          svgTxt(`${c.ready} ready, ${c.in_use} in use`, { x: p.x + 12, y: p.y + p.h - 18, 'font-size': 11, 'font-weight': 600, fill: 'var(--ink-2)' }, g);
          g.addEventListener('click', () => setWard(p.ward));
        });
        q('#m-zoom-ward-label').textContent = 'All wards';
        setVb(fullVb);
        return;
      }

      const layout = buildMobileWardLayout(ward);
      currentRooms = layout.rooms;
      fullVb = { x: 0, y: 0, w: 360, h: layout.viewH };

      const byRoom = {};
      s.equipment.filter(e => e.dept === ward).forEach(eq => {
        if (!byRoom[eq.room]) byRoom[eq.room] = [];
        byRoom[eq.room].push(eq);
      });
      Object.values(byRoom).forEach(arr => arr.sort((a, b) => statePriority(store.getEffectiveSemanticState(b)) - statePriority(store.getEffectiveSemanticState(a))));

      layout.aisles.forEach(a => svgEl('rect', { x: a.x, y: a.y, width: a.w, height: a.h, fill: 'var(--corridor)' }, svgNode));
      const roomG = svgEl('g', {}, svgNode);
      const doorG = svgEl('g', {}, svgNode);
      const tokenG = svgEl('g', {}, svgNode);

      layout.rooms.forEach(r => {
        const items = byRoom[r.room] || [];
        const hasFault = items.some(e => store.getEffectiveSemanticState(e) === 'fault');
        const hasDue = items.some(e => store.getEffectiveSemanticState(e) === 'due');

        if (r.kind === 'corridor-room') {
          if (items.length) drawMobileToken(tokenG, items[0], items.length - 1, r.x - 18, r.y + 60, 92);
          return;
        }
        const rect = svgEl('rect', {
          class: 'm-room-hit', x: r.x, y: r.y, width: r.w, height: r.h,
          fill: hasFault ? 'url(#m-hatch-fault)' : (r.kind === 'station' || r.kind === 'store' ? 'var(--panel)' : 'var(--room)'),
          stroke: 'var(--wall)', 'stroke-width': r.kind === 'holding' ? 2 : 2.75,
          'stroke-dasharray': r.kind === 'holding' ? '6 4' : null
        }, roomG);
        if (hasDue && !hasFault) {
          svgEl('rect', { x: r.x + 1.5, y: r.y + 1.5, width: 4, height: Math.max(8, r.h - 3), fill: 'var(--st-due)' }, roomG);
        }
        rect.addEventListener('click', () => {
          if (items.length) selectAsset(items[0].id, { openFull: true, recenter: true });
          else showToast(`${r.room}: no equipment assigned`);
        });
        drawMobileDoor(doorG, r);
        const labelX = r.isBed && r.headwall === 'right' ? r.x + r.w - 14 : r.x + 10;
        const anchor = r.isBed && r.headwall === 'right' ? 'end' : 'start';
        svgTxt(r.kind === 'holding' ? 'Location not set' : r.room, { x: labelX, y: r.y + 19, 'text-anchor': anchor, 'font-size': 11.8, 'font-weight': 700, fill: r.kind === 'holding' ? 'var(--ink-2)' : 'var(--ink)' }, roomG);
        if (r.showYou) {
          svgEl('circle', { cx: 180, cy: r.y + r.h - 14, r: 5, fill: 'var(--ink)' }, roomG);
          svgTxt('You', { x: 190, y: r.y + r.h - 10, 'font-size': 11.5, 'font-weight': 700, fill: 'var(--ink-2)' }, roomG);
        }
        if (items.length) {
          const sel = items.find(e => e.id === s.selectedAssetId) || items[0];
          let tx = r.x + 10;
          let ty = Math.max(r.y + 28, r.y + r.h - 33);
          let maxW = r.w - 20;
          if (r.kind === 'station' && r.w > 200) { tx = r.x + r.w - 116; ty = r.y + 16; maxW = 104; }
          drawMobileToken(tokenG, sel, items.length - 1, tx, ty, maxW);
        }
      });

      // Walking path along central aisle when Locate is active
      if (activeRouteTarget && activeRouteTarget.dept === ward) {
        const targetRoom = layout.rooms.find(rm => rm.room === activeRouteTarget.room);
        if (targetRoom) {
          const startX = 180;
          const startY = ward === 'ICU' ? 54 : 24;
          const midY = targetRoom.y + targetRoom.h * 0.52;
          const endX = targetRoom.x + targetRoom.w / 2;
          const d = `M${startX} ${startY} L${startX} ${midY} L${endX} ${midY}`;
          const rpG = svgEl('g', { id: 'm-layer-route', 'pointer-events': 'none' }, svgNode);
          svgEl('path', { d, fill: 'none', stroke: 'var(--route-halo)', 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, rpG);
          const p = svgEl('path', { d, fill: 'none', stroke: 'var(--route-ink)', 'stroke-width': 2.6, 'stroke-dasharray': '7 5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, rpG);
          svgEl('circle', { cx: endX, cy: midY, r: 4.5, fill: 'var(--ink)', stroke: 'var(--room)', 'stroke-width': 1.5 }, rpG);
          if (pendingRouteAnim) {
            pendingRouteAnim = false;
            animateWalkingPath(p);
          }
        }
      }

      q('#m-zoom-ward-label').textContent = ward;
      setVb(vb.w > 0 && Math.abs(vb.w - fullVb.w) >= 4 ? clampVb(vb) : fullVb);
    }

    function setSnap(next) {
      snap = next;
      sheetEl.dataset.snap = next;
      q('#m-sheet-half').hidden = next !== 'half';
      q('#m-sheet-full').hidden = next !== 'full';
      q('#m-sheet-handle').setAttribute('aria-expanded', String(next !== 'peek'));
      renderSheet();
    }

    function renderPeek() {
      const s = store.getState();
      const selected = s.selectedAssetId ? store.getDevice(s.selectedAssetId) : null;
      if (selected && selected.dept === ward) {
        const st = store.getEffectiveSemanticState(selected);
        q('#m-sheet-peek').innerHTML = `
          <div class="m-peek-top">
            <span class="m-peek-attn">
              ${statusBadgeHtml(st)}
              <span class="mono">${esc(selected.id)}</span>
            </span>
            <button type="button" class="m-peek-hint" id="m-peek-open-list">Show list</button>
          </div>
          <button type="button" class="m-peek-req" id="m-peek-sel-btn">
            <span class="m-peek-req-main">
              <span class="m-peek-req-title">${esc(selected.name)}</span>
              <span class="m-peek-req-meta">${esc(selected.room)}${selected.heldBy ? `, ${esc(selected.heldBy)}` : ''}</span>
            </span>
            <span class="m-peek-req-age">Details</span>
          </button>
        `;
        q('#m-peek-open-list').addEventListener('click', () => setSnap('half'));
        q('#m-peek-sel-btn').addEventListener('click', () => setSnap('full'));
        return;
      }

      const counts = store.getCounts();
      const pending = s.requests.filter(r => r.status === 'Pending');
      const oldest = pending[pending.length - 1] || null;
      q('#m-sheet-peek').innerHTML = `
        <div class="m-peek-top">
          <span class="m-peek-attn">${counts.attention} need attention</span>
          <button type="button" class="m-peek-hint" id="m-peek-open-list">Show list</button>
        </div>
        ${oldest ? `
          <button type="button" class="m-peek-req" id="m-peek-oldest-btn">
            <span class="m-peek-req-main">
              <span class="m-peek-req-title">${esc((store.getDevice(oldest.equipmentId) || {}).name || oldest.equipmentId)}</span>
              <span class="m-peek-req-meta"><span class="mono">${esc(oldest.equipmentId)}</span>, ${esc(oldest.requestedBy)}</span>
            </span>
            <span class="m-peek-req-age">${esc(oldest.createdAgo)}</span>
          </button>
        ` : `<div class="m-peek-empty">No pending requests. Tap a device to inspect it.</div>`}
      `;
      q('#m-peek-open-list').addEventListener('click', () => setSnap('half'));
      const ob = q('#m-peek-oldest-btn');
      if (ob && oldest) ob.addEventListener('click', () => selectAsset(oldest.equipmentId, { openFull: true, recenter: true }));
    }

    function renderHalf() {
      const s = store.getState();
      const items = (ward === 'ALL' ? [...s.equipment] : s.equipment.filter(e => e.dept === ward))
        .sort((a, b) => statePriority(store.getEffectiveSemanticState(b)) - statePriority(store.getEffectiveSemanticState(a)));
      q('#m-sheet-half').innerHTML = `
        <div class="m-sheet-head">
          <div>
            <h2 class="m-sheet-title">${esc(ward === 'ALL' ? 'All wards' : ward)}</h2>
            <div class="m-sheet-sub">${items.length} devices, sorted Fault, Due, In use, Ready</div>
          </div>
          <button type="button" class="m-text-action" id="m-half-collapse">Plan</button>
        </div>
        <div class="m-device-list">
          ${items.map(eq => {
            const st = store.getEffectiveSemanticState(eq);
            return `
              <button type="button" class="m-device-row${eq.id === s.selectedAssetId ? ' is-selected' : ''}" data-eq="${esc(eq.id)}">
                ${statusBadgeHtml(st)}
                <span class="m-device-info">
                  <span class="m-device-name" style="display:block">${esc(eq.name)}</span>
                  <span class="m-device-meta"><span class="mono">${esc(eq.id)}</span><span>${esc(eq.room)}</span></span>
                </span>
                <span class="m-device-right">${eq.status === 'In Use' ? esc(formatShortTimer(store.getElapsedSeconds(eq))) : esc(eq.lastSeenAt || 'Store')}</span>
              </button>
            `;
          }).join('')}
        </div>
      `;
      q('#m-half-collapse').addEventListener('click', () => setSnap('peek'));
      q('#m-sheet-half').querySelectorAll('.m-device-row').forEach(btn => {
        btn.addEventListener('click', () => selectAsset(btn.dataset.eq, { openFull: true, recenter: true }));
      });
    }

    function renderFull() {
      const s = store.getState();
      const eq = store.getDevice(s.selectedAssetId);
      if (!eq) {
        q('#m-sheet-full').innerHTML = `
          <div class="m-empty-state">
            <h2 class="m-empty-title">No device selected</h2>
            <p class="m-empty-text">Tap a token on the plan or open the ward list to inspect a device.</p>
            <button type="button" class="m-btn-primary" id="m-empty-list">Open ward list</button>
          </div>
        `;
        q('#m-empty-list').addEventListener('click', () => setSnap('half'));
        return;
      }
      const st = store.getEffectiveSemanticState(eq);
      const inUse = eq.status === 'In Use';
      const isMine = inUse && eq.heldBy === s.user.username;
      const canActHold = s.user.role === 'Manager' || isMine;
      const primaryBtn = !inUse
        ? `<button type="button" class="m-btn-primary" id="m-insp-checkout"${eq.condition === 'Out of Order' ? ' disabled' : ''}>Check out</button>`
        : (canActHold
            ? `<button type="button" class="m-btn-primary" id="m-insp-release">Release equipment</button>`
            : `<button type="button" class="m-btn-primary" id="m-insp-request"${eq.condition === 'Out of Order' ? ' disabled' : ''}>Request equipment</button>`);

      q('#m-sheet-full').innerHTML = `
        <div class="m-insp-nav">
          <button type="button" class="m-insp-back" id="m-insp-to-list"><svg width="18" height="18"><use href="#i-back"></use></svg><span>Ward list</span></button>
          <button type="button" class="m-text-action" id="m-insp-to-plan">Show on plan</button>
        </div>
        <div class="m-insp-head">
          <div style="min-width:0">
            <div class="m-insp-id">${esc(eq.id)}</div>
            <h2 class="m-insp-name">${esc(eq.name)}</h2>
            <div class="m-insp-dept">${esc(eq.dept)}, ${esc(eq.room)}</div>
          </div>
          ${statusBadgeHtml(st, 'm-status-badge-lg')}
        </div>
        <div class="m-insp-facts">
          <div><div class="m-fact-label">Condition</div><div class="m-fact-value">${esc(eq.condition)}</div></div>
          <div><div class="m-fact-label">Held by</div><div class="m-fact-value">${eq.heldBy ? esc(eq.heldBy) : 'Unassigned'}</div></div>
          <div><div class="m-fact-label">Room</div><div class="m-fact-value">${esc(eq.room)}</div></div>
          <div><div class="m-fact-label">Timer</div><div class="m-fact-value mono">${esc(formatLiveTimer(store.getElapsedSeconds(eq)))}</div></div>
        </div>
        <div class="m-insp-actions">
          ${primaryBtn}
          <button type="button" class="m-btn-secondary" id="m-insp-detail">Open full details</button>
        </div>
      `;
      q('#m-insp-to-list').addEventListener('click', () => setSnap('half'));
      q('#m-insp-to-plan').addEventListener('click', () => { setSnap('peek'); recenterOnRoom(eq.room); });
      q('#m-insp-detail').addEventListener('click', () => window.MEDI_APP.openDetail(eq.id));
      const co = q('#m-insp-checkout');
      if (co) co.addEventListener('click', () => window.MEDI_OVERLAYS.openRoomPicker(eq.id, { locateAfter: false, onConfirmed: d => selectAsset(d.id, { openFull: false, recenter: true }) }));
      const rel = q('#m-insp-release');
      if (rel) rel.addEventListener('click', () => {
        const res = store.releaseDevice(eq.id);
        if (!res.ok) showToast(res.error);
        else showToast(`Released ${eq.id}.`);
      });
      const rq = q('#m-insp-request');
      if (rq) rq.addEventListener('click', () => window.MEDI_OVERLAYS.openRequestModal(eq.id));
    }

    function renderSheet() {
      renderPeek();
      if (snap === 'half') renderHalf();
      if (snap === 'full') renderFull();
    }

    function setWard(next) {
      ward = next;
      store.setMobileWard(next);
      root.querySelectorAll('.m-chip').forEach(btn => {
        const active = btn.dataset.ward === next;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      vb = { ...fullVb };
      renderPlan();
      renderSheet();
    }

    function selectAsset(id, options = {}) {
      const eq = store.getDevice(id);
      if (!eq) return;
      store.setSelectedAsset(eq.id);
      if (options.drawRoute) {
        activeRouteTarget = { dept: eq.dept, room: eq.room };
        pendingRouteAnim = true;
      }
      if (ward !== eq.dept) setWard(eq.dept);
      else renderPlan();
      if (options.recenter !== false) recenterOnRoom(eq.room);
      if (options.openFull) setSnap('full');
      else setSnap('peek');
    }

    function applyLocate(loc) {
      if (!loc) return;
      if (loc.assetId) selectAsset(loc.assetId, { openFull: false, recenter: true, drawRoute: loc.drawRoute !== false });
      else if (loc.dept && loc.room) {
        activeRouteTarget = { dept: loc.dept, room: loc.room };
        pendingRouteAnim = true;
        if (ward !== loc.dept) setWard(loc.dept);
        else renderPlan();
        recenterOnRoom(loc.room);
        setSnap('peek');
      }
    }

    root.querySelectorAll('.m-chip').forEach(btn => btn.addEventListener('click', () => setWard(btn.dataset.ward)));
    q('#m-zoom-in').addEventListener('click', () => animateVb({ x: vb.x + vb.w * 0.12, y: vb.y + vb.h * 0.12, w: vb.w * 0.76, h: vb.h * 0.76 }, 160));
    q('#m-zoom-out').addEventListener('click', () => animateVb({ x: vb.x - vb.w * 0.15, y: vb.y - vb.h * 0.15, w: vb.w * 1.3, h: vb.h * 1.3 }, 160));
    q('#m-zoom-fit').addEventListener('click', () => animateVb(fullVb, 200));

    // Bottom sheet tap/drag handle
    const handleBtn = q('#m-sheet-handle');
    let dragStartY = null;
    handleBtn.addEventListener('pointerdown', e => { dragStartY = e.clientY; sheetEl.classList.add('is-dragging'); });
    handleBtn.addEventListener('pointerup', e => {
      if (dragStartY == null) return;
      const dy = e.clientY - dragStartY;
      dragStartY = null;
      sheetEl.classList.remove('is-dragging');
      if (Math.abs(dy) < 12) setSnap(snap === 'peek' ? 'half' : (snap === 'half' ? 'full' : 'peek'));
      else if (dy < -36) setSnap(snap === 'peek' ? 'half' : 'full');
      else if (dy > 36) setSnap(snap === 'full' ? 'half' : 'peek');
    });

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'data' || evt.type === 'role' || evt.type === 'reset') {
        renderPlan();
        renderSheet();
      }
    });

    window.MEDI_MAP_API = { applyLocate, refreshTheme: () => renderPlan() };

    renderPlan();
    renderSheet();
    if (opts.locate) {
      requestAnimationFrame(() => applyLocate(opts.locate));
    }

    return () => {
      if (animFrame) cancelAnimationFrame(animFrame);
      unsub();
      if (window.MEDI_MAP_API) window.MEDI_MAP_API = null;
    };
  }

  window.MEDI_VIEWS.map = function mountMap(root, opts = {}) {
    if (isNarrowScreen()) return mountMobileMap(root, opts);
    return mountDesktopMap(root, opts);
  };
})();
