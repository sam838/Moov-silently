// The ocean's surroundings (ocean v2): a fishing harbour, a lighthouse keeper's island, a shipwreck on a reef,
// a cargo barge, gulls overhead, and starfish, shells and coral on the sandy shallows.
// Our own models; sea things are authored with the waterline at y = 0 (16 units = one tile, front = +Z).
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const S = H({
  wood: '#8a6a48', woodDark: '#5f4630', woodLit: '#a8875f', wet: '#4a3a2a', rope: '#d9c48c', ropeDark: '#a8935e',
  white: '#f2efe6', whiteShade: '#c9c4b8', red: '#c8352e', redDark: '#8f2420', blue: '#3a6fa8', blueDark: '#28507a', yellow: '#f2c230',
  orange: '#e8862b', green: '#3f8a5a', greenDark: '#2a6a40', teal: '#2f8a8a', iron: '#4a4648', ironLit: '#6a6568',
  rock: '#6b6f76', rockDark: '#4a4e55', rockLit: '#8a8f97', moss: '#4f7a4a', sand: '#e9d6a0', net: '#7a8a6a', netDark: '#55634a',
  glass: '#a9d4e8', lamp: '#ffe9a8', gull: '#f6f4ee', gullShade: '#c9c9c4', wingTip: '#3a3a3e', beak: '#f2b630',
  coralPink: '#f27a8a', coralOrange: '#f2a03a', coralPurple: '#9a6ad6', star: '#e8662b', starLit: '#f2925a', shell: '#f2d9c4', shellDark: '#d9a88a',
});
const planksX = (p) => { p.fill(S.wood); for (let x = 2; x < p.w; x += 3) p.col(x, S.woodDark); p.noise([S.woodLit], 0.06); };
const pilePaint = (p) => { p.fill(S.woodDark); p.bottom(Math.floor(p.h * 0.55), S.wet); p.col(0, S.wood); };

// One tile of wooden pier: plank deck on four piles that go down into the water.
const pier = {
  name: 'pier', seed: 901,
  root: [
    c('deck', [-8, 2, -8], [16, 1.4, 16], (p) => { if (p.f === 'up') { planksX(p); return; } p.fill(S.woodDark); p.top(1, S.wood); }),
    ...[[-7.5, -7.5], [6, -7.5], [-7.5, 6], [6, 6]].map(([x, z], i) => c(`pile_${i}`, [x, -10, z], [1.5, 12.5, 1.5], pilePaint)),
    c('bollard', [5, 3.4, -1], [2, 2, 2], (p) => { p.fill(S.iron); p.top(1, S.ironLit); }),
  ],
};

// A small fishing boat: blue hull with a red stripe, a white wheelhouse, a little mast with a net boom.
const fishingboat = {
  name: 'fishingboat', seed: 902,
  root: [
    c('hull', [-5, -2.5, -12], [10, 5, 24], (p) => { p.fill(S.blue); if (p.side) { p.top(1, S.white); p.row(2, S.red); p.bottom(2, S.blueDark); } if (p.f === 'up') { p.fill(S.wood); for (let x = 1; x < p.w; x += 2) p.col(x, S.woodDark); } }),
    c('bow', [-3.5, -1.5, 12], [7, 4, 3], (p) => { p.fill(S.blue); if (p.side) p.top(1, S.white); }),
    c('cabin', [-3.5, 2.5, -4], [7, 7, 7], (p) => { p.fill(S.white); p.bevel(null, S.whiteShade); if (p.side) p.rect(1, 1, p.w - 2, 2, S.glass); }),
    c('cabin_roof', [-4, 9.5, -4.5], [8, 1, 8], (p) => p.fill(S.red)),
    c('mast', [-0.5, 2.5, 6], [1, 13, 1], (p) => p.fill(S.woodDark)),
    c('boom', [-0.4, 12, -6], [0.8, 0.8, 13], (p) => p.fill(S.woodDark), { rot: [-18, 0, 0], origin: [0, 12.4, 6] }),
    c('net', [-3, 2.5, -11], [6, 2, 5], (p) => { p.fill(S.net); p.noise([S.netDark, S.rope], 0.35); }),
    c('float', [3.5, 4.5, -10], [1.5, 1.5, 1.5], (p) => p.fill(S.orange)),
    g('glow', [0, 15, 6], [c('lamp', [-0.6, 15, 5.4], [1.2, 1.2, 1.2], (p) => p.fill(S.lamp))]),
  ],
};

