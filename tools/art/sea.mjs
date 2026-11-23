// The Open Sea: the same sneaking, in the middle of the ocean. The cows swim, the farmer rows his
// boat, hay bales bob on the waves, seaweed sticks out of the water to hide in and a jetty is the way out.
// Conventions as in map.mjs (16 units = one tile, authored in game orientation, the front faces +Z).
import { c, g, hex } from './bb.mjs';
import { grassClump } from './map.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));

// ---------------- the way out: a wooden jetty ----------------
const WD = H({ plank: '#8a6a48', plankDark: '#6b4f32', plankLight: '#a3825a', gap: '#3a2a1c', post: '#5e432a', wet: '#4a3a2a' });
const jetty = {
  name: 'jetty', seed: 401,
  root: [
    c('deck', [-7.8, -1.5, -7.8], [15.6, 1.5, 15.6], (p) => {
      if (p.f === 'down') { p.fill(WD.wet); return; }
      if (p.f !== 'up') { p.grain(WD.plankDark, WD.gap, WD.plank); return; }
      p.fill(WD.plank);
      // planks across the walkway, with dark gaps and nail heads
      for (let y = 0; y < p.h; y += 5) { p.row(y, WD.gap); p.row(y + 1, WD.plankLight, 0.7); p.set(2, y + 2, WD.gap); p.set(p.w - 3, y + 2, WD.gap); }
    }),
    ...[[-7, -7], [6, -7], [-7, 6], [6, 6]].map(([x, z], i) => c(`post_${i}`, [x, -6, z], [1.5, 6.75, 1.5], (p) => { p.fill(WD.post); p.bottom(3, WD.wet); })),
  ],
};

// Hiding spots: tall seaweed standing out of the water (the bottom of each clump is under the surface).
const seaweed = grassClump('seaweed', H({ root: '#1f3d22', dark: '#2f5a2a', mid: '#4a7a34', light: '#6a9a44', tip: '#5a8a3a', seed: '#c9a83a', seedDark: '#9a7f24' }), 477, 8, 5);

// ---------------- scenery ----------------
// Little patches of foam riding the waves (scattered over the ocean).
const foam = {
  name: 'foam', seed: 405,
  root: [[-2, -0.5, 3, 1.5], [0.5, 0.75, 2.5, 1], [-0.5, -1.75, 1.5, 1]].map(([x, z, w, d], i) =>
    c(`foam_${i}`, [x, 0, z], [w, 0.25, d], (p) => { p.fill(hex('#e8f2f4')); if (p.f === 'up') p.set(0, 0, hex('#ffffff')); })),
};

// A buoy: red float, white band, a little cage with a blinking light on top.
const BU = H({ red: '#c0392b', redDark: '#8e2a20', white: '#eceef0', cage: '#3e454d', lamp: '#ffe08a', hot: '#fff6d0' });
const buoy = {
  name: 'buoy', seed: 407,
  root: [
    c('float_a', [-3, -2, -3], [6, 4, 6], (p) => { p.fill(BU.red); p.bevel(null, BU.redDark); }),
    c('float_b', [-3, -2, -3], [6, 4, 6], (p) => { p.fill(BU.red); p.bevel(null, BU.redDark); }, { rot: [0, 45, 0] }),
    c('band', [-2.5, 2, -2.5], [5, 1.5, 5], (p) => p.fill(BU.white), { rot: [0, 22.5, 0] }),
    c('cage_l', [-1.5, 3.5, -0.25], [0.5, 4, 0.5], (p) => p.fill(BU.cage)),
    c('cage_r', [1, 3.5, -0.25], [0.5, 4, 0.5], (p) => p.fill(BU.cage)),
    c('cap', [-1.5, 7.5, -1], [3.5, 0.75, 2], (p) => p.fill(BU.cage)),
    g('glow', [0, 5.5, 0], [c('lamp', [-0.75, 4.5, -0.75], [1.5, 2, 1.5], (p) => { p.fill(BU.lamp); p.top(1, BU.hot); })]),
  ],
};

// A little island: a stepped sand mound and a leaning palm tree.
const IS = H({ sand: '#d9c48c', sand2: '#c9b27a', wet: '#a8935e', bark: '#8a6a48', barkDark: '#6b4f32', leaf: '#3f8a46', leafDark: '#2c6a33', coconut: '#6b4a2e' });
const sandP = (p) => { p.fill(IS.sand); if (p.side) { p.bottom(2, IS.wet); p.top(1, IS.sand2); } };
const leaf = (p) => { p.fill(IS.leaf); if (p.side || p.f === 'down') p.fill(IS.leafDark); else for (let x = 1; x < p.w; x += 3) p.col(x, IS.leafDark, 0.6); };
const island = {
  name: 'island', seed: 409,
  root: [
    c('sand_1', [-14, -3, -11], [28, 4, 22], sandP),
    c('sand_2', [-11, -3, -14], [22, 4, 28], sandP),
    c('sand_3', [-9, 1, -8], [18, 2, 16], sandP),
    c('sand_4', [-5, 3, -5], [10, 1.5, 10], sandP),
    ...[0, 1, 2, 3, 4].map((i) => c(`trunk_${i}`, [-1 + i * 1.3, 4.5 + i * 4.5, -1], [2, 5, 2], (p) => { p.fill(IS.bark); for (let y = 0; y < p.h; y += 3) p.row(y, IS.barkDark); }, { rot: [0, 0, -10 - i * 3], origin: [i * 1.3, 4.5 + i * 4.5, 0] })),
    ...[0, 72, 144, 216, 288].map((a, i) => c(`frond_${i}`, [6, 26, -1], [9, 1, 3], leaf, { rot: [0, a, -22], origin: [6, 27, 0.5] })),
    c('coconuts', [5, 24, -1], [2.5, 2, 2.5], (p) => p.fill(IS.coconut)),
  ],
};

