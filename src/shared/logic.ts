// Rules engine. Pure and deterministic: no DOM, no Three.js, no Devvit.
// Used by the client (play), the server (replay to verify scores) and the solver.
import type { Caught, Dir, DropDir, GuardDef, Level, LevelDef, MoveDir, RC, State, StepResult } from './types';

export const DIRS: Record<MoveDir, RC> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};
export const DROPS: Record<DropDir, MoveDir> = {
  'hay-up': 'up',
  'hay-down': 'down',
  'hay-left': 'left',
  'hay-right': 'right',
};
export const dropFor = (d: MoveDir): DropDir => `hay-${d}`;
export const isDrop = (a: Dir): a is DropDir => a in DROPS;
export const ALL_ACTIONS: readonly Dir[] = ['up', 'down', 'left', 'right', 'wait', 'hay-up', 'hay-down', 'hay-left', 'hay-right'];
/** Bites the hungry Goat needs to finish a bale (so a bale next to him covers you for 2 turns). */
export const GOAT_BITES = 2;
export const SNEEZE_EVERY = 4;
export const SNEEZE_RANGE = 2;

export const same = (a: RC, b: RC): boolean => a[0] === b[0] && a[1] === b[1];
export const key = (p: RC): string => `${p[0]},${p[1]}`;
export const manhattan = (a: RC, b: RC): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);

export function makeLevel(def: LevelDef): Level {
  let start: RC = [0, 0];
  let exit: RC = [0, 0];
  const pens: RC[] = [];
  const sleepers: RC[] = [];
  const crows: RC[] = [];
  const hiders: RC[] = [];
  const munchers: RC[] = [];
  def.map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === 'S') start = [r, c];
      if (ch === 'E') exit = [r, c];
      if (ch === 'P') pens.push([r, c]);
      if (ch === 'Z') sleepers.push([r, c]);
      if (ch === 'C') crows.push([r, c]);
      if (ch === 'G') hiders.push([r, c]);
      if (ch === 'M') munchers.push([r, c]);
    })
  );
  // Scarecrows and goats live in the state, so their start tiles are plain grass in the level map.
  const map = def.map.map((row) => row.replace(/[CGM]/g, '.'));
  return { ...def, map, rows: map.length, cols: map[0]?.length ?? 0, start, exit, pens, sleepers, crows, hiders, munchers };
}

export const tileAt = (L: Level, r: number, c: number): string => {
  if (r < 0 || c < 0 || r >= L.rows || c >= L.cols) return '#';
  return L.map[r]?.[c] ?? '#';
};
export const blocks = (ch: string): boolean => ch === 'H' || ch === '#';

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number): number => (a * b) / gcd(a, b);

/** Number of turns after which every guard patrol repeats. */
export function guardPeriod(g: GuardDef): number {
  const walk = g.path.length <= 1 ? 1 : 2 * (g.path.length - 1);
  return g.flicker ? lcm(walk, g.flicker) : walk;
}

/** Turns after which everything time-based (patrols, flicker, sneezes) repeats. */
export function levelPeriod(L: Level): number {
  let p = L.guards.reduce((acc, g) => lcm(acc, guardPeriod(g)), 1);
  if (L.sneezer !== undefined) p = lcm(p, L.sneezeEvery ?? SNEEZE_EVERY);
  return p;
}

function pathAt(g: GuardDef, i: number): RC {
  const p = g.path[i];
  if (!p) throw new Error('guard path index out of range');
  return p;
}

/** Guard position at turn t and the direction it faces (towards its next step). */
export function guardAt(g: GuardDef, t: number): { pos: RC; face: RC } {
  const n = g.path.length;
  if (n <= 1) {
    const pos = pathAt(g, 0);
    return { pos, face: DIRS[g.face ?? 'down'] };
  }
  const period = 2 * (n - 1);
  const idx = (m: number) => (m < n ? m : period - m);
  const pos = pathAt(g, idx(t % period));
  const nxt = pathAt(g, idx((t + 1) % period));
  return { pos, face: [nxt[0] - pos[0], nxt[1] - pos[1]] };
}

/**
 * Flickering lantern: dark for the last 2 turns of every `flicker`-turn cycle.
 * Two dark turns in a row are needed for a real gap, because a tile must be safe both now and next turn.
 */
export const lanternOn = (g: GuardDef, t: number): boolean => !g.flicker || t % g.flicker < g.flicker - 2;

/** Things in the state that block lantern light: scarecrows, dropped bales, the Goat while he pretends to be hay. */
export function lightBlockers(L: Level, s: State): RC[] {
  return [...s.crows, ...s.bales, ...L.hiders.filter((_, i) => s.hidden[i])];
}
const startBlockers = (L: Level): RC[] => [...L.crows, ...L.hiders];

/** For each guard, the set of tile keys its light covers at turn t. Hay, fences and `blockers` block light. */
export function litByGuard(L: Level, t: number, blockers: readonly RC[] = startBlockers(L)): Set<string>[] {
  return L.guards.map((g) => {
    const lit = new Set<string>();
    if (!lanternOn(g, t)) return lit;
    const { pos, face } = guardAt(g, t);
    for (let k = 1; k <= g.range; k++) {
      const r = pos[0] + face[0] * k;
      const c = pos[1] + face[1] * k;
      if (blocks(tileAt(L, r, c)) || blockers.some((p) => p[0] === r && p[1] === c)) break;
      lit.add(`${r},${c}`);
    }
    return lit;
  });
}

