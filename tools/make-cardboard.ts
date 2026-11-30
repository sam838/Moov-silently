// Cardboard-grass nights (the "troll" twist): turns each Friday's three levels into cardboard versions.
// Some real tall grass (T) becomes the farmer's painted cutout (K): it looks like a hiding spot and isn't.
// A version is kept only if the solver proves it can still be beaten AND the fake grass matters (the best
// route that relied on that grass no longer works, so par goes up). Writes levels/cardboard.json and points
// the schedule's Fridays at them. Run after generate-levels.
// Usage: npx tsx tools/make-cardboard.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SCHEDULE_EPOCH_UTC } from '../src/shared/daily';
import { parseLevelDef } from '../src/shared/levels/index';
import { makeLevel } from '../src/shared/logic';
import { solve } from '../src/shared/solver';
import type { LevelDef } from '../src/shared/types';

const DAY_MS = 86_400_000;
const file = (f: string) => fileURLToPath(new URL(`../src/shared/levels/${f}`, import.meta.url));
const readJson = (f: string): unknown => JSON.parse(readFileSync(file(f), 'utf8'));
const asArray = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

const pool = [...asArray(readJson('pool.json')), ...asArray(readJson('generated.json'))].map(parseLevelDef);
const schedule = asArray(readJson('schedule.json')).map((ids) => asArray(ids).map(String));

const NAMES = ['Paper Meadow', 'Painted Trap', 'Flat Grass', 'Arts and Crafts', 'Too Good to Be Grass', 'Cardboard Country', 'Prop Department', 'Glue and Glitter', 'Nice Try, Farmer', 'Stage Scenery', 'Fake Meadow', 'Two-Dimensional'];
let nameIdx = 0;

/** The level with its own twist taken out (cardboard nights carry only the cardboard twist). */
function plain(def: LevelDef): LevelDef {
  const { sneezer: _s, sneezeEvery: _e, ...rest } = def;
  return {
    ...rest,
    twist: 'none',
    map: def.map.map((r) => r.replace(/[ZC]/g, '.')),
    guards: def.guards.map(({ flicker: _f, ...g }) => g),
  };
}

const setTile = (map: string[], r: number, c: number, ch: string) =>
  map.map((row, i) => (i === r ? row.slice(0, c) + ch + row.slice(c + 1) : row));

type Pick = { def: LevelDef; par: number; impact: number };

/** Best cardboard version of a level: `count` grass tiles turned to cardboard, impact as wanted. */
function cardboardify(base: LevelDef, count: 1 | 2, tier: number): Pick | null {
  const basePar = solve(makeLevel(base))?.moves.length;
  if (!basePar) return null;
  const grass: [number, number][] = [];
  base.map.forEach((row, r) => [...row].forEach((ch, c) => ch === 'T' && grass.push([r, c])));
  if (grass.length < count + 1) return null; // keep some real grass for contrast
  const tryMap = (cells: [number, number][]): Pick | null => {
    let map = base.map;
    for (const [r, c] of cells) map = setTile(map, r, c, 'K');
    const def: LevelDef = { ...base, map, twist: 'cardboard' };
    const sol = solve(makeLevel(def));
    if (!sol) return null;
    const impact = sol.moves.length - basePar;
    return impact >= 1 ? { def, par: sol.moves.length, impact } : null;
  };
  const picks: Pick[] = [];
  if (count === 1) {
    for (const g of grass) {
      const p = tryMap([g]);
      if (p) picks.push(p);
    }
  } else {
    for (let i = 0; i < grass.length; i++)
      for (let j = i + 1; j < grass.length; j++) {
        const a = grass[i];
        const b = grass[j];
        if (!a || !b) continue;
        const p = tryMap([a, b]);
        if (p) picks.push(p);
      }
  }
  if (!picks.length) return null;
  // Stage 1 teaches it (a small, clear detour); later stages want the trap to really cost you.
  picks.sort((x, y) => (tier === 1 ? x.impact - y.impact : y.impact - x.impact));
  const capped = picks.filter((p) => p.par <= (tier === 1 ? 14 : tier === 2 ? 22 : 32));
  return capped[0] ?? picks[0] ?? null;
}

const out: LevelDef[] = [];
let fridays = 0;
schedule.forEach((ids, i) => {
  const night = i + 1;
  if (new Date(SCHEDULE_EPOCH_UTC + (night - 1) * DAY_MS).getUTCDay() !== 5) return;
  fridays++;
  const next: string[] = [];
  ids.forEach((id, k) => {
    const tier = k + 1;
    const own = pool.find((l) => l.id === id);
    const tryLevel = (l: LevelDef) => cardboardify(plain(l), tier === 3 ? 2 : 1, tier) ?? (tier === 3 ? cardboardify(plain(l), 1, tier) : null);
    let src = own;
    let pick = own ? tryLevel(own) : null;
    // No grass in this one where fake grass would matter: borrow the layout of another night's stage of the
    // same tier (with cardboard grass in it, it plays as a different level).
    if (!pick) {
      const others = pool
        .filter((l) => l.id !== id && l.id.endsWith(`-${tier}`) && !l.id.endsWith('-k') && l.id.startsWith('n'))
        .sort((a, b) => Math.abs(parseInt(a.id.slice(1), 10) - night) - Math.abs(parseInt(b.id.slice(1), 10) - night));
      for (const o of others) {
        pick = tryLevel(o);
        if (pick) {
          src = { ...o, friends: own?.friends ?? o.friends, name: own?.name ?? o.name };
          pick = { ...pick, def: { ...pick.def, friends: own?.friends ?? o.friends } };
          break;
        }
      }
    }
    if (!src || !pick) {
      console.log(`  night ${night} stage ${tier}: kept ${id} (no cardboard version)`);
      next.push(id);
      return;
    }
    const newId = `${id}-k`;
    const name = tier === 1 ? src.name : (NAMES[nameIdx++ % NAMES.length] ?? 'Paper Meadow');
    out.push({ ...pick.def, id: newId, name, par: pick.par });
    next.push(newId);
    console.log(`✓ night ${night} stage ${tier}: ${newId} par ${pick.par} (+${pick.impact} from the fake grass) "${name}"`);
  });
  schedule[i] = next;
});

const json = (v: unknown) => JSON.stringify(v, null, 2).replace(/\[\s+(-?\d+),\s+(-?\d+)\s+\]/g, '[$1, $2]') + '\n';
writeFileSync(file('cardboard.json'), json(out));
writeFileSync(file('schedule.json'), json(schedule));
console.log(`Wrote ${out.length} cardboard levels for ${fridays} Fridays.`);
