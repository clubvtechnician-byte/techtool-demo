// Board: today's tasks (with overdue heat), then reports. Wide screens add the day timeline.
import { html, raw, delegate } from '../dom.js';
import { openSheet, toast, confirmSheet } from '../sheet.js';
import { can } from '../../core/permissions.js';
import { boardOrder, myTodo, taskTagParts, taskMainShifts, repeatSentence, textScale, overdueDays, heatLevel, priorityHelp } from '../../core/tasks.js';
import { codePill } from '../code-pill.js';
import { groupReports } from '../../core/report-groups.js';
import { floorFlag } from '../../core/floor.js';
import { mentionParts } from '../../core/mentions.js';
import { renderAnnouncementCard, handleAnnouncementAction } from './announcement.js';
import { codeOn, shiftCodesOn } from '../../core/roster-merge.js';
import { findShift, isLeave, fmtRange } from '../../core/shifts.js';
import { dutyNow, fmtDay, fmtTime, addDays } from '../../core/dates.js';
import { createPhotoUrlCache } from '../photo-urls.js';
import { createTapShield } from '../tap-shield.js';
import { getTheme } from '../theme.js';
import { icon } from '../icons.js';
import { openPhotoViewer } from './photo-viewer.js';
import { renderDayTimeline, dayTimelineVm } from './day-timeline.js';

const boardPhotoUrls = createPhotoUrlCache();
const safeId = id => String(id).replace(/[^\w-]/g, '');
const flame = (id) => raw(`<svg class="flame" width="20" height="24" viewBox="0 0 20 24" aria-hidden="true"><defs><linearGradient id="fg-${safeId(id)}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#FF3D00"/><stop offset=".55" stop-color="#FF9100"/><stop offset="1" stop-color="#FFE082"/></linearGradient></defs><path d="M10 1c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-4.5 2-7 2 1.5 2.5 3 2.5 4.5C10.5 8 9 5 10 1z" fill="url(#fg-${safeId(id)})"/></svg>`);
const CHECK = raw('<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>');

// Club wall-clock HH:MM of an ISO instant.
const clock = iso => fmtTime((dutyNow(new Date(iso)).offset + 360) % 1440);

// Only the last character shares a nowrap span with the flame, so the flame never drops to its own line
// while long words stay breakable.
const segmenter = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('vi', { granularity: 'grapheme' }) : null;

// Splits off the last grapheme so emoji and letters with combining marks stay whole.
function splitLastGrapheme(text) {
  const t = text.normalize('NFC').trimEnd();
  if (!t) return null;
  if (segmenter) {
    let last = '';
    for (const { segment } of segmenter.segment(t)) last = segment;
    return [t.slice(0, t.length - last.length), last];
  }
  const m = /^([\s\S]*?)(\S)\s*$/u.exec(t);
  return m ? [m[1], m[2]] : null;
}

function titleWithFlame(title, id) {
  const parts = splitLastGrapheme(title);
  if (!parts) return title;
  return html`${parts[0]}<span class="nowrap">${parts[1]}${flame(id)}</span>`;
}

// One open task with its tick button; the Account page's to-do uses it too.
export function renderTask({ task, occ }, ctx) {
  const scale = textScale(task.priority, overdueDays(occ.dueDate, ctx.today));
  const heat = heatLevel(scale);
  const { codes, text } = taskTagParts(task, { userId: ctx.userId, usersById: ctx.usersById, today: ctx.today, occ });
  const flag = floorFlag(task, occ, ctx.nowIso ?? new Date().toISOString());
  const tag = task.assignType === 'ticket'
    ? html`<span class="ticket-badge">From Floor</span>${text && text !== 'From Floor' ? ` ${text}` : ''}`
    : html`${codes.length ? html`${codes.map(codePill)}${text ? ` ${text}` : ''}` : text}${flag ? html` <span class="floor-flag">${flag}</span>` : ''}`;
  return html`
    <li class="task" data-heat="${heat}" style="--scale:${scale}">
      <button type="button" class="tick" data-action="tick" data-occ="${occ.id}" aria-label="Mark done: ${task.title}"></button>
      <div class="task-body">
        <button type="button" class="task-title" data-action="task-open" data-occ="${occ.id}">${heat === 3 ? titleWithFlame(task.title, occ.id) : task.title}</button>
        <span class="task-tag">${tag}</span>
      </div>
    </li>`;
}

