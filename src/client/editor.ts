// Farm editor: paint tiles straight onto the 3D board and draw guard walks. The board is a live preview
// (a Stage in preview mode), so guards start walking their paths and lanterns light up as you draw.
import * as THREE from 'three';
import {
  blankFarm,
  FARM_COLS,
  FARM_ROWS,
  GUARD_RANGE,
  MAX_GUARDS,
  MAX_PATH,
  MAX_PENS,
  FARM_FRIENDS,
  parseFarm,
  parseGuard,
  penCount,
  randomFriend,
  farmLevel,
  type FarmDraft,
} from '../shared/farms';
import { isPlace, PLACES, type GuardDef, type GuardKind, type MoveDir, type Place, type RC } from '../shared/types';
import { sfx } from './audio';
import { Stage } from './play';
import { TILE_TOP } from './scene/board';
import { PLACE_LABELS } from './scene/places';
import type { World } from './scene/world';
import type { Bubbles } from './ui/bubbles';

type TileTool = 'grass' | 'tall' | 'hay' | 'fence' | 'pen' | 'start' | 'gate';
type Tool = TileTool | GuardKind | 'erase';

const TILE_OF: Record<TileTool, string> = { grass: '.', tall: 'T', hay: 'H', fence: '#', pen: 'P', start: 'S', gate: 'E' };
const TOOLS: { id: Tool; label: string; help: string }[] = [
  { id: 'tall', label: 'Tall grass', help: 'Tall grass hides cows, even in the light. Tap or drag to plant it.' },
  { id: 'hay', label: 'Hay', help: 'Hay blocks walking and lantern light. Tap or drag to stack it.' },
  { id: 'fence', label: 'Fence', help: 'Fences block walking and light. Tap or drag to build.' },
  { id: 'grass', label: 'Grass', help: 'Plain grass. Tap or drag to clear tiles.' },
  { id: 'pen', label: 'Pen', help: `A friend locked in a pen. Up to ${MAX_PENS} pens.` },
  { id: 'start', label: 'Bessie', help: 'Where Bessie starts. Tap a tile to move her.' },
  { id: 'gate', label: 'Gate', help: 'The way out. Tap a tile on the edge to move it.' },
  { id: 'farmer', label: 'Farmer', help: 'Tap grass to place a farmer, then drag or tap next to him to draw his walk.' },
  { id: 'dog', label: 'Dog', help: 'Tap grass to place a dog, then drag or tap next to him to draw his walk.' },
  { id: 'erase', label: 'Erase', help: 'Tap a guard to remove him, or a tile to turn it back to grass.' },
];
const FACES: MoveDir[] = ['down', 'left', 'up', 'right'];
const DRAFT_KEY = 'mq:farm-draft';
const WALK = new Set(['.', 'T']);
const ox = (FARM_COLS - 1) / 2;
/** On the field's outer edge, where the gate can go. */
const onEdge = ([r, c]: RC): boolean => r === 0 || c === 0 || r === FARM_ROWS - 1 || c === FARM_COLS - 1;
const oz = (FARM_ROWS - 1) / 2;
const sameRC = (a: RC | undefined, b: RC) => !!a && a[0] === b[0] && a[1] === b[1];
const adjacent = (a: RC, b: RC) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;

export type EditorEvents = {
  onTest: (farm: FarmDraft) => void;
  onExit: () => void;
};

export class Editor {
  private farm: FarmDraft;
  private tool: Tool = 'tall';
  private current = -1; // guard being drawn
  private stage: Stage | null = null;
  private dirty = false;
  private markers = new THREE.Group();
  private dragTile: RC | null = null;
  private pointerId: number | null = null;
  private note: string | null = null;
  private noteTimer = 0;
  private open = false;

  constructor(
    private world: World,
    private bubbles: Bubbles,
    private root: HTMLElement,
    private canvas: HTMLCanvasElement,
    private events: EditorEvents
  ) {
    this.farm = loadDraft();
    this.markers.renderOrder = 5;
    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointercancel', this.onUp);
  }

  get isOpen(): boolean {
    return this.open;
  }

  get draft(): FarmDraft {
    return this.farm;
  }

  /** Show the editor (keeps the current draft). */
  show(): void {
    this.open = true;
    this.root.classList.remove('hidden');
    this.world.scene.add(this.markers);
    this.world.setDrift(false);
    this.render();
    this.rebuild();
    this.layout();
    void document.fonts?.ready.then(() => this.layout());
  }

