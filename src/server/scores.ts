// Progress, streaks, leaderboard and herd counter, all backed by Devvit Redis.
import { redis } from '@devvit/web/server';
import type { Herd, LeaderboardEntry, LeaderboardResponse, StageProgress, Streak } from '../shared/api';
import { K } from './redisKeys';

export const STAGES = 3;

const toInt = (v: string | undefined, d = 0): number => {
  const n = v === undefined ? NaN : parseInt(v, 10);
  return Number.isFinite(n) ? n : d;
};

export async function getProgress(userId: string, day: number): Promise<(StageProgress | null)[]> {
  const h = await redis.hGetAll(K.progress(userId, day));
  return Array.from({ length: STAGES }, (_, i) => {
    const moves = toInt(h[`s${i}:moves`], -1);
    if (moves < 0) return null;
    const timeMs = toInt(h[`s${i}:time`], -1);
    return { moves, stars: toInt(h[`s${i}:stars`], 1), timeMs: timeMs >= 0 ? timeMs : null };
  });
}

/**
 * Saves a cleared run. Fewest moves (ribbons) and fastest time (leaderboard) are kept separately,
 * so a speedy run with extra moves can still improve your time.
 */
export async function saveStage(
  userId: string,
  day: number,
  stage: number,
  result: StageProgress
): Promise<{ best: StageProgress; firstClear: boolean }> {
  const key = K.progress(userId, day);
  const h = await redis.hGetAll(key);
  const prevMoves = toInt(h[`s${stage}:moves`], -1);
  const prevTime = toInt(h[`s${stage}:time`], -1);
  const update: Record<string, string> = {};
  let moves = prevMoves;
  let stars = toInt(h[`s${stage}:stars`], 1);
  if (prevMoves < 0 || result.moves < prevMoves) {
    moves = result.moves;
    stars = result.stars;
    update[`s${stage}:moves`] = String(moves);
    update[`s${stage}:stars`] = String(stars);
  }
  let timeMs: number | null = prevTime >= 0 ? prevTime : null;
  if (result.timeMs !== null && (timeMs === null || result.timeMs < timeMs)) {
    timeMs = result.timeMs;
    update[`s${stage}:time`] = String(timeMs);
  }
  if (Object.keys(update).length) {
    await redis.hSet(key, update);
    await redis.expire(key, 60 * 86_400);
  }
  return { best: { moves, stars, timeMs }, firstClear: prevMoves < 0 };
}

/** Start the server's stopwatch for a run of one stage. */
export async function startRun(userId: string, day: number, stage: number): Promise<void> {
  await redis.set(K.run(userId, day, stage), String(Date.now()), { expiration: new Date(Date.now() + 86_400_000) });
}

/** Read and clear the stopwatch start (one finish per start). */
export async function takeRun(userId: string, day: number, stage: number): Promise<number | null> {
  const key = K.run(userId, day, stage);
  const v = await redis.get(key);
  if (v === undefined) return null;
  await redis.del(key);
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : null;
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

/** Leaderboard score = total of the best times on tonight's 3 stages (ms, lower is better). */
export async function submitDayTime(userId: string, username: string, day: number, totalTimeMs: number): Promise<number | null> {
  const key = K.leaderboard(day);
  const prev = await redis.zScore(key, userId);
  if (prev === undefined || totalTimeMs < prev) {
    await redis.zAdd(key, { member: userId, score: totalTimeMs });
  }
  await redis.hSet(K.usernames(), { [userId]: username });
  const rank = await redis.zRank(key, userId);
  return rank === undefined ? null : rank + 1;
}

export async function leaderboard(day: number, userId: string | undefined, limit = 10): Promise<LeaderboardResponse> {
  const key = K.leaderboard(day);
  const [rows, players] = await Promise.all([redis.zRange(key, 0, limit - 1, { by: 'rank' }), redis.zCard(key)]);
  const names = await Promise.all(rows.map((r) => redis.hGet(K.usernames(), r.member)));
  const top: LeaderboardEntry[] = rows.map((r, i) => ({ rank: i + 1, username: names[i] ?? 'a cow', timeMs: r.score }));
  let me: LeaderboardEntry | null = null;
  if (userId) {
    const [rank, score, name] = await Promise.all([
      redis.zRank(key, userId),
      redis.zScore(key, userId),
      redis.hGet(K.usernames(), userId),
    ]);
    if (rank !== undefined && score !== undefined) me = { rank: rank + 1, username: name ?? 'you', timeMs: score };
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
