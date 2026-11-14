// Progress, streaks, leaderboard and herd counter, all backed by Devvit Redis.
import { redis } from '@devvit/web/server';
import type { Herd, LeaderboardEntry, LeaderboardResponse, StageProgress, Streak } from '../shared/api';
import { K } from './redisKeys';

export const STAGES = 3;
const SCORE_SCALE = 1_000_000; // score = totalMoves * 1e6 + secondsSinceDayStart

const toInt = (v: string | undefined, d = 0): number => {
  const n = v === undefined ? NaN : parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

export async function getProgress(userId: string, day: number): Promise<(StageProgress | null)[]> {
  const h = await redis.hGetAll(K.progress(userId, day));
  return Array.from({ length: STAGES }, (_, i) => {
    const moves = toInt(h[`s${i}:moves`], -1);
    if (moves < 0) return null;
    return { moves, stars: toInt(h[`s${i}:stars`], 1) };
  });
}

/** Saves the result if it beats the stored one. Returns the best result and whether this was a first clear. */
export async function saveStage(
  userId: string,
  day: number,
  stage: number,
  result: StageProgress
): Promise<{ best: StageProgress; firstClear: boolean }> {
  const key = K.progress(userId, day);
  const prev = toInt(await redis.hGet(key, `s${stage}:moves`), -1);
  if (prev >= 0 && prev <= result.moves) {
    const stars = toInt(await redis.hGet(key, `s${stage}:stars`), 1);
    return { best: { moves: prev, stars }, firstClear: false };
  }
  await redis.hSet(key, { [`s${stage}:moves`]: String(result.moves), [`s${stage}:stars`]: String(result.stars) });
  await redis.expire(key, 60 * 86_400);
  return { best: result, firstClear: prev < 0 };
}

export async function getStreak(userId: string, today: number): Promise<Streak> {
  const h = await redis.hGetAll(K.streak(userId));
  const s: Streak = { current: toInt(h.current), best: toInt(h.best), lastDay: toInt(h.lastDay) };
  // A streak that missed yesterday is broken (shown as 0 until the next clear).
  if (s.lastDay < today - 1) s.current = 0;
  return s;
}

/** Called when the player finishes all 3 stages of `day` for the first time. */
export async function bumpStreak(userId: string, day: number): Promise<Streak> {
  const h = await redis.hGetAll(K.streak(userId));
  const lastDay = toInt(h.lastDay);
  let current = toInt(h.current);
  if (lastDay === day) return { current, best: toInt(h.best), lastDay };
  current = lastDay === day - 1 ? current + 1 : 1;
  const best = Math.max(current, toInt(h.best));
  await redis.hSet(K.streak(userId), { current: String(current), best: String(best), lastDay: String(day) });
  return { current, best, lastDay: day };
}

export async function submitDayTotal(
  userId: string,
  username: string,
  day: number,
  totalMoves: number,
  secondsIntoDay: number
): Promise<number | null> {
  const key = K.leaderboard(day);
  const score = totalMoves * SCORE_SCALE + Math.max(0, Math.min(SCORE_SCALE - 1, Math.floor(secondsIntoDay)));
  const prev = await redis.zScore(key, userId);
  if (prev === undefined || score < prev) {
    await redis.zAdd(key, { member: userId, score });
  }
  await redis.hSet(K.usernames(), { [userId]: username });
  const rank = await redis.zRank(key, userId);
  return rank === undefined ? null : rank + 1;
}

export async function leaderboard(day: number, userId: string | undefined, limit = 10): Promise<LeaderboardResponse> {
  const key = K.leaderboard(day);
  const [rows, players] = await Promise.all([redis.zRange(key, 0, limit - 1, { by: 'rank' }), redis.zCard(key)]);
  const names = await Promise.all(rows.map((r) => redis.hGet(K.usernames(), r.member)));
  const top: LeaderboardEntry[] = rows.map((r, i) => ({
    rank: i + 1,
    username: names[i] ?? 'a cow',
    moves: Math.floor(r.score / SCORE_SCALE),
  }));
  let me: LeaderboardEntry | null = null;
  if (userId) {
    const [rank, score, name] = await Promise.all([
      redis.zRank(key, userId),
      redis.zScore(key, userId),
      redis.hGet(K.usernames(), userId),
    ]);
    if (rank !== undefined && score !== undefined) {
      me = { rank: rank + 1, username: name ?? 'you', moves: Math.floor(score / SCORE_SCALE) };
    }
  }
  return { type: 'leaderboard', day, top, me, players };
}

export async function getHerd(day: number): Promise<Herd> {
  const [today, total] = await Promise.all([redis.get(K.herdDay(day)), redis.get(K.herdTotal())]);
  return { today: toInt(today), total: toInt(total) };
}

export async function addToHerd(day: number, cows: number): Promise<Herd> {
  if (cows <= 0) return getHerd(day);
  const [today, total] = await Promise.all([redis.incrBy(K.herdDay(day), cows), redis.incrBy(K.herdTotal(), cows)]);
  return { today, total };
}
