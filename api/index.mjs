// Vercel Function: the room API, with rooms kept in Upstash Redis (add it from the project's Storage tab).
import { handle, parts } from "../server/rooms.mjs";
import { MAX_BODY, block, flooding, isBlocked, otherSite } from "../server/guard.mjs";

// Vercel may add a prefix to the names (e.g. STORAGE_KV_REST_API_URL), so match on the ending.
const env = suffix => Object.entries(process.env).find(([k, v]) => k.endsWith(suffix) && v)?.[1];
const URL_ = env("KV_REST_API_URL") || env("REDIS_REST_URL");
const TOKEN = env("KV_REST_API_TOKEN") || env("REDIS_REST_TOKEN");
const P = "squad:", TTL = "86400";

async function redis(...cmd) {
  const r = await fetch(URL_, { method: "POST", headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" }, body: JSON.stringify(cmd), signal: AbortSignal.timeout(6000) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
// Compare-and-set in one step on the database, so two players can't overwrite each other's move.
const SWAP = "local c = redis.call('GET', KEYS[1]) if (c or '') == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3]) return 1 end return 0";
const store = {
  read: k => redis("GET", P + k),
  swap: async (k, old, next) => (await redis("EVAL", SWAP, "1", P + k, old ?? "", next, TTL)) === 1,
};

// Stops a script from filling the free database: counted per network address every 10 minutes.
// bad is wrong codes and tokens: far more than anyone types by mistake, far too few to search for a room.
const LIMITS = { create: 20, join: 100, bad: 120 }, WINDOW = 600000;
async function used(bucket, ip) {
  const key = `${P}limit:${bucket}:${ip}:${Math.floor(Date.now() / WINDOW)}`, n = await redis("INCR", key);
  if (n === 1) await redis("EXPIRE", key, "660");
  return n > LIMITS[bucket];
}
async function overLimit(ip, path) {
  const [area, id, action] = parts(path), bucket = area !== "rooms" ? null : id === undefined ? "create" : action === "join" ? "join" : null;
  return !!bucket && used(bucket, ip);
}

// Vercel sets x-real-ip itself, so a visitor can't pretend to be someone else.
const addressOf = req => String(req.headers["x-real-ip"] || String(req.headers["x-forwarded-for"] || "").split(",")[0] || "unknown").trim().slice(0, 64);
const BUSY = { error: "Too many tries from this network. Wait a few minutes." };

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!URL_ || !TOKEN) return res.status(503).json({ error: "Rooms aren't set up on this site yet: connect Upstash Redis in Vercel's Storage tab, then redeploy." });
  const raw = req.query.path, path = Array.isArray(raw) ? raw.join("/") : raw || "", ip = addressOf(req);
  try {
    if (flooding(ip) || isBlocked(ip)) return res.status(429).json(BUSY);
    if (req.method === "POST" && otherSite(req.headers.origin, req.headers["x-forwarded-host"] || req.headers.host)) return res.status(403).json({ error: "Wrong site." });
    if (Number(req.headers["content-length"]) > MAX_BODY) return res.status(413).json({ error: "Too big." });
    let body; try { body = req.body; if (typeof body === "string") body = JSON.parse(body); } catch { return res.status(400).json({ error: "That request couldn't be read." }); }
    if (body && JSON.stringify(body).length > MAX_BODY) return res.status(413).json({ error: "Too big." });
    if (req.method === "POST" && await overLimit(ip, path)) return res.status(429).json(BUSY);
    const r = await handle(req.method, path, body || {}, store);
    if ((r.status === 403 || r.status === 404) && await used("bad", ip)) block(ip, (Math.floor(Date.now() / WINDOW) + 1) * WINDOW);
    return res.status(r.status).json(r.json);
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: "Server error." });
  }
}
