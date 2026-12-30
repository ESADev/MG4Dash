// Draws the launcher's own bitmap font (pixel.ttf) from the rows below: 5 x 7 capitals, tall pixels.
// Run after a change: node pixel/font.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Each glyph: rows from the top, '/' between them. 7 rows stand on the line; more rows go below it.
const G = {
  A: '.###./#...#/#...#/#####/#...#/#...#/#...#', B: '####./#...#/#...#/####./#...#/#...#/####.', C: '.###./#...#/#..../#..../#..../#...#/.###.',
  D: '####./#...#/#...#/#...#/#...#/#...#/####.', E: '#####/#..../#..../####./#..../#..../#####', F: '#####/#..../#..../####./#..../#..../#....',
  G: '.###./#...#/#..../#.###/#...#/#...#/.###.', H: '#...#/#...#/#...#/#####/#...#/#...#/#...#', I: '###/.#./.#./.#./.#./.#./###',
  J: '..###/...#./...#./...#./...#./#..#./.##..', K: '#...#/#..#./#.#../##.../#.#../#..#./#...#', L: '#..../#..../#..../#..../#..../#..../#####',
  M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#', N: '#...#/#...#/##..#/#.#.#/#..##/#...#/#...#', O: '.###./#...#/#...#/#...#/#...#/#...#/.###.',
  P: '####./#...#/#...#/####./#..../#..../#....', Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#', R: '####./#...#/#...#/####./#.#../#..#./#...#',
  S: '.####/#..../#..../.###./....#/....#/####.', T: '#####/..#../..#../..#../..#../..#../..#..', U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.',
  V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..', W: '#...#/#...#/#...#/#.#.#/#.#.#/#.#.#/.#.#.', X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
  Y: '#...#/#...#/.#.#./..#../..#../..#../..#..', Z: '#####/....#/...#./..#../.#.../#..../#####',
  a: '..../..../.##./...#/.###/#..#/.###', b: '#.../#.../###./#..#/#..#/#..#/###.', c: '..../..../.###/#.../#.../#.../.###', d: '...#/...#/.###/#..#/#..#/#..#/.###',
  e: '..../..../.##./#..#/####/#.../.###', f: '..##/.#../###./.#../.#../.#../.#..', g: '..../..../.###/#..#/#..#/#..#/.###/...#/.##.', h: '#.../#.../###./#..#/#..#/#..#/#..#',
  i: '#/./#/#/#/#/#', j: '..#/.../..#/..#/..#/..#/..#/..#/##.', k: '#.../#.../#..#/#.#./##../#.#./#..#', l: '#./#./#./#./#./#./.#',
  m: '...../...../##.#./#.#.#/#.#.#/#.#.#/#.#.#', n: '..../..../###./#..#/#..#/#..#/#..#', o: '..../..../.##./#..#/#..#/#..#/.##.', p: '..../..../###./#..#/#..#/#..#/###./#.../#...',
  q: '..../..../.###/#..#/#..#/#..#/.###/...#/...#', r: '.../.../#.#/##./#../#../#..', s: '..../..../.###/#.../.##./...#/###.', t: '.#./.#./###/.#./.#./.#./..#',
  u: '..../..../#..#/#..#/#..#/#..#/.###', v: '...../...../#...#/#...#/#...#/.#.#./..#..', w: '...../...../#...#/#.#.#/#.#.#/#.#.#/.#.#.', x: '..../..../#..#/#..#/.##./#..#/#..#',
  y: '..../..../#..#/#..#/#..#/#..#/.###/...#/.##.', z: '..../..../####/...#/.##./#.../####',
  0: '.##./#..#/#.##/##.#/#..#/#..#/.##.', 1: '.#../##../.#../.#../.#../.#../###.', 2: '.##./#..#/...#/..#./.#../#.../####', 3: '###./...#/...#/.##./...#/...#/###.',
  4: '..#./.##./#.#./#.#./####/..#./..#.', 5: '####/#.../###./...#/...#/#..#/.##.', 6: '.##./#.../#.../###./#..#/#..#/.##.', 7: '####/...#/..#./..#./.#../.#../.#..',
  8: '.##./#..#/#..#/.##./#..#/#..#/.##.', 9: '.##./#..#/#..#/.###/...#/...#/.##.',
  ' ': '.../.../.../.../.../.../...', '.': '././././././#', ',': '../../../../../.#/.#/#.', ':': './././#/././#', ';': '../../../.#/../../.#/#.', '!': '#/#/#/#/#/./#', '?': '.##./#..#/...#/..#./.#../..../.#..',
  "'": '#/#/./././././.', '’': '#/#/./././././.', '"': '#.#/#.#/.../.../.../.../...', '-': '.../.../.../###/.../.../...', '–': '..../..../..../####/..../..../....', '—': '...../...../...../#####/...../...../.....',
  '+': '.../.../.#./###/.#./.../...', '=': '.../.../###/.../###/.../...', '/': '...#/...#/..#./..#./.#../#.../#...', '\\': '#.../#.../.#../..#./..#./...#/...#',
  '(': '.#/#./#./#./#./#./.#', ')': '#./.#/.#/.#/.#/.#/#.', '[': '##/#./#./#./#./#./##', ']': '##/.#/.#/.#/.#/.#/##', '%': '##..#/##.#./...#./..#../.#.../.#.##/#..##',
  '°': '.#./#.#/.#./.../.../.../...', '·': './././#/././.', '•': '../../##/##/../../..', '…': '...../...../...../...../...../...../#.#.#', '&': '.##../#..#./#.#../.#.../#.#.#/#..#./.##.#',
  '#': '.#.#./.#.#./#####/.#.#./#####/.#.#./.#.#.', '*': '.../#.#/.#./#.#/.../.../...', '<': '..#/.#./#../.#./..#/.../...', '>': '#../.#./..#/.#./#../.../...', _: '..../..../..../..../..../..../####',
  '|': '#/#/#/#/#/#/#', '×': '...../...../#...#/.#.#./..#../.#.#./#...#', '→': '...../..#../...#./#####/...#./..#../.....', '←': '...../..#../.#.../#####/.#.../..#../.....',
  '₺': '.#.../.#.#./.##../##.../.#..#/.#..#/.###.',
};
// Turkish and the circumflex: a mark above (rows 1-2 over a capital, or in a small letter's two empty rows) or below
const rows = Object.fromEntries(Object.entries(G).map(([c, s]) => [c, { r: s.split('/'), up: 0 }]));
const centre = (mark, w) => mark.map((m) => { const left = Math.max(0, Math.floor((w - m.length) / 2)); return ('.'.repeat(left) + m).padEnd(w, '.').slice(0, w); });
const MARKS = { dot: ['#'], dots: ['#.#'], breve: ['#..#', '.##.'], hat: ['.#.', '#.#'] };
for (const [c, base, mark] of [['İ', 'I', 'dot'], ['Ö', 'O', 'dots'], ['Ü', 'U', 'dots'], ['ö', 'o', 'dots'], ['ü', 'u', 'dots'], ['Ğ', 'G', 'breve'], ['ğ', 'g', 'breve'],
  ['â', 'a', 'hat'], ['î', 'ı', 'hat'], ['û', 'u', 'hat'], ['Â', 'A', 'hat']]) {
  if (!rows['ı']) rows['ı'] = { r: ['...', '...', '##.', '.#.', '.#.', '.#.', '###'], up: 0 };
  const g = rows[base], w = Math.max(g.r[0].length, MARKS[mark][0].length), wide = centre(g.r, w), m = centre(MARKS[mark], w), capital = base !== base.toLowerCase() && base !== 'ı';
  if (capital) rows[c] = { r: [...m, '.'.repeat(w), ...wide], up: m.length + 1 };
  else { const r = [...wide]; r.splice(2 - m.length, m.length, ...m); rows[c] = { r, up: 0 }; }
}
for (const [c, base] of [['Ç', 'C'], ['ç', 'c'], ['Ş', 'S'], ['ş', 's']]) { const g = rows[base], w = g.r[0].length; rows[c] = { r: [...g.r, ...centre(['.#.', '##.'], w)], up: 0 }; }