// A cargo barge loaded with shipping containers.
const container = (name, x, y, z, col, dark) => c(name, [x, y, z], [7, 6, 15], (p) => { p.fill(col); if (p.side) for (let i = 1; i < p.w; i += 2) p.col(i, dark); if (p.f === 'up') p.noise([dark], 0.1); });
const cargobarge = {
  name: 'cargobarge', seed: 903,
  root: [
    c('hull', [-12, -3, -26], [24, 6, 52], (p) => { p.fill(S.iron); if (p.side) { p.top(1, S.ironLit); p.row(2, S.red); p.bottom(2, S.redDark); } if (p.f === 'up') p.fill(S.ironLit); }),
    c('bridge', [-8, 3, -26], [16, 12, 8], (p) => { p.fill(S.white); p.bevel(null, S.whiteShade); if (p.f === 'south') p.rect(1, 2, p.w - 2, 3, S.glass); }),
    c('funnel', [-2, 15, -24], [4, 6, 4], (p) => { p.fill(S.red); p.top(2, S.iron); }),
    container('box_1', -10, 3, -16, S.red, S.redDark), container('box_2', -2.5, 3, -16, S.blue, S.blueDark), container('box_3', 4.5, 3, -16, S.green, S.greenDark),
    container('box_4', -10, 3, 1, S.orange, S.redDark), container('box_5', -2.5, 3, 1, S.teal, S.blueDark), container('box_6', 4.5, 3, 1, S.yellow, S.orange),
    container('box_7', -6, 9, -16, S.blue, S.blueDark), container('box_8', 1, 9, 1, S.red, S.redDark),
  ],
};

// A wreck on the reef: half a hull, tipped over, a broken mast, rocks around it, a torn sail.
const rockPaint = (p) => { p.fill(S.rock); p.noise([S.rockLit, S.rockDark], 0.25); if (p.f === 'up') p.noise([S.moss], 0.25); };
const shipwreck = {
  name: 'shipwreck', seed: 904,
  root: [
    g('hull', [0, 0, 0], [
      c('keel', [-6, -6, -16], [12, 10, 28], (p) => { p.fill(S.wood); for (let y = 1; y < p.h; y += 2) p.row(y, S.woodDark); p.noise([S.wet, S.moss], 0.12); if (p.f === 'south' || p.f === 'north') p.rect(3, 2, 3, 4, S.wet); }, { rot: [8, 0, 28], origin: [0, -2, 0] }),
      c('deck', [-5.5, 4, -15], [11, 1, 20], planksX, { rot: [8, 0, 28], origin: [0, -2, 0] }),
      c('mast', [-0.75, 5, -4], [1.5, 16, 1.5], (p) => p.fill(S.woodDark), { rot: [-30, 0, 48], origin: [0, 5, -3] }),
      c('sail', [0.5, 12, -9], [0.4, 7, 8], (p) => { p.fill(S.whiteShade); p.noise([S.white, S.wet], 0.3); }, { rot: [-30, 0, 48], origin: [0, 5, -3] }),
    ]),
    c('rock_a', [-14, -6, -6], [9, 10, 10], rockPaint),
    c('rock_b', [7, -6, 4], [8, 8, 9], rockPaint),
    c('rock_c', [-4, -6, 10], [7, 6, 7], rockPaint),
  ],
};

