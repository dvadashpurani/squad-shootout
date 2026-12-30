// The live five-a-side match, and what a manager can change during it.
// A match is made one passage of play at a time: a few passes, then a shot or a lost ball. Each passage uses the
// line-ups and tactics at that moment, so a change counts from the next one. Nothing further ahead exists yet.
// Times are milliseconds since kick-off. `T` holds the lengths: { half, break, penKick }.
import { CARDS } from "./cards.mjs";
import { academyRating, pick } from "./rules.mjs";

/* ---------- Tactics: change these numbers to rebalance the game, then run npm test ---------- */
// at: where each player stands, as [distance from own goal, distance across], both 0 to 100.
export const SHAPES = {
  "1-1-2": { slots: ["GK", "DEF", "MID", "FWD", "FWD"], at: [[4, 50], [25, 50], [46, 50], [70, 27], [70, 73]], att: 4, def: -4, mid: 0 },
  "1-2-1": { slots: ["GK", "DEF", "MID", "MID", "FWD"], at: [[4, 50], [25, 50], [48, 24], [48, 76], [72, 50]], att: -2, def: -2, mid: 7 },
  "2-1-1": { slots: ["GK", "DEF", "DEF", "MID", "FWD"], at: [[4, 50], [25, 27], [25, 73], [47, 50], [71, 50]], att: -5, def: 5, mid: 0 },
  "2-0-2": { slots: ["GK", "DEF", "DEF", "FWD", "FWD"], at: [[4, 50], [27, 27], [27, 73], [66, 30], [66, 70]], att: 5, def: 5, mid: -12 },
};
export const STYLES = {
  press: { beats: "possession", mid: 7, tire: 1.45, passes: 1 },
  possession: { beats: "counter", mid: 3, tire: 0.85, passes: 2 },
  counter: { beats: "press", mid: 0, tire: 1, passes: 0 },
};
export const MINDS = { defend: { att: -8, def: 8, tire: 0.9 }, balanced: { att: 0, def: 0, tire: 1 }, attack: { att: 8, def: -8, tire: 1.15 } };
export const SUBS = 3;
const STYLE_EDGE = 3;   // rating points gained by the style that beats the other one
const TIRE = 0.32;      // energy lost per match minute, out of 100
const TIRED = 0.22;     // rating points lost per point of energy
const SHOT = 0.5, GOAL = 0.235, SPREAD = 76; // chance of a shot per passage, of scoring it, and how much ratings matter
const WEIGHT = { att: { GK: 0, DEF: 0.1, MID: 0.26, FWD: 0.32 }, def: { GK: 0.42, DEF: 0.32, MID: 0.17, FWD: 0.05 }, mid: { GK: 0.05, DEF: 0.2, MID: 0.6, FWD: 0.15 } };
const SHOOTS = { GK: 0, DEF: 0.1, MID: 0.24, FWD: 0.36 }, WINS = { GK: 0, DEF: 0.5, MID: 0.35, FWD: 0.15 }, FREE = { GK: 0, DEF: 0.25, MID: 0.5, FWD: 0.25 };
// Fouls and injuries. FOUL: how many lost balls are really a foul. Then the chance that a foul is a red, a yellow, or hurts someone.
// STRAIN: the chance that a tired player pulls up when they lose the ball.
const FOUL = 0.3, RED = 0.035, YELLOW = 0.42, HARM = 0.09, STRAIN = 0.03;
const HURT = 20, GAP = 40; // rating points lost by a hurt player, and what an empty place counts as after a red card
const MOST_REDS = 2;       // per team, so there is always someone to pass to

