// Le Monument de la Renaissance africaine, sculpté en champ de distance puis polygonisé (surface nets).
// Trois figures qui sortent d'un rocher volcanique : l'homme torse nu, jambe gauche posée sur le roc, tête levée ;
// l'enfant assis sur sa main levée, qui montre l'océan ; la femme qu'il tient par la taille, jambe en avant,
// bras tendu en arrière, robe plissée et foulard emportés par le vent. Pas de dépendance : testable dans Node.
// Repère local : y vers le haut, la face regarde +z, unités ≈ mètres (environ 52 m de haut).

const RC = (a, b, r1, r2, g) => [0, ...a, ...b, r1, r2, g];          // cône arrondi
const EL = (c, rx, ry, rz, g) => [1, ...c, rx, ry, rz, 0, 0, g];      // ellipsoïde
const BX = (c, hx, hy, hz, ry, rz, g) => [2, ...c, hx, hy, hz, ry, rz, g];   // bloc taillé (rotation y puis z)
const chain = (pts, rs, g) => pts.slice(1).map((p, i) => RC(pts[i], p, rs[i], rs[i + 1], g));
const MAN = 0, CHILD = 1, WOMAN = 2, ROCK = 3;
// Repère de modelage (le groupe est ensuite affiché en miroir) : l'enfant du côté −x, la femme du côté +x, face vers +z.

