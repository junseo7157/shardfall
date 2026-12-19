// ============================================================
// SHARDFALL - ui: HUD, menus, co-op lobby, card picking (with a press guard), minimap, toasts
// ============================================================
(() => {
  const G = window.G, U = G.U, $ = U.el;
  const UI = (G.UI = { current: null, cards: null, armAt: 0, downIdx: -1 });
  // a name someone typed, safe to put inside markup
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const E = {};
  let hpTrail = 1, bossTrail = 1, bossFrac = 1, mmT = 0, fpsT = 0, fpsN = 0, perfT = 0, perfN = 0, perfWarned = false, hitT = 0, fireT = 0;
  let teamKey = '';
  const tags = new Map();
  const cdLast = {}, cdMax = {};
  const ARM_MS = 700, COOP_PICK_S = 11;
  // the title (VITRALIS since 2026-12-13; it was SHARDFALL, a name other games already used). Its
  // natural width in the title font is ~600 of the 632 it fills, so only the gaps widen (SHARDFALL, at
  // 766, had its letters squeezed). Save keys, the cloud salt and the co-op hub ids still say shardfall.
  const LOGO = (id) => `<svg viewBox="0 0 660 136" role="img" aria-label="VITRALIS">
    <defs>
      <clipPath id="${id}a"><polygon points="0,0 660,0 660,60 520,66 470,52 405,80 330,64 250,86 170,70 95,90 0,74"/></clipPath>
      <clipPath id="${id}b"><polygon points="0,74 95,90 170,70 250,86 330,64 405,80 470,52 520,66 660,60 660,136 0,136"/></clipPath>
    </defs>
    <g class="logo-word">
      <text x="330" y="106" text-anchor="middle" textLength="632" lengthAdjust="spacing" clip-path="url(#${id}a)">VITRALIS</text>
      <g class="low" transform="translate(4 8) rotate(1.4 330 100)"><text x="330" y="106" text-anchor="middle" textLength="632" lengthAdjust="spacing" clip-path="url(#${id}b)">VITRALIS</text></g>
      <polyline class="crack" points="60,82 95,90 170,70 250,86 330,64 405,80 470,52 520,66 590,62"/>
    </g>
  </svg>`;

  UI.init = function () {
    for (const id of ['hud', 'hp-fill', 'hp-trail', 'hp-text', 'ult-fill', 'ult-text', 'lvl-num', 'wave-label', 'wave-sub', 'wave-progress', 'score', 'combo-box', 'combo-mult',
      'combo-count', 'combo-timer', 'shards-count', 'timer', 'kills', 'boss-bar', 'boss-name', 'boss-fill', 'boss-trail', 'boss-sub', 'xp-fill', 'xp-text', 'minimap',
      'upgrade-list', 'toasts', 'banner', 'fps', 'crosshair', 'lowhp-overlay', 'levelup-cards', 'reroll-count', 'btn-reroll', 'team', 'tags-layer', 'spectate', 'pickwait', 'levelup-wait', 'diff-tag'])
      E[id] = $(id);
    E.wpFill = E['wave-progress'].firstElementChild;
    E.comboBar = E['combo-timer'].firstElementChild;
    E.mm = E.minimap.getContext('2d');
    document.querySelectorAll('.logo-wrap').forEach((el, i) => { el.innerHTML = LOGO('lg' + i); });
    E.ab = {};
    for (const k of ['lmb', 'rmb', 'dash', 'q', 'e', 'r']) {
      const el = $('ab-' + k);
      el.querySelector('.ab-icon').innerHTML = G.Icons.svg(el.dataset.icon);
      E.ab[k] = { el, cd: el.querySelector('.ab-cd'), txt: el.querySelector('.ab-cdtext'), pips: el.querySelector('.ab-pips'), charge: el.querySelector('.ab-charge div'), ready: true };
    }

    const go = (id, fn) => $(id).addEventListener('click', () => { G.Audio.play('ui'); fn(); });
    go('btn-play', () => UI.show('chars'));
    go('btn-diff-back', () => UI.show('chars'));
    go('btn-chars-next', () => UI.show('diff'));
    go('btn-chars-back', () => UI.show('menu'));
    go('btn-records', () => UI.show('records'));
    go('btn-records-back', () => UI.show('menu'));
    $('diff-char').addEventListener('click', (e) => { if (e.target.closest('button')) { G.Audio.play('ui'); UI.show('chars'); } });
    document.querySelector('.rec-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('.rec-tab');
      if (b && b.dataset.t !== UI.recTab) { G.Audio.play('ui'); UI.renderRecords(b.dataset.t); }
    });
    // a line in the history opens to show the cards and the rest of that run
    $('rec-body').addEventListener('click', (e) => {
      const li = e.target.closest('.rh-item');
      if (!li) return;
      li.classList.toggle('open');
      G.Audio.play('hover');
    });
    go('btn-coop', () => UI.show('coop'));
    go('btn-forge', () => UI.show('forge'));
    go('btn-help', () => UI.show('help'));
    go('btn-settings', () => { UI.settingsBack = 'menu'; UI.show('settings'); });
    go('btn-forge-back', () => UI.show('menu'));
    go('btn-help-back', () => UI.show('menu'));
    go('btn-settings-back', () => UI.show(UI.settingsBack || 'menu'));
    go('btn-resume', () => G.Game.resume());
    go('btn-pause-settings', () => { UI.settingsBack = 'pause'; UI.show('settings'); });
    go('btn-pause-admin', () => G.Admin.open());
    // giving up throws the run away, so the first press only asks (a second within 3 s goes)
    go('btn-quit', () => {
      if (performance.now() < UI.quitArm) { quitDisarm(); G.Game.quit(); return; }
      const b = $('btn-quit');
      UI.quitArm = performance.now() + 3000;
      b.textContent = G.Game.mode !== 'solo' ? '한 번 더 누르면 방을 나갑니다' : '한 번 더 누르면 이번 판을 포기합니다';
      b.classList.add('armed');
      clearTimeout(UI.quitT);
      UI.quitT = setTimeout(quitDisarm, 3000);
    });
    // (an account another device took over plays no further run: every way on leads out)
    const out = () => { if (G.Net.inRoom()) G.Game.leaveRoom(); else G.Game.toMenu(); };
    const held = () => G.Account.held();
    go('btn-retry', () => (held() ? out() : G.Game.start(G.Game.mode === 'host' ? 'host' : 'solo')));
    go('btn-go-menu', out);
    go('btn-go-lobby', () => (held() ? out() : G.Game.backToLobby()));
    go('btn-continue', () => (held() ? out() : G.Game.continueEndless()));
    go('btn-reroll', () => UI.reroll());

    // co-op screens
    const ident = () => G.Net.setIdentity($('coop-name').value, UI.pickedColor == null ? G.Net.color : UI.pickedColor);
    go('btn-host', async () => {
      ident();
      setStatus('coop-status', '방을 여는 중...');
      if (await G.Net.createRoom()) UI.show('lobby');
      else UI.renderCoop();
    });
    go('btn-join', async () => {
      ident();
      setStatus('coop-status', '들어가는 중...');
      if (await G.Net.joinRoom($('coop-code').value)) UI.show('lobby');
      else UI.renderCoop();
    });
    $('coop-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-join').click(); });
    go('btn-coop-back', () => UI.show('menu'));
    go('btn-lobby-start', () => { if (G.Net.isHost()) G.Game.start('host'); });
    go('btn-lobby-leave', () => { G.Net.leaveRoom(); G.Game.toMenu(); });
    go('btn-copy-code', () => {
      // on an ordinary website the whole link is the invite; on claude.ai only the code travels
      const link = G.Net.inviteLink();
      const done = () => setStatus('lobby-status', link ? '초대 링크를 복사했습니다' : '방 코드를 복사했습니다');
      const fail = () => setStatus('lobby-status', link ? '복사할 수 없습니다. 이 링크를 직접 보내세요: ' + link : '복사할 수 없습니다. 코드를 직접 보내세요', true);
      try { navigator.clipboard.writeText(link || G.Net.code).then(done, fail); } catch (e) { fail(); }
    });
    $('coop-colors').innerHTML = G.HERO_PAL.map((p, i) => `<button class="swatch" data-c="${i}" style="--c:${p.css}" aria-label="${p.name}"></button>`).join('');
    $('coop-colors').querySelectorAll('.swatch').forEach((b) => b.addEventListener('click', () => { UI.pickedColor = +b.dataset.c; G.Audio.play('ui'); UI.renderCoop(); }));
    document.querySelectorAll('.btn, .mi').forEach((b) => b.addEventListener('mouseenter', () => G.Audio.play('hover')));
    // the start screen (log in, sign up, a guest) and the account in the menu and settings
    G.Account.bindUI();

    // settings
    const S = G.Settings;
    // (a slider's glass fills up to its knob: --v)
    // (and its label says how loud, in steps of 5)
    const fill = (el) => {
      el.style.setProperty('--v', ((el.value - el.min) / (el.max - el.min || 1)) * 100 + '%');
      if (el.vOut) el.vOut.textContent = Math.round(el.value * 100) + '%';
    };
    const bindRange = (id, key) => {
      const el = $(id), lab = document.querySelector(`label[for="${id}"]`);
      if (lab) { el.vOut = document.createElement('span'); el.vOut.className = 'set-v'; lab.appendChild(el.vOut); }
      el.value = S[key]; fill(el);
      el.addEventListener('input', () => { S[key] = parseFloat(el.value); fill(el); G.saveSettings(); G.Audio.setVolumes(); });
    };
    bindRange('set-master', 'master'); bindRange('set-music', 'music'); bindRange('set-sfx', 'sfx');
    const bindCheck = (id, key) => { const el = $(id); el.checked = !!S[key]; el.addEventListener('change', () => { S[key] = el.checked; G.saveSettings(); }); };
    bindCheck('set-shake', 'shake'); bindCheck('set-dmgnum', 'dmgNumbers'); bindCheck('set-fps', 'showFps');
    // graphics: three panes, one lit
    const q = $('set-quality');
    const markQ = () => q.querySelectorAll('.seg-b').forEach((b) => { const on = b.dataset.v === S.quality; b.classList.toggle('on', on); b.setAttribute('aria-checked', on ? 'true' : 'false'); });
    markQ();
    q.addEventListener('click', (e) => {
      const b = e.target.closest('.seg-b');
      if (!b || b.dataset.v === S.quality) return;
      G.Audio.play('ui');
      S.quality = b.dataset.v;
      G.saveSettings();
      markQ();
      if (G.Game.state === 'menu' && !G.Net.inRoom()) location.reload();
      else UI.toast('그래픽 설정은 메인 메뉴로 나가면 적용됩니다');
    });

    const unlock = () => {
      G.Audio.init();
      G.Audio.music(G.Game.state === 'menu' || G.Game.state === 'lobby' ? 'menu' : 'combat');
      removeEventListener('pointerdown', unlock);
      removeEventListener('keydown', unlock);
    };
    addEventListener('pointerdown', unlock);
    addEventListener('keydown', unlock);

    addEventListener('keydown', (e) => {
      if (UI.current !== 'diff' || e.repeat || G.Input.typing(e)) return;
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code);
      if (i >= 0) UI.pickDiff(G.Game.DIFF_KEYS[i]);
      else if (e.code === 'Escape') UI.show('chars');
    });
    // the character screen: arrows move along the grid, Enter goes on, Esc goes back
    addEventListener('keydown', (e) => {
      if (UI.current !== 'chars' || G.Input.typing(e)) return;
      const order = G.Classes.order, i = Math.max(0, order.indexOf(G.Game.soloClass));
      const cols = getComputedStyle($('solo-classes')).gridTemplateColumns.split(' ').length || 5;
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols }[e.code];
      if (step) { e.preventDefault(); const j = i + step; if (j >= 0 && j < order.length) UI.pickSolo(order[j]); }
      else if (e.code === 'Enter' && !e.repeat) { e.preventDefault(); G.Audio.play('ui'); UI.show('diff'); }
      else if (e.code === 'Escape' && !e.repeat) UI.show('menu');
    });
    addEventListener('keydown', (e) => {
      if (UI.current !== 'records' || e.repeat || G.Input.typing(e)) return;
      const t = { Digit1: 'sum', Digit2: 'cls', Digit3: 'hist' }[e.code];
      if (t) UI.renderRecords(t);
      else if (e.code === 'Escape') UI.show('menu');
    });
    addEventListener('keydown', (e) => {
      if (UI.current !== 'levelup' || !UI.cards || e.repeat || G.Input.typing(e)) return;
      if (performance.now() < UI.armAt) return;
      const i = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code) % 3;
      if (i >= 0 && i < UI.cards.length) UI.pickCard(i);
      if (e.code === 'KeyF') UI.reroll();
    });
    G.Events.on('upgrade', () => UI.renderUpgradeList());
    G.Events.on('net', () => {
      if (UI.current === 'coop') UI.renderCoop();
      if (UI.current === 'lobby') UI.renderLobby();
    });
  };
  function setStatus(id, msg, err) { const el = $(id); el.textContent = msg; el.classList.toggle('err', !!err); }
  function quitDisarm() {
    UI.quitArm = 0;
    clearTimeout(UI.quitT);
    const b = $('btn-quit');
    b.classList.remove('armed');
    b.textContent = G.Game.mode !== 'solo' ? '방 나가기' : '포기하고 메뉴로';
  }

  UI.show = function (name) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
    // typing a name and password is easier upright: no "turn your phone" card over the sign-in
    document.documentElement.classList.toggle('on-auth', name === 'auth');
    UI.current = name;
    if (name === 'auth') G.Account.renderAuth();
    if (name === 'settings') G.Account.renderSettings();
    if (name === 'menu') UI.refreshMenu();
    if (name === 'chars') UI.renderChars();
    if (name === 'records') UI.renderRecords();
    if (name === 'diff') UI.renderDiff();
    if (name === 'coop') UI.renderCoop();
    if (name === 'lobby') UI.renderLobby();
    if (name === 'forge') UI.renderForge();
    if (name === 'pause') {
      // co-op has no pause: the same panel is just a menu over a game that keeps running
      const mp = G.Game.mode !== 'solo';
      $('pause-title').textContent = mp ? '메뉴' : '일시정지';
      $('btn-resume').textContent = mp ? '돌아가기' : '계속하기';
      quitDisarm();
      $('pause-note').textContent = mp ? '같이 하기 중에는 게임이 멈추지 않습니다' : '';
      $('screen-pause').classList.toggle('coop', mp);
      $('btn-pause-admin').classList.toggle('hidden', mp || !G.Admin || !G.Admin.is());
    }
    if (name === 'admin') G.Admin.render();
  };
  UI.hud = function (on) { E.hud.classList.toggle('hidden', !on); };
  // the skill bar wears the current character's skills (hover a slot for its name)
  UI.setHero = function (h) {
    const c = h.cls, CL = G.Classes, b = CL.basicOf(h), sk = [1, 2, 3].map((i) => CL.skillView(h, i));
    viewKey = c.viewKey ? c.viewKey(h) : null;
    const slots = { lmb: [b.icon, b.name], rmb: [sk[0].icon || c.skills[0].icon, sk[0].name], q: [sk[1].icon || c.skills[1].icon, sk[1].name], e: [sk[2].icon || c.skills[2].icon, sk[2].name], r: [c.ult.icon, c.ult.name] };
    for (const k in slots) {
      const a = E.ab[k];
      a.el.querySelector('.ab-icon').innerHTML = G.Icons.svg(slots[k][0]);
      a.el.title = slots[k][1];
    }
    E.ab.dash.el.title = '질주';
  };
  UI.setPlaying = function (on) { document.body.classList.toggle('playing', on); };
  UI.refreshMenu = function () {
    const d = G.Save.data;
    $('menu-best').textContent = U.fmtNum(d.best);
    $('menu-shards').textContent = U.fmtNum(d.shards);
    $('menu-wave').textContent = d.bestWave;
    G.Account.renderMenu();
  };

  // ---------------- difficulty ----------------
  // [how strong the enemies are against normal, a line on who it is for]
  const DIFF_TEXT = {
    easy: ['÷1.7', '처음 하거나 카드 조합을 시험할 때'],
    normal: ['기준', '기본 난이도'],
    hard: ['×1.4', '카드 조합이 맞아야 버팁니다'],
    hell: ['×2.38', '섬이 지옥불에 물들고, 보스에게 한 방 맞으면 끝납니다'],
  };
  UI.renderDiff = function () {
    const Gm = G.Game, cur = G.Settings.diff;
    // who is going in (and a way back to change it)
    const c = G.Classes.get(Gm.soloClass);
    $('diff-char').innerHTML = `<span class="dc-ico" style="--cc:${c.css}">${G.Icons.svg(c.emblem)}</span>` +
      `<span class="dc-txt"><small>캐릭터</small><b>${c.name}</b><em>${c.role}</em></span><button class="btn small">바꾸기</button>`;
    const list = $('diff-list');
    list.innerHTML = Gm.DIFF_KEYS.map((k, i) => {
      const d = Gm.DIFFS[k], tx = DIFF_TEXT[k];
      return `<button class="diff-opt d-${k}${k === cur ? ' on' : ''}" data-k="${k}"><kbd>${i + 1}</kbd>
        <span class="do-pane"><span class="do-name">${d.name}</span></span>
        <span class="do-body"><span class="do-row"><span>적 체력과 공격력</span><b>${tx[0]}</b></span>` +
        `<span class="do-row rw"><span>점수와 영혼 파편</span><b>×${d.rw}</b></span><span class="do-desc">${tx[1]}</span></span></button>`;
    }).join('');
    list.querySelectorAll('.diff-opt').forEach((b) => {
      b.addEventListener('click', () => UI.pickDiff(b.dataset.k));
      b.addEventListener('mouseenter', () => G.Audio.play('hover'));
    });
  };
  UI.pickDiff = function (k) {
    if (!G.Game.DIFFS[k] || UI.current !== 'diff') return;
    G.Settings.diff = k;
    G.saveSettings();
    G.Audio.play('ui');
    G.Game.start('solo');
  };

  // ---------------- co-op ----------------
  UI.renderCoop = function () {
    const N = G.Net;
    const off = !N.available();
    const note = $('coop-off');
    note.classList.toggle('hidden', !off);
    $('coop-on').classList.toggle('hidden', off);
    if (N.status === 'connecting') note.textContent = '연결을 준비하는 중...';
    else if (off) note.textContent = N.offNote || '여기서는 같이 하기를 쓸 수 없습니다. 혼자 하기는 할 수 있습니다.';
    const name = $('coop-name');
    if (document.activeElement !== name) name.value = N.name;
    const c = UI.pickedColor == null ? N.color : UI.pickedColor;
    $('coop-colors').querySelectorAll('.swatch').forEach((b) => b.classList.toggle('on', +b.dataset.c === c));
    if (N.reason) setStatus('coop-status', N.reason, true);
    // (nobody to play with: a room of one still starts, with AI teammates)
    else if (N.status !== 'joining') setStatus('coop-status', off ? '' : '함께할 사람이 없으면 방을 만들고 AI 동료를 넣으세요');
  };
  UI.renderLobby = function () {
    const N = G.Net;
    $('lobby-code').textContent = N.code || '-----';
    if (N.p2p && !UI.lobbyP2P) {
      UI.lobbyP2P = true;
      $('lobby-help').textContent = '친구가 초대 링크를 열면 바로 이 방에 들어옵니다. 게스트로도 됩니다.';
      $('btn-copy-code').textContent = '초대 링크 복사';
    }
    const list = N.lobbyList(), ul = $('lobby-roster');
    const host = N.isHost(), Gm = G.Game, dk = N.roomDiff(), inLobby = N.phase === 'lobby';
    // the seats: people, AI teammates (the host can change or remove them) and, for the host, a way
    // to fill the first empty seat with one. Only rebuilt when something changed (the lobby redraws
    // many times a second, and a rebuilt button swallows the click on it)
    const html = [];
    let addShown = false;
    for (let i = 0; i < 4; i++) {
      const it = list[i];
      if (!it) {
        if (host && inLobby && !addShown) { addShown = true; html.push('<li class="empty add"><button class="btn small" data-act="add">+ AI 동료 넣기</button></li>'); }
        else html.push('<li class="empty">빈 자리</li>');
        continue;
      }
      const chips = (it.host ? '<span class="chip">방장</span>' : '') + (it.me ? '<span class="chip me">나</span>' : '');
      const act = it.ai && host && inLobby ? `<span class="ai-act"><button class="btn small" data-act="cycle" data-k="${esc(it.key)}">캐릭터 바꾸기</button><button class="btn small ghost" data-act="del" data-k="${esc(it.key)}" aria-label="AI 빼기">✕</button></span>` : '';
      html.push(`<li${it.ai ? ' class="bot"' : ''}><i style="background:${G.HERO_PAL[it.color].css}"></i>${it.ai ? '<b class="ai-tag">AI</b>' : ''}<span class="nm">${esc(it.ai ? it.name.replace(/^AI /, '') : it.name)}</span>${chips}<em>${G.Classes.get(it.cls).name}</em>${act}</li>`);
    }
    const rosterHtml = html.join('');
    if (ul.dataset.v !== rosterHtml) { ul.dataset.v = rosterHtml; ul.innerHTML = rosterHtml; }
    if (!ul.dataset.wired) {
      ul.dataset.wired = '1';
      ul.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-act]');
        if (!b || !G.Net.isHost()) return;
        G.Audio.play('ui');
        if (b.dataset.act === 'add') G.Net.addAI();
        else if (b.dataset.act === 'cycle') G.Net.cycleAI(b.dataset.k);
        else if (b.dataset.act === 'del') G.Net.removeAI(b.dataset.k);
      });
    }
    // The lobby re-renders on every network update (many times a second). The buttons are made
    // once and only their state changes here; rebuilding them each time swallowed the host's clicks.
    const seg = $('lobby-diff');
    if (!seg.childElementCount) {
      seg.innerHTML = Gm.DIFF_KEYS.map((k) => `<button class="seg-b d-${k}" data-k="${k}">${Gm.DIFFS[k].name}</button>`).join('');
      seg.addEventListener('click', (e) => {
        const b = e.target.closest('.seg-b');
        if (!b || b.disabled || !G.Net.isHost()) return;
        G.Audio.play('ui');
        G.Net.setDiff(b.dataset.k);
      });
    }
    for (const b of seg.children) {
      b.classList.toggle('on', b.dataset.k === dk);
      b.disabled = !host;
    }
    $('lobby-diff-note').textContent = host ? '' : '방장이 정함';
    // characters: built once, then only marked (mine / taken by whom); a taken one can't be picked
    const grid = $('lobby-classes');
    if (!grid.childElementCount) {
      grid.innerHTML = G.Classes.order.map((id) => {
        const c = G.Classes.get(id);
        return `<button class="cls-card" data-c="${id}" style="--cc:${c.css}">${clsWindow(id)}<span class="cls-ico">${G.Icons.svg(c.emblem)}</span><b>${c.name}</b><small>${c.role}</small><i class="cls-who"></i></button>`;
      }).join('');
      grid.addEventListener('click', (e) => {
        const b = e.target.closest('.cls-card');
        if (b && !b.disabled && G.Net.setClass(b.dataset.c)) G.Audio.play('ui');
      });
      grid.addEventListener('mouseover', (e) => { const b = e.target.closest('.cls-card'); if (b) { UI.clsHover = b.dataset.c; renderClsInfo(); } });
      grid.addEventListener('mouseleave', () => { UI.clsHover = null; renderClsInfo(); });
    }
    const byCls = new Map(list.map((it) => [it.cls, it]));
    for (const b of grid.children) {
      const it = byCls.get(b.dataset.c), mine = !!it && it.me, who = b.querySelector('.cls-who');
      b.classList.toggle('mine', mine);
      // (an AI teammate's character can still be taken: the bot moves to another)
      b.disabled = !!it && !mine && !it.ai;
      who.textContent = it ? (mine ? '나' : it.name) : '';
      who.style.display = it ? '' : 'none';
    }
    renderClsInfo();
    // what a bigger party changes, for the people in the room right now
    const pa = Gm.PARTY(Math.max(1, list.length)), x = (v) => '×' + (Math.round(v * 100) / 100);
    const bots = list.filter((it) => it.ai).length, people = list.length - bots;
    const party = (pa.pc < 2 ? '<span>인원이 늘면 섬이 넓어지고 적이 강해집니다</span>'
      : `<b class="lp-n">${pa.pc}명</b>` + [['섬 넓이', pa.area], ['적 수', pa.count], ['적 체력', pa.hp], ['적 공격력', pa.dmg], ['보스 체력', pa.boss]]
        .map((q) => `<span>${q[0]} <b>${x(q[1])}</b></span>`).join('')) + (bots ? `<span>AI 실력 <b>${G.AI.profile(dk).name}</b></span>` : '');
    const lp = $('lobby-party');
    if (lp.dataset.v !== party) { lp.dataset.v = party; lp.innerHTML = party; }
    $('btn-lobby-start').classList.toggle('hidden', !host);
    // co-op needs a partner (a person or an AI teammate): the host can start once there are two
    $('btn-lobby-start').disabled = N.status !== 'inroom' || list.length < Gm.COOP_MIN;
    const wait = N.waiting();
    if (N.reason) setStatus('lobby-status', N.reason, true);
    else if (!N.connected) setStatus('lobby-status', '연결이 끊겼습니다. 다시 연결하는 중...', true);
    else if (host && N.oddGuest) setStatus('lobby-status', '버전이 다른 사람이 들어오려 합니다. 그쪽에 새로고침을 부탁하세요', true);
    else if (host && list.length < Gm.COOP_MIN) setStatus('lobby-status', '2명부터 시작할 수 있습니다. 친구를 기다리거나 AI 동료를 넣으세요');
    else if (host) setStatus('lobby-status', (bots ? `${people}명 + AI ${bots}명` : list.length + '명') + ' 입장');
    else setStatus('lobby-status', wait || '방장이 시작하기를 기다리는 중', !!wait && !wait.endsWith('...'));
  };

  // each character's own stained-glass window (its colours, its pattern, its emblem in the middle)
  const clsWindow = (id) => `<svg class="cls-win" viewBox="14 22 202 158" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${G.Icons.window(id, { medal: true })}</svg>`;
  // a character's sheet: how hard it is to play, trait, basic attack, three skills, ultimate
  const TIER = ['', '쉬움', '보통', '어려움'];
  function clsInfoHtml(c, extra = '') {
    const m = G.Mobile.on;
    const keys = m ? ['1번', '2번', '3번', '궁극기'] : ['우클릭', 'Q', 'E', 'R'];
    const how = (s) => `<i class="how">${G.Classes.HOW[s.kind][m ? 1 : 0]}</i>`;
    const tier = c.tier ? `<span class="tier t${c.tier}" title="다루기 ${TIER[c.tier]}">${'<i></i>'.repeat(c.tier)}${'<i class="off"></i>'.repeat(3 - c.tier)}<span>다루기 ${TIER[c.tier]}</span></span>` : '';
    return `<h4>${c.name} <small>${c.role}</small>${tier}</h4>` + extra +
      `<p class="trait"><em>특성</em><b>${c.trait.name}</b> ${c.trait.desc}</p>` +
      `<ul><li><kbd>${m ? '오른쪽' : '좌클릭'}</kbd><b>${c.basic.name}</b>${c.basic.desc}</li>` +
      c.skills.map((s, i) => `<li><kbd>${keys[i]}</kbd><b>${s.name}</b>${how(s)}${s.desc}</li>`).join('') +
      `<li><kbd>${keys[3]}</kbd><b>${c.ult.name}</b>${c.ult.desc}</li></ul>`;
  }
  // A character sheet sits in a slot as tall as the tallest of the twenty-one at this width. Pointing
  // at a character with a longer sheet used to grow the panel, which (centred, or scrolled to its foot)
  // moved the grid under the pointer onto another character, whose sheet moved it back: the screen
  // shook. The slot is bare, so the sheet's frame still hugs its own text. Measured again when the
  // screen opens, the width changes or the fonts arrive.
  function fitSheet(el, html) {
    const slot = el.parentElement, w = slot.clientWidth;
    if (!w || +slot.dataset.fitW === w) return;
    const keep = el.innerHTML;
    slot.style.minHeight = '';
    let max = 0;
    // (offsetHeight is in the panel's own pixels, as min-height is: a phone draws the panel zoomed and
    // the on-screen size would come out short. It rounds, so one pixel more: a fraction left over still
    // nudged the panel when the tallest showed)
    for (const id of G.Classes.order) { el.innerHTML = html(id); max = Math.max(max, slot.offsetHeight); }
    el.innerHTML = keep;
    slot.style.minHeight = max + 1 + 'px';
    slot.dataset.fitW = w;
  }
  const lobbySheet = (id) => clsInfoHtml(G.Classes.get(id));
  const soloSheet = (id) => clsInfoHtml(G.Classes.get(id), recLine(id));
  function refitSheets(force) {
    for (const k of ['solo-cls-info', 'lobby-cls-info']) if (force) $(k).parentElement.dataset.fitW = '';
    if (UI.current === 'chars') fitSheet($('solo-cls-info'), soloSheet);
    if (UI.current === 'lobby') fitSheet($('lobby-cls-info'), lobbySheet);
  }
  addEventListener('resize', () => refitSheets(false));
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => refitSheets(true));
  // the lobby: the chosen (or hovered) character
  function renderClsInfo() {
    fitSheet($('lobby-cls-info'), lobbySheet);
    const id = UI.clsHover || G.Net.classOf(G.Net.me);
    if (UI.clsInfoKey === id) return;
    UI.clsInfoKey = id;
    $('lobby-cls-info').innerHTML = lobbySheet(id);
  }

  // ---------------- solo: character screen ----------------
  // 'with the falconer': 로 after a vowel or ㄹ, 으로 after any other final consonant
  const ro = (w) => { const k = w.charCodeAt(w.length - 1) - 0xac00; return w + (k < 0 || k > 11171 || k % 28 === 0 || k % 28 === 8 ? '로' : '으로'); };
  UI.renderChars = function () {
    const grid = $('solo-classes');
    if (!grid.childElementCount) {
      grid.innerHTML = G.Classes.order.map((id) => {
        const c = G.Classes.get(id);
        return `<button class="cls-card" data-c="${id}" style="--cc:${c.css}">${clsWindow(id)}<span class="cls-ico">${G.Icons.svg(c.emblem)}</span><b>${c.name}</b><small>${c.role}</small><i class="cls-rec"></i></button>`;
      }).join('');
      grid.addEventListener('click', (e) => { const b = e.target.closest('.cls-card'); if (b) UI.pickSolo(b.dataset.c); });
      grid.addEventListener('dblclick', (e) => { const b = e.target.closest('.cls-card'); if (b) { UI.pickSolo(b.dataset.c); UI.show('diff'); } });
      // (the gaps between cards keep the last one: crossing them doesn't flash the chosen one's sheet)
      grid.addEventListener('mouseover', (e) => { const b = e.target.closest('.cls-card'); if (b) { UI.soloHover = b.dataset.c; renderSoloInfo(); } });
      grid.addEventListener('mouseleave', () => { UI.soloHover = null; renderSoloInfo(); });
    }
    // each card shows how far that character has been
    const R = G.Save.rec();
    for (const b of grid.children) {
      const r = R.cls[b.dataset.c];
      b.classList.toggle('mine', b.dataset.c === G.Game.soloClass);
      b.querySelector('.cls-rec').textContent = r && r.n > 0 ? '최고 ' + (r.wave | 0) + '스테이지' : '';
    }
    UI.soloHover = null;
    UI.soloInfoKey = null;
    $('solo-cls-info').parentElement.dataset.fitW = '';
    renderSoloInfo();
  };
  UI.pickSolo = function (id) {
    if (!G.Classes.valid(id)) return;
    if (G.Game.soloClass !== id) G.Audio.play('ui');
    G.Game.soloClass = id;
    G.Settings.soloClass = id;
    G.saveSettings();
    for (const b of $('solo-classes').children) b.classList.toggle('mine', b.dataset.c === id);
    UI.soloHover = null;
    renderSoloInfo();
  };
  // a character's line in the records book, over its sheet
  function recLine(id) {
    const r = G.Save.rec().cls[id], n = r ? r.n | 0 : 0;
    return n > 0
      ? `<p class="cls-rec-line"><span><b>${n}</b>판</span><span>승리 <b>${r.w | 0}</b></span><span>최고 <b>${r.wave | 0}</b>스테이지</span><span>최고 점수 <b>${U.fmtNum(r.score || 0)}</b></span></p>`
      : '<p class="cls-rec-line none">플레이 기록 없음</p>';
  }
  function renderSoloInfo() {
    const id = UI.soloHover || G.Game.soloClass, el = $('solo-cls-info');
    $('btn-chars-next').textContent = ro(G.Classes.get(G.Game.soloClass).name) + ' 결정';
    fitSheet(el, soloSheet);
    if (UI.soloInfoKey === id) return;
    UI.soloInfoKey = id;
    el.innerHTML = soloSheet(id);
  }

  // ---------------- records ----------------
  UI.recTab = 'sum';
  const num = (v) => (Number.isFinite(+v) && +v >= 0 ? +v : 0);
  const fmtDur = (s) => { s = Math.floor(num(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return h ? h + '시간 ' + m + '분' : m ? m + '분' : s + '초'; };
  const when = (ts) => {
    ts = num(ts);
    if (!ts) return '';
    const d = new Date(ts), now = new Date(), ago = (now - d) / 1000;
    if (ago < 60) return '방금';
    if (ago < 3600) return Math.floor(ago / 60) + '분 전';
    const hm = (d.getHours() < 12 ? '오전 ' : '오후 ') + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) return '오늘 ' + hm;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    if (d.toDateString() === y.toDateString()) return '어제 ' + hm;
    return (d.getFullYear() !== now.getFullYear() ? d.getFullYear() + '년 ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + hm;
  };
  const RES = { win: ['승리', 'win'], lose: ['패배', 'lose'], quit: ['포기', 'quit'], ended: ['중단', 'quit'] };
  UI.renderRecords = function (tab) {
    if (tab) UI.recTab = tab;
    const t = UI.recTab;
    document.querySelectorAll('.rec-tab').forEach((b) => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $('rec-body').innerHTML = t === 'cls' ? recClasses() : t === 'hist' ? recHistory() : recSummary();
    // one footnote, for whichever page is open
    // (an account linked to the server keeps its records there too)
    const A = G.Account, who = A.guest ? '게스트 기록, ' : A.cur ? A.name + ' 계정 기록, ' : '', where = !A.guest && A.cur && A.ck ? '서버에도 저장됩니다.' : '이 브라우저에만 저장됩니다.';
    document.querySelector('.rec-note').textContent = (t === 'cls' ? '혼자 하기와 같이 하기 합산 (같이 하기 점수는 팀 점수). ' : t === 'hist' ? '최근 40판까지. ' : '') + who + where;
  };
  function recSummary() {
    const d = G.Save.data, R = G.Save.rec(), Gm = G.Game;
    const runs = num(d.runs), wins = num(d.wins);
    let fav = null;
    for (const id of G.Classes.order) { const r = R.cls[id]; if (r && num(r.n) > 0 && (!fav || num(r.n) > num(R.cls[fav].n))) fav = id; }
    // the two records that matter, large; the rest as a ledger
    const bw = num(d.bestWave) | 0;
    let html = `<div class="rec-hero"><div><small>최고 점수</small><b class="best">${U.fmtNum(num(d.best))}</b></div>` +
      `<div><small>최고 스테이지</small><b>${bw}${bw <= 15 ? '<i>/ 15</i>' : ''}</b>${bw > 15 ? '<em>무한 모드</em>' : bw === 15 ? '<em>완주</em>' : ''}</div></div>`;
    const rows = [
      ['플레이', U.fmtNum(runs) + '판', R.solo + R.coop > 0 ? `혼자 ${R.solo}, 같이 ${R.coop}` : ''],
      ['승리', U.fmtNum(wins) + '번', runs ? '승률 ' + Math.round((wins / runs) * 100) + '%' : ''],
      ['플레이 시간', fmtDur(R.time), ''],
      ['총 처치', U.fmtNum(num(d.totalKills)), ''],
      ['보스 처치', U.fmtNum(R.bosses), ''],
      ['최고 연속 처치', U.fmtNum(R.combo), ''],
    ];
    html += '<div class="ledger">' + rows.map((x) => `<div><span>${x[0]}${x[2] ? `<small>${x[2]}</small>` : ''}</span><b>${x[1]}</b></div>`).join('') + '</div>';
    if (fav) {
      const c = G.Classes.get(fav), r = R.cls[fav];
      html += `<div class="rec-fav" style="--cc:${c.css}"><span class="rf-ico">${G.Icons.svg(c.emblem)}</span><span><small>가장 많이 한 캐릭터</small><b>${c.name}</b></span>` +
        `<em><span>${num(r.n)}판</span><span>최고 ${num(r.wave) | 0}스테이지</span><span>${U.fmtNum(num(r.score))}점</span></em></div>`;
    }
    const cell = (k) => {
      const r = R.diff[k];
      if (!r || !(num(r.n) > 0)) return '<td class="none">-</td>';
      return `<td><b>${num(r.wave) | 0}</b>스테이지<span class="pts">${U.fmtNum(num(r.score))}점</span><small>${num(r.w)}승 / ${num(r.n)}판</small></td>`;
    };
    html += '<h3 class="rec-h">난이도별 최고 기록</h3><table class="rec-table"><thead><tr><th>난이도</th><th>혼자 하기</th><th>같이 하기</th></tr></thead><tbody>' +
      Gm.DIFF_KEYS.map((k) => `<tr><th class="d-${k}"><i></i>${Gm.DIFFS[k].name}</th>${cell('solo:' + k)}${cell('coop:' + k)}</tr>`).join('') + '</tbody></table>';
    return html;
  }
  function recClasses() {
    const R = G.Save.rec();
    let top = null;
    for (const id of G.Classes.order) { const r = R.cls[id]; if (r && num(r.n) > 0 && (!top || num(r.wave) > num(R.cls[top].wave) || (num(r.wave) === num(R.cls[top].wave) && num(r.score) > num(R.cls[top].score)))) top = id; }
    const rows = G.Classes.order.map((id) => {
      const c = G.Classes.get(id), r = R.cls[id], n = r ? num(r.n) : 0;
      const badge = id === top ? '<em class="rc-top">최고 기록</em>' : '';
      if (!n) return `<div class="rc-row none" style="--cc:${c.css}"><span class="rc-name"><i>${G.Icons.svg(c.emblem)}</i><b>${c.name}</b></span><span class="rc-empty">기록 없음</span></div>`;
      return `<div class="rc-row" style="--cc:${c.css}"><span class="rc-name"><i>${G.Icons.svg(c.emblem)}</i><b>${c.name}</b>${badge}</span>` +
        `<span>${n}</span><span>${num(r.w)}</span><span><b>${num(r.wave) | 0}</b></span><span>${U.fmtNum(num(r.score))}</span><span class="rc-x">${U.fmtNum(num(r.kills))}</span><span class="rc-x">${fmtDur(r.time)}</span></div>`;
    }).join('');
    return '<div class="rec-cls"><div class="rc-row head"><span>캐릭터</span><span>판</span><span>승리</span><span>최고 스테이지</span><span>최고 점수</span><span class="rc-x">처치</span><span class="rc-x">플레이 시간</span></div>' +
      rows + '</div>';
  }
  function recHistory() {
    const R = G.Save.rec(), Gm = G.Game, UP = G.Upgrades;
    if (!R.hist.length) return '<p class="rec-empty">아직 기록이 없습니다.</p>';
    const items = R.hist.map((h, i) => {
      const c = G.Classes.get(h.c), dk = Gm.DIFFS[h.d] ? h.d : 'normal', res = RES[h.res] || RES.quit;
      const wave = num(h.wave) | 0, coop = h.m === 'coop', mode = coop ? '같이 ' + U.clamp(num(h.pc) | 0, 2, 4) + '인' : '혼자';
      const stats = [['레벨', num(h.lv) | 0], ['처치', U.fmtNum(num(h.kills))], ['시간', U.fmtTime(num(h.time))], ['보스', num(h.boss) | 0], ['엘리트', num(h.elite) | 0],
        ['최대 연속', num(h.combo) | 0], ['영혼 파편', '+' + (num(h.sh) | 0)]];
      if (!coop && num(h.dmg) > 0) stats.push(['준 피해', U.fmtNum(num(h.dmg))]);
      const cards = (Array.isArray(h.cards) ? h.cards : []).map((q) => {
        const d = Array.isArray(q) && UP.byId[q[0]];
        if (!d) return '';
        const lv = U.clamp(num(q[1]) | 0, 1, 99);
        return `<span class="rh-card r-${d.rarity}" title="${U.esc(UP.nameOf(d, { cls: c }))}${lv > 1 ? ' ' + lv + '단계' : ''}">${G.Icons.svg(d.icon)}${lv > 1 ? `<b>${lv}</b>` : ''}</span>`;
      }).join('');
      const team = coop && Array.isArray(h.team) ? h.team.filter(Array.isArray).map((q) => `<span>${U.esc(U.clean(q[0], 12) || '동료')} <small>${G.Classes.get(q[1]).name}</small></span>`).join('') : '';
      return `<li class="rh-item" style="--cc:${c.css}">` +
        `<div class="rh-main"><span class="rh-res ${res[1]}">${res[0]}</span>` +
        `<span class="rh-char"><i>${G.Icons.svg(c.emblem)}</i><b>${c.name}</b></span>` +
        `<span class="rh-meta"><em class="d-${dk}">${Gm.DIFFS[dk].name}</em>${mode}</span>` +
        `<span class="rh-stage">${h.res === 'win' && wave > 15 ? '무한 ' : ''}<b>${wave}</b>스테이지</span>` +
        `<span class="rh-score"><b>${U.fmtNum(num(h.score))}</b>점${h.best ? '<i class="rh-best">최고</i>' : ''}</span>` +
        `<span class="rh-when">${when(h.at)}</span><span class="rh-arrow"></span></div>` +
        `<div class="rh-more"><div class="rh-stats">${stats.map((s) => `<span><small>${s[0]}</small><b>${s[1]}</b></span>`).join('')}</div>` +
        `<div class="rh-sub">고른 카드</div><div class="rh-cards">${cards || '<span class="muted small">카드 없음</span>'}</div>` +
        (team ? `<div class="rh-sub">함께한 동료</div><div class="rh-team">${team}</div>` : '') + '</div></li>';
    }).join('');
    return `<ul class="rec-hist">${items}</ul>`;
  }

  // ---------------- toasts / banners ----------------
  UI.toast = function (msg, cls = '', life = 2.4) {
    const el = document.createElement('div');
    el.className = 'toast ' + cls;
    el.style.setProperty('--life', life + 's');
    el.textContent = msg;
    E.toasts.appendChild(el);
    while (E.toasts.children.length > 4) E.toasts.firstChild.remove();
    setTimeout(() => el.remove(), (life + 0.5) * 1000);
  };
  UI.banner = function (title, sub = '', cls = '') {
    const b = E.banner;
    b.className = '';
    b.querySelector('.banner-title').textContent = title;
    b.querySelector('.banner-sub').textContent = sub;
    void b.offsetWidth;
    b.className = 'show ' + cls;
  };
  UI.bossBar = function (on, name, sub) {
    E['boss-bar'].classList.toggle('hidden', !on);
    if (on) { E['boss-name'].textContent = name; E['boss-sub'].textContent = sub || ''; bossTrail = 1; bossFrac = 1; }
  };
  UI.bossHp = function (f) { bossFrac = Math.max(0, f); };
  UI.hitMarker = function () { hitT = 0.08; };
  UI.fireKick = function () { fireT = 0.06; };

  // ---------------- HUD ----------------
  const _sp = { x: 0, y: 0, vis: false };
  let viewKey = null; // what the skill bar last showed (the druid's form, the bard's song)
  UI.update = function (dt) {
    const P = G.Player, Gm = G.Game, s = P.stats, mp = Gm.mode !== 'solo';
    const m = G.Input.mouse;
    E.crosshair.style.transform = `translate(${m.x}px, ${m.y}px)`;
    hitT -= dt; fireT -= dt;
    E.crosshair.classList.toggle('hit', hitT > 0);
    E.crosshair.classList.toggle('fire', fireT > 0);

    const maxHp = Math.max(1, P.maxHp || s.maxHp);
    const hpF = U.clamp(P.hp / maxHp, 0, 1);
    hpTrail = hpTrail > hpF ? Math.max(hpF, hpTrail - dt * 0.6) : hpF;
    E['hp-fill'].style.transform = `scaleX(${hpF})`;
    E['hp-trail'].style.transform = `scaleX(${hpTrail})`;
    E['hp-fill'].classList.toggle('low', hpF < 0.3 && P.alive);
    E['lowhp-overlay'].classList.toggle('on', hpF < 0.3 && P.alive);
    E['hp-text'].textContent = Math.ceil(P.hp) + ' / ' + Math.round(maxHp);
    const ultMax = (P.cls.ultDur || G.Hero.ULT_TIME) + (s.avatar ? 2 : 0), un = P.cls.ult.name;
    E['ult-fill'].style.width = (P.ultT > 0 ? P.ultT / ultMax : P.ult / 100) * 100 + '%';
    E['ult-fill'].classList.toggle('ready', P.ult >= 100);
    E['ult-text'].textContent = P.ultT > 0 || P.ult >= 100 ? un : un + ' ' + Math.floor(P.ult) + '%';
    E['lvl-num'].textContent = Gm.team.lv;
    E['xp-fill'].style.width = U.clamp(Gm.team.xp / Gm.team.xpNext, 0, 1) * 100 + '%';
    E['xp-text'].textContent = '경험치 ' + Math.floor(Gm.team.xp) + ' / ' + Gm.team.xpNext;

    E['wave-label'].textContent = Gm.waveLabel();
    E['wave-label'].classList.toggle('boss', Gm.isBossWave());
    // difficulty, and in co-op how many are in (only rewritten when it changes)
    const di = Gm.diffInfo(), tag = di.name + (mp ? '|' + Gm.players() : '');
    if (E['diff-tag'].dataset.v !== tag) {
      E['diff-tag'].dataset.v = tag;
      E['diff-tag'].innerHTML = esc(di.name) + (mp ? `<small>${Gm.players()}인</small>` : '');
      E['diff-tag'].style.color = di.css;
    }
    E['wave-sub'].textContent = Gm.waveSub();
    E.wpFill.style.width = Gm.waveProgress() * 100 + '%';
    E.score.textContent = U.fmtNum(Gm.score);
    E['combo-box'].classList.toggle('active', Gm.combo > 1);
    E['combo-mult'].textContent = '×' + Gm.comboMult().toFixed(1);
    E['combo-count'].textContent = Gm.combo > 1 ? Gm.combo + '연속' : '';
    E.comboBar.style.width = U.clamp(Gm.comboT / 2.6, 0, 1) * 100 + '%';
    E['shards-count'].textContent = Gm.shardsEarned();
    E.timer.textContent = U.fmtTime(Gm.time);
    E.kills.textContent = Gm.stats.kills;

    // the three skills: cooldown, and a bar while one is charged or held
    ['rmb', 'q', 'e'].forEach((k, j) => {
      const i = j + 1, sk = P.cls.skills[j], charging = P.charging && P.chgSlot === i, chan = P.chan === i;
      setCd(k, P.cd['s' + i], charging || chan);
      // a character may light one up (the astrologer's rising constellation)
      E.ab[k].el.classList.toggle('hot', !!(P.cls.hot && P.cls.hot(P, i)));
      const bar = E.ab[k].charge;
      if (bar) bar.style.width = (charging ? P.lanceCharge * 100 : chan ? (1 - P.chanT / (sk.maxOf ? sk.maxOf(P) : sk.max || 3)) * 100 : 0) + '%';
    });
    const lm = E.ab.lmb;
    lm.el.classList.toggle('active', m.left && P.alive);
    // a skill bar that changes with the character's state (the druid's form, the bard's song)
    if (P.cls.viewKey && P.cls.viewKey(P) !== viewKey) { UI.setHero(P); G.Touch.setHero(P); }
    // the gunslinger's six rounds, and a reload; souls and momentum
    const res = P.cls.resource;
    if (P.cls.ammo) {
      if (lm.pips.children.length !== P.cls.ammo) { lm.pips.innerHTML = '<i></i>'.repeat(P.cls.ammo); lm.pips.classList.remove('res'); }
      [...lm.pips.children].forEach((p, i) => p.classList.toggle('on', i < P.ammo));
      lm.txt.textContent = P.reloadT > 0 ? P.reloadT.toFixed(1) : '';
      lm.cd.style.setProperty('--cd', P.reloadT > 0 ? 1 : 0);
    } else if (res) {
      if (lm.pips.children.length !== res.max) { lm.pips.innerHTML = '<i></i>'.repeat(res.max); lm.pips.classList.add('res'); lm.el.title = P.cls.basic.name + ' (' + res.name + ')'; }
      const n = Math.round(P.res || 0);
      [...lm.pips.children].forEach((p, i) => p.classList.toggle('on', i < n));
      lm.txt.textContent = n > 0 ? String(n) : '';
    } else if (lm.pips.childElementCount) { lm.pips.innerHTML = ''; lm.pips.classList.remove('res'); lm.txt.textContent = ''; lm.cd.style.setProperty('--cd', 0); }
    const d = E.ab.dash;
    if (d.pips.children.length !== s.dashCharges) d.pips.innerHTML = '<i></i>'.repeat(s.dashCharges);
    [...d.pips.children].forEach((p, i) => p.classList.toggle('on', i < P.dashCharges));
    d.cd.style.setProperty('--cd', P.dashCharges > 0 ? 0 : 1 - P.dashRecharge / s.dashCd);
    d.txt.textContent = P.dashCharges > 0 ? '' : Math.max(0, s.dashCd - P.dashRecharge).toFixed(1);
    const r = E.ab.r;
    r.cd.style.setProperty('--cd', P.ultT > 0 ? 0 : 1 - P.ult / 100);
    r.el.classList.toggle('ready', P.ult >= 100);
    r.el.classList.toggle('active', P.ultT > 0);
    // held on R: the slot stays pressed and says how it goes off
    const aiming = !!P.ultAim;
    if (r.aiming !== aiming) { r.aiming = aiming; r.el.classList.toggle('aiming', aiming); r.key = r.key || r.el.querySelector('.ab-key'); if (r.key) r.key.textContent = aiming ? '떼면 시전' : 'R'; }
    r.txt.textContent = P.ult >= 100 || P.ultT > 0 ? '' : Math.floor(P.ult) + '%';

    if (!E['boss-bar'].classList.contains('hidden')) {
      bossTrail = bossTrail > bossFrac ? Math.max(bossFrac, bossTrail - dt * 0.35) : bossFrac;
      E['boss-fill'].style.transform = `scaleX(${bossFrac})`;
      E['boss-trail'].style.transform = `scaleX(${bossTrail})`;
    }

    updateTeam(mp);
    updateTags(mp);
    E.spectate.classList.toggle('hidden', !(mp && !P.alive && Gm.state === 'playing'));
    const waiting = mp ? Gm.waitingNames() : [];
    const showWait = mp && !Gm.picksPending() && waiting.length > 0;
    E.pickwait.classList.toggle('hidden', !showWait);
    if (showWait) E.pickwait.textContent = waiting.join(', ') + ' 카드 고르는 중';
    // co-op card screen: the fight goes on, so the choice has a clock and the chooser a shield
    if (mp && UI.current === 'levelup' && UI.cards) {
      const left = Math.max(0, COOP_PICK_S - (performance.now() - UI.cardsAt) / 1000);
      E['levelup-wait'].textContent = Math.ceil(left) + '초 뒤 자동 선택 (고르는 동안 무적)';
      if (left <= 0) UI.pickCard(Math.floor(Math.random() * UI.cards.length));
    } else E['levelup-wait'].textContent = '';

    mmT -= dt;
    if (mmT <= 0) { mmT = 1 / 20; drawMinimap(); }
    if (G.Settings.showFps) {
      fpsN++; fpsT += dt;
      if (fpsT >= 0.5) { E.fps.textContent = Math.round(fpsN / fpsT) + ' FPS / 적 ' + G.Enemies.count(); fpsN = 0; fpsT = 0; }
    } else E.fps.textContent = '';
    if (Gm.state === 'playing' && !perfWarned) {
      perfT += dt; perfN++;
      if (perfT > 10) {
        perfWarned = true;
        if (perfN / perfT < 35 && G.Settings.quality !== 'low') UI.toast('화면이 끊기면 설정에서 그래픽을 낮추세요', 'warn', 6);
      }
    }
  };
  function setCd(k, v, active) {
    const a = E.ab[k];
    if (v > (cdLast[k] || 0) + 0.01) cdMax[k] = v;
    cdLast[k] = v;
    a.cd.style.setProperty('--cd', v > 0 && cdMax[k] ? v / cdMax[k] : 0);
    a.txt.textContent = v > 0 ? (v >= 10 ? Math.ceil(v) : v.toFixed(1)) : '';
    if (v <= 0 && !a.ready) { a.ready = true; a.el.classList.remove('ready-flash'); void a.el.offsetWidth; a.el.classList.add('ready-flash'); }
    if (v > 0) a.ready = false;
    a.el.classList.toggle('active', !!active);
  }
  function updateTeam(mp) {
    const others = mp ? G.Heroes.list.filter((h) => h !== G.Player) : [];
    const key = others.map((h) => h.key + h.colorIdx + h.name).join('|');
    if (key !== teamKey) {
      teamKey = key;
      E.team.innerHTML = others.map((h) => `<div class="mate" data-k="${U.esc(h.key)}"><i style="background:${h.pal.css}"></i><span></span><div class="mbar"><div></div></div></div>`).join('');
      E.team.querySelectorAll('.mate').forEach((el, i) => { el.querySelector('span').textContent = others[i].name || '동료'; });
    }
    E.team.querySelectorAll('.mate').forEach((el, i) => {
      const h = others[i];
      if (!h) return;
      el.classList.toggle('dead', !h.alive);
      el.querySelector('.mbar div').style.transform = `scaleX(${U.clamp(h.hp / Math.max(1, h.maxHp), 0, 1)})`;
    });
  }
  function updateTags(mp) {
    const seen = new Set();
    if (mp) {
      for (const h of G.Heroes.list) {
        if (h === G.Player) continue;
        seen.add(h.key);
        let el = tags.get(h.key);
        if (!el) {
          el = document.createElement('div');
          el.className = 'tag';
          el.innerHTML = `<i style="background:${h.pal.css}"></i><span></span>`;
          E['tags-layer'].appendChild(el);
          tags.set(h.key, el);
        }
        el.querySelector('span').textContent = h.name || '동료';
        el.classList.toggle('dead', !h.alive);
        G.Render.toScreen(h.x, h.y + 3.1, h.z, _sp);
        el.style.display = _sp.vis ? 'block' : 'none';
        el.style.transform = `translate(${_sp.x.toFixed(0)}px, ${_sp.y.toFixed(0)}px) translate(-50%, -100%)`;
      }
    }
    for (const [k, el] of tags) if (!seen.has(k)) { el.remove(); tags.delete(k); }
  }
  UI.clearTags = function () { for (const el of tags.values()) el.remove(); tags.clear(); teamKey = ''; E.team.innerHTML = ''; };

  function drawMinimap() {
    const c = E.mm, W = 200, R = G.World.ARENA_R, k = 88 / (R + 4);
    c.clearRect(0, 0, W, W);
    c.save();
    c.translate(W / 2, W / 2);
    c.fillStyle = '#2b3a2c';
    c.beginPath(); c.arc(0, 0, R * k, 0, U.TAU); c.fill();
    c.strokeStyle = '#5a4a3a'; c.lineWidth = 2; c.stroke();
    c.fillStyle = '#15110d';
    for (const o of G.World.obstacles) { if (o.off) continue; c.beginPath(); c.arc(o.x * k, o.z * k, Math.max(1.5, o.r * k), 0, U.TAU); c.fill(); }
    c.strokeStyle = G.World.altarActive ? '#f6d27a' : '#8a7a62';
    c.lineWidth = 1.5;
    c.beginPath(); c.arc(0, 0, G.World.altar.r * k, 0, U.TAU); c.stroke();
    for (const ch of G.Pickups.chests) if (!ch.open) { c.fillStyle = '#f6d27a'; c.fillRect(ch.x * k - 3, ch.z * k - 3, 6, 6); }
    for (const e of G.Enemies.list) {
      if (!e.alive) continue;
      c.fillStyle = e.elite ? '#f6d27a' : e.spawnT > 0 ? '#a89a82' : '#e0505e';
      const s = e.elite ? 3.4 : e.type === 'brute' ? 3 : 2;
      c.fillRect(e.x * k - s / 2, e.z * k - s / 2, s, s);
    }
    if (G.Bosses.active && G.Bosses.active.alive) {
      c.fillStyle = '#f08c93';
      for (const t of G.Bosses.targets) { c.beginPath(); c.arc(t.x * k, t.z * k, Math.max(2.5, t.r * k), 0, U.TAU); c.fill(); }
    }
    for (const h of G.Heroes.list) {
      if (!h.alive || h === G.Player) continue;
      c.save();
      c.translate(h.x * k, h.z * k);
      c.rotate(Math.PI / 4);
      c.fillStyle = h.pal.css; c.strokeStyle = '#15110d'; c.lineWidth = 1.5;
      c.fillRect(-3.5, -3.5, 7, 7); c.strokeRect(-3.5, -3.5, 7, 7);
      c.restore();
    }
    const P = G.Player;
    if (P.alive) {
      c.save();
      c.translate(P.x * k, P.z * k);
      c.rotate(P.facing);
      c.fillStyle = '#efe5cf'; c.strokeStyle = '#15110d'; c.lineWidth = 1.5;
      c.beginPath(); c.moveTo(7, 0); c.lineTo(-4, 4.5); c.lineTo(-2, 0); c.lineTo(-4, -4.5); c.closePath(); c.fill(); c.stroke();
      c.restore();
    }
    c.restore();
  }

  // a skill card shows the skill of the character holding it (the pyromancer's flame, not a lance)
  const SKILL_CARD = { lance: 0, glacial: 1, meteor: 2 };
  const cardIcon = (d, P) => (P && P.cls && SKILL_CARD[d.id] != null ? P.cls.skills[SKILL_CARD[d.id]].icon : d.icon);
  UI.renderUpgradeList = function () {
    const P = G.Player, UP = G.Upgrades, ids = P ? P.up.order.filter((id) => UP.byId[id]) : [];
    const name = (d) => { const fm = P.cls.cardForm ? P.cls.cardForm(d) : null; return [UP.nameOf(d, P), fm]; };
    E['upgrade-list'].innerHTML = ids.map((id) => {
      const d = UP.byId[id], [nm, fm] = name(d);
      return `<div class="upg r-${d.rarity}" title="${U.esc(nm + (fm ? ' (' + fm.t + ')' : ''))}">${G.Icons.svg(cardIcon(d, P))}<b>${P.up.levels[id]}</b></div>`;
    }).join('');
    // the pause screen spells the build out: no hovering for names on a phone
    $('pause-build').innerHTML = ids.length ? `<div class="pb-head">고른 카드<b>${ids.reduce((n, id) => n + P.up.levels[id], 0)}</b></div><div class="pb-list">` + ids.map((id) => {
      const d = UP.byId[id], [nm, fm] = name(d), lv = P.up.levels[id], fb = id[0] === '_';
      const lvTxt = !fb && d.max > 1 && d.max <= 10 ? `${lv}<i>/${d.max}</i>` : lv > 1 ? `×${lv}` : '';
      return `<div class="pb-row r-${d.rarity}"><span class="pb-ico">${G.Icons.svg(cardIcon(d, P))}</span>` +
        `<span class="pb-name">${U.esc(nm)}${fm && fm.k !== 'both' ? `<small>${fm.t}</small>` : ''}</span><b>${lvTxt}</b></div>`;
    }).join('') + '</div>' : '<span class="muted small">고른 카드 없음</span>';
  };

  // ---------------- cards ----------------
  // A card only counts if the press STARTS on it after the cards have settled (0.7s), so a held
  // attack button or a frantic click while fighting can never pick one by accident.
  UI.showLevelUp = function (cards, opts = {}) {
    UI.cards = cards;
    UI.cardOpts = opts;
    UI.cardsAt = performance.now();
    UI.armAt = UI.cardsAt + ARM_MS;
    $('screen-levelup').classList.toggle('coop', G.Game.mode !== 'solo');
    UI.downIdx = -1;
    $('levelup-title').textContent = opts.title || '레벨 업';
    $('levelup-sub').textContent = opts.sub || '카드 한 장을 고르세요';
    const P = G.Player, UP = G.Upgrades, cid = P.cls.id;
    // every character draws its cards in its own glass
    E['levelup-cards'].innerHTML = cards.map((d, i) => {
      const lv = UP.level(P, d.id), fb = d.id[0] === '_';
      // a diamond per level: the ones taken, the one this pick adds, the ones still to come
      const lvTxt = fb || d.max <= 1 ? '' : d.max > 10 ? `${lv} → ${lv + 1} / ${d.max}`
        : '<i class="on"></i>'.repeat(lv) + '<i class="next"></i>' + '<i></i>'.repeat(Math.max(0, d.max - lv - 1));
      const lvTitle = fb || d.max <= 1 ? '' : ` title="${lv + 1} / ${d.max}단계"`;
      // a character with more than one form says which of them the card works for (the druid)
      const fm = !fb && P.cls.cardForm ? P.cls.cardForm(d) : null;
      return `<div class="card arming r-${d.rarity}" data-i="${i}" data-cls="${cid}" style="--cc:${P.cls.css}">
        <svg class="card-art" viewBox="0 0 230 340" preserveAspectRatio="none" aria-hidden="true">${G.Icons.window(cid, { side: true, rim: true })}</svg>
        <div class="c-medal">${G.Icons.svg(cardIcon(d, P))}</div>
        <div class="c-key">${i + 1}</div>
        ${fm ? `<div class="c-form c-form-${fm.k}">${fm.t}</div>` : ''}
        <div class="c-plate"><div class="c-rarity"><span>${UP.RARITY[d.rarity].kr}</span>${d.cls ? '<em>전용</em>' : ''}</div><div class="c-name">${UP.nameOf(d, P)}</div><div class="c-desc">${UP.descOf(d, lv + 1, P)}</div><div class="c-level"${lvTitle}>${lvTxt}</div></div>
        <div class="c-arm"><div></div></div>
      </div>`;
    }).join('');
    E['levelup-cards'].querySelectorAll('.card').forEach((el) => {
      const i = +el.dataset.i;
      el.addEventListener('pointerdown', (ev) => { if (ev.button === 0) UI.downIdx = performance.now() >= UI.armAt ? i : -1; });
      el.addEventListener('pointerup', (ev) => {
        if (ev.button === 0 && UI.downIdx === i && performance.now() >= UI.armAt) UI.pickCard(i);
        UI.downIdx = -1;
      });
      el.addEventListener('mouseenter', () => { if (performance.now() >= UI.armAt) G.Audio.play('hover'); });
    });
    const pct = (p) => (p >= 10 ? Math.round(p) : +p.toFixed(1));
    $('levelup-odds').innerHTML = '<span class="lo-k">등급 확률</span>' +
      UP.odds(P, opts.roll || {}).map((o) => `<span class="r-${o.r}"><i></i>${o.kr} <b>${pct(o.p)}%</b></span>`).join('');
    clearTimeout(UI.armTimer);
    UI.armTimer = setTimeout(() => E['levelup-cards'].querySelectorAll('.card').forEach((el) => el.classList.remove('arming')), ARM_MS);
    E['reroll-count'].textContent = G.Player.rerolls;
    E['btn-reroll'].disabled = G.Player.rerolls <= 0;
    E.banner.className = '';
    UI.show('levelup');
    UI.setPlaying(false);
  };
  UI.pickCard = function (i) {
    if (!UI.cards || UI.current !== 'levelup' || performance.now() < UI.armAt) return;
    const d = UI.cards[i];
    if (!d) return;
    UI.cards = null;
    G.Audio.play('levelup');
    G.Game.onCardPicked(d);
  };
  UI.reroll = function () {
    if (UI.current !== 'levelup' || !UI.cards || G.Player.rerolls <= 0 || performance.now() < UI.armAt) return;
    G.Player.rerolls--;
    G.Audio.play('reroll');
    UI.showLevelUp(G.Upgrades.roll(G.Player, 3, UI.cardOpts.roll || {}), UI.cardOpts);
  };

  // ---------------- results ----------------
  // the build the run ended with, in the records book's chips (hover or hold one for its name)
  function buildStrip() {
    const P = G.Player, UP = G.Upgrades, ids = P && P.up ? P.up.order.filter((id) => UP.byId[id]) : [];
    if (!ids.length) return '';
    return `<div class="go-build"><small>고른 카드</small><div class="rh-cards">` + ids.map((id) => {
      const d = UP.byId[id], lv = P.up.levels[id];
      return `<span class="rh-card r-${d.rarity}" title="${U.esc(UP.nameOf(d, P))}${lv > 1 ? ' ' + lv + '단계' : ''}">${G.Icons.svg(cardIcon(d, P))}${lv > 1 ? `<b>${lv}</b>` : ''}</span>`;
    }).join('') + '</div></div>';
  }
  UI.showGameOver = function (o) {
    const t = $('go-title');
    t.textContent = o.victory ? '승리' : '패배';
    t.className = o.victory ? 'victory' : 'defeat';
    $('go-sub').textContent = o.victory ? '15스테이지를 끝까지 버텼습니다' : '스테이지 ' + o.wave + (o.coop ? '에서 모두 쓰러졌습니다' : '에서 쓰러졌습니다');
    const st = o.stats;
    // score and stage large, the rest as a ledger (an even count, two columns)
    const rows = [['캐릭터', o.cls ? o.cls.name : '파편술사'], ['난이도', o.diff ? o.diff.name : '보통'], ['레벨', o.level], ['시간', U.fmtTime(o.time)],
      ['처치', U.fmtNum(st.kills)], ['최대 연속 처치', st.maxCombo], ['엘리트', st.elites], ['보스', st.bosses]];
    if (!o.coop) rows.push(['준 피해', U.fmtNum(st.damage)], ['받은 피해', U.fmtNum(st.taken)]);
    // what this run did for the records book
    const marks = [];
    if (o.newBest) marks.push('최고 점수 갱신');
    if (o.cls && o.clsBest) marks.push(o.cls.name + (o.clsBest === 'first' ? ' 첫 기록' : o.clsBest === 'wave' ? ' 최고 스테이지 갱신' : ' 최고 점수 갱신'));
    $('go-stats').innerHTML = (marks.length ? `<div class="go-marks">${marks.map((m) => `<span>${m}</span>`).join('')}</div>` : '') +
      `<div class="go-hero"><div><small>점수</small><b>${U.fmtNum(o.score)}</b></div><div><small>스테이지</small><b>${o.wave}${o.wave <= 15 ? '<i>/ 15</i>' : ''}</b></div></div>` +
      '<div class="ledger">' + rows.map((r) => `<div><span>${r[0]}</span><b>${r[1]}</b></div>`).join('') + '</div>' + (G.Mobile.on ? '' : buildStrip());
    // (a phone's short screen keeps the buttons in reach: the build goes under them there)
    $('go-build-low').innerHTML = G.Mobile.on ? buildStrip() : '';
    $('go-shards').innerHTML = `<b>+${o.shards | 0}</b>영혼 파편<small>보유 ${U.fmtNum(G.Save.data.shards)}</small>`;
    $('btn-continue').classList.toggle('hidden', !o.canContinue);
    $('btn-retry').classList.toggle('hidden', o.coop && !o.host);
    $('btn-retry').textContent = o.coop ? '같은 사람들과 다시 하기' : '다시 도전';
    $('btn-go-lobby').classList.toggle('hidden', !(o.coop && o.host));
    $('btn-go-menu').textContent = o.coop ? '방 나가기' : '메인 메뉴';
    $('go-note').textContent = o.cheat ? '관리자 기능을 쓴 판이라 기록하지 않았습니다' : o.coop && !o.host ? '방장이 다시 시작하면 바로 이어집니다' : '';
    UI.clearTags();
    UI.show('gameover');
    UI.setPlaying(false);
    G.Account.paintHeld();
  };

  // ---------------- forge ----------------
  UI.renderForge = function () {
    const UP = G.Upgrades, d = G.Save.data;
    $('forge-shards').textContent = U.fmtNum(d.shards);
    $('forge-list').innerHTML = UP.forge.map((f) => {
      const l = UP.forgeLevel(f.id), max = l >= f.max, cost = UP.forgeCost(f);
      return `<div class="forge-item"><div class="fi-icon">${G.Icons.svg(f.icon)}</div><div class="fi-body"><div class="fi-name">${f.name}</div>
        <div class="fi-desc">${f.desc}</div><div class="fi-pips">${'<i class="on"></i>'.repeat(l)}${'<i></i>'.repeat(f.max - l)}</div></div>
        <button data-id="${f.id}"${max ? ' class="max"' : ''} ${max || d.shards < cost ? 'disabled' : ''}>${max ? '최대' : cost}</button></div>`;
    }).join('');
    $('forge-list').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
      if (UP.buyForge(b.dataset.id)) { G.Audio.play('chest'); UI.renderForge(); UI.refreshMenu(); }
    }));
  };
})();
