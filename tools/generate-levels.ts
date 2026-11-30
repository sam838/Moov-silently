// Seeded level generator: builds random farms, solves them, and keeps only the ones where the
// mechanics matter (guards cost moves, tall grass is needed, the line itself has to hide, and
// on twist nights the twist really changes the solution). Then writes the nightly schedule.
//
// Nightly twist by weekday (UTC): Mon sleeping dog, Tue flickering lantern, Wed sneezy friend,
// Thu scarecrow, Fri one of those four, Sat/Sun classic.
// Each night teaches its twist on stage 1, tests it on stage 2, combines it with hiding on stage 3.
// Sundays end on a Big Farm: stage 3 is a 12 x 9 field with three guards (generated with its own
// random stream, so every other level stays exactly the same).
//
// Usage: npx tsx tools/generate-levels.ts [--days 40] [--seed 7] [--tries 4000]
//        npx tsx tools/generate-levels.ts --big-only   (only the Sunday Big Farms: patches the existing
//        generated.json + schedule.json, every other level stays exactly as it is)
// Output: src/shared/levels/generated.json (levels) + src/shared/levels/schedule.json (night -> ids)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCHEDULE_EPOCH_UTC } from '../src/shared/daily';
import { levelStats, type LevelStats } from '../src/shared/levelStats';
import { initState, levelPeriod, litTiles, makeLevel, step, wakeTiles } from '../src/shared/logic';
import { solve } from '../src/shared/solver';
import type { GuardDef, Level, LevelDef, RC, Twist } from '../src/shared/types';

const arg = (name: string, d: number) => {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) ? v : d;
};
const DAYS = arg('days', 40);
const SEED = arg('seed', 7);
const TRIES = arg('tries', 4000);

const ROWS = 9;
const COLS = 7;
type Dims = { rows: number; cols: number };
const NORMAL: Dims = { rows: ROWS, cols: COLS };
const BIG: Dims = { rows: 12, cols: 9 };
/** Big farms: skip candidates whose patrols take ages to repeat, or whose search grows too big to verify. */
const BIG_MAX_PERIOD = 36;
const BIG_SOLVE_CAP = 500_000;
const BIG_ONLY = process.argv.includes('--big-only');

