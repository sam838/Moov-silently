// The desert ranch: a second place for some nights. Same board rules, different ground and scenery.
// Conventions as in map.mjs (16 units = one tile, authored in game orientation, the front faces +Z).
import { c, g, hex } from './bb.mjs';
import { grassClump } from './map.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));

// ---------------- board tiles ----------------
const SAND = H({
  sand: '#d4b483', sand2: '#c8a874', sand3: '#dfc393', ripple: '#c09f6c', pebble: '#8c6a44',
  rock: '#b07a4a', rock2: '#9c6a3e', rock3: '#c48a55', rockDark: '#7f5232',
  clay: '#a8683f', clay2: '#955a35', clay3: '#b8784c', hoof: '#6e3f22',
});
// Sides: layered sandstone, so the board edge reads like a cut through a mesa.
const strata = (p) => {
  p.fill(SAND.rock);
  const bands = [SAND.rock3, SAND.rock, SAND.rock2, SAND.rock, SAND.rockDark, SAND.rock2];
  for (let y = 0; y < p.h; y++) p.row(y, bands[Math.floor(y / 2) % bands.length], 0.85);
  p.top(1, SAND.sand3);
};
const sandTop = (p) => {
  p.fill(SAND.sand);
  p.blob(6 + p.rnd() * (p.w - 12), 6 + p.rnd() * (p.h - 12), 4, 3, SAND.sand2);
  // wind ripples: wavy darker lines across the tile
  for (let y0 = 4; y0 < p.h; y0 += 8) {
    for (let x = 0; x < p.w; x++) {
      const y = y0 + Math.round(Math.sin((x + y0) * 0.45) * 1.2);
      if (p.rnd() < 0.6) p.set(x, y, SAND.ripple);
      if (p.rnd() < 0.5) p.set(x, y - 1, SAND.sand3);
    }
  }
  p.noise([SAND.pebble], 0.015);
};
const sandTile = {
  name: 'sand_tile', seed: 201,
  root: [c('block', [-7.8, -6, -7.8], [15.6, 6, 15.6], (p) => {
    if (p.f === 'up') sandTop(p);
    else if (p.f === 'down') p.fill(SAND.rockDark);
    else strata(p);
  })],
};
// The way out: a red-clay track with hoof prints.
const sandPath = {
  name: 'sand_path', seed: 203,
  root: [c('block', [-7.8, -6, -7.8], [15.6, 6, 15.6], (p) => {
    if (p.f === 'down') { p.fill(SAND.rockDark); return; }
    if (p.side) { strata(p); return; }
    p.fill(SAND.clay);
    for (const x of [5, p.w - 6]) p.col(x, SAND.clay2, 0.7);
    for (const x of [0, 1, p.w - 2, p.w - 1]) p.col(x, SAND.sand, x === 0 || x === p.w - 1 ? 1 : 0.6);
    const hoof = (x, y) => { p.rect(x, y, 1, 2, SAND.hoof); p.rect(x + 2, y, 1, 2, SAND.hoof); };
    hoof(9, 5); hoof(17, 13); hoof(10, 21);
  })],
};

// Hiding spots: tall dry sagebrush. Olive and sage so it still stands out on the sand.
const sagebrush = grassClump('sagebrush', H({ root: '#3f4a26', dark: '#55633a', mid: '#75854c', light: '#93a062', tip: '#8a975a', seed: '#e2cf8f', seedDark: '#c2ab62' }), 177);

// ---------------- scenery ----------------
const TD = H({ dark: '#6e6034', mid: '#8a7a45', light: '#a8955a' });
const drytuft = {
  name: 'drytuft', seed: 205,
  root: [[-1.5, -0.5, 3, 20], [0, 0.5, 4, -12], [1.25, -0.25, 2.5, 30], [-0.5, 1.25, 3, -35], [0.75, -1.5, 2.25, 8]].map(([x, z, h, tilt], i) =>
    c(`blade_${i}`, [x - 0.375, 0, z - 0.375], [0.75, h, 0.75], (p) => { p.fill(TD.mid); p.bottom(2, TD.dark); p.top(1, TD.light); },
      { rot: [0, 0, tilt], origin: [x, 0, z] })),
};

