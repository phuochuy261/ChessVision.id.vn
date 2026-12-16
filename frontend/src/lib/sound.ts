import { getBoardPrefs } from './boardPrefs';

/**
 * Board sounds, synthesised with the Web Audio API (no audio files to download or license).
 *
 * The aim is "a real wooden set in a quiet room", not beeps:
 *  - Pieces are modal wood hits: a 2–3 ms noise "contact" rings a few inharmonic
 *    resonances (like a boxwood piece), plus a soft low thump from the board.
 *  - Musical cues (start, end, check) use a soft marimba — wooden bars, short and warm —
 *    instead of sine/square beeps.
 *  - Everything goes through a gentle low-pass, a compressor and a small room reverb,
 *    and every hit varies a little in pitch and level, so repeats never sound identical.
 *
 * Who moved is told apart by weight, not by an extra beep:
 *  - your move:     deeper, fuller "tock" placed close to you
 *  - opponent move: lighter, higher "tick-tock", a bit further away (more room)
 *  - premove:       a tiny fingertip click, much quieter than a real move
 */
export type SoundKind =
  | 'move' | 'capture' | 'castle' | 'check' | 'promote'
  | 'checkmate' | 'start' | 'end' | 'lowtime' | 'premove' | 'illegal' | 'warning';
export type MoveSide = 'self' | 'opponent';

interface Chain { ac: BaseAudioContext; dry: AudioNode; wet: AudioNode }

let ctx: AudioContext | null = null;
let liveChain: Chain | null = null;
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noiseBuffer(ac: BaseAudioContext) {
  let buffer = noiseCache.get(ac);
  if (buffer) return buffer;
  buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.5), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  noiseCache.set(ac, buffer);
  return buffer;
}

/** A small, soft room: decaying filtered noise as the impulse response. */
function roomImpulse(ac: BaseAudioContext) {
  const length = Math.floor(ac.sampleRate * 0.45);
  const buffer = ac.createBuffer(2, length, ac.sampleRate);
  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / ac.sampleRate;
      lp += 0.35 * ((Math.random() * 2 - 1) - lp); // darken the tail
      data[i] = lp * Math.exp(-t * 11) * (t < 0.008 ? t / 0.008 : 1);
    }
  }
  return buffer;
}

/** Output chain: soft top end, gentle compression, a touch of room. */
function buildChain(ac: BaseAudioContext): Chain {
  const master = ac.createGain();
  master.gain.value = 0.9;
  const tone = ac.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 6500;
  tone.Q.value = 0.5;
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -18;
  comp.knee.value = 12;
  comp.ratio.value = 3;
  comp.attack.value = 0.002;
  comp.release.value = 0.12;
  tone.connect(comp).connect(master).connect(ac.destination);

  const reverb = ac.createConvolver();
  reverb.buffer = roomImpulse(ac);
  const reverbLevel = ac.createGain();
  reverbLevel.gain.value = 0.5;
  reverb.connect(reverbLevel).connect(tone);

  return { ac, dry: tone, wet: reverb };
}

const vary = (amount: number) => 1 + (Math.random() * 2 - 1) * amount;

/** Short exponential envelope helper. */
function envelope(param: AudioParam, at: number, peak: number, attack: number, decay: number) {
  param.setValueAtTime(0.0001, at);
  param.linearRampToValueAtTime(peak, at + attack);
  param.setTargetAtTime(0.0001, at + attack, decay / 4);
}

/**
 * A wooden piece set down on a wooden board.
 * `pitch`: main resonance (Hz). `weight`: low board thump. `room`: reverb send.
 */
