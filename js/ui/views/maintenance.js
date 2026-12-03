// Maintenance: the club's numbered machines. Whoever is free services one and taps "Done".
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { can } from '../../core/permissions.js';
import { recheckOptions } from '../../core/recheck.js';
import { dutyNow, fmtDay, fmtTime, addDays } from '../../core/dates.js';
import { renderPhotoPicker, bindPhotoPicker, revokePhotos, compressPhotos } from '../photo-picker.js';
import { createPhotoUrlCache } from '../photo-urls.js';
import { createTapShield } from '../tap-shield.js';
import { openPhotoViewer } from './photo-viewer.js';

// Club wall-clock date and time of an ISO instant.
function wallClock(iso) {
  const { dutyDate, offset } = dutyNow(new Date(iso));
  const minutes = offset + 360;
  return { date: minutes >= 1440 ? addDays(dutyDate, 1) : dutyDate, time: fmtTime(minutes % 1440) };
}
const stamp = (iso) => { const w = wallClock(iso); return `${fmtDay(w.date)}, ${w.time}`; };

// Never serviced first, then the oldest service first; ties by machine number.
// `today` is part of the agreed signature; the order does not depend on it.
// Machines asked to be redone (Again) come before everything else.
export function sortMachines(rows, today) {
  return [...rows].sort((a, b) => {
    if (!a.again !== !b.again) return a.again ? -1 : 1;
    if (!a.last !== !b.last) return a.last ? 1 : -1;
    if (a.last && a.last.at !== b.last.at) return a.last.at < b.last.at ? -1 : 1;
    return a.machine.number - b.machine.number;
  });
}

const matches = (row, query) => String(row.machine.number).includes(String(query).trim());

function renderRow({ machine, last, again }) {
  return html`<li class="machine-row${again ? ' is-again' : ''}">
    <div class="machine-info">
      <button type="button" class="machine-num" data-action="machine-history" data-id="${machine.id}" aria-label="History of machine ${machine.number}">#${machine.number}</button>
      <span class="machine-status muted">${last ? html`Serviced ${stamp(last.at)} by ${last.byName}` : 'Never serviced'}</span>
      ${again ? html`<span class="again-tag">Again · ${again.byName}</span><span class="again-note">${again.reviewerName}: ${again.comment}</span>` : ''}
    </div>
    <button type="button" class="btn btn-small" data-action="service-open" data-id="${machine.id}">Done</button>
  </li>`;
}

// The list alone, so a search can repaint it without touching the search field.
export function renderMachineList({ rows, query = '', today }) {
  const shown = sortMachines(rows, today).filter(r => matches(r, query));
  return shown.length
    ? html`<ul class="machine-list">${shown.map(renderRow)}</ul>`
    : html`<p class="muted board-empty">No machine matches</p>`;
}

// vm: { rows, query, today, canManage, toRecheck? (null when I may not recheck), recheckOnly? }
export function renderMaintenance({ rows, query = '', today, canManage, toRecheck = null, recheckOnly = false }) {
  const wanted = new Set((toRecheck || []).map(x => x.machine.id));
  const shown = toRecheck && recheckOnly ? rows.filter(r => wanted.has(r.machine.id)) : rows;
  return html`<section class="maint">
    <h1>Maintenance</h1>
    ${toRecheck ? html`<button type="button" class="btn btn-small recheck-filter" data-action="recheck-filter" aria-pressed="${recheckOnly ? 'true' : 'false'}">To recheck (${toRecheck.length})</button>` : ''}
    <div class="field"><label for="machine-search">Search by number</label>
      <input id="machine-search" type="search" inputmode="numeric" name="q" value="${query}" autocomplete="off" data-action="search"></div>
    <div data-role="machine-list">${renderMachineList({ rows: shown, query, today })}</div>
    ${canManage ? html`<form class="machine-add" data-action="machine-add" novalidate>
      <h2>Add machine</h2>
      <div class="machine-add-row">
        <input type="text" inputmode="numeric" name="number" aria-label="Machine number" autocomplete="off">
        <button type="submit" class="btn">Add</button>
      </div>
      <p class="form-error" role="alert" data-role="add-error"></p>
    </form>` : ''}
  </section>`;
}

// vm: { number, note?, photos?: { url }[], error?, busy? }
export function renderServiceSheet({ number, note = '', photos = [], error = '', busy = false }) {
  return html`
    <form class="sheet-body" data-action="save" novalidate>
      <h2>Service #${number}</h2>
      <div class="field"><label for="service-note">Note (optional)</label><textarea id="service-note" name="note" rows="3" autofocus>${note}</textarea></div>
      ${renderPhotoPicker({ photos })}
      <p class="form-error" role="alert">${error}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save'}</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`;
}

