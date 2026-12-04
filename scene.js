// Un seul nuage de points qui raconte l'histoire au fil du défilement :
// portrait → globe (Dakar → Rennes) → graphe d'infrastructure → couches d'architecture
// → « 1ST · 3RD » → barres de progression → anneau.
// Chaque <section data-shape="..."> de la page désigne la forme à afficher.
import * as THREE from 'three';

const root = document.documentElement;
const canvas = document.getElementById('scene');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function hasGL() { try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; } }
if (!hasGL() || !canvas) root.classList.add('no-gl');
else (document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1200))]) : Promise.resolve())
  .then(() => { try { start(); } catch (e) { console.error(e); root.classList.add('no-gl'); } });

/* ───────── Outils ───────── */
const small = () => innerWidth < 860;
const N = (innerWidth < 860 ? 9000 : 16000);
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const gauss = () => { let u = 0, v = 0; while (!u) u = rnd(); while (!v) v = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const AMBER = [1.0, 0.66, 0.36], WHITE = [0.93, 0.92, 0.9], DIM = [0.42, 0.42, 0.46];

function shape() { return { pos: new Float32Array(N * 3), col: new Float32Array(N * 3) }; }
function put(s, i, x, y, z, c, k = 1) {
  s.pos[i * 3] = x; s.pos[i * 3 + 1] = y; s.pos[i * 3 + 2] = z;
  s.col[i * 3] = c[0] * k; s.col[i * 3 + 1] = c[1] * k; s.col[i * 3 + 2] = c[2] * k;
}
function mixc(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
// Rotation d'une forme entière (pour l'orienter une fois pour toutes)
function rotate(s, rx, ry) {
  const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
  for (let i = 0; i < N; i++) {
    let x = s.pos[i * 3], y = s.pos[i * 3 + 1], z = s.pos[i * 3 + 2];
    let y1 = y * cx - z * sx, z1 = y * sx + z * cx;
    let x2 = x * cy + z1 * sy, z2 = -x * sy + z1 * cy;
    s.pos[i * 3] = x2; s.pos[i * 3 + 1] = y1; s.pos[i * 3 + 2] = z2;
  }
  return s;
}
// Points tirés dans les pixels pleins d'un canevas
function sampleCanvas(cv, weightFn) {
  const { width: w, height: h } = cv, d = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const cdf = new Float32Array(w * h); let acc = 0;
  for (let i = 0; i < w * h; i++) { acc += weightFn(d, i * 4, i % w, (i / w) | 0); cdf[i] = acc; }
  return { pick() { const r = rnd() * acc; let lo = 0, hi = cdf.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] < r) lo = m + 1; else hi = m; } return { x: lo % w, y: (lo / w) | 0, d, i: lo * 4 }; }, w, h };
}

