// Bessie's styles (the clover shop). Authored in the cow model's own Blockbench space so the game can glue
// each one to her head node: head box x -2.5..2.5, y 6.5..11 (top), z -8..-4 (face at z = -8, north).
// Eyes sit at about y 8.5..9.5, brows just above, horns at x +/-2 poking up from y 11.
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const S = H({
  straw: '#e8c66a', strawLit: '#f6dc8e', strawDark: '#b8913e', band: '#b8352c', bandDark: '#86241d',
  leaf: '#4f9a3f', leafDark: '#33702b', pink: '#f08fb0', yellow: '#f6d24a', white: '#fbf6ea', blue: '#7fb6f0', heart: '#c8a032',
  frame: '#1d1b1f', red: '#d8323f', redLit: '#f26b6b', lens: '#2c3442', lensLit: '#6d84a6', glint: '#dfe9f7',
  metal: '#b9bfc7', metalDark: '#7d848d', alien: '#7bf06b', alienDark: '#3fae36',
  mask: '#2f7fd0', maskDark: '#1d5a99', glass: '#a9dcf2', glassLit: '#e3f6fd', tube: '#f2a531', tubeDark: '#c87a14',
  gold: '#f2c230', goldLit: '#ffe78a', goldDark: '#b8860b', ruby: '#d63a4a', sapphire: '#3a6fd6',
});

const strawPaint = (p) => { p.fill(S.straw); p.weave(S.strawDark, 2); p.bevel(S.strawLit, null); };
const strawhat = {
  name: 'style_strawhat', seed: 501,
  root: [g('hat', [0, 11, -6], [
    c('brim', [-3.75, 11, -9.75], [7.5, 0.6, 7.5], strawPaint),
    c('crown', [-2.25, 11.6, -8.25], [4.5, 2.2, 4.5], strawPaint),
    c('top', [-2, 13.8, -8], [4, 0.4, 4], (p) => { p.fill(S.straw); p.weave(S.strawDark, 3); }),
    c('band', [-2.35, 11.6, -8.35], [4.7, 0.8, 4.7], (p) => { p.fill(S.band); if (p.side) p.bottom(1, S.bandDark); }),
  ])],
};

// A ring of leaves around the top of her head, with little flowers dotted on it.
const leaves = (p) => { p.fill(S.leaf); p.noise([S.leafDark], 0.3); };
const flower = (col) => (p) => { p.fill(col); if (p.f === 'up') p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), S.heart); };
const flowers = {
  name: 'style_flowers', seed: 502,
  root: [g('crown', [0, 11, -6], [
    c('ring_front', [-2.8, 10.6, -8.4], [5.6, 0.7, 0.6], leaves),
    c('ring_back', [-2.8, 10.6, -4.2], [5.6, 0.7, 0.6], leaves),
    c('ring_left', [-2.8, 10.6, -7.8], [0.6, 0.7, 3.6], leaves),
    c('ring_right', [2.2, 10.6, -7.8], [0.6, 0.7, 3.6], leaves),
    c('f1', [-2.3, 11.1, -8.6], [1.1, 0.8, 1.1], flower(S.pink)),
    c('f2', [-0.55, 11.2, -8.7], [1.1, 0.8, 1.1], flower(S.yellow)),
    c('f3', [1.2, 11.1, -8.6], [1.1, 0.8, 1.1], flower(S.white)),
    c('f4', [-3, 11.1, -6.4], [1.1, 0.8, 1.1], flower(S.blue)),
    c('f5', [1.9, 11.1, -6.2], [1.1, 0.8, 1.1], flower(S.pink)),
    c('f6', [-0.6, 11.1, -4.5], [1.1, 0.8, 1.1], flower(S.yellow)),
  ])],
};

const lensPaint = (p) => {
  p.fill(S.lens);
  if (p.f === 'north') { p.set(0, 0, S.glint); p.set(1, 0, S.lensLit); p.set(0, 1, S.lensLit); }
};
const shades = {
  name: 'style_shades', seed: 503,
  root: [g('shades', [0, 9, -8], [
    c('lens_l', [-2, 8.3, -8.5], [1.8, 1.4, 0.45], lensPaint),
    c('lens_r', [0.2, 8.3, -8.5], [1.8, 1.4, 0.45], lensPaint),
    // chunky red frames: from the high game camera the frame is what you see, not the lenses
    c('rim', [-2.2, 9.6, -8.65], [4.4, 0.6, 0.7], (p) => { p.fill(S.red); p.top(1, S.redLit); }),
    c('arm_l', [-2.85, 9.3, -8.3], [0.45, 0.5, 3.6], (p) => { p.fill(S.red); p.top(1, S.redLit); }),
    c('arm_r', [2.4, 9.3, -8.3], [0.45, 0.5, 3.6], (p) => { p.fill(S.red); p.top(1, S.redLit); }),
  ])],
};

