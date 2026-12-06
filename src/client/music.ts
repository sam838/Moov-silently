// Background music, one original loop per place, played by a tiny synth in code (no files, no licensing).
// Quiet on purpose: it sits under the night ambience and the sound effects. Each loop is 16 bars, with
// bars where the tune rests so it doesn't wear thin.
//   farm:   tiptoe pizzicato in D minor, 156 BPM, the classic sneaking walk
//   desert: a twangy ranch tune in A minor over a clip-clop 6/8 trot
//   sea:    a lilting 3/4 harbour waltz in G with mallets and a soft shaker
//   moon:   a slow, floaty E minor drift: pad, bleeps and a gliding theremin

export type MusicPlace = 'farm' | 'desert' | 'moon' | 'sea';

type Voice = 'pizz' | 'twang' | 'mallet' | 'bell' | 'theremin' | 'whistle' | 'bleep' | 'pad' | 'tick' | 'block' | 'shaker' | 'thump';
/** [beat in the loop, MIDI note (ignored by drums), length in beats, voice, volume] */
type Note = readonly [number, number, number, Voice, number];
/** gain: evens out the four songs' loudness (measured offline). */
type Song = { bpm: number; loopBeats: number; gain: number; notes: Note[] };

/** Overall music level, under the effects. */
const MUSIC_VOL = 0.55;
const LOOKAHEAD = 0.35;
const START_DELAY = 1.2;

const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

// ---------- the four songs ----------

/** Add a phrase (notes relative to a bar) at `bar`. */
function phrase(out: Note[], bar: number, beatsPerBar: number, notes: readonly (readonly [number, number, number])[], voice: Voice, vol: number, shift = 0): void {
  for (const [b, m, len] of notes) out.push([bar * beatsPerBar + b, m + shift, len, voice, vol]);
}

function farmSong(): Song {
  const N: Note[] = [];
  const bass = [
    [50, 45, 50, 45],
    [50, 45, 53, 52],
    [43, 50, 43, 50],
    [45, 52, 45, 49],
  ];
  const mel: (readonly [number, number, number])[][] = [
    [[0, 62, 0.4], [0.5, 65, 0.4], [1, 69, 0.4], [2, 68, 0.3], [2.5, 69, 0.3], [3.5, 74, 0.3]],
    [[0, 70, 0.4], [0.5, 69, 0.4], [1, 67, 0.4], [2, 65, 0.3], [2.5, 64, 0.3], [3, 61, 0.6]],
    [[0, 67, 0.4], [1, 70, 0.4], [1.5, 69, 0.3], [2, 67, 0.3], [3, 65, 0.3], [3.5, 62, 0.3]],
    [[0, 64, 0.3], [0.5, 65, 0.3], [1, 67, 0.3], [1.5, 69, 0.3], [2, 73, 0.5], [3.5, 69, 0.3]],
  ];
  for (let bar = 0; bar < 16; bar++) {
    const t = bar * 4;
    (bass[bar % 4] ?? []).forEach((m, b) => N.push([t + b, m, 0.45, 'pizz', 0.5]));
    for (let b = 0; b < 4; b++) N.push([t + b + 0.5, 0, 0.05, 'tick', 0.25]);
    if (bar >= 4 && bar < 12) N.push([t, 0, 0.3, 'thump', 0.3]);
    if (bar >= 4 && bar < 12) phrase(N, bar, 4, mel[bar % 4] ?? [], 'pizz', 0.38);
    if (bar >= 8 && bar < 12) phrase(N, bar, 4, mel[bar % 4] ?? [], 'mallet', 0.16, 12);
    if (bar === 13) phrase(N, bar, 4, [[1, 62, 0.3], [1.5, 65, 0.3], [2, 69, 0.3], [2.5, 74, 0.6]], 'mallet', 0.2);
  }
  return { bpm: 156, loopBeats: 64, gain: 0.6, notes: N };
}

