# Moo-ve Quietly — Project Brief & Build Guide

> A daily, turn-based 3D stealth puzzle for Reddit. Bessie the cow sneaks into the farm at night to free her friends from their pens. Every friend she frees follows behind her in a line — and every cow in the line must stay out of the farmer's lantern light.

This file is the single source of truth for the project. Keep it in the repo root and update it as decisions change. If you use an AI coding assistant in VS Code, point it at this file first.

---

## 1. Hackathon facts (Reddit's Game of the Day Hackathon)

| Item | Detail |
|---|---|
| Deadline | **Tue Dec 8, 2026, 6:00 pm PT = Wed Dec 9, 9:00 am GMT+7** |
| Target submit date | **Sun Dec 6** (leave 2 days of buffer) |
| Judging | Dec 9 – Dec 16. Winners around Dec 17 |
| Platform | Must be built with **Devvit Web** and run as an **Interactive Post** on Reddit |
| Stage One | Pass/fail: fits the theme and uses Devvit properly |
| Stage Two | Four equally weighted criteria: **Delightful UX, Polish, Reddit-y, Daily Content**. Ties are broken by Delightful UX first |

### Required submission items
- [ ] App listing link: `developers.reddit.com/apps/{app-name}`
- [ ] Demo post in a **public subreddit with fewer than 200 members**, OR a private one with the `dr-admin-approve` app installed
- [ ] Text description of features and how to play
- [ ] **`README.md` in the app root** that explains the game and how to play
- [ ] Demo video **under 1 minute** on YouTube/Vimeo (optional but treat as required — judges may judge from video and images only)
- [ ] Optional: public repo link (we keep it private until judging ends)
- [ ] Optional: Developer feedback survey (separate $200 prize)

### Rules to respect
- **Do not publish** the app for review. Upload and playtest only.
- Use only assets we own or have licenses for (our Blender models, CC0 packs, code-generated sounds). No meme images, no copyrighted characters, no Reddit branding.
- Avoid on-the-nose Reddit theming (karma, Snoo, upvotes as jokes).

---

## 2. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Platform | Devvit Web | Required |
| Client | **Three.js + TypeScript + Vite** (Devvit Three.js starter) | Light, fast load inside Reddit, our prototype is already Three.js |
| Server | **Hono** + TypeScript (comes with the starter; it is not Express) | API routes for daily puzzles, scores, leaderboards |
| Storage | Devvit Redis | Leaderboards (sorted sets), streaks, user farms, counters |
| Models | Blender → `.glb` | Our own low-poly characters and props |
| Sound | Web Audio API (generated in code) | No licensing issues |
| Analytics | Devvit Journeys | Listed as a stand-out item in the hackathon brief |

> Godot stays an option for a future Steam/mobile version. For the hackathon, Three.js gives the smallest download and an official Devvit starter.

### Setup
Requires **Node 22**.

```bash
# Create the project from the Three.js starter (template short name confirmed: `threejs`).
# Note: `npm create devvit` needs a browser login. This repo was scaffolded directly from
# github.com/reddit/devvit-template-threejs instead, so just run `npm install` + `npm run login`.
npm create devvit@latest --template=threejs

npm run dev      # playtest live on Reddit in your test subreddit
npm run build    # build client + server
npm run deploy   # upload a new version (do NOT publish/launch)
```

Before the first run: create a private test subreddit for development (for example `r/moove_quietly_dev`).

> Devvit docs change often. If a command or API here doesn't match, the official docs and the starter template win. Update this file when you find a difference.

---

## 3. Project structure (target)

```
/
├─ MOO-VE-QUIETLY.md          ← this file
├─ README.md                  ← required for submission (players + judges)
├─ devvit.json                ← app config from the starter
├─ src/
│  ├─ shared/                 ← pure TypeScript, no DOM, no Three.js
│  │  ├─ types.ts
│  │  ├─ logic.ts             ← rules engine (step, caught, win)
│  │  ├─ solver.ts            ← BFS solver: validates levels + computes par
│  │  └─ levels/
│  │     ├─ pool.json         ← hand-made daily farms
│  │     └─ schedule.ts       ← which farms on which day
│  ├─ client/
│  │  ├─ main.ts              ← boot, screens, input
│  │  ├─ scene/               ← Three.js world, camera, lights
│  │  ├─ actors/              ← cow, farmer, dog (load .glb, animate)
│  │  ├─ ui/                  ← HUD, cards, speech bubbles, hints
│  │  ├─ audio.ts             ← Web Audio sound effects
│  │  └─ api.ts               ← calls to /api/*
│  └─ server/
│     ├─ index.ts             ← Express routes
│     ├─ daily.ts             ← today's puzzle, day number
│     ├─ scores.ts            ← replay validation + leaderboards
│     ├─ farms.ts             ← player-made farms
│     └─ redisKeys.ts
├─ public/models/             ← bessie.glb, daisy.glb, farmer.glb, dog.glb, hay.glb, ...
├─ tools/
│  ├─ blender/                ← modeling + export scripts
│  └─ validate-levels.ts      ← runs solver on every level in pool.json
└─ tests/
   └─ logic.test.ts
```

**Golden rule:** all game rules live in `src/shared/logic.ts` and are used by **both** client and server. The server re-runs every submitted move list to verify scores, so the leaderboard can't be faked.

---

## 4. Game design

### Core loop (one day)
1. Open the post → see **Day N**, tonight's friends to rescue, your streak.
2. Play **3 stages** (easy → medium → hard). Each stage: free the friend(s), reach the gate.
3. End card: stars per stage, total moves, rank, streak, share button, "New farm in Xh Ym".
4. Come back tomorrow.

