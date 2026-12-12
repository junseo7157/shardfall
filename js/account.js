// ============================================================
// SHARDFALL - accounts: sign up, log in, or play as a guest. Each one keeps its own save (records,
// soul shards, the forge) in this browser; the settings belong to the device.
//   localStorage   shardfall.accounts       { v: 1, users: { key: { name, salt, hash, iter, at, last } } }
//                  shardfall.save           the guest's save (the save from before accounts, so
//                                           nothing anyone had is lost)
//                  shardfall.save.u.<key>   an account's save (key: the name in lower case, encoded)
//                  shardfall.session        { who } the account kept logged in ('로그인 유지')
//   sessionStorage shardfall.session        { who } this tab's profile, the guest included, so a
//                                           reload (graphics, a new build) comes back to it
// A password is stretched with PBKDF2-SHA256 (WebCrypto, or the same sum in plain JS on a page that
// has no crypto.subtle) and only the result is kept.
// ============================================================
(() => {
  const G = window.G, U = G.U;
  const ACC = 'shardfall.accounts', SES = 'shardfall.session', GUEST_SAVE = 'shardfall.save', ITER = 100000;
  const NAME_RE = /^[0-9A-Za-z가-힣_]{2,12}$/;
  const A = (G.Account = { cur: null, name: '', guest: false });

  // ---------------- storage ----------------
  const probe = (st) => { try { const k = '__sf_probe'; st.setItem(k, '1'); st.removeItem(k); return st; } catch (e) { return null; } };
  const ls = probe(window.localStorage), ss = (() => { try { return probe(window.sessionStorage); } catch (e) { return null; } })();
  A.canSave = !!ls;
  const get = (st, k) => { if (!st) return null; try { return JSON.parse(st.getItem(k) || 'null'); } catch (e) { return null; } };
  const put = (st, k, v) => { if (!st) return false; try { if (v == null) st.removeItem(k); else st.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const book = () => { const b = get(ls, ACC); return b && b.v === 1 && b.users && typeof b.users === 'object' ? b : { v: 1, users: {} }; };
  const saveKey = (who) => (who === 'guest' ? GUEST_SAVE : 'shardfall.save.u.' + encodeURIComponent(who));
  const tidy = (name) => String(name == null ? '' : name).normalize('NFC').trim();
  const keyOf = (name) => tidy(name).toLowerCase();
  const asSave = (d) => Object.assign(G.Save.blank(), d && typeof d === 'object' && !Array.isArray(d) ? d : {});

  // the save goes to whoever is playing (and nowhere before a profile is picked)
  G.Save.write = function () { if (A.cur) put(ls, saveKey(A.cur), this.data); };
  // the profile now playing: its save becomes G.Save.data; an account's name is its co-op name
  function use(who) {
    G.Save.data = asSave(get(ls, saveKey(who)));
    A.cur = who;
    A.guest = who === 'guest';
    A.name = A.guest ? '게스트' : (book().users[who] || {}).name || who;
    if (!A.guest) {
      G.Settings.nick = U.clean(A.name, 12) || G.Settings.nick;
      G.saveSettings();
      if (G.Net && G.Net.init) G.Net.name = G.Settings.nick;
    }
    G.Events.emit('account');
  }
  // this tab always remembers; the device only for '로그인 유지' (a guest is asked again next time)
  function session(who, keep) {
    put(ss, SES, who ? { who } : null);
    put(ls, SES, who && keep ? { who } : null);
  }
  function stampLast(who) {
    const b = book();
    if (b.users[who]) { b.users[who].last = Date.now(); put(ls, ACC, b); }
  }
  // (back to the profile this tab or this device had)
  (() => {
    const t = get(ss, SES), k = get(ls, SES), users = book().users;
    if (t && t.who === 'guest') use('guest');
    else if (t && t.who && users[t.who]) use(t.who);
    else if (k && k.who && users[k.who]) { put(ss, SES, { who: k.who }); stampLast(k.who); use(k.who); }
  })();

  // ---------------- passwords ----------------
  const enc = new TextEncoder();
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const unhex = (s) => new Uint8Array(String(s).match(/../g).map((h) => parseInt(h, 16)));
  const salt16 = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return hex(b); };
  async function derive(pass, salt, iter) {
    const sub = window.crypto && crypto.subtle;
    if (sub) {
      try {
        const k = await sub.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
        return hex(new Uint8Array(await sub.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unhex(salt), iterations: iter }, k, 256)));
      } catch (e) { /* the slow path below gives the same answer */ }
    }
    return pbkdf2(enc.encode(pass), unhex(salt), iter);
  }
  // SHA-256, HMAC and PBKDF2 (one 32-byte block) for pages without WebCrypto
  const K = new Uint32Array([0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
    0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7,
    0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb,
    0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f,
    0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2]);
  const W = new Uint32Array(64);
  function sha256(m) {
    const l = m.length, n = ((l + 9 + 63) >> 6) << 6, b = new Uint8Array(n), dv = new DataView(b.buffer);
    b.set(m); b[l] = 0x80;
    dv.setUint32(n - 8, Math.floor(l / 0x20000000)); dv.setUint32(n - 4, (l * 8) >>> 0);
    const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    for (let o = 0; o < n; o += 64) {
      for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const x = W[i - 15], y = W[i - 2];
        W[i] = W[i - 16] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + W[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10));
      }
      let [a, c1, c2, d, e, f, g, h] = H;
      for (let i = 0; i < 64; i++) {
        const t1 = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
        const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & c1) ^ (a & c2) ^ (c1 & c2))) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0; d = c2; c2 = c1; c1 = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + c1) | 0; H[2] = (H[2] + c2) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    const out = new Uint8Array(32), ov = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) ov.setUint32(i * 4, H[i] >>> 0);
    return out;
  }
  const cat = (a, b) => { const r = new Uint8Array(a.length + b.length); r.set(a); r.set(b, a.length); return r; };
  function pbkdf2(pass, salt, iter) {
    const key = new Uint8Array(64);
    key.set(pass.length > 64 ? sha256(pass) : pass);
    const ip = key.map((x) => x ^ 0x36), op = key.map((x) => x ^ 0x5c);
    const mac = (m) => sha256(cat(op, sha256(cat(ip, m))));
    let u = mac(cat(salt, new Uint8Array([0, 0, 0, 1])));
    const t = u.slice();
    for (let i = 1; i < iter; i++) { u = mac(u); for (let j = 0; j < 32; j++) t[j] ^= u[j]; }
    return hex(t);
  }
  A._derive = derive; A._pbkdf2 = (p, s, n) => pbkdf2(enc.encode(p), unhex(s), n);

  // ---------------- what the screens ask for ----------------
  const NO_STORE = '이 화면에서는 계정을 저장할 수 없습니다';
  const matches = async (u, pass) => !!u && (await derive(String(pass || ''), u.salt, u.iter || ITER)) === u.hash;
  // each answers '' when it went through, or what was wrong
  A.signUp = async function (name, pass, pass2, carry, keep) {
    if (!ls) return NO_STORE;
    name = tidy(name);
    const key = keyOf(name);
    if (!name) return '아이디를 입력하세요';
    if (!NAME_RE.test(name)) return '아이디는 한글, 영문, 숫자 2~12자입니다';
    if (key === 'guest' || name === '게스트') return '쓸 수 없는 아이디입니다';
    if (book().users[key]) return '이미 있는 아이디입니다';
    if (String(pass || '').length < 4) return '비밀번호는 4자 이상입니다';
    if (pass !== pass2) return '비밀번호가 서로 다릅니다';
    const salt = salt16(), hash = await derive(String(pass), salt, ITER);
    const b = book();
    if (b.users[key]) return '이미 있는 아이디입니다';
    const now = Date.now();
    b.users[key] = { name, salt, hash, iter: ITER, at: now, last: now };
    if (!put(ls, ACC, b)) return '저장 공간이 모자라 가입하지 못했습니다';
    if (A.cur) G.Save.write();
    // the guest's records move into the new account, and the guest starts over
    let d = G.Save.blank();
    if (carry) { d = asSave(get(ls, GUEST_SAVE)); put(ls, GUEST_SAVE, G.Save.blank()); }
    put(ls, saveKey(key), d);
    session(key, keep);
    use(key);
    return '';
  };
  A.logIn = async function (name, pass, keep) {
    if (!ls) return NO_STORE;
    const key = keyOf(name);
    if (!key) return '아이디를 입력하세요';
    const u = book().users[key];
    if (!u) return '없는 아이디입니다';
    if (!pass) return '비밀번호를 입력하세요';
    if (!(await matches(u, pass))) return '비밀번호가 맞지 않습니다';
    if (A.cur) G.Save.write();
    stampLast(key);
    session(key, keep);
    use(key);
    return '';
  };
  A.playGuest = function () {
    if (A.cur) G.Save.write();
    session('guest', false);
    use('guest');
  };
  function forget() {
    session(null);
    A.cur = null; A.guest = false; A.name = '';
    G.Save.data = G.Save.blank();
    G.Events.emit('account');
  }
  A.logOut = function () {
    if (A.cur) G.Save.write();
    forget();
  };
  A.check = async (pass) => !A.guest && !!A.cur && matches(book().users[A.cur], pass);
  A.changePass = async function (old, neu) {
    if (A.guest || !A.cur) return '계정으로 들어와야 바꿀 수 있습니다';
    if (!(await matches(book().users[A.cur], old))) return '지금 비밀번호가 맞지 않습니다';
    if (String(neu || '').length < 4) return '새 비밀번호는 4자 이상입니다';
    const salt = salt16(), hash = await derive(String(neu), salt, ITER), b = book();
    if (!b.users[A.cur]) return '계정을 찾을 수 없습니다';
    Object.assign(b.users[A.cur], { salt, hash, iter: ITER });
    return put(ls, ACC, b) ? '' : '저장하지 못했습니다';
  };
  // the account and its save are gone for good (the password says it is its owner)
  A.remove = async function (pass) {
    if (A.guest || !A.cur) return '지울 계정이 없습니다';
    if (!(await matches(book().users[A.cur], pass))) return '비밀번호가 맞지 않습니다';
    const who = A.cur, b = book();
    delete b.users[who];
    put(ls, ACC, b);
    put(ls, saveKey(who), null);
    A.cur = null;
    forget();
    return '';
  };
  // accounts on this device, the last used first; the guest's save
  A.recent = (n = 4) => Object.values(book().users).sort((a, b) => (b.last || 0) - (a.last || 0)).slice(0, n).map((u) => u.name);
  A.count = () => Object.keys(book().users).length;
  A.guestSave = () => asSave(get(ls, GUEST_SAVE));
  A.played = (d) => d.runs > 0 || d.shards > 0 || d.best > 0 || d.bestWave > 0;

  // ---------------- the start screen, the menu's name line, the settings block ----------------
  const $ = (id) => document.getElementById(id);
  let tab = 'in', busy = false, formMode = '', delArm = 0;
  const say = (id, msg, err) => { const el = $(id); el.textContent = msg || ''; el.classList.toggle('err', !!err); };
  // a password never stays on screen once it has done its job
  const wipe = () => { for (const id of ['in-pass', 'up-pass', 'up-pass2', 'acc-f1', 'acc-f2']) { const el = $(id); el.value = ''; if (el.type === 'text') el.type = 'password'; } document.querySelectorAll('.af-eye').forEach((b) => { b.textContent = '보기'; b.setAttribute('aria-pressed', 'false'); }); };
  const busyRun = async (statusId, fn) => {
    if (busy) return null;
    busy = true;
    document.body.classList.add('auth-busy');
    say(statusId, '확인하는 중...');
    let err;
    try { err = await fn(); } catch (e) { console.error(e); err = '문제가 생겼습니다. 다시 해 보세요'; }
    busy = false;
    document.body.classList.remove('auth-busy');
    say(statusId, err || '', !!err);
    return err;
  };

  A.showTab = function (t) {
    tab = t === 'up' ? 'up' : 'in';
    document.querySelectorAll('.auth-tabs .seg-b').forEach((b) => { const on = b.dataset.t === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    $('auth-in').classList.toggle('hidden', tab !== 'in');
    $('auth-up').classList.toggle('hidden', tab !== 'up');
    say('auth-status', '');
    if (tab === 'up') {
      // the guest's records can come along (only offered when there are some)
      const g = A.guestSave(), has = A.played(g);
      $('up-carry-row').hidden = !has;
      $('up-carry').checked = has;
      $('up-carry-what').textContent = has ? `최고 스테이지 ${g.bestWave}, 영혼 파편 ${U.fmtNum(g.shards)}` : '';
    }
    if (!G.Mobile.on) { const f = tab === 'in' ? ($('in-name').value ? $('in-pass') : $('in-name')) : $('up-name'); setTimeout(() => f.focus(), 30); }
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  A.renderAuth = function () {
    const n = A.count(), t = A.wantTab;
    A.wantTab = null;
    $('auth-recent').innerHTML = A.recent().map((name) => `<button type="button" data-n="${esc(name)}">${esc(name)}</button>`).join('');
    $('auth-recent').hidden = !n;
    if (!$('in-name').value && n) $('in-name').value = A.recent(1)[0] || '';
    // a guest who came from the menu can go back to it
    $('btn-auth-back').classList.toggle('hidden', !A.cur);
    const code = G.Net && G.Net.pendingCode;
    $('auth-room').textContent = code ? `들어가면 방 ${code}에 참가합니다` : '';
    $('auth-room').hidden = !code;
    $('auth-forms').classList.toggle('hidden', !ls);
    $('auth-note').textContent = ls ? '계정과 기록은 이 브라우저에 저장됩니다.' : '이 화면에서는 저장 공간을 쓸 수 없어 게스트로만 하며, 기록은 남지 않습니다.';
    A.showTab(t || (n ? 'in' : 'up'));
  };
  A.renderMenu = function () {
    const el = $('menu-who');
    if (!el) return;
    el.classList.toggle('hidden', !A.cur);
    $('menu-who-tag').textContent = A.guest ? '게스트' : '계정';
    $('menu-who-name').textContent = A.guest ? '' : A.name;
    $('btn-who').textContent = A.guest ? '로그인 / 가입' : '로그아웃';
  };
  const closeForm = () => {
    formMode = ''; delArm = 0;
    $('acc-form').classList.add('hidden');
    const go = $('acc-go');
    go.classList.remove('armed', 'danger');
    say('acc-status', '');
    wipe();
  };
  const openForm = (mode) => {
    if (formMode === mode) { closeForm(); return; }
    closeForm();
    formMode = mode;
    $('acc-form').classList.remove('hidden');
    $('acc-f1-l').textContent = mode === 'pass' ? '지금 비밀번호' : '비밀번호';
    $('acc-f2-row').classList.toggle('hidden', mode !== 'pass');
    const go = $('acc-go');
    go.textContent = mode === 'pass' ? '바꾸기' : '계정 지우기';
    go.classList.toggle('danger', mode === 'del');
    go.classList.toggle('primary', mode === 'pass');
    if (!G.Mobile.on) setTimeout(() => $('acc-f1').focus(), 30);
  };
  A.renderSettings = function () {
    const box = $('set-account');
    // (only from the main menu: not in a run, not in a room)
    const show = !!A.cur && G.UI.settingsBack !== 'pause' && G.Game.state === 'menu' && !(G.Net && G.Net.inRoom && G.Net.inRoom());
    box.classList.toggle('hidden', !show);
    closeForm();
    if (!show) return;
    $('set-acc-name').textContent = A.guest ? '게스트' : A.name;
    $('set-acc-sub').textContent = A.guest ? '가입하면 지금 기록을 계정으로 옮깁니다' : '이 브라우저에 저장된 계정';
    for (const id of ['btn-acc-pass', 'btn-acc-out', 'btn-acc-del']) $(id).classList.toggle('hidden', A.guest);
    for (const id of ['btn-acc-up', 'btn-acc-in']) $(id).classList.toggle('hidden', !A.guest);
  };
  // in: to the menu, its name line lit for a moment
  function enter() {
    wipe();
    G.UI.show('menu');
    const el = $('menu-who');
    el.classList.remove('lit'); void el.offsetWidth; el.classList.add('lit');
    G.Audio.play('chest');
  }
  A.toAuth = function (t) { A.wantTab = t || null; G.UI.show('auth'); };

  A.bindUI = function () {
    const click = (id, fn) => $(id).addEventListener('click', (e) => { e.preventDefault(); if (busy) return; G.Audio.play('ui'); fn(); });
    document.querySelector('.auth-tabs').addEventListener('click', (e) => {
      const b = e.target.closest('.seg-b');
      if (b && b.dataset.t !== tab && !busy) { G.Audio.play('ui'); A.showTab(b.dataset.t); }
    });
    document.querySelectorAll('.af-eye').forEach((b) => b.addEventListener('click', () => {
      const inp = b.parentElement.querySelector('input'), show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      b.textContent = show ? '숨김' : '보기';
      b.setAttribute('aria-pressed', show ? 'true' : 'false');
      inp.focus();
    }));
    $('auth-recent').addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b || busy) return;
      G.Audio.play('ui');
      $('in-name').value = b.dataset.n;
      $('in-pass').value = '';
      $('in-pass').focus();
    });
    $('auth-in').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = await busyRun('auth-status', () => A.logIn($('in-name').value, $('in-pass').value, $('in-keep').checked));
      if (err === '') enter();
      else if (err) G.Audio.play('deny');
    });
    $('auth-up').addEventListener('submit', async (e) => {
      e.preventDefault();
      const carry = !$('up-carry-row').hidden && $('up-carry').checked;
      const err = await busyRun('auth-status', () => A.signUp($('up-name').value, $('up-pass').value, $('up-pass2').value, carry, $('up-keep').checked));
      if (err === '') { $('up-name').value = ''; enter(); }
      else if (err) G.Audio.play('deny');
    });
    click('btn-guest', () => { A.playGuest(); enter(); });
    click('btn-auth-back', () => G.UI.show('menu'));
    // the menu's name line: an account logs out, a guest goes to log in or sign up
    click('btn-who', () => { if (A.guest) A.toAuth('in'); else { A.logOut(); A.toAuth('in'); } });
    // settings
    click('btn-acc-pass', () => openForm('pass'));
    click('btn-acc-del', () => openForm('del'));
    click('btn-acc-out', () => { A.logOut(); A.toAuth('in'); });
    click('btn-acc-up', () => A.toAuth('up'));
    click('btn-acc-in', () => A.toAuth('in'));
    click('acc-cancel', closeForm);
    $('acc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (formMode === 'pass') {
        const err = await busyRun('acc-status', () => A.changePass($('acc-f1').value, $('acc-f2').value));
        if (err === '') { wipe(); say('acc-status', '비밀번호를 바꿨습니다'); G.Audio.play('chest'); }
      } else if (formMode === 'del') {
        // the password first, then a second press within 3 s
        if (performance.now() > delArm) {
          const err = await busyRun('acc-status', async () => ((await A.check($('acc-f1').value)) ? '' : '비밀번호가 맞지 않습니다'));
          if (err !== '') return;
          delArm = performance.now() + 3000;
          $('acc-go').textContent = '한 번 더 누르면 지웁니다';
          $('acc-go').classList.add('armed');
          say('acc-status', '이 계정의 기록도 함께 사라집니다', true);
          setTimeout(() => { if (formMode === 'del' && delArm && performance.now() > delArm) { delArm = 0; $('acc-go').textContent = '계정 지우기'; $('acc-go').classList.remove('armed'); say('acc-status', ''); } }, 3100);
          return;
        }
        const pass = $('acc-f1').value;
        const err = await busyRun('acc-status', () => A.remove(pass));
        if (err === '') { closeForm(); A.toAuth(); say('auth-status', '계정을 지웠습니다'); }
      }
    });
  };
})();
