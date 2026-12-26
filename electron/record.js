// Opnemen van live tv (directe .ts-streams en HLS .m3u8): handmatig of gepland vanuit de gids.
// Alle opnames staan in een lijst (recordings.json); geplande opnames starten vanzelf zolang Kino-X draait
// (ook als het venster dicht is: dan blijft Kino-X in het systeemvak, zie main.js).
const fs = require('fs');
const path = require('path');

const UA = { 'User-Agent': 'KinoX' };
const MAX_OPEN_MS = 6 * 3600e3;                  // zonder einde: nooit langer dan 6 uur
let storeFile = '', recDir = '', onChange = () => {}, onEnd = () => {};
let items = [];
const runs = new Map();                          // id -> { ac, stop, got }
const timers = new Map();                        // id -> timeout van de geplande start

const safe = n => String(n || 'opname').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'opname';
const nowS = () => Date.now() / 1000;
const direct = u => String(u || '').replace(/^(https?:\/\/.+?\/live\/[^/]+\/[^/]+\/[^/.?]+)\.m3u8$/i, '$1.ts');   // Xtream: directe .ts-stream
const sleep = (ms, over) => new Promise(res => { let t = 0; const iv = setInterval(() => { t += 250; if (t >= ms || (over && over())) { clearInterval(iv); res(); } }, 250); });

