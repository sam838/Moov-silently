import { Hono } from 'hono';
import { context, reddit, redis } from '@devvit/web/server';
import { K } from '../redisKeys';
import { nightPostId, nightPostUrl, postNight } from '../core/post';
import type {
  CloverState,
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
  StageCompleteResponse,
  ShareResponse,
  StageStartResponse,
  StageProgress,
  ShopBuyResponse,
} from '../../shared/api';
import { isStyleId } from '../../shared/shop';
import { dayNumber, msUntilNextDay, planForDay, planForNight } from '../../shared/daily';
import { formatTime, officialTime } from '../../shared/time';
import { ALL_ACTIONS, makeLevel, replay, starsFor } from '../../shared/logic';
import { solve } from '../../shared/solver';
import type { Dir, LevelDef } from '../../shared/types';
import {
  addToHerd,
  bellCount,
  bellsTaken,
  bumpStreak,
  buyStyle,
  getClover,
  getHerd,
  getProgress,
  getStreak,
  leaderboard,
  saveStage,
  STAGES,
  startRun,
  submitDayTime,
  takeRun,
} from '../scores';
import { farmForPost } from './farms';

export const api = new Hono();

const MAX_MOVES = 500;
const fail = (message: string): ErrorResponse => ({ status: 'error', message });
const emptyStreak = { current: 0, best: 0, lastDay: 0, missed: 0, saved: 0 };
const emptyClover = (): CloverState => ({ balance: 0, owned: [] });

function parFor(def: LevelDef): number {
  if (def.par !== undefined) return def.par;
  // Pars are written by tools/validate-levels.ts; this is only a safety net.
  return solve(makeLevel(def))?.moves.length ?? MAX_MOVES;
}

async function currentUsername(): Promise<string> {
  if (context.username) return context.username;
  try {
    return (await reddit.getCurrentUsername()) ?? 'anonymous';
  } catch {
    return 'anonymous';
  }
}

api.get('/init', async (c) => {
  try {
    const now = Date.now();
    const today = dayNumber(now);
    // A nightly post keeps its own night; once it's over it still plays, for its own leaderboard.
    const day = postNight(today);
    const plan = planForNight(day, today);
    const { userId } = context;
    const [username, progress, streak, herd, farm, bells, taken, clover, tonightUrl] = await Promise.all([
      currentUsername(),
      userId ? getProgress(userId, day) : Promise.resolve(Array.from({ length: STAGES }, () => null)),
      userId ? getStreak(userId, today) : Promise.resolve(emptyStreak),
      getHerd(day),
      farmForPost().catch(() => null),
      userId ? bellCount(userId).catch(() => 0) : Promise.resolve(0),
      userId ? bellsTaken(userId).catch(() => 0) : Promise.resolve(0),
      userId ? getClover(userId).catch(() => emptyClover()) : Promise.resolve(emptyClover()),
      day < today ? nightPostUrl(today).catch(() => null) : Promise.resolve(null),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      username,
      day,
      today,
      tonightUrl,
      msUntilNextDay: msUntilNextDay(now),
      excuse: plan.excuse,
      place: plan.place,
      levels: plan.levels,
      progress,
      streak,
      herd,
      bells,
      bellsTaken: taken,
      clover,
      farm,
    });
  } catch (error) {
    console.error('API init error:', error);
    return c.json<ErrorResponse>(fail('Could not load tonight’s farm'), 500);
  }
});

const isDir = (v: unknown): v is Dir => ALL_ACTIONS.some((a) => a === v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
/** Any night that has started: tonight, or an older night still played from its own post. */
const isNight = (v: unknown, today: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= today;

api.post('/stage-start', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(fail('Bad JSON'), 400);
  }
  if (!isRecord(body)) return c.json<ErrorResponse>(fail('Bad body'), 400);
  const { day, stage } = body;
  if (!isNight(day, dayNumber(Date.now()))) return c.json<ErrorResponse>(fail('A new farm has started. Reload to play it!'), 409);
  if (typeof stage !== 'number' || !Number.isInteger(stage) || stage < 0 || stage >= STAGES) {
    return c.json<ErrorResponse>(fail('Bad stage'), 400);
  }
  const { userId } = context;
  if (userId) await startRun(userId, day, stage);
  return c.json<StageStartResponse>({ type: 'stage-start', ok: true });
});

