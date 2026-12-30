// The videos and stills for the car at half the screen's height (960 x 360): the decoder's and the graphics' work goes with
// the number of pixels. The pixel look's own strips are made by encode-car-pixel.mjs.
import { spawn } from 'node:child_process';
import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const [source, output] = process.argv.slice(2);
const files = (await readdir(source)).filter((file) => /\.(mp4|webp)$/.test(file) && file !== 'welcome-mask.mp4');
await mkdir(output, { recursive: true });

const scale = "scale='min(960,iw)':-2";
function encode(file) {
  const args = file.endsWith('.webp')
    ? ['-vf', `${scale}:flags=lanczos`, '-c:v', 'libwebp', '-quality', '85', '-frames:v', '1']
    : ['-map', '0:v:0', '-an', '-vf', `fps=24,${scale}:flags=fast_bilinear`, '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast',
      '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-crf', '23', '-maxrate', '1200k', '-bufsize', '1200k', '-g', '12', '-movflags', '+faststart'];
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', join(source, file), ...args, join(output, file)], { stdio: 'inherit' });
    ffmpeg.on('error', reject);
    ffmpeg.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg (${code}): ${file}`)));
  });
}

await Promise.all([0, 1].map(async (worker) => {
  for (let i = worker; i < files.length; i += 2) await encode(files[i]);
}));
await writeFile(join(output, 'list.json'), JSON.stringify(files));
