/**
 * Tiny synthesized sound kit (Web Audio, no asset files): deal, place, capture, seep, your-turn chime, tick.
 */
import { useSettings } from '@/stores/settings-store';

export type SoundName =
  | 'deal'
  | 'place'
  | 'build'
  | 'bid'
  | 'capture'
  | 'seep'
  | 'turn'
  | 'tick'
  | 'chat'
  | 'win'
  | 'lose'
  | 'error';

let ctx: AudioContext | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext;
  if (!Ctor) return null;
  ctx ??= new Ctor();
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function tone(
  ac: AudioContext,
  out: AudioNode,
  freq: number,
  start: number,
  duration: number,
  type: OscillatorType = 'sine',
  gain = 0.3,
): void {
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(g).connect(out);
  osc.start(start);
  osc.stop(start + duration + 0.05);
}

function noise(
  ac: AudioContext,
  out: AudioNode,
  start: number,
  duration: number,
  gain = 0.25,
  freq = 3000,
): void {
  const length = Math.max(1, Math.floor(ac.sampleRate * duration));
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = freq;
  const g = ac.createGain();
  g.gain.value = gain;
  src.connect(filter).connect(g).connect(out);
  src.start(start);
}

export function playSound(name: SoundName): void {
  const { muted, volume } = useSettings.getState();
  if (muted || volume <= 0) return;
  const ac = audio();
  if (!ac) return;
  const master = ac.createGain();
  master.gain.value = volume;
  master.connect(ac.destination);
  const t = ac.currentTime + 0.01;
  switch (name) {
    case 'deal':
      noise(ac, master, t, 0.07, 0.2, 4200);
      break;
    case 'place':
      noise(ac, master, t, 0.05, 0.3, 1800);
      tone(ac, master, 220, t, 0.08, 'triangle', 0.12);
      break;
    case 'build':
      // Two cards snapping together: a low knock and a bright click.
      noise(ac, master, t, 0.04, 0.35, 900);
      noise(ac, master, t + 0.05, 0.03, 0.3, 3200);
      tone(ac, master, 330, t + 0.05, 0.1, 'triangle', 0.12);
      break;
    case 'bid':
      // A chip placed on the felt.
      tone(ac, master, 1800, t, 0.05, 'square', 0.04);
      noise(ac, master, t, 0.06, 0.25, 6000);
      tone(ac, master, 2400, t + 0.04, 0.05, 'square', 0.03);
      break;
    case 'chat':
      tone(ac, master, 1046, t, 0.12, 'sine', 0.06);
      break;
    case 'win':
      [523, 659, 784, 1047, 1319].forEach((f, i) =>
        tone(ac, master, f, t + i * 0.12, 0.5, 'triangle', 0.16),
      );
      for (let i = 0; i < 12; i += 1)
        noise(ac, master, t + 0.6 + i * 0.04, 0.05, 0.2, 4500 + i * 250);
      break;
    case 'lose':
      [392, 330, 262].forEach((f, i) => tone(ac, master, f, t + i * 0.18, 0.4, 'sine', 0.12));
      break;
    case 'capture':
      noise(ac, master, t, 0.12, 0.25, 2500);
      tone(ac, master, 660, t, 0.12, 'triangle', 0.15);
      tone(ac, master, 880, t + 0.08, 0.16, 'triangle', 0.15);
      break;
    case 'seep':
      [523, 659, 784, 1047].forEach((f, i) =>
        tone(ac, master, f, t + i * 0.09, 0.35, 'triangle', 0.18),
      );
      for (let i = 0; i < 8; i += 1)
        noise(ac, master, t + 0.35 + i * 0.045, 0.05, 0.22, 5000 + i * 300);
      break;
    case 'turn':
      tone(ac, master, 880, t, 0.25, 'sine', 0.18);
      tone(ac, master, 1320, t + 0.12, 0.35, 'sine', 0.14);
      break;
    case 'tick':
      tone(ac, master, 1200, t, 0.04, 'square', 0.05);
      break;
    case 'error':
      tone(ac, master, 180, t, 0.18, 'sawtooth', 0.08);
      break;
  }
}

/** Short vibration on supporting mobile devices (your turn, seep). */
export function buzz(pattern: number | number[]): void {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(pattern);
}