const PR = [
  // ── l'homme : torse nu, pagne, cheveux coupés à plat, tête levée ──
  ...chain([[2.4, 9.0, -1.0], [2.6, 15.4, 1.6], [2.0, 22.2, 0.6]], [1.3, 1.95, 2.7], MAN),          // jambe, genou en avant sur le rocher
  ...chain([[-2.6, 10.0, -3.0], [-2.4, 15.6, -1.6], [-2.0, 22.4, 0.2]], [1.3, 1.95, 2.7], MAN),
  EL([2.5, 18.6, 1.4], 2.3, 2.8, 2.6, MAN), EL([-2.3, 18.8, -0.6], 2.3, 2.8, 2.6, MAN),             // cuisses
  EL([0, 23.2, 0.6], 4.1, 2.9, 3.0, MAN),                                                              // bassin
  EL([0, 21.4, 0.9], 4.7, 2.7, 3.7, MAN), RC([0.2, 21.6, 3.2], [0.6, 15.6, 4.2], 2.1, 1.3, MAN),      // pagne et son pan
  RC([0, 23.6, 0.8], [0.3, 29.2, 2.0], 2.7, 3.5, MAN), EL([0.3, 29.0, 0.9], 4.7, 3.0, 2.5, MAN), EL([0.2, 26.6, 2.9], 2.6, 2.6, 1.2, MAN),     // abdomen
  EL([0.4, 31.8, 2.6], 6.1, 3.5, 3.0, MAN), EL([0.3, 31.4, 0.7], 6.0, 3.9, 2.4, MAN),
  EL([-2.4, 31.6, 4.8], 3.0, 2.0, 1.35, MAN), EL([3.0, 31.6, 4.6], 3.0, 2.0, 1.35, MAN),               // pectoraux
  EL([0.4, 34.5, 1.8], 4.7, 1.4, 2.0, MAN),
  EL([-6.3, 34.0, 2.4], 2.6, 2.7, 2.5, MAN), EL([6.2, 33.4, 2.0], 2.5, 2.6, 2.4, MAN),               // deltoïdes
  RC([0.5, 34.6, 2.4], [0.6, 37.2, 3.3], 1.8, 1.55, MAN),
  EL([0.6, 39.4, 3.8], 2.0, 2.5, 2.3, MAN), EL([0.6, 38.2, 4.8], 1.45, 1.15, 1.25, MAN),
  EL([0.6, 39.7, 6.0], 0.42, 0.62, 0.55, MAN), EL([0.6, 40.5, 5.3], 1.6, 0.45, 0.7, MAN),
  EL([0.6, 41.6, 3.6], 2.05, 1.15, 2.15, MAN), EL([0.6, 40.9, 3.7], 2.2, 0.32, 2.25, MAN),             // calotte et son bandeau
  ...chain([[-6.4, 34.6, 2.4], [-9.6, 40.2, 3.0], [-7.2, 44.4, 1.4]], [2.2, 1.7, 1.25], MAN),        // bras levé qui tient l'enfant
  EL([-7.4, 37.4, 2.8], 1.7, 2.4, 1.7, MAN), EL([-8.0, 42.4, 2.1], 1.4, 2.0, 1.3, MAN), EL([-6.6, 44.9, 1.6], 1.3, 1.1, 1.0, MAN),
  ...chain([[6.2, 33.4, 2.0], [8.0, 28.4, 1.6], [7.4, 24.4, 1.6]], [2.1, 1.6, 1.2], MAN),          // bras qui tient la main de la femme
  EL([6.6, 31.0, 1.8], 1.6, 2.2, 1.6, MAN), EL([7.3, 23.7, 1.8], 1.0, 1.2, 1.0, MAN),

  // ── l'enfant, assis sur l'épaule, qui montre le large ──
  EL([-5.2, 38.6, 3.4], 1.5, 1.1, 1.5, CHILD),
  RC([-5.2, 38.8, 3.4], [-5.5, 43.4, 4.0], 1.35, 1.65, CHILD),
  EL([-5.6, 45.6, 4.6], 1.3, 1.55, 1.42, CHILD), EL([-5.6, 45.3, 5.8], 0.5, 0.48, 0.45, CHILD),
  ...chain([[-4.6, 38.6, 4.4], [-4.3, 37.0, 6.2], [-4.4, 34.4, 6.6]], [0.72, 0.6, 0.48], CHILD),
  ...chain([[-5.9, 38.6, 4.3], [-6.1, 37.0, 6.0], [-6.1, 34.6, 6.4]], [0.72, 0.6, 0.48], CHILD),
  ...chain([[-5.8, 43.0, 4.6], [-8.2, 45.0, 7.0], [-11.0, 46.8, 9.2]], [0.68, 0.58, 0.45], CHILD),   // le bras tendu vers l'océan
  EL([-11.5, 47.0, 9.6], 0.75, 0.42, 0.55, CHILD),
  ...chain([[-4.4, 42.8, 3.8], [-3.6, 41.2, 4.8]], [0.6, 0.5], CHILD),

  // ── la femme : au premier plan, jambe tendue jusqu'au bas du rocher, bras tendu en arrière ──
  ...chain([[10.2, 21.0, 0.4], [13.6, 14.6, 2.6], [16.6, 7.6, 3.6]], [2.0, 1.45, 1.0], WOMAN),       // jambe en grande foulée
  EL([17.2, 7.0, 4.4], 0.9, 0.6, 1.7, WOMAN),
  ...chain([[9.2, 20.6, -0.6], [9.6, 15.0, -2.6]], [1.9, 1.5], WOMAN),
  EL([10.0, 21.2, 0.0], 3.3, 2.7, 2.7, WOMAN),                                                         // pagne noué sur les hanches
  BX([13.4, 19.0, 0.2], 3.0, 1.0, 0.3, 0.15, -0.35, WOMAN), BX([14.6, 17.6, -0.6], 2.4, 0.7, 0.25, 0.3, -0.5, WOMAN),   // pans de la robe au vent
  RC([10.8, 20.4, 1.8], [12.6, 14.2, 3.4], 2.0, 0.9, WOMAN), RC([9.0, 20.6, -2.2], [8.0, 15.6, -4.6], 1.8, 0.7, WOMAN),
  RC([10.0, 22.0, 0.0], [9.0, 29.6, 0.2], 1.9, 2.4, WOMAN),                                           // buste
  EL([8.9, 27.4, 1.4], 1.15, 1.15, 1.05, WOMAN), EL([10.7, 27.4, 1.4], 1.15, 1.15, 1.05, WOMAN),
  EL([9.7, 30.2, -0.4], 2.7, 1.25, 1.5, WOMAN),
  RC([9.7, 30.6, -0.2], [9.9, 32.2, 0.3], 0.95, 0.9, WOMAN),
  EL([10.0, 33.6, 0.5], 1.45, 1.85, 1.65, WOMAN), EL([10.1, 33.6, 2.0], 0.33, 0.48, 0.4, WOMAN),
  EL([9.9, 34.6, -0.4], 1.5, 1.0, 1.6, WOMAN),
  ...chain([[9.8, 34.4, -1.2], [9.2, 34.6, -3.6], [8.4, 33.8, -5.8]], [0.85, 0.65, 0.4], WOMAN),     // queue de cheval au vent
  ...chain([[11.8, 30.0, -0.2], [15.6, 26.8, 1.4], [19.4, 23.4, 2.6]], [0.95, 0.8, 0.65], WOMAN),    // bras tendu en arrière, vers le bas
  EL([20.0, 22.8, 2.9], 0.55, 0.85, 0.9, WOMAN),
  ...chain([[8.0, 29.8, 0.0], [7.4, 26.8, 1.6], [7.6, 24.6, 1.8]], [0.9, 0.78, 0.62], WOMAN),        // main dans celle de l'homme

  // ── le rocher taillé en facettes, avec le grand pilier derrière l'enfant ──
  BX([2.0, 2.5, -1.0], 10, 3.0, 8, 0.15, 0.05, ROCK), BX([0.5, 11.0, -1.5], 7.5, 8.0, 5.5, 0.25, 0.1, ROCK), BX([4.5, 9.0, 1.0], 5.5, 7.0, 4.5, -0.45, -0.12, ROCK), BX([-4.0, 13.0, 0.5], 4.0, 7.0, 4.0, 0.7, 0.18, ROCK), BX([-6.0, 3.5, -3.0], 8, 5.0, 8, -0.25, 0.08, ROCK), BX([8.0, 2.0, 2.0], 8, 3.0, 7, 0.5, -0.06, ROCK),
  BX([-1.5, 9.0, -3.0], 9.5, 4.5, 7.5, 0.3, 0.12, ROCK),
  BX([1.0, 13.5, -4.0], 6.5, 3.5, 5.0, -0.2, -0.1, ROCK),
  BX([-8.5, 18.0, -6.0], 3.6, 16.0, 4.2, 0.22, 0.02, ROCK),
  BX([-11.0, 9.0, -4.0], 4.0, 8.5, 5.0, -0.3, 0.06, ROCK),
  BX([5.5, 8.0, 3.5], 5.0, 3.5, 4.0, -0.45, 0.18, ROCK),
  BX([-4.5, 11.0, 3.5], 3.5, 3.0, 3.5, 0.6, -0.2, ROCK),
  BX([9.5, 5.5, -3.0], 6.0, 3.0, 6.0, 0.55, 0.1, ROCK),
  BX([3.5, 16.0, -2.5], 3.0, 3.2, 3.0, 0.75, 0.15, ROCK),
  BX([-6.0, 25.0, -7.5], 2.4, 4.0, 2.8, -0.35, 0.1, ROCK),
  BX([13.0, 3.0, 4.0], 4.0, 2.5, 3.5, 0.3, -0.12, ROCK)
];
// déplace / agrandit une partie autour d'un point : centres, extrémités et rayons
function xf(groups, c, k, d = [0, 0, 0]) {
  PR.forEach(q => {
    if (!groups.includes(q[9])) return;
    for (const o of q[0] === 0 ? [1, 4] : [1]) for (let a = 0; a < 3; a++) q[o + a] = c[a] + (q[o + a] - c[a]) * k + d[a];
    for (const o of q[0] === 0 ? [7, 8] : [4, 5, 6]) q[o] *= k;
  });
}
// l'enfant, agrandi et posé sur la main levée de l'homme, au-dessus de sa tête
xf([CHILD], [-5.2, 38.6, 3.4], 1.2, [-1.4, 5.0, -1.6]);
// sur le vrai monument, les personnages dominent : le rocher ne monte qu'aux cuisses de l'homme
xf([MAN, CHILD, WOMAN], [1, 16, 0], 1.25);
const NP = PR.length, A = Float32Array.from(PR.flat());
// sphère englobante de chaque primitive, pour sauter le calcul quand elle est loin
const BS = new Float32Array(NP * 4);
for (let i = 0; i < NP; i++) {
  const o = i * 10;
  if (A[o] === 1) { BS.set([A[o + 1], A[o + 2], A[o + 3], Math.max(A[o + 4], A[o + 5], A[o + 6])], i * 4); }
  else if (A[o] === 2) { BS.set([A[o + 1], A[o + 2], A[o + 3], Math.hypot(A[o + 4], A[o + 5], A[o + 6])], i * 4); }
  else {
    const cx = (A[o + 1] + A[o + 4]) / 2, cy = (A[o + 2] + A[o + 5]) / 2, cz = (A[o + 3] + A[o + 6]) / 2;
    BS.set([cx, cy, cz, Math.hypot(A[o + 4] - A[o + 1], A[o + 5] - A[o + 2], A[o + 6] - A[o + 3]) / 2 + Math.max(A[o + 7], A[o + 8])], i * 4);
  }
}

