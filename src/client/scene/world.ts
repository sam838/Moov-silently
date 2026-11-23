// Renderer, camera, night lighting, scenery around the board, and the frame loop.
import * as THREE from 'three';
import { modelCopy, modelMesh, type ModelName } from '../actors/assets';
import type { Place } from '../../shared/types';
import { makeBarn, makeTree } from '../actors/models';
import { PLACE_LOOKS } from './places';

export type FrameFn = (dt: number, time: number) => void;

export type World = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  moon: THREE.DirectionalLight;
  /** Re-fit the camera to a board of size w × d (tiles), keeping it inside the safe area. */
  fit: (w: number, d: number) => void;
  setSafeArea: (topPx: number, bottomPx: number, leftPx?: number, rightPx?: number) => void;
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
  ground.position.y = -0.25;
  ground.receiveShadow = true;
  scene.add(ground);

  // Moon disc in the sky
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.2, 32),
    new THREE.MeshBasicMaterial({ map: moonTexture(), transparent: true, fog: false })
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

  const scenery = new THREE.Group();
  scene.add(scenery);
  let sceneryKey = '';
  let tufts: THREE.InstancedMesh | null = null;
  /** Windmill rotors (named "rotor" in the models), turned every frame. */
  const rotors: THREE.Object3D[] = [];
  const setScenery = (w: number, d: number, place: Place = 'farm') => {
    const k = `${w}x${d}@${place}`;
    if (k === sceneryKey) return;
    sceneryKey = k;
    const look = PLACE_LOOKS[place];
    scene.background = new THREE.Color(look.sky);
    fog.color.setHex(look.sky);
    groundMat.color.setHex(look.ground);
    hemi.color.setHex(look.hemiSky);
    hemi.groundColor.setHex(look.hemiGround);
    tufts?.geometry.dispose();
    tufts?.dispose();
    tufts = null;
    rotors.length = 0;
    scenery.clear();
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const UP = new THREE.Vector3(0, 1, 0);
    // Everything placed so far, as circles, so nothing overlaps.
    const taken: { x: number; z: number; r: number }[] = [];
    const isClear = (x: number, z: number, r: number) => taken.every((t) => Math.hypot(x - t.x, z - t.z) > r + t.r);
    const offBoard = (x: number, z: number, margin: number) => Math.abs(x) > w / 2 + margin || Math.abs(z) > d / 2 + margin;
    // In front of the board, between it and the camera: only low things go there.
    const cameraSide = (x: number, z: number) => z > d / 2 + 0.3 && Math.abs(x) < w / 2 + 2;
    const add = (o: THREE.Object3D, x: number, z: number, r: number, turn: number, scale: number) => {
      o.position.set(x, -0.25, z);
      o.rotation.y = turn;
      o.scale.setScalar(scale);
      scenery.add(o);
      taken.push({ x, z, r });
      const rotor = o.getObjectByName('rotor');
      if (rotor) rotors.push(rotor);
    };
    const put = (name: ModelName, x: number, z: number, r: number, turn = rnd() * Math.PI * 2, scale = 1) => {
      const o = modelCopy(name);
      if (o) add(o, x, z, r, turn, scale);
    };

    // The home corner, behind the board on the left: the main building, something tall at its side
    // and a water trough nearby (offsets in the building's own frame).
    const homeX = -w / 2 - 2.6;
    const homeZ = -d / 2 + 0.5;
    const homeTurn = 0.5;
    const nearHome = (lx: number, lz: number) =>
      new THREE.Vector3(lx, 0, lz).applyAxisAngle(UP, homeTurn).add(new THREE.Vector3(homeX, 0, homeZ));
    if (place === 'desert') {
      put('ranch', homeX, homeZ, 1.6, homeTurn);
      const pump = nearHome(-2.4, -0.2);
      put('windpump', pump.x, pump.z, 0.6, homeTurn);
      const trough = nearHome(-2.3, 1.1);
      put('trough', trough.x, trough.z, 0.45, homeTurn + 1.4);
    } else {
      add(makeBarn(), homeX, homeZ, 1.8, homeTurn, 1);
      const silo = nearHome(-2.1, -0.5);
      put('silo', silo.x, silo.z, 0.6, rnd());
      const trough = nearHome(1.9, 1.7);
      put('trough', trough.x, trough.z, 0.5, homeTurn + 0.3);
    }

    // Small things in a ring close around the board, where the camera can see them.
    const ring = (name: ModelName, count: number, r: number, low: boolean, scale: () => number) => {
      for (let tries = 0, n = 0; tries < 200 && n < count; tries++) {
        const x = (rnd() - 0.5) * (w + 7);
        const z = (rnd() - 0.5) * (d + 6);
        if (!offBoard(x, z, 0.35 + r) || !isClear(x, z, r) || (!low && cameraSide(x, z))) continue;
        put(name, x, z, r, rnd() * Math.PI * 2, scale());
        n++;
      }
    };
    if (place === 'desert') {
      ring('pricklypear', 7, 0.35, false, () => 0.8 + rnd() * 0.5);
      ring('rock', 8, 0.3, true, () => 0.7 + rnd() * 0.6);
      // Red rock far out behind the board; the fog turns it into a skyline.
      for (let i = 0, tries = 0; i < 6 && tries < 60; tries++) {
        const a = Math.PI * (1.08 + rnd() * 0.84);
        const dist = 15 + rnd() * 6;
        const x = Math.cos(a) * dist;
        const z = Math.sin(a) * dist - 3;
        if (!isClear(x, z, 3)) continue;
        put('mesa', x, z, 3, rnd() * Math.PI * 2, 1.3 + rnd() * 0.9);
        i++;
      }
    } else {
      ring('bush', 8, 0.45, false, () => 0.85 + rnd() * 0.4);
      ring('stump', 2, 0.35, false, () => 1);
      ring('rock', 6, 0.3, true, () => 0.7 + rnd() * 0.5);
      ring('flowers', 10, 0.3, true, () => 0.9 + rnd() * 0.3);
    }

    // Trees on the farm, saguaros in the desert (fewer of them).
    const tall = place === 'desert' ? 24 : 46;
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < tall; tries++) {
      const x = (rnd() - 0.5) * 26;
      const z = (rnd() - 0.5) * 26 - 3;
      if (!offBoard(x, z, 0.9) || !isClear(x, z, 0.45)) continue;
      if (z > d / 2 + 2.5 && Math.abs(x) < w / 2 + 2) continue; // keep the camera side open
      if (place === 'desert') {
        const cactus = modelCopy('saguaro');
        if (cactus) add(cactus, x, z, 0.45, rnd() * Math.PI, 0.8 + rnd() * 0.6);
      } else {
        const t = makeTree(0.8 + rnd() * 0.7);
        add(t, x, z, 0.45, rnd() * Math.PI, t.scale.x);
      }
      placed++;
    }

    // Tufts all over the ground, one instanced mesh.
    const tuft = modelMesh(look.tuft);
    if (tuft) {
      const TUFTS = place === 'desert' ? 120 : 220;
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
        m4.compose(new THREE.Vector3(x, -0.25, z), q.setFromAxisAngle(UP, rnd() * Math.PI * 2), new THREE.Vector3(sc, sc, sc));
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
  let boardW = 7.5;
  let boardD = 9.5;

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
    for (const x of [-boardW / 2, boardW / 2])
      for (const y of [-0.2, 0.9])
        for (const z of [-boardD / 2 - 0.4, boardD / 2]) corners.push(new THREE.Vector3(x, y, z));
    // Steeper view in portrait (more board, less sky); flatter in landscape.
    const elev = THREE.MathUtils.degToRad(camera.aspect < 1 ? 58 : 52);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    const target = new THREE.Vector3(0, 0, 0.2);
    const topN = 1 - (2 * safeTop) / H;
    const botN = -1 + (2 * safeBottom) / H;
    const availH = Math.max(0.3, topN - botN);
    const leftN = -1 + (2 * safeLeft) / W;
    const rightN = 1 - (2 * safeRight) / W;
    const availW = Math.max(0.3, rightN - leftN);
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
    fitDist = hi;
    // Fog follows the camera distance so a far-away camera (small screens) still sees the farm.
    fog.near = hi * 1.15;
    fog.far = hi * 2.6;
    fitElev = elev;
    fitTarget.copy(target);
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const wantY = (topN + botN) / 2;
    const wantX = (leftN + rightN) / 2;
    camera.setViewOffset(W, H, ((cx - wantX) * W) / 2, ((wantY - cy) * H) / 2, W, H);
    camera.updateProjectionMatrix();
    // Moon disc sits behind the board, up in the sky
    moonDisc.position.copy(camera.position).add(new THREE.Vector3(5, 3, -24));
    moonDisc.lookAt(camera.position);
  };

  const fit = (w: number, d: number) => {
    boardW = w;
    boardD = d;
    doFit();
  };
  const setSafeArea = (top: number, bottom: number, left = 12, right = 12) => {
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
    if (drift && introMs <= 0) {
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
    for (const r of rotors) r.rotation.z -= dt * 1.4;
    for (let i = 0; i < flyBase.length; i++) {
      const base = flyBase[i];
      const sd = flySeed[i];
      if (!base || !sd) continue;
      const { ph, sp } = sd;
      flyPos[i * 3] = base.x + Math.sin(time * sp + ph) * 0.5;
      flyPos[i * 3 + 1] = base.y + Math.sin(time * sp * 1.7 + ph) * 0.25;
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
function moonTexture(): THREE.Texture {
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
