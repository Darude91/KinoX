// Windows-app: laadt de web-app zonder browserbeperkingen (geen CORS, http-streams toegestaan)
// en kan streams doorgeven aan een externe speler (VLC, mpv, MPC-HC, PotPlayer, …).
const { app, BrowserWindow, shell, ipcMain, dialog, screen, Tray, Menu, nativeImage, powerSaveBlocker, powerMonitor } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// Instellingen/geschiedenis staan in de oude gebruikersmap (van vóór de naam Kino-X): zo blijven ze behouden
try { app.setPath('userData', path.join(app.getPath('appData'), 'Kijkdoos')); } catch {}

// Ingebouwde mpv: mpv tekent in een apart, door Kino-X aangestuurd (niet-Chromium) hostvenster, zodat Kino-X gewoon
// met hardwareversnelling kan blijven tekenen. De oude methode (hardwareversnelling van Kino-X uitzetten via een vlag)
// is niet meer nodig: een eventuele oude vlag wordt hier opgeruimd.
const embedSwFlag = () => path.join(app.getPath('userData'), 'embed-sw.flag');
try { fs.rmSync(embedSwFlag(), { force: true }); } catch {}
ipcMain.handle('kd:embedSw', () => ({ ok: true }));

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 840, minWidth: 420, minHeight: 500,
    backgroundColor: '#07080f', autoHideMenuBar: true, title: 'Kino-X',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      webSecurity: false, allowRunningInsecureContent: true, contextIsolation: true,
      preload: path.join(__dirname, 'preload.js'),
    },
  });
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  // De app draait vanaf een bestand (geen http-herkomst); YouTube's ingebouwde speler eist een herkomst (anders "fout 153")
  win.webContents.session.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/embed/*'] }, (d, cb) => { d.requestHeaders['Referer'] = 'https://kinox.app/'; cb({ requestHeaders: d.requestHeaders }); });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // F11 = volledig scherm
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
  });
}

// ---------- Externe spelers ----------
const REL = [
  ['VLC', 'VideoLAN\\VLC\\vlc.exe'], ['mpv', 'mpv\\mpv.exe'], ['mpv.net', 'mpv.net\\mpvnet.exe'],
  ['MPC-HC', 'MPC-HC\\mpc-hc64.exe'], ['MPC-BE', 'MPC-BE x64\\mpc-be64.exe'],
  ['PotPlayer', 'DAUM\\PotPlayer\\PotPlayerMini64.exe'], ['PotPlayer', 'PotPlayer\\PotPlayerMini64.exe'],
];
function detectPlayers() {
  const found = new Map();
  const add = (name, p) => { try { if (p && fs.existsSync(p) && !found.has(p.toLowerCase())) found.set(p.toLowerCase(), { name, path: p }); } catch {} };
  const drives = [];
  for (let c = 67; c <= 90; c++) { const d = String.fromCharCode(c) + ':\\'; try { if (fs.existsSync(d)) drives.push(d); } catch {} }
  for (const d of drives) for (const [name, rel] of REL) {
    add(name, d + 'Program Files\\' + rel); add(name, d + 'Program Files (x86)\\' + rel);
    if (name === 'mpv') { add(name, d + 'mpv\\mpv.exe'); add(name, d + 'Programs\\mpv\\mpv.exe'); }
  }
  // Meegeleverde mpv (in de installer / portable .exe) gaat voor
  add('mpv', path.join(process.resourcesPath || '', 'mpv', 'mpv.exe'));
  add('mpv', path.join(__dirname, '..', 'build', 'mpv', 'mpv.exe'));   // ontwikkelmodus (npm start)
  const home = os.homedir(), local = process.env.LOCALAPPDATA || '';
  add('mpv', path.join(home, 'scoop', 'apps', 'mpv', 'current', 'mpv.exe'));
  add('mpv', path.join(local, 'Microsoft', 'WinGet', 'Links', 'mpv.exe'));
  add('mpv', 'C:\\ProgramData\\chocolatey\\bin\\mpv.exe');
  for (const dir of (process.env.PATH || '').split(path.delimiter)) {
    if (!dir) continue;
    add('mpv', path.join(dir, 'mpv.exe')); add('VLC', path.join(dir, 'vlc.exe'));
  }
  // mpv eerst (standaardspeler), daarna de rest in gevonden volgorde
  const all = [...found.values()];
  return [...all.filter(p => /^mpv/i.test(p.name)), ...all.filter(p => !/^mpv/i.test(p.name))];
}

function splitArgs(s) {
  const out = []; const re = /"([^"]*)"|(\S+)/g; let m;
  while ((m = re.exec(s || ''))) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

function writePlaylist(items) {
  const dir = path.join(os.tmpdir(), 'kinox');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `lijst-${Date.now()}.m3u`);
  const clean = t => String(t || '').replace(/[\r\n]+/g, ' ');
  fs.writeFileSync(file, '#EXTM3U\n' + items.map(i => `#EXTINF:-1,${clean(i.title)}\n${clean(i.url)}\n`).join(''), 'utf8');
  return file;
}
function cleanTemp() {
  const dir = path.join(os.tmpdir(), 'kinox');
  try { for (const f of fs.readdirSync(dir)) { const p = path.join(dir, f); if (Date.now() - fs.statSync(p).mtimeMs > 12 * 3600e3) fs.unlinkSync(p); } } catch {}
}

// ---------- Ingebouwde mpv: mpv tekent in een venster dat precies over Kino-X ligt (--wid) ----------
// Het hostvenster is eigendom van het hoofdvenster: het beweegt, schaalt, minimaliseert en gaat volledig scherm mee,
// zodat mpv voelt als de speler van de app zelf. Toetsen gaan via mpv's IPC-pijp naar mpv; Esc/Backspace = terug.
let embedRun = null;
function embedLua() {
  const lua = path.join(os.tmpdir(), 'kinox', 'kd-embed.lua'); fs.mkdirSync(path.dirname(lua), { recursive: true });
  fs.writeFileSync(lua, [
    'local function back() mp.command("quit") end',
    'mp.add_forced_key_binding("ESC", "kd-esc", function() if mp.get_property_bool("fullscreen") then mp.set_property_bool("fullscreen", false) else back() end end)',
    'mp.add_forced_key_binding("BS", "kd-back", back)',
    'mp.add_forced_key_binding("MBTN_BACK", "kd-mback", back)',
    'mp.add_forced_key_binding("MBTN_LEFT_DBL", "kd-dbl", function() mp.commandv("cycle", "fullscreen") end)',
    'local shown = false',
    'mp.register_event("file-loaded", function()',
    '  if shown then return end; shown = true',
    '  mp.osd_message("Esc of Backspace = terug naar Kino-X   ·   F = volledig scherm", 4)',
    'end)', ''].join('\n'));
  return lua;
}
function killRun(r) { if (!r) return; r.killed = true; try { r.proc && r.proc.kill(); } catch {} }
function closeEmbed() {
  const r = embedRun; if (!r) return; embedRun = null;
  try { r.sock && r.sock.destroy(); } catch {}
  r.unhook();
  try { r.put && r.put('quit'); } catch {}
  try { setTimeout(() => { try { r.host.kill(); } catch {} }, 300); } catch {}
  try { if (!r.parent.isDestroyed()) { r.parent.focus(); r.parent.webContents.focus(); } } catch {}
}
// "Ingebouwd": mpv draait als gewoon (los) venster, maar randloos en precies over het Kino-X-venster. Zo ziet het
// beeld en de bediening (voortgangsbalk, spoelen, pauzeren) er hetzelfde uit als in losse mpv, en blijft de
// hardwareversnelling van mpv en van Kino-X aan. Sluit mpv, dan is Kino-X weer zichtbaar.
async function startEmbed(parent, token) {
  if (embedRun) { killRun(embedRun); closeEmbed(); }
  const b = screen.dipToScreenRect(parent, parent.getContentBounds());   // Electron werkt in DIP, mpv in echte pixels
  const onClose = () => { killRun(run); closeEmbed(); };
  parent.on('closed', onClose);
  const unhook = () => { parent.removeListener('closed', onClose); };
  const run = embedRun = { parent, host: null, put: null, unhook, proc: null, sock: null, connect() {} };
  run.geometry = ['--no-border', '--force-window-position', '--geometry=' + Math.max(1, b.width) + 'x' + Math.max(1, b.height) + '+' + Math.max(0, b.x) + '+' + Math.max(0, b.y),
    ...(parent.isFullScreen() ? ['--fs'] : [])];
  return run;
}
app.on('before-quit', () => { killRun(embedRun); });


// ---- Koppelen via de telefoon: tijdelijke invulpagina in het lokale netwerk ----
const http = require('http');
let pairSrv = null, pairPin = '', pairHtml = '', pairBad = 0, pairInbox = [];
function lanIp() {
  let fb = '';
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const a of list || []) {
    if (a.family !== 'IPv4' || a.internal || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address)) continue;
    if (/^(wi-?fi|wlan|eth|ethernet)/i.test(name)) return a.address;
    if (!fb) fb = a.address;
  }
  return fb;
}
function pairStop() { try { if (pairSrv) pairSrv.close(); } catch {} pairSrv = null; pairHtml = ''; pairPin = ''; }
ipcMain.handle('kd:pairStart', (_e, o) => new Promise(resolve => {
  pairStop(); const ip = lanIp(); if (!ip) return resolve({ url: '' });
  pairHtml = String((o && o.html) || ''); pairPin = String((o && o.pin) || ''); pairBad = 0; pairInbox = [];
  pairSrv = http.createServer((req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(body); };
    if (req.method === 'POST' && req.url.startsWith('/add')) {
      const chunks = []; let n = 0;
      req.on('data', c => { n += c.length; if (n > 16384) { send(413, 'application/json', '{"ok":false}'); req.destroy(); } else chunks.push(c); });
      req.on('end', () => {
        if (res.writableEnded) return;
        if (pairBad >= 5) return send(429, 'application/json', '{"ok":false}');
        try {
          const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (!pairPin || String(j.pin) !== pairPin) { pairBad++; return send(403, 'application/json', '{"ok":false}'); }
          delete j.pin; pairInbox.push(JSON.stringify(j)); send(200, 'application/json', '{"ok":true}');
        } catch { send(400, 'application/json', '{"ok":false}'); }
      });
    } else if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) send(200, 'text/html; charset=utf-8', pairHtml);
    else send(404, 'text/plain', '');
  });
  pairSrv.on('error', () => resolve({ url: '' }));
  pairSrv.listen(0, '0.0.0.0', () => resolve({ url: 'http://' + ip + ':' + pairSrv.address().port + '/?k=' + pairPin }));
}));
ipcMain.handle('kd:pairPoll', () => ({ items: pairInbox.splice(0) }));
ipcMain.handle('kd:pairStop', () => { pairStop(); return true; });

const rec = require('./record');
const recDir = () => path.join(app.getPath('videos'), 'KinoX opnames');
const sendAll = (ch, d) => { for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send(ch, d); } catch {} } };
ipcMain.handle('kd:recStart', (_e, o) => { try { return rec.manual(o); } catch (err) { return { ok: false, msg: (err && err.message) || 'mislukt' }; } });   // opnemen vanuit de speler
ipcMain.handle('kd:recStop', (_e, id) => rec.stop(id));
ipcMain.handle('kd:recAdd', (_e, o) => { try { return rec.add(o); } catch (err) { return { ok: false, msg: (err && err.message) || 'mislukt' }; } });   // plannen vanuit de gids
ipcMain.handle('kd:recList', () => rec.list());
ipcMain.handle('kd:recRemove', (_e, o) => rec.remove(o && o.id, !!(o && o.deleteFile)));
ipcMain.handle('kd:recPlay', async (_e, f) => { try { if (!f || !fs.existsSync(f)) return 'Bestand niet gevonden'; return (await shell.openPath(f)) || ''; } catch (err) { return (err && err.message) || 'mislukt'; } });
ipcMain.handle('kd:recFolder', () => { try { fs.mkdirSync(recDir(), { recursive: true }); } catch {} return shell.openPath(recDir()); });
app.on('before-quit', () => { try { rec.stopAll(); } catch {} });

// Geplande opnames moeten doorgaan als je het venster sluit: Kino-X blijft dan in het systeemvak (naast de klok) draaien,
// en houdt Windows wakker zolang er een opname loopt. Zodra er niets meer bezig of gepland is, sluit Kino-X zelf af.
let tray = null, quitting = false, sleepBlock = null, trayHinted = false;
app.on('before-quit', () => { quitting = true; });
const recPending = () => { const n = rec.counts(); return n.busy + n.planned > 0; };
function showApp() { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.show(); w.focus(); } else { createWindow(); setTimeout(recChanged, 800); } }
function recChanged() {
  const n = rec.counts();
  try {
    if (n.busy > 0 && sleepBlock === null) sleepBlock = powerSaveBlocker.start('prevent-app-suspension');
    else if (n.busy === 0 && sleepBlock !== null) { powerSaveBlocker.stop(sleepBlock); sleepBlock = null; }
  } catch {}
  if (!BrowserWindow.getAllWindows().length && app.isReady() && !quitting) {          // venster is dicht: alleen de opnames houden Kino-X nog open
    if (!recPending()) { if (tray) { tray.destroy(); tray = null; } app.quit(); return; }
    if (!tray) {
      try { tray = new Tray(nativeImage.createFromPath(path.join(__dirname, '..', 'www', 'icons', 'icon-192.png')).resize({ width: 16, height: 16 })); tray.on('click', showApp); } catch { tray = null; }
      if (tray && !trayHinted) { trayHinted = true; try { tray.displayBalloon({ title: 'Kino-X blijft draaien', content: 'Er zijn opnames bezig of gepland. Rechtsklik op dit pictogram om Kino-X af te sluiten.' }); } catch {} }
    }
    if (tray) {
      tray.setToolTip(`Kino-X — ${n.busy} opname${n.busy === 1 ? '' : 's'} bezig, ${n.planned} gepland`);
      tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Kino-X openen', click: showApp }, { label: `${n.busy} bezig · ${n.planned} gepland`, enabled: false }, { type: 'separator' }, { label: 'Afsluiten (opnames stoppen)', click: () => app.quit() }]));
    }
  } else if (tray) { tray.destroy(); tray = null; }
}
const subPathOf = token => path.join(os.tmpdir(), 'kinox', 'sub-' + String(token).replace(/[^\w-]/g, '') + '.srt');
ipcMain.handle('kd:subReady', (_e, o) => {
  try {
    if (!o || !o.token || !o.text) return false;
    const f = subPathOf(o.token), tmp = f + '.part';
    fs.writeFileSync(f + '.lang', String(o.lang || 'nl'), 'utf8');
    fs.writeFileSync(tmp, String(o.text), 'utf8'); fs.renameSync(tmp, f);   // pas zichtbaar als hij compleet is
    return true;
  } catch { return false; }
});
ipcMain.handle('kd:detectPlayers', () => detectPlayers());
ipcMain.handle('kd:browsePlayer', async () => {
  const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() || undefined,
    { title: 'Kies een mediaspeler', properties: ['openFile'], filters: [{ name: 'Programma', extensions: ['exe'] }] });
  return r.canceled ? null : r.filePaths[0];
});
/**
 * Start de speler. Bij meerdere afleveringen wordt een afspeellijst (.m3u) geopend, beginnend bij de
 * gekozen aflevering; VLC, mpv, MPC-HC en PotPlayer spelen die vanzelf achter elkaar af.
 */
