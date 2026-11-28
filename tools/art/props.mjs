// Scenery props for the land around the farm, one small set per place, so the world outside the fence
// feels lived in: a tractor and a pumpkin patch on the farm, a covered wagon and barrels at the ranch,
// a satellite dish and supply crates on the Moon, a sea stack and floating junk out at sea.
// Conventions as in map.mjs (16 units = one tile, authored in game orientation, the front faces +Z).
// Things that float at sea are authored with the waterline at y = 0.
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

// ---------------- farm ----------------
const TR = H({ red: '#b8352c', redLit: '#d9574a', redDark: '#86241d', tyre: '#262326', tyreLit: '#3d393c', hub: '#e7c66b', hubDark: '#b8913e', seat: '#2b2523', pipe: '#4a4648', glass: '#9fc6d9', lamp: '#fff2b0' });
const redBody = (p) => { p.fill(TR.red); p.bevel(TR.redLit, TR.redDark); };
const tyre = (p) => {
  p.fill(TR.tyre);
  if (p.side) for (let y = 0; y < p.h; y += 2) p.row(y, TR.tyreLit, 0.6); // tread
  if (p.f === 'east' || p.f === 'west') { const m = Math.floor(p.w / 2); p.rect(m - 1, Math.floor(p.h / 2) - 1, 3, 3, TR.hub); p.set(m, Math.floor(p.h / 2), TR.hubDark); }
};
const tractor = {
  name: 'tractor', seed: 601,
  root: [
    ...roundWheel('wheel_bl', [-6, 0, 1], [2.5, 8, 8], tyre), ...roundWheel('wheel_br', [3.5, 0, 1], [2.5, 8, 8], tyre),
    ...roundWheel('wheel_fl', [-5, 0, -9], [2, 4.5, 4.5], tyre), ...roundWheel('wheel_fr', [3, 0, -9], [2, 4.5, 4.5], tyre),
    c('chassis', [-3, 3, -9], [6, 3, 15], redBody),
    c('hood', [-2.5, 6, -9.5], [5, 3.5, 8], (p) => { redBody(p); if (p.f === 'north') { p.rect(1, 1, p.w - 2, 2, TR.redDark); p.set(1, 0, TR.lamp); p.set(p.w - 2, 0, TR.lamp); } }),
    c('fender_l', [-6.25, 8, 0.5], [3, 1, 9], redBody), c('fender_r', [3.25, 8, 0.5], [3, 1, 9], redBody),
    c('seat', [-1.5, 6, 2], [3, 1.5, 3], (p) => p.fill(TR.seat)),
    c('seat_back', [-1.5, 7.5, 4.5], [3, 3, 0.8], (p) => p.fill(TR.seat)),
    c('wheel', [-1, 9, -1.5], [2, 0.5, 2], (p) => p.fill(TR.seat), { rot: [-35, 0, 0], origin: [0, 9, -0.5] }),
    c('column', [-0.25, 6, -1], [0.5, 3, 0.5], (p) => p.fill(TR.pipe)),
    c('exhaust', [1.5, 9.5, -6], [0.8, 4.5, 0.8], (p) => { p.fill(TR.pipe); p.top(1, TR.tyre); }),
  ],
};

const PK = H({ orange: '#e8862b', lit: '#f6a948', dark: '#b8611c', stem: '#6b4a2e', leaf: '#4f9a3f', leafDark: '#33702b' });
const pumpkin = {
  name: 'pumpkin', seed: 602,
  root: [
    c('body', [-2.5, 0, -2.5], [5, 3.5, 5], (p) => {
      p.fill(PK.orange);
      if (p.side) { for (let x = 1; x < p.w; x += 2) p.col(x, PK.dark, 0.85); p.top(1, PK.lit); }
      if (p.f === 'up') { p.rect(1, 1, p.w - 2, p.h - 2, PK.lit); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), PK.dark); }
    }),
    c('stem', [-0.5, 3.5, -0.5], [1, 1.5, 1], (p) => p.fill(PK.stem), { rot: [0, 0, 10], origin: [0, 3.5, 0] }),
    c('leaf', [0.4, 3.5, -1.6], [2.2, 0.4, 1.6], (p) => { p.fill(PK.leaf); p.noise([PK.leafDark], 0.3); }, { rot: [0, 30, -12], origin: [0.4, 3.5, -1] }),
  ],
};

