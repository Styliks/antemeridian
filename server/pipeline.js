/* server/pipeline.js: feeds -> LLM (top stories first, then the rest) -> detailed memo -> cached briefing */
const fs = require('fs'), path = require('path'), os = require('os');
const { gather, activeFeeds } = require('./feeds'), { complete, parseJson } = require('./llm');

const topo = root => { const s = fs.readFileSync(path.join(root, 'vendor', 'world.js'), 'utf8'); return JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); };
const countryNames = root => topo(root).objects.countries.geometries.map(g => g.properties.name);
/* decoded country geometry: centre of each country's main landmass (longitudes unwrapped across the 180° line) and nearest-border lookups */
function geoIndex(root) {
  const j = topo(root), { scale, translate } = j.transform;
  const arcs = j.arcs.map(a => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [y * scale[1] + translate[1], x * scale[0] + translate[0]]; }); });   // [lat, lon]
  const ring = idxs => { const pts = []; idxs.forEach(i => { const a = i < 0 ? arcs[~i].slice().reverse() : arcs[i]; (pts.length ? a.slice(1) : a).forEach(p => pts.push(p)); }); return pts; };
  const unwrap = pts => { let off = 0, prev = null; return pts.map(([la, lo]) => { if (prev !== null) { if (lo - prev > 180) off -= 360; else if (lo - prev < -180) off += 360; } prev = lo; return [la, lo + off]; }); };
  const G = { centers: {}, verts: {} };
  j.objects.countries.geometries.forEach(g => {
    const polys = g.type === 'Polygon' ? [g.arcs] : g.arcs, verts = []; let best = null;
    polys.forEach(p => { const pts = ring(p[0]); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; unwrap(pts).forEach(([la, lo]) => { x0 = Math.min(x0, lo); x1 = Math.max(x1, lo); y0 = Math.min(y0, la); y1 = Math.max(y1, la); });
      pts.forEach(pt => verts.push(pt)); const area = (x1 - x0) * (y1 - y0); if (!best || area > best.area) best = { area, c: [(y0 + y1) / 2, (((x0 + x1) / 2 + 540) % 360) - 180] }; });
    G.centers[g.properties.name] = best ? best.c : [0, 0]; G.verts[g.properties.name] = verts;
  });
  G.nearest = (name, lat, lon) => { const vs = G.verts[name]; if (!vs || !vs.length) return null; const k = Math.cos(lat * Math.PI / 180); let b = null, d = 1e9;
    for (const [la, lo] of vs) { const dx = (((lo - lon + 540) % 360) - 180) * k, dy = la - lat, dd = dx * dx + dy * dy; if (dd < d) { d = dd; b = [la, lo]; } } return { pt: b, dist: Math.sqrt(d) }; };
  return G;
}
const geoCenters = root => geoIndex(root).centers;
const ALIAS = { usa: 'United States of America', us: 'United States of America', 'united states': 'United States of America', uk: 'United Kingdom', 'great britain': 'United Kingdom', 'russian federation': 'Russia',
  'democratic republic of the congo': 'Dem. Rep. Congo', 'dr congo': 'Dem. Rep. Congo', drc: 'Dem. Rep. Congo', 'south sudan': 'S. Sudan', 'czech republic': 'Czechia', 'ivory coast': "Côte d'Ivoire",
  'central african republic': 'Central African Rep.', 'bosnia and herzegovina': 'Bosnia and Herz.', 'dominican republic': 'Dominican Rep.', eswatini: 'eSwatini', 'west bank': 'Palestine', gaza: 'Palestine', 'palestinian territories': 'Palestine' };
