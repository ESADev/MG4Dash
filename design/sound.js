// The key sound: a small electric charge. A glassy tone leaps up a fifth, a second one answers above it, a low hum gives it
// a body and two faint echoes, one on each side, give it a room. Each press differs slightly, as a real key does.
const LENGTH = 0.42, LOUD = 0.15, PITCH = 0.7, LEVEL = 0.4; // seconds, gain, and the variation in semitones and decibels
/** Left and right samples, loudest at 1. */
export function render(rate) {
  const n = Math.round(LENGTH * rate), dry = new Float32Array(n), left = new Float32Array(n), right = new Float32Array(n), turn = 2 * Math.PI / rate;
  let low = 0, high = 0, hum = 0, air = 0, slow = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, late = Math.max(0, t - 0.034), rise = 1 - Math.exp(-t * 85);
    low += turn * (440 + 220 * rise); high += turn * 990; hum += turn * (110 + 40 * rise);
    // The spark: at the very start the tone bends itself, which sounds electric, then it clears to glass
    const spark = 1.5 * Math.exp(-t * 60);
    const tone = Math.sin(low + spark * Math.sin(low * 2)) * Math.exp(-t * 21);
    const answer = late ? (Math.sin(high) + 0.6 * Math.sin(high * 1.004)) * Math.exp(-late * 17) * Math.min(1, late / 0.006) : 0;
    const glint = Math.sin(low * 4.01) * Math.exp(-t * 48);
    // A breath of air whose colour rises with the tone
    const noise = Math.random() * 2 - 1, open = 0.08 + 0.3 * rise; air += (noise - air) * open; slow += (air - slow) * 0.06;
    dry[i] = (tone + 0.2 * answer + 0.09 * glint + 0.35 * Math.sin(hum) * Math.exp(-t * 26) + 0.16 * (air - slow) * Math.exp(-t * 30)) * Math.min(1, t / 0.003);
  }
  const echo = (i, seconds, gain) => { const k = i - Math.round(seconds * rate); return k < 0 ? 0 : dry[k] * gain; };
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const end = Math.min(1, (n - i) / (0.06 * rate));
    left[i] = (dry[i] + echo(i, 0.067, 0.16) + echo(i, 0.151, 0.07)) * end; right[i] = (dry[i] + echo(i, 0.093, 0.16) + echo(i, 0.187, 0.06)) * end;
    peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
  }
  for (let i = 0; i < n; i++) { left[i] /= peak; right[i] /= peak; }
  return [left, right];
}
let context, tone, last = 1;
const spread = (x) => (Math.random() * 2 - 1) * x;
export function tap() {
  context ??= new AudioContext({ latencyHint: 'interactive' });
  if (context.state === 'suspended') context.resume();
  if (!tone) {
    const sides = render(context.sampleRate);
    tone = context.createBuffer(2, sides[0].length, context.sampleRate); sides.forEach((s, i) => tone.copyToChannel(s, i));
  }
  // Never twice nearly the same pitch in a row
  let pitch; do pitch = 2 ** (spread(PITCH) / 12); while (Math.abs(pitch - last) < 0.006); last = pitch;
  const source = context.createBufferSource(), gain = context.createGain();
  source.buffer = tone; source.playbackRate.value = pitch; gain.gain.value = LOUD * 10 ** (spread(LEVEL) / 20);
  source.connect(gain).connect(context.destination); source.start();
}
