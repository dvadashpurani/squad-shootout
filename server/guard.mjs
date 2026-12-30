// Checks made before a request reaches the game. Used by the online version, and partly by the local server.
export const MAX_BODY = 4096; // bytes: the biggest real request is a line-up, far smaller than this

// Browsers send the address of the page that made the request. Another website's pages may not use this game's API.
export function otherSite(origin, host) { if (!origin) return false; try { return new URL(origin).host !== host; } catch { return true; } }

// A first brake on floods, in this server's memory so it costs no database calls: 1000 requests in 10 seconds from one
// network address. Vercel runs several copies of the server and each counts alone, so a flood spread over them gets further.
const FLOOD = { every: 10e3, most: 1000 }, counts = new Map(), blocked = new Map();
const tidy = (map, now, until) => { if (map.size > 20000) { for (const [k, v] of map) if (now >= until(v)) map.delete(k); if (map.size > 20000) map.clear(); } };
export function flooding(ip, now = Date.now()) {
  let c = counts.get(ip); if (!c || now >= c.until) { tidy(counts, now, v => v.until); counts.set(ip, c = { n: 0, until: now + FLOOD.every }); }
  return ++c.n > FLOOD.most;
}
// Addresses that have used up a limit counted in the database. Remembered here, so turning them away is free.
export function block(ip, until, now = Date.now()) { tidy(blocked, now, v => v); blocked.set(ip, until); }
export const isBlocked = (ip, now = Date.now()) => now < (blocked.get(ip) || 0);
