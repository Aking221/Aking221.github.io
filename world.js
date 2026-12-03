// Le monde 3D : un îlot par partie de l'histoire, reliés comme un réseau.
// On tourne autour à la souris (ou au doigt), on clique un îlot pour l'ouvrir.
// main.js gère les panneaux ; ce module expose window.World et émet des événements.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const root = document.documentElement;
const canvas = document.getElementById('world');
const labelsEl = document.getElementById('labels');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const emit = (name, detail) => document.dispatchEvent(new CustomEvent(name, { detail }));

function hasWebGL() {
  try { return !!document.createElement('canvas').getContext('webgl2'); } catch (e) { return false; }
}

const NODES = [
  { id: 'me', color: '#4f8fd8', pos: [0, 0, 0], r: 2.3, en: 'Abdou', fr: 'Abdou', ken: 'who I am', kfr: 'qui je suis', lh: 3.9 },
  { id: 'ovh', color: '#3f74c9', pos: [-5.5, 0.5, -9.5], r: 3.1, en: 'OVHcloud', fr: 'OVHcloud', ken: 'now · 2026 — 27', kfr: "aujourd'hui · 2026 — 27", lh: 4.6 },
  { id: 'quests', color: '#8a6cc0', pos: [6.5, 0.2, -8.5], r: 2.4, en: 'Projects', fr: 'Projets', ken: 'what I build', kfr: 'ce que je construis', lh: 3.6 },
  { id: 'arena', color: '#d6a23e', pos: [11, -0.2, 0.5], r: 2.1, en: 'Hackathons', fr: 'Hackathons', ken: '1st · 3rd of 92', kfr: '1er · 3e sur 92', lh: 3.4 },
  { id: 'journey', color: '#d9734e', pos: [-11, 0.1, 0.5], r: 2.3, en: 'Dakar → Rennes', fr: 'Dakar → Rennes', ken: 'the path', kfr: 'le parcours', lh: 4.0 },
  { id: 'offduty', color: '#d65f5a', pos: [-5.5, -0.3, 9.5], r: 2.1, en: 'Discipline', fr: 'Discipline', ken: 'gym · running · football', kfr: 'muscu · course · foot', lh: 3.4 },
  { id: 'contact', color: '#3f9f78', pos: [6.5, 0, 9.5], r: 2.1, en: 'Contact', fr: 'Contact', ken: 'next chapter', kfr: 'prochain chapitre', lh: 3.2 }
];

if (!hasWebGL()) emit('world:unavailable');
else {
  (document.fonts ? Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]) : Promise.resolve())
    .then(() => { try { start(); } catch (e) { console.error(e); emit('world:unavailable'); } });
}

