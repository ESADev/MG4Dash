// Every icon on a 12 x 12 grid. The launcher's own symbols are drawn here; the Lucide ones are brought down
// to the same grid when the page loads, so no smooth line stays on the screen.
const N = 12;
/** '#' rows to rectangles. */
const rects = (rows) => rows.split('/').map((r, y) => [...r.matchAll(/#+/g)].map((m) => `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1"/>`).join('')).join('');
const svg = (cls, body) => `<svg class="s ${cls}" viewBox="0 0 ${N} ${N}" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true">${body}</svg>`;
const g = (cls, rows) => `<g class="${cls}">${rects(rows)}</g>`;
const waves = g('waves', '............/........#.#./.......#.#../........#.#./.......#.#..');
export const SEAT = svg('seat', rects('.##........./.###......../..##......../..##......../..###......./...##......./...#######../...########./....#######./....#....#../....#....#..') + waves);
export const HELM = svg('helm', rects('....####..../..##....##../.#........#./.#........#./##########.#/#...####...#/#....##....#/.#...##...#./.#...##...#./..##.##.##../....####....'));
export const BATTERY_HEAT = svg('battery-heat-symbol', rects('............/............/##########../#........#../#........###/#........###/#........###/#........#../##########..') + g('battery-heat-coil', '............/............/............/............/...#..#...../..#.##.#..../.#..#..#....'));
export const PLAY = svg('pp', g('a', '............/..##......../..####....../..######..../..########../..########../..######..../..####....../..##........') + g('b', '............/..###..###../..###..###../..###..###../..###..###../..###..###../..###..###../..###..###../..###..###..'));
export const LOCK = svg('lock', g('shackle', '....####..../...#....#.../...#....#.../...#....#...') + rects('............/............/............/............/..########../..########../..###..###../..###..###../..########../..########..'));
export const FOG = svg('fog', rects('............/..###......./.####..####./#####......./#####..####./#####......./#####..####./.####......./..###..####.'));
export const STAR = `<svg class="star" viewBox="0 0 ${N} ${N}" shape-rendering="crispEdges" aria-hidden="true">${rects('.....##...../.....##...../....####..../############/.##########./..########../...######.../..########../..###..###../.##......##.')}</svg>`;

/** The icons met all day, drawn by hand: a thin line brought down to 12 dots turns to mush. */
const HAND = {
  house: '.....##...../....####..../...##..##.../..##....##../.##......##./############/.#........#./.#...##...#./.#...##...#./.#...##...#./.#...##...#./.##########.',
  fan: '....####..../....####..../.....##...../##...##...../###..##...../############/############/.....##..###/.....##...##/.....##...../....####..../....####....',
  smartphone: '...######.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#....#.../...#.##.#.../...######.../............',
  zap: '......###.../.....###..../....###...../...###....../..########../.########.../......###.../.....###..../....###...../...##......./..##......../............',
  car: '............/............/...######.../..#..#...#../.#...#....#./############/############/##..####..##/.#..#..#..#./..##....##../............/............',
  phone: '..###......./.#...#....../.#...#....../.#..#......./.#..#......./.##..#....../..#...#.##../..##...#..#./...##.....#./....##....#./......#####./............',
  'layout-grid': '............/.####..####./.####..####./.####..####./.####..####./............/............/.####..####./.####..####./.####..####./.####..####./............',
  settings: '.....##...../..#.####.#../.##########./..###..###../.###....###./###......###/###......###/.###....###./..###..###../.##########./..#.####.#../.....##.....',
  snowflake: '.....##...../..#..##..#../...#.##.#.../.#..####..#./..#..##..#../############/############/..#..##..#../.#..####..#./...#.##.#.../..#..##..#../.....##.....',
};
/** Lucide icons named on the page, redrawn once each on the grid and laid over their own picture. */
const done = new Set(), sheet = document.head.appendChild(document.createElement('style'));
const put = (url, rows) => {
  const art = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${N} ${N}" width="120" height="120" shape-rendering="crispEdges">${rects(rows)}</svg>`;
  sheet.sheet.insertRule(`.i[style*="/${url.split('/').pop()}"]{--i:url("data:image/svg+xml,${encodeURIComponent(art)}")!important}`);
};
async function redraw(url) {
  const hand = HAND[url.split('/').pop().replace('.svg', '')];
  if (hand) return put(url, hand);
  const img = new Image(); img.src = url; await img.decode();
  const c = new OffscreenCanvas(N * 8, N * 8).getContext('2d', { willReadFrequently: true });
  c.drawImage(img, 0, 0, N * 8, N * 8);
  const a = c.getImageData(0, 0, N * 8, N * 8).data, rows = [];
  // A cell is set when the line covers about a quarter of it
  for (let y = 0; y < N; y++) { let row = ''; for (let x = 0; x < N; x++) { let s = 0; for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) s += a[((y * 8 + j) * N * 8 + x * 8 + i) * 4 + 3]; row += s > 64 * 255 * 0.24 ? '#' : '.'; } rows.push(row); }
  put(url, rows.join('/'));
}
function scan() {
  for (const e of document.querySelectorAll('.i')) {
    const url = /url\("?([^")]+\.svg)/.exec(e.getAttribute('style'))?.[1];
    if (url && !done.has(url)) { done.add(url); redraw(url).catch(console.error); }
  }
}
new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
scan();
