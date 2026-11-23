// The Moon Ranch: the same sneaking, on the Moon. Grey dust, purple moon moss to hide in, a lunar
// lander for a farmhouse, a rocket where the silo should be, and the Moon is (of course) partly cheese.
// Conventions as in map.mjs (16 units = one tile, authored in game orientation, the front faces +Z).
import { c, g, hex } from './bb.mjs';
import { grassClump } from './map.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));

// ---------------- board tiles ----------------
const MO = H({
  dust: '#a9abb3', dust2: '#9b9da5', dust3: '#bcbec5', crater: '#8a8c94', craterLit: '#c9cbd1',
  rock: '#8d8f97', rock2: '#7a7c84', rockDark: '#62646b', track: '#80828a', track2: '#71737b', print: '#5c5e66',
});
const moonSides = (p) => {
  const bands = [MO.rock, MO.rock, MO.rock2, MO.rock, MO.rockDark, MO.rock2];
  for (let y = 0; y < p.h; y++) p.row(y, bands[Math.floor(y / 2) % bands.length], 0.9);
  p.top(1, MO.dust3);
};
// A crater: dark bowl, lit rim on the lower right (light comes from the upper left).
const crater = (p, cx, cy, r) => {
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y);
    if (d <= r - 1) p.set(cx + x, cy + y, MO.crater);
    else if (d <= r + 0.4) p.set(cx + x, cy + y, x + y > 0 ? MO.craterLit : MO.dust2);
  }
};
const moonTop = (p) => {
  p.fill(MO.dust);
  crater(p, 6 + Math.floor(p.rnd() * 8), 6 + Math.floor(p.rnd() * 6), 3);
  crater(p, 18 + Math.floor(p.rnd() * 6), 17 + Math.floor(p.rnd() * 6), 2);
  for (const [x, y] of [[22, 4], [4, 22], [14, 26], [27, 12]]) { p.set(x, y, MO.dust3); p.set(x + 1, y + 1, MO.dust2); }
};
const moonTile = {
  name: 'moon_tile', seed: 301,
  root: [c('block', [-7.8, -6, -7.8], [15.6, 6, 15.6], (p) => {
    if (p.f === 'up') moonTop(p);
    else if (p.f === 'down') p.fill(MO.rockDark);
    else moonSides(p);
  })],
};
// The way out: a rover track with hoof prints down the middle.
const moonPath = {
  name: 'moon_path', seed: 303,
  root: [c('block', [-7.8, -6, -7.8], [15.6, 6, 15.6], (p) => {
    if (p.f === 'down') { p.fill(MO.rockDark); return; }
    if (p.side) { moonSides(p); return; }
    p.fill(MO.track);
    for (const x0 of [3, p.w - 6]) for (let y = 0; y < p.h; y += 2) { p.rect(x0, y, 3, 1, MO.track2); }
    const hoof = (x, y) => { p.rect(x, y, 1, 2, MO.print); p.rect(x + 2, y, 1, 2, MO.print); };
    hoof(13, 4); hoof(16, 13); hoof(13, 22);
  })],
};

// Hiding spots: tall purple moon moss with glowing teal pods. Darker than the dust, so it reads at a glance.
const moonmoss = grassClump('moonmoss', H({ root: '#241a40', dark: '#3c2a6a', mid: '#5b43a0', light: '#7a62c4', tip: '#6a52b4', seed: '#7ff0e0', seedDark: '#3fb8a8' }), 277);

// ---------------- scenery ----------------
const CR = H({ teal: '#5fe0d0', tealDark: '#2f9e94', lilac: '#b49cf0', lilacDark: '#7a62c4', base: '#8d8f97' });
const crystalPaint = (light, dark) => (p) => { p.fill(light); if (p.side) { p.col(0, dark); p.bottom(1, dark); } };
const moontuft = {
  name: 'moontuft', seed: 305,
  root: [
    c('pebble_1', [-1.5, 0, -1], [2, 1, 1.5], (p) => { p.fill(MO.rock); p.bevel(MO.dust3, MO.rockDark); }, { rot: [0, 20, 0] }),
    c('pebble_2', [0.75, 0, 0.25], [1.25, 0.75, 1.25], (p) => { p.fill(MO.rock2); p.bevel(MO.craterLit, MO.rockDark); }, { rot: [0, -35, 0] }),
    c('pebble_3', [-0.25, 0, 1.25], [0.75, 0.5, 0.75], (p) => { p.fill(MO.rock); p.bevel(MO.dust3, null); }),
  ],
};

