// Penalties after a level match, taken by the two managers themselves. They run in real time, so a faster match speed
// doesn't leave less time to choose. When both sides are computers the match settles it alone: see match.mjs.
// Times are the server's clock. `T` holds the lengths: { penWalk, penPick, penShow, away }.
// `who` says, for each side: { auto, asleep, missed() }.
import { DIRS, isGoal, pick } from "./rules.mjs";
import { cardOf } from "./match.mjs";

const taken = (kicks, side) => kicks.filter(k => k.side === side).length;
export const score = kicks => [0, 1].map(side => kicks.filter(k => k.side === side && k.ok).length);
// Five each, stopping once a side can't be caught, then one each until someone is ahead. Returns the winning side, or null.
export function winnerOf(kicks) {
  const [a, b] = score(kicks), left = side => Math.max(0, Math.max(5, taken(kicks, 1 - side)) - taken(kicks, side));
  return a > b + left(1) ? 0 : b > a + left(0) ? 1 : null;
}
const turn = s => (s.first + s.kicks.length) % 2;
const taker = s => { const side = turn(s), list = s.order[side]; return list[taken(s.kicks, side) % list.length]; };
// at: when this part starts, either choosing or showing what happened. until: when it ends.
function aim(s, at, T, who) { s.picks = [null, null]; s.show = false; s.at = at; s.until = at + (who.some(w => w.asleep) ? T.away : T.penPick); }

export function begin(m, now, T, rng, who) {
  // The best players go first. The keeper stays in goal.
  const order = m.teams.map(team => team.live.line.slice(1).filter(id => id !== null).sort((a, b) => cardOf(team, b).rating - cardOf(team, a).rating));
  m.shoot = { first: rng() < 0.5 ? 0 : 1, order, kicks: [] }; aim(m.shoot, now + T.penWalk, T, who);
}

// Moves the shootout on if it's due. Returns true if anything changed, and sets m.winner at the end.
export function play(m, now, T, rng, who) {
  const s = m.shoot;
  if (s.show) {
    if (now < s.until) return false;
    const w = winnerOf(s.kicks);
    if (w === null) aim(s, now, T, who); else { m.winner = w; m.pens = { kicks: s.kicks, score: score(s.kicks) }; }
    return true;
  }
  let changed = false;
  who.forEach((w, side) => { if (w.auto && !s.picks[side]) { s.picks[side] = pick(DIRS, rng); changed = true; } });
  if (now < s.at || (now < s.until && s.picks.includes(null))) return changed;
  who.forEach((w, side) => { if (!s.picks[side]) { w.missed(); s.picks[side] = pick(DIRS, rng); } });
  const side = turn(s), shot = s.picks[side], dive = s.picks[1 - side];
  s.kicks.push({ side, id: taker(s), shot, dive, ok: isGoal(shot, dive) }); s.show = true; s.at = now; s.until = now + T.penShow;
  return true;
}

// Returns an error to show, or null if the choice was accepted.
export function choose(m, side, n, v, now) {
  const s = m.shoot;
  if (m.winner !== null || s.show || now < s.at || n !== s.kicks.length + 1) return [409, "Too late, that kick is over."];
  if (s.picks[side]) return [409, "You've already chosen."];
  if (!DIRS.includes(v)) return [400, "That isn't a valid choice."];
  s.picks[side] = v; return null;
}

// mine: the side this player manages, or -1. Everyone sees who has chosen, never what.
export function shootView(m, mine) {
  const s = m.shoot, last = s.show ? s.kicks.at(-1) : null, side = last ? last.side : turn(s), foe = m.teams[1 - side];
  return {
    n: s.kicks.length + (last ? 0 : 1), side, show: s.show, at: s.at, until: s.until, kicks: s.kicks.map(({ side, ok }) => ({ side, ok })),
    taker: cardOf(m.teams[side], last ? last.id : taker(s)), keeper: cardOf(foe, foe.live.line[0]),
    ready: [0, 1].filter(i => s.picks[i]), mine: mine < 0 ? null : s.picks[mine], result: last && { shot: last.shot, dive: last.dive, goal: last.ok },
  };
}
