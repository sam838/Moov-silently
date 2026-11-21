import { describe, expect, it } from 'vitest';
import { GOAT_BITES, initState, litTiles, lightBlockers, makeLevel, replay, step } from '../src/shared/logic';
import { levelById, parseLevelDef } from '../src/shared/levels/index';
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
// A farmer at [1,4] looking left lights the whole middle row: the only way to the gate.
const farmer = { kind: 'farmer', range: 4, path: [[1, 4]], face: 'left' };

describe('dropping hay', () => {
  const L = lvl({ map: ['#E###', '.....', '..S..'], guards: [farmer], bales: 1 });
  it('is the only way through a fully lit row', () => {
    expect(run(L, ['left', 'up']).caught?.by).toBe('farmer');
    expect(replay(L, ['hay-up', 'left', 'up', 'up']).won).toBe(true);
  });
  it('uses the turn: Bessie stays, the clock ticks, one bale fewer', () => {
    const r = step(L, initState(L), 'hay-up');
    if (r.invalid) throw new Error('drop should be valid');
    expect(r.state.b).toEqual([2, 2]);
    expect(r.state.t).toBe(1);
    expect(r.state.stock).toBe(0);
    expect(r.dropped).toEqual([1, 2]);
  });
  it('blocks light and walking', () => {
    const r = step(L, initState(L), 'hay-up');
    if (r.invalid) throw new Error('drop should be valid');
    const lit = litTiles(L, 1, lightBlockers(L, r.state));
    expect(lit.has('1,3')).toBe(true);
    expect(lit.has('1,1')).toBe(false);
    expect(step(L, r.state, 'up').invalid).toBe(true);
  });
  it('needs a bale in stock', () => {
    const none = lvl({ map: ['#E###', '.....', '..S..'], guards: [farmer] });
    expect(step(none, initState(none), 'hay-up').invalid).toBe(true);
    const r = step(L, initState(L), 'hay-left');
    if (r.invalid) throw new Error('first drop should be valid');
    expect(step(L, r.state, 'hay-right').invalid).toBe(true);
  });
  it("can't go on a guard's patrol path (he'd walk into it)", () => {
    const patrol = { kind: 'farmer', range: 2, path: [[1, 3], [1, 4]] };
    const P = lvl({ map: ['#E###', '.....', '...S.'], guards: [patrol], bales: 1 });
    expect(step(P, initState(P), 'hay-up').invalid).toBe(true);
  });
});

describe('the Goat hiding in the hay', () => {
  // The "bale" at [1,2] shades [1,0] and [1,1].
  const L = lvl({ map: ['E####', '..G..', '.S...'], guards: [farmer] });
  it('pops out when a cow stops next to him, and his shade goes with him (caught, his fault)', () => {
    const r = run(L, ['up']);
    expect(r.caught?.by).toBe('farmer');
    expect(r.caught?.goat).toBe(true);
  });
  it('can be walked around at a distance', () => {
    expect(replay(L, ['left', 'up', 'up']).won).toBe(true);
  });
  it('blocks walking while hiding, and is gone once he has popped', () => {
    const at = lvl({ map: ['E####', '..G..', '..S..'], guards: [] });
    const s = initState(at);
    expect(step(at, s, 'up').invalid).toBe(true);
    const side = lvl({ map: ['E####', '..G..', '.S...'], guards: [] });
    const r = step(side, initState(side), 'right');
    if (r.invalid) throw new Error('step should be valid');
    expect(r.popped).toBe(0);
    expect(r.state.hidden).toEqual([false]);
    expect(step(side, r.state, 'up').invalid).toBe(false);
  });
});

describe('the hungry Goat', () => {
  const L = lvl({ map: ['E....', '..M..', '.S...'], bales: 2 });
  it(`eats a bale next to him in ${GOAT_BITES} bites`, () => {
    let r = step(L, initState(L), 'hay-right'); // bale at [2,2], next to the goat at [1,2]
    if (r.invalid) throw new Error('drop should be valid');
    expect(r.state.bites).toEqual([0]);
    r = step(L, r.state, 'wait');
    if (r.invalid) throw new Error('wait is always valid');
    expect(r.state.bites).toEqual([1]);
    r = step(L, r.state, 'wait');
    if (r.invalid) throw new Error('wait is always valid');
    expect(r.state.bales).toEqual([]);
    expect(r.eaten).toEqual([[2, 2]]);
  });
  it('leaves bales out of reach alone', () => {
    let r = step(L, initState(L), 'hay-left'); // [2,0] is 2 tiles from him
    for (let i = 0; i < 5 && !r.invalid; i++) r = step(L, r.state, 'wait');
    if (r.invalid) throw new Error('should stay valid');
    expect(r.state.bales).toEqual([[2, 0]]);
  });
  it('blocks walking', () => {
    const at = lvl({ map: ['E....', '..M..', '..S..'] });
    expect(step(at, initState(at), 'up').invalid).toBe(true);
  });
});

describe('Goat night levels', () => {
  for (const id of ['goat-1', 'goat-2', 'goat-3']) {
    it(`${id} is solvable and its par replays`, () => {
      const def = levelById(id);
      if (!def) throw new Error(`missing ${id}`);
      const L = makeLevel(def);
      const res = solve(L);
      expect(res).not.toBeNull();
      expect(replay(L, res?.moves ?? []).won).toBe(true);
      if (def.par !== undefined) expect(res?.moves.length).toBe(def.par);
    }, 60_000);
  }
  it('goat-3: the obvious bale in front of the farmer gets eaten, and the catch is blamed on the Goat', () => {
    const def = levelById('goat-3');
    if (!def) throw new Error('missing goat-3');
    const L = makeLevel(def);
    const rescue: Dir[] = ['up', 'left', 'left', 'up', 'left', 'down', 'right', 'right', 'right', 'right', 'right'];
    const r = run(L, [...rescue, 'up', 'right', 'up', 'up', 'left', 'hay-up', 'left', 'left', 'up']);
    expect(r.caught?.by).toBe('farmer');
    expect(r.caught?.goat).toBe(true);
  });
  it('goat-1 needs the hay', () => {
    const def = levelById('goat-1');
    if (!def) throw new Error('missing goat-1');
    expect(solve(makeLevel({ ...def, bales: 0 }))).toBeNull();
  });
});
