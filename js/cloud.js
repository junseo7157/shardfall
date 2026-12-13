// ============================================================
// SHARDFALL - cloud: an account's save kept off the device, so the same id and password open it on
// any other device. Nobody runs a server for it and nobody signs up anywhere:
//   any website   public Nostr relays (NIP-78 app data, kind 30078). The id and password make, through
//                 PBKDF2, a signing key for the account's one event and a key that seals its content
//                 (AES-GCM). A relay sees a random-looking key, a random-looking tag and sealed bytes;
//                 without the password nobody can find the event, read it or replace it.
//   claude.ai     the artifact's own db, in the viewer's private folder (pages there can't open
//                 sockets), holding the same sealed text.
// Each account is one replaceable event: a newer one takes the older one's place. A password change
// or a deleted account leaves 'gone:moved' / 'gone:deleted' under the old key, so a device still
// signed in with it finds out. Beside it, under a tag of its own, is the sign-in record: the device
// that signed in last (an account plays on one device at a time).
//   G.Cloud.keys(id, pass)  -> { pk, sk, aes, d }       (hex; kept for the session, never sent)
//   G.Cloud.load(keys)      -> { state: 'ok', data, at, id } | { state: 'gone', why } | { state: 'none' }
//                              | { state: 'off' }       ('off': no store answered)
//   G.Cloud.store(keys, o)  -> { at, id } when at least one store took it, else false
//   G.Cloud.bury(keys, why) -> the same, for the 'gone:' marker
//   G.Cloud.whoGet(keys)    -> { state: 'ok', c, at, id } | { state: 'none' } | { state: 'off' }
//   G.Cloud.whoPut(keys, c, after) -> { at, id } | null (always later than `after`)
//   G.Cloud.watch(keys, fn) -> Nostr only: relays push the account's new events as they land
// ============================================================
(() => {
  const G = window.G;
  const C = (G.Cloud = { on: false, kind: '', where: '' });
  const sub = window.crypto && crypto.subtle;
  // (pages too old for big integers or WebCrypto keep their accounts on the device, as before)
  if (!sub || typeof BigInt !== 'function' || typeof TextEncoder !== 'function') return;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ITER = 250000, KIND = 30078;
  // took a test event and gave it back when checked from here (2026-12-12; relay.damus.io dropped
  // the socket, nostr.oxtr.dev was out of disk). A write goes to all of them and a read takes the
  // newest any of them has, so a few can be down at any time.
  const RELAYS = ['wss://nos.lol', 'wss://relay.snort.social', 'wss://offchain.pub', 'wss://nostr.mom', 'wss://relay.nostr.net', 'wss://nostr.bitcoiner.social', 'wss://relay.primal.net'];

  // ---------------- bytes ----------------
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  const unhex = (s) => new Uint8Array((String(s).match(/../g) || []).map((h) => parseInt(h, 16)));
  const cat = (...a) => { const r = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { r.set(x, o); o += x.length; } return r; };
  const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
  const b64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = (s) => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i); return b; };
  const sha = async (b) => new Uint8Array(await sub.digest('SHA-256', b));

  // ---------------- secp256k1 Schnorr signatures (BIP-340) ----------------
  // Only the signer needs to be fast enough for a few signatures a minute; plain BigInt does that
  // in a few milliseconds. (BigInt() calls, not 0n literals, so an older engine can still parse the
  // file and simply goes without.)
  const P = BigInt('0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f');
  const N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141');
  const GX = BigInt('0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798');
  const GY = BigInt('0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8');
  const I0 = BigInt(0), I1 = BigInt(1), I2 = BigInt(2), I3 = BigInt(3), I4 = BigInt(4), I7 = BigInt(7), I8 = BigInt(8);
  const md = (a, m = P) => { const r = a % m; return r < I0 ? r + m : r; };
  function inv(a, m = P) {
    let r0 = md(a, m), r1 = m, s0 = I1, s1 = I0;
    while (r0 > I1) { const q = r1 / r0; [r0, r1] = [r1 - q * r0, r0]; [s0, s1] = [s1 - q * s0, s0]; }
    return md(s0, m);
  }
  // points in Jacobian coordinates [X, Y, Z]; Z = 0 is the point at infinity
  const INF = [I0, I1, I0];
  function dbl(p) {
    const [X, Y, Z] = p;
    if (Z === I0 || Y === I0) return INF;
    const YY = md(Y * Y), S = md(I4 * X * YY), M = md(I3 * X * X), X3 = md(M * M - I2 * S);
    return [X3, md(M * (S - X3) - I8 * YY * YY), md(I2 * Y * Z)];
  }
  function add(p, q) {
    if (p[2] === I0) return q;
    if (q[2] === I0) return p;
    const [X1, Y1, Z1] = p, [X2, Y2, Z2] = q;
    const Z1s = md(Z1 * Z1), Z2s = md(Z2 * Z2);
    const U1 = md(X1 * Z2s), U2 = md(X2 * Z1s), S1 = md(Y1 * Z2 * Z2s), S2 = md(Y2 * Z1 * Z1s);
    if (U1 === U2) return S1 === S2 ? dbl(p) : INF;
    const H = md(U2 - U1), R = md(S2 - S1), HH = md(H * H), HHH = md(H * HH), V = md(U1 * HH), X3 = md(R * R - HHH - I2 * V);
    return [X3, md(R * (V - X3) - S1 * HHH), md(H * Z1 * Z2)];
  }
  function mul(k, pt) {
    let r = INF, q = pt || [GX, GY, I1];
    for (; k > I0; k >>= I1) { if (k & I1) r = add(r, q); q = dbl(q); }
    return r;
  }
  function aff(p) { if (p[2] === I0) return null; const zi = inv(p[2]), z2 = md(zi * zi); return [md(p[0] * z2), md(p[1] * z2 * zi)]; }
  function powm(b, e, m) { let r = I1; b = md(b, m); for (; e > I0; e >>= I1) { if (e & I1) r = md(r * b, m); b = md(b * b, m); } return r; }
  const big = (b) => BigInt('0x' + (hex(b) || '00'));
  const b32 = (x) => unhex(x.toString(16).padStart(64, '0'));
  const even = (y) => (y & I1) === I0;
  const tagged = async (tag, ...parts) => { const t = await sha(enc.encode(tag)); return sha(cat(t, t, ...parts)); };
  async function sign(msg, skHex, aux) {
    const d0 = big(unhex(skHex)), [px, py] = aff(mul(d0)), d = even(py) ? d0 : N - d0;
    const a = await tagged('BIP0340/aux', aux || rand(32)), t = b32(d).map((x, i) => x ^ a[i]);
    const k0 = md(big(await tagged('BIP0340/nonce', t, b32(px), msg)), N);
    if (k0 === I0) throw new Error('nonce');
    const [rx, ry] = aff(mul(k0)), k = even(ry) ? k0 : N - k0;
    const e = md(big(await tagged('BIP0340/challenge', b32(rx), b32(px), msg)), N);
    return hex(cat(b32(rx), b32(md(k + e * d, N))));
  }
  async function verify(sigHex, msg, pkHex) {
    if (!/^[0-9a-f]{128}$/.test(sigHex) || !/^[0-9a-f]{64}$/.test(pkHex)) return false;
    const px = big(unhex(pkHex));
    if (px >= P) return false;
    const c = md(px * px * px + I7);
    let y = powm(c, (P + I1) / I4, P);
    if (md(y * y) !== c) return false;
    if (!even(y)) y = P - y;
    const sig = unhex(sigHex), r = big(sig.subarray(0, 32)), s = big(sig.subarray(32));
    if (r >= P || s >= N) return false;
    const e = md(big(await tagged('BIP0340/challenge', sig.subarray(0, 32), unhex(pkHex), msg)), N);
    const R = aff(add(mul(s), mul(N - e, [px, y, I1])));
    return !!R && even(R[1]) && R[0] === r;
  }
  C._sig = { sign, verify, pub: (skHex) => hex(b32(aff(mul(big(unhex(skHex))))[0])) };

  // ---------------- keys and sealing ----------------
  // id: the account's key (the name in lower case). The salt carries it, so the same password under
  // two ids makes two unrelated keys.
  C.keys = async function (id, pass) {
    const base = await sub.importKey('raw', enc.encode(String(pass)), 'PBKDF2', false, ['deriveBits']);
    const bits = new Uint8Array(await sub.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('shardfall/cloud/1/' + id), iterations: ITER }, base, 512));
    const s = md(big(bits.subarray(0, 32)), N - I1) + I1, aes = bits.slice(32);
    return { pk: hex(b32(aff(mul(s))[0])), sk: hex(b32(s)), aes: hex(aes), d: hex((await sha(cat(enc.encode('shardfall/d/'), aes))).subarray(0, 16)) };
  };
  const okKeys = (k) => !!k && /^[0-9a-f]{64}$/.test(k.pk) && /^[0-9a-f]{64}$/.test(k.sk) && /^[0-9a-f]{64}$/.test(k.aes) && /^[0-9a-f]{32}$/.test(k.d);
  C.okKeys = okKeys;
  const aesKey = (k, use) => sub.importKey('raw', unhex(k.aes), 'AES-GCM', false, [use]);
  async function squeeze(b, Stream) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new Stream('deflate'))).arrayBuffer()); }
  // 'z1:' deflated then sealed, 'p1:' sealed as it is (no CompressionStream); the account's public key
  // is bound in, so a sealed save can't be passed off as another account's
  async function seal(k, obj) {
    let raw = enc.encode(JSON.stringify(obj)), tag = 'p1:';
    if (typeof CompressionStream === 'function') { try { raw = await squeeze(raw, CompressionStream); tag = 'z1:'; } catch (e) { raw = enc.encode(JSON.stringify(obj)); } }
    const iv = rand(12), ct = new Uint8Array(await sub.encrypt({ name: 'AES-GCM', iv, additionalData: unhex(k.pk) }, await aesKey(k, 'encrypt'), raw));
    return tag + b64(cat(iv, ct));
  }
  async function unseal(k, text) {
    const m = /^([pz])1:([A-Za-z0-9+/=]+)$/.exec(text);
    if (!m) throw new Error('format');
    const raw = unb64(m[2]);
    let b = new Uint8Array(await sub.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: unhex(k.pk) }, await aesKey(k, 'decrypt'), raw.subarray(12)));
    if (m[1] === 'z') {
      if (typeof DecompressionStream !== 'function') throw new Error('inflate');
      b = await squeeze(b, DecompressionStream);
    }
    return JSON.parse(dec.decode(b));
  }

  // ---------------- Nostr relays ----------------
  // One socket per relay, opened on first use and closed after a minute with nothing to do.
  const pool = RELAYS.map((url) => ({ url, ws: null, wait: null, subs: new Map(), oks: new Map(), idle: 0 }));
  let subN = 0;
  function connect(r) {
    if (r.ws && r.ws.readyState === 1) return Promise.resolve(r);
    if (r.wait) return r.wait;
    const p = new Promise((res, rej) => {
      let ws;
      try { ws = new WebSocket(r.url); } catch (e) { rej(e); return; }
      const to = setTimeout(() => { try { ws.close(); } catch (e) { /* closing */ } }, 4500);
      ws.onopen = () => { clearTimeout(to); r.ws = ws; res(r); };
      ws.onerror = () => {};
      ws.onclose = () => {
        clearTimeout(to);
        if (r.ws === ws) r.ws = null;
        for (const f of [...r.subs.values()]) f(['CLOSED']);
        for (const f of [...r.oks.values()]) f(false);
        rej(new Error('closed'));
      };
      ws.onmessage = (m) => {
        let d;
        try { d = JSON.parse(m.data); } catch (e) { return; }
        if (!Array.isArray(d)) return;
        if (d[0] === 'OK') { const f = r.oks.get(d[1]); if (f) f(d[2] === true); }
        else if (d[0] === 'EVENT' || d[0] === 'EOSE' || d[0] === 'CLOSED') { const f = r.subs.get(d[1]); if (f) f(d); }
      };
    });
    // (cleared once settled, either way, so a failed relay is tried afresh next time; never inside
    // the executor, which runs before r.wait is even set)
    r.wait = p;
    const clear = () => { if (r.wait === p) r.wait = null; };
    p.then(clear, clear);
    return p;
  }
  const send = (r, msg) => { try { r.ws.send(JSON.stringify(msg)); return true; } catch (e) { return false; } };
  setInterval(() => {
    const now = Date.now();
    for (const r of pool) if (r.ws && !r.subs.size && !r.oks.size && now > r.idle) { try { r.ws.close(); } catch (e) { /* gone */ } r.ws = null; }
  }, 15000);
  // Ask every relay; done when all have answered or failed, 0.9 s after the second answer, or at the
  // deadline. Returns each answering relay with what it had.
  function query(filter, ms = 6000) {
    return new Promise((done) => {
      const answers = [];
      let left = pool.length, finished = false, grace = 0;
      const end = () => { if (finished) return; finished = true; clearTimeout(dead); clearTimeout(grace); done(answers); };
      const dead = setTimeout(end, ms);
      const settle = () => { if (--left <= 0) end(); else if (answers.length >= 2 && !grace) grace = setTimeout(end, 900); };
      for (const r of pool) {
        connect(r).then(() => {
          if (finished) return;
          const id = 'sf' + (++subN).toString(36), got = [];
          let over = false;
          const close = (ok) => {
            if (over) return;
            over = true;
            r.subs.delete(id);
            r.idle = Date.now() + 60000;
            if (r.ws) send(r, ['CLOSE', id]);
            if (ok) answers.push({ r, got });
            settle();
          };
          r.subs.set(id, (m) => { if (m[0] === 'EVENT') got.push(m[2]); else close(m[0] === 'EOSE'); });
          if (!send(r, ['REQ', id, filter])) close(false);
          setTimeout(() => close(false), ms);
        }, () => settle());
      }
    });
  }
  // to every relay (or the ones given). Answers with how many took it as soon as two have (the rest
  // carry on), or when all have answered or timed out.
  function publish(ev, only, ms = 6000) {
    const list = only || pool;
    return new Promise((done) => {
      let ok = 0, left = list.length, over = false;
      const fin = () => { if (!over) { over = true; done(ok); } };
      if (!left) fin();
      for (const r of list) {
        connect(r).then(() => new Promise((res) => {
          let o = false;
          const end = (v) => { if (o) return; o = true; r.oks.delete(ev.id); r.idle = Date.now() + 60000; res(v); };
          r.oks.set(ev.id, end);
          if (!send(r, ['EVENT', ev])) end(false);
          setTimeout(() => end(false), ms);
        }), () => false).then((v) => {
          if (v) ok++;
          if (--left <= 0 || ok >= 2) fin();
        });
      }
    });
  }
  // created_at only moves forward for a key, even two saves in one second (a relay keeps the newest)
  const lastAt = new Map();
  async function event(k, content) {
    const at = Math.max(Math.floor(Date.now() / 1000), (lastAt.get(k.pk) || 0) + 1);
    lastAt.set(k.pk, at);
    const tags = [['d', k.d]];
    const id = hex(await sha(enc.encode(JSON.stringify([0, k.pk, at, KIND, tags, content]))));
    return { id, pubkey: k.pk, created_at: at, kind: KIND, tags, content, sig: await sign(unhex(id), k.sk) };
  }
  // the relay's word is not taken for it: the id and the signature are checked here
  async function genuine(ev, k) {
    if (!ev || typeof ev !== 'object' || ev.kind !== KIND || ev.pubkey !== k.pk || typeof ev.content !== 'string' || !Array.isArray(ev.tags) || !Number.isFinite(ev.created_at)) return false;
    if (!ev.tags.some((t) => Array.isArray(t) && t[0] === 'd' && t[1] === k.d)) return false;
    const id = hex(await sha(enc.encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content]))));
    return id === ev.id && verify(ev.sig, unhex(id), k.pk);
  }
  const nostr = {
    async get(k) {
      const answers = await query({ kinds: [KIND], authors: [k.pk], '#d': [k.d], limit: 2 });
      if (!answers.length) return null;
      const seen = new Map();
      for (const a of answers) for (const ev of a.got) if (ev && typeof ev.id === 'string' && !seen.has(ev.id)) seen.set(ev.id, ev);
      // newest first; the same second goes to the lower id, as relays do
      const list = [...seen.values()].sort((a, b) => b.created_at - a.created_at || (a.id < b.id ? -1 : 1));
      for (const ev of list) {
        if (!(await genuine(ev, k))) continue;
        lastAt.set(k.pk, Math.max(lastAt.get(k.pk) || 0, ev.created_at));
        // the relays that answered without it get it again
        const behind = answers.filter((a) => !a.got.some((x) => x && x.id === ev.id)).map((a) => a.r);
        if (behind.length) publish(ev, behind).catch(() => {});
        return { text: ev.content, at: ev.created_at * 1000, id: ev.id };
      }
      return { text: '' };
    },
    // (after: a time the new event must come after, in ms)
    async put(k, text, after) {
      if (after) lastAt.set(k.pk, Math.max(lastAt.get(k.pk) || 0, Math.floor(after / 1000)));
      const ev = await event(k, text);
      sent.add(ev.id);
      if (sent.size > 64) sent.delete(sent.values().next().value);
      return (await publish(ev)) > 0 ? { at: ev.created_at * 1000, id: ev.id } : false;
    },
  };
  // what this page sent itself (the relays echo it back to a listener before the send is done)
  const sent = new Set();

  // ---------------- claude.ai: the artifact's db ----------------
  // data/users/<viewer>/sf-<tag>: private to whoever is viewing, the page's owner included
  // (data/users/<viewer> is the viewer's own collection; one document per account)
  function artifactStore(db, uid) {
    const ref = (k) => db.collection('data/users/' + uid).doc('sf-' + k.d);
    const fail = { off: true };
    const timed = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res(fail), ms))]);
    return {
      async get(k) {
        let s;
        try { s = await timed(ref(k).get(), 8000); } catch (e) { return null; }
        if (s === fail || !s) return null;
        const d = s.exists && s.data();
        return d && typeof d.t === 'string' ? { text: d.t, at: +d.at || 0 } : { text: '' };
      },
      async put(k, text, after) {
        const at = Math.max(Date.now(), (after || 0) + 1);
        try { return (await timed(ref(k).set({ t: text, at }).then(() => true), 8000)) === true ? { at, id: '' } : false; } catch (e) { return false; }
      },
    };
  }

  // ---------------- what account.js asks for ----------------
  let store = null;
  C.load = async function (k) {
    if (!store || !okKeys(k)) return { state: 'off' };
    const got = await store.get(k);
    if (!got) return { state: 'off' };
    if (!got.text) return { state: 'none' };
    if (got.text.startsWith('gone:')) return { state: 'gone', why: got.text.slice(5), at: got.at };
    try { return { state: 'ok', data: await unseal(k, got.text), at: got.at, id: got.id || '' }; } catch (e) { return { state: 'none', bad: true }; }
  };
  C.store = async (k, obj) => (!!store && okKeys(k) && (await store.put(k, await seal(k, obj)))) || false;
  C.bury = async (k, why) => (!!store && okKeys(k) && (await store.put(k, 'gone:' + why))) || false;
  // what is at an address, without the keys to open it: 'data', 'none', 'gone:<why>' or 'off'
  // (a device asks this of the address its account was last linked to)
  C.peek = async function (k) {
    if (!store || !k || !/^[0-9a-f]{64}$/.test(k.pk) || !/^[0-9a-f]{32}$/.test(k.d)) return 'off';
    const got = await store.get(k);
    return !got ? 'off' : got.text.startsWith('gone:') ? got.text : got.text ? 'data' : 'none';
  };

  // ---------------- which device has the account ----------------
  // The sign-in record sits beside the save under its own tag, sealed with the same key:
  // { dev, t, k } = the device, when it signed in, what kind of device it is.
  const whoTag = new Map();
  async function whoKeys(k) {
    let d = whoTag.get(k.d);
    if (!d) { d = hex((await sha(enc.encode('shardfall/who/' + k.d))).subarray(0, 16)); whoTag.set(k.d, d); }
    return Object.assign({}, k, { d });
  }
  C.whoGet = async function (k) {
    if (!store || !okKeys(k)) return { state: 'off' };
    const kw = await whoKeys(k), got = await store.get(kw);
    if (!got) return { state: 'off' };
    if (!got.text) return { state: 'none' };
    try { return { state: 'ok', c: await unseal(kw, got.text), at: got.at, id: got.id || '' }; } catch (e) { return { state: 'none', bad: true }; }
  };
  C.whoPut = async function (k, c, after) {
    if (!store || !okKeys(k)) return null;
    const kw = await whoKeys(k);
    return (await store.put(kw, await seal(kw, c), after)) || null;
  };
  // Over Nostr a device signed in also listens: a few relays push the account's events the moment
  // they land (another device's save, a new sign-in record, a 'gone:' marker), so a device knows in
  // a second, not at its next look. fn gets { kind: 'who', c, at, id }, { kind: 'save', at, id } or
  // { kind: 'gone', why }. Returns { stop, wake } (wake: back from the background, reopen what died).
  const WATCH_N = 3;
  C.watch = function (k, fn) {
    if (store !== nostr || !okKeys(k)) return null;
    let on = true, kw = null;
    const subs = new Map(), seen = new Set(), since = Math.floor(Date.now() / 1000) - 600;
    const fill = () => {
      if (!on || !kw) return;
      const now = Date.now();
      for (const r of pool) {
        if (subs.size >= WATCH_N) break;
        if (!subs.has(r) && !(r.back > now)) open(r);
      }
    };
    // (a relay that drops the line waits longer each time before it is asked again)
    const drop = (r, id) => {
      if (subs.get(r) !== id) return;
      subs.delete(r);
      r.subs.delete(id);
      r.fails = (r.fails || 0) + 1;
      r.back = Date.now() + Math.min(300000, 4000 * 2 ** Math.min(6, r.fails));
      if (on) setTimeout(fill, 1500);
    };
    const open = (r) => {
      const id = 'sw' + (++subN).toString(36);
      subs.set(r, id);
      connect(r).then(() => {
        if (!on || subs.get(r) !== id) return;
        r.subs.set(id, (m) => {
          if (m[0] === 'EVENT') take(m[2]);
          else if (m[0] === 'EOSE') r.fails = 0;
          else drop(r, id);
        });
        if (!send(r, ['REQ', id, { kinds: [KIND], authors: [k.pk], '#d': [k.d, kw.d], since }])) drop(r, id);
      }, () => drop(r, id));
    };
    const take = async (ev) => {
      if (!on || !ev || typeof ev.id !== 'string' || seen.has(ev.id) || sent.has(ev.id)) return;
      seen.add(ev.id);
      const who = Array.isArray(ev.tags) && ev.tags.some((t) => Array.isArray(t) && t[0] === 'd' && t[1] === kw.d);
      if (!(await genuine(ev, who ? kw : k)) || !on) return;
      lastAt.set(k.pk, Math.max(lastAt.get(k.pk) || 0, ev.created_at));
      const at = ev.created_at * 1000;
      if (who) {
        let c;
        try { c = await unseal(kw, ev.content); } catch (e) { return; }
        if (on) fn({ kind: 'who', c, at, id: ev.id });
      } else if (ev.content.startsWith('gone:')) fn({ kind: 'gone', why: ev.content.slice(5), at, id: ev.id });
      else fn({ kind: 'save', at, id: ev.id });
    };
    whoKeys(k).then((x) => { kw = x; fill(); });
    const tick = setInterval(fill, 20000);
    return {
      stop() {
        on = false;
        clearInterval(tick);
        for (const [r, id] of subs) { r.subs.delete(id); r.idle = Date.now() + 60000; if (r.ws) send(r, ['CLOSE', id]); }
        subs.clear();
      },
      wake() { for (const r of pool) if (r.back > Date.now() + 2000) r.back = Date.now(); fill(); },
      size: () => subs.size,
    };
  };

  if (window.claude && typeof window.claude.use === 'function') {
    // (the platform's answer comes later; until then, and if it never comes, accounts stay local)
    C.kind = 'db';
    C.ready = Promise.all([window.claude.use('db'), window.claude.use('user')]).then(async ([db, user]) => {
      const uid = db && user && typeof user.id === 'function' ? await user.id() : null;
      if (!uid) return false;
      store = artifactStore(db, String(uid));
      C.on = true;
      C.where = 'claude.ai';
      G.Events.emit('cloud');
      return true;
    }).catch(() => false);
  } else if (typeof WebSocket === 'function') {
    store = nostr;
    C.on = true;
    C.kind = 'nostr';
    C.where = 'Nostr';
    C.ready = Promise.resolve(true);
  }
  C._test = { seal, unseal, nostr, query, publish, event, genuine, pool, artifactStore, whoKeys, use(s) { store = s; C.on = !!s; } };
})();