  hide(): void {
    this.open = false;
    this.root.classList.add('hidden');
    this.world.scene.remove(this.markers);
    this.stage?.dispose();
    this.stage = null;
  }

  /** Board fits between the top bar and the tool tray. */
  layout(): void {
    if (!this.open) return;
    const top = this.root.querySelector('.ed-top')?.getBoundingClientRect();
    const tray = this.root.querySelector('.ed-tray')?.getBoundingClientRect();
    if (!top || !tray) return;
    // Landscape: the tray is a left column (see game.css), so the board takes the space to its right.
    const side = window.innerWidth > window.innerHeight && window.innerWidth >= 640;
    if (side) this.world.setSafeArea(top.bottom + 8, 12, tray.right + 12, 12);
    else this.world.setSafeArea(top.bottom + 8, window.innerHeight - tray.top + 8);
  }

  /** New name for the farm (from the preset lists). */
  setName(name: string): void {
    this.farm.name = name;
    saveDraft(this.farm);
  }

  // ---------- drawing ----------
  private onDown = (e: PointerEvent) => {
    if (!this.open || this.pointerId !== null) return;
    const tile = this.tileAt(e.clientX, e.clientY);
    if (!tile) return;
    this.pointerId = e.pointerId;
    this.canvas.setPointerCapture?.(e.pointerId);
    this.dragTile = tile;
    this.apply(tile, false);
  };

  private onMove = (e: PointerEvent) => {
    if (!this.open || e.pointerId !== this.pointerId) return;
    const tile = this.tileAt(e.clientX, e.clientY);
    if (!tile || sameRC(this.dragTile ?? undefined, tile)) return;
    this.dragTile = tile;
    this.apply(tile, true);
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.dragTile = null;
  };

  private tileAt(x: number, y: number): RC | null {
    const g = this.world.groundAt(x, y, TILE_TOP);
    if (!g) return null;
    const c = Math.round(g.x + ox);
    const r = Math.round(g.z + oz);
    if (r < 0 || c < 0 || r >= FARM_ROWS || c >= FARM_COLS) return null;
    return [r, c];
  }

  private at(p: RC): string {
    return this.farm.map[p[0]]?.[p[1]] ?? '#';
  }

  private setTile(p: RC, ch: string) {
    const row = this.farm.map[p[0]];
    if (row === undefined) return;
    this.farm.map[p[0]] = row.slice(0, p[1]) + ch + row.slice(p[1] + 1);
  }

  /** An edge tile with fence next to it along the same edge (e.g. the gate's spot in the top fence). */
  private inFenceLine(p: RC): boolean {
    if (!onEdge(p)) return false;
    const [r, c] = p;
    const alongRow = r === 0 || r === FARM_ROWS - 1;
    const sides: RC[] = alongRow ? [[r, c - 1], [r, c + 1]] : [[r - 1, c], [r + 1, c]];
    return sides.some(([qr, qc]) => this.farm.map[qr]?.[qc] === '#');
  }

  private guardOn(p: RC): number {
    return this.farm.guards.findIndex((g) => g.path.some((q) => sameRC(q, p)));
  }

  private apply(p: RC, dragging: boolean) {
    const t = this.tool;
    const changed = t === 'farmer' || t === 'dog' ? this.drawGuard(t, p, dragging) : this.paint(t, p, dragging);
    if (!changed) return;
    sfx.tap();
    this.syncFriends();
    saveDraft(this.farm);
    this.dirty = true;
    window.requestAnimationFrame(() => this.rebuild());
    this.renderStatus();
  }

