// Moon set pieces after the films and the real landings (our own models, generic shapes):
// the lunar rover with its umbrella dish (Apollo 15-17), science instruments left on the dust, a trail of
// boot prints, a black monolith (2001), and a giant mining harvester that crawls across the plain (Moon, 2009).
// 16 units = one tile, front = +Z, standing on the dust at y = 0.
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const F = H({
  silver: '#c9cdd4', silverDark: '#8a8f97', silverLit: '#e6e9ee', gold: '#d9a520', goldLit: '#f2c94c', goldDark: '#9c7414',
  black: '#14151a', blackLit: '#2a2c34', tyre: '#4a4c54', tyreLit: '#6a6c74', mesh: '#7a7c84', white: '#eceef2', whiteShade: '#c4c8d0',
  orange: '#f2963a', yellow: '#f2c94c', red: '#d63a4a', dust: '#a9abb3', dustDark: '#7c7e86', print: '#8a8c94', lamp: '#ffe2a0',
});

/** A round wheel in blocks: a square plus a tall and a wide bar (an octagon from the side). */
const roundWheel = (name, [x, y, z], [w, h, d], paint) => {
  const cy = y + h / 2;
  const cz = z + d / 2;
  return [
    c(`${name}_0`, [x, cy - h * 0.42, cz - d * 0.42], [w, h * 0.84, d * 0.84], paint),
    c(`${name}_1`, [x + 0.08, y, cz - d * 0.28], [w - 0.16, h, d * 0.56], paint),
    c(`${name}_2`, [x + 0.08, cy - h * 0.28, z], [w - 0.16, h * 0.56, d], paint),
  ];
};
const meshTyre = (p) => { p.fill(F.tyre); if (p.f === 'east' || p.f === 'west') { p.rect(1, 1, p.w - 2, p.h - 2, F.tyreLit); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), F.silver); } else for (let y = 0; y < p.h; y += 2) p.row(y, F.mesh, 0.7); };

// The lunar rover: an open frame, two seats, four wire-mesh wheels, the umbrella high-gain dish and the TV
// camera on its mast, gold-foil boxes on the front.
const lrv = {
  name: 'lrv', seed: 961,
  root: [
    ...roundWheel('wheel_fl', [-8, 0, 6], [2, 5, 5], meshTyre), ...roundWheel('wheel_fr', [6, 0, 6], [2, 5, 5], meshTyre),
    ...roundWheel('wheel_rl', [-8, 0, -11], [2, 5, 5], meshTyre), ...roundWheel('wheel_rr', [6, 0, -11], [2, 5, 5], meshTyre),
    c('fender_fl', [-8.5, 5, 5.5], [3, 0.6, 6], (p) => p.fill(F.orange)), c('fender_fr', [5.5, 5, 5.5], [3, 0.6, 6], (p) => p.fill(F.orange)),
    c('fender_rl', [-8.5, 5, -11.5], [3, 0.6, 6], (p) => p.fill(F.orange)), c('fender_rr', [5.5, 5, -11.5], [3, 0.6, 6], (p) => p.fill(F.orange)),
    c('chassis', [-6, 3, -12], [12, 1.2, 24], (p) => { p.fill(F.silver); for (let x = 1; x < p.w; x += 3) p.col(x, F.silverDark, 0.5); }),
    c('seat_l', [-5, 4.2, -4], [4, 1, 4], (p) => p.fill(F.silverDark)), c('seat_r', [1, 4.2, -4], [4, 1, 4], (p) => p.fill(F.silverDark)),
    c('back_l', [-5, 5.2, -4.5], [4, 3, 0.6], (p) => p.fill(F.silverDark)), c('back_r', [1, 5.2, -4.5], [4, 3, 0.6], (p) => p.fill(F.silverDark)),
    c('foil_box', [-4, 4.2, 4], [8, 3, 4], (p) => { p.fill(F.gold); p.noise([F.goldLit, F.goldDark], 0.35); }),
    c('rack', [-5, 4.2, -11.5], [10, 3, 5], (p) => { p.fill(F.silverLit); p.bevel(null, F.silverDark); }),
    c('mast', [3.5, 7, 6], [0.6, 9, 0.6], (p) => p.fill(F.silverDark)),
    c('dish', [0.5, 15, 3], [6, 0.4, 6], (p) => { p.fill(F.silverLit); if (p.f === 'up') { p.rect(2, 2, p.w - 4, p.h - 4, F.silver); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), F.silverDark); } }, { rot: [-25, 0, 0], origin: [3.8, 15, 6] }),
    c('camera', [-4.5, 7, 7], [2, 1.6, 2], (p) => { p.fill(F.white); if (p.f === 'south') p.set(1, 1, F.black); }),
    c('camera_mast', [-3.8, 4.2, 7.3], [0.6, 2.8, 0.6], (p) => p.fill(F.silverDark)),
  ],
};

