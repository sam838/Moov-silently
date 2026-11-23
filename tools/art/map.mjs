// The farm map: board tiles, tall grass, and the scenery around the board.
// Same conventions as models.mjs (16 units = one tile, scenery authored in game orientation).
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
// Seeded random for placing blades/flowers, so a re-run gives the same model.
const seeded = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

// ---------------- board tiles ----------------
// A block of farm soil: top at y = 0, grass lip hanging over the dirt sides.
const SOIL = H({
  grass: '#4f9a52', g2: '#5aa85a', g3: '#468f4a', g4: '#3b7e40', lit: '#72bd66', clover: '#86cf72',
  dirt: '#6b4a2e', dirt2: '#5a3d25', dirt3: '#7d5836', pebble: '#93806a',
  path: '#8f6d49', path2: '#7b5c3b', path3: '#a07d57', hoof: '#5e4329',
});
// Sides: a thick, dark turf mat over plain soil (only its top edge shows above the board rim).
const soilSides = (p) => {
  p.fill(SOIL.g4);
  p.top(1, SOIL.g3);
  const soil = Math.floor(p.h / 2);
  p.bottom(soil, SOIL.dirt2);
  p.row(p.h - soil, SOIL.dirt, 0.5);
};
const grassTop = (p) => {
  p.fill(SOIL.grass);
  for (let i = 0; i < 2; i++) p.blob(4 + p.rnd() * (p.w - 8), 4 + p.rnd() * (p.h - 8), 3 + p.rnd() * 2, 2 + p.rnd() * 2, SOIL.g3);
  for (let gy = 1; gy < p.h - 2; gy += 5) {
    for (let gx = (gy % 2) * 2 + 1; gx < p.w - 1; gx += 5) {
      const x = gx + Math.floor(p.rnd() * 2), y = gy + Math.floor(p.rnd() * 2);
      p.set(x, y, SOIL.g2); p.set(x, y + 1, SOIL.g4); p.set(x + 1, y + 1, SOIL.g2);
    }
  }
  // a few short bright blades and a clover leaf, so neighbouring tiles don't look stamped
  for (let i = 0; i < 6; i++) {
    const x = Math.floor(p.rnd() * p.w), y = Math.floor(p.rnd() * (p.h - 1));
    p.set(x, y, SOIL.lit); p.set(x, y + 1, SOIL.g2);
  }
  const cx = 4 + Math.floor(p.rnd() * (p.w - 8)), cy = 4 + Math.floor(p.rnd() * (p.h - 8));
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0], [0, -1]]) p.set(cx + dx, cy + dy, SOIL.clover);
};
const tile = {
  name: 'tile', seed: 101,
  root: [c('block', [-7.8, -6, -7.8], [15.6, 6, 15.6], (p) => {
    if (p.f === 'up') grassTop(p);
    else if (p.f === 'down') p.fill(SOIL.dirt2);
    else soilSides(p);
  })],
};
// The way out: a trodden dirt path running north-south to the gate, with hoof prints.
const tilePath = {
  name: 'tile_path', seed: 103,
  root: [c('block', [-7.8, -6, -7.8], [15.6, 6, 15.6], (p) => {
    if (p.f === 'down') { p.fill(SOIL.dirt2); return; }
    if (p.side) { soilSides(p); return; }
    p.fill(SOIL.path);
    for (const x of [5, p.w - 6]) p.col(x, SOIL.path2, 0.7); // two worn wheel ruts
    for (const [x, y] of [[12, 3], [20, 9], [7, 17], [22, 24], [14, 27]]) { p.set(x, y, SOIL.pebble); p.set(x + 1, y, SOIL.path3); }
    for (const x of [0, 1, p.w - 2, p.w - 1]) p.col(x, SOIL.grass, x === 0 || x === p.w - 1 ? 1 : 0.6);
    for (const x of [2, p.w - 3]) p.col(x, SOIL.g4, 0.25);
    const hoof = (x, y) => { p.rect(x, y, 1, 2, SOIL.hoof); p.rect(x + 2, y, 1, 2, SOIL.hoof); };
    hoof(9, 5); hoof(17, 13); hoof(10, 21);
  })],
};

