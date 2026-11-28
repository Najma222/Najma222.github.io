// SMOKE TEST ONLY. Proves the toolchain works (Vite + three + data + fallback list).
// Phase 1 in docs/PLAN.md replaces this with the real architecture.
import * as THREE from 'three';
import projects from './data/projects.json';
import './style.css';

const app = document.getElementById('app');
const ui = document.getElementById('ui');

function webglOK() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

function showList() {
  const { owner, projects: items } = projects;
  const view = el('main', 'list-view');
  view.append(el('h2', '', owner.name), el('p', 'sub', `${owner.tagline} — ${owner.nameMeaning}`));
  items.forEach((p) => {
    const a = el('article');
    a.append(el('h3', '', p.title), el('p', '', p.description));
    a.append(el('p', 'meta', `${p.status}${p.note ? ' · ' + p.note : ''}`));
    if (p.links.repo) {
      const l = el('a', '', 'GitHub repo ↗');
      l.href = p.links.repo; l.target = '_blank'; l.rel = 'noopener';
      a.append(l);
    }
    view.append(a);
  });
  const contact = el('p', 'contact');
  [['Email', `mailto:${owner.email}`], ['GitHub', owner.github], ['LinkedIn', owner.linkedin]].forEach(([t, h]) => {
    const l = el('a', '', t); l.href = h; contact.append(l);
  });
  view.append(contact);
  ui.append(view);
}

if (!webglOK()) {
  showList();
} else {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  app.append(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x05040d);
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 1.5, 6);

  const star = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 24, 24),
    new THREE.MeshBasicMaterial({ color: 0xf0b429 })
  );
  star.name = 'player';
  scene.add(star);

  const pts = new Float32Array(900);
  for (let i = 0; i < pts.length; i++) pts[i] = (Math.random() - 0.5) * 60;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  scene.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbfe9ff, size: 0.08 })));

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    star.position.y = Math.sin(clock.getElapsedTime() * 1.5) * 0.2;
    renderer.render(scene, camera);
  });

  const title = el('div', 'title');
  title.append(el('h1', '', '✦ NAJMA'), el('p', '', 'Toolchain OK — now run Phase 1 in docs/PLAN.md'));
  ui.append(title);

  const skip = el('button', 'btn skip', 'Skip — view as list');
  skip.addEventListener('click', () => { skip.remove(); showList(); });
  ui.append(skip);
}