function desertSong(): Song {
  // a "beat" here is an eighth note; 6 per bar (6/8 trot)
  const N: Note[] = [];
  const roots = [45, 45, 43, 45, 41, 40, 45, 40];
  const lead: (readonly [number, number, number])[][] = [
    [[0, 69, 2], [2, 72, 1], [3, 76, 3]],
    [[0, 74, 2], [2, 72, 1], [3, 71, 3]],
    [[0, 72, 1], [1, 71, 1], [2, 69, 1], [3, 67, 3]],
    [[0, 69, 5]],
    [[0, 76, 2], [2, 77, 1], [3, 76, 2], [5, 74, 1]],
    [[0, 72, 2], [2, 71, 1], [3, 68, 3]],
    [[0, 69, 1], [1, 71, 1], [2, 72, 1], [3, 71, 2], [5, 68, 1]],
    [[0, 69, 5]],
  ];
  for (let bar = 0; bar < 16; bar++) {
    const t = bar * 6;
    const r = roots[bar % 8] ?? 45;
    N.push([t, 0, 0.1, 'block', 0.55], [t + 3, 0, 0.1, 'block', 0.4]);
    N.push([t + 2, 0, 0.05, 'tick', 0.18], [t + 5, 0, 0.05, 'tick', 0.18]);
    N.push([t, r, 1.5, 'twang', 0.4], [t + 3, r + 7, 1.5, 'twang', 0.3]);
    if (bar >= 4 && bar < 12) N.push([t + 1, 0, 0.05, 'tick', 0.12], [t + 4, 0, 0.05, 'tick', 0.12]);
    if (bar >= 4 && bar < 8) phrase(N, bar, 6, lead[bar % 8] ?? [], 'twang', 0.32);
    if (bar >= 8 && bar < 12) phrase(N, bar, 6, lead[(bar % 4) + 4] ?? [], 'whistle', 0.12, 12);
    if (bar === 14) phrase(N, bar, 6, [[0, 76, 1], [1, 74, 1], [2, 72, 1], [3, 69, 3]], 'twang', 0.22);
  }
  return { bpm: 300, loopBeats: 96, gain: 1.8, notes: N };
}

function seaSong(): Song {
  const N: Note[] = [];
  const chords = [
    [43, 59, 62, 67],
    [48, 60, 64, 67],
    [50, 62, 66, 69],
    [43, 59, 62, 67],
    [52, 59, 64, 67],
    [48, 60, 64, 67],
    [50, 62, 66, 69],
    [50, 60, 62, 66],
  ];
  const mel: (readonly [number, number, number])[][] = [
    [[0, 74, 1.5], [1.5, 76, 0.5], [2, 74, 1]],
    [[0, 72, 2], [2, 71, 1]],
    [[0, 69, 1], [1, 71, 1], [2, 72, 1]],
    [[0, 74, 2.5]],
    [[0, 76, 1.5], [1.5, 74, 0.5], [2, 72, 1]],
    [[0, 71, 2], [2, 67, 1]],
    [[0, 69, 1], [1, 72, 1], [2, 69, 1]],
    [[0, 67, 2.5]],
  ];
  for (let bar = 0; bar < 16; bar++) {
    const t = bar * 3;
    const [root = 43, a = 59, b = 62, c = 67] = chords[bar % 8] ?? [];
    N.push([t, root, 1.2, 'pizz', 0.5]);
    N.push([t + 1, a, 0.6, 'mallet', 0.14], [t + 1, b, 0.6, 'mallet', 0.12]);
    N.push([t + 2, b, 0.6, 'mallet', 0.12], [t + 2, c, 0.6, 'mallet', 0.14]);
    for (let k = 0; k < 3; k++) N.push([t + k, 0, 0.3, 'shaker', k === 0 ? 0.22 : 0.14]);
    if (bar >= 4 && bar < 12) phrase(N, bar, 3, mel[bar % 8] ?? [], 'bell', 0.22);
    if (bar === 13 || bar === 15) phrase(N, bar, 3, [[0, 79, 0.5], [0.5, 78, 0.5], [1, 74, 1.5]], 'bell', 0.12);
  }
  return { bpm: 132, loopBeats: 48, gain: 1.0, notes: N };
}

function moonSong(): Song {
  const N: Note[] = [];
  const pads = [
    [52, 55, 59],
    [48, 52, 55, 59],
    [45, 48, 52],
    [47, 51, 54],
  ];
  const mel: (readonly [number, number, number])[][] = [
    [[0, 71, 2], [2, 74, 1], [3, 76, 1]],
    [[0, 79, 3], [3, 78, 1]],
    [[0, 76, 2], [2, 74, 2]],
    [[0, 71, 3.5]],
    [[0, 72, 2], [2, 76, 1], [3, 79, 1]],
    [[0, 83, 3], [3, 81, 1]],
    [[0, 78, 2], [2, 75, 2]],
    [[0, 76, 3.5]],
  ];
  const arp = [0, 1, 2, 1, 0, 2, 1, 2];
  for (let bar = 0; bar < 16; bar++) {
    const t = bar * 4;
    const pad = pads[Math.floor(bar / 2) % 4] ?? [];
    if (bar % 2 === 0) for (const m of pad) N.push([t, m, 7.6, 'pad', 0.18]);
    const sparse = bar >= 12;
    for (let k = 0; k < 8; k++) {
      if (sparse && k % 2 === 1) continue;
      const m = pad[(arp[k] ?? 0) % pad.length] ?? 52;
      N.push([t + k * 0.5, m + 24, 0.2, 'bleep', k === 0 ? 0.1 : 0.07]);
    }
    if (bar >= 4 && bar < 12) phrase(N, bar, 4, mel[(bar - 4) % 8] ?? [], 'theremin', 0.2);
  }
  return { bpm: 108, loopBeats: 64, gain: 0.5, notes: N };
}

