import { describe, expect, it } from 'vitest';
import { LAUNCH_DATE_UTC, SCHEDULE_EPOCH_UTC, dayNumber, placeForDay, planForDay, scheduleNight, weekdayOf } from '../src/shared/daily';
import { SCHEDULE } from '../src/shared/levels/index';

const DAY_MS = 86_400_000;
const scheduleWeekday = (night: number) => new Date(SCHEDULE_EPOCH_UTC + (night - 1) * DAY_MS).getUTCDay();

describe('daily schedule', () => {
  it('night 1 starts at 00:00 UTC on the launch date', () => {
    expect(dayNumber(LAUNCH_DATE_UTC)).toBe(1);
    expect(dayNumber(LAUNCH_DATE_UTC - 1)).toBe(0);
    expect(dayNumber(LAUNCH_DATE_UTC + DAY_MS)).toBe(2);
  });

  it('night 1 is the hand-made first night', () => {
    expect(scheduleNight(1, SCHEDULE.length)).toBe(1);
    expect(planForDay(1).levels.map((l) => l.id)).toEqual(SCHEDULE[0]);
  });

  it('every later night plays a schedule night on the same weekday, for a whole year', () => {
    for (let day = 2; day <= 366; day++) {
      const s = scheduleNight(day, SCHEDULE.length);
      expect(s).toBeGreaterThanOrEqual(2);
      expect(s).toBeLessThanOrEqual(SCHEDULE.length);
      expect(scheduleWeekday(s)).toBe(weekdayOf(day));
    }
  });

  it('places follow the weekday', () => {
    for (let day = 1; day <= 14; day++) {
      const want = ({ 1: 'desert', 3: 'sea', 5: 'moon' } as Record<number, string>)[weekdayOf(day)] ?? 'farm';
      expect(placeForDay(day)).toBe(want);
    }
  });
});
