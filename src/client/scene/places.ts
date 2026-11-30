// How each place looks. Places never change the rules: a 'T' tile is a hiding spot everywhere
// (tall grass on the farm, sagebrush in the desert, moon moss on the Moon, kelp on the seabed),
// and hay, fences, pens, the farmer and the dog stay the same wherever they are. That's the joke.
import type { Place } from '../../shared/types';
import type { ModelName } from '../actors/assets';

/** Instance tints per tile kind: a light checker, darker where you can hide. */
export type TileTints = { a: number; b: number; tall: number; fence: number; exit: number };

/** Something placed next to the main building, offset in the building's own frame (tiles). */
type NearHome = { model: ModelName; at: [number, number]; r: number; turn: number | 'random' };
type Scatter = { model: ModelName; count: number; r: number; low: boolean; scale: [number, number] };
/** A little scene: a few props arranged together (offsets in tiles), dropped `count` times around the farm. */
type Spot = { items: { model: ModelName; at: [number, number]; turn?: number; scale?: number }[]; r: number; count: number };

/** The scenery around the board. */
export type PlaceScene = {
  /** The main building, behind the board on the left ('barn' is built by models.ts). */
  home: { model: ModelName | 'barn'; r: number };
  nearHome: NearHome[];
  /** Small things in a ring close around the board. */
  ring: Scatter[];
  /** Little scenes around the farm (a pumpkin patch, a woodpile, crates by a dish...). */
  spots: Spot[];
  /** More small things, spread wider: they fill the edges of wide screens. */
  wide: Scatter[];
  /** Big things far out behind the board (the fog turns them into a skyline). */
  far?: { model: ModelName; count: number; scale: [number, number] };
  /** The "trees" ('tree' is built by models.ts). */
  tall: { model: ModelName | 'tree'; count: number; scale: [number, number] };
  tufts: number;
  /** What hangs in the sky: our moon (with the hoof print), the Earth (seen from the Moon), or nothing. */
  sky: 'moon' | 'earth' | 'none';
  /** Little lights drifting about: fireflies, stars, or bubbles rising. */
  motes: { color: number; rise: boolean };
  /** Round crater bowls scattered around the field (built in code, low-poly). */
  craters?: number;
};

/** Lighting mood. Defaults: soft moonlight, a gentle fill, distant fog. */
export type PlaceMood = {
  key: number;
  fill: number;
  /** Sun height: 'low' throws long, hard shadows. */
  sun: 'high' | 'low';
  /** Fog start / end as multiples of the camera distance (smaller = the edges fade sooner). */
  fog: [number, number];
  /** A starfield in the sky. */
  stars: boolean;
};
export const DEFAULT_MOOD: PlaceMood = { key: 2.8, fill: 1.25, sun: 'high', fog: [1.15, 2.6], stars: false };

export type PlaceLook = {
  /** Board models (single mesh, drawn instanced). */
  tile: ModelName;
  path: ModelName;
  tall: ModelName;
  tuft: ModelName;
  /** Tints over the painted tiles, and plain colours for the fallback boxes if the models are missing. */
  tints: TileTints;
  flat: TileTints;
  /** Fallback tall-grass blade colour (HSL hue range start, saturation). */
  bladeHue: number;
  bladeSat: number;
  slab: number;
  sky: number;
  ground: number;
  hemiSky: number;
  hemiGround: number;
  /** The key light (moonlight, or light filtering down through the water). */
  keyLight: number;
  /** No ground: the field is open water (everyone swims, scenery floats on the waves). */
  water?: boolean;
  mood?: PlaceMood;
  scene: PlaceScene;
};

