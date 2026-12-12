/* YouTube in KinoX — alleen via de officiële wegen:
   • zoeken / populair via de YouTube Data API v3 (jouw eigen gratis API-sleutel, ⚙ → YouTube)
   • afspelen in de officiële ingebouwde YouTube-speler (iframe) — geen losse streams, geen downloads.
   Zonder sleutel kun je nog steeds een YouTube-link plakken en kijken. */
(() => {
  'use strict';
  const API = 'https://www.googleapis.com/youtube/v3/';
  const CATS = [['', 'Populair'], ['10', 'Muziek'], ['20', 'Games'], ['1', 'Film & animatie'], ['24', 'Entertainment'], ['25', 'Nieuws'], ['17', 'Sport'], ['28', 'Wetenschap & tech'], ['26', 'Hoe-doe & stijl']];
  const cfg = () => (state.settings.yt = Object.assign({ key: '', region: 'NL' }, state.settings.yt || {}));
  const DEFAULT_KEY = 'AIzaSyATHmE-aq4jfUZqVMiYu0m_Ux2hPS7Eb3A';   // standaardsleutel; een eigen sleutel in ⚙ → YouTube gaat voor
  const key = () => (cfg().key || '').trim() || DEFAULT_KEY;
  const dec = s => { const t = document.createElement('textarea'); t.innerHTML = s || ''; return t.value; };
  const nf = (() => { try { return new Intl.NumberFormat('nl', { notation: 'compact', maximumFractionDigits: 1 }); } catch { return { format: n => String(n) }; } })();
  const rtf = (() => { try { return new Intl.RelativeTimeFormat('nl', { numeric: 'auto' }); } catch { return null; } })();
  const ago = iso => {
    const s = (new Date(iso).getTime() - Date.now()) / 1000; if (!isFinite(s)) return '';
    const u = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    for (const [n, sec] of u) if (Math.abs(s) >= sec) return rtf ? rtf.format(Math.round(s / sec), n) : '';
    return '';
  };
  const dur = iso => {
    const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(iso || ''); if (!m) return iso === 'P0D' ? 'LIVE' : '';
    const h = +m[1] || 0, mi = +m[2] || 0, se = +m[3] || 0;
    return h ? `${h}:${String(mi).padStart(2, '0')}:${String(se).padStart(2, '0')}` : `${mi}:${String(se).padStart(2, '0')}`;
  };
  /** YouTube-link of los ID → video-ID (of '') */
  const parseId = t => {
    t = String(t || '').trim();
    if (/^[\w-]{11}$/.test(t)) return t;
    const m = /(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live|v)\/)([\w-]{11})/.exec(t);
    return m ? m[1] : '';
  };

  let mode = 'pop', cat = '', query = '', next = '', busy = false, items = [];
  const view = () => $('#ytView'), grid = () => $('#ytGrid');
  const recent = () => LS.get('ytRecent', []);

  /** API-aanroep met korte cache (bespaart je dagelijkse quotum: zoeken kost 100 punten van de 10.000) */
  async function call(path, params) {
    const p = new URLSearchParams(params); const ck = 'yt:' + path + '?' + p.toString();
    const c = await IDB.get('http', ck); if (c && Date.now() - c.t < 30 * 60e3) return c.v;
    p.set('key', key());
    let r; try { r = await withTimeout(fetch(px(API + path + '?' + p.toString())), 20000); } catch { throw new Error('Geen verbinding met YouTube'); }
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = (j && j.error && j.error.message) || ('HTTP ' + r.status), why = j && j.error && j.error.errors && j.error.errors[0] && j.error.errors[0].reason;
      throw new Error(why === 'quotaExceeded' ? 'Het dagelijkse YouTube-quotum is op; morgen weer (of maak een tweede sleutel)' : /API key/i.test(msg) ? 'De API-sleutel wordt niet geaccepteerd (controleer hem bij ⚙ → YouTube)' : msg);
    }
    IDB.set('http', ck, { v: j, t: Date.now() });
    return j;
  }
  const norm = v => ({
    id: typeof v.id === 'string' ? v.id : v.id && v.id.videoId, title: dec(v.snippet.title), ch: dec(v.snippet.channelTitle),
    thumb: (v.snippet.thumbnails.medium || v.snippet.thumbnails.default || {}).url || '', at: v.snippet.publishedAt,
    dur: v.contentDetails ? dur(v.contentDetails.duration) : '', views: v.statistics ? +v.statistics.viewCount : null, live: v.snippet.liveBroadcastContent === 'live',
  });

  async function load(more) {
    if (busy) return; busy = true; setMsg(more ? '' : 'Laden…');
    try {
      let list, tok = '';
      if (!key()) { items = []; draw(); setMsg(''); return; }
      if (mode === 'search') {
        const j = await call('search', { part: 'snippet', type: 'video', maxResults: 24, q: query, regionCode: cfg().region, relevanceLanguage: 'nl', safeSearch: 'moderate', ...(more && next ? { pageToken: next } : {}) });
        tok = j.nextPageToken || '';
        const ids = j.items.map(v => v.id.videoId).filter(Boolean).join(',');
        const d = ids ? await call('videos', { part: 'contentDetails,statistics', id: ids }) : { items: [] };
        const m = new Map(d.items.map(v => [v.id, v]));
        list = j.items.filter(v => v.id.videoId).map(v => norm({ ...v, id: v.id.videoId, contentDetails: (m.get(v.id.videoId) || {}).contentDetails, statistics: (m.get(v.id.videoId) || {}).statistics }));
      } else {
        const j = await call('videos', { part: 'snippet,contentDetails,statistics', chart: 'mostPopular', regionCode: cfg().region, maxResults: 24, ...(cat ? { videoCategoryId: cat } : {}), ...(more && next ? { pageToken: next } : {}) });
        tok = j.nextPageToken || ''; list = j.items.map(norm);
      }
      items = more ? items.concat(list) : list; next = tok; draw(more);
      setMsg(items.length ? '' : 'Niets gevonden.');
    } catch (e) { if (!more) { items = []; draw(); } setMsg('⚠ ' + (e && e.message || e)); }
    finally { busy = false; $('#ytMore').hidden = !next; }
  }
  const setMsg = t => { const m = $('#ytMsg'); m.textContent = t; m.hidden = !t; };
  const cardHTML = v => `<button class="yt-card" data-yt="${esc(v.id)}"><div class="yt-th"><img loading="lazy" decoding="async" src="${esc(v.thumb)}" alt="">${v.live ? '<span class="yt-dur live">LIVE</span>' : v.dur ? `<span class="yt-dur">${esc(v.dur)}</span>` : ''}</div>
    <div class="yt-t">${esc(v.title)}</div><div class="yt-s">${esc([v.ch, v.views != null ? nf.format(v.views) + ' weergaven' : '', ago(v.at)].filter(Boolean).join(' · '))}</div></button>`;
  function draw(append) {
    const g = grid();
    if (!items.length && !key()) {
      const r = recent();
      g.innerHTML = `<div class="yt-hint"><b>Nog geen API-sleutel.</b> Plak hierboven een YouTube-link om direct te kijken, of vul een gratis sleutel in bij ⚙ → YouTube om te zoeken en populaire video's te zien.</div>` + (r.length ? '<h3 class="yt-h">Recent bekeken</h3><div class="yt-list">' + r.map(cardHTML).join('') + '</div>' : '');
      return;
    }
    if (append) g.insertAdjacentHTML('beforeend', items.slice(-24).map(cardHTML).join('')); else g.innerHTML = items.map(cardHTML).join('');
  }
  function chips() {
    $('#ytChips').innerHTML = (key() ? CATS : []).map(([id, n]) => `<button class="yt-chip${mode === 'pop' && cat === id ? ' on' : ''}" data-cat="${id}">${n}</button>`).join('') + (recent().length && key() ? '<button class="yt-chip" data-recent="1">Recent</button>' : '');
  }

  function openView() {
    view().hidden = false; chips();
    if (!items.length || (mode === 'pop' && !cat)) load(false); else draw();
    if (isTV()) $('#ytView [data-close]').focus({ preventScroll: true });
    else if (matchMedia('(hover:hover)').matches) $('#ytQ').focus({ preventScroll: true });   // niet op touch: dat zou direct het toetsenbord openen
  }
  function play(id, meta) {
    if (!id) return;
    const v = meta || items.find(x => x.id === id) || recent().find(x => x.id === id) || { id, title: 'YouTube-video', ch: '', thumb: 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg' };
    LS.set('ytRecent', [{ id: v.id, title: v.title, ch: v.ch, thumb: v.thumb, at: v.at, dur: v.dur, views: v.views }, ...recent().filter(x => x.id !== id)].slice(0, 30));
    const fr = $('#ytFrame'), o = location.origin && location.origin !== 'null' && !/^file:/.test(location.protocol) ? '&origin=' + encodeURIComponent(location.origin) : '';
    fr.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&playsinline=1&rel=0&hl=nl&iv_load_policy=3${o}`;
    $('#ytOpen').href = 'https://www.youtube.com/watch?v=' + encodeURIComponent(id);
    $('#ytPTitle').textContent = v.title || '';
    $('#ytPlayer').hidden = false;
    setTimeout(() => { try { fr.focus(); } catch {} }, 400);
  }
  function stop() { const fr = $('#ytFrame'); fr.src = 'about:blank'; $('#ytPlayer').hidden = true; }
  window.kxYouTube = { open: openView, stop };

  document.addEventListener('click', e => {
    const t = e.target;
    const card = t.closest && t.closest('[data-yt]'); if (card) { play(card.dataset.yt); return; }
    const chip = t.closest && t.closest('.yt-chip');
    if (chip) {
      if (chip.dataset.recent) { mode = 'recent'; items = recent(); next = ''; draw(); $('#ytMore').hidden = true; setMsg(items.length ? '' : 'Nog niets bekeken.'); }
      else { mode = 'pop'; cat = chip.dataset.cat || ''; $('#ytQ').value = ''; next = ''; load(false); }
      chips(); return;
    }
    if (t.id === 'ytMore') { load(true); return; }
    if (t.id === 'ytGo') { const id = parseId($('#ytUrl').value); if (id) { $('#ytUrl').value = ''; play(id); } else toast('Dat lijkt geen YouTube-link', 2200); return; }
    if (t.id === 'ytPClose' || (t.closest && t.closest('#ytPClose'))) { stop(); return; }
    if (t.id === 'btnYt') openView();
  });
  const sub = (el, fn) => el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); fn(); } });
  sub($('#ytQ'), () => { const v = $('#ytQ').value.trim(), id = parseId(v); if (id) { $('#ytQ').value = ''; play(id); return; } if (!v) { mode = 'pop'; cat = ''; } else { mode = 'search'; query = v; } next = ''; chips(); load(false); });
  sub($('#ytUrl'), () => $('#ytGo').click());

  // ⚙ → YouTube
  const keyEl = $('#setYtKey'), regEl = $('#setYtRegion');
  if (keyEl) {
    keyEl.value = cfg().key; keyEl.placeholder = 'Eigen sleutel (optioneel — er zit al een standaardsleutel in)'; regEl.value = cfg().region;
    keyEl.addEventListener('change', () => { cfg().key = keyEl.value.trim(); saveSettings(); items = []; next = ''; chips(); toast(cfg().key ? 'YouTube-sleutel opgeslagen' : 'Standaardsleutel wordt weer gebruikt', 2000); });
    regEl.addEventListener('change', () => { cfg().region = regEl.value; saveSettings(); items = []; next = ''; });
  }
})();
