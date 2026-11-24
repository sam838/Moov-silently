// Solves every level in pool.json and generated.json, writes the solver's par back, fails if any level is unsolvable.
// Usage: npx tsx tools/validate-levels.ts [--check]   (--check: don't write, fail if a par is wrong)
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { makeLevel, replay } from '../src/shared/logic';
import { parseLevelDef } from '../src/shared/levels/index';
import { solve } from '../src/shared/solver';

const checkOnly = process.argv.includes('--check');
let failed = false;
const ids = new Set<string>();
let total = 0;

for (const file of ['pool.json', 'generated.json', 'cardboard.json']) {
  const poolPath = fileURLToPath(
    new URL(`../src/shared/levels/${file}`, import.meta.url)
  );
  const raw: unknown = JSON.parse(readFileSync(poolPath, 'utf8'));
  if (!Array.isArray(raw)) throw new Error(`${file} must be an array`);
  const out: unknown[] = [];
  console.log(`— ${file}`);

  for (const entry of raw) {
    let def;
    try {
      def = parseLevelDef(entry);
    } catch (e) {
      console.error(
        `✗ invalid level ${JSON.stringify(entry).slice(0, 60)}: ${String(e)}`
      );
      failed = true;
      out.push(entry);
      continue;
    }
    if (ids.has(def.id)) {
      console.error(`✗ duplicate id ${def.id}`);
      failed = true;
    }
    ids.add(def.id);
    const L = makeLevel(def);
    const t0 = Date.now();
    const res = solve(L);
    const ms = Date.now() - t0;
    if (!res) {
      console.error(`✗ ${def.id} "${def.name}" is UNSOLVABLE`);
      failed = true;
      out.push(entry);
      continue;
    }
    const par = res.moves.length;
    const check = replay(L, res.moves);
    if (!check.won || check.moves !== par) {
      console.error(`✗ ${def.id}: solver route failed replay`);
      failed = true;
    }
    const waits = res.moves.filter((m) => m === 'wait').length;
    const note =
      def.par !== undefined && def.par !== par ? ` (was ${def.par})` : '';
    if (checkOnly && def.par !== par) failed = true;
    console.log(
      `${note ? '!' : '✓'} ${def.id.padEnd(10)} par ${String(par).padStart(2)}${note}  waits ${waits}  states ${res.explored}  ${ms}ms  ${res.moves.map((m) => m[0]).join('')}`
    );
    out.push({ ...(entry as object), par });
  }

  if (!checkOnly) {
    // Keep the file compact: one level per block, short arrays on one line.
    const json = JSON.stringify(out, null, 2).replace(
      /\[\s+(-?\d+),\s+(-?\d+)\s+\]/g,
      '[$1, $2]'
    );
    writeFileSync(poolPath, json + '\n');
  }
  total += out.length;
}
if (failed) {
  console.error('Level validation FAILED');
  process.exit(1);
}
console.log(`All ${total} levels OK`);