const WP = H({ bark: '#5a3d26', barkDark: '#3f2a1a', ring: '#c49a62', ringDark: '#9c7444', core: '#7a5532' });
const log = (name, x, y, z) =>
  c(name, [x, y, z], [10, 2.4, 2.4], (p) => {
    if (p.f === 'east' || p.f === 'west') { p.fill(WP.ring); p.set(1, 1, WP.core); p.row(0, WP.ringDark); p.col(0, WP.ringDark); }
    else { p.fill(WP.bark); p.streaks([WP.barkDark], 0.7, 2, 5); }
  });
const woodpile = {
  name: 'woodpile', seed: 603,
  root: [
    log('l1', -5, 0, -3.6), log('l2', -5, 0, -1.2), log('l3', -5, 0, 1.2),
    log('l4', -5, 2.4, -2.4), log('l5', -5, 2.4, 0),
    log('l6', -5, 4.8, -1.2),
  ],
};

const WL = H({ stone: '#8d8f97', stoneLit: '#a9abb3', stoneDark: '#6b6d74', mortar: '#5c5e66', wood: '#6b4a2e', woodDark: '#4f3520', woodLit: '#86603d', roof: '#8e2b26', roofDark: '#6a1f1b', water: '#2f5f8a', rope: '#c9b06a', metal: '#9aa3ad' });
const stones = (p) => {
  p.fill(WL.stone);
  for (let y = 0; y < p.h; y += 2) { p.row(y, WL.mortar, 0.25); }
  p.noise([WL.stoneLit, WL.stoneDark], 0.18);
  if (p.side) p.top(1, WL.stoneLit);
};
const well = {
  name: 'well', seed: 604,
  root: [
    c('ring', [-4, 0, -4], [8, 4, 8], (p) => { stones(p); if (p.f === 'up') { p.rect(2, 2, p.w - 4, p.h - 4, WL.water); } }),
    c('post_l', [-4, 4, -0.6], [1.2, 7, 1.2], (p) => p.grain(WL.wood, WL.woodDark, WL.woodLit)),
    c('post_r', [2.8, 4, -0.6], [1.2, 7, 1.2], (p) => p.grain(WL.wood, WL.woodDark, WL.woodLit)),
    c('axle', [-3, 8.5, -0.3], [6, 0.6, 0.6], (p) => p.fill(WL.woodDark)),
    c('rope', [-0.2, 5.5, -0.2], [0.4, 3, 0.4], (p) => p.fill(WL.rope)),
    c('bucket', [-0.9, 4.4, -0.9], [1.8, 1.6, 1.8], (p) => { p.fill(WL.metal); p.top(1, WL.woodDark); }),
    c('roof_l', [-5, 10.5, -3.5], [5.6, 0.8, 7], (p) => { p.fill(WL.roof); p.bevel(null, WL.roofDark); }, { rot: [0, 0, 28], origin: [0, 11, 0] }),
    c('roof_r', [-0.6, 10.5, -3.5], [5.6, 0.8, 7], (p) => { p.fill(WL.roof); p.bevel(null, WL.roofDark); }, { rot: [0, 0, -28], origin: [0, 11, 0] }),
  ],
};

// ---------------- desert ----------------
const SK = H({ bone: '#efe6cf', boneDark: '#c9b998', socket: '#2b2523', horn: '#d9cdb0', hornTip: '#8a7a5c' });
const skull = {
  name: 'skull', seed: 611,
  root: [
    c('head', [-2, 0, -2.5], [4, 2.5, 4], (p) => {
      p.fill(SK.bone); if (p.side) p.bottom(1, SK.boneDark);
      if (p.f === 'north') { p.rect(0, 0, 1, 1, SK.socket); p.rect(p.w - 1, 0, 1, 1, SK.socket); }
      if (p.f === 'up') { p.set(1, 1, SK.socket); p.set(p.w - 2, 1, SK.socket); }
    }),
    c('snout', [-1.25, 0, -4.5], [2.5, 1.6, 2.2], (p) => { p.fill(SK.bone); if (p.f === 'north') { p.set(0, 1, SK.socket); p.set(p.w - 1, 1, SK.socket); } }),
    c('horn_l', [-5, 1.6, -1.2], [3.2, 1, 1], (p) => { p.fill(SK.horn); if (p.side) p.col(0, SK.hornTip); }, { rot: [0, 0, -22], origin: [-2, 2, -0.7] }),
    c('horn_r', [1.8, 1.6, -1.2], [3.2, 1, 1], (p) => { p.fill(SK.horn); if (p.side) p.col(p.w - 1, SK.hornTip); }, { rot: [0, 0, 22], origin: [2, 2, -0.7] }),
  ],
};

