/* server/llm.js: provider-agnostic LLM call. anthropic (default) | ollama (free, local) | openai (any OpenAI-compatible API, e.g. Groq free tier) */
async function post(url, headers, body, f = fetch) {
  const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(240000) });
  const t = await r.text(); if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}: ${t.slice(0, 300)}`); return JSON.parse(t);
}
const PROVIDERS = {
  async anthropic(c, { system, user, model, maxTokens }, f) {
    if (!c.anthropicKey) throw new Error('ANTHROPIC_API_KEY is missing in your .env file');
    const j = await post('https://api.anthropic.com/v1/messages', { 'x-api-key': c.anthropicKey, 'anthropic-version': '2023-06-01' }, { model, max_tokens: maxTokens, system, messages: [{ role: 'user', content: user }] }, f);
    return j.content.filter(b => b.type === 'text').map(b => b.text).join('');
  },
  async ollama(c, { system, user, model }, f) {
    // streamed, so slow PCs don't hit Node's 5-minute "no response yet" limit
    const base = c.ollamaUrl.replace(/\/$/, '');
    let r;
    try { r = await f(base + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(1800000),
      body: JSON.stringify({ model, stream: true, format: 'json', options: { num_ctx: c.numCtx || 8192, temperature: .2 }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }) }); }
    catch (e) { throw new Error(`Cannot reach Ollama at ${base}. Make sure the Ollama app is running (llama icon in the system tray). Details: ${e.message}`); }
    if (r.status === 404) throw new Error(`Ollama does not have the model "${model}". Run in PowerShell: ollama pull ${model}`);
    if (!r.ok) throw new Error(`Ollama error ${r.status}: ${(await r.text()).slice(0, 300)}`);
    let out = '', buf = ''; const dec = new TextDecoder();
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true }); let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!line) continue; const j = JSON.parse(line); if (j.error) throw new Error('Ollama: ' + j.error); out += j.message?.content || ''; }
    }
    return out;
  },
  async openai(c, { system, user, model, maxTokens }, f) {
    if (!c.openaiKey) throw new Error('OPENAI_API_KEY is missing in your .env file');
    const j = await post(c.openaiBase.replace(/\/$/, '') + '/chat/completions', { authorization: 'Bearer ' + c.openaiKey }, { model, max_tokens: maxTokens, temperature: .2, response_format: { type: 'json_object' }, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }, f);
    return j.choices[0].message.content;
  }
};
async function complete(c, args, f) { const p = PROVIDERS[c.provider]; if (!p) throw new Error('Unknown ANTEMERIDIAN_PROVIDER: ' + c.provider); return p(c, args, f || fetch); }
function parseJson(t) {
  const s = String(t).trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(s); } catch (e) {}
  const a = s.indexOf('{'), b = s.lastIndexOf('}'); if (a < 0 || b < 0) throw new Error('Model did not return JSON: ' + s.slice(0, 200));
  return JSON.parse(s.slice(a, b + 1));
}
module.exports = { complete, parseJson };
