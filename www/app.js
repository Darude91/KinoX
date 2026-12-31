/* Kino-X — IPTV voor Android, Windows en de browser.
 * Bronnen: gratis (iptv-org, Internet Archive, Blender) + eigen abonnementen (Xtream Codes / M3U).
 * Alle series, films en zenders blijven altijd zichtbaar; er wordt niets gecontroleerd, verborgen of samengevoegd.
 */
'use strict';

// ---------- Omgeving ----------
const ENV = (() => {
  const cap = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  const electron = /Electron/i.test(navigator.userAgent);
  const v = document.createElement('video');
  const nativeHls = !!v.canPlayType('application/vnd.apple.mpegurl');
  const tvUA = /\b(Android ?TV|GoogleTV|AFT\w*|BRAVIA|SHIELD|Tizen|Web0S|SMART-?TV|HbbTV|CrKey)\b/i.test(navigator.userAgent)
    || (cap && matchMedia('(any-pointer:none)').matches);
  const platform = cap && window.Capacitor.getPlatform ? window.Capacitor.getPlatform() : '';
  const ios = platform === 'ios', android = cap && !ios;
  return { cap, ios, android, electron, native: cap || electron, nativeHls, tvUA, https: location.protocol === 'https:' };
})();

// "Lite" = apparaten waar zware effecten (blur, schaduwen, vaste achtergrond) het scrollen traag maken: Android-app, tv, touch
const LITE = !!(ENV.cap || ENV.tvUA || (window.matchMedia && matchMedia('(hover:none)').matches));
document.documentElement.classList.toggle('lite', LITE);

// ---------- Kleurthema ----------
const THEMES = {
  neon: ['Neon (standaard)', '#22e3ff', '#b39dff', '#ff4fd8', 'linear-gradient(120deg,#22e3ff,#7c5cff 55%,#ff4fd8)'],
  zonsondergang: ['Zonsondergang', '#ffb347', '#ff8a65', '#ff4f7b', 'linear-gradient(120deg,#ffb347,#ff5e62 55%,#c2185b)'],
  oceaan: ['Oceaan', '#4cc9f0', '#7aa7ff', '#a06cff', 'linear-gradient(120deg,#4cc9f0,#4361ee 55%,#7209b7)'],
  bos: ['Bos', '#7bed9f', '#4cd9a0', '#22c3c3', 'linear-gradient(120deg,#9bf08a,#2ecc71 55%,#16a085)'],
  roos: ['Roze nacht', '#ff7eb3', '#ff9ad5', '#b980ff', 'linear-gradient(120deg,#ff9ad5,#ff4fd8 55%,#a855f7)'],
};
function applyTheme(id) {
  const t = THEMES[id] || THEMES.neon, st = document.documentElement.style;
  st.setProperty('--acc', t[1]); st.setProperty('--acc2', t[2]); st.setProperty('--acc3', t[3]); st.setProperty('--grad', t[4]);
}

// ---------- Opslag ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem('kd.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('kd.' + k, JSON.stringify(v)); } catch {} },
};

const BUILTIN = [
  { id: 'iptv-movies', name: 'iptv-org · Filmkanalen', desc: 'Gratis live filmkanalen wereldwijd', type: 'm3u', tab: 'film', url: 'https://iptv-org.github.io/iptv/categories/movies.m3u', on: true },
  { id: 'iptv-series', name: 'iptv-org · Seriekanalen', desc: 'Gratis live seriekanalen wereldwijd', type: 'm3u', tab: 'series', url: 'https://iptv-org.github.io/iptv/categories/series.m3u', on: true },
  { id: 'iptv-classic', name: 'iptv-org · Klassiekers', desc: 'Kanalen met klassieke films en tv', type: 'm3u', tab: 'film', url: 'https://iptv-org.github.io/iptv/categories/classic.m3u', on: true },
  { id: 'iptv-animation', name: 'iptv-org · Animatie', desc: 'Tekenfilm- en animatiekanalen', type: 'm3u', tab: 'series', url: 'https://iptv-org.github.io/iptv/categories/animation.m3u', on: true },
  { id: 'iptv-kids', name: 'iptv-org · Kinderkanalen', desc: 'Gratis kinder- en tekenfilmkanalen wereldwijd', type: 'm3u', tab: 'series', url: 'https://iptv-org.github.io/iptv/categories/kids.m3u', on: true },
  { id: 'iptv-family', name: 'iptv-org · Familie', desc: 'Gratis familiekanalen', type: 'm3u', tab: 'series', url: 'https://iptv-org.github.io/iptv/categories/family.m3u', on: true },
  { id: 'iptv-comedy', name: 'iptv-org · Comedy', desc: 'Gratis comedykanalen', type: 'm3u', tab: 'series', url: 'https://iptv-org.github.io/iptv/categories/comedy.m3u', on: true },
  { id: 'iptv-doc', name: 'iptv-org · Documentaires', desc: 'Gratis documentairekanalen', type: 'm3u', tab: 'film', url: 'https://iptv-org.github.io/iptv/categories/documentary.m3u', on: false },
  { id: 'iptv-nl', name: 'iptv-org · Nederland', desc: 'Gratis Nederlandse zenders (Live TV)', type: 'm3u', tab: 'live', url: 'https://iptv-org.github.io/iptv/countries/nl.m3u', on: true },
  { id: 'iptv-nld', name: 'iptv-org · Nederlandstalig', desc: 'Alle gratis zenders in het Nederlands (ook uit België)', type: 'm3u', tab: 'live', url: 'https://iptv-org.github.io/iptv/languages/nld.m3u', on: false },
  { id: 'free-tv', name: 'Free-TV · Gratis zenders', desc: 'Gecureerde lijst van legale gratis tv-zenders (o.a. NL/BE)', type: 'm3u', tab: 'live', url: 'https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8', on: false },
  { id: 'iptv-be', name: 'iptv-org · België', desc: 'Gratis Belgische zenders (Live TV)', type: 'm3u', tab: 'live', url: 'https://iptv-org.github.io/iptv/countries/be.m3u', on: false },
  { id: 'archive-films', name: 'Internet Archive · Films', desc: 'Duizenden rechtenvrije speelfilms (on demand)', type: 'archive', tab: 'film', on: true },
  { id: 'archive-tv', name: 'Internet Archive · Series', desc: 'Klassieke tv-series en tekenfilms (on demand)', type: 'archive', tab: 'series', on: true },
  { id: 'peertube-tv', name: 'PeerTube · Tekenfilms & kinderseries', desc: 'Gratis video\'s met Creative Commons-licentie (via SepiaSearch)', type: 'peertube', tab: 'series', on: true },
  { id: 'peertube-film', name: 'PeerTube · Korte & lange films', desc: 'Gratis films met Creative Commons-licentie (via SepiaSearch)', type: 'peertube', tab: 'film', on: true },
];

// PeerTube (open, gedecentraliseerd videonetwerk): alleen video's met een Creative Commons-licentie (1–7), zonder NSFW
const PT_SEARCH = 'https://sepiasearch.org/api/v1/search/videos';
const PT_ROWS = {
  series: [['Tekenfilms', 'tekenfilm'], ['Cartoons', 'cartoon'], ['Kinderseries', 'kinderserie'], ['Animatie', 'animation'], ['Voor kinderen', 'kids'], ['Sprookjes', 'sprookje fairy tale']],
  film: [['Animatiefilms', 'animated film'], ['Open films', 'open movie'], ['Korte films', 'short film'], ['Speelfilms', 'full movie']],
};
const PT_MIN = { series: 120, film: 900 };   // minimale duur in seconden

const ARCHIVE_ROWS = {
  film: [
    ['Populaire klassiekers', 'collection:feature_films AND mediatype:movies'],
    ['Sciencefiction & horror', 'collection:SciFi_Horror'],
    ['Film noir', 'collection:film_noir'],
    ['Comedy', 'collection:feature_films AND subject:comedy'],
    ['Kinder- & familiefilms', 'collection:feature_films AND (subject:children OR subject:kids OR subject:family OR subject:"fairy tale" OR subject:fairytale)'],
    ['Animatiefilms', '(collection:feature_films OR collection:animationandcartoons) AND (subject:animation OR subject:cartoon OR subject:animated)'],
    ['Blender open films', '(creator:"Blender Foundation" OR creator:"Blender Institute")'],
    ['Avontuur', 'collection:feature_films AND subject:adventure'],
    ['Documentaires', 'collection:feature_films AND subject:documentary'],
    ['Western', 'collection:feature_films AND subject:western'],
    ['Stomme films', 'collection:silent_films'],
  ],
  series: [
    ['Klassieke tv-series', 'collection:classic_tv'],
    ['Klassieke tekenfilms', 'collection:classic_cartoons'],
    ['Tekenfilms voor kinderen', 'collection:animationandcartoons'],
    ['Kinder-tv', 'collection:classic_tv AND (subject:children OR subject:kids OR subject:cartoon OR subject:puppet OR subject:"children\'s")'],
    ['Zaterdagochtend-cartoons', 'subject:"saturday morning" OR subject:"saturday morning cartoons"'],
    ['Sprookjes & verhalen', '(subject:"fairy tale" OR subject:fairytale OR subject:"fairy tales" OR subject:storytime) AND (collection:animationandcartoons OR collection:classic_cartoons OR collection:classic_tv)'],
    ['Tv-comedy', 'collection:classic_tv AND subject:comedy'],
    ['Tv-western', 'collection:classic_tv AND subject:western'],
  ],
};

const state = {
  tab: 'film',
  q: '',
  settings: LS.get('settings', { proxy: '', builtin: {}, langs: [] }),
  subs: LS.get('subs', []),
  rows: [],                            // {id, tab, title, items:[], more?:fn, src}
  subStatus: {},                       // sub.id -> {ok, msg}
};
if (!Array.isArray(state.settings.langs)) state.settings.langs = [];
delete state.settings.scan;   // oude instelling 'Streams controleren' bestaat niet meer
state.settings.grid = Object.assign({ sort: 'pop', decade: '', rating: 0 }, state.settings.grid || {});
if (!('omdbKey' in state.settings)) state.settings.omdbKey = '';
if (!('osKey' in state.settings)) state.settings.osKey = '';
if (!('catchupExt' in state.settings)) state.settings.catchupExt = 'm3u8';
if (!('recPre' in state.settings)) state.settings.recPre = 1;     // opnames: minuten eerder beginnen
if (!('recPost' in state.settings)) state.settings.recPost = 5;   // opnames: minuten later stoppen
if (!state.settings.liveEngine) state.settings.liveEngine = 'auto';          // live-speler: auto | native | hls | ext
if (!('liveAutoExt' in state.settings)) state.settings.liveAutoExt = true;   // lukt de webspeler niet → automatisch mpv/MPVNova
const OS_DEFAULT_KEY = 'EYlvVF78m17dj1WcoRSVKCU0p4FxIMHa'; // standaard-sleutel; eigen sleutel in ⚙ gaat voor
const osKeyVal = () => state.settings.osKey || OS_DEFAULT_KEY;
if (state.settings.langs.length) setTimeout(() => applyIptvLangs(), 0);
if (!state.settings.tvMode) state.settings.tvMode = 'auto';
if (!THEMES[state.settings.theme]) state.settings.theme = 'neon';
applyTheme(state.settings.theme);
if (!state.settings.tvScale) state.settings.tvScale = 1;
// mpv is de standaardspeler in de apps, ingebouwd in Kino-X zelf (Android: libmpv, tv met MPVNova-bediening; Windows: mpv in het app-venster); de browser-versie houdt de webspeler.
const MPV_DEFAULT = (ENV.native && !ENV.ios) || /Android/i.test(navigator.userAgent);   // iOS: ingebouwde speler (native HLS/AirPlay)
state.settings.ext = Object.assign({ always: MPV_DEFAULT, app: MPV_DEFAULT ? 'auto' : 'chooser', pkg: '', winPath: '', winArgs: '' }, state.settings.ext || {});
if (MPV_DEFAULT && !state.settings.ext.mpvDefault) {   // eenmalig: bestaande installaties ook op mpv zetten
  state.settings.ext.mpvDefault = 1;
  state.settings.ext.always = true;
  if (state.settings.ext.app === 'chooser') state.settings.ext.app = 'auto';
  if (ENV.electron) state.settings.ext.winPath = '';   // wordt hieronder opnieuw gekozen: ingebouwde/gevonden mpv
  LS.set('settings', state.settings);
}
if (MPV_DEFAULT && !state.settings.ext.liveMpv) {   // eenmalig: live tv standaard in mpv (zelf gekozen hls.js/ingebouwd blijft staan)
  state.settings.ext.liveMpv = 1;
  if (!state.settings.liveEngine || state.settings.liveEngine === 'auto') state.settings.liveEngine = 'ext';
  LS.set('settings', state.settings);
}
if (state.settings.ext && (state.settings.ext.app === 'mpv' || state.settings.ext.app === 'mpvnova')) { state.settings.ext.app = 'auto'; LS.set('settings', state.settings); }   // losse mpv-apps bestaan niet meer
if (MPV_DEFAULT && !state.settings.ext.embedFirst) {   // eenmalig (2.10.2): de ingebouwde libmpv is weer eerste keus; oude "nee"/mislukt-tellers weg
  state.settings.ext.embedFirst = 1;
  LS.set('realNo', 0); LS.set('mpvEmbedFail', 0);
  LS.set('settings', state.settings);
}
for (const b of BUILTIN) if (!(b.id in state.settings.builtin)) state.settings.builtin[b.id] = b.on;

const $ = (s, el = document) => el.querySelector(s);
const ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }, ESC_RE = /[&<>"']/;
const esc = s => { s = String(s ?? ''); return ESC_RE.test(s) ? s.replace(/[&<>"']/g, c => ESC_MAP[c]) : s; };
const saveSettings = () => LS.set('settings', state.settings);
const saveSubs = () => LS.set('subs', state.subs);
try { localStorage.removeItem('kd.avail'); } catch {} // oude cache opruimen

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.hidden = true), ms);
}

// ---------- Talen ----------
// code: [Nederlandse naam, ...aliassen (ISO 639-2, Engelse/eigen naam)]
const LANGS = {
  nl: ['Nederlands', 'dut', 'nld', 'dutch', 'nederlands', 'vlaams', 'flemish'],
  en: ['Engels', 'eng', 'english'],
  de: ['Duits', 'ger', 'deu', 'german', 'deutsch'],
  fr: ['Frans', 'fre', 'fra', 'french', 'français', 'francais'],
  es: ['Spaans', 'spa', 'spanish', 'español', 'espanol', 'castellano', 'latino'],
  it: ['Italiaans', 'ita', 'italian', 'italiano'],
  pt: ['Portugees', 'por', 'portuguese', 'português', 'portugues'],
  tr: ['Turks', 'tur', 'turkish', 'türkçe', 'turkce'],
  ar: ['Arabisch', 'ara', 'arabic', 'عربي'],
  ru: ['Russisch', 'rus', 'russian', 'русский'],
  pl: ['Pools', 'pol', 'polish', 'polski'],
  uk: ['Oekraïens', 'ukr', 'ukrainian'],
  ro: ['Roemeens', 'rum', 'ron', 'romanian', 'română'],
  hu: ['Hongaars', 'hun', 'hungarian', 'magyar'],
  cs: ['Tsjechisch', 'cze', 'ces', 'czech'],
  el: ['Grieks', 'gre', 'ell', 'greek'],
  sv: ['Zweeds', 'swe', 'swedish', 'svenska'],
  da: ['Deens', 'dan', 'danish', 'dansk'],
  no: ['Noors', 'nor', 'nob', 'norwegian', 'norsk'],
  fi: ['Fins', 'fin', 'finnish', 'suomi'],
  sr: ['Servisch', 'srp', 'serbian'],
  hr: ['Kroatisch', 'hrv', 'croatian'],
  bg: ['Bulgaars', 'bul', 'bulgarian'],
  sq: ['Albanees', 'alb', 'sqi', 'albanian'],
  fa: ['Perzisch', 'per', 'fas', 'persian', 'farsi'],
  he: ['Hebreeuws', 'heb', 'hebrew'],
  hi: ['Hindi', 'hin', 'hindi'],
  ur: ['Urdu', 'urd', 'urdu'],
  bn: ['Bengaals', 'ben', 'bengali', 'bangla'],
  ta: ['Tamil', 'tam', 'tamil'],
  zh: ['Chinees', 'chi', 'zho', 'chinese', 'mandarin', 'cantonese'],
  ja: ['Japans', 'jpn', 'japanese'],
  ko: ['Koreaans', 'kor', 'korean'],
  th: ['Thai', 'tha', 'thai'],
  vi: ['Vietnamees', 'vie', 'vietnamese'],
  id: ['Indonesisch', 'ind', 'indonesian', 'bahasa'],
  ms: ['Maleis', 'may', 'msa', 'malay'],
  tl: ['Filipijns', 'tgl', 'fil', 'tagalog', 'filipino'],
  zz: ['Geen (stom)', 'zxx', 'silent', 'no linguistic content'],
};
const LANG_ALIAS = new Map();
for (const [code, [name, ...al]] of Object.entries(LANGS)) [code, name.toLowerCase(), ...al].forEach(a => LANG_ALIAS.set(a, code));
// landcode -> taal (voor "NL | Films", "UK: Sky", tvg-id "NPO1.nl")
const COUNTRY_LANG = { nl: 'nl', be: 'nl', uk: 'en', gb: 'en', us: 'en', usa: 'en', ca: 'en', au: 'en', ie: 'en', nz: 'en', en: 'en',
  de: 'de', at: 'de', fr: 'fr', es: 'es', mx: 'es', ar: 'es', co: 'es', cl: 'es', it: 'it', pt: 'pt', br: 'pt', tr: 'tr',
  ru: 'ru', pl: 'pl', ua: 'uk', ro: 'ro', hu: 'hu', cz: 'cs', gr: 'el', se: 'sv', dk: 'da', no: 'no', fi: 'fi', rs: 'sr',
  hr: 'hr', bg: 'bg', al: 'sq', ir: 'fa', il: 'he', in: 'hi', pk: 'ur', cn: 'zh', hk: 'zh', tw: 'zh', jp: 'ja', kr: 'ko',
  th: 'th', vn: 'vi', id: 'id', my: 'ms', ph: 'tl', sa: 'ar', ae: 'ar', eg: 'ar', ma: 'ar', dz: 'ar', iq: 'ar', qa: 'ar' };
const langName = c => (c === 'und' ? 'Onbekend' : (LANGS[c] || [c])[0]);
const normLang = v => { const k = String(v || '').trim().toLowerCase(); return LANG_ALIAS.get(k) || LANG_ALIAS.get(k.slice(0, 3)) || null; };
const uniq = a => [...new Set(a.filter(Boolean))];
/** Taal afleiden uit een label als "NL | Films", "[DE] Kino", "|UK| Sky", "Dutch Movies" */
function labelLangs(...labels) {
  for (const l of labels) {
    if (!l) continue;
    const m = String(l).match(/^\s*[\[|(]?\s*([A-Za-z]{2,3})\s*[\]|):\-–•]/) || String(l).match(/[|\[]\s*([A-Z]{2,3})\s*[|\]]/);
    if (m) { const c = COUNTRY_LANG[m[1].toLowerCase()] || normLang(m[1]); if (c && m[1].length >= 2) return [c]; }
    const words = String(l).toLowerCase().split(/[^\p{L}]+/u);
    const hit = uniq(words.filter(w => w.length > 3).map(w => LANG_ALIAS.get(w)));
    if (hit.length) return hit;
  }
  return [];
}
function entryLangs(e) {
  const tl = e.attrs['tvg-language'];
  if (tl) { const l = uniq(tl.split(/[;,]/).map(normLang)); if (l.length) return l; }
  const fromLabel = labelLangs(e.attrs['group-title'], e.name);
  if (fromLabel.length) return fromLabel;
  const cc = (e.attrs['tvg-id'] || '').match(/\.([a-z]{2})(@|$)/i);
  if (cc && COUNTRY_LANG[cc[1].toLowerCase()]) return [COUNTRY_LANG[cc[1].toLowerCase()]];
  return ['und'];
}

// ---------- Netwerk ----------
const px = url => (!ENV.native && state.settings.proxy ? state.settings.proxy + encodeURIComponent(url) : url);
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, r) => setTimeout(() => r(new Error('timeout')), ms))]);

async function http(url, { type = 'text', timeout = 20000, headers } = {}) {
  const r = await withTimeout(fetch(px(url), { headers, cache: 'no-store' }), timeout);
  if (!r.ok && r.status !== 206) throw new Error('HTTP ' + r.status);
  return type === 'json' ? r.json() : r.text();
}

// ---------- Cache (automatisch, IndexedDB) ----------
const IDB = (() => {
  let p;
  const open = () => p || (p = new Promise((res, rej) => {
    const r = indexedDB.open('kijkdoos', 2);
    r.onupgradeneeded = () => ['http', 'avail', 'omdb', 'dl'].forEach(n => r.result.objectStoreNames.contains(n) || r.result.createObjectStore(n));
    r.onsuccess = () => res(r.result); r.onerror = () => { p = null; rej(r.error); }; r.onblocked = () => { p = null; rej(new Error('idb geblokkeerd')); };
  }));
  const run = async (store, mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => { const t = db.transaction(store, mode); const q = fn(t.objectStore(store)); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('idb afgebroken')); });   // onabort: o.a. opslag vol — anders blijft de belofte eeuwig hangen
  };
  return {
    get: (st, k) => run(st, 'readonly', o => o.get(k)).catch(() => undefined),
    set: (st, k, v) => run(st, 'readwrite', o => o.put(v, k)).catch(() => {}),
    clear: st => run(st, 'readwrite', o => o.clear()).catch(() => {}),
    prune: async (st, maxAge) => { try { const db = await open(); await new Promise(res => { const t = db.transaction(st, 'readwrite'), c = t.objectStore(st).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { const v = cur.value; if (v && typeof v.t === 'number' && Date.now() - v.t > maxAge) cur.delete(); cur.continue(); } };
      t.oncomplete = t.onerror = t.onabort = () => res(); }); } catch {} },
    entries: async st => { try { const db = await open(); return await new Promise(res => { const out = [], c = db.transaction(st).objectStore(st).openCursor();
      c.onsuccess = () => { const cur = c.result; if (cur) { out.push([cur.key, cur.value]); cur.continue(); } else res(out); }; c.onerror = () => res(out); }); } catch { return []; } },
  };
})();
// Cache werkt automatisch, zoals bij streamingapps: geen instellingen, alles wat verouderd is ruimt zichzelf op.
const CACHE_TTL = 6 * 3600e3, CACHE_STALE = 7 * 864e5;
const cacheOn = () => true;
const cacheTTL = () => CACHE_TTL;
/** Index ophalen (playlists, catalogus): vers genoeg → uit de cache; oud → meteen tonen en op de achtergrond verversen;
    te oud → ophalen (lukt dat niet, dan de oude gegevens: werkt ook zonder internet). */
async function httpIndex(url, opts = {}) {
  const key = (opts.type || 'text') + ':' + url;
  const c = await IDB.get('http', key), age = c ? Date.now() - c.t : Infinity;
  if (c && age < CACHE_TTL) return c.v;
  const fresh = () => http(url, opts).then(v => { IDB.set('http', key, { v, t: Date.now() }); return v; });
  if (c && age < CACHE_STALE) { fresh().catch(() => {}); return c.v; }
  return fresh().catch(e => { if (c) return c.v; throw e; });
}
// Oude cache-items automatisch opruimen (niet de downloads)
setTimeout(() => { IDB.prune('http', 45 * 864e5); IDB.prune('omdb', 30 * 864e5); }, 8000);

const isHls = url => /\.m3u8(\?|$)/i.test(url) || /\/live\/[^/]+\/[^/]+\/\d+$/.test(url);

function updateStatus() {
  $('#status').innerHTML = loaders.size ? '<span class="dot"></span>Index laden…' : '';
}

// ---------- M3U ----------
const M3U_ATTR = /([\w-]+)="([^"]*)"/g;
function parseM3U(text) {
  const out = []; let cur = null;
  for (let i = 0, n = text.length; i < n;) {        // regel voor regel lezen zonder eerst één grote lijst van regels te maken (scheelt geheugen bij enorme playlists)
    let j = text.indexOf('\n', i); if (j < 0) j = n;
    const line = text.slice(i, j).trim(); i = j + 1;
    if (!line) continue;
    if (line.startsWith('#EXTINF')) {
      cur = { attrs: {}, opts: false };
      const re = M3U_ATTR; re.lastIndex = 0; let m, lastEnd = 0;
      while ((m = re.exec(line))) { cur.attrs[m[1].toLowerCase()] = m[2]; lastEnd = re.lastIndex; }
      const comma = line.indexOf(',', lastEnd || line.indexOf(':'));
      cur.name = (comma >= 0 ? line.slice(comma + 1) : '').trim();
    } else if (line.startsWith('#EXTVLCOPT') || line.startsWith('#KODIPROP')) {
      if (cur && /http-(referrer|user-agent)|license/i.test(line)) cur.opts = true;
    } else if (line.startsWith('#EXTGRP:')) {
      if (cur) cur.attrs['group-title'] = cur.attrs['group-title'] || line.slice(8).trim();
    } else if (!line.startsWith('#') && cur) {
      cur.url = line; out.push(cur); cur = null;
    }
  }
  return out;
}

const cleanName = n => n.replace(/\s*\((\d{3,4}p|geo-blocked|not 24\/7)\)/gi, '').replace(/\s*\[[^\]]*\]\s*$/,'').trim();

