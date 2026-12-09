// Rejouer : le décodeur de l'équipe FRode tourne dans le navigateur, sur 1 à 8 workers, et
// l'empreinte SHA-256 de ses réponses est comparée à celle du décodeur Python + Numba d'origine.
import { prepare, workspace, beamOne, decide, decodeShot, sampler, TIERS } from './qec/decoder.js';

const $ = s => document.querySelector(s);
const root = document.documentElement;
const lang = () => (root.dataset.lang === 'fr' ? 'fr' : 'en');
const t = (en, fr) => (lang() === 'fr' ? fr : en);
const num = (n, d = 0) => n.toLocaleString(lang() === 'fr' ? 'fr-FR' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = ms => new Promise(r => setTimeout(r, ms));

let MODEL = null, REF = { runs: [] };
const MD = {};
const HC = Math.max(1, Math.min(8, navigator.hardwareConcurrency || 2));
const W_OPTS = [1, 2, 4, 8].filter(w => w <= Math.max(2, HC));
const qp = new URLSearchParams(location.search);
const state = {
  shots: [1000, 2000, 10000].includes(+qp.get('shots')) ? +qp.get('shots') : 2000,
  workers: W_OPTS.includes(+qp.get('workers')) ? +qp.get('workers') : Math.min(4, W_OPTS[W_OPTS.length - 1]),
  busy: false, runs: [], last: null,
};
if (qp.has('seed') && /^\d+$/.test(qp.get('seed'))) $('#seed').value = Math.min(4294967295, +qp.get('seed'));

// ───────── Commandes ─────────
function seg(el, value, onPick) {
  el.querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.v == value);
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', b.dataset.v == value);
    b.onclick = () => { if (state.busy) return; seg(el, b.dataset.v, onPick); onPick(b.dataset.v); };
  });
}
$('#workers').innerHTML = W_OPTS.map(w => `<button type="button" data-v="${w}">${w}</button>`).join('');
seg($('#workers'), state.workers, v => { state.workers = +v; });
seg($('#shots'), state.shots, v => { state.shots = +v; paintIdle(); });
$('#seed-chips').addEventListener('click', e => { const b = e.target.closest('button'); if (b && !state.busy) { $('#seed').value = b.dataset.seed; paintIdle(); } });
$('#seed').addEventListener('input', paintIdle);
$('#seed').addEventListener('keydown', e => { if (e.key === 'Enter') run(); });
$('#run').addEventListener('click', run);
$('#fp').addEventListener('click', () => {
  if (!state.last) return;
  navigator.clipboard && navigator.clipboard.writeText(state.last.hex).then(() => toast(t('Fingerprint copied', 'Empreinte copiée')));
});
function seedVal() { const v = Math.floor(+$('#seed').value); return Number.isFinite(v) && v >= 0 ? Math.min(4294967295, v) : 13; }
function paintIdle() {
  if (state.busy) return;
  $('#st-of').textContent = '/ ' + num(2 * state.shots);
  $('#seed-chips').querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.seed === seedVal()));
}

let toastT;
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('show'), 1800); }

