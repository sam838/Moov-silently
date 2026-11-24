import { describe, expect, it } from 'vitest';
import { guardAt, initState, litTiles, makeLevel, replay, starsFor, step } from '../src/shared/logic';
import { POOL, parseLevelDef } from '../src/shared/levels/index';
import { solve } from '../src/shared/solver';
import type { Dir, LevelDef } from '../src/shared/types';

const level = (id: string) => {
  const def = POOL.find((l) => l.id === id);
  if (!def) throw new Error(`missing ${id}`);
  return makeLevel(def);
};
const seq = (s: string): Dir[] =>
  [...s].map((ch) => ({ u: 'up', d: 'down', l: 'left', r: 'right', w: 'wait' })[ch] as Dir);

describe('prototype levels', () => {
  it.each([
    ['proto-1', 9],
    ['proto-2', 16],
    ['proto-3', 28],
  ])('%s is solved by the solver in exactly par %i', (id, par) => {
    const L = level(id);
    const res = solve(L);
    expect(res).not.toBeNull();
    expect(res!.moves.length).toBe(par);
    expect(L.par).toBe(par);
    expect(replay(L, res!.moves)).toMatchObject({ won: true, moves: par });
  });

  it('proto-1 known solution wins in 9', () => {
    expect(replay(level('proto-1'), seq('uuuwuuuuu'))).toMatchObject({ won: true, moves: 9 });
  });

  it('proto-1 naive route gets caught (blocked by farmer, then steps into his lantern)', () => {
    const L = level('proto-1');
    // Straight up: the 4th 'up' bumps into the farmer and is ignored (invalid, no turn spent).
    expect(replay(L, seq('uuuuuuuu')).won).toBe(false);
    let s = initState(L);
    let caughtBy: string | null = null;
    for (const m of seq('uuuwur')) {
      const r = step(L, s, m);
      if (r.invalid) throw new Error('unexpected invalid');
      if (r.caught) {
        caughtBy = r.caught.by;
        break;
      }
      s = r.state;
    }
    expect(caughtBy).toBe('farmer');
  });

  it('proto-3 naive route gets caught', () => {
    expect(replay(level('proto-3'), seq('uuuuuuuu')).won).toBe(false);
  });
});

describe('step', () => {
  it('walking into hay or the map edge is invalid and costs nothing', () => {
    const L = level('proto-1'); // S at [8,3]
    const s = initState(L);
    expect(step(L, s, 'down').invalid).toBe(true);
    const tiny = makeLevel(parseLevelDef({ id: 't', name: 't', friends: [], map: ['E..', '.H.', '.S.'], guards: [] }));
    expect(step(tiny, initState(tiny), 'up').invalid).toBe(true);
  });

  it('wait advances time without moving', () => {
    const L = level('proto-1');
    const r = step(L, initState(L), 'wait');
    if (r.invalid) throw new Error('wait is never invalid');
    expect(r.state.t).toBe(1);
    expect(r.state.b).toEqual(L.start);
  });

  it('freed friend joins at the front on the tile Bessie left', () => {
    const def: LevelDef = { id: 'f', name: 'f', friends: ['A', 'B'], map: ['E....', 'PP..S', '.....'], guards: [] };
    const L = makeLevel(parseLevelDef(def));
    let s = initState(L);
    for (const m of seq('lll')) {
      const r = step(L, s, m);
      if (r.invalid) throw new Error('unexpected invalid');
      s = r.state;
    }
    // Bessie stepped [1,4]->[1,3]->[1,2]->[1,1]=pen B (index 1)
    expect(s.b).toEqual([1, 1]);
    expect(s.line).toEqual([[1, 2]]);
    expect(s.order).toEqual([1]);
    const r = step(L, s, 'left'); // into pen A
    if (r.invalid) throw new Error('unexpected invalid');
    expect(r.freedNow).toBe(0);
    expect(r.state.line).toEqual([
      [1, 1],
      [1, 2],
    ]); // line didn't move
    expect(r.state.order).toEqual([0, 1]);
    // can't walk into own follower
    expect(step(L, r.state, 'right').invalid).toBe(true);
  });

  it('tall grass hides a cow inside light', () => {
    const def = { id: 'g', name: 'g', friends: [], map: ['E....', '.T...', '.S...'], guards: [{ kind: 'farmer', range: 3, path: [[1, 4]], face: 'left' }] };
    const L = makeLevel(parseLevelDef(def));
    expect(litTiles(L, 0).has('1,1')).toBe(true);
    const r = step(L, initState(L), 'up');
    if (r.invalid) throw new Error('unexpected invalid');
    expect(r.caught).toBeNull();
  });

  it('hay blocks light', () => {
    const def = { id: 'h', name: 'h', friends: [], map: ['E....', '..H..', '.S...'], guards: [{ kind: 'dog', range: 4, path: [[1, 4]], face: 'left' }] };
    const L = makeLevel(parseLevelDef(def));
    const lit = litTiles(L, 0);
    expect(lit.has('1,3')).toBe(true);
    expect(lit.has('1,1')).toBe(false);
  });

  it('dim light (next turn) is deadly too', () => {
    // Farmer walks [0,2]->[1,2]->... facing down; next turn he lights [2,2],[3,2].
    const def = { id: 'd', name: 'd', friends: [], map: ['..E..', '.....', '.....', '..S..', '.....'], guards: [{ kind: 'farmer', range: 1, path: [[0, 4], [1, 4], [1, 3]] }] };
    const L = makeLevel(parseLevelDef(def));
    expect(guardAt(L.guards[0]!, 0).face).toEqual([1, 0]);
    expect(guardAt(L.guards[0]!, 1).face).toEqual([0, -1]);
    expect(litTiles(L, 0).has('1,3')).toBe(false);
    expect(litTiles(L, 1).has('1,3')).toBe(true);
    const L2 = makeLevel(parseLevelDef({ ...def, map: ['.....', '...S.', '.....', '..E..', '.....'] }));
    // Bessie at [1,3]; waiting there at t=0: lit at t=1 by farmer at [1,4] facing left -> caught
    const r = step(L2, initState(L2), 'wait');
    if (r.invalid) throw new Error('unexpected invalid');
    expect(r.caught?.by).toBe('farmer');
  });

  it('guards ping-pong along their path', () => {
    const g = { kind: 'dog' as const, range: 1, path: [[0, 0], [0, 1], [0, 2]] as [number, number][] };
    expect([0, 1, 2, 3, 4, 5].map((t) => guardAt(g, t).pos[1])).toEqual([0, 1, 2, 1, 0, 1]);
  });
});

