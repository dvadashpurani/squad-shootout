// Game rules with no networking: who kicks when, squads, and the simulated cup.
// Every function that needs luck takes `rng` (0 to 1), so tests can repeat a game exactly.
import { CARDS } from "./cards.mjs";

export const DIRS = ["left", "centre", "right"];
export const SLOTS = ["GK", "DEF", "DEF", "MID", "FWD", "FWD"];
export const BENCH = 2;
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
// One entry per round. In a round every player shoots once and keeps once. Two or three players get a full squad's
// worth of rounds: two for each position, so everyone gets four goes at a star keeper. Bigger games have fewer rounds, so
// they don't drag on.
export function roundPositions(n, rng) {
  const rest = ["FWD", "MID", "DEF", "GK"];
  if (n <= 5) rest.push("DEF");
  if (n <= 3) rest.push("MID", "GK");
  return ["FWD", ...shuffle(rest, rng)];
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
  // The managers come last, two to a penalty: the winner gets `card` and the other player gets `other`, so nobody goes
  // without. With an odd number of players, the one left over is simply given a manager (`spare`).
  const pairs = shuffle(order, rng), bosses = shuffle(CARDS.filter(c => c.pos === "MGR"), rng).map(c => c.id), round = kicks.at(-1).round + 1;
  for (let i = 0; i + 1 < n; i += 2) kicks.push({ round, card: bosses[i], other: bosses[i + 1], shooter: pairs[i], keeper: pairs[i + 1] });
  if (n % 2) kicks.at(-1).spare = { id: pairs[n - 1], card: bosses[n - 1] };
  return kicks;
}
// Every card a player has so far. `given` names the player who picked up a star its winner had no room for.
export const cardsOf = (kicks, id) => kicks.filter(k => k.winner).flatMap(k => k.given ? (k.given === id ? [k.card] : []) : [
  ...(k.winner === id ? [k.card] : k.other !== undefined && (k.shooter === id || k.keeper === id) ? [k.other] : []), ...(k.spare?.id === id ? [k.spare.card] : []),
]);

export const isGoal = (shot, dive) => shot !== dive;

/* ---------- Squads ---------- */
export const academyRating = calls => Math.min(ACADEMY_MAX, ACADEMY_BASE + 2 * calls);

// Six start and two sit on the bench. Anyone else you own is `out`: not picked, unless someone misses a match.
export function squad(cardIds, calls = 0) {
  const all = cardIds.map(id => CARDS[id]), manager = all.find(c => c.pos === "MGR") ?? null, own = all.filter(c => c.pos !== "MGR").sort((a, b) => b.rating - a.rating);
  const kid = pos => ({ academy: true, name: "Academy kid", shirt: "ACADEMY", pos, rating: academyRating(calls) });
  const slots = SLOTS.map(pos => {
    const i = own.findIndex(c => c.pos === pos);
    return i < 0 ? kid(pos) : own.splice(i, 1)[0];
  });
  own.sort((a, b) => (a.pos === "GK") - (b.pos === "GK") || b.rating - a.rating); // a spare keeper only if there's no one else
  const bench = Array.from({ length: BENCH }, (_, i) => own[i] ?? kid("ANY"));
  return { slots, bench, out: own.slice(BENCH), manager, rating: Math.round(slots.reduce((s, c) => s + c.rating, 0) / slots.length * 10) / 10 };
}

/* ---------- Stars left out of a full squad: anyone with a gap can have them ---------- */
export const spareStars = (kicks, order) => order.flatMap(id => squad(cardsOf(kicks, id)).out.map(c => ({ card: c.id, from: id })));
// There's room if the star takes an academy kid's place and pushes nobody else out.
export const hasRoom = (kicks, id, card) => { const own = cardsOf(kicks, id); return !own.includes(card) && squad([...own, card]).out.length === squad(own).out.length; };
export const give = (kicks, id, card) => { kicks.find(k => k.card === card && k.other === undefined).given = id; };
// Hands out whatever is left, one each in turn, choosing what helps each team most.
export function shareOut(kicks, order) {
  for (let moved = true; moved;) {
    moved = false;
    for (const id of order) {
      const worth = c => squad([...cardsOf(kicks, id), c]).rating * 100 + CARDS[c].rating, [best] = spareStars(kicks, order).map(s => s.card).filter(c => hasRoom(kicks, id, c)).sort((a, b) => worth(b) - worth(a));
      if (best !== undefined) { give(kicks, id, best); moved = true; }
    }
  }
}

/* ---------- The cup: a knockout, best squads seeded apart, byes for the top seeds ---------- */
export function bracket(entries, rng) { // entries: [{id, rating}]
  const seeds = shuffle(entries, rng).sort((a, b) => b.rating - a.rating).map(e => e.id);
  let line = [1];
  while (line.length < seeds.length) { const size = line.length * 2; line = line.flatMap(s => [s, size + 1 - s]); }
  return line.map(s => seeds[s - 1] ?? null);
}
export const roundName = teams => (teams <= 2 ? "Final" : teams <= 4 ? "Semi-finals" : "Quarter-finals");