// ───────── Workers ─────────
const MODULE_WORKERS = (() => { let ok = false; try { new Worker('data:,', { get type() { ok = true; return 'module'; } }).terminate(); } catch (e) { /* rien */ } return ok; })();
const pool = [];
let jobSeq = 0;
function worker(i) {
  if (!pool[i]) {
    const w = new Worker(new URL('./qec/worker.js', import.meta.url), { type: 'module' });
    ['X', 'Z'].forEach(B => w.postMessage({ type: 'model', basis: B, base: MODEL.bases[B] }));
    pool[i] = w;
  }
  return pool[i];
}
// Décode n tirages (syn : 3 mots par tirage) sur W workers. Tirage s → worker s % W.
function decodeAll(B, syn, n, W, onProgress) {
  if (!MODULE_WORKERS) return decodeInline(B, syn, n, onProgress);
  return new Promise((resolve, reject) => {
    const out = new Uint8Array(4 * n), tiers = [0, 0, 0, 0], prog = new Array(W).fill(0), share = [];
    let left = W;
    for (let w = 0; w < W; w++) {
      const cnt = Math.ceil((n - w) / W), part = new Uint32Array(3 * cnt);
      for (let i = 0, s = w; s < n; i++, s += W) { part[3 * i] = syn[3 * s]; part[3 * i + 1] = syn[3 * s + 1]; part[3 * i + 2] = syn[3 * s + 2]; }
      share.push(cnt);
      const job = ++jobSeq, wk = worker(w);
      const onMsg = e => {
        const m = e.data; if (m.job !== job) return;
        if (m.type === 'progress') { prog[w] = m.done; onProgress(prog, share); return; }
        wk.removeEventListener('message', onMsg);
        for (let i = 0, s = w; s < n; i++, s += W) out.set(m.out.subarray(4 * i, 4 * i + 4), 4 * s);
        for (let k = 0; k < 4; k++) tiers[k] += m.tiers[k];
        prog[w] = cnt; onProgress(prog, share);
        if (--left === 0) resolve({ out, tiers });
      };
      wk.addEventListener('message', onMsg);
      wk.onerror = e => reject(e);
      wk.postMessage({ type: 'run', basis: B, job, syn: part }, [part.buffer]);
    }
  });
}
// Sans workers modules (vieux navigateurs) : sur le fil principal, par tranches
async function decodeInline(B, syn, n, onProgress) {
  const md = MD[B] || (MD[B] = prepare(MODEL.bases[B])), ws = workspace();
  const out = new Uint8Array(4 * n), tiers = [0, 0, 0, 0];
  let s = 0;
  while (s < n) {
    const t0 = performance.now();
    while (s < n && performance.now() - t0 < 40) { tiers[decodeShot(md, ws, syn[3 * s], syn[3 * s + 1], syn[3 * s + 2], out, 4 * s)]++; s++; }
    onProgress([s], [n]);
    await sleep(0);
  }
  return { out, tiers };
}

async function sha256(bytes) {
  if (!(crypto && crypto.subtle)) return null;
  const h = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(h), b => b.toString(16).padStart(2, '0')).join('');
}

