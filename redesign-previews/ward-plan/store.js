/* ============================================================
   MediTrack — Single Shared Session Store ("Linoleum and Ink")
   One source of truth for devices, requests, audit log, users,
   signed-in role, theme, selected device, and connection state.
   Persisted strictly in sessionStorage for the browser session.
   ============================================================ */

(function () {
  const {
    EQUIPMENT,
    SEED_REQUESTS,
    SEED_AUDIT_LOG,
    SEED_USERS,
    ROLE_DEFAULTS,
    INITIAL_RECENT_ROOMS,
    getSemanticState
  } = window.WARD_DATA;

  const STORAGE_KEY = 'meditrack_wardplan_session_v1';

  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function nowAbsTime() {
    const d = new Date();
    const dd = String(d.getDate()).padStart(2, '0');
    const mmm = MONTHS[d.getMonth()];
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    return `${dd} ${mmm}, ${hh}:${mm}`;
  }

  function makeInitials(nameOrUser) {
    const cleaned = String(nameOrUser || 'U')
      .replace(/^dr\.\s*/i, 'Dr ')
      .replace(/[._-]+/g, ' ')
      .trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return cleaned.slice(0, 2).toUpperCase();
  }

  function buildSeedState(preserveTheme, preserveAuth, preserveUser) {
    const now = Date.now();
    const equipment = EQUIPMENT.map(e => ({
      ...e,
      baseSeconds: e.hoursAgo != null ? Math.round(e.hoursAgo * 3600) : null,
      timerStartedAtMs: e.hoursAgo != null ? now : null
    }));

    return {
      authenticated: Boolean(preserveAuth),
      theme: preserveTheme || 'light',
      user: preserveUser ? clone(preserveUser) : clone(ROLE_DEFAULTS['Manager']),
      equipment,
      requests: clone(SEED_REQUESTS),
      auditLog: clone(SEED_AUDIT_LOG),
      users: clone(SEED_USERS),
      recentRooms: clone(INITIAL_RECENT_ROOMS),
      selectedAssetId: null,
      selectedRoom: null,
      activeWing: 'ALL',
      mobileWard: 'ICU',
      statusFilter: 'all',
      you: { dept: 'ICU', room: "Nurses' Station", node: 'icu_station' },
      activeRoute: null,
      weeklyState: 'ready',
      weeklyGeneratedAt: '19 Dec 2026, 18:52',
      weeklyCooldownMin: 24,
      connState: 'live',
      readNotificationIds: [],
      lastUpdatedAt: now
    };
  }

  function loadInitialState() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.equipment) && Array.isArray(parsed.requests) && Array.isArray(parsed.auditLog)) {
          return {
            ...buildSeedState(parsed.theme, parsed.authenticated, parsed.user),
            ...parsed
          };
        }
      }
    } catch (_) {
      // Ignore corrupt sessionStorage
    }
    return buildSeedState('light', false, ROLE_DEFAULTS['Manager']);
  }

  let state = loadInitialState();
  const listeners = new Set();
  const lastChangedStatusIds = new Set();

  function persist() {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // Storage quota unavailable — keep running in memory
    }
  }

  function emit(event = { type: 'state' }) {
    state.lastUpdatedAt = Date.now();
    persist();
    for (const fn of listeners) {
      try { fn(state, event); } catch (err) { console.error('[store listener]', err); }
    }
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getState() {
    return state;
  }

  function getDevice(id) {
    return state.equipment.find(e => e.id === id) || null;
  }

  function getElapsedSeconds(eq) {
    if (!eq || eq.status !== 'In Use') return null;
    if (eq.baseSeconds == null) return null;
    const baseAt = eq.timerStartedAtMs || Date.now();
    return eq.baseSeconds + Math.max(0, Math.floor((Date.now() - baseAt) / 1000));
  }

  function getEffectiveSemanticState(eq) {
    if (!eq) return 'ready';
    const sec = getElapsedSeconds(eq);
    const hoursAgo = sec != null ? sec / 3600 : eq.hoursAgo;
    return getSemanticState({ ...eq, hoursAgo });
  }

  function getNotifications() {
    const role = roleOf();
    const username = state.user ? state.user.username : '';
    const readSet = new Set(Array.isArray(state.readNotificationIds) ? state.readNotificationIds : []);
    const items = [];

    if (role === 'Manager' || role === 'Senior Doctor') {
      // 1. Pending requests (Urgent first)
      const pending = state.requests
        .filter(r => r.status === 'Pending')
        .sort((a, b) => {
          if (a.priority !== b.priority) return a.priority === 'Urgent' ? -1 : 1;
          return b.id.localeCompare(a.id);
        });
      for (const r of pending) {
        const eq = getDevice(r.equipmentId);
        const eqName = eq ? eq.name : r.equipmentId;
        const eqSt = eq ? getEffectiveSemanticState(eq) : 'ready';
        const priText = r.priority === 'Urgent' ? 'Urgent request' : 'Request';
        items.push({
          id: `req-pending-${r.id}`,
          category: 'request',
          statusShape: eqSt,
          text: `${priText}: ${r.requestedBy} asked for ${eqName} (${r.equipmentId}).`,
          relTime: r.createdAgo || 'just now',
          actionLabel: 'Review',
          action: { type: 'request', requestId: r.id, equipmentId: r.equipmentId },
          priorityOrder: r.priority === 'Urgent' ? 1 : 3,
          read: readSet.has(`req-pending-${r.id}`)
        });
      }

      // 2. Faults (Out of Order)
      for (const eq of state.equipment) {
        if (eq.condition === 'Out of Order') {
          items.push({
            id: `fault-${eq.id}`,
            category: 'fault',
            statusShape: 'fault',
            text: `${eq.name} (${eq.id}) is out of order in ${eq.dept}.`,
            relTime: eq.lastSeenAt || 'Active',
            actionLabel: 'Locate',
            action: { type: 'locate', equipmentId: eq.id },
            priorityOrder: 0,
            read: readSet.has(`fault-${eq.id}`)
          });
        }
      }

      // 3. Devices held over 24 hours
      for (const eq of state.equipment) {
        const sec = getElapsedSeconds(eq);
        if (eq.status === 'In Use' && sec != null && sec >= 24 * 3600) {
          const hrs = Math.floor(sec / 3600);
          items.push({
            id: `over24-${eq.id}`,
            category: 'due',
            statusShape: 'due',
            text: `${eq.name} (${eq.id}) held by ${eq.heldBy || 'unknown'} for ${hrs}h.`,
            relTime: `${hrs}h held`,
            actionLabel: 'Locate',
            action: { type: 'locate', equipmentId: eq.id },
            priorityOrder: 2,
            read: readSet.has(`over24-${eq.id}`)
          });
        }
      }

      // 4. Devices needing maintenance
      for (const eq of state.equipment) {
        if (eq.condition === 'Needs Maintenance') {
          items.push({
            id: `maint-${eq.id}`,
            category: 'due',
            statusShape: 'due',
            text: `${eq.name} (${eq.id}) needs maintenance in ${eq.dept}.`,
            relTime: eq.lastSeenAt || 'Active',
            actionLabel: 'Open',
            action: { type: 'detail', equipmentId: eq.id },
            priorityOrder: 4,
            read: readSet.has(`maint-${eq.id}`)
          });
        }
      }

      // 5. Managers: weekly analysis ready
      if (role === 'Manager' && state.weeklyState === 'ready') {
        const wid = `weekly-${state.weeklyGeneratedAt || 'ready'}`;
        items.push({
          id: wid,
          category: 'insights',
          statusShape: 'ready',
          text: `Weekly analysis is ready for review.`,
          relTime: state.weeklyGeneratedAt || 'Today',
          actionLabel: 'Open',
          action: { type: 'route', route: '#/insights' },
          priorityOrder: 5,
          read: readSet.has(wid)
        });
      }
    } else {
      // Staff: decisions on their own requests + devices they hold past 24h
      for (const r of state.requests) {
        if (r.requestedBy === username && (r.status === 'Approved' || r.status === 'Rejected')) {
          const eq = getDevice(r.equipmentId);
          const eqName = eq ? eq.name : r.equipmentId;
          const decisionWord = r.status === 'Approved' ? 'approved' : 'rejected';
          const reasonPart = r.status === 'Rejected' && r.rejectReason && r.rejectReason !== 'No reason selected'
            ? ` Reason: ${r.rejectReason}.`
            : '';
          const nid = `req-dec-${r.id}-${r.status}`;
          items.push({
            id: nid,
            category: 'request',
            statusShape: r.status === 'Approved' ? 'ready' : 'due',
            text: `Your request for ${eqName} (${r.id}) was ${decisionWord}.${reasonPart}`,
            relTime: r.decidedAgo || 'just now',
            actionLabel: 'Open',
            action: { type: 'request', requestId: r.id, equipmentId: r.equipmentId },
            priorityOrder: 1,
            read: readSet.has(nid)
          });
        }
      }

      for (const eq of state.equipment) {
        const sec = getElapsedSeconds(eq);
        if (eq.status === 'In Use' && eq.heldBy === username && sec != null && sec >= 24 * 3600) {
          const hrs = Math.floor(sec / 3600);
          items.push({
            id: `over24-${eq.id}`,
            category: 'due',
            statusShape: 'due',
            text: `You have held ${eq.name} (${eq.id}) for ${hrs}h in ${eq.room}.`,
            relTime: `${hrs}h held`,
            actionLabel: 'Locate',
            action: { type: 'locate', equipmentId: eq.id },
            priorityOrder: 0,
            read: readSet.has(`over24-${eq.id}`)
          });
        }
      }
    }

    items.sort((a, b) => a.priorityOrder - b.priorityOrder);
    return items;
  }

  function getUnreadNotificationCount() {
    return getNotifications().filter(n => !n.read).length;
  }

  function markNotificationRead(id) {
    if (!id) return;
    if (!Array.isArray(state.readNotificationIds)) state.readNotificationIds = [];
    if (!state.readNotificationIds.includes(id)) {
      state.readNotificationIds.push(id);
      emit({ type: 'notifications', dataPulse: false });
    }
  }

  function markAllNotificationsRead() {
    const allIds = getNotifications().map(n => n.id);
    if (!Array.isArray(state.readNotificationIds)) state.readNotificationIds = [];
    let changed = false;
    for (const id of allIds) {
      if (!state.readNotificationIds.includes(id)) {
        state.readNotificationIds.push(id);
        changed = true;
      }
    }
    if (changed) emit({ type: 'notifications', dataPulse: false });
  }

  function getCounts() {
    const counts = {
      total: state.equipment.length,
      ready: 0,
      in_use: 0,
      due: 0,
      fault: 0,
      pendingRequests: 0,
      approvedRequests: 0,
      rejectedRequests: 0,
      attention: 0
    };
    for (const eq of state.equipment) {
      const st = getEffectiveSemanticState(eq);
      counts[st] = (counts[st] || 0) + 1;
    }
    for (const r of state.requests) {
      if (r.status === 'Pending') counts.pendingRequests++;
      else if (r.status === 'Approved') counts.approvedRequests++;
      else if (r.status === 'Rejected') counts.rejectedRequests++;
    }
    counts.attention = counts.fault + counts.due;
    return counts;
  }

  function getDeviceHistory(eqId) {
    return state.auditLog.filter(row => row.equipmentId === eqId);
  }

  // Exact real-app role rules (verified against root app.js)
  function roleOf(role) {
    return role || (state.user && state.user.role) || 'Staff';
  }
  function canViewAudit(role) {
    const r = roleOf(role);
    return r === 'Manager' || r === 'Senior Doctor';
  }
  function canViewInsights(role) {
    const r = roleOf(role);
    return r === 'Manager' || r === 'Senior Doctor';
  }
  function canViewUsers(role) {
    return roleOf(role) === 'Manager';
  }
  function canApproveRequests(role) {
    const r = roleOf(role);
    return r === 'Manager' || r === 'Senior Doctor';
  }
  function canSubmitRequests(role) {
    const r = roleOf(role);
    return r === 'Staff' || r === 'Senior Doctor';
  }
  function canEditCondition(role) {
    return roleOf(role) === 'Manager';
  }

  function appendAudit({ equipmentId, device, dept, action, room = null, person, statusHint = null, detail = null }) {
    const maxId = state.auditLog.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);
    const entry = {
      id: maxId + 1,
      equipmentId,
      device,
      dept,
      action,
      room: room || null,
      person: person || state.user.username,
      absTime: nowAbsTime(),
      relTime: 'just now',
      daysAgo: 0,
      tsMs: Date.now()
    };
    if (statusHint) entry.statusHint = statusHint;
    if (detail) entry.detail = detail;
    state.auditLog.unshift(entry);
    return entry;
  }

  function markStatusChanged(eqId) {
    lastChangedStatusIds.add(eqId);
    setTimeout(() => lastChangedStatusIds.delete(eqId), 450);
  }

  function consumeStatusChanged(eqId) {
    return lastChangedStatusIds.has(eqId);
  }

  // ============================================================
  // ACTIONS
  // ============================================================
  function setTheme(next) {
    const val = next === 'dark' ? 'dark' : 'light';
    if (state.theme === val) return;
    state.theme = val;
    emit({ type: 'theme', theme: val });
  }

  function toggleTheme() {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  }

  function login(username, password) {
    const clean = String(username || '').trim();
    if (!clean || !password) {
      return { ok: false, field: !clean ? 'username' : 'password', error: !clean ? 'Enter your username.' : 'Enter your password.' };
    }
    if (password === 'wrong') {
      return { ok: false, field: 'password', error: 'Username or password is incorrect. Check them and try again.' };
    }
    const existing = state.users.find(u => u.username.toLowerCase() === clean.toLowerCase());
    if (existing && !existing.active) {
      return { ok: false, field: 'username', error: 'This account is inactive. Ask a Manager to reactivate it.' };
    }
    if (existing) {
      state.user = {
        id: existing.id,
        username: existing.username,
        name: existing.name || existing.username,
        initials: existing.initials || makeInitials(existing.name || existing.username),
        role: existing.role,
        dept: existing.dept
      };
    } else {
      state.user = {
        id: Date.now(),
        username: clean.toLowerCase(),
        name: clean,
        initials: makeInitials(clean),
        role: 'Manager',
        dept: 'ICU'
      };
    }
    state.authenticated = true;
    emit({ type: 'auth', action: 'login', dataPulse: true });
    return { ok: true, user: state.user };
  }

  function registerWorkspace({ name, slug, username, password }) {
    const cleanName = String(name || '').trim();
    const cleanSlug = String(slug || '').trim();
    const cleanUser = String(username || '').trim();
    if (!cleanName || !cleanSlug || !cleanUser || !password || password.length < 6) {
      return { ok: false, error: 'Complete all fields and use a password of at least 6 characters.' };
    }
    state.user = {
      id: Date.now(),
      username: cleanUser.toLowerCase(),
      name: cleanUser,
      initials: makeInitials(cleanUser),
      role: 'Manager',
      dept: 'ICU'
    };
    state.authenticated = true;
    emit({ type: 'auth', action: 'register', dataPulse: true });
    return { ok: true, user: state.user };
  }

  function logout() {
    state.authenticated = false;
    state.activeRoute = null;
    emit({ type: 'auth', action: 'logout' });
  }

  function switchRole(role) {
    const preset = ROLE_DEFAULTS[role];
    if (!preset) return;
    // Match current live user record if present in users array
    const liveMatch = state.users.find(u => u.username === preset.username);
    state.user = {
      ...clone(preset),
      dept: liveMatch ? liveMatch.dept : preset.dept,
      role
    };
    emit({ type: 'role', role, dataPulse: false });
  }

  function setSelectedAsset(id) {
    state.selectedAssetId = id || null;
    if (id) {
      const eq = getDevice(id);
      if (eq) state.selectedRoom = { dept: eq.dept, room: eq.room };
    }
    persist();
  }

  function setSelectedRoom(roomObj) {
    state.selectedRoom = roomObj ? { dept: roomObj.dept, room: roomObj.room } : null;
    if (roomObj) state.selectedAssetId = null;
    persist();
  }

  function setActiveWing(wing) {
    state.activeWing = wing;
    persist();
  }

  function setMobileWard(ward) {
    state.mobileWard = ward;
    persist();
  }

  function setStatusFilter(filter) {
    state.statusFilter = filter || 'all';
    persist();
  }

  function setYou(dept, room, node) {
    state.you = { dept, room, node };
    emit({ type: 'you', dataPulse: false });
  }

  function setActiveRoute(route) {
    state.activeRoute = route || null;
    persist();
  }

  function checkoutDevice(eqId, room) {
    const eq = getDevice(eqId);
    if (!eq) return { ok: false, error: 'Device not found.' };
    if (eq.condition === 'Out of Order') {
      return { ok: false, error: 'This device is marked Out of Order and cannot be checked out.' };
    }
    const prevStatus = getEffectiveSemanticState(eq);
    eq.room = room;
    eq.lastSeenRoom = room;
    eq.status = 'In Use';
    eq.heldBy = state.user.username;
    eq.hoursAgo = 0.01;
    eq.baseSeconds = 10;
    eq.timerStartedAtMs = Date.now();
    eq.locationKind = room === 'Other / Unspecified' ? 'holding' : 'checked_out';

    if (prevStatus !== getEffectiveSemanticState(eq)) {
      markStatusChanged(eq.id);
    }

    // Track recent rooms per dept
    const rec = state.recentRooms[eq.dept] || [];
    state.recentRooms[eq.dept] = [room, ...rec.filter(r => r !== room)].slice(0, 3);

    // Log audit entry
    appendAudit({
      equipmentId: eq.id,
      device: eq.name,
      dept: eq.dept,
      action: 'Checked Out',
      room,
      person: state.user.username
    });

    state.selectedAssetId = eq.id;
    state.selectedRoom = { dept: eq.dept, room };

    emit({ type: 'data', subtype: 'checkout', equipmentId: eq.id, room, dataPulse: true, countChanged: true });
    return { ok: true, device: eq };
  }

  function releaseDevice(eqId) {
    const eq = getDevice(eqId);
    if (!eq) return { ok: false, error: 'Device not found.' };
    if (eq.status !== 'In Use') return { ok: false, error: 'Device is already available.' };
    const isMine = eq.heldBy === state.user.username;
    if (!isMine && state.user.role !== 'Manager') {
      return { ok: false, error: 'Only the person holding this device or a Manager can release it.' };
    }
    const prevStatus = getEffectiveSemanticState(eq);
    const releasedFrom = eq.room;
    eq.status = 'Available';
    eq.heldBy = null;
    eq.hoursAgo = null;
    eq.baseSeconds = null;
    eq.timerStartedAtMs = null;
    eq.lastSeenRoom = releasedFrom;
    eq.locationKind = releasedFrom === 'Other / Unspecified' ? 'holding' : 'last_seen';
    eq.lastSeenAt = 'just now';

    if (prevStatus !== getEffectiveSemanticState(eq)) {
      markStatusChanged(eq.id);
    }

    appendAudit({
      equipmentId: eq.id,
      device: eq.name,
      dept: eq.dept,
      action: 'Released',
      room: releasedFrom,
      person: state.user.username
    });

    emit({ type: 'data', subtype: 'release', equipmentId: eq.id, room: releasedFrom, dataPulse: true, countChanged: true });
    return { ok: true, device: eq };
  }

  function setDeviceCondition(eqId, condition) {
    if (!canEditCondition()) return { ok: false, error: 'Only Managers can change device condition.' };
    const eq = getDevice(eqId);
    if (!eq) return { ok: false, error: 'Device not found.' };
    if (eq.condition === condition) return { ok: true, device: eq };
    const prevStatus = getEffectiveSemanticState(eq);
    eq.condition = condition;
    const nextStatus = getEffectiveSemanticState(eq);
    if (prevStatus !== nextStatus) {
      markStatusChanged(eq.id);
    }
    const statusHint = condition === 'Out of Order' ? 'fault' : (condition === 'Needs Maintenance' ? 'due' : null);
    appendAudit({
      equipmentId: eq.id,
      device: eq.name,
      dept: eq.dept,
      action: 'Condition Changed',
      room: eq.room,
      person: state.user.username,
      statusHint,
      detail: condition
    });
    emit({ type: 'data', subtype: 'condition', equipmentId: eq.id, condition, dataPulse: true, countChanged: true });
    return { ok: true, device: eq };
  }

  function submitRequest({ equipmentId, note, priority = 'Normal', destinationDept = null, destinationRoom = null }) {
    if (!canSubmitRequests()) {
      return { ok: false, error: 'Managers review requests and cannot submit new ones.' };
    }
    const eq = getDevice(equipmentId);
    if (!eq) return { ok: false, error: 'Device not found.' };
    if (eq.condition === 'Out of Order') {
      return { ok: false, error: 'Out of Order devices cannot be requested.' };
    }
    const duplicate = state.requests.find(
      r => r.status === 'Pending' && r.equipmentId === eq.id && r.requestedBy === state.user.username
    );
    if (duplicate) {
      return { ok: false, error: `You already have a pending request (${duplicate.id}) for ${eq.id}.` };
    }

    const nums = state.requests.map(r => parseInt(String(r.id).replace(/\D+/g, ''), 10) || 100);
    const nextNum = (nums.length ? Math.max(...nums) : 104) + 1;
    const req = {
      id: `REQ-${nextNum}`,
      equipmentId: eq.id,
      requestedBy: state.user.username,
      dept: state.user.dept || eq.dept,
      priority: priority === 'Urgent' ? 'Urgent' : 'Normal',
      status: 'Pending',
      createdAgo: 'just now',
      note: String(note || '').trim() || `Requested for ${state.user.dept || eq.dept}`,
      originDept: eq.dept,
      originRoom: eq.room,
      destinationDept: destinationDept || null,
      destinationRoom: destinationRoom || null,
      isSampleRoute: false
    };
    state.requests.unshift(req);

    appendAudit({
      equipmentId: eq.id,
      device: eq.name,
      dept: eq.dept,
      action: 'Request Submitted',
      room: eq.room,
      person: state.user.username
    });

    emit({ type: 'data', subtype: 'request_submitted', requestId: req.id, equipmentId: eq.id, dataPulse: true, countChanged: true });
    return { ok: true, request: req };
  }

  function approveRequest(reqId) {
    if (!canApproveRequests()) {
      return { ok: false, error: 'Only Senior Doctors and Managers can approve requests.' };
    }
    const req = state.requests.find(r => r.id === reqId);
    if (!req) return { ok: false, error: 'Request not found.' };
    if (req.status !== 'Pending') return { ok: false, error: 'Request has already been decided.' };
    if (req.requestedBy === state.user.username) {
      return { ok: false, error: 'You cannot approve your own request.' };
    }
    const eq = getDevice(req.equipmentId);
    req.status = 'Approved';
    req.decidedBy = state.user.name;
    req.decidedAgo = 'just now';

    appendAudit({
      equipmentId: req.equipmentId,
      device: eq ? eq.name : req.equipmentId,
      dept: eq ? eq.dept : req.dept,
      action: 'Request Approved',
      room: eq ? eq.room : req.originRoom,
      person: state.user.username
    });

    emit({ type: 'data', subtype: 'request_approved', requestId: req.id, equipmentId: req.equipmentId, dataPulse: true, countChanged: true });
    return { ok: true, request: req };
  }

  function rejectRequest(reqId, reason) {
    if (!canApproveRequests()) {
      return { ok: false, error: 'Only Senior Doctors and Managers can reject requests.' };
    }
    const req = state.requests.find(r => r.id === reqId);
    if (!req) return { ok: false, error: 'Request not found.' };
    if (req.status !== 'Pending') return { ok: false, error: 'Request has already been decided.' };
    if (req.requestedBy === state.user.username) {
      return { ok: false, error: 'You cannot reject your own request.' };
    }
    const eq = getDevice(req.equipmentId);
    req.status = 'Rejected';
    req.decidedBy = state.user.name;
    req.decidedAgo = 'just now';
    req.rejectReason = reason || 'No reason selected';

    appendAudit({
      equipmentId: req.equipmentId,
      device: eq ? eq.name : req.equipmentId,
      dept: eq ? eq.dept : req.dept,
      action: 'Request Rejected',
      room: eq ? eq.room : req.originRoom,
      person: state.user.username,
      detail: req.rejectReason
    });

    emit({ type: 'data', subtype: 'request_rejected', requestId: req.id, equipmentId: req.equipmentId, dataPulse: true, countChanged: true });
    return { ok: true, request: req };
  }

  // Users CRUD
  function addUser({ username, role, dept }) {
    if (!canViewUsers()) return { ok: false, error: 'Only Managers can add users.' };
    const un = String(username || '').trim();
    if (un.length < 3) return { ok: false, error: 'Username must be at least 3 characters.' };
    if (state.users.some(u => u.username.toLowerCase() === un.toLowerCase())) {
      return { ok: false, error: `Username "${un}" already exists.` };
    }
    const tempPw = 'Tmp' + Math.random().toString(36).slice(2, 8) + '!';
    const user = {
      id: Date.now(),
      username: un,
      name: un,
      initials: makeInitials(un),
      role,
      dept,
      active: true
    };
    state.users.push(user);
    emit({ type: 'users', dataPulse: false });
    return { ok: true, user, tempPw };
  }

  function activeManagerCount() {
    return state.users.filter(u => u.role === 'Manager' && u.active).length;
  }

  function changeUserRole(userId, nextRole) {
    if (!canViewUsers()) return { ok: false, error: 'Only Managers can change roles.' };
    const u = state.users.find(x => x.id === userId);
    if (!u) return { ok: false, error: 'User not found.' };
    if (u.role === 'Manager' && u.active && nextRole !== 'Manager' && activeManagerCount() <= 1) {
      return { ok: false, error: `${u.username} is the only active Manager. Assign another Manager before changing this role.` };
    }
    u.role = nextRole;
    emit({ type: 'users', dataPulse: false });
    return { ok: true, user: u };
  }

  function toggleUserActive(userId) {
    if (!canViewUsers()) return { ok: false, error: 'Only Managers can update account status.' };
    const u = state.users.find(x => x.id === userId);
    if (!u) return { ok: false, error: 'User not found.' };
    if (u.active && u.role === 'Manager' && activeManagerCount() <= 1) {
      return { ok: false, error: `${u.username} is the only active Manager. Assign another Manager before deactivating this account.` };
    }
    u.active = !u.active;
    emit({ type: 'users', dataPulse: false });
    return { ok: true, user: u };
  }

  function setWeeklyState(next, generatedAt) {
    state.weeklyState = next;
    if (generatedAt) state.weeklyGeneratedAt = generatedAt;
    if (next === 'cooldown') state.weeklyCooldownMin = 30;
    emit({ type: 'weekly', dataPulse: false });
  }

  function setConnState(next) {
    if (!['live', 'offline', 'reconnecting'].includes(next)) return;
    state.connState = next;
    emit({ type: 'conn', connState: next, dataPulse: next === 'live' });
  }

  function resetSampleData() {
    const keepAuth = state.authenticated;
    const keepTheme = state.theme;
    const keepUser = ROLE_DEFAULTS[state.user.role] || ROLE_DEFAULTS['Manager'];
    state = buildSeedState(keepTheme, keepAuth, keepUser);
    lastChangedStatusIds.clear();
    emit({ type: 'reset', dataPulse: true, countChanged: true });
  }

  window.MEDI_STORE = {
    subscribe,
    getState,
    getDevice,
    getElapsedSeconds,
    getEffectiveSemanticState,
    getCounts,
    getNotifications,
    getUnreadNotificationCount,
    markNotificationRead,
    markAllNotificationsRead,
    getDeviceHistory,
    canViewAudit,
    canViewInsights,
    canViewUsers,
    canApproveRequests,
    canSubmitRequests,
    canEditCondition,
    consumeStatusChanged,
    setTheme,
    toggleTheme,
    login,
    registerWorkspace,
    logout,
    switchRole,
    setSelectedAsset,
    setSelectedRoom,
    setActiveWing,
    setMobileWard,
    setStatusFilter,
    setYou,
    setActiveRoute,
    checkoutDevice,
    releaseDevice,
    setDeviceCondition,
    submitRequest,
    approveRequest,
    rejectRequest,
    addUser,
    changeUserRole,
    toggleUserActive,
    setWeeklyState,
    setConnState,
    resetSampleData,
    nowAbsTime
  };
})();