function mulberry32(a: number) {
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Tier = 1 | 2 | 3;
type Spec = {
  friends: number;
  guards: number;
  par: [number, number];
  minGuardCost: number;
  maxRoutes: number;
  /** Classic-night requirement (grass / line hiding). Twist nights use twistOk instead (see accept()). */
  accept: (s: LevelStats) => boolean;
  score: (s: LevelStats) => number;
};

const SPECS: Record<Tier, Spec> = {
  1: {
    friends: 1,
    guards: 1,
    par: [8, 12],
    minGuardCost: 2,
    maxRoutes: 60,
    accept: (s) => s.waits >= 1 || s.grassCover >= 1,
    score: (s) => s.grassCover * 2 + s.waits - Math.log2(1 + s.optimalRoutes),
  },
  2: {
    friends: 1,
    guards: 2,
    par: [12, 20],
    minGuardCost: 4,
    maxRoutes: 300,
    accept: (s) => s.grassCover >= 1,
    score: (s) => s.grassCover * 2 + s.guardCost - Math.log2(1 + s.optimalRoutes),
  },
  3: {
    friends: 2,
    guards: 2,
    par: [18, 30],
    minGuardCost: 5,
    maxRoutes: 800,
    accept: (s) => s.lineCover >= 1,
    score: (s) => s.lineCover * 3 + s.grassCover + s.guardCost - Math.log2(1 + s.optimalRoutes),
  },
};

/** Sunday's stage 3: twice the field, three guards, the whole herd has to hide along the way. */
const BIG_SPEC: Spec = {
  friends: 2,
  guards: 3,
  par: [24, 40],
  minGuardCost: 5,
  maxRoutes: 2000,
  accept: (s) => s.lineCover >= 1 && s.grassCover >= 2,
  score: (s) => s.lineCover * 3 + s.grassCover + s.guardCost - Math.log2(1 + s.optimalRoutes),
};

const FRIENDS = [
  'Daisy', 'Clover', 'Rosie', 'Mabel', 'Buttercup', 'Peaches', 'Hazel', 'Penny', 'Lulu', 'Marigold',
  'Bluebell', 'Nutmeg', 'Pickles', 'Biscuit', 'Toffee', 'Dolly', 'Maple', 'Olive', 'Pearl', 'Ginger',
  'Waffles', 'Moonpie', 'Pudding', 'Snickers', 'Truffle', 'Juniper', 'Poppy', 'Sprout', 'Bramble', 'Fern',
];
const NAME_A = ['Lantern', 'Haystack', 'Moonlit', 'Muddy', 'Sleepy', 'Creaky', 'Midnight', 'Barnyard', 'Foggy', 'Clover', 'Starry', 'Sneaky', 'Squeaky', 'Dusty'];
const NAME_B = ['Lane', 'Shuffle', 'Meadow', 'Detour', 'Crossing', 'Patrol', 'Hideout', 'Tiptoe', 'Gap', 'Corner', 'Getaway', 'Loop', 'Dash', 'Maze'];
const TWIST_NAMES: Record<Twist, string[]> = {
  none: [],
  sleeper: ['Let Sleeping Dogs Lie', 'Tiptoe Past Rex', 'Snore Patrol', 'Do Not Wake', 'Nap Time', 'Hush Little Doggy'],
  flicker: ['Lights Out', 'Blink and Go', 'Bad Batteries', 'Flicker Dash', 'Dark Window', 'Two Turns of Dark'],
  sneeze: ['Bless You', 'Achoo Avenue', 'Hay Fever', 'Gesundheit', 'Hold It In', 'Pollen Season'],
  scarecrow: ['Straw Shadow', 'Push Comes to Shove', 'Scarecrow Shuffle', 'Build a Shadow', 'Straw Man', 'Stand Here Please'],
};

const DAY_MS = 86_400_000;
const FOUR: readonly Twist[] = ['sleeper', 'flicker', 'sneeze', 'scarecrow'];
function twistForNight(night: number, rnd: () => number): Twist {
  const weekday = new Date(SCHEDULE_EPOCH_UTC + (night - 1) * DAY_MS).getUTCDay(); // 0 Sun .. 6 Sat
  switch (weekday) {
    case 1:
      return 'sleeper';
    case 2:
      return 'flicker';
    case 3:
      return 'sneeze';
    case 4:
      return 'scarecrow';
    case 5:
      return FOUR[Math.floor(rnd() * FOUR.length)] ?? 'sleeper';
    default:
      return 'none';
  }
}

function generateMap(
  rnd: () => number,
  spec: Spec,
  twist: Twist,
  dims: Dims = NORMAL
): { map: string[]; guards: GuardDef[]; extra: Partial<LevelDef> } | null {
  const ROWS = dims.rows;
  const COLS = dims.cols;
  const big = ROWS > NORMAL.rows;
  const g: string[][] = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => '.'));
  const pickInt = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const exitC = pickInt(1, COLS - 2);
  for (let c = 0; c < COLS; c++) g[0]![c] = c === exitC ? 'E' : rnd() < 0.4 ? 'H' : '#';
  const startC = pickInt(1, COLS - 2);
  g[ROWS - 1]![startC] = 'S';
  const patches = pickInt(3, 5) + (big ? pickInt(2, 3) : 0);
  for (let p = 0; p < patches; p++) {
    let r = pickInt(1, ROWS - 2);
    let c = pickInt(0, COLS - 1);
    const size = pickInt(2, 4);
    for (let k = 0; k < size; k++) {
      if (g[r]![c] === '.') g[r]![c] = 'T';
      if (rnd() < 0.5) c = Math.min(COLS - 1, Math.max(0, c + (rnd() < 0.5 ? -1 : 1)));
      else r = Math.min(ROWS - 2, Math.max(1, r + (rnd() < 0.5 ? -1 : 1)));
    }
  }
  const hay = pickInt(2, 5) + (big ? pickInt(1, 3) : 0);
  for (let h = 0; h < hay; h++) {
    const r = pickInt(2, ROWS - 2);
    const c = pickInt(0, COLS - 1);
    if (g[r]![c] === '.' || g[r]![c] === 'T') g[r]![c] = 'H';
  }
  for (let f = 0; f < spec.friends; f++) {
    for (let t = 0; t < 30; t++) {
      const r = pickInt(1, ROWS - 4);
      const c = pickInt(0, COLS - 1);
      if (g[r]![c] !== '.' && g[r]![c] !== 'T') continue;
      if (r === 1 && Math.abs(c - exitC) <= 1) continue;
      g[r]![c] = 'P';
      break;
    }
  }
  const near = (r: number, c: number, ch: string) =>
    [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 0]].some(([dr, dc]) => g[r + dr!]?.[c + dc!] === ch);
  // Twist props are placed before guards so patrols route around them.
  if (twist === 'sleeper') {
    const n = spec.friends > 1 ? pickInt(1, 2) : 1;
    for (let k = 0, t = 0; k < n && t < 40; t++) {
      const r = pickInt(3, ROWS - 3);
      const baseC = rnd() < 0.5 ? startC : exitC;
      const c = Math.min(COLS - 1, Math.max(0, baseC + pickInt(-1, 1)));
      if (g[r]![c] !== '.' || near(r, c, 'S') || near(r, c, 'P') || near(r, c, 'E') || near(r, c, 'Z')) continue;
      g[r]![c] = 'Z';
      k++;
    }
  }
  const walkable = (r: number, c: number) =>
    r >= 1 && r <= ROWS - 2 && c >= 0 && c < COLS && (g[r]![c] === '.' || g[r]![c] === 'T');
  const guards: GuardDef[] = [];
  for (let k = 0; k < spec.guards; k++) {
    for (let t = 0; t < 40; t++) {
      const horizontal = rnd() < 0.6;
      const len = pickInt(3, horizontal ? COLS : Math.min(ROWS - 4, 7));
      const r0 = pickInt(1, ROWS - 2);
      const c0 = pickInt(0, COLS - 1);
      const path: RC[] = [];
      let r = r0;
      let c = c0;
      let ok = true;
      for (let i = 0; i < len; i++) {
        if (!walkable(r, c) || guards.some((gd) => gd.path.some((p) => p[0] === r && p[1] === c))) {
          ok = false;
          break;
        }
        path.push([r, c]);
        r += horizontal ? 0 : 1;
        c += horizontal ? 1 : 0;
      }
      if (!ok || path.length < 3) continue;
      if (rnd() < 0.3) {
        const last = path[path.length - 1]!;
        const tr = horizontal ? (rnd() < 0.5 ? -1 : 1) : 0;
        const tc = horizontal ? 0 : rnd() < 0.5 ? -1 : 1;
        for (let i = 1; i <= 2; i++) {
          const nr = last[0] + tr * i;
          const nc = last[1] + tc * i;
          if (!walkable(nr, nc)) break;
          path.push([nr, nc]);
        }
      }
      const kind = k === 0 || rnd() < 0.5 ? 'farmer' : 'dog';
      const gd: GuardDef = { kind, path, range: kind === 'farmer' ? pickInt(2, 3) : 2 };
      if (twist === 'flicker' && (k === 0 || rnd() < 0.5)) gd.flicker = pickInt(4, 5);
      guards.push(gd);
      break;
    }
  }
  if (guards.length < spec.guards) return null;
  if (twist === 'scarecrow') {
    const n = pickInt(1, 2);
    const onPath = (r: number, c: number) => guards.some((gd) => gd.path.some((p) => p[0] === r && p[1] === c));
    for (let k = 0, t = 0; k < n && t < 60; t++) {
      const gd = guards[Math.floor(rnd() * guards.length)]!;
      const p = gd.path[Math.floor(rnd() * gd.path.length)]!;
      const horizontal = gd.path.length > 1 && gd.path[0]![0] === gd.path[1]![0];
      const off = rnd() < 0.5 ? -1 : 1;
      const r = horizontal ? p[0] + off : p[0];
      const c = horizontal ? p[1] : p[1] + off;
      if (r < 1 || r > ROWS - 2 || c < 0 || c >= COLS) continue;
      if (g[r]![c] !== '.' || near(r, c, 'S') || onPath(r, c)) continue;
      g[r]![c] = 'C';
      k++;
    }
    if (!g.some((row) => row.includes('C'))) return null;
  }
  const extra: Partial<LevelDef> = { twist };
  if (twist === 'sneeze') {
    extra.sneezer = 0;
    extra.sneezeEvery = 4;
  }
  return { map: g.map((row) => row.join('')), guards, extra };
}

