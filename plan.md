# plan.md — Moo-ve Quietly build plan

Day-by-day tasks from **Thu Nov 12** to the deadline (**Tue Dec 8, 6 pm PT = Wed Dec 9, 9 am GMT+7**).
Target submit: **Sun Dec 6**. Section numbers (§) refer to `MOO-VE-QUIETLY.md`.

**How to use:** tick boxes as you go. Every evening, run the game inside Reddit on your phone. If a day slips, move tasks forward, but never cut the "Must" items.

Priority tags: **[Must]** needed to submit · **[Should]** needed to score well · **[Could]** only if time allows

---

## Week 1 — Runs on Reddit (Nov 12 – 18)

Goal: one stage playable inside a Reddit post, on phone and desktop.

### Thu Nov 12 — Setup
- [ ] [Must] Install Node 22, Git, VS Code
- [ ] [Must] Create Reddit dev account at developers.reddit.com
- [ ] [Must] Create private test subreddit (e.g. `r/moove_quietly_dev`)
- [x] [Must] `npm create devvit@latest` with the Three.js starter (§2)
- [ ] [Must] Run `npm run dev`, open the post on Reddit, see the starter scene
- [ ] [Must] Private GitHub repo, first commit, add `MOO-VE-QUIETLY.md` and `plan.md`

### Fri Nov 13 — Shared logic
- [x] [Must] Create `src/shared/types.ts` and `logic.ts` from §5
- [x] [Must] Add the 3 prototype levels as `src/shared/levels/pool.json`
- [x] [Must] Unit tests: each prototype solution wins in exactly par moves; a naive route gets caught
- [x] [Should] Set up `npm test` (Vitest)

### Sat Nov 14 — Solver
- [x] [Must] `src/shared/solver.ts` (BFS, §5)
- [x] [Must] `tools/validate-levels.ts`: solves every level, writes `par`, fails if unsolvable
- [x] [Must] Confirm pars: 9, 16, 28

### Sun Nov 15 — Board in Three.js
- [x] [Must] Render grid tiles, tall grass, hay, fence, pen, gate (placeholder boxes are fine)
- [x] [Must] Camera fits the board in portrait and landscape
- [x] [Must] Lit tiles: bright = now, dim = next turn

### Mon Nov 16 — Input & turns
- [x] [Must] Tap ring / swipe / arrow keys → `step()`
- [x] [Must] Smooth move animation (hop), guards patrol, cow line follows
- [x] [Must] Undo, Wait, Restart buttons
- [x] [Must] Caught card and stage clear card (plain for now)

### Tue Nov 17 — On a real phone
- [ ] [Must] Test inside the Reddit app on your phone
- [ ] [Must] Fix layout: no scrolling, buttons ≥ 44 px, safe areas
- [ ] [Must] Check load time and frame rate; cap pixel ratio at 2

### Wed Nov 18 — Week 1 checkpoint
- [ ] [Must] **All 3 prototype stages playable in a Reddit post** ✅
- [ ] [Should] Ask on Devvit Discord about Journeys allowlisting (§11)
- [ ] Buffer for anything that slipped

---

## Week 2 — Full daily game (Nov 19 – 25)

Goal: real daily loop with server, scores, streaks, and our 3D models.

### Thu Nov 19 — Server basics
- [x] [Must] `GET /api/init`: user, day number, today's 3 levels, progress
- [x] [Must] Day number from UTC date (§6); `schedule.ts` maps day → 3 level ids
- [x] [Must] Client loads levels from the server, not hard-coded

### Fri Nov 20 — Scores
- [x] [Must] `POST /api/stage-complete` with move list; server runs `replay()`
- [x] [Must] Save best result per stage in Redis (§7 key plan)
- [x] [Must] Return stars and rank

### Sat Nov 21 — Leaderboard & streak
- [x] [Must] `lb:day:{N}` sorted set; `GET /api/leaderboard`
- [x] [Must] Streak logic (`streak:{userId}`)
- [x] [Must] Day result card: total stars, rank, top 10, streak

### Sun Nov 22 — Models
- [ ] [Must] Export `.glb` models from Blender (Bessie, friends, farmer, dog, props)
- [ ] [Must] Load them with GLTFLoader; replace placeholder boxes
- [ ] [Should] Instance repeated props (grass blades, trees)
- [ ] [Must] Re-check download size (< ~5 MB) and phone performance

### Mon Nov 23 — Night look
- [ ] [Should] Moonlight, lantern point light, warm/cool contrast
- [ ] [Should] Trees, barn, fireflies around the board
- [ ] [Should] Pen fence drops when a friend is freed

### Tue Nov 24 — Start screen & onboarding
- [ ] [Must] Start screen: title, Day N, tonight's friends, farmer's excuse, streak, Start button
- [ ] [Must] Stage 1 contextual hints (§10). No wall of text
- [x] [Must] Countdown to next farm on the result card

### Wed Nov 25 — Week 2 checkpoint + content start
- [ ] [Must] **Full daily loop works on Reddit: start → 3 stages → result → leaderboard** ✅
- [ ] [Must] Make 15 new levels (5 days) and validate them
- [ ] [Should] Journeys: add `telemetry` progress events if allowlisted

---

## Week 3 — Reddit-y + content (Nov 26 – Dec 2)

Goal: community features, humor, and 30 days of content.

### Thu Nov 26 — Share route
- [x] [Should] `POST /api/share-route` → posts a comment with Day, moves, stars, a funny line
- [x] [Should] Share button on the result card
- [x] Check the comment API in the Devvit docs first

### Fri Nov 27 — Herd counter & flair
- [ ] [Should] `herd:day:{N}` and `herd:total`; show "The community freed X cows today"
- [ ] [Could] Flair for top players (check flair API + mod permissions)