const BR = H({ wood: '#8a5a35', woodDark: '#66401f', woodLit: '#a87447', hoop: '#3a3638', hoopLit: '#5c5658', top: '#7a4e2c' });
const staves = (p) => {
  p.fill(BR.wood);
  if (p.side) { for (let x = 2; x < p.w; x += 3) p.col(x, BR.woodDark, 0.9); p.row(1, BR.hoop); p.row(p.h - 2, BR.hoop); p.row(Math.floor(p.h / 2), BR.hoopLit); }
  if (p.f === 'up') { p.fill(BR.top); for (let y = 1; y < p.h; y += 3) p.row(y, BR.woodDark, 0.7); }
};
const barrel = {
  name: 'barrel', seed: 612,
  root: [
    c('body', [-2.5, 0, -2.5], [5, 7, 5], staves),
    c('body_b', [-2.5, 0, -2.5], [5, 7, 5], staves, { rot: [0, 45, 0] }),
    c('belly', [-2.9, 1.5, -2.9], [5.8, 4, 5.8], staves, { rot: [0, 22.5, 0] }),
  ],
};

const WG = H({ wood: '#7a5130', woodDark: '#573820', woodLit: '#96683f', canvas: '#efe6d2', canvasDark: '#cfc3a8', rib: '#8a7a5c', tyre: '#3a2a1c', spoke: '#96683f' });
const wagonWheel = (name, x, z) =>
  roundWheel(name, [x, 0, z], [1, 6, 6], (p) => {
    p.fill(WG.tyre);
    if (p.f === 'east' || p.f === 'west') { p.rect(1, 1, p.w - 2, p.h - 2, WG.woodDark); const m = Math.floor(p.w / 2); p.col(m, WG.spoke); p.row(Math.floor(p.h / 2), WG.spoke); p.set(m, Math.floor(p.h / 2), WG.tyre); }
  });
const wagon = {
  name: 'wagon', seed: 613,
  root: [
    ...wagonWheel('wh_fl', -5, -9), ...wagonWheel('wh_fr', 4, -9), ...wagonWheel('wh_bl', -5, 3), ...wagonWheel('wh_br', 4, 3),
    c('bed', [-4, 3, -10], [8, 3, 16], (p) => p.grain(WG.wood, WG.woodDark, WG.woodLit)),
    c('cover', [-4.5, 6, -9], [9, 6, 14], (p) => {
      p.fill(WG.canvas);
      if (p.side) { for (let x = 3; x < p.w; x += 4) p.col(x, WG.canvasDark, 0.9); p.bottom(1, WG.canvasDark); }
    }),
    c('cover_top', [-3.5, 12, -9], [7, 1.5, 14], (p) => { p.fill(WG.canvas); if (p.side) p.bottom(1, WG.canvasDark); }),
    c('tongue', [-0.5, 3.5, -16], [1, 1, 6.5], (p) => p.fill(WG.woodDark)),
  ],
};

const TW = H({ twig: '#9c7a4a', twigDark: '#6b5030', twigLit: '#c4a26a' });
const twigs = (p) => { p.fill(TW.twig); p.noise([TW.twigDark, TW.twigLit], 0.45); };
const tumbleweed = {
  name: 'tumbleweed', seed: 614,
  root: [
    c('a', [-2.5, 0.5, -2.5], [5, 5, 5], twigs),
    c('b', [-2.5, 0.5, -2.5], [5, 5, 5], twigs, { rot: [45, 0, 0], origin: [0, 3, 0] }),
    c('c', [-2.5, 0.5, -2.5], [5, 5, 5], twigs, { rot: [0, 0, 45], origin: [0, 3, 0] }),
  ],
};

