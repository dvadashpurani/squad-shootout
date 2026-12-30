// Attacks on the online version: the real Vercel function in api/index.mjs, with a pretend database behind it.
import test, { after } from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const mem = new Map(), db = { calls: 0, down: false };
process.env.KV_REST_API_URL = "http://database.test"; process.env.KV_REST_API_TOKEN = "secret-database-token";
globalThis.fetch = async (url, { body }) => {
  db.calls++; if (db.down) throw new Error("connect failed: secret-database-token");
  const [cmd, ...a] = JSON.parse(body); let result = 1;
  if (cmd === "GET") result = mem.get(a[0]) ?? null;
  else if (cmd === "INCR") mem.set(a[0], String(result = Number(mem.get(a[0]) || 0) + 1));
  else if (cmd === "EVAL") { const [, , k, old, next] = a; result = (mem.get(k) ?? "") === old ? (mem.set(k, next), 1) : 0; }
  return { json: async () => ({ result }) };
};
const { default: handler } = await import("../api/index.mjs");
// Another copy of the server with a memory of its own, sharing only the database.
async function copy(n) {
  const root = new URL("..", import.meta.url), dir = path.join(os.tmpdir(), `squad-copy-${process.pid}-${n}`); after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const d of ["api", "server"]) fs.cpSync(new URL(d, root), path.join(dir, d), { recursive: true });
  return (await import(pathToFileURL(path.join(dir, "api/index.mjs")))).default;
}

let last = 0; const freshIp = () => `10.0.${last >> 8}.${last++ & 255}`;
async function send(address, body, { method = "POST", ip = freshIp(), headers = {}, badJson = false, to = handler } = {}) {
  const out = { status: 0, json: null }, res = { setHeader() {}, status(s) { out.status = s; return this; }, json(j) { out.json = j; } };
  const req = { method, query: { path: address }, headers: { host: "game.test", "x-real-ip": ip, ...headers }, get body() { if (badJson) throw Object.assign(new Error("Invalid JSON"), { statusCode: 400 }); return body; } };
  const log = console.error; console.error = () => {}; try { await to(req, res); } finally { console.error = log; }
  return out;
}
const host = async (name = "Host") => { const { json } = await send("rooms", { name }); return { me: json.id, token: json.token, code: json.view.code }; };
const join = async (code, name) => { const { json } = await send(`rooms/${code}/join`, { name }); return { me: json.id, token: json.token, code }; };
const as = (p, action, more) => send(`rooms/${p.code}/${action}`, { me: p.me, token: p.token, ...more });

test("limits: no spelling of the address gets past them", async () => {
  for (const path of ["rooms", "rooms/", "/rooms", "rooms//", ["rooms", ""]]) {
    const ip = freshIp(); let made = 0; for (let i = 0; i < 40; i++) if ((await send(path, { name: "x" }, { ip })).status === 200) made++;
    assert.ok(made <= 20, `${JSON.stringify(path)} made ${made} rooms`);
  }
  for (const end of ["join", "join/", "join/x", "/join", "JOIN"]) {
    const ip = freshIp(); let tries = 0; for (let i = 0; i < 160; i++) if ((await send(`rooms/ABCDE/${end}`, { name: "x" }, { ip })).status !== 429) tries++;
    assert.ok(tries <= 130, `${end}: ${tries} tries`);
  }
});

test("guessing: room codes can't be searched for, and a stranger can't tell a real room from a made-up one", async () => {
  const p = await host(), real = await send(`rooms/${p.code}/sync`, { me: "x", token: "x" }), fake = await send("rooms/ZZZZ9/sync", { me: "x", token: "x" });
  assert.deepEqual([real.status, real.json], [fake.status, fake.json]);
  const ip = freshIp(), before = db.calls; for (let i = 0; i < 1000; i++) await send("rooms/ZZZZ9/sync", { me: "x", token: "x" }, { ip });
  assert.ok(db.calls - before < 300, `${db.calls - before} database calls`);
});

test("guessing: the limit holds even though Vercel runs several copies of the server", async () => {
  const copies = [handler]; for (let i = 1; i < 6; i++) copies.push(await copy(i)); const ip = freshIp(); let tried = 0;
  for (let i = 0; i < 1200; i++) if ((await send("rooms/ZZZZ9/sync", { me: "x", token: "x" }, { ip, to: copies[i % 6] })).status === 403) tried++;
  assert.ok(tried <= 130, `${tried} guesses`);
});