  private paint(tool: TileTool | 'erase', p: RC, dragging: boolean): boolean {
    const here = this.at(p);
    if (tool === 'erase') {
      const g = this.guardOn(p);
      if (g >= 0) {
        const kind = this.farm.guards[g]?.kind;
        this.farm.guards.splice(g, 1);
        this.current = -1;
        this.say(`${kind === 'dog' ? 'Dog' : 'Farmer'} removed.`);
        return true;
      }
      if (here === 'S' || here === 'E') return !dragging && this.say(here === 'S' ? 'Bessie has to start somewhere. Move her with the Bessie tool.' : 'The farm needs a gate. Move it with the Gate tool.');
      if (here === '.') return false;
      this.setTile(p, '.');
      return true;
    }
    const ch = TILE_OF[tool];
    if (here === ch) return false;
    if (here === 'S' || here === 'E') {
      return !dragging && this.say(here === 'S' ? "That's Bessie's start. Move her first." : "That's the gate. Move it first.");
    }
    if (!WALK.has(ch) && this.guardOn(p) >= 0) {
      return !dragging && this.say('A guard walks here. Erase his walk first.');
    }
    if (ch === 'P' && penCount(this.farm.map) >= MAX_PENS) return !dragging && this.say(`${MAX_PENS} pens at most. Erase one first.`);
    if (ch === 'E' && !onEdge(p)) return !dragging && this.say('The gate goes on the edge of the field.');
    if (ch === 'S' || ch === 'E') {
      // Only one of each. Moving Bessie leaves grass behind; moving the gate out of a fence line closes the
      // gap with fence again, so the fence doesn't end up with a hole and a stray panel behind it.
      const r = this.farm.map.findIndex((row) => row.includes(ch));
      const old: RC | null = r >= 0 ? [r, this.farm.map[r]?.indexOf(ch) ?? 0] : null;
      if (old) this.setTile(old, ch === 'E' && this.inFenceLine(old) ? '#' : '.');
    }
    this.setTile(p, ch);
    return true;
  }

  private drawGuard(kind: GuardKind, p: RC, dragging: boolean): boolean {
    const cur = this.farm.guards[this.current];
    const path = cur?.path;
    const end = path?.[path.length - 1];
    if (cur && path && end) {
      // Back over the previous tile: shorten the walk.
      if (path.length > 1 && sameRC(path[path.length - 2], p)) {
        path.pop();
        return true;
      }
      // Tap the end again: shorten (or turn, for a guard standing still).
      if (!dragging && sameRC(end, p)) {
        if (path.length > 1) path.pop();
        else cur.face = FACES[(FACES.indexOf(cur.face ?? 'down') + 1) % FACES.length] ?? 'down';
        return true;
      }
      if (adjacent(end, p) && !path.some((q) => sameRC(q, p))) {
        if (!WALK.has(this.at(p))) return !dragging && this.say('Guards walk on grass and tall grass only.');
        if (path.length >= MAX_PATH) return !dragging && this.say(`A walk is ${MAX_PATH} tiles at most.`);
        path.push(p);
        return true;
      }
    }
    if (dragging) return false;
    const other = this.guardOn(p);
    if (other >= 0) {
      // Pick up an existing guard to keep drawing him.
      this.current = other;
      const g = this.farm.guards[other];
      if (g && g.kind !== this.tool) this.setTool(g.kind);
      this.renderStatus();
      return false;
    }
    if (!WALK.has(this.at(p))) return this.say('Put guards on grass or tall grass.');
    if (this.farm.guards.length >= MAX_GUARDS) return this.say(`${MAX_GUARDS} guards at most. Erase one first.`);
    const g: GuardDef = { kind, range: GUARD_RANGE[kind], path: [p], face: 'down' };
    this.farm.guards.push(g);
    this.current = this.farm.guards.length - 1;
    return true;
  }

  /** One preset friend per pen, keeping the names already given. */
  private syncFriends() {
    const n = penCount(this.farm.map);
    while (this.farm.friends.length > n) this.farm.friends.pop();
    while (this.farm.friends.length < n) this.farm.friends.push(randomFriend(this.farm.friends));
    // Guards standing still keep a face; walkers don't need one.
    for (const g of this.farm.guards) if (g.path.length > 1) delete g.face;
  }

  /** Shows a short message in the help line; returns false so callers can `return this.say(...)`. */
  private say(text: string): false {
    this.note = text;
    window.clearTimeout(this.noteTimer);
    this.noteTimer = window.setTimeout(() => {
      this.note = null;
      this.renderStatus();
    }, 2600);
    this.renderStatus();
    sfx.bump();
    return false;
  }

  // ---------- preview ----------
  private rebuild() {
    if (!this.open) return;
    if (!this.dirty && this.stage) return;
    this.dirty = false;
    this.stage?.dispose();
    const def = farmLevel(this.farm, 'draft');
    this.stage = new Stage(
      this.world,
      this.bubbles,
      def,
      { onTurn: () => undefined, onCaught: () => undefined, onWin: () => undefined, onChange: () => undefined },
      '',
      { preview: true, intro: false, place: this.farm.place }
    );
    this.drawMarkers();
  }

