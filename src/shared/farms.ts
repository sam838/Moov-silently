// Player-made farms: the limits, the preset names, and one validity check shared by the editor
// (to explain problems) and the server (to refuse anything else). See MOO-VE-QUIETLY.md "Player farms".
import { DIRS } from './logic';
import type { GuardDef, GuardKind, LevelDef, MoveDir, Place, RC } from './types';

export const FARM_ROWS = 9;
export const FARM_COLS = 7;
export const MAX_PENS = 2;
export const MAX_GUARDS = 3;
export const MAX_PATH = 8;
/** Lantern reach per guard kind (fixed, like the daily farms). */
export const GUARD_RANGE: Record<GuardKind, number> = { farmer: 3, dog: 2 };
/** Farms one player can publish per UTC day. */
export const FARMS_PER_DAY = 5;
/** The solver gives up after this many states (the creator's own route then sets par). */
export const FARM_SOLVE_LIMIT = 400_000;

/** Tiles a player can paint. Twists (scarecrows, sleeping dogs, the Goat) stay hand-made for now. */
export const FARM_TILES = ['.', 'T', 'H', '#', 'P', 'S', 'E'] as const;
export type FarmTile = (typeof FARM_TILES)[number];
const WALKABLE = new Set(['.', 'T']);

// No free text anywhere: names come from these lists, so there is nothing to moderate.
export const FARM_ADJECTIVES = [
  'Sleepy', 'Moonlit', 'Sneaky', 'Quiet', 'Muddy', 'Windy', 'Foggy', 'Cozy', 'Crooked', 'Dusty',
  'Starry', 'Hidden', 'Rickety', 'Lazy', 'Whispering', 'Golden', 'Clover', 'Snoozy', 'Tiptoe', 'Velvet',
] as const;
export const FARM_NOUNS = [
  'Acres', 'Meadow', 'Hollow', 'Pasture', 'Paddock', 'Ranch', 'Orchard', 'Barnyard', 'Gulch', 'Hill',
  'Creek', 'Fields', 'Corner', 'Lane', 'Ridge', 'Valley', 'Homestead', 'Patch', 'Bend', 'Flats',
] as const;
export const FARM_FRIENDS = [
  'Daisy', 'Clover', 'Rosie', 'Mabel', 'Hazel', 'Pudding', 'Pearl', 'Ginger', 'Waffles', 'Moonpie',
  'Snickers', 'Truffle', 'Juniper', 'Poppy', 'Sprout', 'Bramble', 'Fern', 'Buttercup', 'Peaches', 'Penny',
  'Lulu', 'Marigold', 'Bluebell', 'Nutmeg', 'Pickles', 'Biscuit', 'Toffee', 'Dolly', 'Maple', 'Olive',
] as const;

const pickFrom = <T>(list: readonly T[], rnd: () => number): T => list[Math.floor(rnd() * list.length) % list.length] ?? list[0]!;
export const randomFarmName = (rnd: () => number = Math.random): string =>
  `${pickFrom(FARM_ADJECTIVES, rnd)} ${pickFrom(FARM_NOUNS, rnd)}`;
export const randomFriend = (taken: readonly string[], rnd: () => number = Math.random): string => {
  const free = FARM_FRIENDS.filter((n) => !taken.includes(n));
  return pickFrom(free.length ? free : FARM_FRIENDS, rnd);
};

/** What the editor sends and the server stores. */
export type FarmDraft = {
  name: string;
  place: Place;
  map: string[];
  guards: GuardDef[];
  /** One preset name per pen, in reading order (top-left to bottom-right). */
  friends: string[];
};

/** A published farm, as stored and sent to players. */
export type FarmInfo = FarmDraft & {
  id: string;
  author: string;
  par: number;
  createdAt: number;
  postId: string | null;
};

/** A fresh farm to start editing from: Bessie at the bottom, the gate at the top, one pen, one farmer. */
export function blankFarm(rnd: () => number = Math.random): FarmDraft {
  const map = [
    '###E###',
    '.......',
    '.......',
    '...P...',
    '.......',
    '.......',
    '.......',
    '.......',
    '...S...',
  ];
  return {
    name: randomFarmName(rnd),
    place: 'farm',
    map,
    guards: [{ kind: 'farmer', range: GUARD_RANGE.farmer, path: [[5, 0], [5, 1], [5, 2]] }],
    friends: [randomFriend([], rnd)],
  };
}

export const penCount = (map: readonly string[]): number => map.join('').split('P').length - 1;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isRC = (v: unknown): v is RC =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isInteger(n));
const isMoveDir = (v: unknown): v is MoveDir => typeof v === 'string' && v in DIRS;
const isPlace = (v: unknown): v is Place => v === 'farm' || v === 'desert';
const isKind = (v: unknown): v is GuardKind => v === 'farmer' || v === 'dog';
const inList = (list: readonly string[], v: string) => list.includes(v);