const CA = H({ skin: '#4f7a4a', rib: '#3d6239', lit: '#6a9660', spine: '#e0dcc0', bloom: '#f3efe0', eye: '#e8c547', pink: '#e06a8a', pad: '#5f8f55', padEdge: '#4a7444' });
const cactusSkin = (p) => {
  if (p.f === 'down') { p.fill(CA.rib); return; }
  p.fill(CA.skin);
  if (p.side) { for (let x = 1; x < p.w; x += 2) p.col(x, CA.rib); p.col(0, CA.lit, 0.7); }
  else p.noise([CA.lit], 0.3);
  p.noise([CA.spine], 0.05);
};
const saguaro = {
  name: 'saguaro', seed: 207,
  root: [
    c('trunk', [-1.5, 0, -1.5], [3, 22, 3], cactusSkin),
    c('crown', [-1, 22, -1], [2, 1, 2], (p) => { cactusSkin(p); if (p.f === 'up') { p.fill(CA.bloom); p.set(1, 1, CA.eye); } }),
    c('elbow_l', [-5, 8, -1.25], [3.5, 2.5, 2.5], cactusSkin),
    c('arm_l', [-5, 10.5, -1.25], [2.5, 7, 2.5], cactusSkin),
    c('elbow_r', [1.5, 12, -1.25], [3.5, 2.5, 2.5], cactusSkin),
    c('arm_r', [2.5, 14.5, -1.25], [2.5, 4.5, 2.5], cactusSkin),
  ],
};

const pad = (p) => {
  p.fill(CA.pad);
  if (p.side && (p.f === 'east' || p.f === 'west')) { p.fill(CA.padEdge); return; }
  p.noise([CA.lit], 0.15);
  p.noise([CA.spine], 0.08);
  if (p.side) { p.col(0, CA.padEdge); p.col(p.w - 1, CA.padEdge); p.top(1, CA.padEdge); }
};
const flower = (col) => (p) => { p.fill(col); if (p.f === 'up') p.set(0, 0, CA.eye); };
const pricklypear = {
  name: 'pricklypear', seed: 209,
  root: [
    c('pad_1', [-2, 0, -0.5], [4, 5, 1], pad, { rot: [0, 0, -8], origin: [0, 0, 0] }),
    c('pad_2', [-5.5, 3, -0.5], [3.5, 4, 1], pad, { rot: [0, 25, 30], origin: [-2, 4, 0] }),
    c('pad_3', [1.5, 3.5, -0.5], [3.5, 4.5, 1], pad, { rot: [0, -20, -25], origin: [1.5, 4.5, 0] }),
    c('pad_4', [-1.5, 4.75, -0.5], [3, 4, 1], pad, { rot: [0, 70, 5], origin: [0, 4.75, 0] }),
    c('bud_1', [-0.5, 8.5, -0.5], [1, 1, 1], flower(CA.pink)),
    c('bud_2', [3.5, 7.5, -0.5], [1, 1, 1], flower(CA.eye), { rot: [0, 0, -25], origin: [1.5, 4.5, 0] }),
    c('bud_3', [-5, 6.75, -0.5], [1, 1, 1], flower(CA.pink), { rot: [0, 25, 30], origin: [-2, 4, 0] }),
  ],
};

// Distant red rock: stacked strata, placed far out where the fog softens it.
const ME = H({ a: '#8a4a32', b: '#9c5a3a', c: '#b06a44', d: '#7a3e2a', top: '#a66a45', topLit: '#bd7d52' });
const mesaRock = (p) => {
  if (p.f === 'up') { p.fill(ME.top); p.noise([ME.topLit, ME.b], 0.25); return; }
  if (p.f === 'down') { p.fill(ME.d); return; }
  const bands = [ME.c, ME.b, ME.b, ME.a, ME.c, ME.d, ME.b];
  for (let y = 0; y < p.h; y++) p.row(y, bands[Math.floor(y / 3) % bands.length], 0.9);
  for (let x = 2; x < p.w; x += 7) p.col(x, ME.d, 0.35); // weathering cracks
};
const mesa = {
  name: 'mesa', px: 1, seed: 211,
  root: [
    c('base', [-24, 0, -16], [48, 14, 32], mesaRock),
    c('middle', [-17, 14, -12], [32, 10, 22], mesaRock),
    c('top', [-12, 24, -9], [22, 6, 15], mesaRock),
    c('spire', [17, 0, 8], [8, 22, 8], mesaRock),
    c('spire_top', [18, 22, 9], [5, 4, 5], mesaRock),
  ],
};