export const PLACE_LOOKS: Record<Place, PlaceLook> = {
  farm: {
    tile: 'tile',
    path: 'tile_path',
    tall: 'tallgrass',
    tuft: 'tuft',
    tints: { a: 0xdfe3da, b: 0xcbd3c4, tall: 0x86a083, fence: 0x949c8e, exit: 0xd8d8d8 },
    flat: { a: 0x4f9a52, b: 0x46904a, tall: 0x2c6a33, fence: 0x3a4a3a, exit: 0x6a7d5c },
    bladeHue: 0.27,
    bladeSat: 0.55,
    slab: 0x3b2b22,
    sky: 0x101c33,
    ground: 0x1d3b27,
    hemiSky: 0x8fa3d6,
    hemiGround: 0x3a3226,
    keyLight: 0xd6e0ff,
    scene: {
      home: { model: 'barn', r: 1.8 },
      nearHome: [
        { model: 'silo', at: [-2.1, -0.5], r: 0.6, turn: 'random' },
        { model: 'trough', at: [1.9, 1.7], r: 0.5, turn: 0.3 },
      ],
      ring: [
        { model: 'bush', count: 8, r: 0.45, low: false, scale: [0.85, 1.25] },
        { model: 'stump', count: 2, r: 0.35, low: false, scale: [1, 1] },
        { model: 'rock', count: 6, r: 0.3, low: true, scale: [0.7, 1.2] },
        { model: 'flowers', count: 10, r: 0.3, low: true, scale: [0.9, 1.2] },
      ],
      spots: [
        {
          // a pumpkin patch
          items: [
            { model: 'pumpkin', at: [-0.6, -0.35], scale: 1.1 },
            { model: 'pumpkin', at: [0.05, -0.4], scale: 0.85 },
            { model: 'pumpkin', at: [0.65, -0.3] },
            { model: 'pumpkin', at: [-0.55, 0.4], scale: 0.9 },
            { model: 'pumpkin', at: [0.1, 0.35], scale: 1.2 },
            { model: 'pumpkin', at: [0.7, 0.45], scale: 0.8 },
          ],
          r: 1.1,
          count: 2,
        },
        { items: [{ model: 'tractor', at: [0, 0] }, { model: 'hay', at: [1.25, 0.5], turn: 0.4 }], r: 1.5, count: 1 },
        { items: [{ model: 'woodpile', at: [0, 0] }, { model: 'stump', at: [1, 0.35] }], r: 1.1, count: 1 },
        { items: [{ model: 'well', at: [0, 0] }], r: 0.7, count: 1 },
        { items: [{ model: 'hay', at: [0, 0] }, { model: 'hay', at: [0.85, 0.15], turn: 0.3 }, { model: 'hay', at: [0.4, -0.75], turn: -0.2 }], r: 1.1, count: 1 },
      ],
      wide: [
        { model: 'bush', count: 14, r: 0.45, low: false, scale: [0.9, 1.4] },
        { model: 'flowers', count: 16, r: 0.3, low: true, scale: [0.9, 1.3] },
        { model: 'rock', count: 6, r: 0.3, low: true, scale: [0.7, 1.3] },
        { model: 'pumpkin', count: 6, r: 0.25, low: true, scale: [0.8, 1.2] },
        { model: 'stump', count: 3, r: 0.35, low: false, scale: [0.9, 1.1] },
      ],
      tall: { model: 'tree', count: 46, scale: [0.8, 1.5] },
      tufts: 220,
      sky: 'moon',
      motes: { color: 0xfff2a0, rise: false },
    },
  },
  desert: {
    tile: 'sand_tile',
    path: 'sand_path',
    tall: 'sagebrush',
    tuft: 'drytuft',
    // Sand is bright, so it's tinted down and cool: the warm lantern light must still pop on it.
    tints: { a: 0xd4ced8, b: 0xc4bec9, tall: 0x9a9488, fence: 0xa09ca4, exit: 0xd8d4d8 },
    flat: { a: 0x9c8058, b: 0x92784f, tall: 0x5c6a3a, fence: 0x5a4a3a, exit: 0x8a5a3a },
    bladeHue: 0.19,
    bladeSat: 0.3,
    slab: 0x5b3a26,
    sky: 0x1a1533,
    ground: 0x6a553d,
    hemiSky: 0x9a90cf,
    hemiGround: 0x4a3424,
    keyLight: 0xd6e0ff,
    scene: {
      home: { model: 'ranch', r: 1.6 },
      nearHome: [
        { model: 'windpump', at: [-2.4, -0.2], r: 0.6, turn: 0 },
        { model: 'trough', at: [-2.3, 1.1], r: 0.45, turn: 1.4 },
      ],
      ring: [
        { model: 'pricklypear', count: 7, r: 0.35, low: false, scale: [0.8, 1.3] },
        { model: 'rock', count: 8, r: 0.3, low: true, scale: [0.7, 1.3] },
      ],
      spots: [
        {
          // the covered wagon, with its water barrels
          items: [{ model: 'wagon', at: [0, 0] }, { model: 'barrel', at: [1.05, 0.55] }, { model: 'barrel', at: [1.3, -0.05], scale: 0.9 }],
          r: 1.7,
          count: 1,
        },
        { items: [{ model: 'barrel', at: [0, 0] }, { model: 'barrel', at: [0.45, 0.15] }, { model: 'barrel', at: [0.15, -0.42], scale: 0.9 }], r: 0.8, count: 1 },
        { items: [{ model: 'skull', at: [0, 0] }, { model: 'rock', at: [0.6, 0.3], scale: 0.7 }], r: 0.7, count: 2 },
        { items: [{ model: 'trough', at: [0, 0] }, { model: 'barrel', at: [0.75, 0.45], scale: 0.85 }], r: 1.1, count: 1 },
      ],
      wide: [
        { model: 'tumbleweed', count: 10, r: 0.3, low: true, scale: [0.7, 1.2] },
        { model: 'pricklypear', count: 6, r: 0.35, low: false, scale: [0.8, 1.3] },
        { model: 'rock', count: 10, r: 0.3, low: true, scale: [0.7, 1.4] },
        { model: 'skull', count: 2, r: 0.3, low: true, scale: [0.9, 1.1] },
      ],
      far: { model: 'mesa', count: 6, scale: [1.3, 2.2] },
      tall: { model: 'saguaro', count: 24, scale: [0.8, 1.4] },
      tufts: 120,
      sky: 'moon',
      motes: { color: 0xfff2a0, rise: false },
    },
  },
  moon: {
    tile: 'moon_tile',
    path: 'moon_path',
    tall: 'moonmoss',
    tuft: 'moontuft',
    // Neutral grey dust (no lavender), lit by one harsh sun: like every good moon in games.
    tints: { a: 0xe4e4e4, b: 0xdadada, tall: 0xa8a0c0, fence: 0xa4a4a4, exit: 0xd6d6d6 },
    flat: { a: 0x8f9094, b: 0x86878b, tall: 0x4a3a7a, fence: 0x55575e, exit: 0x6e7078 },
    bladeHue: 0.72,
    bladeSat: 0.45,
    slab: 0x3a3b42,
    sky: 0x010205,
    ground: 0x7c7e83,
    hemiSky: 0x9aa0b4,
    hemiGround: 0x0c0c10,
    keyLight: 0xffffff,
    mood: { key: 3.6, fill: 0.55, sun: 'low', fog: [0.95, 1.75], stars: true },
    scene: {
      home: { model: 'lander', r: 1.7 },
      nearHome: [
        { model: 'rocket', at: [-2.6, -0.4], r: 0.6, turn: 'random' },
        { model: 'dome', at: [0.2, -2.6], r: 1.4, turn: 0.2 },
        { model: 'solar', at: [2.4, 0.4], r: 0.55, turn: 0.1 },
        { model: 'solar', at: [2.4, 1.6], r: 0.55, turn: 0.1 },
      ],
      ring: [
        { model: 'rover', count: 1, r: 0.5, low: false, scale: [1, 1] },
        { model: 'cheese', count: 2, r: 0.35, low: false, scale: [0.7, 1] },
        { model: 'rock', count: 7, r: 0.3, low: true, scale: [0.6, 1.4] },
      ],
      spots: [
        { items: [{ model: 'dish', at: [0, 0] }, { model: 'crate', at: [1, 0.6] }, { model: 'crate', at: [1.4, 0.15], turn: 0.5 }], r: 1.5, count: 1 },
        { items: [{ model: 'crate', at: [0, 0] }, { model: 'crate', at: [0.42, 0.05] }, { model: 'crate', at: [0.2, -0.42], turn: 0.3 }], r: 0.8, count: 3 },
        { items: [{ model: 'mast', at: [0, 0] }], r: 0.5, count: 1 },
        { items: [{ model: 'probe', at: [0, 0] }, { model: 'rock', at: [0.8, 0.3], scale: 0.8 }], r: 1, count: 1 },
      ],
      wide: [
        { model: 'rock', count: 12, r: 0.3, low: true, scale: [0.6, 1.5] },
        { model: 'cheese', count: 3, r: 0.35, low: false, scale: [0.7, 1] },
        { model: 'crate', count: 4, r: 0.3, low: true, scale: [0.9, 1] },
        { model: 'spire', count: 3, r: 0.35, low: false, scale: [0.6, 1] },
      ],
      far: { model: 'dome', count: 3, scale: [1.4, 2.2] },
      tall: { model: 'spire', count: 7, scale: [1, 1.8] },
      tufts: 140,
      craters: 14,
      sky: 'earth',
      motes: { color: 0xffffff, rise: false },
    },
  },
  sea: {
    // The middle of the ocean: no ground at all, just water. The cows swim, the farmer rows.
    water: true,
    tile: 'jetty',
    path: 'jetty',
    tall: 'seaweed',
    tuft: 'foam',
    tints: { a: 0xffffff, b: 0xffffff, tall: 0xc8dccc, fence: 0xffffff, exit: 0xe8e2d8 },
    flat: { a: 0x2f6a8a, b: 0x2a6080, tall: 0x2f5a2a, fence: 0x4a5a58, exit: 0x8a6a48 },
    bladeHue: 0.28,
    bladeSat: 0.45,
    slab: 0x1d4e6e,
    sky: 0x0b2238,
    ground: 0x1d4e6e,
    hemiSky: 0xb4d4f0,
    hemiGround: 0x1a3a50,
    keyLight: 0xe8f0ff,
    mood: { key: 3.2, fill: 1.35, sun: 'high', fog: [1.1, 2.4], stars: true },
    scene: {
      home: { model: 'lighthouse', r: 1.3 },
      nearHome: [
        { model: 'rowboat', at: [-1.8, 1.6], r: 0.45, turn: 1.1 },
        { model: 'buoy', at: [2.2, 1.2], r: 0.3, turn: 'random' },
      ],
      ring: [
        { model: 'buoy', count: 5, r: 0.3, low: false, scale: [0.8, 1.1] },
        { model: 'island', count: 2, r: 1, low: false, scale: [0.55, 0.8] },
      ],
      spots: [
        {
          // what's left of a cargo: a barrel, a crate and a log, drifting together
          items: [{ model: 'barrel', at: [0, 0] }, { model: 'crate', at: [0.6, 0.35], turn: 0.6 }, { model: 'driftlog', at: [-0.35, 0.85], turn: 0.2 }],
          r: 1.2,
          count: 3,
        },
        { items: [{ model: 'seastack', at: [0, 0] }], r: 1.4, count: 2 },
      ],
      wide: [
        { model: 'lifering', count: 4, r: 0.3, low: true, scale: [0.9, 1.1] },
        { model: 'driftlog', count: 4, r: 0.5, low: true, scale: [0.8, 1.1] },
        { model: 'buoy', count: 4, r: 0.3, low: false, scale: [0.8, 1] },
        { model: 'barrel', count: 2, r: 0.3, low: true, scale: [0.9, 1] },
      ],
      far: { model: 'island', count: 5, scale: [1.1, 1.9] },
      tall: { model: 'sailboat', count: 4, scale: [0.9, 1.3] },
      tufts: 0,
      sky: 'moon',
      motes: { color: 0xcff0ff, rise: false },
    },
  },
};

