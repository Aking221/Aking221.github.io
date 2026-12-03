// Décodeur par faisceau du maximum de vraisemblance, en cascade par confiance.
// Portage JavaScript, ligne à ligne, du décodeur de l'équipe FRode (hackathon QEC, 3e sur 92) :
// https://github.com/GeranLeDev/QEC_Decoder_Hakathon_2026 (submission_template/decoder.py).
//
// Le principe, en bref :
//  - on balaie les 70 détecteurs dans l'ordre du temps ; un état est le couple
//    (bits de syndrome encore à expliquer, effet logique accumulé) avec un poids ;
//  - à chaque détecteur, on fait tirer zéro, un ou deux mécanismes pour l'expliquer, et les
//    états identiques fusionnent en additionnant leurs poids : c'est cette somme qui en fait
//    un décodeur à maximum de vraisemblance et pas à poids minimal ;
//  - on ne garde que les K meilleurs états (le faisceau) ;
//  - cascade : une passe rapide (K = 200) pour tous les tirages, puis K = 1 000 pour ceux où le
//    décodeur hésite, puis K = 2 000 pour les plus incertains.
//
// Déterminisme : le résultat ne dépend que de l'ordre dans lequel les états sont créés et des
// opérations flottantes IEEE 754, faites dans le même ordre qu'en Python. La table de hachage
// ne sert qu'à retrouver un état : sa forme ne change rien au résultat. Même entrée, même
// sortie, octet pour octet, quel que soit le nombre de workers, et la même que la version
// Python + Numba (voir qec/reference.json et tools/qec_reference.py).
//
// Un état tient en trois mots de 32 bits : x0 = détecteurs 0 à 31, x1 = 32 à 63,
// x2 = détecteurs 64 à 69 (bits 0 à 5) et les 4 bits logiques (bits 8 à 11).

export const LOOK = 0.15;        // pénalité par bit de syndrome encore inexpliqué
export const CAP_MULT = 256;     // taille maximale de la table de travail = K x CAP_MULT
// (K, THR1, THR2, CHILD, KEEP, NEXT) : voir decoder.py
export const TIERS = [
  [200, 1e-7, 1e-6, 3e-5, 1e-5, 0.45],
  [1000, 1e-9, 1e-8, 3e-6, 1e-6, 0.1],
  [2000, 1e-10, 1e-9, 3e-7, 1e-7, 0.0],
];
const LBIT = 8;

function pc(x) {               // nombre de bits à 1
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0F0F0F0F, 0x01010101) >>> 24;
}
const bitOf = (x0, x1, x2, d) => d < 32 ? (x0 >>> d) & 1 : d < 64 ? (x1 >>> (d - 32)) & 1 : (x2 >>> (d - 64)) & 1;

// ───────── Le modèle : mécanismes groupés par premier détecteur, du plus au moins probable ─────────
export function prepare(base) {
  const mech = base.mechanisms.filter(m => m[1].length > 0), nD = base.detectors;
  const n = mech.length, first = new Int32Array(n), odds = new Float64Array(n);
  for (let j = 0; j < n; j++) { first[j] = mech[j][1][0]; odds[j] = mech[j][0] / (1 - mech[j][0]); }
  // np.lexsort((-odds, first)) : par groupe, puis par chance décroissante ; tri stable
  const order = Array.from({ length: n }, (_, j) => j)
    .sort((a, b) => first[a] - first[b] || (odds[a] > odds[b] ? -1 : odds[a] < odds[b] ? 1 : 0));
  const m0 = new Uint32Array(n), m1 = new Uint32Array(n), m2 = new Uint32Array(n), od = new Float64Array(n);
  const grp = new Int32Array(nD + 1);
  order.forEach((j, r) => {
    const [, dets, obs] = mech[j];
    let a = 0, b = 0, c = 0;
    for (const d of dets) { if (d < 32) a ^= 1 << d; else if (d < 64) b ^= 1 << (d - 32); else c ^= 1 << (d - 64); }
    m0[r] = a >>> 0; m1[r] = b >>> 0; m2[r] = (c | (obs << LBIT)) >>> 0; od[r] = odds[j];
    grp[first[j] + 1]++;
  });
  for (let d = 0; d < nD; d++) grp[d + 1] += grp[d];
  let maxGroup = 1;
  for (let d = 0; d < nD; d++) maxGroup = Math.max(maxGroup, grp[d + 1] - grp[d]);
  return { m0, m1, m2, odds: od, grp, nD, maxGroup };
}