// Tall crystal spires stand in for the trees.
const spire = {
  name: 'spire', seed: 307,
  root: [
    c('base', [-3, 0, -3], [6, 2, 6], (p) => { p.fill(CR.base); p.bevel(null, MO.rockDark); }),
    g('glow', [0, 2, 0], [
      c('main', [-1.5, 2, -1.5], [3, 16, 3], crystalPaint(CR.lilac, CR.lilacDark), { rot: [0, 45, 4], origin: [0, 2, 0] }),
      c('tip', [-0.75, 18, -0.75], [1.5, 3, 1.5], crystalPaint(CR.lilac, CR.lilacDark), { rot: [0, 45, 4], origin: [0, 2, 0] }),
      c('side_1', [1.5, 2, -1], [2, 9, 2], crystalPaint(CR.teal, CR.tealDark), { rot: [0, 20, -16], origin: [2.5, 2, 0] }),
      c('side_2', [-3.5, 2, 0], [1.5, 6, 1.5], crystalPaint(CR.teal, CR.tealDark), { rot: [12, 0, 18], origin: [-2.75, 2, 0.75] }),
    ]),
  ],
};

// The Moon is partly cheese. Everybody knows this.
const CH = H({ cheese: '#f2c94c', rind: '#e0a92e', hole: '#c98f1f', holeDeep: '#a8741a' });
const cheesePaint = (p) => {
  p.fill(CH.cheese);
  if (p.side) p.top(1, CH.rind);
  for (let i = 0; i < 3; i++) {
    const x = 1 + Math.floor(p.rnd() * Math.max(1, p.w - 3)), y = 1 + Math.floor(p.rnd() * Math.max(1, p.h - 3));
    p.rect(x, y, 2, 2, CH.hole); p.set(x + 1, y + 1, CH.holeDeep);
  }
};
const cheese = {
  name: 'cheese', seed: 309,
  root: [
    c('step_1', [-5, 0, -3], [10, 2, 6], cheesePaint),
    c('step_2', [-5, 2, -3], [7, 2, 6], cheesePaint),
    c('step_3', [-5, 4, -3], [4, 2, 6], cheesePaint),
    c('step_4', [-5, 6, -3], [1.5, 1.5, 6], cheesePaint),
  ],
};

// A crater rim: low ring of grey rock around a darker floor.
const craterRing = {
  name: 'crater', seed: 311,
  root: [
    c('floor', [-5, 0, -5], [10, 0.25, 10], (p) => { p.fill(MO.crater); }),
    c('rim_n', [-6, 0, -7], [12, 1.5, 2], (p) => { p.fill(MO.rock); p.bevel(MO.dust3, MO.rockDark); }),
    c('rim_s', [-6, 0, 5], [12, 1, 2], (p) => { p.fill(MO.rock); p.bevel(MO.craterLit, MO.rockDark); }),
    c('rim_w', [-7, 0, -5], [2, 1.25, 10], (p) => { p.fill(MO.rock); p.bevel(MO.dust3, MO.rockDark); }),
    c('rim_e', [5, 0, -5], [2, 1, 10], (p) => { p.fill(MO.rock); p.bevel(MO.craterLit, MO.rockDark); }),
  ],
};