const SONGS: Record<MusicPlace, () => Song> = { farm: farmSong, desert: desertSong, sea: seaSong, moon: moonSong };

// ---------- the synth ----------

function makeNoise(c: BaseAudioContext): AudioBuffer {
  const len = Math.floor(c.sampleRate * 0.5);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

type Synth = { play: (voice: Voice, t: number, midi: number, dur: number, vol: number) => void };

function makeSynth(c: BaseAudioContext, dest: AudioNode): Synth {
  const noise = makeNoise(c);
  let lastLead = 0;

  const env = (g: GainNode, t: number, vol: number, attack: number, decay: number) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  };
  const osc = (type: OscillatorType, f: number, t: number, stop: number, to: AudioNode) => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.connect(to);
    o.start(t);
    o.stop(stop);
    return o;
  };
  const lowpass = (f: number, to: AudioNode) => {
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = f;
    lp.connect(to);
    return lp;
  };
  const burst = (t: number, dur: number, vol: number, type: BiquadFilterType, freq: number, q: number) => {
    const src = c.createBufferSource();
    src.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = c.createGain();
    env(g, t, vol, 0.003, dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 0.3);
    src.stop(t + dur + 0.05);
  };
  /** a sine lead with vibrato that glides from the last note (theremin, whistle) */
  const glideLead = (t: number, f: number, dur: number, vol: number, vibHz: number, vibDepth: number, glide: number) => {
    const g = c.createGain();
    g.connect(dest);
    const end = t + dur;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.08);
    g.gain.setValueAtTime(vol, Math.max(t + 0.08, end - 0.15));
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.2);
    const o = c.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(lastLead || f, t);
    o.frequency.exponentialRampToValueAtTime(f, t + glide);
    const lfo = c.createOscillator();
    lfo.frequency.value = vibHz;
    const depth = c.createGain();
    depth.gain.setValueAtTime(0, t);
    depth.gain.linearRampToValueAtTime(f * vibDepth, t + Math.min(0.4, dur));
    lfo.connect(depth).connect(o.frequency);
    o.connect(g);
    o.start(t);
    lfo.start(t);
    o.stop(end + 0.3);
    lfo.stop(end + 0.3);
    lastLead = f;
  };

  return {
    play(voice, t, midi, dur, vol) {
      const f = hz(midi);
      const g = c.createGain();
      g.connect(dest);
      switch (voice) {
        case 'pizz': {
          // a plucked string: triangle through a closing filter, short decay
          const lp = lowpass(2200, g);
          lp.frequency.setValueAtTime(2200, t);
          lp.frequency.exponentialRampToValueAtTime(500, t + 0.25);
          env(g, t, vol * 0.5, 0.004, Math.min(0.5, dur + 0.15));
          osc('triangle', f, t, t + 0.8, lp);
          osc('sine', f * 2, t, t + 0.3, lp);
          break;
        }
        case 'twang': {
          // a twangy guitar: bright saw, a quick filter sweep, a touch of pitch bend into the note
          const lp = lowpass(3000, g);
          lp.Q.value = 3;
          lp.frequency.setValueAtTime(3200, t);
          lp.frequency.exponentialRampToValueAtTime(700, t + 0.35);
          env(g, t, vol * 0.22, 0.004, Math.min(1.2, dur + 0.3));
          const o = osc('sawtooth', f * 0.985, t, t + dur + 0.5, lp);
          o.frequency.exponentialRampToValueAtTime(f, t + 0.05);
          break;
        }
        case 'mallet': {
          env(g, t, vol * 0.6, 0.003, 0.6);
          osc('sine', f, t, t + 0.7, g);
          const h = c.createGain();
          env(h, t, vol * 0.15, 0.002, 0.08);
          h.connect(dest);
          osc('sine', f * 4, t, t + 0.12, h);
          break;
        }
        case 'bell': {
          env(g, t, vol * 0.5, 0.004, Math.max(0.8, dur));
          osc('sine', f, t, t + dur + 1, g);
          const h = c.createGain();
          env(h, t, vol * 0.18, 0.003, 0.35);
          h.connect(dest);
          osc('sine', f * 2.76, t, t + 0.4, h);
          break;
        }
        case 'theremin':
          glideLead(t, f, dur, vol * 0.4, 5.5, 0.012, 0.12);
          break;
        case 'whistle':
          glideLead(t, f, dur, vol * 0.4, 6, 0.008, 0.04);
          break;
        case 'bleep': {
          const lp = lowpass(1800, g);
          env(g, t, vol * 0.25, 0.003, 0.09);
          osc('square', f, t, t + 0.12, lp);
          break;
        }
        case 'pad': {
          // two detuned triangles, slow in and out
          const lp = lowpass(900, g);
          g.gain.setValueAtTime(0.0001, t);
          g.gain.exponentialRampToValueAtTime(vol * 0.3, t + 1.2);
          g.gain.setValueAtTime(vol * 0.3, t + dur - 1);
          g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.8);
          osc('triangle', f * 0.997, t, t + dur + 1, lp);
          osc('triangle', f * 1.003, t, t + dur + 1, lp);
          break;
        }
        case 'tick':
          g.disconnect();
          burst(t, 0.04, vol * 0.3, 'highpass', 7000, 0.7);
          break;
        case 'shaker':
          g.disconnect();
          burst(t, 0.12, vol * 0.25, 'bandpass', 6000, 1.2);
          break;
        case 'block': {
          // a woodblock clip-clop: a short high sine pitch drop plus a click
          env(g, t, vol * 0.45, 0.001, 0.07);
          const o = osc('sine', 1100, t, t + 0.1, g);
          o.frequency.exponentialRampToValueAtTime(750, t + 0.05);
          burst(t, 0.015, vol * 0.2, 'bandpass', 2500, 2);
          break;
        }
        case 'thump': {
          env(g, t, vol * 0.5, 0.003, 0.22);
          const o = osc('sine', 140, t, t + 0.3, g);
          o.frequency.exponentialRampToValueAtTime(55, t + 0.15);
          break;
        }
      }
    },
  };
}

