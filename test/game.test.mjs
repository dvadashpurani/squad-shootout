import test from "node:test";
import assert from "node:assert/strict";
import { CARDS } from "../server/cards.mjs";
import * as R from "../server/rules.mjs";
import * as M from "../server/match.mjs";
import { handle, roomKey, TIME, EMOTES } from "../server/rooms.mjs";
import { memoryStore } from "../tools/memory-store.mjs";
import { seeded, T, STAR6, DEEP, PLAIN, team } from "./helpers.mjs";

// A pretend site: its own clock and luck, so whole games run in milliseconds.
function site(seed = 1) {
  const store = memoryStore(), s = { t: 1e12, store, rng: seeded(seed) };
  s.call = async (path, body = {}) => { const r = await handle("POST", "/api/" + path, body, store, { now: () => s.t, rng: s.rng }); return r; };
  s.ok = async (path, body) => { const r = await s.call(path, body); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json; };
  s.host = async name => { const j = await s.ok("rooms", { name }); return { me: j.id, token: j.token, code: j.view.code, view: j.view }; };
  s.join = async (code, name) => { const j = await s.ok(`rooms/${code}/join`, { name }); return { me: j.id, token: j.token, code, view: j.view }; };
  s.act = (p, action, extra) => s.ok(`rooms/${p.code}/${action}`, { me: p.me, token: p.token, ...extra }).then(j => j.view);
  s.try = (p, action, extra) => s.call(`rooms/${p.code}/${action}`, { me: p.me, token: p.token, ...extra });
  return s;
}
async function room(s, n) {
  const ps = [await s.host("P1")];
  for (let i = 2; i <= n; i++) ps.push(await s.join(ps[0].code, "P" + i));
  return ps;
}
const dirs = R.DIRS;

test("cards: unique, enough in every position for the biggest game", () => {
  assert.equal(new Set(CARDS.map(c => c.name)).size, CARDS.length);
  for (const [pos, need] of [["GK", 8], ["DEF", 10], ["MID", 9], ["FWD", 16], ["MGR", 8]]) assert.ok(CARDS.filter(c => c.pos === pos).length >= need, pos);
});

test("draft: equal kicks, no repeats, similar cards in a round, for 2 to 8 players", () => {
  for (let n = 2; n <= 8; n++) for (let s = 0; s < 200; s++) {
    const order = Array.from({ length: n }, (_, i) => "p" + i), all = R.buildKicks(order, seeded(s * 10 + n)), kicks = all.filter(k => k.other === undefined), last = all.slice(kicks.length);
    assert.equal(kicks.length, { 2: 16, 3: 24, 4: 24, 5: 30, 6: 30, 7: 35, 8: 40 }[n]); assert.ok(kicks.every(k => CARDS[k.card].pos !== "MGR"));
    if (n <= 3) for (const pos of ["GK", "DEF", "MID", "FWD"]) assert.equal(kicks.filter(k => CARDS[k.card].pos === pos).length, 2 * n, "two rounds of each position"); else assert.equal(kicks.filter(k => CARDS[k.card].pos === "GK").length, n);
    // The managers: two to a penalty, and everyone is in exactly one of them or is given one.
    const bosses = last.flatMap(k => [k.card, k.other, ...(k.spare ? [k.spare.card] : [])]); assert.equal(last.length, Math.floor(n / 2)); assert.ok(bosses.every(id => CARDS[id].pos === "MGR"));
    assert.deepEqual(last.flatMap(k => [k.shooter, k.keeper, ...(k.spare ? [k.spare.id] : [])]).sort(), [...order].sort());
    assert.equal(new Set([...kicks.map(k => k.card), ...bosses]).size, kicks.length + n);
    const rounds = Object.values(Object.groupBy ? Object.groupBy(kicks, k => k.round) : kicks.reduce((o, k) => ((o[k.round] ??= []).push(k), o), {}));
    for (const r of rounds) {
      assert.equal(new Set(r.map(k => k.shooter)).size, n); assert.equal(new Set(r.map(k => k.keeper)).size, n);
      assert.equal(new Set(r.map(k => CARDS[k.card].pos)).size, 1);
      for (const k of r) assert.notEqual(k.shooter, k.keeper);
    }
  }
});

