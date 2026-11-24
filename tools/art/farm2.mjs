// The farm around the field (scenery v2): what a real little farm has, so the land outside the fence reads
// as a place with jobs, not a scatter of props. Crop plots in rows, dirt paths, stone walls and hedges,
// an orchard, a tool shed with its yard, a pond. Our own models, same pixel paint as everything else.
// Conventions as in map.mjs (16 units = one tile, authored in game orientation, the front faces +Z).
import { c, g, hex } from './bb.mjs';

const H = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, hex(v)]));
const SO = H({ soil: '#6b4a2e', soilDark: '#4f3520', soilLit: '#86603d', furrow: '#3f2a18' });
const P = H({
  wheat: '#e7c66b', wheatLit: '#f6dc8e', wheatDark: '#b8913e', stalk: '#a8a04a',
  leaf: '#4f9a3f', leafLit: '#6cbf55', leafDark: '#33702b', carrot: '#e8862b',
  cabbage: '#8fcf6a', cabbageLit: '#b6e58e', cabbageDark: '#4f9a3f',
  corn: '#5aa04a', cornDark: '#3f7a35', cob: '#f2d24a', silk: '#c9a050',
});

// A tilled plot: one tile of soil, raised a little, with furrows running front to back.
const soilBed = (name = 'bed') =>
  c(name, [-7.5, 0, -7.5], [15, 1.5, 15], (p) => {
    p.fill(SO.soil);
    if (p.f === 'up') { for (let x = 1; x < p.w; x += 3) p.col(x, SO.furrow); p.noise([SO.soilLit, SO.soilDark], 0.12); }
    if (p.side) { p.top(1, SO.soilLit); p.noise([SO.soilDark], 0.2); }
  });
const rows = [-5.75, -2.75, 0.25, 3.25];
const plant = (name, x, z, size, h, paint) => c(name, [x - size / 2, 1.5, z - size / 2], [size, h, size], paint);

const wheatPaint = (p) => {
  p.fill(P.wheat);
  if (p.side) { for (let x = 0; x < p.w; x += 2) p.col(x, P.stalk, 0.6); p.top(1, P.wheatLit); p.bottom(1, P.wheatDark); }
  if (p.f === 'up') p.noise([P.wheatLit, P.wheatDark], 0.4);
};
const plotWheat = {
  name: 'plot_wheat', seed: 701,
  root: [soilBed(), ...rows.map((x, i) => c(`row_${i}`, [x, 1.5, -6.5], [2.2, 5 + (i % 2), 13], wheatPaint))],
};

const leafy = (p) => { p.fill(P.leaf); p.noise([P.leafLit, P.leafDark], 0.35); };
const plotCarrot = {
  name: 'plot_carrot', seed: 702,
  root: [
    soilBed(),
    ...rows.flatMap((x, i) => [-5, -1.5, 2, 5.5].map((z, j) => plant(`c_${i}_${j}`, x + 1, z, 1.6, 2.4 + ((i + j) % 2) * 0.6, (p) => { leafy(p); if (p.side) p.bottom(1, P.carrot); }))),
  ],
};

const cabbagePaint = (p) => { p.fill(P.cabbage); if (p.side) { p.bottom(1, P.cabbageDark); p.col(0, P.cabbageDark, 0.5); } if (p.f === 'up') { p.noise([P.cabbageLit], 0.3); p.set(Math.floor(p.w / 2), Math.floor(p.h / 2), P.cabbageDark); } };
const plotCabbage = {
  name: 'plot_cabbage', seed: 703,
  root: [soilBed(), ...[-4.5, 0, 4.5].flatMap((x, i) => [-4.5, 0, 4.5].map((z, j) => plant(`k_${i}_${j}`, x, z, 3, 2.4, cabbagePaint)))],
};

