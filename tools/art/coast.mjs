// The ocean's surroundings, take two (ocean v2): a seaside holiday town on the far shore (beach, umbrellas,
// a lifeguard tower, beach huts, a boardwalk, a Ferris wheel lit up at night, little town houses), a rocky
// pine island with the lighthouse on the left, a marina on the right (speedboat, jet skis, a yacht), and a
// swimming raft. Our own models; sea things have the waterline at y = 0 (16 units = 1 tile, front = +Z).
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const K = H({
  sand: '#ecd9a4', sandLit: '#f6e8bf', sandDark: '#cdb57e', wood: '#a8875f', woodDark: '#7a5f40', woodLit: '#c4a57a',
  white: '#f6f4ee', whiteShade: '#d0ccc2', red: '#e0453a', redDark: '#a8302a', yellow: '#f2c230', blue: '#3a86c8', blueDark: '#28609a',
  teal: '#3ab0a8', pink: '#f08fb0', orange: '#f2963a', mint: '#8fd6b4', lilac: '#b49ae0', navy: '#2a3a5a', iron: '#5a5e66', ironLit: '#8a8f97',
  rock: '#7a7f88', rockDark: '#585d66', rockLit: '#9aa0a8', grass: '#5a8a4a', grassDark: '#3f6a35', glass: '#9fd0e8',
  lamp: '#ffe2a0', lampLit: '#fff4d0', neonPink: '#ff6ab0', neonCyan: '#6af0ff', neonYellow: '#ffe86a', roofA: '#c8503a', roofB: '#3a6a8a', roofC: '#5a7a4a',
});
const lit = (name, from, size, col = K.lamp) => c(name, from, size, (p) => p.fill(col));

// One tile of beach: a sand block, the top rippled, wet and darker on the sea side (+Z).
const beach = {
  name: 'beach', seed: 921,
  root: [c('sand', [-8, -4, -8], [16, 5, 16], (p) => { p.fill(K.sand); p.noise([K.sandLit, K.sandDark], 0.15); if (p.f === 'up') { for (let y = 3; y < p.h; y += 7) p.row(y, K.sandDark, 0.5); p.bottom(3, K.sandDark, 0.7); } })],
};

// A beach umbrella over a striped towel.
const umbrella = {
  name: 'umbrella', seed: 922,
  root: [
    c('pole', [-0.4, 0, -0.4], [0.8, 10, 0.8], (p) => p.fill(K.white)),
    c('canopy_a', [-6, 9.5, -6], [12, 1, 12], (p) => { p.fill(K.red); for (let x = 0; x < p.w; x += 6) p.rect(x, 0, 3, p.h, K.white); }),
    c('canopy_b', [-4, 10.5, -4], [8, 1, 8], (p) => { p.fill(K.red); for (let x = 0; x < p.w; x += 4) p.rect(x, 0, 2, p.h, K.white); }),
    c('towel', [1, 0.05, -3], [5, 0.3, 9], (p) => { p.fill(K.blue); for (let y = 0; y < p.h; y += 3) p.row(y, K.white); }),
  ],
};

// A lifeguard tower on stilts: a little hut with a red cross flag and a ramp.
const lifeguard = {
  name: 'lifeguard', seed: 923,
  root: [
    ...[[-5, -5], [4, -5], [-5, 4], [4, 4]].map(([x, z], i) => c(`leg_${i}`, [x, 0, z], [1, 10, 1], (p) => p.fill(K.white))),
    c('deck', [-6, 10, -6], [12, 1, 12], (p) => { p.fill(K.wood); for (let x = 1; x < p.w; x += 3) p.col(x, K.woodDark); }),
    c('hut', [-4.5, 11, -4.5], [9, 7, 9], (p) => { p.fill(K.yellow); if (p.side) { p.rect(1, 1, p.w - 2, 3, K.glass); p.bottom(1, K.orange); } }),
    c('roof', [-5.5, 18, -5.5], [11, 1.2, 11], (p) => p.fill(K.red)),
    c('flagpole', [3.5, 19, 3.5], [0.5, 6, 0.5], (p) => p.fill(K.white)),
    c('flag', [4, 22, 3.5], [4, 2.5, 0.4], (p) => { p.fill(K.red); p.set(1, 1, K.white); p.set(2, 1, K.white); }),
    c('ramp', [-1.5, 0, 6], [3, 0.8, 11], (p) => { p.fill(K.wood); for (let y = 0; y < p.h; y += 2) p.row(y, K.woodDark); }, { rot: [42, 0, 0], origin: [0, 10, 6] }),
    g('glow', [0, 13, 0], [lit('light', [-0.6, 17, 4.6], [1.2, 1.2, 0.4], K.lampLit)]),
  ],
};

