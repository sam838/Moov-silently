// Every Moo-ve Quietly model as Blockbench cubes + hand-placed pixel paint.
// Run: node models.mjs <repo>   -> <repo>/art/*.bbmodel and <repo>/public/models/*.glb
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, c, g, hex } from './bb.mjs';
import { mapModels } from './map.mjs';
import { desertModels } from './desert.mjs';
import { moonModels } from './moon.mjs';
import { seaModels } from './sea.mjs';
import { styleModels } from './style.mjs';
import { propModels } from './props.mjs';
import { farm2Models } from './farm2.mjs';
import { westernModels } from './western.mjs';
import { harborModels } from './harbor.mjs';
import { coastModels } from './coast.mjs';
import { moonbaseModels } from './moonbase.mjs';
import { moonfilmModels } from './moonfilm.mjs';

const repo = process.argv[2];
const preview = path.join(path.dirname(fileURLToPath(import.meta.url)), 'tex');
fs.mkdirSync(preview, { recursive: true });
const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));

// ---------------- shared paints ----------------
const wood = (C) => (p) => {
  p.grain(C.wood, C.dark, C.light);
  if (p.f === 'up' || p.f === 'down') { p.fill(C.light); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), C.dark); }
};

// ---------------- hay ----------------
const HAY = H({ base: '#e0b94f', dark: '#b88d2c', mid: '#c9a03a', light: '#f3d98a', shadow: '#9a7424', twine: '#6b4a2e', twineLit: '#8c6642', twineDark: '#4f3520', straw: '#f0d27a', tip: '#c9a03a' });
const hayBale = (ground) => (p) => {
  p.fill(HAY.base);
  if (p.f === 'east' || p.f === 'west') p.noise([HAY.dark, HAY.dark, HAY.mid, HAY.mid, HAY.light], 0.55);
  else p.streaks([HAY.dark, HAY.mid, HAY.mid, HAY.light]);
  if (ground && p.side) { p.bottom(1, HAY.shadow, 0.85); p.top(1, HAY.light, 0.5); }
};
const twine = (p) => { p.fill(HAY.twine); p.bevel(HAY.twineLit, HAY.twineDark); };
const straw = (p) => { p.fill(HAY.straw); if (p.w >= p.h) p.col(p.w - 1, HAY.tip); else p.row(p.h - 1, HAY.tip); };
const hay = {
  name: 'hay', seed: 7,
  root: [
    c('bale', [-7, 0, -5], [14, 8, 10], hayBale(true)),
    c('top', [-6.5, 8, -4.5], [13, 1, 9], hayBale(false)),
    c('twine_l', [-4, 0, -5], [1, 8, 10], twine, { inflate: 0.1 }),
    c('twine_r', [3, 0, -5], [1, 8, 10], twine, { inflate: 0.1 }),
    c('straw_1', [6, 5, -2], [3, 1, 1], straw, { rot: [0, 20, 0] }),
    c('straw_2', [-9, 3, 1], [3, 1, 1], straw, { rot: [0, -15, 0] }),
    c('straw_3', [1, 9, -2], [1, 1, 3], straw, { rot: [25, 0, 0] }),
  ],
};

// The Goat hiding in the hay: just his horn tips and one ear, sitting on the bale.
const GH = H({ horn: '#6e5f48', tip: '#4a3f30', ear: '#e9e3d3', inner: '#d9a0a0' });
const goathorns = {
  name: 'goathorns', seed: 5,
  root: [g('horns', [0, 0, 0], [
    c('horn_l', [-1.8, 8.25, -0.5], [0.75, 2.5, 0.75], (p) => { p.fill(GH.horn); p.top(1, GH.tip); }, { rot: [-30, 0, 0], origin: [-1.4, 8.5, -0.1] }),
    c('horn_r', [1.05, 8.25, -0.5], [0.75, 1.25, 0.75], (p) => { p.fill(GH.horn); if (p.f === 'up') p.fill(GH.ear); }, { rot: [-30, 0, 0], origin: [1.4, 8.5, -0.1] }),
    c('ear', [6.6, 4, 0.5], [2, 0.75, 1.25], (p) => { p.fill(GH.ear); if (p.f === 'down') p.fill(GH.inner); }, { rot: [0, 0, -35], origin: [6.6, 4.4, 1.1] }),
  ])],
};

// ---------------- fence, gate, pen ----------------
const FEN = H({ wood: '#7a5232', dark: '#5e3f26', light: '#93673f', nail: '#2b2117' });
const rail = (p) => { wood(FEN)(p); if (p.f === 'north' || p.f === 'south') for (const x of [3, 14, 26]) p.set(x * p.w / 32, Math.floor(p.h / 2), FEN.nail); };
const fence = {
  name: 'fence', seed: 3,
  root: [
    c('post_l', [-7, 0, -1], [2, 8, 2], wood(FEN)),
    c('post_m', [-1, 0, -1], [2, 8, 2], wood(FEN)),
    c('post_r', [5, 0, -1], [2, 8, 2], wood(FEN)),
    c('rail_low', [-8, 2.5, -0.5], [16, 1.25, 1], rail),
    c('rail_high', [-8, 5.5, -0.5], [16, 1.25, 1], rail),
  ],
};

