import { getBoardPrefs } from './boardPrefs';

/**
 * Board sounds synthesised with the Web Audio API (no audio files to download
 * or license). Each family has its own timbre so they are easy to tell apart:
 *
 *  - your move:      deep, warm wooden "thock"
 *  - opponent move:  brighter, higher "tock" with a faint bell ping
 *  - premove:        tiny soft plastic "tick" (much quieter than a real move)
 *  - check:          the move sound plus a rising two-note alert
 *  - checkmate:      heavy knock, falling three notes and a low gong
 *  - game start:     rising four-note bell arpeggio
 *  - game end:       two calm falling notes (resign / time / draw)
 *  - king warning:   three low buzzes (move ignored the check — see useKingWarning)
 */
export type SoundKind =
  | 'move' | 'capture' | 'castle' | 'check' | 'promote'
  | 'checkmate' | 'start' | 'end' | 'lowtime' | 'premove' | 'illegal' | 'warning';
export type MoveSide = 'self' | 'opponent';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!ctx) ctx = new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function noiseBuffer(ac: AudioContext) {
  if (noise) return noise;
  noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.25), ac.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return noise;
}

/** A piece touching the board: filtered noise click + a short pitched body. */
function tap(ac: AudioContext, at: number, { freq = 1800, q = 1.2, gain = 0.55, decay = 0.05, body = 180, bodyDecay = 0.09 } = {}) {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  filter.Q.value = q;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.001, at + decay);
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(at);
  src.stop(at + decay + 0.02);

  const osc = ac.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(body, at);
  osc.frequency.exponentialRampToValueAtTime(body * 0.6, at + bodyDecay);
  const bodyGain = ac.createGain();
  bodyGain.gain.setValueAtTime(gain * 0.6, at);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, at + bodyDecay);
  osc.connect(bodyGain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + bodyDecay + 0.02);
}

function tone(ac: AudioContext, at: number, freq: number, duration: number, gain = 0.12, type: OscillatorType = 'sine') {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.value = freq;
  const amp = ac.createGain();
  amp.gain.setValueAtTime(0.0001, at);
  amp.gain.exponentialRampToValueAtTime(gain, at + 0.01);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  osc.connect(amp).connect(ac.destination);
  osc.start(at);
  osc.stop(at + duration + 0.02);
}

/** Bell-like note: fundamental plus two quieter overtones. */
function bell(ac: AudioContext, at: number, freq: number, duration: number, gain = 0.09) {
  tone(ac, at, freq, duration, gain);
  tone(ac, at, freq * 2, duration * 0.6, gain * 0.35);
  tone(ac, at, freq * 3.01, duration * 0.35, gain * 0.15);
}

// Wood presets for the two sides.
const SELF = { freq: 1100, q: 1.0, gain: 0.7, decay: 0.07, body: 150, bodyDecay: 0.11 };
const OPPONENT = { freq: 2600, q: 2.2, gain: 0.5, decay: 0.04, body: 420, bodyDecay: 0.06 };

function movePiece(ac: AudioContext, t: number, side: MoveSide, gainScale = 1) {
  const preset = side === 'self' ? SELF : OPPONENT;
  tap(ac, t, { ...preset, gain: preset.gain * gainScale });
  if (side === 'opponent') tone(ac, t + 0.012, 1568, 0.1, 0.035 * gainScale); // faint "your turn" ping
}

export function playSound(kind: SoundKind, force = false, side: MoveSide = 'self') {
  if (!force && !getBoardPrefs().sound) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  switch (kind) {
    case 'move':
      movePiece(ac, t, side);
      break;
    case 'capture': {
      const preset = side === 'self' ? SELF : OPPONENT;
      tap(ac, t, { ...preset, gain: preset.gain * 1.15, freq: preset.freq * 0.8, decay: preset.decay + 0.02 });
      tap(ac, t + 0.05, { ...preset, gain: preset.gain * 0.55, freq: preset.freq * 1.6, decay: 0.035 });
      if (side === 'opponent') tone(ac, t + 0.012, 1568, 0.1, 0.035);
      break;
    }
    case 'castle':
      movePiece(ac, t, side);
      movePiece(ac, t + 0.12, side, 0.8);
      break;
    case 'promote':
      movePiece(ac, t, side);
      bell(ac, t + 0.04, 784, 0.14, 0.06);
      bell(ac, t + 0.13, 1175, 0.2, 0.06);
      break;
    case 'check':
      movePiece(ac, t, side);
      tone(ac, t + 0.03, 880, 0.12, 0.08, 'triangle');
      tone(ac, t + 0.13, 1175, 0.2, 0.08, 'triangle');
      break;
    case 'checkmate':
      tap(ac, t, { ...SELF, gain: 0.85, freq: 900, body: 120, bodyDecay: 0.16 });
      bell(ac, t + 0.08, 784, 0.22, 0.09);
      bell(ac, t + 0.26, 622, 0.22, 0.09);
      bell(ac, t + 0.44, 392, 0.5, 0.1);
      tone(ac, t + 0.44, 98, 1.1, 0.14); // low gong
      break;
    case 'premove':
      tone(ac, t, 2900, 0.025, 0.03, 'square');
      tap(ac, t, { freq: 4200, q: 3, gain: 0.12, decay: 0.015, body: 900, bodyDecay: 0.02 });
      break;
    case 'illegal':
      tone(ac, t, 196, 0.1, 0.06, 'square');
      break;
    case 'warning':
      for (let i = 0; i < 3; i += 1) tone(ac, t + i * 0.3, 165, 0.14, 0.07, 'sawtooth');
      break;
    case 'lowtime':
      tone(ac, t, 1046, 0.09, 0.08);
      tone(ac, t + 0.14, 1046, 0.09, 0.08);
      break;
    case 'start':
      bell(ac, t, 523, 0.18);
      bell(ac, t + 0.1, 659, 0.18);
      bell(ac, t + 0.2, 784, 0.2);
      bell(ac, t + 0.3, 1047, 0.4);
      break;
    case 'end':
      bell(ac, t, 784, 0.2, 0.08);
      bell(ac, t + 0.16, 523, 0.4, 0.08);
      break;
  }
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
