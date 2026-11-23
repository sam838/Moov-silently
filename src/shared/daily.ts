// Daily content: day number from the UTC date, which 3 farms are played on which day, flavor text.
import { POOL, SCHEDULE } from './levels/index';
import type { LevelDef, Place } from './types';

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

// The nightly schedule lives in levels/schedule.json (see levels/index.ts).
// When it runs out we cycle through it (later: top-voted player farms).

// Read as "The farmer has big plans for tomorrow: ___." and "Big day tomorrow: ___!"
const EXCUSES = [
  'BBQ Sunday',
  'a cheese festival',
  'selling cows on the internet',
  'a milkshake contest',
  'a county fair photo shoot',
  'burger tasting',
  'a leather jacket sale',
];

// Where each night happens, on a weekly loop (night 1 was a Thursday): mostly the farm (Sunday's
// Big Farm too), Monday the desert ranch, Wednesday the bottom of the sea, Friday the Moon.
// Looks only: the rules are the same everywhere.
const PLACES: readonly Place[] = ['farm', 'moon', 'farm', 'farm', 'desert', 'farm', 'sea'];

export function placeForDay(day: number): Place {
  return PLACES[(((day - 1) % PLACES.length) + PLACES.length) % PLACES.length] ?? 'farm';
}

export type DayPlan = { day: number; levels: LevelDef[]; excuse: string; place: Place };

export function planForDay(day: number): DayPlan {
  const n = SCHEDULE.length;
  const ids = SCHEDULE[(((day - 1) % n) + n) % n] ?? SCHEDULE[0];
  const levels = (ids ?? []).map((id) => {
    const l = POOL.find((p) => p.id === id);
    if (!l) throw new Error(`schedule references unknown level ${id}`);
    return l;
  });
  const excuse = EXCUSES[(((day - 1) % EXCUSES.length) + EXCUSES.length) % EXCUSES.length] ?? EXCUSES[0]!;
  return { day, levels, excuse, place: placeForDay(day) };
}