// The farmhouse: a lunar lander. Gold foil, four splayed legs, a dish, a lit window and a flag with the mark.
const LA = H({
  foil: '#d9a520', foilDark: '#a77a12', foilLit: '#f0c850', hull: '#d8dbe0', hullDark: '#a9adb5', leg: '#9aa1a8',
  pad: '#7a8088', glass: '#ffd37a', hot: '#fff1b8', frame: '#4e5862', flag: '#f3efe0', ink: '#7d2027',
});
const foil = (p) => {
  p.fill(LA.foil);
  for (let y = 1; y < p.h; y += 3) for (let x = (y % 2) * 2; x < p.w; x += 4) { p.set(x, y, LA.foilLit); p.set(x + 1, y + 1, LA.foilDark); }
};
const hull = (p) => { p.fill(LA.hull); p.bevel(null, LA.hullDark); if (p.side) for (let x = 3; x < p.w; x += 6) p.col(x, LA.hullDark, 0.6); };
const lander = {
  name: 'lander', seed: 313,
  root: [
    c('stage', [-11, 8, -11], [22, 10, 22], foil),
    c('cabin', [-8, 18, -8], [16, 10, 16], hull),
    c('hatch', [-3, 18, 8], [6, 7, 0.5], (p) => { p.fill(LA.hullDark); if (p.f === 'south') { p.col(0, LA.frame); p.col(p.w - 1, LA.frame); p.top(1, LA.frame); } }),
    c('dish_post', [-0.5, 28, -0.5], [1, 4, 1], (p) => p.fill(LA.leg)),
    c('dish', [-3.5, 32, -3.5], [7, 1, 7], (p) => { p.fill(LA.hull); if (p.f === 'up') p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), LA.frame); }, { rot: [25, 0, 0], origin: [0, 32, 0] }),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].flatMap(([sx, sz], i) => [
      c(`leg_${i}`, [sx * 12 - 0.75, 0, sz * 12 - 0.75], [1.5, 13, 1.5], (p) => p.fill(LA.leg), { rot: [sz * 18, 0, -sx * 18], origin: [sx * 12, 0, sz * 12] }),
      c(`pad_${i}`, [sx * 12 - 2, 0, sz * 12 - 2], [4, 0.75, 4], (p) => p.fill(LA.pad)),
    ]),
    c('ladder', [-1.5, 0, 11], [3, 8, 0.5], (p) => { p.fill([0, 0, 0]); for (let y = 0; y < p.h; y += 3) p.row(y, LA.leg); p.col(0, LA.leg); p.col(p.w - 1, LA.leg); }),
    c('flagpole', [15, 0, 6], [0.6, 16, 0.6], (p) => p.fill(LA.leg)),
    c('flag', [15.6, 11, 6], [7, 5, 0.3], (p) => {
      p.fill(LA.flag);
      if (p.f !== 'south' && p.f !== 'north') return;
      const cx = Math.floor(p.w / 2) - 1; // the game's mark: a cloven hoof print
      for (const [x, y] of [[-1, 2], [-1, 3], [-1, 4], [0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 4], [1, 5]]) { p.set(cx + x - 1, y + 1, LA.ink); p.set(cx + 3 - x, y + 1, LA.ink); }
    }),
    g('glow', [0, 23, 8.25], [
      c('window_l', [-7, 21, 8], [3, 3, 0.5], (p) => { p.fill(LA.glass); p.noise([LA.hot], 0.3); p.bevel(LA.frame, LA.frame); }),
      c('window_r', [4, 21, 8], [3, 3, 0.5], (p) => { p.fill(LA.glass); p.noise([LA.hot], 0.3); p.bevel(LA.frame, LA.frame); }),
    ]),
  ],
};

// Where the silo would be: a rocket, ready for a quick getaway.
const RK = H({ white: '#eceef0', shade: '#c4c8ce', red: '#c0392b', redDark: '#8e2a20', glass: '#7fd0f0', glassLit: '#c9f0ff', metal: '#6f7a86', flame: '#ffb347' });
const body = (p) => { p.fill(RK.white); if (p.side) { p.col(0, RK.shade); p.col(p.w - 1, RK.shade); } for (let y = 6; y < p.h; y += 14) p.rect(0, y, p.w, 2, RK.red); };
const rocket = {
  name: 'rocket', seed: 315,
  root: [
    c('pad', [-8, 0, -8], [16, 1.5, 16], (p) => { p.fill(RK.metal); p.bevel(RK.shade, null); }),
    c('body', [-4, 5, -4], [8, 30, 8], body),
    c('nose_1', [-3, 35, -3], [6, 4, 6], (p) => { p.fill(RK.red); p.bevel(null, RK.redDark); }),
    c('nose_2', [-1.75, 39, -1.75], [3.5, 3, 3.5], (p) => { p.fill(RK.red); p.bevel(null, RK.redDark); }),
    c('nose_3', [-0.75, 42, -0.75], [1.5, 2, 1.5], (p) => p.fill(RK.red)),
    ...[0, 120, 240].map((a, i) => c(`fin_${i}`, [-0.5, 1.5, 3.5], [1, 9, 6], (p) => { p.fill(RK.red); p.bevel(null, RK.redDark); }, { rot: [0, a, 0], origin: [0, 0, 0] })),
    c('nozzle', [-3, 1.5, -3], [6, 3.5, 6], (p) => p.fill(RK.metal)),
    c('window', [-2, 25, 3.9], [4, 4, 0.5], (p) => { p.fill(RK.glass); p.set(0, 0, RK.glassLit); p.set(1, 0, RK.glassLit); p.bevel(null, RK.metal); }),
  ],
};

