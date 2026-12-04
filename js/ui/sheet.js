// Bottom sheet (modal dialog) and toast. Browser-only.
import { html, mount } from './dom.js';
import { createTapShield } from './tap-shield.js';
import { createSheetHistory } from './sheet-history.js';

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// After a sheet opens or closes, the second tap of a double tap lands on whatever is now under the
// finger: a button of the new sheet (the "+" sits where "Announcement" appears), or a Board row once
// the sheet is gone. Pointer taps that arrive that soon are dropped; keyboard clicks (detail 0) and
// clicks made by code always go through.
const TAP_GUARD_MS = 400;
const dropEarlyTaps = shield => (ev) => {
  if (ev.detail > 0 && shield.held()) { ev.stopImmediatePropagation(); ev.preventDefault(); }
};
const closedShield = createTapShield({ ms: TAP_GUARD_MS });
let closeGuardOn = false;
function guardAfterClose() {
  closedShield.hold();
  if (closeGuardOn) return;
  closeGuardOn = true;
  document.addEventListener('click', dropEarlyTaps(closedShield), true);
}

// Back closes the top sheet. Made on the first sheet, so importing this file needs no browser.
let sheetHistory = null;
function historyOfSheets() {
  if (!sheetHistory) {
    sheetHistory = createSheetHistory(window.history);
    window.addEventListener('popstate', () => sheetHistory.onPopState());
  }
  return sheetHistory;
}
// Resolves once a closed sheet has given its history entry back; navigate first waits for it.
export const sheetsSettled = () => (sheetHistory ? sheetHistory.settled() : Promise.resolve());

// "Delete this …?" with a red confirm button; nothing happens unless it is tapped.
export function confirmSheet(title, confirmLabel, onConfirm) {
  const sheet = openSheet(html`
    <div class="sheet-body"><h2>${title}</h2>
      <div class="sheet-actions">
        <button type="button" class="btn danger" data-action="confirm">${confirmLabel}</button>
        <button type="button" class="btn" data-action="close" autofocus>Cancel</button>
      </div></div>`);
  sheet.el.addEventListener('click', async (ev) => {
    const action = ev.target instanceof Element ? ev.target.closest('[data-action]')?.dataset.action : null;
    if (action === 'close') sheet.close();
    if (action === 'confirm') { sheet.close(); await onConfirm(); }
  });
}

// locked: Escape and a tap outside do nothing; only the sheet's own buttons close it.
export function openSheet(content, { onClose, locked = false } = {}) {
  const opener = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  mount(backdrop, html`<div class="sheet" role="dialog" aria-modal="true" tabindex="-1"><div class="sheet-grab"></div>${content}</div>`);
  const el = backdrop.firstElementChild;
  let closed = false;
  const entry = { locked, close };

  function close() {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey, true);
    backdrop.remove();
    historyOfSheets().closed(entry);
    guardAfterClose();
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus();
    if (onClose) onClose();
  }

  function onKey(ev) {
    if (ev.key === 'Escape') { ev.preventDefault(); if (!locked) close(); return; }
    if (ev.key !== 'Tab') return;
    // Keep keyboard focus inside the dialog.
    const items = [...el.querySelectorAll(FOCUSABLE)];
    if (!items.length) { ev.preventDefault(); el.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (ev.shiftKey && (document.activeElement === first || document.activeElement === el)) { ev.preventDefault(); last.focus(); }
    else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
  }

  // The second tap of a double tap on an opener lands on the new sheet or its backdrop: it must not
  // press a button there nor close the sheet. Capture runs before the sheet's own listeners.
  const openShield = createTapShield({ ms: TAP_GUARD_MS });
  openShield.hold();
  backdrop.addEventListener('click', dropEarlyTaps(openShield), true);
  backdrop.addEventListener('click', (ev) => { if (ev.target === backdrop && !locked) close(); });
  document.addEventListener('keydown', onKey, true);
  document.body.append(backdrop);
  historyOfSheets().opened(entry);
  (el.querySelector('[autofocus]') || el).focus();
  return { el, close };
}

let region = null;

function toastRegion() {
  if (!region || !region.isConnected) {
    region = document.createElement('div');
    region.className = 'toast-region';
    region.setAttribute('aria-live', 'polite');
    document.body.append(region);
  }
  return region;
}

export function toast(text, { actionLabel, onAction, ms = 5000 } = {}) {
  const item = document.createElement('div');
  item.className = 'toast';
  mount(item, html`<span>${text}</span>${actionLabel ? html`<button type="button">${actionLabel}</button>` : ''}`);
  const remove = () => item.remove();
  item.querySelector('button')?.addEventListener('click', () => { remove(); if (onAction) onAction(); });
  toastRegion().append(item);
  setTimeout(remove, ms);
  return { dismiss: remove };
}
