// The daily bonus: one golden cowbell a night, on one of its three stages.
// The bell sits off the best route, ideally somewhere a lantern sweeps, so taking it is a real choice:
// a few extra moves (and some nerve) for the bell, or the clean par run. Every placement is solver-checked:
// a winning route through the bell must exist, and must cost 2-6 moves more than par.
// Writes src/shared/levels/bells.json ({ levelId: [row, col] }). Run after generate-levels / make-cardboard.
// Usage: npx tsx tools/place-bells.ts
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { POOL, SCHEDULE } from '../src/shared/levels/index';
import { guardPeriod, initState, litTiles, makeLevel, manhattan, step, wakeTiles } from '../src/shared/logic';
import { search, solve } from '../src/shared/solver';
import type { LevelDef, RC } from '../src/shared/types';

const OUT = fileURLToPath(new URL('../src/shared/levels/bells.json', import.meta.url));
const MAX_STATES = 1_500_000;
const CANDIDATES = 12;

type Spot = { at: RC; detour: number; lit: boolean; score: number };

/** Every tile Bessie stands on along the par route. */
function routeTiles(def: LevelDef): RC[] | null {
  const L = makeLevel(def);
  const sol = solve(L);
  if (!sol) return null;
  let s = initState(L);
  const out: RC[] = [s.b];
  for (const m of sol.moves) {
    const r = step(L, s, m);
    if (r.invalid) return null;
    s = r.state;
    out.push(s.b);
  }
  return out;
}

function bestSpot(base: LevelDef, tier: number): Spot | null {
  const { bell: _old, ...def } = base;
  const par = def.par ?? solve(makeLevel(def))?.moves.length;
  const route = routeTiles(def);
  if (!par || !route) return null;
  const L = makeLevel(def);
  const wake = wakeTiles(L);
  const patrol = new Set(def.guards.flatMap((g) => g.path.map(([r, c]) => `${r},${c}`)));
  const period = def.guards.reduce((p, g) => Math.max(p, guardPeriod(g)), 1);
  const everLit = new Set<string>();
  for (let t = 0; t < period; t++) for (const k of litTiles(L, t)) everLit.add(k);

  const open: { at: RC; dist: number; lit: boolean }[] = [];
  def.map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const k = `${r},${c}`;
      // Plain ground only (the original map, so scarecrow/goat start tiles are out), off every patrol.
      if (ch !== '.' && ch !== 'T' && ch !== 'K') return;
      if (patrol.has(k) || wake.has(k)) return;
      const dist = Math.min(...route.map((p) => manhattan(p, [r, c])));
      if (dist < 1 || dist > 3) return;
      open.push({ at: [r, c], dist, lit: everLit.has(k) });
    })
  );
  // Most interesting first: in a lantern's sweep, a couple of tiles off the route.
  open.sort((a, b) => Number(b.lit) - Number(a.lit) || Math.abs(a.dist - 2) - Math.abs(b.dist - 2));

  const [lo, hi] = tier === 1 ? [2, 4] : [2, 6];
  let best: Spot | null = null;
  for (const o of open.slice(0, CANDIDATES)) {
    const res = search(makeLevel({ ...def, bell: o.at }), MAX_STATES, true);
    if (!res || res === 'too-big') continue;
    const detour = res.moves.length - par;
    if (detour < lo || detour > hi) continue;
    const score = (o.lit ? 10 : 0) - Math.abs(detour - (tier === 1 ? 2 : 4));
    if (!best || score > best.score) best = { at: o.at, detour, lit: o.lit, score };
  }
  return best;
}

const bells: Record<string, RC> = {};
SCHEDULE.forEach((ids, i) => {
  const night = i + 1;
  // Rotate which stage carries the bell so it isn't always the same one.
  const order = [0, 1, 2].map((k) => (night + k) % 3);
  for (const stage of order) {
    const id = ids[stage];
    const def = POOL.find((l) => l.id === id);
    if (!id || !def) continue;
    const spot = bestSpot(def, stage + 1);
    if (!spot) continue;
    bells[id] = spot.at;
    console.log(`✓ night ${night} stage ${stage + 1} (${id}): bell at ${spot.at.join(',')}, +${spot.detour} moves${spot.lit ? ', in the light' : ''}`);
    return;
  }
  console.log(`  night ${night}: no good bell spot`);
});

const json = JSON.stringify(bells, null, 2).replace(/\[\s+(-?\d+),\s+(-?\d+)\s+\]/g, '[$1, $2]') + '\n';
writeFileSync(OUT, json);
console.log(`Wrote ${Object.keys(bells).length} golden bells for ${SCHEDULE.length} nights.`);
