// Shift and leave code colours, taken from the conditional formatting of the TECH
// roster workbook, so every screen paints a code the way the Excel file does.
import { isLeave } from './shifts.js';

export const SHIFT_COLORS = Object.freeze({
  A: '#60497A', A1: '#31869B', A2: '#C4BD97', A3: '#FF6600', A4: '#87CEEB',
  B: '#632523', C: '#76933C', C1: '#E6B8B7', C2: '#FABF8F',
  OFF: '#FFFF00', OFFB: '#C61ECA', OL: '#CCC0DA', PH: '#008000', PHC: '#00B050',
  PR: '#D8E4BC', BTr: '#95B3D7', AL: '#00B0F0', UP: '#BFBFBF',
});

export const UNKNOWN_CODE_COLOR = '#5B7085';
export const INK_DARK = '#0F1720';
export const INK_LIGHT = '#FFFFFF';

// WCAG 2 relative luminance of a #RRGGBB colour.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// The text colour that reads best on `bg`; white wins a tie.
export function inkFor(bg) {
  return contrast(bg, INK_LIGHT) >= contrast(bg, INK_DARK) ? INK_LIGHT : INK_DARK;
}

// a blended into b, channel by channel; t is the weight of a (1 = all a). Returns upper-case #RRGGBB.
export function mixHex(a, b, t) {
  const ch = (hex, i) => parseInt(hex.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map(i => Math.round(ch(a, i) * t + ch(b, i) * (1 - t)).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

export function codeColors(code) {
  const key = String(code ?? '').trim();
  // Own keys only: a roster cell reading "constructor" must not find Object.prototype.
  const bg = Object.hasOwn(SHIFT_COLORS, key) ? SHIFT_COLORS[key] : UNKNOWN_CODE_COLOR;
  return { bg, ink: inkFor(bg) };
}

// 'A' for A, A1…A4 (and any A<digits> a roster defines), 'B', 'C' likewise; null for leave and the rest.
// Leave is checked first because BTr starts with a B.
export function mainShift(code) {
  const c = String(code ?? '').trim();
  if (!c || isLeave(c)) return null;
  return /^([ABC])\d*$/.exec(c)?.[1] ?? null;
}