### Board
- Grid: most farms are 7 columns × 9 rows. Sundays end on a Big Farm: stage 3 is 9 × 12 with three guards and two friends (`npx tsx tools/generate-levels.ts --big-only` makes just those, without touching other nights). On wide screens the camera follows Bessie on the big farm; the map button shows it all. Player-built farms stay 7 × 9.
- Tile legend:

| Char | Tile | Rules |
|---|---|---|
| `.` | Grass | Walkable |
| `T` | Tall grass | Walkable. **Cows standing here are hidden**, even inside light |
| `H` | Hay bale | Blocks movement **and** blocks light |
| `#` | Fence | Blocks movement and light |
| `S` | Start | Bessie starts here |
| `P` | Pen | A friend waits here. Stepping in frees her |
| `E` | Exit gate | Goal |

### Turn order
1. Player chooses **up / down / left / right / wait**.
2. Invalid moves (into hay, fence, a follower, or a guard) do nothing and don't count.
3. Bessie moves. The line follows (each cow takes the previous position of the one ahead).
4. If Bessie stepped into a pen, that friend is freed and joins **at the front of the line**, on the tile Bessie just left. The rest of the line does not move this turn.
5. **Caught check A:** any cow on a lit tile (current guard positions) and not on tall grass → caught. Any cow on a guard's tile → caught.
6. Guards take one step along their patrol path (ping-pong back and forth).
7. **Caught check B:** same check with the new guard positions.
8. **Win:** Bessie on the exit and all friends freed.

### Nightly twists (added Nov 14)
One twist per night, by UTC weekday. Stage 1 teaches it alone, stage 2 tests it, stage 3 combines it with hiding the herd. Every twist is visible on the board before it can catch you.

| Night | Twist | Rule | How it's shown |
|---|---|---|---|
| Mon | Sleeping dog (`Z` tile) | Blocks its tile. A cow that **ends a turn** orthogonally next to it wakes it: caught (`sleeper`). Passing by is fine. Tall grass doesn't help. | Dotted tiles around the dog, snoring bubbles |
| Tue | Flickering lantern (`flicker: N` on a guard, N ≥ 3) | The lantern is dark on turns where `t % N >= N - 2` (2 dark turns in a row; one dark turn would never open a gap because a tile must be safe now and next turn). | No light and no stripes on dark turns; the lantern visibly goes out |
| Wed | Sneezy friend (`sneezer: penIndex`, `sneezeEvery`, default 4) | Once she's in your line, on every turn number divisible by `sneezeEvery` she sneezes; any guard within 2 tiles (Manhattan, after the guard's step) hears it: caught (`sneeze`). Sleeping dogs sleep through it. | "*sniff*" 2 turns before, "Ah… ah…" plus pink earshot rings the turn before, then "ACHOO!" |
| Thu | Scarecrow (`C` tile) | Bessie pushes it one tile (Sokoban: never pull; only onto `.`/`T`/`S`, not onto cows, guards, other scarecrows or sleeping dogs). It blocks movement and lantern light. Guards walk through it. | A scarecrow model; pushes slide it with a scrape |
| Fri | **Cardboard grass** (`K` tile, added Nov 23): the troll night | Looks like tall grass and isn't: a cow on it in the light is caught (`fake` on the catch). Walkable like grass; you can drop hay on it. Generated by `tools/make-cardboard.ts` from the Friday levels, kept only when the fake grass raises par (solver-checked). | A flat painted cutout on a cardboard back and a little wooden stand, swaying like paper, among real bushy clumps. On a catch it topples over and the farmer brags ("Painted it myself.") |
| Sat/Sun | Classic | | |

The generator only keeps a twist level when the twist changes the solution (detour cost, a gap that is needed, a sneeze that costs moves, or a scarecrow the best route must push to make a shadow).

### Prototype (Nov 20): hay drops and the Goat
Hand-made "Goat night" (`goat-1..3` in `pool.json`), previewed offline with `?night=goat`. Not in the schedule yet.

- **Hay drops** (`bales: N` on a level): actions `hay-up/down/left/right` drop a bale on the tile next to Bessie. It uses the turn (Bessie stays, guards step). Only onto `.`/`T`, never onto a guard's patrol tile, a cow, a goat, a scarecrow or another bale. A dropped bale blocks walking and light like `H`. UI: Hay button (or H key), then a gold ring.
- **The Goat hiding in hay** (`G` tile): looks like hay (the tells: horn tips, one ear, the bale shuffles). Blocks walking and light while hidden. When a cow ends a turn next to him he jumps out ("BAAA!"), his tile opens and his shade is gone, checked the same turn.
- **The hungry Goat** (`M` tile): blocks walking, not light. Every turn, each dropped bale next to him takes a bite; after 2 bites (`GOAT_BITES`) it's eaten, before that turn's light check. So a bale next to him covers you for the turn you drop it and the next.
- A catch is flagged `goat` when his trick did it (he popped/ate this turn, or the hay he ate / pretended to be would have hidden you). The caught card then shows his notebook page, and he gloats.

### Places (added Nov 22, Moon and seabed Nov 23)
Each night happens at one place, the same for everyone (`placeForDay` in `daily.ts`, a weekly loop, sent as `place` in `/api/init`). Looks only: the rules and the level maps don't change. The farmer, the dog, hay and fences stay exactly the same wherever they are: that's the joke.

