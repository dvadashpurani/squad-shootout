import test from "node:test";
import assert from "node:assert/strict";
import * as R from "../server/rules.mjs";
import { CARDS } from "../server/cards.mjs";
import { handle, roomKey, TIME } from "../server/rooms.mjs";
import { memoryStore } from "../tools/memory-store.mjs";
import { seeded } from "./helpers.mjs";

const kids = s => [...s.slots, ...s.bench].filter(c => c.academy).length, stars = s => 8 - kids(s) + s.out.length;

test("spare stars: they fill gaps, never push anyone out, and none is lost or doubled", () => {
  let shared = 0;
  for (let n = 2; n <= 8; n++) for (let s = 0; s < 150; s++) {
    const rng = seeded(s * 9 + n), order = Array.from({ length: n }, (_, i) => "p" + i), kicks = R.buildKicks(order, rng); for (const k of kicks) k.winner = rng() < 0.65 ? k.shooter : k.keeper;
    const look = () => order.map(id => R.squad(R.cardsOf(kicks, id))), was = look(), all = order.flatMap(id => R.cardsOf(kicks, id)).sort(); R.shareOut(kicks, order); const is = look();
    assert.deepEqual(order.flatMap(id => R.cardsOf(kicks, id)).sort(), all);
    is.forEach((q, i) => { assert.ok(q.rating >= was[i].rating); assert.ok(kids(q) <= kids(was[i])); assert.equal(q.manager.id, was[i].manager.id); });
    for (const { card } of R.spareStars(kicks, order)) for (const id of order) assert.ok(!R.hasRoom(kicks, id, card), "nothing useful is left over");
    if (kicks.some(k => k.given)) shared++;
  }
  assert.ok(shared > 100);
});

// A wins every star. B has nothing until the squads are shown.
async function lopsided(seed, bot = false) {
  const store = memoryStore(), s = { t: 1e12 }, rng = seeded(seed), call = (path, body) => handle("POST", "/api/" + path, body, store, { now: () => s.t, rng });
  const a = (await call("rooms", { name: "A" })).json, code = a.view.code, b = bot ? null : (await call(`rooms/${code}/join`, { name: "B" })).json;
  s.try = (p, what, extra) => call(`rooms/${code}/${what}`, { me: p.id, token: p.token, ...extra }); s.act = async (...x) => { const r = await s.try(...x); assert.equal(r.status, 200, JSON.stringify(r.json)); return r.json.view; };
  if (bot) await s.act(a, "bot");
  let v = await s.act(a, "start"); const raw = JSON.parse(await store.read(roomKey(code))); assert.ok(raw.kicks.every(k => !("given" in k)));
  while (v.phase !== "squads") {
    if (v.phase === "kick" && !v.kick.mine) { const room = await store.read(roomKey(code)), next = JSON.parse(room); for (const k of next.kicks.slice(0, next.k)) if (k.other === undefined) k.winner = a.id; await store.swap(roomKey(code), room, JSON.stringify(next)); await s.act(a, "pick", { n: v.kick.n, v: "left" }); if (b) await s.act(b, "pick", { n: v.kick.n, v: v.kick.shooter === a.id ? "right" : "left" }); }
    s.t += 500; v = await s.act(a, "sync");
  }
  return Object.assign(s, { a, b, v });
}

test("spare stars: the other player chooses, one at a time, until the squad is full", async () => {
  const g = await lopsided(5); let v = await g.act(g.b, "sync"); const my = v => v.players.find(p => p.id === g.b.id).squad;
  assert.equal(stars(v.players.find(p => p.id === g.a.id).squad), 16); assert.equal(v.spare.length, 8); assert.equal(v.until - v.startsAt, TIME.sign); assert.ok(v.spare.every(s => s.from === g.a.id && s.room.includes(g.b.id) && !s.room.includes(g.a.id)));
  const first = v.spare[3].card.id; assert.equal((await g.try(g.a, "sign", { card: first })).status, 409, "A's squad is full");
  for (const bad of [null, "3", 999, CARDS.find(c => c.pos === "MGR").id, my(v).manager.id]) assert.equal((await g.try(g.b, "sign", { card: bad })).status, 409);
  v = await g.act(g.b, "sign", { card: first }); assert.equal(stars(my(v)), 1); assert.equal((await g.try(g.b, "sign", { card: first })).status, 409, "only once");
  while (v.spare) v = await g.act(g.b, "sign", { card: v.spare.find(s => s.room.includes(g.b.id)).card.id });
  assert.ok(stars(my(v)) > 4); assert.ok(v.until - g.t <= TIME.signed, "no waiting once it's settled");
  g.t += TIME.signed + 100; v = await g.act(g.b, "sync"); assert.equal(v.phase, "cup"); assert.equal((await g.try(g.b, "sign", { card: first })).status, 409);
  const m = v.cup[0].matches[0]; assert.ok(m.teams[m.a === g.b.id ? 0 : 1].line.some(c => c.id === first) || my(v).bench.some(c => c.id === first));
});

test("spare stars: quiet players and computers are given them, and nobody waits when there's nothing to pick", async () => {
  const g = await lopsided(6); g.t += TIME.sign + 100; let v = await g.act(g.a, "sync"); assert.equal(v.phase, "cup"); assert.ok(stars(v.players.find(p => p.id === g.b.id).squad) > 4);
  const gone = await lopsided(7); await gone.act(gone.b, "leave"); v = await gone.act(gone.a, "sync"); assert.equal(v.spare, undefined); assert.ok(v.until - gone.t <= TIME.signed);
  const c = await lopsided(8, true); assert.equal(c.v.spare, undefined); assert.ok(c.v.until - c.v.startsAt <= TIME.squads); assert.ok(stars(c.v.players.find(p => p.bot).squad) > 4);
});