const normCountries = (list, names) => { const low = new Map(names.map(n => [n.toLowerCase(), n])); return [...new Set((list || []).map(c => { const k = String(c).trim().toLowerCase(); return low.get(k) || low.get(ALIAS[k]?.toLowerCase()); }).filter(Boolean))]; };
const okPt = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180;
/* find countries named in a headline/summary (names, demonyms, a few capitals): small AI models often leave involvedCountries empty or call everything "global" */
const DEMONYM = { chinese: 'China', russian: 'Russia', ukrainian: 'Ukraine', iranian: 'Iran', israeli: 'Israel', indian: 'India', pakistani: 'Pakistan', japanese: 'Japan', taiwanese: 'Taiwan', syrian: 'Syria', lebanese: 'Lebanon', iraqi: 'Iraq', saudi: 'Saudi Arabia',
  emirati: 'United Arab Emirates', uae: 'United Arab Emirates', turkish: 'Turkey', egyptian: 'Egypt', sudanese: 'Sudan', ethiopian: 'Ethiopia', nigerian: 'Nigeria', polish: 'Poland', german: 'Germany', french: 'France', british: 'United Kingdom', britain: 'United Kingdom', italian: 'Italy', spanish: 'Spain',
  dutch: 'Netherlands', swedish: 'Sweden', finnish: 'Finland', norwegian: 'Norway', danish: 'Denmark', lithuanian: 'Lithuania', latvian: 'Latvia', estonian: 'Estonia', belarusian: 'Belarus', armenian: 'Armenia', azerbaijani: 'Azerbaijan', kazakh: 'Kazakhstan', afghan: 'Afghanistan', yemeni: 'Yemen',
  houthi: 'Yemen', houthis: 'Yemen', libyan: 'Libya', somali: 'Somalia', kenyan: 'Kenya', congolese: 'Dem. Rep. Congo', congo: 'Dem. Rep. Congo', venezuelan: 'Venezuela', cuban: 'Cuba', mexican: 'Mexico', brazilian: 'Brazil', argentine: 'Argentina', colombian: 'Colombia', canadian: 'Canada', australian: 'Australia',
  palestinian: 'Palestine', gaza: 'Palestine', hamas: 'Palestine', hezbollah: 'Lebanon', kremlin: 'Russia', moscow: 'Russia', beijing: 'China', kyiv: 'Ukraine', kiev: 'Ukraine', tehran: 'Iran', taipei: 'Taiwan', pyongyang: 'North Korea', 'north korean': 'North Korea', 'south korean': 'South Korea',
  american: 'United States of America', americans: 'United States of America', pentagon: 'United States of America', 'white house': 'United States of America', 'united states': 'United States of America', usa: 'United States of America' };
const AMBIGUOUS = new Set(['Georgia', 'Jordan', 'Chad']);   // also a US state / first name: only counted when the AI listed them
function makeDetector(names) {
  const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), pats = [];
  names.filter(n => !AMBIGUOUS.has(n) && !/[.]/.test(n)).forEach(n => pats.push([new RegExp('\\b' + esc(n) + '\\b', 'i'), n]));
  Object.entries(DEMONYM).forEach(([k, v]) => { if (names.includes(v)) pats.push([new RegExp('\\b' + esc(k) + '\\b', 'i'), v]); });
  const us = 'United States of America', uk = 'United Kingdom';
  return text => { const hits = [];
    pats.forEach(([re, n]) => { const m = re.exec(text); if (m) hits.push([m.index, n]); });
    let m = /\b(US|U\.S\.|USA)\b/.exec(text); if (m) hits.push([m.index, us]); m = /\bUK\b/.exec(text); if (m) hits.push([m.index, uk]);
    return [...new Set(hits.sort((a, b) => a[0] - b[0]).map(h => h[1]))].slice(0, 4); };
}
function regionOf(lat, lon) {
  if (lon < -30) return 'Americas';
  if ((lon >= 34 && lon <= 63 && lat >= 12 && lat < 42) || (lon >= 25 && lon < 34 && lat >= 22 && lat <= 32)) return 'Middle East';
  if (lon <= 45 && lat >= 36) return 'Europe';
  if (lon <= 52 && lat < 37) return 'Africa';
  return 'Asia-Pacific';
}
const TYPES = ['attack', 'cyber', 'reinforcement', 'fortification', 'diplomatic', 'economic', 'other'];

