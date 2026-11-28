// The desert ranch's surroundings (desert v2): a frontier main street on the road (saloon, general store,
// water tower), a railroad with telegraph poles behind the ranch, wagon-rut roads, Joshua trees.
// Western mood, our own models: weathered planks, painted signs with hand-pixelled letters.
// Conventions as in map.mjs (16 units = one tile, authored in game orientation, the front faces +Z).
import { c, g, hex } from './bb.mjs';


/**
 * A round wheel in blocks, the way pixel art draws a circle: a big square in the middle (it carries the
 * hub), plus a tall and a wide bar that round off its corners, so the side view is an octagon. No turned
 * blocks (those read as gears). The bars sit a hair inside, so the hub painted on the square is on top.
 */
const roundWheel = (name, [x, y, z], [w, h, d], paint) => {
  const cy = y + h / 2;
  const cz = z + d / 2;
  return [
    c(`${name}_0`, [x, cy - h * 0.42, cz - d * 0.42], [w, h * 0.84, d * 0.84], paint),
    c(`${name}_1`, [x + 0.08, y, cz - d * 0.28], [w - 0.16, h, d * 0.56], paint),
    c(`${name}_2`, [x + 0.08, cy - h * 0.28, z], [w - 0.16, h * 0.56, d], paint),
  ];
};

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const W = H({
  plank: '#9c6a42', plankDark: '#74492a', plankLit: '#b8845a', grey: '#8f8478', greyDark: '#6b6157', greyLit: '#ada193',
  paint: '#b8432e', paintDark: '#8a2f20', cream: '#e9d9b0', creamDark: '#c4b088', ink: '#2b1d12', gold: '#e7b54a',
  lamp: '#ffd27a', lampLit: '#fff0c0', glass: '#2c3442', iron: '#3a3638', ironLit: '#5c5658', roof: '#5a4636', roofDark: '#3f3026',
  dirt: '#9a6a48', dirtDark: '#7a5236', dirtLit: '#b07c56', rut: '#6a4630', gravel: '#8d8478', gravelDark: '#6f6860', steel: '#9aa1a8',
});

// A 3 x 5 pixel font for the painted signs (only the letters the signs use).
const GLYPH = {
  S: ['111', '100', '111', '001', '111'], A: ['010', '101', '111', '101', '101'], L: ['100', '100', '100', '100', '111'],
  O: ['111', '101', '101', '101', '111'], N: ['101', '111', '111', '111', '101'], T: ['111', '010', '010', '010', '010'],
  R: ['110', '101', '110', '101', '101'], E: ['111', '100', '110', '100', '111'], W: ['101', '101', '111', '111', '101'],
  ' ': ['000', '000', '000', '000', '000'],
};
/** Paint `text` centred on a face, in `col`. */
const letters = (p, text, col) => {
  const w = text.length * 4 - 1;
  const x0 = Math.floor((p.w - w) / 2);
  const y0 = Math.floor((p.h - 5) / 2);
  [...text].forEach((ch, i) => {
    const gl = GLYPH[ch] ?? GLYPH[' '];
    gl.forEach((row, y) => [...row].forEach((b, x) => b === '1' && p.set(x0 + i * 4 + x, y0 + y, col)));
  });
};
const boards = (base, dark, lit) => (p) => {
  p.fill(base);
  for (let y = 2; y < p.h; y += 3) p.row(y, dark, 0.95);
  p.noise([lit], 0.06);
  p.noise([dark], 0.05);
};
const weathered = boards(W.grey, W.greyDark, W.greyLit);
const warm = boards(W.plank, W.plankDark, W.plankLit);
const post = (p) => { p.fill(W.plankDark); p.col(0, W.plank); };
const sign = (text, bg, ink, edge) => (p) => {
  p.fill(bg);
  if (p.f === 'south') { p.row(0, edge); p.row(p.h - 1, edge); p.col(0, edge); p.col(p.w - 1, edge); letters(p, text, ink); }
};
const window = (name, from, size) => c(name, from, size, (p) => {
  p.fill(W.lamp); p.rect(Math.floor(p.w / 2), 0, 1, p.h, W.ink); p.rect(0, Math.floor(p.h / 2), p.w, 1, W.ink); p.set(0, 0, W.lampLit);
});

