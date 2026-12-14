// ============================================================
// SHARDFALL - classes2: five more heroes, built with what classes.js lends (G.Classes.kit)
//   necromancer  souls, skeleton warriors, bone armour, the grasp, the gate of the dead
//   gravitist    pulling shots, the gravity orb, repulse, the black hole, the event horizon
//   druid        two forms (thorns and a healing grove as a person, claws and quakes as a bear),
//                the world tree
//   blademaster  momentum, the draw-cut, the parry, the wind blade, the triple flash
//   bard         three songs for the whole party, discord, the echo bell, the symphony
// Same rules as the first ten: the caster's machine runs a skill at once, the host deals the
// damage, and what stays on the field is made by visual events on every machine.
// ============================================================
(() => {
  const G = window.G, U = G.U, C = G.Combat, HS = G.Heroes, CL = G.Classes, K = CL.kit;
  const { def, scene, hy, vb, shows, mine, near, extra, sid, stun, slow, inCone, reach, freeSpot, later, mat, geo, std, glowM, addM, face, flap, grow, dropMesh,
    addMat, ownMat, dropAll, outward, ultSpot, uid, ownerOf, SUM, V, R1, R2, TAU, UPD, cards, cv, addStat } = K;
  CL.order.push('necro', 'gravity', 'druid', 'blademaster', 'bard');

  // a model's own materials: lit ones join the hero's (they flash when hit, fade in stealth, and
  // are thrown away with it); glowing ones are only thrown away with it
  const skin = (h, color, o = {}) => { const m = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.6, metalness: 0.1 }, o)); U.addRim(m, 0xfff0d0, 0.45, 2.4); h.mats.push(m); return m; };
  const shine = (h, color, k = 3) => { const m = new THREE.MeshBasicMaterial({ color: U.hdr(color, k) }); h.geos.push(m); return m; };
  const strongest = (x, z, r) => {
    let best = null, bk = -1;
    C.forEachTarget(x, z, r, (q) => { const v = (q.isBoss ? 1e7 : 0) + (q.elite ? 1e5 : 0) + (q.hp || 0); if (v > bk) { bk = v; best = q; } });
    return best;
  };
  const pullIn = (q, x, z, f) => { if (q.isBoss || !q.knock) return; const dx = x - q.x, dz = z - q.z; if (dx * dx + dz * dz > 0.36) q.knock(dx, dz, f); };

  // ======================================================================
  // 11. necromancer: the dead fight for it
  // ======================================================================
  const NK_SOUL_R = 12;
  // the army: how many each raise brings up (one more with 5 souls), how many of each kind one
  // necromancer keeps, and how they fight. Raised skeletons strike as fast as their master shoots
  // (attack-speed cards) and set off its on-hit cards; the soul bolt itself is the weaker part.
  // (the necromancer's own cards '전사 소집' and '궁수 소집' raise one more of their kind per level
  // and let two more stay; '세 갈래' only adds a soul bolt, as it does for everyone)
  // (every skeleton's blow is 25% lighter than it was: warriors 11.5, arrows 12.5, the knight 30 /
  // 50 / 40, the mage 20 / 45; the gate's dead follow the warriors)
  const NK = (CL.NK = { dmg: 10, rate: 3.3, warriors: 3, warriorMax: 10, swing: 0.75, swingDmg: 8.6, archers: 2, archerMax: 4, shot: 1.1, arrow: 9.4, archerDur: 12,
    // bone armour: the shield and the burst, each a base plus so much per soul burnt
    armor: { shield: 25, shieldPer: 6, burst: 20, burstPer: 4 },
    // the gate of the dead: its warriors' blows (× a warrior's) and the closing burst (+ so much per
    // soul; the souls stay). n warriors come out `per` at a time, from `first` s every `every` s, and
    // stay until it shuts (`end` s). The hands of the dead hold whatever is within grabR as it opens;
    // up to `raise` enemies falling within raiseR of it get up again on our side.
    gate: { k: 0.85, burst: 120, perSoul: 0.15, n: 12, per: 3, first: 0.35, every: 0.45, end: 6.2, grabR: 6, grab: 30, root: 1.5, raiseR: 9, raise: 6 } });
  // With the souls full (10), the raise brings a champion as well, for 5 souls; one of each at a time.
  // The skeleton knight (S1) draws the monsters within `taunt` m (not bosses) and holds them with
  // hp = `hp` × its master's max health. It takes blows the way a hero does (stage and difficulty
  // included) behind `armor` plus its master's own armour (the armour cards count). It cleaves
  // everything within `reach` m in front, charges with its shield (a line that stuns) and slams the
  // ground (stuns around it, heals itself).
  const NK_KNIGHT = (CL.NK_KNIGHT = { need: 10, cost: 5, dur: 14, hp: 3, armor: 70, taunt: 7, swing: 1.1, dmg: 22.5, reach: 2.6, arc: 1.0, size: 1.6,
    dashCd: 6, dashLen: 5, dashDmg: 30, slamCd: 8, slamR: 3.5, slamDmg: 37.5, slamHeal: 0.15 });
  // The skeleton mage (S3) floats where it rose: homing soul bolts, a corpse blast on the thickest
  // crowd (after a short warning) and a call that raises two warriors beside an enemy.
  const NK_MAGE = (CL.NK_MAGE = { need: 10, cost: 5, dur: 14, size: 1.15, range: 18, shot: 1.2, bolt: 15,
    blastCd: 5, blastR: 3.5, blastDmg: 34, blastDelay: 0.5, callCd: 7, call: 2, callDur: 6 });
  // what the summon cards and the skill cards do to every hit (knights and warriors follow the S1
  // card, archers and mages the S3 card)
  const sumK = (st) => st.dmgMult * (1 + st.sumDmg);
  // the cards that build the army come up less often for it: the summon cards and the two skill cards
  // that make the raised harder and last longer (its own two, '전사 소집' and '궁수 소집', are '고유'
  // cards and already rarer than these: upgrades.js CLASS_W)
  const NK_CARD_W = (CL.NK_CARD_W = {});
  for (const id of ['sumpower', 'sumhaste', 'sumtime', 'sumhorde', 'sumboom', 'lance', 'meteor']) NK_CARD_W[id] = 0.4;
  const knightHit = (st, base) => base * st.lanceMult * sumK(st);
  const mageHit = (st, base) => base * st.meteorMult * sumK(st);
  // one skeleton's blow (or arrow, or bolt)
  const skelHit = (s, st) => (s.mage ? mageHit(st, NK_MAGE.bolt) : s.knight ? knightHit(st, NK_KNIGHT.dmg)
    : (s.archer ? NK.arrow * st.meteorMult : NK.swingDmg * (s.ult ? NK.gate.k : st.lanceMult)) * sumK(st));
  const skelKind = (q) => (q.knight ? 'k' : q.mage ? 'm' : q.archer ? 'a' : 'w');
  // raise skeletons of a kind (0 warrior, 2 archer) around a spot: the host decides, everyone sees them
  function raiseSkels(h, base, x, z, n, dur, type) {
    for (let k = 0; k < n; k++) {
      const b = (k / n) * TAU + 0.5, p = freeSpot(x + Math.cos(b) * 1.2, z + Math.sin(b) * 1.2, 0.45);
      G.Net.vis('nkSkel', base + '-' + k, R1(p.x), R1(p.z), R1(dur), type, h.key);
    }
  }
  def({
    id: 'necro', tier: 2, name: '강령술사', role: '해골 군단을 부리는 죽음의 마법사', emblem: 'skull', css: '#b8e06a', energy: 0x9fff6a, ultDur: 6.5,
    resource: { max: 10, name: '영혼' }, summoner: true, cardW: NK_CARD_W,
    trait: { name: '영혼 수확', desc: '12m 안에서 적이 쓰러질 때마다 영혼을 하나 거둡니다(최대 10). 뼈 갑옷과 망자의 문이 모은 영혼을 모두 써서 강해지고, 영혼이 가득하면 해골 일으키기는 해골 기사를, 해골 궁수는 해골 마법사를 함께 부릅니다(영혼 5개). 일으킨 해골은 내 공격 속도와 적중 효과(불씨·서리·번개 등) 카드를 그대로 받습니다.' },
    basic: { name: '영혼탄', icon: 'wisp', desc: '천천히 적을 따라가며 하나를 꿰뚫는 녹색 영혼', spread: 0.1, sfx: 'soul' },
    stats(s) { s.maxHp = 95; s.dmg = NK.dmg; s.fireRate = NK.rate; s.projSpeed = 24; s.projLife = 0.95; s.projSize = 1.05; s.homing += 0.6; s.pierce += 1; },
    // the cards that feed the army say so
    cardAlt: {
      rapid: { desc: '공격 속도 <b>+12%</b> (해골도 그만큼 빨리 벰)' },
      sumpower: { name: '뼈 단련', desc: '해골 피해 <b>+15%</b>' },
      sumhaste: { name: '죽음의 북소리', desc: '해골 공격 속도 <b>+15%</b>' },
      sumtime: { name: '긴 계약', desc: '해골 유지 시간 <b>+25%</b>' },
      sumhorde: { name: '증원', desc: '한 번에 일으키는 해골 <b>+1</b>(전사·궁수 모두), 최대 수 <b>+2</b>' },
      sumboom: { name: '마지막 선물', desc: '해골이 무너질 때 터져 3m 안의 적에게 피해(그 해골 한 방의 3배)' },
    },
    skills: [
      { name: '해골 일으키기', icon: 'raise', kind: 'place', cd: 9, range: 14, ring: () => 2.2,
        desc: '정한 자리의 땅을 갈라 해골 전사 셋을 일으킴(영혼이 5개 이상이면 넷, \'전사 소집\' 카드 하나당 하나 더). 10초 동안 가장 가까운 적에게 달려가 칼을 휘두름. 해골 전사는 최대 10. 영혼이 가득(10개)하면 영혼 5개를 써서 해골 기사도 함께 일으킴: 14초 동안 7m 안의 적을 끌어당겨 맞서며(체력: 내 최대 체력의 3배, 방어력: 70 + 내 방어력) 대검으로 앞쪽을 넓게 베고, 방패 돌진(6초마다 떨어진 적에게 돌진해 길목의 적 1초 기절)과 대지 강타(8초마다 둘레의 적 기절, 자기 체력 회복)를 씀',
        up: '해골 피해 <b>+45%</b>, 유지 <b>+2초</b>',
        use(h, a) {
          if (!h.auth) return; // the host raises them (it counts the souls) and tells everyone
          const s = h.stats, n = NK.warriors + ((h.res || 0) >= 5 ? 1 : 0) + s.nkRaise + s.sumCount, dur = (10 + (s.lanceWidth - 1) * 10) * (1 + s.sumDur);
          raiseSkels(h, sid(h, 1, a.q), a.x, a.z, n, dur, 0);
          // full of souls: five of them make a knight, in the middle of the raised ('죽음의 군주': seven
          // are enough and four go in, and it stays longer)
          const lord = cv(h, 'nkLord');
          if ((h.res || 0) >= (lord ? 7 : NK_KNIGHT.need)) {
            h.res -= lord ? 4 : NK_KNIGHT.cost;
            const p = freeSpot(a.x, a.z, 0.6);
            G.Net.vis('nkSkel', sid(h, 1, a.q) + '-k', R1(p.x), R1(p.z), R1(NK_KNIGHT.dur * (1 + s.sumDur) * (lord ? 1.3 : 1)), 3, h.key);
          }
        } },
      { name: '뼈 갑옷', icon: 'ribs', kind: 'self', cd: 12,
        desc: '모은 영혼을 모두 태워 6초 동안 뼈 갑옷: 피해 25 + 영혼 하나당 6을 막음. 입는 순간 뼛조각이 터져 4.5m 안의 적에게 피해 20 + 영혼 하나당 4',
        up: '뼈 갑옷 대기시간 <b>-15%</b>, 지속 <b>+0.5초</b>',
        use(h) {
          if (shows(h)) vb(h, 'nkArmor', R1(h.x), R1(h.z), h.key);
          if (!h.auth) return;
          const n = h.res || 0, s = h.stats, A = NK.armor;
          h.res = 0;
          h.shieldHp = Math.max(h.shieldHp || 0, A.shield + A.shieldPer * n); h.shieldT = 6 + extra(s);
          C.forEachTarget(h.x, h.z, 4.5, (t) => { const [kx, kz] = outward(t, h.x, h.z); C.damage(t, (A.burst + A.burstPer * n) * s.dmgMult, { kx, kz, knock: 6, source: 'skill', by: h }); });
        } },
      { name: '해골 궁수', icon: 'skelbow', kind: 'place', cd: 12, range: 14, ring: () => 1.8,
        desc: '정한 자리에 해골 궁수 둘을 일으킴(영혼이 5개 이상이면 셋, \'궁수 소집\' 카드 하나당 하나 더). 12초 동안 그 자리에 서서 16m 안의 적에게 화살을 쏨. 해골 궁수는 최대 4. 영혼이 가득(10개)하면 영혼 5개를 써서 해골 마법사도 함께 일으킴: 14초 동안 떠서 쫓아가는 영혼 화살을 쏘고, 시체 폭발(5초마다 적이 가장 많이 모인 곳을 터뜨림)과 망자 소환(7초마다 적 곁에 해골 전사 둘)을 씀',
        up: '해골 궁수·마법사 피해 <b>+40%</b>, 유지 <b>+15%</b>',
        use(h, a) {
          if (!h.auth) return;
          const s = h.stats, n = NK.archers + ((h.res || 0) >= 5 ? 1 : 0) + s.nkArcher + s.sumCount, dur = NK.archerDur * s.meteorRadius * (1 + s.sumDur);
          raiseSkels(h, sid(h, 3, a.q), a.x, a.z, n, dur, 2);
          // full of souls: five of them make a mage, among the archers (the same lord's bargain)
          const lord = cv(h, 'nkLord');
          if ((h.res || 0) >= (lord ? 7 : NK_MAGE.need)) {
            h.res -= lord ? 4 : NK_MAGE.cost;
            const p = freeSpot(a.x, a.z, 0.6);
            G.Net.vis('nkSkel', sid(h, 3, a.q) + '-m', R1(p.x), R1(p.z), R1(NK_MAGE.dur * (1 + s.sumDur) * (lord ? 1.3 : 1)), 4, h.key);
          }
        } },
    ],
    ult: { name: '망자의 문', icon: 'gate', desc: '조준한 곳에 거대한 뼈의 문을 세움: 열리는 순간 6m 안의 적을 망자의 손이 1.5초 붙잡고, 해골 전사 12구가 셋씩 쏟아져 나와 문이 닫힐 때까지 싸움. 문 곁 9m에서 쓰러진 적은 해골 전사로 일어나 함께 싸움(최대 6구). 6초 뒤 문이 닫히며 7m를 휩쓰는 영혼 폭발(모은 영혼 하나당 +15%, 영혼은 그대로 남음)' },
    // a soul for every death close by (the host counts them; the gauge reaches the player with its hero)
    // ('영혼 착취' reaches further and sometimes reaps two). Near an open gate the dead get up again.
    onNearKill(h, e) {
      const g = h.nkGate, Q = NK.gate;
      if (g && G.Game.time < g.until && g.n < Q.raise && !e.isBoss && U.dist2(g.x, g.z, e.x, e.z) < Q.raiseR * Q.raiseR) {
        g.n++;
        G.Net.vis('nkSkel', g.id + '-r' + g.n, R1(e.x), R1(e.z), R1(Math.max(0.5, g.until - G.Game.time + 0.2)), 1, h.key);
      }
      const L = cv(h, 'nkReap'), R = NK_SOUL_R + 4 * L;
      if ((h.res || 0) >= 10 || U.dist2(h.x, h.z, e.x, e.z) > R * R) return;
      CL.gain(h, L && Math.random() < 0.25 * L ? 2 : 1);
      G.Net.vis('nkSoul', R1(e.x), R1(e.z), h.key);
    },
    ultStart(h) {
      const p = ultSpot(h, 16, 4), id = uid(h), s = h.stats, fa = Math.atan2(h.z - p.z, h.x - p.x), Q = NK.gate;
      G.Net.vis('ultFx', 'necro', R1(h.x), R1(h.z), h.key);
      G.Net.vis('nkGate', id, R1(p.x), R1(p.z), R2(fa), 6.5, h.key);
      // the hands of the dead come up first and hold whatever stands near
      G.Net.vis('nkGrasp', R1(p.x), R1(p.z), Q.grabR);
      C.forEachTarget(p.x, p.z, Q.grabR, (t) => {
        C.damage(t, Q.grab * s.dmgMult, { source: 'ult', by: h });
        if (t.isBoss) slow(t, 0.5, Q.root); else if (t.rootFor) t.rootFor(Q.root);
      });
      // then the dead pour out, a few at a time, and stay until it shuts
      for (let k = 0; k < Q.n; k++) {
        const at = Q.first + Math.floor(k / Q.per) * Q.every;
        G.Enemies.later(at, () => {
          const b = fa + U.rand(-0.9, 0.9), q = freeSpot(p.x + Math.cos(b) * 1.8, p.z + Math.sin(b) * 1.8, 0.45);
          G.Net.vis('nkSkel', id + '-' + k, R1(q.x), R1(q.z), R1(Q.end - at + 0.2), 1, h.key);
        });
      }
      // (whatever falls near it while it stands rises too: onNearKill)
      h.nkGate = { x: p.x, z: p.z, until: G.Game.time + Q.end, n: 0, id };
      G.Enemies.later(Q.end, () => {
        if (h.nkGate && h.nkGate.id === id) h.nkGate = null;
        // the souls lend their strength to the closing blast and stay where they are
        const n = h.res || 0;
        G.Net.vis('nkBurst', R1(p.x), R1(p.z), n);
        C.forEachTarget(p.x, p.z, 7, (t) => { const [kx, kz] = outward(t, p.x, p.z); C.damage(t, Q.burst * (1 + Q.perSoul * n) * s.dmgMult, { kx, kz, knock: 14, source: 'ult', by: h }); });
      });
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const bone = skin(h, 0xe8e2cc, { roughness: 0.85 });
      const hood = add(new THREE.ConeGeometry(0.37, 0.72, 10), M.dark, 0, 2.0, 0.06);
      hood.rotation.x = 0.22;
      add(new THREE.SphereGeometry(0.2, 10, 8).scale(1, 1.1, 0.9), bone, 0, 1.8, -0.12);
      for (const sx of [-1, 1]) add(new THREE.SphereGeometry(0.045, 6, 4), M.glow, sx * 0.08, 1.84, -0.29);
      // the staff: a long dark shaft, a little skull and a green flame on top
      add(new THREE.CylinderGeometry(0.035, 0.04, 2.1, 6), M.dark, 0.55, 1.05, -0.05);
      add(new THREE.SphereGeometry(0.13, 8, 6), bone, 0.55, 2.15, -0.05);
      add(new THREE.ConeGeometry(0.09, 0.32, 6), M.glow, 0.55, 2.4, -0.05);
      // bone pauldrons (they swell while the bone armour holds)
      h.parts.plates = [-1, 1].map((sx) => { const p = add(new THREE.ConeGeometry(0.15, 0.42, 5), bone, sx * 0.42, 1.68, 0); p.rotation.z = sx * -0.6; return p; });
      // the souls it carries, circling at the waist
      const sg = new THREE.SphereGeometry(0.085, 6, 4);
      h.geos.push(sg);
      h.parts.souls = [];
      for (let i = 0; i < 10; i++) { const m = new THREE.Mesh(sg, M.glow); m.visible = false; h.group.add(m); h.parts.souls.push(m); }
    },
    anim(h, dt, t) {
      const n = Math.round(h.res || 0), S = h.parts.souls;
      if (S) for (let i = 0; i < S.length; i++) {
        const m = S[i];
        m.visible = i < n && h.alive;
        if (!m.visible) continue;
        const a = t * 1.8 + (i / Math.max(1, n)) * TAU;
        m.position.set(Math.cos(a) * 0.78, 1.05 + Math.sin(t * 3 + i) * 0.12, Math.sin(a) * 0.78);
      }
      const on = (h.shieldHp || 0) > 0;
      if (h.parts.plates) for (const p of h.parts.plates) p.scale.setScalar(U.damp(p.scale.x, on ? 1.9 : 1, 10, dt));
    },
    look(h) { if (Math.random() < 0.5) G.FX.trail(h.x + U.rand(-0.8, 0.8), h.y + U.rand(0.3, 2.2), h.z + U.rand(-0.8, 0.8), 0x9fff6a, 0.45, 0.5, 2.2); },
  });
  // (its two commons, '전사 소집' and '궁수 소집', live in upgrades.js)
  cards('necro', [
    UPD('nkReap', '영혼 착취', 'wisp', 'epic', 2, (l) => `영혼을 거두는 거리 <b>${12 + 4 * l}m</b>, 적이 쓰러질 때 <b>${25 * l}%</b> 확률로 영혼을 둘 거둠`, addStat('nkReap', 1)),
    UPD('nkLord', '죽음의 군주', 'gate', 'legendary', 1, () => '영혼 <b>7개</b>로 해골 기사·마법사를 부르고(4개 소모), 그들이 <b>30%</b> 더 오래 머묾', addStat('nkLord', 1)),
  ]);

  // ---- skeleton warriors: every machine walks them the same way, toward where the host points them ----
  const moveQ = [];
  let moveFrame = -1;
  // the knight's own moves (host): a slam when it is crowded (or hurt), a charge at whatever stands off
  function knightSkills(s, st, o, dt) {
    const K = NK_KNIGHT;
    s.kSlam = (s.kSlam == null ? 4 : s.kSlam) - dt;
    s.kDash = (s.kDash == null ? 2 : s.kDash) - dt;
    if (s.kSlam <= 0) {
      let n = 0;
      C.forEachTarget(s.x, s.z, K.slamR, () => { n++; });
      if (n >= 2 || (n >= 1 && s.decoy && s.decoy.hp < s.decoy.hpMax * 0.6)) {
        s.kSlam = K.slamCd;
        G.Net.vis('nkAct', s.id, 1, R1(s.x), R1(s.z));
        C.forEachTarget(s.x, s.z, K.slamR, (q) => { const [kx, kz] = outward(q, s.x, s.z); C.damage(q, knightHit(st, K.slamDmg), { kx, kz, knock: 9, source: 'minion', procs: true, by: o }); stun(q, 0.8); });
        if (s.decoy) s.decoy.hp = Math.min(s.decoy.hpMax, s.decoy.hp + s.decoy.hpMax * K.slamHeal);
      } else s.kSlam = 0.4;
    }
    if (s.kDash <= 0 && !s.dash) {
      // only at one it can reach: 3 m off at least, and no farther than the charge carries it
      const q = C.nearest(s.x, s.z, K.dashLen + 1.3);
      if (q && U.dist2(q.x, q.z, s.x, s.z) > 9) {
        s.kDash = K.dashCd;
        const a = Math.atan2(q.z - s.z, q.x - s.x), d = Math.min(K.dashLen, Math.hypot(q.x - s.x, q.z - s.z) - 0.8);
        const [ex, ez] = reach(s.x, s.z, a, d, 0.6);
        C.line(s.x, s.z, a, d + 1.5, 1.8, (t2) => { C.damage(t2, knightHit(st, K.dashDmg), { kx: Math.cos(a), kz: Math.sin(a), knock: 7, source: 'minion', procs: true, by: o }); stun(t2, 1); });
        G.Net.vis('nkAct', s.id, 2, R1(ex), R1(ez));
      } else s.kDash = 0.4;
    }
  }
  // the mage's spells (host): a corpse blast on the thickest crowd, and a call for two warriors
  function mageSkills(s, st, o, dt) {
    const M = NK_MAGE;
    s.mBlast = (s.mBlast == null ? 1.5 : s.mBlast) - dt;
    s.mCall = (s.mCall == null ? 3 : s.mCall) - dt;
    if (s.mBlast <= 0) {
      let best = null, bn = 0;
      C.forEachTarget(s.x, s.z, M.range - 2, (q) => { let n = 0; C.forEachTarget(q.x, q.z, M.blastR, () => { n++; }); if (n > bn) { bn = n; best = q; } });
      if (best) {
        s.mBlast = M.blastCd;
        const bx = best.x, bz = best.z;
        G.Net.vis('nkAct', s.id, 3, R1(bx), R1(bz));
        G.Enemies.later(M.blastDelay, () => C.forEachTarget(bx, bz, M.blastR, (q) => { const [kx, kz] = outward(q, bx, bz); C.damage(q, mageHit(st, M.blastDmg), { kx, kz, knock: 6, source: 'minion', procs: true, by: o }); }));
      } else s.mBlast = 0.4;
    }
    if (s.mCall <= 0) {
      const q = C.nearest(s.x, s.z, M.range);
      if (q) {
        s.mCall = M.callCd;
        G.Net.vis('nkAct', s.id, 4, R1(s.x), R1(s.z));
        raiseSkels(o, s.id + '-c' + (s.callN = (s.callN || 0) + 1), q.x, q.z, M.call, M.callDur * (1 + st.sumDur), 5);
      } else s.mCall = 0.4;
    }
  }
  // a knight's or a mage's move, for every machine: 1 slam, 2 charge (to x, z), 3 corpse blast at (x, z), 4 call
  V.nkAct = (id, act, x, z) => {
    id = String(id); act = act | 0; x = +x || 0; z = +z || 0;
    const s = CL.summons.find((q) => q.id === id && q.kind === 'skel' && !q.dead);
    if (act === 1 && s) {
      const y = hy(s.x, s.z);
      G.FX.ring(s.x, y + 0.2, s.z, 0.5, NK_KNIGHT.slamR, 0.4, 0xd8ffb0, 2.8);
      G.FX.burst(s.x, y + 0.4, s.z, { count: 30, color: 0xe8d8c0, intensity: 2.2, spread: 'ring', speed: [5, 11], life: [0.2, 0.45], size: [0.45, 0.03] });
      G.FX.smoke(s.x, y + 0.3, s.z, 6, 0x6a5a4a, 2, 3);
      s.atk = 0.3;
      if (near(s.x, s.z) > 0.3) G.Audio.play('slam');
      if (near(s.x, s.z) > 0.7) G.Render.shake(0.15);
    } else if (act === 2 && s) {
      s.dash = { x0: s.x, z0: s.z, x1: x, z1: z, t: 0 };
      s.ang = Math.atan2(z - s.z, x - s.x);
      if (near(s.x, s.z) > 0.3) G.Audio.play('dash');
    } else if (act === 3) {
      const y = hy(x, z);
      G.FX.telegraph({ shape: 'circle', x, z, r: NK_MAGE.blastR, dur: NK_MAGE.blastDelay, color: 0x9fff6a, k: 1.4 });
      if (s) { s.atk = 0.3; G.FX.lightning(s.x, hy(s.x, s.z) + 2.3, s.z, x, y + 0.4, z, 0x9fff6a, 0.25, 0.25, 0.25); }
      later(NK_MAGE.blastDelay, () => {
        G.FX.explosion(x, y, z, NK_MAGE.blastR, 0x7adf4a, 0.15 * near(x, z));
        G.FX.gibs(x, y + 0.5, z, 0xe8e2cc, 10, 0.18, 8);
        if (near(x, z) > 0.3) G.Audio.play('explode');
      });
    } else if (act === 4 && s) {
      s.atk = 0.3;
      G.FX.burst(s.x, hy(s.x, s.z) + 2.2, s.z, { count: 20, color: 0x9fff6a, intensity: 2.6, spread: 'up', speed: [2, 6], life: [0.3, 0.6], size: [0.4, 0.03] });
      if (near(s.x, s.z) > 0.3) G.Audio.play('boneRaise');
    }
  };
  SUM.skel = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), body = (s.body = new THREE.Group());
      g.add(body);
      const bone = mat('skBone', () => std(0xe8e2cc, { metalness: 0.05, roughness: 0.8 }));
      const rust = mat('skRust', () => std(0x8a7a62, { metalness: 0.6, roughness: 0.5 }));
      const eye = mat('skEye', () => glowM(0x9fff6a, 3));
      addM(body, geo('skSkull', () => new THREE.SphereGeometry(0.24, 10, 8).scale(1, 1.05, 1.1)), bone, 0, 1.62, 0);
      addM(body, geo('skJaw', () => new THREE.BoxGeometry(0.2, 0.08, 0.16)), bone, 0, 1.42, 0.06);
      for (const sx of [-1, 1]) addM(body, geo('skEyeG', () => new THREE.SphereGeometry(0.05, 6, 4)), eye, sx * 0.09, 1.64, 0.21, false);
      addM(body, geo('skSpine', () => new THREE.CylinderGeometry(0.05, 0.05, 0.62, 5)), bone, 0, 1.08, 0);
      for (let i = 0; i < 3; i++) addM(body, geo('skRib', () => new THREE.TorusGeometry(0.2 - 0.02, 0.035, 4, 10, Math.PI * 1.4).rotateX(Math.PI / 2)), bone, 0, 1.3 - i * 0.13, 0).rotation.y = -0.9;
      addM(body, geo('skPelvis', () => new THREE.BoxGeometry(0.34, 0.1, 0.16)), bone, 0, 0.78, 0);
      s.legs = [-1, 1].map((sx) => {
        const l = new THREE.Group();
        l.position.set(sx * 0.12, 0.78, 0);
        body.add(l);
        addM(l, geo('skLeg', () => new THREE.CylinderGeometry(0.045, 0.04, 0.78, 5).translate(0, -0.39, 0)), bone);
        return l;
      });
      s.arm = new THREE.Group();
      s.arm.position.set(0.28, 1.36, 0);
      body.add(s.arm);
      addM(s.arm, geo('skArm', () => new THREE.CylinderGeometry(0.04, 0.035, 0.58, 5).translate(0, -0.29, 0)), bone);
      const wood = mat('skWood', () => std(0x6a4a30, { metalness: 0, roughness: 0.8 }));
      const iron = mat('skIron', () => std(0x4a4f5a, { metalness: 0.7, roughness: 0.4 }));
      if (s.archer) {
        // a bent bow in hand and a quiver on the back
        addM(s.arm, geo('skBow', () => new THREE.TorusGeometry(0.42, 0.025, 4, 14, Math.PI * 0.9).rotateZ(Math.PI / 2 - Math.PI * 0.45).translate(0, -0.62, 0)), wood);
        addM(body, geo('skQuiver', () => new THREE.CylinderGeometry(0.08, 0.07, 0.5, 6)), wood, 0.08, 1.25, -0.2).rotation.z = 0.35;
      } else if (s.knight) {
        // a great blade, a helm with a crest and iron on the shoulders (the shield goes on the other arm)
        addM(s.arm, geo('skGreat', () => new THREE.BoxGeometry(0.11, 1.25, 0.04).translate(0, -1.2, 0)), iron);
        addM(s.arm, geo('skGuard', () => new THREE.BoxGeometry(0.34, 0.06, 0.08).translate(0, -0.58, 0)), rust);
        addM(body, geo('skHelm', () => new THREE.CylinderGeometry(0.2, 0.27, 0.3, 8)), iron, 0, 1.76, 0);
        addM(body, geo('skCrest', () => new THREE.BoxGeometry(0.04, 0.16, 0.32)), rust, 0, 1.95, 0);
        for (const sx of [-1, 1]) addM(body, geo('skPaul', () => new THREE.SphereGeometry(0.15, 8, 6, 0, TAU, 0, Math.PI / 2)), iron, sx * 0.27, 1.42, 0);
      } else if (s.mage) {
        // a hood, a robe to the ground and a staff with a green flame on top
        const robe = mat('skRobe', () => std(0x2a3a22, { metalness: 0, roughness: 0.9 }));
        addM(body, geo('skHood', () => new THREE.ConeGeometry(0.3, 0.5, 8)), robe, 0, 1.8, -0.03);
        addM(body, geo('skRobeG', () => new THREE.CylinderGeometry(0.18, 0.42, 1.0, 10, 1, true)), robe, 0, 0.62, 0);
        addM(s.arm, geo('skStaff', () => new THREE.CylinderGeometry(0.03, 0.035, 1.6, 5).translate(0, -0.45, 0)), wood);
        s.orb = addM(s.arm, geo('skOrb', () => new THREE.SphereGeometry(0.13, 10, 8)), mat('skOrbG', () => glowM(0x9fff6a, 3.2)), 0, 0.38, 0, false);
      } else {
        addM(s.arm, geo('skSword', () => new THREE.BoxGeometry(0.07, 0.85, 0.035).translate(0, -1.0, 0)), rust);
        addM(s.arm, geo('skHilt', () => new THREE.BoxGeometry(0.22, 0.05, 0.06).translate(0, -0.6, 0)), rust);
      }
      const arm2 = addM(body, geo('skArm', () => null), bone, -0.28, 1.36, 0);
      arm2.rotation.z = -0.15;
      if (s.knight) addM(arm2, geo('skShield', () => new THREE.CylinderGeometry(0.34, 0.34, 0.06, 10).rotateZ(Math.PI / 2)), iron, -0.06, -0.42, 0.04);
      s.size = s.knight ? NK_KNIGHT.size : s.mage ? NK_MAGE.size : 1.05;
      s.y = hy(s.x, s.z);
      s.tx = s.x; s.tz = s.z; s.ang = Math.random() * TAU; s.atk = 0; s.atkCd = 0.6; s.rt = 0.1; s.near = null; s.nearT = 0; s.walk = 0;
      g.position.set(s.x, s.y - 1.8, s.z);
      g.scale.setScalar(s.size);
      scene().add(g);
      // up through the ground in a spray of dirt and green light
      G.FX.burst(s.x, s.y + 0.3, s.z, { count: 14, color: 0x9fff6a, intensity: 2.2, spread: 'up', speed: [2, 6], life: [0.3, 0.6], size: [0.35, 0.03] });
      G.FX.gibs(s.x, s.y + 0.3, s.z, 0x5a4a3a, 6, 0.2, 5);
      G.FX.ring(s.x, s.y + 0.15, s.z, 0.3, 1.6, 0.35, 0x9fff6a, 2.2);
      if (near(s.x, s.z) > 0.3) G.Audio.play('boneRaise');
      // one necromancer keeps so many of each kind raised by its own hand (the gate's dead and the
      // ones a mage calls don't count): a new one crumbles the oldest. One knight, one mage
      const o = ownerOf(s.owner);
      if (!s.ult && !s.minor) {
        const kind = skelKind(s), more = o ? 2 * (o.stats.sumCount || 0) : 0;
        const max = kind === 'k' || kind === 'm' ? 1 : (kind === 'a' ? NK.archerMax + 2 * (o ? o.stats.nkArcher || 0 : 0) : NK.warriorMax + 2 * (o ? o.stats.nkRaise || 0 : 0)) + more;
        const own = CL.summons.filter((q) => q.kind === 'skel' && q.owner === s.owner && !q.ult && !q.minor && !q.dead && skelKind(q) === kind);
        if (own.length >= max) own[0].dead = true;
      }
      if (s.knight || s.mage) {
        G.FX.pillar(s.x, s.z, 0x9fff6a, 60, 10);
        G.FX.ring(s.x, s.y + 0.2, s.z, 0.5, 3, 0.45, 0xd8ffb0, 2.6);
        if (near(s.x, s.z) > 0.3) G.Audio.play('gateOpen');
      }
      // the knight's challenge: the host keeps a decoy on it that monsters near turn to and strike
      if (s.knight && G.auth()) {
        const hp = NK_KNIGHT.hp * (o ? o.stats.maxHp : 100);
        s.decoy = { kind: 'knight', id: s.id, x: s.x, z: s.z, y: s.y, r: NK_KNIGHT.taunt, t: s.dur, hp, hpMax: hp, alive: true, vx: 0, vz: 0, isDecoy: true, stealthT: 0, by: o,
          takeDamage(n) {
            const arm = NK_KNIGHT.armor + (this.by && this.by.stats ? this.by.stats.armor : 0);
            this.hp -= n * (30 / (30 + arm)) * G.Game.diffDamage();
            G.FX.spark(this.x, this.y + 1.8, this.z, 0xe8e2cc, 4, 4);
            if (this.hp <= 0 && this.alive) { this.alive = false; G.Net.vis('sumEnd', this.id, 1); }
            return true;
          } };
        CL.decoys.push(s.decoy);
      }
    },
    update(s, dt, t, o, idle) {
      const g = s.mesh, rise = Math.min(1, s.t / 0.45);
      const still = s.archer || s.mage, st = o.stats;
      // the host points every walker at its nearest enemy, a few times a second (sent in batches);
      // archers and mages stand where they rose
      if (G.auth()) {
        if (moveQ.length && moveFrame !== G.Game.time) { G.Net.vis('nkMove', moveQ.splice(0)); moveFrame = G.Game.time; }
        s.rt -= dt;
        if (s.rt <= 0 && !still && !s.dash) {
          s.rt = 0.5;
          const q = C.nearest(s.x, s.z, 16);
          if (q && U.dist2(q.x, q.z, s.tx, s.tz) > 1.2) moveQ.push(s.id, R1(q.x), R1(q.z));
        }
        if (s.decoy) { s.decoy.x = s.x; s.decoy.z = s.z; s.decoy.y = s.y; }
        if (rise >= 1 && !idle) { if (s.knight) knightSkills(s, st, o, dt); else if (s.mage) mageSkills(s, st, o, dt); }
      }
      // a shield charge carries the knight along its line (every machine, from the host's word)
      let moving = false;
      if (s.dash) {
        s.dash.t += dt;
        const k = Math.min(1, s.dash.t / 0.22);
        s.x = U.lerp(s.dash.x0, s.dash.x1, k); s.z = U.lerp(s.dash.z0, s.dash.z1, k);
        if (Math.random() < 0.8) G.FX.trail(s.x, hy(s.x, s.z) + 1.4, s.z, 0xd8ffb0, 1.2, 0.3, 2.4);
        if (k >= 1) { s.tx = s.x; s.tz = s.z; s.dash = null; }
        moving = true;
      } else if (rise >= 1 && !still) {
        // walk (after rising), stop at arm's length; the knight is heavier
        const dx = s.tx - s.x, dz = s.tz - s.z, d = Math.hypot(dx, dz), stop = s.knight ? 1.7 : 1.25;
        if (d > stop) {
          const step = Math.min(d - stop + 0.05, (s.knight ? 5 : 6.5) * dt);
          s.x += (dx / d) * step; s.z += (dz / d) * step;
          G.World.resolve(s, s.knight ? 0.6 : 0.4);
          s.ang = U.dampAngle(s.ang, Math.atan2(dz, dx), 12, dt);
          moving = true;
        }
      }
      // whoever is in reach: arm's length for a warrior, the blade for a knight, a bow shot or a spell
      // for the ones at range (every machine looks, for the swing or the shot; the host deals it)
      s.nearT -= dt;
      if (s.nearT <= 0) { s.nearT = 0.2; s.near = C.nearest(s.x, s.z, s.mage ? NK_MAGE.range : s.archer ? 16 : s.knight ? NK_KNIGHT.reach : 1.9); }
      if (s.near && !s.near.alive) s.near = null;
      if (s.near && !moving) s.ang = U.dampAngle(s.ang, Math.atan2(s.near.z - s.z, s.near.x - s.x), 14, dt);
      s.atkCd -= dt;
      if (s.near && s.atkCd <= 0 && !idle && rise >= 1 && !s.dash) {
        // raised ones keep their master's pace (attack-speed cards); the gate's dead keep their own.
        // Every one of them takes the summon cards (damage, pace)
        const pace = (s.ult ? 1 : Math.max(0.2, st.fireRate / NK.rate)) * st.sumRate, q = s.near;
        s.atk = 0.3;
        if (s.archer || s.mage) {
          s.atkCd = (s.mage ? NK_MAGE.shot : NK.shot) / pace;
          const a = Math.atan2(q.z - s.z, q.x - s.x), sp = s.mage ? 24 : 34, range = s.mage ? NK_MAGE.range : 16;
          G.Proj.spawnPlayer({ x: s.x + Math.cos(a) * 0.5, z: s.z + Math.sin(a) * 0.5, y: s.y + (s.mage ? 2.0 : 1.45), angle: a, speed: sp, life: range / sp + 0.05,
            dmg: skelHit(s, st), size: s.mage ? 1.05 : 0.75, homing: s.mage ? 1.4 : 0.6, procs: true, color: s.mage ? 0x9fff6a : 0xc8ff8a, source: 'minion', by: o, cos: !G.auth() });
          if (near(s.x, s.z) > 0.45) G.Audio.play(s.mage ? 'soul' : 'bow');
        } else if (s.knight) {
          // the great blade: everything in front within reach
          s.atkCd = NK_KNIGHT.swing / pace;
          const a = s.ang;
          for (let i = 0; i <= 10; i++) { const b = a + (i / 10 - 0.5) * 2 * NK_KNIGHT.arc; G.FX.P.emit(s.x + Math.cos(b) * 2.1, s.y + 1.2, s.z + Math.sin(b) * 2.1, Math.cos(b) * 2, 0.4, Math.sin(b) * 2, 0.18, 0.55, 0.05, 2.2, 2.6, 2.0, 1, 3, 0); }
          if (G.auth()) C.forEachTarget(s.x, s.z, NK_KNIGHT.reach, (t2) => {
            if (Math.abs(U.angleDiff(a, Math.atan2(t2.z - s.z, t2.x - s.x))) > NK_KNIGHT.arc) return;
            C.damage(t2, skelHit(s, st), { kx: t2.x - s.x, kz: t2.z - s.z, knock: 6, source: 'minion', procs: true, by: o });
          });
          if (near(s.x, s.z) > 0.45) G.Audio.play('swingHeavy');
        } else {
          s.atkCd = NK.swing / pace;
          if (G.auth()) C.damage(q, skelHit(s, st), { kx: q.x - s.x, kz: q.z - s.z, knock: 2.5, source: s.ult ? 'ult' : 'minion', procs: !s.ult, by: o });
          if (near(s.x, s.z) > 0.45) G.Audio.play('boneHit');
        }
      }
      s.atk = Math.max(0, s.atk - dt);
      // pose
      s.y = hy(s.x, s.z);
      const fade = s.t > s.dur - 0.35 ? Math.max(0.01, (s.dur - s.t) / 0.35) : 1;
      const hover = s.mage ? 0.3 + Math.sin(t * 2 + s.x) * 0.08 : 0;
      g.position.set(s.x, s.y + hover - 1.8 * (1 - U.easeOutCubic(rise)) - (1 - fade) * 0.6, s.z);
      face(g, s.ang);
      s.walk += dt * (moving ? 11 : 0);
      for (let i = 0; i < 2; i++) s.legs[i].rotation.x = moving ? Math.sin(s.walk + i * Math.PI) * 0.6 : 0;
      s.body.position.y = moving ? Math.abs(Math.sin(s.walk)) * 0.06 : 0;
      s.arm.rotation.x = s.atk > 0 ? U.lerp(-1.0, -2.9, (s.atk / 0.3) ** 2) : U.damp(s.arm.rotation.x, -0.35, 8, dt);
      if (s.orb) s.orb.scale.setScalar(1 + Math.sin(t * 6) * 0.15 + (s.atk > 0 ? 0.4 : 0));
      if (s.mage && Math.random() < 0.4) G.FX.P.emit(s.x + U.rand(-0.3, 0.3), s.y + hover + U.rand(0.2, 1), s.z + U.rand(-0.3, 0.3), 0, U.rand(0.5, 1.5), 0, 0.6, 0.3, 0.02, 1.4, 3, 1.2, 1, 0.2, 0);
      g.scale.setScalar(s.size * fade);
    },
    end(s) {
      dropMesh(s);
      if (s.decoy) { s.decoy.alive = false; s.decoy = null; }
      if (s.t > 0.3) {
        G.FX.gibs(s.x, s.y + 1, s.z, 0xe8e2cc, s.knight || s.mage ? 16 : 7, 0.16, 5);
        G.FX.burst(s.x, s.y + 1.2, s.z, { count: 8, color: 0x9fff6a, intensity: 2.2, spread: 'up', speed: [1, 3], life: [0.3, 0.6], size: [0.3, 0.02] });
      }
      // '마지막 선물': it bursts as it crumbles
      const o = ownerOf(s.owner);
      if (o && o.stats.sumBoom && s.t > 0.5) {
        G.FX.explosion(s.x, s.y, s.z, 3, 0x9fff6a, 0.08 * near(s.x, s.z));
        if (near(s.x, s.z) > 0.4) G.Audio.play('explode');
        if (G.auth()) C.forEachTarget(s.x, s.z, 3, (q) => { const [kx, kz] = outward(q, s.x, s.z); C.damage(q, 3 * skelHit(s, o.stats), { canCrit: false, kx, kz, knock: 6, source: 'explosion', by: o }); });
      }
    },
  };
  // type: 0 a raised warrior, 1 one of the gate's dead, 2 an archer, 3 the knight, 4 the mage,
  // 5 a warrior a mage called up (it doesn't count against the warriors' limit)
  V.nkSkel = (id, x, z, dur, type, key) => {
    type = +type || 0;
    CL.addSummon('skel', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, dur: U.clamp(+dur || 10, 1, 30),
      ult: type === 1, archer: type === 2, knight: type === 3, mage: type === 4, minor: type === 5 });
  };
  V.nkMove = (list) => {
    if (!Array.isArray(list)) return;
    for (let i = 0; i + 2 < list.length; i += 3) {
      const id = String(list[i]);
      for (const s of CL.summons) if (s.id === id && s.kind === 'skel') { s.tx = +list[i + 1] || s.tx; s.tz = +list[i + 2] || s.tz; }
    }
  };
  V.nkSoul = (x, z, key) => {
    const y0 = hy(x, z) + 1.2;
    G.FX.emitter(0.5, (e) => {
      const h = ownerOf(key);
      if (!h) return;
      const k = Math.min(1, e.t / 0.5), q = k * k, px = U.lerp(x, h.x, q), pz = U.lerp(z, h.z, q), py = U.lerp(y0, h.y + 1.2, q) + Math.sin(k * Math.PI) * 1.5;
      G.FX.P.emit(px, py, pz, 0, 0, 0, 0.3, 0.5, 0.05, 1.6, 3, 1.2, 1, 0, 0);
    });
    if (mine(key)) later(0.5, () => G.Audio.play('soul'));
  };
  V.nkArmor = (x, z, key) => {
    const y = hy(x, z);
    G.FX.gibs(x, y + 1.2, z, 0xe8e2cc, 14, 0.18, 9);
    G.FX.ring(x, y + 0.3, z, 0.5, 4.5, 0.35, 0xd8ffb0, 2.4);
    G.FX.burst(x, y + 1, z, { count: 20, color: 0xb8f07a, intensity: 2.4, spread: 'ring', speed: [4, 9], life: [0.2, 0.4], size: [0.35, 0.03] });
    G.Audio.play('boneRaise');
    if (mine(key)) G.Render.shake(0.2);
  };
  // the gate of the dead
  SUM.gate = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), inner = (s.inner = new THREE.Group());
      g.add(inner);
      const bone = mat('skBone', () => std(0xe8e2cc, { metalness: 0.05, roughness: 0.8 }));
      const dark = mat('gtDark', () => std(0x2a2a24, { metalness: 0.2, roughness: 0.9 }));
      const eye = mat('skEye', () => glowM(0x9fff6a, 3));
      for (const sx of [-1, 1]) {
        addM(inner, geo('gtPillar', () => new THREE.CylinderGeometry(0.45, 0.6, 5, 7).translate(0, 2.5, 0)), dark, sx * 2.2, 0, 0);
        for (let i = 0; i < 4; i++) {
          addM(inner, geo('skSkullB', () => new THREE.SphereGeometry(0.34, 8, 6).scale(1, 1.05, 1.1)), bone, sx * 2.2, 0.7 + i * 1.15, 0.45);
          addM(inner, geo('gtEye', () => new THREE.SphereGeometry(0.06, 5, 4)), eye, sx * 2.2 - 0.12, 0.75 + i * 1.15, 0.75, false);
          addM(inner, geo('gtEye', () => null), eye, sx * 2.2 + 0.12, 0.75 + i * 1.15, 0.75, false);
        }
        const horn = addM(inner, geo('gtHorn', () => new THREE.ConeGeometry(0.3, 1.8, 6)), bone, sx * 2.5, 5.6, 0);
        horn.rotation.z = sx * -0.5;
      }
      addM(inner, geo('gtArch', () => new THREE.TorusGeometry(2.2, 0.38, 6, 16, Math.PI)), dark, 0, 5, 0);
      addM(inner, geo('skSkullB', () => null), bone, 0, 7.15, 0.3).scale.setScalar(1.8);
      s.portal = addM(inner, geo('gtPortal', () => new THREE.CircleGeometry(1, 32)), ownMat(s, addMat(0x7adf4a, 1.6, 0.6, THREE.DoubleSide)), 0, 3.3, 0, false);
      s.portal.scale.set(1.9, 3.1, 1);
      s.swirl = addM(inner, geo('gtSwirl', () => new THREE.RingGeometry(0.55, 1, 24, 1, 0, Math.PI * 1.5)), ownMat(s, addMat(0xd8ffb0, 2.2, 0.7, THREE.DoubleSide)), 0, 3.3, 0.05, false);
      s.swirl.scale.set(1.6, 2.6, 1);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      face(g, s.a); // the open side looks toward the necromancer
      scene().add(g);
      G.FX.explosion(s.x, s.y, s.z, 4, 0x7adf4a, 0.45 * near(s.x, s.z));
      G.FX.gibs(s.x, s.y + 0.5, s.z, 0x4a3a2a, 14, 0.35, 10);
      G.Audio.play('gateOpen');
      if (mine(s.owner)) G.Render.shake(0.45);
    },
    update(s, dt, t) {
      const up = U.easeOutBack(Math.min(1, s.t / 0.6)), down = s.t > s.dur - 0.5 ? Math.max(0.01, (s.dur - s.t) / 0.5) : 1;
      s.inner.position.y = (up - 1) * 7 - (1 - down) * 3;
      s.inner.scale.setScalar(Math.max(0.01, down));
      s.swirl.rotation.z -= dt * 3;
      s.portal.material.opacity = (0.5 + Math.sin(t * 5) * 0.12) * down;
      if (Math.random() < 0.7) {
        const ca = Math.cos(s.a), sa = Math.sin(s.a), w = U.rand(-1.6, 1.6);
        G.FX.P.emit(s.x - sa * w, s.y + U.rand(0.5, 5.5), s.z + ca * w, ca * U.rand(1, 3), U.rand(-0.5, 1), sa * U.rand(1, 3), 0.8, 0.5, 0.05, 1.4, 3, 1.2, 1, 0.5, 0);
      }
    },
    end(s) {
      dropAll(s);
      if (s.t > 1) { G.FX.gibs(s.x, s.y + 2, s.z, 0xe8e2cc, 18, 0.3, 10); G.FX.smoke(s.x, s.y + 1, s.z, 10, 0x2a3a24, 2.4, 4); }
    },
  };
  V.nkGate = (id, x, z, a, dur, key) => { CL.addSummon('gate', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, a: +a || 0, dur: U.clamp(+dur || 6.5, 1, 10) }); };
  // the hands of the dead, up through the ground round the gate as it opens
  V.nkGrasp = (x, z, r) => {
    x = +x || 0; z = +z || 0; r = U.clamp(+r || 6, 1, 12);
    const y = hy(x, z);
    G.FX.ring(x, y + 0.2, z, 0.6, r, 0.5, 0x9fff6a, 2.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + U.rand(-0.2, 0.2), d = r * U.rand(0.35, 0.95), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = hy(px, pz);
      later(U.rand(0, 0.25), () => {
        G.FX.burst(px, py + 0.2, pz, { count: 8, color: 0xe8e2cc, intensity: 1.3, spread: 'up', speed: [3, 6], life: [0.25, 0.45], size: [0.35, 0.08], drag: 3 });
        G.FX.trail(px, py + 0.9, pz, 0x9fff6a, 0.7, 0.4, 2.2);
      });
    }
    G.FX.smoke(x, y + 0.3, z, 8, 0x2a3a24, 2, 4);
    G.Audio.play('boneRaise');
  };
  V.nkBurst = (x, z, n) => {
    const y = hy(x, z), k = 1 + U.clamp(+n || 0, 0, 10) * 0.08;
    // the blast reaches 7 m however many souls went in; souls only make it shake harder
    G.FX.explosion(x, y, z, 7, 0x7adf4a, 0.6 * k * near(x, z));
    G.FX.pillar(x, z, 0x9fff6a, 80, 14);
    G.FX.burst(x, y + 1.5, z, { count: 60, color: 0xd8ffb0, intensity: 3, spread: 'ring', speed: [8, 18], life: [0.3, 0.7], size: [0.5, 0.04], drag: 2.5, up: 4 });
    G.Render.flash(x, y + 2, z, 0x7adf4a, 120, 0.5, 26);
    G.Audio.play('explode', { big: true }); G.Audio.play('soul');
  };

  // ======================================================================
  // 12. gravitist: drags everything into one place, then crushes it
  // ======================================================================
  // S3 '부양 추락': gravity turned over: they hang in the air for t seconds, then hit the ground
  // (the slam was 90: with the orb at 17 the gravitist still cleared slowly, 13 s with a few cards)
  const GV_LIFT = (CL.GV_LIFT = { t: 1.5, r: 4.5, dmg: 105 });
  def({
    id: 'gravity', tier: 3, name: '중력술사', role: '적을 한데 끌어모아 짓누르는 마법사', emblem: 'planet', css: '#c87ae8', energy: 0xc87aff, ultDur: 4.2,
    trait: { name: '압축', desc: '6m 안의 적 하나당 주는 피해 +4%(최대 +32%). 중력탄에 맞은 적 둘레 3m의 적은 맞은 자리로 끌려옵니다.' },
    basic: { name: '중력탄', icon: 'orb', desc: '맞은 자리로 둘레의 적을 끌어당기는 보랏빛 구체', spread: 0.1 },
    // (the orb was 16: a slowish clear with a few cards, 12.5 s against a middle of 11.3)
    stats(s) { s.maxHp = 95; s.dmg = 17; s.fireRate = 3.4; s.projSpeed = 30; s.projLife = 0.75; s.projSize = 1.15; },
    skills: [
      { name: '중력 구체', icon: 'gravorb', kind: 'charge', cd: 7, chargeTime: 1, line: (ch, s) => ({ len: 14, w: (2.4 + ch * 2.2) * (0.9 + 0.1 * s.lanceWidth) }),
        desc: '모을수록 커지는 중력 구체를 천천히 굴려 보냄: 14m를 가는 동안 둘레의 적을 계속 빨아들이며 피해를 주고, 끝에서 안으로 무너지며 터짐',
        up: '중력 구체 피해 <b>+45%</b>, 크기 <b>+20%</b>',
        use(h, a) { h.facing = a.ang; if (shows(h)) vb(h, 'gvOrb', sid(h, 1, a.q), R1(h.x), R1(h.z), R2(a.ang), R2(a.ch), h.key); } },
      { name: '반발', icon: 'repulse', kind: 'self', cd: 9,
        desc: '중력을 뒤집어 7m 안의 적을 멀리 튕겨 내며 피해를 주고, 그 안의 적 탄을 모두 지움. 튕겨 난 적은 1초 동안 느려짐',
        up: '반발 대기시간 <b>-15%</b>, 느려짐 <b>+0.5초</b>',
        use(h) {
          if (shows(h)) vb(h, 'gvPush', R1(h.x), R1(h.z), h.key);
          if (!h.auth) return;
          const s = h.stats;
          C.forEachTarget(h.x, h.z, 7, (t) => { const [kx, kz] = outward(t, h.x, h.z); C.damage(t, 30 * s.dmgMult, { kx, kz, knock: 24, source: 'skill', by: h }); slow(t, 0.4, 1 + extra(s)); });
        } },
      { name: '부양 추락', icon: 'levitate', kind: 'place', cd: 12, range: 16, ring: (s) => GV_LIFT.r * s.meteorRadius,
        desc: '정한 자리 4.5m의 적을 중력을 뒤집어 1.5초 동안 공중에 띄워 꼼짝 못 하게 한 뒤(단단한 적과 정예는 짧게, 보스는 느려지기만) 땅에 내리꽂음: 큰 피해, 함께 띄운 적이 많을수록 강해짐(하나당 +10%, 최대 +50%)',
        up: '부양 추락 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) {
          const s = h.stats, r = GV_LIFT.r * s.meteorRadius, x = R1(a.x), z = R1(a.z);
          if (shows(h)) vb(h, 'gvLift', x, z, R1(r), h.key);
          if (!h.auth) return;
          let n = 0;
          C.forEachTarget(x, z, r, (t) => {
            if (t.isBoss) { slow(t, 0.5, GV_LIFT.t); return; }
            n++;
            stun(t, GV_LIFT.t); // (tough ones shake it off sooner: enemies.js applyStatus)
          });
          const k = 1 + Math.min(0.5, 0.1 * Math.max(0, n - 1)), id = sid(h, 3, a.q);
          G.Enemies.later(GV_LIFT.t, () => {
            C.forEachTarget(x, z, r + 0.5, (t) => {
              const [kx, kz] = outward(t, x, z);
              C.damage(t, GV_LIFT.dmg * k * s.meteorMult * s.dmgMult, { kx, kz, knock: 4, source: 'skill', by: h });
            });
            // '붕괴': where they came down, a small black hole opens for 3 s
            if (cv(h, 'gvCollapse')) G.Net.vis('gvHole', id + 'h', x, z, 4, 3, 0, h.key);
          });
        } },
    ],
    ult: { name: '사건의 지평선', icon: 'horizon', desc: '조준한 곳에 거대한 특이점을 엶: 3.5초 동안 9m 안의 모든 것을 빨아들이며 갈아 대고(보스·정예에겐 1.5배), 끝에 초신성으로 폭발해 10m를 날려 버림' },
    // the press: counted a few times a second, used by every hit
    tick(h, dt) {
      h.pressT = (h.pressT || 0) - dt;
      if (h.pressT > 0) return;
      h.pressT = 0.25;
      let n = 0;
      C.forEachTarget(h.x, h.z, 6, () => { n++; });
      h.press = Math.min(8, n);
    },
    // ('압축 강화': more a head; it measured +98% with room for more heads as well, so only this)
    dealtK: (h) => 1 + (0.04 + 0.01 * cv(h, 'gvPress')) * (h.press || 0),
    // ('강한 인력': from further, harder)
    onHitK(h, t, dealt, crit, killed, o) {
      if (o.source !== 'bolt') return;
      const L = cv(h, 'gvPull');
      C.forEachTarget(t.x, t.z, 3 + L, (q) => { if (q !== t) pullIn(q, t.x, t.z, 4.5 * (1 + 0.3 * L)); });
    },
    fireMod: () => GV_SHOT,
    ultStart(h) {
      const p = ultSpot(h, 18, 5);
      G.Net.vis('ultFx', 'gravity', R1(h.x), R1(h.z), h.key);
      G.Net.vis('gvHole', uid(h), R1(p.x), R1(p.z), 9, 3.5, 1, h.key);
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      // a high collar, a dark circlet and three small moons on slow orbits
      add(new THREE.CylinderGeometry(0.34, 0.26, 0.32, 10, 1, true), M.cape, 0, 1.62, 0);
      add(new THREE.TorusGeometry(0.26, 0.035, 6, 18), M.dark, 0, 1.95, 0).rotation.x = Math.PI / 2;
      add(new THREE.OctahedronGeometry(0.09, 0), M.glow, 0, 2.02, -0.24);
      const ring = new THREE.Group();
      ring.position.y = 1.35;
      h.body.add(ring);
      const mg = new THREE.SphereGeometry(0.1, 8, 6), core = shine(h, 0x1a0a24, 1);
      h.geos.push(mg);
      h.parts.moons = [0, 1, 2].map((i) => { const m = new THREE.Mesh(mg, i === 1 ? core : M.glow); ring.add(m); return m; });
      h.parts.mring = ring;
    },
    anim(h, dt, t) {
      const ms = h.parts.moons;
      if (!ms) return;
      const sp = h.charging ? 6 : 1.6;
      for (let i = 0; i < 3; i++) {
        const a = t * sp + (i / 3) * TAU, r = 0.75 + (h.charging ? -0.3 * h.lanceCharge : 0);
        ms[i].position.set(Math.cos(a) * r, Math.sin(a * 2 + i) * 0.25, Math.sin(a) * r);
      }
    },
    look(h) {
      const a = Math.random() * TAU, r = U.rand(1.5, 3);
      G.FX.P.emit(h.x + Math.cos(a) * r, h.y + U.rand(0.5, 2), h.z + Math.sin(a) * r, -Math.cos(a) * r * 2, 0, -Math.sin(a) * r * 2, 0.45, 0.4, 0.02, 2.2, 1.0, 3, 1, 0, 0);
    },
  });
  const GV_SHOT = { color: 0xd8a0ff };
  cards('gravity', [
    UPD('gvPress', '압축 강화', 'planet', 'common', 3, (l) => `압축이 6m 안의 적 하나당 피해 <b>+${4 + l}%</b> (최대 <b>+${(4 + l) * 8}%</b>)`, addStat('gvPress', 1)),
    UPD('gvPull', '강한 인력', 'gravorb', 'epic', 2, (l) => `중력탄이 둘레 <b>${3 + l}m</b>의 적을 끌어오고, 중력탄·구체가 <b>${30 * l}%</b> 더 세게 당김`, addStat('gvPull', 1)),
    UPD('gvCollapse', '붕괴', 'blackhole', 'legendary', 1, () => '부양 추락이 내리꽂힌 자리에 3초 동안 <b>작은 블랙홀</b>이 열림(4m, 끝에 폭발)', addStat('gvCollapse', 1)),
  ]);

  // the gravity orb rolls out slowly along a straight line, so every machine has it in the same place
  // (how fast it rolls, how far past its body it pulls, how hard, how much it slows what it holds)
  // (it used to roll at 9 m/s with a pull of 5 from 1.8 m past its body: everything walked out of it)
  const GORB = (CL.GORB = { speed: 8, reach: 2.2, pull: 6, pullCh: 2.5, slow: 0.15, lead: 0, tick: 5 });
  SUM.gorb = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      s.core = addM(g, geo('goCore', () => new THREE.SphereGeometry(1, 16, 12)), mat('goBlack', () => new THREE.MeshBasicMaterial({ color: 0x0a0410 })), 0, 0, 0, false);
      s.halo = addM(g, geo('goHalo', () => new THREE.SphereGeometry(1, 16, 12)), ownMat(s, addMat(0x8a3ae8, 1.1, 0.3)), 0, 0, 0, false);
      s.disk = addM(g, geo('goDisk', () => new THREE.RingGeometry(1.2, 2, 40).rotateX(-Math.PI / 2)), ownMat(s, addMat(0xb070ff, 1.2, 0.45, THREE.DoubleSide)), 0, 0, 0, false);
      s.r = (2.4 + s.ch * 2.2) * 0.5; // the visible body; it pulls from further out (GORB.reach)
      s.len = 14; s.speed = GORB.speed;
      s.dur = s.len / s.speed + 0.35;
      s.tick = 0; s.pull = 0; s.boomed = false;
      s.px = s.x + Math.cos(s.a) * 1.2; s.pz = s.z + Math.sin(s.a) * 1.2;
      g.position.set(s.px, hy(s.px, s.pz) + 1.2, s.pz);
      scene().add(g);
      G.Audio.play('gravPull');
    },
    update(s, dt, t, o, idle) {
      const travel = s.len / s.speed, k = Math.min(1, s.t / travel);
      s.px = s.x + Math.cos(s.a) * (1.2 + s.len * k); s.pz = s.z + Math.sin(s.a) * (1.2 + s.len * k);
      const y = hy(s.px, s.pz) + 1.2, sc = s.t < 0.2 ? s.t / 0.2 : s.t > travel ? Math.max(0.01, 1 - (s.t - travel) / 0.35) : 1;
      s.mesh.position.set(s.px, y, s.pz);
      s.core.scale.setScalar(s.r * 0.45 * sc);
      s.halo.scale.setScalar(s.r * (0.75 + Math.sin(t * 9) * 0.05) * sc);
      s.disk.scale.setScalar(s.r * 0.9 * sc);
      s.disk.rotation.y += dt * 5;
      const R = s.r + GORB.reach;
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * TAU, rr = R * U.rand(0.8, 1.2);
        G.FX.P.emit(s.px + Math.cos(a) * rr, y + U.rand(-0.8, 0.8), s.pz + Math.sin(a) * rr, -Math.cos(a) * rr * 2.5 - Math.sin(a) * 3, 0, -Math.sin(a) * rr * 2.5 + Math.cos(a) * 3, 0.35, 0.35, 0.02, 2.4, 1.2, 3, 1, 0, 0);
      }
      if (s.t >= travel && !s.boomed) {
        s.boomed = true;
        G.FX.ring(s.px, y - 1, s.pz, R + 1, 0.4, 0.3, 0xe0b0ff, 3);
        G.FX.burst(s.px, y, s.pz, { count: 30, color: 0xd8a0ff, intensity: 3, speed: [4, 10], life: [0.2, 0.4], size: [0.45, 0.03] });
        G.Audio.play('explode');
        if (G.auth()) {
          const st = o.stats, x0 = s.px, z0 = s.pz;
          C.forEachTarget(x0, z0, s.r + 1.2, (q) => C.damage(q, (35 + 75 * s.ch) * st.lanceMult * st.dmgMult, { source: 'skill', by: o, kx: x0 - q.x, kz: z0 - q.z, knock: 4 }));
        }
      }
      if (!G.auth() || idle || s.t >= travel) return;
      s.pull -= dt;
      if (s.pull <= 0) {
        // drag toward the orb (or a point just ahead of it), and slow whatever is in the well so the
        // pull wins over walking
        s.pull = 0.12;
        const lx = s.px + Math.cos(s.a) * GORB.lead, lz = s.pz + Math.sin(s.a) * GORB.lead, f = (GORB.pull + GORB.pullCh * s.ch) * (1 + 0.3 * cv(o, 'gvPull'));
        C.forEachTarget(s.px, s.pz, R, (q) => { pullIn(q, lx, lz, f); if (GORB.slow > 0 && !q.isBoss) slow(q, GORB.slow, 0.25); });
      }
      s.tick -= dt;
      if (s.tick <= 0) {
        s.tick = 0.3;
        const st = o.stats;
        C.forEachTarget(s.px, s.pz, s.r + 0.8, (q) => C.damage(q, GORB.tick * (1 + s.ch) * st.lanceMult * st.dmgMult, { canCrit: false, source: 'skill', by: o }));
      }
    },
    end(s) { dropAll(s); },
  };
  V.gvOrb = (id, x, z, a, ch, key) => { CL.addSummon('gorb', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, a: +a || 0, ch: U.clamp(+ch || 0, 0, 1) }); };
  V.gvPush = (x, z, key) => {
    const y = hy(x, z);
    G.FX.ring(x, y + 0.4, z, 0.5, 7.5, 0.4, 0xd8a0ff, 3);
    G.FX.ring(x, y + 1.2, z, 0.3, 5.5, 0.35, 0xffffff, 2);
    G.FX.burst(x, y + 1, z, { count: 50, color: 0xc87aff, intensity: 2.6, spread: 'ring', speed: [10, 22], life: [0.25, 0.45], size: [0.45, 0.03], drag: 3 });
    G.Proj.clearEnemyIn(x, z, 7);
    G.Audio.play('gravPush');
    if (mine(key)) G.Render.shake(0.3);
  };
  // '부양 추락': every machine floats the monsters standing in the circle (enemies.js draws them
  // raised while levUntil lasts) and shows the slam; the host stuns them and deals the blow
  V.gvLift = (x, z, r, key) => {
    x = +x || 0; z = +z || 0; r = U.clamp(+r || 4.5, 1, 12);
    const y = hy(x, z), now = G.Game.time;
    G.FX.telegraph({ shape: 'circle', x, z, r, dur: GV_LIFT.t, color: 0xc87aff, k: 1.4 });
    G.FX.ring(x, y + 0.2, z, 0.5, r, 0.4, 0xd8a0ff, 2.6);
    for (const e of G.Enemies.list) {
      // (any of its body in the circle: the same ones the blow strikes)
      if (!e.alive || U.dist2(e.x, e.z, x, z) > (r + e.r) * (r + e.r)) continue;
      // as long as the stun holds them: tough ones (brutes, shields, elites) come down sooner
      e.levDur = GV_LIFT.t * (e.type === 'brute' || e.type === 'shield' || e.elite ? 0.6 : 1); e.levUntil = now + e.levDur;
    }
    G.FX.emitter(GV_LIFT.t, () => {
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * r;
        G.FX.P.emit(x + Math.cos(a) * rr, y + 0.2, z + Math.sin(a) * rr, 0, U.rand(3, 6), 0, 0.5, 0.4, 0.03, 2.0, 1.1, 3.0, 1, 0, 0);
      }
    });
    G.Audio.play('gravPull');
    later(GV_LIFT.t, () => {
      G.FX.ring(x, y + 0.25, z, 0.5, r + 1.5, 0.45, 0xffffff, 3);
      G.FX.burst(x, y + 0.5, z, { count: 40, color: 0xd8a0ff, intensity: 2.8, spread: 'ring', speed: [6, 14], life: [0.25, 0.5], size: [0.5, 0.04], drag: 2.5 });
      G.FX.smoke(x, y + 0.3, z, 8, 0x5a4a6a, r * 0.6, 3);
      G.Audio.play('slam'); G.Audio.play('gravPush');
      if (mine(key)) G.Render.shake(0.4);
    });
  };
  // the event horizon (and the old black hole): pulls, grinds, and at the end bursts
  SUM.hole = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), B = s.big;
      s.core = addM(g, geo('goCore', () => new THREE.SphereGeometry(1, 16, 12)), mat('goBlack', () => new THREE.MeshBasicMaterial({ color: 0x0a0410 })), 0, 0, 0, false);
      s.lens = addM(g, geo('hlLens', () => new THREE.TorusGeometry(1, 0.05, 6, 48).rotateX(Math.PI / 2)), ownMat(s, addMat(0xe8d0ff, 1.5, 0.55)), 0, 0, 0, false);
      s.disk = addM(g, geo('goDisk', () => new THREE.RingGeometry(1.2, 2, 40).rotateX(-Math.PI / 2)), ownMat(s, addMat(B ? 0xff7a3a : 0x9a48f0, 1.25, 0.5, THREE.DoubleSide)), 0, 0, 0, false);
      s.disk2 = addM(g, geo('goDisk', () => null), ownMat(s, addMat(0x6a2ad0, 1.1, 0.35, THREE.DoubleSide)), 0, 0, 0, false);
      // the ground under it goes dark, like a pit
      s.floor = addM(g, geo('fdDisc', () => new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)), ownMat(s, new THREE.MeshBasicMaterial({ color: 0x12061c, transparent: true, opacity: 0.55, depthWrite: false })), 0, 0, 0, false);
      s.y = hy(s.x, s.z);
      s.h0 = B ? 3.2 : 1.6;
      g.position.set(s.x, s.y, s.z);
      scene().add(g);
      s.pull = 0; s.tick = 0; s.boomed = false;
      s.slowK = B ? 0.35 : 0.5;
      G.Audio.play('blackhole');
      if (B && mine(s.owner)) G.Render.shake(0.4);
    },
    update(s, dt, t, o, idle) {
      const B = s.big, life = s.dur - 0.3, k = U.easeOutBack(Math.min(1, s.t / 0.4)), end = s.t >= life;
      const sc = end ? Math.max(0.01, 1 - (s.t - life) / 0.3) : k, R = s.r;
      s.core.position.y = s.lens.position.y = s.disk.position.y = s.disk2.position.y = s.h0;
      s.core.scale.setScalar(R * 0.22 * sc * (B ? 1.2 : 1));
      s.lens.scale.setScalar(R * 0.3 * sc * (1 + Math.sin(t * 7) * 0.04));
      s.disk.scale.setScalar(R * 0.33 * sc); s.disk.rotation.y += dt * (B ? 4 : 6); s.disk.rotation.x = 0.35;
      s.disk2.scale.setScalar(R * 0.42 * sc); s.disk2.rotation.y -= dt * 2.5; s.disk2.rotation.z = -0.25;
      s.floor.scale.setScalar(R * sc); s.floor.position.y = 0.1;
      // everything spirals in
      const n = B ? 7 : 4;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * TAU, rr = R * U.rand(0.6, 1.1);
        G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + U.rand(0.2, s.h0 * 1.6), s.z + Math.sin(a) * rr, -Math.cos(a) * rr * 1.8 - Math.sin(a) * rr * 1.4, 0, -Math.sin(a) * rr * 1.8 + Math.cos(a) * rr * 1.4,
          0.5, 0.45, 0.02, B ? 3 : 2.2, B ? 1.6 : 1, 3, 1, 0, 0);
      }
      if (end && !s.boomed) {
        s.boomed = true;
        s.slowK = 0;
        if (B) {
          // the supernova
          G.FX.explosion(s.x, s.y, s.z, 10, 0xffd0a0, 0.8 * near(s.x, s.z));
          G.FX.ring(s.x, s.y + 0.4, s.z, 0.5, 13, 0.6, 0xffffff, 3);
          G.FX.ring(s.x, s.y + 1.2, s.z, 0.3, 10, 0.5, 0xc87aff, 3);
          G.FX.burst(s.x, s.y + s.h0, s.z, { count: 90, color: 0xffe0c0, intensity: 3.2, speed: [10, 30], life: [0.4, 0.8], size: [0.6, 0.05], drag: 2 });
          G.FX.pillar(s.x, s.z, 0xd8a0ff, 120, 20);
          G.Render.flash(s.x, s.y + 3, s.z, 0xffffff, 220, 0.6, 40);
          G.Audio.play('supernova');
          if (mine(s.owner)) { G.Render.shake(0.8); G.Render.screenFlash(0.35); G.Game.hitstop(0.08); }
        } else {
          G.FX.explosion(s.x, s.y, s.z, R, 0xc87aff, 0.35 * near(s.x, s.z));
          G.Audio.play('explode', { big: true });
        }
        if (G.auth()) {
          const st = o.stats;
          if (B) C.forEachTarget(s.x, s.z, 10, (q) => { const [kx, kz] = outward(q, s.x, s.z); C.damage(q, 150 * st.dmgMult, { kx, kz, knock: 24, source: 'ult', by: o }); });
          else C.forEachTarget(s.x, s.z, R, (q) => C.damage(q, 50 * st.meteorMult * st.dmgMult, { source: 'skill', by: o }));
        }
      }
      if (!G.auth() || idle || end) return;
      s.pull -= dt;
      if (s.pull <= 0) {
        s.pull = 0.12;
        C.forEachTarget(s.x, s.z, R, (q) => pullIn(q, s.x, s.z, B ? 9 : 6.5));
        for (const q of G.Bosses.targets) if (q.alive && U.dist2(q.x, q.z, s.x, s.z) < (R + q.r) * (R + q.r)) { slow(q, 0.4, 0.5); break; }
      }
      s.tick -= dt;
      if (s.tick <= 0) {
        s.tick = 0.25;
        const st = o.stats;
        C.forEachTarget(s.x, s.z, R, (q) => C.damage(q, (B ? 8 * (q.isBoss || q.elite ? 1.5 : 1) : 10 * st.meteorMult) * st.dmgMult, { canCrit: false, source: B ? 'ult' : 'skill', by: o }));
      }
    },
    end(s) { dropAll(s); },
  };
  V.gvHole = (id, x, z, r, dur, big, key) => { CL.addSummon('hole', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, r: U.clamp(+r || 5, 2, 14), dur: U.clamp(+dur || 4, 1, 8) + 0.3, big: !!big }); };

  // ======================================================================
  // 13. druid: a person of the woods, or a great bear
  // ======================================================================
  // The change of form is the druid's signature move. Into the bear: it bounds toward the aim (up
  // to `leap` m, untouchable in the air) and lands as a bear, slamming everything within `slamR` m
  // (`slam` damage, `stun` s, thrown back). Back into the person: the bear bursts into leaves and the
  // druid springs `hop` m away from the aim, while vines burst up where it stood: everything within
  // `rootR` m is rooted `root` s and hurt for `vine`, and the druid and every ally within `healR` m of
  // that spot heal `heal` of their health. ('변신 숙련' lengthens the stun and the roots.)
  // The other skills' damage (each trimmed by about a tenth on request: vines 40, charge 70 and its
  // bleed 12, the grove 5, the slam 70, the bound 50, the vines left behind 25), and the bear's own
  // armour on top of taking 25% less.
  const DRS = (CL.DRS = { leap: 6, leapT: 0.45, slamR: 4, slam: 45, stun: 0.8, hop: 5, rootR: 4, root: 1.2, vine: 22, healR: 6, heal: 0.08,
    vines: 36, rush: 63, rushBleed: 11, grove: 4.5, quake: 63, bearArmor: 5, dealt: 0.95 });
  const DR_BEAR_S1 = { name: '할퀴기 돌진', icon: 'claw', desc: '조준한 쪽으로 7m 돌진하며 할퀴어 지나간 적에게 피해와 3초 출혈' };
  const DR_BEAR_S3 = { name: '대지 강타', icon: 'quake', desc: '땅을 내리찍어 5m 안의 적에게 피해와 1초 기절, 8m 안의 적이 2.5초 동안 곰만 노리게 도발' };
  // cards that only touch the thorn seeds (piercing, homing, ricochets): the bear's claws don't use them
  const DR_PERSON_ONLY = ['pierce', 'seeker', 'ricochet'];
  // the druid's own cards ('야생의 가죽' toughens the bear, '뿌리 깊은 귀환' the change back,
  // '자연의 화신' every change: half the wait, a little healing, a wider slam)
  const slamR = (h) => DRS.slamR + (cv(h, 'drAvatar') ? 1.5 : 0);
  const rootR = (h) => DRS.rootR + cv(h, 'drRoot');
  // the shift as it shows on the bar: what it turns into, and what that change does
  const DR_TO_BEAR = { name: '곰으로 변신', icon: 'paw', desc: '조준한 쪽으로 최대 6m 뛰어올라(공중에서 무적) 곰이 되어 내려찍음: 4m 안의 적에게 피해, 0.8초 기절, 밀쳐 냄' };
  const DR_TO_PERSON = { name: '사람으로 변신', icon: 'shift', desc: '곰이 잎사귀로 흩어지며 조준 반대쪽으로 5m 물러남: 떠난 자리에 덩굴이 솟아 4m 안의 적을 1.2초 묶고 피해, 자신과 그 자리 6m 안의 동료 체력 8% 회복' };
  def({
    id: 'druid', tier: 3, name: '드루이드', role: '변신하는 순간마다 싸움을 뒤집는 숲의 수호자', emblem: 'paw', css: '#7ec85a', energy: 0x9fe86a, ultDur: 8, orb: false,
    trait: { name: '두 개의 모습', desc: '사람일 때는 가시 씨앗을 쏘고 숲으로 치유하며, 곰일 때는 받는 피해가 25% 줄고 방어력이 5 오르며 발톱으로 싸웁니다. 모습을 바꾸는 순간이 곧 기술입니다: 곰이 될 때는 조준한 곳으로 뛰어들어 내려찍고(기절), 사람이 될 때는 뒤로 물러나며 떠난 자리를 덩굴로 묶고 동료와 함께 회복합니다.' },
    basic: { name: '가시 씨앗', icon: 'thorn', desc: '사람: 두 갈래로 날아가 맞은 적을 잠깐 느리게 하는 가시 씨앗 / 곰: 앞쪽을 넓게 할퀴는 발톱', spread: 0.14 },
    bear: { name: '곰 발톱', icon: 'claw', desc: '앞쪽을 넓게 할퀴어 밀쳐 내는 곰의 발톱', melee: { r: 3.3, arc: 2.2 }, knock: 7, sfx: 'swingHeavy', dmgK: 2.3, color: 0xe8c890 },
    basicOf: (h) => (h.form === 1 ? h.cls.bear : h.cls.basic),
    // which form a card works for, shown on the card: the bolt-only cards are the person's alone;
    // everything else works for both (the three below do something different for the bear, so say so)
    cardForm: (d) => d.form || (DR_PERSON_ONLY.includes(d.id) ? { t: '사람만', k: 'one' } : { t: '사람·곰 모두', k: 'both' }),
    cardAlt: {
      multishot: { desc: (l, h) => `한 번에 쏘는 탄 <b>+1</b> (지금 ${h ? h.stats.projCount : 2}발) / 곰: 발톱이 더 넓고 세짐` },
      enlarge: { desc: '탄 크기 <b>+25%</b>, 피해 <b>+6%</b> / 곰: 발톱이 조금 길어짐' },
      echo: { desc: '<b>30%</b> 확률로 한 번 더 발사 / 곰: 한 번 더 할큄' },
    },
    stats(s) { s.maxHp = 115; s.armor += 1; s.dmg = 11; s.fireRate = 3.6; s.projSpeed = 30; s.projLife = 0.7; s.projCount = 2; s.projSize = 0.9; },
    skills: [
      { name: '가시 덩굴', icon: 'thorn', kind: 'aim', cd: 7, range: 14,
        line: (ch, s, h) => (h && h.form === 1 ? { len: 7, w: 2.8 } : { len: 14, w: 2.4 * (0.85 + 0.15 * s.lanceWidth) }),
        desc: '사람: 조준한 쪽 14m에 가시 덩굴이 솟아 적을 1.8초 묶고 피해 / 곰(할퀴기 돌진): 조준한 쪽으로 7m 돌진하며 할퀴어 피해와 3초 출혈',
        up: '덩굴·돌진 피해 <b>+45%</b>, 크기 <b>+20%</b>',
        view: (h) => (h.form === 1 ? DR_BEAR_S1 : null),
        use(h, a) { if ((a.ch || 0) >= 0.5) bearRush(h, a); else vineLine(h, a); } },
      { name: '변신', icon: 'shift', kind: 'self', cd: 4,
        desc: '사람일 때: 조준한 쪽으로 최대 6m 뛰어올라 곰이 되어 내려찍음(4m 피해, 0.8초 기절) / 곰일 때: 조준 반대쪽으로 5m 물러나 사람이 되고, 떠난 자리에 덩굴(4m 1.2초 속박과 피해), 자신과 그 자리 6m 안의 동료 체력 8% 회복',
        up: '변신 대기시간 <b>-15%</b>, 기절·속박 <b>+0.5초</b>',
        view: (h) => (h.form === 1 ? DR_TO_PERSON : DR_TO_BEAR),
        use(h, a) { if ((a.ch || 0) >= 0.5) bearLeap(h, a); else bloomBack(h, a); } },
      { name: '치유의 숲', icon: 'grove', kind: 'self', cd: 13,
        desc: '사람: 발밑에 6초 동안 치유의 숲(반지름 5m): 안의 동료는 초당 체력 6 회복, 적은 느려짐 / 곰(대지 강타): 땅을 내리찍어 5m 안의 적에게 피해와 1초 기절, 8m 안의 적을 도발',
        up: '숲·강타 효과 <b>+40%</b>, 범위 <b>+15%</b>',
        view: (h) => (h.form === 1 ? DR_BEAR_S3 : null),
        use(h, a) { if ((a.ch || 0) >= 0.5) bearQuake(h, a); else grove(h, a); } },
    ],
    ult: { name: '세계수 강림', icon: 'worldtree', desc: '그 자리에 8초 동안 거대한 세계수가 솟아남: 솟는 순간 9m 안의 적을 뿌리로 휘감아 2초 묶고 피해. 나무 그늘(9m) 안의 동료는 초당 최대 체력 2% 회복과 주는 피해 +15%, 적은 40% 느려지고, 매초 적이 가장 많이 모인 두 곳에서 가시 뿌리가 솟아 반지름 2.5m 안의 적을 모두 꿰뚫음' },
    // which form cast it travels with the cast (so the host runs the same one); the change carries the new form
    castArgs(h, i, a) { a.ch = i === 2 ? (h.form ? 0 : 1) : h.form ? 1 : 0; },
    flags: (h) => (h.form ? 1 : 0),
    applyFlags(h, f) { setForm(h, f & 1); },
    viewKey: (h) => h.form,
    rateK: (h) => (h.form === 1 ? 0.66 : 1),
    // everything the druid deals (seeds, claws, skills, the world tree) is trimmed a touch, on request
    // ('야생의 가죽' sharpens the claws)
    dealtK: (h, t, o) => DRS.dealt * (h.form === 1 && o.source === 'melee' ? 1 + 0.06 * cv(h, 'drHide') : 1),
    // the bear takes 25% less, and its armour counts as `bearArmor` more than the druid's own
    takenK: (h) => {
      if (h.form !== 1) return 1;
      const a = h.stats.armor, b = DRS.bearArmor + 3 * cv(h, 'drHide');
      return (0.75 * (30 + a)) / (30 + a + b);
    },
    cdK: (h, i) => (i === 2 && cv(h, 'drAvatar') ? 0.5 : 1),
    onHitK(h, t, dealt, crit, killed, o) { if (o.source === 'bolt' && h.form !== 1 && !killed) slow(t, 0.25, 1.2); },
    reset(h) { setForm(h, 0); },
    ultStart(h) {
      const s = h.stats, x = R1(h.x), z = R1(h.z);
      G.Net.vis('ultFx', 'druid', x, z, h.key);
      G.Net.vis('drTree', uid(h), x, z, 9, 8, h.key);
      C.forEachTarget(x, z, 9, (t) => { C.damage(t, 75 * s.dmgMult, { source: 'ult', by: h }); if (t.isBoss) slow(t, 0.5, 2); else if (t.rootFor) t.rootFor(2); });
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      const wood = skin(h, 0x7a5a3a, { roughness: 0.9 }), leaf = skin(h, 0x5aa84a, { roughness: 0.8, side: THREE.DoubleSide });
      // antlers, a crown of leaves, a mantle and a staff with a glowing seed
      for (const sx of [-1, 1]) {
        const a1 = add(new THREE.CylinderGeometry(0.025, 0.04, 0.55, 5), wood, sx * 0.16, 2.12, 0.02);
        a1.rotation.z = sx * -0.55;
        const a2 = add(new THREE.CylinderGeometry(0.02, 0.03, 0.3, 5), wood, sx * 0.3, 2.3, 0.02);
        a2.rotation.z = sx * 0.3;
        const a3 = add(new THREE.CylinderGeometry(0.018, 0.025, 0.26, 5), wood, sx * 0.38, 2.22, 0.02);
        a3.rotation.z = sx * -1.2;
      }
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU, l = add(new THREE.PlaneGeometry(0.16, 0.26), leaf, Math.cos(a) * 0.24, 1.98, Math.sin(a) * 0.24); l.rotation.set(-0.4, -a, 0); }
      for (const sx of [-1, 1]) { const m = add(new THREE.PlaneGeometry(0.5, 0.36), leaf, sx * 0.34, 1.6, 0.05); m.rotation.set(-1.1, 0, sx * 0.5); }
      add(new THREE.CylinderGeometry(0.035, 0.045, 2.0, 6), wood, 0.55, 1.0, -0.05);
      add(new THREE.SphereGeometry(0.12, 8, 6), M.glow, 0.55, 2.08, -0.05);
      // the bear: shown instead of the person while in bear form
      const fur = skin(h, 0x6a4a32, { roughness: 0.95 }), dark = skin(h, 0x2a1d14, { roughness: 0.9 }), eye = shine(h, 0x9fe86a, 3);
      const b = new THREE.Group();
      const part = (gm, m, x, y, z) => { const me = new THREE.Mesh(gm, m); me.position.set(x, y, z); me.castShadow = true; b.add(me); h.geos.push(gm); return me; };
      part(new THREE.SphereGeometry(0.62, 12, 9).scale(1, 0.85, 1.35), fur, 0, 1.05, 0.05);
      part(new THREE.SphereGeometry(0.5, 12, 9).scale(1.05, 0.95, 1), fur, 0, 1.25, -0.45);
      part(new THREE.SphereGeometry(0.38, 12, 9), fur, 0, 1.45, -0.95);
      part(new THREE.SphereGeometry(0.18, 8, 6).scale(1, 0.85, 1.2), dark, 0, 1.36, -1.28);
      for (const sx of [-1, 1]) {
        part(new THREE.SphereGeometry(0.12, 8, 6), fur, sx * 0.26, 1.78, -0.92);
        part(new THREE.SphereGeometry(0.05, 6, 4), eye, sx * 0.15, 1.53, -1.24);
      }
      h.parts.bearLegs = [];
      for (const [lx, lz] of [[-0.36, -0.55], [0.36, -0.55], [-0.36, 0.5], [0.36, 0.5]]) {
        const l = new THREE.Group();
        l.position.set(lx, 0.72, lz);
        b.add(l);
        const gm = new THREE.CylinderGeometry(0.17, 0.15, 0.72, 8).translate(0, -0.36, 0);
        const me = new THREE.Mesh(gm, fur);
        me.castShadow = true;
        l.add(me);
        h.geos.push(gm);
        h.parts.bearLegs.push(l);
      }
      b.visible = false;
      h.group.add(b);
      h.parts.bear = b;
    },
    anim(h, dt, t) {
      const b = h.parts.bear;
      if (!b) return;
      const bear = h.form === 1;
      b.visible = bear;
      h.body.visible = !bear;
      if (!bear) return;
      const sp = Math.hypot(h.vx, h.vz);
      h.bearWalk = (h.bearWalk || 0) + dt * Math.min(12, sp * 1.4);
      h.parts.bearLegs.forEach((l, i) => { l.rotation.x = sp > 0.8 ? Math.sin(h.bearWalk + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI / 2 : 0)) * 0.5 : 0; });
      b.position.y = sp > 0.8 ? Math.abs(Math.sin(h.bearWalk)) * 0.05 : Math.sin(t * 2) * 0.02;
      // forelegs out and head down in the air; a lean into a charge
      b.rotation.x = U.damp(b.rotation.x, h.leap ? -0.35 : h.chan || h.dashT > 0 ? 0.15 : 0, 10, dt);
    },
    look(h) { if (Math.random() < 0.5) G.FX.P.emit(h.x + U.rand(-1, 1), h.y + U.rand(1.5, 3), h.z + U.rand(-1, 1), U.rand(-0.5, 0.5), -U.rand(0.5, 1.5), U.rand(-0.5, 0.5), 1.2, 0.3, 0.05, 1.4, 2.8, 1.2, 1, 0.3, 0); },
  });
  // (form: the tag the card shows, which form it works for)
  cards('druid', [
    Object.assign(UPD('drHide', '야생의 가죽', 'paw', 'common', 3, (l) => `곰일 때 방어력 <b>+${3 * l}</b>, 곰 발톱 피해 <b>+${6 * l}%</b>`, addStat('drHide', 1)), { form: { t: '곰만', k: 'one' } }),
    Object.assign(UPD('drRoot', '뿌리 깊은 귀환', 'thorn', 'epic', 2, (l) => `사람으로 돌아올 때 덩굴이 <b>${4 + l}m</b>까지 솟아 <b>${(1.2 + 0.5 * l).toFixed(1)}초</b> 묶고, 회복이 <b>${8 + 4 * l}%</b>로 늘어남`, addStat('drRoot', 1)), { form: { t: '곰 → 사람 변신', k: 'one' } }),
    Object.assign(UPD('drAvatar', '자연의 화신', 'worldtree', 'legendary', 1, () => '변신 대기시간 <b>절반</b>, 변신마다 체력 4% 회복, 곰 착지 범위 <b>+1.5m</b>', addStat('drAvatar', 1)), { form: { t: '사람·곰 모두', k: 'both' } }),
  ]);
  // the form itself: every machine runs it (the caster and the host from the cast, the others from
  // the presence flag), so each plays the burst of leaves once
  function setForm(h, f) {
    f = f ? 1 : 0;
    if ((h.form || 0) === f) return;
    h.form = f;
    if (h.chan) h.endChannel(true);
    if (h.alive && h.group && h.group.visible) {
      G.FX.burst(h.x, h.y + 1.2, h.z, { count: 26, color: 0x9fe86a, intensity: 2.4, speed: [3, 8], life: [0.3, 0.6], size: [0.4, 0.04], drag: 2 });
      G.FX.smoke(h.x, h.y + 0.8, h.z, 6, 0x4a5a3a, 1.8, 3);
      if (near(h.x, h.z) > 0.35) G.Audio.play('transform');
    }
    if (h === G.Player) { G.UI.setHero(h); G.Touch.setHero(h); }
  }
  // into the bear: a bound toward the aim and a slam where it lands (the caster picks the spot, the
  // host deals the slam when the bear comes down)
  function bearLeap(h, a) {
    const s = h.stats, x0 = h.x, z0 = h.z, dur = DRS.leapT;
    if (h.drive === 'input') {
      const ang = Math.atan2(h.aimZ - h.z, h.aimX - h.x), d = Math.min(DRS.leap, U.dist(h.x, h.z, h.aimX, h.aimZ));
      const p = freeSpot(x0 + Math.cos(ang) * d, z0 + Math.sin(ang) * d, 0.6);
      a.x = p.x; a.z = p.z;
      h.facing = ang;
      h.leap = { x0, z0, x1: p.x, z1: p.z, t: 0, dur };
      h.invuln = Math.max(h.invuln, dur + 0.2);
    }
    const x1 = a.x, z1 = a.z;
    setForm(h, 1);
    if (shows(h)) vb(h, 'drLeap', R1(x0), R1(z0), R1(x1), R1(z1), R2(dur), h.key);
    if (!h.auth) return;
    if (cv(h, 'drAvatar')) h.heal(s.maxHp * 0.04, true);
    G.Enemies.later(dur, () => {
      const st = DRS.stun + extra(s) * 0.6;
      C.forEachTarget(x1, z1, slamR(h), (t) => {
        const [kx, kz] = outward(t, x1, z1);
        C.damage(t, DRS.slam * s.dmgMult, { kx, kz, knock: 10, source: 'skill', by: h });
        stun(t, st);
      });
    });
  }
  // back into the person: a spring away from the aim, and the spot it leaves bursts with vines
  function bloomBack(h, a) {
    const s = h.stats;
    if (h.drive === 'input') {
      a.x = h.x; a.z = h.z;
      const ang = Math.atan2(h.aimZ - h.z, h.aimX - h.x) + Math.PI;
      const [x1, z1] = reach(h.x, h.z, ang, DRS.hop, 0.5), len = U.dist(h.x, h.z, x1, z1);
      if (len > 0.3) { h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) }; h.dashT = len / 46; }
      h.invuln = Math.max(h.invuln, 0.35);
    }
    const x0 = a.x, z0 = a.z, L = cv(h, 'drRoot'), R = rootR(h);
    setForm(h, 0);
    if (shows(h)) vb(h, 'drBloom', R1(x0), R1(z0), R1(R));
    if (!h.auth) return;
    const rt = DRS.root + extra(s) + 0.5 * L, heal = DRS.heal + 0.04 * L, self = cv(h, 'drAvatar') ? 0.04 : 0;
    C.forEachTarget(x0, z0, R, (t) => {
      C.damage(t, DRS.vine * s.dmgMult, { source: 'skill', by: h });
      if (t.isBoss) slow(t, 0.5, rt); else if (t.rootFor) t.rootFor(rt);
    });
    for (const o of HS.list) if (o.alive && (o === h || U.dist2(o.x, o.z, x0, z0) < DRS.healR * DRS.healR)) o.heal(o.stats.maxHp * (heal + (o === h ? self : 0)), false, h);
  }
  function vineLine(h, a) {
    const s = h.stats, ang = a.ang, w = 2.4 * (0.85 + 0.15 * s.lanceWidth), x0 = h.x, z0 = h.z;
    h.facing = ang;
    if (shows(h)) vb(h, 'drVines', R1(x0), R1(z0), R2(ang), R1(w));
    if (!h.auth) return;
    G.Enemies.later(0.2, () => C.line(x0, z0, ang, 14, w, (t) => {
      C.damage(t, DRS.vines * s.lanceMult * s.dmgMult, { source: 'skill', by: h });
      if (t.isBoss) slow(t, 0.5, 1.8); else if (t.rootFor) t.rootFor(1.8);
    }));
  }
  function bearRush(h, a) {
    const s = h.stats, ang = a.ang, x0 = h.x, z0 = h.z;
    const [x1, z1] = h.drive === 'input' ? reach(x0, z0, ang, 7, 0.55) : [a.x, a.z];
    a.x = x1; a.z = z1;
    const len = Math.max(0.5, U.dist(x0, z0, x1, z1));
    if (h.drive === 'input') { h.facing = ang; h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) }; h.dashT = Math.max(0.05, len / 46); h.invuln = Math.max(h.invuln, h.dashT + 0.15); }
    if (shows(h)) vb(h, 'drRush', R1(x0), R1(z0), R1(x1), R1(z1));
    if (!h.auth) return;
    C.line(x0, z0, ang, len + 1, 3, (t) => {
      C.damage(t, DRS.rush * s.lanceMult * s.dmgMult, { kx: Math.cos(ang), kz: Math.sin(ang), knock: 8, source: 'skill', by: h });
      if (t.applyStatus) t.applyStatus('burn', DRS.rushBleed * s.lanceMult, 3);
    });
  }
  function grove(h) {
    const s = h.stats, r = 5 * s.meteorRadius, x = h.x, z = h.z;
    if (shows(h)) vb(h, 'zoneFx', 'grove', R1(x), R1(z), R1(r), 6);
    if (!h.auth) return;
    CL.zones.push({ x, z, r, t: 6, every: 0.5, tick: 0.2, by: h, fn(zn) {
      for (const o of HS.list) if (o.alive && U.dist2(o.x, o.z, zn.x, zn.z) < zn.r * zn.r) o.heal(3 * s.meteorMult, true, h);
      C.forEachTarget(zn.x, zn.z, zn.r, (t) => { C.damage(t, DRS.grove * s.meteorMult * s.dmgMult, { canCrit: false, source: 'zone', by: h }); slow(t, 0.3, 0.7); });
    } });
  }
  function bearQuake(h) {
    const s = h.stats, r = 5 * s.meteorRadius;
    if (shows(h)) vb(h, 'drQuake', R1(h.x), R1(h.z), R1(r), h.key);
    if (!h.auth) return;
    C.forEachTarget(h.x, h.z, r, (t) => { const [kx, kz] = outward(t, h.x, h.z); C.damage(t, DRS.quake * s.meteorMult * s.dmgMult, { kx, kz, knock: 8, source: 'skill', by: h }); stun(t, 1); });
    // everything near wants the bear now
    for (const e of G.Enemies.list) if (e.alive && !e.isBoss && U.dist2(e.x, e.z, h.x, h.z) < 64) { e.target = h; e.tgT = 2.5; }
  }
  V.drVines = (x, z, a, w) => {
    w = U.clamp(+w || 2.4, 1, 6);
    G.FX.telegraph({ shape: 'rect', x, z, angle: a, length: 14, width: w, dur: 0.2, color: 0x7adf4a, k: 1.6 });
    for (let i = 0; i < 9; i++) {
      later(0.2 + i * 0.025, () => {
        const d = 1 + (i / 8) * 13, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = hy(px, pz);
        G.FX.burst(px, py + 0.4, pz, { count: 7, color: 0x6ad84a, intensity: 2, spread: 'up', speed: [3, 7], life: [0.3, 0.6], size: [0.35, 0.03] });
        G.FX.gibs(px, py + 0.3, pz, 0x3a6a2a, 2, 0.18, 4);
      });
    }
    G.Audio.play('vine');
  };
  V.drRush = (x0, z0, x1, z1) => {
    const a = Math.atan2(z1 - z0, x1 - x0), len = Math.max(0.5, U.dist(x0, z0, x1, z1)), y = hy(x0, z0) + 1;
    for (let k = -1; k <= 1; k++) G.FX.beam(x0 - Math.sin(a) * k * 0.45, y, z0 + Math.cos(a) * k * 0.45, a, len, 0.25, 0xe8c890, 0.35);
    G.FX.smoke(x0, y - 0.6, z0, 6, 0x6a5a48, 1.6, 3);
    G.Audio.play('roar');
  };
  V.drQuake = (x, z, r, key) => {
    r = U.clamp(+r || 5, 1, 12);
    const y = hy(x, z);
    G.FX.explosion(x, y, z, r * 0.8, 0xb89060, 0.5 * near(x, z));
    G.FX.gibs(x, y + 0.4, z, 0x6a5a48, 14, 0.35, 10);
    G.FX.ring(x, y + 0.3, z, 0.5, 8, 0.5, 0xffd890, 2.4);
    G.Audio.play('slam'); G.Audio.play('roar');
    if (mine(key)) G.Render.shake(0.45);
  };
  // the bound into the bear: leaves spray where it springs from, a warning ring where it will land,
  // and the landing itself (on every machine, when the bear comes down)
  V.drLeap = (x0, z0, x1, z1, dur, key) => {
    dur = U.clamp(+dur || 0.45, 0.1, 1);
    const y0 = hy(x0, z0);
    G.FX.burst(x0, y0 + 0.6, z0, { count: 16, color: 0x9fe86a, intensity: 2.2, spread: 'up', speed: [3, 7], life: [0.3, 0.6], size: [0.35, 0.03] });
    const R = slamR(ownerOf(key));
    G.FX.telegraph({ shape: 'circle', x: x1, z: z1, r: R, dur, color: 0xd8b070, k: 1.4 });
    G.Audio.play('roar');
    later(dur, () => {
      const y = hy(x1, z1);
      G.FX.explosion(x1, y, z1, R * 0.8, 0xb89060, 0.4 * near(x1, z1));
      G.FX.gibs(x1, y + 0.4, z1, 0x6a5a48, 12, 0.3, 9);
      G.FX.ring(x1, y + 0.3, z1, 0.5, R, 0.4, 0xffd890, 2.4);
      if (near(x1, z1) > 0.3) G.Audio.play('slam');
      if (mine(key)) G.Render.shake(0.4);
    });
  };
  // the bear scattering into leaves: vines burst up in a ring where it stood, and a green bloom of light
  V.drBloom = (x, z, r) => {
    r = U.clamp(+r || 4, 1, 10);
    const y = hy(x, z);
    G.FX.burst(x, y + 1, z, { count: 34, color: 0x9fe86a, intensity: 2.4, spread: 'ring', speed: [4, 9], life: [0.35, 0.7], size: [0.4, 0.04], drag: 2 });
    G.FX.ring(x, y + 0.2, z, 0.5, r, 0.45, 0x7adf4a, 2.4);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU, d = r * 0.7, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      later(0.04 * (i % 3), () => {
        G.FX.burst(px, hy(px, pz) + 0.3, pz, { count: 6, color: 0x6ad84a, intensity: 2, spread: 'up', speed: [3, 7], life: [0.3, 0.6], size: [0.35, 0.03] });
        G.FX.gibs(px, hy(px, pz) + 0.3, pz, 0x3a6a2a, 2, 0.18, 4);
      });
    }
    G.FX.pillar(x, z, 0xd8ff9a, 30, 6);
    G.Audio.play('vine');
  };
  // the world tree; every second its thorn roots strike two areas (`r` m) for `dmg` each
  const DRT = (CL.DRT = { r: 2.5, dmg: 22 });
  SUM.tree = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const bark = mat('trBark', () => std(0x6a4a32, { metalness: 0, roughness: 0.95 }));
      const leaves = mat('trLeaf', () => std(0x4a9a3a, { metalness: 0, roughness: 0.8 }));
      const leaves2 = mat('trLeaf2', () => std(0x6ac84a, { metalness: 0, roughness: 0.8 }));
      const fruit = mat('trFruit', () => glowM(0xd8ff9a, 3));
      addM(g, geo('trTrunk', () => new THREE.CylinderGeometry(0.55, 1.1, 6, 9).translate(0, 3, 0)), bark);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU, br = addM(g, geo('trBranch', () => new THREE.CylinderGeometry(0.15, 0.32, 3, 6).translate(0, 1.5, 0)), bark, Math.cos(a) * 0.3, 4.6, Math.sin(a) * 0.3);
        br.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
      }
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU, r = i % 2 ? 2.4 : 1.6;
        addM(g, geo('trCanopy', () => new THREE.IcosahedronGeometry(1.7, 0)), i % 2 ? leaves : leaves2, Math.cos(a) * r, 6.6 + (i % 3) * 0.5, Math.sin(a) * r);
      }
      addM(g, geo('trTop', () => new THREE.IcosahedronGeometry(2.1, 0)), leaves2, 0, 8, 0);
      for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU + 0.3; addM(g, geo('trFruitG', () => new THREE.SphereGeometry(0.2, 8, 6)), fruit, Math.cos(a) * 2.6, 6.2 + (i % 2) * 0.8, Math.sin(a) * 2.6, false); }
      // roots running out over the ground
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU, rt = addM(g, geo('trRoot', () => new THREE.ConeGeometry(0.32, 4.2, 5).rotateZ(-Math.PI / 2).translate(2.1, 0, 0)), bark, Math.cos(a) * 0.6, 0.15, Math.sin(a) * 0.6);
        rt.rotation.y = -a;
      }
      s.ring = addM(g, geo('dmEdge', () => new THREE.RingGeometry(0.95, 1, 72).rotateX(-Math.PI / 2)), ownMat(s, addMat(0x9fe86a, 1.8, 0.6)), 0, 0.12, 0, false);
      s.ring.scale.setScalar(s.r);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.buff = 1.15; s.slowK = 0.6; s.tick = 0.3; s.thorn = 0.8;
      G.FX.explosion(s.x, s.y, s.z, 5, 0x9fe86a, 0.5 * near(s.x, s.z));
      G.FX.gibs(s.x, s.y + 0.5, s.z, 0x5a4a32, 18, 0.35, 12);
      G.FX.pillar(s.x, s.z, 0xd8ff9a, 90, 14);
      G.Audio.play('treeGrow');
      if (mine(s.owner)) G.Render.shake(0.5);
    },
    update(s, dt, t, o, idle) {
      const up = U.easeOutBack(Math.min(1, s.t / 1.0)), down = s.t > s.dur - 0.6 ? Math.max(0.01, (s.dur - s.t) / 0.6) : 1;
      s.mesh.scale.setScalar(Math.max(0.01, 1.15 * up * down));
      s.mesh.rotation.z = Math.sin(t * 0.8) * 0.015;
      s.ring.scale.setScalar(s.r / Math.max(0.01, s.mesh.scale.x));
      s.ring.material.opacity = (0.4 + Math.sin(t * 3) * 0.15) * down;
      if (Math.random() < 0.8) {
        const a = Math.random() * TAU, rr = Math.sqrt(Math.random()) * s.r * 0.9;
        G.FX.P.emit(s.x + Math.cos(a) * rr, s.y + U.rand(5, 9), s.z + Math.sin(a) * rr, U.rand(-0.6, 0.6), -U.rand(0.8, 1.6), U.rand(-0.6, 0.6), 2.2, 0.3, 0.12, 1.2, 2.6, 1, 1, 0.2, 0);
      }
      if (!G.auth() || down < 1) return;
      const st = o.stats;
      s.tick -= dt;
      if (s.tick <= 0) {
        s.tick = 0.5;
        for (const h of HS.list) if (h.alive && U.dist2(h.x, h.z, s.x, s.z) < s.r * s.r) h.heal(h.stats.maxHp * 0.01, true, o);
      }
      // every second thorn roots burst up at the two thickest knots of enemies under the tree,
      // piercing everything within `DRT.r` m of each (a lone enemy takes both)
      s.thorn -= dt;
      if (s.thorn > 0 || idle) return;
      s.thorn = 1;
      const list = [], rr = DRT.r * DRT.r, spots = [];
      C.forEachTarget(s.x, s.z, s.r, (q) => list.push(q));
      if (!list.length) return;
      for (let k = 0; k < 2; k++) {
        let best = null, bn = -1;
        for (const q of list) {
          if (spots.some((p) => U.dist2(p.x, p.z, q.x, q.z) < rr)) continue;
          let n = 0;
          for (const e of list) if (U.dist2(e.x, e.z, q.x, q.z) < rr) n++;
          if (n > bn) { bn = n; best = q; }
        }
        spots.push(best ? { x: best.x, z: best.z } : spots[0]);
      }
      for (const p of spots) {
        G.Net.vis('drRoot', R1(p.x), R1(p.z), R1(DRT.r));
        C.forEachTarget(p.x, p.z, DRT.r, (q) => C.damage(q, DRT.dmg * st.dmgMult, { source: 'ult', by: o, knock: 3, kx: q.x - p.x, kz: q.z - p.z }));
      }
    },
    end(s) {
      dropAll(s);
      if (s.t > 1) G.FX.burst(s.x, s.y + 4, s.z, { count: 50, color: 0x9fe86a, intensity: 2.2, speed: [3, 9], life: [0.5, 1], size: [0.45, 0.05], drag: 2 });
    },
  };
  V.drTree = (id, x, z, r, dur, key) => { CL.addSummon('tree', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, r: U.clamp(+r || 9, 3, 14), dur: U.clamp(+dur || 8, 1, 12) }); };
  // a knot of thorn roots bursting up: a ring of the ground they hold, and spikes all over it
  V.drRoot = (x, z, r) => {
    r = U.clamp(+r || DRT.r, 1, 6);
    const y = hy(x, z);
    G.FX.ring(x, y + 0.2, z, 0.3, r, 0.35, 0x9fe86a, 2.2);
    G.FX.burst(x, y + 0.3, z, { count: 18, color: 0x8a6a42, intensity: 1.8, spread: 'ring', speed: [4, 9], life: [0.2, 0.45], size: [0.4, 0.03] });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.random() * 0.8, d = r * (0.25 + Math.random() * 0.6), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, py = hy(px, pz);
      G.FX.lightning(px, py - 0.2, pz, px, py + 1.6 + Math.random() * 0.9, pz, 0x9fe86a, 0.28, 0.25, 0.1);
      G.FX.gibs(px, py + 0.2, pz, 0x5a4a32, 2, 0.2, 5);
    }
    if (near(x, z) > 0.4) G.Audio.play('vine');
  };

  // ======================================================================
  // 14. blademaster: momentum, and the edge
  // ======================================================================
  // HOLD: whatever a cut catches stands still until the blade is sheathed, and this long after.
  // R: how far each cut runs past the middle; W: how wide it cuts (BUILD 66: 4.5 and 2.2 left most
  // of a crowd standing between the star's arms)
  const BM = { T0: 0.08, STEP: 0.16, R: 5.5, W: 2.8, HOLD: 0.9 };
  BM.SHEATH = BM.T0 + 3 * BM.STEP + 0.45;
  const BM_BIG = { dmgK: 1.5, rK: 1.15, arcK: 1.25, knockK: 2.2, color: 0xffffff, sfx: 'unsheathe' };
  // 질풍참: one cut down the whole line at once. Its damage (it was a flying blade of 32: weak, and its
  // hit was narrower than the aim line), how far its middle reaches to each side (plus the target's
  // own size), how long it is; '검풍''s little one off the big third swing (shorter, 16).
  // The user tried a flying crescent ("왜 새야"), a flying straight blade and this, picked this, and
  // asked for it to feel like a quick cut rather than a laser: a thin edge races down the line in a
  // blink (`race`), and a beat later (`beat`) whatever stood on it is seen cut and takes the blow.
  // `hold`: how long the blademaster stands still after the cut ("살짝 뜸 들이게": walking on at once
  // looked wrong)
  const BMW = (CL.BMW = { dmg: 80, hr: 1.0, len: 18, knock: 6, small: 16, smallLen: 8, race: 0.06, beat: 0.1, hold: 0.35 });
  CL.TIMERS.push('cutT');
  def({
    id: 'blademaster', tier: 3, name: '검성', role: '기세를 타고 베어 넘기는 검객', emblem: 'katana', css: '#f0a050', energy: 0xffb060, ultDur: 1.4, orb: false,
    resource: { max: 10, name: '기세' },
    trait: { name: '기세', desc: '칼이 적을 벨 때마다 기세 +1(최대 10), 기세 하나당 주는 피해 +2.5%. 맞으면 기세가 절반으로 줄고, 4초 동안 베지 못하면 조금씩 식습니다. 세 번째 휘두름마다 크게 벱니다.' },
    basic: { name: '태도', icon: 'katana', desc: '앞쪽을 베는 근접 공격. 세 번째 휘두름은 더 넓고 강한 큰 베기(×1.5)', melee: { r: 3.3, arc: 1.35 }, knock: 4, sfx: 'swing', color: 0xffd8a0 },
    stats(s) { s.maxHp = 120; s.armor += 2; s.speed *= 1.06; s.dmg = 22; s.fireRate = 2.5; s.crit += 0.06; },
    skills: [
      { name: '발도', icon: 'iai', kind: 'charge', cd: 7, chargeTime: 0.8, line: (ch, s) => ({ len: (5 + 7 * ch) * (0.9 + 0.1 * s.lanceWidth), w: 2.6 }),
        desc: '칼집에 손을 얹고 모았다가 떼면 조준한 쪽으로 최대 12m를 번개처럼 가르며 지나감(그동안 무적). 끝까지 모으면 반드시 치명타',
        up: '발도 피해 <b>+45%</b>, 거리 <b>+20%</b>',
        use(h, a) {
          const s = h.stats, ang = a.ang, ch = U.clamp(a.ch || 0, 0, 1), x0 = h.x, z0 = h.z;
          let x1 = a.x, z1 = a.z;
          if (h.drive === 'input') { [x1, z1] = reach(x0, z0, ang, (5 + 7 * ch) * (0.9 + 0.1 * s.lanceWidth), 0.55); a.x = x1; a.z = z1; }
          const len = Math.max(0.5, U.dist(x0, z0, x1, z1));
          if (h.drive === 'input') { h.facing = ang; h.dashDir = { x: Math.cos(ang), z: Math.sin(ang) }; h.dashT = Math.max(0.05, len / 46); h.invuln = Math.max(h.invuln, h.dashT + 0.25); }
          if (shows(h)) vb(h, 'bmDraw', R1(x0), R1(z0), R1(x1), R1(z1), ch > 0.95 ? 1 : 0, h.key);
          if (!h.auth) return;
          G.Enemies.later(0.1, () => C.line(x0, z0, ang, len + 0.8, 2.4, (t) => C.damage(t, (30 + 60 * ch) * s.lanceMult * s.dmgMult, { crit: ch > 0.95, kx: -Math.sin(ang), kz: Math.cos(ang), knock: 5, source: 'skill', by: h })));
        } },
      { name: '반격 자세', icon: 'parry', kind: 'self', cd: 7,
        desc: '0.6초 동안 칼을 세워 어느 쪽에서 오는 공격이든 받아넘김. 막아 내면 둘레 4.5m를 베어 반격하고(1초 기절) 기세 +3, 발도 대기시간이 바로 돌아옴',
        up: '반격 자세 대기시간 <b>-15%</b>, 자세 <b>+0.2초</b>',
        use(h) {
          h.parryT = 0.6 + extra(h.stats) * 0.4;
          if (shows(h)) vb(h, 'bmGuard', R1(h.x), R1(h.z), h.key);
        } },
      { name: '질풍참', icon: 'windblade', kind: 'aim', cd: 8, range: 18, line: (ch, s, h) => ({ len: BMW.len, w: 2 * (BMW.hr * s.meteorRadius * (1 + 0.03 * ((h && h.res) || 0)) + 0.45) }),
        desc: '칼을 크게 휘둘러 조준한 쪽 18m를 한 번에 베어 가름: 그 선 위의 모든 적이 한꺼번에 베이고, 기세가 많을수록 넓고 아파짐',
        up: '질풍참 피해 <b>+40%</b>, 크기 <b>+15%</b>',
        use(h, a) {
          h.facing = a.ang;
          const c = cutLine(h, a.ang, false);
          if (shows(h)) vb(h, 'bmCut', R1(c.x0), R1(c.z0), R2(a.ang), R1(c.len), R2(c.hr), 0, h.key);
          if (h.auth) cutHit(h, c, false);
        } },
    ],
    ult: { name: '삼연 일섬', icon: 'triple', desc: '눈에 보이지 않는 속도로 조준한 곳을 세 방향에서 가로지르며 벰(그동안 무적): 세 일섬이 한가운데서 별 모양으로 겹쳐 그 자리의 적은 세 번 모두 맞고, 마지막 일섬은 반드시 치명타. 베인 적은 칼을 거둘 때까지 그 자리에 멈춰 섬. 별 한가운데에 내려서며 칼을 거두는 순간 베인 적 모두에게 한 번 더 피해를 주고 0.9초 더 묶어 두며, 가장 강한 적에게는 반드시 치명타인 마무리 일격. 기세가 많을수록 강함' },
    dealtK: (h) => 1 + 0.025 * (h.res || 0),
    // every third swing is the big one ('검풍': and it cuts a short line ahead as well; every machine
    // swings, so each draws it and the host deals it)
    swingMod(h) {
      h.combo = ((h.combo || 0) + 1) % 3; h.swingN = (h.swingN || 0) + 1;
      if (h.combo !== 0) return null;
      if (cv(h, 'bmWind')) {
        const c = cutLine(h, Math.atan2(h.aimZ - h.z, h.aimX - h.x), true);
        cutFx(c.x0, c.z0, c.a, c.len, c.hr, true, h.key);
        if (h.auth) cutHit(h, c, true);
      }
      return BM_BIG;
    },
    // ('연속 발도': the draw comes back sooner, and skills build more momentum; '흔들림 없는 마음': it
    // keeps longer before cooling)
    cdK: (h, i) => (i === 1 ? 1 - 0.15 * cv(h, 'bmChain') : 1),
    onHitK(h, t, dealt, crit, killed, o) {
      const calm = 4 + cv(h, 'bmCalm');
      if (o.source === 'melee') { if (h.gainSwing !== h.swingN) { h.gainSwing = h.swingN; CL.gain(h, 1); h.calmT = calm; } }
      else if (o.source === 'skill' && G.Game.time - (h.skGainT || 0) > 0.4) { h.skGainT = G.Game.time; CL.gain(h, 2 + cv(h, 'bmChain')); h.calmT = calm; }
    },
    tick(h, dt) {
      h.calmT = (h.calmT || 0) - dt;
      if (h.calmT > 0 || !(h.res > 0)) return;
      h.coolT = (h.coolT || 0) - dt;
      if (h.coolT <= 0) { h.coolT = 0.8; h.res = Math.max(0, h.res - 1); }
    },
    // the parry, and what a real hit does to momentum
    onTaken(h, amount, sx, sz) {
      if (h.parryT > 0) {
        h.parryT = 0; h.invuln = Math.max(h.invuln, 0.5);
        const s = h.stats;
        G.Net.vis('bmParry', R1(h.x), R1(h.z), h.key);
        C.forEachTarget(h.x, h.z, 4.5, (t) => { const [kx, kz] = outward(t, h.x, h.z); C.damage(t, 80 * s.dmgMult, { kx, kz, knock: 10, source: 'skill', by: h }); stun(t, 1); });
        CL.gain(h, 3); h.calmT = 4 + cv(h, 'bmCalm');
        return true;
      }
      // a real hit halves it ('흔들림 없는 마음': takes 35%, then 20%)
      if (h.res > 0) h.res = Math.floor(h.res * (0.5 + 0.15 * cv(h, 'bmCalm')));
      return false;
    },
    // a moment held after 질풍참 (cutT): the feet stay planted, so it doesn't look like the cut was
    // thrown on the run (a dash still breaks out of it)
    moveK: (h) => (h.cutT > 0 ? 0 : 1),
    immune: (h) => h.ultT > 0,
    hidden: (h) => h.hideT > 0,
    // three cuts that all cross the aimed spot, 60° apart like an asterisk: the first runs in from
    // where the blademaster stands, then it flickers BM.R round to the start of each next one.
    // Whatever stands in the middle takes all three (pts: start and end of each cut)
    ultStart(h) {
      const s = h.stats, p = ultSpot(h, 8, 2.5), a0 = Math.atan2(p.z - h.z, p.x - h.x), out = (a) => reach(p.x, p.z, a, BM.R, 0.55);
      const segs = [[h.x, h.z, ...out(a0)]];
      for (const k of [1, 2]) { const a = a0 + k * (TAU / 3); segs.push([...out(a + Math.PI), ...out(a)]); }
      const pts = segs.flat().map(R1);
      G.Net.vis('ultFx', 'blademaster', pts[0], pts[1], h.key);
      G.Net.vis('bmTriple', pts, h.key);
      const hit = new Set();
      for (let i = 0; i < 3; i++) {
        const at = BM.T0 + (i + 1) * BM.STEP;
        G.Enemies.later(at, () => {
          const ax = pts[i * 4], az = pts[i * 4 + 1], bx = pts[i * 4 + 2], bz = pts[i * 4 + 3], a = Math.atan2(bz - az, bx - ax), len = Math.max(0.5, U.dist(ax, az, bx, bz));
          // (it doesn't know it has been cut yet: it stands where it is until the blade goes home)
          C.line(ax, az, a, len + 0.8, BM.W, (t) => { hit.add(t); C.damage(t, 85 * s.dmgMult, { crit: i === 2, kx: -Math.sin(a), kz: Math.cos(a), knock: 6, source: 'ult', by: h }); stun(t, BM.SHEATH - at + BM.HOLD); });
        });
      }
      G.Enemies.later(BM.SHEATH, () => {
        let n = 0;
        for (const t of hit) {
          if (!t.alive) continue;
          if (n++ < 12) G.Net.vis('bmSever', R1(t.x), R1(t.z));
          C.damage(t, 40 * s.dmgMult, { source: 'ult', cls: 'crit', by: h });
        }
        // the last word: the strongest left standing where the three cuts cross takes a sure critical
        // blow (a single target is what this ultimate is for; a crowd already took the cuts)
        const best = strongest(p.x, p.z, 2.5);
        if (best && best.alive) {
          G.Net.vis('bmFinal', R1(best.x), R1(best.z));
          C.damage(best, 110 * s.dmgMult, { crit: true, source: 'ult', by: h });
        }
      });
    },
    ultTick(h) { h.ultTick = 1; },
    model(h, add, M) {
      // a topknot, a sash, the scabbard at the hip and the blade in hand
      add(new THREE.SphereGeometry(0.11, 8, 6), M.dark, 0, 2.06, 0.12);
      add(new THREE.CylinderGeometry(0.04, 0.06, 0.18, 6), M.dark, 0, 2.0, 0.2).rotation.x = 1.1;
      add(new THREE.TorusGeometry(0.33, 0.06, 6, 16), M.cape, 0, 1.12, 0).rotation.x = Math.PI / 2;
      const sc = add(new THREE.CylinderGeometry(0.045, 0.04, 1.05, 6), M.dark, -0.38, 1.0, 0.1);
      sc.rotation.set(1.25, 0, 0.25);
      const blade = new THREE.Group();
      blade.position.set(0.5, 1.05, -0.1);
      h.body.add(blade);
      const bg = new THREE.BoxGeometry(0.035, 0.07, 1.15).translate(0, 0, -0.62), hg = new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6).rotateX(Math.PI / 2).translate(0, 0, 0.1), gg = new THREE.CylinderGeometry(0.08, 0.08, 0.03, 10).rotateX(Math.PI / 2);
      for (const [gm, m] of [[bg, M.steel], [hg, M.dark], [gg, M.gold]]) { const me = new THREE.Mesh(gm, m); me.castShadow = true; blade.add(me); h.geos.push(gm); }
      blade.rotation.x = -0.4;
      h.parts.blade = blade;
    },
    anim(h, dt, t) {
      const b = h.parts.blade;
      if (!b) return;
      // the guard: blade upright before the body; otherwise low and ready
      // (after 질풍참 the blade stays swept across, level, until the pause is over)
      const guard = h.parryT > 0, big = h.combo === 0 && (h.swingN || 0) > 0, follow = h.cutT > 0;
      b.rotation.x = U.damp(b.rotation.x, guard ? 1.45 : follow ? 0.1 : -0.4, 18, dt);
      b.rotation.y = U.damp(b.rotation.y, guard ? 0.9 : follow ? -1.3 : 0, 18, dt);
      if (follow) h.body.position.y = Math.sin(t * 2.2) * 0.025; // standing, not walking, while held
      b.scale.setScalar(U.damp(b.scale.x, big ? 1.12 : 1, 8, dt));
      if (guard && Math.random() < 0.5) G.FX.trail(h.x + Math.cos(h.facing) * 0.6, h.y + 1.5, h.z + Math.sin(h.facing) * 0.6, 0xffe0b0, 0.5, 0.2, 2.4);
      if ((h.res || 0) >= 7 && Math.random() < 0.25) G.FX.trail(h.x + U.rand(-0.4, 0.4), h.y + U.rand(0.5, 2), h.z + U.rand(-0.4, 0.4), 0xffb060, 0.35, 0.35, 2.2);
    },
    look(h) { if (h.hideT > 0) return; if (Math.random() < 0.5) G.FX.trail(h.x + U.rand(-0.5, 0.5), h.y + U.rand(0.5, 2), h.z + U.rand(-0.5, 0.5), 0xffd8a0, 0.4, 0.4, 2.2); },
  });
  cards('blademaster', [
    UPD('bmCalm', '흔들림 없는 마음', 'parry', 'common', 2, (l) => `맞아도 기세가 절반 대신 <b>${50 - 15 * l}%</b>만 줄고, 기세가 식기 시작하는 시간 <b>+${l}초</b>`, addStat('bmCalm', 1)),
    UPD('bmChain', '연속 발도', 'iai', 'epic', 2, (l) => `발도 대기시간 <b>-${15 * l}%</b>, 스킬로 벨 때 기세 <b>+${l}</b> 더`, addStat('bmChain', 1)),
    UPD('bmWind', '검풍', 'windblade', 'legendary', 1, () => '세 번째 큰 베기마다 앞쪽 8m를 <b>한 번 더 베어 가름</b>(피해 <b>16</b>, 기세만큼 강해짐)', addStat('bmWind', 1)),
  ]);
  // ---- 질풍참: the line, the blow (host), the look (every machine) ----
  // where a cut runs: from just ahead of the blademaster down the aim, up to a wall, and how far it
  // reaches to each side (more with momentum). small: '검풍''s short one off the big third swing
  function cutLine(h, a, small) {
    const s = h.stats, k = 1 + 0.03 * U.clamp(h.res || 0, 0, 10), hr = (small ? 0.6 : BMW.hr * s.meteorRadius) * k;
    const x0 = h.x + Math.cos(a) * 0.6, z0 = h.z + Math.sin(a) * 0.6, [x1, z1] = reach(x0, z0, a, small ? BMW.smallLen : BMW.len, 0.3);
    return { x0, z0, a, len: Math.max(1, U.dist(x0, z0, x1, z1)), hr, k };
  }
  // the blow lands a beat after the edge has run, with the cut marks
  function cutHit(h, c, small) {
    const s = h.stats, dmg = (small ? BMW.small : BMW.dmg) * s.meteorMult * s.dmgMult * c.k;
    G.Enemies.later(BMW.beat, () => C.line(c.x0, c.z0, c.a, c.len, 2 * c.hr, (t) =>
      C.damage(t, dmg, { kx: Math.cos(c.a), kz: Math.sin(c.a), knock: small ? 4 : BMW.knock, source: small ? 'melee' : 'skill', by: h })));
  }
  // what a cut looks like: the sword's sweep in front, a hair-thin edge racing down the line in a blink
  // (short pieces one after another, each gone almost at once), and a beat later a slash across
  // whatever stood on it. (No broad glowing band: that read as a laser.)
  function cutFx(x0, z0, a, len, hr, small, key) {
    const h = ownerOf(key), y = hy(x0, z0) + 1.1, ca = Math.cos(a), sa = Math.sin(a), N = small ? 2 : 4;
    if (h && !small) {
      K.swingFx(h, a, 3.4, 1.1, (h.swingSide = -(h.swingSide || 1)), 0xfff0d0, false);
      // the feet plant at once (a slide of half a metre into the stance looked like skidding)
      h.cutT = BMW.hold;
      if (h.drive === 'input' && !(h.dashT > 0)) { h.vx *= 0.15; h.vz *= 0.15; }
    }
    for (let i = 0; i < N; i++) {
      later((BMW.race * i) / N, () => {
        const L = len / N, sx = x0 + ca * L * i, sz = z0 + sa * L * i;
        G.FX.beam(sx, y, sz, a, L, small ? 0.1 : 0.16, 0xffffff, 0.14);
        G.FX.beam(sx, y - 0.02, sz, a, L, small ? 0.3 : 0.5, 0xffc070, 0.09);
      });
    }
    G.Audio.play(small ? 'swing' : 'unsheathe');
    later(BMW.beat, () => {
      // (worked out from this machine's own view of the monsters: it is only the look)
      const on = (t) => {
        const r = t.r || 0.5, px = t.x - x0, pz = t.z - z0, al = px * ca + pz * sa;
        return al > -r && al < len + r && Math.abs(px * sa - pz * ca) < hr + r;
      };
      let n = 0;
      for (const e of G.Enemies.list) if (e.alive && n < 12 && on(e)) { n++; slashMark(e.x, e.z, a, small); }
      for (const t of G.Bosses.targets) if (t.alive && on(t)) { n++; slashMark(t.x, t.z, a, small); break; }
      if (!n) return;
      G.Audio.play('cut');
      if (!small && mine(key)) { G.Render.shake(0.25); G.Game.hitstop(0.04); }
    });
  }
  // a cut across one enemy: a short white slash at a slant to the line, and sparks
  function slashMark(x, z, a, small) {
    const y = hy(x, z) + 1.2, b = a + 0.85, L = small ? 1.6 : 2.4;
    G.FX.beam(x - (Math.cos(b) * L) / 2, y, z - (Math.sin(b) * L) / 2, b, L, small ? 0.08 : 0.12, 0xffffff, 0.18);
    G.FX.burst(x, y, z, { count: small ? 5 : 10, color: 0xfff0d0, intensity: 3, speed: [3, 8], life: [0.1, 0.22], size: [0.35, 0.02] });
  }
  V.bmCut = (x0, z0, a, len, hr, small, key) => cutFx(+x0 || 0, +z0 || 0, +a || 0, U.clamp(+len || BMW.len, 1, 20), U.clamp(+hr || 1, 0.2, 4), !!+small, key);
  V.bmDraw = (x0, z0, x1, z1, full, key) => {
    const a = Math.atan2(z1 - z0, x1 - x0), len = Math.max(0.5, U.dist(x0, z0, x1, z1)), y = hy(x0, z0) + 1.1;
    G.FX.beam(x0, y, z0, a, len, full ? 0.9 : 0.55, full ? 0xffffff : 0xffd8a0, 0.35);
    for (let i = 0; i < 10; i++) { const q = i / 10; G.FX.trail(U.lerp(x0, x1, q), y + 0.2, U.lerp(z0, z1, q), 0xffb060, 0.7, 0.3, 2.4); }
    later(0.1, () => { G.FX.burst(x1, hy(x1, z1) + 1, z1, { count: full ? 26 : 14, color: 0xfff0d0, intensity: 3, speed: [4, 10], life: [0.15, 0.3], size: [0.4, 0.02] }); G.Audio.play(full ? 'iai' : 'unsheathe'); });
    if (mine(key) && full) { G.Render.shake(0.3); G.Game.hitstop(0.05); }
  };
  V.bmGuard = (x, z, key) => { G.FX.ring(x, hy(x, z) + 0.3, z, 0.4, 2.2, 0.3, 0xffe0b0, 2.4); G.Audio.play('shieldUp'); };
  V.bmParry = (x, z, key) => {
    const y = hy(x, z);
    G.FX.burst(x, y + 1.3, z, { count: 30, color: 0xfff0c0, intensity: 3.2, speed: [5, 12], life: [0.12, 0.3], size: [0.4, 0.02] });
    G.FX.ring(x, y + 0.4, z, 0.5, 4.8, 0.35, 0xffd890, 3);
    G.Render.flash(x, y + 1.5, z, 0xffe0b0, 90, 0.25, 16);
    G.Audio.play('parry'); G.Audio.play('cut');
    const h = ownerOf(key);
    if (h && h.drive === 'input') {
      h.cd.s1 = 0;
      if (h === G.Player) { G.UI.toast('받아넘김: 발도 준비 완료', 'gold', 1.4); G.Render.shake(0.25); G.Game.hitstop(0.06); }
    }
  };
  // ---- 삼연 일섬: how it looks (every machine; the damage is the host's, in ultStart) ----
  // 2026-12-14 "검성 궁극기를 좀 더 화려하게" (damage and timing untouched): three blades of light drawn
  // across the air, a gold afterimage of the blademaster left along each, the world held in ink while
  // they run (G.Render.ink), a glint swelling where they cross, and when the blade goes home every cut
  // bursts at once and the colour floods back
  const BMX = { draw: 0.07, ghosts: 3, ghostLife: 0.42, ink: 0.85, roll: 0.42 };
  // a blade of light: a long thin lens, pointed at both ends and bowed a little, drawn on from its start
  // (uHead), a white core in a gold edge (uHot: the burst at the sheath)
  const SLASH_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const SLASH_FRAG = `uniform vec3 uCore, uEdge; uniform float uHead, uAlpha, uHot; varying vec2 vUv;
    void main() {
      if (vUv.x > uHead) discard;
      float v = abs(vUv.y * 2.0 - 1.0), core = smoothstep(0.6, 0.0, v);
      float tip = smoothstep(0.1, 0.0, uHead - vUv.x) * (1.0 - step(0.999, uHead));
      vec3 col = mix(uEdge, uCore, core) * (1.0 + uHot * 1.4 + tip * 2.2);
      gl_FragColor = vec4(col, smoothstep(1.0, 0.2, v) * uAlpha);
    }`;
  const lensGeo = () => geo('bmLens', () => {
    const N = 40, pos = [], uv = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N, hw = 0.5 * Math.pow(Math.sin(Math.PI * u), 0.7), bow = 0.22 * Math.sin(Math.PI * u);
      pos.push(u, 0, bow - hw, u, 0, bow + hw); uv.push(u, 0, u, 1);
      if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  });
  // the glint where the cuts cross: a four-pointed flare (drawn once)
  let glintTex = null;
  function glintMap() {
    if (glintTex) return glintTex;
    const S = 256, cv2 = document.createElement('canvas');
    cv2.width = cv2.height = S;
    const x = cv2.getContext('2d'), m = S / 2;
    const rg = x.createRadialGradient(m, m, 0, m, m, m);
    rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(0.08, 'rgba(255,246,220,0.85)'); rg.addColorStop(0.3, 'rgba(255,200,120,0.18)'); rg.addColorStop(1, 'rgba(255,170,80,0)');
    x.fillStyle = rg; x.fillRect(0, 0, S, S);
    x.globalCompositeOperation = 'lighter';
    for (const [w, l, a] of [[5, m, 0], [5, m, Math.PI / 2], [2.5, m * 0.55, Math.PI / 4], [2.5, m * 0.55, -Math.PI / 4]]) {
      x.save(); x.translate(m, m); x.rotate(a);
      const lg = x.createLinearGradient(-l, 0, l, 0);
      lg.addColorStop(0, 'rgba(255,220,160,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,220,160,0)');
      x.fillStyle = lg;
      x.beginPath(); x.moveTo(-l, 0); x.lineTo(0, -w); x.lineTo(l, 0); x.lineTo(0, w); x.closePath(); x.fill();
      x.restore();
    }
    glintTex = new THREE.CanvasTexture(cv2);
    glintTex.colorSpace = THREE.SRGBColorSpace;
    return glintTex;
  }
  // a gold afterimage of the blademaster: its own figure, blade and all, leaning into the cut. Lit at
  // its rims only (a plain glow piled its parts into a blob of light)
  const GHOST_VERT = `varying vec3 vN, vV; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
  const GHOST_FRAG = `uniform vec3 uColor; uniform float opacity; varying vec3 vN, vV;
    void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float a = (0.12 + 0.88 * pow(f, 2.2)) * opacity; gl_FragColor = vec4(uColor, a); }`;
  function ghostOf(s, h) {
    const g = new THREE.Group(), b = h.body.clone(true), m = ownMat(s, new THREE.ShaderMaterial({ uniforms: { uColor: { value: U.hdr(0xffc070, 2.6) }, opacity: { value: 0 } },
      vertexShader: GHOST_VERT, fragmentShader: GHOST_FRAG, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    const lights = [];
    b.traverse((o) => { if (o.isLight) lights.push(o); else if (o.isMesh) { o.material = m; o.castShadow = false; } });
    for (const l of lights) l.parent.remove(l);
    b.visible = true; b.position.set(0, 0, 0); b.rotation.set(0.38, 0, 0); b.scale.set(0.96, 1, 1.3);
    g.add(b); g.visible = false; g.userData.m = m;
    return g;
  }
  SUM.bmStar = {
    make(s) {
      const g = (s.mesh = new THREE.Group()), p = s.p, h = ownerOf(s.owner);
      s.cx = (p[4] + p[6]) / 2; s.cz = (p[5] + p[7]) / 2; s.gy = hy(s.cx, s.cz);
      s.cuts = [];
      for (let i = 0; i < 3; i++) {
        const ax = p[i * 4], az = p[i * 4 + 1], bx = p[i * 4 + 2], bz = p[i * 4 + 3], a = Math.atan2(bz - az, bx - ax), len = Math.max(0.5, U.dist(ax, az, bx, bz));
        const big = i === 2, piv = new THREE.Group();
        piv.position.set(ax, hy(ax, az) + 1.1, az); piv.rotation.y = -a;
        const mt = ownMat(s, new THREE.ShaderMaterial({ uniforms: { uCore: { value: U.hdr(0xffffff, big ? 3.4 : 2.8) }, uEdge: { value: U.hdr(big ? 0xffd27a : 0xffb060, 2.2) }, uHead: { value: 0 }, uAlpha: { value: 0 }, uHot: { value: 0 } },
          vertexShader: SLASH_VERT, fragmentShader: SLASH_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
        const me = new THREE.Mesh(lensGeo(), mt);
        me.rotation.x = (i % 2 ? -1 : 1) * BMX.roll; me.scale.set(len, 1, 0.01); me.renderOrder = 7; me.frustumCulled = false;
        piv.add(me); g.add(piv);
        const ghosts = [];
        if (h && h.body) for (let k = 0; k < BMX.ghosts; k++) {
          const gh = ghostOf(s, h), u = (k + 0.7) / (BMX.ghosts + 0.4), gx = U.lerp(ax, bx, u), gz = U.lerp(az, bz, u);
          gh.position.set(gx, hy(gx, gz), gz); face(gh, a);
          g.add(gh); ghosts.push({ g: gh, at: BM.T0 + i * BM.STEP + (BMX.draw * k) / BMX.ghosts });
        }
        s.cuts.push({ ax, az, bx, bz, a, len, big, mt, me, ghosts, at: BM.T0 + i * BM.STEP, drawn: false });
      }
      s.glintM = ownMat(s, new THREE.MeshBasicMaterial({ map: glintMap(), color: U.hdr(0xfff0d8, 2.4), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.glint = new THREE.Mesh(geo('bmGlint', () => new THREE.PlaneGeometry(1, 1)), s.glintM);
      s.glint.position.set(s.cx, s.gy + 1.2, s.cz); s.glint.renderOrder = 8; s.glint.frustumCulled = false;
      g.add(s.glint);
      scene().add(g);
      s.k = mine(s.owner) ? 1 : 0.5 * near(s.cx, s.cz);
      // the draw: the blademaster is gone in a puff of gold
      const o = h || { x: p[0], z: p[1] }, oy = hy(o.x, o.z);
      G.FX.burst(o.x, oy + 1, o.z, { count: 22, color: 0xffd8a0, intensity: 3, speed: [3, 9], life: [0.15, 0.35], size: [0.45, 0.02], drag: 4 });
      G.FX.ring(o.x, oy + 0.2, o.z, 0.3, 2.4, 0.25, 0xffe0b0, 3);
    },
    update(s, dt) {
      const t = s.t, SH = BM.SHEATH, after = t - SH;
      // the held moment (it lets go at the sheath)
      if (t < SH) G.Render.ink(BMX.ink * s.k);
      for (const c of s.cuts) {
        const ct = t - c.at, u = c.mt.uniforms;
        if (ct < 0) continue;
        if (!c.drawn) {
          c.drawn = true;
          G.Audio.play('swordAir', { pitch: c.big ? 0.85 : 1 + 0.08 * s.cuts.indexOf(c) });
          for (let k = 0; k <= 8; k++) { const q = k / 8; G.FX.trail(U.lerp(c.ax, c.bx, q), hy(c.ax, c.az) + 1.1, U.lerp(c.az, c.bz, q), 0xffb060, 0.9, 0.35, 2.4); }
          later(BMX.draw, () => G.FX.burst(c.bx, hy(c.bx, c.bz) + 1.1, c.bz, { count: 16, color: 0xfff0d0, intensity: 3, speed: [4, 11], life: [0.12, 0.28], size: [0.42, 0.02] }));
        }
        u.uHead.value = Math.min(1, ct / BMX.draw);
        // a broad stroke as it is drawn, then a hairline of light hanging in the air until the sheath
        const w0 = c.big ? 1.8 : 1.35, w1 = c.big ? 0.34 : 0.26;
        let w = U.lerp(w0, w1, U.clamp((ct - BMX.draw) / 0.18, 0, 1)), al = 0.95 + 0.05 * Math.sin(t * 60 + c.at * 9);
        if (after > 0) { w = w1 + (2.6 - w1) * Math.min(1, after / 0.07); al = Math.max(0, 1 - after / 0.34); u.uHot.value = Math.max(0, 1 - after / 0.3); }
        else u.uHot.value = 0.25 * U.clamp((t - 0.45) / (SH - 0.45), 0, 1);
        c.me.scale.z = Math.max(0.01, w); u.uAlpha.value = al;
        for (const gh of c.ghosts) {
          const gt = t - gh.at;
          gh.g.visible = gt >= 0 && gt < BMX.ghostLife;
          if (gh.g.visible) gh.g.userData.m.uniforms.opacity.value = 0.9 * Math.pow(1 - gt / BMX.ghostLife, 1.3);
        }
      }
      // where the three cross: a glint that swells while the moment holds, and goes off at the sheath
      const cam = G.Render.camera;
      s.glint.quaternion.copy(cam.quaternion);
      s.glint.rotateZ(t * 0.8);
      let gs = 0, ga = 0;
      if (t >= s.cuts[2].at && after < 0) { const k = (t - s.cuts[2].at) / (SH - s.cuts[2].at); gs = 1.2 + 2.2 * k + 0.25 * Math.sin(t * 40); ga = 0.5 + 0.5 * k; }
      else if (after >= 0) { gs = 3.4 + 5.5 * Math.min(1, after / 0.1); ga = 0.85 * Math.max(0, 1 - after / 0.22); }
      s.glint.scale.setScalar(Math.max(0.01, gs)); s.glintM.opacity = ga;
      // the air stands still: motes hanging where they are until the sheath
      if (after < 0 && t > 0.1) for (let k = 0; k < 3; k++) {
        const r = Math.sqrt(Math.random()) * 7, an = Math.random() * TAU, x = s.cx + Math.cos(an) * r, z = s.cz + Math.sin(an) * r;
        G.FX.P.emit(x, hy(x, z) + U.rand(0.3, 2.6), z, 0, 0, 0, Math.min(0.7, SH - t + 0.02), 0.13, 0.13, 2.4, 2.2, 1.8, 0.8, 0, 0);
      }
      if (!s.hush && t >= SH - 0.44) { s.hush = true; G.Audio.play('swordHush'); }
      if (!s.burst && after >= 0) { s.burst = true; this.burst(s); }
    },
    // the blade goes home: every cut bursts along its length, a white wave runs out, gold falls
    burst(s) {
      const x = s.cx, z = s.cz, y = s.gy;
      for (const c of s.cuts) {
        const px = -Math.sin(c.a), pz = Math.cos(c.a), cy = hy(c.ax, c.az) + 1.1;
        for (let k = 0; k <= 7; k++) {
          const q = k / 7, bx = U.lerp(c.ax, c.bx, q), bz = U.lerp(c.az, c.bz, q);
          for (const sd of [1, -1]) G.FX.burst(bx, cy, bz, { count: 4, color: k % 2 ? 0xfff0d0 : 0xffc070, intensity: 3.2, speed: [6, 14], life: [0.18, 0.4], size: [0.42, 0.02], dir: { x: px * sd, y: 0.25, z: pz * sd }, cone: 0.35, drag: 3 });
        }
      }
      for (let k = 0; k < 46; k++) {
        const r = Math.sqrt(Math.random()) * 5.5, an = Math.random() * TAU;
        G.FX.P.emit(x + Math.cos(an) * r, y + U.rand(1.2, 3.4), z + Math.sin(an) * r, U.rand(-0.6, 0.6), U.rand(0.2, 1), U.rand(-0.6, 0.6), U.rand(1.1, 1.9), 0.26, 0.04, 3, 2.2, 1, 0.95, 1.6, 1.3);
      }
      G.FX.ring(x, y + 0.3, z, 0.5, 8.5, 0.45, 0xffffff, 3);
      later(0.07, () => G.FX.ring(x, y + 0.2, z, 0.4, 5.8, 0.4, 0xffc070, 3));
      // a streak of light across the screen through the crossing
      const cam = G.Render.camera, rx = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion), ra = Math.atan2(rx.z, rx.x), L = 30;
      G.FX.beam(x - Math.cos(ra) * L / 2, y + 1.3, z - Math.sin(ra) * L / 2, ra, L, 0.1, 0xffffff, 0.26);
      G.FX.beam(x - Math.cos(ra) * L * 0.35, y + 1.3, z - Math.sin(ra) * L * 0.35, ra, L * 0.7, 0.7, 0xffc070, 0.16);
      G.Render.screenFlash(0.2 * s.k);
    },
    end(s) { dropAll(s); },
  };
  V.bmTriple = (pts, key) => {
    if (!Array.isArray(pts) || pts.length < 12) return;
    const p = pts.slice(0, 12).map((v) => +v || 0), h = ownerOf(key);
    if (h) h.hideT = BM.T0 + 3 * BM.STEP + 0.05;
    G.Audio.play('iai');
    if (h) CL.addSummon('bmStar', { owner: String(key), p, x: p[0], z: p[1], dur: BM.SHEATH + 0.6 });
    for (let i = 0; i < 3; i++) {
      later(BM.T0 + i * BM.STEP, () => {
        const ax = p[i * 4], az = p[i * 4 + 1], bx = p[i * 4 + 2], bz = p[i * 4 + 3], a = Math.atan2(bz - az, bx - ax), y = hy(ax, az) + 1.1;
        // the flicker round the rim from the last cut's end to this one's start
        if (i > 0) for (let k = 0; k < 5; k++) { const q = k / 5; G.FX.trail(U.lerp(p[i * 4 - 2], ax, q), y, U.lerp(p[i * 4 - 1], az, q), 0xffe0b0, 0.5, 0.2, 1.6); }
        G.Audio.play('unsheathe');
        // its own player's copy is carried along the cuts
        if (h && h.drive === 'input' && h.alive) { h.x = bx; h.z = bz; h.vx = h.vz = 0; h.facing = a; }
      });
    }
    later(BM.SHEATH, () => {
      // it comes down where the three cuts cross (the second cut's middle), blade going home
      const q = freeSpot((p[4] + p[6]) / 2, (p[5] + p[7]) / 2, 0.6), x = q.x, z = q.z, y = hy(x, z);
      if (h && h.drive === 'input' && h.alive) { h.x = x; h.z = z; h.vx = h.vz = 0; }
      for (let k = 0; k < 6; k++) { const f = k / 6; G.FX.trail(U.lerp(p[10], x, f), y + 1.1, U.lerp(p[11], z, f), 0xffe0b0, 0.5, 0.2, 1.6); }
      G.FX.ring(x, y + 0.4, z, 0.3, 3, 0.3, 0xffe0b0, 3);
      G.Render.flash(x, y + 1.5, z, 0xffffff, 160, 0.4, 22);
      G.Audio.play('sheathe');
      if (mine(key)) { G.Render.shake(0.55); G.Game.hitstop(0.09); }
    });
  };
  // each enemy the cuts caught, cut open as the blade goes home
  V.bmSever = (x, z) => {
    const y = hy(x, z) + 1.2;
    G.FX.burst(x, y, z, { count: 16, color: 0xffffff, intensity: 3.2, speed: [4, 10], life: [0.12, 0.3], size: [0.45, 0.02] });
    G.FX.beam(x - 1.3, y, z - 1.3, Math.PI / 4, 2.6, 0.32, 0xffe0b0, 0.28);
    G.FX.ring(x, y - 1, z, 0.2, 1.5, 0.28, 0xffd890, 2.6);
  };
  // the finishing blow at the crossing: a big white X cut through one enemy, and a column of light
  V.bmFinal = (x, z) => {
    const y = hy(x, z) + 1.2, L = 5;
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      G.FX.beam(x - Math.cos(a) * L / 2, y, z - Math.sin(a) * L / 2, a, L, 1, 0xffffff, 0.4);
      G.FX.beam(x - Math.cos(a) * L * 0.6, y - 0.02, z - Math.sin(a) * L * 0.6, a, L * 1.2, 2.2, 0xffb060, 0.22);
    }
    G.FX.burst(x, y, z, { count: 44, color: 0xfff0d0, intensity: 3.4, speed: [6, 16], life: [0.2, 0.5], size: [0.55, 0.03] });
    G.FX.pillar(x, z, 0xffe8c0, 30, 8);
    G.FX.ring(x, y - 0.9, z, 0.3, 3.6, 0.38, 0xffe0b0, 3);
    G.Render.flash(x, y + 0.5, z, 0xffffff, 180, 0.4, 24);
    G.Audio.play('iai'); G.Audio.play('crit');
    if (near(x, z) > 0.4) G.Render.shake(0.4);
  };

  // ======================================================================
  // 15. bard: the whole party fights to its song
  // ======================================================================
  const SONGS = [
    { name: '전진의 노래', color: 0xff8a7a, desc: '공격 속도 +18%' },
    { name: '치유의 노래', color: 0x7aff9a, desc: '초당 체력 2 회복' },
    { name: '바람의 노래', color: 0x7ac8ff, desc: '이동 속도 +15%, 스킬 대기시간 20% 빨리 돎' },
  ];
  const SONG_AURA = [{ rate: 1.18 }, null, { move: 1.15, cd: 1.2 }], SYM_AURA = { rate: 1.18, move: 1.15, cd: 1.2 };
  // two songs at once ('앙코르'): ENCORE[now][before]
  const mergeAura = (a, b) => (!a ? b : !b ? a : { rate: (a.rate || 1) * (b.rate || 1), move: (a.move || 1) * (b.move || 1), cd: (a.cd || 1) * (b.cd || 1) });
  const ENCORE = [0, 1, 2].map((a) => [0, 1, 2].map((b) => mergeAura(SONG_AURA[a], SONG_AURA[b])));
  const BD_R = 10, BELL_R = 6;
  const bdShot = SONGS.map((sg) => ({ color: sg.color }));
  // within reach of a bard's song: near the bard ('울림' reaches further), or near one of its bells
  function inSong(o, h) {
    const R = (o.ultT > 0 ? 12 : BD_R) + 2 * cv(o, 'bdRange');
    if (U.dist2(o.x, o.z, h.x, h.z) < R * R) return true;
    for (const s of CL.summons) if (s.kind === 'bell' && s.owner === o.key && !s.dead && U.dist2(s.x, s.z, h.x, h.z) < BELL_R * BELL_R) return true;
    return false;
  }
  def({
    id: 'bard', tier: 2, name: '음유시인', role: '노래로 모두를 북돋는 지원가', emblem: 'lute', css: '#f59ad2', energy: 0xff9ad8, ultDur: 7,
    trait: { name: '공명', desc: '지금 부르는 노래가 10m 안의 모든 동료(자신 포함)에게 닿습니다. 전진의 노래: 공격 속도 +18% / 치유의 노래: 초당 체력 2 회복 / 바람의 노래: 이동 속도 +15%, 스킬 대기시간 20% 빨리 돎.' },
    basic: { name: '음표', icon: 'notes', desc: '맞으면 다음 적에게 한 번 튕겨 가는 음표(지금 노래의 색)', spread: 0.1, sfx: 'note' },
    // (the note was 13.5: with a few cards it cleared the fastest of all, 9.7 s, the innate bounce
    // doubling every bolt card)
    stats(s) { s.maxHp = 100; s.dmg = 12.5; s.fireRate = 3.0; s.projSpeed = 28; s.projLife = 0.75; s.projSize = 1.0; s.ricochet += 1; },
    skills: [
      { name: '불협화음', icon: 'discord', kind: 'aim', cd: 6, range: 8, line: (ch, s) => ({ len: 8 * (0.9 + 0.1 * s.lanceWidth), w: 6 }),
        desc: '조준한 쪽 부채꼴(8m)로 귀를 찢는 불협화음: 피해를 주고 멀리 밀쳐 내며 2초 동안 40% 느리게 함',
        up: '불협화음 피해 <b>+45%</b>, 거리 <b>+20%</b>',
        use(h, a) {
          const s = h.stats, ang = a.ang, R = 8 * (0.9 + 0.1 * s.lanceWidth);
          h.facing = ang;
          if (shows(h)) vb(h, 'bdDiscord', R1(h.x), R1(h.z), R2(ang), R1(R));
          if (!h.auth) return;
          C.forEachTarget(h.x, h.z, R, (t) => {
            if (!inCone(h, t, ang, 0.65)) return;
            const [kx, kz] = outward(t, h.x, h.z);
            C.damage(t, 50 * s.lanceMult * s.dmgMult, { kx, kz, knock: 12, source: 'skill', by: h });
            slow(t, 0.4, 2);
          });
        } },
      { name: '노래 바꾸기', icon: 'notes', kind: 'self', cd: 1.5,
        desc: '전진 → 치유 → 바람의 노래 차례로 바꿔 부름',
        up: '노래 바꾸기 대기시간 <b>-15%</b>, 바꿀 때 주변 동료 <b>1초</b> 가속',
        view: (h) => BD_VIEW[h.song || 0],
        use(h, a) {
          const sg = Math.round(U.clamp(a.ch || 0, 0, 1) * 2) % 3;
          h.song = sg;
          if (shows(h)) vb(h, 'bdSong', R1(h.x), R1(h.z), sg, h.key);
          if (!h.auth) return;
          const k = extra(h.stats) * 2;
          if (k > 0) G.Net.vis('chHaste', R1(k), ...HS.list.filter((o) => o.alive && U.dist2(o.x, o.z, h.x, h.z) < BD_R * BD_R).map((o) => o.key));
        } },
      { name: '메아리 종', icon: 'bell', kind: 'place', cd: 12, range: 14, tap: 'feet', ring: (s) => 4.5 * s.meteorRadius,
        desc: '정한 자리에 6초 동안 울리는 종을 세움: 1.2초마다 울려 4.5m 안의 적에게 피해를 주고, 종 둘레 6m 안의 동료에게도 지금의 노래가 닿음. 종은 최대 2',
        up: '종 피해 <b>+40%</b>, 범위 <b>+15%</b>',
        use(h, a) { const p = freeSpot(a.x, a.z, 0.6); if (shows(h)) vb(h, 'bdBell', sid(h, 3, a.q), R1(p.x), R1(p.z), R1(4.5 * h.stats.meteorRadius), 6 + 2 * cv(h, 'bdBell'), h.key); } },
    ],
    ult: { name: '교향곡', icon: 'symphony', desc: '7초 동안 음표 여덟 개가 곁을 돌며 세 노래를 한꺼번에 부름(12m 안의 동료가 셋 모두 받음). 1.2초마다 크레센도가 터져 9m 안의 적에게 피해를 주고 밀쳐 내며, 마지막엔 가장 큰 화음이 11m를 휩씀' },
    castArgs(h, i, a) { if (i === 2) a.ch = (((h.song || 0) + 1) % 3) / 2; },
    flags: (h) => (h.song || 0) & 3,
    applyFlags(h, f) { const sg = f & 3; if (sg <= 2 && sg !== h.song) { h.song = sg; if (h === G.Player) { G.UI.setHero(h); G.Touch.setHero(h); } } },
    viewKey: (h) => h.song || 0,
    fireMod: (h) => bdShot[h.song || 0],
    // the songs reach every hero near (this bard included); for a while after a change '앙코르' keeps
    // the song before it going too
    aura(o, h) {
      if (!inSong(o, h)) return null;
      if (o.ultT > 0) return SYM_AURA;
      const sg = o.song || 0;
      return o.encoreT > 0 && o.prevSong !== sg ? ENCORE[sg][o.prevSong || 0] : SONG_AURA[sg];
    },
    // the healing song (and the symphony, and an encore of it) mends whoever hears it, on the host
    tick(h, dt) {
      if (h.song !== 1 && !(h.ultT > 0) && !(h.encoreT > 0 && h.prevSong === 1)) return;
      h.songT = (h.songT || 0) - dt;
      if (h.songT > 0) return;
      h.songT = 0.5;
      for (const o of HS.list) if (o.alive && inSong(h, o)) o.heal(1, true, h);
    },
    healUlt: 0.02,
    ultStart(h) {
      G.Net.vis('ultFx', 'bard', R1(h.x), R1(h.z), h.key);
      G.Net.vis('bdSym', uid(h), 7, h.key);
      h.ultTick = 1.2;
    },
    ultTick(h) {
      h.ultTick = 1.2;
      const s = h.stats, last = h.ultT < 1.25;
      G.Net.vis('bdPulse', R1(h.x), R1(h.z), last ? 1 : 0, h.key);
      C.forEachTarget(h.x, h.z, last ? 11 : 9, (t) => { const [kx, kz] = outward(t, h.x, h.z); C.damage(t, (last ? 140 : 52) * s.dmgMult, { kx, kz, knock: last ? 16 : 8, source: 'ult', by: h }); });
    },
    model(h, add, M) {
      const felt = skin(h, 0x7a3a5a, { roughness: 0.85 }), wood = skin(h, 0xb07a4a, { roughness: 0.6 }), plume = skin(h, 0xffe0f0, { roughness: 0.7, side: THREE.DoubleSide });
      // a broad feathered hat
      add(new THREE.CylinderGeometry(0.5, 0.5, 0.04, 18), felt, 0, 1.98, 0);
      add(new THREE.CylinderGeometry(0.22, 0.27, 0.24, 12), felt, 0, 2.1, 0);
      const f = add(new THREE.PlaneGeometry(0.16, 0.62), plume, 0.2, 2.3, 0.1);
      f.rotation.set(0.3, 0.3, -0.5);
      // the lute, slung across the front
      const lute = new THREE.Group();
      lute.position.set(0.1, 1.15, -0.32);
      lute.rotation.set(0.25, 0, 0.75);
      h.body.add(lute);
      const bg = new THREE.SphereGeometry(0.26, 12, 8, 0, TAU, 0, Math.PI / 2).rotateX(Math.PI / 2).scale(1, 1.25, 0.6), ng = new THREE.BoxGeometry(0.07, 0.62, 0.05).translate(0, 0.55, 0), hg = new THREE.CircleGeometry(0.06, 10).rotateY(Math.PI);
      for (const [gm, m, z] of [[bg, wood, 0], [ng, wood, -0.02], [hg, M.dark, -0.006]]) { const me = new THREE.Mesh(gm, m); me.position.z = z; me.castShadow = true; lute.add(me); h.geos.push(gm); }
      h.parts.lute = lute;
      // the song's note, floating over the shoulder in its colour
      const ng2 = new THREE.SphereGeometry(0.09, 8, 6);
      h.geos.push(ng2);
      h.parts.noteM = new THREE.MeshBasicMaterial({ color: U.hdr(SONGS[0].color, 2.6) });
      h.geos.push(h.parts.noteM);
      const note = new THREE.Mesh(ng2, h.parts.noteM);
      h.group.add(note);
      h.parts.note = note;
    },
    anim(h, dt, t) {
      const n = h.parts.note;
      if (!n) return;
      const sg = h.ultT > 0 ? Math.floor(t * 3) % 3 : h.song || 0;
      if (h.parts.noteSong !== sg) { h.parts.noteSong = sg; h.parts.noteM.color.copy(U.hdr(SONGS[sg].color, 2.6)); }
      n.position.set(-0.5 + Math.sin(t * 2) * 0.1, 2.3 + Math.sin(t * 3) * 0.12, 0);
      if (h.parts.lute) h.parts.lute.rotation.z = 0.75 + Math.sin(t * (h.firing ? 18 : 2)) * (h.firing ? 0.06 : 0.02);
      if (Math.random() < 0.06) { const c = SONGS[sg].color; G.FX.trail(h.x + U.rand(-0.6, 0.6), h.y + U.rand(1.6, 2.4), h.z + U.rand(-0.6, 0.6), c, 0.3, 0.6, 2); }
    },
    look() {},
  });
  cards('bard', [
    UPD('bdRange', '울림', 'notes', 'common', 3, (l) => `노래가 <b>${10 + 2 * l}m</b>까지 닿음(교향곡은 ${12 + 2 * l}m)`, addStat('bdRange', 1)),
    UPD('bdBell', '종소리 공명', 'bell', 'epic', 2, (l) => `함께 세울 수 있는 종 <b>${2 + l}개</b>, 종이 <b>${6 + 2 * l}초</b> 동안 울리고 피해 <b>+${50 * l}%</b>`, addStat('bdBell', 1)),
    UPD('bdEncore', '앙코르', 'symphony', 'legendary', 1, () => '노래를 바꾼 뒤 4초 동안 <b>앞의 노래도 함께</b> 울림(두 효과 모두)', addStat('bdEncore', 1)),
  ]);
  const BD_VIEW =SONGS.map((sg, i) => ({ name: '노래 바꾸기 (지금 ' + sg.name + ')', desc: '지금: ' + sg.name + '(' + sg.desc + '). 누르면 ' + SONGS[(i + 1) % 3].name + '로 바꿔 부름' }));
  V.bdDiscord = (x, z, a, R) => {
    R = U.clamp(+R || 8, 2, 14);
    const y = hy(x, z) + 1.2;
    for (let i = 0; i < 4; i++) {
      later(i * 0.05, () => {
        const r = (R * (i + 1)) / 4;
        for (let k = 0; k <= 10; k++) {
          const b = a + (k / 10 - 0.5) * 1.3;
          G.FX.P.emit(x + Math.cos(b) * r, y, z + Math.sin(b) * r, Math.cos(b) * 4, 0, Math.sin(b) * 4, 0.25, 0.55, 0.05, 3, 1.4, 2.6, 1, 2, 0);
        }
      });
    }
    G.Audio.play('discord');
  };
  V.bdSong = (x, z, sg, key) => {
    sg = U.clamp(sg | 0, 0, 2);
    const s = SONGS[sg], y = hy(x, z), h = ownerOf(key);
    G.FX.ring(x, y + 0.3, z, 0.5, BD_R + 2 * cv(h, 'bdRange'), 0.6, s.color, 2.4);
    G.FX.burst(x, y + 1.6, z, { count: 22, color: s.color, intensity: 2.6, spread: 'up', speed: [2, 6], life: [0.4, 0.8], size: [0.4, 0.03], drag: 1.5 });
    G.Audio.play('chord');
    // '앙코르': the song it changed from (the one before in the turn) keeps going for 4 s
    const enc = cv(h, 'bdEncore');
    if (h && enc) { h.prevSong = (sg + 2) % 3; h.encoreT = 4; }
    if (h && h === G.Player) G.UI.toast(s.name + ': ' + s.desc + (enc ? ' (앙코르: ' + SONGS[(sg + 2) % 3].name + ' 4초)' : ''), 'good', 1.6);
  };
  // the echo bell
  SUM.bell = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      const wood = mat('blWood', () => std(0x8a5a3a, { metalness: 0, roughness: 0.8 })), bronze = mat('blBronze', () => std(0xd6a04e, { metalness: 0.85, roughness: 0.3 }));
      for (const sx of [-1, 1]) addM(g, geo('blPost', () => new THREE.BoxGeometry(0.16, 2.6, 0.16).translate(0, 1.3, 0)), wood, sx * 0.8, 0, 0);
      addM(g, geo('blBeam', () => new THREE.BoxGeometry(1.9, 0.18, 0.2)), wood, 0, 2.6, 0);
      s.swing = new THREE.Group();
      s.swing.position.y = 2.5;
      g.add(s.swing);
      addM(s.swing, geo('blBell', () => new THREE.CylinderGeometry(0.28, 0.62, 0.9, 16, 1, true).translate(0, -0.55, 0)), bronze);
      addM(s.swing, geo('blTop', () => new THREE.SphereGeometry(0.29, 12, 8, 0, TAU, 0, Math.PI / 2).translate(0, -0.12, 0)), bronze);
      s.glow = addM(s.swing, geo('blClapper', () => new THREE.SphereGeometry(0.12, 8, 6)), ownMat(s, addMat(0xffffff, 2.6, 1)), 0, -0.95, 0, false);
      s.ringM = addM(g, geo('dmEdge', () => new THREE.RingGeometry(0.95, 1, 72).rotateX(-Math.PI / 2)), ownMat(s, addMat(0xff9ad8, 1.6, 0.4)), 0, 0.1, 0, false);
      s.ringM.scale.setScalar(BELL_R);
      s.y = hy(s.x, s.z);
      g.position.set(s.x, s.y, s.z);
      g.scale.setScalar(0.01);
      scene().add(g);
      s.ring = 0.6;
      // one bard keeps two bells ('종소리 공명' one more a level)
      const own = CL.summons.filter((q) => q.kind === 'bell' && q.owner === s.owner && !q.dead);
      if (own.length >= 2 + cv(ownerOf(s.owner), 'bdBell')) own[0].dead = true;
      G.FX.ring(s.x, s.y + 0.2, s.z, 0.3, 2.5, 0.35, 0xff9ad8, 2.2);
      G.Audio.play('deploy');
    },
    update(s, dt, t, o, idle) {
      s.mesh.scale.setScalar(grow(s, 0.35, 0.4));
      s.ringM.scale.setScalar(BELL_R / Math.max(0.01, s.mesh.scale.x));
      const sg = SONGS[o.song || 0];
      s.glow.material.color.copy(U.hdr(sg.color, 2.6));
      s.ringM.material.color.copy(U.hdr(sg.color, 1.6));
      s.swing.rotation.z = Math.sin(s.t * 9) * 0.35 * Math.max(0, 1 - (s.t % 1.2) * 1.4);
      s.ring -= dt;
      if (s.ring > 0 || idle || s.t < 0.35) return;
      s.ring = 1.2;
      G.FX.ring(s.x, s.y + 0.3, s.z, 0.5, s.r, 0.4, sg.color, 2.6);
      G.FX.burst(s.x, s.y + 2, s.z, { count: 8, color: sg.color, intensity: 2.4, spread: 'ring', speed: [3, 6], life: [0.3, 0.5], size: [0.35, 0.03] });
      if (near(s.x, s.z) > 0.3) G.Audio.play('bell');
      if (!G.auth()) return;
      const st = o.stats;
      C.forEachTarget(s.x, s.z, s.r, (q) => C.damage(q, 10 * (1 + 0.5 * cv(o, 'bdBell')) * st.meteorMult * st.dmgMult, { canCrit: false, source: 'skill', by: o }));
    },
    end(s) { dropAll(s); },
  };
  V.bdBell = (id, x, z, r, dur, key) => { CL.addSummon('bell', { id: String(id), owner: String(key), x: +x || 0, z: +z || 0, r: U.clamp(+r || 4.5, 2, 10), dur: U.clamp(+dur || 8, 1, 14) }); };
  // the symphony: eight notes going round their bard
  SUM.sym = {
    make(s) {
      const g = (s.mesh = new THREE.Group());
      s.notes = [];
      for (let i = 0; i < 8; i++) {
        const sg = SONGS[i % 3], m = ownMat(s, addMat(sg.color, 2.6, 1)), n = new THREE.Group();
        addM(n, geo('syHead', () => new THREE.SphereGeometry(0.22, 10, 8).scale(1.2, 0.9, 0.9)), m, 0, 0, 0, false);
        addM(n, geo('syStem', () => new THREE.BoxGeometry(0.05, 0.75, 0.05).translate(0.24, 0.37, 0)), m, 0, 0, 0, false);
        addM(n, geo('syFlag', () => new THREE.BoxGeometry(0.28, 0.08, 0.05).translate(0.38, 0.7, 0)), m, 0, 0, 0, false);
        g.add(n);
        s.notes.push(n);
      }
      s.floor = addM(g, geo('dmEdge', () => new THREE.RingGeometry(0.95, 1, 72).rotateX(-Math.PI / 2)), ownMat(s, addMat(0xff9ad8, 1.6, 0.5)), 0, 0.1, 0, false);
      s.floor.scale.setScalar(12);
      scene().add(g);
      G.Audio.play('crescendo');
    },
    update(s, dt, t, o) {
      const k = Math.min(1, s.t / 0.4), out = s.t > s.dur - 0.4 ? Math.max(0.01, (s.dur - s.t) / 0.4) : 1;
      s.mesh.position.set(o.x, o.y, o.z);
      for (let i = 0; i < 8; i++) {
        const a = t * 1.4 + (i / 8) * TAU, r = 4 * k;
        const n = s.notes[i];
        n.position.set(Math.cos(a) * r, 1.6 + Math.sin(t * 3 + i) * 0.5, Math.sin(a) * r);
        n.rotation.y = -a;
        n.scale.setScalar(out);
        if (Math.random() < 0.2) G.FX.trail(o.x + n.position.x, o.y + n.position.y, o.z + n.position.z, SONGS[i % 3].color, 0.4, 0.4, 2.4);
      }
      s.floor.material.opacity = 0.35 * out + Math.sin(t * 4) * 0.08;
    },
    end(s) { dropAll(s); },
  };
  V.bdSym = (id, dur, key) => { CL.addSummon('sym', { id: String(id), owner: String(key), x: 0, z: 0, dur: U.clamp(+dur || 7, 1, 10) }); };
  V.bdPulse = (x, z, big, key) => {
    const y = hy(x, z), R = big ? 11 : 9;
    for (let i = 0; i < 3; i++) G.FX.ring(x, y + 0.3 + i * 0.3, z, 0.5, R, 0.45 + i * 0.05, SONGS[i].color, 2.6);
    G.FX.burst(x, y + 1.4, z, { count: big ? 60 : 26, color: 0xffd0f0, intensity: 2.8, spread: 'ring', speed: [6, big ? 18 : 12], life: [0.3, 0.5], size: [0.45, 0.03], drag: 2 });
    G.Audio.play(big ? 'crescendo' : 'chord');
    if (big) { G.Render.flash(x, y + 2, z, 0xff9ad8, 120, 0.4, 24); if (mine(key)) G.Render.shake(0.4); }
  };
})();