// trigger words: decide which globe animation a story gets
const LEX = {
  cyber: /\b(cyber\w*|hack(?:ed|ers?|ing)?|ransomware|malware|data breach|ddos|phishing|spyware)\b/gi,
  fortification: /\b(fortif\w*|border (?:wall|fence|barrier)|trench\w*|bunkers?|defen[cs]e lines?|defensive lines?|anti-tank|east shield|dragon'?s teeth)\b/gi,
  attack: /\b(strikes?|struck|airstrikes?|missiles?|drones?|shell(?:ed|ing)|bomb(?:ed|ing|s)?|attack(?:ed|s)?|offensive|killed|clashes?|rockets?)\b/gi,
  reinforcement: /\b(deploy\w*|arsenal|missile tests?|weapons? tests?|nuclear tests?|troops?|reinforc\w*|mobili[sz]\w*|build-?up|military planning|exercises?|warships?|stationed)\b/gi,
  diplomatic: /\b(talks|summit|negotiat\w*|ceasefire|cease-fire|treaty|envoys?|diplomat\w*|ambassadors?|security council|condemn\w*|criticiz\w*|criticis\w*|peace (?:deal|plan|process)|phone call|agreement)\b/gi,
  economic: /\b(sanction\w*|tariffs?|embargo\w*|trade war|export (?:bans?|controls?|curbs?|restrictions?)|restrict\w*(?: \w+){0,3} exports?|price cap|aid package|frozen assets|blacklist\w*)\b/gi
};
function classify(text, llmType) {
  const hit = k => (text.match(LEX[k]) || []).length;
  if (hit('cyber')) return 'cyber'; if (hit('fortification')) return 'fortification';
  if (llmType && llmType !== 'other' && TYPES.includes(llmType)) return llmType;
  const best = ['attack', 'reinforcement', 'economic', 'diplomatic'].map(k => [k, hit(k)]).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : 'other';
}
const clampLat = v => Math.max(-85, Math.min(85, v));
function synthFlows(type, involved, G, lat, lon) {
  if (type === 'other') return [];
  if (type === 'fortification') return [{ from: [clampLat(lat), lon - 1.2], to: [clampLat(lat), lon + 1.2] }];
  if (involved.length >= 2) {
    if (type === 'diplomatic' || type === 'economic') { const a = G.centers[involved[0]], b = G.centers[involved[1]]; if (a && b) return [{ from: a, to: b }]; }
    // the country the story takes place in is the closest one to the story location; the arrow starts on the nearest land of the other country
    const d = involved.map(n => [n, G.nearest(n, lat, lon)]).filter(x => x[1]).sort((a, b) => a[1].dist - b[1].dist);
    if (d.length >= 2) return [{ from: d[1][1].pt, to: [lat, lon] }];
  }
  return [{ from: [clampLat(lat + 2.5), lon - 3], to: [lat, lon] }];
}

const EXTRACT = (names, count, covered, period = 'the last 24 hours') => `You are the analyst behind Antemeridian, a geopolitics morning briefing. From the numbered news items, choose the ${count} most important geopolitical developments of ${period} (conflict, security, diplomacy, sanctions, major energy or economic shocks with international impact). Merge items about the same event. Use ONLY facts stated in the items: never invent details, numbers, names or quotes. If an item is unclear, say less.${covered.length ? `\nAlready covered, do NOT repeat these: ${covered.join(' | ')}` : ''}
Return ONLY a JSON object: {"stories":[{"headline":"factual, max 110 chars","caption":"2-4 word on-screen title, e.g. America's State Department","place":"short name of the exact place, max 4 words, or empty","summary":"2-3 neutral sentences for the on-screen card","brief":"for the spoken briefing: ONE or TWO short sentences, max 30 words, serious and direct: who did what, where, the key number. No adjectives, no speculation, never say 'watch for' or 'it remains to be seen'","eventType":"attack|cyber|reinforcement|fortification|diplomatic|economic|other","scope":"local|global","region":"Europe|Americas|Middle East|Africa|Asia-Pacific|Global","country":"primary country","involvedCountries":["exact names from the list"],"tags":["2-3 short tags"],"lat":number,"lon":number,"flows":[{"from":[lat,lon],"to":[lat,lon]}],"items":[item numbers used]}]}
eventType: attack = strikes, shelling, missiles, drones, bombings, clashes; cyber = hacks and cyber attacks; reinforcement = troop or force deployments, build-ups, mobilisation, exercises; fortification = building or strengthening defences: border walls or fences, trenches, bunkers, defensive lines (flows = the two ends of the fortified line); diplomatic = talks, summits, meetings, calls, treaties, ceasefire negotiations (flows = between the countries involved); economic = sanctions, tariffs, embargoes, aid packages, trade measures (flows = from the country acting to the target); other = anything else (flows []).
scope: use "local" whenever any country, city or group from a country is named, and list every country in involvedCountries. Use "global" ONLY for stories with no country at all (worldwide markets, climate); then lat/lon may be 0 and flows [].
Rules: "items" is a list of the item numbers shown in square brackets, e.g. [3,7]. lat and lon are plain numbers like 49.0 and 32.0. flows: up to 3 arrows with approximate coordinates of places named in the items.
Example of one story: {"headline":"Russia launches drone barrage on Ukraine","caption":"Drone barrage","place":"Kyiv","summary":"Ukraine says it shot down most of the drones. Strikes hit energy sites in several regions.","brief":"Russia fired 162 drones at Ukraine overnight. Strikes hit energy sites in several regions.","eventType":"attack","scope":"local","region":"Europe","country":"Ukraine","involvedCountries":["Russia","Ukraine"],"tags":["War","Drones"],"lat":49.0,"lon":32.0,"flows":[{"from":[53.2,34.4],"to":[50.45,30.5]}],"items":[3,7]}
Order stories by importance. Valid country names: ${names.join('; ')}`;

const MEMO = `You write the detailed executive morning intelligence memo for Antemeridian. Use ONLY the facts in the provided stories; add no outside facts. Return ONLY JSON: {"bottomLine":"90-130 words: the day in brief, most important first","sections":[{"title":"theatre or region, e.g. Europe & NATO","level":"High|Moderate|Monitoring","body":"150-230 words in 2-3 short paragraphs separated by \\n\\n: what happened, the actors and numbers involved, why it matters. End with one sentence starting 'Assessment:' that is clearly your analysis"}]}. One section per region present in the stories, most important first. Serious, precise, no filler.`;

/* small models repeat "Assessment:" paragraphs: keep the facts and only the last assessment per section */
function tidyBody(body) {
  const out = []; let last = '';
  String(body).split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).forEach(p => { const m = p.match(/(?:^|\s)(Assessment:[\s\S]*)$/); if (m) { last = m[1].trim(); const rest = p.slice(0, m.index).trim(); if (rest) out.push(rest); } else out.push(p); });
  if (last) out.push(last); return out.join('\n\n');
}
async function ogImage(url, f) {
  try { const r = await f(url, { headers: { 'user-agent': 'Mozilla/5.0 Antemeridian/0.3' }, signal: AbortSignal.timeout(8000) }); if (!r.ok) return null;
    const h = (await r.text()).slice(0, 200000), m = h.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) || h.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
    return m && /^https:/.test(m[1]) ? m[1].replace(/&amp;/g, '&') : null; } catch { return null; }
}
const words = t => new Set(String(t).toLowerCase().match(/[a-z]{4,}/g) || []);
const similar = (a, b) => { const x = words(a), y = words(b), n = [...x].filter(w => y.has(w)).length; return n / Math.max(1, Math.min(x.size, y.size)) > .7; };