/* ───────── Formes ───────── */
// 1. Portrait : la vraie photo, détourée, et une trame de points à sa place exacte
const CROP = { x: 60, y: 20, s: 600 }, PW = 4.6;
function sstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
// Masque du sujet : tout ce qui est nettement plus sombre que le mur et le bois clair,
// relié au centre de l'image, trous bouchés, bords adoucis.
function subject(img) {
  const M = 256, cv = document.createElement('canvas'); cv.width = cv.height = M;
  const x = cv.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, CROP.x, CROP.y, CROP.s, CROP.s, 0, 0, M, M);
  const d = x.getImageData(0, 0, M, M).data, L = new Float32Array(M * M);
  for (let i = 0; i < M * M; i++) L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  const fill = (start, ok) => {
    const seen = new Uint8Array(M * M), q = [];
    start.forEach(i => { if (ok(i) && !seen[i]) { seen[i] = 1; q.push(i); } });
    while (q.length) {
      const i = q.pop(), px = i % M, py = (i / M) | 0;
      const nb = [px > 0 ? i - 1 : -1, px < M - 1 ? i + 1 : -1, py > 0 ? i - M : -1, py < M - 1 ? i + M : -1];
      for (const j of nb) if (j >= 0 && !seen[j] && ok(j)) { seen[j] = 1; q.push(j); }
    }
    return seen;
  };
  const dark = i => L[i] < 0.64;
  const body = fill([((M * 0.55) | 0) * M + (M >> 1)], dark);
  const border = [];
  for (let k = 0; k < M; k++) border.push(k, (M - 1) * M + k, k * M, k * M + M - 1);
  const bg = fill(border, i => !body[i]);
  let a = new Float32Array(M * M);
  for (let i = 0; i < M * M; i++) a[i] = bg[i] ? 0 : 1;
  // Flou en boîte, deux passes, pour un bord doux
  const blur = (src, r) => {
    const out = new Float32Array(M * M), tmp = new Float32Array(M * M);
    for (let y = 0; y < M; y++) for (let xx = 0; xx < M; xx++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const X = xx + k; if (X >= 0 && X < M) { s += src[y * M + X]; n++; } } tmp[y * M + xx] = s / n; }
    for (let y = 0; y < M; y++) for (let xx = 0; xx < M; xx++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const Y = y + k; if (Y >= 0 && Y < M) { s += tmp[Y * M + xx]; n++; } } out[y * M + xx] = s / n; }
    return out;
  };
  a = blur(blur(a, 1), 1);
  // Fondu vers le bas, pour ne pas couper les épaules net
  for (let y = 0; y < M; y++) { const f = sstep(1, 0.78, y / M); for (let xx = 0; xx < M; xx++) a[y * M + xx] *= f; }
  return { M, a, d, L };
}
function photoTexture(img, sub) {
  const { M, a } = sub, mc = document.createElement('canvas'); mc.width = mc.height = M;
  const mx = mc.getContext('2d'), id = mx.createImageData(M, M);
  for (let i = 0; i < M * M; i++) { id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = Math.round(a[i] * 255); }
  mx.putImageData(id, 0, 0);
  const S = 720, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d');
  x.drawImage(img, CROP.x, CROP.y, CROP.s, CROP.s, 0, 0, S, S);
  x.globalCompositeOperation = 'destination-in'; x.imageSmoothingEnabled = true;
  x.drawImage(mc, 0, 0, S, S);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
function portrait(sub) {
  const { M, a, d, L } = sub;
  let share = 0; for (let i = 0; i < M * M; i++) share += a[i] > 0.5 ? 1 : 0; share /= M * M;
  const G = Math.min(170, Math.round(Math.sqrt(N / Math.max(share, 0.1))));
  const cells = [];
  for (let gy = 0; gy < G; gy++) for (let gx = 0; gx < G; gx++) {
    const k = ((gy + 0.5) / G * M | 0) * M + ((gx + 0.5) / G * M | 0);
    if (a[k] > 0.45) cells.push(gx, gy, k);
  }
  const n = cells.length / 3, s = shape();
  for (let i = 0; i < N; i++) {
    const c = (i < n ? i : Math.floor(rnd() * n)) * 3, gx = cells[c], gy = cells[c + 1], k = cells[c + 2];
    const l = L[k], dup = i >= n;
    const X = ((gx + 0.5) / G - 0.5) * PW + (dup ? gauss() * 0.01 : 0), Y = (0.5 - (gy + 0.5) / G) * PW + (dup ? gauss() * 0.01 : 0);
    const g = 1.35, fl = 0.13;
    const col = [Math.min(1, d[k * 4] / 255 * g), Math.min(1, d[k * 4 + 1] / 255 * g), Math.min(1, d[k * 4 + 2] / 255 * g)];
    const lift = Math.max(0, fl - l * g);
    put(s, i, X, Y, (l - 0.4) * 0.22 + (dup ? 0.03 : 0), [col[0] + lift, col[1] + lift * 0.9, col[2] + lift * 0.8], a[k]);
  }
  return s;
}

// 2. Globe en points, avec l'Afrique, l'Europe et l'arc Dakar → Rennes
const LAND = [
  // Afrique
  [[-5.9, 35.8], [-1, 35.2], [10, 37], [11, 33.5], [15, 32.4], [19.5, 30.4], [22.5, 32.8], [25, 31.6], [32.3, 31.2], [34.2, 27.8], [35.5, 23.5], [37.4, 18.6], [39.4, 15.6], [43.3, 12.6], [51.2, 11.8], [49, 6.5], [45.5, 2], [41, -2], [39.5, -4.5], [40.5, -10.5], [40.7, -15], [35, -20], [32.9, -25.8], [32, -29], [25.6, -34], [20, -34.8], [18.4, -34], [16.4, -28.6], [14.2, -22], [11.8, -17], [13.6, -12], [12.3, -6], [9, -1], [9.5, 4.3], [6, 4.5], [2.5, 6.4], [-2, 5], [-7.5, 4.4], [-11, 6.5], [-13.7, 9.5], [-16.8, 12.5], [-17.5, 14.7], [-17, 21], [-14.5, 26], [-11, 28], [-9.7, 31], [-5.9, 35.8]],
  // Madagascar
  [[44, -25], [47, -25], [50.5, -15.5], [49.5, -12], [46, -16], [43.5, -22]],
  // Péninsule ibérique et France
  [[-9.3, 43], [-8.9, 37], [-5.6, 36], [-2, 36.8], [0, 38.8], [0.9, 41], [3.2, 42], [3.3, 43.3], [6, 43.1], [7.6, 43.8], [7.7, 46], [8, 47.6], [8.2, 49], [6.2, 49.5], [4.2, 50], [2.5, 51.1], [1.6, 50.9], [0.1, 49.4], [-1.9, 49.7], [-1.5, 48.6], [-4.7, 48.4], [-4.5, 47.8], [-2.2, 47.1], [-1.2, 46], [-1.4, 44.5], [-1.8, 43.4]],
  // Europe centrale, nordique et orientale
  [[4.2, 51.3], [7, 53.5], [8.6, 54.8], [8.2, 57], [10.5, 57.7], [10.8, 56], [12.5, 54.4], [18.5, 54.6], [21, 56.5], [24, 59.5], [28, 60.5], [23, 62.8], [25.3, 65.3], [21.5, 65.5], [17.5, 62.3], [18.8, 59.8], [16.5, 56.6], [13, 55.5], [12, 58], [10.5, 59.2], [8, 58], [5.5, 58.8], [5, 61.5], [8, 63.5], [14, 67.5], [18, 69.5], [25, 71], [31, 70.3], [40, 67], [60, 69], [60, 45], [48, 42], [41.5, 41.5], [36, 41.2], [29, 41.2], [26.2, 40.6], [24, 38], [22.2, 36.6], [21, 39.5], [19.5, 41.8], [15.6, 44.4], [13.6, 45.6], [12.3, 45.2], [14, 42.5], [16.2, 41.5], [18.5, 40.2], [16, 38], [15.6, 40], [13, 41.2], [10.5, 42.9], [8.7, 44.4], [7.6, 43.8], [8.2, 49], [6.2, 49.5], [4.2, 50]],
  // Grande-Bretagne et Irlande
  [[-5.7, 50], [1.4, 51.2], [1.7, 52.9], [0.2, 53.5], [-1.6, 55.6], [-2, 57.6], [-3.1, 58.6], [-5, 58.6], [-6.2, 56.7], [-5, 55], [-3, 54.5], [-4.5, 53.3], [-5.2, 51.7], [-3.4, 51.4]],
  [[-9.8, 51.5], [-6.3, 52.2], [-6, 54], [-7.3, 55.3], [-10, 54.3]],
  // Moyen-Orient et Asie (grossièrement)
  [[36, 41.2], [41.5, 41.5], [48, 42], [60, 45], [60, 69], [100, 76], [140, 72], [180, 68], [180, 62], [160, 60], [142, 53], [135, 43], [127, 39], [122, 30], [117, 23], [108, 21], [109, 12], [104, 10], [103, 1.5], [98, 8], [97.5, 16.5], [92, 22], [88, 22], [80, 15.5], [77.5, 8], [73, 20], [67, 24.8], [57, 25.5], [56, 22.5], [59.5, 22.4], [52, 16], [43.5, 12.6], [42.6, 16.5], [39, 22], [35, 28], [34.2, 31.2], [35.9, 35.8]],
  // Amériques (grossièrement)
  [[-80, 9], [-77, 7], [-73, 11.5], [-62, 10.7], [-52, 5], [-50, 0], [-35, -5.5], [-39, -15], [-41, -22.5], [-48.5, -27], [-58.5, -34.5], [-65, -41], [-68.5, -52], [-72.5, -50], [-74, -40], [-71.5, -30], [-70.3, -18], [-76, -14], [-81, -5], [-80, 0], [-78, 2]],
  [[-97, 16], [-88, 15.5], [-87.5, 21.5], [-90.5, 21], [-97.5, 22], [-97, 27.5], [-90, 29.5], [-83, 29], [-81, 25.5], [-80, 32], [-75.5, 35.5], [-70, 41.5], [-66, 44.5], [-60, 46], [-55.5, 52], [-64, 60], [-78, 62.5], [-95, 58.5], [-90, 64], [-110, 68], [-140, 69.5], [-166, 68], [-158, 58], [-140, 59.7], [-130, 54.5], [-124, 48], [-124.3, 40], [-118, 34], [-110, 23], [-105, 20], [-97, 16]],
  // Australie
  [[114, -22], [122, -18], [130, -12], [136.8, -12], [142.5, -10.7], [146, -19], [153.5, -28], [150, -37.5], [140, -38], [135, -34.5], [129, -31.5], [115, -34]],
  // Arabie (complète l'Asie au sud-ouest)
  [[35, 28], [39, 22], [42.6, 16.5], [43.5, 12.6], [52, 16], [59.5, 22.4], [56, 26], [51, 24.5], [48, 30], [44, 33], [38, 33], [34.5, 31]]
];
function inPoly(lon, lat, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const isLand = (lon, lat) => LAND.some(p => inPoly(lon, lat, p));
function ll(lat, lon, r) {
  const a = lat * Math.PI / 180, b = lon * Math.PI / 180;
  return [r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b)];
}
const CITIES = { dakar: [14.7, -17.45], rennes: [48.11, -1.68] };
function globe() {
  const s = shape(), R = 2.35;
  const nArc = Math.floor(N * 0.07), nCity = Math.floor(N * 0.025), nOcean = Math.floor(N * 0.12);
  let i = 0;
  // Arc : grand cercle soulevé
  const A = new THREE.Vector3(...ll(...CITIES.dakar, 1)), B = new THREE.Vector3(...ll(...CITIES.rennes, 1));
  const ang = A.angleTo(B), v = new THREE.Vector3();
  for (; i < nArc; i++) {
    const t = rnd();
    v.copy(A).multiplyScalar(Math.sin((1 - t) * ang) / Math.sin(ang)).addScaledVector(B, Math.sin(t * ang) / Math.sin(ang));
    v.normalize().multiplyScalar(R * (1 + Math.sin(Math.PI * t) * 0.32));
    put(s, i, v.x + gauss() * 0.012, v.y + gauss() * 0.012, v.z + gauss() * 0.012, AMBER, 0.75 + 0.35 * rnd());
  }
  // Les deux villes
  ['dakar', 'rennes'].forEach(c => {
    const [la, lo] = CITIES[c];
    for (let k = 0; k < nCity; k++, i++) {
      const p = ll(la + gauss() * 0.9, lo + gauss() * 0.9, R * (1.01 + Math.abs(gauss()) * 0.04));
      put(s, i, p[0], p[1], p[2], AMBER, 1.1);
    }
  });
  // Océans : quelques points très discrets
  for (let k = 0; k < nOcean; k++, i++) {
    const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    put(s, i, r * Math.cos(th) * R, z * R, r * Math.sin(th) * R, DIM, 0.35);
  }
  // Terres
  let guard = 0;
  while (i < N && guard++ < N * 40) {
    const z = rnd() * 2 - 1, lon = rnd() * 360 - 180, lat = Math.asin(z) * 180 / Math.PI;
    if (!isLand(lon, lat)) continue;
    const p = ll(lat, lon, R);
    const near = Math.max(0, 1 - Math.min(Math.hypot(lat - 30, lon + 8), 60) / 60);
    put(s, i++, p[0], p[1], p[2], mixc(WHITE, AMBER, near * 0.12), 0.55 + near * 0.45);
  }
  for (; i < N; i++) put(s, i, 0, 0, 0, DIM, 0);
  // Afrique de l'Ouest et Europe face à la caméra
  return rotate(rotate(s, 0, -6 * Math.PI / 180), 0.55, 0);
}

// 3. Graphe d'infrastructure : la CMDB
const GN = {
  svc: [0, 1.75, 0], lb: [-1.35, 0.85, 0.6], dns: [1.4, 0.95, -0.4], vm1: [-1.9, -0.25, -0.5], vm2: [-0.6, -0.15, 1.25], vm3: [0.95, -0.1, 0.95],
  srv1: [-1.2, -1.4, 0.15], srv2: [0.55, -1.55, -0.65], srv3: [1.85, -1.1, 0.45], ip1: [2.3, 0.25, -1.05], ip2: [-2.35, 0.65, -1.2], vrack: [0, -2.35, 0]
};
const GE = [['svc', 'lb'], ['svc', 'dns'], ['lb', 'vm1'], ['lb', 'vm2'], ['lb', 'vm3'], ['dns', 'ip1'], ['vm1', 'srv1'], ['vm2', 'srv1'], ['vm3', 'srv2'], ['vm3', 'srv3'], ['srv1', 'vrack'], ['srv2', 'vrack'], ['srv3', 'vrack'], ['ip1', 'srv3'], ['ip2', 'lb'], ['ip2', 'srv1'], ['dns', 'vm3']];
function graph() {
  const s = shape(), keys = Object.keys(GN);
  for (let i = 0; i < N; i++) {
    const r = rnd();
    if (r < 0.34) {
      const k = keys[Math.floor(rnd() * keys.length)], c = GN[k], core = k === 'svc', rad = core ? 0.42 : 0.24;
      const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z), rr = rad * (0.85 + rnd() * 0.15);
      put(s, i, c[0] + q * Math.cos(th) * rr, c[1] + z * rr, c[2] + q * Math.sin(th) * rr, core ? AMBER : WHITE, core ? 1.05 : 0.9);
    } else if (r < 0.92) {
      const [a, b] = GE[Math.floor(rnd() * GE.length)], A = GN[a], B = GN[b], t = rnd();
      put(s, i, A[0] + (B[0] - A[0]) * t + gauss() * 0.018, A[1] + (B[1] - A[1]) * t + gauss() * 0.018, A[2] + (B[2] - A[2]) * t + gauss() * 0.018,
        a === 'svc' ? mixc(AMBER, WHITE, t) : WHITE, 0.42);
    } else {
      const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z), rr = 3 + rnd() * 1.5;
      put(s, i, q * Math.cos(th) * rr, z * rr, q * Math.sin(th) * rr, DIM, 0.3);
    }
  }
  return rotate(s, 0.15, -0.35);
}