const GAT = H({ wood: '#6b4a2e', dark: '#4f3520', light: '#86603d', sign: '#e8dcc4', signDark: '#cdbd9e', ink: '#2b2117', rope: '#b88d5a' });
const gate = {
  name: 'gate', seed: 4,
  root: [
    c('post_l', [-8, 0, -5.5], [1.5, 15, 1.5], wood(GAT)),
    c('post_r', [6.5, 0, -5.5], [1.5, 15, 1.5], wood(GAT)),
    c('bar', [-8.75, 13.5, -5.75], [17.5, 2, 2], wood(GAT)),
    c('rope_l', [-2.4, 12.75, -4.95], [0.3, 0.75, 0.3], (p) => p.fill(GAT.rope)),
    c('rope_r', [2.1, 12.75, -4.95], [0.3, 0.75, 0.3], (p) => p.fill(GAT.rope)),
    c('sign', [-3, 10.25, -5.1], [6, 2.5, 0.5], (p) => {
      p.fill(GAT.sign); p.bevel(null, GAT.signDark);
      if (p.f === 'south' || p.f === 'north') {
        // the game's mark, hand-painted: a cloven hoof print, two toes leaning together
        const cx = Math.floor(p.w / 2);
        for (const [x, y] of [[-3, 1], [-3, 2], [-3, 3], [-2, 0], [-2, 1], [-2, 2], [-2, 3], [-2, 4], [-1, 3], [-1, 4]]) {
          p.set(cx + x - 1, y, GAT.ink); p.set(cx - x, y, GAT.ink);
        }
      }
    }),
  ],
};

const PEN = H({ wood: '#a0683b', dark: '#86532c', light: '#b97f4c' });
const pr = wood(PEN);
const pen = {
  name: 'pen', seed: 9,
  root: [g('rails', [0, 0, 0], [
    c('post_1', [-7, 0, -7], [1, 7, 1], pr), c('post_2', [6, 0, -7], [1, 7, 1], pr),
    c('post_3', [-7, 0, 6], [1, 7, 1], pr), c('post_4', [6, 0, 6], [1, 7, 1], pr),
    c('back_low', [-6, 2, -6.9], [12, 1, 0.8], pr), c('back_high', [-6, 5, -6.9], [12, 1, 0.8], pr),
    c('front_low', [-6, 2, 6.1], [12, 1, 0.8], pr), c('front_high', [-6, 5, 6.1], [12, 1, 0.8], pr),
    c('left_low', [-6.9, 2, -6], [0.8, 1, 12], pr), c('left_high', [-6.9, 5, -6], [0.8, 1, 12], pr),
    c('right_low', [6.1, 2, -6], [0.8, 1, 12], pr), c('right_high', [6.1, 5, -6], [0.8, 1, 12], pr),
  ])],
};

// ---------------- tree, barn ----------------
const TR = H({ bark: '#4a3324', barkDark: '#3a281c', leaf: '#1f4d3a', light: '#2c6a4a', lighter: '#3a7d57', dark: '#163828' });
const leaves = (p) => {
  if (p.f === 'down') { p.fill(TR.dark); return; }
  p.fill(TR.leaf);
  if (p.f === 'up') {
    for (let y = 1; y < p.h - 1; y += 3) for (let x = (y % 2) + 1; x < p.w - 1; x += 4) { p.set(x, y, TR.light); p.set(x + 1, y, TR.lighter); p.set(x, y + 1, TR.light); }
    return;
  }
  p.top(1, TR.light); p.top(2, TR.lighter, 0.25);
  for (let x = 2; x < p.w; x += 5) { p.set(x, Math.floor(p.h / 2), TR.dark); p.set(x + 1, Math.floor(p.h / 2) + 1, TR.dark); }
  p.bottom(1, TR.dark);
};
const tree = {
  name: 'tree', px: 1, seed: 21,
  root: [
    c('trunk', [-1, 0, -1], [2, 6, 2], (p) => { p.fill(TR.bark); if (p.side) p.col(0, TR.barkDark); p.bevel(null, TR.barkDark); }),
    c('tier_1', [-7, 5, -7], [14, 6, 14], leaves),
    c('tier_2', [-5, 11, -5], [10, 6, 10], leaves, { rot: [0, 20, 0] }),
    c('tier_3', [-3, 17, -3], [6, 5, 6], leaves, { rot: [0, 40, 0] }),
    c('tip', [-1, 22, -1], [2, 3, 2], leaves, { rot: [0, 10, 0] }),
  ],
};