function classify(e) {
  const g = (e.attrs['group-title'] || '') + ' ' + (e.attrs['tvg-type'] || '');
  if (/\/movie\//i.test(e.url) || /\b(vod|films?|movies?|cinema|bioscoop)\b/i.test(g)) return 'film';
  if (/\/series\//i.test(e.url) || /\b(series?|shows?|seizoen|season)\b/i.test(g)) return 'series';
  return 'live';
}

const yearFrom = n => { const m = String(n || '').match(/\b(19\d{2}|20[0-4]\d)\b/); return m ? +m[1] : ''; };
const num = v => { const n = parseFloat(v); return isFinite(n) && n > 0 ? n : null; };
/** titel zonder taal-/kwaliteitslabels en jaartal, voor het opzoeken van beoordelingen */
const cleanTitle = t => String(t || '').replace(/^\s*[\[(|]?\s*[A-Za-z]{2,3}\s*[\])|:\-–•]\s*/, '').replace(/\((19|20)\d{2}\)|\b(19|20)\d{2}\b/g, '')
  .replace(/\b(4k|uhd|fhd|hd|sd|1080p|720p|multi|sub|dub|nl ?sub)\b/gi, '').replace(/[\[\]()|]+/g, ' ').replace(/\s+/g, ' ').trim();

let uidN = 0;
const uid = () => 'i' + (++uidN);

function liveItem(e, tab, src, srcName) {
  const url = e.url;
  return {
    uid: uid(), kind: 'live', tab, src, srcName, title: cleanName(e.name) || 'Kanaal',
    poster: e.attrs['tvg-logo'] || '', logo: true, url,
    group: e.attrs['group-title'] || '', langs: entryLangs(e),
  };
}

// ---------- Bronnen laden ----------
const loaders = new Set();
async function track(name, fn) { loaders.add(name); updateStatus(); try { return await fn(); } finally { loaders.delete(name); updateStatus(); } }

// ---------- Onthouden waar je gebleven bent ----------
let posMap = LS.get('pos', {});
const fmtT = t => { t = Math.max(0, Math.round(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), x = t % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
/** Opgeslagen tijd (sec) om te hervatten, of 0 als er niets (zinnigs) is of de titel al is uitgekeken. */
const doneGap = d => Math.max(60, d * 0.04);          // laatste minuut / 4% (aftiteling) telt als uitgekeken
function getPos(key) {
  const p = key && posMap[key]; if (!p || p.done || p.t < 15) return 0;
  if (p.d && p.t > p.d - doneGap(p.d)) return 0;
  return p.t;
}
const isDone = key => !!(key && posMap[key] && posMap[key].done);
const progOf = key => { const p = key && posMap[key]; return p && !p.done && p.d && p.t > 15 ? Math.min(1, p.t / p.d) : 0; };
function prunePos() {
  const keys = Object.keys(posMap);
  if (keys.length > 1500) for (const k of keys.sort((a, b) => posMap[a].at - posMap[b].at).slice(0, keys.length - 1500)) delete posMap[k];
}
function markDone(key, d) {
  if (!key) return;
  posMap[key] = { t: 0, d: d || (posMap[key] && posMap[key].d) || 0, done: 1, at: Date.now() };
  prunePos(); LS.set('pos', posMap);
}
function savePos(key, t, d) {
  if (!key || !isFinite(t)) return;
  if (d && isFinite(d) && d > 240 && t > d - doneGap(d)) { markDone(key, d); return; }
  if (t < 15) { if (posMap[key] && !posMap[key].done) { delete posMap[key]; LS.set('pos', posMap); } return; }
  posMap[key] = { t: Math.round(t), d: d && isFinite(d) ? Math.round(d) : 0, at: Date.now() };
  prunePos(); LS.set('pos', posMap);
}
function clearPos(key) { if (key && posMap[key]) { delete posMap[key]; LS.set('pos', posMap); } }

// ---------- Laatst gekeken ----------
const HIST_MAX = 60;
let histList = LS.get('hist', []);
const histKey = it => [it.kind, it.src, it.title].join('|');
const hashStr = t => { let h = 0; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
function noteWatched(it) {
  if (!it || !it.title || !it.kind || it.kind === 'catchup') return;
  const snap = {};
  for (const [k, v] of Object.entries(it)) if (typeof v !== 'function' && k !== 'uid' && k !== 'check') snap[k] = v;
  if (snap.desc) snap.desc = String(snap.desc).slice(0, 400);
  snap.watchedAt = Date.now();
  histList = [snap, ...histList.filter(h => histKey(h) !== histKey(snap))].slice(0, HIST_MAX);
  LS.set('hist', histList);
  refreshHist();
}
let cw = LS.get('cw', {});            // per titel: waar je gebleven bent { url, title, season, ep, next, at }
const fmtEp = e => e && e.season != null && e.ep != null ? `S${e.season} · A${e.ep}` : '';
/** Onthoud welke aflevering/film je nu kijkt en wat de volgende aflevering is (voor "Verder kijken"). */
function noteStart(it, eps, url) {
  if (!it || !url || !it.title || it.kind === 'live' || it.kind === 'catchup') return;
  const i = eps ? eps.findIndex(e => e.url === url) : -1, e = i >= 0 ? eps[i] : null, n = i >= 0 ? eps[i + 1] : null;
  const m = x => x ? { url: x.url, title: x.title, season: x.season, ep: x.ep } : null;
  cw[histKey(it)] = { url, ...(e ? { title: e.title, season: e.season, ep: e.ep } : {}), next: m(n), at: Date.now() };
  const ks = Object.keys(cw); if (ks.length > 120) for (const k of ks.sort((a, b) => cw[a].at - cw[b].at).slice(0, ks.length - 120)) delete cw[k];
  LS.set('cw', cw);
}
function cwRow(kind) {
  const items = [];
  for (const h of histList) {
    if (h.kind !== kind) continue;
    const c = cw[histKey(h)]; if (!c) continue;
    const p = posMap[c.url], t = getPos(c.url), se = fmtEp(c);
    let label = '', prog = 0;
    if (kind === 'film') {
      if (!t) continue;
      prog = progOf(c.url); label = p && p.d ? `Nog ${Math.max(1, Math.ceil((p.d - p.t) / 60))} min` : `⏵ ${fmtT(t)}`;
    } else if (t) { prog = progOf(c.url); label = `${se} · hervatten ${fmtT(t)}`.replace(/^ · /, '').trim(); }
    else if (p && p.done) { if (!c.next) continue; label = `Volgende: ${fmtEp(c.next) || 'aflevering'}`; }
    else label = se || 'Verder kijken';
    items.push({ ...h, uid: 'c' + hashStr(histKey(h)), tab: kind, cwLabel: label, cwProg: prog });
  }
  addRow({ id: 'cw-' + kind, tab: kind, title: 'Verder kijken', items, src: 'cw' });
}
// ---------- Mijn lijst / favoriete zenders ----------
let favList = LS.get('fav', []);
const FAV_MAX = 150;
const favHas = it => !!it && favList.some(f => histKey(f) === histKey(it));
function toggleFav(it) {
  if (!it || !it.title || !it.kind) return false;
  const k = histKey(it);
  if (favHas(it)) favList = favList.filter(f => histKey(f) !== k);
  else {
    const snap = {};
    for (const [a, v] of Object.entries(it)) if (typeof v !== 'function' && !['uid', 'check', 'cwLabel', 'cwProg', 'watchedAt', 'tab'].includes(a)) snap[a] = v;
    if (snap.desc) snap.desc = String(snap.desc).slice(0, 400);
    favList = [snap, ...favList].slice(0, FAV_MAX);
  }
  LS.set('fav', favList); refreshFav();
  return favHas(it);
}
function refreshFav() {
  for (const [kind, title] of [['film', 'Mijn lijst'], ['series', 'Mijn lijst'], ['live', 'Favoriete zenders']]) {
    const items = favList.filter(f => f.kind === kind).map(f => ({ ...f, uid: 'f' + hashStr(histKey(f)), tab: kind, dup: true }));
    addRow({ id: 'fav-' + kind, tab: kind, title, items, src: 'fav' });
  }
  // tabblad Favorieten: alles op één plek
  for (const [kind, title] of [['film', 'Favoriete films'], ['series', 'Favoriete series'], ['live', 'Favoriete zenders']]) {
    const items = favList.filter(f => f.kind === kind).map(f => ({ ...f, uid: 'g' + hashStr(histKey(f)), tab: 'favs', dup: true }));
    addRow({ id: 'favtab-' + kind, tab: 'favs', title, items, src: 'fav' });
  }
}
function updateFavBtn(it) {
  const b = $('#dFav'); if (!b) return;
  const on = favHas(it), live = it.kind === 'live';
  b.hidden = !it.kind || it.kind === 'catchup';
  b.textContent = on ? (live ? '★ Favoriet' : '★ In mijn lijst') : (live ? '☆ Favoriet' : '☆ Mijn lijst');
  b.classList.toggle('on', on);
  b.onclick = () => { const now = toggleFav(it); updateFavBtn(it); toast(now ? (live ? 'Toegevoegd aan favoriete zenders' : 'Toegevoegd aan mijn lijst') : 'Verwijderd uit je lijst', 1800); };
}
function refreshHist() {
  refreshFav();
  cwRow('film'); cwRow('series');
  for (const [kind, title] of [['film', 'Laatst bekeken films'], ['series', 'Laatst bekeken series'], ['live', 'Laatst bekeken zenders']]) {
    const items = histList.filter(h => h.kind === kind).map(h => ({ ...h, uid: 'h' + hashStr(histKey(h)), tab: 'hist' }));
    addRow({ id: 'hist-' + kind, tab: 'hist', title, items, src: 'hist' });
  }
}
// ---------- Downloads (offline kijken) ----------
let dlList = LS.get('dl', []).map(d => (d.status === 'busy' || d.status === 'queued') ? { ...d, status: 'part' } : d);
const dlMeta = new Map();          // url -> { it, title, season, ep } (voor de knoppen)
const dlId = url => 'd' + hashStr(url);
const dlBy = url => dlList.find(d => d.url === url);
const dlDone = url => { const d = dlBy(url); return d && d.status === 'done' ? d : null; };
const saveDl = () => LS.set('dl', dlList);
const fmtB = n => !n ? '' : n > 1e9 ? (n / 1e9).toFixed(2) + ' GB' : (n / 1e6).toFixed(n > 1e8 ? 0 : 1) + ' MB';
const dlable = (url, it) => !!url && !(it && (it.kind === 'live' || it.kind === 'catchup')) && !isHls(url);

/** Opslag per platform: Windows = map op schijf, Android = app-map, browser = IndexedDB. */
let _dlb = null;
function dlb() {
  if (_dlb) return _dlb;
  if (ENV.electron && window.kdNative && window.kdNative.download) {
    const subs = new Map(); window.kdNative.onDownloadProgress(d => { const f = subs.get(d.id); if (f) f(d.got, d.total); });
    return _dlb = {
      folder: () => window.kdNative.openDownloads(),
      start: (e, on) => { subs.set(e.id, on); return window.kdNative.download({ id: e.id, url: e.url }).then(r => { subs.delete(e.id); if (!r.ok) throw Object.assign(new Error(r.msg), { paused: r.canceled }); return { ref: r.path, size: r.size }; }); },
      pause: e => window.kdNative.pauseDownload(e.id), remove: e => window.kdNative.removeDownload(e.id),
      src: e => encodeURI('file:///' + e.ref.replace(/\\/g, '/')), ext: e => e.ref,
    };
  }
  const plug = ENV.cap ? extPlugin() : null;
  if (plug) {
    const hs = new Map();
    plug.addListener('dlprogress', ev => {
      const h = hs.get(ev.id); if (!h) return;
      if (ev.done) h.res({ ref: ev.path, size: ev.total || ev.got });
      else if (ev.error) h.rej(new Error(ev.error));
      else if (ev.paused) h.rej(Object.assign(new Error('gepauzeerd'), { paused: true }));
      else h.on(ev.got, ev.total);
    });
    return _dlb = {
      start: (e, on) => new Promise((res, rej) => { hs.set(e.id, { res, rej, on }); plug.download({ id: e.id, url: e.url }).catch(rej); }).finally(() => hs.delete(e.id)),
      pause: e => plug.pauseDownload({ id: e.id }), remove: e => plug.removeDownload({ id: e.id }),
      src: e => window.Capacitor.convertFileSrc('file://' + e.ref), ext: e => 'file://' + e.ref,
    };
  }
  // gewone browser: bestand in IndexedDB (alleen kleine/medium bestanden verstandig; vereist CORS of proxy)
  const urls = new Map(), acs = new Map();
  return _dlb = {
    web: true,
    start: async (e, on) => {
      const ac = new AbortController(); acs.set(e.id, ac);
      try {
        const r = await fetch(px(e.url), { signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status);
        const total = +r.headers.get('content-length') || 0, chunks = []; let got = 0;
        const rd = r.body.getReader();
        for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; on(got, total); }
        const blob = new Blob(chunks, { type: r.headers.get('content-type') || 'video/mp4' });
        await IDB.set('dl', e.id, blob); urls.set(e.id, URL.createObjectURL(blob));
        return { ref: e.id, size: blob.size };
      } catch (err) { throw Object.assign(err, { paused: ac.signal.aborted }); } finally { acs.delete(e.id); }
    },
    pause: e => { const a = acs.get(e.id); if (a) a.abort(); }, remove: e => { urls.delete(e.id); return IDB.clear && IDB.set('dl', e.id, undefined); },
    src: e => urls.get(e.id) || '', ext: () => '',
    prepare: async e => { if (!urls.has(e.id)) { const b = await IDB.get('dl', e.id); if (b) urls.set(e.id, URL.createObjectURL(b)); } },
  };
}
/** Afspeel-URL van een gedownload bestand (of null → gewoon streamen). */
function dlSrc(url) { const d = dlDone(url); if (!d) return null; try { return dlb().src(d) || null; } catch { return null; } }
function dlExt(url) { const d = dlDone(url); if (!d) return url; try { return dlb().ext(d) || url; } catch { return url; } }

let dlRunning = null;
function dlEnqueue(urls) {
  let n = 0;
  for (const url of urls) {
    const m = dlMeta.get(url); if (!m || !dlable(url, m.it)) continue;
    let d = dlBy(url);
    if (d && (d.status === 'done' || d.status === 'busy' || d.status === 'queued')) continue;
    if (!d) {
      const it = m.it || {};
      d = { id: dlId(url), url, title: m.title, it: { kind: it.kind, title: it.title, year: it.year, poster: it.poster, langs: it.langs, src: it.src }, season: m.season, ep: m.ep, poster: it.poster, at: Date.now() };
      dlList.unshift(d);
    }
    d.status = 'queued'; d.err = ''; n++;
  }
  saveDl(); dlUI(); dlPump();
  return n;
}
async function dlPump() {
  if (dlRunning) return;
  const e = dlList.slice().reverse().find(d => d.status === 'queued'); if (!e) return;
  dlRunning = e; e.status = 'busy'; e.got = e.got || 0; dlUI();
  try {
    const r = await dlb().start(e, (g, t) => { e.got = g; e.total = t; dlUI(true); });
    e.status = 'done'; e.ref = r.ref; e.size = r.size; e.got = e.total = r.size;
    toast('Offline beschikbaar: ' + e.title, 3000);
  } catch (err) {
    e.status = err && err.paused ? 'part' : 'error'; e.err = (err && err.message) || '';
    if (e.status === 'error') toast('Download mislukt: ' + e.title + (e.err ? ' (' + e.err + ')' : ''), 4000);
  } finally { dlRunning = null; saveDl(); dlUI(); dlPump(); }
}
function dlPause(url) { const d = dlBy(url); if (!d) return; if (d.status === 'queued') { d.status = 'part'; saveDl(); dlUI(); } else if (d.status === 'busy') dlb().pause(d); }
function dlRemove(url) {
  const d = dlBy(url); if (!d) return;
  if (d.status === 'busy') dlb().pause(d);
  try { dlb().remove(d); } catch {}
  dlList = dlList.filter(x => x !== d); saveDl(); dlUI();
}
const dlPct = d => d.total ? Math.min(99, Math.floor(d.got / d.total * 100)) : 0;
function dlLabel(d, long) {
  if (!d) return long ? '⬇ Downloaden' : '⬇';
  if (d.status === 'done') return long ? '✔ Offline (verwijderen)' : '✔';
  if (d.status === 'queued') return long ? '⏳ In wachtrij (stop)' : '⏳';
  if (d.status === 'busy') return (long ? `⏸ ${dlPct(d)}% (pauzeer)` : dlPct(d) + '%');
  return long ? '⟳ Hervatten' : '⟳';
}
function dlUI(light) {
  for (const b of document.querySelectorAll('[data-dl]')) {
    const d = dlBy(b.dataset.dl), long = b.classList.contains('btn');
    b.textContent = dlLabel(d, long); b.classList.toggle('dl-done', !!d && d.status === 'done'); b.classList.toggle('dl-busy', !!d && d.status === 'busy');
  }
  const act = dlList.filter(d => d.status === 'busy' || d.status === 'queued').length;
  const bd = $('#btnDl'); if (bd) { bd.classList.toggle('active', act > 0); bd.dataset.n = act || ''; }
  if (!$('#dlView').hidden) renderDlView(light);
}
function dlBtnEl(url, title, it, se) {
  dlMeta.set(url, { it, title, season: se && se.season, ep: se && se.ep });
  const b = document.createElement('button'); b.className = 'btn'; b.dataset.dl = url; b.dataset.dlLong = '1';
  b.textContent = dlLabel(dlBy(url), true); if (dlBy(url) && dlBy(url).status === 'done') b.classList.add('dl-done');
  return b;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-dl]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const url = b.dataset.dl, d = dlBy(url);
  if (!d || d.status === 'part' || d.status === 'error') { dlEnqueue([url]); toast('Download gestart — voortgang bij ⬇', 2500); }
  else if (d.status === 'done') { if (confirm('Offline bestand verwijderen?\n' + d.title)) dlRemove(url); }
  else dlPause(url);
}, true);

function renderDlView(light) {
  const box = $('#dlList');
  const total = dlList.filter(d => d.status === 'done').reduce((a, d) => a + (d.size || 0), 0);
  $('#dlInfo').textContent = dlList.length ? `${dlList.length} item${dlList.length === 1 ? '' : 's'} · ${fmtB(total) || '0 MB'} opgeslagen` : 'Nog niets gedownload. Open een film of aflevering en kies ⬇.';
  $('#dlFolder').hidden = !(dlb().folder);
  if (light && box.children.length === dlList.length) { // alleen voortgang bijwerken (geen focus verliezen)
    dlList.forEach((d, i) => { const row = box.children[i]; if (row && row.dataset.url === d.url) { const st = $('.dl-st', row); if (st) st.textContent = dlStatusText(d); const f = $('.dl-fill', row); if (f) f.style.width = (d.status === 'done' ? 100 : dlPct(d)) + '%'; } });
    return;
  }
  box.innerHTML = dlList.map(d => `<div class="dl-row" data-url="${esc(d.url)}">
    ${d.poster ? `<img loading="lazy" decoding="async" src="${esc(thumbURL(d.poster, 185))}" data-full="${esc(d.poster)}" alt="">` : '<span class="dl-ph">🎞</span>'}
    <div class="dl-main"><div class="dl-t">${esc(d.title)}</div><div class="dl-bar"><div class="dl-fill" style="width:${d.status === 'done' ? 100 : dlPct(d)}%"></div></div><div class="dl-st">${esc(dlStatusText(d))}</div></div>
    <div class="dl-acts">${d.status === 'done' ? `<button class="btn primary" data-dlplay="${esc(d.url)}">▶</button>` : ''}
      ${d.status === 'busy' || d.status === 'queued' ? `<button class="btn" data-dlstop="${esc(d.url)}">⏸</button>` : d.status !== 'done' ? `<button class="btn" data-dlgo="${esc(d.url)}">⟳</button>` : ''}
      <button class="btn" data-dlrm="${esc(d.url)}">🗑</button></div></div>`).join('');
}
function dlStatusText(d) {
  return d.status === 'done' ? '✔ Offline · ' + fmtB(d.size) : d.status === 'busy' ? `Downloaden… ${dlPct(d)}%${d.total ? ' · ' + fmtB(d.got) + ' / ' + fmtB(d.total) : ''}` :
    d.status === 'queued' ? 'In wachtrij' : d.status === 'error' ? 'Mislukt' + (d.err ? ': ' + d.err : '') + ' — tik ⟳ om opnieuw te proberen' : 'Gepauzeerd' + (d.got && d.total ? ` · ${Math.floor(d.got / d.total * 100)}%` : '') + ' — tik ⟳ om te hervatten';
}
$('#btnDl').onclick = () => { rememberFocus('dlView'); renderDlView(); $('#dlView').hidden = false; };
$('#dlFolder').onclick = () => { try { dlb().folder(); } catch {} };
$('#dlList').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = dlBy(t.dataset.dlplay || t.dataset.dlstop || t.dataset.dlgo || t.dataset.dlrm); if (!d) return;
  if (t.dataset.dlplay) {
    $('#dlView').hidden = true;
    const eps = d.season != null ? [{ url: d.url, season: d.season, ep: d.ep, title: d.title }] : null;
    playAuto(d.url, d.title, d.it, eps, eps ? d.url : null);
  } else if (t.dataset.dlstop) dlPause(d.url);
  else if (t.dataset.dlgo) dlEnqueue([d.url]);
  else if (confirm('Verwijderen?\n' + d.title)) dlRemove(d.url);
});
function dlInit() { if (dlb().web) dlList.filter(d => d.status === 'done').forEach(d => dlb().prepare(d)); dlUI(); }

function addRow(row) {
  state.rows = state.rows.filter(r => r.id !== row.id);
  row.ver = (row.ver || 0) + 1;
  state.rows.push(row);
  scheduleRender();
  if (!['cw', 'hist', 'fav', 'top'].includes(row.src)) topSoon();
}

// ---------- Top 10 (zoals Netflix): per tabblad de hoogst gewaardeerde titels, met grote cijfers ----------
let topTimer = 0, topSig = '';
const topSoon = () => { clearTimeout(topTimer); topTimer = setTimeout(refreshTop, 1800); };
function refreshTop() {
  const eligible = state.rows.filter(r => (r.tab === 'film' || r.tab === 'series') && !['cw', 'hist', 'fav', 'top'].includes(r.src));
  const sig = eligible.length + ':' + eligible.reduce((n, r) => n + r.items.length, 0);
  if (sig === topSig) return; topSig = sig;
  for (const kind of ['film', 'series']) {
    const seen = new Map();
    for (const r of eligible) if (r.tab === kind) for (const it of r.items) {
      if (it.kind !== kind || !it.poster || !it.rating10 || it.rating10 < 6) continue;
      const k = pfKey(it); if (!seen.has(k)) seen.set(k, it);
    }
    const sc = it => it.rating10 + (it.votes || it.pop ? Math.log10(1 + (it.votes || it.pop)) * 0.8 : 0);
    const top = [...seen.values()].sort((a, b) => sc(b) - sc(a)).slice(0, 10);
    const rowId = 'top-' + kind;
    if (top.length < 5) { if (state.rows.some(r => r.id === rowId)) { state.rows = state.rows.filter(r => r.id !== rowId); scheduleRender(); } continue; }
    addRow({ id: rowId, tab: kind, title: 'Top 10 ' + (kind === 'film' ? 'films' : 'series'), src: 'top',
      items: top.map((it, i) => ({ ...it, uid: 'top' + it.uid, topRank: i + 1, dup: true })) });
  }
}

let iptvLangMap = null, iptvLangsApplied = false;
/** Taal-index van iptv-org pas ophalen wanneer je op taal gaat filteren */
function applyIptvLangs() {
  if (iptvLangsApplied) return; iptvLangsApplied = true;
  track('Taal-index', () => iptvLangs()).then(m => {
    for (const r of state.rows) if (r.src.startsWith('iptv-')) for (const it of r.items) { const l = m.get(it.url); if (l) it.langs = uniq(l); }
    viewKey = ''; render();
  });
}
function iptvLangs() {
  if (!iptvLangMap) iptvLangMap = httpIndex('https://iptv-org.github.io/iptv/index.language.m3u', { timeout: 45000 }).then(t => {
    const m = new Map();
    for (const e of parseM3U(t)) { const c = normLang(e.attrs['group-title']); if (!c) continue; if (!m.has(e.url)) m.set(e.url, []); m.get(e.url).push(c); }
    return m;
  }).catch(() => new Map());
  return iptvLangMap;
}
async function loadBuiltinM3U(b) {
  const entries = parseM3U(await httpIndex(b.url));
  const items = entries.map(e => liveItem(e, b.tab, b.id, b.name));
  if (iptvLangsApplied) iptvLangs().then(m => items.forEach(it => { const l = m.get(it.url); if (l) it.langs = uniq(l); }));
  const title = { film: 'Live filmkanalen', series: 'Live seriekanalen', live: 'Gratis zenders' }[b.tab];
  addRow({ id: b.id, tab: b.tab, title: `${title} · ${b.name.split('· ')[1]}`, items, src: b.id });
}

// Internet Archive
function archiveLangQuery() {
  const sel = (state.settings.langs || []).filter(c => LANGS[c]);
  if (!sel.length) return '';
  const terms = uniq(sel.flatMap(c => [c, ...LANGS[c]].map(t => /\s/.test(t) ? `"${t}"` : t)));
  return ` AND language:(${terms.join(' OR ')})`;
}
const IA_FIELDS = ['identifier', 'title', 'year', 'language', 'downloads', 'avg_rating', 'num_reviews', 'subject'];
const IA_PAGE = 100;
const archiveQuery = q => `(${q}) AND mediatype:movies AND NOT access-restricted-item:true${archiveLangQuery()}`;
function archiveSearchURL(q, page) {
  const p = new URLSearchParams({ q: archiveQuery(q), rows: String(IA_PAGE), page: String(page), output: 'json' });
  [...IA_FIELDS, 'description'].forEach(f => p.append('fl[]', f));
  p.append('sort[]', 'downloads desc');
  return 'https://archive.org/advancedsearch.php?' + p;
}
/** Scrape-API: haalt een complete collectie op in blokken van 5000 */
function archiveScrapeURL(q, cursor) {
  const p = new URLSearchParams({ q: archiveQuery(q), fields: IA_FIELDS.join(','), count: '5000' });
  if (cursor) p.set('cursor', cursor);
  return 'https://archive.org/services/search/v1/scrape?' + p;
}
const archiveCache = new Map();
async function archiveFiles(id) {
  if (archiveCache.has(id)) return archiveCache.get(id);
  const meta = await http('https://archive.org/metadata/' + encodeURIComponent(id), { type: 'json', timeout: 15000 });
  const files = (meta.files || []).filter(f => /\.(mp4|m4v|webm|ogv)$/i.test(f.name));
  // per basisnaam het bestand met de hoogste kwaliteit kiezen: grootste mp4/m4v (= hoogste bitrate, speelt overal), anders het grootste bestand
  const best = new Map();
  const fsize = f => +f.size || 0;
  const score = f => (/\.(mp4|m4v)$/i.test(f.name) ? 1e13 : 0) + fsize(f) - (/512kb/i.test(f.name) ? 1 : 0);
  for (const f of files) {
    const base = f.name.replace(/(\.ia)?(_512kb)?\.(mp4|m4v|webm|ogv)$/i, '');
    if (!best.has(base) || score(f) > score(best.get(base))) best.set(base, f);
  }
  const list = [...best.values()].sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true }))
    .map(f => ({
      name: f.name,
      title: (f.title || f.name.split('/').pop().replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ')).trim(),
      url: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
    }));
  const res = { list, meta: meta.metadata || {} };
  archiveCache.set(id, res);
  return res;
}
function archiveItem(d, tab) {
  const id = d.identifier;
  const desc = Array.isArray(d.description) ? d.description.join('\n') : (d.description || '');
  return {
    uid: uid(), kind: tab === 'film' ? 'film' : 'series', tab, src: tab === 'film' ? 'archive-films' : 'archive-tv',
    srcName: 'Internet Archive', title: String(Array.isArray(d.title) ? d.title[0] : d.title || id), year: yearFrom(d.year),
    rating10: d.avg_rating ? Math.round(+d.avg_rating * 20) / 10 : null, votes: +d.num_reviews || 0, pop: +d.downloads || 0,
    genres: uniq([].concat(d.subject || []).flatMap(x => String(x).split(/[;,]/)).map(g => g.trim().toLowerCase()).filter(g => g.length > 2 && g.length < 24)).slice(0, 6),
    desc: desc.replace(/<[^>]+>/g, ' ').replace(/\s+\n/g, '\n').trim(),
    poster: `https://archive.org/services/img/${encodeURIComponent(id)}`, archiveId: id,
    langs: (l => (l.length ? l : ['und']))(uniq([].concat(d.language || []).flatMap(x => String(x).split(/[;,/]| and /)).map(normLang))),
  };
}
async function loadArchive(tab, srcId) {
  const defs = ARCHIVE_ROWS[tab];
  const buildRow = async ([title, q], i) => {
    const row = { id: `${srcId}-${i}`, tab, title: `${title} · gratis`, items: [], src: srcId, page: 0, total: 0 };
    const add = docs => {
      const seen = new Set(row.items.map(x => x.archiveId));
      const fresh = docs.filter(d => d && d.identifier && !seen.has(d.identifier)).map(d => archiveItem(d, tab));
      row.items.push(...fresh); return fresh.length;
    };
    row.more = async () => {
      if (row.complete) return;
      row.page++;
      const j = await httpIndex(archiveSearchURL(q, row.page), { type: 'json' });
      const docs = (j.response && j.response.docs) || [];
      row.total = (j.response && j.response.numFound) || row.total;
      add(docs);
      row.done = docs.length < IA_PAGE || row.items.length >= row.total;
      row.ver = (row.ver || 0) + 1;
      scheduleRender();
    };
    /** Hele categorie inladen (alle titels, niet alleen de eerste pagina) */
    row.loadAll = async progress => {
      if (row.complete) return;
      let cursor = null;
      do {
        const j = await httpIndex(archiveScrapeURL(q, cursor), { type: 'json', timeout: 90000 });
        add(j.items || []);
        row.total = Math.max(j.total || 0, row.items.length);
        cursor = j.cursor || null;
        row.ver = (row.ver || 0) + 1;
        progress && progress(row.items.length, row.total);
      } while (cursor);
      row.complete = row.done = true; row.total = row.items.length;
      scheduleRender();
    };
    try { await row.more(); addRow(row); } catch (e) { console.warn('archive', title, e); }
  };
  // max 3 zoekopdrachten tegelijk (archive.org is traag en Android TV heeft weinig geheugen)
  let next = 0;
  await Promise.all([0, 1, 2].map(async () => { while (next < defs.length) { const i = next++; await buildRow(defs[i], i); } }));
}

function ptSearchURL(q, tab, start) {
  const p = new URLSearchParams({ search: q, count: '40', start: String(start), sort: '-views', nsfw: 'false', isLive: 'false', durationMin: String(PT_MIN[tab] || 120) });
  for (let i = 1; i <= 7; i++) p.append('licenceOneOf', String(i));
  return PT_SEARCH + '?' + p;
}
function ptItem(v, tab, srcId) {
  const host = (v.channel && v.channel.host) || (v.account && v.account.host) || '';
  return {
    uid: uid(), kind: tab === 'film' ? 'film' : 'series', tab, src: srcId, srcName: 'PeerTube', title: String(v.name || 'Video'),
    year: yearFrom(v.publishedAt), pop: +v.views || 0, desc: String(v.description || '').trim(), genres: ['Animatie'],
    poster: v.thumbnailUrl || v.previewUrl || '', ptHost: host, ptId: v.uuid, ptLicence: v.licence && v.licence.label || '',
    langs: [(v.language && v.language.id) || 'und'], dur: v.duration ? Math.round(v.duration / 60) : 0,
  };
}
const ptCache = new Map();
/** Haalt de afspeelbare bestanden van één PeerTube-video op bij de instantie waar hij staat */
async function ptSource(it) {
  const key = it.ptHost + '/' + it.ptId;
  if (ptCache.has(key)) return ptCache.get(key);
  const v = await http(`https://${it.ptHost}/api/v1/videos/${encodeURIComponent(it.ptId)}`, { type: 'json', timeout: 15000 });
  const mp4 = (v.files || []).filter(f => f.fileUrl).sort((a, b) => ((a.resolution && a.resolution.id) || 0) - ((b.resolution && b.resolution.id) || 0));
  const good = mp4.filter(f => ((f.resolution && f.resolution.id) || 0) <= 1080);   // grootste ≤1080p
  const file = good[good.length - 1] || mp4[0];
  const hls = (v.streamingPlaylists || []).find(x => x.playlistUrl);
  const url = file ? file.fileUrl : hls ? hls.playlistUrl : '';
  const res = { url, desc: v.description || '', licence: (v.licence && v.licence.label) || '' };
  if (url) ptCache.set(key, res);
  return res;
}
async function loadPeerTube(tab, srcId) {
  const defs = PT_ROWS[tab] || [];
  await Promise.all(defs.map(async ([title, q], i) => {
    const row = { id: `${srcId}-${i}`, tab, title: `${title} · PeerTube`, items: [], src: srcId, page: 0, total: 0, start: 0 };
    row.more = async () => {
      if (row.done) return;
      const j = await httpIndex(ptSearchURL(q, tab, row.start), { type: 'json' });
      const seen = new Set(row.items.map(x => x.ptId));
      const list = (j.data || []).filter(v => v && v.uuid && !seen.has(v.uuid) && ((v.channel && v.channel.host) || (v.account && v.account.host)));
      row.items.push(...list.map(v => ptItem(v, tab, srcId)));
      row.start += (j.data || []).length; row.total = j.total || row.total;
      row.done = !(j.data || []).length || row.start >= row.total;
      row.ver = (row.ver || 0) + 1; scheduleRender();
    };
    try { await row.more(); if (row.items.length) addRow(row); } catch (e) { console.warn('peertube', title, e); }
  }));
}

// Genre-rijen: items uit de genre-gegevens van de provider gegroepeerd, zodat series net als films
// per categorie te bladeren zijn (Drama, Romantiek, Thrillers, …).
const GENRE_MAP = {
  drama: 'Drama', dramas: 'Drama', comedy: 'Comedy', komedie: 'Comedy', 'komödie': 'Comedy', 'comédie': 'Comedy', comedie: 'Comedy',
  romance: 'Romantiek', romantiek: 'Romantiek', romantic: 'Romantiek', romantik: 'Romantiek', liebe: 'Romantiek', liebesfilm: 'Romantiek',
  thriller: 'Thrillers', thrillers: 'Thrillers', spannung: 'Thrillers', suspense: 'Thrillers',
  crime: 'Misdaad', krimi: 'Misdaad', misdaad: 'Misdaad', 'true crime': 'Misdaad',
  action: 'Actie', actie: 'Actie', aktion: 'Actie', adventure: 'Avontuur', avontuur: 'Avontuur', abenteuer: 'Avontuur',
  'sci-fi': 'Sciencefiction', scifi: 'Sciencefiction', 'science fiction': 'Sciencefiction', 'science-fiction': 'Sciencefiction', sciencefiction: 'Sciencefiction',
  fantasy: 'Fantasy', horror: 'Horror', gruselfilm: 'Horror',
  animation: 'Animatie', animatie: 'Animatie', zeichentrick: 'Animatie', anime: 'Anime',
  documentary: 'Documentaire', documentaire: 'Documentaire', dokumentation: 'Documentaire', doku: 'Documentaire', dokumentarfilm: 'Documentaire',
  family: 'Familie', familie: 'Familie', mystery: 'Mysterie', mysterie: 'Mysterie',
  war: 'Oorlog', oorlog: 'Oorlog', krieg: 'Oorlog', 'war politics': 'Oorlog', western: 'Western',
  kids: 'Kinderen', kinderen: 'Kinderen', kinder: 'Kinderen', children: 'Kinderen', reality: 'Reality', 'reality-tv': 'Reality',
  history: 'Geschiedenis', geschiedenis: 'Geschiedenis', historie: 'Geschiedenis', historisch: 'Geschiedenis',
  music: 'Muziek', muziek: 'Muziek', musical: 'Muziek', biography: 'Biografie', biografie: 'Biografie', sport: 'Sport', sports: 'Sport',
  talk: 'Talkshow', talkshow: 'Talkshow', soap: 'Soap', 'soap opera': 'Soap', news: 'Nieuws', nieuws: 'Nieuws', politics: 'Politiek',
};
function canonGenre(g) {
  const k = String(g || '').toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (!k || k.length < 3) return '';
  if (GENRE_MAP[k]) return GENRE_MAP[k];
  return k.length > 22 ? '' : k[0].toUpperCase() + k.slice(1);
}
function genreRows(items, tab, sub, min = 8, max = 30) {
  const m = new Map();
  for (const it of items) {
    const gs = new Set();
    for (const part of (it.genres || []).flatMap(x => String(x).split(/\s*[,/|;&]\s*/))) { const c = canonGenre(part); if (c) gs.add(c); }
    for (const c of gs) { if (!m.has(c)) m.set(c, []); m.get(c).push(it); }
  }
  [...m].filter(([, l]) => l.length >= min).sort((a, b) => b[1].length - a[1].length).slice(0, max).forEach(([g, list]) =>
    addRow({ id: `${sub.id}-${tab}-genre-${g}`, genre: g, tab, title: `Genre · ${g}`, items: list.slice().sort((a, b) => (b.added || 0) - (a.added || 0)), src: sub.id, sub: true }));
}

// Abonnementen
const SXE = /^(.*?)[\s._\-:|]*S(\d{1,2})[\s._-]*E(\d{1,3})\b/i;

async function loadM3USub(sub) {
  const text = await httpIndex(sub.url, { timeout: 60000 });
  const entries = parseM3U(text);
  if (!entries.length) throw new Error('Lege of ongeldige playlist');
  const groups = new Map(); // key tab|group -> items
  const shows = new Map();  // series-naam -> item
  const put = (tab, g, it) => { const k = tab + '\u0001' + g; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(it); };
  for (const e of entries) {
    const tab = classify(e), g = e.attrs['group-title'] || 'Overig';
    const name = cleanName(e.name);
    if (tab === 'live') { const it = liveItem(e, 'live', sub.id, sub.name); put('live', g, it); continue; }
    const m = tab === 'series' && name.match(SXE);
    if (m) {
      const show = m[1].trim() || name, key = g + '|' + show;
      let it = shows.get(key);
      if (!it) {
        it = { uid: uid(), kind: 'series', tab: 'series', src: sub.id, srcName: sub.name, sub: true, title: show, langs: entryLangs(e),
          poster: e.attrs['tvg-logo'] || '', episodes: [], group: g, year: yearFrom(show) };
        shows.set(key, it); put('series', g, it);
      }
      it.episodes.push({ season: +m[2], ep: +m[3], title: name, url: e.url, img: e.attrs['tvg-logo'] });
      continue;
    }
    put(tab, g, { uid: uid(), kind: tab === 'film' ? 'film' : 'series', tab, src: sub.id, srcName: sub.name, sub: true,
      title: name, poster: e.attrs['tvg-logo'] || '', url: e.url, group: g, langs: entryLangs(e), year: yearFrom(name) });
  }
  for (const [k, items] of groups) {
    const [tab, g] = k.split('\u0001');
    for (const it of items) {
      if (!it.url && it.episodes) it.url = it.episodes[0].url;
    }
    addRow({ id: `${sub.id}-${k}`, tab, title: g, items, src: sub.id, sub: true });
  }
  return `${entries.length} streams`;
}

function xt(sub) {
  const base = sub.server.trim().replace(/\/+$/, '');
  const auth = `username=${encodeURIComponent(sub.user)}&password=${encodeURIComponent(sub.pass)}`;
  return {
    base, api: a => `${base}/player_api.php?${auth}${a ? '&action=' + a : ''}`,
    movie: (id, ext) => `${base}/movie/${encodeURIComponent(sub.user)}/${encodeURIComponent(sub.pass)}/${id}.${ext || 'mp4'}`,
    series: (id, ext) => `${base}/series/${encodeURIComponent(sub.user)}/${encodeURIComponent(sub.pass)}/${id}.${ext || 'mp4'}`,
    live: id => `${base}/live/${encodeURIComponent(sub.user)}/${encodeURIComponent(sub.pass)}/${id}.m3u8`,
  };
}