// 3b. Bifurcations : le chemin pris (ambre) et ceux laissés (pointillés qui s'éteignent)
function fork() {
  const s = shape();
  const P = [[-2.5, -1.9, 0], [-1.45, -0.85, 0], [-0.2, -0.05, 0], [1.05, 0.75, 0], [2.3, 1.75, 0]];
  const bez = (a, b, t, bend) => {
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    const cx = mx - dy / L * bend, cy = my + dx / L * bend, u = 1 - t;
    return [u * u * a[0] + 2 * u * t * cx + t * t * b[0], u * u * a[1] + 2 * u * t * cy + t * t * b[1]];
  };
  // Deux voies écartées à chaque nœud
  const BR = [];
  [1, 2, 3].forEach((n, j) => {
    const a = P[n], d = [P[n + 1][0] - a[0], P[n + 1][1] - a[1]], ang = Math.atan2(d[1], d[0]);
    [0.75, -0.8].forEach((da, m) => {
      const g = ang + da + (j - 1) * 0.08, len = 1.05 + 0.25 * ((j + m) % 2);
      BR.push({ a, b: [a[0] + Math.cos(g) * len, a[1] + Math.sin(g) * len, (m ? -1 : 1) * 0.45], bend: m ? -0.18 : 0.18 });
    });
  });
  for (let i = 0; i < N; i++) {
    const r = rnd();
    if (r < 0.44) {
      const seg = Math.floor(rnd() * 4), t = rnd(), q = bez(P[seg], P[seg + 1], t, seg % 2 ? -0.16 : 0.16);
      const w = 0.025 + 0.02 * Math.abs(gauss());
      put(s, i, q[0] + gauss() * w, q[1] + gauss() * w, gauss() * w, AMBER, 0.75 + 0.35 * rnd());
    } else if (r < 0.7) {
      const b = BR[Math.floor(rnd() * BR.length)];
      let t = Math.pow(rnd(), 1.5);
      if ((t * 9) % 1 > 0.55) t = Math.floor(t * 9) / 9 + rnd() * 0.06;
      const q = bez(b.a, b.b, t, b.bend), w = 0.018;
      put(s, i, q[0] + gauss() * w, q[1] + gauss() * w, b.b[2] * t + gauss() * w, mixc(WHITE, DIM, t), 0.75 * (1 - t) + 0.12);
    } else if (r < 0.84) {
      const n = 1 + Math.floor(rnd() * 3), c = P[n], z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z);
      const halo = rnd() < 0.4, rr = halo ? 0.24 + gauss() * 0.008 : 0.13 * Math.cbrt(rnd());
      if (halo) put(s, i, c[0] + Math.cos(th) * rr, c[1] + Math.sin(th) * rr, gauss() * 0.01, WHITE, 0.7);
      else put(s, i, c[0] + q * Math.cos(th) * rr, c[1] + z * rr, q * Math.sin(th) * rr, AMBER, 1.2);
    } else if (r < 0.9) {
      const c = P[4], z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z), rr = 0.2 * Math.cbrt(rnd());
      put(s, i, c[0] + q * Math.cos(th) * rr, c[1] + z * rr, q * Math.sin(th) * rr, AMBER, 1.3);
    } else {
      const a = rnd() * Math.PI * 2, rr = 2.2 + rnd() * 1.4;
      put(s, i, Math.cos(a) * rr * 1.1, Math.sin(a) * rr * 0.8, gauss() * 0.4, DIM, 0.28);
    }
  }
  return rotate(s, 0.1, -0.32);
}