// Science left on the dust (ALSEP): a central station box under a sunshade, a seismometer drum, a laser
// reflector panel, cables between them.
const alsep = {
  name: 'alsep', seed: 962,
  root: [
    c('station', [-3, 0, -2], [6, 3, 4], (p) => { p.fill(F.silverLit); p.bevel(null, F.silverDark); }),
    c('sunshade', [-3.5, 4, -2.5], [7, 0.4, 5], (p) => p.fill(F.gold), { rot: [10, 0, 0], origin: [0, 4, 0] }),
    c('shade_post', [-0.3, 3, -0.3], [0.6, 1.2, 0.6], (p) => p.fill(F.silverDark)),
    c('seismo', [5, 0, 2], [2.5, 3, 2.5], (p) => { p.fill(F.gold); p.top(1, F.goldLit); }),
    c('reflector', [-8, 1.5, 2], [4, 0.5, 3], (p) => { p.fill(F.black); for (let x = 0; x < p.w; x += 2) p.col(x, F.blackLit); }, { rot: [-35, 0, 0], origin: [-6, 1.5, 3.5] }),
    c('reflector_leg', [-6.3, 0, 3], [0.6, 2, 0.6], (p) => p.fill(F.silverDark)),
    c('cable_a', [3, 0, 1.6], [2.2, 0.2, 0.3], (p) => p.fill(F.black)),
    c('cable_b', [-5.5, 0, 1.6], [2.5, 0.2, 0.3], (p) => p.fill(F.black)),
  ],
};

// One tile of boot prints across the dust (two lines of ribbed prints, walking towards +Z).
const footprints = {
  name: 'footprints', seed: 963,
  root: [
    c('dust', [-8, 0, -8], [16, 0.15, 16], (p) => {
      p.fill(F.dust); p.noise([F.dustDark], 0.06);
      if (p.f !== 'up') return;
      for (let y = 1; y < p.h; y += 8) { p.rect(10, y, 3, 5, F.print); p.row(y + 1, F.dustDark, 0); p.rect(19, y + 4, 3, 5, F.print); }
    }),
  ],
};

// The monolith: a flat black slab, taller than the farmhouse, set in a shallow pit.
const monolith = {
  name: 'monolith', seed: 964,
  root: [
    c('pit', [-12, -0.4, -10], [24, 0.6, 20], (p) => { p.fill(F.dustDark); p.noise([F.print], 0.2); if (p.f === 'up') { p.row(0, F.dust); p.col(0, F.dust); } }),
    c('slab', [-4.5, 0, -1], [9, 40, 2], (p) => { p.fill(F.black); if (p.f === 'south' || p.f === 'west') p.col(0, F.blackLit); }),
    ...[[-9, 5], [7, 6], [-7, -6]].map(([x, z], i) => c(`lamp_${i}`, [x, 0, z], [1, 1.4, 1], (p) => p.fill(F.orange))),
  ],
};

// The harvester: a huge tracked mining machine, a scoop wheel in front throwing dust, a tall cab with lit
// windows and a big painted stripe. It crawls slowly across the far plain in the game.
const harvester = {
  name: 'harvester', seed: 965,
  root: [
    c('track_l', [-18, 0, -22], [8, 9, 44], (p) => { p.fill(F.black); if (p.side) for (let x = 0; x < p.w; x += 3) p.col(x, F.blackLit); }),
    c('track_r', [10, 0, -22], [8, 9, 44], (p) => { p.fill(F.black); if (p.side) for (let x = 0; x < p.w; x += 3) p.col(x, F.blackLit); }),
    c('body', [-12, 9, -20], [24, 18, 38], (p) => { p.fill(F.white); p.bevel(null, F.whiteShade); if (p.side) { p.rect(0, 6, p.w, 4, F.yellow); p.rect(0, 10, p.w, 1, F.black); } }),
    c('top', [-9, 27, -14], [18, 6, 22], (p) => { p.fill(F.whiteShade); if (p.side) p.row(1, F.red); }),
    c('cab', [-6, 33, 2], [12, 8, 8], (p) => { p.fill(F.white); if (p.f === 'south') p.rect(1, 2, p.w - 2, 3, F.black); }),
    c('stack_a', [-6, 33, -12], [3, 10, 3], (p) => { p.fill(F.silverDark); p.top(1, F.black); }),
    c('stack_b', [3, 33, -12], [3, 10, 3], (p) => { p.fill(F.silverDark); p.top(1, F.black); }),
    c('boom', [-3, 18, 18], [6, 4, 12], (p) => p.fill(F.yellow)),
    g('scoop', [0, 14, 31], [
      c('wheel_a', [-10, 4, 28], [20, 20, 6], (p) => { p.fill(F.silverDark); if (p.f === 'south' || p.f === 'north') { p.rect(2, 2, p.w - 4, p.h - 4, F.silver); p.col(Math.floor(p.w / 2), F.black); p.row(Math.floor(p.h / 2), F.black); } }),
      c('wheel_b', [-10, 4, 28], [20, 20, 6], (p) => { p.fill(F.silverDark); if (p.f === 'south' || p.f === 'north') p.rect(3, 3, p.w - 6, p.h - 6, F.silver); }, { rot: [0, 0, 45], origin: [0, 14, 31] }),
    ]),
    g('glow', [0, 35, 10], [c('cab_lights', [-5, 35.5, 10.05], [10, 2.5, 0.3], (p) => p.fill(F.lamp)), c('beacon', [-1, 41, 5], [2, 1.5, 2], (p) => p.fill(F.orange))]),
  ],
};

export const moonfilmModels = [lrv, alsep, footprints, monolith, harvester];