async function loadXtream(sub) {
  const x = xt(sub);
  const info = await http(x.api(), { type: 'json' });
  const u = info && info.user_info;
  if (!u || String(u.auth) !== '1') throw new Error('Inloggen mislukt');
  if (u.status && u.status !== 'Active') throw new Error('Abonnement ' + u.status);
  if (u.exp_date && +u.exp_date * 1000 < Date.now()) throw new Error('Abonnement verlopen');
  const exp = u.exp_date ? ' · tot ' + new Date(+u.exp_date * 1000).toLocaleDateString('nl-NL') : '';
  const getCats = async a => { try { return await httpIndex(x.api(a), { type: 'json', timeout: 60000 }); } catch { return []; } };
  const [vc, sc, lc, vod, ser, live] = await Promise.all([
    getCats('get_vod_categories'), getCats('get_series_categories'), getCats('get_live_categories'),
    getCats('get_vod_streams'), getCats('get_series'), getCats('get_live_streams'),
  ]);
  const catName = (cats, id) => ((cats || []).find(c => String(c.category_id) === String(id)) || {}).category_name || 'Overig';
  const bucket = (list, cats, mk, tab) => {
    const m = new Map();
    for (const s of list || []) {
      const g = catName(cats, s.category_id); if (!m.has(g)) m.set(g, []);
      const it = mk(s); const l = labelLangs(g, s.name); it.langs = l.length ? l : ['und']; m.get(g).push(it);
    }
    for (const [g, items] of m) addRow({ id: `${sub.id}-${tab}-${g}`, tab, title: g, items, src: sub.id, sub: true });
    return [...m.values()].flat();
  };
  bucket(vod, vc, s => ({ uid: uid(), kind: 'film', tab: 'film', src: sub.id, srcName: sub.name, sub: true,
    title: s.name, poster: s.stream_icon || '', year: yearFrom(s.year) || yearFrom(s.name), added: +s.added || 0,
    rating10: num(s.rating) || (num(s.rating_5based) ? num(s.rating_5based) * 2 : null), genres: s.genre ? String(s.genre).toLowerCase().split(/\s*[,/]\s*/).filter(Boolean) : [],
    url: x.movie(s.stream_id, s.container_extension) }), 'film');
  const serItems = bucket(ser, sc, s => ({ uid: uid(), kind: 'series', tab: 'series', src: sub.id, srcName: sub.name, sub: true,
    title: s.name, poster: s.cover || '', year: yearFrom(s.releaseDate || s.release_date) || yearFrom(s.name), desc: s.plot || '',
    rating10: num(s.rating) || (num(s.rating_5based) ? num(s.rating_5based) * 2 : null), added: +s.last_modified || 0,
    genres: s.genre ? String(s.genre).toLowerCase().split(/\s*[,/]\s*/).filter(Boolean) : [], xtreamSeries: s.series_id, subRef: sub }), 'series');
  genreRows(serItems, 'series', sub);   // naast de categorieën van de provider ook genre-rijen (Drama, Romantiek, Thrillers, …)
  bucket(live, lc, s => { const url = x.live(s.stream_id); return { uid: uid(), kind: 'live', tab: 'live', src: sub.id, srcName: sub.name, sub: true,
    title: s.name, poster: s.stream_icon || '', logo: true, url,
    xid: s.stream_id, subRef: sub, arch: +s.tv_archive ? 1 : 0, archDays: +s.tv_archive_duration || 0 }; }, 'live');
  return `${(vod || []).length} films · ${(ser || []).length} series · ${(live || []).length} zenders${exp}`;
}

async function loadSub(sub) {
  state.subStatus[sub.id] = { ok: null, msg: 'Laden…' }; if (!$('#settings').hidden) renderSettings();
  try {
    const msg = await track(sub.name, () => (sub.type === 'xtream' ? loadXtream(sub) : loadM3USub(sub)));
    state.subStatus[sub.id] = { ok: true, msg: 'Actief · ' + msg };
  } catch (e) {
    state.rows = state.rows.filter(r => r.src !== sub.id); // niets tonen als het abonnement niet werkt
    let msg = e.message;
    if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) msg = ENV.native ? 'Server niet bereikbaar' : 'Server niet bereikbaar of blokkeert de browser (CORS) — gebruik de app of een proxy';
    state.subStatus[sub.id] = { ok: false, msg };
  }
  if (!$('#settings').hidden) renderSettings(); scheduleRender();
}

async function loadAll() {
  state.rows = []; viewKey = '';
  const jobs = [];
  for (const b of BUILTIN) {
    if (!state.settings.builtin[b.id]) continue;
    if (b.type === 'm3u') jobs.push(track(b.name, () => loadBuiltinM3U(b)).catch(e => console.warn(b.id, e)));
    else if (b.type === 'peertube') jobs.push(track(b.name, () => loadPeerTube(b.tab, b.id)).catch(e => console.warn(b.id, e)));
    else jobs.push(track(b.name, () => loadArchive(b.tab, b.id)).catch(e => console.warn(b.id, e)));
  }
  for (const s of state.subs) if (s.enabled !== false) jobs.push(loadSub(s));
  scheduleRender();
  await Promise.all(jobs);
}

// ---------- Weergave ----------
let renderPending = false;
function scheduleRender() {
  if (renderPending) return; renderPending = true;
  setTimeout(() => { renderPending = false; render(); }, 300);
}

const COLORS = ['#22a8ff', '#7a5cff', '#1ac8ff', '#ff4f8b', '#3ccf7a', '#b84fff'];
function placeholder(title) {
  const n = [...title].reduce((a, c) => a + c.charCodeAt(0), 0);
  const c1 = COLORS[n % COLORS.length], c2 = COLORS[(n + 2) % COLORS.length];
  const ini = title.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
  return `<div class="ph" style="background:linear-gradient(135deg,${c1},${c2})">${esc(ini)}</div>`;
}

// ---------- Thumbnails: klein inladen, en altijd een plaatje ----------
// Grote posters (TMDB "original", 2000 px-jpg's van providers) maken Android TV traag: kaarten laden daarom een kleine versie.
// Mislukt de kleine versie, dan wordt de originele geprobeerd; mislukt ook die, dan wordt een poster gezocht (iTunes) of getoond we initialen.
const TMDB_IMG = /^(https?:\/\/image\.tmdb\.org\/t\/p\/)(?:original|w\d+|h\d+)(\/.+)$/i;
const privateHost = u => /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|[^/]*\.local[:/])/i.test(u);
function thumbURL(url, w = 300, ratio = 1.5) {
  if (!url || !/^https?:/i.test(url)) return url || '';
  const m = url.match(TMDB_IMG);
  if (m) return m[1] + 'w' + (w <= 185 ? 185 : w <= 342 ? 342 : w <= 500 ? 500 : 780) + m[2];
  if (/archive\.org\/services\/img\/|mzstatic\.com/i.test(url) || privateHost(url) || state.settings.shrink === false) return url;
  return 'https://images.weserv.nl/?url=' + encodeURIComponent(url) + `&w=${w}&h=${Math.round(w * ratio)}&fit=cover&a=top&output=webp&q=75`;
}
const imgTag = (url, w, ratio, extra = '') => `<img loading="lazy" decoding="async" fetchpriority="low" src="${esc(thumbURL(url, w, ratio))}" data-full="${esc(url)}" alt=""${extra}>`;

const normT = t => String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/^(the|de|het|een|a|an) /, '').trim();
const pfCache = LS.get('pf', {});                 // "soort|titel|jaar" -> poster-URL of 0 (niets gevonden)
const pfKey = it => [it.kind, normT(cleanTitle(it.title)), it.year || ''].join('|');
async function findPoster(it) {
  const t = cleanTitle(it.title); if (normT(t).length < 2) return '';
  const k = pfKey(it); if (k in pfCache) return pfCache[k] || '';
  const film = it.kind === 'film';
  const q = new URLSearchParams({ term: t, media: film ? 'movie' : 'tvShow', entity: film ? 'movie' : 'tvSeason', limit: '12' });
  const j = await http('https://itunes.apple.com/search?' + q, { type: 'json', timeout: 12000 });
  const want = normT(t); let url = '';
  for (const r of (j && j.results) || []) {
    const names = film ? [r.trackName] : [r.artistName, String(r.collectionName || '').replace(/,?\s*(season|seizoen|staffel|saison|temporada)\s*\d+.*$/i, '')];
    if (!names.some(n => normT(n) === want)) continue;
    const ry = +String(r.releaseDate || '').slice(0, 4);
    if (film && it.year && ry && Math.abs(ry - it.year) > 1) continue;
    if (r.artworkUrl100) { url = r.artworkUrl100.replace(/\/\d+x\d+(bb)?\.(jpg|png)/i, '/400x600bb.$2'); break; }
  }
  pfCache[k] = url || 0;
  const keys = Object.keys(pfCache); if (keys.length > 1500) for (const x of keys.slice(0, keys.length - 1200)) delete pfCache[x];
  LS.set('pf', pfCache);
  return url;
}
const pfQ = []; let pfRun = 0;
function ensurePoster(it) {
  if (!it || it.poster || it._pf || (it.kind !== 'film' && it.kind !== 'series')) return;
  it._pf = 1; pfQ.push(it); pfPump();
}
function pfPump() {
  while (pfRun < 2 && pfQ.length) {
    const it = pfQ.shift(); pfRun++;
    findPoster(it).then(url => { if (url) { it.poster = url; paintPoster(it); } }).catch(() => { it._pf = 0; })
      .finally(() => { pfRun--; setTimeout(pfPump, 150); });
  }
}
function paintPoster(it) {
  document.querySelectorAll(`.card[data-uid="${it.uid}"] .thumb`).forEach(th => {
    const ph = th.querySelector('.ph'); if (!ph) return;
    ph.insertAdjacentHTML('beforebegin', imgTag(it.poster, 300, 1.5)); ph.remove();
    th.closest('.card').classList.remove('logo');
  });
  const d = $('#detail');
  if (!d.hidden && $('#dTitle').textContent === it.title && /icon-512/.test($('#dPoster').src)) $('#dPoster').src = it.poster;
}
// Kaarten zonder plaatje: pas zoeken zodra de kaart in beeld komt
const posterIO = new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { posterIO.unobserve(e.target); ensurePoster(itemIndex.get(e.target.dataset.uid)); }
}, { rootMargin: '200px' });
function watchPosters(box) { box.querySelectorAll('.card[data-np]:not([data-w])').forEach(c => { c.dataset.w = 1; posterIO.observe(c); }); }

function cardHTML(it) {
  const img = it.poster ? (it.logo ? `<img loading="lazy" decoding="async" src="${esc(it.poster)}" alt="">` : imgTag(it.poster, 300, 1.5)) : '';
  const np = !it.poster && (it.kind === 'film' || it.kind === 'series');
  const prog = it.cwProg != null ? it.cwProg : (it.kind === 'film' && it.url ? progOf(it.url) : 0), seen = it.kind === 'film' && it.url && isDone(it.url);
  const fresh = !seen && !it.sub && it.kind !== 'live' && it.added > 1e9 && Date.now() / 1000 - it.added < 14 * 86400;
  return `<button class="card${it.kind === 'live' ? ' wide' : ''}${it.logo ? ' logo' : ''}${it.topRank ? ' top' : ''}" data-uid="${it.uid}"${np ? ' data-np="1"' : ''}>
    <div class="thumb" data-title="${esc(it.title)}"${it.topRank ? ` data-rank="${it.topRank}"` : ''}>${img || placeholder(it.title)}
      ${fresh ? '<span class="badge new">NIEUW</span>' : ''}
      ${it.kind === 'live' ? '<span class="badge live">LIVE</span>' : ''}${it.kind === 'live' && it.xid != null ? '<span class="epgb" data-epgb title="Programmagids / terugkijken">📅</span>' : ''}
      ${it.sub ? '<span class="badge sub">ABO</span>' : ''}${seen ? '<span class="badge seen">✓ Gezien</span>' : ''}
      ${prog > 0 ? `<span class="prog"><b style="width:${Math.round(prog * 100)}%"></b></span>` : ''}
    </div>
    <div class="t">${esc(it.title)}</div>
    <div class="s">${esc(it.cwLabel ? it.cwLabel : [it.year, it.rating10 ? '★ ' + it.rating10.toFixed(1) : '', it.rt != null ? '🍅 ' + it.rt + '%' : '', it.kind === 'series' && it.episodes ? it.episodes.length + ' afl.' : '', it.srcName].filter(Boolean).join(' · '))}</div>
  </button>`;
}
// fallback als een thumbnail niet laadt
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName !== 'IMG') return;
  if (img.dataset.full && img.getAttribute('src') !== img.dataset.full) { const f = img.dataset.full; img.dataset.full = ''; img.src = f; return; }   // kleine versie mislukt: origineel proberen
  if (img.id === 'dPoster') { if (!/icon-512/.test(img.src)) { img.src = 'icons/icon-512.png'; img.style.objectFit = 'contain'; } return; }
  if (img.closest('.hero')) {
    const ph = document.createElement('div'); ph.className = 'hero-ph'; ph.innerHTML = placeholder(img.closest('.hero').querySelector('h1').textContent);
    img.replaceWith(ph); const bg = $('.hero .bg'); if (bg) bg.style.backgroundImage = 'none'; return;
  }
  if (img.closest('.zi, .dl-row')) { img.remove(); return; }
  if (!img.closest('.thumb')) return;
  const th = img.closest('.thumb'); img.remove();
  th.insertAdjacentHTML('afterbegin', placeholder(th.dataset.title || '?'));
  const card = th.closest('.card');
  if (card) {
    card.classList.remove('logo');
    const it = itemIndex.get(card.dataset.uid);
    if (it && (it.kind === 'film' || it.kind === 'series')) { it.poster = ''; ensurePoster(it); }   // toch een plaatje: zoek er een
  }
}, true);

const itemIndex = new Map();
const langOk = it => { const sel = state.settings.langs || []; return !sel.length || (it.langs || ['und']).some(l => sel.includes(l)); };
const matches = it => langOk(it) && (!state.q || (it._lt || (it._lt = it.title.toLowerCase())).includes(state.q));
const rowItems = r => r.items.filter(matches);
const rank = r => (r.src === 'cw' ? -1 : r.src === 'fav' ? -0.5 : r.src === 'top' ? -0.4 : r.sub ? 0 : r.src.startsWith('archive') ? 1 : 2);

// Alleen wat in beeld komt wordt getekend.
const rowIO = new IntersectionObserver(entries => {
  for (const e of entries) if (e.isIntersecting && e.target._rec && !e.target._rec.shown) showMore(e.target._rec);
}, { rootMargin: '300px 0px' });

const CHUNK = ENV.tvUA ? 12 : 20;
const rowRecs = new Map();
let viewKey = '', heroUid = null, heroList = [], heroIdx = 0, heroTimer = null;
const KIND_NL = { film: 'FILM', series: 'SERIE', live: 'LIVE' };
function renderHero() {
  const hero = heroList[heroIdx], el = $('#hero'); if (!hero) return;
  heroUid = hero.uid;
  const meta = [hero.year ? `<span>${esc(hero.year)}</span>` : '', hero.rating10 ? `<span class="star">★ ${esc(String(hero.rating10))}</span>` : '', hero.srcName ? `<span>${esc(hero.srcName)}</span>` : ''].join('');
  el.innerHTML = `<div class="bg" style="background-image:url('${esc(thumbURL(hero.poster, document.documentElement.classList.contains('lite') ? 185 : 780))}')"></div>
    <div class="inner"><img src="${esc(thumbURL(hero.poster, 500))}" data-full="${esc(hero.poster)}" alt=""><div class="htxt"><span class="hk">${KIND_NL[hero.kind] || ''}</span><h1>${esc(hero.title)}</h1>
    <div class="hmeta">${meta}</div>
    <p>${esc(hero.desc || '')}</p>
    <div class="hbtns"><button class="btn primary" data-uid="${hero.uid}">▶ Bekijken</button></div></div></div>
    ${heroList.length > 1 ? `<div class="hero-dots">${heroList.map((_, i) => `<button class="${i === heroIdx ? 'on' : ''}" data-hi="${i}" tabindex="-1" aria-label="Uitgelicht ${i + 1}"></button>`).join('')}</div>` : ''}`;
}
function stopHeroTimer() { clearInterval(heroTimer); heroTimer = null; }
function startHeroTimer() {
  stopHeroTimer();
  if (heroList.length < 2 || (ENV.cap && isTV()) || document.body.classList.contains('tv')) return;   // op tv geen automatisch wisselen (focus blijft op de knop)
  heroTimer = setInterval(() => {
    const h = $('#hero'); if (document.hidden || h.hidden || scrollY > h.offsetHeight || h.matches(':hover') || h.contains(document.activeElement) || !$('#gridView').hidden || !$('#detail').hidden) return;
    heroIdx = (heroIdx + 1) % heroList.length; renderHero();
  }, 9000);
}
document.addEventListener('click', e => { const d = e.target.closest && e.target.closest('[data-hi]'); if (d) { heroIdx = +d.dataset.hi; renderHero(); startHeroTimer(); } });
// pijltjes bij rijen (muis), menubalk wordt vast bij scrollen, hoogte van de menubalk voor de hero
document.addEventListener('click', e => { const a = e.target.closest && e.target.closest('.rarrow'); if (a) { const st = a.parentElement.querySelector('.strip'); st.scrollBy({ left: (a.classList.contains('r') ? 1 : -1) * st.clientWidth * 0.85, behavior: 'smooth' }); } });
addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 24), { passive: true });
(() => { const tb = document.querySelector('.topbar'); if (!tb) return; const set = () => document.documentElement.style.setProperty('--tbh', tb.offsetHeight + 'px'); set(); if (window.ResizeObserver) new ResizeObserver(set).observe(tb); addEventListener('resize', set); })();
function makeRowRec(r) {
  const el = document.createElement('section'); el.className = 'row'; el.dataset.id = r.id;
  el.innerHTML = `<div class="row-head"><h2 class="rowlink" data-row="${esc(r.id)}" title="Hele categorie bekijken, sorteren en filteren">${esc(r.title)}</h2><span class="count"></span><button class="more" data-row="${esc(r.id)}">Alles ›</button></div><div class="strip"></div><button class="rarrow l" tabindex="-1" aria-label="Terug">‹</button><button class="rarrow r" tabindex="-1" aria-label="Verder">›</button>`;
  const rec = { r, el, strip: $('.strip', el), list: [], shown: 0, ver: -1 };
  el._rec = rec; rowIO.observe(el);
  return rec;
}
function showMore(rec, n = CHUNK) {
  const slice = rec.list.slice(rec.shown, rec.shown + n); if (!slice.length) return false;
  rec.strip.insertAdjacentHTML('beforeend', slice.map(cardHTML).join(''));
  rec.shown += slice.length; watchPosters(rec.strip);
  const last = rec.strip.lastElementChild; if (last) stripEndIO.observe(last);
  return true;
}
// laatste kaart van een rij in beeld → volgende kaarten tekenen of meer ophalen
const stripEndIO = new IntersectionObserver(es => {
  for (const e of es) {
    if (!e.isIntersecting) continue;
    stripEndIO.unobserve(e.target);
    const rowEl = e.target.closest('.row'), rec = rowEl && rowEl._rec;
    if (rec && !showMore(rec)) loadMore(rec.r);
  }
}, { rootMargin: '0px 600px' });
const countText = rec => (rec.r.total && !rec.r.complete && !state.q && !(state.settings.langs || []).length ? rec.r.total.toLocaleString('nl-NL') : `${rec.list.length}${rec.r.more && !rec.r.done ? '+' : ''}`);

/** Genre-rijen tussen de aanbiedercategorieën verspreiden (om de twee rijen één genre) i.p.v. allemaal onderaan. */
function interleaveGenres(rows) {
  const out = [];
  const bySrc = new Map();
  for (const r of rows) { if (!bySrc.has(r.src)) bySrc.set(r.src, { cats: [], genres: [] }); bySrc.get(r.src)[r.genre ? 'genres' : 'cats'].push(r); }
  const seen = new Set();
  for (const r of rows) {
    if (seen.has(r.src)) continue; seen.add(r.src);
    const { cats, genres } = bySrc.get(r.src); let gi = 0;
    if (!genres.length) { out.push(...cats); continue; }
    // eerst één genre-rij vooraan, daarna om de twee categorieën
    out.push(genres[gi++]);
    cats.forEach((c, i) => { out.push(c); if ((i + 1) % 2 === 0 && gi < genres.length) out.push(genres[gi++]); });
    while (gi < genres.length) out.push(genres[gi++]);
  }
  // rijen die niet bij een abonnement horen (archive, gratis lijsten) behouden hun plek
  return out;
}

const skeletonHTML = () => '<div class="skel" aria-hidden="true">' + [0, 1, 2].map(() => '<div class="sk-head"></div><div class="sk-row">' + '<i></i>'.repeat(10) + '</div>').join('') + '</div>';
function render() {
  itemIndex.clear();
  for (const r of state.rows) for (const it of r.items) itemIndex.set(it.uid, it);
  const hasLive = state.rows.some(r => r.tab === 'live');
  $('#tabs [data-tab=live]').hidden = !hasLive;
  if (state.tab === 'live' && !hasLive) state.tab = 'film';
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('active', b.dataset.tab === state.tab));
  recBtnSync();

  const rowsEl = $('#rows');
  const key = [state.tab, state.q, (state.settings.langs || []).join()].join('|');
  if (key !== viewKey) { // andere weergave: alles opnieuw opbouwen
    viewKey = key; heroUid = null; rowsEl.innerHTML = ''; rowRecs.clear();
    rowIO.disconnect();
  }
  const rows = interleaveGenres(state.rows.filter(r => r.tab === state.tab).sort((a, b) => rank(a) - rank(b)));
  let prev = null, total = 0; const alive = new Set();
  for (const r of rows) {
    let rec = rowRecs.get(r.id);
    if (rec && rec.r !== r) { rec.el.remove(); rec = null; }
    if (!rec) { rec = makeRowRec(r); rowRecs.set(r.id, rec); }
    if (rec.ver !== r.ver) { // nieuwe items in deze rij: alleen aanvullen
      rec.ver = r.ver; rec.list = rowItems(r);
      if (rec.shown && rec.shown < CHUNK) showMore(rec, CHUNK - rec.shown);
    }
    if (!rec.list.length) continue;
    $('.count', rec.el).textContent = countText(rec);
    rec.el.hidden = false; alive.add(r.id); total += rec.list.length;
    const want = prev ? prev.nextSibling : rowsEl.firstChild;
    if (want !== rec.el) rowsEl.insertBefore(rec.el, want);
    prev = rec.el;
  }
  for (const [id, rec] of rowRecs) if (!alive.has(id)) { rec.el.remove(); rowRecs.delete(id); }

  // uitgelicht: een roterende "billboard" met maximaal 6 titels uit verschillende rijen (blijft staan zolang het item bestaat)
  const heroEl = $('#hero');
  if (state.q) { heroEl.hidden = true; stopHeroTimer(); }
  else if (!heroUid || !itemIndex.has(heroUid)) {
    const picks = [];
    for (const rec of rowRecs.values()) {
      if (['cw', 'hist', 'fav', 'top'].includes(rec.r.src)) continue;
      const i = rec.list.find(x => x.kind !== 'live' && x.poster && !picks.includes(x)); if (i) picks.push(i);
      if (picks.length >= 6) break;
    }
    heroList = picks; heroIdx = 0; heroEl.hidden = !picks.length;
    if (picks.length) { renderHero(); startHeroTimer(); } else stopHeroTimer();
  }

  const empty = $('#empty');
  empty.hidden = total > 0;
  if (!total) empty.innerHTML = state.q ? esc(`Niets gevonden voor “${state.q}”.`) :
    state.tab === 'hist' ? 'Nog niets bekeken. Wat je afspeelt verschijnt hier.' :
    state.tab === 'favs' ? 'Nog geen favorieten. Open een film, serie of zender en kies ☆.' :
    loaders.size ? '<img class="crest-sm" src="icons/icon-192.png" alt=""><br>Index laden…' + skeletonHTML() :
    (state.tab === 'hist' ? 'Nog niets bekeken. Wat je afspeelt verschijnt hier.' : 'Nog niets beschikbaar. Voeg een abonnement toe of zet bronnen aan via ⚙.');
  renderLangs(); renderCats();
  hideSplash(total > 0 || !loaders.size);
}

// ---------- Categorieën-menu ----------
function renderCats() {
  const pop = $('#catPop'); if (pop.hidden) return;
  const q = $('#catQ').value.trim().toLowerCase();
  const rows = state.rows.filter(r => r.tab === state.tab).map(r => ({ r, n: rowItems(r).length })).filter(x => x.n && (!q || x.r.title.toLowerCase().includes(q) || (x.r.genre || '').toLowerCase().includes(q)));
  const btn = x => `<button class="cat" data-row="${esc(x.r.id)}"><span class="ct">${esc((x.r.genre || x.r.title).replace(/\s+/g, ' ').trim())}</span><span class="c">${x.n}</span></button>`;
  const genres = rows.filter(x => x.r.genre).sort((a, b) => a.r.genre.localeCompare(b.r.genre, 'nl'));
  const cats = rows.filter(x => !x.r.genre);
  $('#catList').innerHTML =
    (genres.length ? `<div class="cat-h">Genres</div>${genres.map(btn).join('')}` : '') +
    (cats.length ? `<div class="cat-h">Categorieën</div>${cats.slice(0, 600).map(btn).join('')}` : '') ||
    '<p class="hint">Niets gevonden.</p>';
}
$('#btnCats').onclick = e => {
  e.stopPropagation(); const p = $('#catPop'); $('#langPop').hidden = true; p.hidden = !p.hidden;
  if (p.hidden) return;
  renderCats(); $('#catList').scrollTop = 0;
  if (isTV()) focusFirst($('#catList'), '.cat'); else $('#catQ').focus();
};
$('#catPop').addEventListener('click', e => e.stopPropagation());
$('#catQ').addEventListener('input', renderCats);
$('#catList').addEventListener('click', e => {
  const b = e.target.closest('.cat'); if (!b) return;
  const row = state.rows.find(r => r.id === b.dataset.row);
  $('#catPop').hidden = true; $('#btnCats').focus({ preventScroll: true });
  if (row) openGrid(row);
});

// ---------- Taalfilter ----------
function renderLangs() {
  const sel = state.settings.langs;
  $('#btnLang').classList.toggle('on', sel.length > 0);
  $('#langLabel').textContent = !sel.length ? 'Alle talen' : sel.length <= 2 ? sel.map(langName).join(', ') : `${sel.length} talen`;
  if ($('#langPop').hidden) return;
  const counts = new Map();
  for (const r of state.rows) {
    if (r.tab !== state.tab) continue;
    for (const it of r.items) for (const l of uniq(it.langs || ['und'])) counts.set(l, (counts.get(l) || 0) + 1);
  }
  for (const l of sel) if (!counts.has(l)) counts.set(l, 0);
  const pinned = ['nl', 'en'];
  const list = [...counts.entries()].sort((a, b) =>
    (pinned.includes(b[0]) - pinned.includes(a[0])) || (a[0] === 'und') - (b[0] === 'und') || b[1] - a[1]);
  $('#langList').innerHTML = list.map(([c, n]) => `<label class="lang"><input type="checkbox" value="${c}" ${sel.includes(c) ? 'checked' : ''}>
    <span>${esc(langName(c))}</span><span class="c">${n}</span></label>`).join('') || '<p class="hint">Nog geen talen gevonden.</p>';
}
let langT;
function setLangs(langs) {
  state.settings.langs = langs; saveSettings(); if (langs.length) applyIptvLangs(); render();
  clearTimeout(langT); // Internet Archive opnieuw doorzoeken in de gekozen taal
  langT = setTimeout(() => {
    state.rows = state.rows.filter(r => !r.src.startsWith('archive'));
    for (const b of BUILTIN) if (b.type === 'archive' && state.settings.builtin[b.id]) track(b.name, () => loadArchive(b.tab, b.id));
    scheduleRender();
  }, 700);
}
$('#btnLang').onclick = e => { e.stopPropagation(); $('#catPop').hidden = true; const p = $('#langPop'); p.hidden = !p.hidden; if (!p.hidden) applyIptvLangs(); renderLangs(); };
$('#langPop').addEventListener('click', e => e.stopPropagation());
$('#langList').addEventListener('change', () => setLangs([...document.querySelectorAll('#langList input:checked')].map(i => i.value)));
$('#langClear').onclick = () => setLangs([]);
document.addEventListener('click', () => { $('#langPop').hidden = true; $('#catPop').hidden = true; });

// horizontale strip: aan het eind de volgende kaarten tekenen / meer ophalen
document.addEventListener('scroll', e => {
  const s = e.target;
  if (!s.classList || !s.classList.contains('strip')) return;
  if (s.scrollLeft + s.clientWidth > s.scrollWidth - 400) {
    const rec = s.closest('.row')._rec;
    if (!showMore(rec)) loadMore(rec.r);
  }
}, { capture: true, passive: true });
async function loadMore(row) {
  if (!row || !row.more || row.done || row.loading) return;
  row.loading = true; try { await row.more(); } catch {} finally { row.loading = false; }
}

// ---------- Raster (categorie) met sorteren en filters ----------
const SORTS = [
  ['pop', 'Nieuw en populair'], ['az', 'Titel A → Z'], ['za', 'Titel Z → A'],
  ['yearDesc', 'Jaar: nieuwste eerst'], ['yearAsc', 'Jaar: oudste eerst'],
  ['rating', 'Sterren: hoogste eerst'], ['ratingAsc', 'Sterren: laagste eerst'],
  ['rt', 'Rotten Tomatoes: hoogste eerst'], ['added', 'Laatst toegevoegd'],
];
const coll = new Intl.Collator('nl', { numeric: true, sensitivity: 'base' });
// sorteertitel: zonder taallabel ("NL | ") en lidwoord vooraan, getallen blijven staan
const sortTitle = it => it._st || (it._st = String(it.title).replace(/^\s*[\[(|]?\s*[A-Za-z]{2,3}\s*[\])|:\-–•]\s*/, '').replace(/^(the|de|het|een|a|an)\s+/i, '').trim());
const byTitle = (a, b) => coll.compare(sortTitle(a), sortTitle(b));
function byNum(f, dir) { // ontbrekende waarden altijd achteraan
  return (a, b) => { const x = f(a), y = f(b);
    if (x == null && y == null) return byTitle(a, b); if (x == null) return 1; if (y == null) return -1;
    return dir * (x - y) || byTitle(a, b); };
}
const score10 = it => it.rating10 || (it.rt != null ? it.rt / 10 : null);
/** Nieuw én populair: recent jaar weegt zwaarst, daarbinnen sterren en kijkersaantallen.
 *  Zonder jaartal (ook niet online gevonden) telt de datum van toevoegen, iets lichter omdat een aanbieder ook oude films toevoegt. */
