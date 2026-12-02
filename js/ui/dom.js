// Auto-escaping HTML template and small DOM helpers.

export class SafeHtml {
  constructor(markup) { this.markup = markup; }
  toString() { return this.markup; }
}

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeText = s => String(s).replace(/[&<>"']/g, c => ESCAPES[c]);

function render(value) {
  if (value === null || value === undefined || value === false) return '';
  if (value instanceof SafeHtml) return value.markup;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeText(value);
}

// Tagged template: every interpolated value is escaped unless it is SafeHtml.
export function html(strings, ...values) {
  let out = strings[0];
  values.forEach((v, i) => { out += render(v) + strings[i + 1]; });
  return new SafeHtml(out);
}

// Mark trusted markup. Never pass user-typed text.
export function raw(str) { return new SafeHtml(String(str)); }

export function mount(el, safe) { el.innerHTML = String(safe); }

// One listener per event type; dispatches by the nearest [data-action] ancestor.
export function delegate(root, eventName, handlers) {
  const listener = (ev) => {
    const el = ev.target instanceof Element ? ev.target.closest('[data-action]') : null;
    if (!el || !root.contains(el)) return;
    const handler = handlers[el.dataset.action];
    if (handler) handler(el, ev);
  };
  root.addEventListener(eventName, listener);
  return () => root.removeEventListener(eventName, listener);
}
