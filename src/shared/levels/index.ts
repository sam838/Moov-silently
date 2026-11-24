// Level pool access + runtime validation of level JSON (also used for player-made farms later).
import poolJson from './pool.json';
import generatedJson from './generated.json';
import cardboardJson from './cardboard.json';
import scheduleJson from './schedule.json';
import bellsJson from './bells.json';
import type { GuardDef, LevelDef, MoveDir, RC, Twist } from '../types';

const TILE_CHARS = new Set(['.', 'T', 'K', 'H', '#', 'S', 'P', 'E', 'Z', 'C', 'G', 'M']);
const TWISTS: readonly Twist[] = ['none', 'sleeper', 'flicker', 'sneeze', 'scarecrow', 'goat', 'cardboard'];
const MOVE_DIRS: readonly MoveDir[] = ['up', 'down', 'left', 'right'];

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function parseRC(v: unknown): RC {
  if (!Array.isArray(v) || v.length !== 2) throw new Error('bad [row,col]');
  const [r, c] = v;
  if (!Number.isInteger(r) || !Number.isInteger(c)) throw new Error('bad [row,col]');
  return [Number(r), Number(c)];
}

function parseGuard(v: unknown): GuardDef {
  if (!isObj(v)) throw new Error('bad guard');
  const kind = v.kind;
  if (kind !== 'farmer' && kind !== 'dog') throw new Error('bad guard kind');
  const range = v.range;
  if (typeof range !== 'number' || !Number.isInteger(range) || range < 0 || range > 9) {
    throw new Error('bad guard range');
  }
  if (!Array.isArray(v.path) || v.path.length === 0) throw new Error('bad guard path');
  const path = v.path.map(parseRC);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (!a || !b || Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) !== 1) {
      throw new Error('guard path must move one tile at a time');
    }
  }
  const g: GuardDef = { kind, range, path };
  const face = MOVE_DIRS.find((d) => d === v.face);
  if (face) g.face = face;
  if (typeof v.flicker === 'number' && Number.isInteger(v.flicker) && v.flicker >= 3) g.flicker = v.flicker;
  return g;
}

/** Validate unknown JSON into a LevelDef. Throws on anything malformed. */
export function parseLevelDef(v: unknown): LevelDef {
  if (!isObj(v)) throw new Error('level must be an object');
  const { id, name } = v;
  if (typeof id !== 'string' || typeof name !== 'string') throw new Error('level needs id and name');
  if (!Array.isArray(v.map) || v.map.length < 3) throw new Error('bad map');
  const map = v.map.map((row) => {
    if (typeof row !== 'string') throw new Error('map rows must be strings');
    for (const ch of row) if (!TILE_CHARS.has(ch)) throw new Error(`bad tile '${ch}'`);
    return row;
  });
  const cols = map[0]?.length ?? 0;
  if (map.some((r) => r.length !== cols)) throw new Error('map rows must have equal length');
  const all = map.join('');
  const count = (ch: string) => [...all].filter((c) => c === ch).length;
  if (count('S') !== 1 || count('E') !== 1) throw new Error('map needs exactly one S and one E');
  const friends = Array.isArray(v.friends) ? v.friends.map(String) : [];
  if (friends.length !== count('P')) throw new Error('one friend name per pen');
  if (!Array.isArray(v.guards)) throw new Error('bad guards');
  const guards = v.guards.map(parseGuard);
  const def: LevelDef = { id, name, friends, map, guards };
  if (typeof v.par === 'number') def.par = v.par;
  const twist = TWISTS.find((t) => t === v.twist);
  if (twist) def.twist = twist;
  if (typeof v.sneezer === 'number') {
    if (!Number.isInteger(v.sneezer) || v.sneezer < 0 || v.sneezer >= friends.length) throw new Error('bad sneezer');
    def.sneezer = v.sneezer;
  }
  if (typeof v.sneezeEvery === 'number' && Number.isInteger(v.sneezeEvery) && v.sneezeEvery >= 2) {
    def.sneezeEvery = v.sneezeEvery;
  }
  if (typeof v.bales === 'number') {
    if (!Number.isInteger(v.bales) || v.bales < 0 || v.bales > 5) throw new Error('bad bales');
    if (v.bales > 0) def.bales = v.bales;
  }
  if (v.bell !== undefined) {
    const bell = parseRC(v.bell);
    const ch = map[bell[0]]?.[bell[1]];
    if (ch !== '.' && ch !== 'T' && ch !== 'K') throw new Error('the golden bell must sit on open ground');
    def.bell = bell;
  }
  return def;
}

/** Tonight's golden cowbells, by level id (written by tools/place-bells.ts). */
const BELLS: ReadonlyMap<string, unknown> = new Map(Object.entries(bellsJson));

/** Hand-made levels (pool.json) + solver-checked generated levels (generated.json, cardboard.json), with bells. */
export const POOL: readonly LevelDef[] = [...poolJson, ...generatedJson, ...cardboardJson].map((raw) => {
  const def = parseLevelDef(raw);
  const bell = BELLS.get(def.id);
  return bell === undefined ? def : parseLevelDef({ ...def, bell });
});

/** Night N (1-based) plays SCHEDULE[N-1]: [easy, medium, hard]. Written by tools/generate-levels.ts. */
export const SCHEDULE: readonly (readonly [string, string, string])[] = scheduleJson.map((ids) => {
  const [a, b, c] = ids;
  if (!a || !b || !c || ids.length !== 3) throw new Error('each night needs exactly 3 level ids');
  for (const id of ids) if (!POOL.some((l) => l.id === id)) throw new Error(`schedule references unknown level ${id}`);
  return [a, b, c];
});

export function levelById(id: string): LevelDef | undefined {
  return POOL.find((l) => l.id === id);
}
