// Web Audio sound effects, generated in code (no files, no licensing).
// Sound stays silent until the first user gesture creates the AudioContext. Mute is remembered.

const MUTE_KEY = 'mq:muted';
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = readMuted();

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? '1' : '0');
  } catch {
    /* storage may be blocked */
  }
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
}

/** Call from a user gesture (tap/key). */
export function unlockAudio(): void {
  if (ctx) {
    if (ctx.state === 'suspended') void ctx.resume();
    return;
  }
  try {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.5;
    master.connect(ctx.destination);
  } catch {
    ctx = null;
  }
}

function tone(
  freq: number,
  dur: number,
  opts: { type?: OscillatorType; vol?: number; delay?: number; slideTo?: number; attack?: number } = {}
): void {
  if (!ctx || !master || muted) return;
  const t0 = ctx.currentTime + (opts.delay ?? 0);
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = opts.type ?? 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t0 + dur);
  const vol = opts.vol ?? 0.3;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + (opts.attack ?? 0.01));
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
}

function noise(dur: number, opts: { vol?: number; delay?: number; freq?: number; q?: number } = {}): void {
  if (!ctx || !master || muted) return;
  const t0 = ctx.currentTime + (opts.delay ?? 0);
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = opts.freq ?? 1200;
  f.Q.value = opts.q ?? 1;
  const g = ctx.createGain();
  g.gain.value = opts.vol ?? 0.2;
  src.connect(f).connect(g).connect(master);
  src.start(t0);
}