// ---------------- tall grass (hiding spots) ----------------
// A clump of blades over one tile. Shared with the desert (dry sage) via its palette.
export function grassClump(name, pal, seed = 77, hMin = 7, hRange = 4.5) {
  const blade = (seedHead) => (p) => {
    if (p.f === 'down') { p.fill(pal.root); return; }
    if (p.f === 'up') { p.fill(seedHead ? pal.seed : pal.tip); return; }
    p.fill(pal.mid);
    p.col(0, pal.light, 0.7);
    const third = Math.ceil(p.h / 3);
    p.bottom(third, pal.dark, 0.8);
    p.bottom(2, pal.root);
    if (seedHead) { p.top(3, pal.seed); p.row(1, pal.seedDark, 0.5); }
    else p.top(1, pal.tip);
  };
  const rnd = seeded(seed);
  const blades = [];
  for (let i = 0; i < 26; i++) {
    // spread over the tile, a little denser in the middle
    const a = rnd() * Math.PI * 2, r = 6.5 * Math.sqrt(rnd());
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const h = hMin + rnd() * hRange;
    const seedHead = i % 9 === 4;
    blades.push(c(`blade_${i}`, [x - 0.5, 0, z - 0.5], [1, h, 1], blade(seedHead), {
      rot: [(rnd() - 0.5) * 30, Math.round(rnd() * 90), (rnd() - 0.5) * 30],
      origin: [x, 0, z],
    }));
  }
  return { name, seed: seed + 2, root: blades };
}
const tallgrass = grassClump('tallgrass', H({ root: '#1f4d27', dark: '#2c6a33', mid: '#3e8c42', light: '#4f9a4a', tip: '#4a8f45', seed: '#d8c47a', seedDark: '#b9a25a' }));

// ---------------- scenery ----------------
// Little grass tufts scattered over the meadow around the board.
const TF = H({ dark: '#23472c', mid: '#2f5c38', light: '#3d7046' });
const tuft = {
  name: 'tuft', seed: 81,
  root: [[-1.5, -0.5, 3, 15], [0, 0.5, 4, -10], [1.25, -0.25, 2.5, 25], [-0.5, 1.25, 3.25, -30], [0.75, -1.5, 2.75, 5]].map(([x, z, h, tilt], i) =>
    c(`blade_${i}`, [x - 0.375, 0, z - 0.375], [0.75, h, 0.75], (p) => {
      p.fill(TF.mid); p.bottom(2, TF.dark); p.top(1, TF.light);
    }, { rot: [0, 0, tilt], origin: [x, 0, z] })),
};

const BU = H({ leaf: '#2f6a3f', dark: '#22512f', light: '#3d7f4c', lighter: '#4f9458', berry: '#c0392b', berryLit: '#e0574a' });
const bushLeaves = (berries) => (p) => {
  if (p.f === 'down') { p.fill(BU.dark); return; }
  p.fill(BU.leaf);
  // leaf clusters: a lit leaf with a shadow under it, on a staggered grid
  for (let y = 1; y < p.h - 1; y += 3) for (let x = (y % 2) * 2; x < p.w - 1; x += 4) { p.set(x, y, BU.lighter); p.set(x + 1, y, BU.light); p.set(x, y + 1, BU.dark); }
  if (p.side) { p.top(1, BU.light); p.bottom(1, BU.dark); }
  for (let i = 0; i < berries; i++) {
    const x = Math.floor(p.rnd() * (p.w - 1)), y = Math.floor(p.rnd() * (p.h - 1));
    p.set(x, y, BU.berry); p.set(x + 1, y, BU.berry); p.set(x, y + 1, BU.berry); p.set(x + 1, y + 1, BU.berryLit);
  }
};
const bush = {
  name: 'bush', seed: 83,
  root: [
    c('middle', [-4, 0, -3.5], [8, 6, 7], bushLeaves(2)),
    c('left', [-6.5, 0, -2.5], [4, 4.5, 5], bushLeaves(1), { rot: [0, 15, 0] }),
    c('right', [2.5, 0, -2], [4.5, 4, 4.5], bushLeaves(1), { rot: [0, -20, 0] }),
    c('top', [-2.5, 6, -2], [5, 2, 4], bushLeaves(0)),
  ],
};

