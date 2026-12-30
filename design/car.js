// The link between this design and the car. In a browser there is no car and `car` is null: the page shows its samples.
// Inside the launcher the app serves this same page, marks it with data-app and answers at car/events (state) and car/do (commands).
const inCar = document.documentElement.hasAttribute('data-app');

/** What the car and the page both change. A change made on the page goes to the car and stays shown until the car had time to follow. */
const SHARED = ['temp', 'fan', 'ac', 'oto', 'air', 'arka', 'cam', 'yuz', 'ayak', 'kd', 'ks', 'dir', 'mode', 'power', 'steer', 'pedal', 'regen', 'tek', 'serit', 'carp', 'hiz', 'kilit', 'sis',
  'limit', 'current', 'chargeLock', 'paused', 'v2l', 'isit', 'engine', 'cylinders', 'engineVol'];
/** A finger still moves on these: only the value it stops at is sent. */
const SLOW = new Set(['temp', 'fan', 'limit', 'engineVol']);
const HOLD = 6000;

function create() {
  const known = {}, held = {}; let queue = {}, timer = null, started = false, song = '', source = null, sourceUntil = 0, playUntil = 0;
  const post = (body) => fetch('car/do', { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
  const flush = () => { const set = queue; queue = {}; timer = null; post({ set }); };
  const self = {
    out: null, inside: null, range: null, avg: null, kw: null, minutes: null, charging: false, tyres: null, aux: null, history: null, historyAvg: null, bt: false, profiles: null, fromText: null, aaRect: '', autoShown: false,
    send: (name, value) => post({ do: name, value }),
    /** Called on every paint: what differs from what the car last said was changed on the page. */
    sync(S) {
      if (!started) return;
      let slow = false, any = false;
      for (const k of SHARED) if (S[k] !== known[k]) { known[k] = S[k]; held[k] = performance.now() + HOLD; queue[k] = S[k]; any = true; slow ||= SLOW.has(k); }
      if (!any) return;
      clearTimeout(timer); timer = setTimeout(flush, slow || Object.keys(queue).some((k) => SLOW.has(k)) ? 280 : 20);
    },
    holdSource(src) { source = src; sourceUntil = performance.now() + 8000; },
    holdPlay() { playUntil = performance.now() + 2500; },
    /** ui: what the page lets the car change. */
    start(ui) {
      const { S } = ui;
      const media = (m) => {
        const now = performance.now();
        if (now > sourceUntil || m.src === source) {
          source = null;
          const lists = ui.sources, one = [m.title, m.artist, ...m.colors, m.seconds || undefined, m.art || ''];
          const radio = m.src === 'radio'; let list = radio && m.stations.length ? m.stations.map((s) => [s.name, s.detail, ...s.colors, undefined, '', s.id]) : [one];
          let index = radio && m.stations.length ? m.stations.findIndex((s) => s.on) : 0;
          if (m.src === 'local' && m.tracks?.length) {
            list = m.tracks.map(([title, artist, seconds, id]) => [title, artist, ...m.colors, seconds || undefined, '', id]);
            index = m.track; list[index] = [...one, list[index][7]];
          }
          if (index < 0) { list.unshift(one); index = 0; } else if (radio && m.art) list[index][6] = m.art;
          const next = `${m.src}\n${m.title}\n${m.artist}`, put = () => {
            lists[m.src].items = list; S.src = m.src; S.song = index; self.fromText = m.from;
            if (radio) ui.favourites(m.stations.filter((s) => s.fav).map((s) => s.id));
          };
          if (next !== song && song) { song = next; ui.change(put); } else { song = next; put(); ui.mood(); }
        }
        if (now > playUntil) S.play = m.playing;
        if (m.seconds) ui.position((m.playing ? (Date.now() - m.base) / 1000 : m.at) / m.seconds); else ui.position(0);
      };
      const state = (m) => {
        const now = performance.now();
        self.charging = m.car === 'charge' && m.paused === false;
        for (const k of SHARED) {
          if (!(k in m)) continue;
          if (held[k] > now && m[k] !== S[k]) continue;
          held[k] = 0; S[k] = known[k] = m[k];
        }
        for (const k of ['outsideC', 'socKnown', 'out', 'inside', 'range', 'avg', 'kw', 'minutes', 'tyres', 'aux', 'history', 'historyAvg', 'bt', 'profiles', 'radioBand', 'radioBridge']) self[k] = m[k] ?? null;
        S.soc = m.soc ?? 0;
        ui.night(m.night); ui.car(m.car); ui.speed(m.speed ?? 0); ui.connected(m.aa, m.aaAutoOpen, m.aaLayout);
        started = true; media(m.media); ui.pressures(); ui.history(); ui.paint();
      };
      const events = new EventSource('car/events');
      events.addEventListener('state', (e) => state(JSON.parse(e.data)));
      events.addEventListener('toast', (e) => ui.toast(e.data));
      events.addEventListener('apps', (e) => ui.apps(JSON.parse(e.data)));
      events.addEventListener('auto', (e) => { self.autoShown = e.data === self.aaRect; });
      events.addEventListener('aaReset', () => { self.aaRect = ''; self.autoShown = false; });
      events.addEventListener('home', () => ui.home());
      events.addEventListener('welcome', () => ui.welcome());
      events.addEventListener('tap', (e) => ui.tap(e.data));
      if (ui.appsTap) events.addEventListener('nativeAppsTap', (e) => ui.appsTap(e.data));
      events.addEventListener('dividerDrag', (e) => {
        const [phase, x] = e.data.split(' ');
        ui.dividerDrag(phase, Number(x));
      });
    },
    /** Where Android Auto's own picture belongs, for the app that lays it there. */
    place(rect) {
      const text = JSON.stringify(rect); if (text === self.aaRect) return;
      self.aaRect = text; self.autoShown = false; post({ do: 'place', value: { ...rect, key: text } });
    },
  };
  return self;
}
export const car = inCar ? create() : null;
