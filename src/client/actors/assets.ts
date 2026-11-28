// Hand-made Blockbench models (.glb in public/models, sources in art/*.bbmodel). Each one replaces its
// code-built placeholder in models.ts; a missing or broken file just keeps the placeholder.
//
// Conventions (same as the Blockbench projects):
// - 16 Blockbench units = one tile; Blockbench's glTF export divides by 16.
// - Characters face north (-Z) in Blockbench; the game's actors face +Z, so they are turned around here.
// - A group named "glow" is drawn self-lit (lantern glass, barn window, collar tag).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const MODEL_NAMES = [
  'hay',
  'goathorns',
  'fence',
  'gate',
  'pen',
  'tree',
  'barn',
  'cow',
  'farmer',
  'dog',
  'goat',
  'scarecrow',
  'goldbell',
  'tile',
  'tile_path',
  'tallgrass',
  'tuft',
  'bush',
  'rock',
  'stump',
  'flowers',
  'silo',
  'trough',
  'sand_tile',
  'sand_path',
  'sagebrush',
  'drytuft',
  'saguaro',
  'pricklypear',
  'mesa',
  'ranch',
  'windpump',
  'fence_desert',
  'fence_moon',
  'ufo',
  'fence_sea',
  'moon_tile',
  'moon_path',
  'moonmoss',
  'moontuft',
  'spire',
  'cheese',
  'crater',
  'lander',
  'rocket',
  'dome',
  'solar',
  'rover',
  'jetty',
  'seaweed',
  'foam',
  'buoy',
  'island',
  'lighthouse',
  'rowboat',
  'sailboat',
  'style_strawhat',
  'style_flowers',
  'style_shades',
  'style_boppers',
  'style_snorkel',
  'style_crown',
  'tractor',
  'pumpkin',
  'woodpile',
  'well',
  'skull',
  'barrel',
  'wagon',
  'tumbleweed',
  'dish',
  'crate',
  'mast',
  'probe',
  'seastack',
  'lifering',
  'driftlog',
  'plot_wheat',
  'plot_carrot',
  'plot_cabbage',
  'plot_corn',
  'dirt',
  'stonewall',
  'hedge',
  'fruittree',
  'shed',
  'wheelbarrow',
  'woodcrate',
  'pond',
  'farmhouse',
  'chickencoop',
  'chicken',
  'shippingbin',
  'doghouse',
  'flowerbed',
  'sunflowers',
  'saloon',
  'generalstore',
  'watertower',
  'railtrack',
  'telegraph',
  'hitchpost',
  'wagontrail',
  'joshuatree',
  'truck',
  'train',
  'pier',
  'fishingboat',
  'cargobarge',
  'shipwreck',
  'lobsterpot',
  'seagull',
  'starfish',
  'shells',
  'coral',
  'beach',
  'umbrella',
  'lifeguard',
  'beachhuts',
  'townhouse_a',
  'townhouse_b',
  'townhouse_c',
  'ferriswheel',
  'cliffisle',
  'speedboat',
  'jetski',
  'yacht',
  'swimraft',
  'greenhouse',
  'habpod',
  'tube',
  'landingpad',
  'solarrow',
  'commstower',
  'rovertrack',
  'cheesemine',
  'lrv',
  'alsep',
  'footprints',
  'monolith',
  'harvester',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];
const TURNED: ReadonlySet<ModelName> = new Set<ModelName>(['cow', 'farmer', 'dog', 'goat', 'scarecrow']);

const templates = new Map<ModelName, THREE.Object3D>();

/** Loads every model that exists. Never throws; gives up on slow files after `timeoutMs`. */
export async function loadModels(timeoutMs = 5000): Promise<void> {
  const loader = new GLTFLoader();
  const all = Promise.all(
    MODEL_NAMES.map(async (name) => {
      try {
        const gltf = await loader.loadAsync(`models/${name}.glb`);
        prepare(gltf.scene);
        let root: THREE.Object3D = gltf.scene;
        if (TURNED.has(name)) {
          root = new THREE.Group();
          gltf.scene.rotation.y = Math.PI;
          root.add(gltf.scene);
        }
        templates.set(name, root);
      } catch {
        // not made yet: keep the code-built model
      }
    })
  );
  await Promise.race([all, new Promise((r) => setTimeout(r, timeoutMs))]);
}