const RK = H({ stone: '#7d7f86', dark: '#62646b', light: '#9a9ca3', moss: '#4f7a3f', mossDark: '#3d6232' });
const stone = (p) => {
  p.fill(RK.stone);
  // one crack and a lit top edge: rock, not static
  let cx = Math.floor(p.w * 0.6), cy = 0;
  while (cy < p.h) { p.set(cx, cy, RK.dark); cx += p.rnd() < 0.5 ? 0 : p.rnd() < 0.5 ? 1 : -1; cy++; }
  if (p.f === 'up') p.blob(p.w * 0.35, p.h * 0.4, p.w * 0.3, p.h * 0.3, RK.moss);
  if (p.side) { p.top(1, RK.light, 0.6); p.bottom(1, RK.dark); p.top(1, RK.moss, 0.3); }
};
const rock = {
  name: 'rock', seed: 85,
  root: [
    c('big', [-3.5, 0, -2.5], [7, 3.5, 5], stone, { rot: [0, 12, 0] }),
    c('cap', [-2.5, 3.5, -1.75], [5, 1.25, 3.5], stone, { rot: [0, 12, 0], origin: [0, 0, 0] }),
    c('pebble', [3.75, 0, 1], [2.5, 1.5, 2], stone, { rot: [0, -25, 0] }),
  ],
};

const ST = H({ bark: '#4a3324', barkDark: '#3a281c', ring: '#b08a5a', ringDark: '#8c6a42', core: '#6b4a2e', axe: '#5e3f26', blade: '#9aa3ad', bladeLit: '#c3cad2' });
const stump = {
  name: 'stump', seed: 87,
  root: [
    c('stump', [-3, 0, -3], [6, 4, 6], (p) => {
      if (p.f === 'up') {
        p.fill(ST.ring);
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
          const ring = Math.max(Math.abs(x - 5.5), Math.abs(y - 5.5));
          if (ring === 4.5 || ring === 2.5) p.set(x, y, ST.ringDark);
        }
        p.rect(5, 5, 2, 2, ST.core);
        return;
      }
      p.fill(ST.bark);
      if (p.side) { for (let x = 1; x < p.w; x += 3) p.col(x, ST.barkDark, 0.7); }
    }),
    c('root_l', [-4.5, 0, -1], [2, 1.5, 2], (p) => { p.fill(ST.bark); p.bevel(null, ST.barkDark); }),
    c('root_r', [2.5, 0, 0], [2, 1, 2.5], (p) => { p.fill(ST.bark); p.bevel(null, ST.barkDark); }),
    // an axe left stuck in the top
    c('handle', [-0.25, 4, 0.5], [0.5, 5, 0.5], (p) => p.grain(ST.axe, ST.barkDark, ST.ringDark), { rot: [0, 0, -25], origin: [0, 4, 0.75] }),
    c('head', [-0.4, 3.5, -0.5], [0.8, 1.5, 2.5], (p) => { p.fill(ST.blade); p.top(1, ST.bladeLit); }, { rot: [0, 0, -25], origin: [0, 4, 0.75] }),
  ],
};

const FL = H({ stem: '#3f8a46', leaf: '#4f9a52', daisy: '#f3efe0', daisyShade: '#d9d3c0', eye: '#e8c547', pink: '#e58fb0', pinkDark: '#c86f92', blue: '#7fa8e0', blueDark: '#5d86c2' });
const flowers = (() => {
  const rnd = seeded(89);
  const kinds = [[FL.daisy, FL.daisyShade, FL.eye], [FL.pink, FL.pinkDark, FL.eye], [FL.blue, FL.blueDark, FL.daisy], [FL.daisy, FL.daisyShade, FL.eye]];
  const parts = [];
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2, r = 4.5 * Math.sqrt(rnd());
    const x = Math.cos(a) * r, z = Math.sin(a) * r, h = 2 + rnd() * 2.5;
    const [petal, shade, eye] = kinds[i % kinds.length];
    parts.push(
      c(`stem_${i}`, [x - 0.25, 0, z - 0.25], [0.5, h, 0.5], (p) => p.fill(FL.stem)),
      c(`flower_${i}`, [x - 1, h, z - 1], [2, 0.75, 2], (p) => {
        p.fill(petal);
        if (p.f === 'up') { p.set(0, 0, shade); p.set(p.w - 1, p.h - 1, shade); p.rect(1, 1, 2, 2, eye); }
        if (p.side) p.bottom(1, shade);
      }, { rot: [0, Math.round(rnd() * 45), 0], origin: [x, h, z] }),
    );
  }
  parts.push(c('leaves', [-2, 0, -1.5], [4, 0.5, 3], (p) => { p.fill(FL.leaf); p.noise([FL.stem], 0.4); }, { rot: [0, 30, 0] }));
  return { name: 'flowers', seed: 91, root: parts };
})();

