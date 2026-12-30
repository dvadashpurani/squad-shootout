import { esc, card } from "./cards.js";
import { SCENE } from "./scene.js";
import { livePitch } from "./pitch.js";
import { confetti } from "./fx.js";
import * as sound from "./sound.js";

const COLORS = ["#d63a45", "#0b7fb8", "#7b4fe0", "#c25a10", "#0d8577", "#c7357f", "#5d6b8a", "#94690f"];
const DIR = { left: "Left", centre: "Centre", right: "Right" };
const about = boss => esc(boss.about).replace(/\d(-\d)+/, `<span class="nb">$&</span>`); // keeps "3-1-1" on one line
const HOLD = { stamp: 650, squad: 1300 }; // ms into the reveal: ball lands, then the card changes hands
const $ = id => document.getElementById(id);
const main = $("main");

/* ---------- Saved seat in a room ---------- */
// This tab remembers its own seat, so a refresh keeps you in. A new tab is offered the last seat instead of
// taking it, so two people can play from one computer.
const KEY = "squad-shootout";
const read = box => { try { return JSON.parse(box.getItem(KEY)); } catch { return null; } };
const save = seat => { for (const box of [sessionStorage, localStorage]) try { seat ? box.setItem(KEY, JSON.stringify(seat)) : box.removeItem(KEY); } catch { /* private mode: play on without saving */ } };
let me = read(sessionStorage), view = null, offset = 0, screen = "", timer = 0, lost = false, held = null, heard = "", heardPen = "", busy = false, pitch = null, chosen = null, watching = "", party = null, saidUpTo = -1, saidAt = 0;
const now = () => Date.now() + offset;

