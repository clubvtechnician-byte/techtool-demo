// Tech tools: a grid of internal tools. A path tool shows where to download it; a link tool opens a page.
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { can } from '../../core/permissions.js';
import { copyText } from '../clipboard.js';
import { isWebLink, validateTool } from '../../core/tools.js';
import { icon } from '../icons.js';


// Plain-text instructions: a run of "N." lines becomes one numbered list, other lines become paragraphs.
function renderInstructions(text) {
  const blocks = [];
  let steps = null;
  for (const line of String(text ?? '').split(/\r?\n/)) {
    const step = /^\s*\d+\.\s*(.*)$/.exec(line);
    if (step) {
      if (!steps) { steps = []; blocks.push(steps); }
      steps.push(step[1]);
    } else if (line.trim()) {
      steps = null;
      blocks.push(line.trim());
    }
  }
  return blocks.map(b => (Array.isArray(b) ? html`<ol>${b.map(s => html`<li>${s}</li>`)}</ol>` : html`<p>${b}</p>`));
}

// vm: { tool, canManage }
export function renderToolDetail({ tool, canManage }) {
  return html`<div class="tool-detail-body">
    <h2>${tool.name}</h2>
    <p class="muted tool-where">Download from the file server</p>
    <div class="tool-path"><code>${tool.target}</code><button type="button" class="btn btn-small" data-action="tool-copy">Copy${icon('copy', 15)}</button></div>
    ${tool.instructions?.trim() ? html`<div class="tool-steps">${renderInstructions(tool.instructions)}</div>` : html`<p class="muted">No instructions yet.</p>`}
    ${canManage ? html`<div class="sheet-actions"><button type="button" class="btn btn-small" data-action="tool-edit" data-id="${tool.id}">Edit</button></div>` : ''}
  </div>`;
}

function renderTile(tool, { index, count, selected, canManage, arranging }) {
  const isLink = tool.type === 'url';
  const safe = isLink && isWebLink(tool.target);
  const ico = html`<span class="tool-ico">${icon(isLink ? 'external' : 'folder', 18)}</span>`;
  const label = html`${ico}<span class="tool-name">${tool.name}</span><span class="tool-hint muted">${isLink ? 'Opens link' : 'Path'}</span>`;
  let main;
  if (safe) main = html`<a href="${String(tool.target).trim()}" target="_blank" rel="noopener" class="tool-main">${label}</a>`;
  else if (isLink) main = html`<div class="tool-main tool-plain">${ico}<span class="tool-name">${tool.name}</span><span class="tool-hint muted">${tool.target}</span></div>`;
  else main = html`<button type="button" class="tool-main" data-action="tool-open" data-id="${tool.id}"${selected ? html` aria-current="true"` : ''}>${label}</button>`;
  return html`<li class="tool-tile${selected ? ' selected' : ''}">
    ${main}
    ${canManage && arranging ? html`<div class="tool-move">
      <button type="button" class="link-btn" data-action="tool-edit" data-id="${tool.id}" aria-label="Edit ${tool.name}">Edit</button>
      ${index > 0 ? html`<button type="button" class="btn btn-small" data-action="tool-move" data-id="${tool.id}" data-dir="up" aria-label="Move ${tool.name} up">↑</button>` : ''}
      ${index < count - 1 ? html`<button type="button" class="btn btn-small" data-action="tool-move" data-id="${tool.id}" data-dir="down" aria-label="Move ${tool.name} down">↓</button>` : ''}
    </div>` : ''}
  </li>`;
}

// vm: { tools, selectedId, canManage, wide, arranging? }
export function renderTools({ tools, selectedId, canManage, wide, arranging = false }) {
  const selected = tools.find(t => t.id === selectedId && t.type === 'path');
  return html`<section class="tools">
    <div class="tools-head">
      <h1>Tech tools</h1>
      ${canManage ? html`<button type="button" class="seg-btn" data-action="tool-arrange" aria-pressed="${arranging ? 'true' : 'false'}">Arrange</button>` : ''}
    </div>
    <div class="tools-layout${wide ? ' wide' : ''}">
      <ul class="tool-grid">
        ${tools.map((t, i) => renderTile(t, { index: i, count: tools.length, selected: wide && selected?.id === t.id, canManage, arranging }))}
        ${canManage ? html`<li class="tool-tile tool-add"><button type="button" class="tool-main" data-action="tool-add"><span class="tool-ico">${icon('plus', 18)}</span><span class="tool-name">+ Add tool</span></button></li>` : ''}
      </ul>
      ${wide ? html`<aside class="tool-detail card" aria-label="Tool details">${selected
        ? renderToolDetail({ tool: selected, canManage })
        : html`<p class="muted">Pick a tool to see where to download it.</p>`}</aside>` : ''}
    </div>
  </section>`;
}

