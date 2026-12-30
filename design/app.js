// The launcher's interface over the rendered car. In a browser the car values are samples; in the launcher car.js brings the real ones.
import { createPlayer } from './player.js';
import { WELCOME_UI, OVERSCAN, HOME_Y } from './clips.js';
import { tap } from './sound.js';
import { car } from './car.js';
import { Track } from './motion.js';
import { PIXEL, SKINS, setSkin } from './skin.js';
// Pixel icons redraw the whole page on the grid: loaded only for that look
const dots = PIXEL ? await import('./pixel/icons.js') : null;
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const screen = $('#screen'), root = document.documentElement;
const ic = (n, size, more = '') => `<span class="i ${more}" style="--i:url(node_modules/lucide-static/icons/${n}.svg)${size ? `;width:${size}px;height:${size}px` : ''}"></span>`;
const svg = (cls, body) => `<svg class="s ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
// Icons with moving parts
const waves = '<g class="waves"><path d="M15.5 4c-1 1 1 2 0 3s1 2 0 3"/><path d="M19.5 4c-1 1 1 2 0 3s1 2 0 3"/></g>';
const SEAT_LINE = svg('seat', `<path d="M5.6 3.2c1.3-.5 2.7.2 3 1.500l1.9 8.300h5.800a2.2 2.2 0 0 1 2.2 2.200v1.800H9.200a3 3 0 0 1-2.9-2.300L4.3 5.600c-.2-1 .3-2 1.3-2.400Z"/><path d="M10 17v3.500M17 17v3.5"/>${waves}`);
const HELM_LINE = svg('helm', '<circle cx="12" cy="12" r="9"/><path d="M3.4 10.500c5-1.7 12.2-1.7 17.2 0M9.5 14.5 7.3 19.600M14.5 14.500l2.2 5.1"/><path d="M9 10.200v2.300a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2v-2.3"/>');
const BATTERY_HEAT_LINE = svg('battery-heat-symbol', '<rect x="2" y="6" width="17" height="12" rx="2"/><path d="M22 10v4"/><path class="battery-heat-coil" d="M5.5 12h1c.8-3 2-3 2.8 0s2 3 2.8 0 2-3 2.8 0h1.6"/>');
const PLAY_LINE = svg('pp', '<path class="a"/><path class="b"/>');
const LOCK_LINE = svg('lock', '<path class="shackle" d="M7 11V7a5 5 0 0 1 10 0v4"/><rect x="3" y="11" width="18" height="11" rx="2"/>');
const FOG_LINE = svg('fog', '<path d="M10 5C5.5 5 4 8.6 4 12s1.5 7 6 7ZM13 8h7M13 12h7M13 16h7M16.5 5.5c-1.4 1.6 1.4 2.4 0 4s1.4 2.4 0 4 1.4 2.4 0 4"/>');
const [SEAT, HELM, BATTERY_HEAT, PLAY, LOCK, FOG] = dots ? [dots.SEAT, dots.HELM, dots.BATTERY_HEAT, dots.PLAY, dots.LOCK, dots.FOG] : [SEAT_LINE, HELM_LINE, BATTERY_HEAT_LINE, PLAY_LINE, LOCK_LINE, FOG_LINE];
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const tr = (n, d = 1) => n.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const key = (id, icon, text, more = '') => `<button class="key" data-t="${id}" ${more}>${icon ? (icon[0] === '<' ? icon : ic(icon)) : ''}${text}</button>`;
const warmKey = (id, icon, text, name, levels) => `<button class="key warm" data-t="${id}" aria-label="${name}">${icon}${text}${levels ? `<span class="dots" data-level="${id}">${'<i></i>'.repeat(levels)}</span>` : ''}</button>`;
const at = (x, y, w, n, html, more = '') => `<div style="left:${x - 120}px;top:${y}px;${w ? `width:${w}px;` : ''}--n:${n};${more}">${html}</div>`;
const savedOutsideAt = Number(localStorage.getItem('outsideAt') ?? 5);
const outsideC = () => car ? car.outsideC : 9;
const outsidePrefix = '<span class="outside-prefix"><span data-v="outsideC"></span><span aria-hidden="true">–</span></span>';
const S = { theme: 'Otomatik', skin: PIXEL ? 'Piksel' : 'Normal', page: 'home', apps: false, split: false, connected: true, look: 'night', car: 'park', temp: 22, fan: 3, play: true, limit: 80, mode: 'Normal', power: 'Normal', steer: 'Normal', pedal: 'Normal', sheet: false, regen: 'Orta', side: 'media', song: 0, src: 'bt', music: false, soc: 78, speed: 0,
  stations: 'fav', tracks: 'all', current: 'Maksimum', chargeLock: false, paused: false, stock: false, hist: false, flip: true, sound: localStorage.getItem('sound') !== 'off',
  heatAt: clamp(Number(localStorage.getItem('heatAt')) || 35, 5, 100), outsideAt: clamp(Number.isFinite(savedOutsideAt) ? savedOutsideAt : 5, -20, 20), moving: false, fast: false, fastAt: clamp(Number(localStorage.getItem('fastAt')) || 100, 20, 150), scene: true,
  ac: true, oto: true, air: 1, arka: false, kd: 0, ks: 0, dir: false, serit: true, carp: true, hiz: false, kilit: true, sis: false, yuz: true, ayak: false, cam: false,
  engine: false, engineKey: localStorage.getItem('engineKey') !== 'off', cylinders: '4 silindir', engineVol: 100, profileKey: localStorage.getItem('profileKey') !== 'off', profile: 1, profileTab: '0' };
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
// A reload keeps the choice made in the form below the screen
// The theme follows the headlights (in the preview: the switch below the screen) unless one is chosen in the settings
const THEMES = { 'Açık': 'day', 'Koyu': 'night', 'Otomatik': null };
let theme = localStorage.getItem('theme'); if (!(theme in THEMES)) theme = 'Otomatik';
const chosenLook = () => THEMES[theme] ?? $('[name=look]:checked').value, setLook = (v) => { S.look = root.dataset.look = v; };
setLook(chosenLook());
let rate = 1;
/** A small movement on one element; `scale`, `rotate` and `translate` leave its own transform alone. */
const anim = (e, frames, ms, easing = 'cubic-bezier(.16,1,.3,1)', more) => { if (!e || reduced) return null; const a = e.animate(frames, { duration: ms, ...more, easing: PIXEL ? `steps(${Math.max(1, Math.round(ms * 6 / 1000))}, end)` : easing }); a.playbackRate = rate; return a; };

// ── Pages ────────────────────────────────────────────────────────────────────
// Title, artist, two colours and a light of the cover, seconds. A station has no length.
const SOURCES = {
  bt: { name: 'Bluetooth', icon: 'bluetooth', from: 'Telefondan çalıyor', items: [['Gün Batımı', 'Sahil Yolu', '#d8553a', '#7d2350', '#f3b25c', 214], ['Gece Hattı', 'Kuzey Işığı', '#2b6f8f', '#1c2c5e', '#9fe0d2', 187], ['Uzun Yol', 'Dört Mevsim', '#6b7f3a', '#234a3c', '#f0d77a', 243], ['Eski Liman', 'Sahil Yolu', '#8a5a44', '#3b2a3f', '#e9c7a0', 201], ['İlk Kar', 'Kuzey Işığı', '#7f95ab', '#33456b', '#eef3f6', 176]] },
  aa: { name: 'Android Auto', icon: 'navigation', from: 'Android Auto uygulamasından çalıyor', items: [['Yarım Kalan', 'Ada Vapuru', '#a8476f', '#3d2560', '#ffb38a', 198], ['Rüzgâr Payı', 'Ada Vapuru', '#2f8a7a', '#173f55', '#d7ec9a', 225], ['Akşamüstü', 'Mavi Oda', '#c9803a', '#6a2f3c', '#ffe1a6', 233]] },
  usb: { name: 'USB', icon: 'usb', from: 'USB bellekten çalıyor', items: [['Şehir Uyurken', 'Mavi Oda', '#4a5fa8', '#241f4d', '#f2a0b5', 262], ['Son Durak', 'Dört Mevsim', '#b34b3c', '#40202f', '#f6c56b', 219], ['Yayla', 'Taş Köprü', '#4f8f56', '#1f4640', '#e6eea2', 205], ['Dönüş', 'Taş Köprü', '#8c6bb0', '#36285a', '#f0c4de', 190]] },
  local: { name: 'Yerel', icon: 'hard-drive', from: 'Araç hafızasından çalıyor', items: [['Sabah Yolu', 'Sahil Yolu', '#3f7f8a', '#1c3450', '#d7ec9a', 204], ['Köprüden Önce', 'Mavi Oda', '#8a4f6b', '#2f2348', '#ffc9a0', 231]] },
  radio: { name: 'Radyo', icon: 'radio', from: 'Canlı yayın', items: [['Şehir FM', '94,3 MHz', '#c4513f', '#51222f', '#ffd08a'], ['Kıyı Radyo', '98,8 MHz', '#2e7f9c', '#17375a', '#bfe9e4'], ['Gece Caz', '101,6 MHz', '#8d6a35', '#3b2a35', '#f4d89a'], ['Haber 24', '105,2 MHz', '#5e7486', '#28384a', '#e4ecf0'], ['Anadolu Türkü', '88,4 MHz', '#a8583a', '#4a2a2c', '#f0c98c'], ['Klasik Dalga', '91,6 MHz', '#6b5a93', '#2a2747', '#e3d3f4'], ['Yol Radyo', '96,1 MHz', '#3f8a63', '#1c3f3c', '#d4efb8'], ['Pop Merkez', '103,7 MHz', '#c04a7c', '#4b2150', '#ffc2d0']].sort((a, b) => parseFloat(a[1]) - parseFloat(b[1])) },
};
// In the car nothing plays until the car says so
if (car) for (const s of Object.values(SOURCES)) s.items = [['', '', '#5a5f63', '#2b2e31', '#8b9196']];
const items = () => SOURCES[S.src].items, current = () => items()[S.song];
/** The favourite stations, by name. The list shows them, or every station; the skip keys move through what it shows. */
const favourites = new Set(JSON.parse(localStorage.getItem('stations') || '["Şehir FM","Gece Caz","Yol Radyo"]'));
const trackFavourites = new Set(JSON.parse(localStorage.getItem('trackFavourites') || '[]'));
const favouriteKey = (s) => S.src === 'radio' ? s[7] || s[0] : s[7] || JSON.stringify([S.src, s[0], s[1]]);
const isFavourite = (s) => (S.src === 'radio' ? favourites : trackFavourites).has(favouriteKey(s));
const shownSongs = () => items().map((_, i) => i).filter((i) => (S.src === 'radio' ? S.stations : S.tracks) === 'all' || isFavourite(items()[i]));
const firstSong = (src) => (src === 'radio' ? Math.max(0, SOURCES.radio.items.findIndex(([n]) => favourites.has(n))) : 0);
function nextSong(d) {
  const shown = shownSongs(), rows = shown.length ? shown : items().map((_, i) => i);
  return d > 0 ? rows.find((i) => i > S.song) ?? rows[0] : rows.findLast((i) => i < S.song) ?? rows.at(-1);
}
const STAR = dots?.STAR ?? '<svg class="star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.34l-5.7 2.99 1.09-6.34L2.78 9.5l6.37-.93z"/></svg>';
const RAIL = [['home', 'house', 'Ana ekran'], ['climate', 'fan', 'Klima'], ['energy', 'zap', 'Enerji'], ['vehicle', 'car', 'Araç'], ['phone', 'phone', 'Telefon'], ['apps', 'layout-grid', 'Uygulamalar']];
const play = `<button class="round" aria-label="Oynat ya da duraklat" data-a="play">${PLAY}</button>`;
const skip = (d) => `<button class="round" aria-label="${d < 0 ? 'Önceki' : 'Sonraki'}" data-a="skip:${d}">${ic(d < 0 ? 'skip-back' : 'skip-forward')}</button>`;
const song = '<div class="title"><b data-song="0"></b><span class="soft" data-song="1"></span></div>';
const heat = `<div class="row heat"><button class="round" aria-label="Isıyı azalt" data-a="temp:-1">${ic('minus')}</button><span class="temp" data-v="temp"></span><button class="round" aria-label="Isıyı artır" data-a="temp:1">${ic('plus')}</button></div>`;
const seg = (id, list) => `<div class="seg" data-seg="${id}"><i></i>${list.map((t) => `<button data-a="${id}:${t}">${t}${t === 'Özel' ? ic('sliders-horizontal', 24, 'more') : ''}</button>`).join('')}</div>`;
const MODES = ['Kar', 'Eko', 'Normal', 'Spor', 'Özel'];
// Where the air comes from. The car's own values and order, as in the app: CarBridge.setRecirc, nextRecirc.
const AIR = { 1: ['cloud', 'Dış hava'], 0: ['refresh-cw', 'İç hava'], 2: ['cloud-cog', 'Oto hava'] }, NEXT_AIR = { 1: 0, 0: 2, 2: 1 };
// The Custom mode's own settings. The three exist in the car (MG4Control: CustomDriveScale); power starts at Eco, the others at Comfort.
const CUSTOM = [['power', 'Güç', 'Eko'], ['steer', 'Direksiyon'], ['pedal', 'Fren pedalı']];
const sheet = () => `<div class="sheet" role="group" aria-label="Özel mod ayarları" inert><div class="sheet-head"><b>Özel mod</b><button class="round" aria-label="Özel mod ayarlarını kapat" data-a="closeSheet">${ic('x')}</button></div>
  ${CUSTOM.map(([id, t, low = 'Konfor']) => `<div class="sheet-row"><span>${t}</span>${seg(id, [low, 'Normal', 'Spor'])}</div>`).join('')}</div>`;
// The engine sound is MG4Zorst's: on or off (TOGGLE), its three main engines (SET_ENGINE r4t, r6, v8) and the general volume (SET_VOLUME).
const CYLINDERS = ['4 silindir', '6 silindir', 'V8'];
const engineSheet = () => `<div class="sheet engine-sheet" role="group" aria-label="Motor sesi ayarları" inert><div class="sheet-head"><b>Motor sesi</b><button class="round" aria-label="Motor sesi ayarlarını kapat" data-a="closeSheet">${ic('x')}</button></div>
  <button class="key" data-t="engine">${ic('power')}<span data-v="engine"></span></button>
  ${seg('cylinders', CYLINDERS)}${slide('engineVol', 'volume-2', 'Ses düzeyi', 0, 200, 5)}</div>`;
// The profile key: MG4Control's own profiles, two of them in turn. Each shows its name or, when one is chosen, an icon.
const PROFILE_ICONS = [['', 'İsim'], ['leaf', 'Yaprak'], ['rocket', 'Roket'], ['house', 'Ev'], ['briefcase', 'İş'], ['route', 'Yol'], ['snowflake', 'Kar'], ['users', 'Aile'], ['star', 'Yıldız']];
const profileNames = () => (car ? car.profiles?.names ?? [] : ['Konfor', 'Ekonomi', 'Spor', 'Kış', 'Uzun yol']);
// Until others are chosen, the first press shows a leaf and the second a rocket
const picked = JSON.parse(localStorage.getItem('profiles') || '[{},{}]').map((p, i) => ({ icon: ['leaf', 'rocket'][i], ...p }));
/** MG4Control applies its default at boot. The two saved button assignments still take precedence. */
function profiles() {
  const names = profileNames(), second = picked[1].name ?? (car?.profiles?.first || names[0]);
  return [{ ...picked[0], name: picked[0].name ?? names.find((n) => n !== second) }, { ...picked[1], name: second }];
}
const profileButton = '<button class="key" data-a="profile"></button>';
const engineButton = key('engine', 'engine', '', 'aria-label="Motor sesi"');
const seatButtons = [warmKey('kd', SEAT, '', 'Sürücü koltuğu ısıtma', 3), warmKey('dir', HELM, '', 'Direksiyon ısıtma', 1), warmKey('ks', SEAT.replace('s seat', 's seat flip'), '', 'Yolcu koltuğu ısıtma', 3)];
const profileSheet = () => `<div class="sheet profile-sheet" role="group" aria-label="Profil düğmesi ayarları" inert><div class="sheet-head"><b>Profil düğmesi</b><button class="round" aria-label="Profil ayarlarını kapat" data-a="closeSheet">${ic('x')}</button></div>
  <div class="seg" data-seg="profileTab"><i></i><button data-a="profileTab:0">İlk basış</button><button data-a="profileTab:1">İkinci basış</button></div>
  <div class="profile-choice"><div class="profile-list"></div><div class="profile-icons">${PROFILE_ICONS.map(([i, t]) => `<button class="key" data-a="profileIcon:${i}" aria-label="${i ? `${t} ikonu` : 'İsmini göster'}">${i ? ic(i, 40) : t}</button>`).join('')}</div></div></div>`;
const slide = (id, icon, text, min, max, step) => `<label class="slide slide-${id}"><em class="level"><i data-fill="${id}"></i></em>${id === 'fan' ? '<em class="flow"><u></u><u></u><u></u></em>' : ''}<span>${ic(icon, 0, id === 'fan' ? 'fan' : '')}${text}<b data-v="${id}"></b></span><input type="range" aria-label="${text}" data-r="${id}" min="${min}" max="${max}" step="${step}"></label>`;
const tyres = [
  ['fl', 'Ön sol', 252], ['fr', 'Ön sağ', 250],
  ['rl', 'Arka sol', 256], ['rr', 'Arka sağ', 254],
];
const auxVoltage = 13.8;
// Both faces stay in place during the wipe. Only the button carries the accessible name.
const connectionText = (connected) => connected ? 'Telefon bağlı' : 'Telefon bağlı değil';
const autoFace = (connected) => `<span class="aa-face" aria-hidden="true">
  ${ic('smartphone', 44)}<span><b>Android Auto</b><small>${connectionText(connected)}</small></span>
