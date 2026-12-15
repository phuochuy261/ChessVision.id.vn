import { getBoardPrefs } from './boardPrefs';

/**
 * Board sounds synthesised with the Web Audio API (no audio files to download
 * or license). Each sound is a short filtered noise "tap" (the piece touching
 * wood) plus a low body tone.
 */
export type SoundKind = 'move' | 'capture' | 'castle' | 'check' | 'promote' | 'start' | 'end' | 'lowtime' | 'premove' | 'illegal';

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

function tap(ac: AudioContext, at: number, { freq = 1800, q = 1.2, gain = 0.55, decay = 0.05, body = 180 } = {}) {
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
  osc.frequency.exponentialRampToValueAtTime(body * 0.6, at + 0.08);
  const bodyGain = ac.createGain();
  bodyGain.gain.setValueAtTime(gain * 0.6, at);
  bodyGain.gain.exponentialRampToValueAtTime(0.001, at + 0.09);
  osc.connect(bodyGain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + 0.1);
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

export function playSound(kind: SoundKind, force = false) {
  if (!force && !getBoardPrefs().sound) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  switch (kind) {
    case 'move': tap(ac, t); break;
    case 'capture': tap(ac, t, { freq: 1300, gain: 0.75, decay: 0.07, body: 140 }); tap(ac, t + 0.045, { freq: 2200, gain: 0.35, decay: 0.04 }); break;
    case 'castle': tap(ac, t); tap(ac, t + 0.11, { freq: 1600 }); break;
    case 'check': tap(ac, t, { gain: 0.6 }); tone(ac, t + 0.02, 880, 0.18, 0.08, 'triangle'); break;
    case 'promote': tap(ac, t); tone(ac, t + 0.03, 660, 0.12, 0.07); tone(ac, t + 0.12, 990, 0.16, 0.07); break;
    case 'premove': tap(ac, t, { freq: 2600, gain: 0.25, decay: 0.03, body: 260 }); break;
    case 'illegal': tone(ac, t, 220, 0.12, 0.06, 'square'); break;
    case 'lowtime': tone(ac, t, 1046, 0.09, 0.08); tone(ac, t + 0.14, 1046, 0.09, 0.08); break;
    case 'start': tone(ac, t, 523, 0.14, 0.09); tone(ac, t + 0.12, 784, 0.22, 0.09); break;
    case 'end': tone(ac, t, 784, 0.16, 0.09); tone(ac, t + 0.14, 523, 0.3, 0.09); break;
  }
}

/** Picks the sound for a move from its SAN (works for moves from chess.js or the server). */
export function soundForSan(san: string): SoundKind {
  if (san.includes('+') || san.includes('#')) return 'check';
  if (san.includes('=')) return 'promote';
  if (san.startsWith('O-O')) return 'castle';
  if (san.includes('x')) return 'capture';
  return 'move';
}

export const playMoveSound = (san: string) => playSound(soundForSan(san));