function renderCheckedLine(r, canUndo, action, dataAttr, body) {
  return html`<li class="report report-line">
    ${canUndo
      ? html`<button type="button" class="tick is-done" data-action="${action}" ${raw(dataAttr)}="${dataAttr === 'data-occ' ? r.occId : r.logId}" aria-label="Undo: ${r.text}">${CHECK}</button>`
      : html`<span class="tick is-done" aria-hidden="true">${CHECK}</span>`}
    <span class="report-text">${body}</span>
  </li>`;
}

// Report text with its @mentions highlighted: @A as a coloured shift pill, @NAME in bold teal.
// Unknown @words stay plain; everything is escaped.
// A person always shows by display name, whichever of their names was typed.
export function renderMentionText(text, users) {
  return html`${mentionParts(String(text), users).map(p => {
    if (!p.mention) return p.text;
    if (p.mention.kind === 'shift') return codePill(p.mention.code);
    const who = users.find(u => u.id === p.mention.id);
    return html`<b class="mention">@${who?.displayName || p.mention.rosterName}</b>`;
  })}`;
}

function renderReport(r, ctx, photoUrls) {
  const time = clock(r.createdAt);
  if (r.kind === 'task_done') {
    return renderCheckedLine(r, can(ctx.actor, 'task.untick', { doneBy: r.author }), 'untick', 'data-occ',
      html`<b>${r.authorName}</b> Done: ${r.text}, <time>${time}</time>`);
  }
  if (r.kind === 'service') {
    // "Machine #12 done by LAM · checked by BINH" (or "· redo asked by BINH" after an Again).
    const checked = r.review?.result === 'approve' ? html` · checked by <b>${r.review.byName}</b>`
      : r.review?.result === 'again' ? html` · redo asked by <b>${r.review.byName}</b>` : '';
    const what = r.machineNumber ? html`Machine #${r.machineNumber} done by <b>${r.authorName}</b>${checked}` : r.text;
    const canUndo = can(ctx.actor, 'content.edit', { ownerId: r.author }) && (!r.review || can(ctx.actor, 'content.moderate'));
    return renderCheckedLine(r, canUndo, 'service-undo', 'data-log', html`${what}, <time>${time}</time>`);
  }
  const own = can(ctx.actor, 'content.edit', { ownerId: r.author });
  return html`<li class="report report-note">
    <div class="report-head"><b>${r.authorName}</b> <time>${time}</time></div>
    ${r.text ? html`<p class="report-body">${renderMentionText(r.text, Object.values(ctx.usersById ?? {}))}</p>` : ''}
    ${(r.photos || []).length ? html`<div class="report-photos">${r.photos.map(key => photoUrls[key]
      ? html`<img src="${photoUrls[key]}" alt="Report photo" data-action="photo-open" data-key="${key}" data-report="${r.id}">` : '')}</div>` : ''}
    ${own ? html`<div class="report-actions">
      <button type="button" class="link-btn" data-action="report-edit" data-id="${r.id}">Edit</button>
      <button type="button" class="link-btn danger" data-action="report-delete" data-id="${r.id}">Delete</button>
    </div>` : ''}
  </li>`;
}

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'mine', label: 'Mine' },
  { key: 'floor', label: 'From Floor' },
  { key: 'overdue', label: 'Overdue' },
];

export function filterBoardItems(ordered, filter, ctx) {
  if (filter === 'mine') return myTodo(ordered, { userId: ctx.userId, myCode: ctx.myCode, today: ctx.today });
  if (filter === 'floor') return ordered.filter(i => i.task.assignType === 'ticket');
  if (filter === 'overdue') return ordered.filter(i => overdueDays(i.occ.dueDate, ctx.today) > 0);
  return ordered;
}

