// Renderer, camera, night lighting, scenery around the board, and the frame loop.
import * as THREE from 'three';
import { modelCopy, modelMesh, type ModelName } from '../actors/assets';
import type { Place } from '../../shared/types';
import { makeBarn, makeTree } from '../actors/models';
import { DESERT_V2, MOON_V2, NIGHT_V2, OCEAN_V2, SCENERY_V2, WORLD_GROUND_Y, WORLD_LOOK } from '../look';
import { DEFAULT_MOOD, NIGHT_LOOKS, PLACE_LOOKS } from './places';

/** Height of the meadow around the board (the world look raises it to meet the field). */
const GROUND_Y = WORLD_LOOK ? WORLD_GROUND_Y : -0.25;
/** Models allowed in the getaway lane behind the farm (the road and the railroad themselves). */
const LANE_OK: ReadonlySet<string> = new Set(['dirt', 'wagontrail', 'railtrack', 'telegraph', 'rovertrack', 'footprints']);
/** The ocean's surface: just under the tile tops, so lantern light and move rings sit on the water. */
export const WATER_Y = 0.065;
/** Top of the sand in the shallow lagoon (the field): deep enough that the swimmers' legs clear it. */
const SEABED_Y = -0.62;
/** The sand block's top surface above its origin. */
const TILE_TOP_SAND = 0.12;
/** Where scenery stands at the current place (the ground, or the water surface). */
let baseY = GROUND_Y;
/** World look, wide screens: how many rows the follow camera shows around Bessie. */
/** Follow camera (bigger squares): how much of the field it shows around Bessie. Wide screens crop rows,
 *  phones in portrait crop columns (that's what limits square size on each). */
const FOLLOW_ROWS = 5.4;
const FOLLOW_COLS = 5.2;

export type FrameFn = (dt: number, time: number) => void;

export type World = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  moon: THREE.DirectionalLight;
  /** Re-fit the camera to a board of size w × d (tiles), keeping it inside the safe area. */
  fit: (w: number, d: number) => void;
  setSafeArea: (topPx: number, bottomPx: number, leftPx?: number, rightPx?: number) => void;
  /**
   * Main menu: frame the farm (its fence, and the gate's posts) between two screen lines, centred left to
   * right, `gapPx` from each line, as big as fits (`sidePx` from the screen edges). The camera holds still.
   * Returns where the farm landed (CSS px), so the menu can close in on it when the screen is taller than
   * the farm needs. setSafeArea leaves this mode.
   */
  frameBetween: (topPx: number, bottomPx: number, gapPx: number, sidePx: number) => { top: number; bottom: number };
  /** Slow idle camera sway (used behind the main menu). */
  setDrift: (on: boolean) => void;
  /** Register a per-frame callback; returns an unsubscribe function. */
  onFrame: (fn: FrameFn) => () => void;
  pick: (x: number, y: number, objs: THREE.Object3D[]) => THREE.Intersection | null;
  groundAt: (x: number, y: number, height: number) => THREE.Vector3 | null;
  project: (v: THREE.Vector3) => { x: number; y: number; visible: boolean };
  /** Sky, ground and scenery for a board of w × d tiles at a place. */
  setScenery: (w: number, d: number, place?: Place) => void;
  /** Swoop the camera down onto the board over `ms` milliseconds. */
  playIntro: (ms: number) => void;
  /** Jump the camera straight to its resting position. */
  endIntro: () => void;
  /** Screen shake: add trauma 0..1 (shake = trauma², decays in real time). */
  addTrauma: (amount: number) => void;
  /** The getaway: the camera glides over to this object and keeps it in view (null = back to normal). */
  showcase: (obj: THREE.Object3D | null) => void;
  /** World look: the camera follows this object on wide screens (null = frame the whole board). */
  setFocus: (obj: THREE.Object3D | null) => void;
  /** World look: show the whole farm instead of following (the "see everything" button). */
  setOverview: (on: boolean) => void;
  /** Push the camera in towards a point (caught!), or back out with null. */
  punchIn: (at: THREE.Vector3 | null) => void;
  /** Is the camera cropping the board to follow Bessie right now (so the overview button is useful)? */
  canFollow: () => boolean;
  /** A small photo of the scene around `focus` (the farmer's evidence when you're caught), or null. */
  snapshot: (focus: THREE.Object3D | null) => string | null;
};

