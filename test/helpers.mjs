// Shared by the test files: repeatable luck, and sample squads.
import { CARDS } from "../server/cards.mjs";
import * as M from "../server/match.mjs";
import { TIME } from "../server/rooms.mjs";

export function seeded(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32; }; }
export const T = { half: TIME.half, break: TIME.break, penKick: TIME.penKick };
const ids = (pos, ...at) => at.map(i => CARDS.filter(c => c.pos === pos)[i].id);
export const STAR6 = [...ids("GK", 3), ...ids("DEF", 5, 6), ...ids("MID", 5), ...ids("FWD", 8, 9)];
export const DEEP = [...STAR6, ...ids("DEF", 7), ...ids("MID", 6)]; // the right eight for every formation
export function team(cards, rng, plan = {}, boss = null) {
  const t = M.newTeam(boss === null ? cards : [...cards, boss], 0, { rng }), f = plan.f || t.plan.f;
  t.plan = { ...t.plan, ...plan, f }; t.plan.line = M.bestLine(t, f); t.live = t.plan; return t;
}
export const PLAIN = { f: "2-1-2", style: "possession", mind: "balanced" };
// How often A beats B, taking turns to be the home side.
export function winRate(A, B, rng, n) { let w = 0; for (let i = 0; i < n; i++) { const m = i % 2 ? M.simulate(B(), A(), rng) : M.simulate(A(), B(), rng); w += m.winner === i % 2; } return w / n; }