const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const hsh = (x, y, z) => { const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return n - Math.floor(n); };
function vn3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hsh(xi, yi, zi), hsh(xi + 1, yi, zi), u), l(hsh(xi, yi + 1, zi), hsh(xi + 1, yi + 1, zi), u), v),
           l(l(hsh(xi, yi, zi + 1), hsh(xi + 1, yi, zi + 1), u), l(hsh(xi, yi + 1, zi + 1), hsh(xi + 1, yi + 1, zi + 1), u), v), w);
}

function prim(o, x, y, z) {
  if (A[o] === 2) {
    let px = x - A[o + 1], py = y - A[o + 2], pz = z - A[o + 3];
    const cy = Math.cos(A[o + 7]), sy = Math.sin(A[o + 7]), cz = Math.cos(A[o + 8]), sz = Math.sin(A[o + 8]);
    let t = cy * px - sy * pz; pz = sy * px + cy * pz; px = t;
    t = cz * px + sz * py; py = -sz * px + cz * py; px = t;
    const qx = Math.abs(px) - A[o + 4] + 0.25, qy = Math.abs(py) - A[o + 5] + 0.25, qz = Math.abs(pz) - A[o + 6] + 0.25;
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - 0.25;
  }
  if (A[o] === 1) {
    const rx = A[o + 4], ry = A[o + 5], rz = A[o + 6], px = (x - A[o + 1]) / rx, py = (y - A[o + 2]) / ry, pz = (z - A[o + 3]) / rz;
    const k0 = Math.sqrt(px * px + py * py + pz * pz), k1 = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2);
    return k1 > 1e-6 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz);
  }
  const ax = A[o + 1], ay = A[o + 2], az = A[o + 3], bx = A[o + 4] - ax, by = A[o + 5] - ay, bz = A[o + 6] - az, r1 = A[o + 7], r2 = A[o + 8];
  const px = x - ax, py = y - ay, pz = z - az, l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2;
  const yy = px * bx + py * by + pz * bz, zz = yy - l2;
  const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy, x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
}

