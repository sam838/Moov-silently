import type { FarmDraft, FarmInfo } from './farms';
import type { StyleId } from './shop';
import type { Dir, LevelDef, Place } from './types';

/** Best result per stage: fewest moves (for ribbons) and fastest time (for the leaderboard), kept separately. */
export type StageProgress = {
  moves: number;
  stars: number;
  timeMs: number | null;
  /** Took tonight's golden cowbell on this stage (kept once earned, whatever run is best). */
  bell: boolean;
};

/**
 * Nights cleared in a row. A golden cowbell forgives one missed night: when you come back, the missed
 * nights are paid with bells and the streak goes on. Without enough bells it starts over.
 */
export type Streak = {
  current: number;
  best: number;
  lastDay: number;
  /** Nights missed since the last clear (0 = you're on time). `current` is still shown while bells can save it. */
  missed: number;
  /** Bells spent to save the streak on this clear (only set right after a clear). */
  saved: number;
};

export type Herd = { today: number; total: number };

/** Clover in the pocket, and the styles bought with it. */
export type CloverState = { balance: number; owned: StyleId[] };

export type InitResponse = {
  type: 'init';
  username: string;
  /** The night this post plays: its own night (an old post keeps it), or tonight. */
  day: number;
  /**
   * Tonight's night. `day < today` means this post's night is over: it still plays for its own
   * leaderboard, but has no golden bell, clover or streak (those are earned on tonight's post).
   */
  today: number;
  /** Link to tonight's post, when this post is an older night. */
  tonightUrl: string | null;
  msUntilNextDay: number;
  excuse: string;
  /** Where tonight happens (looks only). */
  place: Place;
  levels: LevelDef[];
  /** Best result per stage index (0..2) the player already has today, or null. */
  progress: (StageProgress | null)[];
  streak: Streak;
  herd: Herd;
  /** Golden cowbells in the player's pocket (taken home, minus those spent saving the streak). */
  bells: number;
  /** Golden cowbells ever taken home (never goes down: unlocks Bessie's coats). */
  bellsTaken: number;
  clover: CloverState;
  /** Set when this post is a player-made farm instead of the daily farm. */
  farm: FarmPlay | null;
};

/** Sent when a stage becomes playable: the server starts its own stopwatch for this run. */
export type StageStartRequest = { day: number; stage: number };
export type StageStartResponse = { type: 'stage-start'; ok: true };

/** timeMs is the client's stopwatch; the server never accepts a time faster than it measured itself. */
export type StageCompleteRequest = {
  day: number;
  stage: number;
  moves: Dir[];
  timeMs: number;
  /** The game was opened as tonight's night (if the night has turned over since, the run is refused). */
  tonight: boolean;
};

/** Nightly leaderboard: total of the best times on tonight's 3 stages, fastest first. */
export type LeaderboardEntry = {
  rank: number;
  username: string;
  timeMs: number;
  /** Stars on each of the night's stages (their fewest-moves run), shown as rosettes; 0 = not cleared. */
  stars: number[];
};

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
  /** This run took tonight's golden cowbell; `newBell` when it's the first time tonight. */
  bell: boolean;
  newBell: boolean;
  /** Golden cowbells in the pocket, and ever taken (after this run). */
  bells: number;
  bellsTaken: number;
  clover: CloverState;
  /** Clover this run earned (0 if this stage already paid out for everything it did). */
  cloverGained: number;
};

export type ShopBuyRequest = { style: StyleId };
export type ShopBuyResponse = { type: 'shop-buy'; ok: true; clover: CloverState };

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