const cornPaint = (p) => { p.fill(P.corn); if (p.side) { for (let x = 0; x < p.w; x += 2) p.col(x, P.cornDark, 0.5); } p.noise([P.leaf], 0.15); };
const plotCorn = {
  name: 'plot_corn', seed: 704,
  root: [
    soilBed(),
    ...rows.flatMap((x, i) => [-4.5, 0, 4.5].flatMap((z, j) => [
      plant(`s_${i}_${j}`, x + 1, z, 1.6, 9 + ((i + j) % 3), cornPaint),
      c(`cob_${i}_${j}`, [x + 1.6, 6, z - 0.4], [0.9, 2, 0.9], (p) => { p.fill(P.cob); p.top(1, P.silk); }),
    ])),
  ],
};

// Flower beds for the farmer's front garden: rows of tulips in four colours, and a bed of sunflowers.
const FL = H({ stem: '#3f8a3a', stemDark: '#2a6a2c', red: '#d63a4a', redLit: '#f26b6b', yellow: '#f2c94c', yellowLit: '#ffe78a', pink: '#f08fb0', pinkLit: '#ffc2d6', purple: '#8a5ad6', purpleLit: '#b48cf0', white: '#f6f2e8', sun: '#f2b630', sunDark: '#b8781c', seed: '#5a3d26' });
const tulip = (name, x, z, col, lit) => [
  c(`${name}_stem`, [x - 0.3, 1.5, z - 0.3], [0.6, 2.2, 0.6], (p) => { p.fill(FL.stem); p.col(0, FL.stemDark); }),
  c(`${name}_leaf`, [x - 0.9, 1.5, z - 0.2], [1.8, 1, 0.4], (p) => p.fill(FL.stem)),
  c(`${name}_head`, [x - 0.75, 3.6, z - 0.75], [1.5, 1.6, 1.5], (p) => { p.fill(col); p.top(1, lit); if (p.f === 'up') p.set(0, 0, lit); }),
];
const TULIP_ROWS = [[FL.red, FL.redLit], [FL.yellow, FL.yellowLit], [FL.pink, FL.pinkLit], [FL.purple, FL.purpleLit]];
const flowerbed = {
  name: 'flowerbed', seed: 713,
  root: [
    soilBed(),
    ...rows.flatMap((x, i) => [-5, -1.7, 1.6, 4.9].flatMap((z, j) => tulip(`t_${i}_${j}`, x + 1.1, z + (i % 2) * 0.8, TULIP_ROWS[i][0], TULIP_ROWS[i][1]))),
  ],
};
const sunflowers = {
  name: 'sunflowers', seed: 714,
  root: [
    soilBed(),
    ...[-4.5, 0, 4.5].flatMap((x, i) => [-4.5, 0, 4.5].flatMap((z, j) => [
      c(`s_${i}_${j}_stem`, [x - 0.4, 1.5, z - 0.4], [0.8, 6 + ((i + j) % 2) * 1.5, 0.8], (p) => { p.fill(FL.stem); p.col(0, FL.stemDark); }),
      c(`s_${i}_${j}_head`, [x - 1.6, 7.3 + ((i + j) % 2) * 1.5, z - 1.6], [3.2, 0.8, 3.2], (p) => { p.fill(FL.sun); if (p.f === 'up') { p.rect(1, 1, p.w - 2, p.h - 2, FL.seed); } else p.bottom(1, FL.sunDark); }),
    ])),
  ],
};

// A dirt path tile: packed earth, a few pebbles, barely raised.
const D = H({ dirt: '#8a6a48', dirtLit: '#a5835c', dirtDark: '#6f5238', pebble: '#a9abb3', pebbleDark: '#7a7c84' });
const dirt = {
  name: 'dirt', seed: 705,
  root: [
    c('path', [-8, 0, -8], [16, 0.4, 16], (p) => {
      p.fill(D.dirt);
      p.noise([D.dirtLit, D.dirtDark], 0.22);
      if (p.f === 'up') for (let i = 0; i < 5; i++) { const x = Math.floor(p.rnd() * p.w), y = Math.floor(p.rnd() * p.h); p.set(x, y, D.pebble); p.set(x + 1, y, D.pebbleDark); }
    }),
  ],
};

