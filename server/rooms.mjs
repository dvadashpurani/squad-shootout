// Room API for Squad Shootout. The caller supplies a store, so the same code runs in the local
// server (memory) and on Vercel (Upstash Redis):
//   read(key)            -> the stored text, or null
//   swap(key, old, next) -> true if the stored text was still `old` and is now `next`
// A whole room is one record, and every change goes through swap(), so two players acting at the
// same moment can't overwrite each other.
import crypto from "node:crypto";
import { CARDS } from "./cards.mjs";
import * as R from "./rules.mjs";
import * as M from "./match.mjs";
import * as S from "./shootout.mjs";

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const MAX_PLAYERS = 8;
export const TIME = { room: 24 * 3600e3, pick: 15000, away: 5000, lateCalls: 5000, reveal: 5600, squads: 9000, sign: 20000, signed: 5000, prep: 20000, half: 40000, break: 10000, lead: 2400, penKick: 900, penWalk: 3500, penPick: 10000, penShow: 3000, fullTime: 6000 };
export const SPEEDS = [1, 2, 3];
export const EMOTES = ["👏", "🔥", "😂", "😱", "😭", "😡"];
const EMOTE = { gap: 700, keep: 4000 }; // ms between one player's emojis, and how long each is sent out for
const BOTS = ["Coach Carla", "Sir Tackle", "Tiki Taka Tim", "Nutmeg Nina", "Route One Ron", "Panenka Pat", "Offside Olu"];

class GameError extends Error { constructor(status, message) { super(message); this.status = status; } }
const fail = (status, message) => { throw new GameError(status, message); };
const rnd = n => crypto.randomBytes(n).toString("base64url");
const sha = s => crypto.createHash("sha256").update(String(s)).digest("base64url");
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const text = v => (typeof v === "string" ? v : "");
// No markup, no invisible or direction-changing characters, no piles of accents, and at most 16 letters or emojis.
const cleanName = s => [...text(s).normalize("NFC").replace(/\s+/g, " ").replace(/[\p{C}\u115f\u1160\u2800\u3164\uffa0<>]/gu, "").replace(/(\p{M}{2})\p{M}+/gu, "$1").trim()].slice(0, 16).join("").trim();
// Where a room is stored. The 6 keeps this version away from rooms saved by the older five-a-side one, which it can't read.
export const roomKey = code => `room6/${code}`;
const secureRng = () => crypto.randomInt(2 ** 32) / 2 ** 32;

/* ---------- Room state ---------- */
const byId = (room, id) => room.players.find(p => p.id === id);
const isAuto = p => p.bot || p.left;
const kickNow = room => room.kicks[room.k];
const squadOf = (room, id) => R.squad(R.cardsOf(room.kicks, id), byId(room, id).calls);

function newPlayer(room, name, extra = {}) {
  const taken = new Set(room.players.map(p => p.name.toLowerCase()));
  let nm = name, n = 2;
  while (taken.has(nm.toLowerCase())) nm = `${name} ${n++}`;
  const used = new Set(room.players.map(p => p.color));
  const color = [0, 1, 2, 3, 4, 5, 6, 7].find(c => !used.has(c)) ?? 0;
  const p = { id: rnd(6), name: nm, color, calls: 0, missed: 0, ...extra };
  room.players.push(p);
  return p;
}