// ---------------- the saloon: two storeys, a balcony, swinging doors, a painted false front ----------------
const saloon = {
  name: 'saloon', seed: 801,
  root: [
    c('walls', [-14, 0, -12], [28, 24, 22], warm),
    c('roof', [-14.5, 24, -12.5], [29, 1, 23], (p) => { p.fill(W.roof); p.bottom(1, W.roofDark); }),
    // the false front: a tall flat facade with a stepped top and the sign
    c('facade', [-15, 0, 10], [30, 31, 1.5], (p) => { warm(p); if (p.f === 'south') { p.rect(0, 0, p.w, 2, W.plankDark); } }),
    c('facade_top', [-8, 31, 10], [16, 3, 1.5], warm),
    c('sign', [-11, 25, 11.6], [22, 5, 0.6], sign('SALOON', W.cream, W.paint, W.paintDark)),
    // balcony on the first floor
    c('balcony', [-15, 12, 11.5], [30, 1.2, 6], (p) => { p.fill(W.plank); for (let x = 1; x < p.w; x += 3) p.col(x, W.plankDark); }),
    c('rail', [-15, 13.2, 16.8], [30, 3, 0.6], (p) => { p.fill(W.plankDark); for (let x = 1; x < p.w; x += 2) p.col(x, W.plank, 0.9); p.top(1, W.plank); }),
    ...[-14.5, -5, 4.5, 13.5].map((x, i) => c(`post_${i}`, [x, 0, 16.4], [1.2, 12, 1.2], post)),
    // boardwalk
    c('walk', [-15.5, 0, 10], [31, 1, 9], (p) => { p.fill(W.plank); for (let x = 2; x < p.w; x += 3) p.col(x, W.plankDark); }),
    // swinging doors in a dark doorway
    c('doorway', [-3.5, 1, 11.4], [7, 10, 0.3], (p) => p.fill(W.ink)),
    c('door_l', [-3.2, 3, 11.8], [3, 5, 0.4], (p) => { p.fill(W.plankLit); for (let x = 0; x < p.w; x += 2) p.col(x, W.plankDark); }),
    c('door_r', [0.2, 3, 11.8], [3, 5, 0.4], (p) => { p.fill(W.plankLit); for (let x = 0; x < p.w; x += 2) p.col(x, W.plankDark); }),
    g('glow', [0, 8, 11.6], [
      window('win_dl', [-12, 3, 11.6], [6, 6, 0.4]),
      window('win_dr', [6, 3, 11.6], [6, 6, 0.4]),
      window('win_ul', [-11, 16, 11.6], [5, 6, 0.4]),
      window('win_ur', [6, 16, 11.6], [5, 6, 0.4]),
      c('lamp', [-0.6, 9.5, 12.6], [1.2, 1.4, 1.2], (p) => p.fill(W.lampLit)),
    ]),
  ],
};

// ---------------- the general store: a porch with an awning, crates, a painted false front ----------------
const store = {
  name: 'generalstore', seed: 802,
  root: [
    c('walls', [-12, 0, -10], [24, 16, 18], weathered),
    c('roof', [-12.5, 16, -10.5], [25, 1, 19], (p) => { p.fill(W.roof); p.bottom(1, W.roofDark); }),
    c('facade', [-13, 0, 8], [26, 22, 1.5], weathered),
    c('sign', [-10, 17, 9.6], [20, 5, 0.6], sign('STORE', W.paint, W.cream, W.paintDark)),
    c('awning', [-13, 11, 9], [26, 1, 7], (p) => { p.fill(W.cream); for (let x = 0; x < p.w; x += 4) p.rect(x, 0, 2, p.h, W.paint); }, { rot: [12, 0, 0], origin: [0, 12, 9] }),
    c('post_l', [-12.5, 0, 15], [1.2, 10.5, 1.2], post),
    c('post_r', [11.3, 0, 15], [1.2, 10.5, 1.2], post),
    c('walk', [-13.5, 0, 8], [27, 1, 9], (p) => { p.fill(W.plank); for (let x = 2; x < p.w; x += 3) p.col(x, W.plankDark); }),
    c('door', [-2.5, 1, 9.4], [5, 9, 0.4], (p) => { p.fill(W.plankDark); p.set(p.w - 2, Math.floor(p.h / 2), W.gold); }),
    c('crate_a', [6, 1, 11], [4, 4, 4], (p) => { p.fill(W.plankLit); p.col(0, W.plankDark); p.col(p.w - 1, W.plankDark); p.row(0, W.plankDark); }),
    c('crate_b', [7, 5, 11.5], [3, 3, 3], (p) => { p.fill(W.plank); p.col(0, W.plankDark); }),
    c('sack', [-10, 1, 11], [3, 4, 3], (p) => { p.fill(W.cream); p.top(1, W.creamDark); p.noise([W.creamDark], 0.15); }),
    g('glow', [0, 5, 9.4], [window('win_l', [-10, 3, 9.4], [6, 5, 0.4]), window('win_r', [4, 3, 9.4], [6, 5, 0.4])]),
  ],
};

