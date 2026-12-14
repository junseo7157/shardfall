// ============================================================
// SHARDFALL - accounts: sign up, log in, or play as a guest. Each one keeps its own save (records,
// soul shards, the forge); the settings belong to the device. An account's save also lives in the
// cloud (cloud.js), so the same id and password carry it to any other device; it plays on one
// device at a time (the one that signed in last).
//   localStorage   shardfall.accounts       { v: 1, users: { key: { name, salt, hash, iter, at, last,
//                                           pk, d } } }   (pk/d: the cloud address it was last linked to)
//                  shardfall.save           the guest's save (the save from before accounts, so
//                                           nothing anyone had is lost)
//                  shardfall.save.u.<key>   an account's save (key: the name in lower case, encoded)
//                  shardfall.save.b.<key>   the save as it was after the last sync (what this
//                                           device's new gains are counted from)
//                  shardfall.save.g.<key>   this device's own gains, counted up, and what they were at
//                                           each upload ({ seq, ok, g, log })
//                  shardfall.dev            this browser's id (sign-in record, uploads)
//                  shardfall.session        { who, ck } the account kept logged in ('로그인 유지')
//   sessionStorage shardfall.session        { who, ck, cl } this tab's profile, the guest included, so
//                                           a reload (graphics, a new build) comes back to it (cl: a
//                                           sign-in not yet written to the cloud's record)
//   (ck: the cloud keys made from the password at login; a guest has none)
// A password is stretched with PBKDF2-SHA256 (WebCrypto, or the same sum in plain JS on a page that
// has no crypto.subtle) and only the result is kept.
// ============================================================
(() => {
  const G = window.G, U = G.U;
  const ACC = 'shardfall.accounts', SES = 'shardfall.session', GUEST_SAVE = 'shardfall.save', ITER = 100000;
  const NAME_RE = /^[0-9A-Za-z가-힣_]{2,12}$/, PASS_MIN = 6;
  const A = (G.Account = { cur: null, name: '', guest: false, ck: null, cs: '', csAt: 0, lost: null, S: null });
  const cloudOn = () => !!(G.Cloud && G.Cloud.on);
  let gd = null; // the sign-in guard of the account playing (one device at a time, below)

  // ---------------- storage ----------------
  const probe = (st) => { try { const k = '__sf_probe'; st.setItem(k, '1'); st.removeItem(k); return st; } catch (e) { return null; } };
  const ls = probe(window.localStorage), ss = (() => { try { return probe(window.sessionStorage); } catch (e) { return null; } })();
  A.canSave = !!ls;
  const get = (st, k) => { if (!st) return null; try { return JSON.parse(st.getItem(k) || 'null'); } catch (e) { return null; } };
  const put = (st, k, v) => { if (!st) return false; try { if (v == null) st.removeItem(k); else st.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  const book = () => { const b = get(ls, ACC); return b && b.v === 1 && b.users && typeof b.users === 'object' ? b : { v: 1, users: {} }; };
  const saveKey = (who) => (who === 'guest' ? GUEST_SAVE : 'shardfall.save.u.' + encodeURIComponent(who));
  const baseKey = (who) => 'shardfall.save.b.' + encodeURIComponent(who);
  const tidy = (name) => String(name == null ? '' : name).normalize('NFC').trim();
  const keyOf = (name) => tidy(name).toLowerCase();
  const asSave = (d) => Object.assign(G.Save.blank(), d && typeof d === 'object' && !Array.isArray(d) ? d : {});
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const ckOf = (s) => (s && G.Cloud && G.Cloud.okKeys && G.Cloud.okKeys(s.ck) ? s.ck : null);
  const recKey = (who) => 'shardfall.save.g.' + encodeURIComponent(who);
  // this browser, as the cloud's records know it (its sign-ins, its uploads)
  A.dev = (() => {
    let d = get(ls, 'shardfall.dev');
    if (typeof d !== 'string' || !/^[0-9a-f]{16}$/.test(d)) {
      const b = new Uint8Array(8);
      if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(b); else for (let i = 0; i < 8; i++) b[i] = Math.random() * 256;
      d = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      put(ls, 'shardfall.dev', d);
    }
    return d;
  })();
  // what kind of device this is, for the word another device shows when this one takes over
  A.kind = (() => {
    const ua = navigator.userAgent || '';
    if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'tab';
    return /Mobi|iPhone|iPod|Android/i.test(ua) ? 'phone' : 'pc';
  })();

  // the save goes to whoever is playing (and nowhere before a profile is picked); an account's
  // change reaches the cloud a few seconds later. (The save as of the last sync goes along with it,
  // so the two on the device always belong together, even with the game open in two tabs.)
  G.Save.write = function () {
    if (!A.cur || (A.lost && A.lost.who === A.cur && A.lost.why === 'deleted')) return;
    put(ls, saveKey(A.cur), this.data);
    if (A.ck) { if (A.S) put(ls, baseKey(A.cur), A.S); A.dirty(); }
  };
  // the profile now playing: its save becomes G.Save.data; an account's name is its co-op name.
  // how: 'claim' (signed in here, or the device's kept login opened the game) or 'check' (this tab
  // came back to its own profile, a reload); cl: the time of a sign-in not yet in the cloud's record
  function use(who, ck, how, cl) {
    unguard();
    G.Save.data = asSave(get(ls, saveKey(who)));
    A.cur = who;
    A.guest = who === 'guest';
    A.name = A.guest ? '게스트' : (book().users[who] || {}).name || who;
    A.ck = A.guest ? null : ck || null;
    A.S = A.ck ? get(ls, baseKey(who)) : null;
    A.lost = null;
    A.cs = A.guest || !cloudOn() ? '' : A.ck ? 'busy' : 'link';
    if (!A.guest) {
      G.Settings.nick = U.clean(A.name, 12) || G.Settings.nick;
      G.saveSettings();
      if (G.Net && G.Net.init) G.Net.name = G.Settings.nick;
    }
    G.Events.emit('account');
    // (after this file has loaded: the restore below runs before A.sync exists)
    if (A.ck) setTimeout(() => { if (A.cur === who && A.ck === ck) { guard(who, ck, how, cl); A.sync(); } }, 0);
  }
  // this tab always remembers; the device only for '로그인 유지' (a guest is asked again next time)
  function session(who, keep, ck, cl) {
    const rec = who ? (ck ? { who, ck } : { who }) : null;
    put(ss, SES, rec && cl ? Object.assign({ cl }, rec) : rec);
    put(ls, SES, who && keep ? rec : null);
  }
  const kept = (who) => { const k = get(ls, SES); return !!k && k.who === who; };
  function stampLast(who) {
    const b = book();
    if (b.users[who]) { b.users[who].last = Date.now(); put(ls, ACC, b); }
  }
  // (back to the profile this tab or this device had; the cloud may not have answered yet on
  // claude.ai, so the first sync waits for it. A reload only checks the sign-in record; opening the
  // game with the device's kept login signs in again, so this device takes the account back.)
  (() => {
    const t = get(ss, SES), k = get(ls, SES), users = book().users;
    if (t && t.who === 'guest') use('guest');
    else if (t && t.who && users[t.who]) use(t.who, ckOf(t), +t.cl > 0 ? 'claim' : 'check', +t.cl || 0);
    else if (k && k.who && users[k.who]) { put(ss, SES, k); stampLast(k.who); use(k.who, ckOf(k), 'claim'); }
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

  // ---------------- the admin ----------------
  // The id 'admin' is the game's own test account: making it, or bringing it to a new device, takes
  // the admin code once. The code itself is nowhere in the game, only the hash of its key; the key
  // (adm) is kept with the account on the device that was given the code.
  const ADMIN_ID = 'admin', ADMIN_SALT = '76697472616c69732f61646d696e2f31';
  const ADMIN_H = '097722414eddfafd2116b8036586439c1f49546cc2789ce593cda94d8b60e347';
  let admSeen = '';
  const admOk = (p) => {
    if (typeof p !== 'string' || !/^[0-9a-f]{64}$/.test(p)) return false;
    if (p === admSeen) return true;
    if (hex(sha256(unhex(p))) !== ADMIN_H) return false;
    admSeen = p;
    return true;
  };
  const admKey = async (code) => {
    const c = String(code || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
    if (!c) return null;
    const p = await derive(c, ADMIN_SALT, ITER);
    return admOk(p) ? p : null;
  };
  A.ADMIN_ID = ADMIN_ID;
  // does this id need the code here (the admin id on a device that hasn't been given it)?
  A.needsCode = (name, up) => keyOf(name) === ADMIN_ID && (up || !admOk((book().users[ADMIN_ID] || {}).adm));
  // (asked when wanted: the profile restored at load comes in before this part of the file runs)
  let admMemo = null;
  Object.defineProperty(A, 'admin', {
    get() {
      if (A.guest || A.cur !== ADMIN_ID) return false;
      if (admMemo && admMemo.at > Date.now() - 2000) return admMemo.v;
      admMemo = { at: Date.now(), v: admOk((book().users[ADMIN_ID] || {}).adm) };
      return admMemo.v;
    },
  });

  // ---------------- one save from many devices ----------------
  // The counters (runs, kills, play time, soul shards...) are what each device added, summed. A
  // device counts what it gained since its last sync into its own running total g, and each upload
  // carries its number for this device (w[dev] = n in the cloud's copy, the total it sent kept as
  // log[n]); whoever writes next keeps w as it found it. So when this device looks again, the cloud's
  // copy says which of its uploads it holds, and the device adds exactly what is missing: g now less
  // g at that upload. An upload pushed out by another device's write in the same second comes back
  // by itself, and nothing is counted twice. Bests take the higher, the forge keeps each level once,
  // the run history is both lists with each run once.
  const num = (v) => (Number.isFinite(+v) && +v >= 0 ? +v : 0);
  const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const CNT = ['runs', 'totalKills', 'wins'], REC = ['time', 'bosses', 'solo', 'coop'], CLS = ['n', 'w', 'kills', 'time'], DIF = ['n', 'w'];
  // a save's counters as one flat list
  function tally(s) {
    s = obj(s);
    const o = { shards: num(s.shards) };
    for (const k of CNT) o[k] = num(s[k]);
    const r = obj(s.rec);
    if (r.v === 1) {
      for (const k of REC) o['r|' + k] = num(r[k]);
      for (const [id, l] of Object.entries(obj(r.cls))) for (const f of CLS) o['c|' + id + '|' + f] = num(obj(l)[f]);
      for (const [id, l] of Object.entries(obj(r.diff))) for (const f of DIF) o['d|' + id + '|' + f] = num(obj(l)[f]);
    }
    return o;
  }
  // what L has over S (shards either way: what the forge took is negative)
  function gained(L, S) {
    const l = tally(L), s = S ? tally(S) : {}, out = {};
    for (const p of Object.keys(l)) {
      const d = l[p] - (s[p] || 0);
      if (d > 0 || (p === 'shards' && d < 0)) out[p] = d;
    }
    return out;
  }
  const plusAll = (a, b) => { const o = Object.assign({}, a); for (const p of Object.keys(b)) o[p] = (+o[p] || 0) + b[p]; return o; };
  const minusAll = (a, b) => { const o = {}; for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = (+a[p] || 0) - (+b[p] || 0); if (d) o[p] = d; } return o; };
  // the cloud's C and this device's L: C's counters plus `add`, the rest as above
  function combine(C, L, add) {
    L = obj(L); C = obj(C); add = add || {};
    const R = Object.assign({}, L, C);
    const plus = (p, c) => Math.max(0, num(c) + (+add[p] || 0));
    const top = (l, c) => Math.max(num(l), num(c));
    const keys = (a, b) => new Set([...Object.keys(obj(a)), ...Object.keys(obj(b))]);
    for (const k of CNT) R[k] = plus(k, C[k]);
    R.shards = plus('shards', C.shards);
    for (const k of ['best', 'bestWave']) R[k] = top(L[k], C[k]);
    R.forge = {};
    for (const id of keys(L.forge, C.forge)) R.forge[id] = top(obj(L.forge)[id], obj(C.forge)[id]);
    const lr = obj(L.rec), cr = obj(C.rec);
    if (lr.v === 1 || cr.v === 1) {
      const r = { v: 1 };
      for (const k of REC) r[k] = plus('r|' + k, cr[k]);
      r.combo = top(lr.combo, cr.combo);
      const lines = (key, tag, cnt) => {
        const out = {};
        for (const id of keys(lr[key], cr[key])) {
          const l = obj(obj(lr[key])[id]), c = obj(obj(cr[key])[id]), o = {};
          for (const f of cnt) o[f] = plus(tag + id + '|' + f, c[f]);
          for (const f of ['wave', 'score']) o[f] = top(l[f], c[f]);
          out[id] = o;
        }
        return out;
      };
      r.cls = lines('cls', 'c|', CLS);
      r.diff = lines('diff', 'd|', DIF);
      // (a run is the same run by its id; runs from before ids by what they recorded. This device's
      // copy wins a tie, so a run still going keeps writing into the entry the history holds.)
      const runs = new Map(), idOf = (h) => (h.id ? 'i' + h.id : ['o', h.at, h.c, h.d, h.m, h.wave, h.score].join('|'));
      for (const h of [...(Array.isArray(lr.hist) ? lr.hist : []), ...(Array.isArray(cr.hist) ? cr.hist : [])]) {
        if (!h || typeof h !== 'object') continue;
        const id = idOf(h), had = runs.get(id);
        if (!had || num(h.at) > num(had.at)) runs.set(id, h);
      }
      r.hist = [...runs.values()].sort((a, b) => num(b.at) - num(a.at)).slice(0, 40);
      R.rec = r;
    }
    return R;
  }
  // (B the save as of the last sync: C plus what L gained since. With no B, both sides add up.)
  const merge = (B, L, C) => combine(C, L, gained(L, B));
  A._merge = merge; A._combine = combine; A._gained = gained;
  // this device's own count for an account: { seq: uploads so far, ok: the last one the cloud was
  // seen to hold, g: all it gained, log: { n: g as of upload n } }
  function ledger(who) {
    const r = get(ls, recKey(who));
    if (r && r.v === 1 && Number.isFinite(r.seq) && r.g && typeof r.g === 'object' && r.log && typeof r.log === 'object') return r;
    return { v: 1, seq: 0, ok: 0, g: {}, log: { 0: {} } };
  }
  // g as of upload k, or else the nearest later one (better to miss a little than count it twice)
  function gAt(lg, k) {
    if (lg.log[k]) return lg.log[k];
    const n = Object.keys(lg.log).map(Number).filter((x) => x >= k).sort((a, b) => a - b)[0];
    return n != null ? lg.log[n] : lg.g;
  }
  // the same save whatever order its keys were written in
  const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, q) => ((o[q] = x[q]), o), {}) : x));

  // ---------------- the cloud copy ----------------
  let syncP = null, again = false, timer = 0;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  // (on claude.ai the db answers a moment after the page loads)
  async function cloudReady() {
    if (!G.Cloud || !G.Cloud.ready) return false;
    await Promise.race([G.Cloud.ready, wait(8000)]);
    return cloudOn();
  }
  function status(s) {
    A.cs = s;
    if (s === 'ok') A.csAt = Date.now();
    A.renderCloud();
  }
  // a change waits a few seconds, so a burst of them goes up once, and never while the fight is on
  // (a run's start waits for its end, or a pause)
  const fighting = () => ['playing', 'levelup', 'dying'].includes(G.Game.state);
  function later(ms) {
    clearTimeout(timer);
    timer = setTimeout(function tick() { if (fighting()) timer = setTimeout(tick, 5000); else A.sync(); }, ms);
  }
  A.dirty = function () {
    if (syncP) { again = true; return; }
    later(4000);
  };
  // one sync at a time for an account, across this browser's tabs too
  const locked = (who, fn) => (navigator.locks && navigator.locks.request ? navigator.locks.request('shardfall-sync:' + who, () => fn()) : fn());
  // the uploads this device has already seen (read or written): the relays' echo of them is no news
  const heard = new Set();
  const hear = (id) => { if (!id) return; heard.add(id); if (heard.size > 64) heard.delete(heard.values().next().value); };
  // one account against the cloud: { res: 'ok' | 'off' (no answer) | 'gone:<why>', wrote, w }. The
  // account playing now merges into G.Save.data in place (a run in progress keeps writing into the
  // same history entry); another one (a log-out's last push) only on the device.
  async function syncOne(who, ck) {
    const got = await G.Cloud.load(ck);
    if (got.state === 'off') return { res: 'off' };
    if (got.state === 'gone') return { res: 'gone:' + got.why };
    hear(got.id);
    const doc = got.state === 'ok' ? obj(got.data) : null;
    const theirs = doc && doc.save ? asSave(doc.save) : null;
    const w = doc && doc.w && typeof doc.w === 'object' && !Array.isArray(doc.w) ? doc.w : null;
    const live = A.cur === who, mine = live ? G.Save.data : asSave(get(ls, saveKey(who)));
    const was = live ? canon(mine) : '';
    const lg = ledger(who);
    const g = plusAll(lg.g, gained(mine, live ? A.S : get(ls, baseKey(who))));
    let R;
    if (!theirs) R = clone(mine);
    else {
      // which of this device's uploads the cloud's copy holds (a copy from before these stamps holds
      // all of them, as far as anyone can tell)
      let k = lg.seq;
      if (w) {
        const n = w[A.dev];
        k = n == null ? lg.ok : Math.min(lg.seq, Math.max(0, Math.floor(+n) || 0));
        if (n != null) lg.ok = k;
      }
      R = combine(theirs, mine, minusAll(g, gAt(lg, k)));
      for (const n of Object.keys(lg.log)) if (+n < k - 2) delete lg.log[n];
    }
    if (live) { for (const key of Object.keys(mine)) if (!(key in R)) delete mine[key]; Object.assign(mine, R); }
    const now = live ? mine : R, snap = clone(now);
    lg.g = g;
    const send = !theirs || canon(snap) !== canon(theirs);
    let nw = w || {};
    if (send) { lg.seq++; lg.log[lg.seq] = clone(g); nw = Object.assign({}, nw, { [A.dev]: lg.seq }); }
    // (the device's own books are written before anything goes out)
    put(ls, recKey(who), lg);
    put(ls, saveKey(who), now);
    put(ls, baseKey(who), snap);
    if (live) A.S = snap;
    if (live && canon(snap) !== was) refresh();
    let ok = true;
    if (send) {
      const u = book().users[who];
      const r = await G.Cloud.store(ck, { v: 1, name: (u && u.name) || who, at: Date.now(), save: snap, w: nw });
      ok = !!r;
      if (r) hear(r.id);
    }
    if (ok) link(who, ck);
    return { res: ok ? 'ok' : 'off', wrote: send, w: nw };
  }
  // a last push on the way out, looked for again a few seconds on (and put back once or twice if
  // another device's write pushed it out)
  async function flush(who, ck) {
    for (let i = 0; i < 3; i++) {
      let out;
      try { out = await locked(who, () => syncOne(who, ck)); } catch (e) { return; }
      if (!out || out.res !== 'ok' || !out.wrote) return;
      await wait(3500);
    }
  }
  // the screens that show the save, drawn again after a merge brought something in
  function refresh() {
    const cur = G.UI && G.UI.current;
    if (cur === 'menu') G.UI.refreshMenu();
    else if (cur === 'records') G.UI.renderRecords();
    else if (cur === 'forge') G.UI.renderForge();
  }
  // pull, merge, push, for the account playing now (a failure tries again in a minute). An upload is
  // looked for again a few seconds on: it is there, or it goes up again (another device's write in
  // the same second pushed it out).
  let checks = 0, moving = null;
  A.sync = function () {
    clearTimeout(timer); timer = 0;
    if (!A.cur || A.guest || !A.ck) return Promise.resolve(false);
    if (syncP) { again = true; return syncP; }
    const who = A.cur, ck = A.ck;
    status('busy');
    syncP = (async () => {
      let out = { res: 'off' };
      try { if (await cloudReady()) out = await locked(who, () => syncOne(who, ck)); } catch (e) { console.warn('cloud', e); }
      syncP = null;
      if (A.cur !== who || A.ck !== ck) return false;
      const res = out.res;
      // (this device's own password change leaves the old key 'moved': not news)
      if (res.startsWith('gone:')) { if (moving !== who) lose(who, res.slice(5)); return false; }
      status(res === 'ok' ? 'ok' : 'off');
      if (res === 'ok' && out.wrote) A.wroteAt = Date.now();
      if (again) { again = false; A.dirty(); }
      else if (res !== 'ok') timer = setTimeout(() => A.sync(), 60000);
      else if (!out.wrote) checks = 0;
      else if (++checks <= 4) later(4000);
      return res === 'ok';
    })();
    return syncP;
  };
  // The cloud says this device must let go of the account: the password was changed on another
  // device, the account was deleted there, or another device signed in to it. It lets go at once
  // from the menu or a lobby; in a run, once the run is over (its results still go up first: a
  // device that was only pushed aside keeps its keys until it is out).
  function lose(who, why, kind) {
    if (A.cur !== who || (A.lost && A.lost.why !== 'kicked')) return;
    why = why === 'deleted' ? 'deleted' : why === 'kicked' ? 'kicked' : 'moved';
    unguard();
    if (why !== 'kicked') { A.ck = null; clearTimeout(timer); timer = 0; status(''); }
    A.lost = { who, why, kind };
    if (G.Game.inRun() && G.Game.state !== 'gameover') G.UI.toast(lostText(A.lost, 'run'), 'warn', 6);
    A.paintHeld();
    settleLost();
  }
  const LOST_DEL = '다른 기기에서 지운 계정입니다', LOST_MOVED = '다른 기기에서 비밀번호를 바꿨습니다. 새 비밀번호로 들어오세요';
  const KIND = { pc: '컴퓨터', phone: '휴대폰', tab: '태블릿' };
  const whereFrom = (k) => (KIND[k] ? (k === A.kind ? '다른 ' : '') + KIND[k] : '다른 기기');
  // the word for it: 'run' (a run still going), 'held' (its results on screen), 'out' (logged out)
  function lostText(L, when) {
    const tail = when === 'run' ? '. 이번 판이 끝나면 로그아웃합니다' : '. 나가면 로그아웃합니다';
    if (L.why === 'kicked') return whereFrom(L.kind) + (when === 'out' ? '에서 이 계정으로 들어와 로그아웃했습니다' : '에서 이 계정으로 들어왔습니다' + tail);
    if (L.why === 'deleted') return when === 'out' ? LOST_DEL : '다른 기기에서 이 계정을 지웠습니다' + tail;
    return when === 'out' ? LOST_MOVED : '다른 기기에서 비밀번호를 바꿨습니다' + tail;
  }
  function settleLost() {
    const L = A.lost;
    if (!L || A.cur !== L.who) return;
    const room = G.Net && G.Net.inRoom && G.Net.inRoom();
    // a room's lobby is left (nobody is in a run there); a run, or a room's results, wait for the
    // player to leave
    if (room && !G.Game.inRun()) { G.Net.leaveRoom(); G.Game.toMenu(); return; }
    if (G.Game.state !== 'menu' || room) return;
    const ck = L.why === 'kicked' ? A.ck : null;
    if (L.why === 'deleted') drop(L.who);
    forget();
    // (what this device still had goes up on its way out)
    if (ck) flush(L.who, ck);
    A.toAuth('in');
    say('auth-status', lostText(L, 'out'), true);
  }
  A.settle = settleLost;
  // an account and its saves off this device
  function drop(who) {
    const b = book();
    delete b.users[who];
    put(ls, ACC, b);
    put(ls, saveKey(who), null);
    put(ls, baseKey(who), null);
    put(ls, recKey(who), null);
  }
  function link(key, ck) {
    const b = book(), u = b.users[key];
    if (u && (u.pk !== ck.pk || u.d !== ck.d)) { u.pk = ck.pk; u.d = ck.d; put(ls, ACC, b); }
  }

  // ---------------- one device at a time ----------------
  // Signing in writes this device into the account's sign-in record. A device that finds another
  // device written there after it lets go (lose 'kicked'). It looks when it starts, every minute
  // (15 s on claude.ai, where nothing is pushed to it), when it comes back to the screen, and over
  // Nostr it also hears a new record the moment one lands. (gd: the guard, declared at the top)
  // (Nostr: the later time, the lower id on a tie, as relays keep them; the db holds one record, so
  // a different one there is always the newer)
  const newer = (a, b) => (G.Cloud.kind === 'db' ? a.at !== b.at || a.id !== b.id : a.at > b.at || (a.at === b.at && String(a.id) < String(b.id)));
  // how: 'claim' (this device signs in: it takes the record) or 'check' (a reload: the record says
  // whether this device still has the account)
  function guard(who, ck, how, cl) {
    unguard();
    if (!ck || !G.Cloud || !G.Cloud.whoGet) return;
    const g = (gd = { who, ck, mine: null, pend: how === 'claim' ? cl || Date.now() : 0, seen: false, w: null, tick: 0, busy: null, again: false, last: 0 });
    // (a sign-in not yet written survives a reload as one)
    if (g.pend) session(who, kept(who), ck, g.pend);
    guardGo(g);
  }
  function unguard() {
    if (!gd) return;
    clearInterval(gd.tick);
    if (gd.w) gd.w.stop();
    gd = null;
  }
  async function guardGo(g) {
    if (!(await cloudReady()) || gd !== g) return;
    if (!g.w && G.Cloud.watch) g.w = G.Cloud.watch(g.ck, (e) => heardFrom(g, e));
    if (!g.tick) g.tick = setInterval(() => { if (document.visibilityState !== 'hidden') whoStep(g); }, G.Cloud.kind === 'db' ? 15000 : 60000);
    whoStep(g);
  }
  // the record as it stands: this device's, another's (newer than this device's own: out), or
  // nobody's yet (an account from before the record: it becomes this device's)
  function whoStep(g) {
    if (gd !== g) return Promise.resolve();
    if (g.busy) { g.again = true; return g.busy; }
    g.busy = (async () => {
      try {
        const cur = await G.Cloud.whoGet(g.ck);
        if (gd !== g || cur.state === 'off') return;
        g.last = Date.now();
        const other = cur.state === 'ok' && obj(cur.c).dev !== A.dev ? cur : null;
        if (!g.pend) {
          if (cur.state === 'ok') {
            if (other && (!g.mine || newer(cur, g.mine))) { lose(g.who, 'kicked', obj(cur.c).k); return; }
            if (!other && (!g.mine || newer(cur, g.mine))) g.mine = { at: cur.at, id: cur.id };
            g.seen = true;
            return;
          }
          g.pend = Date.now();
        }
        // this device signing in: a sign-in elsewhere after it (this one was made offline) wins
        if (other && +obj(other.c).t > g.pend) { lose(g.who, 'kicked', obj(other.c).k); return; }
        const r = await G.Cloud.whoPut(g.ck, { dev: A.dev, t: g.pend, k: A.kind }, cur.state === 'ok' ? cur.at : 0);
        if (gd !== g || !r) return;
        g.mine = r; g.pend = 0; g.seen = true;
        session(g.who, kept(g.who), g.ck);
      } catch (e) { console.warn('cloud who', e); }
      finally {
        g.busy = null;
        if (g.again && gd === g) { g.again = false; whoStep(g); }
      }
    })();
    return g.busy;
  }
  // pushed by the relays: a sign-in record, an upload, a 'gone:' marker
  function heardFrom(g, e) {
    if (gd !== g) return;
    if (e.kind === 'who') {
      const c = obj(e.c);
      if (c.dev === A.dev) { if (!g.mine || newer(e, g.mine)) g.mine = { at: e.at, id: e.id }; return; }
      // (until this device's own sign-in is written, or its first look is done, a full look decides)
      if (g.pend || !g.seen || !g.mine) { whoStep(g); return; }
      if (newer(e, g.mine)) lose(g.who, 'kicked', c.k);
    } else if (A.cur !== g.who || A.ck !== g.ck) return;
    // another device's upload comes in once no fight is on
    else if (e.kind === 'save') { if (!heard.has(e.id)) { hear(e.id); A.dirty(); } }
    else if (e.kind === 'gone') A.sync();
  }
  A._guard = () => gd;
  G.Events.on('cloud', () => {
    if (A.cur && !A.guest) { A.cs = A.ck ? 'busy' : 'link'; if (A.ck) { A.sync(); if (gd) guardGo(gd); } A.renderCloud(); }
    if (G.UI && G.UI.current === 'auth') { $('auth-note').textContent = noteText(); $('up-hint').hidden = !cloudOn(); }
  });
  // back from another app or tab: what the other device did comes in, and whether it took the
  // account; going away: what is waiting goes up now
  document.addEventListener('visibilitychange', () => {
    if (!A.ck || !A.cur || A.guest) return;
    if (document.visibilityState === 'hidden') { if (timer && A.cs !== 'off') A.sync(); return; }
    if (!syncP && !timer && Date.now() - A.csAt > 60000) A.sync();
    if (gd) { if (gd.w) gd.w.wake(); if (Date.now() - gd.last > 5000) whoStep(gd); }
  });

  // ---------------- what the screens ask for ----------------
  const NO_STORE = '이 화면에서는 계정을 저장할 수 없습니다';
  const OFFLINE = '서버에 연결하지 못했습니다. 인터넷 연결을 확인하세요';
  const matches = async (u, pass) => !!u && (await derive(String(pass || ''), u.salt, u.iter || ITER)) === u.hash;
  // in as an account: this tab (and the device, with keep) remembers it, its save comes up, and
  // with cloud keys this device takes the sign-in record and the first sync starts
  function enterAs(key, keep, ck) {
    stampLast(key);
    if (ck) link(key, ck);
    session(key, keep, ck);
    use(key, ck, 'claim');
  }
  // each answers '' when it went through, or what was wrong; note(text) tells the screen what it is
  // waiting for
  A.signUp = async function (name, pass, pass2, carry, keep, note, code) {
    if (!ls) return NO_STORE;
    name = tidy(name);
    const key = keyOf(name);
    if (!name) return '아이디를 입력하세요';
    if (!NAME_RE.test(name)) return '아이디는 한글, 영문, 숫자 2~12자입니다';
    if (key === 'guest' || name === '게스트') return '쓸 수 없는 아이디입니다';
    if (book().users[key]) return '이미 있는 아이디입니다';
    if (String(pass || '').length < PASS_MIN) return `비밀번호는 ${PASS_MIN}자 이상입니다`;
    if (pass !== pass2) return '비밀번호가 서로 다릅니다';
    pass = String(pass);
    let adm = null;
    if (key === ADMIN_ID) {
      if (!String(code || '').trim()) return '관리자 코드를 입력하세요';
      adm = await admKey(code);
      if (!adm) return '관리자 코드가 맞지 않습니다';
    }
    // the same id and password may already be an account made on another device: then it is that one
    let ck = null, theirs = null;
    if (await cloudReady()) {
      if (note) note('서버에 확인하는 중...');
      ck = await G.Cloud.keys(key, pass);
      const got = await G.Cloud.load(ck);
      if (got.state === 'ok') theirs = asSave(obj(got.data).save);
    }
    const salt = salt16(), hash = await derive(pass, salt, ITER);
    const b = book();
    if (b.users[key]) return '이미 있는 아이디입니다';
    const now = Date.now();
    b.users[key] = adm ? { name, salt, hash, iter: ITER, at: now, last: now, adm } : { name, salt, hash, iter: ITER, at: now, last: now };
    if (!put(ls, ACC, b)) return '저장 공간이 모자라 가입하지 못했습니다';
    if (A.cur) G.Save.write();
    // the guest's records move into the new account, and the guest starts over
    let d = G.Save.blank();
    if (carry) { d = asSave(get(ls, GUEST_SAVE)); put(ls, GUEST_SAVE, G.Save.blank()); }
    if (theirs) d = merge(null, d, theirs);
    put(ls, baseKey(key), theirs);
    put(ls, saveKey(key), d);
    put(ls, recKey(key), null);
    A.joined = !!theirs;
    enterAs(key, keep, ck);
    return '';
  };
  A.logIn = async function (name, pass, keep, note, code) {
    if (!ls) return NO_STORE;
    const key = keyOf(name);
    if (!key) return '아이디를 입력하세요';
    if (!pass) return '비밀번호를 입력하세요';
    pass = String(pass);
    // (the admin id on a device that hasn't had the code: the code first, kept with the account once in)
    let adm = null;
    if (A.needsCode(key)) {
      if (!String(code || '').trim()) return '관리자 코드를 입력하세요';
      adm = await admKey(code);
      if (!adm) return '관리자 코드가 맞지 않습니다';
    }
    const keepAdm = () => { if (!adm) return; const b = book(); if (b.users[key]) { b.users[key].adm = adm; put(ls, ACC, b); } };
    const u = book().users[key];
    if (u && (await matches(u, pass))) {
      let ck = null;
      if (await cloudReady()) {
        ck = await G.Cloud.keys(key, pass);
        // a password changed or the account deleted on another device says so here, before anything
        // starts (a slow cloud doesn't hold the door: the first sync finds out instead)
        if (note) note('서버에 확인하는 중...');
        const got = await Promise.race([G.Cloud.load(ck), wait(2500).then(() => ({ state: 'slow' }))]);
        if (got.state === 'gone' && got.why === 'deleted') { drop(key); return LOST_DEL; }
        if (got.state === 'gone') return LOST_MOVED;
      }
      if (A.cur) G.Save.write();
      keepAdm();
      enterAs(key, keep, ck);
      return '';
    }
    // not on this device, or on it with another password: the cloud may have it
    if (!(await cloudReady())) return u ? '비밀번호가 맞지 않습니다' : '없는 아이디입니다';
    if (note) note('서버에서 찾는 중...');
    const ck = await G.Cloud.keys(key, pass), got = await G.Cloud.load(ck);
    if (got.state === 'off') return u ? '비밀번호가 맞지 않습니다' : OFFLINE;
    if (got.state === 'gone' && got.why === 'deleted') return '지운 계정입니다';
    if (got.state !== 'ok') return u ? '비밀번호가 맞지 않습니다' : '아이디나 비밀번호가 맞지 않습니다';
    // the id is on this device under another password: the cloud's account is this one only if that
    // password moved on (it was changed on another device)
    if (u && !(u.pk && u.d && (await G.Cloud.peek(u)) === 'gone:moved')) return '이 브라우저에 비밀번호가 다른 같은 아이디가 있습니다';
    const data = obj(got.data), theirs = asSave(data.save), shown = tidy(data.name), now = Date.now();
    const salt = salt16(), hash = await derive(pass, salt, ITER), b = book();
    b.users[key] = Object.assign(b.users[key] || { at: now }, { name: NAME_RE.test(shown) && keyOf(shown) === key ? shown : tidy(name), salt, hash, iter: ITER, last: now });
    if (!put(ls, ACC, b)) return '저장 공간이 모자라 들어오지 못했습니다';
    if (A.cur) G.Save.write();
    // whatever this device had under the id joins what the cloud has (its own count goes on, so an
    // upload of it the cloud never got still comes in)
    const had = get(ls, saveKey(key));
    put(ls, saveKey(key), had ? merge(get(ls, baseKey(key)), asSave(had), theirs) : theirs);
    put(ls, baseKey(key), theirs);
    if (!had) put(ls, recKey(key), null);
    keepAdm();
    enterAs(key, keep, ck);
    return '';
  };
  A.playGuest = function () {
    if (A.cur) G.Save.write();
    session('guest', false);
    use('guest');
  };
  function forget() {
    unguard();
    session(null);
    clearTimeout(timer); timer = 0;
    // (the sign-in form comes back with the id that just left)
    if (A.cur && !A.guest && book().users[A.cur]) A.lastName = A.name;
    A.cur = null; A.guest = false; A.name = ''; A.ck = null; A.cs = ''; A.S = null;
    G.Save.data = G.Save.blank();
    G.Events.emit('account');
  }
  A.logOut = function () {
    if (A.cur) G.Save.write();
    const who = A.cur, ck = A.ck, waiting = !!timer || !!syncP || Date.now() - (A.wroteAt || 0) < 15000;
    forget();
    // (the last change still on its way goes up on its own, and the last upload is looked for)
    if (who && ck && waiting) flush(who, ck);
  };
  A.check = async (pass) => !A.guest && !!A.cur && matches(book().users[A.cur], pass);
  A.changePass = async function (old, neu, note) {
    if (A.guest || !A.cur) return '계정으로 들어와야 바꿀 수 있습니다';
    const who = A.cur;
    if (!(await matches(book().users[who], old))) return '지금 비밀번호가 맞지 않습니다';
    if (String(neu || '').length < PASS_MIN) return `새 비밀번호는 ${PASS_MIN}자 이상입니다`;
    if (String(neu) === String(old)) return '지금과 같은 비밀번호입니다';
    let nk = null;
    const salt = salt16(), hash = await derive(String(neu), salt, ITER);
    if (await cloudReady()) {
      // what the cloud has comes in under the old key, all of it goes under the new one (with the
      // uploads' stamps, so every device's count still lines up), and the old one is left saying it
      // moved (other devices still on it find out and ask for the new one). This device doesn't
      // listen to the old key meanwhile: its own 'moved' would send it out.
      if (note) note('서버로 옮기는 중...');
      const was = A.ck, FAIL = '서버에 연결하지 못해 바꾸지 못했습니다. 잠시 뒤 다시 하세요';
      unguard();
      moving = who;
      let err = '';
      try {
        const ok = await G.Cloud.keys(who, String(old));
        nk = await G.Cloud.keys(who, String(neu));
        // (one piece, so no sync of this device's lands on the old key after its 'moved')
        err = await locked(who, async () => {
          const r = await syncOne(who, ok);
          if (A.cur !== who) return '계정을 찾을 수 없습니다';
          if (r.res !== 'ok') return r.res.startsWith('gone:') ? r.res : FAIL;
          const snap = clone(G.Save.data);
          if (!(await G.Cloud.store(nk, { v: 1, name: A.name, at: Date.now(), save: snap, w: r.w })) || !(await G.Cloud.bury(ok, 'moved'))) return FAIL;
          put(ls, baseKey(who), snap);
          if (A.cur === who) { A.S = snap; A.ck = nk; }
          return '';
        });
      } finally { moving = null; }
      if (err.startsWith('gone:')) { lose(who, err.slice(5)); return '이 계정은 다른 기기에서 바뀌었습니다'; }
      if (err) { if (A.cur === who && A.ck === was && was) guard(who, was, 'check'); return err; }
    }
    const b = book();
    if (!b.users[who]) return '계정을 찾을 수 없습니다';
    Object.assign(b.users[who], { salt, hash, iter: ITER }, nk ? { pk: nk.pk, d: nk.d } : {});
    if (!put(ls, ACC, b)) return '저장하지 못했습니다';
    if (nk && A.cur === who) { A.ck = nk; session(who, kept(who), nk); status('ok'); guard(who, nk, 'claim'); }
    return '';
  };
  // an account signed in without its cloud keys (kept from before there was a cloud) gets them here
  A.linkCloud = async function (pass, note) {
    if (A.guest || !A.cur) return '계정으로 들어와야 합니다';
    const who = A.cur;
    if (!(await matches(book().users[who], pass))) return '비밀번호가 맞지 않습니다';
    if (!(await cloudReady())) return OFFLINE;
    const ck = await G.Cloud.keys(who, String(pass));
    if (A.cur !== who) return '';
    A.ck = ck;
    A.S = get(ls, baseKey(who));
    session(who, kept(who), ck);
    guard(who, ck, 'claim');
    if (note) note('서버와 맞추는 중...');
    return (await A.sync()) || A.cur !== who ? '' : OFFLINE;
  };
  // the account and its save are gone for good, here and in the cloud (the password says it is its
  // owner). Unreachable cloud: gone from this device, and the screen says the cloud copy stayed.
  A.remove = async function (pass, note) {
    if (A.guest || !A.cur) return '지울 계정이 없습니다';
    if (!(await matches(book().users[A.cur], pass))) return '비밀번호가 맞지 않습니다';
    const who = A.cur;
    A.removedNote = '';
    if (await cloudReady()) {
      if (note) note('서버에서 지우는 중...');
      // (nothing of this device's may land after the marker, and its own 'deleted' is not news)
      unguard();
      clearTimeout(timer); timer = 0;
      moving = who;
      try {
        const k = await G.Cloud.keys(who, String(pass));
        await locked(who, async () => {
          const st = await G.Cloud.peek(k);
          if (st === 'off' || (st === 'data' && !(await G.Cloud.bury(k, 'deleted')))) A.removedNote = '서버에 연결하지 못해 서버의 기록은 남아 있습니다';
        });
      } finally { moving = null; }
    }
    if (A.cur !== who) return '';
    drop(who);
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
  const codeRows = () => {
    $('in-code-row').hidden = !A.needsCode($('in-name').value);
    $('up-code-row').hidden = !A.needsCode($('up-name').value, true);
  };
  const wipe = () => { for (const id of ['in-pass', 'up-pass', 'up-pass2', 'in-code', 'up-code', 'acc-f1', 'acc-f2']) { const el = $(id); el.value = ''; if (el.type === 'text') el.type = 'password'; } document.querySelectorAll('.af-eye').forEach((b) => { b.textContent = '보기'; b.setAttribute('aria-pressed', 'false'); }); };
  const busyRun = async (statusId, fn) => {
    if (busy) return null;
    busy = true;
    document.body.classList.add('auth-busy');
    say(statusId, '확인하는 중...');
    let err;
    try { err = await fn((m) => say(statusId, m)); } catch (e) { console.error(e); err = '문제가 생겼습니다. 다시 해 보세요'; }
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
    if (A.lastName) { $('in-name').value = A.lastName; $('in-pass').value = ''; A.lastName = ''; }
    else if (!$('in-name').value && n) $('in-name').value = A.recent(1)[0] || '';
    // a guest who came from the menu can go back to it
    $('btn-auth-back').classList.toggle('hidden', !A.cur);
    const code = G.Net && G.Net.pendingCode;
    $('auth-room').textContent = code ? `들어가면 방 ${code}에 참가합니다` : '';
    $('auth-room').hidden = !code;
    codeRows();
    $('auth-forms').classList.toggle('hidden', !ls);
    $('auth-note').textContent = noteText();
    $('up-hint').hidden = !cloudOn();
    A.showTab(t || (n ? 'in' : 'up'));
  };
  function noteText() {
    if (!ls) return '이 화면에서는 저장 공간을 쓸 수 없어 게스트로만 하며, 기록은 남지 않습니다.';
    if (!cloudOn()) return '계정과 기록은 이 브라우저에 저장됩니다.';
    return (G.Cloud.kind === 'db' ? '계정 기록은 암호화해 내 claude.ai 공간에 둡니다.' : '계정 기록은 암호화해 서버에 둡니다.') + ' 다른 기기에서도 같은 아이디와 비밀번호로 이어서 합니다.';
  }
  A.renderMenu = function () {
    const el = $('menu-who');
    if (!el) return;
    el.classList.toggle('hidden', !A.cur);
    $('menu-who-tag').textContent = A.guest ? '게스트' : A.admin ? '관리자' : '계정';
    el.classList.toggle('admin', A.admin);
    $('menu-who-name').textContent = A.guest ? '' : A.name;
    $('btn-who').textContent = A.guest ? '로그인 / 가입' : '로그아웃';
    A.renderCloud();
    // back at the menu: an account another device changed lets go here, and a while since the last
    // look at the cloud brings in what the other device did
    if (A.lost) setTimeout(settleLost, 0);
    else if (A.ck && !syncP && !timer && Date.now() - A.csAt > 60000) A.sync();
  };
  // the cloud's state in words (the settings line, the menu mark's tip)
  const ago = (t) => { const s = (Date.now() - t) / 1000; return s < 50 ? '방금' : s < 3600 ? Math.round(s / 60) + '분 전' : s < 86400 ? Math.round(s / 3600) + '시간 전' : Math.round(s / 86400) + '일 전'; };
  A.cloudLine = function () {
    if (!A.cur || A.guest) return '';
    if (A.cs === 'ok') return '서버에 저장됨, ' + ago(A.csAt);
    if (A.cs === 'busy') return '서버와 맞추는 중...';
    if (A.cs === 'off') return '서버에 연결하지 못해 잠시 뒤 다시 합니다';
    if (A.cs === 'link') return '이 브라우저에만 저장됨';
    return '이 브라우저에 저장된 계정';
  };
  A.renderCloud = function () {
    const m = $('menu-who-sync');
    if (m) { m.hidden = !A.cur || A.guest || !A.cs; m.dataset.s = A.cs; m.title = A.cloudLine(); }
    paintCloud();
  };
  // the settings block's line and button (drawn on their own, so an open form stays open)
  function paintCloud() {
    const sub = $('set-acc-sub'), btn = $('btn-acc-cloud');
    if (!sub || !btn) return;
    if (A.guest) { sub.textContent = '가입하면 지금 기록을 계정으로 옮깁니다'; btn.classList.add('hidden'); return; }
    sub.textContent = A.cloudLine();
    btn.classList.toggle('hidden', !A.cs);
    btn.textContent = A.cs === 'link' ? '다른 기기 연결' : '지금 저장';
    btn.disabled = A.cs === 'busy';
  }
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
    go.textContent = mode === 'pass' ? '바꾸기' : mode === 'link' ? '연결하기' : '계정 지우기';
    go.classList.toggle('danger', mode === 'del');
    go.classList.toggle('primary', mode !== 'del');
    // (what linking does, said once where it is asked)
    say('acc-status', mode === 'link' ? '비밀번호를 넣으면 이 계정을 서버에 두고, 다른 기기에서도 같은 아이디와 비밀번호로 들어옵니다' : '');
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
    paintCloud();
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
  // a device letting go of its account (another device signed in, ...) plays no further run
  A.held = () => !!A.lost && A.lost.who === A.cur;
  // its results screen: no next run from there, and why
  A.paintHeld = function () {
    if (!A.held() || !G.UI || G.UI.current !== 'gameover') return;
    for (const id of ['btn-retry', 'btn-go-lobby', 'btn-continue']) $(id).classList.add('hidden');
    $('go-note').textContent = lostText(A.lost, 'held');
  };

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
      codeRows();
      $('in-pass').focus();
    });
    $('in-name').addEventListener('input', codeRows);
    $('up-name').addEventListener('input', codeRows);
    $('auth-in').addEventListener('submit', async (e) => {
      e.preventDefault();
      const err = await busyRun('auth-status', (note) => A.logIn($('in-name').value, $('in-pass').value, $('in-keep').checked, note, $('in-code').value));
      if (err === '') enter();
      else if (err) G.Audio.play('deny');
    });
    $('auth-up').addEventListener('submit', async (e) => {
      e.preventDefault();
      const carry = !$('up-carry-row').hidden && $('up-carry').checked;
      const err = await busyRun('auth-status', (note) => A.signUp($('up-name').value, $('up-pass').value, $('up-pass2').value, carry, $('up-keep').checked, note, $('up-code').value));
      if (err === '') {
        $('up-name').value = '';
        enter();
        // (the same id and password were already an account on another device)
        if (A.joined) G.UI.toast('다른 기기에서 만든 같은 계정을 불러왔습니다', '', 3.2);
        A.joined = false;
      } else if (err) G.Audio.play('deny');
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
    // linked: put it up now; not yet: ask for the password once
    click('btn-acc-cloud', () => { if (A.cs === 'link') openForm('link'); else if (A.ck) A.sync(); });
    $('acc-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      if (formMode === 'pass') {
        const err = await busyRun('acc-status', (note) => A.changePass($('acc-f1').value, $('acc-f2').value, note));
        if (err === '') { wipe(); say('acc-status', '비밀번호를 바꿨습니다'); G.Audio.play('chest'); }
      } else if (formMode === 'link') {
        const err = await busyRun('acc-status', (note) => A.linkCloud($('acc-f1').value, note));
        if (err === '' && A.cur) { closeForm(); paintCloud(); G.UI.toast('서버에 연결했습니다'); G.Audio.play('chest'); }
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
        const err = await busyRun('acc-status', (note) => A.remove(pass, note));
        if (err === '') { closeForm(); A.toAuth(); say('auth-status', A.removedNote ? '이 기기에서 지웠습니다. ' + A.removedNote : '계정을 지웠습니다', !!A.removedNote); }
      }
    });
  };
})();
