// Le monde 3D : une ville côtière filmée comme un blockbuster, de l'heure dorée à la nuit.
// Chaque chapitre est un lieu de la ville. On tourne autour à la souris (ou au doigt), on clique un lieu pour l'ouvrir.
// Rendu : lumière d'environnement tirée du ciel, verre et carrosseries qui le reflètent, mer qui reflète la ville,
// brume de hauteur, rayons de soleil, étalonnage cinéma. Radar avec itinéraire, cartons de titre, bandes cinéma.
// main.js gère les panneaux ; ce module expose window.World et émet des événements.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { sculpt } from './dakar_sculpt.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const root = document.documentElement;
const canvas = document.getElementById('world');
const labelsEl = document.getElementById('labels');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
const lang = () => root.dataset.lang === 'fr' ? 'fr' : 'en';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const QP = (new URLSearchParams(location.search).get('q') || '').replace(/[^a-z]/g, '') || null;
const PERFN = Math.max(10, +new URLSearchParams(location.search).get('perfwin') || 45);

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}

/* ───────────────────────── Le plan ─────────────────────────
   Unités = mètres. La mer est au sud (z positif), le soleil se couche au sud-ouest, au-dessus de l'eau.
   Les rues forment une grille tous les 18 m ; le boulevard du front de mer est en z = 12, avec un terre-plein planté. */
const MOBILE = innerWidth <= 980;
const SPAN = MOBILE ? 117 : 171;
const GX = [], GZ = [];
for (let x = -SPAN; x <= SPAN; x += 18) GX.push(x);
for (let z = 12; z >= (MOBILE ? -114 : -168); z -= 18) GZ.push(z);
const BLVD = 12, RZ = 10.3, SHORE = 25.3, WATER_Y = -0.35;
// Les Mamelles de Dakar, au nord-ouest derrière la ville : dans le champ de la vue d'accueil
const MAM = [{ x: -575, z: -540, R: 175, H: 100 }, { x: -385, z: -625, R: 175, H: 118 }];   // [monument, phare]
const sandY = z => 0.02 - (z - 13) * 0.03;
const SUN_AZ = V(-0.62, 0, 0.78).normalize();      // le soleil se couche au sud-ouest
const MOON_DIR = V(0.45, 0.62, -0.64).normalize();

// Lieux : id et ordre identiques à main.js (touches 1–7). RZ = voie du boulevard suivie par l'itinéraire.
const PLACES = [
  { id: 'me', color: '#e07b2e', pos: [0, 0, 2], lh: 38, hr: 12,
    en: 'Abdou', fr: 'Abdou', ken: 'who I am', kfr: 'qui je suis',
    card: { en: 'The Plaza', fr: 'La Place', sen: 'downtown · who I am', sfr: 'centre-ville · qui je suis' },
    view: { y: 24, r: 58, theta: 0.12, phi: 1.24 }, node: [-9, RZ], tail: [[0, RZ], [0, 8.4]] },
  { id: 'ovh', color: '#4f8fd8', pos: [-18, 0, -15], lh: 66, hr: 15,
    en: 'OVHcloud', fr: 'OVHcloud', ken: 'now · 2026 — 27', kfr: "aujourd'hui · 2026 — 27",
    card: { en: 'OVHcloud', fr: 'OVHcloud', sen: 'Exchange team · the CMDB · 2026 — 27', sfr: 'équipe Exchange · la CMDB · 2026 — 27' },
    view: { y: 30, r: 92, theta: -0.62, phi: 1.12 }, node: [-9, -6], tail: [[-18, -6], [-18, -7.4]] },
  { id: 'quests', color: '#8a6cc0', pos: [18, 0, -15], lh: 26, hr: 11,
    en: 'Projects', fr: 'Projets', ken: 'what I build', kfr: 'ce que je construis',
    card: { en: 'The Workshop', fr: "L'Atelier", sen: 'ImpactCV · Gateway · Crash & Learn', sfr: 'ImpactCV · Gateway · Crash & Learn' },
    view: { y: 8, r: 46, theta: -0.42, phi: 1.08 }, node: [9, -6], tail: [[18, -6], [18, -7.4]] },
  { id: 'arena', color: '#d6a23e', pos: [36, 0, 2], lh: 15, hr: 9,
    en: 'Hackathons', fr: 'Hackathons', ken: 'two podiums', kfr: 'deux podiums',
    card: { en: 'The Arena', fr: "L'Arène", sen: 'Élysée · 3rd prize   QEC · 3rd of 92', sfr: 'Élysée · 3e prix   QEC · 3e sur 92' },
    view: { y: 2, r: 34, theta: 0.55, phi: 0.94 }, node: [27, RZ], tail: [[36, RZ], [36, 9]] },
  { id: 'journey', color: '#d9734e', pos: [-37, 0, 24], lh: 22, hr: 13,
    en: 'Dakar → Rennes', fr: 'Dakar → Rennes', ken: 'the path', kfr: 'le parcours',
    card: { en: 'The Harbour', fr: 'Le Port', sen: 'Dakar → Rennes · ≈ 4,000 km', sfr: 'Dakar → Rennes · ≈ 4 000 km' },
    view: { y: 4, r: 52, theta: -0.55, phi: 1.14 }, node: [-27, RZ], tail: [[-37, RZ], [-37, 21]] },
  { id: 'offduty', color: '#d65f5a', pos: [21, 0, 21.3], lh: 10, hr: 10,
    en: 'Discipline', fr: 'Discipline', ken: 'gym · running · football', kfr: 'muscu · course · foot',
    card: { en: 'The Beach', fr: 'La Plage', sen: 'gym · running · football', sfr: 'muscu · course · foot' },
    view: { y: 0.5, r: 30, theta: 0.3, phi: 1.0 }, node: [9, RZ], tail: [[20, RZ], [20, 17]] },
  { id: 'contact', color: '#3f9f78', pos: [-6, 0, 43], lh: 12, hr: 8,
    en: 'Contact', fr: 'Contact', ken: 'next chapter', kfr: 'prochain chapitre',
    card: { en: 'The Pier', fr: 'La Jetée', sen: 'open to work · 09/2027', sfr: 'dispo en CDI · 09/2027' },
    view: { y: 3, r: 30, theta: 2.47, phi: 1.32 }, node: [-9, RZ], tail: [[-6, RZ], [-6, 19.6, 0.14], [-6, 23, 1.08], [-6, 41, 1.08]] }
];
const RESERVED = { '-18,-15': 1, '18,-15': 1, '0,2': 1, '36,2': 1 };

/* Heures : dorée, bleue, nuit (couleurs sRGB, converties en linéaire par THREE.Color) */
const TOD = [
  { clock: '18:47', en: 'golden hour', fr: 'heure dorée', elev: 0.075, sunC: '#ffa66a', sunI: 8.5, top: '#2a2f8a', mid: '#e27aa8', hor: '#ffab6e', glow: '#ffc06a',
    fogA: '#eb9aa8', fogS: '#ffb07a', fogD: 0.0015, hemiS: '#b6a8e6', hemiG: '#6d4f45', hemiI: 0.12, env: 0.55, exp: 0.85, win: 0.12, lights: 0.8, lamp: 0.06, cLit: '#ffa07e', cDark: '#8a5fa6', stars: 0, rays: 1 },
  { clock: '19:36', en: 'blue hour', fr: 'heure bleue', elev: -0.03, sunC: '#ff7f86', sunI: 1.3, top: '#120f45', mid: '#6d3a92', hor: '#ff6f8e', glow: '#ff7f7a',
    fogA: '#7a4d90', fogS: '#ff7c9c', fogD: 0.0019, hemiS: '#6c76c4', hemiG: '#382a38', hemiI: 0.3, env: 0.7, exp: 1.25, win: 1.4, lights: 2.2, lamp: 1.0, cLit: '#ff7fa4', cDark: '#3a2c78', stars: 0.25, rays: 0.25 },
  { clock: '22:15', en: 'night', fr: 'nuit', elev: -0.3, sunC: '#9db5ff', sunI: 0.7, top: '#04031a', mid: '#160f3e', hor: '#3a1d5e', glow: '#5a2a7a',
    fogA: '#22163f', fogS: '#3a1f58', fogD: 0.0017, hemiS: '#3c4c90', hemiG: '#120e16', hemiI: 0.4, env: 0.5, exp: 1.5, win: 2.5, lights: 3.0, lamp: 1.8, cLit: '#2a2c52', cDark: '#0b0e20', stars: 1, rays: 0 }
];

if (!hasWebGL()) emit('world:unavailable');
else {
  emit('world:progress', 45);   // moteur 3D et modules téléchargés
  (document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) : Promise.resolve())
    // on laisse l'écran afficher l'étape avant la construction, qui bloque le fil
    .then(() => { emit('world:progress', 70); return new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); })
    .then(() => { try { start(); } catch (e) { console.error(e); emit('world:unavailable'); } });
}

/* ───────────────────────── Outils ───────────────────────── */
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const pick = a => a[Math.floor(rnd() * a.length)];
const col = c => new THREE.Color(c);

// Un seul maillage pour des centaines de boîtes : positions, normales, UV (en coordonnées monde) et couleurs
function Builder() {
  const P = [], N = [], U = [], C = [], I = [];
  const R = [0.004, 0.004];
  const quad = (a, b, c, d, n, ua, color) => {
    const o = P.length / 3;
    [a, b, c, d].forEach((p, k) => { const m = Array.isArray(n[0]) ? n[k] : n; P.push(p[0], p[1], p[2]); N.push(m[0], m[1], m[2]); U.push(ua[k][0], ua[k][1]); C.push(color.r, color.g, color.b); });
    I.push(o, o + 1, o + 2, o, o + 2, o + 3);
  };
  return {
    box(cx, y0, cz, w, h, d, color, o = {}) {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
      const su = o.su || 1 / 16, sv = o.sv || 1 / 25.6, uo = o.uo || 0, vo = o.vo || 0, solid = o.solid;
      const side = (s0, s1) => solid ? [R, R, R, R] : [[s0 * su + uo, y0 * sv + vo], [s1 * su + uo, y0 * sv + vo], [s1 * su + uo, y1 * sv + vo], [s0 * su + uo, y1 * sv + vo]];
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], side(x0, x1), color);
      quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], side(-x1, -x0), color);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], side(-z1, -z0), color);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], side(z0, z1), color);
      const tu = o.tu, top = tu ? [[x0 * tu, -z1 * tu], [x1 * tu, -z1 * tu], [x1 * tu, -z0 * tu], [x0 * tu, -z0 * tu]] : [R, R, R, R];
      quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], top, o.roof || color);
      if (o.bottom) quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], [R, R, R, R], color);
    },
    // Prisme à base convexe (points triés par angle croissant) : tours elliptiques, à pans coupés
    prism(pts, y0, h, color, o = {}) {
      const n = pts.length, su = o.su || 1 / 16, sv = o.sv || 1 / 25.6, uo = o.uo || 0, vo = o.vo || 0, y1 = y0 + h, rc = o.roof || color;
      const en = pts.map((a, i) => { const b = pts[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1; return [ez / L, 0, -ex / L]; });
      const vn = i => { const a = en[(i - 1 + n) % n], b = en[i], L = Math.hypot(a[0] + b[0], a[2] + b[2]) || 1; return [(a[0] + b[0]) / L, 0, (a[2] + b[2]) / L]; };
      let u = 0, cx = 0, cz = 0;
      pts.forEach(p => { cx += p[0] / n; cz += p[1] / n; });
      for (let i = 0; i < n; i++) {
        const p0 = pts[i], p1 = pts[(i + 1) % n], L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const u0 = -u * su + uo, u1 = -(u + L) * su + uo; u += L;
        const n0 = o.smooth ? vn(i) : en[i], n1 = o.smooth ? vn((i + 1) % n) : en[i];
        const uv = o.solid ? [R, R, R, R] : [[u1, y0 * sv + vo], [u0, y0 * sv + vo], [u0, y1 * sv + vo], [u1, y1 * sv + vo]];
        quad([p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], [n1, n0, n0, n1], uv, color);
        if (!o.noTop) { const t = P.length / 3; P.push(cx, y1, cz, p1[0], y1, p1[1], p0[0], y1, p0[1]); for (let k = 0; k < 3; k++) { N.push(0, 1, 0); U.push(R[0], R[1]); C.push(rc.r, rc.g, rc.b); } I.push(t, t + 1, t + 2); }
        if (o.bottom) { const t = P.length / 3; P.push(cx, y0, cz, p0[0], y0, p0[1], p1[0], y0, p1[1]); for (let k = 0; k < 3; k++) { N.push(0, -1, 0); U.push(R[0], R[1]); C.push(color.r, color.g, color.b); } I.push(t, t + 1, t + 2); }
      }
    },
    ell(cx, y0, cz, rx, rz, h, color, o = {}) {
      const seg = o.seg || 24, pts = [];
      for (let i = 0; i < seg; i++) { const t = i / seg * Math.PI * 2; pts.push([cx + Math.cos(t) * rx, cz + Math.sin(t) * rz]); }
      this.prism(pts, y0, h, color, { smooth: true, ...o });
    },
    oct(cx, y0, cz, w, d, c, h, color, o = {}) {
      const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
      this.prism([[x1, z0 + c], [x1, z1 - c], [x1 - c, z1], [x0 + c, z1], [x0, z1 - c], [x0, z0 + c], [x0 + c, z0], [x1 - c, z0]], y0, h, color, o);
    },
    // Cylindre vertical (angles arrondis Art déco, réservoirs, parapets)
    cyl(cx, y0, cz, r, h, color, o = {}) {
      const seg = o.seg || 18, su = o.su || 1 / 16, sv = o.sv || 1 / 25.6, a0 = o.a0 || 0, a1 = o.a1 == null ? Math.PI * 2 : o.a1, y1 = y0 + h, uo = o.uo || 0;
      const rc = o.roof || color;
      for (let i = 0; i < seg; i++) {
        const t0 = a0 + (a1 - a0) * i / seg, t1 = a0 + (a1 - a0) * (i + 1) / seg;
        const p0 = [cx + Math.cos(t0) * r, cz + Math.sin(t0) * r], p1 = [cx + Math.cos(t1) * r, cz + Math.sin(t1) * r];
        const tm = (t0 + t1) / 2, n = [Math.cos(tm), 0, Math.sin(tm)];
        const u0 = -t0 * r * su + uo, u1 = -t1 * r * su + uo;
        const uv = o.solid ? [R, R, R, R] : [[u1, y0 * sv], [u0, y0 * sv], [u0, y1 * sv], [u1, y1 * sv]];
        quad([p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], n, uv, color);
        const o2 = P.length / 3; P.push(cx, y1, cz, p1[0], y1, p1[1], p0[0], y1, p0[1]);
        for (let k = 0; k < 3; k++) { N.push(0, 1, 0); U.push(R[0], R[1]); C.push(rc.r, rc.g, rc.b); }
        I.push(o2, o2 + 1, o2 + 2);
      }
    },
    mesh(material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
      g.setIndex(I); g.computeBoundingSphere();
      return new THREE.Mesh(g, material);
    }
  };
}

// Fusion de géométries déjà placées, avec une couleur par morceau (et les UV si tous en ont)
function merge(parts) {
  const geos = parts.map(p => (p.g.index ? p.g.toNonIndexed() : p.g));
  let n = 0; geos.forEach(g => { n += g.attributes.position.count; });
  const withUV = geos.every(g => g.attributes.uv);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3), uv = withUV ? new Float32Array(n * 2) : null;
  let o = 0;
  geos.forEach((g, i) => {
    const c = parts[i].c || col('#ffffff');
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (uv) uv.set(g.attributes.uv.array, o * 2);
    for (let k = 0; k < g.attributes.position.count; k++) cl.set([c.r, c.g, c.b], (o + k) * 3);
    o += g.attributes.position.count;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  if (uv) g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
const at = (g, x, y, z, ry = 0, rx = 0, rz = 0) => { g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); return g; };

/* Matières photo (Poly Haven, CC0) : chargées tout de suite, fondues dans les façades et posées sur le sol dès qu'elles arrivent */
const PH = {};
const PH_READY = Promise.all(['stucco', 'stucco_n', 'concrete', 'concrete_n'].map(k => new Promise(r => { const i = new Image(); i.onload = () => { PH[k] = i; r(); }; i.onerror = () => r(); i.src = 'tex/' + k + '.webp'; })));
// motif répété d'une photo, à la taille voulue (en pixels de la texture)
function photoFill(x, img, size, w, h) {
  const c = document.createElement('canvas'); c.width = c.height = size; c.getContext('2d').drawImage(img, 0, 0, size, size);
  x.fillStyle = x.createPattern(c, 'repeat'); x.fillRect(0, 0, w, h);
}
function photoTex(name, o = {}) {
  const t = new THREE.TextureLoader().load('tex/' + name + '.webp');
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (!name.endsWith('_n')) t.colorSpace = THREE.SRGBColorSpace;
  if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
  return t;
}

function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.redraw = () => { draw(c.getContext('2d'), w, h); t.needsUpdate = true; };
  return t;
}

/* Façades en stuc : 8 × 8 fenêtres par texture (couleur ; rugosité et métal ; fenêtres allumées) */
function stuccoTextures() {
  const S = 1024, cell = 128, plan = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) plan.push({ i, j, balcony: rnd() < 0.22, blind: rnd() < 0.25, gold: rnd() < 0.12, lit: rnd(), tone: rnd() });
  const base = canvasTex(S, S, x => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
    if (PH.stucco) photoFill(x, PH.stucco, 256, S, S);           // enduit réel, une tuile = 4 m
    else for (let k = 0; k < 2600; k++) { x.fillStyle = 'rgba(80,60,50,' + (rnd() * 0.05) + ')'; x.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 6, 1 + rnd() * 3); }
    plan.forEach(p => {
      const px = p.i * cell, py = p.j * cell;
      x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(px, py + 120, cell, 8);
      x.fillStyle = '#efebe4'; x.fillRect(px + 26, py + 18, 76, 88);
      const g = x.createLinearGradient(0, py + 22, 0, py + 102);
      if (p.gold) { g.addColorStop(0, '#f6dcae'); g.addColorStop(1, '#d9a272'); }
      else { const v = 128 + p.tone * 40; g.addColorStop(0, 'rgb(' + (v + 20) + ',' + (v + 30) + ',' + (v + 46) + ')'); g.addColorStop(1, 'rgb(' + (v - 30) + ',' + (v - 22) + ',' + (v - 8) + ')'); }
      x.fillStyle = g; x.fillRect(px + 31, py + 23, 66, 78);
      if (p.blind) { x.fillStyle = 'rgba(240,232,220,.95)'; x.fillRect(px + 31, py + 23, 66, 18 + p.tone * 30); }
      x.fillStyle = '#efebe4'; x.fillRect(px + 62, py + 23, 4, 78);
      x.fillStyle = '#f7f4ee'; x.fillRect(px + 22, py + 104, 84, 6);
      if (p.balcony) { x.fillStyle = 'rgba(40,36,44,.75)'; x.fillRect(px + 18, py + 78, 92, 3); for (let k = 0; k < 10; k++) x.fillRect(px + 20 + k * 9.6, py + 78, 2, 30); x.fillRect(px + 18, py + 106, 92, 3); }
    });
  }, { repeat: true });
  // canal vert = rugosité, canal bleu = métal : le stuc est mat, les vitres sont des miroirs
  const mr = canvasTex(S, S, x => {
    x.fillStyle = 'rgb(0,235,0)'; x.fillRect(0, 0, S, S);
    plan.forEach(p => {
      const px = p.i * cell, py = p.j * cell;
      x.fillStyle = 'rgb(0,150,30)'; x.fillRect(px + 26, py + 18, 76, 88);
      x.fillStyle = 'rgb(0,' + Math.round(12 + p.tone * 26) + ',220)'; x.fillRect(px + 31, py + 23, 66, 78);
      if (p.blind) { x.fillStyle = 'rgb(0,200,0)'; x.fillRect(px + 31, py + 23, 66, 18 + p.tone * 30); }
    });
  }, { repeat: true, linear: true });
  const lit = canvasTex(S, S, x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
    plan.forEach(p => {
      if (p.lit > 0.32) return;
      const px = p.i * cell, py = p.j * cell, k = 0.5 + p.tone * 0.5;
      x.fillStyle = p.lit < 0.03 ? 'rgba(150,190,255,' + k + ')' : 'rgba(255,' + Math.round(170 + 40 * k) + ',' + Math.round(100 + 50 * k) + ',' + k + ')';
      x.fillRect(px + 31, py + 23, 66, 78);
    });
  }, { repeat: true });
  return { base, mr, lit };
}

/* Façades Art déco : fenêtres en bandeau à chaque étage, meneaux fins (16 m × 8 étages par texture) */
function ribbonTextures() {
  const S = 1024, cell = 128, plan = [];
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) plan.push({ i, j, lit: rnd(), tone: rnd(), blind: rnd() < 0.35, pil: rnd() < 0.25 });
  const base = canvasTex(S, S, x => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, S, S);
    if (PH.concrete) photoFill(x, PH.concrete, 256, S, S);       // béton réel
    else for (let k = 0; k < 2200; k++) { x.fillStyle = 'rgba(90,70,60,' + (rnd() * 0.045) + ')'; x.fillRect(rnd() * S, rnd() * S, 2 + rnd() * 6, 1 + rnd() * 3); }
    plan.forEach(p => {
      const px = p.i * 256, py = p.j * cell;
      const sh = x.createLinearGradient(0, py + 24, 0, py + 36); sh.addColorStop(0, 'rgba(60,40,40,.0)'); sh.addColorStop(1, 'rgba(60,40,40,.22)');
      x.fillStyle = sh; x.fillRect(px, py + 24, 256, 12);
      const g = x.createLinearGradient(0, py + 36, 0, py + 98); const v = 120 + p.tone * 50;
      g.addColorStop(0, 'rgb(' + (v + 30) + ',' + (v + 40) + ',' + (v + 52) + ')'); g.addColorStop(1, 'rgb(' + (v - 40) + ',' + (v - 30) + ',' + (v - 16) + ')');
      x.fillStyle = g; x.fillRect(px + (p.pil ? 20 : 0), py + 36, 256 - (p.pil ? 40 : 0), 62);
      if (p.blind) { x.fillStyle = 'rgba(244,236,224,.92)'; x.fillRect(px + 30, py + 36, 120 + p.tone * 90, 14 + p.tone * 20); }
      x.fillStyle = 'rgba(250,247,240,.95)'; for (let m = 0; m < 256; m += 48) x.fillRect(px + m, py + 36, 3, 62);
      x.fillStyle = '#f7f3ec'; x.fillRect(px, py + 98, 256, 5);
    });
  }, { repeat: true });
  const mr = canvasTex(S, S, x => {
    x.fillStyle = 'rgb(0,235,0)'; x.fillRect(0, 0, S, S);
    plan.forEach(p => {
      const px = p.i * 256, py = p.j * cell;
      x.fillStyle = 'rgb(0,' + Math.round(14 + p.tone * 30) + ',215)'; x.fillRect(px + (p.pil ? 20 : 0), py + 36, 256 - (p.pil ? 40 : 0), 62);
      if (p.blind) { x.fillStyle = 'rgb(0,210,0)'; x.fillRect(px + 30, py + 36, 120 + p.tone * 90, 14 + p.tone * 20); }
    });
  }, { repeat: true, linear: true });
  const lit = canvasTex(S, S, x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
    plan.forEach(p => {
      if (p.lit > 0.4) return;
      const px = p.i * 256, py = p.j * cell, k = 0.55 + p.tone * 0.45;
      x.fillStyle = 'rgba(255,' + Math.round(175 + 40 * k) + ',' + Math.round(105 + 50 * k) + ',' + k + ')';
      x.fillRect(px + (p.pil ? 20 : 0), py + 36, 256 - (p.pil ? 40 : 0), 62);
    });
  }, { repeat: true });
  return { base, mr, lit };
}

/* Murs-rideaux des tours de verre : panneaux 1,6 m × 4 m */
function curtainTextures() {
  const S = 512, cell = 64, plan = [];
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) plan.push({ i, j, t: rnd(), lit: rnd() < 0.26 });
  const base = canvasTex(S, S, x => {
    plan.forEach(p => {
      const px = p.i * cell, py = p.j * cell, v = 0.85 + p.t * 0.2;
      x.fillStyle = 'rgb(' + Math.round(168 * v) + ',' + Math.round(186 * v) + ',' + Math.round(204 * v) + ')'; x.fillRect(px, py, cell, cell);
      x.fillStyle = '#d7dbe0'; x.fillRect(px, py, 3, cell); x.fillRect(px, py, cell, 5);
    });
  }, { repeat: true });
  const mr = canvasTex(S, S, x => {
    x.fillStyle = 'rgb(0,18,240)'; x.fillRect(0, 0, S, S);
    plan.forEach(p => { const px = p.i * cell, py = p.j * cell; x.fillStyle = 'rgb(0,' + Math.round(8 + p.t * 34) + ',245)'; x.fillRect(px + 3, py + 5, cell - 3, cell - 5); x.fillStyle = 'rgb(0,110,200)'; x.fillRect(px, py, 3, cell); x.fillRect(px, py, cell, 5); });
  }, { repeat: true, linear: true });
  const lit = canvasTex(S, S, x => {
    x.fillStyle = '#000'; x.fillRect(0, 0, S, S);
    plan.forEach(p => { if (!p.lit) return; const px = p.i * cell, py = p.j * cell; x.fillStyle = 'rgba(225,236,255,' + (0.45 + p.t * 0.5) + ')'; x.fillRect(px + 3, py + 5, cell - 3, cell - 5); });
  }, { repeat: true });
  return { base, mr, lit };
}