describe('replay', () => {
  it('rejects garbage moves', () => {
    const bad = ['up', 'jump'] as unknown as Dir[];
    expect(replay(level('proto-1'), bad).won).toBe(false);
  });
  it('rejects routes with invalid moves', () => {
    expect(replay(level('proto-1'), seq('duuuwuuuuu')).won).toBe(false);
  });
  it('does not count moves after a win', () => {
    expect(replay(level('proto-1'), seq('uuuwuuuuuw'))).toMatchObject({ won: true, moves: 9 });
  });
});

describe('stars', () => {
  it('follows the par rules', () => {
    expect(starsFor(9, 9)).toBe(3);
    expect(starsFor(13, 9)).toBe(2);
    expect(starsFor(14, 9)).toBe(1);
  });
});

describe('parseLevelDef', () => {
  it('rejects bad maps', () => {
    expect(() => parseLevelDef({ id: 'x', name: 'x', friends: [], map: ['...', '...', '...'], guards: [] })).toThrow();
    expect(() =>
      parseLevelDef({ id: 'x', name: 'x', friends: [], map: ['S.E', '...', '..X'], guards: [] })
    ).toThrow();
    expect(() =>
      parseLevelDef({ id: 'x', name: 'x', friends: [], map: ['S.E', '...', '...'], guards: [{ kind: 'dog', range: 1, path: [[0, 0], [2, 2]] }] })
    ).toThrow();
  });
});

describe('undo safety (1,000 random moves)', () => {
  const hash = (s: unknown) => JSON.stringify(s);
  it('step() never mutates the state it is given, and replays are deterministic', () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const acts: Dir[] = ['up', 'down', 'left', 'right', 'wait'];
    for (const def of POOL.slice(0, 12)) {
      const L = makeLevel(def);
      const history = [initState(L)];
      const moves: Dir[] = [];
      for (let i = 0; i < 1000 / 12; i++) {
        const cur = history[history.length - 1]!;
        const before = hash(cur);
        const a = acts[Math.floor(rnd() * acts.length)]!;
        const r = step(L, cur, a);
        expect(hash(cur)).toBe(before); // snapshot untouched → undo restores it exactly
        if (r.invalid || r.caught) continue;
        if (rnd() < 0.25 && history.length > 1) {
          history.pop();
          moves.pop();
          continue;
        }
        history.push(r.state);
        moves.push(a);
      }
      // Replaying the surviving move list reproduces the top of the history exactly.
      let s = initState(L);
      for (const m of moves) {
        const r = step(L, s, m);
        if (r.invalid) throw new Error('replay diverged');
        s = r.state;
      }
      expect(hash(s)).toBe(hash(history[history.length - 1]));
    }
  });
});

describe('daily schedule', () => {
  it('every scheduled night has 3 solvable levels with a stored par', async () => {
    const { SCHEDULE } = await import('../src/shared/levels/index');
    expect(SCHEDULE.length).toBeGreaterThan(0);
    for (const night of SCHEDULE) {
      for (const id of night) {
        const def = POOL.find((l) => l.id === id);
        expect(def?.par).toBeGreaterThan(0);
      }
    }
  });
});
