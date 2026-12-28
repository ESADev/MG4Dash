// The key sound: a soft, low swell. A round tone glides up a little, its fifth follows quietly and two faint echoes, one on
// each side, give it a room. Everything stays under about 500 Hz: nothing in it is sharp. Each press differs slightly.
const LENGTH = 0.36, LOUD = 0.17, PITCH = 0.5, LEVEL = 0.4; // seconds, gain, and the variation in semitones and decibels
/** Left and right samples, loudest at 1. */
export function render(rate) {
  const n = Math.round(LENGTH * rate), dry = new Float32Array(n), left = new Float32Array(n), right = new Float32Array(n), turn = 2 * Math.PI / rate;
  let low = 0, fifth = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate, late = Math.max(0, t - 0.03), rise = 1 - Math.exp(-t * 45);
    low += turn * (196 + 50 * rise); fifth += turn * 370;
    // Both begin gently, over a hundredth of a second: a sudden start is what clicks
    const swell = (x, s) => { const e = Math.min(1, x / s); return e * e * (3 - 2 * e); };
    dry[i] = Math.sin(low) * swell(t, 0.012) * Math.exp(-t * 19) + 0.2 * Math.sin(fifth) * swell(late, 0.03) * Math.exp(-late * 16);
  }
  const echo = (i, seconds, gain) => { const k = i - Math.round(seconds * rate); return k < 0 ? 0 : dry[k] * gain; };
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const end = Math.min(1, (n - i) / (0.06 * rate));
    left[i] = (dry[i] + echo(i, 0.071, 0.13) + echo(i, 0.149, 0.05)) * end; right[i] = (dry[i] + echo(i, 0.093, 0.13) + echo(i, 0.181, 0.05)) * end;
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