/* ───────────────────────── Outils ───────────────────────── */
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,.55)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function screenTexture(title, sub, color) {
  const w = 512, h = 330, c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.fillStyle = '#231e2c'; x.fillRect(0, 0, w, h);
  x.strokeStyle = color; x.lineWidth = 6; x.strokeRect(3, 3, w - 6, h - 6);
  x.fillStyle = color; x.globalAlpha = .9;
  [0, 1, 2].forEach(i => { x.beginPath(); x.arc(30 + i * 24, 30, 7, 0, 7); x.fill(); });
  x.globalAlpha = 1; x.fillStyle = '#ffffff'; x.font = '800 62px Inter, sans-serif'; x.fillText(title, 28, 140);
  x.fillStyle = color; x.font = '500 28px "JetBrains Mono", monospace'; x.fillText(sub, 30, 190);
  x.globalAlpha = .35;
  [[30, 240, 300], [30, 268, 220], [30, 296, 360]].forEach(([a, b, l]) => x.fillRect(a, b, l, 10));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

function medalTexture(big, small, color) {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const x = c.getContext('2d');
  x.fillStyle = '#0a0d1c'; x.beginPath(); x.arc(128, 128, 124, 0, 7); x.fill();
  x.strokeStyle = color; x.lineWidth = 10; x.beginPath(); x.arc(128, 128, 112, 0, 7); x.stroke();
  x.fillStyle = color; x.textAlign = 'center'; x.font = '800 92px Inter, sans-serif'; x.fillText(big, 128, 140);
  x.fillStyle = '#ffffff'; x.font = '700 26px "JetBrains Mono", monospace'; x.fillText(small, 128, 186);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

const dark = () => new THREE.MeshStandardMaterial({ color: '#33374a', metalness: 0.15, roughness: 0.7 });

function latLon(lat, lon, r) {
  const a = THREE.MathUtils.degToRad(lat), b = THREE.MathUtils.degToRad(lon);
  return V(r * Math.cos(a) * Math.sin(b), r * Math.sin(a), r * Math.cos(a) * Math.cos(b));
}

/* ───────────────────────── Scène ───────────────────────── */
function start() {
  const mobile = () => innerWidth <= 980;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile() ? 1.5 : 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#c99786');
  scene.fog = new THREE.Fog('#c99786', 34, 120);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);

  // Lumière de fin de journée : soleil chaud et bas, ciel froid
  scene.add(new THREE.HemisphereLight('#a9b8ff', '#5a3b36', 1.15));
  const sun = new THREE.DirectionalLight('#ffd0a1', 2.6); sun.position.set(-16, 14, 12);
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 70 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight('#7f9cff', 0.7); rim.position.set(14, 8, -16); scene.add(rim);

  const GLOW = glowTexture();
  const glowSprite = (color, size, opacity = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity: opacity * 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size); return s;
  };
  const neon = (color, opacity = 1) => new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  const basic = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

  /* Sol : une grille néon qui s'efface au loin */
  const floor = new THREE.Mesh(new THREE.CircleGeometry(160, 96), new THREE.MeshStandardMaterial({ color: '#4a3f4f', roughness: 1, metalness: 0 }));
  floor.material.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
      vec2 gp = vWPos.xz / 4.0; vec2 gw = abs(fract(gp - 0.5) - 0.5) / fwidth(gp);
      float gline = 1.0 - min(min(gw.x, gw.y), 1.0);
      gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 1.3 + 0.02, gline * 0.3 * smoothstep(60.0, 10.0, length(vWPos.xz)));`);
  };
  floor.material.uniforms = { uTime: { value: 0 } };
  floor.rotation.x = -Math.PI / 2; floor.position.y = -7.5; floor.receiveShadow = true; scene.add(floor);

  /* Étoiles */
  {
    const N = 1800, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color();
    const palette = ['#ffffff', '#ffe2c4', '#c9d4ff', '#ffffff', '#ffffff'];
    for (let i = 0; i < N; i++) {
      const v = V(Math.random() * 2 - 1, Math.random() * 0.5 + 0.55, Math.random() * 2 - 1).normalize().multiplyScalar(60 + Math.random() * 90);
      pos.set([v.x, v.y - 8, v.z], i * 3);
      c.set(palette[Math.random() < 0.7 ? 0 : 1 + Math.floor(Math.random() * 4)]); col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.35, map: GLOW, vertexColors: true, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    scene.add(stars);
    NODES.stars = stars;
  }

  /* Ciel : dégradé, lueur d'horizon et aurore qui ondule */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      varying vec3 vP; uniform float uTime;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.02; a *= 0.5; } return v; }
      void main(){
        vec3 d = normalize(vP); float h = d.y;
        vec3 horizon = vec3(0.79, 0.59, 0.53), mid = vec3(0.47, 0.45, 0.62), top = vec3(0.13, 0.16, 0.3);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.25, h));
        col = mix(col, top, smoothstep(0.2, 0.8, h));
        vec3 sunDir = normalize(vec3(-0.75, 0.1, 0.6));
        float sd = max(dot(d, sunDir), 0.0);
        col += vec3(1.0, 0.72, 0.45) * (pow(sd, 16.0) * 0.5 + pow(sd, 500.0) * 1.2);
        vec2 q = d.xz / (h + 0.25);
        float cl = smoothstep(0.52, 0.78, fbm(q * 0.9 + vec2(uTime * 0.006, 0.0))) * smoothstep(0.02, 0.18, h) * smoothstep(0.7, 0.3, h);
        vec3 cloud = mix(vec3(0.95, 0.7, 0.6), vec3(0.55, 0.5, 0.66), smoothstep(0.05, 0.4, h));
        col = mix(col, cloud, cl * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`
  }));
  scene.add(sky);

  /* Poussière lumineuse qui monte lentement */
  const DUST = 260, dPos = new Float32Array(DUST * 3), dSpd = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) { dPos.set([(Math.random() - .5) * 70, Math.random() * 14 - 2, (Math.random() - .5) * 70], i * 3); dSpd[i] = 0.15 + Math.random() * 0.35; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.1, map: GLOW, color: '#ffd9b8', transparent: true, opacity: .35, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  /* Îlots */
  const hits = [], updaters = [];
  const byId = {};

  NODES.forEach((n, ni) => {
    const color = new THREE.Color(n.color);
    const grp = new THREE.Group(); grp.position.set(...n.pos);
    grp.rotation.y = n.id === 'me' ? 0 : Math.atan2(n.pos[0], n.pos[2]);
    scene.add(grp);
    const inner = new THREE.Group(); grp.add(inner);

    // Île flottante : un plateau de terre claire posé sur un bloc de roche taillé
    const isl = island(n, color, ni);
    inner.add(isl);
    const ringGeo = new THREE.RingGeometry(n.r * 0.9, n.r * 0.935, 64); ringGeo.rotateX(-Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, basic(color, 0.7)); ring.position.y = 0.232; inner.add(ring);
    const edgeMat = neon('#8f8378', 0.45);
    const light = new THREE.PointLight(color, 1.5, 7, 1.8); light.position.y = 2; inner.add(light);

    const hit = new THREE.Mesh(new THREE.SphereGeometry(n.r * 1.25, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.4; hit.userData.id = n.id; inner.add(hit); hits.push(hit);

    const node = byId[n.id] = { ...n, grp, inner, edgeMat, ring, light, color, hover: 0, hoverGoal: 0, label: null, camera, world: new THREE.Vector3(...n.pos) };
    BUILD[n.id](node);
  });

  /* Liens entre les îlots, avec des paquets qui circulent */
  scene.traverse(o => {
    if (!o.isMesh || !o.material) return;
    const m = o.material;
    if (m.isMeshStandardMaterial) { o.castShadow = true; o.receiveShadow = true; }
    if (m.blending === THREE.AdditiveBlending) m.opacity *= 0.35;
  });
  const links = [];
  const center = byId.me.world;
  NODES.forEach(n => {
    if (n.id === 'me') return;
    const a = center.clone().add(V(0, 0.3, 0)), b = byId[n.id].world.clone().add(V(0, 0.3, 0));
    const mid = a.clone().lerp(b, 0.5).add(V(0, 2.6, 0));
    links.push({ curve: new THREE.QuadraticBezierCurve3(a, mid, b), color: new THREE.Color(n.color), main: true, to: n.id });
  });
  const ring = ['ovh', 'quests', 'arena', 'contact', 'offduty', 'journey', 'ovh'];
  for (let i = 0; i < ring.length - 1; i++) {
    const a = byId[ring[i]].world.clone(), b = byId[ring[i + 1]].world.clone();
    const mid = a.clone().lerp(b, 0.5).multiplyScalar(1.12).add(V(0, 1.2, 0));
    links.push({ curve: new THREE.QuadraticBezierCurve3(a, mid, b), color: new THREE.Color('#b9a7a0'), main: false });
  }
  links.forEach(l => {
    const geo = new THREE.BufferGeometry().setFromPoints(l.curve.getPoints(60));
    l.line = new THREE.Line(geo, neon(l.main ? '#fff4ea' : '#d8c9c4', l.main ? 0.4 : 0.16)); scene.add(l.line);
  });
  const packets = [];
  for (let i = 0; i < 26; i++) {
    const l = links[i % links.length], s = new THREE.Mesh(new THREE.SphereGeometry(l.main ? 0.07 : 0.05, 10, 8), new THREE.MeshBasicMaterial({ color: l.main ? l.color : '#fff4ea' }));
    scene.add(s); packets.push({ s, l, t: Math.random(), v: (0.0025 + Math.random() * 0.004) * (Math.random() < 0.5 ? 1 : -1) });
  }

  /* Étiquettes HTML */
  const lang = () => root.dataset.lang === 'fr' ? 'fr' : 'en';
  NODES.forEach(n => {
    const el = document.createElement('div');
    el.className = 'label'; el.style.setProperty('--c', n.color); el.dataset.id = n.id;
    el.addEventListener('click', () => emit('world:pick', { id: n.id }));
    el.addEventListener('pointerenter', () => { byId[n.id].hoverGoal = 1; });
    el.addEventListener('pointerleave', () => { byId[n.id].hoverGoal = 0; });
    labelsEl.appendChild(el); byId[n.id].label = el;
  });
  function paintLabels() {
    NODES.forEach(n => { byId[n.id].label.innerHTML = '<small>' + (lang() === 'fr' ? n.kfr : n.ken) + '</small><b>' + (lang() === 'fr' ? n.fr : n.en) + '</b>'; });
  }
  paintLabels();
  new MutationObserver(paintLabels).observe(root, { attributes: true, attributeFilter: ['data-lang'] });

  /* Rendu avec halo néon */
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.4, 0.82);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  /* Caméra : orbite amortie autour d'une cible */
  const cur = { target: V(0, 0.5, 0), theta: 0.5, phi: 0.42, radius: 70 };
  const goal = { target: V(0, 0.5, 0), theta: 0.5, phi: 0.42, radius: 70 };
  let focused = null, started = false, lastInput = performance.now();
  const offset = { x: 0, y: 0, gx: 0, gy: 0 };
  function homeRadius() { const a = innerWidth / innerHeight; return a < 1.2 ? 26 / Math.max(a, 0.45) * 1.05 : 26; }

  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, mobile() ? 1.5 : 1.75));
    renderer.setSize(w, h, false); composer.setSize(w, h);
    bloom.resolution.set(w / 2, h / 2);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (!focused && started) goal.radius = homeRadius();
  }
  resize();
  let rt; addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 100); });

  /* Entrées : glisser, molette, pincer, survol, clic */
  const pointers = new Map(); let down = null, pinch = 0;
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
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
        if (pinch) goal.radius = THREE.MathUtils.clamp(goal.radius * pinch / d, 5, 70); pinch = d;
      } else if (down && down.moved > 4) {
        canvas.classList.add('drag');
        goal.theta -= dx * 0.0055; goal.phi = THREE.MathUtils.clamp(goal.phi - dy * 0.004, 0.3, 1.42);
      }
      lastInput = performance.now();
      return;
    }
    if (e.pointerType === 'mouse') {
      const id = pick(e);
      NODES.forEach(n => { byId[n.id].hoverGoal = n.id === id ? 1 : 0; });
      canvas.classList.toggle('hot', !!id);
    }
  });
  const end = e => {
    pointers.delete(e.pointerId); canvas.classList.remove('drag');
    if (down && down.moved < 6 && pointers.size === 0) {
      const id = pick(e);
      if (id) emit('world:pick', { id }); else if (focused) emit('world:pick', { id: null });
    }
    if (pointers.size === 0) down = null;
    pinch = 0;
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    goal.radius = THREE.MathUtils.clamp(goal.radius * (1 + Math.sign(e.deltaY) * Math.min(Math.abs(e.deltaY), 120) * 0.0012), 5, 70);
    lastInput = performance.now();
  }, { passive: false });

  /* API pour main.js */
  window.World = {
    start() {
      if (started) return; started = true;
      goal.radius = homeRadius(); goal.phi = 1.12; goal.theta = 0.32;
      if (reduce) Object.assign(cur, { radius: goal.radius, phi: goal.phi, theta: goal.theta });
    },
    focus(id, o) {
      o = o || {};
      const n = byId[id]; if (!n) return;
      focused = id;
      goal.target.copy(n.world).add(V(0, id === 'ovh' ? 1.8 : 1.4, 0));
      goal.radius = (id === 'ovh' ? 15 : id === 'me' ? 11 : 12.5) * (o.zoom || 1);
      if (id !== 'me') goal.theta = Math.atan2(n.world.x, n.world.z) + 0.55 + (o.turn || 0);
      else if (o.turn) goal.theta = 0.32 + o.turn;
      goal.phi = o.phi || 1.12;
      NODES.forEach(m => byId[m.id].label.classList.toggle('dim', m.id !== id));
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi, theta: goal.theta }); }
    },
    home() {
      focused = null; goal.target.set(0, 0.5, 0); goal.radius = homeRadius(); goal.phi = 1.12;
      NODES.forEach(o => byId[o.id].label.classList.remove('dim'));
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi }); }
    },
    // Décale le rendu pour laisser la place au panneau (px, en coordonnées écran).
    setOffset(x, y) { offset.gx = x; offset.gy = y; if (reduce) { offset.x = x; offset.y = y; } }
  };

  /* Boucle */
  const clock = new THREE.Clock(), proj = new THREE.Vector3();
  let running = false;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    const k = reduce ? 1 : 1 - Math.pow(0.0025, dt);
    if (started && !focused && !reduce && performance.now() - lastInput > 5000) goal.theta += dt * 0.05;
    cur.target.lerp(goal.target, k);
    // Chemin angulaire le plus court
    let dTheta = goal.theta - cur.theta; dTheta = Math.atan2(Math.sin(dTheta), Math.cos(dTheta));
    cur.theta += dTheta * k; cur.phi += (goal.phi - cur.phi) * k; cur.radius += (goal.radius - cur.radius) * (started ? k : k * 0.6);
    camera.position.set(
      cur.target.x + cur.radius * Math.sin(cur.phi) * Math.sin(cur.theta),
      cur.target.y + cur.radius * Math.cos(cur.phi),
      cur.target.z + cur.radius * Math.sin(cur.phi) * Math.cos(cur.theta));
    camera.lookAt(cur.target);
    offset.x += (offset.gx - offset.x) * k; offset.y += (offset.gy - offset.y) * k;
    if (Math.abs(offset.x) > 0.5 || Math.abs(offset.y) > 0.5) camera.setViewOffset(innerWidth, innerHeight, offset.x, offset.y, innerWidth, innerHeight);
    else camera.clearViewOffset();

    floor.material.uniforms.uTime.value = t;
    sky.material.uniforms.uTime.value = t;
    if (!reduce) {
      for (let i = 0; i < DUST; i++) { let y = dPos[i * 3 + 1] + dSpd[i] * dt; if (y > 12) y = -2; dPos[i * 3 + 1] = y; }
      dustGeo.attributes.position.needsUpdate = true;
    }
    NODES.stars.rotation.y = t * 0.004;

    NODES.forEach(n => {
      const o = byId[n.id];
      o.hover += (o.hoverGoal - o.hover) * Math.min(1, dt * 10);
      const lit = o.hover + (focused === n.id ? 0.6 : 0);
      o.inner.position.y = reduce ? 0 : Math.sin(t * 0.8 + o.world.x) * 0.18;
      o.inner.scale.setScalar(1 + o.hover * 0.05);
      o.light.intensity = 1.5 + lit * 4;
      o.ring.material.opacity = 0.55 + lit * 0.45;
      o.update && o.update(reduce ? 0 : t, dt, lit);
      // Étiquette
      proj.copy(o.world).add(V(0, o.lh + o.inner.position.y, 0)).project(camera);
      const vis = proj.z < 1 && Math.abs(proj.x) < 1.2 && Math.abs(proj.y) < 1.2;
      o.label.classList.toggle('off', !vis || !started);
      o.label.classList.toggle('hot', o.hover > 0.5 || focused === n.id);
      if (vis) o.label.style.transform = 'translate(' + ((proj.x + 1) / 2 * innerWidth).toFixed(1) + 'px,' + ((1 - proj.y) / 2 * innerHeight).toFixed(1) + 'px) translate(-50%,-100%)';
    });

    if (!reduce) packets.forEach(p => {
      p.t += p.v * dt * 60;
      if (p.t > 1) p.t -= 1; if (p.t < 0) p.t += 1;
      p.l.curve.getPoint(p.t, p.s.position);
    });
    composer.render(dt);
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

