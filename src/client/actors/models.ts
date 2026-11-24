// Code-built low-poly characters and props. Placeholders until the Blender .glb models land (plan: Nov 22).
// Every model faces +Z and stands on y = 0. One tile = 1 unit.
import * as THREE from 'three';
import type { Place } from '../../shared/types';
import type { StyleId } from '../../shared/shop';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { hasModel, modelCopy, type ModelName, type Recolor } from './assets';

/** The hand-made Blockbench model wrapped in a group, or null while it doesn't exist (then the code-built one is used). */
function fromFile(name: ModelName, recolor?: Recolor): THREE.Group | null {
  const made = modelCopy(name, recolor);
  if (!made) return null;
  const g = new THREE.Group();
  g.add(made);
  return g;
}

// The cow model is painted in Bessie's colours; these exact pixels get swapped for each friend.
const COW_KEY = { body: 0xf4f1ea, shade: 0xe2dccf, spot: 0x1d1d1f, snout: 0xf2a7b4, snoutShade: 0xe08f9e };
const darker = (c: number, k = 0.9) =>
  (Math.round(((c >> 16) & 255) * k) << 16) | (Math.round(((c >> 8) & 255) * k) << 8) | Math.round((c & 255) * k);
function cowRecolor(look: CowLook): Recolor {
  const swaps: [number, number][] = [
    [COW_KEY.body, look.body],
    [COW_KEY.shade, darker(look.body, 0.92)],
    [COW_KEY.spot, look.spots ?? look.body],
    [COW_KEY.snout, look.snout],
    [COW_KEY.snoutShade, darker(look.snout)],
  ];
  const changed = swaps.filter(([a, b]) => a !== b);
  return { key: changed.map(([a, b]) => `${a}>${b}`).join(','), swaps: changed };
}

const mats = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: number, opts: { emissive?: number; rough?: number } = {}): THREE.MeshStandardMaterial {
  const k = `${color}|${opts.emissive ?? 0}|${opts.rough ?? 0.85}`;
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.85,
      metalness: 0,
      emissive: opts.emissive ?? 0,
      emissiveIntensity: opts.emissive ? 1 : 0,
    });
    mats.set(k, m);
  }
  return m;
}

const geoCache = new Map<string, THREE.BufferGeometry>();
function cached<T extends THREE.BufferGeometry>(k: string, make: () => T): THREE.BufferGeometry {
  let g = geoCache.get(k);
  if (!g) {
    g = make();
    geoCache.set(k, g);
  }
  return g;
}
export const rbox = (w: number, h: number, d: number, r = 0.05) =>
  cached(`rb${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 2, r));
const sphere = (r: number) => cached(`sp${r}`, () => new THREE.SphereGeometry(r, 12, 8));
const cyl = (rt: number, rb: number, h: number, seg = 10) =>
  cached(`cy${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg));