export const sfx = {
  /** Tiptoe + tiny cowbell jingle. */
  step(): void {
    noise(0.05, { vol: 0.12, freq: 900, q: 2 });
    tone(1760 + Math.random() * 120, 0.12, { type: 'triangle', vol: 0.05, delay: 0.02 });
    tone(2640, 0.08, { type: 'sine', vol: 0.025, delay: 0.03 });
  },
  /** Bessie lands on the board: soft thud + cowbell. */
  land(): void {
    tone(90, 0.18, { type: 'sine', vol: 0.18, slideTo: 55 });
    noise(0.08, { vol: 0.12, freq: 250 });
    tone(1760, 0.25, { type: 'triangle', vol: 0.06, delay: 0.05 });
    tone(2640, 0.2, { type: 'sine', vol: 0.03, delay: 0.07 });
  },
  /** Scarecrow pushed: a short wooden scrape. */
  push(): void {
    noise(0.16, { vol: 0.16, freq: 420, q: 0.8 });
    tone(140, 0.12, { type: 'triangle', vol: 0.05, slideTo: 110 });
  },
  /** Sneezy friend: rising "ah" then a noisy "CHOO". */
  /** The Goat: a wobbly nasal "baa-aa-aa" (fast alternating pitch reads as a bleat). */
  bleat(): void {
    for (let i = 0; i < 7; i++) {
      const f = (i % 2 ? 470 : 430) * (1 - i * 0.025);
      tone(f, 0.075, { type: 'sawtooth', vol: 0.07, delay: i * 0.065, attack: 0.01 });
    }
    noise(0.4, { vol: 0.04, freq: 1800, q: 1.2 });
  },
  /** A hay bale dropped on the grass: soft thud + rustle. */
  drop(): void {
    tone(95, 0.16, { type: 'sine', vol: 0.3, slideTo: 55 });
    noise(0.22, { vol: 0.14, freq: 900, q: 0.6, delay: 0.02 });
  },
  /** The Goat chewing your hay. */
  munch(): void {
    for (let i = 0; i < 3; i++) noise(0.06, { vol: 0.16, freq: 2600, q: 1.5, delay: i * 0.11 });
  },
  sneeze(): void {
    tone(320, 0.22, { type: 'sawtooth', vol: 0.05, slideTo: 520, attack: 0.08 });
    noise(0.22, { vol: 0.3, freq: 2200, q: 0.7, delay: 0.24 });
    tone(260, 0.12, { type: 'square', vol: 0.06, slideTo: 140, delay: 0.24 });
  },
  wait(): void {
    tone(330, 0.18, { type: 'sine', vol: 0.06, slideTo: 300 });
  },
  bump(): void {
    tone(110, 0.12, { type: 'square', vol: 0.08, slideTo: 70 });
    noise(0.06, { vol: 0.1, freq: 300 });
  },
  /** The farmer's puzzled "huh?": a short low note that bends up into a question. */
  huh(): void {
    tone(196, 0.1, { type: 'triangle', vol: 0.07, slideTo: 175 });
    tone(185, 0.2, { type: 'triangle', vol: 0.07, delay: 0.11, slideTo: 300 });
  },
  /** Cartoon catch gags: a splat, a slide whistle, a ghostly "wooo", a puff. */
  gag(kind: 'pancake' | 'spin' | 'ghost' | 'poof'): void {
    if (kind === 'pancake') {
      noise(0.12, { vol: 0.22, freq: 260 });
      tone(180, 0.18, { type: 'square', vol: 0.06, slideTo: 60 });
    } else if (kind === 'spin') {
      tone(500, 0.45, { type: 'sine', vol: 0.09, slideTo: 1400 });
      tone(1400, 0.5, { type: 'sine', vol: 0.08, slideTo: 300, delay: 0.45 });
      noise(0.08, { vol: 0.14, freq: 400, delay: 0.95 });
    } else if (kind === 'ghost') {
      tone(620, 0.9, { type: 'sine', vol: 0.07, slideTo: 380, attack: 0.15 });
      tone(930, 0.9, { type: 'sine', vol: 0.03, slideTo: 570, attack: 0.15 });
    } else {
      noise(0.35, { vol: 0.2, freq: 900, q: 0.6 });
      tone(900, 0.12, { type: 'triangle', vol: 0.05, slideTo: 1800 });
    }
  },
  /** The farmer's camera: a click-clack and a little flash whine. */
  /** A notebook cover flapping open: a soft papery swish. */
  flip(): void {
    noise(0.16, { vol: 0.07, freq: 1400, q: 0.7 });
    noise(0.06, { vol: 0.04, freq: 600, delay: 0.12 });
  },
  shutter(): void {
    noise(0.03, { vol: 0.16, freq: 2400 });
    noise(0.04, { vol: 0.12, freq: 1600, delay: 0.07 });
    tone(2400, 0.25, { type: 'sine', vol: 0.025, slideTo: 3600, delay: 0.02 });
  },
  undo(): void {
    tone(660, 0.08, { type: 'triangle', vol: 0.06, slideTo: 440 });
  },
  moo(): void {
    if (!ctx || !master || muted) return;
    // Low sawtooth through a low-pass, with a pitch dip: surprisingly cow-like.
    const t0 = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(150, t0);
    o.frequency.linearRampToValueAtTime(175, t0 + 0.15);
    o.frequency.linearRampToValueAtTime(120, t0 + 0.75);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(500, t0);
    f.frequency.linearRampToValueAtTime(900, t0 + 0.2);
    f.frequency.linearRampToValueAtTime(350, t0 + 0.8);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.22, t0 + 0.08);
    g.gain.setValueAtTime(0.22, t0 + 0.55);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.85);
    o.connect(f).connect(g).connect(master);
    o.start(t0);
    o.stop(t0 + 0.9);
  },
  caught(byDog: boolean): void {
    if (byDog) {
      tone(520, 0.09, { type: 'square', vol: 0.12, slideTo: 300 });
      tone(560, 0.11, { type: 'square', vol: 0.12, slideTo: 280, delay: 0.16 });
    } else {
      tone(880, 0.12, { type: 'square', vol: 0.1 });
      tone(660, 0.3, { type: 'square', vol: 0.1, delay: 0.13 });
    }
    tone(196, 0.5, { type: 'sawtooth', vol: 0.06, delay: 0.25, slideTo: 98 });
  },
  freed(): void {
    tone(523, 0.12, { type: 'triangle', vol: 0.1 });
    tone(784, 0.18, { type: 'triangle', vol: 0.1, delay: 0.1 });
  },
  win(): void {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', vol: 0.12, delay: i * 0.11 }));
    tone(1568, 0.4, { type: 'sine', vol: 0.05, delay: 0.46 });
  },
  tap(): void {
    tone(880, 0.05, { type: 'sine', vol: 0.05 });
  },
  /** The getaway truck: two honks of an old horn. */
  honk(): void {
    for (const d of [0, 0.22]) {
      tone(392, 0.16, { type: 'square', vol: 0.07, delay: d });
      tone(494, 0.16, { type: 'square', vol: 0.05, delay: d });
    }
  },
  /** A steam whistle: two breathy chords. */
  whistle(): void {
    const toots: ReadonlyArray<{ d: number; len: number }> = [
      { d: 0, len: 0.35 },
      { d: 0.45, len: 0.6 },
    ];
    for (const { d, len } of toots) {
      tone(587, len, { type: 'triangle', vol: 0.07, delay: d, attack: 0.04 });
      tone(740, len, { type: 'triangle', vol: 0.05, delay: d, attack: 0.04 });
      noise(len, { vol: 0.05, freq: 2400, q: 1.5, delay: d });
    }
  },
  /** The saucer: a wobbly rising whoop. */
  warp(): void {
    tone(220, 1.1, { type: 'sine', vol: 0.09, slideTo: 1320 });
    tone(330, 1.1, { type: 'triangle', vol: 0.04, slideTo: 1760, delay: 0.05 });
  },
  /** Beamed up: a quick shimmer. */
  beam(): void {
    tone(880, 0.35, { type: 'sine', vol: 0.05, slideTo: 1760 });
  },
  /** A ship's horn: one long low note. */
  shipHorn(): void {
    tone(110, 1.0, { type: 'sawtooth', vol: 0.06, attack: 0.08 });
    tone(165, 1.0, { type: 'square', vol: 0.025, attack: 0.08 });
  },
  /** An old engine coughing to life and pulling away. */
  engine(): void {
    noise(0.25, { vol: 0.16, freq: 180, q: 0.8 });
    tone(70, 1.4, { type: 'sawtooth', vol: 0.07, slideTo: 140, delay: 0.05 });
    tone(105, 1.4, { type: 'square', vol: 0.025, slideTo: 210, delay: 0.05 });
  },
  /** The golden cowbell: a big bright clang (two inharmonic partials, like a real bell) and a shimmer. */
  bell(): void {
    tone(1318, 0.9, { type: 'sine', vol: 0.13 });
    tone(3296, 0.5, { type: 'sine', vol: 0.05 });
    tone(1976, 0.7, { type: 'triangle', vol: 0.05, delay: 0.01 });
    [2637, 3136, 3951].forEach((f, i) => tone(f, 0.18, { type: 'sine', vol: 0.03, delay: 0.12 + i * 0.07 }));
  },
};