const BN = H({ red: '#7d2027', dark: '#651a20', light: '#8e2a31', roof: '#4a1418', roofDark: '#360e11', roofLight: '#5c1d22', trim: '#e8dcc4', door: '#3d1013', glow: '#ffd37a', hot: '#fff1b8', frame: '#3d1013' });
const planks = (p) => {
  p.fill(BN.red);
  if (p.side) { for (let x = 2; x < p.w; x += 3) p.col(x, BN.dark, 0.9); p.row(1, BN.light, 0.5); p.bottom(1, BN.dark); }
};
const walls = (p) => { planks(p); if (p.side) { p.col(0, BN.trim); p.col(p.w - 1, BN.trim); p.top(1, BN.trim); } };
const shingles = (p) => { p.fill(BN.roof); if (p.f === 'up') { for (let y = 1; y < p.h; y += 3) p.row(y, BN.roofDark, 0.9); p.noise([BN.roofLight], 0.06); } };
const barn = {
  name: 'barn', px: 1, seed: 13,
  root: [
    c('walls', [-19, 0, -16], [38, 25, 32], walls),
    c('step_1', [-16, 25, -16], [32, 3, 32], planks),
    c('step_2', [-12, 28, -16], [24, 3, 32], planks),
    c('step_3', [-8, 31, -16], [16, 3, 32], planks),
    c('step_4', [-4, 34, -16], [8, 3, 32], planks),
    c('roof_l', [-27, 41, -17.5], [27, 1.5, 35], shingles, { rot: [0, 0, 39], origin: [0, 41, 0] }),
    c('roof_r', [0, 41, -17.5], [27, 1.5, 35], shingles, { rot: [0, 0, -39], origin: [0, 41, 0] }),
    c('door', [-6, 0, 16], [12, 15, 0.5], (p) => {
      p.fill(BN.door);
      if (p.f !== 'south') return;
      p.top(1, BN.trim); p.col(0, BN.trim); p.col(p.w - 1, BN.trim); p.row(Math.floor(p.h / 2), BN.trim);
      const half = Math.floor(p.h / 2);
      for (let k = 0; k < half; k++) { const x = Math.round((k / (half - 1)) * (p.w - 1)); p.set(x, k, BN.trim); p.set(p.w - 1 - x, k, BN.trim); p.set(x, half + k, BN.trim); p.set(p.w - 1 - x, half + k, BN.trim); }
    }),
    c('loft', [-3, 26, 16], [6, 6, 0.5], (p) => { p.fill(BN.door); if (p.f === 'south') { p.top(1, BN.trim); p.bottom(1, BN.trim); p.col(0, BN.trim); p.col(p.w - 1, BN.trim); } }),
    g('glow', [12, 14.5, 16.25], [
      c('window', [9.5, 12, 16], [5, 5, 0.5], (p) => {
        p.fill(BN.glow); p.noise([BN.hot], 0.25);
        p.top(1, BN.frame); p.bottom(1, BN.frame); p.col(0, BN.frame); p.col(p.w - 1, BN.frame);
        p.row(Math.floor(p.h / 2), BN.frame); p.col(Math.floor(p.w / 2), BN.frame);
      }),
    ]),
  ],
};