/** The same level with its twist removed, to measure whether the twist matters. */
function withoutTwist(def: LevelDef, twist: Twist): LevelDef {
  if (twist === 'sleeper') return { ...def, map: def.map.map((r) => r.replace(/Z/g, '.')) };
  if (twist === 'scarecrow') return { ...def, map: def.map.map((r) => r.replace(/C/g, '.')) };
  if (twist === 'flicker') {
    return { ...def, guards: def.guards.map(({ flicker: _f, ...g }) => g) };
  }
  if (twist === 'sneeze') {
    const { sneezer: _s, sneezeEvery: _e, ...rest } = def;
    return rest;
  }
  return def;
}

function pushesIn(L: Level, route: LevelStats['route']): number {
  let s = initState(L);
  let n = 0;
  for (const m of route) {
    const r = step(L, s, m);
    if (r.invalid) break;
    if (r.pushed >= 0) n++;
    s = r.state;
  }
  return n;
}

/** How much the twist changes the puzzle (0 = it doesn't matter, reject). */
function twistImpact(def: LevelDef, L: Level, stats: Pick<LevelStats, 'par' | 'route'>, twist: Twist): number {
  if (twist === 'none') return 0;
  const plain = solve(makeLevel(withoutTwist(def, twist)));
  const plainPar = plain ? plain.moves.length : Infinity;
  switch (twist) {
    case 'sleeper': // the nap forces a detour
      return plainPar === Infinity ? 0 : Math.max(0, stats.par - plainPar);
    case 'flicker': // the dark gap is what makes it possible / quicker
      return plainPar === Infinity ? 4 : Math.max(0, plainPar - stats.par - 1);
    case 'sneeze': // sneezing changes the route
      return plainPar === Infinity ? 0 : Math.max(0, stats.par - plainPar);
    case 'scarecrow': // you must push it, and it has to be your shadow (worse without it)
      if (pushesIn(L, stats.route) === 0) return 0;
      return plainPar === Infinity ? 4 : Math.max(0, plainPar - stats.par);
  }
}

