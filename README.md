# Squad Shootout

A multiplayer football game for 2 to 8 friends. One of you hosts a room, everyone joins with a 5-letter code, and you fight over star players from the penalty spot.

## How a game goes

1. **The draft.** Each penalty has a star card on it. The shooter and the keeper secretly choose left, centre or right. If they choose differently it's a goal and the shooter gets the star. If they match, it's saved and the keeper gets the star.
2. **Your squad.** Six start: a goalkeeper, two defenders, a midfielder and two forwards. Two more sit on the bench. Your best players start, and gaps are filled by an academy kid rated 55. If you win more than eight stars, the rest are up for grabs: anyone with a gap gets 20 seconds to pick them, and the game hands out what's left. Stars nobody has room for step in when someone misses a match.
3. **Calling it.** With three or more players, everyone else calls goal or save. A right call makes your academy kids better: +2 rating for a goal, +4 for a save, up to 75.
4. **The managers.** The last penalty is for two managers. The winner gets one and the other player gets the other, so nobody goes without. With more players there's one of these penalties for each pair, and an odd player out is given a manager. Each manager brings a way of playing.
5. **The cup.** A live six-a-side knockout, with you in charge. Better squads usually win, but not always.

Everyone takes the same number of penalties for the stars, and cards in the same round have similar ratings. With two or three players there are two rounds for each position, so you get four goes at a star goalkeeper: two shooting and two saving. With more players there's one goalkeeper round, so you get two.

| Players | Penalties for stars | For managers | Stars each, on average |
|---|---|---|---|
| 2 | 16 | 1 | 8 |
| 3 | 24 | 1 | 8 |
| 4 | 24 | 2 | 6 |
| 5 | 30 | 2 | 6 |
| 6 | 30 | 3 | 5 |
| 7 | 35 | 3 | 5 |
| 8 | 40 | 4 | 5 |

Bigger games have fewer each, so they don't drag on. To change that, edit `roundPositions` in `server/rules.mjs`.

Everyone can send emojis during penalties and matches. The Sound button at the top has separate volumes for the music and the crowd. Browsers keep a page silent until you tap or press a key.

If someone goes quiet, the game picks for them when the clock runs out. If they leave, a computer player takes over.

### Running your team

You get 20 seconds to set up before kick-off (less if everyone presses "I'm ready"), and half-time lasts 10. During play, a change counts from the next break, a few seconds later.

- **Formation:** 2-1-2, 2-2-1, 3-1-1 or 1-2-2. Pick the one that suits your stars: someone out of position loses 18 to 38 rating points.
- **Approach:** defend, balanced or attack. Attacking means more goals at both ends.
- **Style:** high press beats possession, possession beats counter, counter beats high press. You can see the other team's style above the pitch.
- **Subs:** two a match, one for each player on the bench, and nobody comes back on. Players tire, and pressing tires them faster.
- **Cards:** a second yellow is a red. After a red card you're a player short: you can move the gap to another position, but not fill it. Expect one or two yellows a match, and a red in about one match in six.
- **Injuries:** a hurt player loses 20 rating points until you sub them, in about one match in four.
- **Penalties:** if a match ends level, you take the penalties yourselves, as in the draft: one of you shoots, the other dives, and you have 10 seconds to choose. It's five each, then sudden death. Your best players go first, and your goalkeeper stays in goal. The match speed makes no difference here.
- **Next round:** anyone sent off or hurt misses it.
- **Speed:** the host can play the matches at 1x, 2x or 3x. It counts for everyone, because all matches share one clock. Half-time gets shorter too.

