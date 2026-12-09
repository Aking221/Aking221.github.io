// Le monde 3D : le vrai Dakar, des Almadies à Fann, de l'heure dorée à la nuit.
// Données : OpenStreetMap (ODbL, © OpenStreetMap contributors), extrait du 8 décembre 2026, préparé par tools/dakar/make_city.py.
//   Mesuré : emprises des bâtiments, rues et leur revêtement, côte, plages, espaces verts ; hauteurs là où OSM les donne.
//   Estimé (et dit comme tel) : les autres hauteurs ; des maisons basses le long des vraies rues là où OSM n'a pas encore de bâtiment ;
//   le relief des deux Mamelles.
// Ciel : « Belfast Sunset (Pure Sky) », Poly Haven (CC0). Monument : modèle de dobidomb (Sketchfab, CC BY 4.0).
// Chaque chapitre a son lieu, un repère réel de la ville. world.html gère l'interface ; ce module expose window.World et émet des événements.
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
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches || root.classList.contains('static');   // static: the visitor chose reduced motion in the settings
const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));
const lang = () => root.dataset.lang === 'fr' ? 'fr' : 'en';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const QP = (new URLSearchParams(location.search).get('q') || (() => { try { const q = localStorage.getItem('quality'); return q === 'high' || q === 'low' ? q : ''; } catch (e) { return ''; } })()).replace(/[^a-z]/g, '') || null;
const PERFN = Math.max(10, +new URLSearchParams(location.search).get('perfwin') || 45);
const MOBILE = innerWidth <= 980;

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}

/* ───────────────────────── Le plan ─────────────────────────
   Mètres, origine au Monument de la Renaissance : x vers l'est, z vers le sud, y vers le haut ; la mer est à 0.
   En décembre, le soleil se couche à l'ouest-sud-ouest, sur l'Atlantique. */
const WATER_Y = 0;
const SUN_AZ = V(-0.906, 0, 0.423).normalize();
const MOON_DIR = V(0.45, 0.62, -0.64).normalize();
const SKY_U = 0.6045;   // où se trouve le soleil dans tex/sky_sunset.jpg (tools/dakar/make_sky.py)

// Lieux : id et ordre identiques à world.html (touches 1–7). Positions OSM (data/dakar/city.json, « marks ») ; l'Atelier est à Rennes, aux Champs Libres.
// view : cible à y mètres au-dessus du sol, rayon, cap (0 = caméra au sud), inclinaison.
const PLACES = [
  { id: 'me', color: '#e07b2e', pos: [0, 0], lh: 66, hr: 34,
    en: 'Abdou', fr: 'Abdou', ken: 'who I am', kfr: 'qui je suis',
    card: { en: 'The Monument', fr: 'Le Monument', sen: 'Mamelles · who I am', sfr: 'Mamelles · qui je suis' },
    view: { y: 34, r: 230, theta: -0.62, phi: 1.3 } },
  { id: 'ovh', color: '#4f8fd8', pos: [-851, -541], lh: 64, hr: 30,
    en: 'OVHcloud', fr: 'OVHcloud', ken: 'now · 2026 — 27', kfr: "aujourd'hui · 2026 — 27",
    card: { en: 'OVHcloud', fr: 'OVHcloud', sen: 'apprenticeship · 2026 — 27', sfr: 'alternance · 2026 — 27' },
    view: { y: 30, r: 260, theta: -0.9, phi: 1.22 } },
  { id: 'quests', color: '#8a6cc0', pos: [4250, 70], lh: 30, hr: 40,
    en: 'Projects', fr: 'Projets', ken: 'what I build', kfr: 'ce que je construis',
    card: { en: 'The Workshop', fr: "L'Atelier", sen: 'Rennes · six projects, each one a link', sfr: 'Rennes · six projets, chacun un lien' },
    view: { y: 8, r: 210, theta: -0.5, phi: 1.12 } },
  { id: 'arena', color: '#d6a23e', pos: [444, -735], lh: 24, hr: 50,
    en: 'Hackathons', fr: 'Hackathons', ken: 'two podiums', kfr: 'deux podiums',
    card: { en: 'The Arena', fr: "L'Arène", sen: 'Élysée · 3rd prize   QEC · 3rd of 92', sfr: 'Élysée · 3e prix   QEC · 3e sur 92' },
    view: { y: 6, r: 240, theta: -0.35, phi: 1.02 } },
  { id: 'journey', color: '#d9734e', pos: [-742, -180], lh: 44, hr: 30,
    en: 'Dakar → Rennes', fr: 'Dakar → Rennes', ken: 'the path', kfr: 'le parcours',
    card: { en: 'The Lighthouse', fr: 'Le Phare', sen: 'Dakar → Rennes · ≈ 4,000 km', sfr: 'Dakar → Rennes · ≈ 4 000 km' },
    view: { y: 18, r: 220, theta: -1.15, phi: 1.24 } },
  { id: 'offduty', color: '#d65f5a', pos: [449, 802], lh: 16, hr: 40,
    en: 'Discipline', fr: 'Discipline', ken: 'gym · running · football', kfr: 'muscu · course · foot',
    card: { en: 'The Beach', fr: 'La Plage', sen: 'gym · running · football', sfr: 'muscu · course · foot' },
    view: { y: 4, r: 230, theta: 0.25, phi: 1.2 } },
  { id: 'contact', color: '#3f9f78', pos: [689, 1324], lh: 18, hr: 34,
    en: 'Contact', fr: 'Contact', ken: 'next chapter', kfr: 'prochain chapitre',
    card: { en: 'The Corniche', fr: 'La Corniche', sen: 'open to work · 09/2027', sfr: 'dispo en CDI · 09/2027' },
    view: { y: 6, r: 220, theta: -0.45, phi: 1.26 } }
];

/* Heures : dorée, bleue, nuit (couleurs sRGB, converties en linéaire par THREE.Color).
   photo : part du ciel photographié ; photoI : son intensité. */
const TOD = [
  { clock: '18:47', en: 'golden hour', fr: 'heure dorée', elev: 0.035, sunC: '#ffc08c', sunI: 6.2, top: '#4f63b8', mid: '#b896c8', hor: '#e9c6b6', glow: '#ffc06a',
    fogA: '#b3aec4', fogS: '#ffd6b0', fogD: 0.00018, hemiS: '#a9b8ea', hemiG: '#7a6a58', hemiI: 0.55, env: 1.05, exp: 1.0, win: 0.0, lights: 0.0, lamp: 0.0, cLit: '#ffa07e', cDark: '#8a5fa6', stars: 0, rays: 1, photo: 1, photoI: 0.36 },
  { clock: '19:36', en: 'blue hour', fr: 'heure bleue', elev: -0.03, sunC: '#ff7f86', sunI: 1.1, top: '#120f45', mid: '#6d3a92', hor: '#ff6f8e', glow: '#ff7f7a',
    fogA: '#6d4a8a', fogS: '#ff7c9c', fogD: 0.0003, hemiS: '#6c76c4', hemiG: '#382a38', hemiI: 0.35, env: 0.6, exp: 1.25, win: 1.6, lights: 1.6, lamp: 1.0, cLit: '#ff7fa4', cDark: '#3a2c78', stars: 0.25, rays: 0.25, photo: 0.35, photoI: 0.08 },
  { clock: '22:15', en: 'night', fr: 'nuit', elev: -0.3, sunC: '#9db5ff', sunI: 0.6, top: '#04031a', mid: '#160f3e', hor: '#3a1d5e', glow: '#5a2a7a',
    fogA: '#22163f', fogS: '#3a1f58', fogD: 0.0003, hemiS: '#3c4c90', hemiG: '#120e16', hemiI: 0.4, env: 0.45, exp: 1.5, win: 2.6, lights: 3.0, lamp: 1.8, cLit: '#2a2c52', cDark: '#0b0e20', stars: 1, rays: 0, photo: 0, photoI: 0 }
];

if (!hasWebGL()) emit('world:unavailable');
else {
  emit('world:progress', 45);   // moteur 3D et modules téléchargés
  const data = loadCity();
  (document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) : Promise.resolve())
    .then(() => data)
    // on laisse l'écran afficher l'étape avant la construction, qui bloque le fil
    .then(d => { emit('world:progress', 70); return new Promise(r => requestAnimationFrame(() => setTimeout(() => r(d), 0))); })
    .then(d => { try { start(d); } catch (e) { console.error(e); emit('world:unavailable'); } })
    .catch(e => { console.error(e); emit('world:unavailable'); });
}

/* Les deux cartes sont coupées autour des lieux de l'histoire, avec une marge : ce qui est loin ne sert qu'à charger la machine.
   Le sol hors de la découpe glisse sous la mer sur 160 m, et tout ce qui s'y trouvait (bâtiments, rues, arbres, parcs) est retiré. */
const KEEP = [[-1100, 1250, -950, 1450], [1250, 2500, -700, 50], [2500, 2700, -700, 50], [2700, 4500, -800, 350]];   // Dakar, la rue vers la couture, la couture, Rennes (x0, x1, z0, z1, en m)
const HOUSE_AT = [300.1, 508.7, -1.603];   // la maison : un autre quartier de Dakar, pas la vraie adresse ; façade vers la rue
const outside = (x, z) => { let d = Infinity; for (const [a, b, c, e] of KEEP) d = Math.min(d, Math.hypot(Math.max(a - x, 0, x - b), Math.max(c - z, 0, z - e))); return d; };
function cropCity(city, h, land, W, H) {
  const hm = city.height;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = outside(hm.x0 + i * hm.res, hm.z0 + j * hm.res); if (o <= 0) continue;
    const k = j * W + i, f = Math.min(1, o / 160), s = f * f * (3 - 2 * f);
    h[k] = h[k] * (1 - s) + Math.min(h[k], -12) * s; if (h[k] < 0) land[k] = 0;
  }
  const inP = (x, z) => outside(x, z) <= 0;
  city.buildings = city.buildings.filter(b => { const p = unpack(b, 4, 4); let x = 0, z = 0; p.forEach(q => { x += q[0]; z += q[1]; }); x /= p.length; z /= p.length; return inP(x, z) && Math.hypot(x - HOUSE_AT[0], z - HOUSE_AT[1]) > 9; });
  // trees are stored as steps from one tree to the next: decode, keep, encode again
  const t = city.trees, kt = []; let tx = 0, tz = 0, px = 0, pz = 0;
  for (let i = 0; i < t.length; i += 3) {
    tx = i ? tx + t[i] : t[0]; tz = i ? tz + t[i + 1] : t[1];
    if (!inP(tx, tz)) continue;
    if (kt.length) kt.push(tx - px, tz - pz, t[i + 2]); else kt.push(tx, tz, t[i + 2]);
    px = tx; pz = tz;
  }
  city.trees = kt;
  // a street that leaves the cut keeps only its pieces inside, each re-encoded as its own street (same header, absolute start, deltas)
  const roads = [];
  city.roads.forEach(r => {
    let x = r[3], z = r[4], run = [];
    const flush = () => { if (run.length >= 2) { const o = [r[0], r[1], r[2], run[0][0], run[0][1]]; for (let k = 1; k < run.length; k++) o.push(run[k][0] - run[k - 1][0], run[k][1] - run[k - 1][1]); roads.push(o); } run = []; };
    for (let k = 3; k < r.length; k += 2) { if (k > 3) { x += r[k]; z += r[k + 1]; } if (inP(x / 4, z / 4)) run.push([x, z]); else flush(); }
    flush();
  });
  city.roads = roads;
  for (const k in city.areas) city.areas[k] = city.areas[k].filter(f => inP(f[0] / 2, f[1] / 2));
}

/* La ville réelle : plan (JSON) et relief (PNG 16 bits) */
async function loadCity() {
  const [city, img] = await Promise.all([
    fetch('data/dakar/city.json').then(r => { if (!r.ok) throw new Error('city.json ' + r.status); return r.json(); }),
    fetch('data/dakar/height.png').then(r => r.blob()).then(b => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }))
  ]);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0);
  const px = x.getImageData(0, 0, img.width, img.height).data, n = img.width * img.height;
  const h = new Float32Array(n), land = new Uint8Array(n);
  for (let i = 0; i < n; i++) { h[i] = (px[i * 4] * 256 + px[i * 4 + 1]) / 100 - 20; land[i] = px[i * 4 + 2] > 127 ? 1 : 0; }
  cropCity(city, h, land, img.width, img.height);
  // passants (facultatif : sans eux la ville reste debout)
  let humans = null;
  try {
    const tl = new THREE.TextureLoader(), tex = u => new Promise((ok, ko) => tl.load(u, t => { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; ok(t); }, undefined, ko));
    humans = await Promise.all([fetch('models/humans/man.bin').then(r => r.arrayBuffer()), fetch('models/humans/woman.bin').then(r => r.arrayBuffer()), tex('models/humans/man_skin.webp'), tex('models/humans/woman_skin.webp')]);
  } catch (e) { console.warn('humans', e); }
  return { city, h, land, W: img.width, H: img.height, humans };
}

/* ───────────────────────── Outils ───────────────────────── */
let seed = 11;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const col = c => new THREE.Color(c);
// coordonnées compactes de city.json : un point absolu puis des écarts, en 1/q mètre
function unpack(a, i0, q) {
  const pts = []; let x = a[i0], z = a[i0 + 1]; pts.push([x / q, z / q]);
  for (let k = i0 + 2; k < a.length; k += 2) { x += a[k]; z += a[k + 1]; pts.push([x / q, z / q]); }
  return pts;
}