function startKick(room, k, now, rng) {
  room.phase = "kick"; room.k = k; room.picks = {}; room.startsAt = now;
  const kick = kickNow(room), duel = [kick.shooter, kick.keeper];
  for (const id of room.order) if (isAuto(byId(room, id))) autoPick(room, id, rng);
  const asleep = duel.some(id => { const p = byId(room, id); return !isAuto(p) && p.missed >= 2; });
  room.until = now + (asleep ? TIME.away : TIME.pick);
}
function autoPick(room, id, rng) {
  const kick = kickNow(room), duel = id === kick.shooter || id === kick.keeper;
  room.picks[id] = duel ? R.pick(R.DIRS, rng) : rng() < 0.6 ? "goal" : "save";
}
function resolveKick(room, now, rng) {
  const kick = kickNow(room);
  for (const id of [kick.shooter, kick.keeper]) {
    const p = byId(room, id);
    if (room.picks[id]) { if (!isAuto(p)) p.missed = 0; } else { p.missed++; autoPick(room, id, rng); }
  }
  kick.shot = room.picks[kick.shooter]; kick.dive = room.picks[kick.keeper];
  kick.goal = R.isGoal(kick.shot, kick.dive);
  kick.winner = kick.goal ? kick.shooter : kick.keeper;
  const outcome = kick.goal ? "goal" : "save";
  for (const id of room.order) if (id !== kick.shooter && id !== kick.keeper && room.picks[id] === outcome) byId(room, id).calls += R.CALL_POINTS[outcome];
  room.phase = "reveal"; room.startsAt = now; room.until = now + TIME.reveal;
}

// The squads are shown before the cup. If someone has a gap and there are stars left out of a full squad, they get time to
// pick one. Computers, and anyone who doesn't choose in time, are given what's left.
const canSign = room => R.spareStars(room.kicks, room.order).some(s => room.order.some(id => !isAuto(byId(room, id)) && R.hasRoom(room.kicks, id, s.card)));
function openSquads(room, now) {
  const open = canSign(room); if (!open) R.shareOut(room.kicks, room.order);
  room.phase = "squads"; room.startsAt = now; room.until = now + (open ? TIME.sign : TIME.squads);
}
function signedUp(room, now) { if (!canSign(room)) { R.shareOut(room.kicks, room.order); room.until = Math.min(room.until, now + TIME.signed); } }

// A cup round: time to set up, then every match kicks off together. startsAt is kick-off.
function startCupRound(room, line, now, rng) {
  const matches = [], byes = [], last = room.cup.at(-1)?.matches || [];
  // Anyone sent off or hurt in the last round sits this one out.
  const team = id => {
    const p = byId(room, id), m = last.find(m => m.a === id || m.b === id);
    return M.newTeam(R.cardsOf(room.kicks, id), p.calls, { plan: p.plan, auto: isAuto(p), rng, miss: m ? M.missing(m.teams[m.a === id ? 0 : 1]) : [] });
  };
  for (let i = 0; i < line.length; i += 2) {
    const [a, b] = [line[i], line[i + 1]];
    if (a && b) matches.push({ at: i / 2, a, b, ...M.newMatch(team(a), team(b), rng) });
    else if (a || b) byes.push({ at: i / 2, id: a || b });
  }
  room.cup.push({ name: R.roundName(line.length), matches, byes, startsAt: 0, ready: [] });
  room.phase = "cup"; setKickOff(room, now + TIME.prep);
}
// The match clock, shared by every match in the round. At real time clock.at it read clock.t, and it runs at clock.speed.
const elapsed = (r, now) => (now < r.clock.at ? now - r.clock.at : r.clock.t + (now - r.clock.at) * r.clock.speed);
const whenIs = (r, t) => r.clock.at + (t - r.clock.t) / r.clock.speed;
const lead = room => TIME.lead * room.speed;
function setClock(room, clock) {
  const r = room.cup.at(-1), ends = r.matches.map(m => m.endsAt ?? M.fullTime(TIME)), open = r.matches.some(m => m.shoot && m.endsAt === null);
  r.clock = { ...clock, speed: room.speed }; room.until = open ? 0 : whenIs(r, Math.max(...ends)) + TIME.fullTime; // nobody knows when a shootout will end
}
function setKickOff(room, at) { room.cup.at(-1).startsAt = room.startsAt = at; setClock(room, { at, t: 0 }); }
const managers = room => room.cup.at(-1).matches.flatMap(m => [m.a, m.b]).filter(id => !isAuto(byId(room, id)));
function playOn(room, now, rng) {
  const r = room.cup.at(-1); let changed = false;
  for (const m of r.matches) {
    const who = [m.a, m.b].map(id => { const p = byId(room, id); return { auto: isAuto(p), asleep: !isAuto(p) && p.missed >= 2, missed: () => { p.missed++; } }; });
    if (M.advance(m, elapsed(r, now) + lead(room), TIME, rng, who.map(w => w.auto), who.some(w => !w.auto))) changed = true;
    if (!m.level || m.winner !== null) continue;
    if (m.shoot) { if (S.play(m, now, TIME, rng, who)) changed = true; if (m.winner !== null) { m.endsAt = elapsed(r, now); setClock(room, r.clock); } }
    else if (elapsed(r, now) >= M.fullTime(TIME)) { S.begin(m, now, TIME, rng, who); setClock(room, r.clock); changed = true; }
  }
  if (r.matches.every(m => m.endsAt !== null)) {
    if (changed) setClock(room, r.clock);
    if (now >= room.until) { nextCupRound(room, now, rng); return true; }
  }
  return changed;
}
function nextCupRound(room, now, rng) {
  const last = room.cup.at(-1), line = [];
  for (const m of last.matches) { line[m.at] = m.winner === 0 ? m.a : m.b; m.steps = []; for (const team of m.teams) team.past = []; } // keep the record small
  for (const b of last.byes) line[b.at] = b.id;
  if (line.length === 1) { room.phase = "done"; room.champion = line[0]; room.startsAt = now; room.until = 0; }
  else startCupRound(room, line, now, rng);
}

