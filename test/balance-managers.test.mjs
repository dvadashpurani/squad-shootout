import test from "node:test";
import assert from "node:assert/strict";
import { CARDS } from "../server/cards.mjs";
import { seeded, DEEP, PLAIN, team, winRate } from "./helpers.mjs";

test("managers: having one helps, and none is far better than the rest", () => {
  const rng = seeded(8), all = CARDS.filter(c => c.pos === "MGR"), rates = [];
  for (const b of all) {
    const me = () => team(DEEP, rng, {}, b.id), foe = () => team(DEEP, rng, {}, all[Math.floor(rng() * all.length)].id), w = winRate(me, foe, rng, 700); rates.push([b.name, Math.round(w * 100)]);
    assert.ok(w > 0.38 && w < 0.62, `${b.name}: ${w}`);
  }
  console.log("    " + rates.map(r => r.join(" ")).join("%, ") + "%");
  assert.ok(winRate(() => team(DEEP, rng, {}, all[5].id), () => team(DEEP, rng, PLAIN), rng, 1000) > 0.53);
});