// A dry-stone wall, one tile long.
const ST = H({ stone: '#8d8f97', lit: '#a9abb3', dark: '#6b6d74', moss: '#5a8a4a' });
const stonePaint = (p) => {
  p.fill(ST.stone);
  for (let y = 0; y < p.h; y += 2) { const off = (y / 2) % 2 ? 1 : 3; for (let x = off; x < p.w; x += 4) p.col(x, ST.dark, 0); p.row(y, ST.dark, 0.25); }
  p.noise([ST.lit, ST.dark], 0.2);
  if (p.f === 'up') p.noise([ST.moss], 0.15);
};
const stonewall = {
  name: 'stonewall', seed: 706,
  root: [
    c('base', [-8, 0, -2], [16, 3, 4], stonePaint),
    c('top_a', [-8, 3, -1.75], [7.5, 1.5, 3.5], stonePaint),
    c('top_b', [0, 3, -1.5], [8, 1.2, 3], stonePaint),
  ],
};

// A trimmed hedge, one tile long.
const HG = H({ leaf: '#2f6a33', lit: '#4a8a45', dark: '#1f4d24', berry: '#c8352e' });
const hedge = {
  name: 'hedge', seed: 707,
  root: [
    c('hedge', [-8, 0, -2.5], [16, 6, 5], (p) => { p.fill(HG.leaf); p.noise([HG.lit, HG.dark], 0.4); if (p.side) p.top(1, HG.lit); }),
  ],
};

// An apple tree: chunky trunk, a round block canopy, red apples.
const AT = H({ bark: '#5a3d26', barkDark: '#3f2a1a', leaf: '#3f8a3a', lit: '#5aa84a', dark: '#2a6a2c', apple: '#d63a3a', appleLit: '#f26b5a' });
const canopy = (p) => {
  p.fill(AT.leaf); p.noise([AT.lit, AT.dark], 0.35);
  if (p.side) { p.top(1, AT.lit); p.bottom(1, AT.dark); }
  for (let i = 0; i < 3; i++) { const x = 1 + Math.floor(p.rnd() * (p.w - 2)), y = 1 + Math.floor(p.rnd() * (p.h - 2)); p.set(x, y, AT.apple); }
};
const fruittree = {
  name: 'fruittree', seed: 708,
  root: [
    c('trunk', [-1.5, 0, -1.5], [3, 8, 3], (p) => { p.fill(AT.bark); p.col(0, AT.barkDark); }),
    c('crown_low', [-6, 7, -6], [12, 6, 12], canopy),
    c('crown_mid', [-5, 13, -5], [10, 4, 10], canopy),
    c('crown_top', [-3, 17, -3], [6, 2.5, 6], canopy),
    c('apple_a', [5.8, 9, 1], [1.4, 1.4, 1.4], (p) => { p.fill(AT.apple); p.top(1, AT.appleLit); }),
    c('apple_b', [-2, 9.5, 5.8], [1.4, 1.4, 1.4], (p) => { p.fill(AT.apple); p.top(1, AT.appleLit); }),
    c('apple_fallen', [3, 0, 4], [1.4, 1.4, 1.4], (p) => { p.fill(AT.apple); p.top(1, AT.appleLit); }),
  ],
};

