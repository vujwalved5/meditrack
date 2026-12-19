/* ============================================================
   MediTrack — Shared Shell, Hash Router & Navigation Controller
   Builds header once, never redraws it across routes.
   Slides nav underline (180ms), View Transitions API (150ms),
   Demo tools group (role switcher + States), Reset sample data,
   Sign out, and automatic narrow-screen phone dock.
   ============================================================ */

(function () {
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, setCountText, showToast, prefersReducedMotion } = ui;

  const NAV_ITEMS = [
    { id: 'map', label: 'Floor Map', href: '#/map', countKey: null },
    { id: 'equipment', label: 'Equipment', href: '#/equipment', countKey: 'total' },
    { id: 'requests', label: 'Requests', href: '#/requests', countKey: 'pendingRequests' },
    { id: 'audit-log', label: 'Audit Log', href: '#/audit-log', guard: () => store.canViewAudit() },
    { id: 'users', label: 'Users', href: '#/users', guard: () => store.canViewUsers() },
    { id: 'insights', label: 'AI Insights', href: '#/insights', guard: () => store.canViewInsights() }
  ];

  let currentView = null; // { name, params, unmount? }
  let pendingLocate = null; // { assetId, dept, room, drawRoute }
  let viewRoot = null;
  let headerEl = null;
  let dockEl = null;
  let navEl = null;
  let underlineEl = null;
  let liveDotEl = null;
  let lastRouteName = null;
  let wasNarrow = ui.isNarrowScreen();
  let themeTimer = null;

  function parseHash() {
    const raw = window.location.hash || '';
    const cleaned = raw.replace(/^#\/?/, '').split('?')[0].trim();
    if (!cleaned) return { name: 'map', id: null };
    const parts = cleaned.split('/').filter(Boolean);
    const head = parts[0].toLowerCase();
    if (head === 'login') return { name: 'login', id: null };
    if (head === 'map' || head === 'floor-map') return { name: 'map', id: null };
    if (head === 'equipment' && parts[1]) return { name: 'equipment-detail', id: decodeURIComponent(parts[1]) };
    if (head === 'equipment') return { name: 'equipment', id: null };
    if (head === 'requests' && parts[1]) return { name: 'requests', id: decodeURIComponent(parts[1]) };
    if (head === 'requests') return { name: 'requests', id: null };
    if (head === 'audit-log' || head === 'audit') return { name: 'audit-log', id: null };
    if (head === 'users') return { name: 'users', id: null };
    if (head === 'insights' || head === 'ai-insights') return { name: 'insights', id: null };
    if (head === 'states') return { name: 'states', id: null };
    return { name: 'map', id: null };
  }

  function navTabForRoute(routeName) {
    if (routeName === 'equipment-detail') return 'equipment';
    if (routeName === 'states') return null;
    return routeName;
  }

  function updateUnderline(instant = false) {
    if (!navEl || !underlineEl || !currentView) return;
    const activeTab = navTabForRoute(currentView.name);
    const activeLink = activeTab
      ? navEl.querySelector(`.nav-item[data-nav-id="${activeTab}"]:not([hidden])`)
      : null;

    if (!activeLink || headerEl.hidden || navEl.offsetParent === null) {
      underlineEl.classList.add('is-hidden');
      return;
    }

    const navRect = navEl.getBoundingClientRect();
    const linkRect = activeLink.getBoundingClientRect();
    const x = linkRect.left - navRect.left;
    const w = linkRect.width;

    if (instant || prefersReducedMotion()) {
      underlineEl.classList.add('no-anim');
      underlineEl.style.transform = `translateX(${x.toFixed(1)}px) scaleX(${(w / 100).toFixed(4)})`;
      underlineEl.classList.remove('is-hidden');
      void underlineEl.offsetWidth;
      underlineEl.classList.remove('no-anim');
    } else {
      underlineEl.classList.remove('is-hidden');
      underlineEl.style.transform = `translateX(${x.toFixed(1)}px) scaleX(${(w / 100).toFixed(4)})`;
    }
  }

  function syncShell(event = {}) {
    const s = store.getState();
    const counts = store.getCounts();

    // Theme attribute + smooth 200ms surface transition only on explicit toggle
    if (event.type === 'theme' && !prefersReducedMotion()) {
      document.documentElement.classList.add('theme-transitioning');
      clearTimeout(themeTimer);
      themeTimer = setTimeout(() => {
        document.documentElement.classList.remove('theme-transitioning');
      }, 230);
    }
    document.documentElement.setAttribute('data-theme', s.theme);

    const themeIconUse = document.querySelector('#theme-icon use');
    if (themeIconUse) themeIconUse.setAttribute('href', s.theme === 'dark' ? '#i-sun' : '#i-moon');
    const themeBtn = document.getElementById('btn-theme');
    if (themeBtn) {
      themeBtn.setAttribute('aria-label', s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
    }

    // Header & dock visibility
    const showChrome = s.authenticated && (!currentView || currentView.name !== 'login');
    headerEl.hidden = !showChrome;
    if (dockEl) dockEl.hidden = !showChrome;

    // Connection pill + slim banner
    const connPill = document.getElementById('header-conn-pill');
    const connLabel = document.getElementById('header-conn-label');
    const banner = document.getElementById('app-net-banner');
    const bannerIcon = document.querySelector('#app-net-icon use');
    const bannerText = document.getElementById('app-net-text');

    if (connPill && connLabel) {
      connPill.classList.toggle('is-offline', s.connState === 'offline');
      connPill.classList.toggle('is-reconnecting', s.connState === 'reconnecting');
      connLabel.textContent = s.connState === 'offline' ? 'Offline' : (s.connState === 'reconnecting' ? 'Reconnecting' : 'Live');
    }
    if (banner) {
      if (!showChrome || s.connState === 'live') {
        banner.hidden = true;
      } else {
        banner.hidden = false;
        if (s.connState === 'offline') {
          if (bannerIcon) bannerIcon.setAttribute('href', '#i-wifi-off');
          if (bannerText) bannerText.textContent = "You're offline. Showing session data. Check-outs, releases, condition changes, requests, and approvals queue locally.";
        } else {
          if (bannerIcon) bannerIcon.setAttribute('href', '#i-refresh');
          if (bannerText) bannerText.textContent = 'Reconnecting. Syncing session changes.';
        }
      }
    }

    // Live dot single pulse per data update
    if (event.dataPulse && liveDotEl && !prefersReducedMotion()) {
      liveDotEl.classList.remove('is-pulsing');
      void liveDotEl.offsetWidth;
      liveDotEl.classList.add('is-pulsing');
    }

    // User button
    const initialsEl = document.getElementById('header-user-initials');
    const nameEl = document.getElementById('header-user-name');
    const userBtn = document.getElementById('btn-user');
    if (initialsEl) initialsEl.textContent = s.user.initials;
    if (nameEl) nameEl.textContent = s.user.name;
    if (userBtn) userBtn.setAttribute('aria-label', `Signed in as ${s.user.name}, ${s.user.role}. Open menu`);

    // Role-gated nav visibility & active class
    const activeTab = currentView ? navTabForRoute(currentView.name) : null;
    for (const item of NAV_ITEMS) {
      const link = navEl.querySelector(`.nav-item[data-nav-id="${item.id}"]`);
      if (!link) continue;
      const visible = item.guard ? item.guard() : true;
      link.hidden = !visible;
      const isActive = activeTab === item.id;
      link.classList.toggle('active', isActive);
      if (isActive) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }

    // Counts (single source of truth!)
    setCountText(document.getElementById('nav-eq-count'), counts.total);
    setCountText(document.getElementById('nav-req-count'), counts.pendingRequests);

    const bellBadge = document.getElementById('bell-count');
    const bellBtn = document.getElementById('btn-bell');
    const unreadCount = store.getUnreadNotificationCount();
    if (bellBadge) {
      setCountText(bellBadge, unreadCount);
      bellBadge.style.display = unreadCount > 0 ? '' : 'none';
    }
    if (bellBtn) {
      bellBtn.setAttribute('aria-label', unreadCount === 1 ? 'Notifications, 1 unread' : `Notifications, ${unreadCount} unread`);
    }
    const bellBackdrop = document.getElementById('bell-popover');
    if (bellBackdrop && !bellBackdrop.hidden) {
      renderBellPopover();
    }

    const dockReqBadge = document.getElementById('m-dock-req-count');
    if (dockReqBadge) {
      setCountText(dockReqBadge, counts.pendingRequests);
      dockReqBadge.style.display = counts.pendingRequests ? '' : 'none';
    }

    // Mobile dock active state
    if (dockEl) {
      dockEl.querySelectorAll('.m-dock-btn[data-dock]').forEach(btn => {
        const d = btn.dataset.dock;
        const isActive =
          (d === 'map' && activeTab === 'map') ||
          (d === 'equipment' && activeTab === 'equipment') ||
          (d === 'requests' && activeTab === 'requests') ||
          (d === 'more' && (activeTab === 'audit-log' || activeTab === 'users' || activeTab === 'insights' || currentView?.name === 'states'));
        btn.classList.toggle('active', isActive);
        if (isActive) btn.setAttribute('aria-current', 'page');
        else btn.removeAttribute('aria-current');
      });
    }

    // Re-position underline (instant if role changed visibility or first mount)
    updateUnderline(event.type === 'role' || event.type === 'auth' || !lastRouteName);
  }

  function renderCurrentRoute(route, opts = {}) {
    const s = store.getState();

    // Enforce authentication gate: unauthenticated -> Login
    if (!s.authenticated && route.name !== 'login') {
      route = { name: 'login', id: null };
      if (window.location.hash !== '#/login') {
        history.replaceState(null, '', '#/login');
      }
    }
    if (s.authenticated && route.name === 'login') {
      route = { name: 'map', id: null };
      if (window.location.hash !== '#/map') {
        history.replaceState(null, '', '#/map');
      }
    }

    const mountFn = () => {
      if (currentView && typeof currentView.unmount === 'function') {
        currentView.unmount();
      }
      currentView = { name: route.name, id: route.id, unmount: null };

      viewRoot.classList.toggle('is-map', route.name === 'map');
      viewRoot.classList.toggle('is-login', route.name === 'login');
      viewRoot.scrollTop = 0;

      // Sync header shell state BEFORE view renders
      syncShell({ type: 'route' });

      const views = window.MEDI_VIEWS || {};
      let cleanup = null;

      if (route.name === 'login') {
        cleanup = views.login(viewRoot);
      } else if (route.name === 'map') {
        const loc = pendingLocate;
        pendingLocate = null;
        cleanup = views.map(viewRoot, { locate: loc, showLoadingFade: lastRouteName === 'login' });
      } else if (route.name === 'equipment') {
        cleanup = views.equipment(viewRoot);
      } else if (route.name === 'equipment-detail') {
        cleanup = views.equipmentDetail(viewRoot, { assetId: route.id });
      } else if (route.name === 'requests') {
        cleanup = views.requests(viewRoot, { requestId: route.id });
      } else if (route.name === 'audit-log') {
        cleanup = views.auditLog(viewRoot);
      } else if (route.name === 'users') {
        cleanup = views.users(viewRoot);
      } else if (route.name === 'insights') {
        cleanup = views.insights(viewRoot);
      } else if (route.name === 'states') {
        cleanup = views.states(viewRoot);
      } else {
        cleanup = views.map(viewRoot, {});
      }

      if (typeof cleanup === 'function') currentView.unmount = cleanup;
      const shouldInstantUnderline = lastRouteName == null || lastRouteName === 'login' || route.name === 'login';
      lastRouteName = route.name;

      requestAnimationFrame(() => updateUnderline(shouldInstantUnderline));
    };

    const isRequestsSelectionSwitch = currentView
      && currentView.name === 'requests'
      && route.name === 'requests'
      && !opts.force
      && window.MEDI_REQUESTS_API;
    if (isRequestsSelectionSwitch) {
      currentView.id = route.id;
      window.MEDI_REQUESTS_API.selectById(route.id);
      return;
    }

    const isSameView = currentView && currentView.name === route.name && currentView.id === route.id && !opts.force;
    if (isSameView) {
      if (route.name === 'map' && pendingLocate && window.MEDI_MAP_API) {
        const loc = pendingLocate;
        pendingLocate = null;
        window.MEDI_MAP_API.applyLocate(loc);
      }
      return;
    }

    const canTransition = typeof document.startViewTransition === 'function'
      && !prefersReducedMotion()
      && lastRouteName != null
      && lastRouteName !== 'login'
      && route.name !== 'login'
      && !opts.instant;

    if (canTransition) {
      document.startViewTransition(() => {
        mountFn();
      });
    } else {
      mountFn();
    }
  }

  function navigate(hashOrPath, opts = {}) {
    closeAllPopovers();
    const targetHash = hashOrPath.startsWith('#') ? hashOrPath : `#${hashOrPath.startsWith('/') ? '' : '/'}${hashOrPath}`;
    if (window.location.hash === targetHash) {
      renderCurrentRoute(parseHash(), opts);
    } else {
      if (opts.replace) {
        history.replaceState(null, '', targetHash);
        renderCurrentRoute(parseHash(), opts);
      } else {
        window.location.hash = targetHash;
      }
    }
  }

  function locate(assetId) {
    closeAllPopovers();
    if (!assetId) return;
    store.setSelectedAsset(assetId);
    pendingLocate = { assetId, drawRoute: true };
    if (currentView && currentView.name === 'map' && window.MEDI_MAP_API) {
      const loc = pendingLocate;
      pendingLocate = null;
      window.MEDI_MAP_API.applyLocate(loc);
    } else {
      navigate('#/map');
    }
  }

  function locateRoom(dept, room) {
    closeAllPopovers();
    if (!dept || !room) return;
    store.setSelectedRoom({ dept, room });
    pendingLocate = { dept, room, drawRoute: true };
    if (currentView && currentView.name === 'map' && window.MEDI_MAP_API) {
      const loc = pendingLocate;
      pendingLocate = null;
      window.MEDI_MAP_API.applyLocate(loc);
    } else {
      navigate('#/map');
    }
  }

  function syncRequestUrl(reqId, opts = {}) {
    const parsed = parseHash();
    if (parsed.name === 'requests' && (parsed.id || null) === (reqId || null)) {
      if (currentView && currentView.name === 'requests') currentView.id = reqId || null;
      return;
    }
    const targetHash = reqId ? `#/requests/${encodeURIComponent(reqId)}` : '#/requests';
    if (currentView && currentView.name === 'requests') {
      currentView.id = reqId || null;
    }
    if (opts.replace !== false) {
      history.replaceState(null, '', targetHash);
    } else {
      window.location.hash = targetHash;
    }
  }

  function openDetail(assetId) {
    closeAllPopovers();
    if (!assetId) return;
    store.setSelectedAsset(assetId);
    navigate(`#/equipment/${encodeURIComponent(assetId)}`);
  }

  // ============================================================
  // POPOVERS: User Menu (with Demo tools), Bell, Mobile More
  // ============================================================
  function renderUserMenu() {
    const s = store.getState();
    const panel = document.getElementById('user-popover-panel');
    if (!panel) return;
    const roles = ['Manager', 'Senior Doctor', 'Staff'];

    panel.innerHTML = `
      <div class="um-head">
        <div>
          <div class="um-name">${esc(s.user.name)}</div>
          <div class="um-sub">${esc(s.user.username)}, ${esc(s.user.dept)}</div>
        </div>
        <span class="um-role-tag">${esc(s.user.role)}</span>
      </div>

      <div class="um-section">
        <button type="button" class="um-item" id="um-theme-btn">
          <svg width="18" height="18"><use href="${s.theme === 'dark' ? '#i-sun' : '#i-moon'}"></use></svg>
          <span>${s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}</span>
        </button>
        ${ui.isNarrowScreen() ? `
          <button type="button" class="um-item" id="um-search-btn">
            <svg width="18" height="18"><use href="#i-search"></use></svg>
            <span>Search assets and rooms</span>
          </button>
        ` : ''}
      </div>

      <div class="um-section">
        <div class="um-group-head">
          <span class="um-group-label">Demo tools</span>
          <span class="um-demo-tag">Demo</span>
        </div>
        <div class="um-role-grid" role="radiogroup" aria-label="Switch demo role">
          ${roles.map(r => `
            <button type="button" class="um-role-btn${s.user.role === r ? ' is-active' : ''}" data-demo-role="${esc(r)}" role="radio" aria-checked="${s.user.role === r}">
              <span>${esc(r)}</span>
              ${s.user.role === r ? '<svg width="15" height="15"><use href="#i-check"></use></svg>' : ''}
            </button>
          `).join('')}
        </div>
        <button type="button" class="um-item" id="um-states-btn" style="margin-top:4px">
          <svg width="18" height="18"><use href="#i-alert"></use></svg>
          <span>States page</span>
          <span class="um-item-meta">Reference</span>
        </button>
      </div>

      <div class="um-section">
        <button type="button" class="um-item" id="um-reset-btn">
          <svg width="18" height="18"><use href="#i-rotate"></use></svg>
          <span>Reset sample data</span>
        </button>
        <button type="button" class="um-item" id="um-signout-btn">
          <svg width="18" height="18"><use href="#i-logout"></use></svg>
          <span>Sign out</span>
        </button>
      </div>
    `;

    panel.querySelector('#um-theme-btn').addEventListener('click', () => {
      store.toggleTheme();
      renderUserMenu();
    });

    const searchBtn = panel.querySelector('#um-search-btn');
    if (searchBtn) {
      searchBtn.addEventListener('click', () => {
        closeAllPopovers();
        window.MEDI_OVERLAYS.openLocate();
      });
    }

    panel.querySelectorAll('[data-demo-role]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextRole = btn.dataset.demoRole;
        store.switchRole(nextRole);
        closeAllPopovers();
        showToast(`Switched to ${store.getState().user.name} (${nextRole}).`);
      });
    });

    panel.querySelector('#um-states-btn').addEventListener('click', () => {
      closeAllPopovers();
      navigate('#/states');
    });

    panel.querySelector('#um-reset-btn').addEventListener('click', () => {
      store.resetSampleData();
      closeAllPopovers();
      showToast('Sample data reset.');
    });

    panel.querySelector('#um-signout-btn').addEventListener('click', () => {
      closeAllPopovers();
      store.logout();
      navigate('#/login', { replace: true });
    });
  }

  function openUserMenu() {
    const el = document.getElementById('user-popover');
    if (!el.hidden) { closeAllPopovers(); return; }
    closeAllPopovers();
    renderUserMenu();
    el.hidden = false;
    document.getElementById('btn-user').setAttribute('aria-expanded', 'true');
  }

  function renderBellPopover() {
    const panel = document.getElementById('bell-popover-panel');
    if (!panel) return;
    const items = store.getNotifications();
    const unread = items.filter(n => !n.read);
    const read = items.filter(n => n.read);

    function notifRowHtml(n) {
      return `
        <div class="bp-notif-item${n.read ? ' is-read' : ''}" data-notif-row="${esc(n.id)}">
          <button type="button" class="bp-notif-main" data-notif-open="${esc(n.id)}">
            <span class="bp-notif-glyph">${ui.statusGlyphHtml(n.statusShape, 15, false)}</span>
            <span class="bp-notif-copy">
              <span class="bp-notif-text">${esc(n.text)}</span>
              <span class="bp-notif-time">${esc(n.relTime)}</span>
            </span>
          </button>
          <button type="button" class="bp-notif-action" data-notif-act="${esc(n.id)}">${esc(n.actionLabel)}</button>
        </div>
      `;
    }

    let bodyHtml = '';
    if (!items.length) {
      bodyHtml = `<div class="bp-empty">You're all caught up. New requests and faults appear here.</div>`;
    } else {
      if (unread.length) {
        bodyHtml += `<div class="bp-group-label">New</div>${unread.map(notifRowHtml).join('')}`;
      }
      if (read.length) {
        bodyHtml += `<div class="bp-group-label">Earlier</div>${read.map(notifRowHtml).join('')}`;
      }
    }

    panel.innerHTML = `
      <div class="bp-sheet-grab" aria-hidden="true"><span></span></div>
      <div class="um-head bp-head">
        <div style="min-width:0">
          <div class="um-name">Notifications</div>
          <div class="um-sub">${unread.length === 1 ? '1 unread' : `${unread.length} unread`}</div>
        </div>
        <div class="bp-head-actions">
          ${unread.length ? `<button type="button" class="bp-mark-read" id="bp-mark-all">Mark all as read</button>` : ''}
          <button type="button" class="icon-btn bp-close-mobile" id="bp-close-btn" aria-label="Close notifications">
            <svg width="18" height="18"><use href="#i-close"></use></svg>
          </button>
        </div>
      </div>
      <div class="bp-scroll">${bodyHtml}</div>
    `;

    const handleItem = id => {
      const n = items.find(x => x.id === id);
      if (!n) return;
      store.markNotificationRead(n.id);
      closeAllPopovers();
      if (n.action.type === 'request') {
        navigate(`#/requests/${encodeURIComponent(n.action.requestId)}`);
      } else if (n.action.type === 'locate') {
        locate(n.action.equipmentId);
      } else if (n.action.type === 'detail') {
        openDetail(n.action.equipmentId);
      } else if (n.action.type === 'route') {
        navigate(n.action.route);
      }
    };

    const markAllBtn = panel.querySelector('#bp-mark-all');
    if (markAllBtn) {
      markAllBtn.addEventListener('click', e => {
        e.stopPropagation();
        store.markAllNotificationsRead();
        renderBellPopover();
      });
    }
    const closeBtn = panel.querySelector('#bp-close-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => closeAllPopovers({ returnFocusTo: document.getElementById('btn-bell') }));
    }
    panel.querySelectorAll('[data-notif-open]').forEach(btn => {
      btn.addEventListener('click', () => handleItem(btn.dataset.notifOpen));
    });
    panel.querySelectorAll('[data-notif-act]').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        handleItem(btn.dataset.notifAct);
      });
    });
  }

  let popoverCloseTimer = null;
  function closeAllPopovers(opts = {}) {
    const bellBackdrop = document.getElementById('bell-popover');
    const wasBellOpen = bellBackdrop && !bellBackdrop.hidden;

    ['user-popover', 'more-sheet'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.hidden = true;
    });
    if (bellBackdrop) {
      if (wasBellOpen && !prefersReducedMotion() && !opts.immediate) {
        bellBackdrop.classList.add('is-closing');
        clearTimeout(popoverCloseTimer);
        popoverCloseTimer = setTimeout(() => {
          bellBackdrop.hidden = true;
          bellBackdrop.classList.remove('is-closing');
        }, 160);
      } else {
        bellBackdrop.hidden = true;
        bellBackdrop.classList.remove('is-closing');
      }
    }
    const btnUser = document.getElementById('btn-user');
    if (btnUser) btnUser.setAttribute('aria-expanded', 'false');
    const btnBell = document.getElementById('btn-bell');
    if (btnBell) btnBell.setAttribute('aria-expanded', 'false');
    const btnMore = document.getElementById('m-dock-more');
    if (btnMore) btnMore.setAttribute('aria-expanded', 'false');

    if (opts.returnFocusTo && typeof opts.returnFocusTo.focus === 'function') {
      opts.returnFocusTo.focus();
    } else if (opts.returnFocus && wasBellOpen && btnBell) {
      btnBell.focus();
    }
  }

  function openBellPopover() {
    const el = document.getElementById('bell-popover');
    if (!el.hidden && !el.classList.contains('is-closing')) {
      closeAllPopovers({ returnFocusTo: document.getElementById('btn-bell') });
      return;
    }
    clearTimeout(popoverCloseTimer);
    closeAllPopovers({ immediate: true });
    renderBellPopover();
    el.classList.remove('is-closing');
    el.hidden = false;
    document.getElementById('btn-bell').setAttribute('aria-expanded', 'true');
  }

  function renderMoreSheet() {
    const s = store.getState();
    const list = document.getElementById('more-sheet-list');
    const sub = document.getElementById('more-sheet-sub');
    if (!list) return;
    if (sub) sub.textContent = `Signed in as ${s.user.name} (${s.user.role})`;

    const items = [];
    if (store.canViewAudit()) {
      items.push({ label: 'Audit Log', desc: 'Check-outs, releases, and request history', icon: 'i-log', route: '#/audit-log' });
    }
    if (store.canViewUsers()) {
      items.push({ label: 'Users', desc: 'Accounts and role permissions', icon: 'i-users', route: '#/users' });
    }
    if (store.canViewInsights()) {
      items.push({ label: 'AI Insights', desc: s.user.role === 'Manager' ? 'Daily findings, fleet by ward, weekly analysis' : 'Daily findings and fleet by ward', icon: 'i-spark', route: '#/insights' });
    }
    items.push({ label: 'States', desc: 'Skeleton, empty, offline, and error states', icon: 'i-alert', route: '#/states' });

    const restrictedNote = s.user.role === 'Manager'
      ? ''
      : (s.user.role === 'Senior Doctor'
          ? 'Users is for managers.'
          : 'Audit Log, Users, and AI Insights are for managers and senior doctors.');

    list.innerHTML = `
      ${items.map(it => `
        <button type="button" class="m-more-row" data-more-route="${esc(it.route)}">
          <svg width="20" height="20"><use href="#${it.icon}"></use></svg>
          <div>
            <div class="m-more-row-title">${esc(it.label)}</div>
            <div class="m-more-row-desc">${esc(it.desc)}</div>
          </div>
        </button>
      `).join('')}
      ${restrictedNote ? `<div class="m-more-note">${esc(restrictedNote)}</div>` : ''}
      <div class="m-menu-section" style="margin-top:6px;padding-left:4px;padding-right:4px">
        <div class="um-group-head" style="padding-left:6px;padding-right:6px">
          <span class="um-group-label">Demo tools</span>
          <span class="um-demo-tag">Demo</span>
        </div>
        <div class="m-role-group" role="radiogroup" aria-label="Switch demo role">
          ${['Manager', 'Senior Doctor', 'Staff'].map(r => `
            <button type="button" class="m-role-btn${s.user.role === r ? ' active' : ''}" data-more-role="${esc(r)}" role="radio" aria-checked="${s.user.role === r}">${esc(r)}</button>
          `).join('')}
        </div>
      </div>
      <div class="m-menu-section" style="padding-left:0;padding-right:0">
        <button type="button" class="m-menu-row" id="more-search-btn">
          <svg width="18" height="18"><use href="#i-search"></use></svg>
          <span>Search assets and rooms</span>
        </button>
        <button type="button" class="m-menu-row" id="more-theme-btn">
          <svg width="18" height="18"><use href="${s.theme === 'dark' ? '#i-sun' : '#i-moon'}"></use></svg>
          <span>${s.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}</span>
        </button>
        <button type="button" class="m-menu-row" id="more-reset-btn">
          <svg width="18" height="18"><use href="#i-rotate"></use></svg>
          <span>Reset sample data</span>
        </button>
        <button type="button" class="m-menu-row" id="more-signout-btn">
          <svg width="18" height="18"><use href="#i-logout"></use></svg>
          <span>Sign out</span>
        </button>
      </div>
    `;

    list.querySelectorAll('[data-more-route]').forEach(btn => {
      btn.addEventListener('click', () => {
        closeAllPopovers();
        navigate(btn.dataset.moreRoute);
      });
    });
    list.querySelectorAll('[data-more-role]').forEach(btn => {
      btn.addEventListener('click', () => {
        store.switchRole(btn.dataset.moreRole);
        renderMoreSheet();
        showToast(`Switched to ${store.getState().user.name} (${btn.dataset.moreRole}).`);
      });
    });
    list.querySelector('#more-search-btn').addEventListener('click', () => {
      closeAllPopovers();
      window.MEDI_OVERLAYS.openLocate();
    });
    list.querySelector('#more-theme-btn').addEventListener('click', () => {
      store.toggleTheme();
      renderMoreSheet();
    });
    list.querySelector('#more-reset-btn').addEventListener('click', () => {
      store.resetSampleData();
      closeAllPopovers();
      showToast('Sample data reset.');
    });
    list.querySelector('#more-signout-btn').addEventListener('click', () => {
      closeAllPopovers();
      store.logout();
      navigate('#/login', { replace: true });
    });
  }

  function openMoreSheet() {
    const el = document.getElementById('more-sheet');
    if (!el.hidden) { closeAllPopovers(); return; }
    closeAllPopovers();
    renderMoreSheet();
    el.hidden = false;
    document.getElementById('m-dock-more').setAttribute('aria-expanded', 'true');
  }

  // ============================================================
  // BOOT
  // ============================================================
  function init() {
    viewRoot = document.getElementById('view-root');
    headerEl = document.getElementById('app-header');
    dockEl = document.getElementById('mobile-dock');
    navEl = document.getElementById('header-nav');
    underlineEl = document.getElementById('nav-underline');
    liveDotEl = document.getElementById('header-live-dot');

    // Header actions (wired ONCE)
    document.getElementById('btn-open-locate').addEventListener('click', () => window.MEDI_OVERLAYS.openLocate());
    document.getElementById('btn-bell').addEventListener('click', openBellPopover);
    document.getElementById('btn-theme').addEventListener('click', () => store.toggleTheme());
    document.getElementById('btn-user').addEventListener('click', openUserMenu);
    document.getElementById('btn-scan-qr').addEventListener('click', () => window.MEDI_OVERLAYS.openScanner());

    // Brand link -> Floor Map
    document.querySelector('.app-header .brand').addEventListener('click', e => {
      e.preventDefault();
      navigate('#/map');
    });

    // Mobile dock actions
    document.getElementById('m-dock-map').addEventListener('click', () => navigate('#/map'));
    document.getElementById('m-dock-eq').addEventListener('click', () => navigate('#/equipment'));
    document.getElementById('m-dock-scan').addEventListener('click', () => window.MEDI_OVERLAYS.openScanner());
    document.getElementById('m-dock-req').addEventListener('click', () => navigate('#/requests'));
    document.getElementById('m-dock-more').addEventListener('click', openMoreSheet);

    // Popover close handlers
    document.getElementById('user-popover').addEventListener('click', e => {
      if (e.target.id === 'user-popover') closeAllPopovers({ returnFocusTo: document.getElementById('btn-user') });
    });
    document.getElementById('bell-popover').addEventListener('click', e => {
      if (e.target.id === 'bell-popover') closeAllPopovers({ returnFocus: true });
    });
    document.getElementById('more-sheet').addEventListener('click', e => {
      if (e.target.id === 'more-sheet') closeAllPopovers({ returnFocusTo: document.getElementById('m-dock-more') });
    });
    document.getElementById('more-sheet-close').addEventListener('click', () => closeAllPopovers({ returnFocusTo: document.getElementById('m-dock-more') }));

    // Global keyboard shortcuts
    window.addEventListener('keydown', e => {
      if (!store.getState().authenticated) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        closeAllPopovers();
        window.MEDI_OVERLAYS.openLocate();
      } else if (e.key === 'Escape') {
        closeAllPopovers({ returnFocus: true });
      }
    });

    // Hash routing
    window.addEventListener('hashchange', () => {
      closeAllPopovers();
      renderCurrentRoute(parseHash());
    });

    // Responsive breakpoint switch (desktop <-> phone layout automatically)
    window.addEventListener('resize', () => {
      updateUnderline(true);
      const narrow = ui.isNarrowScreen();
      if (narrow !== wasNarrow) {
        wasNarrow = narrow;
        if (currentView && currentView.name === 'map') {
          renderCurrentRoute(parseHash(), { force: true, instant: true });
        }
      }
    });

    // Subscribe to shared store updates
    store.subscribe((s, event) => {
      syncShell(event);
      if (event.type === 'role' || event.type === 'reset') {
        // Re-render current view so role guards & data stay live everywhere
        if (currentView && currentView.name !== 'login' && s.authenticated) {
          renderCurrentRoute(parseHash(), { force: true, instant: true });
        }
      }
      if (event.type === 'theme' && window.MEDI_MAP_API) {
        window.MEDI_MAP_API.refreshTheme();
      }
    });

    // Initial overlays init
    if (window.MEDI_OVERLAYS && window.MEDI_OVERLAYS.init) {
      window.MEDI_OVERLAYS.init();
    }

    // Initial boot route
    const initRoute = parseHash();
    if (!store.getState().authenticated) {
      history.replaceState(null, '', '#/login');
      renderCurrentRoute({ name: 'login', id: null }, { instant: true });
    } else if (!window.location.hash || initRoute.name === 'login') {
      history.replaceState(null, '', '#/map');
      renderCurrentRoute({ name: 'map', id: null }, { instant: true });
    } else {
      renderCurrentRoute(initRoute, { instant: true });
    }
  }

  window.MEDI_APP = {
    navigate,
    locate,
    locateRoom,
    openDetail,
    syncRequestUrl,
    openUserMenu,
    closeAllPopovers,
    updateUnderline
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