/* ---------- Teams ---------- */
const LINE = ["DEF", "MID", "FWD"];
export const cardOf = (team, id) => (typeof id === "number" ? CARDS[id] : { id, academy: true, name: "Academy kid", shirt: "ACADEMY", rating: team.kid });
// A star out of position loses rating: a lot next door, more further away, most of all in goal. Academy kids play anywhere.
export function ratingAt(c, pos) {
  if (c.academy || c.pos === pos) return c.rating;
  if (c.pos === "GK" || pos === "GK") return c.rating - 38;
  return c.rating - (Math.abs(LINE.indexOf(c.pos) - LINE.indexOf(pos)) === 1 ? 18 : 27);
}
// The manager's bonus counts only while the team plays the way they like.
const NONE = {};
const boostOf = plan => (plan.boss === null ? NONE : CARDS[plan.boss].boost);
export const suits = plan => { const b = boostOf(plan); return b !== NONE && (!b.style || b.style === plan.style) && (!b.mind || b.mind === plan.mind) && (!b.f || b.f === plan.f); };
const boost = team => (suits(team.live) ? boostOf(team.live) : NONE);
const subsLeft = team => SUBS + (boostOf(team.plan).supersub ? 1 : 0) - team.used.length;
// flexible: the manager shrinks the loss for playing out of position. supersub: players who came on get a lift.
export function rated(team, id, pos) {
  const c = cardOf(team, id), b = boostOf(team.plan);
  return Math.round(c.rating - (c.rating - ratingAt(c, pos)) * (b.flexible ?? 1) + (b.supersub && team.fresh.includes(id) ? b.supersub : 0));
}
const has = (list, id) => list.some(x => x.id === id); // booked, hurt and sent are lists of { id, t }
const level = (team, id, pos) => (id === null ? GAP : rated(team, id, pos) - (100 - team.energy[id]) * TIRED - (has(team.hurt, id) ? HURT : 0));

export function bestLine(team, f, ids = team.ids) {
  const left = [...ids], { slots } = SHAPES[f], line = Array(5).fill(null);
  const take = (i, ok) => {
    const best = left.filter(ok).sort((a, b) => rated(team, b, slots[i]) - rated(team, a, slots[i]))[0];
    if (best !== undefined) { line[i] = best; left.splice(left.indexOf(best), 1); }
  };
  slots.forEach((pos, i) => take(i, id => cardOf(team, id).pos === pos)); // everyone in their own position first
  slots.forEach((pos, i) => { if (line[i] === null) take(i, () => true); });
  return line;
}
// The same players, moved around to suit a new formation. A gap left by a red card is null, and never in goal.
function arrange(team, ids, f) {
  const { slots } = SHAPES[f]; let best = null, top = -1;
  const go = (line, left) => {
    if (!left.length) { const sum = line.reduce((s, id, i) => s + (id === null ? (i ? 0 : -999) : rated(team, id, slots[i])), 0); if (sum > top) { top = sum; best = line; } return; }
    left.forEach((id, i) => go([...line, id], left.filter((_, j) => j !== i)));
  };
  go([], ids);
  return best;
}
// Takes players who have been sent off out of a line-up. If the manager had already swapped one of them, that change is off.
function without(team, line, sent) {
  const l = line.map(id => (sent.includes(id) ? null : id)), last = ok => l.findLastIndex((id, i) => i && id !== null && ok(id));
  while (l.filter(id => id === null).length < sent.length) { const i = last(id => !team.live.line.includes(id)); l[i < 0 ? last(() => true) : i] = null; }
  if (l[0] === null) { const i = l.reduce((a, id, i) => (id !== null && (a < 0 || rated(team, id, "GK") > rated(team, l[a], "GK")) ? i : a), -1); [l[0], l[i]] = [l[i], null]; }
  return l;
}
const lineTotal = (team, line, f) => line.reduce((s, id, i) => s + rated(team, id, SHAPES[f].slots[i]), 0);

