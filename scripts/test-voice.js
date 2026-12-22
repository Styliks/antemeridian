// Quick voice check without opening the app: npm run test-voice
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..'), exe = path.join(ROOT, 'piper', 'piper.exe'), dir = path.join(ROOT, 'voices');
const model = fs.existsSync(dir) && fs.readdirSync(dir).find(f => f.endsWith('.onnx'));
if (!fs.existsSync(exe) || !model) { console.error('Piper or voice missing. Run: npm run setup-voice'); process.exit(1); }
const out = path.join(os.tmpdir(), 'antemeridian-test.wav');
const text = 'Good morning. This is your Antemeridian briefing. High level talks in Taiwan, and the Pentagon declined to comment.';
console.log('Voice file:', model);
const r = spawnSync(exe, ['--model', path.join(dir, model), '--output_file', out, '--sentence_silence', '0.35'], { input: text + '\n', cwd: path.dirname(exe), encoding: 'utf8' });
if (r.status !== 0) { console.error('PIPER FAILED (exit ' + r.status + ')\n' + (r.stderr || r.error)); process.exit(1); }
console.log('Piper OK, playing...');
spawnSync('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${out}').PlaySync()`], { stdio: 'inherit' });
