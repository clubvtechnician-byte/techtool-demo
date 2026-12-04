// Hash routes: '#/board', '#/roster/day/2026-11-20', … -> { name, params }.

// Returns { name, params }, or null for an unknown hash or one that cannot be decoded (a stray "%"
// in a shared link), so the app redirects to the Board instead of showing the crash screen.
export function parseRoute(hash) {
  let parts;
  try {
    parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const [a, b, c] = parts;
  if (!a || (a === 'board' && !b)) return { name: 'board', params: {} };
  if (a === 'board' && parts.length === 2) return { name: 'board', params: { iso: b } };
  if (parts.length === 1 && ['maintenance', 'account', 'requests', 'login', 'floor'].includes(a)) return { name: a, params: {} };
  if (a === 'tools' && parts.length <= 2) return { name: 'tools', params: { id: b } };
  if (a === 'roster' && b === 'day' && parts.length <= 3) return { name: 'roster-day', params: { iso: c } };
  if (a === 'roster' && b === 'month' && parts.length <= 3) return { name: 'roster-month', params: { month: c } };
  if (a === 'person' && b && parts.length === 2) return { name: 'person', params: { userId: b } };
  if (a === 'admin' && b === 'users' && parts.length === 2) return { name: 'admin-users', params: {} };
  if (a === 'admin' && b === 'roster' && parts.length === 2) return { name: 'admin-roster', params: {} };
  return null;
}
