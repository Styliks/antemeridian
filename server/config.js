/* server/config.js: settings from the in-app Settings screen (settings.json), .env files and environment variables (in that priority) */
const fs = require('fs'), path = require('path');
function loadEnv(dirs) {
  const env = {};
  for (const d of dirs) { const f = path.join(d, '.env'); if (!fs.existsSync(f)) continue;
    fs.readFileSync(f, 'utf8').split(/\r?\n/).forEach(l => { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !l.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, ''); }); }
  for (const [k, v] of Object.entries(process.env)) if (/^(ANTEMERIDIAN_|MERIDIAN_|OLLAMA_|OPENAI_|ANTHROPIC_)/.test(k)) env[k] = v;
  for (const k of Object.keys(env)) if (/^MERIDIAN_/.test(k) && env['ANTE' + k] === undefined) env['ANTE' + k] = env[k];   // settings written before the rename keep working
  return env;
}
const readSettings = dir => { try { return JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')); } catch { return {}; } };
const ALLOWED = { provider: 's', model: 's', memoModel: 's', anthropicKey: 's', openaiKey: 's', openaiBase: 's', ollamaUrl: 's', tts: 's', kokoroVoice: 's', maxStories: 'n', maxItems: 'n', autoRefreshHours: 'n', feeds: 'o', customFeeds: 'a', captions: 'b', globeStyle: 's' };
function saveSettings(dir, patch) {
  const cur = readSettings(dir), next = { ...cur };
  for (const [k, t] of Object.entries(ALLOWED)) {
    if (!(k in (patch || {}))) continue; const v = patch[k];
    if (t === 's') { if (typeof v === 'string') { if (v.trim() === '' && /Key$/.test(k)) continue; next[k] = v.trim(); } }
    else if (t === 'b') next[k] = !!v;
    else if (t === 'n') { if (Number.isFinite(+v)) next[k] = +v; }
    else if (t === 'o') { if (v && typeof v === 'object') next[k] = Object.fromEntries(Object.entries(v).map(([a, b]) => [String(a), !!b])); }
    else if (t === 'a') { if (Array.isArray(v)) next[k] = v.filter(x => x && /^https?:\/\//.test(x.url)).slice(0, 30).map(x => ({ name: String(x.name || x.url).slice(0, 40), url: String(x.url), on: x.on !== false })); }
  }
  fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'settings.json'), JSON.stringify(next, null, 2)); return next;
}
function getConfig(dirs) {
  const e = loadEnv(dirs), s = readSettings(dirs[dirs.length - 1]);
  const pick = (k, ek, d) => (s[k] !== undefined && s[k] !== '' && s[k] !== null) ? s[k] : (e[ek] !== undefined && e[ek] !== '') ? e[ek] : d;
  const provider = String(pick('provider', 'ANTEMERIDIAN_PROVIDER', 'anthropic')).toLowerCase();
  const defaults = { anthropic: 'claude-haiku-5-5', ollama: 'llama3.1:8b', openai: 'llama-3.3-70b-versatile' };
  const anthropicKey = pick('anthropicKey', 'ANTHROPIC_API_KEY', ''), openaiKey = pick('openaiKey', 'OPENAI_API_KEY', '');
  return { provider, model: pick('model', 'ANTEMERIDIAN_MODEL', defaults[provider]), memoModel: pick('memoModel', 'ANTEMERIDIAN_MEMO_MODEL', null),
    anthropicKey, openaiKey, openaiBase: pick('openaiBase', 'OPENAI_BASE_URL', 'https://api.groq.com/openai/v1'), ollamaUrl: pick('ollamaUrl', 'OLLAMA_URL', 'http://localhost:11434'),
    maxItems: +pick('maxItems', 'ANTEMERIDIAN_MAX_ITEMS', provider === 'ollama' ? 35 : 70), numCtx: +pick('numCtx', 'ANTEMERIDIAN_NUM_CTX', 8192), maxStories: +pick('maxStories', 'ANTEMERIDIAN_MAX_STORIES', 8),
    tts: String(pick('tts', 'ANTEMERIDIAN_TTS', 'auto')).toLowerCase(), kokoroVoice: pick('kokoroVoice', 'ANTEMERIDIAN_KOKORO_VOICE', 'am_michael'),
    captions: s.captions === true, globeStyle: pick('globeStyle', 'ANTEMERIDIAN_GLOBE_STYLE', 'satellite'), feedPrefs: s.feeds || {}, customFeeds: s.customFeeds || [], autoRefreshHours: +pick('autoRefreshHours', 'ANTEMERIDIAN_AUTO_REFRESH_HOURS', 6),
    configured: provider === 'ollama' || (provider === 'anthropic' && !!anthropicKey) || (provider === 'openai' && !!openaiKey) };
}
module.exports = { getConfig, saveSettings, readSettings };
