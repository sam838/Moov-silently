// Boot + screen flow: main menu → 3 stages → day result card.
import type { FarmEntry, FarmPlay, InitResponse, LeaderboardResponse, StageProgress, TopFarm } from '../shared/api';
import { FARM_SOLVE_LIMIT, farmLevel, randomFarmName, type FarmDraft } from '../shared/farms';
import { makeLevel, starsFor } from '../shared/logic';
import { search, solve } from '../shared/solver';
import { isPlace, type Caught, type Dir, type LevelDef, type Place, type Twist } from '../shared/types';
import { formatTime } from '../shared/time';
import { nightDateMs } from '../shared/daily';
import {
  fetchInit,
  fetchLeaderboard,
  postShopBuy,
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
import { CAUGHT_V2 } from './look';
import { MOON_MARK } from './ui/mark';
import { getPreview } from './ui/preview';
import { bessieLook, css, isSkinId, SKINS, skinById, type Skin, type SkinId } from './skins';
import { CLOVER, isStyleId, STYLES, type Style, type StyleId } from '../shared/shop';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing`);
  return el as T;
};
/** His pencil sketch of the suspect, ringed in red crayon. */
const DOODLE = `<svg class="nb-doodle" viewBox="0 0 220 170" aria-hidden="true">
    <g fill="none" stroke="#2c2620" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85">
      <path d="M48 68 Q50 62 60 62 L134 60 Q142 61 141 70 L140 104 Q139 110 131 110 L58 111 Q49 110 49 102 Z"/>
      <path d="M50 70 L51 103 M60 63 L133 61" opacity="0.5"/>
      <path d="M141 64 L170 58 Q178 58 178 66 L178 86 Q177 93 169 93 L146 92"/>
      <path d="M150 58 L146 48 L157 56 M166 57 L172 47 L174 59"/>
      <path d="M166 84 Q171 87 176 84" /><circle cx="160" cy="70" r="1.6" fill="#2c2620"/><circle cx="171" cy="70" r="1.6" fill="#2c2620"/>
      <path d="M60 111 L59 136 L67 136 L68 111 M80 111 L80 137 L88 137 L88 111 M112 110 L112 137 L120 137 L120 110 M128 110 L129 136 L137 136 L136 109"/>
      <path d="M49 72 Q36 80 38 98 Q37 103 41 104"/>
      <path d="M72 70 Q84 66 88 76 Q86 88 74 86 Q66 80 72 70 Z M108 84 Q120 80 124 92 Q118 102 108 98 Q102 90 108 84 Z" fill="#2c2620" fill-opacity="0.75"/>
    </g>
    <path d="M24 78 Q20 22 112 18 Q200 16 204 82 Q206 150 110 154 Q26 156 20 96 Q19 70 44 50" fill="none" stroke="#c42424" stroke-width="5" stroke-linecap="round" opacity="0.85"/>
  </svg>`;
/** Muddy cloven hoofprints walking across the cover, the mud running out as she goes. */
const HOOVES = (() => {
  const prints = Array.from({ length: 8 }, (_, i) => {
    const x = 110 + i * 40;
    const y = 330 - i * 16 + (i % 2 ? 11 : -11);
    const o = (0.8 - i * 0.06).toFixed(2);
    return `<g transform="translate(${x} ${y}) rotate(-22)" opacity="${o}"><path d="M-8 -2.5 L8 -2.5 C8 -8 3 -11 -3 -10.5 C-7 -10 -8 -6.5 -8 -2.5 Z"/><path d="M-8 2.5 L8 2.5 C8 8 3 11 -3 10.5 C-7 10 -8 6.5 -8 2.5 Z"/></g>`;
  }).join('');
  return `<svg class="sb-hooves" viewBox="0 0 400 322" preserveAspectRatio="none" aria-hidden="true"><g fill="#4a3220">${prints}</g></svg>`;
})();
/** A pressed four-leaf clover, taped down. */
const CLOVER_PRESSED = `<span class="sb-clover"><svg viewBox="0 0 60 70" aria-hidden="true"><path d="M30 34 Q33 52 26 68" fill="none" stroke="#4f7a3a" stroke-width="2.4" stroke-linecap="round"/><g fill="#6a9a4a" stroke="#4f7a3a" stroke-width="1.2">${[0, 90, 180, 270]
  .map((r) => `<path transform="rotate(${r} 30 32)" d="M30 32 C24 26 16 22 16 14 C16 8 23 6 27 11 C28 6 36 6 37 12 C38 20 34 26 30 32 Z"/>`)
  .join('')}</g></svg></span>`;

/**
 * The notebook's cover, a scrapbook: his photo of the suspect (cow-print tape), his doodle of her, a pressed
 * clover, a sticker of himself; she walked mud across it (one print on his face) and took a bite out of it.
 */
const COVER_ART = `<span class="sb-photo nb-snap"><img src="splash/bessie_glance.webp" alt="" /></span><span class="sb-doodle">${DOODLE}</span>${CLOVER_PRESSED}<span class="sb-farmer nb-sticker"><img src="splash/farmer_front.webp" alt="" /></span>${HOOVES}`;
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
const starStr = (n: number, of = 3) => '★'.repeat(n) + '☆'.repeat(Math.max(0, of - n));
const listNames = (names: string[]) =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;

const PRIZE = { 3: '1st', 2: '2nd', 1: '3rd' } as const;
/** County-fair rosette: 3 stars = blue 1st prize, 2 = red 2nd, 1 = white 3rd. */
const rosette = (stars: number, size: 'big' | 'small' | 'tiny' = 'big') => {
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
  cardboard: { name: 'cardboard grass', rule: 'The farmer painted some fake grass. Flat grass on a little stand hides nobody.' },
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
/** Set once the player has seen the rules card before their first stage. */
const HOWTO_KEY = 'mq:howto';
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
/** Stop the stopwatch on the winning move, so the escape animation isn't timed. */
const stopClock = () => {
  if (runStart !== null && runEnd === null) runEnd = performance.now();
  updateHud();
};
/** Tonight's result, sent on the winning move (the server's stopwatch stops then too); the win card waits for it. */
let pendingComplete: { stage: number; res: ReturnType<typeof postStageComplete> } | null = null;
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
  if (!menu.classList.contains('hidden') && menu.classList.contains('home')) return layoutHome();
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
  $('hud-par').innerHTML = `par ${pars[stageIdx] ?? '?'}${
    stage.hasBell ? `<span class="hud-bell${stage.bellTaken ? ' got' : ''}" aria-label="${stage.bellTaken ? 'Golden bell taken' : 'Golden bell on this stage'}">${BELL_ICON}</span>` : ''
  }`;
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

/** This post's night is over (an old night's post): it plays for its own leaderboard only. */
const isPast = () => init.day < init.today;
/** "Tonight's", or "Night 3's" on an old night's post. */
const nightsOwn = () => (isPast() ? `Night ${init.day}'s` : "Tonight's");

function dateLabel(): string {
  return new Date(nightDateMs(init.day)).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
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
        { demo: true, intro, place: scenePlace(init.place), bessie: bessieLook(skinNow()), style: styleNow() }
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
      const bell = l.bell
        ? `<span class="hs-bell${r?.bell ? ' got' : ''}" title="${r?.bell ? 'Golden cowbell: taken home' : 'Golden cowbell hidden here'}">${BELL_ICON}</span>`
        : '';
      return `<li class="home-stage ${state}">
        <span class="hs-n">${i + 1}</span>
        <span class="hs-name">${esc(l.name)}${isBig(l) ? ' <i class="hs-big">big</i>' : ''}</span>
        <span class="hs-stars" aria-label="${r ? `${r.stars} of 3 stars` : 'not played'}">${r ? starStr(r.stars) : '☆☆☆'}${bell}</span>
      </li>`;
    })
    .join('');
  // Short status notes under the date (signed-in players only have any).
  const status: string[] = [];
  const { current, missed } = init.streak;
  if (isPast()) status.push(`<span>This night is over, but its leaderboard is open. Clover and bells are on tonight's post.</span>`);
  else if (current > 0 && missed === 0) status.push(`<span>${current} nights in a row</span>`);
  else if (current > 0 && init.bells >= missed) status.push(`<span>${current}-night streak safe: ${missed === 1 ? 'a bell covers' : 'bells cover'} the gap</span>`);
  else if (current > 0) status.push(`<span class="at-risk">${current}-night streak at risk: take tonight's golden bell</span>`);
  if (init.bells > 0) status.push(`<span class="bells">${BELL_ICON}${init.bells}</span>`);
  if (init.herd.today > 0 && !isPast()) status.push(`<span>${init.herd.today.toLocaleString()} cows freed tonight</span>`);
  const label = allDone ? 'Play again' : firstOpen > 0 ? `Continue: stage ${firstOpen + 1}` : 'Start sneaking';
  const place = scenePlace(init.place);
  const shopDot = canBuySomething() ? '<i class="chip-dot" aria-hidden="true"></i>' : '';
  const shopIcon = (id: string) => `<button class="home-icon" id="${id}" aria-label="Shop">${CLOVER_ICON}<span>Shop</span>${shopDot}</button>`;
  const sceneIcon = (id: string) =>
    `<button class="home-icon sc-${place}" id="${id}" aria-label="Scene: ${esc(PLACE_LABELS[place])}. Change it"><span class="sc-sw" aria-hidden="true"></span><span>${esc(PLACE_LABELS[place])}</span></button>`;
  menu.classList.add('home');
  menu.innerHTML = `
    <div class="home-shade" aria-hidden="true"></div>
    <header class="home-top">
      <h1 class="logo" aria-label="Moo-ve Quietly"><span>Moo-ve</span><span>Quietly</span></h1>
      <p class="home-night">Night ${init.day} · ${esc(dateLabel())}</p>
      ${status.length ? `<p class="home-status">${status.join('')}</p>` : ''}
    </header>
    <section class="home-bottom" aria-label="Tonight's farm">
      <div class="home-caption">
      <p class="home-mission">${esc(listNames(friends))} ${friends.length > 1 ? 'are' : 'is'} locked up. <b>Get ${friends.length > 1 ? 'them' : 'her'} out. Quietly.</b></p>
      ${
        tonightsTwist
          ? `<p class="home-note">${nightsOwn()} twist: <b>${esc(tonightsTwist.name)}</b>. ${esc(tonightsTwist.rule)}</p>`
          : `<p class="home-note plans">The farmer's plans for tomorrow: <b>${esc(init.excuse)}</b>. Not on our watch.</p>`
      }
      </div>
      <ol class="home-stages">${stages}</ol>
      <div class="home-go">
        ${shopIcon('shop-btn')}
        <button class="btn primary big" id="go">${esc(label)}</button>
        ${sceneIcon('scene-btn')}
      </div>
      <p class="home-links">
        ${isPast() && init.tonightUrl ? `<button class="home-link" id="tonight">Play tonight: Night ${init.today}</button>` : ''}
        ${allDone ? `<button class="home-link" id="results">See ${isPast() ? "this night's" : "tonight's"} results</button>` : ''}
        <button class="home-link home-howto-link" id="howto">How to play</button>
        <button class="home-link home-farms-link" id="farms">Player farms · build your own</button>
        ${offline ? "<span class=\"home-off\">Playing offline: scores won't be saved.</span>" : ''}
      </p>
    </section>
    <nav class="home-corner left" aria-label="Shop and scene">${shopIcon('shop-btn-c')}${sceneIcon('scene-btn-c')}</nav>
    <nav class="home-corner right" aria-label="How to play and player farms">
      <button class="home-icon" id="howto-c" aria-label="How to play">${HELP_ICON}<span>Rules</span></button>
      <button class="home-icon" id="farms-c" aria-label="Player farms and the farm builder">${HAMMER_ICON}<span>Farms</span></button>
    </nav>`;
  menu.classList.remove('hidden');
  menu.querySelector<HTMLButtonElement>('#go')?.focus({ preventScroll: true });
  on(menu, '#go', () => {
    // A brand-new player sees the three rules in pictures first (once).
    if (next === 0 && onboarding() && storage.get(HOWTO_KEY) !== '1') {
      showHowto(true, () => {
        storage.set(HOWTO_KEY, '1');
        startStage(next);
      });
    } else startStage(next);
  });
  for (const id of ['#howto', '#howto-c']) on(menu, id, () => showHowto(false, home));
  on(menu, '#results', () => void showDayCard());
  on(menu, '#tonight', () => {
    if (init.tonightUrl) void goTo(init.tonightUrl);
  });
  for (const id of ['#shop-btn', '#shop-btn-c']) on(menu, id, openShop);
  for (const id of ['#scene-btn', '#scene-btn-c']) on(menu, id, () => showScenePicker(init.place));
  for (const id of ['#farms', '#farms-c']) on(menu, id, showFarmsCard);
  if (topFarmsList === null && !offline) void loadTopFarms();
  showBackdrop(next, firstMenu);
  firstMenu = false;
  updateSafeArea();
  // Re-measure once the entrance animation and the display font have settled.
  window.setTimeout(updateSafeArea, 750);
  void document.fonts?.ready.then(updateSafeArea);
}

const HAMMER_ICON =
  '<svg class="mk-ico" viewBox="0 0 12 12" aria-hidden="true"><rect x="5.2" y="4" width="1.6" height="7.5" rx="0.5" fill="#a0703f"/><rect x="2" y="1.2" width="8" height="3.2" rx="0.6" fill="#8d939b" stroke="#5c6168" stroke-width="0.5"/></svg>';

/** A little wooden sign with a question mark (the "Rules" corner button). */
const HELP_ICON =
  '<svg class="mk-ico" viewBox="0 0 12 12" aria-hidden="true"><rect x="5.3" y="8.5" width="1.4" height="3.3" fill="#7a5634"/><rect x="0.8" y="0.8" width="10.4" height="8" rx="0.7" fill="#a0703f" stroke="#5c3d1f" stroke-width="0.6"/><text x="6" y="7.4" text-anchor="middle" font-family="Ultra, Georgia, serif" font-size="7.2" fill="#f3e6c8">?</text></svg>';

// The three rules as little blocky pictures (same pixel style as the bell): a friend walking out of her
// pen, the farmer's solid and striped light, the open gate with the trail out.
const HT_PEN = `<svg class="ht-ico" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
  <g fill="#8a5a2b"><rect x="0" y="4" width="1" height="10"/><rect x="3" y="4" width="1" height="10"/><rect x="0" y="6" width="4" height="1"/><rect x="0" y="10" width="4" height="1"/></g>
  <g fill="#b07a3e"><rect x="4" y="3" width="1" height="5"/><rect x="5" y="4" width="2" height="1"/><rect x="5" y="6" width="2" height="1"/></g>
  <g stroke="#2b2117" stroke-width="0.5"><rect x="6" y="7" width="7" height="4" fill="#f6f1e6"/><rect x="12" y="5" width="3" height="4" fill="#f6f1e6"/><rect x="14" y="7" width="2" height="2" fill="#e9a7a0"/>
  <rect x="6.5" y="11" width="1" height="3" fill="#f6f1e6"/><rect x="11" y="11" width="1" height="3" fill="#f6f1e6"/></g>
  <rect x="8" y="7" width="3" height="2" fill="#2b2117"/><rect x="12" y="4" width="1" height="1" fill="#2b2117"/><rect x="13" y="6" width="1" height="1" fill="#2b2117"/>
  <g fill="#c9a46a"><rect x="0" y="14" width="16" height="1"/></g>
