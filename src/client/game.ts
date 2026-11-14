// Boot + screen flow: start card → 3 stages → day result card.
import type { InitResponse, LeaderboardResponse, StageProgress } from '../shared/api';
import { starsFor } from '../shared/logic';
import { solve } from '../shared/solver';
import { makeLevel } from '../shared/logic';
import type { Caught, Dir, LevelDef } from '../shared/types';
import { fetchInit, fetchLeaderboard, postStageComplete } from './api';
import { isMuted, setMuted, sfx, unlockAudio } from './audio';
import { Stage, type TurnInfo } from './play';
import { createWorld } from './scene/world';
import { createBubbles } from './ui/bubbles';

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

const world = createWorld(canvas);
const bubbles = createBubbles(world, $('bubbles'));

let init: InitResponse;
let offline = false;
let bootAt = Date.now();
let stage: Stage | null = null;
let stageIdx = 0;
const results: (StageProgress | null)[] = [null, null, null];
let lastRank: number | null = null;
let lastTotal: number | null = null;
const pars: number[] = [];

// ---------- layout ----------
function updateSafeArea() {
  const H = window.innerHeight;
  const top = hud.classList.contains('hidden') ? 16 : hud.getBoundingClientRect().bottom + 8;
  const bottom = controls.classList.contains('hidden') ? 16 : H - controls.getBoundingClientRect().top + 30;
  world.setSafeArea(top, bottom);
}
window.addEventListener('resize', updateSafeArea);

// ---------- cards ----------
function showCard(html: string, onMount?: (root: HTMLElement) => void) {
  cardBody.innerHTML = html;
  cardWrap.classList.remove('hidden');
  cardWrap.scrollTop = 0;
  onMount?.(cardBody);
  const primary = cardBody.querySelector<HTMLButtonElement>('button.primary');
  primary?.focus({ preventScroll: true });
}
function hideCard() {
  cardWrap.classList.add('hidden');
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
}

