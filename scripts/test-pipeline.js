// Runs the live pipeline without opening the app: npm run test-pipeline
const path = require('path'), root = path.join(__dirname, '..');
const { getConfig } = require('../server/config'), { run } = require('../server/pipeline');
(async () => {
  const cfg = getConfig([root]);
  console.log(`Provider: ${cfg.provider} | model: ${cfg.model} | memo model: ${cfg.memoModel || cfg.model} | configured: ${cfg.configured}`);
  if (!cfg.configured) { console.error('\nNot configured. Copy .env.example to .env and add your key (or set ANTEMERIDIAN_PROVIDER=ollama).'); process.exit(1); }
  const t0 = Date.now(), b = await run(cfg, { root, onProgress: m => console.log(' ·', m) });
  console.log('\nFEEDS'); b.feedStatus.forEach(s => console.log(`  ${s.ok ? 'OK  ' : 'FAIL'} ${s.name.padEnd(18)} ${s.count} items ${s.error ? '(' + s.error + ')' : ''}`));
  console.log(`\nSTORIES (${b.stories.length})`); b.stories.forEach((s, i) => console.log(`  ${i + 1}. [${s.eventType}] ${s.headline}\n     countries: ${s.involvedCountries.join(', ') || '-'} | flows: ${s.flows.length} | photo: ${s.photo ? 'yes' : 'no'} | ${s.source}`));
  console.log(`\nMEMO: ${b.memo ? b.memo.sections.length + ' sections' : 'none'}   (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  require('fs').writeFileSync(path.join(root, 'test-briefing.json'), JSON.stringify(b, null, 2)); console.log('Saved test-briefing.json');
})().catch(e => { console.error('\nFAILED:', e.message); process.exit(1); });