// Lobster pots and a pile of net, for the pier.
const lobsterpot = {
  name: 'lobsterpot', seed: 905,
  root: [
    c('pot_a', [-3, 0, -2], [5, 4, 4], (p) => { p.fill(S.woodLit); for (let x = 0; x < p.w; x += 2) p.col(x, S.woodDark); }),
    c('pot_b', [-2, 4, -1.5], [4, 3, 3], (p) => { p.fill(S.woodLit); for (let x = 0; x < p.w; x += 2) p.col(x, S.woodDark); }),
    c('netpile', [2.5, 0, -1], [4, 2, 4], (p) => { p.fill(S.net); p.noise([S.netDark, S.rope], 0.4); }),
    c('buoy', [3, 2, 0], [1.5, 1.5, 1.5], (p) => p.fill(S.orange)),
  ],
};

// A gull with its wings out (it circles above the harbour).
const seagull = {
  name: 'seagull', seed: 906,
  root: [
    c('body', [-1, -1, -3], [2, 2, 5], (p) => { p.fill(S.gull); p.bottom(1, S.gullShade); }),
    c('head', [-0.8, 0, -4.5], [1.6, 1.6, 1.8], (p) => p.fill(S.gull)),
    c('beak', [-0.3, 0.2, -5.6], [0.6, 0.5, 1.2], (p) => p.fill(S.beak)),
    c('wing_l', [-7, 0, -2], [6, 0.5, 3], (p) => { p.fill(S.gull); p.col(0, S.wingTip); }, { rot: [0, 0, -12], origin: [-1, 0.25, 0] }),
    c('wing_r', [1, 0, -2], [6, 0.5, 3], (p) => { p.fill(S.gull); p.col(p.w - 1, S.wingTip); }, { rot: [0, 0, 12], origin: [1, 0.25, 0] }),
    c('tail', [-0.8, -0.3, 2], [1.6, 0.5, 2], (p) => p.fill(S.gullShade)),
  ],
};

// On the sand of the shallows: a starfish, shells, coral.
const starfish = {
  name: 'starfish', seed: 907,
  root: [
    c('core', [-1, 0, -1], [2, 0.6, 2], (p) => p.fill(S.star)),
    ...[0, 72, 144, 216, 288].map((a, i) => c(`arm_${i}`, [-0.6, 0, -3.5], [1.2, 0.5, 3], (p) => { p.fill(S.star); if (p.f === 'up') p.set(0, 0, S.starLit); }, { rot: [0, a, 0], origin: [0, 0, 0] })),
  ],
};
const shells = {
  name: 'shells', seed: 908,
  root: [
    c('shell_a', [-2, 0, -1], [2.5, 1, 2], (p) => { p.fill(S.shell); for (let x = 0; x < p.w; x += 2) p.col(x, S.shellDark); }),
    c('shell_b', [1, 0, 1], [1.5, 1.5, 1.5], (p) => { p.fill(S.shellDark); p.top(1, S.shell); }),
    c('pebble', [-0.5, 0, 2], [1.5, 0.6, 1], (p) => p.fill(S.rockLit)),
  ],
};
const coral = {
  name: 'coral', seed: 909,
  root: [
    c('pink_1', [-3, 0, -1], [1.5, 5, 1.5], (p) => p.fill(S.coralPink)),
    c('pink_2', [-4, 3, -1], [1.2, 3, 1.2], (p) => p.fill(S.coralPink), { rot: [0, 0, 30], origin: [-3, 3, 0] }),
    c('orange_1', [0, 0, 0], [3, 3, 3], (p) => { p.fill(S.coralOrange); p.noise([S.yellow], 0.25); }),
    c('purple_1', [2.5, 0, -2], [1.4, 4, 1.4], (p) => p.fill(S.coralPurple)),
    c('purple_2', [3, 2.5, -2], [1.2, 3, 1.2], (p) => p.fill(S.coralPurple), { rot: [0, 0, -30], origin: [3, 2.5, -1.5] }),
  ],
};

export const harborModels = [pier, fishingboat, cargobarge, shipwreck, lobsterpot, seagull, starfish, shells, coral];