  /** Guard walks as dotted trails (the guard being drawn is brighter, his end tile ringed). */
  private drawMarkers() {
    for (const m of this.markers.children) if (m instanceof THREE.Mesh || m instanceof THREE.LineSegments) m.geometry.dispose();
    this.markers.clear();
    this.markers.add(gridLines());
    this.farm.guards.forEach((g, gi) => {
      const col = g.kind === 'farmer' ? 0xffb347 : 0x9fd3ff;
      const active = gi === this.current;
      const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: active ? 0.95 : 0.6, depthWrite: false, toneMapped: false });
      g.path.forEach((p, i) => {
        const dot = new THREE.Mesh(new THREE.CircleGeometry(i === 0 ? 0.13 : 0.09, 20).rotateX(-Math.PI / 2), mat);
        dot.position.set(p[1] - ox, TILE_TOP + 0.03, p[0] - oz);
        dot.renderOrder = 5;
        this.markers.add(dot);
        const next = g.path[i + 1];
        if (next) {
          const len = 1;
          const bar = new THREE.Mesh(new THREE.PlaneGeometry(0.06, len).rotateX(-Math.PI / 2), mat);
          bar.position.set((p[1] + next[1]) / 2 - ox, TILE_TOP + 0.028, (p[0] + next[0]) / 2 - oz);
          if (p[0] === next[0]) bar.rotation.y = Math.PI / 2;
          bar.renderOrder = 5;
          this.markers.add(bar);
        }
      });
      const end = g.path[g.path.length - 1];
      if (active && end) {
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 28).rotateX(-Math.PI / 2), mat);
        ring.position.set(end[1] - ox, TILE_TOP + 0.03, end[0] - oz);
        ring.renderOrder = 5;
        this.markers.add(ring);
      }
    });
  }

  // ---------- UI ----------
  private setTool(t: Tool) {
    this.tool = t;
    if (t !== 'farmer' && t !== 'dog') this.current = -1;
    else if (this.farm.guards[this.current]?.kind !== t) this.current = -1;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.ed-tool')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
    this.renderStatus();
    this.drawMarkers();
  }

  private render() {
    const tools = TOOLS.map(
      (t) => `<button class="ed-tool" data-tool="${t.id}" aria-pressed="${t.id === this.tool}">
        <span class="sw sw-${t.id}" aria-hidden="true"></span><span class="lb">${t.label}</span></button>`
    ).join('');
    this.root.innerHTML = `
      <header class="ed-top">
        <button class="icon-btn" id="ed-back" aria-label="Back to the menu">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <div class="ed-title"><b>Build a farm</b><span>Paint the field, then test it</span></div>
        <button class="ed-place" id="ed-place" aria-label="Place: tap to change"></button>
      </header>
      <section class="ed-tray">
        <p class="ed-help" id="ed-help" role="status"></p>
        <div class="ed-tools">${tools}</div>
        <div class="ed-actions">
          <button class="btn ghost" id="ed-clear">Start over</button>
          <button class="btn primary" id="ed-test">Test my farm</button>
        </div>
      </section>`;
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.ed-tool')) {
      b.addEventListener('click', () => {
        const t = TOOLS.find((x) => x.id === b.dataset.tool)?.id;
        if (t) {
          sfx.tap();
          this.setTool(t);
        }
      });
    }
    // One button cycles through the places (four buttons don't fit on a phone).
    this.root.querySelector('#ed-place')?.addEventListener('click', () => {
      sfx.tap();
      const next: Place = PLACES[(PLACES.indexOf(this.farm.place) + 1) % PLACES.length] ?? 'farm';
      this.farm.place = next;
      saveDraft(this.farm);
      this.dirty = true;
      this.rebuild();
      this.renderStatus();
    });
    this.root.querySelector('#ed-back')?.addEventListener('click', () => {
      sfx.tap();
      this.events.onExit();
    });
    this.root.querySelector('#ed-clear')?.addEventListener('click', () => {
      sfx.tap();
      this.farm = blankFarm();
      this.current = -1;
      saveDraft(this.farm);
      this.dirty = true;
      this.rebuild();
      this.renderStatus();
    });
    this.root.querySelector('#ed-test')?.addEventListener('click', () => {
      sfx.tap();
      const check = parseFarm(this.farm);
      if (!check.ok) {
        this.say(check.problem);
        return;
      }
      this.events.onTest(check.farm);
    });
    this.renderStatus();
  }

  private renderStatus() {
    const help = this.root.querySelector<HTMLElement>('#ed-help');
    const check = parseFarm(this.farm);
    if (help) {
      const tool = TOOLS.find((t) => t.id === this.tool);
      const drawing = this.farm.guards[this.current];
      const text =
        this.note ??
        (drawing && (this.tool === 'farmer' || this.tool === 'dog')
          ? drawing.path.length === 1
            ? `Drag or tap next to the ${drawing.kind} to draw his walk. Tap him to turn him.`
            : `Walk: ${drawing.path.length} of ${MAX_PATH} tiles. He walks back and forth. Tap the end to shorten.`
          : (tool?.help ?? ''));
      help.textContent = text;
      help.classList.toggle('warn', this.note !== null);
    }
    const test = this.root.querySelector<HTMLButtonElement>('#ed-test');
    if (test) {
      test.classList.toggle('blocked', !check.ok);
      test.title = check.ok ? '' : check.problem;
    }
    const placeBtn = this.root.querySelector<HTMLButtonElement>('#ed-place');
    if (placeBtn) {
      placeBtn.innerHTML = `<span>${PLACE_LABELS[this.farm.place]}</span><b aria-hidden="true">›</b>`;
      placeBtn.setAttribute('aria-label', `Place: ${PLACE_LABELS[this.farm.place]}. Tap to change.`);
    }
  }
}