function freshScore(it) {
  const now = new Date(), bonus = y => [12, 8, 4][Math.max(0, now.getFullYear() - y)] || 0;
  const year = +it.year || it.oyear;
  let s = (score10(it) || 5) + (it.pop || it.votes ? Math.log10(1 + (it.pop || it.votes)) * 0.8 : 0);
  if (year) s += bonus(year);
  else if (it.added > 1e9) s += bonus(new Date(it.added * 1000).getFullYear()) * 0.6;
  if (it.added > 1e9 && now / 1000 - it.added < 60 * 86400) s += 2;
  return s;
}
/** Zoekt online het jaartal op van recent toegevoegde titels zonder jaar (hooguit 30 per keer, resultaat wordt bewaard). */
async function findYears(row) {
  if (!state.settings.omdbKey || state.settings.grid.sort !== 'pop') return;
  const todo = rowItems(row).filter(i => !i.year && !i.oyear && i.kind !== 'live').sort((a, b) => (b.added || 0) - (a.added || 0)).slice(0, 30);
  let found = 0;
  for (const it of todo) {
    if (gridState.row !== row || $('#gridView').hidden) return;
    try { await omdb(it); } catch (e) { return; }   // limiet of sleutel ongeldig: stoppen
    if (it.oyear) found++;
  }
  if (found && gridState.row === row && $('#gridView').scrollTop < 400 && !$('#grid').contains(document.activeElement)) renderGrid();
}
function sortItems(list, mode) {
  const a = list.slice();
  switch (mode) {
    case 'az': return a.sort(byTitle);
    case 'za': return a.sort((x, y) => byTitle(y, x));
    case 'yearDesc': return a.sort(byNum(i => i.year || null, -1));
    case 'yearAsc': return a.sort(byNum(i => i.year || null, 1));
    case 'rating': return a.sort(byNum(score10, -1));
    case 'ratingAsc': return a.sort(byNum(score10, 1));
    case 'rt': return a.sort(byNum(i => i.rt, -1));
    case 'added': return a.sort(byNum(i => i.added || null, -1));
    default: {   // score één keer per titel uitrekenen, niet bij elke vergelijking (scheelt veel bij grote categorieën op tv)
      const sc = new Map(a.map(i => [i, freshScore(i)]));
      return a.sort(byNum(i => sc.get(i), -1));
    }
  }
}
const gridState = { row: null, list: [], shown: 0, genre: '', text: '', loading: false };
function gridFilter(it) {
  const g = state.settings.grid;
  if (g.decade) { const d = +g.decade; if (!it.year || it.year < d || it.year > d + 9) return false; }
  if (+g.rating) { const sc = score10(it); if (sc == null || sc < +g.rating) return false; }
  if (gridState.genre && !(it.genres || []).includes(gridState.genre)) return false;
  if (gridState.text && !it.title.toLowerCase().includes(gridState.text)) return false;
  return true;
}
function fillGridTools(row) {
  const items = row.items, g = state.settings.grid;
  $('#gSort').innerHTML = SORTS.map(([v, n]) => `<option value="${v}" ${g.sort === v ? 'selected' : ''}>${n}</option>`).join('');
  const decs = uniq(items.map(i => i.year ? Math.floor(i.year / 10) * 10 : null)).sort((a, b) => b - a);
  $('#gDecade').innerHTML = '<option value="">Alle jaren</option>' + decs.map(d => `<option value="${d}" ${+g.decade === d ? 'selected' : ''}>${d}–${d + 9}</option>`).join('');
  $('#gDecade').hidden = !decs.length;
  $('#gRating').value = String(g.rating || 0);
  const gc = new Map(); for (const i of items) for (const x of i.genres || []) gc.set(x, (gc.get(x) || 0) + 1);
  const genres = [...gc.entries()].filter(e => e[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 40);
  $('#gGenre').innerHTML = '<option value="">Alle genres</option>' + genres.map(([x, n]) => `<option value="${esc(x)}" ${gridState.genre === x ? 'selected' : ''}>${esc(x)} (${n})</option>`).join('');
  $('#gGenre').hidden = !genres.length;
}
function gridInfo(extra = '') {
  const row = gridState.row; if (!row) return;
  const total = row.total || row.items.length;
  $('#gInfo').innerHTML = `${gridState.list.length.toLocaleString('nl-NL')} titels` +
    (row.complete || !row.loadAll ? '' : ` · ${row.items.length.toLocaleString('nl-NL')} van ${total.toLocaleString('nl-NL')} geladen`) + (extra ? ' · ' + extra : '');
}
async function openGrid(row) {
  rememberFocus('gridView');
  gridState.row = row; gridState.genre = ''; gridState.text = ''; $('#gText').value = '';
  $('#gridTitle').textContent = row.title; $('#gridView').hidden = false; $('#gridView').scrollTop = 0;
  fillGridTools(row); renderGrid();
  if (isTV()) focusFirst($('#grid'));
  if (row.loadAll && !row.complete) { // hele categorie ophalen
    gridState.loading = true;
    try {
      await row.loadAll((n, t) => { if (gridState.row === row) { gridInfo(`laden… ${Math.round(n / Math.max(t, 1) * 100)}%`); } });
    } catch (e) { toast('Niet alles kon worden geladen'); }
    gridState.loading = false;
    if (gridState.row !== row || $('#gridView').hidden) return;
    fillGridTools(row);
    if ($('#gridView').scrollTop < 400) renderGrid();
    else $('#gInfo').innerHTML = `Alles geladen (${row.items.length.toLocaleString('nl-NL')}) · <button class="linkbtn" id="gRefresh">bijwerken</button>`;
  }
}
function renderGrid() {
  const row = gridState.row;
  if (!gridState.loading && row && gridState.yearRow !== row) { gridState.yearRow = row; setTimeout(() => findYears(row), 0); }
  gridState.list = sortItems(rowItems(row).filter(gridFilter), state.settings.grid.sort); gridState.shown = 0;
  $('#grid').innerHTML = '';
  if (!gridMore()) $('#grid').innerHTML = `<div class="empty">${gridState.loading ? 'Laden…' : 'Niets gevonden met deze filters.'}</div>`;
  gridInfo(gridState.loading ? 'laden…' : '');
}
const GRID_CHUNK = 120;
function gridMore() {
  const s = gridState.list.slice(gridState.shown, gridState.shown + GRID_CHUNK);
  if (s.length) { $('#grid').insertAdjacentHTML('beforeend', s.map(cardHTML).join('')); gridState.shown += s.length; watchPosters($('#grid')); }
  const left = gridState.list.length - gridState.shown;
  $('#gMore').hidden = left <= 0;
  $('#gMore').textContent = `Meer tonen (${gridState.shown.toLocaleString('nl-NL')} van ${gridState.list.length.toLocaleString('nl-NL')})`;
  return s.length > 0;
}
// Volgende titels tonen zodra het einde van het raster in beeld komt (werkt op touch, muis en afstandsbediening)
const gridEndIO = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting) && !$('#gridView').hidden) gridMore(); }, { rootMargin: '1200px 0px' });
gridEndIO.observe($('#gridEnd'));
$('#gMore').onclick = () => gridMore();
$('#gridView').addEventListener('scroll', e => {
  const g = e.currentTarget;
  if (g.scrollTop + g.clientHeight > g.scrollHeight - 1200) gridMore();
}, { passive: true });
$('#gridTools').addEventListener('change', async e => {
  const t = e.target, g = state.settings.grid;
  if (t.id === 'gSort') { g.sort = t.value; if (g.sort === 'rt') await fetchRatings(gridState.list.length ? rowItems(gridState.row).filter(gridFilter) : []); }
  if (t.id === 'gDecade') g.decade = t.value;
  if (t.id === 'gRating') g.rating = +t.value;
  if (t.id === 'gGenre') gridState.genre = t.value;
  saveSettings(); renderGrid(); $('#gridView').scrollTop = 0;
});
let gT; $('#gText').addEventListener('input', e => { clearTimeout(gT); gT = setTimeout(() => { gridState.text = e.target.value.trim().toLowerCase(); renderGrid(); }, 200); });
$('#gReset').onclick = () => { Object.assign(state.settings.grid, { decade: '', rating: 0 }); gridState.genre = ''; gridState.text = ''; $('#gText').value = ''; saveSettings(); fillGridTools(gridState.row); renderGrid(); };
$('#gInfo').addEventListener('click', e => { if (e.target.id === 'gRefresh') { renderGrid(); $('#gridView').scrollTop = 0; } });

