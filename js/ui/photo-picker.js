// Photo picker shared by the report form and the service sheet: Take photo / Choose photos buttons,
// previews with remove, and the 4-photo limit. The owner keeps `state = { photos, error }`,
// repaints when asked, and compresses on save.
import { html, delegate } from './dom.js';
import { compressImage } from './image.js';

export const MAX_PHOTOS = 4;

// state.photos: { file, url }[]
export function renderPhotoPicker({ photos = [] }) {
  return html`
    <div class="photo-actions">
      <button type="button" class="btn" data-action="take-photo">Take photo</button>
      <button type="button" class="btn" data-action="choose-photos">Choose photos</button>
      <input class="visually-hidden" type="file" accept="image/*" capture="environment" data-role="take" tabindex="-1" aria-hidden="true">
      <input class="visually-hidden" type="file" accept="image/*" multiple data-role="choose" tabindex="-1" aria-hidden="true">
    </div>
    ${photos.length ? html`<ul class="photo-previews">${photos.map((p, i) => html`
      <li><img src="${p.url}" alt="Photo ${i + 1} to attach"><button type="button" class="photo-remove" data-action="photo-remove" data-index="${i}" aria-label="Remove photo ${i + 1}">×</button></li>`)}</ul>` : ''}`;
}

// Wires the picker inside `sheetEl`. `repaint()` re-renders the owner's markup.
export function bindPhotoPicker(sheetEl, state, repaint) {
  sheetEl.addEventListener('change', (ev) => {
    const input = ev.target;
    if (input.type !== 'file') return;
    const files = [...input.files];
    input.value = '';
    state.error = '';
    for (const file of files) {
      if (state.photos.length >= MAX_PHOTOS) { state.error = 'Up to 4 photos'; break; }
      state.photos.push({ file, url: URL.createObjectURL(file) });
    }
    repaint();
  });
  delegate(sheetEl, 'click', {
    'take-photo': () => sheetEl.querySelector('[data-role="take"]').click(),
    'choose-photos': () => sheetEl.querySelector('[data-role="choose"]').click(),
    'photo-remove': (el) => {
      const [gone] = state.photos.splice(Number(el.dataset.index), 1);
      if (gone) URL.revokeObjectURL(gone.url);
      state.error = '';
      repaint();
    },
  });
}

export const revokePhotos = state => state.photos.forEach(p => URL.revokeObjectURL(p.url));

export async function compressPhotos(state) {
  const blobs = [];
  for (const p of state.photos) blobs.push(await compressImage(p.file));
  return blobs;
}
