// Downloads Piper (free local neural TTS) + one male English voice. Usage: npm run setup-voice [voice-name]
const https = require('https'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), VOICE = process.argv[2] || 'en_US-ryan-medium';
const [lang, name, quality] = VOICE.split('-');
const HF = `https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/${lang}/${name}/${quality}/${VOICE}`;
const PIPER = 'https://github.com/rhasspy/piper/releases/download/2023.11.14-2/piper_windows_amd64.zip';
function get(url, dest) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'antemeridian-setup' } }, r => {
      if ([301, 302, 303, 307, 308].includes(r.statusCode)) return get(new URL(r.headers.location, url).href, dest).then(resolve, reject);
      if (r.statusCode !== 200) return reject(new Error(`HTTP ${r.statusCode} for ${url}`));
      const f = fs.createWriteStream(dest); let n = 0;
      r.on('data', c => { n += c.length; process.stdout.write(`\r  ${(n / 1e6).toFixed(1)} MB`); });
      r.pipe(f); f.on('finish', () => { console.log(); f.close(resolve); });
    }).on('error', reject);
  });
}
(async () => {
  fs.mkdirSync(path.join(ROOT, 'voices'), { recursive: true });
  // remove any previously downloaded voices (newer-format files break the stable Piper build)
  for (const f of fs.readdirSync(path.join(ROOT, 'voices'))) if (/\.onnx(\.json)?$/.test(f)) fs.unlinkSync(path.join(ROOT, 'voices', f));
  if (!fs.existsSync(path.join(ROOT, 'piper', 'piper.exe'))) {
    const z = path.join(ROOT, 'piper.zip'); console.log('Downloading Piper...'); await get(PIPER, z);
    execFileSync('powershell', ['-NoProfile', '-Command', `Expand-Archive -Force '${z}' '${ROOT}'`]); fs.unlinkSync(z);
  }
  for (const ext of ['.onnx', '.onnx.json']) { const d = path.join(ROOT, 'voices', VOICE + ext); if (!fs.existsSync(d)) { console.log('Downloading voice ' + VOICE + ext); await get(HF + ext, d); } }
  const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'voices', VOICE + '.onnx.json'), 'utf8'));
  const bad = Object.keys(cfg.phoneme_id_map || {}).filter(k => [...k].length !== 1);
  if (bad.length) { console.error('This voice file uses a newer format Piper cannot read (keys: ' + bad.join(' ') + '). Send this message to Claude.'); process.exit(2); }
  console.log('Voice file format OK. Test it with: npm run test-voice');
})().catch(e => { console.error('FAILED:', e.message); process.exit(1); });