ipcMain.handle('kd:openPlayer', async (evt, o) => {
  let exe = o && o.path;
  if (!exe || !fs.existsSync(exe)) {
    // Bewaard pad klopt niet meer (bijv. de portable .exe pakt mpv bij elke start in een andere tijdelijke map uit,
    // of de speler is verwijderd): val terug op de meegeleverde/gevonden mpv in plaats van te stoppen.
    const alt = detectPlayers()[0];
    if (!alt) return { ok: false, msg: 'Speler niet gevonden: ' + exe };
    exe = alt.path;
  }
  const list = Array.isArray(o.playlist) && o.playlist.length ? o.playlist : [{ url: o.url, title: o.title }];
  const multi = list.length > 1;
  const target = multi ? writePlaylist(list) : o.url;
  const tokens = splitArgs(o.args);
  const sub = t => t.replace(/\{url\}/g, target).replace(/\{title\}/g, o.title || '');
  const argv = tokens.map(sub);
  let subEnv = {};
  let introOut = '';
  if (!tokens.some(t => t.includes('{url}'))) argv.push(target);
  const base = path.basename(exe).toLowerCase();
  if (!multi && /^mpv/.test(base) && o.title) argv.unshift('--force-media-title=' + o.title);
  // Ondertitel van OpenSubtitles: mpv kan een URL aan; VLC heeft een bestand nodig
  // Ondertitel uit een zip (SubDL/SubSource): Kino-X geeft de tekst mee; wij zetten hem als bestand klaar
  let subFile = '';
  if (o.subLater && /^mpv/.test(base) && o.token) {
    // de app zoekt de ondertitel nog; hij komt als bestand op dit pad (zie kd:subReady) en het Lua-script voegt hem toe als nodig
    try { subFile = subPathOf(o.token); fs.mkdirSync(path.dirname(subFile), { recursive: true }); try { fs.unlinkSync(subFile); } catch {} o.subUrl = subFile; } catch { subFile = ''; }
  } else if (o.subText) {
    try { subFile = path.join(os.tmpdir(), 'kinox', 'sub-' + Date.now() + '.srt'); fs.mkdirSync(path.dirname(subFile), { recursive: true }); fs.writeFileSync(subFile, String(o.subText), 'utf8'); o.subUrl = subFile; } catch { subFile = ''; }
  }
  if (o.subUrl) {
    if (/^mpv/.test(base)) {
      // OpenSubtitles als terugval: een klein Lua-script kijkt 30 s na het starten of er een Nederlands spoor is en voegt anders de OpenSubtitles-ondertitel toe
      // (--sub-file zou altijd voorrang krijgen op ingebouwde sporen)
      try {
        const lua = path.join(os.tmpdir(), 'kinox', 'kd-sub.lua'); fs.mkdirSync(path.dirname(lua), { recursive: true });
        fs.writeFileSync(lua, [
          'local url = os.getenv("KD_SUB_URL")',
          'local lang = os.getenv("KD_SUB_LANG") or "nl"',
          'local function ready(p)',
          '  if p:find("^https?://") then return true end',
          '  local f = io.open(p, "rb"); if not f then return false end',
          '  local n = f:seek("end"); f:close(); return n and n > 0',
          'end',
          'local function lang_of()',
          '  local f = io.open(url .. ".lang", "rb"); if not f then return lang end',
          '  local l = f:read("*l"); f:close(); return (l and l ~= "") and l or lang',
          'end',
          'local function dutch(t)',
          '  local s = ((t.lang or "") .. " " .. (t.title or "")):lower()',
          '  return s:find("^nl") or s:find("nld") or s:find("dut") or s:find("nederland") or s:find("flemish") or s:find("vlaams")',
          'end',
          'if url and url ~= "" then',
          '  mp.register_event("file-loaded", function()',
          '    if (mp.get_property_number("playlist-pos") or 0) > 0 then return end',
          '    mp.add_timeout(3, function()',
          '      local any = false',
          '      for _, t in ipairs(mp.get_property_native("track-list") or {}) do',
          '        if t.type == "sub" then any = true; if dutch(t) then return end end',
          '      end',
          '      local function go()',
          '        local l = lang_of()',
          '        if any and l ~= "nl" then return end',
          '        mp.commandv("sub-add", url, "select", "OpenSubtitles", l)',
          '      end',
          '      if ready(url) then go(); return end',
          '      local tries = 0',
          '      local tm; tm = mp.add_periodic_timer(1, function()',
          '        tries = tries + 1',
          '        if ready(url) then tm:kill(); go() elseif tries > 90 then tm:kill() end',
          '      end)',
          '    end)',
          '  end)',
          'end', ''
        ].join('\n'));
        argv.unshift('--scripts-append=' + lua); subEnv = { KD_SUB_URL: o.subUrl, KD_SUB_LANG: o.subLang || 'nl' };
      } catch {}
    }
    else if (/^vlc/.test(base)) {
      try {
        if (subFile) argv.unshift('--sub-file=' + subFile); else { const r = await fetch(o.subUrl); if (r.ok) { const f = path.join(os.tmpdir(), 'kinox', 'sub-' + Date.now() + '.srt'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); argv.unshift('--sub-file=' + f); } }
      } catch {}
    }
  }
  // Voortgang: een Lua-script schrijft per bestand positie/duur/uitgekeken weg; na afloop geven we dat door aan de app (gezien-vinkjes, verder kijken)
  let trackFile = null;
  if (/^mpv/.test(base) && !o.live && o.token) {
    try {
      const dir = path.join(os.tmpdir(), 'kinox'); fs.mkdirSync(dir, { recursive: true });
      const lua = path.join(dir, 'kd-track.lua'); trackFile = path.join(dir, 'track-' + o.token + '.tsv');
      fs.writeFileSync(lua, String.raw`local file = os.getenv("KD_TRACK_FILE")
if file and file ~= "" then
  local rec, order, last = {}, {}, nil
  local function snap()
    local p = mp.get_property("path"); if not p then return end
    local pos, dur = mp.get_property_number("time-pos"), mp.get_property_number("duration")
    if not pos then return end
    if not rec[p] then rec[p] = { done = false }; table.insert(order, p) end
    rec[p].pos = pos; rec[p].dur = dur or 0; last = p
  end
  local function flush()
    local f = io.open(file, "w"); if not f then return end
    for _, p in ipairs(order) do local r = rec[p]; f:write(p, "	", string.format("%.0f", r.pos or 0), "	", string.format("%.0f", r.dur or 0), "	", r.done and "1" or "0", "\n") end
    f:close()
  end
  mp.add_periodic_timer(5, function() snap(); flush() end)
  mp.register_event("end-file", function(ev)
    snap()
    if ev and ev.reason == "eof" and last and rec[last] then rec[last].done = true end
    flush()
  end)
  mp.register_event("shutdown", function() snap(); flush() end)
end
`);
      argv.unshift('--scripts-append=' + lua); subEnv = { ...subEnv, KD_TRACK_FILE: trackFile };
    } catch { trackFile = null; }
  }
  // Intro overslaan (series, toets i) en opnemen van live tv (toets r) in mpv
  if (/^mpv/.test(base) && (o.live || o.intro)) {
    try {
      const dir = path.join(os.tmpdir(), 'kinox'); fs.mkdirSync(dir, { recursive: true });
      const lua = path.join(dir, 'kd-extra.lua');
      fs.writeFileSync(lua, String.raw`local function num(n, d) return tonumber(os.getenv(n) or "") or d end
if os.getenv("KD_INTRO") == "1" then
  local secs, iend = num("KD_INTRO_SECS", 85), num("KD_INTRO_END", 0)
  local out = os.getenv("KD_INTRO_OUT") or ""
  local lastp, seekfrom, land, learned, pending, btn_at, t0 = nil, nil, nil, false, false, -10, 0
  local function chapter_end(pos)
    local chs = mp.get_property_native("chapter-list") or {}
    for i = 1, #chs - 1 do
      local t = (chs[i].title or ""):lower()
      if (t:find("intro") or t:find("opening") or t:find("titelmuziek") or t:match("^op%d*$")) and pos < chs[i + 1].time - 1 then return chs[i + 1].time end
    end
    return nil
  end
  local function skip()
    local pos = mp.get_property_number("time-pos") or 0
    local dur = mp.get_property_number("duration") or 0
    local target = chapter_end(pos) or ((iend > pos + 3) and iend or (pos + secs))
    if dur > 60 and target > dur - 5 then target = dur - 5 end
    btn_at = mp.get_time()
    mp.commandv("seek", tostring(target), "absolute+exact")
    mp.osd_message("Intro overgeslagen", 3)
  end
  mp.add_forced_key_binding("i", "kd-intro", skip)
  -- intro-einde leren: na een sprong (knop of zelf spoelen) 8 s gewoon doorkijken = dat is het einde
  mp.observe_property("time-pos", "number", function(_, p)
    if p == nil then return end
    if not pending then lastp = p end
    if land and not learned and p >= land + 8 and not mp.get_property_bool("pause") then
      learned = true
      if out ~= "" then local f = io.open(out, "w"); if f then f:write(string.format("%d", math.floor(land + 0.5))); f:close() end end
    end
  end)
  mp.register_event("seek", function() pending = true; seekfrom = lastp end)
  mp.register_event("playback-restart", function()
    if not pending then return end
    pending = false
    if learned then return end
    local p = mp.get_property_number("time-pos") or 0
    local now = mp.get_time()
    if now - btn_at < 2.5 or land then land = p
    elseif seekfrom and p - seekfrom >= 20 and seekfrom >= 3 and p < 480 and now - t0 > 4 and (iend <= 0 or math.abs(p - iend) < 60) then land = p end
  end)
  mp.register_event("file-loaded", function()
    t0 = mp.get_time(); lastp = nil; seekfrom = nil; land = nil; learned = false; pending = false
    mp.add_timeout(2, function()
      if (mp.get_property_number("time-pos") or 0) < 300 then mp.osd_message("i = intro overslaan", 5) end
    end)
  end)
end
if os.getenv("KD_LIVE") == "1" then
  local dir = os.getenv("KD_REC_DIR") or ""
  local title = os.getenv("KD_REC_TITLE") or "opname"
  local file = nil
  local function stop()
    if file then mp.set_property("stream-record", ""); mp.osd_message("Opname bewaard\n" .. file, 5); file = nil end
  end
  mp.add_forced_key_binding("r", "kd-rec", function()
    if file then stop(); return end
    local f = dir .. "/" .. title .. " " .. os.date("%Y-%m-%d %H.%M") .. ".ts"
    local ok = mp.set_property("stream-record", f)
    if ok then file = f; mp.osd_message("Opname gestart   (r = stoppen)", 4)
    else mp.osd_message("Opnemen lukt niet bij deze stream", 4) end
  end)
  mp.register_event("shutdown", stop)
  mp.register_event("file-loaded", function()
    mp.add_timeout(2, function() mp.osd_message("r = opnemen   ·   links / rechts = terugspoelen", 5) end)
  end)
end
`);
      try { fs.mkdirSync(recDir(), { recursive: true }); } catch {}
      argv.unshift('--scripts-append=' + lua);
      try { fs.mkdirSync(path.join(os.tmpdir(), 'kinox'), { recursive: true }); } catch {}
      if (o.intro) { introOut = path.join(os.tmpdir(), 'kinox', 'intro-' + String(o.token || Date.now()).replace(/[^\w-]/g, '') + '.txt'); try { fs.unlinkSync(introOut); } catch {} }
      subEnv = { ...subEnv, KD_INTRO_OUT: introOut, KD_INTRO: o.intro ? '1' : '', KD_INTRO_SECS: String((o.intro && o.intro.secs) || 85), KD_INTRO_END: String((o.intro && o.intro.end) || 0),
        KD_LIVE: o.live ? '1' : '', KD_REC_DIR: recDir(), KD_REC_TITLE: String(o.title || 'opname').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'opname' };
    } catch {}
  }
  // Hervatten + ondertitels: mpv bewaart zelf je positie; VLC vragen we dat ook te doen. NL-ondertitel (ook ingebouwde sporen), anders EN.
  const isMpv = /^mpv/.test(base);
  const parent = BrowserWindow.fromWebContents(evt.sender);
  // Ingebouwd afspelen: mpv in het Kino-X-venster (niet voor mpv.net, dat --wid niet zo ondersteunt)
  const canEmbed = o.embed === true && /^mpv(\.exe|\.com)?$/.test(base) && !!parent && process.platform === 'win32';
  const logFile = path.join(os.tmpdir(), 'kinox', 'mpv.log');
  let defaults = [];
  if (isMpv) {
    try { fs.mkdirSync(path.dirname(logFile), { recursive: true }); fs.writeFileSync(logFile, ''); } catch {}
    defaults = ['--log-file=' + logFile, ...(o.noSub ? ['--slang=nl,nld,dut,nl-NL,nl-BE', '--subs-fallback=no'] : ['--slang=nl,nld,dut,nl-NL,nl-BE,en,eng']), '--tls-verify=no', '--hls-bitrate=max', '--cache=yes', '--demuxer-max-bytes=256MiB', '--demuxer-readahead-secs=60', '--hwdec=auto-safe', ...(o.live ? (o.tsMB > 0 ? ['--demuxer-max-back-bytes=' + Math.min(4096, Math.round(o.tsMB)) + 'MiB', '--force-seekable=yes'] : []) : ['--save-position-on-quit'])];
    // "Van begin af": mpv hervat anders zelf vanaf de bewaarde positie (watch_later)
    if (o.fromStart && !o.live) defaults.push('--resume-playback=no', '--start=0');
    {   // ondertitelgrootte/-positie/-stijl en beeldverhouding uit de app-instellingen
      const k = { s: 0.8, m: 1, l: 1.3, xl: 1.7 }[o.subSize] || 1, pos = { low: 100, mid: 92, high: 82 }[o.subPos] || 100;
      const yellow = /^yellow/.test(o.subStyle || ''), box = /box$/.test(o.subStyle || '');
      if (k !== 1) defaults.push('--sub-scale=' + k);
      if (pos !== 100) defaults.push('--sub-pos=' + pos);
      if (yellow) defaults.push('--sub-color=#FFFFE600');
      if (box) defaults.push('--sub-border-style=opaque-box', '--sub-back-color=#B8000000');
      if (yellow || box) defaults.push('--sub-ass-override=force'); else if (k !== 1 || pos !== 100) defaults.push('--sub-ass-override=scale');
      if (o.aspect === 'fill') defaults.push('--panscan=1.0'); else if (o.aspect === '169') defaults.push('--video-aspect-override=16:9'); else if (o.aspect === '43') defaults.push('--video-aspect-override=4:3');
    }
  } else if (/^vlc/.test(base)) defaults = ['--sub-language=nl,en', ...(o.live ? [] : [o.fromStart ? '--qt-continue=0' : '--qt-continue=2']), ...(o.fromStart && !o.live ? ['--start-time=0'] : [])];
  const notice = msg => { try { if (parent && !parent.isDestroyed()) parent.webContents.send('kd:notice', msg); } catch {} };
  const lastLogLine = () => {
    try {
      const lines = fs.readFileSync(logFile, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      // Echte oorzaak = de [e]/[f]-regels van ffmpeg/stream/file/demuxer (de laatste regel zegt alleen "loading failed").
      // URL's (met inloggegevens) laten we nooit zien.
      const clean = t => t.replace(/https?:\/\/\S+/gi, '<url>').replace(/\s+/g, ' ').trim();
      const errs = [];
      for (const l of lines) {
        const m = /^\[\s*[\d.]+\]\[(e|f)\]\[([\w-]+)\]\s*(.*)$/.exec(l);
        if (!m || /^(cplayer|ytdl_hook|stats|osc|console|select)$/.test(m[2])) continue;
        const t = m[2] + ': ' + clean(m[3]); if (t && !errs.includes(t)) errs.push(t);
      }
      if (errs.length) return errs.slice(-2).join(' · ').slice(0, 220);
      const bad = [...lines].reverse().find(l => /\b(fatal|error|failed|cannot|can't|unable)\b/i.test(l));
      return clean(String(bad || lines[lines.length - 1] || '').replace(/^\[[^\]]*\]\s*/, '')).slice(0, 180);
    } catch { return ''; }
  };
  const readTracks = () => {
    let tracks = [];
    try {
      tracks = fs.readFileSync(trackFile, 'utf8').split('\n').filter(Boolean).map(l => { const [u, pos, dur, done] = l.split('\t'); return { url: u, pos: +pos, dur: +dur, done: done === '1' }; });
      fs.unlinkSync(trackFile);
    } catch {}
    return tracks;
  };
  const launch = async useEmbed => {
    let run = null, args = argv;
    if (useEmbed) {
      try {
        run = await startEmbed(parent, o.token || ('e' + Date.now()));
        args = [...run.geometry, '--force-window=yes', '--keep-open=no', '--idle=no', '--scripts-append=' + embedLua(), ...argv];
      } catch { closeEmbed(); run = null; args = argv; }
    }
    args = [...defaults, ...args];
    return new Promise(resolve => {
    const t0 = Date.now();
    let settled = false;
    const settle = r => { if (!settled) { settled = true; resolve(r); } };
    try {
      const p = spawn(exe, args, { detached: !run, stdio: 'ignore', env: { ...process.env, ...subEnv } });
      p.on('error', e => { if (run) closeEmbed(); settle({ ok: false, msg: e.message }); });
      p.on('spawn', () => { if (run) { run.proc = p; run.connect(); } else p.unref(); settle({ ok: true, embedded: !!run, path: exe }); });
      p.on('exit', code => {
        const early = Date.now() - t0 < 10000, intended = !!(run && run.killed);
        if (run && embedRun === run) closeEmbed();
        if (isMpv && early && !intended && code !== 0) {
          // 0 = gewoon gesloten; 2/3/4 = stream niet te openen / signaal: dat verandert een los venster niet.
          if (run && ![2, 3, 4].includes(code)) {
            notice('Ingebouwde mpv startte niet (' + (lastLogLine() || 'code ' + code) + ') — opnieuw in een los mpv-venster');
            launch(false); return;                    // één keer terugvallen; de voortgang wordt na afloop van die tweede run doorgegeven
          }
          notice('mpv stopte direct' + (lastLogLine() ? ': ' + lastLogLine() : ' (code ' + code + ')'));
        }
        let introEnd = 0;
        if (introOut) { try { introEnd = parseInt(fs.readFileSync(introOut, 'utf8'), 10) || 0; fs.unlinkSync(introOut); } catch {} }
        if (trackFile || introEnd) {
          const tracks = trackFile ? readTracks() : [];
          for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('kd:playerexit', { token: o.token, tracks, introEnd }); } catch {} }
        }
      });
    } catch (e) { if (run) closeEmbed(); settle({ ok: false, msg: e.message }); }
    });
  };
  return launch(canEmbed);
});