function newFile(title) {
  fs.mkdirSync(recDir, { recursive: true });
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const base = `${safe(title)} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
  let f = path.join(recDir, base + '.ts');
  for (let n = 2; fs.existsSync(f); n++) f = path.join(recDir, `${base} (${n}).ts`);
  return f;
}

function load() { try { const j = JSON.parse(fs.readFileSync(storeFile, 'utf8')); items = Array.isArray(j) ? j : []; } catch { items = []; } }
function save() { try { fs.mkdirSync(path.dirname(storeFile), { recursive: true }); fs.writeFileSync(storeFile, JSON.stringify(items)); } catch {} try { onChange(); } catch {} }

function init(o) {
  storeFile = o.storeFile; recDir = o.dir; onChange = o.onChange || onChange; onEnd = o.onEnd || onEnd;
  load();
  for (const it of items) {                      // een vorige sessie die ineens stopte
    if (it.status === 'recording') { let len = 0; try { len = fs.statSync(it.file).size; } catch {} it.status = len > 0 ? 'done' : 'error'; it.size = len; it.msg = len > 0 ? 'Onderbroken (Kino-X werd afgesloten)' : 'Opname onderbroken'; }
  }
  save(); rescheduleAll();
}

function rescheduleAll() {
  for (const it of items) if (it.status === 'planned') schedule(it);
}

function schedule(it) {
  clearTimeout(timers.get(it.id)); timers.delete(it.id);
  if (it.status !== 'planned') return;
  if (it.end && it.end <= nowS()) { it.status = 'missed'; it.msg = 'Gemist: Kino-X stond niet aan'; save(); return; }
  const delay = it.start * 1000 - Date.now();
  if (delay <= 1500) { run(it); return; }
  timers.set(it.id, setTimeout(() => schedule(it), Math.min(delay, 2 ** 31 - 1)));
}

function add(o) {
  if (!o || !/^https?:/i.test(o.url || '')) return { ok: false, msg: 'Geen geldig stream-adres' };
  const start = +o.start || nowS(), end = +o.end || 0;
  if (end && end <= start) return { ok: false, msg: 'Ongeldige tijden' };
  const have = o.ps ? items.find(x => x.url === o.url && +x.ps === +o.ps && (x.status === 'planned' || x.status === 'recording')) : null;
  if (have) return { ok: true, id: have.id };
  const it = { id: 'r' + Date.now() + Math.floor(Math.random() * 1000), title: String(o.title || 'Opname'), url: o.url, start, end, ps: +o.ps || 0, pe: +o.pe || 0,
    status: 'planned', file: '', size: 0, msg: '', created: Math.floor(nowS()) };
  items.push(it); save(); schedule(it);
  return { ok: true, id: it.id };
}

/** Handmatig opnemen vanuit de speler: nu starten, doorgaan tot je stopt. */
function manual(o) {
  const r = add({ url: o && o.url, title: o && o.title, start: nowS(), end: 0 });
  if (r.ok) { const it = items.find(x => x.id === r.id); r.file = it && it.file; }
  return r;
}

function stop(id) { const r = runs.get(id); if (!r) return false; r.stop = true; try { r.ac && r.ac.abort(); } catch {} return true; }

function remove(id, deleteFile) {
  stop(id); clearTimeout(timers.get(id)); timers.delete(id);
  const it = items.find(x => x.id === id);
  if (it && deleteFile && it.file) { try { fs.unlinkSync(it.file); } catch {} }
  items = items.filter(x => x.id !== id); save();
  return true;
}

function list() {
  return items.map(it => {
    const o = { ...it };
    if (it.status === 'recording') { const r = runs.get(it.id); if (r) o.size = r.got; }
    if (it.status === 'done' && it.file && !fs.existsSync(it.file)) o.gone = true;
    return o;
  });
}

const counts = () => ({ busy: items.filter(i => i.status === 'recording').length, planned: items.filter(i => i.status === 'planned').length });
const stopAll = () => { for (const id of [...runs.keys()]) stop(id); };

async function copyDirect(url, run, write, over) {
  const ac = new AbortController(); run.ac = ac;
  const r = await fetch(url, { signal: ac.signal, redirect: 'follow', headers: UA });
  if (!r.ok || !r.body) throw new Error('HTTP ' + r.status + ([401, 403, 458, 509].includes(r.status) ? ' (te veel verbindingen of geen toegang?)' : ''));
  for await (const chunk of r.body) { await write(chunk); if (over()) { ac.abort(); break; } }
}

async function copyHls(list, run, write, over) {
  const get = async u => {
    const ac = new AbortController(); run.ac = ac;
    const r = await fetch(u, { signal: ac.signal, redirect: 'follow', headers: UA });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r;
  };
  const text = async u => (await get(u)).text();
  let pl = list, body = await text(pl);
  if (body.includes('#EXT-X-STREAM-INF')) {      // hoofdlijst: de variant met de hoogste bandbreedte
    const ls = body.split(/\r?\n/); let best = null, bw = -1;
    for (let i = 0; i < ls.length; i++) {
      if (!ls[i].startsWith('#EXT-X-STREAM-INF')) continue;
      const b = +((/BANDWIDTH=(\d+)/.exec(ls[i]) || [])[1]) || 0;
      for (let j = i + 1; j < ls.length; j++) { const l = ls[j].trim(); if (!l || l.startsWith('#')) continue; if (b > bw) { bw = b; best = l; } break; }
    }
    if (!best) throw new Error('lege HLS-lijst');
    pl = new URL(best, pl).href; body = await text(pl);
  }
  const seen = new Set(); let lastNew = Date.now();
  while (!over()) {
    if (/#EXT-X-KEY:[^\n]*METHOD=AES/.test(body)) throw Object.assign(new Error('versleutelde HLS-zender kan niet opgenomen worden'), { fatal: true });
    if (body.includes('#EXT-X-MAP')) throw Object.assign(new Error('deze HLS-zender (fMP4) kan niet opgenomen worden'), { fatal: true });
    const td = +((/#EXT-X-TARGETDURATION:(\d+)/.exec(body) || [])[1]) || 6;
    let fresh = 0;
    for (const line of body.split(/\r?\n/)) {
      const l = line.trim(); if (!l || l.startsWith('#')) continue;
      const seg = new URL(l, pl).href; if (seen.has(seg)) continue;
      seen.add(seg); fresh++;
      const r = await get(seg);
      for await (const chunk of r.body) { await write(chunk); if (over()) return; }
      if (over()) return;
    }
    if (body.includes('#EXT-X-ENDLIST')) return;
    if (fresh) lastNew = Date.now(); else if (Date.now() - lastNew > 60000) throw new Error('geen nieuwe beelden meer van de zender');
    await sleep(td * 500, over); if (over()) return;
    body = await text(pl); if (seen.size > 5000) seen.clear();
  }
}

async function run(it) {
  if (runs.has(it.id)) return;
  const r = { ac: null, stop: false, got: 0 }; runs.set(it.id, r);
  const t0 = Date.now(), over = () => r.stop || (it.end ? Date.now() >= it.end * 1000 : Date.now() - t0 >= MAX_OPEN_MS);
  let file = '', ws = null, msg = '';
  try {
    file = newFile(it.title);
    it.status = 'recording'; it.file = file; it.size = 0; it.msg = ''; save();
    ws = fs.createWriteStream(file);
    let werr = null; ws.on('error', e => { werr = e; });
    const write = chunk => { if (werr) throw werr; r.got += chunk.length; return ws.write(chunk) ? null : new Promise(res => ws.once('drain', res)); };
    const url = direct(it.url), hls = /\.m3u8([?#]|$)/i.test(url);
    let fails = 0;
    while (!over()) {
      const before = r.got;
      try { await (hls ? copyHls(url, r, write, over) : copyDirect(url, r, write, over)); }
      catch (e) { if (over()) break; msg = (e && e.message) || String(e); if (e && e.fatal) break; }
      if (over()) break;
      if (r.got > before) { fails = 0; msg = ''; } else if (++fails >= 6) break;
      await sleep(r.got > before ? 1500 : 4000, over);
    }
  } catch (e) { msg = (e && e.message) || String(e); }
  finally {
    if (ws) await new Promise(res => ws.end(res));
    runs.delete(it.id);
    let len = 0; try { len = file ? fs.statSync(file).size : 0; } catch {}
    if (len > 0) { it.status = 'done'; it.size = len; it.msg = r.got > 0 && msg ? 'Gedeeltelijk: ' + msg : ''; }
    else { try { if (file) fs.unlinkSync(file); } catch {} it.status = 'error'; it.file = ''; it.msg = msg || 'Geen beeld ontvangen'; }
    save();
    try { onEnd(it, r.got); } catch {}
  }
}

module.exports = { init, add, manual, stop, stopAll, remove, list, counts, rescheduleAll };