export function createWorld(canvas: HTMLCanvasElement): World {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // soft since r182; PCFSoftShadowMap is deprecated
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new THREE.Scene();
  const SKY = 0x101c33;
  scene.background = new THREE.Color(SKY);
  const fog = new THREE.Fog(SKY, 16, 34);
  scene.fog = fog;

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  // Night lighting: cool moon + soft sky fill. Lanterns (warm point lights) are added by the guards.
  // Softer, less blue fill so greens stay green; the moon is the key light (2–3 per r155+ units).
  const hemi = new THREE.HemisphereLight(0x8fa3d6, 0x3a3226, 1.25);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xd6e0ff, 2.8);
  moon.position.set(-5, 10, 4);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 30;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);

  // Ground
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x1d3b27, roughness: 0.85 });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = GROUND_Y;
  ground.receiveShadow = true;
  scene.add(ground);

  // The ocean (only at sea): a faceted surface rolling gently. Waves stay small near the field so the
  // light overlays on the tiles always sit above the water.
  const waterGeo = new THREE.PlaneGeometry(90, 90, 64, 64).rotateX(-Math.PI / 2);
  const waterPos = waterGeo.getAttribute('position');
  // Clear, pixel-textured water: you see the sand below it (bright in the shallows, dark in the deep).
  const waterMat = new THREE.MeshStandardMaterial({
    map: WATER.texture,
    color: 0xffffff,
    roughness: 0.25,
    metalness: 0.1,
    flatShading: true,
    transparent: true,
    opacity: 0.76,
  });
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = WATER_Y;
  water.receiveShadow = true;
  water.visible = false;
  scene.add(water);
  const waveAt = (x: number, z: number, t: number) => {
    // Rolling swell out at sea, nearly calm inside the field (so lantern light always sits on top).
    const calm = Math.min(1, Math.max(0.18, (Math.hypot(x, z) - 4.5) / 9));
    return (Math.sin(x * 0.5 + t * 0.9) * 0.09 + Math.cos(z * 0.55 - t * 0.7) * 0.09 + Math.sin((x + z) * 0.9 + t * 1.3) * 0.035) * calm;
  };

  // Moon disc in the sky
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.2, 32),
    new THREE.MeshBasicMaterial({ map: moonTexture(), transparent: true, fog: false, toneMapped: false })
  );
  scene.add(moonDisc);

  // Fireflies
  const FLIES = 40;
  const flyPos = new Float32Array(FLIES * 3);
  const flySeed = Array.from({ length: FLIES }, () => ({ ph: Math.random() * 100, sp: 0.3 + Math.random() * 0.7 }));
  const flyGeo = new THREE.BufferGeometry();
  const flyAttr = new THREE.BufferAttribute(flyPos, 3);
  flyGeo.setAttribute('position', flyAttr);
  const flyMat = new THREE.PointsMaterial({
    size: 0.09,
    color: 0xfff2a0,
    map: dotTexture(),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const flies = new THREE.Points(flyGeo, flyMat);
  scene.add(flies);
  const flyBase: THREE.Vector3[] = [];
  /** Under water the motes are bubbles: they rise instead of drifting. */
  let motesRise = false;

  // Fog distances as multiples of the camera distance (per place: the Moon fades to black space sooner).
  let fogK: [number, number] = [1.15, 2.6];

  // A starfield on a dome high above (seen on wide screens and during the camera swoop), for space places.
  const starGeo = new THREE.BufferGeometry();
  {
    const pts: number[] = [];
    let sd = 99;
    const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 700; i++) {
      const a = r() * Math.PI * 2;
      const el = 0.08 + r() * 1.3;
      pts.push(Math.cos(a) * Math.cos(el) * 70, Math.sin(el) * 70, Math.sin(a) * Math.cos(el) * 70);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  }
  const stars = new THREE.Points(
    starGeo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })
  );
  stars.visible = false;
  scene.add(stars);

  const scenery = new THREE.Group();
  scene.add(scenery);
  let sceneryKey = '';
  let tufts: THREE.InstancedMesh | null = null;
  /** At sea: the seabed, sand blocks stepping down from a shallow lagoon (the field) into the deep. */
  let seabed: THREE.InstancedMesh | null = null;
  /** Moving light on the lagoon floor. */
  let caustics: THREE.Mesh | null = null;
  /** Windmill rotors (named "rotor" in the models), turned every frame. */
  const rotors: THREE.Object3D[] = [];
  /** Big machines that crawl back and forth far out (the Moon's harvester), throwing dust. */
  const crawlers: { obj: THREE.Object3D; x0: number; z0: number; dir: THREE.Vector3; span: number; speed: number }[] = [];
  /** Things that turn slowly: the Ferris wheel. */
  const slowRotors: THREE.Object3D[] = [];
  /** Moon: loose things float and turn. Sea: boats and buoys ride the waves, a shark fin circles. */
  const floaters: { obj: THREE.Object3D; base: number; phase: number; how: 'float' | 'sway' }[] = [];
  const fish: { obj: THREE.Object3D; radius: number; speed: number; phase: number; height: number; cx?: number; cz?: number }[] = [];
  const setScenery = (w: number, d: number, place: Place = 'farm') => {
    const k = `${w}x${d}@${place}`;
    if (k === sceneryKey) return;
    sceneryKey = k;
    const look = PLACE_LOOKS[place];
    const night = NIGHT_V2 ? NIGHT_LOOKS[place] : null;
    const sky = night?.sky ?? look.sky;
    scene.background = new THREE.Color(sky);
    fog.color.setHex(sky);
    renderer.toneMappingExposure = night?.exposure ?? 1.2;
    waterMat.color.setHex(night?.water ?? 0xffffff);
    if (WORLD_LOOK) {
      // The meadow wears the same painted grass (or sand) as the field, one tile per repeat.
      groundMat.map = groundTexture(place);
      groundMat.color.setHex(look.tints.a);
    } else {
      groundMat.map = null;
      groundMat.color.setHex(look.ground);
    }
    groundMat.needsUpdate = true;
    water.visible = !!look.water;
    ground.visible = !look.water;
    baseY = look.water ? WATER_Y : GROUND_Y;
    hemi.color.setHex(night?.hemiSky ?? look.hemiSky);
    hemi.groundColor.setHex(night?.hemiGround ?? look.hemiGround);
    moon.color.setHex(night?.keyLight ?? look.keyLight);
    const mood = night?.mood ?? look.mood ?? DEFAULT_MOOD;
    moon.intensity = mood.key;
    hemi.intensity = mood.fill;
    // A low sun throws long, hard shadows across the dust.
    if (mood.sun === 'low') moon.position.set(-8, 7, 2.5);
    else moon.position.set(-5, 10, 4);
    fogK = mood.fog;
    stars.visible = mood.stars;
    doFit();
    moonDisc.visible = look.scene.sky !== 'none';
    moonDisc.material.map = look.scene.sky === 'earth' ? earthTexture() : moonTexture();
    moonDisc.material.needsUpdate = true;
    moonDisc.scale.setScalar(look.scene.sky === 'earth' ? 1.6 : 1);
    flyMat.color.setHex(look.scene.motes.color);
    motesRise = look.scene.motes.rise;
    tufts?.geometry.dispose();
    tufts?.dispose();
    tufts = null;
    seabed?.geometry.dispose();
    seabed?.dispose();
    seabed = null;
    caustics?.geometry.dispose();
    caustics = null;
    rotors.length = 0;
    slowRotors.length = 0;
    crawlers.length = 0;
    floaters.length = 0;
    fish.length = 0;
    scenery.clear();
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const UP = new THREE.Vector3(0, 1, 0);
    // Everything placed so far, as circles, so nothing overlaps.
    const taken: { x: number; z: number; r: number }[] = [];
    // The getaway lane: the back road and the strip out to the railroad, from the left fence to the far
    // right. The truck and the ship leave along it, the train runs in it: nothing is ever placed there.
    const laneZ0 = -(d / 2 + 0.25) - 3.0;
    const laneZ1 = -(d / 2 + 0.25) + 0.15;
    const inLane = (x: number, z: number, r: number) => z + r > laneZ0 && z - r < laneZ1 && x + r > -w / 2 - 0.25;
    const isClear = (x: number, z: number, r: number) =>
      !inLane(x, z, r) && taken.every((t) => Math.hypot(x - t.x, z - t.z) > r + t.r);
    const offBoard = (x: number, z: number, margin: number) => Math.abs(x) > w / 2 + margin || Math.abs(z) > d / 2 + margin;
    // In front of the board, between it and the camera: only low things go there.
    const cameraSide = (x: number, z: number) => z > d / 2 + 0.3 && Math.abs(x) < w / 2 + 2;
    const add = (o: THREE.Object3D, x: number, z: number, r: number, turn: number, scale: number) => {
      o.position.set(x, baseY, z);
      o.rotation.y = turn;
      o.scale.setScalar(scale);
      scenery.add(o);
      taken.push({ x, z, r });
      const rotor = o.getObjectByName('rotor');
      if (rotor) rotors.push(rotor);
      const slow = o.getObjectByName('wheel_slow');
      if (slow) slowRotors.push(slow);
    };
    // (Nothing floats on the Moon: low gravity still holds things down.)
    const FLOAT_ON_MOON = new Set<string>([]);
    const BOB_AT_SEA = new Set<string>(['buoy', 'sailboat', 'rowboat', 'barrel', 'crate', 'lifering', 'driftlog', 'fishingboat', 'cargobarge', 'yacht', 'speedboat', 'jetski', 'swimraft']);
    // How far floating junk sits down in the water (it's authored standing on the ground).
    const SINK: Partial<Record<string, number>> = { barrel: 0.24, crate: 0.17, fishingboat: -0.06 };
    const put = (name: ModelName, x: number, z: number, r: number, turn = rnd() * Math.PI * 2, scale = 1): THREE.Object3D | null => {
      // only roads, tracks and their poles may sit in the getaway lane
      if (!LANE_OK.has(name) && inLane(x, z, Math.min(r, 0.5))) return null;
      const o = modelCopy(name);
      if (!o) return null;
      add(o, x, z, r, turn, scale);
      if (place === 'moon' && FLOAT_ON_MOON.has(name)) floaters.push({ obj: o, base: GROUND_Y + 0.8 + rnd() * 2.2, phase: rnd() * 10, how: 'float' });
      if (place === 'sea' && BOB_AT_SEA.has(name)) {
        const base = baseY - (SINK[name] ?? 0) * scale;
        o.position.y = base;
        floaters.push({ obj: o, base, phase: rnd() * 10, how: 'sway' });
      }
      return o;
    };

    // The home corner, behind the board on the left: the main building and what stands around it
    // (offsets in the building's own frame). All of it comes from the place's scene (places.ts).
    const sc = look.scene;
    const homeX = -w / 2 - 2.6;
    const homeZ = -d / 2 + 0.5;
    const homeTurn = 0.5;
    const nearHome = (lx: number, lz: number) =>
      new THREE.Vector3(lx, 0, lz).applyAxisAngle(UP, homeTurn).add(new THREE.Vector3(homeX, 0, homeZ));
    // The farm laid out like a real little farm instead of scattered props (?scenery=v1: the old scatter).
    const planned =
      (place === 'farm' && SCENERY_V2) || (place === 'desert' && DESERT_V2) || (place === 'sea' && OCEAN_V2) || (place === 'moon' && MOON_V2);
    if (planned) {
      // (the barn and what stands by it are placed by layoutFarm, beside the crop field)
    } else if (sc.home.model === 'barn') add(makeBarn(), homeX, homeZ, sc.home.r, homeTurn, 1);
    else put(sc.home.model, homeX, homeZ, sc.home.r, homeTurn);
    for (const n of planned ? [] : sc.nearHome) {
      const at = nearHome(n.at[0], n.at[1]);
      put(n.model, at.x, at.z, n.r, n.turn === 'random' ? rnd() : homeTurn + n.turn);
    }

    if (planned && place === 'farm') layoutFarm();
    if (planned && place === 'desert') layoutDesert();
    if (planned && place === 'sea') layoutSea();
    if (planned && place === 'moon') layoutMoon();
    // The Moon, after the films and the real landings. LEFT, a lonely mining base (Moon, 2009): white habitat
    // pods joined by tube corridors, the greenhouse dome, a solar field, the comms tower. RIGHT, an Apollo
    // landing site (First Man, Apollo 13): the gold lander with its flag, the lunar rover with its umbrella
    // dish, science left on the dust and a trail of boot prints between them. Far out: a black monolith in
    // its pit (2001), and a giant harvester crawling across the plain throwing dust. Rover tracks loop round
    // the field; the back one stays clear for the getaway saucer.
    function layoutMoon() {
      const fx = w / 2 + 0.25;
      const fz = d / 2 + 0.25;
      const Q = Math.PI / 2;
      for (let x = -fx - 0.85; x <= fx + 0.85; x += 1) put('rovertrack', x, -fz - 0.75, 0.5, Q);
      for (let z = -fz + 0.25; z <= fz + 0.75; z += 1) {
        put('rovertrack', -fx - 0.85, z, 0.5, 0);
        put('rovertrack', fx + 0.85, z, 0.5, 0);
      }
      // LEFT: the mining base
      const lx = -fx - 2.3;
      put('habpod', lx, -fz + 1.6, 0.8, Q, 0.9);
      put('habpod', lx, -fz + 4.2, 0.8, Q, 0.9);
      for (let x = lx - 1.2; x >= lx - 2.5; x -= 1) put('tube', x - 0.2, -fz + 2.9, 0.4, 0);
      put('greenhouse', lx - 3.9, -fz + 2.9, 1.5, 0, 1.05);
      put('tube', lx, -fz + 5.6, 0.4, Q);
      put('habpod', lx, -fz + 7, 0.8, Q, 0.9);
      put('commstower', lx - 2.2, -fz + 5.6, 0.4, 0.2);
      for (let z = -fz + 6.5; z <= fz + 0.5; z += 1.15) for (let x = lx - 4.6; x <= lx - 2.6; x += 1.05) put('solarrow', x, z, 0.4, 0, 0.9);
      put('crate', -fx - 1.7, -fz + 8.4, 0.3, 0.3);
      put('crate', -fx - 1.95, -fz + 8.75, 0.3, -0.2);
      // RIGHT: the landing site. The lander, the flag on it; the rover parked a few steps off; science out
      // on the dust; boot prints walked between them.
      const lan = new THREE.Vector3(fx + 3.2, 0, -fz + 2.4);
      put('lander', lan.x, lan.z, 1.3, 0.5, 0.95);
      const rov = new THREE.Vector3(fx + 2.6, 0, -fz + 6.2);
      put('lrv', rov.x, rov.z, 0.8, -0.35, 1.0);
      put('alsep', fx + 5.4, -fz + 5.2, 0.6, 0.6, 1.0);
      const prints = (a: THREE.Vector3, b: THREE.Vector3) => {
        const steps = Math.floor(a.distanceTo(b));
        const turn = Math.atan2(b.x - a.x, b.z - a.z);
        for (let n = 1; n < steps; n++) {
          const t = n / steps;
          put('footprints', a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 0.01, turn, 0.9);
        }
      };
      prints(lan, rov);
      prints(lan, new THREE.Vector3(fx + 5.4, 0, -fz + 5.2));
      put('cheesemine', fx + 5.2, fz - 0.4, 1.0, -0.4, 0.9);
      // FAR OUT: the monolith in its pit, the harvester crawling across the plain, craters and spires
      put('monolith', fx + 7.6, -fz + 1.6, 1.4, -0.5, 1.0);
      const harv = put('harvester', -fx - 9.7, -fz + 3.6, 2.2, 0, 0.85);
      if (harv) crawlers.push({ obj: harv, x0: harv.position.x, z0: harv.position.z, dir: new THREE.Vector3(0, 0, 1), span: 2.5, speed: 0.06 });
      for (let n = 0, tries = 0; n < 8 && tries < 200; tries++) {
        const x = (rnd() - 0.5) * (w + 24);
        const z = (rnd() - 0.5) * (d + 16) - 1;
        if (!offBoard(x, z, 5) || !isClear(x, z, 0.5)) continue;
        put(rnd() < 0.5 ? 'spire' : 'rock', x, z, 0.5, rnd() * 6, 0.8 + rnd() * 0.6);
        n++;
      }
    }
    // The ocean: the farm's lagoon between a seaside holiday town and a fishing coast. LEFT, the holiday
    // side: a beach along the left pier (umbrellas, a lifeguard tower, beach huts, a swimming raft and jet
    // skis), town houses behind it, a Ferris wheel lit up at night on the back corner. RIGHT, the fishing
    // side: boats moored along the right pier, a rocky pine island with the lighthouse, a yacht. Behind,
    // buoys mark the sea lane (the getaway ship leaves along it). Gulls over the island and the beach,
    // never over the lagoon; starfish, shells and coral on the sandy bottom.
    function layoutSea() {
      const fx = w / 2 + 0.25;
      const fz = d / 2 + 0.25;
      const Q = Math.PI / 2;
      const DECK = 3.4 / 16; // a pier's deck above the water
      const SAND = 1 / 16; // the beach's top above the water
      const lift = (o: THREE.Object3D | null, by: number) => {
        if (o) o.position.y += by;
        return o;
      };
      // piers down both sides of the lagoon (on the left it's the beach's boardwalk)
      for (let z = -fz + 0.75; z <= fz + 0.75; z += 1) {
        put('pier', -fx - 0.85, z, 0.5, 0);
        put('pier', fx + 0.85, z, 0.5, 0);
      }

      // LEFT: the beach, three columns of sand behind the boardwalk, from the back corner to the front
      const z0 = -fz + 0.75;
      const z1 = fz + 1.75;
      for (let z = z0; z <= z1; z += 1) for (let c = 0; c < 3; c++) put('beach', -fx - 1.85 - c, z, 0.5, 0);
      lift(put('lifeguard', -fx - 2.1, -fz + (z1 - z0) * 0.45 + 0.75, 0.6, Q, 0.9), SAND);
      const towels: [number, number][] = [[-1.9, 1.4], [-2.9, 2.6], [-2.0, 4.6], [-3.0, 6.0], [-2.1, 7.6], [-3.1, 8.9], [-2.0, 10.4]];
      for (const [dx, dz] of towels) {
        if (z0 + dz > z1) continue;
        lift(put('umbrella', -fx + dx + (rnd() - 0.5) * 0.3, z0 + dz - 0.75, 0.35, rnd() * 6, 0.85), SAND);
      }
      for (let z = z0 + 0.6; z < z1 - 1.5; z += 4.2) lift(put('beachhuts', -fx - 4.35, z + 1.2, 1.1, Q), SAND);
      const houses: ModelName[] = ['townhouse_a', 'townhouse_b', 'townhouse_c'];
      for (let z = z0 - 0.2, n = 0; z <= z1 + 0.5; z += 1.25, n++) put(houses[n % houses.length] ?? 'townhouse_a', -fx - 5.6, z, 0.5, Q, 0.95 + (n % 3) * 0.06);
      lift(put('ferriswheel', -fx - 3.4, -fz - 1.5, 1.4, 0, 1.15), 0);
      for (let x = -fx - 5.5; x <= -fx - 1.5; x += 1) put('beach', x, -fz - 1.5, 0.5, 0); // the wheel stands on the beach's corner
      put('beach', -fx - 4.85, -fz - 0.5, 0.5, 0);
      put('beach', -fx - 1.85, -fz - 0.5, 0.5, 0);
      put('swimraft', -fx - 2.2, fz + 2.9, 0.6, 0.3, 1.0);
      put('jetski', -fx + 0.4, fz + 2.2, 0.35, -0.5);
      put('jetski', -fx - 0.3, fz + 2.9, 0.35, 0.4);

      // RIGHT: the fishing pier, the boats, pots and crates on the deck, the island and the lighthouse
      for (let z = -fz + 1.7, n = 0; z < fz - 1.0; z += 2.6, n++) put('fishingboat', fx + 2.3, z, 0.8, n % 2 ? Math.PI : 0, 0.95);
      lift(put('lobsterpot', fx + 0.85, -fz + 1.4, 0.3, 0.3), DECK);
      lift(put('woodcrate', fx + 0.75, -fz + 3.2, 0.3, 0.2, 0.8), DECK);
      lift(put('barrel', fx + 1.0, -fz + 3.55, 0.25, 0), DECK);
      lift(put('lobsterpot', fx + 0.85, -fz + 5.6, 0.3, -0.4), DECK);
      const isleX = fx + 5.3;
      const isleZ = -fz + 1.9;
      put('cliffisle', isleX, isleZ, 1.6, Math.PI, 1.25);
      lift(put('lighthouse', isleX + 0.15, isleZ + 0.1, 0.1, 0.4, 0.85), (13 / 16) * 1.25 - 0.1);
      for (const [dx, dz] of [[0.85, 0.75], [-1.05, 0.8], [0.85, -0.85], [-1.05, -0.75], [-0.2, 0.95]]) {
        const t = makeTree(0.75 + rnd() * 0.3);
        add(t, isleX + (dx ?? 0), isleZ + (dz ?? 0), 0.01, rnd() * Math.PI, t.scale.x);
        t.position.y += (8 / 16) * 1.25;
      }
      put('yacht', fx + 5.7, fz - 1.4, 1.6, 0.06);
      put('speedboat', fx + 3.6, fz + 1.7, 0.7, 0.9);
      put('shipwreck', fx + 6.3, fz + 2.9, 1.5, 0.6, 1.0);

      // BEHIND: buoys along the far edge of the sea lane, sea stacks out past them
      for (let x = -fx - 1.5; x <= fx + 11; x += 3) put('buoy', x, -fz - 3.45, 0.3, rnd() * 6, 0.85);
      put('seastack', -fx - 1.2, -fz - 5.2, 1.2, 1.1, 1.1);
      put('seastack', fx + 3.5, -fz - 5, 1.2, 2.2, 1);
      put('sailboat', fx - 3, -fz - 6.5, 1.5, 0.5, 1.6);

      // under the water: starfish, shells and coral on the sand just outside the fence and on the terraces
      const cols = Math.round(w - 0.5);
      const rows = Math.round(d - 0.5);
      const bedTop = (x: number, z: number) => {
        const out = Math.max(0, Math.abs(x) - cols / 2, Math.abs(z) - rows / 2);
        const steps = out <= 0.6 ? 0 : Math.min(5, Math.ceil((out - 0.6) * 0.8));
        return SEABED_Y - steps * 0.375 + TILE_TOP_SAND;
      };
      const bits: ModelName[] = ['starfish', 'shells', 'coral', 'coral', 'starfish'];
      for (let n = 0, tries = 0; n < 26 && tries < 400; tries++) {
        const side = rnd();
        const x = side < 0.5 ? (rnd() < 0.5 ? -1 : 1) * (cols / 2 + 0.15 + rnd() * 1.6) : (rnd() - 0.5) * (cols + 2);
        const z = side < 0.5 ? (rnd() - 0.5) * (rows + 1) : rows / 2 + 0.15 + rnd() * 1.6;
        const o = modelCopy(bits[n % bits.length] ?? 'starfish');
        if (!o) continue;
        add(o, x, z, 0.01, rnd() * Math.PI * 2, 0.8 + rnd() * 0.5);
        o.position.y = bedTop(x, z);
        n++;
      }
      // gulls: circling over the island and over the beach, never over the lagoon
      const flocks: [number, number, number][] = [[isleX, isleZ, 1.3], [isleX, isleZ, 1.9], [-fx - 3.3, -fz + 3, 1.4], [-fx - 3.3, fz - 1.5, 1.6]];
      flocks.forEach(([cx, cz, radius], n) => {
        const gull = modelCopy('seagull');
        if (!gull) return;
        const holder = new THREE.Group();
        gull.rotation.y = -Math.PI / 2; // the model flies along -Z; the circling code moves things along +X
        gull.rotation.x = 0.12;
        holder.add(gull);
        holder.scale.setScalar(1.2);
        scenery.add(holder);
        fish.push({ obj: holder, radius, speed: (0.35 + rnd() * 0.15) * (n % 2 ? -1 : 1), phase: rnd() * Math.PI * 2, height: 2.1 + n * 0.25, cx, cz });
      });
    }
    // The desert ranch on the edge of a frontier town: the ranch house and its windpump by the left road,
    // the town's main street (saloon, general store, water tower) on the right road, the railroad and its
    // telegraph line behind, wagon-rut roads round the field, Joshua trees and saguaros, mesas far off.
    function layoutDesert() {
      const fx = w / 2 + 0.25;
      const fz = d / 2 + 0.25;
      const Q = Math.PI / 2;
      // wagon-rut roads: down both sides and along the back (ruts run along each road)
      for (let x = -fx - 0.85; x <= fx + 0.85; x += 1) put('wagontrail', x, -fz - 0.75, 0.5, Q);
      for (let z = -fz + 0.25; z <= fz + 1.5; z += 1) {
        put('wagontrail', -fx - 0.85, z, 0.5, 0);
        put('wagontrail', fx + 0.85, z, 0.5, 0);
      }
      // the railroad behind the back road, telegraph poles along it
      for (let x = -fx - 9; x <= fx + 9; x += 1) put('railtrack', x, -fz - 2.4, 0.45, 0);
      for (let x = -fx - 8; x <= fx + 8; x += 3.5) put('telegraph', x, -fz - 3.25, 0.2, 0);
      // LEFT: the ranch house square to the road, doors to the farm; windpump and trough beside it, the
      // ranch's wagon and water barrels, a hay yard
      const lroad = -fx - 0.85;
      const ranchX = lroad - 0.5 - 1.1;
      const ranchZ = -fz + 1.5;
      put('ranch', ranchX, ranchZ, 1.2, Q);
      put('windpump', ranchX - 0.4, ranchZ + 2.1, 0.6, 0);
      put('trough', lroad - 1.0, ranchZ + 2.3, 0.4, 0);
      put('wagon', ranchX - 0.7, ranchZ + 4.1, 1, 0.25);
      put('barrel', lroad - 0.9, ranchZ + 3.6, 0.25, 0);
      put('barrel', lroad - 1.3, ranchZ + 3.85, 0.25, 0, 0.9);
      put('hay', ranchX - 0.8, ranchZ + 5.8, 0.4, 0.2);
      put('hay', ranchX + 0.2, ranchZ + 5.95, 0.4, -0.15);
      put('hay', ranchX - 0.3, ranchZ + 6.85, 0.4, 0.4);
      put('woodpile', ranchX - 2.4, ranchZ - 0.2, 0.5, Q);
      // RIGHT: main street on the road: the saloon and the general store facing the farm across the road,
      // a hitching post and barrels on the boardwalk side, the water tower behind them
      const rroad = fx + 0.85;
      const saloonZ = -fz + 1.6;
      put('saloon', rroad + 0.5 + 1.15, saloonZ, 1.3, -Q);
      put('hitchpost', rroad + 0.55, saloonZ + 1.75, 0.2, Q);
      const storeZ = saloonZ + 3.1;
      put('generalstore', rroad + 0.5 + 1.0, storeZ, 1.1, -Q);
      put('barrel', rroad + 0.75, storeZ + 1.55, 0.25, 0);
      put('woodcrate', rroad + 0.8, storeZ - 1.45, 0.25, 0.3);
      put('watertower', rroad + 3.5, saloonZ + 1.5, 0.7, 0.3);
      put('wagon', rroad + 1.9, storeZ + 2.7, 1, -Q + 0.15);
      // the desert around: saguaros and Joshua trees in loose stands, rocks and a skull, mesas far off
      const stands: [number, number, ModelName][] = [
        [-fx - 7, -fz - 1, 'saguaro'], [-fx - 7.5, fz - 1.5, 'joshuatree'], [fx + 7.5, -fz + 1, 'joshuatree'],
        [fx + 7, fz, 'saguaro'], [-fx - 3.5, fz + 3.5, 'saguaro'], [fx + 3.5, fz + 4, 'joshuatree'],
      ];
      for (const [cx, cz, model] of stands) {
        for (let i = 0, tries = 0; i < 4 && tries < 40; tries++) {
          const x = cx + (rnd() - 0.5) * 3.5;
          const z = cz + (rnd() - 0.5) * 3;
          if (!offBoard(x, z, 0.9) || !isClear(x, z, 0.5) || cameraSide(x, z)) continue;
          put(model, x, z, 0.5, rnd() * Math.PI * 2, 0.85 + rnd() * 0.45);
          i++;
        }
      }
      for (let i = 0, tries = 0; i < 10 && tries < 80; tries++) {
        const x = (rnd() - 0.5) * (w + 18);
        const z = (rnd() - 0.5) * (d + 12);
        if (!offBoard(x, z, 1.6) || !isClear(x, z, 0.3)) continue;
        put(rnd() < 0.8 ? 'rock' : 'skull', x, z, 0.3, rnd() * 6, 0.7 + rnd() * 0.5);
        i++;
      }
      for (let i = 0, tries = 0; i < 8 && tries < 80; tries++) {
        const x = (rnd() - 0.5) * (w + 16);
        const z = (rnd() - 0.5) * (d + 10);
        if (!offBoard(x, z, 1.2) || !isClear(x, z, 0.3)) continue;
        put('tumbleweed', x, z, 0.3, rnd() * 6, 0.8 + rnd() * 0.4);
        i++;
      }
    }
    function layoutFarm() {
      const fx = w / 2 + 0.25; // just outside the fence
      const fz = d / 2 + 0.25;
      const Q = Math.PI / 2;
      // The barn stands at the head of the crop field, square to the farm, its doors looking across the
      // path at the field in the middle.
      const barnX = -fx - 2.35;
      const barnZ = -fz + 1.1;
      add(makeBarn(), barnX, barnZ, 1.3, Q, 1);
      // the silo stands right beside the barn, level with its front, so the camera sees them side by side;
      // the trough by its back wall
      put('silo', barnX - 1.6, barnZ + 0.55, 0.6, rnd());
      put('trough', barnX - 1.55, barnZ - 0.75, 0.5, Q);
      // Dirt paths: one round the field (back and both sides), joined at the corners; out the barn doors.
      for (let x = -fx - 0.85; x <= fx + 3.2; x += 1) put('dirt', x, -fz - 0.75, 0.5, 0);
      for (let z = -fz + 0.25; z <= fz + 0.5; z += 1) put('dirt', -fx - 0.85, z, 0.5, 0);
      // Crop fields on the left: three columns of plots, grouped by crop, a scarecrow keeping watch.
      const crops: ModelName[] = ['plot_wheat', 'plot_wheat', 'plot_wheat', 'plot_carrot', 'plot_carrot', 'plot_cabbage', 'plot_cabbage', 'plot_corn', 'plot_corn', 'plot_corn'];
      // the field starts below the barn (the barn and silo stand at the back-left corner)
      const fieldZ = barnZ + 1.9;
      const rowsN = Math.max(3, Math.floor(fz + 0.5 - fieldZ));
      for (let i = 0; i < rowsN; i++) {
        const z = fieldZ + i;
        const crop = crops[Math.floor((i / rowsN) * crops.length)] ?? 'plot_wheat';
        for (let k = 0; k < 3; k++) put(crop, -fx - 2 - k, z, 0.5, 0);
      }
      put('scarecrow', -fx - 3, fieldZ + Math.floor(rowsN / 2), 0.3, Math.PI * 0.85, 0.95);
      // the field's edges: a stone wall on the far side, a hedge along the front
      for (let i = 0; i < rowsN; i++) put('stonewall', -fx - 4.75, fieldZ + i, 0.3, Q);
      for (let k = 0; k < 3; k++) put('stonewall', -fx - 2 - k, fieldZ - 0.65, 0.3, 0);
      for (let k = 0; k < 3; k++) put('hedge', -fx - 2 - k, fieldZ + rowsN - 0.35, 0.3, 0);
      // The orchard on the right: apple trees in neat rows, a path between them and the fence.
      for (let z = -fz + 0.25; z <= fz + 0.5; z += 1) put('dirt', fx + 0.85, z, 0.5, 0);
      // The homestead on the right, along the road down the farm's right side: the tool shed at the end of
      // the back path, then the farmer's house standing right at the roadside (porch step on the road, lit
      // windows: he's up late), his dog house and his shipping bin either side of the porch.
      const F = -Q; // facing the farm (-x), across the road
      const road = fx + 0.85; // the road's centre (tiles are 1 wide)
      const shedX = fx + 3.3;
      const shedZ = -fz + 0.95; // its front stays clear of the back road (the getaway lane)
      put('shed', shedX, shedZ, 1.1, 0);
      put('wheelbarrow', shedX + 1.5, shedZ + 1.2, 0.3, 0.6);
      // The house: its porch step (1.41 tiles in front of its middle) ends exactly at the road's edge.
      const houseX = road + 0.5 + 1.41;
      const houseZ = -fz + 3.6;
      put('farmhouse', houseX, houseZ, 1.2, F);
      put('doghouse', road + 0.95, houseZ - 1.55, 0.35, F);
      put('shippingbin', road + 0.85, houseZ + 1.5, 0.35, F);
      for (let i = 0; i < 3; i++) put('pumpkin', road + 1.4 + i * 0.4, houseZ + 1.85 + (i % 2) * 0.25, 0.2, rnd() * 6, 0.8);
      // Beside the house: the pond, and below it the farmer's flower garden, right on the roadside:
      // tulip beds with a row of sunflowers at the back, a hedge round its outer edges.
      const gardenZ = houseZ + 2.55;
      const gardenRows = Math.max(2, Math.floor(fz + 0.6 - gardenZ));
      // the pond just below the flower garden, past its bottom hedge, centred on the garden
      put('pond', road + 2, gardenZ + gardenRows + 0.65, 1.3, 0);
      for (let i = 0; i < gardenRows; i++) {
        for (let k = 0; k < 3; k++) put(k === 2 ? 'sunflowers' : 'flowerbed', road + 1 + k, gardenZ + i, 0.5, (i + k) % 2 ? Math.PI : 0);
        put('hedge', road + 3.75, gardenZ + i, 0.3, Q);
      }
      for (let k = 0; k < 3; k++) put('hedge', road + 1 + k, gardenZ + gardenRows - 0.35, 0.3, 0);
      // Woods round the edges: trees in clumps, framing the farm (not dotted everywhere).
      const woods: [number, number][] = [
        [-fx - 8, -fz - 2], [-fx - 8.5, fz - 1], [fx + 9, -fz - 1], [fx + 9.5, fz + 1], [0, -fz - 6.5], [-fx - 3, -fz - 6], [fx + 4, -fz - 6.5],
      ];
      for (const [cx, cz] of woods) {
        for (let i = 0, tries = 0; i < 8 && tries < 60; tries++) {
          const x = cx + (rnd() - 0.5) * 4;
          const z = cz + (rnd() - 0.5) * 3.5;
          if (!offBoard(x, z, 0.9) || !isClear(x, z, 0.5) || cameraSide(x, z)) continue;
          const t = makeTree(0.9 + rnd() * 0.6);
          add(t, x, z, 0.5, rnd() * Math.PI, t.scale.x);
          i++;
        }
      }
      // A few flowers along the paths.
      for (let i = 0; i < 10; i++) {
        const z = -fz + rnd() * (d + 0.5);
        const side = rnd() < 0.5 ? -fx - 1.35 : fx + 1.35;
        if (isClear(side, z, 0.15)) put('flowers', side, z, 0.15, rnd() * 6, 0.8);
      }
    }

    // Small things in a ring close around the board, where the camera can see them.
    for (const it of planned ? [] : sc.ring) {
      const [lo, hi] = it.scale;
      for (let tries = 0, n = 0; tries < 200 && n < it.count; tries++) {
        const x = (rnd() - 0.5) * (w + 7);
        const z = (rnd() - 0.5) * (d + 6);
        if (!offBoard(x, z, 0.35 + it.r) || !isClear(x, z, it.r) || (!it.low && cameraSide(x, z))) continue;
        put(it.model, x, z, it.r, rnd() * Math.PI * 2, lo + rnd() * (hi - lo));
        n++;
      }
    }
    // Little scenes around the farm: a few props together, turned as one, never in front of the camera.
    for (const sp of planned ? [] : sc.spots) {
      for (let n = 0, tries = 0; n < sp.count && tries < 300; tries++) {
        const x = (rnd() - 0.5) * (w + 15);
        const z = (rnd() - 0.5) * (d + 11) - 1;
        if (!offBoard(x, z, sp.r + 0.8) || cameraSide(x, z) || !isClear(x, z, sp.r)) continue;
        taken.push({ x, z, r: sp.r });
        const turn = rnd() * Math.PI * 2;
        for (const it of sp.items) {
          const at = new THREE.Vector3(it.at[0], 0, it.at[1]).applyAxisAngle(UP, turn);
          put(it.model, x + at.x, z + at.z, 0.01, turn + (it.turn ?? (rnd() - 0.5) * 0.5), it.scale ?? 1);
        }
        n++;
      }
    }
    // More small things, spread wider than the ring: they fill the edges of wide screens.
    for (const it of planned ? [] : sc.wide) {
      const [lo, hi] = it.scale;
      for (let tries = 0, n = 0; tries < 300 && n < it.count; tries++) {
        const x = (rnd() - 0.5) * (w + 24);
        const z = (rnd() - 0.5) * (d + 16) - 1;
        if (!offBoard(x, z, 2.2 + it.r) || !isClear(x, z, it.r) || (!it.low && cameraSide(x, z))) continue;
        put(it.model, x, z, it.r, rnd() * Math.PI * 2, lo + rnd() * (hi - lo));
        n++;
      }
    }

    // Big things far out behind the board; the fog turns them into a skyline.
    if (sc.far && (!planned || place === 'desert')) {
      const [lo, hi] = sc.far.scale;
      for (let i = 0, tries = 0; i < sc.far.count && tries < 60; tries++) {
        const a = Math.PI * (1.08 + rnd() * 0.84);
        const dist = 15 + rnd() * 6;
        const x = Math.cos(a) * dist;
        const z = Math.sin(a) * dist - 3;
        if (!isClear(x, z, 3)) continue;
        put(sc.far.model, x, z, 3, rnd() * Math.PI * 2, lo + rnd() * (hi - lo));
        i++;
      }
    }

    // The "trees": pines, saguaros, crystal spires, kelp.
    let placed = 0;
    const [tLo, tHi] = sc.tall.scale;
    for (let tries = 0; tries < 400 && placed < (planned ? 0 : sc.tall.count); tries++) {
      const x = (rnd() - 0.5) * 26;
      const z = (rnd() - 0.5) * 26 - 3;
      if (!offBoard(x, z, 0.9) || !isClear(x, z, 0.45)) continue;
      if (z > d / 2 + 2.5 && Math.abs(x) < w / 2 + 2) continue; // keep the camera side open
      const scale = tLo + rnd() * (tHi - tLo);
      const turn = rnd() * Math.PI;
      if (sc.tall.model === 'tree') {
        const t = makeTree(scale);
        add(t, x, z, 0.45, turn, t.scale.x);
      } else {
        put(sc.tall.model, x, z, 0.45, turn, scale);
      }
      placed++;
    }

    // Round crater bowls around the field: a dark floor and a raised, low-poly rim catching the sun.
    if (sc.craters) {
      for (let i = 0, tries = 0; i < sc.craters && tries < 300; tries++) {
        const big = i < 4;
        const rad = big ? 1.1 + rnd() * 1.2 : 0.35 + rnd() * 0.6;
        const x = (rnd() - 0.5) * 30;
        const z = (rnd() - 0.5) * 30 - 3;
        if (!offBoard(x, z, rad + 0.3) || !isClear(x, z, rad)) continue;
        const c = makeCrater(rad);
        c.position.set(x, baseY, z);
        c.rotation.y = rnd() * Math.PI;
        scenery.add(c);
        taken.push({ x, z, r: rad });
        i++;
      }
    }

    // At sea: the seabed. The field is a shallow sandy lagoon; around it the sand drops away in block
    // terraces into deep water, and the colour fades from bright sand to deep blue (like a voxel ocean).
    if (look.water) {
      const sand = modelMesh('sand_tile');
      if (sand) {
        const R = 22;
        const n = (2 * R + 1) * (2 * R + 1);
        seabed = new THREE.InstancedMesh(sand.geometry, sand.material, n);
        const m4 = new THREE.Matrix4();
        const q = new THREE.Quaternion();
        const shallow = new THREE.Color(0xfff2cc);
        const deep = new THREE.Color(0x1d4660);
        const col = new THREE.Color();
        const spread = new THREE.Vector3(16 / 15.6, 1, 16 / 15.6);
        // Line the blocks up with the field's squares (w x d is the field plus a half-square rim).
        const cols = Math.round(w - 0.5);
        const rows = Math.round(d - 0.5);
        const ox = cols % 2 ? 0 : 0.5;
        const oz = rows % 2 ? 0 : 0.5;
        let k = 0;
        for (let gz = -R; gz <= R; gz++) {
          for (let gx = -R; gx <= R; gx++) {
            const x = gx + ox;
            const z = gz + oz;
            // Distance outside the field (in squares): 0 inside the lagoon.
            const out = Math.max(0, Math.abs(x) - cols / 2, Math.abs(z) - rows / 2);
            const steps = out <= 0.6 ? 0 : Math.min(5, Math.ceil((out - 0.6) * 0.8));
            const top = SEABED_Y - steps * 0.375 - (steps > 0 && rnd() < 0.15 ? 0.375 : 0);
            m4.compose(new THREE.Vector3(x, top, z), q.setFromAxisAngle(UP, Math.floor(rnd() * 4) * (Math.PI / 2)), spread);
            seabed.setMatrixAt(k, m4);
            const depthK = Math.min(1, (SEABED_Y - top) / 1.1);
            col.copy(shallow).lerp(deep, depthK);
            col.multiplyScalar(0.93 + rnd() * 0.1);
            seabed.setColorAt(k, col);
            k++;
          }
        }
        seabed.count = k;
        seabed.receiveShadow = true;
        scenery.add(seabed);
        // Caustics: rippling light lines dancing on the sand of the lagoon and the first terrace.
        caustics = new THREE.Mesh(
          new THREE.PlaneGeometry(cols + 4, rows + 4).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({
            map: CAUSTICS.texture,
            transparent: true,
            opacity: NIGHT_V2 ? NIGHT_LOOKS[place].caustics : 0.55,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        CAUSTICS.texture.repeat.set((cols + 4) / 2, (rows + 4) / 2);
        caustics.position.set(0, SEABED_Y + 0.01, 0);
        scenery.add(caustics);
      }
    }

    // At sea: a shark fin circles the field (it's just looking).
    if (place === 'sea') {
      for (let i = 0; i < 2; i++) {
        const f = makeFin();
        scenery.add(f);
        fish.push({ obj: f, radius: Math.max(w, d) / 2 + 2.5 + i * 4 + rnd() * 2, speed: (0.16 + rnd() * 0.08) * (i ? -1 : 1), phase: rnd() * Math.PI * 2, height: 0 });
      }
    }

    // Tufts all over the ground, one instanced mesh.
    const tuft = modelMesh(look.tuft);
    if (tuft) {
      const TUFTS = sc.tufts;
      tufts = new THREE.InstancedMesh(tuft.geometry, tuft.material, TUFTS);
      tufts.receiveShadow = true;
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      let n = 0;
      for (let tries = 0; tries < TUFTS * 4 && n < TUFTS; tries++) {
        const a = rnd() * Math.PI * 2;
        const dist = Math.sqrt(rnd()) * 16;
        const x = Math.cos(a) * dist;
        const z = Math.sin(a) * dist;
        if (!offBoard(x, z, 0.3) || !isClear(x, z, 0.05)) continue;
        const sc = 0.8 + rnd() * 0.7;
        m4.compose(new THREE.Vector3(x, baseY, z), q.setFromAxisAngle(UP, rnd() * Math.PI * 2), new THREE.Vector3(sc, sc, sc));
        tufts.setMatrixAt(n++, m4);
      }
      tufts.count = n;
      scenery.add(tufts);
    }
    flyBase.length = 0;
    for (let i = 0; i < FLIES; i++) {
      const edge = rnd() < 0.5;
      flyBase.push(
        new THREE.Vector3(
          edge ? (rnd() < 0.5 ? -1 : 1) * (w / 2 + 0.5 + rnd() * 3) : (rnd() - 0.5) * (w + 6),
          0.3 + rnd() * 1.4,
          edge ? (rnd() - 0.5) * (d + 4) : (rnd() < 0.5 ? -1 : 1) * (d / 2 + 0.5 + rnd() * 2.5)
        )
      );
    }
    const s = moon.shadow.camera;
    const half = Math.max(w, d) / 2 + 1.5;
    s.left = -half;
    s.right = half;
    s.top = half;
    s.bottom = -half;
    s.updateProjectionMatrix();
  };

  // Safe area: HUD on top, controls at the bottom (in CSS px)
  let safeTop = 80;
  let safeBottom = 110;
  let safeLeft = 12;
  let safeRight = 12;
  let drift = false;
  let driftClock = 0;
  /** Main-menu framing (frameBetween), or null for the usual safe-area fit. */
  let frame: { top: number; bottom: number; gap: number; side: number } | null = null;
  let framed = { top: 0, bottom: 0 };
  let boardW = 7.5;
  let boardD = 9.5;
  let focusObj: THREE.Object3D | null = null;
  let showcaseObj: THREE.Object3D | null = null;
  let overview = false;
  const pan = new THREE.Vector3();
  const punch = new THREE.Vector3();
  const punchWant = new THREE.Vector3();
  const panWant = new THREE.Vector3();
  const restPos = new THREE.Vector3();
  const focusPos = new THREE.Vector3();
  // Only on wide screens: a phone in portrait already shows the whole board at a good size.
  const canFollow = () =>
    WORLD_LOOK && !!focusObj && (camera.aspect >= 1 ? boardD > FOLLOW_ROWS + 0.5 : boardW > FOLLOW_COLS + 0.5);
  const following = () => canFollow() && !overview;

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    doFit();
  };

  const corners: THREE.Vector3[] = [];
  // Resting camera, as computed by doFit (orbit around fitTarget).
  let fitDist = 12;
  let fitElev = 1;
  const fitTarget = new THREE.Vector3();
  // Camera intro: orbit from high + turned + far away down to the resting spot.
  let introStart = 0;
  let introMs = 0;
  const placeOrbit = (yaw: number, elev: number, dist: number) => {
    camera.position.set(
      fitTarget.x + dist * Math.sin(yaw) * Math.cos(elev),
      fitTarget.y + dist * Math.sin(elev),
      fitTarget.z + dist * Math.cos(yaw) * Math.cos(elev)
    );
    camera.lookAt(fitTarget);
  };
  const stepIntro = () => {
    if (introMs <= 0) return;
    const k = Math.min(1, (performance.now() - introStart) / introMs);
    const e = 1 - Math.pow(1 - k, 3); // ease-out cubic: fast start, gentle landing
    const startElev = Math.min(THREE.MathUtils.degToRad(80), fitElev + 0.35);
    placeOrbit(-0.55 * (1 - e), startElev + (fitElev - startElev) * e, fitDist * (1.75 - 0.75 * e));
    if (k >= 1) introMs = 0;
  };
  const doFit = () => {
    const W = canvas.clientWidth || window.innerWidth;
    const H = canvas.clientHeight || window.innerHeight;
    camera.clearViewOffset();
    camera.updateProjectionMatrix();
    corners.length = 0;
    const viewD = following() && camera.aspect >= 1 ? FOLLOW_ROWS : boardD;
    const viewW = following() && camera.aspect < 1 ? FOLLOW_COLS : boardW;
    if (frame) {
      // The fence ring sits half a tile outside the cells (board size = cells + 0.5); the gate's posts
      // and the tall grass reach about 1.05 up, the fence feet sit on the ground.
      const hw = Math.max(0.5, (boardW - 0.5) / 2);
      const hd = Math.max(0.5, (boardD - 0.5) / 2);
      // The back row also has the gate (its posts and sign stand about 1.45 high).
      for (const x of [-hw, hw]) {
        corners.push(new THREE.Vector3(x, 1.45, -hd), new THREE.Vector3(x, 0.05, -hd));
        corners.push(new THREE.Vector3(x, 1.05, hd), new THREE.Vector3(x, 0.05, hd));
      }
    } else {
      for (const x of [-viewW / 2, viewW / 2])
        for (const y of [-0.2, 0.9])
          for (const z of [-viewD / 2 - 0.4, viewD / 2]) corners.push(new THREE.Vector3(x, y, z));
    }
    // Steeper view in portrait (more board, less sky); flatter in landscape.
    const elev = THREE.MathUtils.degToRad(camera.aspect < 1 ? 58 : 52);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const target = new THREE.Vector3(0, 0, 0.2);
    let topN = 1 - (2 * safeTop) / H;
    let botN = -1 + (2 * safeBottom) / H;
    let leftN = -1 + (2 * safeLeft) / W;
    let rightN = 1 - (2 * safeRight) / W;
    if (frame) {
      topN = 1 - (2 * (frame.top + frame.gap)) / H;
      botN = 1 - (2 * (frame.bottom - frame.gap)) / H;
      leftN = -1 + (2 * frame.side) / W;
      rightN = 1 - (2 * frame.side) / W;
    }
    const availH = Math.max(0.1, topN - botN);
    const availW = Math.max(0.1, rightN - leftN);
    const bounds = (dist: number) => {
      camera.position.copy(target).addScaledVector(dir, dist);
      camera.lookAt(target);
      camera.updateMatrixWorld();
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const c of corners) {
        const p = c.clone().project(camera);
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
      return { minX, maxX, minY, maxY };
    };
    let lo = 3;
    let hi = 60;
    for (let i = 0; i < 30; i++) {
      const mid = (lo + hi) / 2;
      const b = bounds(mid);
      if (b.maxX - b.minX <= availW && b.maxY - b.minY <= availH) hi = mid;
      else lo = mid;
    }
    const b = bounds(hi);
    restPos.copy(camera.position);
    fitDist = hi;
    // Fog follows the camera distance so a far-away camera (small screens) still sees the farm.
    fog.near = hi * fogK[0];
    fog.far = hi * fogK[1];
    fitElev = elev;
    fitTarget.copy(target);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const wantY = (topN + botN) / 2;
    const wantX = (leftN + rightN) / 2;
    camera.setViewOffset(W, H, ((cx - wantX) * W) / 2, ((wantY - cy) * H) / 2, W, H);
    camera.updateProjectionMatrix();
    // Where the farm ended up on screen (it's centred on wantY).
    const half = ((b.maxY - b.minY) / 2) * (H / 2);
    const mid = ((1 - wantY) / 2) * H;
    framed = { top: mid - half, bottom: mid + half };
    // Moon disc sits behind the board, up in the sky
    moonDisc.position.copy(camera.position).add(new THREE.Vector3(5, 3, -24));
    moonDisc.lookAt(camera.position);
  };

  const fit = (w: number, d: number) => {
    boardW = w;
    boardD = d;
    doFit();
  };
  const frameBetween = (top: number, bottom: number, gap: number, side: number) => {
    frame = { top, bottom, gap, side };
    doFit();
    if (introMs <= 0) camera.position.copy(restPos); // the menu camera holds still
    return { ...framed };
  };
  const setSafeArea = (top: number, bottom: number, left = 12, right = 12) => {
    frame = null;
    safeTop = top;
    safeBottom = bottom;
    safeLeft = left;
    safeRight = right;
    doFit();
  };

  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas);
  resize();

  // Trauma shake (game-feel): visual-only camera offset, summed sines, never random per-frame buzz.
  let trauma = 0;
  let shakeT = 0;
  const shakeStrength = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 0 : 1;
  const shakeOff = new THREE.Vector3();
  const camRight = new THREE.Vector3();
  const camUp = new THREE.Vector3();
  let shakeRoll = 0;

  const frameFns: FrameFn[] = [];
  const clock = new THREE.Clock();
  const loop = () => {
    const dt = Math.min(clock.getDelta(), 0.1);
    const time = clock.elapsedTime;
    stepIntro();
    if (drift && introMs <= 0 && !frame) {
      // Ease into the sway so there is no jump after the intro.
      driftClock += dt;
      const ramp = Math.min(1, driftClock / 2.5);
      const e = ramp * ramp * (3 - 2 * ramp);
      placeOrbit(
        Math.sin(driftClock * 0.11) * 0.32 * e,
        fitElev + (Math.sin(driftClock * 0.07) * 0.04 - 0.05) * e,
        fitDist * (1 + 0.03 * e)
      );
    }
    for (const fn of frameFns) fn(dt, time);
    // World look: glide after Bessie (rows only; the whole width is always in view).
    if (WORLD_LOOK && introMs <= 0 && !drift) {
      panWant.set(0, 0, 0);
      if (showcaseObj) {
        // the getaway: glide over towards the vehicle (most of the way) and keep it in view as it leaves
        showcaseObj.getWorldPosition(focusPos);
        panWant.set(Math.max(-3, Math.min(3, focusPos.x * 0.75)), 0, Math.max(-4.5, Math.min(4.5, (focusPos.z - 0.2) * 0.75)));
      } else if (following() && focusObj) {
        focusObj.getWorldPosition(focusPos);
        if (camera.aspect >= 1) {
          const maxZ = Math.max(0, (boardD - FOLLOW_ROWS) / 2);
          panWant.z = Math.min(maxZ, Math.max(-maxZ, focusPos.z - 0.3));
        } else {
          const maxX = Math.max(0, (boardW - FOLLOW_COLS) / 2);
          panWant.x = Math.min(maxX, Math.max(-maxX, focusPos.x));
        }
      }
      pan.lerp(panWant, 1 - Math.exp(-dt * 3.5));
      punch.lerp(punchWant, 1 - Math.exp(-dt * (punchWant.lengthSq() > 0 ? 7 : 4)));
      camera.position.copy(restPos).add(pan).add(punch);
    }
    for (const r of rotors) r.rotation.z -= dt * 1.4;
    for (const r of slowRotors) r.rotation.z -= dt * 0.22;
    for (const c of crawlers) {
      // slowly there and back along its line, the scoop wheel turning
      const t = Math.sin(time * c.speed) * c.span;
      c.obj.position.x = c.x0 + c.dir.x * t;
      c.obj.position.z = c.z0 + c.dir.z * t;
      const scoop = c.obj.getObjectByName('scoop');
      if (scoop) scoop.rotation.z -= dt * 0.8;
    }
    if (water.visible) {
      for (let i = 0; i < waterPos.count; i++) waterPos.setY(i, waveAt(waterPos.getX(i), waterPos.getZ(i), time));
      waterPos.needsUpdate = true;
      waterGeo.computeVertexNormals();
      // the pixel ripples animate frame by frame (like a voxel game's water) and drift with the current
      WATER.step(time);
      WATER.texture.offset.set((time * 0.06) % 1, (time * 0.035) % 1);
      if (caustics) {
        CAUSTICS.step(time * 0.8);
        CAUSTICS.texture.offset.set((-time * 0.03) % 1, (time * 0.02) % 1);
      }
    }
    for (const f of floaters) {
      if (f.how === 'float') {
        // drifting high and tumbling end over end, slowly
        f.obj.position.y = f.base + Math.sin(time * 0.6 + f.phase) * 0.35;
        f.obj.rotation.x = time * 0.25 + f.phase;
        f.obj.rotation.z = time * 0.17 + f.phase * 0.5;
      } else {
        // riding the waves
        f.obj.position.y = f.base + waveAt(f.obj.position.x, f.obj.position.z, time) * 1.6;
        f.obj.rotation.z = Math.sin(time * 0.9 + f.phase) * 0.07;
        f.obj.rotation.x = Math.sin(time * 0.7 + f.phase * 1.3) * 0.05;
      }
    }
    for (const f of fish) {
      const a = f.phase + time * f.speed;
      f.obj.position.set((f.cx ?? 0) + Math.cos(a) * f.radius, baseY + f.height + Math.sin(time * 1.3 + f.phase) * 0.04, (f.cz ?? -1) + Math.sin(a) * f.radius);
      f.obj.rotation.y = -a + (f.speed > 0 ? -Math.PI / 2 : Math.PI / 2); // along the direction of travel
    }
    for (let i = 0; i < flyBase.length; i++) {
      const base = flyBase[i];
      const sd = flySeed[i];
      if (!base || !sd) continue;
      const { ph, sp } = sd;
      flyPos[i * 3] = base.x + Math.sin(time * sp + ph) * 0.5;
      flyPos[i * 3 + 1] = motesRise ? base.y - 0.3 + ((time * sp * 0.5 + ph) % 2.4) : base.y + Math.sin(time * sp * 1.7 + ph) * 0.25;
      flyPos[i * 3 + 2] = base.z + Math.cos(time * sp * 0.8 + ph) * 0.5;
    }
    flyAttr.needsUpdate = true;
    flyMat.opacity = 0.6 + 0.4 * Math.sin(time * 3);
    // Apply shake just for this render, then remove it so the camera pose stays exact.
    shakeOff.set(0, 0, 0);
    shakeRoll = 0;
    if (trauma > 0) {
      trauma = Math.max(0, trauma - 1.5 * dt);
      shakeT += dt * 30;
      const k = trauma * trauma * shakeStrength;
      camRight.setFromMatrixColumn(camera.matrixWorld, 0);
      camUp.setFromMatrixColumn(camera.matrixWorld, 1);
      shakeOff
        .addScaledVector(camRight, 0.22 * k * Math.sin(shakeT * 1.7))
        .addScaledVector(camUp, 0.16 * k * Math.sin(shakeT * 2.3));
      shakeRoll = 0.025 * k * Math.sin(shakeT * 1.1);
      camera.position.add(shakeOff);
      camera.rotateZ(shakeRoll);
    }
    renderer.render(scene, camera);
    if (shakeRoll !== 0 || shakeOff.lengthSq() > 0) {
      camera.rotateZ(-shakeRoll);
      camera.position.sub(shakeOff);
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const raycaster = new THREE.Raycaster();
  const ndc = (x: number, y: number) => {
    const r = canvas.getBoundingClientRect();
    return new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
  };
  const pick = (x: number, y: number, objs: THREE.Object3D[]) => {
    raycaster.setFromCamera(ndc(x, y), camera);
    return raycaster.intersectObjects(objs, false)[0] ?? null;
  };
  const groundAt = (x: number, y: number, height: number) => {
    raycaster.setFromCamera(ndc(x, y), camera);
    const out = new THREE.Vector3();
    return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -height), out);
  };
  const project = (v: THREE.Vector3) => {
    const p = v.clone().project(camera);
    const r = canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height, visible: p.z < 1 };
  };

  return {
    scene,
    camera,
    renderer,
    moon,
    fit,
    setSafeArea,
    frameBetween,
    onFrame: (fn) => {
      frameFns.push(fn);
      return () => {
        const i = frameFns.indexOf(fn);
        if (i >= 0) frameFns.splice(i, 1);
      };
    },
    pick,
    groundAt,
    project,
    setScenery,
    playIntro: (ms) => {
      introStart = performance.now();
      introMs = ms;
      stepIntro();
    },
    setDrift: (on) => {
      if (drift === on) return;
      drift = on;
      driftClock = 0;
      if (!on && introMs <= 0) placeOrbit(0, fitElev, fitDist);
    },
    addTrauma: (amount) => {
      trauma = Math.min(1, trauma + amount); // hits add, they don't reset
    },
    endIntro: () => {
      if (introMs <= 0) return;
      introMs = 0;
      placeOrbit(0, fitElev, fitDist);
    },
    punchIn: (at) => {
      if (!at) {
        punchWant.set(0, 0, 0);
        return;
      }
      // Dolly a third of the way along the line from the camera to the point: same angle, bigger subject.
      const from = restPos.clone().add(pan);
      punchWant.copy(at).sub(from).multiplyScalar(0.33);
    },
    showcase: (obj) => {
      showcaseObj = obj;
    },
    setFocus: (obj) => {
      showcaseObj = null;
      focusObj = obj;
      overview = false;
      doFit();
    },
    setOverview: (on) => {
      overview = on;
      doFit();
    },
    canFollow,
    snapshot: (focus) => {
      try {
        // Read the frame straight after rendering it (no preserveDrawingBuffer needed).
        renderer.render(scene, camera);
        const src = renderer.domElement;
        const W = 360;
        const H = 270;
        const shot = document.createElement('canvas');
        shot.width = W;
        shot.height = H;
        const g = shot.getContext('2d');
        if (!g) return null;
        // Crop a 4:3 window around the focus (or the middle of the screen).
        const cw = Math.min(src.width, src.height * (4 / 3)) * 0.62;
        const ch = cw * 0.75;
        let cx = src.width / 2;
        let cy = src.height / 2;
        if (focus) {
          const p = new THREE.Vector3();
          focus.getWorldPosition(p);
          p.project(camera);
          cx = ((p.x + 1) / 2) * src.width;
          cy = ((1 - p.y) / 2) * src.height;
        }
        const sx = Math.min(Math.max(0, cx - cw / 2), src.width - cw);
        const sy = Math.min(Math.max(0, cy - ch * 0.6), src.height - ch);
        g.drawImage(src, sx, sy, cw, ch, 0, 0, W, H);
        return shot.toDataURL('image/jpeg', 0.8);
      } catch {
        return null;
      }
    },
  };
}