// Grain silo that stands beside the barn: an eight-sided tin can with a dome, bands and a ladder.
const SI = H({ tin: '#8f9aa6', dark: '#6f7a86', light: '#b3bcc6', rust: '#8a5a3a', roof: '#5f6b78', roofLight: '#7b8794', ladder: '#3e454d', base: '#6e6a63', baseDark: '#57534d' });
const tin = (p) => {
  p.fill(p.f === 'down' ? SI.dark : SI.tin);
  if (!p.side) return;
  for (let y = 3; y < p.h; y += 6) p.row(y, SI.dark);
  p.col(0, SI.light); p.col(1, SI.light, 0.4);
  p.noise([SI.rust], 0.015);
  p.bottom(2, SI.rust, 0.35);
};
const dome = (p) => { p.fill(SI.roof); p.noise([SI.roofLight], 0.2); if (p.side) p.bottom(1, SI.dark); };
const silo = {
  name: 'silo', px: 1, seed: 93,
  root: [
    c('base', [-7.5, 0, -7.5], [15, 2, 15], (p) => { p.fill(SI.base); p.noise([SI.baseDark], 0.3); }),
    c('tank_a', [-6, 2, -6], [12, 34, 12], tin),
    c('tank_b', [-6, 2, -6], [12, 34, 12], tin, { rot: [0, 45, 0] }),
    c('roof_a', [-5.5, 36, -5.5], [11, 3, 11], dome),
    c('roof_b', [-5.5, 36, -5.5], [11, 3, 11], dome, { rot: [0, 45, 0] }),
    c('roof_c', [-3.5, 39, -3.5], [7, 2, 7], dome, { rot: [0, 22.5, 0] }),
    c('cap', [-1, 41, -1], [2, 2, 2], dome),
    c('rail_l', [-2, 3, 5.6], [0.6, 33, 1], (p) => p.fill(SI.ladder)),
    c('rail_r', [1.4, 3, 5.6], [0.6, 33, 1], (p) => p.fill(SI.ladder)),
    ...Array.from({ length: 10 }, (_, i) => c(`rung_${i}`, [-1.4, 5 + i * 3.2, 5.9], [2.8, 0.4, 0.4], (p) => p.fill(SI.ladder))),
  ],
};

// A water trough for the meadow: a wooden box with moonlit water.
const TRW = H({ wood: '#6b4a2e', dark: '#4f3520', light: '#86603d', water: '#3d6f9e', waterLit: '#7fb0d9' });
const trough = {
  name: 'trough', seed: 95,
  root: [
    c('box', [-7, 1, -3], [14, 4, 6], (p) => {
      p.grain(TRW.wood, TRW.dark, TRW.light);
      if (p.side) { p.row(Math.floor(p.h / 2), TRW.dark, 0.8); p.top(1, TRW.light); }
    }),
    c('water', [-6, 4.6, -2], [12, 0.5, 4], (p) => { p.fill(TRW.water); p.noise([TRW.waterLit], 0.12); }),
    c('leg_l', [-6, 0, -3.5], [1.5, 1.5, 7], (p) => p.grain(TRW.dark, TRW.wood, TRW.light)),
    c('leg_r', [4.5, 0, -3.5], [1.5, 1.5, 7], (p) => p.grain(TRW.dark, TRW.wood, TRW.light)),
  ],
};

export const mapModels = [tile, tilePath, tallgrass, tuft, bush, rock, stump, flowers, silo, trough];
