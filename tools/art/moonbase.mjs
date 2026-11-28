// The Moon's surroundings (moon v2): a little lunar farm base. A glass greenhouse dome with crops inside,
// habitat pods joined by tube corridors, a landing pad with a rocket, a solar field, a comms tower,
// a rover track (the getaway saucer has its own pad), crates and cheese mining (the Moon is partly cheese).
// Our own models; 16 units = one tile, front = +Z, sitting on the dust at y = 0.
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const M = H({
  white: '#eceef2', whiteShade: '#c4c8d0', grey: '#8a8f97', greyDark: '#5f646c', greyLit: '#a8adb5', dark: '#3a3e46',
  glass: '#a9e2f2', glassLit: '#e3f8fd', teal: '#3ab0a8', orange: '#f2963a', red: '#d63a4a', yellow: '#f2c94c', blue: '#3a6fd6',
  soil: '#6b4a2e', crop: '#5aa84a', cropLit: '#8fd36f', lamp: '#bff6ff', lampWarm: '#ffe2a0', panel: '#2a4a8a', panelLit: '#4a7ad6',
  dust: '#a9abb3', dustDark: '#8a8c94', cheese: '#f2c94c', cheeseDark: '#c98f1f',
});
const hull = (p) => { p.fill(M.white); p.bevel(null, M.whiteShade); };
const lit = (name, from, size, col = M.lamp) => c(name, from, size, (p) => p.fill(col));

// The greenhouse dome: a stepped glass dome on a ring, rows of crops inside (lit from within).
const domeStep = (name, r, y, h) => c(name, [-r, y, -r], [r * 2, h, r * 2], (p) => { p.fill(M.glass); if (p.side) { for (let x = 2; x < p.w; x += 4) p.col(x, M.glassLit, 0.6); p.top(1, M.glassLit); } if (p.f === 'up') p.noise([M.glassLit], 0.15); });
const greenhouse = {
  name: 'greenhouse', seed: 941,
  root: [
    c('ring', [-15, 0, -15], [30, 2, 30], (p) => { p.fill(M.grey); p.top(1, M.greyLit); if (p.side) for (let x = 3; x < p.w; x += 6) p.col(x, M.orange); }),
    c('ring_b', [-15, 0, -15], [30, 2, 30], (p) => { p.fill(M.grey); p.top(1, M.greyLit); }, { rot: [0, 45, 0] }),
    ...[-9, -4.5, 0, 4.5, 9].map((x, i) => c(`crops_${i}`, [x - 1.5, 2, -9], [3, 2.5, 18], (p) => { p.fill(M.crop); p.noise([M.cropLit, M.soil], 0.3); })),
    domeStep('glass_1', 14, 2, 4), domeStep('glass_2', 12.5, 6, 3.5), domeStep('glass_3', 10, 9.5, 3), domeStep('glass_4', 6.5, 12.5, 2.5), domeStep('glass_5', 3, 15, 1.5),
    g('glow', [0, 3, 0], [lit('growlight', [-9, 1.5, -9], [18, 0.4, 18], M.cropLit)]),
  ],
};

// A habitat pod: a white capsule on legs, a round window, an airlock door, an antenna.
const habpod = {
  name: 'habpod', seed: 942,
  root: [
    ...[[-8, -5], [7, -5], [-8, 4], [7, 4]].map(([x, z], i) => c(`leg_${i}`, [x, 0, z], [1, 3, 1], (p) => p.fill(M.greyDark))),
    c('body', [-10, 3, -6], [20, 9, 12], (p) => { hull(p); if (p.side) { p.row(2, M.orange); p.bottom(1, M.grey); } }),
    c('cap_l', [-12, 4, -5], [2, 7, 10], hull), c('cap_r', [10, 4, -5], [2, 7, 10], hull),
    c('top', [-8, 12, -5], [16, 1.5, 10], hull),
    c('door', [-2, 3.5, 6], [4, 7, 0.5], (p) => { p.fill(M.grey); p.col(0, M.greyDark); p.set(p.w - 1, Math.floor(p.h / 2), M.yellow); }),
    c('antenna', [6, 13.5, 0], [0.6, 6, 0.6], (p) => p.fill(M.greyLit)),
    c('dish', [4.5, 19, -1.5], [3.5, 0.6, 3.5], (p) => p.fill(M.white)),
    g('glow', [0, 8, 6], [lit('win_l', [-8, 6, 6.1], [3, 3, 0.3], M.lampWarm), lit('win_r', [5, 6, 6.1], [3, 3, 0.3], M.lampWarm), lit('beacon', [5.9, 19.6, -0.1], [0.8, 0.8, 0.8], M.red)]),
  ],
};

// One tile of tube corridor between buildings (runs along x), on little feet.
const tube = {
  name: 'tube', seed: 943,
  root: [
    c('tube', [-8, 2, -3], [16, 6, 6], (p) => { hull(p); if (p.side) { for (let x = 4; x < p.w; x += 8) p.col(x, M.whiteShade); p.row(1, M.teal); } }),
    c('foot_a', [-5, 0, -2], [2, 2, 4], (p) => p.fill(M.greyDark)), c('foot_b', [3, 0, -2], [2, 2, 4], (p) => p.fill(M.greyDark)),
    g('glow', [0, 5, 3], [lit('strip', [-6, 4.5, 3.05], [12, 0.6, 0.3])]),
  ],
};

