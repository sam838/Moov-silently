// Speech bubbles: HTML elements that follow 3D objects by projecting their position every frame.
import * as THREE from 'three';
import type { World } from '../scene/world';

type Bubble = { el: HTMLDivElement; target: THREE.Object3D; height: number; until: number };

export type Bubbles = {
  say: (target: THREE.Object3D, text: string, opts?: { ms?: number; height?: number; kind?: 'normal' | 'shout' }) => void;
  clear: () => void;
  clearFor: (target: THREE.Object3D) => void;
};

export function createBubbles(world: World, layer: HTMLElement): Bubbles {
  const live: Bubble[] = [];
  const tmp = new THREE.Vector3();

  const remove = (b: Bubble) => {
    b.el.classList.add('out');
    window.setTimeout(() => b.el.remove(), 200);
  };

  world.onFrame(() => {
    const now = performance.now();
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      if (!b) continue;
      if (now > b.until || !b.target.parent) {
        live.splice(i, 1);
        remove(b);
        continue;
      }
      b.target.getWorldPosition(tmp);
      tmp.y += b.height;
      const p = world.project(tmp);
      // Keep bubbles fully on screen (the tail stays roughly over the speaker).
      const half = b.el.offsetWidth / 2;
      const x = Math.min(Math.max(p.x, half + 6), window.innerWidth - half - 6);
      const y = Math.max(p.y, b.el.offsetHeight + 70);
      b.el.style.transform = `translate(${Math.round(x - half)}px, ${Math.round(y)}px) translate(0, -100%)`;
      b.el.style.visibility = p.visible ? 'visible' : 'hidden';
    }
  });

  const clearFor = (target: THREE.Object3D) => {
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      if (b && b.target === target) {
        live.splice(i, 1);
        remove(b);
      }
    }
  };

  return {
    say(target, text, opts = {}) {
      clearFor(target);
      const el = document.createElement('div');
      el.className = `bubble${opts.kind === 'shout' ? ' shout' : ''}`;
      el.textContent = text;
      el.style.visibility = 'hidden';
      layer.appendChild(el);
      live.push({ el, target, height: opts.height ?? 1.0, until: performance.now() + (opts.ms ?? 2200) });
    },
    clear() {
      for (const b of live.splice(0)) remove(b);
    },
    clearFor,
  };
}