</span>`;
// The four labels match EnergyPage.currentLabels. Power and remaining time are demo values.
const acPower = { '6 A': 1.4, '8 A': 1.8, '16 A': 3.7, Maksimum: 7.2 };
const plugged = () => S.car === 'charge';
const charging = () => plugged() && (car ? car.charging : S.chargeLock && !S.paused && S.soc < S.limit);
const chargeState = () => !plugged() ? 'Kablo takılı değil' : S.soc >= S.limit ? 'Sınıra ulaşıldı' :
  !S.chargeLock ? 'Şarj kilidi açık' : S.paused ? 'Şarj durduruldu' : 'Şarj oluyor';
const chargeLimit = slide('limit', 'plug-zap', 'Şarj sınırı', 40, 100, 10);
// The editor takes the place of the three shortcuts, even on the narrowest split.
const batteryHeat = (home = false) => `<button class="key warm battery-heat" data-t="isit" aria-label="Bataryayı ısıt"${home ? ' data-home-heat inert' : ''}>${BATTERY_HEAT}${ic('circle-alert', 0, 'heat-warning')}<span class="battery-heat-label">Bataryayı ısıt</span></button>`;
const chargeTools = `<div class="charge-tools" role="group" aria-label="Şarj kontrolleri" inert>
  <div class="charge-actions">
    <button class="key" data-a="chargeRun"><span class="run-icon"></span><span data-v="runAction"></span></button>
    <button class="key" data-a="editLimit" aria-expanded="false"><b data-v="limit"></b>Sınır</button>
    <button class="key" data-a="chargeLock" aria-label="Şarj kilidi">${LOCK}<span data-v="lockShort"></span></button>
  </div>
  <div class="charge-editor" inert>${chargeLimit}<button class="key" data-a="closeLimit" aria-label="Şarj sınırını onayla">${ic('check')}</button></div>
</div>`;
const bars = [14, 15, 13, 12, 16, 19, 22, 18, 15, 13, 12, 11, 13, 14, 16, 15, 17, 21, 24, 19, 15, 13, 12, 14, 13];

$('#ui').innerHTML = `
<nav id="rail"><span class="thumb"></span>${RAIL.map(([p, i, t]) => `<button data-a="page:${p}" data-p="${p}" aria-label="${t}">${ic(i, 40)}</button>`).join('')}</nav>
<section class="page" data-page="home">
  ${at(168, 44, 0, 0, '<div class="clock" data-v="clock"></div><div class="soft" style="margin-top:10px"><span data-v="date"></span></div>')}
  ${at(168, 236, 330, 1, `<div class="swap"><div data-only="park charge"><div class="big"><span data-v="range"></span><small>km</small></div></div><div data-only="drive"><div class="big speed"><span data-v="speed"></span><small>km/sa</small></div></div></div>
     <div class="row home-bar-label"><span class="battery-bar-label">${outsidePrefix}<span><span data-v="soc"></span><span class="drive-range"> · <span data-v="range2"></span></span></span></span></div><div class="bar"><i data-soc></i></div>`)}
  ${at(168, 442, 330, 2, chargeTools)}
  ${at(168, 442, 330, 2, batteryHeat(true), 'z-index:1;pointer-events:none')}
  ${at(1440, 36, 432, 2, `<button class="auto" data-a="split">${autoFace(false)}${autoFace(true)}</button>`)}
  ${at(1440, 172, 432, 3, `<div class="player"><button class="row track" aria-label="Müzikçaları aç" data-a="music"><span class="cover"></span>${song}<span class="from" data-from></span></button><div class="bar"><i data-time></i></div><div class="row ctl">${skip(-1)}${play}${skip(1)}</div></div>`)}
  ${at(168, 572, 124, 4, profileButton, 'z-index:1')}
  ${at(0, 572, 124, 4, engineButton, 'left:var(--engine);z-index:1')}
  ${at(0, 572, 0, 4, `<div class="row">${heat}${key('ac', 'snowflake', 'A/C')}${key('oto', '', 'Oto')}<div class="manual">${slide('fan', 'fan', 'Fan', 0, 11, 1)}</div></div>`, 'left:var(--climate)').replace('<div style', '<div class="climate-box" style')}
  ${at(1440, 584, 432, 5, `<div class="heats">${seatButtons.join('')}</div>`)}
</section>
<section class="page" data-page="climate" style="--from:60px">
  ${at(944, 32, 928, 0, `<div class="row" style="justify-content:space-between"><h2>Klima</h2><span class="soft" data-v="air"></span></div>`)}
  ${at(944, 92, 928, 1, `<div class="row" style="justify-content:space-between"><button class="round" style="width:112px;height:112px" aria-label="Isıyı azalt" data-a="temp:-1">${ic('minus', 48)}</button><div class="big" style="font-size:130px"><span data-v="temp"></span></div><button class="round" style="width:112px;height:112px" aria-label="Isıyı artır" data-a="temp:1">${ic('plus', 48)}</button></div>`)}
  ${at(944, 232, 928, 2, slide('fan', 'fan', 'Fan', 0, 11, 1))}
  ${at(944, 352, 928, 3, `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:16px">${key('ac', 'snowflake', 'A/C')}${key('oto', '', 'Oto')}<button class="key air" data-a="air"></button>${key('arka', 'heater', 'Arka cam')}${key('cam', 'wind', 'Ön cam')}${key('yuz', 'arrow-up-right', 'Yüz')}${key('ayak', 'footprints', 'Ayak')}${warmKey('dir', HELM, 'Direksiyon', 'Direksiyon ısıtma')}</div>`)}
  ${at(944, 584, 928, 4, `<div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">${warmKey('kd', SEAT, 'Sürücü', 'Sürücü koltuğu ısıtma', 3)}${warmKey('ks', SEAT.replace('s seat', 's seat flip'), 'Yolcu', 'Yolcu koltuğu ısıtma', 3)}</div>`)}
