// Sculpte le Monument de la Renaissance hors du fil principal : la ville reste fluide pendant le calcul
import { sculpt } from './dakar_sculpt.js';
self.onmessage = e => { const r = sculpt(e.data.h); self.postMessage(r, [r.pos.buffer, r.nor.buffer, r.col.buffer, r.ind.buffer]); };
