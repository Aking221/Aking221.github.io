// Globe 3D du hero : une sphère de points (le réseau), des nœuds plus brillants
// (les datacenters), des arcs entre eux et des paquets qui y circulent.
// Si WebGL manque, on ne fait rien : main.js garde l'animation 2D.
import * as THREE from './vendor/three.module.min.js';

const canvas = document.getElementById('globe');
const hero = canvas && canvas.parentElement;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function hasWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch (e) { return false; }
}

if (canvas && hasWebGL()) {
  document.documentElement.classList.add('webgl');
  start();
}

function cssColor(name) {
  return new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
}

function start() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
  camera.position.set(0, 0, 9);

  const world = new THREE.Group();
  scene.add(world);
  const globe = new THREE.Group();
  world.add(globe);
  globe.rotation.x = 0.35;

  const R = 2.6;

  // Points de la sphère (spirale de Fibonacci : répartition régulière).
  const N = 2600;
  const pos = new Float32Array(N * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < N; i++) {
    const y = 1 - (i / (N - 1)) * 2;
    const r = Math.sqrt(1 - y * y);
    const t = golden * i;
    pos[i * 3] = Math.cos(t) * r * R;
    pos[i * 3 + 1] = y * R;
    pos[i * 3 + 2] = Math.sin(t) * r * R;
  }
  const dotsGeo = new THREE.BufferGeometry();
  dotsGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dotsMat = new THREE.PointsMaterial({ size: 0.022, transparent: true, opacity: 0.55, depthWrite: false });
  globe.add(new THREE.Points(dotsGeo, dotsMat));

  // Halo : une sphère légèrement plus grande, vue de l'intérieur, additive.
  const haloMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color() }, uStrength: { value: 0.35 } },
    vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uStrength; varying vec3 vN; void main(){ float f = 1.0 - abs(dot(vN, vec3(0.0,0.0,1.0))); float i = pow(clamp(f, 0.0, 1.0), 5.0) * uStrength; gl_FragColor = vec4(uColor * i, i); }'
  });
  world.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.12, 64, 64), haloMat));

  // Nœuds : des points plus gros, au hasard sur la sphère.
  const HUBS = 46;
  const hubs = [];
  const hubPos = new Float32Array(HUBS * 3);
  for (let i = 0; i < HUBS; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const v = new THREE.Vector3(s * Math.cos(th), u, s * Math.sin(th)).multiplyScalar(R * 1.005);
    hubs.push(v);
    hubPos.set([v.x, v.y, v.z], i * 3);
  }
  const hubGeo = new THREE.BufferGeometry();
  hubGeo.setAttribute('position', new THREE.BufferAttribute(hubPos, 3));
  const hubMat = new THREE.PointsMaterial({ size: 0.09, transparent: true, opacity: 0.95, depthWrite: false, blending: THREE.AdditiveBlending });
  globe.add(new THREE.Points(hubGeo, hubMat));

  // Arcs entre nœuds proches, soulevés au-dessus de la surface.
  const arcs = [];
  const arcMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
  for (let i = 0; i < HUBS; i++) {
    const near = hubs
      .map((h, j) => ({ j, d: h.distanceTo(hubs[i]) }))
      .filter(o => o.j !== i && o.d < R * 1.3)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    for (const { j, d } of near) {
      if (j < i) continue;
      const a = hubs[i], b = hubs[j];
      const mid = a.clone().add(b).multiplyScalar(0.5).normalize().multiplyScalar(R + d * 0.38);
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const geo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(48));
      globe.add(new THREE.Line(geo, arcMat));
      arcs.push(curve);
    }
  }

  // Paquets : des points qui voyagent sur les arcs.
  const P = Math.min(60, arcs.length);
  const packets = [];
  const pPos = new Float32Array(P * 3);
  for (let i = 0; i < P; i++) packets.push({ arc: Math.floor(Math.random() * arcs.length), t: Math.random(), speed: 0.003 + Math.random() * 0.006 });
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.11, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending });
  globe.add(new THREE.Points(pGeo, pMat));

  // Anneau orbital, pour la profondeur.
  const ringGeo = new THREE.RingGeometry(R * 1.42, R * 1.425, 160);
  const ringMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2.3;
  ring.rotation.y = 0.3;
  world.add(ring);

  function applyTheme() {
    const dark = document.documentElement.dataset.theme !== 'light';
    const accent = cssColor('--accent'), accent2 = cssColor('--accent-2'), muted = cssColor('--muted');
    dotsMat.color = muted; dotsMat.opacity = dark ? 0.5 : 0.55;
    hubMat.color = accent; arcMat.color = accent2; arcMat.opacity = dark ? 0.35 : 0.5;
    pMat.color = accent; ringMat.color = accent2;
    haloMat.uniforms.uColor.value = accent; haloMat.uniforms.uStrength.value = dark ? 0.35 : 0.18;
    haloMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    hubMat.blending = arcMat.blending = pMat.blending = dark ? THREE.AdditiveBlending : THREE.NormalBlending;
    [hubMat, arcMat, pMat, haloMat].forEach(m => { m.needsUpdate = true; });
  }
  applyTheme();
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  // Taille et cadrage : globe à droite sur grand écran, centré en haut sur mobile.
  function resize() {
    const w = hero.clientWidth, h = hero.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (w > 1000) { world.position.set(2.6, 0.2, 0); world.scale.setScalar(1.05); }
    else { world.position.set(1.4, 1.9, -2); world.scale.setScalar(0.8); }
  }
  resize();
  let rt;
  window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(resize, 120); });

  // La souris incline le monde ; le défilement l'éloigne.
  const target = { x: 0, y: 0 };
  window.addEventListener('pointermove', e => {
    target.x = (e.clientY / innerHeight - 0.5) * 0.35;
    target.y = (e.clientX / innerWidth - 0.5) * 0.5;
  }, { passive: true });

  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) loop(); }).observe(hero);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loop(); });

  let running = false;
  const tmp = new THREE.Vector3();
  function frame() {
    globe.rotation.y += reduce ? 0 : 0.0016;
    world.rotation.x += (target.x - world.rotation.x) * 0.04;
    world.rotation.y += (target.y - world.rotation.y) * 0.04;
    const sc = Math.min(window.scrollY / innerHeight, 1);
    world.position.z = -sc * 2.5;
    canvas.style.opacity = String(1 - sc * 0.9);
    if (!reduce) {
      for (let i = 0; i < packets.length; i++) {
        const p = packets[i];
        p.t += p.speed;
        if (p.t > 1) { p.t = 0; p.arc = Math.floor(Math.random() * arcs.length); }
        arcs[p.arc].getPoint(p.t, tmp);
        pPos[i * 3] = tmp.x; pPos[i * 3 + 1] = tmp.y; pPos[i * 3 + 2] = tmp.z;
      }
      pGeo.attributes.position.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }
  function loop() {
    if (running) return;
    running = true;
    const tick = () => {
      if (!visible || document.hidden) { running = false; return; }
      frame();
      if (reduce) { running = false; return; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  loop();
}
