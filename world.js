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
  { id: 'me', color: '#22e1ff', pos: [0, 0, 0], r: 2.3, en: 'Abdou', fr: 'Abdou', ken: 'player one', kfr: 'le joueur', lh: 3.9 },
  { id: 'ovh', color: '#22e1ff', pos: [-5.5, 0.5, -9.5], r: 3.1, en: 'OVHcloud', fr: 'OVHcloud', ken: 'main quest', kfr: 'quête principale', lh: 4.6 },
  { id: 'quests', color: '#9b5cff', pos: [6.5, 0.2, -8.5], r: 2.4, en: 'Projects', fr: 'Projets', ken: 'side quests', kfr: 'quêtes annexes', lh: 3.6 },
  { id: 'arena', color: '#b6ff3b', pos: [11, -0.2, 0.5], r: 2.1, en: 'Hackathons', fr: 'Hackathons', ken: '1st · 3rd of 92', kfr: '1er · 3e sur 92', lh: 3.4 },
  { id: 'journey', color: '#ffb547', pos: [-11, 0.1, 0.5], r: 2.3, en: 'Dakar → Rennes', fr: 'Dakar → Rennes', ken: 'the journey', kfr: 'le voyage', lh: 4.0 },
  { id: 'offduty', color: '#ff3dbb', pos: [-5.5, -0.3, 9.5], r: 2.1, en: 'Off-duty', fr: 'Hors service', ken: 'anime · games · sport', kfr: 'anime · jeux · sport', lh: 3.4 },
  { id: 'contact', color: '#22ffa8', pos: [6.5, 0, 9.5], r: 2.1, en: 'Contact', fr: 'Contact', ken: 'join the party', kfr: "rejoindre l'équipe", lh: 3.2 }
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
  x.fillStyle = '#070a18'; x.fillRect(0, 0, w, h);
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

