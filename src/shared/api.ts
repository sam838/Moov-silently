import type { Dir, LevelDef } from './types';

export type StageProgress = { moves: number; stars: number };

export type Streak = { current: number; best: number; lastDay: number };

export type Herd = { today: number; total: number };

export type InitResponse = {
  type: 'init';
  username: string;
  day: number;
  msUntilNextDay: number;
  excuse: string;
  levels: LevelDef[];
  /** Best result per stage index (0..2) the player already has today, or null. */
  progress: (StageProgress | null)[];
  streak: Streak;
  herd: Herd;
};

export type StageCompleteRequest = { day: number; stage: number; moves: Dir[] };

export type LeaderboardEntry = { rank: number; username: string; moves: number };

export type StageCompleteResponse = {
  type: 'stage-complete';
  ok: boolean;
  moves: number;
  stars: number;
  best: StageProgress;
  progress: (StageProgress | null)[];
  /** Set once all 3 stages are done today. */
  dayDone: boolean;
  totalMoves: number | null;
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