// ---------- Beoordelingen (Rotten Tomatoes / IMDb via OMDb) ----------
const omdbMem = new Map();
async function omdb(it) {
  const key = state.settings.omdbKey; if (!key || it.kind === 'live') return null;
  const k = `${it.kind}|${cleanTitle(it.title).toLowerCase()}|${it.year || ''}`;
  let r = omdbMem.get(k);
  if (r === undefined && cacheOn()) { const c = await IDB.get('omdb', k); if (c && Date.now() - c.t < Math.max(cacheTTL(), 7 * 864e5)) r = c.v; }
  if (r === undefined) {
    const u = `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&t=${encodeURIComponent(cleanTitle(it.title))}` +
      (it.year ? `&y=${it.year}` : '') + `&type=${it.kind === 'film' ? 'movie' : 'series'}`;
    const j = await http(u, { type: 'json', timeout: 12000 });
    if (j.Response === 'False' && /limit|invalid api/i.test(j.Error || '')) throw new Error(j.Error);
    const rt = (j.Ratings || []).find(x => x.Source === 'Rotten Tomatoes');
    r = j.Response === 'False' ? { none: true } : { year: yearFrom(j.Year), rt: rt ? parseInt(rt.Value) : null, imdb: num(j.imdbRating), plot: j.Plot && j.Plot !== 'N/A' ? j.Plot : '', genre: j.Genre && j.Genre !== 'N/A' ? j.Genre : '' };
    omdbMem.set(k, r); if (cacheOn()) IDB.set('omdb', k, { v: r, t: Date.now() });
  }
  if (r && !r.none) {
    if (!it.year && r.year) it.oyear = r.year;
    it.rt = r.rt; if (!it.rating10 && r.imdb) it.rating10 = r.imdb;
    if (!it.desc && r.plot) it.desc = r.plot;
    if (r.genre && !(it.genres || []).length) it.genres = r.genre.toLowerCase().split(/\s*,\s*/);
  } else it.rt = it.rt ?? null;
  return r;
}
async function fetchRatings(list) {
  if (!state.settings.omdbKey) {
    toast('Vul eerst een gratis OMDb-sleutel in bij ⚙ → Beoordelingen', 4500); renderSettings(); $('#settings').hidden = false; return;
  }
  const todo = list.filter(i => i.kind !== 'live' && i.rt === undefined).slice(0, 400);
  let done = 0, stop = false;
  const worker = async () => { while (todo.length && !stop) { const it = todo.shift(); try { await omdb(it); } catch (e) { stop = true; toast('OMDb: ' + e.message, 5000); } done++; gridInfo(`🍅 ophalen ${done}/${done + todo.length}`); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
}

// ---------- Detail ----------
async function openDetail(it) {
  const d = $('#detail');
  rememberFocus('detail');
  $('#dTitle').textContent = it.title;
  $('#dPoster').src = it.poster ? thumbURL(it.poster, 500) : 'icons/icon-512.png';
  $('#dPoster').dataset.full = it.poster || '';
  ensurePoster(it);
  $('#dPoster').style.objectFit = it.logo ? 'contain' : 'cover';
  $('#dBg').style.backgroundImage = it.poster ? `url("${thumbURL(it.poster, 300)}")` : '';
  const meta = [it.kind === 'live' ? '🔴 Live' : it.kind === 'film' ? 'Film' : 'Serie', it.year, it.rating10 ? '★ ' + it.rating10.toFixed(1) : '', it.rt != null ? '🍅 ' + it.rt + '%' : '', (it.genres || []).slice(0, 3).join(', '), (it.langs || []).filter(l => l !== 'und').map(langName).join(' / '), it.group, it.srcName].filter(Boolean);
  $('#dMeta').innerHTML = meta.map(m => `<span>${esc(m)}</span>`).join('');
  $('#dDesc').textContent = it.desc || '';
  $('#dEpisodes').innerHTML = ''; $('#dSimilar').innerHTML = '';
  d.scrollTop = 0; { const mc = d.querySelector('.modal-card'); if (mc) mc.scrollTop = 0; }
  const acts = $('#dActions'); acts.innerHTML = '';
  if (state.settings.omdbKey && it.kind !== 'live' && it.rt === undefined) omdb(it).then(() => {
    if ($('#detail').hidden || $('#dTitle').textContent !== it.title) return;
    const extra = [it.rating10 ? '★ ' + it.rating10.toFixed(1) : '', it.rt != null ? '🍅 ' + it.rt + '%' : ''].filter(Boolean);
    if (extra.length && !$('#dMeta').textContent.includes('🍅')) $('#dMeta').insertAdjacentHTML('afterbegin', extra.map(m => `<span>${esc(m)}</span>`).join(''));
    if (!$('#dDesc').textContent && it.desc) $('#dDesc').textContent = it.desc;
  }).catch(() => {});
  updateFavBtn(it);
  d.hidden = false;
  if (isTV()) $('#detail .close').focus({ preventScroll: true });

  const btn = (label, cls, fn) => { const b = document.createElement('button'); b.className = 'btn ' + cls; b.textContent = label; b.onclick = fn; acts.appendChild(b); };
  const addPlay = (url, title = it.title) => {
    if (it.kind === 'film') osPrefetch(it, null, url);
    const ext = state.settings.ext.always && !liveInWeb(it);
    const rp = it.kind === 'live' ? 0 : getPos(url);
    btn((rp ? '⏵ Hervatten (' + fmtT(rp) + ')' : '▶ Afspelen') + (ext ? ' in ' + extName() : ''), 'primary', () => playAuto(url, title, it));
    if (rp) btn('Van begin af', '', () => { clearPos(url); playAuto(url, title, it, null, null, null, true); });
    btn(ext ? 'Webspeler' : '↗ ' + extName(), '', () => (ext ? play(url, title, it) : (noteWatched(it), openExternal(url, title, { it }))));
    if (dlable(url, it)) acts.appendChild(dlBtnEl(url, title, it));
    btn('📺 Casten', '', () => castPlay(url, title, it)); acts.lastElementChild.dataset.castUi = '1';
    if (it.kind === 'live' && it.xid != null) btn(it.arch ? '📅 Gids / terugkijken' : '📅 Programmagids', '', () => openEpg(it));
    btn('Kopieer link', '', () => navigator.clipboard.writeText(url).then(() => toast('Link gekopieerd'), () => prompt('Stream-URL', url)));
  };

  if (it.ptId) {
    $('#dEpisodes').innerHTML = '<div class="loading">Video ophalen…</div>';
    try {
      const r = await ptSource(it);
      if (!r.url) throw new Error('geen video');
      if (!it.desc && r.desc) $('#dDesc').textContent = r.desc.replace(/<[^>]+>/g, ' ');
      $('#dEpisodes').innerHTML = r.licence ? `<div class="loading">Licentie: ${esc(r.licence)} · bron: ${esc(it.ptHost)}</div>` : '';
      addPlay(r.url);
    } catch { $('#dEpisodes').innerHTML = '<div class="loading">Deze video is niet afspeelbaar (de server reageert niet of staat downloads niet toe).</div>'; }
  } else if (it.archiveId) {
    $('#dEpisodes').innerHTML = '<div class="loading">Bestanden ophalen…</div>';
    try {
      const { list, meta: m } = await archiveFiles(it.archiveId);
      if (!it.desc && m.description) $('#dDesc').textContent = String(m.description).replace(/<[^>]+>/g, ' ');
      if (!list.length) throw new Error('geen video');
      $('#dEpisodes').innerHTML = '';
      if (it.kind === 'film' || list.length === 1) addPlay(list[0].url);
      if (list.length > 1) episodeList(list.map((f, i) => ({ season: 1, ep: i + 1, title: f.title, url: f.url })), it, it.kind === 'film');
    } catch {
      $('#dEpisodes').innerHTML = '<div class="loading">Geen video gevonden bij dit item.</div>';
    }
  } else if (it.xtreamSeries) {
    $('#dEpisodes').innerHTML = '<div class="loading">Afleveringen ophalen…</div>';
    try {
      const x = xt(it.subRef);
      const info = await http(x.api('get_series_info') + '&series_id=' + it.xtreamSeries, { type: 'json' });
      if (info.info && info.info.plot && !it.desc) $('#dDesc').textContent = info.info.plot;
      const eps = [];
      for (const [season, list] of Object.entries(info.episodes || {}))
        for (const e of list) eps.push({ season: +season, ep: +e.episode_num, title: e.title, url: x.series(e.id, e.container_extension), img: e.info && e.info.movie_image, desc: e.info && e.info.plot, dur: e.info && +e.info.duration_secs ? Math.round(e.info.duration_secs / 60) : 0 });
      if (!eps.length) throw new Error('leeg');
      $('#dEpisodes').innerHTML = '';
      episodeList(eps, it);
    } catch { $('#dEpisodes').innerHTML = '<div class="loading">Geen afleveringen beschikbaar.</div>'; }
  } else if (it.episodes) {
    episodeList(it.episodes, it);
  } else if (it.url) {
    addPlay(it.url);
  }
  renderSimilar(it);
  if (isTV() && !d.hidden) focusFirst(d, '.d-actions .btn.primary, .ep');
}

// ---------- Meer zoals dit: uit je eigen aanbod (dus altijd afspeelbaar), op genre, jaar, beoordeling en titelreeks ----------
const firstWord = t => { const w = String(t).split(/[^a-z0-9]+/).filter(Boolean)[0] || ''; return w.length >= 4 && !/^(the|een|het|les|der|die|das|los|las|with|from)$/.test(w) ? w : ''; };
function similarTo(it, n = 14) {
  if (!it || it.kind === 'live' || it.kind === 'catchup') return [];
  const set0 = new Set(it.genres || []), base = cleanTitle(it.title).toLowerCase(), w0 = firstWord(base), hits = [];
  for (const x of itemIndex.values()) {
    if (x === it || x.uid === it.uid || x.kind !== it.kind || !x.poster || !langOk(x)) continue;
    const t = cleanTitle(x.title).toLowerCase(); if (t === base) continue;
    const gs = x.genres || []; let shared = 0; for (const g of gs) if (set0.has(g)) shared++;
    const fr = !!w0 && firstWord(t) === w0;
    if (!shared && !fr) continue;
    let sc = shared ? shared / (set0.size + gs.length - shared) * 10 : 0;
    if (fr) sc += 3;
    if (it.year && x.year) sc += Math.max(0, 3 - Math.abs(+it.year - +x.year) / 4);
    if (it.rating10 && x.rating10) sc += Math.max(0, 2 - Math.abs(it.rating10 - x.rating10) / 1.5);
    if (x.rating10) sc += x.rating10 / 10;
    if ((x.langs || []).some(l => (it.langs || []).includes(l))) sc += 1;
    if (x.src === it.src) sc += 0.5;
    hits.push([sc, x, t]);
  }
  hits.sort((a, b) => b[0] - a[0]);
  const out = [], seen = new Set([base]);
  for (const h of hits) { if (seen.has(h[2])) continue; seen.add(h[2]); out.push(h[1]); if (out.length >= n) break; }
  return out;
}
function renderSimilar(it) {
  const box = $('#dSimilar'); if (!box) return; box.innerHTML = '';
  if ($('#detail').hidden || $('#dTitle').textContent !== it.title) return;
  let list; try { list = similarTo(it); } catch { return; }
  if (list.length < 4) return;
  box.innerHTML = `<h3>Meer zoals dit</h3><div class="strip">${list.map(cardHTML).join('')}</div>`;
  watchPosters(box);
}

let epCtx = null;
/** Wat is er nu logisch om te kijken? Hervatten, de volgende aflevering, of begin. */
function nextUp(eps) {
  let last = null;
  for (const e of eps) { const p = posMap[e.url]; if (p && (!last || p.at > posMap[last.url].at)) last = e; }
  if (!last) return { e: eps[0], kind: 'first' };
  if (!posMap[last.url].done) return { e: last, kind: 'resume', t: getPos(last.url) };
  let j = eps.indexOf(last) + 1; while (j < eps.length && isDone(eps[j].url)) j++;
  return j < eps.length ? { e: eps[j], kind: 'next' } : { e: eps[0], kind: 'again' };
}
// ---------- Afleveringsplaatjes en -beschrijvingen: eigen gegevens van de provider, aangevuld via TVMaze (gratis, geen sleutel) ----------
const tvmNorm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').replace(/^(the|de|het|een) /, '').trim();
async function tvmEpisodes(it) {
  const name = cleanTitle(it.title).replace(/\s+/g, ' ').trim(); if (name.length < 2) return null;
  const want = tvmNorm(name), k = 'tvm|' + want + '|' + (it.year || '');
  const c = await IDB.get('http', k);
  if (c && c.t && Date.now() - c.t < (c.v ? 30 : 3) * 864e5) return c.v;
  let v = null;
  try {
    const j = await http('https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(name) + '&embed=episodes', { type: 'json', timeout: 12000 });
    const nn = tvmNorm(j.name), y = +String(j.premiered || '').slice(0, 4);
    const nameOk = nn === want || nn.startsWith(want + ' ') || want.startsWith(nn + ' ');
    const yearOk = !it.year || !y || Math.abs(y - +it.year) <= 3;          // niet de verkeerde serie met dezelfde naam
    if (nameOk && yearOk) {
      v = {};
      for (const e of (j._embedded && j._embedded.episodes) || []) {
        if (e.season == null || e.number == null) continue;
        v[e.season + 'x' + e.number] = { i: (e.image && (e.image.medium || e.image.original)) || '', d: String(e.summary || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220), r: e.runtime || 0 };
      }
    }
  } catch (e) { if (!/HTTP 404/.test((e && e.message) || '')) return null; }       // netwerkfout: niet onthouden
  IDB.set('http', k, { v, t: Date.now() });
  return v;
}
/** Providers zetten soms bij elke aflevering dezelfde (serie)poster: die tonen we niet als afleveringsplaatje. */
function dedupeEpImgs(eps, it) {
  if (eps.length < 4) return;
  const cnt = new Map(); for (const e of eps) if (e.img) cnt.set(e.img, (cnt.get(e.img) || 0) + 1);
  for (const [u, n] of cnt) if (n / eps.length > 0.7 || (u === it.poster && n > 1)) for (const e of eps) if (e.img === u) e.img = '';
}
async function enrichEpisodes(eps, it) {
  const m = await tvmEpisodes(it); if (!m) return false;
  let ch = false;
  for (const e of eps) {
    const x = m[e.season + 'x' + e.ep]; if (!x) continue;
    if (!e.img && x.i) { e.img = x.i; ch = true; }
    if (!e.desc && x.d) { e.desc = x.d; ch = true; }
    if (!e.dur && x.r) { e.dur = x.r; ch = true; }
  }
  return ch;
}
const epDesc = e => {
  const t = String(e.desc || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const parts = [e.dur ? e.dur + ' min' : '', t.length > 150 ? t.slice(0, 147) + '…' : t].filter(Boolean);
  return parts.length ? `<small class="ed">${esc(parts.join(' · '))}</small>` : '';
};
function episodeList(eps, it, asParts = false) {
  eps.sort((a, b) => a.season - b.season || a.ep - b.ep);
  if (!asParts && it.kind === 'series') dedupeEpImgs(eps, it);
  const seasons = [...new Set(eps.map(e => e.season))];
  const box = $('#dEpisodes');
  box.innerHTML = `<h3 style="margin:10px 0 6px">${asParts ? 'Delen' : 'Afleveringen'}</h3>` +
    (seasons.length > 1 ? `<select id="seasonSel">${seasons.map(s => `<option value="${s}">Seizoen ${s}</option>`).join('')}</select>` : '') +
    '<div id="epList"></div>';
  const show = s => {
    curSeason = s;
    for (const e of eps) if (e.season === s) dlMeta.set(e.url, { it, title: `${it.title} — ${e.title}`, season: e.season, ep: e.ep, eps });
    $('#epList').innerHTML = eps.filter(e => e.season === s).map(e =>
      `<div class="eprow${isDone(e.url) ? ' seen' : ''}"><button class="ep" data-url="${esc(e.url)}" data-t="${esc(e.title)}">${e.img ? imgTag(e.img, 300, 0.5625) : '<span class="epph"></span>'}<span class="n">${e.ep}</span><span class="et">${esc(e.title)}${isDone(e.url) ? ' <small class="resume ok">✓ Gezien</small>' : getPos(e.url) ? ` <small class="resume">⏵ ${fmtT(getPos(e.url))}</small>` : ''}${epDesc(e)}${progOf(e.url) ? `<i class="pbar"><b style="width:${Math.round(progOf(e.url) * 100)}%"></b></i>` : ''}</span></button><button class="dlb cstb" data-cast="${esc(e.url)}" data-cast-ui="1" title="Casten">📺</button>${dlable(e.url, it) ? `<button class="dlb${dlDone(e.url) ? ' dl-done' : ''}" data-dl="${esc(e.url)}" title="Downloaden">${dlLabel(dlBy(e.url), false)}</button>` : ''}</div>`).join('');
  };
  const nu = nextUp(eps);
  let curSeason = nu.e ? nu.e.season : seasons[0];
  const dlSeasonBtn = document.createElement('button'); dlSeasonBtn.className = 'btn dlseason'; dlSeasonBtn.textContent = '⬇ Hele seizoen downloaden';
  dlSeasonBtn.onclick = () => { const urls = eps.filter(e => e.season === curSeason && dlable(e.url, it)).map(e => e.url); const n = dlEnqueue(urls); toast(n ? `${n} afleveringen in de wachtrij — voortgang bij ⬇` : 'Niets nieuws om te downloaden', 3000); };
  box.insertBefore(dlSeasonBtn, $('#epList'));
  show(curSeason);
  const sel = $('#seasonSel'); if (sel) { sel.value = String(curSeason); sel.onchange = () => { show(+sel.value); dlUI(); }; }
  // grote knop bovenaan, zoals bij de streamdiensten: verder kijken / volgende aflevering
  const upBtn = () => {
    const acts = $('#dActions'); if (!acts) return;
    acts.querySelectorAll('.upnext').forEach(b => b.remove());
    const u = nextUp(eps), e = u.e; if (!e) return;
    osPrefetch(it, e.season != null ? { season: e.season, ep: e.ep } : null, e.url);
    const multi = seasons.length > 1, nm = multi ? `S${e.season} · A${e.ep}` : `Afl. ${e.ep}`;
    const label = { resume: `⏵ Verder kijken · ${nm} (${fmtT(u.t || 0)})`, next: `▶ Volgende aflevering · ${nm}`, first: `▶ Afspelen · ${nm}`, again: `↻ Opnieuw kijken · ${nm}` }[u.kind];
    const b = document.createElement('button'); b.className = 'btn primary upnext'; b.textContent = label;
    b.onclick = () => playAuto(e.url, `${it.title} — ${e.title}`, it, eps, e.url);
    acts.insertBefore(b, acts.firstChild);
  };
  upBtn();
  epCtx = { it, refresh: () => { if ($('#detail').hidden || !$('#epList')) return; show(curSeason); upBtn(); dlUI(); } };
  if (!asParts && it.kind === 'series' && !it.archiveId && eps.some(e => !e.img || !e.desc)) enrichEpisodes(eps, it).then(ch => { if (ch && epCtx && epCtx.it === it && !$('#detail').hidden) epCtx.refresh(); }).catch(() => {});
  box.onclick = e => { const b = e.target.closest('.ep'); if (b) playAuto(b.dataset.url, `${it.title} — ${b.dataset.t}`, it, eps, b.dataset.url); };
}

// ---------- Speler ----------
let hls = null, idleT = null, playCtx = null;
// ---- Live-afspelen: meerdere "motoren" met bewaking (watchdog) ----
// Op Android(-TV) blijft de ingebouwde WebView-speler bij live HLS vaak hangen zónder foutmelding.
// Daarom: motor starten, binnen enkele seconden controleren of er echt beeld loopt, en anders automatisch
// de volgende motor proberen (hls.js ⇄ ingebouwd) en tot slot de externe speler (MPVNova/mpv).
let playTok = 0, wdT = null, stallT = null, zapT = null, tuHook = null;
const ENG_NAME = { native: 'ingebouwde speler', hls: 'hls.js', hlsx: 'hls.js (standaard laden)' };
const hlsUrlOf = url => /\/live\/[^/]+\/[^/]+\/\d+\.ts(\?|$)/i.test(url) ? url.replace(/\.ts(\?|$)/i, '.m3u8$1') : url;   // Xtream: .ts → .m3u8 (webspelers kunnen geen losse TS)
function setBusy(on, text) {
  const b = $('#pBusy'); if (!b) return;
  b.hidden = !on; if (on && text != null) $('#pBusyT').textContent = text;
}
function clearPlayTimers() { clearTimeout(wdT); clearTimeout(stallT); wdT = stallT = null; const v = $('#video'); if (tuHook) { v.removeEventListener('timeupdate', tuHook); tuHook = null; } }
/** Volgorde waarin de motoren geprobeerd worden. */
function pickEngines(url, it, local) {
  const lk = !!(it && (it.kind === 'live' || it.kind === 'catchup'));
  const hok = !local && window.Hls && Hls.isSupported() && isHls(hlsUrlOf(url));
  if (!ENV.cap) return [hok && (!ENV.nativeHls || state.settings.proxy) ? 'hls' : 'native'];       // browser/Windows: zoals voorheen
  if (!lk || local) return hok ? ['native', 'hls'] : ['native'];                                      // films/series: ingebouwd, hls.js als terugval
  // 'hls' = hls.js met laden via de native HTTP-laag van de app (geen CORS, maar zwaarder: alles gaat base64 over de brug); 'hlsx' = hls.js met gewone XHR
  // Standaard blijft de ingebouwde speler eerste keus (snel en zuinig, dat werkte al); de rest is terugval.
  const pref = state.settings.liveEngine || 'auto';
  let order = pref === 'hls' ? ['hls', 'native', 'hlsx'] : ['native', 'hls', 'hlsx'];
  if (pref === 'auto') { const last = LS.get('liveEng', null); if (last && last !== 'native' && order.includes(last)) order = [last, ...order.filter(x => x !== last)]; }   // alleen na herhaald falen van 'ingebouwd' (zie playOk)
  if (!hok) order = order.filter(x => x !== 'hls' && x !== 'hlsx');
  else if (!capHttp()) order = order.filter(x => x !== 'hlsx');
  return order.length ? order : ['native'];
}
// ---- hls.js-loader die alles via de native HTTP-plugin van Capacitor ophaalt ----
const capHttp = () => { try { return window.Capacitor && ((window.Capacitor.Plugins || {}).CapacitorHttp || (window.Capacitor.registerPlugin && window.Capacitor.registerPlugin('CapacitorHttp'))); } catch { return null; } };
function b64ToBuf(b64) { const bin = atob(b64), n = bin.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
class CapLoader {
  constructor() { this.stats = { aborted: false, loaded: 0, retry: 0, total: 0, chunkCount: 0, bwEstimate: 0, loading: { start: 0, first: 0, end: 0 }, parsing: { start: 0, end: 0 }, buffering: { start: 0, first: 0, end: 0 } }; this.context = null; this.cb = null; this.done = false; }
  destroy() { this.cb = null; this.stats.aborted = true; }
  abort() { if (this.done) return; this.stats.aborted = true; const cb = this.cb; this.cb = null; if (cb && cb.onAbort) cb.onAbort(this.stats, this.context, null); }
  getResponseHeader() { return null; }
  load(context, config, callbacks) {
    this.context = context; this.cb = callbacks; const st = this.stats; st.loading.start = performance.now();
    const H = capHttp(), buf = context.responseType === 'arraybuffer';
    const headers = Object.assign({}, context.headers || {});
    if (context.rangeEnd) headers.Range = `bytes=${context.rangeStart || 0}-${context.rangeEnd - 1}`;
    const fail = (code, text, net) => { const cb = this.cb; if (!cb || st.aborted) return; this.done = true; cb.onError({ code, text }, context, net, st); };
    if (!H) return fail(0, 'geen native HTTP-laag', null);
    H.request({ url: context.url, method: 'GET', headers, responseType: buf ? 'arraybuffer' : 'text', readTimeout: 25000, connectTimeout: 15000 }).then(r => {
      const cb = this.cb; if (!cb || st.aborted) return; this.done = true;
      if (!r || r.status >= 400 || r.status === 0) return cb.onError({ code: r ? r.status : 0, text: 'HTTP ' + (r ? r.status : '?') }, context, r, st);
      let data;
      try { data = buf ? b64ToBuf(r.data) : (typeof r.data === 'string' ? r.data : JSON.stringify(r.data)); } catch (e) { return cb.onError({ code: 0, text: 'ongeldige data' }, context, r, st); }
      st.loading.first = st.loading.end = performance.now(); st.loaded = st.total = buf ? data.byteLength : data.length;
      cb.onSuccess({ url: r.url || context.url, data, code: r.status }, st, context, r);
    }).catch(e => fail(0, String((e && e.message) || e || 'netwerkfout'), null));
  }
}
/** HLS via hls.js. Zwaar afgestemd op tv's met weinig geheugen. onFatal(d) beslist wat er bij een fatale fout gebeurt. */
function startHlsJs(url, v, it, onFatal, plainXhr) {
  const tvish = ENV.cap && onTV();
  const useCap = ENV.cap && !plainXhr && !!capHttp();
  hls = new Hls({
    enableWorker: true, lowLatencyMode: !!(it && it.kind === 'live'), startLevel: -1, capLevelToPlayerSize: false, abrEwmaDefaultEstimate: 50e6,
    ...(useCap ? { loader: CapLoader } : {}),
    ...(tvish ? { backBufferLength: 20, maxBufferSize: 60e6 } : {}),
    manifestLoadingMaxRetry: 3, levelLoadingMaxRetry: 4, fragLoadingMaxRetry: 5,
    xhrSetup: state.settings.proxy && !ENV.native ? (xhr, u) => xhr.open('GET', px(u), true) : undefined,
  });
  const h = hls; let netTry = 0, medTry = 0;
  h.on(Hls.Events.ERROR, (_, d) => {
    if (h !== hls) return;
    if (!d.fatal) return;
    if (d.type === Hls.ErrorTypes.NETWORK_ERROR && netTry++ < 2 && !/manifestLoad/i.test(d.details || '')) { try { h.startLoad(); return; } catch {} }
    if (d.type === Hls.ErrorTypes.MEDIA_ERROR && medTry++ < 2) { try { if (medTry === 2) h.swapAudioCodec(); h.recoverMediaError(); return; } catch {} }
    onFatal && onFatal(`${d.type || 'fout'}: ${d.details || ''}${d.response && d.response.code ? ' HTTP ' + d.response.code : ''}${d.response && d.response.text ? ' ' + d.response.text : ''}${d.error && d.error.message ? ' – ' + d.error.message : ''}${d.reason ? ' – ' + d.reason : ''}`.trim());
  });
  h.on(Hls.Events.MANIFEST_PARSED, (_, d) => {
    const lv = (d && d.levels) || h.levels || []; if (lv.length < 2) return;
    const best = pool => { let top = lv.indexOf(pool[0]); pool.forEach(l => { const a = lv[top], i = lv.indexOf(l); if ((l.bitrate || 0) > (a.bitrate || 0) || ((l.bitrate || 0) === (a.bitrate || 0) && (l.height || 0) > (a.height || 0))) top = i; }); return top; };
    if (useCap) {                                     // alles gaat via de brug: begin op ≤720p en laat automatisch schakelen, anders blijft het bufferen
      const pool = lv.filter(l => !l.height || l.height <= 720); h.startLevel = best(pool.length ? pool : [lv.reduce((a, l) => ((l.bitrate || 0) < (a.bitrate || 0) ? l : a), lv[0])]);
      return;
    }
    // altijd de hoogste kwaliteit (maximale bitrate) van de server, niet automatisch omlaag schakelen
    const cap = tvish ? lv.filter(l => !l.height || l.height <= 1080) : lv, top = best(cap.length ? cap : lv);
    h.startLevel = top; h.currentLevel = top;
  });
  h.loadSource(hlsUrlOf(url)); h.attachMedia(v);
}
// ---- "Volgende aflevering"-overlay vlak voor het einde ----
let upHook = null;
function hideUp() { const u = $('#pUp'); if (u) u.hidden = true; }
function clearUp() { const v = $('#video'); if (upHook) { v.removeEventListener('timeupdate', upHook); upHook = null; } hideUp(); }
function playNextNow() {
  if (!playCtx || !playCtx.eps) return false;
  const key = playCtx.key; if (key) { const v = $('#video'); markDone(key, isFinite(v.duration) ? v.duration : 0); playCtx.key = null; }
  hideUp(); return playAdjacent(1);
}
function setupUpNext(v) {
  clearUp();
  const c = playCtx; if (!c || !c.eps || (c.it && c.it.kind === 'live')) return;
  const i = c.eps.findIndex(e => e.url === c.cur), n = c.eps[i + 1]; if (i < 0 || !n) return;
  const lbl = `${fmtEp(n) || ''} ${n.title || ''}`.trim();
  upHook = () => {
    const d = v.duration, rem = d - v.currentTime;
    if (!isFinite(d) || d < 240 || playCtx !== c) return;
    if (rem <= 25 && rem > 0.5) { const u = $('#pUp'); $('#pUpT').textContent = lbl; $('#pUpC').textContent = `Start over ${Math.ceil(rem)} s`; u.hidden = false; }
    else if (rem > 30) hideUp();
  };
  v.addEventListener('timeupdate', upHook);
}
function play(url, title, it, eps, cur, zap, fromStart, rs) {
  flushPos();
  noteStart(it, eps, cur || url);
  noteWatched(it);
  const p = $('#player'), v = $('#video'), msg = $('#pMsg');
  $('#pEpg').hidden = !(it && it.kind === 'live' && it.xid != null);
  $('#pRec').hidden = !(it && it.kind === 'live' && recOK());
  if (rec && rec.url !== (cur || url)) recStop(true);
  playCtx = { it, eps, cur: cur || url, zap: zap && zap.length > 1 ? zap : null, key: it && it.kind === 'live' ? null : url, restarts: rs || 0 };
  const zi = playCtx.zap ? playCtx.zap.indexOf(it) : -1;
  $('#pTitle').textContent = zi >= 0 ? `${zi + 1} · ${title}` : title; msg.hidden = true;
  if (p.hidden) rememberFocus('player');
  p.hidden = false; p.classList.toggle('zapping', !!playCtx.zap); $('#pList').hidden = true;
  $('#video').controls = !isTV();
  if (isTV()) { try { document.activeElement && document.activeElement.blur(); p.focus(); } catch {} }
  stopPlayback(false);
  const tok = ++playTok, ctx = playCtx;
  const local = dlSrc(url), live = !!(it && it.kind === 'live'), lk = live || !!(it && it.kind === 'catchup');
  const engines = pickEngines(url, it, local), tried = [];
  let ei = -1, started = false, t0 = null;
  const playOk = eng => {                         // er loopt echt beeld
    if (tok !== playTok || started) return; started = true;
    clearTimeout(wdT); setBusy(false);
    if (lk && ENV.cap && engines.length > 1 && (state.settings.liveEngine || 'auto') === 'auto') {   // onthoud pas na 2× falen van 'ingebouwd' een andere motor
      if (eng === 'native') { LS.set('nativeFails', 0); LS.set('liveEng', null); }
      else if (engines[0] === 'native') { const n = (LS.get('nativeFails', 0) || 0) + 1; LS.set('nativeFails', n); if (n >= 2) LS.set('liveEng', eng); }
    }
  };
  const allFailed = () => {
    const why = tried.length ? '\n(' + tried.join(' · ') + ')' : '';
    setBusy(false);
    LS.set('liveDiag', tried.join(' · ') || 'onbekend'); const extOK = lk && extReady() && state.settings.liveAutoExt !== false;
    if (extOK) {
      toast(`Webspeler lukt niet — openen in ${extName()}…`, 3500);
      stopPlayback(); openExternal(url, title, { it, eps, cur: cur || url, zap: ctx.zap }); return;
    }
    fail(it, url, (/\.(mkv|avi)(\?|$)/i.test(url) ? 'Dit formaat (MKV/AVI) speelt niet in de webspeler. Open hem met ↗ in ' + extName() + '.' : 'Kan stream niet afspelen.') + why);
  };
  const next = why => {                           // volgende motor
    if (tok !== playTok) return;
    if (why && ei >= 0) tried.push(`${ENG_NAME[engines[ei]]}: ${why}`);
    clearPlayTimers(); started = false; t0 = null;
    if (++ei >= engines.length) return allFailed();
    const eng = engines[ei];
    if (ei > 0) { stopPlayback(false); toast(`Overschakelen naar ${ENG_NAME[eng]}…`, 2200); }
    msg.hidden = true;
    setBusy(true, live ? 'Zender laden…' : 'Laden…');
    if (eng === 'hls' || eng === 'hlsx') startHlsJs(url, v, it, r => next(r), eng === 'hlsx');
    else v.src = local || (state.settings.proxy && !ENV.native && ENV.https && /^http:/i.test(url) ? px(url) : url);
    v.onerror = () => next('mediafout' + (v.error ? ' ' + v.error.code : ''));
    v.play().catch(() => setBusy(false));
    setupResume(v, fromStart);
    introSetup(v, it);
    if (ei === 0) { setupSubs(v, it); osForPlayer(v, it, playCtx.key); }
    // bewaking: loopt er binnen enkele seconden geen beeld, dan naar de volgende motor
    tuHook = () => { if (t0 != null && v.currentTime - t0 > 0.3) playOk(eng); };
    v.addEventListener('timeupdate', tuHook);
    // IPTV-servers starten soms traag: niet te vroeg opgeven
  if (lk && (ENV.cap || ENV.electron)) { const ws = eng === 'native' ? 15 : 12; wdT = setTimeout(() => { if (!started) next('geen beeld na ' + ws + ' s'); }, ws * 1000); }
  };
  // live blijft hangen (netwerkhik/zender valt even weg)? na 12 s zonder beeld opnieuw verbinden
  v.onwaiting = () => { if (!live) return; setBusy(true, 'Bufferen…'); clearTimeout(stallT);
    stallT = setTimeout(() => { if (tok !== playTok || ctx.restarts >= 3 || !started) return; toast('Verbinding herstellen…', 2000); play(url, title, it, eps, cur, zap, fromStart, ctx.restarts + 1); }, 12000); };
  v.onplaying = () => { clearTimeout(stallT); stallT = null; if (t0 == null) t0 = v.currentTime; if (started) setBusy(false); };
  next();
  setupUpNext(v);
  v.onended = () => {                                   // uitgekeken: gezien-vinkje, dan automatisch de volgende aflevering (anders terug naar de titel)
    if (live) return;
    const key = playCtx && playCtx.key; if (key) markDone(key, isFinite(v.duration) ? v.duration : 0);
    if (playCtx) playCtx.key = null;
    if (!playAdjacent(1)) stopPlayback();
  };
  if (p.requestFullscreen && matchMedia('(pointer:coarse)').matches && !isTV()) p.requestFullscreen().catch(() => {});
  try { screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => {}); } catch {}
  poke();
}
/** Eén keer naar de opgeslagen tijd springen zodra de duur bekend is; daarna elke ~5 s bewaren. */
let lastPosSave = 0;
function setupResume(v, fromStart) {
  const key = playCtx && playCtx.key; if (!key) { v.ontimeupdate = null; return; }
  const t0 = fromStart ? 0 : Math.max(0, getPos(key) - 3);   // net als streamdiensten: een paar seconden terug
  if (fromStart) clearPos(key);
  if (t0) {
    const seek = () => { try { v.currentTime = t0; toast('Hervat op ' + fmtT(t0), 2500); } catch {} };
    if (v.readyState >= 1) seek(); else v.addEventListener('loadedmetadata', seek, { once: true });
  }
  v.ontimeupdate = () => {
    const n = Date.now(); if (n - lastPosSave < 5000 || !playCtx || playCtx.key !== key) return;
    lastPosSave = n; if (v.currentTime > 0) savePos(key, v.currentTime, v.duration);
  };
  v.onpause = () => { if (playCtx && playCtx.key === key && v.currentTime > 0 && !v.ended) savePos(key, v.currentTime, v.duration); };
}
function flushPos() {
  const v = $('#video'); if (!playCtx || !playCtx.key || !v || !v.currentTime || v.ended) return;
  savePos(playCtx.key, v.currentTime, v.duration);
}
window.addEventListener('pagehide', flushPos);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushPos(); });

// ---------- Ondertitels van OpenSubtitles (als de stream zelf geen heeft) ----------
const OS_API = 'https://api.opensubtitles.com/api/v1';
/** Staat er (NL) / [NL] / NL: bij de titel (of is alles Nederlandstalig), dan is het Nederlands gesproken of al ondertiteld: nooit een ondertitel downloaden. */
const NL_BAR = '|｜│┃┆┇┊┋‖❘❙❚⎮¦ǀ∣￨▕▏▎';   // alle soorten verticale streepjes die providers gebruiken
const NL_TAG = new RegExp([
  '[(\\[{' + NL_BAR + ']\\s*(?:nl|nld|dutch|nederlands|nl[-_ ]?sub(?:s|bed)?)\\s*[)\\]}' + NL_BAR + ']',          // (NL) [NL] |NL| ┃NL┃
  '^\\W*(?:nl|nld|dutch|nederlands)\\W*$',                                                                          // categorie "NL"
  '^\\W*(?:nl|nld)(?=\\W|$)',                                                                                       // "NL | ...", "NL: ...", "NL - ...", "NL ..."
  '(?:^|\\s)(?:nl|nld)\\s*[' + NL_BAR + ']\\s*\\S',                                                                  // "... NL | Rick"
  '[\\s\\-–—' + NL_BAR + ':]\\s*\\W*(?:nl|nld|dutch|nederlands)\\W*$',                                              // "Rick and Morty NL", "... - NL"
  '\\b(?:nl|nld)[ ._-]?(?:gesproken|dubbed|dub|audio|sub(?:s|bed)?)\\b'
].join('|'), 'i');
const nlText = v => NL_TAG.test(String(v || '').normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, ''));
/** Nederlands gesproken / al Nederlands ondertiteld? Dan nooit een ondertitel downloaden én geen ingebouwd ondertitelspoor tonen. */
const dutchOnlyItem = it => !!(it && ((it.langs && it.langs.length && it.langs.every(l => /^nl/i.test(l))) || nlText(it.title) || nlText(it.group) || nlText(it.name) || nlText(it.cat)));
async function osCall(path, body) {
  const key = osKeyVal(); if (!key) throw new Error('geen sleutel');
  const r = await withTimeout(fetch(px(OS_API + path), {
    method: body ? 'POST' : 'GET', cache: 'no-store',
    headers: { 'Api-Key': key, 'User-Agent': 'KinoX v1.2', Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  }), 6000);
  if (r.status === 406 || r.status === 429) { const e = new Error('limiet'); e.limit = true; throw e; }
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
/** OpenSubtitles-bestandshash (grootte + eerste en laatste 64 KB): de ondertitel die precies bij dít bestand hoort.
 *  Rekent zonder BigInt (oude Android-tv's). Werkt alleen als de server Range-verzoeken toestaat; anders null. */
async function moviehash(url) {
  const CH = 65536, P32 = 4294967296;
  const get = async range => { const r = await withTimeout(fetch(px(url), { headers: { Range: range }, cache: 'no-store' }), 4000); if (r.status !== 206) throw new Error('geen Range'); return r; };
  const r1 = await get('bytes=0-' + (CH - 1));
  const m = /\/(\d+)\s*$/.exec(r1.headers.get('Content-Range') || ''); const size = m ? +m[1] : 0;
  if (!size || size < CH * 2) throw new Error('bestand te klein');
  const b1 = await r1.arrayBuffer(); if (b1.byteLength !== CH) throw new Error('kort');
  const r2 = await get(`bytes=${size - CH}-${size - 1}`); const b2 = await r2.arrayBuffer(); if (b2.byteLength !== CH) throw new Error('kort');
  let lo = size % P32, hi = Math.floor(size / P32);
  for (const b of [b1, b2]) { const dv = new DataView(b); for (let i = 0; i < CH; i += 8) { lo += dv.getUint32(i, true); hi += dv.getUint32(i + 4, true); } }
  hi = (hi + Math.floor(lo / P32)) % P32; lo = lo % P32;
  return hi.toString(16).padStart(8, '0') + lo.toString(16).padStart(8, '0');
}
async function osHashOf(url) {
  if (state.settings.osHash === false || !url || !/\.(mkv|mp4|m4v|avi|mov|ts|webm)(\?|$)/i.test(url) || /\/live\//i.test(url)) return null;
  const k = 'oshash|' + url, c = await IDB.get('http', k);
  if (c && c.t && Date.now() - c.t < (c.v ? 90 : 1) * 864e5) return c.v;
  let v = null; try { v = await moviehash(url); } catch {}
  IDB.set('http', k, { v, t: Date.now() });
  return v;
}
/** Duur van de film in seconden als de webspeler die al weet (voor het controleren of de ondertitel past), anders 0. */
const subDur = () => { const v = $('#video'); return v && isFinite(v.duration) && v.duration > 0 && !$('#player').hidden ? v.duration : 0; };
/** Zoek ondertitels: eerst Nederlands, pas als er helemaal geen Nederlands is Engels.
 *  Volgorde: exact passend op bestandshash (OpenSubtitles) → anders SubDL + SubSource + OpenSubtitles op titel, gerangschikt op
 *  releasenaam, onderlinge overeenkomst en filmduur (zie subs.js). Geeft { lang, fileId, cands } of null; "Andere ondertitel" bladert door cands. */
async function osFind(it, se, url) {
  const title = cleanTitle(it.title), dur = subDur(), fileName = window.kxSubs ? kxSubs.fileNameOf(url) : '';
  const files = j => (j.data || []).filter(d => d.attributes && d.attributes.files && d.attributes.files[0]);
  let limit = null;
  const noteLimit = e => { if (e && e.limit) limit = e; return []; };
  // hash-opzoeking start meteen en loopt naast de zoekopdrachten op titel (was: eerst hash, dan pas de rest)
  const hashP = Promise.race([osHashOf(url), new Promise(r => setTimeout(() => r(null), 5000))]).catch(() => null);
  const run = async lang => {
    const exactP = hashP.then(async hash => {
      if (!hash) return [];
      const q = new URLSearchParams({ moviehash: hash, moviehash_match: 'only', languages: lang, order_by: 'download_count', order_direction: 'desc', ai_translated: 'exclude', hearing_impaired: 'exclude' });
      return files(await osCall('/subtitles?' + q.toString())).map(d => ({ fileId: d.attributes.files[0].file_id, lang, exact: true }));
    }).catch(noteLimit);
    const osP = (async () => {
      const q = new URLSearchParams({ query: title, languages: lang, order_by: 'download_count', order_direction: 'desc', ai_translated: 'exclude', hearing_impaired: 'exclude' });
      if (se && se.season != null) { q.set('type', 'episode'); q.set('season_number', se.season); q.set('episode_number', se.ep); }
      else { q.set('type', 'movie'); if (it.year) q.set('year', it.year); }
      return files(await osCall('/subtitles?' + q.toString())).map(d => ({ fileId: d.attributes.files[0].file_id, lang, exact: false }));
    })().catch(noteLimit);
    const extP = (window.kxSubs ? kxSubs.find({ it, se, lang, fileName, dur }) : Promise.resolve([])).catch(noteLimit);
    const cands = await exactP;
    if (cands.length) return { lang, fileId: cands[0].fileId, cands: cands.slice(0, 10) };   // bewezen passend: niet wachten op de rest
    const [others, ext] = await Promise.all([osP, extP]);
    // een goed gecontroleerde SubDL/SubSource-ondertitel gaat voor ongecontroleerde OpenSubtitles-resultaten op titel
    const good = ext.filter(c => c.score >= 2), rest = ext.filter(c => c.score < 2);
    const all = [...good, ...others, ...rest];
    return all.length ? { lang, fileId: all[0].fileId, cands: all.slice(0, 10) } : null;
  };
  // Nederlands en Engels tegelijk; Nederlands wint zodra het er is, Engels alleen als er helemaal geen Nederlands is
  const nlP = run('nl'), enP = run('en');
  const nl = await nlP; if (nl) return nl;
  const en = await enP; if (en) return en;
  if (limit) throw limit;
  return null;
}
// zoekresultaat even onthouden (ook als de vooraf-ophaal op de detailpagina nog loopt, sluit het afspelen daarop aan)
const osFindMem = new Map();
function osFindCached(it, se, url) {
  const k = osKeyFor(it, se, 'find') + '|' + url, c = osFindMem.get(k);
  if (c && Date.now() - c.t < (c.nul ? 2 : 10) * 60e3) return c.p;
  const e = { t: Date.now(), nul: false };
  e.p = osFind(it, se, url).then(r => { if (!r) e.nul = true; return r; }, err => { osFindMem.delete(k); throw err; });
  osFindMem.set(k, e);
  if (osFindMem.size > 40) osFindMem.delete(osFindMem.keys().next().value);
  return e.p;
}
/** Op de detailpagina alvast de ondertitel zoeken (alleen zoeken; niets downloaden bij OpenSubtitles), zodat starten niet hoeft te wachten. */
let osPreT = 0;
function osPrefetch(it, se, url) {
  clearTimeout(osPreT);
  if (!osKeyVal() || !it || !url || it.kind === 'live' || it.kind === 'catchup' || dutchOnlyItem(it)) return;
  osPreT = setTimeout(() => { osFindCached(it, se, url).catch(() => {}); }, 1200);
}
const osKeyFor = (it, se, fmt) => ['os', fmt, it.kind, cleanTitle(it.title).toLowerCase(), it.year || '', se ? se.season + 'x' + se.ep : ''].join('|');
async function osDownload(cand, fmt) {
  if (cand.src) {   // SubDL / SubSource: zip uitgepakt, tijden gecontroleerd; de tekst gaat direct mee (ook naar externe spelers)
    const p = await kxSubs.prepare(cand, playCtx ? epInfo(playCtx.eps, playCtx.cur) : null, subDur());
    return { lang: cand.lang, text: fmt === 'webvtt' ? p.vtt : p.srt, exact: false, via: kxSubs.label(cand), srt: fmt !== 'webvtt', fitted: p.scaled };
  }
  const d = await osCall('/download', { file_id: cand.fileId, sub_format: fmt });
  if (!d.link) throw new Error('geen link');
  if (fmt !== 'webvtt') return { lang: cand.lang, link: d.link, exact: !!cand.exact };
  const r = await withTimeout(fetch(px(d.link), { cache: 'no-store' }), 8000); if (!r.ok) throw new Error('HTTP ' + r.status);
  return { lang: cand.lang, text: await r.text(), exact: !!cand.exact };
}
/** fmt 'webvtt' (voor <track>) of 'srt' (externe speler). Resultaat: { link, lang } of { text, lang } (+ exact, cands, idx). url = het bestand zelf (voor de hash). */
async function osGet(it, se, fmt, url) {
  if (!osKeyVal() || !it || it.kind === 'live' || it.kind === 'catchup' || dutchOnlyItem(it)) return null;
  const k = osKeyFor(it, se, fmt);
  const c = await IDB.get('http', k);
  if (fmt === 'webvtt' && c && c.v && c.v.text) return c.v;                       // al eens opgehaald: geen nieuwe download nodig
  if (fmt === 'srt' && c && c.v && (c.v.link || c.v.text) && Date.now() - c.t < 3 * 3600e3) return c.v;
  const f = await osFindCached(it, se, url); if (!f) return null;
  const v = await osDownload(f.cands[0], fmt); v.cands = f.cands; v.idx = 0;
  IDB.set('http', k, { v, t: Date.now() });
  return v;
}
const epInfo = (eps, cur) => { const e = eps && eps.find(x => x.url === cur); return e && e.season != null ? { season: e.season, ep: e.ep } : null; };
let osLimitToasted = false;
function osError(e) {
  if (e && e.limit) { if (!osLimitToasted) { osLimitToasted = true; toast('OpenSubtitles: daglimiet bereikt', 3500); } }
  else if (e && e.message !== 'geen sleutel') console.warn('OpenSubtitles', e);
}
// Ondertitel van OpenSubtitles in de webspeler: met vertraging (± 0,5 s, per titel onthouden) en een knop voor een andere ondertitel.
let osSub = null;   // { key, it, se, v, delay, url }
const vttTs = (str, d) => {
  const m = /^(?:(\d+):)?(\d{2}):(\d{2})\.(\d{3})$/.exec(str); if (!m) return str;
  const ms = Math.max(0, ((+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3])) * 1000 + (+m[4]) + Math.round(d * 1000));
  const p = (n, w = 2) => String(n).padStart(w, '0');
  return p(Math.floor(ms / 3600000)) + ':' + p(Math.floor(ms % 3600000 / 60000)) + ':' + p(Math.floor(ms % 60000 / 1000)) + '.' + p(ms % 1000, 3);
};
const vttShift = (text, d) => !d ? text : text.split('\n').map(l => l.includes('-->') ? l.replace(/(?:\d+:)?\d{2}:\d{2}\.\d{3}/g, t => vttTs(t, d)) : l).join('\n');
const fmtDelay = d => (d > 0 ? '+' : '') + d.toFixed(1).replace('.', ',') + ' s';
const osDelayKey = s => 'osd|' + osKeyFor(s.it, s.se, 'webvtt');
function updateSubUI() {
  const box = $('#pSub'); if (!box) return;
  box.hidden = !osSub; if (!osSub) return;
  $('#pSubD').textContent = fmtDelay(osSub.delay);
  $('#pSubD').title = osSub.v.exact ? 'Ondertitel hoort precies bij dit bestand' : 'Ondertitel gezocht op titel' + (osSub.v.via ? ' (' + osSub.v.via + ')' : '');
  $('#pSubX').textContent = osSub.v.exact ? '✓' : '';
  $('#pSubN').hidden = !((osSub.v.cands || []).length > 1);
}
function osShow(vid) {
  const s = osSub; if (!s || !s.v || !s.v.text) return;
  vid.querySelectorAll('track').forEach(t => { try { if (String(t.src).startsWith('blob:')) URL.revokeObjectURL(t.src); } catch {} t.remove(); });
  const tr = document.createElement('track');
  tr.kind = 'subtitles'; tr.label = s.v.lang === 'nl' ? 'Nederlands' : 'English'; tr.srclang = s.v.lang;
  tr.src = URL.createObjectURL(new Blob([vttShift(s.v.text, s.delay)], { type: 'text/vtt' }));
  vid.appendChild(tr); tr.track.mode = 'showing'; tr.default = true;
  updateSubUI();
}
function osNudge(d) {
  const s = osSub; if (!s) return;
  s.delay = Math.round((s.delay + d) * 10) / 10; LS.set(osDelayKey(s), s.delay);
  osShow($('#video')); toast('Ondertitel ' + fmtDelay(s.delay), 1200);
}
async function osNext() {
  const s = osSub; if (!s) return;
  const c = s.v.cands || []; if (c.length < 2) { toast('Geen andere ondertitel beschikbaar', 2000); return; }
  const idx = ((s.v.idx || 0) + 1) % c.length;
  setBusy(true, 'Andere ondertitel ophalen…');
  try {
    const nv = await osDownload(c[idx], 'webvtt'); nv.cands = c; nv.idx = idx;
    if (osSub !== s) return;
    s.v = nv; s.delay = 0; LS.set(osDelayKey(s), 0);
    IDB.set('http', osKeyFor(s.it, s.se, 'webvtt'), { v: nv, t: Date.now() });
    osShow($('#video'));
    toast(`Ondertitel ${idx + 1}/${c.length} · ${nv.lang === 'nl' ? 'Nederlands' : 'English'}${nv.exact ? ' · exact passend' : ''}${nv.via ? ' · ' + nv.via : ''}`, 2500);
  } catch (e) { osError(e); toast('Andere ondertitel ophalen mislukt', 2500); }
  finally { setBusy(false); }
}
function osForPlayer(v, it, key) {
  osSub = null; updateSubUI();
  if (!osKeyVal() || !it || it.kind === 'live' || it.kind === 'catchup' || dutchOnlyItem(it)) return;
  setTimeout(async () => {
    if (!playCtx || playCtx.key !== key) return;
    // na 10 s: heeft de stream zelf geen Nederlandse ondertitel, dan die van OpenSubtitles toevoegen (Engels alleen als er helemaal niets is)
    const tracks = [...v.textTracks].filter(t => t.kind === 'subtitles' || t.kind === 'captions');
    const hlsSubs = (hls && hls.subtitleTracks) || [];
    if (tracks.concat(hlsSubs).some(t => SUB_PREF[0].test(t.language || t.lang || '') || SUB_PREF[0].test(t.label || t.name || ''))) return;
    try {
      const se = epInfo(playCtx.eps, playCtx.cur);
      const r = await osGet(it, se, 'webvtt', key); if (!r || !r.text) return;
      if (r.lang !== 'nl' && (tracks.length || hlsSubs.length)) return;
      if (!playCtx || playCtx.key !== key) return;
      osSub = { key, it, se, v: r, delay: 0 }; osSub.delay = +LS.get(osDelayKey(osSub), 0) || 0;
      osShow(v);
      toast('Ondertitels: ' + (r.lang === 'nl' ? 'Nederlands' : 'English') + (r.exact ? ' (exact passend)' : r.via ? ' (' + r.via + ')' : ''), 2500);
    } catch (e) { osError(e); }
  }, 10000);
}

// ---------- Intro overslaan (series) ----------
const introKey = it => 'intro|' + cleanTitle(it.title).toLowerCase();
const introSecs = () => Math.max(10, Math.min(300, +state.settings.introSecs || 85));
const tsMB = () => (state.settings.tsMB == null || state.settings.tsMB === '' ? 1024 : Math.max(0, Math.min(4096, +state.settings.tsMB || 0)));
let introS = null;   // { v, k, tu, sk, watch, lastT, btnAt, done }
const introKnown = k => LS.get(k, 0) || 0;
/** Intro-einde leren: elke aflevering levert één meting op (waar de kijker na de intro verderkeek); de mediaan van de laatste 5 geldt voor de hele serie. */
function introLearn(k, end) {
  end = Math.round(+end); if (!(end > 10 && end < 900)) return;
  const a = LS.get(k + '|s', []).filter(x => x > 0); a.push(end); while (a.length > 5) a.shift();
  LS.set(k + '|s', a);
  const o = [...a].sort((x, y) => x - y), m = o.length % 2 ? o[(o.length - 1) / 2] : Math.round((o[o.length / 2 - 1] + o[o.length / 2]) / 2);
  LS.set(k, m);
}
function introOff() {
  const b = $('#pIntro'); if (b) b.hidden = true;
  if (introS) { try { introS.v.removeEventListener('timeupdate', introS.tu); introS.v.removeEventListener('seeked', introS.sk); } catch {} introS = null; }
}
function introSetup(v, it) {
  introOff();
  if (!it || it.kind !== 'series') return;
  const k = introKey(it), b = $('#pIntro'), s = introS = { v, k, done: false, watch: null, lastT: 0, btnAt: 0 };
  s.tu = () => {
    const t = v.currentTime;
    if (s.watch && !s.done && t >= s.watch.land + 8 && !v.paused) {         // 8 s gewoon doorgekeken na de sprong: dat is het einde van de intro
      introLearn(k, s.watch.land); s.done = true; s.watch = null;
    }
    s.lastT = t;
    const e = introKnown(k);
    if (!s.btnAt && t > 1 && t < (e > 0 ? e : introSecs() + 15)) { if (b.hidden) b.hidden = false; const x = 'Intro overslaan ⏭'; if (b.textContent !== x) b.textContent = x; }
    else if (!b.hidden) b.hidden = true;                                    // weg zodra de intro voorbij is
  };
  s.sk = () => {                                                            // de knop sprong, of de kijker spoelde
    if (s.done) return;
    const t = v.currentTime, jump = t - s.lastT, e = introKnown(k);
    if (Date.now() - s.btnAt < 1500 || s.watch) s.watch = { land: t };      // knop, of een correctie daarna: de nieuwe landing telt
    else if (jump >= 20 && s.lastT >= 3 && t < 480 && (!e || Math.abs(t - e) < 60)) s.watch = { land: t };   // zelf voorbij de intro gespoeld
  };
  v.addEventListener('timeupdate', s.tu); v.addEventListener('seeked', s.sk);
}
function introPress() {
  const s = introS; if (!s) return;
  const v = s.v, cap = x => (isFinite(v.duration) && v.duration > 60 ? Math.min(x, v.duration - 5) : x);
  const t = v.currentTime, end = introKnown(s.k), target = cap(end > t + 3 ? end : t + introSecs());
  s.btnAt = Date.now(); v.currentTime = target;
  $('#pIntro').hidden = true; toast('Intro overgeslagen', 1800); poke();
}
$('#pIntro').onclick = introPress;

// ---------- Opnemen van live tv (Windows-app) ----------
let rec = null;   // { id, url, t0, timer }
const recOK = () => !!(window.kdNative && window.kdNative.recStart);
function recUI() {
  const b = $('#pRec'); if (!b) return;
  b.classList.toggle('rec-on', !!rec);
  b.textContent = rec ? '⏹ ' + fmtT(Math.round((Date.now() - rec.t0) / 1000)) : '⏺';
  b.title = rec ? 'Opname stoppen' : 'Opnemen';
}
function recStop(silent) {
  if (!rec) return; const r = rec; rec = null; clearInterval(r.timer);
  window.kdNative.recStop(r.id).catch(() => {}); recUI();
  if (!silent) toast('Opname bewaard in Video’s › KinoX opnames', 4000);
}
async function recToggle() {
  if (rec) { recStop(); return; }
  const c = playCtx; if (!c || !c.it || c.it.kind !== 'live' || !recOK()) return;
  const r = await window.kdNative.recStart({ url: c.cur, title: c.it.title }).catch(e => ({ ok: false, msg: e.message }));
  if (!r || !r.ok) { toast('Opnemen mislukt: ' + ((r && r.msg) || 'onbekende fout'), 5000); return; }
  rec = { id: r.id, url: c.cur, t0: Date.now(), timer: setInterval(recUI, 1000) }; recUI();
  toast('Opname gestart — stoppen met ⏹ (blijft lopen tot je stopt, zapt of de speler sluit)', 4000);
}
$('#pRec').onclick = recToggle;
if (recOK()) {
  window.kdNative.onRecEnd && window.kdNative.onRecEnd(d => { if (rec && rec.id === d.id) { clearInterval(rec.timer); rec = null; recUI(); toast('Opname gestopt (de stream viel weg) — bestand is bewaard', 4500); } });
}

// ---------- Opnames: plannen vanuit de gids + lijst met opnames (Android en Windows) ----------
const recPlug = () => ENV.android && window.Capacitor && (recPlug._p || (recPlug._p = (window.Capacitor.Plugins || {}).KdRecorder || (window.Capacitor.registerPlugin && window.Capacitor.registerPlugin('KdRecorder'))));
const recKind = () => (ENV.electron && window.kdNative && window.kdNative.recAdd) ? 'win' : (recPlug() ? 'android' : '');
const recCan = () => !!recKind();
const recMin = k => { const v = +state.settings[k]; return Math.max(0, Math.min(30, Number.isFinite(v) ? v : (k === 'recPre' ? 1 : 5))); };
let recItems = [], recSig = '', recPoll = null;
async function recLoad() {
  const k = recKind(); if (!k) return recItems = [];
  try { const r = k === 'android' ? await recPlug().list() : await window.kdNative.recList(); recItems = (r && r.items) || (Array.isArray(r) ? r : []); } catch {}
  const n = recItems.filter(o => o.status === 'recording').length, b = $('#btnRec');
  if (b) { b.classList.toggle('rec-on', n > 0); b.title = n ? `Opnames (${n} bezig)` : 'Opnames (gepland en bewaard)'; }
  return recItems;
}
const recFind = (url, ps) => recItems.find(o => o.url === url && +o.ps === +ps && (o.status === 'planned' || o.status === 'recording'));
/** Een programma opnemen (begint het al, dan meteen; anders wordt het gepland). */
async function recPlan(it, p) {
  const k = recKind(), o = { url: it.url, title: `${it.title} — ${p.title}`, start: Math.max(1, p.start - recMin('recPre') * 60), end: p.stop + recMin('recPost') * 60, ps: p.start, pe: p.stop };
  const r = k === 'android' ? await recPlug().add(o) : await window.kdNative.recAdd(o);
  if (r && r.ok === false) throw new Error(r.msg || 'mislukt');
  if (k === 'android' && r && r.exact === false && !LS.get('recExactAsked', 0)) {   // Android 12/13: zonder deze toestemming kan een opname enkele minuten te laat starten
    LS.set('recExactAsked', 1);
    if (confirm('Geplande opnames werken het best als Kino-X “Alarmen en herinneringen” mag gebruiken. Zonder die toestemming staat er een wekker-pictogram in de statusbalk zolang er een opname gepland is.\n\nNu instellen?')) recPlug().exactSettings().catch(() => {});
  }
  return r;
}
async function recCancel(id, del) { if (recKind() === 'android') await recPlug().remove({ id, deleteFile: !!del }); else await window.kdNative.recRemove({ id, deleteFile: !!del }); }
async function recStopItem(id) { if (recKind() === 'android') await recPlug().stop({ id }); else await window.kdNative.recStopItem(id); }
async function recPlay(o) {
  if (recKind() === 'win') { const r = await window.kdNative.recPlay(o.file); if (r) toast('Openen mislukt: ' + r, 4000); return; }
  const plug = extPlugin(); if (!plug) return toast('Speler niet beschikbaar in deze versie', 3000);
  $('#recView').hidden = true;
  const r = await plug.open({ url: o.file, title: o.title, package: MPV_EMBED, live: false, position: 0, urls: [o.file], titles: [o.title] }).catch(e => ({ error: (e && e.message) || 'mislukt' }));
  if (r && r.error) toast('Afspelen mislukt: ' + r.error, 5000);
}
function recStatusText(o) {
  const span = (a, b) => `${dayLabel(dayKey(a))} ${hhmm(a)}–${hhmm(b)}`;
  switch (o.status) {
    case 'planned': return '⏺ Gepland · ' + (o.ps ? span(o.ps, o.pe) : 'start ' + hhmm(o.start));
    case 'recording': return '● Bezig' + (o.size ? ' · ' + fmtB(o.size) : '') + (o.end ? ' · tot ' + hhmm(o.end) : ' · tot je stopt');
    case 'done': return (o.gone ? '⚠ Bestand niet meer gevonden' : '✔ Klaar · ' + (fmtB(o.size) || '0 MB')) + (o.msg ? ' · ' + o.msg : '');
    case 'missed': return 'Gemist' + (o.msg ? ' · ' + o.msg : '');
    default: return 'Mislukt' + (o.msg ? ': ' + o.msg : '');
  }
}
function renderRecView() {
  const box = $('#recList'), rank = o => o.status === 'recording' ? 0 : o.status === 'planned' ? 1 : 2;
  const items = recItems.slice().sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? (b.start || 0) - (a.start || 0) : (a.start || 0) - (b.start || 0)));
  $('#recInfo').textContent = items.length ? `${items.length} opname${items.length === 1 ? '' : 's'}` : 'Nog geen opnames. Open de programmagids 📅 van een zender en kies ⏺ Opnemen bij een programma, of kies ⏺ tijdens het kijken.';
  const sig = items.map(o => o.id + o.status).join(',');
  if (sig === recSig && box.children.length === items.length) {      // alleen de tekst bijwerken (de focus op tv niet kwijtraken)
    items.forEach((o, i) => { const st = box.children[i] && box.children[i].querySelector('.dl-st'); if (st) st.textContent = recStatusText(o); });
    return;
  }
  recSig = sig;
  box.innerHTML = items.map(o => `<div class="dl-row" data-id="${esc(o.id)}"><span class="dl-ph">${o.status === 'recording' ? '🔴' : o.status === 'planned' ? '⏰' : '🎞'}</span>
    <div class="dl-main"><div class="dl-t">${esc(o.title)}</div><div class="dl-st">${esc(recStatusText(o))}</div></div>
    <div class="dl-acts">${o.status === 'done' && !o.gone ? `<button class="btn primary" data-rplay="${esc(o.id)}">▶</button>` : ''}${o.status === 'recording' ? `<button class="btn" data-rstop="${esc(o.id)}">⏹</button>` : ''}<button class="btn" data-rrm="${esc(o.id)}">🗑</button></div></div>`).join('');
}
function openRecView() {
  rememberFocus('recView'); recSig = ''; renderRecView(); $('#recView').hidden = false;
  recLoad().then(renderRecView);
  clearInterval(recPoll);
  recPoll = setInterval(async () => { if ($('#recView').hidden) { clearInterval(recPoll); recPoll = null; return; } await recLoad(); renderRecView(); }, 3000);
}
$('#btnRec').onclick = openRecView;
$('#recList').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  const id = t.dataset.rplay || t.dataset.rstop || t.dataset.rrm, o = recItems.find(x => x.id === id); if (!o) return;
  try {
    if (t.dataset.rplay) { await recPlay(o); return; }
    if (t.dataset.rstop) { await recStopItem(id); toast('Opname gestopt en bewaard', 2500); }
    else if (confirm('Verwijderen?\n' + o.title + (o.status === 'done' ? '\n(het opnamebestand wordt ook gewist)' : ''))) await recCancel(id, o.status === 'done');
  } catch (err) { toast('Mislukt: ' + ((err && err.message) || err), 4000); }
  await recLoad(); renderRecView();
});
/** Opnameknop in de bovenbalk: alleen bij de tab Live TV (en alleen als opnemen op dit toestel kan). */
function recBtnSync() { try { const b = $('#btnRec'); if (b) b.hidden = !(recCan() && state.tab === 'live'); } catch {} }
function recInit() {
  if (!recCan()) return;
  recBtnSync();
  if (recKind() === 'win') { $('#setRecFolder').hidden = false; $('#setRecFolder').onclick = () => window.kdNative.recFolder(); }
  $('#setRecRow').hidden = false;
  recLoad();
}