/* ---------- Talking to the server ---------- */
async function call(path, body) {
  const r = await fetch("/api/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || "Something went wrong. Try again."), { status: r.status });
  return j;
}
const act = (action, extra) => call(`rooms/${me.code}/${action}`, { me: me.me, token: me.token, ...extra });

function take(v) {
  if (view && view.code === v.code && v.now < view.now) return; // an older reply arrived late
  offset = v.now - Date.now();
  if (v.phase === "kick" || v.phase === "squads") held = v.players;
  view = v; render(); schedule(); shouts(v.emotes || []);
}
function schedule() {
  clearTimeout(timer);
  if (!me || !view) return;
  const every = { lobby: 1500, done: 3000 }[view.phase] || 800, pens = view.phase === "cup" && !onShow().over && onShow().shoot, due = Math.min(...[view.until, pens?.until, pens?.at > now() && pens.at].filter(Boolean), Infinity) - now() + 40;
  timer = setTimeout(sync, Math.max(150, Math.min(every, due)));
}
async function sync() {
  if (!me) return;
  try { const j = await act("sync"); if (lost) { lost = false; toast(""); } take(j.view); }
  catch (e) {
    if (e.status === 403 || e.status === 404) { exit(); toast(e.message); return; }
    if (!lost) { lost = true; toast("Connection lost. Trying to get you back in…", true); }
    clearTimeout(timer); timer = setTimeout(sync, 2000);
  }
}
async function perform(fn) {
  if (busy) return;
  busy = true; sound.wake();
  try { await fn(); } catch (e) { toast(e.status ? e.message : "Can't reach the game. Check your connection."); }
  busy = false;
}
const doing = (action, extra) => perform(async () => take((await act(action, extra)).view));
const sit = j => { saidUpTo = -1; me = { me: j.id, token: j.token, code: j.view.code, name: j.view.players.find(p => p.id === j.id).name }; save(me); view = null; history.replaceState(null, "", location.pathname); take(j.view); };
function exit() { clearTimeout(timer); me = null; view = null; held = null; saidUpTo = -1; save(null); render(); }

let toastTimer;
function toast(text, stay) { clearTimeout(toastTimer); $("toast").textContent = text; if (text && !stay) toastTimer = setTimeout(() => { $("toast").textContent = ""; }, 4500); }

/* ---------- Drawing ---------- */
// Only touches the page when the content really changed, so animations and focus survive the polling.
const drawn = new WeakMap();
function put(id, html) { const el = $(id); if (!el || drawn.get(el) === html) return; drawn.set(el, html); el.innerHTML = html; }
function show(name, html) { if (screen === name) return false; screen = name; pitch?.stop(); pitch = null; party?.stop(); party = null; main.innerHTML = html; scrollTo(0, 0); return true; }
const player = id => view.players.find(p => p.id === id);
const mine = id => id === view.me;
const name = id => esc(player(id)?.name ?? "Someone");
const tint = p => `style="--c:${COLORS[p.color]}"`;
const dot = p => `<span class="dot" style="--c:${COLORS[p.color]}" aria-hidden="true">${esc([...p.name][0].toUpperCase())}</span>`;
const btn = (label, action, cls = "", extra = "") => `<button class="btn ${cls}" data-act="${action}" ${extra}>${label}</button>`;

// Which music and crowd go with each screen. The match itself starts in cup().
const MOOD = { lobby: "menu", kick: "draft", reveal: "draft", squads: "menu", done: "menu" };
function render() {
  topBar();
  if (view?.phase !== "cup") sound.play(MOOD[view?.phase] || "off");
  if (!view) return home();
  ({ lobby, kick, reveal: kick, squads, cup, done })[view.phase]();
}

function topBar() {
  const open = !$("sound").hidden, mute = `<button class="text" data-act="sound" aria-expanded="${open}" aria-controls="sound">${sound.settings().on ? "🔊 Sound" : "🔇 Sound off"}</button>`;
  if (!view) $("sound").hidden = true;
  put("top", view ? `<strong>Squad Shootout</strong><span class="code">${view.code}</span><span class="sp"></span>${mute}<button class="text" data-act="leave">Leave</button>` : "");
}

/* The sound panel. It sits outside the top bar, so a redraw never interrupts a drag. */
function soundPanel() {
  const p = sound.settings(), slide = (key, text) => `<label for="v-${key}">${text}</label><input type="range" id="v-${key}" data-vol="${key}" min="0" max="100" step="5" value="${p[key]}" ${p.on ? "" : "disabled"}>`;
  $("sound").innerHTML = `${btn(p.on ? "Turn sound off" : "Turn sound on", "mute", p.on ? "plain wide" : "wide")}${slide("music", "Music")}${slide("crowd", "Crowd and whistle")}`;
}

/* Emojis: everyone in the room sees them float up from the sender's side. */
const EMOTES = ["👏", "🔥", "😂", "😱", "😭", "😡"];
const emojis = () => `<div class="emojis" role="group" aria-label="Send an emoji">${EMOTES.map(e => `<button data-act="emote" data-v="${e}" aria-label="Send ${e}">${e}</button>`).join("")}</div>`;
function shouts(list) {
  if (saidUpTo < 0) { saidUpTo = Math.max(0, ...list.map(e => e.n)); return; } // just arrived: don't replay old ones
  for (const e of list) if (e.n > saidUpTo) { saidUpTo = e.n; if (e.by !== view.me) shout(e.by, e.v); }
}
function shout(id, emoji) {
  const box = $("shouts"), p = player(id); if (!box || !p) return;
  const m = view.phase === "cup" ? onShow() : null, [a, b] = m ? [m.a, m.b] : [view.kick?.shooter, view.kick?.keeper], x = id === a ? 5 + Math.random() * 16 : id === b ? 79 + Math.random() * 16 : 34 + Math.random() * 32;
  const el = document.createElement("div"); el.className = "shout"; el.style.cssText = `left:${x}%;--c:${COLORS[p.color]}`; el.innerHTML = `<b>${emoji}</b><span>${esc(p.name)}</span>`;
  box.append(el); setTimeout(() => el.remove(), 2600); while (box.childElementCount > 14) box.firstElementChild.remove();
}

/* Home */
const FAN = [["MESSI", "Lionel Messi", 97, "ARG", "lionel-messi"], ["RONALDO", "Cristiano Ronaldo", 96, "POR", "cristiano-ronaldo"], ["NEYMAR", "Neymar Jr", 91, "BRA", "neymar-jr"]].map(([shirt, name, rating, nat, img]) => ({ shirt, name, rating, nat, img, pos: "FWD" }));
function home() {
  const code = location.hash.slice(1).toUpperCase().replace(/[^A-Z2-9]/g, "").slice(0, 5), last = read(localStorage);
  if (!show("home", `<div class="home">
    <div class="pitch"><h1>Squad Shootout</h1><p>Score the penalty and the star joins your squad. Get it saved, and your friend takes them.</p><div class="fan">${FAN.map(c => card(c)).join("")}</div></div>
    <div class="page stack">
      <div id="resume"></div>
      <div><label for="name">Your name</label><input type="text" id="name" maxlength="16" autocomplete="nickname" value="${esc(last?.name || "")}"></div>
      <form id="joinform"><label for="code">Join a friend's room</label><div class="join"><input type="text" id="code" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="5-letter code" value="${esc(code)}"><button class="btn ${code ? "" : "plain"}">Join</button></div></form>
      <div class="or">or</div>
      ${btn("Host a new room", "host", "wide" + (code ? " plain" : ""))}
      <p class="foot">Photos are from Wikimedia Commons, sounds from Freesound and OpenGameArt. <a href="credits.html">Credits</a></p>
    </div></div>`)) return;
  if (last?.code && !me && !(code && code !== last.code)) put("resume", `<div class="resume"><span>You were in room <b>${esc(last.code)}</b> as <b>${esc(last.name)}</b>.</span>${btn("Rejoin", "resume")}</div>`);
}

/* Lobby */
function lobby() {
  show("lobby", `<div class="lobby"><section class="page"><h2>Room code</h2><div class="bigcode">${view.code}</div><div id="invite"></div></section>
    <section class="page"><h2 id="count"></h2><ul class="people" id="people"></ul><div id="go"></div></section>
    <section class="page" style="grid-column:1/-1"><h2>How it works</h2><ul class="rules">
      <li><b>Win the star</b>A star is up for grabs on every penalty. Score and they join the shooter. Save it and they join the keeper.</li>
      <li><b>Fill your squad</b>Six start: a goalkeeper, two defenders, a midfielder and two forwards. Two more sit on the bench, and academy kids fill any gaps.</li>
      <li><b>Get your manager</b>The last penalty is for two managers. The winner gets one and the other player gets the other, so nobody goes without.</li>
      <li><b>Call the rest</b>With three or more players, call goal or save when it isn't your kick. Right calls make your academy kids better.</li>
      <li><b>Manage the match</b>Then it's a live knockout cup. Change formation, tactics and players while it's being played, and watch out for red cards and injuries. If it ends level, you take the penalties yourself.</li></ul></section></div>`);
  const host = mine(view.host), local = ["localhost", "127.0.0.1"].includes(location.hostname);
  put("invite", `${btn("Copy invite link", "copy", "plain")}${local ? `<p class="note">This link only works on this computer. To let friends join, see the README.</p>` : ""}`);
  put("count", `Players: ${view.players.length} of ${view.max}`);
  put("people", view.players.map(p => `<li>${dot(p)}<span>${esc(p.name)} <small>${[mine(p.id) && "you", p.id === view.host && "host", p.bot && "computer"].filter(Boolean).join(", ")}</small></span>${host && !mine(p.id) ? `<button class="text" data-act="remove" data-id="${p.id}" aria-label="Remove ${esc(p.name)}">Remove</button>` : ""}</li>`).join(""));
  const few = view.players.length < 2;
  put("go", host ? `<div class="row">${btn("Start game", "start", "", few ? "disabled" : "")}${view.players.length < view.max ? btn("Add computer player", "bot", "plain") : ""}</div>${few ? `<p class="note">Waiting for a friend. You can also practise against the computer.</p>` : ""}`
    : `<p><b>${view.host ? name(view.host) : "The host"}</b> will start the game.</p>`);
}

/* Penalties */
const status = p => [mine(p.id) && "you", p.left ? "left, computer playing" : p.away && "away"].filter(Boolean).join(", ");
const phone = matchMedia("(max-width:560px)"), last = n => esc(n.split(" ").at(-1));
const spares = (title, cards) => `<div class="spares"><h4>${title}</h4>${cards}</div>`;
const album = (p, fresh, pitch) => {
  const q = p.squad, show = x => card(x, x.id !== undefined && x.id === fresh ? "new" : ""), c = q.slots.map(show), bench = spares("Bench", q.bench.map(show).join(""));
  return `<section class="album"><header>${dot(p)}<span>${esc(p.name)} <small>${status(p)}</small></span><span class="r" aria-label="Squad rating ${q.rating.toFixed(1)}">${q.rating.toFixed(1)}</span></header>
    ${pitch ? `<div class="board"><div class="field"><div class="line">${c[4]}${c[5]}</div><div class="line">${c[3]}</div><div class="line wide">${c[1]}${c[2]}</div><div class="line">${c[0]}</div></div><div class="dugout">${bench}${q.manager ? spares("Manager", card(q.manager)) : ""}</div></div>` : `<div class="slots">${c.join("")}${bench}</div>`}
    ${q.manager ? `<p class="bench">Manager: ${esc(q.manager.name)} (${esc(q.manager.tactic)})</p>` : ""}
    ${q.out.length ? `<p class="bench">Not picked: ${q.out.map(x => `${esc(x.name)} ${x.rating}`).join(", ")}</p>` : ""}</section>`;
};
const meFirst = list => list.filter(p => p.playing).sort((a, b) => mine(b.id) - mine(a.id));

// The goal, keeper and ball, for the draft and for penalties after a match. r: what happened, once it's known.
function scene(keeper, r, landed, choice, open) {
  const sc = $("scene");
  sc.style.setProperty("--kc", COLORS[keeper.color]);
  sc.dataset.phase = r ? "reveal" : "kick"; sc.dataset.shot = r ? r.shot : ""; sc.dataset.dive = r ? r.dive : ""; sc.classList.toggle("goal", !!r?.goal);
  sc.classList.toggle("aim", !r && open && !choice);
  for (const z of sc.querySelectorAll("[data-zone]")) z.classList.toggle("on", !r && choice === z.dataset.zone);
  put("stamp", landed ? `<div class="stamp ${r.goal ? "" : "save"}">${r.goal ? "Goal!" : "Saved!"}</div>` : "");
}
const WAYS = [["left", "Left"], ["centre", "Centre"], ["right", "Right"]];
const choices = (options, choice) => `<div class="opts ${options.length === 2 ? "two" : ""}">${options.map(([v, label]) => btn(label, "pick", choice && choice !== v ? "plain" : "", `data-v="${v}" ${choice ? "disabled" : ""} aria-pressed="${choice === v}"`)).join("")}</div>`;
function strike(r, landed, good, colour) { // the sounds and confetti for one penalty
  if (!r) { party?.clear(); sound.whistle(); } else if (!landed) sound.thump(); else if (r.goal) { sound.goal(good); party?.burst(0.5, 0.42, [colour, colour, "#fff", "#f5c64f"], "⚽"); } else { sound.ooh(good); if (good) sound.cheer(); }
}

function kick() {
  const k = view.kick, shooting = mine(k.shooter), keeping = mine(k.keeper), playing = player(view.me)?.playing, r = k.result;
  const t = r ? now() - view.startsAt : 0, landed = r && t >= HOLD.stamp, swapped = r && t >= HOLD.squad, star = esc(k.card.name);
  if (show("kick", `<div class="kick"><div id="stake"></div><div class="play"><div class="bug" id="bug"></div><div class="scene" id="scene">${SCENE}<div id="stamp"></div><div id="shouts"></div></div><div class="act" id="act"></div><div class="tools">${emojis()}</div></div><div class="albums" id="albums"></div></div>`)) { party = confetti($("scene")); sound.prepare(); }

  $("stake").classList.toggle("two", !!k.other);
  put("stake", k.other ? `<div class="duo">${card(k.card)}${card(k.other)}</div><div><h2>${shooting ? `Score for ${last(k.card.name)}, miss for ${last(k.other.name)}` : keeping ? `Save for ${last(k.card.name)}, concede for ${last(k.other.name)}` : `${last(k.card.name)} or ${last(k.other.name)}?`}</h2><p>${[k.card, k.other].map(c => `<b>${last(c.name)}:</b> ${about(c)}`).join("<br>")}</p><p>Manager penalty${k.of > 1 ? ` ${k.at} of ${k.of}` : ""}</p></div>`
    : `${card(k.card)}<div><h2>${shooting ? `Score, and ${star} is yours` : keeping ? `Save it, and ${star} is yours` : `${star} is up for grabs`}</h2><p>Penalty ${k.at} of ${k.of}</p></div>`);
  const S = player(k.shooter), K = player(k.keeper);
  put("bug", `<div class="who" ${tint(S)}>${dot(S)}<span><b>${esc(S.name)}</b><span>${shooting ? "You shoot" : "Shooting"}</span></span></div><div class="mid" id="clock"><b></b><span></span></div><div class="who" ${tint(K)}>${dot(K)}<span><b>${esc(K.name)}</b><span>${keeping ? "You're in goal" : "In goal"}</span></span></div>`);

  scene(K, r, landed, k.mine, shooting || keeping);

  if (r) {
    let text = "&nbsp;", more = "";
    if (swapped) {
      const w = player(r.winner), L = r.winner === k.shooter ? K : S, has = list => list.some(c => c.id === k.card.id), who = mine(r.winner) ? "you" : esc(w.name), they = mine(r.winner) ? "you already have" : "they already have";
      text = r.goal ? `${star} joins ${who}!` : `${mine(k.keeper) ? "You save" : `${name(k.keeper)} saves`} it and ${mine(k.keeper) ? "steal" : "steals"} ${star}!`;
      if (k.other) text = `${star} joins ${who}, and ${esc(k.other.name)} goes to ${mine(L.id) ? "you" : esc(L.name)}.`;
      more = k.other ? `${mine(w.id) || mine(L.id) ? `Your team can now play ${esc((mine(w.id) ? k.card : k.other).tactic.toLowerCase())}.` : ""}${k.spare ? ` ${mine(k.spare.id) ? "You get" : `${name(k.spare.id)} gets`} ${esc(k.spare.name)}.` : ""}` : has(w.squad.bench) ? `Straight to the bench: ${they} better.` : has(w.squad.out) ? `Left out for now: ${they} a stronger eight.` : `Shot ${DIR[r.shot].toLowerCase()}, dived ${DIR[r.dive].toLowerCase()}.`;
      const c = r.calls[view.me];
      if (c) more += (c === "goal") === r.goal ? ` You called it, so your academy kids improve.` : ` You called ${c}. Not this time.`;
    }
    put("act", `<p class="outcome">${text}</p><p class="note" style="margin-top:6px">${more}</p>`);
  } else {
    const options = shooting || keeping ? WAYS : [["goal", "Goal<small>Academy +2 if right</small>"], ["save", "Save<small>Academy +4 if right</small>"]];
    const waiting = [k.shooter, k.keeper].filter(id => !k.ready.includes(id) && !mine(id)).map(name);
    put("act", !playing ? `<h3>You're watching this one</h3><p>You'll be in from the next game.</p>`
      : `<h3>${shooting ? "Where are you shooting?" : keeping ? "Which way are you diving?" : `Will ${name(k.shooter)} score?`}</h3>${choices(options, k.mine)}
        ${k.mine ? `<p class="note" style="margin-top:10px">${waiting.length ? `Locked in. Waiting for ${waiting.join(" and ")}.` : "Locked in."}</p>` : ""}`);
  }
  put("albums", meFirst(r && !swapped && held ? held : view.players).map(p => album(p, swapped && p.id === r.winner ? k.card.id : null)).join(""));

  const beat = `${view.game}:${k.n}:${view.phase}:${landed ? 1 : 0}`;
  if (beat !== heard) {
    heard = beat;
    const good = shooting ? r?.goal : keeping ? r && !r.goal : undefined;
    strike(r, landed, good, COLORS[S.color]);
    if (landed) $("live").textContent = `${r.goal ? "Goal" : "Saved"}. ${k.card.name} joins ${player(r.winner).name}.${k.other ? ` ${k.other.name} goes to ${(r.winner === k.shooter ? K : S).name}.` : ""}`;
  }
}

/* Squads */
function squads() {
  const teams = view.players.filter(p => p.playing).sort((a, b) => b.squad.rating - a.squad.rating);
  show("squads", `<div class="head" id="head"></div><div id="market"></div><div class="teams ${teams.length === 2 ? "pair" : ""}" id="teams"></div>`);
  // Stars that didn't fit in a full squad: anyone with a gap can pick them up.
  const spare = view.spare || [], forMe = spare.filter(s => s.room.includes(view.me)), others = [...new Set(spare.flatMap(s => s.room))].filter(id => !mine(id)).map(name);
  put("head", forMe.length ? `<h2>Pick up a spare star</h2><p>These didn't fit in a full squad, and you have a gap. Tap one to sign them. <b id="signleft"></b></p>`
    : spare.length ? `<h2>The squads are in</h2><p>${others.join(" and ")} can now pick from the stars left over. <b id="signleft"></b></p>` : `<h2>The squads are in</h2><p>Next up: the cup, with you in charge.</p>`);
  if (spare.length) put("signleft", `${Math.max(0, Math.ceil((view.until - now()) / 1000))} seconds left`);
  put("market", spare.length ? `<div class="market">${(forMe.length ? forMe : spare).map(({ card: c }) => (forMe.length ? `<button data-act="sign" data-id="${c.id}" aria-label="Sign ${esc(c.name)}, ${c.pos}, ${c.rating}">${card(c)}<span>Sign</span></button>` : `<div>${card(c)}</div>`)).join("")}</div>` : "");
  put("teams", teams.map(p => album(p, null, !phone.matches)).join(""));
}

/* Cup: the live match and the manager's controls */
const FORMS = ["2-1-2", "2-2-1", "3-1-1", "1-2-2"].map(f => [f, f]);
const MINDS = [["defend", "Defend"], ["balanced", "Balanced"], ["attack", "Attack"]];
const STYLES = [["press", "High press"], ["possession", "Possession"], ["counter", "Counter"]];
const BEATS = { press: "possession", possession: "counter", counter: "press" };
const label = (list, v) => list.find(x => x[0] === v)[1];
const round = () => view.cup.at(-1), own = m => mine(m.a) || mine(m.b);
const onShow = () => { const r = round(); return r.matches.find(own) || r.matches.find(m => m.a === watching) || r.matches[0]; };
// The match clock. The countdown runs at normal speed; after kick-off it follows the speed the host chose.
const since = () => { const c = round().clock, n = now(); return n < c.at ? n - c.at : c.t + (n - c.at) * c.speed; };
const pace = () => (now() < round().clock.at ? 1 : round().clock.speed);

function cup() {
  if (show("cup", `<div class="live"><div class="play"><div class="bug" id="lbug"></div><div class="stage"><div class="pitch3d" id="pitch"></div><div class="scene" id="scene" hidden>${SCENE}<div id="stamp"></div><div id="left"></div></div><div id="flash"></div><div id="shouts"></div></div><div class="act" id="act" hidden></div><div class="tools" id="tools"></div></div><div id="boss"></div><div id="below"><div id="feed"></div><div id="others"></div></div></div>`)) {
    chosen = null; pitch = livePitch($("pitch"), { time: since, pace, on: heardOnPitch }); party = confetti($("scene")); sound.prepare();
  }
  const r = round(), m = onShow(), T = { half: r.half, break: r.break };
  pitch.set(m, T, [m.a, m.b].map(id => COLORS[player(id).color]), `${view.game}:${view.cup.length}:${m.a}`, m.over ? (m.winner === m.a ? 0 : 1) : -1);
  const fast = r.clock.speed, timed = !r.matches.some(shootingOut) || r.matches.some(x => !x.over && !x.shoot); // penalties run in real time, so the speed only shows while it does something
  put("tools", `${!timed ? "" : mine(view.host) ? `<div class="seg speed" role="group" aria-label="Match speed, for everyone">${[1, 2, 3].map(v => `<button data-act="speed" data-v="${v}" aria-pressed="${v === fast}" aria-label="${v} times speed">${v}x</button>`).join("")}</div>` : `<span class="chip" title="The host sets the speed">Speed ${fast}x</span>`}${emojis()}`);
  put("boss", shootingOut(m) ? duel(m) : m.plan ? desk(m, r) : lineups(m));
  live();
}

/* Penalties after a level match. You shoot and dive yourself, as in the draft. */
const shootingOut = m => !!m.shoot && !m.over;
const pensOf = m => [0, 1].map(s => m.pens.filter(k => k.side === s && k.ok).length), pensScore = m => pensOf(m).join("–");
const duel = m => { const s = m.shoot, side = (c, id, text) => `<div>${card({ pos: "ANY", ...c })}<p><b>${esc(c.name)}</b>${text} for ${mine(id) ? "you" : name(id)}</p></div>`; return `<section class="page versus">${side(s.taker, s.side ? m.b : m.a, "Shooting")}${side(s.keeper, s.side ? m.a : m.b, "In goal")}</section>`; };
const tally = m => `<div class="tally">${[0, 1].map(s => { const l = m.shoot.kicks.filter(k => k.side === s); return `<div><span>${name(s ? m.b : m.a)}</span>${l.map(k => `<i class="${k.ok ? "ok" : "no"}" role="img" aria-label="${k.ok ? "scored" : "saved"}">${k.ok ? "✓" : "✕"}</i>`).join("")}${"<i></i>".repeat(Math.max(0, 5 - l.length))}</div>`; }).join("")}</div>`;
function shootout(m) {
  const on = shootingOut(m); $("pitch").classList.toggle("away", on); $("scene").hidden = $("act").hidden = !on;
  if (!on) return;
  const s = m.shoot, r = s.result, S = player(s.side ? m.b : m.a), K = player(s.side ? m.a : m.b), shooting = mine(S.id), keeping = mine(K.id), t = now() - s.at, walk = !r && t < 0, landed = !!r && t >= HOLD.stamp;
  const T = esc(s.taker.academy ? "The academy kid" : s.taker.name), G = esc(s.keeper.academy ? "the academy kid" : s.keeper.name);
  scene(K, r, landed, s.mine, (shooting || keeping) && !walk);
  put("left", r || walk ? "" : `${Math.max(0, Math.ceil((s.until - now()) / 1000))}`);
  const waiting = [s.side, 1 - s.side].filter(i => !s.ready.includes(i)).map(i => (i ? m.b : m.a)).filter(id => !mine(id)).map(name);
  put("act", tally(m) + (walk ? `<h3>It goes to penalties</h3><p>Five each, then sudden death.${shooting || keeping ? ` You ${shooting ? "shoot" : "are in goal"} first.` : ""}</p>`
    : r ? `<p class="outcome">${!landed ? "&nbsp;" : r.goal ? `${T} scores for ${shooting ? "you" : name(S.id)}!` : `${G[0].toUpperCase() + G.slice(1)} saves it for ${keeping ? "you" : name(K.id)}!`}</p>`
    : shooting || keeping ? `<h3>${shooting ? `${T} steps up. Where are you shooting?` : `${T} steps up. Which way are you diving?`}</h3>${choices(WAYS, s.mine)}${s.mine ? `<p class="note" style="margin-top:10px">Locked in.${waiting.length ? ` Waiting for ${waiting.join(" and ")}.` : ""}</p>` : ""}`
    : `<h3>${T} against ${G}</h3><p>${name(S.id)} shoots, ${name(K.id)} is in goal.</p>`));
  const beat = `${view.game}:${view.cup.length}:${m.a}:${s.n}:${walk ? "walk" : r ? "shown" : "aim"}:${landed}`;
  if (beat !== heardPen) { heardPen = beat; if (!walk) strike(r, landed, shooting ? r?.goal : keeping ? r && !r.goal : undefined, COLORS[S.color]); if (landed) $("live").textContent = `${r.goal ? "Goal" : "Saved"}. Penalties: ${pensScore(m)}.`; }
}

// Sounds for what just happened on the pitch.
function heardOnPitch(what, e) {
  if (what === "danger") return sound.near(e);
  const m = onShow(), us = mine(m.a) ? 0 : mine(m.b) ? 1 : -1, side = e?.side, good = us < 0 ? undefined : us === side; // side: whose moment it is
  const say = text => { $("live").textContent = text; };
  if (what === "ball" || what === "cut" || what === "free" || what === "corner") sound.thump(0.14);
  else if (what === "shot") sound.thump(0.42);
  else if (what === "foul") sound.whistle("short");
  else if (what === "goal") { sound.goal(good); const n = s => m.events.filter(x => x.type === "goal" && x.side === s && x.t <= e.t).length; say(`Goal. ${e.text} ${player(m.a).name} ${n(0)}, ${player(m.b).name} ${n(1)}.`); }
  else if (what === "save" || what === "miss") { sound.ooh(good); if (good === false) sound.cheer(); }
  else if (what === "red") { sound.whistle("long"); sound.ooh(us < 0 ? undefined : !good); say(e.text); }
  else if (what === "yellow") { sound.whistle("long"); say(e.text); }
  else if (what === "hurt") say(e.text);
  else if (what === "sub") sound.tick();
  else if (what === "pen") { if (m.shoot) return; // heard already, as it was taken
    sound.thump(); e.ok ? sound.cheer() : sound.ooh(good); }
  else if (what === "end") sound.goal(good);
}

// Everything that follows the match clock: the score, the big moments and the commentary.
function live() {
  if (view?.phase !== "cup" || !pitch) return;
  const r = round(), m = onShow(), t = pitch.now(), full = 2 * r.half + r.break, seen = m.events.filter(e => e.t <= t), goals = [0, 1].map(s => seen.filter(e => e.type === "goal" && e.side === s).length);
  const wait = Math.max(1, Math.ceil(-since() / 1000)), min = t <= r.half ? t / r.half * 45 : t < r.half + r.break ? 45 : 45 + (t - r.half - r.break) / r.half * 45, half = t >= r.half && t < r.half + r.break;
  const side = (id, i) => { const p = player(id), x = m.teams[i]; return `<div class="who" ${tint(p)}>${dot(p)}<span><b>${esc(p.name)}${`<i class="bookcard red" role="img" aria-label="red card"></i>`.repeat(seen.filter(e => e.type === "red" && e.side === i).length)}</b><span>${label(FORMS, x.f)}, ${label(STYLES, x.style).toLowerCase()}</span></span></div>`; };
  put("lbug", `${side(m.a, 0)}<div class="mid"><b>${goals[0]}–${goals[1]}</b><span>${t < 0 ? r.name : shootingOut(m) ? `Penalties ${pensScore(m)}` : m.pens && t >= full ? `Penalties ${pensScore(m)}` : m.over ? "Full time" : t >= full ? "90'" : half ? "Half-time" : `${Math.min(90, Math.floor(min))}'`}</span></div>${side(m.b, 1)}`);

  const hold = 2000 + 600 * pace(), goal = seen.findLast(e => e.type === "goal" && t - e.t < hold + 200), news = seen.findLast(e => SHOWN[e.type] && t - e.t < hold - 200);
  shootout(m);
  let flash = "";
  if (shootingOut(m)) flash = "";
  else if (t < 0) flash = `<div class="count"><b>${wait}</b><span>until kick-off</span></div>`;
  else if (goal) { const c = m.teams[goal.side].line.find(c => c && c.id === goal.card); flash = `<div class="stamp scorer">${c ? card({ ...c, ...c.card }) : ""}<span>Goal!<small>${c ? esc(c.name) : "The academy kid"}, ${goal.m}'</small></span></div>`; }
  else if (news && t < full) { const c = m.teams[news.side].line[news.p]; flash = `<div class="stamp news ${news.type}">${SHOWN[news.type][0]}<span>${SHOWN[news.type][1]}<small>${c && c.id === news.card ? esc(c.name) : news.card === null ? "Academy kid" : ""}${mine(news.side ? m.b : m.a) && news.type === "hurt" && m.plan?.subs ? ". Make a sub!" : `, ${name(news.side ? m.b : m.a)}`}</small></span></div>`; }
  else if (half) flash = `<div class="count"><b>Half-time</b><span>Second half in ${Math.max(1, Math.ceil((r.half + r.break - t) / 1000))}</span></div>`;
  else if (m.pens) flash = `<div class="count pens">${[0, 1].map(s => `<div><span>${name(s ? m.b : m.a)}</span>${m.pens.filter(k => k.side === s).map(k => `<i class="${k.ok ? "" : "no"}" role="img" aria-label="${k.ok ? "scored" : "missed"}">${k.ok ? "✓" : "✕"}</i>`).join("")}</div>`).join("")}${m.over ? `<b>${mine(m.winner) ? "You win" : `${name(m.winner)} wins`} on penalties</b>` : ""}</div>`;
  else if (m.over) flash = `<div class="count"><b>${mine(m.winner) ? "You win!" : `${name(m.winner)} wins`}</b><span>Full time</span></div>`;
  put("flash", flash);

  const tone = { goal: "goal", sub: "note2", plan: "note2", red: "goal" };
  put("feed", `<ul class="feed page">${[...seen].reverse().slice(0, 6).map(e => `<li class="${tone[e.type] || ""}"><time>${e.m}'</time><i ${tint(player(e.side ? m.b : m.a))}></i><span>${esc(e.text)}</span><em>${ICON[e.type] || ""}</em></li>`).join("") || `<li><time>0'</time><i></i><span>${t < 0 ? "The teams are coming out." : "We're under way."}</span></li>`}</ul>`);
  const rest = r.matches.filter(x => x !== m), byes = r.byes.map(id => (mine(id) ? "You go" : `${name(id)} goes`)).join(", ");
  put("others", (rest.length ? `<div class="page"><h3>${own(m) ? "The other match" + (rest.length > 1 ? "es" : "") : "Watch another match"}</h3>${rest.map(x => { const row = `<span>${name(x.a)}</span><b>${x.goals[0]}–${x.goals[1]}</b><span>${name(x.b)}</span><small>${x.over ? `${name(x.winner)} wins` : `${x.clock}'`}</small>`; return own(m) ? `<p class="mini">${row}</p>` : `<button class="mini" data-act="watch" data-id="${x.a}">${row}</button>`; }).join("")}</div>` : "") + (byes ? `<p class="note">${byes} straight through to the next round.</p>` : ""));

  // The whistle for kick-off, half-time and full time, and the music that goes with play or a break.
  const part = t < 0 ? "wait" : half ? "half" : t >= full ? "end" : "on", beat = `cup${view.game}:${view.cup.length}:${m.a}:${part}`;
  sound.play(part === "on" || (part === "end" && !m.over) ? "match" : "setup");
  if (beat !== heard) { const same = heard.slice(0, heard.lastIndexOf(":")) === beat.slice(0, beat.lastIndexOf(":")); heard = beat; if (same) sound.whistle(part === "on" ? "start" : "end"); }
}
const card2 = colour => `<i class="bookcard ${colour}" role="img" aria-label="${colour} card"></i>`;
const SHOWN = { yellow: [card2("yellow"), "Yellow card"], red: [card2("red"), "Red card!"], hurt: ["<i>🤕</i>", "Injury"] };
const ICON = { goal: "⚽", save: "🧤", miss: "😱", yellow: card2("yellow"), red: card2("red"), hurt: "🤕", sub: "🔄", plan: "📋" };

const seg = (key, list, now, off) => `<div class="seg" role="group">${list.map(([v, text]) => `<button data-act="plan" data-k="${key}" data-v="${v}" aria-pressed="${v === now}" ${off ? "disabled" : ""}>${text}</button>`).join("")}</div>`;
const energy = c => `<span class="energy ${c.energy < 45 ? "low" : c.energy < 65 ? "mid" : ""}"><i style="width:${c.energy}%"></i></span>`;
function man(c, spare) {
  if (c.gone) return `<button class="man2 gone" data-act="man" data-id="gap${c.at}" aria-pressed="${chosen === `gap${c.at}`}" aria-label="Empty place: ${esc(c.name)} was sent off">${card2("red")}<b>${c.pos}</b><small>${esc(c.name.split(" ").at(-1))} is off</small></button>`;
  const lost = !spare && c.own !== "ANY" && c.own !== c.pos;
  return `<button class="man2 ${lost ? "odd" : ""}" data-act="man" data-id="${c.id}" aria-pressed="${String(c.id) === chosen}" aria-label="${esc(c.name)}, ${c.pos}, rated ${c.rating}, energy ${c.energy}%${lost ? `, out of position, really a ${c.own}` : ""}${c.hurt ? ", hurt" : ""}${c.booked ? ", booked" : ""}">${card(c)}${c.hurt || c.booked ? `<span class="tags">${c.booked ? card2("yellow") : ""}${c.hurt ? "🤕" : ""}</span>` : ""}${energy(c)}</button>`;
}
function desk(m, r) {
  const p = m.plan, me2 = mine(m.a) ? 0 : 1, foe = m.teams[1 - me2], them = name(me2 ? m.a : m.b), early = since() < 0, off = m.over, boss = p.boss, b = boss?.boost || {};
  const needs = [b.style && b.style !== p.style && label(STYLES, b.style), b.mind && b.mind !== p.mind && label(MINDS, b.mind), b.f && b.f !== p.f && label(FORMS, b.f)].filter(Boolean);
  const S = v => label(STYLES, v).toLowerCase(), fix = Object.keys(BEATS).find(s => BEATS[s] === foe.style);
  const edge = BEATS[p.style] === foe.style ? `<p class="edge good">Your ${S(p.style)} beats their ${S(foe.style)}.</p>` : BEATS[foe.style] === p.style ? `<p class="edge bad">Their ${S(foe.style)} beats your ${S(p.style)}. Try ${S(fix)}.</p>` : `<p class="edge">You both play ${S(p.style)}. ${label(STYLES, fix)} beats it.</p>`;
  const say = off ? "" : edge, odd = p.line.filter(c => !c.gone && c.own !== "ANY" && c.own !== c.pos).length, sore = p.line.filter(c => c.hurt), short = p.line.filter(c => c.gone).length, ready = r.ready.includes(view.me), left = r.waiting.filter(id => !r.ready.includes(id) && !mine(id)).map(name);
  return `<section class="page desk">
    <div class="gaffer">${boss ? `<img src="players/${boss.img}.webp" alt="">` : ""}<div><h3>${boss ? esc(boss.name) : "You're in charge"}</h3><p>${boss ? `<b>${esc(boss.tactic)}.</b> ${about(boss)}` : "No manager, so there's no bonus."}</p>${boss ? `<span class="chip ${p.suits ? "on" : ""}">${p.suits ? "Bonus on" : `Bonus off. Needs ${needs.join(" and ")}`}</span>` : ""}</div></div>
    ${early ? (ready ? `<p class="edge good">You're ready.${left.length ? ` Waiting for ${left.join(" and ")}.` : ""}</p>` : btn("I'm ready", "ready", "wide")) : ""}
    <div class="pickrow"><h4>Approach</h4>${seg("mind", MINDS, p.mind, off)}</div>
    <div class="pickrow"><h4>Style</h4>${seg("style", STYLES, p.style, off)}${say}</div>
    <div class="pickrow"><h4>Formation</h4>${seg("f", FORMS, p.f, off)}</div>
    <div><h4>On the pitch${p.waiting ? `<span class="chip wait">Changes at the next break in play</span>` : ""}</h4><div class="slots">${p.line.map((c, at) => man({ ...c, at })).join("")}${spares(`Bench${early ? "" : `, ${p.subs} ${p.subs === 1 ? "sub" : "subs"} left`}`, p.bench.map(c => man(c, true)).join(""))}</div><p class="hint">${chosen === null ? `Tap two players to swap them.${early ? " It's free until kick-off." : ""}` : "Now tap who to swap with."}</p>${sore.length && !off ? `<p class="edge bad">${sore.map(c => esc(c.name)).join(" and ")} ${sore.length > 1 ? "are" : "is"} hurt and playing badly. ${p.subs ? "Tap them, then a spare." : "You have no subs left."}</p>` : ""}${short && !off ? `<p class="edge bad">You're down to ${p.line.length - short} players. You can move the gap, but not fill it.</p>` : ""}${p.miss.length ? `<p class="hint">Out of this match: ${p.miss.map(x => `${esc(x.name)} (${x.why === "red" ? "sent off" : "hurt"})`).join(", ")}.</p>` : ""}${odd ? `<p class="hint">${odd === 1 ? "One player is" : `${odd} players are`} out of position and rated lower.</p>` : ""}</div></section>`;
}
const lineups = m => `<div class="albums">${[m.a, m.b].map((id, i) => { const p = player(id), x = m.teams[i]; return `<section class="album"><header>${dot(p)}<span>${esc(p.name)}</span></header><div class="slots">${x.line.map(c => (c ? card(c) : `<div class="gapcard">${card2("red")}</div>`)).join("")}${x.boss ? spares("Manager", card(x.boss)) : ""}</div></section>`; }).join("")}</div>`;
function tapMan(id) {
  const m = onShow(), p = m?.plan; if (!p || m.over) return;
  if (chosen === null || chosen === id) { chosen = chosen === id ? null : id; return put("boss", desk(m, round())); }
  const line = p.line.map(c => (c.gone ? null : c.id)), at = x => (x.startsWith("gap") ? Number(x.slice(3)) : line.findIndex(y => String(y) === x)), a = at(chosen), b = at(id), spare = x => p.bench.find(c => String(c.id) === x)?.id;
  if ((a >= 0 && b < 0 && line[a] === null) || (b >= 0 && a < 0 && line[b] === null)) { toast("You can't replace a player who was sent off. Swap the spare with someone on the pitch."); chosen = null; return put("boss", desk(m, round())); }
  if (a < 0 && b < 0) { chosen = id; return put("boss", desk(m, round())); } // two on the bench: just move the choice
  if (a >= 0 && b >= 0) [line[a], line[b]] = [line[b], line[a]]; else if (a >= 0) line[a] = spare(id); else line[b] = spare(chosen);
  chosen = null; doing("plan", { line });
}

/* The end */
const TROPHY = `<svg viewBox="0 0 120 130" aria-hidden="true"><path d="M30 16H9c0 28 12 40 31 42M90 16h21c0 28-12 40-31 42" fill="none" stroke="#5a3a08" stroke-width="7"/><path d="M27 6h66c0 44-11 66-33 70C38 72 27 50 27 6z" fill="#fff8e2"/><path d="M60 6h33c0 44-11 66-33 70z" fill="#e2c27a"/><path d="M53 74h14v24H53z" fill="#5a3a08"/><path d="M36 98h48l5 26H31z" fill="#33210a"/></svg>`;
function done() {
  const c = player(view.champion), won = mine(c.id), final = view.cup.at(-1).matches[0];
  const first = show("done", `<div class="done"><section class="champ" id="champ"></section><div id="squad"></div><div class="stack"><section class="page"><h2>Awards</h2><ul class="list" id="awards"></ul></section><section class="page"><h2>Results</h2><div id="results"></div></section><div id="next"></div></div></div>`);
  put("champ", `${TROPHY}<div><h2>${won ? "You win the cup!" : `${esc(c.name)} wins the cup!`}</h2><p>Final: ${name(final.a)} ${final.goals[0]}–${final.goals[1]} ${name(final.b)}${final.pens ? `, ${pensScore(final)} on penalties` : ""}</p></div>`);
  put("squad", album(c, null, true));
  put("awards", view.awards.map(a => `<li>${dot(player(a.player))}<span><b>${a.title}: ${name(a.player)}</b><span>${esc(a.detail)}</span></span></li>`).join(""));
  put("results", [...view.cup].reverse().map(r => `<div class="res"><h3>${r.name}</h3>${r.matches.map(m => `<p><span>${name(m.a)}</span><b>${m.goals[0]}–${m.goals[1]}</b><span>${name(m.b)}</span>${m.pens ? `<small>${name(m.winner)} won ${pensOf(m).sort((a, b) => b - a).join("–")} on penalties</small>` : ""}</p>`).join("")}</div>`).join(""));
  put("next", btn("Play again", "again", "wide"));
  if (first) { party = confetti($("champ")); party.rain([COLORS[c.color], "#fff", "#fff8e2", "#a8322b"]); sound.trophy(); $("live").textContent = `${c.name} wins the cup.`; }
}

/* ---------- Input ---------- */
async function copy(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* plain http on Wi-Fi: use the older way */ }
  const t = document.createElement("textarea"); t.value = text; t.style.cssText = "position:fixed;opacity:0"; document.body.append(t); t.select();
  const ok = document.execCommand("copy"); t.remove(); return ok;
}
const myName = () => { const v = $("name").value.trim(); if (!v) { $("name").focus(); toast("Type your name first."); } return v; };
const ON = {
  host: () => { const n = myName(); if (n) perform(async () => sit(await call("rooms", { name: n }))); },
  resume: () => { me = read(localStorage); if (me) { save(me); sync(); } },
  copy: async () => { const link = `${location.origin}/#${view.code}`; toast(await copy(link) ? "Invite link copied. Send it to your friends." : `Send your friends this link: ${link}`); },
  sound: () => { const box = $("sound"); box.hidden = !box.hidden; if (!box.hidden) soundPanel(); topBar(); },
  mute: () => { sound.change({ on: !sound.settings().on }); soundPanel(); topBar(); $("sound").querySelector("button").focus(); },
  speed: b => { if (b.getAttribute("aria-pressed") !== "true") doing("speed", { v: Number(b.dataset.v) }); },
  // Shown at once for you, then sent to everyone. It doesn't wait for, or hold up, your other moves.
  emote: b => { if (Date.now() - saidAt < 800) return; saidAt = Date.now(); shout(view.me, b.dataset.v); act("emote", { v: b.dataset.v }).then(j => take(j.view), () => {}); },
  leave: () => { if (["kick", "reveal", "squads", "cup"].includes(view.phase) && !confirm("Leave the game? A computer will take over your team.")) return; act("leave").catch(() => {}); exit(); },
  sign: b => doing("sign", { card: Number(b.dataset.id) }),
  bot: () => doing("bot"), start: () => doing("start"), again: () => doing("again"),
  remove: b => doing("remove", { id: b.dataset.id }),
  pick: b => choose(b.dataset.v), ready: () => doing("ready"), man: b => tapMan(b.dataset.id),
  plan: b => { if (b.getAttribute("aria-pressed") !== "true") doing("plan", { [b.dataset.k]: b.dataset.v }); },
  watch: b => { watching = b.dataset.id; cup(); },
};
// The penalty you're shooting or saving right now, in the draft or after a match.
const myKick = () => { const m = view?.phase === "cup" && onShow(), s = m && shootingOut(m) && own(m) && m.shoot; return view?.phase === "kick" && (mine(view.kick.shooter) || mine(view.kick.keeper)) ? view.kick : s && !s.show && now() >= s.at ? s : null; };
function choose(v) { const k = myKick() || (view?.phase === "kick" ? view.kick : null); if (k && !k.mine) doing("pick", { n: k.n, v }); }

document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b && !b.disabled) ON[b.dataset.act]?.(b); if (!$("sound").hidden && !e.target.closest("#sound") && b?.dataset.act !== "sound" && b?.dataset.act !== "mute") { $("sound").hidden = true; topBar(); } });
document.addEventListener("input", e => { const v = e.target.dataset.vol; if (v) sound.change({ [v]: Number(e.target.value) }); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("sound").hidden) { $("sound").hidden = true; topBar(); } });
document.addEventListener("click", e => { const z = e.target.closest("[data-zone]"); if (z && $("scene")?.classList.contains("aim")) choose(z.dataset.zone); });
document.addEventListener("error", e => { if (e.target.matches?.(".face img, .gaffer img, .man img")) e.target.classList.add("gone"); }, true); // no photo: the silhouette shows instead
document.addEventListener("submit", e => {
  e.preventDefault();
  const n = myName(), code = $("code").value.trim().toUpperCase();
  if (!n) return;
  if (!/^[A-Z2-9]{5}$/.test(code)) { $("code").focus(); return toast("Room codes are 5 letters or numbers."); }
  perform(async () => sit(await call(`rooms/${code}/join`, { name: n })));
});
document.addEventListener("keydown", e => {
  const v = { ArrowLeft: "left", ArrowUp: "centre", ArrowDown: "centre", ArrowRight: "right" }[e.key];
  if (!v || e.repeat || e.target.matches("input") || !myKick()) return;
  e.preventDefault(); choose(v);
});
addEventListener("hashchange", () => { if (!view) { screen = ""; home(); } });
document.addEventListener("visibilitychange", () => { if (!document.hidden && me) sync(); });

// Between polls: the countdown, the timed steps of a reveal, and the match clock.
setInterval(() => {
  if (view?.phase === "cup") return live();
  if (view?.phase === "squads" && view.spare) return squads();
  if (!view || (view.phase !== "kick" && view.phase !== "reveal")) return;
  if (view.phase === "reveal") kick();
  const clock = $("clock"), left = Math.max(0, Math.ceil((view.until - now()) / 1000)), open = view.phase === "kick";
  if (!clock) return;
  clock.firstElementChild.textContent = open ? left : `${view.kick.at}/${view.kick.of}`;
  clock.lastElementChild.textContent = open ? "seconds" : view.kick.other ? "managers" : "penalties";
  clock.classList.toggle("low", open && left <= 5);
}, 100);

render();
if (me) sync();
