// Login screen. The view returns markup; wiring lives in `handlers`.
import { html } from '../dom.js';

export function renderLogin({ error = '' } = {}) {
  return html`
    <main class="login">
      <span class="brand">techtool</span>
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
      <p class="hint">Demo accounts: an (Admin), binh (Manager), cuong (Member). Password: demo</p>
    </main>`;
}

// ctx: { store, navigate }. Returns data-action handlers for the login view, keyed by event type.
export function loginHandlers(ctx) {
  return {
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