| Place | Night | Hiding spots | Around the board |
|---|---|---|---|
| Farm | Thu, Sat, Sun (Big Farm), Tue | Tall grass | Red barn, silo, trough, pines, bushes, flowers |
| Desert ranch | Mon | Sagebrush | Adobe ranch, turning windmill pump, saguaros, prickly pears, red mesas |
| The Moon | Fri | Purple moon moss | Real low gravity (1/6 g), not zero gravity: everything stands on the dust; every step is a big, slow hop with hang time at the top; landings throw grey dust in clean arcs that fall straight back (no air, so no cloud); standing cows do a small slow bounce now and then. Only the farmer's flying saucer hovers. Grey dust, one harsh low sun, black space at the edges, stars, round craters. Lunar lander (hoof-print flag), rocket, dome habitat, solar panels, rover, a few crystal spires, cheese |
| The middle of the ocean | Wed | Seaweed sticking out of the water | No ground: open water with rolling waves. Cows, the dog and the Goat swim (head above water, a ripple ring marks their square); the farmer patrols in a rowboat; hay floats; a jetty is the way out. Lighthouse, buoys with lights, palm islands, sailboats, a circling shark fin |

**Scene picker (menu):** players can switch the look to any place (Farm / Desert / Ocean / Moon); tonight's place is the default and is tagged "tonight". Saved per device (`mq:scene`); picking tonight's place again follows the schedule. Looks only: same stages, par and leaderboard for everyone. Player farms can use any place (the editor's place button cycles them). Preview offline with `?place=moon` / `?place=sea` (the ocean) / `?place=desert`. Looks per place: `src/client/scene/places.ts`; models: `tools/art/{map,desert,moon,sea}.mjs` (`node tools/art/models.mjs . name,name` builds only the named models).

### Each place has its own voice (Nov 28)
- Every speech bubble moment (start, hiding, waiting, freeing a friend, idle chatter, getting caught, the win, the golden bell...) has its own lines on the desert (cowboy talk), the Moon (space jokes) and the ocean (sea talk); the farm keeps the original lines, and anything a place doesn't rewrite falls back to them (`PLACE_LINES` in `client/play.ts`). The farmer's log on the cards (how he found you, the quiet-night entries) and the "what hides you" hint (tall grass / sagebrush / moon moss / seaweed) follow the place too (`PLACE_FOUND`, `SLEPT_THROUGH`, `HIDE_NAME` in `client/game.ts`).

### The getaway (Nov 24)
- Every escape ends in a getaway vehicle waiting just outside the gate, our own models; looks only. The herd boards it on a win, the camera glides over to it, and it leaves before the win card:
  - Farm: an old blue pickup (`truck`). Bessie drives, friends ride in the back; a honk, the engine, a dust trail.
  - Desert: a steam train (`train`) on the railroad behind the ranch; the herd climbs into the cattle car; a whistle, steam puffs.
  - Moon: a flying saucer (`ufo`, scaled up) hovers by the gate; a tractor beam lifts each cow up into it; it wobbles and zips up and away.
  - Ocean: a sailboat (`sailboat`) moored past the gate; the herd hops on the after deck; a ship's horn, a wake.
- Code: `makeRide` / `getaway` / `animateRide` in `client/play.ts`; `world.showcase()` moves the camera.

### The ocean's surroundings (Nov 28)
- The default ocean is a coast (`layoutSea` in `scene/world.ts`, `?ocean=v1` for the old scatter), inspired by Maneater's holiday resort coast and DREDGE's fishing coast: piers down both sides of the lagoon; on the left a beach (umbrellas, lifeguard tower, beach huts), seaside town houses, a slowly turning Ferris wheel lit at night, a swimming raft and jet skis; on the right fishing boats moored along the pier, a rocky pine island with the lighthouse, a yacht, a speedboat and a wreck; buoys mark the getaway sea lane behind (kept clear); gulls circle the island and the beach; starfish, shells and coral on the sand. Models in `tools/art/harbor.mjs` and `tools/art/coast.mjs`.

### The Moon's surroundings (Nov 28)
- The default Moon is a little lunar farm base out of the Moon films (`layoutMoon` in `scene/world.ts`, `?moon=v1` for the old scatter): greenhouse domes and habitat pods joined by tubes, a landing pad with the lander, a solar field, a comms tower, the cheese mine, a moon buggy (LRV) and science station (ALSEP), boot and rover tracks, a lone monolith and a slow harvester crawling up and down. The getaway lane behind (rover tracks, footprints) stays clear for the UFO. Models in `tools/art/moonbase.mjs` and `tools/art/moonfilm.mjs`.

### Real night everywhere (Nov 30)
- Every place is lit as night by default (`NIGHT_LOOKS` in `scene/places.ts`, `NIGHT_V2` in `look.ts`, `?night=v1` for the old bright look): a low moon with long shadows, a softer cool fill, a lower exposure, fog that starts sooner and a soft vignette, so the edges sink into the dark while the board stays readable (its overlays are unlit). Lanterns burn brighter and reach further (more again at sea, where light spreads thin on the water). The Moon is barely changed: it already looked like space.

### The desert's surroundings (Nov 24)
- The default desert is a frontier ranch town (`layoutDesert` in `scene/world.ts`, `?desert=v1` for the old scatter): ranch house with windpump, wagon and hay yard on the left road; a saloon (painted SALOON sign), general store and water tower on the right road; the railroad and telegraph poles behind; wagon-rut roads; Joshua trees and saguaros; mesas far off. Models in `tools/art/western.mjs`.

### The farm's surroundings (Nov 24)
- The land outside the fence is laid out like a real little farm, not scattered props (`layoutFarm` in `scene/world.ts`; `?scenery=v1` shows the old scatter): on the left the barn stands square at the head of the crop field (doors facing the farm, silo beside it), wheat/carrot/cabbage/corn plots with a scarecrow, stone wall and hedge; dirt roads round the field; on the right the tool shed at the end of the back road, the farmer's house right on the roadside (lit windows, dog house and shipping bin by the porch), his flower garden (tulips, sunflowers) on the road and the pond under it; pine woods in clumps at the edges.
- All Blockbench models of our own (`tools/art/farm2.mjs`, `props.mjs`). Other places still use the scattered scenery.

### Player farms (added Nov 22)
"Build your own farm" on the menu opens the editor: paint tiles straight onto the 3D board, draw guard walks (guards walk them live while you draw), pick farm or desert, then **Test my farm**.
- **Limits** (`src/shared/farms.ts`): 9 × 7 board; tiles `. T H # P S E` only (twists stay hand-made); 1 start, 1 gate, 1–2 pens; 1–3 guards (farmer reach 3, dog reach 2); walks of 1–8 connected open tiles.
- **No free text:** the farm name is an adjective + noun from preset lists ("Another name" rerolls it), friends come from the preset cow names. Nothing to moderate.
- **Quality gate:** the solver checks the farm first (unbeatable farms are sent back with tips), then you must beat it yourself. The server replays your route and sets par from the solver (or your route if the farm is too big to search).
- **Publishing** makes a new post with `postData: { farmId, name, author }`. That post's splash says whose farm it is; opening it plays the farm with its own "sneakiest routes" board, and "Build your own farm".
- **Discovery:** the daily menu lists "Player farms this week", the top 3 by upvotes.
- Offline previews: the editor works anywhere; `?farm=preview` shows a sample farm post.
- Later: a weekly "Community night" that plays the top farm in the daily schedule, credited to its builder.

### Guards
- **Farmer:** lantern lights `range` tiles straight ahead (usually 2–3). Faces the direction of his next step.
- **Dog:** same rule, shorter range (usually 2).
- Light stops at hay and fences.
- Patrols are fixed and deterministic, so everyone gets the same puzzle.

### Showing danger (important for fairness)
- **Solid light** = tiles lit right now.
- **Striped light** = tiles that will be lit after the guards move (a pattern, not just a dimmer colour, so it reads for colour-blind players).
- Both are deadly for the tile you're moving into. Teach this in stage 1.

### Scoring
- Score = number of turns (waits count).
- Stars: **3★** at or under par, **2★** up to par + 4, **1★** otherwise.
- The nightly leaderboard ranks by total time: the sum of your best time on each of the 3 stages, checked against the server's stopwatch.
- Par is computed by the solver, never by hand.

### Golden cowbell: the daily bonus (added Nov 23)
- One stage a night (which one rotates) has a golden cowbell on a tile off the par route, usually inside a lantern's sweep.
- It counts if Bessie stands on it and then escapes in the same run. Undo or restart puts it back. Rule: `onBell` and `replay(...).bell` in `logic.ts`; the server replays the moves as for scores.
- It costs 2-6 moves over par, so it's a choice: the par run for the blue ribbon, or a bell run. Best moves and the bell are saved separately, so a player can do both runs.
- Placement is solver-checked by `tools/place-bells.ts` (writes `levels/bells.json`; chained into `npm run generate-levels`). `solveBell` in `solver.ts` gives the shortest route through the bell.
- Shown on: the stage tile in the menu, the HUD, the clear card, the night card, the "N golden bells" count on the menu, and the share comment (🔔).
- **What bells are for: saving the streak.** Each bell forgives one missed night. When you clear a night after missing some, one bell per missed night is spent automatically and the streak goes on. Tonight's bell counts, so taking it can rescue a streak. Without enough bells, the streak restarts at 1 and no bells are spent. The menu says whether the streak is "safe" (bells cover it) or "at risk" (take tonight's bell). Code: `getStreak` / `bumpStreak` in `server/scores.ts`; spent bells are counted in `streak:{userId}` field `spent`.