// ---------------- moon ----------------
const MN = H({ white: '#e8e8ec', whiteDark: '#b9bbc2', grey: '#7a7c84', greyDark: '#55575e', dish: '#d4d6dc', dishDark: '#a2a5ad', red: '#d63a4a', gold: '#d9a520', goldLit: '#f2c94c', goldDark: '#9c7414', blue: '#3a6fd6', black: '#1d1d22' });
const white = (p) => { p.fill(MN.white); p.bevel(null, MN.whiteDark); };
const dish = {
  name: 'dish', seed: 621,
  root: [
    c('base', [-3, 0, -3], [6, 2, 6], (p) => { p.fill(MN.grey); p.bevel(null, MN.greyDark); }),
    c('mast', [-0.75, 2, -0.75], [1.5, 7, 1.5], white),
    g('head', [0, 9.5, 0], [
      c('dish_a', [-6, 8.5, -6], [12, 1.4, 12], (p) => {
        p.fill(MN.dish);
        if (p.f === 'up') { for (let r = 2; r < 6; r += 2) p.rect(r, r, p.w - 2 * r, 1, MN.dishDark); }
        if (p.side) p.bottom(1, MN.dishDark);
      }, { rot: [-38, 0, 0], origin: [0, 9.5, 0] }),
      c('feed_arm', [-0.3, 9.5, -0.3], [0.6, 6.5, 0.6], (p) => p.fill(MN.grey), { rot: [-38, 0, 0], origin: [0, 9.5, 0] }),
      c('feed', [-0.8, 15.5, -0.8], [1.6, 1.6, 1.6], (p) => { p.fill(MN.white); p.top(1, MN.red); }, { rot: [-38, 0, 0], origin: [0, 9.5, 0] }),
    ]),
  ],
};

const crate = {
  name: 'crate', seed: 622,
  root: [
    c('box', [-3, 0, -3], [6, 5, 6], (p) => {
      p.fill(MN.white);
      if (p.side) {
        p.bevel(null, MN.whiteDark);
        p.col(0, MN.greyDark); p.col(p.w - 1, MN.greyDark);
        p.rect(1, 1, p.w - 2, 1, MN.blue);
        if (p.f === 'south' || p.f === 'north') { p.rect(2, 3, 2, 1, MN.black); }
      }
      if (p.f === 'up') { p.rect(0, 0, p.w, 1, MN.greyDark); p.rect(0, p.h - 1, p.w, 1, MN.greyDark); }
    }),
  ],
};

const mast = {
  name: 'mast', seed: 623,
  root: [
    c('foot', [-2.5, 0, -2.5], [5, 1, 5], (p) => p.fill(MN.greyDark)),
    c('leg_a', [-0.5, 1, -0.5], [1, 22, 1], (p) => { p.fill(MN.white); for (let y = 0; y < p.h; y += 4) p.row(y, MN.red); }),
    ...Array.from({ length: 5 }, (_, i) => c(`brace_${i}`, [-1.6, 3 + i * 4, -0.25], [3.2, 0.5, 0.5], (p) => p.fill(MN.grey))),
    g('glow', [0, 23, 0], [c('beacon', [-0.8, 23, -0.8], [1.6, 1.6, 1.6], (p) => p.fill(MN.red))]),
  ],
};

const foil = (p) => { p.fill(MN.gold); p.noise([MN.goldLit, MN.goldDark], 0.35); };
const probe = {
  name: 'probe', seed: 624,
  root: [
    c('body', [-3, 3, -3], [6, 4, 6], foil),
    c('top', [-2, 7, -2], [4, 1.5, 4], (p) => p.fill(MN.white)),
    c('antenna', [-0.25, 8.5, -0.25], [0.5, 5, 0.5], (p) => p.fill(MN.grey)),
    c('panel', [3, 4.5, -0.25], [6, 3, 0.5], (p) => { p.fill(MN.blue); for (let x = 1; x < p.w; x += 2) p.col(x, MN.black, 0.5); }),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([sx, sz], i) =>
      c(`leg_${i}`, [sx * 3.2 - 0.3, 0, sz * 3.2 - 0.3], [0.6, 3.5, 0.6], (p) => p.fill(MN.grey), { rot: [sz * -15, 0, sx * 15], origin: [sx * 2.5, 3.5, sz * 2.5] })),
  ],
};