/* Une île flottante low-poly. Le dessus est à y = 0.22, comme l'ancien plateau. */
function island(n, color, seed) {
  let k = seed * 9301 + 49297;
  const rnd = () => ((k = (k * 9301 + 49297) % 233280) / 233280);
  const g = new THREE.Group();
  const R = n.r, SEG = 11;
  const bump = [];
  for (let i = 0; i < SEG; i++) bump.push(0.94 + rnd() * 0.12);
  const radial = (geo, amp) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
      if (r < 1e-4) continue;
      const a = (Math.atan2(z, x) + Math.PI * 2) % (Math.PI * 2), f = a / (Math.PI * 2) * SEG, i0 = Math.floor(f) % SEG, i1 = (i0 + 1) % SEG;
      const m = bump[i0] + (bump[i1] - bump[i0]) * (f - Math.floor(f));
      p.setX(i, x * (1 + (m - 1) * amp)); p.setZ(i, z * (1 + (m - 1) * amp));
    }
    geo.computeVertexNormals();
  };
  // Plateau
  const top = new THREE.CylinderGeometry(R, R * 0.96, 0.34, SEG * 4, 1);
  radial(top, 1);
  const soil = new THREE.Color('#efe6d6').lerp(color, 0.1);
  const cap = new THREE.Mesh(top, new THREE.MeshStandardMaterial({ color: soil, roughness: 0.92 }));
  cap.position.y = 0.05; g.add(cap);
  // Liseré de couleur, juste sous le bord
  const lip = new THREE.CylinderGeometry(R * 0.965, R * 0.93, 0.1, SEG * 4, 1, true);
  radial(lip, 1);
  const band = new THREE.Mesh(lip, new THREE.MeshStandardMaterial({ color, roughness: 0.55, side: THREE.DoubleSide }));
  band.position.y = -0.17; g.add(band);
  // Roche : un cône inversé, facetté, plus sombre vers la pointe
  const H = R * 1.35 + rnd() * 0.5;
  const rock = new THREE.ConeGeometry(R * 0.93, H, SEG, 5, true);
  rock.rotateX(Math.PI);
  const pos = rock.attributes.position, cols = [];
  const cTop = new THREE.Color('#b08d78'), cBot = new THREE.Color('#5a4552'), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), t = (H / 2 - y) / H; // 0 en haut, 1 à la pointe
    const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
    if (r > 1e-4 && t > 0.05) {
      const j = 1 + (rnd() - 0.5) * 0.35 * (1 - t * 0.5);
      pos.setX(i, x * j); pos.setZ(i, z * j); pos.setY(i, y + (rnd() - 0.5) * 0.18);
    }
    tmp.copy(cTop).lerp(cBot, Math.min(1, t * 1.1)); cols.push(tmp.r, tmp.g, tmp.b);
  }
  radial(rock, 1);
  rock.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const rk = new THREE.Mesh(rock.toNonIndexed(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true }));
  rk.geometry.computeVertexNormals();
  rk.position.y = -0.12 - H / 2; g.add(rk);
  // Quelques cailloux et touffes sur le bord
  const stoneMat = new THREE.MeshStandardMaterial({ color: '#cdbfae', roughness: 0.9, flatShading: true });
  const tuftMat = new THREE.MeshStandardMaterial({ color: new THREE.Color('#8fa772').lerp(color, 0.15), roughness: 0.9, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const a = rnd() * Math.PI * 2, d = R * (0.8 + rnd() * 0.08);
    if (rnd() < 0.5) {
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.08 + rnd() * 0.1, 0), stoneMat);
      st.position.set(Math.cos(a) * d, 0.25, Math.sin(a) * d); st.rotation.set(rnd() * 3, rnd() * 3, 0); g.add(st);
    } else {
      const tf = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22 + rnd() * 0.15, 5), tuftMat);
      tf.position.set(Math.cos(a) * d, 0.32, Math.sin(a) * d); g.add(tf);
    }
  }
  // Une pierre qui flotte sous l'île
  const shard = new THREE.Mesh(new THREE.DodecahedronGeometry(0.22 + rnd() * 0.12, 0), new THREE.MeshStandardMaterial({ color: '#8a6d68', roughness: 0.95, flatShading: true }));
  shard.position.set((rnd() - 0.5) * R, -H - 0.6, (rnd() - 0.5) * R); g.add(shard);
  return g;
}

