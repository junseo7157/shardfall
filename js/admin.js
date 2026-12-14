// VITRALIS - the admin's bench: the 'admin' account (account.js) gets a panel of cheats for testing.
// Solo play only: nothing here reaches a co-op room, and a run that used any of it is played but
// never written into the save (game.js Gm.cheat). Open it from the pause menu, or with F2 / `.
(function () {
  const G = window.G, U = G.U;
  const AD = (G.Admin = { godOn: false, cdOn: false, ultOn: false, resOn: false, holdOn: false, dmgK: 1, speedK: 1 });
  const $ = (id) => document.getElementById(id);

  AD.is = () => !!(G.Account && G.Account.admin);
  // the bench is live only for the admin, alone, in a run
  const live = () => AD.is() && G.Game.mode === 'solo' && G.Game.inRun();
  AD.armed = () => AD.is() && (AD.godOn || AD.cdOn || AD.ultOn || AD.resOn || AD.holdOn || AD.dmgK !== 1 || AD.speedK !== 1);
  AD.god = () => AD.godOn && live();
  AD.hold = () => AD.holdOn && live();
  AD.timeK = () => (AD.speedK !== 1 && live() ? AD.speedK : 1);
  const mark = () => { if (live()) G.Game.cheat = true; };

  // the hero's own hits, multiplied (the one place damage is dealt: hero.js C.damage)
  const deal = G.Combat.damage;
  G.Combat.damage = function (t, base, o) {
    if (AD.dmgK !== 1 && ((o && o.by) || G.Player) === G.Player && live()) base *= AD.dmgK;
    return deal.call(this, t, base, o);
  };

  // every frame of a solo run (game.js updateWorld)
  AD.tick = function () {
    if (!live()) return;
    const P = G.Player;
    if (AD.armed()) G.Game.cheat = true;
    if (!P || !P.alive) return;
    if (AD.godOn && P.hp < P.stats.maxHp) P.hp = P.stats.maxHp;
    if (AD.cdOn) for (const k in P.cd) P.cd[k] = 0;
    if (AD.ultOn && P.ultT <= 0 && P.ult < 100) P.ult = 100;
    if (AD.resOn && P.cls.resource) P.res = P.cls.resource.max;
  };

  // ---------------- one-off actions ----------------
  const near = (P, r0, r1) => { const a = Math.random() * Math.PI * 2, r = U.rand(r0, r1), p = { x: P.x + Math.cos(a) * r, z: P.z + Math.sin(a) * r }; G.World.resolve(p, 0.8); return p; };
  const ACT = {
    heal() { const P = G.Player; if (P.alive) P.hp = P.stats.maxHp; },
    ult() { const P = G.Player; if (P.ultT <= 0) P.ult = 100; },
    level() { G.Game._grant('L'); },
    rare() { G.Game._grant('R'); },
    epic() { G.Game._grant('E'); },
    kill() {
      G.Enemies.killAll();
      for (const t of G.Bosses.targets.slice()) if (t.alive) G.Combat.damage(t, 1e9, { canCrit: false, by: G.Player, source: 'admin' });
      if (G.Bosses.active && G.Bosses.active.alive) { const b = G.Bosses.active; b.invuln = false; b.hurt(1e12); }
    },
    next() { G.Game._jump(G.Game.wave + 1); },
    shards() { G.Save.data.shards += 1000; G.Save.write(); },
  };
  AD.act = function (k) {
    if (!live() || !ACT[k]) return;
    mark();
    ACT[k]();
    // (the shards stay: they are the account's own, for trying the forge)
    G.Audio.play('ui');
    paint();
  };
  AD.jump = function (n) {
    if (!live()) return;
    n = Math.round(U.clamp(+n || 1, 1, 60));
    mark();
    G.Game._jump(n);
    paint();
  };
  AD.spawn = function (type, n, elite) {
    if (!live() || !G.Enemies.TYPES[type]) return;
    mark();
    for (let i = 0; i < n; i++) { const p = near(G.Player, 6, 10); G.Enemies.spawn(type, p.x, p.z, { elite: !!elite, instant: true }); }
    G.Audio.play('ui');
  };
  // a card straight onto the hero (a level more, up to its top)
  AD.card = function (id) {
    const P = G.Player, UP = G.Upgrades, d = UP.byId[id];
    if (!live() || !d || UP.level(P, id) >= d.max) return;
    mark();
    UP.take(P, d);
    G.UI.renderUpgradeList();
    G.Audio.play('ui');
    paintCards();
  };

  // ---------------- the panel ----------------
  const TOGGLES = [['godOn', '무적', '맞지 않고 체력이 줄지 않습니다'], ['cdOn', '쿨타임 없음', ''], ['ultOn', '궁극기 무한', ''], ['resOn', '자원 가득', '영혼, 전하 같은 캐릭터 게이지'], ['holdOn', '적 생성 멈춤', '이미 나온 적은 남습니다']];
  const DMG = [[1, '×1'], [3, '×3'], [10, '×10'], [1e6, '한 방']];
  const SPEED = [[0.5, '×0.5'], [1, '×1'], [2, '×2'], [3, '×3']];
  const ACTS = [['heal', '체력 회복'], ['ult', '궁극기 충전'], ['level', '레벨 업'], ['rare', '희귀 상자'], ['epic', '영웅 상자'], ['kill', '적 모두 처치'], ['next', '다음 스테이지'], ['shards', '영혼 파편 +1000']];
  const ORDER = ['legendary', 'epic', 'rare', 'common'];
  let built = false, spawnN = 5;

  function build() {
    if (built) return;
    built = true;
    $('adm-toggles').innerHTML = TOGGLES.map(([k, t, s]) => `<div class="set-row"><label class="set-l" for="adm-${k}">${t}${s ? `<small>${s}</small>` : ''}</label><input type="checkbox" id="adm-${k}" data-k="${k}"></div>`).join('');
    $('adm-toggles').addEventListener('change', (e) => {
      const k = e.target.dataset.k;
      if (!k) return;
      AD[k] = e.target.checked;
      mark();
      G.Audio.play('ui');
    });
    const seg = (id, list, key) => {
      $(id).innerHTML = list.map(([v, t]) => `<button type="button" class="seg-b" data-v="${v}">${t}</button>`).join('');
      $(id).addEventListener('click', (e) => {
        const b = e.target.closest('.seg-b');
        if (!b) return;
        AD[key] = +b.dataset.v;
        mark();
        G.Audio.play('ui');
        paint();
      });
    };
    seg('adm-dmg', DMG, 'dmgK');
    seg('adm-speed', SPEED, 'speedK');
    $('adm-acts').innerHTML = ACTS.map(([k, t]) => `<button type="button" class="btn small" data-a="${k}">${t}</button>`).join('');
    $('adm-acts').addEventListener('click', (e) => { const b = e.target.closest('[data-a]'); if (b) AD.act(b.dataset.a); });
    $('adm-stage-go').addEventListener('click', () => AD.jump($('adm-stage').value));
    $('adm-stage').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); AD.jump($('adm-stage').value); } });
    $('adm-boss').addEventListener('click', (e) => { const b = e.target.closest('[data-w]'); if (b) AD.jump(b.dataset.w); });
    const T = G.Enemies.TYPES;
    $('adm-foe').innerHTML = Object.keys(T).map((k) => `<option value="${k}">${U.esc(T[k].name)}</option>`).join('');
    $('adm-foe-n').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-b');
      if (!b) return;
      spawnN = +b.dataset.v;
      G.Audio.play('ui');
      paint();
    });
    $('adm-foe-go').addEventListener('click', () => AD.spawn($('adm-foe').value, spawnN, $('adm-foe-elite').checked));
    $('adm-card-q').addEventListener('input', paintCards);
    $('adm-cards').addEventListener('click', (e) => { const b = e.target.closest('[data-id]'); if (b) AD.card(b.dataset.id); });
    $('btn-admin-back').addEventListener('click', () => { G.Audio.play('ui'); G.UI.show('pause'); });
  }

  function paint() {
    for (const [k] of TOGGLES) $('adm-' + k).checked = !!AD[k];
    const on = (id, v) => $(id).querySelectorAll('.seg-b').forEach((b) => b.classList.toggle('on', +b.dataset.v === v));
    on('adm-dmg', AD.dmgK); on('adm-speed', AD.speedK); on('adm-foe-n', spawnN);
    $('adm-stage').value = Math.max(1, G.Game.wave);
    $('adm-state').textContent = `스테이지 ${G.Game.wave}, 레벨 ${G.Game.team.lv}` + (G.Game.cheat ? ', 이번 판은 기록하지 않음' : '');
  }
  function paintCards() {
    const P = G.Player, UP = G.Upgrades, q = $('adm-card-q').value.trim();
    const list = UP.ALL.filter((d) => d.id[0] !== '_' && UP.fits(P, d) && !(P.cls.cardOff || []).includes(d.id))
      .map((d) => ({ d, nm: UP.nameOf(d, P) }))
      .filter((c) => !q || c.nm.includes(q))
      .sort((a, b) => ORDER.indexOf(a.d.rarity) - ORDER.indexOf(b.d.rarity) || (b.d.cls ? 1 : 0) - (a.d.cls ? 1 : 0));
    $('adm-cards').innerHTML = list.map(({ d, nm }) => {
      const lv = UP.level(P, d.id), full = lv >= d.max;
      const lvTxt = d.max > 10 ? (lv ? '×' + lv : '') : `${lv}<i>/${d.max}</i>`;
      return `<button type="button" class="adm-card r-${d.rarity}${full ? ' full' : ''}${d.cls ? ' own' : ''}" data-id="${d.id}" title="${U.esc(UP.descOf(d, Math.min(d.max, lv + 1), P))}"${full ? ' disabled' : ''}>` +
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

  // F2 or ` from a solo run (the pause menu has the button too, for phones)
  addEventListener('keydown', (e) => {
    if (e.repeat || (e.code !== 'F2' && e.code !== 'Backquote') || !AD.is() || G.Input.typing(e)) return;
    if (G.UI.current === 'admin') { e.preventDefault(); G.UI.show('pause'); return; }
    if (G.Game.mode !== 'solo' || !['playing', 'paused'].includes(G.Game.state)) return;
    e.preventDefault();
    AD.open();
  });
})();
