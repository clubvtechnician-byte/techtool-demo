// Announcements: a big message to the whole team, optionally pinned to the top of the Board.
import { html, mount, delegate } from '../dom.js';
import { icon } from '../icons.js';
import { openSheet, toast, confirmSheet } from '../sheet.js';
import { can } from '../../core/permissions.js';
import { fmtClubStamp } from '../../core/dates.js';
import { PIN_CHOICES, DEFAULT_PIN, isPinned } from '../../core/announcements.js';
import { renderPhotoPicker, bindPhotoPicker, revokePhotos, compressPhotos } from '../photo-picker.js';
import { createPhotoUrlCache } from '../photo-urls.js';
import { openPhotoViewer } from './photo-viewer.js';

const PIN_LABEL = { 0: "Don't pin", 1: '1 day', 3: '3 days', 7: '7 days' };
const pressed = on => (on ? 'true' : 'false');

// vm: { title, text, photos: { url }[], pinDays, editing, error?, busy? }. Editing changes words only.
export function renderAnnouncementForm({ title = '', text = '', photos = [], pinDays = DEFAULT_PIN, editing = false, error = '', busy = false }) {
  return html`
    <form class="sheet-body" data-action="save" novalidate>
      <h2>${editing ? 'Edit announcement' : 'Announcement'}</h2>
      <div class="field"><label for="ann-title">Title</label><input id="ann-title" name="title" value="${title}" autocomplete="off" autofocus></div>
      <div class="field"><label for="ann-text">Message (optional)</label><textarea id="ann-text" name="text" rows="4">${text}</textarea></div>
      ${editing ? '' : html`
        ${renderPhotoPicker({ photos })}
        <fieldset class="field"><legend>Pin to the top of the Board</legend>
          <div class="seg">${PIN_CHOICES.map(d => html`<button type="button" class="seg-btn" data-action="pin" data-value="${d}" aria-pressed="${pressed(pinDays === d)}">${PIN_LABEL[d]}</button>`)}</div>
          <p class="muted help">Everyone gets it in their notifications.</p>
        </fieldset>`}
      <p class="form-error" role="alert">${error}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : editing ? 'Save' : 'Post'}</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`;
}

// One announcement as a card (Board and the notification sheet). now: ISO instant.
export function renderAnnouncementCard(a, { canManage, now, photoUrls = {} }) {
  const pinned = isPinned(a, now);
  return html`<article class="ann">
    <div class="ann-head"><span class="ann-flag">${icon('megaphone', 14)}Announcement</span>${pinned ? html`<span class="ann-pin">Pinned until ${fmtClubStamp(a.pinnedUntil)}</span>` : ''}</div>
    <h3 class="ann-title">${a.title}</h3>
    <div class="report-head"><b>${a.authorName}</b> <time>${fmtClubStamp(a.createdAt)}</time></div>
    ${a.text ? html`<p class="report-body">${a.text}</p>` : ''}
    ${(a.photos || []).some(k => photoUrls[k]) ? html`<div class="report-photos">${a.photos.map(k => photoUrls[k]
      ? html`<img src="${photoUrls[k]}" alt="Announcement photo" data-action="photo-open" data-key="${k}">` : '')}</div>` : ''}
    ${canManage ? html`<div class="report-actions">
      ${pinned ? html`<button type="button" class="link-btn" data-action="ann-unpin" data-id="${a.id}">Unpin</button>` : ''}
      <button type="button" class="link-btn" data-action="ann-edit" data-id="${a.id}">Edit</button>
      <button type="button" class="link-btn danger" data-action="ann-delete" data-id="${a.id}">Delete</button>
    </div>` : ''}
  </article>`;
}

