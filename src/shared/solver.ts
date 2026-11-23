// Breadth-first search over (Bessie, line, freed pens, t mod period, scarecrows, bales, goats).
// Returns the shortest winning move list, or null if the level can't be solved.
import { ALL_ACTIONS, initState, levelPeriod, step } from './logic';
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

/** Like solve, but tells "no route exists" (null) apart from "gave up after maxStates" ('too-big'). */
export function search(L: Level, maxStates: number): SolveResult | 'too-big' {
  const period = levelPeriod(L);
  const start = initState(L);
  const seen = new Map<string, { prev: string | null; move: Dir | null }>();
  const startKey = stateKey(start, period);
  seen.set(startKey, { prev: null, move: null });

  let frontier: { s: State; k: string }[] = [{ s: start, k: startKey }];
  while (frontier.length > 0) {
    const next: { s: State; k: string }[] = [];
    for (const { s, k } of frontier) {
      for (const a of ALL_ACTIONS) {
        const r = step(L, s, a);
        if (r.invalid || r.caught) continue;
        const nk = stateKey(r.state, period);
        if (seen.has(nk)) continue;
        seen.set(nk, { prev: k, move: a });
        if (r.won) return { moves: unwind(seen, nk), explored: seen.size };
        if (seen.size > maxStates) return 'too-big';
        next.push({ s: r.state, k: nk });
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
