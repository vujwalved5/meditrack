/* ============================================================
   MediTrack — Login Engine ("Linoleum and Ink")
   Keeps exact fields & flows from index.html + app.js:
     - Hospital code (optional)
     - Username
     - Password (with Show/Hide toggle)
     - Existing workspace registration toggle (onboard-form)
   NO sign-up, NO SSO, NO forgot password.
   ============================================================ */

(function () {
  const params = new URLSearchParams(window.location.search);
  const state = {
    theme: params.get('theme') || localStorage.getItem('meditrack_wardplan_theme') || 'light',
    offline: params.get('state') === 'offline' || !navigator.onLine,
    loading: params.get('state') === 'loading',
    showError: params.get('state') === 'error'
  };

  const $ = id => document.getElementById(id);

  let toastTimer = null;
  function showToast(msg) {
    const t = $('lg-toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
  }

  function applyTheme(next) {
    state.theme = next === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('meditrack_wardplan_theme', state.theme);
    const href = state.theme === 'dark' ? '#i-sun' : '#i-moon';
    $('lg-theme-icon-d').querySelector('use').setAttribute('href', href);
    $('lg-theme-icon-m').querySelector('use').setAttribute('href', href);
  }

  function clearFieldErrors() {
    ['login-username', 'login-password'].forEach(id => {
      $(id).classList.remove('is-invalid');
      $(id).removeAttribute('aria-invalid');
    });
    ['err-username', 'err-password', 'err-onboard'].forEach(id => {
      $(id).textContent = '';
      $(id).hidden = true;
    });
  }

  function setFieldError(inputId, errId, message) {
    if (inputId) {
      $(inputId).classList.add('is-invalid');
      $(inputId).setAttribute('aria-invalid', 'true');
    }
    $(errId).textContent = message;
    $(errId).hidden = false;
  }

  function syncOfflineUI() {
    $('lg-offline').hidden = !state.offline;
    $('lg-submit-btn').disabled = state.offline;
    $('lg-onboard-btn').disabled = state.offline;
  }

  function setLoading(isLoading) {
    const btn = $('lg-submit-btn');
    btn.disabled = isLoading || state.offline;
    btn.classList.toggle('is-loading', isLoading);
    btn.textContent = isLoading ? 'Signing in…' : 'Sign in';
  }

  // Toggle password visibility
  function wirePwToggle(btnId, inputId) {
    $(btnId).addEventListener('click', () => {
      const inp = $(inputId);
      const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      $(btnId).textContent = show ? 'Hide' : 'Show';
      $(btnId).setAttribute('aria-pressed', String(show));
      $(btnId).setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    });
  }

  wirePwToggle('lg-pw-toggle', 'login-password');
  wirePwToggle('lg-ob-pw-toggle', 'onboard-admin-password');

  // Theme toggles
  $('lg-theme-desktop').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));
  $('lg-theme-mobile').addEventListener('click', () => applyTheme(state.theme === 'dark' ? 'light' : 'dark'));

  // Toggle existing Register workspace flow
  let onboardOpen = false;
  $('lg-toggle-onboard').addEventListener('click', () => {
    clearFieldErrors();
    onboardOpen = !onboardOpen;
    $('lg-login-form').hidden = onboardOpen;
    $('lg-onboard-form').hidden = !onboardOpen;
    $('lg-heading').textContent = onboardOpen ? 'Register workspace' : 'Sign in';
    $('lg-toggle-onboard').textContent = onboardOpen
      ? 'Already have a workspace? Sign in'
      : 'New hospital? Register workspace';
  });

  // Sign in form submit
  $('lg-login-form').addEventListener('submit', e => {
    e.preventDefault();
    clearFieldErrors();
    if (state.offline) return;

    const username = $('login-username').value.trim();
    const password = $('login-password').value;

    let valid = true;
    if (!username) {
      setFieldError('login-username', 'err-username', 'Enter your username.');
      valid = false;
    }
    if (!password) {
      setFieldError('login-password', 'err-password', 'Enter your password.');
      valid = false;
    }
    if (!valid) return;

    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      // Prototype: simulate bad credentials when password is "wrong", otherwise succeed
      if (password === 'wrong') {
        setFieldError('login-password', 'err-password', 'Username or password is incorrect. Check them and try again.');
        $('login-password').focus();
      } else {
        showToast(`Signed in as ${username}.`);
      }
    }, 850);
  });

  // Hospital workspace registration submit
  $('lg-onboard-form').addEventListener('submit', e => {
    e.preventDefault();
    clearFieldErrors();
    if (state.offline) return;

    const name = $('onboard-hospital-name').value.trim();
    const slug = $('onboard-hospital-slug').value.trim();
    const user = $('onboard-admin-username').value.trim();
    const pw = $('onboard-admin-password').value;

    if (!name || !slug || !user || pw.length < 6) {
      setFieldError(null, 'err-onboard', 'Complete all fields and use a password of at least 6 characters.');
      return;
    }
    showToast(`Workspace "${name}" created.`);
  });

  window.addEventListener('online', () => { state.offline = false; syncOfflineUI(); });
  window.addEventListener('offline', () => { state.offline = true; syncOfflineUI(); });

  // Init
  applyTheme(state.theme);
  syncOfflineUI();
  if (state.loading) setLoading(true);
  if (state.showError) {
    $('login-username').value = 'dr.rao';
    $('login-password').value = '••••••••';
    setFieldError('login-password', 'err-password', 'Username or password is incorrect. Check them and try again.');
  }
})();
