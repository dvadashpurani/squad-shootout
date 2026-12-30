// Game rules with no networking: who kicks when, squads, and the simulated cup.
// Every function that needs luck takes `rng` (0 to 1), so tests can repeat a game exactly.
import { CARDS } from "./cards.mjs";

export const DIRS = ["left", "centre", "right"];
export const SLOTS = ["GK", "DEF", "MID", "FWD", "FWD"];
export const ACADEMY_BASE = 55;
export const ACADEMY_MAX = 75;
export const CALL_POINTS = { goal: 1, save: 2 }; // saves are rarer, so calling one is worth double

export const pick = (list, rng) => list[Math.floor(rng() * list.length)];
export function shuffle(list, rng) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

/* ---------- The draft ---------- */
// One entry per round. In a round every player shoots once and keeps once. The last round is for the managers.
export function roundPositions(n, rng) {
  const rest = n >= 6 ? ["MID", "DEF", "GK"] : ["FWD", "MID", "DEF", "GK"];
  if (n === 2) rest.push(pick(["MID", "DEF", "GK"], rng));
  return ["FWD", ...shuffle(rest, rng), "MGR"];
}

// Cards within a round share a position and sit next to each other in the ratings, so no one gets only easy stars.
export function buildKicks(order, rng) {
  const n = order.length, used = new Set(), seats = shuffle(order, rng), kicks = [];
  roundPositions(n, rng).forEach((pos, round) => {
    const pool = shuffle(CARDS.filter(c => c.pos === pos && !used.has(c.id)), rng).sort((a, b) => b.rating - a.rating);
    const from = Math.floor(rng() * (pool.length - n + 1));
    const cards = shuffle(pool.slice(from, from + n), rng);
    const gap = 1 + (round % (n - 1)); // who you face changes each round
    cards.forEach((c, i) => { used.add(c.id); kicks.push({ round, card: c.id, shooter: seats[i], keeper: seats[(i + gap) % n] }); });
  });
  return kicks;
}

export const isGoal = (shot, dive) => shot !== dive;

/* ---------- Squads ---------- */
export const academyRating = calls => Math.min(ACADEMY_MAX, ACADEMY_BASE + 2 * calls);

export function squad(cardIds, calls = 0) {
  const all = cardIds.map(id => CARDS[id]), managers = all.filter(c => c.pos === "MGR"), own = all.filter(c => c.pos !== "MGR").sort((a, b) => b.rating - a.rating);
  const slots = SLOTS.map(pos => {
    const i = own.findIndex(c => c.pos === pos);
    return i < 0 ? { academy: true, name: "Academy kid", shirt: "ACADEMY", pos, rating: academyRating(calls) } : own.splice(i, 1)[0];
  });
  return { slots, bench: own, managers, rating: Math.round(slots.reduce((s, c) => s + c.rating, 0) / slots.length * 10) / 10 };
}

/* ---------- The cup: a knockout, best squads seeded apart, byes for the top seeds ---------- */
export function bracket(entries, rng) { // entries: [{id, rating}]
  const seeds = shuffle(entries, rng).sort((a, b) => b.rating - a.rating).map(e => e.id);
  let line = [1];
  while (line.length < seeds.length) { const size = line.length * 2; line = line.flatMap(s => [s, size + 1 - s]); }
  return line.map(s => seeds[s - 1] ?? null);
}
export const roundName = teams => (teams <= 2 ? "Final" : teams <= 4 ? "Semi-finals" : "Quarter-finals");
