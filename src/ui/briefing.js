/* ui/briefing.js: header, audio bar, navigation, feed, story cards over the globe, live captions, place labels, résumé page, settings, exports */
const $ = id => document.getElementById(id);
const fmtDay = iso => new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const fmtShort = iso => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).toUpperCase();
const fmtTime = iso => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ICON = { play: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>', pause: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  pin: '<svg viewBox="0 0 24 32" fill="currentColor"><path d="M12 0a9 9 0 0 0-9 9c0 7 9 21 9 21s9-14 9-21a9 9 0 0 0-9-9zm0 12.5A3.5 3.5 0 1 1 12 5.5a3.5 3.5 0 0 1 0 7z"/></svg>' };
const EV = { attack: ['Military attack', 0xff2d46], cyber: ['Cyber attack', 0x39ff88], reinforcement: ['Reinforcement', 0xff9a1f], fortification: ['Fortification', 0xffd24a],
  diplomatic: ['Diplomacy', 0xf2f2f2], economic: ['Economic pressure', 0xb57bff], other: ['Developing', 0xc8c8cc] };
const typeOf = s => EV[s.eventType] ? s.eventType : 'other', ev = s => EV[typeOf(s)], hex = n => '#' + n.toString(16).padStart(6, '0');
const REGIONS = { Europe: [50, 15, 2.7], 'Middle East': [27, 45, 2.7], Americas: [10, -80, 3.2], 'Asia-Pacific': [20, 115, 3], Africa: [5, 20, 3] };
const isGlobal = s => s.scope === 'global';
const dayOf = b => b.forDate ? b.forDate + 'T12:00:00' : b.generatedAt;
const localDate = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const CONF = { confirmed: n => `✔ Confirmed · ${n} sources`, corroborated: n => `✔ Corroborated · ${n} sources`, single: () => '⚠ Single source' };
const confBadge = s => `<span class="cf ${s.confidence || 'single'}">${(CONF[s.confidence] || CONF.single)(s.sourceCount || 1)}</span>`;
const histHtml = s => (s.history && s.history.length) ? `<div class="hist"><b>EARLIER COVERAGE</b>${s.history.map(h => `<a href="${esc(h.url)}" target="_blank" rel="noopener">${fmtShort(h.date + 'T12:00:00')} · ${esc(h.headline)}</a>`).join('')}</div>` : '';
let globeStyle = 'satellite', captionsOn = false, B = null, cur = -1, globeReady = false, usingFallback = false, refreshing = false, audioCbs, tab = 'globe', ttsEngine = null, labelData = [], capKey = '', F = { region: 'All', type: null, hours: 24, q: '' };

function photo(s) {
  if (s.photo) return s.photo;
  const c = hex(ev(s)[1]), rings = [30, 60, 90, 120].map(r => `<circle cx='300' cy='120' r='${r}'/>`).join('');
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 150'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#2b2b2e'/><stop offset='1' stop-color='#0c0c0d'/></linearGradient></defs><rect width='400' height='150' fill='url(#g)'/><g stroke='${c}' stroke-opacity='.3' fill='none'>${rings}</g><text x='24' y='92' font-family='Segoe UI,Arial,sans-serif' font-size='38' font-weight='700' fill='#fff' fill-opacity='.85'>${esc(isGlobal(s) ? 'Global' : s.country)}</text><text x='24' y='116' font-family='monospace' font-size='11' fill='#fff' fill-opacity='.4'>NO PHOTO</text></svg>`);
}
function visible(s) {
  const age = (Date.parse(B.refTime || B.generatedAt) - Date.parse(s.published)) / 3600e3;
  return (F.region === 'All' || s.region === F.region) && (!F.type || typeOf(s) === F.type) && (B.isMock || age <= F.hours)
    && (!F.q || `${s.headline} ${s.summary} ${s.country} ${(s.tags || []).join(' ')}`.toLowerCase().includes(F.q));
}

/* ---------- selection: globe + cards + labels ---------- */
function viewFor(s) {
  const fl = s.flows || []; if (!fl.length) return [s.lat, s.lon, s.zoom || 2.1];
  const vs = fl.flatMap(f => [GEO.ll(...f.from), GEO.ll(...f.to)]), c = vs.reduce((a, v) => a.add(v), new THREE.Vector3()).normalize();
  return [Math.asin(c.y) * 180 / Math.PI, Math.atan2(-c.z, c.x) * 180 / Math.PI, Math.max(1.9, Math.min(3.6, 1.6 + Math.max(...vs.map(v => v.angleTo(c))) * 2.6))];
}
function renderCards(s) {
  const words = s.headline.split(' '), n = Math.min(4, Math.max(1, words.length - 1));
  $('hcLogo').textContent = (s.source || '?').trim()[0].toUpperCase(); $('hcSrc').textContent = s.source; $('hcDate').textContent = fmtShort(s.published);
  $('hcTitle').innerHTML = `<mark>${esc(words.slice(0, n).join(' '))}</mark> ${esc(words.slice(n).join(' '))}`;
  $('hcMeta').textContent = `Headline as published · ${(CONF[s.confidence] || CONF.single)(s.sourceCount || 1).replace(/^[✔⚠] /, '')}`;
  $('pcSrc').textContent = s.source; const im = $('pcImg'); im.onerror = () => { im.onerror = null; im.src = photo({ ...s, photo: null }); }; im.src = photo(s);
  const c = $('cards'); c.classList.remove('cin'); void c.offsetWidth; c.classList.add('cin');
}
function setLabels(s) {
  const L = [];
  if (!isGlobal(s)) {
    const act = ['attack', 'cyber', 'reinforcement'].includes(typeOf(s)) ? (s.involvedCountries || [])[0] : null;
    (s.involvedCountries || []).slice(0, 3).forEach(n => { const c = Globe.center(n); if (c) L.push({ k: 'c', n, t: n.replace('United States of America', 'United States').toUpperCase(), lat: c[0], lon: c[1], act: n === act }); });
    if (s.place) L.push({ k: 'p', t: s.place.toUpperCase(), sub: String(s.country || '').toUpperCase(), lat: s.lat, lon: s.lon });
  }
  labelData = L;
  $('labels').innerHTML = L.map(l => l.k === 'p' ? `<div class="lb pin">${ICON.pin}<span><b>${esc(l.t)}</b><em>${esc(l.sub)}</em></span></div>` : `<div class="lb tag${l.act ? ' act' : ''}">${Globe.flagUrl(l.n) ? `<img class="fl" alt="" src="${Globe.flagUrl(l.n)}">` : ''}${esc(l.t)}</div>`).join('');
}
function select(i, fromAudio = false) {
  if (!B || !B.stories[i]) return;
  if (tab !== 'globe') setTab('globe');
  cur = i; const s = B.stories[i], color = ev(s)[1];
  if (isGlobal(s)) { Effects.clear(); Globe.highlight([], color); Globe.setActive(-1); Globe.hold(true); Globe.flyTo(10, -35, 3.4); $('gdot').classList.remove('hide'); }
  else { Globe.hold(false); $('gdot').classList.add('hide'); Globe.highlight(s.involvedCountries, color, { actor: ['attack', 'cyber', 'reinforcement'].includes(typeOf(s)) ? (s.involvedCountries || [])[0] : null, glitch: typeOf(s) === 'cyber' }); Effects.show(s); Globe.setActive(i, color); Globe.flyTo(...viewFor(s)); }
  setLabels(s); renderCards(s); capKey = '';
  $('pn').textContent = `${pad(i + 1)}/${pad(B.stories.length)} · ${isGlobal(s) ? 'Global' : s.country}`;
  renderFeed(true);
  if (!fromAudio && AudioPlayer.playing) AudioPlayer.jump(i + 1);
}
const step = d => { const n = B.stories.length; select((cur + d + n) % n); };

/* ---------- live captions (words appear as they are spoken) + label tracking ---------- */
const STOP = new Set(['The', 'A', 'An', 'In', 'On', 'At', 'It', 'He', 'She', 'They', 'This', 'That', 'There', 'And', 'But', 'Of', 'To', 'For', 'With', 'As', 'By', 'Is', 'Are', 'Was', 'Were', 'Antemeridian']);
const isEnt = w => /\d/.test(w) || (/^[A-Z][a-z]/.test(w) && !STOP.has(w.replace(/[^A-Za-z]/g, '')));
const capGroups = text => { const w = String(text).split(/\s+/).filter(Boolean), g = []; let c = []; w.forEach((x, i) => { c.push({ x, i }); if (/[.,;:!?]$/.test(x) || c.length >= 3) { g.push(c); c = []; } }); if (c.length) g.push(c); return g; };
function drawCaption(text, frac) {
  const g = capGroups(text); if (!g.length) return; const n = g.reduce((a, x) => a + x.length, 0), idx = Math.min(n - 1, Math.floor(frac * n)), gi = Math.max(0, g.findIndex(x => x.some(y => y.i === idx))), key = text + '|' + gi;
  if (key === capKey) return; capKey = key; $('caption').innerHTML = g[gi].map(y => `<span class="${isEnt(y.x) ? 'e' : ''}">${esc(y.x)}</span>`).join(' ');
}
const applyCaptions = () => { $('caption').classList.toggle('hide', !captionsOn); capKey = ''; if (!captionsOn) $('caption').textContent = ''; };
function uiLoop() {
  requestAnimationFrame(uiLoop); if (!B || tab !== 'globe') return;
  const lab = $('labels').children; labelData.forEach((l, i) => { const el = lab[i], p = Globe.project(l.lat, l.lon); if (!el) return; el.style.display = p ? '' : 'none'; if (p) el.style.transform = l.k === 'p' ? `translate(${p.x - 10}px,${p.y - 26}px)` : `translate(${p.x}px,${p.y}px) translate(-50%,-50%)`; });
  if (!captionsOn) return;
  const n = AudioPlayer.playing && AudioPlayer.now && AudioPlayer.now();
  if (n && n.text) drawCaption(n.text, n.frac);
  else if (!AudioPlayer.playing) { const s = B.stories[cur]; if (s) drawCaption(s.caption || (isGlobal(s) ? 'Global' : s.country), 0); }
}

/* ---------- feed / nav / memo card / ticker ---------- */
function renderFeed(scrollToSel) {
  const keep = $('side').scrollTop;
  $('feed').innerHTML = B.stories.map((s, i) => {
    const [label, color] = ev(s), sel = i === cur;
    return `<article class="fc${sel ? ' sel' : ''}${visible(s) ? '' : ' hide'}" data-i="${i}" style="--evc:${hex(color)}">
     <div class="fh"><span class="src">${esc(s.source)}</span><span>${fmtTime(s.published)}</span></div>
     <div class="fb"><h3>${esc(s.headline)}</h3>${sel ? '' : `<img data-i="${i}" alt="" src="${photo(s)}">`}</div>
     <div class="ft"><span style="color:${hex(color)}">● ${label}</span><span>${isGlobal(s) ? 'Global' : esc(s.country)}</span></div>
     ${sel ? `<p>${esc(s.summary)}</p><div class="tags">${[isGlobal(s) ? 'Global' : s.country, s.region, ...(s.tags || [])].map(t => `<span>${esc(t)}</span>`).join('')}</div>
      <div style="margin-bottom:8px">${confBadge(s)}</div>${histHtml(s)}
      <div class="acts"><button data-act="read" data-i="${i}">▶ Read aloud</button><a href="${esc(s.url)}" target="_blank" rel="noopener">Read original ↗</a></div>` : ''}</article>`;
  }).join('');
  $('feed').querySelectorAll('img').forEach(im => { im.onerror = () => { im.onerror = null; im.src = photo({ ...B.stories[+im.dataset.i], photo: null }); }; });
  $('side').scrollTop = keep;
  if (scrollToSel) { const el = $('feed').querySelector('.sel'); if (el) el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
}
function renderNav() {
  $('regions').innerHTML = ['All', ...Object.keys(REGIONS)].map(r => `<button class="nb${F.region === r ? ' on' : ''}" data-r="${r}"><span>${r === 'All' ? 'Global overview' : r}</span><b>${r === 'All' ? B.stories.length : B.stories.filter(s => s.region === r).length}</b></button>`).join('');
  $('types').innerHTML = Object.keys(EV).filter(t => B.stories.some(s => typeOf(s) === t)).map(t => `<button class="nb${F.type === t ? ' on' : ''}" data-t="${t}"><span><i style="background:${hex(EV[t][1])}"></i>${EV[t][0]}</span><b>${B.stories.filter(s => typeOf(s) === t).length}</b></button>`).join('');
}
function renderMemoCard() {
  const txt = B.memo?.bottomLine || `${B.stories.length} developments in the last ${B.windowHours} hours, led by ${B.stories.slice(0, 3).map(s => isGlobal(s) ? 'global markets' : s.country).join(', ')}.`;
  $('memoCard').innerHTML = `<h4>DAILY INTELLIGENCE MEMO</h4><p>${esc(txt)}</p><button id="openMemo">Open full résumé →</button>`; $('openMemo').onclick = () => setTab('memo');
}
function renderTicker() { const t = B.stories.map(s => `<span>${esc(s.headline)}</span>`).join('<i>◆</i>') + '<i>◆</i>'; $('tickTrack').innerHTML = t + t; }

/* ---------- résumé page + exports ---------- */
const LV = { High: ['Critical impact', '#ff2d46'], Moderate: ['Developing', '#ffb02e'], Monitoring: ['Monitoring', '#8e8e97'] };
const bars = (rows, color) => { const max = Math.max(1, ...rows.map(r => r[1])); return rows.map(([n, v, c]) => `<div class="bar" style="--c:${c || color}"><span>${esc(n)}</span><div><i style="width:${v / max * 100}%"></i></div><b>${v}</b></div>`).join(''); };
const groupsOf = () => { const g = {}; B.stories.forEach(s => (g[s.region] ||= []).push(s)); return g; };
const sectionsOf = () => B.memo?.sections || Object.entries(groupsOf()).map(([r, ss]) => ({ title: r, level: '', body: ss.map(s => s.summary).join('\n\n') }));
const overviewOf = () => B.memo?.bottomLine || `${B.stories.length} developments matter most in the last ${B.windowHours} hours, led by ${B.stories.slice(0, 3).map(s => isGlobal(s) ? 'global markets' : s.country).join(', ')}.`;
function renderMemoView() {
  const roman = ['I', 'II', 'III'], groups = groupsOf();
  $('memoMain').innerHTML = `<article><div class="meta">ANTEMERIDIAN · GENERAL RÉSUMÉ · ${fmtDay(dayOf(B)).toUpperCase()}${B.isMock ? ' · SAMPLE DATA' : ''}</div>
   <h1>The 24-hour global résumé</h1><p class="sub">Intelligence summary of the key diplomatic, military and economic developments of the last 24 hours.</p>
   <h2>${roman[0]}. STRATEGIC OVERVIEW</h2><p>${esc(overviewOf())}</p><h2>${roman[1]}. THEATRE ANALYSIS</h2>
   ${sectionsOf().map(x => { const lv = LV[x.level]; return `<h3>${esc(x.title)}${lv ? ` | <span class="lv" style="color:${lv[1]}">${lv[0]} [${esc(x.level)}]</span>` : ''}</h3>${String(x.body).split(/\n\s*\n/).map(p => `<p>${esc(p)}</p>`).join('')}`; }).join('')}
   <h2>${roman[2]}. DISPATCHES</h2>
   ${Object.entries(groups).map(([r, ss]) => `<h3>${esc(r)}</h3>${ss.map(s => { const i = B.stories.indexOf(s); return `<div class="disp"><b style="color:${hex(ev(s)[1])}">${ev(s)[0]}</b> · <b>${isGlobal(s) ? 'Global' : esc(s.country)}</b> &nbsp; ${confBadge(s)}<p><b>${esc(s.headline)}</b><br>${esc(s.summary)}</p>
     <div class="chips">${(s.sources || [{ source: s.source, url: s.url }]).map(x => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.source)}</a>`).join('')}</div>${histHtml(s)}
     <div class="acts"><button data-g="${i}">View on globe</button><a href="${esc(s.url)}" target="_blank" rel="noopener">Read full source dispatch ↗</a></div></div>`; }).join('')}`).join('')}</article>`;
  const reg = Object.entries(groups).map(([r, ss]) => [r, ss.length]), typ = Object.keys(EV).map(t => [EV[t][0], B.stories.filter(s => typeOf(s) === t).length, hex(EV[t][1])]).filter(r => r[1]);
  const act = {}; B.stories.forEach(s => (s.involvedCountries || []).forEach(c => act[c] = (act[c] || 0) + 1));
  const src = {}; B.stories.forEach(s => new Set((s.sources || [{ source: s.source }]).map(x => x.source)).forEach(n => src[n] = (src[n] || 0) + 1));
  const cc = { confirmed: 0, corroborated: 0, single: 0 }; B.stories.forEach(s => cc[s.confidence || 'single']++);
  $('memoSide').innerHTML = `<div class="sec">GEOGRAPHIC DISTRIBUTION</div>${bars(reg, '#f2f2f4')}<div class="sec">EVENT TYPES</div>${bars(typ)}
   <div class="sec">KEY ACTORS</div>${bars(Object.entries(act).sort((a, b) => b[1] - a[1]).slice(0, 8), '#ff2d46') || '<span class="sub">None</span>'}
   <div class="sec">FACT CHECK</div>${bars([['Confirmed (3+ sources)', cc.confirmed, '#39d98a'], ['Corroborated (2)', cc.corroborated, '#ffb02e'], ['Single source', cc.single, '#8e8e97']])}
   <div class="sec">SOURCES</div><div class="chips">${Object.entries(src).map(([n, c]) => `<span class="tags"><span>${esc(n)} (${c})</span></span>`).join('')}</div>
   <button class="big" id="exportPdf">Export PDF</button><button class="big" id="exportMd">Export Markdown</button><button class="big red" id="listenAll">Generate audio digest</button>`;
  $('exportPdf').onclick = exportPdf; $('exportMd').onclick = exportMemo; $('listenAll').onclick = () => AudioPlayer.jump(0);
}
function exportMemo() {
  const L = [`# Antemeridian résumé · ${fmtDay(dayOf(B))}`, '', '## Overview', overviewOf(), ''];
  sectionsOf().forEach(x => L.push(`## ${x.title}${x.level ? ' [' + x.level + ']' : ''}`, x.body, ''));
  L.push('## Dispatches'); B.stories.forEach(s => { L.push(`- **${isGlobal(s) ? 'Global' : s.country}**: ${s.headline} (${s.source}) ${s.url} · ${(CONF[s.confidence] || CONF.single)(s.sourceCount || 1)}`); (s.history || []).forEach(h => L.push(`  - earlier ${h.date}: ${h.headline}`)); });
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([L.join('\n')], { type: 'text/markdown' })); a.download = `antemeridian-${B.forDate || B.generatedAt.slice(0, 10)}.md`; a.click();
}
function printHtml() {
  const p = t => String(t).split(/\n\s*\n/).map(x => `<p>${esc(x)}</p>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>body{font:11pt/1.55 Georgia,serif;color:#111;margin:0}h1{font:700 22pt Arial,sans-serif;margin:0 0 4pt}h2{font:700 10pt Arial,sans-serif;letter-spacing:.12em;border-top:1px solid #999;padding-top:8pt;margin:20pt 0 6pt}h3{font:700 12pt Arial,sans-serif;margin:14pt 0 3pt}.m{font:9pt Arial,sans-serif;color:#666}.d{margin:6pt 0 10pt;padding:6pt 9pt;border-left:3px solid #c00;break-inside:avoid}.s{font:9pt Arial,sans-serif;color:#444}a{color:#900}</style></head><body>
  <div class="m">ANTEMERIDIAN · GENERAL RÉSUMÉ · ${esc(fmtDay(dayOf(B)).toUpperCase())}${B.isMock ? ' · SAMPLE DATA' : ''}</div><h1>The 24-hour global résumé</h1>
  <h2>I. STRATEGIC OVERVIEW</h2>${p(overviewOf())}<h2>II. THEATRE ANALYSIS</h2>${sectionsOf().map(x => `<h3>${esc(x.title)}${x.level ? ' [' + esc(x.level) + ']' : ''}</h3>${p(x.body)}`).join('')}
  <h2>III. DISPATCHES</h2>${B.stories.map(s => `<div class="d"><b>${esc(isGlobal(s) ? 'Global' : s.country)} · ${esc(ev(s)[0])}</b> <span class="s">(${esc((CONF[s.confidence] || CONF.single)(s.sourceCount || 1))})</span><br><b>${esc(s.headline)}</b><br>${esc(s.summary)}<br>
   <span class="s">Sources: ${(s.sources || [{ source: s.source, url: s.url }]).map(x => `<a href="${esc(x.url)}">${esc(x.source)}</a>`).join(', ')}</span>${(s.history || []).map(h => `<br><span class="s">Earlier ${esc(h.date)}: ${esc(h.headline)}</span>`).join('')}</div>`).join('')}
  <p class="s">Summaries are AI-generated from the linked sources and can contain errors. Check the original reports.</p></body></html>`;
}
async function exportPdf() {
  if (!window.antemeridianData || !antemeridianData.exportPdf) return exportMemo();
  $('status').textContent = 'Making the PDF…'; const r = await antemeridianData.exportPdf(printHtml(), `antemeridian-${B.forDate || B.generatedAt.slice(0, 10)}.pdf`);
  $('status').textContent = r.path ? 'PDF saved: ' + r.path : r.canceled ? 'PDF export cancelled' : 'PDF failed: ' + (r.error || 'unknown error');
}
function setTab(t) { tab = t; $('v-globe').classList.toggle('on', t === 'globe'); $('v-memo').classList.toggle('on', t === 'memo'); $('t-globe').classList.toggle('on', t === 'globe'); $('t-memo').classList.toggle('on', t === 'memo'); }

/* ---------- audio ---------- */
const firstSentence = t => (String(t).match(/^.*?[.!?](\s|$)/) || [t])[0].trim();
const audioScript = () => [`Morning briefing. ${fmtDay(dayOf(B))}. ${B.stories.length} developments.`, ...B.stories.map(s => `${isGlobal(s) ? 'Global' : s.country}. ${s.brief || firstSentence(s.summary)}`)].map(speechText);
const minutes = () => Math.max(1, Math.round(audioScript().join(' ').split(/\s+/).length / (155 * (+$('rate').value || 1))));
function fillVoices() {
  const vs = WebSpeechProvider.voices(); if (!vs.length) return;
  let saved = null; try { saved = (localStorage.getItem('antemeridian.voice') || localStorage.getItem('meridian.voice')); } catch (e) {}
  const cv = WebSpeechProvider.voice, pick = vs.find(v => cv && v.name === cv.name) || vs.find(v => v.name === saved) || WebSpeechProvider.pickMale();
  WebSpeechProvider.voice = pick; $('voice').innerHTML = vs.map(v => `<option value="${esc(v.name)}" ${v === pick ? 'selected' : ''}>${esc(v.name)}</option>`).join('');
}
function audioState() {
  if (!B) return; const p = AudioPlayer.playing, i = AudioPlayer.index;
  $('play').innerHTML = p ? ICON.pause : ICON.play; $('audiobar').classList.toggle('playing', p && !AudioPlayer.waiting);
  $('abSub').textContent = p ? (AudioPlayer.waiting ? 'Preparing voice…' : i === 0 ? 'Intro' : `Story ${i} of ${AudioPlayer.length - 1} · ${isGlobal(B.stories[i - 1]) ? 'Global' : B.stories[i - 1].country}`) : `≈ ${minutes()} min · ${B.stories.length} stories`;
  if (usingFallback) $('abSub').textContent += ' · Windows voice';
}
async function detectVoice() {
  ttsEngine = null; try { ttsEngine = window.antemeridianTTS ? await antemeridianTTS.available() : null; } catch (e) {}
  if (ttsEngine && window.StreamPlayer) { window.AudioPlayer = window.StreamPlayer; usingFallback = false; $('voice').style.display = 'none'; $('abLabel').textContent = 'AI AUDIO BRIEFING · ' + String(ttsEngine).toUpperCase(); }
  else { window.AudioPlayer = window.SegmentPlayer; $('voice').style.display = ''; $('abLabel').textContent = 'AI AUDIO BRIEFING'; }
  AudioPlayer.setVolume(+$('vol').value); AudioPlayer.setRate && AudioPlayer.setRate(+$('rate').value);
  if (B) { AudioPlayer.init(audioScript(), audioCbs); audioState(); }
}
async function wireAudio() {
  $('wave').innerHTML = Array.from({ length: 64 }, (_, i) => `<span style="--h:${20 + Math.round(Math.abs(Math.sin(i * 1.7) * Math.cos(i * .45)) * 80)}%;--d:${-(i % 9) * .11}s"></span>`).join('');
  audioCbs = { fallback: () => { usingFallback = true; $('voice').style.display = ''; fillVoices(); audioState(); }, segment: i => { if (i === 0) { $('gdot').classList.add('hide'); Globe.hold(false); Globe.overview(); capKey = ''; } else select(i - 1, true); }, state: audioState };
  $('play').innerHTML = ICON.play; $('play').onclick = () => AudioPlayer.toggle(); $('next').onclick = () => AudioPlayer.next(); $('prev').onclick = () => AudioPlayer.prev();
  $('rate').onchange = e => { AudioPlayer.setRate(+e.target.value); audioState(); };
  let sv = null; try { sv = (localStorage.getItem('antemeridian.vol') || localStorage.getItem('meridian.vol')); } catch (e) {} if (sv !== null) $('vol').value = sv;
  $('vol').oninput = e => AudioPlayer.setVolume(+e.target.value);
  $('vol').onchange = e => { try { localStorage.setItem('antemeridian.vol', e.target.value); } catch (x) {} if (!AudioPlayer.hasLiveVolume()) AudioPlayer.restart(); };
  $('voice').onchange = e => { const v = WebSpeechProvider.voices().find(x => x.name === e.target.value); WebSpeechProvider.voice = v; try { localStorage.setItem('antemeridian.voice', v.name); } catch (x) {} AudioPlayer.restart(); };
  if ('speechSynthesis' in window) { speechSynthesis.onvoiceschanged = fillVoices; fillVoices(); }
  await detectVoice();
}

/* ---------- settings ---------- */
const KV = ['am_michael', 'am_fenrir', 'am_puck', 'bm_george', 'bm_fable', 'bm_lewis'], opt = (v, cur, l) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l || v}</option>`;
async function openSettings() {
  const modal = $('modal'), box = $('mbox'); modal.classList.remove('hide');
  if (!window.antemeridianData || !antemeridianData.settings) { box.innerHTML = '<h3>Settings</h3><p class="note">Settings are available in the desktop app.</p><div class="foot"><button class="btn" id="s-close">Close</button></div>'; $('s-close').onclick = closeSettings; return; }
  const s = await antemeridianData.settings.get(); let custom = (s.customFeeds || []).map(x => ({ ...x }));
  const customHtml = () => custom.map((c, i) => `<label style="flex-direction:row;align-items:center;gap:8px;color:var(--ink)"><input type="checkbox" data-c="${i}" ${c.on !== false ? 'checked' : ''}> ${esc(c.name)} <span class="note" style="flex:1;overflow:hidden;text-overflow:ellipsis">${esc(c.url)}</span><button class="btn" data-rm="${i}">Remove</button></label>`).join('');
  box.innerHTML = `<h3>Settings</h3><p class="note">Saved on this PC only. API keys are stored in the app’s data folder and never shown again.</p>
   <h4>AI MODEL</h4><div class="row"><label>Provider<select id="s-provider">${opt('anthropic', s.provider, 'Claude (Anthropic API)')}${opt('ollama', s.provider, 'Ollama (free, on this PC)')}${opt('openai', s.provider, 'OpenAI-compatible (e.g. Groq free tier)')}</select></label>
   <label>Model<input id="s-model" value="${esc(s.model)}"></label><label>Memo model (optional)<input id="s-memo" value="${esc(s.memoModel)}" placeholder="same as model"></label>
   <label>Claude API key<input id="s-akey" type="password" placeholder="${s.hasAnthropicKey ? 'saved ✓ (leave empty to keep)' : 'sk-ant-…'}"></label>
   <label>Compatible API key<input id="s-okey" type="password" placeholder="${s.hasOpenaiKey ? 'saved ✓ (leave empty to keep)' : ''}"></label><label>Compatible base URL<input id="s-obase" value="${esc(s.openaiBase)}"></label>
   <label>Ollama address<input id="s-ollama" value="${esc(s.ollamaUrl)}"></label></div><div style="display:flex;gap:10px;align-items:center"><button class="btn" id="s-test">Test AI connection</button><span class="note" id="s-testout"></span></div>
   <h4>VOICE</h4><p class="note" id="s-vstat">Checking the voice engines…</p><div class="row"><label>Engine<select id="s-tts">${opt('auto', s.tts, 'Automatic (best available)')}${opt('kokoro', s.tts, 'Kokoro (natural)')}${opt('piper', s.tts, 'Piper')}${opt('system', s.tts, 'Windows voice')}</select></label>
   <label>Kokoro voice<select id="s-kv">${KV.map(v => opt(v, s.kokoroVoice)).join('')}</select></label></div>
   <h4>DISPLAY</h4><label>Globe style<select id="s-gs">${opt('satellite', s.globeStyle, 'Satellite (flag-filled countries)')}${opt('dotted', s.globeStyle, 'Dotted (minimal)')}</select></label>
   <label style="flex-direction:row;align-items:center;gap:8px;color:var(--ink);font-size:13px"><input type="checkbox" id="s-cap" style="accent-color:var(--red)" ${s.captions ? 'checked' : ''}> Show live captions at the top of the globe while the briefing is read</label>
   <h4>NEWS SOURCES</h4><div class="feeds">${s.feeds.map((f, i) => `<label><input type="checkbox" data-f="${i}" ${f.on ? 'checked' : ''}> ${esc(f.name)}${f.optional ? ' <span class="note">(via Google News)</span>' : ''}</label>`).join('')}</div>
   <div id="s-custom">${customHtml()}</div><div class="add"><input id="s-fname" placeholder="Name"><input id="s-furl" placeholder="https://example.com/rss"><button class="btn" id="s-fadd">Add feed</button></div>
   <h4>BRIEFING</h4><div class="row"><label>Stories per briefing<input id="s-stories" type="number" min="3" max="15" value="${s.maxStories}"></label><label>Auto-refresh when older than (hours)<input id="s-auto" type="number" min="1" max="48" value="${s.autoRefreshHours}"></label></div>
   <p class="note" style="margin-top:18px">Antemeridian · MIT license · map data Natural Earth · imagery NASA · AI summaries can be wrong: always check the original article.</p>
   <div class="foot"><span class="note" id="s-msg"></span><button class="btn" id="s-close">Close</button><button class="btn red" id="s-save">Save</button></div>`;
  const redraw = () => { $('s-custom').innerHTML = customHtml(); };
  const voiceStatus = async () => {
    const v = antemeridianData.voice ? await antemeridianData.voice.status() : null, el = $('s-vstat'); if (!v || !el) return;
    const name = { kokoro: 'Kokoro (most natural)', piper: 'Piper (natural)' }[v.using] || 'the Windows voice';
    let t = `Now using: ${name}.`, extra = '';
    if (v.kokoroError) t += ` Kokoro could not start: ${v.kokoroError}`;
    else if ((v.wanted === 'kokoro' || v.wanted === 'auto') && !v.kokoroInstalled) t += ' Kokoro is not installed, so another voice is used. Kokoro is for advanced users: run "npm run setup-kokoro" in the project folder, then restart.';
    el.textContent = t;
    if (!v.piperReady && !v.kokoroInstalled) { el.insertAdjacentHTML('afterend', '<div style="display:flex;gap:10px;align-items:center;margin:6px 0"><button class="btn" id="s-vinstall">Install natural voice (about 85 MB)</button><span class="note" id="s-vprog"></span></div>');
      $('s-vinstall').onclick = async () => { $('s-vinstall').disabled = true; antemeridianData.voice.onProgress(m => { $('s-vprog').textContent = m; }); const r = await antemeridianData.voice.installPiper(); $('s-vprog').textContent = r.ok ? 'Installed ✓' : 'Failed: ' + r.error; await detectVoice(); voiceStatus(); }; }
  };
  voiceStatus();
  box.onclick = e => { const r = e.target.closest('[data-rm]'); if (r) { custom.splice(+r.dataset.rm, 1); redraw(); } };
  box.onchange = e => { const c = e.target.closest('[data-c]'); if (c) custom[+c.dataset.c].on = c.checked; };
  $('s-fadd').onclick = () => { const u = $('s-furl').value.trim(); if (!/^https?:\/\//.test(u)) { $('s-msg').textContent = 'The feed address must start with http:// or https://'; return; } custom.push({ name: $('s-fname').value.trim() || u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], url: u, on: true }); $('s-fname').value = $('s-furl').value = ''; redraw(); };
  $('s-close').onclick = closeSettings;
  $('s-test').onclick = async () => { $('s-testout').textContent = 'Testing… (save first if you changed anything)'; const r = await antemeridianData.settings.test(); $('s-testout').textContent = r.ok ? '✔ Connected' : '✖ ' + r.error; };
  $('s-save').onclick = async () => {
    const feeds = {}; box.querySelectorAll('[data-f]').forEach(c => { feeds[s.feeds[+c.dataset.f].name] = c.checked; });
    await antemeridianData.settings.set({ provider: $('s-provider').value, model: $('s-model').value, memoModel: $('s-memo').value, anthropicKey: $('s-akey').value, openaiKey: $('s-okey').value, openaiBase: $('s-obase').value, ollamaUrl: $('s-ollama').value,
      tts: $('s-tts').value, kokoroVoice: $('s-kv').value, captions: $('s-cap').checked, globeStyle: $('s-gs').value, maxStories: $('s-stories').value, autoRefreshHours: $('s-auto').value, feeds, customFeeds: custom });
    captionsOn = $('s-cap').checked; applyCaptions(); globeStyle = $('s-gs').value; Globe.setStyle(globeStyle); $('s-msg').textContent = 'Saved ✓'; await detectVoice(); fillArchive(); $('status').textContent = 'Settings saved. Press Refresh to use the new sources and model.';
  };
}
const closeSettings = () => $('modal').classList.add('hide');

/* ---------- show / archive / refresh / boot ---------- */
function show(b, keep) {
  B = b; $('subtitle').textContent = `GEOPOLITICAL BRIEFING · THE LAST 24 HOURS · ${fmtShort(dayOf(B))}`;
  $('live').textContent = B.isMock ? 'SAMPLE DATA' : '● LIVE · ' + B.model; $('live').className = 'pill' + (B.isMock ? '' : ' live');
  $('srcs').style.display = (B.feedStatus || (B.notes && B.notes.length)) ? '' : 'none'; $('srcs').open = !!(B.notes && B.notes.length);
  $('srcList').innerHTML = (B.notes || []).map(n => `<div style="color:#ffb02e"><span>⚠ ${esc(n)}</span></div>`).join('') + (B.feedStatus || []).map(x => `<div><span>${x.ok ? '●' : '○'} ${esc(x.name)}</span><span>${x.ok ? x.count : esc(x.error || 'failed')}</span></div>`).join('');
  renderNav(); renderMemoCard(); renderMemoView(); renderTicker(); fillArchive();
  if (!keep || !AudioPlayer.playing) AudioPlayer.init(audioScript(), audioCbs); audioState();
  if (!globeReady) { Globe.init($('globe'), B.stories, i => select(i), globeStyle); globeReady = true; } else Globe.setStories(B.stories);
  if (keep && cur >= 0 && cur < B.stories.length) { if (!isGlobal(B.stories[cur])) Globe.setActive(cur, ev(B.stories[cur])[1]); renderFeed(); } else select(0);
}
async function fillArchive() {
  const sel = $('archive'); if (!window.antemeridianData) return;
  const days = await DataLayer.days(), info = await DataLayer.info().catch(() => null), today = localDate(new Date()), yest = localDate(Date.now() - 864e5), here = B.isMock ? 'demo' : (B.forDate || localDate(B.generatedAt));
  const all = [...new Set([today, ...days])].sort().reverse(), name = d => d === today ? 'Today' : d === yest ? 'Yesterday' : fmtShort(d + 'T12:00:00');
  const opts = all.map(d => [d, name(d)]); if (!all.includes(yest) && info && info.configured) opts.push(['gen:yesterday', 'Yesterday · generate']);
  opts.push(['demo', 'Sample data · all animations']);
  sel.innerHTML = opts.map(([v, l]) => `<option value="${v}" ${v === here ? 'selected' : ''}>${l}</option>`).join(''); sel.classList.remove('hide');
}
async function pickDay(v) {
  if (v === 'gen:yesterday') return refresh({ day: 'yesterday' });
  if (v === 'demo') { show(JSON.parse(JSON.stringify(window.MOCK_BRIEFING))); $('status').textContent = 'Sample data: one story per animation type'; return; }
  const b = await DataLayer.day(v);
  if (b) { show(b); $('status').textContent = 'Saved briefing · ' + fmtShort(dayOf(b)); } else if (v === localDate(new Date())) refresh(); else fillArchive();
}
async function refresh(opts) {
  if (refreshing) return; refreshing = true; $('refresh').disabled = true; document.body.classList.add('loading'); let gotPartial = false;
  try {
    const b = await DataLayer.refresh(m => $('status').textContent = m, p => { show(p, gotPartial); gotPartial = true; }, opts);
    show(b, gotPartial); $('status').textContent = 'Updated ' + fmtTime(b.generatedAt) + (b.notes && b.notes.length ? ' · ' + b.notes[0] : ''); fillArchive();
  } catch (e) { $('status').textContent = 'Refresh failed: ' + e.message; }
  finally { refreshing = false; $('refresh').disabled = false; document.body.classList.remove('loading'); }
}
async function boot() {
  try { B = await DataLayer.load(); } catch (e) { $('feed').innerHTML = `<div class="mcard"><h4>Couldn’t load the briefing</h4><p>${esc(e.message)}</p></div>`; return; }
  const info = await DataLayer.info().catch(() => null); captionsOn = !!(info && info.captions); if (info && info.globeStyle) globeStyle = info.globeStyle; applyCaptions();
  await wireAudio(); show(B); uiLoop();
  if (info && info.configured) { if (B.isMock || Date.now() - Date.parse(B.generatedAt) > (info.autoRefreshHours || 6) * 3600e3) refresh(); }
  else if (info) $('status').textContent = 'Showing sample data. Open Settings to add your AI model, then press Refresh.';
  else $('status').innerHTML = '<a href="https://github.com/Styliks/antemeridian/releases/latest" target="_blank" rel="noopener" style="color:var(--red)">Web demo with sample data · download the desktop app for live news ↗</a>';
}

$('t-globe').onclick = () => setTab('globe'); $('t-memo').onclick = () => setTab('memo');
$('refresh').onclick = () => refresh(); $('archive').onchange = e => pickDay(e.target.value); $('gear').onclick = openSettings;
$('zin').onclick = () => Globe.zoom(.8); $('zout').onclick = () => Globe.zoom(1.25);
$('pp').onclick = () => step(-1); $('pnx').onclick = () => step(1);
$('search').oninput = e => { F.q = e.target.value.trim().toLowerCase(); renderFeed(); };
$('hours').oninput = e => { F.hours = +e.target.value; $('hoursLbl').textContent = F.hours >= 24 ? 'Last 24 h' : `Last ${F.hours} h`; renderFeed(); };
$('modal').onclick = e => { if (e.target === $('modal')) closeSettings(); };
$('feed').onclick = e => {
  if (e.target.closest('a')) return;
  const r = e.target.closest('[data-act="read"]'), c = e.target.closest('.fc'); if (!c) return;
  const i = +c.dataset.i; if (r) { select(i, true); AudioPlayer.jump(i + 1); } else select(i);
};
$('nav').onclick = e => {
  const r = e.target.closest('[data-r]'), t = e.target.closest('[data-t]');
  if (r) { F.region = r.dataset.r; const v = REGIONS[F.region]; Globe.hold(false); $('gdot').classList.add('hide'); if (v) { Effects.clear(); Globe.highlight([], 0xffffff); Globe.flyTo(v[0], v[1], v[2]); } else Globe.overview(); }
  if (t) F.type = F.type === t.dataset.t ? null : t.dataset.t;
  if (r || t) { renderNav(); renderFeed(); }
};
$('memoMain').onclick = e => { const g = e.target.closest('[data-g]'); if (g) select(+g.dataset.g); };
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('modal').classList.contains('hide')) return closeSettings(); if (B) setTab('globe'); return; }
  if (!B || /SELECT|INPUT/.test(e.target.tagName)) return;
  if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1);
  if (e.key === ' ') { e.preventDefault(); AudioPlayer.toggle(); }
});
boot();
