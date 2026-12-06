// ============================================================
// SHARDFALL - classes3: five more heroes, built with what classes.js lends (G.Classes.kit)
//   volt       a brawler made of lightning: charge, the flash steps, overload, the thunder drop,
//              the thunder god
//   alchemist  poison flasks, the acid cloud, the healing elixir, the stone that turns to gold, the
//              cauldron
//   bloodmage  pays for its spells in its own blood and drinks it back: the blood lance, the pact,
//              the hemorrhage, the blood moon
//   astral     one moon kept in orbit: thrown and called back, the tide, the leap that trades
//              places with it, the total eclipse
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
    ult: { name: '현자의 솥', icon: 'cauldron', desc: '조준한 곳에 거대한 솥을 끓임: 6초 동안 0.35초마다 10m 안의 적에게 물약을 쏘아 올림(산성: 피해 26과 맹독 2중첩 · 화염: 2m 폭발 34와 불태움 · 서리: 피해 22와 1초 빙결, 차례로). 끝나면 솥이 끓어 넘쳐 6m 안의 적에게 피해 110과 맹독 3중첩' },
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
    moon: { every: 0.5, n: 4, r: 10, dmg: 26, heal: 0.4, bleedR: 14, bleed: 14 },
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
  // '피의 군주': with full fury, a second drop goes out and the drops make them bleed
  const LORD = { more: 1, color: 0xff6070 };
  const PACT_AURA = { cd: 1.4 };
  def({
    id: 'bloodmage', tier: 3, name: '혈마도사', role: '제 피를 바쳐 힘을 얻는 흑마법사', emblem: 'bloodmoon', css: '#e05a6a', energy: HC, ultDur: 6, size: 1.02,
    resource: { max: 10, name: '혈기' },
    trait: { name: '피의 대가', desc: '스킬은 현재 체력의 일부를 바쳐야 쓸 수 있습니다(마지막 1은 남김). 바친 체력 10마다 혈기 +1(최대 10), 혈기 하나당 주는 피해 +3%. 5초 동안 바치지 않으면 혈기가 조금씩 식습니다. 피는 피의 계약·혈창·혈액 폭발·혈월로만 되찾습니다.' },
    basic: { name: '핏방울', icon: 'drop', desc: '적을 따라가는 빠른 핏방울', spread: 0.1, sfx: 'blood' },
    stats(s) { s.maxHp = 110; s.dmg = 13; s.fireRate = 3.4; s.projSpeed = 30; s.projLife = 0.72; s.projSize = 0.95; s.homing += 0.35; },
    fireMod: (h) => ((h.res || 0) >= 10 && cv(h, 'hmLord') ? LORD : null),
    skills: [
      { name: '혈창', icon: 'bloodlance', kind: 'charge', cd: 5, chargeTime: 0.9, line: (ch, s) => ({ len: HM.lance.len, w: (0.8 + ch * 1.2) * s.lanceWidth }),
        desc: '체력 9%를 바쳐 피의 창을 모았다가 떼면 22m를 꿰뚫음(피해 30~100). 끝까지 모으면 맞은 적이 4초 동안 출혈(초당 6)하고, 준 피해의 15%만큼 체력을 되찾음',
        up: '혈창 피해 <b>+45%</b>, 굵기 <b>+20%</b>',
        use(h, a) {
          const s = h.stats, ch = U.clamp(a.ch || 0, 0, 1), full = ch > 0.95, ang = a.ang, w = (0.8 + ch * 1.2) * s.lanceWidth;
          h.facing = ang;
          if (shows(h)) vb(h, 'hmLance', R1(h.x), R1(h.z), R2(ang), R2(w), full ? 1 : 0, h.key);
          if (!h.auth) return;
          pay(h, HM.pay.s1);
          let got = 0;
          C.line(h.x, h.z, ang, HM.lance.len, w, (t) => {
            got += C.damage(t, (HM.lance.dmg + HM.lance.full * ch) * s.lanceMult * s.dmgMult, { kx: Math.cos(ang), kz: Math.sin(ang), knock: 5 + 6 * ch, source: 'skill', procs: full, by: h }) || 0;
            if (full) bleed(h, t, HM.lance.bleed, 4);
          });
          if (full && got > 0) h.heal(got * HM.lance.heal, false);
        } },
      { name: '피의 계약', icon: 'pact', kind: 'self', cd: 14,
        desc: '체력 20%를 바쳐 5초 동안 주는 피해 +30%, 주는 모든 피해의 15%만큼 체력을 되찾음(흡혈). 그동안 핏방울이 적을 하나 더 꿰뚫음',
        up: '피의 계약 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h) {
          const dur = HM.pact.dur + extra(h.stats) + 2 * cv(h, 'hmPact');
          if (shows(h)) vb(h, 'hmPact', R1(h.x), R1(h.z), R1(dur), h.key);
          if (h.auth) pay(h, HM.pay.s2);
        } },
      { name: '혈액 폭발', icon: 'hemorrhage', kind: 'place', cd: 10, range: 16, ring: (s) => HM.burst.r * s.meteorRadius,
        desc: '체력 12%를 바쳐 정한 자리의 피를 끓임: 0.6초 뒤 4m 안의 적에게서 피가 터져 나와 피해 60과 4초 출혈(초당 8). 맞은 적 하나마다 체력 5를 되찾음',
        up: '혈액 폭발 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, R = HM.burst.r * s.meteorRadius, x = a.x, z = a.z;
          if (shows(h)) vb(h, 'hmBurst', R1(x), R1(z), R1(R), h.key);
          if (!h.auth) return;
          pay(h, HM.pay.s3);
          G.Enemies.later(HM.burst.t, () => {
            let n = 0;
            C.forEachTarget(x, z, R, (t) => { n++; C.damage(t, HM.burst.dmg * s.meteorMult * s.dmgMult, { kx: t.x - x, kz: t.z - z, knock: 4, source: 'skill', by: h }); bleed(h, t, HM.burst.bleed, 4); });
            if (n) h.heal(n * HM.burst.heal, false);
          });
        } },
    ],
    ult: { name: '혈월', icon: 'bloodmoon', desc: '붉은 달을 띄움: 6초 동안 14m 안의 모든 적이 출혈(초당 14)하고, 0.5초마다 10m 안의 가까운 적 넷에게서 피를 빨아들임(하나당 피해 26, 그 40%만큼 회복). 그동안 혈기가 가득 차고 스킬에 체력을 바치지 않음' },
    dealtK: (h) => (1 + HM.fury * (h.res || 0)) * (h.hmPactT > 0 ? HM.pact.dmg : 1),
    // the pact pierces; '피의 서약' makes cooldowns run faster while it lasts (its own aura)
    onShot: (h) => (h.hmPactT > 0 ? PACT_SHOT : null),
    aura: (o, h) => (h === o && o.hmPactT > 0 && cv(o, 'hmPact') ? PACT_AURA : null),
    // under the pact every blow drinks; '피의 군주': drops at full fury make them bleed
    onHitK(h, t, dealt, crit, killed, o) {
      const L = leechOf(h);
      if (L > 0 && dealt > 0 && h.hp < h.stats.maxHp) h.heal(dealt * L, true);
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
    reset(h) { h.hmPaid = 0; h.hmEbbT = 0; h.hmPactT = 0; for (const t of BLEED) if (t.bleedBy === h) BLEED.delete(t); },
    ultStart(h) {
      G.Net.vis('ultFx', 'bloodmage', R1(h.x), R1(h.z), h.key);
      G.Net.vis('hmMoon', uid(h), R1(h.ultT), h.key);
      h.ultTick = 0.3;
    },
    ultTick(h) {
      h.ultTick = HM.moon.every;
      if (!h.alive) return;
      const M = HM.moon, s = h.stats;
      C.forEachTarget(h.x, h.z, M.bleedR, (t) => bleed(h, t, M.bleed, 1));
      // the nearest few give up their blood
      const list = [];
      C.forEachTarget(h.x, h.z, M.r, (t) => list.push(t));
      list.sort((a, b) => U.dist2(a.x, a.z, h.x, h.z) - U.dist2(b.x, b.z, h.x, h.z));
      const pts = [];
      let got = 0;
      for (const t of list.slice(0, M.n)) {
        pts.push(R1(t.x), R1(t.z));
        got += C.damage(t, M.dmg * s.dmgMult, { canCrit: false, source: 'ult', cls: 'blood', by: h }) || 0;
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
      const pact = h.hmPactT > 0, r = pact ? 0.78 : 0.62, sp = pact ? 4.2 : 2;
      for (let i = 0; i < 3; i++) {
        const a = t * sp + (i / 3) * TAU;
        d[i].position.set(Math.cos(a) * r, 1.35 + Math.sin(t * 3 + i * 2) * 0.12, Math.sin(a) * r);
        d[i].scale.setScalar(1 + (h.res || 0) * 0.045);
      }
      if (pact && Math.random() < 0.35) G.FX.trail(h.x + U.rand(-0.5, 0.5), h.y + U.rand(0.3, 2), h.z + U.rand(-0.5, 0.5), HC, 0.4, 0.3, 2.4);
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
  // the blood moon over its caster, and the blood it draws
  SUM.moon = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      // (high up and behind its caster, toward the top of the screen: right over it, it veiled the
      // very enemies being shot at)
      s.ball = addM(g, geo('hmMoon', () => new THREE.SphereGeometry(1.5, 24, 16)), ownMat(s, addMat(0xff4a5a, 1.4, 0.7)), 0, 0, 0, false);
      s.halo = addM(g, geo('hmHalo', () => new THREE.RingGeometry(1.7, 2.5, 48)), ownMat(s, addMat(HC, 1.1, 0.28, THREE.DoubleSide)), 0, 0, 0, false);
      g.scale.setScalar(0.01);
      scene().add(g);
      G.Audio.play('drain');
    },
    update(s, dt, t, o) {
      const k = grow(s, 0.6, 0.6);
      s.mesh.scale.setScalar(Math.max(0.01, k));
      s.mesh.position.set(o.x, o.y + 9 + Math.sin(t * 1.5) * 0.3, o.z - 4.4);
      s.halo.lookAt(G.Render.camera.position);
      if (Math.random() < 0.6) G.FX.P.emit(o.x + U.rand(-1.2, 1.2), o.y + 7.8, o.z - 4.4 + U.rand(-1.2, 1.2), 0, -U.rand(3, 6), 0, 1.2, 0.3, 0.05, 2.4, 0.25, 0.3, 1, 0.3, 4);
      s.markT = (s.markT || 0) - dt;
      if (s.markT <= 0) { s.markT = 0.5; markBleed(o.x, o.z, HM.moon.bleedR, 1); }
    },
    end(s) { dropAll(s); },
  };
  V.hmMoon = (id, dur, key) => { CL.addSummon('moon', { id: String(id), owner: String(key), x: 0, z: 0, dur: U.clamp(+dur || 6, 1, 10) }); };
  V.hmDrain = (pts, key) => {
    const h = ownerOf(key);
    if (!h || !Array.isArray(pts)) return;
    const p = pts.slice(0, 16).map((v) => +v || 0);
    for (let i = 0; i + 1 < p.length; i += 2) {
      const x = p[i], z = p[i + 1], y = hy(x, z) + 1.1, d = Math.hypot(h.x - x, h.z - z) || 1;
      G.FX.lightning(x, y, z, h.x, h.y + 1.4, h.z, HC, 0.18, 0.2, 0.5);
      G.FX.burst(x, y, z, { count: 6, color: HC, intensity: 2.6, speed: [2, 6], life: [0.2, 0.4], size: [0.3, 0.03], dir: { x: (h.x - x) / d, y: 0.2, z: (h.z - z) / d }, cone: 0.3 });
    }
    if (near(h.x, h.z) > 0.4) G.Audio.play('drain');
  };

  // ======================================================================
  // 19. astrologer: one moon, kept in orbit, thrown, called back and traded places with
  // ======================================================================
  CL.order.push('astral');
  const SC = 0xffe08a, SB = 0xa8b4ff, MW = 0xe6ebff;
  // (2026-12-06: it used to set stars that shot by themselves, joined by burning lines: it played
  // like the engineer's turrets. Now everything turns on one moon that the player moves about.)
  // moon: round the astrologer at r m (w rad/s, y m up); whatever it touches takes dmg, each enemy
  //   once every `every` s. The gauge (월광, up to full): gBolt for each star bolt that hits, gMoon
  //   for each enemy the moon hits. Full, the moon swells (big ×) and hits fullK × as hard, and the
  //   next skill is the full-moon kind, which spends it
  // toss: thrown to the aim (up to range m, at v m/s), striking whatever it passes (dmg, once each
  //   way); there it holds `hold` s grinding what is within r (grind every `every` s), then comes
  //   back at `back` m/s. Pressed while the moon is away, it comes back at once (and the cooldown
  //   runs). Full: where it lands bursts (burst within burstR)
  // tide: everything within r of the moon is dragged in to it, hit and slowed (full: frozen)
  // leap: the astrologer trades places with the moon (with the moon at its side: a leap of len m
  //   toward the aim); moonlight bursts where it lands, and a moon traded with flies back through
  //   whatever stands between. Full: twice the burst, and a shield
  // eclipse: the ultimate. The moon swells into a black sun (k ×) swinging round at r (w rad/s),
  //   hitting each enemy every `every` s; everything within slowR is slowed; as it ends the diamond
  //   ring bursts within ringR, and the gauge is full
  // (first numbers: touch 12, toss 26 every 4 s, grind 10 every 0.4 s for 3 s, burst 55, leap 35, full
  // 1.5× and 0.2 a bolt: a wave went down in 14.0 s with no cards and 9.4 s with the mid ones, the
  // quickest of all; the others 16.7-20.4 and 10.9-12.9, the stars before it 17.9 and 11.1. And the
  // orbit, 2.4 m out, passed round the monsters at its feet without touching one: 2.0 m, a wider touch)
  const ST = (CL.ST = {
    moon: { r: 2.0, w: 3.4, y: 1.35, dmg: 8, every: 0.5, full: 8, big: 1.45, fullK: 1.4, gBolt: 0.14, gMoon: 0.2 },
    toss: { range: 14, v: 32, dmg: 16, hold: 2.5, r: 2.6, every: 0.5, grind: 5, back: 36, burst: 50, burstR: 4 },
    tide: { r: 6.5, dmg: 30, slow: 0.4, sdur: 2, stun: 1.2 },
    leap: { len: 8, r: 3.5, dmg: 30, shield: 30, sdur: 3 },
    eclipse: { r: 5.2, w: 4.4, k: 2.4, dmg: 40, every: 0.35, slowR: 9, slow: 0.35, ringR: 8, ring: 120, stun: 1 },
  });
  // (every machine keeps each astrologer's moon and moves it the same way: told by the same events)
  const moonOf = (h) => (h && h.stMoon && !h.stMoon.gone ? h.stMoon : null);
  const moonFor = (key) => moonOf(ownerOf(key));
  const away = (m) => m.mode === 'out' || m.mode === 'hold';
  const fullOf = (h) => (h.res || 0) >= ST.moon.full - 0.01;
  // (host) a full moon spent by a skill ('영원한 보름' keeps half of it)
  const spend = (h) => { if (h.auth) h.res = cv(h, 'stFull') ? ST.moon.full / 2 : 0; };
  // (host) moonlight gathered by a hit ('영원한 보름': half as much again; none in the eclipse)
  const glow = (h, n) => { if (!(h.ultT > 0)) CL.gain(h, n * (cv(h, 'stFull') ? 1.5 : 1)); };
  // where a leap or a trade of places started: carried in the cast itself, so the host and everyone
  // else draw it from the same spot. (A cast carries little: ang within ±10, ch within 0-1. A trade
  // turns ang, the way back to where it stood, by LEAP_SWAP; ch is the distance over 40 m.)
  const LEAP_SWAP = 6.5;
  function leapFrom(a) {
    const swap = (a.ang || 0) > 3.3, ang = swap ? a.ang - LEAP_SWAP : a.ang || 0, d = U.clamp(a.ch || 0, 0, 1) * 40, k = swap ? d : -d;
    return { swap, x: a.x + Math.cos(ang) * k, z: a.z + Math.sin(ang) * k };
  }
  const MOON_RECALL = { name: '달 불러들이기', icon: 'moonrecall' };
  def({
    id: 'astral', tier: 2, name: '점성술사', role: '달을 던지고 불러들이는 천체 술사', emblem: 'eclipse', css: '#9fa8ff', energy: SC, ultDur: 6,
    resource: { max: ST.moon.full, name: '월광' },
    viewKey: (h) => { const m = moonOf(h); return m && away(m) ? 1 : 0; },
    trait: { name: '달의 위상', desc: '달 하나가 곁을 돌며 닿는 적에게 피해 8을 줍니다(적마다 0.5초에 한 번). 별빛 탄이나 달이 적을 맞힐 때마다 월광이 차오르고(최대 8), 가득 차면 보름달: 달이 커져 1.4배로 아프게 때리고, 다음에 쓰는 스킬이 보름달의 힘으로 강해집니다(월광을 모두 씀).' },
    basic: { name: '별빛 탄', icon: 'sparkle', desc: '적 하나를 꿰뚫고 살짝 따라가는 별빛. 맞힐 때마다 월광이 차오름', spread: 0.1, sfx: 'shardShot' },
    stats(s) { s.maxHp = 95; s.dmg = 12; s.fireRate = 3.3; s.projSpeed = 30; s.projLife = 0.75; s.projSize = 0.95; s.pierce += 1; s.homing += 0.2; },
    skills: [
      { name: '달 던지기', icon: 'moonthrow', kind: 'place', cd: 6, range: ST.toss.range, ring: () => ST.toss.r,
        desc: '달을 정한 자리로 던짐: 날아가며 지나는 적에게 피해 16, 2.5초 동안 그 자리에 머물며 2.6m 안의 적을 갈아 냄(0.5초마다 피해 5), 그다음 돌아오며 다시 피해 16. 달이 나가 있을 때 다시 누르면 곧바로 불러들임(그때부터 대기시간이 돎). 보름달: 떨어진 자리가 터져 4m 안의 적에게 피해 50',
        up: '달 던지기 피해 <b>+45%</b>, 달 크기 <b>+10%</b>',
        // (the moon away: the slot shows that pressing it calls the moon back)
        view: (h) => { const m = moonOf(h); return m && away(m) ? MOON_RECALL : null; },
        use(h, a) {
          const m = moonOf(h);
          // (in the eclipse the moon keeps swinging round: nothing to throw)
          if (m && m.ecT > 0) { h.cd.s1 = 0.25; return; }
          // (the caster says which it is: on another machine the moon may be home a moment sooner)
          if (h.drive === 'input') a.ch = m && away(m) ? 1 : 0;
          if (a.ch > 0.5) { if (shows(h)) vb(h, 'stRecall', h.key); return; }
          // thrown: pressed again, it calls the moon back
          h.cd.s1 = 0.35;
          const full = fullOf(h);
          if (shows(h)) vb(h, 'stToss', R1(a.x), R1(a.z), full ? 1 : 0, h.key);
          if (full) spend(h);
        } },
      { name: '조석', icon: 'tide', kind: 'self', cd: 10,
        desc: '달이 있는 곳(곁이든 던져 둔 곳이든)으로 밀물이 몰려듦: 6.5m 안의 적을 달 쪽으로 끌어당기며 피해 30과 2초 동안 40% 둔화. 보름달: 둔화 대신 1.2초 동안 얼어붙음',
        up: '조석 대기시간 <b>-15%</b>, 둔화·빙결 <b>+0.5초</b>',
        use(h) {
          const m = moonOf(h), x = m ? m.x : h.x, z = m ? m.z : h.z, full = fullOf(h);
          if (shows(h)) vb(h, 'stTide', R1(x), R1(z), full ? 1 : 0, h.key);
          if (!h.auth) return;
          if (full) spend(h);
          const s = h.stats, T = ST.tide;
          C.forEachTarget(x, z, T.r, (t) => {
            // dragged in to the moon's edge (they end up heaped round it)
            const d = U.dist(t.x, t.z, x, z);
            if (t.pullTo && !t.isBoss && d > 1.6) { const k = (d - 1.4) / d; t.pullTo(t.x + (x - t.x) * k, t.z + (z - t.z) * k); }
            C.damage(t, T.dmg * s.dmgMult, { source: 'skill', by: h });
            if (full) stun(t, T.stun + extra(s)); else slow(t, T.slow, T.sdur + extra(s));
          });
        } },
      { name: '월면 도약', icon: 'moonleap', kind: 'aim', cd: 8, range: ST.leap.len, line: () => ({ len: ST.leap.len, w: 1.2 }),
        desc: '달과 자리를 바꿈(달이 곁에 있으면 조준한 쪽으로 8m 도약, 그동안 무적): 내려선 자리에 달빛이 터져 3.5m 안의 적에게 피해 30. 자리를 바꾼 달은 원래 자리에서 날아 돌아오며 길목의 적을 침. 보름달: 피해 두 배와 3초 동안 피해 30을 막는 보호막',
        up: '월면 도약 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, m = moonOf(h);
          if (h.drive === 'input') {
            const x0 = h.x, z0 = h.z;
            let p, swap = false;
            // the moon away (or still well on its way home): trade places with it
            if (m && (away(m) || (m.mode === 'back' && U.dist(m.x, m.z, x0, z0) > 4))) { p = freeSpot(m.x, m.z, 0.55); swap = true; }
            else { const [rx, rz] = reach(x0, z0, a.ang, ST.leap.len, 0.55); p = { x: rx, z: rz }; }
            const d = U.dist(x0, z0, p.x, p.z);
            if (d > 0.5) h.facing = Math.atan2(p.z - z0, p.x - x0);
            a.x = p.x; a.z = p.z;
            a.ang = swap ? Math.atan2(z0 - p.z, x0 - p.x) + LEAP_SWAP : Math.atan2(Math.sin(a.ang || 0), Math.cos(a.ang || 0));
            a.ch = Math.min(1, d / 40);
            h.x = p.x; h.z = p.z; h.vx = h.vz = 0;
            h.invuln = Math.max(h.invuln, 0.45);
          }
          const o = leapFrom(a), full = fullOf(h);
          if (shows(h)) vb(h, 'stLeap', R1(o.x), R1(o.z), R1(a.x), R1(a.z), o.swap ? 1 : 0, full ? 1 : 0, h.key);
          if (!h.auth) return;
          if (full) spend(h);
          const R = ST.leap.r * s.meteorRadius, k = full ? 2 : 1, x = a.x, z = a.z;
          C.forEachTarget(x, z, R, (t) => { const [kx, kz] = outward(t, x, z); C.damage(t, ST.leap.dmg * k * s.meteorMult * s.dmgMult, { kx, kz, knock: 8, source: 'skill', by: h }); });
          if (full) { h.shieldHp = Math.max(h.shieldHp || 0, ST.leap.shield); h.shieldT = Math.max(h.shieldT || 0, ST.leap.sdur); }
        } },
    ],
    ult: { name: '개기월식', icon: 'eclipse', desc: '6초 동안 달이 검은 해가 되어 부풀어 오름: 5.2m 둘레를 빠르게 돌며 닿는 적에게 피해 40(적마다 0.35초에 한 번), 9m 안의 적은 35% 느려짐. 끝날 때 다이아몬드 고리가 터져 8m 안의 적에게 피해 120과 1초 기절, 월광이 가득 참' },
    // (every machine) its moon, made when it is missing (a new run, a hero back on its feet)
    timers(h) { if (!moonOf(h)) h.stMoon = CL.addSummon('moon', { id: 'moon-' + h.key, owner: String(h.key), x: h.x, z: h.z, dur: Infinity }); },
    reset(h) { if (h.stMoon) h.stMoon.dead = true; h.stMoon = null; },
    onHitK(h, t, dealt, crit, killed, o) { if (o.source === 'bolt' && dealt > 0) glow(h, ST.moon.gBolt); },
    ultStart(h) {
      G.Net.vis('ultFx', 'astral', R1(h.x), R1(h.z), h.key);
      G.Net.vis('stEclipse', R1(h.ultT), h.key);
      h.ultTick = 0.1;
      // the diamond ring, as the eclipse ends
      G.Enemies.later(Math.max(0.5, h.ultT - 0.05), () => {
        if (!h.alive) return;
        const E = ST.eclipse, s = h.stats, x = h.x, z = h.z;
        G.Net.vis('stRing', R1(x), R1(z), h.key);
        C.forEachTarget(x, z, E.ringR, (t) => { const [kx, kz] = outward(t, x, z); C.damage(t, E.ring * s.dmgMult, { kx, kz, knock: 12, source: 'ult', by: h }); stun(t, E.stun); });
        h.res = ST.moon.full;
      });
    },
    // (the moon itself does the hitting: SUM.moon) the dark round it slows
    ultTick(h) {
      h.ultTick = 0.25;
      if (h.alive) C.forEachTarget(h.x, h.z, ST.eclipse.slowR, (t) => slow(t, ST.eclipse.slow, 0.45));
    },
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
      if (!r) return;
      r[0].rotation.set(Math.PI / 2 + Math.sin(t * 0.8) * 0.45, Math.sin(t * 0.5) * 0.3, t * 1.1);
      r[1].rotation.set(Math.PI / 2 + Math.cos(t * 0.7) * 0.55, Math.cos(t * 0.4) * 0.35, -t * 0.8);
    },
    // (in the eclipse) motes of gold and of night drifting up round it
    look(h) { if (Math.random() < 0.6) G.FX.trail(h.x + U.rand(-1.2, 1.2), h.y + U.rand(0.4, 2.8), h.z + U.rand(-1.2, 1.2), Math.random() < 0.5 ? SC : SB, 0.4, 0.5, 2.6); },
  });
  cards('astral', [
    UPD('stOrbit', '넓은 궤도', 'moonthrow', 'common', 2, (l) => `달이 도는 반지름 <b>+${0.5 * l}m</b>, 달이 닿는 피해 <b>+${25 * l}%</b>`, addStat('stOrbit', 1)),
    UPD('stTwin', '쌍둥이 달', 'twinmoon', 'epic', 1, () => '작은 달 하나가 <b>반대편</b>에서 함께 돎(닿는 피해 60%). 큰 달을 던져도 곁에 남아 지켜 줌', addStat('stTwin', 1)),
    UPD('stFull', '영원한 보름', 'fullmoon', 'legendary', 1, () => '월광이 <b>1.5배</b>로 차오르고, 보름달 스킬을 써도 월광이 <b>절반</b>만 줄어듦', addStat('stFull', 1)),
  ]);

  // ---- the moon (every machine moves and draws it; the host's does the hitting) ----
  // (host) its blows: a touch as it circles (each enemy once every `every` s), a strike as it flies
  // past (once each way), a grind while it holds
  function moonHits(s, o, dt, full, ecl) {
    const M = ST.moon, T = ST.toss, st = o.stats, R = 0.5 * s.k + 0.3, now = G.Game.time;
    if (s.mode === 'orbit') {
      const every = ecl ? ST.eclipse.every : M.every;
      const dmg = (ecl ? ST.eclipse.dmg : M.dmg * (full ? M.fullK : 1) * (1 + 0.25 * cv(o, 'stOrbit'))) * st.dmgMult;
      C.forEachTarget(s.x, s.z, R, (t) => {
        if (t.stMoonBy === o && now - t.stMoonAt < every) return;
        t.stMoonBy = o; t.stMoonAt = now;
        const [kx, kz] = outward(t, o.x, o.z);
        C.damage(t, dmg, { kx, kz, knock: ecl ? 7 : 3, source: ecl ? 'ult' : 'moon', cls: full || ecl ? 'star' : 'moon', by: o });
        if (!ecl) glow(o, M.gMoon);
        if (near(s.x, s.z) > 0.5) G.Audio.play('moonHit');
      });
    } else if (s.mode === 'hold') {
      s.grind -= dt;
      if (s.grind > 0) return;
      s.grind = T.every;
      let any = false;
      C.forEachTarget(s.x, s.z, T.r, (t) => { any = true; C.damage(t, T.grind * st.lanceMult * st.dmgMult, { canCrit: false, source: 'moon', cls: 'moon', by: o }); });
      if (any) { glow(o, M.gMoon); if (near(s.x, s.z) > 0.5) G.Audio.play('moonHit'); }
    } else {
      C.forEachTarget(s.x, s.z, R + 0.35, (t) => {
        if (s.hitL.has(t)) return;
        s.hitL.add(t);
        const [kx, kz] = outward(t, s.x, s.z);
        C.damage(t, T.dmg * st.lanceMult * st.dmgMult, { kx, kz, knock: 5, source: 'moon', by: o });
        glow(o, M.gMoon);
        if (near(s.x, s.z) > 0.5) G.Audio.play('moonHit');
      });
    }
  }
  // where it was thrown: a ring as it lands, and a full moon bursts
  function moonLand(s, o) {
    const y = hy(s.x, s.z);
    G.FX.ring(s.x, y + 0.25, s.z, 0.4, ST.toss.r, 0.3, s.burst ? SC : SB, 2.4);
    if (!s.burst) return;
    s.burst = false;
    const R = ST.toss.burstR, x = s.x, z = s.z;
    G.FX.explosion(x, y, z, R * 0.85, SC, 0.2 * near(x, z));
    G.FX.ring(x, y + 0.2, z, 0.5, R, 0.4, 0xfff4c0, 3);
    G.Audio.play('explode');
    if (!G.auth()) return;
    const st = o.stats;
    C.forEachTarget(x, z, R, (t) => { const [kx, kz] = outward(t, x, z); C.damage(t, ST.toss.burst * st.lanceMult * st.dmgMult, { kx, kz, knock: 9, source: 'skill', by: o }); });
  }
  // '쌍둥이 달': a small moon on the far side of the orbit that never leaves (60% of a touch)
  function moonTwin(s, o, tt, full, idle) {
    if (!cv(o, 'stTwin')) { if (s.twinG) s.twinG.visible = false; return; }
    if (!s.twinG) {
      const g = (s.twinG = new THREE.Group());
      addM(g, geo('stMoon', () => new THREE.SphereGeometry(0.5, 24, 16)), s.coreMat, 0, 0, 0);
      addM(g, geo('stHalo', () => new THREE.SphereGeometry(0.8, 16, 12)), s.haloMat, 0, 0, 0, false);
      g.scale.setScalar(0.6);
      scene().add(g);
    }
    const g = s.twinG, a = s.a + Math.PI, r = Math.max(1.7, s.rr * 0.75), x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
    g.visible = true;
    g.position.set(x, hy(x, z) + ST.moon.y + Math.sin(tt * 2.6) * 0.1, z);
    if (Math.random() < 0.2) G.FX.trail(x, g.position.y, z, full ? SC : SB, 0.22, 0.35, 2);
    if (idle || !G.auth()) return;
    const now = G.Game.time, dmg = ST.moon.dmg * 0.6 * (full ? ST.moon.fullK : 1) * (1 + 0.25 * cv(o, 'stOrbit')) * o.stats.dmgMult;
    C.forEachTarget(x, z, 0.45, (t) => {
      if (t.stTwinBy === o && now - t.stTwinAt < ST.moon.every) return;
      t.stTwinBy = o; t.stTwinAt = now;
      const [kx, kz] = outward(t, o.x, o.z);
      C.damage(t, dmg, { kx, kz, knock: 2, source: 'moon', cls: 'moon', by: o });
      glow(o, ST.moon.gMoon);
    });
  }
  SUM.moon = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      // a pale moon with dark seas, a soft halo, and a gold corona that shows when it is full (and
      // round the eclipse's black face)
      s.coreMat = ownMat(s, std(0xe2e6f6, { emissive: 0x8a94c8, emissiveIntensity: 0.5, roughness: 0.95, metalness: 0, flatShading: false }));
      s.core = addM(g, geo('stMoon', () => new THREE.SphereGeometry(0.5, 24, 16)), s.coreMat, 0, 0, 0);
      const sea = mat('stSea', () => std(0x6c7598, { roughness: 1, metalness: 0, flatShading: false }));
      for (const [x, y, z, r] of [[0.26, 0.18, 0.36, 0.16], [-0.22, -0.06, 0.42, 0.12], [0.08, 0.34, -0.32, 0.14], [-0.38, 0.22, -0.12, 0.1], [0.3, -0.3, -0.2, 0.12]]) {
        const k = 0.505 / Math.hypot(x, y, z);
        const c = addM(s.core, geo('stSeaD', () => new THREE.CircleGeometry(1, 12)), sea, x * k, y * k, z * k, false);
        c.scale.setScalar(r);
        c.lookAt(x * 2, y * 2, z * 2);
      }
      s.haloMat = ownMat(s, addMat(SB, 1.1, 0.2));
      s.halo = addM(g, geo('stHalo', () => new THREE.SphereGeometry(0.8, 16, 12)), s.haloMat, 0, 0, 0, false);
      s.corMat = ownMat(s, addMat(SC, 2.4, 0));
      s.corona = addM(g, geo('stCorona', () => new THREE.TorusGeometry(0.66, 0.06, 8, 48)), s.corMat, 0, 0, 0, false);
      s.corona.rotation.x = -1.0; // (turned to face the camera)
      s.twinG = null;
      s.mode = 'orbit'; s.a = Math.random() * TAU; s.rr = ST.moon.r; s.k = 1; s.ecT = 0; s.hold = 0; s.tx = s.x; s.tz = s.z; s.grind = 0; s.hitL = new Set(); s.burst = false;
      s.y = hy(s.x, s.z) + ST.moon.y;
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      G.FX.burst(s.x, s.y, s.z, { count: 14, color: MW, intensity: 2.4, speed: [2, 5], life: [0.2, 0.45], size: [0.35, 0.02] });
    },
    update(s, dt, tt, o, idle) {
      const M = ST.moon, E = ST.eclipse, T = ST.toss, st = o.stats;
      if (!o.alive) {
        s.mesh.visible = false;
        if (s.twinG) s.twinG.visible = false;
        s.mode = 'orbit'; s.x = o.x; s.z = o.z; s.ecT = 0;
        return;
      }
      s.mesh.visible = true;
      const full = fullOf(o);
      if (s.ecT > 0) s.ecT -= dt;
      const ecl = s.ecT > 0;
      // its orbit (wider and faster in the eclipse, wider with '넓은 궤도') and its size, eased in
      s.rr += ((ecl ? E.r : M.r + 0.5 * cv(o, 'stOrbit')) - s.rr) * Math.min(1, dt * 3);
      s.a += (ecl ? E.w : M.w) * dt;
      s.k += ((ecl ? E.k : full ? M.big : 1) * (0.9 + 0.1 * st.lanceWidth) - s.k) * Math.min(1, dt * 5);
      const ox = o.x + Math.cos(s.a) * s.rr, oz = o.z + Math.sin(s.a) * s.rr;
      let fly = false;
      if (s.mode === 'orbit') { s.x = ox; s.z = oz; }
      else if (s.mode === 'out') {
        const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz), step = T.v * dt;
        if (d <= step) { s.x = s.tx; s.z = s.tz; s.mode = 'hold'; s.hold = T.hold; s.grind = 0.1; moonLand(s, o); }
        else { s.x += (dx / d) * step; s.z += (dz / d) * step; fly = true; }
      } else if (s.mode === 'hold') {
        s.hold -= dt;
        if (s.hold <= 0) { s.mode = 'back'; s.hitL.clear(); }
      } else {
        // on its way home: to its place in the orbit
        const dx = ox - s.x, dz = oz - s.z, d = Math.hypot(dx, dz), step = T.back * (ecl ? 1.5 : 1) * dt;
        if (d <= Math.max(step, 0.5)) { s.mode = 'orbit'; s.x = ox; s.z = oz; }
        else { s.x += (dx / d) * step; s.z += (dz / d) * step; fly = true; }
      }
      // drawn: pale; full, bright and crowned in gold; eclipsed, black in a blazing corona
      s.y = hy(s.x, s.z) + (ecl ? 2.1 : M.y) + Math.sin(tt * 2.2 + s.a) * 0.12;
      s.mesh.position.set(s.x, s.y, s.z);
      s.mesh.scale.setScalar(Math.max(0.01, Math.min(1, s.t / 0.3)) * s.k);
      const hold = s.mode === 'hold';
      s.core.rotation.y += dt * (hold ? 6 : 0.7);
      s.core.rotation.x += dt * (hold ? 2 : 0.2);
      const cm = s.coreMat;
      if (ecl) { cm.color.setHex(0x16121e); cm.emissive.setHex(0x000000); }
      else { cm.color.setHex(0xe2e6f6); cm.emissive.setHex(full ? 0xd8c890 : 0x8a94c8); cm.emissiveIntensity = full ? 0.9 : 0.5; }
      s.corMat.opacity += ((ecl ? 1 : full ? 0.65 : 0) - s.corMat.opacity) * Math.min(1, dt * 6);
      s.haloMat.opacity = ecl ? 0.12 : full ? 0.32 : 0.2;
      s.corona.rotation.z += dt * (ecl ? 2.5 : 1);
      if (fly || ecl) { if (Math.random() < 0.9) G.FX.trail(s.x, s.y, s.z, full || ecl ? SC : MW, 0.5 * s.k, 0.3, 2.4); }
      else if (Math.random() < 0.25) G.FX.trail(s.x, s.y, s.z, full ? SC : SB, 0.3 * s.k, 0.4, 2);
      // grinding where it holds: motes whirling round it
      if (hold && Math.random() < 0.7) {
        const a = tt * 9 + Math.random() * 0.5, r = T.r * 0.85;
        G.FX.P.emit(s.x + Math.cos(a) * r, s.y - 0.7, s.z + Math.sin(a) * r, -Math.sin(a) * 5, 0.4, Math.cos(a) * 5, 0.3, 0.38, 0.05, 1.6, 1.8, 2.8, 1, 0, 0);
      }
      moonTwin(s, o, tt, full, idle);
      if (G.auth() && !idle) moonHits(s, o, dt, full, ecl);
    },
    end(s) {
      if (s.twinG) { scene().remove(s.twinG); s.twinG = null; }
      s.gone = true;
      dropAll(s);
    },
  };
  // (every machine) what the moon is told
  V.stToss = (x, z, full, key) => {
    const m = moonFor(key);
    if (!m || m.ecT > 0) return;
    const L = G.World.ARENA_R - 1.5;
    x = +x || 0; z = +z || 0;
    const d = Math.hypot(x, z);
    if (d > L) { x *= L / d; z *= L / d; }
    m.mode = 'out'; m.tx = x; m.tz = z; m.hitL.clear(); m.burst = +full === 1;
    const y = hy(m.x, m.z) + ST.moon.y;
    G.FX.burst(m.x, y, m.z, { count: 12, color: MW, intensity: 2.4, speed: [2, 6], life: [0.15, 0.35], size: [0.35, 0.02] });
    G.FX.telegraph({ shape: 'circle', x, z, r: ST.toss.r, dur: U.dist(m.x, m.z, x, z) / ST.toss.v + 0.05, color: m.burst ? SC : SB, k: 0.8 });
    if (near(m.x, m.z) > 0.3) G.Audio.play('moonThrow');
  };
  V.stRecall = (key) => {
    const m = moonFor(key);
    if (!m || !away(m)) return;
    m.mode = 'back'; m.hitL.clear();
    G.FX.ring(m.x, hy(m.x, m.z) + 0.3, m.z, 0.3, 2, 0.25, SB, 2.2);
    if (near(m.x, m.z) > 0.3) G.Audio.play('star');
  };
  V.stTide = (x, z, full, key) => {
    const m = moonFor(key);
    if (m) { x = m.x; z = m.z; } else { x = +x || 0; z = +z || 0; }
    const y = hy(x, z), R = ST.tide.r, big = +full === 1;
    // the sea drawn in from all round to the moon
    G.FX.ring(x, y + 0.3, z, R, 0.8, 0.5, big ? 0xcfe8ff : SB, 2.6);
    G.FX.ring(x, y + 0.6, z, R * 0.7, 0.6, 0.4, MW, 2);
    for (let i = 0; i < 46; i++) {
      const a = Math.random() * TAU, r = R * U.rand(0.75, 1.05), sp = r / 0.42;
      G.FX.P.emit(x + Math.cos(a) * r, y + U.rand(0.2, 1.2), z + Math.sin(a) * r, -Math.cos(a) * sp, U.rand(0, 1.5), -Math.sin(a) * sp, 0.42, 0.45, 0.08, 1.3, 1.9, 2.8, 1, 0, 0);
    }
    if (big) { G.FX.burst(x, y + 1, z, { count: 30, color: 0xdff4ff, intensity: 2.8, speed: [3, 8], life: [0.4, 0.8], size: [0.4, 0.05] }); G.Audio.play('freeze'); }
    G.Audio.play('tide');
    if (mine(key)) G.Render.shake(0.12);
  };
  V.stLeap = (x0, z0, x1, z1, swap, full, key) => {
    x0 = +x0 || 0; z0 = +z0 || 0; x1 = +x1 || 0; z1 = +z1 || 0;
    const y0 = hy(x0, z0), y1 = hy(x1, z1), big = +full === 1, R = ST.leap.r;
    // a streak of moonlight from where it was to where it lands, and a burst there
    const n = Math.max(2, Math.min(40, Math.round(U.dist(x0, z0, x1, z1) * 2)));
    for (let i = 0; i <= n; i++) { const f = i / n; G.FX.trail(U.lerp(x0, x1, f), U.lerp(y0, y1, f) + 1.2, U.lerp(z0, z1, f), MW, 0.6, 0.35, 2.6); }
    G.FX.ring(x1, y1 + 0.25, z1, 0.4, R, 0.35, big ? SC : MW, 2.8);
    G.FX.burst(x1, y1 + 1, z1, { count: big ? 40 : 24, color: big ? SC : MW, intensity: 2.8, speed: [3, 9], life: [0.2, 0.5], size: [0.4, 0.03] });
    if (big) G.FX.explosion(x1, y1, z1, R, SC, 0.15 * near(x1, z1));
    // traded places: the moon is where the astrologer stood, and flies home to it
    const m = moonFor(key);
    if (m && +swap === 1) {
      m.x = x0; m.z = z0; m.mode = 'back'; m.hitL.clear();
      G.FX.burst(x0, y0 + 1.3, z0, { count: 14, color: SB, intensity: 2.4, speed: [2, 5], life: [0.2, 0.4], size: [0.35, 0.02] });
    }
    G.Audio.play('moonLeap');
    if (mine(key)) G.Render.shake(big ? 0.25 : 0.12);
  };
  V.stEclipse = (dur, key) => {
    const m = moonFor(key), h = ownerOf(key);
    if (m) { m.ecT = U.clamp(+dur || 6, 1, 12); if (m.mode !== 'orbit') { m.mode = 'back'; m.hitL.clear(); } }
    if (!h) return;
    const y = hy(h.x, h.z);
    G.FX.ring(h.x, y + 0.3, h.z, 1, ST.eclipse.slowR, 0.7, SB, 2.2);
    G.FX.burst(h.x, y + 2, h.z, { count: 40, color: SC, intensity: 2.6, speed: [4, 10], life: [0.4, 0.8], size: [0.5, 0.04], drag: 2 });
    G.Audio.play('eclipse');
  };
  V.stRing = (x, z, key) => {
    x = +x || 0; z = +z || 0;
    const y = hy(x, z), R = ST.eclipse.ringR;
    G.FX.explosion(x, y, z, R * 0.7, 0xfff6d8, 0.45 * near(x, z));
    G.FX.ring(x, y + 0.3, z, 1, R, 0.5, SC, 3);
    G.FX.ring(x, y + 1.2, z, 0.5, R * 0.8, 0.4, 0xffffff, 2.6);
    G.FX.pillar(x, z, SC, 70, 14);
    G.Render.flash(x, y + 2, z, 0xfff0c0, 200, 0.45, 26);
    G.Audio.play('supernova'); G.Audio.play('explode', { big: true });
    if (mine(key)) { G.Render.shake(0.5); G.Game.hitstop(0.06); }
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