/**
 * Parses untrusted input into a FarmDraft, or explains (in plain words, for the editor) what's wrong.
 * Solvability is checked separately (the creator must beat it; the solver sets par).
 */
export function parseFarm(input: unknown): { ok: true; farm: FarmDraft } | { ok: false; problem: string } {
  const bad = (problem: string) => ({ ok: false as const, problem });
  if (!isRecord(input)) return bad('Not a farm.');
  const { name, place, map, guards, friends } = input;

  if (typeof name !== 'string') return bad('The farm needs a name.');
  const [adj, noun, ...rest] = name.split(' ');
  if (!adj || !noun || rest.length || !inList(FARM_ADJECTIVES, adj) || !inList(FARM_NOUNS, noun)) return bad('Pick a farm name from the list.');
  if (!isPlace(place)) return bad('Pick a place.');

  if (!Array.isArray(map) || map.length !== FARM_ROWS) return bad('The farm has the wrong size.');
  const rows: string[] = [];
  for (const row of map) {
    if (typeof row !== 'string' || row.length !== FARM_COLS) return bad('The farm has the wrong size.');
    if (![...row].every((ch) => inList(FARM_TILES, ch))) return bad('The farm has an unknown tile.');
    rows.push(row);
  }
  const all = rows.join('');
  const count = (ch: string) => all.split(ch).length - 1;
  if (count('S') !== 1) return bad('Place Bessie (the start) once.');
  if (count('E') !== 1) return bad('Place the gate (the way out) once.');
  const pens = count('P');
  if (pens < 1) return bad('Add a pen with a friend to rescue.');
  if (pens > MAX_PENS) return bad(`At most ${MAX_PENS} pens.`);

  if (!Array.isArray(friends) || friends.length !== pens) return bad('Every pen needs a friend.');
  const names: string[] = [];
  for (const f of friends) {
    if (typeof f !== 'string' || !inList(FARM_FRIENDS, f) || names.includes(f)) return bad('Pick friend names from the list.');
    names.push(f);
  }

  if (!Array.isArray(guards) || guards.length < 1) return bad('Add a farmer or a dog to sneak past.');
  if (guards.length > MAX_GUARDS) return bad(`At most ${MAX_GUARDS} guards.`);
  const outGuards: GuardDef[] = [];
  for (const g of guards) {
    const one = parseGuard(g, rows);
    if (!one.ok) return bad(one.problem);
    outGuards.push(one.guard);
  }
  return { ok: true, farm: { name, place, map: rows, guards: outGuards, friends: names } };
}

/** One guard: a farmer or dog walking 1..MAX_PATH connected, open tiles (no tile twice). */
export function parseGuard(g: unknown, rows: readonly string[]): { ok: true; guard: GuardDef } | { ok: false; problem: string } {
  const bad = (problem: string) => ({ ok: false as const, problem });
  if (!isRecord(g) || !isKind(g.kind)) return bad('A guard is broken. Erase it and draw it again.');
  const kind = g.kind;
  const who = kind === 'farmer' ? 'A farmer' : 'A dog';
  if (!Array.isArray(g.path) || g.path.length < 1 || g.path.length > MAX_PATH) return bad(`${who}'s walk must be 1 to ${MAX_PATH} tiles.`);
  const path: RC[] = [];
  for (const p of g.path) {
    if (!isRC(p)) return bad('A guard is broken. Erase it and draw it again.');
    const [r, c] = p;
    const ch = rows[r]?.[c];
    if (ch === undefined || !WALKABLE.has(ch)) return bad(`${who} walks on a tile that isn't open grass.`);
    const prev = path[path.length - 1];
    if (prev && Math.abs(prev[0] - r) + Math.abs(prev[1] - c) !== 1) return bad(`${who}'s walk has a gap.`);
    if (path.some((q) => q[0] === r && q[1] === c)) return bad(`${who}'s walk crosses itself.`);
    path.push([r, c]);
  }
  const guard: GuardDef = { kind, range: GUARD_RANGE[kind], path };
  if (path.length === 1) guard.face = isMoveDir(g.face) ? g.face : 'down';
  return { ok: true, guard };
}

/** The playable level for a farm (par is filled in by the caller). */
export function farmLevel(farm: FarmDraft, id: string, par?: number): LevelDef {
  return { id: `farm-${id}`, name: farm.name, friends: farm.friends, map: farm.map, guards: farm.guards, ...(par !== undefined ? { par } : {}) };
}