/** The moon with the game's mark: a cloven hoof print pressed into it (same drawing as ui/mark.ts). */
/** World look: the meadow's painted ground, matching the field tiles (grass on the farm, rippled sand in the desert). */
const groundTextures = new Map<string, THREE.Texture>();
function groundTexture(place: string): THREE.Texture {
  const hit = groundTextures.get(place);
  if (hit) return hit;
  const N = 32;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  // Sand-like ground (ripples) for the desert and the seabed, dust for the Moon, grass for the farm.
  const PAL: Record<string, [string, string, string]> = {
    desert: ['#d4b483', '#c09f6c', '#dfc393'],
    sea: ['#cdbf92', '#b3a476', '#dacda2'],
  };
  const pal = PAL[place];
  const desert = !!pal;
  if (g) {
    const px = (x: number, y: number, col: string) => {
      g.fillStyle = col;
      g.fillRect(((x % N) + N) % N, ((y % N) + N) % N, 1, 1);
    };
    g.fillStyle = pal ? pal[0] : '#4f9a52';
    g.fillRect(0, 0, N, N);
    let seed = desert ? 11 : 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    if (place === 'moon') {
      // Moon dust: fine speckle and a few tiny craters (dark bowl, lit lower-right rim), no ripples.
      g.fillStyle = '#9d9ea2';
      g.fillRect(0, 0, N, N);
      for (let i = 0; i < 90; i++) px(Math.floor(rnd() * N), Math.floor(rnd() * N), rnd() < 0.5 ? '#909195' : '#a9aaae');
      for (const [cx, cy] of [
        [7, 9],
        [22, 24],
        [26, 6],
      ]) {
        for (let y = -2; y <= 2; y++) {
          for (let x = -2; x <= 2; x++) {
            const d = Math.hypot(x, y);
            if (d <= 1.2) px((cx ?? 0) + x, (cy ?? 0) + y, '#7e7f84');
            else if (d <= 2.3) px((cx ?? 0) + x, (cy ?? 0) + y, x + y > 0 ? '#b7b8bc' : '#88898e');
          }
        }
      }
    } else if (desert) {
      for (let y0 = 4; y0 < N; y0 += 8) {
        for (let x = 0; x < N; x++) {
          const y = y0 + Math.round(Math.sin(((x + y0) * Math.PI * 2) / N) * 1.2);
          if (rnd() < 0.6) px(x, y, pal?.[1] ?? '#c09f6c');
          if (rnd() < 0.5) px(x, y - 1, pal?.[2] ?? '#dfc393');
        }
      }
    } else {
      for (let gy = 1; gy < N; gy += 5) {
        for (let gx = (gy % 2) * 2 + 1; gx < N; gx += 5) {
          const x = gx + Math.floor(rnd() * 2);
          const y = gy + Math.floor(rnd() * 2);
          px(x, y, '#5aa85a');
          px(x, y + 1, '#3b7e40');
          px(x + 1, y + 1, '#5aa85a');
        }
      }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // the meadow disc is 80 units across: one repeat per tile (the Moon's dust spans ~3 tiles, so its craters don't line up)
  const rep = place === 'moon' ? 26 : 80;
  t.repeat.set(rep, rep);
  groundTextures.set(place, t);
  return t;
}

const CRATER_FLOOR = new THREE.MeshStandardMaterial({ color: 0x5d5f65, roughness: 1, flatShading: true });
const CRATER_RIM = new THREE.MeshStandardMaterial({ color: 0x9a9ca2, roughness: 1, flatShading: true });
/** A crater: a sunken dark floor inside a low, faceted rim (10 sides: blocky, like the rest of the art). */
function makeCrater(r: number): THREE.Group {
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(r, 10).rotateX(-Math.PI / 2), CRATER_FLOOR);
  floor.position.y = 0.004;
  floor.receiveShadow = true;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, Math.max(0.09, r * 0.16), 3, 10).rotateX(Math.PI / 2), CRATER_RIM);
  rim.scale.y = 0.55;
  rim.castShadow = true;
  rim.receiveShadow = true;
  g.add(floor, rim);
  return g;
}

