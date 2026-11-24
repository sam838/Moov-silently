import { describe, expect, it } from 'vitest';
import { initState, makeLevel, replay, step } from '../src/shared/logic';
import { POOL, SCHEDULE, parseLevelDef } from '../src/shared/levels/index';
import { solve } from '../src/shared/solver';
import type { Dir, State } from '../src/shared/types';

const lvl = (v: object) => makeLevel(parseLevelDef({ id: 't', name: 't', friends: [], ...v }));
const run = (L: ReturnType<typeof lvl>, moves: Dir[]) => {
  let s: State = initState(L);
  for (const m of moves) {
    const r = step(L, s, m);
    if (r.invalid) return { invalid: true as const };
    if (r.caught) return { caught: r.caught };
    s = r.state;
  }
  return { s };
};

// A farmer at the left end of row 2 looks right along it (range 4): T and K sit in his beam.
const guards = [{ kind: 'farmer', range: 4, path: [[2, 0]], face: 'right' }];

describe('cardboard grass (the troll twist)', () => {
  it('real tall grass hides you in the light', () => {
    const L = lvl({ map: ['..E..', '.....', '..T..', '..S..'], guards });
    expect(run(L, ['up']).caught).toBeUndefined();
  });

  it('cardboard grass looks the same but does not: caught, and flagged as the fake', () => {
    const L = lvl({ map: ['..E..', '.....', '..K..', '..S..'], guards });
    const r = run(L, ['up']);
    expect(r.caught?.by).toBe('farmer');
    expect(r.caught?.fake).toBe(true);
  });

  it('is walkable like grass, and the solver routes around it in the light', () => {
    const L = lvl({ map: ['..E..', '.....', 'TTKTT', '.TS..'], guards });
    const sol = solve(L);
    expect(sol).not.toBeNull();
    if (sol) expect(replay(L, sol.moves).won).toBe(true);
  });

  it('every Friday cardboard level is solvable, has its par, and really contains cardboard', () => {
    const cards = POOL.filter((l) => l.twist === 'cardboard');
    expect(cards.length).toBeGreaterThanOrEqual(15);
    for (const def of cards) {
      expect(def.map.join('').includes('K')).toBe(true);
      expect(def.map.join('').includes('T')).toBe(true); // real grass too, for contrast
      const sol = solve(makeLevel(def));
      expect(sol?.moves.length).toBe(def.par);
    }
    // ...and they're on the schedule
    const scheduled = new Set(SCHEDULE.flat());
    expect(cards.every((l) => scheduled.has(l.id))).toBe(true);
  });
});
