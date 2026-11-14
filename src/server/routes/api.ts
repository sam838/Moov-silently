import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type {
  ErrorResponse,
  InitResponse,
  LeaderboardResponse,
  StageCompleteResponse,
  StageProgress,
} from '../../shared/api';
import { dayNumber, LAUNCH_DATE_UTC, msUntilNextDay, planForDay } from '../../shared/daily';
import { ALL_ACTIONS, makeLevel, replay, starsFor } from '../../shared/logic';
import { solve } from '../../shared/solver';
import type { Dir, LevelDef } from '../../shared/types';
import {
  addToHerd,
  bumpStreak,
  getHerd,
  getProgress,
  getStreak,
  leaderboard,
  saveStage,
  STAGES,
  submitDayTotal,
} from '../scores';

export const api = new Hono();

const MAX_MOVES = 500;
const fail = (message: string): ErrorResponse => ({ status: 'error', message });
const emptyStreak = { current: 0, best: 0, lastDay: 0 };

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
    const day = dayNumber(now);
    const plan = planForDay(day);
    const { userId } = context;
    const [username, progress, streak, herd] = await Promise.all([
      currentUsername(),
      userId ? getProgress(userId, day) : Promise.resolve(Array.from({ length: STAGES }, () => null)),
      userId ? getStreak(userId, day) : Promise.resolve(emptyStreak),
      getHerd(day),
    ]);
    return c.json<InitResponse>({
      type: 'init',
      username,
      day,
      msUntilNextDay: msUntilNextDay(now),
      excuse: plan.excuse,
      levels: plan.levels,
      progress,
      streak,
      herd,
    });
  } catch (error) {
    console.error('API init error:', error);
    return c.json<ErrorResponse>(fail('Could not load tonight’s farm'), 500);
  }
});

const isDir = (v: unknown): v is Dir => ALL_ACTIONS.some((a) => a === v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

api.post('/stage-complete', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(fail('Bad JSON'), 400);
  }
  if (!isRecord(body)) return c.json<ErrorResponse>(fail('Bad body'), 400);
  const { day, stage, moves } = body;
  const now = Date.now();
  const today = dayNumber(now);
  if (day !== today) return c.json<ErrorResponse>(fail('A new farm has started. Reload to play it!'), 409);
  if (typeof stage !== 'number' || !Number.isInteger(stage) || stage < 0 || stage >= STAGES) {
    return c.json<ErrorResponse>(fail('Bad stage'), 400);
  }
  if (!Array.isArray(moves) || moves.length > MAX_MOVES || !moves.every(isDir)) {
    return c.json<ErrorResponse>(fail('Bad moves'), 400);
  }

  const plan = planForDay(today);
  const def = plan.levels[stage];
  if (!def) return c.json<ErrorResponse>(fail('Bad stage'), 400);

  // Golden rule: the server re-runs the moves with the shared engine. Scores can't be faked.
  const result = replay(makeLevel(def), moves);
  if (!result.won) return c.json<ErrorResponse>(fail('That route does not escape the farm'), 422);
  const stars = starsFor(result.moves, parFor(def));
  const mine: StageProgress = { moves: result.moves, stars };

  const { userId } = context;
  if (!userId) {
    // Logged-out players can play, but nothing is saved.
    const progress: (StageProgress | null)[] = Array.from({ length: STAGES }, (_, i) => (i === stage ? mine : null));
    return c.json<StageCompleteResponse>({
      type: 'stage-complete',
      ok: true,
      moves: result.moves,
      stars,
      best: mine,
      progress,
      dayDone: false,
      totalMoves: null,
      rank: null,
      streak: emptyStreak,
      herd: await getHerd(today),
    });
  }

  try {
    const { best, firstClear } = await saveStage(userId, today, stage, mine);
    const herd = firstClear ? await addToHerd(today, def.friends.length) : await getHerd(today);
    const progress = await getProgress(userId, today);
    const dayDone = progress.every((p) => p !== null);
    let totalMoves: number | null = null;
    let rank: number | null = null;
    let streak = await getStreak(userId, today);
    if (dayDone) {
      totalMoves = progress.reduce((sum, p) => sum + (p?.moves ?? 0), 0);
      const secondsIntoDay = ((now - LAUNCH_DATE_UTC) % 86_400_000) / 1000;
      rank = await submitDayTotal(userId, await currentUsername(), today, totalMoves, secondsIntoDay);
      streak = await bumpStreak(userId, today);
    }
    return c.json<StageCompleteResponse>({
      type: 'stage-complete',
      ok: true,
      moves: result.moves,
      stars,
      best,
      progress,
      dayDone,
      totalMoves,
      rank,
      streak,
      herd,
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

api.get('/herd', async (c) => {
  return c.json(await getHerd(dayNumber(Date.now())));
});