// ───────── Une série ─────────
async function run() {
  if (state.busy || !MODEL) return;
  state.busy = true; document.body.classList.add('running');
  const seed = seedVal(), N = state.shots, W = MODULE_WORKERS ? state.workers : 1;
  $('#seed').value = seed; paintIdle();
  $('#run').disabled = true;
  $('#lab-state').innerHTML = `<span>${t('● decoding…', '● décodage…')}</span>`;
  $('#fp').textContent = '·'.repeat(64); $('#fp').classList.remove('done');
  $('#verdict').className = 'verdict mono'; $('#verdict').textContent = t('Decoding ' + num(2 * N) + ' shots on ' + W + ' worker' + (W > 1 ? 's' : '') + '…', 'Décodage de ' + num(2 * N) + ' tirages sur ' + W + ' worker' + (W > 1 ? 's' : '') + '…');
  ['#st-w', '#st-ler', '#st-t'].forEach(s => { $(s).textContent = '–'; });
  $('#st-wb').textContent = ''; $('#st-rate').textContent = '';
  $('#pool').innerHTML = Array.from({ length: W }, (_, i) => `<i><span class="mono">w${i + 1}</span><em><b style="width:0"></b></em></i>`).join('');
  paintCasc(null);

  const t0 = performance.now(), outs = [], tiers = [0, 0, 0, 0];
  let wrong = 0, doneBefore = 0;
  try {
    for (const [bi, B] of ['X', 'Z'].entries()) {
      const syn = new Uint32Array(3 * N), obs = new Uint8Array(N);
      sampler(MODEL.bases[B], (seed + bi) >>> 0)(N, syn, obs);
      const bars = $('#pool').children;
      const res = await decodeAll(B, syn, N, W, (prog, share) => {
        let d = 0;
        prog.forEach((p, w) => { d += p; if (bars[w]) bars[w].lastChild.firstChild.style.width = (100 * (bi * share[w] + p) / (2 * share[w])) + '%'; });
        const total = doneBefore + d, el = (performance.now() - t0) / 1000;
        $('#st-n').textContent = num(total);
        $('#st-t').textContent = num(el, 1) + ' s';
        $('#st-rate').textContent = num(total / Math.max(el, 1e-3)) + t(' shots/s', ' tirages/s');
      });
      doneBefore += N;
      for (let s = 0; s < N; s++) for (let k = 0; k < 4; k++) wrong += res.out[4 * s + k] !== ((obs[s] >> k) & 1);
      for (let k = 0; k < 4; k++) tiers[k] += res.tiers[k];
      outs.push(res.out);
      $('#st-w').textContent = num(wrong); $('#st-wb').textContent = t('of ', 'sur ') + num(4 * doneBefore) + ' bits';
      $('#st-ler').textContent = num(wrong / (4 * doneBefore), 4);
      paintCasc(tiers, doneBefore);
    }
  } catch (e) {
    console.error(e);
    $('#verdict').className = 'verdict mono bad';
    $('#verdict').textContent = t('The workers failed to start in this browser.', 'Les workers n’ont pas pu démarrer dans ce navigateur.');
    finish(); return;
  }
  const el = (performance.now() - t0) / 1000;
  $('#st-t').textContent = num(el, 2) + ' s';
  $('#st-rate').textContent = num(2 * N / el) + t(' shots/s', ' tirages/s');
  $('#st-wb').textContent = t('of ', 'sur ') + num(8 * N) + ' bits';

  const all = new Uint8Array(8 * N); all.set(outs[0], 0); all.set(outs[1], 4 * N);
  const hex = await sha256(all);
  const ref = REF.runs.find(r => r.seed === seed && r.shots === N);
  const twin = state.runs.find(r => r.seed === seed && r.shots === N && r.hex === hex);
  const r = { i: state.runs.length + 1, seed, shots: N, workers: W, time: el, hex, wrong, ref: ref ? (ref.sha256 === hex ? 'ok' : 'bad') : '', twin: twin ? twin.i : 0, twinW: twin ? twin.workers : 0 };
  state.runs.push(r); state.last = r;
  await revealHash(hex);
  paintVerdict(); paintLog();
  finish();
}
function finish() {
  state.busy = false; document.body.classList.remove('running');
  $('#run').disabled = false;
  $('#lab-state').innerHTML = `<span lang="en">● runs in your browser</span><span lang="fr">● tourne dans votre navigateur</span>`;
}

function paintCasc(tiers, n) {
  const rows = TIERS.map((tr, i) => {
    const reached = tiers ? tiers.slice(i + 1).reduce((a, b) => a + b, 0) : 0, pct = tiers && n ? 100 * reached / n : 0;
    return `<div class="c-row"><span class="mono k">${t('tier', 'niveau')} ${i + 1} · K = ${num(tr[0])}</span><span class="c-bar"><b style="width:${pct}%"></b></span><span class="mono v">${tiers ? num(pct, 1) + ' %' : '–'}</span></div>`;
  });
  $('#casc').innerHTML = rows.join('') + `<p class="mono c-note">${t('share of shots that reached each tier (the rest lit no detector)', 'part des tirages arrivés à chaque niveau (les autres n’ont allumé aucun détecteur)')}</p>`;
}