// vm: { isNew, name, type, target, instructions, error, busy, confirming }
export function renderToolEditor({ isNew = true, name = '', type = 'path', target = '', instructions = '', error = '', busy = false, confirming = false }) {
  const isLink = type === 'url';
  return html`<form class="sheet-body" data-action="tool-save" novalidate>
    <h2>${isNew ? 'Add tool' : 'Edit tool'}</h2>
    <div class="field"><label for="tool-name">Name</label><input id="tool-name" name="name" type="text" value="${name}" autocomplete="off" autofocus></div>
    <fieldset><legend>Type</legend>
      <div class="seg">
        <button type="button" class="seg-btn" data-action="tool-type" data-type="path" aria-pressed="${isLink ? 'false' : 'true'}">Path</button>
        <button type="button" class="seg-btn" data-action="tool-type" data-type="url" aria-pressed="${isLink ? 'true' : 'false'}">Link</button>
      </div>
    </fieldset>
    <div class="field"><label for="tool-target">${isLink ? 'URL' : 'Path'}</label>
      <input id="tool-target" name="target" type="text" value="${target}" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${isLink ? 'https://' : ''}"></div>
    <div class="field"><label for="tool-instructions">Instructions</label>
      <textarea id="tool-instructions" name="instructions" rows="5">${instructions}</textarea>
      <span class="muted tool-hint-text">Start a line with 1. 2. 3. to make steps</span></div>
    <p class="form-error" role="alert">${error}</p>
    <div class="sheet-actions">
      <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save'}</button>
      <button type="button" class="btn" data-action="close">Cancel</button>
      ${!isNew && !confirming ? html`<button type="button" class="btn danger" data-action="tool-delete-open">Delete</button>` : ''}
    </div>
    ${!isNew && confirming ? html`<div class="sheet-actions"><span class="muted">Delete this tool?</span>
      <button type="button" class="btn danger" data-action="tool-delete-confirm"${busy ? html` disabled` : ''}>Delete</button>
      <button type="button" class="btn" data-action="tool-delete-cancel">Keep</button></div>` : ''}
  </form>`;
}

// ---- Browser wiring ---------------------------------------------------------
const attempt = async (fn) => {
  try { await fn(); } catch (err) { toast(err.message || 'Something went wrong'); }
};

let wideQuery = null;
let repaint = () => {};
let latest = { tools: [], wide: false };
let arranging = false;
let pendingFocus = null;
let moving = false;

// The wide layout starts at 900px. The listener is registered once and repaints the current screen.
function isWide() {
  if (!wideQuery && typeof matchMedia === 'function') {
    wideQuery = matchMedia('(min-width: 900px)');
    const onChange = () => { if (location.hash.startsWith('#/tools') && wideQuery.matches !== latest.wide) repaint(); };
    wideQuery.addEventListener('change', onChange);
    addEventListener('resize', onChange); // some embedded browsers do not fire the media query event
  }
  return !!wideQuery?.matches;
}

function selectCode(container) {
  const code = container?.querySelector('code');
  if (!code) return;
  const range = document.createRange();
  range.selectNodeContents(code);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(range);
}

async function copyTool(tool, container) {
  const how = await copyText(tool.target);
  if (how === 'manual') { selectCode(container); toast('Press Ctrl+C to copy'); } else toast('Copied');
}

