// ============================================================
// SHARDFALL - classes3: five more heroes, built with what classes.js lends (G.Classes.kit)
//   volt       a brawler made of lightning: charge, the flash steps, overload, the thunder drop,
//              the thunder god
//   alchemist  poison flasks, the acid cloud, the healing elixir, the stone that turns to gold, the
//              cauldron
//   bloodmage  pays for its spells in its own blood and drinks it back: the blood lance, the pact,
//              the hemorrhage, the blood moon
//   astral     calls the constellations down: the archer, the lion, the swan (one of the three
//              always rising, brightest when called), and the Big Dipper
//   talisman   talismans that stick and go off together, the fox spirit, the barrier, the sealing
//              talisman, the nine-tailed fox
// Same rules as the others: the caster's machine runs a skill at once, the host deals the damage,
// and what stays on the field is made by visual events on every machine.
// ============================================================
(() => {
  const G = window.G, U = G.U, C = G.Combat, HS = G.Heroes, CL = G.Classes, K = CL.kit;
  const { def, scene, hy, vb, shows, mine, near, extra, sid, stun, slow, inCone, reach, freeSpot, later, mat, geo, std, glowM, addM, face, flap, grow, dropMesh,
    addMat, ownMat, dropAll, outward, ultSpot, uid, ownerOf, SUM, V, R1, R2, TAU, UPD, cards, cv, addStat } = K;
  CL.order.push('volt');

  // a model's own materials (as in classes2.js): lit ones join the hero's, glowing ones are only
  // thrown away with it
  const skin = (h, color, o = {}) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.1 }, o)); U.addRim(m, 0xfff0d0, 0.45, 2.4); h.mats.push(m); return m; };
  const shine = (h, color, k = 3) => { const m = new THREE.MeshBasicMaterial({ color: U.hdr(color, k) }); h.geos.push(m); return m; };
  // a part of a hero's body that isn't a plain mesh on it: a group, its meshes thrown away with the hero
  const part = (h, parent, gm, m, x = 0, y = 0, z = 0) => { const me = new THREE.Mesh(gm, m); me.position.set(x, y, z); me.castShadow = true; parent.add(me); h.geos.push(gm); return me; };
  // whatever a chain or a spark may jump to next: not the one it is on (nor another part of the same boss)
  const skipOf = (t, set = new Set()) => { set.add(t); if (t.boss) for (const q of t.boss.targets) set.add(q); return set; };
  const tmpV = new THREE.Vector3();

  // ======================================================================
  // 16. volt: a brawler made of lightning
  // ======================================================================
  const VC = 0x8fe0ff, VW = 0xeafaff;
  // Its numbers. run: metres walked (or dashed) for one charge. zap: the share of a fist's blow that
  // jumps to one enemy within zapR. The discharge (a full gauge) strikes the enemy the fist reached and
  // `disN` more down a chain (each within disR of the last), every one for `dis` × a fist.
  // step: the flash steps (len m at most, w wide, `n` in a row within `win` s, `gap` s apart).
  // over: overload. drop: the thunder drop (lands `t` s after it leaves). ult: the thunder god.
  // (first numbers: fists 15, steps 26, overload's bolts 12, the drop 70, the discharge 2×: a wave
  // went down in 12.2 s with the mid cards, faster than any other fighter's 14.7-15.7)
  const VT = (CL.VT = {
    run: 4, zap: 0.3, zapR: 5, dis: 1.8, disN: 3, disR: 7,
    step: { len: 7, dmg: 22, w: 2.4, win: 1.5, n: 3, gap: 0.12 },
    over: { dur: 4, rate: 1.3, move: 1.3, every: 0.3, r: 6, dmg: 10, burst: 25, burstR: 4 },
    drop: { t: 0.22, r: 4.5, dmg: 65, stun: 0.8, gain: 3 },
    // (the strikes were 38 and the clap 110: the ultimate added a third of the others')
    ult: { first: 0.2, every: 0.24, r: 12, dmg: 60, chain: 2, chainK: 0.5, clapR: 7, clap: 150, clapStun: 1 },
  });
  CL.TIMERS.push('vtOverT');
  const stepLen = (s) => VT.step.len * (0.5 + 0.5 * s.lanceWidth);
  const PUNCH = 0.11;
  // the fist that discharges (host), and every fist while overloaded
  const DISCH = { dmgK: 1.25, rK: 1.1, color: 0xffffff, sfx: 'thunder' }, OVER = { color: 0xd8f6ff };
  def({
    id: 'volt', tier: 3, name: '뇌전 무투가', role: '번개처럼 내달리며 싸우는 격투가', emblem: 'fist', css: '#7fd0ff', energy: VC, ultDur: 2.9, orb: false, size: 0.98, bare: ['shoulders'],
    resource: { max: 10, name: '전하' },
    trait: { name: '전하', desc: '움직이거나 주먹이 적에게 닿을 때마다 전하가 모입니다(최대 10). 전하가 가득 차면 다음 주먹이 방전: 맞은 적과 곁의 적 셋에게 번개가 차례로 튀며 각각 주먹 피해의 1.8배에 잠깐 감전. 주먹이 닿을 때마다 작은 전기가 곁의 적 하나에게도 튑니다.' },
    basic: { name: '뇌권', icon: 'fist', desc: '양 주먹을 번갈아 빠르게 내지르는 근접 공격. 닿으면 전기가 곁의 적 하나에게 튐(피해의 30%)', melee: { r: 3.0, arc: 1.1 }, knock: 2.5, sfx: 'jab', color: 0xbfeaff },
    stats(s) { s.maxHp = 100; s.armor += 1; s.speed *= 1.12; s.dmg = 14; s.fireRate = 3.8; s.crit += 0.05; },
    // fists strike rather than sweep
    cardAlt: { sweep: { desc: '주먹이 닿는 폭 <b>+25%</b>, 근접 피해 <b>+20%</b>' }, flurry: { desc: '<b>30%</b> 확률로 한 번 더 내지름' } },
    skills: [
      { name: '섬광 질주', icon: 'zip', kind: 'aim', cd: 7, range: 9, line: (ch, s) => ({ len: stepLen(s), w: 1.4 }),
        desc: '번개가 되어 조준한 쪽으로 최대 7m를 내달리며 길목의 적을 지짐(피해 22, 그동안 무적). 1.5초 안에 두 번 더 이어 쓸 수 있고, 다 쓰거나 시간이 지나면 대기시간이 돎',
        up: '섬광 질주 피해 <b>+45%</b>, 거리 <b>+10%</b>',
        use(h, a) {
          const s = h.stats, x0 = h.x, z0 = h.z, max = VT.step.n + cv(h, 'vtZip');
          // which step of the chain this is (the caster and the host count alike; the host's window
          // is a little longer, for the time the next cast takes to arrive)
          h.vzN = h.vzT > 0 && h.vzN < max ? h.vzN + 1 : 1;
          if (h.vzN < max) { h.vzT = VT.step.win + (h.drive === 'input' ? 0 : 0.35); h.cd.s1 = VT.step.gap; }
          else h.vzT = 0;
          let x1 = a.x, z1 = a.z;
          if (h.drive === 'input') {
            // as far as the cursor (3 m at least), stopping at walls
            [x1, z1] = reach(x0, z0, a.ang, U.clamp(U.dist(x0, z0, a.x, a.z), 3, stepLen(s)), 0.55);
            a.x = x1; a.z = z1;
            const len = Math.max(0.5, U.dist(x0, z0, x1, z1));
            h.facing = a.ang; h.dashDir = { x: Math.cos(a.ang), z: Math.sin(a.ang) }; h.dashT = Math.max(0.05, len / 46); h.invuln = Math.max(h.invuln, h.dashT + 0.2);
          }
          if (shows(h)) vb(h, 'vtDash', R1(x0), R1(z0), R1(x1), R1(z1), h.vzN, h.key);
          if (!h.auth) return;
          const ang = Math.atan2(z1 - z0, x1 - x0), len = Math.max(0.6, U.dist(x0, z0, x1, z1));
          let any = false;
          C.line(x0, z0, ang, len + 0.6, VT.step.w, (t) => { any = true; C.damage(t, VT.step.dmg * s.lanceMult * s.dmgMult, { kx: -Math.sin(ang), kz: Math.cos(ang), knock: 4, source: 'skill', by: h }); });
          // a step through enemies charges it ('잔광': more)
          if (any) CL.gain(h, (h.vtOverT > 0 ? 2 : 1) + cv(h, 'vtZip'));
        } },
      { name: '과부하', icon: 'voltage', kind: 'self', cd: 12,
        desc: '몸에 번개를 둘러 4초 동안 공격·이동 속도 +30%: 0.3초마다 6m 안의 적 하나에게 번개가 내리치고(피해 10) 전하가 두 배로 모임. 두르는 순간 둘레 4m의 적을 밀쳐 냄(피해 25)',
        up: '과부하 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h) {
          const s = h.stats;
          if (shows(h)) vb(h, 'vtOver', R1(h.x), R1(h.z), R1(VT.over.dur + extra(s)), h.key);
          if (!h.auth) return;
          h.vtZapT = 0.15;
          C.forEachTarget(h.x, h.z, VT.over.burstR, (t) => { const [kx, kz] = outward(t, h.x, h.z); C.damage(t, VT.over.burst * s.dmgMult, { kx, kz, knock: 9, source: 'skill', by: h }); });
        } },
      { name: '낙뢰 강하', icon: 'thunderdrop', kind: 'place', cd: 10, range: 14, ring: (s) => VT.drop.r * s.meteorRadius,
        desc: '번개가 되어 솟구쳤다가 정한 자리에 벼락으로 내리꽂힘(그동안 무적): 4.5m 안의 적에게 피해 65와 0.8초 기절, 전하 +3',
        up: '낙뢰 강하 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, x0 = h.x, z0 = h.z, R = VT.drop.r * s.meteorRadius;
          if (h.drive === 'input') {
            const p = freeSpot(a.x, a.z, 0.55);
            a.x = p.x; a.z = p.z;
            h.x = p.x; h.z = p.z; h.vx = h.vz = 0;
            h.invuln = Math.max(h.invuln, VT.drop.t + 0.3);
          }
          if (shows(h)) vb(h, 'vtDrop', R1(x0), R1(z0), R1(a.x), R1(a.z), R1(R), h.key);
          if (!h.auth) return;
          const x = a.x, z = a.z;
          G.Enemies.later(VT.drop.t, () => {
            C.forEachTarget(x, z, R, (t) => { const [kx, kz] = outward(t, x, z); C.damage(t, VT.drop.dmg * s.meteorMult * s.dmgMult, { kx, kz, knock: 10, source: 'skill', by: h }); stun(t, VT.drop.stun); });
            CL.gain(h, VT.drop.gain);
          });
        } },
    ],
    ult: { name: '뇌신 강림', icon: 'thundergod', desc: '번개 그 자체가 되어(무적) 2.9초 동안 적에게서 적으로 번쩍이며 0.24초마다 내리침: 한 번에 피해 60, 곁의 적 둘에게 튀는 번개(절반). 아직 맞지 않은 적부터 노리고, 그동안에도 주먹은 계속 나감. 마지막에 선 자리에서 천둥이 터져 7m 안의 적에게 피해 150과 1초 기절' },
    // a fist: the discharge when the gauge is full (the host's call: it keeps the gauge), and a
    // brighter one while overloaded
    swingMod(h) {
      h.swingN = (h.swingN || 0) + 1;
      h.punchT = PUNCH;
      if (h.auth && (h.res || 0) >= 10) { h.vtDisN = h.swingN; return DISCH; }
      return h.vtOverT > 0 ? OVER : null;
    },
    rateK: (h) => (h.vtOverT > 0 ? VT.over.rate : 1),
    moveK: (h) => (h.ultT > 0 || h.hideT > 0 ? 0 : h.vtOverT > 0 ? VT.over.move : 1),
    ultStill: true,
    // (the fists keep going while the thunder god carries it from enemy to enemy)
    canFire: (h) => !(h.hideT > 0),
    immune: (h) => h.ultT > 0 || h.hideT > 0,
    hidden: (h) => h.hideT > 0,
    // the first enemy each fist reaches: charge (or the discharge), and the spark off it
    onHitK(h, t, dealt, crit, killed, o) {
      if (o.source !== 'melee' || h.vtHitN === h.swingN) return;
      h.vtHitN = h.swingN;
      if (h.vtDisN === h.swingN && (h.res || 0) >= 10) { h.res = 0; discharge(h, t); }
      else CL.gain(h, h.vtOverT > 0 ? 2 : 1);
      const n = C.nearest(t.x, t.z, VT.zapR, skipOf(t));
      if (!n) return;
      G.Net.vis('vtLink', R1(t.x), R1(t.z), R1(n.x), R1(n.z));
      C.damage(n, dealt * VT.zap, { canCrit: false, source: 'chain', cls: 'chain', by: h });
    },
    // (host) charge from moving, and overload's bolts
    tick(h, dt) {
      if (h.vtLX == null) { h.vtLX = h.x; h.vtLZ = h.z; }
      const d = U.dist(h.vtLX, h.vtLZ, h.x, h.z);
      h.vtLX = h.x; h.vtLZ = h.z;
      if (!h.alive || G.Game.isPicking(h)) return;
      // (a jump across the map, like the drop's, isn't running)
      if (d < 2.5) {
        h.vtRun = (h.vtRun || 0) + d * (1 + 0.25 * cv(h, 'vtStatic'));
        if (h.vtRun >= VT.run) { h.vtRun -= VT.run; CL.gain(h, h.vtOverT > 0 ? 2 : 1); }
      }
      if (!(h.vtOverT > 0)) return;
      h.vtZapT = (h.vtZapT || 0) - dt;
      if (h.vtZapT > 0) return;
      h.vtZapT = VT.over.every;
      const t = C.nearest(h.x, h.z, VT.over.r);
      if (!t) return;
      G.Net.vis('vtBolt', R1(h.x), R1(h.z), R1(t.x), R1(t.z));
      C.damage(t, VT.over.dmg * h.stats.dmgMult, { source: 'skill', cls: 'chain', by: h });
    },
    // every machine: the flash steps' window closes, and the cooldown starts
    timers(h, dt) {
      if (!(h.vzT > 0)) return;
      h.vzT -= dt;
      if (h.vzT > 0) return;
      h.vzT = 0;
      if (h.vzN > 0) { h.vzN = 0; h.cd.s1 = Math.max(h.cd.s1, h.skillCd(1)); }
    },
    reset(h) { h.vzN = 0; h.vzT = 0; h.vtOverT = 0; h.vtRun = 0; h.vtLX = null; h.vtZapT = 0; h.punchT = 0; h.swingN = 0; h.vtDisN = -1; h.vtHitN = -1; h.vtUlt = null; },
    // the thunder god (host): a strike every `every` s on the nearest enemy not yet struck (else the
    // nearest at all), carrying the brawler beside it; the clap where it ends
    ultStart(h) {
      const s = h.stats;
      G.Net.vis('ultFx', 'volt', R1(h.x), R1(h.z), h.key);
      const u = (h.vtUlt = { x: h.x, z: h.z, hit: new Set() });
      h.ultTick = VT.ult.first;
      G.Enemies.later(Math.max(0.3, h.ultT - 0.05), () => {
        if (h.vtUlt !== u) return;
        h.vtUlt = null;
        G.Net.vis('vtClap', R1(u.x), R1(u.z), R1(VT.ult.clapR), h.key);
        C.forEachTarget(u.x, u.z, VT.ult.clapR, (t) => { const [kx, kz] = outward(t, u.x, u.z); C.damage(t, VT.ult.clap * s.dmgMult, { kx, kz, knock: 12, source: 'ult', by: h }); stun(t, VT.ult.clapStun); });
      });
    },
    ultTick(h) {
      h.ultTick = VT.ult.every;
      const u = h.vtUlt;
      if (!u || h.ultT < 0.15 || !h.alive) return;
      const t = C.nearest(u.x, u.z, VT.ult.r, u.hit) || C.nearest(u.x, u.z, VT.ult.r);
      if (!t) return;
      skipOf(t, u.hit);
      const a = Math.atan2(t.z - u.z, t.x - u.x), p = freeSpot(t.x - Math.cos(a) * 1.3, t.z - Math.sin(a) * 1.3, 0.5);
      G.Net.vis('vtZap', R1(u.x), R1(u.z), R1(p.x), R1(p.z), R1(t.x), R1(t.z), h.key);
      u.x = p.x; u.z = p.z;
      const dmg = VT.ult.dmg * h.stats.dmgMult;
      C.damage(t, dmg, { kx: Math.cos(a), kz: Math.sin(a), knock: 5, source: 'ult', by: h });
      const seen = skipOf(t);
      let cur = t;
      for (let i = 0; i < VT.ult.chain; i++) {
        const n = C.nearest(cur.x, cur.z, 6, seen);
        if (!n) break;
        skipOf(n, seen);
        G.Net.vis('vtLink', R1(cur.x), R1(cur.z), R1(n.x), R1(n.z));
        C.damage(n, dmg * VT.ult.chainK, { canCrit: false, source: 'ult', cls: 'chain', by: h });
        cur = n;
      }
    },
    model(h, add, M) {
      const ice = shine(h, VC, 3), white = shine(h, VW, 3.4);
      // a headband with its two tails, and short hair that stands up and glows
      add(new THREE.TorusGeometry(0.255, 0.04, 6, 18), M.cape, 0, 1.86, 0).rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) { const tl = add(new THREE.BoxGeometry(0.05, 0.4, 0.015), M.cape, sx * 0.07, 1.72, 0.29); tl.rotation.set(0.75, 0, sx * 0.35); }
      h.parts.hair = [];
      for (let i = 0; i < 5; i++) {
        const a = -0.9 + i * 0.45, sp = add(new THREE.ConeGeometry(0.075, 0.32, 5).translate(0, 0.16, 0), ice, Math.sin(a) * 0.15, 1.95, Math.cos(a) * 0.08 + 0.04);
        sp.rotation.set(0.25 + Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.9);
        h.parts.hair.push(sp);
      }
      // a belt, a bolt on the chest, and the two gauntlets with bright knuckles
      add(new THREE.TorusGeometry(0.32, 0.055, 6, 16), M.dark, 0, 1.06, 0).rotation.x = Math.PI / 2;
      const bolt = add(new THREE.ConeGeometry(0.09, 0.34, 3), white, 0, 1.36, -0.29);
      bolt.rotation.set(Math.PI / 2 - 0.15, 0, 0.5);
      h.parts.fists = [-1, 1].map((sx) => {
        const g = new THREE.Group();
        g.position.set(sx * 0.46, 1.08, -0.12);
        h.body.add(g);
        part(h, g, new THREE.BoxGeometry(0.21, 0.21, 0.27), M.steel);
        part(h, g, new THREE.BoxGeometry(0.23, 0.08, 0.06), white, 0, 0.045, -0.145);
        part(h, g, new THREE.CylinderGeometry(0.125, 0.125, 0.1, 8).rotateX(Math.PI / 2), ice, 0, 0, 0.16);
        return g;
      });
    },
    anim(h, dt, t) {
      const f = h.parts.fists;
      if (!f) return;
      // the fist that struck thrusts out and back (left, then right)
      h.punchT = Math.max(0, (h.punchT || 0) - dt);
      const k = h.punchT > 0 ? Math.sin((1 - h.punchT / PUNCH) * Math.PI) : 0, side = (h.swingSide || 1) > 0 ? 1 : 0;
      for (let i = 0; i < 2; i++) { f[i].position.z = -0.12 - (i === side ? k * 0.58 : 0); f[i].position.y = 1.08 + (i === side ? k * 0.08 : 0); }
      // charged (a full gauge, overload, the ultimate): the fists swell and crackle, the hair stands up
      const full = (h.res || 0) >= 10, over = h.vtOverT > 0, god = h.ultT > 0;
      const sc = full ? 1.32 : over ? 1.18 : 1;
      for (const g of f) g.scale.setScalar(U.damp(g.scale.x, sc, 10, dt));
      for (const sp of h.parts.hair) sp.scale.y = U.damp(sp.scale.y, full || over || god ? 1.45 : 1, 8, dt);
      if (h.hideT > 0 || !(full || over) || Math.random() > (over ? 0.3 : 0.18)) return;
      f[Math.random() < 0.5 ? 0 : 1].getWorldPosition(tmpV);
      G.FX.lightning(tmpV.x, tmpV.y, tmpV.z, tmpV.x + U.rand(-0.7, 0.7), tmpV.y + U.rand(-0.4, 0.6), tmpV.z + U.rand(-0.7, 0.7), VC, 0.06, 0.08, 0.25);
      if (over) G.FX.trail(h.x + U.rand(-0.5, 0.5), h.y + U.rand(0.3, 2.1), h.z + U.rand(-0.5, 0.5), VC, 0.4, 0.25, 2.6);
    },
    look(h) {
      if (Math.random() < 0.7) G.FX.trail(h.x + U.rand(-0.6, 0.6), h.y + U.rand(0.2, 2.2), h.z + U.rand(-0.6, 0.6), Math.random() < 0.5 ? VC : VW, 0.5, 0.3, 2.8);
      if (Math.random() < 0.2) G.FX.lightning(h.x, h.y + U.rand(0.5, 2), h.z, h.x + U.rand(-1.2, 1.2), h.y + U.rand(0, 2.4), h.z + U.rand(-1.2, 1.2), VW, 0.08, 0.08, 0.3);
    },
  });
  cards('volt', [
    UPD('vtStatic', '정전기', 'battery', 'common', 3, (l) => `움직여서 모이는 전하 <b>+${25 * l}%</b>, 방전 피해 <b>+${15 * l}%</b>`, addStat('vtStatic', 1)),
    UPD('vtZip', '잔광', 'zip', 'epic', 2, (l) => `섬광 질주를 <b>${3 + l}번</b>까지 이어 쓰고, 질주가 적을 지지면 전하 <b>+${1 + l}</b>`, addStat('vtZip', 1)),
    UPD('vtGod', '천둥의 화신', 'thundergod', 'legendary', 1, () => '방전이 적 <b>셋</b>에게 더 튀고, 방전할 때마다 섬광 질주 대기시간이 <b>바로</b> 돌아옴', addStat('vtGod', 1)),
  ]);
  // the discharge (host): down the chain from the enemy the fist reached ('정전기': harder;
  // '천둥의 화신': three more, and the flash steps come back)
  function discharge(h, t) {
    const s = h.stats, dmg = s.dmg * s.dmgMult * VT.dis * (1 + 0.15 * cv(h, 'vtStatic')), n = VT.disN + (cv(h, 'vtGod') ? 3 : 0);
    const seen = skipOf(t), pts = [R1(t.x), R1(t.z)];
    let cur = t;
    for (let i = 0; i <= n; i++) {
      if (i > 0) {
        const nx = C.nearest(cur.x, cur.z, VT.disR, seen);
        if (!nx) break;
        skipOf(nx, seen);
        pts.push(R1(nx.x), R1(nx.z));
        cur = nx;
      }
      const q = cur, [kx, kz] = outward(q, h.x, h.z);
      C.damage(q, dmg, { kx, kz, knock: 5, source: 'skill', cls: 'chain', by: h });
      stun(q, 0.35);
    }
    G.Net.vis('vtArc', pts, h.key);
    if (cv(h, 'vtGod')) G.Net.vis('vtReset', h.key);
  }

  // ---- what every machine sees ----
  V.vtDash = (x0, z0, x1, z1, n, key) => {
    n = U.clamp(+n || 1, 1, 6);
    const y0 = hy(x0, z0) + 1.1, y1 = hy(x1, z1) + 1.1;
    // the bolt it ran as: a bright core and a wilder one around it, an afterimage where it left
    G.FX.lightning(x0, y0, z0, x1, y1, z1, VW, 0.38, 0.2, 0.45);
    G.FX.lightning(x0, y0 - 0.35, z0, x1, y1 - 0.35, z1, VC, 0.22, 0.32, 1.1);
    G.FX.burst(x0, y0, z0, { count: 12, color: VC, intensity: 3, speed: [3, 8], life: [0.12, 0.3], size: [0.4, 0.02] });
    G.FX.ring(x0, y0 - 0.9, z0, 0.3, 1.6, 0.22, VC, 2.6);
    for (let i = 0; i < 8; i++) { const q = (i + 0.5) / 8; G.FX.trail(U.lerp(x0, x1, q), U.lerp(y0, y1, q) + U.rand(-0.35, 0.35), U.lerp(z0, z1, q), VC, 0.75, 0.3, 2.6); }
    later(0.12, () => G.FX.spark(x1, y1, z1, VW, 10, 9));
    // each step in a row sounds a little higher
    G.Audio.play('voltDash', { pitch: 1 + 0.12 * (n - 1) });
    if (mine(key)) G.Render.shake(0.08 + 0.04 * n);
  };
  // '천둥의 화신': a discharge brings the flash steps back at once (a fresh chain)
  V.vtReset = (key) => {
    const h = ownerOf(key);
    if (!h) return;
    h.cd.s1 = 0; h.vzN = 0; h.vzT = 0;
    G.FX.ring(h.x, h.y + 0.3, h.z, 0.4, 2.2, 0.3, VC, 2.6);
    if (h === G.Player) G.Audio.play('voltDash', { pitch: 1.4 });
  };
  V.vtLink = (x0, z0, x1, z1) => {
    const y1 = hy(x1, z1) + 1.1;
    G.FX.lightning(x0, hy(x0, z0) + 1.1, z0, x1, y1, z1, VC, 0.14, 0.12, 0.45);
    G.FX.spark(x1, y1, z1, VW, 4, 6);
    if (near(x1, z1) > 0.5) G.Audio.play('zap');
  };
  V.vtBolt = (x0, z0, x1, z1) => {
    const y1 = hy(x1, z1);
    G.FX.lightning(x0, hy(x0, z0) + 1.7, z0, x1, y1 + 0.4, z1, VC, 0.2, 0.14, 0.6);
    G.FX.spark(x1, y1 + 0.8, z1, VW, 5, 7);
    if (near(x1, z1) > 0.5) G.Audio.play('zap');
  };
  V.vtOver = (x, z, dur, key) => {
    const h = ownerOf(key), y = hy(x, z);
    if (h) h.vtOverT = U.clamp(+dur || VT.over.dur, 0.5, 8);
    G.FX.ring(x, y + 0.3, z, 0.4, VT.over.burstR, 0.3, VC, 3);
    G.FX.burst(x, y + 1.2, z, { count: 30, color: VC, intensity: 3.2, speed: [4, 12], life: [0.15, 0.4], size: [0.45, 0.02] });
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.random() * 0.5; G.FX.lightning(x, y + 1.2, z, x + Math.cos(a) * 3.6, y + 0.2, z + Math.sin(a) * 3.6, VC, 0.2, 0.25, 0.8); }
    G.Render.flash(x, y + 1.5, z, VC, 90, 0.25, 14);
    G.Audio.play('empCharge'); G.Audio.play('emp');
    if (mine(key)) G.Render.shake(0.25);
  };
  V.vtDrop = (x0, z0, x1, z1, r, key) => {
    const h = ownerOf(key), y0 = hy(x0, z0), y1 = hy(x1, z1);
    r = U.clamp(+r || VT.drop.r, 1, 9);
    if (h) h.hideT = VT.drop.t;
    // up it goes from where it stood, and a ring where it will come down
    G.FX.lightning(x0, y0 + 0.2, z0, x0 + U.rand(-1, 1), y0 + 16, z0 + U.rand(-1, 1), VW, 0.4, 0.2, 0.8);
    G.FX.burst(x0, y0 + 1, z0, { count: 16, color: VC, intensity: 3, spread: 'up', speed: [6, 14], life: [0.15, 0.35], size: [0.4, 0.02] });
    G.FX.telegraph({ shape: 'circle', x: x1, z: z1, r, dur: VT.drop.t + 0.02, color: VC, k: 1.4 });
    G.Audio.play('voltDash', { pitch: 0.8 });
    later(VT.drop.t, () => {
      for (let i = 0; i < 3; i++) G.FX.lightning(x1 + U.rand(-1.5, 1.5), y1 + 18, z1 + U.rand(-1.5, 1.5), x1, y1 + 0.3, z1, i ? VC : VW, i ? 0.3 : 0.55, 0.3, 1.2);
      G.FX.ring(x1, y1 + 0.2, z1, 0.5, r, 0.35, VC, 3);
      G.FX.burst(x1, y1 + 0.5, z1, { count: 40, color: VC, intensity: 3.2, spread: 'ring', speed: [6, 16], life: [0.2, 0.45], size: [0.45, 0.03], up: 4 });
      G.FX.gibs(x1, y1 + 0.3, z1, 0x3a4a6a, 8, 0.25, 9);
      // arcs running out over the ground
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.random() * 0.6, d = r * U.rand(0.6, 1), px = x1 + Math.cos(a) * d, pz = z1 + Math.sin(a) * d; G.FX.lightning(x1, y1 + 0.3, z1, px, hy(px, pz) + 0.2, pz, VC, 0.15, 0.25, 0.6); }
      G.Render.flash(x1, y1 + 2, z1, VC, 140, 0.3, 20);
      G.Audio.play('thunder');
      if (mine(key)) { G.Render.shake(0.45); G.Game.hitstop(0.05); } else G.Render.shake(0.2 * near(x1, z1));
    });
  };
  // the discharge: from the fist to the first enemy, then down the chain one after another
  V.vtArc = (pts, key) => {
    if (!Array.isArray(pts) || pts.length < 2) return;
    const p = pts.slice(0, 24).map((v) => +v || 0), h = ownerOf(key);
    if (h && h.alive) G.FX.lightning(h.x, h.y + 1.2, h.z, p[0], hy(p[0], p[1]) + 1.1, p[1], VW, 0.4, 0.22, 0.4);
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = p[i], z = p[i + 1], y = hy(x, z) + 1.1;
      later(i * 0.025, () => {
        if (i + 3 < p.length) G.FX.lightning(x, y, z, p[i + 2], hy(p[i + 2], p[i + 3]) + 1.1, p[i + 3], i % 4 ? VC : VW, 0.32, 0.25, 0.9);
        G.FX.burst(x, y, z, { count: 14, color: VC, intensity: 3.2, speed: [3, 9], life: [0.12, 0.3], size: [0.4, 0.02] });
        G.FX.ring(x, y - 0.9, z, 0.3, 1.8, 0.25, VC, 2.6);
      });
    }
    G.Audio.play('thunder');
    if (mine(key)) { G.Render.shake(0.2); G.Game.hitstop(0.04); }
  };
  // one strike of the thunder god: the bolt it travels as, the bolt from the sky on the enemy, and
  // (on its own player's machine) the brawler carried beside it
  V.vtZap = (x0, z0, x1, z1, tx, tz, key) => {
    const h = ownerOf(key), y0 = hy(x0, z0) + 1.1, y1 = hy(x1, z1) + 1.1, ty = hy(tx, tz);
    if (h && h.drive === 'input' && h.alive) { h.x = x1; h.z = z1; h.vx = h.vz = 0; h.facing = Math.atan2(tz - z1, tx - x1); }
    G.FX.lightning(x0, y0, z0, x1, y1, z1, VW, 0.4, 0.18, 0.7);
    G.FX.lightning(tx + U.rand(-1, 1), ty + 14, tz + U.rand(-1, 1), tx, ty + 0.4, tz, VC, 0.45, 0.22, 1);
    G.FX.burst(tx, ty + 1, tz, { count: 18, color: VC, intensity: 3.2, speed: [4, 11], life: [0.12, 0.3], size: [0.45, 0.02] });
    G.FX.ring(tx, ty + 0.2, tz, 0.3, 2.4, 0.25, VC, 2.8);
    G.Audio.play('zap'); G.Audio.play('lightning');
    if (mine(key)) { G.Render.shake(0.18); G.Game.hitstop(0.02); }
  };
  V.vtClap = (x, z, r, key) => {
    r = U.clamp(+r || VT.ult.clapR, 2, 12);
    const y = hy(x, z);
    G.FX.explosion(x, y, z, r * 0.6, VC, 0);
    G.FX.ring(x, y + 0.3, z, 0.5, r, 0.45, VW, 3);
    G.FX.ring(x, y + 0.3, z, 0.3, r * 0.7, 0.35, VC, 3);
    for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU + Math.random() * 0.4, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; G.FX.lightning(x, y + 1, z, px, hy(px, pz) + 0.3, pz, i % 2 ? VC : VW, 0.3, 0.35, 1); }
    for (let i = 0; i < 3; i++) G.FX.lightning(x + U.rand(-2, 2), y + 20, z + U.rand(-2, 2), x, y + 0.5, z, VW, 0.6, 0.35, 1.4);
    G.FX.pillar(x, z, VC, 60, 14);
    G.Render.flash(x, y + 2, z, VW, 200, 0.4, 26);
    G.Audio.play('thunder'); G.Audio.play('emp');
    if (mine(key)) { G.Render.screenFlash(0.25); G.Render.shake(0.6); G.Game.hitstop(0.08); } else G.Render.shake(0.3 * near(x, z));
  };

  // ======================================================================
  // 17. alchemist: poison, cures and gold
  // ======================================================================
  CL.order.push('alchemist');
  const AC = 0xa8ff5a, AG = 0xffd24a;
  // tox: the poison (at most `max` stacks, `dps` a second each, for `dur` s; an enemy that dies
  // poisoned passes `pass` stacks to everything within passR). flask: the splash (r m; the others in
  // it take k × the flask; lob: how high it is thrown). cloud: the acid cloud. elixir: the healing
  // flask (heal at once, then hot a second in a pool that takes 15% off every blow). stone: the
  // transmuting stone (flies `fly` s; `gold` s as a statue, hit k× as hard by everyone). pot: the
  // cauldron of the ultimate (a potion every `every` s at an enemy within r: acid, fire or frost;
  // when it ends, it boils over).
  const AL = (CL.AL = {
    tox: { max: 5, dps: 3, dur: 4, pass: 2, passR: 3 },
    flask: { r: 1.7, k: 0.6, lob: 1.5 },
    cloud: { r: 3.5, dur: 5, every: 0.5, dmg: 7, slow: 0.3, fly: 0.3 },
    elixir: { r: 4.5, heal: 20, hot: 4, dur: 4, guard: 0.85, fly: 0.3 },
    stone: { r: 3.5, dmg: 40, gold: 1.6, k: 1.3, fly: 0.35 },
    pot: { dur: 6, r: 10, every: 0.35, fly: 0.45, acid: 26, fire: 34, frost: 22, boom: 110, boomR: 6, acidR: 1.7, fireR: 2.1, frostR: 1.7 },
  });
  CL.GOLD_K = AL.stone.k;
  const cloudR = (s) => AL.cloud.r * (0.5 + 0.5 * s.lanceWidth) * (1 + 0.25 * (s.alCloud || 0));
  // tough ones (brutes, shields, elites) hold still for less, as with every stun
  const toughK = (e) => (e.type === 'brute' || e.type === 'shield' || e.elite ? 0.6 : 1);
  // what an alchemist poisoned (host)
  const TOX = new Set();
  function poison(h, t, n) {
    if (!t || !t.alive) return;
    if (t.toxBy !== h) { t.tox = 0; t.toxTick = 0.5; }
    t.tox = Math.min(AL.tox.max + 2 * cv(h, 'alToxin'), (t.tox || 0) + n);
    t.toxT = AL.tox.dur; t.toxBy = h; t.toxUntil = G.Game.time + AL.tox.dur;
    TOX.add(t);
  }
  // the stone's gold (host): a statue that can't move and takes everyone's blows harder (bosses are
  // only slowed); dmg: what the burst itself deals
  function goldBurst(h, x, z, R, dur, dmg) {
    const now = G.Game.time;
    C.forEachTarget(x, z, R, (t) => {
      if (dmg) { const [kx, kz] = outward(t, x, z); C.damage(t, dmg, { kx, kz, knock: 3, source: 'skill', by: h }); }
      if (!t.alive) return;
      if (t.isBoss) { slow(t, 0.5, dur); return; }
      stun(t, dur);
      t.goldUntil = now + dur * toughK(t); t.goldBy = h;
    });
  }
  // a flask breaks: on every machine the splash shows (and the enemies in it look poisoned); the
  // real flask (the host's) poisons and splashes the others round the one it hit
  function splash(b, hitT) {
    const r = AL.flask.r * (0.8 + 0.2 * b.size), h = b.by;
    splashFx(b.x, b.z, r, AC, true);
    if (b.cos || !h || !h.stats) return;
    if (hitT) poison(h, hitT, 1);
    C.forEachTarget(b.x, b.z, r, (q) => {
      if (q === hitT) return;
      C.damage(q, b.dmg * AL.flask.k, { canCrit: false, kx: q.x - b.x, kz: q.z - b.z, knock: 2, source: 'splash', by: h });
      poison(h, q, 1);
    });
  }
  const FLASK = { lob: AL.flask.lob, fx: (b, t) => splash(b, t), land: (b) => splash(b, null) };
  // '황금 촉매' (2026-12-06, to give the alchemist a rhythm of its own): every `every`th flask is a
  // gold one. It breaks wider (rK) and poisons nothing; instead the poison on everything it splashes
  // reacts at once, `react` damage a stack (the stacks stay). Two to stack, one to set them off.
  // (each machine counts its own throws, so a gold flask's look may land one throw off elsewhere;
  // the host's throw is the real one.) Measured (__mid, 4 seeds): mid 11.8 s without it → 11.9 with
  // it (reactions 17% of the damage); none 20.2 → 18.0 (the wider gold splash).
  AL.cat = { every: 3, rK: 1.4, react: 4 };
  function catalyst(b, hitT) {
    const r = AL.flask.r * AL.cat.rK * (0.8 + 0.2 * b.size), h = b.by;
    catFx(b.x, b.z, r);
    if (b.cos || !h || !h.stats) return;
    const k = h.stats.dmgMult;
    let n = 0;
    C.forEachTarget(b.x, b.z, r, (q) => {
      if (q !== hitT) C.damage(q, b.dmg * AL.flask.k, { canCrit: false, kx: q.x - b.x, kz: q.z - b.z, knock: 2, source: 'splash', by: h });
      if (!q.alive || q.toxBy !== h || !(q.tox > 0)) return;
      n++;
      C.damage(q, q.tox * AL.cat.react * k, { canCrit: false, source: 'reaction', cls: 'react', by: h });
    });
    if (n) G.Net.vis('alReact', R1(b.x), R1(b.z), R1(r), n);
  }
  const CATALYST = { lob: AL.flask.lob, color: AG, sizeK: 1.15, fx: (b, t) => catalyst(b, t), land: (b) => catalyst(b, null) };
  def({
    id: 'alchemist', tier: 2, name: '연금술사', role: '독과 물약, 황금으로 싸우는 학자', emblem: 'flask', css: '#9fe05a', energy: AC, ultDur: 6,
    trait: { name: '맹독 연성', desc: '플라스크와 산성 구름에 닿은 적에게 맹독이 쌓입니다(최대 5중첩, 중첩 하나당 초당 피해 3, 4초). 세 번째 플라스크마다 황금 촉매: 더 넓게 깨지며 맞은 적의 맹독을 한꺼번에 반응시켜 중첩 하나당 피해 4(중첩은 남음). 맹독에 걸린 채 쓰러진 적은 터지며 3m 안의 적에게 맹독 2중첩을 옮깁니다.' },
    basic: { name: '독 플라스크', icon: 'flask', desc: '포물선을 그리며 날아가 깨지는 독 플라스크: 1.7m에 독이 튀어 둘레의 적도 피해(60%)를 입고, 맞은 적 모두에게 맹독 1중첩. 세 번째마다 황금 촉매 플라스크(맹독 반응)', spread: 0.14, sfx: 'bottle' },
    stats(s) { s.maxHp = 100; s.dmg = 13; s.fireRate = 2.4; s.projSpeed = 22; s.projLife = 0.55; s.projSize = 1.05; },
    fireMod(h) { h.throwT = 0.22; h.alN = ((h.alN || 0) + 1) % AL.cat.every; return h.alN === 0 ? CATALYST : FLASK; },
    skills: [
      { name: '산성 구름', icon: 'cloud', kind: 'place', cd: 9, range: 14, ring: (s) => cloudR(s),
        desc: '정한 자리에 5초 동안 머무는 산성 구름(반지름 3.5m): 0.5초마다 안의 적에게 피해 7과 맹독 1중첩, 30% 둔화',
        up: '산성 구름 피해 <b>+45%</b>, 크기 <b>+10%</b>',
        use(h, a) {
          if (shows(h)) vb(h, 'alCloud', sid(h, 1, a.q), R1(h.x), R1(h.z), R1(a.x), R1(a.z), R1(cloudR(h.stats)), R1(AL.cloud.dur + cv(h, 'alCloud')), h.key);
        } },
      { name: '회복 물약', icon: 'elixir', kind: 'place', cd: 14, range: 10, tap: 'feet', ring: () => AL.elixir.r,
        desc: '치유 물약을 던져 깨뜨림: 4.5m 안의 동료(자신 포함) 체력 20 회복. 4초 동안 남는 웅덩이 위에서는 초당 체력 4를 회복하고 받는 피해가 15% 줄어듦',
        up: '회복 물약 대기시간 <b>-15%</b>, 웅덩이 <b>+0.5초</b>',
        use(h, a) {
          const dur = AL.elixir.dur + extra(h.stats);
          if (shows(h)) vb(h, 'alElixir', sid(h, 2, a.q), R1(h.x), R1(h.z), R1(a.x), R1(a.z), R1(dur), h.key);
          if (!h.auth) return;
          const x = a.x, z = a.z, R = AL.elixir.r;
          G.Enemies.later(AL.elixir.fly, () => { for (const o of HS.list) if (o.alive && U.dist2(o.x, o.z, x, z) < R * R) o.heal(AL.elixir.heal, false, h); });
        } },
      { name: '변성의 돌', icon: 'philstone', kind: 'place', cd: 12, range: 12, ring: (s) => AL.stone.r * s.meteorRadius,
        desc: '현자의 돌을 던져 정한 자리 3.5m 안의 적을 1.6초 동안 황금 조각상으로 만듦: 움직이지 못하고, 그동안 모두의 공격에 30% 더 아프게 맞음(보스는 느려지기만 함). 깨지며 피해 40',
        up: '변성의 돌 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, R = AL.stone.r * s.meteorRadius;
          if (shows(h)) vb(h, 'alStone', R1(h.x), R1(h.z), R1(a.x), R1(a.z), R1(R), h.key);
          if (!h.auth) return;
          const x = a.x, z = a.z;
          G.Enemies.later(AL.stone.fly, () => goldBurst(h, x, z, R, AL.stone.gold, AL.stone.dmg * s.meteorMult * s.dmgMult));
        } },
    ],
    ult: { name: '현자의 솥', icon: 'cauldron', desc: '조준한 곳에 거대한 솥을 끓임: 6초 동안 0.35초마다 10m 안의 적에게 물약을 쏘아 올림(산성: 피해 26과 맹독 2중첩 / 화염: 2m 폭발 34와 불태움 / 서리: 피해 22와 1초 빙결, 차례로). 끝나면 솥이 끓어 넘쳐 6m 안의 적에게 피해 110과 맹독 3중첩' },
    // ('황금 연성': the stone comes back sooner)
    cdK: (h, i) => (i === 3 ? 1 - 0.3 * cv(h, 'alGold') : 1),
    // (host) the poison ticks twice a second on whatever this alchemist poisoned
    tick(h, dt) {
      const per = (AL.tox.dps + cv(h, 'alToxin')) * h.stats.dmgMult;
      for (const t of TOX) {
        if (t.toxBy !== h) continue;
        if (!t.alive || !(t.toxT > 0)) { t.tox = 0; TOX.delete(t); continue; }
        t.toxT -= dt; t.toxTick = (t.toxTick || 0) - dt;
        if (t.toxTick > 0) continue;
        t.toxTick = 0.5;
        C.damage(t, per * t.tox * 0.5, { canCrit: false, source: 'poison', cls: 'poison', by: h });
      }
    },
    // an enemy dying poisoned passes it on; '황금 연성': a statue that falls turns those round it to gold
    onNearKill(h, e) {
      if (e.toxBy === h && e.tox > 0) {
        e.tox = 0;
        G.Net.vis('alPuff', R1(e.x), R1(e.z), AL.tox.passR);
        C.forEachTarget(e.x, e.z, AL.tox.passR, (q) => { if (q !== e) poison(h, q, AL.tox.pass); });
      }
      if (cv(h, 'alGold') && e.goldBy === h && e.goldUntil > G.Game.time) {
        e.goldUntil = 0;
        G.Net.vis('alGoldPop', R1(e.x), R1(e.z), AL.stone.r);
        goldBurst(h, e.x, e.z, AL.stone.r, 1, 0);
      }
    },
    reset(h) { h.throwT = 0; h.alN = 0; for (const t of TOX) if (t.toxBy === h) { t.tox = 0; TOX.delete(t); } },
    ultStart(h) {
      const p = ultSpot(h, 14, 3);
      G.Net.vis('ultFx', 'alchemist', R1(p.x), R1(p.z), h.key);
      G.Net.vis('alPot', uid(h), R1(h.x), R1(h.z), R1(p.x), R1(p.z), R1(AL.pot.dur), h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const glass = shine(h, AC, 2.6), leather = skin(h, 0x6a4a32, { roughness: 0.8 });
      // a leather cap with brass goggles pushed up on it
      add(new THREE.SphereGeometry(0.27, 12, 8, 0, TAU, 0, Math.PI / 2), leather, 0, 1.82, 0);
      add(new THREE.TorusGeometry(0.272, 0.022, 6, 22), M.dark, 0, 1.93, 0).rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) {
        add(new THREE.TorusGeometry(0.075, 0.025, 6, 14), M.gold, sx * 0.1, 1.95, -0.255);
        add(new THREE.SphereGeometry(0.065, 10, 8), glass, sx * 0.1, 1.95, -0.255);
      }
      // a pack on the back with a big flask bubbling on top, and three small ones on the belt
      add(new THREE.BoxGeometry(0.42, 0.46, 0.22), leather, 0, 1.33, 0.32);
      add(new THREE.SphereGeometry(0.15, 12, 10), glass, 0.08, 1.74, 0.33);
      add(new THREE.CylinderGeometry(0.045, 0.05, 0.14, 8), M.gold, 0.08, 1.92, 0.33);
      const vials = [shine(h, 0xff8a3a, 2.4), glass, shine(h, 0x9fe0ff, 2.4)];
      for (let i = 0; i < 3; i++) { const a = -2.2 + i * 0.5; add(new THREE.CylinderGeometry(0.05, 0.05, 0.17, 8), vials[i], Math.cos(a) * 0.36, 1.0, Math.sin(a) * 0.36); }
      // the flask in hand, thrown with every attack
      const f = new THREE.Group();
      f.position.set(0.5, 1.15, -0.12);
      h.body.add(f);
      part(h, f, new THREE.SphereGeometry(0.11, 10, 8), glass);
      part(h, f, new THREE.CylinderGeometry(0.035, 0.04, 0.12, 8), M.gold, 0, 0.13, 0);
      h.parts.flask = f;
    },
    anim(h, dt, t) {
      const f = h.parts.flask;
      if (!f) return;
      // the throw: the hand comes up and forward, and a fresh flask grows back in it
      h.throwT = Math.max(0, (h.throwT || 0) - dt);
      const k = h.throwT > 0 ? Math.sin((1 - h.throwT / 0.22) * Math.PI) : 0;
      f.position.set(0.5, 1.15 + k * 0.4, -0.12 - k * 0.35);
      // (let go halfway through the swing; a new one grows back in the hand)
      if (h.throwT > 0 && h.throwT < 0.11) f.scale.setScalar(0.01);
      else f.scale.setScalar(U.damp(f.scale.x, 1, 9, dt));
      if (Math.random() < 0.05) { f.getWorldPosition(tmpV); G.FX.P.emit(tmpV.x, tmpV.y + 0.15, tmpV.z, 0, U.rand(0.4, 1), 0, 0.5, 0.12, 0.02, 1.3, 2.8, 0.6, 1, 0.5, 0); }
    },
    look(h) {
      if (Math.random() < 0.5) G.FX.P.emit(h.x + U.rand(-0.7, 0.7), h.y + U.rand(0.3, 2), h.z + U.rand(-0.7, 0.7), 0, U.rand(0.6, 1.5), 0, 0.6, 0.3, 0.04, 1.3, 2.8, 0.6, 1, 0.5, 0);
    },
  });
  cards('alchemist', [
    UPD('alToxin', '독 농축', 'drop', 'common', 3, (l) => `맹독 최대 중첩 <b>+${2 * l}</b>, 중첩 하나당 초당 피해 <b>+${l}</b>`, addStat('alToxin', 1)),
    UPD('alCloud', '자욱한 산성', 'cloud', 'epic', 2, (l) => `산성 구름이 <b>${25 * l}%</b> 넓어지고 <b>${l}초</b> 더 머묾`, addStat('alCloud', 1)),
    UPD('alGold', '황금 연성', 'philstone', 'legendary', 1, () => '변성의 돌 대기시간 <b>-30%</b>. 황금이 된 적이 쓰러지면 터지며 3.5m 안의 적도 <b>1초</b> 동안 황금으로 만듦', addStat('alGold', 1)),
  ]);

  // ---- what every machine sees ----
  // a thing thrown in an arc: a bright trail along it (up: how high above the ground it leaves)
  function lobFx(x0, z0, x1, z1, T, color, size = 0.5, H = 2.5, up = 1.6) {
    const y0 = hy(x0, z0) + up, y1 = hy(x1, z1) + 0.3;
    G.FX.emitter(T, (e) => {
      const q = Math.min(1, e.t / T), x = U.lerp(x0, x1, q), z = U.lerp(z0, z1, q), y = U.lerp(y0, y1, q) + H * 4 * q * (1 - q);
      G.FX.trail(x, y, z, color, size, 0.22, 2.6);
      G.FX.trail(x, y, z, 0xffffff, size * 0.45, 0.1, 2);
    });
  }
  // the enemies within r of a spot look poisoned (every machine marks them itself)
  function markTox(x, z, r) {
    const until = G.Game.time + AL.tox.dur;
    for (const e of G.Enemies.list) if (e.alive && U.dist2(e.x, e.z, x, z) < (r + e.r) * (r + e.r)) e.toxUntil = Math.max(e.toxUntil || 0, until);
  }
  function splashFx(x, z, r, color, mark) {
    const y = hy(x, z);
    G.FX.burst(x, y + 0.4, z, { count: 14, color, intensity: 2.6, spread: 'ring', speed: [2, 5], life: [0.25, 0.5], size: [0.35, 0.04], up: 3, grav: 9 });
    G.FX.ring(x, y + 0.15, z, 0.3, r, 0.3, color, 2.2);
    if (near(x, z) > 0.45) G.Audio.play('splash');
    if (mark) markTox(x, z, r);
  }
  // the gold flask breaking: a ring of gold dust (every machine)
  function catFx(x, z, r) {
    const y = hy(x, z);
    G.FX.burst(x, y + 0.5, z, { count: 18, color: AG, intensity: 2.8, spread: 'ring', speed: [3, 7], life: [0.25, 0.5], size: [0.4, 0.04], up: 3, grav: 8 });
    G.FX.ring(x, y + 0.15, z, 0.3, r, 0.3, AG, 2.6);
    if (near(x, z) > 0.45) G.Audio.play('coinFlip');
  }
  // the poison reacting: green fire flaring gold on the poisoned ones round the spot
  V.alReact = (x, z, r, n) => {
    x = +x || 0; z = +z || 0; r = U.clamp(+r || 2.4, 1, 6);
    const now = G.Game.time;
    let k = 0;
    for (const e of G.Enemies.list) {
      if (!e.alive || !(e.toxUntil > now) || U.dist2(e.x, e.z, x, z) > (r + e.r) * (r + e.r) || k++ > 10) continue;
      const y = hy(e.x, e.z) + (e.h || 1.2) * 0.6;
      G.FX.burst(e.x, y, e.z, { count: 10, color: k % 2 ? AC : AG, intensity: 3, speed: [2, 6], life: [0.2, 0.45], size: [0.4, 0.03], up: 2 });
      G.FX.lightning(e.x, y - 0.4, e.z, e.x, y + 1.3, e.z, AG, 0.15, 0.25, 0.2);
    }
    G.Render.flash(x, hy(x, z) + 1.2, z, AG, 60 + 15 * Math.min(4, n | 0), 0.2, 10);
    if (near(x, z) > 0.4) G.Audio.play('hiss', { pitch: 1.4 });
  };
  // a flat glowing pool on the ground (the acid cloud's floor, the elixir's puddle)
  function pool(s, color, k, op) {
    const g = (s.mesh = new THREE.Group());
    s.disc = addM(g, geo('alDisc', () => new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2)), ownMat(s, addMat(color, k, op)), 0, 0.08, 0, false);
    s.edge = addM(g, geo('alEdge', () => new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2)), ownMat(s, addMat(color, k * 1.8, 0.75)), 0, 0.1, 0, false);
    s.y = hy(s.x, s.z);
    g.position.set(s.x, s.y, s.z);
    g.scale.setScalar(0.01);
    g.visible = false;
    scene().add(g);
  }
  // how far a pool has grown: nothing until the flask lands (`fly` s), then up, and down at the end
  const poolK = (s, fly) => (s.t < fly ? 0 : U.easeOutBack(Math.min(1, (s.t - fly) / 0.35)) * (s.t > s.dur - 0.5 ? Math.max(0.01, (s.dur - s.t) / 0.5) : 1));
  SUM.acid = {
    // (a dimmer floor than the elixir's: at 0.9 it glowed white under the bloom and hid the enemies)
    make(s) { pool(s, AC, 0.5, 0.26); s.tick = AL.cloud.fly + 0.05; s.markT = 0; },
    update(s, dt, t, o, idle) {
      const k = poolK(s, AL.cloud.fly);
      s.mesh.visible = k > 0;
      if (!k) return;
      if (!s.landed) { s.landed = true; splashFx(s.x, s.z, s.r, AC, false); G.Audio.play('hiss'); }
      s.mesh.scale.setScalar(Math.max(0.01, s.r * k));
      s.disc.material.opacity = 0.22 + Math.sin(t * 3 + s.x) * 0.05;
      // the gas: soft green puffs drifting in it; the enemies in it look poisoned
      if (Math.random() < 0.55) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * s.r * 0.9; G.FX.smoke(s.x + Math.cos(a) * rr, s.y + 0.5, s.z + Math.sin(a) * rr, 1, 0x5e8a26, 1.8, 0.6); }
      if (Math.random() < 0.3) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * s.r; G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + 0.2, s.z + Math.sin(a) * rr, 0, U.rand(0.8, 2), 0, 0.7, 0.3, 0.04, 1.3, 2.8, 0.6, 1, 0.5, 0); }
      s.markT -= dt;
      if (s.markT <= 0) { s.markT = 0.5; markTox(s.x, s.z, s.r); }
      if (!G.auth() || idle) return;
      s.tick -= dt;
      if (s.tick > 0) return;
      s.tick = AL.cloud.every;
      const st = o.stats;
      C.forEachTarget(s.x, s.z, s.r, (q) => {
        C.damage(q, AL.cloud.dmg * st.lanceMult * st.dmgMult, { canCrit: false, source: 'skill', cls: 'poison', by: o });
        poison(o, q, 1);
        slow(q, AL.cloud.slow, 0.6);
      });
    },
    end(s) { dropAll(s); },
  };
  V.alCloud = (id, x0, z0, x, z, r, dur, key) => {
    x = +x || 0; z = +z || 0;
    lobFx(+x0 || 0, +z0 || 0, x, z, AL.cloud.fly, AC, 0.5, 2.2);
    G.Audio.play('throw');
    CL.addSummon('acid', { id: String(id), owner: String(key), x, z, r: U.clamp(+r || AL.cloud.r, 1, 10), dur: U.clamp(+dur || AL.cloud.dur, 1, 12) + AL.cloud.fly });
  };
  SUM.elixir = {
    make(s) { pool(s, 0x9affc8, 1.0, 0.3); s.tick = AL.elixir.fly + 0.1; s.guard = AL.elixir.guard; },
    update(s, dt, t, o, idle) {
      const k = poolK(s, AL.elixir.fly);
      s.mesh.visible = k > 0;
      if (!k) return;
      if (!s.landed) {
        s.landed = true;
        const y = hy(s.x, s.z);
        G.FX.burst(s.x, y + 0.6, s.z, { count: 26, color: 0x9affc8, intensity: 2.6, spread: 'ring', speed: [3, 7], life: [0.3, 0.6], size: [0.4, 0.04], up: 4, grav: 8 });
        G.FX.pillar(s.x, s.z, 0x9affc8, 30, 8);
        G.Audio.play('splash'); G.Audio.play('heal');
      }
      s.mesh.scale.setScalar(Math.max(0.01, s.r * k));
      if (Math.random() < 0.4) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * s.r; G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + 0.2, s.z + Math.sin(a) * rr, 0, U.rand(1, 2.4), 0, 0.8, 0.3, 0.03, 1.2, 2.8, 1.8, 1, 0.5, 0); }
      if (!G.auth() || idle) return;
      s.tick -= dt;
      if (s.tick > 0) return;
      s.tick = 0.5;
      for (const q of HS.list) if (q.alive && U.dist2(q.x, q.z, s.x, s.z) < s.r * s.r) q.heal(AL.elixir.hot * 0.5, true, o);
    },
    end(s) { dropAll(s); },
  };
  V.alElixir = (id, x0, z0, x, z, dur, key) => {
    x = +x || 0; z = +z || 0;
    lobFx(+x0 || 0, +z0 || 0, x, z, AL.elixir.fly, 0x9affc8, 0.5, 1.8);
    CL.addSummon('elixir', { id: String(id), owner: String(key), x, z, r: AL.elixir.r, dur: U.clamp(+dur || AL.elixir.dur, 1, 10) + AL.elixir.fly });
  };
  // the stone lands: a golden burst, and everything round it turns to gold (every machine marks them)
  function goldFx(x, z, r, dur) {
    const y = hy(x, z), now = G.Game.time;
    G.FX.ring(x, y + 0.2, z, 0.4, r, 0.4, AG, 3);
    G.FX.burst(x, y + 0.8, z, { count: 34, color: AG, intensity: 3, speed: [4, 11], life: [0.3, 0.6], size: [0.45, 0.04], grav: 6 });
    G.FX.gibs(x, y + 0.6, z, 0xd9a63a, 10, 0.22, 8);
    G.Render.flash(x, y + 1.5, z, AG, 110, 0.3, 16);
    for (const e of G.Enemies.list) if (e.alive && U.dist2(e.x, e.z, x, z) < (r + e.r) * (r + e.r)) e.goldUntil = Math.max(e.goldUntil || 0, now + dur * toughK(e));
    G.Audio.play('coinFlip'); G.Audio.play('shatter');
  }
  V.alStone = (x0, z0, x1, z1, r, key) => {
    x1 = +x1 || 0; z1 = +z1 || 0; r = U.clamp(+r || AL.stone.r, 1, 9);
    lobFx(+x0 || 0, +z0 || 0, x1, z1, AL.stone.fly, AG, 0.6, 2.2);
    G.Audio.play('throw');
    later(AL.stone.fly, () => { goldFx(x1, z1, r, AL.stone.gold); if (mine(key)) G.Render.shake(0.25); });
  };
  V.alGoldPop = (x, z, r) => goldFx(+x || 0, +z || 0, U.clamp(+r || AL.stone.r, 1, 9), 1);
  V.alPuff = (x, z, r) => {
    x = +x || 0; z = +z || 0; r = U.clamp(+r || AL.tox.passR, 1, 6);
    const y = hy(x, z);
    G.FX.smoke(x, y + 0.6, z, 6, 0x5e8a26, 1.8, 2.2);
    G.FX.burst(x, y + 0.8, z, { count: 16, color: AC, intensity: 2.6, speed: [2, 6], life: [0.3, 0.6], size: [0.4, 0.04] });
    markTox(x, z, r);
    if (near(x, z) > 0.45) G.Audio.play('hiss');
  };
  // the cauldron
  const POT_C = [AC, 0xff8a3a, 0x9fe0ff];
  SUM.cauldron = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const iron = mat('alIron', () => std(0x2e2a30, { roughness: 0.55, metalness: 0.6 })), brass = mat('alBrass', () => std(0xc89a3a, { roughness: 0.35, metalness: 0.8 }));
      addM(g, geo('alPot', () => new THREE.SphereGeometry(1.5, 20, 12, 0, TAU, Math.PI * 0.28, Math.PI * 0.72)), iron, 0, 1.45, 0);
      addM(g, geo('alRim', () => new THREE.TorusGeometry(1.28, 0.16, 8, 28).rotateX(Math.PI / 2)), brass, 0, 2.38, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.5, leg = addM(g, geo('alLeg', () => new THREE.CylinderGeometry(0.12, 0.08, 0.9, 6)), iron, Math.cos(a) * 1.0, 0.35, Math.sin(a) * 1.0);
        leg.rotation.set(-Math.sin(a) * 0.3, 0, Math.cos(a) * 0.3);
      }
      s.liquid = addM(g, geo('alLiq', () => new THREE.CircleGeometry(1.22, 28).rotateX(-Math.PI / 2)), ownMat(s, addMat(AC, 2.2, 0.95)), 0, 2.3, 0, false);
      s.fire = addM(g, geo('alFire', () => new THREE.ConeGeometry(0.75, 0.9, 8, 1, true)), ownMat(s, addMat(0xff8a3a, 2.4, 0.8)), 0, 0.45, 0, false);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.tick = 0.5; s.pk = 2;
      G.FX.explosion(s.x, s.y, s.z, 3, AC, 0.3 * near(s.x, s.z));
      G.Audio.play('slam'); G.Audio.play('bubble');
    },
    update(s, dt, t, o, idle) {
      s.mesh.scale.setScalar(Math.max(0.01, grow(s, 0.4, 0.3)));
      s.mesh.rotation.y = Math.sin(t * 1.3) * 0.05;
      s.liquid.position.y = 2.3 + Math.sin(t * 5) * 0.04;
      s.fire.scale.set(1, 0.8 + Math.sin(t * 17) * 0.2, 1);
      // bubbles, steam and now and then a gloop
      if (Math.random() < 0.6) { const a = Math.random() * TAU, rr = Math.random() * 1.1; G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + 2.4, s.z + Math.sin(a) * rr, 0, U.rand(1.5, 3.5), 0, 0.6, 0.35, 0.05, 1.3, 2.8, 0.7, 1, 0.8, 0); }
      if (Math.random() < 0.12) G.FX.smoke(s.x, s.y + 2.8, s.z, 1, 0x7a9a5a, 1.4, 1.2);
      if (Math.random() < 0.05 && near(s.x, s.z) > 0.4) G.Audio.play('bubble');
      if (!G.auth() || idle) return;
      s.tick -= dt;
      if (s.tick > 0) return;
      s.tick = AL.pot.every;
      // the next one: whoever it has left alone longest (a new one first)
      let best = null, bt = Infinity;
      C.forEachTarget(s.x, s.z, AL.pot.r, (q) => { const k = (q.potT || 0) + Math.random() * 0.01; if (k < bt) { bt = k; best = q; } });
      if (!best) return;
      best.potT = G.Game.time;
      const pk = (s.pk = (s.pk + 1) % 3), x1 = R1(best.x), z1 = R1(best.z);
      G.Net.vis('alLob', pk, R1(s.x), R1(s.z), x1, z1);
      G.Enemies.later(AL.pot.fly, () => potHit(o, pk, x1, z1));
    },
    end(s) {
      if (s.t >= s.dur - 0.05) {
        // it boils over
        const y = hy(s.x, s.z);
        G.FX.explosion(s.x, y, s.z, AL.pot.boomR * 0.7, AC, 0.5 * near(s.x, s.z));
        G.FX.ring(s.x, y + 0.3, s.z, 0.5, AL.pot.boomR, 0.5, AC, 3);
        G.FX.smoke(s.x, y + 1, s.z, 14, 0x5e8a26, 3, 4);
        markTox(s.x, s.z, AL.pot.boomR);
        G.Audio.play('explode', { big: true }); G.Audio.play('splash');
        const o = HS.get(s.owner);
        if (G.auth() && o) C.forEachTarget(s.x, s.z, AL.pot.boomR, (q) => {
          const [kx, kz] = outward(q, s.x, s.z);
          C.damage(q, AL.pot.boom * o.stats.dmgMult, { kx, kz, knock: 12, source: 'ult', by: o });
          poison(o, q, 3);
        });
      }
      dropAll(s);
    },
  };
  // a potion out of the cauldron (host): acid, fire or frost
  function potHit(o, pk, x, z) {
    const st = o.stats;
    if (pk === 0) C.forEachTarget(x, z, AL.pot.acidR, (q) => { C.damage(q, AL.pot.acid * st.dmgMult, { source: 'ult', cls: 'poison', by: o }); poison(o, q, 2); });
    else if (pk === 1) C.forEachTarget(x, z, AL.pot.fireR, (q) => { const [kx, kz] = outward(q, x, z); C.damage(q, AL.pot.fire * st.dmgMult, { kx, kz, knock: 7, source: 'ult', by: o }); if (q.applyStatus) q.applyStatus('burn', 8, 3); });
    else C.forEachTarget(x, z, AL.pot.frostR, (q) => { C.damage(q, AL.pot.frost * st.dmgMult, { source: 'ult', by: o }); stun(q, 1); });
  }
  V.alPot = (id, x0, z0, x, z, dur, key) => {
    x = +x || 0; z = +z || 0;
    lobFx(+x0 || 0, +z0 || 0, x, z, 0.3, AC, 0.8, 3);
    CL.addSummon('cauldron', { id: String(id), owner: String(key), x, z, dur: U.clamp(+dur || AL.pot.dur, 1, 10) });
  };
  V.alLob = (pk, x0, z0, x1, z1) => {
    pk = U.clamp(pk | 0, 0, 2); x1 = +x1 || 0; z1 = +z1 || 0;
    lobFx(+x0 || 0, +z0 || 0, x1, z1, AL.pot.fly, POT_C[pk], 0.55, 3.2, 2.6);
    later(AL.pot.fly, () => {
      const y = hy(x1, z1);
      if (pk === 0) splashFx(x1, z1, AL.pot.acidR, AC, true);
      else if (pk === 1) { G.FX.explosion(x1, y, z1, AL.pot.fireR, 0xff8a3a, 0.08 * near(x1, z1)); G.Audio.play('explode'); }
      else { G.FX.burst(x1, y + 0.8, z1, { count: 22, color: 0xbff0ff, intensity: 2.8, speed: [3, 8], life: [0.25, 0.5], size: [0.4, 0.03] }); G.FX.ring(x1, y + 0.2, z1, 0.3, AL.pot.frostR, 0.3, 0x9fe0ff, 2.4); G.Audio.play('freeze'); }
    });
  };

  // ======================================================================
  // 18. blood mage: pays in its own blood, and drinks it back
  // ======================================================================
  CL.order.push('bloodmage');
  const HC = 0xff3048, HD = 0x8a0e1e;
  // pay: the share of its health each skill costs (never the last point), and how much paid makes
  // a point of fury (혈기: +3% damage each, up to 10; it ebbs once nothing is paid for `ebb` s).
  // lance: the blood lance (charged). pact: the blood pact, the only time its blows drink (leech).
  // burst: the hemorrhage (erupts `t` s after it is cast). moon: the blood moon (every `every` s it
  // drains the `n` nearest within r, and everything within bleedR bleeds).
  // (2026-12-06: every blow used to drink 4% whatever it did, so plain drops healed it without the
  // pact; and the price went up: 6/15/8% → 9/20/12%)
  const HM = (CL.HM = {
    pay: { s1: 0.09, s2: 0.2, s3: 0.12, per: 10, ebb: 5 }, fury: 0.03,
    lance: { len: 22, dmg: 30, full: 70, bleed: 6, heal: 0.15 },
    pact: { dur: 5, dmg: 1.3, leech: 0.15 },
    burst: { r: 4, t: 0.6, dmg: 60, bleed: 8, heal: 5 },
    moon: { first: 0.3, every: 0.5, n: 4, r: 10, dmg: 26, heal: 0.4, bleedR: 14, bleed: 14 },
  });
  CL.TIMERS.push('hmPactT');
  const BLEED = new Set();
  // bleeding (host): the strongest bleed on it holds, for the longest time left
  function bleed(h, t, dps, dur) {
    if (!t || !t.alive) return;
    const same = t.bleedBy === h;
    t.bleedDps = same ? Math.max(t.bleedDps || 0, dps) : dps;
    t.bleedT = Math.max(same ? t.bleedT || 0 : 0, dur);
    t.bleedBy = h; t.bleedUntil = G.Game.time + t.bleedT;
    if (!(t.bleedTick > 0)) t.bleedTick = 0.5;
    BLEED.add(t);
  }
  // health paid for a skill (host): fury for every `per` of it; free under the blood moon
  function pay(h, k) {
    if (!h.auth || h.ultT > 0) return;
    const c = Math.min(Math.max(0, h.hp - 1), h.hp * k);
    if (c < 0.5) return;
    h.hp -= c;
    h.hmPaid = (h.hmPaid || 0) + c;
    h.hmEbbT = HM.pay.ebb;
    while (h.hmPaid >= HM.pay.per) { h.hmPaid -= HM.pay.per; CL.gain(h, 1); }
    G.Net.vis('hmPay', R1(h.x), R1(h.z), Math.round(c), h.key);
  }
  const leechOf = (h) => (h.hmPactT > 0 ? HM.pact.leech + 0.04 * cv(h, 'hmThirst') : 0);
  // drinking from many at once (2026-12-08: area hits on a crowd healed it many times over late in a
  // run). Each enemy it draws blood from stays on its list for `win` s after the last draw; the first
  // on the list gives all it would, every one after half of the one before (k), so however many it
  // drinks from at once it gets back at most twice what one gives. A boss and its parts count as one.
  HM.draw = { win: 0.6, k: 0.5 };
  function drawK(h, t) {
    const src = (t && t.boss) || t, now = G.Game.time, m = h.hmDraw || (h.hmDraw = new Map());
    for (const [q, v] of m) if (now - v.at > HM.draw.win || now < v.at) m.delete(q);
    let v = m.get(src);
    if (!v) { v = { n: (h.hmDrawN = (h.hmDrawN || 0) + 1), at: now }; m.set(src, v); }
    else v.at = now;
    let rank = 0;
    for (const w of m.values()) if (w.n < v.n) rank++;
    return Math.pow(HM.draw.k, rank);
  }
  // '피의 군주': with full fury, a second drop goes out and the drops make them bleed
  const LORD = { more: 1, color: 0xff6070 };
  const PACT_AURA = { cd: 1.4 };
  def({
    id: 'bloodmage', tier: 3, name: '혈마도사', role: '제 피를 바쳐 힘을 얻는 흑마법사', emblem: 'bloodmoon', css: '#e05a6a', energy: HC, ultDur: 6, size: 1.02,
    resource: { max: 10, name: '혈기' },
    // (2026-12-12, "스킬 아무것도 안 써도 그냥 좌클릭으로 공격하면 … 피가 차는 현상"): its health came back
    // by other ways than its blood: the life orbs monsters drop on dying (more of them die with '불씨'),
    // the forge's and '새싹''s regeneration, '흡혈' on kills. Now none of them heal it: no regeneration
    // (hero.js), a life orb is 2 fury instead (pickups.js), and '새싹' and '흡혈' are not offered to it.
    // Allies' heals and the altar between stages still do.
    bloodOnly: true, cardOff: ['regen', 'vampire'],
    trait: { name: '피의 대가', desc: '스킬은 현재 체력의 일부를 바쳐야 쓸 수 있습니다(마지막 1은 남김). 바친 체력 10마다 혈기 +1(최대 10), 혈기 하나당 주는 피해 +3%. 5초 동안 바치지 않으면 혈기가 조금씩 식습니다. 피는 피의 계약, 혈창, 혈액 폭발, 혈월로만 되찾습니다(동료의 치유와 스테이지 사이 제단은 예외). 저절로 차는 회복은 없고, 생명 구슬은 체력 대신 혈기 +2가 됩니다. 여러 적에게서 한꺼번에 되찾으면 둘째 적부터는 앞 적의 절반씩만 돌아옵니다.' },
    basic: { name: '핏방울', icon: 'drop', desc: '적을 따라가는 빠른 핏방울', spread: 0.1, sfx: 'blood' },
    stats(s) { s.maxHp = 110; s.dmg = 13; s.fireRate = 3.4; s.projSpeed = 30; s.projLife = 0.72; s.projSize = 0.95; s.homing += 0.35; },
    fireMod: (h) => ((h.res || 0) >= 10 && cv(h, 'hmLord') ? LORD : null),
    skills: [
      { name: '혈창', icon: 'bloodlance', kind: 'charge', cd: 5, chargeTime: 0.9, line: (ch, s) => ({ len: HM.lance.len, w: (0.8 + ch * 1.2) * s.lanceWidth }),
        desc: '체력 9%를 바쳐 피의 창을 모았다가 떼면 22m를 꿰뚫음(피해 30~100). 끝까지 모으면 맞은 적이 4초 동안 출혈(초당 6)하고, 준 피해의 15%만큼 체력을 되찾음(둘째 적부터 절반씩)',
        up: '혈창 피해 <b>+45%</b>, 굵기 <b>+20%</b>',
        use(h, a) {
          const s = h.stats, ch = U.clamp(a.ch || 0, 0, 1), full = ch > 0.95, ang = a.ang, w = (0.8 + ch * 1.2) * s.lanceWidth;
          h.facing = ang;
          if (shows(h)) vb(h, 'hmLance', R1(h.x), R1(h.z), R2(ang), R2(w), full ? 1 : 0, h.key);
          if (!h.auth) return;
          pay(h, HM.pay.s1);
          let got = 0;
          C.line(h.x, h.z, ang, HM.lance.len, w, (t) => {
            const d = C.damage(t, (HM.lance.dmg + HM.lance.full * ch) * s.lanceMult * s.dmgMult, { kx: Math.cos(ang), kz: Math.sin(ang), knock: 5 + 6 * ch, source: 'skill', procs: full, by: h }) || 0;
            if (full) { if (d > 0) got += d * drawK(h, t); bleed(h, t, HM.lance.bleed, 4); }
          });
          if (got > 0) h.heal(got * HM.lance.heal, false);
        } },
      { name: '피의 계약', icon: 'pact', kind: 'self', cd: 14,
        desc: '체력 20%를 바쳐 5초 동안 주는 피해 +30%, 주는 모든 피해의 15%만큼 체력을 되찾음(흡혈, 여러 적이면 둘째부터 절반씩). 그동안 핏방울이 적을 하나 더 꿰뚫음',
        up: '피의 계약 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h) {
          const dur = HM.pact.dur + extra(h.stats) + 2 * cv(h, 'hmPact');
          if (shows(h)) vb(h, 'hmPact', R1(h.x), R1(h.z), R1(dur), h.key);
          if (h.auth) pay(h, HM.pay.s2);
        } },
      { name: '혈액 폭발', icon: 'hemorrhage', kind: 'place', cd: 10, range: 16, ring: (s) => HM.burst.r * s.meteorRadius,
        desc: '체력 12%를 바쳐 정한 자리의 피를 끓임: 0.6초 뒤 4m 안의 적에게서 피가 터져 나와 피해 60과 4초 출혈(초당 8). 첫 적에게서 체력 5를 되찾고, 다음 적부터는 절반씩',
        up: '혈액 폭발 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, R = HM.burst.r * s.meteorRadius, x = a.x, z = a.z;
          if (shows(h)) vb(h, 'hmBurst', R1(x), R1(z), R1(R), h.key);
          if (!h.auth) return;
          pay(h, HM.pay.s3);
          G.Enemies.later(HM.burst.t, () => {
            let n = 0;
            C.forEachTarget(x, z, R, (t) => { n += drawK(h, t); C.damage(t, HM.burst.dmg * s.meteorMult * s.dmgMult, { kx: t.x - x, kz: t.z - z, knock: 4, source: 'skill', by: h }); bleed(h, t, HM.burst.bleed, 4); });
            if (n > 0) h.heal(n * HM.burst.heal, false);
          });
        } },
    ],
    ult: { name: '혈월', icon: 'bloodcrescent', desc: '선 자리에 붉은 달을 띄움(움직여도 달은 그 자리에 머묾): 6초 동안 그 둘레 14m 안의 모든 적이 출혈(초당 14)하고, 0.5초마다 10m 안의 가까운 적 넷에게서 피를 빨아들임(하나당 피해 26, 첫 적은 그 40%를 회복하고 다음 적부터는 절반씩. 어디에 있든 혈마도사에게 돌아옴). 그동안 혈기가 가득 차고 스킬에 체력을 바치지 않음' },
    dealtK: (h) => (1 + HM.fury * (h.res || 0)) * (h.hmPactT > 0 ? HM.pact.dmg : 1),
    // the pact pierces; '피의 서약' makes cooldowns run faster while it lasts (its own aura)
    onShot: (h) => (h.hmPactT > 0 ? PACT_SHOT : null),
    aura: (o, h) => (h === o && o.hmPactT > 0 && cv(o, 'hmPact') ? PACT_AURA : null),
    // under the pact every blow drinks; '피의 군주': drops at full fury make them bleed
    onHitK(h, t, dealt, crit, killed, o) {
      const L = leechOf(h);
      if (L > 0 && dealt > 0) { const q = drawK(h, t); if (h.hp < h.stats.maxHp) h.heal(dealt * L * q, true); }
      if (o.source === 'bolt' && !killed && (h.res || 0) >= 10 && cv(h, 'hmLord')) bleed(h, t, 5, 3);
    },
    // (host) the bleeding, and fury ebbing once nothing is paid
    tick(h, dt) {
      const k = h.stats.dmgMult;
      for (const t of BLEED) {
        if (t.bleedBy !== h) continue;
        if (!t.alive || !(t.bleedT > 0)) { BLEED.delete(t); continue; }
        t.bleedT -= dt; t.bleedTick -= dt;
        if (t.bleedTick > 0) continue;
        t.bleedTick = 0.5;
        C.damage(t, t.bleedDps * 0.5 * k, { canCrit: false, source: 'bleed', cls: 'blood', by: h });
      }
      if (h.ultT > 0) { h.res = 10; return; }
      h.hmEbbT = (h.hmEbbT || 0) - dt;
      if (h.hmEbbT > 0 || !(h.res > 0)) return;
      h.hmEbbT = 1.5;
      h.res = Math.max(0, h.res - 1);
    },
    reset(h) { h.hmPaid = 0; h.hmEbbT = 0; h.hmPactT = 0; h.hmDraw = null; h.hmDrawN = 0; for (const t of BLEED) if (t.bleedBy === h) BLEED.delete(t); },
    // (2026-12-13, "궁극기를 사용하면 내가 움직이는 걸 따라 오는게 아니라 가만히 그 자리에서 발동되게": the
    // moon stays over the spot it was called at; it used to follow its caster. The blood it draws
    // still goes to the blood mage, wherever it is)
    ultStart(h) {
      h.hmMoonX = h.x; h.hmMoonZ = h.z;
      G.Net.vis('ultFx', 'bloodmage', R1(h.x), R1(h.z), h.key);
      G.Net.vis('hmMoon', uid(h), R1(h.ultT), R1(h.x), R1(h.z), h.key);
      h.ultTick = HM.moon.first;
    },
    ultTick(h) {
      h.ultTick = HM.moon.every;
      if (!h.alive) return;
      const M = HM.moon, s = h.stats, x = h.hmMoonX, z = h.hmMoonZ;
      C.forEachTarget(x, z, M.bleedR, (t) => bleed(h, t, M.bleed, 1));
      // the nearest few give up their blood
      const list = [];
      C.forEachTarget(x, z, M.r, (t) => list.push(t));
      list.sort((a, b) => U.dist2(a.x, a.z, x, z) - U.dist2(b.x, b.z, x, z));
      const pts = [];
      let got = 0;
      for (const t of list.slice(0, M.n)) {
        pts.push(R1(t.x), R1(t.z));
        got += (C.damage(t, M.dmg * s.dmgMult, { canCrit: false, source: 'ult', cls: 'blood', by: h }) || 0) * drawK(h, t);
      }
      if (pts.length) G.Net.vis('hmDrain', pts, h.key);
      if (got > 0) h.heal(got * M.heal, true);
    },
    model(h, add, M) {
      const red = shine(h, HC, 2.6);
      // a circlet of thorns with a blood-red gem, a high collar
      add(new THREE.TorusGeometry(0.262, 0.035, 6, 20), M.gold, 0, 1.9, 0).rotation.x = Math.PI / 2;
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.45; add(new THREE.ConeGeometry(0.035, 0.17, 4), M.gold, Math.cos(a) * 0.262, 1.99, Math.sin(a) * 0.262); }
      add(new THREE.OctahedronGeometry(0.065), red, 0, 1.9, -0.28);
      add(new THREE.CylinderGeometry(0.32, 0.22, 0.26, 10, 1, true), M.cape, 0, 1.62, 0.02);
      // three drops of blood circling it
      h.parts.drops = [0, 1, 2].map(() => part(h, h.body, new THREE.SphereGeometry(0.075, 8, 6).scale(1, 1.35, 1), red));
    },
    anim(h, dt, t) {
      const d = h.parts.drops;
      if (!d) return;
      // (under its blood moon the drops swing wide and fast, swollen; hmMoonT is set by the moon itself)
      const pact = h.hmPactT > 0, moon = h.hmMoonT > 0, r = moon ? 0.98 : pact ? 0.78 : 0.62, sp = moon ? 5.6 : pact ? 4.2 : 2;
      for (let i = 0; i < 3; i++) {
        const a = t * sp + (i / 3) * TAU;
        d[i].position.set(Math.cos(a) * r, 1.35 + Math.sin(t * 3 + i * 2) * (moon ? 0.32 : 0.12), Math.sin(a) * r);
        d[i].scale.setScalar((1 + (h.res || 0) * 0.045) * (moon ? 1.35 : 1));
      }
      if ((pact || moon) && Math.random() < (moon ? 0.7 : 0.35)) G.FX.trail(h.x + U.rand(-0.5, 0.5), h.y + U.rand(0.3, 2), h.z + U.rand(-0.5, 0.5), HC, 0.4, 0.3, 2.4);
    },
    look(h) { if (Math.random() < 0.5) G.FX.P.emit(h.x + U.rand(-0.8, 0.8), h.y + U.rand(1, 2.4), h.z + U.rand(-0.8, 0.8), 0, -U.rand(0.5, 1.5), 0, 0.6, 0.3, 0.04, 2.4, 0.25, 0.3, 1, 0.5, 4); },
  });
  const PACT_SHOT = { pierce: 1 };
  cards('bloodmage', [
    UPD('hmThirst', '갈증', 'drop', 'common', 3, (l) => `피의 계약 흡혈 <b>+${4 * l}%</b>, 최대 체력 <b>+${5 * l}</b>`, (s) => { s.hmThirst = (s.hmThirst || 0) + 1; s.maxHp += 5; }),
    UPD('hmPact', '피의 서약', 'pact', 'epic', 1, () => '피의 계약이 <b>2초</b> 더 이어지고, 그동안 스킬 대기시간이 <b>40%</b> 빨리 돎', addStat('hmPact', 1)),
    UPD('hmLord', '피의 군주', 'bloodmoon', 'legendary', 1, () => '혈기가 가득(10)하면 핏방울이 <b>하나 더</b> 나가고, 맞은 적을 3초 동안 <b>출혈</b>시킴(초당 5)', addStat('hmLord', 1)),
  ]);

  // ---- what every machine sees ----
  // enemies near a spot (or along a line) look as if bleeding
  function markBleed(x, z, r, dur) {
    const until = G.Game.time + dur;
    for (const e of G.Enemies.list) if (e.alive && U.dist2(e.x, e.z, x, z) < (r + e.r) * (r + e.r)) e.bleedUntil = Math.max(e.bleedUntil || 0, until);
  }
  V.hmPay = (x, z, n, key) => {
    const y = hy(x, z);
    G.FX.burst(x, y + 1.2, z, { count: 12, color: HC, intensity: 2.4, speed: [2, 5], life: [0.25, 0.5], size: [0.3, 0.03], grav: 9 });
    G.FX.dmgNumber(x, y + 2, z, '-' + (n | 0), 'blood');
    if (mine(key)) G.Audio.play('pulse');
  };
  V.hmLance = (x, z, a, w, full, key) => {
    x = +x || 0; z = +z || 0; a = +a || 0; w = U.clamp(+w || 1, 0.3, 4);
    const y = hy(x, z) + 1.3, L = HM.lance.len;
    G.FX.beam(x, y, z, a, L, w, full ? 0xff6070 : HC, 0.3);
    G.FX.beam(x, y, z, a, L, w * 0.35, 0xffd0d4, 0.18);
    for (let i = 0; i < 14; i++) { const q = Math.random() * L; G.FX.P.emit(x + Math.cos(a) * q, y, z + Math.sin(a) * q, U.rand(-1, 1), U.rand(0, 2), U.rand(-1, 1), 0.5, 0.3, 0.03, 2.4, 0.25, 0.3, 1, 0.5, 9); }
    if (full) for (let i = 0; i < 6; i++) markBleed(x + Math.cos(a) * (i + 0.5) * (L / 6), z + Math.sin(a) * (i + 0.5) * (L / 6), w / 2 + 1, 4);
    G.Audio.play('lanceFire', { power: full ? 1.2 : 0.7 }); G.Audio.play('blood');
    if (mine(key)) G.Render.shake(full ? 0.25 : 0.1);
  };
  V.hmPact = (x, z, dur, key) => {
    const h = ownerOf(key), y = hy(x, z);
    if (h) h.hmPactT = U.clamp(+dur || HM.pact.dur, 0.5, 10);
    G.FX.ring(x, y + 0.3, z, 0.4, 3.2, 0.35, HC, 3);
    G.FX.burst(x, y + 0.4, z, { count: 30, color: HC, intensity: 2.8, spread: 'up', speed: [3, 9], life: [0.3, 0.6], size: [0.4, 0.03] });
    G.FX.pillar(x, z, HD, 30, 8);
    G.Audio.play('drain'); G.Audio.play('pulse');
    if (mine(key)) G.Render.shake(0.2);
  };
  V.hmBurst = (x, z, r, key) => {
    x = +x || 0; z = +z || 0; r = U.clamp(+r || HM.burst.r, 1, 9);
    G.FX.telegraph({ shape: 'circle', x, z, r, dur: HM.burst.t, color: HC, k: 1.5 });
    G.Audio.play('drain');
    later(HM.burst.t, () => {
      const y = hy(x, z);
      G.FX.ring(x, y + 0.2, z, 0.4, r, 0.35, HC, 3);
      G.FX.burst(x, y + 0.6, z, { count: 40, color: HC, intensity: 2.8, spread: 'up', speed: [5, 12], life: [0.3, 0.7], size: [0.45, 0.04], grav: 12 });
      // blood spikes out of the ground
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + Math.random() * 0.6, d = r * Math.sqrt(Math.random()) * 0.85, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = hy(px, pz);
        G.FX.lightning(px, py - 0.2, pz, px + U.rand(-0.2, 0.2), py + 1.4 + Math.random(), pz + U.rand(-0.2, 0.2), HC, 0.3, 0.3, 0.12);
      }
      markBleed(x, z, r, 4);
      G.Audio.play('blood'); G.Audio.play('slam');
      if (mine(key)) G.Render.shake(0.3);
    });
  };
  // ---- 혈월 ----
  // The blood mage throws its blood at the sky and a moon comes out of it over the spot, pale; the
  // earth's shadow crosses it and it turns to blood. The field reddens under it and a circle of thorns
  // opens on the ground there as far as the moon reaches (14 m, where everything bleeds), the 10 m it
  // drinks from ringed inside with the moon's eight phases, its light falling on the middle. Every draw
  // the moon and the circle throb with a heartbeat and the blood of the nearest arcs over into the blood
  // mage, wherever it is, and from everything bleeding under it a red mist rises toward the moon. At the
  // end the shadow leaves the moon, it pales and goes, and the blood it held rains down.
  // (2026-12-13, "혈마도사의 궁극기를 화려하게 개선시켜줘" and "약간 화면도 살짝 붉어지면서": the look and the
  // sound; then "가만히 그 자리에서 발동되게": all of it stays where it was called)
  // where the moon hangs over that spot, y m up and z m behind, and how big it is (r): seen from the
  // spot it sits at the top of the view, its lower part showing (it hung 9 m up and 4.4 m behind its
  // caster before: past the top edge; lower down, it veiled the very enemies being drunk from).
  // red: how red its caster's screen goes
  const MOON = { y: 6.3, z: -7.6, r: 3.4, red: 0.62 };
  const ease = (k) => k * k * (3 - 2 * k);
  // ---- its pictures: each drawn once on a canvas, and shared ----
  const hmTexC = {};
  // a seeded random: the runes come out the same every time
  const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
  // a rune: a staff and one to three branches off it, 2s tall
  function rune(x, rnd, s) {
    const at = (i) => [((i % 3) - 1) * s * 0.55, (((i / 3) | 0) - 1) * s];
    x.beginPath(); x.moveTo(0, -s); x.lineTo(0, s);
    for (let k = 1 + ((rnd() * 3) | 0); k > 0; k--) {
      const [ax, ay] = at([1, 4, 7][(rnd() * 3) | 0]), [bx, by] = at([0, 2, 3, 5, 6, 8][(rnd() * 6) | 0]);
      x.moveTo(ax, ay); x.lineTo(bx, by);
    }
    x.stroke();
  }
  // a phase of the moon, r big at (cx, cy): p 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter
  function phase(x, cx, cy, r, p) {
    x.beginPath(); x.arc(cx, cy, r, 0, TAU); x.stroke();
    if (!p) return;
    const k = Math.cos(p * TAU) * r, wax = p < 0.5;
    // the lit limb (the right one while it waxes), then back along the edge of the shadow
    x.beginPath();
    x.arc(cx, cy, r, -Math.PI / 2, Math.PI / 2, !wax);
    x.ellipse(cx, cy, Math.abs(k), r, 0, Math.PI / 2, -Math.PI / 2, wax ? k > 0 : k < 0);
    x.fill();
  }
  // a drop of blood, its point outward at angle a
  function drop(x, px, py, a, s) {
    x.save(); x.translate(px, py); x.rotate(a + Math.PI / 2);
    x.beginPath(); x.moveTo(0, -s * 2);
    x.bezierCurveTo(s * 0.4, -s * 1.2, s, -s * 0.4, s, s * 0.3); x.arc(0, s * 0.3, s, 0, Math.PI); x.bezierCurveTo(-s, -s * 0.4, -s * 0.4, -s * 1.2, 0, -s * 2);
    x.fill(); x.restore();
  }
  function hmTex(kind) {
    if (hmTexC[kind]) return hmTexC[kind];
    const c = document.createElement('canvas'), x = c.getContext('2d');
    let srgb = true;
    if (kind === 'surface') {
      // the moon's face in grey (the shader colours it): seas, more of them up and to the left, craters
      // with a lit rim, a young one with its rays, grain
      const n = 256, m = n / 2, rnd = seeded(7);
      c.width = c.height = n; srgb = false;
      x.fillStyle = '#d2d2d2'; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 10; i++) {
        const px = m + (rnd() - 0.62) * n * 0.72, py = m + (rnd() - 0.58) * n * 0.72, r = n * (0.07 + rnd() * 0.13);
        const g = x.createRadialGradient(px, py, 0, px, py, r);
        g.addColorStop(0, 'rgba(64,64,64,0.7)'); g.addColorStop(0.65, 'rgba(64,64,64,0.42)'); g.addColorStop(1, 'rgba(64,64,64,0)');
        x.fillStyle = g; x.fillRect(0, 0, n, n);
      }
      for (let i = 0; i < 52; i++) {
        const px = rnd() * n, py = rnd() * n, r = 1.5 + rnd() * rnd() * 13;
        x.fillStyle = 'rgba(50,50,50,0.3)'; x.beginPath(); x.arc(px, py, r, 0, TAU); x.fill();
        x.strokeStyle = 'rgba(255,255,255,0.45)'; x.lineWidth = Math.max(1, r * 0.25);
        x.beginPath(); x.arc(px, py, r, 0.3, 2.4); x.stroke();
      }
      const tx = m + n * 0.12, ty = m + n * 0.26;
      x.strokeStyle = 'rgba(255,255,255,0.16)';
      for (let i = 0; i < 14; i++) { const a = rnd() * TAU, L = n * (0.15 + rnd() * 0.3); x.lineWidth = 1 + rnd() * 2; x.beginPath(); x.moveTo(tx, ty); x.lineTo(tx + Math.cos(a) * L, ty + Math.sin(a) * L); x.stroke(); }
      x.fillStyle = 'rgba(255,255,255,0.8)'; x.beginPath(); x.arc(tx, ty, 3.5, 0, TAU); x.fill();
      const im = x.getImageData(0, 0, n, n), d = im.data;
      for (let i = 0; i < d.length; i += 4) { const v = (rnd() - 0.5) * 22; d[i] += v; d[i + 1] += v; d[i + 2] += v; }
      x.putImageData(im, 0, 0);
    } else if (kind === 'corona') {
      // the glow round the moon and its rays, long and short by turns
      const n = 256, m = n / 2, rnd = seeded(11);
      c.width = c.height = n;
      const g = x.createRadialGradient(m, m, 0, m, m, m);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.2, 'rgba(255,255,255,0.55)'); g.addColorStop(0.45, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, n, n);
      x.translate(m, m);
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * TAU + (rnd() - 0.5) * 0.1, L = m * (i % 2 ? 0.5 + rnd() * 0.2 : 0.72 + rnd() * 0.28), w = i % 2 ? 0.018 : 0.03, r0 = m * 0.22;
        const lg = x.createLinearGradient(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * L, Math.sin(a) * L);
        lg.addColorStop(0, 'rgba(255,255,255,0.7)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = lg;
        x.beginPath(); x.moveTo(Math.cos(a - w) * r0, Math.sin(a - w) * r0); x.lineTo(Math.cos(a) * L, Math.sin(a) * L); x.lineTo(Math.cos(a + w) * r0, Math.sin(a + w) * r0); x.closePath(); x.fill();
      }
    } else if (kind === 'runes') {
      // a band of runes between two thin rings (round the moon, tilted)
      const n = 512, m = n / 2, rnd = seeded(23);
      c.width = c.height = n;
      x.translate(m, m); x.strokeStyle = '#fff'; x.lineCap = 'round';
      x.lineWidth = 3; x.beginPath(); x.arc(0, 0, m * 0.97, 0, TAU); x.stroke();
      x.lineWidth = 2; x.globalAlpha = 0.8; x.beginPath(); x.arc(0, 0, m * 0.79, 0, TAU); x.stroke();
      x.globalAlpha = 1; x.lineWidth = 3.4;
      for (let i = 0; i < 24; i++) { x.save(); x.rotate((i / 24) * TAU); x.translate(0, -m * 0.88); rune(x, rnd, m * 0.05); x.restore(); }
    } else if (kind === 'sigil') {
      // the circle on the ground: a rim of thorns as far as the moon reaches, a band of runes, the ring
      // it drinks from with the moon's eight phases on it, an eight-pointed star whose points reach for
      // them, and a heart ringed with drops
      const n = 1024, m = n / 2, R = m * 0.985, rr = R * (HM.moon.r / HM.moon.bleedR), rnd = seeded(5);
      c.width = c.height = n;
      x.translate(m, m); x.strokeStyle = x.fillStyle = '#fff'; x.lineCap = 'round'; x.lineJoin = 'round';
      const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.stroke(); };
      const spike = (a, r0, r1, w) => { const ca = Math.cos(a), sa = Math.sin(a); x.beginPath(); x.moveTo(ca * r0 - sa * w, sa * r0 + ca * w); x.lineTo(ca * r1, sa * r1); x.lineTo(ca * r0 + sa * w, sa * r0 - ca * w); x.closePath(); x.fill(); };
      ring(R, 7); ring(R * 0.952, 2.6, 0.85);
      x.globalAlpha = 0.9;
      for (let i = 0; i < 120; i++) { const big = i % 5 === 0; spike((i / 120) * TAU, R * 0.952, R * (big ? 0.89 : 0.925), big ? 6.5 : 3.6); }
      ring(R * 0.87, 2, 0.6); ring(R * 0.79, 2, 0.6);
      x.globalAlpha = 0.85; x.lineWidth = 3;
      for (let i = 0; i < 40; i++) { x.save(); x.rotate((i / 40) * TAU); x.translate(0, -R * 0.83); rune(x, rnd, R * 0.024); x.restore(); }
      ring(rr, 6); ring(rr * 0.972, 2, 0.75);
      const pr = R * 0.036;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU - Math.PI / 2, px = Math.cos(a) * rr, py = Math.sin(a) * rr;
        x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 1; x.beginPath(); x.arc(px, py, pr * 1.5, 0, TAU); x.fill();
        x.globalCompositeOperation = 'source-over'; x.lineWidth = 2.6; phase(x, px, py, pr, i / 8);
      }
      x.globalAlpha = 0.55; x.lineWidth = 2.2; x.beginPath();
      for (let k = 0; k <= 8; k++) { const a = -Math.PI / 2 + (((k * 3) % 8) / 8) * TAU; x.lineTo(Math.cos(a) * rr * 0.9, Math.sin(a) * rr * 0.9); }
      x.stroke();
      ring(rr * 0.4, 3, 0.75); ring(rr * 0.33, 1.6, 0.5);
      x.globalAlpha = 0.85;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; drop(x, Math.cos(a) * rr * 0.47, Math.sin(a) * rr * 0.47, a, R * 0.012); }
    } else if (kind === 'shaft') {
      // the moonlight falling on the blood mage: narrower toward the moon, soft at its edges, streaked
      const w = 64, hh = 128, rnd = seeded(3);
      c.width = w; c.height = hh;
      const im = x.createImageData(w, hh), d = im.data, st = Array.from({ length: w }, () => 0.7 + rnd() * 0.3);
      for (let j = 0; j < hh; j++) {
        const v = 1 - j / (hh - 1), half = 0.5 - 0.32 * v, b = Math.min(1, v / 0.14) * (0.4 + 0.6 * v);
        for (let i = 0; i < w; i++) {
          const u = (i + 0.5) / w - 0.5, o = (j * w + i) * 4;
          d[o] = d[o + 1] = d[o + 2] = 255; d[o + 3] = Math.round(Math.exp(-((u / half) ** 2) * 4) * b * st[i] * 255);
        }
      }
      x.putImageData(im, 0, 0);
    } else {
      // a soft round glow
      const n = 128, m = n / 2;
      c.width = c.height = n;
      const g = x.createRadialGradient(m, m, 0, m, m, m);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, n, n);
    }
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    // (the circle lies flat and is seen aslant: its thin lines blurred away without this)
    if (kind === 'sigil') t.anisotropy = G.Render.renderer.capabilities.getMaxAnisotropy();
    return (hmTexC[kind] = t);
  }
  // the moon's face: pale, or blood where the earth's shadow lies on it (a disc 2.57 moons across,
  // centred at uC in moon radii), with a copper rim and a glow along the shadow's edge as it crosses.
  // Its lowest part thins into a haze, so what is behind it on the field still shows.
  const MOON_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const MOON_FRAG = `uniform sampler2D uMap; uniform vec2 uC; uniform float uPulse, uAlpha; varying vec2 vUv;
    void main() {
      vec2 p = vUv * 2.0 - 1.0; float d = length(p);
      if (d > 1.0) discard;
      float nz = sqrt(1.0 - d * d), alb = texture2D(uMap, vUv).r, sd = length(p - uC), inU = smoothstep(2.72, 2.42, sd);
      vec3 pale = vec3(1.0, 0.95, 0.88) * alb * (0.45 + 0.6 * nz);
      vec3 blood = vec3(1.0, 0.12, 0.09) * alb * (0.4 + 0.8 * nz) * (1.6 + 1.1 * uPulse) + vec3(1.0, 0.3, 0.1) * smoothstep(0.78, 1.0, d) * (0.9 + 0.8 * uPulse);
      vec3 col = mix(pale, blood, inU) + vec3(1.0, 0.45, 0.3) * smoothstep(0.16, 0.0, abs(sd - 2.57)) * 0.6;
      gl_FragColor = vec4(col, uAlpha * smoothstep(1.0, 0.95, d) * (0.3 + 0.7 * smoothstep(-1.0, -0.35, p.y)));
    }`;
  const _ax = new THREE.Vector3(), _ay = new THREE.Vector3(), _az = new THREE.Vector3(), _am = new THREE.Matrix4();
  // a strip from a to b, w wide, turned about its length to face the camera
  function strip(m, ax, ay, az, bx, by, bz, w) {
    _ay.set(bx - ax, by - ay, bz - az);
    const L = _ay.length() || 1;
    _ay.multiplyScalar(1 / L);
    m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
    _az.copy(G.Render.camera.position).sub(m.position);
    _ax.crossVectors(_ay, _az).normalize();
    _az.crossVectors(_ax, _ay);
    m.quaternion.setFromRotationMatrix(_am.makeBasis(_ax, _ay, _az));
    m.scale.set(w, L, 1);
  }
  const hmQuad = () => geo('hmQuad', () => new THREE.PlaneGeometry(1, 1));
  // a patch w m across round (x, z) lying on the ground, hills and the altar's discs and all (the field
  // rises and falls by nearly a metre across the circle: laid flat at the middle's height, much of it
  // sank out of sight)
  function groundPatch(s, x, z, w, n) {
    const g = new THREE.PlaneGeometry(w, w, n, n).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, G.World.topAt(x + p.getX(i), z + p.getZ(i)) + 0.07);
    g.computeBoundingSphere();
    (s.geos || (s.geos = [])).push(g);
    return g;
  }
  // what is drawn on a patch: a picture turned by uRot and drawn uScale of the patch across (so the
  // patch itself never moves off the ground)
  const PATCH_FRAG = `uniform sampler2D uMap; uniform vec3 uColor; uniform float uOpacity, uRot, uScale; varying vec2 vUv;
    void main() {
      vec2 p = (vUv - 0.5) / max(uScale, 0.001), q = vec2(cos(uRot) * p.x - sin(uRot) * p.y, sin(uRot) * p.x + cos(uRot) * p.y) + 0.5;
      if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) discard;
      vec4 t = texture2D(uMap, q);
      gl_FragColor = vec4(uColor * t.rgb, t.a * uOpacity);
    }`;
  // drawn uPull m nearer the eye along its own sight line: the same pixels, but it wins the depth test
  // against what stands a hand above it (the altar's rim between two of its points, a bump between
  // vertices; the feet of those on it get as much of the glow)
  const PATCH_VERT = `uniform float uPull; varying vec2 vUv;
    void main() {
      vUv = uv;
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      mv.xyz *= 1.0 - uPull / max(length(mv.xyz), 1.0);
      gl_Position = projectionMatrix * mv;
    }`;
  const patchMat = (s, tex, k) => ownMat(s, new THREE.ShaderMaterial({ uniforms: { uMap: { value: hmTex(tex) }, uColor: { value: U.hdr(HC, k) }, uOpacity: { value: 0 }, uRot: { value: 0 }, uScale: { value: 1 }, uPull: { value: 0.25 } },
    vertexShader: PATCH_VERT, fragmentShader: PATCH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2 }));
  // how much wider than the circle (and the pool of light) the patch is: room for it to swell as it goes
  const SIG_ROOM = 1.15, POOL = 5.5, POOL_ROOM = 1.25;
  const hmGlow = (s, tex, k) => ownMat(s, new THREE.MeshBasicMaterial({ map: hmTex(tex), color: U.hdr(HC, k), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
  SUM.moon = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), q = hmQuad(), M = HM.moon;
      // the moon facing the camera: the glow and rays behind its face, two rings of runes round it,
      // tilted (their far halves go behind it)
      const mg = (s.mg = new THREE.Group());
      s.corM = hmGlow(s, 'corona', 1.7);
      s.cor = new THREE.Mesh(q, s.corM); s.cor.position.z = -0.6; s.cor.renderOrder = 3; mg.add(s.cor);
      s.faceM = ownMat(s, new THREE.ShaderMaterial({ uniforms: { uMap: { value: hmTex('surface') }, uC: { value: new THREE.Vector2(-4.3, 0.7) }, uPulse: { value: 0 }, uAlpha: { value: 0 } },
        vertexShader: MOON_VERT, fragmentShader: MOON_FRAG, transparent: true }));
      s.face = new THREE.Mesh(q, s.faceM); s.face.scale.setScalar(MOON.r * 2); s.face.renderOrder = 4; mg.add(s.face);
      s.runeM = hmGlow(s, 'runes', 2.2);
      s.rings = [[1.18, 0.32, 1.57, 0.5], [1.26, -0.55, 1.88, -0.34]].map(([tx, ty, r, w]) => {
        const tg = new THREE.Group(); tg.rotation.set(tx, ty, 0); mg.add(tg);
        const m = new THREE.Mesh(q, s.runeM); m.scale.setScalar(MOON.r * r * 2); m.renderOrder = 5; m.userData.w = w; tg.add(m);
        return m;
      });
      g.add(mg);
      // its light falling on the middle of the spot, the pool of it there, and the circle round it
      s.shaftM = hmGlow(s, 'shaft', 1.5);
      s.shaft = new THREE.Mesh(q, s.shaftM); s.shaft.renderOrder = 3; g.add(s.shaft);
      s.poolM = patchMat(s, 'glow', 1.4);
      s.pool = new THREE.Mesh(groundPatch(s, s.x, s.z, POOL * POOL_ROOM, 10), s.poolM); s.pool.position.set(s.x, 0, s.z); s.pool.renderOrder = 1; g.add(s.pool);
      s.sigM = patchMat(s, 'sigil', 1.25);
      s.sigil = new THREE.Mesh(groundPatch(s, s.x, s.z, (M.bleedR / 0.985) * 2 * SIG_ROOM, 56), s.sigM); s.sigil.position.set(s.x, 0, s.z); s.sigil.renderOrder = 1; g.add(s.sigil);
      s.spin = U.rand(0, TAU); s.beat = 0; s.beats = 0; s.mistT = 0; s.jet = 0; s.set = false; s.burst = false;
      scene().add(g);
      // the blood it throws up at the sky
      const x = s.x, z = s.z, y = (s.gy = hy(x, z));
      G.FX.burst(x, y + 1.6, z, { count: 36, color: HC, intensity: 2.8, spread: 'up', speed: [8, 18], life: [0.3, 0.6], size: [0.5, 0.04], drag: 1.2, grav: 6, jitter: 0.3 });
      G.FX.burst(x, y + 1, z, { count: 18, color: HD, intensity: 2.2, speed: [3, 7], life: [0.4, 0.7], size: [0.45, 0.04], grav: 12, up: 3 });
      G.FX.ring(x, y + 0.2, z, 0.6, M.bleedR, 0.7, HC, 2.6);
      G.FX.ring(x, y + 0.5, z, 0.3, M.r, 0.45, 0xffb0b8, 2.4);
      G.Render.flash(x, y + 2, z, HC, 90, 0.5, 18);
      if (near(x, z) > 0.2) G.Audio.play('bloodMoon');
      if (mine(s.owner)) G.Render.shake(0.3);
    },
    update(s, dt, tt, o) {
      const M = HM.moon, t = s.t, left = s.dur - t, x = s.x, z = s.z, gy = s.gy, by = near(x, z);
      o.hmMoonT = left;
      // the moon over the spot
      const mx = x, my = gy + MOON.y + Math.sin(tt * 1.4) * 0.25, mz = z + MOON.z;
      // its first 0.24 s: the blood thrown up, a jet from the caster's hand to where the moon comes
      if (t < 0.24) {
        const to = Math.min(1, t / 0.2), hx = o.x, hyy = o.y + 1.7, hz = o.z;
        let k = s.jet;
        for (; k <= to; k += 0.04) {
          const px = U.lerp(hx, mx, k), py = U.lerp(hyy, my, k), pz = U.lerp(hz, mz, k);
          G.FX.trail(px, py, pz, HC, 0.8, 0.35, 2.6);
          G.FX.trail(px, py, pz, 0xffc0c8, 0.32, 0.2, 3);
          if (Math.random() < 0.4) G.FX.P.emit(px, py, pz, U.rand(-1, 1), U.rand(-1, 0.5), U.rand(-1, 1), 0.6, 0.26, 0.03, 2.4, 0.25, 0.3, 1, 0.4, 9);
        }
        s.jet = k;
      }
      // the moon: out of the blood from 0.12 s, the shadow over it from 0.25 to 0.8 s; in its last 0.7 s
      // the shadow leaves it, and in the last 0.3 it goes
      const grown = U.easeOutBack(U.clamp((t - 0.12) / 0.45, 0, 1)), fade = U.clamp(left / 0.3, 0, 1);
      const cover = ease(U.clamp((t - 0.25) / 0.55, 0, 1)), uncover = ease(U.clamp((0.7 - left) / 0.55, 0, 1)), lit = cover * (1 - uncover);
      s.beat = Math.max(0, s.beat - dt * 2.6);
      // its heartbeat, as it draws (first at 0.3 s, then every 0.5 s: the host draws on the same beat)
      const nb = t >= M.first ? Math.floor((t - M.first) / M.every) + 1 : 0;
      if (nb > s.beats && left > 0.1) {
        s.beats = nb; s.beat = 1;
        G.FX.ring(x, gy + 0.2, z, 0.8, M.r, 0.5, HC, 2.4);
        if (by > 0.25) G.Audio.play('moonBeat', { k: by });
      }
      const pulse = s.beat;
      s.spin += dt;
      s.mg.position.set(mx, my, mz);
      s.mg.quaternion.copy(G.Render.camera.quaternion);
      s.mg.scale.setScalar(Math.max(0.01, grown * (1 + 0.06 * pulse) * (0.8 + 0.2 * fade)));
      s.faceM.uniforms.uC.value.set(uncover > 0 ? 4.3 * uncover : -4.3 * (1 - cover), uncover > 0 ? -0.7 * uncover : 0.7 * (1 - cover));
      s.faceM.uniforms.uPulse.value = pulse * lit;
      s.faceM.uniforms.uAlpha.value = U.clamp((t - 0.12) / 0.15, 0, 1) * fade;
      s.cor.scale.setScalar(MOON.r * 4.4 * (1 + 0.14 * pulse));
      s.cor.rotation.z = s.spin * 0.25;
      s.corM.opacity = (0.2 + 0.5 * lit + 0.25 * pulse * lit) * fade * Math.min(1, t / 0.3);
      for (const r of s.rings) r.rotation.z = s.spin * r.userData.w;
      s.runeM.opacity = (0.12 + 0.6 * lit + 0.25 * pulse * lit) * fade;
      // drops falling from its lower edge
      if (lit > 0.5 && Math.random() < 0.5) G.FX.P.emit(mx + U.rand(-1.2, 1.2), my - MOON.r * 0.85, mz + U.rand(-0.3, 0.3), 0, -U.rand(1, 2.5), 0, 1.3, 0.3, 0.05, 2.4, 0.25, 0.3, 1, 0.3, 5);
      // its light on the middle of the spot
      strip(s.shaft, x, gy + 0.1, z, mx, my - MOON.r * 0.6, mz, 4.2);
      s.shaftM.opacity = 0.3 * lit * (0.8 + 0.4 * pulse) * fade;
      const pu = s.poolM.uniforms;
      pu.uScale.value = (1 + 0.1 * pulse) / POOL_ROOM;
      pu.uOpacity.value = 0.5 * lit * (0.75 + 0.5 * pulse) * fade;
      // the circle: opens with the moon, turns, throbs, and goes as the moon pales
      const open = U.easeOutBack(Math.min(1, t / 0.5)), sf = U.clamp(left / 0.55, 0, 1), su = s.sigM.uniforms;
      su.uRot.value = s.spin * 0.12;
      su.uScale.value = Math.max(0.01, (open * (1 + 0.08 * (1 - sf))) / SIG_ROOM);
      su.uOpacity.value = (0.34 + 0.34 * pulse) * Math.min(1, t / 0.25) * sf;
      // enemies under it look as if bleeding, and a red mist rises from them toward the moon
      s.markT = (s.markT || 0) - dt;
      if (s.markT <= 0) { s.markT = 0.5; markBleed(x, z, M.bleedR, 1); }
      s.mistT -= dt;
      if (s.mistT <= 0 && lit > 0.3) {
        s.mistT = 0.18;
        let n = 0;
        const R2 = M.bleedR * M.bleedR;
        for (const e of G.Enemies.list) {
          if (!e.alive || U.dist2(e.x, e.z, x, z) > R2) continue;
          const ex = e.x + U.rand(-0.3, 0.3), ey = e.y + U.rand(0.6, 1.4), ez = e.z + U.rand(-0.3, 0.3);
          const vx = mx - ex, vy = my - ey, vz = mz - ez, L = Math.hypot(vx, vy, vz) || 1, v = U.rand(2.5, 4.5);
          G.FX.P.emit(ex, ey, ez, (vx / L) * v, (vy / L) * v, (vz / L) * v, U.rand(0.7, 1.1), 0.34, 0.04, 2.1, 0.26, 0.3, 0.7, 0.5, -0.6);
          if (++n >= 18) break;
        }
      }
      // the field reddens under it (by how near it is: its caster's screen most, others' less)
      G.Render.blood(MOON.red * by * (mine(s.owner) ? 1 : 0.7) * ease(U.clamp((t - 0.1) / 0.6, 0, 1)) * U.clamp((left - 0.1) / 0.6, 0, 1));
      // as it goes: the chord sinks, the blood it held rains down, and what is left of it bursts
      if (left < 0.75) {
        if (!s.set) { s.set = true; if (by > 0.25) G.Audio.play('moonSet'); }
        for (let i = 0; i < 3; i++) {
          const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * M.r * 1.2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
          G.FX.P.emit(px, gy + U.rand(7, 10), pz, 0, -U.rand(5, 9), 0, 1.1, 0.3, 0.06, 2.4, 0.25, 0.3, 1, 0, 14);
        }
        if (left < 0.28 && !s.burst) { s.burst = true; G.FX.burst(mx, my, mz, { count: 40, color: HC, intensity: 2.6, speed: [2, 7], life: [0.5, 1], size: [0.55, 0.05], grav: 6, drag: 1.5 }); }
      }
    },
    end(s) { const o = ownerOf(s.owner); if (o) o.hmMoonT = 0; if (s.geos) for (const gm of s.geos) gm.dispose(); s.geos = null; dropAll(s); },
  };
  V.hmMoon =(id, dur, x, z, key) => { CL.addSummon('moon', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, dur: U.clamp(+dur || 6, 1, 10) }); };
  // a draw: the blood of each one the moon drinks from (pts: [x, z, ...]) bursts out of it and arcs over
  // into the blood mage, bowed up and to one side, quickening as it goes
  V.hmDrain = (pts, key) => {
    const h = ownerOf(key);
    if (!h || !Array.isArray(pts)) return;
    const p = pts.slice(0, 16).map((v) => +v || 0);
    for (let i = 0; i + 1 < p.length; i += 2) bloodArc(h, p[i], p[i + 1], i / 2);
    if (p.length >= 2 && near(h.x, h.z) > 0.3) G.Audio.play('bloodSip', { k: near(h.x, h.z) });
  };
  function bloodArc(h, x, z, i) {
    const y = hy(x, z) + 1.1, side = (i % 2 ? 1 : -1) * U.rand(0.8, 2), lift = U.rand(1.8, 3), T = 0.3 + i * 0.035;
    G.FX.burst(x, y, z, { count: 12, color: HC, intensity: 2.6, speed: [2, 5.5], life: [0.25, 0.5], size: [0.4, 0.03], grav: 10, up: 2.5 });
    G.FX.burst(x, y, z, { count: 5, color: 0xffd0d4, intensity: 3, speed: [1, 3], life: [0.1, 0.22], size: [0.32, 0.02] });
    let q = 0, done = false;
    G.FX.emitter(T + 0.03, (e) => {
      const k = Math.min(1, e.t / T), to = k * k, hx = h.x, hz = h.z, hyy = h.y + 1.35;
      const dx = hx - x, dz = hz - z, d = Math.hypot(dx, dz) || 1;
      const mx = (x + hx) / 2 - (dz / d) * side, mz = (z + hz) / 2 + (dx / d) * side, my = Math.max(y, hyy) + lift;
      for (; q <= to; q += 0.04) {
        const a = 1 - q, bx = a * a * x + 2 * a * q * mx + q * q * hx, by = a * a * y + 2 * a * q * my + q * q * hyy, bz = a * a * z + 2 * a * q * mz + q * q * hz;
        G.FX.trail(bx, by, bz, HC, 0.62, 0.34, 2.3);
        G.FX.trail(bx, by, bz, 0xffb4bc, 0.24, 0.18, 3);
        if (Math.random() < 0.25) G.FX.P.emit(bx, by, bz, U.rand(-0.5, 0.5), 0, U.rand(-0.5, 0.5), 0.55, 0.22, 0.03, 2.3, 0.24, 0.3, 1, 0.4, 9);
      }
      if (k >= 1 && !done) {
        done = true;
        G.FX.burst(hx, hyy, hz, { count: 7, color: 0xff6070, intensity: 2.8, speed: [1.5, 3.5], life: [0.15, 0.3], size: [0.35, 0.03] });
        if (i === 0) G.FX.ring(hx, h.y + 0.25, hz, 0.3, 1.6, 0.3, HC, 2.6);
      }
    });
  }

  // ======================================================================
  // 19. astrologer: calls the constellations down (the archer, the lion, the swan) and the Big Dipper
  // ======================================================================
  CL.order.push('astral');
  const SC = 0xffe08a, SB = 0xa8b4ff, MW = 0xe6ebff, SG = 0xffc95a;
  // (2026-12-06, its third shape. It first set stars that shot by themselves (the engineer's turrets
  // again), then kept a moon circling it (a weapon that orbits): neither was its own. Now it calls the
  // constellations down, figures of stars and lines that do what their creatures do, and the stars
  // keep their course: one of the three is always rising, and the one called while it rises comes
  // down at its brightest.)
  // refund: the part of its cooldown a rising one gives back (refundUp more a level of '1등성의 광휘',
  //   whose levels also make the rising part brightUp × as hard again)
  // arrow: 사수자리, drawn like the shard mage's lance: len m, (w + wCh × charge) wide, dmg + dmgCh ×
  //   charge. Rising: ascK × as hard and ascW × as wide, and the farthest one it pierces bursts into
  //   `shards` star shards seeking whatever is within shardR (`shard` each)
  // lion: 사자자리 leaps to the spot (t s) and lands on whatever is within r (dmg, stun). Rising: it
  //   leaps on to the thickest crowd within `again` m and lands again (againK × as hard)
  // swan: 백조자리 carries the astrologer len m (t s, untouchable, hop m up); its wings strike whatever
  //   is within w of the way (dmg). Rising: a shield (shield, sdur s) and `darts` feathers seeking
  //   whatever is within dartR (`dart` each)
  // dipper: 북두칠성, the ultimate: seven stars fall one by one from the end of the handle (on the
  //   astrologer's side) to the bowl (on the spot), the first `first` s in and then one every `every`
  //   s, each on whatever is within handleR / bowlR; pourT s after the last the bowl pours (pour within
  //   pourR, and a stun)
  // twin: '쌍둥이자리' calls a rising one again t s later, k × as hard. zodiac: '황도 12궁', s
  // (2026-12-06, measured against the shard mage: a 40-monster wave cleared in 17.0 / 10.2 / 6.8 s
  // with no / a mid / a late pack of cards, the mage 17.6 / 11.7 / 6.9; the ultimate 4.3k on a tight
  // crowd of 12, 4.9k on a loose 20, the mage's 3.8k / 5.5k. At first the rising archer's arrow was
  // twice as wide as the mage's lance and the lion's two pounces cleared two crowds a time)
  const ST = (CL.ST = {
    refund: 0.5, refundUp: 0.1, brightUp: 0.25,
    arrow: { len: 24, w: 1.0, wCh: 0.9, dmg: 30, dmgCh: 65, knock: 7, ascK: 1.35, ascW: 1.3, shards: 6, shardR: 9, shard: 18 },
    lion: { range: 13, r: 4, t: 0.42, dmg: 42, stun: 0.9, again: 9, againR: 3, againK: 0.75 },
    swan: { len: 9, t: 0.42, hop: 1.4, w: 2.4, dmg: 35, shield: 40, sdur: 3, darts: 6, dartR: 10, dart: 18 },
    dipper: { R: 18, min: 5, first: 0.45, every: 0.28, handle: 50, handleR: 3, bowl: 65, bowlR: 2.8, pourT: 0.4, pour: 160, pourR: 4.8, stun: 1.2 },
    twin: { t: 0.6, k: 0.5 },
    zodiac: 7,
  });
  CL.TIMERS.push('stZodT');
  // which one is rising, kept by the machine that plays the hero (stAsc 0-2: the archer, the lion, the
  // swan); for a while after the Big Dipper with '황도 12궁', all three
  const rising = (h, i) => (h.stZodT || 0) > 0 || (h.stAsc || 0) === i - 1;
  // A cast carries little (ang within ±10, ch within 0-1): a rising archer or swan turns its ang by ASC
  // (the swan's ch is how far it flew, over 40 m); a rising lion sets ch
  const ASC = 6.5;
  const normA = (a) => Math.atan2(Math.sin(a || 0), Math.cos(a || 0));
  const bright = (h) => 1 + ST.brightUp * cv(h, 'stBright');
  // (the caster's machine and the host, the same) a rising one gives part of its cooldown back
  const refund = (h, i) => { h.cd['s' + i] *= 1 - Math.min(0.8, ST.refund + ST.refundUp * cv(h, 'stBright')); };
  const inArena = (x, z) => { const L = G.World.ARENA_R - 1.5, d = Math.hypot(x, z); return d > L ? { x: (x * L) / d, z: (z * L) / d } : { x, z }; };
  let stN = 0;

  // ---- the figures: stars joined by lines, drawn facing the camera ----
  // every star a soft round glow with a four-pointed glint, every line a soft-edged strip (each drawn
  // once on a canvas, and shared)
  const stTexC = {};
  function stTex(line) {
    const key = line ? 'l' : 's';
    if (stTexC[key]) return stTexC[key];
    const n = 64, c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = line ? 4 : n; c.height = n;
    const grad = (g, list) => { for (const [k, a] of list) g.addColorStop(k, `rgba(255,255,255,${a})`); return g; };
    if (line) { x.fillStyle = grad(x.createLinearGradient(0, 0, 0, n), [[0, 0], [0.34, 0.28], [0.5, 1], [0.66, 0.28], [1, 0]]); x.fillRect(0, 0, 4, n); }
    else {
      x.fillStyle = grad(x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2), [[0, 1], [0.14, 0.92], [0.38, 0.26], [1, 0]]);
      x.fillRect(0, 0, n, n);
      x.fillStyle = grad(x.createLinearGradient(0, 0, n, 0), [[0, 0], [0.5, 0.95], [1, 0]]); x.fillRect(0, n / 2 - 1, n, 2);
      x.fillStyle = grad(x.createLinearGradient(0, 0, 0, n), [[0, 0], [0.5, 0.95], [1, 0]]); x.fillRect(n / 2 - 1, 0, 2, n);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (stTexC[key] = t);
  }
  const stMat = (line, color, k) => new THREE.MeshBasicMaterial({ map: stTex(line), color: U.hdr(color, k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  const stPlane = () => geo('stPlane', () => new THREE.PlaneGeometry(1, 1));
  // a line from p to q in the figure's plane, w wide
  function stSeg(m, p, q, w) {
    const dx = q[0] - p[0], dy = q[1] - p[1];
    m.position.set((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0);
    m.rotation.z = Math.atan2(dy, dx);
    m.scale.set(Math.max(0.01, Math.hypot(dx, dy)), w, 1);
  }
  // a figure from F.pts ([x, y, size]: m, x to the right and y up, its feet at 0) and F.lines ([a, b]);
  // its two materials go to own(m)
  // (the stars at 1.7 and 0.62 m: brighter and bigger, the bloom ran them together into a haze)
  const STAR_K = 1.7, STAR_S = 0.62;
  // (w: how wide its lines are; k: how bright, for the big figures that leap about)
  function stFig(F, starC, lineC, own, w = 0.2, k = 1) {
    const g = new THREE.Group(), pl = stPlane(), pts = F.pts.map((p) => p.slice());
    const sm = own(stMat(false, starC, STAR_K * k)), lm = own(stMat(true, lineC, 1.5 * k));
    const stars = pts.map(([x, y, r]) => { const m = new THREE.Mesh(pl, sm); m.position.set(x, y, 0.02); m.scale.setScalar(STAR_S * (r || 1)); m.renderOrder = 9; g.add(m); return m; });
    const lines = F.lines.map(([a, b]) => { const m = new THREE.Mesh(pl, lm); m.renderOrder = 8; stSeg(m, pts[a], pts[b], w); g.add(m); return m; });
    return { g, sm, lm, stars, lines, pts, L: F.lines, w };
  }
  const stQ = new THREE.Quaternion(), stQ2 = new THREE.Quaternion(), ZAX = new THREE.Vector3(0, 0, 1);
  // the way a heading on the ground goes on the screen (the camera looks down at about 37°, so depth
  // shows at 0.6)
  const stScreen = (ang) => Math.atan2(-Math.sin(ang) * 0.6, Math.cos(ang));
  // a figure faces the camera, turned roll in its own plane
  const stFace = (g, roll) => { g.quaternion.copy(G.Render.camera.quaternion).multiply(stQ2.setFromAxisAngle(ZAX, roll || 0)); };
  // a figure facing the way it heads: mirrored when that is to the left on the screen, tilted toward
  // it (no more than lim), and `nod` more (nose up for more than 0); k: its size
  function stHead(g, ang, k, lim = 0.6, nod = 0) {
    const sa = stScreen(ang), dir = Math.cos(sa) >= 0 ? 1 : -1;
    stFace(g, U.clamp(normA(dir > 0 ? sa : sa - Math.PI), -lim, lim) + nod * dir);
    g.scale.set(k * dir, k, k);
  }
  // 사수자리, the archer (0 the head, 1 the shoulders, 2 the drawing hand, 3 the bow hand, 4 / 5 the
  // bow's tips, 6 the arrow's head, 7 the hips, 8-11 the legs, 12 / 13 the bow's curve)
  const ARCHER = {
    pts: [[0.05, 2.75, 1], [0, 2.25, 0.8], [0.1, 2.2, 0.9], [0.9, 2.2, 0.9], [0.62, 3.05, 0.75], [0.62, 1.35, 0.75], [1.6, 2.2, 1.3],
      [0, 1.3, 0.8], [0.45, 0.65, 0.7], [0.55, 0, 0.8], [-0.4, 0.6, 0.7], [-0.65, 0, 0.8], [0.84, 2.72, 0.45], [0.84, 1.68, 0.45]],
    lines: [[0, 1], [1, 2], [1, 3], [4, 12], [12, 3], [3, 13], [13, 5], [4, 2], [2, 5], [2, 6], [1, 7], [7, 8], [8, 9], [7, 10], [10, 11]],
  };
  // 사자자리, the lion as the sky draws it: Regulus at its heart, the sickle of its mane, Denebola at
  // its tail
  const LION = {
    pts: [[1.3, 0.75, 1.35], [1.35, 1.35, 1], [1.1, 1.85, 0.8], [1.45, 2.3, 0.9], [2.0, 2.4, 0.8], [2.35, 2.05, 0.8], [-0.6, 1.55, 1],
      [-1.8, 1.2, 1.15], [-0.55, 0.85, 0.8], [1.55, 0, 0.7], [-0.85, 0, 0.7], [-2.4, 1.75, 0.6]],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [1, 6], [6, 7], [7, 8], [8, 0], [6, 8], [0, 9], [8, 10], [7, 11]],
  };
  // 백조자리, the swan: the northern cross, flying up (0 the tail, 1 the breast, 2 / 3 the neck and the
  // head, 4-7 the wings)
  const SWAN = {
    pts: [[0, -1.7, 1.3], [0, 0, 1], [0, 1.15, 0.7], [0, 2.3, 1.05], [-1.15, 0.3, 0.8], [-2.3, -0.2, 0.85], [1.15, 0.3, 0.8], [2.3, -0.2, 0.85]],
    lines: [[0, 1], [1, 2], [2, 3], [1, 4], [4, 5], [1, 6], [6, 7]],
  };
  // 북두칠성 on the ground (u toward the spot, v across, m): the end of the handle first, the bowl's
  // four last (round the spot); DIP_LINES join them, the last closing the bowl
  const DIPPER = [[-8.2, 0.4], [-6.0, 1.3], [-3.9, 1.5], [-1.75, 1.2], [-1.45, -1.3], [1.6, -1.5], [1.8, 1.3]];
  const DIP_LINES = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]];
  function dipperPts(x, z, ang) {
    const c = Math.cos(ang), s = Math.sin(ang);
    return DIPPER.map(([u, v]) => { const p = inArena(x + c * u - s * v, z + s * u + c * v); return [p.x, p.z]; });
  }
  const bowlMid = (P) => [(P[3][0] + P[4][0] + P[5][0] + P[6][0]) / 4, (P[3][1] + P[4][1] + P[5][1] + P[6][1]) / 4];

  const arrowW = (s, ch, asc) => (ST.arrow.w + ST.arrow.wCh * ch) * s.lanceWidth * (asc ? ST.arrow.ascW : 1);
  const A0 = ST.arrow, L0 = ST.lion, S0 = ST.swan, D0 = ST.dipper;
  def({
    id: 'astral', tier: 2, name: '성좌술사', role: '별자리를 불러내 싸우는 천체 술사', emblem: 'dipper', css: '#9fa8ff', energy: SC, ultDur: 2.6,
    trait: { name: '별의 운행', desc: `세 별자리가 사수자리 → 사자자리 → 백조자리 차례로 떠오릅니다(그 스킬 칸이 금빛으로 빛남). 떠오른 별자리를 부르면 1등성으로 내려와 더 강해지고 대기시간의 ${Math.round(ST.refund * 100)}%를 돌려받으며, 다음 별자리가 떠오릅니다.` },
    basic: { name: '별빛 탄', icon: 'sparkle', desc: '적 하나를 꿰뚫고 살짝 따라가는 별빛', spread: 0.1, sfx: 'shardShot' },
    stats(s) { s.maxHp = 95; s.dmg = 12; s.fireRate = 3.3; s.projSpeed = 30; s.projLife = 0.75; s.projSize = 0.95; s.pierce += 1; s.homing += 0.2; },
    // (the skill slot glows gold while its constellation rises: ui.js, touch.js)
    hot: (h, i) => rising(h, i),
    // (the caster's machine) the rising one is called: it comes down bright, and the next one rises
    castArgs(h, i, a) {
      a.asc = rising(h, i);
      if (!a.asc || h.stZodT > 0) return;
      h.stAsc = i % 3;
      if (h === G.Player) riseFx(h);
    },
    skills: [
      { name: '사수자리', icon: 'sagittarius', kind: 'charge', cd: 6, chargeTime: 1,
        line: (ch, s, h) => ({ len: A0.len, w: arrowW(s, ch, h.drive === 'input' && rising(h, 1)) }),
        desc: `별의 궁수가 활시위를 당김: 모을수록 굵고 세지는 별빛 화살이 ${A0.len}m를 꿰뚫음(피해 ${A0.dmg}~${A0.dmg + A0.dmgCh}). 1등성: 피해 ${A0.ascK}배에 화살이 훨씬 굵어지고, 가장 멀리 꿰뚫은 적에게서 별 조각 ${A0.shards}개가 튀어 곁의 적을 쫓아감(각 피해 ${A0.shard})`,
        up: '사수자리 피해 <b>+45%</b>, 화살 굵기 <b>+20%</b>',
        use(h, a) {
          // (the caster says whether it comes down bright: ang turned by ASC)
          if (h.drive === 'input') a.ang = normA(a.ang) + (a.asc ? ASC : 0);
          const asc = (a.ang || 0) > 3.3, ang = asc ? a.ang - ASC : a.ang || 0;
          if (asc) refund(h, 1);
          shootArrow(h, a.x || 0, a.z || 0, ang, U.clamp(a.ch || 0, 0, 1), asc, 1, false);
        } },
      { name: '사자자리', icon: 'leo', kind: 'place', cd: 9, range: L0.range, ring: () => L0.r,
        desc: `별의 사자가 정한 자리로 뛰어올라 덮침: ${L0.r}m 안의 적에게 피해 ${L0.dmg}, ${L0.stun}초 기절. 1등성: 사자가 곁에서 가장 붐비는 무리로 한 번 더 뛰어 덮침(피해 ${Math.round(L0.againK * 100)}%)`,
        up: '사자자리 대기시간 <b>-15%</b>, 기절 <b>+0.5초</b>',
        use(h, a) {
          if (h.drive === 'input') a.ch = a.asc ? 1 : 0;
          const asc = (a.ch || 0) > 0.5, p = inArena(a.x || 0, a.z || 0);
          if (asc) refund(h, 2);
          if (shows(h)) vb(h, 'stLion', R1(h.x), R1(h.z), R1(p.x), R1(p.z), asc ? 1 : 0, h.key);
          if (h.auth) G.Enemies.later(L0.t, () => lionLand(h, p.x, p.z, asc ? 1 : 0));
        } },
      { name: '백조자리', icon: 'cygnus', kind: 'aim', cd: 8, range: S0.len, line: (ch, s) => ({ len: S0.len, w: S0.w * s.meteorRadius }),
        desc: `별의 백조를 타고 조준한 쪽으로 ${S0.len}m 날아감(그동안 무적, 바위나 기둥도 넘음): 날개 아래 지나는 적에게 피해 ${S0.dmg}. 1등성: 내려서며 ${S0.sdur}초 동안 피해를 ${S0.shield}만큼 막는 보호막을 두르고, 깃털 ${S0.darts}개가 곁의 적을 쫓아감(각 피해 ${S0.dart})`,
        up: '백조자리 피해 <b>+40%</b>, 날개 폭 <b>+15%</b>',
        use(h, a) {
          if (h.drive === 'input') {
            // the caster takes off at once, over whatever stands in the way (a rock, a pillar) to open
            // ground beyond; the cast carries where it lands, the way and how far
            const x0 = h.x, z0 = h.z, q = inArena(x0 + Math.cos(normA(a.ang)) * S0.len, z0 + Math.sin(normA(a.ang)) * S0.len), p = freeSpot(q.x, q.z, 0.55);
            const x1 = p.x, z1 = p.z, d = U.dist(x0, z0, x1, z1), ang = d > 0.1 ? Math.atan2(z1 - z0, x1 - x0) : normA(a.ang);
            a.x = x1; a.z = z1; a.ch = Math.min(1, d / 40); a.ang = ang + (a.asc ? ASC : 0);
            h.facing = ang;
            if (d > 0.3) h.leap = { x0, z0, x1, z1, t: 0, dur: S0.t, h: S0.hop };
            h.invuln = Math.max(h.invuln, S0.t + 0.15);
          }
          const asc = (a.ang || 0) > 3.3, ang = asc ? a.ang - ASC : a.ang || 0, d = U.clamp(a.ch || 0, 0, 1) * 40;
          if (asc) refund(h, 3);
          swanFly(h, (a.x || 0) - Math.cos(ang) * d, (a.z || 0) - Math.sin(ang) * d, a.x || 0, a.z || 0, asc, 1, false);
        } },
    ],
    ult: { name: '북두칠성', icon: 'dipper', desc: `정한 자리에 북두칠성을 내림: 손잡이 끝(내 쪽)부터 국자까지 일곱 별이 차례로 떨어져 곁의 적에게 피해 ${D0.handle}(국자의 네 별은 ${D0.bowl}), 마지막에 국자가 쏟아지며 ${D0.pourR}m 안의 적에게 피해 ${D0.pour}, ${D0.stun}초 기절` },
    ultStart(h) {
      const D = ST.dipper, s = h.stats, p = ultSpot(h, D.R, D.min), x = R1(p.x), z = R1(p.z);
      const ang = R2(U.dist(h.x, h.z, x, z) > 0.5 ? Math.atan2(z - h.z, x - h.x) : normA(h.facing));
      G.Net.vis('ultFx', 'astral', R1(h.x), R1(h.z), h.key);
      G.Net.vis('stDipper', x, z, ang, h.key);
      const P = dipperPts(x, z, ang), [cx, cz] = bowlMid(P);
      P.forEach(([px, pz], i) => G.Enemies.later(D.first + i * D.every, () => {
        const bowl = i >= 3, dmg = (bowl ? D.bowl : D.handle) * s.dmgMult;
        C.forEachTarget(px, pz, bowl ? D.bowlR : D.handleR, (t) => { const [kx, kz] = outward(t, px, pz); C.damage(t, dmg, { kx, kz, knock: 5, source: 'ult', by: h }); });
      }));
      G.Enemies.later(D.first + 6 * D.every + D.pourT, () => {
        C.forEachTarget(cx, cz, D.pourR, (t) => { const [kx, kz] = outward(t, cx, cz); C.damage(t, D.pour * s.dmgMult, { kx, kz, knock: 12, source: 'ult', by: h }); stun(t, D.stun); });
      });
    },
    // (every machine) '황도 12궁': all three rise for a while once the Big Dipper is called
    timers(h) {
      const u = h.ultT > 0;
      if (u && !h.stUlt && cv(h, 'stZodiac')) h.stZodT = ST.zodiac;
      h.stUlt = u;
    },
    reset(h) { h.stAsc = 0; h.stZodT = 0; h.stUlt = false; h.stArK = 0; },
    model(h, add, M) {
      const gold = shine(h, SC, 2.8), night = skin(h, 0x2c2a5e, { roughness: 0.7 });
      // a tall pointed hat of night blue with a gold band and a crescent on its tip
      const hat = add(new THREE.ConeGeometry(0.33, 0.8, 14), night, 0, 2.18, 0.03);
      hat.rotation.x = -0.12;
      add(new THREE.TorusGeometry(0.31, 0.03, 6, 20), M.gold, 0, 1.86, 0.02).rotation.x = Math.PI / 2;
      add(new THREE.TorusGeometry(0.075, 0.025, 6, 14, Math.PI * 1.3), gold, 0, 2.62, 0.08).rotation.z = -0.9;
      // an astrolabe's two rings turning round it, a bright bead riding each
      h.parts.rings = [0.72, 0.82].map((r) => {
        const m = part(h, h.body, new THREE.TorusGeometry(r, 0.016, 6, 44), M.gold, 0, 1.25, 0);
        part(h, m, new THREE.SphereGeometry(0.05, 8, 6), gold, r, 0, 0);
        return m;
      });
    },
    anim(h, dt, t) {
      const r = h.parts.rings;
      if (r) {
        // (while it calls the Big Dipper down the astrolabe whirls)
        h.stCallT = Math.max(0, (h.stCallT || 0) - dt);
        const sp = h.ultT > 0 || h.stCallT > 0 ? 5 : 1;
        h.stRingA = (h.stRingA || 0) + dt * sp;
        const a = h.stRingA;
        r[0].rotation.set(Math.PI / 2 + Math.sin(a * 0.8) * 0.45, Math.sin(a * 0.5) * 0.3, a * 1.1);
        r[1].rotation.set(Math.PI / 2 + Math.cos(a * 0.7) * 0.55, Math.cos(a * 0.4) * 0.35, -a * 0.8);
      }
      archerAnim(h, dt);
    },
    // (while the Big Dipper falls) motes of gold and of night drifting up round it
    look(h) { if (Math.random() < 0.6) G.FX.trail(h.x + U.rand(-1.2, 1.2), h.y + U.rand(0.4, 2.8), h.z + U.rand(-1.2, 1.2), Math.random() < 0.5 ? SC : SB, 0.4, 0.5, 2.6); },
  });
  cards('astral', [
    UPD('stBright', '1등성의 광휘', 'brightstar', 'common', 2, (l) => `1등성으로 부른 별자리의 힘 <b>+${Math.round(ST.brightUp * 100 * l)}%</b>, 돌려받는 대기시간 <b>+${Math.round(ST.refundUp * 100 * l)}%p</b>`, addStat('stBright', 1)),
    UPD('stGemini', '쌍둥이자리', 'gemini', 'epic', 1, () => `1등성으로 부른 별자리를 <b>${ST.twin.t}초</b> 뒤 쌍둥이 별자리가 한 번 더 불러냄(피해 <b>${Math.round(ST.twin.k * 100)}%</b>)`, addStat('stGemini', 1)),
    UPD('stZodiac', '황도 12궁', 'zodiac', 'legendary', 1, () => `북두칠성을 부르면 <b>${ST.zodiac}초</b> 동안 세 별자리가 모두 떠올라, 무엇을 불러도 1등성`, addStat('stZodiac', 1)),
  ]);

  // ---- what the skills do (the caster's machine shows them at once, the host deals them) ----
  // (the player's own machine) the next one rises: a chime, and motes of gold over the hat
  function riseFx(h) {
    G.Audio.play('starRise', { pitch: Math.pow(2, [0, 4, 7][h.stAsc || 0] / 12) });
    G.FX.burst(h.x, h.y + 2.8, h.z, { count: 10, color: SC, intensity: 2.6, speed: [1, 3], life: [0.3, 0.6], size: [0.35, 0.03], up: 2, drag: 2 });
  }
  // the arrow from (x, z) toward ang; k: how hard (the twin's echo is weaker)
  function shootArrow(h, x, z, ang, ch, asc, k, twin) {
    const s = h.stats, A = ST.arrow, w = arrowW(s, ch, asc), fl = (asc ? 1 : 0) | (ch > 0.95 ? 2 : 0) | (twin ? 4 : 0);
    if (twin) G.Net.vis('stArrow', R1(x), R1(z), R2(ang), R2(w), fl, h.key);
    else if (shows(h)) vb(h, 'stArrow', R1(x), R1(z), R2(ang), R2(w), fl, h.key);
    if (!h.auth) return;
    const dx = Math.cos(ang), dz = Math.sin(ang);
    const dmg = (A.dmg + A.dmgCh * ch) * (asc ? A.ascK * bright(h) : 1) * k * s.lanceMult * s.dmgMult;
    let far = null, fp = -1;
    C.line(x, z, ang, A.len, w, (t, p) => {
      C.damage(t, dmg, { kx: dx, kz: dz, knock: A.knock + 6 * ch, source: 'skill', cls: asc ? 'star' : undefined, by: h });
      if (p > fp) { fp = p; far = t; }
    });
    if (!asc) return;
    if (h === G.Player && !twin && ch > 0.95) G.Game.hitstop(0.05);
    if (far) seek(h, far.x, far.z, A.shardR, A.shards, A.shard * bright(h) * k * s.lanceMult * s.dmgMult, 0, far);
    if (!twin && cv(h, 'stGemini')) G.Enemies.later(ST.twin.t, () => { if (h.alive) shootArrow(h, x, z, ang, ch, true, ST.twin.k, true); });
  }
  // (host) star shards (kind 0) or feathers (1) from (x, z), each to one of what is within R, nearest
  // first (round again when there are fewer than n; the one they burst from last): `dmg` each as they
  // land
  const SEEK_T = 0.26;
  function seek(h, x, z, R, n, dmg, kind, from) {
    const list = [];
    C.forEachTarget(x, z, R, (t) => { if (t !== from) list.push(t); });
    list.sort((p, q) => U.dist2(x, z, p.x, p.z) - U.dist2(x, z, q.x, q.z));
    if (from && from.alive) list.push(from);
    if (!list.length) return;
    const to = [], pts = [];
    for (let i = 0; i < n; i++) { const t = list[i % list.length]; to.push(t); pts.push(R1(t.x), R1(t.z)); }
    G.Net.vis('stSeek', R1(x), R1(z), pts, kind, h.key);
    G.Enemies.later(SEEK_T, () => { for (const t of to) C.damage(t, dmg, { source: 'skill', cls: 'star', by: h }); });
  }
  // (host) the lion comes down at (x, z). mode: 0 called, 1 called while rising (it leaps on to the next
  // crowd, and with '쌍둥이자리' its twin follows), 2 that second leap, 3 the twin
  function lionLand(h, x, z, mode) {
    const s = h.stats, L = ST.lion, k = mode === 2 ? L.againK * bright(h) : mode === 3 ? ST.twin.k : 1, st = (L.stun + extra(s)) * (mode === 3 ? 0.6 : 1);
    C.forEachTarget(x, z, L.r, (t) => {
      const [kx, kz] = outward(t, x, z);
      C.damage(t, L.dmg * k * s.dmgMult, { kx, kz, knock: 9, source: 'skill', by: h });
      stun(t, st);
    });
    if (mode !== 1) return;
    const q = nextCrowd(x, z);
    if (q) {
      const p = inArena(q.x, q.z);
      G.Net.vis('stLion', R1(x), R1(z), R1(p.x), R1(p.z), 2, h.key);
      G.Enemies.later(L.t, () => lionLand(h, p.x, p.z, 2));
    }
    if (cv(h, 'stGemini')) G.Enemies.later(ST.twin.t, () => {
      if (!h.alive) return;
      G.Net.vis('stLion', R1(h.x), R1(h.z), R1(x), R1(z), 4, h.key);
      G.Enemies.later(L.t, () => lionLand(h, x, z, 3));
    });
  }
  // the thickest crowd within `again` m of where the lion landed (somewhere else, if there is one)
  function nextCrowd(x, z) {
    const L = ST.lion, list = [], r2 = L.againR * L.againR;
    C.forEachTarget(x, z, L.again, (q) => list.push(q));
    let best = null, bn = -1;
    for (const q of list) {
      let n = U.dist2(q.x, q.z, x, z) > 6.25 ? 100 : 0;
      for (const e of list) if (U.dist2(e.x, e.z, q.x, q.z) < r2) n++;
      if (n > bn) { bn = n; best = q; }
    }
    return best;
  }
  // the swan flies from (x0, z0) to (x1, z1), carrying the astrologer (or as the twin, on its own); the
  // host strikes what is under its wings as it passes, a third of the way at a time
  function swanFly(h, x0, z0, x1, z1, asc, k, twin) {
    const s = h.stats, S = ST.swan, fl = (asc ? 1 : 0) | (twin ? 4 : 0);
    if (twin) G.Net.vis('stSwan', R1(x0), R1(z0), R1(x1), R1(z1), fl, h.key);
    else if (shows(h)) vb(h, 'stSwan', R1(x0), R1(z0), R1(x1), R1(z1), fl, h.key);
    if (!h.auth) return;
    const d = U.dist(x0, z0, x1, z1), ang = d > 0.1 ? Math.atan2(z1 - z0, x1 - x0) : h.facing, w = S.w * s.meteorRadius;
    const px = -Math.sin(ang), pz = Math.cos(ang), dmg = S.dmg * k * s.meteorMult * s.dmgMult, hit = new Set();
    for (let j = 1; j <= 3; j++) G.Enemies.later((S.t * j) / 3, () => {
      C.line(x0, z0, ang, Math.max(1.2, (d * j) / 3), w, (t) => {
        const o = t.boss || t;
        if (hit.has(o)) return;
        hit.add(o);
        const sd = (t.x - x0) * px + (t.z - z0) * pz >= 0 ? 1 : -1;
        C.damage(t, dmg, { kx: px * sd, kz: pz * sd, knock: 7, source: 'skill', by: h });
      });
    });
    if (!asc) return;
    G.Enemies.later(S.t, () => {
      if (!twin && h.alive) { h.shieldHp = Math.max(h.shieldHp || 0, S.shield * bright(h)); h.shieldT = Math.max(h.shieldT || 0, S.sdur); }
      seek(h, x1, z1, S.dartR, S.darts, S.dart * bright(h) * k * s.meteorMult * s.dmgMult, 1, null);
    });
    if (!twin && cv(h, 'stGemini')) G.Enemies.later(ST.twin.t, () => { if (h.alive) swanFly(h, x0, z0, x1, z1, true, ST.twin.k, true); });
  }

  // ---- the archer: drawn while 사수자리 charges (every machine knows who is charging what) ----
  // It stands behind the astrologer facing the aim, its string drawn back with the charge (gold when it
  // will come down bright: the caster's own machine knows); it flares as the arrow flies, and fades.
  // (A child of the hero's group, which turns with the hero: turned back to face the camera.)
  function archerAnim(h, dt) {
    const on = h.charging && h.chgSlot === 1 && h.alive;
    h.stArK = U.clamp((h.stArK || 0) + (on ? dt * 5 : -dt * 2.4), 0, 1);
    let A = h.parts.archer;
    if (!A) {
      if (!on) return;
      A = h.parts.archer = stFig(ARCHER, MW, SB, (m) => { h.geos.push(m); return m; });
      A.dir = 1; A.flash = 0; A.ch = 0; A.gold = false;
      h.group.add(A.g);
    }
    A.flash = Math.max(0, A.flash - dt * 2.8);
    const vis = h.stArK > 0.01 || A.flash > 0.01;
    A.g.visible = vis;
    if (!vis) return;
    if (on) { A.ch = h.lanceCharge; A.gold = h.drive === 'input' && rising(h, 1); }
    else if (A.flash > 0) A.ch = Math.max(0, A.ch - dt * 12); // the string snaps back
    A.sm.color.setHex(A.gold ? SC : MW).multiplyScalar(STAR_K);
    A.lm.color.setHex(A.gold ? SG : SB).multiplyScalar(1.5);
    const k = Math.max(h.stArK, A.flash);
    A.sm.opacity = Math.min(1, k * (0.55 + 0.45 * A.ch) + A.flash * 0.5);
    A.lm.opacity = Math.min(1, k * (0.4 + 0.4 * A.ch) + A.flash * 0.3);
    const P = A.pts, hx = 0.1 - 0.6 * A.ch;
    P[2][0] = hx; P[6][0] = hx + 1.5;
    A.stars[2].position.x = hx; A.stars[6].position.x = hx + 1.5;
    A.stars[6].scale.setScalar(STAR_S * (1.1 + 1.6 * A.ch + A.flash));
    for (const j of [1, 7, 8, 9]) stSeg(A.lines[j], P[A.L[j][0]], P[A.L[j][1]], A.w);
    const f = h.facing, sa = stScreen(f);
    if (Math.abs(Math.cos(sa)) > 0.2) A.dir = Math.cos(sa) >= 0 ? 1 : -1;
    const roll = U.clamp(normA(A.dir > 0 ? sa : sa - Math.PI), -0.6, 0.6);
    const inv = stQ.copy(h.group.quaternion).invert();
    A.g.quaternion.copy(inv).multiply(G.Render.camera.quaternion).multiply(stQ2.setFromAxisAngle(ZAX, roll));
    A.g.position.set(-Math.cos(f) * 0.9, 0.1, -Math.sin(f) * 0.9 - 0.4).applyQuaternion(inv);
    const sc = 1.2 + 0.12 * A.ch + 0.18 * A.flash;
    A.g.scale.set(sc * A.dir, sc, sc);
  }

  // ---- the lion: a figure leaping from where it was called to where it lands, then breaking up ----
  // fl: 1 rising, 2 its second leap, 4 the twin
  SUM.stLion = {
    make(s) {
      const gold = s.fl & 3, twin = s.fl & 4;
      // (1.45 × the sky's own size, its lines thick: smaller, it was lost among the monsters)
      s.f = stFig(LION, gold ? SC : twin ? 0xcfdcff : MW, gold ? SG : SB, (m) => ownMat(s, m), 0.34, 1.25);
      s.mesh = s.f.g;
      s.ang = Math.atan2(s.z1 - s.z0, s.x1 - s.x0); s.d = U.dist(s.x0, s.z0, s.x1, s.z1); s.k = twin ? 1.15 : 1.45; s.landed = false;
      scene().add(s.mesh);
      SUM.stLion.update(s, 0, 0);
    },
    update(s) {
      const L = ST.lion, k = Math.min(1, s.t / L.t), f = s.f;
      if (k >= 1 && !s.landed) { s.landed = true; lionFx(s); }
      const x = U.lerp(s.x0, s.x1, k), z = U.lerp(s.z0, s.z1, k), y = hy(x, z) + 0.2 + Math.sin(k * Math.PI) * Math.min(3.5, 1.2 + s.d * 0.22);
      // after it lands it holds a moment, then swells and fades
      const after = Math.max(0, s.t - L.t), fade = U.clamp(1 - (after - 0.18) / 0.32, 0, 1), rise = Math.min(1, s.t / 0.08);
      s.mesh.position.set(x, y, z);
      stHead(s.mesh, s.ang, s.k * (0.8 + 0.2 * k + after * 0.4), 0.5, k < 1 ? (0.5 - k) * 0.7 : 0);
      f.sm.opacity = rise * fade; f.lm.opacity = 0.85 * rise * fade;
      if (k < 1 && Math.random() < 0.8) G.FX.trail(x + U.rand(-1.2, 1.2), y + U.rand(0.4, 2), z + U.rand(-0.5, 0.5), s.fl & 3 ? SC : MW, 0.5, 0.35, 2.4);
    },
    end(s) { dropAll(s); },
  };
  function lionFx(s) {
    const x = s.x1, z = s.z1, y = hy(x, z), R = ST.lion.r, gold = s.fl & 3, twin = s.fl & 4, c = gold ? SC : MW;
    G.FX.ring(x, y + 0.25, z, 0.5, R, 0.35, c, 3);
    G.FX.ring(x, y + 0.8, z, 0.3, R * 0.7, 0.3, SB, 2.2);
    G.FX.burst(x, y + 0.5, z, { count: gold ? 36 : 26, color: c, intensity: 2.8, spread: 'ring', speed: [6, 12], life: [0.25, 0.5], size: [0.5, 0.04], drag: 3, up: 3 });
    G.FX.burst(x, y + 1.5, z, { count: 14, color: SB, intensity: 2.4, speed: [2, 5], life: [0.4, 0.7], size: [0.4, 0.03], drag: 2 });
    G.FX.smoke(x, y + 0.4, z, 5, 0x34345e, 2, 3);
    if (near(x, z) > 0.25) G.Audio.play('leoRoar', { pitch: twin ? 1.25 : 1 });
    if (mine(s.owner)) G.Render.shake(twin ? 0.12 : 0.28);
  }

  // ---- the swan: from (x0, z0) to (x1, z1) in ST.swan.t s, wings beating, then a drift of feathers ----
  // fl: 1 rising, 4 the twin (on its own)
  SUM.stSwan = {
    make(s) {
      const gold = s.fl & 1, twin = s.fl & 4;
      s.f = stFig(SWAN, gold ? SC : twin ? 0xcfdcff : 0xffffff, gold ? SG : SB, (m) => ownMat(s, m), 0.3, 1.2);
      s.mesh = s.f.g;
      const o = ownerOf(s.owner);
      s.ang = U.dist(s.x0, s.z0, s.x1, s.z1) > 0.1 ? Math.atan2(s.z1 - s.z0, s.x1 - s.x0) : o ? o.facing : 0;
      s.done = false;
      scene().add(s.mesh);
      SUM.stSwan.update(s, 0, performance.now() / 1000);
    },
    update(s, dt, tt) {
      const S = ST.swan, k = Math.min(1, s.t / S.t), f = s.f, P = f.pts;
      const x = U.lerp(s.x0, s.x1, k), z = U.lerp(s.z0, s.z1, k), y = hy(x, z) + 1.0 + Math.sin(k * Math.PI) * S.hop;
      if (k >= 1 && !s.done) { s.done = true; swanFx(s, x, y, z); }
      const after = Math.max(0, s.t - S.t), fade = U.clamp(1 - after / 0.3, 0, 1), rise = Math.min(1, s.t / 0.06);
      // the wings beat: their tips swing forward and back
      const b = Math.sin(tt * 15);
      P[4][1] = P[6][1] = 0.3 + 0.35 * b; P[5][1] = P[7][1] = -0.2 + 0.8 * b;
      P[5][0] = -2.3 + 0.25 * Math.abs(b); P[7][0] = -P[5][0];
      for (const j of [4, 5, 6, 7]) f.stars[j].position.set(P[j][0], P[j][1], 0.02);
      for (const j of [3, 4, 5, 6]) stSeg(f.lines[j], P[f.L[j][0]], P[f.L[j][1]], f.w);
      s.mesh.position.set(x, y, z);
      stFace(s.mesh, stScreen(s.ang) - Math.PI / 2);
      s.mesh.scale.setScalar((s.fl & 4 ? 1.05 : 1.3) * (1 + after));
      f.sm.opacity = rise * fade; f.lm.opacity = 0.85 * rise * fade;
      if (k < 1 && Math.random() < 0.9) G.FX.P.emit(x + U.rand(-1.6, 1.6), y + U.rand(-0.4, 0.6), z + U.rand(-0.8, 0.8), U.rand(-1, 1), -0.6, U.rand(-1, 1), U.rand(0.5, 0.8), 0.38, 0.05, 2.4, 2.4, 2.6, 1, 2, 1.5);
    },
    end(s) { dropAll(s); },
  };
  function swanFx(s, x, y, z) {
    const gold = s.fl & 1;
    G.FX.burst(x, y, z, { count: 22, color: 0xffffff, intensity: 2.4, speed: [2, 6], life: [0.45, 0.85], size: [0.42, 0.04], drag: 2.5, grav: 1.5 });
    G.FX.ring(x, hy(x, z) + 0.25, z, 0.4, 2.6, 0.3, gold ? SC : MW, 2.4);
    if (gold) G.FX.burst(x, y + 0.5, z, { count: 16, color: SC, intensity: 2.8, speed: [3, 7], life: [0.3, 0.5], size: [0.4, 0.03] });
  }

  // ---- 북두칠성 ----
  // Night falls over the field and a star chart opens on the ground under the figure; the Dipper shows
  // in the sky above it, then its stars fall one by one from the end of the handle, each a comet (where
  // it will strike marked on the ground), each staying lit where it struck and joined to the one before
  // by a line of light that carries starlight on toward the bowl. The bowl draws the light in, a column
  // of it pours down out of the sky, the night breaks, and the seven go back up.
  // (2026-12-12, "성좌술사 궁을 화려하게": only how it looks changed; the strikes and their times are the
  // same as before)
  // (the sky figure hangs 5 m up and a little beyond: higher, and the camera's top edge cut it off)
  const FALL = 0.32, SKY = [-0.8, 5, -1.2], CHART_R = 7.4, GATHER = 0.4, NIGHT = 0.78, DG = 0xffb84a;
  // what the chart, the column and the burst of rays are drawn from (each made once, on a canvas)
  function dipTex(kind) {
    const key = 'd' + kind;
    if (stTexC[key]) return stTexC[key];
    const c = document.createElement('canvas'), x = c.getContext('2d');
    if (kind === 'chart') {
      // an astrolabe's face: two rims ticked every 5° (long every 30°), twelve signs, a ring of beads,
      // a seven-pointed star for the seven, and the hub
      const n = 512, m = n / 2;
      c.width = c.height = n;
      x.translate(m, m);
      x.strokeStyle = '#fff'; x.fillStyle = '#fff';
      const ring = (r, w, a = 1) => { x.globalAlpha = a; x.lineWidth = w; x.beginPath(); x.arc(0, 0, r * m, 0, TAU); x.stroke(); };
      ring(0.975, 3); ring(0.92, 1.6, 0.8); ring(0.64, 2, 0.75); ring(0.3, 1.6, 0.7); ring(0.08, 2.4);
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * TAU, big = i % 6 === 0, r0 = big ? 0.86 : 0.925;
        x.globalAlpha = big ? 1 : 0.65; x.lineWidth = big ? 3 : 1.4;
        x.beginPath(); x.moveTo(Math.cos(a) * r0 * m, Math.sin(a) * r0 * m); x.lineTo(Math.cos(a) * 0.97 * m, Math.sin(a) * 0.97 * m); x.stroke();
      }
      // the twelve signs: four-pointed glints between the long ticks
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) / 12) * TAU, px = Math.cos(a) * 0.79 * m, py = Math.sin(a) * 0.79 * m, r = 0.045 * m;
        x.globalAlpha = 0.95;
        x.beginPath();
        for (let k = 0; k < 8; k++) { const b = (k / 8) * TAU, rr = k % 2 ? r * 0.28 : r; x.lineTo(px + Math.cos(b) * rr, py + Math.sin(b) * rr); }
        x.closePath(); x.fill();
      }
      // beads round the middle ring
      for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; x.globalAlpha = i % 3 ? 0.5 : 0.9; x.beginPath(); x.arc(Math.cos(a) * 0.7 * m, Math.sin(a) * 0.7 * m, (i % 3 ? 2.2 : 3.6), 0, TAU); x.fill(); }
      // the seven-pointed star, {7/3}
      x.globalAlpha = 0.7; x.lineWidth = 1.8; x.beginPath();
      for (let k = 0; k <= 7; k++) { const a = -Math.PI / 2 + ((k * 3) % 7) / 7 * TAU; x.lineTo(Math.cos(a) * 0.6 * m, Math.sin(a) * 0.6 * m); }
      x.stroke();
      for (let k = 0; k < 7; k++) { const a = -Math.PI / 2 + (k / 7) * TAU; x.globalAlpha = 1; x.beginPath(); x.arc(Math.cos(a) * 0.6 * m, Math.sin(a) * 0.6 * m, 5, 0, TAU); x.fill(); }
    } else if (kind === 'star') {
      // one of the seven: a white-hot core in a gold halo, four long rays and four short ones (the
      // figures' soft stars ran together with the lines under the bloom)
      const n = 128, m = n / 2;
      c.width = c.height = n;
      const halo = x.createRadialGradient(m, m, 0, m, m, m * 0.62);
      halo.addColorStop(0, 'rgba(255,214,120,0.95)'); halo.addColorStop(0.35, 'rgba(255,190,80,0.35)'); halo.addColorStop(1, 'rgba(255,170,60,0)');
      x.fillStyle = halo; x.fillRect(0, 0, n, n);
      x.translate(m, m);
      const ray = (a, L, w, alpha) => {
        const g = x.createLinearGradient(0, 0, Math.cos(a) * L, Math.sin(a) * L);
        g.addColorStop(0, `rgba(255,250,235,${alpha})`); g.addColorStop(1, 'rgba(255,230,170,0)');
        x.fillStyle = g;
        x.beginPath(); x.moveTo(Math.cos(a + Math.PI / 2) * w, Math.sin(a + Math.PI / 2) * w); x.lineTo(Math.cos(a) * L, Math.sin(a) * L); x.lineTo(Math.cos(a - Math.PI / 2) * w, Math.sin(a - Math.PI / 2) * w); x.closePath(); x.fill();
      };
      for (let k = 0; k < 4; k++) ray((k * Math.PI) / 2, m * 0.98, 4.2, 1);
      for (let k = 0; k < 4; k++) ray(Math.PI / 4 + (k * Math.PI) / 2, m * 0.5, 2.6, 0.8);
      const core = x.createRadialGradient(0, 0, 0, 0, 0, m * 0.2);
      core.addColorStop(0, 'rgba(255,255,255,1)'); core.addColorStop(0.5, 'rgba(255,250,230,0.85)'); core.addColorStop(1, 'rgba(255,240,200,0)');
      x.fillStyle = core; x.beginPath(); x.arc(0, 0, m * 0.2, 0, TAU); x.fill();
    } else if (kind === 'pool') {
      // a pool of night sky on the ground: deep blue fading out at its rim, sprinkled with small stars
      const n = 256, m = n / 2;
      c.width = c.height = n;
      const g = x.createRadialGradient(m, m, 0, m, m, m);
      g.addColorStop(0, 'rgba(8,12,38,0.8)'); g.addColorStop(0.62, 'rgba(10,14,44,0.62)'); g.addColorStop(1, 'rgba(10,14,44,0)');
      x.fillStyle = g; x.fillRect(0, 0, n, n);
      for (let i = 0; i < 90; i++) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * m * 0.9, big = Math.random() < 0.15;
        x.fillStyle = `rgba(${big ? '255,236,190' : '210,220,255'},${U.rand(0.4, big ? 1 : 0.8)})`;
        x.beginPath(); x.arc(m + Math.cos(a) * r, m + Math.sin(a) * r, big ? U.rand(1.2, 2) : U.rand(0.5, 1.1), 0, TAU); x.fill();
      }
    } else if (kind === 'rays') {
      // a burst of sixteen rays, long and short by turns, fading outward
      const n = 256, m = n / 2;
      c.width = c.height = n;
      const g = x.createRadialGradient(m, m, 0, m, m, m);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.7)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g;
      x.translate(m, m);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU, L = (i % 2 ? 0.62 : 1) * m, w = i % 2 ? 0.05 : 0.08;
        x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - w) * L * 0.3, Math.sin(a - w) * L * 0.3); x.lineTo(Math.cos(a) * L, Math.sin(a) * L); x.lineTo(Math.cos(a + w) * L * 0.3, Math.sin(a + w) * L * 0.3);
        x.closePath(); x.fill();
      }
    } else {
      // the column: bright at its foot, gone at its top, a few soft streaks down it
      c.width = 64; c.height = 128;
      const g = x.createLinearGradient(0, 128, 0, 0);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 64, 128);
      x.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 9; i++) { x.globalAlpha = U.rand(0.15, 0.4); x.fillRect(U.rand(0, 60), 0, U.rand(2, 6), 128); }
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return (stTexC[key] = t);
  }
  const flatGeo = () => geo('stFlat', () => new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const colGeo = () => geo('stCol', () => new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0));
  const texMat = (s, tex, color, k, side = THREE.FrontSide) => ownMat(s, new THREE.MeshBasicMaterial({ map: tex, color: U.hdr(color, k), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side, opacity: 0 }));
  // where a star shows in the sky before it falls
  const skyOf = (s, i) => [s.P[i][0] + SKY[0], s.Y[i] + SKY[1], s.P[i][1] + SKY[2]];
  SUM.stDipper = {
    make(s) {
      const D = ST.dipper, pl = stPlane(), flat = flatGeo();
      s.P = dipperPts(s.x, s.z, s.ang); s.Y = s.P.map(([x, z]) => hy(x, z)); s.C = bowlMid(s.P);
      s.M = [s.P.reduce((a, p) => a + p[0], 0) / 7, s.P.reduce((a, p) => a + p[1], 0) / 7];
      s.tp = D.first + 6 * D.every + D.pourT;
      const g = (s.mesh = new THREE.Group());
      // a pool of night on the ground under it all
      s.poolM = ownMat(s, new THREE.MeshBasicMaterial({ map: dipTex('pool'), transparent: true, depthWrite: false, opacity: 0 }));
      s.pool = new THREE.Mesh(flat, s.poolM); s.pool.position.set(s.M[0], hy(s.M[0], s.M[1]) + 0.04, s.M[1]); s.pool.scale.setScalar(CHART_R * 2.5); s.pool.renderOrder = 1; g.add(s.pool);
      // the seven on the ground and the lines between them
      s.sm = texMat(s, dipTex('star'), 0xffffff, 2.2, THREE.DoubleSide); s.sm.opacity = 1; s.lm = ownMat(s, stMat(true, DG, 2.2));
      s.stars = s.P.map(() => { const m = new THREE.Mesh(pl, s.sm); m.visible = false; m.renderOrder = 9; g.add(m); return m; });
      s.lines = DIP_LINES.map(() => { const m = new THREE.Mesh(flat, s.lm); m.visible = false; m.renderOrder = 8; g.add(m); return m; });
      // the seven in the sky, paler, and their lines
      s.ksm = texMat(s, dipTex('star'), 0xdfe6ff, 2, THREE.DoubleSide); s.klm = ownMat(s, stMat(true, SB, 2.4));
      s.sky = s.P.map((p, i) => { const m = new THREE.Mesh(pl, s.ksm); const [x, y, z] = skyOf(s, i); m.position.set(x, y, z); m.visible = false; m.renderOrder = 9; g.add(m); return m; });
      s.skyL = DIP_LINES.map(([a, b]) => {
        const m = new THREE.Mesh(flat, s.klm), [ax, ay, az] = skyOf(s, a), [bx, by, bz] = skyOf(s, b);
        m.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2); m.rotation.y = -Math.atan2(bz - az, bx - ax);
        m.userData.len = Math.hypot(bx - ax, bz - az); m.scale.set(0.01, 1, 0.5); m.visible = false; m.renderOrder = 8; g.add(m); return m;
      });
      // the star chart turning under it all
      s.cmat = texMat(s, dipTex('chart'), SG, 0.95);
      s.chart = new THREE.Mesh(flat, s.cmat); s.chart.position.set(s.M[0], hy(s.M[0], s.M[1]) + 0.07, s.M[1]); s.chart.renderOrder = 3; g.add(s.chart);
      // the column that pours into the bowl (gold, a white core) and the rays it strikes on the ground
      const [cx, cz] = s.C, cy = hy(cx, cz);
      s.colM = texMat(s, dipTex('col'), SC, 2.2, THREE.DoubleSide); s.coreM = texMat(s, dipTex('col'), 0xffffff, 2.6, THREE.DoubleSide);
      s.col = new THREE.Mesh(colGeo(), s.colM); s.core = new THREE.Mesh(colGeo(), s.coreM);
      for (const m of [s.col, s.core]) { m.position.set(cx, cy, cz); m.visible = false; m.renderOrder = 7; g.add(m); }
      s.rayM = texMat(s, dipTex('rays'), SC, 2.4);
      s.rays = new THREE.Mesh(flat, s.rayM); s.rays.position.set(cx, cy + 0.1, cz); s.rays.visible = false; s.rays.renderOrder = 4; g.add(s.rays);
      s.landed = 0; s.fell = 0; s.poured = false; s.gathered = false; s.spin = U.rand(0, TAU);
      s.fp = s.P.map((p, i) => skyOf(s, i));
      scene().add(g);
      // (the marks where they strike in a deeper gold than before, so the white-hot stars stand out)
      s.P.forEach(([x, z], i) => G.FX.telegraph({ shape: 'circle', x, z, r: i >= 3 ? D.bowlR : D.handleR, dur: D.first + i * D.every, color: DG, k: 0.6 }));
      G.FX.telegraph({ shape: 'circle', x: s.C[0], z: s.C[1], r: D.pourR, dur: s.tp, color: SG, k: 0.5 });
      // the sky figure lights up all at once, the chart opens
      for (let i = 0; i < 7; i++) { const [x, y, z] = skyOf(s, i); G.FX.burst(x, y, z, { count: 7, color: 0xfff3cf, intensity: 2.8, speed: [1.5, 4], life: [0.25, 0.5], size: [0.4, 0.03], drag: 3 }); }
      G.FX.ring(s.M[0], hy(s.M[0], s.M[1]) + 0.2, s.M[1], 1, CHART_R, 0.55, SC, 2.4);
    },
    update(s, dt, tt) {
      const D = ST.dipper, tp = s.tp, t = s.t, after = Math.max(0, t - tp);
      const fade = t > tp ? Math.max(0, 1 - after / 1.05) : 1, gather = U.clamp((t - (tp - GATHER)) / GATHER, 0, 1);
      // night over the field till the bowl pours (the caster's screen most, others' by how near)
      if (t < tp + 0.04) G.Render.night(NIGHT * (mine(s.owner) ? 1 : near(s.M[0], s.M[1])) * Math.min(1, t / 0.12));
      // the chart: opens, turns, spins up as the bowl gathers, flares out when it pours
      const open = U.easeOutBack(Math.min(1, t / 0.45));
      s.spin += dt * (0.35 + 3.2 * gather * gather);
      s.chart.rotation.y = s.spin;
      s.chart.scale.setScalar(Math.max(0.01, CHART_R * 2 * open * (1 + 0.4 * U.easeOutCubic(Math.min(1, after / 0.6)))));
      s.cmat.opacity = (0.5 + 0.5 * gather) * (t > tp ? Math.max(0, 1 - after / 0.6) : 1) * (0.92 + 0.08 * Math.sin(tt * 9));
      // the pool of night under it, its small stars glinting
      s.poolM.opacity = Math.min(1, t / 0.3) * (t > tp ? Math.max(0, 1 - after / 0.7) : 1);
      s.pool.rotation.y = -s.spin * 0.3;
      if (t < tp && Math.random() < 0.9) {
        const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * CHART_R * 1.1, px = s.M[0] + Math.cos(a) * r, pz = s.M[1] + Math.sin(a) * r, w = Math.random() < 0.5;
        G.FX.P.emit(px, hy(px, pz) + 0.2, pz, 0, 0.3, 0, U.rand(0.35, 0.6), U.rand(0.35, 0.6), 0.02, w ? 2.6 : 1.6, w ? 2.5 : 1.9, w ? 2.2 : 3, 1, 0, 0);
      }
      // the sky figure: lit at once, each star leaving it as it falls, its lines going with it
      const skyIn = Math.min(1, t / 0.14);
      for (let i = 0; i < 7; i++) {
        const tf = D.first + i * D.every - FALL, m = s.sky[i];
        m.visible = t < tf;
        if (m.visible) { stFace(m, tt * 0.9 + i); m.scale.setScalar((0.15 + 0.85 * U.easeOutBack(Math.min(1, t / (0.1 + i * 0.012)))) * (2 + 0.3 * Math.sin(tt * 11 + i * 1.7) + 1.1 * Math.max(0, 1 - (tf - t) / 0.12))); }
      }
      DIP_LINES.forEach(([a, b], j) => {
        const m = s.skyL[j], gone = D.first + Math.min(a, b) * D.every - FALL;
        if (t >= gone + 0.12) { m.visible = false; return; }
        const k = Math.min(1, t / 0.14), off = t > gone ? 1 - (t - gone) / 0.12 : 1;
        m.visible = true;
        m.scale.set(Math.max(0.01, m.userData.len * k), 1, 0.5 * off);
      });
      s.ksm.opacity = skyIn; s.klm.opacity = 0.8 * skyIn;
      // the seven: comets falling from the sky figure, then lit where they struck
      for (let i = 0; i < 7; i++) {
        const tl = D.first + i * D.every, m = s.stars[i];
        if (t < tl - FALL) continue;
        const [x, z] = s.P[i], y = s.Y[i];
        m.visible = true;
        // (its glint turns slowly, each star its own way)
        stFace(m, tt * (i % 2 ? 0.7 : -0.6) + i * 0.8);
        if (t < tl) {
          if (s.fell <= i) { s.fell = i + 1; if (near(x, z) > 0.2) G.Audio.play('starStreak', { pitch: 0.9 + i * 0.05 }); }
          const q = (t - (tl - FALL)) / FALL, e = q * q, [sx, sy, sz] = skyOf(s, i);
          const fx = U.lerp(sx, x, e), fy = U.lerp(sy, y + 1, e), fz = U.lerp(sz, z, e);
          m.position.set(fx, fy, fz); m.scale.setScalar(3.4);
          // the tail: laid down all the way from where it was a frame ago, gold round a white core
          const [px, py, pz] = s.fp[i];
          for (let k = 1; k <= 4; k++) {
            const u = k / 4, ex = U.lerp(px, fx, u), ey = U.lerp(py, fy, u), ez = U.lerp(pz, fz, u);
            G.FX.trail(ex, ey, ez, SC, 1.05, 0.3, 3);
            G.FX.trail(ex, ey, ez, 0xffffff, 0.45, 0.16, 3.2);
          }
          if (Math.random() < 0.7) G.FX.P.emit(fx, fy, fz, U.rand(-2, 2), U.rand(0, 2), U.rand(-2, 2), U.rand(0.3, 0.55), 0.3, 0.02, 2.9, 2.4, 1.3, 1, 1.5, 4);
          s.fp[i] = [fx, fy, fz];
        } else {
          if (s.landed <= i) { s.landed = i + 1; dipLand(s, i); }
          const fl = Math.max(0, 1 - (t - tl) / 0.25), bowl = i >= 3;
          // (after the pour) back up into the sky
          const up = after > 0 ? after * after * 9 + after * 2 : 0;
          m.position.set(x, y + 1 + up, z);
          m.scale.setScalar((2.7 + 2.6 * fl + 0.3 * Math.sin(tt * 7 + i)) * (bowl ? 1 + 0.45 * gather : 1) * (s.poured && bowl ? 1.2 : 1));
          if (after > 0 && Math.random() < 0.8) G.FX.trail(x + U.rand(-0.15, 0.15), y + 1 + up, z + U.rand(-0.15, 0.15), SC, 0.8, 0.35, 2.6);
        }
      }
      // each line drawn from the star before to the one that just fell (the last closes the bowl), and
      // starlight running down them toward the bowl
      DIP_LINES.forEach(([a, b], j) => {
        const m = s.lines[j], tl = D.first + Math.max(a, b) * D.every;
        if (t < tl) return;
        const k = Math.min(1, (t - tl) / 0.18), [ax, az] = s.P[a], ex = U.lerp(ax, s.P[b][0], k), ez = U.lerp(az, s.P[b][1], k);
        m.visible = true;
        m.position.set((ax + ex) / 2, (s.Y[a] + s.Y[b]) / 2 + 0.18, (az + ez) / 2);
        m.rotation.y = -Math.atan2(ez - az, ex - ax);
        m.scale.set(Math.max(0.01, Math.hypot(ex - ax, ez - az)), 1, 0.95 * (1 + 0.45 * gather));
        if (k < 1) G.FX.trail(ex, s.Y[b] + 0.35, ez, 0xffffff, 0.9, 0.18, 3);
        else if (t < tp && Math.random() < 0.45 + 0.5 * gather) {
          const u = Math.random(), bx = s.P[b][0], bz = s.P[b][1], L = Math.hypot(bx - ax, bz - az) || 1, v = 5 + 6 * gather;
          G.FX.P.emit(U.lerp(ax, bx, u), U.lerp(s.Y[a], s.Y[b], u) + 0.3, U.lerp(az, bz, u), ((bx - ax) / L) * v, 0.2, ((bz - az) / L) * v, 0.32, 0.38, 0.03, 2.9, 2.4, 1.2, 1, 0, 0);
        }
      });
      s.sm.opacity = fade; s.lm.opacity = 0.9 * fade;
      // the bowl draws the light in
      if (gather > 0 && t < tp) {
        if (!s.gathered) { s.gathered = true; if (near(s.C[0], s.C[1]) > 0.2) G.Audio.play('starGather'); }
        const [cx, cz] = s.C, cy = hy(cx, cz), r = D.pourR * (1.15 - 0.3 * gather);
        for (let k = 0; k < 5; k++) {
          const a = Math.random() * TAU, sp = r / 0.28;
          G.FX.P.emit(cx + Math.cos(a) * r, cy + U.rand(0.3, 1.6), cz + Math.sin(a) * r, -Math.cos(a) * sp, U.rand(0, 1.5), -Math.sin(a) * sp, 0.28, 0.5, 0.05, 2.9, 2.5, 1.6, 1, 0, 0);
        }
      }
      if (!s.poured && t >= tp) { s.poured = true; dipPour(s); }
      // the column and the rays it strikes
      if (s.poured) {
        const k = after / 0.7, on = k < 1;
        s.col.visible = s.core.visible = s.rays.visible = on;
        if (on) {
          const w = D.pourR * (k < 0.15 ? 0.25 + 3.4 * k : 0.76 * (1 - 0.55 * (k - 0.15) / 0.85)), hgt = 34 * Math.min(1, k / 0.08 + 0.15);
          s.col.scale.set(w, hgt, w); s.core.scale.set(w * 0.4, hgt, w * 0.4);
          s.col.rotation.y += dt * 2; s.core.rotation.y -= dt * 3;
          s.colM.opacity = (1 - k * k) * 0.75; s.coreM.opacity = (1 - k) * 0.9;
          s.rays.rotation.y = s.spin * 0.5;
          s.rays.scale.setScalar(D.pourR * 3.2 * (0.6 + 0.6 * U.easeOutCubic(Math.min(1, k * 1.4))));
          s.rayM.opacity = 1 - k;
        }
        // stardust drifting down after it
        if (after < 1 && Math.random() < 0.85) {
          const a = Math.random() * TAU, r = Math.random() * D.pourR * 1.4, [cx, cz] = s.C;
          G.FX.P.emit(cx + Math.cos(a) * r, hy(cx, cz) + U.rand(3, 7), cz + Math.sin(a) * r, U.rand(-0.4, 0.4), -U.rand(1, 2.2), U.rand(-0.4, 0.4), U.rand(0.9, 1.4), 0.32, 0.04, 2.7, 2.3, 1.4, 1, 0, 0);
        }
      }
    },
    end(s) { dropAll(s); },
  };
  // a star strikes: the seven ring up a scale as they fall
  const DIP_NOTES = [0, 2, 4, 7, 9, 12, 14];
  function dipLand(s, i) {
    const [x, z] = s.P[i], y = s.Y[i], D = ST.dipper, R = i >= 3 ? D.bowlR : D.handleR;
    G.FX.ring(x, y + 0.25, z, 0.4, R, 0.35, SC, 3);
    G.FX.ring(x, y + 0.5, z, 0.2, R * 1.3, 0.25, DG, 2);
    G.FX.burst(x, y + 0.6, z, { count: 26, color: SC, intensity: 3, speed: [4, 10], life: [0.25, 0.5], size: [0.45, 0.03], drag: 2.5, up: 2 });
    G.FX.burst(x, y + 0.3, z, { count: 12, color: MW, intensity: 2.4, spread: 'ring', speed: [5, 9], life: [0.2, 0.4], size: [0.4, 0.03], drag: 3 });
    // a spike of light straight up from where it struck
    G.FX.burst(x, y + 0.2, z, { count: 16, color: 0xfff3cf, intensity: 3.2, spread: 'up', speed: [10, 18], life: [0.2, 0.35], size: [0.5, 0.03], drag: 2, jitter: 0.15 });
    G.FX.smoke(x, y + 0.3, z, 3, 0x3a3456, 1.6, 2.5);
    G.Render.flash(x, y + 1.2, z, SC, 55, 0.3, 10);
    if (near(x, z) > 0.2) G.Audio.play('starFall', { pitch: Math.pow(2, DIP_NOTES[i] / 12) });
    if (mine(s.owner)) G.Render.shake(0.14 + (i >= 3 ? 0.04 : 0));
  }
  // the bowl pours: a column of light out of the sky into it, the night breaks
  function dipPour(s) {
    const [x, z] = s.C, y = hy(x, z), D = ST.dipper, k = mine(s.owner) ? 1 : near(x, z);
    G.FX.pillar(x, z, SC, 90, 18);
    G.FX.explosion(x, y, z, D.pourR * 0.8, 0xfff0b0, mine(s.owner) ? 0 : 0.12 * k);
    G.FX.ring(x, y + 0.3, z, 1, D.pourR, 0.5, SC, 3);
    G.FX.ring(x, y + 1.4, z, 0.5, D.pourR * 0.8, 0.45, 0xffffff, 2.6);
    G.FX.ring(x, y + 0.2, z, D.pourR * 0.6, D.pourR * 2.1, 0.75, SG, 2.2);
    for (let i = 0; i < 70; i++) {
      const a = Math.random() * TAU, r = Math.random() * D.pourR * 0.5;
      G.FX.P.emit(x + Math.cos(a) * r, y + U.rand(4, 18), z + Math.sin(a) * r, 0, -U.rand(16, 30), 0, U.rand(0.35, 0.6), 0.6, 0.05, 2.8, 2.5, 1.5, 1, 0, 0);
    }
    // a wheel of sparks thrown out low, and a fountain of stardust
    G.FX.burst(x, y + 0.6, z, { count: 44, color: SC, intensity: 3, spread: 'ring', speed: [9, 18], life: [0.35, 0.7], size: [0.5, 0.03], drag: 2.6, up: 3 });
    G.FX.burst(x, y + 0.4, z, { count: 36, color: 0xfff3cf, intensity: 3, spread: 'up', speed: [8, 16], life: [0.6, 1.1], size: [0.4, 0.03], drag: 1.2, grav: 9, jitter: D.pourR * 0.3 });
    G.Render.flash(x, y + 2, z, 0xfff0c0, 220, 0.5, 28);
    G.Render.screenFlash(0.2 * k);
    G.Render.aberV = Math.max(G.Render.aberV, 0.45 * k);
    G.Audio.play('starPour'); G.Audio.play('explode', { big: true });
    if (mine(s.owner)) { G.Render.shake(0.5); G.Game.hitstop(0.06); }
  }

  // ---- what every machine draws ----
  // the arrow: a streak of starlight racing down its whole length (0.16 s) and a burning trace on the
  // ground; the archer flares. fl: 1 rising, 2 fully drawn, 4 the twin's echo
  V.stArrow = (x, z, ang, w, fl, key) => {
    x = +x || 0; z = +z || 0; ang = +ang || 0; w = U.clamp(+w || 1, 0.3, 8); fl = +fl || 0;
    const A = ST.arrow, gold = fl & 1, twin = fl & 4, y = hy(x, z) + 1.3, c = gold ? SC : twin ? 0xcfdcff : MW, dx = Math.cos(ang), dz = Math.sin(ang);
    const o = ownerOf(key);
    if (o && o.parts && o.parts.archer && !twin) o.parts.archer.flash = 1;
    const T = 0.16;
    let done = 0.8;
    G.FX.emitter(T + 0.02, (e) => {
      const to = Math.min(1, e.t / T) * A.len;
      for (; done < to; done += 0.55) {
        const px = x + dx * done, pz = z + dz * done, j = U.rand(-0.4, 0.4) * w;
        G.FX.trail(px, y, pz, c, 0.5 + w * 0.22, 0.3, 2.8);
        if (Math.random() < 0.6) G.FX.trail(px - dz * j, y + U.rand(-0.3, 0.3), pz + dx * j, gold ? SG : SB, 0.3, 0.45, 2.2);
      }
    });
    G.FX.beam(x, hy(x, z) + 0.2, z, ang, A.len, w * 0.9, c, 0.35);
    G.FX.burst(x + dx, y, z + dz, { count: gold ? 26 : 14, color: c, intensity: 2.8, speed: [4, 12], life: [0.15, 0.35], size: [0.45, 0.03], dir: { x: dx, y: 0.1, z: dz }, cone: 0.35 });
    if (near(x, z) > 0.2) G.Audio.play('starArrow', { pitch: twin ? 1.3 : fl & 2 ? 0.9 : 1.05 });
    if (mine(key)) G.Render.shake(gold ? 0.22 : 0.1);
  };
  // star shards (kind 0) or feathers (1) flying from (x, z) to each point of pts ([x, z, x, z, ...]),
  // on a bow to one side
  V.stSeek = (x, z, pts, kind, key) => {
    x = +x || 0; z = +z || 0;
    if (!Array.isArray(pts)) return;
    const c = +kind === 1 ? 0xffffff : SC, y0 = hy(x, z) + 1.3;
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const tx = +pts[i] || 0, tz = +pts[i + 1] || 0, ty = hy(tx, tz) + 1.1;
      const dx = tx - x, dz = tz - z, d = Math.hypot(dx, dz) || 1, bend = U.rand(1.2, 2.6) * ((i / 2) % 2 ? 1 : -1);
      const mx = (x + tx) / 2 - (dz / d) * bend, mz = (z + tz) / 2 + (dx / d) * bend, my = Math.max(y0, ty) + U.rand(1, 2.5);
      let q = 0, hit = false;
      G.FX.emitter(SEEK_T + 0.02, (e) => {
        const k = Math.min(1, e.t / SEEK_T);
        for (; q <= k; q += 0.07) {
          const a = 1 - q;
          G.FX.trail(a * a * x + 2 * a * q * mx + q * q * tx, a * a * y0 + 2 * a * q * my + q * q * ty, a * a * z + 2 * a * q * mz + q * q * tz, c, 0.42, 0.22, 2.8);
        }
        if (k >= 1 && !hit) { hit = true; G.FX.burst(tx, ty, tz, { count: 8, color: c, intensity: 2.8, speed: [2, 6], life: [0.12, 0.3], size: [0.35, 0.03] }); }
      });
    }
    G.FX.burst(x, y0, z, { count: 14, color: c, intensity: 2.8, speed: [3, 8], life: [0.15, 0.35], size: [0.4, 0.03] });
    if (near(x, z) > 0.2) G.Audio.play('starShard', { pitch: +kind === 1 ? 1.2 : 1 });
  };
  V.stLion = (x0, z0, x1, z1, fl, key) => {
    const o = { owner: String(key), x0: +x0 || 0, z0: +z0 || 0, x1: +x1 || 0, z1: +z1 || 0, fl: +fl || 0 };
    CL.addSummon('stLion', Object.assign(o, { id: 'leo-' + key + '-' + ++stN, x: o.x1, z: o.z1, dur: ST.lion.t + 0.6 }));
    G.FX.telegraph({ shape: 'circle', x: o.x1, z: o.z1, r: ST.lion.r, dur: ST.lion.t, color: o.fl & 3 ? SC : SB, k: 0.8 });
    if (near(o.x0, o.z0) > 0.25) G.Audio.play('leoLeap');
  };
  V.stSwan = (x0, z0, x1, z1, fl, key) => {
    const o = { owner: String(key), x0: +x0 || 0, z0: +z0 || 0, x1: +x1 || 0, z1: +z1 || 0, fl: +fl || 0 };
    CL.addSummon('stSwan', Object.assign(o, { id: 'swan-' + key + '-' + ++stN, x: o.x0, z: o.z0, dur: ST.swan.t + 0.4 }));
    if (near(o.x0, o.z0) > 0.25) G.Audio.play('swanWing', { pitch: o.fl & 4 ? 1.2 : 1 });
  };
  V.stDipper = (x, z, ang, key) => {
    const D = ST.dipper;
    CL.addSummon('stDipper', { id: 'dip-' + key + '-' + ++stN, owner: String(key), x: +x || 0, z: +z || 0, ang: +ang || 0, dur: D.first + 6 * D.every + D.pourT + 1.1 });
    const o = ownerOf(key);
    if (o) {
      // the astrologer lifts the call to the sky: a thread of light from its hand straight up
      const y = hy(o.x, o.z);
      G.FX.burst(o.x, y + 2.5, o.z, { count: 30, color: SC, intensity: 2.8, spread: 'up', speed: [4, 10], life: [0.4, 0.8], size: [0.45, 0.03] });
      G.FX.burst(o.x, y + 2.2, o.z, { count: 22, color: 0xfff3cf, intensity: 3.2, spread: 'up', speed: [16, 26], life: [0.3, 0.5], size: [0.38, 0.02], drag: 0.6, jitter: 0.08 });
      G.FX.ring(o.x, y + 0.2, o.z, 0.4, 3.2, 0.5, SC, 2.6);
      G.Render.flash(o.x, y + 2.6, o.z, SC, 70, 0.45, 12);
      o.stCallT = 0.9;
    }
    G.Audio.play('starCall');
    if (mine(key)) G.Render.shake(0.15);
  };

  // ======================================================================
  // 20. talisman master: seals that stick, the fox spirit, the barrier, the nine-tailed fox
  // ======================================================================
  CL.order.push('talisman');
  const TC = 0xffd25a, TR = 0xff4a3a, TF = 0xffa860;
  // stick: the thrown talismans (at most `max` on one enemy; they go off together `t` s after the
  // first sticks, `dmg` each; a full set goes off at once, fullK × as hard, splashing the others
  // within r for `splash` of it). fox: the fox spirit (bites every `every` s; it never strays more
  // than `leash` m from its master). ward: the barrier. seal: the sealing talisman (the first `n`
  // enemies down its line held `stun` s; each seal bursts `t` s later). nine: the nine-tailed fox.
  const TS = (CL.TS = {
    stick: { max: 3, t: 1.5, dmg: 9, fullK: 1.5, r: 2.6, splash: 0.8 },
    fox: { dur: 12, speed: 13, bite: 14, every: 0.5, r: 12, leash: 15 },
    ward: { r: 5, dur: 5, guard: 0.8, slow: 0.6 },
    seal: { len: 16, w: 1.8, n: 3, stun: 1.5, t: 1.0, dmg: 60, r: 2, fly: 0.22 },
    nine: { dur: 7, every: 0.2, r: 13, dmg: 30, boom: 2.4 },
  });
  // the enemies carrying talismans: every machine keeps its own (the papers it sees stuck on them);
  // the host's go off for real
  const STICK = new Set();
  function stick(h, t) {
    if (!h || !t || !t.alive) return;
    let s = t.talis;
    if (!s || s.by !== h) s = t.talis = { n: 0, t: TS.stick.t, by: h };
    s.n = Math.min(TS.stick.max, s.n + 1);
    if (s.n >= TS.stick.max) s.t = Math.min(s.t, 0.04);
    STICK.add(t);
  }
  // the papers on one enemy go off (every machine shows it; the host deals it). k: the ultimate's double
  function detonate(h, t, n, k = 1) {
    const full = n >= TS.stick.max, x = t.x, z = t.z, y = hy(x, z) + (t.h || 1.2) * 0.6;
    G.FX.burst(x, y, z, { count: full ? 26 : 8 + 4 * n, color: full ? TR : TC, intensity: 3, speed: [3, full ? 10 : 6], life: [0.15, 0.4], size: [0.4, 0.03] });
    if (full) { G.FX.ring(x, y - 0.5, z, 0.3, TS.stick.r, 0.3, TR, 2.8); G.FX.burst(x, y, z, { count: 10, color: 0xfff0c0, intensity: 2, speed: [2, 5], life: [0.4, 0.8], size: [0.35, 0.3], grav: 4, drag: 3 }); }
    if (near(x, z) > 0.45) G.Audio.play(full ? 'seal' : 'paper');
    const st = h.stats;
    // '여우불 부적': a full set throws out three foxfires at the nearest others
    if (full && cv(h, 'tsNine')) {
      const seen = skipOf(t);
      for (let i = 0; i < 3; i++) {
        const q = C.nearest(x, z, 8, seen);
        if (!q) break;
        skipOf(q, seen);
        G.Proj.spawnPlayer({ x, z, y, angle: Math.atan2(q.z - z, q.x - x), speed: 20, life: 0.6, dmg: 20 * st.dmgMult, size: 0.9, homing: 2, color: TF, source: 'talisman', by: h, cos: !G.auth() });
      }
    }
    if (!G.auth()) return;
    const dmg = TS.stick.dmg * n * st.dmgMult * (1 + 0.2 * cv(h, 'tsStick')) * (full ? TS.stick.fullK : 1) * k;
    C.damage(t, dmg, { canCrit: false, source: 'talisman', cls: 'burn', by: h });
    if (full) C.forEachTarget(x, z, TS.stick.r, (q) => { if (q !== t) C.damage(q, dmg * TS.stick.splash, { canCrit: false, kx: q.x - x, kz: q.z - z, knock: 4, source: 'talisman', by: h }); });
  }
  const TALIS = { fx: (b, t) => stick(b.by, t) };
  def({
    id: 'talisman', tier: 2, name: '부적술사', role: '부적과 여우 식신을 부리는 술사', emblem: 'talisman', css: '#f0c850', energy: TC, ultDur: 7,
    trait: { name: '폭렬부', desc: '던진 부적이 적에게 달라붙습니다(적 하나에 최대 3장). 처음 붙은 뒤 1.5초가 지나면 한꺼번에 터지며 한 장에 피해 9. 세 장이 모이면 그 자리에서 바로 크게 터져(1.5배) 2.6m 안의 다른 적에게도 피해(80%)를 줍니다.' },
    basic: { name: '폭렬부', icon: 'talisman', desc: '살짝 따라가며 날아가 적에게 달라붙는 부적', spread: 0.12, sfx: 'paper' },
    stats(s) { s.maxHp = 100; s.dmg = 10; s.fireRate = 3.2; s.projSpeed = 26; s.projLife = 0.75; s.projSize = 0.95; s.homing += 0.3; },
    fireMod(h) { h.throwT = 0.16; return TALIS; },
    skills: [
      { name: '여우 식신', icon: 'fox', kind: 'self', cd: 15,
        desc: '12초 동안 여우 식신을 부림: 12m 안의 적에게 번개같이 달려들어 0.5초마다 물어뜯음(피해 14). 적이 없으면 곁을 맴돎',
        up: '여우 식신 피해 <b>+45%</b>, 머무는 시간 <b>+20%</b>',
        use(h, a) { if (shows(h)) vb(h, 'tsFox', sid(h, 1, a.q), R1(h.x), R1(h.z), R1(TS.fox.dur * (0.8 + 0.2 * h.stats.lanceWidth)), h.key); } },
      { name: '결계', icon: 'ward', kind: 'place', cd: 12, range: 10, tap: 'feet', ring: () => TS.ward.r,
        desc: '정한 자리에 5초 동안 부적 결계(반지름 5m)를 침: 안의 동료는 받는 피해 20% 감소, 안의 적은 40% 느려지고, 결계 안으로 날아드는 적의 탄은 모두 막힘',
        up: '결계 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h, a) { if (shows(h)) vb(h, 'tsWard', sid(h, 2, a.q), R1(a.x), R1(a.z), R1(TS.ward.dur + extra(h.stats)), h.key); } },
      { name: '봉인부', icon: 'seal', kind: 'aim', cd: 9, range: 16, line: () => ({ len: TS.seal.len, w: TS.seal.w }),
        desc: '커다란 봉인부를 날려 16m를 가르며 처음 닿는 적 셋을 1.5초 동안 봉인(움직이지 못함). 1초 뒤 봉인이 터지며 2m 안의 적에게 피해 60',
        up: '봉인부 피해 <b>+40%</b>, 폭발 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, ang = a.ang;
          h.facing = ang;
          if (shows(h)) vb(h, 'tsSeal', R1(h.x), R1(h.z), R2(ang), h.key);
          if (!h.auth) return;
          const hits = [], R = TS.seal.r * s.meteorRadius, pts = [];
          C.line(h.x, h.z, ang, TS.seal.len, TS.seal.w, (t, p) => hits.push([p, t]));
          hits.sort((u, v) => u[0] - v[0]);
          for (const [p, t] of hits.slice(0, TS.seal.n)) {
            stun(t, TS.seal.stun);
            pts.push(R1(t.x), R1(t.z));
            G.Enemies.later(TS.seal.fly + TS.seal.t, () => {
              const x = t.x, z = t.z;
              C.forEachTarget(x, z, R, (q) => { const [kx, kz] = outward(q, x, z); C.damage(q, TS.seal.dmg * s.meteorMult * s.dmgMult, { kx, kz, knock: 7, source: 'skill', by: h }); });
            });
          }
          if (pts.length) G.Net.vis('tsSealed', pts, R1(R));
        } },
    ],
    ult: { name: '구미호 강림', icon: 'ninetail', desc: '거대한 구미호를 불러 7초 동안 곁에 둠: 0.2초마다 13m 안의 적에게 여우불을 날려 맞은 곳 2.4m를 태움(피해 30, 둘레는 60%). 부르는 순간 적에게 붙어 있던 부적이 모두 한꺼번에 두 배로 터짐' },
    // (every machine) the papers stuck on enemies: shown, and gone off when their time comes
    timers(h, dt) {
      for (const t of STICK) {
        const s = t.talis;
        if (!s) { STICK.delete(t); continue; }
        if (s.by !== h) continue;
        if (!t.alive) { t.talis = null; STICK.delete(t); continue; }
        s.t -= dt;
        // a glowing seal for each paper, flickering faster as it nears
        if (Math.random() < 0.7) {
          const y = (t.y || hy(t.x, t.z)) + (t.h || 1.2) * 0.6, f = s.t < 0.5 ? (Math.sin(G.Game.time * 40) > 0 ? 1.6 : 0.6) : 1;
          for (let i = 0; i < s.n; i++) { const a = G.Game.time * 2 + (i / 3) * TAU; G.FX.P.emit(t.x + Math.cos(a) * 0.5, y + (i - 1) * 0.18, t.z + Math.sin(a) * 0.5, 0, 0, 0, 0.06, 0.4, 0.4, 2.6 * f, 2.0 * f, 0.6 * f, 1, 0, 0); }
        }
        if (s.t > 0) continue;
        t.talis = null;
        STICK.delete(t);
        detonate(h, t, s.n);
      }
    },
    reset(h) { h.throwT = 0; for (const t of STICK) if (t.talis && t.talis.by === h) { t.talis = null; STICK.delete(t); } },
    ultStart(h) {
      G.Net.vis('ultFx', 'talisman', R1(h.x), R1(h.z), h.key);
      G.Net.vis('tsNine', uid(h), R1(h.ultT), h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const paper = skin(h, 0xf2dc8a, { roughness: 0.8 }), ink = shine(h, TR, 2.2);
      // a tall black hat leaning back
      const hat = add(new THREE.CylinderGeometry(0.17, 0.23, 0.55, 12), M.dark, 0, 2.06, 0.08);
      hat.rotation.x = 0.35;
      add(new THREE.BoxGeometry(0.05, 0.05, 0.4), M.dark, 0, 1.86, 0.06);
      // a fan of talismans in the hand, thrown with every attack
      const fan = new THREE.Group();
      fan.position.set(0.5, 1.15, -0.12);
      h.body.add(fan);
      for (let i = 0; i < 3; i++) {
        const p = part(h, fan, new THREE.BoxGeometry(0.13, 0.3, 0.012), paper, (i - 1) * 0.05, 0.12, 0);
        p.rotation.z = (i - 1) * 0.35;
        part(h, p, new THREE.BoxGeometry(0.03, 0.22, 0.014), ink, 0, 0, 0);
      }
      h.parts.fan = fan;
      // a talisman floating round its head
      const orb = new THREE.Group();
      orb.position.set(0, 2.0, 0);
      h.body.add(orb);
      const tp = part(h, orb, new THREE.BoxGeometry(0.13, 0.28, 0.01), paper, 0.44, 0, 0);
      part(h, tp, new THREE.BoxGeometry(0.03, 0.2, 0.012), ink, 0, 0, 0);
      h.parts.orbit = orb;
    },
    anim(h, dt, t) {
      const o = h.parts.orbit;
      if (o) { o.rotation.y = t * 1.6; o.position.y = 2.0 + Math.sin(t * 2.2) * 0.08; }
      const f = h.parts.fan;
      if (!f) return;
      h.throwT = Math.max(0, (h.throwT || 0) - dt);
      const k = h.throwT > 0 ? Math.sin((1 - h.throwT / 0.16) * Math.PI) : 0;
      f.position.set(0.5, 1.15 + k * 0.25, -0.12 - k * 0.3);
      f.rotation.x = -k * 0.8;
    },
    look(h) { if (Math.random() < 0.5) G.FX.trail(h.x + U.rand(-0.8, 0.8), h.y + U.rand(0.3, 2.2), h.z + U.rand(-0.8, 0.8), TF, 0.45, 0.4, 2.4); },
  });
  cards('talisman', [
    UPD('tsStick', '겹부적', 'talisman', 'common', 3, (l) => `부적이 터질 때 피해 <b>+${20 * l}%</b>`, addStat('tsStick', 1)),
    UPD('tsFox', '쌍둥이 여우', 'fox', 'epic', 1, () => '여우 식신이 <b>두 마리</b> 나오고, 무는 피해 <b>+20%</b>', addStat('tsFox', 1)),
    UPD('tsNine', '여우불 부적', 'ninetail', 'legendary', 1, () => '부적 세 장이 모여 터질 때마다 <b>여우불 셋</b>이 튀어나가 곁의 적을 태움(피해 20)', addStat('tsNine', 1)),
  ]);

  // ---- foxes: a spirit fox (white, glowing at the ears and tail tips), with one tail or nine ----
  function foxMesh(s, nine) {
    const g = (s.mesh = new THREE.Group());
    const fur = mat('tsFur', () => std(0xfff2e2, { emissive: 0xff9a40, emissiveIntensity: 0.55, roughness: 0.6, metalness: 0 })), fire = mat('tsFire', () => glowM(TF, 2.6));
    addM(g, geo('tsBody', () => new THREE.SphereGeometry(0.32, 10, 8).scale(0.85, 0.8, 1.6)), fur, 0, 0.55, 0);
    addM(g, geo('tsHead', () => new THREE.SphereGeometry(0.24, 10, 8)), fur, 0, 0.78, 0.5);
    addM(g, geo('tsSnout', () => new THREE.ConeGeometry(0.1, 0.3, 6).rotateX(Math.PI / 2)), fur, 0, 0.72, 0.76);
    for (const sx of [-1, 1]) {
      addM(g, geo('tsEar', () => new THREE.ConeGeometry(0.08, 0.24, 4)), fur, sx * 0.12, 1.02, 0.45);
      addM(g, geo('tsEarTip', () => new THREE.ConeGeometry(0.045, 0.1, 4)), fire, sx * 0.12, 1.12, 0.45, false);
    }
    s.legs = [];
    for (const [lx, lz] of [[-0.15, 0.3], [0.15, 0.3], [-0.15, -0.3], [0.15, -0.3]]) s.legs.push(addM(g, geo('tsLeg', () => new THREE.CylinderGeometry(0.045, 0.04, 0.4, 5).translate(0, -0.2, 0)), fur, lx, 0.42, lz));
    s.tails = [];
    const n = nine ? 9 : 1;
    for (let i = 0; i < n; i++) {
      const tl = new THREE.Group();
      tl.position.set(0, 0.62, -0.42);
      tl.rotation.set(-2.25, 0, n > 1 ? (i / (n - 1) - 0.5) * 2.4 : 0);
      g.add(tl);
      addM(tl, geo('tsTail', () => new THREE.ConeGeometry(0.15, 0.85, 7).translate(0, 0.42, 0)), fur, 0, 0, 0);
      addM(tl, geo('tsTailTip', () => new THREE.SphereGeometry(0.1, 8, 6)), fire, 0, 0.85, 0, false);
      s.tails.push(tl);
    }
    return g;
  }
  // a fox's legs and tails as it runs or stands
  function foxAnim(s, t, run) {
    for (let i = 0; i < s.legs.length; i++) s.legs[i].rotation.x = run ? Math.sin(t * 16 + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.7 : 0;
    for (let i = 0; i < s.tails.length; i++) s.tails[i].rotation.x = -2.25 + Math.sin(t * 4 + i * 0.7) * 0.18;
  }
  SUM.fox = {
    make(s) {
      foxMesh(s, false);
      s.y = hy(s.x, s.z);
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.scale.setScalar(0.01);
      scene().add(s.mesh);
      s.a = 0; s.bite = 0.4; s.tg = null; s.rt = 0; s.lunge = 0;
      G.FX.burst(s.x, s.y + 0.6, s.z, { count: 22, color: TF, intensity: 2.8, speed: [2, 6], life: [0.3, 0.6], size: [0.4, 0.03], spread: 'up' });
      G.FX.smoke(s.x, s.y + 0.5, s.z, 4, 0xffe0c0, 1.2, 1.5);
      G.Audio.play('fox');
    },
    update(s, dt, t, o, idle) {
      const st = o.stats;
      // its prey: the enemy nearest it, as long as that is within reach of its master
      s.rt -= dt;
      if (s.rt <= 0 || !s.tg || !s.tg.alive) {
        s.rt = 0.25;
        const q = C.nearest(s.x, s.z, TS.fox.r);
        s.tg = q && U.dist2(q.x, q.z, o.x, o.z) < TS.fox.r * TS.fox.r ? q : C.nearest(o.x, o.z, TS.fox.r);
      }
      let tx, tz;
      const tg = idle ? null : s.tg;
      if (tg) { tx = tg.x; tz = tg.z; }
      else { const a = t * 1.4 + (s.side || 0) * Math.PI; tx = o.x + Math.cos(a) * 2.2; tz = o.z + Math.sin(a) * 2.2; }
      const dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz) || 1, stop = tg ? 0.9 + (tg.r || 0.5) : 0.3;
      const step = Math.min(Math.max(0, d - stop), TS.fox.speed * (d > 6 ? 1.6 : 1) * dt), run = step > 0.01;
      s.x += (dx / d) * step; s.z += (dz / d) * step;
      if (d > 0.05) s.a = U.dampAngle(s.a, Math.atan2(dz, dx), 12, dt);
      // strayed too far from its master: it vanishes and comes back at its side
      if (U.dist2(s.x, s.z, o.x, o.z) > TS.fox.leash * TS.fox.leash) { G.FX.smoke(s.x, s.y + 0.5, s.z, 3, 0xffe0c0, 1, 1.5); s.x = o.x + 1; s.z = o.z; }
      s.y = hy(s.x, s.z);
      s.lunge = Math.max(0, s.lunge - dt);
      const ln = s.lunge > 0 ? Math.sin((s.lunge / 0.15) * Math.PI) * 0.5 : 0;
      s.mesh.position.set(s.x + Math.cos(s.a) * ln, s.y + (run ? Math.abs(Math.sin(t * 16)) * 0.15 : 0), s.z + Math.sin(s.a) * ln);
      face(s.mesh, s.a);
      s.mesh.scale.setScalar(Math.max(0.01, grow(s, 0.3, 0.4)) * 1.25);
      foxAnim(s, t, run);
      if (Math.random() < 0.4) G.FX.trail(s.x + U.rand(-0.3, 0.3), s.y + U.rand(0.4, 1.0), s.z + U.rand(-0.3, 0.3), TF, 0.35, 0.35, 2.4);
      // the bite
      s.bite -= dt;
      if (!tg || d > stop + 0.6 || s.bite > 0) return;
      s.bite = TS.fox.every;
      s.lunge = 0.15;
      G.FX.spark(tg.x, (tg.y || s.y) + 0.9, tg.z, 0xffffff, 5, 6);
      if (near(s.x, s.z) > 0.55) G.Audio.play('cut');
      if (G.auth()) C.damage(tg, TS.fox.bite * st.lanceMult * st.dmgMult * (cv(o, 'tsFox') ? 1.2 : 1), { kx: dx / d, kz: dz / d, knock: 2, source: 'skill', by: o });
    },
    end(s) {
      G.FX.burst(s.x, s.y + 0.6, s.z, { count: 16, color: TF, intensity: 2.6, speed: [2, 5], life: [0.3, 0.5], size: [0.35, 0.03], spread: 'up' });
      G.FX.smoke(s.x, s.y + 0.5, s.z, 4, 0xffe0c0, 1.2, 1.5);
      dropMesh(s);
    },
  };
  V.tsFox = (id, x, z, dur, key) => {
    const o = ownerOf(key), n = o && cv(o, 'tsFox') ? 2 : 1;
    for (let i = 0; i < n; i++) CL.addSummon('fox', { id: String(id) + '-' + i, owner: String(key), x: (+x || 0) + (i ? -1 : 1), z: +z || 0, side: i, dur: U.clamp(+dur || TS.fox.dur, 1, 20) });
  };
  // the barrier: a ring of floating talismans, a red seal on the ground and a faint wall
  SUM.ward = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), paper = mat('tsPaper', () => glowM(0xffe8a0, 1.4)), ink = mat('tsInk', () => glowM(TR, 2));
      s.edge = addM(g, geo('tsWardEdge', () => new THREE.RingGeometry(0.95, 1, 64).rotateX(-Math.PI / 2)), ownMat(s, addMat(TR, 2, 0.8)), 0, 0.1, 0, false);
      s.disc = addM(g, geo('tsWardDisc', () => new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)), ownMat(s, addMat(TC, 0.7, 0.14)), 0, 0.08, 0, false);
      s.wallM = addM(g, geo('tsWardWall', () => new THREE.CylinderGeometry(1, 1, 1, 48, 1, true).translate(0, 0.5, 0)), ownMat(s, addMat(TC, 0.9, 0.12, THREE.DoubleSide)), 0, 0, 0, false);
      s.papers = new THREE.Group();
      g.add(s.papers);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU, p = addM(s.papers, geo('tsBigPaper', () => new THREE.BoxGeometry(0.3, 0.7, 0.02)), paper, Math.cos(a) * s.r, 1.3, Math.sin(a) * s.r, false);
        p.rotation.y = Math.PI / 2 - a;
        addM(p, geo('tsBigInk', () => new THREE.BoxGeometry(0.07, 0.5, 0.03)), ink, 0, 0, 0, false);
      }
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.guard = TS.ward.guard; s.wall = true; s.wallC = TC; s.slowK = TS.ward.slow;
      G.FX.ring(s.x, s.y + 0.2, s.z, 0.5, s.r, 0.4, TC, 2.6);
      G.Audio.play('seal'); G.Audio.play('dome');
    },
    update(s, dt, t) {
      const k = grow(s, 0.3, 0.4);
      s.mesh.scale.set(Math.max(0.01, k), Math.max(0.01, k), Math.max(0.01, k));
      // (the ring and the papers keep their real size; only the wall and the floor scale with r)
      s.edge.scale.setScalar(s.r); s.disc.scale.setScalar(s.r); s.wallM.scale.set(s.r, 2.2, s.r);
      s.papers.rotation.y = t * 0.4;
      for (let i = 0; i < s.papers.children.length; i++) s.papers.children[i].position.y = 1.3 + Math.sin(t * 2 + i) * 0.12;
      s.edge.material.opacity = 0.6 + Math.sin(t * 4) * 0.2;
      if (Math.random() < 0.3) { const a = Math.random() * TAU; G.FX.P.emit(s.x + Math.cos(a) * s.r, s.y + 0.2, s.z + Math.sin(a) * s.r, 0, U.rand(1, 2.5), 0, 0.6, 0.3, 0.03, 2.6, 2.0, 0.6, 1, 0.5, 0); }
    },
    end(s) {
      G.FX.ring(s.x, s.y + 0.2, s.z, s.r, s.r * 1.2, 0.3, TC, 2);
      dropAll(s);
    },
  };
  V.tsWard = (id, x, z, dur, key) => { CL.addSummon('ward', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, r: TS.ward.r, dur: U.clamp(+dur || TS.ward.dur, 1, 10) }); };
  // the sealing talisman flies down its line; the sealed get a glowing seal, then burst
  V.tsSeal = (x, z, a, key) => {
    x = +x || 0; z = +z || 0; a = +a || 0;
    const y = hy(x, z) + 1.3, T = TS.seal.fly, L = TS.seal.len;
    G.FX.emitter(T, (e) => {
      const q = Math.min(1, e.t / T), px = x + Math.cos(a) * L * q, pz = z + Math.sin(a) * L * q;
      G.FX.trail(px, y, pz, TC, 1.2, 0.25, 2.6);
      G.FX.trail(px, y, pz, TR, 0.5, 0.18, 2.4);
    });
    G.Audio.play('throw'); G.Audio.play('paper');
    if (mine(key)) G.Render.shake(0.1);
  };
  V.tsSealed = (pts, r) => {
    if (!Array.isArray(pts)) return;
    const p = pts.slice(0, 12).map((v) => +v || 0), R = U.clamp(+r || TS.seal.r, 1, 6);
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = p[i], z = p[i + 1], y = hy(x, z);
      later(TS.seal.fly, () => { G.FX.ring(x, y + 0.2, z, 0.3, 1.4, 0.3, TR, 3); G.FX.telegraph({ shape: 'circle', x, z, r: R, dur: TS.seal.t, color: TR, k: 1.6 }); G.Audio.play('seal'); });
      later(TS.seal.fly + TS.seal.t, () => {
        G.FX.explosion(x, y, z, R, TC, 0.12 * near(x, z));
        G.FX.burst(x, y + 1, z, { count: 12, color: 0xfff0c0, intensity: 2, speed: [2, 6], life: [0.4, 0.8], size: [0.35, 0.3], grav: 4, drag: 3 });
        G.Audio.play('explode');
      });
    }
  };
  // the nine-tailed fox: a giant spirit circling its master, throwing foxfire
  SUM.nine = {
    make(s) {
      foxMesh(s, true);
      const o = HS.get(s.owner);
      s.x = o ? o.x : 0; s.z = o ? o.z : 0; s.y = hy(s.x, s.z);
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.scale.setScalar(0.01);
      scene().add(s.mesh);
      s.a = 0; s.shot = 0; s.cd = 0.5;
      G.FX.explosion(s.x, s.y, s.z, 4, TF, 0.4 * near(s.x, s.z));
      G.FX.pillar(s.x, s.z, TF, 60, 12);
      G.Audio.play('fox'); G.Audio.play('roar');
    },
    update(s, dt, t, o, idle) {
      // round its master, a little behind, slowly
      const a = t * 0.7, R = 3.4;
      s.x = U.damp(s.x, o.x + Math.cos(a) * R, 5, dt); s.z = U.damp(s.z, o.z + Math.sin(a) * R, 5, dt);
      s.y = hy(s.x, s.z);
      s.a = a + Math.PI / 2;
      s.mesh.position.set(s.x, s.y + 0.4 + Math.sin(t * 2) * 0.2, s.z);
      face(s.mesh, s.a);
      s.mesh.scale.setScalar(Math.max(0.01, grow(s, 0.5, 0.5)) * 3.2);
      foxAnim(s, t, true);
      if (Math.random() < 0.8) G.FX.trail(s.x + U.rand(-1.5, 1.5), s.y + U.rand(1, 3.5), s.z + U.rand(-1.5, 1.5), TF, 0.7, 0.5, 2.6);
      s.cd -= dt;
      if (idle || s.cd > 0) return;
      s.cd = TS.nine.every;
      // foxfire at the enemies in turn, nearest first (every machine picks alike)
      const list = [];
      C.forEachTarget(o.x, o.z, TS.nine.r, (q) => list.push(q));
      if (!list.length) return;
      list.sort((u, v) => U.dist2(u.x, u.z, o.x, o.z) - U.dist2(v.x, v.z, o.x, o.z));
      const q = list[s.shot++ % Math.min(list.length, 6)], y = s.y + 2.6;
      G.Proj.spawnPlayer({ x: s.x, z: s.z, y, angle: Math.atan2(q.z - s.z, q.x - s.x), speed: 22, life: TS.nine.r / 22 + 0.4, dmg: TS.nine.dmg * o.stats.dmgMult, size: 1.2, homing: 2.5, boom: TS.nine.boom,
        color: TF, source: 'ult', by: o, cos: !G.auth() });
      if (near(s.x, s.z) > 0.5) G.Audio.play('fireball');
    },
    end(s) {
      G.FX.burst(s.x, s.y + 2, s.z, { count: 40, color: TF, intensity: 2.8, speed: [3, 9], life: [0.4, 0.8], size: [0.5, 0.04], spread: 'up' });
      G.FX.smoke(s.x, s.y + 1.5, s.z, 10, 0xffe0c0, 2.5, 2.5);
      dropMesh(s);
    },
  };
  // the fox arrives: every paper stuck on an enemy goes off at once, twice as hard
  V.tsNine = (id, dur, key) => {
    const o = ownerOf(key);
    if (!o) return;
    for (const t of STICK) {
      const s = t.talis;
      if (!s || s.by !== o) continue;
      t.talis = null;
      STICK.delete(t);
      if (t.alive) detonate(o, t, s.n, 2);
    }
    CL.addSummon('nine', { id: String(id), owner: String(key), x: o.x, z: o.z, dur: U.clamp(+dur || TS.nine.dur, 1, 12) });
  };
})();
