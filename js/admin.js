// VITRALIS - the admin's bench: the 'admin' account (account.js) gets a panel of cheats for testing.
// Solo play only: nothing here reaches a co-op room, and a run that used any of it is played but
// never written into the save (game.js Gm.cheat). Open it from the pause menu, or with F2 / `.
// In a run: F3 moves the hero to the cursor, F4 clears the field.
(function () {
  const G = window.G, U = G.U;
  // switches and multipliers (all back to these when nothing is on)
  const DEF = { godOn: false, dashOn: false, cdOn: false, ultOn: false, resOn: false, critOn: false, holdOn: false, freezeOn: false,
    dmgK: 1, rateK: 1, moveK: 1, foeHpK: 1, foeK: 1, speedK: 1 };
  const AD = (G.Admin = Object.assign({ meterOn: false }, DEF));
  const $ = (id) => document.getElementById(id);

  AD.is = () => !!(G.Account && G.Account.admin);
  // the bench is live only for the admin, alone, in a run
  const live = () => AD.is() && G.Game.mode === 'solo' && G.Game.inRun();
  AD.live = live;
  AD.armed = () => AD.is() && Object.keys(DEF).some((k) => AD[k] !== DEF[k]);
  AD.god = () => AD.godOn && live();
  AD.hold = () => AD.holdOn && live();
  AD.freeze = () => AD.freezeOn && live();
  AD.timeK = () => (AD.speedK !== 1 && live() ? AD.speedK : 1);
  AD.foeDmg = () => (AD.foeK !== 1 && live() ? AD.foeK : 1);
  const mark = () => { if (live()) G.Game.cheat = true; };
  const mine = (o) => ((o && o.by) || G.Player) === G.Player;

  // ---------------- hooks ----------------
  // the hero's own hits: multiplied, always critical if asked, and counted for the meter
  const deal = G.Combat.damage;
  G.Combat.damage = function (t, base, o) {
    const me = live() && mine(o);
    if (me && AD.dmgK !== 1) base *= AD.dmgK;
    if (me && AD.critOn && !(o && o.canCrit === false)) o = Object.assign({}, o, { crit: true });
    const was = t && t.alive, r = deal.call(this, t, base, o);
    if (me && AD.meterOn && was) count(o && o.source, t.lastDealt != null ? t.lastDealt : r);
    return r;
  };
  // the hero's pace and rate of fire
  const CL = G.Classes, moveK = CL.moveK, rateK = CL.rateK;
  CL.moveK = (h) => moveK(h) * (h === G.Player && AD.moveK !== 1 && live() ? AD.moveK : 1);
  CL.rateK = (h) => rateK(h) * (h === G.Player && AD.rateK !== 1 && live() ? AD.rateK : 1);
  // monsters' health (a training dummy keeps its own)
  const spawnE = G.Enemies.spawn;
  G.Enemies.spawn = function (type, x, z, o) {
    const e = spawnE.apply(this, arguments);
    if (e && AD.foeHpK !== 1 && live() && !(o && o.adm)) { e.hp *= AD.foeHpK; e.maxHp *= AD.foeHpK; }
    return e;
  };
  const spawnB = G.Bosses.spawn;
  G.Bosses.spawn = function (idx, s = 1, aw = 0) { return spawnB.call(this, idx, s * (AD.foeHpK !== 1 && live() ? AD.foeHpK : 1), aw); };

  // every frame of a solo run (game.js updateWorld)
  AD.tick = function () {
    if (!live()) return;
    const P = G.Player;
    if (AD.armed()) G.Game.cheat = true;
    if (AD.meterOn) paintMeter();
    if (!P || !P.alive) return;
    if (AD.godOn && P.hp < P.stats.maxHp) P.hp = P.stats.maxHp;
    if (AD.dashOn) P.dashCharges = P.stats.dashCharges;
    if (AD.cdOn) for (const k in P.cd) P.cd[k] = 0;
    if (AD.ultOn && P.ultT <= 0 && P.ult < 100) P.ult = 100;
    if (AD.resOn && P.cls.resource) P.res = P.cls.resource.max;
  };

  // ---------------- the damage meter ----------------
  const SRC = { bolt: '기본 공격', melee: '기본 공격', ult: '궁극기', chain: '연쇄', explosion: '폭발', zone: '장판', lance: '창', nova: '파동', meteor: '유성',
    blink: '점멸', storm: '폭풍', starfall: '별똥별', blade: '칼날', thorns: '가시', drone: '드론', admin: '관리자' };
  let M = null;
  const meterReset = () => { M = { t0: G.Game.time, hits: [], by: {}, sum: 0, n: 0, at: 0 }; };
  function count(src, d) {
    if (!(d > 0) || !Number.isFinite(d)) return;
    if (!M) meterReset();
    const k = SRC[src] || src || '기타', now = G.Game.time;
    M.sum += d; M.n++;
    M.by[k] = (M.by[k] || 0) + d;
    M.hits.push([now, d]);
    while (M.hits.length && M.hits[0][0] < now - 5) M.hits.shift();
  }
  function paintMeter() {
    let el = $('adm-meter');
    if (!el) { el = document.createElement('div'); el.id = 'adm-meter'; document.body.appendChild(el); }
    el.hidden = !!G.UI.current;
    if (el.hidden) return;
    if (!M) meterReset();
    const now = G.Game.time;
    if (performance.now() - M.at < 250) return;
    M.at = performance.now();
    while (M.hits.length && M.hits[0][0] < now - 5) M.hits.shift();
    const span = Math.min(5, Math.max(0.5, now - M.t0)), dps = M.hits.reduce((a, h) => a + h[1], 0) / span;
    const all = Math.max(0.5, now - M.t0), rows = Object.entries(M.by).sort((a, b) => b[1] - a[1]).slice(0, 6);
    el.innerHTML = `<div class="am-head"><span>피해 측정</span><b>${U.fmtNum(Math.round(dps))}<i>/초</i></b></div>` +
      `<div class="am-sub">누적 ${U.fmtNum(Math.round(M.sum))}, 평균 ${U.fmtNum(Math.round(M.sum / all))}/초, ${all.toFixed(1)}초, ${M.n}타</div>` +
      rows.map(([k, v]) => `<div class="am-row"><span>${U.esc(k)}</span><i style="--w:${((v / (M.sum || 1)) * 100).toFixed(1)}%"></i><b>${Math.round((v / (M.sum || 1)) * 100)}%</b></div>`).join('');
  }
  const meterOff = () => { const el = $('adm-meter'); if (el) el.hidden = true; };
  // (the meter goes with the run, and with the admin)
  // (and steps aside for any screen over the fight: pause, the bench, a card pick)
  setInterval(() => { const el = $('adm-meter'); if (el && !el.hidden && (!AD.meterOn || !live() || G.UI.current)) el.hidden = true; }, 200);

  // ---------------- one-off actions ----------------
  const near = (P, r0, r1) => { const a = Math.random() * Math.PI * 2, r = U.rand(r0, r1), p = { x: P.x + Math.cos(a) * r, z: P.z + Math.sin(a) * r }; G.World.resolve(p, 0.8); return p; };
  const UP = () => G.Upgrades;
  const fitting = (P, own) => UP().ALL.filter((d) => d.id[0] !== '_' && UP().fits(P, d) && !(P.cls.cardOff || []).includes(d.id) && (!own || d.cls));
  const maxOut = (P, list) => { for (const d of list) for (let i = 0; i < 10 && UP().level(P, d.id) < d.max; i++) UP().take(P, d); };
  const ACT = {
    heal() { const P = G.Player; if (P.alive) P.hp = P.stats.maxHp; },
    hp() { const P = G.Player; P.stats.maxHp += 100; P.maxHp = P.stats.maxHp; if (P.alive) P.hp += 100; },
    ult() { const P = G.Player; if (P.ultT <= 0) P.ult = 100; },
    loot() { G.Pickups.collectAll(); },
    level() { G.Game._grant('L'); },
    // ten levels, each card chosen at random from a normal draw (no card screens)
    level10() { const P = G.Player, T = G.Game.team; for (let i = 0; i < 10; i++) { T.lv++; const d = UP().roll(P, 3)[Math.floor(Math.random() * 3)]; if (d) UP().take(P, d); } },
    rare() { G.Game._grant('R'); },
    epic() { G.Game._grant('E'); },
    kill() {
      G.Enemies.killAll();
      for (const t of G.Bosses.targets.slice()) if (t.alive) G.Combat.damage(t, 1e9, { canCrit: false, by: G.Player, source: 'admin' });
      if (G.Bosses.active && G.Bosses.active.alive) { const b = G.Bosses.active; b.invuln = false; b.hurt(1e12); }
    },
    // a monster that stands and takes it (the kind picked for summoning), right in front
    dummy() {
      const P = G.Player, a = Math.atan2(P.aimZ - P.z, P.aimX - P.x), p = { x: P.x + Math.cos(a) * 5, z: P.z + Math.sin(a) * 5 };
      G.World.resolve(p, 1);
      const e = G.Enemies.spawn(($('adm-foe') && $('adm-foe').value) || 'imp', p.x, p.z, { instant: true, adm: true });
      e.hp = e.maxHp = 1e8; e.admDummy = true; e.spawnT = 0;
    },
    next() { G.Game._jump(G.Game.wave + 1); },
    shards() { G.Save.data.shards += 1000; G.Save.write(); },
    forge() { for (const f of UP().forge) G.Save.data.forge[f.id] = f.max; G.Save.write(); G.UI.toast('대장간을 모두 올렸습니다. 다음 판부터 적용됩니다', 'gold'); },
    forge0() { G.Save.data.forge = {}; G.Save.write(); G.UI.toast('대장간을 비웠습니다. 다음 판부터 적용됩니다'); },
    meterReset() { meterReset(); if (AD.meterOn) { M.at = 0; paintMeter(); } },
    ownMax() { maxOut(G.Player, fitting(G.Player, true)); },
    allMax() { maxOut(G.Player, fitting(G.Player, false)); },
    // the build thrown away: the hero starts over where it stands
    cards0() {
      const P = G.Player, x = P.x, z = P.z;
      P.reset();
      P.x = x; P.z = z; P.y = G.World.heightAt(x, z); P.invuln = 0;
      G.UI.setHero(P);
    },
  };
  const QUIET = new Set(['meterReset', 'forge', 'forge0', 'shards']);
  AD.act = function (k) {
    if (!live() || !ACT[k]) return;
    if (!QUIET.has(k)) mark();
    ACT[k]();
    if (['ownMax', 'allMax', 'cards0', 'level10'].includes(k)) G.UI.renderUpgradeList();
    G.Audio.play('ui');
    if (G.UI.current === 'admin') { paint(); paintCards(); }
  };
  AD.jump = function (n) {
    if (!live()) return;
    n = Math.round(U.clamp(+n || 1, 1, 60));
    mark();
    G.Game._jump(n);
    paint();
  };
  AD.spawn = function (type, n, grade) {
    if (!live() || !G.Enemies.TYPES[type]) return;
    mark();
    const elite = grade !== 'normal', affix = grade === 'elite' || grade === 'normal' ? null : grade;
    for (let i = 0; i < n; i++) { const p = near(G.Player, 6, 10); G.Enemies.spawn(type, p.x, p.z, { elite, affix, instant: true }); }
    G.Audio.play('ui');
  };
  AD.boss = function (idx, aw) {
    if (!live()) return;
    mark();
    if (G.Bosses.active) { G.Bosses.clear(); G.UI.bossBar(false); }
    const Gm = G.Game;
    G.Bosses.spawn(idx, (1 + Math.floor((Math.max(1, Gm.wave) - 1) / 15) * 0.8) * Gm.PARTY(1).boss * Gm.diffInfo().k, aw ? 1 : 0);
  };
  // a fresh run with another character or difficulty (kept for this visit, not in the settings)
  AD.newRun = function (cls, dk) {
    if (!AD.is() || G.Game.mode !== 'solo' || !G.Classes.valid(cls)) return;
    G.Game.soloClass = cls;
    G.Settings.soloClass = cls;
    if (G.Game.DIFFS[dk]) G.Settings.diff = dk;
    G.Game.start('solo');
    G.Game.cheat = true;
    if (M) meterReset();
  };
  AD.card = function (id) {
    const P = G.Player, d = UP().byId[id];
    if (!live() || !d || UP().level(P, id) >= d.max) return;
    mark();
    UP().take(P, d);
    G.UI.renderUpgradeList();
    G.Audio.play('ui');
    paintCards();
  };
  AD.teleport = function () {
    const P = G.Player;
    if (!live() || !P.alive) return;
    mark();
    const p = { x: P.aimX, z: P.aimZ };
    G.World.resolve(p, 0.6);
    G.FX.burst(P.x, P.y + 1, P.z, { count: 14, color: 0xff6a7a, intensity: 2, speed: [2, 6], life: [0.2, 0.4], size: [0.3, 0.03] });
    P.x = p.x; P.z = p.z; P.y = G.World.heightAt(p.x, p.z); P.vx = 0; P.vz = 0;
    G.FX.ring(P.x, P.y + 0.2, P.z, 0.3, 3, 0.35, 0xff6a7a, 2);
  };

  // ---------------- the panel ----------------
  const SECTIONS = [
    { t: '몸',
      tog: [['godOn', '무적'], ['dashOn', '질주 무한'], ['cdOn', '쿨타임 없음'], ['ultOn', '궁극기 무한'], ['resOn', '자원 가득'], ['critOn', '항상 치명타']],
      seg: [['dmgK', '공격력', [[1, '×1'], [3, '×3'], [10, '×10'], [1e6, '한 방']]],
        ['rateK', '공격 속도', [[1, '×1'], [1.5, '×1.5'], [2, '×2'], [4, '×4']]],
        ['moveK', '이동 속도', [[1, '×1'], [1.5, '×1.5'], [2, '×2'], [3, '×3']]]],
      act: [['heal', '체력 회복'], ['hp', '최대 체력 +100'], ['ult', '궁극기 충전'], ['loot', '아이템 다 줍기']] },
    { t: '적',
      tog: [['holdOn', '생성 멈춤'], ['freezeOn', '모두 멈춤']],
      seg: [['foeHpK', '적 체력', [[0.1, '×0.1'], [1, '×1'], [3, '×3'], [10, '×10']]],
        ['foeK', '내가 받는 피해', [[0, '×0'], [0.5, '×0.5'], [1, '×1'], [3, '×3']]]],
      extra: 'foe',
      act: [['dummy', '허수아비'], ['kill', '적 모두 처치']] },
    { t: '판',
      seg: [['speedK', '게임 속도', [[0.25, '×0.25'], [0.5, '×0.5'], [1, '×1'], [2, '×2'], [3, '×3']]]],
      extra: 'run',
      act: [['next', '다음 스테이지'], ['level', '레벨 업'], ['level10', '레벨 +10'], ['rare', '희귀 상자'], ['epic', '영웅 상자'], ['shards', '영혼 파편 +1000'], ['forge', '대장간 최대'], ['forge0', '대장간 비우기']] },
    { t: '측정', tog: [['meterOn', '피해 측정']], act: [['meterReset', '측정 다시']] },
  ];
  const GRADES = [['normal', '일반'], ['elite', '엘리트'], ['swift', '엘리트 신속'], ['armored', '엘리트 강철'], ['volatile', '엘리트 불안정']];
  const BOSSES = ['바위 거신', '공허의 사도', '화염 비룡'];
  const DIFF_KR = { easy: '쉬움', normal: '보통', hard: '어려움', hell: '지옥' };
  const ORDER = ['legendary', 'epic', 'rare', 'common'];
  let built = false, spawnN = 5;

  const togHTML = ([k, t]) => `<label class="adm-t"><span>${t}</span><input type="checkbox" data-k="${k}"></label>`;
  const segHTML = ([k, t, list]) => `<div class="set-row"><span class="set-l">${t}</span><div class="seg adm-seg" data-seg="${k}">${list.map(([v, l]) => `<button type="button" class="seg-b" data-v="${v}">${l}</button>`).join('')}</div></div>`;
  const actHTML = (list) => `<div class="adm-acts">${list.map(([k, t]) => `<button type="button" class="btn small" data-a="${k}">${t}</button>`).join('')}</div>`;
  function extraHTML(x) {
    if (x === 'foe') {
      const T = G.Enemies.TYPES;
      return `<div class="set-row adm-wrap"><span class="set-l">소환</span><div class="adm-line">` +
        `<select id="adm-foe">${Object.keys(T).map((k) => `<option value="${k}">${U.esc(T[k].name)}</option>`).join('')}</select>` +
        `<select id="adm-grade">${GRADES.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>` +
        `<div id="adm-foe-n" class="seg adm-seg">${[1, 5, 20].map((n) => `<button type="button" class="seg-b" data-v="${n}">${n}</button>`).join('')}</div>` +
        `<button type="button" class="btn small" id="adm-foe-go">소환</button></div></div>` +
        `<div class="set-row adm-wrap"><span class="set-l">보스</span><div class="adm-line">` +
        `<select id="adm-boss-k">${BOSSES.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select>` +
        `<label class="adm-chk"><input type="checkbox" id="adm-boss-aw">각성</label><button type="button" class="btn small" id="adm-boss-go">지금 소환</button></div></div>`;
    }
    if (x === 'run') {
      return `<div class="set-row adm-wrap"><span class="set-l">스테이지</span><div class="adm-line">` +
        `<input id="adm-stage" type="number" min="1" max="60" step="1"><button type="button" class="btn small" id="adm-stage-go">이동</button>` +
        `<span id="adm-jumps" class="adm-line">${[5, 10, 15].map((w, i) => `<button type="button" class="btn small ghost" data-w="${w}">보스 ${i + 1}</button>`).join('')}</span></div></div>` +
        `<div class="set-row adm-wrap"><span class="set-l">새 판</span><div class="adm-line">` +
        `<select id="adm-cls">${G.Classes.order.map((id) => `<option value="${id}">${U.esc(G.Classes.get(id).name)}</option>`).join('')}</select>` +
        `<select id="adm-diff">${G.Game.DIFF_KEYS.map((k) => `<option value="${k}">${DIFF_KR[k] || k}</option>`).join('')}</select>` +
        `<button type="button" class="btn small" id="adm-run-go">시작</button></div></div>`;
    }
    return '';
  }

  function build() {
    if (built) return;
    built = true;
    $('adm-body').innerHTML = SECTIONS.map((s) => `<section class="adm-sec"><h3>${s.t}</h3>` +
      (s.tog ? `<div class="adm-tg">${s.tog.map(togHTML).join('')}</div>` : '') +
      (s.seg || []).map(segHTML).join('') + extraHTML(s.extra) + (s.act ? actHTML(s.act) : '') + '</section>').join('');
    const body = $('adm-body');
    body.addEventListener('change', (e) => {
      const k = e.target.dataset && e.target.dataset.k;
      if (!k) return;
      AD[k] = e.target.checked;
      if (k === 'meterOn') { if (AD.meterOn) { meterReset(); paintMeter(); } else meterOff(); } else mark();
      G.Audio.play('ui');
    });
    body.addEventListener('click', (e) => {
      const sb = e.target.closest('[data-seg] .seg-b');
      if (sb) { AD[sb.parentElement.dataset.seg] = +sb.dataset.v; mark(); G.Audio.play('ui'); paint(); return; }
      const a = e.target.closest('[data-a]');
      if (a) { AD.act(a.dataset.a); return; }
      const w = e.target.closest('[data-w]');
      if (w) { AD.jump(w.dataset.w); return; }
      const n = e.target.closest('#adm-foe-n .seg-b');
      if (n) { spawnN = +n.dataset.v; G.Audio.play('ui'); paint(); }
    });
    $('adm-stage-go').addEventListener('click', () => AD.jump($('adm-stage').value));
    $('adm-stage').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); AD.jump($('adm-stage').value); } });
    $('adm-foe-go').addEventListener('click', () => AD.spawn($('adm-foe').value, spawnN, $('adm-grade').value));
    $('adm-boss-go').addEventListener('click', () => { AD.boss(+$('adm-boss-k').value, $('adm-boss-aw').checked); G.Audio.play('ui'); });
    $('adm-run-go').addEventListener('click', () => AD.newRun($('adm-cls').value, $('adm-diff').value));
    $('adm-card-q').addEventListener('input', paintCards);
    $('adm-cards').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) AD.card(b.dataset.id); });
    $('adm-deck-acts').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) AD.act(b.dataset.a); });
    $('btn-admin-back').addEventListener('click', () => { G.Audio.play('ui'); G.UI.show('pause'); });
  }

  function paint() {
    document.querySelectorAll('#adm-body [data-k]').forEach((el) => { el.checked = !!AD[el.dataset.k]; });
    document.querySelectorAll('#adm-body [data-seg]').forEach((s) => s.querySelectorAll('.seg-b').forEach((b) => b.classList.toggle('on', +b.dataset.v === AD[s.dataset.seg])));
    $('adm-foe-n').querySelectorAll('.seg-b').forEach((b) => b.classList.toggle('on', +b.dataset.v === spawnN));
    $('adm-stage').value = Math.max(1, G.Game.wave);
    $('adm-cls').value = G.Player.cls.id;
    $('adm-diff').value = G.Game.diff;
    $('adm-state').textContent = `${G.Player.cls.name}, ${DIFF_KR[G.Game.diff] || G.Game.diff}, 스테이지 ${G.Game.wave}, 레벨 ${G.Game.team.lv}` + (G.Game.cheat ? ', 기록 안 함' : '');
  }
  function paintCards() {
    const P = G.Player, q = $('adm-card-q').value.trim();
    const list = fitting(P, false).map((d) => ({ d, nm: UP().nameOf(d, P) }))
      .filter((c) => !q || c.nm.includes(q))
      .sort((a, b) => (b.d.cls ? 1 : 0) - (a.d.cls ? 1 : 0) || ORDER.indexOf(a.d.rarity) - ORDER.indexOf(b.d.rarity));
    $('adm-cards').innerHTML = list.map(({ d, nm }) => {
      const lv = UP().level(P, d.id), full = lv >= d.max;
      const lvTxt = d.max > 10 ? (lv ? '×' + lv : '') : `${lv}<i>/${d.max}</i>`;
      return `<button type="button" class="adm-card r-${d.rarity}${full ? ' full' : ''}${d.cls ? ' own' : ''}" data-id="${d.id}" title="${U.esc(UP().descOf(d, Math.min(d.max, lv + 1), P).replace(/<[^>]+>/g, ''))}"${full ? ' disabled' : ''}>` +
        `<span class="pb-ico">${G.Icons.svg(d.icon)}</span><span class="pb-name">${U.esc(nm)}</span><b>${lvTxt}</b></button>`;
    }).join('') || '<span class="muted small">맞는 카드가 없습니다</span>';
  }

  AD.open = function () {
    if (!AD.is() || G.Game.mode !== 'solo' || !G.Game.inRun()) return;
    if (G.Game.state === 'playing') G.Game.pause();
    if (G.Game.state !== 'paused') return;
    build();
    G.UI.show('admin');
  };
  AD.render = function () { build(); paint(); paintCards(); };

  // F2 or ` opens the bench; F3 and F4 work in play
  addEventListener('keydown', (e) => {
    if (e.repeat || !AD.is() || G.Input.typing(e)) return;
    if (e.code === 'F3' || e.code === 'F4') {
      if (!live() || G.Game.state !== 'playing') return;
      e.preventDefault();
      if (e.code === 'F3') AD.teleport(); else AD.act('kill');
      return;
    }
    if (e.code !== 'F2' && e.code !== 'Backquote') return;
    if (G.UI.current === 'admin') { e.preventDefault(); G.UI.show('pause'); return; }
    if (G.Game.mode !== 'solo' || !['playing', 'paused'].includes(G.Game.state)) return;
    e.preventDefault();
    AD.open();
  });
})();