// ---------------- the moon base (Galacticraft / Astroneer style landmarks) ----------------
const BA = H({ white: '#e6e8ec', shade: '#b8bcc4', dark: '#8a9099', glass: '#ffd37a', hot: '#fff1b8', frame: '#4e5862', cell: '#2f4f8f', cellLit: '#5f86c9', post: '#6f7a86', tyre: '#2b2f36', red: '#c0392b' });
// A habitat dome: stepped white rings, a band of lit windows, an airlock.
const dome = {
  name: 'dome', seed: 317,
  root: [
    c('ring_1', [-12, 0, -12], [24, 5, 24], (p) => { p.fill(BA.white); p.bevel(null, BA.shade); if (p.side) for (let x = 3; x < p.w; x += 8) p.col(x, BA.shade, 0.7); }),
    c('ring_2', [-10, 5, -10], [20, 4, 20], (p) => { p.fill(BA.white); p.bevel(null, BA.shade); }),
    c('ring_3', [-7, 9, -7], [14, 3, 14], (p) => { p.fill(BA.white); p.bevel(null, BA.shade); }),
    c('ring_4', [-4, 12, -4], [8, 2, 8], (p) => { p.fill(BA.white); p.bevel(null, BA.shade); }),
    c('beacon', [-0.75, 14, -0.75], [1.5, 2, 1.5], (p) => p.fill(BA.red)),
    c('airlock', [-3, 0, 12], [6, 6, 4], (p) => { p.fill(BA.shade); p.bevel(BA.white, BA.dark); if (p.f === 'south') { p.rect(1, 1, p.w - 2, p.h - 1, BA.frame); } }),
    g('glow', [0, 6.5, 0], [
      ...[[-10.25, 6, -3, 0.5, 2, 6], [9.75, 6, -3, 0.5, 2, 6], [-3, 6, 9.75, 6, 2, 0.5], [-3, 6, -10.25, 6, 2, 0.5]].map(([x, y, z, w, h, d], i) =>
        c(`windows_${i}`, [x, y, z], [w, h, d], (p) => { p.fill(BA.glass); for (let k = 2; k < Math.max(p.w, p.h); k += 3) { if (p.w > p.h) p.col(k, BA.frame); } p.noise([BA.hot], 0.2); })),
    ]),
  ],
};
// Solar panels on a post, tilted at the sun.
const solar = {
  name: 'solar', seed: 319,
  root: [
    c('post', [-0.5, 0, -0.5], [1, 6, 1], (p) => p.fill(BA.post)),
    c('panel', [-8, 6, -4], [16, 0.5, 8], (p) => {
      p.fill(BA.cell);
      if (p.f !== 'up') { p.fill(BA.dark); return; }
      for (let x = 0; x < p.w; x += 4) p.col(x, BA.frame);
      for (let y = 0; y < p.h; y += 4) p.row(y, BA.frame);
      for (let y = 1; y < p.h; y += 4) for (let x = 1; x < p.w; x += 4) p.set(x, y, BA.cellLit);
    }, { rot: [-25, 0, 0], origin: [0, 6, 0] }),
  ],
};
// A little six-wheeled rover, parked.
const rover = {
  name: 'rover', seed: 321,
  root: [
    c('body', [-6, 2.5, -3.5], [12, 3, 7], (p) => { p.fill(BA.white); p.bevel(null, BA.shade); if (p.f === 'up') { p.rect(2, 2, 4, 3, BA.cell); } }),
    c('mast', [3.5, 5.5, -0.5], [1, 4, 1], (p) => p.fill(BA.post)),
    c('cam', [2.75, 9.5, -1], [2.5, 1.5, 2], (p) => { p.fill(BA.shade); if (p.f === 'east') p.set(1, 1, BA.frame); }),
    c('antenna', [-4.5, 5.5, 1.5], [0.5, 5, 0.5], (p) => p.fill(BA.post)),
    ...[-4.5, 0, 4.5].flatMap((x, i) => [
      c(`wheel_l${i}`, [x - 1.25, 0, -4.75], [2.5, 2.5, 1.5], (p) => { p.fill(BA.tyre); if (p.side) p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), BA.post); }),
      c(`wheel_r${i}`, [x - 1.25, 0, 3.25], [2.5, 2.5, 1.5], (p) => { p.fill(BA.tyre); if (p.side) p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), BA.post); }),
    ]),
  ],
};

