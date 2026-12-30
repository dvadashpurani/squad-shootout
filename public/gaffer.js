// The managers on the touchline: a photo (or a cap, if the team has no manager) on a drawn body with arms that move.
// A mood sets the pose, in style.css under "Managers". An emoji pops up beside them.
const LOOKS = {
  // What each big moment does: first the manager of the team it happened to, then the other one.
  goal: [["joy", "🤩", "🎉", "🕺"], ["rage", "😡", "🤬", "😤"]],
  save: [["agony", "🤦", "😩", "😱"], ["clap", "👏", "😌", "💪"]],
  miss: [["agony", "😱", "🤦", "😩"], ["clap", "😅", "😌", "😮"]],
  yellow: [["arms", "🙄", "😤", "🤷"], ["point", "😠", "🗣️", "😒"]],
  red: [["rage", "🤬", "😡", "🤯"], ["clap", "😏", "👏", "😮"]],
  hurt: [["worry", "😟", "😰", "🙏"], null],
  sub: [["clap", "👏", "💪", "👍"], null],
  plan: [["point", "📣", "🗣️", "🧠"], null],
  penGoal: [["joy", "💪", "🙌", "😤"], ["worry", "😬", "😰", "🙏"]],
  penMiss: [["agony", "🤦", "😭", "😩"], ["joy", "🙌", "🤩", "🥳"]],
};
const HEAVY = ["agony", "🤦", "😩", "😭"]; // conceding again when already behind: past anger

const arm = (side, x) => `<g class="arm ${side}" style="transform-origin:${x}px 70px"><path d="M${x} 70v25" stroke="#1d2748" stroke-width="13" stroke-linecap="round"/><g class="fore" style="transform-origin:${x}px 95px"><path d="M${x} 95v18" stroke="#243056" stroke-width="11.5" stroke-linecap="round"/><circle cx="${x}" cy="119" r="6.6" fill="#dcae8f"/></g></g>`;
const figure = (i, boss) => `<svg viewBox="0 0 120 170" aria-hidden="true"><defs><clipPath id="gh${i}"><circle cx="60" cy="33" r="23"/></clipPath><linearGradient id="gb${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eef1fc"/><stop offset="1" stop-color="#aab4d8"/></linearGradient></defs>
  <ellipse cx="60" cy="165" rx="32" ry="5" fill="#0006"/>
  <g class="bod"><path d="M50 116v42M70 116v42" stroke="#11182f" stroke-width="13"/><path d="M41 162h15M64 162h15" stroke="#05070f" stroke-width="7" stroke-linecap="round"/>
    <path d="M60 58c-14 0-25 4-26 15l3 50h46l3-50c-1-11-12-15-26-15z" fill="#26325c"/><path d="M60 62v61" stroke="#151d3a" stroke-width="2"/><path d="M52 60l8 13 8-13z" fill="#fff"/>
    ${arm("l", 38)}${arm("r", 82)}
    <g class="head"><circle cx="60" cy="33" r="25" fill="var(--c)"/><circle cx="60" cy="33" r="23" fill="url(#gb${i})"/>${boss
      ? `<image href="players/${boss.img}.webp" x="25" y="6" width="70" height="78" clip-path="url(#gh${i})"/>`
      : `<g clip-path="url(#gh${i})"><circle cx="60" cy="35" r="15" fill="#dcae8f"/><path d="M36 62c4-10 14-13 24-13s20 3 24 13z" fill="#26325c"/><path d="M43 31c0-13 7-18 17-18s17 5 17 18z" fill="var(--c)"/><path d="M41 31h38" stroke="#0004" stroke-width="4"/><circle cx="54" cy="38" r="1.8" fill="#33210a"/><circle cx="66" cy="38" r="1.8" fill="#33210a"/><path d="M55 45h10" stroke="#8a4b35" stroke-width="2" stroke-linecap="round"/></g>`}<circle class="hot" cx="60" cy="33" r="23" fill="#ff2b1c"/></g>
    <path d="M42 60c8 8 28 8 36 0" fill="none" stroke="var(--c)" stroke-width="9" stroke-linecap="round"/><path d="M71 64l3 24" stroke="var(--c)" stroke-width="9"/><path d="M71.500 72l8-1M73 80l8-1" stroke="#fff" stroke-width="3"/></g></svg><span class="say"></span>`;

export function gaffers(host) {
  const people = [0, 1].map(i => { const el = document.createElement("div"); el.className = "gaf"; el.dataset.side = i; host.append(el); return { el, who: undefined, until: 0, rest: "idle" }; });
  const any = list => list[Math.floor(Math.random() * list.length)];
  function pose(p, mood, emoji) {
    p.el.dataset.mood = mood; const say = p.el.querySelector(".say"); if (!say) return;
    say.textContent = emoji; say.classList.remove("up"); if (emoji) { void say.offsetWidth; say.classList.add("up"); }
  }
  return {
    set(i, boss, colour) {
      const p = people[i], who = boss ? boss.img : null; p.el.style.setProperty("--c", colour);
      if (p.who !== who) { p.who = who; p.el.innerHTML = figure(i, boss); p.el.title = boss ? boss.name : ""; pose(p, p.rest, ""); }
    },
    // kind: a key of LOOKS. side: whose moment it is. behind: how many goals the other team is losing by, after a goal.
    react(kind, side, ms, behind = 0) {
      LOOKS[kind].forEach((look, k) => {
        if (!look) return; if (k && kind === "goal" && behind > 1) look = HEAVY;
        const p = people[k ? 1 - side : side]; p.until = performance.now() + ms; pose(p, look[0], any(look.slice(1)));
      });
    },
    // How they stand when nothing is happening.
    rest(i, mood, emoji = "") { const p = people[i]; if (p.rest !== mood) { p.rest = mood; p.emoji = emoji; p.until = Math.min(p.until, performance.now() + 900) || 1; } },
    tick() { for (const p of people) if (p.until && performance.now() > p.until) { p.until = 0; pose(p, p.rest, p.emoji || ""); } },
  };
}