// An alien headband: two springy stalks with glowing balls ("glow" groups are drawn self-lit).
const metal = (p) => { p.fill(S.metal); p.bevel(null, S.metalDark); };
const boppers = {
  name: 'style_boppers', seed: 504,
  root: [g('band', [0, 11, -6.5], [
    c('band_top', [-2.8, 11, -6.9], [5.6, 0.5, 0.8], metal),
    c('band_l', [-2.9, 9.6, -6.9], [0.4, 1.9, 0.8], metal),
    c('band_r', [2.5, 9.6, -6.9], [0.4, 1.9, 0.8], metal),
    c('stalk_l', [-1.7, 11.4, -6.7], [0.35, 2.8, 0.35], metal, { rot: [0, 0, 18], origin: [-1.5, 11.4, -6.5] }),
    c('stalk_r', [1.35, 11.4, -6.7], [0.35, 2.8, 0.35], metal, { rot: [0, 0, -18], origin: [1.5, 11.4, -6.5] }),
    g('glow', [0, 14, -6.5], [
      c('ball_l', [-3, 13.6, -7.15], [1.3, 1.3, 1.3], (p) => { p.fill(S.alien); p.bevel(null, S.alienDark); }),
      c('ball_r', [1.7, 13.6, -7.15], [1.3, 1.3, 1.3], (p) => { p.fill(S.alien); p.bevel(null, S.alienDark); }),
    ]),
  ])],
};

const snorkel = {
  name: 'style_snorkel', seed: 505,
  root: [g('snorkel', [0, 9, -8], [
    c('mask', [-2.3, 8.1, -8.7], [4.6, 1.9, 0.6], (p) => {
      p.fill(S.mask); p.bevel(null, S.maskDark);
      if (p.f === 'north') { p.rect(1, 1, p.w - 2, p.h - 2, S.glass); p.set(1, 1, S.glassLit); p.set(2, 1, S.glassLit); }
    }),
    c('strap_l', [-2.8, 8.7, -8.2], [0.4, 0.8, 4.4], (p) => p.fill(S.maskDark)),
    c('strap_r', [2.4, 8.7, -8.2], [0.4, 0.8, 4.4], (p) => p.fill(S.maskDark)),
    c('strap_back', [-2.8, 8.7, -4.1], [5.6, 0.8, 0.4], (p) => p.fill(S.maskDark)),
    c('tube', [2.75, 8.3, -7.2], [0.7, 5.2, 0.7], (p) => { p.fill(S.tube); p.bevel(null, S.tubeDark); if (p.side) p.top(1, S.tubeDark); }),
    c('tube_bend', [2.1, 7.6, -7.4], [1.3, 0.7, 0.7], (p) => { p.fill(S.tube); p.bevel(null, S.tubeDark); }),
  ])],
};

const goldPaint = (p) => { p.fill(S.gold); p.bevel(S.goldLit, S.goldDark); };
const crown = {
  name: 'style_crown', seed: 506,
  root: [g('crown', [0, 11, -6], [
    c('base', [-1.9, 11, -7.9], [3.8, 1, 3.8], (p) => { goldPaint(p); if (p.f === 'north') p.set(Math.floor(p.w / 2), 1, S.ruby); if (p.f === 'east' || p.f === 'west') p.set(Math.floor(p.w / 2), 1, S.sapphire); }),
    c('pt_fl', [-1.9, 12, -7.9], [0.9, 1.1, 0.9], goldPaint),
    c('pt_fr', [1, 12, -7.9], [0.9, 1.1, 0.9], goldPaint),
    c('pt_bl', [-1.9, 12, -5], [0.9, 1.1, 0.9], goldPaint),
    c('pt_br', [1, 12, -5], [0.9, 1.1, 0.9], goldPaint),
    c('pt_mid', [-0.45, 12, -7.95], [0.9, 1.5, 0.9], goldPaint),
  ])],
};

export const styleModels = [strawhat, flowers, shades, boppers, snorkel, crown];