// 4. Couches d'architecture, vues en perspective
function layers() {
  const s = shape(), Y = [1.65, 0.55, -0.55, -1.65], W = 2.3, D = 1.5;
  for (let i = 0; i < N; i++) {
    const r = rnd();
    if (r < 0.86) {
      const L = Math.floor(rnd() * 4), edge = rnd() < 0.35;
      let x, z;
      if (edge) { const t = rnd() * 4; if (t < 1) { x = -W + t * 2 * W; z = -D; } else if (t < 2) { x = W; z = -D + (t - 1) * 2 * D; } else if (t < 3) { x = W - (t - 2) * 2 * W; z = D; } else { x = -W; z = D - (t - 3) * 2 * D; } }
      else { x = (Math.round((rnd() * 2 - 1) * W / 0.16) * 0.16); z = (Math.round((rnd() * 2 - 1) * D / 0.16) * 0.16); }
      put(s, i, x, Y[L] + gauss() * 0.01, z, L === 0 ? AMBER : WHITE, edge ? 0.95 : 0.4 + (3 - L) * 0.08);
    } else {
      const cx = [-1.4, 0, 1.4][Math.floor(rnd() * 3)], cz = [-0.7, 0.7][Math.floor(rnd() * 2)], y = Y[3] + rnd() * (Y[0] - Y[3]);
      put(s, i, cx + gauss() * 0.015, y, cz + gauss() * 0.015, WHITE, 0.55);
    }
  }
  return rotate(s, 0.55, -0.65);
}

