// How each place looks. Places never change the rules: a 'T' tile is a hiding spot everywhere
// (tall grass on the farm, tall sagebrush in the desert), hay, fences and pens stay the same.
import type { Place } from '../../shared/types';
import type { ModelName } from '../actors/assets';

/** Instance tints per tile kind: a light checker, darker where you can hide. */
export type TileTints = { a: number; b: number; tall: number; fence: number; exit: number };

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
  },
};

/** How the menu names tonight's place. */
export const PLACE_NAMES: Record<Place, string> = { farm: 'on the farm', desert: 'at the desert ranch' };
