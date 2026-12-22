// Installs the Kokoro natural voice and downloads its model once (about 90 MB): npm run setup-kokoro [voice]
const { execSync, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), voice = process.argv[2] || 'am_michael';
(async () => {
  if (!fs.existsSync(path.join(ROOT, 'node_modules', 'kokoro-js'))) { console.log('Installing kokoro-js (1-3 minutes, about 400 MB of files)...'); execSync('npm install kokoro-js@1.2.1 --save-optional', { cwd: ROOT, stdio: 'inherit', shell: true }); }
  console.log('Loading the Kokoro model (downloads about 90 MB the first time)...');
  const { KokoroTTS } = await import('kokoro-js');
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu', progress_callback: p => { if (p.status === 'progress') process.stdout.write(`\r  ${String(p.file).slice(-28)}: ${Math.round(p.progress)}%   `); } });
  const t0 = Date.now(), audio = await tts.generate('Good morning. This is your Antemeridian briefing. Russia fired 162 drones at Ukraine overnight, and a new sanctions package of 7 billion dollars was announced.', { voice });
  const out = path.join(require('os').tmpdir(), 'antemeridian-kokoro-test.wav'); fs.writeFileSync(out, Buffer.from(audio.toWav()));
  console.log(`\nOK: made the test speech in ${((Date.now() - t0) / 1000).toFixed(1)} s with voice ${voice}. Playing...`);
  spawnSync('powershell', ['-NoProfile', '-Command', `(New-Object Media.SoundPlayer '${out}').PlaySync()`], { stdio: 'inherit' });
})().catch(e => { console.error('\nFAILED:', e.message); process.exit(1); });
