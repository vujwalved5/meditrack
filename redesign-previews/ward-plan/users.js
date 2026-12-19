/* ============================================================
   MediTrack — Manage Users Engine ("Linoleum and Ink")
   Matches exact capabilities in app.js (lines 4522–4804):
     - Listing + search + All / Active / Inactive status filter
     - Creating account (username, role, dept) -> one-time temp password
     - Changing role with effect-statement confirmation dialog
     - Reset password modal
     - Deactivate / Reactivate with confirmation
     - Last-active-manager guard
     - Manager-only access ("User management is for managers.")
   NO invented email invites, NO SSO.
   ============================================================ */

(function () {
  const { DEPARTMENTS } = window.WARD_DATA;
  const params = new URLSearchParams(window.location.search);

  const CURRENT_USER_BY_ROLE = {
    'Manager': { id: 1, username: 'dr.rao', name: 'Dr. Rao', initials: 'DR', role: 'Manager' },
    'Senior Doctor': { id: 2, username: 'dr.mehta', name: 'Dr. Mehta', initials: 'DM', role: 'Senior Doctor' },
    'Staff': { id: 4, username: 'nurse.priya', name: 'Nurse Priya', initials: 'NP', role: 'Staff' }
  };

  // Real-shaped accounts (usernames only, no invented emails)
  const SEED_USERS = [
    { id: 1, username: 'dr.rao', role: 'Manager', dept: 'ICU', active: true },
    { id: 2, username: 'dr.mehta', role: 'Senior Doctor', dept: 'ICU', active: true },
    { id: 3, username: 'dr.sharma', role: 'Senior Doctor', dept: 'Operation Theatre', active: true },
    { id: 4, username: 'nurse.priya', role: 'Staff', dept: 'ICU', active: true },
    { id: 5, username: 'nurse.sunita', role: 'Staff', dept: 'General Ward', active: true },
    { id: 6, username: 'dr.rajeev', role: 'Senior Doctor', dept: 'Emergency', active: true },
    { id: 7, username: 'tech.arjun', role: 'Staff', dept: 'Radiology', active: true },
    { id: 8, username: 'nurse.deepa', role: 'Staff', dept: 'Maternity Ward', active: true },
    { id: 9, username: 'nurse.kavya', role: 'Staff', dept: 'Emergency', active: false }
  ];

  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    viewRole: CURRENT_USER_BY_ROLE[params.get('role')] ? params.get('role') : 'Manager',
    viewState: params.get('state') || 'ready', // ready | loading | error
    statusFilter: 'all',
    search: '',
    users: params.get('empty') === '1' ? [] : SEED_USERS.map(u => ({ ...u })),
    confirmAction: null,
    resetTargetId: null,
    mobileUserId: null
  };

  const $ = id => document.getElementById(id);

  function esc(str) {
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const t = $('us-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2800);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const use = $('us-theme-icon').querySelector('use');
    if (use) use.setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');
    $('us-menu-theme').textContent = state.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  }

  function activeManagerCount() {
    return state.users.filter(u => u.role === 'Manager' && u.active).length;
  }

  // Plain-language effect sentence for role change confirmation dialog
  function roleChangeEffect(user, nextRole) {
    const name = user.username;
    if (user.role === 'Manager' && nextRole === 'Senior Doctor') {
      return `${name} will lose access to Manage Users, condition editing, and weekly analysis, and can now submit requests.`;
    }
    if (user.role === 'Manager' && nextRole === 'Staff') {
      return `${name} will no longer see the audit log, Manage Users, or Insights, and can now submit requests.`;
    }
    if (user.role === 'Senior Doctor' && nextRole === 'Staff') {
      return `${name} will no longer see the audit log or daily insights.`;
    }
    if (user.role === 'Senior Doctor' && nextRole === 'Manager') {
      return `${name} will gain access to Manage Users, condition editing, and weekly analysis, and will no longer be able to submit requests.`;
    }
    if (user.role === 'Staff' && nextRole === 'Senior Doctor') {
      return `${name} will gain access to the audit log and daily insights.`;
    }
    if (user.role === 'Staff' && nextRole === 'Manager') {
      return `${name} will gain access to the audit log, Manage Users, condition editing, and weekly analysis, and will no longer be able to submit requests.`;
    }
    return `Update ${name}'s role to ${nextRole}.`;
  }

  function openConfirm({ title, text, confirmText = 'Confirm', onConfirm }) {
    $('us-confirm-title').textContent = title;
    $('us-confirm-text').textContent = text;
    $('us-confirm-ok').textContent = confirmText;
    $('us-confirm-ok').hidden = !onConfirm;
    $('us-confirm-cancel').textContent = onConfirm ? 'Cancel' : 'Close';
    state.confirmAction = onConfirm || null;
    $('us-confirm-modal').hidden = false;
  }

  function closeConfirm() {
    $('us-confirm-modal').hidden = true;
    state.confirmAction = null;
  }

  function requestRoleChange(userId, nextRole) {
    const u = state.users.find(x => x.id === userId);
    if (!u || u.role === nextRole) return;

    // Last-manager guard
    if (u.role === 'Manager' && u.active && activeManagerCount() <= 1) {
      openConfirm({
        title: 'Cannot change last Manager',
        text: `${u.username} is the only active Manager. Assign another Manager before changing this role.`,
        onConfirm: null
      });
      render();
      return;
    }

    openConfirm({
      title: `Change ${u.username} to ${nextRole}?`,
      text: roleChangeEffect(u, nextRole),
      confirmText: `Set as ${nextRole}`,
      onConfirm: () => {
        u.role = nextRole;
        showToast(`${u.username} is now ${nextRole}.`);
        render();
        if (state.mobileUserId === u.id && !$('us-detail-sheet').hidden) openMobileDetail(u);
      }
    });
  }

  function requestToggleActive(userId) {
    const u = state.users.find(x => x.id === userId);
    if (!u) return;

    if (u.active && u.role === 'Manager' && activeManagerCount() <= 1) {
      openConfirm({
        title: 'Cannot deactivate last Manager',
        text: `${u.username} is the only active Manager. Assign another Manager before deactivating this account.`,
        onConfirm: null
      });
      return;
    }

    if (u.active) {
      openConfirm({
        title: `Deactivate ${u.username}?`,
        text: 'They will no longer be able to sign in. You can reactivate them at any time.',
        confirmText: 'Deactivate',
        onConfirm: () => {
          u.active = false;
          showToast(`${u.username} deactivated.`);
          $('us-detail-sheet').hidden = true;
          render();
        }
      });
    } else {
      openConfirm({
        title: `Reactivate ${u.username}?`,
        text: 'They will regain access to sign in to MediTrack.',
        confirmText: 'Reactivate',
        onConfirm: () => {
          u.active = true;
          showToast(`${u.username} reactivated.`);
          $('us-detail-sheet').hidden = true;
          render();
        }
      });
    }
  }

  function openResetModal(userId) {
    const u = state.users.find(x => x.id === userId);
    if (!u) return;
    state.resetTargetId = u.id;
    $('us-reset-for').textContent = `Set a new password for ${u.username}.`;
    $('us-reset-pw').value = '';
    $('us-reset-error').hidden = true;
    $('us-reset-modal').hidden = false;
  }

  function openMobileDetail(u) {
    const current = CURRENT_USER_BY_ROLE[state.viewRole];
    const isSelf = current && u.username === current.username;
    state.mobileUserId = u.id;
    $('us-ds-title').textContent = u.username + (isSelf ? ' (You)' : '');
    $('us-ds-sub').textContent = `${u.dept}, ${u.active ? 'Active' : 'Inactive'}`;

    $('us-ds-body').innerHTML = `
      <label class="us-field">
        <span>Role</span>
        <select id="us-ds-role" class="us-input"${isSelf ? ' disabled' : ''}>
          ${['Manager', 'Senior Doctor', 'Staff'].map(r => `<option value="${r}"${u.role === r ? ' selected' : ''}>${r}</option>`).join('')}
        </select>
      </label>
      ${isSelf
        ? `<p class="us-sub" style="margin:0">You cannot change or deactivate your own signed-in account.</p>`
        : `
          <button type="button" class="us-btn-secondary" id="us-ds-reset">Reset password</button>
          <button type="button" class="us-btn-primary" id="us-ds-toggle">${u.active ? 'Deactivate user' : 'Reactivate user'}</button>
        `}
    `;

    const sel = $('us-ds-role');
    if (sel && !isSelf) {
      sel.addEventListener('change', e => requestRoleChange(u.id, e.target.value));
    }
    const rBtn = $('us-ds-reset');
    if (rBtn) rBtn.addEventListener('click', () => { $('us-detail-sheet').hidden = true; openResetModal(u.id); });
    const tBtn = $('us-ds-toggle');
    if (tBtn) tBtn.addEventListener('click', () => requestToggleActive(u.id));

    $('us-detail-sheet').hidden = false;
  }

  function render() {
    const cur = CURRENT_USER_BY_ROLE[state.viewRole];
    $('us-user-initials').textContent = cur.initials;
    $('us-user-name').textContent = cur.name;
    document.querySelectorAll('[data-viewrole]').forEach(b => b.classList.toggle('is-active', b.dataset.viewrole === state.viewRole));

    const allowed = state.viewRole === 'Manager';
    document.querySelectorAll('[data-nav-insights]').forEach(el => { el.hidden = state.viewRole === 'Staff'; });
    $('us-blocked').hidden = allowed;
    $('us-workspace').hidden = !allowed;
    if (!allowed) return;

    const total = state.users.length;
    const active = state.users.filter(u => u.active).length;
    const inactive = total - active;
    $('us-cnt-all').textContent = total;
    $('us-cnt-active').textContent = active;
    $('us-cnt-inactive').textContent = inactive;

    document.querySelectorAll('.us-pill').forEach(p => {
      const isA = p.dataset.status === state.statusFilter;
      p.classList.toggle('active', isA);
      p.setAttribute('aria-selected', String(isA));
    });

    const tbody = $('us-tbody');
    const mList = $('us-mobile-list');
    const tableWrap = $('us-table-wrap');
    const stateBox = $('us-state-box');

    if (state.viewState === 'loading') {
      stateBox.hidden = true;
      tableWrap.style.display = '';
      mList.style.display = '';
      tbody.innerHTML = Array.from({ length: 6 }).map(() => `
        <tr class="us-row">
          <td><span class="us-skel-bar" style="width:70%"></span></td>
          <td><span class="us-skel-bar" style="width:60%"></span></td>
          <td><span class="us-skel-bar" style="width:65%"></span></td>
          <td><span class="us-skel-bar" style="width:48%"></span></td>
          <td><span class="us-skel-bar" style="width:80%"></span></td>
        </tr>
      `).join('');
      mList.innerHTML = Array.from({ length: 5 }).map(() => `
        <div class="us-m-row"><span class="us-skel-bar" style="width:62%;margin-bottom:6px"></span><span class="us-skel-bar" style="width:42%"></span></div>
      `).join('');
      return;
    }

    if (state.viewState === 'error') {
      tableWrap.style.display = 'none';
      mList.style.display = 'none';
      stateBox.hidden = false;
      stateBox.innerHTML = `
        <h2 class="us-state-title">Failed to load users</h2>
        <p class="us-state-text">The server did not return the user list. Check your connection and retry.</p>
        <button type="button" class="us-btn-primary" id="us-retry">Retry</button>
      `;
      $('us-retry').addEventListener('click', () => { state.viewState = 'ready'; render(); });
      return;
    }

    const q = state.search.trim().toLowerCase();
    const filtered = state.users.filter(u => {
      if (state.statusFilter === 'active' && !u.active) return false;
      if (state.statusFilter === 'inactive' && u.active) return false;
      if (q && !`${u.username} ${u.role} ${u.dept}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!filtered.length) {
      tableWrap.style.display = 'none';
      mList.style.display = 'none';
      stateBox.hidden = false;
      stateBox.innerHTML = `
        <h2 class="us-state-title">${state.users.length ? 'No users match your filters' : 'No users yet'}</h2>
        <p class="us-state-text">${state.users.length ? 'Reset filters to see all accounts.' : 'Add the first user account to get started.'}</p>
        ${state.users.length
          ? `<button type="button" class="us-btn-secondary" id="us-reset-filters">Reset filters</button>`
          : `<button type="button" class="us-btn-primary" id="us-empty-add">Add user</button>`}
      `;
      const rf = $('us-reset-filters');
      if (rf) rf.addEventListener('click', () => { state.search = ''; $('us-search').value = ''; state.statusFilter = 'all'; render(); });
      const ea = $('us-empty-add');
      if (ea) ea.addEventListener('click', openAddModal);
      return;
    }

    stateBox.hidden = true;
    tableWrap.style.display = '';
    mList.style.display = '';

    tbody.innerHTML = filtered.map(u => {
      const isSelf = u.username === cur.username;
      return `
        <tr class="us-row">
          <td>
            <span class="us-username">${esc(u.username)}</span>
            ${isSelf ? '<span class="us-you-note">(You)</span>' : ''}
          </td>
          <td>
            ${isSelf
              ? `<span class="us-role-tag">${esc(u.role)}</span>`
              : `<select class="us-role-select" data-role-for="${u.id}" aria-label="Change role for ${esc(u.username)}">
                   ${['Manager', 'Senior Doctor', 'Staff'].map(r => `<option value="${r}"${u.role === r ? ' selected' : ''}>${r}</option>`).join('')}
                 </select>`}
          </td>
          <td>${esc(u.dept)}</td>
          <td><span class="us-status-text${u.active ? '' : ' is-inactive'}">${u.active ? 'Active' : 'Inactive'}</span></td>
          <td>
            ${isSelf
              ? `<span style="color:var(--ink-3)">—</span>`
              : `<div class="us-row-actions">
                   <button type="button" class="us-act-btn" data-reset="${u.id}">Reset</button>
                   <button type="button" class="us-act-btn" data-toggle="${u.id}">${u.active ? 'Deactivate' : 'Reactivate'}</button>
                 </div>`}
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('[data-role-for]').forEach(sel => {
      sel.addEventListener('change', () => {
        const id = Number(sel.dataset.roleFor);
        const nextRole = sel.value;
        const orig = state.users.find(x => x.id === id);
        if (orig) sel.value = orig.role; // revert visually until confirmed
        requestRoleChange(id, nextRole);
      });
    });
    tbody.querySelectorAll('[data-reset]').forEach(b => b.addEventListener('click', () => openResetModal(Number(b.dataset.reset))));
    tbody.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => requestToggleActive(Number(b.dataset.toggle))));

    // Mobile two-line rows
    mList.innerHTML = filtered.map(u => {
      const isSelf = u.username === cur.username;
      return `
        <button type="button" class="us-m-row" data-open-user="${u.id}">
          <span class="us-m-line1">
            <span class="us-username">${esc(u.username)}${isSelf ? ' (You)' : ''}</span>
            <span class="us-role-tag">${esc(u.role)}</span>
          </span>
          <span class="us-m-line2">
            <span>${esc(u.dept)}</span>
            <span>${u.active ? 'Active' : 'Inactive'}</span>
          </span>
        </button>
      `;
    }).join('');
    mList.querySelectorAll('[data-open-user]').forEach(btn => {
      btn.addEventListener('click', () => {
        const u = state.users.find(x => x.id === Number(btn.dataset.openUser));
        if (u) openMobileDetail(u);
      });
    });
  }

  function openAddModal() {
    $('us-new-username').value = '';
    $('us-new-role').value = 'Staff';
    $('us-add-error').hidden = true;
    $('us-temp-pw-wrap').hidden = true;
    $('us-add-submit').disabled = false;
    $('us-add-modal').hidden = false;
    $('us-new-username').focus();
  }

  // Populate departments
  $('us-new-dept').innerHTML = DEPARTMENTS.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('');

  // Wire events
  $('us-search').addEventListener('input', e => { state.search = e.target.value; render(); });
  document.querySelectorAll('.us-pill').forEach(p => {
    p.addEventListener('click', () => { state.statusFilter = p.dataset.status; render(); });
  });

  $('us-open-add').addEventListener('click', openAddModal);
  $('us-add-close').addEventListener('click', () => { $('us-add-modal').hidden = true; });
  $('us-add-cancel').addEventListener('click', () => { $('us-add-modal').hidden = true; });
  $('us-add-modal').addEventListener('click', e => { if (e.target.id === 'us-add-modal') $('us-add-modal').hidden = true; });

  $('us-add-form').addEventListener('submit', e => {
    e.preventDefault();
    const un = $('us-new-username').value.trim();
    const errEl = $('us-add-error');
    if (un.length < 3) {
      errEl.textContent = 'Username must be at least 3 characters.';
      errEl.hidden = false;
      return;
    }
    if (state.users.some(u => u.username.toLowerCase() === un.toLowerCase())) {
      errEl.textContent = `Username "${un}" already exists.`;
      errEl.hidden = false;
      return;
    }
    errEl.hidden = true;
    const tempPw = 'Tmp' + Math.random().toString(36).slice(2, 8) + '!';
    state.users.push({
      id: Date.now(),
      username: un,
      role: $('us-new-role').value,
      dept: $('us-new-dept').value,
      active: true
    });
    $('us-temp-pw-box').textContent = tempPw;
    $('us-temp-pw-wrap').hidden = false;
    $('us-add-submit').disabled = true;
    showToast(`Created ${un}. Share the temporary password once.`);
    render();
  });

  $('us-copy-pw').addEventListener('click', () => {
    const pw = $('us-temp-pw-box').textContent;
    if (navigator.clipboard) navigator.clipboard.writeText(pw).catch(() => {});
    showToast('Temporary password copied.');
  });

  $('us-confirm-close').addEventListener('click', closeConfirm);
  $('us-confirm-cancel').addEventListener('click', closeConfirm);
  $('us-confirm-modal').addEventListener('click', e => { if (e.target.id === 'us-confirm-modal') closeConfirm(); });
  $('us-confirm-ok').addEventListener('click', () => {
    const fn = state.confirmAction;
    closeConfirm();
    if (fn) fn();
  });

  $('us-reset-close').addEventListener('click', () => { $('us-reset-modal').hidden = true; });
  $('us-reset-cancel').addEventListener('click', () => { $('us-reset-modal').hidden = true; });
  $('us-reset-form').addEventListener('submit', e => {
    e.preventDefault();
    const pw = $('us-reset-pw').value;
    if (pw.length < 6) {
      $('us-reset-error').textContent = 'Password must be at least 6 characters.';
      $('us-reset-error').hidden = false;
      return;
    }
    $('us-reset-modal').hidden = true;
    showToast('Password reset successfully.');
  });

  $('us-ds-close').addEventListener('click', () => { $('us-detail-sheet').hidden = true; });
  $('us-detail-sheet').addEventListener('click', e => { if (e.target.id === 'us-detail-sheet') $('us-detail-sheet').hidden = true; });

  const openMenu = () => { $('us-menu-overlay').hidden = false; };
  const closeMenu = () => { $('us-menu-overlay').hidden = true; };
  $('us-btn-user').addEventListener('click', openMenu);
  $('us-btn-menu').addEventListener('click', openMenu);
  $('us-menu-close').addEventListener('click', closeMenu);
  $('us-menu-overlay').addEventListener('click', e => { if (e.target.id === 'us-menu-overlay') closeMenu(); });
  $('us-btn-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('us-menu-theme').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  document.querySelectorAll('[data-viewrole]').forEach(btn => {
    btn.addEventListener('click', () => { state.viewRole = btn.dataset.viewrole; closeMenu(); render(); });
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeConfirm();
      closeMenu();
      $('us-add-modal').hidden = true;
      $('us-reset-modal').hidden = true;
      $('us-detail-sheet').hidden = true;
    }
  });

  applyTheme(state.theme);
  render();
})();
