// Login screen. The view returns markup; wiring lives in `handlers`.
import { html } from '../dom.js';
import { icon } from '../icons.js';

const DEMO_ACCOUNTS = [
  { user: 'an', role: 'Admin' },
  { user: 'binh', role: 'Manager' },
  { user: 'khanh', role: 'Supervisor' },
  { user: 'minh', role: 'Asst. Sup' },
  { user: 'cuong', role: 'Staff' },
];

export function renderLogin({ error = '', theme = 'dark', demo = false } = {}) {
  const nextThemeLabel = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
  return html`
    <div class="login-wrap">
      <main class="login">
        <div class="login-head">
          <div>
            <span class="brand"><span class="brand-dot" aria-hidden="true"></span>techtool</span>
            <p class="login-sub">Club V · Technical Operations</p>
          </div>
          <button type="button" class="icon-btn" data-action="toggle-theme" aria-label="${nextThemeLabel}">${icon(theme === 'light' ? 'moon' : 'sun', 18)}</button>
        </div>
        <h1>Log in</h1>
        <form data-action="login" novalidate>
          <div class="field">
            <label for="login-username">Username</label>
            <input id="login-username" name="username" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required autofocus>
          </div>
          <div class="field">
            <label for="login-password">Password</label>
            <input id="login-password" name="password" type="password" autocomplete="current-password" required>
          </div>
          <p class="form-error" role="alert" data-role="error">${error}</p>
          <button type="submit" class="btn btn-primary btn-block">Log in</button>
        </form>
        ${demo ? html`
        <div class="demo-quick">
          <span class="demo-quick-label">Quick fill demo role</span>
          <div class="demo-chips demo-chips-5">
            ${DEMO_ACCOUNTS.map(a => html`
              <button type="button" class="demo-chip" data-action="demo-fill" data-user="${a.user}">
                <strong>${a.user}</strong>
                <span>${a.role}</span>
              </button>`)}
          </div>
          <p class="hint">Demo accounts: an (Admin), binh (Manager), khanh (Supervisor), minh (Asst. Sup), cuong (Staff). Password: demo</p>
        </div>` : ''}
        <a class="login-floor-link" href="#/floor" target="_blank" rel="noopener">${icon('external', 16)}<span>Open Floor Requests Portal</span></a>
      </main>
    </div>`;
}

// ctx: { store, navigate }. Returns data-action handlers for the login view, keyed by event type.
export function loginHandlers(ctx) {
  return {
    click: {
      'demo-fill'(el) {
        const root = el.closest('.login');
        const userInput = root?.querySelector('[name="username"]');
        const passInput = root?.querySelector('[name="password"]');
        if (userInput) userInput.value = el.dataset.user || '';
        if (passInput) passInput.value = 'demo';
        const errorEl = root?.querySelector('[data-role="error"]');
        if (errorEl) errorEl.textContent = '';
        userInput?.focus();
      },
    },
    submit: {
      async login(form, ev) {
        ev.preventDefault();
        const data = new FormData(form);
        const errorEl = form.querySelector('[data-role="error"]');
        try {
          const user = await ctx.store.login(data.get('username'), data.get('password'));
          ctx.navigate(user.mustChangePassword ? '#/account' : '#/board');
        } catch (err) {
          errorEl.textContent = err.message;
        }
      },
    },
  };
}
