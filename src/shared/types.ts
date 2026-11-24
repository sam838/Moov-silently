export type MoveDir = 'up' | 'down' | 'left' | 'right';
/** Drop a hay bale on the tile next to Bessie (uses the turn; she stays put). */
export type DropDir = 'hay-up' | 'hay-down' | 'hay-left' | 'hay-right';
export type Dir = MoveDir | 'wait' | DropDir;
export type RC = [number, number]; // [row, col]

export type GuardKind = 'farmer' | 'dog';

/** Where a night takes place. Only changes the look (ground, scenery, sky), never the rules. */
export type Place = 'farm' | 'desert' | 'moon' | 'sea';
export const PLACES: readonly Place[] = ['farm', 'desert', 'moon', 'sea'];
export const isPlace = (v: unknown): v is Place => PLACES.some((p) => p === v);

/** Nightly twist (see MOO-VE-QUIETLY.md §4 "Twists"). */
export type Twist = 'none' | 'sleeper' | 'flicker' | 'sneeze' | 'scarecrow' | 'goat' | 'cardboard';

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
  map: string[]; // rows of tile chars (Z = sleeping dog, C = scarecrow, G = goat hiding in hay, M = hungry goat)
  guards: GuardDef[];
  par?: number; // filled in by the solver
  twist?: Twist;
  /** Pen index of the friend who sneezes (sneeze twist). */
  sneezer?: number;
  /** She sneezes on every turn number divisible by this (default 4). */
  sneezeEvery?: number;
  /** Hay bales Bessie carries and can drop next to her (blocks light and walking). */
  bales?: number;
  /**
   * Tonight's golden cowbell (the daily bonus, on one stage a night): Bessie steps on this tile and still
   * escapes to take it home. Off the best route on purpose, so it costs a few extra moves.
   */
  bell?: RC;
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
  /** The Goat hiding inside a hay bale: pops out when a cow ends a turn next to him. */
  hiders: RC[];
  /** The hungry Goat: eats any dropped bale next to him (2 bites). */
  munchers: RC[];
};

export type State = {
  b: RC; // Bessie
  line: RC[]; // followers, front first
  order: number[]; // pen index for each follower in `line`
  freed: boolean[];
  t: number; // turn counter
  crows: RC[]; // scarecrow positions
  bales: RC[]; // hay bales Bessie dropped
  bites: number[]; // goat bites taken out of each dropped bale
  stock: number; // bales left to drop
  hidden: boolean[]; // per Level.hiders: is the Goat still pretending to be hay?
  gone: RC[]; // bales the Goat ate (only used to blame him for a catch later; not part of the puzzle state)
};

export type Caught = {
  by: GuardKind | 'bump' | 'sleeper' | 'sneeze';
  /** Guard index; for 'sleeper' the index into Level.sleepers. */
  guard: number;
  cow: number; // 0 = Bessie, 1.. = followers
  /** The Goat caused it this turn (popped out of the hay or ate the cover). */
  goat?: boolean;
  /** She was "hiding" in cardboard grass (K): the farmer's painted trap. */
  fake?: boolean;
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
      dropped: RC | null; // where a bale was dropped this turn
      popped: number; // hider index that jumped out of the hay this turn, or -1
      eaten: RC[]; // dropped bales the Goat finished this turn
    };
