// The "world" look (the default): there is no game board. No slab, no tiles, no grid: the field is just
// part of the farm's ground. Only what matters for play is drawn on it (hiding-spot patches, the path out
// through the gate, lantern light, move rings); a fence marks the field's edge and a trail leads out of the
// gate. On wide screens the camera moves in and follows Bessie. ?look=board shows the old board look.
// Rules and levels are unchanged.
function lookParam(): string | null {
  try {
    return new URLSearchParams(window.location.search).get('look');
  } catch {
    return null;
  }
}

export const WORLD_LOOK = lookParam() !== 'board';

/**
 * The land around the farm is laid out like a real little farm (the default): barn and silo by the crop
 * field, the farmer's house on the road, his flower garden and pond. ?scenery=v1 shows the old scatter.
 */
/**
 * The desert laid out as a frontier ranch town (the default): ranch house and windpump, a saloon and a
 * store on main street, the railroad behind (the getaway train runs on it). ?desert=v1: the old scatter.
 */
export const DESERT_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('desert') !== 'v1';
  } catch {
    return true;
  }
})();

/**
 * The ocean laid out as a coast (the default): a holiday beach and town with a Ferris wheel on the left,
 * a fishing pier, a pine island with the lighthouse and a yacht on the right. ?ocean=v1: the old scatter.
 */
export const OCEAN_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('ocean') !== 'v1';
  } catch {
    return true;
  }
})();

/**
 * The Moon laid out as a little lunar farm base out of the Moon films (the default): domes, pods, a
 * landing pad and solar field, the moon buggy, the science station, footprints and a monolith.
 * ?moon=v1: the old scatter.
 */
export const MOON_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('moon') !== 'v1';
  } catch {
    return true;
  }
})();

/**
 * Real night (the default): low moonlight with long shadows, a softer cool fill, the edges of the world
 * fading into the dark, and the lanterns as the warm light on the board. ?night=v1: the old bright look.
 */
export const NIGHT_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('night') !== 'v1';
  } catch {
    return true;
  }
})();

/**
 * Bubbles keep out of Bessie's way (the default): a bubble over one of the tiles she can step to next
 * floats up off it, or goes faint if it can't; small talk ends when she moves. ?bubbles=v1: the old ones.
 */
export const BUBBLES_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('bubbles') !== 'v1';
  } catch {
    return true;
  }
})();

/**
 * The little moments (the default): a freed friend and Bessie nuzzle under a heart, and after the getaway
 * the farmer turns round to an empty field. ?moments=v1: without them.
 */
export const MOMENTS_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('moments') !== 'v1';
  } catch {
    return true;
  }
})();

/**
 * Caught (the default): the farmer's notebook with a spiral wire and his photo stamped; on laptops it lies open,
 * two pages. ?caught=v1: the old single page with punched dots.
 */
export const CAUGHT_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('caught') !== 'v1';
  } catch {
    return true;
  }
})();

export const SCENERY_V2 = (() => {
  try {
    return new URLSearchParams(window.location.search).get('scenery') !== 'v1';
  } catch {
    return true;
  }
})();
/** The meadow's height in the world look: just under the tile tops, so the field and the board meet. */
export const WORLD_GROUND_Y = 0.108;