const K = [0.85, 0.6, 0.75, 0.35];
let LAST = null;
export function field(x, y, z) {
  const g = [1e9, 1e9, 1e9, 1e9];
  for (let i = 0; i < NP; i++) {
    const o = i * 10, gi = A[o + 9], b = i * 4;
    const far = Math.hypot(x - BS[b], y - BS[b + 1], z - BS[b + 2]) - BS[b + 3];
    if (far > g[gi] + K[gi]) continue;
    g[gi] = smin(g[gi], prim(o, x, y, z), K[gi]);
  }
  // plis de la robe, sous la taille
  if (g[2] < 1.2 && y < 23 && y > 13) {
    const a = Math.atan2(z, x - 10), f = Math.min(1, (23 - y) / 4);
    g[2] += 0.22 * f * Math.sin(a * 11 + y * 0.35);
  }
  // roche : relief bosselé
  if (g[3] < 1.5) g[3] += (vn3(x * 0.9, y * 0.9, z * 0.9) - 0.5) * 0.25 + 0.13 * Math.abs(Math.sin(x * 1.3 + z * 1.1 + vn3(x * 0.35, y * 0.1, z * 0.35) * 7)) - 0.06;
  LAST = g;
  let d = smin(g[0], g[1], 0.5);
  d = smin(d, g[2], 0.55);
  return smin(d, g[3], 0.9);
}

export const BOX = { x0: -22, y0: -1, z0: -16, sx: 50, sy: 63, sz: 33 };