function updateHud() {
  const def = init.levels[stageIdx];
  if (!def || !stage) return;
  $('hud-stage').textContent = `Stage ${stageIdx + 1}/${init.levels.length}`;
  $('hud-name').textContent = def.name;
  $('hud-moves').textContent = String(stage.moveCount);
  $('hud-par').textContent = `★★★ at ${pars[stageIdx] ?? '?'}`;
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

// ---------- start screen ----------
function showStart() {
  stage?.dispose();
  stage = null;
  setPlayUi(false);
  setHint(null);
  const friends = init.levels.flatMap((l) => l.friends);
  const allDone = results.every((r) => r !== null);
  const chips = init.levels
    .map((l, i) => {
      const r = results[i];
      return `<li class="chip ${r ? 'done' : ''}"><span class="chip-n">${i + 1}</span><span class="chip-name">${esc(
        l.name
      )}</span><span class="chip-stars">${r ? starStr(r.stars) : ''}</span></li>`;
    })
    .join('');
  const firstOpen = results.findIndex((r) => r === null);
  const streak = init.streak.current;
  showCard(
    `
    <div class="title-block">
      <div class="eyebrow">Night ${init.day} · ${esc(dateLabel())}</div>
      <h1 class="title">Moo-ve Quietly</h1>
      <p class="lede">Sneak past the farmer's lantern. Free your friends. Don't get spotted.</p>
    </div>
    <div class="tonight">
      <div class="row"><span class="label">Tonight's rescue</span><span class="value">${esc(listNames(friends))}</span></div>
      <div class="row"><span class="label">Why tonight?</span><span class="value">The farmer is planning a <b>${esc(init.excuse)}</b>.</span></div>
    </div>
    <ol class="chips">${chips}</ol>
    <div class="meta">
      ${streak > 0 ? `<span class="pill flame">🔥 ${streak}-night streak</span>` : '<span class="pill">Start a streak tonight</span>'}
      ${init.herd.today > 0 ? `<span class="pill">🐮 ${init.herd.today.toLocaleString()} cows freed today</span>` : ''}
    </div>
    <button class="btn primary big" id="go">${allDone ? 'Play again' : firstOpen > 0 ? `Continue: stage ${firstOpen + 1}` : 'Start sneaking'}</button>
    ${allDone ? '<button class="btn ghost" id="results">Tonight\'s results</button>' : ''}
    ${offline ? '<p class="fine">Offline mode: scores are not saved.</p>' : ''}
  `,
    (root) => {
      on(root, '#go', () => startStage(allDone ? 0 : Math.max(0, firstOpen)));
      on(root, '#results', () => void showDayCard());
    }
  );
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
  hideCard();
  stage?.dispose();
  stageIdx = i;
  const def = init.levels[i];
  if (!def) return showStart();
  setPlayUi(true);
  shownHints.clear();
  stage = new Stage(
    world,
    bubbles,
    def,
    {
      onTurn: (t) => turnHints(t, def),
      onCaught: (c) => showCaught(c),
      onWin: (moves) => void stageWon(moves),
      onChange: () => updateHud(),
    },
    init.excuse
  );
  updateHud();
  updateSafeArea();
  if (i === 0 && onboarding()) {
    setHint(touch ? 'Tap a glowing ring next to Bessie to move.' : 'Click a glowing ring, or use the arrow keys / WASD.');
  } else if (def.friends.length > 1) {
    setHint(`Free ${listNames(def.friends)}, then reach the gate.`);
  } else {
    setHint(`Free ${def.friends[0] ?? 'your friend'}, then reach the gate.`);
  }
}

function turnHints(t: TurnInfo, def: LevelDef) {
  const first = stageIdx === 0 && onboarding();
  const allFreed = t.state.freed.every(Boolean);
  if (t.freedNow >= 0) {
    const name = def.friends[t.freedNow] ?? 'She';
    if (first) return hintOnce('follow', `${name} is following you. Keep her out of the light too.`);
    if (allFreed) return hintOnce('gate', 'Everyone out! Head for the gate.');
    return hintOnce(`freed${t.freedNow}`, `${name} joins the line.`);
  }
  if (allFreed && t.state.freed.length > 0) return hintOnce('gate', 'Now lead everyone to the gate!');
  if (first) {
    if (t.state.t === 1) {
      return hintOnce('light', 'Bright light: where they look now. Dim light: where they look next. Avoid both.');
    }
    if (t.nextToDanger && t.state.t >= 2) {
      return hintOnce('wait', touch ? 'Need the farmer to pass first? Tap Wait.' : 'Need the farmer to pass first? Press Space to wait.');
    }
    if (t.inGrass) return hintOnce('grass', 'Tall grass hides you, even in the light.');
  }
}

function showCaught(c: Caught) {
  setPlayUi(true);
  const title = c.by === 'dog' ? 'Sniffed out!' : c.by === 'bump' ? 'Moo-ps. Walked right into them.' : 'Spotted by the lantern!';
  const sub =
    c.cow === 0
      ? 'Bessie tried the statue trick. Nobody bought it.'
      : 'One of your friends wandered into the light. The whole line counts.';
  hintOnce('caught', 'Getting caught is fine. Undo is free and unlimited.');
  showCard(
    `
    <div class="caught">
      <div class="big-emoji" aria-hidden="true">${c.by === 'dog' ? '🐕' : '🏮'}</div>
      <h2>${esc(title)}</h2>
      <p>${esc(sub)}</p>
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
    }
  );
}

async function stageWon(moves: Dir[]) {
  const def = init.levels[stageIdx];
  if (!def || !stage) return;
  const par = pars[stageIdx] ?? moves.length;
  const n = stage.moveCount;
  const stars = starsFor(n, par);
  const prev = results[stageIdx];
  const best = prev && prev.moves <= n ? prev : { moves: n, stars };
  results[stageIdx] = best;
  if (stageIdx === 0) storage.set(ONBOARD_KEY, '1');
  setHint(null);
  const isLast = stageIdx >= init.levels.length - 1;
  const nextLabel = isLast ? "Tonight's results" : `Next: ${init.levels[stageIdx + 1]?.name ?? 'stage'}`;
  showCard(
    `
    <div class="clear">
      <div class="eyebrow">Stage ${stageIdx + 1} cleared</div>
      <h2>${esc(def.name)}</h2>
      <div class="stars s${stars}" aria-label="${stars} stars">${starStr(stars)
        .split('')
        .map((ch, i) => `<span style="animation-delay:${i * 120}ms">${ch}</span>`)
        .join('')}</div>
      <p class="stat"><b>${n}</b> moves · ★★★ at ${par}</p>
      <p class="fine" id="best">${best.moves < n ? `Your best: ${best.moves} moves` : stars < 3 ? `${n - par} over par. A sneakier route exists…` : 'Perfect route. Ghost cow!'}</p>
      <button class="btn primary big" id="next">${esc(nextLabel)}</button>
      ${stars < 3 ? '<button class="btn ghost" id="retry">Retry for ★★★</button>' : ''}
    </div>`,
    (root) => {
      on(root, '#next', () => (isLast ? void showDayCard() : startStage(stageIdx + 1)));
      on(root, '#retry', () => startStage(stageIdx));
    }
  );

  if (offline) return;
  const res = await postStageComplete({ day: init.day, stage: stageIdx, moves });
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
    lastTotal = d.totalMoves;
  }
}

// ---------- day result ----------
async function showDayCard() {
  stage?.dispose();
  stage = null;
  setPlayUi(false);
  setHint(null);
  const done = results.filter((r): r is StageProgress => r !== null);
  const totalStars = done.reduce((s, r) => s + r.stars, 0);
  const totalMoves = lastTotal ?? done.reduce((s, r) => s + r.moves, 0);
  const render = (lb: LeaderboardResponse | null) => {
    const rows = lb
      ? lb.top
          .map(
            (e) =>
              `<li class="${lb.me && e.rank === lb.me.rank ? 'me' : ''}"><span class="rk">${e.rank}</span><span class="nm">${esc(
                e.username
              )}</span><span class="mv">${e.moves}</span></li>`
          )
          .join('')
      : '';
    const meRow =
      lb && lb.me && lb.me.rank > lb.top.length
        ? `<li class="me gap"><span class="rk">${lb.me.rank}</span><span class="nm">you</span><span class="mv">${lb.me.moves}</span></li>`
        : '';
    const rank = lb?.me?.rank ?? lastRank;
    return `
    <div class="day">
      <div class="eyebrow">Night ${init.day} complete</div>
      <h2>The herd is free!</h2>
      <div class="stars big-total">${starStr(totalStars, 9)}</div>
      <div class="grid3">
        <div><b>${totalMoves}</b><span>moves</span></div>
        <div><b>${rank ? `#${rank}` : '–'}</b><span>${lb ? `of ${lb.players}` : 'rank'}</span></div>
        <div><b>${init.streak.current > 0 ? `🔥${init.streak.current}` : '–'}</b><span>streak</span></div>
      </div>
      ${init.herd.today > 0 ? `<p class="herd">The community freed <b>${init.herd.today.toLocaleString()}</b> cows today.</p>` : ''}
      ${rows ? `<ol class="board">${rows}${meRow}</ol>` : offline ? '<p class="fine">Offline mode: no leaderboard.</p>' : '<p class="fine">Loading leaderboard…</p>'}
      <p class="next">New farm in <b id="cd">${countdown()}</b></p>
      <button class="btn primary big" id="again">Back to the farm</button>
    </div>`;
  };
  showCard(render(null), (root) => on(root, '#again', showStart));
  if (offline) return;
  const lb = await fetchLeaderboard(init.day);
  if (lb.ok && !cardWrap.classList.contains('hidden') && cardBody.querySelector('.day')) {
    showCard(render(lb.data), (root) => on(root, '#again', showStart));
  }
}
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
  } else if (e.key === 'z' || e.key === 'Z') {
    stage.undo();
  } else if (e.key === 'r' || e.key === 'R') {
    stage.restart();
  }
});

let down: { x: number; y: number; id: number } | null = null;
canvas.addEventListener('pointerdown', (e) => {
  unlockAudio();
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
  showStart();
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
  const r = await fetchInit();
  init = r.data;
  offline = r.offline;
  bootAt = Date.now();
  init.levels.forEach((l, i) => {
    pars[i] = l.par ?? solve(makeLevel(l))?.moves.length ?? 99;
    results[i] = init.progress[i] ?? null;
  });
  loading.classList.add('hidden');
  showStart();
}
void boot();
