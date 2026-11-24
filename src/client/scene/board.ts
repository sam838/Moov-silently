// The farm board: tiles, props, light overlays (bright = now, dim = next turn) and move rings.
import * as THREE from 'three';
import { blocks, tileAt, wakeTiles } from '../../shared/logic';
import type { Level, MoveDir, Place, RC } from '../../shared/types';
import { modelCopy, modelMesh, type ModelName } from '../actors/assets';
import { makeFence, makeGate, makeHay, makePen, mat, rbox } from '../actors/models';
import { WORLD_LOOK } from '../look';
import { PLACE_LOOKS } from './places';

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
  /** Cardboard-grass twist: the cutout on tile r,c falls flat (it fooled nobody but you). */
  topple: (p: RC) => void;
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
const UP = new THREE.Vector3(0, 1, 0);

export function buildBoard(L: Level, place: Place = 'farm'): Board {
  const look = PLACE_LOOKS[place];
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
  const slab = new THREE.Mesh(rbox(L.cols + 0.5, 0.3, L.rows + 0.5, 0.08), mat(look.slab));
  slab.position.y = -0.12;
  slab.receiveShadow = true;
  if (!WORLD_LOOK && !look.water) group.add(slab); // no board in the world look; no ground at all at sea

  let seed = L.id.length * 9301;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  // Tiles (instanced). The place's hand-made blocks (art/tile, art/sand_tile, ...) when loaded, else plain boxes.
  // Instance colours tint them: a light checker for readability, darker where you can hide.
  const grassModel = modelMesh(look.tile);
  const pathModel = modelMesh(look.path);
  const ownTileMat = grassModel ? null : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95 });
  const tileY = grassModel ? TILE_TOP : TILE_TOP - 0.08; // the model's top face is its origin
  const baseTint = grassModel ? look.tints : look.flat;
  // The world look drops the checker (one continuous field); hiding spots and fences keep their tint.
  const tint = WORLD_LOOK ? { ...baseTint, b: baseTint.a } : baseTint;
  // ...and closes the gaps between tiles.
  const spread = WORLD_LOOK ? (grassModel ? 16 / 15.6 : 1 / 0.94) : 1;
  const onPath = (ch: string) => ch === 'E' && !!pathModel;
  const cells: { cell: RC; ch: string }[] = [];
  for (let r = 0; r < L.rows; r++) {
    for (let c = 0; c < L.cols; c++) {
      const ch = L.map[r]?.[c] ?? '.';
      // No board in the world look: only hiding spots and the way out are marked on the ground.
      if ((WORLD_LOOK || look.water) && ch !== 'T' && ch !== 'K' && ch !== 'E') continue;
      if (look.water && (ch === 'T' || ch === 'K')) continue; // at sea the seaweed itself marks a hiding spot
      cells.push({ cell: [r, c], ch });
    }
  }
  const nPath = cells.filter((t) => onPath(t.ch)).length;
  const tiles = new THREE.InstancedMesh(
    grassModel?.geometry ?? rbox(0.94, 0.16, 0.94, 0.04),
    grassModel?.material ?? ownTileMat ?? undefined,
    Math.max(1, cells.length - nPath)
  );
  tiles.count = cells.length - nPath; // can be 0 in the world look (no hiding spots on this farm)
  const pathTiles = pathModel && nPath ? new THREE.InstancedMesh(pathModel.geometry, pathModel.material, nPath) : null;
  const tileMeshes = pathTiles ? [tiles, pathTiles] : [tiles];
  const slots: { mesh: THREE.InstancedMesh; idx: number; cell: RC; turn: THREE.Quaternion }[] = [];
  const m4 = new THREE.Matrix4();
  const one = new THREE.Vector3(spread, 1, spread);
  const tileCol = new THREE.Color();
  let nextGrass = 0;
  let nextPath = 0;
  for (const { cell, ch } of cells) {
    const [r, c] = cell;
    const path = onPath(ch);
    const mesh = path && pathTiles ? pathTiles : tiles;
    const idx = path ? nextPath++ : nextGrass++;
    // Turn each block a random quarter (the path only end-for-end) so the painted grass doesn't repeat.
    const quarter = path ? Math.floor(rnd() * 2) * 2 : Math.floor(rnd() * 4);
    const turn = new THREE.Quaternion().setFromAxisAngle(UP, (quarter * Math.PI) / 2);
    slots.push({ mesh, idx, cell, turn });
    mesh.setMatrixAt(idx, m4.compose(new THREE.Vector3(c - ox, tileY, r - oz), turn, one));
    mesh.setColorAt(idx, tileCol.setHex(ch === '#' ? tint.fence : ch === 'E' ? tint.exit : ch === 'T' || ch === 'K' ? tint.tall : (r + c) % 2 ? tint.a : tint.b));
  }
  for (const t of tileMeshes) {
    t.receiveShadow = true;
    group.add(t);
  }

  // Props
  const pens: THREE.Group[] = [];
  const props: { obj: THREE.Object3D; delay: number }[] = [];
  let gate = new THREE.Group();
  const hayProps: THREE.Group[] = [];
  /** Cardboard-grass cutouts by tile key, and when each started falling over. */
  const cards = new Map<string, THREE.Group>();
  const toppled = new Map<string, number>();
  const fences = new Set<THREE.Object3D>();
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
        hayProps.push(h);
        props.push({ obj: h, delay: introDelay([r, c]) });
      } else if (ch === '#') {
        const f = makeFence(place);
        fences.add(f);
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
      } else if (ch === 'K') {
        const card = makeCardboard(look.tall, look.water ? -0.6 : at.y, look.water ? 1.35 : 1);
        card.position.set(at.x, 0, at.z);
        group.add(card);
        cards.set(`${r},${c}`, card);
        props.push({ obj: card, delay: introDelay([r, c]) + INTRO_PROP_DELAY });
      }
    }
  }

  // World look: a fence around the field (where the map has none of its own) and a trail out of the gate.
  const extraMeshes: THREE.InstancedMesh[] = [];
  if (WORLD_LOOK) {
    const [er, ec] = L.exit;
    const out: RC = er === 0 ? [-1, 0] : er === L.rows - 1 ? [1, 0] : ec === 0 ? [0, -1] : [0, 1];
    // A rectangle of fence on the field's edge lines, one panel per tile side.
    const ring: { at: RC; turn: number; inside: RC; side: RC }[] = [];
    for (let c = 0; c < L.cols; c++) {
      ring.push({ at: [-0.5, c], turn: 0, inside: [0, c], side: [-1, 0] });
      ring.push({ at: [L.rows - 0.5, c], turn: 0, inside: [L.rows - 1, c], side: [1, 0] });
    }
    for (let r = 0; r < L.rows; r++) {
      ring.push({ at: [r, -0.5], turn: Math.PI / 2, inside: [r, 0], side: [0, -1] });
      ring.push({ at: [r, L.cols - 0.5], turn: Math.PI / 2, inside: [r, L.cols - 1], side: [0, 1] });
    }
    for (const { at, turn, inside, side } of ring) {
      const ch = L.map[inside[0]]?.[inside[1]] ?? '';
      if (ch === '#') continue; // the map already fences this side
      if (ch === 'E' && side[0] === out[0] && side[1] === out[1]) continue; // the way out stays open
      const f = makeFence(place);
      fences.add(f);
      f.position.copy(toWorld(at));
      f.rotation.y = turn;
      group.add(f);
      props.push({ obj: f, delay: introDelay(inside) });
    }
    if (pathModel) {
      const TRAIL = 5;
      const trail = new THREE.InstancedMesh(pathModel.geometry.clone(), pathModel.material, TRAIL);
      const along = new THREE.Quaternion().setFromAxisAngle(UP, out[0] === 0 ? Math.PI / 2 : 0);
      for (let k = 1; k <= TRAIL; k++) {
        const at = toWorld([er + out[0] * k, ec + out[1] * k]);
        trail.setMatrixAt(k - 1, m4.compose(new THREE.Vector3(at.x, tileY, at.z), along, one));
        trail.setColorAt(k - 1, tileCol.setHex(tint.exit));
      }
      trail.receiveShadow = true;
      group.add(trail);
      extraMeshes.push(trail);
    }
  }

  // At sea, fences, pens, the gate and hay stand down in the water instead of on top of it.
  if (look.water) for (const p of props) p.obj.position.y = fences.has(p.obj) ? 0.07 : p.obj.position.y - 0.1;

  // Hiding spots: hand-made clumps (art/tallgrass, art/sagebrush), two per tile turned against each other,
  // else cone blades.
  const clump = modelMesh(look.tall);
  // At sea one slim clump per square (two made a seaweed forest that buried the swimmers).
  const BLADES = clump ? (look.water ? 1 : 2) : 24;
  const bladeGeo = clump?.geometry ?? new THREE.ConeGeometry(0.045, 0.42, 4).translate(0, 0.21, 0);
  const ownBladeMat = clump ? null : new THREE.MeshStandardMaterial({ color: 0x4fae58, roughness: 0.8 });
  const blades = new THREE.InstancedMesh(bladeGeo, clump?.material ?? ownBladeMat ?? undefined, Math.max(1, grassPositions.length * BLADES));
  blades.count = grassPositions.length * BLADES;
  blades.castShadow = true;
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  let bi = 0;
  const bladeCol = new THREE.Color();
  const bladeBase: { m: THREE.Matrix4; delay: number }[] = [];
  for (const [gi, at] of grassPositions.entries()) {
    const spin = rnd() * Math.PI * 2;
    for (let k = 0; k < BLADES; k++) {
      if (clump) {
        const px = at.x + (rnd() - 0.5) * 0.12;
        const pz = at.z + (rnd() - 0.5) * 0.12;
        e.set(0, spin + k * 0.8, 0);
        const w = k ? 0.8 : 1;
        s.set(w, (0.85 + rnd() * 0.3) * (k ? 0.85 : 1), w);
        // At sea the seaweed grows from the sandy bottom (-0.62) and stands up out of the water.
        if (look.water) s.set(s.x * 0.72, s.y * 1.35, s.z * 0.72);
        m4.compose(new THREE.Vector3(px, look.water ? -0.6 : at.y, pz), q.setFromEuler(e), s);
        bladeCol.setHSL(0.25 + rnd() * 0.08, 0.35, 0.8 + rnd() * 0.12);
      } else {
        const px = at.x + (rnd() - 0.5) * 0.8;
        const pz = at.z + (rnd() - 0.5) * 0.8;
        e.set((rnd() - 0.5) * 0.5, rnd() * Math.PI, (rnd() - 0.5) * 0.5);
        s.set(1, 0.9 + rnd() * 0.7, 1);
        m4.compose(new THREE.Vector3(px, at.y, pz), q.setFromEuler(e), s);
        bladeCol.setHSL(look.bladeHue + rnd() * 0.06, look.bladeSat, 0.42 + rnd() * 0.16);
      }
      blades.setMatrixAt(bi, m4);
      bladeBase.push({ m: m4.clone(), delay: introDelay(grassCells[gi] ?? [0, 0]) + INTRO_PROP_DELAY + rnd() * 120 });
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
  const lastDelay = Math.max(...slots.map((t) => introDelay(t.cell)), 0) + INTRO_PROP_DELAY + 200;
  const applyIntro = (t: number) => {
    for (const { mesh, idx, cell, turn } of slots) {
      const k = clamp01((t - introDelay(cell)) / INTRO_TILE_MS);
      const e = easeOutBack(k);
      const sc = Math.max(0.001, 0.4 + 0.6 * e);
      tmpM.compose(tmpP.set(cell[1] - ox, tileY - (1 - e) * 0.9, cell[0] - oz), turn, tmpS.set(sc * spread, k <= 0 ? 0.001 : 1, sc * spread));
      mesh.setMatrixAt(idx, tmpM);
    }
    for (const m of tileMeshes) m.instanceMatrix.needsUpdate = true;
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

  const topple = (p: RC) => {
    const k = `${p[0]},${p[1]}`;
    if (cards.has(k) && !toppled.has(k)) toppled.set(k, performance.now());
  };

  const update = (time: number) => {
    // Cardboard grass sways like paper; a toppled one falls flat on its back.
    let ci = 0;
    for (const [k, card] of cards) {
      const t0 = toppled.get(k);
      const panel = card.children[0];
      if (panel) {
        if (t0 === undefined) {
          panel.rotation.x = Math.sin(time * 2.1 + ci * 1.3) * 0.07;
        } else {
          const f = Math.min(1, (performance.now() - t0) / 450);
          panel.rotation.x = -(Math.PI / 2) * f * f;
        }
      }
      ci++;
    }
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

    // Hay rocks in the current under water (the model inside each bale moves, so the bale itself stays on
    // its tile). On the Moon it just sits on the dust: low gravity, not no gravity.
    if (place === 'sea') {
      hayProps.forEach((h, i) => {
        const inner = h.children[0];
        if (!inner) return;
        const ph = i * 1.9;
        inner.position.y = Math.sin(time * 1.4 + ph) * 0.025;
        inner.rotation.z = Math.sin(time * 1.2 + ph) * 0.06;
      });
    }

    // At sea the float lines ride the waves.
    if (place === 'sea') {
      let i = 0;
      for (const f of fences) {
        const inner = f.children[0];
        if (inner) {
          inner.position.y = Math.sin(time * 1.6 + i * 0.9) * 0.025;
          inner.rotation.x = Math.sin(time * 1.3 + i * 0.7) * 0.06;
        }
        i++;
      }
    }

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
    for (const m of [...tileMeshes, ...extraMeshes]) m.geometry.dispose(); // per-board copies; model materials stay shared
    ownTileMat?.dispose();
    ownBladeMat?.dispose();
  };

  return {
    group,
    toWorld,
    toTile,
    setLight,
    setRings,
    setEarshot,
    pens,
    topple,
    gate,
    pickables,
    size: { w: L.cols + 0.5, d: L.rows + 0.5 },
    dispose,
    update,
    playIntro,
    endIntro,
  };
}

const STAND_MAT = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.9 });
const STAND_GEO = new THREE.BoxGeometry(0.05, 0.42, 0.05);
const BACK_MAT = new THREE.MeshStandardMaterial({ color: 0xb08a5a, roughness: 1 });
/**
 * Cardboard grass: the place's own hiding-spot clump, squashed flat into a painted cutout, glued to a
 * brown cardboard back and propped up on a little wooden stand. The tells: it's flat, and it has a stand.
 * children[0] is the panel (it sways, and falls over backwards when it gets someone caught).
 */
function makeCardboard(tall: ModelName, baseY: number, tallScale: number): THREE.Group {
  const g = new THREE.Group();
  const panel = new THREE.Group();
  panel.position.y = baseY;
  const art = modelCopy(tall);
  if (art) {
    art.scale.set(0.95, 0.9 * tallScale, 0.08); // flat as a sheet
    panel.add(art);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.62 * tallScale, 0.02), BACK_MAT);
  back.position.set(0, 0.31 * tallScale, -0.05);
  back.castShadow = true;
  panel.add(back);
  g.add(panel);
  // the stand: a leg propping the card up from behind
  const leg = new THREE.Mesh(STAND_GEO, STAND_MAT);
  leg.position.set(0, baseY + 0.18, -0.2);
  leg.rotation.x = 0.5;
  leg.castShadow = true;
  g.add(leg);
  return g;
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
