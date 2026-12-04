// The "+" menu: choose between writing a report, adding a task, or posting an announcement.
import { html, delegate } from '../dom.js';
import { openSheet } from '../sheet.js';
import { icon } from '../icons.js';
import { can } from '../../core/permissions.js';
import { openReportForm } from './report-form.js';
import { openTaskForm } from './task-form.js';
import { openAnnouncementForm } from './announcement.js';

export function renderAddMenu({ canAnnounce = true } = {}) {
  return html`
    <div class="sheet-body">
      <h2>New entry</h2>
      <div class="add-menu-grid">
        <button type="button" class="add-action-card is-primary" data-action="write-report" autofocus>
          <span class="add-action-ico">${icon('report', 20)}</span>
          <span class="add-action-copy">
            <strong>Write report</strong>
            <span>Log floor work with optional photos and @mentions</span>
          </span>
        </button>
        <button type="button" class="add-action-card" data-action="add-task">
          <span class="add-action-ico">${icon('task', 20)}</span>
          <span class="add-action-copy">
            <strong>Add task</strong>
            <span>Assign to a person or shift with schedule &amp; priority</span>
          </span>
        </button>
        ${canAnnounce ? html`
          <button type="button" class="add-action-card" data-action="add-announcement">
            <span class="add-action-ico">${icon('megaphone', 20)}</span>
            <span class="add-action-copy">
              <strong>Announcement</strong>
              <span>Pin a team-wide notice with read confirmation</span>
            </span>
          </button>` : ''}
      </div>
    </div>`;
}

export function openAddMenu(ctx) {
  const canAnnounce = can(ctx.session, 'announcement.create');
  const sheet = openSheet(renderAddMenu({ canAnnounce }));
  delegate(sheet.el, 'click', {
    'write-report': () => { sheet.close(); openReportForm(ctx); },
    'add-task': () => { sheet.close(); openTaskForm(ctx); },
    'add-announcement': () => { sheet.close(); openAnnouncementForm(ctx); },
  });
}