const dark = () => new THREE.MeshStandardMaterial({ color: '#0b0f22', metalness: 0.55, roughness: 0.45 });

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
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#05060b');
  scene.fog = new THREE.FogExp2('#05060b', 0.016);
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);

  scene.add(new THREE.HemisphereLight('#6f7dff', '#05060b', 1.4));
  const sun = new THREE.DirectionalLight('#bcd0ff', 1.6); sun.position.set(6, 14, 8); scene.add(sun);

  const GLOW = glowTexture();
  const glowSprite = (color, size, opacity = 1) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(size); return s;
  };
  const neon = (color, opacity = 1) => new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
  const basic = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });

  /* Sol : une grille néon qui s'efface au loin */
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `
      varying vec3 vW; uniform float uTime;
      float line(float v, float w){ float d = abs(fract(v - 0.5) - 0.5) / fwidth(v); return 1.0 - min(d / w, 1.0); }
      void main(){
        vec2 p = vW.xz;
        float g = max(line(p.x / 2.0, 1.0), line(p.y / 2.0, 1.0)) * 0.35 + max(line(p.x / 10.0, 1.3), line(p.y / 10.0, 1.3)) * 0.5;
        float d = length(p);
        float fade = smoothstep(70.0, 8.0, d);
        float pulse = smoothstep(2.0, 0.0, abs(d - mod(uTime * 9.0, 80.0))) * 0.6;
        vec3 col = mix(vec3(0.13, 0.88, 1.0), vec3(0.61, 0.36, 1.0), smoothstep(0.0, 40.0, d));
        gl_FragColor = vec4(col, (g * 0.28 + pulse * g * 0.8) * fade);
      }`
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2.6; scene.add(floor);

  /* Étoiles */
  {
    const N = 1800, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), c = new THREE.Color();
    const palette = ['#ffffff', '#22e1ff', '#9b5cff', '#ff3dbb', '#b6ff3b'];
    for (let i = 0; i < N; i++) {
      const v = V(Math.random() * 2 - 1, Math.random() * 0.9 + 0.05, Math.random() * 2 - 1).normalize().multiplyScalar(60 + Math.random() * 90);
      pos.set([v.x, v.y - 8, v.z], i * 3);
      c.set(palette[Math.random() < 0.7 ? 0 : 1 + Math.floor(Math.random() * 4)]); col.set([c.r, c.g, c.b], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.5, map: GLOW, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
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
      float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
      void main(){
        vec3 d = normalize(vP); float h = d.y;
        vec3 col = mix(vec3(0.018, 0.022, 0.045), vec3(0.008, 0.01, 0.028), smoothstep(0.0, 0.7, h));
        col += vec3(0.28, 0.12, 0.5) * exp(-abs(h - 0.02) * 10.0) * 0.32;
        col += vec3(0.05, 0.45, 0.6) * exp(-abs(h - 0.12) * 16.0) * 0.12;
        vec2 q = d.xz / (h + 0.35);
        float a = fbm(q * 1.6 + vec2(uTime * 0.03, -uTime * 0.02));
        float curtain = fbm(vec2(q.x * 3.0 + a * 2.0, uTime * 0.05));
        float band = smoothstep(0.45, 0.8, curtain) * smoothstep(0.08, 0.3, h) * smoothstep(0.85, 0.35, h);
        col += mix(vec3(0.1, 0.95, 0.75), vec3(0.6, 0.3, 1.0), smoothstep(0.3, 0.7, a)) * band * 0.18;
        gl_FragColor = vec4(col, 1.0);
      }`
  }));
  scene.add(sky);

  /* Poussière lumineuse qui monte lentement */
  const DUST = 520, dPos = new Float32Array(DUST * 3), dSpd = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) { dPos.set([(Math.random() - .5) * 70, Math.random() * 14 - 2, (Math.random() - .5) * 70], i * 3); dSpd[i] = 0.15 + Math.random() * 0.35; }
  const dustGeo = new THREE.BufferGeometry(); dustGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.14, map: GLOW, color: '#a9bcff', transparent: true, opacity: .55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(dust);

  /* Îlots */
  const hits = [], pokes = [];
  const byId = {};

  NODES.forEach(n => {
    const color = new THREE.Color(n.color);
    const grp = new THREE.Group(); grp.position.set(...n.pos);
    grp.rotation.y = n.id === 'me' ? 0 : Math.atan2(n.pos[0], n.pos[2]);
    scene.add(grp);
    const inner = new THREE.Group(); grp.add(inner);

    // Plateforme hexagonale
    const geo = new THREE.CylinderGeometry(n.r, n.r * 0.86, 0.45, 6);
    const body = new THREE.Mesh(geo, dark()); inner.add(body);
    const edgeMat = neon(color); inner.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
    const ringGeo = new THREE.RingGeometry(n.r * 0.8, n.r * 0.84, 6); ringGeo.rotateX(-Math.PI / 2); ringGeo.rotateY(Math.PI / 2);
    const ring = new THREE.Mesh(ringGeo, basic(color, 0.7)); ring.position.y = 0.235; inner.add(ring);
    const under = glowSprite(color, n.r * 3.2, 0.22); under.position.y = -0.6; inner.add(under);
    const light = new THREE.PointLight(color, 5, 8, 1.8); light.position.y = 2; inner.add(light);
    // Pilier lumineux sous l'îlot
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6), basic(color, 0.35)); pillar.position.y = -1.6; inner.add(pillar);

    const hit = new THREE.Mesh(new THREE.SphereGeometry(n.r * 1.25, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.y = 1.4; hit.userData.id = n.id; inner.add(hit); hits.push(hit);

    const node = byId[n.id] = { ...n, grp, inner, edgeMat, ring, light, color, hover: 0, hoverGoal: 0, label: null, camera, world: new THREE.Vector3(...n.pos), pokes: [] };
    BUILD[n.id](node);
    node.pokes.forEach(pk => pokes.push({ ...pk, id: n.id }));
  });

  /* Fragments de données cachés dans le monde */
  const SHARDS = [[0, 6.8, 0], [-18, 2.6, -16], [18, 3.2, -15], [19, 2.2, 12], [-19, 3, 13], [0, 2.4, 19]];
  const shardHits = [];
  const shards = SHARDS.map((p, i) => {
    const g = new THREE.Group(); g.position.set(...p); scene.add(g);
    const geo = new THREE.OctahedronGeometry(0.42, 0); geo.scale(0.7, 1.25, 0.7);
    const gem = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#e9fbff' }));
    gem.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#22e1ff' })));
    g.add(gem); g.add(glowSprite('#22e1ff', 2.4, 0.55));
    const h = p[1] + 2.6;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, h, 6), basic('#22e1ff', 0.28)); beam.position.y = -h / 2; g.add(beam);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.shard = i; g.add(hit); shardHits.push(hit);
    return { g, gem, taken: false, out: 0 };
  });
  function collect(i) {
    const sh = shards[i]; if (!sh || sh.taken) return;
    sh.taken = true; sh.out = 0.001; emit('world:shard', { i });
  }

  /* Le drone : garé près de l'îlot central, pilotable en mode pilote */
  const drone = new THREE.Group(); drone.rotation.order = 'YXZ'; scene.add(drone);
  {
    const bodyGeo = new THREE.OctahedronGeometry(0.36, 0); bodyGeo.scale(1, 0.45, 1.3);
    const body = new THREE.Mesh(bodyGeo, new THREE.MeshStandardMaterial({ color: '#10162e', metalness: .7, roughness: .3 }));
    body.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), new THREE.LineBasicMaterial({ color: '#22e1ff' })));
    drone.add(body);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: '#b6ff3b' })); eye.position.set(0, 0.02, -0.44); drone.add(eye);
    drone.userData.rotors = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z]) => {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.5), basic('#2a3566')); arm.position.set(x * 0.22, 0.02, z * 0.22); arm.rotation.y = Math.atan2(x, z); drone.add(arm);
      const r = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.018, 6, 28), basic(x * z > 0 ? '#22e1ff' : '#ff3dbb')); r.rotation.x = Math.PI / 2; r.position.set(x * 0.4, 0.06, z * 0.4); drone.add(r);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.01, 0.035), basic('#c9d6ff', 0.7)); blade.position.copy(r.position); drone.add(blade);
      return blade;
    });
    const glow = glowSprite('#22e1ff', 1.3, 0.5); glow.position.y = -0.3; drone.add(glow);
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), new THREE.MeshBasicMaterial({ visible: false })); hit.userData.drone = true; drone.add(hit);
    drone.userData.hit = hit;
  }
  const PARK = V(3.4, 2.6, 3.6);
  drone.position.copy(PARK);
  const vel = V(0, 0, 0), keys = {}, joy = { x: 0, y: 0 };
  let pilot = false, nearId = null;
  const TRAIL = 46, trailPos = new Float32Array(TRAIL * 3);
  for (let i = 0; i < TRAIL; i++) trailPos.set([PARK.x, PARK.y, PARK.z], i * 3);
  const trailGeo = new THREE.BufferGeometry(); trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3));
  const trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: '#22e1ff', transparent: true, opacity: .5 })); trail.frustumCulled = false; scene.add(trail);

  const MOVE = { KeyW: 1, KeyA: 1, KeyS: 1, KeyD: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, ShiftLeft: 1, ShiftRight: 1 };
  const panelOpen = () => root.classList.contains('panel-open');
  const typing = () => /input|textarea/i.test((document.activeElement || {}).tagName || '');
  addEventListener('keydown', e => {
    if (!pilot || typing() || panelOpen() || e.ctrlKey || e.metaKey) return;
    if (MOVE[e.code]) { keys[e.code] = true; e.preventDefault(); lastInput = performance.now(); }
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  // Joystick tactile
  const joyEl = document.getElementById('joy');
  if (joyEl) {
    const knob = joyEl.querySelector('i'); let jid = null, jc = null;
    joyEl.addEventListener('pointerdown', e => { jid = e.pointerId; joyEl.setPointerCapture(jid); const r = joyEl.getBoundingClientRect(); jc = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; move(e); });
    const move = e => {
      if (e.pointerId !== jid) return;
      let dx = e.clientX - jc.x, dy = e.clientY - jc.y; const d = Math.hypot(dx, dy), m = 46;
      if (d > m) { dx *= m / d; dy *= m / d; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'; joy.x = dx / m; joy.y = dy / m; lastInput = performance.now();
    };
    joyEl.addEventListener('pointermove', move);
    const up = e => { if (e.pointerId !== jid) return; jid = null; joy.x = joy.y = 0; knob.style.transform = ''; };
    joyEl.addEventListener('pointerup', up); joyEl.addEventListener('pointercancel', up);
  }

  /* Liens entre les îlots, avec des paquets qui circulent */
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
    links.push({ curve: new THREE.QuadraticBezierCurve3(a, mid, b), color: new THREE.Color('#5a64a8'), main: false });
  }
  links.forEach(l => {
    const geo = new THREE.BufferGeometry().setFromPoints(l.curve.getPoints(60));
    l.line = new THREE.Line(geo, neon(l.color, l.main ? 0.55 : 0.22)); scene.add(l.line);
  });
  const packets = [];
  for (let i = 0; i < 26; i++) {
    const l = links[i % links.length], s = glowSprite(l.main ? l.color : new THREE.Color('#8fa0ff'), l.main ? 0.55 : 0.35);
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
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.8, 0.5, 0.3);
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
  function aim(e) { ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera); }
  function pick(e) {
    aim(e);
    const h = ray.intersectObjects(hits, false)[0];
    return h ? h.object.userData.id : null;
  }
  // Ce qu'on peut toucher avant d'ouvrir un îlot : le drone, un fragment, un objet de l'îlot ouvert.
  function special(e) {
    aim(e);
    if (ray.intersectObject(drone.userData.hit, false).length) return { drone: true };
    const sh = ray.intersectObjects(shardHits.filter((h, i) => !shards[i].taken), false)[0];
    if (sh) return { shard: sh.object.userData.shard };
    const live = pokes.filter(pk => pk.id === focused || pilot);
    for (const pk of live) if (ray.intersectObject(pk.obj, true).length) return { poke: pk };
    return null;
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
      const sp = special(e), id = sp ? null : pick(e);
      NODES.forEach(n => { byId[n.id].hoverGoal = n.id === id ? 1 : 0; });
      canvas.classList.toggle('hot', !!(id || sp));
    }
  });
  const end = e => {
    pointers.delete(e.pointerId); canvas.classList.remove('drag');
    if (down && down.moved < 6 && pointers.size === 0) {
      const sp = special(e);
      if (sp && sp.drone) emit('world:drone');
      else if (sp && sp.shard !== undefined) collect(sp.shard);
      else if (sp && sp.poke) { sp.poke.fn(); emit('world:poke', { what: sp.poke.what }); }
      else {
        const id = pick(e);
        if (id) emit('world:pick', { id }); else if (focused) emit('world:pick', { id: null });
      }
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
    focus(id) {
      const n = byId[id]; if (!n) return;
      focused = id;
      goal.target.copy(n.world).add(V(0, id === 'ovh' ? 1.8 : 1.4, 0));
      goal.radius = id === 'ovh' ? 15 : id === 'me' ? 11 : 12.5;
      if (id !== 'me') goal.theta = Math.atan2(n.world.x, n.world.z) + 0.55;
      goal.phi = 1.12;
      NODES.forEach(o => byId[o.id].label.classList.toggle('dim', o.id !== id));
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi, theta: goal.theta }); }
    },
    home() {
      focused = null;
      if (pilot) { goal.radius = 11; goal.phi = 1.08; NODES.forEach(o => byId[o.id].label.classList.remove('dim')); return; }
      goal.target.set(0, 0.5, 0); goal.radius = homeRadius(); goal.phi = 1.12;
      NODES.forEach(o => byId[o.id].label.classList.remove('dim'));
      if (reduce) { cur.target.copy(goal.target); Object.assign(cur, { radius: goal.radius, phi: goal.phi }); }
    },
    setPilot(on) {
      pilot = !!on; for (const k in keys) keys[k] = false; joy.x = joy.y = 0;
      if (pilot) { focused = null; goal.radius = 11; goal.phi = 1.08; goal.theta = Math.atan2(drone.position.x, drone.position.z); NODES.forEach(o => byId[o.id].label.classList.remove('dim')); }
      else { nearId = null; emit('world:near', { id: null }); this.home(); }
      return pilot;
    },
    setCollected(list) { (list || []).forEach(i => { if (shards[i]) { shards[i].taken = true; shards[i].g.visible = false; } }); },
    kick(what) { const pk = pokes.find(p => p.what === what); if (pk) pk.fn(); },
    // Décale le rendu pour laisser la place au panneau (px, en coordonnées écran).
    setOffset(x, y) { offset.gx = x; offset.gy = y; if (reduce) { offset.x = x; offset.y = y; } }
  };

  /* Boucle */
  const clock = new THREE.Clock(), proj = new THREE.Vector3();
  let running = false;
  function frame() {
    const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
    const k = reduce ? 1 : 1 - Math.pow(0.0025, dt);
    if (started && !focused && !pilot && !reduce && performance.now() - lastInput > 5000) goal.theta += dt * 0.05;
    updateDrone(dt, t);
    if (pilot && !focused) goal.target.copy(drone.position);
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
    NODES.stars.rotation.y = t * 0.004;
    if (!reduce) {
      for (let i = 0; i < DUST; i++) { let y = dPos[i * 3 + 1] + dSpd[i] * dt; if (y > 12) y = -2; dPos[i * 3 + 1] = y; }
      dustGeo.attributes.position.needsUpdate = true;
    }
    shards.forEach((sh, i) => {
      if (!sh.g.visible) return;
      sh.gem.rotation.y = t * 1.4 + i; sh.g.position.y = SHARDS[i][1] + (reduce ? 0 : Math.sin(t * 1.6 + i) * 0.2);
      if (sh.out) { sh.out += dt * 2; sh.g.scale.setScalar(1 + sh.out * 2.5); sh.g.traverse(o => { if (o.material) { o.material.transparent = true; o.material.opacity = Math.max(0, 1 - sh.out); } }); if (sh.out >= 1) sh.g.visible = false; }
    });

    NODES.forEach(n => {
      const o = byId[n.id];
      o.hover += (o.hoverGoal - o.hover) * Math.min(1, dt * 10);
      const lit = o.hover + (focused === n.id ? 0.6 : 0);
      o.inner.position.y = reduce ? 0 : Math.sin(t * 0.8 + o.world.x) * 0.18;
      o.inner.scale.setScalar(1 + o.hover * 0.05);
      o.light.intensity = 5 + lit * 8;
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
  const tmpV = V(0, 0, 0);
  function groundAt(x, z) {
    let h = 2.4;
    NODES.forEach(n => {
      const d = Math.hypot(x - n.pos[0], z - n.pos[2]);
      if (d < n.r + 0.8) h = Math.max(h, n.pos[1] + (n.id === 'ovh' ? 5.6 : n.id === 'me' ? 4.9 : 3.9));
    });
    return h;
  }
  function updateDrone(dt, t) {
    const active = pilot && !panelOpen();
    let ix = 0, iz = 0;
    if (active) {
      ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0) + joy.x;
      iz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0) + joy.y;
    }
    const boost = keys.ShiftLeft || keys.ShiftRight ? 1.8 : 1;
    const s = Math.sin(cur.theta), c = Math.cos(cur.theta);
    // Avant = vers où regarde la caméra, à plat.
    const ax = (c * ix - s * iz) * 30 * boost, az = (-s * ix - c * iz) * 30 * boost;
    if (pilot) {
      vel.x += ax * dt; vel.z += az * dt;
      const damp = Math.pow(0.12, dt); vel.x *= damp; vel.z *= damp;
      const sp = Math.hypot(vel.x, vel.z), max = 11 * boost; if (sp > max) { vel.x *= max / sp; vel.z *= max / sp; }
      drone.position.x += vel.x * dt; drone.position.z += vel.z * dt;
      const R = Math.hypot(drone.position.x, drone.position.z); if (R > 34) { drone.position.x *= 34 / R; drone.position.z *= 34 / R; vel.multiplyScalar(0.5); }
      const gy = groundAt(drone.position.x, drone.position.z) + Math.sin(t * 2.2) * 0.08;
      drone.position.y += (gy - drone.position.y) * Math.min(1, dt * 4);
      if (sp > 0.4) { let dy = Math.atan2(-vel.x, -vel.z) - drone.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); drone.rotation.y += dy * Math.min(1, dt * 6); }
      tmpV.set(vel.x, 0, vel.z).applyAxisAngle(V(0, 1, 0), -drone.rotation.y);
      drone.rotation.x += (tmpV.z * 0.045 - drone.rotation.x) * Math.min(1, dt * 6);
      drone.rotation.z += (-tmpV.x * 0.045 - drone.rotation.z) * Math.min(1, dt * 6);
      // Îlot à portée ?
      let near = null;
      NODES.forEach(n => { if (Math.hypot(drone.position.x - n.pos[0], drone.position.z - n.pos[2]) < n.r + 1.4) near = n.id; });
      if (near !== nearId) { nearId = near; emit('world:near', { id: near }); }
      shards.forEach((sh, i) => { if (!sh.taken && Math.hypot(drone.position.x - SHARDS[i][0], drone.position.z - SHARDS[i][2]) < 1.5) collect(i); });
    } else {
      drone.position.lerp(PARK, Math.min(1, dt * 1.5)); drone.position.y = PARK.y + (reduce ? 0 : Math.sin(t * 1.8) * 0.15);
      drone.rotation.y += dt * 0.4; drone.rotation.x *= 0.9; drone.rotation.z *= 0.9; vel.set(0, 0, 0);
    }
    drone.userData.rotors.forEach((b, i) => { b.rotation.y = t * 40 * (i % 2 ? 1 : -1); });
    trailPos.copyWithin(3, 0, (TRAIL - 1) * 3); trailPos[0] = drone.position.x; trailPos[1] = drone.position.y - 0.05; trailPos[2] = drone.position.z;
    trailGeo.attributes.position.needsUpdate = true;
    trail.visible = pilot;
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

/* Les constructeurs reçoivent le nœud { inner, color, r, ... } et peuvent définir node.update(t, dt, lit). */
const BUILD = {
  me(n) {
    const photo = new THREE.TextureLoader().load('photo.jpg'); photo.colorSpace = THREE.SRGBColorSpace;
    const holder = new THREE.Group(); holder.position.y = 2.5; n.inner.add(holder);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.25, 64), new THREE.MeshBasicMaterial({ map: photo, color: '#9aa3b8' }));
    holder.add(disc);
    const frame = new THREE.Mesh(new THREE.TorusGeometry(1.33, 0.05, 10, 96), new THREE.MeshBasicMaterial({ color: n.color }));
    holder.add(frame);
    const orbit1 = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.018, 6, 120), new THREE.MeshBasicMaterial({ color: '#9b5cff' }));
    const orbit2 = new THREE.Mesh(new THREE.TorusGeometry(2.1, 0.014, 6, 120), new THREE.MeshBasicMaterial({ color: n.color, transparent: true, opacity: .6 }));
    const sat1 = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#b6ff3b' }));
    const sat2 = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 8), new THREE.MeshBasicMaterial({ color: '#ff3dbb' }));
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
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.62, 1.7, 0.62), new THREE.MeshStandardMaterial({ color: '#0d1328', metalness: .7, roughness: .35 }));
      rack.add(box);
      rack.add(new THREE.LineSegments(new THREE.EdgesGeometry(box.geometry), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .5 })));
      for (let j = 0; j < 6; j++) {
        const led = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.045), new THREE.MeshBasicMaterial({ color: j % 3 === 0 ? '#b6ff3b' : c, transparent: true }));
        led.position.set(0, -0.62 + j * 0.25, 0.315); rack.add(led); racks.push({ led, base: j % 3 === 0 ? '#b6ff3b' : c, ph: Math.random() * 10, sp: 1 + Math.random() * 4 });
      }
      n.inner.add(rack);
    }
    // Le graphe CMDB qui flotte au-dessus
    const g = new THREE.Group(); g.position.y = 3.5; n.inner.add(g);
    const P = { svc: [0, .9, 0], vm: [-1.1, .25, .5], lb: [1.1, .25, .5], dom: [0, .3, -.9], srv: [-.9, -.6, -.3], ip: [.9, -.6, -.4], vrack: [0, -1.05, .2] };
    const E = [['svc', 'vm'], ['svc', 'lb'], ['svc', 'dom'], ['lb', 'ip'], ['dom', 'ip'], ['vm', 'srv'], ['lb', 'srv'], ['srv', 'vrack'], ['ip', 'vrack'], ['srv', 'ip']];
    Object.entries(P).forEach(([k, p]) => {
      const m = new THREE.Mesh(new THREE.IcosahedronGeometry(k === 'svc' ? 0.2 : 0.12, 1), new THREE.MeshBasicMaterial({ color: k === 'svc' ? '#b6ff3b' : c }));
      m.position.set(...p); g.add(m);
    });
    const edgePts = [];
    E.forEach(([a, b]) => edgePts.push(V(...P[a]), V(...P[b])));
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(edgePts), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .6 })));
    const pk = E.map(([a, b]) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshBasicMaterial({ color: '#b6ff3b' })); g.add(m); return { m, a: V(...P[b]), b: V(...P[a]), t: Math.random() }; });
    // Faisceau de synchronisation qui monte du centre
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .45 }));
    beam.position.y = 1.4; n.inner.add(beam);
    // Cliquer les baies lance une synchronisation : une onde, toutes les LED s'allument.
    const wave = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 64), new THREE.MeshBasicMaterial({ color: '#b6ff3b', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false }));
    wave.rotation.x = -Math.PI / 2; wave.position.y = 0.32; n.inner.add(wave);
    let syncAt = -10;
    const rackGroup = new THREE.Group(); n.inner.children.filter(o => o.isGroup && o !== g).forEach(o => rackGroup.add(o)); n.inner.add(rackGroup);
    n.pokes.push({ obj: rackGroup, what: 'sync', fn: () => { syncAt = performance.now() / 1000; } });
    n.update = (t, dt, lit) => {
      const k = performance.now() / 1000 - syncAt;
      wave.scale.setScalar(1 + Math.min(k, 1.4) * 3.2); wave.material.opacity = k < 1.4 ? (1 - k / 1.4) : 0;
      g.rotation.y = t * 0.35 + (k < 2 ? (1 - k / 2) * k * 6 : 0);
      racks.forEach(r => { r.led.material.opacity = k < 1.2 ? 1 : 0.35 + 0.65 * (Math.sin(t * r.sp + r.ph) > 0.2 ? 1 : 0.2); r.led.material.color.set(k < 1.2 ? '#b6ff3b' : r.base); });
      pk.forEach(p => { p.t = (p.t + dt * 0.6) % 1; p.m.position.lerpVectors(p.a, p.b, p.t); });
      beam.material.opacity = 0.3 + 0.2 * Math.sin(t * 3) + lit * 0.3;
    };
  },

  quests(n) {
    const cards = [['ImpactCV', 'AI career assistant', '#9b5cff'], ['Gateway', 'LLM privacy proxy', '#22e1ff'], ['Carnet', 'LLM chats → notes', '#ff3dbb'], ['Crash&Learn', 'RL · autonomous racing', '#b6ff3b']];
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
    const m1 = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshBasicMaterial({ map: medalTexture('#1', '100+ teams', '#ffb547'), side: THREE.DoubleSide, transparent: true }));
    const m2 = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshBasicMaterial({ map: medalTexture('3rd', 'of 92', '#b6ff3b'), side: THREE.DoubleSide, transparent: true }));
    n.inner.add(m1, m2);
    let spinAt = -10, spin = 0;
    n.pokes.push({ obj: cup, what: 'trophy', fn: () => { spinAt = performance.now() / 1000; } });
    n.update = (t, dt) => {
      const k = performance.now() / 1000 - spinAt;
      spin += dt * (0.5 + (k < 2.5 ? (1 - k / 2.5) * 14 : 0));
      cup.rotation.y = spin; cup.position.y = 0.25 + (k < 1 ? Math.sin(k * Math.PI) * 0.5 : 0);
      gem.rotation.set(t, t * 1.6, 0); gem.position.y = 2.55 + Math.sin(t * 2) * 0.1;
      m1.position.set(Math.sin(t * 0.6) * 1.55, 1.7 + Math.sin(t * 1.2) * 0.15, Math.cos(t * 0.6) * 1.55); m1.quaternion.copy(n.camera.quaternion);
      m2.position.set(Math.sin(t * 0.6 + Math.PI) * 1.55, 1.3 + Math.cos(t * 1.2) * 0.15, Math.cos(t * 0.6 + Math.PI) * 1.55); m2.quaternion.copy(n.camera.quaternion);
    };
  },

  journey(n) {
    const c = n.color, R = 1.45;
    const globe = new THREE.Group(); globe.position.y = 2.25; n.inner.add(globe);
    globe.add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.98, 40, 28), new THREE.MeshStandardMaterial({ color: '#0a0e20', metalness: .3, roughness: .7 })));
    globe.add(new THREE.LineSegments(new THREE.WireframeGeometry(new THREE.SphereGeometry(R, 24, 14)), new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .22 })));
    const dakar = latLon(14.7, -17.4, R), rennes = latLon(48.1, -1.7, R);
    [dakar, rennes].forEach((p, i) => {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), new THREE.MeshBasicMaterial({ color: i ? '#22e1ff' : '#b6ff3b' }));
      d.position.copy(p); globe.add(d);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.1, 0.13, 32), new THREE.MeshBasicMaterial({ color: i ? '#22e1ff' : '#b6ff3b', side: THREE.DoubleSide, transparent: true }));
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
    [-0.55, 0.55].forEach(x => { const p = new THREE.Mesh(plate, new THREE.MeshStandardMaterial({ color: '#1a1f3a', metalness: .8, roughness: .3 })); p.rotation.z = Math.PI / 2; p.position.x = x; db.add(p); const e = new THREE.LineSegments(new THREE.EdgesGeometry(plate), new THREE.LineBasicMaterial({ color: c })); e.rotation.z = Math.PI / 2; e.position.x = x; db.add(e); });
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 8), new THREE.MeshBasicMaterial({ color: '#c9d2ff' })); bar.rotation.z = Math.PI / 2; db.add(bar);
    // Manette, en volumes simples
    const pad = new THREE.Group(); n.inner.add(pad);
    const shell = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.55, 6, 16), new THREE.MeshStandardMaterial({ color: '#141933', metalness: .5, roughness: .4 })); shell.rotation.z = Math.PI / 2; pad.add(shell);
    [[-0.22, '#22e1ff'], [0.22, c]].forEach(([x, col]) => { const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), new THREE.MeshBasicMaterial({ color: col })); b.position.set(x, 0.08, 0.17); pad.add(b); });
    // Piste de course autour de l'îlot, avec un coureur
    const track = new THREE.Mesh(new THREE.TorusGeometry(n.r * 0.98, 0.025, 6, 96), new THREE.MeshBasicMaterial({ color: c })); track.rotation.x = Math.PI / 2; track.position.y = 0.3; n.inner.add(track);
    const runner = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' })); n.inner.add(runner);
    // Un petit livre ouvert (manga) qui flotte
    const book = new THREE.Group(); n.inner.add(book);
    [-1, 1].forEach(s => { const pg = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.56), new THREE.MeshBasicMaterial({ color: '#f1f3ff', side: THREE.DoubleSide })); pg.position.x = s * 0.2; pg.rotation.y = s * 0.35; book.add(pg); });
    let kickAt = -10;
    n.pokes.push({ obj: ball, what: 'ball', fn: () => { kickAt = performance.now() / 1000; } });
    n.update = (t) => {
      const k = performance.now() / 1000 - kickAt, kicked = k < 1.8;
      ball.position.set(0.15, 0.75 + (kicked ? Math.sin(k / 1.8 * Math.PI) * 5.5 : Math.abs(Math.sin(t * 2.2)) * 1.3), 0.2);
      ball.rotation.set(t * 2 + (kicked ? k * 14 : 0), t * 1.4, 0);
      db.position.set(-0.95, 2.2 + Math.sin(t * 1.1) * 0.12, -0.6); db.rotation.set(0.3, t * 0.7, Math.sin(t) * 0.2);
      pad.position.set(1.0, 2.0 + Math.cos(t * 1.3) * 0.12, -0.5); pad.rotation.set(0.5 + Math.sin(t) * 0.2, -t * 0.6, 0);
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