// plan is what the manager wants; live is what's on the pitch. They meet at the next break in play.
// miss: stars who can't play this match, as { id, why: "red" or "hurt" }.
export function newTeam(cardIds, calls, { plan = null, auto = false, rng, miss = [] } = {}) {
  const bosses = cardIds.filter(id => CARDS[id].pos === "MGR"), own = cardIds.filter(id => !bosses.includes(id) && !has(miss, id)), kids = Math.max(2, 8 - own.length);
  const team = { ids: [...own, ...Array.from({ length: kids }, (_, i) => "k" + i)], bosses, kid: academyRating(calls), energy: {}, used: [], fresh: [], past: [], booked: [], hurt: [], sent: [], miss };
  for (const id of team.ids) team.energy[id] = 100;
  if (plan) { team.plan = { ...plan }; if (!plan.line.every(id => team.ids.includes(id))) team.plan.line = bestLine(team, plan.f); }
  else {
    const boss = bosses.length ? pick(bosses, rng) : null, b = boostOf({ boss }), p = team.plan = { boss, style: b.style || pick(Object.keys(STYLES), rng), mind: b.mind || "balanced" };
    p.f = b.f || (auto ? Object.keys(SHAPES).map(k => ({ k, n: lineTotal(team, bestLine(team, k), k) + rng() * 8 })).sort((a, b) => b.n - a.n)[0].k : "1-1-2");
    p.line = bestLine(team, p.f);
  }
  team.live = team.plan;
  return team;
}

export function quality(team, other, late = false) {
  const { f, line, style, mind } = team.live, shape = SHAPES[f], edge = STYLES[style].beats === other.live.style ? STYLE_EDGE : 0, b = boost(team);
  const mix = part => { let sum = 0, w = 0; shape.slots.forEach((pos, i) => { const k = WEIGHT[part][pos]; sum += k * level(team, line[i], pos); w += k; }); return sum / w; };
  return {
    att: mix("att") + shape.att + MINDS[mind].att + edge + (b.att || 0) + (late && b.late || 0), def: mix("def") + shape.def + MINDS[mind].def + edge + (b.def || 0),
    mid: mix("mid") + shape.mid + STYLES[style].mid + (b.mid || 0),
  };
}

/* ---------- The manager's choices ---------- */
// Returns an error to show, or null if the change was accepted. t: time since kick-off.
export function change(m, side, body, t = 0) {
  const team = m.teams[side], live = m.gen > 0, plan = { ...team.plan }, gone = team.sent.filter(x => x.t <= t).map(x => x.id);
  plan.line = without(team, plan.line, gone);
  if (body.boss !== undefined) {
    if (live) return "You can only change manager before kick-off.";
    if (!team.bosses.includes(body.boss)) return "That manager isn't yours.";
    const b = CARDS[plan.boss = body.boss].boost; // a new manager brings their own way of playing
    team.plan = plan; plan.style = b.style || plan.style; plan.mind = b.mind || "balanced"; plan.f = b.f || plan.f; plan.line = bestLine(team, plan.f);
  }
  if (body.f !== undefined) {
    if (!Object.hasOwn(SHAPES, String(body.f))) return "That isn't a formation.";
    plan.f = String(body.f); plan.line = live ? arrange(team, plan.line, plan.f) : bestLine(team, plan.f);
  }
  if (body.style !== undefined) { if (!Object.hasOwn(STYLES, String(body.style))) return "That isn't a style."; plan.style = String(body.style); }
  if (body.mind !== undefined) { if (!Object.hasOwn(MINDS, String(body.mind))) return "That isn't a tactic."; plan.mind = String(body.mind); }
  if (body.line !== undefined) {
    const l = body.line;
    const ids = Array.isArray(l) ? l.filter(id => id !== null) : [], room = 5 - gone.length;
    if (!Array.isArray(l) || l.length !== 5 || new Set(ids).size !== ids.length || ids.length < room || !ids.every(id => team.ids.includes(id))) return "That isn't a valid line-up.";
    if (ids.some(id => gone.includes(id))) return "That player has been sent off.";
    if (ids.length > room) return `You're down to ${room} players.`;
    if (l[0] === null) return "Someone has to go in goal.";
    if (ids.some(id => team.used.includes(id))) return "A player who has gone off can't come back on.";
    if (live && ids.filter(id => !team.live.line.includes(id)).length > subsLeft(team)) return "You have no substitutions left.";
    plan.line = [...l];
  }
  team.plan = plan;
  return null;
}
const STYLE_NAME = { press: "a high press", possession: "possession football", counter: "counter attacks" }, MIND_NAME = { defend: "defending deeper", balanced: "a balanced approach", attack: "all-out attack" };
export const shapeName = f => (f === "2-0-2" ? "2-2" : f);