// ---------------- the water tower: four legs, a barrel tank, a cone roof, a ladder ----------------
const watertower = {
  name: 'watertower', seed: 803,
  root: [
    ...[[-7, -7], [5.5, -7], [-7, 5.5], [5.5, 5.5]].map(([x, z], i) => c(`leg_${i}`, [x, 0, z], [1.5, 26, 1.5], post)),
    c('brace_x', [-7, 12, -0.4], [14, 1, 0.8], post, { rot: [0, 0, 30], origin: [0, 12.5, 0] }),
    c('brace_z', [-0.4, 12, -7], [0.8, 1, 14], post, { rot: [30, 0, 0], origin: [0, 12.5, 0] }),
    c('deck', [-8.5, 26, -8.5], [17, 1, 17], (p) => { p.fill(W.plankDark); for (let x = 1; x < p.w; x += 3) p.col(x, W.plank); }),
    c('tank_a', [-7.5, 27, -7.5], [15, 12, 15], (p) => { warm(p); if (p.side) { p.row(2, W.iron); p.row(p.h - 3, W.iron); } }),
    c('tank_b', [-7.5, 27, -7.5], [15, 12, 15], (p) => { warm(p); if (p.side) { p.row(2, W.iron); p.row(p.h - 3, W.iron); } }, { rot: [0, 45, 0] }),
    c('roof_a', [-8, 39, -8], [16, 2, 16], (p) => p.fill(W.roof), { rot: [0, 22.5, 0] }),
    c('roof_b', [-5.5, 41, -5.5], [11, 2, 11], (p) => p.fill(W.roof), { rot: [0, 22.5, 0] }),
    c('roof_c', [-3, 43, -3], [6, 2, 6], (p) => p.fill(W.roofDark), { rot: [0, 22.5, 0] }),
    c('spout', [6, 30, -0.5], [6, 1.2, 1.2], (p) => p.fill(W.iron), { rot: [0, 0, -30], origin: [6, 30.6, 0] }),
    c('ladder_l', [-1.6, 0, 7.6], [0.5, 27, 0.5], post),
    c('ladder_r', [1.1, 0, 7.6], [0.5, 27, 0.5], post),
    ...Array.from({ length: 8 }, (_, i) => c(`rung_${i}`, [-1.6, 2 + i * 3.2, 7.7], [3.2, 0.4, 0.4], post)),
  ],
};