// A row of three little beach huts in candy colours.
const hutColours = [K.pink, K.mint, K.yellow];
const beachhuts = {
  name: 'beachhuts', seed: 924,
  root: hutColours.flatMap((col, i) => {
    const x = -15 + i * 10.5;
    return [
      c(`hut_${i}`, [x, 0, -4], [9, 9, 8], (p) => { p.fill(col); for (let xx = 1; xx < p.w; xx += 2) p.col(xx, K.white, 0.25); if (p.f === 'south') p.rect(Math.floor(p.w / 2) - 2, p.h - 7, 4, 7, K.navy); }),
      c(`roof_${i}l`, [x - 0.5, 8.5, -4.5], [5.5, 1, 9], (p) => p.fill(K.white), { rot: [0, 0, 28], origin: [x + 4.5, 11, 0] }),
      c(`roof_${i}r`, [x + 4.5, 8.5, -4.5], [5.5, 1, 9], (p) => p.fill(K.white), { rot: [0, 0, -28], origin: [x + 4.5, 11, 0] }),
    ];
  }),
};

// A town house on the seafront, three colour schemes; lit windows (the "glow" group).
const townhouse = (name, wall, roof, seed) => ({
  name, seed,
  root: [
    c('walls', [-8, 0, -7], [16, 20, 14], (p) => { p.fill(wall); for (let y = 2; y < p.h; y += 3) p.row(y, K.whiteShade, 0.25); if (p.f === 'south') p.rect(6, p.h - 8, 4, 8, K.navy); }),
    c('roof_l', [-9.5, 19, -8], [9.5, 1.4, 16], (p) => p.fill(roof), { rot: [0, 0, 35], origin: [0, 25.5, 0] }),
    c('roof_r', [0, 19, -8], [9.5, 1.4, 16], (p) => p.fill(roof), { rot: [0, 0, -35], origin: [0, 25.5, 0] }),
    c('attic', [-6, 20, -6.5], [12, 3, 13], (p) => p.fill(wall)),
    c('attic_2', [-3, 23, -6.5], [6, 2.5, 13], (p) => p.fill(wall)),
    g('glow', [0, 10, 7], [
      lit('win_1', [-6, 4, 7], [3, 3.5, 0.3]), lit('win_2', [3, 4, 7], [3, 3.5, 0.3]),
      lit('win_3', [-6, 12, 7], [3, 3.5, 0.3]), lit('win_4', [3, 12, 7], [3, 3.5, 0.3], K.lampLit),
    ]),
  ],
});

