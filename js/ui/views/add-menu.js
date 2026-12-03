// The "+" menu: choose between writing a report and adding a task.
import { html, delegate } from '../dom.js';
import { openSheet } from '../sheet.js';
import { openReportForm } from './report-form.js';
import { openTaskForm } from './task-form.js';
import { openAnnouncementForm } from './announcement.js';

export function renderAddMenu() {
  return html`
    <div class="sheet-body">
      <h2>Add</h2>
      <button type="button" class="btn btn-primary btn-big" data-action="write-report" autofocus>Write report</button>
      <button type="button" class="btn btn-big" data-action="add-task">Add task</button>
      <button type="button" class="btn btn-big" data-action="add-announcement">Announcement</button>
    </div>`;
}

export function openAddMenu(ctx) {
  const sheet = openSheet(renderAddMenu());
  delegate(sheet.el, 'click', {
    'write-report': () => { sheet.close(); openReportForm(ctx); },
    'add-task': () => { sheet.close(); openTaskForm(ctx); },
    'add-announcement': () => { sheet.close(); openAnnouncementForm(ctx); },
  });
}