// The lighthouse (the farmhouse out here): white tower with red bands on a rock, lamp room lit.
const LH = H({ white: '#eceef0', shade: '#c4c8ce', red: '#c0392b', redDark: '#8e2a20', rock: '#6a6f78', rockDark: '#4e535b', glass: '#ffe08a', hot: '#fff6d0', rail: '#3e454d' });
const tower = (p) => { p.fill(LH.white); if (p.side) { p.col(0, LH.shade); for (let y = 4; y < p.h; y += 12) p.rect(0, y, p.w, 3, LH.red); } };
const lighthouse = {
  name: 'lighthouse', seed: 411,
  root: [
    c('rock_1', [-14, -4, -12], [28, 6, 24], (p) => { p.fill(LH.rock); p.bevel(null, LH.rockDark); }),
    c('rock_2', [-10, 2, -9], [20, 2, 18], (p) => { p.fill(LH.rock); p.bevel(null, LH.rockDark); }),
    c('base', [-7, 4, -7], [14, 14, 14], tower),
    c('mid', [-6, 18, -6], [12, 14, 12], tower),
    c('top', [-5, 32, -5], [10, 10, 10], tower),
    c('gallery', [-7, 42, -7], [14, 1, 14], (p) => p.fill(LH.rail)),
    g('glow', [0, 45, 0], [c('lamp', [-4, 43, -4], [8, 5, 8], (p) => { p.fill(LH.glass); p.noise([LH.hot], 0.3); if (p.side) { p.col(0, LH.rail); p.col(p.w - 1, LH.rail); } })]),
    c('roof', [-5, 48, -5], [10, 2, 10], (p) => { p.fill(LH.red); p.bevel(null, LH.redDark); }),
    c('roof_tip', [-2.5, 50, -2.5], [5, 2, 5], (p) => p.fill(LH.red)),
    c('door', [-2, 4, 6.9], [4, 6, 0.5], (p) => { p.fill(LH.redDark); }),
  ],
};

// The farmer's rowboat (he patrols the field in it), and a sailboat for the horizon.
const BT = H({ hull: '#8a5a3a', hullDark: '#6b4428', rim: '#e8dcc4', inside: '#a3825a', oar: '#c9a66b', sail: '#f3efe0', sailShade: '#d9d3c0', mast: '#6b4a2e', stripe: '#2f5fa8' });
const hullP = (p) => { p.fill(BT.hull); if (p.side) { p.top(1, BT.rim); for (let y = 3; y < p.h; y += 3) p.row(y, BT.hullDark, 0.7); } if (p.f === 'up') p.fill(BT.inside); };
const rowboat = {
  name: 'rowboat', seed: 413,
  root: [
    c('bottom', [-4, -2, -6], [8, 2, 12], hullP),
    c('side_l', [-5, -1.5, -5], [1, 3.5, 10], hullP),
    c('side_r', [4, -1.5, -5], [1, 3.5, 10], hullP),
    c('bow', [-3, -1.5, -8], [6, 3.5, 2], hullP),
    c('stern', [-4, -1.5, 5], [8, 3.5, 1.5], hullP),
    c('seat', [-4, 0.5, 1], [8, 0.75, 2], (p) => p.fill(BT.inside)),
    c('oar_l', [-11, 0.75, 0], [7, 0.5, 1], (p) => p.fill(BT.oar), { rot: [0, 0, -15], origin: [-4, 1, 0.5] }),
    c('oar_r', [4, 0.75, 0], [7, 0.5, 1], (p) => p.fill(BT.oar), { rot: [0, 0, 15], origin: [4, 1, 0.5] }),
  ],
};
const sailboat = {
  name: 'sailboat', seed: 415,
  root: [
    c('hull', [-4, -2, -11], [8, 4, 22], (p) => { p.fill(BT.rim); if (p.side) { p.bottom(2, BT.stripe); } }),
    c('bow', [-2.5, -1, -14], [5, 3, 3], (p) => p.fill(BT.rim)),
    c('mast', [-0.5, 2, -2], [1, 26, 1], (p) => p.fill(BT.mast)),
    ...[0, 1, 2, 3, 4, 5].map((i) => c(`sail_${i}`, [0, 4 + i * 4, -1 - (14 - i * 2.2)], [0.4, 4, 14 - i * 2.2], (p) => { p.fill(BT.sail); if (p.side) p.bottom(1, BT.sailShade); })),
  ],
};

// The ocean's fence: a floating rope line, red and white floats like a swimming lane (origin = waterline).
const FL = H({ red: '#d0402f', redDark: '#9a2a1f', white: '#f2f2ee', whiteShade: '#c8ccd0', rope: '#d9c48c', ropeDark: '#a8935e' });
const floatP = (light, dark) => (p) => { p.fill(light); if (p.side) p.bottom(1, dark); if (p.f === 'down') p.fill(dark); };
const fenceSea = {
  name: 'fence_sea', seed: 417,
  root: [
    c('rope', [-8, -0.25, -0.25], [16, 0.5, 0.5], (p) => { p.fill(FL.rope); for (let x = 0; x < p.w; x += 2) p.set(x, 0, FL.ropeDark); }),
    ...[-6, -2, 2, 6].map((x, i) => c(`float_${i}`, [x - 1.5, -1.5, -1.5], [3, 3, 3], i % 2 ? floatP(FL.white, FL.whiteShade) : floatP(FL.red, FL.redDark))),
  ],
};

export const seaModels = [jetty, seaweed, foam, buoy, island, lighthouse, rowboat, sailboat, fenceSea];