// The Ferris wheel: a steel A-frame, and the wheel itself in the "wheel_slow" group (pivot on the hub, the
// game turns it slowly about its axle, z), its rim lights in "glow" so they shine at night.
const SPOKES = 8;
const ferriswheel = {
  name: 'ferriswheel', seed: 925,
  root: [
    c('base', [-10, 0, -5], [20, 2, 10], (p) => { p.fill(K.iron); p.top(1, K.ironLit); }),
    c('leg_fl', [-7, 2, 2], [1.4, 30, 1.4], (p) => p.fill(K.white), { rot: [0, 0, -14], origin: [-6.3, 2, 2.7] }),
    c('leg_fr', [5.6, 2, 2], [1.4, 30, 1.4], (p) => p.fill(K.white), { rot: [0, 0, 14], origin: [6.3, 2, 2.7] }),
    c('leg_bl', [-7, 2, -3.4], [1.4, 30, 1.4], (p) => p.fill(K.white), { rot: [0, 0, -14], origin: [-6.3, 2, -2.7] }),
    c('leg_br', [5.6, 2, -3.4], [1.4, 30, 1.4], (p) => p.fill(K.white), { rot: [0, 0, 14], origin: [6.3, 2, -2.7] }),
    g('wheel_slow', [0, 31, 0], [
      c('hub', [-1.5, 29.5, -3], [3, 3, 6], (p) => { p.fill(K.red); p.top(1, K.yellow); }),
      ...Array.from({ length: SPOKES }, (_, i) =>
        c(`spoke_${i}`, [-0.4, 31, -0.4], [0.8, 18, 0.8], (p) => p.fill(K.white), { rot: [0, 0, (360 / SPOKES) * i], origin: [0, 31, 0] })),
      ...Array.from({ length: SPOKES }, (_, i) => {
        const a = (i / SPOKES) * Math.PI * 2;
        const x = Math.sin(a) * 18;
        const y = 31 + Math.cos(a) * 18;
        return c(`car_${i}`, [x - 2, y - 4.5, -2], [4, 3.5, 4], (p) => { p.fill([K.red, K.blue, K.yellow, K.teal][i % 4]); p.top(1, K.white); });
      }),
      ...Array.from({ length: SPOKES * 2 }, (_, i) => {
        const a = ((i + 0.5) / (SPOKES * 2)) * Math.PI * 2;
        const x = Math.sin(a) * 18;
        const y = 31 + Math.cos(a) * 18;
        return c(`rim_${i}`, [x - 0.6, y - 3.6, -0.6], [1.2, 7.2, 1.2], (p) => p.fill(K.white), { rot: [0, 0, (-a * 180) / Math.PI + 90], origin: [x, y, 0] });
      }),
      g('glow', [0, 31, 0], Array.from({ length: SPOKES * 2 }, (_, i) => {
        const a = (i / (SPOKES * 2)) * Math.PI * 2;
        const x = Math.sin(a) * 18.6;
        const y = 31 + Math.cos(a) * 18.6;
        return lit(`bulb_${i}`, [x - 0.6, y - 0.6, 0.8], [1.2, 1.2, 1.2], [K.neonPink, K.neonCyan, K.neonYellow][i % 3]);
      })),
    ]),
  ],
};

// A rocky island, Dredge style: grey cliff steps, a grass top (pines are planted on it in the game).
const rockP = (p) => { p.fill(K.rock); p.noise([K.rockLit, K.rockDark], 0.25); if (p.side) for (let y = 2; y < p.h; y += 4) p.row(y, K.rockDark, 0.4); };
const grassTop = (p) => { if (p.f === 'up') { p.fill(K.grass); p.noise([K.grassDark], 0.3); } else { rockP(p); p.top(1, K.grass); } };
const cliffisle = {
  name: 'cliffisle', seed: 926,
  root: [
    c('base', [-20, -6, -16], [40, 8, 32], rockP),
    c('base_b', [-16, -6, -20], [32, 8, 40], rockP),
    c('mid', [-16, 2, -13], [30, 6, 26], grassTop),
    c('top', [-12, 8, -10], [20, 5, 18], grassTop),
    c('boulder', [12, 2, 8], [7, 5, 6], rockP),
  ],
};