### Bessie's coats (added Nov 24, looks only)
- 6 colour palettes for Bessie on the same Blockbench cow; her brows, big head and bell stay. Data: `src/client/skins.ts`.
- Classic and Midnight are free. Strawberry, Jersey, Highland and Golden unlock at 1, 3, 7 and 14 golden bells **ever taken** (`bellsTaken`, the length of `bells:{userId}`), so spending bells on the streak never takes a coat away.
- Picked in the Coats tab of the shop (see below); remembered per device (`mq:skin` in localStorage). A toast announces a newly unlocked coat. Offline preview opens all coats.

### Clover shop: styles (added Nov 24, looks only)
- **Clover** is earned by playing, once per stage per night each: clear +2, first 3 stars +1, golden bell +5 (max 14 a night). Paid in `saveStage` after the server replays the run, so it can't be faked. Rates: `CLOVER` in `src/shared/shop.ts`.
- **Styles** are Blockbench accessories glued to Bessie's head node (`dressCow` in `actors/models.ts`; models in `tools/art/style.mjs`, authored in the cow's own space): Straw hat 15, Flower crown 20, Shades 25, Moon boppers 35, Snorkel 35, Tiny crown 60.
- **The shop** opens from the "Shop" chip (clover icon) at the end of the scene row, straight onto the Styles catalogue (Coats is the second tab). A live 3D try-on preview sits on top (`src/client/ui/preview.ts`: one small renderer reused for the session; Bessie on a grass plinth, gently turning, drag to spin). Tapping any item, even a locked one, tries it on in the preview; the single button underneath makes it real: Wear it / Wearing / Buy for N / Need N clover / Unlocks with N bells. Buying calls `POST /api/shop/buy`; the server checks the balance and never lets it go below zero. What she wears is remembered per device (`mq:skin`, `mq:style`). The Shop chip shows a green dot when something new is affordable; the clear card shows "+N clover".
- Redis: `clover:{userId}` hash with `balance`, `earned` (all-time) and `own:{styleId}`.

