/* data/dataLayer.js: the only place the UI gets stories from. Desktop app = saved/live briefings from server/, otherwise sample data. */
window.DataLayer = {
  async load() { if (window.antemeridianData) { try { const c = await antemeridianData.cached(); if (c) return c; } catch (e) {} } return JSON.parse(JSON.stringify(window.MOCK_BRIEFING)); },
  async info() { return window.antemeridianData ? antemeridianData.info() : null; },
  async days() { try { return window.antemeridianData && antemeridianData.days ? await antemeridianData.days() : []; } catch (e) { return []; } },
  async day(date) { return window.antemeridianData && antemeridianData.day ? antemeridianData.day(date) : null; },
  async refresh(onProgress, onPartial, opts) {
    if (!window.antemeridianData) throw new Error('Live data needs the desktop app');
    antemeridianData.onProgress(onProgress);
    if (antemeridianData.onPartial) antemeridianData.onPartial(onPartial || (() => {}));   // older preload.js files do not have this
    const r = await antemeridianData.refresh(opts); if (r.error) throw new Error(r.error); return r.briefing;
  }
};
