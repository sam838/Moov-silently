// Player farm endpoints: publish (POST /api/farms), clear (POST /api/farm-complete), week's top (GET /api/farms/top).
import { Hono } from 'hono';
import { context, reddit } from '@devvit/web/server';
import type { ErrorResponse, FarmCompleteResponse, FarmPlay, FarmPublishResponse, TopFarmsResponse } from '../../shared/api';
import { dayNumber } from '../../shared/daily';
import { FARM_SOLVE_LIMIT, FARMS_PER_DAY, farmLevel, parseFarm, type FarmInfo } from '../../shared/farms';
import { ALL_ACTIONS, makeLevel, replay, starsFor } from '../../shared/logic';
import { solve } from '../../shared/solver';
import type { Dir } from '../../shared/types';
import { addToHerd, getHerd } from '../scores';
import {
  farmBlurb,
  farmBoard,
  getFarm,
  givePublishSlotBack,
  newFarmId,
  saveFarm,
  submitFarmMoves,
  takePublishSlot,
  topFarms,
} from '../farms';

export const farms = new Hono();

const MAX_MOVES = 500;
const fail = (message: string): ErrorResponse => ({ status: 'error', message });
const isDir = (v: unknown): v is Dir => ALL_ACTIONS.some((a) => a === v);
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isMoves = (v: unknown): v is Dir[] => Array.isArray(v) && v.length <= MAX_MOVES && v.every(isDir);

async function username(): Promise<string> {
  if (context.username) return context.username;
  try {
    return (await reddit.getCurrentUsername()) ?? 'anonymous';
  } catch {
    return 'anonymous';
  }
}

/** The farm this post shows, if it is a player-farm post. */
export async function farmForPost(): Promise<FarmPlay | null> {
  const id = context.postData?.farmId;
  if (typeof id !== 'string') return null;
  const farm = await getFarm(id);
  if (!farm) return null;
  return { farm, ...(await farmBoard(farm.id, context.userId)) };
}

farms.post('/farms', async (c) => {
  const { userId, subredditName } = context;
  if (!userId) return c.json<ErrorResponse>(fail('Log in to publish your farm.'), 401);
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(fail('Bad JSON'), 400);
  }
  if (!isRecord(body)) return c.json<ErrorResponse>(fail('Bad body'), 400);
  const parsed = parseFarm(body.farm);
  if (!parsed.ok) return c.json<ErrorResponse>(fail(parsed.problem), 422);
  if (!isMoves(body.moves)) return c.json<ErrorResponse>(fail('Bad moves'), 400);
  const farm = parsed.farm;

  // Golden rule again: the creator's own route must escape, replayed by the shared engine.
  const L = makeLevel(farmLevel(farm, 'new'));
  const run = replay(L, body.moves);
  if (!run.won) return c.json<ErrorResponse>(fail('Beat your farm once before you publish it.'), 422);

  const day = dayNumber(Date.now());
  if (!(await takePublishSlot(userId, day, FARMS_PER_DAY))) {
    return c.json<ErrorResponse>(fail(`That's ${FARMS_PER_DAY} farms today. The farmer needs his sleep. Come back tomorrow!`), 429);
  }
  try {
    const par = Math.min(run.moves, solve(L, FARM_SOLVE_LIMIT)?.moves.length ?? run.moves);
    const author = await username();
    const id = newFarmId();
    const text = farmBlurb(farm, author, par);
    const title = `${farm.name}: a farm by u/${author}`;
    const postData = { farmId: id, name: farm.name, author };
    let post;
    try {
      // Posted by the player (it's their creation, and their upvotes).
      post = await reddit.submitCustomPost({
        title,
        subredditName,
        postData,
        runAs: 'USER',
        userGeneratedContent: { text },
        textFallback: { text },
      });
    } catch (e) {
      console.warn('farm post as user failed, posting as app:', e);
      post = await reddit.submitCustomPost({ title, subredditName, postData, textFallback: { text } });
    }
    const info: FarmInfo = { ...farm, id, author, par, createdAt: Date.now(), postId: post.id };
    await saveFarm(info);
    // The creator is the first name on their own board.
    await submitFarmMoves(id, userId, author, run.moves);
    return c.json<FarmPublishResponse>({
      type: 'farm-publish',
      ok: true,
      farmId: id,
      par,
      postUrl: post.permalink ? `https://www.reddit.com${post.permalink}` : null,
    });
  } catch (error) {
    console.error('API farms publish error:', error);
    await givePublishSlotBack(userId, day);
    return c.json<ErrorResponse>(fail('Could not publish your farm. Try again in a moment.'), 500);
  }
});

farms.post('/farm-complete', async (c) => {
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    return c.json<ErrorResponse>(fail('Bad JSON'), 400);
  }
  if (!isRecord(body) || typeof body.farmId !== 'string') return c.json<ErrorResponse>(fail('Bad body'), 400);
  if (!isMoves(body.moves)) return c.json<ErrorResponse>(fail('Bad moves'), 400);
  const farm = await getFarm(body.farmId);
  if (!farm) return c.json<ErrorResponse>(fail('This farm is gone.'), 404);
  const run = replay(makeLevel(farmLevel(farm, farm.id, farm.par)), body.moves);
  if (!run.won) return c.json<ErrorResponse>(fail('That route does not escape the farm'), 422);
  const stars = starsFor(run.moves, farm.par);
  const { userId } = context;
  const day = dayNumber(Date.now());
  try {
    let best = run.moves;
    let herd;
    if (userId) {
      const saved = await submitFarmMoves(farm.id, userId, await username(), run.moves);
      best = saved.best;
      // Cows freed on player farms count towards everyone's herd too.
      herd = saved.first ? await addToHerd(day, farm.friends.length) : await getHerd(day);
    } else {
      herd = await getHerd(day);
    }
    const board = await farmBoard(farm.id, userId);
    return c.json<FarmCompleteResponse>({
      type: 'farm-complete',
      ok: true,
      moves: run.moves,
      stars,
      par: farm.par,
      best,
      rank: board.rank,
      players: board.players,
      top: board.top,
      herd,
    });
  } catch (error) {
    console.error('API farm-complete error:', error);
    return c.json<ErrorResponse>(fail('Could not save your result'), 500);
  }
});

farms.get('/farms/top', async (c) => {
  try {
    return c.json<TopFarmsResponse>({ type: 'top-farms', farms: await topFarms() });
  } catch (error) {
    console.error('API farms top error:', error);
    return c.json<TopFarmsResponse>({ type: 'top-farms', farms: [] });
  }
});
