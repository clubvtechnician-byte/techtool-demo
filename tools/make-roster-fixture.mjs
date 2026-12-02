// Turns a real TECH roster workbook into an anonymised JSON fixture (the sheet as
// an array of rows). Every real name is replaced by a fake one from FAKE_NAMES.
// Usage: node tools/make-roster-fixture.mjs <input.xlsx> <output.json> [--map <name-map.json>]
// The name map (real -> fake) is private and gitignored; it is shared between runs
// so the same person gets the same fake name in every file. Run November first.
import fs from 'node:fs';
import path from 'node:path';
import * as XLSX from '../vendor/xlsx.mjs';
import { workbookToAoa } from '../js/core/roster-parse.js';
import { FAKE_NAMES } from '../js/data/seed.js';
import { isAllowedFixtureString } from './roster-fixture-allowlist.mjs';

const DEFAULT_MAP = 'test/fixtures/private/name-map.json';

function parseArgs(argv) {
  const args = [];
  let mapPath = DEFAULT_MAP;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--map') mapPath = argv[++i];
    else args.push(argv[i]);
  }
  return { input: args[0], output: args[1], mapPath };
}

const key = s => String(s).trim().toUpperCase();
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function namesBelowNameCell(aoa) {
  for (let r = 0; r < aoa.length; r++) {
    const c = (aoa[r] || []).findIndex(v => typeof v === 'string' && v.trim().toLowerCase() === 'name');
    if (c < 0) continue;
    const names = [];
    for (let i = r + 1; i < aoa.length; i++) {
      const v = (aoa[i] || [])[c];
      if (v === null || v === undefined || String(v).trim() === '') break;
      names.push(key(v));
    }
    return names;
  }
  throw new Error('No "Name" cell found in the workbook');
}

function main() {
  const { input, output, mapPath } = parseArgs(process.argv.slice(2));
  if (!input || !output) {
    console.error('Usage: node tools/make-roster-fixture.mjs <input.xlsx> <output.json> [--map <name-map.json>]');
    process.exit(2);
  }
  const buf = fs.readFileSync(input);
  const aoa = workbookToAoa(XLSX, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));

  const map = fs.existsSync(mapPath) ? JSON.parse(fs.readFileSync(mapPath, 'utf8')) : {};
  const used = new Set(Object.values(map));
  for (const real of namesBelowNameCell(aoa)) {
    if (map[real]) continue;
    const fake = FAKE_NAMES.find(f => !used.has(f));
    if (!fake) throw new Error(`More people than FAKE_NAMES (${FAKE_NAMES.length})`);
    map[real] = fake;
    used.add(fake);
  }
  fs.mkdirSync(path.dirname(mapPath), { recursive: true });
  fs.writeFileSync(mapPath, JSON.stringify(map, null, 2));

  // One pass per cell, longest names first, so a fake name is never re-mapped.
  const reals = Object.keys(map).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(?<![\\p{L}\\p{N}])(${reals.map(escapeRe).join('|')})(?![\\p{L}\\p{N}])`, 'giu');
  let replaced = 0;
  let redacted = 0;
  // Keep string cells by allowlist only; everything else is dropped (never printed).
  const out = aoa.map(row => row.map(cell => {
    if (typeof cell !== 'string') return cell;
    const mapped = cell.replace(re, m => { replaced++; return map[key(m)]; });
    if (isAllowedFixtureString(mapped, FAKE_NAMES)) return mapped;
    redacted++;
    return null;
  }));

  fs.writeFileSync(output, JSON.stringify(out));
  console.log(`Wrote ${output}: ${out.length} rows, ${replaced} name cells replaced, ${redacted} other text cells redacted, ${Object.keys(map).length} people mapped.`);
}

main();