</svg>`;
const HT_LIGHT = `<svg class="ht-ico" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
  <defs><pattern id="ht-stripe" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="1" height="2" fill="#f6b94a"/></pattern></defs>
  <rect x="5" y="5" width="5" height="5" fill="#f6b94a" stroke="#9a6516" stroke-width="0.5"/>
  <rect x="10.5" y="5" width="5" height="5" fill="url(#ht-stripe)" stroke="#9a6516" stroke-width="0.5"/>
  <rect x="1" y="2" width="3" height="1" fill="#4b321e"/><rect x="1.5" y="1" width="2" height="1" fill="#4b321e"/>
  <rect x="1.5" y="3" width="2" height="2" fill="#e3b58c"/><rect x="1" y="5" width="3" height="5" fill="#3d6fa8"/>
  <rect x="1" y="10" width="1" height="3" fill="#4b321e"/><rect x="3" y="10" width="1" height="3" fill="#4b321e"/>
  <rect x="4" y="6" width="1" height="2" fill="#f6b94a" stroke="#9a6516" stroke-width="0.4"/>
  <g fill="#4f9a52"><rect x="6" y="12" width="1" height="3"/><rect x="7.5" y="11" width="1" height="4"/><rect x="9" y="12.5" width="1" height="2.5"/><rect x="11" y="11.5" width="1" height="3.5"/><rect x="12.5" y="12.5" width="1" height="2.5"/><rect x="14" y="11" width="1" height="4"/></g>
