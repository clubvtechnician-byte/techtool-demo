// Write report: text plus up to 4 photos, compressed on the phone before saving.
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { renderPhotoPicker, bindPhotoPicker, revokePhotos, compressPhotos } from '../photo-picker.js';
import { renderMentionList } from './task-form.js';
import { trailingMention, mentionSuggestions } from '../../core/mentions.js';

// vm: { text, photos: { url }[], suggest?: @ suggestions, error?, busy? }
export function renderReportForm({ text = '', photos = [], suggest = [], error = '', busy = false }) {
  return html`
    <form class="sheet-body" data-action="save" novalidate>
      <h2>Write report</h2>
      <div class="field"><label for="report-new-text">Report</label><textarea id="report-new-text" name="text" rows="5" autofocus placeholder="Type @A or @name to tell them">${text}</textarea>
        <div data-role="mentions">${renderMentionList(suggest)}</div></div>
      ${renderPhotoPicker({ photos })}
      <p class="form-error" role="alert">${error}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save'}</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`;
}

export async function openReportForm(ctx) {
  const users = await ctx.store.listUsers();
  const state = { text: '', photos: [], suggest: [], error: '', busy: false };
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

  // @ suggestions follow the word before the caret; a pick completes it as "@LAM " or "@A ".
  // Only the list repaints while typing, so the caret stays where it is.
  const area = () => body.querySelector('textarea[name="text"]');
  const paintMentions = () => {
    const box = body.querySelector('[data-role="mentions"]');
    if (box) mount(box, renderMentionList(state.suggest));
  };
  sheet.el.addEventListener('input', (ev) => {
    if (ev.target.name !== 'text') return;
    state.text = ev.target.value;
    const partial = trailingMention(state.text.slice(0, ev.target.selectionStart));
    state.suggest = partial === null ? [] : mentionSuggestions(partial, users);
    paintMentions();
  });
  bindPhotoPicker(sheet.el, state, paint);
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'mention-pick': (el) => {
      const pick = state.suggest.find(s => s.kind === el.dataset.kind && (s.code ?? s.id) === el.dataset.value);
      const input = area();
      if (!pick || !input) return;
      const caret = input.selectionStart ?? state.text.length;
      const before = state.text.slice(0, caret).replace(/@[\p{L}\p{N}_]*$/u, `@${pick.kind === 'shift' ? pick.code : pick.rosterName} `);
      state.text = before + state.text.slice(caret);
      state.suggest = [];
      input.value = state.text;
      paintMentions();
      input.focus();
      input.setSelectionRange(before.length, before.length);
    },
  });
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