// Surface nets sur bande étroite : une grille grossière repère la surface, la fine n'est calculée qu'autour
export function sculpt(h) {
  const { x0, y0, z0, sx, sy, sz } = BOX;
  const nx = Math.ceil(sx / h) + 1, ny = Math.ceil(sy / h) + 1, nz = Math.ceil(sz / h) + 1;
  const C = 4, H = h * C, cx = Math.ceil((nx - 1) / C) + 1, cy = Math.ceil((ny - 1) / C) + 1, cz = Math.ceil((nz - 1) / C) + 1;
  const cv = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) cv[i + cx * (j + cy * k)] = field(x0 + i * H, y0 + j * H, z0 + k * H);
  const I = (i, j, k) => i + nx * (j + ny * k), v = new Float32Array(nx * ny * nz), band = H * 1.9;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = cv[Math.round(i / C) + cx * (Math.round(j / C) + cy * Math.round(k / C))];
    v[I(i, j, k)] = Math.abs(c) > band ? c : field(x0 + i * h, y0 + j * h, z0 + k * h);
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), pos = [], ind = [], val = new Float32Array(8);
  const E = []; for (let c = 0; c < 8; c++) for (const b of [1, 2, 4]) if (!(c & b)) E.push([c, c | b]);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let m = 0;
    for (let c = 0; c < 8; c++) { val[c] = v[I(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]; if (val[c] < 0) m |= 1 << c; }
    if (m === 0 || m === 255) continue;
    let sx2 = 0, sy2 = 0, sz2 = 0, n = 0;
    for (const [a, b] of E) {
      if ((val[a] < 0) === (val[b] < 0)) continue;
      const t = val[a] / (val[a] - val[b]);
      sx2 += (a & 1) + t * ((b & 1) - (a & 1)); sy2 += ((a >> 1) & 1) + t * (((b >> 1) & 1) - ((a >> 1) & 1)); sz2 += ((a >> 2) & 1) + t * (((b >> 2) & 1) - ((a >> 2) & 1)); n++;
    }
    id[I(i, j, k)] = pos.length / 3; pos.push(x0 + (i + sx2 / n) * h, y0 + (j + sy2 / n) * h, z0 + (k + sz2 / n) * h);
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) ind.push(a, c, b, a, d, c); else ind.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const s = v[I(i, j, k)] < 0;
    if (s !== (v[I(i + 1, j, k)] < 0)) quad(id[I(i, j - 1, k - 1)], id[I(i, j, k - 1)], id[I(i, j, k)], id[I(i, j - 1, k)], s);
    if (s !== (v[I(i, j + 1, k)] < 0)) quad(id[I(i - 1, j, k - 1)], id[I(i - 1, j, k)], id[I(i, j, k)], id[I(i, j, k - 1)], s);
    if (s !== (v[I(i, j, k + 1)] < 0)) quad(id[I(i - 1, j - 1, k)], id[I(i, j - 1, k)], id[I(i, j, k)], id[I(i - 1, j, k)], s);
  }
  // normales : gradient du champ, calculé sur la grille fine déjà en mémoire (différences centrées, interpolées)
  const nor = new Float32Array(pos.length);
  const at = (i, j, k) => v[I(Math.min(nx - 1, Math.max(0, i)), Math.min(ny - 1, Math.max(0, j)), Math.min(nz - 1, Math.max(0, k)))];
  for (let p = 0; p < pos.length; p += 3) {
    const fx = (pos[p] - x0) / h, fy = (pos[p + 1] - y0) / h, fz = (pos[p + 2] - z0) / h;
    const i0 = Math.floor(fx), j0 = Math.floor(fy), k0 = Math.floor(fz), tx = fx - i0, ty = fy - j0, tz = fz - k0;
    let gx = 0, gy = 0, gz = 0;
    for (let c = 0; c < 8; c++) {
      const i = i0 + (c & 1), j = j0 + ((c >> 1) & 1), k = k0 + ((c >> 2) & 1);
      const w = ((c & 1) ? tx : 1 - tx) * ((c & 2) ? ty : 1 - ty) * ((c & 4) ? tz : 1 - tz);
      gx += w * (at(i + 1, j, k) - at(i - 1, j, k)); gy += w * (at(i, j + 1, k) - at(i, j - 1, k)); gz += w * (at(i, j, k + 1) - at(i, j, k - 1));
    }
    const l = Math.hypot(gx, gy, gz) || 1;
    nor[p] = gx / l; nor[p + 1] = gy / l; nor[p + 2] = gz / l;
  }
  // lissage léger (Laplacien, 2 passes) pour effacer les facettes de la grille
  const nb = new Array(pos.length / 3);
  for (let t = 0; t < ind.length; t += 3) for (let e = 0; e < 3; e++) { const a = ind[t + e], b = ind[t + (e + 1) % 3]; (nb[a] || (nb[a] = new Set())).add(b); (nb[b] || (nb[b] = new Set())).add(a); }
  for (let it = 0; it < 2; it++) {
    const np = pos.slice();
    for (let v = 0; v < nb.length; v++) {
      if (!nb[v]) continue;
      let sx = 0, sy = 0, sz = 0; for (const u of nb[v]) { sx += pos[3 * u]; sy += pos[3 * u + 1]; sz += pos[3 * u + 2]; }
      const n = nb[v].size; np[3 * v] = pos[3 * v] * 0.5 + sx / n * 0.5; np[3 * v + 1] = pos[3 * v + 1] * 0.5 + sy / n * 0.5; np[3 * v + 2] = pos[3 * v + 2] * 0.5 + sz / n * 0.5;
    }
    for (let k = 0; k < pos.length; k++) pos[k] = np[k];
  }
  // sens des faces : chaque triangle doit tourner sa face avant vers l'extérieur (même sens que le gradient du champ)
  for (let t = 0; t < ind.length; t += 3) {
    const a = 3 * ind[t], b = 3 * ind[t + 1], c = 3 * ind[t + 2];
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const gx = nor[a] + nor[b] + nor[c], gy = nor[a + 1] + nor[b + 1] + nor[c + 1], gz = nor[a + 2] + nor[b + 2] + nor[c + 2];
    if (nx * gx + ny * gy + nz * gz < 0) { const tmp = ind[t + 1]; ind[t + 1] = ind[t + 2]; ind[t + 2] = tmp; }
  }
  // couleurs par sommet (linéaires) : bronze sombre à patine vert-gris sur les surfaces qui regardent le ciel,
  // roche brun-rouge striée ; le tout assombri par l'occlusion ambiante, sondée le long de la normale
  const col = new Float32Array(pos.length), lin = c => Math.pow(c, 2.2);
  const BR = [0.25, 0.235, 0.20].map(lin), PA = [0.40, 0.44, 0.38].map(lin), HI = [0.50, 0.45, 0.36].map(lin), RK = [0.50, 0.30, 0.22].map(lin), RD = [0.30, 0.18, 0.14].map(lin);
  for (let p = 0; p < pos.length; p += 3) {
    const x = pos[p], y = pos[p + 1], z = pos[p + 2], nx = nor[p], ny = nor[p + 1], nz = nor[p + 2];
    let occ = 0, w = 1;
    for (const d of [0.5, 1.2, 2.4, 4.2]) { occ += w * Math.max(0, d - field(x + nx * d, y + ny * d, z + nz * d)) / d; w *= 0.6; }
    const ao = Math.max(0.12, Math.min(1, 1 - occ * 0.75));
    field(x, y, z); let g = 0; for (let i = 1; i < 4; i++) if (LAST[i] < LAST[g]) g = i;
    let c;
    if (g === 3) { const st = vn3(x * 0.25, y * 1.4, z * 0.25), t = Math.min(1, Math.max(0, st * 1.3 - 0.15)); c = RK.map((v, i) => v + (RD[i] - v) * t); }
    else {
      const up = Math.max(0, ny), pat = Math.min(1, up * 1.1 * (0.6 + 0.8 * vn3(x * 0.8, y * 0.8, z * 0.8))), sh = Math.max(0, 1 - occ * 2.2) * 0.35;
      c = BR.map((v, i) => v + (PA[i] - v) * pat + (HI[i] - v) * sh);
    }
    col[p] = c[0] * ao; col[p + 1] = c[1] * ao; col[p + 2] = c[2] * ao;
  }
  return { pos: new Float32Array(pos), nor, col, ind: pos.length / 3 > 65535 ? new Uint32Array(ind) : new Uint16Array(ind) };
}