// The ranch house: adobe walls, flat roof with a parapet, beam ends, a turquoise door,
// a shade porch and lit windows (the "glow" group).
const AD = H({
  mud: '#c08454', mud2: '#b0774a', mud3: '#cf9463', splash: '#9c653c', crack: '#8a5634',
  roof: '#a86e44', wood: '#6b4a2e', woodDark: '#4f3520', woodLight: '#86603d', endGrain: '#a07a4a',
  door: '#3e8e8a', doorDark: '#2f6e6b', glow: '#ffd37a', hot: '#fff1b8', frame: '#4f3520', chili: '#b8322a', chiliDark: '#8a2620', stem: '#4f7a3f',
});
const adobe = (p) => {
  p.fill(AD.mud);
  p.bevel(AD.mud3, null);
  if (!p.side) return;
  p.bottom(2, AD.splash, 0.8);
  for (let i = 0; i < 3; i++) { // a few hairline cracks
    let x = Math.floor(p.rnd() * p.w), y = Math.floor(p.rnd() * (p.h - 6));
    for (let k = 0; k < 4; k++) { p.set(x, y, AD.crack); x += p.rnd() < 0.5 ? 1 : -1; y += 1; }
  }
};
const beam = (p) => { p.grain(AD.wood, AD.woodDark, AD.woodLight); if (p.f === 'south') { p.fill(AD.endGrain); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), AD.woodDark); } };
const windowGlow = (p) => {
  p.fill(AD.glow); p.noise([AD.hot], 0.25);
  p.top(1, AD.frame); p.bottom(1, AD.frame); p.col(0, AD.frame); p.col(p.w - 1, AD.frame);
  p.col(Math.floor(p.w / 2), AD.frame);
};
const ranch = {
  name: 'ranch', seed: 213,
  root: [
    c('walls', [-15, 0, -11], [30, 14, 22], adobe),
    c('roof', [-15, 14, -11], [30, 0.5, 22], (p) => p.fill(AD.roof)),
    c('parapet_s', [-15.5, 14, 10], [31, 2.5, 1.5], adobe),
    c('parapet_n', [-15.5, 14, -11.5], [31, 2.5, 1.5], adobe),
    c('parapet_e', [14, 14, -10], [1.5, 2.5, 20], adobe),
    c('parapet_w', [-15.5, 14, -10], [1.5, 2.5, 20], adobe),
    ...[-12, -6, 0, 6, 12].map((x, i) => c(`viga_${i}`, [x - 0.75, 12, 11], [1.5, 1.5, 2.5], beam)),
    c('door', [-3, 0, 11], [6, 10, 0.5], (p) => {
      p.fill(AD.door);
      if (p.f !== 'south') return;
      for (let x = 2; x < p.w; x += 3) p.col(x, AD.doorDark);
      p.top(1, AD.woodDark); p.set(p.w - 3, Math.floor(p.h / 2), AD.hot);
    }),
    c('ristra', [3.6, 5.5, 11.2], [1, 4, 1], (p) => { p.fill(AD.chili); p.noise([AD.chiliDark], 0.4); p.top(1, AD.stem); }),
    // porch: two posts and a slatted shade roof
    c('post_l', [-13.5, 0, 17], [1.5, 11, 1.5], beam),
    c('post_r', [12, 0, 17], [1.5, 11, 1.5], beam),
    c('porch_beam', [-14, 11, 16.75], [28, 1, 2], beam),
    c('porch_roof', [-14, 12, 11], [28, 0.6, 8], (p) => {
      p.fill(AD.woodLight);
      if (p.f === 'up' || p.f === 'down') for (let x = 1; x < p.w; x += 3) p.col(x, AD.woodDark);
    }),
    g('glow', [0, 7.5, 11.25], [
      c('window_l', [-11, 5, 11], [5, 5, 0.5], windowGlow),
      c('window_r', [6, 5, 11], [5, 5, 0.5], windowGlow),
    ]),
  ],
};