// A tool shed: plank walls, an orange tin roof, a door.
const SH = H({ plank: '#9c6a3e', plankDark: '#7a4f2a', plankLit: '#b8814f', roof: '#d9622b', roofLit: '#f08040', roofDark: '#a8481c', door: '#5a3d26', window: '#f6d98a' });
const planks = (p) => { p.fill(SH.plank); for (let y = 2; y < p.h; y += 3) p.row(y, SH.plankDark); p.noise([SH.plankLit], 0.08); };
const shed = {
  name: 'shed', seed: 709,
  root: [
    c('walls', [-11, 0, -9], [22, 14, 18], (p) => {
      planks(p);
      if (p.f === 'south') { p.rect(Math.floor(p.w / 2) - 3, p.h - 10, 6, 10, SH.door); p.rect(3, 4, 4, 3, SH.window); }
      if (p.f === 'east') p.rect(6, 4, 5, 3, SH.window);
    }),
    // roof planks hinge on the ridge (their inner top edge) and slope down to the eaves
    c('roof_l', [-13, 19, -10.5], [13, 1.6, 21], (p) => { p.fill(SH.roof); for (let x = 1; x < p.w; x += 3) p.col(x, SH.roofDark, 0.9); p.top(1, SH.roofLit); }, { rot: [0, 0, 24], origin: [0, 19, 0] }),
    c('roof_r', [0, 19, -10.5], [13, 1.6, 21], (p) => { p.fill(SH.roof); for (let x = 1; x < p.w; x += 3) p.col(x, SH.roofDark, 0.9); p.top(1, SH.roofLit); }, { rot: [0, 0, -24], origin: [0, 19, 0] }),
    c('gable_1', [-9, 14, -8.5], [18, 2, 17], planks),
    c('gable_2', [-5, 16, -8.5], [10, 2, 17], planks),
    c('gable_3', [-2, 18, -8.5], [4, 1, 17], planks),
  ],
};

const WB = H({ tub: '#3f7ab8', tubDark: '#2a5a8a', wood: '#86603d', wheel: '#262326', soil: '#6b4a2e' });
const wheelbarrow = {
  name: 'wheelbarrow', seed: 710,
  root: [
    c('tub', [-3, 3, -4], [6, 3, 7], (p) => { p.fill(WB.tub); p.bevel(null, WB.tubDark); if (p.f === 'up') p.rect(1, 1, p.w - 2, p.h - 2, WB.soil); }),
    c('wheel', [-0.75, 0, -6], [1.5, 3.5, 3.5], (p) => p.fill(WB.wheel)),
    c('handle_l', [-2.5, 3.5, 3], [0.8, 0.8, 6], (p) => p.fill(WB.wood)),
    c('handle_r', [1.7, 3.5, 3], [0.8, 0.8, 6], (p) => p.fill(WB.wood)),
    c('leg_l', [-2.5, 0, 2.5], [0.8, 3.5, 0.8], (p) => p.fill(WB.wood)),
    c('leg_r', [1.7, 0, 2.5], [0.8, 3.5, 0.8], (p) => p.fill(WB.wood)),
  ],
};

const CR = H({ wood: '#a87447', dark: '#7a5130', lit: '#c4925f' });
const woodcrate = {
  name: 'woodcrate', seed: 711,
  root: [
    c('box', [-3.5, 0, -3.5], [7, 6, 7], (p) => {
      p.fill(CR.wood);
      if (p.side) { p.row(0, CR.dark); p.row(p.h - 1, CR.dark); p.col(0, CR.dark); p.col(p.w - 1, CR.dark); for (let i = 1; i < p.w - 1; i++) p.set(i, Math.round((i * (p.h - 1)) / (p.w - 1)), CR.dark); }
      if (p.f === 'up') { for (let y = 0; y < p.h; y += 2) p.row(y, CR.lit, 0.5); p.col(0, CR.dark); p.col(p.w - 1, CR.dark); }
    }),
  ],
};

