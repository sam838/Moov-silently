# Moo-ve Quietly

A daily, turn-based 3D stealth puzzle that lives in a Reddit post. Each night Bessie the cow sneaks onto a farm to free her friends from their pens. Every friend she frees follows behind her in a line, and **every cow in the line** has to stay out of the farmer's lantern light.

A new night is posted every day, the same farm for everyone, with a leaderboard for the fastest herd.

![The menu: tonight's farm, the cows to rescue and the three stages](https://raw.githubusercontent.com/sam838/Moov-silently/main/docs/menu.jpg)

**Play it:** [r/moove_quitely](https://www.reddit.com/r/moove_quitely/). Tonight's post is pinned at the top.

## How to play

- **Move:** tap a glowing ring next to Bessie, or swipe. On desktop, use the arrow keys or WASD.
- **Wait:** the Wait button or Space. You stay put, but the guards still move.
- **Undo:** the Undo button or Z. Undo is unlimited.
- **Restart:** the Restart button or R.

![Stage 1 on the farm: the farmer's lantern, tall grass and Lulu in her pen](https://raw.githubusercontent.com/sam838/Moov-silently/main/docs/farm.jpg)

The rules:

- **Solid light** is where the farmer and his dog are looking now. **Striped light** is where they will look after their next step. Step into either and you're caught.
- **Tall grass** hides any cow standing in it, even inside the light.
- **Hay bales and fences** block movement and block light.
- **Step into a pen** to free a friend. She joins your line and follows your steps.
- **Free everyone,** then lead the herd out through the gate to the getaway ride.

Stars on each stage: ★★★ at or under par (par is the shortest route, found by the solver), ★★ up to par + 4, ★ otherwise. Every turn counts, waits included.

### A twist for each weeknight

| Night | Twist |
|---|---|
| Monday | A **sleeping dog**. Don't end a turn on the dotted tiles next to it. |
| Tuesday | A **flickering lantern**. It goes dark for 2 turns, so slip through. |
| Wednesday | A **sneezy friend**. Keep the guards out of the pink earshot rings when she's about to sneeze. |
| Thursday | A **scarecrow** you can push to make your own shadow. |
| Friday | **Cardboard grass**. It looks like tall grass, but it doesn't hide you. |
| Weekend | Classic nights. Sunday ends on the **Big Farm**: twice the field, three guards. |

### Four places

The rules are the same everywhere. Only the look changes, and the farmer comes along every time.

| Desert ranch (Monday) | The ocean (Wednesday) | The Moon (Friday) |
|---|---|---|
| ![Desert ranch](https://raw.githubusercontent.com/sam838/Moov-silently/main/docs/desert.jpg) | ![The ocean](https://raw.githubusercontent.com/sam838/Moov-silently/main/docs/sea.jpg) | ![The Moon](https://raw.githubusercontent.com/sam838/Moov-silently/main/docs/moon.jpg) |

Every other night is on the farm. Each place has its own scenery, its own lines for the characters, and its own getaway: a pickup truck on the farm, a steam train in the desert, a sailboat on the ocean, and a flying saucer on the Moon. Players can switch the look to any place from the menu. It changes nothing about the puzzle.

## A new night every day

- **The night post.** At 00:02 UTC the app posts "Night N: … are locked up …", pins it, and unpins last night's. Older posts still open tonight's farm.
- **3 stages a night:** easy, medium and hard. Everyone in the world plays the same farm, so players can compare routes in the comments.
- **The leaderboard** ranks the top 10 by **total time** across the 3 stages, using each player's best time per stage. A better replay improves your time. The board resets at 00:00 UTC, and a countdown on the results shows when the next farm arrives.
- **The golden cowbell.** One stage a night hides a golden cowbell off the par route, usually inside a lantern's sweep. Take it and still escape, and it's yours. Bells save your streak: each one covers a missed night.
- **The streak** counts the nights in a row you've cleared.
- **The herd counter** shows how many cows the whole community has freed tonight.

## Made for Reddit

- **Share my night** posts a spoiler-free result as a comment under tonight's post: stars, times and move counts, never the route.
- **Player farms.** Anyone can build a farm in the in-game editor, test it, and publish it as its own post, with its own board for the fewest moves. The solver rejects farms that can't be beaten, and the builder has to beat their farm before publishing. Names come from preset word lists, so there's no free text to moderate. The menu shows this week's top 3 player farms by upvotes.
- **Looks to earn.** Golden bells unlock new coats for Bessie. Clover, earned by playing, buys styles such as a straw hat, shades and a tiny crown. These are cosmetic only and never affect the puzzle.

## Fair play

- **The rules engine** is plain shared TypeScript (`src/shared/logic.ts`). The client plays with it, and the server re-runs every submitted move list with the same code, so a stage only counts if the route really escapes.
- **Times are checked against the server's own stopwatch,** started when each run begins, so a time can't be faster than the server saw.
- **Every night's farms are checked by a solver** (`src/shared/solver.ts`), which also sets par. Generated farms are kept only when the guards really cost moves, tall grass is needed, and on the hard stage the herd itself has to hide.

## Tech

- **Devvit Web** interactive post (Reddit Developer Platform), with a scheduler task for the nightly post.
- **Three.js, TypeScript and Vite** for the client. The 3D models are our own, built in Blockbench (`art/`, partly generated by scripts in `tools/art/`) and loaded as glTF.
- **Hono** on the Devvit server, with **Redis** for progress, streaks, leaderboards, bells, clover, player farms and the herd counter.
- **Sounds** are generated in code with the Web Audio API.

```bash
npm install
npm run login            # once: log in to Reddit
npm run dev              # playtest live in your test subreddit
npm test                 # unit tests (Vitest)
npm run validate-levels  # solve every level, write par values
npm run generate-levels  # generate and score new nights (seeded) into src/shared/levels/
npm run deploy           # type-check, lint, test, check levels, upload (does not publish)
```

Project layout:

- `src/shared`: rules engine, solver, levels and the daily schedule
- `src/client`: the Three.js game and its UI
- `src/server`: API routes, the nightly post and Redis storage
- `tools/`: the level generator and validator, and the model scripts
- `tests/`: unit tests

## Credits

All code, models, sounds and art were made by the Moo-ve Quietly team. No third-party art, music or meme images are used. Three.js is MIT licensed. Fonts: Ultra (Apache License 2.0) and Bitter (SIL Open Font License 1.1), bundled through Fontsource.