function woodHit(chain: Chain, at: number, { pitch = 600, gain = 0.8, weight = 0.6, room = 0.15, ring = 1 } = {}) {
  const { ac } = chain;
  const p = pitch * vary(0.035);
  const g = gain * vary(0.08);
  const out = ac.createGain();
  out.gain.value = g;
  out.connect(chain.dry);
  const send = ac.createGain();
  send.gain.value = room;
  out.connect(send).connect(chain.wet);

  // Contact: a very short noise burst excites the resonators.
  const contact = ac.createBufferSource();
  contact.buffer = noiseBuffer(ac);
  contact.playbackRate.value = vary(0.1);
  const contactEnv = ac.createGain();
  envelope(contactEnv.gain, at, 1, 0.0008, 0.004);
  contact.connect(contactEnv);
  contact.start(at, Math.random() * 0.3);
  contact.stop(at + 0.03);

  // Wood modes (inharmonic, higher ones die faster), like a small boxwood block.
  const modes: Array<[number, number, number]> = [
    [1, 1, 0.075 * ring],
    [2.32, 0.45, 0.045 * ring],
    [4.25, 0.22, 0.025 * ring],
    [6.9, 0.1, 0.014 * ring],
  ];
  for (const [ratio, level, decay] of modes) {
    const f = p * ratio * vary(0.01);
    if (f > 9000) continue;
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f * 1.012, at); // wood "settles" a hair flat
    osc.frequency.exponentialRampToValueAtTime(f, at + 0.02);
    const env = ac.createGain();
    envelope(env.gain, at, level * 0.5, 0.0012, decay);
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + decay * 2.2 + 0.03);
  }

  // The click of the contact itself, softened.
  const click = ac.createBiquadFilter();
  click.type = 'highpass';
  click.frequency.value = 2500;
  const clickLevel = ac.createGain();
  clickLevel.gain.value = 0.1;
  contactEnv.connect(click).connect(clickLevel).connect(out);

  // Board thump: low, short, felt more than heard.
  if (weight > 0) {
    const thump = ac.createOscillator();
    thump.type = 'sine';
    const base = 110 * vary(0.05);
    thump.frequency.setValueAtTime(base * 1.6, at);
    thump.frequency.exponentialRampToValueAtTime(base, at + 0.03);
    const thumpEnv = ac.createGain();
    envelope(thumpEnv.gain, at, weight * 0.55, 0.002, 0.07);
    thump.connect(thumpEnv).connect(out);
    thump.start(at);
    thump.stop(at + 0.2);
  }
}

/** One soft marimba note (wooden bar: fundamental + its 4th partial, mallet tick). */
function marimba(chain: Chain, at: number, freq: number, { gain = 0.22, length = 0.9, room = 0.35 } = {}) {
  const { ac } = chain;
  const out = ac.createGain();
  out.gain.value = gain * vary(0.05);
  out.connect(chain.dry);
  const send = ac.createGain();
  send.gain.value = room;
  out.connect(send).connect(chain.wet);

  const partials: Array<[number, number, number]> = [[1, 1, length], [4, 0.28, length * 0.18], [9.9, 0.06, length * 0.05]];
  for (const [ratio, level, decay] of partials) {
    const osc = ac.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = freq * ratio;
    const env = ac.createGain();
    envelope(env.gain, at, level, 0.003, decay);
    osc.connect(env).connect(out);
    osc.start(at);
    osc.stop(at + decay * 1.6 + 0.05);
  }
  // Mallet: tiny felt tick.
  const tick = ac.createBufferSource();
  tick.buffer = noiseBuffer(ac);
  const tickFilter = ac.createBiquadFilter();
  tickFilter.type = 'bandpass';
  tickFilter.frequency.value = freq * 3;
  tickFilter.Q.value = 1.5;
  const tickEnv = ac.createGain();
  envelope(tickEnv.gain, at, 0.25, 0.001, 0.01);
  tick.connect(tickFilter).connect(tickEnv).connect(out);
  tick.start(at, Math.random() * 0.3);
  tick.stop(at + 0.04);
}

// Voices for the two sides.
const SELF = { pitch: 560, gain: 0.85, weight: 0.75, room: 0.12, ring: 1 };
const OPPONENT = { pitch: 820, gain: 0.62, weight: 0.3, room: 0.28, ring: 0.85 };

/** Notes (Hz). */
const N = { G3: 196, C4: 261.6, E4: 329.6, G4: 392, A4: 440, C5: 523.3, D5: 587.3, E5: 659.3, G5: 784, C6: 1046.5 };

