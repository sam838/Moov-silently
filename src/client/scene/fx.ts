// Particle bursts for game feel: dust puffs, freed-friend sparkle, win confetti.
// Visual only: never touches game state. Particles shrink to nothing instead of fading,
// so they can share materials (cheap on phones).
import * as THREE from 'three';
import type { World } from './world';

type Particle = {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  age: number;
  size: number;
  gravity: number;
  drag: number;
};

export type BurstOptions = {
  count: number;
  colors: number[];
  speed: number;
  /** 0 = flat ring outward, 1 = mostly upward. */
  up: number;
  size: number;
  life: number;
  gravity?: number;
  drag?: number;
  shape?: 'cube' | 'ball';
};

export type Fx = {
  burst: (at: THREE.Vector3, o: BurstOptions) => void;
  dust: (at: THREE.Vector3, big?: boolean) => void;
  /** On the Moon: grey dust thrown up in clean arcs that falls straight back (no air, so no cloud). */
  moonDust: (at: THREE.Vector3, big?: boolean) => void;
  /** At sea: droplets thrown up and an expanding ring on the water. */
  splash: (at: THREE.Vector3, big?: boolean) => void;
  sparkle: (at: THREE.Vector3) => void;
  confetti: (at: THREE.Vector3) => void;
  /** A little voxel heart that pops up over `at`, floats a moment and shrinks away (a reunion). */
  heart: (at: THREE.Vector3, size?: number) => void;
};

/** The heart, one pixel per letter: x = body, o = the shine, d = the shaded underside. */
const HEART_PIXELS = ['.xx.xx.', 'xoxxxxx', 'xxxxxxx', '.xxxxd.', '..xdd..', '...d...'];
const HEART_COLORS: Record<string, number> = { x: 0xe8536d, o: 0xffd3da, d: 0xb83a54 };
const HEART_PX = 0.055;
const HEART_MS = 1350;

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