</svg>`;
const HT_GATE = `<svg class="ht-ico" viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges">
  <rect x="5.5" y="0" width="5" height="16" fill="#c9a46a"/>
  <g fill="#8a5a2b"><rect x="0" y="6" width="5" height="1"/><rect x="0" y="9" width="5" height="1"/><rect x="1" y="5" width="1" height="6"/><rect x="11" y="6" width="5" height="1"/><rect x="11" y="9" width="5" height="1"/><rect x="14" y="5" width="1" height="6"/></g>
  <g fill="#5c3d1f"><rect x="4" y="3.5" width="1.5" height="8"/><rect x="10.5" y="3.5" width="1.5" height="8"/></g>
  <path d="M12 3.5 15.5 7v1.4L12 4.9Z M12 6.5 15.5 10v1.4L12 7.9Z M14.6 6.1h0.9v5.3h-0.9Z" fill="#e0b070" shape-rendering="auto"/>
  <g fill="#7a5634"><rect x="6.5" y="12.5" width="1" height="1.5"/><rect x="8.5" y="12.5" width="1" height="1.5"/><rect x="6.5" y="7.5" width="1" height="1.5"/><rect x="8.5" y="7.5" width="1" height="1.5"/><rect x="6.5" y="2.5" width="1" height="1.5"/><rect x="8.5" y="2.5" width="1" height="1.5"/></g>
