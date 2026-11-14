// Rules engine. Pure and deterministic: no DOM, no Three.js, no Devvit.
// Used by the client (play), the server (replay to verify scores) and the solver.
import type { Caught, Dir, GuardDef, Level, LevelDef, MoveDir, RC, State, StepResult } from './types';

export const DIRS: Record<MoveDir, RC> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};
export const ALL_ACTIONS: readonly Dir[] = ['up', 'down', 'left', 'right', 'wait'];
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
  def.map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === 'S') start = [r, c];
      if (ch === 'E') exit = [r, c];
      if (ch === 'P') pens.push([r, c]);
      if (ch === 'Z') sleepers.push([r, c]);
      if (ch === 'C') crows.push([r, c]);
    })
  );
  // Scarecrows move, so their start tiles are plain grass in the level map.
  const map = def.map.map((row) => row.replace(/C/g, '.'));
  return { ...def, map, rows: map.length, cols: map[0]?.length ?? 0, start, exit, pens, sleepers, crows };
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

/** For each guard, the set of tile keys its light covers at turn t. Hay, fences and scarecrows block light. */
export function litByGuard(L: Level, t: number, crows: readonly RC[] = L.crows): Set<string>[] {
  return L.guards.map((g) => {
    const lit = new Set<string>();
    if (!lanternOn(g, t)) return lit;
    const { pos, face } = guardAt(g, t);
    for (let k = 1; k <= g.range; k++) {
      const r = pos[0] + face[0] * k;
      const c = pos[1] + face[1] * k;
      if (blocks(tileAt(L, r, c)) || crows.some((p) => p[0] === r && p[1] === c)) break;
      lit.add(`${r},${c}`);
    }
    return lit;
  });
}

/** All lit tiles at turn t, merged. */
export function litTiles(L: Level, t: number, crows: readonly RC[] = L.crows): Set<string> {
  const all = new Set<string>();
  for (const s of litByGuard(L, t, crows)) for (const k of s) all.add(k);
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

export function caughtAt(L: Level, cows: RC[], t: number, crows: readonly RC[] = L.crows): Caught | null {
  const lit = litByGuard(L, t, crows);
  for (let i = 0; i < cows.length; i++) {
    const p = cows[i];
    if (!p) continue;
    const si = L.sleepers.findIndex((z) => manhattan(z, p) === 1);
    if (si >= 0) return { by: 'sleeper', guard: si, cow: i };
    for (let gi = 0; gi < L.guards.length; gi++) {
      const g = L.guards[gi];
      if (!g) continue;
      if (same(guardAt(g, t).pos, p)) return { by: 'bump', guard: gi, cow: i };
      if (lit[gi]?.has(key(p)) && tileAt(L, p[0], p[1]) !== 'T') {
        return { by: g.kind, guard: gi, cow: i };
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
});

const has = (list: readonly RC[], p: RC) => list.some((q) => same(q, p));

export function step(L: Level, s: State, action: Dir): StepResult {
  let b: RC = s.b;
  let line: RC[] = s.line.map((p): RC => [p[0], p[1]]);
  let order = [...s.order];
  const freed = [...s.freed];
  const crows: RC[] = s.crows.map((p): RC => [p[0], p[1]]);
  let freedNow = -1;
  let pushed = -1;

  if (action !== 'wait') {
    const d = DIRS[action];
    const nb: RC = [b[0] + d[0], b[1] + d[1]];
    if (blocks(tileAt(L, nb[0], nb[1]))) return { invalid: true };
    if (has(L.sleepers, nb)) return { invalid: true };
    if (has(line, nb)) return { invalid: true };
    if (L.guards.some((g) => same(guardAt(g, s.t).pos, nb))) return { invalid: true };
    const ci = crows.findIndex((p) => same(p, nb));
    if (ci >= 0) {
      // Push the scarecrow one tile, Sokoban style. Only onto plain open ground.
      const beyond: RC = [nb[0] + d[0], nb[1] + d[1]];
      const ch = tileAt(L, beyond[0], beyond[1]);
      const free =
        (ch === '.' || ch === 'T' || ch === 'S') &&
        !has(L.sleepers, beyond) &&
        !has(crows, beyond) &&
        !has(line, beyond) &&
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

  const T = s.t + 1;
  const cows: RC[] = [b, ...line];
  let caught = caughtAt(L, cows, s.t, crows) ?? caughtAt(L, cows, T, crows);
  if (!caught && isSneezeTurn(L, T) && L.sneezer !== undefined && freed[L.sneezer]) {
    // The sneezy friend sneezes: any guard within earshot (after its step) hears it.
    const k = order.indexOf(L.sneezer);
    const at = line[k];
    if (at) {
      const gi = L.guards.findIndex((g) => manhattan(guardAt(g, T).pos, at) <= SNEEZE_RANGE);
      if (gi >= 0) caught = { by: 'sneeze', guard: gi, cow: k + 1 };
    }
  }
  const won = !caught && same(b, L.exit) && freed.every(Boolean);
  return { invalid: false, state: { b, line, order, freed, t: T, crows }, caught, won, freedNow, pushed };
}

export type ReplayResult = { won: boolean; moves: number };

/** Server-side: replay a move list and return the verified result. */
export function replay(L: Level, moves: readonly Dir[]): ReplayResult {
  let s = initState(L);
  for (const m of moves) {
    if (!ALL_ACTIONS.includes(m)) return { won: false, moves: 0 };
    const r = step(L, s, m);
    if (r.invalid || r.caught) return { won: false, moves: 0 };
    s = r.state;
    if (r.won) return { won: true, moves: s.t };
  }
  return { won: false, moves: 0 };
}

/** 3 stars at or under par, 2 stars up to par + 4, otherwise 1. */
export function starsFor(moves: number, par: number): 1 | 2 | 3 {
  if (moves <= par) return 3;
  if (moves <= par + 4) return 2;
  return 1;
}