export function createFx(world: World): Fx {
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const ball = new THREE.IcosahedronGeometry(0.6, 0);
  const mats = new Map<number, THREE.MeshBasicMaterial>();
  const matFor = (c: number) => {
    let m = mats.get(c);
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: c });
      mats.set(c, m);
    }
    return m;
  };
  const MAX = 160;
  const live: Particle[] = [];
  const pool: THREE.Mesh[] = [];
  const group = new THREE.Group();
  world.scene.add(group);

  world.onFrame((dt) => {
    for (let i = live.length - 1; i >= 0; i--) {
      const p = live[i];
      if (!p) continue;
      p.age += dt;
      const k = p.age / p.life;
      if (k >= 1) {
        live.splice(i, 1);
        p.mesh.visible = false;
        pool.push(p.mesh);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.13 && p.vel.y < 0) {
        p.mesh.position.y = 0.13;
        p.vel.y *= -0.35;
        p.vel.x *= 0.6;
        p.vel.z *= 0.6;
      }
      p.mesh.rotation.x += p.spin.x * dt;
      p.mesh.rotation.y += p.spin.y * dt;
      // grow fast, then shrink away (ease-out)
      const s = k < 0.15 ? k / 0.15 : 1 - Math.pow((k - 0.15) / 0.85, 2);
      p.mesh.scale.setScalar(Math.max(0.001, p.size * s));
    }
  });

  const burst = (at: THREE.Vector3, o: BurstOptions) => {
    const count = reduced() ? Math.ceil(o.count / 3) : o.count;
    for (let i = 0; i < count; i++) {
      if (live.length >= MAX) break;
      const geo = o.shape === 'ball' ? ball : cube;
      let mesh = pool.pop();
      if (!mesh) {
        mesh = new THREE.Mesh(geo, matFor(o.colors[0] ?? 0xffffff));
        group.add(mesh);
      }
      mesh.geometry = geo;
      mesh.material = matFor(o.colors[i % o.colors.length] ?? 0xffffff);
      mesh.visible = true;
      mesh.position.copy(at);
      mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
      const a = Math.random() * Math.PI * 2;
      const outward = 1 - o.up;
      const sp = o.speed * (0.6 + Math.random() * 0.6);
      live.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(a) * sp * outward, sp * (o.up + Math.random() * 0.3), Math.sin(a) * sp * outward),
        spin: new THREE.Vector3((Math.random() - 0.5) * 12, (Math.random() - 0.5) * 12, 0),
        life: o.life * (0.75 + Math.random() * 0.5),
        age: 0,
        size: o.size * (0.7 + Math.random() * 0.6),
        gravity: o.gravity ?? 0,
        drag: o.drag ?? 0,
      });
    }
  };

  // Expanding ripple rings on the water (each lives ~0.9 s).
  const rippleGeo = new THREE.RingGeometry(0.34, 0.4, 32).rotateX(-Math.PI / 2);
  const ripples: { m: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; t0: number; size: number }[] = [];
  const ripple = (at: THREE.Vector3, size: number) => {
    const m = new THREE.Mesh(rippleGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false }));
    m.position.set(at.x, 0.1, at.z);
    m.renderOrder = 2;
    world.scene.add(m);
    ripples.push({ m, t0: performance.now(), size });
  };
  world.onFrame(() => {
    const now = performance.now();
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      if (!r) continue;
      const k = (now - r.t0) / 900;
      if (k >= 1) {
        world.scene.remove(r.m);
        r.m.material.dispose();
        ripples.splice(i, 1);
        continue;
      }
      r.m.scale.setScalar(0.6 + k * r.size * 1.6);
      r.m.material.opacity = 0.7 * (1 - k);
    }
  });

  // Reunion hearts: built from cubes like the models, turned to face the camera, popped in with an
  // overshoot, floated up with a sway and shrunk away (shared geometry and materials: nothing to dispose).
  const pixel = new THREE.BoxGeometry(HEART_PX, HEART_PX, HEART_PX);
  const hearts: { g: THREE.Group; t0: number; from: THREE.Vector3; size: number; sway: number }[] = [];
  const heart = (at: THREE.Vector3, size = 1) => {
    const g = new THREE.Group();
    const w = (HEART_PIXELS[0]?.length ?? 7) - 1;
    HEART_PIXELS.forEach((row, r) => {
      [...row].forEach((ch, c) => {
        const color = HEART_COLORS[ch];
        if (color === undefined) return;
        const m = new THREE.Mesh(pixel, matFor(color));
        m.position.set((c - w / 2) * HEART_PX, (HEART_PIXELS.length / 2 - r) * HEART_PX, 0);
        g.add(m);
      });
    });
    g.scale.setScalar(0.001);
    g.position.copy(at);
    world.scene.add(g);
    hearts.push({ g, t0: performance.now(), from: at.clone(), size, sway: Math.random() * 6 });
  };
  const backOut = (x: number) => 1 + 2.70158 * Math.pow(x - 1, 3) + 1.70158 * Math.pow(x - 1, 2);
  world.onFrame(() => {
    const now = performance.now();
    const still = reduced();
    for (let i = hearts.length - 1; i >= 0; i--) {
      const h = hearts[i];
      if (!h) continue;
      const k = (now - h.t0) / HEART_MS;
      if (k >= 1) {
        world.scene.remove(h.g);
        hearts.splice(i, 1);
        continue;
      }
      // pop in (overshoot), hold, then shrink to nothing
      const s = k < 0.2 ? backOut(k / 0.2) : k > 0.75 ? 1 - Math.pow((k - 0.75) / 0.25, 2) : 1;
      h.g.scale.setScalar(Math.max(0.001, s * h.size));
      h.g.position.copy(h.from);
      if (!still) {
        h.g.position.y += 0.5 * (1 - Math.pow(1 - k, 2));
        h.g.position.x += Math.sin(k * 7 + h.sway) * 0.05;
      }
      h.g.quaternion.copy(world.camera.quaternion);
      if (!still) h.g.rotateZ(Math.sin(k * 9 + h.sway) * 0.14);
    }
  });

  return {
    burst,
    heart,
    dust: (at, big = false) =>
      burst(at.clone().setY(0.16), {
        count: big ? 14 : 5,
        colors: [0x8fa58f, 0x9fb59a, 0x7b8f7a],
        speed: big ? 2.2 : 1.1,
        up: 0.15,
        size: big ? 0.11 : 0.07,
        life: big ? 0.55 : 0.32,
        drag: 5,
        shape: 'ball',
      }),
    moonDust: (at, big = false) =>
      burst(at.clone().setY(0.14), {
        count: big ? 16 : 8,
        colors: [0xbcbec5, 0xa9abb3, 0x8d8f97],
        speed: big ? 1.9 : 1.3,
        up: 0.6,
        size: big ? 0.07 : 0.055,
        life: big ? 0.95 : 0.75,
        gravity: -4.2,
        drag: 0,
        shape: 'cube',
      }),
    splash: (at, big = false) => {
      burst(at.clone().setY(0.12), {
        count: big ? 16 : 7,
        colors: [0xe8f6ff, 0xbfe4fa, 0xffffff],
        speed: big ? 2.4 : 1.4,
        up: 0.7,
        size: big ? 0.08 : 0.06,
        life: big ? 0.6 : 0.42,
        gravity: -9,
        drag: 1.5,
        shape: 'cube',
      });
      ripple(at, big ? 1.6 : 1.1);
    },
    sparkle: (at) =>
      burst(at.clone().setY(0.5), {
        count: 16,
        colors: [0xffd257, 0xfff6e3, 0xf2a7b4, 0xe7c66b],
        speed: 3,
        up: 0.75,
        size: 0.08,
        life: 0.9,
        gravity: -7,
      }),
    confetti: (at) =>
      burst(at.clone().setY(0.6), {
        count: 36,
        colors: [0xffd257, 0x5cbf67, 0xf2a7b4, 0x7fb6ff, 0xfff6e3, 0xf29b2c],
        speed: 4.2,
        up: 0.8,
        size: 0.09,
        life: 1.4,
        gravity: -6,
        drag: 0.6,
      }),
  };
}
