import { Hono } from 'hono';
import type { UiResponse } from '@devvit/web/shared';
import { context } from '@devvit/web/server';
import { ensureNightPost } from '../core/post';

export const menu = new Hono();

menu.post('/post-create', async (c) => {
  try {
    // Tonight's post: made now if the daily task hasn't made it yet, otherwise just opened.
    const post = await ensureNightPost();

    return c.json<UiResponse>(
      {
        navigateTo: `https://reddit.com/r/${context.subredditName}/comments/${post.id}`,
      },
      200
    );
  } catch (error) {
    console.error(`Error creating post: ${error}`);
    return c.json<UiResponse>(
      {
        showToast: "Couldn't make tonight's post. Try again in a minute.",
      },
      400
    );
  }
});
