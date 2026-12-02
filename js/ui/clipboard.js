// Copy text on a plain http:// page, where navigator.clipboard may be missing.
// Tries the async Clipboard API, then execCommand('copy') through a temporary textarea.
// Resolves to 'clipboard' | 'execCommand' | 'manual'; never throws.
// The caller pre-selects the text for 'manual' so the user can press Ctrl+C.

function copyWithExecCommand(text, doc) {
  let area = null;
  try {
    area = doc.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    Object.assign(area.style, { position: 'fixed', left: '-9999px', top: '0', opacity: '0' });
    if (doc.body.append) doc.body.append(area); else doc.body.appendChild(area);
    area.select();
    area.setSelectionRange?.(0, text.length);
    return doc.execCommand('copy') === true;
  } catch {
    return false;
  } finally {
    try {
      if (area?.remove) area.remove(); else area?.parentNode?.removeChild(area);
    } catch { /* already gone */ }
  }
}

export async function copyText(text, env = { navigator: globalThis.navigator, document: globalThis.document }) {
  const value = String(text);
  try {
    if (env.navigator?.clipboard?.writeText) {
      await env.navigator.clipboard.writeText(value);
      return 'clipboard';
    }
  } catch { /* blocked or rejected: try the next method */ }
  if (env.document && copyWithExecCommand(value, env.document)) return 'execCommand';
  return 'manual';
}
