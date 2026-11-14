import { requestExpandedMode } from '@devvit/web/client';
import { dayNumber, planForDay } from '../shared/daily';

const start = document.getElementById('start-button');
start?.addEventListener('click', (e) => requestExpandedMode(e, 'game'));

const tag = document.getElementById('tag');
if (tag) {
  const day = dayNumber(Date.now());
  const friends = planForDay(day).levels.flatMap((l) => l.friends);
  const names = friends.length > 1 ? `${friends.slice(0, -1).join(', ')} & ${friends[friends.length - 1]}` : friends[0];
  tag.textContent = `Night ${day}: rescue ${names ?? 'your friends'}. Don't get spotted.`;
}