// ───────── Espace de travail (réutilisé d'un tirage à l'autre) ─────────
export function workspace() {
  return { K: 0, cap: 0, len: 0, a0: null, a1: null, a2: null, w: null, ps: null,
           b0: null, b1: null, b2: null, bw: null, sc: null, tmp: null,
           tStamp: new Int32Array(0), tIdx: new Int32Array(0), stamp: 0, P: new Float64Array(16) };
}
function fit(ws, K) {
  if (ws.K !== K) {
    ws.K = K; ws.cap = K * CAP_MULT + 256;
    ws.a0 = new Uint32Array(K); ws.a1 = new Uint32Array(K); ws.a2 = new Uint32Array(K);
    ws.w = new Float64Array(K); ws.ps = new Float64Array(K);
  }
  if (!ws.b0) grow(ws, 4096);
}
// Les tableaux des enfants grandissent à la demande, jusqu'au plafond du Python (cap)
function grow(ws, len) {
  len = Math.min(len, ws.cap || len);
  const cp = (A, T) => { const B = new T(len); if (A) B.set(A.subarray(0, Math.min(A.length, len))); return B; };
  ws.b0 = cp(ws.b0, Uint32Array); ws.b1 = cp(ws.b1, Uint32Array); ws.b2 = cp(ws.b2, Uint32Array);
  ws.bw = cp(ws.bw, Float64Array); ws.sc = new Float64Array(len); ws.tmp = new Float64Array(len); ws.len = len;
}

// Table de hachage à adressage ouvert : (tampon, numéro d'état). Vider = changer de tampon.
function hashOf(x0, x1, x2) {
  let h = Math.imul(x0 ^ Math.imul(x2, 0x27D4EB2F), 0x9E3779B1) ^ Math.imul(x1 ^ (x1 >>> 15), 0x85EBCA6B);
  h ^= h >>> 15; h = Math.imul(h, 0xC2B2AE35); return (h ^ (h >>> 13)) >>> 0;
}
function newTable(ws, size, m) {
  if (ws.tStamp.length < size) { ws.tStamp = new Int32Array(size); ws.tIdx = new Int32Array(size); ws.stamp = 0; }
  ws.stamp++; ws.size = size; ws.mask = size - 1;
  const S = ws.tStamp, I = ws.tIdx, st = ws.stamp, mask = ws.mask;
  for (let i = 0; i < m; i++) {
    let pos = hashOf(ws.b0[i], ws.b1[i], ws.b2[i]) & mask;
    while (S[pos] === st) pos = (pos + 1) & mask;
    S[pos] = st; I[pos] = i;
  }
}
// Ajoute le poids wt à l'état (z0, z1, z2), le crée s'il n'existe pas ; renvoie le nombre d'états
function add(ws, z0, z1, z2, wt, m) {
  if (2 * (m + 1) > ws.size) newTable(ws, ws.size * 2, m);
  const S = ws.tStamp, I = ws.tIdx, st = ws.stamp, mask = ws.mask;
  let pos = hashOf(z0, z1, z2) & mask;
  while (S[pos] === st) {
    const i = I[pos];
    if (ws.b0[i] === z0 && ws.b1[i] === z1 && ws.b2[i] === z2) { ws.bw[i] += wt; return m; }
    pos = (pos + 1) & mask;
  }
  if (m >= ws.cap) return m;                  // table pleine (jamais avec ces réglages) : comme en Python
  if (m >= ws.len) grow(ws, ws.len * 2);
  S[pos] = st; I[pos] = m;
  ws.b0[m] = z0; ws.b1[m] = z1; ws.b2[m] = z2; ws.bw[m] = wt;
  return m + 1;
}

// k-ième plus grande valeur parmi A[0..n) (même valeur que np.partition, l'algorithme importe peu)
function kthLargest(A, n, k) {
  let lo = 0, hi = n - 1; const t = n - k;
  while (lo < hi) {
    const piv = A[(lo + hi) >>> 1]; let i = lo, j = hi;
    while (i <= j) {
      while (A[i] < piv) i++;
      while (A[j] > piv) j--;
      if (i <= j) { const x = A[i]; A[i] = A[j]; A[j] = x; i++; j--; }
    }
    if (t <= j) hi = j; else if (t >= i) lo = i; else break;
  }
  return A[t];
}