### Sat Nov 28 — Humor & sound
- [x] [Should] Speech bubbles system + all lines from §9
- [x] [Should] Caught reaction (farmer "!", Bessie statue) and funny card lines
- [x] [Should] Web Audio sounds + mute button
- [ ] [Should] Mustache disguise unlock

### Sun Nov 29 — Farm editor (part 1)
- [ ] [Should] Paint tiles, place start/pens/exit, place guards and draw patrol paths
- [ ] [Should] Test-play button using the same engine

### Mon Nov 30 — Farm editor (part 2)
- [ ] [Should] `POST /api/farms` (server runs solver, rejects unsolvable or too easy)
- [ ] [Should] `GET /api/farms/top`, voting
- [ ] [Could] Use the editor to make your own levels faster

### Tue Dec 1 — Content day
- [ ] [Must] Reach **90 levels (30 days)**, all validated
- [ ] [Should] Flavor text per day (friend names, farmer excuse)

### Wed Dec 2 — Week 3 checkpoint
- [ ] [Must] Feature freeze for big features ✅
- [ ] [Should] Ask 3–5 friends to play on their phones; write down where they get stuck

---

## Week 4 — Polish & submit (Dec 3 – 6)

Goal: launch quality, submission ready.

### Thu Dec 3 — Fix what testers found
- [ ] [Must] Fix every confusion point from playtests
- [ ] [Must] Go through the polish checklist (§14)

### Fri Dec 4 — Bug bash
- [ ] [Must] Test: undo/restart after caught, daily rollover at 00:00 UTC (fake the date), slow network, landscape, small phone
- [ ] [Must] No console errors
- [ ] [Must] README.md written (§15)

### Sat Dec 5 — Media
- [ ] [Must] Record the 1-minute video (§15 plan), upload to YouTube (public or unlisted-public)
- [ ] [Must] 4–6 screenshots: start, sneaking, caught, line of cows, result, editor
- [ ] [Must] Write Devpost description (§15 outline)
- [ ] [Must] Demo subreddit: < 200 members, public or with `dr-admin-approve`; pinned demo post

### Sun Dec 6 — SUBMIT
- [ ] [Must] `npm run deploy` final version (do **not** publish/launch)
- [ ] [Must] Fill Devpost: app link, demo post link, video, description, screenshots
- [ ] [Must] Open the demo link logged out / in a private window to confirm judges can reach it
- [ ] [Must] **Submit** ✅
- [ ] [Should] Fill the developer feedback survey ($200 Feedback Award)

### Mon Dec 7 – Tue Dec 8 — Buffer
- [ ] Fixes only. No new features
- [ ] Re-check the demo post still works

---

## Daily routine
1. Pull, run tests, `npm run dev`.
2. Do the day's tasks in order: Must → Should → Could.
3. Test on phone inside Reddit before stopping.
4. Commit with a clear message, tick boxes here.

## Risks & fallbacks

| Risk | Fallback |
|---|---|
| Three.js starter or Devvit setup fights you | Ask in Devvit Discord on day 1; use the hello-world template and add Three.js manually |
| Models too heavy / slow on phone | Fewer polygons, instancing, or keep code-built block models with nicer colors |
| Journeys not allowlisted in time | Ship without it; mention it's integrated and pending approval |
| Farm editor takes too long | Ship editor as "Could"; keep share route + herd counter as the Reddit-y core |
| Not enough levels | Use the solver to check quick variations of good levels (mirror, shift guards) |
| Falling behind | Cut Could items first, then Should items from Week 3. Never cut polish week |

## Decision log
| Date | Decision |
|---|---|
| Nov 12 | Turn-based (not real-time); 3D with Three.js on Devvit Web; Godot kept for a later Steam version |
| Nov 12 | Hero: Bessie the cow rescues other cows; rescued cows follow in a line |
| Nov 12 | Humor through our own lines and characters; no meme images or Reddit-themed jokes |
| Nov 12 | Starter server is Hono (not Express). Scaffolded from the template zip because `npm create devvit` needs a browser login |
| Nov 12 | Schedule lives in `src/shared/daily.ts` (not `levels/schedule.ts`). Day 1 = Nov 12 2026 UTC. Until there are more levels, every day cycles the 3 prototypes |
| Nov 14 | Level-quality metrics (`src/shared/levelStats.ts`) showed the 3 prototypes never need tall grass. Added a seeded generator (`npm run generate-levels`) that keeps only farms where guards cost moves, grass is required and (stage 3) the line must hide. Nights 2–41 are generated; curate/replace with hand-made or editor farms as playtests come in |
| Nov 14 | Share route is `/api/share` (spoiler-free: stars + moves, no route). One share per player per night. Game-feel pass: squash/stretch, dust, sparkle, trauma shake, hit-stop + red vignette on caught, confetti on win |
| Nov 14 | UI style: every element is a farm object and the material carries meaning: wood = controls, kraft paper = messages, the farmer's notebook = caught, chalkboard = public results, county-fair rosettes = stars (blue 1st / red 2nd / white 3rd). Fonts: Ultra + Bitter. No glass panels, emoji icons, all-caps labels or middle-dot meta strings |
| Nov 14 | Weekly twists approved and built: Mon sleeping dog, Tue flickering lantern (2 dark turns; 1 would never open a gap under the now+next rule), Wed sneezy friend, Thu pushable scarecrow, Fri mixed, weekends classic. Each night teaches → tests → combines. Generator keeps a twist level only if the twist changes the solution. Local preview: `?night=N` (offline only) |
| Nov 12 | Early versions of herd counter, Web Audio sounds, speech bubbles and stage-1 hints done ahead of schedule. Placeholder models are code-built until the Blender .glb files land |
