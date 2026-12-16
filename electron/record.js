// Opnemen van live tv (directe streams, bijv. .ts): schrijft de stream naar een bestand tot je stopt.
const fs = require('fs');
const path = require('path');

const runs = new Map();   // id -> { ac, file, got }
const safe = n => String(n || 'opname').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'opname';

async function start(dir, o, onEnd) {
  if (!o || !/^https?:/i.test(o.url || '')) return { ok: false, msg: 'Geen geldig stream-adres' };
  if (/\.m3u8(\?|$)/i.test(o.url)) return { ok: false, msg: 'Dit is een HLS-zender (m3u8); opnemen kan alleen bij directe streams' };
  fs.mkdirSync(dir, { recursive: true });
  const d = new Date(), p = n => String(n).padStart(2, '0');
  const file = path.join(dir, `${safe(o.title)} ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}.ts`);
  const ac = new AbortController();
  const r = await fetch(o.url, { signal: ac.signal, redirect: 'follow' });
  if (!r.ok || !r.body) return { ok: false, msg: 'HTTP ' + r.status };
  const id = String(Date.now()) + Math.floor(Math.random() * 1000), run = { ac, file, got: 0 };
  runs.set(id, run);
  const ws = fs.createWriteStream(file);
  (async () => {
    try {
      for await (const chunk of r.body) {
        run.got += chunk.length;
        if (!ws.write(chunk)) await new Promise(res => ws.once('drain', res));
      }
    } catch {}
    finally {
      await new Promise(res => ws.end(res));
      runs.delete(id);
      try { onEnd && onEnd(id, file, run.got); } catch {}
    }
  })();
  return { ok: true, id, file };
}
const stop = id => { const r = runs.get(id); if (r) r.ac.abort(); return !!r; };
const stopAll = () => { for (const r of runs.values()) r.ac.abort(); };
module.exports = { start, stop, stopAll };