function applyPlans(m, t, T) {
  m.teams.forEach((team, side) => {
    if (team.sent.length) team.plan = { ...team.plan, line: without(team, team.plan.line, team.sent.map(x => x.id)) };
    const was = team.live, plan = team.plan;
    if (was === plan || JSON.stringify(was) === JSON.stringify(plan)) return;
    team.live = plan;
    if (t === 0) return; // before kick-off, changes are free and nobody is told
    team.past = [...team.past.filter(x => x.to > t - KEEP), { ...was, to: t }]; // pages show the old line-up until their clock gets here
    const on = plan.line.filter(id => id !== null && !was.line.includes(id)), off = was.line.filter(id => id !== null && !plan.line.includes(id) && !has(team.sent, id));
    on.forEach((id, i) => { team.used.push(off[i]); team.fresh.push(id); m.events.push({ t, m: minute(t, T), side, type: "sub", card: typeof id === "number" ? id : null, p: plan.line.indexOf(id), text: `${cardOf(team, id).name.replace("Academy", "An academy")} comes on for ${cardOf(team, off[i]).name.replace("Academy", "an academy")}.` }); });
    const news = [plan.f !== was.f && `a ${shapeName(plan.f)}`, plan.style !== was.style && STYLE_NAME[plan.style], plan.mind !== was.mind && MIND_NAME[plan.mind]].filter(Boolean);
    if (news.length) m.events.push({ t, m: minute(t, T), side, type: "plan", text: `Tactical change: ${news.join(" and ")}.` });
  });
}

// The computer's manager. It reacts to the score, the other team's style and tired legs, but not perfectly.
function autoManage(m, side, t, T, rng) {
  const team = m.teams[side], foe = m.teams[1 - side], min = minute(t, T), lead = m.goals[side] - m.goals[1 - side], plan = { ...team.plan };
  const own = boostOf(plan);
  plan.mind = min >= 60 && lead < 0 ? "attack" : own.mind || (min >= 70 && lead === 1 ? "defend" : "balanced");
  if (!own.style && STYLES[foe.live.style].beats === plan.style && rng() < 0.12) plan.style = Object.keys(STYLES).find(s => STYLES[s].beats === foe.live.style);
  const hurt = plan.line.some(id => has(team.hurt, id));
  if (subsLeft(team) > 0 && (hurt || (min >= 50 && rng() < 0.2))) {
    const slots = SHAPES[plan.f].slots, bench = team.ids.filter(id => !plan.line.includes(id) && !team.used.includes(id) && !has(team.sent, id)); let best = { gain: hurt ? 0 : 1.5 };
    plan.line.forEach((out, i) => out !== null && (!hurt || has(team.hurt, out)) && bench.forEach(id => { const gain = level(team, id, slots[i]) - level(team, out, slots[i]); if (gain > best.gain) best = { gain, i, id }; }));
    if (best.id !== undefined) { plan.line = [...plan.line]; plan.line[best.i] = best.id; }
  }
  team.plan = plan;
}

/* ---------- Playing the match ---------- */
export const fullTime = T => 2 * T.half + T.break;
export const minute = (t, T) => Math.max(0, Math.min(90, Math.floor(t <= T.half ? t / T.half * 45 : t < T.half + T.break ? 45 : 45 + (t - T.half - T.break) / T.half * 45)));

const GOAL_LINES = [
  w => `${w} smashes it into the top corner!`, w => `${w} slots it home.`, w => `${w} rises highest and heads it in!`,
  w => `${w} curls one into the far corner!`, w => `${w} finds the net from close range.`, w => `${w} beats the keeper at the near post!`,
];
const KID_LINES = [() => "The academy kid scores! Scenes!", () => "Who IS that? The academy kid buries it!"];
const SAVE_LINES = [(g, w) => `${g} tips ${w}'s shot round the post.`, (g, w) => `Huge save by ${g} to deny ${w}.`, (g, w) => `${w} is through, but ${g} stands tall.`];
const MISS_LINES = [w => `${w} fires just wide.`, w => `${w} drags it past the post.`, w => `So close! ${w} misses by inches.`];
const cap = s => s[0].toUpperCase() + s.slice(1);
const YELLOW_LINES = [(b, w) => `${b} is booked for a late tackle on ${w}.`, (b, w) => `${b} pulls ${w} back and goes into the book.`, (b, w) => `Yellow card for ${b} after clipping ${w}.`];
const RED_LINES = [(b, w) => `Red card! ${cap(b)} is off for a wild tackle on ${w}.`, (b, w) => `Straight red! ${cap(b)} goes right through ${w}.`];
const HURT_LINES = [w => `${w} is hurt and can't run it off.`, w => `${w} stays down. That looks sore.`], STRAIN_LINES = [w => `${w} pulls up holding a hamstring.`, w => `${w} goes down with cramp.`];
const KEEP = 14000; // how much of the past to store, in match time: enough for a page watching at 3x speed