// Windmill water pump. The "rotor" group turns in the game (pivot = the hub).
const WP = H({ steel: '#6f7a86', dark: '#4e5862', light: '#9aa5b0', blade: '#c9ced4', bladeDark: '#9aa1a8', vane: '#b8322a', vaneDark: '#8a2620', ink: '#f3efe0' });
const steel = (p) => { p.fill(WP.steel); if (p.side) p.col(0, WP.light, 0.6); };
const HUB = [0, 38, 3];
const windpump = {
  name: 'windpump', seed: 215,
  root: [
    // four legs leaning in towards the top
    c('leg_1', [-6, 0, -6], [1, 35, 1], steel, { rot: [-7, 0, 7], origin: [-5.5, 0, -5.5] }),
    c('leg_2', [5, 0, -6], [1, 35, 1], steel, { rot: [-7, 0, -7], origin: [5.5, 0, -5.5] }),
    c('leg_3', [-6, 0, 5], [1, 35, 1], steel, { rot: [7, 0, 7], origin: [-5.5, 0, 5.5] }),
    c('leg_4', [5, 0, 5], [1, 35, 1], steel, { rot: [7, 0, -7], origin: [5.5, 0, 5.5] }),
    ...[[8, 9.5], [18, 7], [27, 4.5]].flatMap(([y, half], i) => [
      c(`brace_s${i}`, [-half, y, half - 0.5], [half * 2, 0.6, 0.6], steel),
      c(`brace_n${i}`, [-half, y, -half - 0.1], [half * 2, 0.6, 0.6], steel),
      c(`brace_e${i}`, [half - 0.5, y, -half], [0.6, 0.6, half * 2], steel),
      c(`brace_w${i}`, [-half - 0.1, y, -half], [0.6, 0.6, half * 2], steel),
    ]),
    c('deck', [-2.5, 34.5, -2.5], [5, 1, 5], steel),
    c('head', [-1, 35.5, -1.5], [2, 3.5, 4.5], steel),
    c('boom', [-0.5, 37.5, -12], [1, 1, 11], steel),
    c('vane', [-0.25, 35, -17], [0.5, 6, 6], (p) => {
      p.fill(WP.vane); p.noise([WP.vaneDark], 0.15);
      if (p.f === 'east' || p.f === 'west') { p.row(Math.floor(p.h / 2), WP.ink); }
    }),
    c('pipe', [-0.4, 0, -0.4], [0.8, 35, 0.8], (p) => p.fill(WP.dark)),
    g('rotor', HUB, [
      c('hub', [HUB[0] - 1.25, HUB[1] - 1.25, HUB[2] - 0.5], [2.5, 2.5, 1.5], steel),
      ...Array.from({ length: 12 }, (_, k) => c(`blade_${k}`, [HUB[0] - 0.9, HUB[1] + 1.5, HUB[2]], [1.8, 7.5, 0.4], (p) => {
        p.fill(WP.blade); p.col(0, WP.bladeDark); if (p.side) p.top(1, WP.light);
      }, { rot: [0, 0, k * 30], origin: HUB })),
    ]),
  ],
};

// The desert's fence: a low adobe mud-brick wall with a wooden cap and one squat pillar.
const fenceDesert = {
  name: 'fence_desert', seed: 217,
  root: [
    c('wall', [-8, 0, -1.25], [16, 5, 2.5], (p) => {
      p.fill(AD.mud);
      if (!p.side) return;
      // staggered bricks
      for (let y = 0; y < p.h; y += 3) {
        p.row(y, AD.mud2);
        for (let x = (y / 3) % 2 ? 2 : 5; x < p.w; x += 6) for (let k = 1; k < 3; k++) p.set(x, y + k, AD.mud2);
      }
      p.bottom(1, AD.splash);
    }),
    c('cap', [-8.25, 5, -1.5], [16.5, 0.75, 3], (p) => { p.grain(AD.wood, AD.woodDark, AD.woodLight); }),
    c('pillar', [-1, 0, -1.75], [2.5, 6.75, 3.5], (p) => { p.fill(AD.mud3); p.bevel(null, AD.splash); if (p.f === 'up') p.fill(AD.mud); }),
  ],
};

export const desertModels = [sandTile, sandPath, sagebrush, drytuft, saguaro, pricklypear, mesa, ranch, windpump, fenceDesert];
