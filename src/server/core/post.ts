import { context, reddit, redis } from '@devvit/web/server';
import type { T3 } from '@devvit/shared-types/tid.js';
import { dayNumber, planForDay } from '../../shared/daily';
import type { Place } from '../../shared/types';
import { K } from '../redisKeys';

export const isPostId = (id: string | undefined): id is T3 => !!id && id.startsWith('t3_');

const WHERE: Record<Place, string> = {
  farm: 'on the farm',
  desert: 'at the desert ranch',
  moon: 'on the Moon',
  sea: 'in the middle of the ocean',
};

const joinNames = (names: string[]): string =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}` : (names[0] ?? 'the herd');

/** Tonight's post title, e.g. "Night 3: Poppy, Sprout & Fern are locked up at the desert ranch". */
export function nightTitle(day: number): string {
  const plan = planForDay(day);
  return `Night ${day}: ${joinNames(plan.levels.flatMap((l) => l.friends))} are locked up ${WHERE[plan.place]}`;
}

export type NightPost = { id: string; created: boolean };

/**
 * The post for one night. Made once per night (the daily task, the mod menu and the install trigger all
 * come here, and a lock stops two of them racing), pinned to the top, with last night's post unpinned.
 */
export async function ensureNightPost(day: number = dayNumber(Date.now())): Promise<NightPost> {
  const existing = await redis.get(K.nightPost(day));
  if (existing) return { id: existing, created: false };
  // Only one caller makes tonight's post; the lock clears itself in a few minutes if posting fails.
  const turn = await redis.incrBy(K.nightPostLock(day), 1);
  await redis.expire(K.nightPostLock(day), 5 * 60);
  if (turn !== 1) throw new Error(`Night ${day}'s post is being made right now`);

  const text = `Night ${day} of Moo-ve Quietly. Sneak the herd out past the farmer and his lantern: three farms tonight, one new night every day. Open the post to play.`;
  const post = await reddit.submitCustomPost({
    title: nightTitle(day),
    subredditName: context.subredditName,
    postData: { day },
    textFallback: { text },
  });
  await redis.set(K.nightPost(day), post.id);

  // Pin tonight, unpin last night (needs the app to be a mod; posting still works without it).
  try {
    await post.sticky(1);
  } catch (e) {
    console.warn(`could not pin night ${day}:`, e);
  }
  const prev = await redis.get(K.nightPost(day - 1));
  if (isPostId(prev)) {
    try {
      await (await reddit.getPostById(prev)).unsticky();
    } catch (e) {
      console.warn(`could not unpin night ${day - 1}:`, e);
    }
  }
  return { id: post.id, created: true };
}

/** The night this post was made for (a nightly post keeps its own night); today for any other post. */
export function postNight(today: number): number {
  const d = context.postData?.day;
  return typeof d === 'number' && Number.isInteger(d) && d >= 1 && d <= today ? d : today;
}

/** Link to a night's post, if it has been made. */
export async function nightPostUrl(day: number): Promise<string | null> {
  const id = await nightPostId(day);
  if (!id) return null;
  try {
    const post = await reddit.getPostById(id);
    return post.permalink ? `https://www.reddit.com${post.permalink}` : null;
  } catch {
    return null;
  }
}

/** A night's post id, if it has been made. */
export async function nightPostId(day: number): Promise<T3 | null> {
  const id = await redis.get(K.nightPost(day));
  return isPostId(id) ? id : null;
}
