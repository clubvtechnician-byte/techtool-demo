// App entry: hash router, shell chrome, and the context handed to every view.
import config from '../../config.js';
import { createStore, DEMO_STORAGE_KEY } from '../data/store.js';
import { dutyNow } from '../core/dates.js';
import { codeOn } from '../core/roster-merge.js';
import { can } from '../core/permissions.js';
import { html, mount, delegate } from './dom.js';
import { getTheme, setTheme, toggleTheme, applyTheme } from './theme.js';
import { renderTopBar, renderSidebar, renderBottomNav, renderCrash, renderStorageBanner } from './views/shell.js';
import { renderLogin, loginHandlers } from './views/login.js';
import { boardView } from './views/board.js';
import { rosterDayView, rosterMonthView } from './views/roster.js';
import { personView } from './views/person.js';
import { requestsView } from './views/requests.js';
import { maintenanceView } from './views/maintenance.js';
import { toolsView } from './views/tools.js';
import { openAddMenu } from './views/add-menu.js';
import { openNotifications } from './views/notifications.js';
import { openAnnouncement, openAnnouncementPopup } from './views/announcement.js';
import { accountView } from './views/account.js';
import { adminUsersView } from './views/admin-users.js';
import { adminRosterView } from './views/admin-roster.js';
import { floorPageView } from './views/floor-page.js';
import { parseRoute } from './routes.js';
import { confirmSheet, sheetsSettled } from './sheet.js';

// ---- Routes ---------------------------------------------------------------
// A view is { title, tab, render(ctx, params) -> SafeHtml, handlers?(ctx) -> { click?, submit?, keydown?, input? },
// afterMount?(ctx, params) }. afterMount runs once the markup is in the page.

const VIEWS = {
  board: boardView,
  maintenance: maintenanceView,
  tools: toolsView,
  'roster-day': rosterDayView,
  'roster-month': rosterMonthView,
  person: personView,
  account: accountView,
  'admin-users': adminUsersView,
  'admin-roster': adminRosterView,
  requests: requestsView,
  floor: floorPageView,
  login: {
    title: 'Log in',
    tab: null,
    render: () => renderLogin({ theme: getTheme(), demo: config.store === 'demo' }),
    handlers: loginHandlers,
  },
};

// ---- Boot -----------------------------------------------------------------
applyTheme(getTheme());
const root = document.getElementById('app');
const store = await createStore(config);

let menuOpen = false;
let current = { view: null, handlers: {} };
let paintId = 0;
let paintedHash = null;
let repaintPending = false;

// True while the user is typing in a form field that a repaint would wipe.
const editingInApp = () => {
  const a = document.activeElement;
  return !!a && root.contains(a) && ['INPUT', 'TEXTAREA', 'SELECT'].includes(a.tagName);
};

// A sheet closed just before is still giving its history entry back; going on before that lands
// would let the late back() undo this navigation.
async function navigate(hash) {
  await sheetsSettled();
  if (location.hash === hash) refresh();
  else location.hash = hash;
}

async function makeCtx() {
  const { dutyDate, offset } = dutyNow(new Date());
  return { store, session: await store.session(), today: dutyDate, nowOffset: offset, navigate, refresh };
}

// What each element was last filled with. Refreshing with identical markup is skipped, so a minute
// tick with nothing new keeps scroll momentum, focus and running animations.
const mounted = new WeakMap();
function mountIfChanged(el, safe) {
  const markup = String(safe);
  if (mounted.get(el) === markup) return false;
  mount(el, safe);
  mounted.set(el, markup);
  return true;
}

function navCaps(session) {
  return {
    canUsers: can(session, 'users.view') || can(session, 'permissions.manage'),
    canUploadRoster: can(session, 'roster.upload'),
    canRequests: can(session, 'requests.viewAll'),
  };
}