// ---------------- characters (face north, -Z) ----------------
// Cow paint uses key colours the game swaps per cow: body, shade, spot, snout, snout shade.
const COW = H({ body: '#f4f1ea', shade: '#e2dccf', spot: '#1d1d1f', snout: '#f2a7b4', snoutShade: '#e08f9e', hoof: '#3a2e28', horn: '#efe6cf', hornTip: '#c9b998', eye: '#ffffff', pupil: '#111111', nostril: '#7a3b48', tuft: '#2b2523', bell: '#d9a520', bellDark: '#a77a12', strap: '#7a3b2a', brow: '#141414' });
const cowHide = (spots) => (p) => {
  p.fill(COW.body);
  if (p.side) p.bottom(1, COW.shade);
  if (p.f === 'down') { p.fill(COW.shade); return; }
  for (let i = 0; i < spots; i++) p.blob(1 + p.rnd() * (p.w - 2), 1 + p.rnd() * (p.h - 2), 1.6 + p.rnd() * 2.2, 1.4 + p.rnd() * 1.8, COW.spot);
};
const cowSpots = { north: 1, south: 1, east: 2, west: 2, up: 2, down: 0 };
const cowBody = (p) => cowHide(cowSpots[p.f])(p);
const cowLeg = (p) => { cowHide(p.f === 'east' ? 1 : 0)(p); if (p.side) p.bottom(2, COW.hoof); if (p.f === 'down') p.fill(COW.hoof); };
const cow = {
  name: 'cow', seed: 31,
  root: [g('rig', [0, 0, 0], [
    c('leg_fl', [-3, 0, -4], [2, 4, 2], cowLeg), c('leg_fr', [1, 0, -4], [2, 4, 2], cowLeg),
    c('leg_bl', [-3, 0, 2], [2, 4, 2], cowLeg), c('leg_br', [1, 0, 2], [2, 4, 2], cowLeg),
    c('body', [-3.5, 3.5, -4.5], [7, 5, 9], cowBody),
    c('udder', [-1.5, 2.75, 0.5], [3, 1, 2.5], (p) => { p.fill(COW.snout); p.bevel(null, COW.snoutShade); }),
    g('tail', [0, 8.5, 5], [
      c('tail', [-0.5, 4.5, 4.5], [1, 4, 1], (p) => { cowHide(0)(p); if (p.side) p.bottom(2, COW.tuft); if (p.f === 'down') p.fill(COW.tuft); }, { rot: [-20, 0, 0], origin: [0, 8.5, 5] }),
    ]),
    g('head', [0, 8, -4.5], [
      c('head', [-2.5, 6.5, -8], [5, 4.5, 4], (p) => {
        cowHide(p.f === 'east' ? 1 : p.f === 'up' ? 1 : 0)(p);
        if (p.f === 'north') {
          for (const x of [2, 6]) p.rect(x, 3, 2, 2, COW.eye);
          p.set(3, 4, COW.pupil); p.set(6, 4, COW.pupil);
        }
      }),
      c('snout', [-2, 6.5, -9], [4, 2.5, 1.5], (p) => {
        p.fill(COW.snout); p.bevel(null, COW.snoutShade);
        if (p.f === 'north') { p.rect(2, 1, 1, 2, COW.nostril); p.rect(5, 1, 1, 2, COW.nostril); p.bottom(1, COW.snoutShade); }
        if (p.f === 'down') p.fill(COW.snoutShade);
      }),
      c('horn_l', [-2.5, 11, -6], [1, 2, 1], (p) => { p.fill(COW.horn); p.top(1, COW.hornTip); if (p.f === 'up') p.fill(COW.hornTip); }, { rot: [0, 0, 20], origin: [-2, 11, -5.5] }),
      c('horn_r', [1.5, 11, -6], [1, 2, 1], (p) => { p.fill(COW.horn); p.top(1, COW.hornTip); if (p.f === 'up') p.fill(COW.hornTip); }, { rot: [0, 0, -20], origin: [2, 11, -5.5] }),
      c('ear_l', [-4.5, 9.5, -6], [2, 1, 1.5], (p) => { p.fill(COW.body); if (p.f === 'north') p.fill(COW.snout); }, { rot: [0, 0, -15], origin: [-2.5, 10, -5.25] }),
      c('ear_r', [2.5, 9.5, -6], [2, 1, 1.5], (p) => { p.fill(COW.body); if (p.f === 'north') p.fill(COW.snout); }, { rot: [0, 0, 15], origin: [2.5, 10, -5.25] }),
      g('brows', [0, 9.9, -8.15], [
        c('brow_l', [-2.4, 9.6, -8.4], [2, 0.6, 0.5], (p) => p.fill(COW.brow), { rot: [0, 0, -18], origin: [-1.4, 9.9, -8.15] }),
        c('brow_r', [0.4, 9.6, -8.4], [2, 0.6, 0.5], (p) => p.fill(COW.brow), { rot: [0, 0, 18], origin: [1.4, 9.9, -8.15] }),
      ]),
    ]),
    g('bell', [0, 5.5, -5.5], [
      c('strap', [-3, 5.75, -5], [6, 1, 1], (p) => p.fill(COW.strap), { inflate: 0.05 }),
      c('bell', [-1, 4, -6.25], [2, 2, 1.25], (p) => { p.fill(COW.bell); p.bottom(1, COW.bellDark); if (p.f === 'north') p.set(1, 2, COW.bellDark); }),
    ]),
  ])],
};

