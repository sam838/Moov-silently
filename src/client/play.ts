// One stage being played: board + actors + turn handling + animation + character chatter.
import * as THREE from 'three';
import {
  DIRS,
  DROPS,
  dropFor,
  GOAT_BITES,
  guardAt,
  initState,
  isDrop,
  key,
  lightBlockers,
  isSneezeTurn,
  lanternOn,
  litTiles,
  makeLevel,
  manhattan,
  onBell,
  same,
  SNEEZE_EVERY,
  SNEEZE_RANGE,
  step,
  tileAt,
} from '../shared/logic';
import type { Caught, Dir, Level, LevelDef, MoveDir, Place, RC, State } from '../shared/types';
import type { StyleId } from '../shared/shop';
import {
  type CowLook,
  dressCow,
  lookFor,
  makeCow,
  makeDog,
  makeFarmer,
  makeGoat,
  makeGoatHay,
  makeHay,
  makeScarecrow,
  makeSleepingDog,
} from './actors/models';
import { modelCopy, type ModelName } from './actors/assets';
import { createFx, type Fx } from './scene/fx';
import { setAmbience, sfx } from './audio';
import { buildBoard, INTRO_PROP_DELAY, introDelay, TILE_TOP, type Board } from './scene/board';
import { WATER_Y, type World } from './scene/world';
import { BUBBLES_V2, DESERT_V2, MOMENTS_V2, NIGHT_V2, WORLD_GROUND_Y } from './look';
import { NIGHT_LOOKS } from './scene/places';
import type { Bubbles } from './ui/bubbles';

export type TurnInfo = {
  action: Dir;
  state: State;
  freedNow: number;
  inGrass: boolean;
  nextToDanger: boolean;
};

export type StageOptions = {
  /** Menu backdrop: guards patrol on a timer, Bessie hides in tall grass, input is ignored. */
  demo?: boolean;
  /** Play the opening build-in animation (default true). */
  intro?: boolean;
  /** Where tonight happens (looks only, default the farm). */
  place?: Place;
  /** Farm editor: like demo (guards walk their paths, no input) but Bessie stays on her start and nobody talks. */
  preview?: boolean;
  /** Bessie's coat (looks only). Default: black and white. */
  bessie?: CowLook;
  /** What Bessie wears from the clover shop (looks only). */
  style?: StyleId | null;
};

export type StageEvents = {
  onTurn: (info: TurnInfo) => void;
  onCaught: (c: Caught) => void;
  onWin: (moves: Dir[]) => void;
  /** The winning move is made: the herd is out. Fires at once; onWin follows after the escape animation. */
  onEscape?: (moves: Dir[]) => void;
  onChange: (moves: number) => void;
  /** The stage is playable (intro finished): start the stopwatch. */
  onReady?: () => void;
  /** Bessie picked up tonight's golden cowbell (or put it back with undo). */
  onBell?: (taken: boolean) => void;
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
  /** Walk-then-turn: face this way while moving, then pivot to rotTo on the spot (guards). */
  rotWalk: number | null;
  phase: number;
  lift: number;
  baseScale: number;
  landAt: number;
  landPending: boolean;
  introAt: number;
  /** Tail group (cows flick theirs now and then, dogs wag), if the model has one. */
  tail: THREE.Object3D | null;
  /** Moon / sea: a soft shadow on the tile below, so a floating actor's square is always clear. */
  marker: THREE.Mesh | null;
};

const MOVES: readonly MoveDir[] = ['up', 'down', 'left', 'right'];
export type GagKind = 'pancake' | 'spin' | 'ghost' | 'poof';

// ---- props for the catch gags (shared geometry and materials: nothing to dispose) ----
const STAR_GEO = new THREE.BoxGeometry(0.07, 0.07, 0.07);
const STAR_MAT = new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false });
/** Three little stars that circle a dizzy cow's head. */
function makeStars(): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const s = new THREE.Mesh(STAR_GEO, STAR_MAT);
    s.position.set(Math.cos(a) * 0.22, Math.sin(a * 2) * 0.03, Math.sin(a) * 0.22);
    s.rotation.set(0.6, a, 0.6);
    g.add(s);
  }
  return g;
}
const GHOST_MAT = new THREE.MeshBasicMaterial({ color: 0xeef6ff, transparent: true, opacity: 0.5, depthWrite: false });
const HALO_GEO = new THREE.TorusGeometry(0.13, 0.025, 6, 18).rotateX(Math.PI / 2);
const HALO_MAT = new THREE.MeshBasicMaterial({ color: 0xffe08a, toneMapped: false });
/** A see-through copy of the cow (same pose and model) with a halo on top. */
function makeGhost(of: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  const body = of.clone(true);
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  body.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.material = GHOST_MAT;
      o.castShadow = false;
    }
    if (o instanceof THREE.Light) o.visible = false;
  });
  const rig = body.getObjectByName('rig');
  if (rig) rig.rotation.set(0, 0, 0);
  g.add(body);
  const halo = new THREE.Mesh(HALO_GEO, HALO_MAT);
  halo.position.set(0, 1.02, 0);
  g.add(halo);
  return g;
}
const EYE_GEO = new THREE.BoxGeometry(0.15, 0.15, 0.02);
const PUPIL_GEO = new THREE.BoxGeometry(0.07, 0.08, 0.02);
const EYE_MAT = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
const PUPIL_MAT = new THREE.MeshBasicMaterial({ color: 0x111111 });
/** Two eyes blinking where a cow used to be. */
function makeEyes(): THREE.Group {
  const g = new THREE.Group();
  for (const x of [-0.11, 0.11]) {
    const eye = new THREE.Mesh(EYE_GEO, EYE_MAT);
    eye.position.x = x;
    const pupil = new THREE.Mesh(PUPIL_GEO, PUPIL_MAT);
    pupil.position.set(x + 0.02, -0.02, 0.015);
    g.add(eye, pupil);
  }
  g.rotation.x = -0.7; // tilted up at the camera
  return g;
}
const STEP_MS = 190;
/**
 * The Moon is real-Moon low gravity, not zero gravity: everyone stands on the dust, but every step is a
 * big, slow hop that hangs at the top, and landings throw dust in clean arcs (no air to hold it up).
 * Only the farmer's flying saucer hovers (it's a machine).
 */
const UFO_HOVER = 0.32;
/** At sea everyone swims half under the surface (negative: down into the water). */
const SEA_FLOAT = -0.4; // back and head clear of the water, so swimmers stay easy to see
/** ...except the farmer, who stands in his rowboat, and the Goat pretending to be a floating bale. */
const BOAT_FLOAT = -0.02;
const HAY_FLOAT = -0.08;
const MARKER_GEO = new THREE.CircleGeometry(0.3, 24).rotateX(-Math.PI / 2);
const MARKER_MAT = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false });
/** At sea the marker is a ripple ring on the water around each swimmer. */
const RIPPLE_GEO = new THREE.RingGeometry(0.3, 0.38, 28).rotateX(-Math.PI / 2);
const RIPPLE_MAT = new THREE.MeshBasicMaterial({ color: 0xe8f4f8, transparent: true, opacity: 0.4, depthWrite: false });
/** How a step looks at each place: slow, high moon-hops; a long low glide under water. */
const MOTION: Record<Place, { dur: number; hop: number }> = {
  farm: { dur: 1, hop: 1 },
  desert: { dur: 1, hop: 1 },
  moon: { dur: 1.6, hop: 3.4 },
  sea: { dur: 1.25, hop: 0.45 },
};
const ACTOR_SCALE = 1.3;
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const BEAM_MAT = new THREE.MeshBasicMaterial({ color: 0x8ff0e0, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });

/** The getaway vehicles. Seats are in the model's own units (x across, y up, z forward); Bessie takes the first. */
type RideKind = 'truck' | 'train' | 'ufo' | 'ship';
const RIDE_LINES: Record<RideKind, 'getaway' | 'getawayTrain' | 'getawayUfo' | 'getawayShip'> = {
  truck: 'getaway',
  train: 'getawayTrain',
  ufo: 'getawayUfo',
  ship: 'getawayShip',
};
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** rear: how far the vehicle reaches behind its origin (model units), so it parks clear of the gate. */
const RIDES: Record<RideKind, { model: ModelName; scale: number; turn: number; out: number; rear: number; seats: THREE.Vector3[]; sound: () => void }> = {
  truck: { model: 'truck', scale: 1.2, turn: 0, out: 1.75, rear: 16.5, seats: [v(-3.5, 7.5, 1.5), v(3, 6, -4.5), v(-3, 6, -9.5), v(3, 6, -13), v(-3, 6, -13)], sound: () => sfx.honk() },
  // the herd rides in the cattle car; Bessie in it too (she's a cow, not an engine driver)
  train: { model: 'train', scale: 1.1, turn: 0, out: 0, rear: 24, seats: [v(-2.5, 5, -6), v(2.5, 5, -9), v(-2.5, 5, -14), v(2.5, 5, -18), v(-2.5, 5, -20)], sound: () => sfx.whistle() },
  // the herd rides on top of the saucer: Bessie in the middle of the deck, friends round her
  ufo: { model: 'ufo', scale: 2.6, turn: 0, out: 1.9, rear: 0, seats: [v(0, 0, 0), v(2.8, 0, 0), v(-2.8, 0, 0), v(0, 0, 2.8), v(0, 0, -2.8)], sound: () => sfx.warp() },
  // the sailboat's bow faces -z, so it turns round to sail off forwards; the herd stands on the after deck
  ship: { model: 'sailboat', scale: 1.7, turn: Math.PI, out: 2, rear: 11, seats: [v(0, 2, 8), v(-1.6, 2, 5), v(1.6, 2, 5), v(-1.6, 2, 2), v(1.6, 2, 2)], sound: () => sfx.shipHorn() },
};
const HIT_STOP_MS = 120; // frozen beat between "spotted" and the reaction (large feedback tier)
const fxByWorld = new WeakMap<World, Fx>();
const fxFor = (w: World): Fx => {
  let f = fxByWorld.get(w);
  if (!f) {
    f = createFx(w);
    fxByWorld.set(w, f);
  }
  return f;
};
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const easeOutBack = (k: number) => 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);
const easeOutBounce = (k: number) => {
  const n = 7.5625;
  const d = 2.75;
  if (k < 1 / d) return n * k * k;
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
  return n * (k -= 2.625 / d) * k + 0.984375;
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)] ?? (arr[0] as T);
const angleFor = (dr: number, dc: number) => Math.atan2(dc, dr);
/** How long a reunion nuzzle lasts (ms). */
const NUZZLE_MS = 700;