</section>
<section class="page" data-page="energy" style="--from:60px">
  ${at(168, 48, 500, 0, '<h2>Enerji</h2>')}
  ${at(168, 584, 100, 1, key('hist', 'chart-column', '', 'aria-label="Son 50 km tüketimi göster" style="width:100px"'))}
  ${at(300, 600, 560, 0, `<div class="history" inert><div><span class="soft">Son 50 km</span><b data-v="histAvg"></b></div>
    <div class="chart"></div></div>`)}
  ${at(1184, 34, 688, 1, `<div class="energy-head"><div class="big"><span data-v="socn"></span><small>%</small></div>
    <div><b><span class="soft kw" data-v="kw"></span><span data-v="range"></span> km</b><span class="soft" data-v="chg"></span></div></div>
    <div class="bar"><i data-soc></i></div>`)}
  ${at(1184, 192, 688, 2, chargeLimit)}
  ${at(1184, 316, 688, 3, `<div class="energy-row">
    <div class="amp-picker">
      <button class="key" data-a="amps" aria-expanded="false" aria-controls="amp-options"><span>AC akımı</span><b data-v="current"></b>${ic('chevron-down', 30)}</button>
      <div id="amp-options" role="group" aria-label="AC şarj akımı" inert>${Object.keys(acPower).map(a => `<button class="key" data-a="current:${a}">${a}</button>`).join('')}</div>
    </div>
    <button class="key" data-a="chargeLock" aria-label="Şarj kilidi">${LOCK}<span data-v="lockAction"></span></button>
  </div>`, 'z-index:1')}
  ${at(1184, 440, 688, 4, `<div class="energy-row">
    <button class="key" data-a="startCharge">${ic('circle-play')}Şarjı başlat</button>
    <button class="key" data-a="stopCharge">${ic('circle-stop')}Şarjı bitir</button>
  </div>`)}
  ${at(1184, 584, 688, 5, `<div class="energy-row">${key('v2l', 'plug-zap', 'Dışarı güç ver')}${batteryHeat()}</div>`)}
</section>
<section class="page" data-page="vehicle" style="--from:60px">
  ${at(168, 48, 500, 0, '<h2>Araç</h2>')}
  <div class="pressures" style="--n:1"></div>
  ${at(982, 584, 260, 2, `<button class="key" style="width:100%" data-a="engineSheet" aria-expanded="false">${ic('engine')}Motor sesi</button>`)}
  ${at(168, 584, 260, 2, key('sis', FOG, 'Sis farı', 'style="width:100%"'))}
  ${at(550, 636, 310, 2, `<div class="row aux"><span class="row soft">${ic('battery-charging', 32)}Akü</span><b data-v="aux"></b></div>`)}
  ${at(1300, 36, 572, 1, `<div class="group-title">Sürüş modu</div>${seg('mode', MODES)}${sheet()}${engineSheet()}`, 'z-index:2')}
  ${at(1300, 198, 572, 2, `<div class="group-title">Geri kazanım</div>${seg('regen', ['Düşük', 'Orta', 'Yüksek', 'Oto'])}`)}
  ${at(1300, 356, 572, 3, `<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">${key('tek', '', 'Tek pedal')}${key('serit', 'route', 'Şerit takip')}${key('carp', 'shield', 'Çarpışma')}${key('hiz', 'gauge', 'Hız uyarısı')}${key('kilit', LOCK, '<span data-v="kilit"></span>')}${key('kam', 'camera', '360° kamera')}</div>`)}
</section>
<section class="page" data-page="settings" style="--from:60px">
  ${at(1100, 48, 772, 0, '<h2>Sürüş ekranı ayarları</h2>')}
  ${at(1100, 140, 772, 1, `<div class="energy-row">${key('scene', 'car', 'Sürüş animasyonu')}${key('sound', 'volume-2', 'Tuş sesi')}</div>`)}
  ${at(1100, 256, 772, 2, `<div class="energy-row">${key('profileKey', 'user', 'Profil düğmesi')}${key('engineKey', 'engine', 'Motor sesi düğmesi')}</div>`)}
  ${at(1100, 372, 772, 2, `<div class="energy-row">${seg('theme', Object.keys(THEMES))}${seg('skin', SKINS)}</div>`)}
  ${at(1100, 478, 772, 3, `<div class="energy-row three">${slide('fastAt', 'gauge', 'Hızlı', 20, 150, 5)}${slide('heatAt', 'thermometer', 'Batarya ısıtma eşiği', 5, 100, 1)}${slide('outsideAt', 'thermometer-snowflake', 'Dış sıcaklık eşiği', -20, 20, 1)}</div>`)}
  ${at(1100, 584, 772, 3, `<div class="energy-row three"><button class="key" data-a="profileSheet" aria-expanded="false">${ic('user')}Profiller</button><button class="key" data-a="none:Tüm uygulamalar">${ic('layout-grid')}Uygulamalar</button><button class="key" data-a="none:MG4Dash ayarları">${ic('settings')}MG4Dash</button></div>`)}
  ${at(1100, 36, 772, 0, profileSheet(), 'z-index:2')}
</section>
<section id="side">
  <div class="side-clock clock" data-v="clock"></div>
  <div class="plug-info"><div class="row"><b>%<span data-v="socn"></span></b><span class="battery-bar-label">${outsidePrefix}<span><span data-v="range"></span> km</span></span></div>
    <div class="bar"><i data-soc></i></div></div>
  <div class="status"><div class="row line"><div class="swap"><span data-only="park charge"><span data-v="range"></span> km</span><span data-only="drive"><span data-v="speed"></span> km/sa</span></div><span class="soft battery-bar-label">${outsidePrefix}<span><span data-v="soc"></span><span class="drive-range"> · <span data-v="range2"></span></span></span></span></div><div class="bar"><i data-soc></i></div></div>
  <div class="side-battery-heat">${batteryHeat(true)}</div>
  <div class="side-charge" style="--n:1">${chargeTools}</div>
  <div id="sidebody" style="--n:2">
    <div data-side="media"><div class="mini"><button class="row track" aria-label="Müzikçaları aç" data-a="music"><span class="cover"></span>${song}</button><div class="mini-ctl">${skip(-1)}${play}${skip(1)}</div></div></div>
    <div data-side="climate"><div class="mini">${heat}${key('ac', 'snowflake', 'A/C')}${key('oto', '', 'Oto')}</div></div>
    <div data-side="vehicle"><div class="side-controls">${seatButtons.join('')}${engineButton}${profileButton}</div></div>
  </div>
  <div class="side-sheet" style="--n:3">${sheet()}</div>
  <div class="side-tabs" style="--n:3"><div class="seg tabs" data-seg="side"><i></i>${[['media', 'music', 'Müzik'], ['climate', 'fan', 'Klima'], ['vehicle', 'car', 'Araç']].map(([v, i, t]) => `<button aria-label="${t}" data-a="side:${v}">${ic(i)}</button>`).join('')}</div></div>
</section>`;

// ── The music player: the whole screen, or the panel beside Android Auto ─────
$('#music').innerHTML = `<div id="aura"></div>
  <div class="m-top"><span class="row soft"><span data-from></span><span data-v="from"></span></span><button class="round m-listkey" aria-label="Parça listesi" data-a="list">${ic('list-music')}</button><button class="round" aria-label="Müzikçaları kapat" data-a="music">${ic('chevron-down')}</button></div>
  <div class="m-cover"><div class="cover"></div></div>
  <div class="m-info">${song}</div>
  <div class="m-time"><label class="seek"><div class="bar"><i data-time></i></div><input id="seek" type="range" min="0" max="1000" aria-label="Parçadaki yer"></label><div class="row soft"><span data-v="pos"></span><span data-v="len"></span></div></div>
  <div class="m-ctl row">${skip(-1)}${play}${skip(1)}<button class="round fav" data-a="fav">${STAR}</button><button class="round frequency-key" data-a="frequency" aria-label="Frekans gir">${ic('grid-3x3')}</button></div>
  <div class="m-src seg" data-seg="src"><i></i>${Object.entries(SOURCES).map(([k, s]) => `<button data-a="src:${k}" aria-label="${s.name}">${ic(s.icon, 32)}<span>${s.name}</span></button>`).join('')}</div>
  <div class="m-tabs"><div class="seg" data-seg="stations"><i></i><button data-a="stations:fav">Favoriler</button><button data-a="stations:all">Tümü</button></div></div>
  <div class="m-list"></div>`;
screen.insertAdjacentHTML('beforeend', `<dialog class="frequency" aria-label="Frekans gir">
  <div class="frequency-header"><button class="key" data-a="band:fm" aria-pressed="true">FM</button><button class="key" data-a="band:am" aria-pressed="false">AM</button><button class="round" data-a="closeFrequency" aria-label="Kapat">${ic('x')}</button></div>
  <output aria-live="polite"></output>
  <div class="frequency-digits">${['1','2','3','4','5','6','7','8','9',',','0','sil'].map((d) => `<button class="key" data-a="digit:${d}">${d === 'sil' ? ic('delete') : d}</button>`).join('')}</div>
  <button class="key" data-a="tuneFrequency">Dinle</button>
</dialog>`);
const frequency = $('.frequency');
let band = 'fm', digits = '';
function paintFrequency() {
  $('output', frequency).textContent = `${digits || '–'} ${band === 'fm' ? 'MHz' : 'kHz'}`;
  for (const b of $$('[data-a^="band:"]', frequency)) b.setAttribute('aria-pressed', b.dataset.a === `band:${band}`);
  $('[data-a="digit:,"]', frequency).disabled = band === 'am' || digits.includes(',');
}

// ── Android Auto, a stand-in at its real size ────────────────────────────────
{
  const map = () => {
    const way = (d, w) => `<path d="${d}" fill="none" stroke="var(--road)" stroke-width="${w}"/>`;
    let grid = '';
    for (let k = -7; k < 16; k++) grid += way(`M${k * 170 - 200} 760 L${k * 170 + 190} -40`, k % 3 ? 10 : 20) + way(`M-400 ${k * 104 + 90} L1720 ${k * 104 - 180}`, k % 4 ? 8 : 18);
    return `<svg class="map" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" overflow="visible"><rect x="-400" width="2100" height="720" fill="var(--land)"/><path d="M820 760 Q900 480 1720 380 V760Z" fill="var(--sea)"/><path d="M560 40l170-22 60 120-170 26z" fill="var(--park)"/>${grid}
    <path d="M806 760 L846 545 L952 330 L1720 226" fill="none" stroke="#3f8cff" stroke-width="20" stroke-linejoin="round" stroke-linecap="round"/><g transform="translate(846 545) rotate(16)"><circle r="40" fill="#3f8cff44"/><path d="M0-26 20 22 0 11-20 22Z" fill="#fff" stroke="#1d5fc4" stroke-width="3"/></g></svg>`;
  }, blocks = () => {
    const block = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
    let grid = block(-400, 0, 2100, 720, 'var(--land)') + block(1000, 520, 700, 240, 'var(--sea)') + block(580, 40, 180, 140, 'var(--park)');
    for (let x = -370; x < 1700; x += 200) grid += block(x, 0, 20, 720, 'var(--road)');
    for (let y = 100; y < 720; y += 140) grid += block(-400, y, 2100, 20, 'var(--road)');
    // The route goes up and to the right in steps
    const route = [[820, 560, 40, 200], [820, 530, 80, 30], [860, 380, 40, 150], [860, 350, 110, 30], [940, 230, 40, 120], [940, 200, 780, 30]].map((r) => block(...r, '#3a7fc4')).join('');
    const arrow = [[830, 510, 20, 20], [820, 530, 40, 20], [810, 550, 60, 20], [800, 570, 20, 20], [860, 570, 20, 20]].map((r) => block(...r, '#ffffff')).join('');
    return `<svg class="map" viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" overflow="visible" shape-rendering="crispEdges">${grid}${route}${arrow}</svg>`;
  };
  $('#auto').innerHTML = `${PIXEL ? blocks() : map()}
    <div class="card" style="left:40px;top:28px;width:430px;padding:26px 28px;background:#1b6b45;color:#fff"><div class="row">${ic('corner-up-right', 68)}<div><b style="font-size:44px;font-weight:600">250 m</b><br>Atatürk Caddesi</div></div></div>
    <div class="card" style="left:40px;top:470px;width:430px;padding:22px 28px"><div style="font-size:34px;font-weight:600">24 dk</div><span class="soft">17 km, varış <span data-v="eta"></span></span></div>
    <div class="card" style="left:0;right:0;top:624px;border-radius:0;height:96px;display:flex;align-items:center;gap:52px;padding:0 44px 0 56px">${['layout-grid', 'map', 'music', 'phone', 'mic'].map((i) => ic(i, 40)).join('')}<span style="margin-left:auto" class="soft aa-note">Android Auto (temsili)</span></div>
    <div class="auto-wait"></div>`;
}
const APPS = [['smartphone', 'Android Auto', 'split'], ['radio', 'Radyo', 'src:radio'], ['music', 'Müzik', 'music'], ['phone', 'Telefon'], ['camera', '360° kamera'], ['gauge', 'MG4 Control'], ['map', 'Navigasyon'], ['folder', 'Dosyalar'], ['settings', 'Ayarlar', 'page:settings'], ['square-parking', 'Park yardımı'], ['chart-column', 'Yolculuklar'], ['life-buoy', 'Kılavuz'], ['mic', 'Sesli komut'], ['panels-top-left', 'Orijinal MG ekranı', 'stock']];
const appPage = $('#apps');
appPage.innerHTML = `<header><h2>Uygulamalar</h2>${car ? '<div class="apps-tabs"><button data-a="appTab:pinned" aria-pressed="true">Kısayollar</button><button data-a="appTab:all" aria-pressed="false">Tümü</button></div>' : ''}</header>
  <div class="grid pinned-apps">${APPS.map(([i, t, a], n) => `<button style="--n:${n};--m:${APPS.length - n}" data-a="${a || `none:${t}`}"><span>${ic(i)}</span><span>${t}</span></button>`).join('')}</div>
  <div class="grid installed-apps" hidden></div>`;