</svg>`;

/** A crescent moon: one night. */
const MOON_ICON =
  '<svg class="mk-ico" viewBox="0 0 12 12" aria-hidden="true"><path d="M8 1.1A5 5 0 1 0 10.9 8.3 4 4 0 0 1 8 1.1Z" fill="#f3e3a0" stroke="#8a6a1e" stroke-width="0.7" stroke-linejoin="round"/></svg>';
/** A tiny pair of goat horns: the twists (the Goat is the first one most players meet). */
const TWIST_ICON =
  '<svg class="mk-ico" viewBox="0 0 12 12" aria-hidden="true"><path d="M5 7C3 6 1.5 4 2 1.5 3 3 4.2 4 5.6 5.4M7 7c2-1 3.5-3 3-5.5C9 3 7.8 4 6.4 5.4" fill="none" stroke="#8d7b62" stroke-width="1.5" stroke-linecap="round"/><rect x="4" y="6.4" width="4" height="4.6" rx="1.4" fill="#e9e1cf" stroke="#5d4b36" stroke-width="0.6"/></svg>';

/** The three rules: shown before a new player's first stage, and any time from "How to play". */
function showHowto(first: boolean, done: () => void) {
  unlockAudio();
  if (!first) sfx.tap();
  const extras = first
    ? ''
    : `<ul class="howto-more">
        <li><span class="hm-ico">${MOON_ICON}</span><p><b>Every night:</b> three new stages, the same for everyone. Finish at or under par for three stars.</p></li>
        <li><span class="hm-ico">${BELL_ICON}</span><p><b>Golden cowbell:</b> hidden on one stage. Take it and still get out. Bells cover a night you miss, so your streak lives on.</p></li>
        <li><span class="hm-ico">${CLOVER_ICON}</span><p><b>Clover:</b> earned for every stage you clear. Spend it in the Shop on styles for Bessie.</p></li>
        <li><span class="hm-ico">${TWIST_ICON}</span><p><b>Twists:</b> most nights change one rule (it's on the menu). Sundays end on the Big Farm.</p></li>
        <li><span class="hm-ico">${HAMMER_ICON}</span><p><b>Player farms:</b> build your own farm and challenge everyone else.</p></li>
      </ul>`;
  showCard(
    `<div class="howto-card">
      <h2>${first ? 'Tonight’s job' : 'How to play'}</h2>
      <ol class="howto">
        <li>${HT_PEN}<p><b>Free your friends</b>Walk into a pen. She follows you.</p></li>
        <li>${HT_LIGHT}<p><b>Stay out of the light</b>Solid: where he looks now. Striped: where he looks next. ${esc(HIDE_NAME[placeNow()])} hides you.</p></li>
        <li>${HT_GATE}<p><b>Then out the gate</b>It opens once everyone is out.</p></li>
      </ol>
      <p class="fine howto-fine">Every time you move, he moves. Caught? Undo is free.</p>
      ${extras}
      <button class="btn primary big" id="howto-go">${first ? 'Let’s go' : 'Got it'}</button>
    </div>`,
    (root) => {
      // big screens: one wide card, the three rules side by side (no scrolling)
      root.classList.add('wide', 'howto-wide');
      if (first) root.classList.add('slim');
      on(root, '#howto-go', done);
    }
  );
}

/** Home menu layout: the farm framed between the title and the menu, with the same small gap on both sides. */
function layoutHome(): void {
  const top = menu.querySelector<HTMLElement>('.home-top');
  const bottom = menu.querySelector<HTMLElement>('.home-bottom');
  const shade = menu.querySelector<HTMLElement>('.home-shade');
  if (!top || !bottom) return;
  top.style.setProperty('--dy', '0px');
  bottom.style.setProperty('--dy', '0px');
  const t = top.getBoundingClientRect().bottom;
  const b = bottom.getBoundingClientRect().top;
  const H = window.innerHeight;
  const W = window.innerWidth;
  const gap = H < 520 ? 14 : 24;
  const farm = world.frameBetween(t, b, gap, W > H ? 28 : 10);
  // A tall screen has more room than the farm can use (it's as wide as it can be): bring the title and the
  // menu in to it instead, and let the spare room become the top and bottom margins.
  const spare = Math.max(0, farm.top - t - gap);
  top.style.setProperty('--dy', `${spare}px`);
  bottom.style.setProperty('--dy', `${-spare}px`);
  if (shade) {
    shade.style.setProperty('--ty', `${(top.getBoundingClientRect().top + t) / 2 + spare}px`);
    shade.style.setProperty('--by', `${(b + bottom.getBoundingClientRect().bottom) / 2 - spare}px`);
  }
  // speech bubbles stay between the title and the menu
  bubbleLayer.style.clipPath = `inset(${Math.round(t + spare)}px 0 ${Math.round(H - (b - spare))}px 0)`;
}

/** Where tonight happens (looks only): Farm, Desert, Ocean or Moon. */
function showScenePicker(tonight: Place) {
  unlockAudio();
  sfx.tap();
  showCard(
    `<div class="scene-card">
      <h2>Where tonight?</h2>
      <p class="fine">Looks only: same stages and the same leaderboard for everyone.</p>
      ${scenePickHtml(tonight)}
      <button class="btn ghost" id="scene-done">Done</button>
    </div>`,
    (root) => {
      mountScenePick(root);
      on(root, '#scene-done', home);
    }
  );
}

/** Player farms this week, and the way into the farm builder. */
function showFarmsCard() {
  unlockAudio();
  sfx.tap();
  showCard(
    `<div class="farms-card">
      <h2>Player farms</h2>
      <div id="player-farms">${topFarmsHtml() || `<p class="fine">${topFarmsList === null && !offline ? 'Looking for farms…' : 'No player farms this week yet. Build the first one!'}</p>`}</div>
      <button class="btn primary big" id="build">Build your own farm</button>
      <button class="btn ghost" id="farms-done">Back</button>
    </div>`,
    (root) => {
      mountTopFarms(root);
      on(root, '#build', () => {
        hideCard();
        openEditor();
      });
      on(root, '#farms-done', home);
    }
  );
}

// ---------- the golden cowbell (daily bonus) ----------
/** A little blocky bell, the same shape as the 3D one. */
const BELL_ICON =
  '<svg class="bell-ico" viewBox="0 0 12 12" aria-hidden="true"><path d="M5 1h2v1h1v1h1v4h1v2H2V7h1V3h1V2h1z" fill="#f2c230" stroke="#7d5a08" stroke-width="0.9" stroke-linejoin="round"/><path d="M4 4h1v3H4z" fill="#fffbe0"/><rect x="5" y="9.4" width="2" height="1.6" fill="#4a4038"/></svg>';
const bellStage = () => init.levels.findIndex((l) => l.bell !== undefined);
const bellTonight = () => results.some((r) => r?.bell);
/** Bells spent saving the streak on tonight's clear (for the night card). */
let streakSaved = 0;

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
  pendingComplete = null;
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
      onEscape: (moves) => {
        stopClock();
        if (!offline) {
          const timeMs = Math.round(runMs());
          pendingComplete = { stage: i, res: postStageComplete({ day: init.day, stage: i, moves, timeMs, tonight: !isPast() }) };
        }
      },
      onChange: () => updateHud(),
      onBell: (taken) => {
        updateHud();
        if (taken) setHint(results[i]?.bell ? 'Golden bell again. Show-off.' : 'Golden bell! Now get everyone out with it.');
      },
      onReady: () => {
        runStart = performance.now();
        runEnd = null;
        if (!offline) void postStageStart(init.day, i);
      },
    },
    init.excuse,
    { place: scenePlace(init.place), bessie: bessieLook(skinNow()), style: styleNow() }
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
  } else if (def.bell && !results[i]?.bell) {
    const atRisk = init.streak.current > 0 && init.streak.missed > init.bells;
    setHint(
      atRisk
        ? `Tonight's golden cowbell is on this stage. Take it home and it saves your ${init.streak.current}-night streak.`
        : "Tonight's golden cowbell is on this stage. Grab it and still get out, and it's yours."
    );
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
  // At the gate too early: it only opens for the whole herd.
  const row = def.map.findIndex((r) => r.includes('E'));
  const atGate = row >= 0 && t.state.b[0] === row && t.state.b[1] === (def.map[row] ?? '').indexOf('E');
  if (atGate && allFreed) return setHint(null); // out: the getaway plays with nothing in the way
  if (atGate && !allFreed) {
    const left = def.friends.filter((_, i) => !t.state.freed[i]);
    return setHint(`${listNames(left)} ${left.length > 1 ? 'are' : 'is'} still locked up. The gate opens when everyone is out.`);
  }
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
    if (t.inGrass) return hintOnce('grass', `${HIDE_NAME[placeNow()]} hides you, even in the light.`);
  }
}

/** Where we are right now (the place being played, or shown behind the menu). */
const placeNow = (): Place => solo?.place ?? scenePlace(init.place);
/** What hides you, in each place. */
const HIDE_NAME: Record<Place, string> = { farm: 'Tall grass', desert: 'Sagebrush', moon: 'Moon moss', sea: 'Seaweed' };

/** What the farmer wrote on a night you ran the par route: nothing happened, as far as he knows. */
const SLEPT_THROUGH: Record<Place, readonly string[]> = {
  farm: [
    'Saw nothing. Slept great.',
    'Quiet night. Counted zero cows. Lovely.',
    'Gate was open this morning. Probably the wind.',
    'Heard a bell around midnight. Must have dreamed it.',
  ],
  desert: [
    'Saw nothing. Only tumbleweeds.',
    'Quiet night in town. Counted zero cattle. Lovely.',
    'Gate was open this morning. Probably the wind. There is a lot of wind out here.',
    'Heard a bell around midnight. Thought it was the saloon.',
  ],
  moon: [
    'Saw nothing. Space is very quiet.',
    'Counted zero cows. Counted a lot of stars.',
    'Hoofprints by the gate this morning. Must be mine. Wait.',
    'Heard a bell around midnight. In a vacuum. Impossible.',
  ],
  sea: [
    'Saw nothing. Just waves.',
    'Calm tide. Counted zero cows. Lovely.',
    'Gate was open this morning. Probably a crab.',
    'Heard a bell around midnight. Probably a buoy.',
  ],
};
const sleptThrough = (n: number): string => {
  const lines = SLEPT_THROUGH[placeNow()];
  return lines[n % lines.length] ?? 'Saw nothing. Slept great.';
};
/** How he found the cow, in each place's words (the rest of LOG_FOUND is the same everywhere). */
const PLACE_FOUND: Record<Place, Partial<Record<'farmer' | 'follower' | 'dog', readonly string[]>>> = {
  farm: {},
  desert: {
    farmer: ['Spotted a cow in my lantern light, bold as a bandit.', 'Cow on Main Street. At night. On tiptoe.'],
    follower: ['Saw a whole cattle drive sneaking past the saloon.', 'Counted the cattle twice. Got a different number.'],
    dog: ['Rex barked at a cactus. It was a cow.', 'Rex found a cow behind the saloon. Good boy, Rex.'],
  },
  moon: {
    farmer: ['Spotted a cow from my saucer. On the Moon.', 'Cow on the moon dust. Leaving hoofprints. Bold.'],
    follower: ['Saw a whole line of cows hopping in low gravity.', 'Counted the space cows twice. Got a different number.'],
    dog: ['Rex barked at the moon moss. It was a cow.', 'Rex found a cow. In space. Good boy, Rex.'],
  },
  sea: {
    farmer: ['Spotted a cow swimming past my boat.', 'Cow in the water. At night. Doing the backstroke.'],
    follower: ['Saw a whole line of cows swimming in a row, like ducks.', 'Counted the swimming cows twice. Got a different number.'],
    dog: ['Rex barked at the seaweed. It was a cow.', 'Rex swam after a cow. Good boy, Rex.'],
  },
};

