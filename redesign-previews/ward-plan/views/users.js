/* ============================================================
   MediTrack — Manage Users View (#/users)
   Manager-only access. Connected directly to shared store.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const { DEPARTMENTS } = window.WARD_DATA;
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;
  const { esc, showToast } = ui;

  window.MEDI_VIEWS.users = function mountUsers(root) {
    let statusFilter = 'all';
    let search = '';
    let confirmAction = null;
    let resetTargetId = null;

    root.innerHTML = `
      <div class="us-main">
        <section class="us-blocked" id="us-blocked" hidden aria-label="Access restricted">
          <span class="us-blocked-icon" aria-hidden="true">
            <svg width="26" height="26"><use href="#i-lock"></use></svg>
          </span>
          <h1 class="us-blocked-title">User management is for managers.</h1>
          <p class="us-blocked-sub">Return to the floor map to locate or request equipment.</p>
          <button type="button" class="us-btn-primary" id="us-go-map">Go to Floor Map</button>
        </section>

        <section id="us-workspace">
          <div class="us-page-head">
            <div>
              <h1 class="us-title">Users</h1>
              <p class="us-sub">Accounts use usernames and one-time temporary passwords (no email stored).</p>
            </div>
            <button type="button" class="us-btn-primary" id="us-open-add">
              <svg width="17" height="17"><use href="#i-plus"></use></svg>
              <span>Add user</span>
            </button>
          </div>

          <div class="us-grid">
            <div class="us-left-col">
              <div class="us-toolbar">
                <input type="text" id="us-search" class="us-input" placeholder="Search username, role, or department" aria-label="Search users">
                <div class="us-status-pills" role="tablist" aria-label="Filter users by status">
                  <button type="button" class="us-pill active" data-status="all" role="tab" aria-selected="true">All <span id="us-cnt-all">0</span></button>
                  <button type="button" class="us-pill" data-status="active" role="tab" aria-selected="false">Active <span id="us-cnt-active">0</span></button>
                  <button type="button" class="us-pill" data-status="inactive" role="tab" aria-selected="false">Inactive <span id="us-cnt-inactive">0</span></button>
                </div>
              </div>

              <div class="us-table-wrap us-desktop-only" id="us-table-wrap">
                <table class="us-table" aria-label="Hospital user accounts">
                  <thead>
                    <tr>
                      <th class="col-user">Username</th>
                      <th class="col-role">Role</th>
                      <th class="col-dept">Department</th>
                      <th class="col-status">Status</th>
                      <th class="col-actions">Actions</th>
                    </tr>
                  </thead>
                  <tbody id="us-tbody"></tbody>
                </table>
              </div>

              <div class="us-mobile-list us-mobile-only" id="us-mobile-list"></div>
              <div class="us-state-box" id="us-state-box" hidden></div>
            </div>

            <aside class="us-matrix-card" aria-label="What each role can do">
              <h2 class="us-matrix-title">What each role can do</h2>
              <div class="us-matrix-list">
                <div class="us-matrix-row">
                  <span class="us-role-tag">Manager</span>
                  <p class="us-matrix-desc">Approve or reject requests, edit condition, audit log, users, daily and weekly insights. Cannot submit requests.</p>
                </div>
                <div class="us-matrix-row">
                  <span class="us-role-tag">Senior Doctor</span>
                  <p class="us-matrix-desc">Submit and approve other people's requests, audit log, daily insights.</p>
                </div>
                <div class="us-matrix-row">
                  <span class="us-role-tag">Staff</span>
                  <p class="us-matrix-desc">Locate, scan, check out, and submit requests. Approvals are handled by Senior Doctors and Managers.</p>
                </div>
              </div>
            </aside>
          </div>
        </section>
      </div>

      <div class="us-overlay" id="us-add-modal" hidden>
        <div class="us-dialog" role="dialog" aria-modal="true" aria-labelledby="us-add-title">
          <div class="us-dialog-head">
            <h2 id="us-add-title" class="us-dialog-title">Add user</h2>
            <button type="button" class="icon-btn" id="us-add-close" aria-label="Close add user">
              <svg width="20" height="20"><use href="#i-close"></use></svg>
            </button>
          </div>
          <form class="us-dialog-body" id="us-add-form" novalidate>
            <label class="us-field">
              <span>Username</span>
              <input type="text" id="us-new-username" class="us-input" placeholder="nurse.kiran" autocomplete="off">
            </label>
            <label class="us-field">
              <span>Role</span>
              <select id="us-new-role" class="us-input">
                <option value="Staff">Staff</option>
                <option value="Senior Doctor">Senior Doctor</option>
                <option value="Manager">Manager</option>
              </select>
            </label>
            <label class="us-field">
              <span>Department</span>
              <select id="us-new-dept" class="us-input">
                ${DEPARTMENTS.map(d => `<option value="${esc(d)}">${esc(d)}</option>`).join('')}
              </select>
            </label>
            <p class="us-form-error" id="us-add-error" role="alert" hidden></p>
            <div class="us-temp-pw" id="us-temp-pw-wrap" hidden>
              <div class="us-temp-label">Share this password once. It will not be shown again.</div>
              <div class="us-temp-row">
                <span class="us-temp-code mono" id="us-temp-pw-box"></span>
                <button type="button" class="us-btn-secondary" id="us-copy-pw">
                  <svg width="15" height="15"><use href="#i-copy"></use></svg>
                  <span>Copy</span>
                </button>
              </div>
            </div>
            <div class="us-dialog-foot">
              <button type="button" class="us-btn-secondary" id="us-add-cancel">Cancel</button>
              <button type="submit" class="us-btn-primary" id="us-add-submit">Create user</button>
            </div>
          </form>
        </div>
      </div>

      <div class="us-overlay" id="us-confirm-modal" hidden>
        <div class="us-dialog" role="dialog" aria-modal="true" aria-labelledby="us-confirm-title">
          <div class="us-dialog-head">
            <h2 id="us-confirm-title" class="us-dialog-title">Confirm change</h2>
            <button type="button" class="icon-btn" id="us-confirm-close" aria-label="Close confirmation">
              <svg width="20" height="20"><use href="#i-close"></use></svg>
            </button>
          </div>
          <div class="us-dialog-body">
            <p class="us-confirm-text" id="us-confirm-text"></p>
            <div class="us-dialog-foot">
              <button type="button" class="us-btn-secondary" id="us-confirm-cancel">Cancel</button>
              <button type="button" class="us-btn-primary" id="us-confirm-ok">Confirm</button>
            </div>
          </div>
        </div>
      </div>

      <div class="us-overlay" id="us-reset-modal" hidden>
        <div class="us-dialog" role="dialog" aria-modal="true" aria-labelledby="us-reset-title">
          <div class="us-dialog-head">
            <h2 id="us-reset-title" class="us-dialog-title">Reset password</h2>
            <button type="button" class="icon-btn" id="us-reset-close" aria-label="Close reset password">
              <svg width="20" height="20"><use href="#i-close"></use></svg>
            </button>
          </div>
          <form class="us-dialog-body" id="us-reset-form" novalidate>
            <p class="us-confirm-text" id="us-reset-for"></p>
            <label class="us-field">
              <span>New password (at least 6 characters)</span>
              <input type="password" id="us-reset-pw" class="us-input" autocomplete="new-password">
            </label>
            <p class="us-form-error" id="us-reset-error" role="alert" hidden></p>
            <div class="us-dialog-foot">
              <button type="button" class="us-btn-secondary" id="us-reset-cancel">Cancel</button>
              <button type="submit" class="us-btn-primary">Reset password</button>
            </div>
          </form>
        </div>
      </div>

      <div class="us-overlay us-overlay-bottom" id="us-detail-sheet" hidden>
        <div class="us-sheet" role="dialog" aria-modal="true" aria-labelledby="us-ds-title">
          <div class="us-sheet-grab" aria-hidden="true"><span></span></div>
          <div class="us-dialog-head">
            <div>
              <h2 id="us-ds-title" class="us-dialog-title"></h2>
              <p class="us-sub" id="us-ds-sub" style="margin:0"></p>
            </div>
            <button type="button" class="icon-btn" id="us-ds-close" aria-label="Close user details">
              <svg width="20" height="20"><use href="#i-close"></use></svg>
            </button>
          </div>
          <div class="us-dialog-body" id="us-ds-body"></div>
        </div>
      </div>
    `;

    const q = sel => root.querySelector(sel);

    function openConfirm({ title, text, confirmText = 'Confirm', onConfirm }) {
      q('#us-confirm-title').textContent = title;
      q('#us-confirm-text').textContent = text;
      q('#us-confirm-ok').textContent = confirmText;
      q('#us-confirm-ok').hidden = !onConfirm;
      q('#us-confirm-cancel').textContent = onConfirm ? 'Cancel' : 'Close';
      confirmAction = onConfirm || null;
      q('#us-confirm-modal').hidden = false;
    }

    function closeConfirm() {
      q('#us-confirm-modal').hidden = true;
      confirmAction = null;
    }

    function roleChangeEffect(user, nextRole) {
      const n = user.username;
      if (user.role === 'Manager' && nextRole === 'Senior Doctor') {
        return `${n} will lose access to Manage Users, condition editing, and weekly analysis, and can now submit requests.`;
      }
      if (user.role === 'Manager' && nextRole === 'Staff') {
        return `${n} will no longer see the audit log, Manage Users, or Insights, and can now submit requests.`;
      }
      if (user.role === 'Senior Doctor' && nextRole === 'Staff') {
        return `${n} will no longer see the audit log or daily insights.`;
      }
      if (user.role === 'Senior Doctor' && nextRole === 'Manager') {
        return `${n} will gain access to Manage Users, condition editing, and weekly analysis, and will no longer be able to submit requests.`;
      }
      if (user.role === 'Staff' && nextRole === 'Senior Doctor') {
        return `${n} will gain access to the audit log and daily insights.`;
      }
      return `${n} will gain access to the audit log, Manage Users, condition editing, and weekly analysis, and will no longer be able to submit requests.`;
    }

    function requestRoleChange(userId, nextRole) {
      const u = store.getState().users.find(x => x.id === userId);
      if (!u || u.role === nextRole) return;
      const mgrCount = store.getState().users.filter(x => x.role === 'Manager' && x.active).length;
      if (u.role === 'Manager' && u.active && mgrCount <= 1) {
        openConfirm({
          title: 'Cannot change last Manager',
          text: `${u.username} is the only active Manager. Assign another Manager before changing this role.`,
          onConfirm: null
        });
        return;
      }
      openConfirm({
        title: `Change ${u.username} to ${nextRole}?`,
        text: roleChangeEffect(u, nextRole),
        confirmText: `Set as ${nextRole}`,
        onConfirm: () => {
          const res = store.changeUserRole(userId, nextRole);
          if (!res.ok) showToast(res.error);
          else showToast(`${u.username} is now ${nextRole}.`);
          render();
        }
      });
    }

    function requestToggleActive(userId) {
      const u = store.getState().users.find(x => x.id === userId);
      if (!u) return;
      const mgrCount = store.getState().users.filter(x => x.role === 'Manager' && x.active).length;
      if (u.active && u.role === 'Manager' && mgrCount <= 1) {
        openConfirm({
          title: 'Cannot deactivate last Manager',
          text: `${u.username} is the only active Manager. Assign another Manager before deactivating this account.`,
          onConfirm: null
        });
        return;
      }
      openConfirm({
        title: u.active ? `Deactivate ${u.username}?` : `Reactivate ${u.username}?`,
        text: u.active
          ? 'They will no longer be able to sign in. You can reactivate them at any time.'
          : 'They will regain access to sign in to MediTrack.',
        confirmText: u.active ? 'Deactivate' : 'Reactivate',
        onConfirm: () => {
          const res = store.toggleUserActive(userId);
          if (!res.ok) showToast(res.error);
          else showToast(`${u.username} ${u.active ? 'reactivated' : 'deactivated'}.`);
          q('#us-detail-sheet').hidden = true;
          render();
        }
      });
    }

    function openResetModal(userId) {
      const u = store.getState().users.find(x => x.id === userId);
      if (!u) return;
      resetTargetId = u.id;
      q('#us-reset-for').textContent = `Set a new password for ${u.username}.`;
      q('#us-reset-pw').value = '';
      q('#us-reset-error').hidden = true;
      q('#us-reset-modal').hidden = false;
    }

    function openAddModal() {
      q('#us-new-username').value = '';
      q('#us-new-role').value = 'Staff';
      q('#us-add-error').hidden = true;
      q('#us-temp-pw-wrap').hidden = true;
      q('#us-add-submit').disabled = false;
      q('#us-add-modal').hidden = false;
      q('#us-new-username').focus();
    }

    function openMobileDetail(u) {
      const cur = store.getState().user;
      const isSelf = u.username === cur.username;
      q('#us-ds-title').textContent = u.username + (isSelf ? ' (You)' : '');
      q('#us-ds-sub').textContent = `${u.dept}, ${u.active ? 'Active' : 'Inactive'}`;
      q('#us-ds-body').innerHTML = `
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
      const sel = q('#us-ds-role');
      if (sel && !isSelf) sel.addEventListener('change', e => requestRoleChange(u.id, e.target.value));
      const rb = q('#us-ds-reset');
      if (rb) rb.addEventListener('click', () => { q('#us-detail-sheet').hidden = true; openResetModal(u.id); });
      const tb = q('#us-ds-toggle');
      if (tb) tb.addEventListener('click', () => requestToggleActive(u.id));
      q('#us-detail-sheet').hidden = false;
    }

    function render() {
      const s = store.getState();
      const allowed = store.canViewUsers();
      q('#us-blocked').hidden = allowed;
      q('#us-workspace').hidden = !allowed;
      if (!allowed) return;

      const total = s.users.length;
      const active = s.users.filter(u => u.active).length;
      q('#us-cnt-all').textContent = total;
      q('#us-cnt-active').textContent = active;
      q('#us-cnt-inactive').textContent = total - active;

      root.querySelectorAll('.us-pill').forEach(p => {
        const isA = p.dataset.status === statusFilter;
        p.classList.toggle('active', isA);
        p.setAttribute('aria-selected', String(isA));
      });

      const term = search.trim().toLowerCase();
      const filtered = s.users.filter(u => {
        if (statusFilter === 'active' && !u.active) return false;
        if (statusFilter === 'inactive' && u.active) return false;
        if (term && !`${u.username} ${u.role} ${u.dept}`.toLowerCase().includes(term)) return false;
        return true;
      });

      if (!filtered.length) {
        q('#us-table-wrap').style.display = 'none';
        q('#us-mobile-list').style.display = 'none';
        q('#us-state-box').hidden = false;
        q('#us-state-box').innerHTML = `
          <h2 class="us-state-title">No users match your filters</h2>
          <p class="us-state-text">Reset filters to see all accounts.</p>
          <button type="button" class="us-btn-secondary" id="us-reset-filters">Reset filters</button>
        `;
        q('#us-reset-filters').addEventListener('click', () => {
          search = '';
          q('#us-search').value = '';
          statusFilter = 'all';
          render();
        });
        return;
      }

      q('#us-state-box').hidden = true;
      q('#us-table-wrap').style.display = '';
      q('#us-mobile-list').style.display = '';

      q('#us-tbody').innerHTML = filtered.map(u => {
        const isSelf = u.username === s.user.username;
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

      q('#us-tbody').querySelectorAll('[data-role-for]').forEach(sel => {
        sel.addEventListener('change', () => {
          const id = Number(sel.dataset.roleFor);
          const nextRole = sel.value;
          const orig = s.users.find(x => x.id === id);
          if (orig) sel.value = orig.role;
          requestRoleChange(id, nextRole);
        });
      });
      q('#us-tbody').querySelectorAll('[data-reset]').forEach(b => b.addEventListener('click', () => openResetModal(Number(b.dataset.reset))));
      q('#us-tbody').querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', () => requestToggleActive(Number(b.dataset.toggle))));

      q('#us-mobile-list').innerHTML = filtered.map(u => {
        const isSelf = u.username === s.user.username;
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
      q('#us-mobile-list').querySelectorAll('[data-open-user]').forEach(btn => {
        btn.addEventListener('click', () => {
          const u = s.users.find(x => x.id === Number(btn.dataset.openUser));
          if (u) openMobileDetail(u);
        });
      });
    }

    q('#us-go-map').addEventListener('click', () => window.MEDI_APP.navigate('#/map'));
    q('#us-search').addEventListener('input', e => { search = e.target.value; render(); });
    root.querySelectorAll('.us-pill').forEach(p => p.addEventListener('click', () => { statusFilter = p.dataset.status; render(); }));
    q('#us-open-add').addEventListener('click', openAddModal);
    q('#us-add-close').addEventListener('click', () => { q('#us-add-modal').hidden = true; });
    q('#us-add-cancel').addEventListener('click', () => { q('#us-add-modal').hidden = true; });
    q('#us-add-modal').addEventListener('click', e => { if (e.target.id === 'us-add-modal') q('#us-add-modal').hidden = true; });
    q('#us-add-form').addEventListener('submit', e => {
      e.preventDefault();
      const res = store.addUser({
        username: q('#us-new-username').value,
        role: q('#us-new-role').value,
        dept: q('#us-new-dept').value
      });
      if (!res.ok) {
        q('#us-add-error').textContent = res.error;
        q('#us-add-error').hidden = false;
        return;
      }
      q('#us-add-error').hidden = true;
      q('#us-temp-pw-box').textContent = res.tempPw;
      q('#us-temp-pw-wrap').hidden = false;
      q('#us-add-submit').disabled = true;
      showToast(`Created ${res.user.username}. Share the temporary password once.`);
      render();
    });
    q('#us-copy-pw').addEventListener('click', () => {
      const pw = q('#us-temp-pw-box').textContent;
      if (navigator.clipboard) navigator.clipboard.writeText(pw).catch(() => {});
      showToast('Temporary password copied.');
    });

    q('#us-confirm-close').addEventListener('click', closeConfirm);
    q('#us-confirm-cancel').addEventListener('click', closeConfirm);
    q('#us-confirm-modal').addEventListener('click', e => { if (e.target.id === 'us-confirm-modal') closeConfirm(); });
    q('#us-confirm-ok').addEventListener('click', () => {
      const fn = confirmAction;
      closeConfirm();
      if (fn) fn();
    });

    q('#us-reset-close').addEventListener('click', () => { q('#us-reset-modal').hidden = true; });
    q('#us-reset-cancel').addEventListener('click', () => { q('#us-reset-modal').hidden = true; });
    q('#us-reset-form').addEventListener('submit', e => {
      e.preventDefault();
      if (q('#us-reset-pw').value.length < 6) {
        q('#us-reset-error').textContent = 'Password must be at least 6 characters.';
        q('#us-reset-error').hidden = false;
        return;
      }
      q('#us-reset-modal').hidden = true;
      showToast('Password reset successfully.');
    });

    q('#us-ds-close').addEventListener('click', () => { q('#us-detail-sheet').hidden = true; });
    q('#us-detail-sheet').addEventListener('click', e => { if (e.target.id === 'us-detail-sheet') q('#us-detail-sheet').hidden = true; });

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'users' || evt.type === 'role' || evt.type === 'reset') render();
    });

    render();
    return () => unsub();
  };
})();