export const newMatch = (teamA, teamB, rng) => ({ teams: [teamA, teamB], gen: 0, last: 0, next: { side: rng() < 0.5 ? 0 : 1, from: "kick" }, steps: [], events: [], goals: [0, 0], pens: null, winner: null, endsAt: null });

// Picks a place on the pitch by position, skipping gaps.
function weighted(team, table, rng, not = -1) {
  const w = SHAPES[team.live.f].slots.map((pos, i) => (i === not || team.live.line[i] === null ? 0 : table[pos])); let r = rng() * w.reduce((a, b) => a + b);
  for (let i = 0; i < w.length; i++) { r -= w[i]; if (w[i] && r <= 0) return i; }
  return w.lastIndexOf(Math.max(...w));
}

function passage(m, T, rng, auto) {
  const t0 = m.gen, half = t0 < T.half + T.break ? 1 : 2, end = half === 1 ? T.half : fullTime(T);
  if (end - t0 < 2100) return whistle(m, half, T, rng);
  m.teams.forEach((team, side) => {
    const rate = TIRE * STYLES[team.live.style].tire * MINDS[team.live.mind].tire * (boost(team).tire ?? 1) * (Math.min(t0, end) - m.last) / T.half * 45;
    team.live.line.forEach((id, i) => { if (id !== null) team.energy[id] = Math.max(25, Math.round((team.energy[id] - Math.max(0, rate) * (i ? 1 : 0.3)) * 10) / 10); }); // keepers hardly tire
    if (auto[side]) autoManage(m, side, t0, T, rng);
  });
  m.last = t0;
  applyPlans(m, t0, T);
  m.steps = m.steps.slice(Math.max(0, m.steps.findLastIndex(s => s.t <= t0 - KEEP)));

  const s = m.next.side, o = 1 - s, team = m.teams[s], foe = m.teams[o], a = quality(team, foe, minute(t0, T) >= 70 && m.goals[s] <= m.goals[o]), d = quality(foe, team), b = boost(team), corner = m.next.from === "corner";
  const edge = (a.att - d.def) / SPREAD, shot = rng() < Math.min(0.88, SHOT * (corner ? 1.3 : 1) * Math.exp(edge + (a.mid - d.mid) / 130)), goal = shot && rng() < Math.min(0.72, GOAL * Math.exp(edge));
  const { at } = SHAPES[team.live.f];
  // The server thinks from the attacking team's side; the pitch runs from side 0's goal (x 0) to side 1's (x 100).
  const put = (t, side, p, u, v, k, more) => { const [x, y] = s === 0 ? [u, v] : [100 - u, 100 - v]; m.steps.push({ t: Math.round(t), s: side, p, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, k, ...more }); };

  const { from } = m.next, free = from === "free";
  let p = from === "kick" ? 4 : from === "keeper" ? 0 : corner ? weighted(team, { GK: 0, DEF: 0.2, MID: 1, FWD: 0.2 }, rng) : free ? weighted(team, FREE, rng) : m.next.p, t = t0 + 60;
  if (team.live.line[p] === null) p = weighted(team, SHOOTS, rng);
  const u0 = from === "kick" ? 50 : from === "keeper" ? 6 : corner ? 99 : m.next.u, v0 = from === "win" || free ? m.next.v : corner ? (rng() < 0.5 ? 1 : 99) : 50;
  put(t, s, p, u0, v0, from === "kick" || free ? from : corner ? "corner" : "ball");
  if (corner) t += 350;
  const last = shot ? weighted(team, SHOOTS, rng, corner ? p : -1) : weighted(team, { GK: 0, DEF: 0.2, MID: 0.4, FWD: 0.4 }, rng);
  const uEnd = shot ? 79 + rng() * 11 : Math.max(u0 + 4, 48 + rng() * 32), room = Math.floor((end - t0 - 1500) / 860);
  let n = corner ? 1 : Math.max(1, Math.min(room, 1 + STYLES[team.live.style].passes + (b.passes || 0) + Math.floor(rng() * 2)));
  const chain = []; for (let i = n - 1, next = last; i > 0; i--) { next = weighted(team, { GK: 0, DEF: 0.3, MID: 0.4, FWD: 0.3 }, rng, next); chain.unshift(next); }
  chain.push(last);
  if (chain[0] === p) { if (chain.length > 1) chain.shift(); else chain.unshift(weighted(team, { GK: 0, DEF: 0.3, MID: 0.4, FWD: 0.3 }, rng, p)); } // nobody passes to themselves
  n = Math.min(chain.length, Math.max(1, room)); chain.splice(0, chain.length - n);
  let u = u0, v = v0;
  chain.forEach((who, i) => {
    const far = (i + 1) / n, nu = Math.min(91, u0 + (uEnd - u0) * far + (i + 1 < n ? (rng() - 0.5) * 12 : 0));
    const nv = i + 1 === n && shot ? 30 + rng() * 40 : Math.min(92, Math.max(8, at[who][1] + (rng() - 0.5) * 30));
    t += 540 + Math.min(260, Math.hypot(nu - u, nv - v) * 5); u = nu; v = nv; p = who;
    put(t, s, p, u, v, "ball");
  });

  const flag = rng() < 0.15 + (b.corner || 0); // a near miss that goes out for a corner
  const who = cardOf(team, team.live.line[p]), gk = cardOf(foe, foe.live.line[0]), named = c => (c.academy ? "the academy kid" : c.name);
  const event = (type, text, side = s, c = who, slot = p) => m.events.push({ t: Math.round(t), m: Math.max(1, minute(t, T)), side, type, card: c.academy ? null : c.id, p: slot, text: cap(text) });
  if (goal) {
    t += 700; put(t, s, p, 100, 45 + rng() * 10, "goal"); m.goals[s]++;
    event("goal", who.academy ? pick(KID_LINES, rng)() : pick(GOAL_LINES, rng)(who.name));
    m.gen = Math.min(end, t + 2300); m.next = { side: o, from: "kick" };
  } else if (shot && rng() < 0.62) {
    t += 700; put(t, o, 0, 97, 45 + rng() * 10, "save"); event("save", pick(SAVE_LINES, rng)(named(gk), named(who)));
    m.gen = Math.min(end, t + 750); m.next = flag ? { side: s, from: "corner" } : { side: o, from: "keeper" };
  } else if (shot) {
    t += 700; put(t, s, p, 101, rng() < 0.5 ? 36 + rng() * 5 : 59 + rng() * 5, "miss"); event("miss", pick(MISS_LINES, rng)(named(who)));
    m.gen = Math.min(end, t + 750); m.next = flag ? { side: s, from: "corner" } : { side: o, from: "keeper" };
  } else if (rng() < FOUL * (foe.live.style === "press" ? 1.2 : 1)) {
    // A foul. The game stops, someone may see a card or need a sub, and the same team starts again from there.
    const by = weighted(foe, WINS, rng), id = foe.live.line[by], bad = cardOf(foe, id), dice = rng(), second = has(foe.booked, id); let pause = 1500;
    t += 480; u = Math.min(90, u + 4); put(t, s, p, u, v, "foul", { by });
    if (foe.sent.length < MOST_REDS && dice < RED + (second ? YELLOW * 0.6 : 0)) {
      event("red", dice < RED ? pick(RED_LINES, rng)(named(bad), named(who)) : `A second yellow for ${named(bad)}, and that means red!`, o, bad, by);
      foe.sent.push({ id, t: Math.round(t) }); pause = 3000;
    } else if (!second && dice < RED + YELLOW) { event("yellow", pick(YELLOW_LINES, rng)(named(bad), named(who)), o, bad, by); foe.booked.push({ id, t: Math.round(t) }); pause = 2300; }
    if (!has(team.hurt, who.id) && rng() < HARM) { t += 900; event("hurt", pick(HURT_LINES, rng)(named(who))); team.hurt.push({ id: who.id, t: Math.round(t) }); pause = Math.max(pause, 2300); }
    m.gen = Math.min(end, t + pause); m.next = { side: s, from: "free", u, v };
  } else if (team.energy[who.id] < 60 && !has(team.hurt, who.id) && rng() < STRAIN) {
    t += 480; put(t, s, p, u, v, "foul"); event("hurt", pick(STRAIN_LINES, rng)(named(who))); team.hurt.push({ id: who.id, t: Math.round(t) });
    m.gen = Math.min(end, t + 2300); m.next = { side: s, from: "free", u, v };
  } else {
    // Lost it. The other team starts from there, unless the first team's midfield wins it straight back.
    const thief = weighted(foe, WINS, rng), back = rng() < Math.min(0.45, Math.max(0.05, 0.2 + (b.winback || 0) + (a.mid - d.mid) / 90));
    t += 480; u = Math.min(90, u + 5); v = Math.min(92, Math.max(8, v + (rng() - 0.5) * 12)); put(t, o, thief, u, v, "cut");
    if (back) { const w = weighted(team, WINS, rng); t += 480; put(t, s, w, u - 5, v, "cut"); m.next = { side: s, from: "win", p: w, u: u - 5, v }; }
    else m.next = { side: o, from: "win", p: thief, u: 100 - u, v: 100 - v };
    m.gen = Math.min(end, t + 160);
  }
}

