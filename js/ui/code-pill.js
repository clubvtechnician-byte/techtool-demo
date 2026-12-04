// Shift codes in their Excel colours. The colours travel as two CSS custom
// properties (--code-bg, --code-ink); each stylesheet rule decides where to paint them.
import { html } from './dom.js';
import { codeColors, inkFor, mixHex } from '../core/shift-colors.js';

// Card surface colours (--surface in css/tokens.css) for Dark and Light themes.
export const CARD_DARK = '#12151C';
export const CARD_LIGHT = '#FFFFFF';
// How much of the code's colour a faded cell keeps.
const SOFT = 0.8;

// Only table colours ever reach the style attribute, never the code text itself.
export function codeStyle(code) {
  const { bg, ink } = codeColors(code);
  return `--code-bg:${bg};--code-ink:${ink}`;
}

// The colour faded into the active surface (keep = share of the colour kept), with the ink picked
// again for the faded colour. The month grid keeps 80% so the table does not glare; Roster Day bars
// not on shift now keep 40%. Done in JS rather than CSS color-mix, which older Safari drops.
export function softCodeStyle(code, keep = SOFT, theme = 'dark') {
  const surface = theme === 'light' ? CARD_LIGHT : CARD_DARK;
  const bg = mixHex(codeColors(code).bg, surface, keep);
  return `--code-bg:${bg};--code-ink:${inkFor(bg)}`;
}

export function codePill(code) {
  return html`<span class="code-pill" style="${codeStyle(code)}">${code}</span>`;
}
