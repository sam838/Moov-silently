import { describe, expect, it } from 'vitest';
import { formatTime, LAG_GRACE_MS, officialTime } from '../src/shared/time';

describe('stopwatch', () => {
  it('formats minutes, seconds and tenths', () => {
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(42_349)).toBe('0:42.3');
    expect(formatTime(151_900)).toBe('2:31.9');
  });
});

describe('official time (anti-cheat)', () => {
  it('trusts an honest client that is a little faster than the server (network lag)', () => {
    expect(officialTime(30_400, 30_000, 12)).toBe(30_000);
  });
  it('never accepts a time much faster than the server measured', () => {
    expect(officialTime(30_000, 1_000, 12)).toBe(30_000 - LAG_GRACE_MS);
  });
  it('never accepts an impossible pace for the number of moves', () => {
    expect(officialTime(1_000, 900, 20)).toBe(1_000); // 20 moves can't take < 3s, capped by server
    expect(officialTime(5_000, 2_000, 20)).toBe(3_500); // floor = max(5000-1500, 20*150)
  });
  it('never makes you slower than the server measured', () => {
    expect(officialTime(30_000, 45_000, 12)).toBe(30_000);
  });
  it('falls back to the server time when the client sends none', () => {
    expect(officialTime(30_000, null, 12)).toBe(30_000);
  });
});
