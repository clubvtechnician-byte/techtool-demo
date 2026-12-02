// Parses the TECH roster workbook (first sheet) into a ParsedRoster.
// The sheet is located by its "Name" cell rather than by fixed addresses, so a
// shifted layout still parses.
import { serialToIso, fmtDay } from './dates.js';
import { DEFAULT_SHIFT_CODES, isLeave } from './shifts.js';

const SERIAL_MIN = 40000;
const SERIAL_MAX = 60000;
export const LEGEND_RE = /^([A-Z][A-Za-z]*\d?)\s*\(\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*\)$/;
const NO_NAME_COLUMN = 'This file has no "Name" column. Is it the TECH roster?';

export function workbookToAoa(XLSX, arrayBuffer) {
  const wb = XLSX.read(new Uint8Array(arrayBuffer), { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
}

const text = cell => (cell === null || cell === undefined ? '' : String(cell).trim());
const isSerial = v => typeof v === 'number' && v >= SERIAL_MIN && v <= SERIAL_MAX;

function findNameCell(aoa) {
  for (let r = 0; r < aoa.length; r++) {
    const row = aoa[r] || [];
    for (let c = 0; c < row.length; c++) {
      if (typeof row[c] === 'string' && row[c].trim().toLowerCase() === 'name') return { r, c };
    }
  }
  return null;
}

// The date row is one of the three rows above "Name" (nearest first); dates start
// in the column next to the name and run while the cells stay valid serials.
function findDateColumns(aoa, nameRow, nameCol) {
  for (let r = nameRow - 1; r >= Math.max(0, nameRow - 3); r--) {
    const row = aoa[r] || [];
    const cols = [];
    for (let c = nameCol + 1; isSerial(row[c]); c++) cols.push({ col: c, iso: serialToIso(row[c]) });
    if (cols.length >= 2) return cols;
  }
  return null;
}

// Shift times come from the leftmost column holding at least 3 "A (06:00 - 14:00)" cells.
function readLegend(aoa) {
  const byCol = new Map();
  for (const row of aoa) {
    (row || []).forEach((cell, c) => {
      const m = typeof cell === 'string' ? LEGEND_RE.exec(cell.trim()) : null;
      if (!m) return;
      if (!byCol.has(c)) byCol.set(c, []);
      byCol.get(c).push({ code: m[1], start: +m[2] * 60 + +m[3], end: +m[4] * 60 + +m[5] });
    });
  }
  const cols = [...byCol.keys()].filter(c => byCol.get(c).length >= 3).sort((a, b) => a - b);
  return cols.length ? byCol.get(cols[0]) : null;
}

export function parseRoster(aoa) {
  const name = findNameCell(aoa);
  if (!name) return { ok: false, error: NO_NAME_COLUMN };
  const dateCols = findDateColumns(aoa, name.r, name.c);
  if (!dateCols) return { ok: false, error: 'Could not find the row of dates above "Name".' };

  const shiftCodes = readLegend(aoa) ?? DEFAULT_SHIFT_CODES.map(s => ({ ...s }));
  const workCodes = new Set(shiftCodes.map(s => s.code));
  const warnings = [];
  const warned = new Set();
  const people = [];

  for (let r = name.r + 1; r < aoa.length; r++) {
    const row = aoa[r] || [];
    const personName = text(row[name.c]);
    if (!personName) break;
    const codes = {};
    for (const { col, iso } of dateCols) {
      const code = text(row[col]) || null;
      codes[iso] = code;
      if (code && !workCodes.has(code) && !isLeave(code) && !warned.has(code)) {
        warned.add(code);
        warnings.push(`Unknown code "${code}" on ${fmtDay(iso)} for ${personName}`);
      }
    }
    people.push({ name: personName, codes });
  }

  const dates = dateCols.map(d => d.iso);
  return {
    ok: true,
    roster: { startDate: dates[0], endDate: dates[dates.length - 1], dates, people, shiftCodes, warnings },
  };
}
