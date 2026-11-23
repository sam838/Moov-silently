// Player farms in Redis: storing them, each farm's own board (fewest moves), and the week's top farms.
import { reddit, redis } from '@devvit/web/server';
import type { FarmEntry, FarmPlay, TopFarm } from '../shared/api';
import { parseFarm, type FarmDraft, type FarmInfo } from '../shared/farms';
import { isPlace } from '../shared/types';
import { K } from './redisKeys';

const WEEK_MS = 7 * 86_400_000;
const TOP_CACHE_S = 10 * 60;

const isPostId = (s: string): s is `t3_${string}` => s.startsWith('t3_');
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Stored farms are re-checked on the way out, so a bad record can never reach a player. */
function readFarm(raw: string | undefined): FarmInfo | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data)) return null;
  const parsed = parseFarm(data);
  const { id, author, par, createdAt, postId } = data;
  if (!parsed.ok || typeof id !== 'string' || typeof author !== 'string' || typeof par !== 'number' || typeof createdAt !== 'number') return null;
  return { ...parsed.farm, id, author, par, createdAt, postId: typeof postId === 'string' ? postId : null };
}

export const getFarm = async (id: string): Promise<FarmInfo | null> => readFarm(await redis.get(K.farm(id)));

export async function saveFarm(farm: FarmInfo): Promise<void> {
  await redis.set(K.farm(farm.id), JSON.stringify(farm));
  await redis.zAdd(K.farmsRecent(), { member: farm.id, score: farm.createdAt });
}

export function newFarmId(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0')}`;
}

/** Counts a publish against today's limit; false when the player is over it. */
export async function takePublishSlot(userId: string, day: number, limit: number): Promise<boolean> {
  const key = K.farmsBy(userId, day);
  const n = await redis.incrBy(key, 1);
  await redis.expire(key, 2 * 86_400);
  return n <= limit;
}

export async function givePublishSlotBack(userId: string, day: number): Promise<void> {
  await redis.incrBy(K.farmsBy(userId, day), -1).catch(() => undefined);
}

/** Records a clear (keeps the player's fewest moves). Returns whether it was their first clear. */
export async function submitFarmMoves(farmId: string, userId: string, username: string, moves: number): Promise<{ best: number; first: boolean }> {
  const key = K.farmBoard(farmId);
  const prev = await redis.zScore(key, userId);
  if (prev === undefined || moves < prev) await redis.zAdd(key, { member: userId, score: moves });
  await redis.hSet(K.usernames(), { [userId]: username });
  return { best: prev === undefined ? moves : Math.min(prev, moves), first: prev === undefined };
}

export async function farmBoard(farmId: string, userId: string | undefined, limit = 5): Promise<Omit<FarmPlay, 'farm'>> {
  const key = K.farmBoard(farmId);
  const [rows, players] = await Promise.all([redis.zRange(key, 0, limit - 1, { by: 'rank' }), redis.zCard(key)]);
  const names = await Promise.all(rows.map((r) => redis.hGet(K.usernames(), r.member)));
  const top: FarmEntry[] = rows.map((r, i) => ({ rank: i + 1, username: names[i] ?? 'a cow', moves: r.score }));
  let best: number | null = null;
  let rank: number | null = null;
  if (userId) {
    const [rk, score] = await Promise.all([redis.zRank(key, userId), redis.zScore(key, userId)]);
    if (rk !== undefined && score !== undefined) {
      rank = rk + 1;
      best = score;
    }
  }
  return { best, rank, players, top };
}

/** The week's most upvoted farms (cached for a few minutes: it asks Reddit for each post's score). */
export async function topFarms(count = 3): Promise<TopFarm[]> {
  const cached = await redis.get(K.farmsTop());
  if (cached) {
    try {
      const data: unknown = JSON.parse(cached);
      if (Array.isArray(data)) return data.filter(isTopFarm);
    } catch {
      /* rebuild */
    }
  }
  const now = Date.now();
  const recent = await redis.zRange(K.farmsRecent(), now - WEEK_MS, now, { by: 'score' });
  const ids = recent.slice(-40).map((r) => r.member);
  const found = await Promise.all(
    ids.map(async (id): Promise<TopFarm | null> => {
      const farm = await getFarm(id);
      const postId = farm?.postId;
      if (!farm || !postId || !isPostId(postId)) return null;
      try {
        const post = await reddit.getPostById(postId);
        if (post.removed || post.spam || post.hidden) return null;
        return {
          id: farm.id,
          name: farm.name,
          author: farm.author,
          place: farm.place,
          score: post.score,
          postUrl: `https://www.reddit.com${post.permalink}`,
        };
      } catch {
        return null; // deleted post
      }
    })
  );
  const farms = found
    .filter((f): f is TopFarm => f !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, count);
  await redis.set(K.farmsTop(), JSON.stringify(farms), { expiration: new Date(now + TOP_CACHE_S * 1000) });
  return farms;
}

function isTopFarm(v: unknown): v is TopFarm {
  return (
    isRecord(v) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    typeof v.author === 'string' &&
    isPlace(v.place) &&
    typeof v.score === 'number' &&
    typeof v.postUrl === 'string'
  );
}

/** Text shown with the post (old Reddit and post previews). */
export function farmBlurb(farm: FarmDraft, author: string, par: number): string {
  const friends = farm.friends.length > 1 ? `${farm.friends.slice(0, -1).join(', ')} & ${farm.friends[farm.friends.length - 1]}` : farm.friends[0];
  return `u/${author} built a farm: ${farm.name}. Sneak in, free ${friends}, and get out without being seen. Par: ${par} moves.`;
}
