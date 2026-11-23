// Speech bubbles: HTML elements that follow 3D objects by projecting their position every frame.
import * as THREE from 'three';
import type { World } from '../scene/world';

type Bubble = { el: HTMLDivElement; target: THREE.Object3D; height: number; until: number };

export type SayOptions = {
  ms?: number;
  height?: number;
  kind?: 'normal' | 'shout';
  /** Flavour talk: only said when nobody else is talking and the last line was a while ago. */
  chatter?: boolean;
};

export type Bubbles = {
  say: (target: THREE.Object3D, text: string, opts?: SayOptions) => void;
  clear: () => void;
  clearFor: (target: THREE.Object3D) => void;
  /** Extra height for every bubble (when everyone floats, on the Moon). */
  setLift: (h: number) => void;
};

/** At most this many bubbles at once, so they never bury the characters. */
const MAX_LIVE = 2;
/** Quiet time after any line before chatter may start again. */
const CHATTER_GAP_MS = 4500;
/** Bubbles float this far above the speaker's origin (world units) unless told otherwise. */
const DEFAULT_HEIGHT = 1.2;

export function createBubbles(world: World, layer: HTMLElement): Bubbles {
  const live: Bubble[] = [];
  let lastSaid = -Infinity;
  let lift = 0;
  const tmp = new THREE.Vector3();

  const remove = (b: Bubble) => {
    b.el.classList.add('out');
    window.setTimeout(() => b.el.remove(), 200);
  };

  type Placed = { b: Bubble; x: number; bottom: number; w: number; h: number; visible: boolean };
  const GAP = 6;
  const overlaps = (a: Placed, c: Placed) =>
    a.x < c.x + c.w + GAP && c.x < a.x + a.w + GAP && a.bottom - a.h < c.bottom + GAP && c.bottom - c.h < a.bottom + GAP;

  world.onFrame(() => {
    const now = performance.now();
    const placed: Placed[] = [];
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      if (!b) continue;
      if (now > b.until || !b.target.parent) {
        live.splice(i, 1);
        remove(b);
        continue;
      }
      b.target.getWorldPosition(tmp);
      tmp.y += b.height + lift;
      const p = world.project(tmp);
      // Keep bubbles fully on screen (the tail stays roughly over the speaker).
      const w = b.el.offsetWidth;
      const h = b.el.offsetHeight;
      const x = Math.min(Math.max(p.x - w / 2, 6), window.innerWidth - w - 6);
      placed.push({ b, x, bottom: Math.max(p.y, h + 70), w, h, visible: p.visible });
    }
    // Never let bubbles cover each other: lowest bubble keeps its spot, the ones above
    // it are lifted until they clear (a stacked conversation instead of a pile-up).
    placed.sort((a, c) => c.bottom - a.bottom);
    for (let i = 0; i < placed.length; i++) {
      const cur = placed[i];
      if (!cur) continue;
      for (let guard = 0; guard < 8; guard++) {
        const hit = placed.slice(0, i).find((o) => overlaps(cur, o));
        if (!hit) break;
        cur.bottom = hit.bottom - hit.h - GAP;
      }
    }
    for (const q of placed) {
      q.b.el.style.transform = `translate(${Math.round(q.x)}px, ${Math.round(q.bottom)}px) translate(0, -100%)`;
      q.b.el.style.visibility = q.visible ? 'visible' : 'hidden';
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
      const now = performance.now();
      if (opts.chatter && (live.length > 0 || now - lastSaid < CHATTER_GAP_MS)) return;
      clearFor(target);
      // Important lines push out the oldest bubble instead of piling up.
      while (live.length >= MAX_LIVE) {
        const oldest = live.shift();
        if (oldest) remove(oldest);
      }
      lastSaid = now;
      const el = document.createElement('div');
      el.className = `bubble${opts.kind === 'shout' ? ' shout' : ''}`;
      el.textContent = text;
      el.style.visibility = 'hidden';
      layer.appendChild(el);
      live.push({ el, target, height: (opts.height ?? 1.0) + (DEFAULT_HEIGHT - 1.0), until: now + (opts.ms ?? 2200) });
    },
    clear() {
      for (const b of live.splice(0)) remove(b);
    },
    clearFor,
    setLift(h) {
      lift = h;
    },
  };
}