// A small pond: a stone rim around still water, reeds on one side and a lily pad. About 3 x 2 tiles.
const PO = H({ water: '#2f6f9e', waterLit: '#5a9ac8', waterDark: '#1f4f78', reed: '#5a8a3a', reedTop: '#7a4f2a', lily: '#4f9a3f', flower: '#f08fb0' });
const pond = {
  name: 'pond', seed: 712,
  root: [
    c('water', [-20, 0, -12], [40, 0.6, 24], (p) => { p.fill(PO.water); if (p.f === 'up') { p.noise([PO.waterDark], 0.12); for (let i = 0; i < 6; i++) { const y = 2 + Math.floor(p.rnd() * (p.h - 4)); const x = 2 + Math.floor(p.rnd() * (p.w - 8)); p.rect(x, y, 4, 1, PO.waterLit); } } }),
    c('rim_n', [-21, 0, -13.5], [42, 1.6, 2], stonePaint), c('rim_s', [-21, 0, 11.5], [42, 1.6, 2], stonePaint),
    c('rim_w', [-21.5, 0, -12], [2, 1.6, 24], stonePaint), c('rim_e', [19.5, 0, -12], [2, 1.6, 24], stonePaint),
    ...[[-17, -9], [-15.5, -10], [-16.5, -7], [-14, -8.5], [-18, -5.5]].map(([x, z], i) =>
      c(`reed_${i}`, [x, 0, z], [0.8, 6 + (i % 3) * 1.5, 0.8], (p) => { p.fill(PO.reed); if (p.side) p.top(2, PO.reedTop); })),
    c('lily', [6, 0.65, 2], [4, 0.2, 4], (p) => p.fill(PO.lily)),
    c('lily_flower', [7.4, 0.8, 3.4], [1.2, 0.8, 1.2], (p) => p.fill(PO.flower)),
    c('lily_b', [-4, 0.65, -5], [3, 0.2, 3], (p) => p.fill(PO.lily)),
  ],
};

// ---------------- the homestead: where the farmer actually lives ----------------
// The farmer's house: white clapboard, a dark green roof, a red door under a little porch, warm lit windows
// (he's up late; the "glow" group is drawn self-lit), a brick chimney.
const FH = H({
  white: '#e9e2d0', whiteDark: '#c9bfa8', whiteLit: '#f6f0e2', roof: '#3f6a4a', roofLit: '#5a8a5f', roofDark: '#2a4a33',
  door: '#a8352c', doorDark: '#7a241d', frame: '#5a3d26', lamp: '#ffd98a', lampLit: '#fff2c4', brick: '#9a4a3a', brickDark: '#6f3328', step: '#8d8f97',
  porch: '#9c6a3e', porchDark: '#7a4f2a',
});
const clapboard = (p) => { p.fill(FH.white); for (let y = 1; y < p.h; y += 2) p.row(y, FH.whiteDark); p.top(1, FH.whiteLit); };
const greenRoof = (p) => { p.fill(FH.roof); if (p.f === 'up') { for (let y = 1; y < p.h; y += 3) p.row(y, FH.roofDark, 0.9); p.noise([FH.roofLit], 0.06); } else p.bottom(1, FH.roofDark); };
const window = (name, from, size) => c(name, from, size, (p) => { p.fill(FH.lamp); p.rect(0, Math.floor(p.h / 2), p.w, 1, FH.frame); p.rect(Math.floor(p.w / 2), 0, 1, p.h, FH.frame); p.set(0, 0, FH.lampLit); });
const farmhouse = {
  name: 'farmhouse', seed: 721,
  root: [
    c('walls', [-17, 0, -13], [34, 22, 26], clapboard),
    c('roof_l', [-22, 32, -15], [22, 1.6, 30], greenRoof, { rot: [0, 0, 32], origin: [0, 32, 0] }),
    c('roof_r', [0, 32, -15], [22, 1.6, 30], greenRoof, { rot: [0, 0, -32], origin: [0, 32, 0] }),
    c('attic_1', [-14, 22, -12.5], [28, 3, 25], clapboard),
    c('attic_2', [-9, 25, -12.5], [18, 3, 25], clapboard),
    c('attic_3', [-4.5, 28, -12.5], [9, 3, 25], clapboard),
    c('chimney', [8, 26, -6], [5, 14, 5], (p) => { p.fill(FH.brick); for (let y = 1; y < p.h; y += 2) p.row(y, FH.brickDark, 0.5); p.top(1, FH.brickDark); }),
    // porch: a deck, two posts, a little roof, a step
    c('deck', [-9, 0, 13], [18, 2, 7], (p) => p.grain(FH.porch, FH.porchDark, FH.porch)),
    c('step', [-4, 0, 20], [8, 1, 2.5], (p) => p.fill(FH.step)),
    c('post_l', [-8.5, 2, 18.5], [1.5, 11, 1.5], (p) => p.fill(FH.whiteLit)),
    c('post_r', [7, 2, 18.5], [1.5, 11, 1.5], (p) => p.fill(FH.whiteLit)),
    c('porch_roof', [-10, 13, 12.5], [20, 1.5, 8.5], greenRoof, { rot: [-12, 0, 0], origin: [0, 13.75, 12.5] }),
    c('door', [-3, 2, 12.6], [6, 11, 0.6], (p) => { p.fill(FH.door); p.col(0, FH.doorDark); p.set(p.w - 2, Math.floor(p.h / 2), FH.lamp); }),
    g('glow', [0, 10, 13], [
      window('win_fl', [-14, 8, 12.8], [6, 6, 0.4]),
      window('win_fr', [8, 8, 12.8], [6, 6, 0.4]),
      window('win_s', [16.8, 8, -4], [0.4, 6, 7]),
      window('win_up', [-2.5, 23, 12.6], [5, 3.5, 0.4]),
    ]),
  ],
};

