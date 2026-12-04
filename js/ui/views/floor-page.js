// The public Floor page (#/floor): the Floor sends requests to Tech and sees every one of them, and
// sees the tasks Tech shares with it, ticking Available where Tech asks. No login, and nothing of the
// app but these: no tabs, add button, bell, reports or unshared tasks.
import { html } from '../dom.js';
import { toast } from '../sheet.js';
import { codePill } from '../code-pill.js';
import { icon } from '../icons.js';
import { getTheme } from '../theme.js';
import { fmtClubStamp } from '../../core/dates.js';
import { ticketView } from '../../core/tickets.js';
import { floorTaskView, floorNews, availableLabel } from '../../core/floor.js';
import { safeStorage } from '../../data/safe-storage.js';
import { createTapShield } from '../tap-shield.js';

// After Available or Send the page repaints under the finger: the second tap of a double tap would
// untick the box just ticked, or send the emptied form. Handlers are rebuilt per paint, so it lives here.
const floorShield = createTapShield();

// The one key the Floor page keeps in this browser: when the page was last seen (spec 7.8).
export const SEEN_KEY = 'techtool.floor.seen';
let defaultSeen = null;
// Reading localStorage itself throws when the browser blocks site data; the page must still work.
function browserStorage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}
const seenStorage = ctx => ctx.seenStorage ?? (defaultSeen ??= safeStorage(browserStorage()));

const clock = iso => fmtClubStamp(iso).split(', ')[1];
const doneLine = (name, at) => `Done by ${name ?? 'the tech team'} · ${clock(at)}`;
const groupHead = g => (g.key === 'any' ? html`<span>${g.label}</span>` : html`${codePill(g.key)}<span>${g.label}</span>`);

function renderTicket(t) {
  return html`<li class="ticket${t.status === 'done' ? ' is-done' : ''}">
    <p class="ticket-text">${t.text}</p>
    <div class="ticket-meta">
      <time>${fmtClubStamp(t.submittedAt)}</time>
      ${t.status === 'done'
        ? html`<span class="ticket-status is-done">${doneLine(t.doneByName, t.doneAt)}</span>`
        : html`<span class="ticket-status">Open</span>`}
    </div>
  </li>`;
}

function renderTask(t, now) {
  const done = t.status === 'done';
  const label = availableLabel(t.availableAt, now);
  return html`<li class="ticket floor-task${done ? ' is-done' : ''}">
    <p class="ticket-text floor-title">${t.title}</p>
    ${t.note ? html`<p class="ticket-text floor-note">${t.note}</p>` : ''}
    ${t.askAvailable ? html`<div class="floor-ask">
      <p class="muted">Tech asks: tell us when this can be done.</p>
      <div class="floor-ask-row">
        <button type="button" class="floor-available" role="checkbox" aria-checked="${t.availableAt ? 'true' : 'false'}" data-action="floor-available" data-occ="${t.id}"${done ? html` disabled` : ''}>Available</button>
        ${label ? html`<span class="floor-available-at">${label}</span>` : ''}
      </div>
    </div>` : ''}
    <div class="ticket-meta">
      ${done ? html`<span class="ticket-status is-done">${doneLine(t.doneByName, t.doneAt)}</span>` : html`<span class="ticket-status">Open</span>`}
    </div>
  </li>`;
}

// data-seen: when this strip was drawn. Dismiss marks only that far as seen, so anything done after
// it (before the next refresh) still shows next time.
function renderNews(news, now) {
  return html`<div class="floor-news" role="status">
    <ul>${news.map(n => html`<li>${n.kind === 'done' ? `${doneLine(n.doneByName, n.at)}: ${n.title}` : `Tech asks: ${n.title}`}</li>`)}</ul>
    <button type="button" class="btn btn-small" data-action="news-dismiss" data-seen="${now}">Dismiss</button>
  </div>`;
}

const isOpen = item => item.status !== 'done';