// 5. Un podium : la 3e marche allumée, deux médailles posées dessus
function podium() {
  const s = shape(), base = -1.15, w = 0.62, dz = 0.55;
  const B = [{ cx: -1.4, h: 1.35, n: '2' }, { cx: 0, h: 1.85, n: '1' }, { cx: 1.4, h: 0.95, n: '3', lit: true }];
  // Chiffres gravés sur la face avant
  const digits = B.map(b => {
    const cv = document.createElement('canvas'); cv.width = cv.height = 120;
    const x = cv.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '800 96px Inter, sans-serif'; x.fillText(b.n, 60, 64);
    return sampleCanvas(cv, (d, j) => d[j + 3] > 110 ? 1 : 0);
  });
  const pickBlock = () => { const r = rnd(); return r < 0.4 ? 2 : r < 0.7 ? 1 : 0; };
  for (let i = 0; i < N; i++) {
    const r = rnd();
    if (r < 0.66) {
      // Arêtes (nettes) et faces (légères) des trois blocs
      const k = pickBlock(), b = B[k], X = [b.cx - w, b.cx + w], Y = [base, base + b.h], Z = [-dz, dz];
      const edge = rnd() < 0.45, c = b.lit ? AMBER : WHITE;
      let x, y, z;
      if (edge) {
        const ax = Math.floor(rnd() * 3), u = rnd(), e1 = rnd() < 0.5 ? 0 : 1, e2 = rnd() < 0.5 ? 0 : 1;
        if (ax === 0) { x = X[0] + (X[1] - X[0]) * u; y = Y[e1]; z = Z[e2]; }
        else if (ax === 1) { x = X[e1]; y = Y[0] + (Y[1] - Y[0]) * u; z = Z[e2]; }
        else { x = X[e1]; y = Y[e2]; z = Z[0] + (Z[1] - Z[0]) * u; }
      } else {
        const f = rnd(), u = rnd(), v = rnd();
        if (f < 0.4) { x = X[0] + (X[1] - X[0]) * u; y = Y[0] + (Y[1] - Y[0]) * v; z = dz; }
        else if (f < 0.7) { x = X[0] + (X[1] - X[0]) * u; y = Y[1]; z = Z[0] + (Z[1] - Z[0]) * v; }
        else { x = rnd() < 0.5 ? X[0] : X[1]; y = Y[0] + (Y[1] - Y[0]) * u; z = Z[0] + (Z[1] - Z[0]) * v; }
      }
      put(s, i, x + gauss() * 0.006, y + gauss() * 0.006, z + gauss() * 0.006, c, edge ? (b.lit ? 1.05 : 0.85) : (b.lit ? 0.42 : 0.24));
    } else if (r < 0.8) {
      // Le chiffre de chaque marche
      const k = pickBlock(), b = B[k], p = digits[k].pick();
      put(s, i, b.cx + (p.x / 120 - 0.5) * 0.62, base + b.h - 0.42 + (0.5 - p.y / 120) * 0.62, dz + 0.01, b.lit ? AMBER : WHITE, b.lit ? 1.15 : 0.75);
    } else if (r < 0.94) {
      // Deux médailles au-dessus de la 3e marche
      const m = rnd() < 0.5 ? -1 : 1, a = rnd() * Math.PI * 2, rim = rnd() < 0.55, rr = rim ? 0.24 + gauss() * 0.008 : 0.2 * Math.sqrt(rnd());
      put(s, i, B[2].cx + m * 0.3 + Math.cos(a) * rr, base + B[2].h + 0.5 + Math.sin(a) * rr, 0.1 + gauss() * 0.01, AMBER, rim ? 1.15 : 0.6);
    } else {
      // Le sol
      const x = (rnd() - 0.5) * 5.2, z = (rnd() - 0.5) * 2.6;
      put(s, i, x, base, z, DIM, 0.45 * (1 - Math.abs(x) / 2.6));
    }
  }
  return rotate(s, 0.3, -0.42);
}