### Controls
- Phone: tap a glowing ring next to Bessie, or swipe.
- Desktop: arrow keys / WASD, Space = wait, Z = undo, R = restart.
- Buttons: Undo, Wait, Restart. Undo is unlimited (it's a puzzle, not a test of memory).

---

## 5. Rules engine (TypeScript starting point)

Port of the working prototype. Keep it pure and deterministic.

```ts
// src/shared/types.ts
export type Dir = 'up' | 'down' | 'left' | 'right' | 'wait';
export type RC = [number, number]; // [row, col]

export interface GuardDef { kind: 'farmer' | 'dog'; path: RC[]; range: number; }
export interface LevelDef {
  id: string;
  name: string;
  friends: string[];      // names, in pen order (top-left to bottom-right)
  map: string[];          // rows of tile chars
  guards: GuardDef[];
  par?: number;           // filled in by the solver
}
export interface State {
  b: RC;                  // Bessie
  line: RC[];             // followers, front first
  order: number[];        // pen index for each follower in `line`
  freed: boolean[];
  t: number;              // turn counter
}
export interface StepResult {
  invalid?: boolean;
  state?: State;
  caught?: { by: 'farmer' | 'dog' | 'bump'; guard: number; cow: number } | null;
  won?: boolean;
  freedNow?: number;      // pen index freed this turn, or -1
}
```

```ts
// src/shared/logic.ts
import { Dir, GuardDef, LevelDef, RC, State, StepResult } from './types';

const DIRS: Record<Exclude<Dir, 'wait'>, RC> = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };

export interface Level extends LevelDef { rows: number; cols: number; start: RC; exit: RC; pens: RC[]; }

export function makeLevel(def: LevelDef): Level {
  let start: RC = [0, 0], exit: RC = [0, 0];
  const pens: RC[] = [];
  def.map.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === 'S') start = [r, c];
    if (ch === 'E') exit = [r, c];
    if (ch === 'P') pens.push([r, c]);
  }));
  return { ...def, rows: def.map.length, cols: def.map[0].length, start, exit, pens };
}

export const tileAt = (L: Level, r: number, c: number) =>
  r < 0 || c < 0 || r >= L.rows || c >= L.cols ? '#' : L.map[r][c];
const blocks = (ch: string) => ch === 'H' || ch === '#';
const same = (a: RC, b: RC) => a[0] === b[0] && a[1] === b[1];

export function guardAt(g: GuardDef, t: number): { pos: RC; face: RC } {
  const n = g.path.length, period = 2 * (n - 1);
  const idx = (m: number) => (m < n ? m : period - m);
  const pos = g.path[idx(t % period)], nxt = g.path[idx((t + 1) % period)];
  return { pos, face: [nxt[0] - pos[0], nxt[1] - pos[1]] };
}

export function litByGuard(L: Level, t: number): Set<string>[] {
  return L.guards.map(g => {
    const lit = new Set<string>();
    const { pos, face } = guardAt(g, t);
    for (let k = 1; k <= g.range; k++) {
      const r = pos[0] + face[0] * k, c = pos[1] + face[1] * k;
      if (blocks(tileAt(L, r, c))) break;
      lit.add(`${r},${c}`);
    }
    return lit;
  });
}

function caughtAt(L: Level, cows: RC[], t: number): StepResult['caught'] {
  const lit = litByGuard(L, t);
  for (let i = 0; i < cows.length; i++) {
    const p = cows[i];
    for (let gi = 0; gi < L.guards.length; gi++) {
      if (same(guardAt(L.guards[gi], t).pos, p)) return { by: 'bump', guard: gi, cow: i };
      if (lit[gi].has(`${p[0]},${p[1]}`) && tileAt(L, p[0], p[1]) !== 'T')
        return { by: L.guards[gi].kind, guard: gi, cow: i };
    }
  }
  return null;
}

export const initState = (L: Level): State =>
  ({ b: [...L.start] as RC, line: [], order: [], freed: L.pens.map(() => false), t: 0 });

export function step(L: Level, s: State, action: Dir): StepResult {
  let b = s.b, line = s.line.map(p => [...p] as RC), order = [...s.order];
  const freed = [...s.freed];
  let freedNow = -1;

  if (action !== 'wait') {
    const d = DIRS[action], nb: RC = [b[0] + d[0], b[1] + d[1]];
    if (blocks(tileAt(L, nb[0], nb[1]))) return { invalid: true };
    if (line.some(p => same(p, nb))) return { invalid: true };
    if (L.guards.some(g => same(guardAt(g, s.t).pos, nb))) return { invalid: true };
    const pi = L.pens.findIndex((p, i) => !freed[i] && same(p, nb));
    const newLine: RC[] = [[...b] as RC, ...line];
    if (pi >= 0) { freed[pi] = true; order = [pi, ...order]; freedNow = pi; }
    else newLine.pop();
    line = newLine; b = nb;
  }

  const cows = [b, ...line];
  const caught = caughtAt(L, cows, s.t) ?? caughtAt(L, cows, s.t + 1);
  const won = !caught && same(b, L.exit) && freed.every(Boolean);
  return { state: { b, line, order, freed, t: s.t + 1 }, caught, won, freedNow };
}

/** Server-side: replay a move list and return the verified result. */
export function replay(L: Level, moves: Dir[]): { won: boolean; moves: number } {
  let s = initState(L);
  for (const m of moves) {
    const r = step(L, s, m);
    if (r.invalid) return { won: false, moves: 0 };
    if (r.caught) return { won: false, moves: 0 };
    s = r.state!;
    if (r.won) return { won: true, moves: s.t };
  }
  return { won: false, moves: 0 };
}
```

### Solver (must exist before making content)
`src/shared/solver.ts`: breadth-first search over `(b, line, freed, t mod guardPeriod)`. Returns the shortest move list or `null`.
- `tools/validate-levels.ts` runs it on every level in `pool.json`, writes `par`, and fails the build if any level is unsolvable. (`npm run validate-levels`; `npm run check-levels` is the read-only version used by `npm run deploy`.)
- Stationary guards are allowed: a one-tile `path` plus an optional `face` (`up`/`down`/`left`/`right`, default `down`). This doesn't change any existing rule.
- Also use it to reject player-made farms that can't be solved.
- Guard period = least common multiple of all `2 × (pathLength − 1)`.

### Prototype levels (verified solvable)

```json
[
  { "id": "proto-1", "name": "Free Daisy", "friends": ["Daisy"], "par": 9,
    "map": ["HH#E#HH","T.....T",".TT.TT.","...P...",".......","H.T.H.T",".......",".TT....","...S..."],
    "guards": [{ "kind": "farmer", "range": 2,
      "path": [[4,0],[4,1],[4,2],[4,3],[4,4],[4,5],[4,6]] }] },
  { "id": "proto-2", "name": "Night Shift", "friends": ["Clover"], "par": 16,
    "map": ["##E####","..T....","H.T.H..","...P..H","T......","..H.TT.",".......","TT.H...","....S.."],
    "guards": [
      { "kind": "farmer", "range": 3, "path": [[1,1],[2,1],[3,1],[4,1],[5,1],[6,1]] },
      { "kind": "dog", "range": 2, "path": [[6,2],[6,3],[6,4],[6,5],[6,6]] } ] },
  { "id": "proto-3", "name": "Big Rescue", "friends": ["Rosie","Mabel"], "par": 28,
    "map": ["###E###","P.T....",".HT.H.T",".......","TT.H..P",".......",".H.TT.H",".......","T..S..T"],
    "guards": [
      { "kind": "farmer", "range": 3, "path": [[3,0],[3,1],[3,2],[3,3],[3,4],[3,5],[3,6]] },
      { "kind": "dog", "range": 2, "path": [[5,0],[5,1],[5,2],[5,3],[5,4],[5,5]] } ] }
]
```

### Level design guidelines
- Stage 1: one guard, one friend, par 8–12. Must need at least one Wait.
- Stage 2: two guards or a longer patrol, par 12–18.
- Stage 3: two friends (longer line), par 20–30.
- Every stage should have one "aha" moment (hide the whole line in tall grass, use hay to block light, wait for the dog to turn).
- Make **at least 30 days × 3 stages = 90 levels** before submission. Build a simple in-game editor first, then use it.

---

## 6. Daily content system

- `dayNumber = floor((now_UTC − LAUNCH_DATE_UTC) / 1 day) + 1`. Everyone worldwide gets the same farm on the same UTC day. Night 1 = **Mon Nov 30 2026** (reset from Nov 12 on Nov 30, for the public start).
- `schedule.json` maps schedule night → 3 level ids, built against `SCHEDULE_EPOCH_UTC` (Thu Nov 12) because twists are tied to weekdays. `scheduleNight()` in `shared/daily.ts` plays night 1 as the hand-made first night, then the schedule night on the same weekday as the live night, looping by whole weeks when it runs out. Places are by weekday too (Mon desert, Wed sea, Fri Moon, otherwise the farm). When the pool runs out, later: the top-voted player farms.
- **A new post every night** (added Nov 30): the `daily-post` scheduler task (`devvit.json`, cron `2 0 * * *`, 00:02 UTC) calls `/internal/scheduler/daily-post`, which makes "Night N: … are locked up …", pins it and unpins last night's (`ensureNightPost` in `server/core/post.ts`; once per night, a Redis lock stops doubles). The mod menu item and the install trigger use the same function, so they open tonight's post if it's already up. Older posts still play tonight's farm; their preview says the night is over and points to the pinned post, and "Share my night" always comments under tonight's post.
- Each day has flavor text: tonight's friend names, the farmer's silly excuse ("A big BBQ", "Cheese festival", "Selling cows on the internet").
- Start screen shows **Day N**, date, friends to rescue, streak.
- End screen shows a countdown to the next farm.
- Optional: a weekly story (Monday a pig is captured, Tuesday a goat...).

---

## 7. Server API (Hono routes)

Verify each Devvit capability (Redis commands, user context, comment/flair APIs) against the current docs before relying on it.

| Route | Purpose |
|---|---|
| `GET /api/init` | User info, today's day number, today's 3 level defs, user's progress + streak |
| `POST /api/stage-complete` | Body: `{ day, stage, moves: Dir[] }`. Server runs `replay()`. Stores best result. Returns stars + rank |
| `GET /api/leaderboard?day=N` | Top 10 + the user's rank (for today and for the subreddit) |
| `GET /api/herd` | Community counter: cows freed today / all time |
| `POST /api/share-route` | Posts a comment with the player's result summary and a route string (see §8) |
| `POST /api/farms` | Publish a player farm: `{ farm, moves }`. Server checks the farm (`parseFarm`), replays the creator's own winning route, sets par with the solver, and creates a post for it (as the player; the app account if that fails). 5 per player per day |
| `POST /api/farm-complete` | `{ farmId, moves }`. Replays, keeps the player's fewest moves on that farm's board, first clear adds to the herd |
| `GET /api/farms/top` | The week's most upvoted farm posts (Reddit score; cached 10 min). Votes are plain Reddit upvotes |

### Redis key plan

| Key | Type | Contents |
|---|---|---|
| `lb:day:{N}` | sorted set | member = userId, score = totalMoves × 1e6 + secondsSinceDayStart |
| `progress:{userId}:{N}` | hash | best moves per stage, stars |
| `streak:{userId}` | hash | `current`, `best`, `lastDay`, `spent` (golden bells spent saving it) |
| `bells:{userId}` | hash | day → stage of each golden cowbell taken home (`hLen` = lifetime count); `progress` also gets `s{i}:bell` |
| `herd:day:{N}` / `herd:total` | counter | cows freed |
| `farm:{id}` | string (JSON) | player farm (`FarmInfo`): map, guards, friends, name, place, author, par, created, postId |
| `farm:{id}:board` | sorted set | member = userId, score = fewest moves on that farm |
| `farms:recent` | sorted set | farm id by created time (for the week's top) |
| `farms:by:{userId}:{N}` | counter | farms published on day N (limit 5) |
| `farms:top` | string (JSON) | cached week's top farms (10 min) |

Streak rule: finishing all 3 stages on day N sets `current = lastDay === N−1 ? current+1 : 1`.

---

## 8. Reddit-y features (our weakest criterion — prioritize)

1. **Shared daily farm + leaderboard** for the subreddit.
2. **Share your route** button → comment like: *"Day 12 — 41 moves ⭐⭐⭐⭐⭐⭐⭐ — I am grass."* Players compare routes and argue in comments.
3. **Herd counter:** "The community freed 12,402 cows today." Everyone contributes to one goal.
4. **Flair** for top players (e.g. "Ghost Cow", "Master Sneak") — check the Devvit flair API and moderator permissions.
5. **Player-made farms:** an editor; best farms become future daily stages with credit to the creator.
6. **Caption the fail:** when caught, show a freeze-frame card players can caption and share.
7. **Streaks** with a flame icon on the start screen.
8. **Devvit Journeys** (see §11).

---

## 9. Humor & personality (Delightful UX)

Already proven in the prototype. Keep and expand:
- **Speech bubbles** above characters (HTML overlay positioned by projecting 3D positions).
  - Bessie at stage start: "Operation Moo-ve Quietly. Begin." / in tall grass: "I am grass." "Act natural." / on wait: "*holds breath*" / on undo: "That didn't happen."
  - Farmer: silly excuse at stage start, idle "*yawn*", "Did I leave the oven on?"
  - Dog: "sniff sniff". Penned friend: "Psst! Over here!"
  - Freed friend: "Took you long enough. I've been in here since Tuesday."
  - Line idle: "*chews loudly*", "Are we there yet?", "Achoo!"
- **Getting caught must be funny, not frustrating:** farmer jumps with "!", yells "…Is that a cow?", Bessie rears up and says "I'm a statue." Then a card with Undo (primary) and Restart.
- **Disguises:** fake mustache unlocked after first clear ("It fools nobody. Bessie wears it anyway."). More unlocks: scarecrow hat, bush costume, sunglasses.
- **Sounds (Web Audio, no files):** tiptoe + tiny cowbell jingle per step, moo on rescue, alarm sting / woof when caught, victory jingle. Mute button.
- Don't use real meme images or Reddit-themed jokes. Make our own running jokes.

---

## 10. Screens & UX

0. **Post preview (splash, in the feed):** a corner of the farm rendered from our Blockbench models, played with CSS only so the feed never loads Three.js (~270 KB of WebP in `public/splash/`). A 12.5 s loop: the farmer really walks in along the path (8-frame walk cycle; his legs and free arm have their own pivots in `tools/art/models.mjs`), stops by the tall grass, peers in ("Hm?"), turns and walks off; Bessie watches him come, ducks, and peeks out again. Then the title, tonight's friends and "Start sneaking", with room to breathe. Images are made by `tools/splash/render.html` (Nov 29).
1. **Start screen:** title, Day N, tonight's friends, farmer's excuse, streak, "Start sneaking".
2. **First-time onboarding:** no wall of text. Stage 1 teaches with short contextual hints:
   - "Tap a glowing ring next to Bessie to move."
   - "Solid light is where they look now. Striped light is where they look next. Avoid both."
   - "Need the farmer to pass first? Tap Wait."
   - "Daisy is following you. Keep her out of the light too."
   - Before a new player's very first stage (once, `mq:howto`), a "Tonight's job" card shows the three rules in little pixel pictures: Free your friends / Stay out of the light (with the place's hiding spot) / Then out the gate, plus "Every time you move, he moves. Caught? Undo is free." (Nov 28)
   - "How to play" any time: the **Rules** sign button in the right corner (landscape) or the "How to play" link under the menu (portrait). Same three rules, plus one line each on the nights and par, the golden cowbell, clover and the shop, twists and Big Farm Sundays, and player farms. On big screens the card is wide (rules side by side, no scrolling). `showHowto` in `client/game.ts`.
3. **Play screen:** HUD (stage x/3, name, moves, par), board, hint line, Undo / Wait / Restart.
4. **Caught card:** funny line, Undo last move, Restart stage.
5. **Stage clear card:** stars, moves, best, Next stage.
6. **Day result card:** total stars, rank, streak, herd counter, Share route, countdown to tomorrow.
7. **Farm editor** (week 3): paint tiles, place guards and paths, test-play, submit.

Layout: portrait-first, works in landscape (camera pulls back to show the whole farm). Respect safe areas. Buttons at least 44 px tall.

---

## 11. Devvit Journeys (analytics)

- Client SDK: `@devvit/analytics/client/reddit` → `telemetry`. Server: `@devvit/analytics/server/reddit` → `createTelemetryRouter()`.
- Send progress events at meaningful moments (not on touchstart or views): stage started, stage cleared, caught, day completed, route shared.
- Journey maps must be **reviewed and approved** and apps need **allowlisting**. If responses say "not allowlisted", ask the Devvit team on Discord early (week 2).

---

## 12. Art & performance

- Models from Blender (low-poly, flat colors, soft bevels). Export `.glb` with modifiers applied, no lights.
- Characters: Bessie (white, black spots, cowbell, angry eyebrows), friends in different colors, farmer (straw hat, mustache, lantern), dog.
- Props: tall grass tuft, hay bale, fence, pen, gate, trees, barn.
- Animations (simple, code-driven is fine): hop on move, tiptoe bob, farmer sway, friends chewing, pen fence dropping when freed.
- Night look: dark blue sky, moonlight, warm lantern point light, fireflies.
- **Performance budget:** total download under ~5 MB, cap pixel ratio at 2, one shadow-casting light, merge or instance repeated props (grass blades, trees). Test on a mid-range phone inside the Reddit app.

---

## 13. Milestones (today = Thu Nov 12)

| Week | Dates | Goal | Done when |
|---|---|---|---|
| 1 | Nov 12 – 18 | **Runs on Reddit** | Starter deployed to the test subreddit; prototype ported to TS; one stage playable inside a Reddit post on phone + desktop |
| 2 | Nov 19 – 25 | **Full daily game** | Shared logic + solver + validator; 3 stages/day from schedule; server routes for init, stage-complete (replay check), leaderboard, streak; Blender models loaded; Journeys allowlist requested |
| 3 | Nov 26 – Dec 2 | **Reddit-y + content** | Share route comment, herd counter, flair, farm editor + submit/vote; 90 levels made and validated; humor + sounds complete |
| 4 | Dec 3 – 6 | **Polish + submit** | Bug bash on real phones; loading speed; README; 1-minute video; screenshots; Devpost description; demo subreddit set up; **submit Dec 6** |
| Buffer | Dec 7 – 8 | Fixes only | No new features |

---

## 14. Polish checklist

- [ ] First 10 seconds: player knows what to do without reading more than one line
- [ ] Fits the viewport on phone (portrait) and desktop (landscape); no page scrolling
- [ ] Loads fast in the Reddit app; shows a friendly loading state
- [ ] Every invalid tap gives feedback (bump sound + tiny nudge)
- [ ] Caught moment is funny every time; Undo is one tap away
- [ ] No console errors; no stuck states after undo/restart
- [ ] Text readable with good contrast; buttons ≥ 44 px
- [ ] Sound off by default until first tap; mute remembered
- [ ] Leaderboard can't be spoofed (server replay)
- [ ] Daily rollover works at 00:00 UTC (test by faking the date)
- [ ] All assets are ours or licensed; credits listed in README

---

## 15. Submission kit

### README.md (required) — outline
1. One-line pitch + screenshot
2. How to play (controls, rules, stars)
3. Daily system (Day N, 3 stages, streaks, leaderboard)
4. Community features (share route, herd counter, player farms, flair)
5. Tech (Devvit Web, Three.js, Redis, Journeys) and how to run it
6. Credits and asset licenses

### 1-minute video plan
| Time | Shot |
|---|---|
| 0:00 – 0:05 | Hook: farmer with lantern, Bessie in tall grass: "I am grass." |
| 0:05 – 0:20 | Stage 1: tapping, light, Wait, freeing Daisy, the line following |
| 0:20 – 0:30 | Getting caught: "…Is that a cow?" / "I'm a statue." → Undo |
| 0:30 – 0:42 | Stage 3: two friends, hiding the whole line in tall grass |
| 0:42 – 0:52 | Day result: stars, leaderboard, streak, herd counter, Share route → comment appears |
| 0:52 – 0:60 | Farm editor + "New farm every day" + title card |

### Devpost description — outline
Inspiration · What it does · How we built it · Challenges · Accomplishments · What we learned · What's next. Mention openly: *"Inspired by turn-based stealth puzzles, with a growing line of rescued cows and a new farm every day."*

### Demo subreddit
- Fewer than 200 members. Public at submission, or private with `dr-admin-approve` installed.
- Pin a post with the game running and a short "How to play" comment.

---

## 16. Notes for AI coding assistants

- Read this file first. Ask before changing game rules in §4.
- Keep `src/shared/` free of DOM, Three.js, and Devvit imports so it runs in tests, the client, and the server.
- Every rules change must keep the prototype levels' par values correct (run `tools/validate-levels.ts`).
- Write unit tests for `step()`, `replay()`, and the solver.
- Prefer small, working increments that can be deployed with `npm run dev` and tested on Reddit the same day.
- Never add copyrighted images, memes, music, or Reddit logos.