test("flooding: one address can't use up the database", async () => {
  const p = await host(), ip = freshIp(), before = db.calls; let ok = 0;
  for (let i = 0; i < 4000; i++) if ((await send(`rooms/${p.code}/sync`, { me: p.me, token: p.token }, { ip })).status === 200) ok++;
  assert.ok(ok >= 900, "a houseful of players is fine"); assert.ok(db.calls - before < 2000, `${db.calls - before} database calls`);
  const q = await host(); await join(q.code, "Two"); await as(q, "start"); const mid = db.calls; for (let i = 0; i < 20; i++) await as(q, "emote", { v: "🔥" });
  assert.ok(db.calls - mid <= 25, "repeated emojis aren't saved again");
});

test("other people's seats: you can't act without the right token", async () => {
  const h = await host(), g = await join(h.code, "Guest"), other = await host("Other");
  for (const token of ["", "x", null, undefined, {}, [], h.token.slice(1), g.token, other.token]) assert.equal((await as({ ...h, token }, "start")).status, 403);
  assert.equal((await as({ ...h, code: other.code }, "sync")).status, 403, "a token only works in its own room");
  for (const action of ["start", "bot", "remove", "speed"]) assert.equal((await as(g, action, { id: h.me, v: 2 })).status, 403, action);
  const v = (await as(g, "sync")).json; for (const secret of ["tokenHash", h.token, g.token]) assert.ok(!JSON.stringify(v).includes(secret));
  for (const p of [{ me: "__proto__" }, { me: "constructor" }, { me: { toString: "x" } }]) assert.equal((await as({ ...h, ...p }, "sync").catch(() => ({ status: 500 }))).status, 403, JSON.stringify(p));
});

test("bad input: always a clear refusal, never a crash", async () => {
  const h = await host(); await as(h, "bot"); await as(h, "start");
  assert.equal((await send("rooms", null, { badJson: true })).status, 400);
  for (const origin of ["null", "nonsense", "https://evil.test", "file://"]) assert.equal((await send("rooms", { name: "x" }, { headers: { origin } })).status, 403, origin);
  assert.equal((await send("rooms", { name: "x" }, { headers: { origin: "https://game.test" } })).status, 200);
  assert.equal((await send("rooms", { name: "x".repeat(9000) })).status, 413); assert.equal((await send("rooms", { name: "x" }, { headers: { "content-length": "4000000" } })).status, 413);
  for (const body of [null, 5, "x", [], { name: {} }, { name: null }, "{\"name\":"]) assert.ok((await send("rooms", body)).status < 500);
  const odd = [null, {}, [], "", 1e999, -1, "__proto__", "constructor", { length: 5 }, [null, null, null, null, null], ["__proto__"], Array(900).fill(1), "\u0000", true];
  for (const action of ["pick", "plan", "ready", "speed", "emote", "remove", "bot", "again", "sync", "toString", "__proto__", "hasOwnProperty"]) for (const v of odd) { const r = await as(h, action, { v, n: v, id: v, line: v, f: v, style: v, mind: v, boss: v }); assert.ok(r.status < 500, `${action} ${JSON.stringify(v)}: ${r.status}`); }
  for (const path of ["", "..", "../server/rooms.mjs", "rooms/%00", "rooms/ABCDE", "health/x", undefined]) assert.ok((await send(path, {})).status < 500, String(path));
  for (const method of ["GET", "PUT", "DELETE", "OPTIONS"]) assert.ok([404, 405].includes((await send("rooms", {}, { method })).status), method);
});

test("names: no markup, hidden characters or endless accents", async () => {
  const shown = async name => (await send("rooms", { name })).json.view?.players[0].name;
  assert.equal(await shown("<img src=x onerror=alert(1)>"), "img src=x onerro"); assert.equal(await shown("a\u202Eb\u200Bc\u2066d\uFEFF"), "abcd");
  for (const name of ["\u200B\u200B", "\u202E", " \n ", "\u2028"]) assert.equal((await send("rooms", { name })).status, 400, JSON.stringify(name));
  assert.ok((await shown("e" + "\u0301".repeat(60))).length <= 4); const smile = await shown("😀".repeat(30)); assert.equal([...smile].length, 16); assert.ok(smile.isWellFormed?.() ?? true); assert.equal(await shown("Zoë 日本 👍🏽"), "Zoë 日本 👍🏽");
});

test("a broken database gives a plain error and leaks nothing", async () => {
  db.down = true; const r = await send("rooms", { name: "x" }); db.down = false;
  assert.equal(r.status, 500); assert.ok(!JSON.stringify(r.json).includes("secret"));
});
