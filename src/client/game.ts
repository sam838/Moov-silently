// Boot + screen flow: main menu → 3 stages → day result card.
import type { FarmEntry, FarmPlay, InitResponse, LeaderboardResponse, StageProgress, TopFarm } from '../shared/api';
import { FARM_SOLVE_LIMIT, farmLevel, randomFarmName, type FarmDraft } from '../shared/farms';
import { makeLevel, starsFor } from '../shared/logic';
import { search, solve } from '../shared/solver';
import { isPlace, type Caught, type Dir, type LevelDef, type Place, type Twist } from '../shared/types';
import { formatTime } from '../shared/time';
import {
  fetchInit,
  fetchLeaderboard,
  fetchTopFarms,
  postFarm,
  postFarmComplete,
  postShare,
  postStageComplete,
  postStageStart,
} from './api';
import { loadModels } from './actors/assets';
import { Editor } from './editor';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { Stage, type GagKind, type TurnInfo } from './play';
import { PLACE_LABELS, PLACE_NAMES } from './scene/places';
import { createWorld } from './scene/world';
import { createBubbles } from './ui/bubbles';
import { MOON_MARK } from './ui/mark';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const starStr = (n: number, of = 3) => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));
const listNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;

const PRIZE = { 3: '1st', 2: '2nd', 1: '3rd' } as const;
/** County-fair rosette: 3 stars = blue 1st prize, 2 = red 2nd, 1 = white 3rd. */
const rosette = (stars: number, size: 'big' | 'small' = 'big') => {
  const n = stars >= 3 ? 3 : stars === 2 ? 2 : 1;
  return `<span class="rosette r${n} ${size}" role="img" aria-label="${n} of 3 stars, ${PRIZE[n]} prize">
    <span class="tail tl"></span><span class="tail tr"></span>
    <span class="petals"></span>
    <span class="face"><b>${PRIZE[n]}</b>${size === 'big' ? `<i>${starStr(n)}</i>` : ''}</span>
  </span>`;
};

/** Tonight's twist, explained in one plain sentence each (shown on the menu and as the stage hint). */
const TWISTS: Record<Exclude<Twist, 'none'>, { name: string; rule: string }> = {
  sleeper: { name: 'a sleeping dog', rule: "A dog is napping. Don't stop on the dotted tiles next to it." },
  flicker: { name: 'a flickering lantern', rule: 'A lantern keeps going dark for 2 turns. No stripes ahead means a gap.' },
  sneeze: { name: 'a sneezy friend', rule: 'She sneezes every 4th turn. When you see the pink rings, keep guards out of them.' },
  scarecrow: { name: 'a scarecrow', rule: 'Push the scarecrow into a lantern beam to make your own shadow.' },
  goat: { name: 'the Goat', rule: "Don't trust the Goat. He wants you caught." },
};
/** Goat nights teach one thing per stage (never spoiling where he hides). */
const GOAT_HINTS = [
  'You carry hay tonight. Tap Hay, then a gold ring, to drop a bale and block a lantern.',
  'Not every hay bale is hay. Look closely before you lean on one.',
  'The Goat is hungry. Hay you drop next to him is gone in 2 turns.',
];
/** A Big Farm (Sunday's stage 3): bigger than the usual 9 x 7 field. */
const isBig = (l: LevelDef | undefined) => (l?.map.length ?? 0) > 9;
const twistOf = (l: LevelDef | undefined) => (l?.twist && l.twist !== 'none' ? TWISTS[l.twist] : null);

const ONBOARD_KEY = 'mq:onboarded';
const storage = {
  get(k: string): string | null {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set(k: string, v: string) {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* blocked */
    }
  },
};

const canvas = $<HTMLCanvasElement>('scene');
const hud = $('hud');
const controls = $('controls');
const hintEl = $('hint');
const cardWrap = $('card');
const cardBody = $('card-body');
const muteBtn = $<HTMLButtonElement>('mute');
const loading = $('loading');
const menu = $('menu');

const world = createWorld(canvas);
const bubbleLayer = $('bubbles');
const bubbles = createBubbles(world, bubbleLayer);
const editor = new Editor(world, bubbles, $('editor'), canvas, {
  onTest: (farm) => void testFarm(farm),
  onExit: () => {
    editor.hide();
    home();
  },
});

let init: InitResponse;
let offline = false;
let bootAt = Date.now();
let stage: Stage | null = null;
let stageIdx = 0;
const results: (StageProgress | null)[] = [null, null, null];
let lastRank: number | null = null;
let lastTotalTime: number | null = null;
// Stopwatch for the current run: starts when the stage is playable, stops at the gate.
let runStart: number | null = null;
let runEnd: number | null = null;
const runMs = () => (runStart === null ? 0 : (runEnd ?? performance.now()) - runStart);
const pars: number[] = [];
/**
 * A single level outside tonight's three: a player farm (its own post) or a test run of your own farm.
 * While set, the HUD, the back button and winning all go through it instead of the daily stages.
 */
type Solo = { def: LevelDef; par: number; place: Place; kind: 'test' | 'farm' };
let solo: Solo | null = null;
/** The farm being tested, kept for publishing after a win. */
let testing: FarmDraft | null = null;
let topFarmsList: TopFarm[] | null = null;