// The marina: a red speedboat, a jet ski, a white motor yacht.
const speedboat = {
  name: 'speedboat', seed: 927,
  root: [
    c('hull', [-4, -1.5, -10], [8, 4, 20], (p) => { p.fill(K.white); if (p.side) { p.row(1, K.red); p.bottom(1, K.redDark); } if (p.f === 'up') { p.fill(K.red); p.rect(1, 2, p.w - 2, p.h - 6, K.white); } }),
    c('bow', [-2.5, -1, 10], [5, 3, 3], (p) => p.fill(K.white)),
    c('screen', [-3.5, 2.5, 2], [7, 2.5, 0.4], (p) => { p.fill(K.glass); p.row(0, K.white); }, { rot: [-25, 0, 0], origin: [0, 2.5, 2] }),
    c('seats', [-3, 2.5, -4], [6, 2, 4], (p) => p.fill(K.navy)),
    c('motor', [-1.5, -1, -12], [3, 5, 2], (p) => { p.fill(K.iron); p.top(1, K.ironLit); }),
  ],
};
const jetski = {
  name: 'jetski', seed: 928,
  root: [
    c('body', [-2, -1, -6], [4, 3, 12], (p) => { p.fill(K.blue); if (p.side) { p.top(1, K.white); p.bottom(1, K.blueDark); } }),
    c('nose', [-1.5, -0.5, 6], [3, 2, 2], (p) => p.fill(K.blue)),
    c('seat', [-1.5, 2, -4], [3, 1.5, 6], (p) => p.fill(K.navy)),
    c('bars', [-2.5, 3, 3], [5, 0.6, 0.6], (p) => p.fill(K.iron)),
    c('stem', [-0.4, 2, 2.6], [0.8, 1.5, 0.8], (p) => p.fill(K.iron)),
  ],
};
const yacht = {
  name: 'yacht', seed: 929,
  root: [
    c('hull', [-7, -2.5, -22], [14, 6, 44], (p) => { p.fill(K.white); if (p.side) { p.row(2, K.navy); p.bottom(2, K.navy); } if (p.f === 'up') { p.fill(K.woodLit); for (let x = 1; x < p.w; x += 2) p.col(x, K.wood); } }),
    c('bow', [-4.5, -1.5, 22], [9, 4.5, 5], (p) => { p.fill(K.white); if (p.side) p.row(1, K.navy); }),
    c('deck_1', [-5.5, 3.5, -16], [11, 6, 22], (p) => { p.fill(K.white); p.bevel(null, K.whiteShade); if (p.side) p.rect(1, 1, p.w - 2, 2, K.navy); }),
    c('deck_2', [-4.5, 9.5, -12], [9, 5, 13], (p) => { p.fill(K.white); p.bevel(null, K.whiteShade); if (p.side) p.rect(1, 1, p.w - 2, 2, K.navy); }),
    c('mast', [-0.4, 14.5, -6], [0.8, 6, 0.8], (p) => p.fill(K.ironLit)),
    g('glow', [0, 6, 0], [lit('cabin_l', [-5.7, 5, -12], [0.3, 1.8, 14]), lit('cabin_r', [5.4, 5, -12], [0.3, 1.8, 14]), lit('top_light', [-0.6, 20.5, -6.6], [1.2, 1.2, 1.2], K.lampLit)]),
  ],
};

// A swimming raft: a floating wooden platform with a ladder, a diving board and a rubber ring.
const swimraft = {
  name: 'swimraft', seed: 930,
  root: [
    c('float', [-7, -2, -7], [14, 2.5, 14], (p) => { p.fill(K.white); p.bottom(1, K.whiteShade); }),
    c('deck', [-7.5, 0.5, -7.5], [15, 1, 15], (p) => { p.fill(K.wood); for (let x = 1; x < p.w; x += 3) p.col(x, K.woodDark); }),
    c('board_post', [-1, 1.5, -6], [2, 3, 2], (p) => p.fill(K.white)),
    c('board', [-1.5, 4.5, -6], [3, 0.6, 12], (p) => { p.fill(K.blue); p.col(0, K.white); }),
    c('ladder_l', [5, -2, 7], [0.5, 4, 0.5], (p) => p.fill(K.ironLit)), c('ladder_r', [2.5, -2, 7], [0.5, 4, 0.5], (p) => p.fill(K.ironLit)),
    c('ring_n', [7.5, -0.6, -5], [5, 1.4, 1.4], (p) => { p.fill(K.orange); p.col(0, K.white); }),
    c('ring_s', [7.5, -0.6, -1.4], [5, 1.4, 1.4], (p) => { p.fill(K.orange); p.col(p.w - 1, K.white); }),
    c('ring_w', [7.5, -0.6, -3.6], [1.4, 1.4, 2.2], (p) => p.fill(K.orange)),
    c('ring_e', [11.1, -0.6, -3.6], [1.4, 1.4, 2.2], (p) => p.fill(K.orange)),
  ],
};

export const coastModels = [
  beach, umbrella, lifeguard, beachhuts,
  townhouse('townhouse_a', K.mint, K.roofA, 931), townhouse('townhouse_b', K.lilac, K.roofB, 932), townhouse('townhouse_c', K.yellow, K.roofC, 933),
  ferriswheel, cliffisle, speedboat, jetski, yacht, swimraft,
];