const sharedN = (a, b) => { const x = words(a), y = words(b); return [...x].filter(w => y.has(w)).length; };
const overlap = (a, b) => sharedN(a, b) / Math.max(1, Math.min(words(a).size, words(b).size));
/* story follow-ups: link each story to earlier saved days that covered the same thing */
function attachHistory(stories, past) {
  stories.forEach(s => { s.history = [];
    for (const b of past || []) {
      const m = (b.stories || []).find(o => sharedN(o.headline, s.headline) >= 3 || (((o.involvedCountries || []).some(c => (s.involvedCountries || []).includes(c))) && (o.eventType === s.eventType || sharedN(o.headline, s.headline) >= 2)));
      if (m) s.history.push({ date: b.forDate, headline: m.headline, url: m.url, source: m.source }); if (s.history.length >= 3) break; } });
}
function build(parsed, ctx, startId) {
  const { items, names, centers, G } = ctx, detect = ctx.detect || makeDetector(names), real = q => okPt(q) && (Math.abs(q[0]) > .01 || Math.abs(q[1]) > .01);
  const list0 = Array.isArray(parsed) ? parsed : parsed.stories || parsed.Stories || Object.values(parsed).find(Array.isArray) || [];
  const best = h => { const w = words(h); let b = null, sc = 0; items.forEach(i => { const o = [...words(i.title)].filter(x => w.has(x)).length; if (o > sc) { sc = o; b = i; } }); return b; };
  const num = v => { const n = typeof v === 'string' ? parseFloat(v) : v; return Number.isFinite(n) ? n : NaN; };
  const pt = q => Array.isArray(q) ? [num(q[0]), num(q[1])] : q && typeof q === 'object' ? [num(q.lat ?? q.latitude), num(q.lon ?? q.lng ?? q.longitude)] : [NaN, NaN];
  const out = [];
  for (const s of list0) {
    if (!s || !s.headline) continue;
    let idx = [].concat(s.items ?? s.item ?? []).map(n => parseInt(String(n).replace(/\D/g, ''), 10)).filter(Number.isFinite);
    if (idx.includes(0)) idx = idx.map(n => n + 1);
    let used = idx.map(n => items[n - 1]).filter(Boolean);
    if (!used.length) { const b = best(s.headline); if (b) used = [b]; }
    if (!used.length) continue;
    // fact check: other outlets that reported the same event count as corroboration
    used = used.concat(items.filter(i => !used.includes(i) && sharedN(i.title, s.headline) >= 3 && overlap(i.title, s.headline) >= .5)).slice(0, 8);
    const nSrc = new Set(used.map(u => u.source)).size, p = used[0], summary = s.summary || p.summary || s.headline, listed = normCountries([...(s.involvedCountries || []), s.country], names), involved = [...new Set([...listed, ...detect(`${s.headline} ${summary}`)])].slice(0, 4);
    // "global" only when no country is involved at all (the small models label far too many stories global)
    const global = !involved.length && (String(s.scope).toLowerCase() === 'global' || s.region === 'Global');
    let [lat, lon] = pt([s.lat ?? s.latitude, s.lon ?? s.lng ?? s.longitude]), flows = (s.flows || []).map(f => ({ from: pt(f.from), to: pt(f.to) })).filter(f => okPt(f.from) && okPt(f.to)).slice(0, 3);
    if (!global && !real([lat, lon])) [lat, lon] = flows[0]?.to || centers[involved[0]] || [NaN, NaN];
    if (!global && !real([lat, lon])) continue;
    if (!global && involved.length) { const nr = involved.map(n => G.nearest(n, lat, lon)).filter(Boolean); if (nr.length && Math.min(...nr.map(x => x.dist)) > 25) [lat, lon] = centers[involved[0]]; }   // the AI's point is nowhere near the countries it named
    if (global) { lat = 10; lon = -35; flows = []; }
    const type = classify(`${s.headline} ${summary}`, s.eventType);
    // arrows must start on land: move an origin that lies more than 1.5° from every involved country to the nearest border or coast
    if (!global && type !== 'fortification' && involved.length) flows = flows.map(f => { const c = involved.map(n => G.nearest(n, f.from[0], f.from[1])).filter(Boolean).sort((x, y) => x.dist - y.dist)[0]; return c && c.dist > 1.5 ? { ...f, from: c.pt } : f; });
    if (!global && type !== 'other' && !flows.length) flows = synthFlows(type, involved, G, lat, lon);
    if (out.some(o => similar(o.headline, s.headline))) continue;
    out.push({ _used: used, id: 's' + (startId + out.length), caption: String(s.caption || '').slice(0, 40), place: global ? '' : String(s.place || '').slice(0, 40), confidence: nSrc >= 3 ? 'confirmed' : nSrc === 2 ? 'corroborated' : 'single', sourceCount: nSrc, eventType: type, scope: global ? 'global' : 'local', country: global ? 'Global' : (normCountries([s.country], names)[0] ? s.country : involved[0] || s.country || ''), region: global ? 'Global' : (s.region && s.region !== 'Global' ? s.region : regionOf(lat, lon)), lat, lon, zoom: 2.1, involvedCountries: global ? [] : involved, tags: [].concat(s.tags || []).slice(0, 3),
      headline: String(s.headline).slice(0, 140), summary, brief: s.brief ? String(s.brief) : (summary.match(/^.*?[.!?](\s|$)/) || [summary])[0].trim(), source: p.source, published: used.map(u => u.published).sort().pop(), url: p.link, photo: used.find(u => u.image)?.image || null,
      sources: [...new Map(used.map(u => [u.link, { source: u.source, url: u.link, title: u.title }])).values()], flows });
  }
  return out;
}