// ---------------- sea ----------------
const SS = H({ rock: '#6b6f76', rockLit: '#8a8f97', rockDark: '#4a4e55', grass: '#5a9a4a', grassDark: '#3f7a35', guano: '#f2efe6', foam: '#e8f4f8' });
const seaRock = (p) => { p.fill(SS.rock); p.noise([SS.rockLit, SS.rockDark], 0.25); if (p.side) p.bottom(1, SS.foam); if (p.f === 'up') p.noise([SS.guano], 0.12); };
const seastack = {
  name: 'seastack', seed: 631,
  root: [
    c('base', [-7, -4, -6], [14, 7, 12], seaRock, { rot: [0, 10, 0] }),
    c('mid', [-5, 3, -4], [10, 12, 8], seaRock, { rot: [0, -8, 0] }),
    c('top', [-4, 15, -3.5], [8, 6, 7], seaRock, { rot: [0, 15, 0] }),
    c('cap', [-4.5, 21, -4], [9, 1.5, 8], (p) => { p.fill(SS.grass); p.noise([SS.grassDark], 0.3); }, { rot: [0, 15, 0] }),
    c('side_rock', [6, -4, 2], [6, 6, 5], seaRock, { rot: [0, 30, 0] }),
  ],
};

const LR = H({ red: '#e0453a', white: '#fbf6ea', rope: '#e8d9a8' });
const ringPart = (name, from, size) => c(name, from, size, (p) => {
  const long = Math.max(p.w, p.h);
  p.fill(LR.white);
  for (let i = 0; i < long; i++) if (Math.floor(i / 3) % 2 === 0) (p.w >= p.h ? p.col(i, LR.red) : p.row(i, LR.red));
});
const lifering = {
  name: 'lifering', seed: 632,
  root: [
    ringPart('n', [-4, -0.6, -4], [8, 1.6, 2]), ringPart('s', [-4, -0.6, 2], [8, 1.6, 2]),
    ringPart('w', [-4, -0.6, -2], [2, 1.6, 4]), ringPart('e', [2, -0.6, -2], [2, 1.6, 4]),
    c('rope', [-4.5, 0.6, -0.3], [9, 0.3, 0.6], (p) => p.fill(LR.rope)),
  ],
};

const DL = H({ wood: '#9c8a70', woodDark: '#6f604c', woodLit: '#c4b498', ring: '#c9b48c', weed: '#3f7a35' });
const driftlog = {
  name: 'driftlog', seed: 633,
  root: [
    c('log', [-8, -1.5, -1.6], [16, 3.2, 3.2], (p) => {
      if (p.f === 'east' || p.f === 'west') { p.fill(DL.ring); p.set(1, 1, DL.woodDark); return; }
      p.fill(DL.wood); p.streaks([DL.woodDark, DL.woodLit], 0.7, 3, 7);
      if (p.f === 'south' || p.f === 'north') p.bottom(1, DL.weed, 0.6);
    }),
    c('branch', [2, 0.5, -1], [1, 4, 1], (p) => p.fill(DL.wood), { rot: [0, 0, -35], origin: [2.5, 0.5, -0.5] }),
  ],
};

// ---------------- the getaway truck ----------------
// An old open-cab farm pickup, waiting on the road outside the gate. Bessie drives, the herd rides in the
// back. Front faces +Z; each wheel is its own group (pivot on the axle) so the game can spin them;
// the headlights are in "glow" (drawn self-lit).
const TK = H({
  paint: '#3f7a8a', paintLit: '#5a9aaa', paintDark: '#2a5562', rust: '#a8603a', chrome: '#c9cfd4', chromeDark: '#8a9198',
  tyre: '#262326', tyreLit: '#3d393c', hub: '#c9cfd4', wood: '#9c6a42', woodDark: '#74492a', woodLit: '#b8845a',
  seat: '#6a3a2a', seatLit: '#8a4f38', glass: '#a9d4e8', glassLit: '#e3f6fd', lamp: '#ffe9a8', dark: '#2b2523',
});
const paintBody = (p) => { p.fill(TK.paint); p.bevel(TK.paintLit, TK.paintDark); p.noise([TK.rust], 0.025); };
const truckWheel = (name, x, z) =>
  g(name, [x + 1, 3, z], roundWheel(`${name}_tyre`, [x, 0, z - 3], [2, 6, 6], (p) => {
    p.fill(TK.tyre);
    if (p.f === 'east' || p.f === 'west') { p.rect(3, 3, p.w - 6, p.h - 6, TK.hub); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), TK.chromeDark); }
    else for (let y = 0; y < p.h; y += 2) p.row(y, TK.tyreLit, 0.7);
  }));