// The Moon's fence: a laser fence. Metal pylons with lit tips, two glowing beams between them.
const LZ = H({ steel: '#8a9099', steelDark: '#5e646d', steelLit: '#b4bac2', beam: '#5fe0d0', beamHot: '#c8fff8', tip: '#ff6b5b' });
const pylon = (p) => { p.fill(LZ.steel); if (p.side) { p.col(0, LZ.steelLit); p.col(p.w - 1, LZ.steelDark); for (let y = 3; y < p.h; y += 5) p.row(y, LZ.steelDark); } };
const fenceMoon = {
  name: 'fence_moon', seed: 323,
  root: [
    c('base_l', [-8, 0, -1.25], [2.5, 1, 2.5], (p) => { p.fill(LZ.steelDark); }),
    c('base_r', [5.5, 0, -1.25], [2.5, 1, 2.5], (p) => { p.fill(LZ.steelDark); }),
    c('pylon_l', [-7.5, 1, -0.75], [1.5, 8, 1.5], pylon),
    c('pylon_r', [6, 1, -0.75], [1.5, 8, 1.5], pylon),
    g('glow', [0, 5, 0], [
      c('beam_low', [-6, 3, -0.25], [12, 0.5, 0.5], (p) => { p.fill(LZ.beam); p.row(0, LZ.beamHot); }),
      c('beam_high', [-6, 6.5, -0.25], [12, 0.5, 0.5], (p) => { p.fill(LZ.beam); p.row(0, LZ.beamHot); }),
      c('tip_l', [-7.5, 9, -0.75], [1.5, 0.75, 1.5], (p) => p.fill(LZ.tip)),
      c('tip_r', [6, 9, -0.75], [1.5, 0.75, 1.5], (p) => p.fill(LZ.tip)),
    ]),
  ],
};

// The farmer's ride on the Moon: a little flying saucer (origin = the deck he stands on).
// "ufo_lights" spins in the game; the rim lights and the beam underneath glow.
const UF = H({ hull: '#b8c0cc', hullDark: '#7a8492', hullLit: '#dde3ea', rim: '#3fbfb0', seam: '#1f7f76', teal: '#7ff0e0', red: '#ff6b5b', gold: '#ffe08a', beam: '#c8fff4' });
const saucerHull = (p) => { p.fill(UF.hull); if (p.side) { p.top(1, UF.hullLit); p.bottom(1, UF.hullDark); } if (p.f === 'down') p.fill(UF.hullDark); };
const LIGHTS = [UF.teal, UF.red, UF.gold, UF.teal, UF.red, UF.gold, UF.teal, UF.red];
const ufo = {
  name: 'ufo', seed: 325,
  root: [
    c('deck', [-4.5, -0.5, -4.5], [9, 0.5, 9], (p) => { p.fill(UF.hullLit); if (p.f === 'up') { for (let x = 1; x < p.w; x += 4) p.col(x, UF.hull); } }),
    c('dome_a', [-6, -2.5, -6], [12, 2, 12], saucerHull),
    c('dome_b', [-6, -2.5, -6], [12, 2, 12], saucerHull, { rot: [0, 45, 0] }),
    c('rim_a', [-7.5, -3.25, -7.5], [15, 0.75, 15], (p) => { p.fill(UF.rim); if (p.side) p.row(0, UF.seam); }),
    c('rim_b', [-7.5, -3.25, -7.5], [15, 0.75, 15], (p) => { p.fill(UF.rim); if (p.side) p.row(0, UF.seam); }, { rot: [0, 45, 0] }),
    c('belly_a', [-4, -4.75, -4], [8, 1.5, 8], saucerHull),
    c('belly_b', [-4, -4.75, -4], [8, 1.5, 8], saucerHull, { rot: [0, 45, 0] }),
    g('glow', [0, -3, 0], [
      g('ufo_lights', [0, -2.9, 0], LIGHTS.map((col, i) => {
        const a = (i / LIGHTS.length) * Math.PI * 2;
        const x = Math.cos(a) * 7.6, z = Math.sin(a) * 7.6;
        return c(`light_${i}`, [x - 0.8, -3.6, z - 0.8], [1.6, 1.4, 1.6], (p) => p.fill(col));
      })),
      c('beam', [-2.5, -5.25, -2.5], [5, 0.5, 5], (p) => { p.fill(UF.beam); p.bevel(null, UF.teal); }),
    ]),
  ],
};

export const moonModels = [moonTile, moonPath, moonmoss, moontuft, spire, cheese, craterRing, lander, rocket, dome, solar, rover, fenceMoon, ufo];
