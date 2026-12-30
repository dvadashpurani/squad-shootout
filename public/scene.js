// The floodlit penalty scene. app.js moves the ball and keeper by setting data-shot and data-dive on its wrapper.
const each = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join("");
const rnd = i => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5; return x - Math.floor(x); }; // same crowd every time
const CROWD = ["#26346f", "#30408a", "#3b4d9c", "#4a5cae", "#8b98d6", "#5a3f7a", "#7d3a55"];

const limb = (d, w, colour) => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const SKIN = "#c68e67", BOOT = "#0d1430";
const body = `
  <path d="M377 198c7-6 14-8 23-8s16 2 23 8l-5 26 0 20h-36l0-20z" fill="var(--kc)"/><path d="M400 190c9 0 16 2 23 8l-5 26v20h-12c4-16 4-38-6-54z" fill="#000" opacity=".14"/>
  <rect x="394" y="182" width="12" height="11" rx="4" fill="${SKIN}"/><ellipse cx="400" cy="173" rx="10.5" ry="12.5" fill="${SKIN}"/><path d="M389 172c-1-11 4-15 11-15s12 4 11 15c-2-5-5-7-11-7s-9 2-11 7z" fill="#24170f"/>
  <text x="400" y="225" text-anchor="middle" font-family="Archivo,Arial" font-weight="800" font-size="19" fill="#fff">1</text>`;
const legs = (l, r) => limb(l[0], 14, SKIN) + limb(r[0], 14, SKIN) + `<path d="M381 240h38l5 24-18 2-6-12-6 12-18-2z" fill="#111a3d"/>` + limb(l[1], 11, "var(--kc)") + limb(r[1], 11, "var(--kc)") + limb(l[2], 9, BOOT) + limb(r[2], 9, BOOT);
const glove = (x, y) => `<circle cx="${x}" cy="${y}" r="8" fill="#f4f6ff"/><circle cx="${x}" cy="${y}" r="8" fill="none" stroke="#0d1430" stroke-opacity=".35" stroke-width="1.5"/>`;

export const SCENE = `<svg viewBox="0 0 800 420" aria-hidden="true">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070c24"/><stop offset="1" stop-color="#1a2a66"/></linearGradient>
    <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f7a3f"/><stop offset="1" stop-color="#2f9e52"/></linearGradient>
    <linearGradient id="post" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#c4cbe4"/></linearGradient>
    <radialGradient id="lamp"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".25" stop-color="#cfe0ff" stop-opacity=".45"/><stop offset="1" stop-color="#9dbbff" stop-opacity="0"/></radialGradient>
    <radialGradient id="spot" cx=".5" cy=".35" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient>
    <radialGradient id="leather" cx=".38" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#e3e7f3"/><stop offset="1" stop-color="#a7afc9"/></radialGradient>
    <pattern id="mesh" width="13" height="11" patternUnits="userSpaceOnUse"><path d="M0 0h13M0 0v11" stroke="#fff" stroke-opacity=".34" stroke-width="1.1" fill="none"/></pattern>
  </defs>
  <rect width="800" height="250" fill="url(#sky)"/>
  <g>${each(330, i => { const row = Math.floor(i / 55), x = (i % 55) * 15 + (row % 2) * 7; return `<circle cx="${(x + rnd(i) * 3).toFixed(1)}" cy="${72 + row * 19}" r="${5 + (row > 3 ? 1 : 0)}" fill="${CROWD[Math.floor(rnd(i + 9) * CROWD.length)]}"/>`; })}</g>
  <rect y="60" width="800" height="150" fill="url(#sky)" opacity=".35"/>
  <circle cx="90" cy="26" r="120" fill="url(#lamp)"/><circle cx="710" cy="26" r="120" fill="url(#lamp)"/>
  <g fill="#fff">${[90, 710].map(x => each(8, i => `<rect x="${x - 30 + (i % 4) * 16}" y="${16 + Math.floor(i / 4) * 12}" width="12" height="8" rx="2"/>`)).join("")}</g>
  <rect y="186" width="800" height="50" fill="#1d4fd8"/><rect y="186" width="800" height="3" fill="#7ea2ff"/>
  <g font-family="Archivo,Arial" font-weight="800" font-size="24" fill="#fff">${[70, 400, 730].map(x => `<text x="${x}" y="220" text-anchor="middle">SQUAD SHOOTOUT</text>`).join("")}</g>
  <rect y="234" width="800" height="186" fill="url(#grass)"/>
  <g fill="#000" opacity=".09">${each(6, i => `<path d="M${-240 + i * 230} 420L${88 + i * 114} 234h57l${i * 1 + 56 - 20} 186z"/>`)}</g>
  <path d="M0 296h800M96 296-30 420M704 296l126 124" stroke="#fff" stroke-opacity=".9" stroke-width="4" fill="none"/>
  <g class="net"><path d="M160 130l28 22v124l-28 20zM640 130l-28 22v124l28 20z" fill="url(#mesh)"/><path d="M160 130h480l-28 22H188z" fill="url(#mesh)"/><rect x="188" y="152" width="424" height="124" fill="url(#mesh)"/><path d="M188 276V152h424v124" stroke="#fff" stroke-opacity=".5" stroke-width="2" fill="none"/></g>
  <g class="zones"><path data-zone="left" d="M160 130h160v166H160z"/><path data-zone="centre" d="M320 130h160v166H320z"/><path data-zone="right" d="M480 130h160v166H480z"/></g>
  <path d="M160 298V130h480v168" fill="none" stroke="url(#post)" stroke-width="9" stroke-linejoin="round"/>
  <ellipse class="kshade" cx="400" cy="299" rx="44" ry="6" fill="#000" opacity=".3"/>
  <g class="keeper">
    <g class="ready">${legs(["M390 256l-9 20", "M381 276l-3 14", "M378 295l-6 1"], ["M410 256l9 20", "M419 276l3 14", "M422 295l6 1"])}${limb("M381 201l-18 18-8 19", 12, "var(--kc)")}${limb("M419 201l18 18 8 19", 12, "var(--kc)")}${body}${glove(353, 243)}${glove(447, 243)}</g>
    <g class="dive">${legs(["M392 256l-3 21", "M389 277l0 14", "M389 296l-5 1"], ["M408 256l6 19", "M414 275l-2 15", "M412 295l5 1"])}${limb("M382 200l-6-26 8-26", 12, "var(--kc)")}${limb("M418 200l6-26-8-26", 12, "var(--kc)")}${body}${glove(386, 141)}${glove(414, 141)}</g>
  </g>
  <ellipse cx="400" cy="398" rx="8" ry="3" fill="#fff" opacity=".9"/><ellipse class="bshade" cx="400" cy="399" rx="19" ry="4.5" fill="#000" opacity=".3"/>
  <g class="ball"><circle cx="400" cy="380" r="18" fill="url(#leather)"/><path d="M400 371.500l8 5.8-3 9.400h-10l-3-9.400z" fill="#141c40"/><path d="M400 371.500v-7M408 377.300l7-2.500M405 386.700l4.5 6M395 386.700l-4.5 6M392 377.300l-7-2.5" stroke="#141c40" stroke-width="1.6"/><path d="M394 363.200l6 3.3 6-3.300M417.5 376l-3 -1.5 .5 9M382.5 376l3-1.5-.5 9M409 395.500l.5-3 6-3M391 395.500l-.5-3-6-3" fill="none" stroke="#141c40" stroke-width="2.2"/></g>
  <rect width="800" height="420" fill="url(#spot)"/></svg>`;
