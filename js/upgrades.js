// ============================================================
// SHARDFALL - upgrades: level-up cards (per hero) + soul forge (meta)
// ============================================================
(() => {
  const G = window.G, U = G.U;

  // w = chance (in %) that a card slot draws from that tier. The tier is rolled first and the card
  // inside it second, so a tier stays exactly this rare however many cards it holds.
  const RARITY = {
    common: { w: 69, kr: '일반' },
    rare: { w: 24, kr: '희귀' },
    epic: { w: 6, kr: '영웅' },
    legendary: { w: 1, kr: '전설' },
  };
  const ORDER = ['common', 'rare', 'epic', 'legendary'];

  // apply(stats, newLevel, hero): side effects (heal, ult, score) only run on the authoritative machine
  const D = (id, name, icon, rarity, max, desc, apply) => ({ id, name, icon, rarity, max, desc, apply });
  const defs = [
    D('sharp', '날 선 파편', 'blade', 'common', 8, () => '모든 피해 <b>+12%</b>', (s) => { s.dmgMult += 0.12; }),
    // attack speed compounds (x2.5 at max), so it sits a tier up
    D('rapid', '빠른 손', 'bolt', 'rare', 8, () => '공격 속도 <b>+12%</b>', (s) => { s.fireRate *= 1.12; }),
    D('precision', '정조준', 'target', 'common', 6, () => '치명타 확률 <b>+7%</b>', (s) => { s.crit += 0.07; }),
    D('swift', '가벼운 장화', 'boot', 'common', 5, () => '이동 속도 <b>+8%</b>', (s) => { s.speed *= 1.08; }),
    D('vitality', '튼튼한 심장', 'heart', 'common', 8, () => '최대 체력 <b>+25</b>, 바로 25 회복', (s, l, h) => { s.maxHp += 25; if (h.auth) h.heal(25); }),
    D('magnet', '자석 반지', 'magnet', 'common', 4, () => '줍는 범위 <b>+35%</b>', (s) => { s.pickup *= 1.35; }),
    D('wisdom', '낡은 마법서', 'book', 'common', 5, () => '경험치 <b>+15%</b>', (s) => { s.xpMult += 0.15; }),
    // ('바람 깃', bolt speed and range, is gone: measured, it made a clear 0.4% faster a level)
    D('enlarge', '굵은 결정', 'crystal', 'common', 4, () => '탄 크기 <b>+25%</b>, 피해 <b>+6%</b>', (s) => { s.projSize += 0.25; s.dmgMult += 0.06; }),
    D('armor', '덧댄 갑옷', 'shield', 'common', 5, () => '방어력 <b>+4</b>', (s) => { s.armor += 4; }),
    D('firstaid', '응급 처치', 'cross', 'common', 3, (l) => `체력이 35% 아래로 떨어지면 최대 체력의 <b>${10 + 10 * l}%</b>를 바로 회복 (30초마다 한 번)`, (s) => { s.firstAid += 1; }),
    D('opener', '첫 일격', 'target', 'common', 4, (l) => `체력이 90% 이상 남은 적에게 주는 피해 <b>+${12 * l}%</b>`, (s) => { s.opener += 0.12; }),

    // every extra bolt multiplies all damage and every on-hit effect, so it is an epic
    D('multishot', '세 갈래', 'trident', 'epic', 4, (l, h) => `한 번에 쏘는 탄 <b>+1</b> (지금 ${h ? h.stats.projCount : 1}발)`, (s) => { s.projCount += 1; }),
    D('pierce', '꿰뚫기', 'pierce', 'rare', 3, () => '탄이 적 <b>1명</b>을 더 뚫음', (s) => { s.pierce += 1; }),
    // (crit damage alone did little on a 6% crit chance: 1% a level; now it brings some chance too)
    D('executioner', '처형인', 'skull', 'rare', 4, () => '치명타 확률 <b>+3%</b>, 치명타 피해 <b>+35%</b>', (s) => { s.crit += 0.03; s.critMult += 0.35; }),
    D('resolve', '결의', 'shield', 'rare', 3, (l) => `체력이 50% 이하일 때 받는 피해 <b>-${10 * l}%</b>`, (s) => { s.resolve += 0.1; }),
    D('barrier', '보호막 생성기', 'halo', 'rare', 3, (l) => `10초마다 피해 <b>${10 + 10 * l}</b>을 막는 보호막(5초)`, (s) => { s.barrier += 1; }),
    D('regen', '새싹', 'leaf', 'rare', 4, () => '초당 체력 <b>0.8</b> 회복', (s) => { s.regen += 0.8; }),
    // one only: a second made dashing nearly free
    D('windstep', '두 번 딛기', 'wind', 'rare', 1, () => '질주 <b>+1회</b>, 질주 대기 <b>-10%</b>', (s) => { s.dashCharges += 1; s.dashCd *= 0.9; }),
    D('arcane', '룬 새김', 'rune', 'rare', 4, () => '스킬 대기시간 <b>-10%</b>', (s) => { s.cdMult *= 0.9; }),
    D('ignite', '불씨', 'flame', 'rare', 4, (l) => `맞은 적이 3초 동안 불탐 (초당 <b>${4 + l * 4}</b>)`, (s) => { s.burn += 1; }),
    D('frost', '서리', 'snow', 'rare', 3, (l) => `<b>${20 + l * 10}%</b> 확률로 2초간 40% 둔화`, (s) => { s.frost += 1; }),
    D('seeker', '눈 달린 탄', 'eye', 'rare', 3, () => '탄이 가까운 적을 <b>따라감</b>', (s) => { s.homing += 1; }),
    D('thorns', '가시 덩굴', 'thorns', 'rare', 3, () => '방어력 <b>+3</b>, 맞으면 주변에 반격', (s) => { s.armor += 3; s.thorns += 1; }),
    D('hunter', '사냥꾼', 'crown', 'rare', 3, () => '엘리트·보스에게 피해 <b>+25%</b>', (s) => { s.hunter += 0.25; }),
    D('meteor', '큰 별똥별', 'meteor', 'rare', 3, () => '운석 피해 <b>+40%</b>, 범위 <b>+15%</b>', (s) => { s.meteorMult += 0.4; s.meteorRadius += 0.15; }),
    D('glacial', '얼음 심장', 'ice', 'rare', 3, () => '서리 노바 대기 <b>-15%</b>, 빙결 <b>+0.5초</b>', (s) => { s.novaCdMult *= 0.85; s.freezeDur += 0.5; }),
    D('lance', '창 다루기', 'spear', 'rare', 3, () => '파편 창 피해 <b>+45%</b>, 굵기 <b>+20%</b>', (s) => { s.lanceMult += 0.45; s.lanceWidth += 0.2; }),
    D('overcharge', '과충전', 'battery', 'rare', 3, () => '궁극기가 차는 속도 <b>+20%</b>', (s) => { s.ultGain += 0.2; }),

    D('chain', '번개 사슬', 'chain', 'epic', 4, (l) => `<b>${15 + l * 7}%</b> 확률로 번개가 <b>${2 + l}명</b>에게 튐`, (s) => { s.chain += 1; }),
    D('volatile', '터지는 탄', 'burst', 'epic', 3, (l) => `<b>${12 + l * 8}%</b> 확률로 맞은 자리에서 폭발`, (s) => { s.explode += 1; }),
    D('ricochet', '튕기는 탄', 'ricochet', 'epic', 3, () => '탄이 다른 적에게 <b>1번</b> 더 튕김', (s) => { s.ricochet += 1; }),
    D('blades', '도는 칼날', 'blades', 'epic', 6, (l, h) => `몸 주위를 도는 칼날 <b>+1</b> (지금 ${h ? h.stats.blades : 0}개)`, (s) => { s.blades += 1; }),
    // (the drones shot twice as hard as they used to: they were the weakest epic, 2.7% a level)
    D('drone', '작은 드론', 'drone', 'epic', 3, () => '스스로 쏘는 드론 <b>+1</b>', (s) => { s.drones += 1; }),
    // (it was a 12% chance to heal 3 on a kill: next to nothing)
    D('vampire', '흡혈', 'drop', 'epic', 3, (l) => `적을 처치할 때마다 체력 <b>${l}</b> 회복`, (s) => { s.killHeal += 1; }),
    D('berserk', '광기', 'axe', 'epic', 2, () => '잃은 체력만큼 피해 증가 (최대 <b>+50%</b>)', (s) => { s.berserk += 0.5; }),
    D('blinknova', '착지 충격', 'blink', 'epic', 2, (l) => `질주가 끝난 자리에 충격파: 4.5m 피해 <b>${40 * l}</b>, 1.5초 50% 둔화`, (s) => { s.blinkNova += 1; }),
    D('corpse', '시체 폭발', 'burst', 'epic', 3, (l) => `적이 쓰러질 때 <b>${10 + 10 * l}%</b> 확률로 터져 3m 안의 적에게 피해 30`, (s) => { s.corpse += 1; }),

    D('starheart', '별의 심장', 'star', 'legendary', 1, () => '모든 피해 <b>+30%</b>, 최대 체력 <b>+50</b>', (s, l, h) => { s.dmgMult += 0.3; s.maxHp += 50; if (h.auth) h.heal(50); }),
    D('echo', '메아리', 'echo', 'legendary', 1, () => '<b>30%</b> 확률로 한 번 더 발사', (s) => { s.echo = 0.3; }),
    D('phoenix', '불사조 깃털', 'feather', 'legendary', 1, () => '쓰러지면 <b>한 번</b> 체력 60%로 일어남', (s) => { s.phoenix += 1; }),
    D('chrono', '느린 모래', 'hourglass', 'legendary', 1, () => '주변 7m 적과 적 탄 <b>35%</b> 느려짐', (s) => { s.chrono = 1; }),
    // (its bolts were 35 and one card made a clear a third faster; 26 now)
    D('storm', '폭풍의 눈', 'storm', 'legendary', 1, () => '1.5초마다 주변 적 3명에게 <b>벼락</b>', (s) => { s.storm = 1; }),
    D('avatar', '파편 갑주', 'gem', 'legendary', 1, () => '궁극기 <b>+2초</b>, 궁극기 동안 <b>무적</b>', (s) => { s.avatar = 1; }),
    D('starfall', '유성우', 'meteor', 'legendary', 1, () => '6초마다 적이 가장 많이 모인 곳에 유성 둘이 떨어짐(반지름 3m, 피해 40)', (s) => { s.starfall = 1; }),

    // a melee fighter's own cards, drawn in place of the bolt cards (UP.fits)
    D('sweep', '휩쓸기', 'sweep', 'epic', 4, () => '휘두르는 범위 <b>+25%</b>, 근접 피해 <b>+20%</b>', (s) => { s.sweep += 1; }),
    D('reach', '깊은 내딛기', 'reach', 'common', 4, () => '공격 거리 <b>+7%</b>, 피해 <b>+6%</b>', (s) => { s.reach += 0.07; s.dmgMult += 0.06; }),
    D('flurry', '연격', 'flurry', 'legendary', 1, () => '<b>30%</b> 확률로 한 번 더 휘두름', (s) => { s.echo = 0.3; }),

    // a summoner's own (the necromancer's dead, the engineer's turrets): only they draw these (UP.fits)
    D('sumpower', '소환수 단련', 'minion', 'common', 5, () => '소환수 피해 <b>+15%</b>', (s) => { s.sumDmg += 0.15; }),
    D('sumhaste', '소환수 재촉', 'minionfast', 'rare', 4, () => '소환수 공격 속도 <b>+15%</b>', (s) => { s.sumRate *= 1.15; }),
    D('sumtime', '긴 계약', 'miniontime', 'common', 3, () => '소환수 유지 시간 <b>+25%</b>', (s) => { s.sumDur += 0.25; }),
    D('sumhorde', '증원', 'horde', 'epic', 2, () => '한 번에 부르는 소환수 <b>+1</b>, 최대 수 <b>+2</b>', (s) => { s.sumCount += 1; }),
    D('sumboom', '마지막 선물', 'minionboom', 'legendary', 1, () => '소환수가 사라질 때 터져 3m 안의 적에게 피해(그 소환수 한 방의 3배)', (s) => { s.sumBoom = 1; }),

    // one character's own cards: only that character draws them (CLASS_ONLY)
    D('nkraise', '전사 소집', 'raise', 'common', 4, () => '해골 일으키기로 부르는 해골 전사 <b>+1</b>구, 해골 전사 최대 수 <b>+2</b>', (s) => { s.nkRaise += 1; }),
    D('nkarcher', '궁수 소집', 'skelbow', 'common', 4, () => '해골 궁수로 부르는 해골 궁수 <b>+1</b>구, 해골 궁수 최대 수 <b>+2</b>', (s) => { s.nkArcher += 1; }),
  ];
  // basic-attack boosters (attack speed, bolt speed, more bolts, echoes, wider swings) come up far less
  // often than the other cards of their tier
  const RARE_PICK = { rapid: 0.3, multishot: 0.3, echo: 0.4, sweep: 0.3, flurry: 0.4 };
  for (const d of defs) d.w = RARE_PICK[d.id] || 1;
  // cards that only do something for bolts never reach a melee fighter, and the melee cards only reach them
  const SHOT_ONLY = ['enlarge', 'multishot', 'pierce', 'seeker', 'ricochet', 'echo'];
  const MELEE_ONLY = ['sweep', 'reach', 'flurry'];
  const SUMMON_ONLY = ['sumpower', 'sumhaste', 'sumtime', 'sumhorde', 'sumboom'];
  for (const d of defs) d.only = SHOT_ONLY.includes(d.id) ? 'shot' : MELEE_ONLY.includes(d.id) ? 'melee' : SUMMON_ONLY.includes(d.id) ? 'summon' : null;
  // A character's own cards ('고유', these two and the ones its class file adds) come up far less
  // than a general card of their tier. They started at 1.5 and 30% of hands held one; on request they
  // are 0.3 now, about 7% of hands.
  const CLASS_W = 0.3;
  const CLASS_ONLY = { nkraise: 'necro', nkarcher: 'necro' };
  for (const d of defs) { d.cls = CLASS_ONLY[d.id] || null; if (d.cls) d.w = CLASS_W; }
  // how a card reads in a melee fighter's hand (it does the same thing)
  const MELEE_WORD = {
    volatile: { name: '폭렬 일격', desc: (l) => `<b>${12 + l * 8}%</b> 확률로 맞은 적 자리에서 폭발` },
    precision: { name: '급소 노리기' },
  };
  // skill cards follow the hero's character: the shard mage keeps these names, others get their own
  // skill's name and what the card does to it (skills[i].up)
  const SKILL_ALT = {
    lance: { name: (c) => c.skills[0].name + ' 연마', desc: (c) => c.skills[0].up || `${c.skills[0].name} 위력 <b>+45%</b>, 크기 <b>+20%</b>` },
    glacial: { name: (c) => c.skills[1].name + ' 숙련', desc: (c) => c.skills[1].up || `${c.skills[1].name} 대기시간 <b>-15%</b>, 효과 시간 <b>+0.5초</b>` },
    meteor: { name: (c) => c.skills[2].name + ' 강화', desc: (c) => c.skills[2].up || `${c.skills[2].name} 위력 <b>+40%</b>, 범위 <b>+15%</b>` },
  };
  // offered only when nothing else is left
  const FALLBACK = [
    D('_heal', '붕대', 'cross', 'common', 99, () => '체력 <b>40</b> 회복, 최대 체력 <b>+5</b>', (s, l, h) => { s.maxHp += 5; if (h.auth) h.heal(40); }),
    D('_power', '정제된 파편', 'crystal', 'rare', 99, () => '모든 피해 <b>+4%</b>, 궁극기 <b>30%</b> 충전', (s, l, h) => { s.dmgMult += 0.04; if (h.auth) h.addUlt(30); }),
    D('_score', '전리품', 'coins', 'common', 99, () => '점수 <b>+2,500</b>', (s, l, h) => { if (h.auth) G.Game.addScore(2500); }),
  ];

  // one character per card for the co-op pick string (presence carries it as it is): digits, both
  // alphabets and the Latin letters after them, room for some 250 cards
  let CODES = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let c = 0xc0; c <= 0x17f; c++) if (c !== 0xd7 && c !== 0xf7) CODES += String.fromCharCode(c);
  const UP = (G.Upgrades = { defs, ALL: [], RARITY, byId: {}, byCode: {}, D });
  // the codes follow the order cards were made in (the general ones, then each character's as its
  // class file adds them), the same on every machine
  function index() {
    UP.ALL = defs.concat(FALLBACK);
    for (const k of Object.keys(UP.byId)) delete UP.byId[k];
    for (const k of Object.keys(UP.byCode)) delete UP.byCode[k];
    UP.ALL.forEach((d, i) => { d.code = CODES[i]; UP.byId[d.id] = d; UP.byCode[d.code] = d; });
  }
  index();
  // a character's own cards, from its class file (which loads after this one): only it draws them,
  // and far less often than a general card of the same tier (CLASS_W)
  UP.CLASS_W = CLASS_W;
  UP.addClassCards = function (cls, list) {
    for (const d of list) { d.cls = cls; d.only = null; d.w = d.w || CLASS_W; defs.push(d); }
    index();
  };

  UP.level = (hero, id) => (hero.up.levels[id] || 0);
  // a melee fighter's basic attack is a swing (the druid counts as a shooter: it throws seeds until it turns bear)
  UP.melee = (h) => !!(h && h.cls && h.cls.basic && h.cls.basic.melee);
  // a summoner fights through what it calls up (cls.summoner: the necromancer, the engineer)
  UP.summoner = (h) => !!(h && h.cls && h.cls.summoner);
  UP.fits = (h, d) => {
    if (d.cls) return !!(h && h.cls && h.cls.id === d.cls);
    if (!d.only) return true;
    if (d.only === 'summon') return UP.summoner(h);
    return (d.only === 'melee') === UP.melee(h);
  };
  // a character can word a card its own way (the assassin stabs where others swing), and melee
  // fighters read a few cards as blows rather than bolts
  const altFor = (d, h) => {
    const c = h && h.cls;
    if (!c) return null;
    const own = c.cardAlt && c.cardAlt[d.id];
    if (own) return own;
    if (MELEE_WORD[d.id] && UP.melee(h)) return MELEE_WORD[d.id];
    const a = SKILL_ALT[d.id];
    return a && c.id !== 'shard' ? { name: a.name(c), desc: a.desc(c) } : null;
  };
  UP.nameOf = (d, h) => { const x = altFor(d, h); return (x && x.name) || d.name; };
  UP.descOf = (d, lv, h) => {
    const x = altFor(d, h), w = x && x.desc;
    return w ? (typeof w === 'function' ? w(lv, h) : w) : d.desc(lv, h);
  };

  // tier weights for this hero and this draw (forge luck lifts the upper tiers, chests skip the lower ones)
  UP.tierWeights = function (hero, opts = {}) {
    const luck = hero.stats.luck || 0, minIdx = ORDER.indexOf(opts.minRarity || 'common');
    const w = {
      common: RARITY.common.w,
      rare: RARITY.rare.w * (1 + luck * 0.25),
      epic: RARITY.epic.w * (1 + luck * 0.4),
      legendary: RARITY.legendary.w * (1 + luck * 0.6) * (opts.legendBoost || 1),
    };
    ORDER.forEach((r, i) => { if (i < minIdx) w[r] = 0; });
    return w;
  };
  // chance in % per card slot, for the odds line under the cards
  UP.odds = function (hero, opts = {}) {
    const w = UP.tierWeights(hero, opts);
    const total = ORDER.reduce((a, r) => a + w[r], 0) || 1;
    return ORDER.filter((r) => w[r] > 0).map((r) => ({ r, kr: RARITY[r].kr, p: (w[r] / total) * 100 }));
  };

  UP.roll = function (hero, n = 3, opts = {}) {
    const tw = UP.tierWeights(hero, opts);
    // cards that do nothing for this character (bolt speed for an axe) never come up, and a
    // character can make some of its cards come up less (cardW: id → weight)
    const off = (hero.cls && hero.cls.cardOff) || [], cw = (hero.cls && hero.cls.cardW) || {};
    const pool = defs.filter((d) => UP.level(hero, d.id) < d.max && tw[d.rarity] > 0 && !off.includes(d.id) && UP.fits(hero, d));
    const out = [];
    while (out.length < n && pool.length) {
      // a tier with nothing left to give drops out and the others share its chance
      const tiers = ORDER.filter((r) => tw[r] > 0 && pool.some((d) => d.rarity === r));
      const r = U.weightedPick(tiers, (t) => tw[t]);
      const d = U.weightedPick(pool.filter((c) => c.rarity === r), (c) => c.w * (cw[c.id] != null ? cw[c.id] : 1) * (UP.level(hero, c.id) > 0 ? 1.15 : 1));
      out.push(d);
      pool.splice(pool.indexOf(d), 1);
    }
    for (let i = 0; out.length < n && i < FALLBACK.length; i++) out.push(FALLBACK[i]);
    return out;
  };

  UP.take = function (hero, d) {
    const lvl = UP.level(hero, d.id) + 1;
    d.apply(hero.stats, lvl, hero);
    if (d.id[0] !== '_') {
      if (!hero.up.levels[d.id]) hero.up.order.push(d.id);
      hero.up.levels[d.id] = lvl;
    }
    hero.picks += d.code;
    hero.maxHp = hero.stats.maxHp;
    if (hero === G.Player) G.Events.emit('upgrade', d);
  };

  // ---------------- Soul forge (permanent, per browser) ----------------
  const F = (id, name, icon, max, base, desc, apply) => ({ id, name, icon, max, base, desc, apply });
  UP.forge = [
    F('hp', '강인함', 'heart', 5, 40, '최대 체력 +10', (s, l) => { s.maxHp += 10 * l; }),
    F('dmg', '파괴력', 'blade', 5, 50, '모든 피해 +5%', (s, l) => { s.dmgMult += 0.05 * l; }),
    F('speed', '민첩', 'boot', 3, 40, '이동 속도 +3%', (s, l) => { s.speed *= 1 + 0.03 * l; }),
    F('xp', '통찰', 'book', 4, 45, '경험치 +8%', (s, l) => { s.xpMult += 0.08 * l; }),
    F('magnet', '끌어당김', 'magnet', 3, 30, '줍는 범위 +15%', (s, l) => { s.pickup *= 1 + 0.15 * l; }),
    F('regen', '회복력', 'leaf', 3, 50, '초당 체력 회복 +0.3 (혈마도사 제외)', (s, l) => { s.regen += 0.3 * l; }),
    F('reroll', '운명 조작', 'dice', 3, 60, '카드 다시 뽑기 +1', (s, l) => { s.rerolls += l; }),
    F('luck', '행운', 'clover', 3, 70, '높은 등급 카드가 더 자주 나옴', (s, l) => { s.luck += l; }),
    F('cd', '시간의 모래', 'hourglass', 3, 60, '스킬 대기시간 -4%', (s, l) => { s.cdMult *= 1 - 0.04 * l; }),
    F('revive', '두 번째 기회', 'feather', 1, 300, '판마다 한 번 부활', (s, l) => { s.phoenix += l; }),
    F('start', '준비된 전사', 'chest', 2, 120, '시작할 때 카드 +1', (s, l) => { s.startBonus = l; }),
  ];
  UP.forgeLevel = (id) => (G.Save.data.forge[id] || 0);
  UP.forgeCost = (f) => Math.round(f.base * (1 + UP.forgeLevel(f.id) * 0.9));
  UP.buyForge = function (id) {
    const f = UP.forge.find((q) => q.id === id);
    if (!f) return false;
    const lvl = UP.forgeLevel(id), cost = UP.forgeCost(f);
    if (lvl >= f.max || G.Save.data.shards < cost) return false;
    G.Save.data.shards -= cost;
    G.Save.data.forge[id] = lvl + 1;
    G.Save.write();
    return true;
  };
  // forge levels as a digit string (sent to the co-op host so it can rebuild your stats)
  UP.forgeCode = () => UP.forge.map((f) => Math.min(9, UP.forgeLevel(f.id))).join('');
  UP.applyForge = function (s, code) {
    UP.forge.forEach((f, i) => {
      const l = Math.min(f.max, parseInt((code || '')[i], 10) || 0);
      if (l > 0) f.apply(s, l);
    });
  };
})();
