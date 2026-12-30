import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../server/match.mjs";
import { seeded, T, STAR5, DEEP, PLAIN, team, winRate } from "./helpers.mjs";

test("matches: believable scores, better squads win more but not always", () => {
  const rng = seeded(5), N = 1500, star = () => team(STAR5, rng, PLAIN); let goals = 0, pens = 0;
  for (let i = 0; i < N; i++) {
    const m = M.simulate(star(), star(), rng, [false, false], T); goals += m.goals[0] + m.goals[1]; pens += !!m.pens;
    if (m.pens) assert.notEqual(m.pens.score[0], m.pens.score[1]);
    assert.equal(m.winner, m.pens ? +(m.pens.score[1] > m.pens.score[0]) : +(m.goals[1] > m.goals[0]));
  }
  const even = winRate(star, star, rng, N), gap = winRate(star, () => team(STAR5.slice(1), rng, PLAIN), rng, N);
  console.log(`    equal squads ${(even * 100).toFixed(0)}%, ${(goals / N).toFixed(1)} goals a game, ${(pens / N * 100).toFixed(0)}% to penalties; full squad beats one with an academy keeper ${(gap * 100).toFixed(0)}%`);
  assert.ok(Math.abs(even - 0.5) < 0.06); assert.ok(gap > 0.6 && gap < 0.9); assert.ok(goals / N > 2 && goals / N < 4.5);
});

test("tactics: every formation is worth playing, and each style beats one and loses to one", () => {
  const rng = seeded(6), N = 700, shapes = Object.keys(M.SHAPES);
  for (const a of shapes) { let sum = 0; for (const b of shapes) if (a !== b) sum += winRate(() => team(DEEP, rng, { ...PLAIN, f: a }), () => team(DEEP, rng, { ...PLAIN, f: b }), rng, N); assert.ok(Math.abs(sum / 3 - 0.5) < 0.09, `${a}: ${sum / 3}`); }
  for (const [style, { beats }] of Object.entries(M.STYLES)) { const w = winRate(() => team(STAR5, rng, { ...PLAIN, style }), () => team(STAR5, rng, { ...PLAIN, style: beats }), rng, N * 2); assert.ok(w > 0.5 && w < 0.7, `${style} v ${beats}: ${w}`); }
});
