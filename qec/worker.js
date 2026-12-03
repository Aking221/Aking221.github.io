// Un worker décode sa part des tirages. Il ne sait pas combien d'autres travaillent avec lui :
// chaque tirage se décode seul, donc la sortie ne dépend pas du découpage.
import { prepare, workspace, decodeShot } from './decoder.js';

const models = {}, ws = workspace();
self.onmessage = e => {
  const m = e.data;
  if (m.type === 'model') { models[m.basis] = prepare(m.base); return; }
  if (m.type === 'run') {
    const md = models[m.basis], n = m.syn.length / 3, out = new Uint8Array(4 * n), tiers = new Uint32Array(4);
    let last = performance.now();
    for (let s = 0; s < n; s++) {
      tiers[decodeShot(md, ws, m.syn[3 * s], m.syn[3 * s + 1], m.syn[3 * s + 2], out, 4 * s)]++;
      const now = performance.now();
      if (now - last > 80) { last = now; self.postMessage({ type: 'progress', job: m.job, done: s + 1 }); }
    }
    self.postMessage({ type: 'done', job: m.job, out, tiers }, [out.buffer]);
  }
};