type Candidate = { def: LevelDef; stats: LevelStats; score: number; impact: number };

function generateTier(tier: Tier, twist: Twist, want: number, rnd: () => number, dims: Dims = NORMAL, specIn?: Spec): Candidate[] {
  const spec = specIn ?? SPECS[tier];
  const out: Candidate[] = [];
  const seenMaps = new Set<string>();
  let tries = 0;
  const budget = TRIES * Math.max(1, want) * (twist === 'none' ? 1 : 3);
  while (out.length < want * 2 && tries < budget) {
    tries++;
    const gen = generateMap(rnd, spec, twist, dims);
    if (!gen) continue;
    const key = gen.map.join('/') + JSON.stringify(gen.guards);
    if (seenMaps.has(key)) continue;
    seenMaps.add(key);
    const def: LevelDef = {
      id: 'tmp',
      name: 'tmp',
      friends: Array.from({ length: spec.friends }, () => 'x'),
      map: gen.map,
      guards: gen.guards,
      ...gen.extra,
    };
    const L = makeLevel(def);
    if (L.pens.length !== spec.friends) continue;
    const big = dims.rows > NORMAL.rows;
    if (big && levelPeriod(L) > BIG_MAX_PERIOD) continue;
    const startKey = `${L.start[0]},${L.start[1]}`;
    if (litTiles(L, 0).has(startKey) || litTiles(L, 1).has(startKey) || wakeTiles(L).has(startKey)) continue;
    const quick = big ? solve(L, BIG_SOLVE_CAP) : solve(L);
    if (!quick || quick.moves.length < spec.par[0] || quick.moves.length > spec.par[1]) continue;
    if (twist !== 'none') {
      const pre = twistImpact(def, L, { par: quick.moves.length, route: quick.moves }, twist);
      if (pre < 1) continue;
    }
    const stats = levelStats(L);
    if (!stats) continue;
    if (stats.guardCost < spec.minGuardCost - (twist === 'none' ? 0 : 1) || stats.optimalRoutes > spec.maxRoutes) continue;
    let impact = 0;
    if (twist === 'none') {
      if (!spec.accept(stats)) continue;
    } else {
      impact = twistImpact(def, L, stats, twist);
      if (impact < 1) continue;
      // Stage 3 still has to make the herd hide (or at least hide twice) on top of the twist.
      if (tier === 3 && stats.lineCover < 1 && stats.grassCover < 2) continue;
    }
    out.push({ def, stats, impact, score: spec.score(stats) + impact * 2 });
    process.stdout.write(`\r  ${specIn ? 'big' : twist.padEnd(9)} tier ${tier}: ${out.length}/${want * 2} kept after ${tries} tries   `);
  }
  process.stdout.write('\n');
  return out.sort((a, b) => b.score - a.score).slice(0, want);
}