async function paintTop(ctx, pre = null) {
  const el = document.getElementById('shell-top');
  if (!el || !ctx.session) return;
  let todayCode;
  let caps;
  let unread;
  if (pre) {
    ({ todayCode, caps, unread } = pre);
  } else {
    const [periods, unreadCount] = await Promise.all([store.listPeriods(), store.unreadCount()]);
    todayCode = codeOn(periods, ctx.session.rosterName, ctx.today);
    caps = navCaps(ctx.session);
    unread = unreadCount;
  }
  mountIfChanged(el, renderTopBar({
    displayName: ctx.session.displayName,
    todayCode,
    menuOpen,
    ...caps,
    unread,
    theme: getTheme(),
  }));
}

// A failed render shows the crash screen instead of leaving the page blank.
async function refresh() {
  const id = ++paintId;
  try {
    await paint(id);
  } catch (err) {
    if (id !== paintId) return;
    console.error(err);
    current = { view: null, handlers: {} };
    paintedHash = null;
    repaintPending = false;
    document.title = 'Error · techtool';
    mountIfChanged(root, renderCrash());
  }
}

async function paint(id) {
  const route = parseRoute(location.hash);
  const ctx = await makeCtx();
  if (id !== paintId) return;

  if (!route) { location.replace('#/board'); return; }
  // Public views (the Floor page) open without logging in.
  const isPublic = !!VIEWS[route.name]?.public;
  if (!ctx.session && route.name !== 'login' && !isPublic) { navigate('#/login'); return; }
  // A temporary password must be replaced before anything else is reachable.
  if (ctx.session?.mustChangePassword && route.name !== 'account' && !isPublic) { navigate('#/account'); return; }
  if (ctx.session && route.name === 'login') { navigate('#/board'); return; }

  // Same route while typing: hold the repaint until focus leaves the field.
  if (paintedHash === location.hash && editingInApp()) { repaintPending = true; return; }

  const view = VIEWS[route.name];
  document.title = `${view.title} · techtool`;
  const body = await view.render(ctx, route.params);
  if (id !== paintId) return;

  current = { view, handlers: view.handlers ? view.handlers(ctx) : {} };
  paintedHash = location.hash;
  repaintPending = false;
  // The login and public pages stand alone, without the app's frame.
  if (route.name === 'login' || view.public) {
    mountIfChanged(root, body);
    return;
  }

  const caps = navCaps(ctx.session);
  const [periods, unread, pendingReqs] = await Promise.all([
    store.listPeriods(),
    store.unreadCount(),
    caps.canRequests ? store.listRequests({ status: 'pending' }) : Promise.resolve([]),
  ]);
  if (id !== paintId) return;

  const todayCode = codeOn(periods, ctx.session.rosterName, ctx.today);
  const theme = getTheme();
  const sidebarHtml = renderSidebar({
    active: view.tab,
    routeName: route.name,
    displayName: ctx.session.displayName,
    todayCode,
    ...caps,
    today: ctx.today,
    theme,
    pendingRequests: pendingReqs.length,
  });
  const hadFocus = document.activeElement?.dataset?.action === 'toggle-menu';
  const fresh = mountIfChanged(root, html`
    <div class="shell-app">
      ${sidebarHtml}
      <div class="shell-column">
        ${renderStorageBanner(store.info())}
        <div id="shell-top"></div>
        <main class="shell-main" id="shell-main">${body}</main>
        ${renderBottomNav(view.tab)}
      </div>
    </div>`);
  await paintTop(ctx, { todayCode, caps, unread });
  if (fresh) await view.afterMount?.(ctx, route.params);
  if (hadFocus) document.querySelector('[data-action="toggle-menu"]')?.focus();
  showAnnouncementPopups(ctx);
}

// Read-once announcements (spec 7.9), one at a time, oldest first. Repaints while one is open (every
// store write repaints) never open a second; with another sheet open, a later repaint tries again.
let popupOpen = false;
async function showAnnouncementPopups(ctx) {
  if (popupOpen || !ctx.session || ctx.session.mustChangePassword) return;
  if (document.querySelector('.sheet-backdrop')) return;
  popupOpen = true;
  try {
    for (;;) {
      const [next] = await store.listAnnouncementsToRead();
      if (!next) break;
      await openAnnouncementPopup(ctx, next);
    }
  } catch (err) {
    console.error(err);
  } finally {
    popupOpen = false;
  }
}

