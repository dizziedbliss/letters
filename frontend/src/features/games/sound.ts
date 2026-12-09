// The games' sound: dice, coins, hops, meows and a lo-fi loop, all made on the spot with Web Audio, so there is
// nothing to download. Each phone remembers its own two switches.

export type Channel = 'music' | 'sfx';
const LEVEL: Record<Channel, number> = { music: 0.32, sfx: 0.7 };
export const isOn = (c: Channel) => localStorage.getItem(`realm-${c}`) !== 'off';

interface Rig {
  ctx: AudioContext;
  bus: Record<Channel, GainNode>;
  noise: AudioBuffer;
}
let rig: Rig | null = null;
let timer: number | undefined;
let step = 0;
let next = 0;

function build(): Rig {
  const ctx = new AudioContext();
  const channel = (to: AudioNode) => {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(to);
    return g;
  };
  // the music is dulled, as if off an old tape
  const tape = ctx.createBiquadFilter();
  tape.type = 'lowpass';
  tape.frequency.value = 2600;
  tape.connect(ctx.destination);
  const bus = { music: channel(tape), sfx: channel(ctx.destination) };

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));

  // vinyl crackle: a long loop of mostly silence with the odd tick
  const dust = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  dust.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() < 0.0004 ? Math.random() * 2 - 1 : (Math.random() - 0.5) * 0.012));
  const crackle = ctx.createBufferSource();
  crackle.buffer = dust;
  crackle.loop = true;
  const quiet = ctx.createGain();
  quiet.gain.value = 0.22;
  crackle.connect(quiet).connect(bus.music);
  crackle.start();
  return { ctx, bus, noise };
}

/** One note that fades in over `attack` and dies away by `dur`. */
function tone(r: Rig, to: Channel, at: number, freq: number, dur: number, gain: number, type: OscillatorType = 'sine', attack = 0.005, glide?: number) {
  const osc = r.ctx.createOscillator();
  const env = r.ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (glide) osc.frequency.exponentialRampToValueAtTime(glide, at + dur);
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(gain, at + attack);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(env).connect(r.bus[to]);
  osc.start(at);
  osc.stop(at + dur + 0.02);
}

/** A burst of filtered noise: clacks, snares and hats. */
function burst(r: Rig, to: Channel, at: number, dur: number, gain: number, type: BiquadFilterType, freq: number, q = 1) {
  const src = r.ctx.createBufferSource();
  const filter = r.ctx.createBiquadFilter();
  const env = r.ctx.createGain();
  src.buffer = r.noise;
  filter.type = type;
  filter.frequency.value = freq;
  filter.Q.value = q;
  env.gain.setValueAtTime(gain, at);
  env.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(filter).connect(env).connect(r.bus[to]);
  src.start(at, Math.random() * 0.5, dur + 0.02);
}

// --- effects --------------------------------------------------------------------------------------

const live = () => (rig && rig.ctx.state === 'running' && isOn('sfx') ? rig : null);

/** Dice hitting the table: when they first land, bounce, and settle, over a throw this long. */
export function playDice(seconds: number) {
  const r = live();
  if (!r) return;
  const now = r.ctx.currentTime;
  [[0.2, 1], [0.27, 0.6], [0.6, 0.75], [0.66, 0.45], [0.86, 0.3], [0.97, 0.4]].forEach(([when, force]) => {
    const at = now + when * seconds + Math.random() * 0.012;
    burst(r, 'sfx', at, 0.05, 0.9 * force, 'bandpass', 1800 + Math.random() * 1600, 2.2);
    tone(r, 'sfx', at, 190 + Math.random() * 60, 0.07, 0.35 * force, 'triangle', 0.002);
  });
}

/** Coin changing hands: two bright rings, a fifth apart. */
export function playCoin() {
  const r = live();
  if (!r) return;
  const now = r.ctx.currentTime;
  [[0, 1318.5], [0.085, 1975.5]].forEach(([after, f]) => {
    tone(r, 'sfx', now + after, f, 0.45, 0.2, 'sine', 0.002);
    tone(r, 'sfx', now + after, f * 2.76, 0.16, 0.05, 'sine', 0.002);
  });
}

/** A cat's paw landing on a tile. */
export function playHop() {
  const r = live();
  if (r) tone(r, 'sfx', r.ctx.currentTime, 430 + Math.random() * 60, 0.09, 0.2, 'triangle', 0.003, 620);
}

/** An offended little meow: a buzzy note that rises and falls, through a vowel-shaped filter. */
export function playMeow() {
  const r = live();
  if (!r) return;
  const at = r.ctx.currentTime;
  const osc = r.ctx.createOscillator();
  const mouth = r.ctx.createBiquadFilter();
  const env = r.ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(520, at);
  osc.frequency.linearRampToValueAtTime(880, at + 0.14);
  osc.frequency.exponentialRampToValueAtTime(420, at + 0.55);
  mouth.type = 'bandpass';
  mouth.Q.value = 3;
  mouth.frequency.setValueAtTime(900, at);
  mouth.frequency.linearRampToValueAtTime(2100, at + 0.16);
  mouth.frequency.linearRampToValueAtTime(800, at + 0.55);
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(0.5, at + 0.05);
  env.gain.exponentialRampToValueAtTime(0.0001, at + 0.58);
  osc.connect(mouth).connect(env).connect(r.bus.sfx);
  osc.start(at);
  osc.stop(at + 0.6);
}