let appTab = 'pinned', installed = [];
const nativeAppsPilot = document.documentElement.hasAttribute('data-native-apps');
let previousNativeAppsState;
let nativeAppsUpdate = Promise.resolve();
function updateNativeApps() {
  if (!nativeAppsPilot) return;
  const open = S.apps && !S.stock && !S.split && S.skin === 'Normal';
  const state = { open, day: S.look === 'day', connected: !!S.connected, all: appTab === 'all' };
  const signature = JSON.stringify(state);
  if (signature === previousNativeAppsState) return;
  previousNativeAppsState = signature;
  screen.toggleAttribute('data-native-apps-active', open);
  nativeAppsUpdate = nativeAppsUpdate.then(() => car.send('nativeApps', state));
}
function showAppTab(tab) {
  appTab = tab;
  $('.pinned-apps', appPage).hidden = tab !== 'pinned';
  $('.installed-apps', appPage).hidden = tab !== 'all';
  $$('.apps-tabs button', appPage).forEach((button) => button.setAttribute('aria-pressed', button.dataset.a === `appTab:${tab}`));
  updateNativeApps();
  if (tab === 'all') car?.send('apps');
}
function showInstalled(apps) {
  installed = apps;
  const grid = $('.installed-apps', appPage), list = document.createDocumentFragment();
  apps.forEach(({ label }, i) => {
    const button = document.createElement('button'), name = document.createElement('span');
    button.dataset.a = `launch:${i}`;
    button.innerHTML = `<span><img src="car/art/app-${i}" alt="" loading="lazy"></span>`;
    name.textContent = label;
    button.append(name);
    list.append(button);
  });
  if (!apps.length) { const message = document.createElement('p'); message.textContent = 'Açılabilir uygulama bulunamadı.'; list.append(message); }
  grid.replaceChildren(list);
}
let appsTouch;
appPage.addEventListener('touchstart', (e) => { appsTouch = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
appPage.addEventListener('touchend', (e) => {
  if (!car || !appsTouch) return;
  const touch = e.changedTouches[0], dx = touch.clientX - appsTouch.clientX, dy = touch.clientY - appsTouch.clientY;
  appsTouch = null;
  if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
    e.preventDefault();
    showAppTab(appTab === 'pinned' ? 'all' : 'pinned');
  }
}, { passive: false });
appPage.addEventListener('touchcancel', () => { appsTouch = null; });

$('#stock').innerHTML = `<div class="stock-preview">
  ${ic('panels-top-left', 78)}<h2>Orijinal MG ekranı</h2>
  <span class="soft">Varsayılan başlatıcıya geçiş önizlemesi</span>
  <button class="key" data-a="backHome">${ic('house')}MG4 Launcher’a dön</button></div>`;

// ── State to screen ──────────────────────────────────────────────────────────
const time = (ms) => new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const V = { date: () => new Date().toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' }), clock: () => time(Date.now()), eta: () => time(Date.now() + 24 * 6e4), temp: () => (S.temp == null ? '–°' : `${S.temp}°`), fan: () => (S.oto ? 'Oto' : S.fan || 'kapalı'), limit: () => `%${S.limit}`, fastAt: () => `${S.fastAt} km/sa`, engine: () => (S.engine ? 'Açık' : 'Kapalı'), engineVol: () => `%${S.engineVol}`,
  outsideAt: () => `${S.outsideAt}°C`,
  outsideC: () => outsideC() == null ? '' : `${tr(outsideC(), Number.isInteger(outsideC()) ? 0 : 1)}°`,
  heatAt: () => `%${S.heatAt}`, soc: () => `%${Math.round(S.soc)}`, socn: () => Math.round(S.soc), range: () => (car ? car.range ?? '–' : Math.round(S.soc * 4)), range2: () => `${V.range()} km`,
  air: () => (car ? [car.out && `Dışarısı ${car.out}`, car.inside && `içerisi ${car.inside}`].filter(Boolean).join(', ') : 'Dışarısı 9°, içerisi 18°'), aux: () => (car ? (car.aux == null ? '–' : `${tr(car.aux)} V`) : `${tr(auxVoltage)} V`),
  use: () => (car ? (car.avg == null ? '– kWh/100 km' : `${tr(car.avg)} kWh/100 km`) : '15,4 kWh/100 km'), histAvg: () => (car ? (car.historyAvg == null ? '–' : `${tr(car.historyAvg)} kWh/100 km`) : '15,4 kWh/100 km'),
  avg: () => plugged() ? V.plugInfo() : V.use(), speed: () => Math.round(S.speed), kilit: () => (S.kilit ? 'Kilitli' : 'Kilit açık'),
  from: () => car?.fromText || SOURCES[S.src].from, pos: () => (current()[5] ? mmss(song_ * current()[5]) : ''), len: () => (current()[5] ? mmss(current()[5]) : ''),
  current: () => S.current,
  lockAction: () => S.chargeLock ? 'Şarj kilidini aç' : 'Şarjı kilitle',
  lockShort: () => S.chargeLock ? 'Kilidi aç' : 'Kilitle',
  runAction: () => charging() ? 'Bitir' : S.soc >= S.limit ? 'Sınırda' : 'Başlat',
  plugInfo: () => charging() ? `Şarj · ${V.kw()}` : !S.chargeLock ? 'Kilit açık' : S.soc >= S.limit ? 'Sınırda' : 'Durduruldu',
  chg: () => {
    if (!charging()) return chargeState();
    if (car) return car.minutes ? `%${S.limit} için ${car.minutes} dk · bitiş ${time(Date.now() + car.minutes * 6e4)}` : chargeState();
    const kw = acPower[S.current], minutes = Math.ceil((S.limit - S.soc) * .64 * 60 / kw);
    return `%${S.limit} için ${minutes} dk · bitiş ${time(Date.now() + minutes * 6e4)}`;
  }, kw: () => (!charging() ? '' : !car ? `${tr(acPower[S.current])} kW` : car.kw == null ? '' : `${tr(car.kw)} kW`) };
/** A fill slides in under its rounded frame. Scaling it would squeeze its round end. */
const filled = (part) => `translateX(${(part - 1) * 100}%)`;
const RANGE = { fan: [0, 11], limit: [40, 100], fastAt: [20, 150], heatAt: [5, 100], outsideAt: [-20, 20], engineVol: [0, 200] };
const number = (t) => parseFloat(t.replace(/[^\d,]/g, '').replace(',', '.'));
/** Only the characters that change move: upwards when the value grows, downwards when it falls. */
function roll(e, text) {
  const old = e.dataset.now; if (old === text) return;
  e.dataset.now = text;
  const up = number(text) >= number(old || '0') ? 1 : -1, still = old === undefined || !e.offsetParent;
  e.innerHTML = [...text].map((c) => `<span class="c">${c === ' ' ? '&nbsp;' : c}</span>`).join('');
  if (still) return;
  const cells = [...e.children], n = text.length, m = old.length, words = !/\d/.test(text) || !/\d/.test(old);
  cells.forEach((cell, i) => {
    const was = words ? null : old[/^%/.test(text) ? i : m - n + i];
    if (was === text[i]) return;
    anim(cell, [{ translate: `0 ${up * 42}%`, opacity: 0 }, { translate: '0 0', opacity: 1 }], 420);
    if (was && was !== ' ') { const o = document.createElement('i'); o.textContent = was; e.insertBefore(o, null); o.style.left = `${cell.offsetLeft}px`; const a = anim(o, [{ translate: '0 0', opacity: 1 }, { translate: `0 ${-up * 42}%`, opacity: 0 }], 260); if (a) a.onfinish = () => o.remove(); else o.remove(); }
  });
}
const mood = () => {
  const s = current(); ['--c1', '--c2', '--c3'].forEach((v, i) => screen.style.setProperty(v, s[i + 2]));
  $$('.cover').forEach((e) => { e.classList.toggle('art', !!s[6]); e.style.backgroundImage = s[6] ? `url(${s[6]})` : ''; });
  $$('[data-song]').forEach((e) => { e.textContent = s[e.dataset.song]; });
  $$('[data-from]').forEach((e) => { e.innerHTML = ic(SOURCES[S.src].icon, 28); });
  screen.toggleAttribute('data-radio', S.src === 'radio');
  screen.toggleAttribute('data-local', S.src === 'local');
  const list = $('.m-list'), radio = S.src === 'radio', hasList = !car || radio || S.src === 'local';
  screen.toggleAttribute('data-song-list', hasList);
  if (!hasList) $('#music').removeAttribute('data-list');
  const filter = radio ? S.stations : S.tracks, rows = shownSongs(), key = `${S.src} ${filter} ${rows} ${car ? JSON.stringify(items()) : ''}`;
  $('.m-tabs .seg').dataset.seg = radio ? 'stations' : 'tracks';
  if (list.dataset.key !== key) {
    // The rows come in one after another only for another list, not when a star changes this one
    const fresh = list.dataset.list !== `${S.src} ${filter}`; list.dataset.key = key; list.dataset.list = `${S.src} ${filter}`;
    list.innerHTML = rows.map((i) => { const [n, who, a, b, c] = items()[i]; return `<div class="m-row"><button data-a="pick:${i}"><span class="chip" style="background:linear-gradient(150deg,${a}${PIXEL ? ' 0 50%' : ''},${b}${PIXEL ? ' 50%' : ''} 75%)"><i style="background:${c}"></i></span><span class="title"><b>${esc(n)}</b><span class="soft">${esc(who)}</span></span><span class="eq"><i></i><i></i><i></i></span></button><button class="fav" data-a="fav:${i}">${STAR}</button></div>`; }).join('')
      || '<p class="soft">Favori yok. Çalan öğeyi yıldızla ya da Tümü listesinden seç.</p>';
    if (fresh) $$('.m-row', list).forEach((e, i) => anim(e, [{ translate: '40px 0', opacity: 0 }, { translate: '0 0', opacity: 1 }], 520, undefined, { delay: 40 * i, fill: 'backwards' }));
  }
  $$('[data-a^=pick]', list).forEach((e) => e.setAttribute('aria-current', e.dataset.a === `pick:${S.song}`));
  for (const e of $$('.fav')) {
    const item = items()[e.dataset.a.split(':')[1] ?? S.song] ?? current(), name = item[0], on = isFavourite(item);
    e.disabled = !!car && (radio ? !item[7] : S.src === 'local' && !item[7]);
    e.setAttribute('aria-pressed', on); e.setAttribute('aria-label', `${name}, ${on ? 'favorilerden çıkar' : 'favorilere ekle'}`);
  }
};
/** Moved with `translate`, which the stretch does not multiply; the target is kept apart, because the browser rounds what it is given. */
function thumb(e, to, stretch) { if (e.dataset.to === to) return; const first = !e.dataset.to; e.dataset.to = to; e.style.translate = to; if (!first) anim(e, [{ scale: '1 1' }, { scale: stretch, offset: 0.35 }, { scale: '1 1' }], 520, 'ease-in-out'); }
// A disconnect can dismiss the map. Disable actions immediately, but wait
// for the moving edge to clear the home button before revealing its new face.
function connectionFace() {
  screen.toggleAttribute('data-offline', !S.connected && T.wide.v >= 1872);
}
function showConnection() {
  connectionFace();
  $('.auto').setAttribute('aria-label', `Android Auto, ${connectionText(S.connected)}`);
  for (const b of $$('[data-a="split"],[data-a="src:bt"],[data-a="src:aa"]')) b.disabled = car && b.dataset.a === 'src:bt' ? !car.bt : !S.connected;
}
function setAmpMenu(open) {
  $('[data-a=amps]').setAttribute('aria-expanded', open);
  $('#amp-options').inert = !open;
  // The menu covers these two controls, including their extended touch areas.
  $('[data-a=startCharge]').inert = $('[data-t=v2l]').inert = open;
}
function paintAir() {
  const b = $('.air'), [icon, name] = AIR[S.air];
  b.innerHTML = `${ic(icon)}<span>${name}</span><span class="dots">${[1, 0, 2].map((v) => `<i class="${v === S.air ? 'on' : ''}"></i>`).join('')}</span>`;
  b.setAttribute('aria-label', `Hava kaynağı: ${name}`);
}
function showLimit(dock, open, focus = true) {
  dock.toggleAttribute('data-edit', open);
  $('.charge-actions', dock).inert = open;
  $('.charge-editor', dock).inert = !open;
  $('[data-a=editLimit]', dock).setAttribute('aria-expanded', open);
  if (focus) $(open ? 'input' : '[data-a=editLimit]', dock).focus({ preventScroll: true });
}
function paintEnergy() {
  screen.toggleAttribute('data-plugged', plugged());
  screen.toggleAttribute('data-charge', charging());
  $('[data-a=startCharge]').disabled = !plugged() || charging() || S.soc >= S.limit;
  $('[data-a=stopCharge]').disabled = !charging();
  for (const lock of $$('[data-a=chargeLock]')) {
    lock.disabled = !plugged();
    lock.setAttribute('aria-pressed', S.chargeLock);
  }
  const shortcuts = plugged() && !S.music && !S.apps && (S.split ? !!panel : S.page === 'home');
  for (const dock of $$('.charge-tools')) {
    const visible = shortcuts && !!dock.closest('#side') === S.split;
    dock.inert = !visible;
    if (!visible && dock.hasAttribute('data-edit')) showLimit(dock, false, false);
    const run = $('[data-a=chargeRun]', dock), limit = !charging() && S.soc >= S.limit;
    run.disabled = !plugged() || limit;
    run.setAttribute('aria-label', limit ? 'Şarj sınırına ulaşıldı' : charging() ? 'Şarjı bitir' : 'Şarjı başlat');
    const icon = limit ? 'battery-full' : charging() ? 'circle-stop' : 'circle-play';
    if (run.dataset.icon !== icon) { run.dataset.icon = icon; $('.run-icon', run).innerHTML = ic(icon); }
    $('[data-a=editLimit]', dock).setAttribute('aria-label', `Şarj sınırı %${S.limit}`);
  }
  for (const b of $$('#amp-options button')) b.setAttribute('aria-pressed', b.dataset.a === 'current:' + S.current);
}
function paintProfiles() {
  const two = profiles(), now = two[S.profile], face = now.icon ? ic(now.icon, 48) : `<span>${esc(now.name ?? 'Profil')}</span>`;
  for (const b of $$('[data-a=profile]')) {
    b.setAttribute('aria-label', `Profil: ${now.name ?? 'yok'}`);
    if (b.innerHTML !== face) b.innerHTML = face;
  }
  const tab = Number(S.profileTab), names = profileNames();
  const html = names.map((n, i) => `<button class="key" data-a="profileName:${i}" aria-pressed="${n === two[tab].name}">${esc(n)}</button>`).join('') || `<p class="soft">${car?.profiles?.note ?? 'MG4Control’de kayıtlı profil yok.'}</p>`;
  const list = $('.profile-list'); if (list.dataset.now !== html) { list.dataset.now = html; list.innerHTML = html; }
  for (const e of $$('.profile-icons button')) e.setAttribute('aria-pressed', e.dataset.a === `profileIcon:${two[tab].icon ?? ''}`);
}
function paint() {
  car?.sync(S);
  const shown = S.split ? 'split' : S.music ? 'music' : S.apps ? 'apps' : S.page;
  screen.dataset.page = S.page; screen.toggleAttribute('data-split', S.split); screen.toggleAttribute('data-apps', S.apps); screen.toggleAttribute('data-music', S.music); screen.toggleAttribute('data-drive', driving()); screen.toggleAttribute('data-speed', S.car === 'drive'); $('#music').inert = !S.music || (S.split && !panel); $('#side').inert = !S.split || !panel || S.music; screen.toggleAttribute('data-fast', S.fast && S.car === 'drive'); screen.toggleAttribute('data-manual', !S.oto); screen.toggleAttribute('data-play', S.play); screen.toggleAttribute('data-engine-key', S.engineKey);
  screen.toggleAttribute('data-profile-key', S.profileKey); paintProfiles();
  paintEnergy(); screen.toggleAttribute('data-hist', S.hist); $('.history').inert = !S.hist;
  if (!welcoming) player.go(view(), charging() && !reduced);
  if (shown !== 'energy' && !$('#amp-options').inert) setAmpMenu(false);
  if (S.sheet && shown !== (S.sheet === 'profile' ? 'settings' : 'vehicle') && !(S.split && panel && !S.music)) S.sheet = false;
  if ((S.sheet === 'engine' || S.sheet === 'profile') && S.split) S.sheet = false;
  for (const e of $$('.sheet')) e.inert = !S.sheet || (S.sheet === 'engine') !== e.matches('.engine-sheet') || (S.sheet === 'profile') !== e.matches('.profile-sheet') || (!!e.closest('#side') !== S.split);
  $('[data-a=engineSheet]').setAttribute('aria-expanded', S.sheet === 'engine'); $('[data-a=profileSheet]').setAttribute('aria-expanded', S.sheet === 'profile');
  screen.toggleAttribute('data-stock', S.stock);
  $('#stock').inert = !S.stock;
  $('#ui').inert = S.stock;
  grip.inert = !S.split; if (!S.split) bubble(false);
  $('#apps').inert = !S.apps || S.stock; $('.manual').inert = S.oto; if (document.activeElement !== $('#seek')) $('#seek').value = song_ * 1000;
  for (const e of $$('[data-v]')) roll(e, String(V[e.dataset.v]()));
  for (const e of $$('[data-t]')) e.setAttribute('aria-pressed', !!S[e.dataset.t]);
  const socKnown = !car || car.socKnown, below = socKnown && S.soc < S.heatAt;
  const outside = outsideC();
  screen.toggleAttribute('data-cold-outside', outside != null && outside <= S.outsideAt);
  const heatWarning = S.isit && socKnown && S.soc > S.heatAt;
  for (const e of $$('.battery-heat')) {
    e.toggleAttribute('data-cold-charge', below);
    e.toggleAttribute('data-warning', e.hasAttribute('data-home-heat') && heatWarning);
    if (e.hasAttribute('data-home-heat')) e.inert = !(S.isit || (below && outside != null && outside <= 10));
  }
  for (const e of $$('[data-level]')) {
    const level = Number(S[e.dataset.level]);
    [...e.children].forEach((d, i) => d.classList.toggle('on', i < level));
    e.parentElement.setAttribute('aria-description', e.children.length === 1 ? (level ? 'Açık' : 'Kapalı') : ['Kapalı', 'Düşük', 'Orta', 'Yüksek'][level]);
  }
  for (const e of $$('[data-r]')) e.value = S[e.dataset.r];
  for (const e of $$('[data-fill]')) { const [a, b] = RANGE[e.dataset.fill]; e.style.transform = filled((S[e.dataset.fill] - a) / (b - a)); }
  for (const e of $$('[data-soc]')) { e.style.transform = filled(S.soc / 100); e.classList.toggle('low', S.soc < 15); }
  for (const e of $$('[data-only]')) e.classList.toggle('now', e.dataset.only.includes(S.car));
  for (const e of $$('[data-seg]')) $$('button', e).forEach((x, k) => { const on = x.dataset.a.split(':')[1] === S[e.dataset.seg]; x.setAttribute('aria-pressed', on); if (on) {
    e.style.setProperty('--index', k);
    e.style.setProperty('--column', k % (e.dataset.seg === 'src' ? 3 : 2));
    e.style.setProperty('--row', Math.floor(k / (e.dataset.seg === 'src' ? 3 : 2)));
  } });
  for (const e of $$('[data-side]')) {
    e.inert = e.dataset.side !== S.side && panel < ROOMY;
    e.classList.toggle('now', !e.inert);
  }
  for (const e of $$('.page')) { const now = e.dataset.page === shown; e.classList.toggle('now', now); e.inert = !now; }
  const lit = S.page === 'settings' ? 'apps' : S.apps ? 'apps' : S.page;
  RAIL.forEach(([p], k) => { $(`#rail [data-p=${p}]`).setAttribute('aria-current', p === lit); if (p === lit) thumb($('#rail .thumb'), `0 ${k * 116}px`, '.9 1.14'); });
  updateNativeApps();
}
let hush;
const toast = (t) => { $('#toast').textContent = t; $('#toast').classList.add('on'); clearTimeout(hush); hush = setTimeout(() => $('#toast').classList.remove('on'), 1800); };

// ── The scene: rendered clips, and a few values that move on the same curve ──
const player = await createPlayer($('#live'), S.look, (p) => { $('#toast').textContent = `Klipler yükleniyor %${Math.round(p * 100)}`; $('#toast').classList.toggle('on', p < 1); }), A = await (await fetch('media/anchors.json')).json();
// Each leader terminates at the projected wheel centre, with the nose pointing up.
function pressures() {
  const html = tyres.map(([id, label, sample], i) => {
    const [x, y] = A.vehicle[id], kPa = car ? car.tyres?.[i] ?? '–' : sample;
    return `<div class="pressure ${id.endsWith('l') ? 'left' : 'right'}" style="left:${x}px;top:${y}px" role="img" aria-label="${label} lastik, ${kPa} kPa">
    <span>${kPa} <small class="soft">kPa</small></span><i></i>
  </div>`;
  }).join('');
  const e = $('.pressures'); if (e.dataset.now !== html) { e.dataset.now = html; e.innerHTML = html; }
}
/** The last 50 km, scaled to its highest bar. */
function drawHistory() {
  const values = car ? car.history ?? [] : bars, top = Math.max(24, ...values), high = car ? (car.historyAvg ?? 99) * 1.3 : 20;
  const html = values.map((v, k) => `<i style="height:${Math.max(0, v) / top * 100}%;--k:${k}" ${v > high ? 'class="hi"' : ''}></i>`).join('');
  const e = $('.history .chart'); if (e.dataset.now !== html) { e.dataset.now = html; e.innerHTML = html; }
}
pressures(); drawHistory();
const T = Object.fromEntries(Object.entries({ speed: 0, wide: 1920, beside: 0, compact: 0, flip: 0, warm: 0 }).map(([k, v]) => [k, new Track(v)]));
// The launcher's panel beside Android Auto: as it opens, its limits, and from where it shows everything at once.
// The phone gets at least 720 px, and all three launcher groups fit from ROOMY onward.
const GAP = 24, PANEL = 640, NARROW = 340, WIDEST = 1920 - GAP - 720, ROOMY = 980;
T.flip.v = T.flip.to_ = S.flip ? 1 : 0;
// While Android Auto opens or closes the panel keeps the layout it is going to have, or had
let cap = WIDEST;
const panelWidth = () => clamp(T.wide.v, NARROW, cap), panelLeft = () => T.flip.v * (1920 - panelWidth());
/** The launcher's panel on its way to the other side, pushing Android Auto out of its place: from 0 the left, 1 the right. */
let push = null;
let panel = PANEL, drag = null, welcoming = false, fanSpeed = 0, fanAngle = 0, song_ = 0.36, goal = 72, stood = 0, curtain = -1e4;
let autoLayout = { width: WIDEST, splitWidth: WIDEST, left: true };
let readAutoLayout = false, autoOpen = false, pendingAutoOpen = false;
function saveAutoLayout() {
  autoLayout = { width: panel, splitWidth: panel || autoLayout.splitWidth, left: S.flip };
  car?.send('aaLayout', autoLayout);
}
function maybeOpenAuto() {
  if (welcoming || !pendingAutoOpen || !S.connected) return;
  pendingAutoOpen = false;
  if (!S.split) { S.sheet = S.stock = false; DO.openPanel(); }
}
const driving = () => S.moving && S.scene && !reduced && (S.split || S.page === 'home');
function view() {
  if (car && S.split && panel === 0) return 'home';
  if (driving()) return S.split ? (S.fast ? 'rush' : 'beside') : S.fast ? 'fast' : 'drive';
  if (S.split) return 'home';
  return S.page;
}
/** Where the picture stands: the whole screen, or fitted into the panel beside Android Auto. small: a driving view of the panel. */
function place(small) {
  const width = panelWidth(), w = Math.min(1.15, width / PANEL), b = T.beside.v, mix = (from, to) => from + (to - from) * b;
  // Leave the same space above the controls in park, charge and drive.
  const compact = T.compact.v, inPanel = 0.60 * w * (1 - compact) + Math.min(0.32, 0.60 * w * 0.74) * compact;
  const x = mix(960, panelLeft() + width / 2), y = mix(HOME_Y, 218 - 40 * compact);
  const s = mix(1, inPanel) * (small ? OVERSCAN : 1);
  return [x - 960 * s, y - HOME_Y * s, s];
}
/** The colours stay until Android Auto has drawn itself at the new size. */
function setPanel(w, seconds) { panel = w; saveAutoLayout(); T.wide.to(w, reduced ? 0 : seconds); paint(); }

const bump = (e, frames, ms) => anim(e, frames, ms, 'cubic-bezier(.3,1.5,.5,1)');
// A turn has to end on the picture it began with, or the icon jumps when the animation lets go of it.
const RAILMOVE = { home: [{ translate: '0 0' }, { translate: '0 -7px' }, { translate: '0 0' }], climate: [{ rotate: '0deg' }, { rotate: '360deg' }], energy: [{ scale: 1, rotate: '0deg' }, { scale: 1.25, rotate: '-10deg' }, { scale: 1, rotate: '0deg' }], vehicle: [{ translate: '0 0' }, { translate: '9px 0' }, { translate: '0 0' }], phone: [0, -14, 12, -8, 5, 0].map((r) => ({ rotate: `${r}deg` })), apps: [{ scale: 1 }, { scale: 0.72 }, { scale: 1 }] };
const DO = {
  stock() { S.stock = true; },
  backHome() { S.stock = S.apps = false; S.page = 'home'; },
  amps() { setAmpMenu($('#amp-options').inert); },
  current(value) { S.current = value; setAmpMenu(false); $('[data-a=amps]').focus({ preventScroll: true }); },
  chargeLock() {
    S.chargeLock = !S.chargeLock;
    if (!S.chargeLock) S.paused = true;
  },
  startCharge() { S.chargeLock = true; S.paused = false; },
  stopCharge() { if (car) car.send('stopCharge'); else S.paused = true; },
  chargeRun() { if (charging()) DO.stopCharge(); else DO.startCharge(); },
  editLimit(_, b) { showLimit(b.closest('.charge-tools'), true); },
  closeLimit(_, b) { showLimit(b.closest('.charge-tools'), false); },
  music(_, b) {
    const small = S.split ? $('.mini .cover') : $('.player .cover'), big = $('.m-cover .cover'), box = (e) => e.getBoundingClientRect(), k = screen.getBoundingClientRect().width / 1920;
    S.apps = false; if (!S.split) S.page = 'home';
    S.music = !S.music; layout(); const a = box(small), z = box(big), s = a.width / z.width, there = { transform: `translate(${(a.left + a.width / 2 - z.left - z.width / 2) / k}px,${(a.top + a.height / 2 - z.top - z.height / 2) / k}px) scale(${s})` };
    // The cover travels between its small and its large place
    if (a.width) anim(big, S.music ? [there, { transform: 'none' }] : [{ transform: 'none' }, there], S.music ? 760 : 420, S.music ? undefined : 'cubic-bezier(.5,0,.3,1)');
  },
  src(k) { if (!S.music) DO.music(); if (k === S.src) return; DO.change(() => { S.src = k; S.song = firstSong(k); }, 1); },
  stations(v) { S[S.src === 'radio' ? 'stations' : 'tracks'] = v; mood(); },
  fav(i, b) {
    const radio = S.src === 'radio', set = radio ? favourites : trackFavourites, key = favouriteKey(items()[i ?? S.song]);
    const on = !set.delete(key); if (on) set.add(key);
    if (!radio || !car) localStorage.setItem(radio ? 'stations' : 'trackFavourites', JSON.stringify([...set]));
    bump($('.star', b), [{ scale: 1 }, { scale: on ? 1.35 : 0.8 }, { scale: 1 }], 420); mood();
  },
  frequency() {
    if (car && !car.radioBridge) return toast('Frekans girmek için MG4Radio bağlantısı gerekli.');
    digits = ''; band = car?.radioBand === 0 ? 'am' : 'fm'; paintFrequency(); frequency.showModal();
  },
  closeFrequency() { frequency.close(); },
  band(v) { band = v; digits = ''; paintFrequency(); },
  digit(v) { digits = v === 'sil' ? digits.slice(0, -1) : digits.length < 6 ? digits + v : digits; paintFrequency(); },
  tuneFrequency() {
    const value = Number(digits.replace(',', '.'));
    if (!(band === 'fm' ? value >= 87.5 && value <= 108 && Number.isInteger(value * 10) : value >= 522 && value <= 1620 && value % 9 === 0)) {
      $('output', frequency).textContent = band === 'fm' ? '87,5–108 MHz · 0,1 MHz adım' : '522–1620 kHz · 9 kHz adım';
      return;
    }
    frequency.close();
    if (car) car.send('frequency', { band, value });
    else toast(`${digits} ${band === 'fm' ? 'MHz' : 'kHz'}`);
  },
  pick(i) { const d = Number(i) - S.song; if (d) DO.change(() => { S.song = Number(i); S.play = true; }, Math.sign(d)); },
  page(p, b) {
    if (p !== 'phone') S.music = false;
    if (b.dataset.p) anim($('.i', b), RAILMOVE[p], p === 'climate' ? 1000 : 620, 'cubic-bezier(.3,.7,.2,1)');
    if (p === 'phone') return toast(S.connected ? 'Telefon ekranı bu önizlemede yok' : 'Telefon bağlı değil');
    if (p === 'apps') { S.apps = !S.apps; if (S.page === 'settings') { S.page = 'home'; S.apps = true; } } else { S.apps = false; S.page = p; }
  },
  split() {
    if (S.split || S.connected) DO.openPanel();
  },
  openAuto() {
    if (!S.connected) return;
    if (!S.split) DO.openPanel();
  },
  openPanel() {
    S.apps = S.music = false; S.split = !S.split;
    if (S.split) {
      pendingAutoOpen = false;
      S.page = 'home'; S.flip = autoLayout.left; T.flip.to(S.flip ? 1 : 0, 0);
      panel = autoLayout.width; cap = clamp(panel, NARROW, WIDEST);
      T.wide.to(panel, reduced ? 0 : 0.32);
    } else {
      cap = clamp(panel, NARROW, WIDEST);
      endDrag();
      T.wide.to(1920, reduced ? 0 : 0.32);
    }
    T.beside.to(S.split ? 1 : 0, reduced ? 0 : 0.32);
  },
  air(_, b) {
    S.air = NEXT_AIR[S.air]; paintAir();
    anim($('.i', b), S.air === 0 ? [{ rotate: '0deg' }, { rotate: '360deg' }] : [{ translate: '-12px 0', opacity: 0 }, { translate: '0 0', opacity: 1 }], 520);
  },
  divider() {
    bubble(false);
    if (!panel) return setPanel(autoLayout.splitWidth, 0.25);
    if (push) return;
    push = { from: S.flip ? 1 : 0 };
    S.flip = !S.flip;
    saveAutoLayout();
    T.flip.to(S.flip ? 1 : 0, reduced ? 0 : 0.32);
  },
  skin(name) { setSkin(name); },
  theme(name) { theme = S.theme = name; localStorage.setItem('theme', name); followLook(); },
  temp(d, b) { S.temp = clamp(S.temp + Number(d), 16, 28); bump($('.i', b), [{ scale: 1 }, { scale: 1.35 }, { scale: 1 }], 380); },
  play() { S.play = !S.play; },
  skip(d, b) {
    anim($('.i', b), [{ translate: '0 0' }, { translate: `${Number(d) * 9}px 0` }, { translate: '0 0' }], 420);
    DO.change(() => { S.song = nextSong(Number(d)); }, Number(d));
  },
  /** Another song or source: the old cover leaves on one side, the new one comes from the other. */
  change(what, d) {
    what(); song_ = 0; const x = d * 34;
    for (const e of $$('.cover, .title:not(.m-list *)')) anim(e, [{ translate: '0 0', opacity: 1 }, { translate: `${-x}px 0`, opacity: 0 }], 130, 'ease-in');
    setTimeout(() => { mood(); paint(); for (const e of $$('.cover')) anim(e, [{ translate: `${x * 1.5}px 0`, scale: 0.86, opacity: 0 }, { translate: '0 0', opacity: 1 }], 560); for (const e of $$('.title:not(.m-list *)')) anim(e, [{ translate: `${x}px 0`, opacity: 0 }, { translate: '0 0', opacity: 1 }], 640); }, reduced ? 0 : 130 / rate);
  },
  none(t, b) { anim($('span', b), [0, -5, 5, -3, 0].map((x) => ({ translate: `${x}px 0` })), 360, 'ease-out'); toast(`${t} bu önizlemede açılmıyor`); },
  appTab: showAppTab,
  /** The narrow player has no room for the list beside the song: it opens over the cover. */
  list() { $('#music').toggleAttribute('data-list'); },
  launch(i) { const entry = installed[Number(i)]; if (entry) car?.send('launch', entry.id); },
  /** Choosing Custom opens its settings, choosing it again opens them again. */
  mode(v) { S.mode = v; S.sheet = v === 'Özel'; }, closeSheet() { S.sheet = false; },
  /** The first press after a start applies the first profile, then they take turns. */
  profile(_, b) {
    if (car && !car.profiles?.names?.length) return toast(car.profiles?.note ?? 'MG4Control kurulu değil');
    const next = S.profile === 0 ? 1 : 0, p = profiles()[next]; if (!p.name) return toast('İkinci profil seçilmedi');
    S.profile = next; car?.send('profile', p.name); paintProfiles();
    anim(b.firstElementChild, [{ translate: '0 40%', opacity: 0 }, { translate: '0 0', opacity: 1 }], 420); if (p.icon) toast(`Profil: ${p.name}`);
  },
  profileSheet() { S.sheet = S.sheet === 'profile' ? false : 'profile'; }, profileTab(v) { S.profileTab = v; },
  profileName(i) { picked[S.profileTab].name = profileNames()[i]; localStorage.setItem('profiles', JSON.stringify(picked)); },
  profileIcon(i) { picked[S.profileTab].icon = i; localStorage.setItem('profiles', JSON.stringify(picked)); },
  engineSheet() { S.sheet = S.sheet === 'engine' ? false : 'engine'; }, cylinders(v) { S.cylinders = v; }, power(v) { S.power = v; }, steer(v) { S.steer = v; }, pedal(v) { S.pedal = v; }, regen(v) { S.regen = v; }, side(v, b) { S.side = v; bump($('.i', b), [{ scale: 1 }, { scale: 1.22 }, { scale: 1 }], 420); },
};
const TAP = { ac: [{ rotate: '0deg' }, { rotate: '180deg' }], yuz: [{ translate: '0 0' }, { translate: '6px -6px' }, { translate: '0 0' }], ayak: [{ translate: '0 0' }, { translate: '0 7px' }, { translate: '0 0' }], cam: [{ translate: '0 0' }, { translate: '8px 0' }, { translate: '0 0' }], arka: [{ translate: '0 0' }, { translate: '0 -6px' }, { translate: '0 0' }], dir: [0, -28, 22, -8, 0].map((r) => ({ rotate: `${r}deg` })), hiz: [0, 26, -8, 0].map((r) => ({ rotate: `${r}deg` })), scene: [{ translate: '0 0' }, { translate: '14px 0' }, { translate: '0 0' }] };
screen.addEventListener('pointerdown', (e) => { const b = e.target.closest('.key'); if (!b) return; const r = b.getBoundingClientRect(); b.style.setProperty('--px', `${(e.clientX - r.left) / r.width * 100}%`); b.style.setProperty('--py', `${(e.clientY - r.top) / r.height * 100}%`); });
document.addEventListener('pointerdown', e => {
  const editing = $('.charge-tools[data-edit]');
  if (editing && !editing.contains(e.target)) showLimit(editing, false, false);
  if (!e.target.closest('.amp-picker') && !$('#amp-options').inert) setAmpMenu(false);
});
document.addEventListener('pointerdown', e => {
  if (S.sheet && screen.contains(e.target) && !e.target.closest('.sheet,[data-seg=mode],[data-a=engineSheet],[data-a=profileSheet],#grip')) { S.sheet = false; paint(); }
});
document.addEventListener('focusin', e => {
  if (!e.target.closest('.amp-picker') && !$('#amp-options').inert) setAmpMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (S.stock) { DO.backHome(); paint(); }
  else if ($('.charge-tools[data-edit]')) showLimit($('.charge-tools[data-edit]'), false);
  else if (S.sheet) { S.sheet = false; paint(); }
  else if (!$('#amp-options').inert) { setAmpMenu(false); $('[data-a=amps]').focus(); }
});
// The sound comes with the finger, not with its release; a key press on the keyboard has no pointer
const sounds = (e) => { if (S.sound && e.target.closest('button:enabled:not(#grip)')) tap(); };
screen.addEventListener('pointerdown', (e) => { if (e.button === 0) sounds(e); });
screen.addEventListener('click', (e) => { if (!e.detail && e.isTrusted) sounds(e); });
screen.addEventListener('click', (e) => {
  const a = e.target.closest('[data-a]'), t = e.target.closest('[data-t]');
  if (a) { const [name, arg] = a.dataset.a.split(':'); DO[name](arg, a); } else if (t) {
    const k = t.dataset.t; if (k === 'kam') return car ? car.send('open', '360° kamera') : toast('360° kamera bu önizlemede açılmıyor');
    S[k] = k === 'kd' || k === 'ks' ? (S[k] + 3) % 4 : !S[k];
    anim($('.i,.s', t), TAP[k] || [{ scale: 1 }, { scale: 1.2 }, { scale: 1 }], 600);
    if (k === 'kilit') player.blink(S.kilit ? 'lock' : 'unlock'); if (k === 'sound') localStorage.setItem('sound', S.sound ? 'on' : 'off'); if (k === 'engineKey' || k === 'profileKey') localStorage.setItem(k, S[k] ? 'on' : 'off');
  } else return;
  paint();
});
$('#seek').addEventListener('input', (e) => { song_ = e.target.value / 1000; });
screen.addEventListener('input', (e) => { const k = e.target.dataset.r; if (!k) return; S[k] = Number(e.target.value); if (k === 'fan') S.oto = false; if (k === 'heatAt' || k === 'outsideAt') localStorage.setItem(k, S[k]); if (k === 'fastAt') { localStorage.setItem('fastAt', S.fastAt); pace(); } paint(); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms / rate));

// ── Dragging the edge between the launcher and Android Auto ──────────────────
const grip = $('#grip'), px = (e) => (e.clientX - screen.getBoundingClientRect().left) / screen.getBoundingClientRect().width * 1920;
// Android Auto fills the screen, or closes, only when the edge is taken all the way: this near the end of the screen
const END = 70, SHUT = 1900;
function startDivider(id, at, touch = false) {
  drag = { id, from: at, at: T.wide.v, x: T.wide.v, moved: false, touch };
}
function moveDivider(at) {
  const d = (at - drag.from) * (S.flip ? -1 : 1);
  if (Math.abs(d) > 10 && !drag.moved) { drag.moved = true; bubble(false); screen.toggleAttribute('data-drag', true); }
  // Beyond a size it can keep, the edge resists; at the very end it gives way and shows what letting go will do
  const w = drag.at + d;
  drag.x = w < END ? 0 : w > 1920 - END ? SHUT : w < NARROW ? NARROW - (NARROW - w) * 0.22 : w > WIDEST ? WIDEST + (w - WIDEST) * 0.22 : w;
}
function endDrag() {
  drag = null;
  screen.removeAttribute('data-drag');
}
function dropDivider(at, cancelled = false) {
  if (cancelled) {
    endDrag();
    T.wide.to(panel, reduced ? 0 : 0.18);
    return;
  }
  moveDivider(at);
  const { x, moved } = drag;
  endDrag();
  if (!moved) return bubble($('#swap').inert);
  if (S.flip ? at <= END : at >= 1920 - END) { DO.split(); return paint(); }
  setPanel(x === 0 ? 0 : clamp(Math.round(x), NARROW, WIDEST), 0.4);
}
grip.addEventListener('pointerdown', (e) => {
  if (drag || e.button !== 0 || !['mouse', 'pen'].includes(e.pointerType)) return;
  grip.setPointerCapture(e.pointerId);
  startDivider(e.pointerId, px(e));
});
const dividerPointer = (e) => drag && !drag.touch && drag.id === e.pointerId;
window.addEventListener('pointermove', (e) => { if (dividerPointer(e)) moveDivider(px(e)); }, true);
const dropPointer = (e) => { if (dividerPointer(e)) dropDivider(px(e), e.type !== 'pointerup'); };
window.addEventListener('pointerup', dropPointer, true);
window.addEventListener('pointercancel', dropPointer, true);
grip.addEventListener('lostpointercapture', dropPointer);

// Claim the touch on the handle before Gecko's gestures can cancel its pointer stream.
grip.addEventListener('touchstart', (e) => {
  if (drag || e.touches.length !== 1) return;
  e.preventDefault();
  const touch = e.changedTouches[0];
  startDivider(touch.identifier, px(touch), true);
}, { passive: false });
const dividerTouch = (e) => drag?.touch && Array.from(e.changedTouches).find((touch) => touch.identifier === drag.id);
window.addEventListener('touchstart', (e) => {
  if (drag?.touch && e.touches.length > 1) dropDivider(0, true);
}, true);
window.addEventListener('touchmove', (e) => {
  const touch = dividerTouch(e);
  if (touch) { e.preventDefault(); moveDivider(px(touch)); }
}, { capture: true, passive: false });
const dropTouch = (e) => {
  const touch = dividerTouch(e);
  if (touch) dropDivider(px(touch), e.type === 'touchcancel');
};
window.addEventListener('touchend', dropTouch, true);
window.addEventListener('touchcancel', dropTouch, true);
grip.addEventListener('click', (e) => { if (!e.detail) bubble($('#swap').inert); });
grip.addEventListener('keydown', (e) => {
  const d = { ArrowLeft: -60, ArrowRight: 60 }[e.key] * (S.flip ? -1 : 1);
  if (!d) return;
  e.preventDefault();
  setPanel(d < 0 && panel <= NARROW ? 0 : clamp(panel + d, NARROW, WIDEST), 0.4);
});
/** The button in the middle of the divider: the other side, or the panel back when Android Auto has the whole screen. */
let bubbleEnd;
function bubble(on) {
  const b = $('#swap'); clearTimeout(bubbleEnd);
  if (on) {
    b.innerHTML = ic(panel ? 'arrow-left-right' : 'columns-2', 40);
    b.setAttribute('aria-label', panel ? 'Android Auto ile yer değiştir' : 'Paneli geri getir');
    bubbleEnd = setTimeout(() => bubble(false), 4000);
  }
  b.inert = !on;
}
document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#swap,#grip')) bubble(false); });

function setConnection(connected) {
  S.connected = connected;
  if (!connected) {
    if (S.split) DO.split();
    // Losing a phone source should never start another source by itself.
    if (S.src === 'bt' || S.src === 'aa') {
      S.play = false;
      DO.change(() => { S.src = 'radio'; S.song = firstSong('radio'); }, 1);
    }
  }
  showConnection();
  paint();
}

// ── Driving. Two scenes at their own fixed pace: the speed only chooses between them ─
function pace() {
  const now = performance.now(), v = S.speed, fast = v > S.fastAt || (S.fast && v > S.fastAt - 5);
  if (v > 3) stood = now;
  // A stop at the lights does not send the camera round at once
  const moving = v > 8 || (S.moving && S.car === 'drive' && now - stood < 800 / rate);
  if (fast === S.fast && moving === S.moving) return;
  S.fast = fast; S.moving = moving; paint();
}
function setGoal(v) { goal = v; T.speed.to(v, reduced ? 0 : 0.8 + Math.abs(v - T.speed.v) / 45); $('#speed').value = v; $('#speedv').textContent = v; }
function setCar(v, resume) {
  if (S.car !== v) {
    if (!car || resume) {
      S.chargeLock = resume?.chargeLock ?? (v === 'charge');
      S.paused = resume?.paused ?? false;
    }
  }
  S.car = v;
  $(`[name=car][value=${v}]`).checked = true;
  if (v !== 'drive') S.moving = S.fast = false;
  setGoal(v === 'drive' ? 72 : 0);
  paint();
}

// ── One loop draws everything ────────────────────────────────────────────────
const fx = $('#fx'), g = fx.getContext('2d'), auto = $('#auto'), ghost = $('#ghost'), side = $('#side');
let last = performance.now(), fxOn = false, songShown = '', shownWide = -1, shownFlip = -1, shownBeside = -1, shownCompact = -1;
/** The player fills what the launcher has: all of it beside the rail, or the panel. */
function layout() { const m = $('#music').style; m.left = S.split ? `${panelLeft()}px` : '120px'; m.width = `${S.split ? panelWidth() : 1800}px`; }
function frame(now) {
  requestAnimationFrame(frame);
  // The car's computer draws 30 even pictures a second rather than 60 uneven ones.
  // The pixel look draws six, like its clips; thirty only while a finger moves the divider
  if (now - last < (PIXEL ? (drag ? 32 : 160) : car ? 30 : 0)) return;
  const dt = Math.min(PIXEL ? 0.25 : car ? 0.1 : 0.05, Math.max(0, now - last) / 1000) * rate, t = now / 1000; last = now;
  for (const k in T) T[k].step(dt);
  if (drag?.moved) { T.wide.v += (drag.x - T.wide.v) * (1 - Math.exp(-dt * 28)); T.wide.to_ = T.wide.v; T.wide.k = null; }
  S.speed = T.speed.v; if (S.car === 'drive') pace();
  // Two rows need extra room below the car on a narrow panel.
  if (S.split && !T.wide.k) cap = WIDEST;
  const compact = S.split && T.wide.v < 600 ? 1 : 0;
  if (T.compact.to_ !== compact) T.compact.to(compact, reduced ? 0 : 0.4);
  if (!(car && S.split && panel === 0 && !drag && !T.wide.k && car.autoShown)) player.draw(dt, place);
  const wide = T.wide.v;
  // Follow the moving edge on both opening and closing.
  if (T.beside.v !== shownBeside) screen.style.setProperty('--beside', shownBeside = T.beside.v);
  if (T.compact.v !== shownCompact) screen.style.setProperty('--lift', `${(shownCompact = T.compact.v) * 114}px`);
  const flip = T.flip.v;
  // The panel has arrived: the field that grew behind it is now exactly Android Auto's, with the same picture in it
  if (push && !T.flip.k) { push = null; shownWide = -1; }
  // The curtain stays a moment longer than the move: the map lays itself out anew behind it, as Android Auto does
  if (drag?.moved || T.wide.k || push) curtain = now;
  auto.toggleAttribute('data-moving', now - curtain < 700);
  if (wide !== shownWide || flip !== shownFlip || push) {
    shownWide = wide; shownFlip = flip;
    connectionFace();
    const gap = GAP * Math.min(1, wide / NARROW), left = panelLeft(), right = left + panelWidth(), round = Math.min(32, wide / 4);
    const put = (e, x, w, atLeft) => { e.style.visibility = w > 0 && wide <= 1915 ? 'visible' : 'hidden'; e.style.transform = `translate3d(${x}px,0,0)`; e.style.width = `${Math.max(0, w)}px`; e.style.borderRadius = atLeft ? `0 ${round}px ${round}px 0` : `${round}px 0 0 ${round}px`; };
    if (push) {
      const rooms = [[right + gap, 1920 - right - gap, false], [0, left - gap, true]];
      put(auto, ...rooms[push.from]); put(ghost, ...rooms[1 - push.from]);
    } else {
      const w = Math.max(1920 - WIDEST - GAP, 1920 - wide - gap);
      put(auto, S.flip ? 1920 - wide - gap - w : wide + gap, w, S.flip); ghost.style.visibility = 'hidden';
    }
    const middle = clamp(S.flip ? 1920 - wide - gap / 2 : wide + gap / 2, 14, 1906);
    grip.style.visibility = wide > 1915 || push ? 'hidden' : 'visible'; grip.style.transform = `translate3d(${middle - 40}px,0,0)`;
    grip.toggleAttribute('data-left', S.flip);
    $('#swap').style.left = `${clamp(middle - 50, 12, 1808)}px`;
    screen.style.setProperty('--panel', `${wide}px`); screen.style.setProperty('--panel-x', `${left}px`);
    side.style.width = `${panelWidth()}px`; side.style.left = `${left}px`; $('#music').style.opacity = side.style.opacity = clamp((wide - 170) / 150, 0, 1); if (S.split && S.music) layout();
  }
  // Moving the native ActivityView can interrupt Gecko's captured touch on Android 9.
  // Update the projection only after the divider has been released.
  if (car && !drag) {
    const on = S.split && !T.wide.k && !push && !S.stock && wide < 1915, w = on ? (panel === 0 ? 1920 : Math.round(1920 - wide - GAP)) : 0;
    car.place(on ? { on, x: panel === 0 || S.flip ? 0 : 1920 - w, w, left: S.flip, round: Math.round(Math.min(32, wide / 4)), day: S.look === 'day', backdrop: S.music ? 'music' : view(), bubble: $('#swap').inert ? '' : panel ? 'swap' : 'panel' } : { on });
  }
  if (S.play && !document.hidden) { song_ += dt / (current()[5] || 1e9); if (car) song_ = Math.min(1, song_); else if (song_ >= 1) DO.change(() => { S.song = nextSong(1); }, 1); }
  const time = filled(car ? Math.round(song_ * 200) / 200 : song_);
  if (time !== songShown || !car) { songShown = time; for (const e of $$('[data-time]')) e.style.transform = time; }
  fanSpeed += ((S.oto ? 2 : S.fan * 7 / 11) * 95 - fanSpeed) * (1 - Math.exp(-dt * 1.8));
  if (fanSpeed > 1 && !reduced && (!car || (S.page === 'climate' && !S.split))) { fanAngle = (fanAngle + fanSpeed * dt) % 360; for (const e of $$('.page.now .fan')) e.style.rotate = `${fanAngle}deg`; }
  overlay(now);
}

/** Climate preview. Charging light and reflections are baked into the energy loop. */
function overlay(now) {
  const still = player.resting && !welcoming, on = player.state;
  // The tyre markers belong to the final pose, including its lock/unlock clips.
  screen.toggleAttribute('data-wheels', on === 'vehicle' && S.page === on && !S.split && !S.apps);
  if (car) return;
  const warm = on === 'climate' && S.page === on && !S.split && !S.apps && still ? 1 : 0; if (T.warm.to_ !== warm) T.warm.to(warm, warm ? 0.9 : 0.25);
  if (T.warm.v < 0.002) { if (fxOn) g.clearRect(0, 0, 1920, 720); fxOn = false; return; }
  fxOn = true; g.clearRect(0, 0, 1920, 720);
  const [x, y] = A.climate.glass, k = (S.temp - 22) / 6, r = 150 + Math.sin(now / 900) * 6;
  const c = g.createRadialGradient(x, y, 0, x, y, r), hot = S.look === 'night' ? ['#ff9a5c', '#6cc4ff'] : ['#d9691f', '#2f8fd6'], col = hot[k >= 0 ? 0 : 1];
  c.addColorStop(0, col); c.addColorStop(1, `${col}00`); g.globalAlpha = 0.6 * Math.min(1, Math.abs(k) + 0.12) * T.warm.v; g.fillStyle = c;
  g.save(); g.translate(x, y); g.scale(1, 0.55); g.translate(-x, -y); g.fillRect(x - r, y - r, r * 2, r * 2); g.restore(); g.globalAlpha = 1;
}

/** The lamps can change during the opening: its clip ends in the theme it began with, then both change together. */
function followLook() { if (welcoming || chosenLook() === S.look) return; setLook(chosenLook()); player.look(S.look); }
async function welcome(boot) {
  if (welcoming) return; welcoming = true;
  endDrag(); S.stock = S.apps = S.split = S.music = false; S.page = 'home'; if (S.car === 'drive') setCar('park');
  screen.classList.add('welcome'); T.wide.to(1920, 0); T.beside.to(0, 0); paint();
  try { await player.welcome(() => screen.classList.remove('welcome'), WELCOME_UI, boot ? 0 : 0.45); } finally { screen.classList.remove('welcome'); welcoming = false; followLook(); maybeOpenAuto(); paint(); }
}

// ── The page around ─────────────────────────────────────────────────────────
/** The car's screen: 10.25 inches, 1920 x 720. */
const CAR_MM = 10.25 * 25.4 * 1920 / Math.hypot(1920, 720), trim = $('#trim');
trim.value = localStorage.getItem('trim') || 1;
const monitors = car ? [] : await fetch('/monitor').then((r) => r.json()).catch(() => []);
/** Monitor pixels per millimetre, whatever the browser's zoom. */
function density() {
  const wide = window.screen.width * devicePixelRatio, m = monitors.filter((x) => x.mm).sort((p, q) => Math.abs(p.px - wide) - Math.abs(q.px - wide))[0];
  return m ? m.px / m.mm * trim.value : null;
}
function fit() {
  if (car) { screen.style.transform = `scale(${Math.min(innerWidth / 1920, innerHeight / 720)})`; return; }
  const mode = $('[name=zoom]:checked').value, d = density(), real = mode === 'real' && d;
  // Whole monitor pixels, so that nothing is blurred by half a pixel
  const k = mode === 'one' ? 1 / devicePixelRatio : real ? Math.round(CAR_MM * d) / devicePixelRatio / 1920 : Math.min((innerWidth - 32) / 1920, (innerHeight - 130) / 720);
  screen.style.transform = `scale(${k})`; $('#fit').style.cssText = `width:${1920 * k}px;height:${720 * k}px`;
  $('#ruler').hidden = !real;
  if (real) {
    $('#line').style.width = `${100 * d / devicePixelRatio}px`;
    $('#size').textContent = `Çizgi 100 mm. Ekran ${tr(CAR_MM)} × ${tr(CAR_MM * 720 / 1920)} mm. Araba ${Math.round(1920 / CAR_MM * 25.4)} ppi, bu monitör ${Math.round(d * 25.4)} ppi.`;
  }
}
trim.addEventListener('input', () => { localStorage.setItem('trim', trim.value); fit(); });
addEventListener('resize', fit);
$('#speed').addEventListener('input', (e) => { const v = Number(e.target.value); if (S.car !== 'drive') setCar('drive'); setGoal(v); });
$('#shell').addEventListener('change', (e) => {
  const { name, value } = e.target;
  if (name === 'phone') return setConnection(value === 'on');
  if (name === 'zoom') return fit();
  if (name === 'rate') { rate = Number(value); player.speed(rate); for (const a of document.getAnimations()) a.playbackRate = rate; return; }
  if (name === 'car') return setCar(value);
  if (name === 'look') return followLook();
});
document.addEventListener('transitionrun', () => { if (rate !== 1) for (const a of document.getAnimations()) a.playbackRate = rate; });
$('#welcome').addEventListener('click', () => welcome());
if (!car) setInterval(() => {
  if (S.car === 'drive' && !T.speed.k && goal > 20) T.speed.to(goal + Math.round(Math.sin(Date.now() / 4000) * 2), 1.5);
  if (charging()) S.soc = Math.min(S.limit, S.soc + .05 * acPower[S.current] / acPower.Maksimum);
}, 1600);
setInterval(paint, 500);

// The interface starts hidden: at the first opening nothing may show before the clip
const opening = !reduced && !new URLSearchParams(location.search).has('still');
S.theme = theme;
followLook();
if (!opening) { player.first(); screen.classList.remove('welcome'); }
showConnection(); paintAir(); mood(); fit(); paint(); setGoal(0); $('#speedv').textContent = 0;
requestAnimationFrame(frame);
window.ready = true;
if (car) {
  const own = { ...DO };
  Object.assign(DO, {
    play() { S.play = !S.play; car.holdPlay(); car.send('play', S.play); },
    skip(d, b) {
      const step = Number(d);
      anim($('.i', b), [{ translate: '0 0' }, { translate: `${step * 9}px 0` }, { translate: '0 0' }], 420);
      if ((S.src === 'radio' && S.stations === 'fav' || S.src === 'local' && S.tracks === 'fav') && shownSongs().length) {
        DO.pick(nextSong(step));
      } else car.send('skip', step);
    },
    src(k) { if (!S.music) DO.music(); if (k === S.src) return; car.holdSource(k); car.fromText = null; car.send('src', k); DO.change(() => { S.src = k; S.song = 0; }, 1); },
    pick(i) { if (S.src === 'local') { car.send('localTrack', Number(i)); $('#music').removeAttribute('data-list'); return; } if (S.src !== 'radio') return; const s = items()[i], d = Number(i) - S.song; if (s?.[7]) car.send('tune', s[7]); if (d) DO.change(() => { S.song = Number(i); }, Math.sign(d)); },
    fav(i, b) { const s = items()[i ?? S.song]; if (S.src === 'radio' && s?.[7]) car.send('fav', s[7]); own.fav(i, b); },
    page(p, b) { if (p !== 'phone') return own.page(p, b); anim($('.i', b), RAILMOVE.phone, 620, 'cubic-bezier(.3,.7,.2,1)'); car.send('open', 'Telefon'); },
    none(t) { car.send('open', t); },
    stock() { car.send('stock'); },
  });
  $('#seek').addEventListener('change', (e) => car.send('seek', e.target.value / 1000));
  // Not known yet: a phone already there at the start counts as one that just connected
  S.connected = false;
  car.start({
    S, sources: SOURCES, toast, mood, paint, pressures, history: drawHistory, apps: showInstalled,
    favourites(names) { favourites.clear(); for (const n of names) favourites.add(n); },
    change(put) { DO.change(put, 1); },
    position(part) { if (!current()[5]) song_ = 0; else if (document.activeElement !== $('#seek') && Math.abs(part - song_) * (current()[5] || 1) > 2) song_ = clamp(part, 0, 1); },
    night(on) { $(`[name=look][value=${on ? 'night' : 'day'}]`).checked = true; followLook(); },
    car(v) { if (v === S.car) return; S.car = v; if (v !== 'drive') { S.moving = S.fast = false; T.speed.to(0, 0.3); } },
    speed(v) { if (S.car === 'drive' && T.speed.to_ !== v) T.speed.to(v, reduced ? 0 : 0.7); },
    connected(on, open, saved) {
      if (!readAutoLayout) {
        readAutoLayout = true;
        if (Number.isInteger(saved?.width) && Number.isInteger(saved.splitWidth) && typeof saved.left === 'boolean') autoLayout = {
          width: saved.width === 0 ? 0 : clamp(saved.width, NARROW, WIDEST),
          splitWidth: clamp(saved.splitWidth, NARROW, WIDEST),
          left: saved.left,
        };
      }
      if (on && open && (!S.connected || !autoOpen)) pendingAutoOpen = true;
      S.connected = on; autoOpen = open;
      if (!autoOpen) pendingAutoOpen = false;
      if (!on && S.split) DO.split();
      maybeOpenAuto();
      showConnection();
    },
    /** The Home key: Android Auto goes at any width and the whole home screen comes. */
    home() { if (S.split) DO.split(); S.music = S.apps = S.sheet = S.stock = false; S.page = 'home'; paint(); },
    /** The car starts again: the first profile is the next one. */
    async welcome() {
      S.profile = 1;
      pendingAutoOpen = S.connected && autoOpen;
      if (!reduced) await welcome();
      else maybeOpenAuto();
      paint();
    },
    tap(name) { DO[name]?.(); paint(); },
    appsTap: nativeAppsPilot ? (action) => {
      const button = [...appPage.querySelectorAll('button')].find((entry) => entry.dataset.a === action);
      if (!S.apps || S.stock || S.split || !button || button.disabled) return;
      if (S.sound) tap();
      button.click();
    } : null,
    dividerDrag(phase, x) {
      if (phase === 'down' && !drag && S.split) startDivider('native', x);
      if (drag?.id !== 'native') return;
      if (phase === 'move') moveDivider(x);
      if (phase === 'up' || phase === 'cancel') dropDivider(x, phase === 'cancel');
    },
  });
}
if (opening) welcome(true);