// ---------------- railroad, telegraph, hitching post, wagon ruts, Joshua tree ----------------
const railtrack = {
  name: 'railtrack', seed: 804,
  root: [
    c('bed', [-8, 0, -6], [16, 0.8, 12], (p) => { p.fill(W.gravel); p.noise([W.gravelDark, W.greyLit], 0.3); }),
    ...[-6, -2, 2, 6].map((x, i) => c(`tie_${i}`, [x - 1, 0.8, -5], [2, 0.8, 10], (p) => { p.fill(W.plankDark); p.noise([W.plank], 0.15); })),
    c('rail_n', [-8, 1.6, -3.4], [16, 1, 0.8], (p) => { p.fill(W.iron); p.top(1, W.steel); }),
    c('rail_s', [-8, 1.6, 2.6], [16, 1, 0.8], (p) => { p.fill(W.iron); p.top(1, W.steel); }),
  ],
};
const telegraph = {
  name: 'telegraph', seed: 805,
  root: [
    c('pole', [-0.8, 0, -0.8], [1.6, 30, 1.6], (p) => { p.fill(W.grey); p.col(0, W.greyLit); p.noise([W.greyDark], 0.1); }),
    c('arm', [-5, 27, -0.6], [10, 1.2, 1.2], (p) => p.fill(W.greyDark)),
    ...[-4.2, -1.6, 1.6, 4.2].map((x, i) => c(`ins_${i}`, [x - 0.4, 28.2, -0.4], [0.8, 1.2, 0.8], (p) => p.fill(hex('#5aa07a')))),
  ],
};
const hitchpost = {
  name: 'hitchpost', seed: 806,
  root: [
    c('post_l', [-7, 0, -0.6], [1.2, 6, 1.2], post),
    c('post_r', [5.8, 0, -0.6], [1.2, 6, 1.2], post),
    c('rail', [-7.5, 5, -0.5], [15, 1, 1], (p) => { p.fill(W.plank); p.top(1, W.plankLit); }),
    c('rope', [2, 2.6, -0.3], [0.5, 2.4, 0.5], (p) => p.fill(W.cream)),
  ],
};
const wagontrail = {
  name: 'wagontrail', seed: 807,
  root: [
    c('trail', [-8, 0, -8], [16, 0.4, 16], (p) => {
      p.fill(W.dirt);
      p.noise([W.dirtLit, W.dirtDark], 0.2);
      if (p.f === 'up') { for (const x of [7, 8, 23, 24]) p.col(x, W.rut, 0.9); }
    }),
  ],
};
const JT = H({ bark: '#7a6a52', barkDark: '#5a4c3a', leaf: '#6a8a4a', leafDark: '#4a6a35', leafLit: '#8aaa5a' });
const spikes = (p) => { p.fill(JT.leaf); p.noise([JT.leafDark, JT.leafLit], 0.45); };
const joshuatree = {
  name: 'joshuatree', seed: 808,
  root: [
    c('trunk', [-1.2, 0, -1.2], [2.4, 12, 2.4], (p) => { p.fill(JT.bark); p.noise([JT.barkDark], 0.35); }),
    c('arm_l', [-1, 9, -1], [2, 9, 2], (p) => { p.fill(JT.bark); p.noise([JT.barkDark], 0.35); }, { rot: [0, 0, 35], origin: [0, 10, 0] }),
    c('arm_r', [-1, 9, -1], [2, 8, 2], (p) => { p.fill(JT.bark); p.noise([JT.barkDark], 0.35); }, { rot: [20, 0, -40], origin: [0, 10, 0] }),
    c('arm_b', [-1, 10, -1], [2, 7, 2], (p) => { p.fill(JT.bark); p.noise([JT.barkDark], 0.35); }, { rot: [-35, 0, 0], origin: [0, 11, 0] }),
    c('tuft_top', [-2.5, 12, -2.5], [5, 4, 5], spikes),
    c('tuft_l', [-9, 15, -2.2], [4.5, 4, 4.5], spikes),
    c('tuft_r', [5, 14.5, -0.5], [4.5, 4, 4.5], spikes),
    c('tuft_b', [-2.2, 15, -8], [4.5, 4, 4.5], spikes),
  ],
};

// ---------------- the getaway train: a little steam locomotive pulling an open cattle car ----------------
// Front faces +Z. The locomotive runs z 2..30, the cattle car z -24..-2 (the herd rides in it).
// Each wheel is its own group (pivot on the axle) so the game can spin them; the headlamp is "glow".
const TR = H({
  black: '#2b2729', blackLit: '#4a4548', red: '#a8352c', redLit: '#c9503e', redDark: '#7a241d', brass: '#d9a520', brassLit: '#f2c94c',
  wheel: '#a8352c', rim: '#3a3638', cab: '#6b3a2a', cabLit: '#8a4f38', lamp: '#ffe9a8', wood: '#8a5a35', woodDark: '#5a3d26', woodLit: '#a87447',
});
const engineMetal = (p) => { p.fill(TR.black); if (p.side) p.top(1, TR.blackLit); };
const trainWheel = (name, x, z, r = 3) =>
  g(name, [x + 1, r, z], roundWheel(`${name}_w`, [x, 0, z - r], [2, r * 2, r * 2], (p) => {
    p.fill(TR.rim);
    if (p.f === 'east' || p.f === 'west') { p.rect(1, 1, p.w - 2, p.h - 2, TR.wheel); p.col(Math.floor(p.w / 2), TR.rim); p.row(Math.floor(p.h / 2), TR.rim); }
  }));
