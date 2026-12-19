/* ============================================================
   MediTrack — Login View (#/login)
   Reuses exact Linoleum and Ink split architectural plan layout.
   ============================================================ */

(function () {
  window.MEDI_VIEWS = window.MEDI_VIEWS || {};
  const store = window.MEDI_STORE;
  const ui = window.MEDI_UI;

  window.MEDI_VIEWS.login = function mountLogin(root) {
    const s = store.getState();

    root.innerHTML = `
      <main class="lg-shell">
        <section class="lg-plan-pane" aria-label="MediTrack ward overview illustration">
          <div class="lg-pane-top">
            <div class="lg-brand-block">
              <div class="lg-brand">
                <span class="brand-mark" aria-hidden="true">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <rect x="2.5" y="2.5" width="19" height="19" rx="3" stroke="currentColor" stroke-width="2.2"></rect>
                    <path d="M12 7v10M7 12h10" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"></path>
                  </svg>
                </span>
                <span class="lg-brand-name">MediTrack</span>
              </div>
              <p class="lg-tagline">Know where every device is, how it's used, and what needs attention.</p>
            </div>
            <button type="button" class="lg-theme-btn lg-mobile-theme" id="lg-theme-mobile" aria-label="Toggle theme">
              <svg width="18" height="18"><use href="${s.theme === 'dark' ? '#i-sun' : '#i-moon'}"></use></svg>
            </button>
          </div>

          <div class="lg-plan-frame">
            <svg class="lg-plan-svg" viewBox="0 0 420 280" role="img" aria-label="Ward plan with two beds and two devices: ICU-001 Ready and ICU-003 In use" xmlns="http://www.w3.org/2000/svg">
              <rect x="12" y="196" width="396" height="58" fill="var(--corridor)"></rect>
              <rect x="12" y="12" width="192" height="184" fill="var(--room)" stroke="var(--wall)" stroke-width="3"></rect>
              <rect x="24" y="14" width="168" height="12" rx="1" fill="var(--headwall)" stroke="var(--ink-3)" stroke-width="0.9"></rect>
              <circle cx="62" cy="20" r="2.2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="0.8"></circle>
              <circle cx="108" cy="20" r="2.2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="0.8"></circle>
              <circle cx="154" cy="20" r="2.2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="0.8"></circle>
              <line x1="88" y1="196" x2="128" y2="196" stroke="var(--corridor)" stroke-width="6"></line>
              <text x="26" y="50" font-family="Atkinson Hyperlegible Next, sans-serif" font-size="14" font-weight="700" fill="var(--ink)">Bed 1</text>
              <rect x="64" y="64" width="88" height="58" rx="4" fill="none" stroke="var(--ink-3)" stroke-width="1.4" stroke-dasharray="5 4"></rect>
              <rect x="84" y="71" width="48" height="13" rx="2" fill="none" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="3 3"></rect>
              <rect x="48" y="140" width="120" height="34" rx="4" fill="var(--room)" stroke="var(--st-ready)" stroke-width="1.75" stroke-dasharray="4 3"></rect>
              <circle cx="66" cy="157" r="7" fill="var(--room)" stroke="var(--st-ready)" stroke-width="2"></circle>
              <path d="M62.5 157.2l2.3 2.3 4.8-4.8" fill="none" stroke="var(--st-ready)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"></path>
              <text x="80" y="162" font-family="Atkinson Hyperlegible Mono, ui-monospace, monospace" font-size="12.5" font-weight="700" fill="var(--ink-2)">ICU-001</text>

              <rect x="216" y="12" width="192" height="184" fill="var(--room)" stroke="var(--wall)" stroke-width="3"></rect>
              <rect x="228" y="14" width="168" height="12" rx="1" fill="var(--headwall)" stroke="var(--ink-3)" stroke-width="0.9"></rect>
              <circle cx="266" cy="20" r="2.2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="0.8"></circle>
              <circle cx="312" cy="20" r="2.2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="0.8"></circle>
              <circle cx="358" cy="20" r="2.2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="0.8"></circle>
              <line x1="292" y1="196" x2="332" y2="196" stroke="var(--corridor)" stroke-width="6"></line>
              <text x="230" y="50" font-family="Atkinson Hyperlegible Next, sans-serif" font-size="14" font-weight="700" fill="var(--ink)">Bed 2</text>
              <rect x="268" y="64" width="88" height="58" rx="4" fill="var(--fixture)" stroke="var(--ink-2)" stroke-width="1.5"></rect>
              <rect x="288" y="71" width="48" height="13" rx="2" fill="var(--room)" stroke="var(--ink-3)" stroke-width="1"></rect>
              <line x1="274" y1="96" x2="350" y2="96" stroke="var(--ink-3)" stroke-width="1"></line>
              <rect x="252" y="140" width="120" height="34" rx="4" fill="var(--room)" stroke="var(--st-inuse)" stroke-width="2"></rect>
              <rect x="263" y="149.5" width="15" height="15" rx="3" fill="var(--st-inuse)"></rect>
              <circle cx="270.5" cy="157" r="4.1" fill="none" stroke="var(--on-inuse)" stroke-width="1.3"></circle>
              <path d="M270.5 154.5V157l1.8 1.2" fill="none" stroke="var(--on-inuse)" stroke-width="1.3" stroke-linecap="round"></path>
              <text x="284" y="162" font-family="Atkinson Hyperlegible Mono, ui-monospace, monospace" font-size="12.5" font-weight="700" fill="var(--ink)">ICU-003</text>

              <text x="24" y="230" font-family="Atkinson Hyperlegible Next, sans-serif" font-size="12" font-weight="600" fill="var(--ink-3)">Corridor</text>
              <circle cx="268" cy="225" r="5" fill="var(--room)" stroke="var(--st-ready)" stroke-width="1.8"></circle>
              <text x="279" y="229" font-family="Atkinson Hyperlegible Next, sans-serif" font-size="12" font-weight="600" fill="var(--ink-2)">Ready</text>
              <rect x="330" y="220" width="11" height="11" rx="2.5" fill="var(--st-inuse)"></rect>
              <text x="347" y="229" font-family="Atkinson Hyperlegible Next, sans-serif" font-size="12" font-weight="600" fill="var(--ink-2)">In use</text>
            </svg>
          </div>
        </section>

        <section class="lg-form-pane" aria-label="Sign in form">
          <div class="lg-form-topbar">
            <button type="button" class="lg-theme-btn" id="lg-theme-desktop" aria-label="Toggle theme">
              <svg width="18" height="18"><use href="${s.theme === 'dark' ? '#i-sun' : '#i-moon'}"></use></svg>
            </button>
          </div>

          <div class="lg-form-wrap">
            <h1 class="lg-title" id="lg-heading">Sign in</h1>

            <div class="lg-offline" id="lg-offline" role="alert" hidden>
              <svg width="18" height="18" aria-hidden="true"><use href="#i-wifi-off"></use></svg>
              <span>You're offline. Reconnect to sign in.</span>
            </div>

            <form id="lg-login-form" novalidate>
              <div class="lg-field">
                <label class="lg-label" for="login-hospital-slug">Hospital code <span class="lg-opt">(optional)</span></label>
                <input id="login-hospital-slug" name="hospital_slug" class="lg-input" type="text" placeholder="Auto-detect or enter hospital code" autocomplete="organization" autocapitalize="none" autocorrect="off" spellcheck="false">
              </div>

              <div class="lg-field">
                <label class="lg-label" for="login-username">Username</label>
                <input id="login-username" name="username" class="lg-input" type="text" placeholder="dr.rao, dr.mehta, or nurse.priya" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" aria-describedby="err-username">
                <p class="lg-err" id="err-username" role="alert" hidden></p>
              </div>

              <div class="lg-field">
                <label class="lg-label" for="login-password">Password</label>
                <div class="lg-pw-wrap">
                  <input id="login-password" name="password" class="lg-input" type="password" placeholder="Enter password" autocomplete="current-password" aria-describedby="err-password">
                  <button type="button" class="lg-pw-toggle" id="lg-pw-toggle" aria-pressed="false" aria-label="Show password">Show</button>
                </div>
                <p class="lg-err" id="err-password" role="alert" hidden></p>
              </div>

              <button type="submit" class="lg-submit" id="lg-submit-btn">Sign in</button>
            </form>

            <form id="lg-onboard-form" novalidate hidden>
              <div class="lg-field">
                <label class="lg-label" for="onboard-hospital-name">Hospital name</label>
                <input id="onboard-hospital-name" class="lg-input" type="text" placeholder="St. Jude Medical Center">
              </div>
              <div class="lg-field">
                <label class="lg-label" for="onboard-hospital-slug">Hospital code</label>
                <input id="onboard-hospital-slug" class="lg-input" type="text" placeholder="st-jude-medical" autocapitalize="none" autocorrect="off" spellcheck="false">
              </div>
              <div class="lg-field">
                <label class="lg-label" for="onboard-admin-username">Manager username</label>
                <input id="onboard-admin-username" class="lg-input" type="text" placeholder="Create admin username" autocapitalize="none" autocorrect="off" spellcheck="false">
              </div>
              <div class="lg-field">
                <label class="lg-label" for="onboard-admin-password">Manager password</label>
                <div class="lg-pw-wrap">
                  <input id="onboard-admin-password" class="lg-input" type="password" placeholder="At least 6 characters" autocomplete="new-password">
                  <button type="button" class="lg-pw-toggle" id="lg-ob-pw-toggle" aria-pressed="false" aria-label="Show password">Show</button>
                </div>
              </div>
              <p class="lg-err" id="err-onboard" role="alert" hidden></p>
              <button type="submit" class="lg-submit" id="lg-onboard-btn">Create hospital workspace</button>
            </form>

            <div class="lg-footer">
              <button type="button" class="lg-link-btn" id="lg-toggle-onboard">New hospital? Register workspace</button>
              <span class="lg-footer-note">Authorized hospital staff only</span>
            </div>
          </div>
        </section>
      </main>
    `;

    const q = sel => root.querySelector(sel);

    function syncThemeIcons() {
      const href = store.getState().theme === 'dark' ? '#i-sun' : '#i-moon';
      q('#lg-theme-desktop use').setAttribute('href', href);
      q('#lg-theme-mobile use').setAttribute('href', href);
    }

    function clearErrors() {
      ['#login-username', '#login-password'].forEach(sel => {
        const el = q(sel);
        el.classList.remove('is-invalid');
        el.removeAttribute('aria-invalid');
      });
      ['#err-username', '#err-password', '#err-onboard'].forEach(sel => {
        const el = q(sel);
        el.textContent = '';
        el.hidden = true;
      });
    }

    function setErr(inputSel, errSel, msg) {
      if (inputSel) {
        q(inputSel).classList.add('is-invalid');
        q(inputSel).setAttribute('aria-invalid', 'true');
      }
      q(errSel).textContent = msg;
      q(errSel).hidden = false;
    }

    function wirePw(btnSel, inputSel) {
      q(btnSel).addEventListener('click', () => {
        const inp = q(inputSel);
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        q(btnSel).textContent = show ? 'Hide' : 'Show';
        q(btnSel).setAttribute('aria-pressed', String(show));
        q(btnSel).setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    }

    wirePw('#lg-pw-toggle', '#login-password');
    wirePw('#lg-ob-pw-toggle', '#onboard-admin-password');

    q('#lg-theme-desktop').addEventListener('click', () => { store.toggleTheme(); syncThemeIcons(); });
    q('#lg-theme-mobile').addEventListener('click', () => { store.toggleTheme(); syncThemeIcons(); });

    let onboardOpen = false;
    q('#lg-toggle-onboard').addEventListener('click', () => {
      clearErrors();
      onboardOpen = !onboardOpen;
      q('#lg-login-form').hidden = onboardOpen;
      q('#lg-onboard-form').hidden = !onboardOpen;
      q('#lg-heading').textContent = onboardOpen ? 'Register workspace' : 'Sign in';
      q('#lg-toggle-onboard').textContent = onboardOpen
        ? 'Already have a workspace? Sign in'
        : 'New hospital? Register workspace';
    });

    q('#lg-login-form').addEventListener('submit', e => {
      e.preventDefault();
      clearErrors();
      const username = q('#login-username').value.trim();
      const password = q('#login-password').value;
      const res = store.login(username, password);
      if (!res.ok) {
        setErr(res.field === 'username' ? '#login-username' : '#login-password',
          res.field === 'username' ? '#err-username' : '#err-password', res.error);
        q(res.field === 'username' ? '#login-username' : '#login-password').focus();
        return;
      }
      ui.showToast(`Signed in as ${res.user.name} (${res.user.role}).`);
      window.MEDI_APP.navigate('#/map', { replace: true });
    });

    q('#lg-onboard-form').addEventListener('submit', e => {
      e.preventDefault();
      clearErrors();
      const res = store.registerWorkspace({
        name: q('#onboard-hospital-name').value,
        slug: q('#onboard-hospital-slug').value,
        username: q('#onboard-admin-username').value,
        password: q('#onboard-admin-password').value
      });
      if (!res.ok) {
        setErr(null, '#err-onboard', res.error);
        return;
      }
      ui.showToast(`Workspace created for ${res.user.name}.`);
      window.MEDI_APP.navigate('#/map', { replace: true });
    });

    const unsub = store.subscribe((_, evt) => {
      if (evt.type === 'theme') syncThemeIcons();
    });

    return () => unsub();
  };
})();
