// Notifications: the list behind the bell. Tapping one marks it read and opens what it is about.
import { html, mount, delegate } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, toast } from '../sheet.js';
import { fmtClubStamp as stamp } from '../../core/dates.js';

// vm: { items: notification[] } newest first.
export function renderNotifications({ items }) {
  return html`<div class="sheet-body">
    <div class="notes-head"><h2>${icon('bell', 18)} Notifications</h2>
      ${items.some(n => !n.readAt) ? html`<button type="button" class="btn btn-small" data-action="notes-read-all">Mark all read</button>` : ''}
    </div>
    ${items.length
      ? html`<ul class="note-list">${items.map(n => html`<li><button type="button" class="note${n.readAt ? '' : ' is-unread'}" data-action="note-open" data-id="${n.id}">
          <span class="note-text">${n.text}</span><time>${stamp(n.createdAt)}</time></button></li>`)}</ul>`
      : html`<p class="muted">No notifications yet</p>`}
    <div class="sheet-actions"><button type="button" class="btn" data-action="close">Close</button></div>
  </div>`;
}

// Where a notification leads. Announcements open their own sheet (see announcement.js).
const ROUTES = {
  task: n => `#/board/${n.date}`,
  report: n => `#/board/${n.date}`,
  log: () => '#/maintenance',
  project: () => '#/account',
};

export async function openNotifications(ctx, { openAnnouncement } = {}) {
  const { store } = ctx;
  let items = await store.listNotifications();
  const sheet = openSheet(html`<div data-role="body"></div>`, { onClose: () => ctx.refresh?.() });
  const body = sheet.el.querySelector('[data-role="body"]');
  const paint = () => mount(body, renderNotifications({ items }));
  paint();
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'notes-read-all': async () => { await store.markAllNotificationsRead(); items = await store.listNotifications(); paint(); },
    'note-open': async (el) => {
      const n = items.find(x => x.id === el.dataset.id);
      if (!n) return;
      await store.markNotificationRead(n.id);
      sheet.close();
      if (n.refType === 'announcement' && openAnnouncement) {
        const shown = await openAnnouncement(ctx, n.refId);
        if (!shown) toast('This item was removed');
        return;
      }
      const route = ROUTES[n.refType];
      if (route) ctx.navigate(route(n));
    },
  });
  return sheet;
}
