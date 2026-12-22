/* audio/audioPlayer.js
   StreamPlayer  = natural voice (Kokoro/Piper from Electron's main process). Splits the script into sentences, generates them a few ahead,
                   and schedules them back to back on one audio clock, so speech is continuous with no gaps between sentences or stories.
   SegmentPlayer = Windows/browser voices (Web Speech API), one utterance per story. Used as the fallback.
   Both expose the same interface: init, toggle, next, prev, jump, restart, setRate, setVolume, now, playing, index, length. */
window.WebSpeechProvider = {
  voice: null,
  voices() { return speechSynthesis.getVoices().filter(v => /^en/i.test(v.lang)); },
  pickMale() {
    const vs = this.voices(), male = /\b(David|Mark|George|Guy|Ryan|Daniel|James|Thomas|Richard|Brian|Christopher|Eric|Roger|Alex|Fred|Male)\b/i;
    const score = v => (/Natural|Online/i.test(v.name) ? 10 : 0) + (/Guy|Ryan|Christopher|Davis|Brian|Andrew|Eric|Roger|Steffan/i.test(v.name) ? 5 : 0) + (/Mark/i.test(v.name) ? -3 : 0) + (/en-(GB|US)/i.test(v.lang) ? 1 : 0);
    return [...vs].filter(v => male.test(v.name) || score(v) >= 10).sort((a, b) => score(b) - score(a))[0] || vs[0] || null;
  },
  speak(text, { rate, volume = 1, onend, onboundary }) { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = rate; u.volume = volume; u.lang = 'en-GB'; const v = this.voice || this.pickMale(); if (v) { u.voice = v; u.lang = v.lang; } u.onend = onend; u.onboundary = e => onboundary && onboundary(e.charIndex); speechSynthesis.speak(u); },
  pause() { speechSynthesis.pause(); }, resume() { speechSynthesis.resume(); }, stop() { speechSynthesis.cancel(); }
};

window.SegmentPlayer = (() => {
  let provider = WebSpeechProvider, segs = [], idx = 0, playing = false, paused = false, rate = 1, vol = 1, tok = 0, cb = {}, charIdx = 0, t0 = 0;
  const run = () => { const my = ++tok; charIdx = 0; t0 = performance.now(); cb.segment(idx); cb.state(); provider.speak(segs[idx], { rate, volume: vol, onboundary: c => { charIdx = c; }, onend: () => { if (my === tok) idx < segs.length - 1 ? (idx++, run()) : stop(); } }); };
  function play() { if (paused) { paused = false; playing = true; provider.resume(); cb.state(); } else { playing = true; run(); } }
  function pause() { playing = false; paused = true; provider.pause(); cb.state(); }
  function stop() { tok++; playing = paused = false; provider.stop(); idx = 0; cb.state(); }
  function jump(i) { idx = Math.max(0, Math.min(segs.length - 1, i)); paused = false; playing = true; run(); }
  return { init(s, c) { provider.stop(); tok++; idx = 0; playing = paused = false; segs = s; cb = c; }, setProvider(p) { provider = p; },
    toggle() { playing ? pause() : play(); }, next() { jump(idx + 1); }, prev() { jump(idx - 1); }, jump, restart() { if (playing) run(); },
    setVolume(v) { vol = v; }, hasLiveVolume: () => false, setRate(r) { rate = r; if (playing) run(); },
    now() { if (!playing || !segs[idx]) return null; const len = segs[idx].length, est = Math.min(1, (performance.now() - t0) / (len / (14 * rate) * 1000)); return { text: segs[idx], frac: charIdx > 0 ? Math.min(1, charIdx / len) : est, seg: idx }; },
    get playing() { return playing; }, get index() { return idx; }, get length() { return segs.length; }, get waiting() { return false; } };
})();