/** A little blocky fish (body + tail), for the seabed. Swims along its local +X. */
function makeFin(): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0x5f6b78, roughness: 0.6, flatShading: true });
  // a blocky dorsal fin: three stacked steps leaning back, and a wake of foam behind it
  for (let i = 0; i < 3; i++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(0.34 - i * 0.1, 0.12, 0.05), m);
    step.position.set(-i * 0.06, 0.06 + i * 0.12, 0);
    step.castShadow = true;
    g.add(step);
  }
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.12).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xe8f2f4, transparent: true, opacity: 0.6, depthWrite: false })
  );
  wake.position.set(-0.45, 0.02, 0);
  g.add(wake);
  return g;
}

/** A small pixel texture animated as a flipbook: `frames` pictures drawn once, shown in turn. */
type Flipbook = { texture: THREE.CanvasTexture; step: (time: number) => void };
function flipbook(N: number, frames: number, fps: number, draw: (g: CanvasRenderingContext2D, f: number) => void): Flipbook {
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d');
  const pics: ImageData[] = [];
  if (g) {
    for (let f = 0; f < frames; f++) {
      g.clearRect(0, 0, N, N);
      draw(g, f);
      pics.push(g.getImageData(0, 0, N, N));
    }
  }
  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  let shown = -1;
  return {
    texture,
    step: (time) => {
      const f = Math.floor(time * fps) % frames;
      const pic = pics[f];
      if (f === shown || !g || !pic) return;
      shown = f;
      g.putImageData(pic, 0, 0);
      texture.needsUpdate = true;
    },
  };
}

