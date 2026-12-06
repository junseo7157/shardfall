// ============================================================
// SHARDFALL - ai: computer teammates for co-op (and a bot for testing)
// A bot hero runs on the host exactly like a player's own (hero.js: drive 'input', bot true), and
// this file works its controls the way a person at a keyboard and mouse would:
//   eyes   monsters, their shots and warnings, the boss's patterns, loot and the team. A new danger
//          is noticed a moment late (react), and now and then not at all (see)
//   feet   the eight directions keys give. Every think it scores each way it could step: danger and
//          shots along the way, monsters too close, the distance it likes to fight at, its team,
//          walls, the edge of the island, loot; a key stays down for a moment before it changes
//   hand   a cursor dragged toward what it wants (no faster than `turn`), with a small wobble; the
//          attack button held while something is in reach; place skills land where the cursor is
//   head   skills used when they pay (a crowd, a boss, a hurt friend, a hit about to land), a dash
//          to get out of the way, the ultimate kept for a good moment, cards picked by taste
// AI.PROFILES set how quick, steady and clever it is; the room's difficulty picks one.
// ============================================================
(() => {
  const G = window.G, U = G.U, CL = G.Classes, HS = G.Heroes, C = G.Combat;
  const AI = (G.AI = {});
  const TAU = Math.PI * 2, SQ = Math.SQRT1_2;
  // the eight ways keys walk, then standing still
  const DIRS = [[1, 0], [SQ, SQ], [0, 1], [-SQ, SQ], [-1, 0], [-SQ, -SQ], [0, -1], [SQ, -SQ], [0, 0]];
  const STAY = 8;
  const DASH = 7.8; // how far a dash carries (46 m/s for 0.17 s, hero.js)
  const LOOK = 0.3; // how far ahead (s) a step is judged by where it leads

  // ---------------- how good it is ----------------
  // react   seconds before a new danger (a warning, a shot) is noticed
  // see     the chance a danger is noticed at all
  // aim     the cursor's wobble (radians), turn: how fast it can be dragged round (rad/s), tol: how
  //         close to the mark it must be before an aimed skill goes
  // lead    how well shots are led ahead of a moving monster
  // think   seconds between decisions (how long a key stays down at least)
  // skill   how sharply skills are used (how big a crowd it waits for, how often it fumbles)
  // ult     how well the ultimate is kept for a good moment
  // dash    the chance it dashes out of a hit it can't walk out of
  // lapse   how often (per second) its attention wanders for a moment
  // pick    card sense
  // keep    how carefully it keeps its distance from monsters
  AI.PROFILES = {
    // (seeShot: shots are always in plain sight, so far fewer slip past than warnings do)
    easy: { name: '초보', react: [0.42, 0.65], see: 0.58, seeShot: 0.82, aim: 0.2, turn: 7, tol: 0.26, lead: 0.15, think: [0.2, 0.32], skill: 0.35, ult: 0.35, dash: 0.3, lapse: 0.1, pick: 0.35, keep: 0.55 },
    normal: { name: '숙련', react: [0.28, 0.42], see: 0.82, seeShot: 0.94, aim: 0.11, turn: 11, tol: 0.16, lead: 0.55, think: [0.13, 0.22], skill: 0.65, ult: 0.7, dash: 0.62, lapse: 0.05, pick: 0.65, keep: 0.78 },
    hard: { name: '고수', react: [0.2, 0.3], see: 0.92, seeShot: 0.98, aim: 0.06, turn: 16, tol: 0.1, lead: 0.8, think: [0.09, 0.15], skill: 0.85, ult: 0.88, dash: 0.84, lapse: 0.025, pick: 0.85, keep: 0.9 },
    hell: { name: '달인', react: [0.15, 0.22], see: 0.97, seeShot: 0.995, aim: 0.035, turn: 22, tol: 0.07, lead: 0.95, think: [0.07, 0.11], skill: 0.95, ult: 0.95, dash: 0.93, lapse: 0.012, pick: 0.95, keep: 0.97 },
  };
  AI.profile = (diff) => AI.PROFILES[diff] || AI.PROFILES.normal;
  // its basic attack's pace against a person's with the same character (hero.js rateK): it never
  // tires, never looks away and never lets go of the button, so its hand is a little slower
  // (2026-12-06: players found AI teammates out-damaging them by far)
  AI.FIRE_K = 0.85;
  // names for the lobby (shown as "AI 하늘")
  AI.NAMES = ['하늘', '바람', '노을', '이슬', '별빛', '가람', '나래', '서리', '보라', '한별', '누리', '미르', '단비', '여울'];

  // Where each ultimate goes, for the bot and for a phone's dragged ultimate button (touch.js):
  // r/min: how far the aimed spot may be (ultSpot), ring: how wide it hits there; dir: it goes
  // toward the aim (len: how far); self: around its caster (that radius)
  CL.ULT_AIM = {
    shard: { r: 18, min: 3, ring: 6.5 }, ranger: { r: 22, min: 6, ring: 5 }, pyro: { r: 18, min: 5, ring: 5 }, engineer: { r: 20, min: 4, ring: 6 },
    assassin: { r: 14, min: 4, ring: 5.5 }, necro: { r: 16, min: 4, ring: 7 }, gravity: { r: 18, min: 5, ring: 9 }, blademaster: { r: 8, min: 2.5, ring: 4.5 },
    alchemist: { r: 14, min: 3, ring: 6 }, astral: { r: 18, min: 5, ring: 5 },
    berserker: { dir: true, len: 8.5, arc: 1.4 }, gunslinger: { dir: true, len: 14, arc: 0.6 },
    guardian: { self: 7.5 }, cleric: { self: 10 }, chrono: { self: 12 }, druid: { self: 9 }, bard: { self: 9 },
    volt: { self: 12 }, bloodmage: { self: 10 }, talisman: { self: 13 },
  };

  // ---------------- what is dangerous, and when ----------------
  // Every warning a monster or boss shows goes through G.Net.tele on the machine that runs them;
  // the bot keeps its shape and the moment it goes off. (Installed on first use: net.js loads first.)
  const TELES = [];
  let hzN = 0;
  const ids = new WeakMap();
  const idOf = (o) => { let v = ids.get(o); if (!v) { v = ++hzN; ids.set(o, v); } return v; };
  function install() {
    if (AI.installed) return;
    AI.installed = true;
    const tele = G.Net.tele;
    G.Net.tele = function (o) {
      const hnd = tele.call(this, o), now = G.Game.time;
      const rec = { s: o.shape || 'circle', x: +o.x || 0, z: +o.z || 0, r: o.r || 0, a: o.angle || 0, l: o.length || 0, w: o.width || 0, q: o.arc || 0,
        t0: now, t1: o.hold ? Infinity : now + (o.dur || 1), dead: false, id: ++hzN, run: 0 };
      // a lane from a boss's own feet is its charge: its body, wider than the lane drawn, runs it
      // down (and a little past its end) for about a second after the warning
      if (rec.s === 'rect') for (const t of G.Bosses.targets) {
        if (!t.alive || U.dist2(t.x, t.z, rec.x, rec.z) > 2.25) continue;
        rec.w = Math.max(rec.w, 2 * ((t.r || 1.5) + 0.65)); rec.l += 3; rec.run = 1.1;
        break;
      }
      TELES.push(rec);
      if (TELES.length > 240) TELES.splice(0, TELES.length - 240);
      return {
        kill() { rec.dead = true; hnd.kill(); },
        set(x, z) { rec.x = x; rec.z = z; hnd.set(x, z); },
        get progress() { return hnd.progress; },
      };
    };
  }
  AI.clearMemory = () => { TELES.length = 0; };

  // the dangers on the field this moment. Each: k (shape), its geometry, from/to (when it hurts),
  // born (when it showed: a bot reacts after that), id, w8 (how bad)
  function hazards(now) {
    const out = [];
    for (let i = TELES.length - 1; i >= 0; i--) {
      const r = TELES[i];
      // a circle goes off at its end; a lane is run down just after (a charge, a bash, a sniper's bolt);
      // a fan (a breath) burns the whole time it shows
      const after = r.s === 'circle' ? 0.12 : r.s === 'rect' ? r.run || 0.6 : 0.1;
      if (r.dead || now > r.t1 + after) { if (r.dead || now > r.t1 + 4) TELES.splice(i, 1); continue; }
      const big = r.s === 'circle' ? r.r >= 4 : r.s === 'rect' ? r.l >= 12 : r.l >= 8;
      out.push({ k: r.s, x: r.x, z: r.z, r: r.r, a: r.a, l: r.l, w: r.w, q: r.q, from: r.s === 'fan' ? r.t0 + 0.2 : r.t1 - 0.1, to: r.t1 + after, born: r.t0, id: r.id, w8: r.s === 'fan' ? 26 : 30, big });
    }
    // thrown rocks: where each lands
    for (const b of G.Proj.boulders) {
      const left = b.dur - b.t;
      out.push({ k: 'circle', x: b.tx, z: b.tz, r: b.r, from: now + left - 0.12, to: now + left + 0.12, born: now - b.t, id: idOf(b), w8: 30, big: true });
    }
    // the bosses' patterns (all of them big and bright: harder to miss than a monster's warning)
    const pat0 = out.length;
    for (const inst of G.Patterns.list) {
      const p = inst.p, born = now - inst.t, id = idOf(inst);
      if (inst.kind === 'zone') out.push({ k: 'circle', x: p.x, z: p.z, r: p.r + 0.3, from: now + p.dl - inst.t - 0.1, to: now + p.dl - inst.t + 0.12, born, id, w8: 32 });
      else if (inst.kind === 'cross') {
        for (let k = 0; k < p.n; k++) out.push({ k: 'rect', x: p.x, z: p.z, a: p.a + (k / p.n) * TAU, l: p.len, w: p.w * 2 + 0.4, from: now + p.dl - inst.t - 0.1, to: now + p.dl - inst.t + 0.12, born, id: id * 8 + k, w8: 30 });
        out.push({ k: 'circle', x: p.x, z: p.z, r: 0.8, from: now + p.dl - inst.t - 0.1, to: now + p.dl - inst.t + 0.12, born, id, w8: 30 });
      } else if (inst.kind === 'erupt' && inst.spots) {
        inst.spots.forEach((s, k) => { if (!s.done) out.push({ k: 'circle', x: s.x, z: s.z, r: p.r + 0.2, from: now + s.dl - inst.t - 0.1, to: now + s.dl - inst.t + 0.12, born, id: id * 64 + k, w8: 28 }); });
      } else if (inst.kind === 'firezone') out.push({ k: 'circle', x: p.x, z: p.z, r: p.r + 0.3, from: now - 1, to: now + p.du - inst.t, born, id, w8: 14 });
      else if (inst.kind === 'firepath' && inst.segs) {
        inst.segs.forEach((s, k) => {
          const on = now + s.on - inst.t, off = on + p.du;
          if (off < now) return;
          const ca = Math.cos(s.a), sa = Math.sin(s.a);
          out.push({ k: 'rect', x: s.x - ca * s.len / 2, z: s.z - sa * s.len / 2, a: s.a, l: s.len, w: p.w * 2 + 0.3, from: on, to: off, born, id: id * 64 + k, w8: 14 });
        });
      } else if (inst.kind === 'lasers') {
        // (an awakened boss turns its beams back halfway: flip, when)
        const warm = Math.max(0, p.wm - inst.t), half = (p.wm + p.du) / 2, turned = p.rv && inst.t > half;
        out.push({ k: 'laser', x: p.x, z: p.z, a: inst.a, spin: (turned ? -p.dir : p.dir) * p.rs, flip: p.rv && !turned ? now + half - inst.t : Infinity, n: p.n, l: p.len, w: p.w + 0.2, now, from: now + warm, to: now + p.du - inst.t, born, id, w8: 34 });
      } else if (inst.kind === 'colrings' && inst.rings) {
        inst.rings.forEach((rg, k) => {
          if (rg.done) return;
          const r0 = rg.on ? rg.r : 1.6, from = now + Math.max(0, rg.dl - inst.t), nx = inst.rings[k + 1];
          // (mx: where it fades; next: the openings of the wall after it)
          out.push({ k: 'ring', x: p.x, z: p.z, r: r0, v: p.v, gaps: rg.g, gw: rg.gw, now: rg.on ? now : from, from, to: from + (p.mx - r0) / p.v, mx: p.mx,
            next: nx && !nx.done ? nx.g : null, born, id: id * 8 + k, w8: 30 });
        });
      }
    }
    for (let i = pat0; i < out.length; i++) out[i].big = true;
    // the bosses themselves: touching them hurts (a soft cost: fighters that hit have to come close)
    for (const t of G.Bosses.targets) if (t.alive) out.push({ k: 'circle', x: t.x, z: t.z, r: (t.r || 1.5) + 0.5, from: -1, to: Infinity, born: -99, id: idOf(t), w8: 12, body: true });
    return out;
  }
  // is a hero at (x, z) (pad: its size and some margin) caught by hazard z at time T?
  function inside(hz, x, z, T, pad) {
    if (T < hz.from || T > hz.to) return false;
    const px = x - hz.x, pz = z - hz.z;
    switch (hz.k) {
      case 'circle': { const rr = hz.r + pad; return px * px + pz * pz < rr * rr; }
      case 'rect': {
        const ca = Math.cos(hz.a), sa = Math.sin(hz.a), al = px * ca + pz * sa;
        return al > -pad && al < hz.l + pad && Math.abs(px * sa - pz * ca) < hz.w / 2 + pad;
      }
      case 'fan': {
        const d = Math.hypot(px, pz);
        if (d > hz.l + hz.w / 2 + pad) return false;
        return Math.abs(U.angleDiff(hz.a, Math.atan2(pz, px))) < hz.q + Math.atan2(hz.w / 2 + pad, Math.max(1, d));
      }
      case 'laser': {
        const T0 = Math.max(hz.now, hz.from), t1 = Math.max(0, Math.min(T, hz.flip) - T0), t2 = Math.max(0, T - Math.max(T0, hz.flip));
        const a0 = hz.a + hz.spin * (t1 - t2);
        for (let k = 0; k < hz.n; k++) {
          const a = a0 + (k / hz.n) * TAU, ca = Math.cos(a), sa = Math.sin(a), al = px * ca + pz * sa;
          if (al > 0 && al < hz.l && Math.abs(px * sa - pz * ca) < hz.w / 2 + pad) return true;
        }
        return false;
      }
      case 'ring': {
        const R = hz.r + hz.v * Math.max(0, T - hz.now), d = Math.hypot(px, pz);
        if (Math.abs(d - R) > 0.6 + pad) return false;
        const a = Math.atan2(pz, px);
        for (const g of hz.gaps) if (Math.abs(U.angleDiff(a, g)) < hz.gw - 0.06) return false;
        return true;
      }
    }
    return false;
  }

  // ---------------- what everyone sees this frame (shared by every bot) ----------------
  let W = null;
  function world() {
    const now = G.Game.time;
    if (W && W.now === now) return W;
    const ens = [];
    for (const e of G.Enemies.list) if (e.alive && e.spawnT <= 0) ens.push(e);
    const bosses = G.Bosses.targets.filter((t) => t.alive);
    W = { now, ens, bosses, all: bosses.length ? ens.concat(bosses) : ens, shots: G.Proj.enemy, hz: hazards(now), heroes: HS.list.filter((q) => q.alive), R: G.World.ARENA_R };
    W.laser = W.hz.find((q) => q.k === 'laser') || null;
    return W;
  }

  // ---------------- little helpers ----------------
  const hpOf = (h) => h.hp / Math.max(1, h.stats.maxHp);
  const ehp = (t) => (t.boss ? t.boss.hp / Math.max(1, t.boss.maxHp) : t.hp / Math.max(1, t.maxHp));
  const isMelee = (h) => !!CL.basicOf(h).melee;
  const RANGED_T = { caster: 1, sniper: 1, healer: 1 };
  function gauss() { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v); }
  // a fixed coin for each (bot, thing) pair: whether this bot ever notices that danger, and how late
  const coin = (a, b) => { let x = (a ^ Math.imul(b, 0x9e3779b1)) >>> 0; x ^= x >>> 16; x = Math.imul(x, 0x85ebca6b) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35) >>> 0; x ^= x >>> 16; return (x >>> 0) / 4294967296; };
  function meleeReach(h) { const m = CL.basicOf(h).melee, s = h.stats; return m ? m.r * (0.85 + 0.15 * s.projSize) * (1 + (s.reach || 0)) : 0; }
  const shotReach = (h) => h.stats.projSpeed * h.stats.projLife;
  // how far away each character likes to fight (the rest: from its reach)
  const PREF = { pyro: 5.5, ranger: 14, gunslinger: 8, bard: 7.5, cleric: 8, chrono: 6.5, gravity: 7, astral: 8.5, alchemist: 8.5, talisman: 8.5, bloodmage: 8.5, necro: 9, engineer: 9, shard: 9.5, druid: 8 };
  // while its own ultimate lasts, an ultimate that strikes in a band round its caster would want them
  // in that band (none now: the astrologer's eclipse, which swung round it, is gone). Never in a boss
  // fight: nobody walks a caster up to a colossus's knees
  const ULT_PREF = {};
  // (from the target's edge). In a thick spray of shots everyone steps back a little: right next to
  // where they come from there is no time to see them coming. A fighter that hits backs off as far
  // as its reactions need (a quick one stays closer)
  function prefRange(h, b, melee, hp, W) {
    // (a boss is fought from the end of its reach, the better the player the more exactly: a slam
    // then takes two steps to get out of, not four)
    if (melee) return Math.max(0.8, meleeReach(h) * (b.target && b.target.isBoss ? 0.6 + 0.3 * b.p.skill : 0.55)) + (b.dense >= 5 ? U.clamp(b.react * 14 - 1.5, 1, 4.5) : 0);
    const base = (h.ultT > 0 && !W.bosses.length && ULT_PREF[h.cls.id]) || PREF[h.cls.id] || U.clamp(shotReach(h) * 0.45, 6, 11);
    return base * (1.25 - 0.5 * b.bold) * (hp < 0.35 ? 1.35 : 1) + (b.dense >= 8 ? 2 : 0);
  }
  function count(W, x, z, r) {
    let n = 0;
    for (const e of W.all) if (U.dist2(e.x, e.z, x, z) < (r + (e.r || 0.5)) * (r + (e.r || 0.5))) n += e.isBoss ? 3 : e.elite ? 2 : 1;
    return n;
  }
  const bossNear = (W, x, z, r) => W.bosses.some((t) => U.dist2(t.x, t.z, x, z) < (r + t.r) * (r + t.r));
  // a landing spot (a leap, a drop) kept out of a boss's body, whose touch hurts: moved to its near edge
  function clearOf(W, h, x, z, pad = 1.3) {
    for (const t of W.bosses) {
      const R = (t.r || 1.5) + pad;
      if (U.dist2(x, z, t.x, t.z) >= R * R) continue;
      const a = Math.atan2(h.z - t.z, h.x - t.x);
      x = t.x + Math.cos(a) * (R + 0.1); z = t.z + Math.sin(a) * (R + 0.1);
    }
    return { x, z };
  }
  // how far a dash along (ca, sa) gets before a wall or a rock stops it (in the half-metre steps the
  // skills themselves take)
  function wallStop(x0, z0, ca, sa, len) {
    let d = 0;
    for (let s = 0.5; s <= len + 1e-6; s += 0.5) { if (!G.World.isFree(x0 + ca * s, z0 + sa * s, 0.55)) break; d = s; }
    return d;
  }
  // where a dash skill along `ang` ends (`want` m, as the cursor says, unless it always goes the full
  // `L`; a wall stops it sooner), kept out of a boss's body: stopped short of it, or carried right
  // through while still in reach
  function stepAlong(W, h, ang, want, L, fixed) {
    const ca = Math.cos(ang), sa = Math.sin(ang), free = wallStop(h.x, h.z, ca, sa, L);
    let d = Math.min(free, fixed ? L : U.clamp(want, 3, L));
    for (const t of W.bosses) {
      const R = (t.r || 1.5) + 1.1, px = t.x - h.x, pz = t.z - h.z, al = px * ca + pz * sa, pe = Math.abs(px * sa - pz * ca);
      if (pe >= R) continue;
      const half = Math.sqrt(R * R - pe * pe), in0 = al - half, in1 = al + half;
      if (d <= in0 || d >= in1) continue;
      if (fixed) return null;
      if (in0 >= 3) d = in0;
      else if (in1 + 0.2 <= free) d = in1 + 0.2;
      else return null;
    }
    return { x: h.x + ca * d, z: h.z + sa * d, ang };
  }
  // the thickest crowd: the spot within `rng` of (x, z) with the most enemies within r of it
  function bestSpot(W, x, z, rng, r, minD = 0) {
    let best = null, bn = 0;
    const R2 = (rng + r) * (rng + r);
    for (const c of W.all) {
      if (U.dist2(c.x, c.z, x, z) > R2) continue;
      let n = 0, sx = 0, sz = 0;
      for (const e of W.all) {
        if (U.dist2(e.x, e.z, c.x, c.z) > r * r) continue;
        const w = e.isBoss ? 3 : e.elite ? 2 : 1;
        n += w; sx += e.x * w; sz += e.z * w;
      }
      if (n > bn) { bn = n; best = { x: sx / n, z: sz / n, n }; }
    }
    if (!best) return null;
    const d = U.dist(x, z, best.x, best.z);
    if (d > rng) { best.x = x + ((best.x - x) * rng) / d; best.z = z + ((best.z - z) * rng) / d; }
    else if (d < minD) { const a = d > 0.01 ? Math.atan2(best.z - z, best.x - x) : 0; best.x = x + Math.cos(a) * minD; best.z = z + Math.sin(a) * minD; }
    return best;
  }
  // the way to send a line (len long, w wide) that crosses the most enemies
  function bestLine(W, h, len, w) {
    let ba = null, bn = 0;
    for (const e of W.all) {
      const d = U.dist(h.x, h.z, e.x, e.z);
      if (d > len + 1) continue;
      const a = Math.atan2(e.z - h.z, e.x - h.x), ca = Math.cos(a), sa = Math.sin(a);
      let n = 0;
      for (const q of W.all) {
        const px = q.x - h.x, pz = q.z - h.z, al = px * ca + pz * sa, r = q.r || 0.5;
        if (al > -r && al < len + r && Math.abs(px * sa - pz * ca) < w / 2 + r) n += q.isBoss ? 3 : q.elite ? 2 : 1;
      }
      if (n > bn) { bn = n; ba = a; }
    }
    return ba == null ? null : { a: ba, n: bn };
  }
  // the way to point a cone (len, ±arc) that catches the most
  function bestCone(W, h, len, arc) {
    let ba = null, bn = 0;
    for (const e of W.all) {
      if (U.dist2(h.x, h.z, e.x, e.z) > (len + 1) * (len + 1)) continue;
      const a = Math.atan2(e.z - h.z, e.x - h.x);
      let n = 0;
      for (const q of W.all) {
        if (U.dist2(h.x, h.z, q.x, q.z) > (len + (q.r || 0.5)) * (len + (q.r || 0.5))) continue;
        if (Math.abs(U.angleDiff(a, Math.atan2(q.z - h.z, q.x - h.x))) < arc) n += q.isBoss ? 3 : q.elite ? 2 : 1;
      }
      if (n > bn) { bn = n; ba = a; }
    }
    return ba == null ? null : { a: ba, n: bn };
  }
  function strongest(W, x, z, r, noBoss) {
    let best = null, bv = -1;
    for (const e of W.all) {
      if (noBoss && e.isBoss) continue;
      if (U.dist2(e.x, e.z, x, z) > r * r) continue;
      const v = (e.isBoss ? 1e7 : 0) + (e.elite ? 1e5 : 0) + (e.type === 'healer' || e.type === 'sniper' ? 5e4 : 0) + (e.hp || 0);
      if (v > bv) { bv = v; best = e; }
    }
    return best;
  }
  function allyCenter(h, W) {
    let n = 0, x = 0, z = 0;
    for (const o of W.heroes) if (o !== h) { n++; x += o.x; z += o.z; }
    return n ? { x: x / n, z: z / n, n } : null;
  }

  // ---------------- a bot's mind ----------------
  function brain(h) {
    const p = AI.profile(G.Game.diff);
    return {
      p, seed: (Math.random() * 1e9) | 0,
      // its temper: how close it likes to fight, how much it moves about, how much it sticks to the team
      bold: U.rand(0.3, 0.75), wander: U.rand(0.5, 1), loyal: U.rand(0.55, 1), greed: U.rand(0.3, 0.9),
      react: U.rand(p.react[0], p.react[1]),
      thinkT: 0, dir: STAY, strafe: Math.random() < 0.5 ? 1 : -1, strafeT: U.rand(1, 3), lapseT: 0,
      target: null, goal: null, escape: null, dense: 0,
      cur: { a: h.facing, d: 6 }, aimX: h.x, aimZ: h.z - 6, wob: 0,
      fire: false, hold: [false, false, false, false], sk: [null, null, null, null], aiming: 0,
      ultPlan: null, ultWait: 0, dashReq: null, seen: new WeakMap(), stuckT: 0, lx: h.x, lz: h.z, pickT: -1,
      st: { t: 0, moveT: 0, turns: 0, dashes: 0, dodges: 0, casts: [0, 0, 0, 0], ults: 0, ultIdle: 0, lapses: 0 },
    };
  }
  AI.brainOf = (h) => h.ai || (h.ai = brain(h));
  // a danger it has noticed by now (if ever): a big one (a boss's) is missed half as often
  function noticed(b, hz, now) {
    if (hz.born < -50) return true;
    if (coin(b.seed, hz.id) > (hz.big ? 1 - (1 - b.p.see) * 0.5 : b.p.see)) return false;
    return now - hz.born >= b.react * (0.7 + 0.6 * coin(b.seed + 7, hz.id));
  }
  function noticedShot(b, s, now) {
    let t = b.seen.get(s);
    if (t == null) { t = now; b.seen.set(s, t); }
    const id = idOf(s);
    if (coin(b.seed, id) > b.p.seeShot) return false;
    return now - t >= b.react * (0.7 + 0.6 * coin(b.seed + 7, id));
  }

  // ---------------- choosing what to shoot ----------------
  function pickTarget(h, b, W, melee) {
    const reach = melee ? meleeReach(h) : shotReach(h), cur = b.target && b.target.alive ? b.target : null;
    const help = b.help;
    let best = null, bv = -Infinity;
    for (const e of W.all) {
      const d = U.dist(h.x, h.z, e.x, e.z);
      if (d > reach + (melee ? 10 : 6)) continue;
      let v = -d * (melee ? 1.4 : 0.5);
      if (e.isBoss) v += 5 + 3 * b.p.skill;
      if (e.elite) v += 3;
      if (e.type === 'healer') v += 5 * b.p.skill;
      if (e.type === 'sniper' || e.type === 'caster') v += 2 * b.p.skill;
      if (e.type === 'bomber' && d < 7) v += 5 * b.p.skill;
      if (e.target === h) v += 2;
      if (help && U.dist2(e.x, e.z, help.x, help.z) < 16) v += 4;
      v += (1 - ehp(e)) * 2.5;
      if (e === cur) v += 3.5;
      if (v > bv) { bv = v; best = e; }
    }
    return best;
  }

  // ---------------- where it wants to be ----------------
  function chooseGoal(h, b, W, hp) {
    const ws = G.Game.waveState ? G.Game.waveState() : 'spawn';
    b.help = null;
    // between stages: hurt ones heal at the altar in the middle
    if (ws === 'inter' || ws === 'intro') {
      if (hp < 0.97 && ws === 'inter') return { x: 0, z: 0, w: 3 };
      const c = allyCenter(h, W);
      return c ? { x: c.x, z: c.z, w: 0.6 } : { x: 0, z: 0, w: 0.4 };
    }
    const near6 = count(W, h.x, h.z, 6);
    // a friend going down under a crowd: go help
    for (const o of W.heroes) {
      if (o === h || hpOf(o) > 0.4 || hp < 0.45) continue;
      if (count(W, o.x, o.z, 3.5) >= 2) { b.help = o; return { x: o.x, z: o.z, w: 1.6 * b.loyal }; }
    }
    // health when hurt
    if (hp < 0.6) {
      let best = null, bd = 196;
      for (const o of G.Pickups.orbs) if (o.kind === 'heal') { const d = U.dist2(o.x, o.z, h.x, h.z); if (d < bd) { bd = d; best = o; } }
      if (best) return { x: best.x, z: best.z, w: 2.2 * (1 - hp) };
    }
    // a chest, when it is quiet enough to grab it
    if (near6 < 2) for (const c of G.Pickups.chests) if (!c.open && U.dist2(c.x, c.z, h.x, h.z) < 400) return { x: c.x, z: c.z, w: 1.5 };
    // gems (solo only: in co-op the team gets the xp on the kill)
    if (G.Game.mode === 'solo' && near6 === 0 && b.greed > 0.25) {
      let best = null, bd = 100;
      for (const g of G.Pickups.gems) { if (g.mag) continue; const d = U.dist2(g.x, g.z, h.x, h.z); if (d < bd) { bd = d; best = g; } }
      if (best) return { x: best.x, z: best.z, w: 0.9 * b.greed };
    }
    return null;
  }

  // ---------------- feet ----------------
  const TAUS = [0.12, 0.25, 0.4, 0.6, 0.85];
  function hazardCost(h, b, W, vx, vz) {
    let c = 0;
    for (const hz of W.hz) {
      const ahead = hz.from - W.now;
      if (ahead > 1.6 || !noticed(b, hz, W.now)) continue;
      const w8 = hz.w8;
      if (ahead > 0.6) {
        // a while off: where this step leads by then
        const tt = Math.min(ahead, 0.9);
        if (inside(hz, h.x + vx * tt, h.z + vz * tt, hz.from + 0.01, 0.6)) c += w8 * 0.55;
        continue;
      }
      // the first moment it would be caught, and a little for every moment it would still be in it
      // (so that, deep in something lasting, the way out is the cheapest)
      let hit = false;
      for (const tau of TAUS) {
        const T = W.now + tau;
        if (T < hz.from - 0.05 || T > hz.to) continue;
        if (inside(hz, drift(h.x, h.vx, vx, tau), drift(h.z, h.vz, vz, tau), Math.max(T, hz.from), 0.6)) { c += hit ? w8 * 0.25 : w8 * (1.35 - tau); hit = true; }
      }
    }
    return c;
  }
  // where a hero moving at v0 is after tau s of steering for vin (hero.js eases the speed in at 13/s:
  // a turn takes a moment, and the old way still carries it a little)
  const drift = (x0, v0, vin, tau) => x0 + vin * tau + ((v0 - vin) * (1 - Math.exp(-13 * tau))) / 13;
  // shots that would hit a hero walking (vx, vz) from here, in the next 0.9 s (a quarter of the way
  // it was already going still in it: the turn takes a moment)
  function shotCost(h, b, W, vx, vz) {
    let c = 0;
    vx += (h.vx - vx) * 0.25; vz += (h.vz - vz) * 0.25;
    for (const s of W.shots) {
      const dx = s.x - h.x, dz = s.z - h.z;
      if (dx * dx + dz * dz > 225) continue;
      const rvx = s.vx - vx, rvz = s.vz - vz, rv2 = rvx * rvx + rvz * rvz;
      if (rv2 < 0.01) continue;
      const tc = -(dx * rvx + dz * rvz) / rv2;
      if (tc < 0 || tc > 0.9) continue;
      const mx = dx + rvx * tc, mz = dz + rvz * tc, rr = (s.r || 0.3) + 0.45 + 0.3;
      if (mx * mx + mz * mz > rr * rr) continue;
      if (!noticedShot(b, s, W.now)) continue;
      c += (7 + (s.dmg || 10) * 0.5) * (1.25 - tc);
    }
    return c;
  }
  // monsters too close (for a fighter that shoots), or too many around (for one that hits), where
  // they will be in `tau` s (they keep coming)
  function crowdCost(h, b, W, x, z, melee, hp, tau = 0) {
    let c = 0, around = 0;
    const keep = b.p.keep * (hp < 0.4 ? 1.7 : 1);
    for (const e of W.ens) {
      const d2 = U.dist2(x, z, e.x + (e.vx || 0) * tau, e.z + (e.vz || 0) * tau);
      if (d2 > 64) continue;
      const d = Math.sqrt(d2);
      if (d < 3) around++;
      if (RANGED_T[e.type]) continue;
      if (melee) {
        // a fighter that hits reaches further than their claws (they strike from ~1.2 m): it hits from
        // just outside, giving ground as they come, rather than standing among them (as good players
        // do; a bomber is let come no closer than its blast)
        const R = (e.r || 0.5) + 1.3 + (e.type === 'bomber' ? 2.2 : 0) + (e.type === 'brute' ? 1.2 : 0);
        if (d < R) c += keep * 2.2 * (1 - d / R) * (e.elite ? 1.5 : 1) * (e.type === 'bomber' ? 2 : 1);
        continue;
      }
      const R = (e.r || 0.5) + 2.2 + (e.type === 'bomber' ? 1.5 : 0) + (e.type === 'brute' ? 1 : 0);
      if (d < R) c += keep * 3.2 * (1 - d / R) * (e.elite ? 1.7 : 1) * (e.type === 'bomber' ? 2 : 1);
    }
    if (around > 3) c += (around - 3) * (melee ? 0.8 : 2) * b.p.keep;
    // a boss is given room: its slams and sweeps reach far (a fighter that hits still has to go in)
    for (const t of W.bosses) {
      const d = U.dist(x, z, t.x, t.z), R = (t.r || 1.5) + (melee ? 1.2 : 7.5);
      if (d < R) c += b.p.keep * (melee ? 1.5 : 4) * (1 - d / R);
    }
    return c;
  }
  // An expanding ring wall (the colossus's shockwaves, each with two openings). The ways past it:
  //   an opening: stood in before the wall gets there, taken outside a slam still to land, and (a
  //     sharp player) where it overlaps the next wall's opening, so that one spot does for both
  //   out of reach: a fighter far out backs off past where the wall fades
  //   a dash through it (a dash can't be hit): in toward where it came from, or into an opening
  // It takes the nearest way it can make in time; with none, it heads for the nearest opening anyway
  // and dashes when the wall is about to arrive (chooseDash).
  // (traced on the colossus: four of five shockwave hits came from walking to an opening inside the
  // slam, or from standing far off with no opening in reach and no dash)
  function ringPlan(h, b, W, spd) {
    b.ring = null;
    let best = null;
    b.ringWhy = '';
    for (const hz of W.hz) {
      if (hz.k !== 'ring') continue;
      if (!noticed(b, hz, W.now)) { b.ringWhy += 'u'; continue; }
      const d = U.dist(h.x, h.z, hz.x, hz.z), Rn = hz.r + hz.v * Math.max(0, W.now - hz.now);
      if (Rn > d + 0.7) { b.ringWhy += 'p'; continue; }
      const tHit = (d - Rn) / hz.v + Math.max(0, hz.from - W.now);
      if (tHit > 3.6 || (best && tHit > best.tHit)) { b.ringWhy += 'f'; continue; }
      best = { hz, d, tHit, Rn };
    }
    if (!best) return;
    const { hz, d, tHit, Rn } = best, delay = Math.max(0, hz.from - W.now), a = Math.atan2(h.z - hz.z, h.x - hz.x);
    // a slam still to land on the same spot: the opening is taken outside it (and never so close in
    // that the opening is a sliver: 5.5 m out it is ~4.5 m wide)
    let floor = 5.5;
    for (const q of W.hz) if (q.k === 'circle' && !q.body && q.r >= 4 && q.to > W.now && U.dist2(q.x, q.z, hz.x, hz.z) < 4) floor = Math.max(floor, q.r + 1.3);
    const reachAt = (rho) => (rho - Rn) / hz.v + delay; // when the wall gets out to that radius
    let pick = null;
    // How it gets there: on foot, or with a dash on the way (when one is ready). safe: already
    // standing in that opening far enough out: the rest of the way is out of the wall's path.
    // Backing off past the wall's reach is a long run away from the fight: only when no opening will do
    const dashOK = h.dashCharges > 0 && !h.leap, sp = Math.max(1, spd);
    const consider = (x, z, arrive, safe, out) => {
      if (Math.hypot(x, z) > W.R - 2 || !G.World.isFree(x, z, 0.5)) return;
      const go = U.dist(h.x, h.z, x, z), foot = safe ? 1 : arrive - go / sp - 0.1;
      const dash = !out && dashOK && go > 5 ? arrive - Math.max(0, go - DASH * 0.9) / sp - 0.35 : -Infinity;
      const ok = foot >= 0, viaDash = !ok && dash >= 0;
      const c = go + (out ? 6 : 0) + (ok ? 0 : viaDash ? 4 : 100 - Math.max(foot, dash) * 20);
      if (!pick || c < pick.c) pick = { x, z, c, ok, viaDash, arrive: W.now + arrive };
    };
    for (const g of hz.gaps) {
      let ta = g;
      // (the next wall comes about a second later with its openings turned a little: a sharp player
      // stands where the two openings overlap and lets both go by)
      if (b.p.skill > 0.6 && hz.next) {
        let gn = null, gd = Infinity;
        for (const q of hz.next) { const dd = Math.abs(U.angleDiff(g, q)); if (dd < gd) { gd = dd; gn = q; } }
        if (gn != null && gd < 2 * (hz.gw - 0.12)) ta = g + U.angleDiff(g, gn) / 2;
      }
      const safe = d >= floor - 0.3 && Math.abs(U.angleDiff(a, g)) < hz.gw - 0.1;
      for (const rho of [Math.max(floor, d), Math.max(floor, d - 3), Math.max(floor, d - 6), Math.max(floor, d + 3)]) consider(hz.x + Math.cos(ta) * rho, hz.z + Math.sin(ta) * rho, reachAt(rho), safe && rho === Math.max(floor, d), false);
    }
    if (hz.mx) consider(hz.x + Math.cos(a) * (hz.mx + 1.6), hz.z + Math.sin(a) * (hz.mx + 1.6), reachAt(hz.mx), false, true);
    if (!pick) { b.ringWhy += 'n'; return; }
    if (b.ringId !== hz.id) { b.ringId = hz.id; b.ringDashAt = U.rand(0.18, 0.55); }
    // the nearer the wall, the more it matters (a way it can't make pulls less: the dash does the
    // rest). Still inside a slam about to land: getting out of it comes first (the way to the opening
    // may run across it)
    const inSlam = floor > 5.5 && d < floor - 0.4;
    b.ring = { x: pick.x, z: pick.z, t: tHit, ok: pick.ok, viaDash: pick.viaDash, arrive: pick.arrive, w: inSlam ? 2 : pick.ok || pick.viaDash ? 5 + 6 * (1 - Math.min(1, tHit / 2)) : 2.5, hz, R: Rn };
  }
  function chooseMove(h, b, W, melee, hp) {
    const s = h.stats, spd = s.speed * CL.moveK(h), t = b.target, p = b.p;
    const pref = prefRange(h, b, melee, hp, W), ally = allyCenter(h, W), leash = (h.cls.id === 'cleric' || h.cls.id === 'bard' ? 8 : 12) / Math.max(0.5, b.loyal);
    const edge = W.R - 3.5, costs = [];
    const lz = W.laser && noticed(b, W.laser, W.now) ? W.laser : null, lzR = lz ? Math.max(6, (0.78 * spd) / Math.max(0.2, Math.abs(lz.spin))) : 0;
    let best = STAY, bc = Infinity;
    for (let k = 0; k < 9; k++) {
      const dx = DIRS[k][0], dz = DIRS[k][1], vx = dx * spd, vz = dz * spd;
      let c = 0;
      if (k < STAY && !G.World.isFree(h.x + dx * 1.3, h.z + dz * 1.3, 0.5)) c += 40;
      c += hazardCost(h, b, W, vx, vz) + shotCost(h, b, W, vx, vz);
      // where this step leads in a moment, against where the monsters will have got to by then
      const x1 = drift(h.x, h.vx, vx, LOOK), z1 = drift(h.z, h.vz, vz, LOOK);
      c += crowdCost(h, b, W, x1, z1, melee, hp, LOOK);
      if (t) {
        // (measured to its edge: a boss is a big thing to stand next to)
        const d = U.dist(x1, z1, t.x + (t.vx || 0) * LOOK, t.z + (t.vz || 0) * LOOK) - (t.r || 0.5), off = d - pref;
        c += (off > 0 ? 1.1 : 0.8 * p.keep) * Math.min(4, Math.abs(off) / Math.max(1.5, pref * 0.5));
        // circling round it rather than standing still
        if (k < STAY) { const ax = t.x - h.x, az = t.z - h.z, al = Math.hypot(ax, az) || 1; c -= 0.3 * b.wander * ((dx * -az + dz * ax) / al) * b.strafe; }
      }
      if (ally) { const d = U.dist(x1, z1, ally.x, ally.z); if (d > leash) c += 0.25 * (d - leash) * b.loyal; }
      const r = Math.hypot(x1, z1);
      if (r > edge) c += (r - edge) * 5;
      if (b.goal) c += b.goal.w * U.dist(x1, z1, b.goal.x, b.goal.z) / 6;
      // a ring wall on its way: to the way past it (an opening, or out of its reach)
      if (b.ring) c += b.ring.w * U.dist(x1, z1, b.ring.x, b.ring.z) / 4;
      // beams sweeping round: kept close enough in to walk round with them (further out they sweep
      // faster than a hero walks, and only a dash gets past one). The better the player, the surer
      if (lz) { const D = U.dist(x1, z1, lz.x, lz.z); if (D > lzR) c += (D - lzR) * 0.5 * p.skill; }
      if (k !== b.dir) c += 0.32;
      if (k === STAY) c += 0.25 * b.wander + (t ? 0.15 : 0);
      c += Math.random() * 0.3 * (1.15 - p.keep);
      costs.push(c);
      if (c < bc) { bc = c; best = k; }
    }
    if (best !== b.dir) b.st.turns++;
    b.dir = best;
    b.costs = costs;
  }
  // a dash: out of a hit that walking can't get out of in time (or, for a fighter, into the fight)
  function chooseDash(h, b, W, melee, hp) {
    b.dashReq = null;
    if (!(h.dashCharges > 0) || h.dashT > 0 || h.leap) return;
    const now = W.now, s = h.stats, spd = s.speed * CL.moveK(h);
    // a ring wall with no way past it on foot: dash through it as it arrives (once per wall). The
    // dash must end past the wall (inside it, toward where it came from) or in an opening; a dash
    // ending ahead of it only puts it off. Never into a boss's body.
    const rg = b.ring;
    // an opening too far to walk to in time, but not with a dash on the way: dash toward it once
    // walking the rest would be too late (a slam on the way: the dash goes through it unhurt)
    if (rg && rg.viaDash && b.ringDash !== rg.hz.id) {
      const go = U.dist(h.x, h.z, rg.x, rg.z);
      if (go / Math.max(1, spd) > rg.arrive - now - 0.3) {
        b.ringDash = rg.hz.id;
        if (Math.random() < b.p.dash) { const a = Math.atan2(rg.z - h.z, rg.x - h.x); b.dashReq = [Math.cos(a), Math.sin(a)]; b.st.dodges++; }
        return;
      }
    }
    if (rg && !rg.ok && !rg.viaDash && rg.t < b.ringDashAt && b.ringDash !== rg.hz.id) {
      b.ringDash = rg.hz.id;
      if (Math.random() < b.p.dash) {
        const hz = rg.hz, Rd = rg.R + hz.v * (0.17 + Math.max(0, hz.from - now));
        let bestK = -1, bc = Infinity;
        for (let k = 0; k < 8; k++) {
          const dd = wallStop(h.x, h.z, DIRS[k][0], DIRS[k][1], DASH);
          if (dd < 2) continue;
          const ex = h.x + DIRS[k][0] * dd, ez = h.z + DIRS[k][1] * dd, er = U.dist(ex, ez, hz.x, hz.z), ea = Math.atan2(ez - hz.z, ex - hz.x);
          const gap = hz.gaps.some((g) => Math.abs(U.angleDiff(ea, g)) < hz.gw - 0.12);
          if (!(er < Rd - 1.2 || gap)) continue;
          let c = gap ? 0 : 2;
          for (const q of W.hz) if (q !== hz && !q.body && inside(q, ex, ez, Math.max(now + 0.2, q.from), 0.6)) c += q.w8;
          for (const t of W.bosses) if (U.dist2(ex, ez, t.x, t.z) < ((t.r || 1.5) + 1.3) ** 2) c += 40;
          c += crowdCost(h, b, W, ex, ez, melee, hp, 0.3);
          if (c < bc) { bc = c; bestK = k; }
        }
        if (bestK >= 0) { b.dashReq = DIRS[bestK]; b.st.dodges++; }
      }
      return;
    }
    // how soon something lands on it if it walks the chosen way
    const dx = DIRS[b.dir][0], dz = DIRS[b.dir][1];
    let soon = Infinity;
    for (const hz of W.hz) {
      if (hz.body || !noticed(b, hz, now)) continue;
      const t1 = Math.max(0, hz.from - now);
      if (t1 > 0.45) continue;
      // (a beam sweeping round: the moment it gets here, walking on as chosen)
      if (hz.k === 'laser') {
        for (let tau = Math.max(0.05, t1); tau <= 0.42; tau += 0.06) if (inside(hz, h.x + dx * spd * tau, h.z + dz * spd * tau, now + tau, 0.5)) { soon = Math.min(soon, tau); break; }
        continue;
      }
      if (inside(hz, h.x + dx * spd * t1, h.z + dz * spd * t1, now + t1 + 0.01, 0.5)) soon = Math.min(soon, t1);
    }
    for (const sh of W.shots) {
      const ddx = sh.x - h.x, ddz = sh.z - h.z;
      if (ddx * ddx + ddz * ddz > 64) continue;
      const rvx = sh.vx - dx * spd, rvz = sh.vz - dz * spd, rv2 = rvx * rvx + rvz * rvz;
      if (rv2 < 0.01) continue;
      const tc = -(ddx * rvx + ddz * rvz) / rv2;
      if (tc < 0 || tc > 0.3) continue;
      const mx = ddx + rvx * tc, mz = ddz + rvz * tc, rr = (sh.r || 0.3) + 0.5;
      if (mx * mx + mz * mz < rr * rr && noticedShot(b, sh, now)) soon = Math.min(soon, tc);
    }
    if (soon < 0.4) {
      // a dash rolls the dice once per danger: a sharper player dashes more often, and on time
      if (Math.random() < b.p.dash * (0.6 + 0.4 * (1 - soon / 0.4))) {
        // the dash goes the safest way (it can't be hit while dashing, then it is ~7.8 m off; never
        // into a boss's body)
        let bestK = b.dir, bc = Infinity;
        for (let k = 0; k < 8; k++) {
          const dd = wallStop(h.x, h.z, DIRS[k][0], DIRS[k][1], DASH);
          if (dd < 2) continue;
          const ex = h.x + DIRS[k][0] * dd, ez = h.z + DIRS[k][1] * dd;
          let c = 0;
          for (const hz of W.hz) {
            if (hz.body) continue;
            if (inside(hz, ex, ez, Math.max(now + 0.2, hz.from), 0.6)) c += hz.w8;
            // (a beam: landed where it has just swept, not where the next one is about to)
            else if (hz.k === 'laser' && (inside(hz, ex, ez, now + 0.5, 0.6) || inside(hz, ex, ez, now + 0.85, 0.5))) c += hz.w8 * 0.6;
          }
          for (const t of W.bosses) if (U.dist2(ex, ez, t.x, t.z) < ((t.r || 1.5) + 1.3) ** 2) c += 40;
          c += crowdCost(h, b, W, ex, ez, melee, hp, 0.3) + (Math.hypot(ex, ez) > W.R - 3 ? 20 : 0);
          // (out of a slam with walls to follow: toward the way past them)
          if (b.ring) c += 0.8 * U.dist(ex, ez, b.ring.x, b.ring.z);
          if (c < bc) { bc = c; bestK = k; }
        }
        if (bestK !== STAY) { b.dashReq = DIRS[bestK]; b.st.dodges++; }
      }
      return;
    }
    // a fighter that hits closes a long gap (not into a boss, nor into its spray); one that shoots
    // gets out of a swarm when hurt. Neither while ring walls are on the way: the dash is kept for them
    const t = b.target;
    if (W.hz.some((q) => q.k === 'ring')) return;
    if (melee && t && hp > 0.45) {
      const d = U.dist(h.x, h.z, t.x, t.z), a = Math.atan2(t.z - h.z, t.x - h.x);
      // (never at a boss: walked up to, the dash kept for its slams and charges)
      if (d > 7 && d < 12 && !t.isBoss && Math.random() < 0.08 * b.bold && stepAlong(W, h, a, DASH, DASH, true)) b.dashReq = [Math.cos(a), Math.sin(a)];
    } else if (!melee && hp < 0.5 && count(W, h.x, h.z, 2.6) >= 3 && Math.random() < 0.3 * b.p.dash) {
      const k = b.dir === STAY ? Math.floor(Math.random() * 8) : b.dir;
      b.dashReq = DIRS[k];
    }
  }

  // ---------------- skills ----------------
  // How each character's skills (and ultimate) are used, in the bot's terms
  //   line/cone   aim it where it crosses the most (charge: held to full first; channel: held while it pays)
  //   spot        place it on the thickest crowd within reach
  //   nova        a burst round itself: when enough stand close
  //   fight       a buff or summon for the fight: when enough are about
  //   feet        set down at its own feet when the fight is here
  //   heal        when a friend (or itself) is hurt
  //   guard       a hit is about to land
  //   away        get out: monsters right on top of it
  //   engage      a dash skill: into the fight (or out, when hurt)
  //   mark        the strongest one
  //   fn          its own rule
  const RU = {
    line: (len, w, min, o) => Object.assign({ t: 'line', len, w, min }, o),
    cone: (len, arc, min, o) => Object.assign({ t: 'cone', len, arc, min }, o),
    spot: (r, rng, min, o) => Object.assign({ t: 'spot', r, rng, min }, o),
    nova: (r, min, o) => Object.assign({ t: 'nova', r, min }, o),
    fight: (r, min, o) => Object.assign({ t: 'fight', r, min }, o),
    feet: (r, min, o) => Object.assign({ t: 'feet', r, min }, o),
    heal: (hp, o) => Object.assign({ t: 'heal', hp }, o),
    guard: (o) => Object.assign({ t: 'guard' }, o),
    away: (r, o) => Object.assign({ t: 'away', r }, o),
    engage: (len, o) => Object.assign({ t: 'engage', len }, o),
    mark: (rng, o) => Object.assign({ t: 'mark', rng }, o),
    fn: (f) => ({ t: 'fn', f }),
  };
  const AIK = {
    shard: [RU.line(28, 1.6, 2), RU.nova(6, 2, { danger: true }), RU.spot(5, 22, 2)],
    guardian: [RU.guard({ shield: true }), RU.line(16, 1.6, 2), RU.feet(9, 3)],
    ranger: [RU.line(45, 0.8, 1, { far: true }), RU.away(3.6), RU.spot(5, 24, 2)],
    pyro: [RU.cone(7.5, 0.55, 1), RU.engage(9, { both: true, fixed: true }), RU.spot(6, 20, 2)],
    cleric: [RU.fn(clericBeam), RU.fn(clericShield), RU.heal(0.7, { feet: true, rng: 18 })],
    berserker: [RU.nova(3.4, 2, { channel: true }), RU.spot(4, 12, 2, { leap: true }), RU.nova(6, 3)],
    engineer: [RU.feet(18, 1, { toward: 1.5 }), RU.line(7, 4.5, 2), RU.fn(engOverclock)],
    assassin: [RU.engage(11, { both: true, fixed: true }), RU.fn(assassinStealth), RU.mark(20)],
    chrono: [RU.fight(12, 2), RU.fn(chronoRewind), RU.fight(12, 3)],
    gunslinger: [RU.cone(18, 0.33, 2), RU.fn(gunRoll), RU.mark(14, { noBoss: true })],
    necro: [RU.spot(2.5, 14, 1), RU.fn(necroArmor), RU.spot(2.5, 14, 1)],
    gravity: [RU.line(14, 4.6, 3), RU.nova(5, 2, { danger: true }), RU.spot(4.5, 16, 3)],
    druid: [RU.line(14, 2.4, 1), RU.fn(druidShift), RU.fn(druidThird)],
    blademaster: [RU.line(11, 2.6, 1, { dash: true }), RU.guard({ parry: true }), RU.line(18, 2.9, 2)],
    bard: [RU.cone(8, 0.6, 2), RU.fn(bardSong), RU.feet(10, 2)],
    volt: [RU.engage(7, { chain: true }), RU.nova(6, 2), RU.spot(4.5, 14, 2, { leap: true })],
    alchemist: [RU.spot(3.5, 14, 2), RU.heal(0.7, { feet: true, rng: 10 }), RU.spot(3.5, 12, 2, { elite: true })],
    // (the pact is its only drink: taken into a fight whatever its health, since the price is a share
    // of what it has left)
    bloodmage: [RU.line(22, 2, 2, { hp: 0.3 }), RU.fight(10, 2), RU.spot(4, 16, 2, { hp: 0.25 })],
    astral: [RU.fn(astralArrow), RU.fn(astralLion), RU.fn(astralSwan)],
    talisman: [RU.fight(12, 1), RU.fn(talismanWard), RU.line(16, 1.8, 2)],
  };
  // a fighter's crowd threshold: a sharper player waits for a better moment, a beginner fires it off
  const needOf = (b, min) => Math.max(1, Math.round(min * (0.55 + 0.6 * b.p.skill)));

  // does this skill pay right now? → what to do: { x, z } (where the cursor goes), self: no aiming needed,
  // hold: keep it held (charge / channel)
  function judge(h, b, W, i, sk, rule, melee, hp) {
    const s = h.stats, t = b.target, now = W.now;
    if (rule.hp && hp < rule.hp) return null;
    switch (rule.t) {
      case 'line': {
        const L = bestLine(W, h, rule.len, rule.w);
        if (!L) return null;
        const need = rule.far ? 1 : needOf(b, rule.min);
        if (L.n < need && !(t && t.isBoss)) return null;
        if (rule.dash) {
          // a dashing cut ends its full length on: not inside a boss
          if (melee && t && U.dist(h.x, h.z, t.x, t.z) < 2) return null;
          const full = sk.line ? sk.line(1, s, h).len : rule.len;
          if (!stepAlong(W, h, L.a, full, full, true)) return null;
        }
        return { x: h.x + Math.cos(L.a) * 8, z: h.z + Math.sin(L.a) * 8, ang: L.a };
      }
      case 'cone': {
        const K = bestCone(W, h, rule.len, rule.arc);
        if (!K || (K.n < needOf(b, rule.min) && !(t && t.isBoss && U.dist(h.x, h.z, t.x, t.z) < rule.len))) return null;
        return { x: h.x + Math.cos(K.a) * 6, z: h.z + Math.sin(K.a) * 6, ang: K.a };
      }
      case 'spot': {
        const P = bestSpot(W, h.x, h.z, rule.rng, rule.r);
        if (!P) return null;
        if (P.n < needOf(b, rule.min) && !bossNear(W, P.x, P.z, rule.r)) {
          if (!(rule.elite && strongest(W, h.x, h.z, rule.rng, true) && strongest(W, h.x, h.z, rule.rng, true).elite)) return null;
        }
        // (a leap lands in it: not when hurt, and beside a boss rather than on it)
        if (rule.leap && hp < 0.4) return null;
        if (rule.leap) { const q = clearOf(W, h, P.x, P.z); return { x: q.x, z: q.z, place: true }; }
        return { x: P.x, z: P.z, place: true };
      }
      case 'nova': {
        const n = count(W, h.x, h.z, rule.r);
        if (n >= needOf(b, rule.min) || (rule.danger && n >= 1 && hp < 0.5)) return { self: true, hold: rule.channel };
        return null;
      }
      case 'fight': {
        if (count(W, h.x, h.z, rule.r) >= needOf(b, rule.min) || bossNear(W, h.x, h.z, rule.r)) return { self: true };
        return null;
      }
      case 'feet': {
        if (count(W, h.x, h.z, rule.r) < needOf(b, rule.min) && !bossNear(W, h.x, h.z, rule.r)) return null;
        let x = h.x, z = h.z;
        if (rule.toward && t) { const a = Math.atan2(t.z - h.z, t.x - h.x); x += Math.cos(a) * rule.toward; z += Math.sin(a) * rule.toward; }
        return { x, z, place: true, feet: true };
      }
      case 'heal': {
        // the friend (or itself) who needs it most, within reach
        let best = null, bh = rule.hp;
        for (const o of W.heroes) { const f = hpOf(o); if (f < bh && U.dist(h.x, h.z, o.x, o.z) < (rule.rng || 10)) { bh = f; best = o; } }
        if (!best) return null;
        return { x: best.x, z: best.z, place: true, feet: best === h };
      }
      case 'guard': return guardNow(h, b, W, rule, h.chan === i);
      case 'away': {
        if (count(W, h.x, h.z, rule.r) < 1) return null;
        // it springs away from where it faces: face the nearest first
        const e = C.nearest(h.x, h.z, rule.r + 1);
        return e ? { x: e.x, z: e.z, self: true, face: true } : null;
      }
      case 'engage': {
        if (!t) return null;
        const d = U.dist(h.x, h.z, t.x, t.z), tr = t.r || 0.5, fixed = !!rule.fixed;
        const L = sk.line ? sk.line(0, s, h).len : rule.len;
        // out, when hurt and crowded
        if (rule.both && hp < 0.35 && count(W, h.x, h.z, 4) >= 2) return stepAlong(W, h, Math.atan2(h.z - t.z, h.x - t.x), L, L, fixed);
        if (rule.chain && h.vzT > 0) {
          // the next flash step of a chain: through whoever is close
          const Ln = bestLine(W, h, L, 2.4);
          const e = Ln && stepAlong(W, h, Ln.a, 6, L, fixed);
          if (e) return e;
        }
        // into the fight: through the target and out beside it (a boss: up to its edge, not into it,
        // and not while it is spraying shots)
        if (d - tr > (melee ? 2.5 : 4.5) && d < L + tr + 2 && !(t.isBoss && b.dense >= 5)) return stepAlong(W, h, Math.atan2(t.z - h.z, t.x - h.x), t.isBoss ? d - tr - 1.1 : d + 1, L, fixed);
        if (rule.chain && count(W, h.x, h.z, L) >= needOf(b, 3)) {
          const Ln = bestLine(W, h, L, 2.4);
          return Ln ? stepAlong(W, h, Ln.a, 6, L, fixed) : null;
        }
        return null;
      }
      case 'mark': {
        const e = strongest(W, h.x, h.z, rule.rng, rule.noBoss);
        if (!e || (!e.isBoss && !e.elite && e.type !== 'healer' && e.type !== 'sniper' && ehp(e) < 0.6 && b.p.skill > 0.5)) return null;
        return { x: e.x, z: e.z, ang: Math.atan2(e.z - h.z, e.x - h.x) };
      }
      case 'fn': return rule.f(h, b, W, i, sk, melee, hp);
    }
    return null;
  }
  // a hit about to land: shots on their way, a warning about to go off on it, a monster about to strike
  // (shotsOnly: what a shield held up in front can stop)
  function incoming(h, b, W, within, shotsOnly) {
    let n = 0, sx = 0, sz = 0;
    for (const s of W.shots) {
      const dx = s.x - h.x, dz = s.z - h.z;
      if (dx * dx + dz * dz > 100) continue;
      const rv2 = s.vx * s.vx + s.vz * s.vz;
      if (rv2 < 0.01) continue;
      const tc = -(dx * s.vx + dz * s.vz) / rv2;
      if (tc < 0 || tc > within) continue;
      const mx = dx + s.vx * tc, mz = dz + s.vz * tc, rr = (s.r || 0.3) + 0.5;
      if (mx * mx + mz * mz < rr * rr && noticedShot(b, s, W.now)) { n++; sx += s.x; sz += s.z; }
    }
    if (shotsOnly) return n ? { n, x: sx / n, z: sz / n } : null;
    for (const hz of W.hz) {
      if (hz.body || !noticed(b, hz, W.now)) continue;
      const t1 = hz.from - W.now;
      if (t1 < -0.05 || t1 > within) continue;
      if (inside(hz, h.x, h.z, hz.from + 0.01, 0.4)) { n += 2; sx += hz.x * 2; sz += hz.z * 2; }
    }
    for (const e of W.ens) {
      if (RANGED_T[e.type] || e.atkCd > within) continue;
      if (U.dist2(e.x, e.z, h.x, h.z) < ((e.r || 0.5) + 0.9) * ((e.r || 0.5) + 0.9)) { n++; sx += e.x; sz += e.z; }
    }
    return n ? { n, x: sx / n, z: sz / n } : null;
  }
  // (react: a reflex, not a plan: it goes after about one reaction time)
  function guardNow(h, b, W, rule, going) {
    if (rule.parry) {
      const inc = incoming(h, b, W, 0.4);
      return inc ? { self: true, react: true } : null;
    }
    // the guardian's shield: raised toward shots coming in (it stops nothing that falls from above),
    // and kept up while they keep coming
    const inc = incoming(h, b, W, going ? 1.5 : 1.1, true);
    if (inc && (inc.n >= 2 || going)) return { x: inc.x, z: inc.z, hold: true, react: true };
    // a boss spraying shots: up toward it before the next ones are even close
    const t = b.target;
    if (t && t.isBoss && b.dense >= (going ? 3 : 6)) return { x: t.x, z: t.z, hold: true, react: true };
    return null;
  }
  // ---- the characters' own rules ----
  function clericBeam(h, b, W) {
    let best = null, bh = 0.82;
    for (const o of W.heroes) { if (o === h) continue; const f = hpOf(o); if (f < bh && U.dist(h.x, h.z, o.x, o.z) < 15) { bh = f; best = o; } }
    if (best) return { x: best.x, z: best.z, hold: true };
    const t = b.target;
    return t && U.dist(h.x, h.z, t.x, t.z) < 15 ? { x: t.x, z: t.z, hold: true } : null;
  }
  function clericShield(h, b, W) {
    let hurt = 0;
    for (const o of W.heroes) if (U.dist(h.x, h.z, o.x, o.z) < 10 && hpOf(o) < 0.75) hurt++;
    const inc = incoming(h, b, W, 0.8);
    return (hurt && count(W, h.x, h.z, 10) >= 2) || (inc && inc.n >= 3) ? { self: true } : null;
  }
  function engOverclock(h, b, W) {
    const up = CL.summons.some((q) => q.kind === 'turret' && q.owner === h.key && !q.dead);
    return up && count(W, h.x, h.z, 14) >= needOf(b, 2) ? { self: true } : null;
  }
  function assassinStealth(h, b, W, i, sk, melee, hp) {
    const t = b.target;
    if (hp < 0.4 && count(W, h.x, h.z, 5) >= 2) return { self: true };
    if (t && (t.elite || t.isBoss) && U.dist(h.x, h.z, t.x, t.z) < 6) return { self: true };
    return count(W, h.x, h.z, 7) >= needOf(b, 3) ? { self: true } : null;
  }
  function chronoRewind(h, b, W, i, sk, melee, hp) {
    const p = h.hist && h.hist[0];
    return p && p[2] > h.hp + 0.22 * h.stats.maxHp && hp < 0.55 ? { self: true } : null;
  }
  function gunRoll(h, b, W) {
    const inc = incoming(h, b, W, 0.35);
    const empty = !(h.ammo > 0) && h.reloadT > 0.4 && count(W, h.x, h.z, 12) >= 1;
    if (!inc && !empty) return null;
    const k = b.dir === STAY ? Math.floor(Math.random() * 8) : b.dir, a = Math.atan2(DIRS[k][1], DIRS[k][0]);
    return { x: h.x + Math.cos(a) * 6, z: h.z + Math.sin(a) * 6, ang: a, quick: true };
  }
  function necroArmor(h, b, W, i, sk, melee, hp) {
    if ((h.res || 0) >= 6 && count(W, h.x, h.z, 4.5) >= 2) return { self: true };
    return hp < 0.5 && count(W, h.x, h.z, 6) >= 1 ? { self: true } : null;
  }
  function druidShift(h, b, W, i, sk, melee, hp) {
    const bear = h.form === 1, t = b.target, n6 = count(W, h.x, h.z, 6);
    if (!bear) {
      if (t && hp > 0.45 && (n6 >= needOf(b, 2) || t.isBoss) && U.dist(h.x, h.z, t.x, t.z) < 9) return { x: t.x, z: t.z, self: true, face: true };
      return null;
    }
    // back to a person: hurt, or nothing left to maul
    if (hp < 0.35 || (n6 === 0 && count(W, h.x, h.z, 12) === 0)) return t ? { x: t.x, z: t.z, self: true, face: true } : { self: true };
    return null;
  }
  function druidThird(h, b, W, i, sk, melee, hp) {
    if (h.form === 1) return count(W, h.x, h.z, 4.5) >= needOf(b, 2) ? { self: true } : null;
    let hurt = 0;
    for (const o of W.heroes) if (U.dist(h.x, h.z, o.x, o.z) < 6 && hpOf(o) < 0.75) hurt++;
    return hurt || count(W, h.x, h.z, 6) >= needOf(b, 3) ? { self: true } : null;
  }
  function bardSong(h, b, W) {
    let hurt = 0;
    for (const o of W.heroes) if (U.dist(h.x, h.z, o.x, o.z) < 10 && hpOf(o) < 0.5) hurt++;
    const want = hurt ? 1 : W.bosses.length && b.p.skill > 0.6 ? 2 : 0;
    return (h.song || 0) !== want ? { self: true } : null;
  }
  // the astrologer's constellations (classes3.js): one of the three is always rising (gold), and the
  // one called while it rises comes down brighter and gives half its cooldown back, so a player who
  // knows it calls them in their turn: the rising one is cast for less (one more in the line, a smaller
  // crowd), while one that is not rising waits for a really good moment (a sharp player keeps it; a
  // beginner just fires it off). The swan carries it 9 m, untouchable: out of trouble, or through a line
  // of them when it is rising and the landing is safe
  const upOf = (h, i) => (CL.list.astral && CL.list.astral.hot ? CL.list.astral.hot(h, i) : false);
  const holdNotUp = (b, n, need) => b.p.skill > 0.55 && n < need;
  // (a sharp player calls the rising one first when it is ready: that hands the turn on, and the
  // next one comes down bright too)
  const upReady = (h, b) => b.p.skill > 0.55 && [1, 2, 3].some((i) => upOf(h, i) && h.cd['s' + i] <= 0.2);
  function astralArrow(h, b, W) {
    const up = upOf(h, 1), L = bestLine(W, h, 24, up ? 3 : 2), t = b.target, boss = !!(t && t.isBoss);
    if (!L || (!up && upReady(h, b))) return null;
    if (L.n < needOf(b, up ? 1 : 2) && !boss) return null;
    if (!up && !boss && holdNotUp(b, L.n, needOf(b, 5))) return null;
    return { x: h.x + Math.cos(L.a) * 8, z: h.z + Math.sin(L.a) * 8, ang: L.a };
  }
  function astralLion(h, b, W) {
    const up = upOf(h, 2), P = bestSpot(W, h.x, h.z, 13, 4);
    if (!P || (!up && upReady(h, b))) return null;
    const boss = bossNear(W, P.x, P.z, 4);
    if (P.n < needOf(b, up ? 2 : 3) && !boss) return null;
    if (!up && !boss && holdNotUp(b, P.n, needOf(b, 6))) return null;
    return { x: P.x, z: P.z, place: true };
  }
  // where the swan comes down flying along ang: its full 9 m, over rocks, onto open ground (as
  // classes3.js works it out)
  function swanLand(h, ang) {
    const L = G.World.ARENA_R - 1.5;
    let x = h.x + Math.cos(ang) * 9, z = h.z + Math.sin(ang) * 9;
    const d = Math.hypot(x, z);
    if (d > L) { x *= L / d; z *= L / d; }
    const p = CL.kit.freeSpot(x, z, 0.55);
    return { x: p.x, z: p.z, ang };
  }
  function astralSwan(h, b, W, i, sk, melee, hp) {
    const up = upOf(h, 3);
    // in trouble: away from the nearest, untouchable on the way (rising: a shield where it lands)
    const inc = incoming(h, b, W, 0.5);
    if ((hp < 0.45 && count(W, h.x, h.z, 4) >= 2) || (inc && inc.n >= 3 && hp < 0.7)) {
      const e = C.nearest(h.x, h.z, 7);
      if (!e) return null;
      const away = Math.atan2(h.z - e.z, h.x - e.x);
      // (the way that ends furthest from them and clear of a boss)
      let best = null, bc = Infinity;
      for (const da of [0, 0.6, -0.6, 1.2, -1.2]) {
        const s = swanLand(h, away + da);
        if (U.dist(h.x, h.z, s.x, s.z) < 4 || bossNear(W, s.x, s.z, 2.5)) continue;
        const c = count(W, s.x, s.z, 4) + Math.abs(da) * 0.5;
        if (c < bc) { bc = c; best = s; }
      }
      return best ? { x: best.x, z: best.z, ang: best.ang, quick: true } : null;
    }
    // through a line of them, when it is rising (or they are many), landing somewhere quiet
    if (hp >= 0.5) {
      const Ln = bestLine(W, h, 9, 2.4);
      if (Ln && Ln.n >= needOf(b, up ? 2 : 4) && (up || (!holdNotUp(b, Ln.n, needOf(b, 6)) && !upReady(h, b)))) {
        const s = swanLand(h, Ln.a);
        if (U.dist(h.x, h.z, s.x, s.z) >= 4 && !bossNear(W, s.x, s.z, 3) && count(W, s.x, s.z, 3) <= (up ? 3 : 2)) return { x: s.x, z: s.z, ang: Ln.a };
      }
    }
    // rising, with a boss to fight or another one waiting on it (a boss is no line to fly through, and
    // the turn would stop on the swan for good): flown round the fight to quiet ground at the
    // distance it likes, for the shield there and its feathers at whatever is near
    if (!up || hp < 0.3 || (!W.bosses.length && !(h.cd.s1 <= 0.5 || h.cd.s2 <= 0.5))) return null;
    const t = b.target;
    if (!t) return null;
    const toT = Math.atan2(t.z - h.z, t.x - h.x);
    let best = null, bc = Infinity;
    for (const da of [1.57, -1.57, 1.1, -1.1, 2.1, -2.1]) {
      const s = swanLand(h, toT + da);
      if (U.dist(h.x, h.z, s.x, s.z) < 4 || bossNear(W, s.x, s.z, 3) || !quietAt(W, s.x, s.z)) continue;
      const c = Math.abs(U.dist(s.x, s.z, t.x, t.z) - PREF.astral) + count(W, s.x, s.z, 3) * 2 + Math.abs(Math.abs(da) - 1.57);
      if (c < bc) { bc = c; best = s; }
    }
    return best ? { x: best.x, z: best.z, ang: best.ang } : null;
  }
  // (x, z) clear of every warning that goes off there in the next `ahead` s, and of a boss's body
  function quietAt(W, x, z, ahead = 1) {
    for (const hz of W.hz) {
      if (hz.body) { if (inside(hz, x, z, W.now, 1)) return false; continue; }
      for (let T = W.now; T <= W.now + ahead + 0.01; T += 0.25) if (inside(hz, x, z, T, 0.5)) return false;
    }
    return true;
  }
  function talismanWard(h, b, W) {
    const inc = incoming(h, b, W, 1.2);
    if ((inc && inc.n >= 3) || bossNear(W, h.x, h.z, 14) || count(W, h.x, h.z, 6) >= needOf(b, 5)) return { x: h.x, z: h.z, place: true, feet: true };
    return null;
  }

  // the ultimate: kept for a good moment (a crowd, a boss), but not forever
  function planUlt(h, b, W, hp, dt) {
    if (h.ult < 100 || h.ultT > 0) { b.ultPlan = null; b.ultWait = 0; return; }
    b.ultWait += dt;
    b.st.ultIdle += dt;
    const id = h.cls.id, A = CL.ULT_AIM[id] || { self: 9 }, p = b.p;
    // a sharp player waits for a bigger crowd; anyone gives in after a while
    const need = Math.max(2, Math.round(2 + 4 * p.ult) - Math.floor(b.ultWait / 9));
    let plan = null;
    if (id === 'cleric') {
      let down = 0, low = 0;
      for (const o of HS.list) { if (!o.alive) down++; else if (hpOf(o) < 0.45) low++; }
      if (down || low >= 2 || hp < 0.3 || (b.ultWait > 25 && count(W, h.x, h.z, 10) >= 2)) plan = { self: true };
    } else if (A.r) {
      const P = bestSpot(W, h.x, h.z, A.r, A.ring, A.min);
      if (P && (P.n >= need || bossNear(W, P.x, P.z, A.ring))) plan = { x: P.x, z: P.z };
    } else if (A.dir) {
      const K = bestCone(W, h, A.len, A.arc);
      if (K && (K.n >= need || (b.target && b.target.isBoss))) plan = { x: h.x + Math.cos(K.a) * 7, z: h.z + Math.sin(K.a) * 7 };
    } else {
      const n = count(W, h.x, h.z, A.self);
      if (n >= need + (id === 'chrono' ? 2 : 0) || bossNear(W, h.x, h.z, A.self) || (hp < 0.35 && n >= 2)) plan = { self: true };
    }
    if (!plan) { b.ultPlan = null; return; }
    if (b.ultPlan) { b.ultPlan.x = plan.x; b.ultPlan.z = plan.z; return; }
    b.ultPlan = Object.assign(plan, { at: W.now + b.react * U.rand(0.8, 1.6) });
  }

  // which skill wants to go now, and how
  function planSkills(h, b, W, melee, hp) {
    const rules = AIK[h.cls.id] || [];
    for (let i = 1; i <= 3; i++) {
      const sk = h.cls.skills[i - 1], rule = rules[i - 1];
      if (!rule) continue;
      const going = (h.charging && h.chgSlot === i) || h.chan === i;
      if (going) {
        // keep holding while it still pays (a charge: until full), turning with the crowd
        const w = judge(h, b, W, i, sk, rule, melee, hp);
        if (sk.kind === 'channel') { b.hold[i] = !!w; if (w && !w.self) { b.sk[i] = Object.assign(b.sk[i] || { at: 0 }, { x: w.x, z: w.z }); } }
        else if (w && !w.self && b.sk[i]) { b.sk[i].x = w.x; b.sk[i].z = w.z; }
        continue;
      }
      if (sk.kind === 'channel' && h.chan !== i) b.hold[i] = false;
      if (h.cd['s' + i] > 0 || h.leap) { if (sk.kind !== 'charge' || !h.charging) b.hold[i] = false; b.sk[i] = null; continue; }
      let w = judge(h, b, W, i, sk, rule, melee, hp);
      // a beginner sometimes fires one off for nothing, and often forgets one that would pay (only the
      // plain ones: a skill with a rule of its own may do something else entirely, like the astrologer's
      // swan, a flight wherever the cursor points)
      if (!w && Math.random() < (1 - b.p.skill) * 0.015 && count(W, h.x, h.z, 12) >= 1 && sk.kind !== 'channel' && rule.t !== 'fn') {
        const t = b.target;
        w = t ? { x: t.x, z: t.z, place: sk.kind === 'place', self: sk.kind === 'self' } : null;
      }
      // (once it has made up its mind it follows through for a moment, as people do, even if the
      // moment has just passed)
      if (!w) { if (b.sk[i] && W.now - b.sk[i].born < 0.7) continue; b.sk[i] = null; b.hold[i] = false; continue; }
      if (b.sk[i]) { b.sk[i].x = w.x; b.sk[i].z = w.z; b.sk[i].ang = w.ang; continue; }
      const slack = w.quick ? 0.4 : w.react ? U.rand(0.6, 1.2) : 1 + (1 - b.p.skill) * U.rand(0, 3);
      b.sk[i] = Object.assign(w, { at: W.now + b.react * slack, born: W.now });
    }
  }

  // ---------------- one decision ----------------
  // (dt: the time since the last decision)
  function think(h, b, W, dt) {
    const p = b.p, hp = hpOf(h), melee = isMelee(h);
    // attention wanders now and then: the keys and the cursor stay as they were
    if (b.lapseT > 0) return;
    if (Math.random() < p.lapse * dt) { b.lapseT = U.rand(0.3, 0.8); b.st.lapses++; return; }
    b.strafeT -= dt;
    if (b.strafeT <= 0) { b.strafeT = U.rand(1.2, 3.5); if (Math.random() < 0.6) b.strafe = -b.strafe; }
    // how thick the shots are around it (a cloud of them is plain to see)
    let dense = 0;
    for (const s of W.shots) if (U.dist2(s.x, s.z, h.x, h.z) < 64) dense++;
    b.dense = dense;
    b.target = pickTarget(h, b, W, melee);
    b.goal = chooseGoal(h, b, W, hp);
    ringPlan(h, b, W, h.stats.speed * CL.moveK(h));
    chooseMove(h, b, W, melee, hp);
    chooseDash(h, b, W, melee, hp);
    planSkills(h, b, W, melee, hp);
    planUlt(h, b, W, hp, dt);
    // the attack button: held while something is in reach
    const t = b.target;
    const reach = melee ? meleeReach(h) + 0.8 : shotReach(h) * 0.95;
    b.fire = !!t && U.dist(h.x, h.z, t.x, t.z) < reach + (t.r || 0.5);
    // a tank-like stuck check: trying to walk but going nowhere
    const moved = U.dist(h.x, h.z, b.lx, b.lz);
    b.lx = h.x; b.lz = h.z;
    if (b.dir !== STAY && moved < 0.05) { b.stuckT += 0.15; if (b.stuckT > 0.8) { b.dir = Math.floor(Math.random() * 8); b.stuckT = 0; } }
    else b.stuckT = 0;
  }

  // ---------------- the hands, every frame ----------------
  // the cursor: dragged toward (gx, gz) no faster than `turn`, easing in as it gets close, wobbling
  function steer(h, b, dt) {
    const p = b.p, c = b.cur;
    const wa = Math.atan2(b.aimZ - h.z, b.aimX - h.x), wd = U.clamp(U.dist(h.x, h.z, b.aimX, b.aimZ), 1.5, 30);
    const da = U.angleDiff(c.a, wa);
    c.a += U.clamp(da * Math.min(1, 13 * dt), -p.turn * dt, p.turn * dt);
    c.d += U.clamp((wd - c.d) * Math.min(1, 10 * dt), -45 * dt, 45 * dt);
    b.wob += -b.wob * 4 * dt + p.aim * Math.sqrt(8 * dt) * gauss();
    const a = c.a + b.wob;
    h.aimX = h.x + Math.cos(a) * c.d; h.aimZ = h.z + Math.sin(a) * c.d;
  }
  // how far the cursor (where the aim really is) is from where it wants it
  const aimErr = (h, b, x, z) => Math.abs(U.angleDiff(Math.atan2(h.aimZ - h.z, h.aimX - h.x), Math.atan2(z - h.z, x - h.x)));
  const cursorOff = (h, x, z) => U.dist(h.aimX, h.aimZ, x, z);

  function control(h, b, dt, locked) {
    const now = G.Game.time, W = world();
    // where the cursor should go: an ultimate being aimed, a skill being aimed, else the target (led)
    let gx = null, gz = null;
    b.aiming = 0;
    if (!locked && b.ultPlan && !b.ultPlan.self && now >= b.ultPlan.at) { gx = b.ultPlan.x; gz = b.ultPlan.z; }
    else if (!locked) {
      for (let i = 1; i <= 3; i++) {
        const w = b.sk[i], going = (h.charging && h.chgSlot === i) || h.chan === i;
        if (!w || (now < w.at && !going) || (w.self && !w.face)) continue;
        gx = w.x; gz = w.z; b.aiming = i;
        break;
      }
    }
    if (gx == null) {
      const t = b.target;
      if (t && t.alive) {
        // lead a moving one, about as well as this player can
        const d = U.dist(h.x, h.z, t.x, t.z), fly = isMelee(h) ? 0 : d / Math.max(10, h.stats.projSpeed);
        const vx = t.vx || 0, vz = t.vz || 0;
        gx = t.x + vx * fly * b.p.lead; gz = t.z + vz * fly * b.p.lead;
      } else if (h.moveX || h.moveZ) { gx = h.x + h.moveX * 6; gz = h.z + h.moveZ * 6; }
      else { gx = b.aimX; gz = b.aimZ; }
    }
    b.aimX = gx; b.aimZ = gz;
    steer(h, b, dt);
    if (!h.leap) h.facing = U.dampAngle(h.facing, Math.atan2(h.aimZ - h.z, h.aimX - h.x), 22, dt);

    // feet
    const k = locked || b.lapseT > 0.5 ? STAY : b.dir;
    const ix = DIRS[k][0], iz = DIRS[k][1];
    h.moving = k !== STAY;
    h.moveX = ix; h.moveZ = iz;
    h.moveBody(dt, ix, iz);
    if (h.moving) b.st.moveT += dt;
    if (locked) {
      h.firing = false;
      if (h.charging) h.charging = false;
      if (h.chan) h.endChannel(true);
      b.hold = [false, false, false, false];
      return;
    }
    // a dash
    if (b.dashReq && h.dashCharges > 0 && h.dashT <= 0 && !h.leap) { h.startDash(b.dashReq[0], b.dashReq[1]); b.st.dashes++; }
    b.dashReq = null;
    // skills
    if (!h.leap) for (let i = 1; i <= 3; i++) useSkill(h, b, i, dt, now);
    // the ultimate
    const u = b.ultPlan;
    if (u && now >= u.at && h.ult >= 100 && h.ultT <= 0) {
      const ok = u.self || cursorOff(h, u.x, u.z) < 1.4 + 0.08 * U.dist(h.x, h.z, u.x, u.z) || now - u.at > 0.9;
      if (ok) { h.seq.us++; h.ultReq = performance.now(); if (h.auth) h.ultStart(); b.ultPlan = null; b.st.ults++; }
    }
    h.firing = b.fire && !h.charging && !h.chan && !h.leap;
  }
  function useSkill(h, b, i, dt, now) {
    const sk = h.cls.skills[i - 1], kind = sk.kind, ready = h.cd['s' + i] <= 0, w = b.sk[i], tol = b.p.tol;
    if (kind === 'charge') {
      // held while the bot wants it; let go once full and on target (or when it no longer pays)
      const want = !!w && now >= w.at;
      if (want && ready && !h.chan && (!h.charging || h.chgSlot === i)) {
        if (!h.charging) { h.charging = true; h.chgSlot = i; h.lanceCharge = 0; }
        h.lanceCharge = Math.min(1, h.lanceCharge + dt / (sk.chargeTime || 1.1));
      }
      if (h.charging && h.chgSlot === i) {
        const full = h.lanceCharge >= 1, onIt = !w || aimErr(h, b, w.x, w.z) < tol;
        if (!want || !ready || (full && onIt) || (full && now - (w.fullAt || (w.fullAt = now)) > 0.6)) {
          h.charging = false;
          if (ready && h.lanceCharge > 0.2) { h.lastLc = h.lanceCharge; h.castSkill(i, { ang: h.facing, x: h.x, z: h.z, ch: h.lanceCharge }); b.st.casts[i]++; }
          b.sk[i] = null;
        }
      }
      return;
    }
    if (kind === 'channel') {
      // started once it pays and points the right way; held while each new look says it still pays
      if (h.chan === i) {
        h.chanT += dt;
        if (!b.hold[i] || h.chanT >= (sk.maxOf ? sk.maxOf(h) : sk.max || 3)) { h.endChannel(false); b.sk[i] = null; b.hold[i] = false; }
      } else if (w && now >= w.at && ready && !h.chan && !h.charging && (w.self || aimErr(h, b, w.x, w.z) < tol * 1.5)) {
        h.startChannel(i); b.hold[i] = true; b.st.casts[i]++;
      }
      return;
    }
    if (!w || now < w.at || !ready || h.chan || h.charging) return;
    let a;
    if (kind === 'self') {
      // (a skill that springs away from, or bounds toward, where it faces: face it first)
      if (w.face && aimErr(h, b, w.x, w.z) > tol * 2 && now - w.at < 0.8) return;
      a = { ang: h.facing, x: h.x, z: h.z };
    } else if (kind === 'place') {
      if (w.feet) a = { ang: h.facing, x: w.x, z: w.z };
      else {
        // it lands where the cursor is: wait until the cursor is about there
        const R = sk.range || 20, off = cursorOff(h, w.x, w.z);
        if (off > 1.2 + 0.07 * U.dist(h.x, h.z, w.x, w.z) && now - w.at < 0.9) return;
        let x = h.aimX, z = h.aimZ;
        const d = U.dist(h.x, h.z, x, z);
        if (d > R) { x = h.x + ((x - h.x) * R) / d; z = h.z + ((z - h.z) * R) / d; }
        a = { ang: Math.atan2(z - h.z, x - h.x), x, z };
      }
    } else {
      // aim: it goes the way the cursor points
      if (!w.quick && aimErr(h, b, w.x, w.z) > tol && now - w.at < 0.9) return;
      const ang = w.quick && w.ang != null ? w.ang : Math.atan2(h.aimZ - h.z, h.aimX - h.x), R = sk.range || 14;
      a = { ang, x: h.x + Math.cos(ang) * Math.min(R, U.dist(h.x, h.z, w.x, w.z)), z: h.z + Math.sin(ang) * Math.min(R, U.dist(h.x, h.z, w.x, w.z)) };
    }
    h.castSkill(i, a);
    b.st.casts[i]++;
    b.sk[i] = null;
  }

  // ---------------- the bot's turn (hero.js calls it for a bot's hero every frame) ----------------
  AI.control = function (h, dt) {
    install();
    const b = AI.brainOf(h), Gm = G.Game;
    b.st.t += dt;
    if (b.lapseT > 0) b.lapseT -= dt;
    // nothing to do while choosing a card (a co-op bot stands still, shielded, like a person would)
    const locked = Gm.state !== 'playing' || Gm.pickPause || (Gm.mode !== 'solo' && Gm.isPicking(h));
    b.thinkT -= dt;
    if (!locked && b.thinkT <= 0) {
      const W = world();
      const iv = U.rand(b.p.think[0], b.p.think[1]);
      think(h, b, W, Math.max(dt, b.lastIv || iv));
      b.thinkT = b.lastIv = iv;
    }
    control(h, b, dt, locked);
  };

  // ---------------- cards ----------------
  const RW = { common: 1, rare: 1.45, epic: 2.2, legendary: 3.2 };
  // how much a card is worth to anyone, before taste: the strong ones up, the dull ones down
  const BASE = {
    sharp: 1.3, rapid: 1.35, precision: 1.05, swift: 0.75, vitality: 1, magnet: 0.55, wisdom: 0.7, enlarge: 0.9, armor: 0.95, firstaid: 0.85, opener: 0.9,
    multishot: 1.45, pierce: 1.1, executioner: 1.1, resolve: 0.9, barrier: 0.95, regen: 0.9, windstep: 0.8, arcane: 1.15, ignite: 1.1, frost: 0.95,
    seeker: 0.9, thorns: 0.8, hunter: 1.0, meteor: 1.1, glacial: 1.0, lance: 1.1, overcharge: 0.85, chain: 1.2, volatile: 1.1, ricochet: 1.15,
    blades: 1.05, drone: 1.0, vampire: 1.0, berserk: 0.9, blinknova: 0.8, corpse: 1.0, starheart: 1.5, echo: 1.4, phoenix: 1.25, chrono: 1.1,
    storm: 1.2, avatar: 0.95, starfall: 1.2, sweep: 1.4, reach: 1.05, flurry: 1.4, sumpower: 1.15, sumhaste: 1.15, sumtime: 1.0, sumhorde: 1.25, sumboom: 1.1,
  };
  // what each character leans on
  const TASTE = {
    necro: { sumpower: 1.3, sumhaste: 1.3, sumhorde: 1.4, lance: 1.3, meteor: 1.3 }, engineer: { sumpower: 1.3, sumhaste: 1.4, sumhorde: 1.3, rapid: 1.2 },
    cleric: { regen: 1.2, vitality: 1.2, barrier: 1.2, lance: 1.25 }, guardian: { armor: 1.4, vitality: 1.3, thorns: 1.5, resolve: 1.3 },
    berserker: { berserk: 1.4, vampire: 1.3, vitality: 1.2 }, bloodmage: { vitality: 1.3, regen: 1.3, vampire: 1.3 },
    ranger: { precision: 1.3, executioner: 1.3, pierce: 1.2 }, gunslinger: { precision: 1.2, executioner: 1.3, rapid: 1.2 },
    pyro: { ignite: 1.4, chain: 1.1 }, alchemist: { enlarge: 1.3, ignite: 1.1 }, astral: { lance: 1.3, meteor: 1.2, glacial: 1.15, arcane: 1.2 }, talisman: { rapid: 1.2, multishot: 1.2 },
  };
  function cardScore(h, d) {
    const id = d.id, lv = G.Upgrades.level(h, id);
    let v = (RW[d.rarity] || 1) * (BASE[id] || 1) * ((TASTE[h.cls.id] || {})[id] || 1);
    if (d.cls) v *= 1.3; // its own
    // the more often it has been knocked about, the more it wants to live
    if (['vitality', 'armor', 'regen', 'resolve', 'barrier', 'firstaid', 'phoenix'].includes(id)) v *= 1 + 0.6 * U.clamp(1 - hpOf(h), 0, 1);
    if (id === 'wisdom' && G.Game.wave > 8) v *= 0.6;
    v /= 1 + 0.1 * lv;
    if (id[0] === '_') v *= 0.4;
    return v;
  }
  AI.choose = function (h, cards) {
    const b = AI.brainOf(h), q = b.p.pick;
    let best = cards[0], bv = -Infinity;
    for (const d of cards) {
      const v = cardScore(h, d) * (1 + (1 - q) * U.rand(-0.9, 0.9));
      if (v > bv) { bv = v; best = d; }
    }
    return best;
  };
  // (host) bots choose their cards the way people do: a few seconds of reading, then a pick
  function pickFor(h, b) {
    const Gm = G.Game, done = h.netPr || 0, sb = h.stats.startBonus;
    const kind = done < sb ? 'S' : Gm.team.pq[done - sb] || 'L';
    const roll = kind === 'E' ? { minRarity: 'epic', legendBoost: 5 } : kind === 'R' ? { minRarity: 'rare', legendBoost: 1.6 } : {};
    let cards = G.Upgrades.roll(h, 3, roll);
    // a sharp one spends a reroll on a poor hand
    if (h.rerolls > 0 && Math.random() < b.p.pick && Math.max(...cards.map((d) => cardScore(h, d))) < 1.6) { h.rerolls--; cards = G.Upgrades.roll(h, 3, roll); }
    const d = AI.choose(h, cards);
    G.Upgrades.take(h, d);
    h.netPr = done + 1;
    (b.st.picks || (b.st.picks = [])).push(d.id);
  }
  AI.tick = function (dt) {
    const Gm = G.Game;
    if (Gm.mode === 'client' || Gm.mode === 'solo') return;
    for (const h of HS.list) {
      if (!h.bot) continue;
      const b = AI.brainOf(h);
      if (!Gm.isPicking(h)) { b.pickT = -1; continue; }
      if (b.pickT < 0) b.pickT = U.rand(1.2, 3.5) * (1.6 - b.p.pick * 0.8);
      b.pickT -= dt;
      if (b.pickT <= 0) { b.pickT = -1; pickFor(h, b); }
    }
  };

  // ---------------- the lobby ----------------
  // a class for a new bot: what the party lacks (someone up front, someone who heals), else any free one
  AI.suggestClass = function (taken) {
    const free = CL.order.filter((id) => !taken.includes(id));
    if (!free.length) return 'shard';
    const has = (ids) => taken.some((id) => ids.includes(id));
    const front = ['guardian', 'berserker', 'blademaster', 'volt', 'assassin', 'druid'], care = ['cleric', 'bard', 'alchemist'];
    let pool = free;
    if (!has(front)) pool = free.filter((id) => front.includes(id));
    else if (!has(care) && taken.length >= 2) pool = free.filter((id) => care.includes(id));
    if (!pool.length) pool = free;
    return pool[Math.floor(Math.random() * pool.length)];
  };
  AI.nameFor = function (used) {
    const free = AI.NAMES.filter((n) => !used.includes(n));
    return (free.length ? free : AI.NAMES)[Math.floor(Math.random() * (free.length || AI.NAMES.length))];
  };

  // what a bot did this run (for testing and tuning)
  AI.report = function (h) {
    const b = h.ai;
    if (!b) return null;
    const st = b.st, m = st.t / 60 || 1;
    return { t: +st.t.toFixed(1), moving: +(st.moveT / Math.max(1, st.t)).toFixed(2), turnsPerSec: +(st.turns / Math.max(1, st.t)).toFixed(2), dashesPerMin: +(st.dashes / m).toFixed(1),
      dodgePerMin: +(st.dodges / m).toFixed(1), castsPerMin: st.casts.slice(1).map((n) => +(n / m).toFixed(1)), ults: st.ults, ultIdle: +st.ultIdle.toFixed(1), lapses: st.lapses, picks: st.picks || [] };
  };
})();
