// Progress, streaks, leaderboard and herd counter, all backed by Devvit Redis.
import { redis } from '@devvit/web/server';
import type { CloverState, Herd, LeaderboardEntry, LeaderboardResponse, StageProgress, Streak } from '../shared/api';
import { K } from './redisKeys';
import { cloverFor, isStyleId, styleById, type StyleId } from '../shared/shop';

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
    return { moves, stars: toInt(h[`s${i}:stars`], 1), timeMs: timeMs >= 0 ? timeMs : null, bell: h[`s${i}:bell`] === '1' };
  });
}

/** Golden cowbells ever taken home (never goes down). */
export async function bellsTaken(userId: string): Promise<number> {
  return redis.hLen(K.bells(userId));
}

/** Golden cowbells in the player's pocket: every bell taken home, minus those spent saving the streak. */
export async function bellCount(userId: string): Promise<number> {
  const [taken, spent] = await Promise.all([redis.hLen(K.bells(userId)), redis.hGet(K.streak(userId), 'spent')]);
  return Math.max(0, taken - toInt(spent));
}

/**
 * Saves a cleared run. Fewest moves (ribbons) and fastest time (leaderboard) are kept separately,
 * so a speedy run with extra moves can still improve your time. `rewards` is off on a night that is
 * over (played from its old post): the run still counts, but earns no golden bell or clover.
 */
export async function saveStage(
  userId: string,
  day: number,
  stage: number,
  result: StageProgress,
  rewards = true
): Promise<{ best: StageProgress; firstClear: boolean; newBell: boolean; clover: number }> {
  const key = K.progress(userId, day);
  const h = await redis.hGetAll(key);
  const hadBell = h[`s${stage}:bell`] === '1';
  const newBell = rewards && result.bell && !hadBell;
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
  if (newBell) {
    update[`s${stage}:bell`] = '1';
    await redis.hSet(K.bells(userId), { [String(day)]: String(stage) });
  }
  if (Object.keys(update).length) {
    await redis.hSet(key, update);
    await redis.expire(key, 60 * 86_400);
  }
  // Clover, once per stage per night for each of: clearing it, its first 3 stars, its golden bell.
  const prevStars = prevMoves < 0 ? 0 : toInt(h[`s${stage}:stars`], 1);
  const clover = !rewards
    ? 0
    : cloverFor(
        { cleared: prevMoves >= 0, threeStars: prevStars >= 3, bell: hadBell },
        { cleared: true, threeStars: stars >= 3, bell: hadBell || result.bell }
      );
  if (clover > 0) await addClover(userId, clover);
  return { best: { moves, stars, timeMs, bell: hadBell || newBell }, firstClear: prevMoves < 0, newBell, clover };
}

// ---------- clover and the shop ----------

export async function getClover(userId: string): Promise<CloverState> {
  const h = await redis.hGetAll(K.clover(userId));
  const owned = Object.keys(h)
    .filter((f) => f.startsWith('own:'))
    .map((f) => f.slice(4))
    .filter(isStyleId);
  return { balance: toInt(h.balance), owned };
}

async function addClover(userId: string, n: number): Promise<void> {
  await redis.hIncrBy(K.clover(userId), 'balance', n);
  await redis.hIncrBy(K.clover(userId), 'earned', n);
}

export type BuyResult = { ok: true; clover: CloverState } | { ok: false; message: string };

