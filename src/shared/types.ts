export type Dir = 'up' | 'down' | 'left' | 'right' | 'wait';
export type MoveDir = Exclude<Dir, 'wait'>;
export type RC = [number, number]; // [row, col]

export type GuardKind = 'farmer' | 'dog';

export type GuardDef = {
  kind: GuardKind;
  path: RC[];
  range: number;
  /** Only used when the path has a single tile (a guard standing still). */
  face?: MoveDir;
};

export type LevelDef = {
  id: string;
  name: string;
  friends: string[]; // names, in pen order (top-left to bottom-right)
  map: string[]; // rows of tile chars
  guards: GuardDef[];
  par?: number; // filled in by the solver
};

export type Level = LevelDef & {
  rows: number;
  cols: number;
  start: RC;
  exit: RC;
  pens: RC[];
};

export type State = {
  b: RC; // Bessie
  line: RC[]; // followers, front first
  order: number[]; // pen index for each follower in `line`
  freed: boolean[];
  t: number; // turn counter
};

export type Caught = {
  by: GuardKind | 'bump';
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
    };
