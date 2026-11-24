import { describe, expect, it } from 'vitest';
import { makeLevel, replay } from '../src/shared/logic';
import { POOL, SCHEDULE, parseLevelDef } from '../src/shared/levels/index';
import { solve, solveBell } from '../src/shared/solver';
import type { Dir } from '../src/shared/types';

const lvl = (v: object) => makeLevel(parseLevelDef({ id: 't', name: 't', friends: [], guards: [], ...v }));

describe('golden cowbell (the daily bonus)', () => {
  // S at the bottom, E at the top, bell one column to the right.
  const map = ['.E..', '....', '....', '.S..'];

  it('counts only when Bessie stands on it and still escapes', () => {
    const L = lvl({ map, bell: [1, 2] });
    const straight: Dir[] = ['up', 'up', 'up'];
    const viaBell: Dir[] = ['up', 'up', 'right', 'up', 'left'];
    expect(replay(L, straight)).toEqual({ won: true, moves: 3, bell: false });
    expect(replay(L, viaBell)).toEqual({ won: true, moves: 5, bell: true });
    // took it but never got out: nothing
    expect(replay(L, ['up', 'up', 'right']).bell).toBe(false);
  });

  it('the bell solver finds the shortest route through the bell; plain par is unchanged', () => {
    const L = lvl({ map, bell: [1, 2] });
    expect(solve(L)?.moves.length).toBe(3);
    const sol = solveBell(L);
    expect(sol?.moves.length).toBe(5);
    if (sol) expect(replay(L, sol.moves).bell).toBe(true);
  });

  it('must sit on open ground', () => {
    expect(() => lvl({ map, bell: [0, 1] })).toThrow(); // on the exit
    expect(() => lvl({ map: ['.E..', '.#..', '....', '.S..'], bell: [1, 1] })).toThrow(); // in a fence
  });

  it('every night has one golden bell, reachable for 2-6 moves over par', () => {
    for (const ids of SCHEDULE) {
      const defs = ids.map((id) => POOL.find((l) => l.id === id));
      const withBell = defs.filter((d) => d?.bell);
      expect(withBell.length).toBe(1);
      const def = withBell[0];
      if (!def) continue;
      const L = makeLevel(def);
      const sol = solveBell(L, 1_500_000);
      expect(sol, def.id).not.toBeNull();
      const extra = (sol?.moves.length ?? 0) - (def.par ?? 0);
      expect(extra, def.id).toBeGreaterThanOrEqual(2);
      expect(extra, def.id).toBeLessThanOrEqual(6);
    }
  }, 120_000);
});