/** Buy a style with clover. Owning it already changes nothing; too little clover is refused. */
export async function buyStyle(userId: string, id: StyleId): Promise<BuyResult> {
  const style = styleById(id);
  if (!style) return { ok: false, message: 'No such style' };
  const key = K.clover(userId);
  const [owned, balance] = await Promise.all([redis.hGet(key, `own:${id}`), redis.hGet(key, 'balance')]);
  if (owned === '1') return { ok: true, clover: await getClover(userId) };
  const short = `${style.name} costs ${style.price} clover`;
  if (toInt(balance) < style.price) return { ok: false, message: short };
  // Take the clover first; if two buys raced and it went below zero, give it back.
  const left = await redis.hIncrBy(key, 'balance', -style.price);
  if (left < 0) {
    await redis.hIncrBy(key, 'balance', style.price);
    return { ok: false, message: short };
  }
  await redis.hSet(key, { [`own:${id}`]: '1' });
  return { ok: true, clover: await getClover(userId) };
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

/** Nights skipped between the last clear and `day` (0 if on time or never played). */
export const missedNights = (lastDay: number, day: number): number => (lastDay > 0 ? Math.max(0, day - 1 - lastDay) : 0);

/**
 * The streak as the menu shows it. After missed nights it's still shown while bells can save it
 * (counting tonight's bell, which the player can still take); otherwise it's broken (0).
 */
export async function getStreak(userId: string, today: number): Promise<Streak> {
  const h = await redis.hGetAll(K.streak(userId));
  const s: Streak = { current: toInt(h.current), best: toInt(h.best), lastDay: toInt(h.lastDay), missed: 0, saved: 0 };
  s.missed = missedNights(s.lastDay, today);
  if (s.missed > 0 && s.current > 0) {
    const held = await bellCount(userId);
    if (held + 1 < s.missed) s.current = 0; // even tonight's bell couldn't save it
  }
  return s;
}

/**
 * Called when the player finishes all 3 stages of `day` for the first time. Missed nights are paid with
 * golden bells (one each, tonight's included, since the bell is saved before this runs); not enough bells,
 * and the streak starts over at 1 and no bells are spent.
 */
export async function bumpStreak(userId: string, day: number): Promise<Streak> {
  const h = await redis.hGetAll(K.streak(userId));
  const lastDay = toInt(h.lastDay);
  let current = toInt(h.current);
  if (lastDay === day) return { current, best: toInt(h.best), lastDay, missed: 0, saved: 0 };
  const missed = missedNights(lastDay, day);
  let saved = 0;
  if (lastDay === day - 1) current += 1;
  else if (missed > 0 && current > 0 && (await bellCount(userId)) >= missed) {
    saved = missed;
    current += 1;
  } else current = 1;
  const best = Math.max(current, toInt(h.best));
  await redis.hSet(K.streak(userId), {
    current: String(current),
    best: String(best),
    lastDay: String(day),
    spent: String(toInt(h.spent) + saved),
  });
  return { current, best, lastDay: day, missed: 0, saved };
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

/** A player's stars on each of the night's stages (0 where not cleared), for the rosettes on the board. */
async function nightStars(userId: string, day: number, stages = STAGES): Promise<number[]> {
  const h = await redis.hGetAll(K.progress(userId, day));
  return Array.from({ length: stages }, (_, i) => (toInt(h[`s${i}:moves`], -1) < 0 ? 0 : toInt(h[`s${i}:stars`], 1)));
}

export async function leaderboard(day: number, userId: string | undefined, limit = 10): Promise<LeaderboardResponse> {
  const key = K.leaderboard(day);
  const [rows, players] = await Promise.all([redis.zRange(key, 0, limit - 1, { by: 'rank' }), redis.zCard(key)]);
  const [names, stars] = await Promise.all([
    Promise.all(rows.map((r) => redis.hGet(K.usernames(), r.member))),
    Promise.all(rows.map((r) => nightStars(r.member, day))),
  ]);
  const top: LeaderboardEntry[] = rows.map((r, i) => ({
    rank: i + 1,
    username: names[i] ?? 'a cow',
    timeMs: r.score,
    stars: stars[i] ?? [],
  }));
  let me: LeaderboardEntry | null = null;
  if (userId) {
    const [rank, score, name, mine] = await Promise.all([
      redis.zRank(key, userId),
      redis.zScore(key, userId),
      redis.hGet(K.usernames(), userId),
      nightStars(userId, day),
    ]);
    if (rank !== undefined && score !== undefined) me = { rank: rank + 1, username: name ?? 'you', timeMs: score, stars: mine };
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
