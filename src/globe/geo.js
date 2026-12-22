/* globe/geo.js: shared helpers (no `this`, safe to destructure) */
(() => {
  const rad = d => d * Math.PI / 180;
  const ll = (lat, lon, r = 1) => { const a = rad(lat), b = rad(lon); return new THREE.Vector3(r * Math.cos(a) * Math.cos(b), r * Math.sin(a), -r * Math.cos(a) * Math.sin(b)); };
  let tex = null;
  const dot = () => { if (!tex) { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, '#fff'); r.addColorStop(.55, '#fff'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); tex = new THREE.CanvasTexture(c); } return tex; };
  window.GEO = { rad, ll, dot };
})();