// 6. Surcharge progressive : des barres qui montent, et la tendance au-dessus
function bars() {
  const s = shape(), n = 10, base = -1.7, step = 0.27, gap = 5.2 / (n - 1);
  const top = k => base + 0.6 + k * step;
  for (let i = 0; i < N; i++) {
    if (rnd() < 0.86) {
      const k = Math.floor(rnd() * n), cx = -2.6 + k * gap, h = top(k) - base, face = rnd();
      let px = cx + (rnd() - 0.5) * 0.28, pz = (rnd() - 0.5) * 0.28, py = base + rnd() * h;
      if (face < 0.45) px = cx + (rnd() < 0.5 ? -0.14 : 0.14); else if (face < 0.8) pz = rnd() < 0.5 ? -0.14 : 0.14; else if (face > 0.93) py = top(k);
      put(s, i, px, py, pz, k === n - 1 ? AMBER : WHITE, 0.3 + 0.55 * (k / (n - 1)) + (face > 0.93 ? 0.35 : 0));
    } else {
      const u = rnd(), xx = -2.6 + u * 5.2;
      put(s, i, xx + gauss() * 0.01, top(u * (n - 1)) + 0.42 + gauss() * 0.012, gauss() * 0.01, AMBER, 0.9);
    }
  }
  return rotate(s, 0.18, -0.38);
}

// 7. Anneau : la porte ouverte
function ring() {
  const s = shape(), R = 2.2;
  for (let i = 0; i < N; i++) {
    const r = rnd();
    if (r < 0.72) {
      const a = rnd() * Math.PI * 2, b = rnd() * Math.PI * 2, rr = 0.05 + Math.abs(gauss()) * 0.05;
      put(s, i, (R + rr * Math.cos(b)) * Math.cos(a), (R + rr * Math.cos(b)) * Math.sin(a), rr * Math.sin(b), WHITE, 0.55 + 0.45 * rnd());
    } else if (r < 0.84) {
      const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z), rr = 0.3 * Math.cbrt(rnd());
      put(s, i, q * Math.cos(th) * rr, z * rr, q * Math.sin(th) * rr, AMBER, 1.1);
    } else {
      const a = rnd() * Math.PI * 2, rr = R * (1.2 + rnd() * 0.9);
      put(s, i, Math.cos(a) * rr, Math.sin(a) * rr, gauss() * 0.3, DIM, 0.3);
    }
  }
  return rotate(s, 0.28, 0.32);
}

// Nuage d'attente
// Le Monument de la Renaissance africaine : une vraie photo détourée (monument.png, Wikimedia Commons, CC0),
// redessiné en points comme une photo, puis l'image nette qui apparaît par-dessus
function monumentSub(img) {
  const M = 256, cv = document.createElement('canvas'); cv.width = cv.height = M;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, M, M);
  const d = x.getImageData(0, 0, M, M).data, L = new Float32Array(M * M), a = new Float32Array(M * M);
  for (let i = 0; i < M * M; i++) {
    a[i] = d[i * 4 + 3] / 255;
    // le bronze est sombre sur la photo : on l'éclaire et on le réchauffe pour les points
    d[i * 4] = Math.min(255, d[i * 4] * 1.2); d[i * 4 + 1] = Math.min(255, d[i * 4 + 1] * 1.08); d[i * 4 + 2] = Math.min(255, d[i * 4 + 2] * 0.95);
    L[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255;
  }
  return { M, a, d, L };
}
function cloud() {
  const s = shape();
  for (let i = 0; i < N; i++) { const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z), rr = 2.2 * Math.cbrt(rnd()); put(s, i, q * Math.cos(th) * rr, z * rr, q * Math.sin(th) * rr, DIM, 0.5); }
  return s;
}
// Demi-largeur et demi-hauteur utiles d'une forme (sans la poussière sombre)
function extent(s) {
  let hw = 0.5, hh = 0.5;
  for (let i = 0; i < N; i++) {
    const j = i * 3;
    if (s.col[j] + s.col[j + 1] + s.col[j + 2] < 0.5) continue;
    hw = Math.max(hw, Math.abs(s.pos[j])); hh = Math.max(hh, Math.abs(s.pos[j + 1]));
  }
  return { hw, hh };
}

