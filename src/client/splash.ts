import { context, requestExpandedMode } from '@devvit/web/client';
import { dayNumber, planForDay } from '../shared/daily';

const start = document.getElementById('start-button');
start?.addEventListener('click', (e) => requestExpandedMode(e, 'game'));

const tag = document.getElementById('tag');

/** A player farm's post carries its name and builder (set when it's published). */
function farmPost(): { name: string; author: string } | null {
  try {
    const d = context.postData;
    if (d && typeof d.farmId === 'string' && typeof d.name === 'string' && typeof d.author === 'string') {
      return { name: d.name, author: d.author };
    }
  } catch {
    /* not inside Reddit */
  }
  return null;
}

/** A nightly post carries the night it was made for (older posts still open tonight's farm). */
function postNight(): number | null {
  try {
    const d = context.postData;
    if (d && typeof d.day === 'number' && Number.isInteger(d.day)) return d.day;
  } catch {
    /* not inside Reddit */
  }
  return null;
}

const farm = farmPost();
if (farm) {
  const title = document.querySelector('.title');
  if (title) title.textContent = farm.name;
  if (tag) tag.textContent = `A farm built by u/${farm.author}. Free the cows. Don't get spotted.`;
  if (start) start.textContent = 'Sneak in';
} else if (tag) {
  const day = dayNumber(Date.now());
  const was = postNight();
  const friends = planForDay(day).levels.flatMap((l) => l.friends);
  const names = friends.length > 1 ? `${friends.slice(0, -1).join(', ')} & ${friends[friends.length - 1]}` : friends[0];
  tag.textContent =
    was !== null && was < day
      ? `Night ${was} is over. Tonight is Night ${day}: it's pinned at the top, or play it right here.`
      : `Night ${day}: rescue ${names ?? 'your friends'}. Don't get spotted.`;
}