/** All lit tiles at turn t, merged. */
export function litTiles(L: Level, t: number, blockers: readonly RC[] = startBlockers(L)): Set<string> {
  const all = new Set<string>();
  for (const s of litByGuard(L, t, blockers)) for (const k of s) all.add(k);
  return all;
}

/** Tiles where a cow must not END a turn because a sleeping dog would wake up. */
export function wakeTiles(L: Level): Set<string> {
  const out = new Set<string>();
  for (const z of L.sleepers) for (const d of Object.values(DIRS)) out.add(key([z[0] + d[0], z[1] + d[1]]));
  return out;
}

/** Is turn number T (moves made so far) a sneeze turn? */
export const isSneezeTurn = (L: Level, T: number): boolean =>
  L.sneezer !== undefined && T > 0 && T % (L.sneezeEvery ?? SNEEZE_EVERY) === 0;

export function caughtAt(L: Level, cows: RC[], t: number, blockers: readonly RC[] = startBlockers(L)): Caught | null {
  const lit = litByGuard(L, t, blockers);
  for (let i = 0; i < cows.length; i++) {
    const p = cows[i];
    if (!p) continue;
    const si = L.sleepers.findIndex((z) => manhattan(z, p) === 1);
    if (si >= 0) return { by: 'sleeper', guard: si, cow: i };
    for (let gi = 0; gi < L.guards.length; gi++) {
      const g = L.guards[gi];
      if (!g) continue;
      if (same(guardAt(g, t).pos, p)) return { by: 'bump', guard: gi, cow: i };
      // Only real tall grass (T) hides you. Cardboard grass (K) looks like it, and doesn't.
      const ch = tileAt(L, p[0], p[1]);
      if (lit[gi]?.has(key(p)) && ch !== 'T') {
        return ch === 'K' ? { by: g.kind, guard: gi, cow: i, fake: true } : { by: g.kind, guard: gi, cow: i };
      }
    }
  }
  return null;
}

export const initState = (L: Level): State => ({
  b: [L.start[0], L.start[1]],
  line: [],
  order: [],
  freed: L.pens.map(() => false),
  t: 0,
  crows: L.crows.map((p): RC => [p[0], p[1]]),
  bales: [],
  bites: [],
  stock: L.bales ?? 0,
  hidden: L.hiders.map(() => true),
  gone: [],
});

/** Every tile any guard ever stands on (bales can't be dropped there). */
const patrolCache = new WeakMap<Level, Set<string>>();
function patrolOf(L: Level): Set<string> {
  let out = patrolCache.get(L);
  if (!out) {
    out = new Set<string>();
    for (const g of L.guards) for (const p of g.path) out.add(key(p));
    patrolCache.set(L, out);
  }
  return out;
}

const has = (list: readonly RC[], p: RC) => list.some((q) => same(q, p));

