// Breadth-first search over (Bessie, line, freed pens, t mod period, scarecrows, bales, goats).
// Returns the shortest winning move list, or null if the level can't be solved.
import { ALL_ACTIONS, initState, levelPeriod, onBell, step } from './logic';
import type { Dir, Level, State } from './types';

export type SolveResult = { moves: Dir[]; explored: number } | null;

const stateKey = (s: State, period: number): string =>
  `${s.b[0]},${s.b[1]}|${s.line.map((p) => `${p[0]},${p[1]}`).join(';')}|${s.freed
    .map((f) => (f ? 1 : 0))
    .join('')}|${s.t % period}|${s.crows.map((p) => `${p[0]},${p[1]}`).join(';')}|${s.bales
    .map((p, i) => `${p[0]},${p[1]},${s.bites[i] ?? 0}`)
    .sort()
    .join(';')}|${s.stock}|${s.hidden.map((h) => (h ? 1 : 0)).join('')}`;

export function solve(L: Level, maxStates = 2_000_000): SolveResult {
  const r = search(L, maxStates);
  return r === 'too-big' ? null : r;
}

/** Shortest win that also takes the level's golden cowbell (null if it has none, or it can't be done). */
export function solveBell(L: Level, maxStates = 2_000_000): SolveResult {
  if (!L.bell) return null;
  const r = search(L, maxStates, true);
  return r === 'too-big' ? null : r;
}

type Node = { s: State; k: string; got: boolean };

/**
 * Like solve, but tells "no route exists" (null) apart from "gave up after maxStates" ('too-big').
 * With `bell`, only wins where Bessie stood on the golden cowbell on the way count.
 */
export function search(L: Level, maxStates: number, bell = false): SolveResult | 'too-big' {
  const period = levelPeriod(L);
  const start = initState(L);
  const seen = new Map<string, { prev: string | null; move: Dir | null }>();
  const tag = (got: boolean) => (bell ? (got ? '|1' : '|0') : '');
  const startKey = stateKey(start, period) + tag(false);
  seen.set(startKey, { prev: null, move: null });

  let frontier: Node[] = [{ s: start, k: startKey, got: false }];
  while (frontier.length > 0) {
    const next: Node[] = [];
    for (const { s, k, got } of frontier) {
      for (const a of ALL_ACTIONS) {
        const r = step(L, s, a);
        if (r.invalid || r.caught) continue;
        const has = got || (bell && onBell(L, r.state.b));
        const nk = stateKey(r.state, period) + tag(has);
        if (seen.has(nk)) continue;
        seen.set(nk, { prev: k, move: a });
        if (r.won && (!bell || has)) return { moves: unwind(seen, nk), explored: seen.size };
        if (r.won) continue; // escaped without the bell: that run is over
        if (seen.size > maxStates) return 'too-big';
        next.push({ s: r.state, k: nk, got: has });
      }
    }
    frontier = next;
  }
  return null;
}

function unwind(seen: Map<string, { prev: string | null; move: Dir | null }>, k: string): Dir[] {
  const out: Dir[] = [];
  let cur: string | null = k;
  while (cur) {
    const node = seen.get(cur);
    if (!node || !node.move) break;
    out.push(node.move);
    cur = node.prev;
  }
  return out.reverse();
}
