// Upload roster: the Excel file is parsed in the browser, previewed, then saved.
import { html } from '../dom.js';
import { codePill } from '../code-pill.js';
import { toast } from '../sheet.js';
import { can } from '../../core/permissions.js';
import { parseRoster, workbookToAoa } from '../../core/roster-parse.js';
import { CLUB_TZ, fmtDay, fmtTime } from '../../core/dates.js';
import { fmtRange } from '../../core/shifts.js';

const NO_ACCESS = html`<section class="card"><p>You don't have access to this page.</p></section>`;

const period = (start, end) => `${fmtDay(start)} – ${fmtDay(end)}`;

// "14:05 Sat 28 Nov" in the club's wall clock.
function stamp(iso) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: CLUB_TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  return `${fmtTime(Number(p.hour) * 60 + Number(p.minute))} ${fmtDay(`${p.year}-${p.month}-${p.day}`)}`;
}

function renderPreview(parsed, unlinkedNames, busy) {
  return html`<div class="card roster-preview">
    <h2>${period(parsed.startDate, parsed.endDate)}</h2>
    <p>${parsed.people.length} ${parsed.people.length === 1 ? 'person' : 'people'}</p>
    <table class="code-table">
      <thead><tr><th>Code</th><th>Hours</th></tr></thead>
      <tbody>${parsed.shiftCodes.map(s => html`<tr><td>${codePill(s.code)}</td><td>${fmtRange(s)}</td></tr>`)}</tbody>
    </table>
    ${parsed.warnings.length ? html`<ul class="roster-warnings">${parsed.warnings.map(w => html`<li class="warn-text">${w}</li>`)}</ul>` : ''}
    ${unlinkedNames.length ? html`<ul class="roster-unlinked">${unlinkedNames.map(n => html`<li class="muted">${n} is not linked to an account</li>`)}</ul>` : ''}
    <div class="sheet-actions">
      <button type="button" class="btn btn-primary" data-action="roster-save"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save roster'}</button>
      <button type="button" class="btn" data-action="roster-cancel"${busy ? html` disabled` : ''}>Cancel</button>
    </div>
  </div>`;
}

// vm: { state: 'idle'|'preview'|'error'|'saved', parsed?, error?, uploads, unlinkedNames?, busy?, denied? }
export function renderRosterUpload({ state, parsed, error = '', uploads = [], unlinkedNames = [], busy = false, reading = false, denied = false }) {
  if (denied) return NO_ACCESS;
  return html`<section class="admin-roster">
    <h1>Upload roster</h1>
    <div class="card">
      <p class="muted">Choose the team's Excel roster. It is read on this device and shown here before anything is saved.</p>
      <input type="file" accept=".xlsx,.xls" data-action="roster-file" hidden>
      <div class="sheet-actions"><button type="button" class="btn btn-primary" data-action="roster-choose"${busy || reading ? html` disabled` : ''}>Choose Excel file</button></div>
      ${state === 'error' ? html`<p class="form-error" role="alert">${error}</p>` : ''}
    </div>
    ${state === 'preview' && parsed ? renderPreview(parsed, unlinkedNames, busy) : ''}
    <h2>Upload log</h2>
    ${uploads.length ? html`<ul class="upload-log">${uploads.map(u => html`<li class="card">
      <strong>${u.fileName}</strong>
      <span class="muted">${period(u.startDate, u.endDate)}</span>
      <span class="muted">${stamp(u.uploadedAt)} by ${u.uploadedBy}</span>
    </li>`)}</ul>` : html`<p class="muted">No uploads yet.</p>`}
  </section>`;
}

// ---- Upload flow --------------------------------------------------------------
// The parsed result lives here only while previewing; raw cells are never kept.
// `owner` is the user id the preview belongs to: another user never sees or saves it.
export function createUploadFlow() {
  const idle = () => ({ state: 'idle', parsed: null, error: '', fileName: '', busy: false, reading: false, owner: null });
  let s = idle();
  return {
    get: () => s,
    // The view model for `userId`: a preview owned by someone else is thrown away first.
    forUser(userId) {
      if (s.owner !== null && s.owner !== userId && !s.busy && !s.reading) s = idle();
      return s;
    },
    reset() { if (!s.busy && !s.reading) s = idle(); },
    forget() { s = idle(); },
    // Returns false (and does nothing) when a read or a save is already running.
    async pick(file, owner, read) {
      if (s.reading || s.busy) return false;
      s = { ...idle(), reading: true, owner };
      const result = await read(file);
      s = result.ok
        ? { ...idle(), state: 'preview', parsed: result.roster, fileName: file.name, owner }
        : { ...idle(), state: 'error', error: result.error, owner };
      return true;
    },
    // Runs save(parsed, fileName) once at a time, only for the preview's owner.
    async save(owner, save) {
      if (s.busy || s.reading || !s.parsed || s.owner !== owner) return false;
      s = { ...s, busy: true };
      try { await save(s.parsed, s.fileName); s = idle(); } catch (err) { s = { ...s, busy: false }; throw err; }
      return true;
    },
  };
}

const flow = createUploadFlow();

async function readFile(file) {
  try {
    // SheetJS is large: load it only when a file is actually chosen on this screen.
    const XLSX = await import('../../../vendor/xlsx.mjs');
    return parseRoster(workbookToAoa(XLSX, await file.arrayBuffer()));
  } catch {
    return { ok: false, error: 'Could not read this file. Is it an Excel file?' };
  }
}

async function render(ctx) {
  if (!can(ctx.session, 'roster.upload')) return renderRosterUpload({ state: 'idle', denied: true });
  const [users, uploads] = await Promise.all([ctx.store.listUsers(), ctx.store.listUploads()]);
  const session = flow.forUser(ctx.session.id);
  const linked = new Set(users.map(u => u.rosterName.toUpperCase()));
  const unlinkedNames = session.parsed ? session.parsed.people.map(p => p.name).filter(n => !linked.has(n.toUpperCase())) : [];
  return renderRosterUpload({ ...session, uploads, unlinkedNames });
}

function handlers(ctx) {
  const me = ctx.session.id;
  return {
    click: {
      'roster-choose': () => { const s = flow.get(); if (!s.reading && !s.busy) document.querySelector('[data-action="roster-file"]')?.click(); },
      'roster-cancel': () => { flow.reset(); ctx.refresh(); },
      async 'roster-save'() {
        const saving = flow.save(me, (parsed, name) => ctx.store.saveRoster(parsed, name));
        ctx.refresh();
        try {
          if (await saving) toast('Roster saved');
        } catch (err) {
          toast(err.message || 'Could not save the roster.');
        }
        ctx.refresh();
      },
    },
    input: {
      async 'roster-file'(el) {
        const file = el.files?.[0];
        el.value = ''; // clear at once, so the same file can be chosen again and picks never queue up
        if (!file) return;
        const picking = flow.pick(file, me, readFile);
        ctx.refresh();
        if (await picking) ctx.refresh();
      },
    },
  };
}

export const adminRosterView = { title: 'Upload roster', tab: null, render, handlers };
