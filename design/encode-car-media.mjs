// The rendered clips at the launcher's real resolution: 128 x 48, 6 pictures a second, one palette of 16 colours.
// A clip becomes one PNG, its pictures stacked from top to bottom; the page draws them on a small canvas (player.js),
// so the car decodes no video at all.
import { spawn } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { W, H, FPS, PALETTE } from './pixel/spec.js';

const [source, output] = process.argv.slice(2);
const files = (await readdir(source)).filter((file) => /\.(mp4|webp)$/.test(file));
await mkdir(output, { recursive: true });
const run = (args, input) => new Promise((resolve, reject) => {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [input ? 'pipe' : 'ignore', 'pipe', 'inherit'] });
  const out = [];
  p.stdout.on('data', (d) => out.push(d));
  p.on('error', reject);
  p.on('close', (code) => code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`ffmpeg (${code}): ${args.join(' ')}`)));
  if (input) p.stdin.end(input);
});

// The palette as a 16 x 16 picture, which paletteuse wants
const pixels = Buffer.alloc(256 * 3);
for (let i = 0; i < 256; i++) pixels.write(PALETTE[Math.min(i, PALETTE.length - 1)], i * 3, 'hex');
const paletteFile = join(output, 'palette.ppm');
await writeFile(paletteFile, Buffer.concat([Buffer.from('P6\n16 16\n255\n'), pixels]));

const clips = {};
/** The pictures of a clip as raw RGB at the art's size. */
const small = (file, filters) => run(['-i', join(source, file), '-vf', `${file.endsWith('.webp') ? '' : `fps=${FPS},`}scale=${W}:${H}:flags=area,${filters},format=rgb24`, '-f', 'rawvideo', '-']);
const lum = (b, i) => 0.3 * b[i] + 0.59 * b[i + 1] + 0.11 * b[i + 2];
const hex = (c) => Buffer.from(c, 'hex');
/** By night the car's dark paint is as dark as the ground: its shape is taken from the same picture by day, where it
 *  stands out, and its greys are lifted onto their own steps, with an edge light round it. */
async function carved(file, night) {
  const day = await small(file.replace('-night.', '-day.'), 'unsharp=3:3:0.5'), out = Buffer.from(night), size = W * H * 3;
  const steps = [[20, '30364b'], [40, '4a5270'], [75, '6e7896'], [120, '9ca5bb'], [180, 'cfd5e1'], [256, 'ffffff']].map(([to, c]) => [to, hex(c)]);
  for (let at = 0; at + size <= Math.min(night.length, day.length); at += size) {
    const car = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const row = at + y * W * 3, ground = (lum(day, row) + lum(day, row + (W - 1) * 3)) / 2;
      for (let x = 0; x < W; x++) car[y * W + x] = ground - lum(day, row + x * 3) > 150 ? 1 : 0;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const n = y * W + x, i = at + n * 3;
      if (car[n]) {
        const red = night[i] > 70 && night[i] > night[i + 1] * 1.7;
        // Glass and tyres are near black by day too: they stay a step below the paint, so windows and wheels read
        const dark = lum(day, i) < 28 && lum(night, i) < 40;
        out.set(red ? hex('d9534a') : dark ? hex('1d2030') : steps.find(([to]) => lum(night, i) < to)[1], i);
      } else if ((y < H - 1 && car[n + W]) || (x && car[n - 1]) || (x < W - 1 && car[n + 1])) out.set(hex('6e7896'), i);
    }
  }
  return out;
}
async function encode(file) {
  const still = file.endsWith('.webp'), name = file.replace(/\.\w+$/, ''), night = name.endsWith('night');
  let raw = await small(file, night ? 'unsharp=5:5:1.0' : 'unsharp=3:3:0.6,eq=gamma=1.12:contrast=1.05:saturation=0.8');
  // The opening differs in its timing between the two looks, so there the day cannot lend its shape
  if (night && !name.startsWith('welcome') && files.includes(file.replace('-night.', '-day.'))) raw = await carved(file, raw);
  else if (night) raw = await small(file, 'unsharp=5:5:1.4,eq=gamma=1.6:contrast=1.15');
  const n = raw.length / (W * H * 3);
  await run(['-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H * n}`, '-i', '-', '-i', paletteFile,
    '-lavfi', 'paletteuse=dither=none', '-frames:v', '1', '-c:v', 'png', '-pred', 'none', '-compression_level', '9', join(output, `${still ? 'still-' : ''}${name}.png`)], raw);
  clips[`${still ? 'still-' : ''}${name}`] = n;
}
await Promise.all([0, 1, 2, 3].map(async (worker) => {
  for (let i = worker; i < files.length; i += 4) await encode(files[i]);
}));
await writeFile(join(output, 'list.json'), JSON.stringify(Object.fromEntries(Object.entries(clips).sort())));
