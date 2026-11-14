// The farm board: tiles, props, light overlays (bright = now, dim = next turn) and move rings.
import * as THREE from 'three';
import type { Level, MoveDir, RC } from '../../shared/types';
import { makeFence, makeGate, makeHay, makePen, mat, rbox } from '../actors/models';

export type Board = {
  group: THREE.Group;
  /** World position of the centre of tile (r, c), on the tile surface. */
  toWorld: (p: RC) => THREE.Vector3;
  /** Tile under a world point, or null if outside the board. */
  toTile: (v: THREE.Vector3) => RC | null;
  setLight: (now: Set<string>, next: Set<string>) => void;
  setRings: (b: RC, dirs: MoveDir[]) => void;
  pens: THREE.Group[];
  gate: THREE.Group;
  pickables: THREE.Object3D[];
  size: { w: number; d: number };
  dispose: () => void;
  update: (time: number) => void;
};

export const TILE_TOP = 0.12;
const LIGHT_NOW = new THREE.Color(0xffd257);
const LIGHT_NEXT = new THREE.Color(0xffc040);

const MOVES: readonly MoveDir[] = ['up', 'down', 'left', 'right'];
const DIR_OFFSETS: Record<MoveDir, RC> = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] };

export function buildBoard(L: Level): Board {
  const group = new THREE.Group();
  const ox = (L.cols - 1) / 2;
  const oz = (L.rows - 1) / 2;
  const toWorld = (p: RC) => new THREE.Vector3(p[1] - ox, TILE_TOP, p[0] - oz);
  const toTile = (v: THREE.Vector3): RC | null => {
    const c = Math.round(v.x + ox);
    const r = Math.round(v.z + oz);
    if (r < 0 || c < 0 || r >= L.rows || c >= L.cols) return null;
    return [r, c];
  };

  // Base slab + rim
  const slab = new THREE.Mesh(rbox(L.cols + 0.5, 0.3, L.rows + 0.5, 0.08), mat(0x3b2b22));
  slab.position.y = -0.12;
  slab.receiveShadow = true;
  group.add(slab);

  // Tiles (instanced). Two greens in a checker for readability.
  const tileGeo = rbox(0.94, 0.16, 0.94, 0.04);
  const tileMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const tiles = new THREE.InstancedMesh(tileGeo, tileMat, L.rows * L.cols);
  tiles.receiveShadow = true;
  const m4 = new THREE.Matrix4();
  const colA = new THREE.Color(0x3f8f66);
  const colB = new THREE.Color(0x37825c);
  const colFence = new THREE.Color(0x3a4a3a);
  const colExit = new THREE.Color(0x6a7d5c);
  let i = 0;
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const ch = L.map[r]?.[c] ?? '.';
      m4.makeTranslation(c - ox, TILE_TOP - 0.08, r - oz);
      tiles.setMatrixAt(i, m4);
      tiles.setColorAt(i, ch === '#' ? colFence : ch === 'E' ? colExit : (r + c) % 2 ? colA : colB);
      i++;
    }
  }
  group.add(tiles);

  // Props
  const pens: THREE.Group[] = [];
  let gate = new THREE.Group();
  const grassPositions: THREE.Vector3[] = [];
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const ch = L.map[r]?.[c] ?? '.';
      const at = toWorld([r, c]);
      if (ch === 'H') {
        const h = makeHay();
        h.position.copy(at);
        group.add(h);
      } else if (ch === '#') {
        const f = makeFence();
        f.position.copy(at);
        group.add(f);
      } else if (ch === 'P') {
        const p = makePen();
        p.position.copy(at);
        group.add(p);
        pens.push(p);
      } else if (ch === 'E') {
        gate = makeGate();
        gate.position.copy(at);
        group.add(gate);
      } else if (ch === 'T') {
        grassPositions.push(at);
      }
    }
  }

  // Tall grass: instanced blades, several per tile
  const BLADES = 16;
  const bladeGeo = new THREE.ConeGeometry(0.045, 0.42, 4);
  bladeGeo.translate(0, 0.21, 0);
  const blades = new THREE.InstancedMesh(
    bladeGeo,
    new THREE.MeshStandardMaterial({ color: 0x4fae58, roughness: 0.8 }),
    Math.max(1, grassPositions.length * BLADES)
  );
  blades.count = grassPositions.length * BLADES;
  blades.castShadow = true;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  let bi = 0;
  let seed = L.id.length * 9301;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  const bladeCol = new THREE.Color();
  for (const at of grassPositions) {
    for (let k = 0; k < BLADES; k++) {
      const px = at.x + (rnd() - 0.5) * 0.8;
      const pz = at.z + (rnd() - 0.5) * 0.8;
      e.set((rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5);
      q.setFromEuler(e);
      const h = 0.7 + rnd() * 0.6;
      s.set(1, h, 1);
      m4.compose(new THREE.Vector3(px, at.y, pz), q, s);
      blades.setMatrixAt(bi, m4);
      bladeCol.setHSL(0.3 + rnd() * 0.05, 0.45, 0.38 + rnd() * 0.12);
      blades.setColorAt(bi, bladeCol);
      bi++;
    }
  }
  group.add(blades);

  // Light overlays: one plane per tile, colour/opacity set per turn.
  const lightGeo = new THREE.PlaneGeometry(0.94, 0.94);
  lightGeo.rotateX(-Math.PI / 2);
  const overlays = new Map<string, THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>>();
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const m = new THREE.Mesh(
        lightGeo,
        new THREE.MeshBasicMaterial({
          color: LIGHT_NOW,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        })
      );
      const at = toWorld([r, c]);
      m.position.set(at.x, TILE_TOP + 0.005, at.z);
      m.visible = false;
      m.renderOrder = 2;
      group.add(m);
      overlays.set(`${r},${c}`, m);
    }
  }
  const setLight = (now: Set<string>, next: Set<string>) => {
    for (const [k, m] of overlays) {
      if (now.has(k)) {
        m.visible = true;
        m.material.color.copy(LIGHT_NOW);
        m.material.opacity = 0.72;
        m.userData.pulse = 0;
      } else if (next.has(k)) {
        m.visible = true;
        m.material.color.copy(LIGHT_NEXT);
        m.material.opacity = 0.3;
        m.userData.pulse = 1;
      } else {
        m.visible = false;
        m.userData.pulse = 0;
      }
    }
  };

  // Move rings around Bessie
  const ringGeo = new THREE.RingGeometry(0.3, 0.4, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const rings: Record<MoveDir, THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>> = {
    up: makeRing(ringGeo),
    down: makeRing(ringGeo),
    left: makeRing(ringGeo),
    right: makeRing(ringGeo),
  };
  const pickables: THREE.Object3D[] = [];
  for (const d of MOVES) {
    const ring = rings[d];
    ring.userData.dir = d;
    group.add(ring);
    // Generous invisible hit area so fingers don't need to be precise.
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.dir = d;
    ring.add(hit);
    pickables.push(hit);
  }
  const setRings = (b: RC, dirs: MoveDir[]) => {
    for (const d of MOVES) {
      const ring = rings[d];
      const off = DIR_OFFSETS[d];
      const at = toWorld([b[0] + off[0], b[1] + off[1]]);
      ring.position.set(at.x, TILE_TOP + 0.02, at.z);
      ring.visible = dirs.includes(d);
    }
  };

  const update = (time: number) => {
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    for (const d of MOVES) {
      rings[d].material.opacity = 0.45 + 0.35 * pulse;
      rings[d].scale.setScalar(0.95 + 0.06 * pulse);
    }
    for (const m of overlays.values()) {
      if (m.visible && m.userData.pulse === 1) m.material.opacity = 0.22 + 0.14 * pulse;
    }
    const ring = gate.getObjectByName('ring');
    if (ring) ring.rotation.z = time * 0.6;
  };

  const dispose = () => {
    group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    for (const m of overlays.values()) m.material.dispose();
    lightGeo.dispose();
    ringGeo.dispose();
    bladeGeo.dispose();
    tileMat.dispose();
  };

  return {
    group,
    toWorld,
    toTile,
    setLight,
    setRings,
    pens,
    gate,
    pickables,
    size: { w: L.cols + 0.5, d: L.rows + 0.5 },
    dispose,
    update,
  };
}

function makeRing(geo: THREE.RingGeometry) {
  const m = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.7, depthWrite: false })
  );
  m.renderOrder = 3;
  m.visible = false;
  return m;
}