function whistle(m, half, T, rng) {
  if (half === 1) {
    m.gen = m.last = T.half + T.break; m.next = { side: 1 - (m.first ?? 0), from: "kick" };
    for (const team of m.teams) for (const id of team.ids) team.energy[id] = Math.min(100, team.energy[id] + 6); // a breather at half-time
    return;
  }
  m.gen = m.endsAt = fullTime(T);
  for (const team of m.teams) if (team.live.line.some(id => has(team.sent, id))) { // sent off in the last move: gone before any penalties
    team.past.push({ ...team.live, to: m.gen }); team.live = team.plan = { ...team.live, line: without(team, team.live.line, team.sent.map(x => x.id)) };
  }
  if (m.goals[0] === m.goals[1]) { m.pens = shootout(m.teams, rng); m.endsAt += (m.pens.kicks.length + 1) * T.penKick; }
  const [a, b] = m.pens ? m.pens.score : m.goals; m.winner = a > b ? 0 : 1;
}

// Makes everything due up to time `upto`. Returns true if the match changed.
export function advance(m, upto, T, rng, auto = [false, false]) {
  let changed = false;
  while (m.endsAt === null && m.gen <= upto) { if (m.gen === 0) m.first = m.next.side; passage(m, T, rng, auto); changed = true; }
  return changed;
}

