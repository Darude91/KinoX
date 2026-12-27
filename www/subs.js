/* Extra ondertitelbronnen: SubDL en SubSource (naast OpenSubtitles) + slim kiezen zodat de tekst aansluit bij wat er gezegd wordt.
   • Beide diensten leveren een zip met .srt; die wordt hier zelf uitgepakt (geen extra bibliotheek).
   • Aansluiting (timing) — in volgorde van betrouwbaarheid:
       1. OpenSubtitles-bestandshash (zie app.js): de ondertitel hoort bewezen bij precies dit bestand.
       2. Release-naam: de ondertitel die bij dezelfde release hoort als het videobestand (zelfde bron, resolutie, groep).
       3. Consensus: de beste kandidaten worden gedownload en vergeleken; die waarvan begin en einde overeenkomen met de andere
          (onafhankelijke) uploads gaat voor.
       4. Duur: past de laatste regel niet in de film, dan wordt een bekende framerate-verschuiving (25 ↔ 23,976 fps) gecorrigeerd.
     Wat dan nog afwijkt, zet je met − / + in de speler goed; dat wordt per titel onthouden. */
(() => {
  'use strict';
  const DL_KEY = 'subdl_CoJdqCx3kr_mqg-YP7RD1Edx0JMALTc1v5WwAmk8bcc';
  const SS_KEY = 'sk_864eef8dc8d73854ef0ca9c7eaeefeee2b8e917e151c4e703ec0e86a54d5df16';
  const DL_API = 'https://api.subdl.com/api/v1/subtitles', DL_FILES = 'https://dl.subdl.com';
  const SS_API = 'https://api.subsource.net/api/v1';
  const keyDl = () => String(state.settings.subdlKey || '').trim() || DL_KEY;
  const keySs = () => String(state.settings.subsourceKey || '').trim() || SS_KEY;

  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
  const epRe = se => se ? new RegExp(`s0*${se.season}[ ._-]*e0*${se.ep}(?!\\d)|(?:^|[^0-9])0*${se.season}x0*${se.ep}(?!\\d)`, 'i') : null;

  // ---------- zip uitpakken ----------
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf);
    let e = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65558); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('geen zip');
    const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const out = [];
    for (let k = 0; k < n; k++) {
      if (p + 46 > u8.length || dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;
      if (!/\.srt$/i.test(name)) continue;
      const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
      let data = u8.subarray(start, start + csize);
      if (method === 8) {
        if (typeof DecompressionStream === 'undefined') throw new Error('uitpakken niet ondersteund');
        data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      } else if (method !== 0) continue;
      out.push({ name, data });
    }
    return out;
  }
  function decode(u8) {
    if (u8[0] === 0xFF && u8[1] === 0xFE) return new TextDecoder('utf-16le').decode(u8.subarray(2));
    if (u8[0] === 0xFE && u8[1] === 0xFF) return new TextDecoder('utf-16be').decode(u8.subarray(2));
    if (u8[0] === 0xEF && u8[1] === 0xBB && u8[2] === 0xBF) u8 = u8.subarray(3);
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch { try { return new TextDecoder('windows-1252').decode(u8); } catch { return new TextDecoder().decode(u8); } }
  }

  // ---------- srt ----------
  const ms = (h, m, s, f) => ((+h * 60 + +m) * 60 + +s) * 1000 + +String(f).padEnd(3, '0').slice(0, 3);
  function parseSrt(t) {
    const cues = [];
    for (const block of String(t).replace(/\r/g, '').replace(/^﻿/, '').split(/\n{2,}/)) {
      const lines = block.split('\n'), i = lines.findIndex(l => l.includes('-->')); if (i < 0) continue;
      const m = /(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})\s*-->\s*(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/.exec(lines[i]); if (!m) continue;
      const text = lines.slice(i + 1).join('\n').replace(/\{\\[^}]*\}/g, '').replace(/<(?!\/?[ibu]>)[^>]*>/gi, '').trim();
      if (!text) continue;
      cues.push({ s: ms(m[1], m[2], m[3], m[4]), e: ms(m[5], m[6], m[7], m[8]), text });
    }
    cues.sort((a, b) => a.s - b.s);
    return cues;
  }
  const p2 = (n, w = 2) => String(n).padStart(w, '0');
  const stamp = (t, sep) => { t = Math.max(0, Math.round(t)); return p2(Math.floor(t / 3600000)) + ':' + p2(Math.floor(t % 3600000 / 60000)) + ':' + p2(Math.floor(t % 60000 / 1000)) + sep + p2(t % 1000, 3); };
  const toSrt = (cues, k) => cues.map((c, i) => `${i + 1}\n${stamp(c.s * k, ',')} --> ${stamp(c.e * k, ',')}\n${c.text}\n`).join('\n');
  const toVtt = (cues, k) => 'WEBVTT\n\n' + cues.map(c => `${stamp(c.s * k, '.')} --> ${stamp(c.e * k, '.')}\n${c.text.replace(/&(?!amp;|lt;|gt;)/g, '&amp;')}\n`).join('\n');

  // ---------- kandidaten zoeken ----------
  const jget = async (url, headers) => {
    const r = await withTimeout(fetch(px(url), { headers, cache: 'no-store' }), 6000);
    if (r.status === 429) { const e = new Error('limiet'); e.limit = true; throw e; }
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };
  const titleOK = (a, b) => { a = norm(a); b = norm(b); return !a || !b || a === b || a.includes(b) || b.includes(a); };

  async function searchSubdl(it, se, lang, title) {
    const p = new URLSearchParams({ api_key: keyDl(), film_name: title, type: se ? 'tv' : 'movie', languages: lang.toUpperCase(), subs_per_page: '30', hi: '0', releases: '1' });
    if (se) { p.set('season_number', se.season); p.set('episode_number', se.ep); } else if (it.year) p.set('year', it.year);
    const j = await jget(DL_API + '?' + p.toString());
    if (!j || !j.status || !titleOK((j.results && j.results[0] && j.results[0].name) || '', title)) return [];
    const re = epRe(se);
    return (j.subtitles || []).filter(s => s.url && !s.full_season && (!se || s.episode == null || +s.episode === +se.ep || (re && re.test((s.release_name || '') + ' ' + (s.name || '')))))
      .map(s => ({ src: 'subdl', lang, url: s.url, name: String(s.release_name || s.name || ''), fps: s.fps || null }));
  }
  async function searchSubsource(it, se, lang, title) {
    const h = { 'X-API-Key': keySs(), Accept: 'application/json' };
    const q = new URLSearchParams({ searchType: 'text', q: title }); if (se) q.set('season', se.season);
    const sj = await jget(SS_API + '/movies/search?' + q.toString(), h);
    const list = (sj && (sj.data || sj.results)) || [];
    const t = norm(title);
    const hit = list.find(m => norm(m.title || m.name) === t && (!it.year || se || !(m.releaseYear || m.year) || Math.abs((m.releaseYear || m.year) - it.year) <= 1))
      || list.find(m => titleOK(m.title || m.name, title) && (!it.year || se || !(m.releaseYear || m.year) || Math.abs((m.releaseYear || m.year) - it.year) <= 1));
    const mid = hit && (hit.movieId || hit.id); if (!mid) return [];
    const L = { nl: 'dutch', en: 'english' }[lang] || lang;
    const j = await jget(SS_API + '/subtitles?' + new URLSearchParams({ movieId: mid, language: L, sort: 'rating', limit: '100' }).toString(), h);
    const re = epRe(se);
    return ((j && (j.data || j.subtitles)) || []).map(s => {
      const ri = s.releaseInfo || s.release_info || s.release_name || s.name || '';
      return { src: 'subsource', lang, id: s.subtitleId || s.id, name: Array.isArray(ri) ? ri.join(' ') : String(ri), hi: !!(s.hearingImpaired || s.hearing_impaired) };
    }).filter(s => s.id && !s.hi && (!re || re.test(s.name)));
  }

  /** Hoe goed past de releasenaam van de ondertitel bij het videobestand (bron, resolutie, codec, groep)? */
  const SRC = /^(bluray|bdrip|brrip|remux|web|webdl|webrip|hdtv|dvdrip|hdrip|amzn|nf|dsnp|hmax|atvp)$/, RES = /^(480p|576p|720p|1080p|2160p|4k)$/, COD = /^(x264|x265|h264|h265|hevc|avc|xvid|av1)$/;
  function nameScore(rel, file) {
    if (!rel || !file) return 0;
    const toks = s => norm(String(s).replace(/web[-. ]?dl/ig, 'webdl').replace(/blu[-. ]?ray/ig, 'bluray')).split(' ').filter(Boolean);
    const a = new Set(toks(rel)), b = toks(file); let sc = 0;
    for (const t of b) { if (!a.has(t)) continue; sc += RES.test(t) ? 1 : SRC.test(t) ? 1.5 : COD.test(t) ? .5 : 0; }
    const grp = /-([a-z0-9]+)(?:\.[a-z0-9]{2,4})?$/i.exec(String(file).replace(/\[[^\]]*\]$/, '').trim()); if (grp && a.has(grp[1].toLowerCase())) sc += 2.5;
    return sc;
  }
  const fileNameOf = url => { try { return decodeURIComponent(String(url || '').split('?')[0].split('/').pop()); } catch { return ''; } };

  // ---------- downloaden + voorbereiden ----------
  const mem = new Map();   // cand.key -> { text, prep }   (niet op het kandidaat-object zelf: dat wordt in de cache bewaard)
  const keyOf = c => c.src + '|' + (c.id || c.url);
  async function fetchText(c, se) {
    const m = mem.get(keyOf(c)) || {}; if (m.text) return m.text;
    let r;
    if (c.src === 'subdl') r = await withTimeout(fetch(px(DL_FILES + c.url), { cache: 'no-store' }), 8000);
    else r = await withTimeout(fetch(px(`${SS_API}/subtitles/${encodeURIComponent(c.id)}/download`), { headers: { 'X-API-Key': keySs() }, cache: 'no-store' }), 8000);
    if (!r.ok) { const e = new Error('HTTP ' + r.status); if (r.status === 429) e.limit = true; throw e; }
    const buf = await r.arrayBuffer(), u8 = new Uint8Array(buf);
    let data = u8;
    if (u8[0] === 0x50 && u8[1] === 0x4B) {
      const es = await unzip(buf); if (!es.length) throw new Error('geen .srt in zip');
      const re = epRe(se);
      data = ((re && es.find(x => re.test(x.name))) || es.sort((a, b) => b.data.length - a.data.length)[0]).data;
    }
    const text = decode(data); if (!/-->/.test(text)) throw new Error('geen ondertitel');
    mem.set(keyOf(c), { ...m, text });
    return text;
  }
  /** Tijden zo schalen dat de laatste regel binnen de film valt (25 ↔ 23,976 fps) als de duur bekend is. */
  function fit(cues, dur) {
    if (!cues.length) return { k: 1, ok: false };
    const last = cues[cues.length - 1].e / 1000;
    if (!dur || dur < 600) return { k: 1, ok: true, unknown: true };
    if (last <= dur * 1.003) return { k: 1, ok: last >= dur * .6 };
    for (const k of [23.976 / 25, 24 / 25, 23.976 / 24]) if (last * k <= dur * 1.003 && last * k >= dur * .6) return { k, ok: true, scaled: true };
    return { k: 1, ok: false };
  }
  async function prepare(c, se, dur) {
    const text = await fetchText(c, se);
    const m = mem.get(keyOf(c)); if (m.prep && m.prep.dur === (dur || 0)) return m.prep;
    const cues = parseSrt(text); if (cues.length < 5) throw new Error('lege ondertitel');
    const f = fit(cues, dur);
    const prep = { dur: dur || 0, cues, k: f.k, ok: f.ok, scaled: !!f.scaled, srt: toSrt(cues, f.k), vtt: toVtt(cues, f.k), first: cues[0].s * f.k, last: cues[cues.length - 1].e * f.k };
    m.prep = prep; mem.set(keyOf(c), m);
    return prep;
  }

  /** Alle kandidaten uit SubDL + SubSource, het best passend eerst. Elk: { src, lang, id|url, name, score }. */
  async function find({ it, se, lang, fileName, dur }) {
    const title = cleanTitle(it.title);
    const res = await Promise.allSettled([searchSubdl(it, se, lang, title), searchSubsource(it, se, lang, title)]);
    const seen = new Set(), cands = [];
    for (const r of res) if (r.status === 'fulfilled') for (const c of r.value) { const k = keyOf(c); if (!seen.has(k)) { seen.add(k); c.score = nameScore(c.name, fileName); cands.push(c); } }
    if (!cands.length) { const lim = res.find(r => r.status === 'rejected' && r.reason && r.reason.limit); if (lim) throw lim.reason; return []; }
    cands.sort((a, b) => b.score - a.score);
    // de beste vijf downloaden en onderling vergelijken (begin en einde van de dialoog)
    // (max. 3 downloaden en hooguit 6 s wachten: wat dan binnen is telt mee)
    const top = cands.slice(0, 3), prepped = [];
    await Promise.race([Promise.all(top.map(async c => { try { prepped.push({ c, p: await prepare(c, se, dur) }); } catch {} })), new Promise(r => setTimeout(r, 6000))]);
    for (const x of prepped.slice()) {
      const sup = prepped.filter(y => y !== x && Math.abs(y.p.first - x.p.first) <= 4000 && Math.abs(y.p.last - x.p.last) <= 8000).length;
      x.c.support = sup;
      x.c.score += Math.min(sup, 3) * 1.5 + (x.p.ok ? (x.p.scaled ? 1 : 2) : -3) + (!se && x.p.cues.length < 150 ? -2 : 0);
    }
    for (const c of top) if (!prepped.some(x => x.c === c)) c.score -= 4;   // download of lezen mislukt
    cands.sort((a, b) => b.score - a.score);
    return cands.map(c => ({ src: c.src, lang: c.lang, id: c.id, url: c.url, name: c.name, score: Math.round(c.score * 10) / 10, support: c.support || 0 }));
  }

  window.kxSubs = { find, prepare, fileNameOf, label: c => c.src === 'subdl' ? 'SubDL' : 'SubSource', _t: { unzip, decode, parseSrt, toSrt, toVtt, nameScore, fit, epRe } };
})();