test("squad: six start, two on the bench, gaps go to the academy", () => {
  const f = CARDS.filter(c => c.pos === "FWD"), sq = R.squad([f[5].id, f[0].id, f[9].id], 4);
  assert.deepEqual(sq.slots.map(c => c.pos), ["GK", "DEF", "DEF", "MID", "FWD", "FWD"]);
  assert.deepEqual(sq.slots.slice(4).map(c => c.id), [f[0].id, f[5].id]);
  assert.equal(sq.bench.length, 2); assert.equal(sq.bench[0].id, f[9].id); assert.ok(sq.bench[1].academy); assert.deepEqual(sq.out, []); assert.equal(sq.manager, null);
  assert.equal(sq.slots[0].rating, 63);
  // More than eight stars: the bench is still two, a spare keeper is the last choice, and whoever is left out steps in when someone can't play.
  const g = CARDS.filter(c => c.pos === "GK"), many = [...DEEP, g[0].id, f[17].id], big = R.squad(many), ids = big.out.map(c => c.id); assert.equal(big.bench.length, 2); assert.equal(big.slots[0].id, g[0].id); assert.equal(ids.length, 2); assert.ok(ids.includes(DEEP[0]));
  const t = M.newTeam(many, 0, { rng: seeded(1) }), less = M.newTeam(many, 0, { rng: seeded(1), miss: [{ id: big.bench[0].id, why: "red" }] }); assert.equal(t.ids.length, 8); assert.ok(!t.ids.some(id => ids.includes(id)));
  assert.equal(less.ids.length, 8); assert.ok(less.ids.some(id => ids.includes(id))); assert.ok(less.ids.every(id => typeof id === "number"));
  assert.equal(R.academyRating(99), 75);
});

test("bracket: every size gives a full knockout with byes for the best squads", () => {
  for (let n = 2; n <= 8; n++) {
    const b = R.bracket(Array.from({ length: n }, (_, i) => ({ id: "p" + i, rating: 90 - i })), seeded(n));
    assert.equal(b.filter(Boolean).length, n);
    for (let i = 0; i < b.length; i += 2) assert.ok(b[i] || b[i + 1]);
    if (b.length > n) assert.ok(b.indexOf("p0") >= 0 && b[b.indexOf("p0") ^ 1] === null);
  }
});

test("a match on the pitch: the ball moves in order, stays on the pitch, and goals match the score", () => {
  const rng = seeded(11);
  for (let i = 0; i < 150; i++) {
    const m = M.newMatch(M.newTeam(DEEP, 0, { auto: true, rng }), M.newTeam(STAR6, 2, { auto: true, rng }), rng), steps = [];
    for (let t = 0; m.endsAt === null; t += 700) { M.advance(m, t, T, rng, [true, true]); for (const s of m.steps) if (!steps.length || s.t > steps.at(-1).t) steps.push(s); }
    for (const [j, s] of steps.entries()) {
      assert.ok(s.x >= -2 && s.x <= 102 && s.y >= 0 && s.y <= 100, JSON.stringify(s)); assert.ok(s.p >= 0 && s.p < 6);
      if (j) { const gap = s.t - steps[j - 1].t; assert.ok(gap > 0 && gap < T.break + 6000, `gap ${gap}`); }
      assert.ok(s.t <= T.half || s.t >= T.half + T.break, "nothing happens at half-time"); assert.ok(s.t <= M.fullTime(T));
    }
    for (const side of [0, 1]) { assert.equal(steps.filter(s => s.k === "goal" && s.s === side).length, m.goals[side]); assert.equal(m.events.filter(e => e.type === "goal" && e.side === side).length, m.goals[side]); assert.ok(m.teams[side].used.length <= 2); const on = m.teams[side].live.line.filter(id => id !== null); assert.equal(new Set(on).size, 6 - m.teams[side].sent.length); assert.ok(m.teams[side].live.line[0] !== null, "always a keeper"); }
  }
});