api.post('/stage-complete', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(fail('Bad JSON'), 400);
  }
  if (!isRecord(body)) return c.json<ErrorResponse>(fail('Bad body'), 400);
  const { day, stage, moves, timeMs, tonight } = body;
  const now = Date.now();
  const today = dayNumber(now);
  // Opened as tonight, but the night turned over mid-run: reload, so tonight's rewards aren't spent on an old night.
  if (!isNight(day, today) || (tonight === true && day !== today)) {
    return c.json<ErrorResponse>(fail('A new farm has started. Reload to play it!'), 409);
  }
  /** An older night, played from its own post: it counts on that night's leaderboard, and nothing else. */
  const past = day < today;
  if (typeof stage !== 'number' || !Number.isInteger(stage) || stage < 0 || stage >= STAGES) {
    return c.json<ErrorResponse>(fail('Bad stage'), 400);
  }
  if (!Array.isArray(moves) || moves.length > MAX_MOVES || !moves.every(isDir)) {
    return c.json<ErrorResponse>(fail('Bad moves'), 400);
  }

  const plan = planForNight(day, today);
  const def = plan.levels[stage];
  if (!def) return c.json<ErrorResponse>(fail('Bad stage'), 400);

  // Golden rule: the server re-runs the moves with the shared engine. Scores can't be faked.
  const result = replay(makeLevel(def), moves);
  if (!result.won) return c.json<ErrorResponse>(fail('That route does not escape the farm'), 422);
  const stars = starsFor(result.moves, parFor(def));
  const { userId } = context;

  // Official time: never faster than the server's own stopwatch (minus a little lag grace),
  // never faster than humanly possible for this many moves, never slower than the server measured.
  const clientMs = typeof timeMs === 'number' && Number.isFinite(timeMs) && timeMs >= 0 ? timeMs : null;
  const started = userId ? await takeRun(userId, day, stage).catch(() => null) : null;
  let official: number | null = null;
  if (started !== null) {
    official = officialTime(now - started, clientMs, result.moves);
  }
  const mine: StageProgress = { moves: result.moves, stars, timeMs: official, bell: result.bell };

  if (!userId) {
    // Logged-out players can play, but nothing is saved.
    const progress: (StageProgress | null)[] = Array.from({ length: STAGES }, (_, i) => (i === stage ? mine : null));
    return c.json<StageCompleteResponse>({
      type: 'stage-complete',
      ok: true,
      moves: result.moves,
      stars,
      timeMs: null,
      best: mine,
      progress,
      dayDone: false,
      totalTimeMs: null,
      rank: null,
      streak: emptyStreak,
      herd: await getHerd(day),
      bell: result.bell,
      newBell: false,
      bells: 0,
      bellsTaken: 0,
      clover: emptyClover(),
      cloverGained: 0,
    });
  }

  try {
    const { best, firstClear, newBell, clover: cloverGained } = await saveStage(userId, day, stage, mine, !past);
    const herd = firstClear && !past ? await addToHerd(day, def.friends.length) : await getHerd(day);
    const progress = await getProgress(userId, day);
    const dayDone = progress.every((p) => p !== null);
    let totalTimeMs: number | null = null;
    let rank: number | null = null;
    let streak = await getStreak(userId, today);
    if (dayDone) {
      if (!past) streak = await bumpStreak(userId, today);
      // Ranked once every stage has an official time.
      if (progress.every((p) => p?.timeMs !== null && p?.timeMs !== undefined)) {
        totalTimeMs = progress.reduce((sum, p) => sum + (p?.timeMs ?? 0), 0);
        rank = await submitDayTime(userId, await currentUsername(), day, totalTimeMs);
      }
    }
    return c.json<StageCompleteResponse>({
      type: 'stage-complete',
      ok: true,
      moves: result.moves,
      stars,
      timeMs: official,
      best,
      progress,
      dayDone,
      totalTimeMs,
      rank,
      streak,
      herd,
      bell: result.bell,
      newBell,
      bells: await bellCount(userId),
      bellsTaken: await bellsTaken(userId),
      clover: await getClover(userId),
      cloverGained,
    });
  } catch (error) {
    console.error('API stage-complete error:', error);
    return c.json<ErrorResponse>(fail('Could not save your result'), 500);
  }
});

api.get('/leaderboard', async (c) => {
  const today = dayNumber(Date.now());
  const q = parseInt(c.req.query('day') ?? '', 10);
  const day = Number.isFinite(q) && q >= 1 && q <= today ? q : today;
  try {
    return c.json<LeaderboardResponse>(await leaderboard(day, context.userId));
  } catch (error) {
    console.error('API leaderboard error:', error);
    return c.json<ErrorResponse>(fail('Could not load the leaderboard'), 500);
  }
});

const SIGN_OFFS = [
  'I am grass.',
  'The farmer suspects nothing.',
  'Nobody saw a thing. Moo.',
  'Hooves of silence.',
  'Act natural.',
];

