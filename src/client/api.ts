// Calls to the Devvit server (/api/*). Falls back to an offline day when the server isn't reachable
// (e.g. opening the built client locally), so the game is always playable.
import type {
  ShopBuyResponse,
  FarmPlay,
  FarmCompleteRequest,
  FarmCompleteResponse,
  FarmPublishRequest,
  FarmPublishResponse,
  InitResponse,
  TopFarmsResponse,
  LeaderboardResponse,
  ShareResponse,
  StageStartResponse,
  StageCompleteRequest,
  StageCompleteResponse,
} from '../shared/api';
import { dayNumber, msUntilNextDay, planForNight } from '../shared/daily';
import { blankFarm, farmLevel } from '../shared/farms';
import { levelById } from '../shared/levels';
import { makeLevel } from '../shared/logic';
import { solve } from '../shared/solver';
import { isPlace, type LevelDef } from '../shared/types';
import type { StyleId } from '../shared/shop';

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
  // Local preview only: ?night=N plays night N offline (on Reddit everyone gets the real night).
  const param = new URLSearchParams(window.location.search).get('night');
  const forced = Number(param);
  const day = Number.isInteger(forced) && forced >= 1 ? forced : dayNumber(now);
  // ?today=N with ?night=M previews night M's post after it's over (its bell gone).
  const later = Number(new URLSearchParams(window.location.search).get('today'));
  const today = Number.isInteger(later) && later > day ? later : day;
  const plan = planForNight(day, today);
  // ?night=goat previews the Goat night prototype.
  const goat = ['goat-1', 'goat-2', 'goat-3'].map(levelById).filter((l): l is LevelDef => !!l);
  if (param === 'goat' && goat.length === 3) plan.levels = goat;
  // ?place=desert previews a place on any night.
  const place = new URLSearchParams(window.location.search).get('place');
  if (isPlace(place)) plan.place = place;
  return {
    offline: true,
    data: {
      type: 'init',
      username: 'friend',
      day,
      today,
      tonightUrl: null,
      msUntilNextDay: msUntilNextDay(now),
      excuse: plan.excuse,
      place: plan.place,
      levels: plan.levels,
      progress: plan.levels.map(() => null),
      streak: { current: 0, best: 0, lastDay: 0, missed: 0, saved: 0 },
      herd: { today: 0, total: 0 },
      bells: 0,
      bellsTaken: 0,
      clover: { balance: 0, owned: [] },
      farm: param === null && new URLSearchParams(window.location.search).get('farm') === 'preview' ? previewFarm() : null,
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

/** Starts the server's stopwatch for this run (the leaderboard only trusts server-measured time). */
export function postStageStart(day: number, stage: number): Promise<ApiResult<StageStartResponse>> {
  return call<StageStartResponse>('/api/stage-start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day, stage }),
  });
}

export function postShopBuy(style: StyleId): Promise<ApiResult<ShopBuyResponse>> {
  return call<ShopBuyResponse>('/api/shop/buy', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ style }),
  });
}

export function postShare(day: number): Promise<ApiResult<ShareResponse>> {
  return call<ShareResponse>('/api/share', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ day }),
  });
}

export function fetchLeaderboard(day: number): Promise<ApiResult<LeaderboardResponse>> {
  return call<LeaderboardResponse>(`/api/leaderboard?day=${day}`);
}

// ---------- player farms ----------

const postJson = <T>(path: string, body: unknown) =>
  call<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const postFarm = (req: FarmPublishRequest) => postJson<FarmPublishResponse>('/api/farms', req);
export const postFarmComplete = (req: FarmCompleteRequest) => postJson<FarmCompleteResponse>('/api/farm-complete', req);
export const fetchTopFarms = () => call<TopFarmsResponse>('/api/farms/top');

/** ?farm=preview: what a player-farm post looks like, offline (a sample farm, nothing is saved). */
function previewFarm(): FarmPlay {
  const farm = blankFarm();
  const par = solve(makeLevel(farmLevel(farm, 'preview')));
  return {
    farm: { ...farm, id: 'preview', author: 'farmhand', par: par?.moves.length ?? 10, createdAt: Date.now(), postId: null },
    best: null,
    rank: null,
    players: 3,
    top: [
      { rank: 1, username: 'farmhand', moves: par?.moves.length ?? 10 },
      { rank: 2, username: 'quiet_cow', moves: (par?.moves.length ?? 10) + 2 },
      { rank: 3, username: 'hay_there', moves: (par?.moves.length ?? 10) + 5 },
    ],
  };
}