// A landing pad: a flat hexagon-ish plate with a painted H and edge lights.
const pad = {
  name: 'landingpad', seed: 944,
  root: [
    c('plate', [-16, 0, -16], [32, 1, 32], (p) => {
      p.fill(M.grey);
      if (p.f === 'up') { p.noise([M.greyDark], 0.08); p.rect(18, 16, 4, 32, M.yellow); p.rect(42, 16, 4, 32, M.yellow); p.rect(18, 30, 28, 4, M.yellow); p.row(0, M.orange); p.row(p.h - 1, M.orange); p.col(0, M.orange); p.col(p.w - 1, M.orange); }
    }),
    c('plate_b', [-16, 0, -16], [32, 0.9, 32], (p) => p.fill(M.greyDark), { rot: [0, 45, 0] }),
    g('glow', [0, 1.5, 0], [[-15, -15], [14, -15], [-15, 14], [14, 14]].map(([x, z], i) => lit(`edge_${i}`, [x, 1, z], [1, 1, 1], M.orange))),
  ],
};

// A solar array: a row of tilted blue panels on a rail.
const solarrow = {
  name: 'solarrow', seed: 945,
  root: [
    c('rail', [-8, 0, -0.5], [16, 3, 1], (p) => p.fill(M.greyDark)),
    ...[-6, -2, 2, 6].map((x, i) => c(`panel_${i}`, [x - 1.8, 3, -4], [3.6, 0.5, 8], (p) => { p.fill(M.panel); if (p.f === 'up') { for (let y = 2; y < p.h; y += 3) p.row(y, M.panelLit); p.col(0, M.greyLit); } }, { rot: [-25, 0, 0], origin: [x, 3, 0] })),
  ],
};

// A tall comms tower: a lattice mast, two dishes, a red beacon on top.
const commstower = {
  name: 'commstower', seed: 946,
  root: [
    c('base', [-3, 0, -3], [6, 2, 6], (p) => p.fill(M.greyDark)),
    ...[[-2, -2], [1.4, -2], [-2, 1.4], [1.4, 1.4]].map(([x, z], i) => c(`leg_${i}`, [x, 2, z], [0.6, 30, 0.6], (p) => p.fill(M.greyLit))),
    ...Array.from({ length: 6 }, (_, i) => c(`brace_${i}`, [-2.2, 5 + i * 5, -2.2], [4.4, 0.5, 4.4], (p) => { p.fill(M.dark); if (p.f === 'up') p.rect(1, 1, p.w - 2, p.h - 2, M.greyLit); })),
    c('dish_a', [-6, 22, -0.4], [4, 4, 0.8], (p) => { p.fill(M.white); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), M.grey); }, { rot: [0, 30, 0], origin: [-2, 24, 0] }),
    c('dish_b', [2, 15, -0.4], [4, 4, 0.8], (p) => { p.fill(M.white); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), M.grey); }, { rot: [0, -40, 0], origin: [2, 17, 0] }),
    g('glow', [0, 33, 0], [lit('beacon', [-0.8, 32, -0.8], [1.6, 1.6, 1.6], M.red)]),
  ],
};

// Rover tracks across the dust: one tile, two dark tread lines.
const rovertrack = {
  name: 'rovertrack', seed: 947,
  root: [c('dust', [-8, 0, -8], [16, 0.2, 16], (p) => { p.fill(M.dust); p.noise([M.dustDark], 0.12); if (p.f === 'up') { for (const x of [7, 8, 23, 24]) for (let y = 0; y < p.h; y += 2) p.set(x, y, M.dustDark); } })],
};

// A cheese mine: a cheese wheel half dug out, a little drill rig, a cart of cheese chunks.
const cheesemine = {
  name: 'cheesemine', seed: 948,
  root: [
    c('wheel', [-9, 0, -7], [14, 5, 14], (p) => { p.fill(M.cheese); for (let i = 0; i < 5; i++) { const x = Math.floor(p.rnd() * (p.w - 2)), y = Math.floor(p.rnd() * (p.h - 2)); p.rect(x, y, 2, 2, M.cheeseDark); } }),
    c('rig_base', [5, 0, -2], [5, 2, 5], (p) => p.fill(M.orange)),
    c('rig_arm', [7, 2, 0], [1, 9, 1], (p) => p.fill(M.greyLit), { rot: [0, 0, 30], origin: [7.5, 2, 0.5] }),
    c('drill', [2, 8, -0.5], [2, 3, 2], (p) => { p.fill(M.grey); p.bottom(1, M.dark); }),
    c('cart', [-7, 0, 8], [6, 3, 4], (p) => { p.fill(M.greyDark); p.top(1, M.grey); }),
    c('chunks', [-6.5, 3, 8.5], [5, 1.5, 3], (p) => { p.fill(M.cheese); p.noise([M.cheeseDark], 0.3); }),
  ],
};

export const moonbaseModels = [greenhouse, habpod, tube, pad, solarrow, commstower, rovertrack, cheesemine];