const POW = new Float64Array(80);
POW[0] = 1; for (let i = 1; i < 80; i++) POW[i] = POW[i - 1] * LOOK;   // multiplications successives, comme en Python
const score = (w, x0, x1, x2) => w * POW[pc(x0) + pc(x1) + pc(x2 & 63)];

// Une passe du faisceau pour un syndrome. Remplit ws.P (poids des 16 classes logiques).
// trace (facultatif) reçoit le nombre d'états gardés après chaque détecteur.
export function beamOne(md, ws, s0, s1, s2, tier, trace) {
  const [K, thr1, thr2, child, keep] = tier;
  fit(ws, K);
  const { m0, m1, m2, odds, grp, nD, maxGroup } = md;
  const { a0, a1, a2, w, ps } = ws;
  let n = 1; a0[0] = s0; a1[0] = s1; a2[0] = s2; w[0] = 1.0;
  for (let d = 0; d < nD; d++) {
    const g0 = grp[d], g1 = grp[d + 1];
    let smax = 0.0, nSet = 0;
    for (let i = 0; i < n; i++) {
      ps[i] = score(w[i], a0[i], a1[i], a2[i]);
      if (ps[i] > smax) smax = ps[i];
      nSet += bitOf(a0[i], a1[i], a2[i], d);
    }
    const cut1 = thr1 * smax, cut2 = thr2 * smax, cutc = child * smax;
    let size = 256; while (size < 4 * (n + nSet * (g1 - g0)) && size < (1 << 22)) size *= 2;
    newTable(ws, size, 0);
    let m = 0;
    for (let i = 0; i < n; i++) {
      if (2 * (m + maxGroup + 1) > ws.size) newTable(ws, ws.size * 2, m);
      const x0 = a0[i], x1 = a1[i], x2 = a2[i], wi = w[i], si = ps[i];
      if (bitOf(x0, x1, x2, d) === 0) {
        // rien ne tire dans ce groupe…
        m = add(ws, x0, x1, x2, wi, m);
        // … ou deux mécanismes tirent (rare ; le groupe est trié par chance décroissante)
        for (let j = g0; j < g1 - 1; j++) {
          const sj = si * odds[j];
          if (sj * odds[j + 1] < cut2) break;
          const y0 = x0 ^ m0[j], y1 = x1 ^ m1[j], y2 = x2 ^ m2[j];
          for (let k = j + 1; k < g1; k++) {
            if (sj * odds[k] < cut2) break;
            const z0 = (y0 ^ m0[k]) >>> 0, z1 = (y1 ^ m1[k]) >>> 0, z2 = (y2 ^ m2[k]) >>> 0;
            const wk = wi * odds[j] * odds[k];
            if (score(wk, z0, z1, z2) < cutc) continue;
            m = add(ws, z0, z1, z2, wk, m);
          }
        }
      } else {
        // exactement un mécanisme du groupe tire
        for (let j = g0; j < g1; j++) {
          if (si * odds[j] < cut1) break;
          const wj = wi * odds[j];
          const z0 = (x0 ^ m0[j]) >>> 0, z1 = (x1 ^ m1[j]) >>> 0, z2 = (x2 ^ m2[j]) >>> 0;
          if (score(wj, z0, z1, z2) < cutc) continue;
          m = add(ws, z0, z1, z2, wj, m);
        }
      }
    }
    // on garde les états dont le score atteint KEEP x le meilleur, et au plus K d'entre eux
    const { b0, b1, b2, bw, sc, tmp } = ws;
    let best = 0.0;
    for (let i = 0; i < m; i++) { sc[i] = score(bw[i], b0[i], b1[i], b2[i]); if (sc[i] > best) best = sc[i]; }
    const floor = keep * best;
    let cnt = 0;
    for (let i = 0; i < m; i++) {
      if (sc[i] >= floor) {
        if (cnt < K) { a0[cnt] = b0[i]; a1[cnt] = b1[i]; a2[cnt] = b2[i]; w[cnt] = bw[i]; }
        cnt++;
      }
    }
    if (cnt <= K) n = cnt;
    else {
      let c = 0;
      for (let i = 0; i < m; i++) if (sc[i] >= floor) tmp[c++] = sc[i];
      const kth = kthLargest(tmp, cnt, K);
      n = 0;
      for (let i = 0; i < m; i++) if (sc[i] > kth) { a0[n] = b0[i]; a1[n] = b1[i]; a2[n] = b2[i]; w[n] = bw[i]; n++; }
      for (let i = 0; i < m && n < K; i++) if (sc[i] === kth) { a0[n] = b0[i]; a1[n] = b1[i]; a2[n] = b2[i]; w[n] = bw[i]; n++; }
    }
    if (trace) trace.push(n);
  }
  const P = ws.P; P.fill(0);
  for (let i = 0; i < n; i++) P[(a2[i] >>> LBIT) & 15] += w[i];
  return P;
}