/** Ondertitels: Nederlands als die er is, anders Engels (niet bij titels die al Nederlands gesproken zijn). */
const SUB_PREF = [/^(nl|nld|dut|nederlands|dutch)/i, /^(en|eng|engels|english)/i];
function pickIndex(tracks) {
  for (const re of SUB_PREF) {
    const i = [...tracks].findIndex(t => re.test(t.language || '') || re.test(t.lang || '') || re.test(t.label || '') || re.test(t.name || ''));
    if (i >= 0) return i;
  }
  return -1;
}
function setupSubs(v, it) {
  applyWebLook();
  if (dutchOnlyItem(it)) {      // NL in titel/categorie: geen enkel ondertitelspoor tonen (anders staan er 2 over elkaar)
    const off = () => { [...v.textTracks].forEach(t => { t.mode = 'disabled'; }); if (hls) { hls.subtitleDisplay = false; try { hls.subtitleTrack = -1; } catch {} } };
    v.textTracks.onaddtrack = () => setTimeout(off, 50);
    v.addEventListener('loadedmetadata', off, { once: true }); off();
    if (hls) hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, off);
    return;
  }
  if (it && it.kind === 'live') return;
  const apply = () => {
    const tt = [...v.textTracks].filter(t => t.kind === 'subtitles' || t.kind === 'captions');
    if (!tt.length) return;
    const i = pickIndex(tt);
    tt.forEach((t, n) => { t.mode = n === i ? 'showing' : 'disabled'; });
  };
  v.textTracks.onaddtrack = () => setTimeout(apply, 50);
  v.addEventListener('loadedmetadata', apply, { once: true });
  if (hls) hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, (_, d) => {
    const list = (d && d.subtitleTracks) || hls.subtitleTracks || [];
    const i = pickIndex(list); if (i >= 0) { hls.subtitleTrack = i; hls.subtitleDisplay = true; }
  });
}
function fail(it, url, text) {
  const msg = $('#pMsg'); msg.hidden = false;
  msg.innerHTML = esc(text) + `<br><br><button class="btn primary" id="pExt">↗ Open in ${esc(extName())}</button> <button class="btn" id="pCopy">Kopieer link</button>`;
  $('#pCopy').onclick = () => navigator.clipboard.writeText(url).then(() => toast('Link gekopieerd'));
  $('#pExt').onclick = () => { const t = $('#pTitle').textContent, c = playCtx && playCtx.it ? { it: playCtx.it, eps: playCtx.eps, cur: playCtx.cur, zap: playCtx.zap } : null; stopPlayback(); openExternal(url, t, c); };
  if (playCtx && playCtx.zap) {
    msg.insertAdjacentHTML('beforeend', ' <button class="btn" id="pSkip">▲ Volgende zender</button>');
    $('#pSkip').onclick = () => zapTo(1);
  }
  if (isTV()) setTimeout(() => { const b = $('#pExt'); if (b && !msg.hidden) b.focus({ preventScroll: true }); }, 50);   // OK op de afstandsbediening = meteen externe speler
}
// ---------- Externe speler ----------
const MPV_EMBED = '@mpv';   // de ingebouwde libmpv (telefoon = mpv for Android-build, tv = MPVNova-build)
const ANDROID_PLAYERS = [
  ['auto', 'Standaard: ingebouwde mpv', ''], ['vlc', 'VLC', 'org.videolan.vlc'],
  ['nova', 'MPVNova (losse app, alleen tv)', 'app.mpvnova.player'],
];
if (state.settings.ext && !['auto', 'chooser', 'mpvnova'].concat(ANDROID_PLAYERS.map(p => p[0])).includes(state.settings.ext.app)) state.settings.ext.app = 'auto';
const isAndroid = /Android/i.test(navigator.userAgent);
const extMode = () => (ENV.ios ? 'ios' : ENV.cap || isAndroid ? 'android' : ENV.electron ? 'windows' : 'web');
// Apparaat-info uit de Android-plugin: is dit een tv, en welke mpv-apps zijn geïnstalleerd?
let devInfo = null;
async function refreshDevInfo() {
  const p = extPlugin();
  if (p && p.deviceInfo) { try { devInfo = await p.deviceInfo(); } catch {} }
  return devInfo;
}
const onTV = () => (devInfo ? !!devInfo.tv : isTV());
// ingebouwde mpv beschikbaar? (oude build zonder libmpv → false; mislukte het 2× achter elkaar op dit toestel → losse app)
const embedOK = () => !(devInfo && devInfo.mpvEmbedded === false);   // zit libmpv in deze build? (een mislukte start schakelt NIET blijvend over op de losse app)
function androidPkg() {
  const e = state.settings.ext;
  if (e.app === 'custom') return e.pkg.trim();
  if (e.app === 'auto' || e.app === 'embed' || e.app === 'mpv' || e.app === 'mpvnova') return !devInfo || embedOK() ? MPV_EMBED : '';   // ingebouwde libmpv; losse mpv-apps worden niet meer gebruikt
  return (ANDROID_PLAYERS.find(p => p[0] === e.app) || ANDROID_PLAYERS[0])[2];
}
function extName() {
  const e = state.settings.ext, m = extMode();
  if (m === 'ios') return e.iosApp === 'infuse' ? 'Infuse' : 'VLC';
  if (m === 'android') {
    if (e.app === 'auto') return androidPkg() === MPV_EMBED ? 'mpv (ingebouwd)' : 'externe app';
    return e.app === 'custom' ? (e.pkg || 'externe app') : e.app === 'chooser' ? 'externe app' : (ANDROID_PLAYERS.find(p => p[0] === e.app) || [, 'externe app'])[1];
  }
  if (m === 'windows') return e.winPath ? e.winPath.split(/[\\/]/).pop().replace(/\.exe$/i, '').replace(/^vlc$/i, 'VLC') : 'externe speler';
  return 'externe speler';
}
async function getNova() {
  const p = extPlugin(), url = 'github.com/Laskco/mpvNova/releases/latest';
  const hint = () => toast('Geen browser gevonden. Open in de app Downloader: ' + url, 12000);
  if (!p) return hint();
  try { await p.installNova(); }
  catch (e) {
    if (e && e.code === 'NEEDS_PERMISSION') return toast(e.message, 9000);
    p.openStore({ package: 'app.mpvnova.player' }).catch(hint);
  }
}
let forceNova = false;
const extPlugin = () => !ENV.ios && window.Capacitor && ((window.Capacitor.Plugins || {}).ExternalPlayer ||
  (window.Capacitor.registerPlugin && window.Capacitor.registerPlugin('ExternalPlayer')));

// ---------- Programmagids (EPG) + terugkijken ----------
const epgCache = new Map();
const b64txt = t => {
  if (!t || /[^A-Za-z0-9+/=]/.test(t) || t.length % 4) return t || '';
  try { const d = decodeURIComponent(escape(atob(t))); return /[\u0000-\u0008\uFFFD]/.test(d) ? t : d; } catch { return t; }
};
async function epgFor(it) {
  const sub = it.subRef; if (!sub || it.xid == null) return [];
  const key = sub.id + ':' + it.xid, c = epgCache.get(key);
  if (c && Date.now() - c.t < 5 * 60e3) return c.list;
  const x = xt(sub); let rows = [];
  try { const j = await http(x.api('get_simple_data_table') + '&stream_id=' + it.xid, { type: 'json', timeout: 25000 }); rows = (j && j.epg_listings) || []; } catch {}
  if (!rows.length) { try { const j = await http(x.api('get_short_epg') + '&stream_id=' + it.xid + '&limit=60', { type: 'json', timeout: 20000 }); rows = (j && j.epg_listings) || []; } catch {} }
  const ts = (n, str) => +n || (str ? Date.parse(String(str).replace(' ', 'T')) / 1000 : 0);
  const list = rows.map(r => ({ title: b64txt(r.title), desc: b64txt(r.description), start: ts(r.start_timestamp, r.start), stop: ts(r.stop_timestamp, r.end), startStr: r.start || '' }))
    .filter(p => p.title && p.start && p.stop > p.start).sort((a, b) => a.start - b.start);
  epgCache.set(key, { t: Date.now(), list });
  return list;
}
const pad2 = n => String(n).padStart(2, '0');
function catchupUrl(it, p) {
  const x = xt(it.subRef);
  let st = /^\d{4}-\d\d-\d\d \d\d:\d\d/.test(p.startStr) ? p.startStr.slice(0, 10) + ':' + p.startStr.slice(11, 13) + '-' + p.startStr.slice(14, 16)
    : (d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}:${pad2(d.getHours())}-${pad2(d.getMinutes())}`)(new Date(p.start * 1000));
  const mins = Math.max(1, Math.ceil((p.stop - p.start) / 60));
  return `${x.base}/timeshift/${encodeURIComponent(it.subRef.user)}/${encodeURIComponent(it.subRef.pass)}/${mins}/${st}/${it.xid}.${state.settings.catchupExt || 'm3u8'}`;
}
const dayKey = t => { const d = new Date(t * 1000); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const hhmm = t => { const d = new Date(t * 1000); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
const dayLabel = k => {
  const today = dayKey(Date.now() / 1000), yest = dayKey(Date.now() / 1000 - 86400), tom = dayKey(Date.now() / 1000 + 86400);
  if (k === today) return 'Vandaag'; if (k === yest) return 'Gisteren'; if (k === tom) return 'Morgen';
  const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).toLocaleDateString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short' });
};
let epgState = null;
async function openEpg(it) {
  rememberFocus('epgView');
  epgState = { it, list: [], day: null, token: Date.now() };
  $('#epgTitle').textContent = '📅 ' + it.title;
  $('#epgNow').textContent = 'Gids laden…'; $('#epgDays').innerHTML = ''; $('#epgList').innerHTML = '';
  $('#epgView').hidden = false;
  const st = epgState;
  const list = await epgFor(it);
  if (epgState !== st) return;
  st.list = list;
  const now = Date.now() / 1000;
  if (!list.length) { $('#epgNow').textContent = 'Geen programmagids beschikbaar voor deze zender.'; return; }
  const cur = list.find(p => p.start <= now && p.stop > now), nxt = list.find(p => p.start > now);
  $('#epgNow').textContent = (cur ? `Nu: ${cur.title} (${hhmm(cur.start)}–${hhmm(cur.stop)})` : '') + (nxt ? `${cur ? ' · ' : ''}Straks: ${nxt.title} (${hhmm(nxt.start)})` : '') +
    (it.arch ? ` · terugkijken ${it.archDays ? 'tot ' + it.archDays + ' dag' + (it.archDays === 1 ? '' : 'en') + ' geleden' : 'beschikbaar'}` : ' · deze zender biedt geen terugkijken');
  const days = [...new Set(list.map(p => dayKey(p.start)))];
  st.day = days.includes(dayKey(now)) ? dayKey(now) : days[days.length - 1];
  st.days = days; if (recCan()) await recLoad(); if (epgState !== st) return; renderEpg();
}
function archiveOK(it, p) {
  const now = Date.now() / 1000;
  return !!it.arch && p.stop <= now + 60 && (!it.archDays || p.start > now - it.archDays * 86400 - 3600);
}
function renderEpg(keep) {
  const st = epgState; if (!st) return;
  const { it, list } = st, now = Date.now() / 1000;
  $('#epgDays').innerHTML = st.days.map(k => `<button class="btn${k === st.day ? ' primary' : ''}" data-day="${k}">${dayLabel(k)}</button>`).join('');
  const rows = list.map((p, i) => ({ p, i })).filter(x => dayKey(x.p.start) === st.day);
  $('#epgList').innerHTML = rows.map(({ p, i }) => {
    const live = p.start <= now && p.stop > now, past = p.stop <= now, ok = archiveOK(it, p);
    const rc = recCan() && it.xid != null && !past ? recFind(it.url, p.start) : null;
    const recBtn = recCan() && it.xid != null && !past ? `<button class="btn${rc ? ' primary' : ''}" data-rec="${i}">${rc ? (rc.status === 'recording' ? '⏺ Bezig ✔' : '⏺ Gepland ✔') : '⏺ Opnemen'}</button>` : '';
    const act = live ? `<button class="btn primary" data-live="1">● Live</button>${ok || it.arch ? `<button class="btn" data-cu="${i}">⏮ Vanaf begin</button>` : ''}${recBtn}`
      : past ? (ok ? `<button class="btn primary" data-cu="${i}">⏪ Terugkijken</button>` : '<span class="epg-na">niet beschikbaar</span>') : (recBtn || '<span class="epg-na">straks</span>');
    return `<div class="epg-row${live ? ' now' : ''}${past && !ok ? ' gone' : ''}"><span class="epg-t">${hhmm(p.start)}</span>
      <div class="epg-m"><div class="epg-n">${esc(p.title)}</div>${p.desc ? `<div class="epg-d">${esc(p.desc.slice(0, 220))}</div>` : ''}</div><div class="epg-a">${act}</div></div>`;
  }).join('') || '<p class="hint">Niets voor deze dag.</p>';
  const nowRow = $('#epgList .now'); if (nowRow && !keep) nowRow.scrollIntoView({ block: 'center' });
}
$('#epgView').addEventListener('click', e => {
  const st = epgState; if (!st) return;
  const d = e.target.closest('[data-day]'); if (d) { st.day = d.dataset.day; renderEpg(); return; }
  const rb = e.target.closest('[data-rec]'); if (rb) { epgRecToggle(+rb.dataset.rec); return; }
  if (e.target.closest('[data-live]')) { $('#epgView').hidden = true; if (!$('#player').hidden) stopPlayback(false); playAuto(st.it.url, st.it.title, st.it); return; }
  const c = e.target.closest('[data-cu]'); if (!c) return;
  const p = st.list[+c.dataset.cu]; if (!p) return;
  const it = { ...st.it, kind: 'catchup', uid: 'cu' + hashStr(st.it.url + p.start), title: `${st.it.title} — ${p.title}` };
  $('#epgView').hidden = true;
  playAuto(catchupUrl(st.it, p), it.title, it);
});
async function epgRecToggle(i) {
  const st = epgState; if (!st) return; const p = st.list[i]; if (!p) return;
  try {
    const have = recFind(st.it.url, p.start);
    if (have) { if (have.status === 'recording') { await recStopItem(have.id); toast('Opname gestopt en bewaard', 2500); } else { await recCancel(have.id); toast('Opname geannuleerd', 2200); } }
    else { await recPlan(st.it, p); toast(p.start <= Date.now() / 1000 ? '⏺ Opname gestart: ' + p.title : `⏺ Opname gepland: ${p.title} (${dayLabel(dayKey(p.start))} ${hhmm(p.start)})`, 3500); }
  } catch (e) { toast('Opnemen mislukt: ' + ((e && e.message) || e), 5000); }
  await recLoad();
  if (epgState === st) { renderEpg(true); const nb = $('#epgList [data-rec="' + i + '"]'); if (nb) nb.focus({ preventScroll: true }); }
}
$('#pEpg').onclick = () => { if (playCtx && playCtx.it && playCtx.it.xid != null) openEpg(playCtx.it); };

// ---------- Casten naar Chromecast / Google TV (Android-app) ----------
let castOK = false, castState = { connected: false }, castCtx = null, castLastSave = 0, castErr = '', castDevice = null, castPending = null, castDevs = [];
const castPlug = () => !ENV.ios && window.Capacitor && (castPlug._p || (castPlug._p = (window.Capacitor.Plugins || {}).KdCast || (window.Capacitor.registerPlugin && window.Capacitor.registerPlugin('KdCast'))));
const castDiag = () => { try { const h = window.Capacitor && window.Capacitor.PluginHeaders; return ' [plugins in app: ' + (h ? h.map(x => x.name).join(', ') : 'onbekend') + ']'; } catch { return ''; } };
/** Windows-app: eigen Cast-client (electron/cast.js) — apparaten zoeken zelf, geen koppelcode nodig. */
const castWin = () => (ENV.electron && window.kdNative && window.kdNative.castDevices ? window.kdNative : null);
const castType = url => isHls(url) ? 'application/x-mpegURL' : ({ mkv: 'video/x-matroska', webm: 'video/webm', ts: 'video/mp2t', m3u8: 'application/x-mpegURL' })[(url.split('?')[0].match(/\.(\w{2,4})$/) || [])[1]] || 'video/mp4';
let castProbeP = null;
/** Android: Cast-onderdeel aanzetten. Mislukt het, dan weten we waarom (castErr) en blijft de knop zichtbaar met uitleg. */
function castProbe(force) {
  if (castOK) return Promise.resolve(true);
  if (castProbeP && !force) return castProbeP;
  const p = castPlug();
  if (!p) { castErr = 'Capacitor niet gevonden (draai je de app of de browser?)' + castDiag(); return Promise.resolve(false); }
  return castProbeP = (async () => {
    try {
      if (!castProbe.l) { castProbe.l = 1; Promise.resolve(p.addListener('castState', onCastState)).catch(() => {}); }
      const r = await p.init();
      if (r && r.available) { castOK = true; castErr = ''; return true; }
      castErr = (r && r.error) || 'Google Play-services met Cast zijn niet beschikbaar';
    } catch (e) { castErr = ((e && (e.message || e.code)) || 'onbekende fout') + castDiag(); castProbe.l = 0; }
    castProbeP = null; return false;
  })();
}
async function castInit() {
  const w = castWin();
  if (w) { castOK = true; document.body.classList.add('can-cast'); w.onCastState(onCastState); return; }
  if (!ENV.cap || ENV.ios || ENV.tvUA || isTV()) return;   // iOS: AirPlay zit in de videospeler zelf. Op de tv zelf geen cast-afzender: de tv is de ontvanger (cast vanaf je telefoon of pc)
  document.body.classList.add('can-cast');   // de 📺-knop is altijd te zien in de Android-app (telefoon én tv); bij een probleem staat de reden in het bericht
  castProbe();
}
async function castPlay(url, title, it, eps, cur) {
  if (!castOK && !(await castProbe(true))) return toast('Casten niet beschikbaar: ' + castErr, 6000);
  if (!$('#player').hidden) stopPlayback();
  noteWatched(it);
  const live = !!(it && it.kind === 'live');
  castCtx = { url, title, it, eps, cur: cur || url, done: false };
  const payload = { url, title, poster: (it && it.poster) || '', live, position: live ? 0 : Math.round(getPos(url) * 1000), contentType: castType(url) };
  const w = castWin();
  if (w) return castWinGo(payload, castState.connected ? castDevice : null);
  const p = castPlug();
  p.start(payload)
    .then(() => { if (!castState.connected) toast('Kies je tv in de lijst…', 3000); else toast('Cast gestart op ' + (castState.name || 'tv'), 2500); })
    .catch(e => toast('Casten mislukt' + (e && e.message ? ': ' + e.message : ''), 3500));
}
/** Windows: kies (indien nodig) een apparaat en start. */
function castWinGo(payload, dev) {
  if (!dev) return castPick(payload);
  castPending = null;
  toast('Verbinden met ' + dev.name + '…', 2500);
  return castWin().castStart({ ...payload, host: dev.host, port: dev.port, name: dev.name }).then(r => {
    if (r && r.ok) toast('Cast gestart op ' + dev.name, 2500);
    else { toast('Casten mislukt: ' + ((r && r.msg) || 'onbekende fout'), 5000); if (!castState.connected) castCtx = null; }
  });
}
async function castPick(payload) {
  const m = $('#castPick'), list = $('#castPickList'), msg = $('#castPickMsg');
  castPending = payload; m.hidden = false; list.innerHTML = ''; msg.textContent = 'Apparaten zoeken…';
  const devs = await castWin().castDevices().catch(() => []);
  if (m.hidden) return;
  castDevs = devs;
  msg.textContent = devs.length ? '' : 'Geen Chromecast / Google TV gevonden. Staan deze pc en de tv op hetzelfde netwerk? Controleer ook of de Windows-firewall de app toestaat in het privénetwerk.';
  list.innerHTML = devs.map((d, i) => `<button class="btn cast-dev" data-ci="${i}">📺 ${esc(d.name)}${d.model ? ` <small>${esc(d.model)}</small>` : ''}</button>`).join('');
}
$('#castPickList').addEventListener('click', e => {
  const b = e.target.closest('[data-ci]'); if (!b) return;
  const d = castDevs[+b.dataset.ci]; if (!d || !castPending) return;
  castDevice = d; $('#castPick').hidden = true; castWinGo(castPending, d);
});
$('#castRescan').onclick = () => { if (castPending) castPick(castPending); };
function onCastState(st) {
  castState = st || { connected: false };
  const bar = $('#castBar');
  const show = castState.connected && castCtx;
  bar.hidden = !show;
  if (!show) { if (!castState.connected) castCtx = null; return; }
  $('#castName').textContent = '📺 ' + (castState.name || 'tv');
  $('#castTitle').textContent = castCtx.title || '';
  $('#castTime').textContent = castState.dur > 0 ? fmtT(castState.pos / 1000) + ' / ' + fmtT(castState.dur / 1000) : (castState.state === 'buffering' ? '…' : '');
  $('#castToggle').textContent = castState.state === 'playing' ? '⏸' : '▶';
  const same = castState.url && castState.url === castCtx.url;
  if (same && !(castCtx.it && castCtx.it.kind === 'live') && castState.state !== 'idle') {
    const n = Date.now(); if (n - castLastSave > 10000 && castState.pos > 0) { castLastSave = n; savePos(castCtx.url, castState.pos / 1000, castState.dur / 1000); }
  }
  if (same && castState.finished && !castCtx.done) {
    castCtx.done = true; clearPos(castCtx.url);
    const eps = castCtx.eps; const i = eps ? eps.findIndex(e => e.url === castCtx.cur) : -1;
    if (i >= 0 && eps[i + 1]) { const nx = eps[i + 1]; castPlay(nx.url, `${castCtx.it.title} — ${nx.title}`, castCtx.it, eps, nx.url); }
  }
}
const castCtl = (action, ms) => { const w = castWin(); if (w) { w.castControl({ action, ms: ms || 0 }); return; } const p = castPlug(); if (p) p.control({ action, ms: ms || 0 }).catch(() => {}); };
document.addEventListener('click', e => {
  const b = e.target.closest('[data-cast]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const url = b.dataset.cast, m = dlMeta.get(url);
  if (m) castPlay(url, m.title, m.it, m.eps, url);
}, true);

/** Live tv (en terugkijken) speelt altijd in de webspeler: alleen daar zit de programmagids/terugkijkknop in de speler. */
const liveInWeb = it => !!it && (it.kind === 'live' || it.kind === 'catchup');
/** Kan er een externe/ingebouwde mpv gestart worden? (Android: plugin; Windows: Electron-brug) */
const extReady = () => ENV.cap ? !!extPlugin() : !!(ENV.electron && window.kdNative && window.kdNative.openPlayer);
function playAuto(url, title, it, eps, cur, zap, fromStart) {
  noteWatched(it);
  if ((ENV.cap || ENV.electron) && it && (it.kind === 'live' || it.kind === 'catchup') && state.settings.liveEngine === 'ext' && extReady()) { openExternal(url, title, it ? { it, eps, cur: cur || url, zap } : null, fromStart); return; }
  if (state.settings.ext.always && !liveInWeb(it)) openExternal(url, title, it ? { it, eps, cur: cur || url, zap } : null, fromStart); else play(url, title, it, eps, cur, zap, fromStart);
}

/** Lijst met afleveringen voor de knoppen "vorige/volgende" en de afleveringenlijst in de speler. */
function epExtras(ctx, url) {
  if (!ctx || !ctx.eps || ctx.eps.length < 2 || !ctx.it || ctx.it.kind === 'live' || ctx.it.kind === 'catchup') return {};
  const idx = ctx.eps.findIndex(e => e.url === url); if (idx < 0) return {};
  return { epIndex: idx, epLabels: JSON.stringify(ctx.eps.map(e => ((fmtEp(e) ? fmtEp(e) + '  ' : '') + (e.title || '')).trim())) };
}
/** Extra gegevens voor de ingebouwde mpv: intro-knop (series), zenderlijst + gids (live), buffer en terugkijk-formaat. */
/** IMDb-nummer van een serie (via TVmaze), nodig om introtijden op te zoeken bij TheIntroDB. */
async function imdbFor(it) {
  const k = 'imdb|' + cleanTitle(it.title).toLowerCase();
  let id = LS.get(k, null);
  if (id !== null) return id;
  try {
    const j = await http('https://api.tvmaze.com/singlesearch/shows?q=' + encodeURIComponent(cleanTitle(it.title)), { type: 'json', timeout: 3000 });
    id = (j && j.externals && j.externals.imdb) || '';
    LS.set(k, id);
  } catch (e) { id = ''; }
  return id;
}
/** Per aflevering in de wachtrij: url → "seizoen:aflevering". */
function introMap(list, imdb) {
  const m = {};
  for (const x of list) { const d = dlMeta.get(x.url); if (d && d.season != null && d.ep != null) m[dlExt(x.url)] = d.season + ':' + d.ep; }
  return JSON.stringify({ imdb, eps: m });
}

function embedExtras(ctx, live, first) {
  const ex = { ...lookExtras(), noSub: !!(ctx && ctx.it && dutchOnlyItem(ctx.it)), tsMB: tsMB(), catchupExt: state.settings.catchupExt || 'm3u8', recPre: recMin('recPre'), recPost: recMin('recPost') }, it = ctx && ctx.it;
  if (!it) return ex;
  if (it.kind === 'series' && !live) { ex.introSecs = introSecs(); ex.introEnd = LS.get(introKey(it), 0) || 0; }   // bij élke aflevering (was: alleen de eerste van de wachtrij)
  if (!first) return ex;
  if (it.kind === 'live') {
    let z = ctx.zap && ctx.zap.length > 1 ? ctx.zap : [it], idx = Math.max(0, z.indexOf(it));
    if (z.length > 1500) { const st = Math.max(0, Math.min(idx - 750, z.length - 1500)); z = z.slice(st, st + 1500); idx -= st; }
    const prov = [], pi = new Map();
    const ch = z.map(c => {
      let p = -1;
      if (c.subRef && c.xid != null && c.subRef.server) {
        if (!pi.has(c.subRef.id)) { pi.set(c.subRef.id, prov.length); prov.push({ base: String(c.subRef.server).trim().replace(/\/+$/, ''), user: c.subRef.user, pass: c.subRef.pass }); }
        p = pi.get(c.subRef.id);
      }
      return { t: c.title, u: c.url, x: p >= 0 ? c.xid : -1, p, a: c.arch ? (c.archDays || 30) : 0 };
    });
    ex.zapData = { prov, ch }; ex.zapIndex = idx; ex.zapList = z;
    const fk = new Set(favList.map(histKey));
    ex.favIdx = z.map((c, i) => fk.has(histKey(c)) ? i : -1).filter(i => i >= 0).join(',');
  }
  return ex;
}

/** Wachtrij voor een externe speler: gekozen aflevering + alle volgende (zodat de speler zelf doorgaat). */
function extQueue(url, title, ctx) {
  if (ctx && ctx.zap && ctx.zap.length > 1) { // zenders: huidige eerst, daarna de rest van de groep (volgende/vorige in de speler = zappen)
    const i = Math.max(0, ctx.zap.indexOf(ctx.it));
    const q = ctx.zap.slice(i).concat(ctx.zap.slice(0, i)).slice(0, 300).map(c => ({ url: c.url, title: c.title }));
    q.live = true; return q;
  }
  if (ctx && ctx.eps && ctx.eps.length) {
    const i = ctx.eps.findIndex(e => e.url === ctx.cur);
    if (i >= 0) return ctx.eps.slice(i, i + 300).map(e => ({ url: e.url, title: `${ctx.it.title} — ${e.title}` }));
  }
  return [{ url, title }];
}

const winRuns = {};
let forceEmbed = false;     // eenmalig: start nu de ingebouwde mpv (vangnet als de losse app niet wil)
async function openExternal(url, title = '', ctx = null, fromStart = false) {
  const m = extMode(), list = extQueue(url, title, ctx);
  if (ctx && ctx.it) { noteStart(ctx.it, ctx.eps, list[0].url); refreshHist(); }
  // ondertitel (NL, anders EN) voor de eerste titel, via OpenSubtitles; mag het starten niet te lang ophouden
  let subUrl = '', subLang = '', subText = '', subLater = null;
  const wantSub = !!(ctx && ctx.it && !list.live && ctx.it.kind !== 'live' && ctx.it.kind !== 'catchup' && osKeyVal() && !dutchOnlyItem(ctx.it) && (m === 'android' || m === 'windows'));
  const subSe = wantSub ? epInfo(ctx.eps, list[0].url) : null;
  const subJob = () => osGet(ctx.it, subSe, 'srt', list[0].url).then(async r => {
    if (!r) return null;
    if (!r.text && r.link) { try { const rr = await withTimeout(fetch(px(r.link), { cache: 'no-store' }), 8000); if (rr.ok) r = { ...r, text: await rr.text() }; } catch {} }
    return r;
  });
  const mpvWin = m === 'windows' && window.kdNative && /^mpv/i.test(String(state.settings.ext.winPath || '').split(/[\\/]/).pop());
  if (wantSub && mpvWin) {
    // Windows-mpv: meteen starten; de ondertitel wordt op de achtergrond gezocht en door mpv zelf toegevoegd als de stream geen Nederlands spoor heeft
    subLater = 'w' + Date.now();
  } else if (wantSub) {
    // Android / andere spelers: de ondertitel moet bij het starten mee; wacht hooguit kort (vooraf opgehaald = direct klaar)
    toast('Ondertitels zoeken…', 1500);
    try { const r = await Promise.race([subJob(), new Promise(res => setTimeout(() => res(null), 3500))]); if (r && (r.link || r.text)) { subUrl = r.link || ''; subText = r.text || ''; subLang = r.lang || ''; } }
    catch (e) { osError(e); }
  }
  if (m === 'ios') {        // VLC/Infuse via hun URL-schema (installeer ze uit de App Store)
    const u = encodeURIComponent(dlExt(list[0].url));
    toast(`Openen in ${extName()}… (staat die niet op je toestel? Installeer hem uit de App Store)`, 4000);
    location.href = state.settings.ext.iosApp === 'infuse' ? `infuse://x-callback-url/play?url=${u}` : `vlc-x-callback://x-callback-url/stream?url=${u}`;
    return;
  }
  if (m === 'android' && ENV.cap) {
    await refreshDevInfo();
    const pkg = forceNova ? 'app.mpvnova.player' : forceEmbed ? MPV_EMBED : androidPkg(), plug = extPlugin();
    forceNova = false;
    forceEmbed = false;
    if (!plug) return toast('Externe speler niet beschikbaar in deze versie');
    if (pkg !== MPV_EMBED) toast('Openen in ' + extName() + '…', 1800);
    try {
      // Spelers die een afspeellijst begrijpen (MX Player) krijgen alles in één keer; bij de rest
      // start Kino-X de volgende aflevering zodra de speler meldt dat de vorige uit is.
      for (let i = 0; i < list.length;) {
        const live = list.live || (ctx && ctx.it && ctx.it.kind === 'live');
        const start = live || (fromStart && i === 0) ? 0 : getPos(list[i].url);
        const ex = pkg === MPV_EMBED ? embedExtras(ctx, !!live, i === 0) : {};
        if (pkg === MPV_EMBED && !live) Object.assign(ex, epExtras(ctx, list[i].url));
        if (pkg === MPV_EMBED && !live && ctx && ctx.it && ctx.it.kind === 'series') {
          const imdb = await imdbFor(ctx.it);
          if (imdb) ex.introMap = introMap(list.slice(i), imdb);
        }
        const { zapList: _zl, ...exSend } = ex;
        // terugkijken uit het menu: net als de terugkijkknop in de speler eerst .ts proberen en .m3u8 als vangnet (veel providers starten .m3u8 niet)
        let openUrl = dlExt(list[i].url), cuExtra = {};
        if (pkg === MPV_EMBED && ctx && ctx.it && ctx.it.kind === 'catchup' && /\.(m3u8|ts)(\?|$)/i.test(openUrl)) {
          cuExtra = { catchup: true, urlAlt: openUrl.replace(/\.(m3u8|ts)(\?|$)/i, '.m3u8$2') };
          openUrl = openUrl.replace(/\.(m3u8|ts)(\?|$)/i, '.ts$2');
        }
        const r = await plug.open({ ...exSend, ...cuExtra, url: openUrl, title: list[i].title, package: pkg, live: !!live, urls: list.slice(i).map(x => dlExt(x.url)), titles: list.slice(i).map(x => x.title), position: Math.round(start * 1000), subUrl: i === 0 ? subUrl : '', subText: i === 0 ? subText : '', subLang: i === 0 ? subLang : '' });
        if (pkg === MPV_EMBED && r.error) {
          // ingebouwde mpv start niet (motor) → losse mpv-app als die er is; stream gaat niet open → webspeler proberen
          if (r.engine) LS.set('mpvEmbedFail', LS.get('mpvEmbedFail', 0) + 1);
          if (r.engine && onTV()) { toast('Ingebouwde mpv start niet — MPVNova als terugval', 4000); forceNova = true; return openExternal(url, title, ctx, fromStart); }
                    if (!r.engine && live) { toast('Zender niet te openen in mpv: ' + r.error, 5000); break; }   // geen heen-en-weer met de webspeler
          toast(`Ingebouwde mpv: ${r.error} — verder in de webspeler`, 5000);
          play(list[i].url, list[i].title, ctx && ctx.it, ctx && ctx.eps, ctx && (ctx.cur || list[i].url), ctx && ctx.zap, fromStart);
          return;
        }
        if (pkg === MPV_EMBED && LS.get('mpvEmbedFail', 0)) LS.set('mpvEmbedFail', 0);
        if (pkg === MPV_EMBED) {
          if (r.introEnd > 0 && ctx && ctx.it && ctx.it.kind === 'series') introLearn(introKey(ctx.it), r.introEnd);   // intro-einde leren voor deze serie
          if (r.favChanges && ex.zapList) for (const m of String(r.favChanges).split(',')) {
            const c = ex.zapList[+m.slice(1)];
            if (m && c && favHas(c) !== (m[0] === '+')) toggleFav(c);
          }
          if (r.zapIndex >= 0 && ex.zapList && ex.zapList[r.zapIndex] && ex.zapList[r.zapIndex] !== (ctx && ctx.it)) noteWatched(ex.zapList[r.zapIndex]);   // laatst bekeken zender
        }
        // onthoud waar je gestopt bent (bij een afspeellijst in de speler zelf weten we niet welk item het was)
        if (!live && (!r.playlist || list.length === 1) && r.position > 0) { if (r.completed) markDone(list[i].url, r.duration > 0 ? r.duration / 1000 : 0); else savePos(list[i].url, r.position / 1000, r.duration > 0 ? r.duration / 1000 : 0); }
        if (pkg === MPV_EMBED && r.nav === 'stop') break;     // aftelling geannuleerd: niet zelf doorgaan met de volgende aflevering
        // in de speler gekozen: vorige / volgende / andere aflevering → die aflevering starten
        if (pkg === MPV_EMBED && r.nav && ctx && ctx.eps && ctx.eps[r.navTo] && ctx.it) {
          const t = ctx.eps[r.navTo];
          return openExternal(t.url, `${ctx.it.title} — ${t.title}`, { ...ctx, cur: t.url }, false);
        }
        if (list.length < 2 || r.playlist || list.live) break;                 // speler regelt het zelf / geen serie
        if (r.completed) { i++; if (i < list.length) { toast('Volgende: ' + list[i].title, 3000); if (ctx && ctx.it) noteStart(ctx.it, ctx.eps, list[i].url); } continue; }
        if (r.known) break;                                        // vroegtijdig gestopt door jou
        if (i + 1 < list.length && confirm('Volgende aflevering afspelen?\n' + list[i + 1].title)) { i++; continue; }
        break;
      }
    } catch (e) {
      const code = (e && e.code) || '';
      if (pkg === MPV_EMBED && code === 'NO_EMBED') {     // oude/kale build zonder libmpv: voortaan de losse app
        if (devInfo) devInfo.mpvEmbedded = false;
        toast('Ingebouwde mpv niet beschikbaar — webspeler', 4000);
        play(url, title, ctx && ctx.it, ctx && ctx.eps, ctx && (ctx.cur || url), ctx && ctx.zap, fromStart);
      } else if (pkg && code === 'NOT_INSTALLED') {
        const where = pkg === 'app.mpvnova.player' ? 'de installatie van MPVNova' : 'de Play Store';
        if (confirm(`${extName()} lijkt niet geïnstalleerd of wil dit adres niet openen.\n(${(e && e.message) || code})\n\nOK = ${where} openen om te installeren.\nAnnuleren = nu afspelen met de webspeler.`)) { if (pkg === 'app.mpvnova.player') getNova(); else plug.openStore({ package: pkg }).catch(() => {}); }
        else play(url, title, ctx && ctx.it, ctx && ctx.eps, ctx && (ctx.cur || url), ctx && ctx.zap, fromStart);
      } else if (pkg && pkg !== MPV_EMBED && state.settings.ext.app === 'auto' && embedOK() && (code === 'OPEN_FAILED' || !code)) {
        // de losse mpv-app wil de stream niet openen of start niet: vangnet = de ingebouwde mpv
        toast(`${extName()} startte niet — verder in de ingebouwde mpv`, 4000);
        forceEmbed = true; return openExternal(url, title, ctx, fromStart);
      } else if (pkg && code === 'OPEN_FAILED') {
        // speler is er wel, maar wil dit adres niet via een gericht verzoek: laat Android een speler kiezen
        toast(`${extName()} wil deze stream niet direct openen — kies een speler\n(${(e && e.message) || code})`, 7000);
        plug.open({ url: list[0].url, title: list[0].title, package: '' }).catch(e2 => toast('Kon geen speler openen' + (e2 && e2.message ? ': ' + e2.message : ''), 7000));
      } else toast('Kon externe speler niet openen' + (e && e.message ? ': ' + e.message : ''), 4000);
    }
    refreshHist(); if (epCtx) epCtx.refresh();      // positie/gezien bijwerken na terugkomst uit de speler
    return;
  }
  if (m === 'android') { // browser op Android: intent-link
    const u = new URL(url), pkg = androidPkg();
    location.href = `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(':', '')};type=video/*;` +
      (pkg ? `package=${pkg};` : '') + `S.title=${encodeURIComponent(title)};end`;
    return;
  }
  if (m === 'windows' && window.kdNative) {
    let path = state.settings.ext.winPath;
    if (!path) {
      const found = await window.kdNative.detectPlayers().catch(() => []);
      if (found.length) { path = state.settings.ext.winPath = found[0].path; saveSettings(); }
    }
    if (!path) { toast('Kies eerst een externe speler bij ⚙ Instellingen'); renderSettings(); $('#settings').hidden = false; return; }
    const token = subLater || ('w' + Date.now()); winRuns[token] = { ctx, list };
    if (subLater) subJob().then(r => { if (r && r.text) window.kdNative.subReady({ token, text: r.text, lang: r.lang || '' }); }).catch(osError);
    const r = await window.kdNative.openPlayer({ ...lookExtras(), token, path, args: state.settings.ext.winArgs, url: dlExt(url), title, playlist: list.map(x => ({ ...x, url: dlExt(x.url) })), subUrl, subText, subLang, subLater: !!subLater, noSub: !!(ctx && ctx.it && dutchOnlyItem(ctx.it)), intro: (ctx && ctx.it && ctx.it.kind === 'series' && !list.live) ? { secs: introSecs(), end: LS.get(introKey(ctx.it), 0) || 0 } : null, tsMB: tsMB(), fromStart: !!fromStart, embed: true, live: !!(list.live || (ctx && ctx.it && ctx.it.kind === 'live')) }).catch(e => ({ ok: false, msg: e.message }));
    if (r.ok && r.path && r.path !== state.settings.ext.winPath) { state.settings.ext.winPath = r.path; saveSettings(); }
    if (!r.ok) toast('Openen mislukt: ' + (r.msg || 'onbekende fout'), 4000);
    else if (r.embedded) toast('mpv speelt af in Kino-X — Esc = terug, F = volledig scherm', 3500);
    else toast('Geopend in ' + extName() + (list.length > 1 ? (list.live ? ' — volgende zender: toets “volgende” in de speler' : ' — volgende afleveringen spelen automatisch') : ''));
    return;
  }
  // Browser op de computer: playlistbestand downloaden, opent in je standaard mediaspeler (bijv. VLC)
  const blob = new Blob(['#EXTM3U\n' + list.map(x => `#EXTINF:-1,${x.title}\n${x.url}\n`).join('')], { type: 'audio/x-mpegurl' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = (title || 'stream').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80) + '.m3u'; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  toast('Playlist gedownload — open hem met VLC of je standaardspeler', 4000);
}