/* ───────── Scène ───────── */
function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  const scene = new THREE.Scene();
  const CAMZ = 11, FOV = 36;
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 100);
  camera.position.set(0, 0, CAMZ);

  const SH = { cloud: cloud(), globe: globe(), graph: graph(), layers: layers(), fork: fork(), podium: podium(), bars: bars(), ring: ring() };
  SH.portrait = SH.cloud;
  const EXT = {}; Object.keys(SH).forEach(k => { EXT[k] = extent(SH[k]); });

  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), rnds = new Float32Array(N), dir = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    rnds[i] = rnd();
    const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, q = Math.sqrt(1 - z * z);
    dir.set([q * Math.cos(th), z, q * Math.sin(th)], i * 3);
  }
  pos.set(SH.cloud.pos); col.set(SH.cloud.col);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aRnd', new THREE.BufferAttribute(rnds, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uSize: { value: 1 }, uPR: { value: 1 }, uDim: { value: 1 } },
    vertexShader: `
      attribute vec3 color; attribute float aRnd; varying vec3 vC; varying float vA;
      uniform float uTime, uSize, uPR, uDim;
      void main(){
        vec3 p = position;
        p += vec3(sin(uTime * 0.6 + aRnd * 40.0), cos(uTime * 0.5 + aRnd * 30.0), sin(uTime * 0.4 + aRnd * 20.0)) * 0.01;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = 0.86 + 0.14 * sin(uTime * (0.8 + aRnd * 1.5) + aRnd * 60.0);
        gl_PointSize = uSize * uPR * (0.8 + aRnd * 0.6) * (22.0 / -mv.z);
        vC = color * tw * uDim; vA = clamp(length(color) * 1.2, 0.0, 1.0) * uDim;
      }`,
    fragmentShader: `
      varying vec3 vC; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.15, d);
        gl_FragColor = vec4(vC * a, a * vA);
      }`
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; points.renderOrder = 2;
  const spinner = new THREE.Group(); spinner.add(points);
  const holder = new THREE.Group(); holder.add(spinner); scene.add(holder);

  // La photo, posée exactement sur la trame du portrait
  const photoMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const photo = new THREE.Mesh(new THREE.PlaneGeometry(PW, PW), photoMat); photo.renderOrder = 1; photo.visible = false;
  spinner.add(photo);
  let photoIn = 0, photoReady = false;
  const img = new Image(); img.src = 'monument.png';
  img.decode().then(() => {
    SH.portrait = portrait(monumentSub(img)); dirty = true;
    const tex = new THREE.Texture(img); tex.colorSpace = THREE.SRGBColorSpace; tex.needsUpdate = true;
    photoMat.map = tex; photoMat.needsUpdate = true; photo.visible = true; photoReady = true;
  }).catch(e => console.warn('monument', e));

  // Sections → formes
  const sections = Array.from(document.querySelectorAll('[data-shape]'));
  let tops = [], vh = innerHeight, box = { cx: 0, cy: 0, w: 8, h: 8 };
  function measure() { vh = innerHeight; tops = sections.map(s => s.getBoundingClientRect().top + scrollY); }
  // L'espace libre où poser la forme, en unités de scène (plan z = 0)
  function layout() {
    const w = innerWidth, h = innerHeight, k = h / (2 * CAMZ * Math.tan(FOV / 2 * Math.PI / 180));
    if (small()) {
      const top = 64, bottom = h * 0.45;
      box = { cx: 0, cy: (h / 2 - (top + bottom) / 2) / k, w: w * 0.9 / k, h: (bottom - top) / k };
    } else {
      const hero = document.querySelector('.hero'), left = (hero ? hero.getBoundingClientRect().right : w * 0.5) + 30, right = w - 210;
      box = { cx: ((left + right) / 2 - w / 2) / k, cy: -0.02 * h / k, w: (right - left) / k, h: (h - 170) / k };
    }
  }
  const CAP = { podium: 1.1, bars: 1.05 };
  const fit = id => { const e = EXT[id] || EXT.cloud; return Math.min(CAP[id] || 1.25, box.w / (2 * e.hw * 1.12), box.h / (2 * e.hh * 1.12)); };
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    mat.uniforms.uPR.value = renderer.getPixelRatio();
    mat.uniforms.uSize.value = small() ? 1.0 : 1.12;
    measure(); layout(); dirty = true;
  }
  let dirty = true;
  resize();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });
  new ResizeObserver(() => { measure(); layout(); }).observe(document.body);

  // Où en est-on ? a → b, avancée t. La forme tient pendant la lecture,
  // puis se transforme à l'approche de la section suivante.
  function progress() {
    const mid = scrollY + vh * 0.55;
    let i = 0; while (i < tops.length - 1 && tops[i + 1] <= mid) i++;
    if (i >= tops.length - 1) return { a: i, b: i, t: 0 };
    const span = tops[i + 1] - tops[i], f = (mid - tops[i]) / span;
    const zone = Math.min(vh * 0.9, span * 0.6) / span;
    return { a: i, b: i + 1, t: Math.min(1, Math.max(0, (f - (1 - zone)) / zone)) };
  }

  const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  let lastKey = '';
  const mouse = { x: 0, y: 0, gx: 0, gy: 0 };
  addEventListener('pointermove', e => { mouse.gx = e.clientX / innerWidth - 0.5; mouse.gy = e.clientY / innerHeight - 0.5; }, { passive: true });

  let intro = reduce ? 1 : 0, spin = 0, globeW = 0;
  const clock = new THREE.Clock(), TAU = Math.PI * 2;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    mat.uniforms.uTime.value = reduce ? 0 : t;
    intro = Math.min(1, intro + dt / 2.2);

    const pr = progress(), idA = sections[pr.a].dataset.shape, idB = sections[pr.b].dataset.shape;
    const A = SH[idA] || SH.cloud, B = SH[idB] || SH.cloud, T = pr.t;
    const key = pr.a + ':' + pr.b + ':' + T.toFixed(4) + ':' + (intro < 1 ? intro.toFixed(3) : 1);
    if (key !== lastKey || dirty) {
      lastKey = key; dirty = false;
      const C = SH.cloud;
      for (let i = 0; i < N; i++) {
        const d = rnds[i], j = i * 3;
        const tt = ease(Math.min(1, Math.max(0, (T - d * 0.3) / 0.7)));
        // Tourbillon : chaque point tourne autour de l'axe vertical pendant le trajet
        const sw = Math.sin(Math.PI * tt), ang = sw * (1.1 + d * 1.6), ca = Math.cos(ang), sa = Math.sin(ang);
        const ax = A.pos[j] + (B.pos[j] - A.pos[j]) * tt, ay = A.pos[j + 1] + (B.pos[j + 1] - A.pos[j + 1]) * tt, az = A.pos[j + 2] + (B.pos[j + 2] - A.pos[j + 2]) * tt;
        let x = ax * ca + az * sa, y = ay + sw * (d - 0.5) * 0.7, z = -ax * sa + az * ca;
        x += dir[j] * sw * 0.3; y += dir[j + 1] * sw * 0.3; z += dir[j + 2] * sw * 0.3;
        if (intro < 1) {
          const ti = ease(Math.min(1, Math.max(0, (intro - d * 0.35) / 0.65)));
          x = C.pos[j] * 2.2 + (x - C.pos[j] * 2.2) * ti; y = C.pos[j + 1] * 2.2 + (y - C.pos[j + 1] * 2.2) * ti; z = C.pos[j + 2] * 2.2 + (z - C.pos[j + 2] * 2.2) * ti;
        }
        pos[j] = x; pos[j + 1] = y; pos[j + 2] = z;
        const fade = intro >= 1 ? 1 : 0.2 + 0.8 * ease(Math.min(1, Math.max(0, (intro - d * 0.35) / 0.65)));
        for (let c = 0; c < 3; c++) col[j + c] = (A.col[j + c] + (B.col[j + c] - A.col[j + c]) * tt) * fade;
      }
      geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }

    // Cadrage : la forme remplit l'espace libre, sans toucher le texte ni le menu
    const sc = fit(idA) + (fit(idB) - fit(idA)) * ease(T);
    holder.position.lerp(new THREE.Vector3(box.cx, box.cy, 0), 0.08);
    holder.scale.setScalar(holder.scale.x + (sc - holder.scale.x) * 0.1);

    // Mouvement : léger, et seul le graphe tourne vraiment sur lui-même
    const dom = T < 0.5 ? idA : idB;
    mouse.x += (mouse.gx - mouse.x) * 0.05; mouse.y += (mouse.gy - mouse.y) * 0.05;
    if (!reduce && dom === 'graph') spin += dt * 0.12;
    else spin += (Math.round(spin / TAU) * TAU - spin) * Math.min(1, dt * 2.2);
    globeW += ((dom === 'globe' ? 1 : 0) - globeW) * Math.min(1, dt * 2);
    const calm = dom === 'portrait' ? 0.45 : 1;
    spinner.rotation.set(mouse.y * 0.18 * calm, spin + (mouse.x * 0.35 + (reduce ? 0 : Math.sin(t * 0.15) * 0.1)) * calm + globeW * (reduce ? 0 : Math.sin(t * 0.12) * 0.12), 0);

    // La photo apparaît quand les points ont dessiné le portrait, et s'efface dès qu'ils repartent
    let pw = 0;
    if (idA === 'portrait' && idB === 'portrait') pw = 1;
    else if (idA === 'portrait') pw = 1 - sstep(0, 0.22, T);
    else if (idB === 'portrait') pw = sstep(0.8, 1, T);
    if (photoReady && intro >= 1) photoIn = Math.min(1, photoIn + dt / 1.3);
    const po = pw * photoIn;
    photoMat.opacity = po;
    mat.uniforms.uDim.value = 1 - 0.88 * po;
    renderer.render(scene, camera);
  }
  let running = false;
  function loop() {
    if (running) return; running = true;
    const tick = () => { if (document.hidden) { running = false; return; } frame(); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  document.addEventListener('visibilitychange', loop);
  loop();
  root.classList.add('gl');
}
