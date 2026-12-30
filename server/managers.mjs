// Managers you can win on penalties. Each one is as good as the next: what differs is how they want to play.
//   style, mind, f  the tactics they suit. Their bonus only counts while the team plays that way.
//   att, def, mid   rating points added to the team; tire: how fast legs go; passes: extra passes in a move
// The special ones (corner, winback, late, flexible, supersub) are explained in match.mjs.
const ROWS = [
  ["GUARDIOLA", "Pep Guardiola", "ESP", "Tiki-taka", "Endless passing that wears the other team down.", { style: "possession", att: 1, def: 3, mid: 9, tire: 0.75, passes: 2 }],
  ["MOURINHO", "José Mourinho", "POR", "Counter-attack", "Sit tight, win the ball, break at speed.", { style: "counter", att: 7, def: 9 }],
  ["ARTETA", "Mikel Arteta", "ESP", "Set-piece kings", "Control the ball, and turn near misses into corners.", { style: "possession", def: 2, corner: 0.4 }],
  ["KLOPP", "Jürgen Klopp", "GER", "Gegenpress", "Lose the ball, then win it straight back.", { style: "press", att: 5, def: 4, winback: 0.2 }],
  ["FERGUSON", "Alex Ferguson", "SCO", "Fergie time", "If you aren't winning after 70 minutes, everyone pours forward.", { late: 34, att: 2, def: 1 }],
  ["ANCELOTTI", "Carlo Ancelotti", "ITA", "Calm control", "Nothing fancy: a balanced team that's good at everything.", { mind: "balanced", att: 4, def: 4, mid: 3 }],
  ["SIMEONE", "Diego Simeone", "ARG", "Iron defence", "Defend deep, suffer together, and nick a goal.", { mind: "defend", att: 3, def: 7 }],
  ["MICHELS", "Rinus Michels", "NED", "Total football", "Anyone can play anywhere, with hardly any loss.", { att: 6, def: 6, flexible: 0.25 }],
  ["WENGER", "Arsène Wenger", "FRA", "Beautiful football", "Quick passing and lots of goals.", { style: "possession", att: 9, def: 1, mid: 2 }],
  ["BIELSA", "Marcelo Bielsa", "ARG", "Non-stop press", "Everyone runs, all the time. Legs go quickly.", { style: "press", att: 7, def: 3, mid: 5, tire: 1.2 }],
  ["WIEGMAN", "Sarina Wiegman", "NED", "Super subs", "One extra sub, and players who come on play above themselves.", { att: 5, def: 5, supersub: 14 }],
  ["CONTE", "Antonio Conte", "ITA", "Wing-back runs", "Two at the back in a 2-1-1, and both join the attack.", { f: "2-1-1", att: 8, def: 1, mid: 3 }],
];
export const MANAGERS = ROWS.map(([shirt, name, nat, tactic, about, boost]) => ({ shirt, name, nat, tactic, about, boost }));