// ---------- layout ----------
function updateSafeArea() {
  // Behind the menu, speech bubbles stay inside the farm's window (never over the title or the notice).
  bubbleLayer.style.clipPath = '';
  if (editor.isOpen) return editor.layout();
  const H = window.innerHeight;
  const W = window.innerWidth;
  if (!menu.classList.contains('hidden')) {
    // Fit the backdrop farm into the space the menu leaves free.
    const title = menu.querySelector('.menu-title')?.getBoundingClientRect();
    const panel = menu.querySelector('.menu-panel')?.getBoundingClientRect();
    if (title && panel) {
      const side = W > H && W >= 640;
      if (side) {
        // Keep the farm clear of the widest part of the menu column (the title lettering or the notice).
        const letters = [...menu.querySelectorAll('.logo span, .night')].map((el) => el.getBoundingClientRect().right);
        const left = Math.max(panel.right, ...letters) + 28;
        world.setSafeArea(24, 24, left, 24);
        bubbleLayer.style.clipPath = `inset(0 0 0 ${Math.round(left - 16)}px)`;
      } else {
        // Portrait: the menu sits centred over the farm, which fills the whole screen as a backdrop.
        // Speech bubbles would pop up behind the title and the notice there, so they stay hidden.
        world.setSafeArea(16, 16, 12, 12);
        bubbleLayer.style.clipPath = 'inset(0 0 100% 0)';
      }
    }
    return;
  }
  const top = hud.classList.contains('hidden') ? 16 : hud.getBoundingClientRect().bottom + 8;
  // Reserve the hint slot above the controls permanently, so a hint never covers the board
  // and the board doesn't jump when a hint appears (game-ui-ux: keep critical play space clear).
  // Room for a two-line hint whatever is showing right now, so a longer hint later can't cover the board.
  const hintLine = parseFloat(getComputedStyle(hintEl).fontSize || '15') * 1.3;
  const hintSlot = Math.ceil(hintLine * 2 + 22);
  const bottom = controls.classList.contains('hidden') ? 16 : H - controls.getBoundingClientRect().top + hintSlot + 22;
  world.setSafeArea(top, bottom);
}
window.addEventListener('resize', updateSafeArea);

// ---------- cards ----------
/** Card materials: paper = messages, notebook = the farmer's log, chalk = the public board. */
type CardMaterial = 'paper' | 'notebook' | 'chalk';
function showCard(html: string, onMount?: (root: HTMLElement) => void, material: CardMaterial = 'paper') {
  cardBody.className = `card ${material}`;
  document.body.classList.add('card-open');
  cardBody.innerHTML = html;
  cardWrap.classList.remove('hidden');
  cardWrap.scrollTop = 0;
  onMount?.(cardBody);
  const primary = cardBody.querySelector<HTMLButtonElement>('button.primary');
  primary?.focus({ preventScroll: true });
}
function hideCard() {
  cardWrap.classList.add('hidden');
  document.body.classList.remove('card-open');
  cardBody.innerHTML = '';
}
function on(root: HTMLElement, sel: string, fn: () => void) {
  root.querySelector<HTMLElement>(sel)?.addEventListener('click', () => {
    unlockAudio();
    sfx.tap();
    fn();
  });
}

function setHint(text: string | null) {
  if (!text) {
    hintEl.classList.add('hidden');
    return;
  }
  hintEl.textContent = text;
  hintEl.classList.remove('hidden');
  hintEl.classList.remove('pop');
  void hintEl.offsetWidth;
  hintEl.classList.add('pop');
}

function setPlayUi(visible: boolean) {
  hud.classList.toggle('hidden', !visible);
  controls.classList.toggle('hidden', !visible);
  updateSafeArea();
  renderView();
}

// World look: "see the whole farm" while the camera follows Bessie (wide screens only).
const viewBtn = $<HTMLButtonElement>('btn-view');
let overview = false;
function renderView() {
  const show = !hud.classList.contains('hidden') && world.canFollow();
  viewBtn.classList.toggle('hidden', !show);
  viewBtn.setAttribute('aria-pressed', String(overview));
  viewBtn.setAttribute('aria-label', overview ? 'Follow Bessie' : 'See the whole farm');
}
function toggleOverview() {
  overview = !overview;
  world.setOverview(overview);
  renderView();
}
viewBtn.addEventListener('click', () => {
  unlockAudio();
  sfx.tap();
  toggleOverview();
});
window.addEventListener('resize', () => renderView());

function updateHud() {
  renderView();
  if (solo && stage) {
    $('hud-stage').innerHTML = `<span class="solo-tag">${solo.kind === 'test' ? 'Test run' : 'Player farm'}</span>`;
    $('hud-name').textContent = solo.def.name;
    $('hud-moves').textContent = `${stage.moveCount} ${stage.moveCount === 1 ? 'move' : 'moves'}`;
    $('hud-time').textContent = formatTime(runMs());
    $('hud-par').textContent = `par ${solo.par}`;
    renderHay();
    return;
  }
  const def = init.levels[stageIdx];
  if (!def || !stage) return;
  const tally = init.levels
    .map((_, i) => `<i class="${results[i] ? 'done' : ''} ${i === stageIdx ? 'on' : ''}"></i>`)
    .join('');
  $('hud-stage').innerHTML = `<span class="tally" aria-hidden="true">${tally}</span><span class="sr">Stage ${stageIdx + 1} of ${init.levels.length}</span>`;
  $('hud-name').textContent = def.name;
  $('hud-moves').textContent = `${stage.moveCount} ${stage.moveCount === 1 ? 'move' : 'moves'}`;
  $('hud-time').textContent = formatTime(runMs());
  $('hud-par').textContent = `par ${pars[stageIdx] ?? '?'}`;
  renderHay();
}

/** Hay button: only on stages with hay; shows bales left and whether the next tap drops one. */
function renderHay() {
  const btn = $<HTMLButtonElement>('btn-hay');
  const has = !!stage?.hasHay;
  btn.hidden = !has;
  controls.classList.toggle('four', has);
  if (!stage || !has) return;
  const left = stage.hayLeft;
  $('hay-n').textContent = String(left);
  btn.disabled = left <= 0;
  btn.classList.toggle('armed', stage.hayArmed);
  btn.setAttribute('aria-pressed', String(stage.hayArmed));
}

function toggleHay() {
  if (!stage) return;
  const armed = stage.toggleHay();
  renderHay();
  if (armed) setHint(touch ? 'Tap a gold ring to drop the hay there. Tap Hay again to cancel.' : 'Pick a side (arrow keys or a gold ring). H cancels.');
}

function countdown(): string {
  const ms = Math.max(0, init.msUntilNextDay - (Date.now() - bootAt));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return `${h}h ${m}m`;
}

