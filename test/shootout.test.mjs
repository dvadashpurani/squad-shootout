import test from "node:test";
import assert from "node:assert/strict";
import * as P from "../server/shootout.mjs";
import { handle, roomKey, TIME } from "../server/rooms.mjs";
import { memoryStore } from "../tools/memory-store.mjs";
import { seeded } from "./helpers.mjs";

const kicks = text => [...text].map((c, i) => ({ side: i % 2, ok: c === "x" })); // x scores, o doesn't, taking turns

test("shootout: five each, stops when it's decided, then sudden death", () => {
  assert.equal(P.winnerOf([]), null);
  assert.equal(P.winnerOf(kicks("xoxox")), null, "3-0, and the other side can still get to 3");
  assert.equal(P.winnerOf(kicks("xoxoxo")), 0, "3-0 with two each to go"); assert.equal(P.winnerOf(kicks("oxoxox")), 1);
  assert.equal(P.winnerOf(kicks("xxxxxxxxxx")), null, "5-5"); assert.equal(P.winnerOf(kicks("xxxxxxxxxo")), 0);
  assert.equal(P.winnerOf(kicks("xxxxxxxxxxx")), null, "the other side gets its turn"); assert.equal(P.winnerOf(kicks("xxxxxxxxxxxo")), 0); assert.equal(P.winnerOf(kicks("xxxxxxxxxxox")), 1); assert.equal(P.winnerOf(kicks("xxxxxxxxxxoo")), null);
});

// Two people whose match has just ended level. Returns null if this one didn't.
async function level(seed, speed = 1, bot = false) {
  const store = memoryStore(), s = { t: 1e12, store }, rng = seeded(seed), call = async (path, body) => handle("POST", "/api/" + path, body, store, { now: () => s.t, rng });
  const a = (await call("rooms", { name: "A" })).json, code = a.view.code, b = bot ? null : (await call(`rooms/${code}/join`, { name: "B" })).json;
  s.try = (p, action, extra) => call(`rooms/${code}/${action}`, { me: p.id, token: p.token, ...extra }); s.act = async (p, action, extra) => { const r = await s.try(p, action, extra); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.view; };
  s.raw = async () => JSON.parse(await store.read(roomKey(code)));
  if (bot) await s.act(a, "bot");
  let v = await s.act(a, "start"); while (v.phase !== "cup") { s.t += 2000; v = await s.act(a, "sync"); }
  if (speed !== 1) v = await s.act(a, "speed", { v: speed });
  while (v.phase === "cup" && !v.cup.at(-1).matches[0].shoot && !v.cup.at(-1).matches[0].over) { s.t += 400; v = await s.act(a, "sync"); }
  const m = v.cup.at(-1).matches[0]; if (!m.shoot) return null;
  assert.equal(m.goals[0], m.goals[1]); assert.equal(m.pens.length, 0);
  return Object.assign(s, { a, b, v, m: v => v.cup.at(-1).matches[0], of: (m, side) => ((side ? m.b : m.a) === a.id ? a : b) });
}
async function games(n, ...rest) { const out = []; for (let seed = 1; out.length < n; seed++) { assert.ok(seed < 200); const g = await level(seed, ...rest); if (g) out.push(g); } return out; }

