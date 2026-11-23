import { describe, expect, it } from 'vitest';
import { blankFarm, FARM_SOLVE_LIMIT, farmLevel, MAX_GUARDS, MAX_PATH, parseFarm, type FarmDraft } from '../src/shared/farms';
import { makeLevel, replay } from '../src/shared/logic';
import { search } from '../src/shared/solver';

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const fresh = (): FarmDraft => blankFarm(seeded(3));
const problem = (input: unknown) => {
  const r = parseFarm(input);
  return r.ok ? null : r.problem;
};

describe('player farms: parseFarm', () => {
  it('accepts the starting farm', () => {
    expect(problem(fresh())).toBeNull();
  });

  it('the starting farm can be beaten, and the server would accept the route', () => {
    const L = makeLevel(farmLevel(fresh(), 't'));
    const found = search(L, FARM_SOLVE_LIMIT);
    expect(found).not.toBeNull();
    expect(found).not.toBe('too-big');
    if (found && found !== 'too-big') expect(replay(L, found.moves).won).toBe(true);
  });

  it('only takes names from the preset lists (no free text to moderate)', () => {
    expect(problem({ ...fresh(), name: 'Rude Words' })).toMatch(/name/);
    expect(problem({ ...fresh(), name: 'Sleepy Acres Extra' })).toMatch(/name/);
    expect(problem({ ...fresh(), friends: ['<script>'] })).toMatch(/friend/);
  });

  it('needs exactly one start and one gate, and 1 or 2 pens with a friend each', () => {
    const f = fresh();
    expect(problem({ ...f, map: f.map.map((r) => r.replace('S', '.')) })).toMatch(/Bessie/);
    expect(problem({ ...f, map: f.map.map((r, i) => (i === 1 ? 'E......' : r)) })).toMatch(/gate/);
    expect(problem({ ...f, map: f.map.map((r) => r.replace('P', '.')), friends: [] })).toMatch(/pen/);
    const three = f.map.map((r, i) => (i === 2 ? 'P.P.P..' : r.replace('P', '.')));
    expect(problem({ ...f, map: three, friends: ['Daisy', 'Fern', 'Olive'] })).toMatch(/pens/);
    expect(problem({ ...f, friends: ['Daisy', 'Fern'] })).toMatch(/friend/);
  });

  it('rejects wrong sizes and unknown tiles (twists stay hand-made)', () => {
    const f = fresh();
    expect(problem({ ...f, map: f.map.slice(1) })).toMatch(/size/);
    expect(problem({ ...f, map: f.map.map((r, i) => (i === 2 ? 'Z......' : r)) })).toMatch(/unknown/);
  });

  it('guards walk connected open grass, never through hay, twice over a tile, or too far', () => {
    const f = fresh();
    const g = (path: number[][]) => ({ ...f, guards: [{ kind: 'farmer', range: 3, path }] });
    expect(problem(g([[5, 0], [5, 2]]))).toMatch(/gap/);
    expect(problem(g([[5, 0], [5, 1], [5, 0]]))).toMatch(/crosses/);
    expect(problem(g([[0, 0]]))).toMatch(/open grass/); // fence row
    expect(problem(g(Array.from({ length: MAX_PATH + 1 }, (_, c) => [c < 7 ? 5 : 6, c < 7 ? c : 6])))).toMatch(/walk/);
    expect(problem({ ...f, guards: [] })).toMatch(/farmer or a dog/);
    const many = Array.from({ length: MAX_GUARDS + 1 }, (_, i) => ({ kind: 'dog', range: 2, path: [[6, i]] }));
    expect(problem({ ...f, guards: many })).toMatch(/guards/);
  });

  it('sets lantern reach by kind, whatever the client sent', () => {
    const r = parseFarm({ ...fresh(), guards: [{ kind: 'dog', range: 9, path: [[6, 1]] }] });
    expect(r.ok && r.farm.guards[0]?.range).toBe(2);
    expect(r.ok && r.farm.guards[0]?.face).toBe('down');
  });
});