async function revealHash(hex) {
  const el = $('#fp');
  if (!hex) { el.textContent = t('SHA-256 unavailable (page not served over HTTPS)', 'SHA-256 indisponible (page hors HTTPS)'); return; }
  const grp = h => h.match(/.{8}/g).join(' ');
  if (reduce) { el.textContent = grp(hex); el.classList.add('done'); return; }
  const H = '0123456789abcdef';
  for (let f = 0; f <= 16; f++) {
    el.textContent = grp(Array.from(hex, (c, i) => (i < f * 4 ? c : H[(Math.random() * 16) | 0])).join(''));
    await sleep(28);
  }
  el.classList.add('done');
}

function paintVerdict() {
  const r = state.last; if (!r) return;
  const v = $('#verdict');
  if (!r.hex) { v.className = 'verdict mono'; v.textContent = ''; return; }
  if (r.ref === 'ok') {
    v.className = 'verdict mono ok';
    v.innerHTML = t(`✓ Identical, bit for bit, to the original Python + Numba decoder: same fingerprint, same ${num(r.wrong)} wrong bits. Change the number of workers and run again: it will not move.`,
      `✓ Identique, bit pour bit, au décodeur Python + Numba d'origine : même empreinte, mêmes ${num(r.wrong)} bits faux. Changez le nombre de workers et relancez : elle ne bougera pas.`);
  } else if (r.ref === 'bad') {
    v.className = 'verdict mono bad';
    v.innerHTML = t('✗ Different from the Python reference. That should never happen: please tell me which browser this was.', '✗ Différente de la référence Python. Ça ne devrait jamais arriver : dites-moi quel navigateur c’était.');
  } else if (r.twin) {
    v.className = 'verdict mono ok';
    v.innerHTML = t(`✓ Same fingerprint as run #${r.twin}` + (r.twinW !== r.workers ? `, with ${r.workers} worker${r.workers > 1 ? 's' : ''} instead of ${r.twinW}.` : '.'),
      `✓ Même empreinte que la série n° ${r.twin}` + (r.twinW !== r.workers ? `, avec ${r.workers} worker${r.workers > 1 ? 's' : ''} au lieu de ${r.twinW}.` : '.'));
  } else if (REF.runs.some(x => x.seed === r.seed)) {
    // the seed has a reference, only for other shot counts: say which, instead of claiming there is none
    const ns = REF.runs.filter(x => x.seed === r.seed).map(x => x.shots), en = ns.map(n => num(n)).join(' or '), fr = ns.map(n => num(n)).join(' ou ');
    v.className = 'verdict mono';
    v.innerHTML = t(`The Python reference for seed ${r.seed} was computed at ${en} shots per basis, not this count: pick ${en} to compare. Change the number of workers and run again: the fingerprint will not move.`,
      `La référence Python de la graine ${r.seed} a été calculée à ${fr} tirages par base, pas à ce nombre : choisissez ${fr} pour comparer. Changez le nombre de workers et relancez : l’empreinte ne bougera pas.`);
  } else {
    v.className = 'verdict mono';
    v.innerHTML = t('No Python reference for this seed (only 13, 92 and 2026 have one). Change the number of workers and run again: the fingerprint will not move.',
      'Pas de référence Python pour cette graine (seules 13, 92 et 2026 en ont une). Changez le nombre de workers et relancez : l’empreinte ne bougera pas.');
  }
}
function paintLog() {
  if (!state.runs.length) return;
  $('#log').hidden = false;
  $('#log-rows').innerHTML = state.runs.slice().reverse().map(r => {
    const mark = r.ref === 'ok' ? t('= Python ✓', '= Python ✓') : r.ref === 'bad' ? '≠ Python ✗' : r.twin ? '= #' + r.twin + ' ✓' : '';
    return `<tr><td>${r.i}</td><td>${r.seed}</td><td>${num(2 * r.shots)}</td><td>${r.workers}</td><td>${num(r.time, 2)} s</td><td class="h">${r.hex ? r.hex.slice(0, 16) + '…' : '–'}</td><td class="m ${r.ref === 'bad' ? 'bad' : 'ok'}">${mark}</td></tr>`;
  }).join('');
}