// New announcement, or edit the words of an existing one.
export function openAnnouncementForm(ctx, existing = null) {
  const state = { title: existing?.title ?? '', text: existing?.text ?? '', photos: [], pinDays: DEFAULT_PIN, editing: !!existing, error: '', busy: false };
  const sheet = openSheet(html`<div data-role="body"></div>`, { onClose: () => revokePhotos(state) });
  const body = sheet.el.querySelector('[data-role="body"]');
  const paint = () => {
    const { action, value } = document.activeElement?.dataset ?? {};
    mount(body, renderAnnouncementForm(state));
    if (action) body.querySelector(`[data-action="${action}"]${value !== undefined ? `[data-value="${value}"]` : ''}`)?.focus();
  };
  paint();
  sheet.el.addEventListener('input', (ev) => { if (ev.target.name === 'title' || ev.target.name === 'text') state[ev.target.name] = ev.target.value; });
  bindPhotoPicker(sheet.el, state, paint);
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    pin: (el) => { state.pinDays = Number(el.dataset.value); paint(); },
  });
  delegate(sheet.el, 'submit', {
    save: async (form, ev) => {
      ev.preventDefault();
      if (state.busy) return;
      state.busy = true;
      state.error = '';
      paint();
      try {
        if (existing) await ctx.store.updateAnnouncement(existing.id, { title: state.title, text: state.text });
        else await ctx.store.createAnnouncement({ title: state.title, text: state.text, photos: await compressPhotos(state), pinDays: state.pinDays });
        sheet.close();
        toast(existing ? 'Announcement saved' : 'Announcement posted');
        return;
      } catch (err) {
        state.error = err.message || 'Could not post the announcement.';
      }
      state.busy = false;
      paint();
    },
  });
  return sheet;
}

// Unpin / edit / delete, shared by the Board and the announcement sheet. Returns true when handled.
// Delete asks first, wherever it is tapped.
export async function handleAnnouncementAction(ctx, action, id, { confirm = confirmSheet } = {}) {
  const { store } = ctx;
  try {
    if (action === 'ann-unpin') { await store.unpinAnnouncement(id); toast('Unpinned'); return true; }
    if (action === 'ann-delete') {
      confirm('Delete this announcement?', 'Delete', async () => {
        try { await store.deleteAnnouncement(id); toast('Announcement deleted'); } catch (err) { toast(err.message || 'Something went wrong'); }
      });
      return true;
    }
    if (action === 'ann-edit') { const a = await store.getAnnouncement(id); if (a) openAnnouncementForm(ctx, a); return true; }
  } catch (err) {
    toast(err.message || 'Something went wrong');
  }
  return false;
}

// The read-once popup (spec 7.9): the announcement and a single "I've read it" button.
export function renderAnnouncementPopup(a, { now, photoUrls = {} }) {
  return html`<div class="sheet-body ann-popup">
    ${renderAnnouncementCard(a, { canManage: false, now, photoUrls })}
    <div class="sheet-actions"><button type="button" class="btn btn-primary" data-action="ann-read" autofocus>I've read it</button></div>
  </div>`;
}

// Shows one announcement until "I've read it" is pressed and saved. Escape and a tap outside do not
// close it. Resolves once it is closed.
export async function openAnnouncementPopup(ctx, a) {
  const photos = createPhotoUrlCache();
  const photoUrls = await photos.urls(ctx.store, a.photos || []);
  return new Promise((resolve) => {
    const sheet = openSheet(renderAnnouncementPopup(a, { now: new Date().toISOString(), photoUrls }),
      { locked: true, onClose: () => { photos.releaseAll(); resolve(); } });
    let saving = false;
    delegate(sheet.el, 'click', {
      'photo-open': el => openPhotoViewer(el.src),
      'ann-read': async () => {
        if (saving) return;
        saving = true;
        try {
          await ctx.store.markAnnouncementRead(a.id);
          sheet.close();
        } catch (err) {
          saving = false;
          toast(err.message || 'Something went wrong');
        }
      },
    });
  });
}

// Opens one announcement (from the bell). Resolves to false when it no longer exists.
export async function openAnnouncement(ctx, id) {
  const a = await ctx.store.getAnnouncement(id);
  if (!a) return false;
  const photos = createPhotoUrlCache();
  const photoUrls = await photos.urls(ctx.store, a.photos || []);
  const canManage = can(ctx.session, 'content.edit', { ownerId: a.author });
  const sheet = openSheet(html`<div class="sheet-body">${renderAnnouncementCard(a, { canManage, now: new Date().toISOString(), photoUrls })}
    <div class="sheet-actions"><button type="button" class="btn" data-action="close" autofocus>Close</button></div></div>`,
  { onClose: () => photos.releaseAll() });
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'photo-open': el => openPhotoViewer(el.src),
    'ann-unpin': async el => { await handleAnnouncementAction(ctx, 'ann-unpin', el.dataset.id); sheet.close(); },
    'ann-delete': async el => { await handleAnnouncementAction(ctx, 'ann-delete', el.dataset.id); sheet.close(); },
    'ann-edit': async el => { sheet.close(); await handleAnnouncementAction(ctx, 'ann-edit', el.dataset.id); },
  });
  return true;
}