// A chicken coop on short legs, a ramp up to its little door, a red roof.
const CC = H({ wood: '#b8814f', woodDark: '#8a5a35', roof: '#b8352c', roofDark: '#86241d', hole: '#2b2117', straw: '#e7c66b', leg: '#6b4a2e' });
const coop = {
  name: 'chickencoop', seed: 722,
  root: [
    ...[[-7, -5], [6, -5], [-7, 4], [6, 4]].map(([x, z], i) => c(`leg_${i}`, [x, 0, z], [1.2, 4, 1.2], (p) => p.fill(CC.leg))),
    c('box', [-8, 4, -6], [16, 9, 12], (p) => { p.fill(CC.wood); for (let x = 2; x < p.w; x += 3) p.col(x, CC.woodDark, 0.9); if (p.f === 'south') p.rect(Math.floor(p.w / 2) - 2, p.h - 5, 4, 5, CC.hole); }),
    c('roof_l', [-10.5, 17, -7.5], [10.5, 1.4, 15], (p) => { p.fill(CC.roof); p.bottom(1, CC.roofDark); }, { rot: [0, 0, 28], origin: [0, 17, 0] }),
    c('roof_r', [0, 17, -7.5], [10.5, 1.4, 15], (p) => { p.fill(CC.roof); p.bottom(1, CC.roofDark); }, { rot: [0, 0, -28], origin: [0, 17, 0] }),
    c('gable_1', [-5, 13, -5.5], [10, 2, 11], (p) => { p.fill(CC.wood); p.col(0, CC.woodDark); }),
    c('gable_2', [-2, 15, -5.5], [4, 1.5, 11], (p) => p.fill(CC.wood)),
    c('ramp', [-1.5, 0, 6], [3, 0.6, 8], (p) => { p.fill(CC.woodDark); for (let y = 1; y < p.h; y += 2) p.row(y, CC.wood); }, { rot: [32, 0, 0], origin: [0, 4, 6] }),
    c('straw', [-10, 0, 3], [4, 0.5, 4], (p) => { p.fill(CC.straw); p.noise([CC.woodDark], 0.15); }),
  ],
};

