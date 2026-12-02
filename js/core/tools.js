// Tool rules shared by the editor, the store and the tile renderer. Pure: no DOM.

// A link tool may only open http(s) pages, never javascript:, data: or the like.
export const isWebLink = target => /^https?:\/\//i.test(String(target ?? '').trim());

// Returns { ok: true } or { ok: false, error } with the message to show.
export function validateTool({ name, type, target } = {}) {
  if (!String(name ?? '').trim()) return { ok: false, error: 'Give the tool a name.' };
  if (type === 'url') {
    return isWebLink(target) ? { ok: true } : { ok: false, error: 'Enter a link starting with http:// or https://' };
  }
  return String(target ?? '').trim() ? { ok: true } : { ok: false, error: 'Enter the path.' };
}