// Move the game on if it's due. Returns true if anything changed. Any player's poll can trigger this.
function tick(room, now, rng) {
  if (room.phase === "kick") {
    const kick = kickNow(room), all = room.order.every(id => room.picks[id]);
    if (all || now >= room.until) { resolveKick(room, now, rng); return true; }
    if (room.picks[kick.shooter] && room.picks[kick.keeper] && room.until > now + TIME.lateCalls) { room.until = now + TIME.lateCalls; return true; }
    return false;
  }
  if (room.phase === "cup") return playOn(room, now, rng);
  if (!room.until || now < room.until) return false;
  if (room.phase === "reveal") {
    if (room.k + 1 < room.kicks.length) startKick(room, room.k + 1, now, rng);
    else openSquads(room, now);
  } else if (room.phase === "squads") {
    R.shareOut(room.kicks, room.order);
    startCupRound(room, R.bracket(room.order.map(id => ({ id, rating: squadOf(room, id).rating })), rng), now, rng);
  } else return false;
  return true;
}

/* ---------- What one player is allowed to see ---------- */
function cupView(room, me, now) {
  return room.cup.map((r, i) => {
    const current = room.phase === "cup" && i === room.cup.length - 1, t = current ? elapsed(r, now) : Infinity;
    return {
      name: r.name, byes: r.byes.map(b => b.id), ...(current && { startsAt: r.startsAt, clock: r.clock, ready: r.ready, waiting: managers(room), half: TIME.half, break: TIME.break }),
      matches: r.matches.map(m => {
        const v = M.matchView(m, t, TIME, { lead: lead(room), mine: [m.a, m.b].indexOf(me.id), brief: !current });
        return { ...v, ...(current && m.shoot && { shoot: S.shootView(m, [m.a, m.b].indexOf(me.id)) }), a: m.a, b: m.b, winner: v.over ? (v.winner === 0 ? m.a : m.b) : null };
      }),
    };
  });
}
function awards(room) {
  const out = [], best = (list, score) => list.reduce((a, b) => (a && score(a) >= score(b) ? a : b), null);
  const scored = room.order.map(id => ({ id, n: room.kicks.filter(k => k.shooter === id && k.goal).length }));
  const saved = room.order.map(id => ({ id, n: room.kicks.filter(k => k.keeper === id && !k.goal).length }));
  const steal = best(room.kicks.filter(k => !k.goal), k => CARDS[k.card].rating);
  const shot = best(scored, x => x.n), kept = best(saved, x => x.n);
  if (shot?.n) out.push({ title: "Coldest finisher", player: shot.id, detail: `${shot.n} penalties scored` });
  if (kept?.n) out.push({ title: "Safest hands", player: kept.id, detail: `${kept.n} penalties saved` });
  if (steal) out.push({ title: "Steal of the draft", player: steal.winner, detail: `saved ${CARDS[steal.card].name}` });
  const tally = new Map();
  for (const r of room.cup) for (const m of r.matches) for (const e of m.events) if (e.type === "goal" && e.card !== null) {
    const t = tally.get(e.card) || { card: e.card, id: e.side === 0 ? m.a : m.b, n: 0 }; t.n++; tally.set(e.card, t);
  }
  const top = best([...tally.values()], x => x.n);
  if (top) out.push({ title: "Golden boot", player: top.id, detail: `${CARDS[top.card].name}, ${top.n} ${top.n === 1 ? "goal" : "goals"}` });
  return out;
}
function view(room, me, now) {
  const inGame = room.phase !== "lobby";
  const v = {
    code: room.code, phase: room.phase, now, startsAt: room.startsAt, until: room.until, me: me.id, host: room.host, game: room.game, max: MAX_PLAYERS,
    players: room.players.map(p => ({
      id: p.id, name: p.name, color: p.color, bot: !!p.bot, left: !!p.left, away: !isAuto(p) && p.missed >= 2,
      playing: room.order.includes(p.id), calls: p.calls, squad: inGame && room.order.includes(p.id) ? squadOf(room, p.id) : null,
    })),
  };
  if (room.phase === "kick" || room.phase === "reveal") {
    const kick = kickNow(room), shown = room.phase === "reveal", boss = kick.other !== undefined, group = room.kicks.filter(k => (k.other !== undefined) === boss);
    v.kick = {
      n: room.k + 1, at: group.indexOf(kick) + 1, of: group.length, // n names the kick; at and of count stars and managers apart
      card: CARDS[kick.card], other: boss ? CARDS[kick.other] : null, spare: shown && kick.spare ? { id: kick.spare.id, name: CARDS[kick.spare.card].name } : null,
      shooter: kick.shooter, keeper: kick.keeper,
      mine: room.picks[me.id] || null, ready: Object.keys(room.picks), // who has chosen, never what
      result: shown ? { shot: kick.shot, dive: kick.dive, goal: kick.goal, winner: kick.winner, calls: Object.fromEntries(Object.entries(room.picks).filter(([id]) => id !== kick.shooter && id !== kick.keeper)) } : null,
    };
  }
  if (room.phase === "squads" && canSign(room))
    v.spare = R.spareStars(room.kicks, room.order).map(({ card, from }) => ({ card: CARDS[card], from, room: room.order.filter(id => R.hasRoom(room.kicks, id, card)) }));
  if (room.phase === "cup" || room.phase === "done")
    v.cup = cupView(room, me, now);
  v.emotes = (room.emotes || []).filter(e => now - e.t < EMOTE.keep).map(({ n, by, v }) => ({ n, by, v }));
  if (room.phase === "done") { v.champion = room.champion; v.awards = awards(room); }
  return v;
}