// --- the lo-fi loop -------------------------------------------------------------------------------

const BEAT = 60 / 74;
const STEP = BEAT / 4; // a sixteenth
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** One chord a bar: [bass, ...keys] as MIDI notes. */
const BARS = [
  [41, 57, 60, 64, 67], // Fmaj9
  [40, 55, 59, 62, 66], // Em9
  [38, 53, 57, 60, 64], // Dm9
  [36, 52, 55, 59, 62], // Cmaj9
  [41, 57, 60, 64, 69], // Fmaj7
  [40, 56, 59, 62, 67], // E7#9
  [45, 55, 60, 64, 71], // Am9
  [43, 53, 57, 60, 62], // G11
];
const MELODY = [72, 74, 76, 79, 81, 84];

function play(r: Rig, i: number, at: number) {
  const s = i % 16;
  const [bass, ...keys] = BARS[Math.floor(i / 16) % BARS.length];
  const swung = at + (s % 2 ? STEP * 0.22 : 0);

  // soft electric piano, strummed on the one and answered late in the bar
  if (s === 0 || s === 10) {
    keys.forEach((n, k) => {
      const t = at + k * 0.022;
      const loud = s === 0 ? 0.085 : 0.045;
      tone(r, 'music', t, hz(n), s === 0 ? BEAT * 2.6 : BEAT * 1.4, loud, 'sine', 0.02);
      tone(r, 'music', t, hz(n) * 2.003, BEAT * 0.9, loud * 0.18, 'triangle', 0.01);
    });
    tone(r, 'music', at, hz(bass), BEAT * 1.5, 0.22, 'sine', 0.02);
  }
  if (s === 0 || s === 7 || s === 10) tone(r, 'music', swung, 120, 0.2, s === 7 ? 0.2 : 0.4, 'sine', 0.003, 42);
  if (s === 4 || s === 12) burst(r, 'music', at + 0.012, 0.16, 0.16, 'bandpass', 1700, 0.8);
  if (s % 2 === 0) burst(r, 'music', at + (s % 4 === 2 ? STEP * 0.3 : 0), 0.035, s % 4 ? 0.07 : 0.045, 'highpass', 7000);
  if ((s === 2 || s === 6 || s === 14) && Math.random() < 0.22) {
    tone(r, 'music', swung, hz(MELODY[Math.floor(Math.random() * MELODY.length)]), BEAT * 1.8, 0.045, 'sine', 0.03);
  }
}

/** Queue the next third of a second of music. The audio clock keeps the time; this only feeds it. */
function feed() {
  const r = rig;
  if (!r) return;
  next = Math.max(next, r.ctx.currentTime + 0.02); // never try to catch up after a pause
  while (next < r.ctx.currentTime + 0.35) {
    play(r, step++, next);
    next += STEP;
  }
}

// --- switches -------------------------------------------------------------------------------------

function sync() {
  if (!rig) return;
  const { ctx, bus } = rig;
  (['music', 'sfx'] as const).forEach((c) => bus[c].gain.setTargetAtTime(isOn(c) ? LEVEL[c] : 0, ctx.currentTime, 0.15));
  if (isOn('music') && timer === undefined) timer = window.setInterval(feed, 100);
  if (!isOn('music') && timer !== undefined) {
    window.clearInterval(timer);
    timer = undefined;
  }
}

export function setOn(c: Channel, on: boolean) {
  localStorage.setItem(`realm-${c}`, on ? 'on' : 'off');
  sync();
}

/** Open the table's sound. Browsers stay silent until a touch, so every touch tries again.
 *  Returns the closer, for when the table is left. */
export function openAudio(): () => void {
  const wake = () => {
    if (!rig) {
      rig = build();
      sync();
    }
    if (rig.ctx.state === 'suspended') void rig.ctx.resume();
  };
  // nothing plays from a pocket
  const hide = () => {
    if (!rig) return;
    if (document.hidden) void rig.ctx.suspend();
    else void rig.ctx.resume();
  };
  window.addEventListener('pointerdown', wake);
  window.addEventListener('keydown', wake);
  document.addEventListener('visibilitychange', hide);
  if (navigator.userActivation?.hasBeenActive) wake();
  return () => {
    window.removeEventListener('pointerdown', wake);
    window.removeEventListener('keydown', wake);
    document.removeEventListener('visibilitychange', hide);
    window.clearInterval(timer);
    timer = undefined;
    void rig?.ctx.close();
    rig = null;
  };
}
