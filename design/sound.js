// One soft key sound: a short round tone with a little tick at its start. Each press differs slightly, as a real key does.
const LENGTH = 0.16, LOUD = 0.2, PITCH = 0.7, LEVEL = 0.4; // seconds, gain, and the variation in semitones and decibels
let context, tone, last = 1;
function make(rate) {
  const n = Math.round(LENGTH * rate), buffer = context.createBuffer(1, n, rate), d = buffer.getChannelData(0);
  let phase = 0, dull = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += 2 * Math.PI * (430 + 150 * Math.exp(-t * 60)) / rate;
    dull += (Math.random() * 2 - 1 - dull) * 0.22;
    const body = Math.sin(phase) * Math.exp(-t * 36) + 0.22 * Math.sin(phase * 2.01) * Math.exp(-t * 80);
    d[i] = (body + dull * 0.9 * Math.exp(-t * 520)) * Math.min(1, t / 0.0015) * Math.min(1, (LENGTH - t) / 0.02);
  }
  return buffer;
}
const spread = (x) => (Math.random() * 2 - 1) * x;
export function tap() {
  context ??= new AudioContext({ latencyHint: 'interactive' });
  if (context.state === 'suspended') context.resume();
  tone ??= make(context.sampleRate);
  // Never twice nearly the same pitch in a row
  let pitch; do pitch = 2 ** (spread(PITCH) / 12); while (Math.abs(pitch - last) < 0.006); last = pitch;
  const source = context.createBufferSource(), gain = context.createGain();
  source.buffer = tone; source.playbackRate.value = pitch; gain.gain.value = LOUD * 10 ** (spread(LEVEL) / 20);
  source.connect(gain).connect(context.destination); source.start();
}