/* ---------- Player actions ---------- */
const hostOnly = (room, me) => { if (room.host !== me.id) fail(403, "Only the host can do that."); };
const lobbyOnly = room => { if (room.phase !== "lobby") fail(409, "The game has already started."); };

const ACTIONS = {
  sync() {},
  bot(room, me) {
    hostOnly(room, me); lobbyOnly(room);
    if (room.players.length >= MAX_PLAYERS) fail(409, "This room is full.");
    newPlayer(room, BOTS.find(b => !room.players.some(p => p.name === b)) || "Computer", { bot: true });
  },
  remove(room, me, body) {
    hostOnly(room, me); lobbyOnly(room);
    const p = byId(room, String(body.id || ""));
    if (!p || p.id === me.id) fail(400, "Can't remove that player.");
    room.players = room.players.filter(x => x !== p);
  },
  start(room, me, body, now, rng) {
    hostOnly(room, me); lobbyOnly(room);
    if (room.players.length < 2) fail(409, "You need at least two players. Share the code, or add a computer player.");
    for (const p of room.players) { p.calls = 0; p.missed = 0; p.plan = null; }
    room.order = room.players.map(p => p.id); room.kicks = R.buildKicks(room.order, rng); room.cup = []; room.champion = null; room.game++;
    startKick(room, 0, now, rng);
  },
  pick(room, me, body, now) {
    if (room.phase === "cup") { // a penalty after a level match
      const m = room.cup.at(-1).matches.find(m => m.shoot && (m.a === me.id || m.b === me.id)), error = m ? S.choose(m, m.a === me.id ? 0 : 1, Number(body.n), body.v, now) : [409, "You don't have a penalty to take."];
      if (error) fail(...error);
      me.missed = 0; return;
    }
    const kick = kickNow(room);
    if (room.phase !== "kick" || Number(body.n) !== room.k + 1) fail(409, "Too late, that kick is over.");
    if (!room.order.includes(me.id)) fail(403, "You're in from the next game.");
    if (room.picks[me.id]) fail(409, "You've already chosen.");
    const duel = me.id === kick.shooter || me.id === kick.keeper;
    if (!(duel ? R.DIRS : ["goal", "save"]).includes(body.v)) fail(400, "That isn't a valid choice.");
    room.picks[me.id] = body.v; me.missed = 0;
  },
  // Pick up a star that didn't fit in someone else's squad.
  sign(room, me, body, now) {
    if (room.phase !== "squads") fail(409, "The squads are already settled.");
    if (!room.order.includes(me.id)) fail(403, "You're in from the next game.");
    if (!R.spareStars(room.kicks, room.order).some(s => s.card === body.card)) fail(409, "That star has already gone.");
    if (!R.hasRoom(room.kicks, me.id, body.card)) fail(409, "You don't have room for that star.");
    R.give(room.kicks, me.id, body.card); me.missed = 0; signedUp(room, now);
  },
  // Formation, style, tactics or line-up. Before kick-off it's free; after that it counts from the next break in play.
  plan(room, me, body, now) {
    const m = room.phase === "cup" && room.cup.at(-1).matches.find(m => m.a === me.id || m.b === me.id);
    if (!m) fail(409, "You don't have a match right now.");
    if (m.endsAt !== null || m.level) fail(409, "The match is over.");
    const side = m.a === me.id ? 0 : 1, error = M.change(m, side, body, elapsed(room.cup.at(-1), now));
    if (error) fail(400, error);
    me.plan = m.teams[side].plan; // kept for the next round
  },
  ready(room, me, body, now) {
    const r = room.phase === "cup" && room.cup.at(-1);
    if (!r || now >= r.startsAt || !managers(room).includes(me.id)) return;
    if (!r.ready.includes(me.id)) r.ready.push(me.id);
    if (managers(room).every(id => r.ready.includes(id)) && r.startsAt > now + TIME.lead + 200) setKickOff(room, now + TIME.lead + 200);
  },
  // How fast the matches play. The clock is shared, so the host chooses for everyone.
  speed(room, me, body, now) {
    hostOnly(room, me);
    if (!SPEEDS.includes(body.v)) fail(400, "That isn't a speed.");
    if (room.phase !== "cup") fail(409, "There's no match right now.");
    const r = room.cup.at(-1), t = elapsed(r, now); room.speed = body.v;
    setClock(room, t < 0 ? r.clock : { at: now, t });
  },
  emote(room, me, body, now) {
    if (!EMOTES.includes(body.v)) fail(400, "That isn't one of the emojis.");
    const list = (room.emotes || []).filter(e => now - e.t < EMOTE.keep);
    if (list.some(e => e.by === me.id && now - e.t < EMOTE.gap)) return; // too quick: skip it
    room.said = (room.said || 0) + 1; room.emotes = [...list, { n: room.said, by: me.id, v: body.v, t: now }];
  },
  again(room) {
    if (room.phase === "lobby") return; // someone else got there first
    if (room.phase !== "done") fail(409, "The cup isn't over yet.");
    room.players = room.players.filter(p => !p.left);
    room.phase = "lobby"; room.order = []; room.kicks = []; room.cup = []; room.until = 0;
  },
  leave(room, me, body, now, rng) {
    if (room.phase === "lobby" || !room.order.includes(me.id)) room.players = room.players.filter(p => p !== me);
    else { me.left = true; if (room.phase === "kick" && !room.picks[me.id]) autoPick(room, me.id, rng); if (room.phase === "squads") signedUp(room, now); }
    if (room.host === me.id) room.host = room.players.find(p => !isAuto(p))?.id ?? null;
  },
};

