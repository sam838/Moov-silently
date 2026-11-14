// Daily content: day number from the UTC date, which 3 farms are played on which day, flavor text.
import { POOL } from './levels/index';
import type { LevelDef } from './types';

/** Day 1 = this UTC date. Everyone worldwide gets the same farm on the same UTC day. */
export const LAUNCH_DATE_UTC = Date.UTC(2026, 10, 12); // Nov 12 2026 (months are 0-based)
const DAY_MS = 86_400_000;

export function dayNumber(nowMs: number): number {
  return Math.floor((nowMs - LAUNCH_DATE_UTC) / DAY_MS) + 1;
}

/** Milliseconds until the next 00:00 UTC. */
export function msUntilNextDay(nowMs: number): number {
  return DAY_MS - ((((nowMs - LAUNCH_DATE_UTC) % DAY_MS) + DAY_MS) % DAY_MS);
}

/**
 * Explicit schedule: day → [easy, medium, hard] level ids.
 * When the hand-made schedule runs out we cycle through it (later: top-voted player farms).
 */
export const SCHEDULE: readonly (readonly [string, string, string])[] = [['proto-1', 'proto-2', 'proto-3']];

const EXCUSES = [
  'BBQ Sunday',
  'Cheese festival',
  'Selling cows on the internet',
  'Milkshake contest',
  'County fair photo shoot',
  'Burger tasting',
  'Leather jacket sale',
];

export type DayPlan = { day: number; levels: LevelDef[]; excuse: string };

export function planForDay(day: number): DayPlan {
  const n = SCHEDULE.length;
  const ids = SCHEDULE[(((day - 1) % n) + n) % n] ?? SCHEDULE[0];
  const levels = (ids ?? []).map((id) => {
    const l = POOL.find((p) => p.id === id);
    if (!l) throw new Error(`schedule references unknown level ${id}`);
    return l;
  });
  const excuse = EXCUSES[(((day - 1) % EXCUSES.length) + EXCUSES.length) % EXCUSES.length] ?? EXCUSES[0]!;
  return { day, levels, excuse };
}
