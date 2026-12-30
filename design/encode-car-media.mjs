import { spawn } from 'node:child_process';
import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

const [source, output] = process.argv.slice(2);
const clips = (await readdir(source)).filter((file) => file.endsWith('.mp4'));
await mkdir(output, { recursive: true });

function encode(file) {
  // Fast road scenes and the smaller split panel can use a lighter decoder workload.
  const width = /^(beside|rush|fast)(-|\.)/.test(file) ? 768 : 960;
  return new Promise((resolve, reject) => {
    const ffmpeg = spawn('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-threads', '2', '-i', join(source, file),
      '-map', '0:v:0', '-an', '-vf', `fps=24,scale='min(${width},iw)':-2:flags=fast_bilinear`,
      '-filter_threads', '2', '-c:v', 'libx264', '-threads', '2', '-preset', 'veryfast',
      '-profile:v', 'baseline', '-pix_fmt', 'yuv420p', '-crf', '23', '-maxrate', '1200k',
      '-bufsize', '1200k', '-g', '12', '-movflags', '+faststart', join(output, file),
    ], { stdio: 'inherit' });
    ffmpeg.on('error', reject);
    ffmpeg.on('exit', (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg (${code}): ${file}`)));
  });
}

await Promise.all([0, 1].map(async (worker) => {
  for (let i = worker; i < clips.length; i += 2) await encode(clips[i]);
}));