test("shootout: the players take it themselves, choices stay secret, and the result follows from them", async () => {
  const rng = seeded(3);
  for (const g of [...await games(5), ...await games(3, 3)]) { // the last three at 3x speed
    let v = g.v, m = g.m(v), n = 0; const log = [];
    assert.equal((await g.try(g.a, "pick", { n: 1, v: "left" })).status, 409, "not before the first kick is called"); assert.equal((await g.try(g.a, "plan", { mind: "attack" })).status, 409);
    g.t += TIME.penWalk;
    while (!m.over) {
      const { side } = m.shoot, shooter = g.of(m, side), keeper = g.of(m, 1 - side), [shot, dive] = [0, 0].map(() => ["left", "centre", "right"][Math.floor(rng() * 3)]); n++;
      assert.equal(m.shoot.n, n); assert.equal(m.winner, null); if (n > 1) { assert.notEqual(side, log.at(-1).side, "they take turns"); assert.equal(m.shoot.until - m.shoot.at, TIME.penPick, "the same time to choose at any speed"); }
      for (const bad of ["goal", "up", null, ["left"]]) assert.equal((await g.try(shooter, "pick", { n, v: bad })).status, 400);
      assert.equal((await g.try(shooter, "pick", { n: n + 1, v: shot })).status, 409);
      v = await g.act(shooter, "pick", { n, v: shot }); assert.equal(g.m(v).shoot.mine, shot); assert.equal((await g.try(shooter, "pick", { n, v: "left" })).status, 409, "no changing your mind");
      v = await g.act(keeper, "sync"); assert.equal(g.m(v).shoot.mine, null); assert.equal(g.m(v).shoot.result, null); assert.deepEqual(g.m(v).shoot.ready, [side]); assert.ok(!JSON.stringify(v).includes("picks") && !JSON.stringify(v).includes(`:"${shot}"`), "the keeper can't see it");
      v = await g.act(keeper, "pick", { n, v: dive }); m = g.m(v); assert.deepEqual(m.shoot.result, { shot, dive, goal: shot !== dive }); log.push({ side, ok: shot !== dive }); assert.deepEqual(m.pens, log);
      assert.equal((await g.try(keeper, "pick", { n: n + 1, v: "left" })).status, 409, "not while the last one is shown");
      g.t += TIME.penShow; v = await g.act(g.a, "sync"); m = g.m(v); assert.equal(m.over, P.winnerOf(log) !== null);
    }
    const w = P.winnerOf(log); assert.equal(m.winner, w ? m.b : m.a); assert.deepEqual(m.pens, log);
    g.t += TIME.fullTime + 100; v = await g.act(g.a, "sync"); assert.equal(v.phase, "done"); assert.equal(v.champion, m.winner); assert.deepEqual(v.cup[0].matches[0].pens, log);
  }
});

test("shootout: quiet players, computers and people who leave don't hold it up, and 3x speed doesn't rush it", async () => {
  // Nobody has chosen anything all game, so they get the short time limit, and then the game chooses for them.
  const [quiet] = await games(1, 3); let v = quiet.v, from = quiet.t, n = 0; quiet.t += TIME.penWalk; v = await quiet.act(quiet.a, "sync"); assert.equal(quiet.m(v).shoot.until - quiet.m(v).shoot.at, TIME.away);
  quiet.t += TIME.away - 100; assert.equal(quiet.m(await quiet.act(quiet.b, "sync")).shoot.result, null); quiet.t += 200; assert.ok(quiet.m(await quiet.act(quiet.b, "sync")).shoot.result);
  while (v.phase === "cup") { quiet.t += 500; v = await quiet.act(quiet.b, "sync"); assert.ok(quiet.t - from < 40 * (TIME.penPick + TIME.penShow)); } assert.equal(v.phase, "done");
  // Against a computer: it has always chosen by the time you do.
  for (const g of await games(3, 1, true)) { let m = g.m(g.v); g.t += TIME.penWalk; while (!m.over) { v = await g.act(g.a, "pick", { n: ++n, v: "left" }); assert.ok(g.m(v).shoot.result); g.t += TIME.penShow; m = g.m(await g.act(g.a, "sync")); } n = 0; }
  // Someone leaves halfway: a computer finishes for them.
  const [left] = await games(1); left.t += TIME.penWalk; await left.act(left.b, "leave"); v = await left.act(left.a, "pick", { n: 1, v: "left" }); assert.ok(left.m(v).shoot.result); while (v.phase === "cup") { left.t += 1000; v = await left.act(left.a, "sync"); } assert.equal(v.phase, "done");
});
