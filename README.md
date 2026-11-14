# Moo-ve Quietly

A daily, turn-based 3D stealth puzzle for Reddit. Bessie the cow sneaks into the farm at night to free her friends from their pens. Every friend she frees follows behind her in a line, and **every cow in the line** must stay out of the farmer's lantern light.

## How to play

- **Move:** tap a glowing ring next to Bessie, or swipe. On desktop, use the arrow keys or WASD.
- **Wait:** the Wait button or Space. The guards still move.
- **Undo:** the Undo button or Z. Undo is unlimited.
- **Restart:** the Restart button or R.

Rules:
- **Solid light** shows where the farmer and dog are looking now. **Striped light** shows where they will look after their next step. Stepping into either gets you caught.
- **Tall grass** hides any cow standing in it, even inside the light.
- **Hay bales and fences** block movement and block light.
- Step into a pen to free a friend. She joins the front of your line and follows your steps.
- Free everyone, then lead the herd through the gate.

Each weeknight adds a twist: Monday a **sleeping dog** (don't stop on the dotted tiles next to it), Tuesday a **flickering lantern** (it goes dark for 2 turns, so slip through), Wednesday a **sneezy friend** (keep guards out of the pink earshot rings when she's about to sneeze), Thursday a **scarecrow** you can push to make your own shadow. Fridays mix them up; weekends are classic.

Stars: ★★★ at or under par (par is the solver's shortest route), ★★ up to par + 4, ★ otherwise. Every turn counts, including waits.

## Daily system

- Each night (UTC day) has **3 stages**: easy, medium and hard. Everyone in the world gets the same farm.
- Finish all three to rank on the nightly leaderboard (fewest total moves, then earliest finish) and to keep your streak.
- The herd counter shows how many cows the community has freed today.
- **Share my night** posts a spoiler-free result card (stars and move counts, never the route) as a comment on the post, so players can compare nights in the thread.
- Every night's farms are checked by the solver. Generated farms are only kept when the guards really cost moves, tall grass is needed, and on the hard stage the herd itself has to hide.
- The server re-runs every submitted move list with the same rules engine as the client, so scores can't be faked.

## Tech

- **Devvit Web** interactive post (Reddit Developer Platform)
- **Three.js + TypeScript + Vite** client. The character models are built in code for now.
- **Hono** server on Devvit with **Redis** for progress, streaks, leaderboards and the herd counter
- Shared pure-TypeScript rules engine (`src/shared/logic.ts`) and a BFS solver (`src/shared/solver.ts`) that checks every level and computes par
- Sounds are generated in code with the Web Audio API

```bash
npm install
npm run login            # once: log in to Reddit
npm run dev              # playtest live in your test subreddit
npm test                 # unit tests (Vitest)
npm run validate-levels  # solve every level, write par values
npm run generate-levels  # generate + score new nights (seeded) into src/shared/levels/
npm run deploy           # type-check, lint, test, check levels, upload (does not publish)
```

Project layout: `src/shared` (rules, solver, levels, daily schedule), `src/client` (Three.js game and UI), `src/server` (API routes, Redis), `tools/` (level validator), `tests/`.

## Credits

All code, models, sounds and art were made by the Moo-ve Quietly team. No third-party art, music or meme images are used. Three.js is MIT licensed. Fonts: Ultra (Apache License 2.0) and Bitter (SIL Open Font License 1.1), bundled through Fontsource.
