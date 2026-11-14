// One stage being played: board + actors + turn handling + animation + character chatter.
import * as THREE from 'three';
import { guardAt, initState, litTiles, makeLevel, same, step, tileAt } from '../shared/logic';
import type { Caught, Dir, Level, LevelDef, MoveDir, RC, State } from '../shared/types';
import { lookFor, makeCow, makeDog, makeFarmer } from './actors/models';
import { sfx } from './audio';
import { buildBoard, TILE_TOP, type Board } from './scene/board';
import type { World } from './scene/world';
import type { Bubbles } from './ui/bubbles';

export type TurnInfo = {
  action: Dir;
  state: State;
  freedNow: number;
  inGrass: boolean;
  nextToDanger: boolean;
};

export type StageEvents = {
  onTurn: (info: TurnInfo) => void;
  onCaught: (c: Caught) => void;
  onWin: (moves: Dir[]) => void;
  onChange: (moves: number) => void;
};

type Actor = {
  obj: THREE.Group;
  rig: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  start: number;
  dur: number;
  hop: number;
  rotFrom: number;
  rotTo: number;
  phase: number;
  lift: number;
};

const MOVES: readonly MoveDir[] = ['up', 'down', 'left', 'right'];
const STEP_MS = 190;
const ACTOR_SCALE = 1.3;
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] ?? (arr[0] as T);
const angleFor = (dr: number, dc: number) => Math.atan2(dc, dr);

const LINES = {
  start: ['Operation Moo-ve Quietly. Begin.', 'Hooves of silence. Go.', 'Nobody moo-ve. Except me.'],
  grass: ['I am grass.', 'Act natural.', 'Just a very tall weed.', '*rustle*'],
  wait: ['*holds breath*', '...', '*tiny moo held in*'],
  undo: ["That didn't happen.", 'Rewind!', 'Plan B.'],
  freed: [
    "Took you long enough. I've been in here since Tuesday.",
    'My hero! Is it snack time?',
    'Finally. The hay in here is SO last week.',
    'I knew you would come. I hoped. Mostly.',
  ],
  penned: ['Psst! Over here!', 'Help! Moo! Quietly!', 'Pssst!'],
  farmerIdle: ['*yawn*', 'Did I leave the oven on?', 'Quiet night...', 'Who ate my sandwich?'],
  dogIdle: ['sniff sniff', '*wags*', 'Was that a squirrel?'],
  lineIdle: ['*chews loudly*', 'Are we there yet?', 'Achoo!', "I'm hungry.", 'Shh!'],
  caughtFarmer: ['…Is that a cow?', 'HEY! Who left the barn open?', 'Wait. Cows walk at night?'],
  caughtDog: ['WOOF! WOOF!', 'Bark! (translation: COW!)'],
  caughtBump: ['Oh! Excuse me.', 'Huh? Sorry, ma’am.'],
  statue: ["I'm a statue.", 'You saw nothing.', 'Moo? I mean... no.'],
  win: ['Freedom!', 'We did it!', 'Moo-ve over, farmer!'],
};

export class Stage {
  readonly level: Level;
  private board: Board;
  private bessie: Actor;
  private friends: Actor[] = [];
  private guards: Actor[] = [];
  private lanterns: THREE.PointLight[] = [];
  private history: State[];
  private moves: Dir[] = [];
  private mode: 'play' | 'anim' | 'caught' | 'won' = 'play';
  private shown: State; // state the actors are showing (may be a caught state not in history)
  private pending: Dir | null = null;
  private lastInput = performance.now();
  private nextIdle = performance.now() + 7000;
  private disposed = false;
  private root = new THREE.Group();
  private offFrame: () => void;

