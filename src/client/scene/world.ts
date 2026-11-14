// Renderer, camera, night lighting, scenery around the board, and the frame loop.
import * as THREE from 'three';
import { makeBarn, makeTree, mat } from '../actors/models';

export type FrameFn = (dt: number, time: number) => void;

export type World = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  moon: THREE.DirectionalLight;
  /** Re-fit the camera to a board of size w × d (tiles), keeping it inside the safe area. */
  fit: (w: number, d: number) => void;
  setSafeArea: (topPx: number, bottomPx: number) => void;
  /** Register a per-frame callback; returns an unsubscribe function. */
  onFrame: (fn: FrameFn) => () => void;
  pick: (x: number, y: number, objs: THREE.Object3D[]) => THREE.Intersection | null;
  groundAt: (x: number, y: number, height: number) => THREE.Vector3 | null;
  project: (v: THREE.Vector3) => { x: number; y: number; visible: boolean };
  setScenery: (w: number, d: number) => void;
};

export function createWorld(canvas: HTMLCanvasElement): World {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.35;

  const scene = new THREE.Scene();
  const SKY = 0x101c33;
  scene.background = new THREE.Color(SKY);
  scene.fog = new THREE.Fog(SKY, 16, 34);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);

  // Night lighting: cool moon + soft sky fill. Lanterns (warm point lights) are added by the guards.
  scene.add(new THREE.HemisphereLight(0xa9bbef, 0x2a3d2c, 2.0));
  const moon = new THREE.DirectionalLight(0xc4d2ff, 2.4);
  moon.position.set(-5, 10, 4);
  moon.castShadow = true;
  moon.shadow.mapSize.set(1024, 1024);
  moon.shadow.camera.near = 1;
  moon.shadow.camera.far = 30;
  moon.shadow.bias = -0.0005;
  moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);

  // Ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), mat(0x1d3b27));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.25;
  ground.receiveShadow = true;
  scene.add(ground);

  // Moon disc in the sky
  const moonDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.2, 32),
    new THREE.MeshBasicMaterial({ color: 0xf3efd8, fog: false })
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
  const setScenery = (w: number, d: number) => {
    const k = `${w}x${d}`;
    if (k === sceneryKey) return;
    sceneryKey = k;
    scenery.clear();
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const barn = makeBarn();
    barn.position.set(-w / 2 - 2.6, -0.25, -d / 2 + 0.5);
    barn.rotation.y = 0.5;
    scenery.add(barn);
    let placed = 0;
    for (let tries = 0; tries < 400 && placed < 46; tries++) {
      const x = (rnd() - 0.5) * 26;
      const z = (rnd() - 0.5) * 26 - 3;
      if (Math.abs(x) < w / 2 + 0.9 && Math.abs(z) < d / 2 + 0.9) continue;
      if (Math.hypot(x - barn.position.x, z - barn.position.z) < 2.2) continue;
      if (z > d / 2 + 2.5 && Math.abs(x) < w / 2 + 2) continue; // keep the camera side open
      const t = makeTree(0.8 + rnd() * 0.7);
      t.position.set(x, -0.25, z);
      t.rotation.y = rnd() * Math.PI;
      scenery.add(t);
      placed++;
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
    const availW = 2 * 0.95;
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
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const wantY = (topN + botN) / 2;
    camera.setViewOffset(W, H, (cx * W) / 2, ((wantY - cy) * H) / 2, W, H);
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
  const setSafeArea = (top: number, bottom: number) => {
    safeTop = top;
    safeBottom = bottom;
    doFit();
  };

  window.addEventListener('resize', resize);
  new ResizeObserver(resize).observe(canvas);
  resize();

  const frameFns: FrameFn[] = [];
  const clock = new THREE.Clock();
  const loop = () => {
    const dt = Math.min(clock.getDelta(), 0.1);
    const time = clock.elapsedTime;
    for (const fn of frameFns) fn(dt, time);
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
    renderer.render(scene, camera);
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
  };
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
