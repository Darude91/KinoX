/* Radio in Kino-X — alle Nederlandse radiozenders.
   Bron: de open, gratis Radio Browser-database (radio-browser.info, landcode NL). Er is geen sleutel nodig.
   Meerdere servers worden na elkaar geprobeerd; de lijst wordt 6 uur bewaard (en blijft bruikbaar zonder internet).
   Als de database helemaal onbereikbaar is, staat er een kleine reservelijst met de grote landelijke zenders klaar.
   Geluid speelt door in een eigen speler: je kunt het scherm sluiten en verder kijken/bladeren terwijl de radio aan blijft. */
(() => {
  'use strict';
  const MIRRORS = ['de1', 'de2', 'fi1', 'nl1', 'at1'].map(s => `https://${s}.api.radio-browser.info/json/`);
  const CACHE_KEY = 'radio:nl:v1', CACHE_TTL = 6 * 3600e3, PAGE = 120;
  /** Reservelijst: alleen de grote landelijke zenders, voor als de database niet bereikbaar is. */
  const FALLBACK = [
    ['Qmusic', 'https://icecast-qmusicnl-cdp.triple-it.nl/Qmusic_nl_live_96.mp3', 'pop,hits'],
    ['SLAM!', 'https://stream.slam.nl/slam_mp3', 'dance,pop'],
    ['NPO Radio 1', 'https://icecast.omroep.nl/radio1-bb-mp3', 'nieuws,sport'],
    ['NPO Radio 2', 'https://icecast.omroep.nl/radio2-bb-mp3', 'pop,rock'],
    ['NPO 3FM', 'https://icecast.omroep.nl/3fm-bb-mp3', 'pop,alternatief'],
    ['NPO Klassiek', 'https://icecast.omroep.nl/radio4-bb-mp3', 'klassiek'],
    ['NPO Radio 5', 'https://icecast.omroep.nl/radio5-bb-mp3', 'nederlandstalig,oldies'],
    ['NPO Soul & Jazz', 'https://icecast.omroep.nl/radio6-bb-mp3', 'soul,jazz'],
    ['NPO FunX', 'https://icecast.omroep.nl/funx-bb-mp3', 'hiphop,urban'],
    ['Radio 538', 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO538.mp3', 'pop,dance'],
    ['Sky Radio', 'https://playerservices.streamtheworld.com/api/livestream-redirect/SKYRADIO.mp3', 'pop'],
    ['Radio Veronica', 'https://playerservices.streamtheworld.com/api/livestream-redirect/VERONICA.mp3', 'rock'],
    ['Radio 10', 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO10.mp3', 'oldies'],
    ['BNR Nieuwsradio', 'https://stream.bnr.nl/bnr_mp3_128_03', 'nieuws'],
  ].map(([name, url, tags], i) => ({ id: 'fb' + i, name, url, tags: tags.split(','), icon: '', br: 0, codec: 'MP3', votes: 1000 - i, home: '' }));

  /** Populaire commerciële zenders die altijd in de lijst horen te staan (chip "Populair"). q = zoekterm; url = reserve-stream voor als de database ze mist. */
  const POP = [
    { n: 'Qmusic', q: 'qmusic', url: 'https://icecast-qmusicnl-cdp.triple-it.nl/Qmusic_nl_live_96.mp3', tags: 'pop,hits' },
    { n: 'Radio 538', q: '538', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO538.mp3', tags: 'pop,dance' },
    { n: 'Sky Radio', q: 'sky radio', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/SKYRADIO.mp3', tags: 'pop' },
    { n: 'Radio Veronica', q: 'veronica', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/VERONICA.mp3', tags: 'rock' },
    { n: 'Radio 10', q: 'radio 10', url: 'https://playerservices.streamtheworld.com/api/livestream-redirect/RADIO10.mp3', tags: 'oldies' },
    { n: 'SLAM!', q: 'slam', url: 'https://stream.slam.nl/slam_mp3', tags: 'dance,pop' },
    { n: '100% NL', q: '100% nl', tags: 'nederlandstalig' },
    { n: 'Qmusic Non-Stop', q: 'qmusic non', tags: 'pop,nonstop' },
    { n: 'Sublime', q: 'sublime', tags: 'jazz,soul' },
    { n: 'Joe', q: 'joe', tags: 'pop,rock' },
    { n: 'Radio Decibel', q: 'decibel', tags: 'pop' },
    { n: 'Arrow Classic Rock', q: 'arrow', tags: 'rock,classic rock' },
    { n: 'KINK', q: 'kink', tags: 'alternatief,rock' },
    { n: 'Classic NL', q: 'classic nl', tags: 'klassiek' },
    { n: 'NPO Radio 2', q: 'radio 2', tags: 'pop,rock' },
    { n: 'NPO 3FM', q: '3fm', tags: 'pop,alternatief' },
    { n: 'BNR Nieuwsradio', q: 'bnr', tags: 'nieuws' },
  ];
  const EXTRA_KEY = 'radio:nl:extra:v1';

  const favs = () => LS.get('radioFav', []);             // [{id,name,url,icon,tags}]
  const recent = () => LS.get('radioRecent', []);
  const isFav = id => favs().some(s => s.id === id);
  const slim = s => ({ id: s.id, name: s.name, url: s.url, icon: s.icon, tags: s.tags, br: s.br, codec: s.codec, home: s.home });

  let rawMain = [], all = [], loaded = false, loading = false, usedFallback = false, hidHttp = 0;
  let filter = 'all', q = '', shown = PAGE, list = [];
  let cur = null, hls = null, state_ = 'idle';           // idle | loading | playing | paused | error
  let audio = null, upgraded = false;

  const normName = n => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const wordHit = (name, q) => (' ' + normName(name) + ' ').includes(' ' + normName(q) + ' ');
  const initials = n => (String(n || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('') || '?').toUpperCase();
  const hue = n => { let h = 0; for (const c of String(n)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

  // ---------- Zenders ophalen ----------
  async function fetchMirrors() {
    const path = 'stations/search?countrycodeexact=NL&hidebroken=true&order=votes&reverse=true&limit=3000';
    let err;
    for (const m of MIRRORS) {
      try {
        const r = await withTimeout(fetch(px(m + path), { cache: 'no-store' }), 15000);
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json();
        if (Array.isArray(j) && j.length) return j;
      } catch (e) { err = e; }
    }
    throw err || new Error('geen verbinding');
  }
  const mapStation = s => {
    const url = (s.url_resolved || s.url || '').trim();
    if (!/^https?:\/\//i.test(url) || s.lastcheckok === 0) return null;
    return {
      id: s.stationuuid, name: String(s.name || '').replace(/\s+/g, ' ').trim(), url,
      icon: /^https?:\/\//i.test(s.favicon || '') ? s.favicon : '', br: +s.bitrate || 0, codec: s.codec || '',
      tags: String(s.tags || '').toLowerCase().split(',').map(t => t.trim()).filter(Boolean), votes: (+s.votes || 0) + (+s.clickcount || 0) / 5,
      home: s.homepage || '', hls: !!+s.hls,
    };
  };
  async function loadStations(force) {
    if (loading) return; loading = true; setMsg('Zenders laden…');
    try {
      const c = force ? null : await IDB.get('http', CACHE_KEY);
      let raw = c && Date.now() - c.t < CACHE_TTL ? c.v : null, stale = c ? c.v : null;
      if (!raw) {
        try { raw = await fetchMirrors(); IDB.set('http', CACHE_KEY, { v: raw, t: Date.now() }); }
        catch (e) { if (stale) raw = stale; else throw e; }
      }
      usedFallback = false;
      const ex = await IDB.get('http', EXTRA_KEY);
      rawMain = raw; all = assemble(raw, ex && Array.isArray(ex.v) ? ex.v : []);
    } catch (e) {
      all = FALLBACK; usedFallback = true;
    } finally { loading = false; }
    loaded = true; build(); setMsg('');
    if (!usedFallback) topUp();
  }
  /** Database + aanvullingen samenvoegen; ontbrekende grote zenders krijgen een reserve-stream; populaire zenders worden gemarkeerd. */
  function assemble(raw, extra) {
    const seen = new Set(), out = [];
    for (const s of raw.concat(extra || [])) {
      const m = mapStation(s); if (!m || !m.name) continue;
      const k = normName(m.name) + '|' + m.url.replace(/^https?:\/\//, '').replace(/[?#].*$/, ''); if (seen.has(k)) continue; seen.add(k);
      out.push(m);
    }
    for (const p of POP) if (p.url && !out.some(s => wordHit(s.name, p.q))) out.push({ id: 'pop-' + normName(p.n).replace(/ /g, '-'), name: p.n, url: p.url, icon: '', br: 96, codec: 'MP3', tags: (p.tags || 'pop').split(','), votes: 5000, home: '', fixed: true });
    out.sort((a, b) => (b.votes || 0) - (a.votes || 0));
    POP.forEach((p, i) => { const c = out.find(s => normName(s.name) === normName(p.n)) || out.find(s => wordHit(s.name, p.q)); if (c && !c.pop) c.pop = i + 1; });
    return out;
  }
  async function fetchJson(path) {
    let err;
    for (const m of MIRRORS) {
      try { const r = await withTimeout(fetch(px(m + path), { cache: 'no-store' }), 8000); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
      catch (e) { err = e; }
    }
    throw err || new Error('geen verbinding');
  }
  /** Ontbreekt een populaire zender in de lijst (bijv. Qmusic), zoek hem dan op naam in de database, ook buiten de standaardlijst. */
  async function topUp() {
    try {
      const c = await IDB.get('http', EXTRA_KEY), fresh = c && Date.now() - c.t < CACHE_TTL;
      const missing = POP.filter(p => !all.some(s => !s.fixed && wordHit(s.name, p.q)));
      if (!missing.length || fresh) return;
      let extra = c && Array.isArray(c.v) ? c.v : [];
      const res = await Promise.allSettled(missing.map(p => fetchJson('stations/search?name=' + encodeURIComponent(p.q) + '&hidebroken=true&order=votes&reverse=true&limit=10')));
      const have = new Set(extra.map(x => x.stationuuid));
      res.forEach((r, i) => {
        if (r.status !== 'fulfilled' || !Array.isArray(r.value)) return;
        for (const x of r.value.filter(x => x && x.countrycode === 'NL' && wordHit(x.name, missing[i].q)).slice(0, 3)) if (!have.has(x.stationuuid)) { have.add(x.stationuuid); extra.push(x); }
      });
      IDB.set('http', EXTRA_KEY, { v: extra, t: Date.now() });
      const next = assemble(rawMain, extra);
      if (next.length !== all.length) { all = next; build(); }
    } catch {}
  }
  /** In een https-pagina (web-versie) blokkeert de browser http-streams; in de apps kan alles. */
  const playable = () => true;   // http-streams in de web-versie worden bij het afspelen via https geprobeerd (zie play)

  // ---------- Lijst ----------
  const view = () => $('#radioView'), grid = () => $('#rdGrid');
  function topTags() {
    const n = new Map();
    for (const s of all) for (const t of new Set(s.tags)) if (t.length > 2 && t.length < 22 && !/^(radio|music|muziek|fm|nl|dutch|netherlands|nederland|nederlands|holland|online|am|stream|live|internet)$/.test(t)) n.set(t, (n.get(t) || 0) + 1);
    return [...n].filter(x => x[1] >= 6).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]);
  }
  function chips() {
    const t = usedFallback ? [] : topTags();
    const mk = (id, label) => `<button class="yt-chip${filter === id ? ' on' : ''}" data-rdf="${esc(id)}">${esc(label)}</button>`;
    $('#rdChips').innerHTML = (usedFallback ? '' : mk('pop', '⭐ Populair')) + mk('all', 'Alle zenders') + mk('fav', '★ Favorieten' + (favs().length ? ' (' + favs().length + ')' : '')) + (recent().length ? mk('recent', 'Recent') : '') + t.map(x => mk('tag:' + x, x.charAt(0).toUpperCase() + x.slice(1))).join('');
  }
  function build() {
    hidHttp = 0;
    let src;
    if (filter === 'fav') src = favs();
    else if (filter === 'recent') src = recent();
    else if (filter === 'pop') src = all.filter(s => s.pop).sort((a, b) => a.pop - b.pop);
    else { src = all; if (filter.startsWith('tag:')) { const t = filter.slice(4); src = src.filter(s => s.tags.includes(t)); } }
    const qq = normName(q);
    if (qq) src = src.filter(s => normName(s.name).includes(qq) || s.tags.some(t => t.includes(qq)));
    list = src.filter(s => playable(s) || (hidHttp++, false));
    shown = PAGE; chips(); draw();
  }
  const iconHTML = s => s.icon
    ? `<img loading="lazy" decoding="async" referrerpolicy="no-referrer" src="${esc(s.icon)}" alt="" data-rdimg>`
    : '';
  const cardHTML = s => `<div class="rd-card${cur && cur.id === s.id ? ' now' : ''}" data-rdcard="${esc(s.id)}">
    <button class="rd-play" data-rdplay="${esc(s.id)}" aria-label="Afspelen: ${esc(s.name)}">
      <span class="rd-logo" style="--h:${hue(s.name)}"><b>${esc(initials(s.name))}</b>${iconHTML(s)}</span>
      <span class="rd-txt"><span class="rd-name">${esc(s.name)}</span><span class="rd-sub">${esc([s.tags.slice(0, 3).join(', '), s.br ? s.br + ' kbps' : ''].filter(Boolean).join(' · '))}</span></span>
    </button>
    <button class="rd-fav${isFav(s.id) ? ' on' : ''}" data-rdfav="${esc(s.id)}" aria-label="Favoriet" title="Favoriet">${isFav(s.id) ? '★' : '☆'}</button>
  </div>`;
  function draw() {
    const g = grid(), n = list.length;
    $('#rdCount').textContent = loaded ? `${n} ${n === 1 ? 'zender' : 'zenders'}` : '';
    g.innerHTML = list.slice(0, shown).map(cardHTML).join('');
    $('#rdMore').hidden = shown >= n;
    let msg = '';
    if (loaded && !n) msg = filter === 'fav' ? 'Nog geen favorieten. Tik op ☆ bij een zender.' : filter === 'recent' ? 'Nog niets geluisterd.' : 'Geen zenders gevonden.';
    else if (usedFallback) msg = '⚠ De zenderdatabase is nu niet bereikbaar; dit is de reservelijst met de grote landelijke zenders.';
    else if (hidHttp && (filter === 'all' || filter.startsWith('tag:'))) msg = `${hidHttp} zenders met een onbeveiligde (http) stream zijn verborgen: de browser staat die niet toe. In de Android- en Windows-app staan ze er wel bij.`;
    setMsg(msg);
  }
  const setMsg = t => { const m = $('#rdMsg'); m.textContent = t; m.hidden = !t; };

  // ---------- Afspelen ----------
  function ensureAudio() {
    if (audio) return audio;
    audio = new Audio(); audio.preload = 'none'; audio.crossOrigin = null;
    audio.addEventListener('playing', () => set('playing'));
    audio.addEventListener('pause', () => { if (cur && state_ !== 'error' && state_ !== 'idle') set('paused'); });
    audio.addEventListener('waiting', () => { if (cur && state_ === 'playing') set('loading'); });
    audio.addEventListener('stalled', () => { if (cur && state_ === 'playing') set('loading'); });
    audio.addEventListener('error', () => { if (cur && !hls) fail(); });
    return audio;
  }
  function killHls() { if (hls) { try { hls.destroy(); } catch {} hls = null; } }
  function fail() {
    if (!cur) return; set('error'); toast(upgraded ? cur.name + ' biedt geen beveiligde (https) stream aan en speelt daarom niet in de browser — in de Android- en Windows-app wel' : 'Deze zender speelt nu niet: ' + cur.name, upgraded ? 6000 : 3200);
  }
  function play(s) {
    if (!s) return;
    const a = ensureAudio(); killHls();
    // het videoscherm en de radio tegelijk is nooit de bedoeling
    try { const v = $('#video'); if (v && !v.paused) v.pause(); } catch {}
    cur = s; set('loading');
    upgraded = !ENV.native && ENV.https && /^http:/i.test(s.url);
    LS.set('radioRecent', [slim(s), ...recent().filter(x => x.id !== s.id)].slice(0, 20));
    if (!/^fb/.test(s.id)) fetch(px(MIRRORS[0] + 'url/' + encodeURIComponent(s.id)), { cache: 'no-store' }).catch(() => {});   // telt mee voor de populariteit in de database (aanbevolen door Radio Browser)
    const url = upgraded ? 'https:' + s.url.slice(5) : s.url, isM3u8 = /\.m3u8(\?|$)/i.test(url) || s.hls;
    try {
      if (isM3u8 && window.Hls && Hls.isSupported() && !ENV.nativeHls) {
        hls = new Hls({ lowLatencyMode: false, enableWorker: true });
        hls.on(Hls.Events.ERROR, (_, d) => { if (d && d.fatal) fail(); });
        hls.loadSource(px(url)); hls.attachMedia(a);
      } else a.src = px(url);
      const p = a.play(); if (p && p.catch) p.catch(e => { if (e && e.name === 'NotAllowedError') set('paused'); else if (!e || e.name !== 'AbortError') fail(); });
    } catch { fail(); }
    meta(); if (!view().hidden) markNow();
  }
  function toggle() {
    if (!cur) return; const a = ensureAudio();
    if (state_ === 'playing' || state_ === 'loading') { a.pause(); set('paused'); }
    else if (state_ === 'error') play(cur);
    else { const p = a.play(); if (p && p.catch) p.catch(() => play(cur)); }
  }
  function stop() {
    if (audio) { audio.pause(); killHls(); audio.removeAttribute('src'); audio.load(); }
    cur = null; set('idle'); markNow();
  }
  function step(d) {
    if (!cur) return;
    const base = list.length && list.some(s => s.id === cur.id) ? list : all;
    const i = base.findIndex(s => s.id === cur.id); if (i < 0 || !base.length) return;
    play(base[(i + d + base.length) % base.length]);
  }
  function set(s) { state_ = s; paintNow(); }

  // ---------- Nu-aan-het-spelen (in het scherm én als balkje op de pagina) ----------
  const stateTxt = () => ({ loading: 'Verbinden…', playing: 'Live', paused: 'Gepauzeerd', error: 'Speelt niet — tik om opnieuw te proberen', idle: '' }[state_]);
  const playIcon = () => (state_ === 'playing' || state_ === 'loading' ? '⏸' : '▶');
  function paintNow() {
    const on = !!cur;
    const html = on ? `<span class="rd-logo sm" style="--h:${hue(cur.name)}"><b>${esc(initials(cur.name))}</b>${iconHTML(cur)}</span>
      <span class="rd-nt"><span class="rd-name">${esc(cur.name)}</span><span class="rd-sub${state_ === 'error' ? ' bad' : ''}">${state_ === 'playing' ? '<i class="rd-live"></i>' : ''}${esc(stateTxt())}</span></span>
      <span class="rd-ctl"><button class="iconbtn" data-rdctl="prev" aria-label="Vorige zender">⏮</button><button class="iconbtn rd-pp" data-rdctl="toggle" aria-label="Afspelen of pauzeren">${playIcon()}</button><button class="iconbtn" data-rdctl="next" aria-label="Volgende zender">⏭</button><button class="iconbtn" data-rdctl="stop" aria-label="Radio uit" title="Radio uit">⏹</button></span>` : '';
    const now = $('#rdNow'); now.hidden = !on; now.innerHTML = html;
    const bar = $('#rdBar'); bar.innerHTML = html; bar.hidden = !on || !view().hidden;
    document.body.classList.toggle('rd-on', on);
    markNow();
  }
  function markNow() {
    document.querySelectorAll('#rdGrid .rd-card').forEach(c => c.classList.toggle('now', !!cur && c.dataset.rdcard === cur.id));
    const bar = $('#rdBar'); if (bar) bar.hidden = !cur || !view().hidden;
  }
  function meta() {
    if (!('mediaSession' in navigator) || !cur) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title: cur.name, artist: 'Radio · Kino-X', artwork: cur.icon ? [{ src: cur.icon, sizes: '256x256' }] : [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }] });
      const h = navigator.mediaSession;
      h.setActionHandler('play', () => toggle()); h.setActionHandler('pause', () => toggle()); h.setActionHandler('stop', () => stop());
      h.setActionHandler('previoustrack', () => step(-1)); h.setActionHandler('nexttrack', () => step(1));
    } catch {}
  }

  // ---------- Scherm openen / sluiten ----------
  function open() {
    view().hidden = false; markNow();
    if (!loaded) loadStations(false); else { build(); }
    if (isTV()) focusFirst(view(), '.rd-play, .iconbtn');
    else if (matchMedia('(hover:hover)').matches) $('#rdQ').focus({ preventScroll: true });
  }
  window.kxRadio = { open, stop, isOpen: () => !view().hidden, playing: () => !!cur };
  new MutationObserver(() => markNow()).observe(view(), { attributes: true, attributeFilter: ['hidden'] });

  const find = id => all.find(s => s.id === id) || favs().find(s => s.id === id) || recent().find(s => s.id === id);
  document.addEventListener('click', e => {
    const t = e.target; if (!t.closest) return;
    const p = t.closest('[data-rdplay]'); if (p) { const s = find(p.dataset.rdplay); if (s) { if (cur && cur.id === s.id && state_ !== 'error') toggle(); else play(s); } return; }
    const f = t.closest('[data-rdfav]');
    if (f) {
      const s = find(f.dataset.rdfav); if (!s) return;
      const l = favs(); LS.set('radioFav', isFav(s.id) ? l.filter(x => x.id !== s.id) : [slim(s), ...l]);
      if (filter === 'fav') build(); else { f.classList.toggle('on', isFav(s.id)); f.textContent = isFav(s.id) ? '★' : '☆'; chips(); }
      return;
    }
    const c = t.closest('[data-rdctl]');
    if (c) { const k = c.dataset.rdctl; if (k === 'toggle') toggle(); else if (k === 'stop') stop(); else step(k === 'next' ? 1 : -1); return; }
    const bar = t.closest('#rdBar'); if (bar && !t.closest('button')) { open(); return; }
    const ch = t.closest('[data-rdf]'); if (ch) { filter = ch.dataset.rdf; build(); return; }
    if (t.id === 'rdMore') { shown += PAGE; draw(); return; }
    if (t.id === 'rdReload') { loaded = false; IDB.set('http', CACHE_KEY, undefined); loadStations(true); return; }
  });
  // logo's die niet laden: terug naar de initialen
  document.addEventListener('error', e => { const el = e.target; if (el && el.tagName === 'IMG' && el.hasAttribute('data-rdimg')) el.remove(); }, true);
  let qT; $('#rdQ').addEventListener('input', e => { clearTimeout(qT); qT = setTimeout(() => { q = e.target.value.trim(); build(); }, 150); });
  // video gestart? dan gaat de radio uit het geluid
  document.addEventListener('play', e => { if (e.target && e.target.id === 'video' && cur && audio && !audio.paused) { audio.pause(); set('paused'); } }, true);
})();