const LINES = {
  start: ['Lights out. Hooves soft. Go.', 'In and out. Nobody gets spotted.', 'He sleeps. We work.'],
  grass: ['I am grass.', 'Act natural.', 'Just a very tall weed.', 'Hold. Hold.'],
  wait: ['*holds breath*', 'Not yet.', 'Wait for it.'],
  undo: ['That never happened.', 'Again. Smarter.', 'Plan B.'],
  freed: [
    "Took you long enough. I've been in here since Tuesday.",
    'My hero! Is it snack time?',
    'Finally. The hay in here is SO last week.',
    'I knew you would come. I hoped. Mostly.',
  ],
  penned: ['Psst! Over here!', 'Help! Quietly!', 'Bessie? Is that you?'],
  farmerIdle: ['*yawn*', 'Did I leave the oven on?', 'Quiet night. Lovely.', 'Who ate my sandwich?', 'Must write that down.'],
  dogIdle: ['sniff sniff', '*wags*', 'Was that a squirrel?'],
  lineIdle: ['*chews loudly*', 'Are we there yet?', 'Achoo!', "I'm hungry.", 'Shh!'],
  caughtFarmer: ['…Is that a cow?', 'HEY! Who left the gate open?', 'Cows. Walking. At night. Noted.'],
  caughtDog: ['WOOF! WOOF!', 'Bark! (translation: COW!)'],
  caughtBump: ['Oh! Excuse me.', 'Huh? Sorry, ma’am.'],
  caughtSleeper: ['WOOF?! Who woke me up?', '*yawn* ...wait. COW!', 'Mmf... five more min— COW!'],
  caughtFake: ['Ha! Cardboard!', 'Fooled you. Painted it myself.', 'Art wins again.'],
  caughtSneeze: ['Bless you! ...Wait.', 'Gesundheit. HEY!', 'Who sneezed in my field?'],
  snore: ['Zzz...', 'z z Z', '*snore*', '*dreams of sausages*'],
  flickerOff: ['*flicker*', 'Not again...', 'Stupid batteries.', 'Hello? Lantern?'],
  sniff: ['*sniff*', '*sniff sniff*'],
  aboutToSneeze: ['Ah... ah...', 'Ah... AH...'],
  achoo: ['ACHOO!', 'AH-CHOO!'],
  sneezyIntro: ['I might sneeze. Just saying.', 'Hay fever season. Sorry in advance.'],
  statue: ["I'm a lawn ornament.", 'You saw nothing.', 'This is a dream. Go back to bed.'],
  // The Goat. He wants you caught.
  goatPop: ['BAAA!', 'BAAAH! Surprise!', 'BLEHHH!'],
  goatSmug: ['baaa.', '*chews*', 'Tell the farmer I said hi.', 'Nice plan. Was.'],
  goatEyes: ['*eyes your hay*', 'Is that hay for me?', '*licks lips*', 'Snack delivery?'],
  goatMunch: ['*munch*', '*crunch crunch*', 'Mmm. Cover.'],
  goatBurp: ['*burp*', 'Delicious shade.', 'More, please.'],
  goatHide: ['...', '*hay rustles*', '*suspicious chewing*'],
  haySet: ['There. Shade.', 'Hay, farmer. Look at this instead.', 'Instant wall.'],
  hayNo: ["Can't drop it there.", 'Not on his path.', 'No room.'],
  gagPancake: ['Ow.', 'I am a rug now.', 'Flat. Again.'],
  gagSpin: ['Wheee… urgh.', 'Seeing stars.', 'Which way is the gate?'],
  gagGhost: ['Moo-ooo-ooo…', 'Tell the herd… I tried.', 'I see a light. Oh. Lantern.'],
  gagPoof: ['*cough*', '…', 'Still here. Sort of.'],
  win: ['Out. All of us.', 'Clean escape.', "Gate's behind us. Don't look back."],
  getaway: ['Everyone in. Floor it!', 'To the truck!', 'Getaway time.', 'Nobody saw a thing. Drive!'],
  getawayTrain: ['All aboard!', 'Next stop: anywhere but here.', 'Choo choo, farmer.'],
  getawayUfo: ['Beam us up!', 'Take me to your meadow.', 'Out of this world. Literally.'],
  getawayShip: ['All hands on deck!', 'Anchors aweigh!', 'Full sail. Quietly.'],
  farmerHuh: ['Huh? Where did my cows go?', 'Was that... my truck?', 'Funny. I could have sworn I had cows.'],
  bell: ['Ooh. Shiny.', 'Mine now.', 'Ding. Quietly.', 'Gold. On a cow. Finally.'],
  bellWin: ['And the bell comes too.', 'Shiny AND free.', 'Ding ding. Home.'],
};

type LineKey = keyof typeof LINES;

/**
 * Each place has its own voice: the same moments, said the way they'd be said there (the farm uses the
 * lines above). Any moment a place doesn't rewrite falls back to the farm's line.
 */
const PLACE_LINES: Record<Place, Partial<Record<LineKey, readonly string[]>>> = {
  farm: {},
  desert: {
    start: ['Moon is up. Spurs off. Go.', "This town ain't big enough for one farmer.", 'Quiet as a tumbleweed.'],
    grass: ['I am sagebrush.', 'Just a shrub. A large, spotted shrub.', 'Tumbleweed. Definitely a tumbleweed.', 'Hold. Hold.'],
    wait: ['*holds breath*', 'Not yet, partner.', 'Steady...'],
    undo: ['That never happened, partner.', 'Back up the wagon.', 'Plan B.'],
    freed: ["Took you long enough. It's dusty in here.", 'Yeehaw! Quietly. Yeehaw quietly.', 'My hero! Is there any water?', 'I knew you would come, partner.'],
    penned: ['Psst! Over here, partner!', 'Help! Quietly!', 'Bessie? That you under all the dust?'],
    farmerHuh: ["Rustled! In my own town!", "Well, I'll be. Clean gone.", 'Since when does that train take cows?'],
    farmerIdle: ['*yawn*', 'Mighty quiet tonight.', 'Who drank my sarsaparilla?', 'Must polish my boots.', 'Was that a tumbleweed?'],
    dogIdle: ['sniff sniff', '*wags*', 'Was that a coyote?'],
    lineIdle: ['*chews a cactus*', 'Are we there yet?', 'Sand in my hooves.', "I'm thirsty.", 'Shh!'],
    caughtFarmer: ['…Is that a cow?', 'Hold it right there, cow!', 'Cattle rustlers! At night!'],
    caughtDog: ['WOOF! WOOF!', 'Arooo! (translation: COW!)'],
    caughtBump: ['Oh! Pardon me, ma’am.', 'Howdy. Wait. COW!'],
    snore: ['Zzz...', 'z z Z', '*snore*', '*dreams of campfire beans*'],
    statue: ["I'm a cactus.", 'You saw nothing, sheriff.', 'Just a mirage. Go back to bed.'],
    win: ['Out. All of us.', 'Ride off into the sunset. Well, the moon.', 'Clean getaway, partner.'],
    bell: ['Ooh. Shiny.', 'Gold! We struck gold!', 'Mine now, partner.'],
    bellWin: ['And the gold comes too.', 'Rich AND free.', 'Ding ding. Yeehaw.'],
  },
  moon: {
    start: ['Low gravity. Low profile. Go.', 'One small step for a cow...', 'Houston, we have a cow.'],
    grass: ['I am moon moss.', 'Act natural. Natural for the Moon.', 'Just a very purple weed.', 'Hold. Hold.'],
    wait: ['*holds breath* (no air anyway)', 'Not yet.', 'Wait for it.'],
    undo: ['That never happened. Time is weird up here.', 'Again. Smarter.', 'Plan B, space edition.'],
    freed: ["Took you long enough. It's freezing up here.", 'My hero! Is the Moon really cheese?', 'Finally. I can see my house from here.', 'I knew you would come. At light speed!'],
    penned: ['Psst! Over here!', 'Help! Quietly! In space nobody can hear you moo.', 'Bessie? Is that you in a helmet?'],
    farmerHuh: ['Hey! That was a saucer full of cows!', 'Houston, I have a cow problem.', 'Where... how... in SPACE?'],
    farmerIdle: ['*yawn*', 'Did I leave the oven on? Back on Earth?', 'Quiet orbit. Lovely.', 'Who ate my space sandwich?', 'Earth looks small tonight.'],
    dogIdle: ['sniff sniff', '*wags in slow motion*', 'Was that a moon squirrel?'],
    lineIdle: ['*floats a little*', 'Are we there yet?', 'My ears are popping.', "I'm hungry. Is that cheese?", 'Shh!'],
    caughtFarmer: ['…Is that a cow? On the MOON?', 'Alien cows! I knew it!', 'Cows. Hopping. At night. Noted.'],
    caughtDog: ['WOOF! WOOF!', 'Bark! (translation: SPACE COW!)'],
    caughtBump: ['Oh! Excuse me. Nice helmet.', 'Huh? Sorry, ma’am. Small Moon.'],
    snore: ['Zzz...', 'z z Z', '*snore*', '*dreams of floating sausages*'],
    statue: ["I'm a moon rock.", 'You saw nothing, astronaut.', 'This is a dream. Go back to orbit.'],
    win: ['Out. All of us.', 'Mission accomplished.', 'The cow has landed.'],
    bell: ['Ooh. Shiny.', 'A moon bell!', 'Gold. In space. Finally.'],
    bellWin: ['And the moon bell comes too.', 'Shiny AND weightless.', 'Ding ding. Liftoff.'],
  },
  sea: {
    start: ['Snouts up. Tails down. Go.', 'Swim quiet, swim fast.', 'He rows. We swim.'],
    grass: ['I am seaweed.', 'Act natural. Like a fish.', 'Just a very large kelp.', 'Blub. Blub.'],
    wait: ['*holds breath underwater*', 'Not yet.', 'Tread water...'],
    undo: ['That never happened. Like a wave.', 'Back to the last buoy.', 'Plan B.'],
    freed: ["Took you long enough. I'm all wrinkly.", 'My hero! Is it snack time? Not fish, please.', "Finally. I can't feel my hooves.", 'I knew you would come. Swimmingly.'],
    penned: ['Psst! Over here! Blub!', 'Help! Quietly!', 'Bessie? Is that you, all wet?'],
    farmerHuh: ['Cows overboard! Wait. Cows ON board?', 'Was that a boat full of cows?', 'Somebody call the coast guard.'],
    farmerIdle: ['*yawn*', 'Did I leave the anchor down?', 'Calm sea. Lovely.', 'Who ate my fish sandwich?', 'Arr.'],
    dogIdle: ['sniff sniff', '*paddles*', 'Was that a seagull?'],
    lineIdle: ['*blows bubbles*', 'Are we there yet?', 'Something touched my leg.', "I'm hungry.", 'Shh!'],
    caughtFarmer: ['…Is that a cow? Swimming?', 'Cow overboard!', 'Sea cows! Real ones!'],
    caughtDog: ['WOOF! WOOF! *splash*', 'Bark! (translation: WET COW!)'],
    caughtBump: ['Oh! Excuse me. Lovely stroke.', 'Huh? Sorry, ma’am. Bumpy sea.'],
    snore: ['Zzz...', 'z z Z', '*snore*', '*dreams of sardines*'],
    statue: ["I'm a buoy.", 'You saw nothing, captain.', 'This is a dream. Go back to your bunk.'],
    win: ['Out. All of us.', 'Land ho!', "Smooth sailing. Don't look back."],
    bell: ['Ooh. Shiny.', 'Sunken treasure!', 'Ding. Glub.'],
    bellWin: ['And the treasure comes too.', 'Shiny AND dry. Almost.', 'Ding ding. Ahoy.'],
  },
};

/** A plain stand-in if the golden bell model didn't load: a gold cone with a dark clapper. */
function makeBellFallback(): THREE.Group {
  const g = new THREE.Group();
  const gold = new THREE.MeshStandardMaterial({ color: 0xf2c230, roughness: 0.35, metalness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.22, 0.32, 8), gold);
  body.position.y = 0.2;
  const clapper = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshStandardMaterial({ color: 0x4a4038 }));
  clapper.position.y = 0.02;
  g.add(body, clapper);
  return g;
}

export class Stage {
  readonly level: Level;
  private board: Board;
  private bessie: Actor;
  private friends: Actor[] = [];
  private guards: Actor[] = [];
  private crowsA: Actor[] = [];
  private sleepersA: Actor[] = [];
  /** Hay bales with the Goat inside (Level.hiders), and the goat that jumps out. */
  private hidersA: Actor[] = [];
  private poppedGoats: (THREE.Group | null)[] = [];
  /** Hungry goats (Level.munchers). */
  private munchersA: Actor[] = [];
  /** Dropped bales on the board, keyed by tile. */
  private baleObjs = new Map<string, THREE.Group>();
  private armed = false;
  private lastGoat: THREE.Object3D | null = null;
  private nextGoatTalk = performance.now() + 6000;
  private nextSnore = performance.now() + 2500;
  private lanterns: THREE.PointLight[] = [];
  /**
   * The getaway vehicle waiting outside the gate: a truck on the farm, a steam train on the desert's
   * railroad, a flying saucer on the Moon, a sailing ship at sea. The herd boards it on a win and it leaves.
   */
  private ride: {
    kind: RideKind;
    obj: THREE.Group;
    base: THREE.Vector3;
    drive: THREE.Vector3;
    heading: number;
    scale: number;
    wheels: THREE.Object3D[];
    seats: THREE.Vector3[];
    driveAt: number;
    lastFx: number;
  } | null = null;
  private riders: { a: Actor; local: THREE.Vector3 }[] = [];
  /** Heads tilting in a reunion nuzzle (a freed friend and Bessie). */
  private nuzzles: { head: THREE.Object3D; t0: number; dir: number }[] = [];
  /** Moon: cows being beamed up into the saucer (shrinking into the beam). */
  private beaming: { a: Actor; t0: number; from: THREE.Vector3; local: THREE.Vector3 }[] = [];
  private beam: THREE.Mesh | null = null;
  /** A line for this moment, in this place's voice. */
  private line(k: LineKey): string {
    return pick(PLACE_LINES[this.place][k] ?? LINES[k]);
  }
  /** Tonight's golden cowbell (the daily bonus), if this stage has it. */
  private bell: { obj: THREE.Group; base: THREE.Vector3; takenAt: number; light: THREE.PointLight } | null = null;
  private history: State[];
  private moves: Dir[] = [];
  /** Which way Bessie and each friend faced in each state of `history` (same index), so undo turns them back too. */
  private faces: number[][] = [];
  private mode: 'intro' | 'play' | 'anim' | 'caught' | 'won' = 'play';
  private introT0 = 0;
  private introTimes = { drop: 0, lanterns: 0, end: 0 };
  private landed = false;
  private lanternGain = 1;
  private demo = false;
  private preview = false;
  /** Moon: low gravity (everyone floats, steps are slow moon-hops). Sea: everyone swims. Looks only. */
  private place: Place = 'farm';
  private demoT = 0;
  private nextDemoTick = 0;
  private shown: State; // state the actors are showing (may be a caught state not in history)
  private pending: Dir | null = null;
  private lastInput = performance.now();
  private nextIdle = performance.now() + 7000;
  private disposed = false;
  private root = new THREE.Group();
  private offFrame: () => void;
  private fx: Fx;
  /** When the whole herd got out and the gate's ring popped (0: not yet, or undone). */
  private gateAt = 0;