test("full games with 2 to 8 players finish, and every card goes to the right player", async () => {
  for (let n = 2; n <= 8; n++) {
    const s = site(n), ps = await room(s, n);
    let v = await s.act(ps[0], "start"), kicks = 0, finals = 0;
    const won = {}, expect = {};
    while (v.phase !== "done") {
      if (v.phase === "kick") {
        const k = v.kick, choice = {};
        for (const p of ps) { choice[p.me] = p.me === k.shooter || p.me === k.keeper ? dirs[Math.floor(s.rng() * 3)] : "goal"; v = await s.act(p, "pick", { n: k.n, v: choice[p.me] }); }
        assert.equal(v.phase, "reveal", "resolves as soon as everyone has chosen");
        const goal = choice[k.shooter] !== choice[k.keeper], w = goal ? k.shooter : k.keeper;
        assert.equal(v.kick.result.winner, w); (expect[w] ??= []).push(k.card.id); kicks++;
        if (k.other) { const l = w === k.shooter ? k.keeper : k.shooter; (expect[l] ??= []).push(k.other.id); assert.equal(v.players.find(p => p.id === l).squad.manager.id, k.other.id, "the other player gets the other manager"); }
        if (v.kick.spare) (expect[v.kick.spare.id] ??= []).push(v.players.find(p => p.id === v.kick.spare.id).squad.manager.id);
        s.t += TIME.reveal;
      } else s.t += 1000;
      v = await s.act(ps[kicks % n], "sync");
      if (++finals > 5000) assert.fail("never finished");
    }
    const held = [];
    for (const p of v.players) { assert.equal(p.squad.slots.length, 6); assert.equal(p.squad.bench.length, 2); assert.equal(p.squad.manager.pos, "MGR", "nobody goes without a manager");
      const got = [...[...p.squad.slots, ...p.squad.bench].filter(c => !c.academy), ...p.squad.out, p.squad.manager].map(c => c.id), mine = expect[p.id] || [], out = R.squad(mine).out.map(c => c.id); held.push(...got);
      assert.ok(mine.every(id => got.includes(id) || out.includes(id)), "only stars left out of a full squad can go to someone else"); }
    assert.deepEqual(held.sort(), Object.values(expect).flat().sort(), "no card is lost or doubled");
    assert.equal(v.cup.at(-1).name, "Final"); assert.equal(v.cup.at(-1).matches[0].winner, v.champion);
    assert.equal(v.cup.reduce((a, r) => a + r.matches.length, 0), n - 1);
    v = await s.act(ps[1], "again"); assert.equal(v.phase, "lobby");
    v = await s.act(ps[0], "start"); assert.equal(v.phase, "kick"); assert.ok(v.players.every(p => p.squad.manager === null && [...p.squad.slots, ...p.squad.bench].every(c => c.academy)));
  }
});

test("secrets: nobody sees a choice early, and future match goals stay hidden", async () => {
  const s = site(3), ps = await room(s, 3);
  let v = await s.act(ps[0], "start");
  const shooter = ps.find(p => p.me === v.kick.shooter), other = ps.find(p => p.me !== v.kick.shooter);
  await s.act(shooter, "pick", { n: 1, v: "left" });
  v = await s.act(other, "sync");
  assert.equal(v.kick.result, null); assert.equal(v.kick.mine, null); assert.deepEqual(v.kick.ready, [shooter.me]);
  assert.ok(!JSON.stringify(v).includes('"left":"') && !JSON.stringify(v).includes('"mine":"left"') && !JSON.stringify(v).includes("tokenHash"));
  while (v.phase !== "cup") { s.t += 1000; v = await s.act(other, "sync"); }
  // Nothing in a match is sent more than a moment early, and nobody sees the other manager's pending plan or tired legs.
  for (let i = 0; i < 400 && v.phase === "cup"; i++) {
    const r = v.cup.at(-1), t = v.now - r.startsAt;
    for (const m of r.matches) {
      assert.ok([...m.events, ...m.steps].every(e => e.t <= t + TIME.lead)); if (!m.over) assert.equal(m.winner, null);
      assert.equal(!!m.plan, m.a === other.me || m.b === other.me); assert.ok(!JSON.stringify(m.teams).includes("energy"));
      const raw = JSON.parse(await s.store.read(roomKey(other.code))).cup.at(-1).matches.find(x => x.a === m.a); assert.ok(raw.gen <= t + TIME.lead + TIME.break + 9000, "the future isn't decided yet");
    }
    s.t += 500; v = await s.act(other, "sync");
  }
});