/** Swap exact texture colours (0xRRGGBB pairs), e.g. to paint the same cow in each friend's colours. */
export type Recolor = { key: string; swaps: ReadonlyArray<readonly [number, number]> };

export const hasModel = (name: ModelName): boolean => templates.has(name);

/** A fresh copy of a loaded model (geometry and materials are shared), or null if it isn't loaded. */
export function modelCopy(name: ModelName, recolor?: Recolor): THREE.Object3D | null {
  const t = templates.get(name);
  if (!t) return null;
  const copy = t.clone(true);
  if (recolor && recolor.swaps.length) {
    copy.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return;
      o.material = recolored(o.material, recolor);
    });
  }
  return copy;
}

/** A single-mesh model as one geometry (in model space) + its material, for InstancedMesh. */
export type ModelMesh = { geometry: THREE.BufferGeometry; material: THREE.Material };
export function modelMesh(name: ModelName): ModelMesh | null {
  const t = templates.get(name);
  if (!t) return null;
  t.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  t.traverse((o) => {
    if (o instanceof THREE.Mesh) meshes.push(o);
  });
  const m = meshes[0];
  if (meshes.length !== 1 || !m || Array.isArray(m.material)) return null;
  return { geometry: m.geometry.clone().applyMatrix4(m.matrixWorld), material: m.material };
}

function prepare(root: THREE.Object3D): void {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    o.receiveShadow = true;
    if (!(o.material instanceof THREE.MeshStandardMaterial)) return;
    const m = o.material;
    m.roughness = 0.95;
    m.metalness = 0;
    if (m.map) {
      // Keep the painted pixels crisp up close.
      m.map.magFilter = THREE.NearestFilter;
      m.map.colorSpace = THREE.SRGBColorSpace;
      m.map.needsUpdate = true;
    }
    if (inGlow(o)) {
      const lit = m.clone();
      lit.emissive.set(0xffffff);
      lit.emissiveMap = m.map;
      lit.emissiveIntensity = 1;
      o.material = lit;
      o.castShadow = false;
    }
  });
}

function inGlow(o: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name === 'glow') return true;
  return false;
}

const recolorCache = new Map<string, THREE.MeshStandardMaterial>();
function recolored(m: THREE.MeshStandardMaterial, r: Recolor): THREE.MeshStandardMaterial {
  const k = `${m.uuid}|${r.key}`;
  const hit = recolorCache.get(k);
  if (hit) return hit;
  const out = m.clone();
  const img: unknown = m.map?.image;
  const drawable =
    img instanceof ImageBitmap || img instanceof HTMLImageElement || img instanceof HTMLCanvasElement ? img : null;
  const canvas = document.createElement('canvas');
  const ctx = drawable ? canvas.getContext('2d', { willReadFrequently: true }) : null;
  if (drawable && ctx && m.map) {
    canvas.width = drawable.width;
    canvas.height = drawable.height;
    ctx.drawImage(drawable, 0, 0);
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = data.data;
    const swap = new Map(r.swaps.map(([from, to]) => [from, to]));
    for (let i = 0; i < px.length; i += 4) {
      const to = swap.get(((px[i] ?? 0) << 16) | ((px[i + 1] ?? 0) << 8) | (px[i + 2] ?? 0));
      if (to === undefined) continue;
      px[i] = (to >> 16) & 255;
      px[i + 1] = (to >> 8) & 255;
      px[i + 2] = to & 255;
    }
    ctx.putImageData(data, 0, 0);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = m.map.flipY;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.wrapS = m.map.wrapS;
    tex.wrapT = m.map.wrapT;
    out.map = tex;
  }
  recolorCache.set(k, out);
  return out;
}