const FM = H({ skin: '#e7b48f', skinShade: '#d49a74', cheek: '#e08a7a', shirt: '#c0392b', shirtDark: '#962a20', plaid: '#2b1a17', denim: '#34507a', denimDark: '#283f61', denimLight: '#4a6a99', boot: '#3a2a1f', bootLight: '#5a4030', straw: '#e2c26b', strawDark: '#c4a24f', band: '#c0392b', hair: '#5a3a22', eye: '#111111', metal: '#333333', metalLight: '#555555', glass: '#ffd27a', hot: '#fff1b8', button: '#e8c547' });
const plaid = (p) => {
  p.fill(FM.shirt);
  for (let x = 1; x < p.w; x += 3) p.col(x, FM.shirtDark);
  for (let y = 1; y < p.h; y += 3) p.row(y, FM.shirtDark);
  for (let x = 1; x < p.w; x += 3) for (let y = 1; y < p.h; y += 3) p.set(x, y, FM.plaid);
};
const denim = (p) => { p.fill(FM.denim); p.bevel(FM.denimLight, FM.denimDark); if (p.f === 'north' || p.f === 'south') p.col(Math.floor(p.w / 2), FM.denimDark, 0.8); };
const farmer = {
  name: 'farmer', seed: 41,
  root: [g('rig', [0, 0, 0], [
    // legs (with boots) and the free arm hang from their own pivots, so he can really walk
    g('leg_l', [-1.5, 5, 0], [
      c('boot_l', [-2.5, 0, -2.25], [2, 1, 3], (p) => { p.fill(FM.boot); p.top(1, FM.bootLight, 0.5); }),
      c('leg_l', [-2.5, 1, -1], [2, 4, 2], denim),
    ]),
    g('leg_r', [1.5, 5, 0], [
      c('boot_r', [0.5, 0, -2.25], [2, 1, 3], (p) => { p.fill(FM.boot); p.top(1, FM.bootLight, 0.5); }),
      c('leg_r', [0.5, 1, -1], [2, 4, 2], denim),
    ]),
    c('hips', [-2.75, 5, -1.5], [5.5, 1.5, 3], (p) => { denim(p); if (p.side) p.top(1, FM.plaid); }),
    c('torso', [-2.75, 6.5, -1.5], [5.5, 4, 3], (p) => {
      plaid(p);
      if (p.f === 'north') { p.rect(2, 3, p.w - 4, p.h - 3, FM.denim); p.col(2, FM.denim); p.col(p.w - 3, FM.denim); p.set(2, 3, FM.button); p.set(p.w - 3, 3, FM.button); }
      if (p.f === 'south') { p.col(2, FM.denim); p.col(p.w - 3, FM.denim); }
    }),
    g('arm_l', [-3.5, 10.25, 0], [
      c('arm_l', [-4.25, 6.75, -0.75], [1.5, 3.75, 1.5], (p) => { plaid(p); if (p.side) p.bottom(1, FM.skin); if (p.f === 'down') p.fill(FM.skin); }),
    ]),
    c('arm_r', [2.75, 6.75, -0.75], [1.5, 3.75, 1.5], (p) => { plaid(p); if (p.side) p.bottom(1, FM.skin); if (p.f === 'down') p.fill(FM.skin); }, { rot: [60, 0, 0], origin: [3.5, 10.5, 0] }),
    c('head', [-2, 10.5, -2], [4, 4, 4], (p) => {
      p.fill(FM.skin);
      if (p.f === 'north') { p.set(2, 3, FM.eye); p.set(5, 3, FM.eye); p.set(1, 5, FM.cheek); p.set(6, 5, FM.cheek); }
      if (p.f === 'south') p.top(3, FM.hair);
      if (p.f === 'east' || p.f === 'west') p.top(2, FM.hair);
      if (p.f === 'up') p.fill(FM.hair);
    }),
    c('nose', [-0.5, 11.75, -2.5], [1, 1, 0.5], (p) => p.fill(FM.skinShade)),
    // the moustache is his whole personality
    c('stache', [-2.25, 11, -2.5], [4.5, 0.75, 0.6], (p) => p.fill(FM.hair)),
    c('stache_l', [-2.75, 10.1, -2.5], [0.75, 1.25, 0.6], (p) => p.fill(FM.hair), { rot: [0, 0, -12], origin: [-2.25, 11.2, -2.2] }),
    c('stache_r', [2, 10.1, -2.5], [0.75, 1.25, 0.6], (p) => p.fill(FM.hair), { rot: [0, 0, 12], origin: [2.25, 11.2, -2.2] }),
    c('brim', [-5.5, 14.5, -5.5], [11, 0.5, 11], (p) => { p.fill(FM.straw); p.weave(FM.strawDark); }),
    c('crown', [-2, 15, -2], [4, 2.5, 4], (p) => { p.fill(FM.straw); p.weave(FM.strawDark, 4); if (p.side) p.bottom(1, FM.band); }),
    c('handle', [3.25, 8, -3.5], [0.5, 0.75, 0.5], (p) => p.fill(FM.metal)),
    c('cap', [2.5, 7.5, -4.25], [2, 0.5, 2], (p) => { p.fill(FM.metal); p.top(1, FM.metalLight, 0.5); }),
    c('base', [2.5, 5, -4.25], [2, 0.5, 2], (p) => p.fill(FM.metal)),
    g('glow', [3.5, 6.5, -3.25], [
      c('lantern', [2.75, 5.5, -4], [1.5, 2, 1.5], (p) => { p.fill(FM.glass); p.noise([FM.hot], 0.3); if (p.side) { p.col(0, FM.metal); p.col(p.w - 1, FM.metal); } }),
    ]),
  ])],
};

