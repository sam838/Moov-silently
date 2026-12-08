// Speech bubbles: HTML elements that follow 3D objects by projecting their position every frame.
import * as THREE from 'three';
import type { World } from '../scene/world';

type Bubble = {
  el: HTMLDivElement;
  target: THREE.Object3D;
  height: number;
  until: number;
  chatter: boolean;
  /** Faint over Bessie's path, and when that last changed (it changes slowly, so it never blinks). */
  faint: boolean;
  faintAt: number;
};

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
  /** Ends the small talk (Bessie just moved); important lines stay. */
  clearChatter: () => void;
  /**
   * Where the player is about to tap: the middle of the tile Bessie stands on and of the tiles she can
   * step to. Bubbles keep off those tiles. null: nothing to keep clear.
   */
  setPath: (path: (() => { from: THREE.Vector3; to: THREE.Vector3[] } | null) | null) => void;
};

/** At most this many bubbles at once, so they never bury the characters. */
const MAX_LIVE = 2;
/** Quiet time after any line before chatter may start again. */
const CHATTER_GAP_MS = 4500;
/** Bubbles float this far above the speaker's origin (world units) unless told otherwise. */
const DEFAULT_HEIGHT = 1.2;
/** How far (px) a bubble may float up to get off Bessie's path before it goes faint instead. */
const MAX_DODGE = 110;
/** A faint bubble must clear the path by this much more (px) before it turns solid again. */
const FAINT_MARGIN = 14;
/** The faint state holds at least this long once it changes, so the camera's drift can't make it blink. */
const FAINT_HOLD_MS = 450;
/** A speaker must stand at least this far (px) inside the screen to keep a bubble. */
const IN_EDGE = 10;

export function createBubbles(world: World, layer: HTMLElement): Bubbles {
  const live: Bubble[] = [];
  let lastSaid = -Infinity;
  let lift = 0;
  let path: (() => { from: THREE.Vector3; to: THREE.Vector3[] } | null) | null = null;
  const tmp = new THREE.Vector3();

  const remove = (b: Bubble) => {
    b.el.classList.add('out');
    window.setTimeout(() => b.el.remove(), 200);
  };

  type Placed = { b: Bubble; x: number; bottom: number; base: number; w: number; h: number; visible: boolean };
  const GAP = 6;
  const overlaps = (a: Placed, c: Placed) =>
    a.x < c.x + c.w + GAP && c.x < a.x + a.w + GAP && a.bottom - a.h < c.bottom + GAP && c.bottom - c.h < a.bottom + GAP;

  type Spot = { x: number; y: number; r: number };
  const hitsSpot = (q: Placed, s: Spot, margin = 0) => {
    const cx = Math.min(Math.max(s.x, q.x), q.x + q.w);
    const cy = Math.min(Math.max(s.y, q.bottom - q.h), q.bottom + 10); // + the tail
    const r = s.r + margin;
    return (cx - s.x) ** 2 + (cy - s.y) ** 2 < r * r;
  };
  /** The tiles Bessie can step to, on screen: a circle per tile, about the tile's size. */
  const pathSpots = (): Spot[] => {
    const p = path?.();
    if (!p) return [];
    const at = world.project(p.from);
    return p.to.flatMap((v) => {
      const s = world.project(v);
      if (!s.visible) return [];
      const r = 0.55 * Math.hypot(s.x - at.x, s.y - at.y);
      return [{ x: s.x, y: s.y, r }];
    });
  };

  world.onFrame(() => {
    const now = performance.now();
    const placed: Placed[] = [];
    const spots = live.length ? pathSpots() : [];
    for (let i = live.length - 1; i >= 0; i--) {
      const b = live[i];
      if (!b) continue;
      if (now > b.until || !b.target.parent) {
        live.splice(i, 1);
        remove(b);
        continue;
      }
      b.target.getWorldPosition(tmp);
      // The speaker's feet on screen: once they've left the picture (the camera swung away for a
      // getaway), the bubble hides instead of clinging to the screen edge and riding along with the camera.
      const feet = world.project(tmp);
      const onScreen =
        feet.visible && feet.x > IN_EDGE && feet.x < window.innerWidth - IN_EDGE && feet.y > IN_EDGE && feet.y < window.innerHeight;
      tmp.y += b.height + lift;
      const p = world.project(tmp);
      // Keep bubbles fully on screen (the tail stays roughly over the speaker).
      const w = b.el.offsetWidth;
      const h = b.el.offsetHeight;
      const x = Math.min(Math.max(p.x - w / 2, 6), window.innerWidth - w - 6);
      const bottom = Math.max(p.y, h + 70);
      placed.push({ b, x, bottom, base: bottom, w, h, visible: p.visible && onScreen });
    }
    // Keep off Bessie's path: a bubble over a tile she can step to floats up until it clears it
    // (a little way at most; past that it stays put and goes faint, below).
    for (const q of placed) {
      for (let guard = 0; guard < 4; guard++) {
        const hit = spots.find((s) => hitsSpot(q, s));
        if (!hit) break;
        const want = hit.y - hit.r - 10;
        if (q.base - want > MAX_DODGE) break;
        q.bottom = want;
      }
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
      // Near the edge of a tile the answer flips as the camera drifts: change it only when it's clear
      // (a margin to turn solid again) and not straight after the last change.
      const b = q.b;
      const want = spots.some((s) => hitsSpot(q, s, b.faint ? FAINT_MARGIN : 0));
      if (want !== b.faint && now - b.faintAt > FAINT_HOLD_MS) {
        b.faint = want;
        b.faintAt = now;
      }
      b.el.classList.toggle('faint', b.faint);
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
      live.push({ el, target, height: (opts.height ?? 1.0) + (DEFAULT_HEIGHT - 1.0), until: now + (opts.ms ?? 2200), chatter: !!opts.chatter, faint: false, faintAt: -Infinity });
    },
    clear() {
      for (const b of live.splice(0)) remove(b);
    },
    clearFor,
    setLift(h) {
      lift = h;
    },
    clearChatter() {
      for (let i = live.length - 1; i >= 0; i--) {
        const b = live[i];
        if (b?.chatter) {
          live.splice(i, 1);
          remove(b);
        }
      }
    },
    setPath(p) {
      path = p;
    },
  };
}
