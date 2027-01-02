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
  mail: 'M3.5 6h17v12h-17zM3.8 6.4L12 13l8.2-6.6',
  copy: 'M8.5 8.5h11v11h-11zM15.5 8.5V4.5h-11v11h4',
  compass: 'M12 3.2a8.8 8.8 0 1 0 0 17.6a8.8 8.8 0 1 0 0-17.6M15.6 8.4l-2.1 5.1l-5.1 2.1l2.1-5.1z',
  external: 'M8 16L16.5 7.5M9.5 7.5h7v7',
  right: 'M4.5 12h14.5M13.5 6.5L19 12l-5.5 5.5',
  left: 'M19.5 12H5M10.5 6.5L5 12l5.5 5.5',
  up: 'M12 19.5V5M6.5 10.5L12 5l5.5 5.5',
  down: 'M12 4.5V19M6.5 13.5L12 19l5.5-5.5',
  chevronUp: 'M6.5 14.5L12 9l5.5 5.5',
  chevronDown: 'M6.5 9.5L12 15l5.5-5.5',
  pointer: 'M5 5.5l14.5 6.5L5 18.5l3.2-6.5z',
  grid: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM13.5 13.5H20V20h-6.5z',
  layers: 'M12 3.5l8.5 4.5L12 12.5L3.5 8zM3.5 12L12 16.5l8.5-4.5M3.5 16L12 20.5l8.5-4.5',
  user: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4.5 20.5c.9-3.6 3.9-5.5 7.5-5.5s6.6 1.9 7.5 5.5',
  tag: 'M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1 1 0 0 1 0 1.4l-7.3 7.3a1 1 0 0 1-1.4 0zM8 7a1 1 0 1 0 0 2a1 1 0 1 0 0-2',
  route: 'M6 3.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M18 15.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5M6 8.5v3a3 3 0 0 0 3 3h6a3 3 0 0 1 3 3',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  type: 'M4.5 7V4.5h15V7M12 4.5v15M9 19.5h6',
  send: 'M20.5 3.5L10 14M20.5 3.5l-6.5 17l-4-6.5l-6.5-4z',
  key: 'M5.5 11h13v9h-13zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2',
  logout: 'M14 4.5H5.5v15H14M10 12h10.5M17 8.5l3.5 3.5l-3.5 3.5',
  trash: 'M4.5 6.5h15M9.5 6.5V4h5v2.5M6.5 6.5l1 13h9l1-13M10 10v6M14 10v6',
  plus: 'M12 5v14M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  circle: 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16',
  chevronRight: 'M9.5 6.5L15 12l-5.5 5.5',
  eye: 'M2.5 12s3.4-6.5 9.5-6.5s9.5 6.5 9.5 6.5s-3.4 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6',
  eyeOff: 'M2.5 12s3.4-6.5 9.5-6.5s9.5 6.5 9.5 6.5s-3.4 6.5-9.5 6.5S2.5 12 2.5 12zM12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6M4 4l16 16',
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
