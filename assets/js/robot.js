// ════════════════════════════════════════════════════════════
//  3D ROBOT MASCOT  (Three.js, built from primitives, no model files)
//  Floats, blinks, follows the cursor, jumps when clicked.
//  Falls back to a flat SVG if WebGL or Three.js is unavailable.
// ════════════════════════════════════════════════════════════
(function () {
  const cv = document.getElementById('robotCanvas'); if (!cv) return;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FALLBACK = '<svg viewBox="0 0 200 240" width="100%" height="100%" aria-hidden="true"><ellipse cx="100" cy="228" rx="52" ry="7" fill="rgba(0,0,0,.35)"/><path d="M62 130c0-18 16-30 38-30s38 12 38 30c0 36-14 78-38 84-24-6-38-48-38-84z" fill="#f2f4fa"/><ellipse cx="52" cy="150" rx="11" ry="30" fill="#5b7cfa" transform="rotate(14 52 150)"/><ellipse cx="148" cy="150" rx="11" ry="30" fill="#5b7cfa" transform="rotate(-14 148 150)"/><rect x="46" y="50" width="108" height="76" rx="30" fill="#f2f4fa"/><rect x="58" y="62" width="84" height="52" rx="22" fill="#0b0b10"/><path d="M76 92q8-14 16 0M108 92q8-14 16 0" stroke="#bcd3ff" stroke-width="5" fill="none" stroke-linecap="round"/><rect x="36" y="76" width="12" height="26" rx="6" fill="#5b7cfa"/><rect x="152" y="76" width="12" height="26" rx="6" fill="#5b7cfa"/><path d="M100 50V30" stroke="#8d8d97" stroke-width="3"/><circle cx="100" cy="26" r="6" fill="#7b96ff"/></svg>';
  function fallback() { const d = document.createElement('div'); d.className = 'robot-fallback'; d.innerHTML = FALLBACK; cv.replaceWith(d); window.robot = { jump() {}, setTheme() {} }; }
  if (typeof THREE === 'undefined') return fallback();
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true }); } catch (e) { return fallback(); }
  renderer.setClearColor(0x000000, 0);
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, .1, 60); cam.position.set(0, .3, 10.6); cam.lookAt(0, .0, 0);

  // ── lights: soft key, blue rim, cool fill ──
  const hemi = new THREE.HemisphereLight(0xdfe6ff, 0x1a1a26, .85); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(3.5, 5, 7); scene.add(key);
  const rim = new THREE.PointLight(0x5b7cfa, 4.5, 30); rim.position.set(-5, 1.5, -2.5); scene.add(rim);
  const fill = new THREE.PointLight(0x8aa4ff, 1.4, 30); fill.position.set(4.5, -2, 4); scene.add(fill);

  // ── materials ──
  const shell = new THREE.MeshPhysicalMaterial({ color: 0xf3f5fb, roughness: .3, metalness: .04, clearcoat: 1, clearcoatRoughness: .12 });
  const blue  = new THREE.MeshPhysicalMaterial({ color: 0x4f73f5, roughness: .38, metalness: .18, clearcoat: .9, clearcoatRoughness: .2 });
  const navy  = new THREE.MeshPhysicalMaterial({ color: 0x2c3f95, roughness: .45, metalness: .25 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0x06070b, roughness: .08, metalness: .65, clearcoat: 1, clearcoatRoughness: .04 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xcfe0ff });
  const tipMat = new THREE.MeshBasicMaterial({ color: 0x7b96ff });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0x9aa3bd });

  // squircle: pushes a sphere toward a box so the head reads as a soft rounded rectangle
  function squircle(rx, ry, rz, e) {
    const g = new THREE.SphereGeometry(1, 64, 48), p = g.attributes.position, k = 2 / e;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      p.setXYZ(i, Math.sign(x) * Math.pow(Math.abs(x), k) * rx, Math.sign(y) * Math.pow(Math.abs(y), k) * ry, Math.sign(z) * Math.pow(Math.abs(z), k) * rz);
    }
    g.computeVertexNormals(); return g;
  }
  const R = new THREE.Group(); scene.add(R);

  // body: egg that tapers toward the bottom
  const bg = new THREE.SphereGeometry(1, 64, 48), bp = bg.attributes.position;
  for (let i = 0; i < bp.count; i++) { const y = bp.getY(i), s = y < 0 ? 1 + y * .36 : 1; bp.setX(i, bp.getX(i) * s); bp.setZ(i, bp.getZ(i) * s); }
  bg.computeVertexNormals();
  const body = new THREE.Mesh(bg, shell); body.scale.set(.98, 1.3, .92); body.position.y = -1.15; R.add(body);
  for (let i = -1; i <= 1; i++) { const d = new THREE.Mesh(new THREE.CircleGeometry(.075, 20), dotMat); d.position.set(i * .26, -.78, .62); R.add(d); }
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(.34, .07), dotMat); bar.position.set(0, -1.12, .64); R.add(bar);

  // fins (little wings) that flap
  const fins = [-1, 1].map(s => {
    const g = new THREE.Group(); g.position.set(s * .86, -.4, -.02);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), blue); m.scale.set(.2, .72, .38); m.position.set(s * .1, -.62, 0); g.add(m);
    g.userData.s = s; R.add(g); return g;
  });

  // head group: shell + visor + eyes + ears + antenna
  const head = new THREE.Group(); head.position.y = .98; R.add(head);
  head.add(new THREE.Mesh(squircle(1.3, .98, 1.02, 3.4), shell));
  const visor = new THREE.Mesh(squircle(1.02, .64, .36, 3.0), glass); visor.position.set(0, .02, .82); head.add(visor);
  const eyes = new THREE.Group(); eyes.position.set(0, .04, 1.19); head.add(eyes);
  const eyeL = new THREE.Mesh(new THREE.TorusGeometry(.17, .048, 14, 32, Math.PI), eyeMat), eyeR = eyeL.clone();
  eyeL.position.set(-.42, -.06, 0); eyeR.position.set(.42, -.06, 0); eyes.add(eyeL, eyeR);
  [-1, 1].forEach(s => {
    const ear = new THREE.Mesh(new THREE.CylinderGeometry(.33, .33, .24, 36), blue); ear.rotation.z = Math.PI / 2; ear.position.set(s * 1.33, .02, 0); head.add(ear);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .27, 28), navy); cap.rotation.z = Math.PI / 2; cap.position.set(s * 1.33, .02, 0); head.add(cap);
  });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, .5, 12), navy); stem.position.y = 1.22; head.add(stem);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(.11, 20, 16), tipMat); tip.position.y = 1.52; head.add(tip);

  // ── interaction + animation ──
  let mx = 0, my = 0, tx = 0, ty = 0, jump = 0, lastT = 0, nextBlink = 2, blinkStart = -9, w0 = 0, h0 = 0;
  addEventListener('pointermove', e => { mx = (e.clientX / innerWidth - .5) * 2; my = (e.clientY / innerHeight - .5) * 2; }, { passive: true });
  function doJump() { if (jump <= 0) jump = 1; }
  cv.addEventListener('click', doJump); cv.style.cursor = 'pointer';
  function setRobotTheme(theme) {
    const light = theme === 'light';
    hemi.intensity = light ? 0.95 : 0.85;
    hemi.groundColor.setHex(light ? 0x94a3b8 : 0x1a1a26);
    key.intensity = light ? 1.9 : 2.3;
    rim.intensity = light ? 3.4 : 4.5;
    shell.color.setHex(light ? 0xe7ecf7 : 0xf3f5fb);
    dotMat.color.setHex(light ? 0x64748b : 0x9aa3bd);
  }
  setRobotTheme(currentTheme);
  window.robot = { jump: doJump, setTheme: setRobotTheme };

  function fit() {
    const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h || (w === w0 && h === h0)) return;
    w0 = w; h0 = h; renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.setSize(w, h, false);
    cam.aspect = w / h; cam.updateProjectionMatrix();
    // frame the whole robot (antenna to tip, plus headroom for the jump) at any canvas size
    const tn = Math.tan(cam.fov * Math.PI / 360), dist = Math.max(2.58 / tn, 1.78 / (tn * cam.aspect)) + 0.9;
    cam.position.set(0, .14, dist); cam.lookAt(0, .14, 0);
  }
  const A = reduce ? 0 : 1;
  function loop(now) {
    requestAnimationFrame(loop);
    if (!cv.offsetParent) return;                         // hidden (chat mode or another page): skip the work
    fit();
    const t = now / 1000, dt = Math.min(.05, t - lastT); lastT = t;
    tx += (mx - tx) * .06; ty += (my - ty) * .06;
    let jy = 0, spin = 0;
    if (jump > 0) { jump = Math.max(0, jump - dt * 1.5); const p = 1 - jump, e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; jy = Math.sin(p * Math.PI) * .7; spin = e * Math.PI * 2; }
    R.position.y = Math.sin(t * 1.4) * .14 * A + jy;
    R.rotation.y = tx * .32 * A + Math.sin(t * .6) * .05 * A + spin;
    head.rotation.y = tx * .42 * A; head.rotation.x = ty * .22 * A;
    eyes.position.x = tx * .1 * A; eyes.position.y = .04 - ty * .05 * A;
    fins.forEach(g => { g.rotation.z = g.userData.s * (-.32 - Math.sin(t * 2.6 + (g.userData.s > 0 ? 0 : 1.2)) * .1 * A - (jump > 0 ? .5 : 0)); });
    tip.scale.setScalar(1 + .22 * Math.sin(t * 4) * A); tipMat.color.setHex(Math.sin(t * 4) > 0 ? 0x9bb0ff : 0x6b88ff);
    if (t > nextBlink) { blinkStart = t; nextBlink = t + 2.4 + Math.random() * 3; }
    const b = Math.max(0, 1 - Math.abs((t - blinkStart) - .09) / .09);
    eyes.scale.y = 1 - .9 * b * A;
    renderer.render(scene, cam);
  }
  requestAnimationFrame(loop);
})();