  constructor(
    private world: World,
    private bubbles: Bubbles,
    def: LevelDef,
    private events: StageEvents,
    private excuse: string,
    opts: StageOptions = {}
  ) {
    this.preview = opts.preview ?? false;
    this.place = opts.place ?? 'farm';
    document.body.dataset.place = this.place; // CSS: the vignette per place (black space, deep water)
    document.body.dataset.night = NIGHT_V2 ? 'v2' : '';
    bubbles.setLift(this.place === 'sea' ? -0.35 : 0);
    this.demo = (opts.demo ?? false) || this.preview;
    if (!this.preview) setAmbience(this.place);
    this.fx = fxFor(world);
    this.level = makeLevel(def);
    const L = this.level;
    this.board = buildBoard(L, opts.place);
    this.root.add(this.board.group);
    world.scene.add(this.root);
    world.setScenery(this.board.size.w, this.board.size.d, opts.place);
    world.fit(this.board.size.w, this.board.size.d);

    const bessieModel = makeCow(opts.bessie ?? lookFor('Bessie', 0));
    if (opts.style) dressCow(bessieModel, opts.style);
    this.bessie = this.makeActor(bessieModel, this.demo && !this.preview ? this.hideSpot() : L.start, Math.PI);
    // World look: on wide screens the camera follows Bessie (menus and the editor keep the whole board).
    if (!this.demo) world.setFocus(this.bessie.obj);
    // Bubbles keep off the tiles the player is about to tap.
    if (BUBBLES_V2 && !this.demo) this.bubbles.setPath(() => this.pathAhead());
    L.pens.forEach((p, i) => {
      const a = this.makeActor(makeCow(lookFor(L.friends[i] ?? '', i)), p, 0);
      a.baseScale = ACTOR_SCALE * 0.92;
      a.obj.scale.setScalar(a.baseScale);
      this.friends.push(a);
    });
    L.guards.forEach((g) => {
      const { pos, face } = guardAt(g, 0);
      const model = g.kind === 'farmer' ? makeFarmer() : makeDog();
      // At sea the farmer patrols standing in a rowboat (it rides along with him).
      if (g.kind === 'farmer' && this.place === 'sea') {
        const boat = modelCopy('rowboat');
        if (boat) {
          // Inside the farmer's rig "forward" is the model's own -Z, which is where the boat's bow points:
          // no turn needed, the boat lines up with the way he faces and walks.
          boat.rotation.y = 0;
          boat.scale.setScalar(0.72); // inside one square, oars and all
          (model.getObjectByName('rig') ?? model).add(boat);
        }
      }
      // On the Moon he patrols standing on a little flying saucer.
      if (g.kind === 'farmer' && this.place === 'moon') {
        const saucer = modelCopy('ufo');
        if (saucer) {
          saucer.scale.setScalar(1);
          (model.getObjectByName('rig') ?? model).add(saucer);
        }
      }
      const a = this.makeActor(model, pos, angleFor(face[0], face[1]));
      this.guards.push(a);
      const light = new THREE.PointLight(g.kind === 'farmer' ? 0xffb347 : 0x9fd3ff, g.kind === 'farmer' ? 2.2 : 1.2, NIGHT_V2 ? NIGHT_LOOKS[this.place].lantern.reach : 3.2, 1.6);
      light.position.set(0, 0.5, 0.35);
      a.obj.add(light);
      this.lanterns.push(light);
    });

    // Twist props: pushable scarecrows and sleeping dogs.
    L.crows.forEach((p) => this.crowsA.push(this.makeActor(makeScarecrow(), p, Math.PI)));
    L.sleepers.forEach((p, i) => this.sleepersA.push(this.makeActor(makeSleepingDog(), p, 0.6 + i * 2.1)));
    // The Goat: hiding in a bale, or standing around hungry.
    L.hiders.forEach((p) => {
      // Same size as real hay: the horns and the shuffling are the only tells.
      const a = this.makeActor(makeGoatHay(), p, 0);
      a.baseScale = 1;
      a.obj.scale.setScalar(1);
      this.hidersA.push(a);
      this.poppedGoats.push(null);
    });
    L.munchers.forEach((p) => this.munchersA.push(this.makeActor(makeGoat(), p, Math.PI * 0.85)));

    if (L.bell && !this.preview) this.makeBell(L.bell);
    if (!this.preview) this.makeRide();

    this.history = [initState(L)];
    this.shown = this.history[0]!;
    this.refreshStatic();
    this.offFrame = world.onFrame(this.frame);

    if (reducedMotion() || opts.intro === false) {
      this.startChatter();
      window.setTimeout(() => !this.disposed && this.events.onReady?.(), 0);
    } else {
      this.startIntro();
    }
  }

  /** Tall-grass tile nearest to the start (menu backdrop: Bessie is "being grass"). */
  private hideSpot(): RC {
    const L = this.level;
    let best: RC = L.start;
    let bestD = Infinity;
    L.map.forEach((row, r) =>
      [...row].forEach((ch, c) => {
        const d = Math.abs(r - L.start[0]) + Math.abs(c - L.start[1]);
        if (ch === 'T' && d < bestD) {
          bestD = d;
          best = [r, c];
        }
      })
    );
    return best;
  }

  /** Everything that pops in after its tile during the opening (everyone except Bessie). */
  private popIns(): Actor[] {
    return [...this.friends, ...this.guards, ...this.crowsA, ...this.sleepersA, ...this.hidersA, ...this.munchersA];
  }

  private demoTick() {
    const L = this.level;
    this.demoT++;
    L.guards.forEach((g, i) => {
      const a = this.guards[i];
      if (!a) return;
      const { pos, face } = guardAt(g, this.demoT);
      const was = guardAt(g, this.demoT - 1).pos;
      this.moveActor(a, this.board.toWorld(pos), { ...this.guardStep(was, pos, face), dur: 560 });
    });
    const bl = lightBlockers(L, this.shown);
    this.board.setLight(litTiles(L, this.demoT, bl), litTiles(L, this.demoT + 1, bl));
  }

  // ---------- opening animation ----------
  private startIntro() {
    const L = this.level;
    const lastTile = introDelay([L.rows - 1, L.cols - 1]);
    const drop = lastTile + 380;
    const lanterns = drop + 520;
    this.introTimes = { drop, lanterns, end: lanterns + 420 };
    this.introT0 = performance.now();
    this.landed = false;
    this.mode = 'intro';
    this.board.playIntro();
    this.world.playIntro(drop + 500);
    this.board.setRings(this.shown.b, []);
    this.applyIntro(0);
  }

  private applyIntro(t: number) {
    const { drop, lanterns } = this.introTimes;
    for (const a of this.popIns()) {
      const k = clamp01((t - a.introAt) / 380);
      a.obj.scale.setScalar(Math.max(0.001, a.baseScale * easeOutBack(k)));
    }
    // Bessie drops in from the sky and bounces on her tile.
    const kb = clamp01((t - drop) / 560);
    this.bessie.obj.visible = t >= drop;
    this.bessie.lift = (1 - easeOutBounce(kb)) * 3.2;
    if (!this.landed && kb > 0.37) {
      this.landed = true;
      sfx.land();
      this.fx.dust(this.bessie.obj.position, true);
      this.world.addTrauma(0.35);
    }
    // Lanterns flicker on.
    const kl = (t - lanterns) / 380;
    this.lanternGain = kl <= 0 ? 0 : kl >= 1 ? 1 : Math.sin(kl * 47) > 0.1 || kl > 0.75 ? kl : 0.08;
  }

  private skipIntro() {
    if (this.mode !== 'intro') return;
    this.applyIntro(1e9);
    this.endIntro();
  }

  private endIntro() {
    this.mode = 'play';
    this.bessie.lift = 0;
    this.bessie.obj.visible = true;
    this.lanternGain = 1;
    for (const a of this.popIns()) a.obj.scale.setScalar(a.baseScale);
    this.board.endIntro();
    this.world.endIntro();
    this.refreshStatic();
    this.lastInput = performance.now();
    this.startChatter();
    this.events.onReady?.();
  }

  private startChatter() {
    if (this.preview) return;
    const L = this.level;
    const opener = this.demo ? (PLACE_LINES[this.place].grass ?? LINES.grass)[0] ?? 'I am grass.' : this.line('start');
    window.setTimeout(() => !this.disposed && this.bubbles.say(this.bessie.obj, opener, { ms: 2400 }), 150);
    const farmer = this.guards[L.guards.findIndex((g) => g.kind === 'farmer')];
    if (farmer) {
      window.setTimeout(
        () => !this.disposed && this.bubbles.say(farmer.obj, `Big day tomorrow: ${this.excuse}!`, { ms: 2600, chatter: true }),
        1100
      );
    }
    const firstFriend = this.friends[0];
    const sneezy = L.sneezer === undefined ? undefined : this.friends[L.sneezer];
    if (sneezy) {
      window.setTimeout(
        () => !this.disposed && this.bubbles.say(sneezy.obj, this.line('sneezyIntro'), { ms: 2600, chatter: true }),
        5200
      );
    }
    if (firstFriend) {
      window.setTimeout(
        () => !this.disposed && this.bubbles.say(firstFriend.obj, this.line('penned'), { ms: 2000, chatter: true }),
        4000
      );
    }
  }

  get moveCount(): number {
    return this.shown.t;
  }

  get isPlaying(): boolean {
    return this.mode === 'play' || this.mode === 'anim';
  }

  /** Hay bales Bessie can still drop on this stage. */
  get hayLeft(): number {
    return this.shown.stock;
  }

  /** Has this stage got hay to drop at all? */
  get hasHay(): boolean {
    return (this.level.bales ?? 0) > 0;
  }

  /** Is the next direction a hay drop instead of a step? */
  get hayArmed(): boolean {
    return this.armed;
  }