// Fusion de géométries déjà placées, avec une couleur par morceau
function merge(parts) {
  const geos = parts.map(p => (p.g.index ? p.g.toNonIndexed() : p.g));
  let n = 0; geos.forEach(g => { n += g.attributes.position.count; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), cl = new Float32Array(n * 3);
  let o = 0;
  geos.forEach((g, i) => {
    const c = parts[i].c || col('#ffffff');
    if (!g.attributes.normal) g.computeVertexNormals();
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    for (let k = 0; k < g.attributes.position.count; k++) cl.set([c.r, c.g, c.b], (o + k) * 3);
    o += g.attributes.position.count;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
  return g;
}
const at = (g, x, y, z, ry = 0, rx = 0, rz = 0) => { g.rotateX(rx); g.rotateZ(rz); g.rotateY(ry); g.translate(x, y, z); return g; };

function photoTex(name, o = {}) {
  const t = new THREE.TextureLoader().load('tex/' + name + (o.ext || '.webp'));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (!name.endsWith('_n') && !o.linear) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function canvasTex(w, h, draw, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = o.linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.anisotropy = 8;
  if (o.repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function softTexture() {
  return canvasTex(128, 128, x => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
}
const GLSL_NOISE = `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }`;
const FS_VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

/* ───────────────────────── Scène ───────────────────────── */
function start(D) {
  const CITY = D.city, [X0, X1, Z0, Z1] = CITY.box, HM = CITY.height, MK = CITY.marks;
  const mobile = () => innerWidth <= 980;
  let Q = QP === 'high' || QP === 'mid' || QP === 'low' ? QP : (MOBILE ? 'mid' : 'high');
  let qLock = !!QP;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // Puce graphique intégrée (portables, téléphones) : on part du niveau bas, la qualité adaptative fera le reste
  const GPU = (() => { try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch (e) { return ''; } })();
  if (!QP && /intel|uhd|iris|mali|adreno|powervr|swiftshader|llvmpipe|basic render/i.test(GPU)) Q = 'low';
  let scale = 1;  // baisse si la machine peine encore au niveau bas
  // never under 0.85 of a CSS pixel: below that a phone (3 screen pixels per CSS pixel) shows big blocks
  const PR = () => Math.max(Math.min(devicePixelRatio || 1, 1) * 0.85, Math.min(devicePixelRatio || 1, Q === 'high' ? 1.6 : Q === 'mid' ? 1.25 : 1) * scale);
  renderer.setPixelRatio(PR());
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const msaa = Q !== 'low';

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 2, 24000);

  /* Le relief : grille de 8 m (bilinéaire), prolongée au bord */
  const groundAt = (x, z) => {
    const fx = THREE.MathUtils.clamp((x - HM.x0) / HM.res, 0, D.W - 1.001), fz = THREE.MathUtils.clamp((z - HM.z0) / HM.res, 0, D.H - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, k = j * D.W + i, h = D.h;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + D.W] * (1 - u) + h[k + D.W + 1] * u) * v;
  };
  PLACES.forEach(n => { n.y = Math.max(groundAt(n.pos[0], n.pos[1]), WATER_Y); });

  /* État de l'heure (0 dorée → 1 bleue → 2 nuit) */
  const S = {
    sunDir: V(0, 1, 0), sunC: col('#fff'), top: col('#000'), mid: col('#000'), hor: col('#000'), glow: col('#000'), fogA: col('#000'), fogS: col('#000'),
    hemiS: col('#000'), hemiG: col('#000'), cLit: col('#000'), cDark: col('#000'), sunI: 1, hemiI: 1, env: 1, exp: 1, win: 1, lights: 1, lamp: 0, stars: 0, rays: 1, fogD: 0.002, elev: 0.1, night: 0, photo: 1, photoI: 0.4
  };
  let tod = 0, todGoal = 0;
  const lerpC = (o, a, b, t) => o.copy(col(a)).lerp(col(b), t);
  function applyTod(v) {
    const i = Math.min(1, Math.floor(v)), t = v - i, A = TOD[i], B = TOD[i + 1];
    ['sunC', 'top', 'mid', 'hor', 'glow', 'fogA', 'fogS', 'hemiS', 'hemiG', 'cLit', 'cDark'].forEach(k => lerpC(S[k], A[k], B[k], t));
    ['sunI', 'hemiI', 'env', 'exp', 'win', 'lights', 'lamp', 'stars', 'rays', 'fogD', 'elev', 'photo', 'photoI'].forEach(k => { S[k] = A[k] + (B[k] - A[k]) * t; });
    S.night = THREE.MathUtils.clamp(v / 2, 0, 1);
    const e = S.elev;
    S.sunDir.set(SUN_AZ.x * Math.cos(e), Math.sin(e), SUN_AZ.z * Math.cos(e)).normalize();
  }
  applyTod(0);

  /* Ciel : la photo HDR du coucher de soleil (relue depuis le JPEG), puis un dégradé, des étoiles et la lune quand la nuit tombe */
  const skyPhoto = new THREE.TextureLoader().load('tex/sky_sunset.jpg');
  skyPhoto.colorSpace = THREE.NoColorSpace; skyPhoto.generateMipmaps = false; skyPhoto.minFilter = THREE.LinearFilter; skyPhoto.wrapS = THREE.RepeatWrapping;
  const skyU = { uTime: { value: 0 }, uSun: { value: S.sunDir }, uTop: { value: S.top }, uMid: { value: S.mid }, uHor: { value: S.hor }, uGlow: { value: S.glow },
    uCLit: { value: S.cLit }, uCDark: { value: S.cDark }, uStars: { value: 0 }, uMoon: { value: MOON_DIR },
    tPhoto: { value: skyPhoto }, uPhoto: { value: 1 }, uPhotoI: { value: 0.4 }, uSkyOff: { value: SKY_U - Math.atan2(SUN_AZ.z, SUN_AZ.x) / (Math.PI * 2) } };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: GLSL_NOISE + `
      varying vec3 vP; uniform float uTime, uStars, uPhoto, uPhotoI, uSkyOff; uniform vec3 uSun, uTop, uMid, uHor, uGlow, uCLit, uCDark, uMoon; uniform sampler2D tPhoto;
      void main(){
        vec3 d = normalize(vP); float h = d.y, sd = max(dot(d, uSun), 0.0);
        vec3 c = mix(uHor, uMid, smoothstep(0.0, 0.3, h));
        c = mix(c, uTop, smoothstep(0.22, 0.95, h));
        float az = max(dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.0);
        c += uGlow * pow(az, 6.0) * (1.0 - smoothstep(0.0, 0.42, h)) * 0.85;
        vec2 q = d.xz / (h + 0.09);
        float cl = fbm(q * vec2(0.36, 1.1) + vec2(uTime * 0.003, 0.0)) + 0.35 * fbm(q * 3.0 - uTime * 0.002);
        cl = smoothstep(0.75, 1.1, cl) * smoothstep(0.01, 0.07, h) * smoothstep(0.55, 0.1, h);
        vec3 cc = mix(uCLit, uCDark, smoothstep(0.03, 0.35, h)) + uGlow * pow(az, 4.0) * 0.6;
        c = mix(c, cc, cl * 0.85);
        if (uPhoto > 0.0) {
          float e = asin(clamp(h, -1.0, 1.0)) * 57.29578;
          vec2 st = vec2(fract(atan(d.z, d.x) / 6.2831853 + uSkyOff), clamp((e + 6.0) / 96.0, 0.003, 0.997));
          vec3 x = texture2D(tPhoto, st).rgb;
          vec3 ph = -log(max(vec3(1.0) - x, vec3(0.004))) / 0.35 * uPhotoI;
          c = mix(c, ph, uPhoto);
        }
        float vis = smoothstep(-0.035, 0.01, uSun.y);
        c += uGlow * (pow(sd, 1600.0) * 60.0 + pow(sd, 120.0) * 1.2 * (1.0 - uPhoto * 0.6) + pow(sd, 10.0) * 0.15 * (1.0 - uPhoto)) * vis;
        if (uStars > 0.0) {
          vec2 sp = d.xz / (h + 1.0) * 380.0; float st = step(0.996, hash(floor(sp))) * smoothstep(0.05, 0.4, h);
          c += vec3(0.9, 0.92, 1.0) * st * uStars * (0.6 + 0.4 * sin(uTime * 3.0 + hash(floor(sp)) * 40.0));
          float md = max(dot(d, uMoon), 0.0); c += vec3(0.75, 0.8, 1.0) * (pow(md, 3000.0) * 6.0 + pow(md, 60.0) * 0.25) * uStars;
        }
        c = mix(c, uHor * 0.85, smoothstep(0.0, -0.06, h));
        gl_FragColor = vec4(c, 1.0);
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(16000, 48, 24), skyMat); sky.renderOrder = -1; sky.frustumCulled = false; scene.add(sky);

  /* Lumière : soleil (puis lune) avec ombres qui suivent la caméra, hémisphère faible, environnement tiré du ciel */
  const hemi = new THREE.HemisphereLight('#fff', '#000', 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#fff', 1);
  sun.castShadow = true;
  const SM = Q === 'high' ? 4096 : 2048;
  sun.shadow.mapSize.set(SM, SM); sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.6;
  Object.assign(sun.shadow.camera, { left: -300, right: 300, top: 300, bottom: -300, near: 50, far: 7000 });
  scene.add(sun, sun.target);
  let shadowExt = 300;

  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMat));
  const envGround = new THREE.Mesh(new THREE.CircleGeometry(90, 32), new THREE.MeshBasicMaterial({ color: '#000' })); envGround.rotation.x = -Math.PI / 2; envGround.position.y = -3; envScene.add(envGround);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envRT = null, envAt = -1;
  function updateEnv() {
    envGround.material.color.copy(S.hor).multiplyScalar(0.5).lerp(col('#9a8a72'), 0.5).multiplyScalar(1 - S.night * 0.85);
    const rt = pmrem.fromScene(envScene, 0, 1, 400);
    if (envRT) envRT.dispose();
    envRT = rt; scene.environment = rt.texture; envAt = tod;
  }
  skyPhoto.onUpdate = () => { skyPhoto.onUpdate = null; requestAnimationFrame(updateEnv); };

  const SOFT = softTexture();
  const anim = [], nightAnim = [];
  const add = (o, cast = true) => { o.traverse(m => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = true; } }); scene.add(o); return o; };
  const vmat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0.02 });
  const GLB = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), glbCache = {};
  // every model load is tracked: the city only shows once they have all arrived, so nothing pops in (and compiles) during the intro
  const PENDING = [];
  { const load = GLB.load.bind(GLB); GLB.load = (u, ok, pr, er) => { let done; PENDING.push(new Promise(r => { done = r; })); return load(u, g => { try { if (ok) ok(g); } finally { done(); } }, pr, e => { try { if (er) er(e); } finally { done(); } }); }; }
  const glb = url => glbCache[url] || (glbCache[url] = GLB.loadAsync(url));
  // Vrais modèles 3D répétés en instances ; list : { x, y, z, ry, h } (h = hauteur voulue en mètres)
  const instGLB = (url, list) => glb(url).then(g => {
    g.scene.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g.scene), k0 = 1 / Math.max(box.max.y - box.min.y, 1e-3);
    const M = new THREE.Matrix4(), qy = new THREE.Quaternion(), sc = V(1, 1, 1), Y = V(0, 1, 0);
    g.scene.traverse(m => {
      if (!m.isMesh) return;
      const geo = m.geometry.clone(), mat = m.material;
      ['position', 'normal'].forEach(k => { const a = geo.attributes[k]; if (!a || a.array instanceof Float32Array) return; const f = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); } geo.setAttribute(k, new THREE.BufferAttribute(f, 3)); });
      geo.applyMatrix4(m.matrixWorld); geo.translate(0, -box.min.y, 0);
      if (mat.alphaTest > 0 || mat.transparent) { mat.transparent = false; mat.alphaTest = Math.max(mat.alphaTest, 0.45); mat.side = THREE.DoubleSide; if (msaa) mat.alphaToCoverage = true; }
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => { qy.setFromAxisAngle(Y, p.ry || 0); const k = (p.h || 10) * k0; sc.set(k, k, k); M.compose(V(p.x, p.y, p.z), qy, sc); im.setMatrixAt(i, M); });
      im.castShadow = true; im.receiveShadow = true; scene.add(im);
    });
  });

  /* ───── Sol : relief réel, carte peinte depuis OSM (plages, verdure, terrains, rues et leur revêtement) ───── */
  const BW = X1 - X0, BH = Z1 - Z0;
  const RCLS = CITY.road_classes, RW = CITY.road_widths;
  // la ville cousue : Rennes commence à l'est de la couture (CITY.regions) ; sans elle, tout est Dakar
  const RG = CITY.regions || null, RNX = RG ? RG.rennes.x[0] : Infinity, SEAM = RG ? RG.seam.x : null, inRennes = x => x > RNX - 100;
  function paintMap(x, sc, pal) {
    // sc : pixels par mètre ; le plan est dessiné en coordonnées monde
    x.setTransform(sc, 0, 0, sc, -X0 * sc, -Z0 * sc);
    x.fillStyle = pal.sea; x.fillRect(X0, Z0, BW, BH);
    x.fillStyle = pal.land;
    CITY.land.forEach(f => { const p = unpack(f, 0, 1); x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); });
    if (pal.rennes && RG) {           // Rennes : sol de ville tempérée (pavés, bitume, pelouses), pas de sable
      x.save(); x.beginPath(); x.rect(RNX - 100, Z0, X0 + BW - RNX + 100, BH); x.clip(); x.fillStyle = pal.rennes;
      CITY.land.forEach(f => { const p = unpack(f, 0, 1); x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); });
      x.restore();
    }
    const poly = (list, fill) => { x.fillStyle = fill; list.forEach(f => { const p = unpack(f, 0, 2); if (p.length < 3) return; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fill(); }); };
    // les collines des Mamelles : herbe sèche brune en saison sèche, comme sur les photos
    if (pal.hills) pal.hills.forEach(([m, r]) => { if (!m) return; const g = x.createRadialGradient(m[0], m[2], 0, m[0], m[2], r); g.addColorStop(0, 'rgba(150,120,88,.95)'); g.addColorStop(0.6, 'rgba(132,106,78,.8)'); g.addColorStop(1, 'rgba(132,106,78,0)'); x.fillStyle = g; x.fillRect(m[0] - r, m[2] - r, 2 * r, 2 * r); });
    poly(CITY.areas.yard, pal.yard); poly(CITY.areas.green, pal.green); poly(CITY.areas.pitch, pal.pitch); poly(CITY.areas.beach, pal.beach);
    x.lineCap = 'round'; x.lineJoin = 'round';
    const order = CITY.roads.map((r, i) => i).sort((a, b) => RW[CITY.roads[a][0]] - RW[CITY.roads[b][0]]);
    const stroke = (r, w, c) => { const p = unpack(r, 3, 4); x.strokeStyle = c; x.lineWidth = w; x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.stroke(); };
    if (pal.curb) order.forEach(i => { const r = CITY.roads[i]; if (r[1] === 1) stroke(r, RW[r[0]] + 2.4, pal.curb); });
    order.forEach(i => { const r = CITY.roads[i]; stroke(r, RW[r[0]], r[1] === 1 ? pal.paved : r[1] === 0 ? pal.sand : pal.unknown); });
    if (pal.mark) { x.setLineDash([3, 6]); order.forEach(i => { const r = CITY.roads[i]; if (r[1] === 1 && RW[r[0]] >= 10) stroke(r, 0.25, pal.mark); }); x.setLineDash([]); }
    if (pal.seam && SEAM) {          // la couture : une bande sombre piquée de points, et ce qu'elle retire, écrit au sol
      const [a, b] = SEAM, mx = (a + b) / 2, zr = RG.rennes.z;
      x.fillStyle = pal.seam; x.fillRect(a + 40, zr[0], b - a - 80, zr[1] - zr[0]);
      x.strokeStyle = pal.stitch; x.lineWidth = 2.2; x.lineCap = 'butt';
      for (let z = zr[0] + 6; z < zr[1] - 6; z += 14) { x.beginPath(); x.moveTo(mx - 26, z); x.lineTo(mx + 26, z + 7); x.stroke(); }
      x.setLineDash([7, 7]); [a + 46, b - 46].forEach(xx => { x.beginPath(); x.moveTo(xx, zr[0]); x.lineTo(xx, zr[1]); x.stroke(); }); x.setLineDash([]);
      x.save(); x.translate(mx, (zr[0] + zr[1]) / 2); x.rotate(-Math.PI / 2); x.fillStyle = pal.stitch; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '700 34px "Space Grotesk", system-ui, sans-serif'; x.fillText('DAKAR  ·  4 000 km retirés  ·  RENNES', 0, 0, (zr[1] - zr[0]) * 0.8);
      x.restore();
    }
    if (pal.house) { x.fillStyle = pal.house; CITY.buildings.forEach(b => { const p = unpack(b, 4, 4); x.beginPath(); p.forEach(([a, c], i) => (i ? x.lineTo(a, c) : x.moveTo(a, c))); x.closePath(); x.fill(); }); }
    x.setTransform(1, 0, 0, 1, 0, 0);
  }
  const GTW = Q === 'low' ? 2048 : 4096, GTH = Math.round(GTW * BH / BW);
  const groundTex = canvasTex(GTW, GTH, (x, w, h) => {
    paintMap(x, w / BW, { sea: '#bba987', land: '#c6bca8', yard: '#bcb39f', green: '#7d8750', pitch: '#8c975c', beach: '#eadcbc', paved: '#4d4c50', curb: '#bdb6aa', sand: '#d3c4a6', unknown: '#b9b0a0', mark: '#e9e4da', rennes: '#9e9a93', seam: '#3d3833', stitch: '#efe7d6',
      hills: [[MK.monument, 300], [MK.lighthouse, 270]] });
    x.strokeStyle = '#c6bca8'; x.lineWidth = 6; x.strokeRect(0, 0, w, h);   // bord : la carte s'arrête, le sol continue sans traînées
  });
  groundTex.wrapS = groundTex.wrapT = THREE.ClampToEdgeWrapping; groundTex.anisotropy = 16;
  /* Sol de près : une couche peinte à 6,4 px/m sur 320 m autour de la caméra, repeinte quand on se déplace.
     Ombre de contact et sable au pied des murs, ornières des rues en sable, bitume grignoté par le sable, taches d'huile,
     caniveaux, bordures, quelques déchets. Les rues et leur revêtement viennent d'OSM ; l'usure est dessinée. */
  const NEAR = { S: 320, P: Q === 'low' ? 1024 : 2048 };
  const nearCv = document.createElement('canvas'); nearCv.width = nearCv.height = NEAR.P;
  // a canvas kept in main memory: handing a GPU canvas to WebGL forces the two contexts to sync, which froze weak GPUs (Intel UHD) for seconds
  const nearCtx = nearCv.getContext('2d', { willReadFrequently: true });
  // the pixels go to the GPU as a plain array: uploading the canvas itself took the Intel UHD 1 to 12 seconds per repaint (measured)
  const nearPx = new Uint8Array(NEAR.P * NEAR.P * 4);
  const nearTex = new THREE.DataTexture(nearPx, NEAR.P, NEAR.P, THREE.RGBAFormat); nearTex.colorSpace = THREE.SRGBColorSpace; nearTex.anisotropy = 8;
  nearTex.generateMipmaps = false; nearTex.minFilter = nearTex.magFilter = THREE.LinearFilter; nearTex.needsUpdate = true;
  const nearU = { tNear: { value: nearTex }, uNearBox: { value: new THREE.Vector4(0, 0, NEAR.S, 0) }, tAsph: { value: photoTex('asphalt') } };
  const roadBB = CITY.roads.map(r => { const p = unpack(r, 3, 4); let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; p.forEach(([x, z]) => { a = Math.min(a, x); b = Math.min(b, z); c = Math.max(c, x); d = Math.max(d, z); }); return [a, b, c, d, p]; });
  const bldP = CITY.buildings.map(b => { const p = unpack(b, 4, 4); let a = Infinity, bb = Infinity; p.forEach(([x, z]) => { a = Math.min(a, x); bb = Math.min(bb, z); }); return [a, bb, p]; });
  const BLOT = {}; ['dark', 'light'].forEach(kd => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, kd === 'dark' ? 'rgb(120,98,72)' : 'rgb(238,222,190)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); BLOT[kd] = c; });
  const GRAIN = (() => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); let sd = 221; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '70,58,46' : '235,225,205'},${0.35 + r() * 0.4})`; const s2 = (0.05 + r() * 0.12) * 8; g.fillRect(r() * 256, r() * 256, s2, s2); }
    return { width: 256, pat: g.createPattern(c, 'repeat') }; })();
  function paintNear(cx, cz) {
    const x = nearCtx, S = NEAR.S, k = NEAR.P / S, x0 = cx - S / 2, z0 = cz - S / 2;
    let sd = (Math.floor(cx) * 73856093 ^ Math.floor(cz) * 19349663) >>> 0; const r = () => ((sd = (sd * 1664525 + 1013904223) >>> 0) / 4294967296);
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, NEAR.P, NEAR.P);
    x.setTransform(k, 0, 0, k, -x0 * k, -z0 * k); x.lineCap = 'round'; x.lineJoin = 'round';
    const inR = (a, b, c, d) => c > x0 - 20 && a < x0 + S + 20 && d > z0 - 20 && b < z0 + S + 20;
    const path = p => { x.beginPath(); p.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); };
    const RN = inRennes(cx);
    // 0. sable tassé ou piétiné, plaques claires et sombres, gravier (à Rennes : seulement des taches d'usure, pas de sable)
    for (let i = 0; i < (RN ? 0 : 900); i++) {   // stamps painted once (a gradient per blotch made each repaint cost seconds on weak machines)
      const px = x0 + r() * S, pz = z0 + r() * S, rr = 1.5 + r() * 7, dk = r() < 0.55;
      x.globalAlpha = dk ? 0.16 + r() * 0.14 : 0.18 + r() * 0.15; x.drawImage(dk ? BLOT.dark : BLOT.light, px - rr, pz - rr, rr * 2, rr * 2);
    }
    x.globalAlpha = 1;
    // grain: one fill with a noise tile instead of 9,000 rectangles
    x.save(); x.translate(x0 - (x0 % 32), z0 - (z0 % 32)); x.scale(32 / GRAIN.width, 32 / GRAIN.width); x.globalAlpha = 0.7; x.fillStyle = GRAIN.pat; x.fillRect(-GRAIN.width, -GRAIN.width, (S + 64) / 32 * GRAIN.width, (S + 64) / 32 * GRAIN.width); x.restore(); x.globalAlpha = 1;
    // 1. sable soufflé contre les murs et ombre de contact (flou)
    const near = bldP.filter(([a, b]) => a > x0 - 40 && a < x0 + S + 20 && b > z0 - 40 && b < z0 + S + 20);
    // soft edges from three widening, fading strokes (a canvas blur filter here froze weak machines)
    [[4.6, 0.1], [3.4, 0.12], [2.2, 0.14]].forEach(([w, a]) => { x.strokeStyle = `rgba(226,204,164,${a})`; x.lineWidth = w; near.forEach(([, , p]) => { path(p); x.closePath(); x.stroke(); }); });
    [[2.2, 0.14], [1.4, 0.18], [0.8, 0.22]].forEach(([w, a]) => { x.strokeStyle = `rgba(40,30,22,${a})`; x.lineWidth = w; near.forEach(([, , p]) => { path(p); x.closePath(); x.stroke(); }); });
    const roads = roadBB.map((bb, i) => [bb, CITY.roads[i]]).filter(([bb]) => inR(bb[0], bb[1], bb[2], bb[3]));
    // 2. bitume : bords grignotés par le sable, puis la chaussée, taches d'huile, marquage usé, caniveaux
    roads.forEach(([bb, rd]) => { if (rd[1] !== 1) return; const w = RW[rd[0]]; path(bb[4]); x.strokeStyle = 'rgba(206,186,148,0.8)'; x.lineWidth = w + 3.4; x.stroke(); });
    roads.forEach(([bb, rd]) => { if (rd[1] !== 1) return; const w = RW[rd[0]]; path(bb[4]); x.strokeStyle = '#b7ad9c'; x.lineWidth = w + 1.0; x.stroke(); x.strokeStyle = '#2f3034'; x.lineWidth = w - 0.6; x.stroke(); });
    roads.forEach(([bb, rd]) => {
      if (rd[1] !== 1) return; const w = RW[rd[0]], p = bb[4];
      for (let i = 0; i < p.length - 1; i++) {
        const [a, b] = p[i], [c, d] = p[i + 1], L = Math.hypot(c - a, d - b), nx = -(d - b) / (L || 1), nz = (c - a) / (L || 1);
        for (let s = 0; s < L; s += 7) {
          const f = s / L, px = a + (c - a) * f, pz = b + (d - b) * f, o = (r() - 0.5) * (w - 2);
          if (r() < 0.35) { x.fillStyle = `rgba(10,10,12,${0.12 + r() * 0.2})`; x.beginPath(); x.ellipse(px + nx * o, pz + nz * o, 0.5 + r() * 1.2, 0.3 + r() * 0.6, r() * 3, 0, 6.28); x.fill(); }
          if (r() < 0.25) { x.strokeStyle = `rgba(200,180,140,${0.15 + r() * 0.2})`; x.lineWidth = 0.08; x.beginPath(); x.moveTo(px + nx * o, pz + nz * o); x.lineTo(px + nx * o + (r() - 0.5) * 2, pz + nz * o + (r() - 0.5) * 2); x.stroke(); }
        }
        // caniveaux : un trait sombre de chaque côté
        x.strokeStyle = 'rgba(40,34,28,0.45)'; x.lineWidth = 0.25;
        [-1, 1].forEach(sg => { x.beginPath(); x.moveTo(a + nx * sg * (w / 2 - 0.4), b + nz * sg * (w / 2 - 0.4)); x.lineTo(c + nx * sg * (w / 2 - 0.4), d + nz * sg * (w / 2 - 0.4)); x.stroke(); });
      }
      if (w >= 10) { x.setLineDash([3, 6]); path(p); x.strokeStyle = 'rgba(230,226,214,0.7)'; x.lineWidth = 0.15; x.stroke(); x.setLineDash([]); }
    });
    // 3. rues en sable : sable tassé, deux ornières, bourrelet central plus clair
    roads.forEach(([bb, rd]) => {
      if (rd[1] === 1) return; const w = RW[rd[0]], p = bb[4];
      path(p); x.strokeStyle = 'rgba(186,164,126,0.8)'; x.lineWidth = w; x.stroke();
      for (let i = 0; i < p.length - 1; i++) {
        const [a, b] = p[i], [c, d] = p[i + 1], L = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / L, nz = (c - a) / L;
        [-0.85, 0.85].forEach(o => [-0.12, 0.12].forEach(e => {
          x.strokeStyle = `rgba(105,86,62,${0.45 + r() * 0.15})`; x.lineWidth = 0.3;
          x.beginPath(); x.moveTo(a + nx * (o + e), b + nz * (o + e)); x.lineTo(c + nx * (o + e), d + nz * (o + e)); x.stroke();
        }));
        x.strokeStyle = 'rgba(232,214,178,0.35)'; x.lineWidth = 0.6; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke();
      }
    });
    // 4. déchets et petits cailloux au bord des rues
    const LIT = ['#e8e4dc', '#2c7fb8', '#1a1a1a', '#d95f02', '#4daf4a', '#e7298a'];
    roads.forEach(([bb, rd]) => {
      const w = RW[rd[0]], p = bb[4];
      for (let i = 0; i < p.length - 1; i++) {
        const [a, b] = p[i], [c, d] = p[i + 1], L = Math.hypot(c - a, d - b) || 1, nx = -(d - b) / L, nz = (c - a) / L;
        for (let s = 0; s < L; s += 4) {
          if (r() > 0.4) continue; const f = s / L, sg = r() < 0.5 ? -1 : 1, o = sg * (w / 2 + 0.3 + r() * 1.5);
          const px = a + (c - a) * f + nx * o, pz = b + (d - b) * f + nz * o;
          x.fillStyle = r() < 0.3 ? LIT[Math.floor(r() * LIT.length)] : `rgba(90,78,64,${0.4 + r() * 0.4})`;
          x.fillRect(px, pz, 0.12 + r() * 0.25, 0.08 + r() * 0.2);
        }
      }
    });
    x.setTransform(1, 0, 0, 1, 0, 0);
    nearPx.set(x.getImageData(0, 0, NEAR.P, NEAR.P).data); nearTex.needsUpdate = true; nearU.uNearBox.value.set(x0, z0, S, 1);
  }
  let nearAt = null;
  const nearTick = () => {
    // centrée sur le point regardé, un peu tirée vers la caméra (c'est là qu'on voit le sol de près)
    const c = camera.position, t = cur.target, d = c.distanceTo(t);
    if (d > 700) { nearU.uNearBox.value.w = 0; return; }
    const w = Math.min(0.35, NEAR.S * 0.3 / Math.max(d, 1)), cx = t.x + (c.x - t.x) * w, cz = t.z + (c.z - t.z) * w;
    // never during a flight: the ground is repainted once the camera has (almost) arrived, so transitions stay smooth
    const flying = cur.target.distanceTo(goal.target) > 6 || Math.abs(cur.radius - goal.radius) > goal.radius * 0.04;
    if (!flying && (!nearAt || Math.hypot(cx - nearAt[0], cz - nearAt[1]) > NEAR.S * 0.2)) { nearAt = [cx, cz]; paintNear(cx, cz); }
    nearU.uNearBox.value.w = 1;
  };
  const detail = photoTex('sand');
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0 });
  groundMat.onBeforeCompile = sh => {
    sh.uniforms.tDetail = { value: detail }; Object.assign(sh.uniforms, nearU);
    sh.vertexShader = 'varying vec3 vWp, vWn;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWp = (modelMatrix * vec4(transformed, 1.0)).xyz; vWn = normalize(mat3(modelMatrix) * objectNormal);');
    // falaises de la Corniche : latérite rouge, basalte noir au pied (photos de la Corniche Ouest)
    sh.fragmentShader = 'varying vec3 vWp, vWn; uniform sampler2D tDetail, tNear, tAsph; uniform vec4 uNearBox;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (uNearBox.w > 0.5) { vec2 nu = (vWp.xz - uNearBox.xy) / uNearBox.z;
        if (nu.x > 0.0 && nu.y > 0.0 && nu.x < 1.0 && nu.y < 1.0) { vec4 o = texture2D(tNear, nu); float fe = smoothstep(0.0, 0.12, min(min(nu.x, nu.y), min(1.0 - nu.x, 1.0 - nu.y)));
          float asph = smoothstep(0.3, 0.15, dot(o.rgb, vec3(0.333))) * o.a; vec3 at = texture2D(tAsph, vWp.xz / 6.0).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, o.rgb, o.a * fe); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.55 + 0.9 * at), asph * fe); } }
      { vec3 dt = texture2D(tDetail, vWp.xz / 7.0).rgb; float l = dot(dt, vec3(0.333)); diffuseColor.rgb *= 0.62 + 0.75 * l;
        float st = smoothstep(0.88, 0.62, vWn.y);
        vec3 cliff = mix(vec3(0.045, 0.035, 0.03), vec3(0.2, 0.09, 0.05), smoothstep(1.5, 8.0, vWp.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, cliff * (0.7 + 0.6 * l), st * 0.85);
        float pn = texture2D(tDetail, vWp.xz / 900.0).r * 0.6 + texture2D(tDetail, vWp.xz / 260.0).g * 0.4;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.86, 0.82, 0.76), smoothstep(0.35, 0.6, pn) * (1.0 - st)); }`);
  };
  {
    // grille fine dans la boîte (16 m), large au-delà, jusqu'à 6 km : le sol continue sous la brume
    const axis = (a, b, step) => { const o = []; for (let k = 6000; k > 0; k -= 500) o.push(a - k); for (let v = a; v < b; v += step) o.push(v); o.push(b); for (let k = 500; k <= 6000; k += 500) o.push(b + k); return o; };
    const st = Q === 'low' ? 24 : 16, xs = axis(X0, X1, st), zs = axis(Z0, Z1, st), NX = xs.length, NZ = zs.length;
    const pos = new Float32Array(NX * NZ * 3), uv = new Float32Array(NX * NZ * 2), idx = [];
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = xs[i], z = zs[j];
      // past the mapped box the map has nothing: instead of stretching its last row to the horizon, the ground slips under the sea
      const out = Math.max(X0 - x, x - X1, Z0 - z, z - Z1, 0);
      pos[k * 3] = x; pos[k * 3 + 1] = out > 0 ? Math.min(groundAt(x, z), -25) : groundAt(x, z); pos[k * 3 + 2] = z;
      uv[k * 2] = (x - X0) / BW; uv[k * 2 + 1] = 1 - (z - Z0) / BH;
    }
    for (let j = 0; j < NZ - 1; j++) for (let i = 0; i < NX - 1; i++) { const a = j * NX + i; idx.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, groundMat); m.receiveShadow = true; scene.add(m);
  }

  /* ───── Mer : reflet plan de la ville, vagues, eau turquoise sur les hauts-fonds, écume sur la vraie côte ───── */
  const hTex = (() => {
    const n = D.W * D.H, a = new Uint16Array(n);
    for (let i = 0; i < n; i++) a[i] = THREE.DataUtils.toHalfFloat(D.h[i]);
    const t = new THREE.DataTexture(a, D.W, D.H, THREE.RedFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.flipY = false; t.needsUpdate = true; return t;
  })();
  const reflRT = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType });
  const texMat = new THREE.Matrix4();
  const waterU = { uTime: { value: 0 }, uSun: { value: S.sunDir }, uSunC: { value: S.sunC }, uGlow: { value: S.glow }, uCam: { value: V(0, 0, 0) },
    uTop: { value: S.top }, uHor: { value: S.hor }, uRefl: { value: reflRT.texture }, uTexMat: { value: texMat }, uHasRefl: { value: 0 }, uSunVis: { value: 1 }, uNight: { value: 0 },
    uH: { value: hTex }, uHBox: { value: new THREE.Vector4(HM.x0, HM.z0, D.W * HM.res, D.H * HM.res) }, tPhoto: skyU.tPhoto, uPhoto: skyU.uPhoto, uPhotoI: skyU.uPhotoI, uSkyOff: skyU.uSkyOff };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(48000, 48000, 1, 1), new THREE.ShaderMaterial({
    uniforms: waterU,
    vertexShader: 'uniform mat4 uTexMat; varying vec3 vW; varying vec4 vR; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vR = uTexMat * vec4(position, 1.0); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: GLSL_NOISE + `
      varying vec3 vW; varying vec4 vR;
      uniform float uTime, uHasRefl, uSunVis, uNight, uPhoto, uPhotoI, uSkyOff; uniform vec3 uSun, uSunC, uGlow, uCam, uTop, uHor; uniform sampler2D uRefl, uH, tPhoto; uniform vec4 uHBox;
      vec3 photoSky(vec3 d){ float e = asin(clamp(d.y, -1.0, 1.0)) * 57.29578; vec2 st = vec2(fract(atan(d.z, d.x) / 6.2831853 + uSkyOff), clamp((e + 6.0) / 96.0, 0.003, 0.997)); return -log(max(vec3(1.0) - texture2D(tPhoto, st).rgb, vec3(0.004))) / 0.35 * uPhotoI; }
      void main(){
        vec2 p = vW.xz; float t = uTime;
        vec2 hu = (p - uHBox.xy) / uHBox.zw;
        float depth = (hu.x > 0.0 && hu.x < 1.0 && hu.y > 0.0 && hu.y < 1.0) ? max(-texture2D(uH, hu).r, 0.0) : 9.0;
        float dist = length(uCam - vW);
        vec2 g = vec2(noise(p * 0.05 + vec2(t * 0.05, t * 0.03)) - 0.5, noise(p * 0.05 - vec2(t * 0.04, -t * 0.05) + 7.0) - 0.5) * 0.22
               + vec2(noise(p * 0.22 + t * 0.25) - 0.5, noise(p * 0.2 - t * 0.22 + 3.0) - 0.5) * 0.3
               + vec2(noise(p * 1.1 + t * 0.9) - 0.5, noise(p * 1.0 - t * 0.8 + 9.0) - 0.5) * 0.12 * (1.0 - smoothstep(80.0, 400.0, dist));
        g *= mix(1.0, 0.18, smoothstep(150.0, 2500.0, dist));
        vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
        vec3 v = normalize(uCam - vW);
        float fres = 0.02 + 0.98 * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 5.0);
        vec3 r = reflect(-v, n);
        vec3 refl;
        if (uHasRefl > 0.5) { vec2 ruv = vR.xy / vR.w + n.xz * 0.03; refl = texture2D(uRefl, ruv).rgb; }
        else { refl = mix(uHor, uTop, smoothstep(0.0, 0.5, max(r.y, 0.0))) + uGlow * pow(max(dot(normalize(r.xz + 1e-4), normalize(uSun.xz + 1e-4)), 0.0), 6.0) * (1.0 - smoothstep(0.0, 0.4, r.y)) * 0.8;
               refl = mix(refl, photoSky(vec3(r.x, max(r.y, 0.01), r.z)), uPhoto); }
        float shallow = 1.0 - smoothstep(0.6, 7.0, depth);
        vec3 body = mix(vec3(0.004, 0.03, 0.05), vec3(0.04, 0.2, 0.2), shallow) * (1.0 - uNight * 0.7) + uHor * 0.035;
        vec3 c = mix(body, refl, clamp(fres * 1.05 + 0.1, 0.0, 1.0) * (1.0 - shallow * 0.35));
        float s = max(dot(r, uSun), 0.0);
        c += uSunC * uSunVis * (pow(s, 900.0) * 16.0 + pow(s, 90.0) * 1.2 + pow(s, 12.0) * 0.1);
        float d = depth * 2.2 + (noise(p * 0.12 + t * 0.2) - 0.5) * 1.1;
        float foam = smoothstep(1.6, 0.0, d) * (0.55 + 0.45 * sin(d * 4.0 - t * 1.6)) * (0.6 + 0.4 * noise(p * 0.6 + t * 0.3));
        foam += smoothstep(4.0, 3.0, d) * smoothstep(2.4, 3.0, d) * 0.35 * noise(p * 0.3 - t * 0.15);
        c = mix(c, vec3(0.85, 0.82, 0.78) * (1.0 - uNight * 0.8) + uGlow * 0.08, clamp(foam, 0.0, 1.0) * 0.75);
        gl_FragColor = vec4(c, 1.0);
      }`
  }));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y; water.updateMatrixWorld(); scene.add(water);

  /* ───── Bâtiments : emprises OSM extrudées, enduit photo, acrotère et toit-terrasse ─────
     Façades tracées étage par étage : bandeaux de dalle, fenêtres encadrées, volets verts ou bleus fermés, boutiques au rez-de-chaussée,
     salissures en pied de mur ; la nuit, une fenêtre sur deux s'allume. Sur les toits : réservoirs noirs et cages d'escalier. */
  const PAL = CITY.palette.map(c => col(c));
  const wallTex = photoTex('stucco'), wallN = photoTex('stucco_n');   // enduit blanc (Poly Haven, CC0) : la couleur vient de la palette
  const winU = { value: 0 };
  const buildMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: wallTex, normalMap: wallN, normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  buildMat.onBeforeCompile = sh => {
    sh.uniforms.uWin = winU;
    sh.vertexShader = 'attribute vec4 aWin; attribute float aSeed; varying vec4 vWin; varying float vSeed;\n' +
      sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vWin = aWin; vSeed = aSeed;');
    sh.fragmentShader = 'varying vec4 vWin; varying float vSeed; uniform float uWin;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', `#include <color_fragment>
        float wMask = 0.0, wLit = 0.0;
        if (vWin.z > -50.0) {
          float wL = vWin.y, wy = vWin.z, wH = vWin.w;
          float sA = fract(vSeed * 13.17), sB = fract(vSeed * 71.31), sC = fract(vSeed * 5.77);
          float fh = 3.0 + sA * 0.4, fl = wy - 0.2, fi = floor(fl / fh), fy = fract(fl / fh), ay = fwidth(wy) / fh;
          diffuseColor.rgb *= mix(0.74, 1.0, smoothstep(-0.3, 1.0, wy));                                     // pied de mur sali
          diffuseColor.rgb *= 1.0 - (1.0 - smoothstep(0.0, 0.05 + ay, fy)) * step(0.5, fi) * step(wy, wH) * 0.13;   // bandeau de dalle
          float nb = floor(wL / (3.0 + sB * 1.4));
          if (nb >= 1.0 && fl > 0.0 && wy < wH - 0.5) {
            float bw = wL / nb, bi = floor(vWin.x / bw), bx = fract(vWin.x / bw), ax = fwidth(vWin.x) / bw;
            float shop = step(fi, 0.5) * step(sC, 0.3);
            float x0 = mix(0.35 - sA * 0.05, 0.07, shop), x1 = 1.0 - x0, y0 = mix(0.33, 0.04, shop), y1 = mix(0.74, 0.84, shop);
            float ox = smoothstep(x0 - ax, x0 + ax, bx) * (1.0 - smoothstep(x1 - ax, x1 + ax, bx));
            float oy = smoothstep(y0 - ay, y0 + ay, fy) * (1.0 - smoothstep(y1 - ay, y1 + ay, fy));
            float fx = smoothstep(x0 - 0.05 - ax, x0 - 0.05 + ax, bx) * (1.0 - smoothstep(x1 + 0.05 - ax, x1 + 0.05 + ax, bx));
            float fyy = smoothstep(y0 - 0.07 - ay, y0 - 0.07 + ay, fy) * (1.0 - smoothstep(y1 + 0.03 - ay, y1 + 0.03 + ay, fy));
            float far = clamp((max(ax * bw, ay * fh) - 0.3) / 0.9, 0.0, 1.0);
            float hs = fract(sin(vSeed * 91.37 + bi * 12.9898 + fi * 78.233 + wL * 3.71) * 43758.5453);
            float shut = step(hs, 0.24) * (1.0 - shop), op = ox * oy;
            vec3 shutC = mix(vec3(0.07, 0.2, 0.12), vec3(0.08, 0.15, 0.3), step(0.5, sB)) * (0.75 + 0.25 * step(0.5, fract(fy * 16.0)));
            vec3 glass = mix(vec3(0.022, 0.028, 0.036), vec3(0.16, 0.16, 0.17) * (0.8 + 0.2 * step(0.5, fract(fy * 22.0))), shop * step(0.5, sB));
            vec3 base = diffuseColor.rgb;
            vec3 fac = mix(base, vec3(0.86, 0.85, 0.82), clamp(fx * fyy - op, 0.0, 1.0) * 0.55);
            fac = mix(fac, mix(glass, shutC, shut), op);
            diffuseColor.rgb = mix(fac, base * 0.86, far);
            wMask = mix(op * (1.0 - shut), 0.15, far);
            wLit = step(0.55, hs) * mix(op * (1.0 - shut), 0.4, far) * (0.55 + 0.45 * fract(hs * 7.13));
          }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.1, wMask);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(1.0, 0.72, 0.45) * wLit * uWin;');
  };
  // lieux qui ont leur propre modèle : on n'extrude pas l'emprise OSM dessous
  const own = [[MK.monument, 40], [MK.lighthouse, 26], [MK.divinite, 40]].filter(a => a[0]);
  const mosques = [], roofs = [], FAC = [];
  {
    const B = CITY.buildings, list = [];
    let nv = 0, ni = 0;
    B.forEach(b => {
      const p = unpack(b, 4, 4);
      let cx = 0, cz = 0; p.forEach(q => { cx += q[0] / p.length; cz += q[1] / p.length; });
      if (own.some(([m, r]) => Math.hypot(cx - m[0], cz - m[2]) < r)) return;
      list.push({ b, p, cx, cz }); nv += p.length * 4 + p.length; ni += p.length * 6 + (p.length - 2) * 3;
      if (b[3] >= 6) { nv += p.length * 4; ni += p.length * 12; }
    });
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), C = new Float32Array(nv * 3), U = new Float32Array(nv * 2), W = new Float32Array(nv * 4), SD = new Float32Array(nv), I = new Uint32Array(ni);
    let v = 0, ii = 0;
    const ROOF = col('#cfcbc3'), CONC = col('#a9a59e'), SLATE = col('#68707b');
    const area2 = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
    const vert = (x, y, z, nx, ny, nz, c, u, w, s, win) => {
      P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z; N[v * 3] = nx; N[v * 3 + 1] = ny; N[v * 3 + 2] = nz;
      C[v * 3] = c.r; C[v * 3 + 1] = c.g; C[v * 3 + 2] = c.b; U[v * 2] = u; U[v * 2 + 1] = w; SD[v] = s;
      W.set(win, v * 4); return v++;
    };
    const tmp = new THREE.Color(), NOWIN = [0, 0, -100, 0];
    list.forEach(({ b, p, cx, cz }, bi) => {
      const kind = b[3], Hm = b[0] / 10, s = (bi * 0.618034) % 1;
      let gmin = Infinity, gmax = -Infinity; p.forEach(([x, z]) => { const g = groundAt(x, z); gmin = Math.min(gmin, g); gmax = Math.max(gmax, g); });
      const RN = kind >= 6, y0 = gmin - 1.2, base = (gmin + gmax) / 2, y1 = base + Hm, para = kind === 5 || RN ? 0 : 0.9, yt = y1 + para;
      // un peu de variation d'un bâtiment à l'autre, comme l'enduit qui a plus ou moins vieilli
      const c = tmp.copy(kind === 4 ? CONC : PAL[b[2]]).multiplyScalar(0.93 + 0.1 * ((bi * 0.381966) % 1)).clone(), noWin = kind === 4 || kind === 5;
      if (kind === 3) mosques.push({ p, cx, cz, top: y1, base });
      let per = 0;
      for (let i = 0; i < p.length; i++) {
        const a = p[i], q = p[(i + 1) % p.length], ex = q[0] - a[0], ez = q[1] - a[1], L = Math.hypot(ex, ez) || 1, nx = ez / L, nz = -ex / L;
        const w0 = noWin ? NOWIN : [0, L, y0 - base, Hm], w1 = noWin ? NOWIN : [L, L, y0 - base, Hm], w2 = noWin ? NOWIN : [L, L, Hm + para, Hm], w3 = noWin ? NOWIN : [0, L, Hm + para, Hm];
        const A = vert(q[0], y0, q[1], nx, 0, nz, c, -(per + L) / 3, y0 / 3, s, w1);
        vert(a[0], y0, a[1], nx, 0, nz, c, -per / 3, y0 / 3, s, w0);
        vert(a[0], yt, a[1], nx, 0, nz, c, -per / 3, yt / 3, s, w3);
        vert(q[0], yt, q[1], nx, 0, nz, c, -(per + L) / 3, yt / 3, s, w2);
        I[ii++] = A; I[ii++] = A + 1; I[ii++] = A + 2; I[ii++] = A; I[ii++] = A + 2; I[ii++] = A + 3;
        if (!noWin && L > 2.8) { const out = ((a[0] + q[0]) / 2 - cx) * nx + ((a[1] + q[1]) / 2 - cz) * nz >= 0 ? 1 : -1; FAC.push([a[0], a[1], ex / L, ez / L, L, nx * out, nz * out, base, Hm, s, bi, c]); }
        per += L;
      }
      // Rennes : toit d'ardoise à pans (brisis jusqu'à un faîtage rentré), comme les immeubles du centre ; la forme est dessinée
      let rp = p, ry = y1;
      if (RN) {
        const rh = Math.min(4.5, Math.max(1.6, Math.sqrt(Math.abs(per * 0 + area2(p))) * 0.16)), f = 0.55, sl = tmp.copy(SLATE).multiplyScalar(0.85 + 0.3 * ((bi * 0.29) % 1)).clone();
        rp = p.map(([x, z]) => [cx + (x - cx) * f, cz + (z - cz) * f]); ry = y1 + rh;
        for (let i = 0; i < p.length; i++) {
          const a = p[i], q = p[(i + 1) % p.length], a2 = rp[i], q2 = rp[(i + 1) % p.length], ex = q[0] - a[0], ez = q[1] - a[1], L = Math.hypot(ex, ez) || 1;
          let nx = ez / L, nz = -ex / L; if (((a[0] + q[0]) / 2 - cx) * nx + ((a[1] + q[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
          const run = Math.hypot((a[0] + q[0]) / 2 - (a2[0] + q2[0]) / 2, (a[1] + q[1]) / 2 - (a2[1] + q2[1]) / 2) || 1, nl = Math.hypot(rh, run), ny = run / nl, nh = rh / nl;
          const A = vert(a[0], y1, a[1], nx * nh, ny, nz * nh, sl, 0, 0, s, NOWIN);
          vert(q[0], y1, q[1], nx * nh, ny, nz * nh, sl, L / 3, 0, s, NOWIN); vert(q2[0], ry, q2[1], nx * nh, ny, nz * nh, sl, L / 3, 1, s, NOWIN); vert(a2[0], ry, a2[1], nx * nh, ny, nz * nh, sl, 0, 1, s, NOWIN);
          I[ii++] = A; I[ii++] = A + 2; I[ii++] = A + 1; I[ii++] = A; I[ii++] = A + 3; I[ii++] = A + 2;
          I[ii++] = A; I[ii++] = A + 1; I[ii++] = A + 2; I[ii++] = A; I[ii++] = A + 2; I[ii++] = A + 3;
        }
      }
      // toit-terrasse en béton gris clair, sous l'acrotère (Rennes : le faîtage, en ardoise)
      const rc = RN ? tmp.copy(SLATE).multiplyScalar(0.8).clone() : tmp.copy(c).lerp(ROOF, 0.8), r0 = v;
      rp.forEach(([x, z]) => vert(x, ry, z, 0, 1, 0, rc, x / 4, z / 4, s, NOWIN));
      const tris = THREE.ShapeUtils.triangulateShape(p.map(([x, z]) => new THREE.Vector2(x, z)), []);
      tris.forEach(([a, bb, cc]) => {
        const A = p[a], Bq = p[bb], Cq = p[cc], up = (Bq[1] - A[1]) * (Cq[0] - A[0]) - (Bq[0] - A[0]) * (Cq[1] - A[1]);
        I[ii++] = r0 + a; if (up >= 0) { I[ii++] = r0 + bb; I[ii++] = r0 + cc; } else { I[ii++] = r0 + cc; I[ii++] = r0 + bb; }
      });
      if (!noWin && kind !== 3 && !RN && per > 24) roofs.push({ p, cx, cz, y: y1, h: Hm, s: (bi * 0.7548777) % 1, c: c.clone() });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(P.subarray(0, v * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(N.subarray(0, v * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(C.subarray(0, v * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(U.subarray(0, v * 2), 2));
    g.setAttribute('aWin', new THREE.BufferAttribute(W.subarray(0, v * 4), 4)); g.setAttribute('aSeed', new THREE.BufferAttribute(SD.subarray(0, v), 1));
    g.setIndex(new THREE.BufferAttribute(I.subarray(0, ii), 1)); g.computeBoundingSphere();
    const m = new THREE.Mesh(g, buildMat); m.castShadow = m.receiveShadow = true; scene.add(m);
  }
  /* Façades en 3D (kit modélisé dans Blender : tools/blender/facade_kit.py → models/facade_kit.glb), posées travée par travée
     sur chaque façade réelle, seulement près de la caméra : fenêtres en retrait, persiennes, grilles en fer forgé, balcons,
     boutiques à rideau métallique et auvent, portes peintes, acrotère à claustra. Le choix des modules est une mise en scène. */
  let detailTick = () => {};
  if (Q !== 'low') {
    const TS = 200, R = 380, tiles = new Map(), hsh = (a, b, c) => { const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return x - Math.floor(x); };
    FAC.forEach(f => { const i = Math.floor(f[0] / TS), j = Math.floor(f[1] / TS), k = i + ',' + j; if (!tiles.has(k)) tiles.set(k, { f: [], recs: null, cx: (i + 0.5) * TS, cz: (j + 0.5) * TS }); tiles.get(k).f.push(f); });
    const KINDS = ['win', 'winsh', 'wingr', 'wide', 'balc', 'balci', 'shop', 'door', 'blank', 'par'], KI = Object.fromEntries(KINDS.map((k, i) => [k, i]));
    const TINT = ['#2f6b4f', '#2c5d8a', '#6b4a2e', '#8a2f2a', '#c9a23a', '#3f8a8a', '#e8e4dc', '#4a4f55'].map(col);
    const AWN = ['#b8312f', '#2e7d4f', '#1f5fa8', '#e08a1e', '#7a2e6b', '#d9c24a', '#e8e4dc'].map(col);
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = V(0, 1, 0), P = V(0, 0, 0), S = V(1, 1, 1);
    // une travée = [kind, matrice (16), couleur d'enduit, couleur des volets/portes]
    function records(t) {
      const out = [];
      t.f.forEach(([ax, az, ux, uz, Ln, nx, nz, base, Hm, s, bi, c]) => {
        const nb = Math.max(1, Math.round(Ln / (3 + ((s * 71.31) % 1) * 1.2))), bw = Ln / nb;
        const nf = Math.max(1, Math.round((Hm - 0.2) / 3.1)), fh = (Hm - 0.2) / nf, ry = Math.atan2(nx, nz);
        const shopRow = ((s * 5.77) % 1) < 0.4 && Ln > 4.5, tint = TINT[Math.floor(((s * 31.7) % 1) * TINT.length)];
        const put = (kind, along, y, sy, tc) => {
          q.setFromAxisAngle(Y, ry); M4.compose(P.set(ax + ux * along, y, az + uz * along), q, S.set(bw / 3, sy, 1));
          out.push([KI[kind], M4.toArray(), c, tc]);
        };
        for (let fi = 0; fi < nf; fi++) {
          const y = base + 0.2 + fi * fh, balcRow = fi >= 1 && Ln > 6 && hsh(bi, fi, 7) < 0.4;
          for (let i = 0; i < nb; i++) {
            const along = (i + 0.5) * bw, h = hsh(bi, fi, i);
            let k;
            if (fi === 0) k = shopRow ? 'shop' : (i === Math.floor(nb / 2) ? 'door' : (h < 0.55 ? 'wingr' : 'win'));
            else if (balcRow && i % 2 === 0) k = hsh(bi, 1, 9) < 0.5 ? 'balc' : 'balci';
            else k = h < 0.3 ? 'winsh' : h < 0.55 ? 'wingr' : (h < 0.72 && bw > 3.3) ? 'wide' : h < 0.92 ? 'win' : 'blank';
            put(k, along, y, fh / 3, k === 'shop' ? AWN[Math.floor(h * 97) % AWN.length] : tint);
          }
        }
        for (let i = 0; i < nb; i++) put('par', (i + 0.5) * bw, base + Hm, 1, tint);
      });
      return out;
    }
    let meshes = null, lastK = '';
    const mats = {
      paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, map: wallTex, normalMap: wallN, normalScale: new THREE.Vector2(0.3, 0.3) }),
      fix: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.25 }),
      tint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })
    };
    GLB.load('models/facade_kit.glb', gl => {
      meshes = {};
      gl.scene.traverse(o => {
        if (!o.isMesh) return;
        const [kind, part] = o.name.split('_'); if (!(kind in KI) || !mats[part]) return;
        const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
        if (!g.attributes.uv) { const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)) > 0.7; uv[i * 2] = (ax ? p.getZ(i) : p.getX(i)) / 3; uv[i * 2 + 1] = p.getY(i) / 3; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
        (meshes[kind] = meshes[kind] || []).push({ g, part, m: null, cap: 0 });
      });
      lastK = '';
    }, undefined, e => console.warn('facade kit', e));
    function ensure(e, n) {
      if (e.m && e.cap >= n) return;
      if (e.m) { scene.remove(e.m); e.m.dispose(); }
      e.cap = Math.ceil(n * 1.4 + 64); e.m = new THREE.InstancedMesh(e.g, mats[e.part], e.cap);
      e.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); e.m.setColorAt(0, col('#ffffff')); e.m.frustumCulled = false;
      e.m.castShadow = false; e.m.receiveShadow = true; scene.add(e.m);
    }
    detailTick = () => {
      if (!meshes) return;
      const c = camera.position, k = Math.round(c.x / 30) + ',' + Math.round(c.y / 30) + ',' + Math.round(c.z / 30);
      if (k === lastK) return; lastK = k;
      const vis = [];
      let built = 0;
      tiles.forEach(t => {
        const d = Math.hypot(t.cx - c.x, t.cz - c.z, Math.max(0, c.y - 40) * 1.1);
        if (d > R) return;
        if (!t.recs) { if (built++ > 2) { lastK = ''; return; } t.recs = records(t); }
        vis.push(t);
      });
      const cnt = new Array(KINDS.length).fill(0);
      vis.forEach(t => t.recs.forEach(r => cnt[r[0]]++));
      KINDS.forEach((kind, ki) => (meshes[kind] || []).forEach(e => { ensure(e, cnt[ki]); e.m.count = 0; }));
      vis.forEach(t => t.recs.forEach(([ki, m, pc, tc]) => {
        (meshes[KINDS[ki]] || []).forEach(e => {
          const i = e.m.count++; e.m.instanceMatrix.array.set(m, i * 16);
          e.m.setColorAt(i, e.part === 'paint' ? pc : e.part === 'tint' ? tc : WHITE);
        });
      }));
      KINDS.forEach(kind => (meshes[kind] || []).forEach(e => { e.m.instanceMatrix.needsUpdate = true; if (e.m.instanceColor) e.m.instanceColor.needsUpdate = true; e.m.visible = e.m.count > 0; }));
    };
    var WHITE = col('#ffffff');
  }
  // Sur les toits : réservoirs d'eau (noirs ou blancs) et cages d'escalier, comme sur les photos prises d'en haut
  {
    const tanks = [], stairs = [];
    roofs.forEach(r => {
      // un point à l'intérieur : entre le centre et un sommet
      const k = Math.floor(r.s * r.p.length), q = r.p[k], ix = r.cx + (q[0] - r.cx) * 0.55, iz = r.cz + (q[1] - r.cz) * 0.55;
      if (r.s < 0.55) tanks.push([ix, r.y, iz, r.s < 0.4]);
      if (r.h > 5.5 && ((r.s * 7.31) % 1) < 0.35) stairs.push([r.cx + (ix - r.cx) * -0.6, r.y, r.cz + (iz - r.cz) * -0.6, r.c, (r.s * 13.7) % 1]);
    });
    const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), Y = V(0, 1, 0);
    const tm = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.65, 0.65, 1.5, 7, 1, true).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), tanks.length);
    tanks.forEach(([x, y, z, black], i) => { tm.setMatrixAt(i, M.compose(V(x, y, z), Qt, V(1, 1, 1))); tm.setColorAt(i, col(black ? '#1c1c1e' : '#e8e6e0')); });
    const sm = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ roughness: 0.9 }), stairs.length);
    stairs.forEach(([x, y, z, c, a], i) => { Qt.setFromAxisAngle(Y, a * 3); sm.setMatrixAt(i, M.compose(V(x, y, z), Qt, V(2.8, 2.6, 3.2))); sm.setColorAt(i, c); });
    [tm, sm].forEach(o => { o.castShadow = o.receiveShadow = true; scene.add(o); });
  }
  // Arbres (OSM n'en recense presque pas ; les photos en montrent partout), posés au hasard sur le sol libre.
  // Près de la caméra : neems, manguiers, flamboyants et bougainvilliers modélisés dans Blender (tools/blender/trees.py → models/trees.glb),
  // feuillage qui bouge au vent. Au loin : une silhouette légère. L'espèce de chaque arbre est tirée au hasard (pas une donnée).
  let treeTick = () => {};
  const initTrees = BUSH => {
    const T = CITY.trees, nT = T.length / 3, n = nT + BUSH.length, det = Q === 'low' ? 0 : 1, isB = i => i >= nT;
    // silhouette lointaine : une sphère habillée du feuillage peint de l'atlas, découpée par l'alpha
    const farLeaf = new THREE.TextureLoader().load('tex/leaf_atlas.png'); farLeaf.colorSpace = THREE.SRGBColorSpace;
    const crownMat = new THREE.MeshStandardMaterial({ roughness: 0.95, map: farLeaf, alphaTest: 0.35, side: THREE.DoubleSide });
    crownMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv = fract(uv * vec2(3.0, 2.0)) * 0.44 + vec2(0.03, 0.53);'); };
    const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), crownMat, n);
    const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.2, 0.32, 1, 6).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: '#5b4a3a', roughness: 1 }), n);
    const M = new THREE.Matrix4(), Qt = new THREE.Quaternion(), GC = ['#c8d0b8', '#d8dcc4', '#b8c4a8', '#e0dcc0', '#ccd0b0'].map(col);
    const TX = new Float32Array(n), TZ = new Float32Array(n), TY = new Float32Array(n), TS_ = new Float32Array(n);
    const crownM = new Float32Array(n * 16), trunkM = new Float32Array(n * 16);
    let x = 0, z = 0; const RT = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      if (isB(i)) {
        // buisson des espaces verts OSM : silhouette basse au loin, pas de tronc
        const [bx, bz, k] = BUSH[i - nT], y = groundAt(bx, bz); TX[i] = bx; TZ[i] = bz; TY[i] = y; TS_[i] = (k - 1.4) / 2.4;
        Qt.setFromAxisAngle(V(0, 1, 0), k * 7);
        M.compose(V(bx, y + k * 0.3, bz), Qt, V(k * 1.2, k * 0.8, k * 1.2)); M.toArray(crownM, i * 16);
        crown.setColorAt(i, GC[i % 5].clone().multiplyScalar(0.75 + 0.3 * ((i * 0.618) % 1)));
        continue;
      }
      x = i ? x + T[i * 3] : T[0]; z = i ? z + T[i * 3 + 1] : T[1];
      const sr = T[i * 3 + 2], s = (sr >= 1000 ? sr - 1000 : sr) / 250, y = groundAt(x, z), r = 2.4 + s * 3.2, hb = (sr >= 1000 ? 3.4 : 2.2) + s * 2.2;
      if (sr >= 1000) RT[i] = 1;
      TX[i] = x; TZ[i] = z; TY[i] = y; TS_[i] = s;
      Qt.setFromAxisAngle(V(0, 1, 0), s * 40);
      M.compose(V(x, y + hb + r * 0.55, z), Qt, V(r, r * 0.72, r * (0.85 + s * 0.3))); M.toArray(crownM, i * 16);
      crown.setColorAt(i, GC[i % 5].clone().multiplyScalar(0.8 + 0.4 * ((i * 0.618) % 1)));
      M.compose(V(x, y - 0.2, z), Qt, V(1, hb + r * 0.3, 1)); M.toArray(trunkM, i * 16);
    }
    crown.instanceMatrix.array.set(crownM); trunk.instanceMatrix.array.set(trunkM);
    [crown, trunk].forEach(o => { o.castShadow = o === crown; o.receiveShadow = true; o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(o); });
    if (Q !== 'low') {
      const R = 330, CELL = 120, grid = new Map();
      for (let i = 0; i < n; i++) { const k = Math.floor(TX[i] / CELL) + ',' + Math.floor(TZ[i] / CELL); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); }
      const hs = i => { const v = Math.sin(i * 12.9898) * 43758.5453; return v - Math.floor(v); };
      const VAR = i => { const h = hs(i), v = (hs(i + 7) < 0.5 ? 0 : 1); if (isB(i)) return (h < 0.85 || inRennes(TX[i]) ? 'shrub' : 'bougain') + v; if (RT[i]) return (h < 0.55 ? 'neem' : 'mango') + v; return (h < 0.5 ? 'neem' : h < 0.75 ? 'mango' : h < 0.88 ? 'flamb' : 'bougain') + v; };
      const windU = { value: 0 };
      const leafMat = new THREE.MeshStandardMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
      leafMat.onBeforeCompile = sh => {
        sh.uniforms.uWind = windU;
        sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec4 wo = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float ph = wo.x * 0.11 + wo.z * 0.07;
            float k = max(transformed.y - 1.5, 0.0) * 0.022;
            transformed.x += sin(uWind * 1.3 + ph + transformed.y * 0.4) * k; transformed.z += cos(uWind * 1.1 + ph * 1.3) * k * 0.7; }`);
      };
      const woodMat = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 0.95 });
      let models = null, hidden = new Set(), lastK = '';
      GLB.load('models/trees.glb', gl => {
        models = {};
        gl.scene.traverse(o => {
          if (!o.isMesh) return;
          const [name, part] = o.name.split('_'); const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
          if (part === 'leaf' && o.material.map) { leafMat.map = o.material.map; leafMat.map.anisotropy = 4; leafMat.needsUpdate = true; }
          (models[name] = models[name] || {})[part] = { g, m: null, cap: 0 };
        });
        lastK = '';
      }, undefined, e => console.warn('trees', e));
      anim.push(t => { windU.value = t; });
      const ensure = (e, mat, cnt) => {
        if (e.m && e.cap >= cnt) return;
        if (e.m) { scene.remove(e.m); e.m.dispose(); }
        e.cap = Math.ceil(cnt * 1.5 + 32); e.m = new THREE.InstancedMesh(e.g, mat, e.cap);
        e.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); e.m.castShadow = true; e.m.receiveShadow = true; e.m.frustumCulled = false; scene.add(e.m);
      };
      treeTick = () => {
        if (!models) return;
        const c = camera.position, k = Math.round(c.x / 25) + ',' + Math.round(c.y / 25) + ',' + Math.round(c.z / 25);
        if (k === lastK) return; lastK = k;
        const near = [], ci = Math.floor(c.x / CELL), cj = Math.floor(c.z / CELL), rr = Math.ceil(R / CELL);
        if (c.y < R + 60) for (let a = -rr; a <= rr; a++) for (let b = -rr; b <= rr; b++) {
          const L = grid.get((ci + a) + ',' + (cj + b)); if (!L) continue;
          for (const i of L) if (Math.hypot(TX[i] - c.x, TY[i] - c.y, TZ[i] - c.z) < R) near.push(i);
        }
        // remet en place les silhouettes qui ne sont plus proches, masque les nouvelles
        const now = new Set(near);
        hidden.forEach(i => { if (!now.has(i)) { crown.instanceMatrix.array.set(crownM.subarray(i * 16, i * 16 + 16), i * 16); trunk.instanceMatrix.array.set(trunkM.subarray(i * 16, i * 16 + 16), i * 16); } });
        now.forEach(i => { if (!hidden.has(i)) { crown.instanceMatrix.array.fill(0, i * 16, i * 16 + 16); trunk.instanceMatrix.array.fill(0, i * 16, i * 16 + 16); } });
        hidden = now; crown.instanceMatrix.needsUpdate = trunk.instanceMatrix.needsUpdate = true;
        const by = {}; near.forEach(i => { (by[VAR(i)] = by[VAR(i)] || []).push(i); });
        Object.keys(models).forEach(name => {
          const L = by[name] || [], md = models[name];
          ['wood', 'leaf'].forEach(part => {
            const e = md[part]; if (!e) return; ensure(e, part === 'leaf' ? leafMat : woodMat, L.length);
            L.forEach((i, j) => {
              const s = TS_[i], sc = isB(i) ? 0.8 + s * 1.0 : name.startsWith('bougain') ? 0.9 + s * 0.4 : 0.75 + s * 0.55;
              Qt.setFromAxisAngle(V(0, 1, 0), hs(i + 3) * 6.28); M.compose(V(TX[i], TY[i] - 0.15, TZ[i]), Qt, V(sc, sc * (0.9 + hs(i + 5) * 0.2), sc));
              e.m.setMatrixAt(j, M);
              if (part === 'leaf') e.m.setColorAt(j, col('#ffffff').multiplyScalar(0.82 + hs(i + 9) * 0.3));
            });
            e.m.count = L.length; e.m.instanceMatrix.needsUpdate = true; if (e.m.instanceColor) e.m.instanceColor.needsUpdate = true;
          });
        });
      };
    }
  };
  // Mosquées (building=mosque dans OSM) : un minaret à l'angle le plus éloigné, une coupole sur les grandes ; deux minarets pour la Divinité
  {
    const parts = [], W = col('#f2ede2'), G = col('#5f9a6e'), GOLD = col('#d6b062');
    const minaret = (x, z, y0, h) => {
      parts.push({ g: at(new THREE.CylinderGeometry(1.3, 1.6, h, 10), x, y0 + h / 2, z), c: W });
      parts.push({ g: at(new THREE.CylinderGeometry(2.2, 2.0, 0.9, 10), x, y0 + h * 0.78, z), c: W });
      parts.push({ g: at(new THREE.ConeGeometry(1.5, 4, 10), x, y0 + h + 2, z), c: G });
    };
    mosques.forEach(m => {
      let far = m.p[0], fd = 0; m.p.forEach(q => { const d = Math.hypot(q[0] - m.cx, q[1] - m.cz); if (d > fd) { fd = d; far = q; } });
      const ix = far[0] + (m.cx - far[0]) * 0.12, iz = far[1] + (m.cz - far[1]) * 0.12, h = Math.max(18, (m.top - m.base) + 12);
      const div = MK.divinite && Math.hypot(m.cx - MK.divinite[0], m.cz - MK.divinite[2]) < 45;
      minaret(ix, iz, m.base, div ? 42 : h);
      if (div) minaret(m.cx * 2 - ix, m.cz * 2 - iz, m.base, 42);
      if (fd > 9) { const r = Math.min(fd * 0.35, 9), g = new THREE.SphereGeometry(1, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(r, r * 0.9, r); g.translate(m.cx, m.top, m.cz); parts.push({ g, c: div ? W : G }); parts.push({ g: at(new THREE.ConeGeometry(0.4, 2.5, 6), m.cx, m.top + r * 0.9 + 1, m.cz), c: GOLD }); }
    });
    if (parts.length) add(new THREE.Mesh(merge(parts), vmat));
  }
  /* La mosquée de la Divinité (1997), modélisée dans Blender d'après les photos de Wikimedia Commons
     (tools/blender/mosque.py → models/mosque_divinite.glb). Les minarets regardent la mer, comme en vrai. */
  if (MK.divinite) {
    const [dx, , dz] = MK.divinite; let best = 0, low = Infinity;
    for (let k = 0; k < 36; k++) { const a = k / 36 * Math.PI * 2, h = groundAt(dx + Math.sin(a) * 160, dz + Math.cos(a) * 160); if (h < low) { low = h; best = a; } }
    GLB.load('models/mosque_divinite.glb', gl => {
      const r = gl.scene; r.position.set(dx, groundAt(dx, dz) + 0.5, dz); r.rotation.y = best;
      r.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; const m = o.material; if (m.map) m.map.anisotropy = 4; } });
      add(r);
    }, undefined, e => console.warn('mosque', e));
  }

  /* ───── Verdure : buissons et arbres dans les espaces verts OSM, palmiers le long de la Corniche ───── */
  {
    const mask = document.createElement('canvas'), MS = 0.25; mask.width = Math.round(BW * MS); mask.height = Math.round(BH * MS);
    const mx = mask.getContext('2d', { willReadFrequently: true });
    mx.setTransform(MS, 0, 0, MS, -X0 * MS, -Z0 * MS); mx.fillStyle = '#fff';
    CITY.areas.green.forEach(f => { const p = unpack(f, 0, 2); mx.beginPath(); p.forEach(([a, b], i) => (i ? mx.lineTo(a, b) : mx.moveTo(a, b))); mx.closePath(); mx.fill(); });
    const md = mx.getImageData(0, 0, mask.width, mask.height).data;
    const green = (x, z) => { const i = Math.floor((x - X0) * MS), j = Math.floor((z - Z0) * MS); return i >= 0 && j >= 0 && i < mask.width && j < mask.height && md[(j * mask.width + i) * 4] > 127; };
    const N = Q === 'low' ? 2500 : 6000, geo = new THREE.IcosahedronGeometry(1, 1);
    const BUSH = [];
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V(1, 1, 1), ps = V(0, 0, 0), GC = [col('#3d4f27'), col('#4a5a2c'), col('#56602f'), col('#62683a')];
    let n = 0;
    for (let t = 0; t < N * 20 && n < N; t++) {
      const x = X0 + rnd() * BW, z = Z0 + rnd() * BH;
      if (!green(x, z)) continue;
      const y = groundAt(x, z); if (y < 0.5) continue;
      const k = 1.4 + rnd() * 2.4;
      ps.set(x, y + k * 0.3, z); sc.set(k * (1 + rnd() * 0.5), k * (0.7 + rnd() * 0.3), k * (1 + rnd() * 0.5)); q.setFromEuler(new THREE.Euler(0, rnd() * 6, 0));
      BUSH.push([x, z, k]); n++;
    }
    initTrees(BUSH);
    // palmiers sur le côté mer des grandes routes qui longent la côte
    const palms = [], seaSide = (x, z) => groundAt(x, z) < 0;
    CITY.roads.forEach(r => {
      if (RCLS[r[0]] !== 'trunk' && RCLS[r[0]] !== 'primary') return;
      const p = unpack(r, 3, 4); let acc = 0;
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
        const nx = -(bz - az) / L, nz = (bx - ax) / L;
        for (let s = (36 - acc % 36); s < L; s += 36) {
          const x = ax + (bx - ax) * s / L, z = az + (bz - az) * s / L;
          [1, -1].forEach(sd => {
            const px = x + nx * sd * (RW[r[0]] / 2 + 3), pz = z + nz * sd * (RW[r[0]] / 2 + 3);
            if (seaSide(px + nx * sd * 60, pz + nz * sd * 60) && groundAt(px, pz) > 0.8) palms.push({ x: px, y: groundAt(px, pz) - 0.2, z: pz, ry: rnd() * 6, h: 9 + rnd() * 4 });
          });
        }
        acc += L;
      }
    });
    if (palms.length) instGLB('models/palm.glb', palms.slice(0, 700)).catch(() => {});
    const baobabs = [];
    for (let t = 0; t < 6000 && baobabs.length < (Q === 'low' ? 12 : Q === 'mid' ? 28 : 60); t++) { const x = X0 + rnd() * BW, z = Z0 + rnd() * BH; if (green(x, z) && groundAt(x, z) > 2) baobabs.push({ x, y: groundAt(x, z) - 0.3, z, ry: rnd() * 6, h: 11 + rnd() * 6 }); }
    if (baobabs.length) instGLB('models/baobab.glb', baobabs).catch(() => {});
  }

  /* ───── Le Monument de la Renaissance africaine, à sa place sur la colline ─────
     Modèle « statut de la rennaissance senegal » de dobidomb (Sketchfab, CC BY 4.0), allégé (models/monument.glb) ; 52 m de haut comme le vrai. */
  const M0 = MK.monument || [0, 100, 0];
  {
    const statue = new THREE.Group(), gy = groundAt(M0[0], M0[2]);
    statue.position.set(M0[0], gy, M0[2]); statue.rotation.y = -0.55; scene.add(statue);
    // esplanade
    const parts = [];
    [[30, 2.6, '#bfae92'], [25, 1.6, '#cdbd9f'], [21, 0.8, '#d9c9ad']].forEach(([r, hh, c]) => parts.push({ g: at(new THREE.CylinderGeometry(r, r + 0.8, hh + 5, 28), M0[0], gy - 5 + (hh + 5) / 2, M0[2]), c: col(c) }));
    add(new THREE.Mesh(merge(parts), vmat));
    const key = new THREE.SpotLight('#f2ecff', 0, 700, 0.42, 0.6, 1.6);
    key.position.set(M0[0] - 90, gy + 80, M0[2] + 140); key.target.position.set(M0[0], gy + 30, M0[2]); scene.add(key, key.target);
    nightAnim.push(() => { key.intensity = 60000 * Math.max(0, S.night - 0.2); });
    const bronze = new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, metalness: 0.18, roughness: 0.62, clearcoat: 0.1, clearcoatRoughness: 0.6 });
    const place = r => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(r.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(r.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(r.col, 3)); g.setIndex(new THREE.BufferAttribute(r.ind, 1));
      const m = new THREE.Mesh(g, bronze); m.castShadow = m.receiveShadow = true; statue.add(m);
    };
    const fallback = () => {
      statue.scale.setScalar(52 / 60);
      try { const w = new Worker(new URL('./dakar_worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { place(e.data); w.terminate(); }; w.onerror = () => setTimeout(() => place(sculpt(0.3)), 0); w.postMessage({ h: Q === 'low' ? 0.46 : 0.3 }); }
      catch (e) { setTimeout(() => place(sculpt(0.3)), 700); }
    };
    // le modèle fait 1,9 unité de haut, socle compris, face vers +z
    const MS = 52 / 1.9;
    setTimeout(() => GLB.load('models/monument.glb', gl => {
      const r = gl.scene; r.scale.setScalar(MS); r.position.y = 0.95 * MS + 0.6;
      r.traverse(o => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        const m = o.material; m.emissiveMap = null; m.emissive.set('#ff9f55'); m.emissiveIntensity = 0; m.needsUpdate = true;
        nightAnim.push(() => { m.emissiveIntensity = S.night * S.night * 0.05; });
      });
      statue.add(r);
    }, undefined, e => { console.warn('monument', e); fallback(); }), 400);
  }

  /* Le phare des Mamelles (1864), sur la seconde colline. Modélisé dans Blender d'après les photos de Wikimedia Commons
     (tools/blender/lighthouse.py → models/lighthouse.glb) : tour ronde, galerie, lanterne à montants sous coupole, antennes,
     radôme, logements des gardiens, terrasses en talus, portail. Les cotes sont estimées sur les photos. La lanterne s'allume la nuit. */
  if (MK.lighthouse) {
    const [lx, , lz] = MK.lighthouse, ly = groundAt(lx, lz), ROT = 0.35;
    const lampAt = V(3.2, 12.6, -1.0).applyAxisAngle(V(0, 1, 0), ROT).add(V(lx, ly, lz));
    const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: SOFT, color: '#ffd9a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    flare.position.copy(lampAt); flare.scale.setScalar(90); scene.add(flare);
    let glow = 0, lampMats = [];
    nightAnim.push(() => { glow = Math.max(0, S.night - 0.25) / 0.75; if (reduce) { flare.material.opacity = glow * 0.5; flare.visible = glow > 0.01; } lampMats.forEach(m => { m.emissiveIntensity = 0.15 + S.lamp * 4; }); });
    anim.push(t => { const b = Math.pow(Math.max(0, Math.sin(t * 1.4)), 6); flare.material.opacity = glow * (0.25 + b * 0.75); flare.visible = glow > 0.01; });
    GLB.load('models/lighthouse.glb', gl => {
      const r = gl.scene; r.position.set(lx, ly, lz); r.rotation.y = ROT;
      r.traverse(o => {
        if (!o.isMesh) return; o.castShadow = o.receiveShadow = true;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        ms.forEach(m => { if (/lamp/.test(m.name)) { m.emissive.set('#ffb860'); lampMats.push(m); } if (m.map) m.map.anisotropy = 4; });
      });
      add(r); nightAnim.forEach(f => f());
    }, undefined, e => console.warn('lighthouse', e));
  }

  /* Pirogues peintes, tirées sur la plage de Ouakam et à l'ancre devant */
  if (MK.ouakam_beach) {
    const SETS = [['#c0392b', '#f1c40f', '#2a6fb6'], ['#1f8a5b', '#f4d03f', '#c0392b'], ['#2a6fb6', '#f5f0e6', '#d35400'], ['#f1c40f', '#c0392b', '#1f8a5b']];
    const [bx, , bz] = MK.ouakam_beach, spots = [];
    for (let t = 0; t < 4000 && spots.length < 12; t++) {
      const a = rnd() * Math.PI * 2, r = 20 + rnd() * 160, x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r, g = groundAt(x, z);
      if (g < -0.6 && g > -3.5 && spots.every(s => Math.hypot(s[0] - x, s[1] - z) > 14)) spots.push([x, z, rnd() * 6]);
    }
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
      // vraie pirogue (« Piroga », Alex Martire), teintée
      glb('models/pirogue.glb').then(gl => {
        const m = gl.scene.clone(true); m.rotation.y = Math.PI / 2; m.scale.setScalar(0.78); m.position.y = 0.35;
        m.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.copy(set[i % 3]).lerp(col('#ffffff'), 0.25); o.castShadow = true; } });
        b.remove(drawn); b.add(m);
      }).catch(() => {});
      anim.push(t => { b.position.set(x, WATER_Y + 0.22 + Math.sin(t * 1.3 + i * 1.7) * 0.07, z); b.rotation.z = Math.sin(t * 1.1 + i) * 0.04; });
    });
  }

  /* Éclairage public le long des rues revêtues : des points chauds qui s'allument au crépuscule */
  {
    const P = [];
    CITY.roads.forEach(r => {
      if (r[1] !== 1) return;
      const step = RW[r[0]] >= 10 ? 32 : 45, p = unpack(r, 3, 4); let acc = 0;
      for (let i = 0; i < p.length - 1; i++) {
        const [ax, az] = p[i], [bx, bz] = p[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1) continue;
        const nx = -(bz - az) / L, nz = (bx - ax) / L, off = RW[r[0]] / 2 + 0.6;
        for (let s = (step - acc % step); s < L; s += step) { const x = ax + (bx - ax) * s / L + nx * off, z = az + (bz - az) * s / L + nz * off; P.push(x, groundAt(x, z) + 8, z); }
        acc += L;
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const lm = new THREE.PointsMaterial({ map: SOFT, color: '#ffc27a', size: 9, sizeAttenuation: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
    const pts = new THREE.Points(g, lm); pts.frustumCulled = false; scene.add(pts);
    nightAnim.push(() => { lm.opacity = Math.min(1, S.lamp * 0.7); pts.visible = S.lamp > 0.02; });
  }

  /* ───── Balises : une colonne de lumière douce au-dessus de chaque lieu ───── */
  const byId = {}, hits = [], beacons = [];
  const BEAM = 240, beaconGeo = new THREE.CylinderGeometry(4.5, 4.5, BEAM, 20, 1, true); beaconGeo.translate(0, BEAM / 2, 0);
  PLACES.forEach(n => {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uC: { value: col(n.color) }, uA: { value: 0.22 }, uT: { value: 0 } },
      vertexShader: 'varying float vY; varying vec3 vN, vV; void main(){ vY = position.y; vec4 w = modelMatrix * vec4(position,1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: 'varying float vY; varying vec3 vN, vV; uniform vec3 uC; uniform float uA, uT; void main(){ float e = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 1.5); float f = smoothstep(' + BEAM.toFixed(1) + ', 20.0, vY) * smoothstep(0.0, 12.0, vY); float r = 0.75 + 0.25 * sin(vY * 0.1 - uT * 2.0); gl_FragColor = vec4(uC * (0.35 + e) * f * r * uA, 1.0); }'
    });
    const beacon = new THREE.Mesh(beaconGeo, mat);
    beacon.position.set(n.pos[0], n.y + n.lh + 4, n.pos[1]); beacon.renderOrder = 2; beacon.frustumCulled = false;
    scene.add(beacon); beacons.push(beacon);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(n.hr, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set(n.pos[0], n.y + n.lh * 0.45, n.pos[1]); hit.userData.id = n.id; scene.add(hit); hits.push(hit);
    byId[n.id] = { ...n, beacon, hover: 0, hoverGoal: 0, label: null, world: V(n.pos[0], n.y, n.pos[1]) };
  });

  /* ───── Itinéraire (GPS) : du dernier lieu visité au suivant, par les vraies rues (Dijkstra sur le graphe OSM) ───── */
  const NXs = [], NZs = [], ADJ = [], ADJC = [], key = new Map(), roadNodes = [];
  const COST = { motorway: 0.7, trunk: 0.7, trunk_link: 0.8, primary: 0.75, primary_link: 0.8, secondary: 0.8, secondary_link: 0.85, tertiary: 0.9, busway: 0.9, unclassified: 1, residential: 1, living_street: 1.2, service: 1.3, track: 1.5, pedestrian: 1.4 };
  const node = (x, z) => { const k = x + ',' + z; let i = key.get(k); if (i === undefined) { i = NXs.length; key.set(k, i); NXs.push(x / 4); NZs.push(z / 4); ADJ.push([]); ADJC.push([]); } return i; };
  CITY.roads.forEach(r => {
    const c = COST[RCLS[r[0]]] || 1; let x = r[3], z = r[4], a = node(x, z); const ids = [a];
    for (let k = 5; k < r.length; k += 2) { x += r[k]; z += r[k + 1]; const b = node(x, z), L = Math.hypot(NXs[b] - NXs[a], NZs[b] - NZs[a]) * c; ADJ[a].push(b, L); ADJ[b].push(a, L); ADJC[a].push(r[0]); ADJC[b].push(r[0]); ids.push(b); a = b; }
    roadNodes.push(ids);
  });
  // le plus grand réseau connexe : on n'accroche les lieux qu'à lui
  const comp = new Int32Array(NXs.length).fill(-1); let bestC = -1, bestN = 0;
  for (let s = 0, cId = 0; s < NXs.length; s++) {
    if (comp[s] >= 0) continue; const st = [s]; comp[s] = cId; let n = 0;
    while (st.length) { const u = st.pop(); if (!inRennes(NXs[u])) n++; const A = ADJ[u]; for (let k = 0; k < A.length; k += 2) if (comp[A[k]] < 0) { comp[A[k]] = cId; st.push(A[k]); } }
    if (n > bestN) { bestN = n; bestC = cId; } cId++;
  }
  // Rennes a son propre réseau ; un passage à pied traverse la couture pour que l'itinéraire aille d'une ville à l'autre (les voitures ne le prennent pas)
  let bestR = -1;
  if (RG) {
    const cnt = new Map(); for (let i = 0; i < NXs.length; i++) if (NXs[i] > RNX) cnt.set(comp[i], (cnt.get(comp[i]) || 0) + 1);
    let bn = 0; cnt.forEach((n, c) => { if (n > bn) { bn = n; bestR = c; } });
    const near = (c, x, z) => { let bi = -1, bd = Infinity; for (let i = 0; i < NXs.length; i++) { if (comp[i] !== c) continue; const d = (NXs[i] - x) ** 2 + (NZs[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
    const zc = (RG.rennes.z[0] + RG.rennes.z[1]) / 2, a = near(bestC, SEAM[0], zc), b = near(bestR, RNX, zc), ped = RCLS.indexOf('pedestrian');
    if (a >= 0 && b >= 0) { const L = Math.hypot(NXs[b] - NXs[a], NZs[b] - NZs[a]); ADJ[a].push(b, L); ADJ[b].push(a, L); ADJC[a].push(ped); ADJC[b].push(ped); }
  }
  const snap = (x, z) => { let bi = -1, bd = Infinity; for (let i = 0; i < NXs.length; i++) { if (comp[i] !== bestC && comp[i] !== bestR) continue; const d = (NXs[i] - x) ** 2 + (NZs[i] - z) ** 2; if (d < bd) { bd = d; bi = i; } } return bi; };
  PLACES.forEach(n => { byId[n.id].node = snap(n.pos[0], n.pos[1]); });
  function dijkstra(s, t) {
    const n = NXs.length, dist = new Float64Array(n).fill(Infinity), prev = new Int32Array(n).fill(-1), heap = [[0, s]]; dist[s] = 0;
    const push = e => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
    while (heap.length) {
      const [d, u] = pop(); if (d > dist[u]) continue; if (u === t) break;
      const A = ADJ[u]; for (let k = 0; k < A.length; k += 2) { const v = A[k], nd = d + A[k + 1]; if (nd < dist[v]) { dist[v] = nd; prev[v] = u; push([nd, v]); } }
    }
    const path = []; for (let u = t; u >= 0; u = prev[u]) { path.push(u); if (u === s) break; }
    return path[path.length - 1] === s ? path.reverse() : [];
  }
  const routeMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uT: { value: 0 }, uC: { value: col('#ffad4d') } },
    vertexShader: 'attribute float aD; varying float vD; void main(){ vD = aD; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vD; uniform float uT; uniform vec3 uC; void main(){ float d = fract(vD * 0.035 - uT * 0.9); float a = mix(0.45, 1.0, smoothstep(0.35, 0.5, d) * smoothstep(0.85, 0.7, d)); gl_FragColor = vec4(uC * a * 1.8, 1.0); }'
  });
  const routeMesh = new THREE.Mesh(new THREE.BufferGeometry(), routeMat); routeMesh.renderOrder = 3; routeMesh.frustumCulled = false; scene.add(routeMesh);
  let routePts = [], lastPlace = 'me';
  function setRoute(pts) {
    routePts = pts;
    if (!pts.length) { routeMesh.visible = false; return; }
    const P = [], Dd = [], I = []; let dist = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1, hw = 3, nx = -dz / L * hw, nz = dx / L * hw;
      const o = P.length / 3;
      P.push(a[0] + nx, a[2], a[1] + nz, a[0] - nx, a[2], a[1] - nz, b[0] - nx, b[2], b[1] - nz, b[0] + nx, b[2], b[1] + nz);
      Dd.push(dist, dist, dist + L, dist + L); dist += L;
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aD', new THREE.Float32BufferAttribute(Dd, 1)); g.setIndex(I);
    routeMesh.geometry.dispose(); routeMesh.geometry = g; routeMesh.visible = true;
  }
  function routeFrom(a, b) {
    const A = byId[a], B = byId[b];
    if (!A || !B || A.node < 0 || B.node < 0) return [];
    const path = dijkstra(A.node, B.node);
    const raw = [[A.pos[0], A.pos[1]], ...path.map(i => [NXs[i], NZs[i]]), [B.pos[0], B.pos[1]]], out = [];
    // découpe tous les 12 m pour suivre le relief, posé à 1,5 m au-dessus du sol
    raw.forEach((p, i) => {
      if (i === 0) { out.push([p[0], p[1], Math.max(groundAt(p[0], p[1]), 0) + 1.5]); return; }
      const q = raw[i - 1], L = Math.hypot(p[0] - q[0], p[1] - q[1]), n = Math.max(1, Math.ceil(L / 12));
      for (let k = 1; k <= n; k++) { const x = q[0] + (p[0] - q[0]) * k / n, z = q[1] + (p[1] - q[1]) * k / n; out.push([x, z, Math.max(groundAt(x, z), 0) + 1.5]); }
    });
    return out;
  }

  // véhicules et mobilier modélisés dans Blender : une promesse partagée (null si le fichier manque, la scène garde ses formes simples)
  const PROPS = new Promise(res => GLB.load('models/props.glb', gl => {
    const out = {}; gl.scene.updateMatrixWorld(true);
    gl.scene.traverse(o => { if (o.isMesh) { const g = o.geometry.clone(); g.applyMatrix4(o.matrixWorld); g.rotateY(Math.PI); out[o.name] = g; } });
    res(out);
  }, undefined, e => { console.warn('props', e); res(null); }));
  /* ───── La vie : voitures, taxis et cars rapides sur les vraies rues ; passants et coureurs ; foot sur la plage ; mouettes ─────
     Les rues sont celles d'OSM ; ce qui y circule est une mise en scène (aucune donnée de trafic). */
  const SPEED = { motorway: 17, trunk: 15, trunk_link: 10, primary: 13, primary_link: 9, secondary: 11, secondary_link: 8, tertiary: 9, unclassified: 7, residential: 6.5, living_street: 4, service: 5, busway: 10 };
  // le réseau de Rennes est à part (la couture n'a pas de rue) : son plus grand réseau connexe a aussi sa circulation
  const main = i => comp[i] === bestC || comp[i] === bestR;
  const edgeCls = (u, v) => { const A = ADJ[u]; for (let k = 0; k < A.length; k += 2) if (A[k] === v) return RCLS[ADJC[u][k >> 1]]; return 'residential'; };
  // au carrefour : plutôt tout droit, plutôt la grande rue (voitures) ; au hasard (piétons)
  function nextNode(prev, u, car) {
    const A = ADJ[u]; if (A.length <= 2 && A[0] === prev) return prev;
    const hx = NXs[u] - NXs[prev], hz = NZs[u] - NZs[prev], hl = Math.hypot(hx, hz) || 1;
    let best = prev, bw = -1;
    for (let k = 0; k < A.length; k += 2) {
      const v = A[k]; if (v === prev) continue;
      const cls = RCLS[ADJC[u][k >> 1]]; if (car && !SPEED[cls]) continue;
      const dx = NXs[v] - NXs[u], dz = NZs[v] - NZs[u], st = (dx * hx + dz * hz) / ((Math.hypot(dx, dz) || 1) * hl);
      const w = car ? (1.3 + st) * SPEED[cls] * (0.4 + rnd()) : (1.2 + st) * rnd();
      if (w > bw) { bw = w; best = v; }
    }
    return best;
  }
  // des segments où poser les gens et les voitures : pondérés par la longueur et, pour les voitures, par la taille de la rue
  const SEG = [];
  CITY.roads.forEach((r, ri) => { const ids = roadNodes[ri]; for (let j = 0; j < ids.length - 1; j++) if (main(ids[j])) SEG.push([ids[j], ids[j + 1], r[0]]); });
  const pickSeg = (w, near) => {
    for (let t = 0; t < 400; t++) {
      const sg = SEG[Math.floor(rnd() * SEG.length)], cls = RCLS[sg[2]];
      if (rnd() > w(cls)) continue;
      if (near && Math.hypot(NXs[sg[0]] - near[0], NZs[sg[0]] - near[1]) > near[2]) continue;
      return sg;
    }
    return SEG[Math.floor(rnd() * SEG.length)];
  };
  function movers(n, o) {
    const U = new Int32Array(n), Vv = new Int32Array(n), T = new Float32Array(n), Ln = new Float32Array(n), Sp = new Float32Array(n), Off = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const sg = o.spawn(i);
      U[i] = sg[0]; Vv[i] = sg[1]; Ln[i] = Math.hypot(NXs[sg[1]] - NXs[sg[0]], NZs[sg[1]] - NZs[sg[0]]) || 1; T[i] = rnd() * Ln[i];
      Sp[i] = o.speed(RCLS[sg[2]], i); Off[i] = o.off(RCLS[sg[2]], i);
    }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), p = V(0, 0, 0), one = V(1, 1, 1), Y = V(0, 1, 0);
    const place = (i, t, slot = i) => {
      const u = U[i], v = Vv[i], f = T[i] / Ln[i], dx = (NXs[v] - NXs[u]) / Ln[i], dz = (NZs[v] - NZs[u]) / Ln[i];
      const x = NXs[u] + (NXs[v] - NXs[u]) * f - dz * Off[i], z = NZs[u] + (NZs[v] - NZs[u]) * f + dx * Off[i];
      if (o.cull) { const c = camera.position; if ((x - c.x) ** 2 + (z - c.z) ** 2 + (Math.max(0, c.y - 20)) ** 2 > o.cull * o.cull) return false; }
      p.set(x, Math.max(groundAt(x, z), 0.2) + (o.bob ? Math.abs(Math.sin(t * Sp[i] * 5 + i)) * 0.06 : 0), z);
      q.setFromAxisAngle(Y, Math.atan2(dx, dz)); M.compose(p, q, one);
      o.meshes.forEach(m => m.setMatrixAt(slot, M));
      if (o.cull && slot !== i) o.attrs.forEach((a, k) => { const sz = a.itemSize; a.array.set(srcA[k].subarray(i * sz, i * sz + sz), slot * sz); });
      return true;
    };
    // o.cull : on ne dessine que ceux qui sont à moins de o.cull mètres de la caméra, tassés en tête du tableau (leurs attributs suivent)
    let srcA = null;
    if (o.cull) srcA = o.attrs.map(a => a.array.slice());
    o.meshes.forEach(m => { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; });
    anim.push((t, dt) => {
      let j = 0;
      for (let i = 0; i < n; i++) {
        T[i] += Sp[i] * dt;
        let guard = 0;
        while (T[i] >= Ln[i] && guard++ < 4) {
          T[i] -= Ln[i]; const w = nextNode(U[i], Vv[i], o.car); U[i] = Vv[i]; Vv[i] = w;
          Ln[i] = Math.hypot(NXs[w] - NXs[U[i]], NZs[w] - NZs[U[i]]) || 1;
          const cls = edgeCls(U[i], w); Sp[i] = o.speed(cls, i); Off[i] = o.off(cls, i);
        }
        if (place(i, t, o.cull ? j : i) !== false) j++;
      }
      o.meshes.forEach(m => { m.instanceMatrix.needsUpdate = true; if (o.cull) { m.count = j; m.visible = j > 0; } });
      if (o.cull) o.attrs.forEach(a => { a.needsUpdate = true; });
    });
  }
  // voitures (vers +z) : caisse, habitacle vitré ; taxis jaunes et noirs, voitures blanches, grises, noires ; cars rapides jaunes et bleus
  const carGeo = (() => {
    const a = new THREE.BoxGeometry(1.75, 0.75, 4.2).translate(0, 0.62, 0), b = new THREE.BoxGeometry(1.55, 0.6, 2.1).translate(0, 1.27, -0.25);
    return merge([{ g: a, c: col('#ffffff') }, { g: b, c: col('#2a2d33') }]);
  })();
  const busGeo = merge([{ g: new THREE.BoxGeometry(2.0, 0.9, 5.6).translate(0, 0.75, 0), c: col('#2a5fb0') }, { g: new THREE.BoxGeometry(2.0, 1.05, 5.6).translate(0, 1.72, 0), c: col('#f2c12e') },
    { g: new THREE.BoxGeometry(1.7, 0.25, 4.2).translate(0, 2.37, -0.3), c: col('#f1efe9') }, { g: new THREE.BoxGeometry(2.02, 0.5, 4.0).translate(0, 1.9, -0.4), c: col('#20242a') }]);
  const lampGeo = len => merge([[-0.62, 1], [0.62, 1], [-0.62, -1], [0.62, -1]].map(([x, s]) => ({ g: new THREE.BoxGeometry(0.32, 0.16, 0.06).translate(x, 0.78, s * (len / 2 + 0.02)), c: col(s > 0 ? '#fff4dc' : '#ff2a1a') })));
  const lampMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  nightAnim.push(() => { lampMat.color.setScalar(0.6 + S.lamp * 5); });
  {
    const NC = Q === 'low' ? 450 : 1100, NB = Q === 'low' ? 40 : 90;
    const CARC = ['#f0efe9', '#f0efe9', '#d9dadc', '#9a9ca1', '#1d1e22', '#f2c400', '#f2c400', '#7a1f1f', '#23395d'].map(col);
    const cars = new THREE.InstancedMesh(carGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.4 }), NC);
    for (let i = 0; i < NC; i++) cars.setColorAt(i, CARC[i % CARC.length]);
    const carL = new THREE.InstancedMesh(lampGeo(4.2), lampMat, NC);
    const buses = new THREE.InstancedMesh(busGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), NB);
    const busL = new THREE.InstancedMesh(lampGeo(5.6), lampMat, NB);
    // carrosseries modélisées dans Blender (tools/blender/props.py) : la caisse prend la couleur de l'instance, le reste garde la sienne
    const carF = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2 }), NC);
    carF.castShadow = true; scene.add(carF);
    PROPS.then(P => { if (!P) return; cars.geometry = P.car_paint; carF.geometry = P.car_fix; buses.geometry = P.bus_fix; buses.material.roughness = 0.55; });
    [cars, buses].forEach(m => { m.castShadow = true; m.receiveShadow = true; scene.add(m); });
    scene.add(carL, busL);
    const big = c => ({ motorway: 1, trunk: 1, primary: 0.9, secondary: 0.7, tertiary: 0.5, trunk_link: 0.5, primary_link: 0.5, secondary_link: 0.4, unclassified: 0.25, residential: 0.15, service: 0.08, busway: 0.6 })[c] || 0;
    const lane = c => ({ motorway: 3.5, trunk: 3.4, primary: 2.8, secondary: 2.3 })[c] || 1.6;
    movers(NC, { car: true, meshes: [cars, carL, carF], spawn: () => pickSeg(big), speed: (c, i) => (SPEED[c] || 6) * (0.75 + ((i * 0.618) % 1) * 0.4), off: lane });
    movers(NB, { car: true, meshes: [buses, busL], spawn: () => { for (let t = 0; t < 50; t++) { const sg = pickSeg(c => big(c) * (c === 'residential' ? 0 : 1)); if (!inRennes(NXs[sg[0]])) return sg; } return pickSeg(big); }, speed: (c, i) => (SPEED[c] || 6) * 0.8, off: lane });
  }
  /* ───── Le mobilier des rues, autour de la caméra : voitures garées, charrettes, étals, moutons, lampadaires, paraboles ─────
     Modèles Blender (tools/blender/props.py). Tout est posé au hasard le long des vraies rues : mise en scène, pas une donnée. */
  let propTick = () => {};
  if (Q !== 'low') {
    const TS = 200, R = 300, tiles = new Map(), tileOf = (x, z) => { const i = Math.floor(x / TS), j = Math.floor(z / TS), k = i + ',' + j; if (!tiles.has(k)) tiles.set(k, { s: [], r: [], recs: null, cx: (i + 0.5) * TS, cz: (j + 0.5) * TS }); return tiles.get(k); };
    CITY.roads.forEach((r, ri) => { const ids = roadNodes[ri]; for (let j = 0; j < ids.length - 1; j++) { const u = ids[j], v = ids[j + 1]; tileOf((NXs[u] + NXs[v]) / 2, (NZs[u] + NZs[v]) / 2).s.push([u, v, r[0], r[1], ri * 131 + j]); } });
    roofs.forEach(r => tileOf(r.cx, r.cz).r.push(r));
    const H = (a, b) => { const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return x - Math.floor(x); };
    const KINDS = ['carP', 'carF', 'cart', 'sheep', 'stall', 'dish', 'lamp'], PCOL = ['#f0efe9', '#f0efe9', '#d9dadc', '#9a9ca1', '#1d1e22', '#f2c400', '#7a1f1f', '#23395d', '#3c6e4a'].map(col);
    const LOCAL = new Set(['residential', 'unclassified', 'living_street', 'service', 'tertiary']), MAJOR = new Set(['trunk', 'primary', 'secondary', 'tertiary', 'motorway']);
    const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = V(0, 1, 0), one = V(1, 1, 1), P0 = V(0, 0, 0);
    const put = (out, k, x, z, ry, y, c) => { q.setFromAxisAngle(Y, ry); M4.compose(P0.set(x, y === undefined ? Math.max(groundAt(x, z), 0.2) : y, z), q, one); out.push([k, M4.toArray(), c]); };
    function records(t) {
      const out = [];
      t.s.forEach(([u, v, ci, paved, sid]) => {
        const cls = RCLS[ci], w = RW[ci], dx = NXs[v] - NXs[u], dz = NZs[v] - NZs[u], L = Math.hypot(dx, dz); if (L < 3) return;
        const ux = dx / L, uz = dz / L, nx = -uz, nz = ux, ry = Math.atan2(ux, uz);
        for (let a = 3, k = 0; a < L - 3; a += 6.5, k++) {
          const h = H(sid, k), h2 = H(sid + 7, k), side = h2 < 0.5 ? -1 : 1, x0 = NXs[u] + ux * a, z0 = NZs[u] + uz * a;
          const at = off => [x0 + nx * off * side, z0 + nz * off * side];
          if (LOCAL.has(cls) && h < 0.2) { const [x, z] = at(w / 2 + 1.1); put(out, 0, x, z, ry + (h < 0.1 ? Math.PI : 0), undefined, PCOL[Math.floor(h2 * 97) % PCOL.length]); put(out, 1, x, z, ry + (h < 0.1 ? Math.PI : 0)); }
          else if (inRennes(x0)) { /* Rennes : ni charrettes, ni moutons, ni étals de rue */ }
          else if (paved !== 1 && LOCAL.has(cls) && h > 0.985) { const [x, z] = at(w / 2 + 1.4); put(out, 2, x, z, ry + (h2 < 0.25 ? Math.PI : 0)); }
          else if (MAJOR.has(cls) && h > 0.93) { const [x, z] = at(w / 2 + 2.6); put(out, 4, x, z, ry + Math.PI / 2 * side); }
          else if (LOCAL.has(cls) && h > 0.965) { for (let m = 0; m < 1 + Math.floor(h2 * 3); m++) { const [x, z] = at(w / 2 + 3 + m * 1.3); put(out, 3, x + m * 0.7, z, h2 * 9 + m * 2.1); } }
          if (MAJOR.has(cls) && paved === 1 && k % 5 === 0) { const sd = k % 10 === 0 ? 1 : -1, x = x0 + nx * (w / 2 + 0.6) * sd, z = z0 + nz * (w / 2 + 0.6) * sd; put(out, 6, x, z, Math.atan2(-nx * sd, -nz * sd)); }
        }
      });
      t.r.forEach(r => { if (r.s > 0.55 && r.s < 0.85) { const pt = r.p[Math.floor(r.s * 7.7) % r.p.length], x = r.cx + (pt[0] - r.cx) * 0.6, z = r.cz + (pt[1] - r.cz) * 0.6; put(out, 5, x, z, r.s * 40, r.y); } });
      if (MK.market) t.s.length && Math.hypot(t.cx - MK.market[0], t.cz - MK.market[2]) < 150 && (() => {
        for (let k = 0; k < 40; k++) { const a = H(k, 3) * 6.28, d = 8 + H(k, 5) * 45, x = MK.market[0] + Math.cos(a) * d, z = MK.market[2] + Math.sin(a) * d;
          if (Math.floor(x / TS) === Math.floor(t.cx / TS) && Math.floor(z / TS) === Math.floor(t.cz / TS)) put(out, 4, x, z, a); }
      })();
      return out;
    }
    let G = null, lastK = '';
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), mats = { carP: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.4 }) };
    const ms = {};
    PROPS.then(P => { if (!P) return; G = { carP: P.car_paint, carF: P.car_fix, cart: P.cart_fix, sheep: P.sheep_fix, stall: P.stall_fix, dish: P.dish_fix, lamp: P.lamp_fix }; lastK = ''; });
    const ensure = (k, n) => {
      const e = ms[k];
      if (e && e.cap >= n) return e.m;
      if (e) { scene.remove(e.m); e.m.dispose(); }
      const cap = Math.ceil(n * 1.4 + 32), m = new THREE.InstancedMesh(G[k], mats[k] || mat, cap);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = k !== 'dish'; m.receiveShadow = true;
      if (k === 'carP') m.setColorAt(0, PCOL[0]);
      scene.add(m); ms[k] = { m, cap }; return m;
    };
    propTick = () => {
      if (!G) return;
      const c = camera.position, key = Math.round(c.x / 30) + ',' + Math.round(c.y / 30) + ',' + Math.round(c.z / 30);
      if (key === lastK) return; lastK = key;
      const vis = []; let built = 0;
      tiles.forEach(t => {
        if (Math.hypot(t.cx - c.x, t.cz - c.z, Math.max(0, c.y - 40) * 1.3) > R) return;
        if (!t.recs) { if (built++ > 2) { lastK = ''; return; } t.recs = records(t); }
        vis.push(t);
      });
      const cnt = KINDS.map(() => 0); vis.forEach(t => t.recs.forEach(r => cnt[r[0]]++));
      const M = KINDS.map((k, i) => { const m = ensure(k, cnt[i]); m.count = 0; return m; });
      vis.forEach(t => t.recs.forEach(([k, a, cc]) => { const m = M[k], i = m.count++; m.instanceMatrix.array.set(a, i * 16); if (cc) m.setColorAt(i, cc); }));
      M.forEach(m => { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.visible = m.count > 0; });
    };
  }
  // passants et coureurs : vrais corps animés (Quaternius, CC0 ; tools/blender/humans.py), animations précalculées dans des textures.
  // Tenues : boubous, pagnes, foulards, chemises, maillots ; couleurs et motifs tirés au hasard (mise en scène, pas une donnée).
  const HUMAN_ANIM = { walk: 0, jog: 1, talk: 2, sit: 3 };
  function crowd(H, n, tex) {
    const dv = new DataView(H), V = dv.getUint32(0, true), I = dv.getUint32(4, true), FR = dv.getUint32(8, true), F = dv.getUint32(12, true);
    let o = 16; const uv = new Float32Array(H, o, V * 2); o += V * 8;
    const zone = new Uint8Array(H, o, V); o += V + ((4 - V % 4) % 4);
    const idx = new Uint16Array(H, o, I); o += I * 2 + ((4 - (I * 2) % 4) % 4);
    const P = new Uint16Array(H, o, FR * V * 4); o += FR * V * 8;
    const N = new Int8Array(H, o, FR * V * 4);
    const tPos = new THREE.DataTexture(P, V, FR, THREE.RGBAFormat, THREE.HalfFloatType); tPos.needsUpdate = true;
    const N8 = new Uint8Array(N.length); for (let i = 0; i < N.length; i++) N8[i] = N[i] + 128;
    const tNor = new THREE.DataTexture(N8, V, FR, THREE.RGBAFormat, THREE.UnsignedByteType); tNor.needsUpdate = true;
    const g = new THREE.InstancedBufferGeometry();
    const pos = new Float32Array(V * 3), vid = new Float32Array(V), zf = new Float32Array(V);
    for (let i = 0; i < V; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = THREE.DataUtils.fromHalfFloat(P[i * 4 + k]); vid[i] = i; zf[i] = zone[i]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aVid', new THREE.BufferAttribute(vid, 1)); g.setAttribute('aZone', new THREE.BufferAttribute(zf, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere();
    const iAnim = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), iTop = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3),
      iBot = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3), iHair = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
    g.setAttribute('iAnim', iAnim); g.setAttribute('iTop', iTop); g.setAttribute('iBot', iBot); g.setAttribute('iHair', iHair);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75 });
    const U = { tPos: { value: tPos }, tNor: { value: tNor }, uTime: { value: 0 }, uF: { value: F } };
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = `uniform sampler2D tPos, tNor; uniform float uTime, uF;
        attribute float aVid, aZone; attribute vec3 iAnim, iTop, iBot; attribute vec4 iHair;
        varying float vZone; varying vec3 vTop, vBot; varying vec4 vHair; varying vec2 vUv2;
        ` + sh.vertexShader
        .replace('#include <beginnormal_vertex>', `
          float hfr = fract(uTime * iAnim.y + iAnim.z) * uF, hf0 = floor(hfr), hw = hfr - hf0; float hf1 = mod(hf0 + 1.0, uF);
          ivec2 hc0 = ivec2(int(aVid), int(iAnim.x * uF + hf0)), hc1 = ivec2(int(aVid), int(iAnim.x * uF + hf1));
          vec3 objectNormal = normalize(mix(texelFetch(tNor, hc0, 0).xyz, texelFetch(tNor, hc1, 0).xyz, hw) * 255.0 - 128.0 + 1e-4);`)
        .replace('#include <begin_vertex>', `vec3 transformed = mix(texelFetch(tPos, hc0, 0).xyz, texelFetch(tPos, hc1, 0).xyz, hw);
          vZone = aZone; vTop = iTop; vBot = iBot; vHair = iHair; vUv2 = uv;`);
      sh.fragmentShader = 'varying float vZone; varying vec3 vTop, vBot; varying vec4 vHair; varying vec2 vUv2;\n' + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          { float z = floor(vZone + 0.5);
            float pat = step(0.5, fract(vUv2.x * 38.0 + vUv2.y * 21.0)) * step(0.5, fract(vUv2.y * 30.0));
            vec3 cl = z < 0.5 ? diffuseColor.rgb * vHair.w : z < 1.5 ? vTop * (0.86 + 0.14 * pat) : z < 2.5 ? vBot * (0.9 + 0.1 * pat) : z < 3.5 ? vec3(0.05, 0.04, 0.035) : vHair.rgb;
            diffuseColor.rgb = cl; }`);
    };
    const m = new THREE.InstancedMesh(g, mat, n); m.castShadow = true; m.receiveShadow = true;
    anim.push(t => { U.uTime.value = t; });
    m.userData = { iAnim, iTop, iBot, iHair }; return m;
  }
  {
    const near = PLACES.map(n => [n.pos[0], n.pos[1], 600]);
    const NP = Q === 'low' ? 500 : 1400, RWc = c => RW[RCLS.indexOf(c)] || 6;
    const WAX = ['#e63946', '#f1c40f', '#2a9d8f', '#e76f51', '#f5f3ee', '#1d3557', '#8e44ad', '#f4a261', '#3a86ff', '#ffbe0b', '#06a77d', '#d62828', '#ff70a6', '#ffffff'].map(col);
    const DULL = ['#2b2b2b', '#3d405b', '#f5f3ee', '#6b705c', '#1d3557', '#8d99ae', '#5e503f'].map(col);
    const HAIR = col('#140f0c');
    if (D.humans) {
      const [mH, wH, mT, wT] = D.humans;
      ['man', 'woman'].forEach((who, w) => {
        const n = Math.floor(NP / 2), m = crowd(w ? wH : mH, n, w ? wT : mT), u = m.userData; scene.add(m);
        const side = new Float32Array(n).map(() => (rnd() < 0.5 ? -1 : 1)), run = i => !w && i % 11 === 0 || w && i % 29 === 0;
        for (let i = 0; i < n; i++) {
          const top = WAX[Math.floor(rnd() * WAX.length)], boubou = !w && rnd() < 0.3;
          const bot = w ? WAX[Math.floor(rnd() * WAX.length)] : boubou ? top : DULL[Math.floor(rnd() * DULL.length)];
          u.iTop.setXYZ(i, top.r, top.g, top.b); u.iBot.setXYZ(i, bot.r, bot.g, bot.b);
          const hc = w && rnd() < 0.75 ? WAX[Math.floor(rnd() * WAX.length)] : HAIR;            // foulard ou cheveux
          u.iHair.setXYZW(i, hc.r, hc.g, hc.b, 0.75 + rnd() * 0.4);
          u.iAnim.setXYZ(i, run(i) ? HUMAN_ANIM.jog : HUMAN_ANIM.walk, run(i) ? 1.45 : 0.95 + rnd() * 0.15, rnd());
        }
        // les attributs de tenue sont remplis plus haut ; movers les copie avec les corps qu'il garde (à moins de 320 m de la caméra)
        movers(n, {
          car: false, meshes: [m], cull: 320, attrs: [u.iAnim, u.iTop, u.iBot, u.iHair],
          spawn: i => run(i) ? pickSeg(c => c === 'trunk' || c === 'primary' ? 1 : 0.05) : pickSeg(() => 1, near[i % near.length]),
          speed: (c, i) => run(i) ? 2.7 + (i % 7) * 0.1 : 1.2 + (i % 5) * 0.06,
          off: (c, i) => side[i] * (RWc(c) / 2 + 1.1)
        });
      });
      // groupes qui discutent devant les boutiques et au coin des rues
      const groups = [], NG = Q === 'low' ? 60 : 180;
      for (let g = 0; g < NG; g++) {
        const sg = pickSeg(() => 1, near[g % near.length]), a = rnd(), u0 = sg[0], v0 = sg[1];
        const x = NXs[u0] + (NXs[v0] - NXs[u0]) * a, z = NZs[u0] + (NZs[v0] - NZs[u0]) * a, L = Math.hypot(NXs[v0] - NXs[u0], NZs[v0] - NZs[u0]) || 1;
        const off = (RWc(RCLS[sg[2]]) / 2 + 1.6) * (rnd() < 0.5 ? -1 : 1), nx = -(NZs[v0] - NZs[u0]) / L, nz = (NXs[v0] - NXs[u0]) / L;
        const cx = x + nx * off, cz = z + nz * off, k = 2 + Math.floor(rnd() * 3);
        for (let j = 0; j < k; j++) { const aa = j / k * 6.28 + rnd() * 0.5; groups.push([cx + Math.cos(aa) * 0.75, cz + Math.sin(aa) * 0.75, Math.atan2(-Math.cos(aa), -Math.sin(aa)), rnd() < 0.5 ? 0 : 1]); }
      }
      ['man', 'woman'].forEach((who, w) => {
        const L = groups.filter(p => p[3] === w), m = crowd(w ? wH : mH, L.length, w ? wT : mT), u = m.userData, M = new THREE.Matrix4(), q = new THREE.Quaternion();
        L.forEach(([x, z, r], i) => {
          q.setFromAxisAngle(V(0, 1, 0), r); m.setMatrixAt(i, M.compose(V(x, groundAt(x, z), z), q, V(1, 1, 1)));
          const top = WAX[Math.floor(rnd() * WAX.length)], bot = w ? WAX[Math.floor(rnd() * WAX.length)] : (rnd() < 0.4 ? top : DULL[Math.floor(rnd() * DULL.length)]), hc = w ? WAX[Math.floor(rnd() * WAX.length)] : HAIR;
          u.iTop.setXYZ(i, top.r, top.g, top.b); u.iBot.setXYZ(i, bot.r, bot.g, bot.b); u.iHair.setXYZW(i, hc.r, hc.g, hc.b, 0.75 + rnd() * 0.4);
          u.iAnim.setXYZ(i, HUMAN_ANIM.talk, 0.35 + rnd() * 0.1, rnd());
        });
        scene.add(m);
        // pareil pour les groupes immobiles : seulement ceux qui sont près de la caméra
        const A = [u.iAnim, u.iTop, u.iBot, u.iHair], srcM = m.instanceMatrix.array.slice(), srcA = A.map(a => a.array.slice()); m.frustumCulled = false;
        let lastC = '';
        anim.push(() => {
          const c = camera.position, key = Math.round(c.x / 20) + ',' + Math.round(c.y / 20) + ',' + Math.round(c.z / 20); if (key === lastC) return; lastC = key;
          let j = 0;
          L.forEach(([x, z], i) => {
            if ((x - c.x) ** 2 + (z - c.z) ** 2 + Math.max(0, c.y - 20) ** 2 > 320 * 320) return;
            m.instanceMatrix.array.set(srcM.subarray(i * 16, i * 16 + 16), j * 16);
            A.forEach((a, k) => { const sz = a.itemSize; a.array.set(srcA[k].subarray(i * sz, i * sz + sz), j * sz); }); j++;
          });
          m.count = j; m.visible = j > 0; m.instanceMatrix.needsUpdate = true; A.forEach(a => { a.needsUpdate = true; });
        });
      });
    }
  }
  // foot sur la plage de Ouakam : deux équipes, un ballon (la plage est réelle, le match est une mise en scène)
  if (MK.ouakam_beach) {
    const [bx, , bz] = MK.ouakam_beach; let fc = null;
    for (let t = 0; t < 3000 && !fc; t++) { const a = rnd() * 6.28, r = rnd() * 220, x = bx + Math.cos(a) * r, z = bz + Math.sin(a) * r; if ([[0, 0], [14, 8], [-14, -8], [14, -8], [-14, 8]].every(([dx, dz]) => { const g = groundAt(x + dx, z + dz); return g > 0.45 && g < 3; })) fc = [x, z]; }
    window.__foot = fc;
    if (fc) {
      const NPl = 14, pl = D.humans ? crowd(D.humans[0], NPl, D.humans[2]) : new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 1.15, 2, 6).translate(0, 0.82, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), NPl);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: "#ffffff" }));
      const P = [], home = [], ballP = V(fc[0], 0, fc[1]), goalB = V(fc[0], 0, fc[1]);
      for (let i = 0; i < NPl; i++) { const team = i < 7 ? -1 : 1, hx = fc[0] + team * (3 + (i % 7) * 2.2), hz = fc[1] + ((i % 7) - 3) * 3.2; home.push([hx, hz]); P.push([hx, hz]);
        if (pl.userData.iTop) { const u = pl.userData, c = col(team < 0 ? '#ff7a00' : '#f5f3ee'), b = col(team < 0 ? '#1d1d1f' : '#1f5fa8'), hc = col('#140f0c');
          u.iTop.setXYZ(i, c.r, c.g, c.b); u.iBot.setXYZ(i, b.r, b.g, b.b); u.iHair.setXYZW(i, hc.r, hc.g, hc.b, 0.8 + rnd() * 0.3); u.iAnim.setXYZ(i, HUMAN_ANIM.jog, 1.3 + rnd() * 0.3, rnd()); }
        else pl.setColorAt(i, col(team < 0 ? '#ff7a00' : '#f5f3ee')); }
      pl.castShadow = true; scene.add(pl); ball.castShadow = true; scene.add(ball);
      const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = V(0, 1, 0), one = V(1, 1, 1);
      const step = (t, dt) => {
        if (ballP.distanceTo(goalB) < 1) goalB.set(fc[0] + (rnd() - 0.5) * 28, 0, fc[1] + (rnd() - 0.5) * 16);
        ballP.add(goalB.clone().sub(ballP).setLength(Math.min(7 * dt, ballP.distanceTo(goalB))));
        ball.position.set(ballP.x, groundAt(ballP.x, ballP.z) + 0.3 + Math.abs(Math.sin(t * 3)) * 0.4, ballP.z);
        P.forEach((p, i) => {
          const chase = (i % 7 < 3) ? 0.75 : 0.35, tx = home[i][0] + (ballP.x - home[i][0]) * chase, tz = home[i][1] + (ballP.z - home[i][1]) * chase;
          const dx = tx - p[0], dz = tz - p[1], d = Math.hypot(dx, dz), s = Math.min(d, 5.5 * dt);
          if (d > 0.01) { p[0] += dx / d * s; p[1] += dz / d * s; }
          q.setFromAxisAngle(Y, Math.atan2(ballP.x - p[0], ballP.z - p[1]));
          M.compose(V(p[0], groundAt(p[0], p[1]) + (d > 0.3 ? Math.abs(Math.sin(t * 9 + i)) * 0.08 : 0), p[1]), q, one); pl.setMatrixAt(i, M);
        });
        pl.instanceMatrix.needsUpdate = true;
      };
      step(0, 0); anim.push(step);
    }
  }
  // mouettes : trois vols qui tournent au-dessus de la côte
  {
    const centers = [MK.lighthouse, MK.ouakam_beach, MK.corniche_view].filter(Boolean), PER = 16, n = centers.length * PER;
    const wing = new THREE.BufferGeometry();
    wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.25, -1, 0.25, -0.1, 0, 0, -0.25, 0, 0, 0.25, 0, 0, -0.25, 1, 0.25, -0.1], 3)); wing.computeVertexNormals();
    const birds = new THREE.InstancedMesh(wing, new THREE.MeshStandardMaterial({ color: '#f2f2f0', side: THREE.DoubleSide, roughness: 0.7 }), n);
    birds.frustumCulled = false; scene.add(birds);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = V(1, 1, 1);
    const fly = t => {
      for (let i = 0; i < n; i++) {
        const c = centers[Math.floor(i / PER)], k = i % PER, r = 45 + (k * 37) % 50, w = 0.16 + (k % 5) * 0.015, a = t * w + k * 0.7, h = (c[1] || 0) + 30 + (k * 13) % 30 + Math.sin(t * 0.5 + k) * 4;
        const x = c[0] + Math.cos(a) * r, z = c[2] + Math.sin(a) * r;
        e.set(0, -a, 0.35); q.setFromEuler(e); const f = 0.55 + 0.45 * Math.abs(Math.sin(t * 6 + k));
        sc.set(1.7 * f, 1.7 * (2 - f), 1.7); M.compose(V(x, h, z), q, sc); birds.setMatrixAt(i, M);
      }
      birds.instanceMatrix.needsUpdate = true;
    };
    fly(0); anim.push(fly);
  }

  /* ───── Les projets, posés sur une vraie esplanade de Rennes, près de l'Atelier. Chaque projet est devenu un lieu crédible,
     modélisé dans Blender (tools/blender/projects.py) : un circuit d'essai, un tunnel de scan et son centre de données, le bureau
     de l'équipe, un kiosque-librairie, une tour-horloge, un abri d'offres d'emploi. Ce sont des mises en scène, pas des données ;
     les seuls chiffres affichés sont ceux des projets (540 / 540, ≈ 475 tests). L'étiquette est un vrai lien vers le projet. ───── */
  const PROJ = [
    { id: 'crash', en: 'Crash & Learn', fr: 'Crash & Learn', ken: '2026 · Epitech · case study', kfr: '2026 · Epitech · étude de cas', href: 'case.html', color: '#5fb3ff', h: 15 },
    { id: 'gateway', en: 'Gateway', fr: 'Gateway', ken: '2026 · personal', kfr: '2026 · perso', href: 'story.html#projects', color: '#ff9f3c', h: 11 },
    { id: 'impactcv', en: 'ImpactCV · ~475 tests', fr: 'ImpactCV · ~475 tests', ken: '2026 · team project', kfr: '2026 · projet d’équipe', href: 'proof.html#g-later', color: '#4cc38a', h: 23 },
    { id: 'carnet', en: 'Carnet', fr: 'Carnet', ken: '2026 · personal', kfr: '2026 · perso', href: 'story.html#projects', color: '#b48cff', h: 9 },
    { id: 'timemanager', en: 'Time Manager', fr: 'Time Manager', ken: '2025 · Epitech', kfr: '2025 · Epitech', href: 'story.html#projects', color: '#e9c46a', h: 35 },
    { id: 'jobboard', en: 'Job Board', fr: 'Job Board', ken: '2024 · Epitech · GitHub ↗', kfr: '2024 · Epitech · GitHub ↗', href: 'https://github.com/Aking221/Job_Board_Project', color: '#ef6f6c', ext: true, h: 7 }
  ];
  let HOUSE = null;
  {
    // the open square north-west of the Workshop (an empty esplanade in OpenStreetMap): two rows of three
    const SLOT = { gateway: [4211, 34], impactcv: [4256, 28], carnet: [4294, 36], timemanager: [4204, 100], crash: [4250, 98], jobboard: [4297, 101] };
    const C0 = [4250, 160];   // where the camera stands: every place turns its front to it
    PROJ.forEach(p => { p.at = SLOT[p.id]; p.y = Math.max(groundAt(p.at[0], p.at[1]), WATER_Y); });
    // materials by name, as Blender wrote them: the colour comes from the vertices
    const vEmit = m => { m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive * vColor.rgb;'); }; m.customProgramCacheKey = () => 'vEmit'; return m; };
    const MAT = {
      matte: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.55 }),
      glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, metalness: 0.65 }),
      clear: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.04, metalness: 0.3, transparent: true, opacity: 0.32, depthWrite: false }),
      emit: vEmit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.9 })),
      lit: vEmit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.2, emissive: '#ffffff', emissiveIntensity: 0 }))
    };
    nightAnim.push(() => { MAT.lit.emissiveIntensity = S.night * 2.2; MAT.emit.emissiveIntensity = 0.8 + S.night * 1.4; });
    // the screens: a canvas each, redrawn a few times a second
    const SCR = [];
    const scr = (name, w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; const o = { name, c, x: c.getContext('2d'), t, draw }; SCR.push(o); return o; };
    const font = (x, s, w = 800, f = '"JetBrains Mono", monospace') => { x.font = w + ' ' + s + 'px ' + f; };
    scr('crash_screen', 960, 300, (x, W, H, t) => {
      x.fillStyle = '#05070b'; x.fillRect(0, 0, W, H);
      font(x, 30, 700); x.fillStyle = '#7f8ea3'; x.fillText('CRASH & LEARN · RL · F1TENTH', 30, 50); x.fillStyle = '#ffcf5a'; x.fillText('☂ RAIN', W - 170, 50);
      const rows = [['RUN 1', 48], ['RUN 2', 116], ['FINAL', 540]], k = Math.floor(t / 2.2) % 4;
      rows.forEach(([n, v], i) => {
        const y = 110 + i * 62, on = i < k || k === 3; x.fillStyle = on ? '#e9eef5' : '#3a4250'; font(x, 34, 800); x.fillText(n, 30, y + 12);
        x.fillStyle = '#161b24'; x.fillRect(190, y - 18, 520, 34); x.fillStyle = i === 2 ? '#5fb3ff' : '#ff8a3d'; x.fillRect(190, y - 18, on ? 520 * v / 540 : 0, 34);
        x.fillStyle = on ? (i === 2 ? '#5fb3ff' : '#e9eef5') : '#3a4250'; x.fillText(v + ' / 540', 730, y + 12);
      });
    });
    scr('impactcv_screen', 1024, 490, (x, W, H, t) => {
      x.fillStyle = '#07110c'; x.fillRect(0, 0, W, H);
      font(x, 30, 700); x.fillStyle = '#7fb89a'; x.fillText('IMPACTCV · CI · TEAM PROJECT', 36, 56);
      const st = ['BUILD', 'TEST', 'DEPLOY'], k = Math.floor(t / 1.3) % 4;
      st.forEach((s, i) => { const on = i < k, run = i === k; x.fillStyle = on ? '#2fae72' : run ? '#1d4d36' : '#12241a'; x.fillRect(36 + i * 330, 86, 300, 70); x.fillStyle = on ? '#eafff3' : '#6c8f7d'; font(x, 32, 800); x.fillText((on ? '✓ ' : run ? '… ' : '') + s, 60 + i * 330, 133); if (i < 2) { x.fillStyle = '#2b4a3a'; x.fillRect(338 + i * 330, 118, 26, 6); } });
      font(x, 150, 800); x.fillStyle = '#5dff9a'; x.fillText('≈ 475', 36, 340); font(x, 44, 700); x.fillStyle = '#b9e8cf'; x.fillText('tests, CI on every push', 40, 410);
      for (let r = 0; r < 12; r++) { const y = 200 + r * 22, on = (r + Math.floor(t * 4)) % 12 < 10; x.fillStyle = '#123022'; x.fillRect(640, y, 300, 12); x.fillStyle = on ? '#2fae72' : '#1d4d36'; x.fillRect(950, y - 2, 16, 16); }
    });
    scr('carnet_screen', 512, 470, (x, W, H, t) => {
      x.fillStyle = '#fbf4e6'; x.fillRect(0, 0, W, H);
      const N = [[90, 90], [300, 70], [420, 200], [230, 210], [110, 330], [330, 360], [440, 400]], L = [[0, 1], [1, 3], [0, 3], [3, 2], [3, 4], [4, 5], [5, 2], [5, 6]];
      const k = Math.floor(t * 1.2) % 12;
      x.strokeStyle = '#b48cff'; x.lineWidth = 4; L.forEach(([a, b], i) => { if (i + 2 > k) return; x.beginPath(); x.moveTo(N[a][0], N[a][1]); x.lineTo(N[b][0], N[b][1]); x.stroke(); });
      N.forEach(([px, py], i) => { if (i > k) return; x.fillStyle = ['#efe9ff', '#fff3c4', '#e3f3ff'][i % 3]; x.fillRect(px - 52, py - 30, 104, 60); x.strokeStyle = '#6c4bb0'; x.lineWidth = 2; x.strokeRect(px - 52, py - 30, 104, 60); x.fillStyle = '#8a7aa8'; x.fillRect(px - 40, py - 14, 80, 6); x.fillRect(px - 40, py + 2, 56, 6); });
      font(x, 26, 800, '"Space Grotesk", sans-serif'); x.fillStyle = '#4b3a78'; x.fillText('CARNET · notes liées', 20, H - 18);
    });
    scr('timemanager_screen', 400, 620, (x, W, H, t) => {
      x.fillStyle = '#0c0d10'; x.fillRect(0, 0, W, H);
      font(x, 26, 800); x.fillStyle = '#e9c46a'; x.fillText('TIME MANAGER', 24, 50); font(x, 18, 600); x.fillStyle = '#8b8f98'; x.fillText('team week · illustration', 24, 80);
      const d = ['M', 'T', 'W', 'T', 'F'];
      d.forEach((s, i) => { const v = 0.45 + 0.4 * (0.5 + 0.5 * Math.sin(t * 0.7 + i * 1.7)); x.fillStyle = '#2a2c32'; x.fillRect(34 + i * 70, 150, 46, 330); x.fillStyle = i === 4 ? '#ffcf5a' : '#e9c46a'; x.fillRect(34 + i * 70, 150 + 330 * (1 - v), 46, 330 * v); x.fillStyle = '#b9bcc4'; font(x, 22, 700); x.fillText(s, 48 + i * 70, 515); });
      font(x, 20, 600); x.fillStyle = '#8b8f98'; x.fillText('clock in · clock out', 24, 580);
    });
    scr('jobboard_screen', 256, 400, (x, W, H, t) => {
      x.fillStyle = '#f6f3ee'; x.fillRect(0, 0, W, H); x.fillStyle = '#ef6f6c'; x.fillRect(0, 0, W, 54); font(x, 26, 800); x.fillStyle = '#fff'; x.fillText('JOB BOARD', 22, 37);
      const k = Math.floor(t / 1.6) % 3;
      for (let i = 0; i < 3; i++) { const y = 76 + i * 88; x.fillStyle = i === k ? '#ffe9e8' : '#ffffff'; x.fillRect(16, y, W - 32, 74); x.strokeStyle = '#e2ddd5'; x.strokeRect(16, y, W - 32, 74); x.fillStyle = '#3b3d44'; x.fillRect(30, y + 16, 140, 10); x.fillStyle = '#9a9a9a'; x.fillRect(30, y + 36, 110, 8); x.fillRect(30, y + 52, 80, 8); }
      x.fillStyle = Math.sin(t * 4) > 0 ? '#ef6f6c' : '#d65552'; x.fillRect(40, 350, W - 80, 36); font(x, 20, 800); x.fillStyle = '#fff'; x.fillText('APPLY →', 80, 375);
    });
    // the house's carved doors and garage gate: cream metal with arabesques, painted once
    const arabesque = (x, W, H, cell) => {
      x.fillStyle = '#ddd2bf'; x.fillRect(0, 0, W, H); x.strokeStyle = '#9d8f78'; x.lineWidth = Math.max(2, cell / 14); x.lineCap = 'round';
      for (let j = 0; j * cell < H + cell; j++) for (let i = 0; i * cell < W + cell; i++) {
        const cx = i * cell + cell / 2, cy = j * cell + cell / 2, r = cell * 0.3;
        x.beginPath(); x.arc(cx - r * 0.5, cy, r * 0.55, -Math.PI * 0.2, Math.PI * 1.3); x.stroke();
        x.beginPath(); x.arc(cx + r * 0.5, cy, r * 0.55, Math.PI * 0.8, Math.PI * 2.3); x.stroke();
        x.beginPath(); x.moveTo(cx, cy - r * 1.4); x.bezierCurveTo(cx + r, cy - r * 0.6, cx - r, cy + r * 0.6, cx, cy + r * 1.4); x.stroke();
      }
      x.strokeStyle = '#b6a88f'; x.lineWidth = cell / 6; x.strokeRect(cell * 0.1, cell * 0.1, W - cell * 0.2, H - cell * 0.2);
    };
    scr('house_door', 256, 300, (x, W, H) => { arabesque(x, W / 2, H, 42); x.drawImage(x.canvas, 0, 0, W / 2, H, W / 2, 0, W / 2, H); x.fillStyle = '#8a7c66'; x.fillRect(W / 2 - 2, 0, 4, H); }).isStatic = true;
    scr('house_door_top', 256, 125, (x, W, H) => { x.fillStyle = '#2a2622'; x.fillRect(0, 0, W, H); x.strokeStyle = '#ddd2bf'; x.lineWidth = 5; for (let k = 0; k < 9; k++) { const a = Math.PI * (k / 8); x.beginPath(); x.moveTo(W / 2, 4); x.lineTo(W / 2 + Math.cos(a) * W / 2, 4 + Math.sin(a) * H); x.stroke(); } x.beginPath(); x.arc(W / 2, 4, 40, 0, Math.PI); x.stroke(); }).isStatic = true;
    scr('house_gate', 640, 436, (x, W, H) => { arabesque(x, W, H, 64); x.fillStyle = '#8a7c66'; x.fillRect(W / 2 - 3, 0, 6, H); }).isStatic = true;
    let scrT = 0;
    anim.push((t, dt) => { if ((scrT += dt) < 0.2) return; scrT = 0; SCR.forEach(s => { if (!s.used || s.isStatic) return; s.draw(s.x, s.c.width, s.c.height, t); s.t.needsUpdate = true; }); });
    const RIG = {};   // the moving parts, once the model is in
    GLB.load('models/projects.glb', gl => {
      const byName = {}; gl.scene.traverse(o => { byName[o.name] = o; });
      gl.scene.traverse(o => {
        if (!o.isMesh) return;
        const n = (o.material && o.material.name) || '';
        if (SCR.some(q => q.name === o.name || (o.parent && q.name === o.parent.name))) {
          const key = SCR.some(q => q.name === o.name) ? o.name : o.parent.name, s = SCR.find(q => q.name === key);
          if (s) { s.used = true; if (s.isStatic) { s.draw(s.x, s.c.width, s.c.height, 0); s.t.needsUpdate = true; o.material = new THREE.MeshStandardMaterial({ map: s.t, roughness: 0.55, metalness: 0.35 }); } else o.material = new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false }); }
          return;
        }
        o.material = MAT[n] || MAT.matte; o.castShadow = n !== 'clear' && n !== 'lit'; o.receiveShadow = true;
      });
      PROJ.forEach(p => {
        const g = byName[p.id]; if (!g) return;
        g.position.set(p.at[0], p.y, p.at[1]); g.rotation.set(0, Math.atan2(C0[0] - p.at[0], C0[1] - p.at[1]), 0); g.scale.setScalar(1);
        scene.add(g);
      });
      if (byName.house && HOUSE) { const g = byName.house; g.position.set(HOUSE.at[0], HOUSE.y, HOUSE.at[1]); g.rotation.set(0, HOUSE.ry, 0); scene.add(g); }
      // night: light from the floodlights and street lamps, faked with soft cones and pools on the ground (no real lights: the Intel GPU thanks us)
      const pool = canvasTex(128, 128, (x, w, h) => { const g = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
      const beam = canvasTex(8, 128, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); });
      const glows = [];
      const light = (g, x, y, z, r, c, cone = true, gy = 0.2) => {
        const pm = new THREE.MeshBasicMaterial({ map: pool, color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
        const d = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), pm); d.rotation.x = -Math.PI / 2; d.position.set(x, gy, z); d.renderOrder = 2; g.add(d); glows.push([pm, 0.6]);
        if (!cone) return;
        const cm = new THREE.MeshBasicMaterial({ map: beam, color: c, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
        const k = new THREE.Mesh(new THREE.CylinderGeometry(0.35, r * 0.8, y - gy, 20, 1, true), cm); k.position.set(x, (y + gy) / 2, z); g.add(k); glows.push([cm, 0.085]);
      };
      if (byName.crash) [[-21, -12], [21, -12], [-21, 10], [21, 10]].forEach(([x, z]) => light(byName.crash, x * 0.92, 13, z * 0.92, 10, '#fff1d0'));
      if (byName.carnet) { light(byName.carnet, -6.05, 5, 1, 5, '#ffd9a0'); light(byName.carnet, 0, 0, -2, 7, '#ffe0b0', false, 0.15); }
      if (byName.timemanager) { light(byName.timemanager, 15.95, 6, -5, 5.5, '#ffd9a0'); light(byName.timemanager, 11, 0, 2.5, 4, '#ffcf5a', false, 0.15); light(byName.timemanager, 0, 0, 5.5, 4, '#ffe0b0', false, 0.15); }
      if (byName.jobboard) { light(byName.jobboard, -10.05, 5.5, 1.5, 5, '#ffd9a0'); light(byName.jobboard, 0, 3.2, -2.5, 7, '#e8f2ff'); }
      if (byName.impactcv) { light(byName.impactcv, -4, 3.3, 4.6, 4, '#ffe6c0'); light(byName.impactcv, 0, 0, 2, 11, '#5dff9a', false, 0.15); }
      if (byName.gateway) { light(byName.gateway, 13, 0, 6.5, 7, '#ff9f3c', false, 0.15); light(byName.gateway, -15, 2.6, -4, 3.5, '#e8f2ff'); light(byName.gateway, -6, 0, 3, 4, '#79c6ff', false, 0.15); }
      if (byName.house && HOUSE) { light(byName.house, -0.6, 2.6, 6.6, 3.5, '#ffcf8a'); light(byName.house, 8.2, 6.6, 8.4, 6, '#fff3d6'); }
      nightAnim.push(() => { const n = S.night; glows.forEach(([m, o]) => { m.opacity = n * o; m.visible = n > 0.02; }); });
      // the car follows the track drawn in Blender (y there is -z here)
      const TR = [[-15, 6], [-5, 8.5], [6, 8], [15, 6.5], [18, 0], [13, -5.5], [6, -3.5], [0, -7.5], [-8, -7], [-16, -4.5], [-19, 0.5]];
      const car = byName.crash_car, cg = byName.crash;
      if (car && cg) {
        const curve = new THREE.CatmullRomCurve3(TR.map(([a, b]) => V(a, 0.16, -b)), true, 'catmullrom', 0.5);
        const RN = 11, rp = new Float32Array(RN * 6), rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
        const rays = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: '#ff5a5a', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false })); rays.frustumCulled = false; cg.add(rays);
        const RD = Q === 'low' ? 160 : 360, dp = new Float32Array(RD * 6), dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
        for (let i = 0; i < RD; i++) { const a = (rnd() - 0.5) * 46, b = (rnd() - 0.5) * 26, y = rnd() * 18; dp.set([a, y, b, a - 0.1, y - 0.9, b], i * 6); }
        const rain = new THREE.LineSegments(dg, new THREE.LineBasicMaterial({ color: '#cfe3ff', transparent: true, opacity: 0.22, depthWrite: false })); rain.frustumCulled = false; cg.add(rain);
        nightAnim.push(() => { rain.material.opacity = 0.22 - S.night * 0.17; });
        let u = 0; const P0 = V(0, 0, 0), T0 = V(0, 0, 0), C = new THREE.Vector3();
        RIG.crash = (t, dt) => {
          u = (u + dt * 0.045) % 1; curve.getPointAt(u, P0); curve.getTangentAt(u, T0);
          car.position.copy(P0); car.rotation.set(0, Math.atan2(T0.x, T0.z) + Math.PI, 0); car.updateMatrix();
          C.set(0, 0.6, -1.75).applyMatrix4(car.matrix);
          const lie = Math.sin(t * 1.7) > 0.88;
          for (let i = 0; i < RN; i++) { const a = car.rotation.y + Math.PI + (i - 5) * 0.16, L = (i === 4 && lie) ? 1.2 : 6.5 + Math.sin(t * 9 + i * 2) * 0.7; rp.set([C.x, C.y, C.z, C.x + Math.sin(a) * L, 0.4, C.z + Math.cos(a) * L], i * 6); }
          rg.attributes.position.needsUpdate = true;
          for (let i = 0; i < RD; i++) { let y = dp[i * 6 + 1] - dt * 22; if (y < 0) y += 18; dp[i * 6 + 1] = y; dp[i * 6 + 4] = y - 0.9; }
          dg.attributes.position.needsUpdate = true;
        };
      }
      // parcels on the belt: the scanner reads each one, a flagged one slides down the chute into the cage, the rest go in
      const pc = byName.gateway_parcel, gg = byName.gateway;
      if (pc && gg) {
        const pm = pc.isMesh ? pc : pc.children.find(o => o.isMesh); pc.updateMatrix();
        const geo = pm.geometry.clone().applyMatrix4(pc.matrix); pc.parent.remove(pc);
        const NP = 12, inst = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), NP); inst.castShadow = true; gg.add(inst);
        const card = col('#c89c66'), flag = col('#e0614f'); for (let i = 0; i < NP; i++) inst.setColorAt(i, i % 4 === 2 ? flag : card);
        const M4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = V(1, 1, 1), ps = V(0, 0, 0), up = V(0, 1, 0);
        const arm = byName.gateway_arm; if (arm) { arm.position.set(-12.5, 1.1, -4); }
        RIG.gateway = t => {
          for (let i = 0; i < NP; i++) {
            const s = (t * 1.6 + i * 2.3) % 27.6 - 15, f = i % 4 === 2; let x = s, y = 1.29, z = 0, k = 1, r = 0;
            if (f && s > -1.6) { const v = Math.min(1, (s + 1.6) / 2.2); x = -1.6 + v * 0.4; z = v * 4.6; y = 1.29 - v * 1.15; r = v * 0.6; k = s > 3 ? 0 : 1; }
            if (!f && s > 7.2) k = 0;
            q.setFromAxisAngle(up, r + i); sc.setScalar(k); ps.set(x, y, z); M4.compose(ps, q, sc); inst.setMatrixAt(i, M4);
          }
          inst.instanceMatrix.needsUpdate = true;
          if (arm) arm.rotation.z = THREE.MathUtils.smoothstep(Math.sin(t * 0.5), 0.2, 0.7) * 1.35;
        };
      }
      // clock hands on the four dials
      const tg = byName.timemanager;
      if (tg) {
        const ink = new THREE.MeshStandardMaterial({ color: '#1d1d1f', metalness: 0.6, roughness: 0.4 }), hands = [];
        for (let a = 0; a < 4; a++) {
          const f = new THREE.Group(); f.position.set(0, 21.1, -2); f.rotation.y = a * Math.PI / 2; tg.add(f);
          const h = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.3, 0.08).translate(0, 0.55, 0), ink), m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.08).translate(0, 0.85, 0), ink);
          h.position.z = 4.28; m.position.z = 4.34; f.add(h, m); hands.push([h, m]);
        }
        RIG.time = () => { const [H_, M_] = TOD[Math.round(todGoal) % 3].clock.split(':').map(Number), hh = H_ % 12 + M_ / 60, mm = M_; hands.forEach(([h, m]) => { h.rotation.z = -hh / 12 * Math.PI * 2; m.rotation.z = -mm / 60 * Math.PI * 2; }); };
      }
    });
    anim.push((t, dt) => { if (camera.position.distanceTo(PROJ[0].v || (PROJ[0].v = V(4250, 0, 70))) > 1400) return; for (const k in RIG) RIG[k](t, dt); });
    PROJ.forEach(p => {
      const el = document.createElement('a'); el.className = 'label proj off'; el.href = p.href; el.style.setProperty('--c', p.color);
      if (p.ext) { el.target = '_blank'; el.rel = 'noopener'; }
      labelsEl.appendChild(el); p.label = el;
    });
  }
  /* La maison : inspirée d'une photo de la maison familiale, posée volontairement ailleurs dans Dakar, à la place d'un bâtiment d'OpenStreetMap. */
  if (HOUSE_AT) {
    const el = document.createElement('div'); el.className = 'label proj house off'; el.style.setProperty('--c', '#d94f86'); labelsEl.appendChild(el);
    HOUSE = { at: [HOUSE_AT[0], HOUSE_AT[1]], ry: HOUSE_AT[2], y: Math.max(groundAt(HOUSE_AT[0], HOUSE_AT[1]), WATER_Y), h: 18, label: el,
      en: 'Home', fr: 'La maison', ken: 'Dakar · inspired by the family house', kfr: 'Dakar · inspirée de la maison familiale' };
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

  /* Carton de titre, bandes cinéma, sélecteur d'heure (world.html les remplace par l'interface du kit) */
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
    PROJ.forEach(p => { const fr = lang() === 'fr'; p.label.innerHTML = '<small>' + (fr ? p.kfr : p.ken) + '</small><b>' + (fr ? p.fr : p.en) + '</b>'; p.label.setAttribute('aria-label', (fr ? 'Projet ' : 'Project ') + p.en); });
    if (HOUSE) { const fr = lang() === 'fr'; HOUSE.label.innerHTML = '<small>' + (fr ? HOUSE.kfr : HOUSE.ken) + '</small><b>' + (fr ? HOUSE.fr : HOUSE.en) + '</b>'; }
    paintTod();
  }
  paintLabels();
  new MutationObserver(paintLabels).observe(root, { attributes: true, attributeFilter: ['data-lang'] });

  /* ───── Radar : la vraie carte (côte, plages, verdure, rues) ───── */
  const radar = document.createElement('canvas'); radar.className = 'radar'; radar.setAttribute('aria-label', 'Map'); document.body.appendChild(radar);
  const rctx = radar.getContext('2d');
  const MAPK = 0.5, MAP = document.createElement('canvas'); MAP.width = Math.round(BW * MAPK); MAP.height = Math.round(BH * MAPK);
  paintMap(MAP.getContext('2d'), MAPK, { sea: '#3f7f99', land: '#efe6d8', yard: '#e2d9c6', green: '#cfe0b5', pitch: '#bfd9a0', beach: '#e8d3a8', paved: '#8c8790', sand: '#d6c6a8', unknown: '#b3aca3', rennes: '#e2e0dc', seam: '#7b746a', stitch: '#fffaf0', house: 'rgba(160,140,120,.28)' });
  const RSIZE = () => (mobile() ? 104 : 168);
  let markers = [];
  function sizeRadar() { const s = RSIZE(), d = Math.min(devicePixelRatio || 1, 2); radar.width = radar.height = s * d; radar.style.width = radar.style.height = s + 'px'; rctx.setTransform(d, 0, 0, d, 0, 0); }
  sizeRadar();
  function drawRadar(heading, tx, tz) {
    const Sz = RSIZE(), R = Sz / 2, k = R / (mobile() ? 520 : 600);
    rctx.clearRect(0, 0, Sz, Sz);
    rctx.save();
    rctx.beginPath(); rctx.arc(R, R, R - 1, 0, Math.PI * 2); rctx.clip();
    rctx.fillStyle = '#3f7f99'; rctx.fillRect(0, 0, Sz, Sz);
    rctx.translate(R, R); rctx.rotate(heading); rctx.scale(k, k); rctx.translate(-tx, -tz);
    rctx.drawImage(MAP, X0, Z0, BW, BH);
    if (S.night > 0.3) { rctx.fillStyle = 'rgba(10,12,30,' + ((S.night - 0.3) * 0.5) + ')'; rctx.fillRect(tx - 2000, tz - 2000, 4000, 4000); }
    if (routePts.length > 1) {
      rctx.strokeStyle = '#ff9f3c'; rctx.lineWidth = 3.4 / k; rctx.lineJoin = 'round'; rctx.lineCap = 'round';
      rctx.beginPath(); routePts.forEach((p, i) => (i ? rctx.lineTo(p[0], p[1]) : rctx.moveTo(p[0], p[1]))); rctx.stroke();
    }
    rctx.restore();
    const c = Math.cos(heading), s = Math.sin(heading);
    const toScreen = (wx, wz) => { const dx = (wx - tx) * k, dz = (wz - tz) * k; return [dx * c - dz * s, dx * s + dz * c]; };
    markers = [];
    PLACES.forEach((n, i) => {
      let [px, py] = toScreen(n.pos[0], n.pos[1]);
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

  /* ───── Rendu : scène (MSAA + profondeur) → atmosphère (brume de hauteur, rayons) → halo → ACES → étalonnage ───── */
  const sceneRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: msaa ? 4 : 0 });
  sceneRT.depthTexture = new THREE.DepthTexture(1, 1);
  const composer = new EffectComposer(renderer);
  const atmo = new ShaderPass(new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: sceneRT.texture }, tDepth: { value: sceneRT.depthTexture }, uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() },
      uCam: { value: V(0, 0, 0) }, uSun: { value: S.sunDir }, uFogA: { value: S.fogA }, uFogS: { value: S.fogS }, uHor: { value: S.hor }, uGlow: { value: S.glow }, uFogD: { value: 0.001 },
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
          float k = 1.0 / 140.0, h0 = max(uCam.y, 0.0), h1 = max(wp.y, 0.0), dh = h1 - h0;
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
        col = mix(col, col * vec3(0.94, 1.0, 1.06), (1.0 - smoothstep(0.0, 0.55, l)) * 0.35);
        col = mix(col, col * vec3(1.05, 1.0, 0.94), smoothstep(0.45, 1.0, l) * 0.3 * (1.0 - uNight * 0.6));
        col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);
        col = mix(vec3(l), col, 1.08);
        col *= 1.0 - r2 * 0.6;
        float n = fract(sin(dot(vUv * vec2(1280.0, 720.0) + fract(uTime) * 91.0, vec2(12.9898, 78.233))) * 43758.5453);
        col += (n - 0.5) * 0.02;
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

  /* Caméra : orbite amortie autour d'une cible ; on arrive de haut, depuis la mer */
  const HOME = { target: V(-60, 150, 260), theta: -0.82, phi: 1.47 };
  // the first frame is the home view, a little further back (the loading poster is this very frame): no long dive from above at start
  const cur = { target: HOME.target.clone(), theta: HOME.theta, phi: HOME.phi, radius: 2500 };
  const goal = { target: HOME.target.clone(), theta: -0.7, phi: 1.0, radius: 4200 };
  let focused = null, started = false, lastInput = performance.now();
  const offset = { x: 0, y: 0, gx: 0, gy: 0 };
  function homeRadius() { const a = innerWidth / innerHeight; return a < 1.2 ? 2100 / Math.max(a, 0.5) * 0.72 : 2100; }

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
  const RMIN = 40, RMAX = 4500;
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
        if (pinch) goal.radius = THREE.MathUtils.clamp(goal.radius * pinch / d, RMIN, RMAX); pinch = d;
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
      if (id) emit('world:pick', { id }); else if (focused) emit('world:pick', { id: null });
    }
    if (pointers.size === 0) down = null;
    pinch = 0;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    goal.radius = THREE.MathUtils.clamp(goal.radius * (1 + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0012), RMIN, RMAX);
    lastInput = performance.now();
  }, { passive: false });

  /* API pour world.html */
  if (/[?&]debug(=|&|$)/.test(location.search)) window.__w = { foot: () => window.__foot, nearU, nearCv, paintNear, renderer, composer, atmo, bloom, grade, scene, sun, camera, cur, goal, S, groundAt, get Q() { return Q; }, set refl(v) { reflOn = v; }, get scale() { return scale; }, set scale(v) { scale = v; resize(); }, GPU };
  window.World = {
    visit() {},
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
        const from = byId[focused] ? focused : lastPlace;
        setRoute(from && from !== id ? routeFrom(from, id) : []);
        lastPlace = id;
      }
      focused = id;
      goal.target.set(n.pos[0], n.y + n.view.y, n.pos[1]);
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
    setTime(i) { todGoal = THREE.MathUtils.clamp(Math.round(i), 0, 2); paintTod(); },
    quality(q) { qLock = q === 'high' || q === 'low'; if (qLock && q !== Q) setQ(q); },   // from the settings; auto measures again
    route() { return routePts.map(p => p.slice()); }
  };

  /* Boucle */
  const clock = new THREE.Clock(), proj = new THREE.Vector3(), sunW = V(0, 0, 0), fwd = V(0, 0, 0), lightDir = V(0, 0, 0);
  let running = false, perf = { n: 0, t: 0, skip: 60 }, reflOn = Q === 'high', frameN = 0;
  function applyLook() {
    applyTod(tod);
    sun.color.copy(S.sunC); sun.intensity = S.sunI;
    lightDir.set(S.sunDir.x, Math.max(S.sunDir.y, 0.12) + 0.1, S.sunDir.z).normalize();
    if (tod > 1.2) lightDir.lerp(MOON_DIR, THREE.MathUtils.clamp((tod - 1.2) / 0.8, 0, 1)).normalize();
    hemi.color.copy(S.hemiS); hemi.groundColor.copy(S.hemiG); hemi.intensity = S.hemiI;
    scene.environmentIntensity = S.env;
    renderer.toneMappingExposure = S.exp;
    winU.value = S.win;
    nightAnim.forEach(f => f());
    skyU.uStars.value = S.stars; skyU.uPhoto.value = S.photo; skyU.uPhotoI.value = S.photoI;
    waterU.uSunVis.value = THREE.MathUtils.smoothstep(S.sunDir.y, -0.04, 0.02); waterU.uNight.value = S.night;
    atmo.uniforms.uFogD.value = S.fogD;
    grade.uniforms.uNight.value = S.night;
  }
  applyLook(); updateEnv();
  // les ombres suivent ce qu'on regarde : un cadre d'autant plus large que la caméra est loin
  function fitShadow() {
    const ext = THREE.MathUtils.clamp(cur.radius * 0.75, 160, 1400);
    if (Math.abs(ext - shadowExt) > ext * 0.12) { Object.assign(sun.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext }); sun.shadow.camera.updateProjectionMatrix(); shadowExt = ext; }
    const tx = Math.round(cur.target.x / 8) * 8, tz = Math.round(cur.target.z / 8) * 8;
    sun.target.position.set(tx, groundAt(tx, tz), tz); sun.target.updateMatrixWorld();
    sun.position.copy(lightDir).multiplyScalar(3500).add(sun.target.position);
  }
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
    if (started && !focused && !reduce && performance.now() - lastInput > 6000) goal.theta += dt * 0.015;
    cur.target.lerp(goal.target, k);
    let dTheta = goal.theta - cur.theta; dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    cur.theta += dTheta * k; cur.phi += (goal.phi - cur.phi) * k; cur.radius += (goal.radius - cur.radius) * (started ? k : k * 0.5);
    camera.position.set(
      cur.target.x + cur.radius * Math.sin(cur.phi) * Math.sin(cur.theta),
      cur.target.y + cur.radius * Math.cos(cur.phi),
      cur.target.z + cur.radius * Math.sin(cur.phi) * Math.cos(cur.theta));
    { const gy = Math.max(groundAt(camera.position.x, camera.position.z), WATER_Y) + 8; if (camera.position.y < gy) camera.position.y = gy; }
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
    detailTick(); treeTick(); nearTick(); propTick();
    if (!reduce) anim.forEach(f => f(t, dt));
    else if (animPosed < anim.length) { const n = anim.length; for (; animPosed < n; animPosed++) anim[animPosed](0, 0); }

    const tags = [];
    PLACES.forEach(n => {
      const o = byId[n.id];
      o.hover += (o.hoverGoal - o.hover) * Math.min(1, dt * 10);
      const lit = o.hover + (focused === n.id ? 0.8 : 0);
      o.beacon.material.uniforms.uA.value = ((focused && focused !== n.id ? 0.08 : 0.2) + lit * 0.3) * (1 + S.night * 0.6) * (1 + beat * (focused === n.id || !focused ? 0.9 : 0.3));
      o.beacon.material.uniforms.uT.value = reduce ? 0 : t;
      proj.set(n.pos[0], n.y + n.lh, n.pos[1]).project(camera);
      const vis = proj.z < 1 && Math.abs(proj.x) < 1.15 && Math.abs(proj.y) < 1.15;
      o.label.classList.toggle('off', !vis || !started);
      o.label.classList.toggle('hot', o.hover > 0.5 || focused === n.id);
      if (vis) tags.push({ o, x: (proj.x + 1) / 2 * innerWidth, y: (1 - proj.y) / 2 * innerHeight });
    });
    // project labels show once the camera is close to them, so the overview keeps its seven places
    (HOUSE ? PROJ.concat([HOUSE]) : PROJ).forEach(p => {
      proj.set(p.at[0], p.y + p.h, p.at[1]);
      const near = camera.position.distanceTo(proj) < 900;
      proj.project(camera);
      const vis = near && proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1;
      p.label.classList.toggle('off', !vis || !started);
      if (vis) tags.push({ o: p, x: (proj.x + 1) / 2 * innerWidth, y: (1 - proj.y) / 2 * innerHeight });
    });
    // Labels never cover each other: the lowest on screen keeps its place, any label that would overlap one already placed climbs above it
    if (frameN % 30 === 0 || !tags.every(g => g.o.lw)) tags.forEach(g => { g.o.lw = g.o.label.offsetWidth; g.o.lh = g.o.label.offsetHeight; });
    tags.sort((a, b) => b.y - a.y);
    const placed = [];
    tags.forEach(g => {
      const w = g.o.lw || 120, h = g.o.lh || 44; let y = g.y;
      g.x = Math.min(innerWidth - w / 2 - 10, Math.max(w / 2 + 10, g.x));   // a label at the edge stays whole on screen
      for (let k = 0; k < 6; k++) {
        const hit = placed.find(r => Math.abs(r.x - g.x) < (r.w + w) / 2 + 6 && y > r.y - r.h - 4 && y - h < r.y + 4);
        if (!hit) break; y = hit.y - hit.h - 6;
      }
      g.o.ly = g.o.ly == null || Math.abs(g.o.ly - y) > 200 ? y : g.o.ly + (y - g.o.ly) * Math.min(1, dt * 12);
      placed.push({ x: g.x, y: g.o.ly, w, h });
      g.o.label.style.transform = 'translate(' + g.x.toFixed(1) + 'px,' + g.o.ly.toFixed(1) + 'px) translate(-50%,-100%)';
    });
    drawRadar(cur.theta, cur.target.x, cur.target.z);

    // Rendu : ombres un cadre sur deux, reflet de la mer, scène, puis post-traitement
    if (frameN++ % (Q === 'high' ? 2 : Q === 'mid' ? 3 : 6) === 0) { fitShadow(); renderer.shadowMap.needsUpdate = true; }   // the sun barely moves: on a weak chip the shadows follow every sixth frame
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
    if (started && !qLock && scale > 0.6 && raw > 0 && raw < 0.5 && perf.skip-- <= 0) {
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
  // The loading screen stays until the city is really ready: models arrived, every shader compiled, frames back to a steady pace.
  // Otherwise the first seconds of the intro stutter on a laptop while the GPU compiles in the middle of the flight.
  (async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms)), frameP = () => new Promise(r => requestAnimationFrame(r)), t0 = performance.now();
    await wait(600);   // the monument starts loading a little later
    for (let n = 0; n !== PENDING.length && performance.now() - t0 < 12000;) { n = PENDING.length; await Promise.race([Promise.all(PENDING), wait(12000)]); }
    emit('world:progress', 85);
    try { await (renderer.compileAsync ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera)); } catch (e) { console.warn('compile', e); }
    emit('world:progress', 95);
    // steady: eight frames in a row under 40 ms (or three seconds at most)
    let ok = 0, last = performance.now();
    const t1 = performance.now();
    while (ok < 8 && performance.now() - t1 < 3000) { await frameP(); const n = performance.now(); ok = n - last < 40 ? ok + 1 : 0; last = n; }
    perf.n = 0; perf.t = 0; perf.last = 0; perf.skip = 60;
    emit('world:progress', 100);
    requestAnimationFrame(() => emit('world:ready'));
  })();
}
