// ============================================================
// SHARDFALL - classes: the ten heroes. Solo plays whichever one was picked; in co-op every player
// takes a different one. Each has a trait, a basic attack, three skills (right click / Q / E) and an
// ultimate (R), and its own way of playing:
//   shard mage   beam, nova, meteor            guardian    raised shield, thrown shield, banner
//   falconer     drawn bow, snare, hawk        pyromancer  flamethrower, fire dash, combustion
//   cleric       healing beam, shields, spring berserker   whirlwind, leap, war cry
//   engineer     turrets, mines, EMP           assassin    shadow step, stealth, death mark
//   chronomancer slow field, rewind, haste     gunslinger  six-shooter, fanning, roll, lasso
//
// How a skill runs (hero.js reads the input): the caster's machine runs use() at once (movement,
// its own copy of the visuals) and so does the host when the cast reaches it (the damage).
// Visuals go through G.Net.visBy, so the caster sees its own copy and everyone else the host's.
// What stays on the field (turrets, traps, the hawk, banners, fields, domes) is made by those
// visual events on every machine; its damage is dealt only where G.auth() is true.
// ============================================================
(() => {
  const G = window.G, U = G.U, C = G.Combat, HS = G.Heroes;
  const R1 = U.r1, R2 = U.r2, TAU = U.TAU;
  const CL = (G.Classes = {
    order: ['shard', 'guardian', 'ranger', 'pyro', 'cleric', 'berserker', 'engineer', 'assassin', 'chrono', 'gunslinger'],
    list: {}, zones: [], summons: [], decoys: [], traps: [], mines: [], dmarks: [], marks: new Map(), stopT: 0,
  });
  // how each kind of skill is used, for the lobby card: [desktop, phone]
  CL.HOW = {
    charge: ['누르고 모았다가 떼기', '눌러 모으고 끌어서 조준, 떼면 발사'],
    channel: ['누르고 있는 동안', '누르는 동안 유지, 끌어서 조준'],
    aim: ['조준한 쪽으로 바로', '끌어서 방향을 정하고 떼기'],
    place: ['커서 자리에 바로', '끌어서 자리를 정하고 떼기'],
    self: ['누르면 바로', '누르면 바로'],
  };
  const def = (o) => {
    o.names = { s1: o.skills[0].name, s2: o.skills[1].name, s3: o.skills[2].name, ult: o.ult.name };
    o.skills.forEach((s, i) => { s.slot = i + 1; });
    CL.list[o.id] = o;
    return o;
  };
  CL.get = (id) => CL.list[id] || CL.list.shard;
  CL.valid = (id) => Object.prototype.hasOwnProperty.call(CL.list, id);

  // ---------------- helpers ----------------
  const scene = () => G.Render.scene;
  const hy = (x, z) => G.World.heightAt(x, z);
  const vb = (h, name, ...a) => G.Net.visBy(h.key, name, ...a);
  const shows = (h) => h.drive === 'input' || h.auth; // the caster's copy and the host's (relayed to the rest)
  const mine = (key) => !!G.Player && key === G.Player.key;
  const near = (x, z) => { const P = G.Player; return P ? U.clamp(1.25 - U.dist(x, z, P.x, P.z) / 28, 0.12, 1) : 1; };
  const extra = (s) => Math.max(0, s.freezeDur - 1.3); // '... 숙련' cards lengthen every Q effect
  const eid = (t) => (t.isBoss ? -1 : t.id);
  const sid = (h, i, q) => h.slot + '-' + i + '-' + q; // the same on every machine
  const stun = (t, d) => { if (t.applyStatus) t.applyStatus('freeze', 1, d); };
  const slow = (t, k, d) => { if (t.applyStatus) t.applyStatus('slow', k, d); };
  const lost = (h) => U.clamp(1 - h.hp / Math.max(1, h.stats.maxHp), 0, 1);
  const hpFrac = (t) => (t.boss ? t.boss.hp / Math.max(1, t.boss.maxHp) : t.hp / Math.max(1, t.maxHp));
  // within a sweep in front: close enough, or any of its body inside the arc (2026-12-12: only its
  // middle counted, so a big brute half inside a swing was missed)
  const inCone = (h, t, ang, half) => {
    const d2 = U.dist2(h.x, h.z, t.x, t.z);
    if (d2 < 2.25) return true;
    const d = Math.sqrt(d2), widen = t.r ? Math.asin(Math.min(1, t.r / d)) : 0;
    return Math.abs(U.angleDiff(ang, Math.atan2(t.z - h.z, t.x - h.x))) <= half + widen;
  };
  // the last free spot on the way from (x0, z0) toward ang, at most len away
  function reach(x0, z0, ang, len, r = 0.55) {
    const dx = Math.cos(ang), dz = Math.sin(ang);
    let bx = x0, bz = z0;
    for (let d = 0.5; d <= len + 1e-6; d += 0.5) {
      const x = x0 + dx * d, z = z0 + dz * d;
      if (!G.World.isFree(x, z, r)) break;
      bx = x; bz = z;
    }
    return [bx, bz];
  }
  const freeSpot = (x, z, r = 0.7) => { const p = { x, z }; G.World.resolve(p, r); return p; };
  // where an ultimate lands: the aim point (every machine knows each hero's aim), no further than
  // R and no nearer than min; on open ground
  function ultSpot(h, R, min = 0) {
    let x = h.aimX, z = h.aimZ;
    if (!Number.isFinite(x + z)) { x = h.x + Math.cos(h.facing) * 6; z = h.z + Math.sin(h.facing) * 6; }
    const d = U.dist(h.x, h.z, x, z), a = d > 0.01 ? Math.atan2(z - h.z, x - h.x) : h.facing;
    if (d > R) { x = h.x + Math.cos(a) * R; z = h.z + Math.sin(a) * R; }
    else if (d < min) { x = h.x + Math.cos(a) * min; z = h.z + Math.sin(a) * min; }
    return freeSpot(x, z, 0.5);
  }
  // (hero.js: an ultimate held on R shows this very spot before it is let go)
  CL.ultSpotOf = ultSpot;
  // a name for one ultimate's summons, made by the host and sent to everyone
  const uid = (h) => h.slot + '-u-' + (h.ultN = (h.ultN || 0) + 1);
  const ownerKey = (s) => HS.get(s.owner);
  // a mark above an enemy that every machine can see (kind 1 falconer, 2 death mark, 3 dead eye)
  function markEnemy(t, dur, kind = 1) {
    const now = G.Game.time;
    if (kind === 1) {
      t.markUntil = Math.max(t.markUntil || 0, now + dur);
      if ((t.markSent || 0) > now + dur - 1) return; // already showing
      t.markSent = now + dur;
    }
    G.Net.vis('mark', eid(t), R1(dur), kind);
  }
  CL.mark = markEnemy;
  // a character's own cards (upgrades.js UP.addClassCards): each one keeps its level in a stat of
  // its own, read here with cv (0 without the card)
  const UPD = G.Upgrades.D;
  const cards = (cls, list) => G.Upgrades.addClassCards(cls, list);
  const cv = (h, k) => (h && h.stats && h.stats[k]) || 0;
  const addStat = (k, n) => (s) => { s[k] = (s[k] || 0) + n; };
  // the thickest crowd near a spot: the enemy within R of (x, z) with the most others within r of it
  function densest(x, z, R, r) {
    const list = [];
    C.forEachTarget(x, z, R, (q) => list.push(q));
    let best = null, bn = -1;
    for (const q of list) {
      let n = 0;
      for (const e of list) if (U.dist2(e.x, e.z, q.x, q.z) < r * r) n++;
      if (n > bn) { bn = n; best = q; }
    }
    return best;
  }
  const strongestNear = (x, z, r) => {
    let best = null, bk = -1;
    C.forEachTarget(x, z, r, (q) => { const v = (q.isBoss ? 1e7 : 0) + (q.elite ? 1e5 : 0) + (q.hp || 0); if (v > bk) { bk = v; best = q; } });
    return best;
  };
  // visual timers on every machine (host timers live in G.Enemies.later)
  const fxq = [];
  const later = (t, fn) => fxq.push({ t, fn });

  // ---------------- shared meshes ----------------
  const MAT = {}, GEO = {};
  const mat = (k, f) => MAT[k] || (MAT[k] = f());
  const geo = (k, f) => GEO[k] || (GEO[k] = f());
  const std = (color, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.5, metalness: 0.35, flatShading: true }, o));
  const glowM = (color, k = 2.4, o = {}) => new THREE.MeshBasicMaterial(Object.assign({ color: U.hdr(color, k) }, o));
  const addM = (g, gm, m, x = 0, y = 0, z = 0, shadow = true) => { const me = new THREE.Mesh(gm, m); me.position.set(x, y, z); me.castShadow = shadow; g.add(me); return me; };
  const face = (o, ang) => { o.rotation.y = Math.PI / 2 - ang; }; // our meshes look down +z
  function hawkGroup(scale = 1) {
    const g = new THREE.Group();
    const brown = mat('hkBrown', () => std(0x6a4a32, { roughness: 0.8, metalness: 0 }));
    addM(g, geo('hkBody', () => new THREE.SphereGeometry(0.22, 8, 6).scale(1, 0.8, 1.7)), brown, 0, 0, 0, false);
    addM(g, geo('hkHead', () => new THREE.SphereGeometry(0.13, 8, 6)), mat('hkWhite', () => std(0xeee6d6, { roughness: 0.7, metalness: 0 })), 0, 0.1, 0.3, false);
    addM(g, geo('hkBeak', () => new THREE.ConeGeometry(0.05, 0.15, 5).rotateX(Math.PI / 2)), mat('hkGold', () => std(0xe8a530)), 0, 0.08, 0.45, false);
    const wingGeo = geo('hkWing', () => new THREE.BoxGeometry(0.6, 0.03, 0.28).translate(0.3, 0, 0));
    const wL = addM(g, wingGeo, brown, 0.08, 0.05, 0, false);
    const wR = addM(g, wingGeo, brown, -0.08, 0.05, 0, false);
    wR.scale.x = -1;
    addM(g, geo('hkTail', () => new THREE.BoxGeometry(0.22, 0.03, 0.32).translate(0, 0, -0.16)), brown, 0, 0, -0.3, false);
    g.scale.setScalar(scale);
    g.userData.wL = wL; g.userData.wR = wR;
    return g;
  }
  const flap = (g, t, k = 1) => { g.userData.wL.rotation.z = Math.sin(t) * 0.75 * k; g.userData.wR.rotation.z = -Math.sin(t) * 0.75 * k; };

  // ================= the ten =================
  // (a melee basic attack also changes which level-up cards come up: upgrades.js UP.fits)

  // ---------- 1. shard mage: the solo hero ----------
  def({
    id: 'shard', tier: 1, name: '파편술사', role: '만능 마법사', emblem: 'shard', css: '#8fb3f0', energy: null, ultDur: 6,
    trait: { name: '마력 순환', desc: '스킬을 쓰면 2초 동안 공격 속도가 40% 빨라집니다.' },
    basic: { name: '파편탄', icon: 'shard', desc: '빠르게 연사하는 마력 파편' },
    stats(s) { s.dmg = 12; },
    skills: [
      { name: '파편 창', icon: 'spear', kind: 'charge', cd: 3.2, desc: '오래 모을수록 굵고 아파지는, 지형을 뚫는 관통 광선',
        line: (ch, s) => ({ len: 28, w: (0.15 + ch * 1.2) * s.lanceWidth }),
        use(h, a) { h.facing = a.ang; h.fireLance(a.ch); } },
      { name: '서리 노바', icon: 'snow', kind: 'self', cd: 9, desc: '주변 7.5m의 적을 얼리고 밀어냄', use(h) { h.nova(); } },
      { name: '운석', icon: 'meteor', kind: 'place', cd: 12, range: 22, ring: (s) => 5 * s.meteorRadius, desc: '정한 자리에 떨어져 불바다를 남김',
        use(h, a) {
          if (!h.auth) return;
          h.castMeteor(a.x, a.z);
          // '쌍둥이 운석': a second one on the thickest crowd near the first (or on the same spot)
          if (cv(h, 'shTwin')) G.Enemies.later(0.5, () => { const q = densest(a.x, a.z, 9, 3); h.castMeteor(q ? q.x : a.x, q ? q.z : a.z, 0.7); });
        } },
    ],
    ult: { name: '파편 강림', icon: 'crystal', desc: '조준한 곳에 하늘에서 거대한 마력 수정을 떨어뜨림: 6.5m 안의 적에게 큰 피해와 1.2초 빙결. 수정은 5초 동안 땅에 박혀 주변 적에게 파편을 쏘아대고, 마지막에 산산이 부서지며 폭발' },
    // '끝없는 순환' lengthens the surge and makes it faster
    onSkill(h) { h.surgeT = 2 + 0.7 * cv(h, 'shSurge'); },
    rateK: (h) => (h.surgeT > 0 ? 1.4 + 0.05 * cv(h, 'shSurge') : 1),
    ultStart(h) {
      const p = ultSpot(h, 18, 3);
      G.Net.vis('ultFx', 'shard', R1(h.x), R1(h.z), h.key);
      G.Net.vis('shCrystal', uid(h), R1(p.x), R1(p.z), 6, h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    look(h) { if (Math.random() < 0.5) G.FX.trail(h.x + U.rand(-0.8, 0.8), h.y + U.rand(0.2, 2), h.z + U.rand(-0.8, 0.8), 0x9fd0ff, 0.5, 0.5, 2.2); },
  });
  cards('shard', [
    UPD('shSurge', '끝없는 순환', 'rune', 'common', 3, (l) => `마력 순환이 <b>${(2 + 0.7 * l).toFixed(1)}초</b> 동안 이어지고, 그동안 공격 속도 <b>+${40 + 5 * l}%</b>`, addStat('shSurge', 1)),
    UPD('shShards', '얼음 파편', 'ice', 'epic', 2, (l) => `서리 노바가 얼음 파편 <b>${4 + 4 * l}개</b>를 흩뿌림: 하나당 피해 18, 적 둘을 꿰뚫음`, addStat('shShards', 1)),
    UPD('shTwin', '쌍둥이 운석', 'meteor', 'legendary', 1, () => '운석 뒤로, 둘레에서 적이 가장 많은 곳에 운석이 <b>하나 더</b> 떨어짐(피해 70%)', addStat('shTwin', 1)),
  ]);
  // '얼음 파편': every machine throws the nova's shards out (the host's are the real ones)
  const baseNova = G.Vis.nova;
  G.Vis.nova = (x, z, key) => {
    baseNova(x, z, key);
    const h = HS.get(String(key)), n = cv(h, 'shShards');
    if (!h || !n) return;
    const s = h.stats, k = 4 + 4 * n, y = hy(x, z) + 1.2;
    for (let i = 0; i < k; i++) {
      const a = (i / k) * TAU + 0.2;
      G.Proj.spawnPlayer({ x: x + Math.cos(a) * 0.8, z: z + Math.sin(a) * 0.8, y, angle: a, speed: 30, life: 0.42, dmg: 18 * s.dmgMult, size: 0.95, pierce: 2,
        color: 0xbfe4ff, source: 'skill', procs: true, by: h, cos: !G.auth() });
    }
  };

  // ---------- 2. guardian: holds the line ----------
  // its ultimate: a leap of up to `leap` m (leapT s, unhurt in the air), the blow that raises the
  // fortress (r, blow), the walls ringing with every hammer swing inside (ring × the swing to
  // whatever is within ringIn inside to ringOut outside the wall), and the collapse (fall)
  // (a boss is too big to throw out: shut in with the guardian, the walls' light burns it, bossBurn
  // every half second and slowed, and the ringing reaches it wherever it stands inside)
  const GD = (CL.GD = { leap: 10, leapT: 0.5, r: 7.5, blow: 110, ring: 0.5, ringIn: 1.6, ringOut: 1.6, fall: 160, bossBurn: 18, bossSlow: 0.4 });
  const myFort = (h) => { for (const s of CL.summons) if (s.kind === 'fort' && !s.dead && !s.fell && s.owner === String(h.key)) return s; return null; };
  def({
    id: 'guardian', tier: 2, name: '수호기사', role: '방패로 동료를 지키는 탱커', emblem: 'shield', css: '#f6d27a', energy: 0xffd98a, ultDur: 5.5, orb: false, size: 1.04,
    trait: { name: '불굴', desc: '받는 피해가 20% 줄고, 6m 안의 동료도 받는 피해가 10% 줄어듭니다.' },
    basic: { name: '성광 망치', icon: 'hammer', desc: '앞쪽을 크게 휘둘러 맞은 적을 모두 밀쳐내는 근접 공격', melee: { r: 3.6, arc: 2.1 }, knock: 9, sfx: 'swingHeavy' },
    // (the hammer was 30 and dealt 86–90% of the guardian's damage; −20% on request, 2026-11-30)
    stats(s) { s.maxHp = 160; s.armor += 5; s.speed *= 0.92; s.dmg = 24; s.fireRate = 2.1; },
    skills: [
      { name: '방패 세우기', icon: 'shield', kind: 'channel', cd: 6, max: 4, moveK: 0.55, defensive: true,
        desc: '누르는 동안 앞쪽에서 오는 적 탄을 모두 막고 정면 피해를 80% 줄임. 떼면 막아 낸 만큼 강해지는 방패 강타(앞 7m, 1초 기절)',
        up: '방패 강타 피해 <b>+45%</b>, 거리 <b>+20%</b>' },
      { name: '방패 던지기', icon: 'disc', kind: 'aim', cd: 8, range: 16, line: () => ({ len: 16, w: 1.4 }),
        desc: '방패를 던져 적 사이를 최대 5번 튕기며 맞은 적을 1초 기절시키고 돌아옴',
        up: '방패 던지기 대기시간 <b>-15%</b>, 기절 <b>+0.3초</b>',
        use(h, a) {
          const ch = throwChain(h, a.ang);
          if (shows(h)) vb(h, 'gdThrow', ch.pts.map(R1), h.key);
          if (!h.auth) return;
          const s = h.stats, d = 1 + extra(s) * 0.6, up = cv(h, 'gdBounce') ? 0.1 : 0;
          ch.targets.forEach((t, k) => G.Enemies.later(0.08 + k * 0.13, () => {
            if (!t.alive) return;
            C.damage(t, 60 * s.dmgMult * (1 + up * k), { kx: t.x - h.x, kz: t.z - h.z, knock: 6, source: 'skill', by: h });
            stun(t, d);
          }));
        } },
      { name: '도발의 깃발', icon: 'flag', kind: 'place', cd: 15, range: 12, tap: 'feet', ring: (s) => 9 * s.meteorRadius,
        desc: '깃발을 꽂아 6초 동안 9m 안의 적(보스 제외)이 깃발만 노리게 함. 깃발 곁 5m 동료는 받는 피해 25% 감소',
        up: '깃발 체력 <b>+40%</b>, 끄는 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, p = freeSpot(a.x, a.z, 0.6), r = 9 * s.meteorRadius, id = sid(h, 3, a.q);
          if (shows(h)) vb(h, 'gdBanner', id, R1(p.x), R1(p.z), R1(r), 6, h.key);
          if (!h.auth) return;
          CL.decoys.push({
            kind: 'banner', id, x: p.x, z: p.z, y: hy(p.x, p.z), r, t: 6, hp: 300 * s.meteorMult, alive: true, vx: 0, vz: 0, isDecoy: true, stealthT: 0, by: h,
            takeDamage(n) {
              this.hp -= n;
              G.FX.spark(this.x, this.y + 1.6, this.z, 0xffd98a, 4, 4);
              if (this.hp <= 0 && this.alive) { this.alive = false; G.Net.vis('sumEnd', this.id, 1); }
              return true;
            },
          });
        } },
    ],
    ult: { name: '성채 강림', icon: 'castle', desc: '조준한 곳(10m 안)으로 뛰어올라 망치로 땅을 내려쳐 7.5m 안의 적을 날려 보내고(피해 110, 1.2초 기절), 그 자리에 5초 동안 황금 성벽을 둘러 세움: 적은 성 안으로 들어오지 못하고 적 탄은 성벽에 막힘. 안의 동료는 받는 피해 40% 감소와 회복. 성 안에서 망치를 휘두를 때마다 성벽이 울려 성벽에 붙은 적 모두가 그 절반의 피해를 입음. 밀려나지 않는 보스는 성 안에 갇혀 성벽의 빛에 타며 느려짐. 끝나면 성벽이 바깥으로 무너지며 깔아뭉갬(피해 160, 1초 기절)' },
    chanStart(h) { h.bStore = 0; if (shows(h)) vb(h, 'gdRaise', R1(h.x), R1(h.z), h.key); },
    chanEnd(h, i, cancel) {
      if (cancel) return;
      const s = h.stats, a = h.facing, range = 7 * (0.9 + 0.1 * s.lanceWidth), store = Math.min(360, h.bStore || 0);
      if (shows(h)) vb(h, 'gdBash', R1(h.x), R1(h.z), R2(a), R1(range), store > 30 ? 1 : 0, h.key);
      h.bStore = 0;
      if (!h.auth) return;
      const dmg = (60 + store * 1.6) * s.lanceMult * s.dmgMult * (1 + cv(h, 'gdBash'));
      C.forEachTarget(h.x, h.z, range, (t) => {
        if (!inCone(h, t, a, 0.75)) return;
        C.damage(t, dmg, { kx: Math.cos(a), kz: Math.sin(a), knock: 14, source: 'skill', by: h });
        stun(t, 1);
      });
    },
    ultStart(h) {
      const x0 = h.x, z0 = h.z, p = ultSpot(h, GD.leap), far = U.dist(x0, z0, p.x, p.z) > 1.2, id = uid(h);
      G.Net.vis('ultFx', 'guardian', R1(h.x), R1(h.z), h.key);
      // up and over to where it aims (a step away or less: the hammer just comes down where it stands)
      if (far) G.Net.vis('gdLeap', R1(x0), R1(z0), R1(p.x), R1(p.z), GD.leapT, h.key);
      G.Enemies.later(far ? GD.leapT : 0, () => {
        if (!h.alive) return;
        const s = h.stats;
        G.Net.vis('gdFort', id, R1(p.x), R1(p.z), GD.r, 5, h.key);
        // the blow that raises it throws everything out past the walls
        C.forEachTarget(p.x, p.z, GD.r, (t) => {
          const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz) || 1;
          C.damage(t, GD.blow * s.dmgMult, { kx: dx / d, kz: dz / d, knock: 20, source: 'ult', by: h });
          stun(t, 1.2);
        });
      });
    },
    ultTick(h) { h.ultTick = 1; },
    // (host) a swing inside its own fortress rings the walls: whatever is pressed against them takes
    // half the blow and is shoved off
    onSwing(h) {
      if (!(h.ultT > 0)) return;
      const f = myFort(h);
      if (!f || U.dist2(f.x, f.z, h.x, h.z) > f.r * f.r) return;
      const s = h.stats, n = Math.max(1, s.projCount) + (s.sweep || 0), dmg = s.dmg * s.dmgMult * (1 + 0.2 * (n - 1)) * GD.ring;
      G.Net.vis('gdRing', f.id);
      C.forEachTarget(f.x, f.z, f.r + GD.ringOut, (q) => {
        if (!q.isBoss && U.dist(q.x, q.z, f.x, f.z) < f.r - GD.ringIn) return;
        const [kx, kz] = outward(q, f.x, f.z);
        C.damage(q, dmg, { kx, kz, knock: 5, source: 'ult', by: h });
      });
    },
    // '불굴의 성벽' (host): the hit that would take it under 30% raises the wall first; for 3 s it
    // takes a tenth, and allies within 6 m half (CL.takenMult)
    takenK(h, sx, sz, amount) {
      const now = G.Game.time;
      if (cv(h, 'gdHold') && now >= (h.holdReady || 0) && h.hp - (amount || 0) < h.stats.maxHp * 0.3) {
        h.holdUntil = now + 3; h.holdReady = now + 40;
        G.Net.vis('gdHold', h.key);
      }
      return now < (h.holdUntil || 0) ? 0.1 : 1;
    },
    reset(h) { h.holdUntil = 0; h.holdReady = 0; },
    model(h, add, M) {
      add(new THREE.SphereGeometry(0.29, 14, 10), M.steel, 0, 1.8, 0).scale.set(1, 1.05, 1.05);
      add(new THREE.BoxGeometry(0.06, 0.26, 0.46), M.gold, 0, 2.06, 0.02);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.3, 0.12, 0.42), M.steel, sx * 0.42, 1.6, 0).rotation.z = sx * -0.35;
      const sh = add(new THREE.CylinderGeometry(0.46, 0.46, 0.08, 6), M.steel, -0.56, 1.06, -0.22);
      sh.rotation.set(Math.PI / 2, 0, Math.PI / 2 + 0.25);
      const boss = add(new THREE.CylinderGeometry(0.15, 0.15, 0.1, 10), M.gold, -0.6, 1.06, -0.24);
      boss.rotation.set(Math.PI / 2, 0, Math.PI / 2 + 0.25);
      // the hammer
      add(new THREE.CylinderGeometry(0.045, 0.05, 1.1, 6), M.dark, 0.52, 1.05, -0.05).rotation.x = 0.35;
      add(new THREE.BoxGeometry(0.42, 0.26, 0.26), M.gold, 0.52, 1.56, -0.24).rotation.x = 0.35;
      // the raised shield: a wall of light in front, shown while blocking
      const arc = add(new THREE.CylinderGeometry(1.45, 1.45, 2.0, 18, 1, true, Math.PI - 1.05, 2.1), new THREE.MeshBasicMaterial({ color: U.hdr(0xffd98a, 1.6), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 1.0, 0);
      arc.castShadow = false; arc.visible = false;
      h.parts.arc = arc;
    },
    anim(h, dt, t) {
      const a = h.parts.arc;
      if (!a) return;
      a.visible = h.chan === 1;
      if (a.visible) a.material.opacity = 0.28 + Math.sin(t * 9) * 0.08 + Math.min(0.25, (h.bStore || 0) / 600);
    },
    look(h) {
      if (Math.random() < 0.5) {
        const a = Math.random() * TAU;
        G.FX.P.emit(h.x + Math.cos(a) * 1.2, h.y + 0.3, h.z + Math.sin(a) * 1.2, 0, U.rand(1, 3), 0, 0.6, 0.4, 0.02, 2.6, 2.2, 1.2, 1, 0.5, 0);
      }
    },
  });
  cards('guardian', [
    UPD('gdBash', '두꺼운 방패', 'shield', 'common', 3, (l) => `방어력 <b>+2</b>, 방패 강타 피해 <b>+${20 * l}%</b>`, (s) => { s.armor += 2; s.gdBash = (s.gdBash || 0) + 0.2; }),
    UPD('gdBounce', '되돌아오는 방패', 'disc', 'epic', 2, (l) => `방패 던지기가 <b>${5 + 2 * l}번</b>까지 튕기고, 한 번 튕길 때마다 피해 <b>+10%</b>`, addStat('gdBounce', 1)),
    UPD('gdHold', '불굴의 성벽', 'castle', 'legendary', 1, () => '체력이 30% 아래로 떨어지면 3초 동안 받는 피해 <b>-90%</b>, 곁의 동료 -50% (40초마다)', addStat('gdHold', 1)),
  ]);
  // the wall going up: a pillar of gold, and a shell of sparks round the guardian while it holds
  G.Vis.gdHold = (key) => {
    const h = HS.get(String(key));
    if (!h) return;
    G.FX.pillar(h.x, h.z, 0xffd98a, 70, 10);
    G.FX.ring(h.x, h.y + 0.3, h.z, 0.5, 6, 0.5, 0xffd98a, 2.8);
    G.FX.emitter(3, () => {
      if (!h.alive) return;
      const a = Math.random() * TAU;
      G.FX.P.emit(h.x + Math.cos(a) * 1.1, h.y + U.rand(0.3, 2.2), h.z + Math.sin(a) * 1.1, 0, 0.6, 0, 0.35, 0.45, 0.03, 3, 2.5, 1.2, 1, 0, 0);
    });
    G.Audio.play('holyShield');
    if (h === G.Player) { G.UI.toast('불굴의 성벽 3초', 'gold', 1.6); G.Render.shake(0.3); }
  };
  // the shield's path: the first enemy down the throw (or in a forgiving cone), then the nearest
  // unhit one each bounce
  function throwChain(h, ang) {
    const targets = [], hit = new Set();
    let first = null, bp = 1e9;
    C.line(h.x, h.z, ang, 16, 2.6, (t, p) => { if (p < bp) { bp = p; first = t; } });
    if (!first) {
      let bd = 1e9;
      C.forEachTarget(h.x, h.z, 16, (t) => {
        if (!inCone(h, t, ang, 0.6)) return;
        const d = U.dist2(h.x, h.z, t.x, t.z);
        if (d < bd) { bd = d; first = t; }
      });
    }
    // ('되돌아오는 방패' adds two bounces a level)
    let cur = first;
    const most = 5 + 2 * cv(h, 'gdBounce');
    while (cur && targets.length < most) {
      targets.push(cur);
      hit.add(cur);
      if (cur.boss) for (const q of cur.boss.targets) hit.add(q);
      cur = C.nearest(cur.x, cur.z, 8, hit);
    }
    const pts = [h.x, h.z];
    if (!targets.length) pts.push(h.x + Math.cos(ang) * 16, h.z + Math.sin(ang) * 16);
    for (const t of targets) pts.push(t.x, t.z);
    return { pts, targets };
  }

  // ---------- 3. falconer: the bow and the hawk ----------
  def({
    id: 'ranger', tier: 2, name: '매사냥꾼', role: '매와 함께 멀리서 노리는 명사수', emblem: 'bird', css: '#8fdcb3', energy: 0xa8f07a, ultDur: 3.4, orb: false,
    trait: { name: '명사수', desc: '14m보다 먼 적에게 주는 피해 +20%. 치명타를 맞은 적에게 4초 동안 표식: 표식된 적은 모두에게 10% 더 아프게 맞습니다.' },
    basic: { name: '사냥 화살', icon: 'arrow', desc: '멀리 날아가 적 하나를 꿰뚫는 화살', spread: 0.06, sfx: 'bow' },
    // (the arrow was 14: the slowest ranged clear with a few cards, 13.5 s against a middle of 11.3)
    stats(s) { s.maxHp = 90; s.speed *= 1.05; s.dmg = 15; s.fireRate = 3.1; s.projSpeed = 52; s.projLife = 0.78; s.projSize = 0.9; s.pierce += 1; s.crit += 0.05; },
    skills: [
      { name: '저격 화살', icon: 'bow', kind: 'charge', cd: 4.5, chargeTime: 1.2, line: (ch, s) => ({ len: 45, w: Math.max(0.2, 1.5 - ch * 1.25) * (0.8 + 0.2 * s.lanceWidth) }),
        desc: '활을 끝까지 당길수록 강한 화살 한 발. 멀리 날아갈수록 피해가 커지고(최대 +40%), 끝까지 당기면 반드시 치명타에 맞은 적 모두 표식',
        up: '저격 화살 피해 <b>+45%</b>, 굵기 <b>+20%</b>',
        use(h, a) {
          h.facing = a.ang;
          if (shows(h)) vb(h, 'rgSnipe', R1(h.x), R1(h.z), R2(a.ang), R2(a.ch), h.key);
          if (h.drive === 'input') { h.vx -= Math.cos(a.ang) * 3; h.vz -= Math.sin(a.ang) * 3; }
          if (h.auth) snipeArrow(h, h.x, h.z, a.ang, a.ch, false);
        } },
      { name: '후방 도약', icon: 'wind', kind: 'self', cd: 8,
        desc: '조준 반대쪽으로 8m 뛰며 무적. 떠난 자리에 올가미 덫: 처음 밟은 적과 주변을 2.5초 묶고 피해',
        up: '후방 도약 대기시간 <b>-15%</b>, 묶기 <b>+0.5초</b>',
        use(h, a) {
          const ang = h.facing + Math.PI, x0 = h.x, z0 = h.z, id = sid(h, 2, a.q);
          if (h.drive === 'input') { h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) }; h.dashT = 8 / 46; h.invuln = Math.max(h.invuln, 0.4); }
          if (shows(h)) vb(h, 'rgVault', id, R1(x0), R1(z0), h.key);
          if (!h.auth) return;
          // three snares each at most: a fourth takes the oldest
          const own = CL.traps.filter((q) => q.by === h);
          if (own.length >= 3) { const o = own[0]; CL.traps.splice(CL.traps.indexOf(o), 1); G.Net.vis('sumEnd', o.id, 0); }
          CL.traps.push({ id, by: h, x: x0, z: z0, r: 2.6, arm: 0.35, t: 18, hold: 2.5 + extra(h.stats) });
        } },
      { name: '매 사냥', icon: 'bird', kind: 'place', cd: 12, range: 24, ring: (s) => 5 * s.meteorRadius,
        desc: '매를 보내 정한 자리 반지름 5m를 5초 동안 맴돌며 적에게 급강하(0.45초마다 피해와 표식)',
        up: '매 피해 <b>+40%</b>, 사냥 범위 <b>+15%</b>',
        use(h, a) {
          if (!shows(h)) return;
          const id = sid(h, 3, a.q), r = R1(5 * h.stats.meteorRadius);
          vb(h, 'rgHawk', id, R1(a.x), R1(a.z), r, 5, h.key);
          if (cv(h, 'rgTwin')) vb(h, 'rgHawk', id + 'b', R1(a.x), R1(a.z), r, 5, h.key); // '두 마리 매'
        } },
    ],
    // '날카로운 화살촉': marked enemies take more from the falconer
    dealtK: (h, t) => ((t.markUntil || 0) > G.Game.time ? 1 + cv(h, 'rgMark') : 1),
    cdK: (h, i) => (i === 3 && cv(h, 'rgTwin') ? 0.85 : 1),
    ult: { name: '천공의 맹금', icon: 'eagle', desc: '거대한 영혼의 독수리를 불러냄: 조준한 곳을 세 방향으로 가르며 낮게 날아 지나가는 길의 적을 모두 베고 표식. 마지막엔 하늘 높이 솟구쳤다가 가장 강한 적에게 내리꽂혀 큰 피해와 1.5초 기절' },
    ultStart(h) {
      const p = ultSpot(h, 22, 6), a = Math.atan2(p.z - h.z, p.x - h.x);
      G.Net.vis('ultFx', 'ranger', R1(h.x), R1(h.z), h.key);
      G.Net.vis('rgEagle', uid(h), R1(p.x), R1(p.z), R2(a), h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const hood = add(new THREE.ConeGeometry(0.34, 0.62, 10), M.cape, 0, 1.98, 0.08);
      hood.rotation.x = 0.28;
      add(new THREE.TorusGeometry(0.27, 0.07, 6, 14), M.cape, 0, 1.5, 0).rotation.x = Math.PI / 2;
      const bow = add(new THREE.TorusGeometry(0.62, 0.035, 6, 22, Math.PI), M.dark, -0.55, 1.1, -0.05);
      bow.rotation.set(0, Math.PI / 2, Math.PI / 2);
      add(new THREE.CylinderGeometry(0.008, 0.008, 1.24, 3), M.gold, -0.55, 1.1, -0.05);
      const q = add(new THREE.CylinderGeometry(0.11, 0.09, 0.64, 8), M.dark, 0.18, 1.28, 0.32);
      q.rotation.x = -0.35; q.rotation.z = -0.3;
      for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.05, 0.16, 4), M.glow, 0.22 + i * 0.05, 1.66, 0.42 - i * 0.03);
      // the hawk rides on the left shoulder until it is sent out
      const hk = hawkGroup(0.85);
      hk.position.set(-0.42, 1.78, 0.04);
      hk.rotation.y = Math.PI;
      h.body.add(hk);
      h.parts.hawk = hk;
    },
    anim(h, dt, t) {
      const hk = h.parts.hawk;
      if (!hk) return;
      hk.visible = !CL.summons.some((s) => s.kind === 'hawk' && s.owner === h.key && !s.dead);
      flap(hk, t * 3, Math.max(0, Math.sin(t * 0.7)) * 0.4);
    },
    look(h) { if (Math.random() < 0.4) G.FX.trail(h.x + U.rand(-0.6, 0.6), h.y + U.rand(0.5, 2), h.z + U.rand(-0.6, 0.6), 0xb8f07a, 0.4, 0.4, 2.2); },
  });
  cards('ranger', [
    UPD('rgMark', '날카로운 화살촉', 'arrow', 'common', 4, (l) => `표식된 적에게 주는 피해 <b>+${8 * l}%</b> (표식의 10%와 따로)`, addStat('rgMark', 0.08)),
    UPD('rgTwin', '두 마리 매', 'bird', 'epic', 1, () => '매 사냥에 매가 <b>한 마리 더</b> 날아가 함께 사냥하고, 매 사냥 대기시간 <b>-15%</b>', addStat('rgTwin', 1)),
    UPD('rgVolley', '세 발 저격', 'bow', 'legendary', 1, () => '끝까지 당긴 저격 화살이 <b>세 갈래</b>로 나감(양옆 두 발은 피해 60%)', addStat('rgVolley', 1)),
  ]);
  // ('세 발 저격': a full draw looses two more, a little to each side, at 60%)
  function snipeArrow(h, x, z, ang, ch, cos) {
    const s = h.stats, full = ch > 0.95, k = full && cv(h, 'rgVolley') ? 3 : 1;
    for (let i = 0; i < k; i++) {
      const b = ang + (i === 0 ? 0 : i === 1 ? 0.13 : -0.13);
      G.Proj.spawnPlayer({ x: x + Math.cos(b) * 0.8, z: z + Math.sin(b) * 0.8, y: hy(x, z) + 1.35, angle: b, speed: 92, life: 0.5,
        dmg: (28 + 96 * ch) * s.lanceMult * s.dmgMult * (i ? 0.6 : 1), size: (1.5 + ch * 0.8) * (0.85 + 0.15 * s.lanceWidth), pierce: 99, color: full ? 0xffffff : 0xd8ffb0,
        source: 'snipe', procs: full, by: h, cos, knock: 5 + 8 * ch, grow: 0.012, crit: full, mark: full ? 4 : 0 });
    }
  }

  // ---------- 4. pyromancer: sets everything alight ----------
  def({
    id: 'pyro', tier: 1, name: '화염술사', role: '불바다를 펼치는 광역 딜러', emblem: 'flame', css: '#f08c93', energy: 0xff8a3a, ultDur: 4.4,
    trait: { name: '잿불', desc: '모든 공격이 3초 동안 불태웁니다. 불타던 적이 쓰러지면 터지며 주변에 불을 옮깁니다.' },
    basic: { name: '불꽃 다발', icon: 'flame', desc: '가까이에서 부채꼴로 퍼지는 화염구 세 개', spread: 0.2, sfx: 'fireball' },
    // (BUILD 56 raised the fireball to 6.0 because the bot cleared slowly with it; the user said the
    // pyromancer is already too strong in play, so it is back at 5.3. The bot stands still in the
    // middle, so it can't show a close-range fighter's strength)
    stats(s) { s.maxHp = 95; s.dmg = 5.3; s.fireRate = 4.0; s.projSpeed = 26; s.projLife = 0.52; s.projCount = 3; s.burn += 1; },
    skills: [
      { name: '화염 방사', icon: 'fire', kind: 'channel', cd: 5, max: 3, moveK: 0.7, line: (ch, s) => ({ len: 8 * (0.85 + 0.15 * s.lanceWidth), w: 5.2 }),
        desc: '누르는 동안 앞쪽 부채꼴(8m)로 불길을 뿜어 적을 계속 태움. 최대 3초',
        up: '화염 방사 피해 <b>+45%</b>, 거리 <b>+20%</b>' },
      { name: '불꽃 질주', icon: 'dashfire', kind: 'aim', cd: 7, range: 9, line: (ch, s) => ({ len: 9 + 3 * ((s && s.pyTrail) || 0), w: 2.4 }),
        desc: '조준한 쪽으로 9m 돌진(무적)하며 4초 동안 불타는 길을 남김',
        up: '불꽃 질주 대기시간 <b>-15%</b>, 불길 <b>+0.5초</b>',
        use(h, a) {
          // ('불길의 길': 3 m further, a second longer and half as hot again, a level)
          const s = h.stats, ang = a.ang, x0 = h.x, z0 = h.z, L = cv(h, 'pyTrail');
          const [x1, z1] = h.drive === 'input' ? reach(x0, z0, ang, 9 + 3 * L, 0.5) : [a.x, a.z];
          a.x = x1; a.z = z1;
          const len = Math.max(0.5, U.dist(x0, z0, x1, z1));
          if (h.drive === 'input') { h.facing = ang; h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) }; h.dashT = Math.max(0.05, len / 46); h.invuln = Math.max(h.invuln, h.dashT + 0.2); }
          const dur = 4 + extra(s) + L, hot = 1 + 0.5 * L;
          if (shows(h)) vb(h, 'pyTrail', R1(x0), R1(z0), R1(x1), R1(z1), R1(dur));
          if (!h.auth) return;
          CL.zones.push({ x: x0, z: z0, t: dur, every: 0.3, tick: 0.12, by: h, fn() {
            C.line(x0, z0, ang, len, 2.6, (t) => {
              C.damage(t, 6 * hot * s.dmgMult, { canCrit: false, source: 'zone', cls: 'burn', by: h });
              if (t.applyStatus) t.applyStatus('burn', 7 * hot, 2);
            });
          } });
        } },
      { name: '연소', icon: 'burst', kind: 'place', cd: 10, range: 20, ring: (s) => 6 * s.meteorRadius,
        desc: '정한 자리 6m 안의 불타는 적을 모두 터뜨림: 남은 화상 피해를 한꺼번에 몰아주고(×1.6) 폭발이 주변을 다시 태움',
        up: '연소 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, r = 6 * s.meteorRadius;
          if (shows(h)) vb(h, 'pyCombust', R1(a.x), R1(a.z), R1(r));
          if (!h.auth) return;
          let booms = 0;
          C.forEachTarget(a.x, a.z, r, (t) => {
            const src = t.boss || t;
            if (src.burn > 0) {
              const left = Math.max(0, src.burn) * (src.burnDps || 0);
              src.burn = 0; src.burnDps = 0;
              C.damage(t, (24 + left * 1.6) * s.meteorMult * s.dmgMult, { source: 'skill', cls: 'burn', by: h, kx: t.x - a.x, kz: t.z - a.z, knock: 8 });
              if (booms++ < 8) G.Net.vis('boom', R1(t.x), R1(t.z), 2.4, 0xff7a2a, 0.06);
              C.forEachTarget(t.x, t.z, 2.6, (o) => { if (o !== t && o.applyStatus) o.applyStatus('burn', 9, 3); });
            } else {
              C.damage(t, 12 * s.meteorMult * s.dmgMult, { canCrit: false, source: 'skill', by: h });
              if (t.applyStatus) t.applyStatus('burn', 8, 3);
            }
          });
        } },
    ],
    ult: { name: '불사조 강림', icon: 'phoenix', desc: '몸에서 불사조가 날아올라 조준한 곳 하늘을 맴돌며 적에게 화염탄을 퍼붓고(맞은 자리마다 폭발, 셋에 하나는 가장 강한 적에게), 끝에 그 한가운데로 내리꽂혀 7m를 날려 버리는 대폭발. 떨어진 자리엔 4초 동안 불바다가 남고, 불사조는 그 불 속에서 다시 태어나 한 번 더 내리꽂힘(6m, 피해 55)' },
    // '불의 심장': whatever is burning takes more from the pyromancer
    dealtK: (h, t) => (cv(h, 'pyHeart') && (t.boss || t).burn > 0 ? 1.25 : 1),
    channel(h, i, dt) {
      const s = h.stats, a = h.facing, range = 8 * (0.85 + 0.15 * s.lanceWidth), y = h.y + 1.15;
      const ox = h.x + Math.cos(a) * 0.8, oz = h.z + Math.sin(a) * 0.8, n = G.Settings.quality === 'low' ? 3 : 6;
      for (let k = 0; k < n; k++) {
        const b = a + U.rand(-0.42, 0.42), sp = U.rand(range * 1.6, range * 2.4);
        G.FX.P.emit(ox, y, oz, Math.cos(b) * sp, U.rand(0, 2), Math.sin(b) * sp, U.rand(0.3, 0.45), U.rand(0.55, 0.95), 0.2, 3, U.rand(0.7, 1.3), 0.25, 1, 2.4, 0);
      }
      if (Math.random() < 0.12) G.FX.smoke(ox + Math.cos(a) * range * 0.8, y, oz + Math.sin(a) * range * 0.8, 1, 0x3a2a24, 1.6, 2);
      if (near(h.x, h.z) > 0.4) G.Audio.play('flame');
      if (!h.auth) return;
      h.fTick = (h.fTick || 0) - dt;
      if (h.fTick > 0) return;
      h.fTick = 0.1;
      C.forEachTarget(h.x, h.z, range, (t) => {
        if (!inCone(h, t, a, 0.45)) return;
        C.damage(t, 4.0 * s.lanceMult * s.dmgMult, { canCrit: false, source: 'flame', cls: 'burn', by: h, kx: t.x - h.x, kz: t.z - h.z, knock: 1.2 });
        if (t.applyStatus) t.applyStatus('burn', 8 * s.lanceMult, 3);
      });
    },
    ultStart(h) {
      const p = ultSpot(h, 18, 5);
      G.Net.vis('ultFx', 'pyro', R1(h.x), R1(h.z), h.key);
      G.Net.vis('pyPhoenix', uid(h), R1(h.x), R1(h.z), R1(p.x), R1(p.z), h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      for (const sx of [-1, 1]) {
        const horn = add(new THREE.ConeGeometry(0.07, 0.42, 6), M.dark, sx * 0.17, 2.02, 0.02);
        horn.rotation.z = sx * -0.5;
      }
      for (let i = 0; i < 3; i++) add(new THREE.ConeGeometry(0.06, 0.24, 5), M.glow, (i - 1) * 0.12, 2.12 - Math.abs(i - 1) * 0.06, -0.02);
      add(new THREE.TorusGeometry(0.6, 0.035, 6, 24), M.glow, 0, 0.1, 0).rotation.x = Math.PI / 2;
    },
    // while its phoenix is out, the pyromancer smoulders where it flew from
    look(h) {
      if (Math.random() < 0.7) G.FX.P.emit(h.x + U.rand(-0.4, 0.4), h.y + U.rand(0.5, 2), h.z + U.rand(-0.4, 0.4), 0, U.rand(2, 4), 0, 0.4, 0.7, 0.1, 3, 1, 0.2, 1, 1, 0);
    },
  });
  cards('pyro', [
    UPD('pyBurn', '뜨거운 불길', 'flame', 'common', 4, (l) => `화상 피해 <b>+${15 * l}%</b> (잿불·화염 방사·불길·연소가 붙인 불 모두)`, addStat('burnK', 0.15)),
    UPD('pyTrail', '불길의 길', 'dashfire', 'epic', 2, (l) => `불꽃 질주 거리 <b>+${3 * l}m</b>, 불길이 <b>${l}초</b> 더 타고 피해 <b>+${50 * l}%</b>`, addStat('pyTrail', 1)),
    UPD('pyHeart', '불의 심장', 'phoenix', 'legendary', 1, () => '불타는 적에게 주는 피해 <b>+25%</b>, 잿불 폭발이 <b>두 배</b>로 아프고 더 넓게 퍼짐', addStat('pyHeart', 1)),
  ]);

  // ---------- 5. cleric: keeps the party standing ----------
  def({
    id: 'cleric', tier: 2, name: '빛의 사제', role: '동료를 살리고 지키는 치유사', emblem: 'feather', css: '#d2e2dc', energy: 0xffeebb, ultDur: 6, healUlt: 0.03,
    trait: { name: '은총', desc: '자신과 8m 안의 동료가 1초마다 체력 1.5를 회복합니다. 동료를 치유하면 궁극기가 조금씩 찹니다.' },
    basic: { name: '빛의 구슬', icon: 'orb', desc: '천천히 날아가 적을 따라가는 빛', spread: 0.14 },
    stats(s) { s.maxHp = 105; s.dmg = 16; s.fireRate = 3.6; s.projSpeed = 24; s.projLife = 1.0; s.projSize = 1.2; s.homing += 1; },
    skills: [
      { name: '생명의 빛줄기', icon: 'beam', kind: 'channel', cd: 4, max: 4, moveK: 0.75,
        desc: '누르는 동안 조준한 쪽의 동료나 적과 빛줄기로 이어짐(16m). 동료는 초당 12 회복, 적은 초당 60 피해에 느려짐',
        up: '빛줄기 치유와 피해 <b>+45%</b>' },
      { name: '신성한 보호막', icon: 'halo', kind: 'self', cd: 14,
        desc: '자신과 10m 안의 동료에게 5초 동안 피해 30을 막아 주는 보호막',
        up: '보호막 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h) {
          if (shows(h)) vb(h, 'clShield', R1(h.x), R1(h.z), h.key);
          if (!h.auth) return;
          // ('빛의 반격': a thicker shield that bursts with light when it breaks or runs out)
          const dur = 5 + extra(h.stats), L = cv(h, 'clBurst');
          for (const o of HS.list) {
            if (!o.alive || U.dist2(o.x, o.z, h.x, h.z) >= 100) continue;
            o.shieldHp = Math.max(o.shieldHp || 0, 30 + 15 * L); o.shieldT = dur;
            o.clBurst = L ? { by: h, n: L } : null;
          }
        } },
      { name: '치유의 샘', icon: 'leaf', kind: 'place', cd: 14, range: 18, tap: 'feet', ring: (s) => 4.5 * s.meteorRadius,
        desc: '6초 동안 빛의 샘: 안의 동료는 초당 체력 7 회복, 적은 느려지며 빛에 탐',
        up: '샘 치유·피해 <b>+40%</b>, 크기 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, r = 4.5 * s.meteorRadius, dur = 6;
          if (shows(h)) vb(h, 'zoneFx', 'light', R1(a.x), R1(a.z), R1(r), dur);
          if (!h.auth) return;
          CL.zones.push({ x: a.x, z: a.z, r, t: dur, every: 0.5, tick: 0.2, by: h, fn(z) {
            C.forEachTarget(z.x, z.z, z.r, (t) => { C.damage(t, 14 * s.meteorMult * s.dmgMult, { canCrit: false, source: 'zone', by: h }); slow(t, 0.3, 0.7); });
            for (const o of HS.list) if (o.alive && U.dist2(o.x, o.z, z.x, z.z) < z.r * z.r) o.heal(3.5 * s.meteorMult, true, h);
          } });
        } },
    ],
    ult: { name: '천사 강림', icon: 'angel', desc: '거대한 빛의 천사가 내려와 6초 동안 곁을 지킴: 쓰러진 동료는 그 자리에서 체력 40%로 일어나고, 모두 체력 25% 회복과 1.5초 무적. 천사는 0.7초마다 가장 강한 적 셋에게 심판의 빛기둥을 내리꽂고 가장 다친 동료를 치유. 그동안 모두의 피해 +20%' },
    channel(h, i, dt) {
      const bt = beamTarget(h), s = h.stats;
      const tx = bt ? bt.t.x : h.x + Math.cos(h.facing) * 16, tz = bt ? bt.t.z : h.z + Math.sin(h.facing) * 16;
      const col = bt ? (bt.ally ? 0x9fffc0 : 0xfff0b0) : 0xfff4d0, y = h.y + 1.4, len = U.dist(h.x, h.z, tx, tz);
      G.FX.beam(h.x, y, h.z, Math.atan2(tz - h.z, tx - h.x), len, bt ? 0.7 : 0.35, col, 0.05);
      if (bt && Math.random() < 0.5) G.FX.burst(tx, (bt.t.y || 0) + 1.2, tz, { count: 2, color: col, intensity: 2.4, speed: [1, 3], life: [0.2, 0.4], size: [0.35, 0.02], spread: 'up' });
      if (near(h.x, h.z) > 0.4 && bt) G.Audio.play(bt.ally ? 'beamHeal' : 'beamHurt');
      if (!h.auth || !bt) return;
      h.bTick = (h.bTick || 0) - dt;
      if (h.bTick > 0) return;
      h.bTick = 0.25;
      if (bt.ally) bt.t.heal(3 * s.lanceMult, false, h);
      else { C.damage(bt.t, 15 * s.lanceMult * s.dmgMult, { canCrit: false, source: 'beam', cls: 'burn', by: h }); slow(bt.t, 0.35, 0.6); }
    },
    ultStart(h) {
      G.Net.vis('ultFx', 'cleric', R1(h.x), R1(h.z), h.key);
      G.Net.vis('clAngel', uid(h), 6, h.key);
      const back = [];
      for (const o of HS.list) {
        if (!o.alive) { o.revive(0.4, true); back.push(o.name || '동료'); }
        else o.heal(o.stats.maxHp * 0.25, false, h);
        o.invuln = Math.max(o.invuln, 1.5);
        G.Net.vis('pillar', R1(o.x), R1(o.z), 0xffeebb);
      }
      if (back.length) G.Net.vis('toast', back.join(', ') + '님이 천사의 빛 속에서 일어났어요', 'good');
      h.ultTick = 0.5;
    },
    // the angel's judgement: the three strongest enemies near, and a touch of light on whoever is hurt most
    ultTick(h) {
      h.ultTick = 0.7;
      const s = h.stats, list = [];
      C.forEachTarget(h.x, h.z, 14, (t) => list.push(t));
      const score = (t) => (t.isBoss ? 1e7 : 0) + (t.elite ? 1e5 : 0) + (t.hp || 0);
      list.sort((a, b) => score(b) - score(a));
      const done = new Set();
      for (const t of list) {
        if (done.size >= 3) break;
        const key = t.boss || t;
        if (done.has(key)) continue;
        done.add(key);
        G.Net.vis('clSmite', R1(t.x), R1(t.z));
        C.damage(t, 65 * s.dmgMult, { source: 'ult', cls: 'burn', by: h });
        slow(t, 0.4, 1);
      }
      let low = null, lk = 0.98;
      for (const o of HS.list) {
        if (!o.alive || U.dist2(o.x, o.z, h.x, h.z) > 144) continue;
        const k = o.hp / Math.max(1, o.stats.maxHp);
        if (k < lk) { lk = k; low = o; }
      }
      if (low) { low.heal(low.stats.maxHp * 0.05, false, h); G.Net.vis('ring', R1(low.x), R1(low.z), 0.3, 1.6, 0.4, 0xfff0b0); }
    },
    model(h, add, M) {
      add(new THREE.TorusGeometry(0.3, 0.035, 8, 26), M.glow, 0, 2.2, 0).rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(0.27, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.robe, 0, 1.84, 0.02);
      add(new THREE.TorusGeometry(0.26, 0.035, 6, 18), M.gold, 0, 1.86, 0.02).rotation.x = Math.PI / 2;
      add(new THREE.CylinderGeometry(0.035, 0.035, 1.9, 6), M.gold, 0.52, 1.0, 0.02);
      add(new THREE.OctahedronGeometry(0.15, 0), M.glow, 0.52, 2.05, 0.02).scale.set(1, 1.5, 1);
      add(new THREE.TorusGeometry(0.13, 0.02, 6, 14), M.gold, 0.52, 2.05, 0.02);
    },
    look(h) { if (Math.random() < 0.5) G.FX.trail(h.x + U.rand(-0.8, 0.8), h.y + U.rand(0.5, 2.4), h.z + U.rand(-0.8, 0.8), 0xffeebb, 0.45, 0.5, 2.2); },
  });
  cards('cleric', [
    UPD('clAura', '넓은 은총', 'feather', 'common', 3, (l) => `은총이 <b>${8 + 2 * l}m</b>까지 닿고, 1초마다 체력 <b>${(1.5 + 0.5 * l).toFixed(1)}</b> 회복`, addStat('clAura', 1)),
    UPD('clBurst', '빛의 반격', 'halo', 'epic', 2, (l) => `신성한 보호막 <b>${30 + 15 * l}</b>, 보호막이 깨지거나 끝나면 빛이 터져 4m 피해 <b>${40 * l}</b>`, addStat('clBurst', 1)),
    UPD('clJudge', '심판의 빛', 'angel', 'legendary', 1, () => '은총이 닿을 때마다(1초) 10m 안 가장 강한 적에게 빛기둥: 피해 <b>45</b>, 둔화', addStat('clJudge', 1)),
  ]);
  // whom the healing beam reaches: an ally near the aim first, else an enemy
  function beamTarget(h) {
    const a = h.facing, R = 16;
    let best = null, bk = 1e9;
    for (const o of HS.list) {
      if (o === h || !o.alive) continue;
      const d = U.dist(h.x, h.z, o.x, o.z);
      if (d > R) continue;
      const da = Math.abs(U.angleDiff(a, Math.atan2(o.z - h.z, o.x - h.x)));
      if (da > 0.5) continue;
      const k = da * 10 + d * 0.1;
      if (k < bk) { bk = k; best = o; }
    }
    if (best) return { t: best, ally: true };
    C.forEachTarget(h.x, h.z, R, (t) => {
      const da = Math.abs(U.angleDiff(a, Math.atan2(t.z - h.z, t.x - h.x)));
      if (da > 0.35) return;
      const k = da * 10 + U.dist(h.x, h.z, t.x, t.z) * 0.1;
      if (k < bk) { bk = k; best = t; }
    });
    return best ? { t: best, ally: false } : null;
  }

  // ---------- 6. berserker: the more it bleeds, the harder it hits ----------
  // its ultimate: `wind` s gathering blood, then one axe cleaves wide (r), `gap` s later the other
  // comes down on the strongest it cleaved (chopR around it takes `splash` of that), then the wave of
  // blood; each is a base plus so much × the share of health lost
  const BZ = (CL.BZ = { ult: { wind: 0.8, gap: 0.25, r: 8.5, cleave: 90, cleaveK: 125, chop: 120, chopK: 160, chopR: 2.5, splash: 0.5, wave: 40, waveK: 56 } });
  const bzRank = (q) => (q.isBoss ? 1e7 : 0) + (q.elite ? 1e5 : 0) + (q.hp || 0);
  def({
    id: 'berserker', tier: 1, name: '광전사', role: '피를 볼수록 강해지는 근접 전사', emblem: 'axe', css: '#e0765a', energy: 0xff5a3a, ultDur: 1.8, orb: false, size: 1.06,
    trait: { name: '피의 갈증', desc: '잃은 체력만큼 피해와 공격 속도가 최대 50% 늘고, 근접 공격 피해의 6%만큼 체력을 회복합니다.' },
    basic: { name: '쌍도끼', icon: 'axe', desc: '앞쪽을 빠르게 베어 가르는 근접 연타', melee: { r: 3.0, arc: 2.3 }, knock: 4, sfx: 'swing' },
    stats(s) { s.maxHp = 140; s.armor += 2; s.speed *= 1.05; s.dmg = 21; s.fireRate = 2.6; s.crit += 0.05; },
    skills: [
      { name: '소용돌이', icon: 'whirl', kind: 'channel', cd: 7, max: 3, moveK: 0.85,
        desc: '누르는 동안 도끼를 휘두르며 회전: 주변 3.6m의 적을 초당 5번 베고, 받는 피해 25% 감소',
        up: '소용돌이 피해 <b>+45%</b>, 범위 <b>+20%</b>',
        maxOf: (h) => 3 + cv(h, 'bzSpin') }, // ('끝없는 회전')
      { name: '도약 강타', icon: 'leap', kind: 'place', cd: 9, range: 12, ring: () => 4,
        desc: '정한 자리로 뛰어올라 내려찍음: 착지 4m 안의 적에게 큰 피해와 1초 기절. 공중에서는 무적',
        up: '도약 강타 대기시간 <b>-15%</b>, 기절 <b>+0.3초</b>',
        use(h, a) {
          const s = h.stats, x0 = h.x, z0 = h.z, p = freeSpot(a.x, a.z, 0.6), dur = 0.55;
          a.x = p.x; a.z = p.z;
          if (h.drive === 'input') { h.leap = { x0, z0, x1: p.x, z1: p.z, t: 0, dur }; h.invuln = Math.max(h.invuln, dur + 0.2); }
          if (shows(h)) vb(h, 'bzLeap', R1(x0), R1(z0), R1(p.x), R1(p.z), h.key);
          if (!h.auth) return;
          const d = 1 + extra(s) * 0.6;
          G.Enemies.later(dur, () => {
            G.Net.vis('bzLand', R1(p.x), R1(p.z), 4);
            C.forEachTarget(p.x, p.z, 4, (t) => {
              const dx = t.x - p.x, dz = t.z - p.z, dd = Math.hypot(dx, dz) || 1;
              C.damage(t, 80 * s.dmgMult, { kx: dx / dd, kz: dz / dd, knock: 10, source: 'skill', by: h });
              stun(t, d);
            });
          });
        } },
      { name: '전쟁의 함성', icon: 'horn', kind: 'self', cd: 14,
        desc: '포효로 6m 안의 적을 2초 동안 겁에 질려 달아나게 하고, 6초 동안 공격·이동 속도 +30%',
        up: '함성 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h) {
          h.rageT = 6;
          if (shows(h)) vb(h, 'bzRoar', R1(h.x), R1(h.z), h.key);
          if (!h.auth) return;
          const s = h.stats;
          C.forEachTarget(h.x, h.z, 6 * s.meteorRadius, (t) => {
            C.damage(t, 12 * s.meteorMult * s.dmgMult, { canCrit: false, source: 'skill', by: h });
            if (t.scare) t.scare(h.x, h.z, 2);
          });
        } },
    ],
    ult: { name: '피의 대참격', icon: 'cleave', desc: '0.8초 동안 두 도끼를 치켜들고 피를 끌어모음(그동안 쓰러지지 않고 받는 피해 절반). 그다음 한 도끼로 조준한 쪽 8.5m를 반원보다 넓게 베어 가르고(1초 기절), 다른 도끼로 그중 가장 강한 적을 내리찍은 뒤(둘레 2.5m에 절반) 앞으로 18m 뻗어 나가는 피의 파도. 잃은 체력이 많을수록 강하고, 준 피해의 25%만큼 회복' },
    rateK: (h) => 1 + 0.5 * lost(h),
    // winding up the great cleave: slow, unkillable, half the harm ('끝없는 회전' spins faster on its feet)
    moveK: (h) => (h.windT > 0 ? 0.35 : 1) * (h.chan === 1 ? 1 + 0.15 * cv(h, 'bzSpin') : 1),
    // '죽음의 문턱': at 30% health or less it hits much harder (and drinks twice as deep: CL.onHit)
    dealtK: (h) => (cv(h, 'bzBrink') && h.hp <= h.stats.maxHp * 0.3 ? 1.4 : 1),
    takenK: (h) => (h.windT > 0 ? 0.5 : 1),
    undying: (h) => h.ultT > 0,
    ultStill: true,
    onHitK(h, t, dealt, crit, killed, o) {
      if (o.source !== 'ult' || !(h.ultHeal > 0)) return;
      const d = Math.min(dealt * 0.25, h.ultHeal);
      h.ultHeal -= d;
      h.heal(d, true);
    },
    channel(h, i, dt) {
      const s = h.stats, r = 3.6 * (0.9 + 0.1 * s.lanceWidth);
      h.spinA = (h.spinA || 0) + dt * 17;
      for (let k = 0; k < 2; k++) {
        const a = h.spinA + k * Math.PI;
        G.FX.trail(h.x + Math.cos(a) * r * 0.8, h.y + 1.05, h.z + Math.sin(a) * r * 0.8, 0xffb08a, 0.6, 0.22, 2.4);
        G.FX.trail(h.x + Math.cos(a - 0.25) * r * 0.65, h.y + 0.95, h.z + Math.sin(a - 0.25) * r * 0.65, 0xff6a4a, 0.45, 0.18, 2);
      }
      if (Math.random() < 0.25) G.FX.smoke(h.x, h.y + 0.3, h.z, 1, 0x4a3a34, 1.4, 3);
      if (near(h.x, h.z) > 0.4) G.Audio.play('whirl');
      if (!h.auth) return;
      h.wTick = (h.wTick || 0) - dt;
      if (h.wTick > 0) return;
      h.wTick = 0.2;
      C.forEachTarget(h.x, h.z, r, (t) => {
        const dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz) || 1;
        C.damage(t, 11 * s.lanceMult * s.dmgMult, { source: 'whirl', by: h, kx: dx / d, kz: dz / d, knock: 3 });
      });
    },
    chanEnd(h) { h.spinA = 0; },
    ultStart(h) {
      const B = BZ.ult;
      G.Net.vis('ultFx', 'berserker', R1(h.x), R1(h.z), h.key);
      G.Net.vis('bzWind', R1(h.x), R1(h.z), h.key, B.wind);
      h.ultHeal = 0;
      // one axe cleaves wide (they stand stunned, so they stay put for the second)...
      let a = 0, best = null;
      G.Enemies.later(B.wind, () => {
        if (!h.alive) return;
        const s = h.stats, k = lost(h);
        a = Math.atan2(h.aimZ - h.z, h.aimX - h.x);
        h.facing = a;
        h.ultHeal = s.maxHp * 0.35;
        G.Net.vis('bzCleave', R1(h.x), R1(h.z), R2(a), B.r, h.key, 1, 0);
        C.forEachTarget(h.x, h.z, B.r, (t) => {
          if (!inCone(h, t, a, 1.75)) return;
          if (!best || bzRank(t) > bzRank(best)) best = t;
          const dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz) || 1;
          C.damage(t, (B.cleave + B.cleaveK * k) * s.dmgMult, { kx: dx / d, kz: dz / d, knock: 6, source: 'ult', by: h });
          stun(t, 1);
        });
      });
      // ...and the other comes down on the strongest of them, then the wave of blood rolls out
      G.Enemies.later(B.wind + B.gap, () => {
        if (!h.alive) return;
        const s = h.stats, k = lost(h), x0 = h.x, z0 = h.z;
        const t = best && best.alive ? best : null, tx = t ? t.x : x0 + Math.cos(a) * 3, tz = t ? t.z : z0 + Math.sin(a) * 3, dmg = (B.chop + B.chopK * k) * s.dmgMult;
        G.Net.vis('bzChop', R1(x0), R1(z0), R2(a), R1(tx), R1(tz), h.key);
        if (t) C.damage(t, dmg, { kx: Math.cos(a), kz: Math.sin(a), knock: 14, source: 'ult', by: h });
        C.forEachTarget(tx, tz, B.chopR, (q) => {
          if (q === t || (t && t.boss && q.boss === t.boss)) return;
          const [kx, kz] = outward(q, tx, tz);
          C.damage(q, dmg * B.splash, { kx, kz, knock: 10, source: 'ult', by: h });
        });
        G.Enemies.later(0.15, () => C.line(x0, z0, a, 18, 4.5, (q) => C.damage(q, (B.wave + B.waveK * k) * s.dmgMult, { kx: Math.cos(a), kz: Math.sin(a), knock: 10, source: 'ult', cls: 'burn', by: h })));
      });
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      add(new THREE.SphereGeometry(0.3, 12, 9), M.steel, 0, 1.82, 0).scale.set(1.05, 0.95, 1.05);
      for (const sx of [-1, 1]) {
        const horn = add(new THREE.ConeGeometry(0.08, 0.55, 7), M.gold, sx * 0.3, 2.02, 0.05);
        horn.rotation.z = sx * -1.05; horn.rotation.x = -0.2;
      }
      add(new THREE.TorusGeometry(0.42, 0.14, 6, 14), new THREE.MeshStandardMaterial({ color: 0x5a3a26, roughness: 0.95 }), 0, 1.55, 0.02).rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) {
        const g = new THREE.Group();
        g.position.set(sx * 0.58, 1.02, -0.12);
        g.rotation.x = 0.5;
        h.body.add(g);
        const hd = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.9, 6), M.dark);
        const bl = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.05, 3, 1, false, 0, Math.PI), M.steel);
        bl.rotation.set(0, 0, Math.PI / 2); bl.position.set(sx * 0.1, 0.36, 0);
        hd.castShadow = bl.castShadow = true;
        g.add(hd, bl);
        h.geos.push(hd.geometry, bl.geometry);
      }
    },
    anim(h, dt, t) {
      h.body.rotation.y = h.chan === 1 ? h.spinA || 0 : U.damp(h.body.rotation.y % TAU, 0, 10, dt);
      const k = 1.22 * h.cls.size * (h.ultT > 0 ? 1.16 : 1);
      h.group.scale.setScalar(U.damp(h.group.scale.x, k, 8, dt));
      // the great cleave: leaning back with both axes up, shaking with the strain
      if (h.windT > 0) { h.body.rotation.x = -0.45 + Math.sin(t * 40) * 0.03; h.body.position.y += 0.1; }
    },
    look(h) {
      if (Math.random() < 0.7) G.FX.trail(h.x + U.rand(-0.7, 0.7), h.y + U.rand(0.4, 2.2), h.z + U.rand(-0.7, 0.7), 0xff3a2a, 0.5, 0.45, 2.4);
    },
  });
  cards('berserker', [
    UPD('bzLeech', '피에 굶주림', 'drop', 'common', 3, (l) => `근접 공격과 소용돌이로 준 피해의 <b>${6 + 2 * l}%</b>만큼 체력 회복`, addStat('bzLeech', 0.02)),
    UPD('bzSpin', '끝없는 회전', 'whirl', 'epic', 2, (l) => `소용돌이를 <b>${3 + l}초</b>까지 이어 가고, 도는 동안 이동 속도 <b>+${15 * l}%</b>`, addStat('bzSpin', 1)),
    UPD('bzBrink', '죽음의 문턱', 'skull', 'legendary', 1, () => '체력이 30% 이하일 때 주는 피해 <b>+40%</b>, 피의 갈증 회복 <b>두 배</b>', addStat('bzBrink', 1)),
  ]);

  // ---------- 7. engineer: its machines do the fighting ----------
  // A turret shoots like the rivet gun with every attack card the engineer has picked. The gun is
  // the weaker sidearm (gunK) that names the turrets' target, and the overclock drives them hard.
  // (tuned with tools/harness.js __mid: a 40-monster wave with no cards / 8 / 16 cards clears in about
  // the same time as before the rework, and the machines deal about three quarters of the damage)
  const ENG = (CL.ENG = { gunK: 0.82, turretK: 0.52, rate: 4.4, turretCd: 0.3, markK: 1.2, markT: 3, mine: 55, ocRate: 1.6, ocBoom: 1.3 });
  // the rivet gun always fires a single rivet and never echoes: cards that add shots go to the turrets
  const ENG_GUN = { dmgK: 0.82, more: 0, noEcho: true };
  const ALSO_TURRET = (txt) => ({ desc: (l, h) => txt(h) });
  // one turret shot: the engineer's damage, the turret skill card, the overclock and the summon cards
  const turretShot = (st, oc) => st.dmg * st.dmgMult * ENG.turretK * st.lanceMult * (oc ? st.meteorMult : 1) * (1 + st.sumDmg);
  // the enemy the rivet gun hit last, while it is still the turrets' target (every machine knows it)
  const engTarget = (o) => {
    if (!(o.engMarkUntil > G.Game.time)) return null;
    const e = o.engMarkId === -1 ? G.Bosses.targets[0] : G.Enemies.byId(o.engMarkId);
    return e && e.alive ? e : null;
  };
  def({
    id: 'engineer', tier: 2, name: '기계공', role: '포탑과 장치로 전장을 짜는 기술자', emblem: 'gear', css: '#7fd6e0', energy: 0x6fe8ff, ultDur: 6, orb: false, summoner: true,
    trait: { name: '정밀 공학', desc: '포탑이 리벳건처럼 쏩니다: 내 공격 카드(공격 속도·관통·튕김·추적·불씨·서리·번개 등)를 포탑도 그대로 받고, 탄 수를 늘리는 카드(세 갈래·메아리)는 포탑에만 붙습니다. 리벳에 맞은 적은 3초 동안 표적이 되어 포탑이 먼저 노리고, 포탑 피해를 20% 더 받습니다. 포탑 6m 안의 동료는 공격 속도 +15%.' },
    basic: { name: '리벳건', icon: 'bolt', desc: '빠르게 연사하는 리벳. 맞힌 적을 포탑의 표적으로 지정함(직접 주는 피해는 약한 보조 무기)', spread: 0.1, sfx: 'rivet' },
    stats(s) { s.maxHp = 100; s.dmg = 10; s.fireRate = 4.4; s.projSpeed = 40; s.projLife = 0.6; s.projSize = 0.85; },
    fireMod: (h) => { ENG_GUN.dmgK = ENG.gunK; ENG_GUN.more = 1 - Math.max(1, h.stats.projCount); return ENG_GUN; },
    // a rivet that lands names the turrets' target (the host decides, and tells everyone again every
    // 1.2 s while the same enemy keeps being hit)
    onHitK(h, t, dealt, crit, killed, o) {
      if (o.source !== 'bolt' || killed || !t.alive) return;
      const id = eid(t), now = G.Game.time;
      if (h.engMarkId === id && (h.engMarkSent || 0) > now) { h.engMarkUntil = now + ENG.markT; return; }
      h.engMarkSent = now + 1.2;
      G.Net.vis('enMark', h.key, id);
    },
    // '자동 생산 라인' (host): a turret of its own every 12 s, beside the engineer
    tick(h, dt) {
      if (!cv(h, 'enFactory') || !h.alive) return;
      h.facT = (h.facT == null ? 3 : h.facT) - dt;
      if (h.facT > 0) return;
      h.facT = 12;
      const n = (h.facN = (h.facN || 0) + 1), a = h.facing + (n % 2 ? 2.3 : -2.3), p = freeSpot(h.x + Math.cos(a) * 2.2, h.z + Math.sin(a) * 2.2, 0.8);
      G.Net.vis('enTurret', h.slot + '-f-' + n, R1(p.x), R1(p.z), R1(14 * (1 + h.stats.sumDur)), h.key);
    },
    reset(h) { h.facT = null; h.facN = 0; },
    // the attack cards say that the turrets get them too
    cardAlt: {
      rapid: ALSO_TURRET(() => '리벳건과 포탑의 공격 속도 <b>+12%</b>'),
      multishot: ALSO_TURRET((h) => `포탑이 한 번에 쏘는 탄 <b>+1</b> (지금 ${h ? h.stats.projCount : 1}발, 리벳건은 늘 1발)`),
      pierce: ALSO_TURRET(() => '리벳과 포탑 탄이 적 <b>1명</b>을 더 뚫음'),
      ricochet: ALSO_TURRET(() => '리벳과 포탑 탄이 다른 적에게 <b>1번</b> 더 튕김'),
      seeker: ALSO_TURRET(() => '리벳과 포탑 탄이 가까운 적을 <b>따라감</b>'),
      echo: ALSO_TURRET(() => '포탑이 <b>30%</b> 확률로 한 번 더 발사'),
      // the summon cards, in an engineer's words
      sumpower: { name: '포탑 개조', desc: '포탑 피해 <b>+15%</b>' },
      sumhaste: { name: '급속 장전', desc: '포탑 공격 속도 <b>+15%</b>' },
      sumtime: { name: '내구 보강', desc: '포탑 유지 시간 <b>+25%</b>' },
      sumhorde: { name: '추가 생산', desc: '함께 세워 둘 수 있는 포탑 <b>+1</b>' },
      sumboom: { name: '자폭 장치', desc: '포탑이 사라질 때 터져 3m 안의 적에게 피해(그 포탑 한 발의 3배)' },
    },
    skills: [
      { name: '자동 포탑', icon: 'turret', kind: 'place', cd: 8, range: 10, tap: 'feet', ring: () => 1,
        desc: '정한 자리에 14초 동안 포탑: 18m 안의 적에게 초당 3발 자동 사격(공격 카드 효과를 그대로 받고, 리벳으로 지정한 표적을 먼저 노림). 최대 2개',
        up: '포탑 피해 <b>+45%</b>, 사거리 <b>+20%</b>',
        use(h, a) {
          const p = freeSpot(a.x, a.z, 0.8);
          if (shows(h)) vb(h, 'enTurret', sid(h, 1, a.q), R1(p.x), R1(p.z), R1(14 * (1 + h.stats.sumDur)), h.key);
        } },
      { name: '지뢰 살포', icon: 'mine', kind: 'aim', cd: 10, line: () => ({ len: 7, w: 4.5 }),
        desc: '조준한 쪽으로 지뢰 5개를 흩뿌림. 적이 다가오면 터짐(반지름 3m), 20초 유지',
        up: '지뢰 대기시간 <b>-15%</b>, 유지 <b>+2초</b>',
        use(h, a) {
          const id = sid(h, 2, a.q), x = R1(h.x), z = R1(h.z), ang = R2(a.ang), life = R1(20 + extra(h.stats) * 4);
          if (shows(h)) vb(h, 'enMines', id, x, z, ang, life, h.key);
          if (!h.auth) return;
          for (const m of minePoints(x, z, ang, 5 + 2 * cv(h, 'enMine'))) CL.mines.push({ id: id + '-' + m.k, x: m.x, z: m.z, arm: 0.6, t: life, by: h });
        } },
      { name: '과부하', icon: 'overclock', kind: 'self', cd: 14,
        desc: '6초 동안 내 포탑이 60% 더 빠르게 쏘고, 포탑 탄이 맞은 자리에서 터짐. 포탑의 남은 시간 +4초. 포탑이 하나도 없으면 바로 앞에 하나를 세움',
        up: '과부하 시간 <b>+15%</b>, 과부하 중 포탑 피해 <b>+40%</b>',
        use(h, a) {
          if (!shows(h)) return;
          if (!CL.summons.some((q) => q.kind === 'turret' && q.owner === h.key && !q.dead)) {
            const p = freeSpot(h.x + Math.cos(h.facing) * 1.6, h.z + Math.sin(h.facing) * 1.6, 0.8);
            vb(h, 'enTurret', sid(h, 3, a.q), R1(p.x), R1(p.z), R1(14 * (1 + h.stats.sumDur)), h.key);
          }
          vb(h, 'enOc', R1(6 * h.stats.meteorRadius), h.key);
        } },
    ],
    ult: { name: '궤도 폭격', icon: 'satellite', desc: '위성에 좌표를 보내 조준한 곳에 0.8초 뒤 거대한 궤도 레이저를 내리꽂음. 레이저는 5초 동안 커서(조준점)를 따라 움직이며 닿는 적을 태우고(보스·정예에겐 2.5배), 끝날 때 크게 폭발' },
    ultStart(h) {
      const p = ultSpot(h, 20, 4);
      G.Net.vis('ultFx', 'engineer', R1(h.x), R1(h.z), h.key);
      G.Net.vis('enOrbital', uid(h), R1(p.x), R1(p.z), 6, h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      for (const sx of [-1, 1]) {
        const g = add(new THREE.CylinderGeometry(0.085, 0.085, 0.1, 10), M.steel, sx * 0.1, 1.84, -0.22);
        g.rotation.x = Math.PI / 2;
        add(new THREE.CircleGeometry(0.07, 10), M.glow, sx * 0.1, 1.84, -0.275).rotation.y = Math.PI;
      }
      add(new THREE.TorusGeometry(0.26, 0.03, 6, 18), M.dark, 0, 1.84, 0).rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.5, 0.55, 0.28), M.steel, 0, 1.32, 0.34);
      add(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 4), M.dark, 0.16, 1.86, 0.36);
      const tip = add(new THREE.SphereGeometry(0.05, 8, 6), M.glow, 0.16, 2.17, 0.36);
      h.parts.tip = tip;
      const w = new THREE.Group();
      w.position.set(0.55, 1.05, -0.12); w.rotation.x = 0.45;
      h.body.add(w);
      const hd = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.62, 0.07), M.steel);
      const jaw = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.035, 5, 10, Math.PI * 1.5), M.steel);
      jaw.position.y = 0.36; jaw.rotation.z = Math.PI * 0.75;
      hd.castShadow = jaw.castShadow = true;
      w.add(hd, jaw);
      h.geos.push(hd.geometry, jaw.geometry);
    },
    anim(h, dt, t) { if (h.parts.tip) h.parts.tip.visible = Math.sin(t * 6) > -0.3; },
    look(h) { if (Math.random() < 0.3) G.FX.spark(h.x + U.rand(-0.6, 0.6), h.y + U.rand(0.8, 2), h.z + U.rand(-0.6, 0.6), 0x6fe8ff, 2, 3); },
  });
  cards('engineer', [
    UPD('enMine', '집속 지뢰', 'mine', 'rare', 2, (l) => `지뢰 살포로 뿌리는 지뢰 <b>${5 + 2 * l}개</b>, 지뢰 피해 <b>+${20 * l}%</b>`, addStat('enMine', 1)),
    // (one only: two made the whole set clear a wave 41% faster, against 3–32% for the others)
    UPD('enTwin', '쌍열 포탑', 'turret', 'epic', 1, () => '포탑이 한 번에 <b>1발</b> 더 쏨', addStat('enTwin', 1)),
    UPD('enFactory', '자동 생산 라인', 'gear', 'legendary', 1, () => '12초마다 곁에 포탑이 <b>저절로</b> 세워짐(포탑 최대 수와 따로, 한 번에 하나)', addStat('enFactory', 1)),
  ]);
  // five mines in a fan, and '집속 지뢰''s extra ones in a wider row past them: worked out from
  // rounded numbers so every machine puts them in the same spots
  function minePoints(x, z, ang, n = 5) {
    const out = [], m = n - 5;
    for (let k = 0; k < n; k++) {
      const j = k - 5, b = k < 5 ? ang + (k - 2) * 0.3 : ang + (m > 1 ? (j / (m - 1) - 0.5) * 1.3 : 0);
      const d = k < 5 ? 3.5 + (k % 2) * 2 + Math.abs(k - 2) * 0.4 : 7.6 + (j % 2) * 0.8;
      const px = x + Math.cos(b) * d, pz = z + Math.sin(b) * d;
      if (G.World.isFree(px, pz, 0.5)) out.push({ k, x: px, z: pz });
    }
    return out;
  }

  // ---------- 8. assassin: strikes from the shadows ----------
  const AMBUSH = { dmgK: 2.5, crit: true, color: 0xf0e0ff, sfx: 'crit' }, SURE = { crit: true, color: 0xe8d0ff };
  def({
    id: 'assassin', tier: 3, name: '그림자 암살자', role: '그림자에서 급소를 노리는 자객', emblem: 'mask', css: '#a98be6', energy: 0xb07aff, ultDur: 1.6, orb: false, size: 0.97, bare: ['shoulders'],
    trait: { name: '급소', desc: '체력이 30% 아래인 적에게 피해 1.5배(보스는 1.25배). 은신 중 첫 공격은 반드시 치명타에 피해 2.5배.' },
    basic: { name: '쌍단검', icon: 'dagger', desc: '두 단검을 번갈아 앞으로 빠르게 찌르는 근접 공격. 폭은 좁지만 3.6m까지 길게 닿음', melee: { r: 3.6, arc: 0.85 }, knock: 2, sfx: 'knife', color: 0xc8a0ff },
    stats(s) { s.maxHp = 90; s.armor += 1; s.speed *= 1.12; s.dmg = 18; s.fireRate = 4.2; s.crit += 0.08; s.critMult += 0.25; },
    // daggers stab rather than swing
    cardAlt: { sweep: { desc: '찌르는 폭 <b>+25%</b>, 근접 피해 <b>+20%</b>' }, flurry: { desc: '<b>30%</b> 확률로 한 번 더 찌름' } },
    skills: [
      { name: '그림자 걸음', icon: 'blink', kind: 'aim', cd: 4.5, range: 11, line: (ch, s) => ({ len: 11 * (0.9 + 0.1 * s.lanceWidth), w: 1.2 }),
        desc: '조준한 쪽으로 최대 11m 순간이동하며 지나간 길의 적을 벰. 2.5초 안의 다음 공격은 반드시 치명타',
        up: '그림자 걸음 피해 <b>+45%</b>, 거리 <b>+20%</b>',
        use(h, a) {
          const s = h.stats, x0 = h.x, z0 = h.z;
          let x1 = a.x, z1 = a.z;
          if (h.drive === 'input') {
            [x1, z1] = reach(x0, z0, a.ang, 11 * (0.9 + 0.1 * s.lanceWidth));
            a.x = x1; a.z = z1;
            h.x = x1; h.z = z1; h.vx = 0; h.vz = 0; h.facing = a.ang;
            h.invuln = Math.max(h.invuln, 0.25);
          }
          h.critNextT = 2.5;
          h.chainT = 3; // '연쇄 암살': a kill within 3 s brings the step back
          if (shows(h)) vb(h, 'asStep', R1(x0), R1(z0), R1(x1), R1(z1), h.key);
          if (!h.auth) return;
          const ang = Math.atan2(z1 - z0, x1 - x0), d = Math.max(0.6, U.dist(x0, z0, x1, z1)), up = 1 + 0.15 * cv(h, 'asStep');
          C.line(x0, z0, ang, d, 2.2, (t) => C.damage(t, 34 * up * s.lanceMult * s.dmgMult, { source: 'skill', by: h, kx: Math.cos(ang), kz: Math.sin(ang), knock: 4 }));
        } },
      { name: '그림자 은신', icon: 'mask', kind: 'self', cd: 13,
        desc: '3초 동안 모습을 감춤: 적이 나를 놓치고 이동 속도 +35%. 공격하면 풀리지만 그 공격은 2.5배 치명타',
        up: '은신 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h) {
          h.stealthT = 3 + extra(h.stats);
          if (shows(h)) vb(h, 'asVanish', R1(h.x), R1(h.z), h.key);
          if (h.auth) for (const e of G.Enemies.list) if (e.target === h) e.tgT = 0;
        } },
      { name: '죽음의 표식', icon: 'skull', kind: 'aim', cd: 12, range: 20, line: () => ({ len: 20, w: 0.6 }),
        desc: '조준한 곳의 적에게 표식: 3초 뒤 그동안 받은 피해의 40%가 한꺼번에 터짐. 표식된 적이 쓰러지면 그림자 걸음·은신 대기시간 초기화',
        up: '표식 폭발 <b>+40%</b>',
        use(h, a) {
          if (!h.auth) { if (h.drive === 'input') G.Audio.play('markDeath'); return; }
          const t = markTarget(h, a);
          if (!t) return;
          t.dMark = { by: h, acc: 0, until: G.Game.time + 3, mult: h.stats.meteorMult, uid: t.uid };
          CL.dmarks.push(t);
          markEnemy(t, 3, 2);
          G.Net.vis('sfx', 'markDeath');
        } },
    ],
    ult: { name: '오망성 처형', icon: 'pentagram', desc: '그림자가 되어(무적) 조준한 곳 둘레를 다섯 번 가로지르며 바닥에 보랏빛 오망성을 새김: 선마다 지나간 적을 벰. 새긴 별이 터지며 안의 적에게 큰 피해, 체력이 20% 아래로 남은 적(보스 제외)은 즉시 처형. 마지막에 별 한가운데로 내려서며 가장 강한 적에게 반드시 치명타인 일격' },
    // every stab: out of the shadows it is a sure crit at 2.5×, after a shadow step a sure crit
    swingMod(h) {
      h.stabT = 0.13;
      if (h.stealthT > 0) { h.stealthT = 0; if (shows(h)) vb(h, 'asAmbush', R1(h.x), R1(h.z)); return AMBUSH; }
      if (h.critNextT > 0) { h.critNextT = 0; return SURE; }
      return null;
    },
    anim(h, dt) {
      const d = h.parts.daggers;
      if (!d) return;
      h.stabT = Math.max(0, (h.stabT || 0) - dt);
      const k = h.stabT > 0 ? Math.sin((1 - h.stabT / 0.13) * Math.PI) : 0, side = (h.swingSide || 1) > 0 ? 1 : 0;
      for (let i = 0; i < 2; i++) d[i].position.z = -0.15 - (i === side ? k * 0.6 : 0);
    },
    cdK: (h, i) => (i === 1 ? 1 - 0.1 * cv(h, 'asStep') : 1),
    onHitK(h, t, dealt, crit, killed) {
      if (killed && h.chainT > 0 && cv(h, 'asChain')) { h.chainT = 0; G.Net.vis('cdReset', h.key, 1); }
    },
    // the shadow is untouchable for the whole star, and unseen until it lands in the middle
    immune: (h) => h.ultT > 0,
    hidden: (h) => h.hideT > 0,
    ultStart(h) {
      const p = ultSpot(h, 14, 4), R = 5.5, a0 = R2(h.facing);
      G.Net.vis('ultFx', 'assassin', R1(h.x), R1(h.z), h.key);
      G.Net.vis('asStar', uid(h), R1(p.x), R1(p.z), R, a0, h.key);
      const s = h.stats, pts = starPts(R1(p.x), R1(p.z), R, a0);
      // five cuts, one per line of the star
      for (let k = 0; k < 5; k++) {
        const ax = pts[k * 2], az = pts[k * 2 + 1], bx = pts[k * 2 + 2], bz = pts[k * 2 + 3];
        const ang = Math.atan2(bz - az, bx - ax), len = U.dist(ax, az, bx, bz);
        G.Enemies.later(STAR_T0 + (k + 1) * STAR_STEP, () => C.line(ax, az, ang, len, 3.2, (t) => C.damage(t, 34 * s.dmgMult, { source: 'ult', by: h, kx: Math.cos(ang + 1.57), kz: Math.sin(ang + 1.57), knock: 4 })));
      }
      // the star goes off: everything inside, and whoever it leaves nearly dead is finished
      G.Enemies.later(STAR_BOOM, () => {
        const list = [];
        C.forEachTarget(p.x, p.z, R + 1, (t) => list.push(t));
        for (const t of list) C.damage(t, 95 * s.dmgMult, { source: 'ult', cls: 'crit', by: h });
        for (const t of list) {
          if (!t.alive || t.isBoss || hpFrac(t) >= 0.2) continue;
          G.Net.vis('asExec', R1(t.x), R1(t.z));
          C.damage(t, t.hp * 3 + 50, { canCrit: false, source: 'ult', cls: 'crit', by: h });
        }
        // the coup de grâce on whoever is strongest
        let best = null, bk = -1;
        C.forEachTarget(p.x, p.z, R + 2, (t) => { const k = (t.isBoss ? 1e7 : 0) + (t.elite ? 1e5 : 0) + (t.hp || 0); if (k > bk) { bk = k; best = t; } });
        if (best) { G.Net.vis('asCut', R1(p.x), R1(p.z), R1(best.x), R1(best.z)); C.damage(best, 138 * s.dmgMult, { crit: true, source: 'ult', by: h }); }
      });
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const hood = add(new THREE.ConeGeometry(0.33, 0.66, 10), M.dark, 0, 2.0, 0.06);
      hood.rotation.x = 0.22;
      add(new THREE.BoxGeometry(0.4, 0.13, 0.08), M.dark, 0, 1.76, -0.21);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.08, 0.035, 0.02), M.glow, sx * 0.08, 1.8, -0.255);
      const sc = add(new THREE.PlaneGeometry(0.22, 0.9), M.cape, 0.12, 1.3, 0.3);
      sc.rotation.set(0.35, 0, 0.1);
      // the two daggers, held low and forward; each stab thrusts one of them out
      h.parts.daggers = [-1, 1].map((sx) => {
        const d = add(new THREE.ConeGeometry(0.055, 0.62, 4), M.steel, sx * 0.5, 1.0, -0.15);
        d.rotation.x = -Math.PI / 2;
        const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.18, 6), M.dark);
        grip.position.y = -0.4;
        d.add(grip);
        h.geos.push(grip.geometry);
        return d;
      });
    },
    look(h) {
      if (h.hideT > 0) return; // nothing gives away where the shadow went
      if (Math.random() < 0.6) G.FX.smoke(h.x + U.rand(-0.5, 0.5), h.y + U.rand(0.3, 1.4), h.z + U.rand(-0.5, 0.5), 1, 0x2a1a3a, 1.2, 1);
    },
  });
  cards('assassin', [
    UPD('asStep', '그림자 발걸음', 'blink', 'common', 3, (l) => `그림자 걸음 대기시간 <b>-${10 * l}%</b>, 지나간 길의 피해 <b>+${15 * l}%</b>`, addStat('asStep', 1)),
    UPD('asChain', '연쇄 암살', 'dagger', 'epic', 1, () => '그림자 걸음 뒤 3초 안에 적을 쓰러뜨리면 그림자 걸음 대기시간이 <b>바로</b> 돌아옴', addStat('asChain', 1)),
    UPD('asExec', '처형자의 눈', 'skull', 'legendary', 1, () => '급소가 체력 <b>45%</b> 아래인 적에게 통하고, 피해 <b>1.8배</b>(보스 1.4배)', addStat('asExec', 1)),
  ]);
  // the pentagram: five points on a circle, joined every second one (0, 2, 4, 1, 3, back to 0);
  // worked out from rounded numbers so every machine draws the same star
  const STAR_T0 = 0.2, STAR_STEP = 0.16, STAR_BOOM = 0.2 + 0.16 * 5 + 0.35;
  function starPts(x, z, R, a0) {
    const out = [];
    for (let i = 0; i <= 5; i++) { const k = (i * 2) % 5, a = a0 + (k / 5) * TAU; out.push(x + Math.cos(a) * R, z + Math.sin(a) * R); }
    return out;
  }
  // the death mark lands on the enemy closest to the chosen spot, else the first one down the aim
  function markTarget(h, a) {
    let best = null, bd = 36;
    C.forEachTarget(a.x, a.z, 6, (t) => { const d = U.dist2(a.x, a.z, t.x, t.z); if (d < bd) { bd = d; best = t; } });
    if (best) return best;
    let bp = 1e9;
    C.line(h.x, h.z, a.ang, 20, 3, (t, p) => { if (p < bp) { bp = p; best = t; } });
    return best;
  }

  // ---------- 9. chronomancer: bends time ----------
  def({
    id: 'chrono', tier: 3, name: '시간술사', role: '시간을 비틀어 싸움을 다스리는 마법사', emblem: 'clock', css: '#8fe0d0', energy: 0x7fffe0, ultDur: 4,
    trait: { name: '느린 시간', desc: '주변 6m의 적과 적 탄이 20% 느려집니다. 기본 공격에 맞은 적은 1.5초 동안 30% 둔화.' },
    basic: { name: '시간 구슬', icon: 'orb', desc: '맞은 적을 느리게 만드는 시간의 구슬', spread: 0.12, sfx: 'tick' },
    // (the orb was 18: the fastest clear late, 5.1 s, its past self doubling every card; 17 barely moved it)
    stats(s) { s.maxHp = 95; s.dmg = 16; s.fireRate = 3.7; s.projSpeed = 30; s.projLife = 0.8; s.projSize = 1.1; },
    skills: [
      { name: '과거의 잔상', icon: 'pastself', kind: 'self', cd: 10,
        desc: '6초 동안 1초 전의 내가 잔상으로 나타나 내가 지나온 길을 그대로 따라오며, 내 기본 공격을 1초 늦게 똑같이 쏨(피해 40%, 둔화와 카드 효과도 그대로). 잔상이 나타날 때와 사라질 때 시간 파문이 터져 4m 안의 적에게 피해를 주고 1.5초 동안 느리게 함',
        up: '잔상 피해 <b>+45%</b>, 유지 <b>+20%</b>',
        use(h, a) {
          if (shows(h)) vb(h, 'chEcho', sid(h, 1, a.q), R1(6 * h.stats.lanceWidth + 1.5 * cv(h, 'chEcho')), h.key);
        } },
      { name: '시간 역행', icon: 'rewind', kind: 'self', cd: 14,
        desc: '3초 전의 자리와 체력으로 되돌아감(지금 체력이 더 높으면 그대로). 떠난 자리의 잔상이 터지며 적을 밀쳐냄',
        up: '시간 역행 대기시간 <b>-15%</b>',
        use(h) {
          const p = h.hist && h.hist[0];
          if (!p) return;
          const x0 = h.x, z0 = h.z;
          if (h.drive === 'input') { h.x = p[0]; h.z = p[1]; h.vx = 0; h.vz = 0; h.invuln = Math.max(h.invuln, 0.5); }
          if (shows(h)) vb(h, 'chRewind', R1(x0), R1(z0), R1(p[0]), R1(p[1]), h.key);
          h.hist.length = 0;
          if (!h.auth) return;
          if (p[2] > h.hp + 1) {
            const d = Math.min(h.stats.maxHp, p[2]) - h.hp;
            h.hp += d;
            G.Net.vis('heal', R1(p[0]), R1(p[1]), Math.round(d));
          }
          C.forEachTarget(x0, z0, 5, (t) => {
            const dx = t.x - x0, dz = t.z - z0, d = Math.hypot(dx, dz) || 1;
            C.damage(t, 45 * h.stats.dmgMult, { canCrit: false, kx: dx / d, kz: dz / d, knock: 12, source: 'skill', by: h });
          });
        } },
      { name: '가속', icon: 'haste', kind: 'self', cd: 16,
        desc: '자신과 10m 안 동료가 5초 동안 이동·공격 속도 +30%, 그동안 스킬 대기시간이 두 배 빨리 돎',
        up: '가속 지속 <b>+1초</b>, 범위 <b>+15%</b>',
        use(h) {
          if (shows(h)) vb(h, 'chHasteFx', R1(h.x), R1(h.z), h.key);
          if (!h.auth) return;
          const s = h.stats, r = 10 * s.meteorRadius, dur = 5 + (s.meteorMult - 1) * 2.5;
          const keys = HS.list.filter((o) => o.alive && U.dist2(o.x, o.z, h.x, h.z) < r * r).map((o) => o.key);
          G.Net.vis('chHaste', R1(dur), ...keys);
        } },
    ],
    ult: { name: '멈춘 시간', icon: 'clock', desc: '발밑에 거대한 시계가 펼쳐지며 4초 동안 모든 적과 적 탄이 멈춤(보스는 크게 느려짐). 멈춘 동안 적이 받은 피해의 75%가 쌓여 있다가 시간이 다시 흐르는 순간 한꺼번에 터지고, 시계 둘레 12m에 충격파' },
    // the past self (S1) copies every shot a second late: each machine records them as its copy fires
    onShot(h) {
      const s = h.echoS;
      if (s && !s.dead) s.q.push({ at: G.Game.time, ang: Math.atan2(h.aimZ - h.z, h.aimX - h.x) });
      return null;
    },
    // '무거운 시간': whatever is slowed takes more from the chronomancer (bosses keep their slow apart)
    dealtK: (h, t) => {
      const L = cv(h, 'chSlow');
      return L && (t.slow > 0 || (t.boss && t.boss.slowT > 0)) ? 1 + 0.05 * L : 1;
    },
    ultStart(h) {
      G.Net.vis('ultFx', 'chrono', R1(h.x), R1(h.z), h.key);
      G.Net.vis('chStop', 4 + cv(h, 'chDebt'), R1(h.x), R1(h.z), h.key); // ('시간의 빚': a second longer)
      CL.stopBy = h;
      for (const e of G.Enemies.list) e.stopAcc = 0;
      for (const t of G.Bosses.targets) if (t.boss) t.boss.stopAcc = 0;
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const halo = new THREE.Group();
      halo.position.set(0, 1.55, 0.34);
      h.body.add(halo);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 6, 32), M.gold);
      halo.add(ring);
      h.geos.push(ring.geometry);
      for (let i = 0; i < 12; i++) {
        const tk = new THREE.Mesh(new THREE.BoxGeometry(0.03, i % 3 ? 0.06 : 0.12, 0.03), M.glow);
        const a = (i / 12) * TAU;
        tk.position.set(Math.sin(a) * 0.43, Math.cos(a) * 0.43, 0);
        tk.rotation.z = -a;
        halo.add(tk);
        h.geos.push(tk.geometry);
      }
      const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.34, 0.02).translate(0, 0.17, 0), M.glow);
      const hand2 = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.24, 0.02).translate(0, 0.12, 0), M.gold);
      halo.add(hand1, hand2);
      h.geos.push(hand1.geometry, hand2.geometry);
      h.parts.hands = [hand1, hand2];
      const hg = new THREE.Group();
      hg.position.set(-0.5, 1.25, -0.2);
      h.body.add(hg);
      for (const sy of [1, -1]) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 8), M.glow);
        c.position.y = sy * 0.09; c.rotation.x = sy > 0 ? Math.PI : 0;
        hg.add(c);
        h.geos.push(c.geometry);
      }
      h.parts.glass = hg;
      add(new THREE.TorusGeometry(0.27, 0.03, 6, 18), M.gold, 0, 2.0, 0).rotation.x = Math.PI / 2;
    },
    anim(h, dt, t) {
      const hn = h.parts.hands;
      if (hn) { const k = h.ultT > 0 ? 0.15 : 1; hn[0].rotation.z = -t * 2.4 * k; hn[1].rotation.z = -t * 0.2 * k; }
      if (h.parts.glass) { h.parts.glass.rotation.z = Math.sin(t * 1.3) * 0.4; h.parts.glass.position.y = 1.25 + Math.sin(t * 2.2) * 0.06; }
    },
    look(h) { if (Math.random() < 0.4) G.FX.trail(h.x + U.rand(-0.8, 0.8), h.y + U.rand(0.4, 2.2), h.z + U.rand(-0.8, 0.8), 0x7fffe0, 0.4, 0.6, 2); },
  });
  cards('chrono', [
    UPD('chSlow', '무거운 시간', 'hourglass', 'common', 3, (l) => `시간 구슬의 둔화가 <b>${30 + 10 * l}%</b>, <b>${(1.5 + 0.5 * l).toFixed(1)}초</b>로 늘고, 느려진 적에게 주는 피해 <b>+${5 * l}%</b>`, addStat('chSlow', 1)),
    UPD('chEcho', '짙은 잔상', 'pastself', 'epic', 2, (l) => `과거의 잔상이 내 공격을 <b>${40 + 20 * l}%</b> 피해로 따라 쏘고, <b>${(1.5 * l).toFixed(1)}초</b> 더 머묾`, addStat('chEcho', 1)),
    UPD('chDebt', '시간의 빚', 'clock', 'legendary', 1, () => '멈춘 시간 <b>+1초</b>, 쌓인 피해가 75% 대신 <b>120%</b>로 터짐', addStat('chDebt', 1)),
  ]);

  // ---------- 10. gunslinger: six shots, then reload ----------
  def({
    id: 'gunslinger', tier: 2, name: '총잡이', role: '여섯 발로 승부하는 무법자', emblem: 'gun', css: '#e8c07a', energy: 0xffc46a, ultDur: 1.75, orb: false, ammo: 6,
    trait: { name: '마지막 한 발', desc: '탄창의 마지막 한 발은 피해 2배에 반드시 치명타이고, 적 하나를 더 꿰뚫습니다. 재장전이 끝나면 1.5초 동안 이동 속도 +20%.' },
    basic: { name: '리볼버', icon: 'gun', desc: '여섯 발을 다 쏘면 재장전(약 1.1초). 남은 탄은 저절로 채워지지 않음', spread: 0.05, sfx: 'gun' },
    stats(s) { s.maxHp = 100; s.speed *= 1.05; s.dmg = 25; s.fireRate = 4.9; s.projSpeed = 64; s.projLife = 0.5; s.projSize = 0.8; s.crit += 0.08; },
    skills: [
      { name: '패닝', icon: 'fan', kind: 'aim', cd: 6, line: () => ({ len: 20, w: 7 }),
        desc: '남은 총알을 조준한 쪽 부채꼴로 순식간에 모두 쏟아붓고 바로 재장전(최소 3발, 한 발당 피해 +50%)',
        up: '패닝 피해 <b>+45%</b>',
        use(h, a) {
          // (at least 3 rounds and +50% each, from 2 and +30%: with no cards the gun cleared a wave the
          // slowest of all, 27.8 s, and fanning is its one way to hit many)
          const n = Math.max(3, h.ammo || 0);
          h.ammo = 6; h.reloadT = 0; h.facing = a.ang;
          if (shows(h)) vb(h, 'gsFan', R1(h.x), R1(h.z), R2(a.ang), n, h.key);
          if (h.auth) fanShots(h, h.x, h.z, a.ang, n, false);
        } },
      { name: '구르기', icon: 'roll', kind: 'aim', dir: 'move', cd: 4,
        desc: '움직이는 쪽(멈춰 있으면 조준한 쪽)으로 7m 굴러 피하고(무적) 탄창을 바로 채움',
        up: '구르기 대기시간 <b>-15%</b>',
        use(h, a) {
          if (h.drive === 'input') { h.dashDir = { x: Math.cos(a.ang), z: Math.sin(a.ang) }; h.dashT = 7 / 46; h.invuln = Math.max(h.invuln, 0.4); }
          h.ammo = 6; h.reloadT = 0;
          if (shows(h)) vb(h, 'gsRoll', R1(h.x), R1(h.z), R2(a.ang), h.key);
        } },
      { name: '올가미', icon: 'lasso', kind: 'aim', cd: 9, range: 14, line: () => ({ len: 14, w: 1.2 }),
        desc: '올가미를 던져 처음 걸린 적을 내 앞으로 끌어오고 1.5초 기절. 보스에게 걸면 내가 보스 앞으로 날아감',
        up: '올가미 피해 <b>+40%</b>',
        use(h, a) {
          const s = h.stats, ang = a.ang, R = 14;
          let first = null, bp = 1e9;
          C.line(h.x, h.z, ang, R, 1.8, (t, p) => { if (p < bp) { bp = p; first = t; } });
          const ex = first ? first.x : h.x + Math.cos(ang) * R, ez = first ? first.z : h.z + Math.sin(ang) * R;
          if (shows(h)) vb(h, 'gsLasso', R1(h.x), R1(h.z), R1(ex), R1(ez), h.key);
          if (first && first.isBoss && h.drive === 'input') yank(h, ex, ez);
          if (!h.auth || !first) return;
          C.damage(first, 25 * s.meteorMult * s.dmgMult, { source: 'skill', by: h });
          if (first.isBoss) { if (h.drive !== 'input') G.Net.vis('gsYank', h.key, R1(ex), R1(ez)); return; }
          if (first.pullTo) first.pullTo(h.x + Math.cos(ang) * 2.2, h.z + Math.sin(ang) * 2.2);
          stun(first, 1.5);
        } },
    ],
    ult: { name: '황혼의 결투', icon: 'coin', desc: '금화를 튕겨 올리는 동안 앞쪽 18m 안의 적에게 조준점을 최대 12개 겁니다(강한 적부터, 한 적에 4개, 보스는 3개까지). 금화가 땅에 닿는 순간 조준한 수만큼 몰아 쏘며 모두 반드시 치명타. 쓰러뜨린 탄은 가까운 적에게 튕기고, 마지막 한 발은 피해 2배로 일직선을 꿰뚫음. 쏘고 나면 탄창이 가득 참' },
    canFire: (h) => !(h.reloadT > 0),
    // ('마지막 두 발': the round before the last is a big one too; '폭발 탄두': the last one bursts)
    onShot(h) {
      h.ammo = Math.max(0, (h.ammo == null ? 6 : h.ammo) - 1);
      if (h.ammo > 0) return h.ammo === 1 && cv(h, 'gsLast2') ? GS_BIG2 : null;
      h.reloadT = reloadTime(h);
      if (h === G.Player) G.Audio.play('reloadStart');
      return cv(h, 'gsBoom') ? GS_LAST_BOOM : GS_LAST;
    },
    // the gun reloads only once the cylinder is empty (rolling and fanning refill it on purpose);
    // rounds left over stay where they are, however long you wait
    timers(h, dt) {
      if (!(h.reloadT > 0)) return;
      h.reloadT -= dt;
      if (h.reloadT <= 0) { h.reloadT = 0; h.ammo = 6; h.speedT = 1.5; if (h === G.Player) G.Audio.play('reload'); }
    },
    // Co-op: another machine's copy of this gun fires exactly the rounds its owner fired. The owner
    // reports its cylinder (am = rounds left, +8 while reloading); every round that disappears
    // since the last report is one shot, and the one that empties it is the big last round.
    // A refill (reload done, a roll, fanning) is not a shot. hero.js never fires such a copy from
    // the trigger flag (remoteFire).
    remoteFire: true,
    netAmmo: (h) => (h.ammo | 0) + (h.reloadT > 0 ? 8 : 0),
    syncAmmo(h, am) {
      const ammo = Math.min(6, am & 7), reloading = !!(am & 8);
      const prev = h.netAmmo == null ? ammo : h.netAmmo;
      h.netAmmo = ammo;
      if (ammo < prev && h.alive) {
        h.ammo = prev; h.reloadT = 0;
        if (h.net) { h.aimX = h.net.ax; h.aimZ = h.net.az; }
        for (let i = prev - ammo; i > 0; i--) h.fire();
        h.echoQ.length = 0; // its owner's echoes arrive as rounds of their own
      }
      h.ammo = ammo;
      if (reloading) { if (!(h.reloadT > 0)) h.reloadT = reloadTime(h); }
      else h.reloadT = 0;
    },
    // 황혼의 결투: the marks are chosen once, at the start, and every machine is told whom (gsDuel);
    // the shots land here as the coin hits the ground
    ultStart(h) {
      const a0 = Math.atan2(h.aimZ - h.z, h.aimX - h.x), x0 = h.x, z0 = h.z, s = h.stats;
      const list = duelMarks(h, a0), refs = [];
      for (const t of list) refs.push(t.isBoss ? 1 : 0, t.isBoss ? Math.max(0, G.Bosses.targets.indexOf(t)) : t.id);
      G.Net.vis('ultFx', 'gunslinger', R1(x0), R1(z0), h.key);
      G.Net.vis('gsDuel', R1(x0), R1(z0), R2(a0), h.key, refs);
      const n = list.length || DU.air, two = cv(h, 'gsLast2');
      for (let i = 0; i < n; i++) {
        G.Enemies.later(DU.fire + i * DU.shot, () => {
          if (!h.alive) return;
          const last = i === n - 1;
          // a mark on someone who fell meanwhile goes to whoever is nearest them
          let t = list[i] || null;
          if (t && !t.alive) t = t.isBoss ? null : C.nearest(t.x, t.z, DU.ricoR);
          const ang = t ? Math.atan2(t.z - h.z, t.x - h.x) : airAng(a0, i, n);
          const dmg = s.dmg * s.dmgMult * DU.k * (last || (two && i === n - 2) ? 2 : 1);
          const o = { crit: true, source: 'ult', by: h, kx: Math.cos(ang), kz: Math.sin(ang), knock: last ? 9 : 4 };
          if (t) {
            const was = t.alive;
            C.damage(t, dmg, o);
            // a round that drops its man flies on to the next nearest
            if (was && !t.alive && !t.isBoss) {
              const nx = C.nearest(t.x, t.z, DU.ricoR, new Set([t]));
              if (nx) { C.damage(nx, dmg * DU.rico, Object.assign({}, o, { knock: 3 })); G.Net.vis('gsBounce', R1(t.x), R1(t.z), R1(nx.x), R1(nx.z)); }
            }
          }
          if (!last) return;
          // the last round goes straight through everything down its line
          const own = t && (t.boss || t);
          C.line(h.x, h.z, ang, DU.pierce, DU.pierceW, (e) => { if (e !== t && (e.boss || e) !== own) C.damage(e, dmg, o); });
          if (t && cv(h, 'gsBoom')) C.explodeAt(t.x, t.z, 3.5, dmg * 0.6, 0xffc46a, 0.1, h);
        });
      }
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      add(new THREE.CylinderGeometry(0.52, 0.52, 0.035, 18), M.cape, 0, 1.98, 0);
      add(new THREE.CylinderGeometry(0.23, 0.27, 0.26, 12), M.cape, 0, 2.12, 0);
      add(new THREE.TorusGeometry(0.255, 0.025, 6, 16), M.dark, 0, 2.02, 0).rotation.x = Math.PI / 2;
      const bd = add(new THREE.TorusGeometry(0.36, 0.04, 6, 18), M.dark, 0, 1.3, 0);
      bd.rotation.set(Math.PI / 2, 0.55, 0);
      const gun = new THREE.Group();
      gun.position.set(0.55, 1.12, -0.25);
      h.body.add(gun);
      const parts = [
        [new THREE.BoxGeometry(0.08, 0.2, 0.1), M.dark, 0, -0.08, 0.05],
        [new THREE.CylinderGeometry(0.035, 0.035, 0.42, 8).rotateX(Math.PI / 2), M.steel, 0, 0.04, -0.16],
        [new THREE.CylinderGeometry(0.075, 0.075, 0.12, 8).rotateX(Math.PI / 2), M.steel, 0, 0.03, -0.02],
      ];
      for (const [g, m, x, y, z] of parts) { const me = new THREE.Mesh(g, m); me.position.set(x, y, z); me.castShadow = true; gun.add(me); h.geos.push(g); }
      h.parts.gun = gun;
    },
    anim(h, dt, t) {
      const g = h.parts.gun;
      if (!g) return;
      // a spin of the revolver while it reloads
      g.rotation.x = h.reloadT > 0 ? g.rotation.x - dt * 18 : U.damp(g.rotation.x % TAU, 0, 12, dt);
    },
    look(h) { if (Math.random() < 0.3) G.FX.trail(h.x + U.rand(-0.6, 0.6), h.y + U.rand(0.6, 2), h.z + U.rand(-0.6, 0.6), 0xffc46a, 0.4, 0.4, 2); },
  });
  // ('빠른 장전' takes 40% off; since BUILD 76 it is one rare card, from three commons of 15%)
  const reloadTime = (h) => U.clamp(1.1 * (5.2 / h.stats.fireRate), 0.45, 1.3) * (cv(h, 'gsReload') ? 0.6 : 1);
  // (the big rounds also pierce one more: without cards the gun was the slowest of all to clear a
  // crowd, 27.8 s; piercing three or two made it the fastest with a few cards, 9.8 / 9.9 s)
  const GS_LAST = { dmgK: 2, crit: true, color: 0xffffff, pierce: 1 }, GS_LAST_BOOM = { dmgK: 2, crit: true, color: 0xffe0a0, boom: 3.5, pierce: 1 };
  const GS_BIG2 = { dmgK: 2, crit: true, color: 0xfff0d0, pierce: 1 };
  cards('gunslinger', [
    UPD('gsReload', '빠른 장전', 'roll', 'rare', 1, () => '재장전 시간 <b>-40%</b>', addStat('gsReload', 1)),
    UPD('gsLast2', '마지막 두 발', 'gun', 'epic', 1, () => '탄창의 끝에서 두 번째 탄도 <b>마지막 한 발</b>처럼 피해 2배에 반드시 치명타', addStat('gsLast2', 1)),
    UPD('gsBoom', '폭발 탄두', 'burst', 'legendary', 1, () => '마지막 한 발이 맞은 자리에서 <b>폭발</b>: 3.5m 안의 적에게 그 탄 피해의 60%', addStat('gsBoom', 1)),
  ]);
  // 황혼의 결투 (BUILD 76, from 동전 도탄): the coin goes up, marks snap on one by one, the coin lands and
  // the gun fans them all. lock0/lockStep: when each mark snaps on (shot order); fire/shot: the coin
  // lands and the rounds go out; marks: at most, cap: per enemy (a boss counts as one), r/arc: reach
  // and half the cone toward the aim (anyone within reach if the cone is empty); k: × the gun's damage
  // per round (always critical), the last ×2 and through everything down a pierce × pierceW line;
  // rico: a round that kills flies on to the nearest within ricoR for that much; air: rounds fired at
  // nothing when nobody is there
  // (k 2.8, a boss 3 marks: at k 4.4 and 4 it scored ST 1251 / AoE 5227 / boss 1383 against the coins'
  // 581 / 3027 / 508)
  const DU = { lock0: 0.16, lockStep: 0.055, fire: 1.05, shot: 0.034, marks: 12, cap: 4, capBoss: 3, r: 18, arc: 1.05, k: 2.8, rico: 0.6, ricoR: 8, pierce: 20, pierceW: 1.6, air: 6 };
  CL.DU = DU;
  const airAng = (a0, i, n) => a0 + (n > 1 ? (i / (n - 1) - 0.5) * DU.arc * 1.2 : 0);
  // whom: everyone within reach in front, the strong first (boss, elite), then the nearest the aim;
  // one mark each round and round until twelve, at most four on one. The rounds then sweep across
  // from one side to the other, and the strongest takes the last
  function duelMarks(h, a0) {
    const units = [], seen = new Set();
    const take = (cone) => C.forEachTarget(h.x, h.z, DU.r, (t) => {
      const u = t.boss || t;
      if (seen.has(u) || (t.spawnT > 0)) return;
      if (cone && Math.abs(U.angleDiff(a0, Math.atan2(t.z - h.z, t.x - h.x))) > DU.arc) return;
      seen.add(u); units.push(t);
    });
    take(true);
    if (!units.length) take(false);
    if (!units.length) return [];
    const rank = (t) => (t.isBoss ? 3 : t.elite ? 2 : 1);
    units.sort((a, b) => rank(b) - rank(a) || U.dist2(a.x, a.z, h.aimX, h.aimZ) - U.dist2(b.x, b.z, h.aimX, h.aimZ));
    const list = [];
    for (let pass = 0; pass < DU.cap && list.length < DU.marks; pass++) for (const t of units) { if (list.length >= DU.marks) break; if (pass < (t.isBoss ? DU.capBoss : DU.cap)) list.push(t); }
    const top = units[0], rest = list.slice();
    rest.splice(rest.lastIndexOf(top), 1);
    const side = (t) => U.angleDiff(a0, Math.atan2(t.z - h.z, t.x - h.x));
    rest.sort((a, b) => side(a) - side(b));
    rest.push(top);
    return rest;
  }
  function fanShots(h, x, z, ang, n, cos) {
    const s = h.stats;
    for (let k = 0; k < n; k++) {
      const b = ang + (n > 1 ? (k / (n - 1) - 0.5) * 0.55 : 0), last = k === n - 1;
      G.Proj.spawnPlayer({ x: x + Math.cos(b) * 0.7, z: z + Math.sin(b) * 0.7, y: hy(x, z) + 1.35, angle: b, speed: s.projSpeed, life: s.projLife,
        dmg: s.dmg * s.dmgMult * 1.5 * s.lanceMult * (last ? 2 : 1), size: s.projSize, pierce: s.pierce + (last ? 1 : 0), ricochet: s.ricochet, homing: s.homing,
        color: last ? 0xffffff : 0xffd27a, source: 'bolt', procs: true, by: h, cos, crit: last, boom: last && cv(h, 'gsBoom') ? 3.5 : 0 });
    }
  }
  // a lasso on a boss pulls the gunslinger to it instead
  function yank(h, x, z) {
    const d = U.dist(h.x, h.z, x, z) - 3;
    if (d <= 0.5) return;
    const ang = Math.atan2(z - h.z, x - h.x);
    h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) };
    h.dashT = d / 46;
    h.invuln = Math.max(h.invuln, h.dashT + 0.25);
  }

  // ================= what the hero code asks =================
  CL.resetHero = function (h) {
    h.stealthT = 0; h.hasteT = 0; h.rageT = 0; h.critNextT = 0; h.shieldHp = 0; h.shieldT = 0; h.surgeT = 0; h.speedT = 0;
    h.bStore = 0; h.fTick = 0; h.bTick = 0; h.wTick = 0; h.spinA = 0; h.ultExt = 0; h.hist = []; h.histT = 0; h.auraT = 0;
    h.ammo = h.cls.ammo || 0; h.reloadT = 0; h.netAmmo = null; h.swingSide = 1; h.combo = 0; h.res = 0;
    h.form = 0; h.song = 0; h.parryT = 0; h.formT = 0; h.ultAng = 0; h.windT = 0; h.hideT = 0; h.ultHeal = 0;
    h.clBurst = null; h.chainT = 0; h.encoreT = 0; h.prevSong = 0; h.nkGate = null;
    if (h.cls.reset) h.cls.reset(h);
  };
  // every machine: the timers of buffs that the caster and the host both set
  const TIMERS = ['stealthT', 'hasteT', 'rageT', 'critNextT', 'surgeT', 'speedT', 'parryT', 'formT', 'windT', 'hideT', 'ocT', 'chainT', 'encoreT'];
  CL.TIMERS = TIMERS;
  CL.timers = function (h, dt) {
    for (const k of TIMERS) if (h[k] > 0) h[k] = Math.max(0, h[k] - dt);
    if (h.shieldT > 0) { h.shieldT -= dt; if (h.shieldT <= 0 && h.auth) { h.shieldT = 0; h.shieldHp = 0; lightBurst(h); } }
    if (h.cls.timers) h.cls.timers(h, dt);
    // where the chronomancer was, for the rewind (kept by the caster and the host)
    if (h.cls.id === 'chrono' && (h.drive === 'input' || h.auth)) {
      h.histT -= dt;
      if (h.histT <= 0) { h.histT = 0.1; h.hist.push([h.x, h.z, h.hp]); if (h.hist.length > 30) h.hist.shift(); }
    }
  };
  // the authoritative machine, every frame: the cleric's aura, and whatever a character ticks itself
  CL.tick = function (h, dt) {
    if (h.cls.tick) h.cls.tick(h, dt);
    if (h.cls.id !== 'cleric') return;
    h.auraT = (h.auraT || 0) - dt;
    if (h.auraT > 0) return;
    h.auraT = 1;
    // ('넓은 은총' reaches further and mends more; '심판의 빛' smites the strongest near with each pulse)
    const L = cv(h, 'clAura'), r = 8 + 2 * L;
    for (const o of HS.list) if (o.alive && U.dist2(o.x, o.z, h.x, h.z) < r * r) o.heal(1.5 + 0.5 * L, true, h);
    if (cv(h, 'clJudge') && h.alive) {
      const t = strongestNear(h.x, h.z, 10);
      if (t) {
        G.Net.vis('clSmite', R1(t.x), R1(t.z));
        C.damage(t, 45 * h.stats.dmgMult, { source: 'skill', cls: 'burn', by: h });
        slow(t, 0.4, 1);
      }
    }
  };
  // what other heroes' auras give this one (the bard's songs): multipliers for attack pace,
  // walking pace and how fast cooldowns run
  const NOAURA = { rate: 1, move: 1, cd: 1 };
  function auras(h) {
    let out = NOAURA;
    for (const o of HS.list) {
      if (!o.alive || !o.cls.aura) continue;
      const a = o.cls.aura(o, h);
      if (!a) continue;
      if (out === NOAURA) out = { rate: 1, move: 1, cd: 1 };
      out.rate *= a.rate || 1; out.move *= a.move || 1; out.cd *= a.cd || 1;
    }
    return out;
  }
  CL.auras = auras;
  CL.rateK = function (h) {
    let k = h.cls.rateK ? h.cls.rateK(h) : 1;
    if (h.hasteT > 0) k *= 1.3;
    if (h.rageT > 0) k *= 1.3;
    for (const s of CL.summons) if (s.kind === 'turret' && !s.dead && U.dist2(s.x, s.z, h.x, h.z) < 36) { k *= 1.15; break; }
    return k * auras(h).rate;
  };
  CL.moveK = function (h) {
    let k = h.cls.moveK ? h.cls.moveK(h) : 1;
    if (h.charging) k *= 0.55;
    if (h.chan) k *= h.cls.skills[h.chan - 1].moveK || 0.7;
    if (h.stealthT > 0) k *= 1.35;
    if (h.hasteT > 0) k *= 1.3;
    if (h.rageT > 0) k *= 1.3;
    if (h.speedT > 0) k *= 1.2;
    if (h.ultT > 0 && !h.cls.ultStill) k *= 1.15;
    return k * auras(h).move;
  };
  CL.cdRate = (h) => (h.hasteT > 0 ? 2 : 1) * auras(h).cd;
  // all damage a hero takes runs through this: traits, blocks, banners and domes
  CL.takenMult = function (h, sx, sz, amount) {
    let m = 1;
    const id = h.cls.id;
    if (id === 'guardian') {
      m *= 0.8;
      if (h.chan === 1 && sx != null && Math.abs(U.angleDiff(h.facing, Math.atan2(sz - h.z, sx - h.x))) < 1.05) {
        m *= 0.2;
        h.bStore = (h.bStore || 0) + (amount || 10);
        G.Net.vis('ring', R1(h.x + Math.cos(h.facing) * 1.3), R1(h.z + Math.sin(h.facing) * 1.3), 0.3, 1.4, 0.2, 0xffd98a);
      }
    }
    if (id === 'berserker' && h.chan === 1) m *= 0.75;
    if (h.cls.takenK) m *= h.cls.takenK(h, sx, sz, amount);
    for (const g of HS.list) if (g !== h && g.alive && g.cls.id === 'guardian' && U.dist2(g.x, g.z, h.x, h.z) < 36) { m *= G.Game.time < (g.holdUntil || 0) ? 0.5 : 0.9; break; }
    for (const d of CL.decoys) if (d.alive && d.kind === 'banner' && U.dist2(d.x, d.z, h.x, h.z) < 25) { m *= 0.75; break; }
    for (const s of CL.summons) if (s.guard && !s.dead && U.dist2(s.x, s.z, h.x, h.z) < s.r * s.r) { m *= s.guard; break; }
    return Math.max(0.12, m);
  };
  // a holy shield soaks the hit first; whatever is left gets through
  CL.absorb = function (h, dmg) {
    if (!(h.shieldHp > 0)) return dmg;
    const a = Math.min(h.shieldHp, dmg);
    h.shieldHp -= a;
    if (h.shieldHp <= 0.5) { h.shieldHp = 0; h.shieldT = 0; G.Net.vis('ring', R1(h.x), R1(h.z), 0.5, 2, 0.3, 0xffeebb); lightBurst(h); }
    return dmg - a;
  };
  // '빛의 반격' (host): a cleric's shield going, by a blow or by time, bursts round whoever wore it
  function lightBurst(o) {
    const b = o.clBurst;
    o.clBurst = null;
    if (!b || !b.by || !b.by.stats) return;
    G.Net.vis('boom', R1(o.x), R1(o.z), 4, 0xfff0b0, 0.05);
    C.forEachTarget(o.x, o.z, 4, (t) => { const dx = t.x - o.x, dz = t.z - o.z, d = Math.hypot(dx, dz) || 1; C.damage(t, 40 * b.n * b.by.stats.dmgMult, { kx: dx / d, kz: dz / d, knock: 8, source: 'skill', cls: 'burn', by: b.by }); });
  }
  // untouchable, unseen, unkillable: whatever a character's moment says (the assassin's star, a
  // berserker winding up its blow, a blademaster mid-cut)
  CL.immune = (h) => !!(h.cls.immune && h.cls.immune(h));
  CL.undying = (h) => !!(h.cls.undying && h.cls.undying(h));
  // what the hero deals: marks, the falconer's long shots, the berserker's blood, the assassin's
  // finishing blows, the cleric's hymn for everyone, a character's own edge, a sacred tree's shade
  CL.dealtMult = function (h, t, o) {
    let m = 1;
    const id = h.cls.id;
    if ((t.markUntil || 0) > G.Game.time) m *= 1.1;
    // turned to gold by an alchemist's stone: everyone's blows bite deeper (classes3.js)
    if ((t.goldUntil || 0) > G.Game.time) m *= CL.GOLD_K || 1.3;
    if (id === 'ranger' && U.dist2(h.x, h.z, t.x, t.z) > 196) m *= 1.2;
    else if (id === 'berserker') m *= 1 + 0.5 * lost(h);
    else if (id === 'assassin') {
      // ('처형자의 눈' widens the weak spot and hits it harder)
      const ex = cv(h, 'asExec');
      if (hpFrac(t) < (ex ? 0.45 : 0.3)) m *= t.isBoss ? (ex ? 1.4 : 1.25) : ex ? 1.8 : 1.5;
    }
    if (h.cls.dealtK) m *= h.cls.dealtK(h, t, o || NOOPT);
    for (const q of HS.list) if (q.cls.id === 'cleric' && q.ultT > 0) { m *= 1.2; break; }
    // the engineer's turrets hit their named target harder
    if (o && o.source === 'turret' && h.engMarkUntil > G.Game.time && eid(t) === h.engMarkId) m *= ENG.markK;
    for (const s of CL.summons) if (s.buff && !s.dead && U.dist2(s.x, s.z, h.x, h.z) < s.r * s.r) { m *= s.buff; break; }
    return m;
  };
  const NOOPT = {};
  CL.critBonus = () => 0;
  // after a hit lands (authoritative machine)
  CL.onHit = function (h, t, dealt, crit, killed, o) {
    const id = h.cls.id;
    if (t.dMark && !killed) t.dMark.acc += dealt;
    // the stopped clock keeps count of every blow, to give it all back when time runs again
    if (CL.stopT > 0 && !killed) { const src = t.boss || t; src.stopAcc = (src.stopAcc || 0) + dealt; }
    if (h.cls.onHitK) h.cls.onHitK(h, t, dealt, crit, killed, o);
    if (id === 'ranger' && crit && !killed) markEnemy(t, 4, 1);
    else if (id === 'chrono' && o.source === 'bolt' && !killed) { const L = cv(h, 'chSlow'); slow(t, 0.3 + 0.1 * L, 1.5 + 0.5 * L); }
    // the berserker drinks 6% of its melee damage (trimmed from 8% on request); '피에 굶주림' adds to
    // it, '죽음의 문턱' doubles it at low health
    else if (id === 'berserker' && (o.source === 'melee' || o.source === 'whirl')) {
      const brink = cv(h, 'bzBrink') && h.hp <= h.stats.maxHp * 0.3 ? 2 : 1;
      h.heal(dealt * (0.06 + cv(h, 'bzLeech')) * brink, true);
    }
  };
  // the hit about to land on a hero: true when the character dealt with it itself (a parry)
  CL.onTaken = (h, amount, sx, sz) => !!(h.cls.onTaken && h.cls.onTaken(h, amount, sx, sz));
  // a skill as it shows right now (the druid's change with its form), and the basic attack
  CL.skillView = (h, i) => { const sk = h.cls.skills[i - 1]; return (sk.view && sk.view(h)) || sk; };
  CL.basicOf = (h) => (h.cls.basicOf ? h.cls.basicOf(h) : h.cls.basic);
  // a character's gauge (souls, momentum), counted on the authoritative machine
  CL.gain = (h, n) => { const r = h.cls.resource; if (r) h.res = U.clamp((h.res || 0) + n, 0, r.max); };
  CL.onKill = function (e) {
    const h = e.lastBy;
    if (e.dMark) { const by = e.dMark.by; e.dMark = null; if (by) G.Net.vis('cdReset', by.key, 3); }
    for (const o of HS.list) if (o.alive && o.cls.onNearKill) o.cls.onNearKill(o, e);
    if (!h || !h.cls) return;
    // the pyromancer's burning dead burst and pass the fire on
    if (h.cls.id === 'pyro' && e.burn > 0) {
      // ('불의 심장': twice as hard, a metre wider)
      const hot = cv(h, 'pyHeart'), r = hot ? 3.6 : 2.6;
      G.Net.vis('boom', R1(e.x), R1(e.z), r - 0.1, 0xff7a2a, 0.05);
      C.forEachTarget(e.x, e.z, r, (t) => {
        if (t === e) return;
        C.damage(t, (hot ? 14 : 7) * h.stats.dmgMult, { canCrit: false, source: 'explosion', by: h });
        if (t.applyStatus) t.applyStatus('burn', 5, 3);
      });
    }
  };
  // monsters' pace at a point (host) and enemy shots' pace (every machine): fields, the
  // chronomancer's aura, the time stop
  CL.enemyK = function (x, z) {
    if (CL.stopT > 0) return 0;
    let k = 1;
    for (const h of HS.list) if (h.alive && h.cls.id === 'chrono' && U.dist2(h.x, h.z, x, z) < 36) { k *= 0.8; break; }
    for (const s of CL.summons) if (s.slowK && !s.dead && U.dist2(s.x, s.z, x, z) < s.r * s.r) { k *= s.slowK; break; }
    return k;
  };
  CL.shotK = function (x, z) {
    if (CL.stopT > 0) return 0;
    let k = 1;
    for (const h of HS.list) if (h.alive && h.cls.id === 'chrono' && U.dist2(h.x, h.z, x, z) < 36) { k *= 0.8; break; }
    for (const s of CL.summons) if (s.shotK && !s.dead && U.dist2(s.x, s.z, x, z) < s.r * s.r) { k *= s.shotK; break; }
    return k;
  };
  CL.bossK = () => (CL.stopT > 0 ? 0.2 : 1);
  // an enemy shot meets a raised shield or a dome (every machine; the host's copy is the real one)
  CL.blockShot = function (b) {
    for (const h of HS.list) {
      if (!h.alive || h.chan !== 1 || h.cls.id !== 'guardian') continue;
      const dx = b.x - h.x, dz = b.z - h.z, d2 = dx * dx + dz * dz;
      if (d2 > 6.8 || Math.abs(U.angleDiff(h.facing, Math.atan2(dz, dx))) > 1.05) continue;
      if (G.auth()) h.bStore = (h.bStore || 0) + (b.dmg || 8);
      G.FX.spark(b.x, b.y, b.z, 0xffe08a, 6, 6);
      G.Audio.play('clink');
      return true;
    }
    for (const s of CL.summons) {
      if (!s.wall || s.dead || U.dist2(s.x, s.z, b.x, b.z) > s.r * s.r) continue;
      G.FX.spark(b.x, b.y, b.z, s.wallC || 0xffe08a, 4, 4);
      return true;
    }
    return false;
  };
  // a banner close enough pulls a monster's attention (bosses ignore it)
  CL.decoyFor = function (x, z) {
    for (const d of CL.decoys) if (d.alive && U.dist2(d.x, d.z, x, z) < d.r * d.r) return d;
    return null;
  };
  CL.opacity = (h) => (h.stealthT > 0 || h.stealthVis ? (h === G.Player ? 0.38 : 0.22) : 1);
  CL.hidden = (h) => !!(h.cls.hidden && h.cls.hidden(h));
  CL.anim = function (h, dt, t) { if (h.cls.anim) h.cls.anim(h, dt, t); };
  CL.ultLook = function (h, dt, t) { if (h.ultT > 0 && h.alive && h.cls.look) h.cls.look(h, dt, t); };
  // channels: start, every frame on every machine (damage only where auth), end
  CL.chanStart = (h, i) => { if (h.cls.chanStart) h.cls.chanStart(h, i); };
  CL.channel = (h, i, dt) => { if (h.cls.channel) h.cls.channel(h, i, dt); };
  CL.chanEnd = (h, i, cancel) => { if (h.cls.chanEnd) h.cls.chanEnd(h, i, cancel); };

  // a melee basic attack: one sweep in front (every machine draws it, the host deals it)
  const NOSW = {};
  CL.swing = function (h) {
    // '휩쓸기' widens and hardens every swing; the druid's bear paw also grows with its seed cards
    const s = h.stats, b = CL.basicOf(h), m = b.melee, n = Math.max(1, s.projCount) + (s.sweep || 0);
    // a character may shape each swing (the blademaster's third cut, the druid's bear paw)
    const mod = (h.cls.swingMod && h.cls.swingMod(h)) || NOSW;
    const r = m.r * (0.85 + 0.15 * s.projSize) * (1 + (s.reach || 0)) * (mod.rK || 1), half = Math.min(Math.PI, (m.arc * (mod.arcK || 1) * (1 + 0.25 * (n - 1))) / 2);
    const a = Math.atan2(h.aimZ - h.z, h.aimX - h.x), x0 = h.x, z0 = h.z;
    // the side it sweeps from: set by the swing (a back-cut) or turn about
    h.swingSide = mod.side || -(h.swingSide || 1);
    const col = mod.color || b.color || (m.r > 3.2 ? 0xffe6a0 : 0xffb090), thrust = mod.thrust != null ? mod.thrust : m.arc < 1.2;
    swingFx(h, a, r, half, h.swingSide, col, thrust);
    const sfx = mod.sfx || b.sfx || 'swing';
    if (h === G.Player) { G.Audio.play(sfx); G.UI.fireKick(); }
    else if (near(h.x, h.z) > 0.5) G.Audio.play(sfx);
    if (!h.auth) return;
    const dmg = s.dmg * s.dmgMult * (b.dmgK || 1) * (mod.dmgK || 1) * (1 + 0.2 * (n - 1)), kn = (b.knock || 4) * (mod.knockK || 1);
    const sure = mod.crit === true;
    C.forEachTarget(x0, z0, r, (t) => {
      // (the puppeteer's weapon is the enemy it swings: that one isn't hit by its own swing)
      if (t === mod.skip || !inCone(h, t, a, half)) return;
      const dx = t.x - x0, dz = t.z - z0, d = Math.hypot(dx, dz) || 1;
      C.damage(t, dmg, { kx: dx / d, kz: dz / d, knock: kn, source: 'melee', procs: true, by: h, crit: sure });
    });
    // whatever else a character wants from its sweep (nothing uses it now; kept for class cards)
    if (h.cls.onSwing) h.cls.onSwing(h, x0, z0, r, a, half);
  };
  function swingFx(h, a, r, half, side, color, thrust) {
    const y = h.y + 1.05, n = 14, c = tmpC.set(color);
    if (thrust || (thrust == null && half < 0.6)) {
      // a narrow weapon thrusts instead of sweeping: a streak straight down the aim, left hand then right.
      // A widened stab ('휩쓸기') fans out into two or three streaks across the cone it now covers.
      const px = -Math.sin(a) * 0.3 * side, pz = Math.cos(a) * 0.3 * side;
      const ns = half < 0.6 ? 1 : half < 1 ? 2 : 3;
      for (let j = 0; j < ns; j++) {
        const aa = ns === 1 ? a : a + (j / (ns - 1) - 0.5) * 1.5 * half, ca = Math.cos(aa), sa = Math.sin(aa);
        for (let i = 0; i <= 10; i++) {
          const k = i / 10, d = 0.6 + k * (r - 0.4);
          G.FX.P.emit(h.x + ca * d + px * (1 - k), y, h.z + sa * d + pz * (1 - k), ca * 7, 0.2, sa * 7, 0.08 + k * 0.08, 0.5 - k * 0.25, 0.03, c.r * 2.8, c.g * 2.8, c.b * 2.8, 1, 4, 0);
        }
      }
      return;
    }
    // a wide sweep gets more sparks along it; a whole turn also leaves a ring on the ground
    const m = Math.max(n, Math.round(half * 9));
    for (let i = 0; i <= m; i++) {
      const k = i / m, b = a + side * (k - 0.5) * 2 * half, rr = r * (0.75 + 0.2 * Math.sin(k * Math.PI));
      G.FX.P.emit(h.x + Math.cos(b) * rr, y, h.z + Math.sin(b) * rr, Math.cos(b) * 2, 0.5, Math.sin(b) * 2, 0.16 + k * 0.08, 0.55, 0.05, c.r * 2.6, c.g * 2.6, c.b * 2.6, 1, 3, 0);
    }
    if (half > 3) G.FX.ring(h.x, h.y + 0.25, h.z, r * 0.35, r, 0.22, color, 2.4);
  }

  // ================= the authoritative machine: zones, traps, mines, marks =================
  CL.update = function (dt) {
    if (CL.stopT > 0) { CL.stopT = Math.max(0, CL.stopT - dt); if (CL.stopT <= 0) stopEnd(); }
    if (G.auth()) {
      for (let i = CL.zones.length - 1; i >= 0; i--) {
        const z = CL.zones[i];
        z.t -= dt; z.tick -= dt;
        if (z.tick <= 0) { z.tick += z.every; z.fn(z); }
        if (z.t <= 0) CL.zones.splice(i, 1);
      }
      for (let i = CL.decoys.length - 1; i >= 0; i--) {
        const d = CL.decoys[i];
        d.t -= dt;
        if (d.t <= 0 || !d.alive) { d.alive = false; CL.decoys.splice(i, 1); }
      }
      updateTraps(dt);
      updateMines(dt);
      updateDeathMarks();
      if (CL.stopT > 0) for (const e of G.Enemies.list) if (e.alive) e.freeze = Math.max(e.freeze, 0.12);
    }
    for (let i = fxq.length - 1; i >= 0; i--) { fxq[i].t -= dt; if (fxq[i].t <= 0) { const f = fxq[i].fn; fxq.splice(i, 1); f(); } }
    updateSummons(dt);
    updateFx(dt);
    updateMarks(dt);
    // a later class file's own clock, every frame on every machine (the puppeteer's strings)
    for (const f of CL.ticks) f(dt);
  };
  CL.ticks = [];
  CL.clears = [];
  function updateTraps(dt) {
    for (let i = CL.traps.length - 1; i >= 0; i--) {
      const q = CL.traps[i];
      q.t -= dt; q.arm -= dt;
      if (q.t <= 0) { CL.traps.splice(i, 1); G.Net.vis('sumEnd', q.id, 0); continue; }
      if (q.arm > 0) continue;
      let any = false;
      C.forEachTarget(q.x, q.z, q.r * 0.6, () => { any = true; });
      if (!any) continue;
      CL.traps.splice(i, 1);
      G.Net.vis('sumEnd', q.id, 2);
      const s = q.by.stats;
      C.forEachTarget(q.x, q.z, q.r, (t) => {
        C.damage(t, 40 * s.dmgMult, { canCrit: false, source: 'skill', by: q.by });
        if (t.isBoss) slow(t, 0.5, 2);
        else if (t.rootFor) t.rootFor(q.hold);
      });
    }
  }
  function updateMines(dt) {
    for (let i = CL.mines.length - 1; i >= 0; i--) {
      const m = CL.mines[i];
      m.t -= dt; m.arm -= dt;
      if (m.t <= 0) { CL.mines.splice(i, 1); G.Net.vis('sumEnd', m.id, 0); continue; }
      if (m.arm > 0) continue;
      let any = false;
      C.forEachTarget(m.x, m.z, 1.6, () => { any = true; });
      if (!any) continue;
      CL.mines.splice(i, 1);
      G.Net.vis('sumEnd', m.id, 3);
      const s = m.by.stats;
      C.forEachTarget(m.x, m.z, 3, (t) => {
        const dx = t.x - m.x, dz = t.z - m.z, d = Math.hypot(dx, dz) || 1;
        C.damage(t, ENG.mine * s.dmgMult * (1 + 0.2 * cv(m.by, 'enMine')), { kx: dx / d, kz: dz / d, knock: 9, source: 'explosion', by: m.by });
      });
    }
  }
  function updateDeathMarks() {
    for (let i = CL.dmarks.length - 1; i >= 0; i--) {
      const t = CL.dmarks[i], m = t.dMark;
      if (!m || !t.alive || (m.uid != null && t.uid !== m.uid)) { CL.dmarks.splice(i, 1); continue; }
      if (G.Game.time < m.until) continue;
      CL.dmarks.splice(i, 1);
      t.dMark = null;
      G.Net.vis('asBurst', R1(t.x), R1(t.z));
      C.damage(t, (25 + m.acc * 0.4) * m.mult, { canCrit: false, source: 'skill', cls: 'crit', by: m.by });
    }
  }

  // ================= summons (on every machine) =================
  // kind: make(s), update(s, dt, t, owner, idle), end(s). idle: the owner is choosing a card and
  // is shielded, so nothing of theirs attacks meanwhile.
  const SUM = {};
  CL.addSummon = function (kind, o) {
    if (!SUM[kind]) return null;
    const s = Object.assign({ kind, t: 0, dur: 5, dead: false, endFx: 0 }, o);
    SUM[kind].make(s);
    CL.summons.push(s);
    return s;
  };
  function updateSummons(dt) {
    const tt = performance.now() / 1000;
    for (let i = CL.summons.length - 1; i >= 0; i--) {
      const s = CL.summons[i], o = HS.get(s.owner);
      s.t += dt;
      if (!o || s.dead || s.t >= s.dur) { SUM[s.kind].end(s); CL.summons.splice(i, 1); continue; }
      SUM[s.kind].update(s, dt, tt, o, G.Game.isPicking(o));
    }
  }
  const grow = (s, k0 = 0.3, k1 = 0.4) => U.easeOutBack(Math.min(1, s.t / k0)) * (s.t > s.dur - k1 ? Math.max(0.01, (s.dur - s.t) / k1) : 1);
  const dropMesh = (s) => { if (s.mesh) scene().remove(s.mesh); };

  SUM.turret = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const dark = mat('stD', () => std(0x3e4552)), light = mat('stL', () => std(0xb8c4d0)), cy = mat('cyanG', () => glowM(0x6fe8ff, 2.6));
      addM(g, geo('tBase', () => new THREE.CylinderGeometry(0.6, 0.78, 0.5, 8)), dark, 0, 0.25, 0);
      addM(g, geo('tRing', () => new THREE.TorusGeometry(0.56, 0.06, 6, 20).rotateX(Math.PI / 2)), cy, 0, 0.52, 0, false);
      const head = (s.head = new THREE.Group());
      head.position.y = 0.95;
      g.add(head);
      addM(head, geo('tHead', () => new THREE.BoxGeometry(0.7, 0.5, 0.7)), light);
      const bar = geo('tBarrel', () => new THREE.CylinderGeometry(0.08, 0.1, 0.9, 6).rotateX(Math.PI / 2).translate(0, 0, 0.6));
      addM(head, bar, dark, 0.14, 0.05, 0);
      addM(head, bar, dark, -0.14, 0.05, 0);
      addM(head, geo('tEye', () => new THREE.BoxGeometry(0.34, 0.1, 0.05)), cy, 0, 0.12, 0.36, false);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.cd = 0.5; s.ang = 0; s.tg = null; s.rt = 0;
      // one engineer keeps two ('추가 생산' adds more): one past that retires the oldest. The ones
      // '자동 생산 라인' puts up count apart, one at a time
      s.fac = s.id.indexOf('-f-') >= 0;
      const ow = HS.get(s.owner), cap = s.fac ? 1 : 2 + (ow ? ow.stats.sumCount || 0 : 0);
      const own = CL.summons.filter((q) => q.kind === 'turret' && q.owner === s.owner && !q.dead && q !== s && !!q.fac === s.fac);
      if (own.length >= cap) own[0].dead = true;
      G.FX.ring(s.x, s.y + 0.1, s.z, 0.3, 2, 0.35, 0x6fe8ff, 2.2);
      G.FX.burst(s.x, s.y + 0.5, s.z, { count: 14, color: 0x9ff4ff, intensity: 2.2, speed: [2, 5], life: [0.2, 0.4], size: [0.3, 0.02], spread: 'up' });
      G.Audio.play('deploy');
    },
    update(s, dt, t, o, idle) {
      s.mesh.scale.setScalar(grow(s) * 1.3);
      const st = o.stats, range = 18 * (0.9 + 0.1 * st.lanceWidth), oc = o.ocT > 0;
      // the enemy its engineer's rivets named comes first, then whatever is nearest
      const mk = engTarget(o);
      s.rt -= dt;
      if (mk && U.dist2(mk.x, mk.z, s.x, s.z) < range * range) s.tg = mk;
      else if (s.rt <= 0 || !s.tg || !s.tg.alive) { s.rt = 0.25; s.tg = C.nearest(s.x, s.z, range); }
      if (s.tg) s.ang = U.dampAngle(s.ang, Math.atan2(s.tg.z - s.z, s.tg.x - s.x), oc ? 22 : 14, dt);
      face(s.head, s.ang);
      if (oc && Math.random() < 0.35) G.FX.spark(s.x + U.rand(-0.4, 0.4), s.y + 1.1, s.z + U.rand(-0.4, 0.4), 0x8ff4ff, 2, 3);
      s.cd -= dt;
      if (idle || !s.tg || s.cd > 0 || s.t < 0.3) return;
      // it shoots the way its engineer's rivet gun does: attack speed, extra bolts, piercing,
      // bouncing, seeking, echoes and every on-hit card (fire, frost, lightning, blasts) carry over.
      // Overclocked, it fires twice as fast and its shots burst where they land
      s.cd = ENG.turretCd / Math.max(0.2, st.fireRate / ENG.rate) / (oc ? ENG.ocRate : 1) / st.sumRate;
      if (st.echo && Math.random() < st.echo) s.cd = Math.min(s.cd, 0.09);
      const a = s.ang, mx = s.x + Math.cos(a) * 1.0, mz = s.z + Math.sin(a) * 1.0, n = Math.max(1, st.projCount) + cv(o, 'enTwin');
      const dmg = turretShot(st, oc);
      for (let i = 0; i < n; i++) {
        G.Proj.spawnPlayer({ x: mx, z: mz, y: s.y + 1.0, angle: a + (i - (n - 1) / 2) * 0.1, speed: 46, life: range / 46 + 0.05, dmg,
          size: 0.7 * st.projSize * (oc ? 1.2 : 1), pierce: st.pierce, ricochet: st.ricochet, homing: st.homing, procs: true, boom: oc ? ENG.ocBoom * st.meteorRadius : 0,
          color: oc ? 0xcffaff : 0x8ff4ff, source: 'turret', by: o, cos: !G.auth() });
      }
      G.FX.burst(mx, s.y + 1.0, mz, { count: 3, color: 0x8ff4ff, intensity: 2.4, speed: [2, 5], life: [0.05, 0.12], size: [0.3, 0.02], dir: { x: Math.cos(a), y: 0, z: Math.sin(a) }, cone: 0.4 });
      if (near(s.x, s.z) > 0.55) G.Audio.play('turret');
    },
    end(s) {
      dropMesh(s);
      G.FX.burst(s.x, s.y + 0.6, s.z, { count: 12, color: 0x9ff4ff, intensity: 2, speed: [2, 5], life: [0.2, 0.4], size: [0.3, 0.02] });
      // '자폭 장치': it goes off as it shuts down
      const o = HS.get(s.owner);
      if (o && o.stats.sumBoom && s.t > 0.5) {
        G.FX.explosion(s.x, s.y + 0.5, s.z, 3, 0x8ff4ff, 0.1 * near(s.x, s.z));
        if (near(s.x, s.z) > 0.4) G.Audio.play('explode');
        if (G.auth()) C.forEachTarget(s.x, s.z, 3, (q) => { const [kx, kz] = outward(q, s.x, s.z); C.damage(q, 3 * turretShot(o.stats, false), { canCrit: false, kx, kz, knock: 6, source: 'explosion', by: o }); });
      }
    },
  };

  SUM.titan = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const dark = mat('stD', () => std(0x3e4552)), gold = mat('ttGold', () => std(0xd6a94e, { metalness: 0.7, roughness: 0.3 })), core = mat('ttCore', () => glowM(0xffc46a, 3));
      addM(g, geo('ttBase', () => new THREE.CylinderGeometry(1.1, 1.4, 0.8, 8)), dark, 0, 0.4, 0);
      addM(g, geo('ttRing', () => new THREE.TorusGeometry(1.05, 0.09, 6, 24).rotateX(Math.PI / 2)), core, 0, 0.82, 0, false);
      const head = (s.head = new THREE.Group());
      head.position.y = 1.5;
      g.add(head);
      addM(head, geo('ttHead', () => new THREE.BoxGeometry(1.3, 0.8, 1.2)), gold);
      const bar = geo('ttBarrel', () => new THREE.CylinderGeometry(0.17, 0.21, 1.7, 8).rotateX(Math.PI / 2).translate(0, 0, 1.0));
      addM(head, bar, dark, 0.3, 0.05, 0);
      addM(head, bar, dark, -0.3, 0.05, 0);
      addM(head, geo('ttEye', () => new THREE.BoxGeometry(0.7, 0.14, 0.05)), core, 0, 0.2, 0.62, false);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.cd = 0.6; s.ang = 0; s.tg = null; s.rt = 0;
      G.FX.explosion(s.x, s.y, s.z, 3, 0xffc46a, 0.25 * near(s.x, s.z));
      G.Audio.play('deploy'); G.Audio.play('slam');
    },
    update(s, dt, t, o, idle) {
      s.mesh.scale.setScalar(grow(s, 0.45, 0.5));
      s.rt -= dt;
      if (s.rt <= 0 || !s.tg || !s.tg.alive) {
        s.rt = 0.3;
        let best = null, bk = -1;
        C.forEachTarget(s.x, s.z, 24, (q) => { const k = (q.isBoss ? 1e7 : 0) + (q.elite ? 1e5 : 0) + (q.maxHp || q.hp || 0); if (k > bk) { bk = k; best = q; } });
        s.tg = best;
      }
      if (s.tg) s.ang = U.dampAngle(s.ang, Math.atan2(s.tg.z - s.z, s.tg.x - s.x), 8, dt);
      face(s.head, s.ang);
      s.cd -= dt;
      if (idle || !s.tg || s.cd > 0 || s.t < 0.45) return;
      s.cd = 0.5;
      const st = o.stats, a = s.ang, mx = s.x + Math.cos(a) * 1.9, mz = s.z + Math.sin(a) * 1.9;
      G.Proj.spawnPlayer({ x: mx, z: mz, y: s.y + 1.5, angle: a, speed: 40, life: 0.75, dmg: 34 * st.dmgMult, size: 1.7, homing: 1, boom: 2.4,
        color: 0xffc46a, source: 'titan', by: o, cos: !G.auth(), knock: 8 });
      G.FX.burst(mx, s.y + 1.5, mz, { count: 8, color: 0xffd27a, intensity: 2.6, speed: [3, 7], life: [0.08, 0.2], size: [0.5, 0.03], dir: { x: Math.cos(a), y: 0, z: Math.sin(a) }, cone: 0.4 });
      G.FX.smoke(mx, s.y + 1.5, mz, 2, 0x4a4040, 1.4, 2);
      if (near(s.x, s.z) > 0.35) G.Audio.play('cannon');
    },
    end(s) { dropMesh(s); G.FX.explosion(s.x, s.y, s.z, 2.5, 0xffc46a, 0.1); },
  };

  SUM.mine = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      addM(g, geo('mnBody', () => new THREE.CylinderGeometry(0.34, 0.4, 0.14, 10)), mat('stD', () => std(0x3e4552)), 0, 0.07, 0);
      s.light = addM(g, geo('mnLight', () => new THREE.SphereGeometry(0.09, 8, 6)), mat('mnRed', () => glowM(0xff4a3a, 3.2)), 0, 0.18, 0, false);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      scene().add(g);
    },
    update(s, dt, t) {
      s.mesh.scale.setScalar(Math.min(1, s.t / 0.2));
      s.light.visible = Math.sin(t * (s.t > 0.6 ? 9 : 3) + s.x) > 0;
    },
    end(s) {
      dropMesh(s);
      if (s.endFx === 3) { G.FX.explosion(s.x, s.y, s.z, 3, 0xff8a3a, 0.2 * near(s.x, s.z)); G.Audio.play('explode'); }
    },
  };

  SUM.trap = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const steel = mat('trSteel', () => std(0x8a8e96, { metalness: 0.8, roughness: 0.35 }));
      addM(g, geo('trRing', () => new THREE.TorusGeometry(0.55, 0.05, 5, 16).rotateX(Math.PI / 2)), steel, 0, 0.06, 0, false);
      const tooth = geo('trTooth', () => new THREE.ConeGeometry(0.05, 0.22, 4));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU, m = addM(g, tooth, steel, Math.cos(a) * 0.55, 0.15, Math.sin(a) * 0.55, false);
        m.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      }
      addM(g, geo('trPlate', () => new THREE.CylinderGeometry(0.22, 0.22, 0.04, 8)), mat('trGlow', () => glowM(0xb8f07a, 1.8)), 0, 0.04, 0, false);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      scene().add(g);
    },
    update(s) { s.mesh.scale.setScalar(Math.min(1, s.t / 0.25)); },
    end(s) {
      dropMesh(s);
      if (s.endFx === 2) {
        G.FX.ring(s.x, s.y + 0.15, s.z, 0.3, 2.8, 0.3, 0xb8f07a, 2.4);
        G.FX.burst(s.x, s.y + 0.4, s.z, { count: 20, color: 0xd8ffb0, intensity: 2.2, spread: 'ring', speed: [4, 9], life: [0.2, 0.4], size: [0.35, 0.03] });
        G.Audio.play('snap');
      }
    },
  };

  SUM.banner = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const gold = mat('bnGold', () => std(0xd6a94e, { metalness: 0.75, roughness: 0.3 })), cloth = mat('bnCloth', () => std(0xc83a2e, { metalness: 0, roughness: 0.8, side: THREE.DoubleSide }));
      addM(g, geo('bnBase', () => new THREE.CylinderGeometry(0.45, 0.55, 0.3, 8)), mat('stD', () => std(0x3e4552)), 0, 0.15, 0);
      addM(g, geo('bnPole', () => new THREE.CylinderGeometry(0.05, 0.06, 3.2, 6)), gold, 0, 1.75, 0);
      addM(g, geo('bnTop', () => new THREE.OctahedronGeometry(0.16, 0)), mat('bnGlow', () => glowM(0xffd98a, 3)), 0, 3.45, 0, false);
      s.flag = addM(g, geo('bnFlag', () => new THREE.PlaneGeometry(1.1, 0.75, 6, 2).translate(0.58, 0, 0)), cloth, 0.05, 2.9, 0);
      s.ring = addM(g, geo('bnRing', () => new THREE.RingGeometry(0.96, 1, 64).rotateX(-Math.PI / 2)),
        new THREE.MeshBasicMaterial({ color: U.hdr(0xffd98a, 1.4), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.12, 0, false);
      s.ring.scale.setScalar(s.r);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      G.FX.ring(s.x, s.y + 0.2, s.z, 0.5, s.r, 0.5, 0xffd98a, 2.2);
      G.FX.smoke(s.x, s.y + 0.4, s.z, 8, 0x6a5a48, 1.8, 3);
      G.Audio.play('banner');
    },
    update(s, dt, t) {
      s.mesh.scale.setScalar(grow(s, 0.35, 0.35));
      s.ring.scale.setScalar(s.r / Math.max(0.01, s.mesh.scale.x));
      s.flag.rotation.y = Math.sin(t * 3) * 0.25;
      s.ring.material.opacity = 0.3 + Math.sin(t * 4) * 0.12;
      if (Math.random() < 0.3) { const a = Math.random() * TAU; G.FX.P.emit(s.x + Math.cos(a) * s.r, s.y + 0.2, s.z + Math.sin(a) * s.r, 0, U.rand(1, 2.5), 0, 0.6, 0.35, 0.02, 2.6, 2.2, 1.1, 1, 0.5, 0); }
    },
    end(s) { s.ring.material.dispose(); dropMesh(s); G.FX.burst(s.x, s.y + 1.5, s.z, { count: 16, color: 0xffd98a, intensity: 2, speed: [2, 5], life: [0.3, 0.6], size: [0.35, 0.03] }); },
  };

  SUM.dome = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      s.shell = addM(g, geo('dmShell', () => new THREE.SphereGeometry(1, 28, 14, 0, TAU, 0, Math.PI / 2)),
        new THREE.MeshBasicMaterial({ color: U.hdr(0xffd98a, 1.2), transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), 0, 0, 0, false);
      s.edge = addM(g, geo('dmEdge', () => new THREE.RingGeometry(0.95, 1, 72).rotateX(-Math.PI / 2)),
        new THREE.MeshBasicMaterial({ color: U.hdr(0xffd98a, 2), transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.1, 0, false);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.tick = 0; s.guard = 0.5; s.wall = true;
      G.Audio.play('dome');
    },
    update(s, dt, t, o) {
      const k = grow(s, 0.4, 0.5);
      s.mesh.scale.set(s.r * k, s.r * k * 0.75, s.r * k);
      s.shell.material.opacity = 0.12 + Math.sin(t * 3) * 0.04;
      if (Math.random() < 0.6) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * s.r; G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + 0.2, s.z + Math.sin(a) * rr, 0, U.rand(1.5, 3.5), 0, 0.8, 0.3, 0.02, 2.6, 2.2, 1.1, 1, 0.4, 0); }
      if (!G.auth()) return;
      s.tick -= dt;
      if (s.tick > 0) return;
      s.tick = 0.5;
      for (const h of HS.list) if (h.alive && U.dist2(h.x, h.z, s.x, s.z) < s.r * s.r) h.heal(h.stats.maxHp * 0.015, true, o);
      C.forEachTarget(s.x, s.z, s.r, (q) => slow(q, 0.3, 0.6));
    },
    end(s) { s.shell.material.dispose(); s.edge.material.dispose(); dropMesh(s); },
  };

  // ---- chronomancer: the past self ----
  // A glowing double that stands where its owner stood a second ago (it walks the same path) and fires
  // every shot its owner fired, a second late. Every machine replays the shots its own copy of the
  // owner fired (hero.fire → onShot); the host's copies deal the damage.
  // (it also lets go a ripple of slowed time where it appears and where it fades: rip damage, 4 m)
  // (tuned with tools/harness.js: the same clear times as the old slow field, 20.8 / 10.1 / 5.4 s)
  const CH = (CL.CH = { lag: 1, k: 0.4, rip: 25, ripR: 4 });
  function chRipple(o, x, z) {
    G.Net.vis('ring', R1(x), R1(z), 0.4, CH.ripR, 0.4, 0x9ffff0);
    if (!G.auth()) return;
    const st = o.stats;
    C.forEachTarget(x, z, CH.ripR, (q) => { C.damage(q, CH.rip * st.lanceMult * st.dmgMult, { canCrit: false, source: 'skill', cls: 'chain', by: o }); slow(q, 0.5, 1.5); });
  }
  SUM.chEcho = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const body = ownMat(s, addMat(0x7fffe0, 1.3, 0.4)), rim = ownMat(s, addMat(0xbffff4, 2.2, 0.75));
      addM(g, geo('ceBody', () => new THREE.CylinderGeometry(0.3, 0.42, 1.25, 10)), body, 0, 0.95, 0, false);
      addM(g, geo('ceHead', () => new THREE.SphereGeometry(0.27, 12, 8)), body, 0, 1.82, 0, false);
      s.ring = addM(g, geo('ceRing', () => new THREE.TorusGeometry(0.46, 0.03, 6, 28)), rim, 0, 1.5, -0.32, false);
      s.trail = []; s.q = [];
      const o = HS.get(s.owner);
      if (o) { if (o.echoS && !o.echoS.dead) o.echoS.dead = true; o.echoS = s; s.x = o.x; s.z = o.z; }
      s.x = s.x || 0; s.z = s.z || 0;
      g.position.set(s.x, hy(s.x, s.z), s.z);
      scene().add(g);
      G.FX.burst(s.x, hy(s.x, s.z) + 1, s.z, { count: 18, color: 0x9ffff0, intensity: 2.4, spread: 'up', speed: [2, 5], life: [0.3, 0.6], size: [0.4, 0.02] });
      G.Audio.play('tickTock');
      if (o && G.auth()) chRipple(o, s.x, s.z);
    },
    update(s, dt, t, o, idle) {
      const now = G.Game.time;
      s.trail.push([now, o.x, o.z, o.facing]);
      while (s.trail.length > 2 && s.trail[1][0] <= now - CH.lag) s.trail.shift();
      const p = s.trail[0], y = hy(p[1], p[2]);
      s.x = p[1]; s.z = p[2];
      s.mesh.position.set(s.x, y, s.z);
      s.mesh.rotation.y = Math.PI / 2 - p[3];
      s.ring.rotation.z = t * 3;
      const op = Math.min(1, s.t / 0.3) * Math.min(1, Math.max(0, s.dur - s.t) / 0.4);
      s.mats[0].opacity = 0.4 * op; s.mats[1].opacity = 0.75 * op;
      if (Math.random() < 0.35) G.FX.trail(s.x + U.rand(-0.3, 0.3), y + U.rand(0.4, 1.9), s.z + U.rand(-0.3, 0.3), 0x7fffe0, 0.35, 0.45, 2);
      // the shots its owner fired a second ago, fired again from here
      const st = o.stats;
      while (s.q.length && s.q[0].at <= now - CH.lag) {
        const sh = s.q.shift();
        if (idle) continue;
        const n = Math.max(1, st.projCount), ox = s.x + Math.cos(sh.ang) * 0.6, oz = s.z + Math.sin(sh.ang) * 0.6;
        for (let i = 0; i < n; i++) {
          G.Proj.spawnPlayer({ x: ox, z: oz, y: y + 1.4, angle: sh.ang + (i - (n - 1) / 2) * 0.12, speed: st.projSpeed, life: st.projLife,
            dmg: st.dmg * st.dmgMult * (CH.k + 0.2 * cv(o, 'chEcho')) * st.lanceMult, size: st.projSize, pierce: st.pierce, ricochet: st.ricochet, homing: st.homing,
            procs: true, color: 0xbffff4, source: 'bolt', by: o, cos: !G.auth() });
        }
        G.FX.burst(ox, y + 1.4, oz, { count: 3, color: 0xbffff4, intensity: 2.4, speed: [2, 5], life: [0.08, 0.15], size: [0.28, 0.02] });
      }
    },
    end(s) {
      const o = HS.get(s.owner);
      if (o && o.echoS === s) o.echoS = null;
      const m = s.mesh;
      if (m) G.FX.burst(m.position.x, m.position.y + 1, m.position.z, { count: 14, color: 0x9ffff0, intensity: 2.2, speed: [1, 4], life: [0.2, 0.4], size: [0.35, 0.02] });
      // fading out on its own (not replaced by a new one, not its owner leaving): one more ripple
      if (o && G.auth() && s.t >= s.dur - 0.05) chRipple(o, s.x, s.z);
      dropAll(s);
    },
  };

  SUM.hawk = {
    make(s) {
      s.mesh = hawkGroup(1.3);
      scene().add(s.mesh);
      const o = HS.get(s.owner);
      s.px = o ? o.x : s.x; s.pz = o ? o.z : s.z; s.py = (o ? o.y : 0) + 2;
      s.phase = 'out'; s.a = Math.random() * TAU; s.diveT = 0.3; s.life = s.dur; s.dur += 2.5;
      G.Audio.play('hawk');
    },
    update(s, dt, t, o, idle) {
      flap(s.mesh, t * (s.phase === 'dive' ? 6 : 16));
      let tx, ty, tz, sp = 30;
      const gy = hy(s.x, s.z);
      if (s.phase !== 'back' && s.t > s.life + 0.4) s.phase = 'back';
      if (s.phase === 'out' || s.phase === 'circle') {
        s.a += dt * 2.2;
        tx = s.x + Math.cos(s.a) * s.r * 0.75; tz = s.z + Math.sin(s.a) * s.r * 0.75; ty = gy + 5;
        if (s.phase === 'out' && U.dist(s.px, s.pz, tx, tz) < 2) s.phase = 'circle';
        if (s.phase === 'circle') {
          sp = 16;
          s.diveT -= dt;
          if (s.diveT <= 0 && !idle) {
            s.diveT = 0.45;
            const list = [];
            C.forEachTarget(s.x, s.z, s.r, (q) => list.push(q));
            if (list.length) { s.tg = list[Math.floor(Math.random() * list.length)]; s.phase = 'dive'; s.sx = s.px; s.sy = s.py; s.sz = s.pz; s.dk = 0; }
          }
        }
      } else if (s.phase === 'dive') {
        const q = s.tg;
        s.dk += dt / 0.24;
        if (!q || !q.alive) { s.phase = 'circle'; }
        else {
          const k = Math.min(1, s.dk), qy = (q.y || hy(q.x, q.z)) + 1;
          s.px = U.lerp(s.sx, q.x, k); s.pz = U.lerp(s.sz, q.z, k); s.py = U.lerp(s.sy, qy, k * k);
          if (k >= 1) {
            if (G.auth()) {
              const st = o.stats;
              C.damage(q, 20 * st.meteorMult * st.dmgMult, { source: 'hawk', by: o, kx: q.x - s.sx, kz: q.z - s.sz, knock: 3 });
              markEnemy(q, 4, 1);
            }
            G.FX.burst(q.x, qy, q.z, { count: 8, color: 0xd8ffb0, intensity: 2.4, speed: [3, 6], life: [0.15, 0.3], size: [0.35, 0.02] });
            if (near(q.x, q.z) > 0.5) G.Audio.play('blade');
            s.phase = 'circle';
          }
        }
      } else {
        tx = o.x; tz = o.z; ty = o.y + 2.2; sp = 34;
        if (U.dist(s.px, s.pz, tx, tz) < 1) s.dead = true;
      }
      if (tx != null) {
        const dx = tx - s.px, dz = tz - s.pz, d = Math.hypot(dx, dz) || 1, st = Math.min(d, sp * dt);
        s.px += (dx / d) * st; s.pz += (dz / d) * st; s.py = U.damp(s.py, ty, 5, dt);
      }
      const vx = s.px - s.mesh.position.x, vz = s.pz - s.mesh.position.z;
      s.mesh.position.set(s.px, s.py, s.pz);
      if (vx * vx + vz * vz > 1e-5) face(s.mesh, Math.atan2(vz, vx));
      s.mesh.rotation.x = s.phase === 'dive' ? 0.6 : 0;
    },
    end(s) { dropMesh(s); },
  };

  // the guardian's thrown shield follows its bounce points, then flies home
  SUM.flyer = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      addM(g, geo('flDisc', () => new THREE.CylinderGeometry(0.5, 0.5, 0.09, 6)), mat('flGold', () => std(0xd6c08a, { metalness: 0.8, roughness: 0.25 })), 0, 0, 0);
      addM(g, geo('flBoss', () => new THREE.CylinderGeometry(0.17, 0.17, 0.14, 10)), mat('bnGlow', () => glowM(0xffd98a, 3)), 0, 0, 0, false);
      s.k = 1; s.px = s.pts[0]; s.pz = s.pts[1];
      s.y = hy(s.px, s.pz) + 1.3;
      g.position.set(s.px, s.y, s.pz);
      scene().add(g);
      s.dur = 6;
      G.Audio.play('throw');
    },
    update(s, dt, t, o) {
      s.mesh.rotation.y += dt * 22;
      let tx, tz;
      const n = s.pts.length / 2;
      if (s.k < n) { tx = s.pts[s.k * 2]; tz = s.pts[s.k * 2 + 1]; }
      else { tx = o.x; tz = o.z; }
      const dx = tx - s.px, dz = tz - s.pz, d = Math.hypot(dx, dz), st = 34 * dt;
      if (d <= st) {
        s.px = tx; s.pz = tz;
        if (s.k < n) {
          s.k++;
          if (s.k > 1 || n === 2) {
            G.FX.burst(tx, s.y, tz, { count: 10, color: 0xffe08a, intensity: 2.4, speed: [3, 7], life: [0.15, 0.3], size: [0.35, 0.02] });
            if (near(tx, tz) > 0.4) G.Audio.play('clink');
          }
        } else s.dead = true;
      } else { s.px += (dx / d) * st; s.pz += (dz / d) * st; }
      s.y = U.damp(s.y, hy(s.px, s.pz) + 1.3, 8, dt);
      s.mesh.position.set(s.px, s.y, s.pz);
      if (Math.random() < 0.6) G.FX.trail(s.px, s.y, s.pz, 0xffd98a, 0.5, 0.18, 2);
    },
    end(s) { dropMesh(s); },
  };

  // ================= visuals (every machine) =================
  const V = G.Vis, fx = [];
  const tmpC = new THREE.Color();
  const ZC = { light: 0xffeebb, blaze: 0xff6a20, grove: 0x9fe86a };
  V.zoneFx = (kind, x, z, r, dur) => {
    kind = String(kind);
    r = U.clamp(+r || 1, 0.5, 20); dur = U.clamp(+dur || 1, 0.2, 12);
    const color = ZC[kind] || 0xffffff;
    fx.push({ kind, x, z, r, t: dur, tele: G.FX.telegraph({ shape: 'circle', x, z, r, hold: true, color, k: 1.1 }), color });
    if (kind === 'light') { G.FX.pillar(x, z, color, 60, 14); G.Audio.play('heal'); }
    else if (kind === 'grove') { G.FX.pillar(x, z, color, 50, 10); G.Audio.play('heal'); }
  };
  function updateFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i];
      f.t -= dt;
      const y = hy(f.x, f.z), c = tmpC.set(f.color);
      const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * f.r;
      const px = f.x + Math.cos(a) * rr, pz = f.z + Math.sin(a) * rr;
      if (f.kind === 'light' && Math.random() < 0.8) G.FX.P.emit(px, y + 0.2, pz, 0, U.rand(3, 6), 0, 0.7, 0.35, 0.02, c.r * 2.6, c.g * 2.4, c.b * 1.8, 1, 0.5, 0);
      else if (f.kind === 'blaze') {
        for (let k = 0; k < 3; k++) {
          const b = Math.random() * TAU, r2 = Math.sqrt(Math.random()) * f.r;
          G.FX.P.emit(f.x + Math.cos(b) * r2, y + 0.2, f.z + Math.sin(b) * r2, 0, U.rand(2, 5), 0, 0.5, 0.75, 0.05, 3, 1.1, 0.25, 1, 1, 0);
        }
        if (Math.random() < 0.08) G.FX.smoke(px, y + 0.6, pz, 1, 0x3a2a24, 1.6, 2);
      } else if (f.kind === 'grove' && Math.random() < 0.7) G.FX.P.emit(px, y + 0.2, pz, U.rand(-0.5, 0.5), U.rand(1, 2.5), U.rand(-0.5, 0.5), 1.1, 0.3, 0.02, 1.4, 2.8, 1.2, 1, 0.3, 0);
      else if (f.kind === 'fire') {
        for (let k = 0; k < 2; k++) {
          const q = Math.random();
          G.FX.P.emit(U.lerp(f.x, f.x1, q) + U.rand(-0.7, 0.7), y + 0.2, U.lerp(f.z, f.z1, q) + U.rand(-0.7, 0.7), 0, U.rand(2, 4.5), 0, 0.45, 0.6, 0.05, 3, 1.1, 0.25, 1, 1, 0);
        }
      }
      if (f.t <= 0) { if (f.tele) f.tele.kill(); fx.splice(i, 1); }
    }
  }
  // marks above enemies (kind 1 falconer, 2 death mark, 3 dead eye)
  // (kind 4: the engineer's turret target)
  const MARK_C = { 1: [1.4, 2.8, 1.0], 2: [2.2, 0.9, 3.0], 3: [3.0, 0.7, 0.5], 4: [0.9, 2.6, 3.0] };
  V.mark = (id, dur, kind) => { kind = (kind | 0) || 1; CL.marks.set(id + ':' + kind, { id: +id, kind, t: U.clamp(+dur || 1, 0.1, 10) }); };
  function updateMarks(dt) {
    if (!CL.marks.size) return;
    const t = performance.now() / 1000;
    for (const [k, m] of CL.marks) {
      m.t -= dt;
      const e = m.id === -1 ? G.Bosses.targets[0] : G.Enemies.byId(m.id);
      if (m.t <= 0 || !e || !e.alive) { CL.marks.delete(k); continue; }
      const c = MARK_C[m.kind], y = (e.y || 0) + (e.h || 2) + (m.id === -1 ? 2.2 : 0.9), a = t * 6 + m.id;
      G.FX.P.emit(e.x + Math.cos(a) * 0.45, y, e.z + Math.sin(a) * 0.45, 0, 0.4, 0, 0.25, 0.32, 0.02, c[0], c[1], c[2], 1, 0, 0);
      if (m.kind !== 1 && Math.random() < 0.3) G.FX.P.emit(e.x, y + 0.2, e.z, 0, 0.8, 0, 0.3, 0.5, 0.05, c[0], c[1], c[2], 1, 0, 0);
    }
  }
  V.sumEnd = (id, fxk) => { id = String(id); for (const s of CL.summons) if (s.id === id) { s.dead = true; s.endFx = fxk | 0; } };
  V.cdReset = (key, bits) => {
    const h = HS.get(String(key));
    if (!h) return;
    if (bits & 1) h.cd.s1 = 0;
    if (bits & 2) h.cd.s2 = 0;
    if (bits & 4) h.cd.s3 = 0;
    G.FX.ring(h.x, h.y + 0.3, h.z, 0.5, 2.4, 0.35, 0xb07aff, 2.4);
    if (h === G.Player) { G.UI.toast(bits === 1 ? '연쇄 암살: 그림자 걸음 준비 완료' : '표식 처치: 그림자 걸음과 은신 준비 완료', 'gold', 1.8); G.Audio.play('chest'); }
  };
  const ownerOf = (key) => HS.get(String(key));

  // ---- guardian ----
  V.gdRaise = (x, z, key) => { G.FX.ring(x, hy(x, z) + 0.3, z, 0.4, 1.8, 0.25, 0xffd98a, 2.2); G.Audio.play('shieldUp'); };
  V.gdBash = (x, z, a, range, big, key) => {
    const y = hy(x, z) + 0.9, col = big ? 0xffffff : 0xffd98a;
    for (let i = 0; i < 40; i++) {
      const b = a + U.rand(-0.75, 0.75), sp = U.rand(range * 1.6, range * 2.6);
      G.FX.P.emit(x + Math.cos(a) * 0.8, y, z + Math.sin(a) * 0.8, Math.cos(b) * sp, U.rand(0, 2), Math.sin(b) * sp, 0.32, 0.8, 0.05, 2.8, 2.4, 1.3, 1, 2.6, 0);
    }
    G.FX.ring(x + Math.cos(a) * 2, y - 0.6, z + Math.sin(a) * 2, 0.5, range * 0.6, 0.3, col, 2.6);
    G.Audio.play('bash');
    if (mine(key)) { G.Render.shake(big ? 0.45 : 0.25); if (big) G.Game.hitstop(0.05); }
  };
  V.gdThrow = (pts, key) => {
    if (!Array.isArray(pts) || pts.length < 4) return;
    CL.addSummon('flyer', { owner: String(key), pts: pts.slice(0, 22).map((v) => +v || 0), x: +pts[0] || 0, z: +pts[1] || 0 });
  };
  V.gdBanner = (id, x, z, r, dur, key) => { CL.addSummon('banner', { id: String(id), owner: String(key), x, z, r: U.clamp(+r || 9, 3, 20), dur: U.clamp(+dur || 6, 1, 12) }); };
  V.gdDome = (id, x, z, r, dur, key) => {
    CL.addSummon('dome', { id: String(id), owner: String(key), x, z, r: U.clamp(+r || 8, 3, 16), dur: U.clamp(+dur || 6, 1, 12) });
    G.FX.pillar(x, z, 0xffd98a, 70, 12);
  };

  // ---- falconer ----
  V.rgSnipe = (x, z, a, ch, key) => {
    const y = hy(x, z) + 1.35, full = ch > 0.95;
    G.FX.burst(x + Math.cos(a), y, z + Math.sin(a), { count: full ? 22 : 12, color: full ? 0xffffff : 0xd8ffb0, intensity: 2.6, speed: [6, 16], life: [0.1, 0.25], size: [0.35, 0.02], dir: { x: Math.cos(a), y: 0, z: Math.sin(a) }, cone: 0.2 });
    G.Audio.play('snipe', { power: 0.6 + ch * 0.6 });
    if (mine(key)) G.Render.shake(full ? 0.25 : 0.1);
    const h = ownerOf(key);
    if (h && !G.auth()) snipeArrow(h, x, z, a, U.clamp(+ch || 0, 0, 1), true);
  };
  V.rgVault = (id, x, z, key) => {
    const y = hy(x, z);
    G.FX.smoke(x, y + 0.6, z, 10, 0x6a645e, 2.2, 3);
    G.FX.ring(x, y + 0.2, z, 0.4, 2.6, 0.3, 0xc8ff9a, 1.8);
    G.Audio.play('dash');
    CL.addSummon('trap', { id: String(id), owner: String(key), x, z, dur: 20 });
  };
  V.rgHawk = (id, x, z, r, dur, key) => {
    CL.addSummon('hawk', { id: String(id), owner: String(key), x, z, r: U.clamp(+r || 5, 2, 12), dur: U.clamp(+dur || 5, 1, 10) });
    G.FX.telegraph({ shape: 'circle', x, z, r: U.clamp(+r || 5, 2, 12), dur: 0.6, color: 0xb8f07a, k: 1.2 });
  };
  V.rgDive = (x0, z0, x1, z1) => {
    const y = hy(x1, z1) + 1;
    G.FX.lightning(x0, y + 3, z0, x1, y, z1, 0xd8ffb0, 0.12, 0.18, 0.3);
    G.FX.burst(x1, y, z1, { count: 8, color: 0xd8ffb0, intensity: 2.2, speed: [3, 6], life: [0.15, 0.3], size: [0.35, 0.02] });
    if (near(x1, z1) > 0.5) G.Audio.play('hawk');
  };

  // ---- pyromancer ----
  V.pyTrail = (x0, z0, x1, z1, dur) => {
    const a = Math.atan2(z1 - z0, x1 - x0), len = Math.max(0.5, U.dist(x0, z0, x1, z1));
    dur = U.clamp(+dur || 4, 0.5, 10);
    fx.push({ kind: 'fire', x: x0, z: z0, x1, z1, t: dur, color: 0xff6a20, tele: G.FX.telegraph({ shape: 'rect', x: x0, z: z0, angle: a, length: len, width: 2.4, hold: true, color: 0xff5a1a, k: 1.5 }) });
    G.FX.burst(x0, hy(x0, z0) + 0.8, z0, { count: 18, color: 0xff8a3a, intensity: 2.6, speed: [3, 8], life: [0.2, 0.4], size: [0.6, 0.05] });
    G.Audio.play('fireDash');
  };
  V.pyCombust = (x, z, r) => {
    r = U.clamp(+r || 6, 1, 16);
    const y = hy(x, z);
    G.FX.ring(x, y + 0.2, z, 0.5, r, 0.45, 0xff7a2a, 2.8);
    G.FX.ring(x, y + 0.4, z, 0.3, r * 0.6, 0.3, 0xffd27a, 2);
    G.Render.flash(x, y + 2, z, 0xff7a2a, 60, 0.3, 18);
    G.Audio.play('explode', { big: true });
  };

  // ---- cleric ----
  V.clShield = (x, z, key) => {
    const y = hy(x, z);
    G.FX.ring(x, y + 0.3, z, 0.5, 10, 0.6, 0xffeebb, 2.4);
    G.FX.burst(x, y + 1, z, { count: 36, color: 0xfff4c8, intensity: 2.2, spread: 'up', speed: [3, 7], life: [0.5, 0.9], size: [0.4, 0.03], drag: 2, jitter: 2 });
    G.Audio.play('holyShield');
  };

  // ---- berserker ----
  V.bzLeap = (x0, z0, x1, z1, key) => {
    G.FX.smoke(x0, hy(x0, z0) + 0.4, z0, 8, 0x6a5a4e, 2, 3);
    G.FX.telegraph({ shape: 'circle', x: x1, z: z1, r: 4, dur: 0.55, color: 0xff6a3a, k: 1.5 });
    G.Audio.play('leap');
  };
  V.bzLand = (x, z, r) => {
    const y = hy(x, z);
    G.FX.explosion(x, y, z, U.clamp(+r || 4, 1, 8), 0xff7a4a, 0.5 * near(x, z));
    G.FX.gibs(x, y + 0.4, z, 0x6a5a4e, 12, 0.3, 9);
    G.Audio.play('slam');
  };
  V.bzRoar = (x, z, key) => {
    const y = hy(x, z);
    G.FX.ring(x, y + 0.3, z, 0.5, 6.5, 0.45, 0xff5a3a, 2.6);
    G.FX.ring(x, y + 0.8, z, 0.3, 4, 0.35, 0xffffff, 1.6);
    G.FX.burst(x, y + 1.5, z, { count: 30, color: 0xff7a4a, intensity: 2.2, spread: 'ring', speed: [6, 14], life: [0.3, 0.5], size: [0.45, 0.04], drag: 3 });
    G.Audio.play('warCry');
    if (mine(key)) G.Render.shake(0.35);
  };

  // ---- engineer ----
  V.enTurret = (id, x, z, dur, key) => { CL.addSummon('turret', { id: String(id), owner: String(key), x, z, dur: U.clamp(+dur || 14, 1, 30) }); };
  V.enTitan = (id, x, z, dur, key) => { CL.addSummon('titan', { id: String(id), owner: String(key), x, z, dur: U.clamp(+dur || 8, 1, 15) }); };
  V.enMines = (id, x, z, ang, life, key) => {
    id = String(id);
    life = U.clamp(+life || 20, 1, 60) + 0.5;
    const pts = minePoints(+x || 0, +z || 0, +ang || 0, 5 + 2 * cv(ownerOf(key), 'enMine'));
    for (const m of pts) {
      later(0.05 + m.k * 0.06, () => {
        CL.addSummon('mine', { id: id + '-' + m.k, owner: String(key), x: m.x, z: m.z, dur: life });
        G.FX.burst(m.x, hy(m.x, m.z) + 0.3, m.z, { count: 5, color: 0xff8a6a, intensity: 2, speed: [1, 3], life: [0.1, 0.25], size: [0.3, 0.02] });
      });
    }
    G.Audio.play('mineThrow');
  };
  // the turrets' target: the owner's copy on every machine learns it, and a cyan reticle shows it
  V.enMark = (key, id) => {
    const o = ownerOf(key);
    if (!o) return;
    id = +id;
    if (!Number.isFinite(id)) return;
    if (o.engMarkId != null && o.engMarkId !== id) CL.marks.delete(o.engMarkId + ':4');
    o.engMarkId = id; o.engMarkUntil = G.Game.time + ENG.markT;
    V.mark(id, ENG.markT, 4);
  };
  // overclock: every turret of this engineer fires twice as fast (and its shots burst) for a while,
  // and keeps standing 4 s longer
  V.enOc = (dur, key) => {
    const o = ownerOf(key);
    if (!o) return;
    o.ocT = U.clamp(+dur || 6, 0.5, 12);
    for (const s of CL.summons) {
      if (s.kind !== 'turret' || s.owner !== String(key) || s.dead) continue;
      s.dur = Math.min(s.t + 30, s.dur + 4);
      G.FX.ring(s.x, s.y + 0.6, s.z, 0.3, 2.4, 0.35, 0x8ff4ff, 2.6);
      G.FX.lightning(o.x, o.y + 1.4, o.z, s.x, s.y + 1.2, s.z, 0x8ff4ff, 0.2, 0.25, 0.3);
    }
    G.FX.burst(o.x, o.y + 1.2, o.z, { count: 16, color: 0x9ff4ff, intensity: 2.6, spread: 'up', speed: [3, 7], life: [0.2, 0.4], size: [0.35, 0.02] });
    G.Audio.play('empCharge');
    if (o === G.Player) G.UI.toast('과부하 ' + Math.round(o.ocT) + '초', 'good', 1.4);
  };

  // ---- assassin ----
  V.asStep = (x0, z0, x1, z1, key) => {
    const y = hy(x0, z0) + 1, a = Math.atan2(z1 - z0, x1 - x0), len = U.dist(x0, z0, x1, z1);
    G.FX.smoke(x0, y, z0, 8, 0x2a1a3a, 1.6, 2);
    G.FX.beam(x0, y, z0, a, len, 0.5, 0xb07aff, 0.22);
    G.FX.smoke(x1, hy(x1, z1) + 1, z1, 6, 0x2a1a3a, 1.4, 2);
    G.FX.burst(x1, hy(x1, z1) + 1, z1, { count: 12, color: 0xc8a0ff, intensity: 2.4, speed: [2, 6], life: [0.2, 0.35], size: [0.35, 0.02] });
    G.Audio.play('shadowStep');
  };
  V.asVanish = (x, z, key) => { G.FX.smoke(x, hy(x, z) + 1, z, 16, 0x2a1a3a, 2.2, 3); G.Audio.play('vanish'); };
  V.asAmbush = (x, z) => { G.FX.burst(x, hy(x, z) + 1.2, z, { count: 14, color: 0xc8a0ff, intensity: 2.6, speed: [3, 8], life: [0.15, 0.3], size: [0.4, 0.02] }); G.Audio.play('crit'); };
  V.asBurst = (x, z) => {
    const y = hy(x, z) + 1.2;
    G.FX.explosion(x, y - 1, z, 2.2, 0xb07aff, 0.2 * near(x, z));
    G.FX.burst(x, y, z, { count: 24, color: 0xe0c8ff, intensity: 3, speed: [4, 10], life: [0.2, 0.4], size: [0.4, 0.03] });
    G.Audio.play('markBurst');
  };
  V.asCut = (x0, z0, x1, z1) => {
    const y = hy(x1, z1) + 1.1, a = Math.atan2(z1 - z0, x1 - x0), len = Math.max(0.5, U.dist(x0, z0, x1, z1));
    G.FX.beam(x0, y, z0, a, len, 0.35, 0xc8a0ff, 0.16);
    G.FX.burst(x1, y, z1, { count: 10, color: 0xe8d8ff, intensity: 2.8, speed: [3, 8], life: [0.1, 0.25], size: [0.4, 0.02] });
    if (near(x1, z1) > 0.4) G.Audio.play('cut');
  };

  // ---- chronomancer ----
  V.chEcho = (id, dur, key) => { CL.addSummon('chEcho', { id: String(id), owner: String(key), dur: U.clamp(+dur || 6, 1, 15) }); };
  V.chRewind = (x0, z0, x1, z1, key) => {
    const y0 = hy(x0, z0) + 1, y1 = hy(x1, z1) + 1;
    G.FX.explosion(x0, y0 - 1, z0, 2.5, 0x7fffe0, 0.15 * near(x0, z0));
    for (let i = 0; i < 16; i++) { const k = i / 16; G.FX.trail(U.lerp(x0, x1, k), U.lerp(y0, y1, k) + Math.sin(k * Math.PI), U.lerp(z0, z1, k), 0x7fffe0, 0.5, 0.35 + k * 0.2, 2.2); }
    G.FX.ring(x1, y1 - 0.7, z1, 0.3, 2.2, 0.35, 0x7fffe0, 2.4);
    G.Audio.play('rewind');
  };
  V.chHasteFx = (x, z) => { G.FX.ring(x, hy(x, z) + 0.3, z, 0.5, 10, 0.5, 0x7fffe0, 2.4); G.Audio.play('haste'); };
  V.chHaste = (dur, ...keys) => {
    dur = U.clamp(+dur || 5, 0.5, 12);
    for (const k of keys) {
      const o = HS.get(String(k));
      if (!o) continue;
      o.hasteT = Math.max(o.hasteT || 0, dur);
      G.FX.burst(o.x, o.y + 1, o.z, { count: 14, color: 0x9ffff0, intensity: 2.2, spread: 'up', speed: [2, 5], life: [0.3, 0.6], size: [0.35, 0.02] });
      if (o === G.Player) G.UI.toast('가속 ' + Math.round(dur) + '초', 'good', 1.6);
    }
  };
  V.chStop = (d, x, z, key) => {
    CL.stopT = U.clamp(+d || 0, 0, 8);
    G.Render.satTarget = 0.3;
    G.Render.screenFlash(0.25);
    G.Audio.play('timeStop');
    x = +x || 0; z = +z || 0;
    CL.stopAt = { x, z };
    for (let i = 0; i < 3; i++) later(i * 0.12, () => G.FX.ring(x, hy(x, z) + 0.3, z, 1, 30, 0.8, 0x7fffe0, 2));
    if (key != null) CL.addSummon('dial', { id: 'dial-' + key, owner: String(key), x, z, r: 12, dur: CL.stopT + 0.6 });
  };
  // time runs again: everything it owes comes due at once (the host deals it), and the clock's rim
  // throws a shockwave
  function stopEnd() {
    if (['playing', 'levelup', 'paused'].includes(G.Game.state)) G.Render.satTarget = 1;
    G.Audio.play('timeResume');
    const at = CL.stopAt;
    if (at) { G.FX.ring(at.x, hy(at.x, at.z) + 0.3, at.z, 0.5, 12, 0.5, 0xbffff4, 3); G.FX.ring(at.x, hy(at.x, at.z) + 0.6, at.z, 0.3, 9, 0.4, 0xffffff, 2); G.Render.screenFlash(0.18); }
    const h = CL.stopBy;
    CL.stopBy = null;
    if (!G.auth() || !h || !h.cls) return;
    const s = h.stats, owed = [];
    for (const e of G.Enemies.list) if (e.alive && e.stopAcc > 0) { owed.push([e, e.stopAcc]); e.stopAcc = 0; }
    const bossDone = new Set();
    for (const t of G.Bosses.targets) {
      const b = t.boss;
      if (!t.alive || !b || bossDone.has(b) || !(b.stopAcc > 0)) continue;
      bossDone.add(b);
      owed.push([t, b.stopAcc]);
      b.stopAcc = 0;
    }
    let n = 0;
    for (const [t, amt] of owed) {
      if (n++ < 14) G.Net.vis('chDebt', R1(t.x), R1(t.z));
      C.damage(t, amt * (cv(h, 'chDebt') ? 1.2 : 0.75), { canCrit: false, source: 'ult', cls: 'chain', by: h });
    }
    if (at) C.forEachTarget(at.x, at.z, 12, (t) => {
      const dx = t.x - at.x, dz = t.z - at.z, d = Math.hypot(dx, dz) || 1;
      C.damage(t, 85 * s.dmgMult, { canCrit: false, kx: dx / d, kz: dz / d, knock: 10, source: 'ult', by: h });
    });
  }

  // ---- gunslinger ----
  V.gsFan = (x, z, a, n, key) => {
    const y = hy(x, z) + 1.35;
    G.FX.burst(x + Math.cos(a) * 0.8, y, z + Math.sin(a) * 0.8, { count: 16, color: 0xffd27a, intensity: 2.8, speed: [5, 12], life: [0.06, 0.16], size: [0.4, 0.02], dir: { x: Math.cos(a), y: 0, z: Math.sin(a) }, cone: 0.5 });
    G.FX.smoke(x + Math.cos(a) * 0.9, y, z + Math.sin(a) * 0.9, 3, 0x5a5048, 1.2, 2);
    n = U.clamp(n | 0, 1, 8);
    for (let i = 0; i < n; i++) later(i * 0.035, () => G.Audio.play('gun'));
    if (mine(key)) G.Render.shake(0.22);
    const h = ownerOf(key);
    if (h && !G.auth()) fanShots(h, x, z, a, n, true);
  };
  V.gsRoll = (x, z, a, key) => { G.FX.smoke(x, hy(x, z) + 0.3, z, 6, 0x7a6a58, 1.4, 3); G.Audio.play('roll'); G.Audio.play('reload'); };
  V.gsLasso = (x0, z0, x1, z1, key) => {
    const y0 = hy(x0, z0) + 1.3, y1 = hy(x1, z1) + 1.1, a = Math.atan2(z1 - z0, x1 - x0), len = U.dist(x0, z0, x1, z1);
    G.FX.beam(x0, (y0 + y1) / 2, z0, a, len, 0.12, 0xd8b078, 0.3);
    G.FX.ring(x1, y1 - 0.8, z1, 0.3, 1.3, 0.3, 0xd8b078, 2);
    G.Audio.play('lasso');
  };
  V.gsYank = (key, x, z) => { const h = ownerOf(key); if (h && h.drive === 'input') yank(h, +x || 0, +z || 0); };
  V.gsShot = (x0, z0, x1, z1) => {
    const y = hy(x1, z1) + 1.2, a = Math.atan2(z1 - z0, x1 - x0), len = U.dist(x0, z0, x1, z1);
    G.FX.beam(x0, y, z0, a, len, 0.25, 0xffe0a0, 0.12);
    G.FX.burst(x1, y, z1, { count: 12, color: 0xffffff, intensity: 3, speed: [4, 9], life: [0.1, 0.25], size: [0.4, 0.02] });
    G.Audio.play('gun');
    G.Audio.play('crit');
  };

  // ================= the ultimates: what stays on the field, and how it looks =================
  // an additive glow made for one summon (its opacity changes), thrown away with it
  const addMat = (color, k = 2, op = 1, side = THREE.FrontSide) => new THREE.MeshBasicMaterial({ color: U.hdr(color, k), transparent: true, opacity: op, blending: THREE.AdditiveBlending, depthWrite: false, side });
  const ownMat = (s, m) => { (s.mats || (s.mats = [])).push(m); return m; };
  const dropAll = (s) => { if (s.mats) for (const m of s.mats) m.dispose(); s.mats = null; dropMesh(s); };
  const outward = (q, x, z) => { const dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; };

  // ---- shard mage: the falling crystal ----
  SUM.crystal = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const glass = mat('cyGlass', () => new THREE.MeshStandardMaterial({ color: 0xa8ccff, emissive: 0x3a6cff, emissiveIntensity: 0.8, roughness: 0.12, metalness: 0.25, flatShading: true }));
      s.body = addM(g, geo('cyBody', () => new THREE.OctahedronGeometry(1, 0).scale(1.2, 3.1, 1.2)), glass, 0, 0, 0);
      addM(s.body, geo('cyCoreG', () => new THREE.OctahedronGeometry(0.5, 0).scale(1, 2.8, 1)), mat('cyCore', () => glowM(0xd8ecff, 3.4)), 0, 0, 0, false);
      s.bits = new THREE.Group();
      g.add(s.bits);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + 0.4, rr = 1.7 + (i % 2) * 0.5;
        const m = addM(s.bits, geo('cyBit', () => new THREE.OctahedronGeometry(0.42, 0).scale(0.8, 2.1, 0.8)), glass, Math.cos(a) * rr, -1.7, Math.sin(a) * rr);
        m.rotation.set(Math.sin(a) * 0.55, a, -Math.cos(a) * 0.55);
      }
      s.bits.visible = false;
      s.y = hy(s.x, s.z);
      s.rest = s.y + 2.3;
      g.position.set(s.x, s.y + 42, s.z);
      scene().add(g);
      s.fall = 0.55; s.hit = false; s.cd = 0.5; s.boomed = false;
      s.tele = G.FX.telegraph({ shape: 'circle', x: s.x, z: s.z, r: 6.5, dur: s.fall, color: 0x9fd0ff, k: 1.6 });
      G.Audio.play('meteorFall');
    },
    update(s, dt, t, o, idle) {
      const g = s.mesh;
      if (!s.hit) {
        const k = Math.min(1, s.t / s.fall);
        g.position.y = U.lerp(s.y + 42, s.rest, k * k);
        for (let i = 0; i < 3; i++) G.FX.trail(s.x + U.rand(-0.6, 0.6), g.position.y + U.rand(0, 3), s.z + U.rand(-0.6, 0.6), 0x9fd0ff, 1.1, 0.35, 2.6);
        if (k < 1) return;
        s.hit = true;
        s.bits.visible = true;
        G.FX.explosion(s.x, s.y, s.z, 6.5, 0x8fc0ff, 0.6 * near(s.x, s.z));
        G.FX.ring(s.x, s.y + 0.3, s.z, 0.5, 9, 0.55, 0xd8ecff, 3);
        G.FX.gibs(s.x, s.y + 0.6, s.z, 0x9fc8ff, 16, 0.3, 11);
        G.FX.burst(s.x, s.y + 1, s.z, { count: 50, color: 0xcfe6ff, intensity: 3, spread: 'ring', speed: [8, 20], life: [0.3, 0.6], size: [0.5, 0.04], drag: 3, up: 3 });
        G.Audio.play('explode', { big: true }); G.Audio.play('nova');
        if (mine(s.owner)) { G.Render.shake(0.55); G.Game.hitstop(0.06); }
        if (G.auth()) {
          const st = o.stats;
          C.forEachTarget(s.x, s.z, 6.5, (q) => {
            const [kx, kz] = outward(q, s.x, s.z);
            C.damage(q, 130 * st.dmgMult, { kx, kz, knock: 14, source: 'ult', by: o });
            stun(q, 1.2);
          });
        }
        return;
      }
      // set in the ground: turning slowly, breathing light, shooting shards at whatever comes near
      s.body.rotation.y += dt * 0.7;
      s.bits.rotation.y -= dt * 0.25;
      g.position.y = s.rest + Math.sin(t * 2) * 0.08;
      if (Math.random() < 0.5) { const a = Math.random() * TAU; G.FX.P.emit(s.x + Math.cos(a) * 1.4, s.y + 0.4, s.z + Math.sin(a) * 1.4, 0, U.rand(2, 5), 0, 0.6, 0.35, 0.02, 1.6, 2.2, 3.2, 1, 0.5, 0); }
      const end = s.dur - 0.4;
      if (s.t >= end) {
        if (!s.boomed) {
          s.boomed = true;
          G.FX.gibs(s.x, s.rest, s.z, 0xbfdcff, 22, 0.35, 13);
          G.FX.explosion(s.x, s.y + 1, s.z, 7, 0x9fd0ff, 0.45 * near(s.x, s.z));
          G.FX.ring(s.x, s.y + 0.3, s.z, 0.5, 8, 0.5, 0xffffff, 2.6);
          G.Audio.play('shatter');
          if (G.auth()) {
            const st = o.stats;
            C.forEachTarget(s.x, s.z, 7, (q) => { const [kx, kz] = outward(q, s.x, s.z); C.damage(q, 105 * st.dmgMult, { kx, kz, knock: 12, source: 'ult', by: o }); });
          }
        }
        g.scale.setScalar(Math.max(0.01, (s.dur - s.t) / 0.4));
        return;
      }
      s.cd -= dt;
      if (idle || s.cd > 0) return;
      s.cd = 0.45;
      const st = o.stats, ex = new Set();
      for (let i = 0; i < 3; i++) {
        const q = C.nearest(s.x, s.z, 14, ex);
        if (!q) break;
        ex.add(q);
        if (q.boss) for (const b of q.boss.targets) ex.add(b);
        const a = Math.atan2(q.z - s.z, q.x - s.x);
        G.Proj.spawnPlayer({ x: s.x + Math.cos(a) * 1.3, z: s.z + Math.sin(a) * 1.3, y: s.y + 2.6, angle: a, speed: 30, life: 0.65, dmg: 19 * st.dmgMult,
          size: 1.1, homing: 2, color: 0xbfe0ff, source: 'ult', by: o, cos: !G.auth() });
      }
      if (ex.size) {
        G.FX.burst(s.x, s.y + 3.5, s.z, { count: 6, color: 0xd8ecff, intensity: 2.6, speed: [2, 5], life: [0.1, 0.25], size: [0.4, 0.03] });
        if (near(s.x, s.z) > 0.4) G.Audio.play('shardShot');
      }
    },
    end(s) { if (s.tele) s.tele.kill(); dropMesh(s); },
  };
  V.shCrystal = (id, x, z, dur, key) => { CL.addSummon('crystal', { id: String(id), owner: String(key), x, z, dur: U.clamp(+dur || 6, 1, 10) }); };

  // ---- guardian: the fortress ----
  SUM.fort = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const gold = mat('ftGold', () => std(0xe0b85a, { metalness: 0.75, roughness: 0.3 }));
      const stone = mat('ftStone', () => std(0xe6dcc4, { metalness: 0.1, roughness: 0.7 }));
      const glow = mat('bnGlow', () => glowM(0xffd98a, 3));
      s.walls = [];
      const n = 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU, w = new THREE.Group(), p = new THREE.Group();
        w.position.set(Math.cos(a) * s.r, 0, Math.sin(a) * s.r);
        face(w, a); // its front looks outward
        w.add(p);
        g.add(w);
        addM(p, geo('ftSlab', () => new THREE.BoxGeometry(2.6, 3.4, 0.55).translate(0, 1.7, 0)), stone);
        addM(p, geo('ftCap', () => new THREE.BoxGeometry(2.9, 0.35, 0.75).translate(0, 3.55, 0)), gold);
        for (const sx of [-0.9, 0, 0.9]) addM(p, geo('ftMerlon', () => new THREE.BoxGeometry(0.55, 0.55, 0.6).translate(0, 4.0, 0)), gold, sx, 0, 0);
        addM(p, geo('ftCrest', () => new THREE.CylinderGeometry(0.42, 0.42, 0.08, 6).rotateX(Math.PI / 2)), glow, 0, 1.9, 0.3, false);
        s.walls.push(p);
      }
      s.shell = addM(g, geo('ftShell', () => new THREE.CylinderGeometry(1, 1, 1, 64, 1, true)), ownMat(s, addMat(0xffd98a, 1.3, 0.2, THREE.DoubleSide)), 0, 1.7, 0, false);
      s.shell.scale.set(s.r, 3.4, s.r);
      s.edge = addM(g, geo('dmEdge', () => new THREE.RingGeometry(0.95, 1, 72).rotateX(-Math.PI / 2)), ownMat(s, addMat(0xffd98a, 2, 0.7)), 0, 0.1, 0, false);
      s.edge.scale.setScalar(s.r);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      scene().add(g);
      s.tick = 0; s.push = 0; s.fell = false; s.guard = 0.6; s.wall = true; s.slowK = 0.6;
      G.FX.explosion(s.x, s.y, s.z, 4, 0xffd98a, 0.5 * near(s.x, s.z));
      G.FX.ring(s.x, s.y + 0.3, s.z, 0.5, s.r + 1.5, 0.5, 0xffe6a0, 3);
      G.FX.smoke(s.x, s.y + 0.4, s.z, 14, 0x8a7a5e, 2.4, 6);
      G.FX.pillar(s.x, s.z, 0xffd98a, 70, 12);
      G.Audio.play('slam'); G.Audio.play('fortRise');
      if (mine(s.owner)) G.Render.shake(0.5);
    },
    update(s, dt, t, o) {
      const rise = U.easeOutBack(Math.min(1, s.t / 0.45)), fallAt = s.dur - 0.55, fk = s.t > fallAt ? Math.min(1, (s.t - fallAt) / 0.4) : 0;
      for (const p of s.walls) { p.position.y = (rise - 1) * 4.4; p.rotation.x = fk * fk * 1.5; }
      if (fk > 0) { s.guard = 0; s.wall = false; s.slowK = 0; }
      const op = Math.min(1, s.t / 0.3) * (1 - fk);
      s.shell.material.opacity = (0.16 + Math.sin(t * 3) * 0.04) * op;
      s.edge.material.opacity = 0.7 * op;
      if (Math.random() < 0.6 && fk === 0) { const a = Math.random() * TAU; G.FX.P.emit(s.x + Math.cos(a) * s.r, s.y + 0.3, s.z + Math.sin(a) * s.r, 0, U.rand(2, 4), 0, 0.8, 0.35, 0.02, 2.6, 2.2, 1.1, 1, 0.4, 0); }
      // the walls hit the ground
      if (fk >= 1 && !s.fell) {
        s.fell = true;
        for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; G.FX.smoke(s.x + Math.cos(a) * (s.r + 2), s.y + 0.4, s.z + Math.sin(a) * (s.r + 2), 3, 0x8a7a5e, 2, 4); }
        G.FX.gibs(s.x, s.y + 0.5, s.z, 0xd8cfb8, 18, 0.4, 14);
        G.FX.ring(s.x, s.y + 0.3, s.z, s.r, s.r + 4, 0.4, 0xffd98a, 2.6);
        G.Audio.play('slam'); G.Audio.play('explode', { big: true });
        if (mine(s.owner)) G.Render.shake(0.45);
        if (G.auth()) {
          const st = o.stats;
          C.forEachTarget(s.x, s.z, s.r + 3.5, (q) => {
            if (U.dist(q.x, q.z, s.x, s.z) < s.r - 1.5) return;
            const [kx, kz] = outward(q, s.x, s.z);
            C.damage(q, GD.fall * st.dmgMult, { kx, kz, knock: 10, source: 'ult', by: o });
            stun(q, 1);
          });
        }
      }
      if (!G.auth() || s.t > fallAt) return;
      // nothing walks in: whatever is inside is shoved back out (bosses are only slowed)
      s.push -= dt;
      if (s.push <= 0) {
        s.push = 0.15;
        C.forEachTarget(s.x, s.z, s.r - 0.2, (q) => { if (q.isBoss || !q.knock) return; const [kx, kz] = outward(q, s.x, s.z); q.knock(kx, kz, 9); });
      }
      s.tick -= dt;
      if (s.tick > 0) return;
      s.tick = 0.5;
      const st = o.stats;
      for (const h of HS.list) if (h.alive && U.dist2(h.x, h.z, s.x, s.z) < s.r * s.r) h.heal(h.stats.maxHp * 0.015, true, o);
      C.forEachTarget(s.x, s.z, s.r + 1.2, (q) => {
        if (U.dist(q.x, q.z, s.x, s.z) > s.r - 1.2) C.damage(q, 14 * st.dmgMult, { canCrit: false, source: 'ult', by: o });
        else if (q.isBoss) { C.damage(q, GD.bossBurn * st.dmgMult, { canCrit: false, source: 'ult', cls: 'burn', by: o }); slow(q, GD.bossSlow, 0.7); }
      });
    },
    end(s) { dropAll(s); },
  };
  V.gdFort = (id, x, z, r, dur, key) => { CL.addSummon('fort', { id: String(id), owner: String(key), x, z, r: U.clamp(+r || 7.5, 3, 14), dur: U.clamp(+dur || 6, 1, 12) }); };
  // the guardian goes up, hammer raised, and comes down where its fortress will stand (its own
  // machine carries it; everyone sees the jump in its flags)
  V.gdLeap = (x0, z0, x1, z1, dur, key) => {
    x0 = +x0 || 0; z0 = +z0 || 0; x1 = +x1 || 0; z1 = +z1 || 0; dur = U.clamp(+dur || 0.5, 0.2, 1);
    const h = ownerOf(key);
    if (h && h.drive === 'input' && h.alive) { h.leap = { x0, z0, x1, z1, t: 0, dur, h: 4 }; h.invuln = Math.max(h.invuln, dur + 0.2); h.facing = Math.atan2(z1 - z0, x1 - x0); }
    const y0 = hy(x0, z0), y1 = hy(x1, z1);
    G.FX.ring(x0, y0 + 0.2, z0, 0.4, 2.6, 0.3, 0xffd98a, 2.2);
    G.FX.smoke(x0, y0 + 0.3, z0, 6, 0x8a7a5e, 1.6, 3);
    G.FX.telegraph({ shape: 'circle', x: x1, z: z1, r: GD.r, dur, color: 0xffd98a, k: 1.2 });
    G.FX.emitter(dur, (e) => {
      const k = Math.min(1, e.t / dur);
      G.FX.trail(U.lerp(x0, x1, k), U.lerp(y0, y1, k) + 1.2 + Math.sin(k * Math.PI) * 4, U.lerp(z0, z1, k), 0xffe6a0, 0.8, 0.3, 2.4);
    });
    G.Audio.play('leap');
  };
  // its hammer rings the walls (the host deals what it does)
  V.gdRing = (id) => {
    const s = CL.summons.find((q) => q.id === String(id) && q.kind === 'fort');
    if (!s || s.fell) return;
    G.FX.ring(s.x, s.y + 1.6, s.z, s.r - 0.4, s.r + 1.4, 0.22, 0xffe6a0, 2.4);
    G.FX.ring(s.x, s.y + 0.3, s.z, s.r - 0.2, s.r + 1.6, 0.25, 0xffd98a, 1.8);
    if (s.shell) s.shell.material.opacity = Math.min(0.5, s.shell.material.opacity + 0.18);
    if (near(s.x, s.z) > 0.4) G.Audio.play('clink');
  };

  // ---- falconer: the spirit eagle ----
  function eagleGroup() {
    const g = new THREE.Group();
    const body = mat('egBody', () => new THREE.MeshBasicMaterial({ color: U.hdr(0xe0ffd0, 1.6), transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }));
    const wingM = mat('egWing', () => new THREE.MeshBasicMaterial({ color: U.hdr(0xa8f07a, 1.8), transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    addM(g, geo('egBodyG', () => new THREE.SphereGeometry(0.3, 10, 8).scale(0.9, 0.8, 2.0)), body, 0, 0, 0, false);
    addM(g, geo('egHead', () => new THREE.SphereGeometry(0.18, 10, 8)), body, 0, 0.12, 0.62, false);
    addM(g, geo('egBeak', () => new THREE.ConeGeometry(0.07, 0.26, 5).rotateX(Math.PI / 2)), mat('hkGold', () => std(0xe8a530)), 0, 0.08, 0.85, false);
    const wing = geo('egWingG', () => new THREE.ConeGeometry(0.42, 2.2, 4, 1).rotateZ(-Math.PI / 2).scale(1, 0.08, 1).translate(1.1, 0, 0));
    const wL = addM(g, wing, wingM, 0.15, 0.06, 0, false), wR = addM(g, wing, wingM, -0.15, 0.06, 0, false);
    wR.scale.x = -1;
    for (let i = 0; i < 3; i++) { const tl = addM(g, geo('egTail', () => new THREE.ConeGeometry(0.1, 0.9, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.45)), wingM, 0, 0, -0.5, false); tl.rotation.y = (i - 1) * 0.3; }
    g.userData.wL = wL; g.userData.wR = wR;
    return g;
  }
  const EG = { T0: 0.3, PASS: 0.5, TURN: 0.25, L: 18, CLIMB: 0.45, DIVE: 0.3 };
  EG.END = EG.T0 + 3 * (EG.PASS + EG.TURN) - EG.TURN; // the third run is over
  EG.HIT = EG.END + EG.CLIMB + EG.DIVE;
  SUM.eagle = {
    make(s) {
      s.mesh = new THREE.Group();
      s.bird = eagleGroup();
      s.mesh.add(s.bird);
      s.mesh.scale.setScalar(0.01);
      scene().add(s.mesh);
      s.gy = hy(s.x, s.z);
      s.done = [false, false, false]; s.tx = s.x; s.tz = s.z; s.picked = false; s.struck = false;
      s.px = s.x - Math.cos(s.a0) * EG.L; s.pz = s.z - Math.sin(s.a0) * EG.L; s.py = s.gy + 7;
      G.Audio.play('eagleCry');
      G.FX.burst(s.px, s.py, s.pz, { count: 30, color: 0xd8ffc0, intensity: 2.6, speed: [3, 9], life: [0.3, 0.6], size: [0.5, 0.04] });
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
          // the cut: the whole run at once as it crosses the middle
          if (q >= 0 && !s.done[k]) {
            s.done[k] = true;
            G.FX.beam(s.x - ca * L, s.gy + 0.4, s.z - sa * L, a, L * 2, 3.4, 0xc8ffb0, 0.45);
            G.FX.burst(s.x, s.gy + 1.2, s.z, { count: 16, color: 0xd8ffc0, intensity: 2.6, spread: 'ring', speed: [4, 10], life: [0.2, 0.4], size: [0.45, 0.03] });
            if (near(s.x, s.z) > 0.3) G.Audio.play('hawk');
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
          G.FX.explosion(ux, gy, uz, 3.2, 0xc8ffb0, 0.45 * near(ux, uz));
          G.FX.burst(ux, gy + 1, uz, { count: 40, color: 0xe8ffd8, intensity: 3, speed: [5, 14], life: [0.3, 0.6], size: [0.5, 0.04], drag: 2.5 });
          G.FX.ring(ux, gy + 0.3, uz, 0.5, 5, 0.45, 0xd8ffc0, 3);
          G.Audio.play('hawk'); G.Audio.play('slam');
          if (mine(s.owner)) { G.Render.shake(0.45); G.Game.hitstop(0.06); }
          s.bird.visible = false;
          if (G.auth()) {
            const st = o.stats, q = s.prey;
            if (q && q.alive) { C.damage(q, 315 * st.dmgMult, { source: 'ult', by: o, kx: q.x - s.x, kz: q.z - s.z, knock: 8 }); stun(q, 1.5); markEnemy(q, 4, 1); }
            C.forEachTarget(ux, uz, 3, (q2) => { if (q2 === q) return; const [kx, kz] = outward(q2, ux, uz); C.damage(q2, 63 * st.dmgMult, { kx, kz, knock: 8, source: 'ult', by: o }); });
          }
        }
      }
      const vx = x - s.px, vy = y - s.py, vz = z - s.pz;
      s.px = x; s.py = y; s.pz = z;
      s.mesh.position.set(x, y, z);
      const hv = Math.hypot(vx, vz);
      if (hv > 1e-4) face(s.mesh, Math.atan2(vz, vx));
      s.bird.rotation.x = U.clamp(Math.atan2(-vy, hv + 1e-4), -0.7, 1.4);
      const sc = 3.4 * Math.min(1, s.t / 0.25) * (s.struck ? 0 : 1);
      s.mesh.scale.setScalar(Math.max(0.01, sc));
      flap(s.bird, t * (tt > EG.END + EG.CLIMB ? 2 : 9), tt > EG.END + EG.CLIMB ? 0.25 : 1);
      if (!s.struck) for (let i = 0; i < 2; i++) G.FX.trail(x + U.rand(-1, 1), y + U.rand(-0.3, 0.3), z + U.rand(-1, 1), 0xb8f07a, 0.8, 0.35, 2.2);
    },
    end(s) { dropMesh(s); },
  };
  V.rgEagle = (id, x, z, a0, key) => { CL.addSummon('eagle', { id: String(id), owner: String(key), x, z, a0: +a0 || 0, dur: EG.HIT + 0.3 }); };
  V.rgTalon = (id, x, z) => { id = String(id); for (const s of CL.summons) if (s.id === id && s.kind === 'eagle') { s.tx = +x || s.tx; s.tz = +z || s.tz; } };

  // ---- pyromancer: the phoenix ----
  function phoenixGroup() {
    const g = new THREE.Group();
    const core = mat('pxCore', () => glowM(0xffd27a, 3.4));
    const fire = mat('pxFire', () => new THREE.MeshBasicMaterial({ color: U.hdr(0xff7a2a, 2.4), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    addM(g, geo('pxBody', () => new THREE.SphereGeometry(0.4, 10, 8).scale(0.8, 0.75, 1.9)), core, 0, 0, 0, false);
    addM(g, geo('pxHead', () => new THREE.SphereGeometry(0.24, 8, 6)), core, 0, 0.18, 0.78, false);
    addM(g, geo('pxBeak', () => new THREE.ConeGeometry(0.08, 0.3, 5).rotateX(Math.PI / 2)), fire, 0, 0.14, 1.05, false);
    for (let i = 0; i < 3; i++) { const c = addM(g, geo('pxCrest', () => new THREE.ConeGeometry(0.05, 0.4, 4)), fire, 0, 0.42, 0.62 - i * 0.12, false); c.rotation.x = -0.6 - i * 0.25; }
    const wing = geo('pxWing', () => new THREE.ConeGeometry(0.6, 2.6, 4, 1).rotateZ(-Math.PI / 2).scale(1, 0.1, 1).translate(1.3, 0, 0));
    const wL = addM(g, wing, fire, 0.25, 0.1, 0, false), wR = addM(g, wing, fire, -0.25, 0.1, 0, false);
    wR.scale.x = -1;
    for (let i = 0; i < 3; i++) { const tl = addM(g, geo('pxTail', () => new THREE.ConeGeometry(0.13, 1.9, 4).rotateX(-Math.PI / 2).translate(0, 0, -0.95)), fire, 0, 0, -0.55, false); tl.rotation.y = (i - 1) * 0.35; }
    g.userData.wL = wL; g.userData.wR = wR;
    return g;
  }
  // the flight: out to the circle (T1), round it raining fire (from B0 to T2), down into the middle
  // (T3), then reborn from the fire sea: up again (T4) and down once more (T5) for `reborn` in
  // rebornR. bomb: each firebomb (it was 28 with 40% of them thrown at empty ground)
  const PX = { R: 4.5, H: 7, T1: 0.6, T2: 2.8, T3: 3.1, T4: 3.8, T5: 4.2, B0: 0.45, bomb: 25, reborn: 55, rebornR: 6 };
  const pxRank = (q) => (q.isBoss ? 1e7 : 0) + (q.elite ? 1e5 : 0) + (q.hp || 0);
  SUM.phoenix = {
    make(s) {
      s.mesh = new THREE.Group();
      s.bird = phoenixGroup();
      s.bird.scale.setScalar(1.7);
      s.mesh.add(s.bird);
      scene().add(s.mesh);
      s.gy = hy(s.x, s.z); s.sy = hy(s.x0, s.z0) + 1.6;
      s.bombT = PX.B0; s.bombN = 0; s.dived = false; s.reborn = false; s.dived2 = false; s.ang = Math.atan2(s.z0 - s.z, s.x0 - s.x);
      s.px = s.x0; s.pz = s.z0; s.py = s.sy;
      s.mesh.position.set(s.px, s.py, s.pz);
      G.FX.explosion(s.x0, s.sy - 1.4, s.z0, 3, 0xff8a3a, 0.2 * near(s.x0, s.z0));
      G.FX.pillar(s.x0, s.z0, 0xffa040, 60, 12);
      G.Audio.play('phoenix');
    },
    update(s, dt, t, o, idle) {
      const { R, H, T1, T2, T3, T4, T5 } = PX, tt = s.t, a0 = s.ang, w = TAU / 1.1, R0 = T3 + 0.25, HR = H * 0.6;
      let x, y, z;
      if (tt < T1) {
        const k = U.smoothstep(0, 1, tt / T1), cx = s.x + Math.cos(a0) * R, cz = s.z + Math.sin(a0) * R;
        x = U.lerp(s.x0, cx, k); z = U.lerp(s.z0, cz, k); y = U.lerp(s.sy, s.gy + H, k) + Math.sin(k * Math.PI) * 3;
      } else if (tt < T2) {
        const b = a0 + (tt - T1) * w;
        x = s.x + Math.cos(b) * R; z = s.z + Math.sin(b) * R; y = s.gy + H + Math.sin(tt * 3) * 0.4;
      } else if (tt < R0) {
        const b = a0 + (T2 - T1) * w, k = Math.min(1, (tt - T2) / (T3 - T2));
        x = U.lerp(s.x + Math.cos(b) * R, s.x, k); z = U.lerp(s.z + Math.sin(b) * R, s.z, k); y = U.lerp(s.gy + H, s.gy + 0.6, k * k);
      } else if (tt < T4) {
        // reborn in the fire: straight up out of it
        const k = U.smoothstep(0, 1, (tt - R0) / (T4 - R0));
        x = s.x; z = s.z; y = s.gy + 0.6 + k * HR;
      } else {
        const k = Math.min(1, (tt - T4) / (T5 - T4));
        x = s.x; z = s.z; y = s.gy + 0.6 + HR * (1 - k * k);
      }
      const vx = x - s.px, vy = y - s.py, vz = z - s.pz, hv = Math.hypot(vx, vz);
      s.px = x; s.py = y; s.pz = z;
      s.mesh.position.set(x, y, z);
      if (hv > 1e-4) face(s.mesh, Math.atan2(vz, vx));
      s.bird.rotation.x = U.clamp(Math.atan2(-vy, hv + 1e-4), -0.6, 1.3);
      s.bird.rotation.z = tt > T1 && tt < T2 ? -0.45 : 0;
      flap(s.bird, t * 8, tt >= R0 && tt < T4 ? 1.3 : tt > T2 ? 0.3 : 1);
      if (s.bird.visible) {
        for (let i = 0; i < 3; i++) G.FX.P.emit(x + U.rand(-0.5, 0.5), y + U.rand(-0.3, 0.3), z + U.rand(-0.5, 0.5), U.rand(-1, 1), U.rand(-1, 2), U.rand(-1, 1), 0.5, 1.1, 0.1, 3, 1.2, 0.3, 1, 1, 0);
        if (Math.random() < 0.3) G.FX.trail(x, y, z, 0xffd27a, 1.6, 0.25, 2.6);
      }
      // the rain of fire (the host picks where each lands): always on an enemy when there is one,
      // every third on the strongest
      if (G.auth() && !idle && tt >= s.bombT && tt < T2 - 0.1) {
        s.bombT += 0.18;
        s.bombN++;
        let bx, bz;
        const list = [];
        C.forEachTarget(s.x, s.z, 7.5, (q) => list.push(q));
        if (list.length) {
          const q = s.bombN % 3 === 0 ? list.reduce((b, c) => (pxRank(c) > pxRank(b) ? c : b)) : list[Math.floor(Math.random() * list.length)];
          bx = q.x + U.rand(-0.6, 0.6); bz = q.z + U.rand(-0.6, 0.6);
        } else { const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * 6; bx = s.x + Math.cos(a) * r; bz = s.z + Math.sin(a) * r; }
        G.Net.vis('pyBomb', R1(x), R1(y), R1(z), R1(bx), R1(bz));
        const st = o.stats;
        G.Enemies.later(0.3, () => C.forEachTarget(bx, bz, 2.6, (q) => {
          const [kx, kz] = outward(q, bx, bz);
          C.damage(q, PX.bomb * st.dmgMult, { canCrit: false, source: 'ult', cls: 'burn', by: o, kx, kz, knock: 4 });
          if (q.applyStatus) q.applyStatus('burn', 7, 3);
        }));
      }
      // down into the middle of it all
      if (tt >= T3 && !s.dived) {
        s.dived = true;
        s.bird.visible = false;
        G.FX.explosion(s.x, s.gy, s.z, 7, 0xff7a2a, 0.7 * near(s.x, s.z));
        G.FX.pillar(s.x, s.z, 0xffb050, 90, 16);
        G.FX.ring(s.x, s.gy + 0.3, s.z, 0.5, 9, 0.5, 0xffd27a, 3);
        G.FX.gibs(s.x, s.gy + 0.5, s.z, 0x3a2a24, 14, 0.3, 11);
        G.Render.flash(s.x, s.gy + 2, s.z, 0xff7a2a, 120, 0.5, 26);
        G.Audio.play('explode', { big: true }); G.Audio.play('phoenix');
        if (mine(s.owner)) { G.Render.shake(0.6); G.Game.hitstop(0.06); }
        V.zoneFx('blaze', s.x, s.z, 5.5, 4);
        if (G.auth()) {
          const st = o.stats, x0 = s.x, z0 = s.z;
          C.forEachTarget(x0, z0, 7, (q) => {
            const [kx, kz] = outward(q, x0, z0);
            C.damage(q, 100 * st.dmgMult, { kx, kz, knock: 12, source: 'ult', cls: 'burn', by: o });
            if (q.applyStatus) q.applyStatus('burn', 7, 4);
          });
          CL.zones.push({ x: x0, z: z0, r: 5.5, t: 4, every: 0.4, tick: 0.3, by: o, fn(zn) {
            C.forEachTarget(zn.x, zn.z, zn.r, (q) => { C.damage(q, 5 * st.dmgMult, { canCrit: false, source: 'zone', cls: 'burn', by: o }); if (q.applyStatus) q.applyStatus('burn', 4, 2); });
          } });
        }
      }
      // a phoenix is born again from its own fire
      if (tt >= T3 + 0.25 && !s.reborn) {
        s.reborn = true;
        s.bird.visible = true;
        G.FX.pillar(s.x, s.z, 0xffd27a, 70, 12);
        G.FX.burst(s.x, s.gy + 1, s.z, { count: 40, color: 0xffc060, intensity: 3, spread: 'up', speed: [4, 10], life: [0.3, 0.6], size: [0.5, 0.05] });
        G.FX.ring(s.x, s.gy + 0.3, s.z, 0.4, 4, 0.4, 0xffe6a0, 2.6);
        G.Audio.play('phoenix');
      }
      // and comes down once more
      if (tt >= T5 && !s.dived2) {
        s.dived2 = true;
        s.bird.visible = false;
        G.FX.explosion(s.x, s.gy, s.z, PX.rebornR, 0xffb050, 0.5 * near(s.x, s.z));
        G.FX.pillar(s.x, s.z, 0xffd27a, 80, 14);
        G.FX.ring(s.x, s.gy + 0.3, s.z, 0.5, PX.rebornR + 1.5, 0.45, 0xffe6a0, 3);
        G.Render.flash(s.x, s.gy + 2, s.z, 0xffa040, 100, 0.4, 22);
        G.Audio.play('explode', { big: true });
        if (mine(s.owner)) { G.Render.shake(0.45); G.Game.hitstop(0.04); }
        if (G.auth()) {
          const st = o.stats, x0 = s.x, z0 = s.z;
          C.forEachTarget(x0, z0, PX.rebornR, (q) => {
            const [kx, kz] = outward(q, x0, z0);
            C.damage(q, PX.reborn * st.dmgMult, { kx, kz, knock: 8, source: 'ult', cls: 'burn', by: o });
          });
        }
      }
    },
    end(s) { dropMesh(s); },
  };
  V.pyPhoenix = (id, x0, z0, x, z, key) => { CL.addSummon('phoenix', { id: String(id), owner: String(key), x0: +x0 || 0, z0: +z0 || 0, x: +x || 0, z: +z || 0, dur: PX.T5 + 0.25 }); };
  V.pyBomb = (x0, y0, z0, x, z) => {
    const y1 = hy(x, z);
    G.FX.emitter(0.3, (e) => {
      const k = Math.min(1, e.t / 0.3), px = U.lerp(x0, x, k), pz = U.lerp(z0, z, k), py = U.lerp(y0, y1 + 0.3, k);
      for (let i = 0; i < 3; i++) G.FX.P.emit(px + U.rand(-0.2, 0.2), py + U.rand(-0.2, 0.2), pz + U.rand(-0.2, 0.2), 0, 0, 0, 0.3, 0.9, 0.1, 3, 1.3, 0.3, 1, 0, 0);
    });
    later(0.3, () => { G.FX.explosion(x, y1, z, 2.6, 0xff7a2a, 0.1 * near(x, z)); if (near(x, z) > 0.3) G.Audio.play('explode'); });
  };

  // ---- cleric: the angel ----
  function angelGroup(s) {
    const g = new THREE.Group();
    const light = ownMat(s, addMat(0xfff4d8, 1.5, 0.85));
    const wingM = ownMat(s, addMat(0xffeebb, 1.4, 0.55, THREE.DoubleSide));
    const gold = mat('anGold', () => glowM(0xffd98a, 3));
    addM(g, geo('anRobe', () => new THREE.ConeGeometry(0.75, 2.6, 12, 1, true)), light, 0, 0, 0, false);
    addM(g, geo('anChest', () => new THREE.SphereGeometry(0.42, 12, 8).scale(1, 1.2, 0.8)), light, 0, 1.25, 0, false);
    addM(g, geo('anHead', () => new THREE.SphereGeometry(0.3, 12, 8)), light, 0, 1.95, 0, false);
    addM(g, geo('anHalo', () => new THREE.TorusGeometry(0.42, 0.05, 6, 28).rotateX(Math.PI / 2)), gold, 0, 2.45, 0, false);
    s.wings = [];
    for (const sx of [-1, 1]) {
      const w = new THREE.Group();
      w.position.set(sx * 0.3, 1.35, -0.25);
      g.add(w);
      for (let i = 0; i < 5; i++) {
        const f = addM(w, geo('anFeather', () => new THREE.PlaneGeometry(0.55, 2.8).translate(0, 1.4, 0)), wingM, sx * i * 0.12, 0, 0, false);
        f.rotation.z = -sx * (0.35 + i * 0.32);
        f.scale.set(1, 1 - i * 0.12, 1);
      }
      s.wings.push({ g: w, sx });
    }
    const sw = addM(g, geo('anSword', () => new THREE.BoxGeometry(0.1, 2.2, 0.03).translate(0, 1.1, 0)), gold, 0.62, 1.2, 0.2, false);
    sw.rotation.z = -0.2;
    return g;
  }
  SUM.angel = {
    make(s) {
      s.mesh = new THREE.Group();
      s.body = angelGroup(s);
      s.body.scale.setScalar(1.5);
      s.mesh.add(s.body);
      scene().add(s.mesh);
      const o = HS.get(s.owner);
      if (o) { s.x = o.x; s.z = o.z; }
      s.mesh.position.set(s.x, hy(s.x, s.z) + 20, s.z);
      G.Audio.play('angel');
    },
    update(s, dt, t, o) {
      const k = U.easeOutCubic(Math.min(1, s.t / 0.7)), out = s.t > s.dur - 0.5 ? (s.t - (s.dur - 0.5)) / 0.5 : 0;
      const bx = o.x - Math.cos(o.facing) * 1.6, bz = o.z - Math.sin(o.facing) * 1.6;
      s.x = U.damp(s.x, bx, 5, dt); s.z = U.damp(s.z, bz, 5, dt);
      const y = hy(s.x, s.z) + 3.4 + Math.sin(t * 1.6) * 0.25 + (1 - k) * 16 + out * 6;
      s.mesh.position.set(s.x, y, s.z);
      s.mesh.rotation.y = U.dampAngle(s.mesh.rotation.y, Math.PI / 2 - o.facing, 4, dt);
      for (const w of s.wings) w.g.rotation.y = w.sx * (0.35 + Math.sin(t * 2.2) * 0.22);
      const op = 1 - out;
      for (const m of s.mats) m.opacity = (m.side === THREE.DoubleSide ? 0.55 : 0.85) * op;
      if (Math.random() < 0.7) G.FX.P.emit(s.x + U.rand(-2.5, 2.5), y + U.rand(-1, 2), s.z + U.rand(-2.5, 2.5), 0, U.rand(-1.5, -0.5), 0, 1.2, 0.35, 0.02, 2.8, 2.6, 2, 1, 0.3, 0);
      if (Math.random() < 0.25) G.FX.trail(s.x, y + 3.4, s.z, 0xffeebb, 0.9, 0.4, 2.2);
    },
    end(s) { dropAll(s); },
  };
  V.clAngel = (id, dur, key) => {
    CL.addSummon('angel', { id: String(id), owner: String(key), x: 0, z: 0, dur: U.clamp(+dur || 6, 1, 10) });
    const h = ownerOf(key);
    if (h) for (let i = 0; i < 3; i++) later(i * 0.15, () => G.FX.ring(h.x, h.y + 0.3, h.z, 0.5, 14, 0.7, 0xfff0c0, 2.4));
  };
  V.clSmite = (x, z) => {
    const y = hy(x, z);
    G.FX.lightning(x, y + 18, z, x, y + 0.2, z, 0xfff0b0, 0.7, 0.3, 0.15);
    G.FX.lightning(x + 0.2, y + 18, z, x, y + 0.2, z, 0xffffff, 0.3, 0.25, 0.05);
    G.FX.ring(x, y + 0.2, z, 0.3, 2.6, 0.35, 0xffeebb, 2.8);
    G.FX.burst(x, y + 0.8, z, { count: 18, color: 0xfff4c8, intensity: 2.8, spread: 'up', speed: [3, 8], life: [0.25, 0.5], size: [0.45, 0.03] });
    if (near(x, z) > 0.3) G.Audio.play('smite');
  };

  // ---- berserker: the great cleave ----
  V.bzWind = (x, z, key, dur) => {
    const h = ownerOf(key), T = U.clamp(+dur || 1, 0.3, 2);
    if (h) h.windT = T;
    G.Audio.play('bloodCharge');
    G.FX.emitter(T, (e) => {
      const o = ownerOf(key);
      if (!o || !o.alive) return;
      for (let i = 0; i < 4; i++) {
        const a = Math.random() * TAU, r = U.rand(3, 7), sp = r / 0.35;
        G.FX.P.emit(o.x + Math.cos(a) * r, o.y + U.rand(0.3, 2.2), o.z + Math.sin(a) * r, -Math.cos(a) * sp, U.rand(-0.5, 1), -Math.sin(a) * sp, 0.35, 0.55, 0.05, 2.8, 0.25, 0.2, 1, 0.5, 0);
      }
      if (Math.random() < 0.2) G.FX.ring(o.x, o.y + 0.2, o.z, 6, 0.5, 0.3, 0xff3a2a, 2.2);
      if (mine(key)) G.Render.shake(0.05 + e.t * 0.08);
    });
  };
  // side: which way the axe sweeps (the second comes back across the first); wave: the wave of blood follows
  V.bzCleave = (x, z, a, r, key, side, wave) => {
    r = U.clamp(+r || 8.5, 2, 14); a = +a || 0;
    const y = hy(x, z), half = 1.75, sd = +side < 0 ? -1 : 1, last = wave == null || +wave > 0;
    G.FX.emitter(0.14, (e) => {
      const k = Math.min(1, e.t / 0.14), b = a + sd * (-half + k * 2 * half);
      for (let i = 0; i < 10; i++) {
        const rr = r * (0.35 + Math.random() * 0.65), bb = b + U.rand(-0.08, 0.08);
        G.FX.P.emit(x + Math.cos(bb) * rr, y + 0.9 + U.rand(-0.2, 0.4), z + Math.sin(bb) * rr, Math.cos(bb) * 3, 1, Math.sin(bb) * 3, 0.45, 1.0, 0.1, 3.2, 0.35, 0.25, 1, 2, 0);
      }
    });
    G.FX.ring(x, y + 0.3, z, 1, r, 0.4, 0xff3a2a, 3);
    for (let i = 0; i < 7; i++) { const b = a - half + (i / 6) * 2 * half; G.FX.gibs(x + Math.cos(b) * r * 0.7, y + 0.3, z + Math.sin(b) * r * 0.7, 0x5a3a34, 3, 0.3, 7); }
    G.Render.flash(x + Math.cos(a) * 3, y + 1.5, z + Math.sin(a) * 3, 0xff3a2a, 120, 0.4, 24);
    G.Audio.play('cleave');
    if (last) G.Audio.play('slam');
    if (mine(key)) { G.Render.shake(last ? 0.7 : 0.4); G.Game.hitstop(last ? 0.09 : 0.04); if (last) G.Render.screenFlash(0.15); }
    if (last) bzWave(x, z, a);
  };
  // the wave of blood rolling out ahead
  const bzWave = (x, z, a) => later(0.15, () => G.FX.emitter(0.4, (e) => {
    const d = Math.min(18, (e.t / 0.4) * 18), cx = x + Math.cos(a) * d, cz = z + Math.sin(a) * d, px = -Math.sin(a), pz = Math.cos(a), gy = hy(cx, cz);
    for (let i = 0; i < 8; i++) { const w = U.rand(-2.25, 2.25); G.FX.P.emit(cx + px * w, gy + 0.3, cz + pz * w, Math.cos(a) * 6, U.rand(2, 5), Math.sin(a) * 6, 0.4, 0.8, 0.1, 2.6, 0.2, 0.15, 1, 1.5, 6); }
  }));
  // the second axe comes down on the strongest of the cleaved, then the wave rolls out
  V.bzChop = (x, z, a, tx, tz, key) => {
    x = +x || 0; z = +z || 0; a = +a || 0; tx = +tx || 0; tz = +tz || 0;
    const h = ownerOf(key), ty = hy(tx, tz), r = CL.BZ.ult.chopR;
    if (h && h.alive) h.facing = Math.atan2(tz - h.z, tx - h.x);
    G.FX.trail(x, hy(x, z) + 3.2, z, 0xff3a2a, 1.4, 0.2, 3);
    G.FX.lightning(tx, ty + 6, tz, tx, ty + 0.2, tz, 0xff3a2a, 0.5, 0.18, 0.12);
    G.FX.explosion(tx, ty, tz, r, 0xff3a2a, 0.45 * near(tx, tz));
    G.FX.ring(tx, ty + 0.2, tz, 0.3, r + 1, 0.35, 0xff5a3a, 3);
    G.FX.gibs(tx, ty + 0.4, tz, 0x5a3a34, 10, 0.35, 9);
    G.Render.flash(tx, ty + 1.2, tz, 0xff3a2a, 140, 0.45, 20);
    G.Audio.play('slam'); G.Audio.play('cleave');
    if (mine(key)) { G.Render.shake(0.75); G.Game.hitstop(0.1); G.Render.screenFlash(0.15); }
    bzWave(x, z, a);
  };

  // ---- engineer: the orbital laser ----
  SUM.orbital = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      s.px = s.x; s.pz = s.z;
      const tube = geo('obBeam', () => new THREE.CylinderGeometry(1, 1, 1, 24, 1, true).translate(0, 0.5, 0));
      s.aim = addM(g, geo('obAim', () => new THREE.CylinderGeometry(0.07, 0.07, 1, 6, 1, true).translate(0, 0.5, 0)), ownMat(s, addMat(0xff4a3a, 2.4, 0.8)), 0, 0, 0, false);
      s.aim.scale.y = 40;
      s.ret = addM(g, geo('obRet', () => new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2)), ownMat(s, addMat(0xff4a3a, 2.4, 0.9)), 0, 0.15, 0, false);
      s.cross = new THREE.Group();
      g.add(s.cross);
      for (let i = 0; i < 4; i++) { const m = addM(s.cross, geo('obTick', () => new THREE.BoxGeometry(0.12, 0.04, 0.9).translate(0, 0, 1.3)), s.ret.material, 0, 0.15, 0, false); m.rotation.y = (i * Math.PI) / 2; }
      s.beam = addM(g, tube, ownMat(s, addMat(0x8ff4ff, 2.2, 0.55)), 0, 0, 0, false);
      s.core = addM(g, tube, ownMat(s, addMat(0xffffff, 2.8, 0.9)), 0, 0, 0, false);
      s.beam.visible = s.core.visible = false;
      s.scorch = addM(g, geo('fdDisc', () => new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)), ownMat(s, addMat(0xff9a4a, 1.4, 0)), 0, 0.08, 0, false);
      g.position.set(s.x, hy(s.x, s.z), s.z);
      scene().add(g);
      s.on = false; s.tick = 0; s.boomed = false;
      G.Audio.play('lockOn');
    },
    update(s, dt, t, o, idle) {
      const g = s.mesh, LOCK = 0.8, end = s.dur - 0.4;
      // it follows its engineer's aim, at a walk (and no further than 24 m from them)
      if (s.on && s.t < end) {
        let tx = o.aimX, tz = o.aimZ;
        if (Number.isFinite(tx + tz)) {
          const od = U.dist(o.x, o.z, tx, tz);
          if (od > 24) { tx = o.x + ((tx - o.x) * 24) / od; tz = o.z + ((tz - o.z) * 24) / od; }
          const dx = tx - s.px, dz = tz - s.pz, d = Math.hypot(dx, dz), st = Math.min(d, 7 * dt);
          if (d > 0.05) { s.px += (dx / d) * st; s.pz += (dz / d) * st; }
        }
      }
      const y = hy(s.px, s.pz);
      g.position.set(s.px, y, s.pz);
      if (!s.on) {
        const k = Math.min(1, s.t / LOCK);
        s.ret.scale.setScalar(U.lerp(4, 2.4, k)); s.cross.rotation.y = t * 3; s.cross.scale.setScalar(U.lerp(1.6, 1, k));
        s.aim.material.opacity = Math.sin(t * 40) > 0 ? 0.9 : 0.35;
        if (Math.random() < 0.3) G.FX.spark(s.px, y + 0.3, s.pz, 0xff6a4a, 2, 3);
        if (s.t < LOCK) return;
        s.on = true; s.aim.visible = false;
        s.beam.visible = s.core.visible = true;
        s.ret.material.color.copy(U.hdr(0x8ff4ff, 2.4));
        G.FX.explosion(s.px, y, s.pz, 4, 0x8ff4ff, 0.5 * near(s.px, s.pz));
        G.Render.flash(s.px, y + 3, s.pz, 0x8ff4ff, 160, 0.4, 30);
        G.Audio.play('orbital');
        if (mine(s.owner)) G.Render.shake(0.45);
        return;
      }
      const k = s.t < end ? U.clamp((s.t - LOCK) / 0.15, 0, 1) : Math.max(0, (s.dur - s.t) / 0.4);
      const w = 2.4 * k * (1 + Math.sin(t * 30) * 0.05);
      s.beam.scale.set(Math.max(0.01, w), 60, Math.max(0.01, w)); s.core.scale.set(Math.max(0.01, w * 0.45), 60, Math.max(0.01, w * 0.45));
      s.ret.scale.setScalar(2.4 + Math.sin(t * 8) * 0.15); s.cross.rotation.y = t * 1.5;
      s.scorch.material.opacity = 0.35 * k; s.scorch.scale.setScalar(Math.max(0.01, 3 * k));
      for (let i = 0; i < 3; i++) { const a = Math.random() * TAU, r = Math.random() * 2.4; G.FX.P.emit(s.px + Math.cos(a) * r, y + 0.2, s.pz + Math.sin(a) * r, Math.cos(a) * 3, U.rand(3, 8), Math.sin(a) * 3, 0.4, 0.5, 0.03, 1.6, 2.8, 3, 1, 1, 0); }
      if (Math.random() < 0.15) G.FX.smoke(s.px, y + 0.5, s.pz, 1, 0x3a3a44, 1.6, 2);
      if (near(s.px, s.pz) > 0.3 && Math.random() < 0.12) G.Audio.play('beamHurt');
      if (s.t >= end && !s.boomed) {
        s.boomed = true;
        G.FX.explosion(s.px, y, s.pz, 5, 0x8ff4ff, 0.6 * near(s.px, s.pz));
        G.FX.ring(s.px, y + 0.3, s.pz, 0.5, 6, 0.45, 0xffffff, 3);
        G.Audio.play('explode', { big: true });
        if (G.auth()) {
          const st = o.stats, x0 = s.px, z0 = s.pz;
          C.forEachTarget(x0, z0, 5, (q) => { const [kx, kz] = outward(q, x0, z0); C.damage(q, 120 * st.dmgMult, { kx, kz, knock: 14, source: 'ult', by: o }); });
        }
      }
      if (!G.auth() || idle || s.t >= end) return;
      s.tick -= dt;
      if (s.tick > 0) return;
      s.tick = 0.25;
      const st = o.stats;
      C.forEachTarget(s.px, s.pz, 2.4, (q) => {
        C.damage(q, 11 * st.dmgMult * (q.isBoss || q.elite ? 2.5 : 1), { source: 'ult', cls: 'chain', by: o });
        slow(q, 0.3, 0.4);
      });
    },
    end(s) { dropAll(s); },
  };
  V.enOrbital = (id, x, z, dur, key) => { CL.addSummon('orbital', { id: String(id), owner: String(key), x, z, dur: U.clamp(+dur || 6, 1, 10) }); };

  // ---- assassin: the pentagram ----
  V.asStar = (id, x, z, R, a0, key) => {
    x = +x || 0; z = +z || 0; R = U.clamp(+R || 5.5, 2, 10); a0 = +a0 || 0;
    const pts = starPts(x, z, R, a0), y = hy(x, z), h = ownerOf(key);
    if (h) {
      h.hideT = STAR_BOOM;
      G.FX.smoke(h.x, h.y + 1, h.z, 14, 0x2a1a3a, 2, 3);
      // its own player's copy lands in the middle of the star when it goes off
      if (h.drive === 'input') later(STAR_BOOM - 0.02, () => { if (h.alive) { const p = freeSpot(x, z, 0.55); h.x = p.x; h.z = p.z; h.vx = h.vz = 0; } });
    }
    G.Audio.play('vanish');
    const tele = G.FX.telegraph({ shape: 'circle', x, z, r: R + 1, hold: true, color: 0xb07aff, k: 1.4 });
    for (let k = 0; k < 5; k++) {
      later(STAR_T0 + k * STAR_STEP, () => {
        const ax = pts[k * 2], az = pts[k * 2 + 1], bx = pts[k * 2 + 2], bz = pts[k * 2 + 3];
        const a = Math.atan2(bz - az, bx - ax), len = U.dist(ax, az, bx, bz), yy = hy(ax, az) + 0.25;
        G.FX.beam(ax, yy, az, a, len, 0.7, 0xc8a0ff, STAR_BOOM - STAR_T0 - k * STAR_STEP + 0.25);
        G.FX.smoke(ax, yy + 0.8, az, 4, 0x2a1a3a, 1.2, 2);
        G.FX.burst(bx, yy + 1, bz, { count: 12, color: 0xe0c8ff, intensity: 2.8, speed: [3, 8], life: [0.15, 0.3], size: [0.4, 0.02] });
        for (let i = 0; i < 8; i++) { const q = i / 8; G.FX.trail(U.lerp(ax, bx, q), yy + 1, U.lerp(az, bz, q), 0x9a6aff, 0.9, 0.3, 2.2); }
        G.Audio.play('cut');
        if (k % 2 === 0) G.Audio.play('shadowStep');
      });
    }
    later(STAR_T0 + 5 * STAR_STEP, () => { G.FX.ring(x, y + 0.25, z, R + 0.6, R + 1.1, 0.5, 0xc8a0ff, 3); G.Audio.play('markDeath'); });
    later(STAR_BOOM, () => {
      tele.kill();
      G.FX.explosion(x, y, z, R + 1, 0xb07aff, 0.55 * near(x, z));
      G.FX.burst(x, y + 1.2, z, { count: 50, color: 0xe0c8ff, intensity: 3, spread: 'ring', speed: [8, 18], life: [0.3, 0.6], size: [0.5, 0.04], drag: 3 });
      G.FX.pillar(x, z, 0xb07aff, 60, 12);
      G.Render.flash(x, y + 2, z, 0xb07aff, 120, 0.4, 24);
      G.Audio.play('markBurst'); G.Audio.play('explode', { big: true });
      if (mine(key)) { G.Render.shake(0.5); G.Game.hitstop(0.07); }
    });
  };
  V.asExec = (x, z) => {
    const y = hy(x, z) + 1.2;
    G.FX.burst(x, y, z, { count: 26, color: 0xff4a8a, intensity: 3, speed: [4, 10], life: [0.2, 0.45], size: [0.45, 0.03] });
    G.FX.gibs(x, y, z, 0x3a1a4a, 8, 0.25, 8);
    G.FX.dmgNumber(x, y + 0.8, z, '처형', 'crit');
    G.Audio.play('crit');
  };

  // ---- chronomancer: the great clock ----
  SUM.dial = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), m = (s.m = ownMat(s, addMat(0x7fffe0, 1.8, 0)));
      addM(g, geo('dlRing', () => new THREE.TorusGeometry(1, 0.012, 4, 96).rotateX(Math.PI / 2)), m, 0, 0.12, 0, false);
      addM(g, geo('dlRing2', () => new THREE.TorusGeometry(0.86, 0.006, 4, 96).rotateX(Math.PI / 2)), m, 0, 0.12, 0, false);
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * TAU, big = i % 5 === 0, rr = big ? 0.92 : 0.95;
        const tk = addM(g, geo(big ? 'dlTkB' : 'dlTk', () => new THREE.BoxGeometry(0.012, 0.01, big ? 0.1 : 0.04)), m, Math.cos(a) * rr, 0.12, Math.sin(a) * rr, false);
        face(tk, a);
      }
      s.hands = [[0.5, 0.03], [0.74, 0.018], [0.84, 0.008]].map(([len, w]) => addM(g, geo('dlHand' + len, () => new THREE.BoxGeometry(w, 0.01, len).translate(0, 0, len / 2)), m, 0, 0.13, 0, false));
      s.spin = [0, 0, 0];
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.set(s.r, 1, s.r);
      scene().add(g);
    },
    update(s, dt, t) {
      const fin = s.dur - 0.6, op = Math.min(1, s.t / 0.3) * (s.t > s.dur - 0.3 ? Math.max(0, (s.dur - s.t) / 0.3) : 1);
      s.m.opacity = 0.85 * op;
      // the hands race backwards, stop dead (trembling), then rush on when time runs again
      const sp = s.t < 0.35 ? -18 : s.t > fin ? 30 : 0;
      for (let i = 0; i < 3; i++) {
        s.spin[i] += sp * dt * (i + 1) * 0.4;
        s.hands[i].rotation.y = s.spin[i] + (sp === 0 ? Math.sin(t * 50 + i) * 0.01 : 0);
      }
      if (Math.random() < 0.6) { const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * s.r; G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + U.rand(0.3, 2.5), s.z + Math.sin(a) * rr, 0, 0.05, 0, 1.2, 0.3, 0.05, 1.2, 2.6, 2.4, 1, 0, 0); }
    },
    end(s) { dropAll(s); },
  };
  V.chDebt = (x, z) => {
    const y = hy(x, z) + 1.1;
    G.FX.burst(x, y, z, { count: 16, color: 0xbffff4, intensity: 3, speed: [3, 9], life: [0.2, 0.4], size: [0.4, 0.03] });
    G.FX.ring(x, y - 0.8, z, 0.3, 2, 0.3, 0x7fffe0, 2.6);
    if (near(x, z) > 0.4) G.Audio.play('crit');
  };

  // ---- gunslinger: 황혼의 결투 ----
  // The sun goes low (G.Render.dusk: amber, long shadow, film bars), a gold coin spins up off the thumb,
  // and red marks snap onto the chosen one by one, a diamond under each for every round it will take.
  // The coin rings on the ground and the gun fans them all in a sweep: a tracer, a muzzle flash and a
  // spent case for each, every mark flaring as its rounds land; the last round goes through everything
  // down its line in a white streak, and the smoke drifts off the barrel.
  let duelTx = null;
  function duelMaps() {
    if (duelTx) return duelTx;
    const mk = (draw) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); draw(x); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
    duelTx = {
      // the mark: a ring broken at the four quarters, ticks reaching in, a small diamond at the heart
      ret: mk((x) => {
        x.translate(128, 128);
        x.strokeStyle = '#fff'; x.lineCap = 'round';
        x.lineWidth = 9;
        for (let i = 0; i < 4; i++) { x.beginPath(); x.arc(0, 0, 92, i * Math.PI / 2 + 0.22, (i + 1) * Math.PI / 2 - 0.22); x.stroke(); }
        x.lineWidth = 7;
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; x.beginPath(); x.moveTo(Math.cos(a) * 120, Math.sin(a) * 120); x.lineTo(Math.cos(a) * 66, Math.sin(a) * 66); x.stroke(); }
        x.fillStyle = '#fff';
        x.beginPath(); x.moveTo(0, -14); x.lineTo(14, 0); x.lineTo(0, 14); x.lineTo(-14, 0); x.closePath(); x.fill();
      }),
      // the coin's glint: a soft four-pointed star
      glint: mk((x) => {
        const g = x.createRadialGradient(128, 128, 0, 128, 128, 60);
        g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.3, 'rgba(255,230,170,0.6)'); g.addColorStop(1, 'rgba(255,200,100,0)');
        x.fillStyle = g; x.fillRect(0, 0, 256, 256);
        x.fillStyle = '#fff';
        for (const [w, h] of [[118, 5], [5, 118]]) { const l = x.createLinearGradient(128 - w, 128 - h, 128 + w, 128 + h); l.addColorStop(0, 'rgba(255,255,255,0)'); l.addColorStop(0.5, 'rgba(255,255,255,1)'); l.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = l; x.fillRect(128 - w, 128 - h, w * 2, h * 2); }
      }),
    };
    return duelTx;
  }
  const RET_COL = 0xff4a32;
  SUM.gsDuel = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), M = duelMaps(), pl = geo('duPlane', () => new THREE.PlaneGeometry(1, 1));
      s.y = hy(s.x, s.z);
      s.k = mine(s.owner) ? 1 : 0.5 * near(s.x, s.z);
      s.n = s.shots.length || DU.air;
      s.fired = 0; s.locked = 0; s.landed = false;
      // the coin: off the thumb, up, and down a step and a half ahead
      const gold = mat('duGold', () => std(0xffcf55, { metalness: 0.95, roughness: 0.18, emissive: 0x7a5200, flatShading: false }));
      s.coin = addM(g, geo('duCoin', () => new THREE.CylinderGeometry(0.42, 0.42, 0.07, 28)), gold, s.x, s.y + 1.6, s.z, false);
      s.c0 = [s.x + Math.cos(s.a0) * 0.5, s.y + 1.7, s.z + Math.sin(s.a0) * 0.5];
      s.c1 = [s.x + Math.cos(s.a0) * 1.7, s.z + Math.sin(s.a0) * 1.7];
      s.c1y = hy(s.c1[0], s.c1[1]) + 0.05;
      s.glintM = ownMat(s, new THREE.MeshBasicMaterial({ map: M.glint, color: U.hdr(0xfff0c8, 2.6), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.glint = new THREE.Mesh(pl, s.glintM);
      s.glint.renderOrder = 9; s.glint.frustumCulled = false;
      g.add(s.glint);
      // one mark per one marked, with a diamond for every round it will take
      s.rets = new Map();
      s.shots.forEach((sh, i) => {
        const key = sh.k + ':' + sh.v;
        let r = s.rets.get(key);
        if (!r) {
          const m = ownMat(s, new THREE.MeshBasicMaterial({ map: M.ret, color: U.hdr(RET_COL, 2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
          const me = new THREE.Mesh(pl, m);
          me.renderOrder = 10; me.frustumCulled = false; me.visible = false;
          g.add(me);
          r = { sh, m, me, idx: [], pips: [], x: s.x + Math.cos(s.a0) * 8, z: s.z + Math.sin(s.a0) * 8, y: s.y + 1.2, out: -1 };
          s.rets.set(key, r);
        }
        const pm = ownMat(s, new THREE.MeshBasicMaterial({ color: U.hdr(0xffc65a, 2.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
        const pip = new THREE.Mesh(geo('duPip', () => new THREE.PlaneGeometry(0.15, 0.15).rotateZ(Math.PI / 4)), pm);
        pip.renderOrder = 11;
        r.me.add(pip);
        r.idx.push(i); r.pips.push(pip);
        sh.r = r;
      });
      for (const r of s.rets.values()) r.pips.forEach((p, j) => p.position.set((j - (r.pips.length - 1) / 2) * 0.2, -0.66, 0));
      scene().add(g);
      G.Audio.play('coinFlip');
      if (s.k > 0.3) G.Audio.play('duelWind');
    },
    // where a mark's one is now (it keeps the last place it was seen)
    seek(s, r) {
      const sh = r.sh, t = sh.k === 1 ? G.Bosses.targets[sh.v] : G.Enemies.byId(sh.v);
      if (t && t.alive) { r.x = t.x; r.z = t.z; r.y = (t.y != null ? t.y : hy(t.x, t.z)) + (t.h ? t.h * 0.55 : 1.1); }
    },
    update(s, dt, tt, o) {
      const t = s.t, cam = G.Render.camera, end = DU.fire + s.n * DU.shot;
      if (t < end + 0.35) G.Render.dusk((t < 0.12 ? t / 0.12 : 1) * 0.9 * s.k);
      // the coin
      if (!s.landed) {
        const u = Math.min(1, t / DU.fire), x = U.lerp(s.c0[0], s.c1[0], u), z = U.lerp(s.c0[2], s.c1[1], u);
        const y = U.lerp(s.c0[1], s.c1y, u) + 5.2 * 4 * u * (1 - u);
        s.coin.position.set(x, y, z);
        s.coin.rotation.x += dt * 24; s.coin.rotation.z = 0.3;
        s.glint.position.set(x, y, z);
        s.glint.quaternion.copy(cam.quaternion);
        s.glint.scale.setScalar(0.8 + 2.2 * Math.abs(Math.sin(s.coin.rotation.x)));
        if (Math.random() < 0.5) G.FX.trail(x, y, z, 0xffd27a, 0.3, 0.35, 2.6);
        if (u >= 1) {
          s.landed = true; s.landT = t;
          s.coin.rotation.set(0, 0, 0); s.coin.position.y = s.c1y + 0.04;
          G.FX.ring(x, s.c1y + 0.08, z, 0.2, 2.4, 0.35, 0xffd27a, 2.6);
          G.FX.burst(x, s.c1y + 0.2, z, { count: 18, color: 0xffe08a, intensity: 3, speed: [3, 8], life: [0.15, 0.35], size: [0.3, 0.02] });
          G.Audio.play('coinLand');
        }
      } else {
        // lying there, it catches the light once more and goes
        const k = t - s.landT;
        s.glint.position.set(s.coin.position.x, s.coin.position.y + 0.2, s.coin.position.z);
        s.glint.quaternion.copy(cam.quaternion);
        s.glint.scale.setScalar(Math.max(0.01, 1.4 * (1 - k / 0.5)));
        if (k > 0.7) s.coin.visible = false;
      }
      // the marks snap on in the order the rounds will go
      while (s.locked < s.shots.length && t >= DU.lock0 + s.locked * DU.lockStep) {
        const i = s.locked++, r = s.shots[i].r, j = r.idx.indexOf(i);
        if (j === 0) { r.at = t; r.me.visible = true; }
        r.pips[j].material.opacity = 1;
        if (s.k > 0.3) G.Audio.play('lockOn', { pitch: 1 + i * 0.045 });
      }
      for (const r of s.rets.values()) {
        if (!r.me.visible) continue;
        this.seek(s, r);
        const e = Math.min(1, (t - r.at) / 0.14), ue = U.easeOutCubic(e);
        let sc = U.lerp(3.4, 1, ue) * 1.5, op = e, ang = (1 - ue) * 1.4 + (e >= 1 ? Math.sin(t * 3) * 0.06 : 0);
        if (r.out >= 0) {
          const q = Math.min(1, (t - r.out) / 0.28);
          sc *= 1 + q * 0.9; op = 1 - q;
          r.m.color.copy(U.hdr(0xffffff, 3.2 * (1 - q) + 0.5));
          if (q >= 1) { r.me.visible = false; continue; }
        } else if (e >= 1) sc *= 1 + Math.sin(t * 9 + r.idx[0]) * 0.04;
        r.me.position.set(r.x, r.y, r.z);
        r.me.quaternion.copy(cam.quaternion);
        r.me.rotateZ(ang);
        r.me.scale.setScalar(sc);
        r.m.opacity = op;
      }
      // the rounds
      while (s.fired < s.n && t >= DU.fire + s.fired * DU.shot) this.shot(s, s.fired++, o);
      // smoke off the barrel when it is done
      if (s.fired >= s.n && t < end + 0.6 && o && Math.random() < 0.25) {
        const a = s.lastAng || s.a0;
        G.FX.smoke(o.x + Math.cos(a) * 0.9, hy(o.x, o.z) + 1.4, o.z + Math.sin(a) * 0.9, 1, 0x8a7c6a, 0.9, 0.8);
      }
    },
    shot(s, i, o) {
      const last = i === s.n - 1, sh = s.shots[i], x = o ? o.x : s.x, z = o ? o.z : s.z, gy = hy(x, z) + 1.35;
      let tx, ty, tz;
      if (sh) { this.seek(s, sh.r); tx = sh.r.x; ty = sh.r.y; tz = sh.r.z; }
      else { const a = airAng(s.a0, i, s.n); tx = x + Math.cos(a) * 14; tz = z + Math.sin(a) * 14; ty = hy(tx, tz) + 1.3; }
      const ang = Math.atan2(tz - z, tx - x), cx = Math.cos(ang), cz = Math.sin(ang), mx = x + cx * 0.8, mz = z + cz * 0.8;
      s.lastAng = ang;
      G.FX.lightning(mx, gy, mz, tx, ty, tz, 0xfff4dc, last ? 0.4 : 0.24, last ? 0.24 : 0.17, 0);
      G.FX.lightning(mx, gy, mz, tx, ty, tz, 0xffa83a, last ? 1 : 0.6, 0.12, 0);
      G.FX.burst(mx, gy, mz, { count: last ? 22 : 9, color: 0xffd27a, intensity: 3, speed: [5, 13], life: [0.05, 0.13], size: [0.42, 0.02], dir: { x: cx, y: 0, z: cz }, cone: 0.45 });
      G.FX.burst(tx, ty, tz, { count: last ? 26 : 12, color: 0xfff0d0, intensity: 3.2, speed: [3, 10], life: [0.1, 0.3], size: [0.4, 0.02] });
      // a spent case off to the side
      const sd = (i % 2 ? 1 : -1) * U.rand(1.5, 3);
      G.FX.P.emit(x - cz * 0.3, gy, z + cx * 0.3, -cz * sd, U.rand(3, 5), cx * sd, 0.75, 0.13, 0.11, 1, 0.78, 0.32, 1, 0.4, 16);
      G.Render.flash(mx, gy, mz, 0xffb860, last ? 60 : 14, last ? 0.18 : 0.06, 9);
      G.Audio.play('duelShot', { pitch: 1 + (i % 4) * 0.03 });
      if (s.k >= 1) G.Render.shake(last ? 0.5 : 0.12);
      if (sh && sh.r.idx[sh.r.idx.length - 1] === i) sh.r.out = s.t;
      if (!last) return;
      // the last one: a white streak down the whole line it goes through
      G.FX.beam(mx, gy - 0.1, mz, ang, DU.pierce, 0.7, 0xffffff, 0.3);
      G.FX.beam(mx, gy - 0.15, mz, ang, DU.pierce, 2.2, 0xffb04a, 0.42);
      G.FX.ring(x, hy(x, z) + 0.3, z, 0.6, 5, 0.4, 0xffc46a, 2.6);
      G.FX.smoke(mx, gy, mz, 8, 0x8a7a66, 1.5, 1.6);
      G.Render.screenFlash(0.22 * s.k);
      G.Audio.play('bigShot');
      if (s.k >= 1) G.Game.hitstop(0.07);
    },
    end(s) { dropAll(s); },
  };
  V.gsDuel = (x, z, a0, key, refs) => {
    const shots = [];
    if (Array.isArray(refs)) for (let i = 0; i + 1 < refs.length && shots.length < DU.marks; i += 2) shots.push({ k: refs[i] === 1 ? 1 : 0, v: +refs[i + 1] || 0 });
    const n = shots.length || DU.air;
    CL.addSummon('gsDuel', { id: 'duel-' + key, owner: String(key), x: +x || 0, z: +z || 0, a0: +a0 || 0, shots, dur: DU.fire + n * DU.shot + 0.9 });
    // the gun is full again once it is done (on the machine that plays this gunslinger)
    const h = ownerOf(key);
    if (h && h.drive === 'input') later(DU.fire + n * DU.shot, () => { if (h.alive) { h.ammo = 6; h.reloadT = 0; } });
  };
  // a round that dropped its man, on to the next
  V.gsBounce = (x0, z0, x1, z1) => {
    const y0 = hy(x0, z0) + 1.1, y1 = hy(x1, z1) + 1.1;
    G.FX.lightning(x0, y0, z0, x1, y1, z1, 0xffd27a, 0.14, 0.22, 0.15);
    G.FX.burst(x1, y1, z1, { count: 10, color: 0xffe0a0, intensity: 3, speed: [3, 8], life: [0.1, 0.25], size: [0.35, 0.02] });
    if (near(x1, z1) > 0.3) G.Audio.play('ricochet');
  };

  // ---- every ultimate's opening ----
  V.ultFx = (kind, x, z, key) => {
    const c = CL.list[String(kind)];
    if (!c) return;
    const col = c.energy || 0xffc35a, y = hy(x, z);
    G.FX.pillar(x, z, col, 80, 12);
    G.FX.ring(x, y + 0.3, z, 1, 10, 0.6, col, 2.6);
    G.Audio.play('ult');
    if (mine(key)) { G.UI.banner(c.ult.name, '', 'gold'); G.Render.screenFlash(0.2); G.Render.shake(0.35); }
    else { const h = ownerOf(key); if (h && h.name) G.UI.toast(h.name + ': ' + c.ult.name, 'gold', 1.6); }
  };

  // what the second book of characters (classes2.js) borrows from this one
  CL.kit = { def, scene, hy, vb, shows, mine, near, extra, eid, sid, stun, slow, lost, hpFrac, inCone, reach, freeSpot, markEnemy, later, mat, geo, std, glowM, addM, face, flap,
    grow, dropMesh, addMat, ownMat, dropAll, outward, ultSpot, uid, ownerOf, SUM, V, fx, swingFx, R1, R2, TAU, NOOPT, UPD, cards, cv, addStat, densest };

  CL.clear = function () {
    CL.zones.length = 0; CL.decoys.length = 0; CL.traps.length = 0; CL.mines.length = 0; CL.dmarks.length = 0;
    for (const s of CL.summons) SUM[s.kind].end(Object.assign(s, { endFx: 0 }));
    CL.summons.length = 0;
    for (const f of fx) if (f.tele) f.tele.kill();
    fx.length = 0; fxq.length = 0;
    CL.marks.clear();
    if (CL.stopT > 0) { CL.stopT = 0; G.Render.satTarget = 1; }
    CL.stopBy = null; CL.stopAt = null;
    for (const f of CL.clears) f();
  };
})();