function clearSubTracks(v) {
  v.querySelectorAll('track').forEach(t => { try { if (String(t.src).startsWith('blob:')) URL.revokeObjectURL(t.src); } catch {} t.remove(); });
  try { [...v.textTracks].forEach(t => { t.mode = 'disabled'; }); } catch {}
  v.textTracks.onaddtrack = null;
}
function stopPlayback(hide = true) {
  const v = $('#video');
  introOff(); if (hide) recStop();
  osSub = null; updateSubUI();
  clearSubTracks(v);
  if (hide) flushPos();
  clearPlayTimers();
  if (hide) clearUp();
  if (hls) { try { hls.destroy(); } catch {} hls = null; }
  v.onerror = null; v.pause(); v.removeAttribute('src'); v.load();
  if (hide) {
    playTok++; clearTimeout(zapT); v.onwaiting = v.onplaying = null; setBusy(false);
    $('#player').hidden = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    try { screen.orientation && screen.orientation.unlock && screen.orientation.unlock(); } catch {}
    $('#pList').hidden = true; returnFocus('player');
    refreshHist(); if (epCtx) epCtx.refresh();
  }
}
function poke() { const p = $('#player'); p.classList.remove('idle'); clearTimeout(idleT); idleT = setTimeout(() => p.classList.add('idle'), 3000); }
['mousemove', 'touchstart', 'keydown'].forEach(ev => $('#player').addEventListener(ev, poke));
$('#pClose').onclick = () => stopPlayback();
$('#pSubM').onclick = () => osNudge(-0.5); $('#pSubP').onclick = () => osNudge(0.5); $('#pSubN').onclick = () => osNext();
$('#pCast').onclick = () => { if (playCtx && playCtx.cur) castPlay(playCtx.cur, $('#pTitle').textContent, playCtx.it, playCtx.eps, playCtx.cur); };
$('#castToggle').onclick = () => castCtl('toggle');
$('#castBack').onclick = () => castCtl('seekBy', -30000);
$('#castFwd').onclick = () => castCtl('seekBy', 30000);
$('#castStop').onclick = () => { castCtl('stop'); castCtl('disconnect'); };
$('#castDev').onclick = () => {
  if (!castCtx) return;
  const payload = { url: castCtx.url, title: castCtx.title, poster: (castCtx.it && castCtx.it.poster) || '', live: !!(castCtx.it && castCtx.it.kind === 'live'), position: Math.round(castState.pos || 0), contentType: castType(castCtx.url) };
  if (castWin()) { castPick(payload); return; }
  const p = castPlug(); if (p) p.start({ ...payload, choose: true }).catch(() => {});
};

// ---------- Zappen (live TV) ----------
function zapTo(d, toIndex) {
  const z = playCtx && playCtx.zap; if (!z) return false;
  let n = toIndex != null ? toIndex : z.indexOf(playCtx.it);
  if (toIndex == null) {
    if (n < 0) n = d > 0 ? -1 : 0;
    n = (n + d + z.length) % z.length;
  }
  const c = z[n]; if (!c || c === playCtx.it) return false;
  // snel doorzappen (▲▲▲): titel direct tonen, pas na korte rust echt starten — voorkomt dat de tv-webview onder streamstarts bezwijkt
  clearTimeout(zapT); clearPlayTimers(); playTok++;
  playCtx.it = c; $('#pTitle').textContent = `${n + 1} · ${c.title}`; $('#pMsg').hidden = true; setBusy(true, 'Zender laden…'); poke();
  zapT = setTimeout(() => play(c.url, c.title, c, null, null, z), toIndex != null ? 60 : 350);
  return true;
}
function openZapList() {
  const z = playCtx && playCtx.zap, pit = playCtx && playCtx.it, epg = !!(pit && (pit.kind === 'live' || pit.kind === 'catchup') && pit.xid != null);
  if (!z && !epg) return;
  const box = $('#pList');
  box.innerHTML = '<div class="pl-head">Zenders</div>' + (epg ? '<button class="zi epg" data-epg="1"><span class="zn">📅</span><span class="zt">Programmagids / terugkijken</span></button>' : '') + (z || []).map((c, i) =>
    `<button class="zi${c === playCtx.it ? ' cur' : ''}" data-i="${i}"><span class="zn">${i + 1}</span>${c.poster ? `<img loading="lazy" decoding="async" src="${esc(thumbURL(c.poster, 100, 0.625))}" data-full="${esc(c.poster)}" alt="">` : ''}<span class="zt">${esc(c.title)}</span></button>`).join('');
  box.hidden = false; poke();
  const cur = $('.cur', box) || $('.zi', box);
  if (cur) { cur.focus({ preventScroll: true }); cur.scrollIntoView({ block: 'center' }); }
}
function closeZapList(refocus = true) { $('#pList').hidden = true; if (refocus && isTV()) $('#player').focus(); }
$('#pList').addEventListener('click', e => {
  const b = e.target.closest('.zi'); if (!b) return;
  if (b.dataset.epg) { closeZapList(false); if (playCtx && playCtx.it) openEpg(playCtx.it); return; }
  closeZapList(); zapTo(0, +b.dataset.i);
});
$('#pPrev').onclick = () => zapTo(-1);
$('#pNext').onclick = () => zapTo(1);
$('#pChan').onclick = () => ($('#pList').hidden ? openZapList() : closeZapList(false));
let digitBuf = '', digitT = null;
function zapDigit(dg) {
  digitBuf = (digitBuf + dg).slice(-3);
  const z = playCtx.zap; const z$ = $('#pNum'); z$.textContent = digitBuf; z$.hidden = false;
  clearTimeout(digitT);
  digitT = setTimeout(() => { z$.hidden = true; const n = +digitBuf - 1; digitBuf = ''; if (n >= 0 && n < z.length) zapTo(0, n); }, 1400);
}
// Lang indrukken van OK (of Menu) op een zender op tv = programmagids/terugkijken
let okT = null, okLong = false;
document.addEventListener('keydown', e => {
  if (!isTV() || (e.key !== 'Enter' && e.key !== 'ContextMenu' && e.key !== 'Menu')) return;
  const a = document.activeElement, c = a && a.closest && a.closest('.card[data-uid]'); if (!c || !$('#player').hidden) return;
  const it = itemIndex.get(c.dataset.uid); if (!it || it.kind !== 'live' || it.xid == null) return;
  if (e.key !== 'Enter') { openEpg(it); e.preventDefault(); return; }
  if (e.repeat) return;
  okLong = false; clearTimeout(okT); okT = setTimeout(() => { okLong = true; openEpg(it); }, 650);
}, true);
document.addEventListener('keyup', e => { if (e.key === 'Enter') clearTimeout(okT); }, true);
document.addEventListener('click', e => { if (okLong) { okLong = false; e.stopPropagation(); e.preventDefault(); } }, true);
// Voortgangsbalk + pauze-indicator (TV-modus heeft geen native bediening)
{
  const v = $('#video');
  const fmt = t => { t = Math.max(0, Math.floor(t)); const h = Math.floor(t / 3600), m = Math.floor(t % 3600 / 60), s = t % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0'); };
  const upd = () => {
    const live = !isFinite(v.duration) || !v.duration;
    $('#pBar').hidden = live || !isTV();
    if (live) return;
    $('#pFill').style.width = (v.currentTime / v.duration * 100) + '%';
    $('#pTime').textContent = fmt(v.currentTime) + ' / ' + fmt(v.duration);
  };
  v.addEventListener('timeupdate', upd); v.addEventListener('durationchange', upd);
  v.addEventListener('pause', () => { $('#pState').hidden = !isTV() || v.ended; poke(); });
  v.addEventListener('play', () => { $('#pState').hidden = true; });
  v.addEventListener('playing', () => { $('#pState').hidden = true; });
}
/** Afstandsbediening/toetsenbord in de speler. Geeft true terug als de toets is afgehandeld. */
function playerKey(e, tv) {
  if (!$('#pList').hidden) return false;                 // zenderlijst heeft de focus
  const v = $('#video'), z = playCtx && playCtx.zap;
  // foutmelding met knoppen in beeld: links/rechts wisselt tussen de knoppen, OK activeert de knop (anders opende OK de zenderlijst)
  const pm = $('#pMsg');
  if (!pm.hidden && pm.querySelector('button')) {
    const bs = [...pm.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
    if (e.key === 'Enter' || e.key === ' ') { if (i >= 0) return false; bs[0].focus(); e.preventDefault(); return true; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { bs[(Math.max(0, i) + (e.key === 'ArrowRight' ? 1 : bs.length - 1)) % bs.length].focus(); e.preventDefault(); return true; }
  }
  if (!$('#pIntro').hidden && (e.key === 'i' || e.key === 'I' || (tv && (e.key === 'Enter' || e.key === ' ')))) { introPress(); e.preventDefault(); return true; }   // "Intro overslaan": i of (tv) OK
  if (!$('#pUp').hidden && (e.key === 'Enter' || e.key === ' ' || e.key === 'MediaTrackNext')) { playNextNow(); e.preventDefault(); return true; }   // "Volgende aflevering": OK = nu
  if (z && /^\d$/.test(e.key)) { zapDigit(e.key); e.preventDefault(); return true; }
  const liveEpg = !z && playCtx && playCtx.it && playCtx.it.kind === 'live' && playCtx.it.xid != null;   // enkele zender met gids: OK opent het menu met 📅
  const seek = d => { if (isFinite(v.duration)) v.currentTime = Math.max(0, Math.min(v.duration, v.currentTime + d)); };
  switch (e.key) {
    case 'ChannelUp': case 'PageUp': case 'MediaTrackNext': if (z) zapTo(1); else if (e.key === 'MediaTrackNext') playAdjacent(1); else return false; break;
    case 'ChannelDown': case 'PageDown': case 'MediaTrackPrevious': if (z) zapTo(-1); else if (e.key === 'MediaTrackPrevious') playAdjacent(-1); else return false; break;
    case 'g': case 'G': case 'Guide': case 'Info': case 'ColorF2Yellow': case 'ContextMenu': case 'Menu': if (playCtx && playCtx.it && playCtx.it.xid != null) openEpg(playCtx.it); else return false; break;
    case 'MediaPlayPause': v.paused ? v.play().catch(() => {}) : v.pause(); break;
    case 'MediaPlay': v.play().catch(() => {}); break;
    case 'MediaPause': v.pause(); break;
    default:
      if (!tv) return false;
      switch (e.key) {
        case 'ArrowUp': if (z) zapTo(1); break;
        case 'ArrowDown': if (z) zapTo(-1); break;
        case 'Enter': case ' ': if (z || liveEpg) openZapList(); else v.paused ? v.play().catch(() => {}) : v.pause(); break;
        case 'ArrowLeft': case 'MediaRewind': if (z) openZapList(); else seek(-10); break;
        case 'ArrowRight': case 'MediaFastForward': if (z) openZapList(); else seek(10); break;
        default: return false;
      }
  }
  poke(); e.preventDefault(); return true;
}
function playAdjacent(d) {
  if (!playCtx || !playCtx.eps) return false;
  const i = playCtx.eps.findIndex(e => e.url === playCtx.cur);
  const n = playCtx.eps[i + d]; if (!n) return false;
  play(n.url, `${playCtx.it.title} — ${n.title}`, playCtx.it, playCtx.eps, n.url);
  return true;
}

// mpv (Windows) meldt na afloop per aflevering waar je was; verwerk dat zoals bij Android
function handleWinExit(d) {
  const run = d && winRuns[d.token]; if (!run) return; delete winRuns[d.token];
  const { ctx, list } = run; let last = null;
  for (const t of d.tracks || []) {
    const x = list.find(y => dlExt(y.url) === t.url || y.url === t.url); if (!x) continue;
    if (t.done) markDone(x.url, t.dur); else savePos(x.url, t.pos, t.dur);
    last = x;
  }
  if (last && ctx && ctx.it) noteStart(ctx.it, ctx.eps, last.url);
  if (d.introEnd > 0 && ctx && ctx.it && ctx.it.kind === 'series') introLearn(introKey(ctx.it), d.introEnd);   // intro-einde leren (Windows)
  refreshHist(); if (epCtx) epCtx.refresh();
}
if (window.kdNative && window.kdNative.onPlayerExit) window.kdNative.onPlayerExit(handleWinExit);
if (window.kdNative && window.kdNative.onNotice) window.kdNative.onNotice(m => toast(m, 7000));
document.addEventListener('visibilitychange', () => { if (!document.hidden) { refreshHist(); if (epCtx) epCtx.refresh(); } });
$('#pUpGo').onclick = () => playNextNow();

// ---------- Instellingen ----------
function renderSettings() {
  $('#setTheme').innerHTML = Object.entries(THEMES).map(([k, v]) => `<option value="${k}" ${state.settings.theme === k ? 'selected' : ''}>${v[0]}</option>`).join('');
  $('#setShrink').checked = state.settings.shrink !== false; $('#setTV').value = state.settings.tvMode; $('#setTVScale').value = String(state.settings.tvScale);
  $('#setOmdb').value = state.settings.omdbKey || ''; $('#setOsKey').value = state.settings.osKey || ''; $('#setSubdlKey').value = state.settings.subdlKey || ''; $('#setSubsourceKey').value = state.settings.subsourceKey || ''; $('#setCatchup').value = state.settings.catchupExt || 'm3u8'; $('#setRecPre').value = String(recMin('recPre')); $('#setRecPost').value = String(recMin('recPost'));
  $('#setLiveEng').value = state.settings.liveEngine || 'auto'; $('#setLiveAutoExt').checked = state.settings.liveAutoExt !== false;
  $('#liveEngRow').hidden = !(ENV.android || ENV.electron);
  for (const o of $('#setLiveEng').options) o.hidden = o.disabled = ENV.electron && (o.value === 'hls' || o.value === 'native');   // Windows kent alleen Automatisch (webspeler) of mpv
  $('#setProxy').value = state.settings.proxy || '';
  const e = state.settings.ext, m = extMode();
  $('#setExtAlways').checked = !!e.always;
  $('#extAndroid').hidden = m !== 'android'; $('#extWin').hidden = m !== 'windows'; $('#extWeb').hidden = m !== 'web';
  $('#setExtApp').innerHTML = ANDROID_PLAYERS.map(([id, n]) => `<option value="${id}" ${e.app === id ? 'selected' : ''}>${esc(n)}</option>`).join('');
  if (ENV.cap && extMode() === 'android') refreshDevInfo().then(d => {
    const el = $('#extStatus'); if (!el || !d) return;
    const ok = v => v ? '✔ geïnstalleerd' : '✘ niet geïnstalleerd';
    el.hidden = false;
    el.textContent = `Dit toestel: ${d.tv ? 'tv' : 'telefoon'} · Kino-X speelt nu af in: ${extName()}${androidPkg() === MPV_EMBED ? ' (niet de losse app)' : ''}`;
  });
  $('#btnNovaDl').onclick = getNova;
  $('#setWinPath').value = e.winPath || ''; $('#setWinArgs').value = e.winArgs || ''; $('#setOsHash').checked = state.settings.osHash !== false; $('#setIntroSecs').value = introSecs(); $('#setTsMB').value = tsMB(); fillLook();
  if (m === 'windows' && window.kdNative) window.kdNative.detectPlayers().then(list => {
    $('#winFound').innerHTML = list.length ? 'Gevonden: ' + list.map(p => `<button class="linkbtn" data-wp="${esc(p.path)}">${esc(p.name)}</button>`).join(' · ') : 'Geen bekende speler gevonden — kies zelf een .exe.';
  }).catch(() => {});
  $('#webOnly').hidden = ENV.native;
  $('#builtinList').innerHTML = BUILTIN.map(b => `<label class="toggle"><input type="checkbox" data-b="${b.id}" ${state.settings.builtin[b.id] ? 'checked' : ''}>
    <span>${esc(b.name)}<small>${esc(b.desc)}</small></span></label>`).join('');
  $('#subList').innerHTML = state.subs.length ? state.subs.map(s => {
    const st = state.subStatus[s.id] || { msg: s.enabled === false ? 'Uitgeschakeld' : '' };
    return `<div class="sub"><div class="grow"><div class="nm">${esc(s.name)} <small style="color:var(--mut)">${s.type === 'xtream' ? 'Xtream' : 'M3U'}</small></div>
      <div class="st ${st.ok === true ? 'ok' : st.ok === false ? 'bad' : ''}">${esc(st.msg || '')}</div></div>
      <button data-s="${s.id}" data-a="toggle">${s.enabled === false ? 'Aan' : 'Uit'}</button>
      <button data-s="${s.id}" data-a="reload">↻</button>
      <button data-s="${s.id}" data-a="del">🗑</button></div>`;
  }).join('') : '<p class="hint">Nog geen abonnementen. Voeg er hieronder een toe — wat werkt verschijnt automatisch bij Films, Series en Live TV.</p>';
  $('#envInfo').textContent = `Modus: ${ENV.ios ? 'iOS-app' : ENV.cap ? (isTV() ? 'Android TV' : 'Android-app') : ENV.electron ? 'Windows-app' : 'Browser/PWA'} · native HLS: ${ENV.nativeHls ? 'ja' : 'nee'} · native HTTP: ${capHttp() ? 'ja' : 'nee'} · hls.js: ${window.Hls && Hls.isSupported() ? 'ja' : 'nee'}${ENV.cap ? ' · live-motor: ' + (LS.get('liveEng', null) || 'nog niet bepaald') : ''}${LS.get('liveDiag', '') ? '\nLaatste live-fout: ' + LS.get('liveDiag', '') : ''}\nVersie 2.3 · build ${window.KD_BUILD || '?'}`;
}

$('#settings').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'setCatchup') { state.settings.catchupExt = t.value; saveSettings(); }
  if (t.id === 'setRecPre') { state.settings.recPre = +t.value; saveSettings(); }
  if (t.id === 'setRecPost') { state.settings.recPost = +t.value; saveSettings(); }
  if (t.id === 'setLiveEng') { state.settings.liveEngine = t.value; LS.set('liveEng', null); saveSettings(); toast('Live-speler: ' + t.options[t.selectedIndex].text, 2500); }
  if (t.id === 'setLiveAutoExt') { state.settings.liveAutoExt = t.checked; saveSettings(); }
  if (t.id === 'setIntroSecs') { state.settings.introSecs = Math.max(10, Math.min(300, +t.value || 85)); saveSettings(); }
  if (t.id === 'setTsMB') { state.settings.tsMB = Math.max(0, Math.min(4096, +t.value || 0)); saveSettings(); }
  if (t.id === 'setOsKey') { state.settings.osKey = t.value.trim(); saveSettings(); }
  if (t.id === 'setSubdlKey') { state.settings.subdlKey = t.value.trim(); saveSettings(); }
  if (t.id === 'setSubsourceKey') { state.settings.subsourceKey = t.value.trim(); saveSettings(); }
  if (t.id === 'setOmdb') { state.settings.omdbKey = t.value.trim(); saveSettings(); omdbMem.clear(); }
  if (t.id === 'setTheme') { state.settings.theme = t.value; saveSettings(); applyTheme(t.value); }
  if (t.id === 'setShrink') { state.settings.shrink = t.checked; saveSettings(); viewKey = ''; render(); }
  if (t.id === 'setTV') { state.settings.tvMode = t.value; LS.set('autoTV', false); autoTV = false; saveSettings(); applyTV(); }
  if (t.id === 'setTVScale') { state.settings.tvScale = +t.value; saveSettings(); setUnit(); }
  if (t.dataset.b) { state.settings.builtin[t.dataset.b] = t.checked; saveSettings(); reloadSoon(); }
  if (t.id === 'setExtAlways') { state.settings.ext.always = t.checked; saveSettings(); }
  if (t.id === 'setExtApp') { state.settings.ext.app = t.value; saveSettings(); renderSettings(); }
  if (t.id === 'setWinPath') { state.settings.ext.winPath = t.value.trim().replace(/^"|"$/g, ''); saveSettings(); }
  if (t.id === 'setWinArgs') { state.settings.ext.winArgs = t.value; saveSettings(); }
  if (t.id === 'setOsHash') { state.settings.osHash = t.checked; saveSettings(); }
  if (t.id === 'setProxy') { state.settings.proxy = t.value.trim(); saveSettings(); reloadSoon(); }
  if (t.name === 'stype') document.querySelectorAll('#subForm [data-for]').forEach(d => (d.hidden = d.dataset.for !== t.value));
});
$('#subList').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const s = state.subs.find(x => x.id === b.dataset.s); if (!s) return;
  if (b.dataset.a === 'del') { if (!confirm(`Abonnement “${s.name}” verwijderen?`)) return; state.subs = state.subs.filter(x => x !== s); state.rows = state.rows.filter(r => r.src !== s.id); }
  if (b.dataset.a === 'toggle') { s.enabled = s.enabled === false; if (s.enabled) loadSub(s); else { state.rows = state.rows.filter(r => r.src !== s.id); delete state.subStatus[s.id]; } }
  if (b.dataset.a === 'reload') loadSub(s);
  saveSubs(); renderSettings(); scheduleRender();
});
$('#subForm').addEventListener('submit', e => {
  e.preventDefault();
  const f = new FormData(e.target), type = f.get('stype');
  const sub = { id: 's' + Date.now().toString(36), type, name: f.get('name').trim(), enabled: true };
  if (type === 'xtream') {
    sub.server = f.get('server').trim(); sub.user = f.get('user').trim(); sub.pass = f.get('pass');
    if (!/^https?:\/\//i.test(sub.server)) sub.server = 'http://' + sub.server;
    if (!sub.user || !sub.pass) return toast('Vul gebruikersnaam en wachtwoord in');
  } else {
    sub.url = f.get('url').trim();
    // Xtream-link geplakt als M3U? Haal de gegevens eruit voor een rijkere weergave.
    const m = sub.url.match(/^(https?:\/\/[^/]+)\/get\.php\?(.*)$/i);
    if (m) { const q = new URLSearchParams(m[2]); if (q.get('username') && q.get('password')) Object.assign(sub, { type: 'xtream', server: m[1], user: q.get('username'), pass: q.get('password') }); }
    if (!sub.url && sub.type === 'm3u') return toast('Vul een M3U-link in');
  }
  state.subs.push(sub); saveSubs(); e.target.reset();
  document.querySelectorAll('#subForm [data-for]').forEach(d => (d.hidden = d.dataset.for !== 'xtream'));
  loadSub(sub); toast('Abonnement toegevoegd — wordt gecontroleerd');
});
$('#settings').addEventListener('click', e => {
  const wp = e.target.closest('[data-wp]');
  if (wp) { state.settings.ext.winPath = wp.dataset.wp; saveSettings(); renderSettings(); }
});
$('#btnExtTest').onclick = () => openExternal('https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8', 'Kino-X testbeeld');
$('#btnRecheck').onclick = () => { archiveCache.clear(); IDB.clear('http'); loadAll(); toast('Index wordt opnieuw geladen'); };
let reloadT; function reloadSoon() { clearTimeout(reloadT); reloadT = setTimeout(loadAll, 600); }

// ---------- Interactie ----------
$('#btnSettings').onclick = () => { rememberFocus('settings'); renderSettings(); $('#settings').hidden = false; if (isTV()) focusFirst($('#settings'), 'input,select'); };
document.addEventListener('click', e => {
  const close = e.target.closest('[data-close]');
  if (close) { closeLayer(close.closest('.modal,.overlay')); return; }
  if (e.target.classList.contains('modal')) { closeLayer(e.target); return; }
  const more = e.target.closest('.more, .rowlink');
  if (more) { openGrid(state.rows.find(r => r.id === more.dataset.row)); return; }
  const c = e.target.closest('[data-uid]');
  if (c && e.target.closest('[data-epgb]')) { const it = itemIndex.get(c.dataset.uid); if (it) openEpg(it); return; }
  if (c) { const it = itemIndex.get(c.dataset.uid); if (it) it.kind === 'live' && it.url ? playAuto(it.url, it.title, it, null, null, zapListFor(c, it)) : openDetail(it); }
});
/** De zenders waar je doorheen kunt zappen: de groep/rij waaruit je deze zender startte. */
function zapListFor(cardEl, it) {
  let list = null;
  if (cardEl.closest('#gridView')) list = gridState.list;
  else { const rowEl = cardEl.closest('.row'); list = rowEl && rowEl._rec ? rowEl._rec.list : null; }
  list = (list || []).filter(i => i.kind === 'live' && i.url && true);
  return list.length > 1 ? list : null;
}
$('#tabs').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.tab === 'yt') { if (window.kxYouTube) window.kxYouTube.open(); return; }
  if (b.dataset.tab === 'radio') { rememberFocus('radioView'); if (window.kxRadio) window.kxRadio.open(); return; }
  state.tab = b.dataset.tab; window.scrollTo(0, 0); render();
});
// Zoekveld met live resultaten: ~250 ms nadat je stopt met typen verschijnen de resultaten (Enter / zoektoets doet het meteen).
// Niet bij elke toetsaanslag: het opnieuw opbouwen van de pagina onder een veld waarin je typt liet op Android de cursor naar het begin
// springen (house → esuoh). Door te wachten tot je even stopt, en daarna de cursor-bewaking (qFixSoon) te draaien, blijft de tekst heel.
const qEl = $('#q');
// Cursor-bewaking: op sommige Android-toestellen zet het toetsenbord de cursor na elke letter terug naar het begin (mama → amam).
// De oude controle keek naar de cursor TIJDENS het input-event, maar op dat moment staat hij al op 0, dus greep hij nooit in.
// Nu: staat de cursor op 0 terwijl er tekst in staat en je hebt zelf niet in het veld getikt, dan gaat hij meteen naar het einde.
let qMoved = false, qHadFocus = false;
const qFix = () => {
  if (document.activeElement !== qEl || qMoved) return;
  const n = qEl.value.length;
  if (n > 0 && qEl.selectionStart === 0 && qEl.selectionEnd === 0) { try { qEl.setSelectionRange(n, n); } catch {} }
};
const qFixSoon = () => { qFix(); requestAnimationFrame(qFix); setTimeout(qFix, 0); setTimeout(qFix, 40); setTimeout(qFix, 120); };
const qSubmit = () => { clearTimeout(qTimer); const v = qEl.value.trim().toLowerCase(); if (v === state.q) return; state.q = v; render(); qFixSoon(); };
qEl.addEventListener('focus', () => { qMoved = false; qHadFocus = false; setTimeout(() => { qHadFocus = true; }, 350); });
qEl.addEventListener('blur', () => { qMoved = false; qHadFocus = false; });
// Alleen als je zelf opnieuw in het (al actieve) veld tikt, mag de cursor midden in de tekst staan
for (const ev of ['touchend', 'mouseup']) qEl.addEventListener(ev, () => { if (qHadFocus && qEl.value.length) { qMoved = qEl.selectionStart > 0; } });
let qTimer = 0;
qEl.addEventListener('input', e => {
  if (qEl.selectionStart > 0) qMoved = false;   // typen met cursor achteraan/midden = normaal
  qFixSoon();
  clearTimeout(qTimer);
  if (!qEl.value.trim()) { qSubmit(); return; }       // leegmaken: lijst meteen terug
  if (e && e.isComposing) return;                       // toetsenbord is nog een woord aan het samenstellen: wacht tot het klaar is
  qTimer = setTimeout(qSubmit, 250);
});
qEl.addEventListener('beforeinput', qFix);
qEl.addEventListener('compositionupdate', qFixSoon);
qEl.addEventListener('compositionend', () => { qFixSoon(); clearTimeout(qTimer); qTimer = setTimeout(qSubmit, 250); });
qEl.addEventListener('keyup', qFix);
qEl.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); qSubmit(); } });
qEl.addEventListener('change', qSubmit);
qEl.addEventListener('search', qSubmit);
document.addEventListener('selectionchange', qFix);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' && e.key !== 'GoBack' && e.key !== 'BrowserBack') return;
  if (!$('#ytPlayer').hidden) { window.kxYouTube.stop(); return; }
  if (!$('#castPick').hidden) { closeLayer($('#castPick')); return; }
  if (!$('#epgView').hidden) { closeLayer($('#epgView')); return; }
  if (!$('#player').hidden) { if (!$('#pList').hidden) return closeZapList(); return stopPlayback(); }
  if (!$('#catPop').hidden) { $('#catPop').hidden = true; $('#btnCats').focus({ preventScroll: true }); return; }
  if (!$('#langPop').hidden) { $('#langPop').hidden = true; $('#btnLang').focus({ preventScroll: true }); return; }
  for (const id of ['pairView', 'castPick', 'epgView', 'detail', 'settings', 'ytView', 'radioView', 'gridView', 'dlView', 'recView']) if (!$('#' + id).hidden) { closeLayer($('#' + id)); return; }
});
// Android terugknop (Capacitor)
document.addEventListener('backbutton', () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
if (ENV.cap && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
  window.Capacitor.Plugins.App.addListener('backButton', () => {
    const open = !$('#ytPlayer').hidden || !$('#ytView').hidden || !$('#radioView').hidden || !$('#player').hidden || !$('#langPop').hidden || !$('#catPop').hidden || ['pairView', 'castPick', 'epgView', 'detail', 'settings', 'radioView', 'gridView', 'dlView', 'recView'].some(id => !$('#' + id).hidden);
    if (open) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); else window.Capacitor.Plugins.App.exitApp();
  });
}

