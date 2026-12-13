// ============================================================
// SHARDFALL - net: co-op built on one small "room" API that only uses presence:
//   every player publishes their own hero (position, aim, buttons, card picks)
//   the host simulates the world and also publishes a compact world snapshot + event log
// Three rooms speak that API:
//   on claude.ai          the artifact platform's `room` capability (signed-in, invited viewers)
//   on any other website  peer-to-peer WebRTC through PeerJS, so a plain link is enough (the game
//                         served on this computer too: its rooms meet the public link's players)
//   on localhost + ?mock  a BroadcastChannel mock for two-tab tests
// ============================================================
(() => {
  const G = window.G, U = G.U;
  // (sf42: peer-to-peer links send only what changed, and the AI teammates' cards apart; an older
  // copy can't read them. sf45: hits are judged along a shot's whole way, and the blood mage's
  // cards and life orbs changed: both sides must play by the same rules. sf46: the blood moon stays
  // where it was called, and says where in its event)
  const PROTO = 'sf46', TAU = Math.PI * 2, MAX_PLAYERS = 4, EV_MAX = 44, BYTE_CAP = 3900;
  // The host's event log holds what its presence can carry: the platform's 4 KB presence takes 44. A
  // peer-to-peer link sends each event once whatever the log's length, so there it holds 256 (room
  // for a link that falls a few messages behind to catch up on every one).
  const EV_MAX_P2P = 256;
  // positions travel as 12 bits: ±81.9 m in 4 cm steps, enough for the widest (4-player) island
  const POS_O = 81.9, POS_K = 25;
  const enc = new TextEncoder();
  const N = (G.Net = {
    mode: 'solo', status: 'off', room: null, nr: null, code: '', role: null, me: null, hostPeer: null,
    roster: [], phase: 'none', peers: [], name: '', color: 0, reason: '', connected: true,
    seq: 0, evBuf: [], teleId: 0, teles: new Map(), lastSeq: -1, snaps: [], offs: [], off: 0, curB: null, gap: 50, lag: 110, lagWant: 110, pollAt: 0,
    runId: 0, seenRun: -1, sendT: 0, mock: false, unsubs: [],
    diff: 'normal', hostDiff: 'normal',
  });
  const DIFF_KEYS = ['easy', 'normal', 'hard', 'hell'];
  const validDiff = (k) => (DIFF_KEYS.includes(k) ? k : 'normal');
  // the game served from this computer, and the public copy friends open
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const PUBLIC_URL = 'https://junseo7157.github.io/shardfall/';

  // ---------------- setup ----------------
  N.init = function () {
    N.name = U.clean(G.Settings.nick, 12) || '모험가' + U.randInt(10, 99);
    N.color = U.clamp(G.Settings.color | 0, 0, 3);
    N.diff = validDiff(G.Settings.diff);
    const m = /^#?([a-z0-9]{4,8})$/.exec(location.hash || '');
    N.pendingCode = m ? m[1] : '';
    // a host whose page just moved to a new build (enterRoom) comes back to the co-op screen
    if (/[?&]co=1\b/.test(location.search)) {
      N.afterUpdate = true;
      try { history.replaceState(null, '', location.href.replace(/[?&]co=1\b/, '')); } catch (e) { /* sandboxed */ }
    }
    if (window.claude && typeof window.claude.use === 'function') {
      N.status = 'connecting';
      Promise.resolve(window.claude.use('room')).then((r) => {
        N.room = r || null;
        N.status = r ? 'ready' : 'unavailable';
        G.Events.emit('net');
      }).catch(() => { N.status = 'unavailable'; G.Events.emit('net'); });
    } else if (LOCAL && /[?&]mock\b/.test(location.search)) {
      // (two-tab tests only: the game on this computer otherwise uses the real network below, so
      // a room made here is one friends can join through the public link)
      N.room = mockRoom();
      N.mock = true;
      N.status = 'ready';
    } else {
      N.p2p = true;
      N.status = 'connecting';
      loadPeerJS().then((Peer) => {
        N.room = p2pRoom(Peer);
        N.status = 'ready';
        G.Events.emit('net');
      }).catch(() => {
        N.status = 'unavailable';
        N.offNote = '같이 하기 연결 도구를 불러오지 못했습니다. 인터넷 연결을 확인하고 새로고침하세요.';
        G.Events.emit('net');
      });
    }
  };
  // the link that drops a friend straight into this room. The game opened on this computer (the app's
  // own browser) can't be reached by friends, so its rooms invite through the public friend link
  N.inviteLink = () => (N.p2p && N.code ? (LOCAL ? PUBLIC_URL : location.href.split('#')[0]) + '#' + N.code : '');
  N.available = () => !!N.room;
  N.setIdentity = function (name, color) {
    N.name = U.clean(name, 12) || N.name;
    N.color = U.clamp(color | 0, 0, 3);
    G.Settings.nick = N.name;
    G.Settings.color = N.color;
    G.saveSettings();
  };
  const randomCode = () => Array.from({ length: 5 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(Math.random() * 31)]).join('');
  const valid = (p) => p && p.kind === 'viewer' && p.presence && p.presence.g === PROTO;
  // someone in the room on another build: they show up, but can't play with this one
  const odd = (p, rl) => p && !p.isMe && p.presence && typeof p.presence.g === 'string' && p.presence.g !== PROTO && p.presence.rl === rl;

  // The build this page runs (index.html), and the newest one on the friend-link site. A page left
  // open from before an update can't share a room with the new one, so entering a room checks first.
  const BUILD = String(window.SF_BUILD || '');
  async function latestBuild() {
    if (!N.p2p || !/\.github\.io$/.test(location.hostname)) return '';
    try {
      const live = await (await fetch(location.pathname + '?nc=' + Date.now(), { cache: 'no-store' })).text();
      const m = /String\(Date\.now\(\)\) : '(\d+)'/.exec(live);
      return m ? m[1] : '';
    } catch (e) { return ''; }
  }

  N.createRoom = () => enterRoom(randomCode(), 'host');
  N.joinRoom = (code) => {
    code = String(code || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
    if (code.length < 4) { N.reason = '방 코드를 확인해 주세요'; G.Events.emit('net'); return Promise.resolve(false); }
    return enterRoom(code, 'guest');
  };
  async function enterRoom(code, role, tries = 0) {
    if (!N.room) return false;
    // an older page moves to the new build first: a guest comes back straight into this room, a
    // host back to the co-op screen
    const latest = tries ? '' : await latestBuild();
    if (latest && BUILD && latest !== BUILD) {
      N.reason = '새 버전으로 다시 여는 중...';
      G.Events.emit('net');
      setTimeout(() => location.replace(location.pathname + '?v=' + latest + (role === 'guest' ? '#' + code : '&co=1')), 700);
      return false;
    }
    await N.leaveRoom(true);
    N.code = code; N.role = role; N.reason = ''; N.status = 'joining';
    N.phase = role === 'host' ? 'lobby' : 'none';
    N.roster = []; N.hostPeer = null; N.hostSeen = false; N.me = null;
    N.ai = []; N.aiInfo = new Map();
    N.lastSeq = -1; N.snaps = []; N.offs = []; N.evBuf = []; N.seenRun = -1;
    G.Events.emit('net');
    try {
      // peer-to-peer: the host's tab becomes the room itself, guests dial it
      N.nr = await (N.p2p ? N.room.join('sf-' + code, { hub: role === 'host' }) : N.room.join('sf-' + code));
    } catch (e) {
      const why = e && e.code;
      // someone already holds this code: a host just takes a fresh one
      if (why === 'taken' && role === 'host' && tries < 3) return enterRoom(randomCode(), 'host', tries + 1);
      N.status = 'ready';
      N.code = '';
      N.reason = why === 'not_permitted' ? '여기서는 같이 하기를 쓸 수 없습니다 (로그인과 공유 초대 필요)'
        : why === 'network' ? '연결 서버에 닿지 못했습니다. 인터넷 연결을 확인하고 다시 시도하세요'
          : why === 'unsupported' ? '이 브라우저는 같이 하기(WebRTC)를 지원하지 않습니다. 최신 크롬, 엣지, 사파리로 여세요'
            : '방에 들어가지 못했습니다. 잠시 뒤 다시 시도하세요';
      G.Events.emit('net');
      return false;
    }
    const onErr = (e) => { if (e && (e.code === 'revoked' || e.code === 'not_granted')) { N.reason = '연결이 끊겼습니다'; N.leaveRoom(); } };
    N.unsubs = [N.nr.onPeers(onPeers, onErr), N.nr.onConnection((c) => { N.connected = c; G.Events.emit('net'); }, onErr)];
    N.status = 'inroom';
    N.joinAt = performance.now();
    try { location.hash = code; } catch (e) { /* sandboxed */ }
    publish();
    G.Events.emit('net');
    return true;
  }
  N.leaveRoom = async function (quiet) {
    for (const u of N.unsubs) { try { u(); } catch (e) { /* ignore */ } }
    N.unsubs = [];
    const nr = N.nr;
    N.nr = null;
    if (nr) { try { await nr.leave(); } catch (e) { /* ignore */ } }
    N.role = null; N.code = ''; N.roster = []; N.phase = 'none'; N.hostPeer = null; N.ai = []; N.aiInfo = new Map();
    if (N.status === 'inroom' || N.status === 'joining') N.status = N.room ? 'ready' : 'unavailable';
    if (!quiet) { try { if (location.hash) location.hash = ''; } catch (e) { /* ignore */ } G.Events.emit('net'); }
  };

  // ---------------- roster ----------------
  function onPeers(ch) {
    N.peers = ch.peers || [];
    for (const p of N.peers) if (p.isMe && p.sameTab) N.me = p.peer;
    // on another build: a host this guest can't play with, or a guest this host can't take
    N.oddHost = N.role === 'guest' && !N.peers.some((p) => valid(p) && p.presence.rl === 'h') && N.peers.some((p) => odd(p, 'h'));
    N.oddGuest = N.role === 'host' && N.peers.some((p) => odd(p, 'g'));
    if (N.role === 'host') hostRoster();
    else if (N.role === 'guest') {
      const hp = N.peers.find((p) => valid(p) && p.presence.rl === 'h');
      if (hp) { if (!N.hostSeen) N.hostSeenAt = performance.now(); N.hostPeer = hp.peer; N.hostSeen = true; }
      else if (N.hostSeen) { N.hostSeen = false; G.Game.netEnded('방장이 방을 나갔습니다'); }
    }
    G.Events.emit('net');
  }
  function hostRoster() {
    if (!N.me) return;
    const live = new Set(N.peers.filter(valid).map((p) => p.peer));
    const before = N.roster.slice();
    N.roster = N.roster.filter((k) => k === N.me || live.has(k) || botKey(k));
    if (!N.roster.includes(N.me)) N.roster.unshift(N.me);
    if (N.phase === 'lobby') {
      for (const p of N.peers) {
        if (!valid(p) || p.isMe || p.presence.rl !== 'g' || N.roster.includes(p.peer)) continue;
        // a person always gets a seat: the last AI teammate makes room
        if (N.roster.length >= MAX_PLAYERS) {
          const k = N.roster.slice().reverse().find(botKey);
          if (!k) break;
          dropBot(k);
        }
        N.roster.push(p.peer);
      }
      // people first, then the AI teammates
      N.roster = N.roster.filter((k) => !botKey(k)).concat(N.roster.filter(botKey));
    }
    for (const k of before) if (!N.roster.includes(k)) G.Game.netPlayerLeft(k);
  }
  N.lobbyList = function () {
    const byPeer = new Map(N.peers.map((p) => [p.peer, p]));
    if (N.role === 'host' && N.phase === 'lobby') assignClasses();
    return N.roster.map((k, i) => {
      const bot = botInfo(k);
      if (bot) return { key: k, me: false, host: false, ai: true, name: 'AI ' + bot.name, color: bot.color, forge: bot.forge || '', cls: N.classOf(k) };
      const p = byPeer.get(k), pr = (p && p.presence) || {};
      const me = k === N.me;
      return { key: k, me, host: i === 0, name: me ? N.name : U.clean(pr.nm, 12) || '모험가', color: me ? N.color : U.clamp(U.num(pr.cl, 0) | 0, 0, 3), forge: me ? G.Upgrades.forgeCode() : String(pr.fg || '').replace(/[^0-9]/g, '').slice(0, 11), cls: N.classOf(k) };
    });
  };

  // ---------------- AI teammates (the host keeps them; everyone else hears about them in w.an) ----------------
  // { key: 'ai1'.., name, color, cls, forge }: the host's own soul forge, so a bot is as well kitted as its host
  N.ai = [];
  N.aiInfo = new Map();
  const botKey = (k) => N.ai.some((a) => a.key === k);
  const botInfo = (k) => N.ai.find((a) => a.key === k) || N.aiInfo.get(k) || null;
  N.isAI = (k) => !!botInfo(k);
  function dropBot(k) {
    N.ai = N.ai.filter((a) => a.key !== k);
    N.roster = N.roster.filter((q) => q !== k);
    N.assigned.delete(k);
  }
  N.addAI = function () {
    if (N.role !== 'host' || N.phase !== 'lobby' || N.roster.length >= MAX_PLAYERS) return false;
    let n = 1;
    while (N.ai.some((a) => a.key === 'ai' + n)) n++;
    const list = N.lobbyList(), used = list.map((it) => it.color);
    const color = [0, 1, 2, 3].find((c) => !used.includes(c)) ?? n % 4;
    const a = { key: 'ai' + n, name: G.AI.nameFor(N.ai.map((q) => q.name)), color, cls: G.AI.suggestClass(list.map((it) => it.cls)), forge: G.Upgrades.forgeCode() };
    N.ai.push(a);
    N.roster.push(a.key);
    assignClasses();
    G.Events.emit('net');
    return true;
  };
  N.removeAI = function (k) {
    if (N.role !== 'host' || N.phase !== 'lobby') return;
    dropBot(k);
    G.Events.emit('net');
  };
  // the next character nobody has
  N.cycleAI = function (k) {
    const a = N.ai.find((q) => q.key === k);
    if (!a || N.phase !== 'lobby') return;
    const taken = new Set(N.roster.filter((q) => q !== k).map((q) => N.classOf(q))), order = G.Classes.order, i = order.indexOf(a.cls);
    for (let j = 1; j <= order.length; j++) { const c = order[(i + j) % order.length]; if (!taken.has(c)) { a.cls = c; break; } }
    assignClasses();
    G.Events.emit('net');
  };

  // ---------------- characters: one each, no two alike ----------------
  // Everyone says which character they want (presence 'ch'); the host settles it in roster order
  // (the host first, then whoever came in earlier) and publishes the result (w.cl) for all to follow.
  N.cls = G.Classes.valid(G.Settings.coopClass) ? G.Settings.coopClass : 'shard';
  N.assigned = new Map();
  function assignClasses() {
    const byPeer = new Map(N.peers.map((p) => [p.peer, p])), taken = new Set();
    N.assigned = new Map();
    // (people come before the AI teammates in the roster, so a person's choice always wins; a bot
    // whose character a person took moves to the one it was given)
    for (const k of N.roster) {
      const bot = N.ai.find((a) => a.key === k);
      const pr = k === N.me || bot ? null : byPeer.get(k) && byPeer.get(k).presence;
      let want = bot ? bot.cls : k === N.me ? N.cls : pr && pr.ch;
      // (a bot that has to move picks round the other bots' characters too, so the party stays mixed)
      if (!G.Classes.valid(want) || taken.has(want)) want = bot ? G.AI.suggestClass([...taken, ...N.ai.filter((q) => q !== bot).map((q) => q.cls)]) : G.Classes.order.find((c) => !taken.has(c)) || 'shard';
      if (bot) bot.cls = want;
      taken.add(want);
      N.assigned.set(k, want);
    }
    return N.roster.map((k) => N.assigned.get(k));
  }
  N.classOf = (k) => N.assigned.get(k) || (k === N.me ? N.cls : 'shard');
  // who already holds a character (another player's key), or null (an AI teammate gives way to a person)
  N.classTaker = (id) => { for (const [k, c] of N.assigned) if (c === id && k !== N.me && !N.isAI(k)) return k; return null; };
  N.setClass = function (id) {
    if (!G.Classes.valid(id) || N.classTaker(id)) return false;
    N.cls = id;
    N.clsAt = performance.now();
    G.Settings.coopClass = id;
    G.saveSettings();
    if (N.role === 'host') assignClasses();
    else N.assigned.set(N.me, id); // shown at once; the host's answer confirms it
    G.Events.emit('net');
    return true;
  };
  N.waiting = function () {
    if (N.role !== 'guest') return '';
    if (!N.hostSeen) {
      if (N.oddHost) return '방장과 게임 버전이 달라요. 둘 다 새로고침한 뒤 다시 들어와 주세요';
      return performance.now() - (N.joinAt || 0) > 7000 ? '방을 찾지 못했습니다. 코드가 맞는지, 방장이 방을 열어 두었는지 확인하고, 안 되면 둘 다 새로고침하세요' : '방장을 찾는 중...';
    }
    if (N.me && !N.roster.includes(N.me)) {
      if (N.phase === 'play') return '게임이 진행 중입니다. 이번 판이 끝나면 들어갈 수 있습니다';
      // the host's roster takes a moment to list a newcomer (longer through the relay: about 0.4 s
      // each way, so it gets 8 s before the room is called full)
      return performance.now() - (N.hostSeenAt || 0) < 8000 ? '방에 들어가는 중...' : '방이 가득 찼습니다 (최대 4명)';
    }
    return '';
  };
  N.isHost = () => N.role === 'host';
  N.inRoom = () => !!N.nr;
  N.setPhase = function (ph) { N.phase = ph; if (ph === 'lobby') hostRoster(); G.Events.emit('net'); };
  // the host picks the difficulty in the lobby; guests just see it
  N.setDiff = function (k) {
    if (!N.isHost()) return;
    N.diff = validDiff(k);
    G.Settings.diff = N.diff;
    G.saveSettings();
    G.Events.emit('net');
  };
  N.roomDiff = () => (N.role === 'guest' ? N.hostDiff : N.diff);

  // ---------------- events (host → clients) ----------------
  const CRIT = new Set(['banner', 'toast', 'bossBar', 'meteor', 'ultStart', 'phoenix', 'heroDie', 'chestOpen', 'warp', 'clearShots', 'bigSlam', 'bossFinal', 'lance', 'nova', 'slam', 'obBreak', 'obGrow',
    'ultFx', 'sumEnd', 'cdReset', 'gdDome', 'enTitan', 'chStop', 'chHaste', 'gsYank', 'zoneFx',
    'shCrystal', 'gdFort', 'rgEagle', 'rgTalon', 'pyPhoenix', 'clAngel', 'bzWind', 'bzCleave', 'enOrbital', 'asStar', 'gsCoins', 'gsRico',
    'nkGate', 'nkSkel', 'nkMove', 'gvHole', 'drTree', 'bmTriple', 'bmParry', 'bdSym', 'bdBell', 'enMark', 'nkAct',
    // (the class cards: a song change carries '앙코르', the auto-built turrets and second hawks are summons)
    'bdSong', 'enTurret', 'rgHawk',
    // (the third five: the thunder god carries its brawler from strike to strike)
    'vtZap', 'vtClap', 'vtArc', 'vtReset', 'alPot', 'hmMoon', 'tsSealed', 'tsNine',
    // (the astrologer's constellations: a rising one's second leap, its twin, its shards, the Big Dipper)
    'stArrow', 'stLion', 'stSwan', 'stSeek', 'stDipper',
    // (the puppeteer: what hangs on its strings, what it throws, the puppets of its ultimate)
    'ppHold', 'ppFree', 'ppThrow', 'ppDance', 'ppBind',
    // (BUILD 66: the guardian's leap into its fortress carries its owner)
    'gdLeap']);
  function pushEv(e, critical) {
    N.seq++;
    e.unshift(N.seq);
    e.crit = !!critical;
    e.at = performance.now();
    N.evBuf.push(e);
    if (N.evBuf.length > (N.p2p ? EV_MAX_P2P : EV_MAX)) {
      // Peer to peer each event goes to each link once, the oldest makes room. The platform's
      // presence carries the log whole, so there the effects go first and what matters stays (attack
      // warnings, boss patterns, banners), but for 2 s at most: those used to pile up until the log
      // held nothing else, and from then on every new effect was dropped the moment it came (a boss
      // fight's boulders filled it within a minute, and the other players lost most hits and blasts)
      let i = 0;
      if (!N.p2p && performance.now() - N.evBuf[0].at < 2000) { const j = N.evBuf.findIndex((q) => !q.crit); if (j >= 0) i = j; }
      N.evBuf.splice(i, 1);
    }
  }
  N.vis = function (name, ...args) {
    const fn = G.Vis[name];
    if (fn) { try { fn(...args); } catch (err) { console.warn('vis', name, err); } }
    if (N.mode === 'host') pushEv(['v', name, ...args], CRIT.has(name));
  };
  N.visBy = function (key, name, ...args) {
    const fn = G.Vis[name];
    if (fn) { try { fn(...args); } catch (err) { console.warn('vis', name, err); } }
    if (N.mode === 'host') pushEv(['w', key, name, ...args], true);
  };
  N.pattern = function (kind, p) { if (N.mode === 'host') pushEv(['p', kind, p], true); };
  N.tele = function (o) {
    const h = G.FX.telegraph(o);
    if (N.mode !== 'host') return h;
    const id = (N.teleId = (N.teleId + 1) % 100000);
    const fan = o.shape === 'fan';
    pushEv(['t', id, { s: o.shape === 'rect' ? 1 : fan ? 2 : 0, x: U.r1(o.x), z: U.r1(o.z), r: U.r1(o.r || 0), a: U.r2(o.angle || 0), l: U.r1(o.length || 0), w: U.r1(o.width || 0), d: U.r2(o.dur || 1), c: o.color == null ? 0xff3344 : o.color, h: o.hold ? 1 : 0, k: o.k || 0,
      q: fan ? U.r2(o.arc || 0) : 0, v: fan ? o.sweep || 0 : 0, g: fan ? U.r2(o.lag || 0) : 0 }], true);
    return { kill() { h.kill(); pushEv(['k', id], true); }, set: (x, z) => h.set(x, z), get progress() { return h.progress; } };
  };

  // untrusted values from other players: numbers clamped, strings cleaned, nothing else
  const cleanVal = (v, depth = 0) => {
    if (typeof v === 'number') return Number.isFinite(v) ? U.clamp(v, -1e6, 1e6) : 0;
    if (typeof v === 'string') return U.clean(v, 90);
    if (typeof v === 'boolean') return v;
    if (Array.isArray(v) && depth < 3) return v.slice(0, 40).map((q) => cleanVal(q, depth + 1));
    if (v && typeof v === 'object' && depth < 2) { const o = {}; for (const k of Object.keys(v).slice(0, 24)) if (/^[a-z0-9]{1,4}$/i.test(k)) o[k] = cleanVal(v[k], depth + 1); return o; }
    return 0;
  };
  function runEvent(e) {
    const type = e[1];
    if (type === 'v' || type === 'w') {
      let i = 2;
      if (type === 'w') { if (e[2] === N.me) return; i = 3; }
      const name = String(e[i]);
      if (!Object.prototype.hasOwnProperty.call(G.Vis, name) || name === 'update' || name === 'clear') return;
      G.Vis[name](...e.slice(i + 1).map((q) => cleanVal(q)));
    } else if (type === 't') {
      const o = cleanVal(e[3]);
      const h = G.FX.telegraph({ shape: o.s === 1 ? 'rect' : o.s === 2 ? 'fan' : 'circle', x: o.x, z: o.z, r: U.clamp(o.r, 0, 40), angle: o.a, length: U.clamp(o.l, 0, 80), width: U.clamp(o.w, 0, 20), dur: U.clamp(o.d, 0.05, 10), color: o.c, hold: !!o.h, k: o.k || 1.6,
        arc: U.clamp(o.q || 0, 0, 3.2), sweep: U.clamp(o.v || 0, -1, 1), lag: U.clamp(o.g || 0, 0, 0.95) });
      N.teles.set(e[2], h);
      if (N.teles.size > 60) N.teles.delete(N.teles.keys().next().value);
    } else if (type === 'k') {
      const h = N.teles.get(e[2]);
      if (h) { h.kill(); N.teles.delete(e[2]); }
    } else if (type === 'p') {
      G.Patterns.start(String(e[2]), cleanVal(e[3]), true);
    }
  }
  function processEvents(list) {
    if (!Array.isArray(list)) return;
    let maxSeq = N.lastSeq;
    for (const e of list) {
      if (!Array.isArray(e) || typeof e[0] !== 'number') continue;
      if (N.lastSeq < 0 || e[0] <= N.lastSeq) { maxSeq = Math.max(maxSeq, e[0]); continue; }
      try { runEvent(e); } catch (err) { console.warn('net event', err); }
      maxSeq = Math.max(maxSeq, e[0]);
    }
    if (N.lastSeq < 0) maxSeq = list.reduce((m, e) => Math.max(m, Array.isArray(e) ? +e[0] || 0 : 0), 0);
    N.lastSeq = maxSeq;
  }

  // ---------------- world snapshot ----------------
  function packEnemies() {
    const E = G.Enemies, out = [];
    let s = '';
    for (const e of E.list) {
      if (!e.alive) continue;
      const ti = Math.max(0, E.TYPE_KEYS.indexOf(e.type)) & 15, af = Math.max(0, E.AFFIX_KEYS.indexOf(e.affix));
      const fl = (e.spawnT > 0 ? 1 : 0) | (e.freeze > 0 ? 2 : 0) | (e.burn > 0 ? 4 : 0) | (e.slowK > 0 ? 8 : 0) | (e.lunge > 0.5 ? 16 : 0) | (e.critT > 0 ? 32 : 0);
      const f = Math.round((((e.facing % TAU) + TAU) % TAU) / TAU * 63);
      const st = (Math.max(0, E.STATE_KEYS.indexOf(e.state)) & 15) | (e.elite ? 16 : 0);
      // id(2) type+affix(1) x(2) z(2) facing(1) hp(2) flags(1) state+elite(1)
      s += U.enc(e.id, 2) + U.enc(ti | (af << 4), 1) + U.enc(U.clamp((e.x + POS_O) * POS_K, 0, 4095), 2) + U.enc(U.clamp((e.z + POS_O) * POS_K, 0, 4095), 2)
        + U.enc(f, 1) + U.enc(Math.round(U.clamp(e.hp / e.maxHp, 0, 1) * 4095), 2) + U.enc(fl, 1) + U.enc(st, 1);
      if (s.length >= 960) { out.push(s); s = ''; }
    }
    if (s) out.push(s);
    return out;
  }
  function unpackEnemies(arr) {
    const out = [];
    if (!Array.isArray(arr)) return out;
    for (const s of arr.slice(0, 3)) {
      if (typeof s !== 'string') continue;
      for (let i = 0; i + 12 <= s.length; i += 12) {
        const tf = U.dec(s, i + 2, 1), sf = U.dec(s, i + 11, 1);
        out.push({ id: U.dec(s, i, 2), ti: tf & 15, el: !!(sf & 16), af: (tf >> 4) & 3, x: U.dec(s, i + 3, 2) / POS_K - POS_O, z: U.dec(s, i + 5, 2) / POS_K - POS_O,
          f: (U.dec(s, i + 7, 1) / 63) * TAU, hp: U.dec(s, i + 8, 2) / 4095, fl: U.dec(s, i + 10, 1), st: sf & 15 });
      }
    }
    return out;
  }
  function buildWorld() {
    const w = { ph: N.phase, rs: N.roster.slice(), rid: N.runId, df: N.diff };
    // (the host's clock, for drawing a run in step; a lobby that doesn't change then sends nothing)
    if (N.phase !== 'lobby') w.ht = Math.round(performance.now());
    // characters are settled in the lobby and stay fixed for the run
    w.cl = N.phase === 'lobby' ? assignClasses() : N.roster.map((k) => N.classOf(k));
    // the AI teammates: who they are, and (in a run) their heroes as a player's presence would carry
    // them; their cards apart (ap), as they seldom change
    if (N.ai.length) w.an = N.ai.map((a) => [a.key, a.name, a.color, a.forge]);
    if (N.phase === 'lobby' || N.mode !== 'host') return w;
    if (N.ai.length) {
      w.ai = []; w.ap = [];
      for (const a of N.ai) {
        const h = G.Heroes.get(a.key);
        if (h) { w.ai.push([a.key, h.netState()]); w.ap.push([a.key, h.picks, h.netPr | 0]); }
      }
    }
    Object.assign(w, G.Game.netInfo());
    w.h = N.roster.map((k) => {
      const h = G.Heroes.get(k);
      return h ? [Math.round(h.hp), Math.round(h.stats.maxHp), h.alive ? 1 : 0, Math.round(h.ult), U.r1(Math.max(0, h.ultT)), h.rv, Math.round(h.shieldHp || 0), h.rvh || 0, Math.round(h.res || 0)] : 0;
    });
    w.e = packEnemies();
    w.ob = G.World.brokenCode();
    w.b = G.Bosses.netState();
    w.o = G.Pickups.netOrbs();
    w.c = G.Pickups.netChests();
    w.ev = N.evBuf.map((e) => e.slice());
    return w;
  }
  const bytes = (o) => enc.encode(JSON.stringify(o)).length;
  function publish() {
    if (!N.nr) return;
    const P = G.Player;
    const o = { g: PROTO, rl: N.role === 'host' ? 'h' : 'g', nm: N.name, cl: N.color, fg: G.Upgrades.forgeCode(), ch: N.cls };
    // the hero's state carries the run it belongs to, so a leftover from the last run is never replayed
    if (N.mode !== 'solo' && P && G.Game.inRun()) { o.p = P.netState(); o.up = P.picks; o.pr = G.Game.picksDone; o.ri = N.role === 'host' ? N.runId : N.seenRun; }
    else { o.p = null; o.up = null; o.pr = null; o.ri = null; }
    if (N.role === 'host') {
      const w = buildWorld();
      o.w = w;
      // keep under the platform's 4 KiB presence limit: drop cosmetic events first, then everything
      // old. (Peer to peer there is no limit, and each event goes once: guests get every effect.)
      if (!N.p2p) {
        let n = bytes(o);
        if (n > BYTE_CAP && w.ev && w.ev.length) {
          // (each event's share counted once, rather than the whole presence measured again after
          // every event taken out; then measured exactly)
          const sz = w.ev.map((e) => enc.encode(JSON.stringify(e)).length + 1);
          while (n > BYTE_CAP && w.ev.length) {
            let i = w.ev.findIndex((e) => e[1] === 'v' && !CRIT.has(e[2]));
            if (i < 0) i = 0;
            w.ev.splice(i, 1);
            n -= sz.splice(i, 1)[0];
          }
          n = bytes(o);
          while (n > BYTE_CAP && w.ev.length) { w.ev.shift(); n = bytes(o); }
        }
        if (n > BYTE_CAP) { w.o = ''; w.c = []; }
      }
    }
    N.nr.presence(o).catch((e) => { if (e && e.code === 'invalid_argument') console.warn('presence too large', e.message); });
  }

  // ---------------- per frame ----------------
  N.update = function (dt) {
    if (!N.nr) return;
    // the host's world 20 times a second, a guest's hero 30, on average whatever the frame rate (it
    // used to wait for the frame after: the host's ran at 15 on a 60 Hz screen)
    N.sendT -= dt;
    if (N.sendT <= 0) { N.sendT = Math.max(0.008, N.sendT + (N.role === 'host' ? 0.05 : 0.033)); publish(); }
    readPeers();
    if (N.role === 'guest') readHost();
  };
  function readPeers() {
    const peers = N.nr.peers();
    for (const p of peers) {
      if (p.peer === N.me || !valid(p)) continue;
      const h = G.Heroes.get(p.peer);
      if (!h) continue;
      const pr = p.presence;
      const rid = N.role === 'host' ? N.runId : N.seenRun;
      if (pr.p && pr.p !== h.lastNetP && U.num(pr.ri, -1) === rid) { h.lastNetP = pr.p; h.applyNet(pr.p); }
      if (typeof pr.up === 'string' && pr.up !== h.lastUp) { h.lastUp = pr.up; h.syncPicks(pr.up); }
      h.netPr = U.num(pr.pr, 0, 0, 999) | 0;
      h.name = U.clean(pr.nm, 12) || h.name;
    }
  }
  function readHost() {
    // (a look right after this page stalled, building the arena or on a slow frame, finds the world
    // late through no fault of the link: it doesn't count toward how unevenly the link delivers)
    const now = performance.now(), stalled = now - N.pollAt > 100;
    N.pollAt = now;
    const peers = N.nr.peers();
    const hp = peers.find((p) => p.peer === N.hostPeer && valid(p)) || peers.find((p) => valid(p) && p.presence.rl === 'h');
    if (!hp) return;
    const w = hp.presence.w;
    if (!w || w === N.lastW || typeof w !== 'object') return;
    N.lastW = w;
    if (Array.isArray(w.rs)) N.roster = w.rs.filter((s) => typeof s === 'string').slice(0, MAX_PLAYERS);
    // the host's AI teammates
    N.aiInfo = new Map((Array.isArray(w.an) ? w.an : []).filter(Array.isArray).slice(0, 3).map((q) => [String(q[0]).slice(0, 8),
      { name: U.clean(q[1], 8) || 'AI', color: U.clamp(U.num(q[2], 0) | 0, 0, 3), forge: String(q[3] || '').replace(/[^0-9]/g, '').slice(0, 11) }]));
    const aiHero = (q) => {
      if (!Array.isArray(q)) return null;
      const h = G.Heroes.get(String(q[0]));
      return h && h !== G.Player && N.aiInfo.has(h.key) ? h : null;
    };
    if (Array.isArray(w.ai)) for (const q of w.ai.slice(0, 3)) { const h = aiHero(q); if (h && Array.isArray(q[1])) h.applyNet(q[1].map((v) => cleanVal(v))); }
    if (Array.isArray(w.ap)) {
      for (const q of w.ap.slice(0, 3)) {
        const h = aiHero(q);
        if (!h) continue;
        if (typeof q[1] === 'string') h.syncPicks(q[1].slice(0, 120));
        h.netPr = U.num(q[2], 0, 0, 999) | 0;
      }
    }
    // the host's word on who plays which character; if someone beat me to mine, take what I was given
    if (Array.isArray(w.cl)) {
      const before = N.classOf(N.me);
      N.assigned = new Map(N.roster.map((k, i) => [k, G.Classes.valid(w.cl[i]) ? w.cl[i] : 'shard']));
      const mine = N.assigned.get(N.me);
      if (mine && mine !== N.cls) {
        if (performance.now() - (N.clsAt || 0) > 1500) N.cls = mine;
        else N.assigned.set(N.me, N.cls); // my click is still on its way to the host
      }
      if (N.classOf(N.me) !== before) G.Events.emit('net');
    }
    const df = validDiff(w.df);
    if (df !== N.hostDiff) { N.hostDiff = df; G.Events.emit('net'); }
    const ph = ['lobby', 'play', 'over', 'win'].includes(w.ph) ? w.ph : 'lobby';
    const rid = U.num(w.rid, 0) | 0;
    if (ph !== N.phase || (ph === 'play' && rid !== N.seenRun)) {
      N.phase = ph;
      const newRun = ph === 'play' && rid !== N.seenRun;
      if (newRun) { N.seenRun = rid; N.lastSeq = 0; N.snaps = []; N.offs = []; N.curB = null; }
      G.Game.onNetPhase(ph, newRun);
      G.Events.emit('net');
    }
    if (ph === 'lobby' || N.mode !== 'client') return;
    const ht = U.num(w.ht, 0);
    if (!stalled || !N.offs.length) {
      N.offs.push(ht - now);
      if (N.offs.length > 24) N.offs.shift();
      // how far behind the host to draw: one snapshot's gap plus how unevenly they come in (a relay
      // across the world runs late now and then), so the next one is nearly always in by then. A
      // steady link stays near 0.1 s; it was 0.11 s for everyone, and a jittery one kept stalling
      const prev = N.snaps.length ? N.snaps[N.snaps.length - 1].ht : 0;
      if (prev && ht > prev) N.gap = U.lerp(N.gap, Math.min(250, ht - prev), 0.1);
      let hi = -Infinity, lo = Infinity;
      for (const o of N.offs) { if (o > hi) hi = o; if (o < lo) lo = o; }
      N.off = hi;
      N.lagWant = U.clamp(N.gap + (hi - lo) + 25, 90, 300);
    }
    N.snaps.push({ ht, w, ents: unpackEnemies(w.e), map: null });
    if (N.snaps.length > 24) N.snaps.shift();
    processEvents(w.ev);
    // broken props follow the newest snapshot (after its events, so the debris plays first)
    G.World.syncBroken(w.ob);
  }

  // client: draw the host's world at a slightly delayed, interpolated moment
  N.clientWorld = function (dt, t) {
    const snaps = N.snaps;
    if (!snaps.length) return;
    // (up quickly but smoothly, the world drawn a little slower for a moment; down slowly)
    N.lag += U.clamp(N.lagWant - N.lag, -dt * 30, dt * 200);
    const rt = performance.now() + N.off - N.lag;
    let a = snaps[snaps.length - 1], b = a;
    if (rt <= snaps[0].ht) a = b = snaps[0];
    else for (let i = snaps.length - 1; i > 0; i--) if (snaps[i - 1].ht <= rt) { a = snaps[i - 1]; b = snaps[i]; break; }
    const k = b.ht > a.ht ? U.clamp((rt - a.ht) / (b.ht - a.ht), 0, 1) : 1;
    const fresh = b !== N.curB;
    N.curB = b;
    let ents = b.ents;
    if (a !== b) {
      if (!a.map) a.map = new Map(a.ents.map((e) => [e.id, e]));
      ents = b.ents.map((eb) => {
        const ea = a.map.get(eb.id);
        return ea ? { ...eb, x: U.lerp(ea.x, eb.x, k), z: U.lerp(ea.z, eb.z, k), f: ea.f + U.angleDiff(ea.f, eb.f) * k } : eb;
      });
    }
    G.Enemies.hpScale = U.num(b.w.hs, 1, 0.1, 100);
    G.Enemies.netApply(ents, dt, t, fresh);
    let bs = b.w.b;
    const ba = a.w.b;
    if (Array.isArray(bs) && Array.isArray(ba) && ba[0] === bs[0] && a !== b) {
      bs = bs.slice();
      for (const i of [1, 2, 3]) bs[i] = U.lerp(+ba[i] || 0, +bs[i] || 0, k);
      bs[4] = (+ba[4] || 0) + U.angleDiff(+ba[4] || 0, +bs[4] || 0) * k;
    }
    G.Bosses.netApply(bs, dt);
    if (fresh) G.Pickups.netApply(b.w.o, b.w.c);
    G.Game.applyNetInfo(b.w, fresh);
  };

  // ---------------- what a link still has to hear (peer-to-peer) ----------------
  // A data channel delivers every message, in order, so after the first (the whole presence) each
  // one carries only what changed since the last on that link: the keys whose value changed (the
  // host's world `w` one level further down) and, of the host's event log, only the events that link
  // hasn't had. Measured on a 4-player run (2026-12-07): the world went from 3.4 KB a message (the
  // 44 events of the log were each sent about 30 times) to 1.05 KB, every event once and in order.
  // A link that can't keep up skips a message and catches up with the next, which brings everything
  // since the last one it got. (The platform's presence and the mock still send it whole.)
  const KEY = /^[a-z0-9]{1,4}$/i, EV_KEEP = 2 * EV_MAX_P2P;
  const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
  const jsonC = new WeakMap();
  const jsonOf = (o, k) => {
    let m = jsonC.get(o);
    if (!m) jsonC.set(o, (m = new Map()));
    let j = m.get(k);
    if (j === undefined) m.set(k, (j = JSON.stringify(o[k])));
    return j;
  };
  const lastSeq = (ev) => { let s = -1; if (Array.isArray(ev)) for (const e of ev) if (Array.isArray(e) && +e[0] > s) s = +e[0]; return s; };
  // the message that brings link L (sender id → what it has: { top, w: key → JSON, ev: last event })
  // up to presence p; '' for a guest's own, to the host
  function packFor(L, id, p) {
    let b = L.get(id);
    if (!b) {
      b = { top: new Map(), w: null, ev: -1 };
      L.set(id, b);
      for (const k in p) if (k !== 'w') b.top.set(k, jsonOf(p, k));
      if (isObj(p.w)) { b.w = new Map(); for (const k in p.w) if (k !== 'ev') b.w.set(k, jsonOf(p.w, k)); b.ev = lastSeq(p.w.ev); }
      return id ? { t: 'p', id, p } : { t: 'p', p };
    }
    const m = id ? { t: 'd', id } : { t: 'd' };
    for (const k in p) {
      if (k === 'w') continue;
      const j = jsonOf(p, k);
      if (b.top.get(k) !== j) { (m.s || (m.s = {}))[k] = p[k]; b.top.set(k, j); }
    }
    for (const k of [...b.top.keys()]) if (!(k in p)) { (m.x || (m.x = [])).push(k); b.top.delete(k); }
    const w = isObj(p.w) ? p.w : null;
    if (w) {
      if (!b.w) b.w = new Map();
      for (const k in w) {
        if (k === 'ev') continue;
        const j = jsonOf(w, k);
        if (b.w.get(k) !== j) { (m.w || (m.w = {}))[k] = w[k]; b.w.set(k, j); }
      }
      for (const k of [...b.w.keys()]) if (!(k in w)) { (m.wx || (m.wx = [])).push(k); b.w.delete(k); }
      if (Array.isArray(w.ev)) {
        const fresh = w.ev.filter((e) => Array.isArray(e) && +e[0] > b.ev);
        if (fresh.length) { m.e = fresh; b.ev = lastSeq(fresh); }
      }
    } else if (b.w) { (m.x || (m.x = [])).push('w'); b.w = null; }
    return m;
  }
  const emptyMsg = (m) => m.t === 'd' && !m.s && !m.x && !m.w && !m.wx && !m.e;
  // the receiving side: a sender's presence as last heard (cur) brought up to date by message m. cur
  // itself when nothing changed (so nothing downstream redoes work), null when m can't be used (a
  // change to something never heard whole). The world keeps its identity while it doesn't change.
  function applyMsg(cur, m) {
    if (m.t === 'p') return isObj(m.p) ? m.p : null;
    if (m.t !== 'd' || !cur) return null;
    if (emptyMsg(m)) return cur;
    const p = { ...cur };
    if (Array.isArray(m.x)) for (const k of m.x) if (typeof k === 'string' && KEY.test(k)) delete p[k];
    if (isObj(m.s)) for (const k of Object.keys(m.s)) if (KEY.test(k)) p[k] = m.s[k];
    if (isObj(m.w) || Array.isArray(m.wx) || Array.isArray(m.e)) {
      const old = isObj(p.w) ? p.w : {}, w = { ...old };
      if (Array.isArray(m.wx)) for (const k of m.wx) if (typeof k === 'string' && KEY.test(k)) delete w[k];
      if (isObj(m.w)) for (const k of Object.keys(m.w)) if (KEY.test(k)) w[k] = m.w[k];
      // a message brings only the events this side hasn't had, but the game reads the presence once
      // a frame, maybe after two messages: so the latest ones stay in the log, as in the sender's own
      // (whose log starts over with each run; the game skips those it has already played)
      const keep = Array.isArray(old.ev) && w.rid === old.rid ? old.ev : [];
      w.ev = Array.isArray(m.e) && m.e.length ? keep.concat(m.e).slice(-EV_KEEP) : keep;
      p.w = w;
    }
    return p;
  }
  N._link = { packFor, applyMsg, emptyMsg }; // (tests)

  // ---------------- any other website: peer-to-peer WebRTC through PeerJS ----------------
  // The host's tab IS the room: it registers an id made from the room code on the free PeerJS
  // broker (which also lends a TURN relay for strict networks), guests dial that id, and the host
  // passes every presence on to everyone else. A link's first message is a whole presence, the rest
  // only what changed (packFor above).
  const PEERJS_URL = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js';
  // How two players find a way to each other. STUN tells each one its public address, enough between
  // most home networks. Where a network won't allow a direct link (strict NATs: mobile data, school,
  // office and café Wi-Fi), the game goes through a TURN relay. PeerJS's own relay
  // (eu-0 / us-0.turn.peerjs.com) stopped resolving in 2026-11. This one is the owner's free
  // ExpressTURN account; a browser game has to ship the relay login like this, and its dashboard
  // can swap it for a new one ('Refresh Credentials') if it is ever misused.
  // ?relay forces the relay, to test it.
  const ICE = {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun.cloudflare.com:3478' },
      { urls: ['turn:free.expressturn.com:3478', 'turn:free.expressturn.com:3478?transport=tcp'], username: '000000002111402822', credential: 'p/hgb8R0cBFInWG8fRy2aWuDabk=' },
    ],
  };
  if (/[?&]relay\b/.test(location.search)) ICE.iceTransportPolicy = 'relay';
  function loadPeerJS() {
    const get = () => window.Peer || (window.peerjs && window.peerjs.Peer);
    if (get()) return Promise.resolve(get());
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PEERJS_URL;
      s.async = true;
      s.onload = () => (get() ? res(get()) : rej(new Error('PeerJS missing')));
      s.onerror = () => rej(new Error('PeerJS failed to load'));
      document.head.appendChild(s);
    });
  }
  function p2pRoom(Peer) {
    const STALE = 6000, RETRY = 2000, MAX_LINKS = 8, MAX_GUEST_MSG = 6000;
    const live = new Set();
    function open(name, hub) {
      // (the room's id no longer carries the build: a guest on another build still reaches the host
      // and is told to refresh, rather than searching for a room that isn't there)
      const hubId = 'shardfall-' + String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
      const r = { me: '', mine: {}, remote: new Map(), conns: new Map(), listeners: new Set(), connFns: new Set(), peer: null,
        dirty: true, frozen: null, delivered: null, timer: null, last: 0, closed: false, online: false, redialT: null, pendingLost: null };
      const setOnline = (v) => { if (r.online === v) return; r.online = v; for (const fn of r.connFns) fn(v); };
      // (a player who can't keep up skips frames instead of falling seconds behind)
      const canSend = (c) => c.open && (c.bufferSize || 0) <= 4 && !(c.dataChannel && c.dataChannel.bufferedAmount > 262144);
      const sendTo = (c, m) => {
        if (!canSend(c)) return;
        try { c.send(m); } catch (e) { /* closing */ }
      };
      const fanOut = (m, except) => { for (const [id, c] of r.conns) if (id !== except) sendTo(c, m); };
      // presence p of sender id on link c: whole the first time, then only what changed (packFor); a
      // link that can't take it now gets it all with the next one. Nothing when nothing changed,
      // unless `beat` (once a second, so a quiet player isn't taken for gone)
      const links = new WeakMap();
      const linkOf = (c) => { let L = links.get(c); if (!L) links.set(c, (L = new Map())); return L; };
      const sendP = (c, id, p, beat) => {
        if (!p || !canSend(c)) return;
        const m = packFor(linkOf(c), id, p);
        if (!beat && emptyMsg(m)) return;
        try { c.send(m); } catch (e) { /* closing */ }
      };
      r.flush = (beat) => {
        clearTimeout(r.timer);
        r.timer = null;
        r.last = performance.now();
        if (r.closed) return;
        if (hub) {
          for (const [id, c] of r.conns) {
            sendP(c, r.me, r.mine, beat);
            if (beat) for (const [pid, v] of r.remote) if (pid !== id) sendP(c, pid, v.presence, true);
          }
        } else { const c = r.conns.get(hubId); if (c) sendP(c, '', r.mine, beat); }
      };
      const queue = () => { if (!r.timer && !r.closed) r.timer = setTimeout(() => r.flush(false), Math.max(0, 33 - (performance.now() - r.last))); };
      const remember = (id, p) => { r.remote.set(id, { presence: Object.freeze(p), at: Date.now() }); r.dirty = true; };
      const forget = (id) => { if (r.remote.delete(id)) r.dirty = true; };
      r.snapshot = () => {
        if (!r.dirty && r.frozen) return r.frozen;
        const list = [Object.freeze({ peer: r.me, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: Object.freeze({ ...r.mine }), updatedAt: Date.now() })];
        for (const [peer, v] of r.remote) list.push(Object.freeze({ peer, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: v.presence, updatedAt: v.at }));
        r.dirty = false;
        r.frozen = Object.freeze(list);
        return r.frozen;
      };
      r.prune = (now) => { for (const [k, v] of r.remote) if (now - v.at > STALE) forget(k); };

      // host: one link per guest
      function adopt(c) {
        const drop = () => {
          if (r.conns.get(c.peer) !== c) return;
          r.conns.delete(c.peer);
          forget(c.peer);
          for (const cc of r.conns.values()) linkOf(cc).delete(c.peer);
          fanOut({ t: 'bye', id: c.peer });
        };
        c.on('open', () => {
          if (r.closed || r.conns.size >= MAX_LINKS) { try { c.close(); } catch (e) { /* ignore */ } return; }
          r.conns.set(c.peer, c);
          // a newcomer hears everyone already here (whole: the first on this link)
          sendP(c, r.me, r.mine, true);
          for (const [id, v] of r.remote) if (id !== c.peer) sendP(c, id, v.presence, true);
        });
        c.on('data', (m) => {
          if (!m || r.conns.get(c.peer) !== c) return;
          // (this guest got a change to someone it never heard whole: that one goes whole next time)
          if (m.t === 'rs') { if (typeof m.id === 'string') linkOf(c).delete(m.id); return; }
          if ((m.t !== 'p' && m.t !== 'd') || JSON.stringify(m).length > MAX_GUEST_MSG) return;
          const prev = r.remote.get(c.peer), p = applyMsg(prev && prev.presence, m);
          if (!p) { if (m.t === 'd') sendTo(c, { t: 'rs' }); return; }
          if (prev && p === prev.presence) { prev.at = Date.now(); return; }
          if (Object.keys(p).length > 24) return;
          remember(c.peer, p);
          for (const [id, cc] of r.conns) if (id !== c.peer) sendP(cc, c.peer, p);
        });
        c.on('close', drop);
        c.on('error', drop);
      }
      // guest: the one link to the host, redialled until the host is there
      const redial = () => { if (!r.closed && !r.redialT) r.redialT = setTimeout(dial, RETRY); };
      function dial() {
        r.redialT = null;
        if (r.closed || !r.peer || r.peer.destroyed) return;
        if (r.peer.disconnected) { redial(); return; }
        const c = r.peer.connect(hubId, { reliable: true, serialization: 'json' });
        let opened = false, done = false;
        const lost = () => {
          clearTimeout(watchdog);
          if (done) return;
          done = true;
          if (r.pendingLost === lost) r.pendingLost = null;
          if (r.conns.get(hubId) === c) r.conns.delete(hubId);
          if (opened) for (const id of [...r.remote.keys()]) forget(id);
          try { c.close(); } catch (e) { /* ignore */ }
          redial();
        };
        const watchdog = setTimeout(() => { if (!opened) lost(); }, 9000);
        r.pendingLost = lost;
        c.on('open', () => {
          clearTimeout(watchdog);
          if (r.closed) { lost(); return; }
          opened = true;
          if (r.pendingLost === lost) r.pendingLost = null;
          r.conns.set(hubId, c);
          setOnline(true);
          sendP(c, '', r.mine, true);
        });
        c.on('data', (m) => {
          if (!m) return;
          if (m.t === 'rs') { linkOf(c).delete(''); return; }
          if (typeof m.id !== 'string' || !m.id || m.id.length > 64 || m.id === r.me) return;
          if (m.t === 'p' || m.t === 'd') {
            const prev = r.remote.get(m.id), p = applyMsg(prev && prev.presence, m);
            if (!p) { if (m.t === 'd') sendTo(c, { t: 'rs', id: m.id }); return; }
            if (prev && p === prev.presence) prev.at = Date.now();
            else remember(m.id, p);
          } else if (m.t === 'bye') forget(m.id);
        });
        c.on('close', lost);
        c.on('error', lost);
      }
      function shut() {
        if (r.closed) return;
        r.closed = true;
        clearTimeout(r.timer);
        clearTimeout(r.redialT);
        live.delete(r);
        for (const c of r.conns.values()) { try { c.close(); } catch (e) { /* ignore */ } }
        r.conns.clear();
        try { if (r.peer) r.peer.destroy(); } catch (e) { /* ignore */ }
      }
      r.shut = shut;
      const api = {
        name,
        presence(patch) {
          const merged = { ...r.mine };
          for (const k in patch) { if (patch[k] === null) delete merged[k]; else merged[k] = patch[k]; }
          r.mine = merged;
          r.dirty = true;
          queue();
          return Promise.resolve();
        },
        peers: () => r.snapshot(),
        onPeers(fn) { r.listeners.add(fn); setTimeout(() => fn({ peers: r.snapshot(), joined: [], left: [], updated: [] }), 0); return () => r.listeners.delete(fn); },
        connected: () => r.online,
        onConnection(fn) { r.connFns.add(fn); setTimeout(() => fn(r.online), 0); return () => r.connFns.delete(fn); },
        emit: () => Promise.resolve(),
        on: () => () => {},
        leave() { shut(); return Promise.resolve(); },
      };
      return new Promise((resolve, reject) => {
        let settled = false;
        const fail = (code) => { if (settled) return; settled = true; clearTimeout(giveUp); shut(); reject({ code }); };
        const giveUp = setTimeout(() => fail('network'), 15000);
        let peer;
        try { peer = hub ? new Peer(hubId, { debug: 0, config: ICE }) : new Peer({ debug: 0, config: ICE }); } catch (e) { fail('unsupported'); return; }
        r.peer = peer;
        peer.on('open', (id) => {
          if (r.closed) return;
          r.me = id;
          r.dirty = true;
          setOnline(true);
          if (!settled) { settled = true; clearTimeout(giveUp); live.add(r); resolve(api); }
          if (!hub && !r.conns.has(hubId) && !r.pendingLost && !r.redialT) dial();
        });
        if (hub) peer.on('connection', adopt);
        // the broker dropped (players' links stay up): quietly reconnect for anyone still to join
        peer.on('disconnected', () => {
          if (r.closed || !settled) return;
          if (!hub && !r.conns.has(hubId)) setOnline(false);
          setTimeout(() => { if (!r.closed && !peer.destroyed && peer.disconnected) { try { peer.reconnect(); } catch (e) { /* retry next drop */ } } }, 1500);
        });
        peer.on('error', (err) => {
          const t = err && err.type;
          if (t === 'unavailable-id') { fail('taken'); return; }
          if (t === 'peer-unavailable') { if (r.pendingLost) r.pendingLost(); return; }
          if (t === 'browser-incompatible') { fail('unsupported'); return; }
          if (!settled) fail('network');
        });
      });
    }
    setInterval(() => {
      const now = Date.now();
      for (const r of live) {
        r.prune(now);
        const snap = r.snapshot();
        if (snap !== r.delivered) { r.delivered = snap; for (const fn of r.listeners) fn({ peers: snap, joined: [], left: [], updated: [] }); }
      }
    }, 33);
    // a heartbeat, so a player whose tab is in the background (or who isn't moving) doesn't look gone
    setInterval(() => { for (const r of live) r.flush(true); }, 1000);
    addEventListener('pagehide', () => { for (const r of [...live]) r.shut(); });
    return { join: (name, o) => open(name, !!(o && o.hub)) };
  }

  // ---------------- localhost mock of the room capability ----------------
  function mockRoom() {
    const me = 'm' + Math.random().toString(36).slice(2, 12);
    const bc = new BroadcastChannel('sf-mock-room-v2');
    const rooms = new Map();
    const LAT = 70;
    bc.onmessage = (ev) => setTimeout(() => {
      const m = ev.data, r = rooms.get(m.room);
      if (!r || m.peer === me) return;
      if (m.t === 'p') { r.remote.set(m.peer, { presence: Object.freeze(m.presence), at: Date.now() }); r.dirty = true; }
      else if (m.t === 'bye') { r.remote.delete(m.peer); r.dirty = true; }
      else if (m.t === 'hello') r.send();
    }, LAT);
    function named(name) {
      const r = { mine: {}, remote: new Map(), listeners: new Set(), dirty: true, frozen: null, delivered: null, timer: null, last: 0 };
      r.send = () => { bc.postMessage({ t: 'p', room: name, peer: me, presence: r.mine }); r.last = performance.now(); };
      r.snapshot = () => {
        if (!r.dirty && r.frozen) return r.frozen;
        const list = [Object.freeze({ peer: me, by: null, isMe: true, sameTab: true, kind: 'viewer', guest: false, presence: Object.freeze({ ...r.mine }), updatedAt: Date.now() })];
        for (const [peer, v] of r.remote) list.push(Object.freeze({ peer, by: null, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: v.presence, updatedAt: v.at }));
        r.dirty = false;
        r.frozen = Object.freeze(list);
        return r.frozen;
      };
      r.api = {
        name,
        presence(patch) {
          const merged = { ...r.mine };
          for (const k in patch) { if (patch[k] === null) delete merged[k]; else merged[k] = patch[k]; }
          const n = bytes(merged);
          if (n > 4096) return Promise.reject({ code: 'invalid_argument', message: 'presence ' + n + ' bytes > 4 KiB' });
          r.mine = merged;
          r.dirty = true;
          if (!r.timer) r.timer = setTimeout(() => { r.timer = null; r.send(); }, Math.max(0, 33 - (performance.now() - r.last)));
          return Promise.resolve();
        },
        peers: () => r.snapshot(),
        onPeers(fn) { r.listeners.add(fn); setTimeout(() => fn({ peers: r.snapshot(), joined: [], left: [], updated: [] }), 0); return () => r.listeners.delete(fn); },
        connected: () => true,
        onConnection(fn) { setTimeout(() => fn(true), 0); return () => {}; },
        emit: () => Promise.resolve(),
        on: () => () => {},
        leave() { bc.postMessage({ t: 'bye', room: name, peer: me }); rooms.delete(name); return Promise.resolve(); },
      };
      return r;
    }
    setInterval(() => {
      const now = Date.now();
      for (const r of rooms.values()) {
        for (const [k, v] of r.remote) if (now - v.at > 4000) { r.remote.delete(k); r.dirty = true; }
        const snap = r.snapshot();
        if (snap !== r.delivered) { r.delivered = snap; for (const fn of r.listeners) fn({ peers: snap, joined: [], left: [], updated: [] }); }
      }
    }, 33);
    setInterval(() => { for (const r of rooms.values()) r.send(); }, 1000);
    addEventListener('pagehide', () => { for (const r of rooms.values()) r.api.leave(); });
    return {
      join(name) {
        let r = rooms.get(name);
        if (!r) { r = named(name); rooms.set(name, r); bc.postMessage({ t: 'hello', room: name, peer: me }); r.send(); }
        return Promise.resolve(r.api);
      },
      peers: () => [], onPeers: () => () => {}, presence: () => Promise.resolve(), connected: () => true, onConnection: () => () => {},
    };
  }
})();