const pad2 = n => String(n).padStart(2, '0'), localDate = d => { d = new Date(d); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };

async function run(cfg, { root, day = 'today', past = [], onProgress = () => {}, onPartial = () => {}, fetchImpl = fetch, llm = complete } = {}) {
  const fromH = day === 'yesterday' ? 24 : 0, ref = new Date(Date.now() - fromH * 3600e3), period = fromH ? 'the previous day (the items are 24 to 48 hours old)' : 'the last 24 hours';
  const names = countryNames(root), G = geoIndex(root);
  onProgress('Fetching feeds…');
  const { items, status } = await gather({ feeds: activeFeeds(cfg), maxItems: cfg.maxItems, minAgeH: fromH, maxAgeH: fromH + 24, fetchImpl });
  const okFeeds = status.filter(s => s.ok).length;
  if (!items.length) throw new Error(`No articles from the last 24 hours (${okFeeds}/${status.length} feeds reachable). ${fromH ? 'The feeds may not reach back that far.' : 'Check your internet connection.'}`);
  const lineOf = i => `[${items.indexOf(i) + 1}] (${i.source}, ${i.published.slice(0, 16).replace('T', ' ')}Z) ${i.title.slice(0, 220)} — ${i.summary.slice(0, 260)}`;
  const ctx = { items, names, centers: G.centers, G }, stories = [], used = new Set(), notes = [];
  const snapshot = partial => ({ generatedAt: new Date().toISOString(), forDate: localDate(ref), refTime: ref.toISOString(), windowHours: 24, isMock: false, model: cfg.model, memo: null, feedStatus: status, notes: notes.slice(), partial, stories: stories.map(s => ({ ...s })) });
  // one round: ask for `count` stories from the articles not used yet (so the model cannot repeat earlier stories)
  const batch = async (count, covered, required) => {
    const pool = items.filter(i => !used.has(i)); if (pool.length < 1) return 0;
    const raw = await llm(cfg, { system: EXTRACT(names, count, covered, period), user: `Select the ${count} most important stories from these items:\n${pool.map(lineOf).join('\n')}`, model: cfg.model, maxTokens: count * 700 + 900 }, fetchImpl);
    let got; try { got = build(parseJson(raw), ctx, stories.length); } catch (e) { got = []; }
    if (!got.length) { const f = path.join(os.tmpdir(), 'antemeridian-last-llm-output.txt'); try { fs.writeFileSync(f, String(raw)); } catch {}
      throw new Error(`The model returned no usable stories. Its answer started with: ${String(raw).slice(0, 300).replace(/\s+/g, ' ')} ... (full text saved to ${f})`); }
    got.forEach(g => (g._used || []).forEach(i => used.add(i)));
    got = got.filter(g => !stories.some(o => similar(o.headline, g.headline)));
    await Promise.all(got.map(async s => { const og = await ogImage(s.url, fetchImpl); if (og) s.photo = og; }));
    stories.push(...got.map(({ _used, ...s }) => s)); attachHistory(stories, past); return got.length;
  };
  const first = Math.min(3, cfg.maxStories);
  onProgress(`Read ${items.length} articles from ${okFeeds} feeds. Finding the top stories with ${cfg.model}…`);
  await batch(first, [], true);
  onPartial(snapshot(true));
  for (let round = 1; stories.length < cfg.maxStories && round <= 3; round++) {
    const need = cfg.maxStories - stories.length;
    onProgress(`Top ${stories.length} ready. Looking for ${need} more…`);
    try {
      const n = await batch(Math.min(need, 4), stories.map(s => s.headline), false);
      if (n) onPartial(snapshot(true)); else { notes.push(items.length - used.size < 1 ? 'No unused articles left' : `Round ${round + 1}: no further distinct stories found`); break; }
    } catch (e) { notes.push(`Round ${round + 1} failed: ${e.message.slice(0, 110)}`); }
  }
  if (stories.length < cfg.maxStories) notes.unshift(`Only ${stories.length} of ${cfg.maxStories} stories (${items.length} articles read)`);
  onProgress(`Writing the detailed memo with ${cfg.memoModel || cfg.model}…`);
  let memo = null;
  try { memo = parseJson(await llm(cfg, { system: MEMO, user: JSON.stringify(stories.map(s => ({ region: s.region, country: s.country, type: s.eventType, headline: s.headline, summary: s.summary, tags: s.tags }))), model: cfg.memoModel || cfg.model, maxTokens: 4500 }, fetchImpl)); }
  catch (e) { onProgress('Memo failed, using story summaries instead: ' + e.message.slice(0, 120)); }
  if (memo && Array.isArray(memo.sections)) memo.sections = memo.sections.map(x => ({ ...x, body: tidyBody(x.body) }));
  return { ...snapshot(false), memo };
}

const bdir = dir => path.join(dir, 'briefings');
const listBriefings = dir => { try { return fs.readdirSync(bdir(dir)).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)).sort().reverse(); } catch { return []; } };
const loadBriefing = (dir, date) => { try { return JSON.parse(fs.readFileSync(path.join(bdir(dir), `${date}.json`), 'utf8')); } catch { return null; } };
const writeCache = (dir, b) => { if (!b.forDate) b.forDate = localDate(b.generatedAt); fs.mkdirSync(bdir(dir), { recursive: true }); fs.writeFileSync(path.join(bdir(dir), `${b.forDate}.json`), JSON.stringify(b)); };
function readCache(dir) {
  const l = listBriefings(dir); if (l.length) return loadBriefing(dir, l[0]);
  try { const b = JSON.parse(fs.readFileSync(path.join(dir, 'briefing-latest.json'), 'utf8')); writeCache(dir, b); return b; } catch { return null; }   // older versions
}
module.exports = { makeDetector, regionOf, tidyBody, attachHistory, geoIndex, geoCenters, run, readCache, writeCache, listBriefings, loadBriefing, localDate, normCountries, countryNames, classify, build };
