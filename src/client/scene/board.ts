// The farm board: tiles, props, light overlays (bright = now, dim = next turn) and move rings.
import * as THREE from 'three';
import { blocks, tileAt, wakeTiles } from '../../shared/logic';
import type { Level, MoveDir, RC } from '../../shared/types';
import { makeFence, makeGate, makeHay, makePen, mat, rbox } from '../actors/models';

export type Board = {
  group: THREE.Group;
  /** World position of the centre of tile (r, c), on the tile surface. */
  toWorld: (p: RC) => THREE.Vector3;
  /** Tile under a world point, or null if outside the board. */
  toTile: (v: THREE.Vector3) => RC | null;
  setLight: (now: Set<string>, next: Set<string>) => void;
  setRings: (b: RC, dirs: MoveDir[], hay?: boolean) => void;
  /** Sneeze twist: tiles within earshot of the sneezy friend (shown the turn before she sneezes). */
  setEarshot: (tiles: Set<string>) => void;
  pens: THREE.Group[];
  gate: THREE.Group;
  pickables: THREE.Object3D[];
  size: { w: number; d: number };
  dispose: () => void;
  update: (time: number) => void;
  /** Build the board in a wave from the far (gate) side. Lights stay hidden until it ends. */
  playIntro: () => void;
  endIntro: () => void;
};

/** Opening wave timing, shared with the actors so they pop in right after their tile. */
export const introDelay = (p: RC) => p[0] * 55 + p[1] * 18;
export const INTRO_TILE_MS = 420;
export const INTRO_PROP_DELAY = 140;

const easeOutBack = (k: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2);
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export const TILE_TOP = 0.12;
const LIGHT_NOW = new THREE.Color(0xffc93c);
const LIGHT_NEXT = new THREE.Color(0xffb02e);