  constructor(
    private world: World,
    private bubbles: Bubbles,
    def: LevelDef,
    private events: StageEvents,
    private excuse: string
  ) {
    this.level = makeLevel(def);
    const L = this.level;
    this.board = buildBoard(L);
    this.root.add(this.board.group);
    world.scene.add(this.root);
    world.setScenery(this.board.size.w, this.board.size.d);
    world.fit(this.board.size.w, this.board.size.d);

    this.bessie = this.makeActor(makeCow(lookFor('Bessie', 0)), L.start, Math.PI);
    L.pens.forEach((p, i) => {
      const a = this.makeActor(makeCow(lookFor(L.friends[i] ?? '', i)), p, 0);
      a.obj.scale.setScalar(ACTOR_SCALE * 0.92);
      this.friends.push(a);
    });
    L.guards.forEach((g) => {
      const { pos, face } = guardAt(g, 0);
      const model = g.kind === 'farmer' ? makeFarmer() : makeDog();
      const a = this.makeActor(model, pos, angleFor(face[0], face[1]));
      this.guards.push(a);
      const light = new THREE.PointLight(g.kind === 'farmer' ? 0xffb347 : 0x9fd3ff, g.kind === 'farmer' ? 2.2 : 1.2, 3.2, 1.6);
      light.position.set(0, 0.5, 0.35);
      a.obj.add(light);
      this.lanterns.push(light);
    });

    this.history = [initState(L)];
    this.shown = this.history[0]!;
    this.refreshStatic();
    this.offFrame = world.onFrame(this.frame);

    // Opening lines
    window.setTimeout(() => !this.disposed && this.bubbles.say(this.bessie.obj, pick(LINES.start), { ms: 2400 }), 350);
    const farmerIdx = L.guards.findIndex((g) => g.kind === 'farmer');
    const farmer = this.guards[farmerIdx];
    if (farmer) {
      window.setTimeout(
        () => !this.disposed && this.bubbles.say(farmer.obj, `Big day tomorrow: ${this.excuse}!`, { ms: 2600 }),
        1300
      );
    }
    const firstFriend = this.friends[0];
    if (firstFriend) {
      window.setTimeout(
        () => !this.disposed && this.bubbles.say(firstFriend.obj, pick(LINES.penned), { ms: 2000 }),
        2600
      );
    }
  }

  get moveCount(): number {
    return this.shown.t;
  }

  get isPlaying(): boolean {
    return this.mode === 'play' || this.mode === 'anim';
  }

  private makeActor(obj: THREE.Group, at: RC, rot: number): Actor {
    const p = this.board.toWorld(at);
    obj.position.copy(p);
    obj.rotation.y = rot;
    obj.scale.setScalar(ACTOR_SCALE);
    this.root.add(obj);
    const rig = obj.getObjectByName('rig') ?? obj;
    return {
      obj,
      rig,
      from: p.clone(),
      to: p.clone(),
      start: 0,
      dur: 0,
      hop: 0,
      rotFrom: rot,
      rotTo: rot,
      phase: Math.random() * 10,
      lift: 0,
    };
  }

  private moveActor(a: Actor, to: THREE.Vector3, opts: { dur?: number; hop?: number; face?: number | null } = {}) {
    a.from.copy(a.obj.position);
    a.to.copy(to);
    a.start = performance.now();
    a.dur = opts.dur ?? STEP_MS;
    a.hop = opts.hop ?? 0.14;
    a.rotFrom = a.obj.rotation.y;
    if (opts.face !== undefined && opts.face !== null) {
      // shortest rotation
      let target = opts.face;
      while (target - a.rotFrom > Math.PI) target -= Math.PI * 2;
      while (target - a.rotFrom < -Math.PI) target += Math.PI * 2;
      a.rotTo = target;
    } else {
      a.rotTo = a.rotFrom;
    }
  }

  private frame = (_dt: number, time: number) => {
    if (this.disposed) return;
    const now = performance.now();
    const all = [this.bessie, ...this.friends, ...this.guards];
    let animating = false;
    for (const a of all) {
      const k = a.dur > 0 ? Math.min(1, (now - a.start) / a.dur) : 1;
      if (k < 1) animating = true;
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      a.obj.position.lerpVectors(a.from, a.to, e);
      a.obj.position.y += Math.sin(Math.PI * k) * a.hop;
      a.obj.rotation.y = a.rotFrom + (a.rotTo - a.rotFrom) * Math.min(1, k * 1.6);
      // idle life: breathing / tiptoe bob
      a.rig.position.y = Math.max(0, Math.sin(time * 2.2 + a.phase)) * 0.012 + a.lift;
    }
    // farmer sway + lantern flicker
    this.guards.forEach((g, i) => {
      g.rig.rotation.z = Math.sin(time * 1.6 + g.phase) * 0.04;
      const l = this.lanterns[i];
      if (l) l.intensity = (this.level.guards[i]?.kind === 'farmer' ? 2.2 : 1.2) * (0.9 + 0.1 * Math.sin(time * 13 + i));
    });
    this.board.update(time);

    if (this.mode === 'anim' && !animating) {
      this.mode = 'play';
      this.afterAnim();
    }

    // Idle chatter
    if (this.mode === 'play' && now > this.nextIdle && now - this.lastInput > 6000) {
      this.nextIdle = now + 8000 + Math.random() * 6000;
      this.idleChatter();
    }
  };