// vm: tickets = ticketView(...), tasks = floorTaskView(...), news = floorNews(...), now: ISO instant.
export function renderFloorPage({ tickets, tasks, news = [], text = '', error = '', busy = false, now = new Date().toISOString(), activeTab = 'to', theme = 'dark' }) {
  const noTickets = !tickets.carried.length && !tickets.groups.length;
  const noTasks = !tasks.carried.length && !tasks.groups.length;
  const openToTech = tickets.carried.filter(isOpen).length
    + tickets.groups.reduce((sum, g) => sum + g.tickets.filter(isOpen).length, 0);
  const openFromTech = tasks.carried.filter(isOpen).length
    + tasks.groups.reduce((sum, g) => sum + g.items.filter(isOpen).length, 0);
  return html`<main class="ticket-page floor-page">
    <header class="kiosk-head">
      <div class="kiosk-title">
        <span class="kiosk-kicker">Club V · Public Portal</span>
        <h1>Floor requests</h1>
      </div>
      <button type="button" class="icon-btn" data-action="toggle-theme" aria-label="${theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme'}">${icon(theme === 'light' ? 'moon' : 'sun', 18)}</button>
    </header>
    ${news.length ? renderNews(news, now) : ''}
    <div class="floor-tabs" role="tablist" aria-label="Floor request sections">
      <button type="button" class="floor-tab" role="tab" data-action="floor-tab" data-tab="to" aria-selected="${activeTab === 'to' ? 'true' : 'false'}">
        Request to Tech <span class="floor-tab-count">${openToTech}</span>
      </button>
      <button type="button" class="floor-tab" role="tab" data-action="floor-tab" data-tab="from" aria-selected="${activeTab === 'from' ? 'true' : 'false'}">
        Request from Tech <span class="floor-tab-count">${openFromTech}</span>
      </button>
    </div>
    <div class="floor-cols">
      <section class="floor-col${activeTab !== 'to' ? ' is-mobile-hidden' : ''}" aria-labelledby="floor-to-h">
        <h2 id="floor-to-h">Request to Tech</h2>
        <form class="card ticket-form" data-action="ticket-send" novalidate>
          <div class="field"><label for="ticket-text">What is wrong? Please write your name and where you are.</label>
            <textarea id="ticket-text" name="text" data-action="ticket-text" rows="5">${text}</textarea></div>
          <p class="muted help">Everyone with this link can read these requests.</p>
          <p class="form-error" role="alert">${error}</p>
          <div class="sheet-actions"><button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Sending…' : 'Send request'}</button></div>
        </form>
        ${tickets.carried.length ? html`<section class="ticket-group"><h3 class="report-group-h"><span>Still open from earlier shifts</span></h3>
          <ul class="ticket-list">${tickets.carried.map(renderTicket)}</ul></section>` : ''}
        ${tickets.groups.map(g => html`<section class="ticket-group"><h3 class="report-group-h">${groupHead(g)}</h3>
          <ul class="ticket-list">${g.tickets.map(renderTicket)}</ul></section>`)}
        ${noTickets ? html`<p class="muted">No requests yet</p>` : ''}
      </section>
      <section class="floor-col${activeTab !== 'from' ? ' is-mobile-hidden' : ''}" aria-labelledby="floor-from-h">
        <h2 id="floor-from-h">Request from Tech</h2>
        ${tasks.carried.length ? html`<section class="ticket-group"><h3 class="report-group-h"><span>Still open from earlier days</span></h3>
          <ul class="ticket-list">${tasks.carried.map(t => renderTask(t, now))}</ul></section>` : ''}
        ${tasks.groups.map(g => html`<section class="ticket-group"><h3 class="report-group-h">${groupHead(g)}</h3>
          <ul class="ticket-list">${g.items.map(t => renderTask(t, now))}</ul></section>`)}
        ${noTasks ? html`<p class="muted">Nothing from Tech yet</p>` : ''}
      </section>
    </div>
  </main>`;
}

// What the form holds between repaints (the page refreshes itself now and then).
let draft = { text: '', error: '', busy: false };
let activeTab = 'to';

async function render(ctx) {
  const now = new Date().toISOString();
  const [toTech, fromTech] = await Promise.all([ctx.store.listTickets(), ctx.store.listFloorTasks()]);
  // The first visit in this browser only remembers the time, so the strip never dumps a whole day.
  const store = seenStorage(ctx);
  const seen = store.getItem(SEEN_KEY);
  if (!seen) store.setItem(SEEN_KEY, now);
  const news = seen ? floorNews({ toTech, fromTech }, seen) : [];
  return renderFloorPage({
    tickets: ticketView(toTech, now),
    tasks: floorTaskView(fromTech, now),
    news,
    now,
    activeTab,
    theme: getTheme(),
    ...draft,
  });
}

function handlers(ctx) {
  return {
    // Every keystroke is kept, so the page refreshing itself never wipes a half-written request.
    input: { 'ticket-text': (el) => { draft.text = el.value; } },
    click: {
      'floor-tab': (el) => {
        activeTab = el.dataset.tab === 'from' ? 'from' : 'to';
        ctx.refresh();
      },
      'floor-available': el => floorShield.run(async () => {
        try {
          await ctx.store.setFloorAvailable(el.dataset.occ, el.getAttribute('aria-checked') !== 'true');
        } catch (err) {
          toast(err.message || 'Something went wrong');
        }
        ctx.refresh();
      }),
      'news-dismiss': (el) => {
        seenStorage(ctx).setItem(SEEN_KEY, el?.dataset?.seen || new Date().toISOString());
        ctx.refresh();
      },
    },
    submit: {
      'ticket-send': (form, ev) => {
        ev.preventDefault();
        return floorShield.run(async () => {
          if (draft.busy) return;
          draft = { text: form.elements.text.value, error: '', busy: true };
          try {
            await ctx.store.submitTicket({ text: draft.text });
            draft = { text: '', error: '', busy: false };
            toast('Request sent');
          } catch (err) {
            draft = { ...draft, error: err.message || 'Could not send the request.', busy: false };
          }
          ctx.refresh();
        });
      },
    },
  };
}

// public: shown without logging in and without the app's frame.
export const floorPageView = { title: 'Floor requests', tab: null, public: true, render, handlers };
