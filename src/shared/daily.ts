// Daily content: day number from the UTC date, which 3 farms are played on which day, flavor text.
import { POOL, SCHEDULE } from './levels/index';
import type { LevelDef, Place } from './types';

/** Day 1 = this UTC date. Everyone worldwide gets the same farm on the same UTC day. */
export const LAUNCH_DATE_UTC = Date.UTC(2026, 10, 30); // Mon Nov 30 2026 (months are 0-based)
/**
 * The date the level schedule's night 1 stands for. Twists are tied to weekdays (Monday sleeping dog,
 * Friday cardboard, Sunday Big Farm...), so the tools build schedule.json against this date, and
 * scheduleNight() picks the schedule night that falls on the same weekday as the live night.
 */
export const SCHEDULE_EPOCH_UTC = Date.UTC(2026, 10, 12); // Thu Nov 12 2026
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
  'a big BBQ',
  'a cheese festival',
  'selling cows on the internet',
  'a milkshake contest',
  'a county fair photo shoot',
  'burger tasting',
  'a leather jacket sale',
];

const mod = (a: number, n: number) => ((a % n) + n) % n;

/** The UTC weekday (0 Sun .. 6 Sat) of a live night. */
export const weekdayOf = (day: number): number => new Date(LAUNCH_DATE_UTC + (day - 1) * DAY_MS).getUTCDay();

// Where each night happens, by weekday: mostly the farm (Sunday's Big Farm too), Monday the desert
// ranch, Wednesday the sea, Friday the Moon. Looks only: the rules are the same everywhere.
const PLACE_BY_WEEKDAY: readonly Place[] = ['farm', 'desert', 'farm', 'sea', 'farm', 'moon', 'farm'];

export function placeForDay(day: number): Place {
  return PLACE_BY_WEEKDAY[weekdayOf(day)] ?? 'farm';
}

/**
 * Which schedule night (1-based) a live night plays. Night 1 is always the hand-made first night;
 * after that, the schedule night on the same weekday, so each twist still lands on its own day. When
 * the schedule runs out it loops back by whole weeks.
 */
export function scheduleNight(day: number, length: number): number {
  if (day <= 1 || length <= 1) return 1;
  const shift = mod(Math.round((LAUNCH_DATE_UTC - SCHEDULE_EPOCH_UTC) / DAY_MS), 7);
  const s = day + shift;
  const span = Math.floor((length - 1) / 7) * 7; // nights 2.. that make whole weeks
  if (span === 0 || s <= length) return Math.min(s, length);
  return 2 + mod(s - 2, span);
}

export type DayPlan = { day: number; levels: LevelDef[]; excuse: string; place: Place };

export function planForDay(day: number): DayPlan {
  const ids = SCHEDULE[scheduleNight(day, SCHEDULE.length) - 1] ?? SCHEDULE[0];
  const levels = (ids ?? []).map((id) => {
    const l = POOL.find((p) => p.id === id);
    if (!l) throw new Error(`schedule references unknown level ${id}`);
    return l;
  });
  const excuse = EXCUSES[mod(day - 1, EXCUSES.length)] ?? EXCUSES[0]!;
  return { day, levels, excuse, place: placeForDay(day) };
}

/**
 * The plan a night's own post plays. A night that is over keeps its farms and its leaderboard, but its
 * golden bell is gone: bells, clover and streaks are only earned on tonight's night.
 */
export function planForNight(day: number, today: number): DayPlan {
  const plan = planForDay(day);
  if (day >= today) return plan;
  return { ...plan, levels: plan.levels.map(({ bell: _gone, ...rest }) => rest) };
}

/** The UTC date a night was played on (night 1 = launch day). */
export const nightDateMs = (day: number): number => LAUNCH_DATE_UTC + (day - 1) * DAY_MS;