const rnd = mulberry32(SEED);
const firstNight = 2; // night 1 is the hand-made prototype night
const nights = Array.from({ length: DAYS }, (_, i) => firstNight + i);
const twists = nights.map((n) => twistForNight(n, rnd));
console.log(`Generating ${DAYS} nights (seed ${SEED}): ${twists.join(', ')}`);

const dir = (f: string) => fileURLToPath(new URL(`../src/shared/levels/${f}`, import.meta.url));
const json = (v: unknown) => JSON.stringify(v, null, 2).replace(/\[\s+(-?\d+),\s+(-?\d+)\s+\]/g, '[$1, $2]') + '\n';
const isSunday = (night: number) => new Date(SCHEDULE_EPOCH_UTC + (night - 1) * DAY_MS).getUTCDay() === 0;
const isLevel = (l: unknown): l is LevelDef => typeof l === 'object' && l !== null && 'id' in l && 'map' in l;

if (BIG_ONLY) {
  // Only the Sunday Big Farms: generate them and swap them in as those nights' stage 3.
  const readJson = (f: string): unknown => JSON.parse(readFileSync(dir(f), 'utf8'));
  const existing = readJson('generated.json');
  const sched = readJson('schedule.json');
  if (!Array.isArray(existing) || !Array.isArray(sched)) throw new Error('bad level files');
  const levelsNow: LevelDef[] = existing.filter(isLevel).filter((l) => !l.id.endsWith('-big'));
  const nightsSched = sched.map((ids) => (Array.isArray(ids) ? ids.map(String) : []));
  // (a re-run puts each Sunday's original stage 3 back first)
  nightsSched.forEach((ids) => {
    if (ids[2]?.endsWith('-big')) ids[2] = ids[2].replace(/-big$/, '');
  });
  const sundayIdx = nightsSched.map((_, i) => i).filter((i) => i > 0 && isSunday(i + 1));
  console.log(`Big Farms for ${sundayIdx.length} Sundays: nights ${sundayIdx.map((i) => i + 1).join(', ')}`);
  const bigs = generateTier(3, 'none', sundayIdx.length, mulberry32(SEED + 1000), BIG, BIG_SPEC);
  const BIG_NAMES = ['The Big Farm', 'Wide Open Spaces', 'The Whole Ranch', 'Long Way Round', 'Acres and Acres', 'The Grand Tour'];
  sundayIdx.forEach((i, k) => {
    const c = bigs[k];
    const ids = nightsSched[i];
    if (!c || !ids) return;
    const old = levelsNow.find((l) => l.id === ids[2]);
    const id = `${ids[2]}-big`;
    const friends = old && old.friends.length === c.def.friends.length ? old.friends : c.def.friends.map((_, f) => FRIENDS[(i * 3 + f) % FRIENDS.length]!);
    levelsNow.push({ ...c.def, id, name: BIG_NAMES[k % BIG_NAMES.length]!, friends, par: c.stats.par });
    ids[2] = id;
    console.log(`${id} par ${c.stats.par}  guards+${c.stats.guardCost}  routes ${c.stats.optimalRoutes}  grass ${c.stats.grassCover}  line ${c.stats.lineCover}`);
  });
  writeFileSync(dir('generated.json'), json(levelsNow));
  writeFileSync(dir('schedule.json'), json(nightsSched));
  console.log(`Big Farms: ${Math.min(bigs.length, sundayIdx.length)} of ${sundayIdx.length} Sundays filled.`);
  process.exit(0);
}

