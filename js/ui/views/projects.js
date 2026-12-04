// Personal projects on the Account page (mine) and on a person's page (theirs I may see).
// Never on the Board.
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast, confirmSheet } from '../sheet.js';
import { can } from '../../core/permissions.js';
import { sortProjects } from '../../core/projects.js';
import { icon } from '../icons.js';

function renderProject(p, actor) {
  const owns = can(actor, 'project.owner', { ownerId: p.owner });
  const edits = can(actor, 'project.edit', { createdBy: p.createdBy });
  return html`<li class="project${p.status === 'done' ? ' is-done' : ''}">
    <div class="project-head">
      <strong class="project-title">${p.title}</strong>
      <span class="role-badge${p.visibility === 'public' ? ' badge-recheck' : ''}">${p.visibility === 'public' ? 'Public' : 'Private'}</span>
      ${p.status === 'done' ? html`<span class="role-badge badge-done">Done</span>` : ''}
    </div>
    ${p.note ? html`<p class="report-body">${p.note}</p>` : ''}
    ${p.createdBy !== p.owner ? html`<p class="muted project-by">Given by ${p.createdByName}</p>` : ''}
    ${owns || edits ? html`<div class="report-actions">
      ${owns ? html`<button type="button" class="link-btn" data-action="project-status" data-id="${p.id}">${p.status === 'done' ? 'Reopen' : 'Mark done'}</button>
        <button type="button" class="link-btn" data-action="project-visibility" data-id="${p.id}">${p.visibility === 'public' ? 'Make private' : 'Make public'}</button>` : ''}
      ${edits ? html`<button type="button" class="link-btn" data-action="project-edit" data-id="${p.id}">Edit</button>
        <button type="button" class="link-btn danger" data-action="project-delete" data-id="${p.id}">Delete</button>` : ''}
    </div>` : ''}
  </li>`;
}

// vm: { title, projects, actor, canCreate }
export function renderProjects({ title, projects, actor, canCreate }) {
  const list = sortProjects(projects);
  return html`<section class="card account-card projects">
    <div class="tools-head"><h2>${title}${list.length ? html` <span class="count-pill">${list.length}</span>` : ''}</h2>
      ${canCreate ? html`<button type="button" class="btn btn-small btn-primary" data-action="project-new">${icon('plus', 15)} New project</button>` : ''}
    </div>
    ${list.length ? html`<ul class="project-list">${list.map(p => renderProject(p, actor))}</ul>` : html`<p class="muted">No projects to show</p>`}
  </section>`;
}

export function renderProjectForm({ title = '', note = '', editing = false, forName = '', error = '', busy = false }) {
  return html`<form class="sheet-body" data-action="save" novalidate>
    <h2>${editing ? 'Edit project' : forName ? `New project for ${forName}` : 'New project'}</h2>
    <div class="field"><label for="proj-title">Name</label><input id="proj-title" name="title" value="${title}" autocomplete="off" autofocus></div>
    <div class="field"><label for="proj-note">Note (optional)</label><textarea id="proj-note" name="note" rows="3">${note}</textarea></div>
    <p class="form-error" role="alert">${error}</p>
    <div class="sheet-actions">
      <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save'}</button>
      <button type="button" class="btn" data-action="close">Cancel</button>
    </div>
  </form>`;
}

// New project for ownerId (my own, or one a manager gives), or edit an existing one.
export function openProjectForm(ctx, { ownerId, forName = '', existing = null }) {
  const state = { title: existing?.title ?? '', note: existing?.note ?? '', editing: !!existing, forName, error: '', busy: false };
  const sheet = openSheet(html`<div data-role="body"></div>`, { onClose: () => ctx.refresh?.() });
  const body = sheet.el.querySelector('[data-role="body"]');
  const paint = () => mount(body, renderProjectForm(state));
  paint();
  sheet.el.addEventListener('input', (ev) => { if (ev.target.name in state) state[ev.target.name] = ev.target.value; });
  delegate(sheet.el, 'click', { close: () => sheet.close() });
  delegate(sheet.el, 'submit', {
    save: async (form, ev) => {
      ev.preventDefault();
      if (state.busy) return;
      state.busy = true;
      paint();
      try {
        if (existing) await ctx.store.updateProject(existing.id, { title: state.title, note: state.note });
        else await ctx.store.createProject({ ownerId, title: state.title, note: state.note });
        sheet.close();
        toast(existing ? 'Project saved' : 'Project added');
        return;
      } catch (err) {
        state.error = err.message || 'Could not save the project.';
      }
      state.busy = false;
      paint();
    },
  });
}

// Click handlers shared by the Account page and a person's page. Delete asks first.
export function projectHandlers(ctx, { ownerId, forName = '', confirm = confirmSheet }) {
  const find = async id => (await ctx.store.listProjects(ownerId)).find(p => p.id === id);
  const attempt = async fn => { try { await fn(); } catch (err) { toast(err.message || 'Something went wrong'); } };
  return {
    'project-new': () => openProjectForm(ctx, { ownerId, forName }),
    'project-edit': el => attempt(async () => { const p = await find(el.dataset.id); if (p) openProjectForm(ctx, { ownerId, existing: p }); }),
    'project-status': el => attempt(async () => {
      const p = await find(el.dataset.id);
      if (p) await ctx.store.setProjectStatus(p.id, p.status === 'done' ? 'active' : 'done');
    }),
    'project-visibility': el => attempt(async () => {
      const p = await find(el.dataset.id);
      if (p) await ctx.store.setProjectVisibility(p.id, p.visibility === 'public' ? 'private' : 'public');
    }),
    'project-delete': (el) => {
      const id = el.dataset.id;
      confirm('Delete this project?', 'Delete', () => attempt(async () => { await ctx.store.deleteProject(id); toast('Project deleted'); }));
    },
  };
}
