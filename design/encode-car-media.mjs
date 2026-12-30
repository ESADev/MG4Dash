import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const [source, output] = process.argv.slice(2);
const clips = (await readdir(source)).filter((file) => /\.(mp4|webp)$/.test(file));
await mkdir(output, { recursive: true });

function encode(file) {
  const still = file.endsWith('.webp');
  const palette = `${still ? '' : 'fps=8,'}scale=192:72:flags=area,eq=gamma=1.18:saturation=1.16,unsharp=3:3:0.65,`
    + 'split[base][colors];[colors]palettegen=max_colors=24:reserve_transparent=0[palette];'
    + '[base][palette]paletteuse=dither=none[pixel]';
  const codec = still ? ['-frames:v', '1', '-c:v', 'libwebp', '-lossless', '1'] : [
    '-c:v', 'libx264', '-threads', '2', '-preset', 'slow', '-profile:v', 'baseline',
    '-pix_fmt', 'yuv420p', '-crf', '14', '-g', '8', '-movflags', '+faststart',
  ];
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-threads', '2', '-filter_complex_threads', '1',
      '-i', join(source, file), '-filter_complex', palette, '-map', '[pixel]', '-an',
      ...codec, join(output, file),
    ], { stdio: 'inherit' });
    ffmpeg.on('error', reject);
    ffmpeg.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg (${code}): ${file}`)));
  });
}

await Promise.all([0, 1].map(async (worker) => {
  for (let i = worker; i < clips.length; i += 2) await encode(clips[i]);
}));