// ---------- Downloads (offline kijken) ----------
const dl = require('./download');
const dlDir = () => path.join(app.getPath('userData'), 'downloads');
ipcMain.handle('kd:download', (e, o) => dl.download(dlDir(), o, (got, total) => { try { e.sender.send('kd:dlprogress', { id: o.id, got, total }); } catch {} }));
ipcMain.handle('kd:dlpause', (_e, id) => dl.pause(id));
ipcMain.handle('kd:dlremove', (_e, id) => dl.remove(dlDir(), id));
ipcMain.handle('kd:dlfolder', () => shell.openPath(dlDir()));

// ---------- Casten (Chromecast / Google TV) ----------
const cast = require('./cast');
ipcMain.handle('kd:castDevices', () => cast.scan());
ipcMain.handle('kd:castStart', async (_e, o) => { try { await cast.start(o); return { ok: true }; } catch (e) { return { ok: false, msg: e && e.message || 'Casten mislukt' }; } });
ipcMain.handle('kd:castControl', (_e, o) => { cast.control(o && o.action, o && o.ms); return true; });
ipcMain.handle('kd:castState', () => cast.state());

app.whenReady().then(() => {
  cleanTemp(); createWindow();
  rec.init({ storeFile: path.join(app.getPath('userData'), 'recordings.json'), dir: recDir(), onChange: recChanged, onEnd: (it, got) => sendAll('kd:recend', { id: it.id, file: it.file, got }) });
  try { powerMonitor.on('resume', () => rec.rescheduleAll()); } catch {}
  cast.onState(st => { for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('kd:caststate', st); } catch {} } });
});
app.on('window-all-closed', () => { if (recPending()) recChanged(); else app.quit(); });