const truck = {
  name: 'truck', seed: 640,
  root: [
    truckWheel('wheel_fl', -9.5, 11), truckWheel('wheel_fr', 7.5, 11),
    truckWheel('wheel_rl', -9.5, -10), truckWheel('wheel_rr', 7.5, -10),
    c('chassis', [-7.5, 2.5, -16], [15, 2.5, 32], (p) => p.fill(TK.dark)),
    // the bed: plank floor, slatted wooden sides, a tailgate
    c('bed_floor', [-8.5, 5, -16], [17, 1, 15], (p) => p.grain(TK.wood, TK.woodDark, TK.woodLit)),
    c('bed_l', [-8.5, 6, -16], [1, 4, 15], (p) => { p.fill(TK.wood); for (let y = 1; y < p.h; y += 2) p.row(y, TK.woodDark); }),
    c('bed_r', [7.5, 6, -16], [1, 4, 15], (p) => { p.fill(TK.wood); for (let y = 1; y < p.h; y += 2) p.row(y, TK.woodDark); }),
    c('tailgate', [-8.5, 6, -16.5], [17, 4, 1], (p) => { p.fill(TK.wood); for (let y = 1; y < p.h; y += 2) p.row(y, TK.woodDark); }),
    // the open cab: low doors, a bench seat, a windshield, a steering wheel
    c('cab_floor', [-8, 5, -1], [16, 1, 9], paintBody),
    c('door_l', [-8.5, 6, -1], [1, 5, 8], paintBody),
    c('door_r', [7.5, 6, -1], [1, 5, 8], paintBody),
    c('seat', [-7, 6, -1], [14, 2, 4], (p) => { p.fill(TK.seat); p.top(1, TK.seatLit); }),
    c('seat_back', [-7, 8, -1.5], [14, 5, 1.5], (p) => { p.fill(TK.seat); p.top(1, TK.seatLit); }),
    c('dash', [-7.5, 6, 6], [15, 5, 2], paintBody),
    c('windshield', [-7, 11, 7], [14, 5, 0.5], (p) => { p.fill(TK.glass); p.set(1, 1, TK.glassLit); p.set(2, 1, TK.glassLit); p.row(0, TK.chrome); }, { rot: [-15, 0, 0], origin: [0, 11, 7.25] }),
    c('steer', [-5.5, 10, 4.5], [3, 3, 0.5], (p) => { p.fill(TK.dark); p.set(1, 1, TK.chrome); }, { rot: [-35, 0, 0], origin: [-4, 10, 5] }),
    // the hood, the grille, round fenders, headlights
    c('hood', [-6, 5, 8], [12, 6, 8], (p) => { paintBody(p); if (p.f === 'east' || p.f === 'west') for (let x = 2; x < p.w - 1; x += 2) p.set(x, 2, TK.paintDark); }),
    c('grille', [-5, 4.5, 16], [10, 6.5, 0.6], (p) => { p.fill(TK.chrome); for (let x = 1; x < p.w; x += 2) p.col(x, TK.chromeDark); }),
    c('bumper', [-8, 3, 16.4], [16, 1.5, 1], (p) => { p.fill(TK.chrome); p.bottom(1, TK.chromeDark); }),
    c('fender_fl', [-10, 6, 7.5], [3.5, 1.2, 7.5], paintBody), c('fender_fr', [6.5, 6, 7.5], [3.5, 1.2, 7.5], paintBody),
    c('fender_rl', [-10, 6, -13.5], [3.5, 1.2, 7.5], paintBody), c('fender_rr', [6.5, 6, -13.5], [3.5, 1.2, 7.5], paintBody),
    g('glow', [0, 9, 16], [
      c('lamp_l', [-6.5, 8, 15], [2.5, 2.5, 1.5], (p) => p.fill(TK.lamp)),
      c('lamp_r', [4, 8, 15], [2.5, 2.5, 1.5], (p) => p.fill(TK.lamp)),
    ]),
  ],
};

export const propModels = [truck,tractor, pumpkin, woodpile, well, skull, barrel, wagon, tumbleweed, dish, crate, mast, probe, seastack, lifering, driftlog];