function openToolEditor(ctx, tool) {
  const state = {
    isNew: !tool, name: tool?.name ?? '', type: tool?.type ?? 'path', target: tool?.target ?? '',
    instructions: tool?.instructions ?? '', error: '', busy: false, confirming: false,
  };
  const sheet = openSheet(html`<div data-role="body"></div>`);
  const body = sheet.el.querySelector('[data-role="body"]');
  function paint() {
    const { action } = document.activeElement?.dataset ?? {};
    mount(body, renderToolEditor(state));
    if (action) body.querySelector(`[data-action="${action}"]`)?.focus();
  }
  paint();
  body.querySelector('[autofocus]')?.focus();
  sheet.el.addEventListener('input', (ev) => { if (['name', 'target', 'instructions'].includes(ev.target.name)) state[ev.target.name] = ev.target.value; });
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'tool-type': (el) => { state.type = el.dataset.type; paint(); },
    'tool-delete-open': () => { state.confirming = true; paint(); },
    'tool-delete-cancel': () => { state.confirming = false; paint(); },
    'tool-delete-confirm': async () => {
      if (state.busy) return;
      state.busy = true;
      paint();
      try {
        await ctx.store.deleteTool(tool.id);
        sheet.close();
        toast('Tool deleted');
        if (location.hash === `#/tools/${tool.id}`) ctx.navigate('#/tools');
        return;
      } catch (err) {
        state.error = err.message || 'Could not delete the tool.';
      }
      state.busy = false;
      state.confirming = false;
      paint();
    },
  });
  delegate(sheet.el, 'submit', {
    'tool-save': async (form, ev) => {
      ev.preventDefault();
      if (state.busy) return;
      const target = state.target.trim();
      const check = validateTool({ name: state.name, type: state.type, target });
      if (!check.ok) { state.error = check.error; paint(); return; }
      state.busy = true;
      state.error = '';
      paint();
      try {
        await ctx.store.saveTool({ ...(tool ? { id: tool.id } : {}), name: state.name.trim(), type: state.type, target, instructions: state.instructions });
        sheet.close();
        toast('Tool saved');
        return;
      } catch (err) {
        state.error = err.message || 'Could not save the tool.';
      }
      state.busy = false;
      paint();
    },
  });
}

function openToolSheet(ctx, tool, canManage) {
  const sheet = openSheet(html`<div class="sheet-body">${renderToolDetail({ tool, canManage })}<div class="sheet-actions"><button type="button" class="btn" data-action="close" autofocus>Close</button></div></div>`);
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'tool-copy': () => copyTool(tool, sheet.el),
    'tool-edit': () => { sheet.close(); openToolEditor(ctx, tool); },
  });
}

async function renderView(ctx, params) {
  repaint = ctx.refresh;
  const tools = await ctx.store.listTools();
  const wide = isWide();
  latest = { tools, wide, selectedId: params?.id };
  return renderTools({ tools, selectedId: params?.id, canManage: can(ctx.session, 'tools.manage'), wide, arranging });
}

function handlers(ctx) {
  const canManage = can(ctx.session, 'tools.manage');
  const find = id => latest.tools.find(t => t.id === id);
  return {
    click: {
      'tool-open': (el) => {
        const tool = find(el.dataset.id);
        if (!tool) return;
        if (latest.wide) ctx.navigate(`#/tools/${encodeURIComponent(tool.id)}`);
        else openToolSheet(ctx, tool, canManage);
      },
      'tool-copy': (el) => {
        const tool = find(latest.selectedId);
        if (tool) copyTool(tool, el.closest('.tool-detail'));
      },
      'tool-edit': (el) => { const tool = find(el.dataset.id); if (tool) openToolEditor(ctx, tool); },
      'tool-add': () => openToolEditor(ctx, null),
      'tool-arrange': () => { arranging = !arranging; pendingFocus = { arrange: true }; ctx.refresh(); },
      'tool-move': (el) => attempt(async () => {
        if (moving) return;
        const ids = latest.tools.map(t => t.id);
        const from = ids.indexOf(el.dataset.id);
        const to = from + (el.dataset.dir === 'up' ? -1 : 1);
        if (from < 0 || to < 0 || to >= ids.length) return;
        [ids[from], ids[to]] = [ids[to], ids[from]];
        moving = true;
        pendingFocus = { id: el.dataset.id, dir: el.dataset.dir };
        try { await ctx.store.reorderTools(ids); } finally { moving = false; }
      }),
    },
  };
}

// Put keyboard focus back on the control that was pressed; an end tile loses one arrow, so fall back to the other.
function afterMount() {
  const want = pendingFocus;
  pendingFocus = null;
  if (!want) return;
  if (want.arrange) { document.querySelector('[data-action="tool-arrange"]')?.focus(); return; }
  const move = dir => document.querySelector(`[data-action="tool-move"][data-id="${want.id}"][data-dir="${dir}"]`);
  (move(want.dir) || move(want.dir === 'up' ? 'down' : 'up'))?.focus();
}

export const toolsView = { title: 'Tech tools', tab: 'tools', render: renderView, handlers, afterMount };
