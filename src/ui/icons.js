// Line icons (inline SVG, 24 x 24, drawn in currentColor) used instead of text
// symbols, so the interface reads the same on every system font. Decorative:
// every icon is aria-hidden; the button or link around it carries the name.
// Styled by the .ico rule in style.css, website.css and admin.css.
const NS = 'http://www.w3.org/2000/svg';

const PATHS = {
  sun: 'M12 8.2a3.8 3.8 0 1 0 0 7.6a3.8 3.8 0 1 0 0-7.6M12 2.8v2.1M12 19.1v2.1M2.8 12h2.1M19.1 12h2.1M5.5 5.5l1.5 1.5M17 17l1.5 1.5M5.5 18.5L7 17M17 7l1.5-1.5',
  sound: 'M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4zM15.6 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8',
  muted: 'M4 9.5h3.2L12 5.6v12.8l-4.8-3.9H4zM15.8 9.4l5 5.2M20.8 9.4l-5 5.2',
  replay: 'M4.6 12a7.4 7.4 0 1 0 2.2-5.3M4.4 3.8v3.6H8',
  boat: 'M3 15.5h18l-2.6 4H5.6zM12 3.5v12M12 4.5l6 9H12M10.4 7.2L6.2 13.5h4.2',
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  compass: 'M12 3.2a8.8 8.8 0 1 0 0 17.6a8.8 8.8 0 1 0 0-17.6M15.6 8.4l-2.1 5.1l-5.1 2.1l2.1-5.1z',
  external: 'M8 16L16.5 7.5M9.5 7.5h7v7',
  right: 'M4.5 12h14.5M13.5 6.5L19 12l-5.5 5.5',
  left: 'M19.5 12H5M10.5 6.5L5 12l5.5 5.5',
  up: 'M12 19.5V5M6.5 10.5L12 5l5.5 5.5',
  down: 'M12 4.5V19M6.5 13.5L12 19l5.5-5.5',
  chevronUp: 'M6.5 14.5L12 9l5.5 5.5',
  chevronDown: 'M6.5 9.5L12 15l5.5-5.5',
  pointer: 'M5 5.5l14.5 6.5L5 18.5l3.2-6.5z',
};

export function icon(name, cls = '') {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', `ico ico-${name}${cls ? ` ${cls}` : ''}`);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(NS, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}