  private idleChatter() {
    const options: (() => void)[] = [];
    this.guards.forEach((g, i) => {
      const kind = this.level.guards[i]?.kind;
      options.push(() => this.bubbles.say(g.obj, pick(kind === 'dog' ? LINES.dogIdle : LINES.farmerIdle), { ms: 2000 }));
    });
    const s = this.shown;
    if (s.line.length > 0) {
      const idx = Math.floor(Math.random() * s.line.length);
      const pen = s.order[idx];
      const f = pen === undefined ? undefined : this.friends[pen];
      if (f) options.push(() => this.bubbles.say(f.obj, pick(LINES.lineIdle), { ms: 1800 }));
    }
    this.friends.forEach((f, i) => {
      if (!s.freed[i]) options.push(() => this.bubbles.say(f.obj, pick(LINES.penned), { ms: 1600 }));
    });
    pick(options)?.();
  }

  /** Update lights, rings, pens to match the shown state. */
  private refreshStatic() {
    const s = this.shown;
    const now = litTiles(this.level, s.t);
    const next = litTiles(this.level, s.t + 1);
    this.board.setLight(now, next);
    this.board.setRings(s.b, this.mode === 'play' || this.mode === 'anim' ? this.validDirs(s) : []);
    this.board.pens.forEach((p, i) => {
      const rails = p.getObjectByName('rails');
      if (rails) rails.position.y = s.freed[i] ? -0.5 : 0;
    });
    const allFreed = s.freed.every(Boolean);
    const ring = this.board.gate.getObjectByName('ring');
    if (ring) ring.scale.setScalar(allFreed ? 1.35 : 1);
  }

  private validDirs(s: State): MoveDir[] {
    return MOVES.filter((d) => !step(this.level, s, d).invalid);
  }

  input(action: Dir): void {
    if (this.disposed) return;
    this.lastInput = performance.now();
    if (this.mode === 'anim') {
      this.pending = action; // buffer one move so fast tappers aren't ignored
      return;
    }
    if (this.mode !== 'play') return;
    const cur = this.history[this.history.length - 1];
    if (!cur) return;
    const r = step(this.level, cur, action);
    if (r.invalid) {
      this.bumpFeedback(action);
      return;
    }
    const prev = cur;
    this.shown = r.state;
    this.animateTurn(prev, r.state, action, r.freedNow);
    if (r.caught) {
      this.mode = 'caught';
      this.board.setRings(r.state.b, []);
      this.handleCaught(r.caught);
      return;
    }
    this.history.push(r.state);
    this.moves.push(action);
    this.mode = 'anim';
    this.board.setRings(r.state.b, []);
    if (r.won) {
      this.mode = 'won';
      this.handleWin();
    }
    const L = this.level;
    const inGrass = tileAt(L, r.state.b[0], r.state.b[1]) === 'T';
    const next = litTiles(L, r.state.t + 1);
    const nextToDanger = MOVES.some((d) => {
      const o = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[d];
      return next.has(`${r.state.b[0] + (o[0] ?? 0)},${r.state.b[1] + (o[1] ?? 0)}`);
    });
    if (action === 'wait') {
      sfx.wait();
      if (Math.random() < 0.35) this.bubbles.say(this.bessie.obj, pick(LINES.wait), { ms: 1200 });
    } else {
      sfx.step();
      if (inGrass && Math.random() < 0.3) this.bubbles.say(this.bessie.obj, pick(LINES.grass), { ms: 1500 });
    }
    if (r.freedNow >= 0) {
      const f = this.friends[r.freedNow];
      sfx.moo();
      window.setTimeout(() => sfx.freed(), 250);
      if (f) this.bubbles.say(f.obj, pick(LINES.freed), { ms: 3000, height: 0.95 });
    }
    this.events.onChange(r.state.t);
    this.events.onTurn({ action, state: r.state, freedNow: r.freedNow, inGrass, nextToDanger });
  }

