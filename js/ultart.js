// ============================================================
// VITRALIS - ultart: how four ultimates look, remade in BUILD 78 (the plainest four by
// tools/ultshow.js: what they showed, frame by frame, against the other seventeen)
//   shard    파편 강림: a crystal falls in a shaft of frost light onto a frost circle; spikes burst
//            out of the ground round it, shards wheel about it, prism light sweeps the field and frost
//            grows on the screen; at the end it shivers, blazes and shatters in rings of colour
//   ranger   천공의 맹금: a great eagle of jade feathers, contrails off its wingtips and its shadow on
//            the ground; three claw scars down each run, feathers shed; it marks its prey, climbs out
//            of sight and stoops (the screen rushes in) into a burst of feathers and crossed scars
//   cleric   천사 강림: the sky opens on the cleric (a pillar of light, a sacred circle on the ground,
//            gold rays down the screen); a six-winged angel with a sunburst behind it hovers there,
//            and its judgements come down as columns of light on seals
//   puppet   꼭두각시 군무: the house lights go down and velvet curtains part; a giant control cross
//            hangs in the sky and its strings work the puppets in spotlights to a music box; the
//            curtain call hurls them all and throws up confetti
// What they do stays where it was (classes.js, classes4.js); only the crystal and the eagle, whose
// own clocks deal their blows, are copied here whole, blows unchanged. Every machine draws all of it.
// ============================================================
(() => {
  const G = window.G, U = G.U, C = G.Combat, CL = G.Classes, K = CL.kit, R = G.Render;
  const { hy, mine, near, later, mat, geo, std, glowM, addM, face, SUM, V, R1, TAU, ownerOf, stun, outward, markEnemy, ownMat, scene } = K;

  // ================= the painter's things =================
  // pictures drawn once on a canvas and kept for good
  const TX = {};
  function tex(key, w, h, draw, aniso) {
    if (TX[key]) return TX[key];
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    if (aniso) t.anisotropy = R.renderer.capabilities.getMaxAnisotropy();
    return (TX[key] = t);
  }
  const rng = (seed) => {
    let a = seed >>> 0;
    return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  };
  // a soft round glow
  const SOFT = () => tex('uaSoft', 128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  });
  // a column of light round a cylinder: bright at its foot (the picture's bottom), gone at its top;
  // streaked down its length, or smooth (a stage light)
  const column = (key, streaks) => tex(key, 64, 256, (x, w, h) => {
    const im = x.createImageData(w, h), d = im.data;
    for (let j = 0; j < h; j++) {
      const v = 1 - j / (h - 1);
      for (let i = 0; i < w; i++) {
        const u = (i + 0.5) / w, o = (j * w + i) * 4;
        const a = Math.pow(1 - v, streaks ? 1.5 : 1.15) * (streaks ? 0.45 + 0.55 * Math.pow(Math.sin(u * TAU * 3 + v * 3), 2) : 1);
        d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.round(Math.min(1, a) * 255);
      }
    }
    x.putImageData(im, 0, 0);
  });
  const SHAFT = () => column('uaShaft', true);
  const BEAM = () => column('uaBeam', false);
  // a four-pointed glint
  const STAR = () => tex('uaStar', 128, 128, (x) => {
    const g = x.createRadialGradient(64, 64, 0, 64, 64, 28);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    for (const [w, h] of [[62, 2.5], [2.5, 62]]) {
      const l = w > h ? x.createLinearGradient(2, 64, 126, 64) : x.createLinearGradient(64, 2, 64, 126);
      l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = l; x.fillRect(64 - w, 64 - h, w * 2, h * 2);
    }
  });
  // a feather, its tip at the top of the picture: colours from its base to its tip, and along its edge
  const FEATHER = (key, cols, edge) => tex(key, 64, 256, (x, w, h) => {
    const vane = () => {
      x.beginPath();
      x.moveTo(w / 2, h - 2);
      x.bezierCurveTo(w * 0.02, h * 0.74, w * 0.05, h * 0.2, w / 2, 3);
      x.bezierCurveTo(w * 0.95, h * 0.2, w * 0.98, h * 0.74, w / 2, h - 2);
      x.closePath();
    };
    const g = x.createLinearGradient(0, h, 0, 0);
    g.addColorStop(0, cols[0]); g.addColorStop(0.55, cols[1]); g.addColorStop(1, cols[2]);
    vane(); x.fillStyle = g; x.fill();
    x.save(); vane(); x.clip();
    // barbs slanting up off the quill, a few splits in the vane, and the edge
    x.strokeStyle = 'rgba(255,255,255,0.22)'; x.lineWidth = 1;
    for (let y = h - 10; y > 8; y -= 5) { x.beginPath(); x.moveTo(w / 2, y); x.lineTo(2, y - 16); x.moveTo(w / 2, y); x.lineTo(w - 2, y - 16); x.stroke(); }
    x.strokeStyle = 'rgba(0,0,0,0.28)'; x.lineWidth = 2;
    for (const [y, sd] of [[h * 0.42, -1], [h * 0.63, 1], [h * 0.3, 1]]) { x.beginPath(); x.moveTo(w / 2, y); x.lineTo(w / 2 + sd * w * 0.48, y - 22); x.stroke(); }
    x.strokeStyle = edge; x.lineWidth = 6; vane(); x.stroke();
    x.restore();
    const q = x.createLinearGradient(0, h, 0, 0);
    q.addColorStop(0, 'rgba(255,255,255,0.95)'); q.addColorStop(1, 'rgba(255,255,255,0.15)');
    x.strokeStyle = q; x.lineWidth = 3;
    x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 10); x.stroke();
  });
  // a unit feather lying flat, its base at the origin and its tip toward -z (scaled W, 1, L), and the
  // same standing, its tip up (scaled W, L, 1)
  const featherFlat = () => geo('uaFeatherFlat', () => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2));
  const featherUp = () => geo('uaFeatherUp', () => new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0));
  const flatQuad = () => geo('uaFlatQuad', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const quad = () => geo('uaQuad', () => new THREE.PlaneGeometry(1, 1));

  // an additive glow of a summon's own (its opacity is its own), thrown away with it
  const glow = (s, map, color, k, op = 1) => ownMat(s, new THREE.MeshBasicMaterial({ map, color: U.hdr(color, k), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  // turned to the eye (its parent must not be turned: every summon here keeps its root at the origin)
  const bill = (m) => m.quaternion.copy(R.camera.quaternion);
  function drop(s) {
    if (s.mats) for (const m of s.mats) m.dispose();
    if (s.geos) for (const g of s.geos) g.dispose();
    s.mats = null; s.geos = null;
    if (s.mesh) scene().remove(s.mesh);
  }

  // a patch w m across round (x, z) lying on the ground, hills and all (as the blood moon's in
  // classes3.js), with a picture on it turned by uRot and drawn uScale of the patch across; drawn uPull m
  // nearer the eye so the feet standing on it don't cut it
  const PATCH_VERT = `uniform float uPull; varying vec2 vUv;
    void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz *= 1.0 - uPull / max(length(mv.xyz), 1.0); gl_Position = projectionMatrix * mv; }`;
  const PATCH_FRAG = `uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity, uRot, uScale; varying vec2 vUv;
    void main() {
      vec2 p = (vUv - 0.5) / max(uScale, 0.001), q = vec2(cos(uRot) * p.x - sin(uRot) * p.y, sin(uRot) * p.x + cos(uRot) * p.y) + 0.5;
      if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) discard;
      vec4 t = texture2D(uMap, q);
      gl_FragColor = vec4(uColor * t.rgb, t.a * uOpacity);
    }`;
  function patch(s, parent, map, color, k, x, z, w, n = 24) {
    const g = new THREE.PlaneGeometry(w, w, n, n).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, G.World.topAt(x + p.getX(i), z + p.getZ(i)) + 0.07);
    g.computeBoundingSphere();
    (s.geos || (s.geos = [])).push(g);
    const m = ownMat(s, new THREE.ShaderMaterial({ uniforms: { uMap: { value: map }, uColor: { value: U.hdr(color, k) }, uOpacity: { value: 0 }, uRot: { value: 0 }, uScale: { value: 1 }, uPull: { value: 0.25 } },
      vertexShader: PATCH_VERT, fragmentShader: PATCH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
    const me = new THREE.Mesh(g, m);
    me.position.set(x, 0, z); me.renderOrder = 1;
    parent.add(me);
    return me;
  }
  // a strip len m long and w wide from (x0, z0) along ang, lying on the ground (its picture runs along v)
  function groundStrip(s, x0, z0, ang, len, w, n) {
    const g = new THREE.PlaneGeometry(1, 1, 1, n), p = g.attributes.position, ca = Math.cos(ang), sa = Math.sin(ang);
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * w, v = (p.getY(i) + 0.5) * len, x = x0 + ca * v - sa * u, z = z0 + sa * v + ca * u;
      p.setXYZ(i, x, G.World.topAt(x, z) + 0.09, z);
    }
    g.computeBoundingSphere();
    (s.geos || (s.geos = [])).push(g);
    return g;
  }

  // ================= shard mage: 파편 강림 =================
  // fall: s from the sky; r: the blow; rest: the crystal's middle over the ground; crack: how long it
  // shivers before it breaks; orbit: shards wheeling round it; beams: the prism lights
  const CY = { fall: 0.55, sky: 42, rest: 3.3, crack: 0.4, orbit: 9, orbitR: 3.2, beams: 3, beamL: 12 };
  const FROST = 0xbfe4ff, ICE = 0x8fc8ff;
  // the circle it comes down on: rings and ticks, runes, a hexagram and a six-armed snowflake
  const FROST_SIGIL = () => tex('uaFrostSigil', 512, 512, (x) => {
    const R0 = 250, rnd = rng(7);
    x.translate(256, 256);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
    const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
    ring(R0 - 4, 6); ring(R0 - 16, 2, 0.8);
    x.globalAlpha = 0.9; x.lineWidth = 2;
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU, r1 = R0 - 16, r2 = i % 6 === 0 ? R0 - 42 : R0 - 26;
      x.beginPath(); x.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); x.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); x.stroke();
    }
    ring(R0 * 0.78, 3, 0.85);
    x.lineWidth = 2.2;
    for (let i = 0; i < 36; i++) {
      x.save(); x.rotate((i / 36) * TAU); x.translate(0, -R0 * 0.86);
      x.globalAlpha = 0.75; x.beginPath();
      for (let k = 0; k < 3; k++) { const ax = (rnd() - 0.5) * 14, ay = (rnd() - 0.5) * 12; x.moveTo(ax, ay); x.lineTo(ax + (rnd() - 0.5) * 12, ay + (rnd() - 0.5) * 12); }
      x.stroke(); x.restore();
    }
    x.globalAlpha = 0.9; x.lineWidth = 3;
    for (const o of [0, Math.PI / 3]) {
      x.beginPath();
      for (let k = 0; k <= 3; k++) { const a = o - Math.PI / 2 + (k / 3) * TAU; x.lineTo(Math.cos(a) * R0 * 0.76, Math.sin(a) * R0 * 0.76); }
      x.stroke();
    }
    ring(R0 * 0.38, 3, 0.9);
    x.globalAlpha = 1;
    for (let i = 0; i < 6; i++) {
      x.save(); x.rotate((i / 6) * TAU);
      x.lineWidth = 4; x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -R0 * 0.66); x.stroke();
      x.lineWidth = 3;
      for (const [p, l] of [[0.22, 0.12], [0.38, 0.15], [0.53, 0.1]]) {
        x.beginPath(); x.moveTo(0, -R0 * p); x.lineTo(R0 * l, -R0 * (p + l)); x.moveTo(0, -R0 * p); x.lineTo(-R0 * l, -R0 * (p + l)); x.stroke();
      }
      x.beginPath(); x.moveTo(0, -R0 * 0.66 - 12); x.lineTo(9, -R0 * 0.66); x.lineTo(0, -R0 * 0.66 + 12); x.lineTo(-9, -R0 * 0.66); x.closePath(); x.fill();
      x.restore();
    }
    x.beginPath(); x.arc(0, 0, 10, 0, TAU); x.fill();
  }, true);
  // where it struck: rime, and cracks running out, splitting
  const FROST_CRACK = () => tex('uaFrostCrack', 512, 512, (x) => {
    const rnd = rng(11);
    x.translate(256, 256);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 250);
    g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(0.5, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 250, 0, TAU); x.fill();
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round'; x.lineJoin = 'round';
    const crack = (px, py, a, len, w, depth) => {
      x.lineWidth = w; x.globalAlpha = 0.95;
      x.beginPath(); x.moveTo(px, py);
      for (let k = 1; k <= 6; k++) {
        a += (rnd() - 0.5) * 0.6; px += (Math.cos(a) * len) / 6; py += (Math.sin(a) * len) / 6;
        x.lineTo(px, py);
        if (depth > 0 && rnd() < 0.3) {
          x.stroke();
          crack(px, py, a + (rnd() < 0.5 ? -1 : 1) * (0.4 + rnd() * 0.5), len * 0.45, w * 0.6, depth - 1);
          x.lineWidth = w; x.globalAlpha = 0.95; x.beginPath(); x.moveTo(px, py);
        }
      }
      x.stroke();
    };
    for (let i = 0; i < 15; i++) crack(0, 0, (i / 15) * TAU + rnd() * 0.3, 150 + rnd() * 95, 3.2, 2);
    for (let i = 0; i < 70; i++) { const a = rnd() * TAU, r = rnd() * 230; x.globalAlpha = 0.5 + rnd() * 0.5; x.fillRect(Math.cos(a) * r, Math.sin(a) * r, 2.5, 2.5); }
  }, true);
  // prism light: the spectrum across it, fading toward its far end, soft at its sides
  const PRISM = () => tex('uaPrism', 256, 64, (x, w, h) => {
    const im = x.createImageData(w, h), d = im.data, ss = (a, b, q) => { const k = Math.min(1, Math.max(0, (q - a) / (b - a))); return k * k * (3 - 2 * k); };
    const spec = [[255, 60, 140], [255, 150, 40], [255, 235, 70], [70, 255, 120], [40, 190, 255], [120, 90, 255]];
    for (let j = 0; j < h; j++) {
      const v = (j + 0.5) / h, across = ss(0, 0.2, v) * ss(1, 0.8, v);
      const ci = Math.min(spec.length - 1.001, v * (spec.length - 1)), c0 = spec[Math.floor(ci)], c1 = spec[Math.floor(ci) + 1], f = ci - Math.floor(ci);
      for (let i = 0; i < w; i++) {
        const u = i / (w - 1), along = Math.min(1, u / 0.06) * Math.pow(1 - u, 1.3), o = (j * w + i) * 4;
        d[o] = c0[0] + (c1[0] - c0[0]) * f; d[o + 1] = c0[1] + (c1[1] - c0[1]) * f; d[o + 2] = c0[2] + (c1[2] - c0[2]) * f;
        d[o + 3] = Math.round(255 * across * along);
      }
    }
    x.putImageData(im, 0, 0);
  });
  const glassM = () => mat('uaGlass', () => {
    const m = new THREE.MeshStandardMaterial({ color: 0xb4d6ff, emissive: 0x3d6dff, emissiveIntensity: 0.95, roughness: 0.1, metalness: 0.3, flatShading: true });
    U.addRim(m, 0xe8f6ff, 0.6, 2.6);
    return m;
  });
  function crystalModel(s) {
    const g = new THREE.Group(), glass = glassM();
    s.body = addM(g, geo('uaCyBody', () => new THREE.OctahedronGeometry(1, 0).scale(1.55, 4.2, 1.55)), glass, 0, 0, 0, false);
    s.coreM = ownMat(s, new THREE.MeshBasicMaterial({ color: U.hdr(0xd8f0ff, 3.2), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
    s.core = addM(s.body, geo('uaCyCore', () => new THREE.OctahedronGeometry(0.62, 0).scale(1, 3.6, 1)), s.coreM, 0, 0, 0, false);
    // smaller crystals grown round its foot, leaning out
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.3;
      const m = addM(g, geo('uaCyKid', () => new THREE.OctahedronGeometry(0.62, 0).scale(0.9, 2.6, 0.9)), glass, Math.cos(a) * 1.25, -2.2 + (i % 2) * 0.4, Math.sin(a) * 1.25, false);
      m.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    }
    return g;
  }
  SUM.crystal = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), rnd = rng(+String(s.id).replace(/\D/g, '') || 3);
      s.y = hy(s.x, s.z); s.rest = s.y + CY.rest;
      s.k = mine(s.owner) ? 1 : 0.5 * near(s.x, s.z);
      s.fall = CY.fall; s.hit = false; s.cd = 0.5; s.boomed = false; s.cracked = false; s.pulse = 0;
      s.cg = crystalModel(s);
      s.cg.position.set(s.x, s.y + CY.sky, s.z);
      g.add(s.cg);
      // its tail of light as it comes down
      s.tailM = glow(s, SHAFT(), ICE, 2.4, 0.85);
      s.tail = new THREE.Mesh(geo('uaCyTail', () => new THREE.CylinderGeometry(0.3, 2.1, 20, 20, 1, true).translate(0, 10, 0)), s.tailM);
      s.tail.position.y = 3.6; s.cg.add(s.tail);
      // the shaft of frost light it comes down in, the circle it comes down on, the rime it leaves
      s.pillarM = glow(s, SHAFT(), FROST, 1.6, 0);
      s.pillar = new THREE.Mesh(geo('uaCyPillar', () => new THREE.CylinderGeometry(2.6, 2.6, 46, 28, 1, true).translate(0, 23, 0)), s.pillarM);
      s.pillar.position.set(s.x, s.y, s.z); g.add(s.pillar);
      s.sigil = patch(s, g, FROST_SIGIL(), FROST, 1.5, s.x, s.z, 16, 32);
      s.frost = patch(s, g, FROST_CRACK(), 0xd8f0ff, 1.25, s.x, s.z, 18, 32);
      // the spikes that burst up round it, in two rings going out
      const glass = glassM();
      s.spikes = [];
      for (let i = 0; i < 16; i++) {
        const outer = i >= 7, n = outer ? 9 : 7, k = outer ? i - 7 : i, a = (k / n) * TAU + (outer ? 0.35 : 0) + (rnd() - 0.5) * 0.3, r = outer ? 5.4 : 3.2;
        const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r, y = hy(x, z);
        const m = addM(g, geo('uaSpike', () => new THREE.OctahedronGeometry(0.55, 0).scale(0.7, 3, 0.7).translate(0, 0.9, 0)), glass, x, y, z, false);
        const tl = 0.35 + rnd() * 0.2;
        m.rotation.set(Math.sin(a) * tl, 0, -Math.cos(a) * tl);
        m.scale.setScalar(0.001); m.visible = false;
        s.spikes.push({ m, x, y, z, at: CY.fall + r / 28, sz: (outer ? 1.2 : 0.9) * (0.85 + rnd() * 0.3), up: false });
      }
      // the shards wheeling round it
      s.bits = [];
      for (let i = 0; i < CY.orbit; i++) {
        const m = addM(g, geo('uaBit', () => new THREE.OctahedronGeometry(0.34, 0).scale(0.75, 1.9, 0.75)), glass, s.x, s.rest, s.z, false);
        m.scale.setScalar(0.001);
        s.bits.push({ m, gone: 0, back: 1 });
      }
      // the prism lights: a flat sheet and a standing one along each, so they read from any side
      s.beams = [];
      for (let i = 0; i < CY.beams; i++) {
        const b = new THREE.Group(), m = glow(s, PRISM(), 0xffffff, 1.5, 0);
        const flat = new THREE.Mesh(geo('uaBeamFlat', () => new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0).rotateX(-Math.PI / 2)), m);
        const up = new THREE.Mesh(geo('uaBeamUp', () => new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0)), m);
        flat.scale.set(CY.beamL, 1, 2.2); up.scale.set(CY.beamL, 2.2, 1);
        flat.renderOrder = up.renderOrder = 6;
        b.add(flat, up); b.userData.m = m;
        g.add(b);
        s.beams.push(b);
      }
      scene().add(g);
      s.tele = G.FX.telegraph({ shape: 'circle', x: s.x, z: s.z, r: 6.5, dur: s.fall, color: 0x9fd0ff, k: 1.6 });
      G.Audio.play('meteorFall');
      if (s.k > 0.3) G.Audio.play('crystalCall');
    },
    // it strikes: the blow (the host deals it: 130 within 6.5 m, 1.2 s frozen), the spikes start up
    land(s, o) {
      s.hit = true; s.hitT = s.t;
      s.tail.visible = false;
      for (const sp of s.spikes) sp.m.visible = true;
      const x = s.x, z = s.z, y = s.y;
      G.FX.explosion(x, y, z, 6.5, 0x8fc0ff, 0.6 * near(x, z));
      G.FX.ring(x, y + 0.3, z, 0.5, 9.5, 0.55, 0xd8ecff, 3);
      G.FX.ring(x, y + 0.6, z, 0.3, 6.5, 0.4, 0xffffff, 2.6);
      G.FX.gibs(x, y + 0.6, z, 0x9fc8ff, 20, 0.32, 12);
      G.FX.burst(x, y + 1, z, { count: 60, color: 0xcfe6ff, intensity: 3, spread: 'ring', speed: [8, 22], life: [0.3, 0.6], size: [0.55, 0.04], drag: 3, up: 3 });
      G.FX.burst(x, y + 2, z, { count: 40, color: 0xffffff, intensity: 3.2, spread: 'up', speed: [6, 16], life: [0.4, 0.8], size: [0.4, 0.03], drag: 1.5, grav: 5 });
      R.flash(x, y + 3, z, 0xbfe0ff, 70, 0.4, 20);
      G.Audio.play('explode', { big: true }); G.Audio.play('nova');
      if (s.k > 0.3) G.Audio.play('crystalLand');
      if (mine(s.owner)) { R.shake(0.6); R.screenFlash(0.16); G.Game.hitstop(0.06); }
      if (G.auth()) {
        const st = o.stats;
        C.forEachTarget(x, z, 6.5, (q) => {
          const [kx, kz] = outward(q, x, z);
          C.damage(q, 130 * st.dmgMult, { kx, kz, knock: 14, source: 'ult', by: o });
          stun(q, 1.2);
        });
      }
    },
    update(s, dt, tt, o, idle) {
      const t = s.t, k = s.k, end = s.dur - 0.4, x = s.x, z = s.z;
      s.pulse = Math.max(0, s.pulse - dt * 3);
      // the circle turns in from nothing as the crystal falls, and stays till it breaks
      const su = s.sigil.material.uniforms, out = t > end ? Math.max(0, 1 - (t - end) / 0.3) : 1;
      su.uRot.value = t * 0.35;
      su.uScale.value = Math.max(0.01, U.easeOutBack(Math.min(1, t / s.fall)) * 0.92);
      su.uOpacity.value = (s.hit ? 0.38 + 0.3 * s.pulse : 0.85 * Math.min(1, t / 0.15)) * out;
      if (!s.hit) {
        const q = Math.min(1, t / s.fall);
        s.cg.position.y = U.lerp(s.y + CY.sky, s.rest, q * q);
        s.pillarM.opacity = 0.75 * q;
        R.grade('uFrost', 0.3 * q * k);
        for (let i = 0; i < 4; i++) G.FX.trail(x + U.rand(-1, 1), s.cg.position.y + U.rand(0, 5), z + U.rand(-1, 1), 0xbfe4ff, 1.3, 0.4, 2.6);
        if (q >= 1) this.land(s, o);
        return;
      }
      const h0 = t - s.hitT, grown = Math.min(1, h0 / 0.6), shiver = t > end - CY.crack ? Math.min(1, (t - (end - CY.crack)) / CY.crack) : 0;
      // the cold on the screen: a blast as it strikes, held while it stands, a flare as it breaks
      R.grade('uFrost', (t < end ? 0.4 + 0.6 * Math.max(0, 1 - h0 / 0.7) + 0.4 * shiver : 0.95 * Math.max(0, 1 - (t - end) / 0.45)) * k);
      s.pillarM.opacity = 0.75 * Math.max(0, 1 - h0 / 0.5);
      const fu = s.frost.material.uniforms;
      fu.uOpacity.value = (0.45 + 0.4 * Math.max(0, 1 - h0 / 0.6)) * Math.min(1, h0 / 0.08) * (t > end ? Math.max(0, 1 - (t - end) / 0.4) : 1) * (0.85 + 0.15 * s.pulse);
      fu.uScale.value = Math.min(1, 0.35 + h0 * 4);
      // the spikes burst up out of the ground, the near ring first
      for (const sp of s.spikes) {
        const q = U.clamp((t - sp.at) / 0.16, 0, 1);
        let sc = q > 0 ? U.easeOutBack(q) * sp.sz : 0.001;
        if (t > end) sc *= Math.max(0.001, 1 - (t - end) / 0.25);
        sp.m.scale.setScalar(Math.max(0.001, sc));
        if (q > 0 && !sp.up) {
          sp.up = true;
          G.FX.burst(sp.x, sp.y + 0.4, sp.z, { count: 8, color: 0xd8f0ff, intensity: 2.6, speed: [3, 7], life: [0.2, 0.4], size: [0.4, 0.03], up: 3 });
          G.FX.smoke(sp.x, sp.y + 0.2, sp.z, 2, 0xc8d8ee, 1, 1.5);
        }
      }
      // the crystal: hanging over the ground, turning, its heart beating with each volley; it shivers
      // and blazes before it breaks
      const jx = shiver ? U.rand(-1, 1) * 0.14 * shiver : 0, jz = shiver ? U.rand(-1, 1) * 0.14 * shiver : 0;
      s.cg.position.set(x + jx, s.rest + Math.sin(tt * 2) * 0.12, z + jz);
      s.body.rotation.y += dt * 0.6;
      s.coreM.opacity = Math.min(1, 0.65 + 0.35 * s.pulse + 0.5 * shiver);
      s.core.scale.setScalar(1 + 0.25 * s.pulse + 0.35 * shiver);
      if (shiver > 0 && !s.cracked) { s.cracked = true; if (k > 0.3) G.Audio.play('crystalCrack'); }
      if (shiver > 0 && Math.random() < 0.6) G.FX.burst(x, s.rest + U.rand(-2, 3), z, { count: 3, color: 0xffffff, intensity: 3, speed: [2, 6], life: [0.1, 0.25], size: [0.35, 0.02] });
      // the shards wheeling round it (three fly off with each volley and grow back)
      for (let i = 0; i < s.bits.length; i++) {
        const b = s.bits[i], a = tt * 1.1 + (i / s.bits.length) * TAU, rr = CY.orbitR + Math.sin(tt * 2 + i) * 0.15;
        b.m.position.set(x + Math.cos(a) * rr, s.rest - 0.6 + Math.sin(a * 2 + i) * 0.55, z + Math.sin(a) * rr);
        b.m.rotation.set(tt * 2 + i, -a, 0.3);
        b.gone = Math.max(0, b.gone - dt);
        if (b.gone <= 0) b.back = Math.min(1, b.back + dt / 0.25);
        b.m.scale.setScalar(Math.max(0.001, (b.gone > 0 ? 0 : b.back) * grown * (t > end ? Math.max(0, 1 - (t - end) / 0.2) : 1)));
      }
      // prism light sweeping the field from its heart
      for (let i = 0; i < s.beams.length; i++) {
        const b = s.beams[i];
        b.position.set(x, s.rest - 0.9, z);
        b.rotation.set(0, tt * 0.8 + (i / s.beams.length) * TAU, -0.11);
        b.userData.m.opacity = 0.95 * grown * (1 - shiver) * (t > end ? 0 : 1) * (0.85 + 0.15 * Math.sin(tt * 7 + i));
      }
      if (h0 > 0.3 && !s.hummed && k > 0.3) { s.hummed = true; G.Audio.play('prismHum'); }
      // frost drifting up off the circle
      if (t < end && Math.random() < 0.7) {
        const a = Math.random() * TAU, r = U.rand(0.5, 6.5);
        G.FX.P.emit(x + Math.cos(a) * r, s.y + 0.3, z + Math.sin(a) * r, 0, U.rand(1.2, 3.5), 0, 1.1, 0.3, 0.02, 1.7, 2.3, 3.2, 1, 0.6, 0);
      }
      // it breaks: everything within 7 m takes 105 (the host deals it), rings of colour run out
      if (t >= end) {
        if (!s.boomed) {
          s.boomed = true;
          G.FX.gibs(x, s.rest, z, 0xbfdcff, 30, 0.4, 14);
          G.FX.explosion(x, s.y + 1, z, 7, 0x9fd0ff, 0.45 * near(x, z));
          for (const [c, r1, d0] of [[0xffffff, 8, 0], [0xff9ad8, 9.5, 0.06], [0x9ffcff, 11, 0.12]]) later(d0, () => G.FX.ring(x, s.y + 0.4, z, 0.5, r1, 0.5, c, 2.6));
          for (const c of [0xff9ad8, 0x9ffcff, 0xffffff]) G.FX.burst(x, s.rest, z, { count: 26, color: c, intensity: 3, speed: [6, 16], life: [0.3, 0.7], size: [0.45, 0.03], drag: 2 });
          for (const sp of s.spikes) G.FX.gibs(sp.x, sp.y + 1, sp.z, 0xcfe6ff, 3, 0.22, 6);
          R.flash(x, s.rest, z, 0xd8f0ff, 110, 0.4, 22);
          G.Audio.play('shatter');
          if (mine(s.owner)) { R.screenFlash(0.28); R.shake(0.45); }
          if (G.auth()) {
            const st = o.stats;
            C.forEachTarget(x, z, 7, (q) => { const [kx, kz] = outward(q, x, z); C.damage(q, 105 * st.dmgMult, { kx, kz, knock: 12, source: 'ult', by: o }); });
          }
        }
        s.cg.scale.setScalar(Math.max(0.01, (s.dur - t) / 0.4));
        return;
      }
      // a volley every 0.45 s: three shards at the three nearest within 14 m (19 each, homing)
      s.cd -= dt;
      if (idle || s.cd > 0) return;
      s.cd = 0.45;
      const st = o.stats, ex = new Set();
      for (let i = 0; i < 3; i++) {
        const q = C.nearest(x, z, 14, ex);
        if (!q) break;
        ex.add(q);
        if (q.boss) for (const b of q.boss.targets) ex.add(b);
        const a = Math.atan2(q.z - z, q.x - x);
        G.Proj.spawnPlayer({ x: x + Math.cos(a) * 1.3, z: z + Math.sin(a) * 1.3, y: s.y + 2.6, angle: a, speed: 30, life: 0.65, dmg: 19 * st.dmgMult,
          size: 1.1, homing: 2, color: 0xbfe0ff, source: 'ult', by: o, cos: !G.auth() });
        // (one of the wheeling shards goes with it)
        let best = null, bd = 1e9;
        for (const b of s.bits) { if (b.gone > 0) continue; const d = U.angleDiff(Math.atan2(b.m.position.z - z, b.m.position.x - x), a); if (Math.abs(d) < bd) { bd = Math.abs(d); best = b; } }
        if (best) { best.gone = 0.3; best.back = 0; G.FX.burst(best.m.position.x, best.m.position.y, best.m.position.z, { count: 6, color: 0xe8f6ff, intensity: 3, speed: [2, 5], life: [0.1, 0.25], size: [0.4, 0.03] }); }
      }
      if (ex.size) {
        s.pulse = 1;
        G.FX.burst(x, s.rest + 1, z, { count: 8, color: 0xd8ecff, intensity: 2.6, speed: [2, 5], life: [0.1, 0.25], size: [0.4, 0.03] });
        if (near(x, z) > 0.4) G.Audio.play('shardShot');
      }
    },
    end(s) { if (s.tele) s.tele.kill(); drop(s); },
  };

  // ================= falconer: 천공의 맹금 =================
  const EG = CL.EG, JADE = 0xb8f07a, MINT = 0xd8ffc0;
  const FEATHER_JADE = () => FEATHER('uaFeatherJade', ['#145c38', '#2fb06c', '#a8efc4'], 'rgba(200,255,220,0.5)');
  // its shadow on the ground, wings spread (the head toward the picture's bottom: the mesh's +z)
  const EAGLE_SHADOW = () => tex('uaEagleShadow', 512, 192, (x, w, h) => {
    x.filter = 'blur(6px)';
    x.fillStyle = 'rgba(0,0,0,1)';
    x.beginPath(); x.ellipse(w / 2, h * 0.52, 26, 62, 0, 0, TAU); x.fill();
    for (const sd of [-1, 1]) {
      x.beginPath();
      x.moveTo(w / 2, h * 0.42);
      x.quadraticCurveTo(w / 2 + sd * 120, h * 0.18, w / 2 + sd * 240, h * 0.3);
      for (let i = 0; i < 5; i++) x.lineTo(w / 2 + sd * (238 - i * 14), h * (0.42 + i * 0.07));
      x.quadraticCurveTo(w / 2 + sd * 110, h * 0.72, w / 2, h * 0.62);
      x.closePath(); x.fill();
    }
    x.beginPath(); x.moveTo(w / 2 - 14, h * 0.3); x.lineTo(w / 2 - 34, 4); x.lineTo(w / 2 + 34, 4); x.lineTo(w / 2 + 14, h * 0.3); x.closePath(); x.fill();
  });
  // a claw scar: a white core in a jade glow, ragged ends, here and there broken
  const SCAR = () => tex('uaScar', 32, 256, (x, w, h) => {
    const im = x.createImageData(w, h), d = im.data, rnd = rng(5), brk = Array.from({ length: 16 }, () => 0.7 + rnd() * 0.3);
    for (let j = 0; j < h; j++) {
      const v = j / (h - 1), ends = Math.max(0, Math.min(1, v / 0.07, (1 - v) / 0.07)), b = brk[Math.floor(v * 15.99)];
      for (let i = 0; i < w; i++) {
        const u = (i + 0.5) / w - 0.5, core = Math.exp(-Math.pow(u / 0.09, 2)), halo = Math.exp(-Math.pow(u / 0.3, 2)) * 0.6, o = (j * w + i) * 4, f = core / (core + halo + 1e-4);
        d[o] = 150 + 105 * f; d[o + 1] = 255; d[o + 2] = 170 + 85 * f;
        d[o + 3] = Math.round(255 * Math.min(1, core + halo) * ends * b);
      }
    }
    x.putImageData(im, 0, 0);
  });
  // the mark on its prey: rings, eight feather ticks, three claw strokes across
  const TALON = () => tex('uaTalon', 256, 256, (x) => {
    x.translate(128, 128);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
    x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 118, 0, TAU); x.stroke();
    x.lineWidth = 2; x.globalAlpha = 0.8; x.beginPath(); x.arc(0, 0, 104, 0, TAU); x.stroke();
    x.globalAlpha = 1;
    for (let i = 0; i < 8; i++) {
      x.save(); x.rotate((i / 8) * TAU);
      x.beginPath(); x.moveTo(0, -100); x.quadraticCurveTo(10, -86, 0, -70); x.quadraticCurveTo(-10, -86, 0, -100); x.fill();
      x.restore();
    }
    x.lineWidth = 9;
    for (const o of [-28, 0, 28]) { x.beginPath(); x.moveTo(-52 + o * 0.3, -58 + o); x.quadraticCurveTo(o * 0.5, o * 0.4, 52 + o * 0.3, 58 + o * 0.2); x.stroke(); }
  });
  function eagleModel(s) {
    const g = new THREE.Group(), F = featherFlat();
    const fm = mat('uaEgFeather', () => new THREE.MeshBasicMaterial({ map: FEATHER_JADE(), color: U.hdr(0xffffff, 1.2), transparent: true, depthWrite: false, side: THREE.DoubleSide, alphaTest: 0.02 }));
    const body = mat('uaEgBody', () => new THREE.MeshBasicMaterial({ color: U.hdr(0x4fc489, 1.05) }));
    const head = mat('uaEgHead', () => new THREE.MeshBasicMaterial({ color: U.hdr(0xeefbe8, 1.15) }));
    const beak = mat('uaEgBeak', () => glowM(0xffc23a, 1.8));
    const eye = mat('uaEgEye', () => glowM(0xfff4a0, 4));
    addM(g, geo('uaEgBodyG', () => new THREE.SphereGeometry(0.42, 16, 12).scale(0.85, 0.72, 2.2)), body, 0, 0, 0, false);
    addM(g, geo('uaEgHeadG', () => new THREE.SphereGeometry(0.3, 14, 10).scale(1, 0.95, 1.15)), head, 0, 0.2, 1.0, false);
    addM(g, geo('uaEgBeakG', () => new THREE.ConeGeometry(0.11, 0.42, 6).rotateX(Math.PI / 2)), beak, 0, 0.12, 1.42, false).rotation.x = 0.4;
    for (const sx of [-1, 1]) addM(g, geo('uaEgEyeG', () => new THREE.SphereGeometry(0.055, 8, 6)), eye, sx * 0.17, 0.3, 1.18, false);
    // two wings, each an arm (secondaries along its trailing edge, coverts over them) and a hand (six
    // primaries fanning out, the outermost longest; a mark at its tip for the contrail)
    s.wings = [];
    for (const sd of [1, -1]) {
      const arm = new THREE.Group(), hand = new THREE.Group();
      arm.position.set(sd * 0.3, 0.1, 0.15); g.add(arm);
      hand.position.set(sd * 2.0, 0, 0); arm.add(hand);
      for (let i = 0; i < 5; i++) {
        const f = new THREE.Mesh(F, fm); f.position.set(sd * (0.1 + i * 0.4), 0, 0.2); f.rotation.y = -sd * (0.04 + i * 0.05); f.scale.set(0.58, 1, 2.1 + i * 0.05); arm.add(f);
        const c = new THREE.Mesh(F, fm); c.position.set(sd * (0.05 + i * 0.4), 0.05, 0.32); c.rotation.y = -sd * (0.1 + i * 0.05); c.scale.set(0.52, 1, 1.15); arm.add(c);
      }
      let tip = null;
      for (let i = 0; i < 6; i++) {
        const phi = -sd * (0.3 + i * 0.23), L = 2.2 + i * 0.13, f = new THREE.Mesh(F, fm);
        f.position.set(sd * (0.05 + i * 0.17), 0.012 * i, 0.15 - i * 0.05); f.rotation.y = phi; f.scale.set(0.46, 1, L); hand.add(f);
        if (i === 5) { tip = new THREE.Object3D(); tip.position.set(f.position.x - Math.sin(phi) * L, 0, f.position.z - Math.cos(phi) * L); hand.add(tip); }
      }
      s.wings.push({ arm, hand, sd, tip });
    }
    for (let i = 0; i < 7; i++) { const f = new THREE.Mesh(F, fm); f.position.set(0, -0.02, -0.75); f.rotation.y = (i - 3) * 0.14; f.scale.set(0.42, 1, 1.6 - Math.abs(i - 3) * 0.08); g.add(f); }
    return g;
  }
  // a wingbeat (ph: where in it), how big it is, and how far the wings are swept back for the stoop
  function beat(s, ph, amp, fold) {
    for (const w of s.wings) {
      const sd = w.sd;
      w.arm.rotation.set(0, sd * fold * 0.95, sd * (Math.sin(ph) * 0.55 * amp + 0.08 - fold * 0.25));
      w.hand.rotation.set(0, sd * fold * 0.7, sd * Math.sin(ph - 0.75) * 0.5 * amp);
    }
  }
  const _v = new THREE.Vector3();
  SUM.eagle = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      s.eg = new THREE.Group(); g.add(s.eg);
      s.bird = eagleModel(s); s.eg.add(s.bird);
      s.eg.scale.setScalar(0.01);
      s.auraM = glow(s, SOFT(), JADE, 1.6, 0);
      s.aura = new THREE.Mesh(quad(), s.auraM); s.aura.renderOrder = 4; g.add(s.aura);
      s.shadowM = ownMat(s, new THREE.MeshBasicMaterial({ map: EAGLE_SHADOW(), color: 0x0b1a12, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      s.shadow = new THREE.Mesh(flatQuad(), s.shadowM); s.shadow.renderOrder = 1; g.add(s.shadow);
      s.markM = glow(s, TALON(), MINT, 2, 0);
      s.mark = new THREE.Mesh(flatQuad(), s.markM); s.mark.renderOrder = 2; s.mark.visible = false; g.add(s.mark);
      s.scars = []; s.fe = [];
      scene().add(g);
      s.k = mine(s.owner) ? 1 : 0.5 * near(s.x, s.z);
      s.gy = hy(s.x, s.z);
      s.done = [false, false, false]; s.tx = s.x; s.tz = s.z; s.picked = false; s.struck = false; s.dived = false; s.ringT = 0; s.head = s.a0; s.roll = 0;
      s.px = s.x - Math.cos(s.a0) * EG.L; s.pz = s.z - Math.sin(s.a0) * EG.L; s.py = s.gy + 7;
      G.Audio.play('eagleCry');
      G.FX.burst(s.px, s.py, s.pz, { count: 40, color: MINT, intensity: 2.6, speed: [3, 10], life: [0.3, 0.7], size: [0.55, 0.04] });
      G.FX.ring(s.px, s.py, s.pz, 0.5, 5, 0.4, MINT, 2.4);
    },
    // three claw scars down a run, the middle one the brightest
    rake(s, x0, z0, a, len, offs, w) {
      const px = -Math.sin(a), pz = Math.cos(a);
      for (const o of offs) {
        const m = ownMat(s, new THREE.MeshBasicMaterial({ map: SCAR(), color: U.hdr(0xffffff, o === 0 ? 1.8 : 1.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
        const me = new THREE.Mesh(groundStrip(s, x0 + px * o, z0 + pz * o, a, len, o === 0 ? w * 1.3 : w, 28), m);
        me.renderOrder = 2;
        s.mesh.add(me);
        s.scars.push({ me, m, t0: s.t });
      }
    },
    // feathers shed (n of them; burst: flung out hard, as it strikes)
    shed(s, x, y, z, n, burst) {
      const F = featherFlat(), fm = mat('uaEgFeather');
      for (let i = 0; i < n; i++) {
        let f = s.fe.find((q) => q.life <= 0);
        if (!f) { if (s.fe.length >= 22) break; f = { m: new THREE.Mesh(F, fm), life: 0 }; s.mesh.add(f.m); s.fe.push(f); }
        const a = Math.random() * TAU, sp = burst ? U.rand(6, 12) : U.rand(0.5, 2);
        f.x = x + U.rand(-0.8, 0.8); f.y = y + U.rand(-0.3, 0.3); f.z = z + U.rand(-0.8, 0.8);
        f.vx = Math.cos(a) * sp; f.vz = Math.sin(a) * sp; f.vy = burst ? U.rand(4, 9) : U.rand(-1, 0.5);
        f.wx = U.rand(-6, 6); f.wy = U.rand(-4, 4); f.ph = Math.random() * TAU;
        f.life = f.max = U.rand(1.3, 2); f.sz = U.rand(0.8, 1.15);
        f.m.visible = true; f.m.rotation.set(Math.random() * TAU, Math.random() * TAU, 0);
      }
    },
    update(s, dt, t, o) {
      const L = EG.L, CYC = EG.PASS + EG.TURN, dirA = (k) => s.a0 + k * (TAU / 3), tt = s.t;
      let x, y, z;
      if (tt < EG.T0) {
        const a = dirA(0); x = s.x - Math.cos(a) * L; z = s.z - Math.sin(a) * L; y = s.gy + 7 - tt * 6;
      } else if (tt < EG.END) {
        const k = Math.min(2, Math.floor((tt - EG.T0) / CYC)), u = tt - EG.T0 - k * CYC, a = dirA(k), ca = Math.cos(a), sa = Math.sin(a);
        if (u < EG.PASS) {
          const q = (u / EG.PASS) * 2 - 1;
          x = s.x + ca * L * q; z = s.z + sa * L * q; y = s.gy + 1.6 + q * q * 5;
          // the cut: the whole run at once as it crosses the middle (47 a blow 4.5 m wide, marked)
          if (q >= 0 && !s.done[k]) {
            s.done[k] = true;
            this.rake(s, s.x - ca * L, s.z - sa * L, a, L * 2, [-1.1, 0, 1.1], 0.6);
            G.FX.beam(s.x - ca * L, s.gy + 0.5, s.z - sa * L, a, L * 2, 1.8, MINT, 0.3);
            G.FX.burst(s.x, s.gy + 1.2, s.z, { count: 22, color: MINT, intensity: 2.6, spread: 'ring', speed: [5, 12], life: [0.2, 0.45], size: [0.45, 0.03] });
            this.shed(s, x, y, z, 4, false);
            if (near(s.x, s.z) > 0.3) { G.Audio.play('hawk'); G.Audio.play('featherGust'); }
            if (s.k >= 1) R.shake(0.18);
            if (G.auth()) {
              const st = o.stats;
              C.line(s.x - ca * L, s.z - sa * L, a, L * 2, 4.5, (q2) => { C.damage(q2, 47 * st.dmgMult, { source: 'ult', by: o, kx: ca, kz: sa, knock: 3 }); markEnemy(q2, 4, 1); });
            }
          }
        } else {
          // banking round the circle to the start of the next run, climbing a little
          const q = (u - EG.PASS) / EG.TURN, a2 = dirA(k + 1) + Math.PI, b = a + U.angleDiff(a, a2) * q;
          x = s.x + Math.cos(b) * L; z = s.z + Math.sin(b) * L; y = s.gy + 6.6 + Math.sin(q * Math.PI) * 1.5;
        }
      } else {
        // up high above the prey, then straight down on it
        if (!s.picked && G.auth()) {
          s.picked = true;
          let best = null, bk = -1;
          C.forEachTarget(s.x, s.z, 16, (q) => { const v = (q.isBoss ? 1e7 : 0) + (q.elite ? 1e5 : 0) + (q.hp || 0); if (v > bk) { bk = v; best = q; } });
          s.prey = best;
          if (best) G.Net.vis('rgTalon', s.id, R1(best.x), R1(best.z));
        }
        const a = dirA(2), ex = s.x + Math.cos(a) * L, ez = s.z + Math.sin(a) * L;
        const ux = s.tx, uz = s.tz, top = s.gy + 16;
        if (tt < EG.END + EG.CLIMB) {
          const q = U.smoothstep(0, 1, (tt - EG.END) / EG.CLIMB);
          x = U.lerp(ex, ux, q); z = U.lerp(ez, uz, q); y = U.lerp(s.gy + 6.6, top, q);
        } else {
          const q = Math.min(1, (tt - EG.END - EG.CLIMB) / EG.DIVE);
          x = ux; z = uz; y = U.lerp(top, hy(ux, uz) + 1, q * q);
        }
        if (tt >= EG.HIT && !s.struck) {
          s.struck = true;
          const gy = hy(ux, uz);
          G.FX.explosion(ux, gy, uz, 3.6, 0xc8ffb0, 0.45 * near(ux, uz));
          G.FX.burst(ux, gy + 1, uz, { count: 50, color: 0xe8ffd8, intensity: 3, speed: [5, 15], life: [0.3, 0.6], size: [0.5, 0.04], drag: 2.5 });
          G.FX.ring(ux, gy + 0.3, uz, 0.5, 6, 0.5, MINT, 3);
          G.FX.ring(ux, gy + 0.6, uz, 0.3, 3.5, 0.35, 0xffffff, 2.6);
          G.FX.smoke(ux, gy + 0.4, uz, 10, 0x6a7a62, 2, 3.5);
          this.rake(s, ux - Math.cos(a + 0.7) * 5, uz - Math.sin(a + 0.7) * 5, a + 0.7, 10, [-0.8, 0, 0.8], 0.55);
          this.rake(s, ux - Math.cos(a - 0.7) * 5, uz - Math.sin(a - 0.7) * 5, a - 0.7, 10, [-0.8, 0, 0.8], 0.55);
          this.shed(s, ux, gy + 1.5, uz, 14, true);
          R.flash(ux, gy + 2, uz, MINT, 120, 0.45, 20);
          G.Audio.play('hawk'); G.Audio.play('slam');
          if (s.k > 0.3) G.Audio.play('talonStrike');
          if (mine(s.owner)) { R.shake(0.55); R.screenFlash(0.22); G.Game.hitstop(0.07); }
          if (G.auth()) {
            const st = o.stats, q = s.prey;
            if (q && q.alive) { C.damage(q, 315 * st.dmgMult, { source: 'ult', by: o, kx: q.x - s.x, kz: q.z - s.z, knock: 8 }); stun(q, 1.5); markEnemy(q, 4, 1); }
            C.forEachTarget(ux, uz, 3, (q2) => { if (q2 === q) return; const [kx, kz] = outward(q2, ux, uz); C.damage(q2, 63 * st.dmgMult, { kx, kz, knock: 8, source: 'ult', by: o }); });
          }
        }
      }
      // ---- how it looks this frame ----
      const vx = x - s.px, vy = y - s.py, vz = z - s.pz, hv = Math.hypot(vx, vz);
      s.px = x; s.py = y; s.pz = z;
      const stoop = tt > EG.END + EG.CLIMB, climb = tt > EG.END && !stoop;
      if (hv > 1e-4) {
        const h1 = Math.atan2(vz, vx), turn = U.angleDiff(s.head, h1) / Math.max(dt, 1e-3);
        s.head = h1;
        s.roll = U.damp(s.roll, U.clamp(-turn * 0.12, -0.7, 0.7), 6, dt);
      }
      s.eg.position.set(x, y, z);
      face(s.eg, s.head);
      s.bird.rotation.x = U.clamp(Math.atan2(-vy, hv + 1e-4), -0.7, 1.45);
      s.bird.rotation.z = s.roll;
      const sc = 1.05 * Math.min(1, s.t / 0.25) * (s.struck ? 0 : 1);
      s.eg.scale.setScalar(Math.max(0.01, sc));
      beat(s, t * (stoop ? 3 : climb ? 12 : 8.5), stoop ? 0.12 : climb ? 1.15 : 0.9, stoop ? 1 : 0);
      s.eg.updateMatrixWorld(true);
      if (!s.struck) {
        // contrails off both wingtips, laid all along the way it came (a run takes it 36 m in half a
        // second), and a sparkle off its back
        for (const w of s.wings) {
          w.tip.getWorldPosition(_v);
          const p = w.last || (w.last = _v.clone()), n = Math.min(10, Math.ceil(p.distanceTo(_v) / 0.35));
          for (let i = 1; i <= n; i++) { const q = i / n; G.FX.trail(U.lerp(p.x, _v.x, q), U.lerp(p.y, _v.y, q), U.lerp(p.z, _v.z, q), 0xe4ffee, 0.3, 0.5, 2); }
          p.copy(_v);
        }
        if (Math.random() < 0.5) G.FX.trail(x + U.rand(-0.6, 0.6), y + U.rand(-0.2, 0.3), z + U.rand(-0.6, 0.6), JADE, 0.4, 0.3, 2);
      }
      s.aura.position.set(x, y, z); bill(s.aura);
      s.aura.scale.setScalar(5.5 * Math.min(1, s.t / 0.25));
      s.auraM.opacity = s.struck ? 0 : 0.26;
      // its shadow, bigger and fainter the higher it is
      const gy = hy(x, z), up = Math.max(0, y - gy);
      s.shadow.position.set(x, gy + 0.07, z); face(s.shadow, s.head);
      const ss = sc * (1 + up * 0.05);
      s.shadow.scale.set(11.5 * ss, 1, 4.3 * ss);
      s.shadowM.opacity = s.struck ? 0 : 0.42 * U.clamp(1 - up / 20, 0, 1) * Math.min(1, s.t / 0.3);
      // the climb: rings of wind up its path; the mark on its prey; the stoop
      if (climb || stoop) {
        s.ringT -= dt;
        if (!s.struck && s.ringT <= 0) { s.ringT = stoop ? 0 : 0.05; G.FX.ring(x, y - 0.4, z, 0.5, stoop ? 2.8 : 3.4, stoop ? 0.22 : 0.3, stoop ? 0xffffff : MINT, 2.4); }
        const mk = Math.min(1, (tt - EG.END) / 0.25), mgy = hy(s.tx, s.tz);
        s.mark.visible = !s.struck;
        s.mark.position.set(s.tx, mgy + 0.12, s.tz);
        s.mark.rotation.y = -tt * 2.2;
        s.mark.scale.setScalar(Math.max(0.01, 7 * U.easeOutBack(mk) * (1 - 0.15 * Math.sin(tt * 14))));
        s.markM.opacity = 0.9 * mk;
      }
      if (stoop && !s.dived) {
        s.dived = true;
        G.FX.lightning(s.tx, s.gy + 18, s.tz, s.tx, hy(s.tx, s.tz) + 1, s.tz, MINT, 0.9, 0.35, 0);
        if (s.k > 0.3) G.Audio.play('windRush');
      }
      if (s.k >= 1 && tt > EG.END + EG.CLIMB - 0.1 && tt < EG.HIT + 0.12) R.grade('uGale', 1);
      // the scars fade; the feathers drift down, rocking
      for (const sc2 of s.scars) {
        const q = s.t - sc2.t0;
        sc2.m.opacity = q < 0.06 ? q / 0.06 : q < 0.5 ? 1 : Math.max(0, 1 - (q - 0.5) / 1);
        sc2.me.visible = sc2.m.opacity > 0.01;
      }
      for (const f of s.fe) {
        if (f.life <= 0) continue;
        f.life -= dt;
        if (f.life <= 0) { f.m.visible = false; continue; }
        const dr = Math.max(0, 1 - 2.2 * dt);
        f.vx *= dr; f.vz *= dr; f.vy = f.vy * dr - 3.2 * dt;
        f.x += (f.vx + Math.sin(s.t * 5 + f.ph) * 1.1) * dt; f.y = Math.max(hy(f.x, f.z) + 0.1, f.y + f.vy * dt); f.z += f.vz * dt;
        f.m.position.set(f.x, f.y, f.z);
        f.m.rotation.x += f.wx * dt; f.m.rotation.y += f.wy * dt;
        const k2 = Math.min(1, f.life / 0.4) * f.sz;
        f.m.scale.set(0.5 * k2, 1, 1.4 * k2);
      }
    },
    end(s) { drop(s); },
  };

  // ================= cleric: 천사 강림 =================
  const GOLD = 0xffd98a, HOLY = 0xfff0c0;
  const FEATHER_HOLY = () => FEATHER('uaFeatherHoly', ['#d9a94e', '#f6e6c0', '#fffaf0'], 'rgba(196,138,44,0.95)');
  // the sunburst behind the angel: rays long and short round a soft heart, a thin ring
  const SUNBURST = () => tex('uaSunburst', 512, 512, (x) => {
    x.translate(256, 256);
    const g = x.createRadialGradient(0, 0, 0, 0, 0, 120);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, 120, 0, TAU); x.fill();
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * TAU, long = i % 2 === 0, r1 = long ? 250 : 175, wd = long ? 0.05 : 0.035;
      const lg = x.createLinearGradient(0, 0, Math.cos(a) * r1, Math.sin(a) * r1);
      lg.addColorStop(0, 'rgba(255,255,255,0.85)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = lg;
      x.beginPath(); x.moveTo(Math.cos(a - wd) * 40, Math.sin(a - wd) * 40); x.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); x.lineTo(Math.cos(a + wd) * 40, Math.sin(a + wd) * 40); x.closePath(); x.fill();
    }
    x.strokeStyle = 'rgba(255,255,255,0.7)'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 132, 0, TAU); x.stroke();
    x.lineWidth = 1.5; x.beginPath(); x.arc(0, 0, 142, 0, TAU); x.stroke();
  });
  // the circle where the sky opened: a double ring with ticks, twelve rays, an eight-pointed star,
  // crosses round an inner ring
  const HOLY_SIGIL = () => tex('uaHolySigil', 512, 512, (x) => {
    const R0 = 250;
    x.translate(256, 256);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
    const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
    ring(R0 - 4, 5); ring(R0 - 18, 2.5, 0.85);
    x.globalAlpha = 0.85; x.lineWidth = 2;
    for (let i = 0; i < 96; i++) { const a = (i / 96) * TAU, r2 = i % 8 === 0 ? R0 - 36 : R0 - 26; x.beginPath(); x.moveTo(Math.cos(a) * (R0 - 18), Math.sin(a) * (R0 - 18)); x.lineTo(Math.cos(a) * r2, Math.sin(a) * r2); x.stroke(); }
    x.globalAlpha = 0.9;
    for (let i = 0; i < 12; i++) {
      x.save(); x.rotate((i / 12) * TAU);
      x.beginPath(); x.moveTo(0, -R0 * 0.36); x.lineTo(7, -R0 * 0.6); x.lineTo(0, -R0 * 0.82); x.lineTo(-7, -R0 * 0.6); x.closePath(); x.fill();
      x.restore();
    }
    ring(R0 * 0.62, 3, 0.85);
    x.globalAlpha = 0.9; x.lineWidth = 3;
    x.beginPath();
    for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + (((k * 3) % 8) / 8) * TAU; x.lineTo(Math.cos(a) * R0 * 0.55, Math.sin(a) * R0 * 0.55); }
    x.stroke();
    ring(R0 * 0.3, 3, 0.9);
    x.lineWidth = 3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8, cx = Math.cos(a) * R0 * 0.44, cy = Math.sin(a) * R0 * 0.44;
      x.beginPath(); x.moveTo(cx - 8, cy); x.lineTo(cx + 8, cy); x.moveTo(cx, cy - 8); x.lineTo(cx, cy + 8); x.stroke();
    }
    x.globalAlpha = 1; x.beginPath(); x.arc(0, 0, 14, 0, TAU); x.fill();
  }, true);
  // the seal a judgement lands on: a ring, a cross of light, four small stars
  const SMITE_SEAL = () => tex('uaSmiteSeal', 256, 256, (x) => {
    x.translate(128, 128);
    x.strokeStyle = '#fff'; x.fillStyle = '#fff'; x.lineCap = 'round';
    x.lineWidth = 6; x.beginPath(); x.arc(0, 0, 116, 0, TAU); x.stroke();
    x.lineWidth = 2.5; x.globalAlpha = 0.8; x.beginPath(); x.arc(0, 0, 98, 0, TAU); x.stroke();
    x.globalAlpha = 1;
    for (let i = 0; i < 4; i++) { x.save(); x.rotate((i / 4) * TAU); x.beginPath(); x.moveTo(0, -18); x.lineTo(9, -60); x.lineTo(0, -100); x.lineTo(-9, -60); x.closePath(); x.fill(); x.restore(); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + Math.PI / 4; x.beginPath(); x.arc(Math.cos(a) * 72, Math.sin(a) * 72, 6, 0, TAU); x.fill(); }
  });
  // the robe: white at the top, a gold hem, folds down it, wisping out at the bottom
  const ROBE = () => tex('uaRobe', 64, 128, (x, w, h) => {
    const g = x.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.7, '#fff3d8'); g.addColorStop(0.86, '#ffd27a'); g.addColorStop(0.9, '#ffe9b0'); g.addColorStop(1, 'rgba(255,220,150,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 8; i++) { const lg = x.createLinearGradient(0, 0, 0, h); lg.addColorStop(0, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(0,0,0,0.35)'); x.fillStyle = lg; x.fillRect(i * 8 + 3, 0, 2, h); }
  });
  function angelModel(s) {
    const g = new THREE.Group();
    // (lit, so it has a shape and is no flat white cut-out; a warm glow of its own so it never goes dark)
    s.robeM = ownMat(s, new THREE.MeshStandardMaterial({ map: ROBE(), color: 0xf0e8da, emissive: 0x8a7650, emissiveIntensity: 0.45, roughness: 0.8, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
    s.skinM = ownMat(s, new THREE.MeshStandardMaterial({ color: 0xf6e2cc, emissive: 0x806650, emissiveIntensity: 0.4, roughness: 0.7, transparent: true, opacity: 0 }));
    s.featherM = ownMat(s, new THREE.MeshBasicMaterial({ map: FEATHER_HOLY(), color: 0xf4efe4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, alphaTest: 0.02 }));
    s.goldM = ownMat(s, new THREE.MeshBasicMaterial({ color: U.hdr(0xffc860, 1.6), transparent: true, opacity: 0 }));
    addM(g, geo('uaAnRobe', () => new THREE.CylinderGeometry(0.42, 1.05, 3.0, 18, 1, true)), s.robeM, 0, -0.2, 0, false);
    addM(g, geo('uaAnTorso', () => new THREE.SphereGeometry(0.46, 14, 10).scale(1, 1.25, 0.78)), s.skinM, 0, 1.5, 0, false);
    addM(g, geo('uaAnHead', () => new THREE.SphereGeometry(0.33, 14, 10)), s.skinM, 0, 2.3, 0, false);
    addM(g, geo('uaAnHalo', () => new THREE.TorusGeometry(0.52, 0.06, 8, 36).rotateX(Math.PI / 2)), s.goldM, 0, 2.92, 0, false);
    // the sword of light, raised at its side
    s.sword = addM(g, geo('uaAnSword', () => new THREE.BoxGeometry(0.14, 3.2, 0.05).translate(0, 1.6, 0)), s.goldM, 0.8, 1.6, 0.25, false);
    s.sword.rotation.z = -0.14;
    addM(s.sword, geo('uaAnGuard', () => new THREE.BoxGeometry(0.75, 0.1, 0.08)), s.goldM, 0, 0.05, 0, false);
    s.tipM = new THREE.Object3D(); s.tipM.position.set(0, 3.3, 0); s.sword.add(s.tipM);
    // three pairs of wings (a seraph's): high and long, wide, low and short
    s.wings = [];
    const F = featherUp();
    [{ y: 2.0, a0: 0.25, a1: 1.05, L0: 3.9, L1: 2.6, n: 7 }, { y: 1.6, a0: 1.2, a1: 1.85, L0: 3.2, L1: 2.2, n: 6 }, { y: 1.15, a0: 2.0, a1: 2.55, L0: 2.4, L1: 1.6, n: 5 }].forEach((P, pi) => {
      for (const sd of [-1, 1]) {
        const w = new THREE.Group();
        w.position.set(sd * 0.32, P.y, -0.3);
        g.add(w);
        for (let i = 0; i < P.n; i++) {
          const k = i / (P.n - 1), f = new THREE.Mesh(F, s.featherM);
          f.rotation.z = -sd * U.lerp(P.a0, P.a1, k);
          f.scale.set(0.64 - k * 0.12, U.lerp(P.L0, P.L1, k), 1);
          f.position.z = -i * 0.014 - pi * 0.05;
          w.add(f);
        }
        s.wings.push({ w, sd, pi });
      }
    });
    return g;
  }
  SUM.angel = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), o = ownerOf(s.owner);
      if (o) { s.x = o.x; s.z = o.z; }
      s.ax = s.x; s.az = s.z; s.y0 = hy(s.x, s.z);
      s.k = mine(s.owner) ? 1 : 0.5 * near(s.x, s.z);
      s.pulse = 0; s.rose = false;
      // the angel: turned to face the eye, lying back so it shows its face to an eye looking down
      s.ang = new THREE.Group(); s.lean = new THREE.Group();
      s.body = angelModel(s); s.body.scale.setScalar(1.5);
      s.lean.add(s.body); s.ang.add(s.lean); g.add(s.ang);
      s.sunM = glow(s, SUNBURST(), GOLD, 1.5, 0);
      s.sun = new THREE.Mesh(quad(), s.sunM); s.sun.renderOrder = 2; g.add(s.sun);
      s.glintM = glow(s, STAR(), 0xffffff, 3, 0);
      s.glint = new THREE.Mesh(quad(), s.glintM); s.glint.renderOrder = 9; g.add(s.glint);
      // where the sky opened: a pillar of light and the circle under it
      s.pilM = glow(s, SHAFT(), HOLY, 1.7, 0); s.coreM2 = glow(s, BEAM(), 0xffffff, 2.2, 0);
      s.pil = new THREE.Mesh(geo('uaAnPillar', () => new THREE.CylinderGeometry(3.2, 3.2, 48, 28, 1, true).translate(0, 24, 0)), s.pilM);
      s.pil2 = new THREE.Mesh(geo('uaAnPillar2', () => new THREE.CylinderGeometry(1.1, 1.4, 48, 20, 1, true).translate(0, 24, 0)), s.coreM2);
      s.pil.position.set(s.x, s.y0, s.z); s.pil2.position.set(s.x, s.y0, s.z);
      g.add(s.pil, s.pil2);
      s.sigil = patch(s, g, HOLY_SIGIL(), GOLD, 1.5, s.x, s.z, 17, 32);
      scene().add(g);
      G.Audio.play('angel');
      if (s.k > 0.3) G.Audio.play('choir');
      G.FX.burst(s.x, s.y0 + 1, s.z, { count: 50, color: HOLY, intensity: 2.8, spread: 'up', speed: [6, 18], life: [0.4, 0.9], size: [0.5, 0.04], drag: 1.2 });
      R.flash(s.x, s.y0 + 4, s.z, 0xfff0c0, 45, 0.5, 20);
    },
    update(s, dt, tt, o) {
      const t = s.t, k = s.k, left = s.dur - t;
      const inK = U.easeOutCubic(Math.min(1, t / 0.8)), out = left < 0.6 ? 1 - left / 0.6 : 0;
      s.pulse = Math.max(0, s.pulse - dt * 2.5);
      // it hovers behind the cleric, over its shoulder
      const bx = o.x - Math.cos(o.facing) * 1.8, bz = o.z - Math.sin(o.facing) * 1.8;
      s.ax = U.damp(s.ax, bx, 4, dt); s.az = U.damp(s.az, bz, 4, dt);
      const y = hy(s.ax, s.az) + 3.9 + Math.sin(tt * 1.5) * 0.3 + (1 - inK) * 22 + out * out * 16;
      const cp = R.camera.position;
      s.ang.position.set(s.ax, y, s.az);
      s.ang.rotation.y = Math.atan2(cp.x - s.ax, cp.z - s.az);
      s.lean.rotation.x = -0.8 * Math.atan2(cp.y - y, Math.hypot(cp.x - s.ax, cp.z - s.az));
      const op = Math.min(1, t / 0.25) * (1 - out);
      s.robeM.opacity = 0.92 * op; s.skinM.opacity = op; s.featherM.opacity = 0.95 * op; s.goldM.opacity = op;
      for (const w of s.wings) {
        const ph = tt * 1.9 + w.pi * 0.7;
        w.w.rotation.set(0, w.sd * (0.3 + Math.sin(ph) * 0.16), -w.sd * Math.sin(ph) * 0.1);
      }
      // the sunburst behind its head, a glint on its sword's point
      s.ang.updateMatrixWorld(true);
      _v.set(0, 2.3 * 1.5, -0.6).applyMatrix4(s.lean.matrixWorld);
      s.sun.position.copy(_v); bill(s.sun); s.sun.rotateZ(tt * 0.18);
      s.sun.scale.setScalar(9.5 * (0.92 + 0.08 * Math.sin(tt * 2.4)) * (0.6 + 0.4 * inK));
      s.sunM.opacity = (0.3 + 0.3 * s.pulse) * op;
      s.tipM.getWorldPosition(_v);
      s.glint.position.copy(_v); bill(s.glint);
      s.glint.scale.setScalar(2.2 + Math.sin(tt * 9) * 0.5 + s.pulse * 1.5);
      s.glintM.opacity = op;
      // the pillar: poured down at once, gone in a second and a half
      const pk = t < 0.12 ? t / 0.12 : t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.9);
      s.pilM.opacity = 0.5 * pk; s.coreM2.opacity = 0.6 * pk;
      s.pil.scale.set(1 + (1 - pk) * 0.4, 1, 1 + (1 - pk) * 0.4);
      // the circle: opens, turns, flares with each judgement, goes at the end
      const su = s.sigil.material.uniforms;
      su.uRot.value = tt * 0.12;
      su.uScale.value = Math.max(0.01, U.easeOutBack(Math.min(1, t / 0.5)) * 0.9);
      su.uOpacity.value = (0.5 + 0.35 * s.pulse + 0.3 * pk) * Math.min(1, left / 0.5);
      // the gold over the screen: strongest as it comes down and as it goes up
      R.grade('uHoly', (0.5 + 0.5 * Math.max(0, 1 - t / 1) + 0.4 * out * (1 - out) * 4) * k * Math.min(1, left / 0.3));
      // light falling like rain round it, and off its wings
      for (let i = 0; i < 2; i++) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 10;
        G.FX.P.emit(s.x + Math.cos(a) * r, s.y0 + U.rand(6, 10), s.z + Math.sin(a) * r, 0, -U.rand(1.6, 2.8), 0, 2.8, 0.3, 0.06, 2.8, 2.4, 1.6, 1, 0.2, 0);
      }
      if (op > 0.2 && Math.random() < 0.8) G.FX.P.emit(s.ax + U.rand(-3, 3), y + U.rand(-1, 3), s.az + U.rand(-3, 3), 0, U.rand(-1.5, -0.5), 0, 1.2, 0.35, 0.02, 2.8, 2.6, 2, 1, 0.3, 0);
      // it goes up in a burst of light
      if (out > 0 && !s.rose) {
        s.rose = true;
        G.FX.pillar(s.ax, s.az, HOLY, 60, 14);
        G.FX.burst(s.ax, y + 2, s.az, { count: 40, color: 0xffffff, intensity: 3, speed: [4, 12], life: [0.4, 0.8], size: [0.45, 0.03], drag: 1.5 });
        if (k > 0.3) G.Audio.play('ascend');
      }
    },
    end(s) { drop(s); },
  };
  V.clAngel = (id, dur, key) => {
    CL.addSummon('angel', { id: String(id), owner: String(key), x: 0, z: 0, dur: U.clamp(+dur || 6, 1, 10) });
    const h = ownerOf(key);
    if (h) for (let i = 0; i < 2; i++) later(i * 0.18, () => G.FX.ring(h.x, h.y + 0.3, h.z, 0.5, 13, 0.6, GOLD, 1.3));
  };
  // a judgement (the angel's, and the '심판의 빛' card's): a column of light slams down on a seal
  const RAYS = [];
  function ray() {
    let r = RAYS.find((q) => !q.on);
    if (r) return r;
    if (RAYS.length >= 14) { r = RAYS[0]; for (const q of RAYS) if (q.t > r.t) r = q; return r; }
    const g = new THREE.Group(), cyl = geo('uaRayG', () => new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0));
    const mk = (map, color, k, o = {}) => new THREE.MeshBasicMaterial(Object.assign({ map, color: U.hdr(color, k), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }, o));
    r = { g, on: false, t: 0, om: mk(BEAM(), 0xffd27a, 1.4), cm: mk(BEAM(), 0xfff6e0, 2), sm: mk(SMITE_SEAL(), GOLD, 2.2, { polygonOffset: true, polygonOffsetFactor: -2 }) };
    r.outer = new THREE.Mesh(cyl, r.om); r.core = new THREE.Mesh(cyl, r.cm); r.seal = new THREE.Mesh(flatQuad(), r.sm);
    r.outer.renderOrder = r.core.renderOrder = 6; r.seal.renderOrder = 2;
    g.add(r.outer, r.core, r.seal); g.visible = false;
    RAYS.push(r);
    return r;
  }
  V.clSmite = (x, z) => {
    x = +x || 0; z = +z || 0;
    const y = hy(x, z), r = ray();
    if (!r.g.parent) scene().add(r.g);
    r.on = true; r.t = 0; r.g.visible = true; r.g.position.set(x, y, z);
    for (const s of CL.summons) if (s.kind === 'angel' && U.dist2(s.x, s.z, x, z) < 400) s.pulse = 1;
    G.FX.ring(x, y + 0.2, z, 0.3, 3, 0.4, 0xffeebb, 2.8);
    G.FX.burst(x, y + 0.8, z, { count: 22, color: 0xfff4c8, intensity: 2.8, spread: 'up', speed: [4, 10], life: [0.3, 0.6], size: [0.45, 0.03] });
    G.FX.burst(x, y + 0.3, z, { count: 14, color: GOLD, intensity: 2.6, spread: 'ring', speed: [4, 9], life: [0.2, 0.4], size: [0.4, 0.03], drag: 3 });
    R.flash(x, y + 2, z, 0xffe6a0, 22, 0.25, 10);
    if (near(x, z) > 0.3) G.Audio.play('holyRay');
  };
  CL.ticks.push((dt) => {
    for (const r of RAYS) {
      if (!r.on) continue;
      r.t += dt;
      const q = r.t / 0.55;
      if (q >= 1) { r.on = false; r.g.visible = false; continue; }
      const slam = Math.min(1, r.t / 0.07), fade = r.t < 0.1 ? 1 : Math.pow(1 - (r.t - 0.1) / 0.45, 2);
      const w = U.lerp(1.7, 0.75, slam) * (1 - 0.55 * Math.max(0, q - 0.2));
      r.outer.scale.set(w, 24, w); r.core.scale.set(w * 0.3, 24, w * 0.3);
      r.om.opacity = 0.55 * fade; r.cm.opacity = 0.85 * fade;
      r.seal.position.y = 0.1; r.seal.rotation.y = r.t * 3;
      r.seal.scale.setScalar(4.6 * U.easeOutCubic(Math.min(1, r.t / 0.22)));
      r.sm.opacity = Math.min(1, 1.4 * (1 - q));
    }
  });
  CL.clears.push(() => { for (const r of RAYS) { r.on = false; r.g.visible = false; } });

  // ================= puppeteer: 꼭두각시 군무 =================
  const PC = 0xe6dcff, PV = 0xa77cff;
  // cross: how high the control hangs; waltz: the music box's tune (one note a beat, from 0.55 s)
  const PS = { cross: 7.4, beat: 0.34, waltz: [76, 81, 84, 83, 81, 76, 77, 81, 86, 84, 83, 81, 80, 83, 88] };
  SUM.ppShow = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), o = ownerOf(s.owner);
      s.k = mine(s.owner) ? 1 : 0.5 * near(s.x, s.z);
      s.cur = mine(s.owner);
      // the control: a cross of dark wood, gold at its ends and middle, violet stones where the strings
      // hang, a handle up
      const wood = mat('uaWood', () => std(0x6b4428, { roughness: 0.75, metalness: 0.05 }));
      const gold = mat('uaGoldS', () => std(0xe8c070, { metalness: 0.8, roughness: 0.28 }));
      const gem = mat('uaGem', () => glowM(PV, 3.2));
      const c = (s.cross = new THREE.Group());
      addM(c, geo('uaCrBar', () => new THREE.BoxGeometry(7, 0.32, 0.32)), wood, 0, 0, 0, false);
      addM(c, geo('uaCrBar2', () => new THREE.BoxGeometry(0.32, 0.32, 4.4)), wood, 0, 0.02, 0, false);
      addM(c, geo('uaCrHandle', () => new THREE.BoxGeometry(0.28, 2.6, 0.28).translate(0, 1.3, 0)), wood, 0, 0.1, 0, false);
      addM(c, geo('uaCrBand', () => new THREE.BoxGeometry(0.52, 0.44, 0.52)), gold, 0, 0, 0, false);
      addM(c, geo('uaCrKnob', () => new THREE.SphereGeometry(0.26, 12, 8)), gold, 0, 2.75, 0, false);
      s.endsL = [];
      for (const [x, z] of [[-3.5, 0], [3.5, 0], [0, -2.2], [0, 2.2]]) {
        addM(c, geo('uaCrCap', () => new THREE.SphereGeometry(0.3, 12, 8)), gold, x, 0, z, false);
        addM(c, geo('uaCrGem', () => new THREE.OctahedronGeometry(0.2, 0)), gem, x, -0.32, z, false);
        const e = new THREE.Object3D(); e.position.set(x, -0.42, z); c.add(e); s.endsL.push(e);
      }
      g.add(c);
      s.gemGlow = glow(s, SOFT(), PV, 2, 0);
      s.halo = new THREE.Mesh(quad(), s.gemGlow); s.halo.renderOrder = 3; g.add(s.halo);
      s.ends = s.endsL.map(() => new THREE.Vector3());
      s.lights = new Map();
      s.lands = []; s.landAt = -1; s.flingT = -1; s.landed = false; s.note = 0;
      s.cx = o ? o.x : s.x; s.cz = o ? o.z : s.z;
      scene().add(g);
      if (s.k > 0.3) G.Audio.play('showOpen');
    },
    // a spotlight for one puppet (or a bound boss): a cone of light down on it and a pool at its feet
    light(s, e) {
      let L = s.lights.get(e);
      if (L) return L;
      const cm = glow(s, BEAM(), 0xfff2e8, 1, 0), pm = glow(s, SOFT(), 0xf4e8ff, 1.1, 0);
      const cone = new THREE.Mesh(geo('uaSpotCone', () => new THREE.CylinderGeometry(0.22, 1.15, 1, 24, 1, true).translate(0, 0.5, 0)), cm);
      const pool = new THREE.Mesh(flatQuad(), pm);
      cone.renderOrder = 3; pool.renderOrder = 2;
      s.mesh.add(cone, pool);
      L = { cone, pool, cm, pm, on: 0, seen: false };
      s.lights.set(e, L);
      return L;
    },
    // (V.ppThrow) one of its puppets is hurled: the strings flare and snap, and where it will land is
    // kept for the curtain call
    fling(s, e, x1, z1, T) {
      if (s.flingT < 0) {
        s.flingT = s.t;
        for (const p of s.ends) G.FX.burst(p.x, p.y, p.z, { count: 10, color: PC, intensity: 3, speed: [3, 8], life: [0.2, 0.4], size: [0.4, 0.03] });
        if (s.k > 0.3) G.Audio.play('snap');
      }
      let p = s.ends[0], bd = Infinity;
      for (const q of s.ends) { const d = U.dist2(q.x, q.z, e.ppX, e.ppZ); if (d < bd) { bd = d; p = q; } }
      G.FX.lightning(p.x, p.y, p.z, e.ppX, hy(e.ppX, e.ppZ) + e.ppY + 1.4, e.ppZ, 0xffffff, 0.12, 0.2, 0.35);
      s.lands.push([x1, z1]);
      s.landAt = Math.max(s.landAt, s.t + T);
      s.dur = Math.max(s.dur, s.landAt + 1.4);
    },
    // they come down together: rings, confetti, the cymbal
    call(s) {
      s.landed = true; s.landT = s.t;
      let cx = 0, cz = 0;
      for (const [x, z] of s.lands) { cx += x; cz += z; }
      cx /= s.lands.length; cz /= s.lands.length;
      const y = hy(cx, cz);
      G.FX.ring(cx, y + 0.3, cz, 0.5, 7.5, 0.6, PV, 2.8);
      G.FX.ring(cx, y + 0.5, cz, 0.3, 5, 0.45, 0xffe0a0, 2.6);
      G.FX.ring(cx, y + 0.8, cz, 0.2, 3, 0.35, 0xffffff, 2.4);
      // confetti: violet, gold, rose and white, thrown up and fluttering down
      const cols = [[0.85, 0.55, 1.7], [1.7, 1.25, 0.4], [1.6, 0.6, 1.05], [1.7, 1.7, 1.7]];
      for (let i = 0; i < 220; i++) {
        const c = cols[i % 4], a = Math.random() * TAU, sp = U.rand(1.5, 8);
        G.FX.P.emit(cx + U.rand(-0.8, 0.8), y + 0.8, cz + U.rand(-0.8, 0.8), Math.cos(a) * sp, U.rand(9, 18), Math.sin(a) * sp, U.rand(1.5, 2.6), 0.5, 0.3, c[0], c[1], c[2], 1, 1.8, 7);
      }
      G.FX.burst(cx, y + 1.2, cz, { count: 40, color: 0xffffff, intensity: 3, speed: [6, 14], life: [0.2, 0.45], size: [0.5, 0.03], drag: 2.5 });
      G.FX.smoke(cx, y + 0.5, cz, 10, 0x6a5a70, 2, 3);
      R.flash(cx, y + 2, cz, PV, 110, 0.5, 20);
      if (mine(s.owner)) { R.screenFlash(0.22); R.shake(0.55); G.Game.hitstop(0.06); }
      if (s.k > 0.3) G.Audio.play('curtainCall');
    },
    update(s, dt, tt, o) {
      const t = s.t, k = s.k, until = s.until;
      if (s.landAt >= 0 && !s.landed && t >= s.landAt) this.call(s);
      const after = s.landed ? t - s.landT : t > until + 0.9 ? t - until - 0.9 : -1;
      const fade = after < 0 ? 1 : Math.max(0, 1 - after / 0.6);
      // the house lights down (on others' screens too, as far as they are near)
      R.grade('uStage', 0.85 * Math.min(1, t / 0.25) * fade * k);
      // the curtains, on the puppeteer's own screen: they part as it starts, hang at the sides, swing in
      // for the curtain call, and go
      if (s.cur) {
        let cv = t < 0.12 ? 0.36 : t < 0.75 ? U.lerp(0.36, 0.085, U.easeOutCubic((t - 0.12) / 0.63)) : 0.085 + 0.004 * Math.sin(tt * 1.3);
        if (s.flingT >= 0) cv = U.lerp(cv, 0.13, U.easeOutCubic(Math.min(1, (t - s.flingT) / 0.25)));
        if (after >= 0) cv *= Math.max(0, 1 - after / 0.45);
        R.curtain(cv);
      }
      // the control, over the puppeteer: dropping in, swaying with the hand, jerked up as it hurls them
      const drop = U.easeOutBack(Math.min(1, t / 0.45)), jerk = s.flingT >= 0 ? U.easeOutCubic(Math.min(1, (t - s.flingT) / 0.2)) : 0, gone = after < 0 ? 0 : Math.min(1, after / 0.5);
      s.cx = U.damp(s.cx, o.x, 3, dt); s.cz = U.damp(s.cz, o.z, 3, dt);
      const cy = hy(s.cx, s.cz) + PS.cross + (1 - drop) * 14 + jerk * 3.5 + gone * 14 + Math.sin(tt * 1.6) * 0.25;
      s.cross.position.set(s.cx, cy, s.cz);
      s.cross.rotation.set(Math.cos(tt * 1.7) * 0.12 - jerk * 0.45, Math.sin(tt * 0.6) * 0.25, Math.sin(tt * 2.2) * 0.14);
      s.cross.scale.setScalar(Math.max(0.01, (0.4 + 0.6 * Math.min(1, t / 0.45)) * (1 - gone)));
      s.cross.updateMatrixWorld(true);
      for (let i = 0; i < s.endsL.length; i++) s.endsL[i].getWorldPosition(s.ends[i]);
      o.ppShowEnds = gone < 1 ? s.ends : null;
      s.halo.position.set(s.cx, cy - 0.3, s.cz); bill(s.halo);
      s.halo.scale.setScalar(9);
      s.gemGlow.opacity = 0.35 * (1 - gone) * Math.min(1, t / 0.3) * (1 + jerk);
      // its puppets (and a boss it binds), each in a spotlight; light running down the strings
      const lit = [];
      for (const e of G.Enemies.list) if (e.alive && e.pp && e.pp.k === 'dance' && e.pp.by === o) lit.push([e, 1]);
      if (o.ppBindN > 0 && performance.now() < o.ppBindEnd) {
        let B = null, bd = Infinity;
        for (const q of G.Bosses.targets) { if (!q.alive) continue; const d = U.dist2(q.x, q.z, o.x, o.z); if (d < bd) { bd = d; B = q; } }
        if (B) lit.push([B, 2.2]);
      }
      for (const L of s.lights.values()) L.seen = false;
      for (const [e, w] of lit) {
        const L = this.light(s, e), ey = e.y != null ? e.y : hy(e.x, e.z);
        L.seen = true; L.on = Math.min(1, L.on + dt * 5);
        L.cone.position.set(e.x, ey, e.z); L.cone.scale.set(w, 10, w);
        L.pool.position.set(e.x, hy(e.x, e.z) + 0.08, e.z); L.pool.scale.setScalar(2.8 * w);
        if (w === 1 && Math.random() < 0.35) {
          const p = s.ends[(e.pp.idx || 0) % s.ends.length], top = ey + (e.h || 1.2) + 0.25, q = Math.random();
          G.FX.P.emit(U.lerp(p.x, e.x, q), U.lerp(p.y, top, q), U.lerp(p.z, e.z, q), (e.x - p.x) * 2, (top - p.y) * 2, (e.z - p.z) * 2, 0.3, 0.32, 0.03, 2.4, 2, 3, 1, 0, 0);
        }
      }
      for (const L of s.lights.values()) {
        if (!L.seen) L.on = Math.max(0, L.on - dt * 4);
        L.cone.visible = L.pool.visible = L.on > 0.01;
        L.cm.opacity = 0.11 * L.on * fade; L.pm.opacity = 0.32 * L.on * fade;
      }
      // the music box's waltz
      if (k > 0.3) while (s.note < PS.waltz.length && t >= 0.55 + s.note * PS.beat && s.flingT < 0) G.Audio.play('musicBox', { m: PS.waltz[s.note++] });
    },
    end(s) {
      const o = ownerOf(s.owner);
      if (o && o.ppShowEnds === s.ends) o.ppShowEnds = null;
      drop(s);
    },
  };
  // the show starts with the dance (or with strings only on a boss); a second cast mid-show runs it on
  function show(key, D) {
    const o = ownerOf(key);
    if (!o) return;
    const s = CL.summons.find((q) => q.kind === 'ppShow' && q.owner === String(key) && !q.dead);
    if (s) { if (!s.landed && s.flingT < 0) { s.until = Math.max(s.until, s.t + D); s.dur = Math.max(s.dur, s.until + 1.8); } return; }
    CL.addSummon('ppShow', { id: 'show-' + key, owner: String(key), x: o.x, z: o.z, until: D, dur: D + 1.8 });
  }
  const baseDance = V.ppDance, baseBind = V.ppBind, baseThrow = V.ppThrow;
  V.ppDance = (key, ids, dur) => { baseDance(key, ids, dur); show(key, U.clamp(+dur || 6, 1, 12)); };
  V.ppBind = (key, n, dur) => { baseBind(key, n, dur); show(key, U.clamp(+dur || 6, 1, 12)); };
  V.ppThrow = (key, id, x0, z0, y0, x1, z1, T, H) => {
    const e = G.Enemies.byId(+id), ult = !!(e && e.pp && e.pp.k === 'dance');
    baseThrow(key, id, x0, z0, y0, x1, z1, T, H);
    if (!ult) return;
    const s = CL.summons.find((q) => q.kind === 'ppShow' && q.owner === String(key) && !q.dead && !q.landed);
    if (s) SUM.ppShow.fling(s, e, +x1 || 0, +z1 || 0, U.clamp(+T || 0.5, 0.1, 2));
  };
})();