function renderShiftPulse({ ordered, ctx, filter }) {
  const mineCount = myTodo(ordered, { userId: ctx.userId, myCode: ctx.myCode, today: ctx.today }).length;
  const overdueCount = ordered.filter(i => overdueDays(i.occ.dueDate, ctx.today) > 0).length;
  const floorCount = ordered.filter(i => i.task.assignType === 'ticket').length;
  const shiftSub = ctx.myShiftRange || (ctx.myCode ? 'Scheduled today' : 'No shift today');
  return html`
    <section class="pulse-grid" aria-label="Shift pulse">
      <a class="pulse-card" href="#/roster/day">
        <span class="pulse-label">My shift</span>
        <span class="pulse-value">${ctx.myCode ? codePill(ctx.myCode) : html`<span>—</span>`}</span>
        <span class="pulse-sub">${shiftSub}</span>
      </a>
      <button type="button" class="pulse-card${filter === 'mine' ? ' is-active' : ''}" data-action="board-filter" data-filter="mine" aria-pressed="${filter === 'mine' ? 'true' : 'false'}">
        <span class="pulse-label">My tasks</span>
        <span class="pulse-value">${mineCount}</span>
        <span class="pulse-sub">Mine &amp; my shift</span>
      </button>
      <button type="button" class="pulse-card${overdueCount > 0 ? ' is-danger' : ''}${filter === 'overdue' ? ' is-active' : ''}" data-action="board-filter" data-filter="overdue" aria-pressed="${filter === 'overdue' ? 'true' : 'false'}">
        <span class="pulse-label">Overdue</span>
        <span class="pulse-value">${overdueCount}</span>
        <span class="pulse-sub">Needs attention</span>
      </button>
      <button type="button" class="pulse-card${floorCount > 0 ? ' is-warn' : ''}${filter === 'floor' ? ' is-active' : ''}" data-action="board-filter" data-filter="floor" aria-pressed="${filter === 'floor' ? 'true' : 'false'}">
        <span class="pulse-label">From Floor</span>
        <span class="pulse-value">${floorCount}</span>
        <span class="pulse-sub">Open requests</span>
      </button>
    </section>`;
}