  private afterAnim() {
    this.refreshStatic();
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      this.input(p);
    }
  }

  private animateTurn(prev: State, next: State, action: Dir, freedNow: number) {
    const L = this.level;
    // Bessie
    if (action !== 'wait') {
      this.moveActor(this.bessie, this.board.toWorld(next.b), {
        face: angleFor(next.b[0] - prev.b[0], next.b[1] - prev.b[1]),
      });
    }
    // Followers
    next.line.forEach((p, k) => {
      const pen = next.order[k];
      const a = pen === undefined ? undefined : this.friends[pen];
      if (!a) return;
      const cur = this.board.toTile(a.obj.position) ?? p;
      if (same(cur, p) && pen !== freedNow) return;
      this.moveActor(a, this.board.toWorld(p), {
        face: angleFor(p[0] - cur[0], p[1] - cur[1]),
        hop: pen === freedNow ? 0.35 : 0.12,
        dur: pen === freedNow ? STEP_MS * 1.5 : STEP_MS,
      });
    });
    // Guards
    L.guards.forEach((g, i) => {
      const a = this.guards[i];
      if (!a) return;
      const { pos, face } = guardAt(g, next.t);
      this.moveActor(a, this.board.toWorld(pos), { face: angleFor(face[0], face[1]), hop: 0.05 });
    });
    // Pens + light update right away so players see consequences immediately
    this.board.pens.forEach((p, i) => {
      const rails = p.getObjectByName('rails');
      if (rails && next.freed[i] && !prev.freed[i]) this.dropRails(rails);
    });
    this.board.setLight(litTiles(L, next.t), litTiles(L, next.t + 1));
  }

  private dropRails(rails: THREE.Object3D) {
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 450);
      rails.position.y = -0.5 * k * k;
      if (k < 1 && !this.disposed) requestAnimationFrame(tick);
    };
    tick();
  }

  private bumpFeedback(action: Dir) {
    sfx.bump();
    if (action === 'wait') return;
    const o = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[action];
    const a = this.bessie;
    const base = this.board.toWorld(this.shown.b);
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 160);
      const d = Math.sin(Math.PI * k) * 0.14;
      a.obj.position.set(base.x + (o[1] ?? 0) * d, base.y, base.z + (o[0] ?? 0) * d);
      if (k < 1 && !this.disposed) requestAnimationFrame(tick);
    };
    tick();
  }

  private handleCaught(c: Caught) {
    const guard = this.guards[c.guard];
    const kind = c.by;
    window.setTimeout(() => {
      if (this.disposed) return;
      sfx.caught(kind === 'dog');
      if (guard) {
        this.bubbles.say(guard.obj, '!', { ms: 700, kind: 'shout', height: 1.15 });
        const jump = () => {
          const t0 = performance.now();
          const tick = () => {
            const k = Math.min(1, (performance.now() - t0) / 380);
            guard.lift = Math.sin(Math.PI * k) * 0.3;
            if (k < 1 && !this.disposed) requestAnimationFrame(tick);
          };
          tick();
        };
        jump();
        window.setTimeout(() => {
          if (this.disposed) return;
          const line = kind === 'dog' ? LINES.caughtDog : kind === 'bump' ? LINES.caughtBump : LINES.caughtFarmer;
          this.bubbles.say(guard.obj, pick(line), { ms: 3500, height: 1.15 });
        }, 650);
      }
      // Bessie rears up like a statue
      this.bessie.rig.rotation.x = -0.45;
      window.setTimeout(() => {
        if (this.disposed) return;
        this.bubbles.say(this.bessie.obj, pick(LINES.statue), { ms: 3500, height: 1.1 });
      }, 1100);
      window.setTimeout(() => !this.disposed && this.events.onCaught(c), 1500);
    }, STEP_MS);
  }

  private handleWin() {
    window.setTimeout(() => {
      if (this.disposed) return;
      sfx.win();
      this.bubbles.say(this.bessie.obj, pick(LINES.win), { ms: 2500 });
      const t0 = performance.now();
      const cows = [this.bessie, ...this.shown.order.map((p) => this.friends[p])];
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        cows.forEach((a, i) => {
          if (a) a.lift = Math.abs(Math.sin(t * 9 + i * 0.8)) * 0.18 * Math.max(0, 1 - t / 1.6);
        });
        if (t < 1.6 && !this.disposed) requestAnimationFrame(tick);
      };
      tick();
      window.setTimeout(() => !this.disposed && this.events.onWin([...this.moves]), 1100);
    }, STEP_MS);
  }

  /** Show `s` immediately (or with a quick slide) without counting as a move. */
  private showState(s: State, quick: boolean) {
    this.shown = s;
    const L = this.level;
    const dur = quick ? 130 : 0;
    this.moveActor(this.bessie, this.board.toWorld(s.b), { dur, hop: 0 });
    this.bessie.rig.rotation.x = 0;
    this.friends.forEach((f, i) => {
      const k = s.order.indexOf(i);
      const at = k >= 0 ? s.line[k] : L.pens[i];
      if (at) this.moveActor(f, this.board.toWorld(at), { dur, hop: 0 });
    });
    L.guards.forEach((g, i) => {
      const a = this.guards[i];
      if (!a) return;
      const { pos, face } = guardAt(g, s.t);
      this.moveActor(a, this.board.toWorld(pos), { dur, hop: 0, face: angleFor(face[0], face[1]) });
      a.lift = 0;
    });
    this.mode = 'anim';
    this.pending = null;
    this.refreshStatic();
    this.events.onChange(s.t);
  }

  undo(): boolean {
    if (this.disposed || this.mode === 'won') return false;
    this.lastInput = performance.now();
    if (this.mode === 'caught') {
      // The fatal move was never committed: just go back to the last safe state.
      this.bubbles.clear();
      sfx.undo();
      this.showState(this.history[this.history.length - 1]!, true);
      return true;
    }
    if (this.history.length <= 1) return false;
    this.history.pop();
    this.moves.pop();
    sfx.undo();
    if (Math.random() < 0.3) this.bubbles.say(this.bessie.obj, pick(LINES.undo), { ms: 1300 });
    this.showState(this.history[this.history.length - 1]!, true);
    return true;
  }

  restart(): void {
    if (this.disposed) return;
    this.lastInput = performance.now();
    this.bubbles.clear();
    this.history = [this.history[0]!];
    this.moves = [];
    sfx.undo();
    this.showState(this.history[0]!, true);
  }

  /** Tap/click on the canvas: rings first, then any adjacent tile. */
  tap(clientX: number, clientY: number): boolean {
    if (this.mode !== 'play' && this.mode !== 'anim') return false;
    const hit = this.world.pick(clientX, clientY, this.board.pickables.filter((p) => p.parent?.visible));
    const dir = hit?.object.userData.dir;
    if (dir === 'up' || dir === 'down' || dir === 'left' || dir === 'right') {
      this.input(dir);
      return true;
    }
    const g = this.world.groundAt(clientX, clientY, TILE_TOP);
    const tile = g ? this.board.toTile(g) : null;
    if (!tile) return false;
    const b = this.shown.b;
    const dr = tile[0] - b[0];
    const dc = tile[1] - b[1];
    if (Math.abs(dr) + Math.abs(dc) !== 1) return false;
    this.input(dr === -1 ? 'up' : dr === 1 ? 'down' : dc === -1 ? 'left' : 'right');
    return true;
  }

  /** World object for speech bubbles from outside (hints). */
  get bessieObj(): THREE.Object3D {
    return this.bessie.obj;
  }

  dispose(): void {
    this.disposed = true;
    this.offFrame();
    this.bubbles.clear();
    this.world.scene.remove(this.root);
    this.board.dispose();
  }
}