// vm: { number, logs: { id, at, byName, note, photos, canUndo }[], photoUrls, canManage, confirming }
export function renderMachineHistory({ number, logs, photoUrls = {}, canManage, confirming }) {
  const ordered = [...logs].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return html`<div class="sheet-body">
    <h2>Machine #${number}</h2>
    ${ordered.length ? html`<ul class="history-list">${ordered.map((log) => {
      const w = wallClock(log.at);
      return html`<li class="history-row">
        <div class="report-head"><b>${log.byName}</b> <time>${fmtDay(w.date)}, ${w.time}</time></div>
        ${log.note ? html`<p class="report-body">${log.note}</p>` : ''}
        ${(log.photos || []).some(k => photoUrls[k]) ? html`<div class="report-photos">${log.photos.map(k => photoUrls[k]
          ? html`<img src="${photoUrls[k]}" alt="Service photo" data-action="photo-open" data-key="${k}">` : '')}</div>` : ''}
        ${log.review ? html`<p class="review-line review-${log.review.result}">${log.review.result === 'approve' ? 'Approved' : 'Again'} by ${log.review.byName}${log.review.comment ? html`: ${log.review.comment}` : ''}</p>` : ''}
        ${log.options?.approve || log.options?.again ? html`<div class="review-box">
          <textarea name="review-comment" data-log="${log.id}" rows="2" aria-label="Recheck comment" placeholder="Comment (needed for Again)"></textarea>
          <div class="report-actions">
            ${log.options.approve ? html`<button type="button" class="btn btn-small" data-action="review" data-result="approve" data-log="${log.id}">Approve</button>` : ''}
            ${log.options.again ? html`<button type="button" class="btn btn-small danger" data-action="review" data-result="again" data-log="${log.id}">Again</button>` : ''}
          </div>
        </div>` : ''}
        ${log.canUndo ? html`<div class="report-actions"><button type="button" class="link-btn danger" data-action="history-undo" data-log="${log.id}">Undo</button></div>` : ''}
      </li>`;
    })}</ul>` : html`<p class="muted">No service logged yet</p>`}
    <div class="sheet-actions" data-role="actions">
      ${canManage && !confirming ? html`<button type="button" class="btn danger" data-action="remove-open">Remove machine</button>` : ''}
      ${canManage && confirming ? html`<span class="muted">Remove machine #${number}?</span>
        <button type="button" class="btn danger" data-action="remove-confirm">Remove</button>
        <button type="button" class="btn" data-action="remove-cancel">Keep</button>` : ''}
      <button type="button" class="btn" data-action="close" autofocus>Close</button>
    </div>
  </div>`;
}

// ---- Browser wiring ---------------------------------------------------------
const attempt = async (fn) => {
  try { await fn(); } catch (err) { toast(err.message || 'Something went wrong'); }
};
// An undo repaints the history list, so a double tap must not undo the row that moves up.
const historyShield = createTapShield();

function openServiceSheet(ctx, machine) {
  const state = { note: '', photos: [], error: '', busy: false };
  const sheet = openSheet(html`<div data-role="body"></div>`, { onClose: () => revokePhotos(state) });
  const body = sheet.el.querySelector('[data-role="body"]');
  function paint() {
    const { action, index } = document.activeElement?.dataset ?? {};
    mount(body, renderServiceSheet({ number: machine.number, ...state }));
    if (action) body.querySelector(`[data-action="${action}"]${index !== undefined ? `[data-index="${index}"]` : ''}`)?.focus();
  }
  paint();
  body.querySelector('[autofocus]')?.focus();
  sheet.el.addEventListener('input', (ev) => { if (ev.target.name === 'note') state.note = ev.target.value; });
  bindPhotoPicker(sheet.el, state, paint);
  delegate(sheet.el, 'click', { close: () => sheet.close() });
  delegate(sheet.el, 'submit', {
    save: async (form, ev) => {
      ev.preventDefault();
      if (state.busy) return;
      state.busy = true;
      state.error = '';
      paint();
      try {
        const photos = await compressPhotos(state);
        const log = await ctx.store.logService(machine.id, { note: state.note, photos });
        sheet.close();
        toast(`Serviced #${machine.number}`, { actionLabel: 'Undo', onAction: () => attempt(() => ctx.store.undoService(log.id)) });
        return;
      } catch (err) {
        state.error = err.message || 'Could not save the service.';
      }
      state.busy = false;
      paint();
    },
  });
}