// vm: { items: { task, occ }[], reports, ctx, wide, timeline?, photoUrls?, pinned? (announcements), filter?, theme? }
export function renderBoard({ items, reports, ctx, wide, timeline = null, photoUrls = {}, pinned = [], filter = 'all', theme = 'dark' }) {
  const isToday = ctx.date === ctx.today;
  const now = ctx.nowIso ?? new Date().toISOString();
  const pinnedBlock = pinned.length ? html`<section class="board-pinned" aria-label="Pinned announcements">
    ${pinned.map(a => renderAnnouncementCard(a, { canManage: can(ctx.actor, 'content.edit', { ownerId: a.author }), now, photoUrls }))}
  </section>` : '';
  const ordered = boardOrder(items, { userId: ctx.userId, myCode: ctx.myCode, today: ctx.today });
  const active = FILTERS.some(f => f.key === filter) ? filter : 'all';
  const filtered = filterBoardItems(ordered, active, ctx);
  const overdueCount = ordered.filter(i => overdueDays(i.occ.dueDate, ctx.today) > 0).length;
  const pulseBlock = renderShiftPulse({ ordered, ctx, filter: active });
  const tasks = html`
    <section class="board-tasks" aria-labelledby="board-tasks-h">
      <div class="section-head">
        <h2 id="board-tasks-h">Today's tasks <span class="count-pill">${filtered.length}</span></h2>
      </div>
      <div class="filter-bar" role="group" aria-label="Filter tasks">
        ${FILTERS.map(f => html`<button type="button" class="filter-chip${f.key === 'overdue' && overdueCount > 0 ? ' is-danger' : ''}" data-action="board-filter" data-filter="${f.key}" aria-pressed="${active === f.key ? 'true' : 'false'}">${f.label}</button>`)}
      </div>
      ${filtered.length
        ? html`<ul class="task-list">${filtered.map(i => renderTask(i, ctx))}</ul>`
        : html`<p class="muted board-empty">${ordered.length ? 'No matching tasks' : 'Nothing to do today'}</p>`}
    </section>`;
  const reportBlock = html`
    <section class="board-reports" aria-labelledby="board-reports-h">
      <div class="reports-head">
        <h2 id="board-reports-h">${isToday ? html`Today's reports` : html`Reports, ${fmtDay(ctx.date)}`}</h2>
        <div class="day-nav">
          <button type="button" class="btn btn-small" data-action="day-prev" data-date="${addDays(ctx.date, -1)}">${icon('chevronLeft', 15)} Previous day</button>
          ${isToday ? '' : html`<button type="button" class="btn btn-small" data-action="day-today" data-date="${ctx.today}">Today</button>`}
          <button type="button" class="btn btn-small" data-action="day-next" data-date="${addDays(ctx.date, 1)}"${isToday ? raw(' disabled') : ''}>Next day ${icon('chevronRight', 15)}</button>
        </div>
      </div>
      ${reports.length
        ? groupReports(reports, ctx.codeOf ?? (() => null)).map(g => html`
          <section class="report-group">
            <h3 class="report-group-h">${g.key === 'other' ? '' : codePill(g.key)}<span>${g.label}</span></h3>
            <ul class="report-list">${g.reports.map(r => renderReport(r, ctx, photoUrls))}</ul>
          </section>`)
        : html`<p class="muted board-empty">No reports yet</p>`}
    </section>`;
  if (wide && timeline) {
    return html`<div class="board board-wide">
      <aside class="board-side"><h2>Today's roster</h2>${renderDayTimeline({ ...timeline, theme })}</aside>
      <div class="board-main">${pulseBlock}${pinnedBlock}${tasks}${reportBlock}</div>
    </div>`;
  }
  return html`<div class="board">${pulseBlock}${pinnedBlock}${tasks}${reportBlock}</div>`;
}

// ---- Browser wiring ---------------------------------------------------------
const assignedTo = (task, usersById) => {
  if (task.assignType === 'ticket') return 'Everyone (request from Floor)';
  if (task.assignType !== 'shifts') return usersById[task.assigneeUser]?.displayName ?? 'someone';
  const mains = taskMainShifts(task);
  return `${mains.length === 1 ? 'Shift' : 'Shifts'} ${mains.join(', ')}`;
};

export function taskSheet(task, occ, ctx, onDelete) {
  const canDelete = can(ctx.actor, 'content.edit', { ownerId: task.createdBy });
  const flag = floorFlag(task, occ, ctx.nowIso ?? new Date().toISOString());
  const sheet = openSheet(html`
    <div class="sheet-body">
      <h2>${task.title}</h2>
      ${task.note ? html`<p class="sheet-note">${renderMentionText(task.note, Object.values(ctx.usersById ?? {}))}</p>` : ''}
      <dl class="detail">
        <dt>Assigned to</dt><dd>${assignedTo(task, ctx.usersById)}</dd>
        <dt>Repeat</dt><dd>${repeatSentence(task)}</dd>
        <dt>Priority</dt><dd>×${task.priority}<span class="muted"> ${priorityHelp(task.priority)}</span></dd>
        ${flag ? html`<dt>Floor</dt><dd>Shared to Floor${task.askAvailable ? ` · ${flag}` : ''}</dd>` : ''}
      </dl>
      <div class="sheet-actions" data-role="actions">
        ${canDelete ? html`<button type="button" class="btn danger" data-action="delete-task">Delete task</button>` : ''}
        <button type="button" class="btn" data-action="close" autofocus>Close</button>
      </div>
    </div>`);
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'delete-task': (el) => {
      el.closest('[data-role="actions"]').innerHTML = '<span class="muted">Delete this task?</span><button type="button" class="btn danger" data-action="delete-confirm">Delete</button><button type="button" class="btn" data-action="close">Cancel</button>';
    },
    'delete-confirm': async () => { sheet.close(); await onDelete(task); },
  });
}

function editSheet(report, onSave) {
  const sheet = openSheet(html`
    <form class="sheet-body" data-action="save">
      <h2>Edit report</h2>
      <div class="field"><label for="report-text">Report</label><textarea id="report-text" name="text" rows="5" autofocus>${report.text}</textarea></div>
      <p class="form-error" role="alert" data-role="error"></p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary">Save</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`);
  delegate(sheet.el, 'click', { close: () => sheet.close() });
  delegate(sheet.el, 'submit', {
    save: async (form, ev) => {
      ev.preventDefault();
      try { await onSave(new FormData(form).get('text')); sheet.close(); }
      catch (err) { form.querySelector('[data-role="error"]').textContent = err.message; }
    },
  });
}

// The wide-layout listener is registered once; it always calls the latest refresh.
const wideQuery = typeof matchMedia === 'function' ? matchMedia('(min-width: 1080px)') : null;
let refreshNow = () => {};
let listening = false;
function watchWide(refresh) {
  refreshNow = refresh;
  if (listening || !wideQuery) return;
  listening = true;
  wideQuery.addEventListener('change', () => refreshNow());
}