const DG = H({ fur: '#9c6b3f', furDark: '#86592f', light: '#e8d2b0', ear: '#4a3020', black: '#111111', collar: '#2e86de', collarDark: '#1f5f9e', tag: '#9fd3ff' });
const fur = (p) => { p.fill(DG.fur); p.bevel(null, DG.furDark); };
const dog = {
  name: 'dog', seed: 51,
  root: [g('rig', [0, 0, 0], [
    ...[[-2, -3.25], [0.5, -3.25], [-2, 1.75], [0.5, 1.75]].map(([x, z], i) =>
      c(`leg_${i}`, [x, 0, z], [1.5, 2.5, 1.5], (p) => { fur(p); if (p.side) p.bottom(1, DG.light); if (p.f === 'down') p.fill(DG.light); })),
    c('body', [-2, 2.5, -3.5], [4, 3, 7], (p) => { fur(p); if (p.f === 'down') p.fill(DG.light); }),
    c('chest', [-1.5, 2.75, -3.75], [3, 2.25, 1], (p) => { p.fill(DG.light); }),
    g('tail', [0, 5.25, 3.5], [
      c('tail', [-0.5, 4.75, 3.25], [1, 1, 3], (p) => { fur(p); if (p.f === 'east' || p.f === 'west') p.col(p.f === 'east' ? 0 : p.w - 1, DG.light); if (p.f === 'south') p.fill(DG.light); }, { rot: [-35, 0, 0], origin: [0, 5.25, 3.5] }),
    ]),
    c('collar', [-2, 4.25, -4.25], [4, 0.75, 1.75], (p) => { p.fill(DG.collar); p.bottom(1, DG.collarDark); }, { inflate: 0.05 }),
    g('glow', [0, 3.9, -5.2], [c('tag', [-0.5, 3.4, -5.1], [1, 1, 0.4], (p) => p.fill(DG.tag))]),
    g('head', [0, 5.5, -3.5], [
      c('head', [-1.75, 4.75, -6.25], [3.5, 3, 3], (p) => {
        fur(p);
        if (p.f === 'north') { p.set(1, 2, DG.black); p.set(5, 2, DG.black); p.set(1, 1, DG.light); p.set(5, 1, DG.light); }
      }),
      c('snout', [-1, 4.75, -7.75], [2, 1.5, 1.5], (p) => { p.fill(DG.light); if (p.f === 'north') { p.rect(1, 0, 2, 1, DG.black); } if (p.f === 'up') p.row(0, DG.black); }),
      c('ear_l', [-2.5, 6, -5.25], [1, 2.5, 1.5], (p) => { p.fill(DG.ear); }, { rot: [0, 0, -20], origin: [-1.75, 7.75, -4.5] }),
      c('ear_r', [1.5, 6, -5.25], [1, 2.5, 1.5], (p) => { p.fill(DG.ear); }, { rot: [0, 0, 20], origin: [1.75, 7.75, -4.5] }),
    ]),
  ])],
};

