// Measures how good a level is as a puzzle, using the solver. Shared by the validator and the generator.
import { ALL_ACTIONS, initState, levelPeriod, litTiles, step, tileAt } from './logic';
import { solve } from './solver';
import type { Dir, Level, State } from './types';

export type LevelStats = {
  par: number;
  /** States the BFS explored before finding the shortest route (search effort). */
  explored: number;
  /** Extra moves the guards force compared with the same farm without guards. 0 = guards don't matter. */
  guardCost: number;
  /** How many different shortest routes exist (capped). Fewer = tighter puzzle. */
  optimalRoutes: number;
  waits: number;
  /** Turns in the best route where a cow survives inside the light only because of tall grass. */
  grassCover: number;
  /** Same, but for a follower (the line itself has to hide). */
  lineCover: number;
  route: Dir[];
  /** Single difficulty number used to order stages. */
  difficulty: number;
};

const stateKey = (s: State, period: number): string =>
  `${s.b[0]},${s.b[1]}|${s.line.map((p) => `${p[0]},${p[1]}`).join(';')}|${s.freed
    .map((f) => (f ? 1 : 0))
    .join('')}|${s.t % period}|${s.crows.map((p) => `${p[0]},${p[1]}`).join(';')}`;

/** Count shortest winning routes with a layered BFS (path counts per state at its first depth). */
export function countOptimalRoutes(L: Level, par: number, cap = 9999): number {
  const period = levelPeriod(L);
  let layer = new Map<string, { s: State; n: number }>();
  const start = initState(L);
  layer.set(stateKey(start, period), { s: start, n: 1 });
  const seen = new Set<string>(layer.keys());
  for (let depth = 0; depth < par; depth++) {
    const next = new Map<string, { s: State; n: number }>();
    let wins = 0;
    for (const { s, n } of layer.values()) {
      for (const a of ALL_ACTIONS) {
        const r = step(L, s, a);
        if (r.invalid || r.caught) continue;
        if (r.won) {
          wins += n;
          continue;
        }
        const k = stateKey(r.state, period);
        if (seen.has(k) && !next.has(k)) continue;
        const cur = next.get(k);
        if (cur) cur.n = Math.min(cap, cur.n + n);
        else next.set(k, { s: r.state, n });
      }
    }
    if (depth === par - 1) return Math.min(cap, wins);
    for (const k of next.keys()) seen.add(k);
    layer = next;
    if (layer.size === 0) break;
  }
  return 0;
}

export function levelStats(L: Level): LevelStats | null {
  const res = solve(L);
  if (!res) return null;
  const par = res.moves.length;
  const free = solve({ ...L, guards: [] });
  const guardCost = free ? par - free.moves.length : 0;

  let grassCover = 0;
  let lineCover = 0;
  let s = initState(L);
  for (const m of res.moves) {
    const r = step(L, s, m);
    if (r.invalid) break;
    s = r.state;
    const lit = new Set([...litTiles(L, s.t - 1, s.crows), ...litTiles(L, s.t, s.crows)]);
    const cows = [s.b, ...s.line];
    cows.forEach((p, i) => {
      if (lit.has(`${p[0]},${p[1]}`) && tileAt(L, p[0], p[1]) === 'T') {
        grassCover++;
        if (i > 0) lineCover++;
      }
    });
  }
  const optimalRoutes = countOptimalRoutes(L, par);
  const waits = res.moves.filter((m) => m === 'wait').length;
  const difficulty =
    par * 0.6 + guardCost * 1.5 + Math.log2(res.explored) * 1.2 + lineCover * 1.5 - Math.log2(1 + optimalRoutes) * 0.8;
  return {
    par,
    explored: res.explored,
    guardCost,
    optimalRoutes,
    waits,
    grassCover,
    lineCover,
    route: res.moves,
    difficulty: Math.round(difficulty * 10) / 10,
  };
}