const parseKey = (k: string): RC => {
  const [r = 0, c = 0] = k.split(',').map(Number);
  return [r, c];
};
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
  const colA = new THREE.Color(0x4f9a52);
  const colB = new THREE.Color(0x46904a);
  const colTall = new THREE.Color(0x2c6a33); // hiding spots read darker at a glance
  const colFence = new THREE.Color(0x3a4a3a);
  const colExit = new THREE.Color(0x6a7d5c);
  let i = 0;
  const tileCells: RC[] = [];
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const ch = L.map[r]?.[c] ?? '.';
      tileCells.push([r, c]);
      m4.makeTranslation(c - ox, TILE_TOP - 0.08, r - oz);
      tiles.setMatrixAt(i, m4);
      tiles.setColorAt(i, ch === '#' ? colFence : ch === 'E' ? colExit : ch === 'T' ? colTall : (r + c) % 2 ? colA : colB);
      i++;
    }
  }
  group.add(tiles);

  // Props
  const pens: THREE.Group[] = [];
  const props: { obj: THREE.Object3D; delay: number }[] = [];
  let gate = new THREE.Group();
  const grassPositions: THREE.Vector3[] = [];
  const grassCells: RC[] = [];
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const ch = L.map[r]?.[c] ?? '.';
      const at = toWorld([r, c]);
      if (ch === 'H') {
        const h = makeHay();
        h.position.copy(at);
        group.add(h);
        props.push({ obj: h, delay: introDelay([r, c]) });
      } else if (ch === '#') {
        const f = makeFence();
        f.position.copy(at);
        group.add(f);
        props.push({ obj: f, delay: introDelay([r, c]) });
      } else if (ch === 'P') {
        const p = makePen();
        p.position.copy(at);
        // Name plank nailed to the front rail: who is locked in here (drops with the fence when freed).
        const tag = makeNameTag(L.friends[pens.length] ?? '');
        tag.position.set(0, 0.26, 0.46);
        tag.rotation.x = -0.35;
        p.getObjectByName('rails')?.add(tag);
        group.add(p);
        pens.push(p);
        props.push({ obj: p, delay: introDelay([r, c]) });
      } else if (ch === 'E') {
        gate = makeGate();
        gate.position.copy(at);
        group.add(gate);
        props.push({ obj: gate, delay: introDelay([r, c]) });
      } else if (ch === 'T') {
        grassPositions.push(at);
        grassCells.push([r, c]);
      }
    }
  }

  // Tall grass: instanced blades, several per tile
  const BLADES = 24;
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
  const bladeBase: { m: THREE.Matrix4; delay: number }[] = [];
  for (const [gi, at] of grassPositions.entries()) {
    for (let k = 0; k < BLADES; k++) {
      const px = at.x + (rnd() - 0.5) * 0.8;
      const pz = at.z + (rnd() - 0.5) * 0.8;
      e.set((rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5);
      q.setFromEuler(e);
      const h = 0.9 + rnd() * 0.7;
      s.set(1, h, 1);
      m4.compose(new THREE.Vector3(px, at.y, pz), q, s);
      blades.setMatrixAt(bi, m4);
      bladeBase.push({ m: m4.clone(), delay: introDelay(grassCells[gi] ?? [0, 0]) + INTRO_PROP_DELAY + rnd() * 120 });
      bladeCol.setHSL(0.27 + rnd() * 0.06, 0.55, 0.42 + rnd() * 0.16);
      blades.setColorAt(bi, bladeCol);
      bi++;
    }
  }
  group.add(blades);

  // Light overlays. Danger must not be colour-only (game-ui-ux): tiles lit NOW are a solid warm glow,
  // tiles lit NEXT turn are warm diagonal stripes. Unlit + toneMapped:false keeps them saturated.
  const lightGeo = new THREE.PlaneGeometry(0.94, 0.94);
  lightGeo.rotateX(-Math.PI / 2);
  const nowMat = new THREE.MeshBasicMaterial({
    color: LIGHT_NOW,
    transparent: true,
    opacity: 0.7,
    depthWrite: false,
    toneMapped: false,
  });
  const stripes = stripeTexture();
  const nextMat = new THREE.MeshBasicMaterial({
    color: LIGHT_NEXT,
    map: stripes,
    transparent: true,
    opacity: 0.8,
    depthWrite: false,
    toneMapped: false,
  });
  const overlays = new Map<string, { now: THREE.Mesh; next: THREE.Mesh }>();
  const lightLayer = new THREE.Group();
  group.add(lightLayer);
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const at = toWorld([r, c]);
      const now = new THREE.Mesh(lightGeo, nowMat);
      const next = new THREE.Mesh(lightGeo, nextMat);
      for (const m of [now, next]) {
        m.position.set(at.x, TILE_TOP + 0.006, at.z);
        m.visible = false;
        m.renderOrder = 2;
        lightLayer.add(m);
      }
      overlays.set(`${r},${c}`, { now, next });
    }
  }
  // Twist overlays, also pattern-coded: dots = "a sleeping dog wakes if you stop here",
  // concentric arcs = "within earshot of the sneeze".
  const dots = patternTexture('dots');
  const arcs = patternTexture('arcs');
  const wakeMat = new THREE.MeshBasicMaterial({ color: 0xbfd9ff, map: dots, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
  const earMat = new THREE.MeshBasicMaterial({ color: 0xff9ec4, map: arcs, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false });
  for (const k of wakeTiles(L)) {
    const [r, c] = parseKey(k);
    if (r < 0 || c < 0 || r >= L.rows || c >= L.cols || blocks(tileAt(L, r, c))) continue;
    const m = new THREE.Mesh(lightGeo, wakeMat);
    const at = toWorld([r, c]);
    m.position.set(at.x, TILE_TOP + 0.004, at.z);
    m.renderOrder = 1;
    lightLayer.add(m);
  }
  const ear = new Map<string, THREE.Mesh>();
  for (const k of overlays.keys()) {
    const [r, c] = parseKey(k);
    const m = new THREE.Mesh(lightGeo, earMat);
    const at = toWorld([r, c]);
    m.position.set(at.x, TILE_TOP + 0.008, at.z);
    m.visible = false;
    m.renderOrder = 3;
    lightLayer.add(m);
    ear.set(k, m);
  }
  const setEarshot = (tiles: Set<string>) => {
    for (const [k, m] of ear) {
      const [r, c] = parseKey(k);
      m.visible = tiles.has(k) && !blocks(tileAt(L, r, c));
    }
  };

  const setLight = (nowSet: Set<string>, nextSet: Set<string>) => {
    for (const [k, o] of overlays) {
      o.now.visible = nowSet.has(k);
      o.next.visible = !o.now.visible && nextSet.has(k);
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
  const setRings = (b: RC, dirs: MoveDir[], hay = false) => {
    for (const d of MOVES) {
      const ring = rings[d];
      ring.material.color.setHex(hay ? 0xf0b429 : 0xfff3c4);
      const off = DIR_OFFSETS[d];
      const at = toWorld([b[0] + off[0], b[1] + off[1]]);
      ring.position.set(at.x, TILE_TOP + 0.02, at.z);
      ring.visible = dirs.includes(d);
    }
  };

  let introT0 = -1;
  const tmpM = new THREE.Matrix4();
  const tmpP = new THREE.Vector3();
  const tmpQ = new THREE.Quaternion();
  const tmpS = new THREE.Vector3();
  const lastDelay = Math.max(...tileCells.map(introDelay), 0) + INTRO_PROP_DELAY + 200;
  const applyIntro = (t: number) => {
    tileCells.forEach((cell, idx) => {
      const k = clamp01((t - introDelay(cell)) / INTRO_TILE_MS);
      const e = easeOutBack(k);
      const sc = Math.max(0.001, 0.4 + 0.6 * e);
      tmpM.compose(
        tmpP.set(cell[1] - ox, TILE_TOP - 0.08 - (1 - e) * 0.9, cell[0] - oz),
        tmpQ.identity(),
        tmpS.set(sc, k <= 0 ? 0.001 : 1, sc)
      );
      tiles.setMatrixAt(idx, tmpM);
    });
    tiles.instanceMatrix.needsUpdate = true;
    for (const p of props) {
      const k = clamp01((t - p.delay - INTRO_PROP_DELAY) / 380);
      p.obj.scale.setScalar(Math.max(0.001, easeOutBack(k)));
    }
    bladeBase.forEach((b, idx) => {
      const k = clamp01((t - b.delay) / 320);
      b.m.decompose(tmpP, tmpQ, tmpS);
      tmpS.y *= Math.max(0.001, easeOutBack(k));
      tmpM.compose(tmpP, tmpQ, tmpS);
      blades.setMatrixAt(idx, tmpM);
    });
    blades.instanceMatrix.needsUpdate = true;
  };
  const playIntro = () => {
    introT0 = performance.now();
    lightLayer.visible = false;
    applyIntro(0);
  };
  const endIntro = () => {
    if (introT0 < 0) return;
    introT0 = -1;
    applyIntro(1e9);
    lightLayer.visible = true;
  };

  const update = (time: number) => {
    if (introT0 >= 0) {
      const t = performance.now() - introT0;
      applyIntro(t);
      if (t > lastDelay + INTRO_TILE_MS + 400) endIntro();
    }
    const pulse = 0.5 + 0.5 * Math.sin(time * 4);
    for (const d of MOVES) {
      rings[d].material.opacity = 0.45 + 0.35 * pulse;
      rings[d].scale.setScalar(0.95 + 0.06 * pulse);
    }
    nextMat.opacity = 0.6 + 0.3 * pulse;
    stripes.offset.x = (time * 0.15) % 1; // stripes slowly drift: "this is coming"
    earMat.opacity = 0.55 + 0.4 * pulse;

    const ring = gate.getObjectByName('ring');
    if (ring) ring.rotation.z = time * 0.6;
  };

  const dispose = () => {
    group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
    });
    nowMat.dispose();
    nextMat.dispose();
    wakeMat.dispose();
    earMat.dispose();
    dots.dispose();
    arcs.dispose();
    stripes.dispose();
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
    setEarshot,
    pens,
    gate,
    pickables,
    size: { w: L.cols + 0.5, d: L.rows + 0.5 },
    dispose,
    update,
    playIntro,
    endIntro,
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

/** Diagonal warm stripes on transparent: the "lit next turn" pattern. */
function stripeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(255,255,255,0.95)';
    g.lineWidth = 9;
    for (let x = -64; x < 128; x += 21) {
      g.beginPath();
      g.moveTo(x, 64);
      g.lineTo(x + 64, 0);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Small repeating patterns for twist overlays (so they never rely on colour alone). */
function patternTexture(kind: 'dots' | 'arcs'): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  if (g) {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(255,255,255,0.14)';
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.95)';
    if (kind === 'dots') {
      for (let y = 8; y < 64; y += 16) for (let x = (y / 16) % 2 ? 16 : 8; x < 64; x += 16) {
        g.beginPath();
        g.arc(x, y, 3.2, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      g.lineWidth = 4;
      for (const r of [10, 22, 34]) {
        g.beginPath();
        g.arc(32, 32, r, -Math.PI * 0.8, -Math.PI * 0.2);
        g.stroke();
        g.beginPath();
        g.arc(32, 32, r, Math.PI * 0.2, Math.PI * 0.8);
        g.stroke();
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A small painted plank with a friend's name on it. */
function makeNameTag(name: string): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const draw = () => {
    const g = c.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 256, 80);
    g.fillStyle = '#7a5634';
    g.strokeStyle = '#4b321e';
    g.lineWidth = 6;
    g.beginPath();
    g.roundRect(4, 6, 248, 68, 10);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(0,0,0,0.12)';
    for (let x = 30; x < 250; x += 46) g.fillRect(x, 10, 2, 60);
    g.fillStyle = '#f3e6c8';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let size = 40;
    do {
      g.font = `700 ${size}px "Bitter Variable", Bitter, Georgia, serif`;
      size -= 2;
    } while (g.measureText(name).width > 220 && size > 18);
    g.fillText(name, 128, 42);
    tex.needsUpdate = true;
  };
  draw();
  // Redraw once the bundled font is ready (the first draw may use the fallback serif).
  void document.fonts?.ready.then(draw);
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(1.02, 0.32),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  m.renderOrder = 4;
  return m;
}