  /** Hay button: the next direction drops a bale on that side instead of walking. */
  toggleHay(): boolean {
    if (this.demo || !this.isPlaying) return this.armed;
    if (this.mode === 'intro') this.skipIntro();
    this.armed = !this.armed && this.shown.stock > 0 && this.dropDirs(this.shown).length > 0;
    if (!this.armed && this.shown.stock > 0 && this.dropDirs(this.shown).length === 0) {
      this.bubbles.say(this.bessie.obj, 'No room to drop it here.', { ms: 1500 });
    }
    this.lastInput = performance.now();
    if (this.mode === 'play') this.refreshStatic();
    return this.armed;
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
      tail: obj.getObjectByName('tail') ?? null,
      marker: this.place === 'sea' ? this.makeMarker() : null,
      from: p.clone(),
      to: p.clone(),
      start: 0,
      dur: 0,
      hop: 0,
      rotFrom: rot,
      rotTo: rot,
      rotWalk: null,
      phase: Math.random() * 10,
      lift: 0,
      baseScale: ACTOR_SCALE,
      introAt: introDelay(at) + INTRO_PROP_DELAY + 120,
      landAt: 0,
      landPending: false,
    };
  }

  private makeMarker(): THREE.Mesh {
    const m = this.place === 'sea' ? new THREE.Mesh(RIPPLE_GEO, RIPPLE_MAT) : new THREE.Mesh(MARKER_GEO, MARKER_MAT);
    m.renderOrder = 1;
    this.root.add(m);
    return m;
  }

  /** A guard's step: walk the way he's going; if his next facing is different, pivot after arriving
   *  (and take a little longer, so the turn reads as a turn instead of a spin). */
  private guardStep(was: RC, pos: RC, face: RC): { face: number; walk: number | null; hop: number; dur: number } {
    const dr = pos[0] - was[0];
    const dc = pos[1] - was[1];
    const moved = dr !== 0 || dc !== 0;
    const turns = moved && (dr !== face[0] || dc !== face[1]);
    return {
      face: angleFor(face[0], face[1]),
      walk: moved ? angleFor(dr, dc) : null,
      hop: 0.05,
      dur: turns ? STEP_MS * 1.9 : STEP_MS,
    };
  }

  private moveActor(
    a: Actor,
    to: THREE.Vector3,
    opts: { dur?: number; hop?: number; face?: number | null; walk?: number | null } = {}
  ) {
    a.from.copy(a.obj.position);
    a.to.copy(to);
    a.start = performance.now();
    const motion = MOTION[this.place];
    a.dur = (opts.dur ?? STEP_MS) * motion.dur;
    a.hop = (opts.hop ?? 0.14) * motion.hop;
    // Squash on landing (small feedback tier) only for real hops, not slides or guard steps.
    a.landPending = a.hop >= 0.1 && a.dur > 0;
    a.landAt = a.landPending ? a.start + a.dur : 0;
    a.rotFrom = a.obj.rotation.y;
    // shortest rotation from `from` to `to`
    const near = (from: number, to: number) => {
      let t = to;
      while (t - from > Math.PI) t -= Math.PI * 2;
      while (t - from < -Math.PI) t += Math.PI * 2;
      return t;
    };
    a.rotWalk = opts.walk === undefined || opts.walk === null ? null : near(a.rotFrom, opts.walk);
    if (opts.face !== undefined && opts.face !== null) {
      a.rotTo = near(a.rotWalk ?? a.rotFrom, opts.face);
    } else {
      a.rotTo = a.rotWalk ?? a.rotFrom;
    }
    // Only bother with the separate turn when the final facing differs from the walking direction.
    if (a.rotWalk !== null && Math.abs(a.rotTo - a.rotWalk) < 0.01) {
      a.rotWalk = null;
    }
  }

  private frame = (_dt: number, time: number) => {
    if (this.disposed) return;
    const now = performance.now();
    if (this.mode === 'intro') {
      const t = now - this.introT0;
      this.applyIntro(t);
      if (t >= this.introTimes.end) this.endIntro();
    }
    this.animateBell(time, now);
    this.animateRide(time, now);
    this.animateGate(now);
    const all = [this.bessie, ...this.popIns()];
    let animating = false;
    for (const a of all) {
      const k = a.dur > 0 ? Math.min(1, (now - a.start) / a.dur) : 1;
      if (k < 1) animating = true;
      const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
      // Moon hops: a steady glide across (nothing slows you in a vacuum) and a flat-topped arc (hang time).
      const moonGlide = this.place === 'moon' && a.hop >= 0.1;
      const arc = (x: number) => (moonGlide ? Math.pow(Math.sin(Math.PI * x), 0.55) : Math.sin(Math.PI * x));
      if (a.rotWalk !== null) {
        // Walk facing the way he goes, arrive, then pivot on the spot to his new facing.
        const SPLIT = 0.58;
        const kw = Math.min(1, k / SPLIT);
        a.obj.position.lerpVectors(a.from, a.to, moonGlide ? kw : ease(kw));
        a.obj.position.y += arc(kw) * a.hop;
        if (k < SPLIT) a.obj.rotation.y = a.rotFrom + (a.rotWalk - a.rotFrom) * Math.min(1, kw * 2.5);
        else a.obj.rotation.y = a.rotWalk + (a.rotTo - a.rotWalk) * ease((k - SPLIT) / (1 - SPLIT));
      } else {
        a.obj.position.lerpVectors(a.from, a.to, moonGlide ? k : ease(k));
        a.obj.position.y += arc(k) * a.hop;
        a.obj.rotation.y = a.rotFrom + (a.rotTo - a.rotFrom) * ease(Math.min(1, k * 1.6));
      }
      // idle life: breathing / tiptoe bob
      a.rig.position.y = Math.max(0, Math.sin(time * 2.2 + a.phase)) * 0.012 + a.lift;
      const riding = this.riders.some((r) => r.a === a);
      if (riding) {
        // seated in the getaway vehicle: no swimming, no moon bounce
      } else if (this.place === 'moon') {
        if (a.obj.getObjectByName('ufo')) {
          // the saucer hovers just above the dust, rocking a little
          a.rig.position.y += UFO_HOVER + Math.sin(time * 1.6 + a.phase) * 0.03;
          a.obj.rotation.z = Math.sin(time * 1.1 + a.phase) * 0.035;
        } else if (k >= 1) {
          // Standing around in low gravity: every few seconds a little slow bounce on the spot.
          const t = (time + a.phase * 3) % 4.5;
          if (t < 1.1) a.rig.position.y += Math.pow(Math.sin((Math.PI * t) / 1.1), 0.6) * 0.06;
        }
      } else if (this.place === 'sea') {
        // Swimming, head above the waves: a bob, the body pitching with each stroke, a sway.
        const inBoat = this.guards.includes(a) && a.obj.getObjectByName('rowboat') !== undefined;
        const depth = inBoat ? BOAT_FLOAT : this.hidersA.includes(a) ? HAY_FLOAT : SEA_FLOAT;
        a.rig.position.y += depth + Math.sin(time * 1.7 + a.phase) * 0.035;
        a.obj.rotation.x = Math.sin(time * (inBoat ? 1.2 : 3.4) + a.phase) * (inBoat ? 0.04 : 0.07);
        a.obj.rotation.z = Math.sin(time * 0.9 + a.phase) * 0.05;
      }
      // Stretch in the air, squash on landing, keep volume roughly constant.
      let sy = 1;
      if (k < 1 && a.hop >= 0.1) sy = 1 + 0.12 * Math.sin(Math.PI * k);
      const since = now - a.landAt;
      if (a.landAt > 0 && since >= 0 && since < 220) {
        const s = since / 220;
        sy = 1 - Math.sin(Math.PI * s) * (1 - s) * 0.42;
      }
      const sxz = 1 / Math.sqrt(sy);
      a.rig.scale.set(sxz, sy, sxz);
      if (a.marker) {
        a.marker.visible = a.obj.visible;
        a.marker.position.set(a.obj.position.x, TILE_TOP + 0.012, a.obj.position.z);
        const ripple = this.place === 'sea' ? 1 + Math.sin(time * 2.4 + a.phase) * 0.12 : Math.max(0.45, 1 - a.rig.position.y * 0.35);
        a.marker.scale.setScalar(ripple * (a.baseScale / ACTOR_SCALE));
      }
      if (a.landPending && since >= 0) {
        a.landPending = false;
        if (this.place === 'sea') {
          // every swimmer makes a small splash; Bessie a bigger one
          if (!this.demo || a !== this.bessie) this.fx.splash(a.obj.position, a === this.bessie);
        } else if (this.place === 'moon') {
          if (!a.obj.getObjectByName('ufo')) this.fx.moonDust(a.obj.position, a === this.bessie);
        } else if (a === this.bessie && !this.demo) this.fx.dust(a.obj.position);
      }
    }
    // The Goat: the hay he hides in shuffles now and then (the tell); the hungry one chews.
    this.hidersA.forEach((a, i) => {
      if (!this.shown.hidden[i]) return;
      const burst = (time + a.phase) % 4.2;
      a.rig.rotation.z = burst < 0.45 ? Math.sin(burst * 40) * 0.05 : 0;
      const horns = a.obj.getObjectByName('horns');
      if (horns) horns.position.y = burst < 0.45 ? 0.03 : Math.sin(time * 1.3 + a.phase) * 0.008;
    });
    this.munchersA.forEach((a) => {
      const jaw = a.obj.getObjectByName('jaw');
      if (jaw) jaw.position.x = Math.sin(time * 9 + a.phase) * 0.012;
      const head = a.obj.getObjectByName('head');
      if (head) head.rotation.x = Math.sin(time * 0.7 + a.phase) * 0.12;
    });
    this.poppedGoats.forEach((g) => {
      const jaw = g?.getObjectByName('jaw');
      if (jaw) jaw.position.x = Math.sin(time * 9) * 0.012;
    });

    // Dropped hay rocks in the current under water.
    if (this.place === 'sea') {
      let i = 0;
      for (const obj of this.baleObjs.values()) {
        const rig = obj.children[0];
        if (rig) {
          const ph = i++ * 1.7;
          rig.position.y = -0.1 + Math.sin(time * 1.4 + ph) * 0.025;
          rig.rotation.z = Math.sin(time * 1.2 + ph) * 0.06;
        }
      }
    }

    // Idle life: a cow flicks her tail every few seconds, a dog wags.
    for (const a of all) {
      if (!a.tail) continue;
      if (this.guards.includes(a)) a.tail.rotation.y = Math.sin(time * 11 + a.phase) * 0.45;
      else if (this.place === 'sea') a.tail.rotation.z = Math.sin(time * 6 + a.phase) * 0.4;
      else {
        const t = (time + a.phase) % 5.5;
        a.tail.rotation.z = t < 0.7 ? Math.sin(t * 18) * 0.5 * (1 - t / 0.7) : 0;
      }
    }
    // Reunion nuzzles: the head leans in, a little wiggle, and settles back exactly.
    for (let n = this.nuzzles.length - 1; n >= 0; n--) {
      const z = this.nuzzles[n];
      if (!z) continue;
      const k = (now - z.t0) / NUZZLE_MS;
      if (k >= 1) {
        z.head.rotation.z = 0;
        this.nuzzles.splice(n, 1);
      } else if (k >= 0) z.head.rotation.z = z.dir * Math.sin(Math.PI * k) * (0.28 + 0.06 * Math.sin(k * 30));
    }

    // The saucer's ring of lights goes round.
    if (this.place === 'moon') {
      for (const g of this.guards) {
        const lights = g.obj.getObjectByName('ufo_lights');
        if (lights) lights.rotation.y = time * 2.2;
      }
    }

    // Caught: the spotlight swells in, then breathes; the gag plays on.
    if (this.caughtFx) {
      this.caughtFx.tick?.(time);
      const k = Math.min(1, (now - this.caughtFx.t0) / 260);
      const pulse = 0.85 + 0.15 * Math.sin(time * 6);
      this.caughtFx.light.intensity = 7 * k * pulse;
      const m = this.caughtFx.ring.material;
      if (m instanceof THREE.MeshBasicMaterial) m.opacity = 0.85 * k * pulse;
      this.caughtFx.ring.scale.setScalar(1.6 - 0.6 * k + 0.05 * Math.sin(time * 6));
    }

    // farmer sway + lantern flicker
    this.guards.forEach((g, i) => {
      g.rig.rotation.z = Math.sin(time * 1.6 + g.phase) * 0.04;
      const l = this.lanterns[i];
      if (l) {
        l.intensity =
          (this.level.guards[i]?.kind === 'farmer' ? 2.2 : 1.2) *
          (NIGHT_V2 ? NIGHT_LOOKS[this.place].lantern.gain : 1) *
          (0.9 + 0.1 * Math.sin(time * 13 + i)) *
          this.lanternGain *
          (this.lanternLit(i) ? 1 : 0.04);
      }
    });
    this.board.update(time);

    // Sleeping dogs snore now and then, so players notice them.
    if (this.sleepersA.length && (this.mode === 'play' || this.mode === 'anim') && now > this.nextSnore) {
      this.nextSnore = now + 3800 + Math.random() * 2500;
      const z = pick(this.sleepersA);
      if (z) this.bubbles.say(z.obj, this.line('snore'), { ms: 1700, height: 0.55, chatter: true });
    }

    if (this.demo && this.mode === 'play' && now >= this.nextDemoTick) {
      this.nextDemoTick = now + 1150;
      this.demoTick();
    }

    if (this.mode === 'anim' && !animating) {
      this.mode = 'play';
      this.afterAnim();
    }

    // The Goat mutters (a gentle nudge to look at him).
    if (this.mode === 'play' && now > this.nextGoatTalk && (this.munchersA.length || this.hidersA.length)) {
      this.nextGoatTalk = now + 7000 + Math.random() * 5000;
      const m = pick(this.munchersA);
      const hidden = this.hidersA.filter((_, i) => this.shown.hidden[i]);
      if (m && this.shown.bales.length && Math.random() < 0.7) this.bubbles.say(m.obj, this.line('goatEyes'), { ms: 1800, chatter: true });
      else if (m && Math.random() < 0.5) this.bubbles.say(m.obj, this.line('goatEyes'), { ms: 1800, chatter: true });
      else if (hidden.length && Math.random() < 0.6) {
        const h = pick(hidden);
        if (h) this.bubbles.say(h.obj, this.line('goatHide'), { ms: 1400, height: 0.7, chatter: true });
      }
    }

    // Idle chatter
    if (this.mode === 'play' && !this.preview && now > this.nextIdle && now - this.lastInput > 6000) {
      this.nextIdle = now + 14000 + Math.random() * 8000;
      this.idleChatter();
    }
  };

  private idleChatter() {
    const options: (() => void)[] = [];
    this.guards.forEach((g, i) => {
      const kind = this.level.guards[i]?.kind;
      options.push(() => this.bubbles.say(g.obj, this.line(kind === 'dog' ? 'dogIdle' : 'farmerIdle'), { ms: 2000, chatter: true }));
    });
    const s = this.shown;
    if (s.line.length > 0) {
      const idx = Math.floor(Math.random() * s.line.length);
      const pen = s.order[idx];
      const f = pen === undefined ? undefined : this.friends[pen];
      if (f) options.push(() => this.bubbles.say(f.obj, this.line('lineIdle'), { ms: 1800, chatter: true }));
    }
    this.friends.forEach((f, i) => {
      if (!s.freed[i]) options.push(() => this.bubbles.say(f.obj, this.line('penned'), { ms: 1600, chatter: true }));
    });
    pick(options)?.();
  }

  /** Is guard i's lantern on at the time being shown? (demo mode keeps its own clock) */
  private lanternLit(i: number): boolean {
    const g = this.level.guards[i];
    return !g || lanternOn(g, this.demo ? this.demoT : this.shown.t);
  }

  /** The sneezy friend's tile, if she is free and following. */
  private sneezerAt(s: State) {
    const sz = this.level.sneezer;
    if (sz === undefined || !s.freed[sz]) return null;
    return s.line[s.order.indexOf(sz)] ?? null;
  }

  /** Update lights, rings, pens to match the shown state. */
  private refreshStatic() {
    const s = this.shown;
    const bl = lightBlockers(this.level, s);
    const now = litTiles(this.level, s.t, bl);
    const next = litTiles(this.level, s.t + 1, bl);
    this.board.setLight(now, next);
    // Sneeze warning: the turn before she sneezes, show her earshot.
    const at = this.sneezerAt(s);
    const ear = new Set<string>();
    if (at && isSneezeTurn(this.level, s.t + 1)) {
      for (let dr = -SNEEZE_RANGE; dr <= SNEEZE_RANGE; dr++)
        for (let dc = -SNEEZE_RANGE; dc <= SNEEZE_RANGE; dc++)
          if (Math.abs(dr) + Math.abs(dc) <= SNEEZE_RANGE) ear.add(`${at[0] + dr},${at[1] + dc}`);
    }
    this.board.setEarshot(ear);
    if (this.armed && (s.stock <= 0 || this.dropDirs(s).length === 0)) this.armed = false;
    const live = !this.demo && (this.mode === 'play' || this.mode === 'anim');
    this.board.setRings(s.b, live ? (this.armed ? this.dropDirs(s) : this.validDirs(s)) : [], this.armed);
    this.board.pens.forEach((p, i) => {
      const rails = p.getObjectByName('rails');
      if (rails) rails.position.y = s.freed[i] ? -0.5 : 0;
    });
    const allFreed = s.freed.every(Boolean);
    if (!allFreed) this.gateAt = 0;
    const ring = this.board.gate.getObjectByName('ring');
    if (ring && !this.gateAt) ring.scale.setScalar(allFreed ? 1.35 : 1);
  }

  /** The whole herd is out: the gate clunks open, its ring pops up big and sparkles, then keeps pulsing. */
  private openGate() {
    this.gateAt = performance.now();
    sfx.gate();
    const at = new THREE.Vector3();
    this.board.gate.getWorldPosition(at);
    this.fx.sparkle(at);
    this.world.addTrauma(0.15);
  }

  private animateGate(now: number) {
    const ring = this.gateAt ? this.board.gate.getObjectByName('ring') : undefined;
    if (!ring) return;
    const t = (now - this.gateAt) / 1000;
    const pop = t < 0.45 ? 1 + 2.70158 * Math.pow(t / 0.45 - 1, 3) + 1.70158 * Math.pow(t / 0.45 - 1, 2) : 1;
    const pulse = t < 0.45 ? 0 : 0.07 * Math.sin((t - 0.45) * 5);
    ring.scale.setScalar(Math.max(0.001, 1 + 0.35 * pop + pulse));
  }

  private validDirs(s: State): MoveDir[] {
    return MOVES.filter((d) => !step(this.level, s, d).invalid);
  }

  private dropDirs(s: State): MoveDir[] {
    if (s.stock <= 0) return [];
    return MOVES.filter((d) => !step(this.level, s, dropFor(d)).invalid);
  }

  /** Bessie's tile and the four around it, while the player is choosing a move. */
  private pathAhead(): { from: THREE.Vector3; to: THREE.Vector3[] } | null {
    if (this.mode !== 'play' && this.mode !== 'anim') return null;
    const b = this.shown.b;
    return {
      from: this.board.toWorld(b),
      to: Object.values(DIRS).map(([dr, dc]) => this.board.toWorld([b[0] + dr, b[1] + dc])),
    };
  }

  input(action: Dir): void {
    if (this.disposed || this.demo) return;
    this.lastInput = performance.now();
    if (this.mode === 'intro') {
      this.skipIntro(); // any input during the opening just finishes it
      return;
    }
    if (this.mode === 'anim') {
      this.pending = action; // buffer one move so fast tappers aren't ignored
      return;
    }
    if (this.mode !== 'play') return;
    const cur = this.history[this.history.length - 1];
    if (!cur) return;
    if (this.armed) {
      // Hay mode: a direction drops the bale on that side; Wait just puts the hay away.
      this.armed = false;
      if (action === 'wait') {
        this.refreshStatic();
        this.events.onChange(cur.t);
        return;
      }
      if (!isDrop(action)) action = dropFor(action);
    }
    const L0 = this.level;
    const r = step(L0, cur, action);
    if (r.invalid) {
      this.bumpFeedback(action);
      if (isDrop(action)) {
        this.bubbles.say(this.bessie.obj, this.line('hayNo'), { ms: 1400 });
        this.refreshStatic();
        this.events.onChange(cur.t);
      }
      return;
    }
    const prev = cur;
    // Remember how everyone faces now, before this move turns them (undo puts it back).
    this.faces.length = Math.min(this.faces.length, this.history.length);
    this.faces[this.history.length - 1] = [this.bessie, ...this.friends].map((a) => a.obj.rotation.y);
    if (BUBBLES_V2) this.bubbles.clearChatter(); // she moved: the small talk is over
    this.shown = r.state;
    this.animateTurn(prev, r.state, action, r.freedNow);
    this.goatReactions(prev, r.state, r.dropped, r.popped, r.eaten);
    if (r.caught) {
      this.mode = 'caught';
      this.board.setRings(r.state.b, []);
      this.handleCaught(r.caught);
      return;
    }
    const hadBell = this.bellTaken;
    this.history.push(r.state);
    this.moves.push(action);
    this.mode = 'anim';
    if (!hadBell && onBell(L0, r.state.b)) this.takeBell();
    this.board.setRings(r.state.b, []);
    if (r.won) {
      this.mode = 'won';
      this.events.onEscape?.([...this.moves]);
      this.handleWin();
    }
    const L = this.level;
    const inGrass = tileAt(L, r.state.b[0], r.state.b[1]) === 'T';
    // A close call: the light has just come onto her, and only the grass hides her. She ducks; heartbeats.
    const litNow = (st: State) => litTiles(L, st.t, lightBlockers(L, st)).has(key(st.b));
    if (inGrass && !r.won && litNow(r.state) && !(same(cur.b, r.state.b) && litNow(cur))) {
      const landed = Math.max(0, this.bessie.start + this.bessie.dur - performance.now());
      this.bessie.landAt = performance.now() + landed + 40;
      window.setTimeout(() => !this.disposed && sfx.closeCall(), landed);
    }
    const next = litTiles(L, r.state.t + 1, lightBlockers(L, r.state));
    const nextToDanger = MOVES.some((d) => {
      const o = { up: [-1, 0], down: [1, 0], left: [0, -1], right: [0, 1] }[d];
      return next.has(`${r.state.b[0] + (o[0] ?? 0)},${r.state.b[1] + (o[1] ?? 0)}`);
    });
    if (r.dropped) {
      if (r.popped < 0 && Math.random() < 0.4) this.bubbles.say(this.bessie.obj, this.line('haySet'), { ms: 1400, chatter: true });
    } else if (action === 'wait') {
      sfx.wait();
      if (Math.random() < 0.2) this.bubbles.say(this.bessie.obj, this.line('wait'), { ms: 1200, chatter: true });
    } else {
      sfx.step();
      if (inGrass && Math.random() < 0.2) this.bubbles.say(this.bessie.obj, this.line('grass'), { ms: 1500, chatter: true });
    }
    this.twistReactions(cur, r.state, r.pushed);
    if (r.freedNow >= 0) {
      if (r.state.freed.every(Boolean)) {
        window.setTimeout(() => {
          // (not if she was caught or took it back in the meantime)
          const s = this.history[this.history.length - 1];
          if (!this.disposed && this.mode !== 'caught' && s?.freed.every(Boolean)) this.openGate();
        }, 900);
      }
      const f = this.friends[r.freedNow];
      const pen = this.level.pens[r.freedNow];
      if (pen) this.fx.sparkle(this.board.toWorld(pen));
      this.world.addTrauma(0.25);
      sfx.moo();
      window.setTimeout(() => sfx.freed(), 250);
      // the heart first, then she speaks (the line would cover it)
      const said = this.line('freed');
      if (f && MOMENTS_V2) {
        this.reunion(f);
        window.setTimeout(() => !this.disposed && this.bubbles.say(f.obj, said, { ms: 2600, height: 0.95 }), 1100);
      } else if (f) this.bubbles.say(f.obj, said, { ms: 3000, height: 0.95 });
    }
    this.events.onChange(r.state.t);
    this.events.onTurn({ action, state: r.state, freedNow: r.freedNow, inGrass, nextToDanger });
  }

  /** Hay drops, the Goat jumping out of his bale, and the Goat eating your hay. Runs for fatal turns too. */
  private goatReactions(prev: State, next: State, dropped: RC | null, popped: number, eaten: RC[]) {
    if (dropped) {
      const obj = makeHay();
      const at = this.board.toWorld(dropped);
      obj.position.copy(at);
      this.root.add(obj);
      this.baleObjs.set(key(dropped), obj);
      sfx.drop();
      const t0 = performance.now();
      const tick = () => {
        const k = clamp01((performance.now() - t0) / 330);
        obj.position.y = at.y + (1 - easeOutBounce(k)) * 1.6;
        if (k < 1 && !this.disposed) requestAnimationFrame(tick);
        else {
          this.fx.dust(at);
          this.world.addTrauma(0.12);
        }
      };
      tick();
    }
    // Bites: the bale shrinks; the last bite makes it vanish.
    const m = this.munchersA[0];
    next.bales.forEach((p, i) => {
      const was = prev.bales.findIndex((q) => same(q, p));
      const bitten = (next.bites[i] ?? 0) > (was >= 0 ? (prev.bites[was] ?? 0) : 0);
      if (!bitten) return;
      const obj = this.baleObjs.get(key(p));
      if (obj) this.scaleTo(obj, 1 - 0.35 * ((next.bites[i] ?? 0) / GOAT_BITES));
      const goat = this.nearestMuncher(p);
      sfx.munch();
      if (goat) {
        this.faceToward(goat, p);
        this.bubbles.say(goat.obj, this.line('goatMunch'), { ms: 1300 });
      }
    });
    for (const p of eaten) {
      const k = key(p);
      const obj = this.baleObjs.get(k);
      this.baleObjs.delete(k);
      const goat = this.nearestMuncher(p);
      if (goat) {
        this.faceToward(goat, p);
        this.lastGoat = goat.obj;
        window.setTimeout(() => !this.disposed && this.bubbles.say(goat.obj, this.line('goatBurp'), { ms: 1600, chatter: true }), 260);
      }
      sfx.munch();
      if (obj) {
        this.fx.dust(obj.position);
        this.scaleTo(obj, 0.001, () => this.root.remove(obj));
      }
    }
    if (m && !eaten.length && !next.bales.length) this.lastGoat = this.lastGoat ?? m.obj;
    if (popped >= 0) this.popGoat(popped, next);
  }

  private nearestMuncher(p: RC): Actor | undefined {
    let best: Actor | undefined;
    let bestD = Infinity;
    this.level.munchers.forEach((q, i) => {
      const d = manhattan(p, q);
      if (d < bestD) {
        bestD = d;
        best = this.munchersA[i];
      }
    });
    return best;
  }

  private faceToward(a: Actor, p: RC) {
    const at = this.board.toTile(a.obj.position);
    if (at) this.moveActor(a, a.obj.position.clone(), { dur: 160, hop: 0, face: angleFor(p[0] - at[0], p[1] - at[1]) });
  }

  private scaleTo(obj: THREE.Object3D, to: number, done?: () => void) {
    const from = obj.scale.x;
    const t0 = performance.now();
    const tick = () => {
      const k = clamp01((performance.now() - t0) / 260);
      obj.scale.setScalar(Math.max(0.001, from + (to - from) * k));
      if (k < 1 && !this.disposed) requestAnimationFrame(tick);
      else done?.();
    };
    tick();
  }

  /** BAAA! The bale was the Goat. He bursts out, yells, and (unless you got caught) trots off. */
  private popGoat(i: number, next: State) {
    const hider = this.hidersA[i];
    const at = this.level.hiders[i];
    if (!hider || !at) return;
    hider.obj.visible = false;
    this.poppedGoats[i]?.removeFromParent();
    const goat = makeGoat();
    const p = this.board.toWorld(at);
    goat.position.copy(p);
    goat.scale.setScalar(ACTOR_SCALE);
    this.root.add(goat);
    this.poppedGoats[i] = goat;
    this.lastGoat = goat;
    // Face the cow that disturbed him.
    const cow = [next.b, ...next.line].find((c) => manhattan(c, at) === 1) ?? next.b;
    goat.rotation.y = angleFor(cow[0] - at[0], cow[1] - at[1]);
    // Hay explodes off him.
    this.fx.burst(p.clone().setY(p.y + 0.4), {
      count: 18,
      colors: [0xe0b94f, 0xb88d2c, 0xf2d27a],
      speed: 2.6,
      up: 0.7,
      size: 0.07,
      life: 0.9,
      gravity: 6,
    });
    this.world.addTrauma(0.4);
    sfx.bleat();
    this.bubbles.say(goat, this.line('goatPop'), { ms: 1400, kind: 'shout', height: 1.0 });
    const t0 = performance.now();
    const hop = () => {
      const k = clamp01((performance.now() - t0) / 420);
      goat.position.y = p.y + Math.sin(Math.PI * k) * 0.55;
      if (k < 1 && !this.disposed) requestAnimationFrame(hop);
    };
    hop();
    // Trot off the farm a moment later, unless he gets to gloat over a caught cow.
    window.setTimeout(() => {
      if (this.disposed || this.mode === 'caught' || this.poppedGoats[i] !== goat) return;
      const away: RC = [at[0] - (cow[0] - at[0]) * 4, at[1] - (cow[1] - at[1]) * 4];
      const to = this.board.toWorld(away);
      goat.rotation.y = angleFor(away[0] - at[0], away[1] - at[1]);
      const t1 = performance.now();
      const from = goat.position.clone();
      const run = () => {
        const k = clamp01((performance.now() - t1) / 900);
        goat.position.lerpVectors(from, to, k);
        goat.position.y = from.y + Math.abs(Math.sin(k * Math.PI * 4)) * 0.15;
        goat.scale.setScalar(ACTOR_SCALE * Math.max(0.001, 1 - Math.max(0, k - 0.6) / 0.4));
        if (k < 1 && !this.disposed) requestAnimationFrame(run);
        else if (this.poppedGoats[i] === goat) {
          goat.removeFromParent();
          this.poppedGoats[i] = null;
        }
      };
      run();
    }, 1300);
  }

  /** Chatter and sound for the nightly twists after a safe move. */
  private twistReactions(prev: State, next: State, pushed: number) {
    const L = this.level;
    if (pushed >= 0) {
      sfx.push();
      const a = this.crowsA[pushed];
      const p = next.crows[pushed];
      if (a && p) this.fx.dust(this.board.toWorld(p));
    }
    // A lantern that just went dark
    L.guards.forEach((g, i) => {
      const a = this.guards[i];
      if (a && g.flicker && lanternOn(g, prev.t) && !lanternOn(g, next.t) && Math.random() < 0.6) {
        this.bubbles.say(a.obj, this.line('flickerOff'), { ms: 1500, chatter: true });
      }
    });
    // The sneeze build-up: sniff, then "Ah... ah..." (earshot shown), then ACHOO.
    const sz = L.sneezer;
    const at = this.sneezerAt(next);
    const f = sz === undefined ? undefined : this.friends[sz];
    if (at && f) {
      const every = L.sneezeEvery ?? SNEEZE_EVERY;
      const left = every - (next.t % every);
      if (isSneezeTurn(L, next.t)) {
        sfx.sneeze();
        this.bubbles.say(f.obj, this.line('achoo'), { ms: 1300, kind: 'shout', height: 0.95 });
        const nearest = L.guards.some((g) => manhattan(guardAt(g, next.t).pos, at) <= SNEEZE_RANGE + 1);
        if (!nearest && Math.random() < 0.5) this.bubbles.say(this.bessie.obj, 'Bless you. Quietly.', { ms: 1600, chatter: true });
      } else if (left === 1) {
        this.bubbles.say(f.obj, this.line('aboutToSneeze'), { ms: 1500, height: 0.95 });
      } else if (left === 2) {
        this.bubbles.say(f.obj, this.line('sniff'), { ms: 1200, height: 0.95 });
      }
    }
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
      const was = guardAt(g, next.t - 1).pos;
      this.moveActor(a, this.board.toWorld(pos), this.guardStep(was, pos, face));
    });
    // Pens + light update right away so players see consequences immediately
    this.board.pens.forEach((p, i) => {
      const rails = p.getObjectByName('rails');
      if (rails && next.freed[i] && !prev.freed[i]) this.dropRails(rails);
    });
    next.crows.forEach((p, i) => {
      const a = this.crowsA[i];
      const was = prev.crows[i];
      if (a && was && !same(p, was)) this.moveActor(a, this.board.toWorld(p), { hop: 0.05 });
    });
    const bl = lightBlockers(L, next);
    this.board.setLight(litTiles(L, next.t, bl), litTiles(L, next.t + 1, bl));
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
    const o = DIRS[isDrop(action) ? DROPS[action] : action];
    const a = this.bessie;
    const base = this.board.toWorld(this.shown.b);
    const t0 = performance.now();
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / 160);
      const d = Math.sin(Math.PI * k) * 0.14;
      a.obj.position.set(base.x + o[1] * d, base.y, base.z + o[0] * d);
      if (k < 1 && !this.disposed) requestAnimationFrame(tick);
    };
    tick();
  }

  /** The cow who got spotted (0 = Bessie, then the line front to back). */
  private caughtCow(c: Caught): Actor {
    if (c.cow === 0) return this.bessie;
    const pen = this.shown.order[c.cow - 1];
    return (pen === undefined ? undefined : this.friends[pen]) ?? this.bessie;
  }

  /** Spotlight + statue pose of the last catch, cleared by undo/restart. */
  private caughtFx: {
    light: THREE.PointLight;
    ring: THREE.Mesh;
    cow: Actor;
    t0: number;
    /** The cartoon gag playing on her (runs every frame until undo/restart). */
    tick: ((time: number) => void) | null;
    /** Things the gag added to the scene (ghost, stars, eyes). */
    extras: THREE.Object3D[];
    /** Which gag played (the farmer's log describes it). */
    gag: GagKind | null;
  } | null = null;
  private lastGag = -1;
  private clearCaught() {
    const fx = this.caughtFx;
    if (!fx) return;
    this.root.remove(fx.light, fx.ring, ...fx.extras);
    fx.ring.geometry.dispose();
    const m = fx.ring.material;
    if (m instanceof THREE.Material) m.dispose();
    // Put her back together.
    fx.cow.rig.rotation.set(0, 0, 0);
    fx.cow.obj.scale.setScalar(fx.cow.baseScale);
    fx.cow.obj.visible = true;
    if (fx.cow.marker) fx.cow.marker.visible = true;
    this.caughtFx = null;
    this.world.punchIn(null);
  }

  /** A cartoon gag on the caught cow, picked at random (never the same twice in a row). */
  private playGag(cow: Actor) {
    const fx = this.caughtFx;
    if (!fx || this.disposed) return;
    const gags: GagKind[] = ['pancake', 'spin', 'ghost', 'poof'];
    let i = Math.floor(Math.random() * gags.length);
    if (i === this.lastGag) i = (i + 1) % gags.length;
    this.lastGag = i;
    const gag = gags[i] ?? 'pancake';
    fx.gag = gag;
    const t0 = performance.now();
    const base = cow.baseScale;
    const at = cow.to.clone();
    const say = (target: THREE.Object3D, lines: readonly string[], height = 1.1) =>
      window.setTimeout(() => !this.disposed && this.caughtFx === fx && this.bubbles.say(target, pick(lines), { ms: 2600, height }), 650);
    sfx.gag(gag);
    cow.rig.rotation.set(0, 0, 0);
    if (gag === 'pancake') {
      // Splat: flattened into a cow-shaped rug, with a little bounce.
      fx.tick = () => {
        const k = clamp01((performance.now() - t0) / 260);
        const e = easeOutBounce(k);
        cow.lift = 0;
        cow.obj.scale.set(base * (1 + 0.4 * e), base * Math.max(0.12, 1 - 0.88 * e), base * (1 + 0.4 * e));
      };
      this.world.addTrauma(0.25);
      say(cow.obj, LINES.gagPancake, 0.5);
    } else if (gag === 'spin') {
      // Spins like a top, runs out of spin, keels over; stars circle her head.
      const stars = makeStars();
      stars.position.copy(at).add(new THREE.Vector3(0, 0.62, 0));
      stars.visible = false;
      this.root.add(stars);
      fx.extras.push(stars);
      fx.tick = (time) => {
        const t = (performance.now() - t0) / 1000;
        if (t < 0.95) {
          cow.rig.rotation.y = 26 * t - 13.7 * t * t;
          cow.rig.rotation.z = Math.sin(t * 30) * 0.08 * t;
        } else {
          const k = clamp01((t - 0.95) / 0.3);
          cow.rig.rotation.z = (Math.PI / 2.15) * easeOutBounce(k);
          stars.visible = k >= 1;
          stars.rotation.y = time * 4;
        }
      };
      say(cow.obj, LINES.gagSpin, 0.8);
    } else if (gag === 'ghost') {
      // She flops over and her ghost floats up out of her, halo and all.
      const ghost = makeGhost(cow.obj);
      ghost.position.copy(at);
      ghost.rotation.y = cow.obj.rotation.y;
      this.root.add(ghost);
      fx.extras.push(ghost);
      fx.tick = (time) => {
        const t = (performance.now() - t0) / 1000;
        cow.rig.rotation.z = (Math.PI / 2.15) * easeOutBounce(clamp01(t / 0.3));
        const rise = Math.min(1, t / 1.5);
        ghost.position.set(at.x + Math.sin(time * 3.2) * 0.08 * rise, at.y + rise * rise * 1.05, at.z);
        ghost.rotation.z = Math.sin(time * 2.4) * 0.12 * rise;
      };
      say(ghost, LINES.gagGhost, 1.4);
    } else {
      // Poof: gone in a puff of smoke. Only two blinking eyes remain.
      this.fx.burst(at.clone().setY(0.4), {
        count: 26,
        colors: [0xb9b2a6, 0x9a948a, 0xd6d0c4],
        speed: 1.8,
        up: 0.55,
        size: 0.16,
        life: 0.9,
        drag: 3,
        shape: 'ball',
      });
      cow.obj.visible = false;
      if (cow.marker) cow.marker.visible = false;
      const eyes = makeEyes();
      eyes.position.copy(at).add(new THREE.Vector3(0, 0.5, 0.15));
      this.root.add(eyes);
      fx.extras.push(eyes);
      fx.tick = () => {
        const t = (performance.now() - t0) / 1000;
        eyes.visible = t > 0.35;
        eyes.scale.y = t % 1.7 < 0.12 ? 0.12 : 1; // blink
      };
      say(eyes, LINES.gagPoof, 0.35);
    }
  }

  private handleCaught(c: Caught) {
    const guard = c.by === 'sleeper' ? this.sleepersA[c.guard] : this.guards[c.guard];
    const kind = c.by;
    const cow = this.caughtCow(c);
    // Cardboard grass: the cutout she hid behind topples over.
    if (c.fake) {
      const at = this.board.toTile(cow.to);
      if (at) window.setTimeout(() => !this.disposed && this.board.topple(at), STEP_MS + HIT_STOP_MS + 200);
    }
    window.setTimeout(() => {
      if (this.disposed) return;
      // Large tier: after a short frozen beat, shake + one red vignette pulse + alarm.
      this.world.addTrauma(0.75);
      document.body.classList.remove('caught-pulse');
      void document.body.offsetWidth;
      document.body.classList.add('caught-pulse');
      window.setTimeout(() => document.body.classList.remove('caught-pulse'), 900);
      sfx.caught(kind === 'dog' || kind === 'sleeper');
      // 1. The guard snaps round to look straight at her (finishing his step where it was going).
      if (guard && kind !== 'bump') {
        const d = cow.to.clone().sub(guard.to);
        if (d.lengthSq() > 0.01) this.moveActor(guard, guard.to.clone(), { dur: 140, hop: 0, face: Math.atan2(d.x, d.z) });
      }
      // 2. A spotlight lands on her: warm lantern light for the farmer, blue for the dog.
      this.clearCaught();
      const dogLight = kind === 'dog' || kind === 'sleeper';
      const light = new THREE.PointLight(dogLight ? 0x9fd3ff : 0xffd27a, 0, 3.4, 1.4);
      light.position.copy(cow.to).add(new THREE.Vector3(0, 1.4, 0));
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(0.34, 0.52, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: dogLight ? 0xbfe4ff : 0xffe08a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })
      );
      ring.position.set(cow.to.x, TILE_TOP + 0.02, cow.to.z);
      ring.renderOrder = 3;
      this.root.add(light, ring);
      this.caughtFx = { light, ring, cow, t0: performance.now(), tick: null, extras: [], gag: null };
      // 3. She jumps out of her skin... then a cartoon gag (pancake, spin-out, ghost or poof).
      this.bubbles.say(cow.obj, '!', { ms: 700, kind: 'shout', height: 1.2 });
      {
        const t0 = performance.now();
        const mine = this.caughtFx;
        const tick = () => {
          if (this.disposed || this.caughtFx !== mine) return;
          const k = Math.min(1, (performance.now() - t0) / 380);
          cow.lift = Math.sin(Math.PI * k) * 0.42;
          cow.rig.rotation.x = -0.45 * Math.sin(Math.PI * k);
          if (k < 1) requestAnimationFrame(tick);
          else this.playGag(cow);
        };
        tick();
      }
      // 4. The camera pushes in on her.
      this.world.punchIn(cow.to.clone());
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
          const key: LineKey = c.fake
            ? 'caughtFake'
            : kind === 'dog'
              ? 'caughtDog'
              : kind === 'bump'
                ? 'caughtBump'
                : kind === 'sleeper'
                  ? 'caughtSleeper'
                  : kind === 'sneeze'
                    ? 'caughtSneeze'
                    : 'caughtFarmer';
          this.bubbles.say(guard.obj, this.line(key), { ms: 3500, height: 1.15 });
        }, 650);
      }
      // The Goat gloats.
      const goat = c.goat
        ? (this.lastGoat ?? this.poppedGoats.find((g) => g !== null) ?? this.munchersA[0]?.obj ?? null)
        : null;
      if (goat) {
        window.setTimeout(() => {
          if (this.disposed) return;
          sfx.bleat();
          this.bubbles.say(goat, this.line('goatSmug'), { ms: 3000, height: 1.0 });
        }, 1250);
      }
      // The card waits for the gag's punchline (the farmer's photo catches it mid-gag).
      window.setTimeout(() => !this.disposed && this.events.onCaught(c), 1900);
    }, STEP_MS + HIT_STOP_MS);
  }

  /** A freed friend lands next to Bessie: they nuzzle, and a heart pops up between them. Never blocks input. */
  private reunion(f: Actor) {
    const landed = STEP_MS * 1.5 * MOTION[this.place].dur;
    window.setTimeout(() => {
      if (this.disposed) return;
      const now = performance.now();
      for (const [a, dir] of [[f, 1], [this.bessie, -1]] as const) {
        const head = a.obj.getObjectByName('head');
        if (head) this.nuzzles.push({ head, t0: now + (a === f ? 0 : 90), dir });
      }
      const mid = f.obj.position.clone().lerp(this.bessie.obj.position, 0.5);
      mid.y = f.obj.position.y + 0.85;
      this.fx.heart(mid, 1.6);
      window.setTimeout(() => !this.disposed && this.fx.heart(mid.clone().add(new THREE.Vector3(0.32, -0.18, 0)), 0.9), 200);
    }, landed);
  }

  /** The getaway is off: the guards turn to the gate, look about, and the farmer finds an empty field. */
  private emptyField() {
    const { gate } = this.exitOut();
    const fi = this.level.guards.findIndex((g) => g.kind === 'farmer');
    this.guards.forEach((a, i) => {
      const to = Math.atan2(gate.x - a.obj.position.x, gate.z - a.obj.position.z);
      const at = a.obj.position.clone();
      const look = (face: number, wait: number) =>
        window.setTimeout(() => !this.disposed && this.moveActor(a, at, { dur: 260, hop: 0, face }), wait);
      look(to, i * 120);
      look(to + 0.8, 700 + i * 120);
      look(to - 0.8, 1150 + i * 120);
      look(to, 1600 + i * 120);
    });
    const farmer = this.guards[fi >= 0 ? fi : 0];
    if (farmer) {
      window.setTimeout(() => {
        if (this.disposed) return;
        sfx.huh();
        this.bubbles.say(farmer.obj, this.line('farmerHuh'), { ms: 2600, height: 1.15 });
      }, 450);
    }
  }

  private handleWin() {
    window.setTimeout(() => {
      if (this.disposed) return;
      sfx.win();
      this.fx.confetti(this.bessie.obj.position);
      this.world.addTrauma(0.3);
      this.bubbles.say(this.bessie.obj, this.bellTaken ? this.line('bellWin') : this.ride ? pick(LINES[RIDE_LINES[this.ride.kind]]) : this.line('win'), { ms: 2500 });
      if (this.ride) return this.getaway();
      const L = this.level;
      const [er, ec] = L.exit;
      // Out through the gate: away from the board edge the gate sits on.
      const out: RC = er === 0 ? [-1, 0] : er === L.rows - 1 ? [1, 0] : ec === 0 ? [0, -1] : [0, 1];
      const gate = this.board.toWorld(L.exit);
      const beyond = this.board.toWorld([er + out[0] * 1.3, ec + out[1] * 1.3]);
      const face = angleFor(out[0], out[1]);
      const cows = [this.bessie, ...this.shown.order.map((p) => this.friends[p])].filter((a): a is Actor => !!a);
      cows.forEach((a, i) => {
        window.setTimeout(() => {
          if (this.disposed) return;
          if (i > 0) this.moveActor(a, gate, { hop: 0.2, dur: 230, face });
          window.setTimeout(() => {
            if (this.disposed) return;
            this.moveActor(a, beyond, { hop: 0.24, dur: 280, face });
            if (i === 0) sfx.step();
          }, i > 0 ? 240 : 0);
        }, 250 + i * 260);
      });
      window.setTimeout(() => !this.disposed && this.events.onWin([...this.moves]), Math.max(1300, 900 + cows.length * 260));
    }, STEP_MS);
  }

  // ---------- the getaway vehicle ----------
  /** Where the gate leads out (row/col step) and the gate tile in the world. */
  private exitOut(): { out: RC; gate: THREE.Vector3 } {
    const L = this.level;
    const [er, ec] = L.exit;
    const out: RC = er === 0 ? [-1, 0] : er === L.rows - 1 ? [1, 0] : ec === 0 ? [0, -1] : [0, 1];
    return { out, gate: this.board.toWorld(L.exit) };
  }

  private makeRide() {
    const { out, gate } = this.exitOut();
    const outW = new THREE.Vector3(out[1], 0, out[0]);
    // everything leaves along the road, to the right of the way out
    const drive = new THREE.Vector3(-outW.z, 0, outW.x);
    const along = Math.atan2(drive.x, drive.z);
    const backGate = this.level.exit[0] === 0;
    let kind: RideKind = 'truck';
    if (this.place === 'moon') kind = 'ufo';
    else if (this.place === 'sea') kind = 'ship';
    else if (this.place === 'desert' && DESERT_V2 && backGate) kind = 'train';
    const spec = RIDES[kind];
    const model = modelCopy(spec.model);
    if (!model) return;
    const obj = new THREE.Group();
    obj.add(model);
    obj.scale.setScalar(spec.scale);
    const heading = along + spec.turn;
    obj.rotation.y = heading;
    const unit = spec.scale / 16;
    let base: THREE.Vector3;
    if (kind === 'train') {
      // on the railroad behind the back road, the cattle car level with the gate
      const railZ = -((this.level.rows + 0.5) / 2 + 0.25 + 2.4);
      base = new THREE.Vector3(gate.x, WORLD_GROUND_Y + 0.17, railZ).addScaledVector(drive, 13 * unit);
    } else {
      // parked on the road just past the gate (its tail clear of the way out), pointing down the road;
      // the saucer hovers right over the road in front of the gate
      base = gate.clone().addScaledVector(outW, spec.out);
      if (kind !== 'ufo') base.addScaledVector(drive, 0.6 + spec.rear * unit);
      if (kind === 'ufo') base.y = TILE_TOP + 1.9;
      if (kind === 'ship') base.y = WATER_Y - 0.02;
    }
    obj.position.copy(base);
    const wheels: THREE.Object3D[] = [];
    obj.traverse((o) => {
      if (/^wheel_[a-z0-9]+$/.test(o.name)) wheels.push(o);
    });
    this.root.add(obj);
    this.ride = { kind, obj, base, drive, heading, scale: spec.scale, wheels, seats: spec.seats, driveAt: 0, lastFx: 0 };
  }

  /** A point on the vehicle (model units: x across, y up, z forward) in the stage's space. */
  private onRide(local: THREE.Vector3): THREE.Vector3 {
    const r = this.ride;
    if (!r) return local.clone();
    return local.clone().multiplyScalar(r.scale / 16).applyAxisAngle(UP_AXIS, r.obj.rotation.y).add(r.obj.position);
  }

  /** Everyone boards (Bessie first), the horn or whistle, and away it goes. */
  private getaway() {
    const r = this.ride;
    if (!r) return;
    if (!this.demo) this.world.showcase(r.obj); // the camera turns to the getaway
    const { out, gate } = this.exitOut();
    const face = angleFor(out[0], out[1]);
    const cows = [this.bessie, ...this.shown.order.map((p) => this.friends[p])].filter((a): a is Actor => !!a);
    const ufo = r.kind === 'ufo';
    if (ufo) this.showBeam(true);
    cows.forEach((a, i) => {
      const local = r.seats[Math.min(i, r.seats.length - 1)] ?? new THREE.Vector3();
      window.setTimeout(() => {
        if (this.disposed) return;
        if (i > 0) this.moveActor(a, gate, { hop: 0.2, dur: 230, face });
        window.setTimeout(() => {
          if (this.disposed) return;
          if (ufo) {
            // out onto the road just clear of the saucer's rim (its lights reach 8.4 px out), float straight up
            // beside it to above the deck, then over onto her seat: never through the saucer
            const clear = (8.4 / 16) * r.scale + 0.35;
            const under = r.base.clone().addScaledVector(new THREE.Vector3(-out[1], 0, -out[0]), clear).setY(TILE_TOP);
            this.moveActor(a, under, { hop: 0.25, dur: 380, face });
            window.setTimeout(() => {
              if (this.disposed) return;
              this.beaming.push({ a, t0: performance.now(), from: a.obj.position.clone(), local });
              sfx.beam();
            }, 400);
            return;
          }
          // out onto the road first, then hop aboard
          const road = gate.clone().addScaledVector(new THREE.Vector3(out[1], 0, out[0]), r.kind === 'train' ? 1.75 : RIDES[r.kind].out);
          this.moveActor(a, road, { hop: 0.2, dur: 260, face });
          window.setTimeout(() => {
            if (this.disposed) return;
            const to = this.onRide(local);
            const far = a.obj.position.distanceTo(to);
            a.obj.scale.setScalar(a.baseScale * 0.78); // squeeze in
            this.moveActor(a, to, { hop: 0.35 + far * 0.18, dur: 360 + far * 90, face: r.heading });
            sfx.step();
            window.setTimeout(() => !this.disposed && this.riders.push({ a, local }), 370 + far * 90);
          }, 270);
        }, i > 0 ? 240 : 0);
      }, 200 + i * 300);
    });
    const seated = 200 + cows.length * 300 + (ufo ? 1500 : 1200);
    window.setTimeout(() => {
      if (this.disposed) return;
      RIDES[r.kind].sound();
      this.bubbles.say(this.bessie.obj, pick(LINES[RIDE_LINES[r.kind]]), { ms: 1400 });
      if (MOMENTS_V2 && !this.demo) this.emptyField(); // the horn wakes the farmer up to an empty field
    }, seated);
    window.setTimeout(() => {
      if (this.disposed) return;
      if (ufo) this.showBeam(false);
      if (r.kind === 'truck') sfx.engine();
      r.driveAt = performance.now();
      this.world.addTrauma(0.12);
    }, seated + 500);
    window.setTimeout(() => !this.disposed && this.events.onWin([...this.moves]), seated + 500 + 2000);
  }

  /** The saucer's tractor beam: a soft teal cone down to the ground. */
  private showBeam(on: boolean) {
    const r = this.ride;
    if (!r) return;
    if (!this.beam) {
      const h = r.obj.position.y - TILE_TOP;
      this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.75, h, 18, 1, true), BEAM_MAT);
      this.beam.position.set(0, -h / 2, 0);
      this.beam.scale.setScalar(1 / r.scale);
      r.obj.add(this.beam);
      this.beam.position.y = (-h / 2) / r.scale;
    }
    this.beam.visible = on;
  }

  private animateRide(time: number, now: number) {
    const r = this.ride;
    if (!r) return;
    let dist = 0;
    let s = 0;
    if (r.driveAt > 0) {
      s = (now - r.driveAt) / 1000;
      dist = (r.kind === 'ship' ? 1.6 : r.kind === 'train' ? 2.6 : 3.2) * s * s + 0.6 * s;
    }
    r.obj.position.copy(r.base).addScaledVector(r.drive, dist);
    const running = this.riders.length > 0 || r.driveAt > 0;
    if (r.kind === 'ufo') {
      // hovering and turning slowly; when it goes: a wobble, then up and away
      r.obj.position.y += Math.sin(time * 1.8) * 0.06 + (r.driveAt > 0 ? 2.2 * s * s : 0);
      r.obj.rotation.y = r.heading + time * 0.6;
      r.obj.rotation.z = r.driveAt > 0 ? Math.sin(time * 20) * 0.12 * Math.max(0, 1 - s) : Math.sin(time * 1.3) * 0.04;
      const lights = r.obj.getObjectByName('ufo_lights');
      if (lights) lights.rotation.y = time * (r.driveAt > 0 ? 9 : 2.5);
    } else if (r.kind === 'ship') {
      // riding the swell, a little roll
      r.obj.position.y += Math.sin(time * 1.6) * 0.04;
      r.obj.rotation.z = Math.sin(time * 1.1) * 0.05;
      r.obj.rotation.x = Math.sin(time * 0.9) * 0.03;
    } else if (running) {
      r.obj.position.y += Math.abs(Math.sin(time * (r.kind === 'train' ? 22 : 38))) * 0.012;
    }
    // wheels turn with the distance
    for (const w of r.wheels) w.rotation.x = dist / ((3 / 16) * r.scale);
    // what it leaves behind
    if (r.driveAt > 0 && now - r.lastFx > 110 && s < 1.8) {
      r.lastFx = now;
      if (r.kind === 'truck') {
        const rear = this.onRide(new THREE.Vector3(0, 0, -15));
        if (this.place === 'moon') this.fx.moonDust(rear, true);
        else this.fx.dust(rear, true);
      } else if (r.kind === 'train') {
        this.fx.burst(this.onRide(new THREE.Vector3(0, 23, 24.5)), {
          count: 4, colors: [0xf2efe6, 0xd9d4c8, 0xbcb6aa], speed: 0.6, up: 0.95, size: 0.16, life: 1.1, gravity: 1.2, drag: 1.5, shape: 'ball',
        });
      } else if (r.kind === 'ship') {
        this.fx.splash(this.onRide(new THREE.Vector3(0, 0, 11)), false);
      } else {
        this.fx.sparkle(r.obj.position);
      }
    }
    // riders stay in their seats
    for (const { a, local } of this.riders) {
      const at = this.onRide(local);
      a.from.copy(at);
      a.to.copy(at);
      a.dur = 0;
      a.hop = 0;
      a.rotFrom = r.obj.rotation.y;
      a.rotTo = r.obj.rotation.y;
      a.rotWalk = null;
      a.obj.rotation.y = r.obj.rotation.y;
    }
    // beamed cows float up through the beam, spinning, and land on the saucer's top deck to ride it away
    for (let n = this.beaming.length - 1; n >= 0; n--) {
      const b = this.beaming[n];
      if (!b) continue;
      const k = Math.min(1, (now - b.t0) / 1000);
      const seat = this.onRide(b.local);
      // straight up the beam first, then over the rim onto the deck
      const up = b.from.clone().setY(seat.y + 0.6);
      const at = k < 0.6 ? b.from.clone().lerp(up, k / 0.6) : up.lerp(seat, (k - 0.6) / 0.4);
      b.a.from.copy(at);
      b.a.to.copy(at);
      b.a.dur = 0;
      b.a.hop = 0;
      b.a.obj.rotation.y += 0.15 * (1 - k);
      b.a.obj.scale.setScalar(b.a.baseScale * (1 - 0.3 * k)); // a bit smaller, to fit on the deck
      if (k >= 1) {
        this.beaming.splice(n, 1);
        this.riders.push({ a: b.a, local: b.local });
        b.a.landAt = now; // a little squash as she lands
      }
    }
  }

  /** Show `s` immediately (or with a quick slide) without counting as a move. */
  private showState(s: State, quick: boolean) {
    this.shown = s;
    const L = this.level;
    const dur = quick ? 130 : 0;
    // Everyone turns back to the way they faced in that state, not the way the undone move left them.
    this.faces.length = Math.min(this.faces.length, this.history.length);
    const faced = this.faces[this.history.length - 1];
    this.moveActor(this.bessie, this.board.toWorld(s.b), { dur, hop: 0, face: faced?.[0] ?? null });
    this.bessie.rig.rotation.x = 0;
    this.clearCaught();
    this.friends.forEach((f, i) => {
      const k = s.order.indexOf(i);
      const at = k >= 0 ? s.line[k] : L.pens[i];
      if (at) this.moveActor(f, this.board.toWorld(at), { dur, hop: 0, face: faced?.[i + 1] ?? null });
    });
    this.crowsA.forEach((a, i) => {
      const p = s.crows[i];
      if (p) this.moveActor(a, this.board.toWorld(p), { dur, hop: 0 });
    });
    // Goats back in their hay; dropped bales match the state.
    this.hidersA.forEach((a, i) => {
      a.obj.visible = !!s.hidden[i];
      if (s.hidden[i]) {
        this.poppedGoats[i]?.removeFromParent();
        this.poppedGoats[i] = null;
      }
    });
    const want = new Map(s.bales.map((p, i) => [key(p), s.bites[i] ?? 0]));
    for (const [k, obj] of this.baleObjs) {
      if (!want.has(k)) {
        obj.removeFromParent();
        this.baleObjs.delete(k);
      }
    }
    s.bales.forEach((p) => {
      const k = key(p);
      let obj = this.baleObjs.get(k);
      if (!obj) {
        obj = makeHay();
        obj.position.copy(this.board.toWorld(p));
        this.root.add(obj);
        this.baleObjs.set(k, obj);
      }
      obj.scale.setScalar(1 - 0.35 * ((want.get(k) ?? 0) / GOAT_BITES));
    });
    this.armed = false;
    this.lastGoat = null;
    if (this.bell && this.bell.takenAt > 0 && !this.bellTaken) this.putBellBack();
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
    if (this.disposed || this.demo || this.mode === 'won') return false;
    if (this.mode === 'intro') {
      this.skipIntro();
      return false;
    }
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
    if (Math.random() < 0.15) this.bubbles.say(this.bessie.obj, this.line('undo'), { ms: 1300, chatter: true });
    this.showState(this.history[this.history.length - 1]!, true);
    return true;
  }

  restart(): void {
    if (this.disposed || this.demo) return;
    if (this.mode === 'intro') {
      this.skipIntro();
      return;
    }
    this.lastInput = performance.now();
    this.bubbles.clear();
    this.history = [this.history[0]!];
    this.moves = [];
    sfx.undo();
    this.showState(this.history[0]!, true);
  }

  /** Tap/click on the canvas: rings first, then any adjacent tile. */
  tap(clientX: number, clientY: number): boolean {
    if (this.demo) return false;
    if (this.mode === 'intro') {
      this.skipIntro();
      return true;
    }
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

  /** The cow who just got caught (for the farmer's photo), else Bessie. */
  /** The gag that played on the last catch (null if none yet). */
  get caughtGag(): GagKind | null {
    return this.caughtFx?.gag ?? null;
  }

  get caughtObj(): THREE.Object3D {
    return this.caughtFx?.cow.obj ?? this.bessie.obj;
  }

  /** World object for speech bubbles from outside (hints). */
  get bessieObj(): THREE.Object3D {
    return this.bessie.obj;
  }

  /** This stage has tonight's golden cowbell. */
  get hasBell(): boolean {
    return this.bell !== null;
  }

  /** Bessie has stood on the golden bell in this run (undo puts it back). */
  get bellTaken(): boolean {
    const L = this.level;
    return !!L.bell && this.history.some((s) => onBell(L, s.b));
  }

  // ---------- the golden cowbell ----------
  private makeBell(at: RC) {
    const obj = new THREE.Group();
    obj.add(modelCopy('goldbell') ?? makeBellFallback());
    obj.scale.setScalar(ACTOR_SCALE);
    const base = this.board.toWorld(at);
    // Bobbing on the waves at sea; on the ground everywhere else.
    if (this.place === 'sea') base.y = WATER_Y + 0.02;
    else base.y += 0.12;
    obj.position.copy(base);
    // A warm glow so it reads as treasure at night, not as another prop.
    const light = new THREE.PointLight(0xffd36b, 1.1, 1.8, 1.6);
    light.position.set(0, 0.45, 0);
    obj.add(light);
    this.root.add(obj);
    this.bell = { obj, base, takenAt: 0, light };
  }

  private animateBell(time: number, now: number) {
    const b = this.bell;
    if (!b) return;
    if (b.takenAt === 0) {
      // Waiting: a slow turn and a little swing, like it's ringing without a sound.
      b.obj.visible = true;
      b.obj.position.set(b.base.x, b.base.y + 0.08 + Math.sin(time * 2) * 0.06, b.base.z);
      b.obj.rotation.set(0, time * 1.2, Math.sin(time * 3.1) * 0.18);
      b.obj.scale.setScalar(ACTOR_SCALE);
      b.light.intensity = 0.9 + Math.sin(time * 4) * 0.25;
      return;
    }
    // Taken: it hops up over Bessie, spins, and shrinks into her (her own bell is gold now, in spirit).
    const k = Math.min(1, (now - b.takenAt) / 650);
    const head = this.bessie.obj.position;
    const up = Math.sin(Math.PI * Math.min(1, k * 1.3)) * 0.9;
    b.obj.position.set(
      b.base.x + (head.x - b.base.x) * k,
      b.base.y + (head.y + 0.6 - b.base.y) * k + up,
      b.base.z + (head.z - b.base.z) * k
    );
    b.obj.rotation.set(0, time * 1.2 + k * 12, 0);
    b.obj.scale.setScalar(ACTOR_SCALE * (k < 0.6 ? 1 + k * 0.6 : 1.36 * (1 - (k - 0.6) / 0.4)));
    b.light.intensity = 1.6 * (1 - k);
    b.obj.visible = k < 1;
  }

  private takeBell() {
    const b = this.bell;
    if (!b) return;
    b.takenAt = performance.now();
    sfx.bell();
    this.fx.sparkle(b.base);
    this.world.addTrauma(0.15);
    this.bubbles.say(this.bessie.obj, this.line('bell'), { ms: 1600 });
    this.events.onBell?.(true);
  }

  private putBellBack() {
    if (!this.bell) return;
    this.bell.takenAt = 0;
    this.events.onBell?.(false);
  }

  dispose(): void {
    this.disposed = true;
    this.offFrame();
    this.world.punchIn(null);
    this.world.showcase(null);
    if (!this.demo) this.world.setFocus(null);
    this.bubbles.clear();
    if (!this.demo) this.bubbles.setPath(null);
    this.world.scene.remove(this.root);
    this.board.dispose();
  }
}