/** Wrap-around pixel setter for a tiling texture. */
const pxOn = (g: CanvasRenderingContext2D, N: number) => (x: number, y: number, col: string) => {
  g.fillStyle = col;
  g.fillRect(((Math.round(x) % N) + N) % N, ((Math.round(y) % N) + N) % N, 1, 1);
};

/** Pixel water, 16 frames: ripple streaks that slide and swell, glints that twinkle. */
const WATER: Flipbook = flipbook(32, 16, 8, (g, f) => {
  const N = 32;
  const px = pxOn(g, N);
  g.fillStyle = '#3a86c8';
  g.fillRect(0, 0, N, N);
  let sd = 5;
  const r = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);
  const ph = (f / 16) * Math.PI * 2;
  for (let i = 0; i < 26; i++) {
    const x0 = r() * N;
    const y0 = r() * N;
    const len = 3 + Math.floor(r() * 5);
    const p = r() * Math.PI * 2;
    // each streak slides sideways and bobs a pixel as the frames go round
    const x = x0 + Math.sin(ph + p) * 1.5;
    const y = y0 + Math.round(Math.sin(ph * 2 + p));
    const light = r() < 0.5 ? '#6db4e8' : '#5aa4dc';
    const grow = Math.round((Math.sin(ph + p) + 1) * 1.2);
    for (let k = 0; k < len + grow; k++) px(x + k, y + (k > len / 2 ? 1 : 0), light);
  }
  for (let i = 0; i < 40; i++) px(r() * N, r() * N, '#2f74b4');
  for (let i = 0; i < 8; i++) {
    const x = r() * N;
    const y = r() * N;
    if ((f + i * 3) % 16 < 5) px(x, y, '#e6f5ff'); // glints come and go
  }
});
WATER.texture.repeat.set(90, 90);

