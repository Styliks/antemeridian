/* server/detect.js: if no AI is configured yet but Ollama is running on this PC, use it automatically (zero-setup first run) */
async function detectOllama(cfg, fetchImpl = fetch) {
  try {
    const r = await fetchImpl(String(cfg.ollamaUrl || 'http://localhost:11434').replace(/\/$/, '') + '/api/tags', { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    const names = ((await r.json()).models || []).map(m => m.name).filter(n => n && !/embed/i.test(n)); if (!names.length) return null;
    const model = names.find(n => /^llama3\.1:8b/.test(n)) || names.find(n => /^(qwen|llama|mistral|gemma|phi)/i.test(n)) || names[0];
    return { provider: 'ollama', model, configured: true, autoDetected: true, maxItems: Math.min(cfg.maxItems || 35, 35) };
  } catch (e) { return null; }
}
module.exports = { detectOllama };
