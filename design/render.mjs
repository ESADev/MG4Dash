// node render.mjs [draft|final] [only,these,clips]   The preview server has to be running.
// Same clips, same lengths either way; only the size and the compression differ.
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
const [quality = 'draft', only = ''] = process.argv.slice(2), wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', began = Date.now();
async function run(look, port) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'mg4-render-'));
  const p = spawn(chrome, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--enable-gpu', '--use-angle=d3d11', '--no-first-run', `http://localhost:8792/render.html?look=${look}&quality=${quality}${only && `&only=${only}`}`], { stdio: 'ignore' });
  try {
    let page; for (let i = 0; i < 80 && !page; i++) { await wait(250); page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.url.includes('render.html'))).catch(() => null); }
    if (!page) throw new Error('Chrome did not start');
    const ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
    let n = 0; const read = (expression) => new Promise((r) => { const id = ++n; const on = (m) => { const d = JSON.parse(m.data); if (d.id === id) { ws.removeEventListener('message', on); r(d.result?.result?.value); } }; ws.addEventListener('message', on); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression, returnByValue: true } })); });
    for (let shown = 0; ; await wait(500)) {
      const [ok, bad, progress] = JSON.parse(await read('JSON.stringify([!!window.finished, window.failed || "", window.progress || ""])'));
      if (bad) throw new Error(bad);
      if (ok) break;
      if (Date.now() - shown > 10000) { shown = Date.now(); console.log(look, progress); }
    }
    console.log(look, 'done', Math.round((Date.now() - began) / 1000), 's');
    ws.close();
  } finally { p.kill(); await wait(500); await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }).catch(() => {}); }
}
const results = await Promise.allSettled([run('night', 9351), run('day', 9352)]);
for (const r of results) if (r.status === 'rejected') { console.error(r.reason); process.exitCode = 1; }