/** Caustics, 12 frames: a net of bright wavy lines that shifts and wobbles. Drawn on black (added as light). */
const CAUSTICS: Flipbook = flipbook(32, 12, 6, (g, f) => {
  const N = 32;
  const px = pxOn(g, N);
  g.fillStyle = '#000000';
  g.fillRect(0, 0, N, N);
  const ph = (f / 12) * Math.PI * 2;
  for (let line = 0; line < 4; line++) {
    for (let t = 0; t < N; t++) {
      const y = line * 8 + Math.sin((t / N) * Math.PI * 4 + ph + line) * 2.2;
      px(t, y, '#5c7f8c');
      const x = line * 8 + 4 + Math.sin((t / N) * Math.PI * 4 - ph + line * 1.7) * 2.2;
      px(x, t, '#5c7f8c');
    }
  }
});

/** The Earth, as seen from the Moon Ranch: blue, a few green-brown continents, a wisp of cloud. */
let earthTex: THREE.Texture | null = null;
function earthTexture(): THREE.Texture {
  if (earthTex) return earthTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.scale(2, 2);
    g.fillStyle = '#3d7fc9';
    g.beginPath();
    g.arc(32, 32, 30, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#5f9a4a';
    for (const [x, y, rx, ry] of [
      [22, 22, 10, 7],
      [40, 38, 9, 12],
      [18, 44, 6, 4],
    ]) {
      g.beginPath();
      g.ellipse(x ?? 0, y ?? 0, rx ?? 1, ry ?? 1, 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.75)';
    g.fillRect(8, 30, 30, 3);
    g.fillRect(30, 14, 22, 2);
    // night side
    g.fillStyle = 'rgba(5,8,20,0.55)';
    g.beginPath();
    g.arc(48, 40, 34, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }
  earthTex = new THREE.CanvasTexture(c);
  earthTex.colorSpace = THREE.SRGBColorSpace;
  return earthTex;
}

let moonTex: THREE.Texture | null = null;
function moonTexture(): THREE.Texture {
  if (moonTex) return moonTex;
  moonTex = drawMoonTexture();
  return moonTex;
}

function drawMoonTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  if (g) {
    g.scale(2, 2);
    g.fillStyle = '#f3efd8';
    g.beginPath();
    g.arc(32, 32, 30, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#e3dabd';
    const craters: [number, number, number][] = [
      [47, 18, 3.2],
      [16, 44, 2.4],
    ];
    for (const [x, y, r] of craters) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.translate(32, 32);
    g.rotate((-14 * Math.PI) / 180);
    g.translate(-32, -32);
    g.fillStyle = '#d6c8a2';
    g.fill(new Path2D('M28.5 17C22 18.5 19.5 29 21.2 39.5 22.4 45.5 28.6 45.2 29.6 39.6 30.8 32.4 31 24.4 28.5 17Z'));
    g.fill(new Path2D('M35.5 17C42 18.5 44.5 29 42.8 39.5 41.6 45.5 35.4 45.2 34.4 39.6 33.2 32.4 33 24.4 35.5 17Z'));
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function dotTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  if (g) {
    const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.4, 'rgba(255,255,200,0.6)');
    grad.addColorStop(1, 'rgba(255,255,200,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 32, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