// ── A TrueType file, by hand ─────────────────────────────────────────────────
const PX = 85, PY = 128, EM = 1024;                        // a pixel is two thirds as wide as it is high; 8 rows are one em
const u16 = (...v) => Buffer.from(v.flatMap((n) => [(n >> 8) & 255, n & 255])), u32 = (...v) => Buffer.concat(v.map((n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; }));
const chars = Object.keys(rows).sort((a, b) => a.codePointAt(0) - b.codePointAt(0));
const glyphs = [{ rects: [], adv: 4 * PX }, ...chars.map((c) => {
  const { r, up } = rows[c], rects = [];
  r.forEach((line, y) => { for (const m of line.matchAll(/#+/g)) { const top = (7 + up - y) * PY; rects.push([m.index * PX, top - PY, (m.index + m[0].length) * PX, top]); } });
  return { rects, adv: (r[0].length + 1) * PX };
})];
const glyf = [], loca = [0];
for (const g of glyphs) {
  let data = Buffer.alloc(0);
  if (g.rects.length) {
    const box = [0, 1].map((i) => Math.min(...g.rects.map((r) => r[i]))).concat([2, 3].map((i) => Math.max(...g.rects.map((r) => r[i]))));
    const points = g.rects.flatMap(([a, b, c, d]) => [[a, b], [a, d], [c, d], [c, b]]);
    let px = 0, py = 0; const dx = [], dy = [];
    for (const [x, y] of points) { dx.push(x - px); dy.push(y - py); px = x; py = y; }
    data = Buffer.concat([u16(g.rects.length, ...box), u16(...g.rects.map((_, i) => i * 4 + 3)), u16(0), Buffer.from(points.map(() => 1)), u16(...dx), u16(...dy)]);
    if (data.length % 4) data = Buffer.concat([data, Buffer.alloc(4 - data.length % 4)]);
  }
  glyf.push(data); loca.push(loca.at(-1) + data.length);
}
const n = glyphs.length, maxAdv = Math.max(...glyphs.map((g) => g.adv)), top = 10 * PY, low = -2 * PY;
const seg = chars.map((c, i) => [c.codePointAt(0), (i + 1 - c.codePointAt(0)) & 0xffff]).concat([[0xffff, 1]]), sc = seg.length, pow = 2 ** Math.floor(Math.log2(sc));
const sub = Buffer.concat([u16(4, 16 + sc * 8, 0, sc * 2, pow * 2, Math.log2(pow), (sc - pow) * 2), u16(...seg.map((s) => s[0])), u16(0), u16(...seg.map((s) => s[0])), u16(...seg.map((s) => s[1])), u16(...seg.map(() => 0))]);
const names = [[1, 'MG4 Pixel'], [2, 'Regular'], [4, 'MG4 Pixel'], [6, 'MG4Pixel']].map(([id, s]) => [id, Buffer.from(s, 'utf16le').swap16()]);
let off = 0; const records = names.map(([id, b]) => { const r = u16(3, 1, 0x409, id, b.length, off); off += b.length; return r; });
const tables = {
  'OS/2': Buffer.concat([u16(4, 5 * PX, 400, 5, 0, 512, 512, 0, 128, 512, 512, 0, 384, 64, 448, 0), Buffer.alloc(10), u32(3, 0, 0, 0), Buffer.from('MG4 '), u16(0x40, chars[0].codePointAt(0), 0xffff, 7 * PY, low, 0, top, -low), u32(1, 0), u16(5 * PY, 7 * PY, 0, 32, 1)]),
  cmap: Buffer.concat([u16(0, 1, 3, 1), u32(12), sub]),
  glyf: Buffer.concat(glyf),
  head: Buffer.concat([u32(0x10000, 0x10000, 0, 0x5f0f3cf5), u16(3, EM), Buffer.alloc(16), u16(0, low, maxAdv, top, 0, 8, 2, 1, 0)]),
  hhea: Buffer.concat([u32(0x10000), u16(7 * PY + 64, -PY - 64, 0, maxAdv, 0, 0, maxAdv, 1, 0, 0, 0, 0, 0, 0, 0, n)]),
  hmtx: Buffer.concat(glyphs.map((g) => u16(g.adv, g.rects.length ? Math.min(...g.rects.map((r) => r[0])) : 0))),
  loca: u32(...loca),
  maxp: Buffer.concat([u32(0x10000), u16(n, 256, 64, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]),
  name: Buffer.concat([u16(0, names.length, 6 + names.length * 12), ...records, ...names.map((x) => x[1])]),
  post: Buffer.concat([u32(0x30000, 0), u16(0, 0), u32(0, 0, 0, 0, 0)]),
};
const tags = Object.keys(tables), pad = (b) => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]);
const sum = (b) => { const p = pad(b); let s = 0; for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s; };
let at = 12 + tags.length * 16; const power = 2 ** Math.floor(Math.log2(tags.length));
const dir = tags.map((t) => { const e = Buffer.concat([Buffer.from(t), u32(sum(tables[t]), at, tables[t].length)]); at += pad(tables[t]).length; return e; });
const font = Buffer.concat([u32(0x10000), u16(tags.length, power * 16, Math.log2(power), tags.length * 16 - power * 16), ...dir, ...tags.map((t) => pad(tables[t]))]);
const headAt = font.readUInt32BE(12 + tags.indexOf('head') * 16 + 8);
font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, headAt + 8);
writeFileSync(fileURLToPath(new URL('../pixel.ttf', import.meta.url)), font);
console.log(`${chars.length} glyphs, ${font.length} bytes`);
