// Write report: text plus up to 4 photos, compressed on the phone before saving.
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { renderPhotoPicker, bindPhotoPicker, revokePhotos, compressPhotos } from '../photo-picker.js';

// vm: { text, photos: { url }[], error?, busy? }
export function renderReportForm({ text = '', photos = [], error = '', busy = false }) {
  return html`
    <form class="sheet-body" data-action="save" novalidate>
      <h2>Write report</h2>
      <div class="field"><label for="report-new-text">Report</label><textarea id="report-new-text" name="text" rows="5" autofocus>${text}</textarea></div>
      ${renderPhotoPicker({ photos })}
      <p class="form-error" role="alert">${error}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save'}</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`;
}

export function openReportForm(ctx) {
  const state = { text: '', photos: [], error: '', busy: false };
  const sheet = openSheet(html`<div data-role="body"></div>`, {
    onClose: () => revokePhotos(state),
  });
  const body = sheet.el.querySelector('[data-role="body"]');

  function paint() {
    const { action, index } = document.activeElement?.dataset ?? {};
    mount(body, renderReportForm(state));
    if (action) body.querySelector(`[data-action="${action}"]${index !== undefined ? `[data-index="${index}"]` : ''}`)?.focus();
  }
  paint();

  sheet.el.addEventListener('input', (ev) => { if (ev.target.name === 'text') state.text = ev.target.value; });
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
        const blobs = await compressPhotos(state);
        await ctx.store.createReport({ text: state.text, photos: blobs });
        sheet.close();
        toast('Report posted');
        return;
      } catch (err) {
        state.error = err.message || 'Could not post the report.';
      }
      state.busy = false;
      paint();
    },
  });
  return sheet;
}