/** Renders a sound into `chain` starting at `t` (used live and for offline tests). */
export function renderSound(chain: Chain, t: number, kind: SoundKind, side: MoveSide = 'self') {
  const voice = side === 'self' ? SELF : OPPONENT;
  switch (kind) {
    case 'move':
      woodHit(chain, t, voice);
      break;
    case 'capture':
      // The taken piece knocked aside, then the capturing piece lands.
      woodHit(chain, t, { ...voice, pitch: voice.pitch * 1.45, gain: voice.gain * 0.3, weight: 0, ring: 0.6 });
      woodHit(chain, t + 0.045, { ...voice, gain: voice.gain * 0.72, weight: voice.weight * 1.1 });
      break;
    case 'castle':
      woodHit(chain, t, voice);
      woodHit(chain, t + 0.14, { ...voice, pitch: voice.pitch * 0.9, gain: voice.gain * 0.6, weight: voice.weight * 0.4 });
      break;
    case 'promote':
      woodHit(chain, t, voice);
      marimba(chain, t + 0.06, N.G4, { gain: 0.12 });
      marimba(chain, t + 0.16, N.D5, { gain: 0.12 });
      break;
    case 'check':
      woodHit(chain, t, voice);
      marimba(chain, t + 0.05, side === 'self' ? N.E5 : N.A4, { gain: 0.13, length: 0.6 });
      break;
    case 'checkmate':
      woodHit(chain, t, { ...voice, gain: voice.gain * 1.15, weight: 1, pitch: voice.pitch * 0.85 });
      marimba(chain, t + 0.12, N.G4, { gain: 0.16 });
      marimba(chain, t + 0.3, N.E4, { gain: 0.16 });
      marimba(chain, t + 0.48, N.C4, { gain: 0.2, length: 1.6, room: 0.5 });
      break;
    case 'premove':
      woodHit(chain, t, { pitch: 1900, gain: 0.2, weight: 0, room: 0.04, ring: 0.35 });
      break;
    case 'illegal':
      woodHit(chain, t, { pitch: 230, gain: 0.45, weight: 0.4, room: 0.05, ring: 0.4 });
      break;
    case 'warning':
      // Three muted knocks, in step with the red flash on the king (0.32 s apart).
      for (let i = 0; i < 3; i += 1) woodHit(chain, t + i * 0.32, { pitch: 300, gain: 0.4, weight: 0.45, room: 0.08, ring: 0.5 });
      break;
    case 'lowtime':
      marimba(chain, t, N.C6, { gain: 0.08, length: 0.25, room: 0.15 });
      marimba(chain, t + 0.16, N.C6, { gain: 0.08, length: 0.25, room: 0.15 });
      break;
    case 'start':
      marimba(chain, t, N.C5, { gain: 0.17 });
      marimba(chain, t + 0.13, N.G5, { gain: 0.15, length: 1.1 });
      break;
    case 'end':
      marimba(chain, t, N.E4, { gain: 0.17 });
      marimba(chain, t + 0.18, N.C4, { gain: 0.19, length: 1.4, room: 0.45 });
      break;
  }
}

/** Builds the same output chain on any context (OfflineAudioContext in tests). */
export const createSoundChain = (ac: BaseAudioContext): Chain => buildChain(ac);

export function playSound(kind: SoundKind, force = false, side: MoveSide = 'self') {
  if (!force && !getBoardPrefs().sound) return;
  const ac = audio();
  if (!ac) return;
  if (!liveChain || liveChain.ac !== ac) liveChain = buildChain(ac);
  renderSound(liveChain, ac.currentTime + 0.005, kind, side);
}

/** Picks the sound for a move from its SAN (works for moves from chess.js or the server). */
export function soundForSan(san: string): SoundKind {
  if (san.includes('#')) return 'checkmate';
  if (san.includes('+')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}

/** Move sound; `side` is who made the move from the listener's point of view. */
export const playMoveSound = (san: string, side: MoveSide = 'self') => playSound(soundForSan(san), false, side);

/** True when the game just ended by checkmate (its own sound already played). */
export const endedByMate = (lastSan: string | undefined) => Boolean(lastSan?.includes('#'));