window.StreamPlayer = (() => {
  const LOOK = 3, sleep = ms => new Promise(r => setTimeout(r, ms));
  let ctx = null, gain = null, segs = [], chunks = [], cb = {}, rate = 1, vol = 1, playing = false, paused = false, cur = 0, sched = [], tok = 0, nextChunk = 0, nextTime = 0, bufs = new Map(), poll = null, epoch = 0, warmT = null, playingChunk = -1, waiting = false;
  const split = t => String(t).split(/(?<=[.!?])\s+(?=[A-Z0-9"'“])/).map(s => s.trim()).filter(Boolean);
  const ensureCtx = () => { if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); gain = ctx.createGain(); gain.gain.value = vol; gain.connect(ctx.destination); } };
  const bump = () => { epoch++; try { window.antemeridianTTS.epoch && window.antemeridianTTS.epoch(epoch); } catch (e) {} };
  const firstOf = seg => Math.max(0, chunks.findIndex(c => c.seg === seg));
  const need = i => {
    if (!bufs.has(i)) { const p = window.antemeridianTTS.speak(chunks[i].text, epoch, rate).then(b => ctx.decodeAudioData(b.buffer ? b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) : b)); bufs.set(i, p); p.catch(() => bufs.delete(i)); }
    return bufs.get(i);
  };
  const kill = () => { sched.forEach(s => { try { s.src.stop(); } catch (e) {} }); sched = []; playingChunk = -1; };
  function warm(ms) { clearTimeout(warmT); warmT = setTimeout(() => { try { ensureCtx(); for (let i = 0; i < Math.min(3, chunks.length); i++) need(i).catch(() => {}); } catch (e) {} }, ms); }
  function quiet() { tok++; kill(); clearInterval(poll); playing = paused = false; waiting = false; }
  function stopAll() { quiet(); cur = 0; cb.state && cb.state(); }
  function fail(e) {
    console.error('Natural voice failed, using the Windows voice instead:', e);
    if (window.AudioPlayer === StreamPlayer) { const c = cb, s = segs, at = cur, was = playing; quiet(); window.AudioPlayer = SegmentPlayer; SegmentPlayer.init(s, c); c.fallback && c.fallback(); if (was) SegmentPlayer.jump(at); }
  }
  async function pump(my, startIdx) {
    while (my === tok && nextChunk < chunks.length) {
      for (let k = 0; k <= LOOK; k++) if (nextChunk + k < chunks.length) need(nextChunk + k).catch(() => {});
      let buf;
      try { buf = await need(nextChunk); } catch (e) { if (my !== tok) return; if (String(e && e.message).includes('cancelled')) { await sleep(60); continue; } return fail(e); }
      if (my !== tok) return;
      const c = chunks[nextChunk], src = ctx.createBufferSource(); src.buffer = buf; src.connect(gain);   // speed is generated inside the voice, so playback stays at 1x and the pitch does not change
      const t0 = Math.max(nextTime + (nextChunk === startIdx ? 0 : c.first ? .4 : .1), ctx.currentTime + .03);
      src.start(t0); nextTime = t0 + buf.duration; sched.push({ src, i: nextChunk, t0, t1: nextTime, c }); nextChunk++;
      while (my === tok && nextTime - ctx.currentTime > 3) await sleep(150);      // keep about 3 s queued ahead; stalls automatically while paused
    }
  }
  function tick() {
    if (!playing) return; const t = ctx.currentTime, s = sched.find(x => t >= x.t0 && t < x.t1);
    if (s) { waiting = false; if (s.i !== playingChunk) { playingChunk = s.i; if (s.c.first || s.c.seg !== cur) { cur = s.c.seg; cb.segment && cb.segment(cur); } cb.state && cb.state(); } }
    else { const last = sched[sched.length - 1]; if (last && nextChunk >= chunks.length && t >= last.t1 + .05) return stopAll(); const w = !last || t >= last.t1; if (w !== waiting) { waiting = w; cb.state && cb.state(); } }
  }
  function start(ci) {
    ensureCtx(); tok++; kill(); bump(); cur = chunks[ci] ? chunks[ci].seg : 0; nextChunk = ci; nextTime = 0; playing = true; paused = false; waiting = true;
    ctx.resume(); cb.state && cb.state(); clearInterval(poll); poll = setInterval(tick, 80); pump(tok, ci);
  }
  return {
    init(s, c) {
      quiet(); segs = s; cb = c; cur = 0; bufs = new Map(); chunks = []; segs.forEach((t, si) => split(t).forEach((x, k) => chunks.push({ seg: si, text: x, first: k === 0 })));
      warm(2500);   // get the first sentences ready so Play starts at once
    },
    toggle() { if (playing) { ctx.suspend(); playing = false; paused = true; cb.state(); } else if (paused) { ctx.resume(); playing = true; paused = false; cb.state(); } else start(firstOf(cur)); },
    next() { cur + 1 < segs.length ? start(firstOf(cur + 1)) : stopAll(); }, prev() { start(firstOf(Math.max(0, cur - 1))); }, jump(i) { start(firstOf(Math.max(0, Math.min(segs.length - 1, i)))); },
    restart() { if (playing) start(Math.max(0, playingChunk)); },
    setRate(r) { if (r === rate) return; rate = r; bufs = new Map(); if (playing) start(Math.max(0, playingChunk)); else warm(800); },   // already prepared audio was at the old speed, so it is regenerated
    setVolume(v) { vol = v; if (gain) gain.gain.value = v; }, hasLiveVolume: () => true, setProvider() {},
    now() { if (!ctx || !playing) return null; const t = ctx.currentTime, s = sched.find(x => t >= x.t0 && t < x.t1); return s ? { text: s.c.text, frac: Math.min(1, Math.max(0, (t - s.t0) / (s.t1 - s.t0))), seg: s.c.seg } : null; },
    get playing() { return playing; }, get index() { return cur; }, get length() { return segs.length; }, get waiting() { return waiting; }
  };
})();
window.AudioPlayer = window.SegmentPlayer;