// ---------- the player ----------

/**
 * Loop this place's tune into `dest` (the ambience bus, so it fades and mutes with it) until stop().
 * Notes are scheduled a little ahead on the audio clock; while `quiet()` is true they are skipped.
 */
export function startMusic(c: AudioContext, dest: AudioNode, place: MusicPlace, quiet: () => boolean): { stop: () => void } {
  const song = SONGS[place]();
  const notes = [...song.notes].sort((a, b) => a[0] - b[0]);
  const bus = c.createGain();
  bus.gain.value = MUSIC_VOL * song.gain;
  bus.connect(dest);
  const synth = makeSynth(c, bus);
  const spb = 60 / song.bpm;
  const start = c.currentTime + START_DELAY;
  let idx = 0;
  let loop = 0;

  const tick = () => {
    const horizon = c.currentTime + LOOKAHEAD;
    for (let guard = 0; guard < 512; guard++) {
      const n = notes[idx];
      if (!n) return;
      const t = start + (loop * song.loopBeats + n[0]) * spb;
      if (t > horizon) return;
      if (t >= c.currentTime - 0.02 && !quiet()) synth.play(n[3], t, n[1], n[2] * spb, n[4]);
      idx++;
      if (idx >= notes.length) {
        idx = 0;
        loop++;
      }
    }
  };
  tick();
  const timer = window.setInterval(tick, 100);
  return {
    stop: () => {
      window.clearInterval(timer);
      bus.gain.setTargetAtTime(0.0001, c.currentTime, 0.3);
      window.setTimeout(() => bus.disconnect(), 1600);
    },
  };
}

/** For offline rendering in tools/tests: schedule `seconds` of a song into any audio context. */
export function renderSong(c: BaseAudioContext, dest: AudioNode, place: MusicPlace, seconds: number): void {
  const song = SONGS[place]();
  const bus = c.createGain();
  bus.gain.value = MUSIC_VOL * song.gain;
  bus.connect(dest);
  const synth = makeSynth(c, bus);
  const spb = 60 / song.bpm;
  const loopSec = song.loopBeats * spb;
  const notes = [...song.notes].sort((a, b) => a[0] - b[0]);
  for (let loop = 0; loop * loopSec < seconds; loop++) {
    for (const n of notes) {
      const t = (loop * song.loopBeats + n[0]) * spb;
      if (t < seconds) synth.play(n[3], t, n[1], n[2] * spb, n[4]);
    }
  }
}