async function repaintTop({ focus = true } = {}) {
  await paintTop(await makeCtx());
  if (focus) document.querySelector('[data-action="toggle-menu"]')?.focus();
}

const shellClick = {
  'toggle-menu': () => { menuOpen = !menuOpen; repaintTop(); },
  'close-menu': () => { menuOpen = false; repaintTop(); },
  'toggle-theme': () => { toggleTheme(); refresh(); },
  'set-theme': (el) => { setTheme(el.dataset.theme); refresh(); },
  add: async () => openAddMenu(await makeCtx()),
  'bell-open': async () => openNotifications(await makeCtx(), { openAnnouncement }),
  'crash-reload': () => location.reload(),
  // Wipes every change made in this browser, so it asks first.
  'crash-reset': () => confirmSheet('Reset demo data? Everything changed in this browser is lost.', 'Reset demo data', async () => {
    try { await store.resetDemo(); } catch (err) { console.error(err); }
    navigate('#/login');
  }),
  async logout() {
    menuOpen = false;
    await store.logout();
    navigate('#/login');
  },
};

// Dispatch to the current view's handlers first, then the shell's.
const lookup = (type, shell) => new Proxy({}, {
  get: (_, action) => current.handlers[type]?.[action] ?? shell[action],
});
delegate(root, 'click', lookup('click', shellClick));
delegate(root, 'submit', lookup('submit', {}));
delegate(root, 'keydown', lookup('keydown', {}));
delegate(root, 'input', lookup('input', {}));
delegate(root, 'change', lookup('change', {}));

// Close the menu on Escape or a click elsewhere.
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && menuOpen) { menuOpen = false; repaintTop(); }
});
document.addEventListener('click', (ev) => {
  if (menuOpen && !ev.target.closest('.menu, [data-action="toggle-menu"]')) { menuOpen = false; repaintTop({ focus: false }); }
});

// Release a held repaint only when focus leaves the form fields for somewhere outside #app (or nowhere).
// Focus moving to another element inside #app, such as a button being pressed, must not repaint: the
// repaint would replace the button before its click lands. A press in progress is tracked too, because
// some browsers (Safari) give no relatedTarget for a button press. The click releases the hold instead.
let pressInApp = false;
// Wait a tick so focus has settled on its next target.
const releaseHeldRepaint = () => setTimeout(() => { if (repaintPending && !editingInApp()) refresh(); }, 0);

root.addEventListener('pointerdown', () => { pressInApp = true; });
document.addEventListener('pointerup', () => setTimeout(() => { pressInApp = false; }, 300));
document.addEventListener('pointercancel', () => { pressInApp = false; });
root.addEventListener('focusout', (ev) => {
  if (ev.relatedTarget && root.contains(ev.relatedTarget)) return;
  if (pressInApp) return;
  releaseHeldRepaint();
});
// After a click has been handled, let a held repaint through, except for clicks inside a form: a
// submit that only shows an error ("The new passwords don't match.") must keep the form and the
// message. A submit that saves something repaints anyway.
document.addEventListener('click', (ev) => {
  if (!repaintPending) return;
  if (ev.target instanceof Element && ev.target.closest('form')) return;
  releaseHeldRepaint();
});

// Periodic and focus-driven refreshes skip the login screen so typed text is kept, and a hidden tab
// does no work at all: it catches up when it is shown again (visibilitychange below).
const tick = () => {
  if (document.hidden) return;
  if (parseRoute(location.hash)?.name !== 'login') refresh();
};
store.subscribe(refresh);
// Another tab saved the demo data: show it here too, by the same rules as the minute tick.
window.addEventListener('storage', (ev) => { if (ev.key === DEMO_STORAGE_KEY) tick(); });
window.addEventListener('hashchange', () => { menuOpen = false; refresh(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
setInterval(tick, 60_000);

refresh();