| Manager | Known for | What it does |
|---|---|---|
| Pep Guardiola | Tiki-taka | Longer passing moves and more of the ball, with possession |
| José Mourinho | Counter-attack | Stronger defence and quick breaks, with counter |
| Mikel Arteta | Set-piece kings | Many more corners, with possession |
| Jürgen Klopp | Gegenpress | Often wins the ball straight back, with high press |
| Alex Ferguson | Fergie time | A big attacking push after 70 minutes if you aren't winning |
| Carlo Ancelotti | Calm control | A little better at everything, with a balanced approach |
| Diego Simeone | Iron defence | Very hard to score against, when defending |
| Rinus Michels | Total football | Players lose very little when out of position |
| Arsène Wenger | Beautiful football | Much stronger attack, with possession |
| Marcelo Bielsa | Non-stop press | Stronger everywhere but tires quickly, with high press |
| Sarina Wiegman | Super subs | Subs play far above their rating |
| Antonio Conte | Wing-back runs | Stronger attack in a 3-1-1 |

They are all about equally strong. The tests play thousands of matches to check that.

## Play it

You need [Node.js](https://nodejs.org) 18 or newer. There is nothing else to install.

**On this computer only** (use two browser tabs, or add computer players):

```powershell
npm run dev
```

Open http://localhost:8770.

**With friends on the same Wi-Fi:**

```powershell
npm run wifi
```

It prints an address like `http://192.168.1.20:8770`. Open that one yourself, host a room, and send the invite link. If Windows asks about the firewall, allow private networks. Campus and guest Wi-Fi often block devices from reaching each other; use the online version there.

**With friends anywhere:** the game is online at https://squad-shootout.vercel.app. Host a room there and send the invite link.

To publish changes, run this in the game's folder:

```powershell
npx vercel deploy --prod
```

Rooms are kept in a free Upstash Redis database, connected in the Vercel project's Storage tab. The free plan allows 500,000 commands and 10 GB a month. An eight-player game uses about 9,000 commands, a two-player game about 700.

### How it's protected

- The server decides everything: goals, saves, cards and scores. A page is never told another player's choice, and match events are sent at most a few seconds early so the pitch can move smoothly.
- Each player has a secret token for their own seat. A room code alone lets someone join, so share it only with friends.
- Limits per network address, every 10 minutes: 20 new rooms, 100 joins, and 120 wrong codes or tokens. A whole class on one Wi-Fi network could reach the first two.
- Rooms delete themselves after a day. The game stores only the names people type.

`test/security.test.mjs` attacks the online version in all these ways. Run it after changing `api/` or `server/`.

## Change it

| File | What's in it |
|---|---|
| `server/cards.mjs` | The star players and their ratings |
| `server/managers.mjs` | The managers and their tactics |
| `server/match.mjs` | The live match: formations, styles, goals, cards and injuries |
| `server/shootout.mjs` | Penalties after a level match |
| `server/rules.mjs` | The draft, squads and cup |
| `server/rooms.mjs` | Rooms, turns and timers (`TIME` at the top) |
| `public/app.js`, `public/style.css` | The screens and how they look |
| `public/pitch.js`, `public/gaffer.js`, `public/fx.js` | The live pitch, the managers on the touchline, and confetti |
| `public/sound.js`, `public/sounds/` | When each sound plays and how loud, and the recordings |
| `public/players/` | The player and manager photos |
| `public/credits.html` | Who made each photo and sound, and its licence |
| `api/index.mjs`, `server/guard.mjs` | The online version's connection to Redis, and its limits |

**To add a star or manager,** add a line to `server/cards.mjs` or `server/managers.mjs`, then save a photo as `public/players/first-last.webp` (for example `kevin-de-bruyne.webp`, no accents). Use a cut-out with a transparent background, 360 by 400 pixels. Without a photo, the card shows a silhouette.

**Sounds:** they come from Freesound and OpenGameArt. Two of them need credit, so keep the sounds part of the credits page too.

**Photos:** they come from Wikimedia Commons, and most licences require credit, so keep the credits page and add a line to it for each new photo. The free licence covers the photo only. Players' names and faces and club badges have their own protections, so check those rights before you charge money for the game or advertise with it.

Run the tests after changing the rules:

```powershell
npm test
```