const GT = H({ coat: '#e9e3d3', coatShade: '#d8d0bd', shade: '#cfc5ae', hoof: '#3a3029', horn: '#8c7a5e', hornDark: '#6e5f48', eye: '#e8c547', pupil: '#111111', nose: '#5a4a3c', pink: '#d9a0a0' });
const coat = (p) => {
  p.fill(GT.coat);
  if (!p.side) return;
  for (let x = 0; x < p.w; x += 2) { p.set(x, p.h - 1, GT.shade); p.set(x + 1, p.h - 2, GT.coatShade); }
};
const goatHorn = (p) => { p.fill(GT.horn); for (let y = 0; y < p.h; y += 2) p.row(y, GT.hornDark); };
const goat = {
  name: 'goat', seed: 61,
  root: [g('rig', [0, 0, 0], [
    ...[[-1.75, -2.75], [0.5, -2.75], [-1.75, 1.5], [0.5, 1.5]].map(([x, z], i) =>
      c(`leg_${i}`, [x, 0, z], [1.25, 3, 1.25], (p) => { p.fill(GT.shade); if (p.side) p.bottom(1, GT.hoof); if (p.f === 'down') p.fill(GT.hoof); })),
    c('body', [-2, 3, -3.25], [4, 3.25, 6.5], coat),
    c('tail', [-0.5, 5.5, 3], [1, 1.5, 1], coat, { rot: [30, 0, 0], origin: [0, 5.75, 3.25] }),
    g('head', [0, 6.25, -3.25], [
      c('head', [-1.25, 5.75, -6], [2.5, 3, 3], (p) => {
        coat(p);
        // sideways eyes: yellow with a black bar, near the front of each side
        const eye = (x0) => { p.rect(x0, 1, 3, 3, GT.eye); p.rect(x0, 2, 3, 1, GT.pupil); };
        if (p.f === 'east') eye(p.w - 4);
        if (p.f === 'west') eye(1);
      }),
      c('muzzle', [-0.9, 5.5, -7], [1.8, 1.6, 1], (p) => { p.fill(GT.shade); if (p.f === 'north') { p.set(0, 1, GT.nose); p.set(p.w - 1, 1, GT.nose); } }),
      g('jaw', [0, 5.25, -6], [
        c('jaw', [-0.7, 4.8, -6.9], [1.4, 0.7, 1.2], (p) => { p.fill(GT.shade); if (p.f === 'up') p.fill(GT.pink); }),
        c('beard', [-0.4, 3.2, -6.6], [0.8, 1.8, 0.8], (p) => { p.fill(GT.coatShade); p.bevel(GT.coat, null); }),
      ]),
      c('horn_l', [-1.15, 8.5, -4.9], [0.75, 2.5, 0.75], goatHorn, { rot: [35, 0, 0], origin: [-0.775, 8.5, -4.5] }),
      c('horn_r', [0.4, 8.5, -4.9], [0.75, 1.25, 0.75], (p) => { goatHorn(p); if (p.f === 'up') p.fill(GT.coat); }, { rot: [35, 0, 0], origin: [0.775, 8.5, -4.5] }),
      c('ear_l', [-3, 7, -4.75], [1.75, 0.75, 1], (p) => { p.fill(GT.coat); if (p.f === 'down') p.fill(GT.pink); }, { rot: [0, 0, 25], origin: [-1.25, 7.4, -4.25] }),
      c('ear_r', [1.25, 7, -4.75], [1.75, 0.75, 1], (p) => { p.fill(GT.coat); if (p.f === 'down') p.fill(GT.pink); }, { rot: [0, 0, -25], origin: [1.25, 7.4, -4.25] }),
    ]),
  ])],
};

const SC = H({ wood: '#7a5232', dark: '#5e3f26', light: '#93673f', shirt: '#5b7fa8', shirtDark: '#4a6a8f', patch: '#c0392b', stitch: '#e8dcc4', burlap: '#c9a66b', burlapDark: '#b08e55', ink: '#2b2117', straw: '#e2c26b', strawDark: '#c4a24f', band: '#7d2027' });
const strawP = (p) => { p.fill(SC.straw); p.streaks([SC.strawDark], 0.6, 1, 3); };
const scarecrow = {
  name: 'scarecrow', seed: 71,
  root: [g('rig', [0, 0, 0], [
    c('post', [-0.75, 0, -0.75], [1.5, 13, 1.5], wood(SC)),
    c('bar', [-6, 9, -0.5], [12, 1, 1], wood(SC)),
    c('shirt', [-3, 6.5, -1.5], [6, 4.5, 3], (p) => {
      p.fill(SC.shirt); p.bevel(null, SC.shirtDark);
      if (p.f === 'north') { p.rect(6, 3, 4, 4, SC.patch); for (const [x, y] of [[6, 3], [9, 3], [6, 6], [9, 6]]) p.set(x, y, SC.stitch); p.set(2, 2, SC.ink); p.set(2, 5, SC.ink); }
    }),
    c('sleeve_l', [-5, 8.75, -1], [2, 1.5, 2], (p) => { p.fill(SC.shirt); p.bevel(null, SC.shirtDark); }),
    c('sleeve_r', [3, 8.75, -1], [2, 1.5, 2], (p) => { p.fill(SC.shirt); p.bevel(null, SC.shirtDark); }),
    c('tuft_l', [-6.75, 8.5, -0.75], [1.5, 2, 1.5], strawP, { rot: [0, 0, 15] }),
    c('tuft_r', [5.25, 8.5, -0.75], [1.5, 2, 1.5], strawP, { rot: [0, 0, -15] }),
    c('tuft_b', [-2.5, 5.5, -1.25], [5, 1, 2.5], strawP),
    c('rope', [-1.5, 10.5, -1.5], [3, 0.75, 3], (p) => p.fill(SC.strawDark)),
    c('head', [-2.25, 11, -2.25], [4.5, 4.5, 4.5], (p) => {
      p.fill(SC.burlap); p.weave(SC.burlapDark, 2);
      if (p.f !== 'north') return;
      for (const cx of [2, 6]) for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]]) p.set(cx + dx, 3 + dy, SC.ink);
      p.rect(2, 6, 5, 1, SC.ink);
      for (const x of [2, 4, 6]) { p.set(x, 5, SC.ink); p.set(x, 7, SC.ink); }
    }),
    c('brim', [-3.75, 15.25, -3.75], [7.5, 0.5, 7.5], (p) => { p.fill(SC.straw); p.weave(SC.strawDark); }),
    c('crown', [-1.75, 15.75, -1.75], [3.5, 2, 3.5], (p) => { p.fill(SC.straw); p.weave(SC.strawDark, 4); if (p.side) p.bottom(1, SC.band); }),
    c('tip', [-0.75, 17.6, -0.75], [1.5, 1, 1.5], (p) => { p.fill(SC.straw); p.weave(SC.strawDark); }, { rot: [0, 0, -15], origin: [0, 17.6, 0] }),
  ])],
};