export function step(L: Level, s: State, action: Dir): StepResult {
  let b: RC = s.b;
  let line: RC[] = s.line.map((p): RC => [p[0], p[1]]);
  let order = [...s.order];
  const freed = [...s.freed];
  const crows: RC[] = s.crows.map((p): RC => [p[0], p[1]]);
  let bales: RC[] = s.bales.map((p): RC => [p[0], p[1]]);
  let bites = [...s.bites];
  let stock = s.stock;
  const hidden = [...s.hidden];
  let freedNow = -1;
  let pushed = -1;
  let dropped: RC | null = null;
  const goatAt = (p: RC) => L.munchers.some((q) => same(q, p)) || L.hiders.some((q, i) => hidden[i] && same(q, p));

  if (isDrop(action)) {
    // Drop a bale on the tile next to Bessie. Only on plain ground nobody stands on or patrols.
    const d = DIRS[DROPS[action]];
    const at: RC = [b[0] + d[0], b[1] + d[1]];
    const ch = tileAt(L, at[0], at[1]);
    if (stock <= 0 || (ch !== '.' && ch !== 'T' && ch !== 'K')) return { invalid: true };
    if (has(L.sleepers, at) || has(crows, at) || has(line, at) || has(bales, at) || goatAt(at)) return { invalid: true };
    if (patrolOf(L).has(key(at))) return { invalid: true };
    stock--;
    dropped = at;
  } else if (action !== 'wait') {
    const d = DIRS[action];
    const nb: RC = [b[0] + d[0], b[1] + d[1]];
    if (blocks(tileAt(L, nb[0], nb[1]))) return { invalid: true };
    if (has(L.sleepers, nb) || has(bales, nb) || goatAt(nb)) return { invalid: true };
    if (has(line, nb)) return { invalid: true };
    if (L.guards.some((g) => same(guardAt(g, s.t).pos, nb))) return { invalid: true };
    const ci = crows.findIndex((p) => same(p, nb));
    if (ci >= 0) {
      // Push the scarecrow one tile, Sokoban style. Only onto plain open ground.
      const beyond: RC = [nb[0] + d[0], nb[1] + d[1]];
      const ch = tileAt(L, beyond[0], beyond[1]);
      const free =
        (ch === '.' || ch === 'T' || ch === 'K' || ch === 'S') &&
        !has(L.sleepers, beyond) &&
        !has(crows, beyond) &&
        !has(line, beyond) &&
        !has(bales, beyond) &&
        !goatAt(beyond) &&
        !L.guards.some((g) => same(guardAt(g, s.t).pos, beyond));
      if (!free) return { invalid: true };
      crows[ci] = beyond;
      pushed = ci;
    }
    const pi = L.pens.findIndex((p, i) => !freed[i] && same(p, nb));
    const newLine: RC[] = [[b[0], b[1]], ...line];
    if (pi >= 0) {
      // Freed friend joins at the front, on the tile Bessie just left. The rest of the line stays put.
      freed[pi] = true;
      order = [pi, ...order];
      freedNow = pi;
    } else {
      newLine.pop();
    }
    line = newLine;
    b = nb;
  }

  // The hungry Goat takes a bite out of every older bale next to him; GOAT_BITES bites and it's gone.
  const eaten: RC[] = [];
  if (L.munchers.length && bales.length) {
    const keep: RC[] = [];
    const keepBites: number[] = [];
    bales.forEach((p, i) => {
      let n = bites[i] ?? 0;
      if (L.munchers.some((m) => manhattan(m, p) === 1)) n++;
      if (n >= GOAT_BITES) eaten.push(p);
      else {
        keep.push(p);
        keepBites.push(n);
      }
    });
    bales = keep;
    bites = keepBites;
  }
  if (dropped) {
    bales.push(dropped);
    bites.push(0);
  }

  // The Goat hiding in the hay jumps out when a cow stops next to him, and takes his shade with him.
  const cows: RC[] = [b, ...line];
  let popped = -1;
  L.hiders.forEach((h, i) => {
    if (hidden[i] && cows.some((p) => manhattan(p, h) === 1)) {
      hidden[i] = false;
      if (popped < 0) popped = i;
    }
  });

  const T = s.t + 1;
  const blockers = [...crows, ...bales, ...L.hiders.filter((_, i) => hidden[i])];
  let caught = caughtAt(L, cows, s.t, blockers) ?? caughtAt(L, cows, T, blockers);
  if (!caught && isSneezeTurn(L, T) && L.sneezer !== undefined && freed[L.sneezer]) {
    // The sneezy friend sneezes: any guard within earshot (after its step) hears it.
    const k = order.indexOf(L.sneezer);
    const at = line[k];
    if (at) {
      const gi = L.guards.findIndex((g) => manhattan(guardAt(g, T).pos, at) <= SNEEZE_RANGE);
      if (gi >= 0) caught = { by: 'sneeze', guard: gi, cow: k + 1 };
    }
  }
  // Blame the Goat when his trick did it: he just popped or ate, or the hay he ate / pretended to be would have hidden you.
  const gone = eaten.length ? [...s.gone, ...eaten] : s.gone;
  if (caught && (caught.by === 'farmer' || caught.by === 'dog')) {
    const tricks = [...gone, ...L.hiders.filter((_, i) => !hidden[i])];
    const had = [...blockers, ...tricks];
    const coverWouldWork = tricks.length > 0 && !(caughtAt(L, cows, s.t, had) ?? caughtAt(L, cows, T, had));
    if (popped >= 0 || eaten.length > 0 || coverWouldWork) caught = { ...caught, goat: true };
  }
  const won = !caught && same(b, L.exit) && freed.every(Boolean);
  return {
    invalid: false,
    state: { b, line, order, freed, t: T, crows, bales, bites, stock, hidden, gone },
    caught,
    won,
    freedNow,
    pushed,
    dropped,
    popped,
    eaten,
  };
}

/** Golden cowbell: Bessie is standing on it. It only counts if she then escapes (see replay). */
export const onBell = (L: Level, b: RC): boolean => !!L.bell && same(L.bell, b);

export type ReplayResult = { won: boolean; moves: number; bell: boolean };

/** Server-side: replay a move list and return the verified result (and whether Bessie took the golden bell). */
export function replay(L: Level, moves: readonly Dir[]): ReplayResult {
  let s = initState(L);
  let bell = false;
  for (const m of moves) {
    if (!ALL_ACTIONS.includes(m)) return { won: false, moves: 0, bell: false };
    const r = step(L, s, m);
    if (r.invalid || r.caught) return { won: false, moves: 0, bell: false };
    s = r.state;
    if (onBell(L, s.b)) bell = true;
    if (r.won) return { won: true, moves: s.t, bell };
  }
  return { won: false, moves: 0, bell: false };
}

/** 3 stars at or under par, 2 stars up to par + 4, otherwise 1. */
export function starsFor(moves: number, par: number): 1 | 2 | 3 {
  if (moves <= par) return 3;
  if (moves <= par + 4) return 2;
  return 1;
}
