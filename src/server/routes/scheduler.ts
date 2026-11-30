import { Hono } from 'hono';
import { dayNumber } from '../../shared/daily';
import { ensureNightPost } from '../core/post';

export const scheduler = new Hono();

// Every day just after 00:00 UTC (devvit.json "daily-post"): post the new night and pin it.
scheduler.post('/daily-post', async (c) => {
  const day = dayNumber(Date.now());
  try {
    const post = await ensureNightPost(day);
    console.log(`night ${day}: ${post.created ? 'posted' : 'already posted'} ${post.id}`);
    return c.json({ status: 'ok', day, postId: post.id }, 200);
  } catch (error) {
    console.error(`night ${day}: daily post failed: ${error}`);
    return c.json({ status: 'error', message: String(error) }, 500);
  }
});