function dateLabel(): string {
  return new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

// ---------- main menu ----------
let firstMenu = true;

/** Tonight's farm playing quietly behind the menu and result screens. */
function showBackdrop(stageIndex: number, intro: boolean) {
  stage?.dispose();
  const def = init.levels[stageIndex] ?? init.levels[0];
  stage = def
    ? new Stage(
        world,
        bubbles,
        def,
        { onTurn: () => undefined, onCaught: () => undefined, onWin: () => undefined, onChange: () => undefined },
        init.excuse,
        { demo: true, intro, place: scenePlace(init.place) }
      )
    : null;
  world.setDrift(true);
}

function showStart() {
  hideCard();
  setPlayUi(false);
  setHint(null);
  const friends = init.levels.flatMap((l) => l.friends);
  const tonightsTwist = twistOf(init.levels[0]);
  const allDone = results.every((r) => r !== null);
  const firstOpen = results.findIndex((r) => r === null);
  const next = allDone ? 0 : Math.max(0, firstOpen);
  const stages = init.levels
    .map((l, i) => {
      const r = results[i];
      const state = r ? 'done' : i === next ? 'up-next' : '';
      return `<li class="stage-tile ${state}${isBig(l) ? ' big' : ''}">
        ${isBig(l) ? '<span class="big-tag">Big farm</span>' : ''}
        <span class="stage-n">${i + 1}</span>
        <span class="stage-name">${esc(l.name)}</span>
        <span class="stage-stars" aria-label="${r ? `${r.stars} of 3 stars` : 'not played'}">${r ? starStr(r.stars) : '☆☆☆'}${r?.timeMs != null ? ` <i>${formatTime(r.timeMs)}</i>` : ''}</span>
      </li>`;
    })
    .join('');
  const status: string[] = [];
  if (init.streak.current > 0) status.push(`<span class="streak">${init.streak.current} nights in a row</span>`);
  if (init.herd.today > 0) status.push(`<span>${init.herd.today.toLocaleString()} cows freed by everyone tonight</span>`);
  const label = allDone ? 'Play again' : firstOpen > 0 ? `Continue with stage ${firstOpen + 1}` : 'Start sneaking';
  menu.innerHTML = `
    <header class="menu-title">
      <h1 class="logo" aria-label="Moo-ve Quietly"><span>Moo-ve</span><span>Quietly</span></h1>
      <p class="night">Night ${init.day}, ${esc(dateLabel())}${scenePlace(init.place) === 'farm' ? '' : `, ${esc(PLACE_NAMES[scenePlace(init.place)])}`}</p>
    </header>
    <section class="menu-panel" aria-label="Tonight's farm">
      <p class="mission">${esc(listNames(friends))} ${friends.length > 1 ? 'are' : 'is'} locked up. Get ${friends.length > 1 ? 'them' : 'her'} out. Quietly.</p>
      <p class="plans">The farmer's plans for tomorrow: <b>${esc(init.excuse)}</b>. Not on our watch.</p>
      ${tonightsTwist ? `<p class="twist">Tonight's twist: <b>${esc(tonightsTwist.name)}</b>. ${esc(tonightsTwist.rule)}</p>` : ''}
      <ol class="stage-row">${stages}</ol>
      ${scenePickHtml(init.place)}
      ${status.length ? `<p class="status">${status.join('')}</p>` : ''}
      <button class="btn primary big" id="go">${esc(label)}</button>
      ${allDone ? "<button class=\"btn ghost\" id=\"results\">See tonight's results</button>" : ''}
      <button class="btn ghost" id="build">Build your own farm</button>
      <div id="player-farms">${topFarmsHtml()}</div>
      ${offline ? "<p class=\"fine\">Playing offline. Scores won't be saved.</p>" : ''}
    </section>`;
  menu.classList.remove('hidden');
  menu.querySelector<HTMLButtonElement>('#go')?.focus({ preventScroll: true });
  on(menu, '#go', () => startStage(next));
  on(menu, '#results', () => void showDayCard());
  on(menu, '#build', openEditor);
  mountScenePick();
  mountTopFarms();
  if (topFarmsList === null && !offline) void loadTopFarms();
  showBackdrop(next, firstMenu);
  firstMenu = false;
  updateSafeArea();
  // Re-measure once the entrance animation and the display font have settled.
  window.setTimeout(updateSafeArea, 750);
  void document.fonts?.ready.then(updateSafeArea);
}

// ---------- stages ----------
const shownHints = new Set<string>();
function hintOnce(key: string, text: string) {
  if (shownHints.has(key)) return;
  shownHints.add(key);
  setHint(text);
}
const onboarding = () => storage.get(ONBOARD_KEY) !== '1';
const touch = matchMedia('(pointer: coarse)').matches;

function startStage(i: number) {
  solo = null;
  hideCard();
  menu.classList.add('hidden');
  world.setDrift(false);
  stage?.dispose();
  stageIdx = i;
  runStart = null;
  runEnd = null;
  const def = init.levels[i];
  if (!def) return showStart();
  setPlayUi(true);
  shownHints.clear();
  overview = false;
  stage = new Stage(
    world,
    bubbles,
    def,
    {
      onTurn: (t) => turnHints(t, def),
      onCaught: (c) => showCaught(c),
      onWin: (moves) => void stageWon(moves),
      onChange: () => updateHud(),
      onReady: () => {
        runStart = performance.now();
        runEnd = null;
        if (!offline) void postStageStart(init.day, i);
      },
    },
    init.excuse,
    { place: scenePlace(init.place) }
  );
  updateHud();
  updateSafeArea();
  const tw = twistOf(def);
  if (isBig(def)) {
    setHint('The Big Farm: twice the field, three guards. Take your time.');
  } else if (def.twist === 'goat') {
    setHint(GOAT_HINTS[i] ?? GOAT_HINTS[2] ?? null);
  } else if (i === 0 && onboarding()) {
    setHint(touch ? 'Tap a glowing ring next to Bessie to move.' : 'Click a glowing ring, or use the arrow keys / WASD.');
  } else if (tw && i === 0) {
    setHint(tw.rule);
  } else if (def.friends.length > 1) {
    setHint(`${listNames(def.friends)} are in the pens. Get them, then the gate.`);
  } else {
    setHint(`${def.friends[0] ?? 'Your friend'} is in the pen. Get her, then the gate.`);
  }
}

function turnHints(t: TurnInfo, def: LevelDef) {
  if (t.action.startsWith('hay-')) setHint(null); // the "pick a side" prompt is done
  const first = stageIdx === 0 && onboarding();
  const allFreed = t.state.freed.every(Boolean);
  if (t.freedNow >= 0) {
    const name = def.friends[t.freedNow] ?? 'She';
    if (first) return hintOnce('follow', `${name} follows you now. Keep her out of the light too.`);
    if (allFreed) return hintOnce('gate', 'Everyone out. Make for the gate.');
    return hintOnce(`freed${t.freedNow}`, `${name} falls in behind you.`);
  }
  if (allFreed && t.state.freed.length > 0) return hintOnce('gate', 'Everyone out. Make for the gate.');
  const tw = twistOf(def);
  if (tw && stageIdx === 0 && first && t.state.t === 3) return hintOnce('twist', tw.rule);
  if (first) {
    if (t.state.t === 1) {
      return hintOnce('light', 'Solid light: where they look now. Striped light: where they look next. Avoid both.');
    }
    if (t.nextToDanger && t.state.t >= 2) {
      return hintOnce('wait', touch ? 'Let him pass first. Tap Wait.' : 'Let him pass first. Press Space to wait.');
    }
    if (t.inGrass) return hintOnce('grass', 'Tall grass hides you, even in the light.');
  }
}

/** What the farmer wrote on a night you ran the par route: nothing happened, as far as he knows. */
const SLEPT_THROUGH = [
  'Saw nothing. Slept great.',
  'Quiet night. Counted zero cows. Lovely.',
  'Gate was open this morning. Probably the wind.',
  'Heard a bell around midnight. Must have dreamed it.',
];
const sleptThrough = (n: number): string => SLEPT_THROUGH[n % SLEPT_THROUGH.length] ?? 'Saw nothing. Slept great.';

/** The farmer's log is two parts: how the cow got found, then what he saw her do (the gag that played). */
const LOG_FOUND = {
  farmer: ['Spotted a cow in my lantern light.', 'Cow on the path. At night. On tiptoe.'],
  follower: ['Saw a whole line of cows. The one at the back was not even hiding.', 'Counted the cows twice. Got a different number.'],
  dog: ['Rex barked at the hay. It was a cow.', 'Rex found a cow. Good boy, Rex.'],
  bump: ['Walked straight into a cow. We both said sorry.', 'Bumped into a cow in the dark. She said moo. I said moo back.'],
  sleeper: ['Rex was having a lovely nap. Then a cow stopped right next to his nose.', 'Rex woke up grumpy and barked at a cow.'],
  sneeze: ["Heard a sneeze by the hay. Cows don't sneeze. Do they?", 'Somebody sneezed. I said bless you. Then I saw the cow.'],
  goat: ['The goat yelled and pointed at a cow. Extra oats for him.', 'A hay bale bleated at me. Behind it: a cow.'],
};
const LOG_GAG: Record<GagKind, string[]> = {
  pancake: [
    'She went flat as a pancake. Rolled her up like a rug.',
    'She got such a fright she went completely flat. Is that normal?',
  ],
  spin: [
    'She spun round and round, then fell over. Very dizzy cow.',
    'She did a perfect pirouette and lay down. Ten out of ten.',
  ],
  ghost: [
    'She fainted, and a see-through cow with a halo floated out of her. Not sleeping tonight.',
    'Then a second cow floated up, glowing. I am locking my door.',
  ],
  poof: [
    'Then: poof. Gone. Only her eyes stayed, blinking at me.',
    'She vanished in a puff of smoke. The eyes are still out there.',
  ],
};
/** Before a gag has picked (it always has by the time the card shows, but just in case). */
const LOG_PLAIN = ['She was standing very still, like a statue. Suspicious.', 'Writing this down.'];

function showCaught(c: Caught) {
  setPlayUi(true);
  // The farmer's evidence: a photo of the moment (the camera has pushed in on her), with a flash.
  const photo = world.snapshot(stage?.caughtObj ?? null);
  sfx.shutter();
  document.body.classList.remove('flash');
  void document.body.offsetWidth;
  document.body.classList.add('flash');
  window.setTimeout(() => document.body.classList.remove('flash'), 600);
  const found = c.goat
    ? LOG_FOUND.goat
    : c.by === 'dog'
      ? LOG_FOUND.dog
      : c.by === 'bump'
        ? LOG_FOUND.bump
        : c.by === 'sleeper'
          ? LOG_FOUND.sleeper
          : c.by === 'sneeze'
            ? LOG_FOUND.sneeze
            : c.cow > 0
              ? LOG_FOUND.follower
              : LOG_FOUND.farmer;
  const gag = stage?.caughtGag ?? null;
  const saw = gag ? LOG_GAG[gag] : LOG_PLAIN;
  const moves = stage?.moveCount ?? 0;
  const entry = `${found[moves % found.length] ?? found[0] ?? ''} ${saw[(moves >> 1) % saw.length] ?? saw[0] ?? ''}`;
  const minutes = String(10 + ((moves * 3) % 50)).padStart(2, '0');
  hintOnce('caught', 'Caught is fine. Undo is free, as often as you like.');
  showCard(
    `
    <div class="caught">
      <p class="log-head">Farmer's log, 11:${minutes} pm</p>
      <h2 class="log-entry">${esc(entry)}</h2>
      ${photo ? `<figure class="evidence"><img src="${photo}" alt="The farmer's photo of the moment you were spotted" /><figcaption>Exhibit A</figcaption></figure>` : ''}
      <p class="log-aside">${
        c.goat
          ? 'The Goat got you. Hay with horns is not hay, and bales next to him get eaten.'
          : c.by === 'sleeper'
          ? 'The dotted tiles wake the dog. Walk past them, never stop on them.'
          : c.by === 'sneeze'
            ? 'The pink rings show her earshot the turn before she sneezes.'
            : c.cow === 0
              ? 'Bessie got spotted.'
              : 'Someone in your line got spotted. The whole herd has to stay hidden.'
      }</p>
      <button class="btn primary big" id="undo">Undo last move</button>
      <button class="btn ghost" id="restart">Restart stage</button>
    </div>`,
    (root) => {
      on(root, '#undo', () => {
        hideCard();
        stage?.undo();
      });
      on(root, '#restart', () => {
        hideCard();
        stage?.restart();
      });
    },
    'notebook'
  );
}

async function stageWon(moves: Dir[]) {
  if (solo) return soloWon(moves);
  const def = init.levels[stageIdx];
  if (!def || !stage) return;
  runEnd = performance.now();
  const timeMs = Math.round(runMs());
  updateHud();
  const par = pars[stageIdx] ?? moves.length;
  const n = stage.moveCount;
  const stars = starsFor(n, par);
  const prev = results[stageIdx];
  const bestMoves = prev && prev.moves <= n ? prev : { moves: n, stars };
  const prevTime = prev?.timeMs ?? null;
  const newRecord = prevTime === null || timeMs < prevTime;
  const best: StageProgress = { ...bestMoves, timeMs: newRecord ? timeMs : prevTime };
  results[stageIdx] = best;
  if (stageIdx === 0) storage.set(ONBOARD_KEY, '1');
  setHint(null);
  const isLast = stageIdx >= init.levels.length - 1;
  const nextLabel = isLast ? "Tonight's results" : `Next: ${init.levels[stageIdx + 1]?.name ?? 'stage'}`;
  showCard(
    `
    <div class="clear">
      ${rosette(stars)}
      <h2>${esc(def.name)}</h2>
      <p class="time-big" aria-label="Time">${formatTime(timeMs)}</p>
      <p class="stat">${n} moves, par ${par}</p>
      ${stars >= 3 ? `<p class="log-quip"><span>Farmer's log</span>${esc(sleptThrough(n + stageIdx))}</p>` : ''}
      <p class="fine" id="best">${
        prevTime !== null && newRecord
          ? `New best time, ${formatTime(prevTime - timeMs)} faster.`
          : prevTime !== null
            ? `Your best is ${formatTime(prevTime)}.`
            : stars < 3
              ? `${n - par} over par. There's a quieter way.`
              : 'Par route. Nobody saw a thing.'
      }</p>
      <button class="btn primary big" id="next">${esc(nextLabel)}</button>
      <button class="btn ghost" id="retry">${stars < 3 ? 'Try for the blue ribbon' : 'Try for a faster time'}</button>
    </div>`,
    (root) => {
      on(root, '#next', () => (isLast ? void showDayCard() : startStage(stageIdx + 1)));
      on(root, '#retry', () => startStage(stageIdx));
    }
  );

  if (offline) return;
  const res = await postStageComplete({ day: init.day, stage: stageIdx, moves, timeMs });
  if (!res.ok) {
    const el = document.getElementById('best');
    if (el) el.textContent = res.message;
    return;
  }
  const d = res.data;
  d.progress.forEach((p, i) => {
    if (p) results[i] = p;
  });
  init.streak = d.streak;
  init.herd = d.herd;
  if (d.dayDone) {
    lastRank = d.rank;
    lastTotalTime = d.totalTimeMs;
  }
}

// ---------- day result ----------
async function showDayCard() {
  menu.classList.add('hidden');
  setPlayUi(false);
  showBackdrop(Math.max(0, stageIdx), false);
  setHint(null);
  const done = results.filter((r): r is StageProgress => r !== null);
  const totalStars = done.reduce((s, r) => s + r.stars, 0);
  const allTimed = done.length === init.levels.length && done.every((r) => r.timeMs !== null);
  const totalTime = lastTotalTime ?? (allTimed ? done.reduce((s, r) => s + (r.timeMs ?? 0), 0) : null);
  const render = (lb: LeaderboardResponse | null) => {
    const rows = lb
      ? lb.top
          .map(
            (e) =>
              `<li class="${lb.me && e.rank === lb.me.rank ? 'me' : ''}"><span class="rk">${e.rank}</span><span class="nm">${esc(
                e.username
              )}</span><span class="mv">${formatTime(e.timeMs)}</span></li>`
          )
          .join('')
      : '';
    const meRow =
      lb && lb.me && lb.me.rank > lb.top.length
        ? `<li class="me gap"><span class="rk">${lb.me.rank}</span><span class="nm">you</span><span class="mv">${formatTime(lb.me.timeMs)}</span></li>`
        : '';
    const rank = lb?.me?.rank ?? lastRank;
    return `
    <div class="day">
      <div class="day-mark">${MOON_MARK}</div>
      <h2>Night ${init.day}: the herd is free</h2>
      <div class="ribbon-row">${results.map((r) => (r ? rosette(r.stars, 'small') : '<span class="rosette empty small"></span>')).join('')}</div>
      ${totalTime !== null ? `<p class="time-big">${formatTime(totalTime)}</p>` : ''}
      <p class="chalk-sum">${totalTime !== null ? 'Total time' : 'Night cleared'}${rank ? `, <b>#${rank}</b>${lb ? ` of ${lb.players}` : ''} tonight` : ''}${init.streak.current > 1 ? `, <b>${init.streak.current}</b> nights in a row` : ''}.${totalStars === 9 ? ' Three blue ribbons.' : ''}</p>
      ${init.herd.today > 0 ? `<p class="herd">Everyone together freed <b>${init.herd.today.toLocaleString()}</b> cows tonight.</p>` : ''}
      ${rows ? `<ol class="board">${rows}${meRow}</ol>` : offline ? '<p class="fine">Playing offline, so there is no board tonight.</p>' : '<p class="fine">Chalking up the board…</p>'}
      <p class="next">New farm in <b id="cd">${countdown()}</b></p>
      ${
        offline
          ? ''
          : shared
            ? '<p class="shared-note">Your night is in the comments.</p>'
            : '<button class="btn primary big" id="share">Share my night in the comments</button><p class="fine share-help">Posts your stars and move counts, never your route.</p>'
      }
      <button class="btn ${offline || shared ? 'primary big' : 'ghost'}" id="again">Back to the farm</button>
    </div>`;
  };
  let latest: LeaderboardResponse | null = null;
  const mount = (root: HTMLElement) => {
    on(root, '#again', showStart);
    on(root, '#share', () => void shareNight(root));
  };
  const shareNight = async (root: HTMLElement) => {
    const btn = root.querySelector<HTMLButtonElement>('#share');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Posting…';
    }
    const res = await postShare(init.day);
    if (res.ok || res.message === 'You already shared tonight') {
      shared = true;
      sfx.moo();
      showCard(render(latest), mount, 'chalk');
      void toast('Posted! Scroll down to the comments to compare routes.');
    } else {
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Share my night in the comments';
      }
      void toast(res.message);
    }
  };
  showCard(render(null), mount, 'chalk');
  if (offline) return;
  const lb = await fetchLeaderboard(init.day);
  if (lb.ok && !cardWrap.classList.contains('hidden') && cardBody.querySelector('.day')) {
    latest = lb.data;
    showCard(render(lb.data), mount, 'chalk');
  }
}

let shared = false;

/** Reddit's native toast when running inside Reddit; a hint-line message otherwise. */
async function toast(text: string) {
  try {
    const { showToast } = await import('@devvit/web/client');
    showToast(text);
  } catch {
    setHint(text);
    window.setTimeout(() => setHint(null), 3500);
  }
}
window.setInterval(() => {
  if (stage && runStart !== null && runEnd === null && !hud.classList.contains('hidden')) {
    $('hud-time').textContent = formatTime(runMs());
  }
}, 100);
window.setInterval(() => {
  const el = document.getElementById('cd');
  if (el) el.textContent = countdown();
}, 20_000);

// ---------- input ----------
const KEYS: Record<string, Dir> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
  W: 'up',
  S: 'down',
  A: 'left',
  D: 'right',
  ' ': 'wait',
};
window.addEventListener('keydown', (e) => {
  unlockAudio();
  if (editor.isOpen) return;
  if (!menu.classList.contains('hidden')) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      document.getElementById('go')?.click();
    }
    return;
  }
  if (!cardWrap.classList.contains('hidden')) {
    if (e.key === 'z' || e.key === 'Z') document.getElementById('undo')?.click();
    if (e.key === 'r' || e.key === 'R') document.getElementById('restart')?.click();
    return;
  }
  if (!stage) return;
  const dir = KEYS[e.key];
  if (dir) {
    e.preventDefault();
    stage.input(dir);
  } else if (e.key === 'h' || e.key === 'H' || e.key === 'e' || e.key === 'E') {
    toggleHay();
  } else if ((e.key === 'm' || e.key === 'M') && world.canFollow()) {
    toggleOverview();
  } else if (e.key === 'z' || e.key === 'Z') {
    stage.undo();
  } else if (e.key === 'r' || e.key === 'R') {
    stage.restart();
  }
});

let down: { x: number; y: number; id: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (editor.isOpen) return;
  down = { x: e.clientX, y: e.clientY, id: e.pointerId };
});
canvas.addEventListener('pointerup', (e) => {
  if (!down || down.id !== e.pointerId || !stage) return;
  const dx = e.clientX - down.x;
  const dy = e.clientY - down.y;
  down = null;
  if (Math.hypot(dx, dy) > 28) {
    stage.input(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
  } else {
    stage.tap(e.clientX, e.clientY);
  }
});
canvas.addEventListener('pointercancel', () => (down = null));

$('btn-undo').addEventListener('click', () => {
  unlockAudio();
  stage?.undo();
});
$('btn-hay').addEventListener('click', () => {
  unlockAudio();
  toggleHay();
});
$('btn-wait').addEventListener('click', () => {
  unlockAudio();
  stage?.input('wait');
});
$('btn-restart').addEventListener('click', () => {
  unlockAudio();
  stage?.restart();
});
$('btn-menu').addEventListener('click', () => {
  unlockAudio();
  if (solo?.kind === 'test') openEditor();
  else home();
});

const renderMute = () => {
  muteBtn.setAttribute('aria-pressed', String(isMuted()));
  muteBtn.setAttribute('aria-label', isMuted() ? 'Unmute' : 'Mute');
  muteBtn.classList.toggle('off', isMuted());
};
muteBtn.addEventListener('click', () => {
  unlockAudio();
  setMuted(!isMuted());
  renderMute();
});
renderMute();

// ---------- boot ----------
async function boot() {
  const [r] = await Promise.all([fetchInit(), loadModels()]);
  init = r.data;
  offline = r.offline;
  bootAt = Date.now();
  init.levels.forEach((l, i) => {
    pars[i] = l.par ?? solve(makeLevel(l))?.moves.length ?? 99;
    results[i] = init.progress[i] ?? null;
  });
  loading.classList.add('hidden');
  home();
}
void boot();

// ---------- player farms ----------

/** Where "back" goes: this post's player farm, or tonight's farm. */
function home() {
  solo = null;
  if (init.farm) showFarmMenu(init.farm);
  else showStart();
}

const nameList = (names: string[]) => esc(listNames(names));

async function goTo(url: string) {
  try {
    const { navigateTo } = await import('@devvit/web/client');
    navigateTo(url);
  } catch {
    window.open(url, '_blank', 'noopener');
  }
}

function topFarmsHtml(): string {
  if (!topFarmsList?.length) return '';
  const rows = topFarmsList
    .map(
      (f) => `<li><button class="pf" data-url="${esc(f.postUrl)}">
        <span class="pf-name">${esc(f.name)}</span>
        <span class="pf-by">u/${esc(f.author)}${f.place === 'farm' ? '' : `, ${PLACE_LABELS[f.place].toLowerCase()}`}</span>
        <span class="pf-votes" aria-label="${f.score} upvotes">▲ ${f.score}</span>
      </button></li>`
    )
    .join('');
  return `<h3 class="pf-head">Player farms this week</h3><ol class="pf-list">${rows}</ol>`;
}

function mountTopFarms() {
  for (const b of menu.querySelectorAll<HTMLButtonElement>('.pf')) {
    b.addEventListener('click', () => {
      sfx.tap();
      const url = b.dataset.url;
      if (url) void goTo(url);
    });
  }
}

async function loadTopFarms() {
  const res = await fetchTopFarms();
  topFarmsList = res.ok ? res.data.farms : [];
  const slot = document.getElementById('player-farms');
  if (slot && !menu.classList.contains('hidden')) {
    slot.innerHTML = topFarmsHtml();
    mountTopFarms();
    updateSafeArea();
  }
}

/** Menu of a player-farm post: whose farm, who's locked up, the farm's own board. */
function showFarmMenu(fp: FarmPlay) {
  solo = null;
  hideCard();
  setPlayUi(false);
  setHint(null);
  const f = fp.farm;
  menu.innerHTML = `
    <header class="menu-title">
      <h1 class="logo" aria-label="Moo-ve Quietly"><span>Moo-ve</span><span>Quietly</span></h1>
      <p class="night">A farm by u/${esc(f.author)}${f.place === 'farm' ? '' : `, ${esc(PLACE_NAMES[f.place])}`}</p>
    </header>
    <section class="menu-panel" aria-label="Player farm">
      <h2 class="farm-title">${esc(f.name)}</h2>
      <p class="mission">${nameList(f.friends)} ${f.friends.length > 1 ? 'are' : 'is'} locked up on u/${esc(f.author)}'s farm. Par is ${f.par} moves.</p>
      ${fp.best !== null ? `<p class="status"><span>Your best: ${fp.best} moves${fp.rank ? `, #${fp.rank}` : ''}</span></p>` : ''}
      ${boardHtml(fp.top, fp.players, fp.rank)}
      ${scenePickHtml(f.place)}
      <button class="btn primary big" id="go">${fp.best !== null ? 'Play again' : 'Start sneaking'}</button>
      <button class="btn ghost" id="build">Build your own farm</button>
      ${offline ? "<p class=\"fine\">Playing offline. Scores won't be saved.</p>" : ''}
    </section>`;
  menu.classList.remove('hidden');
  menu.querySelector<HTMLButtonElement>('#go')?.focus({ preventScroll: true });
  on(menu, '#go', () => startSolo({ def: farmLevel(f, f.id, f.par), par: f.par, place: scenePlace(f.place), kind: 'farm' }));
  on(menu, '#build', openEditor);
  mountScenePick();
  stage?.dispose();
  stage = new Stage(
    world,
    bubbles,
    farmLevel(f, f.id, f.par),
    { onTurn: () => undefined, onCaught: () => undefined, onWin: () => undefined, onChange: () => undefined },
    init.excuse,
    { demo: true, intro: firstMenu, place: scenePlace(f.place) }
  );
  firstMenu = false;
  world.setDrift(true);
  updateSafeArea();
  window.setTimeout(updateSafeArea, 750);
  void document.fonts?.ready.then(updateSafeArea);
}

function boardHtml(top: FarmEntry[], players: number, myRank: number | null): string {
  if (!top.length) return '';
  const rows = top
    .map((e) => `<li class="${myRank === e.rank ? 'me' : ''}"><span class="rk">${e.rank}</span><span class="nm">${esc(e.username)}</span><span class="mv">${e.moves} moves</span></li>`)
    .join('');
  return `<p class="pf-head">Sneakiest routes${players > 1 ? ` (${players} players)` : ''}</p><ol class="board farm-board">${rows}</ol>`;
}

function openEditor() {
  solo = null;
  testing = null;
  hideCard();
  setPlayUi(false);
  setHint(null);
  menu.classList.add('hidden');
  stage?.dispose();
  stage = null;
  editor.show();
}

/** Checks the farm with the solver, then plays it as a test run (you must beat it to publish). */
async function testFarm(farm: FarmDraft) {
  editor.hide();
  testing = farm;
  showCard(`<div class="checking"><div class="moon">${MOON_MARK}</div><p>The farmer is walking his rounds…</p></div>`);
  // Let the card paint before the (synchronous) solver runs.
  await new Promise((r) => window.setTimeout(r, 60));
  const def = farmLevel(farm, 'test');
  const found = search(makeLevel(def), FARM_SOLVE_LIMIT);
  if (found === null) {
    showCard(
      `<div class="caught">
        <p class="log-head">Farmer's log</p>
        <h2 class="log-entry">Not a single cow could get through tonight. Every route gets spotted.</h2>
        <p class="log-aside">Give Bessie a way: more tall grass, hay to block a lantern, or a shorter walk for a guard.</p>
        <button class="btn primary big" id="edit">Back to editing</button>
      </div>`,
      (root) => on(root, '#edit', openEditor),
      'notebook'
    );
    return;
  }
  // Too big to check fully: your own route will set par.
  const par = found === 'too-big' ? 0 : found.moves.length;
  hideCard();
  startSolo({ def, par, place: farm.place, kind: 'test' });
}

function startSolo(s: Solo) {
  hideCard();
  menu.classList.add('hidden');
  world.setDrift(false);
  stage?.dispose();
  solo = s;
  runStart = null;
  runEnd = null;
  setPlayUi(true);
  shownHints.clear();
  overview = false;
  stage = new Stage(
    world,
    bubbles,
    s.def,
    {
      onTurn: (t) => turnHints(t, s.def),
      onCaught: (c) => showCaught(c),
      onWin: (moves) => void stageWon(moves),
      onChange: () => updateHud(),
      onReady: () => {
        runStart = performance.now();
        runEnd = null;
      },
    },
    init.excuse,
    { place: s.place }
  );
  updateHud();
  updateSafeArea();
  setHint(
    s.kind === 'test'
      ? 'Test run: beat your own farm to publish it. The back arrow returns to the editor.'
      : `${listNames(s.def.friends)} ${s.def.friends.length > 1 ? 'are' : 'is'} locked up. Free ${s.def.friends.length > 1 ? 'them' : 'her'}, then reach the gate.`
  );
}

function soloWon(moves: Dir[]) {
  if (!solo || !stage) return;
  runEnd = performance.now();
  const timeMs = Math.round(runMs());
  updateHud();
  setHint(null);
  const n = stage.moveCount;
  if (solo.kind === 'test') return showPublishCard(moves, n, solo.par || n, timeMs);
  void farmWon(moves, n, solo.par, timeMs);
}

function showPublishCard(moves: Dir[], n: number, par: number, timeMs: number) {
  const farm = testing;
  if (!farm) return openEditor();
  const render = () => `
    <div class="clear publish">
      ${rosette(starsFor(n, par))}
      <h2>You beat your own farm</h2>
      <p class="stat">${n} moves in ${formatTime(timeMs)}. ${n > par ? `The sneakiest route takes ${par}.` : 'That is the sneakiest route.'}</p>
      <div class="name-pick">
        <p class="fine">Your farm is called</p>
        <p class="farm-title" id="fname">${esc(farm.name)}</p>
        <button class="btn ghost small" id="rename">Another name</button>
      </div>
      <p class="fine">Friends locked up: ${nameList(farm.friends)}. Par: ${par} moves.</p>
      <button class="btn primary big" id="publish">Publish my farm</button>
      <p class="fine pub-msg" id="pub-msg" role="status"></p>
      <button class="btn ghost" id="edit">Keep editing</button>
      <p class="fine share-help">It becomes a new post, made by you. Others play it and upvote the best farms.</p>
    </div>`;
  const mount = (root: HTMLElement) => {
    on(root, '#rename', () => {
      farm.name = randomFarmName();
      editor.setName(farm.name);
      const el = root.querySelector('#fname');
      if (el) el.textContent = farm.name;
      $('hud-name').textContent = farm.name;
    });
    on(root, '#edit', openEditor);
    on(root, '#publish', () => void publish(root, moves));
  };
  showCard(render(), mount);
}

async function publish(root: HTMLElement, moves: Dir[]) {
  const farm = testing;
  if (!farm) return;
  const btn = root.querySelector<HTMLButtonElement>('#publish');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Posting…';
  }
  const res = await postFarm({ farm, moves });
  if (!res.ok) {
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Publish my farm';
    }
    const msg = root.querySelector('#pub-msg');
    if (msg) msg.textContent = offline ? 'Publishing works when the game runs inside Reddit.' : res.message;
    return;
  }
  sfx.moo();
  const url = res.data.postUrl;
  showCard(
    `<div class="clear published">
      <h2>${esc(farm.name)} is open</h2>
      <p class="stat">Your farm is posted. Par is ${res.data.par} moves. You're first on its board.</p>
      ${url ? '<button class="btn primary big" id="open">See my farm post</button>' : ''}
      <button class="btn ${url ? 'ghost' : 'primary big'}" id="another">Build another farm</button>
      <button class="btn ghost" id="home">Back to the farm</button>
    </div>`,
    (r) => {
      on(r, '#open', () => url && void goTo(url));
      on(r, '#another', openEditor);
      on(r, '#home', home);
    }
  );
}

async function farmWon(moves: Dir[], n: number, par: number, timeMs: number) {
  const fp = init.farm;
  if (!fp) return;
  const stars = starsFor(n, par);
  const render = (extra: string) => `
    <div class="clear">
      ${rosette(stars)}
      <h2>${esc(fp.farm.name)}</h2>
      <p class="time-big" aria-label="Time">${formatTime(timeMs)}</p>
      <p class="stat">${n} moves, par ${par}</p>
      ${stars >= 3 ? `<p class="log-quip"><span>Farmer's log</span>${esc(sleptThrough(n))}</p>` : ''}
      <p class="fine">${stars < 3 ? `${n - par} over par. There's a quieter way.` : 'Par route. Nobody saw a thing.'}</p>
      ${extra}
      <button class="btn primary big" id="retry">${stars < 3 ? 'Try for the blue ribbon' : 'Play again'}</button>
      <button class="btn ghost" id="build">Build your own farm</button>
      <button class="btn ghost" id="home">Back</button>
    </div>`;
  const mount = (root: HTMLElement) => {
    on(root, '#retry', () => solo && startSolo(solo));
    on(root, '#build', openEditor);
    on(root, '#home', home);
  };
  showCard(render(offline ? '' : '<p class="fine">Chalking up the board…</p>'), mount);
  if (offline) return;
  const res = await postFarmComplete({ farmId: fp.farm.id, moves });
  if (!res.ok) {
    showCard(render(`<p class="fine">${esc(res.message)}</p>`), mount);
    return;
  }
  const d = res.data;
  init.herd = d.herd;
  fp.best = d.best;
  fp.rank = d.rank;
  fp.players = d.players;
  fp.top = d.top;
  if (cardBody.querySelector('#retry')) showCard(render(boardHtml(d.top, d.players, d.rank)), mount);
}

// ---------- scene picker ----------
// Where you play is only the look: every player gets the same stages and the same leaderboard. Tonight's
// place is the default (the daily surprise, and what everyone sees); players can switch to any place,
// remembered on their device.
const SCENE_KEY = 'mq:scene';
const SCENES: readonly Place[] = ['farm', 'desert', 'sea', 'moon'];
const savedScene = storage.get(SCENE_KEY);
let scenePick: Place | 'tonight' = isPlace(savedScene) ? savedScene : 'tonight';

/** The place to show: the player's pick, else tonight's (or the farm builder's) place. */
function scenePlace(tonight: Place): Place {
  return scenePick === 'tonight' ? tonight : scenePick;
}

function scenePickHtml(tonight: Place): string {
  const shown = scenePlace(tonight);
  const chips = SCENES.map(
    (p) => `<button class="scene-chip sc-${p}" role="radio" data-scene="${p}" aria-checked="${p === shown}"${p === tonight ? ' data-tonight="1"' : ''}>
      <span class="sc-sw" aria-hidden="true"></span><span>${esc(PLACE_LABELS[p])}</span>${p === tonight ? '<i>tonight</i>' : ''}
    </button>`
  ).join('');
  return `<div class="scene-pick" role="radiogroup" aria-label="Scene (looks only, same stages for everyone)">${chips}</div>`;
}

function mountScenePick() {
  for (const b of menu.querySelectorAll<HTMLButtonElement>('.scene-chip')) {
    b.addEventListener('click', () => {
      const p = b.dataset.scene;
      if (!isPlace(p)) return;
      unlockAudio();
      sfx.tap();
      // Picking tonight's own place means "follow tonight" again (so tomorrow's surprise still shows).
      scenePick = b.dataset.tonight ? 'tonight' : p;
      storage.set(SCENE_KEY, scenePick);
      home();
    });
  }
}
