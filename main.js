const { app, BrowserWindow, Menu, ipcMain, dialog, shell } = require('electron');
const path = require('path'), fs = require('fs'), os = require('os'), { spawn, execFile } = require('child_process'), https = require('https');

// ---------- natural voices: Kokoro (best) or Piper, both free and local; the app falls back to Windows voices ----------
// keep your saved briefings and settings from before the rename (the app data folder used to be called "meridian")
try { const old = path.join(app.getPath('appData'), 'meridian'); if (fs.existsSync(old) && !fs.existsSync(app.getPath('userData'))) fs.cpSync(old, app.getPath('userData'), { recursive: true }); } catch (e) {}
const base = app.isPackaged ? process.resourcesPath : __dirname;
const cfgDirs = () => [__dirname, app.getPath('userData')];
const packDir = () => path.join(app.getPath('userData'), 'voice-pack');   // where "Install natural voice" puts Piper, so no command line is needed
function piperPaths() {
  for (const root of [packDir(), base]) {
    const exe = path.join(root, 'piper', 'piper.exe'), dir = path.join(root, 'voices'), model = fs.existsSync(dir) ? fs.readdirSync(dir).find(f => f.endsWith('.onnx')) : null;
    if (fs.existsSync(exe) && model) return { exe, model: path.join(dir, model) };
  }
  return { exe: null, model: null };
}
const piperReady = () => !!piperPaths().exe;
const kokoroInstalled = () => fs.existsSync(path.join(app.getAppPath(), 'node_modules', 'kokoro-js'));
let kokoro = null, kokoroError = null, chain = Promise.resolve();
const queue = fn => { const r = chain.then(fn, fn); chain = r.catch(() => {}); return r; };   // one voice job at a time
async function getKokoro() {
  if (kokoro) return kokoro; if (kokoroError) throw kokoroError;
  try { const { KokoroTTS } = await import('kokoro-js'); kokoro = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' }); return kokoro; }
  catch (e) { kokoroError = e; throw e; }
}
const engines = () => { const t = getConfig(cfgDirs()).tts, out = []; if (t === 'system') return out; if (t !== 'piper' && kokoroInstalled() && !kokoroError) out.push('kokoro'); if (t !== 'kokoro-only' && piperReady()) out.push('piper'); return out; };
function piperWav(text, speed = 1) {
  return new Promise((resolve, reject) => {
    const p = piperPaths(), out = path.join(os.tmpdir(), `antemeridian-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
    const c = spawn(p.exe, ['--model', p.model, '--output_file', out, '--sentence_silence', '0.35', '--length_scale', (1 / speed).toFixed(3)], { cwd: path.dirname(p.exe) });
    let err = ''; c.stderr.on('data', d => err += d); c.on('error', reject);
    c.on('close', code => { if (code !== 0) return reject(new Error('piper exit ' + code + ' ' + err.slice(-300))); const b = fs.readFileSync(out); fs.unlink(out, () => {}); resolve(b); });
    c.stdin.end(String(text).replace(/\s+/g, ' ') + '\n');
  });
}
ipcMain.handle('tts:available', () => engines()[0] || false);
let epoch = 0;
ipcMain.on('tts:epoch', (e, n) => { epoch = n; });   // the player bumps this when you skip, so queued speech for the old position is dropped
ipcMain.handle('tts:speak', (e, text, ep, speed) => queue(async () => {
  const sp = Math.min(2, Math.max(.5, +speed || 1));   // speed is applied inside the voice model, so the pitch does not rise
  if (ep !== undefined && ep < epoch) throw new Error('cancelled');
  for (const eng of engines()) {
    try {
      if (eng === 'kokoro') { const tts = await getKokoro(), audio = await tts.generate(String(text), { voice: getConfig(cfgDirs()).kokoroVoice, speed: sp }); return Buffer.from(audio.toWav()); }
      return await piperWav(text, sp);
    } catch (err) { console.error(eng + ' voice failed:', err.message); if (eng === 'kokoro') kokoroError = err; }
  }
  throw new Error('No natural voice available');
}));

// ---------- live briefing data ----------
const { detectOllama } = require('./server/detect'), { getConfig, saveSettings } = require('./server/config'), { FEEDS, feedOn } = require('./server/feeds'), { complete } = require('./server/llm');
const { run, readCache, writeCache, listBriefings, loadBriefing, localDate } = require('./server/pipeline');
let running = false, detCache = { t: 0, v: null };
// the app's AI settings; if none are set but Ollama is running on this PC, use it (cached for a minute)
async function resolveConfig() {
  const c = getConfig(cfgDirs()); if (c.configured) return c;
  if (Date.now() - detCache.t > 60000) detCache = { t: Date.now(), v: await detectOllama(c) };
  return detCache.v ? { ...c, ...detCache.v } : c;
}
ipcMain.handle('data:info', async () => { const c = await resolveConfig(); return { configured: c.configured, provider: c.provider, model: c.model, folder: app.getPath('userData'), autoRefreshHours: c.autoRefreshHours, captions: c.captions, globeStyle: c.globeStyle }; });
ipcMain.handle('settings:get', () => { const c = getConfig(cfgDirs()); return { provider: c.provider, model: c.model, memoModel: c.memoModel || '', hasAnthropicKey: !!c.anthropicKey, hasOpenaiKey: !!c.openaiKey, openaiBase: c.openaiBase, ollamaUrl: c.ollamaUrl, maxStories: c.maxStories, maxItems: c.maxItems, tts: c.tts, kokoroVoice: c.kokoroVoice, autoRefreshHours: c.autoRefreshHours, captions: c.captions, globeStyle: c.globeStyle,
  feeds: FEEDS.map(f => ({ name: f.name, optional: !!f.optional, on: feedOn(f, c.feedPrefs) })), customFeeds: c.customFeeds }; });
ipcMain.handle('settings:set', (e, patch) => { saveSettings(app.getPath('userData'), patch); return true; });
ipcMain.handle('settings:test', async () => { const c = await resolveConfig(); try { const out = await complete(c, { system: 'Reply with only this JSON: {"ok":true}', user: 'ping', model: c.model, maxTokens: 40 }); return { ok: true, text: String(out).slice(0, 80) }; } catch (err) { return { ok: false, error: err.message }; } });
ipcMain.handle('export:pdf', async (e, html, name) => {
  const win = new BrowserWindow({ show: false });
  try { await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html)); const pdf = await win.webContents.printToPDF({ printBackground: true, pageSize: 'A4' });
    const r = await dialog.showSaveDialog({ defaultPath: path.join(app.getPath('downloads'), String(name).replace(/[^\w.-]/g, '_')), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
    if (r.canceled || !r.filePath) return { canceled: true }; fs.writeFileSync(r.filePath, pdf); return { path: r.filePath }; }
  catch (err) { return { error: err.message }; } finally { win.destroy(); }
});
ipcMain.handle('data:cached', () => readCache(app.getPath('userData')));
ipcMain.handle('data:days', () => listBriefings(app.getPath('userData')));
ipcMain.handle('data:day', (e, d) => loadBriefing(app.getPath('userData'), String(d).replace(/[^0-9-]/g, '')));
ipcMain.handle('data:refresh', async (e, opts) => {
  if (running) return { error: 'A refresh is already running' }; running = true;
  try {
    const cfg = await resolveConfig();
    if (!cfg.configured) return { error: 'No AI model is set up yet. Open Settings, choose Ollama (free, on this PC) or enter an API key, then press Refresh.' };
    if (cfg.autoDetected) e.sender.send('data:progress', `Using Ollama (${cfg.model}) found on this PC. You can change this in Settings.`);
    const dayKey = localDate(Date.now() - (opts && opts.day === 'yesterday' ? 864e5 : 0)), past = listBriefings(app.getPath('userData')).filter(d => d !== dayKey).slice(0, 7).map(d => loadBriefing(app.getPath('userData'), d)).filter(Boolean);
    const b = await run(cfg, { root: __dirname, day: opts && opts.day, past, onProgress: m => e.sender.send('data:progress', m), onPartial: p => e.sender.send('data:partial', p) });
    writeCache(app.getPath('userData'), b); return { briefing: b };
  } catch (err) { return { error: err.message }; } finally { running = false; }
});

function download(url, dest, onBytes) {
  return new Promise((resolve, reject) => https.get(url, { headers: { 'User-Agent': 'antemeridian' } }, r => {
    if ([301, 302, 303, 307, 308].includes(r.statusCode)) { r.resume(); return download(new URL(r.headers.location, url).href, dest, onBytes).then(resolve, reject); }
    if (r.statusCode !== 200) return reject(new Error('HTTP ' + r.statusCode + ' for ' + url));
    const f = fs.createWriteStream(dest); let n = 0; r.on('data', c => { n += c.length; onBytes && onBytes(n); }); r.pipe(f); f.on('finish', () => f.close(resolve));
  }).on('error', reject));
}
ipcMain.handle('voice:status', () => ({ using: engines()[0] || null, kokoroInstalled: kokoroInstalled(), kokoroError: kokoroError ? kokoroError.message : null, piperReady: piperReady(), wanted: getConfig(cfgDirs()).tts }));
ipcMain.handle('voice:installPiper', async e => {
  const say = m => e.sender.send('voice:progress', m), dir = packDir(), V = 'en_US-ryan-medium', hf = `https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/ryan/medium/${V}`;
  try {
    fs.mkdirSync(path.join(dir, 'voices'), { recursive: true });
    if (!fs.existsSync(path.join(dir, 'piper', 'piper.exe'))) {
      const z = path.join(dir, 'piper.zip'); await download('https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip', z, n => say(`Downloading the voice engine… ${(n / 1e6).toFixed(0)} of 22 MB`));
      say('Unpacking…'); await new Promise((res, rej) => execFile('powershell', ['-NoProfile', '-Command', `Expand-Archive -Force '${z}' '${dir}'`], err => err ? rej(err) : res())); fs.unlinkSync(z);
    }
    for (const ext of ['.onnx', '.onnx.json']) { const d = path.join(dir, 'voices', V + ext); if (!fs.existsSync(d)) await download(hf + ext, d, n => say(`Downloading the voice… ${(n / 1e6).toFixed(0)} MB`)); }
    const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'voices', V + '.onnx.json'), 'utf8')); if (Object.keys(cfg.phoneme_id_map || {}).some(k => [...k].length !== 1)) throw new Error('This voice file is in a newer format than the voice engine supports');
    return { ok: true };
  } catch (err) { return { ok: false, error: err.message }; }
});

function createWindow() {
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1100, minHeight: 700, backgroundColor: '#070707', title: 'Antemeridian',
    icon: path.join(__dirname, 'assets', 'logo.png'), webPreferences: { contextIsolation: true, preload: path.join(__dirname, 'preload.js') } });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });   // article links open in your normal browser
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.loadFile('index.html');
}
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
