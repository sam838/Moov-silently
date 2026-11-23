import type { FarmDraft, FarmInfo } from './farms';
import type { Dir, LevelDef, Place } from './types';

/** Best result per stage: fewest moves (for ribbons) and fastest time (for the leaderboard), kept separately. */
export type StageProgress = { moves: number; stars: number; timeMs: number | null };

export type Streak = { current: number; best: number; lastDay: number };

export type Herd = { today: number; total: number };

export type InitResponse = {
  type: 'init';
  username: string;
  day: number;
  msUntilNextDay: number;
  excuse: string;
  /** Where tonight happens (looks only). */
  place: Place;
  levels: LevelDef[];
  /** Best result per stage index (0..2) the player already has today, or null. */
  progress: (StageProgress | null)[];
  streak: Streak;
  herd: Herd;
  /** Set when this post is a player-made farm instead of the daily farm. */
  farm: FarmPlay | null;
};

/** Sent when a stage becomes playable: the server starts its own stopwatch for this run. */
export type StageStartRequest = { day: number; stage: number };
export type StageStartResponse = { type: 'stage-start'; ok: true };

/** timeMs is the client's stopwatch; the server never accepts a time faster than it measured itself. */
export type StageCompleteRequest = { day: number; stage: number; moves: Dir[]; timeMs: number };

/** Nightly leaderboard: total of the best times on tonight's 3 stages, fastest first. */
export type LeaderboardEntry = { rank: number; username: string; timeMs: number };

export type StageCompleteResponse = {
  type: 'stage-complete';
  ok: boolean;
  moves: number;
  stars: number;
  /** Official time for this run (null if the run had no server start, e.g. a dropped request). */
  timeMs: number | null;
  best: StageProgress;
  progress: (StageProgress | null)[];
  /** Set once all 3 stages are done today. */
  dayDone: boolean;
  totalTimeMs: number | null;
  rank: number | null;
  streak: Streak;
  herd: Herd;
};

export type LeaderboardResponse = {
  type: 'leaderboard';
  day: number;
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  players: number;
};

export type ShareRequest = { day: number };
export type ShareResponse = { type: 'share'; ok: true; commentUrl: string | null; text: string };

export type ErrorResponse = { status: 'error'; message: string };

// ---------- player farms ----------

/** One row of a farm's own board: fewest moves first. */
export type FarmEntry = { rank: number; username: string; moves: number };

/** A player farm as its post shows it. */
export type FarmPlay = {
  farm: FarmInfo;
  /** Your fewest moves on it, if you cleared it. */
  best: number | null;
  rank: number | null;
  players: number;
  top: FarmEntry[];
};

/** Publish: the creator's own winning route proves the farm can be beaten. */
export type FarmPublishRequest = { farm: FarmDraft; moves: Dir[] };
export type FarmPublishResponse = { type: 'farm-publish'; ok: true; farmId: string; par: number; postUrl: string | null };

export type FarmCompleteRequest = { farmId: string; moves: Dir[] };
export type FarmCompleteResponse = {
  type: 'farm-complete';
  ok: true;
  moves: number;
  stars: number;
  par: number;
  best: number;
  rank: number | null;
  players: number;
  top: FarmEntry[];
  herd: Herd;
};

/** The week's best player farms by Reddit upvotes (shown on the daily menu). */
export type TopFarm = { id: string; name: string; author: string; place: Place; score: number; postUrl: string };
export type TopFarmsResponse = { type: 'top-farms'; farms: TopFarm[] };