test("managing: changes are free before kick-off, then count from the next break in play", async () => {
  const s = site(21), ps = await room(s, 2), [a, b] = ps;
  let v = await s.act(a, "start");
  // P1 always scores and always saves, so they own every star.
  while (v.phase !== "cup") {
    if (v.phase === "kick" && !v.kick.ready.length) { const k = v.kick, mineShot = k.shooter === a.me; await s.act(a, "pick", { n: k.n, v: "left" }); await s.act(b, "pick", { n: k.n, v: mineShot ? "right" : "left" }); }
    s.t += 1000; v = await s.act(a, "sync");
  }
  const my = v => v.cup.at(-1).matches[0];
  const boss = my(v).plan.boss; assert.equal(my(v).clock, 0); assert.equal(boss.pos, "MGR"); assert.equal(my(v).plan.bench.length, 2);
  const theirs = my(await s.act(b, "sync")).plan; assert.equal(theirs.boss.pos, "MGR", "losing every penalty still brings a manager"); assert.notEqual(theirs.boss.id, boss.id);
  await s.act(a, "plan", { boss: theirs.boss.id }); assert.equal(my(await s.act(a, "sync")).plan.boss.id, boss.id, "can't take someone else's manager");
  for (const bad of [{ f: "9-0-1" }, { f: "constructor" }, { style: "__proto__" }, { mind: "x" }, { line: [1, 2, 3] }, { line: ["k0", "k0", "k1", "k0", "k1", "k1"] }, { line: [1, 2, 3, 4, 5] }, { line: "abcde" }]) assert.equal((await s.try(a, "plan", bad)).status, 400, JSON.stringify(bad));
  v = await s.act(a, "plan", { f: "2-1-2", mind: "attack", style: "press" }); assert.equal(my(v).plan.waiting, false);
  assert.deepEqual(my(v).plan.line.map(c => c.pos), ["GK", "DEF", "DEF", "MID", "FWD", "FWD"]); assert.ok(my(v).plan.line.every(c => c.own === c.pos), "the best player for each position");
  // Everyone ready: kick-off comes early.
  await s.act(a, "ready"); const slow = v.cup.at(-1).startsAt; v = await s.act(b, "ready"); assert.ok(v.cup.at(-1).startsAt < slow);
  s.t = v.cup.at(-1).startsAt + 5000; v = await s.act(a, "sync"); assert.ok(my(v).teams.some(x => x.f === "2-1-2" && x.mind === "attack" && x.style === "press"));
  const max = my(v).plan.subs, line = my(v).plan.line.map(c => c.id), on = my(v).plan.bench[0], off = my(v).plan.line[5]; assert.equal(max, 2);
  line[5] = on.id; v = await s.act(a, "plan", { line }); assert.equal(my(v).plan.waiting, true); assert.equal(my(v).plan.subs, max - 1);
  assert.ok(!my(await s.act(b, "sync")).events.some(e => e.type === "sub" && e.t <= v.now - v.cup.at(-1).startsAt), "the other manager isn't told yet");
  s.t += 9000; v = await s.act(a, "sync"); assert.equal(my(v).plan.waiting, false); assert.ok(my(v).events.some(e => e.type === "sub" && e.text.includes(on.name)));
  const back = my(v).plan.line.map(c => c.id); back[5] = off.id; assert.equal((await s.try(a, "plan", { line: back })).status, 400, "no coming back on");
  const both = my(v).plan.line.map(c => c.id); both[1] = my(v).plan.bench[0].id; v = await s.act(a, "plan", { line: both }); assert.equal(my(v).plan.subs, 0); s.t += 9000; v = await s.act(a, "sync"); assert.equal(my(v).plan.bench.length, 0, "the bench is used up");
  while (!my(v).over) { s.t += 1000; v = await s.act(a, "sync"); }
  assert.equal((await s.try(a, "plan", { mind: "defend" })).status, 409);
});