const train = {
  name: 'train', seed: 809,
  root: [
    // locomotive
    trainWheel('wheel_l1', -6.5, 22, 2.5), trainWheel('wheel_r1', 4.5, 22, 2.5),
    trainWheel('wheel_l2', -6.5, 13, 3.5), trainWheel('wheel_r2', 4.5, 13, 3.5),
    trainWheel('wheel_l3', -6.5, 5.5, 3.5), trainWheel('wheel_r3', 4.5, 5.5, 3.5),
    c('frame', [-5.5, 3, 2], [11, 2, 28], (p) => { p.fill(TR.red); p.bevel(TR.redLit, TR.redDark); }),
    c('boiler', [-4.5, 5, 11], [9, 9, 17], (p) => { engineMetal(p); if (p.side) for (let x = 3; x < p.w; x += 6) p.col(x, TR.brass); }),
    c('smokebox', [-4, 5.5, 28], [8, 8, 2], (p) => { p.fill(TR.black); if (p.f === 'south') p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), TR.brass); }),
    c('stack', [-1.75, 14, 23], [3.5, 7, 3.5], engineMetal),
    c('stack_top', [-2.5, 21, 22.25], [5, 1.5, 5], (p) => p.fill(TR.black)),
    c('dome', [-2, 14, 15], [4, 2.5, 4], (p) => { p.fill(TR.brass); p.top(1, TR.brassLit); }),
    c('cab', [-5.5, 5, 2], [11, 12, 9], (p) => { p.fill(TR.cab); p.bevel(TR.cabLit, null); if (p.side) p.rect(2, 2, p.w - 4, 4, TR.black); }),
    c('cab_roof', [-6.5, 17, 1], [13, 1.2, 11], (p) => { p.fill(TR.black); p.top(1, TR.blackLit); }),
    c('cowcatcher', [-5, 1, 30], [10, 3, 3], (p) => { p.fill(TR.red); for (let x = 0; x < p.w; x += 2) p.col(x, TR.redDark); }, { rot: [-25, 0, 0], origin: [0, 2.5, 30] }),
    g('glow', [0, 15, 29], [c('lamp', [-1.5, 14, 28.5], [3, 2.5, 2], (p) => p.fill(TR.lamp))]),
    // coupling and the cattle car (open top, slatted sides)
    c('coupling', [-0.75, 3, -2], [1.5, 1, 4], (p) => p.fill(TR.black)),
    trainWheel('wheel_l4', -6.5, -6, 2.5), trainWheel('wheel_r4', 4.5, -6, 2.5),
    trainWheel('wheel_l5', -6.5, -20, 2.5), trainWheel('wheel_r5', 4.5, -20, 2.5),
    c('car_floor', [-6, 3, -24], [12, 2, 22], (p) => p.grain(TR.wood, TR.woodDark, TR.woodLit)),
    c('car_l', [-6.5, 5, -24], [1, 6, 22], (p) => { p.fill(TR.woodDark); for (let y = 0; y < p.h; y += 2) p.row(y, TR.wood); p.top(1, TR.woodLit); }),
    c('car_r', [5.5, 5, -24], [1, 6, 22], (p) => { p.fill(TR.woodDark); for (let y = 0; y < p.h; y += 2) p.row(y, TR.wood); p.top(1, TR.woodLit); }),
    c('car_f', [-6, 5, -3], [12, 6, 1], (p) => { p.fill(TR.woodDark); for (let y = 0; y < p.h; y += 2) p.row(y, TR.wood); }),
    c('car_b', [-6, 5, -24], [12, 6, 1], (p) => { p.fill(TR.woodDark); for (let y = 0; y < p.h; y += 2) p.row(y, TR.wood); }),
  ],
};

export const westernModels = [train,saloon, store, watertower, railtrack, telegraph, hitchpost, wagontrail, joshuatree];
