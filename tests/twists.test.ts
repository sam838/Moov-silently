import { describe, expect, it } from 'vitest';
import { initState, isSneezeTurn, lanternOn, levelPeriod, litTiles, makeLevel, replay, step, wakeTiles } from '../src/shared/logic';
import { parseLevelDef } from '../src/shared/levels/index';
import { solve } from '../src/shared/solver';
import type { Dir, State } from '../src/shared/types';

const lvl = (v: object) => makeLevel(parseLevelDef({ id: 't', name: 't', friends: [], guards: [], ...v }));
const run = (L: ReturnType<typeof lvl>, moves: Dir[]) => {
  let s: State = initState(L);
  for (const m of moves) {
    const r = step(L, s, m);
    if (r.invalid) return { invalid: true as const, s };
    if (r.caught) return { caught: r.caught, s: r.state };
    s = r.state;
  }
  return { s };
};

describe('sleeping dog', () => {
  const L = lvl({ map: ['..E..', '.....', '..Z..', '.....', '..S..'] });
  it('blocks the tile it sleeps on', () => {
    const next = lvl({ map: ['..E..', '.....', '..Z..', '..S..'] });
    expect(step(next, initState(next), 'up').invalid).toBe(true);
  });
  it('wakes (caught) when a cow ENDS a turn next to it', () => {
    const r = run(L, ['up']);
    expect(r.caught?.by).toBe('sleeper');
  });
  it('lets you tiptoe around at a distance', () => {
    expect(replay(L, ['left', 'left', 'up', 'up', 'up', 'up', 'right', 'right']).won).toBe(true);
    expect(wakeTiles(L).has('3,2')).toBe(true);
  });
});

describe('flickering lantern', () => {
  // Farmer stands at [1,4] facing left; his beam covers [1,1]..[1,3], the only way to the gate.
  const g = { kind: 'farmer', range: 3, path: [[1, 4]], face: 'left', flicker: 4 };
  const L = lvl({ map: ['#E###', '.....', '.S...'], guards: [g] });
  it('goes dark for 2 turns in every 4', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((t) => lanternOn(L.guards[0]!, t))).toEqual([
      true, true, false, false, true, true, false, false,
    ]);
    expect(litTiles(L, 2).size).toBe(0);
    expect(litTiles(L, 1).has('1,1')).toBe(true);
  });
  it('is part of the level period', () => {
    expect(levelPeriod(L)).toBe(4);
  });
  it('the dark turns are the gap you slip through', () => {
    expect(run(L, ['up']).caught?.by).toBe('farmer'); // lantern on: spotted
    expect(replay(L, ['wait', 'wait', 'up', 'up'])).toMatchObject({ won: true, moves: 4 });
    expect(solve(L)!.moves.length).toBe(4);
  });
});

describe('sneezy friend', () => {
  // Friend in pen at [3,1]; a dog stands still at [3,4].
  const base = {
    map: ['E....', '.....', '.....', '.P...', '.S...'],
    friends: ['Clover'],
    guards: [{ kind: 'dog', range: 1, path: [[3, 4]], face: 'right' }],
    sneezer: 0,
    sneezeEvery: 2,
  };
  const L = lvl(base);
  it('sneezes on turn numbers divisible by sneezeEvery', () => {
    expect([1, 2, 3, 4].map((T) => isSneezeTurn(L, T))).toEqual([false, true, false, true]);
  });
  it('a sneeze within 2 tiles of a guard gets you caught', () => {
    // up: free Clover (T=1). right: Clover follows to [3,1]... she is at distance 3 from the dog.
    // right again (T=3) then wait (T=4, sneeze): Clover at [3,2]? distance 2 -> caught.
    const r = run(L, ['up', 'right', 'right', 'wait']);
    expect(r.caught?.by).toBe('sneeze');
  });
  it('no sneezes while she is still in her pen', () => {
    expect(run(L, ['wait', 'wait']).caught).toBeUndefined();
  });
});

describe('scarecrow', () => {
  const g = { kind: 'farmer', range: 4, path: [[1, 4]], face: 'left' };
  const L = lvl({ map: ['E....', '.....', '.C...', '.S...'], guards: [g] });
  it('Bessie pushes it one tile', () => {
    const r = step(L, initState(L), 'up');
    if (r.invalid) throw new Error('push should be valid');
    expect(r.pushed).toBe(0);
    expect(r.state.crows).toEqual([[1, 1]]);
    expect(r.state.b).toEqual([2, 1]);
  });
  it('it blocks lantern light, so you can build your own shadow', () => {
    expect(litTiles(L, 0).has('1,1')).toBe(true);
    expect(litTiles(L, 0, [[1, 2]]).has('1,1')).toBe(false);
    expect(litTiles(L, 0, [[1, 2]]).has('1,3')).toBe(true);
  });
  it("can't be pushed into hay, fences or off the board", () => {
    const L2 = lvl({ map: ['E..', '.H.', '.C.', '.S.'] });
    expect(step(L2, initState(L2), 'up').invalid).toBe(true);
  });
  it('solver handles pushing (state includes scarecrow positions)', () => {
    const res = solve(L);
    expect(res).not.toBeNull();
    expect(replay(L, res!.moves).won).toBe(true);
  });
});