async function openHistorySheet(ctx, machine) {
  const { store, session } = ctx;
  const photoCache = createPhotoUrlCache();
  const state = { logs: [], photoUrls: {}, confirming: false };
  const sheet = openSheet(html`<div data-role="body"></div>`, { onClose: () => photoCache.releaseAll() });
  const body = sheet.el.querySelector('[data-role="body"]');
  const canManage = can(session, 'machines.manage');

  function paint() {
    const focused = document.activeElement?.dataset?.action;
    mount(body, renderMachineHistory({ number: machine.number, logs: state.logs, photoUrls: state.photoUrls, canManage, confirming: state.confirming }));
    if (focused) body.querySelector(`[data-action="${focused}"]`)?.focus();
  }
  async function load() {
    const logs = await store.machineHistory(machine.id);
    state.photoUrls = await photoCache.urls(store, logs.flatMap(l => l.photos || []));
    const nowIso = new Date().toISOString();
    const latestId = logs.reduce((a, b) => (!a || b.at > a.at ? b : a), null)?.id;
    const lead = session.role === 'manager' || session.role === 'admin';
    state.logs = logs.map(l => ({
      ...l,
      // A rechecked Done can only be taken back by a manager or the admin.
      canUndo: can(session, 'content.edit', { ownerId: l.by }) && (!l.review || lead),
      options: recheckOptions(session, l, { nowIso, isLatest: l.id === latestId }),
    }));
    paint();
  }
  paint();
  body.querySelector('[autofocus]')?.focus();

  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'photo-open': el => openPhotoViewer(el.src),
    'history-undo': el => historyShield.run(() => attempt(async () => { await store.undoService(el.dataset.log); await load(); toast('Service undone'); })),
    review: el => historyShield.run(() => attempt(async () => {
      const id = el.dataset.log;
      const comment = body.querySelector(`textarea[name="review-comment"][data-log="${id}"]`)?.value ?? '';
      await store.reviewService(id, { result: el.dataset.result, comment });
      await load();
      toast(el.dataset.result === 'approve' ? 'Approved' : 'Asked to redo');
    })),
    'remove-open': () => { state.confirming = true; paint(); },
    'remove-cancel': () => { state.confirming = false; paint(); },
    'remove-confirm': () => attempt(async () => {
      await store.removeMachine(machine.id);
      sheet.close();
      toast(`Removed #${machine.number}`);
    }),
  });
  await attempt(load);
}

// What the last render showed, so handlers can look machines up and re-filter.
let latest = { rows: [], today: '', toRecheck: null };
let query = '';
let searchSeq = 0;
let recheckOnly = false;

const mayRecheck = s => s.role === 'manager' || s.role === 'admin' || s.canRecheck === true;
// The rows the list shows: all, or only machines with a Done left to recheck.
const visibleRows = () => (latest.toRecheck && recheckOnly
  ? latest.rows.filter(r => latest.toRecheck.some(x => x.machine.id === r.machine.id))
  : latest.rows);

async function renderView(ctx) {
  const rows = await ctx.store.listMachines();
  const toRecheck = mayRecheck(ctx.session) ? await ctx.store.listToRecheck() : null;
  latest = { rows, today: ctx.today, toRecheck };
  return renderMaintenance({ rows, query, today: ctx.today, canManage: can(ctx.session, 'machines.manage'), toRecheck, recheckOnly });
}

function handlers(ctx) {
  const findMachine = id => latest.rows.find(r => r.machine.id === id)?.machine;
  return {
    click: {
      'service-open': (el) => { const m = findMachine(el.dataset.id); if (m) openServiceSheet(ctx, m); },
      'machine-history': (el) => { const m = findMachine(el.dataset.id); if (m) openHistorySheet(ctx, m); },
      'recheck-filter': () => { recheckOnly = !recheckOnly; ctx.refresh(); },
    },
    // Typing repaints only the list, so the field keeps its caret and focus.
    input: {
      search: async (el) => {
        query = el.value;
        const seq = ++searchSeq;
        const rows = await ctx.store.listMachines();
        if (seq !== searchSeq) return;
        latest = { ...latest, rows, today: ctx.today };
        const list = document.querySelector('[data-role="machine-list"]');
        if (list) mount(list, renderMachineList({ rows: visibleRows(), query, today: ctx.today }));
      },
    },
    submit: {
      'machine-add': async (form, ev) => {
        ev.preventDefault();
        const err = form.querySelector('[data-role="add-error"]');
        err.textContent = '';
        try {
          const machine = await ctx.store.addMachine(form.elements.number.value);
          form.reset();
          document.activeElement?.blur();
          toast(`Added #${machine.number}`);
        } catch (e) {
          err.textContent = e.message || 'Could not add the machine.';
        }
      },
    },
  };
}

export const maintenanceView = { title: 'Maintenance', tab: 'maintenance', render: renderView, handlers };