/* Les constructeurs reçoivent le nœud { inner, color, r, ... } et peuvent définir node.update(t, dt, lit). */
const BUILD = {
  me(n) {
    const photo = new THREE.TextureLoader().load('photo.jpg'); photo.colorSpace = THREE.SRGBColorSpace;
    const holder = new THREE.Group(); holder.position.y = 2.5; n.inner.add(holder);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 64), new THREE.MeshBasicMaterial({ map: photo, color: '#9aa3b8' }));
    holder.add(disc);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(1.33, 0.05, 10, 96), new THREE.MeshBasicMaterial({ color: n.color }));
    holder.add(frame);
    const orbit1 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.018, 6, 120), new THREE.MeshBasicMaterial({ color: '#8a6cc0' }));
    const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.014, 6, 120), new THREE.MeshBasicMaterial({ color: n.color, transparent: true, opacity: .6 }));
    const sat1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#e8c39e' }));
    const sat2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: '#d65f5a' }));
    const og = new THREE.Group(); og.position.y = 2.5; n.inner.add(og);
    og.add(orbit1, orbit2, sat1, sat2);
    n.update = (t) => {
      holder.quaternion.copy(n.camera.quaternion);
      orbit1.rotation.set(1.2 + Math.sin(t * 0.3) * 0.2, t * 0.4, 0);
      orbit2.rotation.set(-0.9, -t * 0.25, 0.4);
      sat1.position.set(Math.cos(t * 1.3) * 1.85, Math.sin(t * 1.3) * 0.6, Math.sin(t * 1.3) * 1.75);
      sat2.position.set(Math.cos(-t * 0.9 + 2) * 2.1, Math.sin(t * 0.9) * -0.9, Math.sin(-t * 0.9 + 2) * 1.9);
    };
    n.billboard = holder;
  },

  ovh(n) {
    const c = n.color;
    // Baies de serveurs en cercle, façades vers l'extérieur
    const racks = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2, rack = new THREE.Group();
      rack.position.set(Math.sin(a) * 1.9, 1.05, Math.cos(a) * 1.9); rack.rotation.y = a;
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.7, 0.62), new THREE.MeshStandardMaterial({ color: '#3a3747', metalness: .25, roughness: .55 }));
      rack.add(box);
      rack.add(new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .5 })));
      for (let j = 0; j < 6; j++) {
        const led = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.045), new THREE.MeshBasicMaterial({ color: j % 3 === 0 ? '#e8c39e' : c, transparent: true }));
        led.position.set(0, -0.62 + j * 0.25, 0.315); rack.add(led); racks.push({ led, ph: Math.random() * 10, sp: 1 + Math.random() * 4 });
      }
      n.inner.add(rack);
    }
    // Le graphe CMDB qui flotte au-dessus
    const g = new THREE.Group(); g.position.y = 3.5; n.inner.add(g);
    const P = { svc: [0, .9, 0], vm: [-1.1, .25, .5], lb: [1.1, .25, .5], dom: [0, .3, -.9], srv: [-.9, -.6, -.3], ip: [.9, -.6, -.4], vrack: [0, -1.05, .2] };
    const E = [['svc', 'vm'], ['svc', 'lb'], ['svc', 'dom'], ['lb', 'ip'], ['dom', 'ip'], ['vm', 'srv'], ['lb', 'srv'], ['srv', 'vrack'], ['ip', 'vrack'], ['srv', 'ip']];
    Object.entries(P).forEach(([k, p]) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(k === 'svc' ? 0.2 : 0.12, 1), new THREE.MeshBasicMaterial({ color: k === 'svc' ? '#e8c39e' : c }));
      m.position.set(...p); g.add(m);
    });
    const edgePts = [];
    E.forEach(([a, b]) => edgePts.push(V(...P[a]), V(...P[b])));
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edgePts), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .6 })));
    const pk = E.map(([a, b]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#e8c39e' })); g.add(m); return { m, a: V(...P[b]), b: V(...P[a]), t: Math.random() }; });
    // Faisceau de synchronisation qui monte du centre
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .45 }));
    beam.position.y = 1.4; n.inner.add(beam);
    n.update = (t, dt, lit) => {
      g.rotation.y = t * 0.35;
      racks.forEach(r => { r.led.material.opacity = 0.35 + 0.65 * (Math.sin(t * r.sp + r.ph) > 0.2 ? 1 : 0.2); });
      pk.forEach(p => { p.t = (p.t + dt * 0.6) % 1; p.m.position.lerpVectors(p.a, p.b, p.t); });
      beam.material.opacity = 0.3 + 0.2 * Math.sin(t * 3) + lit * 0.3;
    };
  },

  quests(n) {
    const cards = [['ImpactCV', 'AI career assistant', '#8a6cc0'], ['Gateway', 'LLM privacy proxy', '#4f8fd8'], ['Carnet', 'LLM chats → notes', '#d65f5a'], ['Crash&Learn', 'RL · autonomous racing', '#e8c39e']];
    const g = new THREE.Group(); g.position.y = 2.1; n.inner.add(g);
    const items = cards.map(([a, b, col], i) => {
      const geo = new THREE.BoxGeometry(1.5, 0.97, 0.04);
      const tex = screenTexture(a, b, col);
      const mats = [dark(), dark(), dark(), dark(), new THREE.MeshBasicMaterial({ map: tex }), dark()];
      const m = new THREE.Mesh(geo, mats);
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: col })));
      const holder = new THREE.Group(); holder.add(m); g.add(holder);
      const a0 = (i / cards.length) * Math.PI * 2;
      return { holder, m, a0, y: (i % 2) * 0.55 - 0.2 };
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: n.color, wireframe: true }));
    core.position.y = 2.2; n.inner.add(core);
    n.update = (t) => {
      items.forEach(it => {
        const a = it.a0 + t * 0.25;
        it.holder.position.set(Math.sin(a) * 1.35, it.y + Math.sin(t + it.a0) * 0.12, Math.cos(a) * 1.35);
        it.holder.rotation.y = a;
      });
      core.rotation.set(t, t * 1.3, 0);
    };
  },

  arena(n) {
    const c = n.color;
    const pts = [[0, 0], [0.55, 0], [0.55, 0.08], [0.18, 0.18], [0.12, 0.6], [0.2, 0.75], [0.75, 1.05], [0.85, 1.7], [0.8, 1.72], [0.68, 1.15], [0.0, 0.95]].map(([x, y]) => new THREE.Vector2(x, y));
    const cupGeo = new THREE.LatheGeometry(pts, 24);
    const cup = new THREE.Mesh(cupGeo, new THREE.MeshStandardMaterial({ color: '#b37a24', metalness: .8, roughness: .35, emissive: '#1a0f00' }));
    cup.position.y = 0.25; n.inner.add(cup);
    const wire = new THREE.LineSegments(new THREE.EdgesGeometry(cupGeo, 25), new THREE.LineBasicMaterial({ color: '#ffd27a', transparent: true, opacity: .7 }));
    cup.add(wire);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: c }));
    gem.position.y = 2.55; n.inner.add(gem);
    const m1 = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshBasicMaterial({ map: medalTexture('#1', '100+ teams', '#d9734e'), side: THREE.DoubleSide, transparent: true }));
    const m2 = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshBasicMaterial({ map: medalTexture('3rd', 'of 92', '#e8c39e'), side: THREE.DoubleSide, transparent: true }));
    n.inner.add(m1, m2);
    n.update = (t) => {
      cup.rotation.y = t * 0.5; gem.rotation.set(t, t * 1.6, 0); gem.position.y = 2.55 + Math.sin(t * 2) * 0.1;
      m1.position.set(Math.sin(t * 0.6) * 1.55, 1.7 + Math.sin(t * 1.2) * 0.15, Math.cos(t * 0.6) * 1.55); m1.quaternion.copy(n.camera.quaternion);
      m2.position.set(Math.sin(t * 0.6 + Math.PI) * 1.55, 1.3 + Math.cos(t * 1.2) * 0.15, Math.cos(t * 0.6 + Math.PI) * 1.55); m2.quaternion.copy(n.camera.quaternion);
    };
  },

  journey(n) {
    const c = n.color, R = 1.45;
    const globe = new THREE.Group(); globe.position.y = 2.25; n.inner.add(globe);
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.98, 40, 28), new THREE.MeshStandardMaterial({ color: '#e9dccb', metalness: 0, roughness: .85 })));
    globe.add(new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(R, 24, 14)), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .35 })));
    const dakar = latLon(14.7, -17.4, R), rennes = latLon(48.1, -1.7, R);
    [dakar, rennes].forEach((p, i) => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: i ? '#3f74c9' : '#d9734e' }));
      d.position.copy(p); globe.add(d);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 32), new THREE.MeshBasicMaterial({ color: i ? '#3f74c9' : '#d9734e', side: THREE.DoubleSide, transparent: true }));
      halo.position.copy(p.clone().multiplyScalar(1.005)); halo.lookAt(p.clone().multiplyScalar(2)); globe.add(halo); d.userData.halo = halo;
      (i ? (n.hr = halo) : (n.hd = halo));
    });
    const mid = dakar.clone().add(rennes).multiplyScalar(0.5).normalize().multiplyScalar(R * 1.55);
    const arc = new THREE.QuadraticBezierCurve3(dakar, mid, rennes);
    globe.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(arc.getPoints(64)), new THREE.LineBasicMaterial({ color: c })));
    const plane = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.18, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    globe.add(plane);
    globe.rotation.x = 0.55; // l'Afrique de l'Ouest et l'Europe face à la caméra
    const tmp = V(0, 0, 0), tan = V(0, 0, 0), up = V(0, 1, 0);
    n.update = (t) => {
      globe.rotation.y = 0.15 + Math.sin(t * 0.25) * 0.5;
      const k = (t * 0.18) % 1; arc.getPoint(k, tmp); arc.getTangent(k, tan);
      plane.position.copy(tmp); plane.quaternion.setFromUnitVectors(up, tan);
      const s = 1 + ((t * 1.2) % 1) * 1.8; n.hd.scale.setScalar(s); n.hr.scale.setScalar(1 + ((t * 1.2 + .5) % 1) * 1.8);
      n.hd.material.opacity = 1 - ((t * 1.2) % 1); n.hr.material.opacity = 1 - ((t * 1.2 + .5) % 1);
    };
  },

  offduty(n) {
    const c = n.color;
    // Ballon : icosaèdre facetté qui rebondit
    const ball = new THREE.Group(); n.inner.add(ball);
    const bg = new THREE.IcosahedronGeometry(0.5, 1);
    ball.add(new THREE.Mesh(bg, new THREE.MeshStandardMaterial({ color: '#e8edff', metalness: .1, roughness: .5, flatShading: true })));
    ball.add(new THREE.LineSegments(new THREE.EdgesGeometry(bg), new THREE.LineBasicMaterial({ color: '#111' })));
    // Haltère
    const db = new THREE.Group(); n.inner.add(db);
    const plate = new THREE.CylinderGeometry(0.28, 0.28, 0.14, 20);
    [-0.55, 0.55].forEach(x => { const p = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ color: '#4a4658', metalness: .8, roughness: .3 })); p.rotation.z = Math.PI / 2; p.position.x = x; db.add(p); const e = new THREE.LineSegments(new THREE.EdgesGeometry(plate), new THREE.LineBasicMaterial({ color: c })); e.rotation.z = Math.PI / 2; e.position.x = x; db.add(e); });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), new THREE.MeshBasicMaterial({ color: '#c9d2ff' })); bar.rotation.z = Math.PI / 2; db.add(bar);
    // Chronomètre : la régularité
    const pad = new THREE.Group(); n.inner.add(pad);
    pad.add(new THREE.Mesh(new THREE.CircleGeometry(0.34, 40), new THREE.MeshBasicMaterial({ color: '#0b0f22', side: THREE.DoubleSide })));
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.035, 8, 48), new THREE.MeshBasicMaterial({ color: c })); pad.add(rim);
    const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.12, 10), new THREE.MeshBasicMaterial({ color: c })); knob.position.y = 0.44; pad.add(knob);
    for (let k = 0; k < 12; k++) { const tick = new THREE.Mesh(new THREE.BoxGeometry(0.015, k % 3 ? 0.04 : 0.08, 0.01), new THREE.MeshBasicMaterial({ color: '#c9d2ff' })); const a = k / 12 * Math.PI * 2; tick.position.set(Math.sin(a) * 0.28, Math.cos(a) * 0.28, 0.01); tick.rotation.z = -a; pad.add(tick); }
    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.26, 0.01), new THREE.MeshBasicMaterial({ color: '#ffffff' })); hand.geometry.translate(0, 0.12, 0.02); pad.add(hand);
    // Piste de course autour de l'îlot, avec un coureur
    const track = new THREE.Mesh(new THREE.TorusGeometry(n.r * 0.98, 0.025, 6, 96), new THREE.MeshBasicMaterial({ color: c })); track.rotation.x = Math.PI / 2; track.position.y = 0.3; n.inner.add(track);
    const runner = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' })); n.inner.add(runner);
    // Un petit livre ouvert (manga) qui flotte
    const book = new THREE.Group(); n.inner.add(book);
    [-1, 1].forEach(s => { const pg = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshBasicMaterial({ color: '#f1f3ff', side: THREE.DoubleSide })); pg.position.x = s * 0.2; pg.rotation.y = s * 0.35; book.add(pg); });
    n.update = (t) => {
      ball.position.set(0.15, 0.75 + Math.abs(Math.sin(t * 2.2)) * 1.3, 0.2); ball.rotation.set(t * 2, t * 1.4, 0);
      db.position.set(-0.95, 2.2 + Math.sin(t * 1.1) * 0.12, -0.6); db.rotation.set(0.3, t * 0.7, Math.sin(t) * 0.2);
      pad.position.set(1.0, 2.0 + Math.cos(t * 1.3) * 0.12, -0.5); pad.lookAt(n.camera.position); hand.rotation.z = -t * 1.6;
      book.position.set(0.1, 2.75 + Math.sin(t * 0.9) * 0.1, -1.0); book.rotation.set(-0.3, Math.sin(t * 0.5) * 0.6, 0);
      const a = t * 1.1; runner.position.set(Math.sin(a) * n.r * 0.98, 0.38, Math.cos(a) * n.r * 0.98);
    };
  },

  contact(n) {
    const c = n.color;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.35, 14, 16, 1, true), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .1, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 7.2; n.inner.add(beam);
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 14, 6), new THREE.MeshBasicMaterial({ color: c })); core.position.y = 7.2; n.inner.add(core);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: '#0a1f1a', metalness: .6, roughness: .2, emissive: '#003322' }));
    gem.add(new THREE.LineSegments(new THREE.EdgesGeometry(gem.geometry), new THREE.LineBasicMaterial({ color: c })));
    n.inner.add(gem);
    // Enveloppe stylisée
    const env = new THREE.Group(); n.inner.add(env);
    const envGeo = new THREE.BoxGeometry(0.9, 0.58, 0.04);
    env.add(new THREE.Mesh(envGeo, new THREE.MeshStandardMaterial({ color: '#0e1a2a' })));
    env.add(new THREE.LineSegments(new THREE.EdgesGeometry(envGeo), new THREE.LineBasicMaterial({ color: c })));
    env.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([V(-0.45, 0.29, 0.025), V(0, -0.02, 0.025), V(0.45, 0.29, 0.025)]), new THREE.LineBasicMaterial({ color: c })));
    const waves = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 0.95, 64), new THREE.MeshBasicMaterial({ color: c, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.3; n.inner.add(m); return m; });
    n.update = (t, dt, lit) => {
      gem.position.y = 1.6 + Math.sin(t * 1.5) * 0.15; gem.rotation.y = t * 0.8;
      env.position.set(Math.sin(t * 0.7) * 1.2, 2.7 + Math.cos(t * 1.4) * 0.15, Math.cos(t * 0.7) * 1.2); env.rotation.y = t * 0.7;
      waves.forEach((w, i) => { const k = (t * 0.45 + i / 3) % 1; w.scale.setScalar(0.6 + k * 2.2); w.material.opacity = (1 - k) * 0.8; });
      beam.material.opacity = 0.08 + 0.04 * Math.sin(t * 2) + lit * 0.1;
    };
  }
};