/** The farmer's log is two parts: how the cow got found, then what he saw her do (the gag that played). */
const LOG_FOUND = {
  farmer: ['Spotted a cow in my lantern light.', 'Cow on the path. At night. On tiptoe.'],
  follower: ['Saw a whole line of cows. The one at the back was not even hiding.', 'Counted the cows twice. Got a different number.'],
  dog: ['Rex barked at the hay. It was a cow.', 'Rex found a cow. Good boy, Rex.'],
  bump: ['Walked straight into a cow. We both said sorry.', 'Bumped into a cow in the dark. She said moo. I said moo back.'],
  sleeper: ['Rex was having a lovely nap. Then a cow stopped right next to his nose.', 'Rex woke up grumpy and barked at a cow.'],
  sneeze: ["Heard a sneeze by the hay. Cows don't sneeze. Do they?", 'Somebody sneezed. I said bless you. Then I saw the cow.'],
  goat: ['The goat yelled and pointed at a cow. Extra oats for him.', 'A hay bale bleated at me. Behind it: a cow.'],
  cardboard: [
    'A cow hid behind my cardboard grass. I painted it myself. Took all week.',
    'My fake grass caught a cow! Nobody believed in my art. Who is laughing now.',
  ],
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
  const found = c.fake
    ? LOG_FOUND.cardboard
    : c.goat
    ? LOG_FOUND.goat
    : c.by === 'dog'
      ? (PLACE_FOUND[placeNow()].dog ?? LOG_FOUND.dog)
      : c.by === 'bump'
        ? LOG_FOUND.bump
        : c.by === 'sleeper'
          ? LOG_FOUND.sleeper
          : c.by === 'sneeze'
            ? LOG_FOUND.sneeze
            : c.cow > 0
              ? (PLACE_FOUND[placeNow()].follower ?? LOG_FOUND.follower)
              : (PLACE_FOUND[placeNow()].farmer ?? LOG_FOUND.farmer);
  const gag = stage?.caughtGag ?? null;
  const saw = gag ? LOG_GAG[gag] : LOG_PLAIN;
  const moves = stage?.moveCount ?? 0;
  const entry = `${found[moves % found.length] ?? found[0] ?? ''} ${saw[(moves >> 1) % saw.length] ?? saw[0] ?? ''}`;
  const minutes = String(10 + ((moves * 3) % 50)).padStart(2, '0');
  hintOnce('caught', 'Caught is fine. Undo is free, as often as you like.');
  // The rubber stamp the farmer slams on his photo: what got you, in two words at most.
  const stamp = c.fake
    ? 'Cardboard'
    : c.goat
      ? 'Goat!'
      : c.by === 'dog'
        ? 'Sniffed out'
        : c.by === 'bump'
          ? 'Bumped'
          : c.by === 'sleeper'
            ? 'Woke him'
            : c.by === 'sneeze'
              ? 'Heard'
              : 'Spotted';
  const aside = c.fake
    ? 'That grass was cardboard. Real grass is a bushy clump; fake grass is flat and stands on a stick.'
    : c.goat
      ? 'The Goat got you. Hay with horns is not hay, and bales next to him get eaten.'
      : c.by === 'sleeper'
        ? 'The dotted tiles wake the dog. Walk past them, never stop on them.'
        : c.by === 'sneeze'
          ? 'The pink rings show her earshot the turn before she sneezes.'
          : c.cow === 0
            ? 'Bessie got spotted.'
            : 'Someone in your line got spotted. The whole herd has to stay hidden.';
  const wire = (root: HTMLElement) => {
    on(root, '#undo', () => {
      hideCard();
      stage?.undo();
    });
    on(root, '#restart', () => {
      hideCard();
      stage?.restart();
    });
  };
  if (CAUGHT_V2) {
    showCard(
      `
    <div class="nb-cover" aria-hidden="true"><div class="nb-front cover-scrapbook">${COVER_ART}</div><div class="nb-back"></div></div>
    <div class="caught spread">
      <div class="log-left">${
        photo
          ? `<figure class="evidence"><img src="${photo}" alt="The farmer's photo of the moment you were spotted" /><figcaption>Exhibit A</figcaption><span class="stamp" aria-hidden="true">${esc(stamp)}</span></figure>`
          : ''
      }</div>
      <div class="log-right">
        <p class="log-head">Farmer's log, 11:${minutes} pm</p>
        <h2 class="log-entry">${esc(entry)}</h2>
        <p class="log-aside">${aside}</p>
        <button class="btn primary big" id="undo">Undo last move</button>
        <button class="btn ghost" id="restart">Restart stage</button>
      </div>
    </div>`,
      (root) => {
        root.classList.add('nb-v2');
        wire(root);
        // the cover flapping open (laptops only: phones get the single page)
        if (window.matchMedia('(min-width: 760px) and (orientation: landscape)').matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
          window.setTimeout(() => sfx.flip(), 330);
      },
      'notebook'
    );
    return;
  }
  showCard(
    `
    <div class="caught">
      <p class="log-head">Farmer's log, 11:${minutes} pm</p>
      <h2 class="log-entry">${esc(entry)}</h2>
      ${photo ? `<figure class="evidence"><img src="${photo}" alt="The farmer's photo of the moment you were spotted" /><figcaption>Exhibit A</figcaption></figure>` : ''}
      <p class="log-aside">${
        c.fake
          ? 'That grass was cardboard. Real grass is a bushy clump; fake grass is flat and stands on a stick.'
          : c.goat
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
  stopClock();
  const timeMs = Math.round(runMs());
  updateHud();
  const par = pars[stageIdx] ?? moves.length;
  const n = stage.moveCount;
  const stars = starsFor(n, par);
  const prev = results[stageIdx];
  const bestMoves = prev && prev.moves <= n ? prev : { moves: n, stars };
  const prevTime = prev?.timeMs ?? null;
  const newRecord = prevTime === null || timeMs < prevTime;
  const bell = stage.bellTaken;
  const hadBell = prev?.bell ?? false;
  const best: StageProgress = { ...bestMoves, timeMs: newRecord ? timeMs : prevTime, bell: hadBell || bell };
  results[stageIdx] = best;
  if (stageIdx === 0) storage.set(ONBOARD_KEY, '1');
  setHint(null);
  const isLast = stageIdx >= init.levels.length - 1;
  const nextLabel = isLast ? `${nightsOwn()} results` : `Next: ${init.levels[stageIdx + 1]?.name ?? 'stage'}`;
  showCard(
    `
    <div class="clear">
      ${rosette(stars)}
      <h2>${esc(def.name)}</h2>
      <p class="time-big" aria-label="Time">${formatTime(timeMs)}</p>
      <p class="stat">${n} moves, par ${par}</p>
      ${
        bell
          ? `<p class="bell-won">${BELL_ICON}<b>${hadBell ? 'Golden bell, again.' : 'Golden cowbell, taken home!'}</b></p>`
          : def.bell && !hadBell
            ? `<p class="bell-miss">${BELL_ICON}The golden bell is still out there.</p>`
            : ''
      }
      ${stars >= 3 && !bell ? `<p class="log-quip"><span>Farmer's log</span>${esc(sleptThrough(n + stageIdx))}</p>` : ''}
      <p class="clover-gain" id="clover-gain"></p>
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
      <button class="btn ghost" id="retry">${def.bell && !hadBell && !bell ? 'Go back for the bell' : stars < 3 ? 'Try for the blue ribbon' : 'Try for a faster time'}</button>
    </div>`,
    (root) => {
      on(root, '#next', () => (isLast ? void showDayCard() : startStage(stageIdx + 1)));
      on(root, '#retry', () => startStage(stageIdx));
    }
  );

  if (offline) return;
  const sent = pendingComplete?.stage === stageIdx ? pendingComplete.res : null;
  pendingComplete = null;
  const res = await (sent ?? postStageComplete({ day: init.day, stage: stageIdx, moves, timeMs, tonight: !isPast() }));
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
  init.bells = d.bells;
  const before = init.bellsTaken;
  init.bellsTaken = d.bellsTaken;
  const fresh = SKINS.filter((k) => k.bells > before && k.bells <= d.bellsTaken);
  if (fresh.length) void toast(`New coat for Bessie: ${fresh.map((k) => k.name).join(', ')}. Pick it on the menu.`);
  init.clover = d.clover;
  const gainEl = document.getElementById('clover-gain');
  if (gainEl && d.cloverGained > 0) gainEl.innerHTML = `${CLOVER_ICON}<b>+${d.cloverGained} clover</b>`;
  if (d.streak.saved > 0) {
    streakSaved = d.streak.saved;
    sfx.bell();
    void toast(`Ding! ${d.streak.saved === 1 ? 'A golden bell' : `${d.streak.saved} golden bells`} saved your ${d.streak.current}-night streak.`);
  }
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
    // Each player's three rosettes (one per stage) next to their time.
    const ribs = (stars: number[]) =>
      `<span class="rb">${stars.map((s) => (s > 0 ? rosette(s, 'tiny') : '<span class="rosette empty tiny"></span>')).join('')}</span>`;
    const rows = lb
      ? lb.top
          .map(
            (e) =>
              `<li class="${lb.me && e.rank === lb.me.rank ? 'me' : ''}"><span class="rk">${e.rank}</span><span class="nm">${esc(
                e.username
              )}</span>${ribs(e.stars)}<span class="mv">${formatTime(e.timeMs)}</span></li>`
          )
          .join('')
      : '';
    const meRow =
      lb && lb.me && lb.me.rank > lb.top.length
        ? `<li class="me gap"><span class="rk">${lb.me.rank}</span><span class="nm">you</span>${ribs(lb.me.stars)}<span class="mv">${formatTime(lb.me.timeMs)}</span></li>`
        : '';
    const rank = lb?.me?.rank ?? lastRank;
    return `
    <div class="day">
      <div class="day-main">
      <div class="day-mark">${MOON_MARK}</div>
      <h2>Night ${init.day}: the herd is free</h2>
      <div class="day-score">
      <div class="ribbon-row">${results.map((r) => (r ? rosette(r.stars, 'small') : '<span class="rosette empty small"></span>')).join('')}</div>
      ${totalTime !== null ? `<p class="time-big">${formatTime(totalTime)}</p>` : ''}
      </div>
      <p class="chalk-sum">${totalTime !== null ? 'Total time' : 'Night cleared'}${rank ? `, <b>#${rank}</b>${lb ? ` of ${lb.players}` : ''}${isPast() ? '' : ' tonight'}` : ''}${init.streak.current > 1 && !isPast() ? `, <b>${init.streak.current}</b> nights in a row` : ''}.${totalStars === 9 ? ' Three blue ribbons.' : ''}</p>
      ${
        streakSaved > 0
          ? `<p class="bell-won">${BELL_ICON}<b>${streakSaved === 1 ? 'A golden bell' : `${streakSaved} golden bells`} saved your streak.</b></p>`
          : ''
      }
      ${
        bellTonight()
          ? `<p class="bell-won">${BELL_ICON}<b>Tonight's golden cowbell is yours.</b>${init.bells > 1 ? ` You have ${init.bells}.` : ''}</p>`
          : bellStage() >= 0
            ? `<p class="bell-miss">${BELL_ICON}The golden bell is still on stage ${bellStage() + 1}.</p>`
            : ''
      }
      ${init.herd.today > 0 ? `<p class="herd">Everyone together freed <b>${init.herd.today.toLocaleString()}</b> cows ${isPast() ? 'that night' : 'tonight'}.</p>` : ''}
      </div>
      <div class="day-side">
      <p class="board-head">${nightsOwn()} fastest</p>
      ${rows ? `<ol class="board">${rows}${meRow}</ol>` : offline ? '<p class="fine">Playing offline, so there is no board tonight.</p>' : '<p class="fine">Chalking up the board…</p>'}
      ${
        isPast()
          ? init.tonightUrl
            ? `<button class="btn ghost" id="tonight">Play tonight: Night ${init.today}</button>`
            : `<p class="next">Tonight is Night ${init.today}: it's pinned at the top.</p>`
          : `<p class="next">New farm in <b id="cd">${countdown()}</b></p>`
      }
      </div>
      <div class="day-acts">
      ${
        offline
          ? ''
          : shared
            ? '<p class="shared-note">Your night is in the comments.</p>'
            : '<button class="btn primary big" id="share">Share my night in the comments</button><p class="fine share-help">Posts your stars and move counts, never your route.</p>'
      }
      <button class="btn ${offline || shared ? 'primary big' : 'ghost'}" id="again">Back to the farm</button>
      </div>
    </div>`;
  };
  let latest: LeaderboardResponse | null = null;
  const mount = (root: HTMLElement) => {
    root.classList.add('wide', 'day-wide'); // big screens: your night on the left, tonight's board on the right
    on(root, '#again', showStart);
    on(root, '#tonight', () => {
      if (init.tonightUrl) void goTo(init.tonightUrl);
    });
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

function mountTopFarms(root: HTMLElement = menu) {
  for (const b of root.querySelectorAll<HTMLButtonElement>('.pf')) {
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
  if (slot) {
    slot.innerHTML = topFarmsHtml() || '<p class="fine">No player farms this week yet. Build the first one!</p>';
    mountTopFarms(slot);
  }
}

/** Menu of a player-farm post: whose farm, who's locked up, the farm's own board. */
function showFarmMenu(fp: FarmPlay) {
  solo = null;
  hideCard();
  setPlayUi(false);
  setHint(null);
  const f = fp.farm;
  menu.classList.remove('home');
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
      ${lookRowHtml(f.place)}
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
    { demo: true, intro: firstMenu, place: scenePlace(f.place), bessie: bessieLook(skinNow()), style: styleNow() }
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
      onEscape: stopClock,
      onChange: () => updateHud(),
      onReady: () => {
        runStart = performance.now();
        runEnd = null;
      },
    },
    init.excuse,
    { place: s.place, bessie: bessieLook(skinNow()), style: styleNow() }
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
  stopClock();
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

function mountScenePick(root: HTMLElement = menu) {
  on(root, '#coat', openShop);
  for (const b of root.querySelectorAll<HTMLButtonElement>('.scene-chip[data-scene]')) {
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

// ---------- Bessie's wardrobe: coats (golden bells) and styles (the clover shop) ----------
// Both are looks only, and what she wears is remembered on this device. Coats unlock with golden bells
// ever taken (spending bells on the streak never takes one away); styles are bought with clover, which
// the server pays out for playing (CLOVER in shared/shop.ts) and checks again on every purchase.
const SKIN_KEY = 'mq:skin';
const STYLE_KEY = 'mq:style';
const savedSkin = storage.get(SKIN_KEY);
const savedStyle = storage.get(STYLE_KEY);
let skinPick: SkinId = isSkinId(savedSkin) ? savedSkin : 'classic';
let stylePick: StyleId | null = isStyleId(savedStyle) ? savedStyle : null;
/** The shop opens on the catalogue (styles); coats are the second tab. */
let wardrobeTab: 'coats' | 'styles' = 'styles';
/** What the try-on preview shows: tapping an item tries it on here, the button below makes it real. */
let tryCoat: SkinId = 'classic';
let tryStyle: StyleId | null = null;
let buying = false;

/** Offline (local preview) everything is open, so every coat and style can be tried on. */
const skinOpen = (k: Skin) => offline || init.bellsTaken >= k.bells;
const ownsStyle = (id: StyleId) => offline || init.clover.owned.includes(id);
/** The coat Bessie wears: the pick, if it's (still) unlocked. */
const skinNow = (): SkinId => (skinOpen(skinById(skinPick)) ? skinPick : 'classic');
/** The style Bessie wears, if she owns it. */
const styleNow = (): StyleId | null => (stylePick && ownsStyle(stylePick) ? stylePick : null);
/** Something new is affordable: the Bessie chip gets a little dot. */
const canBuySomething = () => !offline && STYLES.some((k) => !ownsStyle(k.id) && init.clover.balance >= k.price);

const CLOVER_ICON =
  '<svg class="clover-ico" viewBox="0 0 12 12" aria-hidden="true"><path d="M6.2 6.4 9 11.2" stroke="#2f6a27" stroke-width="1.3" stroke-linecap="round"/><g fill="#5bb04a" stroke="#2f6a27" stroke-width="0.8"><circle cx="4" cy="3.8" r="2.3"/><circle cx="8.2" cy="3.8" r="2.3"/><circle cx="4" cy="7.6" r="2.3"/><circle cx="8.2" cy="7.6" r="2.3"/></g><circle cx="6.1" cy="5.7" r="1" fill="#8fd36f"/></svg>';

const coatSwatch = (k: Skin) =>
  `<span class="coat-sw" aria-hidden="true" style="--b:${css(k.body)};--s:${css(k.spots ?? k.body)};--n:${css(k.snout)}"></span>`;

/** Tiny pixel drawings of each style (12x12), for the shop tiles. */
const STYLE_ICON: Record<StyleId, string> = {
  strawhat: '<rect x="0.5" y="7" width="11" height="1.6" fill="#e8c66a" stroke="#8a6a2a" stroke-width="0.5"/><rect x="3" y="3.5" width="6" height="3.6" fill="#e8c66a" stroke="#8a6a2a" stroke-width="0.5"/><rect x="3" y="5.6" width="6" height="1.2" fill="#b8352c"/>',
  flowers: '<rect x="1" y="6.5" width="10" height="1.6" fill="#4f9a3f"/><circle cx="2.6" cy="5.6" r="1.4" fill="#f08fb0"/><circle cx="6" cy="5.1" r="1.4" fill="#f6d24a"/><circle cx="9.4" cy="5.6" r="1.4" fill="#fbf6ea" stroke="#c9c1b0" stroke-width="0.4"/>',
  shades: '<rect x="0.8" y="4.5" width="4.4" height="3.2" rx="0.8" fill="#2c3442" stroke="#d8323f" stroke-width="0.8"/><rect x="6.8" y="4.5" width="4.4" height="3.2" rx="0.8" fill="#2c3442" stroke="#d8323f" stroke-width="0.8"/><rect x="5.2" y="4.8" width="1.6" height="0.9" fill="#d8323f"/><rect x="1.5" y="5" width="1" height="0.8" fill="#dfe9f7"/>',
  boppers: '<path d="M2 10 Q6 6.5 10 10" fill="none" stroke="#9aa1aa" stroke-width="1"/><path d="M4 8.2 3 3.6M8 8.2 9 3.6" stroke="#9aa1aa" stroke-width="0.8"/><circle cx="3" cy="2.8" r="1.6" fill="#7bf06b" stroke="#3fae36" stroke-width="0.5"/><circle cx="9" cy="2.8" r="1.6" fill="#7bf06b" stroke="#3fae36" stroke-width="0.5"/>',
  snorkel: '<rect x="0.8" y="5" width="7.6" height="3.4" rx="0.8" fill="#2f7fd0"/><rect x="1.8" y="5.8" width="5.6" height="1.8" fill="#a9dcf2"/><rect x="9.2" y="1" width="1.4" height="8.4" rx="0.6" fill="#f2a531"/><rect x="7.8" y="8.4" width="2.8" height="1.2" fill="#f2a531"/>',
  crown: '<path d="M1.5 9.5V4l2.5 2.5L6 2.5l2 4L10.5 4v5.5z" fill="#f2c230" stroke="#b8860b" stroke-width="0.6" stroke-linejoin="round"/><circle cx="6" cy="7.6" r="0.9" fill="#d63a4a"/>',
};
const styleIcon = (id: StyleId) => `<svg class="style-ico" viewBox="0 0 12 12" aria-hidden="true">${STYLE_ICON[id]}</svg>`;

/** The scene chips plus a fifth chip, the Shop (Bessie's coats and styles), all in one row. */
function lookRowHtml(tonight: Place): string {
  return `<div class="look-row">${scenePickHtml(tonight)}<button class="scene-chip coat-chip" id="coat" aria-label="Shop: coats and styles for Bessie" title="Shop">${CLOVER_ICON}<span>Shop</span>${
    canBuySomething() ? '<i class="chip-dot" aria-hidden="true"></i>' : ''
  }</button></div>`;
}

const wornMark = '<i class="worn" aria-label="wearing">✓</i>';

function coatTiles(): string {
  return SKINS.map((k) => {
    const open = skinOpen(k);
    return `<button class="coat-tile${k.id === tryCoat ? ' on' : ''}${open ? '' : ' locked'}" data-skin="${k.id}" aria-pressed="${k.id === tryCoat}">
      ${coatSwatch(k)}<b>${esc(k.name)}</b>
      <small>${open ? (k.id === skinNow() ? 'Wearing' : 'Yours') : `${BELL_ICON} ${k.bells}`}</small>
      ${k.id === skinNow() ? wornMark : ''}
    </button>`;
  }).join('');
}

function styleTiles(): string {
  const none = `<button class="coat-tile style-tile${tryStyle === null ? ' on' : ''}" data-style="none" aria-pressed="${tryStyle === null}">
      <span class="style-none" aria-hidden="true"></span><b>Nothing</b><small>Just Bessie</small>${styleNow() === null ? wornMark : ''}
    </button>`;
  return (
    none +
    STYLES.map((k: Style) => {
      const owned = ownsStyle(k.id);
      const afford = init.clover.balance >= k.price;
      return `<button class="coat-tile style-tile${k.id === tryStyle ? ' on' : ''}${!owned && afford ? ' buyable' : ''}${
        !owned && !afford ? ' locked' : ''
      }" data-style="${k.id}" aria-pressed="${k.id === tryStyle}">
        ${styleIcon(k.id)}<b>${esc(k.name)}</b>
        <small>${owned ? (k.id === styleNow() ? 'Wearing' : 'Yours') : `${CLOVER_ICON} ${k.price}`}</small>
        ${k.id === styleNow() ? wornMark : ''}
      </button>`;
    }).join('')
  );
}

/** The line under the preview: what you're looking at, and the one button that makes it yours. */
function tryOnAction(tab: 'coats' | 'styles'): { title: string; blurb: string; button: string } {
  if (tab === 'coats') {
    const k = skinById(tryCoat);
    const open = skinOpen(k);
    const button =
      k.id === skinNow()
        ? '<button class="btn wear-btn" disabled>Wearing</button>'
        : open
          ? '<button class="btn primary wear-btn" id="wear">Wear it</button>'
          : `<button class="btn wear-btn" disabled>${BELL_ICON} Unlocks with ${k.bells} golden ${k.bells === 1 ? 'bell' : 'bells'}</button>`;
    return { title: `${k.name} coat`, blurb: k.blurb, button };
  }
  if (tryStyle === null) {
    const button =
      styleNow() === null
        ? '<button class="btn wear-btn" disabled>Wearing nothing</button>'
        : '<button class="btn primary wear-btn" id="wear">Take it off</button>';
    return { title: 'Nothing', blurb: 'Just Bessie, as nature made her.', button };
  }
  const k = STYLES.find((x) => x.id === tryStyle);
  if (!k) return { title: '', blurb: '', button: '' };
  const owned = ownsStyle(k.id);
  const button =
    k.id === styleNow()
      ? '<button class="btn wear-btn" disabled>Wearing</button>'
      : owned
        ? '<button class="btn primary wear-btn" id="wear">Wear it</button>'
        : init.clover.balance >= k.price
          ? `<button class="btn primary buy-btn wear-btn" id="buy">Buy for ${CLOVER_ICON} ${k.price}</button>`
          : `<button class="btn wear-btn" disabled>Need ${CLOVER_ICON} ${k.price} (you have ${init.clover.balance})</button>`;
  return { title: k.name, blurb: k.blurb, button };
}

function openShop() {
  tryCoat = skinNow();
  tryStyle = styleNow();
  wardrobeTab = 'styles';
  sfx.tap();
  showWardrobe();
}

function showWardrobe(tab: 'coats' | 'styles' = wardrobeTab) {
  unlockAudio();
  wardrobeTab = tab;
  const coats = tab === 'coats';
  const act = tryOnAction(tab);
  const note = coats
    ? `Coats unlock with golden cowbells${offline ? ' (all open while playing offline)' : `. You've taken ${init.bellsTaken}`}.`
    : offline
      ? 'Playing offline: everything is open to try. On Reddit, clover buys these.'
      : `Earn clover each night: clear a stage +${CLOVER.clear}, 3 stars +${CLOVER.threeStars}, golden bell +${CLOVER.bell}.`;
  showCard(
    `<div class="wardrobe">
      <div class="wardrobe-head">
        <h2>Shop</h2>
        ${offline ? '' : `<span class="clover-bal" aria-label="${init.clover.balance} clover">${CLOVER_ICON}${init.clover.balance}</span>`}
      </div>
      <div class="ward-body">
      <div class="try-on">
        <div class="try-on-stage" id="try-on-stage"></div>
        <div class="try-on-info">
          <b>${esc(act.title)}</b>
          <span>${esc(act.blurb)}</span>
        </div>
        ${act.button}
      </div>
      <div class="ward-side">
      <div class="ward-tabs" role="tablist">
        <button role="tab" id="tab-styles" aria-selected="${!coats}">Styles${canBuySomething() ? '<i class="chip-dot" aria-hidden="true"></i>' : ''}</button>
        <button role="tab" id="tab-coats" aria-selected="${coats}">Coats</button>
      </div>
      <div class="coat-grid">${coats ? coatTiles() : styleTiles()}</div>
      <p class="fine">${note}</p>
      <button class="btn ghost" id="coat-done">Done</button>
      </div>
      </div>
    </div>`,
    (root) => {
      root.classList.add('wide'); // big screens: a wide shop, preview left, catalogue right
      // live preview: whatever is being tried on, with the other half of her look as she wears it
      const stage = root.querySelector<HTMLElement>('#try-on-stage');
      if (stage) {
        const pv = getPreview();
        pv.show(bessieLook(tryCoat), tryStyle);
        pv.mount(stage);
      }
      on(root, '#tab-styles', () => {
        sfx.tap();
        showWardrobe('styles');
      });
      on(root, '#tab-coats', () => {
        sfx.tap();
        showWardrobe('coats');
      });
      for (const b of root.querySelectorAll<HTMLButtonElement>('[data-skin]')) {
        b.addEventListener('click', () => {
          const id = b.dataset.skin;
          if (!isSkinId(id)) return;
          tryCoat = id;
          sfx.tap();
          showWardrobe('coats');
        });
      }
      for (const b of root.querySelectorAll<HTMLButtonElement>('[data-style]')) {
        b.addEventListener('click', () => {
          const id = b.dataset.style;
          tryStyle = isStyleId(id) ? id : null;
          sfx.tap();
          showWardrobe('styles');
        });
      }
      on(root, '#wear', () => wearTried());
      on(root, '#buy', () => void buyTried());
      on(root, '#coat-done', home);
    }
  );
}

/** Make what's in the preview real (it's already unlocked or owned). */
function wearTried() {
  if (wardrobeTab === 'coats') {
    if (!skinOpen(skinById(tryCoat))) return;
    skinPick = tryCoat;
    storage.set(SKIN_KEY, tryCoat);
  } else {
    if (tryStyle !== null && !ownsStyle(tryStyle)) return;
    stylePick = tryStyle;
    storage.set(STYLE_KEY, tryStyle ?? 'none');
  }
  sfx.moo();
  redressBessie();
}

async function buyTried() {
  const id = tryStyle;
  if (!id || buying || ownsStyle(id)) return;
  buying = true;
  const btn = cardBody.querySelector<HTMLButtonElement>('#buy');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Buying…';
  }
  const res = await postShopBuy(id);
  buying = false;
  if (!res.ok) {
    void toast(res.message);
    return showWardrobe('styles');
  }
  init.clover = res.data.clover;
  stylePick = id;
  storage.set(STYLE_KEY, id);
  sfx.bell();
  void toast(`Bessie got the ${STYLES.find((k) => k.id === id)?.name ?? 'new look'}.`);
  redressBessie();
}

/** Redraw the menu (and Bessie behind it) in her new look, keeping the shop open. */
function redressBessie() {
  home();
  showWardrobe(wardrobeTab);
}