// Décision et marge (min sur les 4 qubits de |p - 0,5|) à partir des 16 classes
export function decide(P, out, o) {
  let tot = 0.0;
  for (let c = 0; c < 16; c++) tot += P[c];
  let mm = 0.5;
  for (let k = 0; k < 4; k++) {
    let p1 = 0.0;
    for (let c = 0; c < 16; c++) if ((c >> k) & 1) p1 += P[c];
    out[o + k] = p1 > 0.5 * tot ? 1 : 0;
    mm = Math.min(mm, Math.abs(p1 / tot - 0.5));
  }
  return mm;
}

// Un tirage complet, cascade comprise. Renvoie le niveau atteint (1, 2 ou 3 ; 0 si aucun détecteur n'a sonné).
export function decodeShot(md, ws, s0, s1, s2, out, o) {
  out[o] = out[o + 1] = out[o + 2] = out[o + 3] = 0;
  if (!s0 && !s1 && !s2) return 0;
  for (let t = 0; t < TIERS.length; t++) {
    const mm = decide(beamOne(md, ws, s0, s1, s2, TIERS[t]), out, o);
    if (!(mm < TIERS[t][5])) return t + 1;
  }
  return TIERS.length;
}

// ───────── Échantillonneur : xoshiro128** amorcé par splitmix32 ─────────
// Chaque mécanisme se produit si un tirage de 32 bits est sous floor(p x 2^32).
// La base X utilise la graine, la base Z la graine + 1 (comme generate_data.py).
export function sampler(base, seed) {
  const M = base.mechanisms, n = M.length;
  const T = new Float64Array(n), d0 = new Uint32Array(n), d1 = new Uint32Array(n), d2 = new Uint32Array(n), ob = new Uint8Array(n);
  M.forEach(([p, dets, obs], j) => {
    T[j] = Math.floor(p * 4294967296);
    let a = 0, b = 0, c = 0;
    for (const d of dets) { if (d < 32) a ^= 1 << d; else if (d < 64) b ^= 1 << (d - 32); else c ^= 1 << (d - 64); }
    d0[j] = a >>> 0; d1[j] = b >>> 0; d2[j] = c >>> 0; ob[j] = obs;
  });
  let sm = seed >>> 0;
  const split = () => {
    sm = (sm + 0x9E3779B9) >>> 0;
    let z = sm; z = Math.imul(z ^ (z >>> 16), 0x85EBCA6B); z = Math.imul(z ^ (z >>> 13), 0xC2B2AE35);
    return (z ^ (z >>> 16)) >>> 0;
  };
  let x = split(), y = split(), z = split(), v = split();
  const rotl = (a, k) => (a << k) | (a >>> (32 - k));
  const next = () => {
    const r = Math.imul(rotl(Math.imul(y, 5), 7), 9) >>> 0, t = y << 9;
    z ^= x; v ^= y; y ^= z; x ^= v; z ^= t; v = rotl(v, 11);
    return r;
  };
  // remplit syn (3 mots par tirage) et obs (1 octet par tirage) pour `shots` tirages
  return function sample(shots, syn, obs) {
    for (let s = 0; s < shots; s++) {
      let a = 0, b = 0, c = 0, o = 0;
      for (let j = 0; j < n; j++) if (next() < T[j]) { a ^= d0[j]; b ^= d1[j]; c ^= d2[j]; o ^= ob[j]; }
      syn[3 * s] = a >>> 0; syn[3 * s + 1] = b >>> 0; syn[3 * s + 2] = c >>> 0; obs[s] = o;
    }
  };
}
