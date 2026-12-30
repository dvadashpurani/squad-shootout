// Local server: the game plus the room API, with rooms kept in memory.
//   npm run dev    only this computer
//   npm run wifi   phones and laptops on the same Wi-Fi can join too
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { handle } from "../server/rooms.mjs";
import { memoryStore } from "./memory-store.mjs";
import { MAX_BODY, otherSite } from "../server/guard.mjs";

const pub = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public");
const PORT = Number(process.env.PORT || 8770), WIFI = process.argv.includes("--wifi");
const lan = WIFI ? Object.values(os.networkInterfaces()).flat().filter(a => a.family === "IPv4" && !a.internal).map(a => `http://${a.address}:${PORT}`) : [];
const store = memoryStore();
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml", ".webp": "image/webp", ".mp3": "audio/mpeg" };
// Same page policy as the live site (vercel.json), so a blocked script or font shows up here first.
const CSP = JSON.parse(fs.readFileSync(path.join(pub, "../vercel.json"), "utf8")).headers[0].headers[0].value;

http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const json = (status, data) => { res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" }); res.end(JSON.stringify(data)); };
  if (url.pathname.startsWith("/api/")) {
    try {
      if (req.method === "POST" && otherSite(req.headers.origin, req.headers.host)) return json(403, { error: "Wrong site." });
      let raw = "";
      for await (const chunk of req) { raw += chunk; if (raw.length > MAX_BODY) return json(413, { error: "Too big." }); }
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { /* treated as empty */ }
      const r = await handle(req.method, url.pathname, body, store);
      return json(r.status, r.json);
    } catch (e) { console.error(e); return json(500, { error: "Server error." }); }
  }
  let file;
  try { file = path.join(pub, url.pathname === "/" ? "index.html" : path.normalize(decodeURIComponent(url.pathname))); } catch { res.writeHead(400).end(); return; }
  if (!file.startsWith(pub + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end("Not found"); return; }
  res.writeHead(200, { "Content-Type": types[path.extname(file)] || "application/octet-stream", "Cache-Control": "no-cache", "Content-Security-Policy": CSP });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, WIFI ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Squad Shootout is running at http://localhost:${PORT}`);
  if (lan.length) console.log(`Friends on the same Wi-Fi open: ${lan.join("  or  ")}\nOpen that address yourself too, so the invite link you copy works for them.`);
  console.log("Press Ctrl+C to stop.");
});
