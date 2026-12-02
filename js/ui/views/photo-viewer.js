// Full-screen photo viewer. Shows the thumbnail's own URL; tap or Escape closes it.
import { html } from '../dom.js';
import { openSheet } from '../sheet.js';

export function openPhotoViewer(src) {
  const sheet = openSheet(html`<img class="photo-full" src="${src}" alt="Report photo"><button type="button" class="btn photo-close" aria-label="Close photo" autofocus>Close</button>`);
  sheet.el.parentElement.classList.add('photo-viewer');
  sheet.el.addEventListener('click', () => sheet.close());
  return sheet;
}