function softTexture() {
  return canvasTex(128, 128, x => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
}

// Palmes : folioles fines sur fond transparent
function frondTexture() {
  return canvasTex(128, 512, (x, w, h) => {
    x.clearRect(0, 0, w, h);
    for (let k = 0; k < 64; k++) {
      const y = 16 + k * (h - 32) / 64, L = Math.sin(Math.min(1, (y / h) * 1.15) * Math.PI) * 56 + 6, droop = 10 + (y / h) * 30;
      const g = Math.round(150 + rnd() * 50);
      x.strokeStyle = 'rgb(' + Math.round(g * 0.62) + ',' + g + ',' + Math.round(g * 0.4) + ')'; x.lineWidth = 5;
      [-1, 1].forEach(s => { x.beginPath(); x.moveTo(w / 2, y); x.quadraticCurveTo(w / 2 + s * L * 0.6, y + droop * 0.3, w / 2 + s * L, y + droop); x.stroke(); });
    }
    x.strokeStyle = '#6b7a3c'; x.lineWidth = 6; x.beginPath(); x.moveTo(w / 2, 0); x.lineTo(w / 2, h); x.stroke();
  });
}

const GLSL_NOISE = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }`;
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/* ───────────────────────── Scène ───────────────────────── */
function start() {
  const mobile = () => innerWidth <= 980;
  let Q = QP === 'high' || QP === 'mid' || QP === 'low' ? QP : (MOBILE ? 'mid' : 'high');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // Puce graphique intégrée (portables, téléphones) : on part du niveau bas, la qualité adaptative fera le reste
  const GPU = (() => { try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { return ''; } })();
  if (!QP && /intel|uhd|iris|mali|adreno|powervr|swiftshader|llvmpipe|basic render/i.test(GPU)) Q = 'low';
  let scale = 1;  // baisse si la machine peine encore au niveau bas
  const PR = () => Math.min(devicePixelRatio || 1, Q === 'high' ? 1.6 : Q === 'mid' ? 1.25 : 1) * scale;
  renderer.setPixelRatio(PR());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const msaa = Q !== 'low';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 3000);

  /* État de l'heure (0 dorée → 1 bleue → 2 nuit) */
  const S = {
    sunDir: V(0, 1, 0), sunC: col('#fff'), top: col('#000'), mid: col('#000'), hor: col('#000'), glow: col('#000'), fogA: col('#000'), fogS: col('#000'),
    hemiS: col('#000'), hemiG: col('#000'), cLit: col('#000'), cDark: col('#000'), sunI: 1, hemiI: 1, env: 1, exp: 1, win: 1, lights: 1, lamp: 0, stars: 0, rays: 1, fogD: 0.002, elev: 0.1, night: 0
  };
  let tod = 0, todGoal = 0;
  const lerpC = (o, a, b, t) => o.copy(col(a)).lerp(col(b), t);
  function applyTod(v) {
    const i = Math.min(1, Math.floor(v)), t = v - i, A = TOD[i], B = TOD[i + 1];
    ['sunC', 'top', 'mid', 'hor', 'glow', 'fogA', 'fogS', 'hemiS', 'hemiG', 'cLit', 'cDark'].forEach(k => lerpC(S[k], A[k], B[k], t));
    ['sunI', 'hemiI', 'env', 'exp', 'win', 'lights', 'lamp', 'stars', 'rays', 'fogD', 'elev'].forEach(k => { S[k] = A[k] + (B[k] - A[k]) * t; });
    S.night = THREE.MathUtils.clamp(v / 2, 0, 1);
    const e = S.elev;
    S.sunDir.set(SUN_AZ.x * Math.cos(e), Math.sin(e), SUN_AZ.z * Math.cos(e)).normalize();
  }
  applyTod(0);

  /* Ciel : dégradé, disque solaire, nuages éclairés par-dessous, étoiles et lune la nuit */
  const skyU = { uTime: { value: 0 }, uSun: { value: S.sunDir }, uTop: { value: S.top }, uMid: { value: S.mid }, uHor: { value: S.hor }, uGlow: { value: S.glow },
    uCLit: { value: S.cLit }, uCDark: { value: S.cDark }, uStars: { value: 0 }, uMoon: { value: MOON_DIR } };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: GLSL_NOISE + `
      varying vec3 vP; uniform float uTime, uStars; uniform vec3 uSun, uTop, uMid, uHor, uGlow, uCLit, uCDark, uMoon;
      void main(){
        vec3 d = normalize(vP); float h = d.y, sd = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.3, h));
        c = mix(c, uTop, smoothstep(0.22, 0.95, h));
        float az = max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.0);
        c += uGlow * pow(az, 6.0) * (1.0 - smoothstep(0.0, 0.42, h)) * 0.85;
        float vis = smoothstep(-0.035, 0.01, uSun.y);
        c += uGlow * (pow(sd, 1600.0) * 60.0 + pow(sd, 120.0) * 1.2 + pow(sd, 10.0) * 0.15) * vis;
        vec2 q = d.xz / (h + 0.09);
        float cl = fbm(q * vec2(0.36, 1.1) + vec2(uTime * 0.003, 0.0)) + 0.35 * fbm(q * 3.0 - uTime * 0.002);
        cl = smoothstep(0.75, 1.1, cl) * smoothstep(0.01, 0.07, h) * smoothstep(0.55, 0.1, h);
        vec3 cc = mix(uCLit, uCDark, smoothstep(0.03, 0.35, h)) + uGlow * pow(az, 4.0) * 0.6;
        c = mix(c, cc, cl * 0.85);
        if (uStars > 0.0) {
          vec2 sp = d.xz / (h + 1.0) * 380.0; float st = step(0.996, hash(floor(sp))) * smoothstep(0.05, 0.4, h);
          c += vec3(0.9, 0.92, 1.0) * st * uStars * (0.6 + 0.4 * sin(uTime * 3.0 + hash(floor(sp)) * 40.0));
          float md = max(dot(d, uMoon), 0.0); c += vec3(0.75, 0.8, 1.0) * (pow(md, 3000.0) * 6.0 + pow(md, 60.0) * 0.25) * uStars;
        }
        c = mix(c, uHor * 0.85, smoothstep(0.0, -0.06, h));
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 48, 24), skyMat); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

  /* Lumière : soleil (puis lune) avec ombres, hémisphère faible, environnement généré depuis le ciel */
  const hemi = new THREE.HemisphereLight('#fff', '#000', 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff', 1);
  sun.castShadow = true;
  const SM = Q === 'high' ? 4096 : 2048;
  sun.shadow.mapSize.set(SM, SM); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  Object.assign(sun.shadow.camera, { left: -120, right: 120, top: 120, bottom: -120, near: 10, far: 650 });
  sun.target.position.set(0, 0, -12); scene.add(sun, sun.target);

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(90, 32), new THREE.MeshBasicMaterial({ color: '#000' })); envGround.rotation.x = -Math.PI / 2; envGround.position.y = -3; envScene.add(envGround);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envAt = -1;
  function updateEnv() {
    envGround.material.color.copy(S.hor).multiplyScalar(0.5).lerp(col('#8f7f76'), 0.5).multiplyScalar(1 - S.night * 0.85);
    const rt = pmrem.fromScene(envScene, 0, 1, 400);
    if (envRT) envRT.dispose();
    envRT = rt; scene.environment = rt.texture; envAt = tod;
  }

  /* Textures et matériaux */
  const ST = stuccoTextures(), RT = ribbonTextures(), CT = curtainTextures(), SOFT = softTexture(), FROND = frondTexture();
  const stuccoMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: ST.base, roughnessMap: ST.mr, metalnessMap: ST.mr, roughness: 1, metalness: 1, emissiveMap: ST.lit, emissive: '#ffffff', emissiveIntensity: 0.12 });
  const glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: CT.base, roughnessMap: CT.mr, metalnessMap: CT.mr, roughness: 1, metalness: 1, emissiveMap: CT.lit, emissive: '#ffffff', emissiveIntensity: 0.1, envMapIntensity: 1.25 });
  const decoMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: RT.base, roughnessMap: RT.mr, metalnessMap: RT.mr, roughness: 1, metalness: 1, emissiveMap: RT.lit, emissive: '#ffffff', emissiveIntensity: 0.12 });
  const railMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.85 });
  const vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 });
  const metalMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const asphaltTex = canvasTex(256, 256, x => {
    x.fillStyle = '#7d7a80'; x.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 9000; k++) { const v = 90 + rnd() * 70; x.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 4) + ',.5)'; x.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
    for (let k = 0; k < 14; k++) { x.strokeStyle = 'rgba(40,38,44,.25)'; x.lineWidth = 1 + rnd() * 2; x.beginPath(); x.moveTo(rnd() * 256, rnd() * 256); x.lineTo(rnd() * 256, rnd() * 256); x.stroke(); }
  }, { repeat: true });
  const groundMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: asphaltTex, roughness: 0.7, metalness: 0.08 });
  // asphalte réel : couleur et relief
  groundMat.map = photoTex('asphalt'); groundMat.normalMap = photoTex('asphalt_n'); groundMat.normalScale.set(0.7, 0.7); groundMat.roughness = 0.85;
  PH_READY.then(() => {
    ST.base.redraw(); RT.base.redraw();
    // relief : l'enduit et le béton ont du grain, les vitres restent lisses
    const nrm = (img, flat) => canvasTex(1024, 1024, x => { if (img) photoFill(x, img, 256, 1024, 1024); else { x.fillStyle = 'rgb(128,128,255)'; x.fillRect(0, 0, 1024, 1024); } x.fillStyle = 'rgb(128,128,255)'; flat(x); }, { repeat: true, linear: true });
    stuccoMat.normalMap = nrm(PH.stucco_n, x => { for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) x.fillRect(i * 128 + 26, j * 128 + 18, 76, 88); });
    decoMat.normalMap = nrm(PH.concrete_n, x => { for (let j = 0; j < 8; j++) x.fillRect(0, j * 128 + 36, 1024, 62); });
    stuccoMat.normalScale.set(0.9, 0.9); decoMat.normalScale.set(0.8, 0.8);
    stuccoMat.needsUpdate = decoMat.needsUpdate = true;
  });
  const lambert = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, metalness: 0.02 });

  /* Mer : reflet plan de la ville (tours, soleil, ciel), vagues, écume sur le rivage */
  const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
  const texMat = new THREE.Matrix4();
  const waterU = { uTime: { value: 0 }, uSun: { value: S.sunDir }, uSunC: { value: S.sunC }, uGlow: { value: S.glow }, uCam: { value: V(0, 0, 0) }, uShore: { value: SHORE },
    uTop: { value: S.top }, uHor: { value: S.hor }, uRefl: { value: reflRT.texture }, uTexMat: { value: texMat }, uHasRefl: { value: 0 }, uSunVis: { value: 1 }, uNight: { value: 0 } };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000, 1, 1), new THREE.ShaderMaterial({
    uniforms: waterU,
    vertexShader: 'uniform mat4 uTexMat; varying vec3 vW; varying vec4 vR; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vR = uTexMat * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: GLSL_NOISE + `
      varying vec3 vW; varying vec4 vR;
      uniform float uTime, uShore, uHasRefl, uSunVis, uNight; uniform vec3 uSun, uSunC, uGlow, uCam, uTop, uHor; uniform sampler2D uRefl;
      void main(){
        vec2 p = vW.xz; float t = uTime;
        vec2 g = vec2(noise(p * 0.08 + vec2(t * 0.05, t * 0.03)) - 0.5, noise(p * 0.08 - vec2(t * 0.04, -t * 0.05) + 7.0) - 0.5) * 0.5
               + vec2(noise(p * 0.35 + t * 0.25) - 0.5, noise(p * 0.33 - t * 0.22 + 3.0) - 0.5) * 0.3
               + vec2(noise(p * 1.6 + t * 0.9) - 0.5, noise(p * 1.5 - t * 0.8 + 9.0) - 0.5) * 0.12;
        float dist = length(uCam - vW);
        g *= mix(1.0, 0.35, smoothstep(60.0, 600.0, dist));
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(uCam - vW);
        float fres = 0.02 + 0.98 * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 refl;
        if (uHasRefl > 0.5) { vec2 ruv = vR.xy / vR.w + n.xz * 0.04; refl = texture2D(uRefl, ruv).rgb; }
        else { refl = mix(uHor, uTop, smoothstep(0.0, 0.5, max(r.y, 0.0))) + uGlow * pow(max(dot(normalize(r.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.4, r.y)) * 0.8; }
        float near = smoothstep(uShore + 26.0, uShore, vW.z);
        vec3 body = mix(vec3(0.004, 0.025, 0.045), vec3(0.03, 0.16, 0.17), near) * (1.0 - uNight * 0.7) + uHor * 0.04;
        vec3 c = mix(body, refl, clamp(fres * 1.05 + 0.1, 0.0, 1.0));
        float s = max(dot(r, uSun), 0.0);
        c += uSunC * uSunVis * (pow(s, 900.0) * 16.0 + pow(s, 90.0) * 1.2 + pow(s, 12.0) * 0.1);
        float d = vW.z - uShore + (noise(p * vec2(0.15, 0.5) + t * 0.2) - 0.5) * 1.2;
        float foam = smoothstep(1.4, 0.0, d) * (0.55 + 0.45 * sin(d * 5.0 - t * 1.6)) * step(-0.3, d);
        c = mix(c, vec3(0.85, 0.82, 0.78) * (1.0 - uNight * 0.8) + uGlow * 0.08, clamp(foam, 0.0, 1.0) * 0.7);
        gl_FragColor = vec4(c, 1.0);
      }`
  }));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y; water.updateMatrixWorld(); scene.add(water);

  /* Sol : terre ferme, plage en pente douce sous l'eau */
  const land = new THREE.Mesh(new THREE.PlaneGeometry(9000, 4500), lambert('#b5a596'));
  land.rotation.x = -Math.PI / 2; land.position.set(0, 0, 13 - 2250); land.receiveShadow = true; scene.add(land);
  {
    const g = new THREE.PlaneGeometry(2400, 44, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, 13 + 22);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, sandY(p.getZ(i)));
    g.computeVertexNormals();
    const sandTex = canvasTex(256, 256, x => { x.fillStyle = '#ecd3a4'; x.fillRect(0, 0, 256, 256); for (let k = 0; k < 7000; k++) { const v = rnd(); x.fillStyle = v < 0.5 ? 'rgba(255,245,225,.5)' : 'rgba(170,135,95,.35)'; x.fillRect(rnd() * 256, rnd() * 256, 1, 1); } }, { repeat: true });
    sandTex.repeat.set(300, 6);
    // sable réel, teinté sable doré de Dakar, avec son relief
    const sandMat = new THREE.MeshStandardMaterial({ map: photoTex('sand', { repeat: [600, 11] }), normalMap: photoTex('sand_n', { repeat: [600, 11] }), color: '#ffe9c4', roughness: 0.95 });
    const sand = new THREE.Mesh(g, sandMat); sand.receiveShadow = true; scene.add(sand);
  }

  /* La ville */
  let flat = Builder(), stucco = Builder(), deco = Builder(), glass = Builder(), trim = Builder(), rail = Builder(), metal = Builder(), lights = Builder(), farS = Builder(), farG = Builder();
  const ASPH = col('#5b585f'), SIDE = col('#cfc5b6'), MARK = col('#f2ede4'), GRASS = col('#7aa35a'), PROM = col('#ead9c2');
  const xMin = GX[0], xMax = GX[GX.length - 1], zMin = GZ[GZ.length - 1];
  const G = { tu: 1 / 6 };
  GZ.forEach(z => {
    const w = z === BLVD ? 9 : 5;
    flat.box(0, 0, z, xMax - xMin + 5, 0.04, w, ASPH, G);
    for (let x = xMin; x < xMax; x += 4) {
      if (GX.some(gx => Math.abs(gx - x - 1) < 3.5)) continue;
      if (z === BLVD) { flat.box(x + 1, 0.04, z - 2.75, 2, 0.012, 0.12, MARK, { solid: true }); flat.box(x + 1, 0.04, z + 2.75, 2, 0.012, 0.12, MARK, { solid: true }); }
      else flat.box(x + 1, 0.04, z, 1.8, 0.012, 0.14, MARK, { solid: true });
    }
  });
  // Terre-plein central du boulevard, planté de palmiers
  for (let i = 0; i < GX.length - 1; i++) {
    flat.box(GX[i] + 10, 0, BLVD, 10, 0.2, 1.6, col('#d9d0c2'), G);
    flat.box(GX[i] + 10, 0.2, BLVD, 9.6, 0.02, 1.2, GRASS, G);
  }
  // Promenade côté plage
  flat.box(0, 0, 18.2, 2400, 0.12, 3.2, PROM, G);
  GX.forEach(x => {
    flat.box(x, 0, (BLVD + zMin) / 2 - 1, 5, 0.047, BLVD - zMin + 2, ASPH, G);
    for (let z = zMin; z < BLVD - 4; z += 4) {
      if (GZ.some(gz => Math.abs(gz - z - 1) < 3.5)) continue;
      flat.box(x, 0.047, z + 1, 0.14, 0.012, 1.8, MARK, { solid: true });
    }
    for (let k = -4; k <= 4; k++) if (Math.abs(k) > 0) flat.box(x + 3.8, 0.04, BLVD + k * 0.95, 1.6, 0.014, 0.5, MARK, { solid: true });
  });

  const PASTEL = ['#f4c3c1', '#f7d7aa', '#bfe2d4', '#f4ead8', '#c8d9ef', '#dccbed', '#f9e7a6', '#fbf6ee', '#f2b8a2', '#a9dcd8'];
  const CITY = ['#ddd5ca', '#cfc6ba', '#e6e0d6', '#cdd2d7', '#d9cdbd'];
  const GLASSC = ['#b9c9da', '#c4d3df', '#aec3d6', '#c9d0d8', '#b8cbd2', '#a9bfcf'];
  const CONDO = ['#8fb3c9', '#7fa5bd', '#9cbfc9', '#a8bccc', '#b3c4cf'];
  const ACCENT = ['#3f9f8f', '#e8806a', '#5b6fb0', '#f0b85a', '#d46a8a', '#4f8fb8'];
  const SIGN = ['#ff3fa4', '#2ef2ff', '#ffd23f', '#7dff9a', '#ff7a3d'];
  const HOTELS = ['TERANGA', 'NGOR', 'YOFF', 'GORÉE', 'MÉDINA', 'FANN', 'ALMADIES', 'OUAKAM'];
  const towerness = (x, z) => Math.exp(-(((x + 22) ** 2) / 1900 + ((z + 34) ** 2) / 1300));
  const signs = [], pools = [], trees = [];
  const WHITE = col('#fbf8f2'), RAIL = col('#d3e3ec');
  const GO = { su: 1 / 12.8, sv: 1 / 32 }, CO = { su: 1 / 12.8, sv: 1 / 25.6 };
  const u8 = () => Math.floor(rnd() * 8) / 8;

  // Volume d'hôtel : boîte, ou boîte + quart de cylindre pour l'angle arrondi (round = +1 à droite, -1 à gauche)
  function hotelVolume(b, hx, bz, hw, dd, y, h, round, color, o) {
    if (!round) { b.box(hx, y, bz, hw, h, dd, color, o); return; }
    const fz = bz + dd / 2, kx = hx + round * (hw / 2 - 2.4), kz = fz - 2.4;
    b.box(hx - round * 1.2, y, bz, hw - 2.4, h, dd, color, o);
    b.box(kx, y, bz - 1.2, 4.8, h, dd - 2.4, color, o);
    b.cyl(kx, y, kz, 2.4, h, color, { ...o, a0: round > 0 ? -Math.PI / 2 : Math.PI / 2, a1: round > 0 ? Math.PI / 2 : Math.PI * 1.5, seg: 12 });
  }
  // Hôtel Art déco du front de mer : 3 à 5 étages, fenêtres en bandeau, casquettes filantes, pylône à enseigne, attique en gradins
  function hotel(hx, bz, hw, dd, round) {
    const c = col(pick(PASTEL)), nf = 3 + Math.floor(rnd() * 3), h = 3.2 * (nf + 1) - 0.16, Y = 0.16, fz = bz + dd / 2;
    const o = { uo: u8() }, roof = col('#e9e2d6'), acc = col(pick(ACCENT));
    hotelVolume(deco, hx, bz, hw, dd, Y, h, round, c, o);
    const sx = round ? hx - round * 1.2 : hx, sw = round ? hw - 2.4 : hw, kx = hx + round * (hw / 2 - 2.4), kz = fz - 2.4;
    const arc = { a0: round > 0 ? -Math.PI / 2 : Math.PI / 2, a1: round > 0 ? Math.PI / 2 : Math.PI * 1.5, seg: 12, solid: true };
    for (let f = 1; f <= nf; f++) {
      const y = 3.2 * f + 2.46;
      trim.box(sx, y, fz + 0.37, sw + 0.05, 0.12, 0.75, WHITE, { solid: true, bottom: true });
      if (round) trim.cyl(kx, y, kz, 3.15, 0.12, WHITE, arc);
    }
    trim.box(sx, Y + h - 0.75, fz + 0.06, sw, 0.36, 0.12, acc, { solid: true });
    if (round) trim.cyl(kx, Y + h - 0.75, kz, 2.46, 0.36, acc, arc);
    hotelVolume(trim, hx, bz, hw + 0.15, dd + 0.15, Y + h, 0.9, round, c, { solid: true, roof });
    const px = round ? hx - round * hw * 0.16 : hx + (rnd() - 0.5) * hw * 0.3, ext = 3.5 + rnd() * 2.5, top = Y + h + ext;
    trim.box(px, Y + h + 0.9, bz + dd * 0.08, hw * 0.42, 1.3, dd * 0.55, c, { solid: true, roof });
    trim.box(px, Y + h + 2.2, bz + dd * 0.14, hw * 0.2, 1.1, dd * 0.32, c, { solid: true, roof });
    trim.box(px, 3.2, fz + 0.4, 1.7, top - 3.2, 0.8, rnd() < 0.5 ? WHITE : acc, { solid: true });
    signs.push({ x: px, y: top - 2.9, z: fz + 0.83 });
    lights.box(sx, Y + h + 0.92, fz + 0.16, sw, 0.08, 0.08, col(pick(SIGN)), { solid: true });
    trim.box(sx, 3.05, fz + 0.95, sw - 0.6, 0.14, 1.9, col(pick(['#e86a5a', '#3f8f88', '#f0b85a', '#5b6fb0', '#f4efe6', '#2f5f6a'])), { solid: true, bottom: true });
    if (hw > 9 && rnd() < 0.6) pools.push({ x: hx + (round ? -round * 2.5 : 2.5), y: Y + h + 0.9, z: bz - dd * 0.22, w: hw * 0.3, d: dd * 0.32 });
  }

  // Tour d'habitation : socle, vitrage teinté, balcon filant à chaque étage avec garde-corps vitré
  function condo(cx, cz, w, d, T) {
    const Y = 0.16, podH = 4.8;
    stucco.box(cx, Y, cz, w - 1.2, podH, d - 1.2, col(pick(CITY)), { uo: u8(), vo: u8() });
    trim.box(cx, Y + podH, cz, w - 1, 0.45, d - 1, WHITE, { solid: true, roof: col('#dfe6e2') });
    const nf = 8 + Math.floor(rnd() * 8 + T * 10), y0 = Y + podH + 0.45, H = nf * 3.2;
    const gc = col(pick(CONDO)), wc = col(pick(['#fbf8f2', '#f4efe6', '#eef0ee', '#f6efe8']));
    if (rnd() < 0.5) {
      const rx = (w - 4) / 2 * (0.8 + rnd() * 0.15), rz = (d - 4) / 2 * (0.62 + rnd() * 0.25), seg = 28;
      glass.ell(cx, y0, cz, rx, rz, H, gc, { seg, ...CO, uo: u8() });
      for (let f = 1; f <= nf; f++) {
        const y = y0 + f * 3.2 - 0.22;
        trim.ell(cx, y, cz, rx + 1.25, rz + 1.25, 0.22, wc, { seg, solid: true, bottom: true });
        rail.ell(cx, y + 0.22, cz, rx + 1.2, rz + 1.2, 1.0, RAIL, { seg, solid: true, noTop: true });
      }
      trim.ell(cx, y0 + H, cz, rx + 1.25, rz + 1.25, 2.4, wc, { seg, solid: true });
      metal.box(cx, y0 + H + 2.4, cz, rx, 1.5, rz * 0.8, col('#c9ccd0'), { solid: true });
    } else {
      const lw = w - 6.5, ld = d - 6.5;
      glass.box(cx, y0, cz, lw, H, ld, gc, { ...CO, uo: u8() });
      for (let f = 1; f <= nf; f++) {
        const y = y0 + f * 3.2 - 0.22, ry = y + 0.22;
        trim.box(cx, y, cz, lw + 2.6, 0.22, ld + 2.6, wc, { solid: true, bottom: true });
        rail.box(cx, ry, cz + ld / 2 + 1.27, lw + 2.6, 1.0, 0.06, RAIL, { solid: true });
        rail.box(cx, ry, cz - ld / 2 - 1.27, lw + 2.6, 1.0, 0.06, RAIL, { solid: true });
      }
      [-1, 1].forEach(s => trim.box(cx + s * (lw / 2 + 1.15), y0, cz, 0.3, H + 1.8, ld + 2.8, wc, { solid: true }));
      trim.box(cx, y0 + H, cz, lw + 2.6, 1.8, ld + 2.8, wc, { solid: true });
      if (rnd() < 0.5) lights.box(cx, y0 + H + 1.8, cz + ld / 2 + 1.4, lw + 2.6, 0.08, 0.08, col('#fff1dc'), { solid: true });
    }
    return y0 + H + 2;
  }

  // Tour de bureaux : pans coupés et retraits successifs, ou cylindre ; couronne éclairée
  function office(cx, cz, w, d, T) {
    const Y = 0.16, gc = col(pick(GLASSC));
    trim.box(cx, Y, cz, w - 0.8, 5.5, d - 0.8, col('#e7e1d8'), { solid: true, roof: col('#d9d3ca') });
    lights.box(cx, Y + 5.5, cz + (d - 0.8) / 2, w - 0.8, 0.08, 0.08, col('#fff1dc'), { solid: true });
    const H = 32 + T * 58 * (0.6 + rnd() * 0.6);
    let y = Y + 5.5, ww = w - 2.5, dd = d - 2.5;
    if (rnd() < 0.25) {
      const r = Math.min(ww, dd) / 2;
      glass.ell(cx, y, cz, r, r, H, gc, { seg: 32, ...GO, uo: u8() });
      trim.ell(cx, y + H, cz, r + 0.15, r + 0.15, 1.2, col('#dfe3e8'), { seg: 32, solid: true });
      metal.box(cx, y + H + 1.2, cz, 0.3, 10 + rnd() * 8, 0.3, col('#d8d8d8'), { solid: true });
      return y + H + 1.2;
    }
    const tiers = rnd() < 0.55 ? 3 : 2;
    let left = H;
    for (let k = 0; k < tiers; k++) {
      const th = k === tiers - 1 ? left : left * 0.62;
      glass.oct(cx, y, cz, ww, dd, Math.min(ww, dd) * 0.2, th, gc, { ...GO, uo: u8() });
      y += th; left -= th;
      trim.oct(cx, y, cz, ww + 0.2, dd + 0.2, Math.min(ww, dd) * 0.2, 0.6, col('#dfe3e8'), { solid: true });
      lights.box(cx, y + 0.6, cz + dd / 2 + 0.1, ww * 0.55, 0.08, 0.08, col('#fff1dc'), { solid: true });
      y += 0.6; ww *= 0.74; dd *= 0.74;
    }
    metal.box(cx, y, cz, ww * 0.8, 2, dd * 0.8, col('#c9ccd0'), { solid: true });
    if (rnd() < 0.5) metal.box(cx, y + 2, cz, 0.3, 8 + rnd() * 10, 0.3, col('#d8d8d8'), { solid: true });
    return y + 2;
  }

  // Petits immeubles de ville : quatre lots, toits techniques ; les lots vides deviennent des jardins plantés
  function lowrise(x0, z0, w, d, T, far) {
    for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) {
      const bx = x0 + w / 4 + a * w / 2, bz = z0 + d / 4 + b * d / 2;
      if (rnd() < 0.05) {
        flat.box(bx, 0.16, bz, w / 2 - 0.6, 0.04, d / 2 - 0.6, col('#7c9a5a'), G);
        for (let k = 0; k < 6; k++) trees.push([bx + (rnd() - 0.5) * 3, bz + (rnd() - 0.5) * 3, 0.75 + rnd() * 0.5]);
        continue;
      }
      const lw = w / 2 - 1.2 - rnd() * 1.4, ld = d / 2 - 1.2 - rnd() * 1.4;
      const h = 6.6 + Math.floor(rnd() * 4 + T * 4) * 3.2;
      const c = col(pick(rnd() < 0.55 ? PASTEL : CITY));
      if (LOTS) LOTS.push({ a, b, bx, bz, lw, ld, h });
      stucco.box(bx, 0.16, bz, lw, h, ld, c, { uo: u8(), vo: u8() });
      trim.box(bx, 0.16 + h, bz, lw + 0.25, 0.6, ld + 0.25, c, { solid: true, roof: col('#ddd6cc') });
      if (rnd() < 0.5) { const tx = bx + (rnd() - 0.5) * lw * 0.4, tz = bz + (rnd() - 0.5) * ld * 0.4; metal.cyl(tx, 0.16 + h + 1.6, tz, 1, 2.2, col('#9a8573'), { seg: 10, solid: true }); [-0.6, 0.6].forEach(dx => metal.box(tx + dx, 0.16 + h, tz, 0.12, 1.6, 0.12, col('#6a5c50'), { solid: true })); }
      for (let k = 0; k < 2; k++) if (rnd() < 0.6) metal.box(bx + (rnd() - 0.5) * lw * 0.6, 0.16 + h + 0.6, bz + (rnd() - 0.5) * ld * 0.6, 1.4, 0.9, 1.1, col('#b7b9bd'), { solid: true });
    }
  }

  // Vrais immeubles : chaque bloc garde sa version dessinée (en secours, construite à part) et note où poser les modèles
  const REAL = [], REALB = { stucco: Builder(), glass: Builder(), trim: Builder(), rail: Builder(), metal: Builder(), lights: Builder() };
  let LOTS = null;
  const asReal = fn => {
    const keep = { stucco, glass, trim, rail, metal, lights };
    ({ stucco, glass, trim, rail, metal, lights } = REALB);
    try { return fn(); } finally { ({ stucco, glass, trim, rail, metal, lights } = keep); }
  };
  const hsh = (i, j, k = 0) => ((i * 73856093) ^ (j * 19349663) ^ (k * 83492791)) >>> 0;
  for (let i = 0; i < GX.length - 1; i++) for (let j = 0; j < GZ.length - 1; j++) {
    const x0 = GX[i] + 2.5, x1 = GX[i + 1] - 2.5, z1 = GZ[j] - (GZ[j] === BLVD ? 4.5 : 2.5), z0 = GZ[j + 1] + 2.5;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, w = x1 - x0, d = z1 - z0;
    flat.box(cx, 0, cz, w + 0.6, 0.16, d + 0.6, SIDE, G);
    if (RESERVED[Math.round(cx) + ',' + Math.round(cz)]) continue;
    const far = Math.hypot(cx, cz * 1.2);
    if (j === 0) {
      const bz = cz - 0.5, dd = d - 2;
      if (rnd() < 0.4) hotel(cx, bz, w - 1, dd, rnd() < 0.5 ? 1 : -1);
      else { const a = 5.6 + rnd() * 1.8, b = w - 1 - a - 0.4; hotel(x0 + 0.5 + a / 2, bz, a, dd, -1); hotel(x1 - 0.5 - b / 2, bz, b, dd, 1); }
      continue;
    }
    if (mobile() && far > 130) continue;
    const T = towerness(cx, cz), r = rnd();
    if (T > 0.4 && r < 0.85) REAL.push({ k: 'tower', cx, cz, w, d, i, j, top: asReal(() => office(cx, cz, w, d, T)) });
    else if (j <= 4 && r < 0.4 + T * 0.4) REAL.push({ k: 'tower', cx, cz, w, d, i, j, top: asReal(() => condo(cx, cz, w, d, T)) });
    else { LOTS = []; asReal(() => lowrise(x0, z0, w, d, T, far)); REAL.push({ k: 'low', cx, cz, w, d, i, j, lots: LOTS }); LOTS = null; }
  }

  /* Au loin : la skyline du centre au nord, et la côte qui continue à l'est et à l'ouest */
  {
    const nFar = MOBILE ? 160 : 420;
    for (let k = 0; k < nFar; k++) {
      const x = -560 + rnd() * 1080, z = zMin - 60 - rnd() * 360;
      const T = Math.exp(-(((x + 60) ** 2) / 16000 + ((z + 360) ** 2) / 7000));
      const h = 8 + rnd() * 14 + T * 80 * (0.5 + rnd() * 0.8), w = 10 + rnd() * 14, d = 10 + rnd() * 14, s = rnd();
      if (MAM.some(m => Math.hypot(x - m.x, z - m.z) < m.R + 20)) continue;
      if (T > 0.3 && s < 0.4) farG.oct(x, 0, z, w, d, Math.min(w, d) * 0.2, h, col(pick(GLASSC)), { ...GO, uo: u8() });
      else if (T > 0.3 && s < 0.6) farG.ell(x, 0, z, w / 2, d / 2, h, col(pick(CONDO)), { seg: 16, ...CO, uo: u8() });
      else if (T > 0.3) farG.box(x, 0, z, w, h, d, col(pick(GLASSC)), { ...GO, uo: u8() });
      else farS.box(x, 0, z, w, h, d, col(pick(rnd() < 0.5 ? PASTEL : CITY)), { uo: u8(), vo: u8() });
    }
    // tissu continu d'immeubles bas entre la ville et l'horizon
    for (let x = -600; x < 560; x += MOBILE ? 20 : 15) for (let z = zMin - 26; z > -590; z -= MOBILE ? 20 : 15) {
      if (rnd() < 0.12 || MAM.some(m => Math.hypot(x - m.x, z - m.z) < m.R + 10)) continue;
      const w = 8 + rnd() * 5, d = 8 + rnd() * 5, h = 5 + rnd() * 10 + (rnd() < 0.08 ? 14 : 0);
      farS.box(x + (rnd() - 0.5) * 3, 0, z + (rnd() - 0.5) * 3, w, h, d, col(pick(rnd() < 0.5 ? PASTEL : CITY)), { uo: u8(), vo: u8() });
    }
    for (const s of [-1, 1]) for (let x = SPAN + 22; x < 640; x += 15) for (let z = 4; z > -150; z -= 17) {
      if (rnd() < 0.3) continue;
      const fr = z === 4, h = fr ? 10 + rnd() * 8 : 6 + rnd() * 16;
      if (!fr && rnd() < 0.12) farG.ell(s * x, 0, z, 5, 4, 30 + rnd() * 40, col(pick(CONDO)), { seg: 16, ...CO, uo: u8() });
      else farS.box(s * x, 0, z, 10 + rnd() * 3, h, 10 + rnd() * 4, col(pick(PASTEL)), { uo: u8(), vo: u8() });
    }
  }

  /* Lieux : géométries dédiées */
  const anim = [], nightAnim = [];
  const add = (o, cast = true) => { o.traverse(m => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = true; } }); scene.add(o); return o; };
  // Vrais modèles 3D (Sketchfab, CC BY : crédits dans le README et le pied de page) : chargés une fois, répétés en instances
  const GLB = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), glbCache = {};
  const glb = url => glbCache[url] || (glbCache[url] = GLB.loadAsync(url));
  // list : { x, y, z, ry, s, tilt } ; tilt penche l'arbre vers la mer (+z)
  const instGLB = (url, list, o = {}) => glb(url).then(g => {
    g.scene.updateMatrixWorld(true);
    const out = [], M = new THREE.Matrix4(), qy = new THREE.Quaternion(), qt = new THREE.Quaternion(), sc = V(1, 1, 1), X = V(1, 0, 0), Y = V(0, 1, 0);
    g.scene.traverse(m => {
      if (!m.isMesh) return;
      // positions et normales quantifiées (entiers normalisés) : on repasse en flottants avant de transformer, sinon tout est ramené dans [-1, 1]
      const geo = m.geometry.clone(), mat = m.material;
      ['position', 'normal'].forEach(k => { const a = geo.attributes[k]; if (!a || a.array instanceof Float32Array) return; const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } geo.setAttribute(k, new THREE.BufferAttribute(f, 3)); });
      geo.applyMatrix4(m.matrixWorld);
      if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.alphaTest = Math.max(mat.alphaTest, 0.45); mat.side = THREE.DoubleSide; if (msaa) mat.alphaToCoverage = true; }
      if (o.tint) mat.color.set(o.tint);
      if (o.glow && mat.map) { mat.emissive = col('#ffd2a0'); mat.emissiveMap = mat.map; mat.emissiveIntensity = 0; nightAnim.push(() => { mat.emissiveIntensity = S.night * 0.22; }); }
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => { qy.setFromAxisAngle(Y, p.ry || 0); qt.setFromAxisAngle(X, p.tilt || 0); const k = p.s || 1; sc.set(k, k * (p.sy || 1), k); M.compose(V(p.x, p.y, p.z), qt.multiply(qy), sc); im.setMatrixAt(i, M); if (p.tint) im.setColorAt(i, col(p.tint)); });
      im.castShadow = o.shadow !== false; im.receiveShadow = true; scene.add(im); out.push(im);
    });
    return out;
  });
  const glowing = [];   // matériaux dont l'intensité suit la nuit : { m, day, night }
  const gl = (c, day, night) => { const m = new THREE.MeshStandardMaterial({ color: '#111', emissive: c, emissiveIntensity: day }); glowing.push({ m, day, night }); return m; };

  // 1. La Place : tour Art déco, panneau d'affichage géant sur le toit, fontaine
  const billboard = { tex: null, img: null };
  {
    flat.box(0, 0.16, 2, 13, 0.05, 11.5, col('#efe4d3'), G);
    const c = col('#f3e5cb');
    stucco.box(0, 0.16, -1.2, 10, 21, 5.4, c, { uo: 0.25 });
    stucco.box(0, 21.16, -1.2, 7.5, 3.2, 4.2, c, { uo: 0.25 });
    trim.box(0, 24.36, -1.2, 4.6, 2.2, 3, c, { solid: true });
    for (let y = 3.4; y < 21; y += 3.2) trim.box(0, 0.16 + y, 1.8, 10.3, 0.2, 0.6, WHITE, { solid: true });
    trim.box(0, 0.16, 1.9, 1.2, 26, 0.8, col('#e8b779'), { solid: true });
    lights.box(0, 0.16, 2.32, 0.12, 26, 0.12, col('#ffc690'), { solid: true });
    billboard.tex = canvasTex(1024, 512, (x, w, h) => {
      const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#fff6ea'); g.addColorStop(1, '#ffd8ae');
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      { // soleil rétro rayé au-dessus de la mer, et l'étoile verte du drapeau
        const sg = x.createLinearGradient(0, 70, 0, 430); sg.addColorStop(0, '#ffd84a'); sg.addColorStop(0.5, '#ff7a3d'); sg.addColorStop(1, '#ff3f8e');
        x.save(); x.beginPath(); x.arc(225, 250, 175, 0, Math.PI * 2); x.clip(); x.fillStyle = sg; x.fillRect(40, 70, 380, 360);
        for (let k = 0; k < 7; k++) { const y = 290 + k * 22; x.clearRect(40, y, 380, 4 + k * 1.6); x.fillStyle = '#ffe2c4'; x.fillRect(40, y, 380, 4 + k * 1.6); }
        x.restore();
        x.fillStyle = '#00853f'; x.beginPath(); for (let k = 0; k < 10; k++) { const r = k % 2 ? 16 : 40, a = -Math.PI / 2 + k * Math.PI / 5; x.lineTo(225 + Math.cos(a) * r, 190 + Math.sin(a) * r); } x.fill();
      }
      const fr = lang() === 'fr';
      x.fillStyle = '#1c1922'; x.font = '800 78px Inter, sans-serif'; x.fillText('Abdou Aziz', 470, 150);
      x.fillStyle = '#d9692a'; x.fillText('Daback Ba', 470, 230);
      x.fillStyle = '#3b3640'; x.font = '600 32px Inter, sans-serif';
      x.fillText('Software Engineer', 474, 300); x.fillText('AI specialty', 474, 342);
      x.fillStyle = '#1c1922'; x.beginPath(); if (x.roundRect) x.roundRect(472, 384, 420, 60, 30); else x.rect(472, 384, 420, 60); x.fill();
      x.fillStyle = '#ffd9ae'; x.font = '700 25px "JetBrains Mono", monospace'; x.fillText(fr ? 'dispo en CDI · 09/2027' : 'open to work · 09/2027', 500, 423);
    });
    const board = new THREE.Group(); board.position.set(0, 26.6, 0.2);
    const faceMat = new THREE.MeshStandardMaterial({ map: billboard.tex, roughness: 0.55, emissive: '#ffffff', emissiveMap: billboard.tex, emissiveIntensity: 0.3 });
    glowing.push({ m: faceMat, day: 0.3, night: 0.95 });
    const face = new THREE.Mesh(new THREE.PlaneGeometry(15, 7.5), faceMat); face.position.y = 4.5; board.add(face);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(15.6, 8.1, 0.4), lambert('#2d2a33')); frame.position.set(0, 4.5, -0.25); board.add(frame);
    [-5, 5].forEach(x => { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.2, 0.4), lambert('#2d2a33')); leg.position.set(x, 0.1, -0.3); board.add(leg); });
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(14, 0.25, 0.6), gl('#ffd7a0', 0.6, 3)); lamp.position.set(0, 0.6, 0.7); board.add(lamp);
    add(board);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.8, 0.6, 32), lambert('#efe7da')); basin.position.set(0, 0.46, 5.2); add(basin);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.3, 32), new THREE.MeshStandardMaterial({ color: '#4fa9b8', roughness: 0.05, metalness: 0.3 })); pool.rotation.x = -Math.PI / 2; pool.position.set(0, 0.77, 5.2); scene.add(pool);
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.25, 2.2, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#e6f6ff', transparent: true, opacity: 0.5, depthWrite: false })); jet.position.set(0, 1.84, 5.2); scene.add(jet);
    anim.push(t => { jet.scale.y = 0.9 + Math.sin(t * 3) * 0.08; });
  }

  // 2. OVHcloud : la plus haute tour de verre, couronne lumineuse, la CMDB en sculpture sur le pavillon
  {
    const g = col('#c3d2e0'), go = { su: 1 / 12.8, sv: 1 / 32, uo: 0.5 };
    glass.box(-18, 0.16, -17, 10, 60, 9, g, go);
    glass.box(-18, 60.16, -17, 8, 6, 7.4, g, go);
    glass.box(-18, 66.16, -17, 6, 4, 5.4, g, go);
    metal.box(-18, 70.16, -17, 4.4, 1, 3.6, col('#d9dde2'), { solid: true });
    [[60.2, 10.2, 9.2], [66.2, 8.2, 7.6], [70.2, 6.2, 5.6]].forEach(([y, w, d]) => { lights.box(-18, y, -17 + d / 2, w, 0.12, 0.12, col('#d9e8ff'), { solid: true }); lights.box(-18 + w / 2, y, -17, 0.12, 0.12, d, col('#d9e8ff'), { solid: true }); });
    trim.box(-18, 0.16, -17, 10.6, 6, 9.6, col('#e5e0d8'), { solid: true });
    stucco.box(-18, 0.16, -11.2, 12, 5, 4.4, col('#ece7df'), { uo: 0.375 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.25, 9, 6), lambert('#d8d6d2')); mast.position.set(-18, 75.6, -17); add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.5, 0.4) })); beacon.position.set(-18, 80.2, -17); scene.add(beacon);
    anim.push(t => { beacon.visible = (t % 1.6) < 0.35; });
    const P = { svc: [0, 2.6, 0], vm: [-2.3, 1.5, 0.8], lb: [2.3, 1.5, 0.8], dom: [0, 1.6, -1.6], srv: [-1.8, 0.4, -0.5], ip: [1.8, 0.4, -0.7], vrack: [0, 0.2, 1.0] };
    const E = [['svc', 'vm'], ['svc', 'lb'], ['svc', 'dom'], ['vm', 'srv'], ['lb', 'srv'], ['lb', 'ip'], ['dom', 'ip'], ['srv', 'vrack'], ['ip', 'vrack']];
    const grp = new THREE.Group(); grp.position.set(-18, 6.5, -11.2); scene.add(grp);
    const nodeMat = gl('#ffe6c8', 1.2, 3);
    Object.keys(P).forEach(k => { const m = new THREE.Mesh(new THREE.SphereGeometry(k === 'svc' ? 0.42 : 0.28, 16, 12), k === 'svc' ? gl('#ffa44c', 2, 4) : nodeMat); m.position.set(...P[k]); grp.add(m); });
    const curves = E.map(([a, b]) => new THREE.LineCurve3(V(...P[a]), V(...P[b])));
    grp.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(E.flatMap(([a, b]) => [V(...P[a]), V(...P[b])])), new THREE.LineBasicMaterial({ color: new THREE.Color(1.6, 1.4, 1.2), transparent: true, opacity: 0.8 })));
    const pk = []; for (let i = 0; i < 9; i++) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 1) })); grp.add(s); pk.push({ s, c: curves[i % curves.length], t: rnd() }); }
    anim.push((t, dt) => { grp.rotation.y = t * 0.25; pk.forEach(p => { p.t = (p.t + dt * 0.45) % 1; p.c.getPoint(p.t, p.s.position); }); });
  }

  // 3. L'Atelier : trois bâtiments avec écrans, et un circuit miniature sur le toit (Crash & Learn)
  {
    const screen = (title, sub, color) => canvasTex(512, 300, (x, w, h) => {
      x.fillStyle = '#211d27'; x.fillRect(0, 0, w, h);
      x.fillStyle = color; x.fillRect(0, h - 10, w, 10);
      x.fillStyle = '#ffffff'; x.font = '800 66px Inter, sans-serif'; x.fillText(title, 30, 130);
      x.fillStyle = color; x.font = '500 27px "JetBrains Mono", monospace'; x.fillText(sub, 32, 186);
      x.globalAlpha = 0.25; x.fillStyle = '#ffffff'; [[32, 228, 300], [32, 252, 210]].forEach(([a, b, l]) => x.fillRect(a, b, l, 8)); x.globalAlpha = 1;
    });
    const scr = (tex, x, y, z, w) => {
      const m = new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.6, roughness: 0.3 });
      glowing.push({ m, day: 0.6, night: 1.6 });
      const s = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 300 / 512), m); s.position.set(x, y, z); scene.add(s);
    };
    stucco.box(14.2, 0.16, -18.5, 6.4, 17, 6, col('#f6c9a4'), { uo: 0.625 });
    glass.box(21.6, 0.16, -18.5, 5.6, 22, 6, col('#c4d6dc'), { su: 1 / 12.8, sv: 1 / 32, uo: 0.25 });
    stucco.box(18, 0.16, -11.2, 13, 4.4, 4.4, col('#f4efe7'), { uo: 0.75 });
    scr(screen('ImpactCV', 'AI career assistant', '#ff9f5a'), 14.2, 11, -15.45, 5.8);
    scr(screen('Gateway', 'local LLM proxy', '#7fd0aa'), 21.6, 9, -15.45, 5);
    scr(screen('Crash & Learn', 'RL · F1TENTH', '#9ec7ff'), 18, 2.4, -8.95, 6.4);
    const track = new THREE.Mesh(new THREE.RingGeometry(1.45, 1.95, 40), lambert('#3a3740')); track.rotation.x = -Math.PI / 2; track.scale.set(2.6, 0.95, 1); track.position.set(18, 4.6, -11.2); scene.add(track);
    const car = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 0.28), gl('#ff6a3d', 0.5, 1.5)); scene.add(car);
    anim.push(t => { const a = t * 1.6; car.position.set(18 + Math.cos(a) * 1.7 * 2.6, 4.76, -11.2 + Math.sin(a) * 1.7 * 0.95); car.rotation.y = -Math.atan2(Math.cos(a) * 0.95, -Math.sin(a) * 2.6); });
  }

  // 4. L'Arène : un petit stade, le podium (3e marche allumée) et les deux médailles
  const medalTex = (big, small, color) => canvasTex(256, 256, (x) => {
    x.clearRect(0, 0, 256, 256);
    x.fillStyle = '#211d27'; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill();
    x.strokeStyle = color; x.lineWidth = 12; x.beginPath(); x.arc(128, 128, 110, 0, 7); x.stroke();
    x.fillStyle = color; x.textAlign = 'center'; x.font = '800 90px Inter, sans-serif'; x.fillText(big, 128, 140);
    x.fillStyle = '#ffffff'; x.font = '700 25px "JetBrains Mono", monospace'; x.fillText(small, 128, 184);
  });
  {
    const St = new THREE.Group(); St.position.set(36, 0.16, 2.5); St.scale.set(1, 1, 0.86);
    const stands = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 4.6, 3.2, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#d1b9a0', side: THREE.DoubleSide, roughness: 0.9 })); stands.position.y = 1.6; St.add(stands);
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(6.75, 6.75, 3.4, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#f4efe6', side: THREE.DoubleSide, roughness: 0.7 })); wall.position.y = 1.7; St.add(wall);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(6.75, 0.14, 6, 64), gl('#ff9a4c', 0.4, 2.5)); rim.rotation.x = Math.PI / 2; rim.position.y = 3.4; St.add(rim);
    const pitch = new THREE.Mesh(new THREE.CircleGeometry(4.6, 40), lambert('#5d9b57')); pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.05; St.add(pitch);
    add(St);
    [[-1.25, 0.9, '#e9e2d8', 0], [0, 1.35, '#f4efe6', 0], [1.25, 0.65, '#ffb35c', 1]].forEach(([x, h, c, lit]) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.2, h, 1.1), lit ? new THREE.MeshStandardMaterial({ color: c, emissive: '#ff9a3c', emissiveIntensity: 0.9 }) : lambert(c));
      m.position.set(36 + x, 0.21 + h / 2, 2.5); add(m);
    });
    const medals = [medalTex('3rd', 'national', '#e07b2e'), medalTex('3rd', 'of 92', '#d6a23e')].map((tex, i) => {
      const m = new THREE.Mesh(new THREE.CircleGeometry(1.1, 40), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.45, side: THREE.DoubleSide, metalness: 0.4, roughness: 0.3 }));
      m.position.set(36 + (i ? 1.5 : -1.5), 5.2, 2.5); scene.add(m); return m;
    });
    anim.push(t => medals.forEach((m, i) => { m.rotation.y = Math.sin(t * 0.7 + i) * 0.6; m.position.y = 5.2 + Math.sin(t * 1.3 + i * 2) * 0.15; }));
    const flood = gl('#fff1d8', 0.8, 4);
    [[-6.5, -5], [6.5, -5], [-6.5, 5], [6.5, 5]].forEach(([x, z]) => {
      metal.box(36 + x, 0.16, 2.5 + z * 0.86, 0.3, 8, 0.3, col('#d6d2cc'), { solid: true });
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.7, 0.3), flood); head.position.set(36 + x, 8.2, 2.5 + z * 0.86); head.lookAt(36, 0, 2.5); scene.add(head);
    });
  }

  // 5. Le Port : quai, conteneurs, grue, cargo, digue et phare ; un panneau indique Dakar vers le large
  const portSign = {};
  {
    flat.box(-37, 0, 20, 26, 0.3, 14, col('#bdb4aa'), G);
    flat.box(-37, 0.3, 26.8, 26, 0.06, 0.4, col('#e9dfcf'), { solid: true });
    const pil = []; for (let x = -49; x <= -25; x += 3) pil.push({ g: at(new THREE.CylinderGeometry(0.3, 0.3, 2.2, 6), x, -0.6, 27.1), c: col('#6e655d') });
    add(new THREE.Mesh(merge(pil), vmat));
    const C = ['#c4553b', '#2f6f8f', '#e0a13c', '#3e8a6b', '#8a3f5a', '#e9e2d6'];
    const cont = [];
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) for (let k = 0; k < 1 + ((i + j) % 3); k++) cont.push({ g: at(new THREE.BoxGeometry(2.4, 1.25, 5.8), -48.6 + i * 2.6, 0.92 + k * 1.28, 16.4 + j * 6.2), c: col(C[(i * 3 + j + k) % C.length]) });
    for (let i = 0; i < 3; i++) for (let k = 0; k < 1 + (i % 2); k++) cont.push({ g: at(new THREE.BoxGeometry(5.8, 1.25, 2.4), -29, 0.92 + k * 1.28, 15.5 + i * 2.6), c: col(C[(i + k * 2) % C.length]) });
    add(new THREE.Mesh(merge(cont), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.4 })));
    const crane = [], red = col('#c9563a');
    [[-41, 24.5], [-41, 18.5], [-35, 24.5], [-35, 18.5]].forEach(([x, z]) => crane.push({ g: at(new THREE.BoxGeometry(0.5, 13, 0.5), x, 6.8, z), c: red }));
    crane.push({ g: at(new THREE.BoxGeometry(7, 0.9, 0.9), -38, 13.3, 24.5), c: red }, { g: at(new THREE.BoxGeometry(7, 0.9, 0.9), -38, 13.3, 18.5), c: red });
    crane.push({ g: at(new THREE.BoxGeometry(1.2, 0.8, 22), -38, 14.1, 26), c: red }, { g: at(new THREE.BoxGeometry(2.6, 2, 2.6), -38, 15.4, 18), c: col('#efe9df') });
    add(new THREE.Mesh(merge(crane), metalMat));
    const ship = [];
    const hull = new THREE.BoxGeometry(26, 3.2, 6.4, 8, 1, 1); const hp = hull.attributes.position;
    for (let i = 0; i < hp.count; i++) { const x = hp.getX(i), y = hp.getY(i); if (x > 9) hp.setZ(i, hp.getZ(i) * (1 - (x - 9) / 8 * 0.85)); if (y < 0) hp.setZ(i, hp.getZ(i) * 0.85); }
    hull.computeVertexNormals();
    ship.push({ g: at(hull, -36, 0.4, 31.2), c: col('#283a55') }, { g: at(new THREE.BoxGeometry(26.2, 0.5, 6.5), -36, 1.85, 31.2), c: col('#b9433a') });
    ship.push({ g: at(new THREE.BoxGeometry(4.5, 5, 5.4), -46, 4.6, 31.2), c: col('#f3eee6') }, { g: at(new THREE.BoxGeometry(1, 2.4, 1), -46.5, 8.3, 31.2), c: col('#d9692a') });
    for (let i = 0; i < 6; i++) for (let k = 0; k < 2; k++) ship.push({ g: at(new THREE.BoxGeometry(2.4, 1.2, 5), -40.5 + i * 2.6, 2.7 + k * 1.22, 31.2), c: col(C[(i + k) % C.length]) });
    const shipMesh = add(new THREE.Mesh(merge(ship), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 })));
    anim.push(t => { shipMesh.position.y = Math.sin(t * 0.6) * 0.08; shipMesh.rotation.x = Math.sin(t * 0.5) * 0.006; });
    const rocks = []; for (let z = 27; z < 52; z += 1.6) rocks.push({ g: at(new THREE.IcosahedronGeometry(1.3 + rnd() * 0.7, 0), -51 + (rnd() - 0.5) * 1.2, -0.3 + rnd() * 0.4, z, rnd() * 3, rnd() * 3), c: col(pick(['#8d8580', '#9e968e', '#7f7873'])) });
    add(new THREE.Mesh(merge(rocks), new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 })));
    const lh = new THREE.Group(); lh.position.set(-51, 0.6, 52);
    for (let k = 0; k < 4; k++) { const s = new THREE.Mesh(new THREE.CylinderGeometry(1.15 - k * 0.12, 1.25 - k * 0.12, 2.4, 20), lambert(k % 2 ? '#c4473a' : '#f6f1ea')); s.position.y = 1.2 + k * 2.4; lh.add(s); }
    const lampHouse = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 1.1, 16), gl('#ffd58a', 1.6, 5)); lampHouse.position.y = 10.4; lh.add(lampHouse);
    const capL = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1, 16), lambert('#3a3540')); capL.position.y = 11.45; lh.add(capL);
    add(lh);
    const beamMat = new THREE.MeshBasicMaterial({ color: '#ffe2a8', transparent: true, opacity: 0.1, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.ConeGeometry(2.6, 40, 20, 1, true), beamMat); beam.geometry.translate(0, -20, 0); beam.geometry.rotateZ(Math.PI / 2);
    const beamPivot = new THREE.Group(); beamPivot.position.set(-51, 11, 52); beamPivot.add(beam); scene.add(beamPivot);
    anim.push(t => { beamPivot.rotation.y = t * 0.6; });
    nightAnim.push(() => { beamMat.opacity = 0.04 + S.night * 0.22; });
    portSign.tex = canvasTex(512, 256, (x, w, h) => {
      const fr = lang() === 'fr';
      x.fillStyle = '#f6efe2'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#1c1922'; x.font = '800 92px Inter, sans-serif'; x.fillText('DAKAR', 34, 108);
      x.fillStyle = '#d9692a'; x.font = '700 40px "JetBrains Mono", monospace'; x.fillText(fr ? '≈ 4 000 km →' : '≈ 4,000 km →', 38, 168);
      x.fillStyle = '#6f6875'; x.font = '600 26px Inter, sans-serif'; x.fillText(fr ? 'Rennes : vous êtes ici' : 'Rennes: you are here', 38, 220);
    });
    const sign = new THREE.Group(); sign.position.set(-28, 0.3, 24.5); sign.rotation.y = -0.6;
    const sm = new THREE.MeshStandardMaterial({ map: portSign.tex, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: portSign.tex, emissiveIntensity: 0.25 });
    glowing.push({ m: sm, day: 0.25, night: 0.8 });
    const bd = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), sm); bd.position.y = 3.2; sign.add(bd);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.2, 6), lambert('#3a3540')); post.position.y = 1.6; sign.add(post);
    add(sign);
  }

  // 6. La Plage : parc de sport sur le front de mer, entre le boulevard (jusqu'à z = 16,5) et la mer (z = 25,3)
  {
    const PZ = 21.3;
    flat.box(21, 0, PZ, 26, 0.18, 7.8, col('#d9ccbb'), G);
    const tr = new THREE.Shape(); const rr = (s, w, h, r) => { s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.absarc(w / 2 - r, 0, h / 2, -Math.PI / 2, Math.PI / 2); s.lineTo(-w / 2 + r, h / 2); s.absarc(-w / 2 + r, 0, h / 2, Math.PI / 2, Math.PI * 1.5); };
    rr(tr, 21, 7.2, 3.6);
    const hole = new THREE.Path(); rr(hole, 18.6, 5, 2.5); tr.holes.push(hole);
    const track = new THREE.Mesh(new THREE.ShapeGeometry(tr, 24), lambert('#c0644a')); track.rotation.x = -Math.PI / 2; track.position.set(20, 0.2, PZ); track.receiveShadow = true; scene.add(track);
    const pitchTex = canvasTex(512, 256, (x, w, h) => {
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#5c9a55' : '#66a65e'; x.fillRect(i * w / 8, 0, w / 8, h); }
      x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 5; x.strokeRect(10, 10, w - 20, h - 20);
      x.beginPath(); x.moveTo(w / 2, 10); x.lineTo(w / 2, h - 10); x.stroke(); x.beginPath(); x.arc(w / 2, h / 2, 36, 0, 7); x.stroke();
      x.strokeRect(10, h / 2 - 50, 50, 100); x.strokeRect(w - 60, h / 2 - 50, 50, 100);
    });
    const pitch = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 4.4), new THREE.MeshStandardMaterial({ map: pitchTex, roughness: 0.95 })); pitch.rotation.x = -Math.PI / 2; pitch.position.set(20, 0.21, PZ); pitch.receiveShadow = true; scene.add(pitch);
    const goals = []; [-6.3, 6.3].forEach(x => { goals.push({ g: at(new THREE.BoxGeometry(0.1, 1.2, 0.1), 20 + x, 0.8, PZ - 1) }, { g: at(new THREE.BoxGeometry(0.1, 1.2, 0.1), 20 + x, 0.8, PZ + 1) }, { g: at(new THREE.BoxGeometry(0.1, 0.1, 2.1), 20 + x, 1.4, PZ) }); });
    add(new THREE.Mesh(merge(goals), vmat));
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', flatShading: true })); add(ball);
    anim.push(t => { const u = Math.sin(t * 0.7); ball.position.set(20 + u * 4.5, 0.43 + Math.abs(Math.sin(t * 2.8)) * 0.6, PZ + Math.sin(t * 1.1) * 1.1); ball.rotation.z = -t * 3; });
    const runner = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 8), lambert('#2b2a33')); body.position.y = 0.75; runner.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), lambert('#5a3b2c')); head.position.y = 1.42; runner.add(head);
    const shirt = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.32, 4, 8), lambert('#e07b2e')); shirt.position.y = 0.98; runner.add(shirt);
    add(runner);
    const lap = new THREE.CatmullRomCurve3((() => { const pts = []; for (let i = 0; i < 48; i++) { const a = i / 48 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); pts.push(V(20 + Math.sign(c) * Math.min(Math.abs(c) * 9.9, 5.6 + Math.abs(c) * 4.2), 0.2, PZ + s * 3.05)); } return pts; })(), true);
    anim.push(t => { const u = (t * 0.035) % 1; lap.getPointAt(u, runner.position); const n = lap.getTangentAt(u); runner.rotation.y = Math.atan2(n.x, n.z); runner.position.y = 0.2 + Math.abs(Math.sin(t * 9)) * 0.06; });
    const gym = [];
    gym.push({ g: at(new THREE.BoxGeometry(0.14, 2.6, 0.14), 31.5, 1.48, PZ - 2.8) }, { g: at(new THREE.BoxGeometry(0.14, 2.6, 0.14), 31.5, 1.48, PZ - 0.8) }, { g: at(new THREE.BoxGeometry(0.1, 0.1, 2.2), 31.5, 2.75, PZ - 1.8) });
    gym.push({ g: at(new THREE.BoxGeometry(1.6, 0.4, 0.5), 32.2, 0.4, PZ + 1.7), c: col('#3b3742') }, { g: at(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), 32.2, 1.05, PZ + 1.7, 0, Math.PI / 2), c: col('#8e8a92') });
    [-1.05, 1.05].forEach(d => gym.push({ g: at(new THREE.CylinderGeometry(0.32, 0.32, 0.12, 14), 32.2, 1.05, PZ + 1.7 + d, 0, Math.PI / 2), c: col('#2b2a33') }));
    add(new THREE.Mesh(merge(gym), metalMat));
  }

  // 7. La Jetée : rampe depuis la promenade, ponton en bois, et au bout un café ouvert
  const openSign = {}, bulbList = [];
  {
    const deck = [], wood = col('#a57c5a');
    const ramp = new THREE.BoxGeometry(4, 0.2, 3.4); ramp.rotateX(-Math.atan2(0.93, 3.2)); deck.push({ g: at(ramp, -6, 0.5, 21.4), c: wood });
    deck.push({ g: at(new THREE.BoxGeometry(4, 0.3, 26), -6, 0.9, 36), c: wood });
    for (let z = 24; z <= 48; z += 4) [-7.8, -4.2].forEach(x => deck.push({ g: at(new THREE.CylinderGeometry(0.18, 0.18, 3.2, 6), x, -0.7, z), c: col('#6b5140') }));
    [-7.9, -4.1].forEach(x => { deck.push({ g: at(new THREE.BoxGeometry(0.08, 0.08, 26), x, 1.95, 36), c: col('#efe7da') }); for (let z = 23.5; z <= 48.5; z += 2) deck.push({ g: at(new THREE.BoxGeometry(0.07, 0.9, 0.07), x, 1.5, z), c: col('#efe7da') }); });
    add(new THREE.Mesh(merge(deck), vmat));
    const cafe = [], cz = 45.8;
    cafe.push({ g: at(new THREE.BoxGeometry(6.5, 0.3, 6), -6, 0.9, cz), c: wood });
    cafe.push({ g: at(new THREE.BoxGeometry(5, 3, 3.4), -6, 2.55, cz + 0.9), c: col('#f6efe4') });
    cafe.push({ g: at(new THREE.BoxGeometry(5.6, 0.25, 4.2), -6, 4.15, cz + 0.6), c: col('#3f9f78') });
    for (let i = 0; i < 6; i++) cafe.push({ g: at(new THREE.BoxGeometry(0.93, 0.1, 1.4), -8.3 + i * 0.93, 3.45, cz - 1.45, 0, -0.35), c: col(i % 2 ? '#f6efe4' : '#3f9f78') });
    add(new THREE.Mesh(merge(cafe), vmat));
    const win = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.4), gl('#ffcf8f', 0.5, 2.2)); win.position.set(-6, 2.4, cz - 0.82); win.rotation.y = Math.PI; scene.add(win);
    openSign.tex = canvasTex(512, 128, (x, w, h) => {
      x.fillStyle = '#1d1a22'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffd9a0'; x.font = '800 54px Inter, sans-serif'; x.textAlign = 'center';
      x.fillText(lang() === 'fr' ? 'DISPO · 09/2027' : 'OPEN · 09/2027', w / 2, 84);
    });
    const om = new THREE.MeshStandardMaterial({ map: openSign.tex, emissive: '#ffffff', emissiveMap: openSign.tex, emissiveIntensity: 1.2, side: THREE.DoubleSide });
    glowing.push({ m: om, day: 1.2, night: 3 });
    const open = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), om); open.position.set(-6, 4.85, cz - 0.6); scene.add(open);
    for (let z = 24; z < 44; z += 1.2) [-7.9, -4.1].forEach(x => bulbList.push([x, 2.45 - Math.sin(((z - 24) % 2.4) / 2.4 * Math.PI) * 0.25, z]));
  }

  /* Enseignes verticales des hôtels (lettres empilées, éclairées le soir) */
  {
    const atlas = canvasTex(1024, 512, (x, w, h) => {
      x.fillStyle = '#1b1820'; x.fillRect(0, 0, w, h);
      HOTELS.forEach((n, i) => {
        const cx = i * 128 + 64, c = SIGN[i % SIGN.length];
        x.shadowColor = c; x.shadowBlur = 18; x.strokeStyle = c; x.lineWidth = 5; x.strokeRect(i * 128 + 12, 10, 104, 492);
        x.font = '800 ' + Math.min(60, 440 / n.length) + 'px Inter, sans-serif'; x.textAlign = 'center';
        const L = n.split(''), step = Math.min(68, 450 / L.length);
        [[c, 22], ['#fff7fb', 6]].forEach(([f, b]) => { x.fillStyle = f; x.shadowBlur = b; L.forEach((ch, k) => x.fillText(ch, cx, 72 + k * step)); });
        x.shadowBlur = 0;
      });
    });
    const parts = [];
    signs.forEach((s, i) => {
      const k = i % 8, g = new THREE.PlaneGeometry(1.3, 5.2);
      const uv = g.attributes.uv; for (let v = 0; v < uv.count; v++) uv.setX(v, (k + uv.getX(v)) / 8);
      g.translate(s.x, s.y, s.z); parts.push({ g });
    });
    if (parts.length) {
      const m = new THREE.MeshStandardMaterial({ map: atlas, emissive: '#ffffff', emissiveMap: atlas, emissiveIntensity: 0.5, roughness: 0.4 });
      glowing.push({ m, day: 0.7, night: 3.4 });
      scene.add(new THREE.Mesh(merge(parts), m));
    }
    const poolMat = new THREE.MeshStandardMaterial({ color: '#36b4c8', roughness: 0.04, metalness: 0.2, emissive: '#1a8aa0', emissiveIntensity: 0.15 });
    pools.forEach(p => {
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(p.w, p.d), poolMat);
      pm.rotation.x = -Math.PI / 2; pm.position.set(p.x, p.y + 0.06, p.z); scene.add(pm);
      trim.box(p.x, p.y, p.z, p.w + 1.2, 0.04, p.d + 1.2, col('#f6f1e8'), { solid: true });
    });
  }

  /* Plage : cabanes de sauveteurs pastel, parasols, transats */
  {
    const parts = [];
    const huts = [-15, 46, 72, 98, -70, 128];
    huts.forEach((x, i) => {
      const z = 22, y = sandY(z), c = col(['#f7b2bd', '#9fdcd0', '#ffd27a', '#b9a6f0', '#ffb08a', '#a7d8f5'][i % 6]);
      [[-1.1, -1], [1.1, -1], [-1.1, 1], [1.1, 1]].forEach(([dx, dz]) => parts.push({ g: at(new THREE.BoxGeometry(0.16, 2.4, 0.16), x + dx, y + 1.2, z + dz), c: col('#efe9df') }));
      parts.push({ g: at(new THREE.BoxGeometry(3.4, 0.2, 3.2), x, y + 2.45, z), c: col('#efe9df') });
      parts.push({ g: at(new THREE.BoxGeometry(2.6, 2, 2.4), x, y + 3.55, z - 0.2), c });
      parts.push({ g: at(new THREE.BoxGeometry(3.2, 0.18, 3), x, y + 4.7, z - 0.2, 0, 0.12), c: col('#f6f1e8') });
      parts.push({ g: at(new THREE.BoxGeometry(1.4, 0.12, 3.4), x, y + 1.25, z - 2.6, 0, 0.62), c: col('#efe9df') });
      parts.push({ g: at(new THREE.BoxGeometry(1.8, 0.7, 0.05), x, y + 3.9, z + 1.02), c: col('#2d3a4a') });
    });
    for (let k = 0; k < 40; k++) {
      const x = -20 + rnd() * 160; if ((x > 6 && x < 36) || (x > -10 && x < -2) || huts.some(h => Math.abs(h - x) < 3)) continue;
      const z = 21 + rnd() * 3.5, y = sandY(z);
      const um = new THREE.ConeGeometry(1.4, 0.6, 10, 1, true); um.translate(0, 2.2, 0);
      parts.push({ g: at(um, x, y, z, rnd() * 3), c: col(pick(['#ff7d6b', '#43c6b8', '#ffd27a', '#f7f3ec', '#5b6fb0'])) });
      parts.push({ g: at(new THREE.CylinderGeometry(0.04, 0.04, 2.3, 5), x, y + 1.15, z), c: col('#f7f3ec') });
      parts.push({ g: at(new THREE.BoxGeometry(0.7, 0.22, 1.9), x + 1.2, y + 0.25, z + 0.6, rnd() - 0.5), c: col('#f7f3ec') });
    }
    const m = new THREE.Mesh(merge(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }));
    m.castShadow = true; m.receiveShadow = true; scene.add(m);
  }

  /* Lignes de vue : aucun palmier ni arbre entre la caméra d'un lieu et ce lieu */
  const SIGHT = (() => {
    const variants = { journey: [{ turn: -0.5, zoom: 0.8 }, { turn: 0.55, zoom: 1.15, phi: 1.02 }], quests: [{ turn: 0.6, zoom: 0.85 }], offduty: [{ zoom: 0.9 }], contact: [{ zoom: 0.95 }] };
    const segs = [];
    PLACES.forEach(n => [{}].concat(variants[n.id] || []).forEach(o => [1, 1.25].forEach(m => {
      const r = n.view.r * (o.zoom || 1) * m, th = n.view.theta + (o.turn || 0), ph = n.view.phi + (o.phi ? o.phi - 1.12 : 0);
      const a = V(n.pos[0], n.view.y, n.pos[2]);
      const c = V(a.x + r * Math.sin(ph) * Math.sin(th), Math.max(2, a.y + r * Math.cos(ph)), a.z + r * Math.sin(ph) * Math.cos(th));
      segs.push([c, a]);
    })));
    const p = V(0, 0, 0), d = V(0, 0, 0), w = V(0, 0, 0);
    // Un objet proche de la caméra remplit l'écran même s'il est loin de l'axe : près d'elle,
    // le couloir dégagé s'élargit en cône (la moitié du champ de vision, 19°, plus une marge).
    return (x, y, z, rad) => {
      p.set(x, y, z);
      for (const [c, a] of segs) {
        d.subVectors(a, c); w.subVectors(p, c);
        const L = d.length(), along = w.dot(d) / L, t = THREE.MathUtils.clamp(along / L, 0, 0.92);
        const room = along > 0 && along < L * 0.6 ? rad + along * 0.42 : rad;
        if (w.sub(d.multiplyScalar(t)).length() < room) return true;
      }
      return false;
    };
  })();

  /* Palmiers : palmiers royaux sur le terre-plein et la promenade, cocotiers penchés vers la mer */
  {
    const ringTex = canvasTex(64, 256, (x, w, h) => { x.fillStyle = '#b8aea2'; x.fillRect(0, 0, w, h); for (let y = 0; y < h; y += 6) { x.fillStyle = 'rgba(70,55,45,' + (0.15 + rnd() * 0.2) + ')'; x.fillRect(0, y, w, 2); } }, { repeat: true });
    ringTex.repeat.set(1, 6);
    const frondMat = new THREE.MeshStandardMaterial({ map: FROND, side: THREE.DoubleSide, roughness: 0.7, color: '#ffffff' });
    frondMat.alphaTest = 0.2; if (msaa) frondMat.alphaToCoverage = true;
    const frondDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: FROND, alphaTest: 0.4 });
    const crown = (n, top, len, droop, ox = 0) => {
      const fr = [];
      for (let k = 0; k < n; k++) {
        const g = new THREE.PlaneGeometry(1.9, len, 1, 8); const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const l = p.getY(i) + len / 2, u = l / len; p.setY(i, l); p.setZ(i, -Math.pow(u, 1.8) * droop + Math.abs(p.getX(i)) * 0.35 * u); }
        g.rotateX(-Math.PI / 2 + 0.55 + (k % 3) * 0.12); g.rotateY(k / n * Math.PI * 2 + (k % 2) * 0.3); g.translate(ox, top, 0);
        g.computeVertexNormals();
        fr.push({ g });
      }
      return merge(fr);
    };
    const royalTrunk = new THREE.CylinderGeometry(0.26, 0.36, 14, 8, 6); royalTrunk.translate(0, 7, 0);
    { const p = royalTrunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), b = 1 + Math.sin(y / 14 * Math.PI) * 0.12; p.setX(i, p.getX(i) * b); p.setZ(i, p.getZ(i) * b); } royalTrunk.computeVertexNormals(); }
    const shaft = new THREE.CylinderGeometry(0.3, 0.32, 2.2, 8); shaft.translate(0, 15.1, 0);
    const royalCrown = crown(14, 16, 4.6, 2.6);
    const cocoTrunk = new THREE.CylinderGeometry(0.17, 0.3, 10, 7, 10); cocoTrunk.translate(0, 5, 0);
    { const p = cocoTrunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.pow(y / 10, 2) * 2.4); } cocoTrunk.computeVertexNormals(); }
    const cocoCrown = crown(11, 10, 4.2, 2.2, 2.4);
    const royal = [], coco = [];
    const busy = x => (x > -53 && x < -21) || (x > -10 && x < -2) || (x > 7 && x < 35) || (x > -108 && x < -90);
    for (let x = -SPAN + 2; x <= SPAN; x += 9) if (!busy(x)) royal.push([x + (rnd() - 0.5), 19.3]);
    for (let i = 0; i < GX.length - 1; i++) [6.5, 10, 13.5].forEach(dx => royal.push([GX[i] + dx, BLVD]));
    [[-5.8, 3.6], [5.8, 3.6], [-5.8, 6.9], [5.8, 6.9]].forEach(p => royal.push(p));
    for (let i = 0; i < 46; i++) { const x = -20 + rnd() * 165; if ((x > 6 && x < 36) || (x > -10 && x < -2)) continue; coco.push([x, 20.5 + rnd() * 4]); }
    const inst = (geo, mat, list, depth, ys) => {
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1);
      list.forEach(([x, z, ry, sc], i) => { q.setFromEuler(new THREE.Euler(0, ry, 0)); s.setScalar(sc); M.compose(V(x, ys(x, z), z), q, s); m.setMatrixAt(i, M); });
      m.castShadow = true; m.receiveShadow = true; if (depth) m.customDepthMaterial = depth; scene.add(m); return m;
    };
    const ground = (x, z) => z === BLVD ? 0.22 : z > 16.6 && z < 19.8 ? 0.12 : z > 13 ? sandY(z) : 0.16;
    const R = royal.map(([x, z]) => [x, z, rnd() * 6.28, 0.85 + rnd() * 0.3]);
    const Cc0 = coco.map(([x, z]) => [x, z, -Math.PI / 2 + (rnd() - 0.5) * 1.3, 0.85 + rnd() * 0.35]);
    const R1 = R.filter(([x, z, , sc]) => !SIGHT(x, 15 * sc, z, 5.2) && !SIGHT(x, 8 * sc, z, 1.4));
    R.length = 0; R1.forEach(e => R.push(e));
    const Cc = Cc0.filter(([x, z, ry, sc]) => !SIGHT(x + Math.cos(ry) * 2.2 * sc, 9.5 * sc, z - Math.sin(ry) * 2.2 * sc, 5));
    const trunkMat = new THREE.MeshStandardMaterial({ map: ringTex, roughness: 0.9 });
    const old = [inst(royalTrunk, trunkMat, R, null, ground), inst(shaft, lambert('#6f8a4a'), R, null, ground), inst(royalCrown, frondMat, R, frondDepth, ground),
                 inst(cocoTrunk, trunkMat, Cc, null, ground), inst(cocoCrown, frondMat, Cc, frondDepth, ground)];
    // vrai palmier (« Realistic Palm Tree 4 », NextSpring) : 16 m, droit sur le boulevard, plus bas et penché vers la mer sur la plage
    instGLB('models/palm.glb', [
      ...R.map(([x, z, ry, sc]) => ({ x, y: ground(x, z), z, ry, s: 0.95 * sc })),
      ...Cc.map(([x, z, ry, sc]) => ({ x, y: ground(x, z), z, ry: ry * 3, s: 0.62 * sc, tilt: 0.16 + (sc - 0.85) * 0.4 }))
    ]).then(() => old.forEach(m => { m.visible = false; })).catch(e => console.warn('palm', e));
  }

  /* Arbres des jardins */
  { const keep = trees.filter(([x, z, sc]) => !SIGHT(x, 4.4 * sc, z, 3 * sc)); trees.length = 0; keep.forEach(e => trees.push(e)); }
  if (trees.length) {
    const crownG = new THREE.IcosahedronGeometry(2.1, 2), cp = crownG.attributes.position, v = V(0, 0, 0);
    for (let i = 0; i < cp.count; i++) { v.fromBufferAttribute(cp, i); const k = 1 + 0.16 * Math.sin(v.x * 2.3 + v.y * 1.7) * Math.cos(v.z * 2.1 - v.y); cp.setXYZ(i, v.x * k, v.y * k * 0.82, v.z * k); }
    crownG.translate(0, 4.4, 0); crownG.computeVertexNormals();
    const trunkG = new THREE.CylinderGeometry(0.16, 0.24, 3.4, 6); trunkG.translate(0, 1.7, 0);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1);
    const crowns = new THREE.InstancedMesh(crownG, new THREE.MeshStandardMaterial({ roughness: 0.9 }), trees.length);
    const trunks = new THREE.InstancedMesh(trunkG, lambert('#6b5646'), trees.length);
    trees.forEach(([x, z, sc], i) => { q.setFromEuler(new THREE.Euler(0, rnd() * 6, 0)); s.setScalar(sc); M.compose(V(x, 0.2, z), q, s); crowns.setMatrixAt(i, M); trunks.setMatrixAt(i, M); crowns.setColorAt(i, col(pick(['#5f8a45', '#6f9a4e', '#557d3f', '#7aa257']))); });
    [crowns, trunks].forEach(m => { m.castShadow = m.receiveShadow = true; scene.add(m); });
    // vrais baobabs (PlantCatalog) dans les jardins
    instGLB('models/baobab.glb', trees.map(([x, z, sc]) => ({ x, y: 0.2, z, ry: rnd() * 6.28, s: sc * 1.35 })))
      .then(() => { crowns.visible = trunks.visible = false; }).catch(e => console.warn('baobab', e));
  }

  /* Lampadaires et feux tricolores */
  {
    const poles = [], heads = [], spots = [];
    const addLamp = (x, z, dir) => { poles.push({ g: at(new THREE.CylinderGeometry(0.08, 0.12, 7, 6), x, 3.6, z) }, { g: at(new THREE.BoxGeometry(0.1, 0.1, 1.8), x, 7, z + dir * 0.9) }); heads.push([x, 6.9, z + dir * 1.7]); spots.push([x, z + dir * 2.2]); };
    for (let x = -SPAN + 4; x <= SPAN; x += 18) { addLamp(x, 7.65, 1); addLamp(x + 9, 17, -1); }
    for (const z of GZ.slice(1, 5)) for (let x = -SPAN + 9; x <= SPAN; x += 18) if (Math.abs(x) < 110) addLamp(x, z - 2.6, 1);
    const m = new THREE.Mesh(merge(poles.map(p => ({ g: p.g, c: col('#4a4650') }))), metalMat); m.castShadow = true; scene.add(m);
    const hm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.16, 0.9), new THREE.MeshBasicMaterial({ color: '#ffd6a0' }), heads.length);
    const M = new THREE.Matrix4(); heads.forEach((p, i) => { M.makeTranslation(...p); hm.setMatrixAt(i, M); }); scene.add(hm);
    const pm = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ map: SOFT, color: '#ffb46a', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }), spots.length);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));
    spots.forEach(([x, z], i) => { M.compose(V(x, 0.25, z), q, V(1, 1, 1)); pm.setMatrixAt(i, M); }); pm.renderOrder = 2; scene.add(pm);
    nightAnim.push(() => { hm.material.color.set('#ffd6a0').multiplyScalar(0.5 + S.lamp * 2.6); pm.material.opacity = Math.min(1, S.lamp) * 0.55; pm.visible = S.lamp > 0.05; });
    // Feux tricolores aux carrefours du centre
    const tl = [], tls = [];
    for (const x of GX) for (const z of GZ.slice(0, 4)) {
      if (Math.abs(x) > 80) continue;
      const zz = z === BLVD ? z - 4.85 : z + 2.65;
      tl.push({ g: at(new THREE.CylinderGeometry(0.07, 0.07, 4.5, 6), x + 2.65, 2.25, zz) }, { g: at(new THREE.BoxGeometry(0.35, 0.9, 0.3), x + 2.65, 4.1, zz) });
      tls.push([x + 2.65, 4.35, zz + 0.16]);
    }
    scene.add(new THREE.Mesh(merge(tl.map(p => ({ g: p.g, c: col('#2c2a30') }))), metalMat));
    const lm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.1, 6, 5), new THREE.MeshBasicMaterial({ color: '#ffffff' }), tls.length);
    const paint = p => tls.forEach((_, i) => lm.setColorAt(i, new THREE.Color((i + p) % 2 ? '#ff3b2f' : '#3bff7a').multiplyScalar(3)));
    tls.forEach((p, i) => { M.makeTranslation(...p); lm.setMatrixAt(i, M); }); paint(0); scene.add(lm);
    let phase = 0;
    anim.push(t => { const p = Math.floor(t / 7) % 2; if (p !== phase) { phase = p; paint(p); lm.instanceColor.needsUpdate = true; } });
  }

  /* La voie sur la mer : un long pont qui file vers le couchant */
  const bridgeCurve = new THREE.CatmullRomCurve3([V(-99, 0.06, 16.5), V(-99, 1.2, 26), V(-103, 6, 60), V(-130, 7, 150), V(-190, 7.5, 270), V(-285, 7.5, 420), V(-400, 7.5, 600)]);
  {
    const N = 220, pts = [], parts = [], blamps = [];
    for (let i = 0; i <= N; i++) {
      const p = bridgeCurve.getPointAt(i / N), t = bridgeCurve.getTangentAt(i / N), n = V(-t.z, 0, t.x).normalize();
      [[-8, 0], [8, 0], [-8, -1.2], [8, -1.2]].forEach(([o, dy]) => pts.push(p.x + n.x * o, p.y + dy, p.z + n.z * o));
      if (i % 9 === 0 && p.z > 28) [-4.5, 4.5].forEach(s => parts.push({ g: at(new THREE.CylinderGeometry(0.8, 1, p.y + 4, 8), p.x + n.x * s, (p.y - 4) / 2, p.z + n.z * s) }));
      if (i % 7 === 0 && i > 6) [-1, 1].forEach(s => { blamps.push([p.x + n.x * s * 7.6, p.y + 6, p.z + n.z * s * 7.6]); parts.push({ g: at(new THREE.CylinderGeometry(0.08, 0.1, 6, 5), p.x + n.x * s * 7.8, p.y + 3, p.z + n.z * s * 7.8) }); });
    }
    const pos = [], ind = [], cl = [];
    const road = col('#55525a'), side = col('#d9d2c6');
    const push = (a, c) => { pos.push(pts[a * 3], pts[a * 3 + 1], pts[a * 3 + 2]); cl.push(c.r, c.g, c.b); return pos.length / 3 - 1; };
    for (let i = 0; i < N; i++) {
      const a = i * 4, b = (i + 1) * 4;
      const q = (i0, i1, i2, i3, c) => { const o = [push(i0, c), push(i1, c), push(i2, c), push(i3, c)]; ind.push(o[0], o[1], o[2], o[0], o[2], o[3]); };
      q(a, a + 1, b + 1, b, road); q(a + 2, a, b, b + 2, side); q(a + 1, a + 3, b + 3, b + 1, side); q(a + 3, a + 2, b + 2, b + 3, side);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(cl, 3)); g.setIndex(ind); g.computeVertexNormals();
    const dm = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide })); dm.castShadow = true; dm.receiveShadow = true; scene.add(dm);
    const pm = new THREE.Mesh(merge(parts.map(p => ({ g: p.g, c: col('#cfc8bc') }))), vmat); pm.castShadow = true; scene.add(pm);
    blamps.push(...bulbList);
    const hm = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd6a0' }), blamps.length);
    const M = new THREE.Matrix4(); blamps.forEach((p, i) => { M.makeTranslation(...p); hm.setMatrixAt(i, M); }); scene.add(hm);
    nightAnim.push(() => { hm.material.color.set('#ffd6a0').multiplyScalar(0.5 + S.lamp * 2.4); });
  }

  /* Voitures : carrosserie profilée, peinture vernie qui reflète le ciel, phares et feux arrière */
  {
    const sh = new THREE.Shape();
    sh.moveTo(-2.3, 0.32); sh.lineTo(-2.32, 0.82); sh.quadraticCurveTo(-2.28, 1.0, -1.9, 1.02); sh.lineTo(-1.15, 1.06); sh.quadraticCurveTo(-0.8, 1.44, -0.55, 1.46);
    sh.lineTo(0.7, 1.46); sh.quadraticCurveTo(1.0, 1.42, 1.38, 1.04); sh.lineTo(2.1, 0.96); sh.quadraticCurveTo(2.36, 0.9, 2.34, 0.58); sh.lineTo(2.3, 0.32); sh.lineTo(-2.3, 0.32);
    const body = new THREE.ExtrudeGeometry(sh, { depth: 1.7, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 2, curveSegments: 6 });
    body.translate(0, 0, -0.85); body.rotateY(-Math.PI / 2);
    const gs = new THREE.Shape(); gs.moveTo(-1.05, 1.08); gs.quadraticCurveTo(-0.76, 1.4, -0.52, 1.41); gs.lineTo(0.66, 1.41); gs.quadraticCurveTo(0.94, 1.38, 1.27, 1.07); gs.lineTo(-1.05, 1.08);
    const glassG = new THREE.ExtrudeGeometry(gs, { depth: 1.78, bevelEnabled: false, curveSegments: 6 }); glassG.translate(0, 0.01, -0.89); glassG.rotateY(-Math.PI / 2);
    const wheels = [];
    [[-0.86, -1.45], [0.86, -1.45], [-0.86, 1.5], [0.86, 1.5]].forEach(([x, z]) => wheels.push({ g: at(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12), x, 0.36, z, 0, 0, Math.PI / 2), c: col('#151417') }));
    const g = merge([{ g: body, c: col('#ffffff') }, { g: glassG, c: col('#1b2230') }, ...wheels]);
    const cars = [];
    const NC = Q === 'low' ? 34 : mobile() ? 40 : 80, NB = 18;
    const im = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.06 }), NC + NB);
    const PAL = ['#ff7eb6', '#2ec4c4', '#9ef0c9', '#ffd84a', '#f7f3ec', '#ff6f59', '#b48cff', '#15181f', '#ffffff', '#ff4f8b', '#1fa3b8', '#f9c74f'];
    const coreGZ = GZ.slice(1, 6);
    for (let i = 0; i < NC; i++) {
      const alongX = i < NC * 0.62;
      let lane, dir;
      if (alongX) { const road = i < NC * 0.3 ? BLVD : pick(coreGZ); dir = rnd() < 0.5 ? 1 : -1; lane = road + (road === BLVD ? (rnd() < 0.5 ? 1.95 : 3.55) : 1.2) * dir; }
      else { const road = pick(GX.slice(2, GX.length - 2)); dir = rnd() < 0.5 ? 1 : -1; lane = road - 1.2 * dir; }
      const span = alongX ? [xMin, xMax] : [zMin, BLVD - 5];
      cars.push({ kind: alongX ? 'x' : 'z', lane, dir, span, p: span[0] + rnd() * (span[1] - span[0]), v: 6 + rnd() * 6 });
    }
    for (let i = 0; i < NB; i++) cars.push({ kind: 'b', dir: i % 2 ? 1 : -1, lane: (i % 2 ? 1 : -1) * (2 + (i % 4 > 1 ? 3 : 0)), p: rnd(), v: 0.012 + rnd() * 0.008 });
    cars.forEach((c, i) => im.setColorAt(i, col(pick(PAL))));
    im.castShadow = true; im.receiveShadow = true; scene.add(im);
    const hl = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.14, 0.06), new THREE.MeshBasicMaterial({ color: '#fff4dc' }), cars.length);
    const tlm = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.12, 0.06), new THREE.MeshBasicMaterial({ color: '#ff2a2a' }), cars.length);
    scene.add(hl, tlm);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), one = V(1, 1, 1), tiny = V(0.001, 0.001, 0.001), e = new THREE.Euler(), off = new THREE.Matrix4(), tmp = new THREE.Matrix4();
    const front = new THREE.Matrix4().makeTranslation(0, 0.78, 2.36), back = new THREE.Matrix4().makeTranslation(0, 0.8, -2.36);
    const pos = V(0, 0, 0), tan = V(0, 0, 0), nrm = V(0, 0, 0);
    const place = () => cars.forEach((c, i) => {
      let ry, sc = one;
      if (c.kind === 'b') {
        const u = Math.min(0.999, Math.max(0.001, c.dir > 0 ? c.p : 1 - c.p));
        bridgeCurve.getPointAt(u, pos); bridgeCurve.getTangentAt(u, tan); nrm.set(-tan.z, 0, tan.x).normalize();
        pos.addScaledVector(nrm, c.lane); ry = Math.atan2(tan.x, tan.z) + (c.dir > 0 ? 0 : Math.PI);
        if (u < 0.02) sc = tiny;
      } else {
        pos.set(c.kind === 'x' ? c.p : c.lane, 0.05, c.kind === 'x' ? c.lane : c.p);
        ry = c.kind === 'x' ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (c.dir > 0 ? 0 : Math.PI);
      }
      e.set(0, ry, 0); q.setFromEuler(e); M.compose(pos, q, sc); im.setMatrixAt(i, M);
      hl.setMatrixAt(i, tmp.multiplyMatrices(M, front)); tlm.setMatrixAt(i, off.multiplyMatrices(M, back));
    });
    place();
    anim.push((t, dt) => {
      cars.forEach(c => {
        if (c.kind === 'b') { c.p += c.v * dt * 0.5; if (c.p > 1) c.p -= 1; return; }
        c.p += c.dir * c.v * dt; if (c.p > c.span[1]) c.p = c.span[0]; if (c.p < c.span[0]) c.p = c.span[1];
      });
      place(); im.instanceMatrix.needsUpdate = true; hl.instanceMatrix.needsUpdate = true; tlm.instanceMatrix.needsUpdate = true;
    });
    nightAnim.push(() => { hl.material.color.set('#fff4dc').multiplyScalar(0.6 + S.lamp * 3); tlm.material.color.set('#ff2a2a').multiplyScalar(0.8 + S.lamp * 2.5); });
  }

  const WAX = ['#1f6fb2', '#f2c230', '#d9452b', '#2e8b57', '#7b3fa0', '#f4f1ea', '#e86a5a', '#ff8c42', '#00a6a6', '#c2185b', '#1b1b24'];
  const SKIN = ['#3b2418', '#4a2c1d', '#5c3a24', '#2e1c12', '#6b4630'];
  /* La plage, l'après-midi : du monde assis ou debout sur le sable, en boubous et maillots de foot */
  {
    const n = Q === 'low' ? 40 : 90, body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.22, 1.0, 3, 6).translate(0, 0.72, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.6, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), n);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V(1, 1, 1), ps = V(0, 0, 0);
    let k = 0;
    for (let t = 0; t < n * 4 && k < n; t++) {
      const x = -95 + rnd() * 205, z = 20.6 + rnd() * 5.2;
      if (Math.abs(x - 21) < 9 || Math.abs(x + 6) < 3 || Math.abs(x + 37) < 14) continue;
      const sit = rnd() < 0.45; ps.set(x, sandY(z), z); sc.set(1, sit ? 0.55 : 0.95 + rnd() * 0.12, 1); q.setFromEuler(new THREE.Euler(0, rnd() * 6, 0));
      M.compose(ps, q, sc); body.setMatrixAt(k, M); head.setMatrixAt(k, M); body.setColorAt(k, col(pick(WAX))); head.setColorAt(k, col(pick(SKIN))); k++;
    }
    body.count = head.count = k; body.castShadow = true; scene.add(body, head);
  }

  /* Promeneurs sur la promenade */
  {
    const n = MOBILE ? 36 : 70;
    const im = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.21, 1.1, 3, 6).translate(0, 0.77, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
    const W = [];
    for (let i = 0; i < n; i++) {
      W.push({ x: -SPAN + rnd() * SPAN * 2, z: 16.9 + rnd() * 2.7, v: (0.9 + rnd() * 0.7) * (rnd() < 0.5 ? 1 : -1), ph: rnd() * 6 });
      im.setColorAt(i, col(pick(WAX)));
    }
    im.castShadow = true; scene.add(im);
    const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.7, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), n);
    for (let i = 0; i < n; i++) heads.setColorAt(i, col(pick(SKIN))); scene.add(heads);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1), p = V(0, 0, 0);
    const placeW = t => W.forEach((w, i) => { heads.instanceMatrix.needsUpdate = true; const k = THREE.MathUtils.smoothstep(Math.min(w.x - 4, 38 - w.x), 0, 3); p.set(w.x, 0.12 + Math.abs(Math.sin(t * 5 + w.ph)) * 0.04, w.z + (16.75 + (w.z - 16.9) * 0.15 - w.z) * k); M.compose(p, q, s); im.setMatrixAt(i, M); heads.setMatrixAt(i, M); });
    placeW(0);
    anim.push((t, dt) => { W.forEach(w => { w.x += w.v * dt; if (w.x > SPAN) w.x = -SPAN; if (w.x < -SPAN) w.x = SPAN; }); placeW(t); im.instanceMatrix.needsUpdate = true; });
  }

  /* Dakar à l'horizon : les Mamelles, le Monument de la Renaissance africaine, le phare, la mosquée de la Divinité
     et des baobabs derrière la ville ; Gorée au large ; des pirogues peintes près du rivage.
     Un générateur aléatoire à part, pour que le reste de la ville ne bouge pas. */
  const DAKAR = {};
  {
    let ds = 221;
    const dr = () => { ds = (ds * 16807) % 2147483647; return (ds - 1) / 2147483646; };
    const UP = V(0, 1, 0), FWD = V(0, 0, 1), P = (x, y, z) => V(x, y, z);
    // Membre : un cylindre conique de a à b
    const limb = (a, b, r1, r2, seg = 8) => {
      const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r2, r1, L, seg, 1);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()));
      const m = a.clone().add(b).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); return g;
    };
    const ball = (x, y, z, r, sx = 1, sy = 1, sz = 1, w = 12, h = 8) => { const g = new THREE.SphereGeometry(r, w, h); g.scale(sx, sy, sz); g.translate(x, y, z); return g; };
    const dome = (w = 28, h = 10) => new THREE.SphereGeometry(1, w, h, 0, Math.PI * 2, 0, Math.PI / 2);
    const solid = (parts, mat, cast = false) => add(new THREE.Mesh(merge(parts), mat), cast);

    const [HA, HB] = MAM;
    // Bruit fractal (valeur lissée, 5 octaves) pour sculpter collines et île
    const hsh = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
    const vn = (x, z) => {
      const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
      const a = hsh(xi, zi), b = hsh(xi + 1, zi), c = hsh(xi, zi + 1), d = hsh(xi + 1, zi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
    const fbm = (x, z) => { let s = 0, A = 0.5, f = 1; for (let o = 0; o < 5; o++) { s += A * vn(x * f, z * f); f *= 2.03; A *= 0.5; } return s / 0.97; };
    // Terrain à partir d'une fonction de hauteur : grille, normales lisses, couleur selon l'altitude et la pente
    const terrain = (xs, zs, hf, paint) => {
      const pos = [], uvs = [], idx = [], NX = xs.length, NZ = zs.length;
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { pos.push(xs[i], hf(xs[i], zs[j]), zs[j]); uvs.push(xs[i] / 9, zs[j] / 9); }
      for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const A = j * NX + i; idx.push(A, A + NX, A + 1, A + 1, A + NX, A + NX + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(idx); g.computeVertexNormals();
      const nr = g.attributes.normal, c = [];
      for (let k = 0; k < NX * NZ; k++) { const cc = paint(pos[3 * k], pos[3 * k + 1], pos[3 * k + 2], nr.getY(k)); c.push(cc.r, cc.g, cc.b); }
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g;
    };
    const range = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1));
    const detailTex = canvasTex(256, 256, (x, w, h) => {
      x.fillStyle = '#d8d2c8'; x.fillRect(0, 0, w, h);
      for (let k = 0; k < 9000; k++) { const v = dr(); x.fillStyle = v < 0.45 ? 'rgba(255,255,250,.35)' : v < 0.8 ? 'rgba(70,60,45,.22)' : 'rgba(40,60,25,.3)'; const r = 0.6 + dr() * 2.2; x.fillRect(dr() * w, dr() * h, r, r * (0.5 + dr())); }
    }, { repeat: true });
    const groundMatHD = new THREE.MeshStandardMaterial({ vertexColors: true, map: photoTex('rock'), normalMap: photoTex('rock_n'), roughness: 0.95, metalness: 0 });   // roche réelle (Poly Haven)

    // Les Mamelles : deux collines volcaniques sculptées (ravines, replats), vertes au pied, sèches et rocheuses en haut
    const bump = (h, a) => 1 + 0.07 * Math.sin(a * 5 + h.x) + 0.05 * Math.sin(a * 11 + h.z);
    const hillH = (h, x, z) => {
      if (Math.hypot(x - h.x, z - h.z) < 20) return h.top ?? (h.top = hillH(h, h.x + 20.01, h.z));
      const dx = x - h.x, dz = z - h.z, r = Math.hypot(dx, dz), a = Math.atan2(dz, dx), u = r / (h.R * bump(h, a));
      if (u >= 1) return -0.6;
      const n = fbm(x * 0.018 + h.x, z * 0.018), g = Math.abs(Math.sin(a * 9 + n * 5));
      const base = h.H * Math.pow(1 - u * u, 2.0);
      return base * (0.86 + 0.24 * n) - base * 0.07 * (1 - g) * u + (fbm(x * 0.09, z * 0.09) - 0.5) * 2.4 * (1 - u) - 0.6;
    };
    const prof = (h, a, r) => hillH(h, h.x + Math.cos(a) * r, h.z + Math.sin(a) * r);
    {
      const G1 = col('#34472a'), G2 = col('#4b5a32'), DRY = col('#6e6847'), ROCK = col('#6a5444'), DARK = col('#4a3d33'), SAND = col('#cdb88f');
      MAM.forEach(h => {
        const S2 = Q === 'low' ? 90 : 150, ext = h.R * 1.12;
        const g = terrain(range(h.x - ext, h.x + ext, S2), range(h.z - ext, h.z + ext, S2), (x, z) => hillH(h, x, z), (x, y, z, ny) => {
          const f = Math.max(0, y) / h.H, n = fbm(x * 0.05, z * 0.05);
          let cc = G1.clone().lerp(G2, n).lerp(DRY, THREE.MathUtils.smoothstep(f + (n - 0.5) * 0.3, 0.35, 0.85));
          if (y < 1.5) cc.lerp(SAND, 0.6);
          return cc.lerp(n > 0.55 ? ROCK : DARK, THREE.MathUtils.smoothstep(1 - ny, 0.28, 0.55));
        });
        add(new THREE.Mesh(g, groundMatHD), false);
      });
    }

    // Le Monument de la Renaissance africaine : modèle 3D « statut de la rennaissance senegal » de dobidomb (Sketchfab, CC BY 4.0),
    // allégé pour le web (models/monument.glb). Si le fichier ne se charge pas, la version sculptée de dakar_sculpt.js prend le relais.
    const bronze = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, metalness: 0.18, roughness: 0.62, clearcoat: 0.1, clearcoatRoughness: 0.6, emissive: '#ff9f55', emissiveIntensity: 0 });
    {
      const statue = new THREE.Group();
      statue.position.set(HA.x, hillH(HA, HA.x, HA.z) - 1.5, HA.z); statue.rotation.y = 0.32; scene.add(statue);
      // projecteurs du monument : il reste lisible même à contre-jour, et s'illumine la nuit
      const key = new THREE.SpotLight('#f2ecff', 11000, 520, 0.42, 0.6, 2), y0 = statue.position.y;
      key.position.set(HA.x - 70, y0 + 70, HA.z + 150); key.target.position.set(HA.x, y0 + 40, HA.z); scene.add(key, key.target);
      const rim = new THREE.SpotLight('#ffe0cc', 5500, 420, 0.5, 0.7, 2);
      rim.position.set(HA.x + 120, y0 + 50, HA.z + 60); rim.target.position.set(HA.x, y0 + 40, HA.z); scene.add(rim, rim.target);
      nightAnim.push(() => { key.intensity = 20000 * (1 + S.night * 0.8); });
      const place = r => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(r.col, 3)); g.setIndex(new THREE.BufferAttribute(r.ind, 1));
        const m = new THREE.Mesh(g, bronze); m.castShadow = m.receiveShadow = true; statue.add(m);
      };
      const h = Q === 'low' ? 0.46 : 0.3;
      const fallback = () => {
        statue.scale.set(-1.35, 1.35, 1.35);
        try { const w = new Worker(new URL('./dakar_worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { place(e.data); w.terminate(); }; w.onerror = () => setTimeout(() => place(sculpt(h)), 0); w.postMessage({ h }); }
        catch (e) { setTimeout(() => place(sculpt(h)), 700); }
      };
      // le vrai modèle : 1,9 unité de haut, socle compris, face vers +z ; ≈ 80 m une fois posé sur l'esplanade
      const MS = 42;
      setTimeout(() => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('models/monument.glb', gl => {
        const root = gl.scene; root.scale.setScalar(MS); root.position.y = 0.95 * MS + 1.9;
        root.traverse(o => {
          if (!o.isMesh) return;
          o.castShadow = o.receiveShadow = true;
          const m = o.material; m.emissiveMap = null; m.emissive.set('#ff9f55'); m.emissiveIntensity = 0; m.needsUpdate = true;
          nightAnim.push(() => { m.emissiveIntensity = S.night * S.night * 0.06; });
        });
        statue.add(root);
      }, undefined, e => { console.warn('monument', e); fallback(); }), 600);
    }
    // L'escalier qui monte vers le monument, face à la mer
    {
      const parts = [], a = Math.PI / 2 - 0.32, stairC = col('#e6d8bf');
      let prev = null;
      for (let k = 0; k <= 14; k++) {
        const r = 16 + (HA.R * 0.92 - 16) * k / 14, y = prof(HA, a, r) + 0.6, p = P(HA.x + Math.cos(a) * r, y, HA.z + Math.sin(a) * r);
        if (prev) { const d = p.clone().sub(prev), L = d.length(), g = new THREE.BoxGeometry(7, 0.8, L + 0.6); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(FWD, d.normalize())); const m = p.clone().add(prev).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); parts.push({ g, c: stairC }); }
        prev = p;
      }
      { const y = hillH(HA, HA.x, HA.z); [[34, 3.2, '#bfae92'], [30, 2.2, '#cdbd9f'], [26.5, 1.2, '#d9c9ad']].forEach(([r, hh, c]) => parts.push({ g: at(new THREE.CylinderGeometry(r, r + 0.6, hh + 4, 12), HA.x, y - 4 + (hh + 4) / 2 - 1.5, HA.z, 0.26), c: col(c) })); }   // esplanade en gradins
      solid(parts, vmat);
    }
    nightAnim.push(() => { bronze.emissiveIntensity = S.night * S.night * 0.045; });

    // Le phare des Mamelles, et son faisceau la nuit
    {
      const W = col('#f3eee4'), parts = [
        { g: at(new THREE.BoxGeometry(15, 6, 8), 0, 3, 0), c: W },
        { g: at(new THREE.BoxGeometry(4.4, 16, 4.4), 5, 8, 0), c: W },
        { g: at(new THREE.CylinderGeometry(3.1, 3.1, 0.7, 12), 5, 16.3, 0), c: col('#3b3a40') },
        { g: at(new THREE.CylinderGeometry(2.1, 2.1, 2.6, 12), 5, 18, 0), c: col('#2f3c47') },
        { g: at(new THREE.ConeGeometry(2.5, 2.2, 12), 5, 20.4, 0), c: col('#a8432c') }
      ];
      const lh = new THREE.Mesh(merge(parts), vmat); lh.position.set(HB.x, hillH(HB, HB.x, HB.z), HB.z); lh.scale.setScalar(1.8); add(lh, false);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffd9a0' }));
      lamp.position.set(HB.x + 9, hillH(HB, HB.x, HB.z) + 32, HB.z); lamp.scale.setScalar(1.6); scene.add(lamp);
      const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: '#ffd9a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      flare.position.copy(lamp.position); flare.scale.setScalar(60); scene.add(flare);
      let glow = 0;
      nightAnim.push(() => { glow = Math.max(0, S.night - 0.25) / 0.75; if (reduce) { flare.material.opacity = glow * 0.5; flare.visible = glow > 0.01; } lamp.material.color.set('#ffd9a0').multiplyScalar(0.4 + S.lamp * 2.2); });
      anim.push(t => { const b = Math.pow(Math.max(0, Math.sin(t * 1.4)), 6); flare.material.opacity = glow * (0.25 + b * 0.75); flare.visible = glow > 0.01; });
    }

    // La mosquée de la Divinité, au pied des collines : deux minarets élancés
    {
      const W = col('#f2ede2'), G = col('#d6b062'), parts = [
        { g: at(new THREE.BoxGeometry(34, 11, 20), 0, 5.5, 0), c: W },
        { g: at(new THREE.BoxGeometry(15, 4, 15), 0, 13, 0), c: W },
        { g: (() => { const g = dome(20, 8); g.scale(7.2, 7.6, 7.2); g.translate(0, 15, 0); return g; })(), c: col('#f6f2ea') },
        { g: at(new THREE.ConeGeometry(0.5, 4, 6), 0, 24.5, 0), c: G }
      ];
      [-15, 15].forEach(x => {
        parts.push({ g: at(new THREE.CylinderGeometry(1.5, 1.9, 40, 10), x, 20, 9), c: W });
        [27, 35].forEach(y => parts.push({ g: at(new THREE.CylinderGeometry(2.7, 2.4, 1.1, 10), x, y, 9), c: W }));
        parts.push({ g: at(new THREE.ConeGeometry(1.9, 5.5, 10), x, 42.7, 9), c: G });
      });
      const m = new THREE.Mesh(merge(parts), vmat); m.position.set(-215, 0, -455); m.rotation.y = 0.25; m.scale.setScalar(1.3); add(m, false);
    }

    // Baobabs : tronc énorme, branches courtes, couronne clairsemée
    {
      const parts = [], bark = col('#8b7a66'), leaf = col('#5a6a38');
      const baobab = (x, z, y0, s) => {
        const top = P(x, y0 + 10 * s, z);
        parts.push({ g: limb(P(x, y0 - 1, z), top, 3.4 * s, 2.3 * s, 9), c: bark });
        const n = 5 + Math.floor(dr() * 3);
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2 + dr(), e = P(x + Math.cos(a) * 7 * s, y0 + (12.5 + dr() * 3.5) * s, z + Math.sin(a) * 7 * s);
          parts.push({ g: limb(top, e, 1.0 * s, 0.35 * s, 5), c: bark });
          parts.push({ g: ball(e.x, e.y + 0.6 * s, e.z, 2.6 * s, 1, 0.55, 1, 7, 5), c: leaf });
        }
      };
      const BB = [[-250, -470], [-330, -400], [-470, -405], [-610, -370], [-720, -430], [-180, -560]];
      BB.forEach(([x, z]) => baobab(x, z, 0, 1.9));
      const oldBB = solid(parts, vmat);
      instGLB('models/baobab.glb', BB.map(([x, z], i) => ({ x, y: 0, z, ry: i * 1.7, s: 5.2 + (i % 3) * 0.6 })))
        .then(() => { if (oldBB) oldBB.visible = false; }).catch(() => {});
    }

    // Gorée, au large : falaises de basalte et plateau du Castel au sud, plage et port au nord-ouest,
    // maisons coloniales aux volets peints et toits de tuiles, le fort d'Estrées rond au nord
    {
      const gx = -112, gz = 388, RX = 50, RZ2 = 19;
      const gH = (x, z) => {
        const lx = (x - gx) / RX, lz = (z - gz) / RZ2, n = fbm(x * 0.06, z * 0.06);
        const e = Math.hypot(lx, lz) * (0.92 + 0.18 * n);
        const isl = 4.6 * (1 - THREE.MathUtils.smoothstep(e, 0.86, 1.0));
        const cd = Math.hypot((lx - 0.42) * 1.25, (lz - 0.12) * 0.9);
        const castel = 12 * (1 - THREE.MathUtils.smoothstep(cd, 0.3, 0.62)) * (0.9 + 0.2 * n);
        return (e > 1 ? -2.4 : 0) + isl + castel + (fbm(x * 0.25, z * 0.25) - 0.5) * 0.7 + WATER_Y - 0.9;
      };
      const SAND = col('#e2c793'), BAS = col('#5c4034'), RED = col('#9a5b3a'), GRN = col('#667a3e'), DRY = col('#a99060');
      const g = terrain(range(gx - RX * 1.15, gx + RX * 1.15, Q === 'low' ? 110 : 170), range(gz - RZ2 * 1.3, gz + RZ2 * 1.3, Q === 'low' ? 46 : 70), gH, (x, y, z, ny) => {
        const yy = y - WATER_Y, n = fbm(x * 0.12, z * 0.12);
        let cc = yy < 1.6 ? SAND.clone() : GRN.clone().lerp(DRY, n);
        return cc.lerp(n > 0.5 ? RED : BAS, THREE.MathUtils.smoothstep(1 - ny, 0.3, 0.6));
      });
      add(new THREE.Mesh(g, groundMatHD), false);

      const parts = [], WALL = ['#d98a4e', '#c4553d', '#e8b85a', '#e5a08c', '#f1e6d2', '#d6a25c', '#b9703f'], SHUT = ['#2f7a5f', '#2d5f8f', '#3e8f7a', '#7a2f3d'];
      const roof = (x, y, z, w, d, ry, c) => {
        const sh = new THREE.Shape(); sh.moveTo(-w / 2 - 0.3, 0); sh.lineTo(w / 2 + 0.3, 0); sh.lineTo(0, w * 0.32); sh.lineTo(-w / 2 - 0.3, 0);
        const r = new THREE.ExtrudeGeometry(sh, { depth: d + 0.6, bevelEnabled: false }); r.translate(0, 0, -(d + 0.6) / 2);
        parts.push({ g: at(r, x, y, z, ry), c });
      };
      // le village, en rangées le long du port et des ruelles
      for (let i = 0; i < 46; i++) {
        const lx = -34 + (i % 15) * 3.9 + dr() * 1.2, lz = -9 + Math.floor(i / 15) * 5.4 + dr() * 1.2, x = gx + lx, z = gz + lz;
        if (lx > 12) continue;
        const base = gH(x, z), w = 3.2 + dr() * 1.4, d = 3.2 + dr() * 1.6, h = 3.4 + Math.floor(dr() * 2) * 2.6, c = col(WALL[Math.floor(dr() * WALL.length)]), ry = (dr() - 0.5) * 0.12;
        parts.push({ g: at(new THREE.BoxGeometry(w, h, d), x, base + h / 2 - 0.4, z, ry), c });
        if (dr() < 0.7) roof(x, base + h - 0.4, z, w, d, ry, col(dr() < 0.6 ? '#a8462e' : '#8c3a28'));
        else parts.push({ g: at(new THREE.BoxGeometry(w + 0.3, 0.4, d + 0.3), x, base + h - 0.2, z, ry), c: c.clone().multiplyScalar(0.85) });
        const sc = col(SHUT[Math.floor(dr() * SHUT.length)]);
        for (let f = 0; f < (h > 5 ? 4 : 2); f++) parts.push({ g: at(new THREE.BoxGeometry(0.55, 0.95, 0.12), x - w * 0.22 + (f % 2) * w * 0.44, base + 1.3 + Math.floor(f / 2) * 2.6, z - d / 2 - 0.05, ry), c: sc });
        if (h > 5 && dr() < 0.5) parts.push({ g: at(new THREE.BoxGeometry(w * 0.8, 0.15, 0.9), x, base + 3.6, z - d / 2 - 0.45, ry), c: col('#3b2f2a') });   // balcon
        if (dr() < 0.4) for (let b = 0; b < 3; b++) { const bg = new THREE.IcosahedronGeometry(0.55 + dr() * 0.4, 1); bg.scale(1.3, 0.8, 0.6); parts.push({ g: at(bg, x + (dr() - 0.5) * w * 0.8, base + h - 0.9 - dr() * 1.6, z - d / 2 - 0.25, ry), c: col(dr() < 0.5 ? '#d63384' : '#e64a9b') }); }   // bougainvilliers
      }
      // la Maison des Esclaves : rose-ocre, double escalier en fer à cheval vers l'étage, la porte qui ouvre sur la mer
      {
        const mx = gx - 2, mz = gz - 12.5, mb = gH(mx, mz), W2 = 10, D2 = 7, H1 = 4, H2 = 3.6, C1 = col('#c9715a'), C2 = col('#b85c47');
        parts.push({ g: at(new THREE.BoxGeometry(W2, H1, D2), mx, mb + H1 / 2 - 0.4, mz), c: C1 });
        parts.push({ g: at(new THREE.BoxGeometry(W2, H2, D2), mx, mb + H1 + H2 / 2 - 0.4, mz), c: C1 });
        parts.push({ g: at(new THREE.BoxGeometry(W2 + 0.6, 0.3, D2 + 0.6), mx, mb + H1 - 0.4, mz), c: C2 });
        roof(mx, mb + H1 + H2 - 0.4, mz, W2, D2, Math.PI / 2, col('#9c3f2a'));
        parts.push({ g: at(new THREE.BoxGeometry(1.4, 2.4, 0.2), mx, mb + 0.8, mz - D2 / 2 - 0.05), c: col('#1d1410') });                 // la porte du voyage sans retour
        for (let f = -2; f <= 2; f++) if (f) parts.push({ g: at(new THREE.BoxGeometry(0.8, 1.4, 0.15), mx + f * 1.9, mb + H1 + 1.4, mz - D2 / 2 - 0.05), c: col('#2f5f4d') });
        parts.push({ g: at(new THREE.BoxGeometry(3.4, 0.25, 1.8), mx, mb + H1 - 0.5, mz - D2 / 2 - 0.9), c: C2 });                       // palier
        [-1, 1].forEach(sx => { for (let k = 0; k < 10; k++) {                                                                                // les deux escaliers courbes
          const a = (k / 9) * Math.PI / 2, r = 3.2, x = mx + sx * (1.6 + Math.sin(a) * r * 0.55), z = mz - D2 / 2 - 0.9 - Math.cos(a) * r + (1 - Math.cos(a)) * 0.2;
          parts.push({ g: at(new THREE.BoxGeometry(1.1, 0.42, 0.8), x, mb + (9 - k) / 9 * (H1 - 0.6) - 0.2, z - 0.2, sx * a * 0.8), c: col('#d7b49a') });
        } });
      }
      // le fort d'Estrées : rond, crénelé, au nord
      const fx = gx - 40, fz = gz - 4, fb = gH(fx, fz);
      parts.push({ g: at(new THREE.CylinderGeometry(9, 9.6, 6, 48, 1, true), fx, fb + 3, fz), c: col('#bfae92') });
      parts.push({ g: at(new THREE.CylinderGeometry(6.4, 6.4, 6.2, 40, 1, true), fx, fb + 3, fz), c: col('#a8977c') });
      parts.push({ g: at(new THREE.RingGeometry(6.4, 9, 48, 1).rotateX(-Math.PI / 2), fx, fb + 6, fz), c: col('#cdbd9f') });
      parts.push({ g: at(new THREE.CircleGeometry(6.4, 40).rotateX(-Math.PI / 2), fx, fb + 1, fz), c: col('#6d7a45') });
      for (let k = 0; k < 28; k++) { const a = k / 28 * Math.PI * 2; parts.push({ g: at(new THREE.BoxGeometry(1.1, 1.1, 0.9), fx + Math.cos(a) * 8.6, fb + 6.5, fz + Math.sin(a) * 8.6, -a), c: col('#cdbd9f') }); }
      // la jetée du port
      parts.push({ g: at(new THREE.BoxGeometry(2.4, 0.6, 14), gx - 12, WATER_Y + 0.5, gz - 24), c: col('#b9ab95') });
      // arbres : houppiers lisses sur le plateau et dans les cours
      for (let k = 0; k < 34; k++) {
        const lx = -40 + dr() * 80, lz = -12 + dr() * 24, x = gx + lx, z = gz + lz, y = gH(x, z);
        if (y < WATER_Y + 1.5) continue;
        const s = 0.9 + dr() * 1.2, top = y + 2.2 * s;
        parts.push({ g: at(new THREE.CylinderGeometry(0.14 * s, 0.24 * s, 2.4 * s, 7), x, y + 1.2 * s, z, 0, 0, (dr() - 0.5) * 0.3), c: col('#6b5440') });
        for (let b = 0; b < 5; b++) {
          const cr = new THREE.IcosahedronGeometry(s * (0.55 + dr() * 0.35), 1); cr.scale(1.2, 0.75, 1.2);
          parts.push({ g: at(cr, x + (dr() - 0.5) * 1.8 * s, top + dr() * 0.8 * s, z + (dr() - 0.5) * 1.8 * s), c: col(['#3f5a2c', '#4f6a34', '#5d7a3a'][b % 3]) });
        }
      }
      solid(parts, vmat);
    }

    // Pirogues peintes, à l'ancre près du rivage
    {
      const SETS = [['#c0392b', '#f1c40f', '#2a6fb6'], ['#1f8a5b', '#f4d03f', '#c0392b'], ['#2a6fb6', '#f5f0e6', '#d35400'], ['#f1c40f', '#c0392b', '#1f8a5b']];
      const spots = [[-17, 31.5, 0.35], [-24, 36, -0.4], [11, 32, -0.55], [33, 31, 0.5], [43, 35, -0.2], [53, 31.5, 1.05], [62, 36, -0.8]];
      const pm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
      spots.forEach(([x, z, ry], i) => {
        const g = new THREE.BoxGeometry(1.8, 1.0, 12, 1, 4, 14), p = g.attributes.position, c = [], set = SETS[i % SETS.length].map(col);
        for (let k = 0; k < p.count; k++) {
          const zz = p.getZ(k) / 6, y0 = p.getY(k);
          let px = p.getX(k) * Math.max(0.06, 1 - Math.pow(Math.abs(zz), 2.4));
          if (y0 < 0) px *= 0.55;
          p.setXYZ(k, px, y0 + Math.pow(Math.abs(zz), 3) * 1.3, p.getZ(k));
          const cc = y0 > 0.2 ? set[0] : y0 > -0.15 ? set[1] : set[2]; c.push(cc.r, cc.g, cc.b);
        }
        g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.computeVertexNormals();
        const b = new THREE.Group(), drawn = new THREE.Mesh(g, pm); b.add(drawn); b.rotation.y = ry; b.position.set(x, WATER_Y + 0.22, z); add(b, false);
        // vraie pirogue (« Piroga », Alex Martire), teintée comme les pirogues peintes de Soumbédioune
        glb('models/pirogue.glb').then(gl => {
          const m = gl.scene.clone(true); m.rotation.y = Math.PI / 2; m.scale.setScalar(0.78); m.position.y = 0.35;
          m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.copy(set[i % 3]).lerp(col('#ffffff'), 0.25); o.castShadow = true; } });
          b.remove(drawn); b.add(m);
        }).catch(() => {});
        anim.push(t => { b.position.set(x, WATER_Y + 0.22 + Math.sin(t * 1.3 + i * 1.7) * 0.07, z); b.rotation.z = Math.sin(t * 1.1 + i) * 0.04; });
      });
    }
    // De près : buissons arrondis (plus denses dans les ravines et au pied), quelques blocs de basalte,
    // et les maisons d'Ouakam qui grimpent sur le bas des pentes
    {
      const N = Q === 'low' ? 500 : 1400, geo = new THREE.IcosahedronGeometry(1, 2);
      const bush = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.9 }), N);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V(1, 1, 1), ps = V(0, 0, 0), G = [col('#26391e'), col('#2f4624'), col('#3a522a'), col('#44582c')];
      let n = 0;
      for (let t = 0; t < N * 3 && n < N; t++) {
        const h = MAM[t % 2], a = dr() * Math.PI * 2, r = Math.sqrt(dr()) * h.R, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, y = hillH(h, x, z);
        const f = y / h.H, gully = fbm(x * 0.05, z * 0.05);
        if (y < 0.5 || dr() > (1 - f) * 1.1 + 0.15 + (gully < 0.45 ? 0.3 : 0)) continue;
        const k = 1.6 + dr() * 2.6;
        ps.set(x, y + k * 0.35, z); sc.set(k * (1 + dr() * 0.4), k * (0.8 + dr() * 0.3), k * (1 + dr() * 0.4)); q.setFromEuler(new THREE.Euler(0, dr() * 6, 0));
        bush.setMatrixAt(n, M.compose(ps, q, sc)); bush.setColorAt(n, G[Math.floor(dr() * 4)].clone().multiplyScalar(0.85 + dr() * 0.3)); n++;
      }
      bush.count = n; add(bush, false);
      const NR = 90, rock = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: '#5e4a3c', roughness: 1, flatShading: true }), NR);
      for (let i = 0; i < NR; i++) {
        const h = MAM[i % 2], a = dr() * Math.PI * 2, r = (0.3 + dr() * 0.6) * h.R, x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r, k = 1 + dr() * 2.4;
        ps.set(x, hillH(h, x, z) + k * 0.2, z); sc.set(k, k * 0.5, k * 0.8); q.setFromEuler(new THREE.Euler(dr(), dr() * 6, dr()));
        rock.setMatrixAt(i, M.compose(ps, q, sc));
      }
      add(rock, false);
      // Ouakam : maisons cubiques blanches et ocre, toits-terrasses, quelques étages en chantier
      const parts = [], HC = ['#f1ebe0', '#ece1cc', '#e3c79a', '#d9a873', '#f4efe6', '#c99a74', '#e8d6bb'];
      for (let t = 0; t < (Q === 'low' ? 260 : 620); t++) {
        const h = MAM[t % 2], a = dr() * Math.PI * 2, r = h.R * (0.7 + dr() * 0.55), x = h.x + Math.cos(a) * r, z = h.z + Math.sin(a) * r;
        if (Math.abs(a - (Math.PI / 2 - 0.32)) < 0.18 && h === HA) continue;   // pas sur la mer ni sur l'escalier
        const y = Math.max(0, hillH(h, x, z)), w = 4 + dr() * 4, d = 4 + dr() * 4, hh = 3 + Math.floor(dr() * 3) * 2.9, c = col(HC[Math.floor(dr() * HC.length)]), ry = a + (dr() - 0.5) * 0.3;
        parts.push({ g: at(new THREE.BoxGeometry(w, hh + 2, d), x, y + hh / 2 - 1, z, ry), c });
        parts.push({ g: at(new THREE.BoxGeometry(w + 0.3, 0.35, d + 0.3), x, y + hh, z, ry), c: c.clone().multiplyScalar(0.82) });
        if (dr() < 0.3) [-1, 1].forEach(sx => parts.push({ g: at(new THREE.BoxGeometry(0.25, 1.8, 0.25), x + sx * w * 0.35, y + hh + 0.9, z, ry), c: col('#8a8580') }));  // fers en attente
        if (dr() < 0.35) parts.push({ g: at(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), x + w * 0.2, y + hh + 0.5, z, ry), c: col('#e8e3da') });   // réservoir
      }
      for (let t = 0; t < (Q === 'low' ? 380 : 900); t++) {
        const x = -880 + dr() * 620, z = -760 + dr() * 430;
        if (MAM.some(m => Math.hypot(x - m.x, z - m.z) < m.R * 1.05)) continue;
        const w = 5 + dr() * 6, d = 5 + dr() * 6, hh = 3 + Math.floor(dr() * 4) * 2.9, c = col(HC[Math.floor(dr() * HC.length)]), ry = Math.round(dr() * 3) * 0.04;
        parts.push({ g: at(new THREE.BoxGeometry(w, hh, d), x, hh / 2, z, ry), c });
        parts.push({ g: at(new THREE.BoxGeometry(w + 0.3, 0.35, d + 0.3), x, hh, z, ry), c: c.clone().multiplyScalar(0.82) });
        if (dr() < 0.25) parts.push({ g: at(new THREE.CylinderGeometry(0.5, 0.5, 1, 10), x + w * 0.2, hh + 0.5, z, ry), c: col('#e8e3da') });
      }
      solid(parts, vmat);
    }
    DAKAR.ground = (x, z) => Math.max(0, ...MAM.map(m => Math.hypot(x - m.x, z - m.z) < m.R * 1.15 ? hillH(m, x, z) : 0));
    Object.assign(DAKAR, { statue: V(HA.x, HA.H + 60, HA.z), lighthouse: V(HB.x, HB.H + 30, HB.z), goree: V(-112, 6, 388) });
  }

  /* Néons de la Corniche : enseignes sur pylônes, face à la mer, qui s'allument au crépuscule */
  {
    const WORDS = [['CORNICHE', 'OUEST', '#ff3fa4'], ['SOUMBÉDIOUNE', 'MARCHÉ · PIROGUES', '#2ef2ff'], ['TERANGA', 'CLUB · LIVE', '#ffd23f'],
                   ['DIBITERIE', 'OUVERT TARD', '#ff7a3d'], ['NGOR', 'PLAGE · SURF', '#7dff9a']];
    const RH = 128, atlas = canvasTex(1024, RH * WORDS.length, (x, w) => {
      x.fillStyle = '#120a1c'; x.fillRect(0, 0, w, RH * WORDS.length);
      WORDS.forEach(([a, b, c], i) => {
        const y = i * RH; x.textAlign = 'center';
        x.shadowColor = c; x.shadowBlur = 16; x.strokeStyle = c; x.lineWidth = 6; x.strokeRect(10, y + 8, w - 20, RH - 16);
        x.font = 'italic 800 ' + Math.min(70, 1500 / a.length) + 'px Inter, sans-serif';
        [[c, 24], ['#fff6fb', 5]].forEach(([f, bl]) => { x.fillStyle = f; x.shadowBlur = bl; x.fillText(a, w / 2, y + 78); });
        x.shadowBlur = 10; x.fillStyle = c; x.font = '700 22px "JetBrains Mono", monospace'; x.fillText(b.split('').join(' '), w / 2, y + 110);
        x.shadowBlur = 0;
      });
    });
    const m = new THREE.MeshStandardMaterial({ map: atlas, emissive: '#ffffff', emissiveMap: atlas, emissiveIntensity: 0.6, roughness: 0.5 });
    glowing.push({ m, day: 0.7, night: 5 });
    const faces = [], posts = [];
    [[-74, 0], [48, 1], [74, 2], [-92, 3], [100, 4]].forEach(([x, k]) => {
      const W = 15, g = new THREE.PlaneGeometry(W, W * RH / 1024), uv = g.attributes.uv;
      for (let v = 0; v < uv.count; v++) uv.setY(v, 1 - (k + 1 - uv.getY(v)) / WORDS.length);
      g.translate(x, 12.5, 19.45); faces.push({ g });
      [-5.5, 5.5].forEach(dx => posts.push({ g: at(new THREE.CylinderGeometry(0.16, 0.2, 11.6, 6), x + dx, 5.8, 19.3), c: col('#2b2633') }));
      posts.push({ g: at(new THREE.BoxGeometry(W + 0.4, W * RH / 1024 + 0.4, 0.25), x, 12.5, 19.3), c: col('#1a1622') });
    });
    scene.add(new THREE.Mesh(merge(faces), m));
    add(new THREE.Mesh(merge(posts), vmat));
    // Tube néon le long de la promenade, rose et turquoise en alternance
    const tubes = [[], []];
    for (let x = -SPAN; x < SPAN; x += 6) {
      if (Math.abs(x + 6) < 4 || Math.abs(x + 99) < 11) continue;
      tubes[(x / 6) & 1].push({ g: at(new THREE.BoxGeometry(5.6, 0.12, 0.12), x + 3, 0.55, 19.9) });
    }
    [['#ff3fa4', tubes[0]], ['#2ef2ff', tubes[1]]].forEach(([c, t]) => scene.add(new THREE.Mesh(merge(t), gl(c, 0.4, 4.5))));
  }

  /* Drapeaux du Sénégal : vert, or, rouge, étoile verte ; ils ondulent au vent */
  {
    const tex = canvasTex(300, 200, (x, w, h) => {
      [['#00853f', 0], ['#fdef42', 1], ['#e31b23', 2]].forEach(([c, i]) => { x.fillStyle = c; x.fillRect(i * w / 3, 0, w / 3 + 1, h); });
      x.fillStyle = '#00853f'; x.beginPath();
      for (let k = 0; k < 10; k++) { const r = k % 2 ? 13 : 33, a = -Math.PI / 2 + k * Math.PI / 5; x.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
      x.fill();
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.8 });
    const poleMat = new THREE.MeshStandardMaterial({ color: '#d9d6d0', metalness: 0.6, roughness: 0.3 });
    const flag = (x, y, z, s, ry) => {
      const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; scene.add(g);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06 * s, 0.09 * s, 9 * s, 8), poleMat); pole.position.y = 4.5 * s; pole.castShadow = true; g.add(pole);
      const cg = new THREE.PlaneGeometry(3 * s, 2 * s, 20, 8); cg.translate(1.5 * s, 7.9 * s, 0);
      const cloth = new THREE.Mesh(cg, mat); cloth.castShadow = true; g.add(cloth);
      const p = cg.attributes.position, base = Float32Array.from(p.array), ph = rnd() * 6;
      const wave = t => { for (let i = 0; i < p.count; i++) { const u = (base[i * 3] / (3 * s)); p.setZ(i, Math.sin(u * 5.5 - t * 4.2 + ph) * u * 0.32 * s + Math.sin(u * 11 - t * 6.3) * u * 0.06 * s); } p.needsUpdate = true; cg.computeVertexNormals(); };
      wave(0); anim.push(t => wave(t));
    };
    const [HA] = MAM, top = DAKAR.ground(HA.x, HA.z);
    [-1, 1].forEach(sx => flag(HA.x + sx * 33, top - 1, HA.z + 22, 2.2, -0.4));      // de part et d'autre de l'escalier du monument
    flag(DAKAR.goree.x - 40, WATER_Y + 5.2, DAKAR.goree.z - 4, 1.4, 1.2);              // sur le fort de Gorée
    flag(-2.5, 0.2, 19.2, 1.25, -0.6); flag(-9.5, 0.2, 19.2, 1.25, -0.6);           // à l'entrée de la jetée
  }

  /* Bateaux : yachts et vedettes qui longent la côte, avec leur sillage */
  {
    for (let i = 0; i < 8; i++) {
      const big = i % 3 === 0, L = big ? 16 : 7;
      const b = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(big ? 3.6 : 2, big ? 1.6 : 0.8, L), new THREE.MeshPhysicalMaterial({ color: '#f7f6f2', roughness: 0.2, clearcoat: 1 }));
      const hp = hull.geometry.attributes.position; for (let k = 0; k < hp.count; k++) if (hp.getZ(k) > 0) hp.setX(k, hp.getX(k) * 0.35);
      hull.geometry.computeVertexNormals(); hull.position.y = big ? 0.6 : 0.3; b.add(hull);
      const cabMat = new THREE.MeshPhysicalMaterial({ color: '#e9ecef', roughness: 0.15, metalness: 0.3, clearcoat: 1 });
      const cab = new THREE.Mesh(new THREE.BoxGeometry(big ? 2.8 : 1.4, big ? 1.4 : 0.7, L * 0.45), cabMat); cab.position.set(0, big ? 2 : 1, -L * 0.08); b.add(cab);
      if (big) { const cab2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, L * 0.3), cabMat); cab2.position.set(0, 3.1, -L * 0.1); b.add(cab2); }
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(big ? 6 : 3.5, 30), new THREE.MeshBasicMaterial({ map: SOFT, color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false }));
      wake.rotation.x = -Math.PI / 2; wake.position.set(0, 0.06, -L / 2 - 14); b.add(wake);
      add(b);
      const z = 60 + i * 26 + rnd() * 10, dir = i % 2 ? 1 : -1, v = big ? 4 : 9, x0 = -420 + rnd() * 840;
      b.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      anim.push(t => { let x = x0 + dir * v * t; x = ((x + 420) % 840 + 840) % 840 - 420; b.position.set(x, WATER_Y + Math.sin(t * 1.1 + i) * 0.08, z); });
    }
  }

  /* Dirigeable publicitaire : la disponibilité s'affiche au-dessus de la ville */
  const blimp = {};
  {
    blimp.tex = canvasTex(1024, 256, (x, w, h) => {
      const fr = lang() === 'fr';
      x.fillStyle = '#1c1922'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffa95c'; x.font = '800 92px Inter, sans-serif'; x.textAlign = 'center';
      x.fillText(fr ? 'DISPO EN CDI · 09/2027' : 'OPEN TO WORK · 09/2027', w / 2, 120);
      x.fillStyle = '#fff4e6'; x.font = '600 44px Inter, sans-serif'; x.fillText('Abdou Aziz Daback Ba · software engineer, AI', w / 2, 196);
    });
    const g = new THREE.Group();
    const envMat = new THREE.MeshPhysicalMaterial({ color: '#f3f1ec', roughness: 0.35, clearcoat: 0.6 });
    const env = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 18), envMat); env.scale.set(3.4, 1, 1); g.add(env);
    [[0, 1], [0, -1], [1, 0], [-1, 0]].forEach(([a, b]) => { const f = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.2, 2.6), envMat); f.position.set(-15, a * 2.2, b * 2.2); f.rotation.x = Math.atan2(b, a) - Math.PI / 2; g.add(f); });
    const gond = new THREE.Mesh(new THREE.BoxGeometry(4, 1.3, 1.6), lambert('#3a3640')); gond.position.y = -5.4; g.add(gond);
    const bm = new THREE.MeshStandardMaterial({ map: blimp.tex, emissive: '#ffffff', emissiveMap: blimp.tex, emissiveIntensity: 0.6 });
    glowing.push({ m: bm, day: 0.6, night: 2.2 });
    [1, -1].forEach(s => { const p = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.5), bm); p.position.set(0, 0, s * 5.02); if (s < 0) p.rotation.y = Math.PI; g.add(p); });
    g.traverse(m => { if (m.isMesh) m.castShadow = true; });
    scene.add(g);
    anim.push(t => { const a = t * 0.02; g.position.set(Math.cos(a) * 120 - 10, 95 + Math.sin(t * 0.3) * 1.5, Math.sin(a) * 80 - 50); g.rotation.y = Math.atan2(-Math.cos(a) * 80, -Math.sin(a) * 120); });
  }

  /* Mouettes */
  {
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -0.9, 0.15, 0, 0, 0, -0.2, 0, 0, 0.3, 0.9, 0.15, 0, 0, 0, -0.2], 3)); wg.computeVertexNormals();
    const n = 26, birds = new THREE.InstancedMesh(wg, new THREE.MeshStandardMaterial({ color: '#f4f2ee', side: THREE.DoubleSide }), n);
    const B = []; for (let i = 0; i < n; i++) B.push({ r: 20 + rnd() * 40, h: 16 + rnd() * 14, s: 0.15 + rnd() * 0.1, a: rnd() * 6, ph: rnd() * 6, cx: -10 + rnd() * 60, cz: 30 + rnd() * 20 });
    scene.add(birds);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V(1, 1, 1), eu = new THREE.Euler();
    anim.push(t => { B.forEach((b, i) => { const a = b.a + t * b.s; q.setFromEuler(eu.set(0, -a, Math.sin(t * 6 + b.ph) * 0.1)); sc.set(1, 1 + Math.sin(t * 8 + b.ph) * 0.8, 1); M.compose(V(b.cx + Math.cos(a) * b.r, b.h + Math.sin(t + b.ph) * 1.5, b.cz + Math.sin(a) * b.r * 0.6), q, sc); birds.setMatrixAt(i, M); }); birds.instanceMatrix.needsUpdate = true; });
  }

  // Vrais immeubles (Sketchfab, CC BY) posés sur les blocs ; la version dessinée reste affichée tant qu'ils ne sont pas tous chargés
  {
    const fallback = new THREE.Group();
    [['stucco', stuccoMat], ['glass', glassMat], ['trim', vmat], ['rail', railMat], ['metal', metalMat], ['lights', lightMat]].forEach(([k, m]) => {
      const me = REALB[k].mesh(m); me.castShadow = k !== 'lights'; me.receiveShadow = true; fallback.add(me);
    });
    scene.add(fallback);
    const TINT = ['#ffffff', '#fff3e4', '#ffeede', '#f4f1ec', '#ffe6d2', '#f7efe6'];
    const Q4 = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
    const put = {}; const at2 = (url, it) => (put[url] || (put[url] = [])).push(it);
    REAL.forEach(b => {
      const h = hsh(b.i, b.j);
      if (b.k === 'tower') {
        at2(h % 2 ? 'models/b_hirise.glb' : 'models/b_miami.glb', { x: b.cx, y: 0.16, z: b.cz, W: b.w - 0.6, D: b.d - 0.6, H: b.top, maxY: 1.7, ry: Q4[h % 4], tint: TINT[h % TINT.length] });
        return;
      }
      const L = b.lots, front = L.filter(l => l.b === 1);
      let rest = L;
      if (front.length === 2 && h % 3 !== 0) {
        const z = front[0].bz, D = Math.min(front[0].ld, front[1].ld) + 0.6;
        at2('models/b_medit.glb', { x: b.cx, y: 0.16, z, W: b.w - 1.2, D, H: Math.max(front[0].h, front[1].h), maxY: 1.4, ry: 0, tint: TINT[(h >> 3) % TINT.length] });
        rest = L.filter(l => l.b === 0);
      }
      rest.forEach(l => {
        const k = hsh(b.i, b.j, l.a * 2 + l.b + 1);
        at2(k % 3 === 0 ? 'models/b_eclectic.glb' : 'models/b_urban.glb', { x: l.bx, y: 0.16, z: l.bz, W: l.lw + 0.4, D: l.ld + 0.4, H: l.h, maxY: 1.3, ry: l.b ? 0 : Math.PI, tint: TINT[k % TINT.length] });
      });
    });
    const fit = (url, items) => glb(url).then(g => {
      g.scene.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(g.scene), sz = bb.getSize(V(0, 0, 0)), c = bb.getCenter(V(0, 0, 0));
      return instGLB(url, items.map(it => {
        const turn = Math.round(it.ry / (Math.PI / 2)) % 2 === 1, fx = turn ? sz.z : sz.x, fz = turn ? sz.x : sz.z;
        const s = Math.min(it.W / fx, it.D / fz), sy = THREE.MathUtils.clamp(it.H / (sz.y * s), 1, it.maxY);
        const cs = Math.cos(it.ry), sn = Math.sin(it.ry);
        return { x: it.x - (c.x * cs + c.z * sn) * s, y: it.y - bb.min.y * s * sy, z: it.z - (-c.x * sn + c.z * cs) * s, ry: it.ry, s, sy, tint: it.tint };
      }), { glow: true });
    });
    Promise.all(Object.keys(put).map(u => fit(u, put[u]))).then(() => { fallback.visible = false; }).catch(e => console.warn('immeubles', e));
  }

  // Maillages fusionnés de la ville
  const flatMesh = flat.mesh(groundMat); flatMesh.receiveShadow = true; scene.add(flatMesh);
  const stuccoMesh = stucco.mesh(stuccoMat); stuccoMesh.castShadow = stuccoMesh.receiveShadow = true; scene.add(stuccoMesh);
  const decoMesh = deco.mesh(decoMat); decoMesh.castShadow = decoMesh.receiveShadow = true; scene.add(decoMesh);
  const railMesh = rail.mesh(railMat); railMesh.receiveShadow = true; scene.add(railMesh);
  const glassMesh = glass.mesh(glassMat); glassMesh.castShadow = glassMesh.receiveShadow = true; scene.add(glassMesh);
  const trimMesh = trim.mesh(vmat); trimMesh.castShadow = trimMesh.receiveShadow = true; scene.add(trimMesh);
  const metalMesh = metal.mesh(metalMat); metalMesh.castShadow = true; metalMesh.receiveShadow = true; scene.add(metalMesh);
  scene.add(lights.mesh(lightMat), farS.mesh(stuccoMat), farG.mesh(glassMat));

  /* Balises : une colonne de lumière douce au-dessus de chaque lieu */
  const byId = {}, hits = [], beacons = [];
  const beaconGeo = new THREE.CylinderGeometry(1.4, 1.4, 70, 20, 1, true); beaconGeo.translate(0, 35, 0);
  PLACES.forEach(n => {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uC: { value: col(n.color) }, uA: { value: 0.22 }, uT: { value: 0 } },
      vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = position.y; vec4 w = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vY; varying vec3 vN, vV; uniform vec3 uC; uniform float uA, uT; void main(){ float e = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.5); float f = smoothstep(70.0, 6.0, vY) * smoothstep(0.0, 4.0, vY); float r = 0.75 + 0.25 * sin(vY * 0.35 - uT * 2.0); gl_FragColor = vec4(uC * (0.35 + e) * f * r * uA, 1.0); }'
    });
    const beacon = new THREE.Mesh(beaconGeo, mat);
    beacon.position.set(n.pos[0], n.lh + 2, n.pos[2]); beacon.renderOrder = 2; beacon.frustumCulled = false;
    scene.add(beacon); beacons.push(beacon);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(n.hr, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(n.pos[0], Math.min(n.lh * 0.45, 12), n.pos[2]); hit.userData.id = n.id; scene.add(hit); hits.push(hit);
    byId[n.id] = { ...n, beacon, hover: 0, hoverGoal: 0, label: null, world: V(...n.pos) };
  });

  /* Itinéraire (GPS) : du dernier lieu visité au suivant, par les rues */
  const routeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uC: { value: col('#ffad4d') } },
    vertexShader: 'attribute float aD; varying float vD; void main(){ vD = aD; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vD; uniform float uT; uniform vec3 uC; void main(){ float d = fract(vD * 0.22 - uT * 0.9); float a = mix(0.45, 1.0, smoothstep(0.35, 0.5, d) * smoothstep(0.85, 0.7, d)); gl_FragColor = vec4(uC * a * 1.8, 1.0); }'
  });
  const routeMesh = new THREE.Mesh(new THREE.BufferGeometry(), routeMat); routeMesh.renderOrder = 3; routeMesh.frustumCulled = false; scene.add(routeMesh);
  let routePts = [], lastPlace = 'me';
  function setRoute(pts) {
    routePts = pts;
    if (!pts.length) { routeMesh.visible = false; return; }
    const P = [], D = [], I = []; let dist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, nx = -dz / L * 0.7, nz = dx / L * 0.7;
      const ya = (a[2] != null ? a[2] : 0.34) + 0.03, yb = (b[2] != null ? b[2] : 0.34) + 0.03, o = P.length / 3;
      P.push(a[0] + nx - dx / L * 0.7, ya, a[1] + nz - dz / L * 0.7, a[0] - nx - dx / L * 0.7, ya, a[1] - nz - dz / L * 0.7, b[0] - nx, yb, b[1] - nz, b[0] + nx, yb, b[1] + nz);
      D.push(dist, dist, dist + L, dist + L); dist += L;
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(D, 1)); g.setIndex(I);
    routeMesh.geometry.dispose(); routeMesh.geometry = g; routeMesh.visible = true;
  }
  function routeFrom(a, b) {
    const A = byId[a], B = byId[b];
    if (!A || !B) return [];
    const up = [...A.tail.slice().reverse(), A.node];
    const [xa, za] = A.node, [xb, zb] = B.node;
    const grid = zb === RZ ? [[xa, zb]] : [[xb, za]];
    const pts = [...up, ...grid, B.node, ...B.tail].map(p => p.slice());
    return pts.filter((p, i) => i === 0 || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) > 0.01);
  }

  /* Étiquettes HTML */
  PLACES.forEach(n => {
    const el = document.createElement('div');
    el.className = 'label'; el.style.setProperty('--c', n.color); el.dataset.id = n.id;
    el.addEventListener('click', () => emit('world:pick', { id: n.id }));
    el.addEventListener('pointerenter', () => { byId[n.id].hoverGoal = 1; });
    el.addEventListener('pointerleave', () => { byId[n.id].hoverGoal = 0; });
    labelsEl.appendChild(el); byId[n.id].label = el;
  });

  /* Dakar : on peut y aller. Étiquettes cliquables, la caméra s'envole vers le monument ou vers Gorée */
  const SIGHTS = [
    { id: 'mamelles', at: V(MAM[0].x + 80, MAM[0].H * 0.6, MAM[0].z + 95), c: '#ff4f8b', ken: 'Dakar · the Mamelles', kfr: 'Dakar · les Mamelles', en: 'Renaissance Monument', fr: 'Monument de la Renaissance',
      view: { t: V(MAM[0].x, MAM[0].H + 42, MAM[0].z), r: 165, theta: -0.45, phi: 1.4 } },
    { id: 'goree', at: V(DAKAR.goree.x, 26, DAKAR.goree.z), c: '#2ec4c4', ken: 'Dakar · out at sea', kfr: 'Dakar · au large', en: 'Gorée Island', fr: 'Île de Gorée',
      view: { t: V(DAKAR.goree.x + 4, 4, DAKAR.goree.z), r: 105, theta: 2.6, phi: 1.22 } }
  ];
  SIGHTS.forEach(o => {
    const el = document.createElement('button');
    el.type = 'button'; el.className = 'label sight off'; el.style.setProperty('--c', o.c);
    el.innerHTML = '<small><span lang="en">' + o.ken + '</span><span lang="fr">' + o.kfr + '</span></small><b><span lang="en">' + o.en + '</span><span lang="fr">' + o.fr + '</span></b>';
    el.addEventListener('click', () => { if (focused === 'sight:' + o.id) window.World.home(); else flyTo(o); });
    labelsEl.appendChild(el); o.el = el;
  });
  function flyTo(o) {
    if (focused && !String(focused).startsWith('sight:')) emit('world:pick', { id: null });
    focused = 'sight:' + o.id; setRoute([]);
    goal.target.copy(o.view.t); goal.radius = o.view.r; goal.theta = o.view.theta; goal.phi = o.view.phi;
    PLACES.forEach(m => byId[m.id].label.classList.add('dim'));
    if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi, theta: goal.theta }); }
  }
  addEventListener('keydown', e => { if (e.key === 'Escape' && String(focused).startsWith('sight:')) window.World.home(); });

  /* Carton de titre, bandes cinéma, sélecteur d'heure */
  const card = document.createElement('div'); card.className = 'titlecard'; card.setAttribute('aria-hidden', 'true');
  card.innerHTML = '<b></b><span class="mono"></span>'; document.body.appendChild(card);
  ['lb-top', 'lb-bot'].forEach(c => { const d = document.createElement('div'); d.className = 'letterbox ' + c; d.setAttribute('aria-hidden', 'true'); document.body.appendChild(d); });
  let cardTimer = null;
  function showCard(id) {
    const n = byId[id]; if (!n) return;
    const fr = lang() === 'fr';
    card.querySelector('b').textContent = fr ? n.card.fr : n.card.en;
    card.querySelector('span').textContent = fr ? n.card.sfr : n.card.sen;
    card.style.setProperty('--c', n.color);
    card.classList.remove('on'); void card.offsetWidth; card.classList.add('on');
    clearTimeout(cardTimer); cardTimer = setTimeout(() => card.classList.remove('on'), 3200);
  }
  const todBtn = document.createElement('button'); todBtn.type = 'button'; todBtn.className = 'tod mono';
  document.body.appendChild(todBtn);
  function paintTod() {
    const i = Math.round(todGoal), d = TOD[i], fr = lang() === 'fr';
    todBtn.innerHTML = '<i class="tod-' + i + '"></i><b>' + d.clock + '</b><span>' + (fr ? d.fr : d.en) + '</span><kbd>N</kbd>';
    todBtn.title = fr ? "Changer l'heure (N)" : 'Change the time (N)';
    todBtn.setAttribute('aria-label', (fr ? 'Heure : ' : 'Time: ') + (fr ? d.fr : d.en));
    emit('world:time', { i });
  }
  function cycleTod() { todGoal = (Math.round(todGoal) + 1) % 3; paintTod(); }
  todBtn.addEventListener('click', cycleTod);
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || root.classList.contains('classic')) return;
    const a = document.activeElement; if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return;
    if (e.key === 'n' || e.key === 'N') cycleTod();
  });

  function paintLabels() {
    PLACES.forEach(n => { byId[n.id].label.innerHTML = '<small>' + (lang() === 'fr' ? n.kfr : n.ken) + '</small><b>' + (lang() === 'fr' ? n.fr : n.en) + '</b>'; });
    billboard.tex.redraw(); portSign.tex.redraw(); openSign.tex.redraw(); blimp.tex.redraw();
    paintTod();
  }
  paintLabels();
  new MutationObserver(paintLabels).observe(root, { attributes: true, attributeFilter: ['data-lang'] });

  /* Radar */
  const radar = document.createElement('canvas'); radar.className = 'radar'; radar.setAttribute('aria-label', 'Map'); document.body.appendChild(radar);
  const rctx = radar.getContext('2d');
  const MAP = document.createElement('canvas'), MS = 2, MW = 400;
  MAP.width = MAP.height = MW * MS;
  {
    const x = MAP.getContext('2d'); x.scale(MS, MS); x.translate(MW / 2, MW / 2);
    x.fillStyle = '#3f7f99'; x.fillRect(-MW / 2, -MW / 2, MW, MW);
    x.fillStyle = '#e8d3a8'; x.fillRect(-MW / 2, -MW / 2, MW, SHORE + MW / 2);
    x.fillStyle = '#cfc2b2'; x.fillRect(-MW / 2, -MW / 2, MW, 13 + MW / 2);
    x.fillStyle = '#efe6d8';
    for (let i = 0; i < GX.length - 1; i++) for (let j = 0; j < GZ.length - 1; j++) x.fillRect(GX[i] + 2.5, GZ[j + 1] + 2.5, 13, GZ[j] - GZ[j + 1] - 5);
    x.fillStyle = '#8c8790'; GZ.forEach(z => x.fillRect(xMin - 2, z - (z === BLVD ? 4.5 : 2.5), xMax - xMin + 4, z === BLVD ? 9 : 5)); GX.forEach(gx => x.fillRect(gx - 2.5, zMin - 2, 5, BLVD - zMin + 2));
    x.fillStyle = '#e4dccd'; x.fillRect(-MW / 2, 16.6, MW, 3.2);
    x.fillStyle = '#bdb4aa'; x.fillRect(-50, 13, 26, 14);
    x.fillStyle = '#a57c5a'; x.fillRect(-8, 20, 4, 29);
    x.fillStyle = '#d9ccbb'; x.fillRect(8, 14, 26, 10);
    x.fillStyle = '#9a928a'; x.fillRect(-52, 27, 2.5, 26);
    x.strokeStyle = '#8c8790'; x.lineWidth = 9; x.beginPath(); for (let i = 0; i <= 60; i++) { const p = bridgeCurve.getPointAt(i / 60); i ? x.lineTo(p.x, p.z) : x.moveTo(p.x, p.z); } x.stroke();
  }
  const RSIZE = () => (mobile() ? 104 : 168);
  let markers = [];
  function sizeRadar() { const s = RSIZE(), d = Math.min(devicePixelRatio || 1, 2); radar.width = radar.height = s * d; radar.style.width = radar.style.height = s + 'px'; rctx.setTransform(d, 0, 0, d, 0, 0); }
  sizeRadar();
  function drawRadar(heading, tx, tz) {
    const Sz = RSIZE(), R = Sz / 2, k = R / (mobile() ? 55 : 62);
    rctx.clearRect(0, 0, Sz, Sz);
    rctx.save();
    rctx.beginPath(); rctx.arc(R, R, R - 1, 0, Math.PI * 2); rctx.clip();
    rctx.translate(R, R); rctx.rotate(heading); rctx.scale(k, k); rctx.translate(-tx, -tz);
    rctx.drawImage(MAP, -MW / 2, -MW / 2, MW, MW);
    if (S.night > 0.3) { rctx.fillStyle = 'rgba(10,12,30,' + ((S.night - 0.3) * 0.5) + ')'; rctx.fillRect(-MW / 2, -MW / 2, MW, MW); }
    if (routePts.length > 1) {
      rctx.strokeStyle = '#ff9f3c'; rctx.lineWidth = 3.4 / k; rctx.lineJoin = 'round'; rctx.lineCap = 'round';
      rctx.beginPath(); routePts.forEach((p, i) => (i ? rctx.lineTo(p[0], p[1]) : rctx.moveTo(p[0], p[1]))); rctx.stroke();
    }
    rctx.restore();
    const c = Math.cos(heading), s = Math.sin(heading);
    const toScreen = (wx, wz) => { const dx = (wx - tx) * k, dz = (wz - tz) * k; return [dx * c - dz * s, dx * s + dz * c]; };
    markers = [];
    PLACES.forEach((n, i) => {
      let [px, py] = toScreen(n.pos[0], n.pos[2]);
      const d = Math.hypot(px, py), lim = R - 11; if (d > lim) { px *= lim / d; py *= lim / d; }
      const on = focused === n.id;
      rctx.beginPath(); rctx.arc(R + px, R + py, on ? 9 : 7.5, 0, Math.PI * 2);
      rctx.fillStyle = n.color; rctx.fill(); rctx.lineWidth = 2; rctx.strokeStyle = on ? '#ffffff' : 'rgba(255,255,255,.85)'; rctx.stroke();
      rctx.fillStyle = '#ffffff'; rctx.font = '700 9px "JetBrains Mono", monospace'; rctx.textAlign = 'center'; rctx.textBaseline = 'middle';
      rctx.fillText(String(i + 1), R + px, R + py + 0.5);
      markers.push({ id: n.id, x: R + px, y: R + py });
    });
    const nx = s, ny = -c;
    rctx.fillStyle = '#1c1922'; rctx.beginPath(); rctx.arc(R + nx * (R - 9), R + ny * (R - 9), 7, 0, 7); rctx.fill();
    rctx.fillStyle = '#ffffff'; rctx.font = '700 8.5px "JetBrains Mono", monospace'; rctx.fillText('N', R + nx * (R - 9), R + ny * (R - 9) + 0.5);
    rctx.save(); rctx.translate(R, R);
    rctx.fillStyle = '#ffffff'; rctx.strokeStyle = '#1c1922'; rctx.lineWidth = 1.5;
    rctx.beginPath(); rctx.moveTo(0, -7); rctx.lineTo(5.5, 6); rctx.lineTo(0, 3); rctx.lineTo(-5.5, 6); rctx.closePath(); rctx.fill(); rctx.stroke();
    rctx.restore();
    rctx.beginPath(); rctx.arc(R, R, R - 1.5, 0, Math.PI * 2); rctx.lineWidth = 3; rctx.strokeStyle = 'rgba(28,25,34,.85)'; rctx.stroke();
  }
  radar.addEventListener('click', e => {
    const r = radar.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let best = null, bd = 14; markers.forEach(m => { const d = Math.hypot(m.x - x, m.y - y); if (d < bd) { bd = d; best = m.id; } });
    if (best) emit('world:pick', { id: best });
  });

  /* Rendu : scène (MSAA + profondeur) → atmosphère (brume de hauteur, rayons) → halo → ACES → étalonnage */
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaa ? 4 : 0 });
  sceneRT.depthTexture = new THREE.DepthTexture(1, 1);
  const composer = new EffectComposer(renderer);
  const atmo = new ShaderPass(new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneRT.texture }, tDepth: { value: sceneRT.depthTexture }, uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() },
      uCam: { value: V(0, 0, 0) }, uSun: { value: S.sunDir }, uFogA: { value: S.fogA }, uFogS: { value: S.fogS }, uHor: { value: S.hor }, uGlow: { value: S.glow }, uFogD: { value: 0.002 },
      uSunUV: { value: new THREE.Vector2() }, uRays: { value: 0 }, uFocal: { value: 1 }, uAspect: { value: 1 }, uAO: { value: Q === 'low' ? 0 : 0.8 }
    },
    // Variantes compilées plutôt que des if : sous Windows, WebGL passe par Direct3D, qui exécute
    // les deux côtés d'un if contenant dFdx ou des lectures de texture en boucle.
    defines: { AO: Q === 'low' ? 0 : 1, RAYS: Q === 'low' ? 0 : 1, STEPS: Q === 'high' ? 48 : 24 },
    vertexShader: FS_VERT,
    fragmentShader: `
      varying vec2 vUv;
      uniform sampler2D tScene, tDepth; uniform mat4 uProjInv, uViewInv; uniform vec3 uCam, uSun, uFogA, uFogS, uHor, uGlow; uniform float uFogD, uRays, uFocal, uAspect, uAO; uniform vec2 uSunUV;
      vec3 vpos(vec2 uv){ float d = textureLod(tDepth, uv, 0.0).x; vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
      void main(){
        vec3 c = texture2D(tScene, vUv).rgb;
        float d = texture2D(tDepth, vUv).x;
        if (d < 1.0) {
          vec4 vp = uProjInv * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vp /= vp.w;
          // Occlusion ambiante (échantillons en spirale dans le tampon de profondeur)
          #if AO == 1
          {
            vec3 P = vp.xyz, Cr = cross(dFdx(P), dFdy(P)); float Cl = length(Cr); vec3 Nn = Cl > 1e-12 ? Cr / Cl : vec3(0.0, 0.0, 1.0);
            if (dot(Nn, P) > 0.0) Nn = -Nn;
            float rad = 2.4, sr = min(rad * uFocal / max(-P.z, 1.0) * 0.5, 0.09);
            float ang = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831, occ = 0.0;
            for (int i = 0; i < 12; i++) {
              float fi = (float(i) + 0.5) / 12.0, a = ang + float(i) * 2.39996;
              vec3 Dv = vpos(vUv + vec2(cos(a) / uAspect, sin(a)) * sr * fi) - P;
              float l = length(Dv);
              occ += max(dot(Dv, Nn) / (l + 0.01) - 0.12, 0.0) * smoothstep(rad * 2.2, rad * 0.5, l);
            }
            c *= mix(1.0, clamp(1.0 - occ / 12.0 * 1.7, 0.0, 1.0), uAO);
          }
          #endif
          vec3 wp = (uViewInv * vp).xyz;
          float dist = length(vp.xyz);
          vec3 dir = (wp - uCam) / max(dist, 1e-3);
          float k = 1.0 / 55.0, h0 = max(uCam.y, 0.0), h1 = max(wp.y, 0.0), dh = h1 - h0;
          float integ = abs(dh) > 0.05 ? (exp(-k * h0) - exp(-k * h1)) / (k * dh) : exp(-k * h0);
          float f = clamp(1.0 - exp(-uFogD * dist * integ), 0.0, 1.0);
          float az = max(dot(normalize(dir.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.0);
          vec3 fc = mix(uFogA, uFogS, pow(az, 7.0));
          fc = mix(fc, uHor + uGlow * pow(az, 6.0) * 0.85, f * f);
          c = mix(c, fc, f);
        }
        #if RAYS == 1
        if (uRays > 0.0) {
          vec2 delta = (vUv - uSunUV) / float(STEPS) * 0.85; vec2 uv = vUv; float decay = 1.0; vec3 acc = vec3(0.0);
          for (int i = 0; i < STEPS; i++) {
            uv -= delta;
            float sky = step(1.0, textureLod(tDepth, uv, 0.0).x);
            acc += max(textureLod(tScene, uv, 0.0).rgb - 0.9, 0.0) * sky * decay; decay *= 0.96;
          }
          c += acc / float(STEPS) * uRays * 1.6 * (uGlow + 0.4);
        }
        #endif
        // Un seul pixel NaN suffit : le bloom l'étale en grands blocs noirs. On le neutralise ici.
        float sum = c.r + c.g + c.b;
        if (!(sum >= 0.0 && sum < 1e4) || any(isnan(c)) || any(isinf(c))) c = vec3(0.0);
        gl_FragColor = vec4(min(c, vec3(64.0)), 1.0);
      }`
  }), 'tNone');
  composer.addPass(atmo);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.6, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new ShaderPass(new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uNight: { value: 0 } },
    vertexShader: FS_VERT,
    fragmentShader: `
      varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTime, uNight;
      void main(){
        vec2 c = vUv - 0.5; float r2 = dot(c, c);
        float ca = 0.009 * r2;
        vec3 col = vec3(texture2D(tDiffuse, vUv + c * ca).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - c * ca).b);
        float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
        col = mix(col, col * vec3(0.92, 1.0, 1.08), (1.0 - smoothstep(0.0, 0.55, l)) * 0.4);
        col = mix(col, col * vec3(1.06, 1.0, 0.92), smoothstep(0.45, 1.0, l) * 0.35 * (1.0 - uNight * 0.6));
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.2);
        col = mix(vec3(l), col, 1.1);
        col *= 1.0 - r2 * 0.7;
        float n = fract(sin(dot(vUv * vec2(1280.0, 720.0) + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.024;
        gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
      }`
  }));
  composer.addPass(grade);

  /* Reflet de la mer : caméra miroir avec plan de coupe oblique (même principe que Reflector de three.js) */
  const mirrorCam = new THREE.PerspectiveCamera();
  const rN = V(0, 1, 0), rP = V(0, WATER_Y, 0), view = V(0, 0, 0), target = V(0, 0, 0), lookAt = V(0, 0, 0), rot = new THREE.Matrix4(), plane = new THREE.Plane(), clip = new THREE.Vector4(), qv = new THREE.Vector4(), camPos = V(0, 0, 0);
  function renderReflection() {
    camPos.setFromMatrixPosition(camera.matrixWorld);
    view.subVectors(rP, camPos); if (view.dot(rN) > 0) return false;
    view.reflect(rN).negate().add(rP);
    rot.extractRotation(camera.matrixWorld);
    lookAt.set(0, 0, -1).applyMatrix4(rot).add(camPos);
    target.subVectors(rP, lookAt).reflect(rN).negate().add(rP);
    mirrorCam.position.copy(view); mirrorCam.up.set(0, 1, 0).applyMatrix4(rot).reflect(rN); mirrorCam.lookAt(target);
    mirrorCam.far = camera.far; mirrorCam.updateMatrixWorld(); mirrorCam.projectionMatrix.copy(camera.projectionMatrix);
    texMat.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    texMat.multiply(mirrorCam.projectionMatrix); texMat.multiply(mirrorCam.matrixWorldInverse); texMat.multiply(water.matrixWorld);
    plane.setFromNormalAndCoplanarPoint(rN, rP); plane.applyMatrix4(mirrorCam.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const pm = mirrorCam.projectionMatrix.elements;
    qv.x = (Math.sign(clip.x) + pm[8]) / pm[0]; qv.y = (Math.sign(clip.y) + pm[9]) / pm[5]; qv.z = -1; qv.w = (1 + pm[10]) / pm[14];
    clip.multiplyScalar(2 / clip.dot(qv));
    pm[2] = clip.x; pm[6] = clip.y; pm[10] = clip.z + 1 - 0.003; pm[14] = clip.w;
    mirrorCam.projectionMatrixInverse.copy(mirrorCam.projectionMatrix).invert();
    water.visible = false; routeMesh.visible = false; beacons.forEach(b => { b.visible = false; });
    renderer.setRenderTarget(reflRT); renderer.clear(); renderer.render(scene, mirrorCam);
    water.visible = true; routeMesh.visible = routePts.length > 0; beacons.forEach(b => { b.visible = true; });
    return true;
  }

  /* Caméra : orbite amortie autour d'une cible */
  const cur = { target: V(0, 12, -20), theta: -0.3, phi: 1.47, radius: 240 };
  const goal = { target: V(0, 12, -20), theta: -0.3, phi: 1.47, radius: 240 };
  let focused = null, started = false, lastInput = performance.now();
  const offset = { x: 0, y: 0, gx: 0, gy: 0 };
  function homeRadius() { const a = innerWidth / innerHeight; return a < 1.2 ? 165 / Math.max(a, 0.5) * 0.78 : 165; }
  const HOME = { target: V(-6, 24, -22), theta: 0.3, phi: 1.43 };

  function resize() {
    const w = innerWidth, h = innerHeight, pr = PR();
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    composer.setPixelRatio(pr); composer.setSize(w, h);
    sceneRT.setSize(Math.round(w * pr), Math.round(h * pr));
    const rs = Q === 'high' ? 0.5 : 0.35; reflRT.setSize(Math.round(w * pr * rs), Math.round(h * pr * rs));
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!focused && started) goal.radius = homeRadius();
    sizeRadar();
  }
  resize();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 100); });

  /* Entrées : glisser, molette, pincer, survol, clic */
  const pointers = new Map(); let down = null, pinch = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pickAt(e) {
    ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(hits, false)[0];
    return h ? h.object.userData.id : null;
  }
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    down = { x: e.clientX, y: e.clientY, moved: 0 }; lastInput = performance.now();
    if (pointers.size === 2) { const [p, q] = [...pointers.values()]; pinch = Math.hypot(p.x - q.x, p.y - q.y); }
  });
  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId);
    if (p) {
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (down) down.moved += Math.abs(dx) + Math.abs(dy);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch) goal.radius = THREE.MathUtils.clamp(goal.radius * pinch / d, 12, 260); pinch = d;
      } else if (down && down.moved > 4) {
        canvas.classList.add('drag');
        goal.theta -= dx * 0.005; goal.phi = THREE.MathUtils.clamp(goal.phi - dy * 0.004, 0.35, 1.45);
      }
      lastInput = performance.now();
      return;
    }
    if (e.pointerType === 'mouse') {
      const id = pickAt(e);
      PLACES.forEach(n => { byId[n.id].hoverGoal = n.id === id ? 1 : 0; });
      canvas.classList.toggle('hot', !!id);
    }
  });
  const end = e => {
    pointers.delete(e.pointerId); canvas.classList.remove('drag');
    if (down && down.moved < 6 && pointers.size === 0) {
      const id = pickAt(e);
      if (id) emit('world:pick', { id }); else if (String(focused).startsWith('sight:')) window.World.home(); else if (focused) emit('world:pick', { id: null });
    }
    if (pointers.size === 0) down = null;
    pinch = 0;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    goal.radius = THREE.MathUtils.clamp(goal.radius * (1 + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0012), 12, 260);
    lastInput = performance.now();
  }, { passive: false });

  /* API pour main.js */
  if (/[?&]debug(=|&|$)/.test(location.search)) window.__w = { renderer, composer, atmo, bloom, grade, scene, sun, camera, get Q() { return Q; }, set refl(v) { reflOn = v; }, get scale() { return scale; }, set scale(v) { scale = v; resize(); }, GPU };
  window.World = {
    visit(id) { const o = SIGHTS.find(q => q.id === id); if (o) { if (!started) this.start(); flyTo(o); } },
    start() {
      if (started) return; started = true;
      goal.target.copy(HOME.target); goal.radius = homeRadius(); goal.phi = HOME.phi; goal.theta = HOME.theta;
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi, theta: goal.theta }); }
    },
    focus(id, o) {
      o = o || {};
      const n = byId[id]; if (!n) return;
      if (focused !== id) {
        showCard(id);
        // un lieu de Dakar (« sight:… ») n'a pas de trajet dans la grille : on part du dernier lieu de la ville
        const from = byId[focused] ? focused : lastPlace;
        setRoute(from && from !== id ? routeFrom(from, id) : []);
        lastPlace = id;
      }
      focused = id;
      goal.target.set(n.pos[0], n.view.y, n.pos[2]);
      goal.radius = n.view.r * (o.zoom || 1) * (mobile() ? 1.25 : 1);
      goal.theta = n.view.theta + (o.turn || 0);
      goal.phi = THREE.MathUtils.clamp(n.view.phi + (o.phi ? o.phi - 1.12 : 0), 0.4, 1.42);
      PLACES.forEach(m => byId[m.id].label.classList.toggle('dim', m.id !== id));
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi, theta: goal.theta }); }
    },
    home() {
      focused = null; setRoute([]);
      goal.target.copy(HOME.target); goal.radius = homeRadius(); goal.phi = HOME.phi;
      PLACES.forEach(o => byId[o.id].label.classList.remove('dim'));
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi }); }
    },
    setOffset(x, y) { offset.gx = x; offset.gy = y; if (reduce) { offset.x = x; offset.y = y; } },
    setTime(i) { todGoal = THREE.MathUtils.clamp(Math.round(i), 0, 2); paintTod(); }
  };

  /* Boucle */
  const clock = new THREE.Clock(), proj = new THREE.Vector3(), sunW = V(0, 0, 0), fwd = V(0, 0, 0), lightDir = V(0, 0, 0);
  let running = false, perf = { n: 0, t: 0, skip: 60 }, reflOn = Q === 'high', frameN = 0;
  function applyLook() {
    applyTod(tod);
    sun.color.copy(S.sunC); sun.intensity = S.sunI;
    lightDir.set(S.sunDir.x, Math.max(S.sunDir.y, 0.16) + 0.14, S.sunDir.z).normalize();
    if (tod > 1.2) lightDir.lerp(MOON_DIR, THREE.MathUtils.clamp((tod - 1.2) / 0.8, 0, 1)).normalize();
    sun.position.copy(lightDir).multiplyScalar(260).add(sun.target.position);
    hemi.color.copy(S.hemiS); hemi.groundColor.copy(S.hemiG); hemi.intensity = S.hemiI;
    scene.environmentIntensity = S.env;
    renderer.toneMappingExposure = S.exp;
    stuccoMat.emissiveIntensity = S.win; decoMat.emissiveIntensity = S.win; glassMat.emissiveIntensity = S.win * 0.8;
    lightMat.color.setScalar(S.lights);
    glowing.forEach(g => { g.m.emissiveIntensity = g.day + (g.night - g.day) * S.night; });
    nightAnim.forEach(f => f());
    skyU.uStars.value = S.stars;
    waterU.uSunVis.value = THREE.MathUtils.smoothstep(S.sunDir.y, -0.04, 0.02); waterU.uNight.value = S.night;
    atmo.uniforms.uFogD.value = S.fogD;
    grade.uniforms.uNight.value = S.night;
  }
  applyLook(); updateEnv();
  let animPosed = 0;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    const beat = window.Music && Music.level ? Music.level() : 0;   // les colonnes de lumière battent sur les basses
    const k = reduce ? 1 : 1 - Math.pow(0.004, dt);
    if (Math.abs(todGoal - tod) > 1e-3) {
      tod += Math.sign(todGoal - tod) * Math.min(Math.abs(todGoal - tod), (reduce ? 10 : 0.6) * dt);
      applyLook();
      if (Math.abs(tod - envAt) > 0.15 || Math.abs(todGoal - tod) <= 1e-3) updateEnv();
    }
    if (started && !focused && !reduce && performance.now() - lastInput > 6000) goal.theta += dt * 0.02;
    cur.target.lerp(goal.target, k);
    let dTheta = goal.theta - cur.theta; dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    cur.theta += dTheta * k; cur.phi += (goal.phi - cur.phi) * k; cur.radius += (goal.radius - cur.radius) * (started ? k : k * 0.5);
    camera.position.set(
      cur.target.x + cur.radius * Math.sin(cur.phi) * Math.sin(cur.theta),
      cur.target.y + cur.radius * Math.cos(cur.phi),
      cur.target.z + cur.radius * Math.sin(cur.phi) * Math.cos(cur.theta));
    if (camera.position.y < 2) camera.position.y = 2;
    { const gy = DAKAR.ground(camera.position.x, camera.position.z) + 6; if (camera.position.y < gy) camera.position.y = gy; }
    camera.lookAt(cur.target);
    offset.x += (offset.gx - offset.x) * k; offset.y += (offset.gy - offset.y) * k;
    if (Math.abs(offset.x) > 0.5 || Math.abs(offset.y) > 0.5) camera.setViewOffset(innerWidth, innerHeight, offset.x, offset.y, innerWidth, innerHeight);
    else camera.clearViewOffset();
    camera.updateMatrixWorld();
    card.style.left = (innerWidth / 2 - offset.x) + 'px';

    skyU.uTime.value = t;
    waterU.uTime.value = reduce ? 0 : t; waterU.uCam.value.copy(camera.position);
    routeMat.uniforms.uT.value = reduce ? 0 : t;
    sky.position.copy(camera.position);
    // mouvement réduit : chaque objet animé est posé une fois à sa place (sinon il reste à l'origine, dans la tour de la Place)
    if (!reduce) anim.forEach(f => f(t, dt));
    else if (animPosed < anim.length) { const n = anim.length; for (; animPosed < n; animPosed++) anim[animPosed](0, 0); }

    PLACES.forEach(n => {
      const o = byId[n.id];
      o.hover += (o.hoverGoal - o.hover) * Math.min(1, dt * 10);
      const lit = o.hover + (focused === n.id ? 0.8 : 0);
      o.beacon.material.uniforms.uA.value = ((focused && focused !== n.id ? 0.08 : 0.2) + lit * 0.3) * (1 + S.night * 0.6) * (1 + beat * (focused === n.id || !focused ? 0.9 : 0.3));
      o.beacon.material.uniforms.uT.value = reduce ? 0 : t;
      proj.copy(o.world).setY(n.lh).project(camera);
      const vis = proj.z < 1 && Math.abs(proj.x) < 1.15 && Math.abs(proj.y) < 1.15;
      o.label.classList.toggle('off', !vis || !started || String(focused).startsWith('sight:'));
      o.label.classList.toggle('hot', o.hover > 0.5 || focused === n.id);
      if (vis) o.label.style.transform = 'translate(' + ((proj.x + 1) / 2 * innerWidth).toFixed(1) + 'px,' + ((1 - proj.y) / 2 * innerHeight).toFixed(1) + 'px) translate(-50%,-100%)';
    });
    SIGHTS.forEach(o => {
      proj.copy(o.at).project(camera);
      const vis = started && proj.z < 1 && Math.abs(proj.x) < 1.05 && Math.abs(proj.y) < 1.05;
      o.el.classList.toggle('off', !vis); o.el.classList.toggle('hot', focused === 'sight:' + o.id);
      const sx = THREE.MathUtils.clamp((proj.x + 1) / 2 * innerWidth, 130, innerWidth - 130), sy = THREE.MathUtils.clamp((1 - proj.y) / 2 * innerHeight, 150, innerHeight - 80);
      if (vis) o.el.style.transform = 'translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px) translate(-50%,-100%)';
    });
    drawRadar(cur.theta, cur.target.x, cur.target.z);

    // Rendu : ombres un cadre sur deux, reflet de la mer, scène, puis post-traitement
    if (frameN++ % (Q === 'high' ? 2 : 3) === 0) renderer.shadowMap.needsUpdate = true;
    waterU.uHasRefl.value = reflOn && renderReflection() ? 1 : 0;
    renderer.setRenderTarget(sceneRT); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null);
    atmo.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse); atmo.uniforms.uFocal.value = camera.projectionMatrix.elements[5]; atmo.uniforms.uAspect.value = camera.aspect; atmo.uniforms.uViewInv.value.copy(camera.matrixWorld); atmo.uniforms.uCam.value.copy(camera.position);
    sunW.copy(camera.position).addScaledVector(S.sunDir, 1000).project(camera);
    camera.getWorldDirection(fwd);
    const facing = fwd.dot(S.sunDir), edge = Math.max(Math.abs(sunW.x), Math.abs(sunW.y));
    atmo.uniforms.uSunUV.value.set((sunW.x + 1) / 2, (sunW.y + 1) / 2);
    atmo.uniforms.uRays.value = Q === 'low' || facing <= 0 ? 0 : S.rays * THREE.MathUtils.smoothstep(facing, 0, 0.4) * (1 - THREE.MathUtils.smoothstep(edge, 1.1, 1.8));
    grade.uniforms.uTime.value = t;
    composer.render(dt);

    // Qualité adaptative : si la machine peine, on allège
    const nowT = performance.now(), raw = (nowT - (perf.last || nowT)) / 1000; perf.last = nowT;
    if (started && !QP && scale > 0.6 && raw > 0 && raw < 0.5 && perf.skip-- <= 0) {
      perf.n++; perf.t += raw;
      if (perf.n === PERFN) {
        const ft = perf.t / PERFN;
        if (Q !== 'low' && ft > 1 / 34) { setQ(Q === 'high' && ft < 1 / 22 ? 'mid' : 'low'); perf.skip = 30; }
        else if (Q === 'low' && ft > 1 / 28) { scale = Math.max(0.6, scale - 0.2); resize(); perf.skip = 10; }
        perf.n = 0; perf.t = 0;
      }
    }
  }
  function setQ(q) {
    Q = q; reflOn = false;
    Object.assign(atmo.material.defines, { AO: q === 'low' ? 0 : 1, RAYS: q === 'low' ? 0 : 1, STEPS: 24 }); atmo.material.needsUpdate = true;
    if (q === 'low') { sceneRT.samples = 0; sceneRT.dispose(); atmo.uniforms.uAO.value = 0; }
    resize();
  }
  function loop() {
    if (running) return; running = true;
    const tick = () => {
      if (document.hidden || root.classList.contains('classic')) { running = false; return; }
      frame();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', loop);
  new MutationObserver(loop).observe(root, { attributes: true, attributeFilter: ['class'] });
  loop();
  root.classList.add('webgl');
  requestAnimationFrame(() => emit('world:ready'));
}