const cone = (r: number, h: number, seg = 8) => cached(`co${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg));

function mesh(g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, shadow = true): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = shadow;
  return o;
}

export type CowLook = { body: number; spots: number | null; snout: number; angry?: boolean; bell?: boolean };

export const COW_LOOKS: Record<string, CowLook> = {
  Bessie: { body: 0xf4f1ea, spots: 0x1d1d1f, snout: 0xf2a7b4, angry: true, bell: true },
  Daisy: { body: 0xb9733f, spots: 0xf4efe6, snout: 0xf2a7b4 },
  Clover: { body: 0x8d8f99, spots: 0x3b3c44, snout: 0xe79aa8 },
  Rosie: { body: 0xd99a6c, spots: null, snout: 0xf5b2bd },
  Mabel: { body: 0x3b2a22, spots: 0xf4efe6, snout: 0xd99aa5 },
};
const FALLBACK_LOOKS: CowLook[] = [
  { body: 0xc98a52, spots: 0xf4efe6, snout: 0xf2a7b4 },
  { body: 0x6d4c3d, spots: null, snout: 0xe7a1ac },
  { body: 0xe8d9b5, spots: 0x8a5a3c, snout: 0xf2a7b4 },
];
export function lookFor(name: string, i: number): CowLook {
  return COW_LOOKS[name] ?? FALLBACK_LOOKS[i % FALLBACK_LOOKS.length] ?? FALLBACK_LOOKS[0]!;
}

const STYLE_MODEL: Record<StyleId, ModelName> = {
  strawhat: 'style_strawhat',
  flowers: 'style_flowers',
  shades: 'style_shades',
  boppers: 'style_boppers',
  snorkel: 'style_snorkel',
  crown: 'style_crown',
};

/**
 * Put a clover-shop style on a cow. Styles are authored in the cow model's own Blockbench space, so the
 * style goes in at the model root and is then re-parented onto the head (keeping where it is), which
 * makes it follow every nod and tumble. Does nothing on the code-built fallback cow.
 */
export function dressCow(cow: THREE.Object3D, style: StyleId): void {
  const head = cow.getObjectByName('head');
  const space = cow.getObjectByName('cow');
  const item = modelCopy(STYLE_MODEL[style]);
  if (!head || !space || !item) return;
  item.name = 'style';
  const scale = head.scale.clone();
  head.scale.setScalar(1); // authored for the plain head; Bessie's bigger head scales it back up below
  space.add(item);
  cow.updateMatrixWorld(true);
  head.attach(item);
  head.scale.copy(scale);
}

/** Returns a group whose child named "rig" can be bobbed/rotated for animation. */
export function makeCow(look: CowLook): THREE.Group {
  const made = fromFile('cow', cowRecolor(look));
  if (made) {
    const bell = made.getObjectByName('bell');
    if (bell) bell.visible = !!look.bell;
    const brows = made.getObjectByName('brows');
    if (brows) brows.visible = !!look.angry;
    // Bessie's head is a size too big for her: the hero silhouette, readable from across the farm.
    if (look.bell) made.getObjectByName('head')?.scale.setScalar(1.14);
    return made;
  }
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'rig';
  root.add(rig);
  const body = mat(look.body);
  const dark = mat(0x2b2523);
  // legs
  for (const [x, z] of [
    [-0.13, 0.17],
    [0.13, 0.17],
    [-0.13, -0.17],
    [0.13, -0.17],
  ] as const) {
    rig.add(mesh(cyl(0.055, 0.055, 0.2, 8), body, x, 0.12, z));
    rig.add(mesh(cyl(0.058, 0.058, 0.05, 8), dark, x, 0.025, z));
  }
  rig.add(mesh(rbox(0.38, 0.3, 0.58, 0.1), body, 0, 0.36, 0));
  if (look.spots !== null) {
    const sm = mat(look.spots);
    const s1 = mesh(sphere(0.11), sm, 0.16, 0.4, -0.08);
    s1.scale.set(0.35, 0.9, 1.1);
    const s2 = mesh(sphere(0.08), sm, -0.17, 0.33, 0.1);
    s2.scale.set(0.35, 1, 1);
    const s3 = mesh(sphere(0.09), sm, 0.02, 0.5, -0.16);
    s3.scale.set(1.1, 0.3, 1);
    rig.add(s1, s2, s3);
  }
  // tail
  const tail = mesh(cyl(0.015, 0.015, 0.22, 5), body, 0, 0.36, -0.3);
  tail.rotation.x = 0.5;
  rig.add(tail);
  // head
  const head = new THREE.Group();
  head.position.set(0, 0.52, 0.3);
  head.name = 'head';
  rig.add(head);
  head.add(mesh(rbox(0.3, 0.26, 0.24, 0.08), body, 0, 0, 0));
  head.add(mesh(rbox(0.26, 0.15, 0.12, 0.06), mat(look.snout), 0, -0.06, 0.15));
  const nostril = mat(0x7a3b48);
  head.add(mesh(sphere(0.022), nostril, -0.05, -0.04, 0.215, false));
  head.add(mesh(sphere(0.022), nostril, 0.05, -0.04, 0.215, false));
  const white = mat(0xffffff, { rough: 0.4 });
  const black = mat(0x111111, { rough: 0.3 });
  for (const x of [-0.08, 0.08]) {
    head.add(mesh(sphere(0.045), white, x, 0.07, 0.11, false));
    head.add(mesh(sphere(0.024), black, x, 0.07, 0.15, false));
  }
  if (look.angry) {
    for (const s of [-1, 1]) {
      const brow = mesh(rbox(0.09, 0.022, 0.02, 0.008), black, s * 0.08, 0.135, 0.13, false);
      brow.rotation.z = s * -0.35;
      head.add(brow);
    }
  }
  const horn = mat(0xefe6cf);
  for (const s of [-1, 1]) {
    const h = mesh(cone(0.03, 0.12, 6), horn, s * 0.11, 0.17, -0.02);
    h.rotation.z = s * -0.35;
    head.add(h);
    const ear = mesh(rbox(0.11, 0.05, 0.07, 0.02), body, s * 0.19, 0.06, -0.03);
    ear.rotation.z = s * -0.3;
    head.add(ear);
  }
  if (look.bell) {
    const bell = mesh(sphere(0.045), mat(0xd9a520, { rough: 0.35 }), 0, 0.37, 0.33);
    rig.add(bell);
  }
  return root;
}

export function makeFarmer(): THREE.Group {
  const made = fromFile('farmer');
  if (made) return made;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'rig';
  root.add(rig);
  const skin = mat(0xe7b48f);
  const shirt = mat(0xc0392b);
  const pants = mat(0x34507a);
  const boots = mat(0x3a2a1f);
  for (const x of [-0.08, 0.08]) {
    rig.add(mesh(cyl(0.06, 0.06, 0.28, 8), pants, x, 0.16, 0));
    rig.add(mesh(rbox(0.11, 0.06, 0.16, 0.02), boots, x, 0.03, 0.02));
  }
  rig.add(mesh(rbox(0.3, 0.32, 0.22, 0.08), shirt, 0, 0.45, 0));
  rig.add(mesh(rbox(0.31, 0.12, 0.23, 0.04), pants, 0, 0.33, 0));
  // arms
  rig.add(mesh(cyl(0.045, 0.045, 0.26, 6), shirt, -0.19, 0.44, 0));
  const armR = mesh(cyl(0.045, 0.045, 0.26, 6), shirt, 0.17, 0.46, 0.1);
  armR.rotation.x = -1.1;
  rig.add(armR);
  // head
  rig.add(mesh(sphere(0.14), skin, 0, 0.74, 0));
  rig.add(mesh(sphere(0.04), skin, 0, 0.73, 0.14, false));
  const stache = mesh(rbox(0.16, 0.035, 0.04, 0.015), mat(0x5a3a22), 0, 0.69, 0.13, false);
  rig.add(stache);
  const black = mat(0x111111, { rough: 0.3 });
  rig.add(mesh(sphere(0.02), black, -0.05, 0.78, 0.125, false));
  rig.add(mesh(sphere(0.02), black, 0.05, 0.78, 0.125, false));
  // straw hat
  const straw = mat(0xe2c26b);
  rig.add(mesh(cyl(0.27, 0.27, 0.025, 16), straw, 0, 0.85, 0));
  rig.add(mesh(cyl(0.13, 0.15, 0.12, 12), straw, 0, 0.92, 0));
  rig.add(mesh(cyl(0.151, 0.151, 0.03, 12), mat(0xc0392b), 0, 0.885, 0));
  // lantern
  const lantern = new THREE.Group();
  lantern.name = 'lantern';
  lantern.position.set(0.2, 0.36, 0.28);
  lantern.add(mesh(cyl(0.05, 0.05, 0.1, 6), mat(0xffd27a, { emissive: 0xffb43a }), 0, 0, 0, false));
  lantern.add(mesh(cyl(0.06, 0.06, 0.02, 6), mat(0x333333), 0, 0.06, 0));
  lantern.add(mesh(cyl(0.06, 0.06, 0.02, 6), mat(0x333333), 0, -0.06, 0));
  rig.add(lantern);
  return root;
}

export function makeDog(): THREE.Group {
  const made = fromFile('dog');
  if (made) return made;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'rig';
  root.add(rig);
  const fur = mat(0x9c6b3f);
  const dark = mat(0x4a3020);
  const light = mat(0xe8d2b0);
  for (const [x, z] of [
    [-0.08, 0.12],
    [0.08, 0.12],
    [-0.08, -0.12],
    [0.08, -0.12],
  ] as const) {
    rig.add(mesh(cyl(0.035, 0.035, 0.14, 6), fur, x, 0.07, z));
  }
  rig.add(mesh(rbox(0.22, 0.18, 0.4, 0.07), fur, 0, 0.22, 0));
  rig.add(mesh(rbox(0.16, 0.08, 0.2, 0.04), light, 0, 0.15, 0.04));
  const tail = mesh(cyl(0.02, 0.03, 0.16, 5), fur, 0, 0.32, -0.22);
  tail.rotation.x = -0.7;
  tail.name = 'tail';
  rig.add(tail);
  const head = new THREE.Group();
  head.position.set(0, 0.36, 0.22);
  rig.add(head);
  head.add(mesh(rbox(0.2, 0.18, 0.18, 0.06), fur, 0, 0, 0));
  head.add(mesh(rbox(0.12, 0.09, 0.12, 0.04), light, 0, -0.04, 0.12));
  head.add(mesh(sphere(0.03), mat(0x111111, { rough: 0.3 }), 0, -0.01, 0.19, false));
  const black = mat(0x111111, { rough: 0.3 });
  head.add(mesh(sphere(0.02), black, -0.05, 0.04, 0.09, false));
  head.add(mesh(sphere(0.02), black, 0.05, 0.04, 0.09, false));
  for (const s of [-1, 1]) {
    const ear = mesh(rbox(0.06, 0.12, 0.04, 0.02), dark, s * 0.1, 0.03, -0.02);
    ear.rotation.z = s * 0.25;
    head.add(ear);
  }
  // collar light (the dog "looks" with a little flashlight collar)
  head.add(mesh(cyl(0.11, 0.11, 0.03, 10), mat(0x2e86de), 0, -0.1, -0.02));
  return root;
}

export function makeHay(): THREE.Group {
  const made = fromFile('hay');
  if (made) {
    made.rotation.y = (Math.random() - 0.5) * 0.3;
    return made;
  }
  const g = new THREE.Group();
  const hay = mat(0xe0b94f);
  const band = mat(0xb88d2c);
  const roll = mesh(cyl(0.33, 0.33, 0.7, 14), hay, 0, 0.34, 0);
  roll.rotation.z = Math.PI / 2;
  roll.receiveShadow = true;
  g.add(roll);
  for (const x of [-0.18, 0.18]) {
    const b = mesh(cyl(0.335, 0.335, 0.05, 14), band, x, 0.34, 0);
    b.rotation.z = Math.PI / 2;
    g.add(b);
  }
  g.rotation.y = (Math.random() - 0.5) * 0.3;
  return g;
}

/** A fence panel: wooden rails on the farm, an adobe wall in the desert, a laser fence on the Moon,
 *  a floating rope line at sea (falls back to the wooden one if a place's model is missing). */
export function makeFence(place: Place = 'farm'): THREE.Group {
  const kind: Record<Place, ModelName> = { farm: 'fence', desert: 'fence_desert', moon: 'fence_moon', sea: 'fence_sea' };
  const made = fromFile(kind[place]) ?? fromFile('fence');
  if (made) return made;
  const g = new THREE.Group();
  const wood = mat(0x7a5232);
  for (const x of [-0.42, 0, 0.42]) g.add(mesh(rbox(0.08, 0.5, 0.08, 0.02), wood, x, 0.25, 0));
  for (const y of [0.18, 0.38]) g.add(mesh(rbox(0.96, 0.06, 0.04, 0.015), wood, 0, y, 0));
  return g;
}

/** Four-sided little pen. Named child "rails" drops into the ground when the friend is freed. */
export function makePen(): THREE.Group {
  const made = fromFile('pen');
  if (made) return made;
  const g = new THREE.Group();
  const rails = new THREE.Group();
  rails.name = 'rails';
  g.add(rails);
  const wood = mat(0xa0683b);
  const h = 0.36;
  for (const [x, z] of [
    [-0.4, -0.4],
    [0.4, -0.4],
    [-0.4, 0.4],
    [0.4, 0.4],
  ] as const) {
    rails.add(mesh(rbox(0.07, h + 0.06, 0.07, 0.02), wood, x, (h + 0.06) / 2, z));
  }
  for (const y of [0.14, 0.3]) {
    rails.add(mesh(rbox(0.8, 0.045, 0.035, 0.012), wood, 0, y, -0.4));
    rails.add(mesh(rbox(0.8, 0.045, 0.035, 0.012), wood, 0, y, 0.4));
    rails.add(mesh(rbox(0.035, 0.045, 0.8, 0.012), wood, -0.4, y, 0));
    rails.add(mesh(rbox(0.035, 0.045, 0.8, 0.012), wood, 0.4, y, 0));
  }
  return g;
}

export function makeGate(): THREE.Group {
  const made = fromFile('gate');
  const g = made ?? new THREE.Group();
  if (!made) {
    const wood = mat(0x6b4a2e);
    g.add(mesh(rbox(0.09, 0.95, 0.09, 0.02), wood, -0.45, 0.47, -0.3));
    g.add(mesh(rbox(0.09, 0.95, 0.09, 0.02), wood, 0.45, 0.47, -0.3));
    g.add(mesh(rbox(1.05, 0.09, 0.1, 0.02), wood, 0, 0.92, -0.3));
  }
  const ring = new THREE.Mesh(
    cached('exitring', () => new THREE.RingGeometry(0.26, 0.34, 32)),
    new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0.85 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.02;
  ring.name = 'ring';
  g.add(ring);
  return g;
}

export function makeTree(scale = 1): THREE.Group {
  const made = fromFile('tree');
  if (made) {
    made.scale.setScalar(scale * 1.15);
    return made;
  }
  const g = new THREE.Group();
  g.add(mesh(cyl(0.08, 0.1, 0.4, 6), mat(0x4a3324), 0, 0.2, 0));
  const leaf = mat(0x1f4d3a);
  g.add(mesh(cone(0.55, 0.9, 7), leaf, 0, 0.75, 0));
  g.add(mesh(cone(0.42, 0.75, 7), leaf, 0, 1.15, 0));
  g.add(mesh(cone(0.28, 0.6, 7), leaf, 0, 1.5, 0));
  g.scale.setScalar(scale);
  return g;
}

export function makeBarn(): THREE.Group {
  const made = fromFile('barn');
  if (made) return made;
  const g = new THREE.Group();
  const red = mat(0x7d2027);
  g.add(mesh(rbox(2.4, 1.6, 2, 0.04), red, 0, 0.8, 0));
  const roof = mat(0x4a1418);
  const r1 = mesh(rbox(1.5, 0.08, 2.2, 0.02), roof, -0.62, 1.95, 0);
  r1.rotation.z = 0.62;
  const r2 = mesh(rbox(1.5, 0.08, 2.2, 0.02), roof, 0.62, 1.95, 0);
  r2.rotation.z = -0.62;
  g.add(r1, r2);
  const gable = new THREE.Mesh(
    cached('gable', () => {
      const s = new THREE.Shape();
      s.moveTo(-1.2, 0);
      s.lineTo(1.2, 0);
      s.lineTo(0, 0.85);
      s.closePath();
      return new THREE.ExtrudeGeometry(s, { depth: 1.96, bevelEnabled: false });
    }),
    red
  );
  gable.position.set(0, 1.6, -0.98);
  g.add(gable);
  g.add(mesh(rbox(0.8, 1.0, 0.05, 0.01), mat(0x3d1013), 0, 0.5, 1.01));
  g.add(mesh(rbox(0.35, 0.35, 0.05, 0.01), mat(0xffd37a, { emissive: 0xffb347 }), 0.75, 1.15, 1.01, false));
  return g;
}

/** Scarecrow (scarecrow twist): a pushable post with a straw hat. Blocks lantern light. */
export function makeScarecrow(): THREE.Group {
  const made = fromFile('scarecrow');
  if (made) return made;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'rig';
  root.add(rig);
  const wood = mat(0x7a5232);
  const burlap = mat(0xc9a66b);
  const shirt = mat(0x5b7fa8);
  const straw = mat(0xe2c26b);
  rig.add(mesh(cyl(0.05, 0.06, 0.95, 6), wood, 0, 0.47, 0));
  const arms = mesh(cyl(0.035, 0.035, 0.8, 6), wood, 0, 0.62, 0);
  arms.rotation.z = Math.PI / 2;
  rig.add(arms);
  rig.add(mesh(rbox(0.36, 0.34, 0.2, 0.06), shirt, 0, 0.55, 0));
  for (const s of [-1, 1]) {
    const tuft = mesh(cone(0.06, 0.16, 5), straw, s * 0.42, 0.6, 0);
    tuft.rotation.z = s * (Math.PI / 2);
    rig.add(tuft);
  }
  rig.add(mesh(sphere(0.15), burlap, 0, 0.86, 0));
  const ink = mat(0x2b2117);
  rig.add(mesh(rbox(0.05, 0.05, 0.02, 0.01), ink, -0.05, 0.9, 0.14, false));
  rig.add(mesh(rbox(0.05, 0.05, 0.02, 0.01), ink, 0.05, 0.9, 0.14, false));
  rig.add(mesh(rbox(0.12, 0.02, 0.02, 0.008), ink, 0, 0.82, 0.145, false));
  rig.add(mesh(cyl(0.26, 0.26, 0.025, 14), straw, 0, 0.98, 0));
  rig.add(mesh(cone(0.13, 0.16, 12), straw, 0, 1.07, 0));
  return root;
}

/**
 * The Goat: scruffy off-white, curled horns, a beard and the yellow sideways pupils of someone who is plotting.
 * Named parts: 'head' (chews), 'jaw'.
 */
export function makeGoat(): THREE.Group {
  const made = fromFile('goat');
  if (made) return made;
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'rig';
  root.add(rig);
  const coat = mat(0xe9e3d3);
  const shade = mat(0xcfc5ae);
  const hoof = mat(0x3a3029);
  const horn = mat(0x8c7a5e, { rough: 0.6 });
  for (const [x, z] of [
    [-0.08, 0.13],
    [0.08, 0.13],
    [-0.08, -0.13],
    [0.08, -0.13],
  ] as const) {
    rig.add(mesh(cyl(0.03, 0.028, 0.2, 6), shade, x, 0.1, z));
    rig.add(mesh(cyl(0.032, 0.032, 0.035, 6), hoof, x, 0.017, z));
  }
  rig.add(mesh(rbox(0.24, 0.2, 0.4, 0.08), coat, 0, 0.28, 0));
  const tail = mesh(cone(0.04, 0.1, 5), coat, 0, 0.4, -0.2);
  tail.rotation.x = -0.9;
  rig.add(tail);
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 0.42, 0.22);
  rig.add(head);
  head.add(mesh(rbox(0.15, 0.16, 0.2, 0.05), coat, 0, 0, 0.02));
  head.add(mesh(rbox(0.11, 0.1, 0.1, 0.04), shade, 0, -0.04, 0.13));
  const jaw = mesh(rbox(0.08, 0.04, 0.08, 0.015), shade, 0, -0.1, 0.12);
  jaw.name = 'jaw';
  head.add(jaw);
  // beard
  head.add(mesh(cone(0.035, 0.12, 5), shade, 0, -0.16, 0.1));
  // eyes: yellow with a dark horizontal bar
  for (const s of [-1, 1]) {
    head.add(mesh(sphere(0.028), mat(0xe8c547, { rough: 0.35 }), s * 0.07, 0.03, 0.08, false));
    head.add(mesh(rbox(0.008, 0.012, 0.03, 0.003), mat(0x111111, { rough: 0.3 }), s * 0.095, 0.03, 0.085, false));
    const ear = mesh(rbox(0.1, 0.035, 0.05, 0.015), coat, s * 0.12, 0.02, -0.02);
    ear.rotation.z = s * -0.35;
    head.add(ear);
    // horns curl back
    const h1 = mesh(cone(0.028, 0.16, 6), horn, s * 0.04, 0.12, -0.03);
    h1.rotation.x = -0.75;
    h1.rotation.z = s * -0.15;
    head.add(h1);
  }
  return root;
}

/**
 * A hay bale with the Goat inside. The tell: two horn tips poke out of the top and it shuffles now and then.
 * Named parts: 'bale' (the hay), 'horns'.
 */
export function makeGoatHay(): THREE.Group {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  rig.name = 'rig';
  root.add(rig);
  const bale = makeHay();
  bale.name = 'bale';
  bale.rotation.y = 0.08;
  rig.add(bale);
  const madeHorns = modelCopy('goathorns'); // holds a group named 'horns', made to sit on the hand-made bale
  if (madeHorns && hasModel('hay')) {
    madeHorns.rotation.y = bale.rotation.y;
    rig.add(madeHorns);
    return root;
  }
  // Sit the horns and ear on whichever bale is in use (hand-made or code-built).
  const box = new THREE.Box3().setFromObject(bale);
  const top = box.max.y;
  const horns = new THREE.Group();
  horns.name = 'horns';
  const horn = mat(0x5a4a36, { rough: 0.6 });
  for (const s of [-1, 1]) {
    const h = mesh(cone(0.045, 0.24, 6), horn, s * 0.09, top + 0.06, 0.02);
    h.rotation.x = -0.55;
    h.rotation.z = s * -0.25;
    horns.add(h);
  }
  // ...and one ear flopping out of the side.
  const ear = mesh(rbox(0.12, 0.04, 0.06, 0.015), mat(0xe9e3d3), box.max.x - 0.03, top * 0.7, 0.1);
  ear.rotation.z = -0.5;
  horns.add(ear);
  rig.add(horns);
  return root;
}

/** Sleeping dog (sleeping-dog twist): curled up on its side. */
export function makeSleepingDog(): THREE.Group {
  const root = makeDog();
  const rig = root.getObjectByName('rig');
  if (rig) {
    rig.rotation.z = Math.PI / 2.3; // lying on its side
    rig.position.y = 0;
    rig.scale.setScalar(0.95);
  }
  const holder = new THREE.Group();
  holder.add(root);
  root.position.set(0.12, 0.06, 0);
  const sleepRig = new THREE.Group();
  sleepRig.name = 'rig';
  // Re-parent so the Stage can breathe the whole curled dog via the outer rig.
  const outer = new THREE.Group();
  outer.add(sleepRig);
  sleepRig.add(holder);
  return outer;
}