// ---------------- the golden cowbell (daily bonus) ----------------
// Bessie's own bell, blown up and gilded, with a red ribbon. Light from the upper left: lit rims top/left.
const GB = H({ gold: '#f2c230', lit: '#ffe78a', shine: '#fffbe0', dark: '#b8860b', deep: '#7d5a08', ribbon: '#c8352e', ribbonDark: '#8f2420', iron: '#4a4038' });
const gilt = (p) => {
  p.fill(GB.gold);
  p.bevel(GB.lit, GB.dark);
  if (p.side) {
    p.col(0, GB.lit, 0.7);
    // a vertical shine streak on the front-left faces
    if (p.f === 'south' || p.f === 'west') { const x = Math.max(1, Math.floor(p.w * 0.25)); p.col(x, GB.shine, 0.85); }
  }
  if (p.f === 'down') p.fill(GB.deep);
};
const goldbell = {
  name: 'goldbell', seed: 777,
  // A real cowbell: a flattened box that tapers to the top, flat cap, a loop for the strap, clapper below.
  // Small steps between the slabs so it reads as one smooth taper, not a stack.
  root: [g('bell', [0, 0, 0], [
    c('mouth', [-3.6, 0, -2.6], [7.2, 1, 5.2], (p) => { gilt(p); if (p.side) p.fill(GB.dark); if (p.side) p.top(1, GB.gold); }),
    c('body_1', [-3.3, 1, -2.35], [6.6, 2, 4.7], gilt),
    c('body_2', [-2.95, 3, -2.1], [5.9, 2, 4.2], gilt),
    c('body_3', [-2.6, 5, -1.85], [5.2, 1.5, 3.7], gilt),
    c('cap', [-2.8, 6.5, -2.05], [5.6, 0.8, 4.1], (p) => { p.fill(GB.dark); p.top(1, GB.gold); if (p.f === 'up') { p.fill(GB.gold); p.bevel(GB.lit, GB.dark); } }),
    c('post_l', [-1.6, 7.3, -0.45], [0.9, 1.4, 0.9], (p) => { p.fill(GB.dark); p.col(0, GB.gold); }),
    c('post_r', [0.7, 7.3, -0.45], [0.9, 1.4, 0.9], (p) => p.fill(GB.dark)),
    c('bar', [-1.6, 8.7, -0.45], [3.2, 0.9, 0.9], (p) => { p.fill(GB.gold); p.bottom(1, GB.dark); }),
    // a red ribbon bow on the front: it's a prize
    c('bow_l', [-2.4, 4.6, 1.95], [2.1, 1.5, 0.5], (p) => { p.fill(GB.ribbon); p.bevel(null, GB.ribbonDark); }, { rot: [0, 0, 16], origin: [-0.4, 5.3, 2.2] }),
    c('bow_r', [0.3, 4.6, 1.95], [2.1, 1.5, 0.5], (p) => { p.fill(GB.ribbon); p.bevel(null, GB.ribbonDark); }, { rot: [0, 0, -16], origin: [0.4, 5.3, 2.2] }),
    c('knot', [-0.5, 4.9, 2.05], [1, 0.9, 0.6], (p) => p.fill(GB.ribbonDark)),
    c('clapper', [-0.6, -0.9, -0.6], [1.2, 1.1, 1.2], (p) => { p.fill(GB.iron); p.top(1, GB.deep); }),
  ])],
};

const all = [hay, goathorns, fence, gate, pen, tree, barn, cow, farmer, dog, goat, scarecrow, goldbell, ...mapModels, ...desertModels, ...moonModels, ...seaModels, ...styleModels, ...propModels, ...farm2Models, ...westernModels, ...harborModels, ...coastModels, ...moonbaseModels, ...moonfilmModels];
// node models.mjs <repo> [name,name,...]: build only those (so models hand-edited in Blockbench are never overwritten).
const only = process.argv[3] ? new Set(process.argv[3].split(',')) : null;
for (const m of all) {
  if (only && !only.has(m.name)) continue;
  const r = build(m, {
    bbOut: path.join(repo, 'art', `${m.name}.bbmodel`),
    glbOut: path.join(repo, 'public', 'models', `${m.name}.glb`),
    pngOut: path.join(preview, `${m.name}.png`),
  });
  console.log(`${m.name.padEnd(10)} ${String(r.cubes).padStart(3)} cubes  ${r.tex}px  ${r.kb} KB`);
}