/** Spoiler-free result card: times, stars and move counts per stage, never the route itself. */
function shareText(
  day: number,
  names: string[],
  progress: (StageProgress | null)[],
  rank: number | null,
  streak: number,
  past: boolean
) {
  const star = (n: number) => '★'.repeat(n) + '☆'.repeat(3 - n);
  const rows = progress.map(
    (p, i) =>
      `${star(p?.stars ?? 0)} ${names[i] ?? `Stage ${i + 1}`}: ${p ? `${p.timeMs !== null ? `${formatTime(p.timeMs)}, ` : ''}${p.moves} moves${p.bell ? ' 🔔' : ''}` : 'not cleared'}`
  );
  const timed = progress.every((p) => p?.timeMs !== null && p?.timeMs !== undefined);
  const total = timed ? formatTime(progress.reduce((s, p) => s + (p?.timeMs ?? 0), 0)) : null;
  const stars = progress.reduce((s, p) => s + (p?.stars ?? 0), 0);
  const bell = progress.some((p) => p?.bell);
  const extra = [rank ? `#${rank}${past ? '' : ' tonight'}` : null, streak > 1 ? `🔥 ${streak}-night streak` : null, bell ? '🔔 golden bell' : null]
    .filter(Boolean)
    .join(', ');
  const signOff = stars === 9 ? 'Ghost cow. Nobody saw a thing.' : (SIGN_OFFS[day % SIGN_OFFS.length] ?? 'Moo.');
  return [
    `**🐄 Moo-ve Quietly, night ${day}: ${total ? `${total}, ` : ''}${stars}/9 stars**${extra ? ` (${extra})` : ''}`,
    '',
    ...rows.map((r) => `${r}  `),
    '',
    `*${signOff}*`,
  ].join('\n');
}

api.post('/share', async (c) => {
  const { userId } = context;
  const today = dayNumber(Date.now());
  let body: unknown = null;
  try {
    body = await c.req.json();
  } catch {
    /* no night sent: tonight */
  }
  const asked = isRecord(body) ? body.day : undefined;
  const day = isNight(asked, today) ? asked : today;
  const past = day < today;
  // Shares go under that night's own post.
  const postId = (await nightPostId(day)) ?? context.postId;
  if (!userId || !postId) return c.json<ErrorResponse>(fail('Log in to share your night'), 401);
  try {
    const progress = await getProgress(userId, day);
    if (!progress.every((p) => p !== null)) {
      return c.json<ErrorResponse>(fail('Clear all 3 stages to share your night'), 409);
    }
    // One share per player per night keeps the comments readable.
    const claimed = await redis.set(K.shared(userId, day), '1', { nx: true, expiration: new Date(Date.now() + 2 * 86_400_000) });
    if (!claimed) return c.json<ErrorResponse>(fail('You already shared tonight'), 409);
    const [lb, streak] = await Promise.all([leaderboard(day, userId, 1), getStreak(userId, today)]);
    const names = planForDay(day).levels.map((l) => l.name);
    const text = shareText(day, names, progress, lb.me?.rank ?? null, past ? 0 : streak.current, past);
    let comment;
    try {
      comment = await reddit.submitComment({ id: postId, text, runAs: 'USER' });
    } catch (e) {
      // Fall back to the app account, crediting the player.
      console.warn('share as user failed, posting as app:', e);
      const by = await currentUsername();
      comment = await reddit.submitComment({ id: postId, text: `${text}\n\nShared by u/${by}`, runAs: 'APP' });
    }
    const permalink = comment.permalink ? `https://www.reddit.com${comment.permalink}` : null;
    return c.json<ShareResponse>({ type: 'share', ok: true, commentUrl: permalink, text });
  } catch (error) {
    console.error('API share error:', error);
    await redis.del(K.shared(userId, day)).catch(() => undefined);
    return c.json<ErrorResponse>(fail('Could not post your comment'), 500);
  }
});

/** The clover shop: buy a style for Bessie. Prices live in shared/shop.ts; the server checks the balance. */
api.post('/shop/buy', async (c) => {
  const { userId } = context;
  if (!userId) return c.json<ErrorResponse>(fail('Log in to shop'), 401);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(fail('Bad JSON'), 400);
  }
  const style = isRecord(body) ? body.style : undefined;
  if (!isStyleId(style)) return c.json<ErrorResponse>(fail('No such style'), 400);
  try {
    const r = await buyStyle(userId, style);
    if (!r.ok) return c.json<ErrorResponse>(fail(r.message), 409);
    return c.json<ShopBuyResponse>({ type: 'shop-buy', ok: true, clover: r.clover });
  } catch (error) {
    console.error('API shop error:', error);
    return c.json<ErrorResponse>(fail('Could not buy that'), 500);
  }
});

api.get('/herd', async (c) => {
  return c.json(await getHerd(dayNumber(Date.now())));
});