/** A faint chalk grid over the field while building (there's no board to show the squares). */
const GRID_MAT = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false });
function gridLines(): THREE.LineSegments {
  const pts: number[] = [];
  const y = TILE_TOP + 0.015;
  for (let c = 0; c <= FARM_COLS; c++) pts.push(c - ox - 0.5, y, -oz - 0.5, c - ox - 0.5, y, FARM_ROWS - oz - 0.5);
  for (let r = 0; r <= FARM_ROWS; r++) pts.push(-ox - 0.5, y, r - oz - 0.5, FARM_COLS - ox - 0.5, y, r - oz - 0.5);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const lines = new THREE.LineSegments(geo, GRID_MAT);
  lines.renderOrder = 4;
  return lines;
}

function saveDraft(farm: FarmDraft) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(farm));
  } catch {
    /* storage blocked: the draft just isn't kept */
  }
}

/** The saved draft if it still has the right shape (it may be mid-edit, so not fully valid), else a fresh farm. */
function loadDraft(): FarmDraft {
  let raw: string | null;
  try {
    raw = localStorage.getItem(DRAFT_KEY);
  } catch {
    raw = null;
  }
  const fresh = blankFarm();
  if (!raw) return fresh;
  try {
    const d: unknown = JSON.parse(raw);
    if (typeof d !== 'object' || d === null || !('map' in d) || !('guards' in d) || !('name' in d)) return fresh;
    const { map, guards, name } = d;
    const place: Place = 'place' in d && isPlace(d.place) ? d.place : 'farm';
    if (!Array.isArray(map) || map.length !== FARM_ROWS) return fresh;
    const rows = map.filter((r): r is string => typeof r === 'string' && r.length === FARM_COLS && /^[.TH#PSE]+$/.test(r));
    if (rows.length !== FARM_ROWS) return fresh;
    const all = rows.join('');
    if (all.split('S').length !== 2 || all.split('E').length !== 2) return fresh;
    // Guards are re-checked one by one (bad ones dropped).
    const kept: GuardDef[] = [];
    if (Array.isArray(guards)) {
      for (const g of guards) {
        const one = parseGuard(g, rows);
        if (one.ok) kept.push(one.guard);
      }
    }
    const farm: FarmDraft = { name: typeof name === 'string' && parseFarm({ ...fresh, name }).ok ? name : fresh.name, place, map: rows, guards: kept.slice(0, MAX_GUARDS), friends: [] };
    const n = penCount(rows);
    const saved = 'friends' in d && Array.isArray(d.friends) ? d.friends : [];
    for (let i = 0; i < n; i++) {
      const f: unknown = saved[i];
      const ok = typeof f === 'string' && FARM_FRIENDS.some((x) => x === f) && !farm.friends.includes(f);
      farm.friends.push(ok ? f : randomFriend(farm.friends));
    }
    return farm;
  } catch {
    return fresh;
  }
}
