export type Dir = 'up' | 'down' | 'left' | 'right' | 'wait';
export type MoveDir = Exclude<Dir, 'wait'>;
export type RC = [number, number]; // [row, col]

export type GuardKind = 'farmer' | 'dog';

/** Nightly twist (see MOO-VE-QUIETLY.md §4 "Twists"). */
export type Twist = 'none' | 'sleeper' | 'flicker' | 'sneeze' | 'scarecrow';

export type GuardDef = {
  kind: GuardKind;
  path: RC[];
  range: number;
  /** Only used when the path has a single tile (a guard standing still). */
  face?: MoveDir;
  /** Flickering lantern (>= 3): dark for the last 2 turns of every `flicker`-turn cycle. */
  flicker?: number;
};

export type LevelDef = {
  id: string;
  name: string;
  friends: string[]; // names, in pen order (top-left to bottom-right)
  map: string[]; // rows of tile chars (Z = sleeping dog, C = scarecrow)
  guards: GuardDef[];
  par?: number; // filled in by the solver
  twist?: Twist;
  /** Pen index of the friend who sneezes (sneeze twist). */
  sneezer?: number;
  /** She sneezes on every turn number divisible by this (default 4). */
  sneezeEvery?: number;
};

export type Level = LevelDef & {
  rows: number;
  cols: number;
  start: RC;
  exit: RC;
  pens: RC[];
  /** Sleeping dogs (fixed). */
  sleepers: RC[];
  /** Scarecrow start positions (they move: see State.crows). */
  crows: RC[];
};

export type State = {
  b: RC; // Bessie
  line: RC[]; // followers, front first
  order: number[]; // pen index for each follower in `line`
  freed: boolean[];
  t: number; // turn counter
  crows: RC[]; // scarecrow positions
};

export type Caught = {
  by: GuardKind | 'bump' | 'sleeper' | 'sneeze';
  /** Guard index; for 'sleeper' the index into Level.sleepers. */
  guard: number;
  cow: number; // 0 = Bessie, 1.. = followers
};

export type StepResult =
  | { invalid: true }
  | {
      invalid: false;
      state: State;
      caught: Caught | null;
      won: boolean;
      freedNow: number; // pen index freed this turn, or -1
      pushed: number; // scarecrow index pushed this turn, or -1
    };
