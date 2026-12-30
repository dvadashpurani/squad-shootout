import { MANAGERS } from "./managers.mjs";

// The star cards. Ratings are our own opinion: change them, or add rows, as you like.
// [name on the shirt, full name, position, rating, country, shirt number]
const ROWS = [
  ["PELÉ", "Pelé", "FWD", 97, "BRA", 10],
  ["MESSI", "Lionel Messi", "FWD", 97, "ARG", 10],
  ["RONALDO", "Cristiano Ronaldo", "FWD", 96, "POR", 7],
  ["R9", "Ronaldo Nazário", "FWD", 95, "BRA", 9],
  ["CRUYFF", "Johan Cruyff", "FWD", 95, "NED", 14],
  ["EUSÉBIO", "Eusébio", "FWD", 93, "POR", 13],
  ["VAN BASTEN", "Marco van Basten", "FWD", 93, "NED", 9],
  ["MBAPPÉ", "Kylian Mbappé", "FWD", 92, "FRA", 10],
  ["HENRY", "Thierry Henry", "FWD", 92, "FRA", 12],
  ["NEYMAR", "Neymar Jr", "FWD", 91, "BRA", 10],
  ["HAALAND", "Erling Haaland", "FWD", 91, "NOR", 9],
  ["LEWANDOWSKI", "Robert Lewandowski", "FWD", 91, "POL", 9],
  ["YAMAL", "Lamine Yamal", "FWD", 90, "ESP", 19],
  ["SALAH", "Mohamed Salah", "FWD", 90, "EGY", 10],
  ["SUÁREZ", "Luis Suárez", "FWD", 90, "URU", 9],
  ["ETO'O", "Samuel Eto'o", "FWD", 90, "CMR", 9],
  ["DROGBA", "Didier Drogba", "FWD", 89, "CIV", 11],
  ["SON", "Son Heung-min", "FWD", 88, "KOR", 7],

  ["MARADONA", "Diego Maradona", "MID", 97, "ARG", 10],
  ["ZIDANE", "Zinedine Zidane", "MID", 95, "FRA", 10],
  ["RONALDINHO", "Ronaldinho", "MID", 93, "BRA", 10],
  ["INIESTA", "Andrés Iniesta", "MID", 93, "ESP", 6],
  ["XAVI", "Xavi", "MID", 93, "ESP", 8],
  ["MODRIĆ", "Luka Modrić", "MID", 91, "CRO", 10],
  ["DE BRUYNE", "Kevin De Bruyne", "MID", 91, "BEL", 7],
  ["KAKÁ", "Kaká", "MID", 91, "BRA", 8],
  ["PIRLO", "Andrea Pirlo", "MID", 91, "ITA", 21],
  ["KROOS", "Toni Kroos", "MID", 90, "GER", 8],
  ["RODRI", "Rodri", "MID", 90, "ESP", 16],
  ["BELLINGHAM", "Jude Bellingham", "MID", 90, "ENG", 10],
  ["GERRARD", "Steven Gerrard", "MID", 89, "ENG", 4],
  ["PEDRI", "Pedri", "MID", 89, "ESP", 20],

  ["BECKENBAUER", "Franz Beckenbauer", "DEF", 95, "GER", 5],
  ["MALDINI", "Paolo Maldini", "DEF", 95, "ITA", 3],
  ["BARESI", "Franco Baresi", "DEF", 93, "ITA", 6],
  ["MOORE", "Bobby Moore", "DEF", 93, "ENG", 6],
  ["CAFU", "Cafu", "DEF", 92, "BRA", 2],
  ["R. CARLOS", "Roberto Carlos", "DEF", 91, "BRA", 6],
  ["RAMOS", "Sergio Ramos", "DEF", 91, "ESP", 15],
  ["VAN DIJK", "Virgil van Dijk", "DEF", 91, "NED", 4],
  ["CANNAVARO", "Fabio Cannavaro", "DEF", 91, "ITA", 5],
  ["PUYOL", "Carles Puyol", "DEF", 90, "ESP", 5],
  ["HAKIMI", "Achraf Hakimi", "DEF", 89, "MAR", 2],
  ["MARCELO", "Marcelo", "DEF", 88, "BRA", 12],

  ["YASHIN", "Lev Yashin", "GK", 95, "URS", 1],
  ["BUFFON", "Gianluigi Buffon", "GK", 93, "ITA", 1],
  ["NEUER", "Manuel Neuer", "GK", 92, "GER", 1],
  ["CASILLAS", "Iker Casillas", "GK", 91, "ESP", 1],
  ["SCHMEICHEL", "Peter Schmeichel", "GK", 91, "DEN", 1],
  ["KAHN", "Oliver Kahn", "GK", 91, "GER", 1],
  ["ČECH", "Petr Čech", "GK", 90, "CZE", 1],
  ["ALISSON", "Alisson Becker", "GK", 90, "BRA", 1],
  ["COURTOIS", "Thibaut Courtois", "GK", 90, "BEL", 1],
  ["VAN DER SAR", "Edwin van der Sar", "GK", 89, "NED", 1],
  ["DONNARUMMA", "Gianluigi Donnarumma", "GK", 89, "ITA", 1],
  ["MARTÍNEZ", "Emiliano Martínez", "GK", 88, "ARG", 23],
];

// The photo for "Kevin De Bruyne" is public/players/kevin-de-bruyne.webp. A card without one shows a silhouette.
export const photoName = name => name.normalize("NFD").replace(/[\u0300-\u036f']/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
const STARS = ROWS.map(([shirt, name, pos, rating, nat, no]) => ({ shirt, name, pos, rating, nat, no }));
// Managers sit after the players. They have no rating of their own.
export const CARDS = [...STARS, ...MANAGERS.map(m => ({ ...m, pos: "MGR", rating: 0 }))].map((c, id) => ({ id, ...c, img: photoName(c.name) }));