test("two players choosing at the same instant both count", async () => {
  for (let i = 0; i < 30; i++) {
    const s = site(i), ps = await room(s, 8), v = await s.act(ps[0], "start");
    await Promise.all(ps.map(p => s.act(p, "pick", { n: 1, v: p.me === v.kick.shooter ? "left" : p.me === v.kick.keeper ? "right" : "goal" })));
    const after = await s.act(ps[0], "sync");
    assert.equal(after.phase, "reveal"); assert.equal(after.kick.result.shot, "left"); assert.equal(after.kick.result.dive, "right");
    assert.equal(Object.keys(after.kick.result.calls).length, 6); assert.equal(after.players.reduce((a, p) => a + p.calls, 0), 6);
  }
});

test("someone who goes quiet or leaves doesn't block the game", async () => {
  const s = site(9), ps = await room(s, 2);
  let v = await s.act(ps[0], "start");
  s.t += TIME.pick; v = await s.act(ps[0], "sync"); assert.equal(v.phase, "reveal");
  await s.act(ps[0], "leave");
  assert.equal((await s.act(ps[1], "sync")).host, ps[1].me);
  let guard = 0; while (v.phase !== "done" && guard++ < 1000) { s.t += 1000; v = await s.act(ps[1], "sync"); }
  assert.equal(v.phase, "done"); assert.ok(v.players.find(p => p.id === ps[0].me).left);
});

test("rules are enforced", async () => {
  const s = site(4), [a, b] = await room(s, 2);
  assert.equal((await s.try(b, "start")).status, 403);
  assert.equal((await s.try(b, "bot")).status, 403);
  assert.equal((await s.call(`rooms/${a.code}/start`, { me: a.me, token: "wrong" })).status, 403);
  assert.equal((await s.call("rooms/ZZZZZ/join", { name: "x" })).status, 404);
  assert.equal((await s.call("rooms", { name: "  " })).status, 400);
  for (const bad of ["constructor", "__proto__", "nope"]) assert.equal((await s.try(a, bad)).status, 404);
  const v = await s.act(a, "start"), sh = v.kick.shooter === a.me ? a : b;
  assert.equal((await s.try(sh, "pick", { n: 1, v: "goal" })).status, 400);
  await s.act(sh, "pick", { n: 1, v: "left" });
  assert.equal((await s.try(sh, "pick", { n: 1, v: "right" })).status, 409);
  assert.equal((await s.try(sh, "pick", { n: 2, v: "right" })).status, 409);
  const late = await s.join(a.code, "Late<b>"); assert.equal(late.view.players.at(-1).name, "Lateb");
  assert.equal((await s.try(late, "pick", { n: 1, v: "goal" })).status, 403);
  const solo = await s.host("Solo"); assert.equal((await s.try(solo, "start")).status, 409);
  let w; for (let i = 0; i < 7; i++) w = await s.act(solo, "bot"); assert.equal(new Set(w.players.map(p => p.color)).size, 8);
  assert.equal((await s.try(solo, "bot")).status, 409); assert.equal((await s.call(`rooms/${solo.code}/join`, { name: "x" })).status, 409);
  assert.equal((await s.act(solo, "remove", { id: w.players[1].id })).players.length, 7);
});

test("cards and injuries: about the right number, and nobody plays on after a red", () => {
  const rng = seeded(31), N = 1200, n = { yellow: 0, red: 0, hurt: 0 };
  for (let i = 0; i < N; i++) {
    const m = M.simulate(M.newTeam(DEEP, 0, { rng }), M.newTeam(DEEP, 0, { rng }), rng, [true, true], T);
    for (const e of m.events) if (e.type in n) n[e.type]++;
    m.teams.forEach((x, side) => {
      const reds = m.events.filter(e => e.type === "red" && e.side === side); assert.equal(reds.length, x.sent.length); assert.ok(reds.length <= 2);
      for (const { id, t } of x.sent) {
        assert.ok(!x.live.line.includes(id) && !x.used.includes(id)); assert.ok(m.events.every(e => !(e.type === "goal" && e.side === side && e.card === id && e.t > t)), "no goals after a red");
        const [cards, name] = [m.events.filter(e => e.side === side && ["yellow", "red"].includes(e.type) && e.card === id), M.cardOf(x, id).name]; if (typeof id === "number") assert.equal(cards.at(-1).type, "red", name);
      }
      assert.equal(M.missing(x).length, new Set([...x.sent, ...x.hurt].map(y => y.id).filter(id => typeof id === "number")).size);
    });
  }
  console.log(`    a match has ${(n.yellow / N).toFixed(1)} yellows, ${(n.red / N).toFixed(2)} reds and ${(n.hurt / N).toFixed(2)} injuries`);
  assert.ok(n.yellow / N > 0.8 && n.yellow / N < 2.5); assert.ok(n.red / N > 0.08 && n.red / N < 0.4); assert.ok(n.hurt / N > 0.15 && n.hurt / N < 0.6);
});

