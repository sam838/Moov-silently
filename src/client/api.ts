// Calls to the Devvit server (/api/*). Falls back to an offline day when the server isn't reachable
// (e.g. opening the built client locally), so the game is always playable.
import type {
  InitResponse,
  LeaderboardResponse,
  StageCompleteRequest,
  StageCompleteResponse,
} from '../shared/api';
import { dayNumber, msUntilNextDay, planForDay } from '../shared/daily';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; message: string };

async function call<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, init);
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* not JSON */
    }
    if (!res.ok) {
      const msg =
        typeof json === 'object' && json !== null && 'message' in json && typeof json.message === 'string'
          ? json.message
          : `Server error (${res.status})`;
      return { ok: false, message: msg };
    }
    // The server and client share these types; the server is the only producer.
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, message: 'Offline' };
  }
}

export async function fetchInit(): Promise<{ data: InitResponse; offline: boolean }> {
  const r = await call<InitResponse>('/api/init');
  if (r.ok && r.data && r.data.type === 'init') return { data: r.data, offline: false };
  const now = Date.now();
  const day = dayNumber(now);
  const plan = planForDay(day);
  return {
    offline: true,
    data: {
      type: 'init',
      username: 'friend',
      day,
      msUntilNextDay: msUntilNextDay(now),
      excuse: plan.excuse,
      levels: plan.levels,
      progress: plan.levels.map(() => null),
      streak: { current: 0, best: 0, lastDay: 0 },
      herd: { today: 0, total: 0 },
    },
  };
}

export function postStageComplete(req: StageCompleteRequest): Promise<ApiResult<StageCompleteResponse>> {
  return call<StageCompleteResponse>('/api/stage-complete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
}

export function fetchLeaderboard(day: number): Promise<ApiResult<LeaderboardResponse>> {
  return call<LeaderboardResponse>(`/api/leaderboard?day=${day}`);
}
