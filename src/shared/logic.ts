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

export const same = (a: RC, b: RC): boolean => a[0] === b[0] && a[1] === b[1];
export const key = (p: RC): string => `${p[0]},${p[1]}`;

export function makeLevel(def: LevelDef): Level {
  let start: RC = [0, 0];
  let exit: RC = [0, 0];
  const pens: RC[] = [];
  def.map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch === 'S') start = [r, c];
      if (ch === 'E') exit = [r, c];
      if (ch === 'P') pens.push([r, c]);
    })
  );
  return { ...def, rows: def.map.length, cols: def.map[0]?.length ?? 0, start, exit, pens };
}

export const tileAt = (L: Level, r: number, c: number): string => {
  if (r < 0 || c < 0 || r >= L.rows || c >= L.cols) return '#';
  return L.map[r]?.[c] ?? '#';
};
export const blocks = (ch: string): boolean => ch === 'H' || ch === '#';

/** Number of turns after which every guard patrol repeats. */
export function guardPeriod(g: GuardDef): number {
  return g.path.length <= 1 ? 1 : 2 * (g.path.length - 1);
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
export function levelPeriod(L: Level): number {
  return L.guards.reduce((acc, g) => {
    const p = guardPeriod(g);
    return (acc * p) / gcd(acc, p);
  }, 1);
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

/** For each guard, the set of tile keys its light covers at turn t. */
export function litByGuard(L: Level, t: number): Set<string>[] {
  return L.guards.map((g) => {
    const lit = new Set<string>();
    const { pos, face } = guardAt(g, t);
    for (let k = 1; k <= g.range; k++) {
      const r = pos[0] + face[0] * k;
      const c = pos[1] + face[1] * k;
      if (blocks(tileAt(L, r, c))) break;
      lit.add(`${r},${c}`);
    }
    return lit;
  });
}

/** All lit tiles at turn t, merged. */
export function litTiles(L: Level, t: number): Set<string> {
  const all = new Set<string>();
  for (const s of litByGuard(L, t)) for (const k of s) all.add(k);
  return all;
}

export function caughtAt(L: Level, cows: RC[], t: number): Caught | null {
  const lit = litByGuard(L, t);
  for (let i = 0; i < cows.length; i++) {
    const p = cows[i];
    if (!p) continue;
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
});

export function step(L: Level, s: State, action: Dir): StepResult {
  let b: RC = s.b;
  let line: RC[] = s.line.map((p): RC => [p[0], p[1]]);
  let order = [...s.order];
  const freed = [...s.freed];
  let freedNow = -1;

  if (action !== 'wait') {
    const d = DIRS[action];
    const nb: RC = [b[0] + d[0], b[1] + d[1]];
    if (blocks(tileAt(L, nb[0], nb[1]))) return { invalid: true };
    if (line.some((p) => same(p, nb))) return { invalid: true };
    if (L.guards.some((g) => same(guardAt(g, s.t).pos, nb))) return { invalid: true };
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

  const cows: RC[] = [b, ...line];
  const caught = caughtAt(L, cows, s.t) ?? caughtAt(L, cows, s.t + 1);
  const won = !caught && same(b, L.exit) && freed.every(Boolean);
  return { invalid: false, state: { b, line, order, freed, t: s.t + 1 }, caught, won, freedNow };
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