// ───────── Un tirage au ralenti ─────────
const SL = { basis: 'X', shots: {}, idx: 0, cand: {}, anim: 0, played: false };
const SLN = 600;   // tirages candidats par base (graine 13)
function slData(B) {
  if (!SL.shots[B]) {
    const syn = new Uint32Array(3 * SLN), obs = new Uint8Array(SLN);
    sampler(MODEL.bases[B], B === 'X' ? 13 : 14)(SLN, syn, obs);
    const cand = [];
    const pc = x => { let c = 0; while (x) { x &= x - 1; c++; } return c; };
    for (let s = 0; s < SLN; s++) { const f = pc(syn[3 * s]) + pc(syn[3 * s + 1]) + pc(syn[3 * s + 2] & 63); if (f >= 4 && f <= 12) cand.push(s); }
    SL.shots[B] = { syn, obs, cand };
  }
  return SL.shots[B];
}
// Décode un tirage en gardant la trace du faisceau à chaque niveau de la cascade
function slDecode(B, s) {
  const md = MD[B] || (MD[B] = prepare(MODEL.bases[B])), ws = workspace(), D = slData(B);
  const s0 = D.syn[3 * s], s1 = D.syn[3 * s + 1], s2 = D.syn[3 * s + 2], out = new Uint8Array(4), traces = [];
  let P = null, margin = 0;
  for (let k = 0; k < TIERS.length; k++) {
    const tr = []; P = beamOne(md, ws, s0, s1, s2, TIERS[k], tr).slice(); traces.push(tr);
    margin = decide(P, out, 0);
    if (!(margin < TIERS[k][5])) break;
  }
  const fired = [];
  for (let d = 0; d < 70; d++) if ((d < 32 ? (s0 >>> d) : d < 64 ? (s1 >>> (d - 32)) : (s2 >>> (d - 64))) & 1) fired.push(d);
  return { s, fired, traces, P, out, truth: D.obs[s], margin };
}
function slPick(B, from) {
  const D = slData(B);
  // Premier affichage : un tirage où le décodeur a hésité (niveau 2 ou plus), c'est plus parlant
  if (from == null) {
    for (let i = 0; i < Math.min(D.cand.length, 80); i++) { const r = slDecode(B, D.cand[i]); if (r.traces.length > 1 && r.out.every((v, k) => v === ((r.truth >> k) & 1))) { SL.idx = i; return r; } }
    SL.idx = 0;
  } else SL.idx = (from + 1) % D.cand.length;
  return slDecode(B, D.cand[SL.idx]);
}

