// The player cards: photo cut-outs on a gold, silver or icon card, with a drawn flag.
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/* ---------- Flags, simplified for tiny sizes (30 x 20) ---------- */
const rows = (...c) => c.map((x, i) => `<rect y="${i * 20 / c.length}" width="30" height="${20 / c.length + 0.1}" fill="${x}"/>`).join("");
const cols = (...c) => c.map((x, i) => `<rect x="${i * 30 / c.length}" width="${30 / c.length + 0.1}" height="20" fill="${x}"/>`).join("");
const star = (x, y, r, fill) => `<path fill="${fill}" d="M${Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.4 : r; return `${(x + q * Math.cos(a)).toFixed(2)} ${(y + q * Math.sin(a)).toFixed(2)}`; }).join("L")}z"/>`;
const cross = (bg, arm, x, w) => `<rect width="30" height="20" fill="${bg}"/><path d="M0 10h30M${x} 0v20" stroke="${arm}" stroke-width="${w}"/>`;
const FLAG = {
  ARG: rows("#74acdf", "#fff", "#74acdf") + `<circle cx="15" cy="10" r="2.2" fill="#f6b40e"/>`,
  BRA: `<rect width="30" height="20" fill="#009739"/><path d="M15 2.5 27 10 15 17.5 3 10z" fill="#fedd00"/><circle cx="15" cy="10" r="4.2" fill="#012169"/>`,
  POR: `<rect width="30" height="20" fill="#da291c"/><rect width="12" height="20" fill="#046a38"/><circle cx="12" cy="10" r="3.6" fill="#ffe900"/><circle cx="12" cy="10" r="2" fill="#fff"/>`,
  NED: rows("#ae1c28", "#fff", "#21468b"), FRA: cols("#0055a4", "#fff", "#ef4135"), GER: rows("#111", "#d00", "#ffce00"), ITA: cols("#008c45", "#f4f5f0", "#cd212a"),
  BEL: cols("#111", "#fdda24", "#ef3340"), POL: rows("#fff", "#dc143c"), CIV: cols("#ff8200", "#fff", "#009a44"),
  ESP: `<rect width="30" height="20" fill="#aa151b"/><rect y="5" width="30" height="10" fill="#f1bf00"/>`,
  SCO: `<rect width="30" height="20" fill="#0065bf"/><path d="M0 0l30 20M30 0L0 20" stroke="#fff" stroke-width="3.6"/>`,
  NOR: cross("#ba0c2f", "#fff", 10, 5) + `<path d="M0 10h30M10 0v20" stroke="#00205b" stroke-width="2.5"/>`, DEN: cross("#c8102e", "#fff", 10, 3), ENG: cross("#fff", "#ce1124", 15, 4),
  EGY: rows("#ce1126", "#fff", "#111") + `<circle cx="15" cy="10" r="2" fill="#c09300"/>`,
  URU: rows("#fff", "#0038a8", "#fff", "#0038a8", "#fff", "#0038a8", "#fff", "#0038a8", "#fff") + `<rect width="11" height="11.1" fill="#fff"/><circle cx="5.5" cy="5.5" r="3.2" fill="#fcd116"/>`,
  CMR: cols("#007a5e", "#ce1126", "#fcd116") + star(15, 10, 3.2, "#fcd116"), MAR: `<rect width="30" height="20" fill="#c1272d"/>` + star(15, 10, 5, "#006233"),
  KOR: `<rect width="30" height="20" fill="#fff"/><path d="M10.5 10a4.5 4.5 0 019 0z" fill="#cd2e3a"/><path d="M10.5 10a4.5 4.5 0 009 0z" fill="#0047a0"/><path d="M4 5l3-2.500M23 2.5 26 5M4 15l3 2.500M23 17.500l3-2.5" stroke="#111" stroke-width="1.8"/>`,
  CRO: rows("#f00", "#fff", "#171796") + `<rect x="12" y="5.5" width="6" height="7" fill="#fff"/><path d="M12 5.500h2v2.300h-2zM16 5.500h2v2.300h-2zM14 7.800h2v2.300h-2zM12 10.100h2v2.400h-2zM16 10.100h2v2.400h-2z" fill="#f00"/>`,
  CZE: rows("#fff", "#d7141a") + `<path d="M0 0l15 10L0 20z" fill="#11457e"/>`, URS: `<rect width="30" height="20" fill="#cc0000"/><path d="M8.6 5.4a3.7 3.7 0 1 1-5 5.2M4.6 6.6l5.2 5.6M3.6 8l2.4-2.4" fill="none" stroke="#ffd700" stroke-width="1.3"/>` + star(7, 2.9, 1.5, "#ffd700"),
};
export const flag = nat => `<svg class="flag" viewBox="0 0 30 20" role="img" aria-label="${nat}">${FLAG[nat] || rows("#888")}</svg>`;

const POS = { GK: "Goalkeeper", DEF: "Defender", MID: "Midfielder", FWD: "Forward", MGR: "Manager" };
const tier = r => (r >= 93 ? "icon" : r >= 90 ? "gold" : "silver");
const KID = `<svg class="kid" viewBox="0 0 60 60" aria-hidden="true"><circle cx="30" cy="20" r="11"/><path d="M8 60c0-18 9-25 22-25s22 7 22 25z"/></svg>`;

// One card at any size: everything inside scales with its width.
export function card(c, cls = "") {
  if (c.pos === "MGR") return `<div class="card boss ${cls}" role="img" aria-label="Manager: ${esc(c.name)}, ${esc(c.tactic)}" title="${esc(c.name)}"><div class="face">${KID}<img src="players/${c.img}.webp" alt="" width="360" height="400" decoding="async"><div class="meta"><i>MGR</i>${flag(c.nat)}</div><div class="plate"><strong${c.shirt.length > 9 ? ` class="long"` : ""}>${esc(c.shirt)}</strong></div></div></div>`;
  if (c.academy) return `<div class="card academy ${cls}" role="img" aria-label="${POS[c.pos] || "Any position"}: academy player, rated ${c.rating}"><div class="face">${KID}<div class="meta"><b>${c.rating}</b><i>${c.pos}</i></div><div class="plate"><strong>ACADEMY</strong></div></div></div>`;
  return `<div class="card ${tier(c.rating)} ${cls}" role="img" aria-label="${esc(c.name)}, ${POS[c.pos]}, ${c.nat}, rated ${c.rating}" title="${esc(c.name)}"><div class="face">${KID}<img src="players/${c.img}.webp" alt="" width="360" height="400" decoding="async"><div class="meta"><b>${c.rating}</b><i>${c.pos}</i>${flag(c.nat)}</div><div class="plate"><strong${c.shirt.length > 9 ? ` class="long"` : ""}>${esc(c.shirt)}</strong></div></div></div>`;
}