/**
 * Real night (the default; ?night=v1 turns it off): what changes from each place's look. The moon is low, so shadows run
 * long; the fill is weak and cool, so the land goes blue-grey; fog starts sooner, so the edges of the
 * world sink into the dark. The board stays readable: its overlays (light, rings, hiding spots) are
 * unlit, and the lanterns get brighter and reach further (NIGHT_LANTERN) to be the warm light on it.
 */
export type NightLook = {
  mood: PlaceMood;
  sky: number;
  hemiSky: number;
  hemiGround: number;
  keyLight: number;
  exposure: number;
  /** At sea: the water's tint (white = the daytime turquoise) and how strong the caustics dance. */
  water: number;
  caustics: number;
  /** Lanterns: how much brighter than the old look, and how far their light reaches (tiles). */
  lantern: { gain: number; reach: number };
};
const LANTERN = { gain: 2.6, reach: 4.4 };
export const NIGHT_LOOKS: Record<Place, NightLook> = {
  farm: {
    mood: { key: 2.1, fill: 0.9, sun: 'low', fog: [1.05, 2.35], stars: true },
    sky: 0x0d182e,
    hemiSky: 0x7385b8,
    hemiGround: 0x2a2620,
    keyLight: 0xbccaff,
    exposure: 1.15,
    water: 0xffffff,
    caustics: 0.55,
    lantern: LANTERN,
  },
  desert: {
    mood: { key: 1.95, fill: 0.85, sun: 'low', fog: [1.05, 2.35], stars: true },
    sky: 0x15122c,
    hemiSky: 0x7f7ab8,
    hemiGround: 0x33261f,
    keyLight: 0xc0c4ff,
    exposure: 1.1,
    water: 0xffffff,
    caustics: 0.55,
    lantern: LANTERN,
  },
  // The Moon already looks like space; only a touch darker so the lanterns read the same as elsewhere.
  moon: {
    mood: { key: 3.0, fill: 0.42, sun: 'low', fog: [0.95, 1.75], stars: true },
    sky: 0x010205,
    hemiSky: 0x8a90a8,
    hemiGround: 0x0a0a0e,
    keyLight: 0xf2f4ff,
    exposure: 1.1,
    water: 0xffffff,
    caustics: 0.55,
    lantern: LANTERN,
  },
  sea: {
    mood: { key: 2.2, fill: 0.9, sun: 'low', fog: [1.05, 2.35], stars: true },
    sky: 0x091a2b,
    hemiSky: 0x7896c4,
    hemiGround: 0x12263a,
    keyLight: 0xc2d2ff,
    exposure: 1.1,
    water: 0xbfd0ea,
    caustics: 0.4,
    // Light spreads thin on open water: the boat's lantern burns brighter to make the same warm pool.
    lantern: { gain: 4, reach: 5.2 },
  },
};

/** How the menu names tonight's place. */
export const PLACE_NAMES: Record<Place, string> = {
  farm: 'on the farm',
  desert: 'at the desert ranch',
  moon: 'on the Moon',
  sea: 'in the middle of the ocean',
};
/** Short label (player farm lists, the editor). */
export const PLACE_LABELS: Record<Place, string> = { farm: 'Farm', desert: 'Desert', moon: 'Moon', sea: 'Ocean' };