// Pools per (twist, tier), sized to how many nights use that twist.
const pools = new Map<string, Candidate[]>();
for (const tw of new Set(twists)) {
  const count = twists.filter((t) => t === tw).length;
  for (const tier of [1, 2, 3] as const) {
    const pool = generateTier(tier, tw, count, rnd);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
    pools.set(`${tw}:${tier}`, pool);
  }
}

// Sunday Big Farms, from their own random stream (so adding them changes nothing else).
const sundays = nights.filter(isSunday).length;
const bigPool = generateTier(3, 'none', sundays, mulberry32(SEED + 1000), BIG, BIG_SPEC);

const levels: LevelDef[] = [];
const schedule: string[][] = [];
let friendIdx = Math.floor(rnd() * FRIENDS.length);
const usedNames = new Set<string>();
const pickName = (tw: Twist) => {
  const themed = TWIST_NAMES[tw].filter((n) => !usedNames.has(n));
  if (themed.length && rnd() < 0.7) return themed[Math.floor(rnd() * themed.length)]!;
  for (let t = 0; t < 60; t++) {
    const n = `${NAME_A[Math.floor(rnd() * NAME_A.length)]} ${NAME_B[Math.floor(rnd() * NAME_B.length)]}`;
    if (!usedNames.has(n)) return n;
  }
  return `Night Patrol ${usedNames.size}`;
};
let missing = 0;
nights.forEach((night, d) => {
  const tw = twists[d]!;
  const ids: string[] = [];
  for (const tier of [1, 2, 3] as const) {
    const normal = pools.get(`${tw}:${tier}`)?.shift() ?? pools.get(`none:${tier}`)?.shift();
    // Still take the normal candidate above, so the other nights' levels don't shift.
    const c = tier === 3 && isSunday(night) ? (bigPool.shift() ?? normal) : normal;
    if (!c) {
      missing++;
      continue;
    }
    const id = `n${String(night).padStart(2, '0')}-${tier}`;
    const friends = c.def.friends.map(() => FRIENDS[friendIdx++ % FRIENDS.length]!);
    let name = tier === 1 ? `Rescue ${friends[0]}` : pickName(c.def.twist ?? 'none');
    if (usedNames.has(name)) name = pickName(c.def.twist ?? 'none');
    usedNames.add(name);
    levels.push({ ...c.def, id, name, friends, par: c.stats.par });
    ids.push(id);
    const st = c.stats;
    console.log(
      `${id} ${(c.def.twist ?? 'none').padEnd(9)} par ${String(st.par).padStart(2)}  guards+${st.guardCost}  twist+${c.impact}  routes ${String(st.optimalRoutes).padStart(4)}  grass ${st.grassCover}  line ${st.lineCover}  "${name}"`
    );
  }
  if (ids.length === 3) schedule.push(ids);
});
if (missing) console.warn(`${missing} stage slots could not be filled; raise --tries.`);

writeFileSync(dir('generated.json'), json(levels));
writeFileSync(dir('schedule.json'), json([['proto-1', 'proto-2', 'proto-3'], ...schedule]));
console.log(`Wrote ${levels.length} levels and ${schedule.length + 1} nights.`);
