// @ mentions: @A, @B, @C (main shifts) and a person, by roster name (@LAM) or by display name
// without its spaces (@MrLam). Case and Vietnamese accents are ignored, since a Vietnamese
// keyboard may turn "@a" into "@á". Used to assign a task from its note, and to notify people
// named in a report.
export const MENTION_SHIFTS = ['A', 'B', 'C'];

// A mention starts the text or follows whitespace; its word is letters (with accents), digits or underscore.
const WORD = '[\\p{L}\\p{M}\\p{N}_]';
const TOKEN = new RegExp(`(?:^|\\s)@(${WORD}+)`, 'gu');
const TRAILING = new RegExp(`(?:^|\\s)@(${WORD}*)$`, 'u');
const active = users => users.filter(u => u.active !== false);

// Upper case without accents or spaces: "Mr Lâm" -> "MRLAM", "đ" -> "D".
export function mentionKey(text) {
  return String(text ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'D').replace(/\s+/g, '').toUpperCase();
}

const names = u => [mentionKey(u.rosterName), mentionKey(u.displayName)];

// The word being typed after the last @ (possibly ''), or null when the text does not end in a mention.
export function trailingMention(text) {
  const m = TRAILING.exec(String(text ?? ''));
  return m ? m[1] : null;
}

export function exactMention(token, users) {
  const t = mentionKey(token);
  if (!t) return null;
  if (MENTION_SHIFTS.includes(t)) return { kind: 'shift', code: t };
  const u = active(users).find(x => names(x).includes(t));
  return u ? { kind: 'user', id: u.id, rosterName: u.rosterName } : null;
}

// Main shifts starting with the partial, then people whose roster or display name contains it.
export function mentionSuggestions(partial, users, limit = 8) {
  const p = mentionKey(partial);
  const shifts = MENTION_SHIFTS.filter(c => c.startsWith(p)).map(code => ({ kind: 'shift', code }));
  const people = active(users)
    .filter(u => names(u).some(n => n.includes(p)))
    .map(u => ({ kind: 'user', id: u.id, rosterName: u.rosterName, displayName: u.displayName }));
  return [...shifts, ...people].slice(0, limit);
}

// Every known mention in the text, each once, in order of appearance.
export function findMentions(text, users) {
  const shifts = [];
  const userIds = [];
  for (const [, token] of String(text ?? '').matchAll(TOKEN)) {
    const m = exactMention(token, users);
    if (m?.kind === 'shift' && !shifts.includes(m.code)) shifts.push(m.code);
    if (m?.kind === 'user' && !userIds.includes(m.id)) userIds.push(m.id);
  }
  return { shifts, userIds };
}

// The text without the first @token (any case), with doubled spaces tidied.
export function stripMention(text, token) {
  const escaped = String(token).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return String(text).replace(new RegExp(`(^|\\s)@${escaped}(?!${WORD})`, 'iu'), '$1').replace(/\s{2,}/g, ' ').trim();
}

// Splits text into plain strings and the known mentions in it, for display:
// [{ text } | { mention: { kind, code } | { kind, id, rosterName } }]
export function mentionParts(text, users) {
  const parts = [];
  let last = 0;
  for (const m of String(text).matchAll(TOKEN)) {
    const known = exactMention(m[1], users);
    if (!known) continue;
    const at = m.index + m[0].length - m[1].length - 1;
    parts.push({ text: text.slice(last, at) });
    parts.push({ mention: known });
    last = at + 1 + m[1].length;
  }
  parts.push({ text: text.slice(last) });
  return parts.filter(p => p.mention || p.text);
}
