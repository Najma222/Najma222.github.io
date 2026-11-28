export function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

// A real <a>. External links open in a new tab and say so to screen readers.
export function link(text, href, { external = true } = {}) {
  const a = el('a', '', text);
  a.href = href;
  if (external) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    const arrow = el('span', '', ' ↗');
    arrow.setAttribute('aria-hidden', 'true');
    a.append(arrow, el('span', 'sr-only', ' (opens in a new tab)'));
  }
  return a;
}