const CK = H({ white: '#f6f2e8', shade: '#d9d2c0', comb: '#d63a3a', beak: '#f2b630', eye: '#111111', leg: '#e8a030' });
const chicken = {
  name: 'chicken', seed: 723,
  root: [
    c('body', [-1.5, 1, -2], [3, 2.5, 4], (p) => { p.fill(CK.white); if (p.side) p.bottom(1, CK.shade); }),
    c('tail', [-1, 2.5, 1.8], [2, 2, 1], (p) => { p.fill(CK.white); p.bottom(1, CK.shade); }),
    c('head', [-1, 3, -2.8], [2, 2.2, 1.8], (p) => { p.fill(CK.white); if (p.f === 'east' || p.f === 'west') p.set(0, 0, CK.eye); }),
    c('comb', [-0.4, 5.2, -2.6], [0.8, 0.8, 1.2], (p) => p.fill(CK.comb)),
    c('beak', [-0.5, 3.6, -3.6], [1, 0.8, 0.9], (p) => p.fill(CK.beak)),
    c('wattle', [-0.3, 2.9, -3.2], [0.6, 0.7, 0.4], (p) => p.fill(CK.comb)),
    c('leg_l', [-1, 0, -0.5], [0.5, 1, 0.5], (p) => p.fill(CK.leg)),
    c('leg_r', [0.5, 0, -0.5], [0.5, 1, 0.5], (p) => p.fill(CK.leg)),
  ],
};

// The shipping bin: a big wooden chest with a slanted lid, where the harvest goes.
const SB = H({ wood: '#8a5a35', dark: '#5a3d26', lit: '#a87447', band: '#3a3638', lid: '#a87447' });
const shippingbin = {
  name: 'shippingbin', seed: 724,
  root: [
    c('box', [-7, 0, -4], [14, 7, 8], (p) => { p.grain(SB.wood, SB.dark, SB.lit); if (p.side) { p.col(1, SB.band); p.col(p.w - 2, SB.band); } }),
    c('lid', [-7.5, 7, -4.5], [15, 1.4, 9], (p) => { p.grain(SB.lid, SB.dark, SB.lit); if (p.side) p.bottom(1, SB.band); }, { rot: [-8, 0, 0], origin: [0, 7, -4.5] }),
    c('produce_a', [-4, 7.2, -1], [2.5, 2, 2.5], (p) => { p.fill(P.carrot); p.top(1, P.leaf); }),
  ],
};

// A dog house: red planks, a dark round-ish door, a roof, a water bowl.
const DH = H({ red: '#a8352c', redDark: '#7a241d', roof: '#5a3d26', roofDark: '#3f2a1a', hole: '#1d1712', bowl: '#3f7ab8', water: '#7fb6f0', sign: '#e7c66b' });
const doghouse = {
  name: 'doghouse', seed: 725,
  root: [
    c('box', [-5, 0, -5], [10, 8, 10], (p) => { p.fill(DH.red); for (let y = 1; y < p.h; y += 2) p.row(y, DH.redDark); if (p.f === 'south') { p.rect(3, 3, 4, 5, DH.hole); p.rect(4, 2, 2, 1, DH.hole); } }),
    c('roof_l', [-6.5, 11, -6], [6.5, 1.2, 12], (p) => { p.fill(DH.roof); p.bottom(1, DH.roofDark); }, { rot: [0, 0, 35], origin: [0, 11, 0] }),
    c('roof_r', [0, 11, -6], [6.5, 1.2, 12], (p) => { p.fill(DH.roof); p.bottom(1, DH.roofDark); }, { rot: [0, 0, -35], origin: [0, 11, 0] }),
    c('gable', [-3, 8, -5], [6, 2, 10], (p) => { p.fill(DH.red); p.row(0, DH.redDark); }),
    c('sign', [-2, 6.3, 5], [4, 1.4, 0.4], (p) => p.fill(DH.sign)),
    c('bowl', [4, 0, 6], [3, 1, 3], (p) => { p.fill(DH.bowl); if (p.f === 'up') p.rect(1, 1, p.w - 2, p.h - 2, DH.water); }),
  ],
};

export const farm2Models = [plotWheat, plotCarrot, plotCabbage, plotCorn, flowerbed, sunflowers, dirt, stonewall, hedge, fruittree, shed, wheelbarrow, woodcrate, pond, farmhouse, coop, chicken, shippingbin, doghouse];
