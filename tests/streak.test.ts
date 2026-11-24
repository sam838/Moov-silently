import { beforeEach, describe, expect, it, vi } from 'vitest';

// A tiny in-memory stand-in for Devvit Redis hashes (all the streak code uses).
const store = new Map<string, Map<string, string>>();
const hash = (k: string) => {
  let h = store.get(k);
  if (!h) {
    h = new Map();
    store.set(k, h);
  }
  return h;
};
vi.mock('@devvit/web/server', () => ({
  redis: {
    hGetAll: async (k: string) => Object.fromEntries(hash(k)),
    hGet: async (k: string, f: string) => hash(k).get(f),
    hSet: async (k: string, v: Record<string, string>) => {
      for (const [f, x] of Object.entries(v)) hash(k).set(f, x);
      return Object.keys(v).length;
    },
    hLen: async (k: string) => hash(k).size,
  },
}));

const { bellCount, bumpStreak, getStreak } = await import('../src/server/scores');
const U = 'u1';
const takeBell = (day: number) => hash(`bells:${U}`).set(String(day), '1');

describe('golden bells save the streak', () => {
  beforeEach(() => store.clear());

  it('grows night after night, no bells needed', async () => {
    await bumpStreak(U, 1);
    await bumpStreak(U, 2);
    const s = await bumpStreak(U, 3);
    expect(s).toMatchObject({ current: 3, saved: 0 });
  });

  it('a missed night costs one bell and the streak goes on', async () => {
    takeBell(1);
    await bumpStreak(U, 1);
    await bumpStreak(U, 2);
    // night 3 missed; the menu on night 4 still shows the streak as safe
    expect(await getStreak(U, 4)).toMatchObject({ current: 2, missed: 1 });
    const s = await bumpStreak(U, 4);
    expect(s).toMatchObject({ current: 3, saved: 1 });
    expect(await bellCount(U)).toBe(0);
  });

  it("tonight's bell can save it: take it, then clear the night", async () => {
    await bumpStreak(U, 1);
    await bumpStreak(U, 2);
    expect((await getStreak(U, 4)).current).toBe(2); // at risk, but savable tonight
    takeBell(4);
    expect(await bumpStreak(U, 4)).toMatchObject({ current: 3, saved: 1 });
  });

  it('not enough bells: starts over at 1 and keeps the bells', async () => {
    takeBell(1);
    await bumpStreak(U, 1);
    await bumpStreak(U, 2);
    // nights 3, 4, 5 missed: needs 3 bells, has 1 (+ tonight's would be 2)
    expect((await getStreak(U, 6)).current).toBe(0);
    expect(await bumpStreak(U, 6)).toMatchObject({ current: 1, saved: 0 });
    expect(await bellCount(U)).toBe(1);
  });

  it('two missed nights, two bells', async () => {
    takeBell(1);
    takeBell(2);
    await bumpStreak(U, 1);
    await bumpStreak(U, 2);
    expect(await bumpStreak(U, 5)).toMatchObject({ current: 3, saved: 2 });
    expect(await bellCount(U)).toBe(0);
    expect((await getStreak(U, 5)).best).toBe(3);
  });

  it('clearing the same night twice changes nothing', async () => {
    await bumpStreak(U, 1);
    expect(await bumpStreak(U, 1)).toMatchObject({ current: 1, saved: 0 });
  });
});