test("managing after a red card: a gap you can move but not fill, and it stays secret until it happens", () => {
  const rng = seeded(40); let seen = 0;
  for (let i = 0; seen < 25; i++) {
    assert.ok(i < 2000); const m = M.newMatch(team(DEEP, rng, PLAIN), team(DEEP, rng, PLAIN), rng); let t = 0;
    while (m.endsAt === null && !m.teams[0].sent.length) M.advance(m, t += 500, T, rng);
    if (!m.teams[0].sent.length) continue;
    const x = m.teams[0], { id, t: red } = x.sent[0], view = at => M.matchView(m, at, T, { lead: 2400, mine: 0 }), ids = v => v.plan.line.map(c => (c.gone ? null : c.id)); seen++;
    M.advance(m, red + 5000, T, rng); // decided well ahead, as at 3x speed
    let v = view(red - 1); assert.ok(ids(v).includes(id)); assert.equal(v.plan.line.filter(c => c.gone).length, 0); assert.ok(!v.teams[0].line.includes(null));
    v = view(red); const now = ids(v), gap = now.indexOf(null); assert.ok(gap > 0 && !now.includes(id)); assert.equal(v.plan.line[gap].name, M.cardOf(x, id).name); assert.ok(!v.plan.bench.some(c => c.id === id));
    const spare = v.plan.bench[0].id, full = [...now]; full[gap] = spare; assert.match(M.change(m, 0, { line: full }, red), /down to 5/);
    full[gap] = id; assert.match(M.change(m, 0, { line: full }, red), /sent off/);
    const noKeeper = [...now]; [noKeeper[0], noKeeper[gap]] = [null, now[0]]; assert.match(M.change(m, 0, { line: noKeeper }, red), /in goal/);
    const other = gap === 5 ? 4 : 5, moved = [...now]; [moved[gap], moved[other]] = [moved[other], null]; assert.equal(M.change(m, 0, { line: moved }, red), null); assert.deepEqual(x.plan.line, moved);
    for (const f of Object.keys(M.SHAPES)) { assert.equal(M.change(m, 0, { f }, red), null); assert.equal(x.plan.line.filter(id => id === null).length, 1); assert.ok(x.plan.line[0] !== null); }
    // A swap made before anyone knew about the red: the new player doesn't make it five again.
    const next = M.newMatch(team(DEEP, rng, PLAIN), team(DEEP, rng, PLAIN), rng); M.advance(next, 0, T, rng); const y = next.teams[0], out = y.live.line[3], swap = y.plan.line.map(id => (id === out ? y.ids.find(id => !y.live.line.includes(id)) : id));
    y.sent.push({ id: out, t: 100 }); assert.equal(M.change(next, 0, { line: swap }, 50), null); M.advance(next, 9000, T, rng); assert.equal(y.live.line.filter(id => id !== null).length, 6 - y.sent.length); assert.equal(y.used.length, 0);
    M.advance(m, Infinity, T, rng); assert.notEqual(m.winner, null);
  }
});