/* ---------- Requests ---------- */
// The parts of an address, however it's spelled: "/api/rooms/ABCDE/pick" is ["rooms", "ABCDE", "pick"].
// The online version's limits read addresses with this too, so the two can't disagree.
export function parts(path) { const p = String(path ?? "").split("/").filter(Boolean); if (p[0] === "api") p.shift(); return p; }
export async function handle(method, path, body, store, { now = Date.now, rng = secureRng } = {}) {
  try { return { status: 200, json: await route(method, path, body && typeof body === "object" ? body : {}, store, now, rng) }; }
  catch (e) { if (e instanceof GameError) return { status: e.status, json: { error: e.message } }; throw e; }
}

async function route(method, path, body, store, now, rng) {
  const [area, id, action = "", extra] = parts(path);
  if (method === "GET" && area === "health" && !id) return { ok: true };
  if (area !== "rooms" || extra !== undefined) fail(404, "Not found.");
  if (method !== "POST") fail(405, "Method not allowed.");

  const joinAs = room => {
    const name = cleanName(body.name);
    if (!name) fail(400, "Type your name first.");
    const token = rnd(18), p = newPlayer(room, name, { tokenHash: sha(token) });
    return { p, token };
  };

  if (id === undefined) {
    for (let i = 0; i < 10; i++) {
      const code = Array.from(crypto.randomBytes(5), b => CODE_CHARS[b % CODE_CHARS.length]).join("");
      const room = { code, created: now(), phase: "lobby", game: 0, speed: 1, players: [], order: [], kicks: [], cup: [], startsAt: 0, until: 0 };
      const { p, token } = joinAs(room);
      room.host = p.id;
      if (await store.swap(roomKey(code), null, JSON.stringify(room))) return { id: p.id, token, view: view(room, p, now()) };
    }
    fail(503, "Couldn't make a room. Try again.");
  }

  const code = id.toUpperCase();
  if (!/^[A-Z2-9]{5}$/.test(code)) fail(404, "Room codes are 5 letters or numbers.");
  for (let i = 0; i < 25; i++) {
    const old = await store.read(roomKey(code)), room = old && JSON.parse(old), t = now(), open = room && t - room.created <= TIME.room;
    let me, token;
    if (action === "join") {
      if (!open) fail(404, "No room with that code. Check it with your host.");
      if (room.players.length >= MAX_PLAYERS) fail(409, "This room is full.");
      ({ p: me, token } = joinAs(room));
      if (!byId(room, room.host)) room.host = me.id;
    } else {
      if (!Object.hasOwn(ACTIONS, action)) fail(404, "Not found.");
      // The same answer for a closed room, a wrong code and a wrong token, so nobody can use this to look for rooms.
      me = open && byId(room, text(body.me));
      if (!me?.tokenHash || !safeEq(me.tokenHash, sha(text(body.token)))) fail(403, "You're not in that room any more, or it has closed.");
      ACTIONS[action](room, me, body, t, rng);
    }
    tick(room, t, rng);
    const next = JSON.stringify(room); // saved only if something changed
    if (next === old || await store.swap(roomKey(code), old, next)) return { ...(token && { id: me.id, token }), view: view(room, me, t) };
    await new Promise(r => setTimeout(r, 5 + Math.random() * 30)); // someone else changed the room first: redo it on the fresh copy
  }
  fail(503, "The room is busy. Try again.");
}
