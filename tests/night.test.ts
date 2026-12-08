import { describe, expect, it } from 'vitest';
import { planForDay, planForNight } from '../src/shared/daily';

describe("an old night's post keeps its own night", () => {
  it('tonight plays the full plan, golden bell included', () => {
    expect(planForNight(9, 9)).toEqual(planForDay(9));
  });

  it('an over night keeps its farms but loses its golden bell', () => {
    for (const day of [1, 3, 8]) {
      const full = planForDay(day);
      const past = planForNight(day, 9);
      expect(past.place).toBe(full.place);
      expect(past.levels.map((l) => l.id)).toEqual(full.levels.map((l) => l.id));
      expect(past.levels.map((l) => l.map)).toEqual(full.levels.map((l) => l.map));
      expect(past.levels.some((l) => l.bell !== undefined)).toBe(false);
      expect(full.levels.some((l) => l.bell !== undefined)).toBe(true);
    }
  });
});