const SVGNS = 'http://www.w3.org/2000/svg';
function slGridLayout() {
  const narrow = $('#sl-grid').parentElement.clientWidth < 560, cols = narrow ? 3 : 6, cell = 15, pad = 10, slice = 5 * cell + 2 * pad, gap = 14;
  return { cols, cell, pad, slice, gap, w: cols * slice + (cols - 1) * gap, h: Math.ceil(6 / cols) * (slice + 18) };
}
function slDraw(r, cursor) {
  const B = SL.basis, co = MODEL.bases[B].coords, L = slGridLayout(), svg = $('#sl-grid');
  svg.setAttribute('viewBox', `0 0 ${L.w} ${L.h}`);
  const fired = new Set(r.fired), pos = new Set(co.map(c => c[0] + ',' + c[1]));
  let h = '';
  for (let ts = 0; ts < 6; ts++) {
    const ox = (ts % L.cols) * (L.slice + L.gap), oy = Math.floor(ts / L.cols) * (L.slice + 18);
    h += `<rect class="sl-frame" x="${ox}" y="${oy}" width="${L.slice}" height="${L.slice}" rx="10"/><text class="sl-t" x="${ox + L.slice / 2}" y="${oy + L.slice + 13}">t = ${ts}</text>`;
    pos.forEach(p => { const [x, y] = p.split(',').map(Number); h += `<circle class="sl-q" cx="${ox + L.pad + x * L.cell}" cy="${oy + L.pad + y * L.cell}" r="2"/>`; });
  }
  co.forEach((c, d) => {
    const ts = c[2], ox = (ts % L.cols) * (L.slice + L.gap), oy = Math.floor(ts / L.cols) * (L.slice + 18);
    const cx = ox + L.pad + c[0] * L.cell, cy = oy + L.pad + c[1] * L.cell;
    const cls = fired.has(d) ? (d < cursor ? 'sl-d done' : 'sl-d on') : 'sl-d';
    h += `<circle class="${cls}${d === Math.floor(cursor) ? ' cur' : ''}" cx="${cx}" cy="${cy}" r="${fired.has(d) ? 5.2 : 3.6}"/>`;
  });
  svg.innerHTML = h;
  slBeam(r, cursor);
}
function slBeam(r, cursor) {
  const svg = $('#sl-beam'), W = 560, H = 210, l = 40, rt = 64, tp = 12, bt = 26;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const X = d => l + (W - l - rt) * d / 69, maxK = TIERS[r.traces.length - 1][0];
  const Y = v => tp + (H - tp - bt) * (1 - Math.log10(Math.max(1, v)) / Math.log10(maxK));
  let h = '';
  [1, 10, 100, 1000].filter(v => v <= maxK).concat([maxK]).forEach(v => { h += `<line class="sl-gl" x1="${l}" x2="${W - rt}" y1="${Y(v)}" y2="${Y(v)}"/><text class="sl-ax" x="${l - 6}" y="${Y(v) + 3}">${num(v)}</text>`; });
  r.fired.forEach(d => { h += `<line class="sl-tick${d < cursor ? ' done' : ''}" x1="${X(d)}" x2="${X(d)}" y1="${H - bt + 4}" y2="${H - bt + 12}"/>`; });
  h += `<text class="sl-ax" x="${l}" y="${H - 1}" text-anchor="start">${t('detector 0', 'détecteur 0')}</text><text class="sl-ax" x="${W - rt}" y="${H - 1}">69</text>`;
  const ncur = Math.max(0, Math.min(70, Math.ceil(cursor)));
  r.traces.forEach((tr, k) => {
    const pts = tr.slice(0, ncur).map((v, d) => `${X(d).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
    if (pts) h += `<polyline class="sl-line t${k + 1}${k === r.traces.length - 1 ? ' last' : ''}" points="${pts}"/>`;
  });
  // étiquettes K = … au bout de chaque courbe, écartées si elles se touchent
  if (ncur >= 70) {
    let prev = Infinity;
    r.traces.map((tr, k) => ({ k, y: Y(tr[69]) })).sort((a, b) => b.y - a.y).forEach(o => {
      const y = Math.min(o.y + 4, prev - 14); prev = y;
      h += `<text class="sl-lab t${o.k + 1}" x="${W - rt + 6}" y="${y}">K = ${num(TIERS[o.k][0])}</text>`;
    });
  }
  if (cursor < 70) h += `<line class="sl-cur" x1="${X(Math.min(69, cursor))}" x2="${X(Math.min(69, cursor))}" y1="${tp}" y2="${H - bt}"/>`;
  svg.innerHTML = h;
}
function slOut(r, show) {
  const tot = r.P.reduce((a, b) => a + b, 0);
  $('#sl-classes').innerHTML = Array.from(r.P, (p, c) => {
    const f = p / tot, bits = [0, 1, 2, 3].map(k => (c >> k) & 1).join('');
    return `<i class="${c === r.truth ? 'truth' : ''}" title="${bits} · ${f.toExponential(2)}"><b style="height:${show ? Math.max(1.5, 100 * f) : 0}%"></b><span>${bits}</span></i>`;
  }).join('');
  $('#sl-qubits').innerHTML = `<li class="hd in"><span>${t('logical qubit', 'qubit logique')}</span><span>P(${t('flipped', 'retourné')})</span><span>${t('answer', 'réponse')}</span><span>${t('truth', 'vérité')}</span></li>` + [0, 1, 2, 3].map(k => {
    let p1 = 0; for (let c = 0; c < 16; c++) if ((c >> k) & 1) p1 += r.P[c];
    const pr = p1 / tot, tr = (r.truth >> k) & 1, ok = r.out[k] === tr;
    return `<li class="${show ? 'in' : ''} ${ok ? 'ok' : 'bad'}"><span>${k + 1}</span><span>${num(pr, pr < 0.001 && pr > 0 ? 4 : 3)}</span><span>${r.out[k]}</span><span>${tr} ${ok ? '✓' : '✗'}</span></li>`;
  }).join('');
}
function slTitle(r) {
  $('#sl-title').textContent = t(`basis ${SL.basis} · shot ${r.s} · ${r.fired.length} detectors lit`, `base ${SL.basis} · tirage ${r.s} · ${r.fired.length} détecteurs allumés`);
  const last = r.traces.length;
  $('#sl-tier').textContent = last > 1 ? t(`unsure → tier ${last} (K = ${num(TIERS[last - 1][0])})`, `hésite → niveau ${last} (K = ${num(TIERS[last - 1][0])})`) : t('sure at tier 1 (K = 200)', 'sûr au niveau 1 (K = 200)');
}
function slPlay() {
  const r = SL.cur; if (!r) return;
  cancelAnimationFrame(SL.anim); slTitle(r); slOut(r, false);
  if (reduce) { slDraw(r, 70); slOut(r, true); return; }
  const t0 = performance.now(), DUR = 3600;
  const step = now => {
    const c = Math.min(70, 70 * (now - t0) / DUR);
    slDraw(r, c);
    if (c < 70) SL.anim = requestAnimationFrame(step); else slOut(r, true);
  };
  SL.anim = requestAnimationFrame(step);
}
function slShow(from) { SL.cur = slPick(SL.basis, from); slPlay(); }
$('#sl-play').addEventListener('click', slPlay);
$('#sl-next').addEventListener('click', () => slShow(SL.idx));
seg($('#sl-basis'), SL.basis, v => { SL.basis = v; slShow(); });
addEventListener('resize', () => { if (SL.cur) slDraw(SL.cur, 70); });

// ───────── Langue ─────────
document.querySelectorAll('[data-lang-toggle]').forEach(b => b.addEventListener('click', () => setTimeout(() => {
  paintIdle(); paintVerdict(); paintLog();
  if (state.last) { $('#st-w').textContent = num(state.last.wrong); $('#st-ler').textContent = num(state.last.wrong / (8 * state.last.shots), 4); }
  if (SL.cur) { slTitle(SL.cur); slDraw(SL.cur, 70); slOut(SL.cur, true); }
}, 0)));

// ───────── Démarrage ─────────
paintIdle(); paintCasc(null);
Promise.all([fetch('qec/model.json').then(r => r.json()), fetch('qec/reference.json').then(r => r.json()).catch(() => ({ runs: [] }))]).then(([m, ref]) => {
  MODEL = m; REF = ref;
  $('#run').disabled = false;
  if (!MODULE_WORKERS) { $('#workers').innerHTML = '<button type="button" class="on" data-v="1">1</button>'; state.workers = 1; }
  // Le ralenti démarre quand on arrive dessus
  const io = new IntersectionObserver(es => {
    if (es.some(e => e.isIntersecting) && !SL.played) { SL.played = true; slShow(); io.disconnect(); }
  }, { threshold: 0.35 });
  io.observe($('.slow-box'));
}).catch(e => {
  console.error(e);
  $('#verdict').className = 'verdict mono bad';
  $('#verdict').textContent = t('Could not load the error model.', 'Impossible de charger le modèle d’erreurs.');
});
