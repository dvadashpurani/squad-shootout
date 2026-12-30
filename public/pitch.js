// The live match: a pitch seen from the stand, ten players and a ball.
// The server sends the ball's path as steps: who has it, where and when. The players move here, around those steps:
// each team keeps its formation, shifts with the ball, and the nearest defender closes down.
import { confetti, calm } from "./fx.js";
import { gaffers } from "./gaffer.js";

const NS = "http://www.w3.org/2000/svg";
const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const rnd = i => { const x = Math.sin(i * 91.7 + 47.3) * 24634.6; return x - Math.floor(x); };
const CROWD = ["#26346f", "#30408a", "#3b4d9c", "#4a5cae", "#8b98d6", "#5a3f7a", "#7d3a55"];

// A wide view for big screens, a taller one for phones. top and deep are the far touchline and the pitch's depth.
const WIDE = { h: 580, top: 142, deep: 398, far: 0.8 }, TALL = { h: 856, top: 172, deep: 640, far: 0.86 };

function projector(view) {
  // x: 0 to 100 from the left goal to the right. y: 0 to 100 from the far touchline to the near one.
  return (x, y) => { const d = y / 100, k = view.far + (1 - view.far) * d; return [500 + (x - 50) * 9.2 * k, view.top + view.deep * d * (0.86 + 0.14 * d), k]; };
}
function ground(view) {
  const P = projector(view), at = (x, y) => P(x, y).slice(0, 2).map(n => n.toFixed(1)).join(" "), path = pts => "M" + pts.map(p => at(...p)).join("L");
  const ring = (cx, cy, rx, ry, from = 0, to = 360) => path(Array.from({ length: 33 }, (_, i) => { const a = (from + (to - from) * i / 32) * Math.PI / 180; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; }));
  const box = (x1, x2, y1, y2) => path([[x1, y1], [x2, y1], [x2, y2], [x1, y2]]);
  const goal = side => {
    const gx = side ? 100 : 0, bx = side ? 103 : -3, up = (x, y, h) => { const [a, b, k] = P(x, y); return `${a.toFixed(1)} ${(b - h * k).toFixed(1)}`; };
    return `<g class="net" data-side="${side}"><path d="M${up(gx, 41, 0)}L${up(gx, 41, 44)}L${up(gx, 59, 44)}L${up(gx, 59, 0)}M${up(gx, 41, 44)}L${up(bx, 41, 34)}L${up(bx, 41, 0)}L${up(bx, 59, 0)}L${up(gx, 59, 0)}M${up(bx, 41, 34)}L${up(bx, 59, 34)}L${up(gx, 59, 44)}M${up(bx, 59, 34)}L${up(bx, 59, 0)}" fill="none" stroke="#fff" stroke-width="3.4" stroke-linejoin="round"/>
      <path d="M${up(gx, 41, 44)}L${up(bx, 41, 34)}L${up(bx, 41, 0)}L${up(bx, 59, 0)}L${up(bx, 59, 34)}L${up(gx, 59, 44)}z" fill="#fff" fill-opacity=".16"/></g>`;
  };
  const board = view.top - 34, rows = Math.floor((board - 6) / 18), fan = i => `<circle cx="${((i % 70) * 14.5 + (Math.floor(i / 70) % 2) * 7 + rnd(i) * 3).toFixed(1)}" cy="${12 + Math.floor(i / 70) * 18}" r="5.4" fill="${CROWD[Math.floor(rnd(i + 5) * CROWD.length)]}"/>`;
  // Three groups of fans, so they don't all jump together, and a few camera flashes.
  const stand = each(3, g => `<g class="fans">${each(rows * 70, i => (Math.floor(rnd(i + 900) * 3) === g ? fan(i) : ""))}</g>`) + each(9, i => `<circle class="snap" cx="${60 + i * 108}" cy="${16 + Math.floor(rnd(i + 40) * rows) * 18}" r="7" fill="#fff"/>`);
  return `<svg viewBox="0 0 1000 ${view.h}" xmlns="${NS}" aria-hidden="true">
    <defs><linearGradient id="stand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070c24"/><stop offset="1" stop-color="#1a2a66"/></linearGradient>
    <radialGradient id="glow" cx=".5" cy=".4" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".13"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient></defs>
    <rect width="1000" height="${view.top}" fill="url(#stand)"/>
    ${stand}
    <rect width="1000" height="${board}" fill="url(#stand)" opacity=".35"/>
    <rect y="${board}" width="1000" height="22" fill="#1d4fd8"/><rect y="${board}" width="1000" height="2" fill="#7ea2ff"/>
    <g font-family="Archivo,Arial" font-weight="800" font-size="14" fill="#fff">${each(5, i => `<text x="${100 + i * 200}" y="${board + 16}" text-anchor="middle">SQUAD SHOOTOUT</text>`)}</g>
    <rect y="${view.top - 12}" width="1000" height="${view.h - view.top + 12}" fill="#1b6b3a"/>
    ${each(10, i => `<path d="${box(i * 10, i * 10 + 10, 0, 100)}z" fill="${i % 2 ? "#26884a" : "#2c9753"}"/>`)}
    <g fill="none" stroke="#fff" stroke-opacity=".82" stroke-width="2.6" stroke-linejoin="round"><path d="${box(0, 100, 0, 100)}z"/><path d="${path([[50, 0], [50, 100]])}"/><path d="${ring(50, 50, 9, 14)}"/>
      <path d="${box(0, 16, 21, 79)}"/><path d="${box(100, 84, 21, 79)}"/><path d="${box(0, 6, 35, 65)}"/><path d="${box(100, 94, 35, 65)}"/><path d="${ring(11, 50, 9, 14, -52, 52)}"/><path d="${ring(89, 50, 9, 14, 128, 232)}"/></g>
    ${goal(0)}${goal(1)}<rect width="1000" height="${view.h}" fill="url(#glow)"/></svg>`;
}

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const SIDE = 6; // players on each team
const JUMPS = new Set(["kick", "corner", "free"]); // the ball is placed for these, not passed
const PARTY = 2200; // how long a goal is celebrated before everyone walks back, in match time
const CARD = colour => `<i class="bookcard ${colour}"></i>`;

// time(): match time now. pace(): how fast it runs. on(what, detail): called at each kick, foul and big moment, for sounds and news.
export function livePitch(host, { time, pace, on }) {
  let view, P, match = null, T = null, W = 0, names = "", clock = null, last = 0, raf = 0, id = "", fired = 0, stepped = 0, over = false, pens = 0, told = 0, colours = [];
  const men = Array.from({ length: 2 * SIDE }, () => ({ x: 50, y: 50, placed: false, out: false, off: false, flat: 0 })), ball = { x: 50, y: 50, z: 0 };
  host.innerHTML = `<div class="cam"><div class="turf"></div><div class="gafs"></div><div class="men">${each(2 * SIDE, i => `<div class="man" data-i="${i}"><i></i><b></b><span></span><em></em><u></u></div>`)}<div class="shade"></div><div class="football"></div></div></div>`;
  const turf = host.querySelector(".turf"), els = [...host.querySelectorAll(".man")], shade = host.querySelector(".shade"), round = host.querySelector(".football"), bosses = gaffers(host.querySelector(".gafs")), fx = confetti(host), timers = {};
  const size = () => {
    const tall = host.clientWidth < 560, next = tall ? TALL : WIDE; W = host.clientWidth;
    if (next !== view) { view = next; P = projector(view); turf.innerHTML = ground(view); host.classList.toggle("tall", tall); }
  };
  const watch = new ResizeObserver(size); watch.observe(host); size();

  /* ---------- Big moments ---------- */
  function flash(name, ms, el = host) { clearTimeout(timers[name]); el.classList.remove(name); void el.offsetWidth; el.classList.add(name); timers[name] = setTimeout(() => el.classList.remove(name), ms); }
  // A bubble over a player: an emoji, a card or a word.
  function pop(n, html, ms = 1700) { const el = els[n].lastElementChild; clearTimeout(men[n].bubble); el.innerHTML = html; el.classList.remove("up"); void el.offsetWidth; el.classList.add("up"); men[n].bubble = setTimeout(() => el.classList.remove("up"), ms); }
  function moment(e) {
    const n = e.side * SIDE + e.p, foe = 1 - e.side, ms = 1200 + 1400 / pace();
    if (e.type === "goal") {
      const goals = [0, 1].map(s => match.events.slice(0, fired).filter(x => x.type === "goal" && x.side === s).length), end = e.side ? 0 : 1, [gx, gy] = P(end * 100, 50);
      pop(n, ["🎉", "🤩", "🥳", "😎"][fired % 4], ms); flash("roar", ms + 600); if (!calm.matches) { host.style.setProperty("--ox", end ? "88%" : "12%"); flash("zoom", ms); }
      const net = turf.querySelector(`.net[data-side="${end}"]`); net.classList.remove("hit"); void net.getBoundingClientRect(); net.classList.add("hit");
      fx.burst(gx / 1000, gy / view.h, [colours[e.side], colours[e.side], "#fff", "#f5c64f"], "⚽");
      bosses.react("goal", e.side, ms, goals[e.side] - goals[foe]);
    } else {
      if (e.type === "save") { pop(foe * SIDE, "🧤"); pop(n, "😫"); flash("gasp", 900); }
      if (e.type === "miss") { pop(n, "😱"); flash("gasp", 900); }
      if (e.type === "yellow") pop(n, CARD("yellow"), ms);
      if (e.type === "red") { pop(n, CARD("red"), ms + 500); men[n].off = true; flash("gasp", 900); }
      if (e.type === "hurt") { pop(n, "🤕", ms); men[n].flat = e.t + 2000; }
      bosses.react(e.type, e.side, Math.max(1100, ms - 500));
    }
    on(e.type, e);
  }
  function kicked(s) {
    if (s.k === "foul") { const n = s.s * SIDE + s.p; if (!men[n].flat || men[n].flat < s.t) men[n].flat = s.t + 1000; pop(s.by === undefined ? n : (1 - s.s) * SIDE + s.by, `<b>${s.by === undefined ? "Ouch" : "Foul"}</b>`, 1100); }
    if (s.k === "corner") pop(s.s * SIDE + s.p, "<b>Corner</b>", 1100);
    on(s.k === "goal" || s.k === "save" || s.k === "miss" ? "shot" : s.k, s);
  }

  // Where a player stands when they don't have the ball. u runs from their own goal, v across.
  function spot(side, p, t, has, rest) {
    const [u0, v0] = match.teams[side].at[p], flip = ([u, v]) => (side ? [100 - u, 100 - v] : [u, v]), [bu, bv] = flip([ball.x, ball.y]);
    if (rest) return flip(p ? [Math.min(46, u0 * 0.62 + 2), v0] : [3.5, 50]);
    if (!p) return flip([clamp(3 + (bu - 40) * 0.13, 2.5, 12), 50 + (bv - 50) * 0.24]);
    const wob = p * 1.7 + side * 2.9, u = u0 * 0.9 + (bu - 50) * 0.44 + (has ? 7 : -7) + 1.8 * Math.sin(t / 900 + wob), v = v0 + (bv - v0) * 0.2 + 2.6 * Math.cos(t / 1150 + wob * 1.3);
    return flip([clamp(u, 8, 93), clamp(v, 6, 94)]);
  }

  function frame(stamp) {
    raf = requestAnimationFrame(frame);
    if (!match || !W) return;
    const dt = Math.min(100, stamp - last || 16), v = pace(), go = dt * v, want = time(); last = stamp;
    // Follow the server's clock smoothly, so a slow reply doesn't make everyone jump. It never runs backwards.
    clock = clock === null || Math.abs(want - clock) > 1200 + 1300 * v ? want : clock + Math.max(go * 0.35, go + (want - clock - go) * 0.06);
    const t = clock, { steps, events } = match, pause = t < 0 || (t >= T.half + 400 && t < T.half + T.break) || t > 2 * T.half + T.break + 900;
    if (fired < 0) { fired = events.filter(e => e.t <= t).length; stepped = t; }
    for (const s of steps) if (s.t > stepped && s.t <= t) { stepped = s.t; if (t - s.t < 900 * v) kicked(s); }
    while (fired < events.length && events[fired].t <= t) { const e = events[fired++]; if (t - e.t < 2500 * v) moment(e); }
    bosses.tick();

    let i = steps.length - 1; while (i >= 0 && steps[i].t > t) i--;
    const cur = steps[i], nxt = pause ? null : steps[i + 1], party = !pause && cur?.k === "goal" && t - cur.t <= PARTY, rest = pause || !cur || (cur.k === "goal" && !party), foul = cur?.k === "foul" && !pause;
    let holder = -1, runner = -1;

    // The ball
    if (rest && (!cur || pause)) { ball.x += (50 - ball.x) * 0.2; ball.y += (50 - ball.y) * 0.2; ball.z = 0; }
    else if (cur) {
      let k = 0;
      if (nxt && !JUMPS.has(nxt.k)) { // held for a moment, then on its way
        const far = Math.hypot(nxt.x - cur.x, (nxt.y - cur.y) * 0.6), shot = nxt.k === "goal" || nxt.k === "miss" || nxt.k === "save", fly = Math.min(nxt.t - cur.t - 60, shot ? 340 : 280 + far * 6);
        k = clamp((t - (nxt.t - fly)) / fly, 0, 1); if (!shot) k = 1 - (1 - k) ** 1.6;
        ball.z = Math.sin(Math.PI * k) * (shot ? 1.2 : far > 24 ? Math.min(7, far / 6) : 0);
        ball.x = cur.x + (nxt.x - cur.x) * k; ball.y = cur.y + (nxt.y - cur.y) * k;
      } else { ball.x = cur.x; ball.y = cur.y; ball.z = 0; }
      if (k === 0 && cur.k !== "goal" && cur.k !== "miss" && !foul) holder = cur.s * SIDE + cur.p;
      if (nxt && nxt.k !== "goal" && nxt.k !== "miss") runner = nxt.s * SIDE + nxt.p;
    }
    if (stamp - told > 200) { told = stamp; on("danger", rest ? 0 : party ? 1 : clamp((Math.abs(ball.x - 50) - 20) / 26, 0, 1)); }

    // The players
    const has = cur ? cur.s : -1, foes = has < 0 || rest || party || foul ? [] : [...Array(SIDE - 1).keys()].map(p => (1 - has) * SIDE + p + 1).filter(n => !men[n].out && !men[n].off);
    let chaser = foes.reduce((a, b) => (a < 0 || Math.hypot(men[b].x - ball.x, men[b].y - ball.y) < Math.hypot(men[a].x - ball.x, men[a].y - ball.y) ? b : a), -1);
    if (nxt?.k === "foul" && nxt.by !== undefined) chaser = (1 - nxt.s) * SIDE + nxt.by; // the one about to foul comes in
    men.forEach((m, n) => {
      if (m.out) return;
      const side = n < SIDE ? 0 : 1, p = n % SIDE, el = els[n], glide = ms => 1 - Math.exp(-go / ms); let [x, y] = spot(side, p, t, has === side, rest), pull = glide(480);
      if (n === chaser) { x = ball.x + (side ? 3.4 : -3.4); y = ball.y + (y > ball.y ? 2.5 : -2.5); pull = glide(nxt?.k === "foul" ? 220 : 380); }
      if (nxt?.k === "goal" && side !== nxt.s && !p && nxt.t - t < 420) { x = side ? 97.5 : 2.5; y = 50 + (nxt.y - 50) * 0.7 + (nxt.y > 50 ? -3 : 3); pull = glide(160); }
      if (party) { // the scorer runs to the corner, the others follow, and the other team stands and watches
        const star = p === cur.p, lead = cur.s ? 9 : 91, way = cur.s ? 1 : -1;
        if (side === cur.s && p) { x = star ? lead : lead + way * (5 + p * 2.2); y = star ? 15 : 13 + (p % 3) * 6; pull = glide(star ? 420 : 560); } else { x = m.x; y = m.y; }
      }
      if (foul && n === cur.s * SIDE + cur.p && t < m.flat + 200) { x = cur.x; y = cur.y; pull = glide(90); }
      else if (n === holder) { x = cur.x; y = cur.y; pull = glide(60); }
      else if (n === runner && nxt && nxt.t - t < 1100) { x = nxt.x; y = nxt.y; pull = Math.min(1, go / Math.max(go, nxt.t - t)); }
      if (m.off) { const dx = 50 - m.x, dy = -7 - m.y, far = Math.hypot(dx, dy) || 1, by = Math.min(far, go * 0.03); x = m.x + dx / far * by; y = m.y + dy / far * by; pull = 1; } // sent off: the long walk
      if (!m.placed) { m.x = x; m.y = y; m.placed = true; }
      m.x += (x - m.x) * pull; m.y += (y - m.y) * pull;
      const [px, py, k] = P(m.x, m.y);
      el.style.transform = `translate(${(px * W / 1000).toFixed(1)}px,${(py * W / 1000).toFixed(1)}px) scale(${k.toFixed(3)})`; el.style.zIndex = Math.round(m.y) + 20 + (el.lastElementChild.classList.contains("up") ? 100 : 0);
      el.style.opacity = m.off ? clamp((m.y + 6) / 16, 0, 1).toFixed(2) : "";
      el.classList.toggle("has", n === holder); el.classList.toggle("joy", (party && side === cur.s) || (over && !pause && side === over - 1)); el.classList.toggle("glum", (party || m.off) && !(party && side === cur.s)); el.classList.toggle("flat", m.flat > 0 && t < m.flat && !m.off);
    });
    const kept = holder >= 0 ? (holder < SIDE ? 1.7 : -1.7) : foul ? (cur.s ? -3 : 3) : 0, [bx, by, k] = P(ball.x + kept, ball.y + (holder >= 0 || foul ? 1.4 : 0)), s = W / 1000;
    round.style.transform = `translate(${(bx * s).toFixed(1)}px,${((by - ball.z * 9) * s).toFixed(1)}px) scale(${k.toFixed(3)}) rotate(${(ball.x * 22).toFixed(0)}deg)`; round.style.zIndex = Math.round(ball.y) + 22;
    shade.style.transform = `translate(${(bx * s).toFixed(1)}px,${(by * s).toFixed(1)}px) scale(${k.toFixed(3)})`;
  }
  raf = requestAnimationFrame(frame);

  return {
    host,
    // winner: which side has won, or -1.
    set(m, times, tints, key, winner = -1) {
      const fresh = id !== key, ids = new Set(match && !fresh ? match.teams.flatMap(x => x.line.map(c => c?.id)) : []);
      if (fresh) { id = key; clock = null; fired = -1; over = winner >= 0 ? winner + 1 : 0; pens = m.pens?.length || 0; men.forEach(x => { x.placed = x.off = false; x.flat = 0; }); }
      match = m; T = times; colours = tints;
      m.teams.forEach((x, i) => { bosses.set(i, x.boss, tints[i]); x.line.forEach((c, p) => { const n = i * SIDE + p; men[n].out = !c; els[n].hidden = !c; els[n].classList.toggle("booked", !!c?.booked); els[n].classList.toggle("sore", !!c?.hurt); if (!c) men[n].off = men[n].placed = false; }); });
      const now = [key, tints, ...m.teams.flatMap(x => x.line.map(c => c?.id))].join("|");
      if (now !== names) {
        names = now;
        m.teams.flatMap((x, side) => x.line.map(c => ({ c, side }))).forEach(({ c, side }, n) => {
          if (!c) return;
          const el = els[n], [disc, , name] = el.children, who = `${side}:${c.id}`; el.style.setProperty("--c", tints[side]); if (el.dataset.who === who) return;
          el.dataset.who = who; men[n].off = false; men[n].flat = 0;
          disc.innerHTML = c.academy ? `<svg viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="22" r="11"/><path d="M8 62c0-18 9-25 22-25s22 7 22 25z"/></svg>` : `<img src="players/${c.img}.webp" alt="">`;
          name.textContent = c.academy ? "Academy" : c.shirt; el.title = c.name;
          if (ids.size && !ids.has(c.id) && clock > 0) pop(n, "🔄");
        });
      }
      // Penalties and the final whistle
      if ((m.pens?.length || 0) > pens) { const k = m.pens.at(-1); pens = m.pens.length; bosses.react(k.ok ? "penGoal" : "penMiss", k.side, 1400 / pace()); on("pen", k); }
      if (winner >= 0 && !over) { over = winner + 1; fx.rain([tints[winner], tints[winner], "#fff", "#f5c64f"]); flash("roar", 5000); on("end", { side: winner }); }
      const goals = [0, 1].map(s => m.events.filter(e => e.type === "goal" && e.side === s && e.t <= (clock ?? 0)).length), late = (clock ?? 0) > T.half * 1.5 + T.break;
      [0, 1].forEach(i => over ? bosses.rest(i, i === over - 1 ? "joy" : "sad", i === over - 1 ? "🏆" : "😭") : late && goals[i] < goals[1 - i] ? bosses.rest(i, "worry", "😬") : bosses.rest(i, "idle"));
    },
    now: () => clock ?? time(),
    stop() { cancelAnimationFrame(raf); watch.disconnect(); fx.stop(); Object.values(timers).forEach(clearTimeout); },
  };
}
