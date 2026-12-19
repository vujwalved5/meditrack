(function () {
  if (window.__meditrackProtoLoaded) return;
  window.__meditrackProtoLoaded = true;

  const pathParts = window.location.pathname.replace(/\\/g, '/').split('/');
  const currentFile = pathParts.pop() || 'dashboard.html';
  const currentDesign = pathParts.pop() || 'design-a';
  const isEmbedded = new URLSearchParams(window.location.search).get('embed') === '1' || window.self !== window.top;

  const SCREENS = [
    { file: 'login.html', label: '1. Login' },
    { file: 'dashboard.html', label: '2. Dashboard (Desktop)' },
    { file: 'mobile.html', label: '3. Mobile (390px)' },
    { file: 'scanner.html', label: '4. QR Scanner' },
    { file: 'room-picker.html', label: '5. Room Picker' },
    { file: 'equipment-detail.html', label: '6. Equipment Detail' },
    { file: 'requests.html', label: '7. Request Queue' },
    { file: 'audit-log.html', label: '8. Audit Log' },
    { file: 'users.html', label: '9. Manage Users' },
    { file: 'ai-insights.html', label: '10. AI Insights' },
    { file: 'states.html', label: '11. System States' }
  ];

  const DESIGNS = [
    { id: 'design-a', name: 'A · Mission Control' },
    { id: 'design-b', name: 'B · Floor Plan' },
    { id: 'design-c', name: 'C · Status Board' }
  ];

  function go(file, params) {
    const url = new URL(file, window.location.href);
    if (isEmbedded && window.self !== window.top) {
      url.searchParams.set('embed', '1');
    }
    if (params) {
      Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
    }
    window.location.href = url.toString();
  }

  function showToast(msg, tone) {
    let existing = document.getElementById('mt-proto-toast');
    if (existing) existing.remove();
    const toast = document.createElement('div');
    toast.id = 'mt-proto-toast';
    const isErr = tone === 'error';
    const isDark = document.documentElement.classList.contains('dark') || currentDesign === 'design-a';
    toast.style.cssText = [
      'position:fixed',
      'bottom:22px',
      'right:22px',
      'z-index:2147483647',
      'padding:12px 18px',
      'border-radius:10px',
      'font-family:system-ui,-apple-system,sans-serif',
      'font-size:13px',
      'font-weight:600',
      'display:flex',
      'align-items:center',
      'gap:8px',
      'box-shadow:0 12px 30px rgba(0,0,0,0.28)',
      'transition:opacity 0.25s ease',
      isErr
        ? 'background:#991B1B;color:#FEF2F2;border:1px solid #EF4444'
        : isDark
          ? 'background:#0F172A;color:#F8FAFC;border:1px solid #22D3EE'
          : 'background:#0F172A;color:#FFFFFF;border:1px solid #10B981'
    ].join(';');
    toast.textContent = msg;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  // Show incoming toast if present in URL
  const incomingToast = new URLSearchParams(window.location.search).get('toast');
  if (incomingToast) {
    window.addEventListener('DOMContentLoaded', () => showToast(incomingToast));
  }

  // Notify parent hub frame of current screen
  if (window.parent && window.parent !== window) {
    try {
      window.parent.postMessage({ type: 'mt-screen-change', design: currentDesign, file: currentFile }, '*');
    } catch (_) {}
  }

  function getText(el) {
    return (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function hasIcon(el, iconName) {
    return Array.from(el.querySelectorAll('.material-symbols-outlined, .material-icons')).some(
      (i) => (i.textContent || '').trim() === iconName
    );
  }

  function matchRoute(el) {
    const txt = getText(el).toLowerCase();
    const aria = (el.getAttribute('aria-label') || '').toLowerCase();

    // 1. Login screen actions
    if (currentFile === 'login.html') {
      if (
        txt.includes('initialize session') ||
        txt.includes('sign in to floor map') ||
        txt.includes('sign in to board') ||
        txt.includes('sso') ||
        txt.includes('badge') ||
        txt.includes('pin login')
      ) {
        return () => go('dashboard.html', { toast: 'Signed in as Dr. Rao (Manager)' });
      }
      if (txt.includes('forgot') || txt.includes('reset key')) {
        return () => showToast('Password reset link sent to hospital email');
      }
    }

    // 2. Scanner screen actions
    if (currentFile === 'scanner.html') {
      if (txt.includes('mt-er-011')) {
        return () => go('equipment-detail.html');
      }
      if (
        txt.includes('lookup asset') ||
        txt.includes('find device') ||
        txt.includes('check asset') ||
        txt.includes('mt-icu-003') ||
        txt.includes('mt-mat-007') ||
        txt.includes('mt-gw-009')
      ) {
        return () => go('room-picker.html');
      }
      if (hasIcon(el, 'close') || txt === 'close' || txt === 'x' || aria.includes('close')) {
        return () => go('dashboard.html');
      }
    }

    // 3. Room picker screen actions
    if (currentFile === 'room-picker.html') {
      if (
        txt.includes('confirm checkout') ||
        txt.includes('confirm & place pin') ||
        txt.includes('check out to')
      ) {
        return () => go('dashboard.html', { toast: 'Checked out MT-ICU-003 to ICU, Bed 4' });
      }
      if (hasIcon(el, 'close') || hasIcon(el, 'arrow_back') || aria.includes('close')) {
        return () => go('scanner.html');
      }
      // Make room buttons update the primary CTA label
      if (/bed\s+\d|suite\s+[a-d]|isolation|delivery|bay\s+\d/i.test(txt)) {
        return () => {
          const cleanRoom = txt.replace(/radio_button_unchecked|check_circle|chevron_right/g, '').trim();
          const cta = Array.from(document.querySelectorAll('button')).find((b) =>
            /confirm checkout|confirm & place pin|check out to/i.test(getText(b))
          );
          if (cta) {
            if (currentDesign === 'design-a') cta.textContent = 'CONFIRM CHECKOUT → ' + cleanRoom.toUpperCase() + ' [Enter]';
            else if (currentDesign === 'design-b') cta.textContent = 'Confirm & Place Pin in ' + cleanRoom;
            else cta.textContent = 'Check Out to ' + cleanRoom;
          }
          showToast('Selected destination: ' + cleanRoom);
        };
      }
    }

    // 4. Universal Scan QR trigger
    if (
      txt.includes('scan qr') ||
      hasIcon(el, 'qr_code_scanner') ||
      (currentFile === 'mobile.html' && txt.includes('check out'))
    ) {
      if (txt.includes('check out')) return () => go('room-picker.html');
      return () => go('scanner.html');
    }

    // 5. Design B Map / List toggle
    if (currentDesign === 'design-b' && (currentFile === 'dashboard.html' || currentFile === 'mobile.html')) {
      if (txt === 'list view') {
        return () => toggleDesignBListView(true);
      }
      if (txt === 'map view') {
        return () => toggleDesignBListView(false);
      }
    }

    // 6. Primary Navigation Targets (links & nav buttons)
    if (txt === 'audit log' || txt === 'audit' || txt.includes('fact_check audit') || txt.includes('history audit log')) {
      return () => go('audit-log.html');
    }
    if (
      txt === 'manage users' ||
      txt === 'users' ||
      txt === 'users / directory' ||
      txt.includes('manage_accounts')
    ) {
      return () => go('users.html');
    }
    if (
      txt.includes('ai weekly report') ||
      txt.includes('ai insights') ||
      txt === 'insights' ||
      txt.includes('ai morning brief') ||
      (txt.startsWith('analytics') && !txt.includes('run weekly'))
    ) {
      return () => go('ai-insights.html');
    }
    if (
      txt.startsWith('requests') ||
      txt.startsWith('queue') ||
      txt.includes('inbox') ||
      txt.includes('pending requests') ||
      hasIcon(el, 'notifications') ||
      aria.includes('notification')
    ) {
      return () => go('requests.html');
    }
    if (
      txt === 'board' ||
      txt === 'map view' ||
      txt.includes('back to status board') ||
      txt.includes('all assets') ||
      txt === 'all units' ||
      txt === 'view on floor plan' ||
      txt === 'meditrack' ||
      txt === 'meditrack ops' ||
      txt === 'equipment'
    ) {
      return () => go('dashboard.html');
    }
    if (currentFile === 'mobile.html' && (txt === 'grid' || txt === 'map' || txt === 'board')) {
      return () => go('mobile.html');
    }

    // 7. Equipment Detail triggers
    if (
      txt.includes('view full history') ||
      txt === 'details' ||
      txt === 'update condition' ||
      txt === 'view asset' ||
      txt === 'locate on map'
    ) {
      return () => go('equipment-detail.html');
    }

    // 8. Request / States / Auth shortcuts
    if (txt === 'submit request' || txt === 'send request') {
      return () => go('requests.html', { toast: 'Equipment request added to queue' });
    }
    if (txt.includes('retry connection') || txt === 'reconnect' || txt === 'retry sync') {
      return () => go('dashboard.html', { toast: 'Realtime connection restored · 63 assets synced' });
    }
    if (txt.includes('dr. rao') || txt === 'priya' || txt === 'p priya') {
      return () => openQuickUserPopover(el);
    }
    if (txt === 'menu' || txt === 'more') {
      return () => openQuickUserPopover(el);
    }

    // 9. Local in-page interactive feedback
    if (txt.includes('export csv') || txt.includes('export pdf') || txt.includes('download report') || txt.includes('download png') || txt.includes('print qr')) {
      return () => showToast('Export prepared: MT-ICU-003 / MediTrack report');
    }
    if (txt.includes('save condition') || txt.includes('update condition') || txt.includes('save changes')) {
      return () => showToast('Equipment condition updated');
    }
    if (txt.includes('ping') || txt.includes('flag return') || txt.includes('dispatch')) {
      return () => showToast('Reminder sent to current equipment holder');
    }
    if (txt.includes('provision operator') || txt.includes('create user') || txt.includes('add team member')) {
      return () => showToast('New team member added to MediTrack directory');
    }
    if (txt.includes('run weekly analysis')) {
      return () => showToast('Weekly Deep Analysis cooldown active (5d 14h remaining)', 'error');
    }
    if (txt === 'release' || txt === 'release equipment') {
      return () => showToast('Equipment released to department storage');
    }
    if (txt.includes('approve')) {
      return () => {
        const card = el.closest('article, .action-card, [class*="rounded"]');
        if (card && currentFile === 'requests.html') {
          card.style.opacity = '0.45';
        }
        showToast('Request approved & equipment transfer logged');
      };
    }
    if (txt.includes('confirm reject')) {
      return () => {
        const card = el.closest('article, [class*="rounded"]');
        if (card) card.style.opacity = '0.45';
        showToast('Request rejected with reason logged');
      };
    }

    return null;
  }

  function openQuickUserPopover(anchor) {
    let pop = document.getElementById('mt-user-pop');
    if (pop) { pop.remove(); return; }
    pop = document.createElement('div');
    pop.id = 'mt-user-pop';
    const rect = anchor.getBoundingClientRect();
    const isDark = currentDesign === 'design-a';
    pop.style.cssText = [
      'position:fixed',
      `top:${Math.min(window.innerHeight - 230, rect.bottom + 8)}px`,
      `right:${Math.max(12, window.innerWidth - rect.right)}px`,
      'z-index:2147483646',
      'width:220px',
      'border-radius:10px',
      'padding:6px',
      'font-family:system-ui,-apple-system,sans-serif',
      'font-size:13px',
      'box-shadow:0 16px 36px rgba(0,0,0,0.28)',
      isDark
        ? 'background:#0F1622;color:#F1F5F9;border:1px solid #1E2D42'
        : 'background:#FFFFFF;color:#0F172A;border:1px solid #CBD5E1'
    ].join(';');

    const items = [
      ['Dashboard (Desktop)', 'dashboard.html'],
      ['Mobile View (390px)', 'mobile.html'],
      ['AI Insights & Weekly', 'ai-insights.html'],
      ['Manage Users', 'users.html'],
      ['System States (Error/Offline)', 'states.html'],
      ['Sign Out → Login', 'login.html']
    ];
    items.forEach(([label, dest]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.style.cssText = 'display:block;width:100%;text-align:left;padding:9px 10px;border-radius:6px;background:transparent;border:none;color:inherit;cursor:pointer;font-size:12px;font-weight:500;';
      b.onmouseenter = () => (b.style.background = isDark ? '#162030' : '#F1F5F9');
      b.onmouseleave = () => (b.style.background = 'transparent');
      b.onclick = () => { pop.remove(); go(dest); };
      pop.appendChild(b);
    });
    document.body.appendChild(pop);
    setTimeout(() => {
      document.addEventListener('click', function onDocClick(ev) {
        if (!pop.contains(ev.target) && !anchor.contains(ev.target)) {
          pop.remove();
          document.removeEventListener('click', onDocClick);
        }
      });
    }, 10);
  }

  function toggleDesignBListView(showList) {
    let overlay = document.getElementById('mt-designb-listview');
    if (!showList) {
      if (overlay) overlay.remove();
      return;
    }
    if (overlay) return;
    const mainEl = document.querySelector('main') || document.body;
    overlay = document.createElement('div');
    overlay.id = 'mt-designb-listview';
    overlay.style.cssText = 'position:fixed;inset:64px 0 0 0;z-index:40;background:#F4F7F9;overflow:auto;padding:24px;font-family:Inter,system-ui,sans-serif;';
    overlay.innerHTML = `
      <div style="max-width:1280px;margin:0 auto;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:8px;overflow:hidden;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:1px solid #CBD5E1;">
          <div>
            <h2 style="margin:0;font-size:18px;font-weight:700;color:#0F172A;">Equipment Directory — List View (63 Assets)</h2>
            <p style="margin:4px 0 0;font-size:13px;color:#475569;">Secondary table view paired with the Spatial Floor Plan</p>
          </div>
          <button id="mt-back-to-map" style="height:44px;padding:0 16px;border-radius:8px;background:#0F766E;color:#fff;font-weight:600;font-size:13px;border:none;cursor:pointer;">Back to Floor Plan</button>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:13px;text-align:left;">
          <thead style="background:#F8FAFC;color:#475569;border-bottom:1px solid #CBD5E1;">
            <tr>
              <th style="padding:12px 16px;">Asset ID</th>
              <th style="padding:12px 16px;">Device</th>
              <th style="padding:12px 16px;">Wing / Room</th>
              <th style="padding:12px 16px;">Status</th>
              <th style="padding:12px 16px;">Holder / Timer</th>
              <th style="padding:12px 16px;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${[
              ['MT-ICU-003', 'Ventilator B', 'ICU Wing · Bed 4', 'In Use', 'Nurse Priya · 04h 18m', '#DBEAFE', '#1D4ED8'],
              ['MT-ER-011', 'Defibrillator A', 'Emergency Bay · Trauma 1', 'Out of Order', 'Biomed Ticket #892', '#FEE2E2', '#DC2626'],
              ['MT-RAD-002', 'Portable Monitor D', 'Radiology · MRI Bay 1', 'Overdue 18h+', 'Tech Arjun · 18h 40m', '#FEF3C7', '#B45309'],
              ['MT-ICU-001', 'Ventilator A', 'ICU Wing · Bed 1', 'Available', 'Ready · Usable', '#CCFBF1', '#0F766E'],
              ['MT-MAT-007', 'Infusion Pump C', 'Maternity · Suite B', 'Available', 'Ready · Usable', '#CCFBF1', '#0F766E'],
              ['MT-GW-009', 'Wheelchair E', 'General Ward · Bay 2', 'Available', 'Ready · Usable', '#CCFBF1', '#0F766E']
            ].map(([id, name, loc, status, meta, bg, fg]) => `
              <tr style="border-bottom:1px solid #E2E8F0;cursor:pointer;" class="mt-list-row">
                <td style="padding:14px 16px;font-family:monospace;font-weight:600;color:#0F172A;">${id}</td>
                <td style="padding:14px 16px;font-weight:600;color:#0F172A;">${name}</td>
                <td style="padding:14px 16px;color:#475569;">${loc}</td>
                <td style="padding:14px 16px;"><span style="background:${bg};color:${fg};padding:4px 10px;border-radius:999px;font-weight:600;font-size:12px;">${status}</span></td>
                <td style="padding:14px 16px;color:#475569;">${meta}</td>
                <td style="padding:14px 16px;"><button style="height:36px;padding:0 12px;border-radius:6px;border:1px solid #CBD5E1;background:#fff;font-weight:600;cursor:pointer;">Inspect</button></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.querySelector('#mt-back-to-map').onclick = () => overlay.remove();
    overlay.querySelectorAll('.mt-list-row').forEach((r) => {
      r.onclick = () => go('equipment-detail.html');
    });
  }

  function wireInteractions() {
    // Wire forms (especially Login)
    document.querySelectorAll('form').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (currentFile === 'login.html') go('dashboard.html', { toast: 'Signed in as Dr. Rao (Manager)' });
        else if (currentFile === 'users.html') showToast('New operator added to directory');
        else showToast('Changes saved');
      });
    });

    // Global delegated click routing on buttons & links
    document.addEventListener('click', (e) => {
      const target = e.target.closest('a, button');
      if (target) {
        if (target.closest('#mt-proto-bar') || target.closest('#mt-user-pop')) return;
        const action = matchRoute(target);
        if (action) {
          e.preventDefault();
          e.stopPropagation();
          action();
          return;
        }
        // Theme toggle fallback
        if (
          hasIcon(target, 'dark_mode') ||
          hasIcon(target, 'light_mode') ||
          (target.getAttribute('aria-label') || '').toLowerCase().includes('theme')
        ) {
          document.documentElement.classList.toggle('dark');
          showToast('Theme toggled');
          return;
        }
      }

      // Make equipment tiles / cards / floor-plan pins on dashboard clickable to open Equipment Detail
      if (currentFile === 'dashboard.html' || currentFile === 'mobile.html') {
        const tile = e.target.closest('.equipment-tile, article');
        if (tile && !e.target.closest('button, a')) {
          go('equipment-detail.html');
          return;
        }
        // Design B floor plan bed/bay boxes
        const bayText = (e.target.innerText || '').trim();
        if (
          currentDesign === 'design-b' &&
          /MT-(ICU|ER|OR|MAT|GEN|RAD)-\d+/i.test(bayText) &&
          !e.target.closest('header, nav, button, a')
        ) {
          const pinCard = e.target.closest('[class*="border"], [class*="rounded"]');
          if (pinCard && pinCard.innerText.length < 160) {
            go('equipment-detail.html');
          }
        }
      }
    }, true);

    // Keyboard shortcuts (Escape on modal screens, S for Scan QR)
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'Escape' && (currentFile === 'scanner.html' || currentFile === 'room-picker.html')) {
        go('dashboard.html');
      }
      if (e.key.toLowerCase() === 's' && currentFile === 'dashboard.html') {
        go('scanner.html');
      }
    });
  }

  function injectFloatingPrototypeBar() {
    if (isEmbedded) return;
    const bar = document.createElement('div');
    bar.id = 'mt-proto-bar';
    bar.style.cssText = [
      'position:fixed',
      'bottom:14px',
      'left:14px',
      'z-index:2147483645',
      'display:flex',
      'align-items:center',
      'gap:6px',
      'padding:6px 10px',
      'border-radius:999px',
      'background:rgba(15,23,42,0.94)',
      'color:#F8FAFC',
      'border:1px solid rgba(148,163,184,0.35)',
      'box-shadow:0 10px 30px rgba(0,0,0,0.35)',
      'font-family:system-ui,-apple-system,sans-serif',
      'font-size:12px',
      'backdrop-filter:blur(8px)'
    ].join(';');

    const hubLink = document.createElement('a');
    hubLink.href = '../index.html#' + currentDesign + '/' + currentFile.replace('.html', '');
    hubLink.textContent = '⊞ Preview Hub';
    hubLink.style.cssText = 'color:#38BDF8;text-decoration:none;font-weight:700;padding:4px 8px;border-radius:999px;background:rgba(56,189,248,0.14);';

    const designSel = document.createElement('select');
    designSel.style.cssText = 'background:#1E293B;color:#F8FAFC;border:1px solid #334155;border-radius:999px;padding:4px 8px;font-size:12px;cursor:pointer;';
    DESIGNS.forEach((d) => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.name;
      if (d.id === currentDesign) opt.selected = true;
      designSel.appendChild(opt);
    });
    designSel.onchange = () => {
      window.location.href = '../' + designSel.value + '/' + currentFile;
    };

    const screenSel = document.createElement('select');
    screenSel.style.cssText = 'background:#1E293B;color:#F8FAFC;border:1px solid #334155;border-radius:999px;padding:4px 8px;font-size:12px;cursor:pointer;';
    SCREENS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.file;
      opt.textContent = s.label;
      if (s.file === currentFile) opt.selected = true;
      screenSel.appendChild(opt);
    });
    screenSel.onchange = () => go(screenSel.value);

    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.textContent = '×';
    hideBtn.title = 'Minimize prototype bar';
    hideBtn.style.cssText = 'background:transparent;border:none;color:#94A3B8;cursor:pointer;font-size:15px;padding:0 4px;line-height:1;';
    hideBtn.onclick = () => {
      bar.style.display = 'none';
    };

    bar.append(hubLink, designSel, screenSel, hideBtn);
    document.body.appendChild(bar);
  }

  window.addEventListener('DOMContentLoaded', () => {
    wireInteractions();
    injectFloatingPrototypeBar();
  });
})();
