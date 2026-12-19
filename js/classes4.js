// ============================================================
// SHARDFALL - classes4: the puppeteer, built with what classes.js lends (G.Classes.kit)
//   puppet  hangs one enemy on its strings and fights with it: swings it about as its weapon,
//           whirls it round, drags it down a zip line and hurls it; its ultimate strings up the
//           strongest few and sets them on their own side
// Same rules as the others: the caster's machine runs a skill at once, the host deals the damage.
// What hangs on the strings is the host's to say (ppHold, ppFree, ppThrow, ppDance). Every machine
// then draws the hanging enemy itself, from its own view of the puppeteer, so the enemy stays in
// the puppeteer's hand however late the host's word of where it is arrives.
// ============================================================
(() => {
  const G = window.G, U = G.U, C = G.Combat, HS = G.Heroes, CL = G.Classes, K = CL.kit;
  const { def, hy, vb, shows, mine, near, extra, stun, slow, reach, freeSpot, later, outward, ownerOf, V, R1, R2, TAU, UPD, cards, cv } = K;
  CL.order.push('puppet');

  // a model's own materials (as in classes3.js)
  const skin = (h, color, o = {}) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.1 }, o)); U.addRim(m, 0xfff0d0, 0.45, 2.4); h.mats.push(m); return m; };
  const shine = (h, color, k = 3) => { const m = new THREE.MeshBasicMaterial({ color: U.hdr(color, k) }); h.geos.push(m); return m; };
  const part = (h, parent, gm, m, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(gm, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); h.geos.push(gm); return me; };

  // ======================================================================
  // 21. puppeteer: an enemy on its strings is its weapon
  // ======================================================================
  const PC = 0xe6dcff, PV = 0xa77cff;
  // hold: how long the strings bear one enemy (elites less; '질긴 실' more), where it hangs (r m
  // out, lift m up). swing: the basic attack while holding (rate: of the needles' pace; dmgK: of a
  // needle's damage; self: the share the swung enemy takes itself). grab: the thread (S1). toss:
  // the throw (landing r grows by rw a point of weight; the thrown takes `self` of it). spin: the
  // whirl (S2; grabs the nearest within grabR first). zip: the zip line (S3). dance: the ultimate
  // (a puppet with nothing near beats itself, `self` of a blow; the strings left over, `bossMin` at
  // least, bind a boss: bossDmg each every bossTick s and slowed; at the end every puppet is hurled
  // at the aimed spot, landing within `spread` m of it, no further than flingRange: fling × weight,
  // as a throw lands; cut/cutR/stun: a puppet whose puppeteer is gone just drops).
  // An enemy's weight: 0.9 (a runner) to 2 (an elite brute); a swing, a whirl and a throw hit that
  // many times as hard, and the swing comes that much slower (its square root).
  const PP = (CL.PP = {
    hold: { dur: 8, elite: 5, silk: 2, r: 1.45, lift: 1.05, snapStun: 0.6, cd: 2.5 },
    swing: { rate: 0.5, dmgK: 2, self: 0.5, t: 0.24, silk: 0.08 },
    grab: { len: 14, w: 1.6, dmg: 20, boss: 30, bossSlow: 0.4 },
    toss: { range: 13, dmg: 50, self: 0.7, r: 2.2, rw: 0.8, stun: 0.4, selfStun: 1.2, bomb: 90, bombR: 3.6, bounce: 4.5, bounceK: 0.6 },
    spin: { grabR: 7, r: 4.8, dmg: 40, self: 0.25, stun: 0.5, t: 0.5, bare: 20, bareR: 4 },
    zip: { range: 12, w: 2.6, dmg: 20, drag: 40, self: 0.3, slow: 0.4 },
    dance: { r: 13, n: 6, speed: 7.5, every: 0.8, hit: 26, reach: 11, self: 1, cut: 35, cutR: 2.4, stun: 1,
      bossMin: 2, bossTick: 0.5, bossDmg: 8, bossSlow: 0.4, fling: 45, spread: 1.4, flingRange: 16 },
    endless: 5,
  });
  const wOf = (e) => U.clamp(0.75 + 0.25 * (e.mass || 1), 0.9, 2);
  const holdDur = (h, e) => (e.elite ? PP.hold.elite : PP.hold.dur) + PP.hold.silk * cv(h, 'ppSilk');
  const isPup = (h) => h && h.cls && h.cls.id === 'puppet';
  const gone = (h) => !h || !h.alive || HS.list.indexOf(h) < 0;
  // the living boss (or boss part) nearest a hero
  const bossNear = (h) => {
    let best = null, bd = Infinity;
    for (const t of G.Bosses.targets) { if (!t.alive) continue; const d = U.dist2(t.x, t.z, h.x, h.z); if (d < bd) { bd = d; best = t; } }
    return best;
  };
  // every enemy on someone's strings, on this machine (the host's are the real ones)
  const ON = new Set();
  const now = () => G.Game.time;

  // the swing (what the needles turn into while an enemy hangs) and the throw (slot 1, holding)
  const SWING = { name: '인형 휘두르기', icon: 'marionette', desc: '매단 적을 휘둘러 앞쪽을 넓게 후려침. 무거운 적일수록 세고 느림', melee: { r: 3.8, arc: 2.5 }, knock: 7, sfx: 'swingHeavy', dmgK: PP.swing.dmgK, color: PC };
  const TOSS = { name: '내던지기', icon: 'hurl', desc: '매단 적을 조준한 자리로 내던짐: 떨어진 자리 2.2m 안(무거울수록 넓음)의 적에게 피해 50×무게와 0.4초 기절. 던진 적은 그 70%를 입고 1.2초 기절. 폭탄병은 떨어진 자리에서 터짐' };
  const MOD = { dmgK: 1, knockK: 1, rK: 1, skip: null, sfx: 'swingHeavy', color: PC };

  // ---- hanging an enemy on the strings, and letting it go (every machine) ----
  function hang(h, e) {
    if (h.ppE && h.ppE !== e) unhang(h);
    h.ppE = e; h.ppU = e.uid; h.ppId = e.id; h.ppWait = 0; h.ppPull = 0.3;
    if (e.pp && e.pp.k !== 'hold') ON.delete(e);
    e.pp = { k: 'hold', by: h };
    if (!e.ppDraw) { e.ppX = e.x; e.ppZ = e.z; e.ppY = 0.3; }
    e.ppDraw = true; e.ppDanceUntil = 0; e.ppSettle = -1;
    ON.add(e);
    if (G.auth()) {
      // whatever it was doing stops: a fuse, a leap, a bash, a lasso's drag, a war cry's fright
      if (e.tele) { e.tele.kill(); e.tele = null; }
      e.state = 'move'; e.stateT = 0; e.hop = 0; e.pull = null; e.fear = 0;
      e.vx = 0; e.vz = 0; e.kvx = 0; e.kvz = 0;
    }
  }
  function unhang(h) {
    const e = h.ppE;
    h.ppE = null; h.ppId = null; h.ppWait = 0; h.ppHoldT = 0;
    // (it drops from where it was drawn: settle() lets it down onto where the game has it)
    if (e && e.pp && e.pp.k === 'hold' && e.pp.by === h) { e.pp = null; e.ppSettle = 0; }
  }
  // a dropped or landed enemy, drawn where it was let go, eases onto where the game has it: on the
  // host that's where it fell; on a guest it's the host's word, which comes a moment behind, so a
  // thrown one would otherwise jump back along its flight and slide in again
  function settle(e, dt) {
    e.ppSettle += dt;
    e.ppY = U.damp(e.ppY, 0, 14, dt);
    const d2 = U.dist2(e.x, e.z, e.ppX, e.ppZ);
    // (it waits a moment for the host's word to catch up before easing onto it)
    if (d2 < 0.36 || e.ppSettle > 0.35) { e.ppX = U.damp(e.ppX, e.x, 12, dt); e.ppZ = U.damp(e.ppZ, e.z, 12, dt); }
    if (e.ppSettle > 1 || (e.ppY < 0.04 && d2 < 0.03)) { e.ppSettle = -1; e.ppDraw = false; ON.delete(e); }
  }
  // (host) catch one: it must be a living monster, not a boss, not already on strings
  const free4 = (e) => e && e.alive && !e.isBoss && !e.pp && !(e.spawnT > 0);
  function grab(h, e) {
    if (!free4(e)) return false;
    G.Net.vis('ppHold', h.key, e.id, R1(e.x), R1(e.z));
    h.ppHoldT = h.ppHold0 = holdDur(h, e);
    h.res = 8;
    return true;
  }
  // (host) let go. how: 0 the strings gave (it drops, dazed), 1 it died, 3 the puppeteer fell or left
  function free(h, how) {
    const e = h.ppE;
    if (G.auth() && e && e.alive && how !== 1) {
      e.x = e.ppX; e.z = e.ppZ;
      G.World.resolve(e, e.r);
      if (how === 0) stun(e, PP.hold.snapStun);
    }
    G.Net.vis('ppFree', h.key, how, R1(e ? e.ppX : h.x), R1(e ? e.ppZ : h.z));
    h.res = 0;
  }
  // the nearest enemy that could be caught, within r of a spot
  function nearestFree(x, z, r) {
    let best = null, bd = r * r;
    G.Enemies.grid.query(x, z, r, (q) => {
      if (!free4(q)) return;
      const d = U.dist2(x, z, q.x, q.z);
      if (d < bd) { bd = d; best = q; }
    });
    return best;
  }

  // ---- where a held enemy hangs, this frame (every machine, from its own view of the puppeteer) ----
  const SP = { x: 0, y: 0, z: 0 };
  function spot(h, e) {
    const r0 = e.r || 0.6;
    let a, r, y;
    if (h.ppSpinT > 0) {
      // a turn and a half round the puppeteer, low and wide
      const k = 1 - h.ppSpinT / PP.spin.t;
      a = h.ppSpinA + h.ppSpinS * k * 3 * Math.PI; r = 2.9 + r0 * 0.6; y = 0.85;
    } else if (h.ppSwT > 0) {
      // across the swing's arc, from one side of the aim to the other, dipping as it passes
      const k = 1 - h.ppSwT / PP.swing.t, q = k * k * (3 - 2 * k);
      a = h.ppSwA + h.ppSwS * (2 * q - 1) * h.ppSwH; r = 2.2 + r0 * 0.6; y = 0.75 + Math.sin(k * Math.PI) * 0.35;
    } else {
      // up at the hand's side, swaying a little
      a = h.facing + 0.55; r = PP.hold.r + r0; y = PP.hold.lift + Math.sin(performance.now() / 330 + (e.phase || 0)) * 0.1;
    }
    SP.x = h.x + Math.cos(a) * r; SP.z = h.z + Math.sin(a) * r; SP.y = y;
    return SP;
  }
  function place(h, e, dt) {
    const s = spot(h, e), k = h.ppSwT > 0 || h.ppSpinT > 0 ? 30 : h.ppPull > 0 ? 9 : 11;
    e.ppX = U.damp(e.ppX, s.x, k, dt); e.ppZ = U.damp(e.ppZ, s.z, k, dt); e.ppY = U.damp(e.ppY, s.y, 8, dt);
    e.facing = Math.atan2(h.z - e.ppZ, h.x - e.ppX);
    if (G.auth()) { e.x = e.ppX; e.z = e.ppZ; }
  }

  // ---- the throw: a flight on every machine, the landing on the host ----
  // (ult: one of the ultimate's puppets, hurled at its end)
  function fly(h, e, x0, z0, y0, x1, z1, bounce, k, ult) {
    const L = U.dist(x0, z0, x1, z1), T = 0.28 + L / 34, H = 1.6 + L * 0.16;
    G.Net.vis('ppThrow', h.key, e.id, R1(x0), R1(z0), R1(y0), R1(x1), R1(z1), R2(T), R1(H));
    if (e.pp && e.pp.k === 'fly') { e.pp.bounce = bounce; e.pp.dk = k; e.pp.w = wOf(e); e.pp.ult = !!ult; }
  }
  function toss(h, a) {
    const e = h.ppE;
    if (!e || !e.alive) return;
    let x1 = a.x, z1 = a.z;
    const d = U.dist(h.x, h.z, x1, z1), ang = d > 0.01 ? Math.atan2(z1 - h.z, x1 - h.x) : h.facing;
    if (d > PP.toss.range) { x1 = h.x + Math.cos(ang) * PP.toss.range; z1 = h.z + Math.sin(ang) * PP.toss.range; }
    else if (d < 2.5) { x1 = h.x + Math.cos(ang) * 2.5; z1 = h.z + Math.sin(ang) * 2.5; }
    const p = freeSpot(x1, z1, e.r);
    fly(h, e, e.ppX, e.ppZ, e.ppY, p.x, p.z, cv(h, 'ppBounce') ? 1 : 0, 1);
  }
  // (host) it comes down: everything near is struck, and so is the thrown one (a bomber goes off)
  function land(e) {
    const p = e.pp, h = p.by, x = p.x1, z = p.z1;
    e.x = x; e.z = z;
    G.World.resolve(e, e.r);
    e.pp = null; e.ppDraw = false; ON.delete(e);
    if (!h || !h.stats || !e.alive) return;
    const s = h.stats, w = p.w || wOf(e), k = p.dk || 1, ult = !!p.ult;
    if (e.type === 'bomber') { boom(e, h, k); return; }
    // (the ultimate's puppets land as hard as a throw with no cards behind it, and count as the ultimate)
    const R = (PP.toss.r + PP.toss.rw * (w - 0.9)) * (ult ? 1 : s.lanceWidth);
    const dmg = (ult ? PP.dance.fling * w : PP.toss.dmg * w * k * s.lanceMult) * s.dmgMult;
    G.Net.vis('ppLand', R1(e.x), R1(e.z), R1(R), R2(w));
    C.forEachTarget(e.x, e.z, R, (t) => {
      if (t === e) return;
      const [kx, kz] = outward(t, e.x, e.z);
      C.damage(t, dmg, { kx, kz, knock: 9, source: ult ? 'ult' : 'skill', by: h });
      stun(t, PP.toss.stun);
    });
    C.damage(e, dmg * PP.toss.self, { canCrit: false, source: ult ? 'ult' : 'puppet', by: h });
    if (!e.alive) return;
    stun(e, PP.toss.selfStun);
    // '튕겨 던지기': it bounces once more, on down the way it was going
    if (p.bounce > 0) {
      const dx = p.x1 - p.x0, dz = p.z1 - p.z0, l = Math.hypot(dx, dz) || 1;
      const q = freeSpot(e.x + (dx / l) * PP.toss.bounce, e.z + (dz / l) * PP.toss.bounce, e.r);
      fly(h, e, e.x, e.z, 0, q.x, q.z, 0, PP.toss.bounceK * k);
    }
  }
  // (host) a bomber on the strings goes off where it is, among its own side and not ours
  function boom(e, h, k = 1) {
    if (e.exploded) return;
    e.exploded = true;
    const R = PP.toss.bombR, x = e.x, z = e.z, s = h && h.stats;
    G.Net.vis('boom', R1(x), R1(z), R1(R), 0xff8a2a, 0.3);
    if (s) C.forEachTarget(x, z, R, (t) => {
      if (t === e) return;
      const [kx, kz] = outward(t, x, z);
      C.damage(t, PP.toss.bomb * k * s.lanceMult * s.dmgMult, { kx, kz, knock: 11, source: 'explosion', by: h });
    });
    if (e.alive) { e.lastBy = h || e.lastBy; e.hp = 0; G.Enemies.kill(e); }
  }
  // (enemies.js, as a strung bomber dies)
  CL.ppBoom = (e) => boom(e, e.pp && e.pp.by, 0.8);

  // ---- the ultimate's puppets (host): each goes for the nearest of its own side and strikes ----
  function victim(e) {
    const R = PP.dance.reach;
    let best = null, bd = R * R, alt = null, ad = R * R;
    G.Enemies.grid.query(e.x, e.z, R, (q) => {
      if (q === e || !q.alive) return;
      const d = U.dist2(e.x, e.z, q.x, q.z);
      if (q.pp && q.pp.k === 'dance') { if (d < ad) { ad = d; alt = q; } }
      else if (!q.pp && d < bd) { bd = d; best = q; }
    });
    for (const t of G.Bosses.targets) {
      if (!t.alive) continue;
      const d = U.dist2(e.x, e.z, t.x, t.z);
      if (d < bd) { bd = d; best = t; }
    }
    // (nothing else near: the puppets turn on each other)
    return best || alt;
  }
  function dance(e, dt) {
    const p = e.pp, h = p.by;
    if (gone(h)) { cut(e); return true; }
    if (now() >= p.until) { fling(h, e, p); return true; }
    e.kvx = U.damp(e.kvx, 0, 6, dt); e.kvz = U.damp(e.kvz, 0, 6, dt);
    if (e.freeze > 0) { e.vx = 0; e.vz = 0; e.x += e.kvx * dt; e.z += e.kvz * dt; return true; }
    p.rt -= dt;
    if (p.rt <= 0 || !p.tg || !p.tg.alive) { p.rt = 0.35; p.tg = victim(e); }
    // jerky, like a doll worked by hand
    const sp = PP.dance.speed * (0.55 + 0.45 * Math.abs(Math.sin(now() * 6 + e.phase)));
    let mx = 0, mz = 0;
    const tg = p.tg;
    if (tg) {
      const dx = tg.x - e.x, dz = tg.z - e.z, d = Math.hypot(dx, dz) || 1, rr = e.r + (tg.r || 0.6) + 0.45;
      if (d > rr) { mx = dx / d; mz = dz / d; }
      e.facing = U.dampAngle(e.facing, Math.atan2(dz, dx), 12, dt);
      p.atk -= dt;
      if (p.atk <= 0 && d <= rr + 0.5) {
        p.atk = PP.dance.every;
        e.lunge = 1;
        C.damage(tg, PP.dance.hit * wOf(e) * h.stats.dmgMult, { kx: dx / d, kz: dz / d, knock: 5, source: 'ult', by: h });
      }
    } else {
      // nobody near to fight, not even another puppet: the strings pull it into beating itself
      p.atk -= dt;
      if (p.atk <= 0) {
        p.atk = PP.dance.every;
        e.lunge = 1;
        C.damage(e, PP.dance.hit * wOf(e) * PP.dance.self * h.stats.dmgMult, { canCrit: false, source: 'ult', by: h });
      }
    }
    e.vx = U.damp(e.vx, mx * sp, 8, dt); e.vz = U.damp(e.vz, mz * sp, 8, dt);
    e.x += (e.vx + e.kvx) * dt; e.z += (e.vz + e.kvz) * dt;
    e.moveAmt = Math.hypot(e.vx, e.vz) / Math.max(1, e.speed);
    return true;
  }
  // (host) the dance is over: the puppeteer draws its strings in and hurls every puppet at once at
  // where it aims, each to its own place round that spot (p.idx of p.n)
  function fling(h, e, p) {
    const D = PP.dance;
    let ax = h.aimX, az = h.aimZ;
    if (!Number.isFinite(ax + az)) { ax = h.x; az = h.z; }
    const n = Math.max(1, p.n || 1), i = p.idx || 0, a = i * 2.39996, r = n > 1 ? D.spread * Math.sqrt((i + 0.5) / n) : 0;
    let x1 = ax + Math.cos(a) * r, z1 = az + Math.sin(a) * r;
    const d = U.dist(e.x, e.z, x1, z1);
    if (d > D.flingRange) { const k = D.flingRange / d; x1 = e.x + (x1 - e.x) * k; z1 = e.z + (z1 - e.z) * k; }
    const q = freeSpot(x1, z1, e.r);
    e.ppDanceUntil = 0;
    fly(h, e, e.x, e.z, 0.6, q.x, q.z, 0, 1, true);
  }
  // (host) its strings are cut (its puppeteer is gone): it drops, dazed, and the fall hurts everything close by
  function cut(e) {
    const p = e.pp, h = p && p.by;
    e.pp = null; e.ppDanceUntil = 0; ON.delete(e);
    if (!G.auth()) return;
    G.Net.vis('ppCut', R1(e.x), R1(e.z), e.id);
    stun(e, PP.dance.stun);
    if (!h || !h.stats) return;
    const R = PP.dance.cutR, x = e.x, z = e.z, dmg = PP.dance.cut * h.stats.dmgMult;
    C.forEachTarget(x, z, R, (t) => { const [kx, kz] = outward(t, x, z); C.damage(t, dmg, { kx, kz, knock: 6, source: 'ult', by: h }); });
  }
  // (enemies.js, host, every frame for an enemy on strings) true: its own mind sits this frame out
  CL.ppStep = function (e, dt) {
    const p = e.pp;
    if (p.k === 'dance') return dance(e, dt);
    e.vx = 0; e.vz = 0; e.kvx = 0; e.kvz = 0; e.moveAmt = 0;
    return true;
  };

  // ---- the strings themselves: thin glowing threads, drawn fresh every frame ----
  const THN = 48;
  let TH = null;
  const tV = new THREE.Vector3(), tA = new THREE.Vector3(), tB = new THREE.Vector3(), tQ = new THREE.Quaternion(), tM = new THREE.Matrix4(), tS = new THREE.Vector3(), UP_ = new THREE.Vector3(0, 1, 0);
  function threads() {
    if (!TH) {
      const g = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).translate(0, 0.5, 0);
      TH = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: U.hdr(PC, 1.35), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false }), THN);
      TH.frustumCulled = false; TH.renderOrder = 7; TH.count = 0;
    }
    if (!TH.parent && G.Render.scene) G.Render.scene.add(TH);
    return TH;
  }
  let thN = 0;
  function seg(ax, ay, az, bx, by, bz, w = 0.02) {
    if (thN >= THN) return;
    tA.set(ax, ay, az); tB.set(bx - ax, by - ay, bz - az);
    const L = tB.length();
    if (L < 0.05) return;
    tQ.setFromUnitVectors(UP_, tB.multiplyScalar(1 / L));
    TH.setMatrixAt(thN++, tM.compose(tA, tQ, tS.set(w, L, w)));
  }
  function drawThreads() {
    threads();
    thN = 0;
    for (const h of HS.list) {
      if (!isPup(h) || !h.alive || !h.group.visible || !h.parts.cross) continue;
      h.parts.cross.getWorldPosition(tV);
      const f = h.facing, sx = -Math.sin(f) * 0.3, sz = Math.cos(f) * 0.3;
      const e = h.ppE;
      if (e && e.ppDraw && e.alive) {
        // three strings from the control to the head and both shoulders of what hangs on it
        const ex = e.ppX, ez = e.ppZ, ty = hy(ex, ez) + e.ppY + (e.h || 1.2) * 0.92, dx = ex - h.x, dz = ez - h.z, d = Math.hypot(dx, dz) || 1, px = (-dz / d) * (e.r || 0.6) * 0.7, pz = (dx / d) * (e.r || 0.6) * 0.7;
        seg(tV.x, tV.y, tV.z, ex, ty + 0.1, ez);
        seg(tV.x + sx, tV.y, tV.z + sz, ex + px, ty - 0.25, ez + pz);
        seg(tV.x - sx, tV.y, tV.z - sz, ex - px, ty - 0.25, ez - pz);
      }
      // a long string down to each dancing puppet (from the giant control in the sky while the show is
      // on: ultart.js keeps h.ppShowEnds, its bars' ends, and the strings there are thicker)
      const ends = h.ppShowEnds;
      for (const q of ON) {
        if (!q.pp || q.pp.k !== 'dance' || q.pp.by !== h || !q.alive) continue;
        const top = (q.y || hy(q.x, q.z)) + (q.h || 1.2) + 0.25;
        if (ends) { const p = ends[(q.pp.idx || 0) % ends.length]; seg(p.x, p.y, p.z, q.x, top, q.z, 0.045); }
        else seg(tV.x, tV.y + 0.1, tV.z, q.x, top, q.z, 0.017);
      }
      // and the leftover strings, taut round a bound boss's shoulders
      if (h.ppBindN > 0 && performance.now() < h.ppBindEnd) {
        const B = bossNear(h);
        if (B) {
          const by = (B.y || hy(B.x, B.z)) + Math.max(2, (B.h || 3) * 0.8), br = Math.max(1, (B.r || 2) * 0.7), t0 = performance.now() / 900;
          for (let k = 0; k < h.ppBindN; k++) {
            const a = (k / h.ppBindN) * TAU + t0, p = ends ? ends[k % ends.length] : null;
            if (p) seg(p.x, p.y, p.z, B.x + Math.cos(a) * br, by, B.z + Math.sin(a) * br, 0.05);
            else seg(tV.x, tV.y + 0.1, tV.z, B.x + Math.cos(a) * br, by, B.z + Math.sin(a) * br, 0.02);
          }
        }
      }
    }
    TH.count = thN;
    TH.instanceMatrix.needsUpdate = true;
  }

  // ---- every frame, every machine: what hangs, what flies, what dances ----
  CL.ticks.push((dt) => {
    for (const h of HS.list) {
      if (!isPup(h)) continue;
      // told to hold one whose copy hasn't come yet: look again
      if (!h.ppE && h.ppWait > 0) {
        h.ppWait -= dt;
        const q = G.Enemies.byId(h.ppId);
        if (q && q.alive) hang(h, q);
      }
      const e = h.ppE;
      if (!e) continue;
      if (!e.alive || e.uid !== h.ppU) {
        // it died on the strings ('끊기지 않는 실': they move on to the nearest one)
        if (G.auth()) {
          const x = e.ppX, z = e.ppZ;
          unhang(h);
          const q = cv(h, 'ppEndless') && h.alive ? nearestFree(x, z, PP.endless) : null;
          if (!(q && grab(h, q))) free(h, 1);
        } else {
          // (a copy can drop out of one snapshot and come back: look for it a moment before
          // letting go; the host's own word settles it either way)
          const id = h.ppId;
          unhang(h);
          h.ppId = id; h.ppWait = 0.6;
        }
        continue;
      }
      if (G.auth()) {
        if (gone(h)) { free(h, 3); continue; }
        h.ppHoldT -= dt;
        h.res = Math.max(0, Math.ceil((8 * h.ppHoldT) / Math.max(0.1, h.ppHold0)));
        if (h.ppHoldT <= 0) { free(h, 0); continue; }
      }
      h.ppPull = Math.max(0, (h.ppPull || 0) - dt);
      place(h, e, dt);
    }
    for (const e of ON) {
      const p = e.pp;
      if (!e.alive) { ON.delete(e); continue; }
      if (!p) { if (e.ppSettle >= 0) settle(e, dt); else { e.ppDraw = false; ON.delete(e); } continue; }
      // held by someone who has left the game: it drops where it hung
      if (p.k === 'hold' && HS.list.indexOf(p.by) < 0) {
        e.pp = null; e.ppSettle = 0;
        if (G.auth()) { e.x = e.ppX; e.z = e.ppZ; G.World.resolve(e, e.r); }
        continue;
      }
      if (p.k === 'fly') {
        p.t += dt;
        const k = Math.min(1, p.t / p.T);
        e.ppX = U.lerp(p.x0, p.x1, k); e.ppZ = U.lerp(p.z0, p.z1, k);
        e.ppY = p.y0 * (1 - k) + p.H * 4 * k * (1 - k);
        if (Math.random() < 0.6) G.FX.trail(e.ppX, hy(e.ppX, e.ppZ) + e.ppY + (e.h || 1.2) * 0.5, e.ppZ, PC, 0.5, 0.25, 2);
        if (G.auth()) { e.x = e.ppX; e.z = e.ppZ; }
        if (k >= 1) { if (G.auth()) land(e); else { e.pp = null; e.ppSettle = 0; } }
      } else if (p.k === 'dance' && !G.auth() && performance.now() > p.endL) {
        // (a guest's game clock moves in whole seconds: the host's ppCut ends a dance there, and
        // this is only in case that word never came)
        e.pp = null; e.ppDanceUntil = 0; ON.delete(e);
      }
    }
    drawThreads();
  });
  // a new run: nothing hangs on anything
  CL.clears.push(() => {
    for (const e of ON) { e.pp = null; e.ppDraw = false; e.ppDanceUntil = 0; e.ppSettle = -1; }
    ON.clear();
    for (const h of HS.list) if (isPup(h)) { h.ppE = null; h.ppId = null; h.ppWait = 0; }
    if (TH) TH.count = 0;
  });

  // ---- the skills, as the caster and the host run them ----
  // slot 1: the thread out (empty-handed) or the throw (holding); which one travels with the cast
  function thread(h, a) {
    const s = h.stats, ang = a.ang;
    h.facing = ang;
    if (shows(h)) vb(h, 'ppThread', R1(h.x), R1(h.z), R2(ang), h.key);
    if (!h.auth || h.ppE) return;
    let best = null, bp = 1e9;
    C.line(h.x, h.z, ang, PP.grab.len, PP.grab.w, (t, p) => { if (p < bp && !(t.pp && t.pp.k !== 'dance')) { bp = p; best = t; } });
    if (!best) return;
    if (best.isBoss) {
      C.damage(best, PP.grab.boss * s.lanceMult * s.dmgMult, { source: 'skill', by: h });
      slow(best, PP.grab.bossSlow, 2);
      return;
    }
    // (a dancing puppet caught on the thread comes off its string and onto this one)
    if (best.pp && best.pp.k === 'dance') { best.pp = null; best.ppDanceUntil = 0; ON.delete(best); }
    C.damage(best, PP.grab.dmg * s.lanceMult * s.dmgMult, { source: 'skill', by: h });
    if (best.alive) grab(h, best);
  }
  function hurl(h, a) {
    const ang = Math.atan2(a.z - h.z, a.x - h.x);
    if (Number.isFinite(ang)) h.facing = ang;
    if (h === G.Player && !h.auth) G.Audio.play('throw');
    if (!h.auth) return;
    toss(h, a);
  }

  def({
    id: 'puppet', tier: 3, name: '인형사', role: '적을 실에 매달아 휘두르는 꼭두각시 장인', emblem: 'marionette', css: '#c4b2f0', energy: PC, ultDur: 6, orb: false,
    resource: { max: 8, name: '실' },
    trait: { name: '꼭두각시', desc: '실에 매단 적은 움직이지도 공격하지도 못하고 인형사의 무기가 됩니다. 그동안 기본 공격은 그 적을 휘두르는 공격으로 바뀌고, 무거운 적일수록 세게(최대 2배), 느리게 휘두릅니다. 휘두를 때마다 매단 적도 피해의 절반을 입습니다. 실은 8초(정예 5초)가 지나면 끊어지며, 보스는 매달 수 없습니다.' },
    basic: { name: '실바늘', icon: 'needle', desc: '빠르게 날아가 적 하나를 꿰뚫는 바늘 / 적을 매단 동안: 그 적을 휘둘러 앞쪽을 넓게 후려침', spread: 0.08, sfx: 'needle' },
    stats(s) { s.maxHp = 105; s.armor += 1; s.dmg = 9; s.fireRate = 4.2; s.projSpeed = 40; s.projLife = 0.5; s.projSize = 0.75; s.pierce += 1; },
    basicOf: (h) => (h.ppE ? SWING : h.cls.basic),
    cardAlt: {
      multishot: { desc: (l, h) => `한 번에 쏘는 바늘 <b>+1</b> (지금 ${h ? h.stats.projCount : 1}개) / 매단 적을 휘두를 때: 더 넓고 세짐` },
      echo: { desc: '<b>30%</b> 확률로 한 번 더 발사 / 매단 적을 휘두를 때: 한 번 더 휘두름' },
    },
    skills: [
      { name: '실 걸기', icon: 'thread', kind: 'aim', cd: 6, range: PP.toss.range, line: () => ({ len: PP.grab.len, w: PP.grab.w }),
        desc: '조준한 쪽으로 실을 쏘아 처음 닿는 적(보스 제외)을 끌어와 매닮(피해 20). 보스는 피해 30에 2초 느려짐. 적을 매단 동안에는 내던지기로 바뀜',
        up: '실 걸기·내던지기 피해 <b>+45%</b>, 떨어지는 범위 <b>+20%</b>',
        view: (h) => (h.ppE ? TOSS : null),
        use(h, a) { if ((a.ch || 0) >= 0.5) hurl(h, a); else thread(h, a); } },
      { name: '휘돌리기', icon: 'twirl', kind: 'self', cd: 8,
        desc: '매단 적을 크게 한 바퀴 반 휘돌려 4.8m 안의 적에게 피해 40×무게와 0.5초 기절, 멀리 밀쳐 냄. 매단 적이 없으면 7m 안의 가장 가까운 적부터 끌어와 매닮',
        up: '휘돌리기 대기시간 <b>-15%</b>, 기절 <b>+0.5초</b>',
        use(h) {
          const side = h.swingSide || 1;
          if (shows(h)) vb(h, 'ppSpin', h.key, side);
          if (!h.auth) return;
          if (!h.ppE) { const q = nearestFree(h.x, h.z, PP.spin.grabR); if (q) grab(h, q); }
          const s = h.stats;
          // (struck as the swing comes round: a caught one has a moment to fly in)
          G.Enemies.later(0.16, () => {
            if (!h.alive) return;
            const e = h.ppE, w = e ? wOf(e) : 0, R = e ? PP.spin.r : PP.spin.bareR, dmg = (e ? PP.spin.dmg * w : PP.spin.bare) * s.dmgMult, st = PP.spin.stun + extra(s);
            C.forEachTarget(h.x, h.z, R, (t) => {
              if (t === e) return;
              const [kx, kz] = outward(t, h.x, h.z);
              C.damage(t, dmg, { kx, kz, knock: e ? 12 : 6, source: 'skill', by: h });
              if (e) stun(t, st);
            });
            if (e && e.alive) C.damage(e, dmg * PP.spin.self, { canCrit: false, source: 'puppet', by: h });
          });
        } },
      { name: '줄타기', icon: 'zipline', kind: 'place', cd: 9, range: PP.zip.range, ring: () => 1.2,
        desc: '정한 자리로 실을 걸고 순식간에 건너감(그동안 무적). 지나는 길의 적에게 피해 20과 1.5초 둔화. 매단 적이 있으면 함께 끌려가며 길의 적에게 피해 40×무게를 더함',
        up: '줄타기 피해 <b>+40%</b>, 폭 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, x0 = h.x, z0 = h.z;
          let ang = Math.atan2(a.z - z0, a.x - x0);
          if (!Number.isFinite(ang)) ang = h.facing;
          if (h.drive === 'input') {
            const [x1, z1] = reach(x0, z0, ang, Math.min(PP.zip.range, U.dist(x0, z0, a.x, a.z)), 0.55);
            a.x = x1; a.z = z1;
            const len = U.dist(x0, z0, x1, z1);
            h.facing = ang;
            if (len > 0.3) { h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) }; h.dashT = len / 46; }
            h.invuln = Math.max(h.invuln, len / 46 + 0.2);
          }
          const x1 = a.x, z1 = a.z, len = Math.max(0.5, U.dist(x0, z0, x1, z1));
          if (shows(h)) vb(h, 'ppZip', R1(x0), R1(z0), R1(x1), R1(z1), h.key);
          if (!h.auth) return;
          const held = h.ppE, w = held ? wOf(held) : 0, W = PP.zip.w * s.meteorRadius, px = -Math.sin(ang), pz = Math.cos(ang);
          const dmg = (PP.zip.dmg + (held ? PP.zip.drag * w : 0)) * s.meteorMult * s.dmgMult;
          C.line(x0, z0, ang, len + 1, W, (t) => {
            if (t === held) return;
            // (thrown aside, off the line)
            const sd = (t.x - x0) * px + (t.z - z0) * pz >= 0 ? 1 : -1;
            C.damage(t, dmg, { kx: px * sd, kz: pz * sd, knock: 8, source: 'skill', by: h });
            slow(t, PP.zip.slow, 1.5);
          });
          if (held && held.alive) C.damage(held, PP.zip.drag * w * PP.zip.self * s.meteorMult * s.dmgMult, { canCrit: false, source: 'puppet', by: h });
        } },
    ],
    ult: { name: '꼭두각시 군무', icon: 'puppets', desc: '13m 안에서 가장 강한 적 여섯(보스 제외)에 실을 걸어 6초 동안 조종: 인형이 된 적은 곁의 적에게 달려들어 0.8초마다 공격(피해 26×무게)하고, 곁에 아무도 없으면 제 몸을 때림. 남은 실(둘 이상)은 보스를 묶어 40% 느리게 하고 0.5초마다 실 하나당 피해 8. 끝나면 인형들을 조준한 곳으로 한꺼번에 내던짐: 떨어진 자리 2.2m(무거울수록 넓음)에 피해 45×무게와 0.4초 기절, 던져진 인형은 그 70%를 입음' },
    // the thread or the throw, as the caster's hands had it
    castArgs(h, i, a) { if (i === 1) a.ch = h.ppE ? 1 : 0; },
    viewKey: (h) => (h.ppE ? 1 : 0),
    // a heavier weight swings slower
    rateK: (h) => (h.ppE ? PP.swing.rate / Math.sqrt(wOf(h.ppE)) : 1),
    // each swing (every machine): the weight's arc to draw, its heft in the blow, and the swung enemy
    // left out of what it hits
    swingMod(h) {
      const e = h.ppE;
      if (!e) return null;
      const s = h.stats, w = wOf(e), n = Math.max(1, s.projCount) + (s.sweep || 0);
      h.ppSwT = PP.swing.t; h.ppSwA = Math.atan2(h.aimZ - h.z, h.aimX - h.x); h.ppSwS = -(h.swingSide || 1);
      h.ppSwH = Math.min(Math.PI, (SWING.melee.arc * (1 + 0.25 * (n - 1))) / 2);
      MOD.dmgK = w * (1 + PP.swing.silk * cv(h, 'ppSilk')); MOD.knockK = w; MOD.rK = 1 + 0.08 * (w - 1); MOD.skip = e;
      if (h === G.Player && w > 1.3) G.Render.shake(0.06 * w);
      return MOD;
    },
    // (host) the swung enemy takes its share of the blow
    onSwing(h) {
      const e = h.ppE;
      if (!e || !e.alive) return;
      const s = h.stats;
      C.damage(e, s.dmg * s.dmgMult * SWING.dmgK * MOD.dmgK * PP.swing.self, { canCrit: false, source: 'puppet', by: h });
    },
    timers(h, dt) {
      if (h.ppSwT > 0) h.ppSwT = Math.max(0, h.ppSwT - dt);
      if (h.ppSpinT > 0) h.ppSpinT = Math.max(0, h.ppSpinT - dt);
    },
    reset(h) {
      if (h.ppE) unhang(h);
      h.ppBind = null; h.ppBindN = 0; h.ppBindEnd = 0;
      h.ppE = null; h.ppId = null; h.ppU = 0; h.ppWait = 0; h.ppPull = 0; h.ppHoldT = 0; h.ppHold0 = 1;
      h.ppSwT = 0; h.ppSwA = 0; h.ppSwS = 1; h.ppSwH = 1.2; h.ppSpinT = 0; h.ppSpinA = 0; h.ppSpinS = 1;
    },
    ultStart(h) {
      const D = PP.dance, list = [];
      let boss = false;
      G.Net.vis('ultFx', 'puppet', R1(h.x), R1(h.z), h.key);
      C.forEachTarget(h.x, h.z, D.r, (t) => {
        if (t.isBoss) { boss = true; return; }
        if (free4(t)) list.push(t);
      });
      // the strongest first (they make the best puppets), then the nearest
      list.sort((a, b) => b.maxHp - a.maxHp || U.dist2(a.x, a.z, h.x, h.z) - U.dist2(b.x, b.z, h.x, h.z));
      const pick = list.slice(0, D.n);
      if (pick.length) G.Net.vis('ppDance', h.key, pick.map((t) => t.id), R1(h.ultT));
      // the strings left over (two at least) go to a boss in reach
      h.ppBind = null;
      if (boss) {
        const n = Math.max(D.bossMin, D.n - pick.length);
        h.ppBind = { n, until: now() + h.ultT };
        G.Net.vis('ppBind', h.key, n, R1(h.ultT));
      }
      h.ultTick = D.bossTick;
    },
    // (host) a bound boss is held back and cut into by every string on it
    ultTick(h) {
      const D = PP.dance, b = h.ppBind;
      h.ultTick = D.bossTick;
      if (!b || now() > b.until) return;
      const t = bossNear(h);
      if (!t) return;
      C.damage(t, D.bossDmg * b.n * h.stats.dmgMult, { canCrit: false, source: 'ult', by: h });
      slow(t, D.bossSlow, D.bossTick + 0.25);
    },
    model(h, add, M) {
      const porcelain = skin(h, 0xf4efe6, { roughness: 0.35, metalness: 0.05 }), wood = skin(h, 0x7a4e2e, { roughness: 0.8 }), plum = skin(h, 0x4a2a66, { roughness: 0.7 });
      const glow = shine(h, PV, 2.6), silk = shine(h, PC, 2.2);
      // a porcelain mask with painted eyes and a violet tear
      add(new THREE.SphereGeometry(0.2, 14, 10).scale(1.08, 1.2, 0.62), porcelain, 0, 1.8, -0.15);
      for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.045, 8, 6).scale(1.4, 0.6, 0.5), M.dark, sx * 0.08, 1.84, -0.27);
      add(new THREE.BoxGeometry(0.022, 0.08, 0.02), glow, -0.085, 1.76, -0.268);
      // a harlequin's cap: two drooping horns, a bell on each tip
      for (const sx of [-1, 1]) {
        const c = add(new THREE.ConeGeometry(0.11, 0.5, 8), sx > 0 ? plum : M.cape, sx * 0.2, 1.98, 0.02);
        c.rotation.z = -sx * 2.0;
        add(new THREE.SphereGeometry(0.055, 8, 6), M.gold, sx * 0.45, 1.86, 0.02);
      }
      // a ruff at the neck
      add(new THREE.TorusGeometry(0.27, 0.075, 8, 22), porcelain, 0, 1.57, 0).rotation.x = Math.PI / 2;
      // the control (a marionette's cross) held up in the right hand, strings hanging from it
      const cr = new THREE.Group();
      cr.position.set(0.5, 2.02, -0.2);
      h.body.add(cr);
      part(h, cr, new THREE.BoxGeometry(0.05, 0.32, 0.05), wood, 0, -0.14, 0);
      part(h, cr, new THREE.BoxGeometry(0.56, 0.05, 0.05), wood, 0, 0, 0);
      part(h, cr, new THREE.BoxGeometry(0.05, 0.05, 0.36), wood, 0, 0.01, 0);
      for (const [x, z] of [[-0.28, 0], [0.28, 0], [0, -0.18], [0, 0.18]]) part(h, cr, new THREE.SphereGeometry(0.035, 6, 5), glow, x, 0, z);
      const dang = new THREE.Group();
      cr.add(dang);
      for (const [x, z] of [[-0.28, 0], [0.28, 0], [0, -0.18]]) {
        part(h, dang, new THREE.BoxGeometry(0.012, 0.6, 0.012), silk, x, -0.3, z);
        part(h, dang, new THREE.SphereGeometry(0.03, 6, 5), glow, x, -0.6, z);
      }
      h.parts.cross = cr; h.parts.dang = dang;
    },
    anim(h, dt, t) {
      const cr = h.parts.cross;
      if (!cr) return;
      const held = !!h.ppE, ult = h.ultT > 0;
      cr.position.y = U.damp(cr.position.y, (ult ? 2.6 : held ? 2.12 : 2.02) + Math.sin(t * (ult ? 9 : 2.4)) * (ult ? 0.08 : 0.04), 10, dt);
      // a jerk of the hand with every swing; a waggle while the puppets dance
      const sw = h.ppSwT > 0 ? Math.sin((1 - h.ppSwT / PP.swing.t) * Math.PI) : 0;
      cr.rotation.z = U.damp(cr.rotation.z, ult ? Math.sin(t * 11) * 0.35 : held ? -0.25 - sw * 0.5 : Math.sin(t * 1.7) * 0.08, 14, dt);
      cr.rotation.x = U.damp(cr.rotation.x, ult ? Math.cos(t * 8) * 0.25 : held ? 0.2 : 0, 10, dt);
      h.parts.dang.visible = !held;
    },
    look(h) {
      if (Math.random() > 0.5 || !h.parts.cross) return;
      h.parts.cross.getWorldPosition(tV);
      G.FX.P.emit(tV.x + U.rand(-0.4, 0.4), tV.y, tV.z + U.rand(-0.4, 0.4), 0, -U.rand(1, 2.5), 0, 0.7, 0.25, 0.03, 2.2, 1.9, 2.6, 1, 0.4, 0);
    },
  });
  cards('puppet', [
    UPD('ppSilk', '질긴 실', 'thread', 'common', 3, (l) => `실이 <b>${2 * l}초</b> 더 버티고, 휘두르는 피해 <b>+${8 * l}%</b>`, (s) => { s.ppSilk = (s.ppSilk || 0) + 1; }),
    UPD('ppBounce', '튕겨 던지기', 'hurl', 'epic', 1, () => '내던진 적이 한 번 더 튀어 <b>4.5m</b> 앞에 다시 떨어짐(60%)', (s) => { s.ppBounce = 1; }),
    UPD('ppEndless', '끊기지 않는 실', 'marionette', 'legendary', 1, () => '매단 적이 쓰러지면 실이 <b>5m</b> 안의 다른 적에게 저절로 옮겨 감', (s) => { s.ppEndless = 1; }),
  ]);

  // ---- what every machine sees ----
  // the thread shoots out (and comes back empty, or taut with what it caught: ppHold)
  V.ppThread = (x, z, a, key) => {
    x = +x || 0; z = +z || 0; a = +a || 0;
    const y = hy(x, z) + 1.5, L = PP.grab.len, T = 0.14;
    G.FX.emitter(T, (e) => {
      const q = Math.min(1, e.t / T);
      G.FX.trail(x + Math.cos(a) * L * q, y, z + Math.sin(a) * L * q, PC, 0.32, 0.2, 2.8);
    });
    G.FX.beam(x, y, z, a, L, 0.08, PC, 0.16);
    G.Audio.play('thread');
    if (mine(key)) G.Render.shake(0.05);
  };
  V.ppHold = (key, id, x, z) => {
    const h = ownerOf(key);
    if (!h) return;
    const e = G.Enemies.byId(+id);
    if (e && e.alive) hang(h, e);
    else { unhang(h); h.ppId = +id; h.ppWait = 1; }
    // the throw is ready at once
    h.cd.s1 = Math.min(h.cd.s1, 0.3);
    x = +x || 0; z = +z || 0;
    G.FX.lightning(h.x, h.y + 2.2, h.z, x, hy(x, z) + 1.2, z, PC, 0.08, 0.18, 0.25);
    G.FX.burst(x, hy(x, z) + 1, z, { count: 12, color: PV, intensity: 2.6, speed: [2, 5], life: [0.2, 0.4], size: [0.3, 0.03] });
    if (near(x, z) > 0.4) G.Audio.play('pluck');
  };
  V.ppFree = (key, how, x, z) => {
    const h = ownerOf(key);
    if (!h) return;
    unhang(h);
    how |= 0;
    if (how === 0 || how === 1) h.cd.s1 = Math.max(h.cd.s1, PP.hold.cd);
    if (how === 0) {
      x = +x || 0; z = +z || 0;
      G.FX.spark(x, hy(x, z) + 1.6, z, PC, 10, 6);
      if (near(x, z) > 0.4) G.Audio.play('snap');
    }
  };
  V.ppThrow = (key, id, x0, z0, y0, x1, z1, T, H) => {
    const h = ownerOf(key), e = G.Enemies.byId(+id);
    if (h && h.ppE && (h.ppE === e || h.ppId === +id)) unhang(h);
    if (!e || !e.alive) return;
    ON.delete(e);
    // (a puppet of the ultimate, hurled at its end, stops dancing here too)
    e.ppDanceUntil = 0;
    // (it leaves from where this machine draws it: a guest's own hand is ahead of the host's copy of it,
    // and starting from the host's spot would pull it back first; where it lands is the host's)
    if (e.ppDraw) { x0 = e.ppX; z0 = e.ppZ; y0 = e.ppY; }
    e.pp = { k: 'fly', by: h, x0: +x0 || 0, z0: +z0 || 0, y0: +y0 || 0, x1: +x1 || 0, z1: +z1 || 0, t: 0, T: U.clamp(+T || 0.5, 0.1, 2), H: U.clamp(+H || 2, 0, 8) };
    e.ppDraw = true; e.ppSettle = -1; e.ppX = e.pp.x0; e.ppZ = e.pp.z0; e.ppY = e.pp.y0;
    ON.add(e);
    if (!(mine(key) && !G.auth())) G.Audio.play('throw');
  };
  V.ppLand = (x, z, r, w) => {
    x = +x || 0; z = +z || 0; r = U.clamp(+r || 2, 0.5, 6); w = U.clamp(+w || 1, 0.5, 2.5);
    const y = hy(x, z);
    G.FX.ring(x, y + 0.2, z, 0.3, r, 0.35, PC, 2.6);
    G.FX.burst(x, y + 0.3, z, { count: Math.round(14 + 10 * w), color: 0xd8c8b0, intensity: 1.4, spread: 'ring', speed: [3, 7 + 2 * w], life: [0.3, 0.6], size: [0.5, 0.1], up: 2, drag: 3 });
    G.FX.smoke(x, y + 0.3, z, Math.round(3 + 2 * w), 0x6a5a70, 1 + 0.4 * w, 2);
    G.Audio.play('slam');
    const k = near(x, z);
    if (k > 0.5) G.Render.shake(0.12 * w * k);
  };
  V.ppSpin = (key, side) => {
    const h = ownerOf(key);
    if (!h) return;
    h.ppSpinT = PP.spin.t; h.ppSpinS = side < 0 ? -1 : 1;
    h.ppSpinA = h.ppE ? Math.atan2(h.ppE.ppZ - h.z, h.ppE.ppX - h.x) : h.facing;
    G.FX.ring(h.x, h.y + 0.4, h.z, 1, PP.spin.r, 0.4, PC, 2.4);
    G.FX.emitter(PP.spin.t, (e) => {
      const a = h.ppSpinA + h.ppSpinS * (e.t / PP.spin.t) * 3 * Math.PI, r = 3.2;
      G.FX.trail(h.x + Math.cos(a) * r, h.y + 1.1, h.z + Math.sin(a) * r, PC, 0.45, 0.3, 2.4);
    });
    G.Audio.play('whirl');
    if (mine(key)) G.Render.shake(0.12);
  };
  V.ppZip = (x0, z0, x1, z1, key) => {
    x0 = +x0 || 0; z0 = +z0 || 0; x1 = +x1 || 0; z1 = +z1 || 0;
    const a = Math.atan2(z1 - z0, x1 - x0), L = U.dist(x0, z0, x1, z1), y = hy(x0, z0) + 1.7;
    G.FX.beam(x0, y, z0, a, L + 0.6, 0.07, PC, 0.3);
    for (let i = 0; i < 10; i++) { const q = Math.random() * L; G.FX.trail(x0 + Math.cos(a) * q, y + U.rand(-0.3, 0.2), z0 + Math.sin(a) * q, PC, 0.35, 0.3, 2.4); }
    G.FX.ring(x1, hy(x1, z1) + 0.2, z1, 0.3, 1.6, 0.25, PC, 2.2);
    G.Audio.play('thread'); G.Audio.play('dash');
  };
  V.ppDance = (key, ids, dur) => {
    const h = ownerOf(key);
    if (!h || !Array.isArray(ids)) return;
    const D = U.clamp(+dur || 6, 1, 12), until = now() + D, endL = performance.now() + (D + 1.2) * 1000, host = G.auth(), list = ids.slice(0, 12);
    list.forEach((id, idx) => {
      const e = G.Enemies.byId(+id);
      if (!e || !e.alive || e.pp) return;
      // (idx of n: where round the aimed spot it lands when it is hurled at the end)
      e.pp = { k: 'dance', by: h, until, endL, atk: U.rand(0.15, 0.5), tg: null, rt: 0, idx, n: list.length };
      // (the violet tint and the bob last until its strings are cut: on a guest that's the host's ppCut)
      e.ppDanceUntil = host ? until : 1e9; e.ppDraw = false; e.ppSettle = -1;
      ON.add(e);
      if (G.auth()) { if (e.tele) { e.tele.kill(); e.tele = null; } e.state = 'move'; e.stateT = 0; e.hop = 0; e.pull = null; e.fear = 0; }
      // a string drops on it from above
      const y = e.y || hy(e.x, e.z);
      G.FX.lightning(e.x, y + 10, e.z, e.x, y + (e.h || 1.2), e.z, PC, 0.06, 0.3, 0.15);
      G.FX.burst(e.x, y + (e.h || 1.2), e.z, { count: 14, color: PV, intensity: 2.6, speed: [2, 5], life: [0.3, 0.5], size: [0.35, 0.03] });
    });
    G.Audio.play('tangle');
  };
  // the strings left over go to a boss: drawn to it until they let go (every machine draws them; the
  // host deals what they do, in ultTick)
  V.ppBind = (key, n, dur) => {
    const h = ownerOf(key);
    if (!h) return;
    h.ppBindN = U.clamp(+n || 0, 0, 12) | 0;
    h.ppBindEnd = performance.now() + U.clamp(+dur || 0, 0, 12) * 1000;
    const B = bossNear(h);
    if (B) {
      const y = (B.y || hy(B.x, B.z)) + 3;
      for (let k = 0; k < h.ppBindN; k++) G.FX.lightning(B.x + U.rand(-1, 1), y + 9, B.z + U.rand(-1, 1), B.x, y, B.z, PC, 0.07, 0.3, 0.15);
      G.FX.burst(B.x, y, B.z, { count: 20, color: PV, intensity: 2.6, speed: [3, 7], life: [0.3, 0.5], size: [0.4, 0.04] });
    }
    G.Audio.play('tangle');
  };
  V.ppCut = (x, z, id) => {
    x = +x || 0; z = +z || 0;
    const e = id != null ? G.Enemies.byId(+id) : null;
    if (e && !G.auth()) { if (e.pp && e.pp.k === 'dance') { e.pp = null; ON.delete(e); } e.ppDanceUntil = 0; }
    const y = hy(x, z);
    G.FX.spark(x, y + 1.6, z, PC, 8, 6);
    G.FX.ring(x, y + 0.2, z, 0.3, PP.dance.cutR, 0.3, PV, 2.4);
    G.FX.burst(x, y + 0.3, z, { count: 10, color: 0xd8c8b0, intensity: 1.3, spread: 'ring', speed: [2, 5], life: [0.3, 0.5], size: [0.4, 0.08], drag: 3 });
    if (near(x, z) > 0.45) G.Audio.play('snap');
  };
})();
