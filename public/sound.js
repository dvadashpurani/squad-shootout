// Music, the crowd, and the referee's whistle. The recordings are in sounds/, credited in credits.html.
// Whistles and kicks are made in the browser. If a recording can't load, a made-up crowd noise stands in.
const LOOPS = { crowd: 12, "music-menu": 46.54512, "music-match": 85.81818 }; // length of each loop in seconds
const PAD = 0.5; // the loop files carry this much extra at both ends, so the join can't be heard
const KEY = "squad-sound", DEFAULT = { on: true, music: 50, crowd: 80 };

let ctx, out, music, crowd, prefs = { ...DEFAULT }, scene = "off", danger = 0, duck = 0;
try { prefs = { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY)) }; } catch { /* no storage: use the usual levels */ }
export const settings = () => prefs;
export function change(next) { prefs = { ...prefs, ...next }; try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* not saved */ } wake(); mix(); }

// What plays on each screen: which track, how loud, and how loud the crowd is between the big moments.
const SCENES = {
  off: { crowd: 0 }, menu: { track: "music-menu", music: 0.5, crowd: 0 }, draft: { track: "music-match", music: 0.26, crowd: 0.34 },
  setup: { track: "music-match", music: 0.42, crowd: 0.3 }, match: { track: "music-match", music: 0.2, crowd: 0.46 },
};

/* ---------- Loading and mixing ---------- */
const files = {};
const load = name => (files[name] ||= fetch(`sounds/${name}.mp3`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then(b => ctx.decodeAudioData(b)).catch(() => null));
const gain = to => { const g = ctx.createGain(); g.gain.value = 0; g.connect(to); return g; };
const glide = (g, v, s = 0.4) => g.gain.setTargetAtTime(v, ctx.currentTime, s);
const ready = () => ctx && prefs.on && ctx.state === "running" && !document.hidden;

// Browsers only allow sound after a tap or a key press, so this runs on each one.
export function wake() {
  try {
    if (!ctx) {
      ctx = new AudioContext(); out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 6; out.connect(ctx.destination);
      music = { gain: gain(out), track: "", node: null }; crowd = { gain: gain(out), node: null, hum: null };
      ctx.onstatechange = mix;
    }
    if (ctx.state !== "running" && !document.hidden && prefs.on) ctx.resume().then(mix, () => {});
  } catch { /* no audio here */ }
}
async function loop(name, to) {
  const b = await load(name); if (!b) return null;
  const s = ctx.createBufferSource(), g = gain(to); s.buffer = b; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + LOOPS[name]; s.connect(g); s.start(0, PAD);
  return { s, g, stop(after = 1.5) { glide(g, 0, after / 4); s.stop(ctx.currentTime + after); } };
}
async function mix() {
  if (!ctx || ctx.state !== "running") return;
  const p = SCENES[scene], on = prefs.on ? 1 : 0, quiet = ctx.currentTime < duck ? 0.35 : 1;
  glide(music.gain, on * (p.music || 0) * (prefs.music / 50) * quiet, quiet < 1 ? 0.12 : 0.6);
  glide(crowd.gain, on * (prefs.crowd / 80), 0.15);
  if (!on) return;
  if (p.track && prefs.music > 0 && music.track !== p.track) {
    const name = music.track = p.track; music.node?.stop(); music.node = null;
    const node = await loop(name, music.gain); if (music.track !== name) return node?.stop(0.1); music.node = node; if (node) glide(node.g, 1, 0.5);
  } else if (!p.track && music.track) { music.node?.stop(); music.node = null; music.track = ""; }
  if (p.crowd && !crowd.hum) { crowd.hum = "loading"; crowd.hum = await loop("crowd", crowd.gain) || "none"; }
  murmur();
}
// The crowd gets louder as the ball gets closer to a goal.
function murmur() { if (crowd?.hum?.g) glide(crowd.hum.g, SCENES[scene].crowd * (0.75 + danger * 0.95), 0.35); }

export function play(name) { if (scene !== name) { scene = name; danger = 0; mix(); } }
export function near(x) { if (Math.abs(x - danger) > 0.08) { danger = x; if (ready()) murmur(); } }
// The next sounds a screen will need, fetched early so they're on time.
export function prepare() { if (ctx) for (const n of ["goal-1", "goal-2", "ooh-1", "ooh-2", "cheer"]) load(n); }

/* ---------- One-off sounds ---------- */
async function shout(name, vol, spare) {
  if (!ready()) return;
  const due = ctx.currentTime, b = await load(name); if (!ready()) return;
  if (!b) return spare?.(); if (ctx.currentTime - due > 1.2) return; // it took too long to load: the moment has gone
  const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = b; s.playbackRate.value = 0.96 + Math.random() * 0.08; g.gain.value = vol; s.connect(g).connect(crowd.gain); s.start();
}
function hush(s) { if (!ready()) return; duck = ctx.currentTime + s; mix(); setTimeout(mix, s * 1000 + 60); } // the music makes room for a big moment
const pick = (a, b) => (Math.random() < 0.5 ? a : b);

// mine: true if it's good for you, false if it's bad, undefined if you're only watching.
export function goal(mine) { hush(4); shout(pick("goal-1", "goal-2"), mine === false ? 0.5 : 1, () => noise(2.6, 0.32, 700, 1300)); if (mine === false) shout("ooh-1", 0.75); }
export function ooh(mine) { hush(2); shout(pick("ooh-1", "ooh-2"), mine === false ? 0.7 : 0.9, () => noise(1.1, 0.2, 800, 350)); }
export function cheer() { hush(2.5); shout("cheer", 0.75, () => noise(1.9, 0.3, 700, 1300)); }
export function trophy() { hush(9); shout("trophy", 1, () => noise(4, 0.32, 700, 1300)); }

function tone(type, from, to, at, len, vol, wobble) {
  const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
  o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  if (wobble) { const w = ctx.createOscillator(), d = ctx.createGain(); w.frequency.value = 34; d.gain.value = wobble; w.connect(d).connect(o.frequency); w.start(t); w.stop(t + len); } // the pea in the whistle
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + len * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  o.connect(g).connect(crowd.gain); o.start(t); o.stop(t + len);
}
function noise(len, vol, from, to) {
  const n = Math.floor(ctx.sampleRate * len), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime;
  s.buffer = b; f.type = "bandpass"; f.Q.value = 0.7; f.frequency.setValueAtTime(from, t); f.frequency.linearRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.15); g.gain.exponentialRampToValueAtTime(0.001, t + len);
  s.connect(f).connect(g).connect(crowd.gain); s.start();
}
// "short" for a foul, "long" for a card, "end" for half-time and full time.
export function whistle(kind = "start") {
  if (!ready()) return;
  for (const [at, len] of { start: [[0, 0.14], [0.2, 0.32]], short: [[0, 0.22]], long: [[0, 0.7]], end: [[0, 0.3], [0.42, 0.3], [0.84, 0.9]] }[kind]) { tone("square", 2350, 2300, at, len, 0.03, 90); tone("sine", 2900, 2850, at, len, 0.03, 90); }
}
export function thump(vol = 0.5) { if (ready()) tone("sine", 170, 45, 0, 0.16, vol); }
export function tick() { if (ready()) tone("sine", 660, 880, 0, 0.09, 0.05); }

document.addEventListener("visibilitychange", () => { if (!ctx) return; if (document.hidden) ctx.suspend(); else wake(); });
for (const type of ["pointerup", "click", "keydown"]) document.addEventListener(type, wake, true);
