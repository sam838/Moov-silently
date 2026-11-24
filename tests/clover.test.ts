import { beforeEach, describe, expect, it, vi } from 'vitest';

// In-memory stand-in for the few Devvit Redis hash calls the clover code uses.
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
    hIncrBy: async (k: string, f: string, n: number) => {
      const v = parseInt(hash(k).get(f) ?? '0', 10) + n;
      hash(k).set(f, String(v));
      return v;
    },
    expire: async () => undefined,
  },
}));

const { buyStyle, getClover, saveStage } = await import('../src/server/scores');
const U = 'u1';
const run = (moves: number, stars: number, bell = false) => ({ moves, stars, timeMs: 10_000, bell });

describe('clover: earned by playing, once per stage per night', () => {
  beforeEach(() => store.clear());

  it('clear +2, first 3 stars +1, golden bell +5', async () => {
    expect((await saveStage(U, 1, 0, run(12, 2))).clover).toBe(2); // first clear
    expect((await saveStage(U, 1, 0, run(10, 3))).clover).toBe(1); // now 3 stars
    expect((await saveStage(U, 1, 0, run(14, 2, true))).clover).toBe(5); // the bell
    expect((await getClover(U)).balance).toBe(8);
  });

  it('a perfect first run with the bell pays everything at once', async () => {
    expect((await saveStage(U, 1, 1, run(9, 3, true))).clover).toBe(8);
  });

  it('replaying the same stage the same night pays nothing more', async () => {
    await saveStage(U, 1, 0, run(9, 3, true));
    expect((await saveStage(U, 1, 0, run(9, 3, true))).clover).toBe(0);
    expect((await saveStage(U, 1, 0, run(20, 1))).clover).toBe(0);
    // the next night pays again
    expect((await saveStage(U, 2, 0, run(9, 3))).clover).toBe(3);
  });
});

describe('the clover shop', () => {
  beforeEach(() => store.clear());
  const give = (n: number) => hash(`clover:${U}`).set('balance', String(n));

  it('buys a style, takes the clover, and owns it', async () => {
    give(20);
    const r = await buyStyle(U, 'strawhat');
    expect(r.ok).toBe(true);
    expect(await getClover(U)).toEqual({ balance: 5, owned: ['strawhat'] });
  });

  it('refuses when there is not enough clover, and takes nothing', async () => {
    give(10);
    const r = await buyStyle(U, 'crown');
    expect(r.ok).toBe(false);
    expect(await getClover(U)).toEqual({ balance: 10, owned: [] });
  });

  it('buying something already owned costs nothing', async () => {
    give(40);
    await buyStyle(U, 'shades');
    await buyStyle(U, 'shades');
    expect((await getClover(U)).balance).toBe(15);
  });
});