// ---------- TV / afstandsbediening ----------
let autoTV = !!(ENV.cap && LS.get('autoTV', false));
let touched = false;
function isTV() { return state.settings.tvMode === 'on' || (state.settings.tvMode === 'auto' && (ENV.tvUA || autoTV)); }
/** 1 'u' = één pixel op een 1080p-scherm, ook als de TV-webview maar ~960 css-pixels breed is. */
function setUnit() {
  const k = +state.settings.tvScale || 1;
  document.documentElement.style.setProperty('--u', (Math.max(320, window.innerWidth) / 1920 * k).toFixed(4) + 'px');
}
window.addEventListener('resize', setUnit);
function applyTV() {
  setUnit();
  document.body.classList.toggle('tv', isTV());
  document.documentElement.classList.toggle('lite', LITE || isTV());
  $('#video').controls = !isTV();
  if (!$('#settings').hidden) renderSettings();
}
// Android-app waarin je pijltjestoetsen gebruikt zonder aanraking → TV-modus aan (en onthouden)
let lastTouch = 0, kbUsed = false;
document.addEventListener('touchstart', () => { touched = true; lastTouch = Date.now(); kbUsed = false; }, { capture: true, passive: true });
document.addEventListener('mousedown', () => { kbUsed = false; }, true);
document.addEventListener('keydown', e => {
  if (!/^(Arrow|Enter|Dpad|Select)/.test(e.key)) return;
  kbUsed = true;
  // Android-app waarin je pijltjes gebruikt en al een tijd niet hebt aangeraakt → TV-modus (alleen blijvend als er nooit aangeraakt is)
  if (ENV.cap && !autoTV && !devInfo && state.settings.tvMode === 'auto' && /^Arrow/.test(e.key) && Date.now() - lastTouch > 60000) {   // alleen raden zolang het toestel (nog) onbekend is
    autoTV = true; if (!touched) LS.set('autoTV', true); applyTV();
  }
}, true);

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
function visibleEls(root) {
  return [...root.querySelectorAll(FOCUSABLE)].filter(el => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
  });
}
function focusFirst(root, pref) {
  const els = visibleEls(root);
  const el = (pref && els.find(e => e.matches(pref))) || els[0];
  if (el) el.focus({ preventScroll: true });
}
// Focus onthouden bij openen van een laag en teruggeven bij sluiten
function focusKey() {
  const a = document.activeElement; if (!a || a === document.body) return null;
  const d = a.dataset || {};
  if (d.uid) return `[data-uid="${d.uid}"]`;
  if (d.row) return `.${a.classList[0]}[data-row="${CSS.escape(d.row)}"]`;
  if (d.tab) return `[data-tab="${d.tab}"]`;
  if (a.id) return '#' + a.id;
  return null;
}
function restoreFocus(key, root = document) {
  if (!key) return;
  try { const el = root.querySelector(key); if (el && el.offsetParent !== null) el.focus({ preventScroll: true }); } catch {}
}
const retKeys = {};
function rememberFocus(id) { retKeys[id] = focusKey(); }
function returnFocus(id) { if ((isTV() || kbUsed) && retKeys[id]) restoreFocus(retKeys[id]); retKeys[id] = null; }
function closeLayer(el) { if (!el) return; el.hidden = true; returnFocus(el.id); }

function activeLayer() {
  if (!$('#ytPlayer').hidden) return $('#ytPlayer');
  if (!$('#castPick').hidden) return $('#castPick');
  if (!$('#epgView').hidden) return $('#epgView');
  if (!$('#player').hidden) return $('#pList').hidden ? $('#player') : $('#pList');
  if (!$('#catPop').hidden) return $('#catPop');
  if (!$('#langPop').hidden) return $('#langPop');
  for (const id of ['pairView', 'castPick', 'epgView', 'detail', 'settings', 'ytView', 'radioView', 'gridView', 'dlView', 'recView']) if (!$('#' + id).hidden) return $('#' + id);
  return document.body;
}
/** Ruimtelijke navigatie met pijltjes/D-pad: ga naar het dichtstbijzijnde element in die richting. */
/** Snelle weg voor tegels: de buur in dezelfde rij of kolom, zonder alle knoppen op het scherm na te meten. */
function nextCard(cur, dir) {
  if (!cur.classList.contains('card')) return null;
  const grid = cur.parentElement.id === 'grid';
  if (!grid && !cur.parentElement.classList.contains('strip')) return null;
  const card = el => el && el.classList.contains('card') && el.offsetWidth ? el : null;
  if (dir === 'left' || dir === 'right') {
    const n = card(dir === 'left' ? cur.previousElementSibling : cur.nextElementSibling);
    return n && n.offsetTop === cur.offsetTop ? n : null;
  }
  if (!grid) return null;   // omhoog/omlaag tussen rijen: gewone zoektocht
  let n = cur;
  do n = dir === 'up' ? n.previousElementSibling : n.nextElementSibling;
  while (n && !(n.offsetTop !== cur.offsetTop && n.offsetLeft === cur.offsetLeft));
  return card(n);
}
let navRepeat = false;   // toets ingehouden: dan direct springen, anders vloeiend schuiven
function focusCard(el, root) {
  el.focus({ preventScroll: true });
  if (el.classList.contains('card') && el.closest('#rows') && isTV()) return;   // de tv-weergave schuift zelf (tvBrowse)
  el.scrollIntoView({ block: root === document.body || root.id === 'gridView' ? 'center' : 'nearest', inline: 'nearest', behavior: navRepeat ? 'instant' : 'smooth' });
}
// ---------- tv: info bovenin die meebeweegt, en de gekozen tegel op een vaste plek ----------
let tvInfoEl = null, tvInfoTimer = null, tvPaintTimer = null;
function tvInfoHTML(it) {
  const meta = [KIND_NL[it.kind] || '', it.year || it.oyear || '', it.rating10 ? '★ ' + it.rating10.toFixed(1) : '', (it.genres || []).slice(0, 3).join(', ')].filter(Boolean).join('  ·  ');
  return `${it.poster && !it.logo ? `<img src="${esc(thumbURL(it.poster, 500))}" alt="">` : ''}<div class="txt"><h2>${esc(it.title)}</h2><div class="meta">${esc(meta)}</div><p>${esc(it.desc || '')}</p></div>`;
}
function tvBrowse(card) {
  const on = isTV() && card && card.classList.contains('card') && card.closest('#rows');
  document.body.classList.toggle('tvbrowse', !!on);
  clearTimeout(tvInfoTimer);
  if (!on) return;
  const it = itemIndex.get(card.dataset.uid); if (!it) return;
  if (!tvInfoEl) { tvInfoEl = document.createElement('div'); tvInfoEl.id = 'tvInfo'; document.body.appendChild(tvInfoEl); }
  const paint = () => { if (document.activeElement === card) tvInfoEl.innerHTML = tvInfoHTML(it); };
  clearTimeout(tvPaintTimer);
  if (navRepeat) tvPaintTimer = setTimeout(paint, 140); else tvInfoEl.innerHTML = tvInfoHTML(it);
  // beschrijving pas opzoeken als je even op de tegel blijft staan
  if (!it.desc && it.kind !== 'live') tvInfoTimer = setTimeout(async () => {
    try { await omdb(it); } catch (e) { return; }
    if (document.activeElement === card) tvInfoEl.innerHTML = tvInfoHTML(it);
  }, 600);
  const strip = card.parentElement, row = card.closest('.row'), behavior = navRepeat ? 'instant' : 'smooth';
  strip.scrollTo({ left: card.offsetLeft - strip.firstElementChild.offsetLeft, behavior });   // tegel altijd links op dezelfde plek
  requestAnimationFrame(() => window.scrollTo({ top: scrollY + row.getBoundingClientRect().top - tvInfoEl.getBoundingClientRect().bottom, behavior }));
}
document.addEventListener('focusin', e => tvBrowse(e.target));
function spatial(dir) {
  const root = activeLayer();
  let cur = document.activeElement;
  if (!cur || cur === document.body || !root.contains(cur)) cur = null;
  const quick = cur && nextCard(cur, dir);
  if (quick) { focusCard(quick, root); return true; }
  const els = [...root.querySelectorAll(FOCUSABLE)].filter(el => root !== document.body || !el.closest('.overlay,.modal,.player'));
  if (!els.length) return false;
  if (!cur) { const f = visibleEls(root).find(el => els.includes(el)); if (!f) return false; f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'nearest' }); return true; }
  const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
  let best = null, bestScore = Infinity;
  for (const el of els) {
    if (el === cur) continue;
    const r = el.getBoundingClientRect(), ex = r.left + r.width / 2, ey = r.top + r.height / 2;
    if (!r.width || !r.height) continue;
    let prim, sec;
    if (dir === 'right') { if (ex <= cx + 2) continue; prim = Math.max(0, r.left - c.right); sec = Math.abs(ey - cy); }
    else if (dir === 'left') { if (ex >= cx - 2) continue; prim = Math.max(0, c.left - r.right); sec = Math.abs(ey - cy); }
    else if (dir === 'down') { if (ey <= cy + 2) continue; prim = Math.max(0, r.top - c.bottom); sec = Math.abs(ex - cx); }
    else { if (ey >= cy - 2) continue; prim = Math.max(0, c.top - r.bottom); sec = Math.abs(ex - cx); }
    const horiz = dir === 'left' || dir === 'right';
    const overlap = horiz ? (r.bottom > c.top && r.top < c.bottom) : (r.right > c.left && r.left < c.right);
    const score = overlap ? prim + sec * 0.2 : 100000 + prim + sec * 2.5;
    // de dure stijlcontrole alleen voor een kandidaat die echt wint
    if (score < bestScore && getComputedStyle(el).visibility !== 'hidden') { bestScore = score; best = el; }
  }
  if (!best) return true; // niets in die richting: toets wel opeten (niet de pagina eronder laten scrollen)
  focusCard(best, root);
  return true;
}
document.addEventListener('keydown', e => {
  if (e.defaultPrevented) return;
  const tv = isTV();
  if (!$('#player').hidden && $('#epgView').hidden) { if (playerKey(e, tv)) e.stopPropagation(); if ($('#pList').hidden || !tv) return; }
  const layerOpen = ['epgView', 'detail', 'settings', 'radioView', 'gridView', 'dlView', 'recView', 'catPop', 'langPop'].some(id => !$('#' + id).hidden);
  if (!tv && !layerOpen) return;
  const t = e.target;
  // D-pad OK op vinkjes
  if (e.key === 'Enter' && t.matches && t.matches('input[type=checkbox],input[type=radio]')) { t.click(); e.preventDefault(); return; }
  const dir = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }[e.key];
  if (!dir) return;
  const typing = t.matches && t.matches('input:not([type=checkbox]):not([type=radio])');
  if (typing && (dir === 'left' || dir === 'right')) { // cursor in tekstveld: pas aan de rand verder navigeren
    const n = t.value.length, a = t.selectionStart, b = t.selectionEnd;
    if (a !== b || (dir === 'right' ? a < n : a > 0)) return;
  }
  navRepeat = e.repeat;
  if (spatial(dir)) e.preventDefault();
}, true);
// Open laag (instellingen, detail, raster, menu's): achtergrond vergrendelen en focus naar binnen halen,
// ook als TV-modus niet herkend is — anders scrolt de pagina eronder en kun je niets kiezen.
const LAYERS = { epgView: '.epg-a .btn, [data-day]', dlView: '.dl-acts .btn, .btn', recView: '.dl-acts .btn, .btn', settings: 'select, input, .btn', detail: '.d-actions .btn.primary, .ep', radioView: '.rd-play, .iconbtn', gridView: '.card', catPop: '.cat', langPop: 'input, button' };
function syncLayers() {
  const open = Object.keys(LAYERS).filter(id => !$('#' + id).hidden);
  document.body.classList.toggle('lock', open.length > 0);
  for (const id of open) {
    const el = $('#' + id);
    if ((isTV() || kbUsed) && !el.contains(document.activeElement)) setTimeout(() => { if (!el.hidden && !el.contains(document.activeElement)) focusFirst(el, LAYERS[id]); }, 60);
  }
}
const layerMO = new MutationObserver(syncLayers);
for (const id of Object.keys(LAYERS)) layerMO.observe($('#' + id), { attributes: true, attributeFilter: ['hidden'] });
// Eerste focus op TV: meteen op de eerste kaart, zodat de afstandsbediening werkt
let tvFocusTries = 0;
const tvFocusTimer = setInterval(() => {
  if (++tvFocusTries > 60) return clearInterval(tvFocusTimer);
  if (!isTV() || activeLayer() !== document.body) return;
  if (document.activeElement && document.activeElement !== document.body) return clearInterval(tvFocusTimer);
  const c = $('#rows .card, #hero button'); if (c) { c.focus({ preventScroll: true }); clearInterval(tvFocusTimer); }
}, 500);

// ---------- Start ----------
let splashGone = false;
function hideSplash(ready) {
  if (splashGone || !ready) return; splashGone = true;
  const s = $('#splash'); if (!s) return;
  setTimeout(() => { s.classList.add('out'); setTimeout(() => s.remove(), 500); }, 400);
}
setTimeout(() => hideSplash(true), 4000);
// In de apps staan de bestanden al lokaal: oude service workers/caches uit eerdere versies opruimen
if (ENV.native && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});
  if (window.caches) caches.keys().then(ks => ks.forEach(k => caches.delete(k))).catch(() => {});
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !ENV.native) navigator.serviceWorker.register('sw.js').catch(() => {});
window.KD = { openDetail, setupSubs, noteWatched, state, parseM3U, classify, ENV }; // voor debuggen/tests
(async () => {
  loadAll();
})();
applyTV();
refreshHist();
dlInit();
recInit();
castInit();
// mpv als standaardspeler: tv/telefoon herkennen (Android) of de meegeleverde/gevonden mpv kiezen (Windows)
if (ENV.cap) refreshDevInfo().then(d => {
  // De app weet zeker of dit een tv of telefoon is (Android-plugin): geen raden op toetsgebruik. Een telefoon blijft zo nooit in tv-modus hangen
  // (bijv. na een Bluetooth-toetsenbord) en een tv is meteen een tv, ook als de WebView dat niet in de user-agent zet.
  if (d && typeof d.tv === 'boolean' && autoTV !== d.tv) { autoTV = d.tv; LS.set('autoTV', d.tv); applyTV(); }
  if (!$('#settings').hidden) renderSettings();
});
if (ENV.electron && window.kdNative && !state.settings.ext.winPath) {
  window.kdNative.detectPlayers().then(list => {
    if (list && list.length && !state.settings.ext.winPath) { state.settings.ext.winPath = list[0].path; saveSettings(); }
  }).catch(() => {});
}

// v2.10.17: Android tekent de statusbalk over de app; zonder inset-info zelf ruimte laten (niet op tv)
(() => {
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;padding-top:env(safe-area-inset-top,0px);visibility:hidden';
    document.body.appendChild(probe);
    const env0 = parseFloat(getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
    const droid = /Android/i.test(navigator.userAgent) && (window.Capacitor || window.kdNative === undefined);
    if (env0 === 0 && droid && ENV && ENV.cap && !document.body.classList.contains('tv'))
      document.documentElement.style.setProperty('--sbt', '26px');
  } catch {}
})();

// ---------- Abonnement makkelijker invoeren (v2.10.18) ----------
const PAIR_HTML = "<!doctype html><html lang=\"nl\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Kino-X – abonnement toevoegen</title>\n<style>\n:root{color-scheme:dark}*{box-sizing:border-box}\nbody{margin:0;background:#0a0b10;color:#e9ecf5;font:16px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}\nmain{max-width:480px;margin:0 auto;padding:28px 18px 48px}\nh1{margin:0 0 4px;font-size:26px}p{color:#9aa3b8;margin:0 0 20px}\nlabel{display:block;margin:0 0 14px;font-size:13px;color:#9aa3b8}\ninput,textarea{display:block;width:100%;margin-top:6px;padding:13px 14px;border-radius:12px;border:1px solid #ffffff1a;background:#ffffff0d;color:#fff;font:inherit;font-size:16px}\ntextarea{resize:vertical}\ndetails{margin:0 0 16px}summary{cursor:pointer;color:#9aa3b8;padding:6px 0}\nbutton{width:100%;padding:15px;border:0;border-radius:12px;font:inherit;font-weight:700;font-size:17px;color:#0a0b10;background:linear-gradient(90deg,#22d3ee,#a78bfa)}\nbutton:disabled{opacity:.5}#msg{margin:16px 0 0;min-height:24px;color:#e9ecf5}\n</style></head><body><main>\n<h1>Kino-X</h1><p>Voeg een abonnement toe aan je tv.</p>\n<label>Naam (optioneel)<input id=\"n\" autocomplete=\"off\" placeholder=\"Bijv. Mijn provider\"></label>\n<label>Plak je link of gegevens<textarea id=\"t\" rows=\"4\" autocomplete=\"off\" autocapitalize=\"off\" spellcheck=\"false\" placeholder=\"http://provider.tv:8080/get.php?username=…&password=…\"></textarea></label>\n<details><summary>Of vul de gegevens los in</summary>\n<label>Server<input id=\"s\" autocomplete=\"off\" autocapitalize=\"off\" placeholder=\"http://provider.tv:8080\"></label>\n<label>Gebruikersnaam<input id=\"u\" autocomplete=\"off\" autocapitalize=\"off\"></label>\n<label>Wachtwoord<input id=\"p\" autocomplete=\"off\" autocapitalize=\"off\"></label></details>\n<label id=\"pinrow\" hidden>Code van de tv<input id=\"k\" inputmode=\"numeric\" autocomplete=\"off\"></label>\n<button id=\"go\">Versturen naar tv</button><div id=\"msg\"></div>\n<script>\nvar q=new URLSearchParams(location.search),pin=q.get('k')||'',$=function(i){return document.getElementById(i)};\nif(!pin)$('pinrow').hidden=false;\n$('go').onclick=function(){\n  var b={pin:pin||$('k').value.trim(),name:$('n').value,text:$('t').value,server:$('s').value,user:$('u').value,pass:$('p').value},m=$('msg');\n  if(!b.text.trim()&&!(b.server.trim()&&b.user.trim()&&b.pass)){m.textContent='Vul een link of de gegevens in.';return}\n  $('go').disabled=true;m.textContent='Bezig…';\n  fetch('/add',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(b)}).then(function(r){\n    if(r.ok){m.textContent='✅ Verstuurd! Kijk op je tv.';$('t').value=$('p').value=''}\n    else if(r.status==403)m.textContent='De code klopt niet.';\n    else if(r.status==429)m.textContent='Te vaak fout. Start het koppelen opnieuw op de tv.';\n    else m.textContent='Mislukt ('+r.status+').';\n  }).catch(function(){m.textContent='Geen verbinding met de tv. Zit je telefoon op hetzelfde wifi?'}).then(function(){$('go').disabled=false});\n};\n</script></main></body></html>\n";

/** Haalt uit geplakte tekst (link of losse gegevens) een abonnement. null = niet herkend. */
function parseSubText(raw) {
  const t = String(raw || '').trim(); if (!t) return null;
  const kv = k => { const m = t.match(new RegExp('(?:^|[\\s,;])' + k + '\\s*[:=]\\s*([^\\s,;]+)', 'i')); return m ? m[1] : ''; };
  const u = kv('(?:username|user|gebruikersnaam|login)'), p = kv('(?:password|pass|wachtwoord|pw)');
  const url = (t.match(/https?:\/\/[^\s"'<>]+/i) || [''])[0].replace(/[),.;]+$/, '');
  if (url) {
    const m = url.match(/^(https?:\/\/[^/?#]+)\/(?:get|player_api|panel_api)\.php\?(.*)$/i);
    if (m) { const q = new URLSearchParams(m[2]); if (q.get('username') && q.get('password')) return { type: 'xtream', server: m[1], user: q.get('username'), pass: q.get('password') }; }
    if (u && p && !/get\.php|\.m3u8?(\?|$)/i.test(url)) return { type: 'xtream', server: url.match(/^https?:\/\/[^/?#]+/i)[0], user: u, pass: p };
    return { type: 'm3u', url };
  }
  const parts = t.split(/\s+/);
  if (parts.length === 3 && /^[\w.-]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(parts[0])) return { type: 'xtream', server: 'http://' + parts[0].replace(/\/+$/, ''), user: parts[1], pass: parts[2] };
  return null;
}
const subNameOf = o => { try { return new URL(o.server || o.url).hostname.replace(/^www\./, ''); } catch { return 'Mijn provider'; } };

$('#subPaste').addEventListener('input', e => {
  const o = parseSubText(e.target.value); if (!o) return;
  const f = $('#subForm');
  f.querySelector('input[name=stype][value=' + o.type + ']').checked = true;
  f.querySelectorAll('[data-for]').forEach(d => (d.hidden = d.dataset.for !== o.type));
  for (const k of ['server', 'user', 'pass', 'url']) if (f.elements[k]) f.elements[k].value = o[k] || '';
  if (!f.elements.name.value.trim()) f.elements.name.value = subNameOf(o);
  toast('Gegevens herkend: controleer en druk op Toevoegen');
});

/** Voegt een abonnement toe vanuit ingestuurde gegevens (telefoon). */
function addSubFromPair(raw) {
  let d; try { d = JSON.parse(raw); } catch { return false; }
  let o = null;
  if (d.server && d.user && d.pass) o = { type: 'xtream', server: String(d.server).trim(), user: String(d.user).trim(), pass: String(d.pass) };
  else o = parseSubText(d.text);
  if (!o) return false;
  if (o.type === 'xtream' && !/^https?:\/\//i.test(o.server)) o.server = 'http://' + o.server;
  const sub = Object.assign({ id: 's' + Date.now().toString(36), enabled: true, name: String(d.name || '').trim() || subNameOf(o) }, o);
  state.subs.push(sub); saveSubs(); loadSub(sub); if (!$('#settings').hidden) renderSettings();
  return true;
}

const pairApi = () => {
  if (window.kdNative && window.kdNative.pairStart) return { start: (html, pin) => window.kdNative.pairStart({ html, pin }), poll: () => window.kdNative.pairPoll(), stop: () => window.kdNative.pairStop() };
  const pl = extPlugin();
  if (pl) return { start: (html, pin) => pl.pairStart({ html, pin }), poll: () => pl.pairPoll(), stop: () => pl.pairStop() };
  return null;
};
let pairTimer = 0;
async function startPair() {
  const api = pairApi(); if (!api) return;
  const pin = String(1000 + Math.floor(Math.random() * 9000));
  rememberFocus('pairView');
  $('#pairQr').innerHTML = ''; $('#pairUrl').textContent = ''; $('#pairPin').textContent = ''; $('#pairStatus').textContent = 'Even starten…';
  $('#pairView').hidden = false; focusFirst($('#pairView'), 'button');
  let r; try { r = await api.start(PAIR_HTML, pin); } catch { r = null; }
  if (!r || !r.url) { $('#pairStatus').textContent = 'Geen netwerk gevonden. Zet wifi of een netwerkkabel aan en probeer opnieuw.'; return; }
  try { const q = qrcode(0, 'M'); q.addData(r.url); q.make(); $('#pairQr').innerHTML = q.createSvgTag(6, 0); } catch {}
  $('#pairUrl').textContent = r.url.replace(/\?k=\d+$/, '');
  $('#pairPin').textContent = pin;
  $('#pairStatus').textContent = 'Wachten op je telefoon…';
  clearInterval(pairTimer);
  pairTimer = setInterval(async () => {
    if ($('#pairView').hidden) { clearInterval(pairTimer); api.stop().catch(() => {}); return; }
    let p; try { p = await api.poll(); } catch { return; }
    for (const raw of (p && p.items) || []) {
      if (addSubFromPair(raw)) {
        clearInterval(pairTimer); api.stop().catch(() => {}); closeLayer($('#pairView')); toast('Abonnement toegevoegd via je telefoon');
        return;
      }
      $('#pairStatus').textContent = 'Die gegevens snapte ik niet: probeer de link opnieuw te plakken.';
    }
  }, 1200);
}
$('#btnPair').onclick = startPair;
{ const ok = !!pairApi(); $('#btnPair').hidden = !ok; $('#pairHint').hidden = !ok; }

// ---------- Beeld en ondertitels (v2.10.19) ----------
const LOOK = {
  size: { s: .8, m: 1, l: 1.3, xl: 1.7 },
  style: { white: ['#fff', false], yellow: ['#ffe600', false], box: ['#fff', true], yellowbox: ['#ffe600', true] }
};
const lookCfg = () => ({ subSize: LOOK.size[state.settings.subSize] ? state.settings.subSize : 'm', subPos: ['low', 'mid', 'high'].includes(state.settings.subPos) ? state.settings.subPos : 'low',
  subStyle: LOOK.style[state.settings.subStyle] ? state.settings.subStyle : 'white', aspect: ['fit', 'fill', '169', '43'].includes(state.settings.aspect) ? state.settings.aspect : 'fit' });
const lookExtras = () => lookCfg();
state.settings.subPos = 'low'; state.settings.subStyle = 'white';
function applyWebLook() {
  const c = lookCfg(), [col, box] = LOOK.style[c.subStyle], k = LOOK.size[c.subSize];
  const sh = box ? 'none' : '0 0 3px #000,0 0 3px #000,1px 1px 2px #000';
  for (const el of [document.documentElement]) {
    el.style.setProperty('--cue-fs', Math.round(k * 100) + '%'); el.style.setProperty('--cue-k', k); el.style.setProperty('--cue-c', col);
    el.style.setProperty('--cue-bg', box ? 'rgba(0,0,0,.72)' : 'transparent'); el.style.setProperty('--cue-pbg', box ? 'rgba(0,0,0,.72)' : 'transparent'); el.style.setProperty('--cue-sh', sh);
  }
  const v = $('#video'); if (v) v.style.objectFit = c.aspect === 'fill' ? 'cover' : (c.aspect === '169' ? 'fill' : 'contain');
}
const ASPECT_LABEL = { fit: 'Aanpassen', fill: 'Vullen', '169': '16:9 uitgerekt', '43': '4:3' };
$('#pAspect').onclick = () => {
  const order = ['fit', 'fill', '169'], cur = order.indexOf(lookCfg().aspect);
  state.settings.aspect = order[(cur + 1) % order.length]; saveSettings(); applyWebLook(); toast('Beeld: ' + ASPECT_LABEL[state.settings.aspect], 1400);
};
function fillLook() {
  const c = lookCfg();
  $('#setSubSize').value = c.subSize; $('#setAspect').value = c.aspect; applyWebLook();
}
$('#settings').addEventListener('change', e => {
  const t = e.target, map = { setSubSize: 'subSize', setAspect: 'aspect' };
  if (!map[t.id]) return; state.settings[map[t.id]] = t.value; saveSettings(); applyWebLook();
});
applyWebLook();
