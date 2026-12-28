// Local design preview of the launcher. Listens on this computer only.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url)), port = Number(process.env.PORT || 8792);
const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp4': 'video/mp4' };
const safe = /^[a-z]+(-[a-z]+)*$/, runs = new Map();
const body = async (req) => { const parts = []; for await (const p of req) parts.push(p); return Buffer.concat(parts); };
const raw = (url) => ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', url.searchParams.get('size') === '960x360' ? '960x360' : '1920x720'];
const color = ['-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'];
/** Key frames are close together, because a turned-back move continues in the middle of the reversed clip. */
const h264 = (url) => ['-c:v', 'libx264', ...(url.searchParams.get('quality') === 'final' ? ['-preset', 'medium', '-crf', '17'] : ['-preset', 'veryfast', '-crf', '23']), '-g', '15', '-bf', '0', '-movflags', '+faststart'];
const done = async (p) => { const [code] = await once(p, 'close'); if (code) throw new Error(`ffmpeg ${code}`); };
const file = (name) => path.join(root, 'media', name);

async function render(req, url) {
  const name = url.searchParams.get('name') || '';
  if (!safe.test(name)) throw new Error('bad name');
  const data = await body(req);
  await mkdir(path.join(root, 'media'), { recursive: true });
  if (url.pathname === '/render/anchors') return writeFile(file('anchors.json'), JSON.stringify(JSON.parse(data)));
  if (url.pathname === '/render/still') {
    const p = spawn('ffmpeg', [...raw(url), '-i', '-', '-vf', 'vflip', '-c:v', 'libwebp', '-quality', '94', file(`${name}.webp`)], { stdio: ['pipe', 'ignore', 'inherit'] });
    p.stdin.end(data);
    return done(p);
  }
  if (url.pathname === '/render/start') {
    const p = spawn('ffmpeg', [...raw(url), '-r', url.searchParams.get('fps') === '30' ? '30' : '60', '-i', '-', '-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv',
      ...color, ...h264(url), file(`${name}.mp4`)], { stdio: ['pipe', 'ignore', 'inherit'] });
    runs.get(name)?.kill();
    runs.set(name, p);
    return;
  }
  const p = runs.get(name);
  if (!p) throw new Error('not started');
  if (url.pathname === '/render/frame') { if (!p.stdin.write(data)) await once(p.stdin, 'drain'); return; }
  if (url.pathname === '/render/end') {
    runs.delete(name);
    p.stdin.end();
    await done(p);
    const back = url.searchParams.get('back');
    if (back && safe.test(back)) await done(spawn('ffmpeg', ['-loglevel', 'error', '-y', '-i', file(`${name}.mp4`), '-vf', 'reverse', ...color, ...h264(url), file(`${back}.mp4`)], { stdio: ['ignore', 'ignore', 'inherit'] }));
  }
}

process.on('exit', () => { for (const p of runs.values()) p.kill(); });
http.createServer(async (req, res) => {
  const end = (code, type, data, more) => res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...more }).end(data);
  if (!hosts.has(req.headers.host)) return end(403, 'text/plain', 'forbidden');
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'POST') {
      if (!hosts.has((req.headers.origin || '').replace('http://', ''))) return end(403, 'text/plain', 'forbidden');
      await render(req, url);
      return end(200, 'text/plain', 'ok');
    }
    if (url.pathname === '/media/list.json') return end(200, types['.json'], JSON.stringify((await readdir(path.join(root, 'media'))).filter((f) => /\.(mp4|webp)$/.test(f))));
    if (url.pathname === '/monitor') {
      const p = spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(root, 'monitor.ps1')], { stdio: ['ignore', 'pipe', 'ignore'] });
      return end(200, types['.json'], (await body(p.stdout)).toString().trim() || '[]');
    }
    const target = path.join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!target.startsWith(root + path.sep)) return end(403, 'text/plain', 'forbidden');
    end(200, types[path.extname(target)] || 'application/octet-stream', await readFile(target));
  } catch (e) { end(e.code === 'ENOENT' ? 404 : 500, 'text/plain', String(e.message)); }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