function shootout(teams, rng) {
  const kicks = [], score = [0, 0], taken = [0, 0], top = team => Math.max(...team.live.line.slice(1).filter(id => id !== null).map(id => cardOf(team, id).rating));
  const chance = side => 0.76 + (top(teams[side]) - rated(teams[1 - side], teams[1 - side].live.line[0], "GK")) / 250;
  for (let i = 0; i < 40; i++) {
    const side = i % 2, ok = rng() < chance(side);
    kicks.push({ side, ok }); taken[side]++; if (ok) score[side]++;
    const left = s => Math.max(0, 5 - taken[s]);
    if (i < 10 && (score[0] > score[1] + left(1) || score[1] > score[0] + left(0))) break;
    if (i >= 9 && side === 1 && score[0] !== score[1]) break;
  }
  if (score[0] === score[1]) { const side = rng() < 0.5 ? 0 : 1; kicks.push({ side, ok: true }); score[side]++; }
  return { kicks, score };
}

/* ---------- What a player may see ---------- */
// t: time since kick-off. lead: how far ahead the page may load, so movement stays smooth between polls.
export function matchView(m, t, T, { lead = 0, mine = -1, brief = false } = {}) {
  const over = m.endsAt !== null && t >= m.endsAt, seen = m.events.filter(e => e.t <= t);
  const kicks = m.pens && t >= fullTime(T) ? m.pens.kicks.slice(0, Math.max(0, Math.floor((t - fullTime(T)) / T.penKick))) : null;
  const v = { clock: minute(t, T), over, winner: over ? m.winner : null, goals: [0, 1].map(s => seen.filter(e => e.type === "goal" && e.side === s).length), pens: kicks };
  if (brief) return v;
  const from = m.steps.findLastIndex(s => s.t <= t - 3000), known = (list, id) => list.some(x => x.id === id && x.t <= t);
  v.events = m.events.filter(e => e.t <= t + lead);
  v.steps = m.steps.filter((s, i) => i >= from && s.t <= t + lead);
  v.teams = m.teams.map(team => {
    const live = team.past.find(x => t < x.to) || team.live, { slots, at } = SHAPES[live.f];
    return { f: live.f, style: live.style, mind: live.mind, boss: live.boss === null ? null : CARDS[live.boss], suits: suits(live), at, line: live.line.map((id, i) => { if (id === null) return null; const c = cardOf(team, id); return { ...c, pos: slots[i], rating: rated(team, id, slots[i]), card: { pos: c.pos, rating: c.rating }, booked: known(team.booked, id), hurt: known(team.hurt, id) }; }) };
  });
  if (mine >= 0) {
    const team = m.teams[mine], { plan } = team, slots = SHAPES[plan.f].slots;
    const show = (id, pos) => { const c = cardOf(team, id); return { ...c, pos: pos || c.pos || "ANY", own: c.pos || "ANY", rating: pos ? rated(team, id, pos) : c.rating, energy: Math.round(team.energy[id]), booked: known(team.booked, id), hurt: known(team.hurt, id) }; };
    // A red card can be decided a moment before the page's clock reaches it. Until then, the player is shown as usual.
    const sent = team.sent.filter(x => x.t <= t), secret = team.sent.filter(x => x.t > t), line = plan.line.map(id => (has(sent, id) ? null : id)); let gap = 0;
    for (let i = 4, k = line.filter(id => id === null).length; i > 0 && k > sent.length; i--) if (line[i] === null) { line[i] = secret.pop().id; k--; }
    v.plan = {
      f: plan.f, style: plan.style, mind: plan.mind, boss: plan.boss, bosses: team.bosses.map(id => CARDS[id]), suits: suits(plan), subs: subsLeft(team) - (m.gen > 0 ? plan.line.filter(id => id !== null && !team.live.line.includes(id)).length : 0),
      waiting: m.gen > 0 && JSON.stringify(plan) !== JSON.stringify(team.live),
      line: line.map((id, i) => (id === null ? { gone: true, pos: slots[i], name: cardOf(team, sent[gap++].id).name } : show(id, slots[i]))),
      bench: team.ids.filter(id => !line.includes(id) && !team.used.includes(id) && !has(team.sent, id)).map(id => show(id)), off: team.used.map(id => show(id)),
      miss: team.miss.map(x => ({ name: CARDS[x.id].name, why: x.why })),
    };
  }
  return v;
}

// Stars who are out of the next round: sent off or hurt in this one.
export const missing = team => [...team.sent.map(x => ({ id: x.id, why: "red" })), ...team.hurt.filter(x => !has(team.sent, x.id)).map(x => ({ id: x.id, why: "hurt" }))].filter(x => typeof x.id === "number");

// A whole match at once, for tuning and tests.
export function simulate(teamA, teamB, rng, auto = [false, false], T = { half: 40000, break: 10000, penKick: 900 }) {
  const m = newMatch(teamA, teamB, rng); advance(m, Infinity, T, rng, auto); return m;
}