// What the last render showed, so handlers can look up tasks and reports.
let latest = { items: [], reports: [], ctx: null };
let activeFilter = 'all';
// Tick, untick and service undo share one shield: after any of them, a double tap cannot act on
// the row that slides under the finger. Handlers are rebuilt on every paint, so it lives here.
const listShield = createTapShield();
const ISO = /^\d{4}-\d{2}-\d{2}$/;

async function renderBoardView(ctx, params) {
  const { store, session } = ctx;
  watchWide(ctx.refresh);
  const date = params?.iso && ISO.test(params.iso) && params.iso <= ctx.today ? params.iso : ctx.today;
  // Reports come from the viewed day; tasks are always today's. On today's Board one read does both.
  const [dayBoard, todayBoard, users, periods] = await Promise.all([
    store.listBoard(date), date === ctx.today ? null : store.listBoard(ctx.today), store.listUsers(), store.listPeriods(),
  ]);
  const { reports } = dayBoard;
  const { items } = todayBoard ?? dayBoard;
  const usersById = Object.fromEntries(users.map(u => [u.id, u]));
  const myCode = codeOn(periods, session.rosterName, ctx.today);
  const myShift = myCode && !isLeave(myCode) ? findShift(shiftCodesOn(periods, ctx.today), myCode) : null;
  const myShiftRange = myShift ? fmtRange(myShift) : null;
  const vmCtx = {
    actor: session, userId: session.id, myCode, myShiftRange,
    today: ctx.today, date, usersById, nowOffset: ctx.nowOffset,
    // Each report sits under its writer's shift on the viewed day.
    codeOf: name => codeOn(periods, name, date),
  };
  const wide = !!wideQuery?.matches;
  const theme = getTheme();
  const pinned = await store.listPinnedAnnouncements();
  const photoUrls = await boardPhotoUrls.urls(store, [...reports, ...pinned].flatMap(r => r.photos || []));
  latest = { items, reports, ctx: vmCtx };
  const timeline = wide ? dayTimelineVm(periods, users, ctx.today, ctx.nowOffset, session) : null;
  return renderBoard({ items, reports, ctx: vmCtx, wide, timeline, photoUrls, pinned, filter: activeFilter, theme });
}

function boardHandlers(ctx) {
  const { store } = ctx;
  const attempt = async (fn) => {
    try { await fn(); } catch (err) { toast(err.message || 'Something went wrong'); }
  };
  const findTask = occId => latest.items.find(i => i.occ.id === occId);
  const goto = el => ctx.navigate(el.dataset.date === ctx.today ? '#/board' : `#/board/${el.dataset.date}`);
  return {
    click: {
      'day-prev': goto,
      'day-today': goto,
      'day-next': goto,
      'board-filter': (el) => {
        const next = el.dataset.filter || 'all';
        activeFilter = next !== 'all' && activeFilter === next ? 'all' : next;
        ctx.refresh();
      },
      tick: el => listShield.run(() => attempt(async () => {
        const occId = el.dataset.occ;
        const title = findTask(occId)?.task.title ?? 'task';
        await store.tick(occId);
        toast(`Done: ${title}`, { actionLabel: 'Undo', onAction: () => attempt(() => store.untick(occId)) });
      })),
      untick: el => listShield.run(() => attempt(() => store.untick(el.dataset.occ))),
      'service-undo': el => listShield.run(() => attempt(() => store.undoService(el.dataset.log))),
      'photo-open': el => openPhotoViewer(el.src),
      'task-open': (el) => {
        const found = findTask(el.dataset.occ);
        if (found) taskSheet(found.task, found.occ, latest.ctx, task => attempt(() => store.deleteTask(task.id)));
      },
      'report-edit': (el) => {
        const rep = latest.reports.find(r => r.id === el.dataset.id);
        if (rep) editSheet(rep, text => store.updateReport(rep.id, { text }));
      },
      'report-delete': (el) => {
        const id = el.dataset.id;
        confirmSheet('Delete this report?', 'Delete', () => attempt(() => store.deleteReport(id)));
      },
      'ann-unpin': el => handleAnnouncementAction(ctx, 'ann-unpin', el.dataset.id),
      'ann-edit': el => handleAnnouncementAction(ctx, 'ann-edit', el.dataset.id),
      'ann-delete': el => handleAnnouncementAction(ctx, 'ann-delete', el.dataset.id),
    },
  };
}

export const boardView = { title: 'Board', tab: 'board', render: renderBoardView, handlers: boardHandlers };