test("a star who is sent off or hurt misses the next round", async () => {
  for (let seed = 60, seen = 0; seen < 4; seed++) {
    assert.ok(seed < 160); const s = site(seed), host = await s.host("P1"); for (let i = 0; i < 3; i++) await s.act(host, "bot");
    let v = await s.act(host, "start"); while (v.phase !== "cup") { s.t += 2000; v = await s.act(host, "sync"); }
    while (v.phase === "cup" && v.cup.length === 1) { s.t += 2000; v = await s.act(host, "sync"); }
    const raw = JSON.parse(await s.store.read(roomKey(host.code))), [semi, final] = raw.cup;
    for (const m of final.matches) for (const [side, id] of [m.a, m.b].entries()) {
      const was = semi.matches.find(x => x.a === id || x.b === id), out = M.missing(was.teams[was.a === id ? 0 : 1]), now = m.teams[side];
      assert.deepEqual(now.miss, out); for (const x of out) { assert.ok(!now.ids.includes(x.id)); seen++; } assert.ok(now.ids.length === 8 && now.live.line.every(x => now.ids.includes(x)));
    }
  }
});

test("speed: only the host sets it, everyone's match follows, and nothing jumps or shows early", async () => {
  const s = site(78), [a, b] = await room(s, 2); let v = await s.act(a, "start");
  assert.equal((await s.try(a, "speed", { v: 2 })).status, 409); while (v.phase !== "cup") { s.t += 1000; v = await s.act(a, "sync"); }
  const r = v => v.cup.at(-1), at = v => (v.now < r(v).clock.at ? v.now - r(v).clock.at : r(v).clock.t + (v.now - r(v).clock.at) * r(v).clock.speed);
  assert.equal((await s.try(b, "speed", { v: 2 })).status, 403); for (const bad of [0, 4, "2", null, 1.5]) assert.equal((await s.try(a, "speed", { v: bad })).status, 400);
  v = await s.act(a, "speed", { v: 2 }); assert.equal(r(v).clock.at, r(v).startsAt, "the countdown isn't sped up"); assert.ok(at(v) < 0);
  s.t = r(v).startsAt + 3000; v = await s.act(b, "sync"); assert.equal(at(v), 6000);
  v = await s.act(a, "speed", { v: 3 }); assert.equal(at(v), 6000, "no jump"); s.t += 1000; v = await s.act(a, "sync"); assert.equal(at(v), 9000);
  v = await s.act(a, "speed", { v: 1 }); s.t += 1000; v = await s.act(a, "sync"); assert.equal(at(v), 10000); v = await s.act(a, "speed", { v: 3 });
  const from = s.t; let last = 0;
  while (v.phase === "cup") {
    const m = r(v).matches[0], t = at(v); assert.ok(t >= last); last = t; assert.ok(!m.shoot, "pick a seed that has a winner: shootouts run in real time");
    assert.ok([...m.events, ...m.steps].every(e => e.t <= t + 3 * TIME.lead)); if (!m.over && t < M.fullTime(T)) assert.ok(m.steps.some(x => x.t <= t), "the page always knows where the ball is"); assert.equal(m.over, m.winner !== null);
    s.t += 400; v = await s.act(b, "sync"); assert.ok(s.t - from < 90000);
  }
  assert.ok(s.t - from < (M.fullTime(T) - 10000 + 42 * TIME.penKick) / 3 + TIME.fullTime + 1000, "a faster match ends sooner"); assert.equal(v.phase, "done");
});

test("emojis: everyone gets them for a moment, one at a time each, and only the ones on the list", async () => {
  const s = site(5), [a, b] = await room(s, 2); await s.act(a, "start");
  for (const bad of ["💩", "", null, "<b>", ["👏"]]) assert.equal((await s.try(a, "emote", { v: bad })).status, 400);
  let v = await s.act(a, "emote", { v: EMOTES[0] }); v = await s.act(b, "emote", { v: EMOTES[1] }); assert.deepEqual(v.emotes.map(e => [e.by, e.v]), [[a.me, EMOTES[0]], [b.me, EMOTES[1]]]);
  v = await s.act(a, "emote", { v: EMOTES[2] }); assert.equal(v.emotes.length, 2, "too quick"); s.t += 1000; v = await s.act(a, "emote", { v: EMOTES[2] }); assert.equal(v.emotes.length, 3); assert.equal(new Set(v.emotes.map(e => e.n)).size, 3);
  s.t += 5000; v = await s.act(b, "sync"); assert.deepEqual(v.emotes, []);
});
