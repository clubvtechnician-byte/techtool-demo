// @ mentions: @A, @B, @C (main shifts) and @ROSTERNAME (a person), in any case.
// Used to assign a task while typing its name, and to notify people named in a report.
export const MENTION_SHIFTS = ['A', 'B', 'C'];

// A mention starts the text or follows whitespace; its word is letters, digits or underscore.
const TOKEN = /(?:^|\s)@([\p{L}\p{N}_]+)/gu;
const active = users => users.filter(u => u.active !== false);

// The word being typed after the last @ (possibly ''), or null when the text does not end in a mention.
export function trailingMention(text) {
  const m = /(?:^|\s)@([\p{L}\p{N}_]*)$/u.exec(String(text ?? ''));
  return m ? m[1] : null;
}

export function exactMention(token, users) {
  const t = String(token ?? '').toUpperCase();
  if (!t) return null;
  if (MENTION_SHIFTS.includes(t)) return { kind: 'shift', code: t };
  const u = active(users).find(x => String(x.rosterName).toUpperCase() === t);
  return u ? { kind: 'user', id: u.id, rosterName: u.rosterName } : null;
}

// Main shifts starting with the partial, then people whose roster or display name contains it.
export function mentionSuggestions(partial, users, limit = 8) {
  const p = String(partial ?? '').toUpperCase();
  const shifts = MENTION_SHIFTS.filter(c => c.startsWith(p)).map(code => ({ kind: 'shift', code }));
  const people = active(users)
    .filter(u => String(u.rosterName).toUpperCase().includes(p) || String(u.displayName ?? '').toUpperCase().includes(p))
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
  return String(text).replace(new RegExp(`(^|\\s)@${escaped}(?![\\p{L}\\p{N}_])`, 'iu'), '$1').replace(/\s{2,}/g, ' ').trim();
}
