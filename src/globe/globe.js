/* globe/globe.js: dot-matrix globe from real country geometry, highlighting, camera */
window.Globe = (() => {
  const { rad, ll } = GEO;
  const inRing = (x, y, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  let renderer, scene, camera, pins = [], picks = [], onPick = () => {}, fly = null, drag = null, hold = false, idleAt = performance.now(), dots, names = [], polys = [], borders = null, style = 'satellite', earth = null, earthMat = null, overlay = null, ovCtx = null, ovTex = null, faint = null, core = null, glitchT = null, lastHL = null, dlat = [], dlon = [], bbox = {}, centers = {}, host = null;
  const view = { lat: 22, lon: 20, dist: 3.5 }, GREY = new THREE.Color(0x585858);

  function buildCountries() {
    const feats = topojson.feature(WORLD_TOPO, WORLD_TOPO.objects.countries).features;
    feats.forEach(f => { const g = f.geometry, parts = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      parts.forEach(rings => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; rings[0].forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }); polys.push({ name: f.properties.name, rings, b: [x0, y0, x1, y1] }); }); });
    const pos = [];
    for (let lat = -78; lat <= 84; lat += 1.25) { const step = 1.25 / Math.max(Math.cos(rad(lat)), .15);
      for (let lon = -180; lon < 180; lon += step) {
        const p = polys.find(q => lon >= q.b[0] && lon <= q.b[2] && lat >= q.b[1] && lat <= q.b[3] && inRing(lon, lat, q.rings[0]) && !q.rings.slice(1).some(h => inRing(lon, lat, h)));
        if (p) { const v = ll(lat, lon, 1.001); pos.push(v.x, v.y, v.z); names.push(p.name); dlat.push(lat); dlon.push(lon); } } }
    // small countries get a finer sub-grid so they still light up as a cluster
    const cnt = {}; names.forEach(n => cnt[n] = (cnt[n] || 0) + 1);
    polys.forEach(q => { if ((cnt[q.name] || 0) >= 14) return;
      for (let lat = q.b[1]; lat <= q.b[3]; lat += .4) for (let lon = q.b[0]; lon <= q.b[2]; lon += .4 / Math.max(Math.cos(rad(lat)), .3))
        if (inRing(lon, lat, q.rings[0]) && !q.rings.slice(1).some(h => inRing(lon, lat, h))) { const v = ll(lat, lon, 1.001); pos.push(v.x, v.y, v.z); names.push(q.name); dlat.push(lat); dlon.push(lon); } });
    // centre / flag box of each country's main landmass, with longitudes unwrapped across the 180° line (Russia's outline crosses it)
    const unwrapBox = ring => { let off = 0, prev = null, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; ring.forEach(([x, y]) => { if (prev !== null) { if (x - prev > 180) off -= 360; else if (x - prev < -180) off += 360; } prev = x; const xx = x + off; x0 = Math.min(x0, xx); x1 = Math.max(x1, xx); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }); return [x0, y0, x1, y1]; };
    const big = {}; polys.forEach(p => { const u = unwrapBox(p.rings[0]), a = (u[2] - u[0]) * (u[3] - u[1]); if (!big[p.name] || a > big[p.name].a) big[p.name] = { a, u }; });
    Object.keys(big).forEach(n => { const u = big[n].u; bbox[n] = u; centers[n] = [(u[1] + u[3]) / 2, (((u[0] + u[2]) / 2 + 540) % 360) - 180]; });
    return pos;
  }

  const fcache = {}, fc = h => { if (!fcache[h]) { const c = new THREE.Color(h); fcache[h] = (c.r + c.g + c.b) / 3 < .02 ? new THREE.Color('#4a4a4a') : c; } return fcache[h]; };
  function flagCol(name, i) {
    const spec = window.FLAGS && window.FLAGS[name], b = bbox[name]; if (!spec || !b) return null;
    const lo = dlon[i] < b[0] ? dlon[i] + 360 : dlon[i], u = Math.min(1, Math.max(0, (lo - b[0]) / (b[2] - b[0] || 1))), v = Math.min(1, Math.max(0, (b[3] - dlat[i]) / (b[3] - b[1] || 1))), m = spec[0], c = spec.slice(1); let h;
    if (m === 'h') h = c[Math.min(c.length - 1, Math.floor(v * c.length))]; else if (m === 'v') h = c[Math.min(c.length - 1, Math.floor(u * c.length))];
    else if (m === 'x') h = (Math.abs(u - .36) < .1 || Math.abs(v - .5) < .13) ? c[1] : c[0]; else if (m === 'disc') h = ((u - .5) ** 2 + (v - .5) ** 2 < .06) ? c[1] : c[0];
    else if (m === 'us') h = (u < .42 && v < .54) ? '#3c3b6e' : (Math.floor(v * 13) % 2 === 0 ? '#b22234' : '#ffffff');
    else if (m === 'cuba') h = (u < .4 && Math.abs(v - .5) < (.4 - u) * 1.25) ? '#cf142b' : (Math.floor(v * 5) % 2 === 0 ? '#002a8f' : '#ffffff'); else h = c[0];
    return fc(h);
  }
  /* highlight: involved countries are filled with their flag colours; the "actor" (attacker, mover) is tinted in the event colour; borders glow in the event colour */
  /* ---- satellite style: country fills are painted onto a transparent equirectangular canvas wrapped around the globe ---- */
  const OW = 4096, OH = 2048, flagImgs = {};
  const unwrapRing = ring => { let off = 0, prev = null; return ring.map(([x, y]) => { if (prev !== null) { if (x - prev > 180) off -= 360; else if (x - prev < -180) off += 360; } prev = x; return [x + off, y]; }); };
  function paintOverlay(set, color, opts) {
    if (!ovCtx) return; const ctx = ovCtx; ctx.clearRect(0, 0, OW, OH);
    const X = lo => (lo + 180) / 360 * OW, Y = la => (90 - la) / 180 * OH, css = '#' + new THREE.Color(color).getHexString();
    polys.forEach(p => {
      if (!set.has(p.name)) return; p.uw = p.uw || p.rings.map(unwrapRing);
      const act = p.name === opts.actor, spec = window.FLAGS && window.FLAGS[p.name], b = bbox[p.name]; let x0 = 1e9, x1 = -1e9; p.uw[0].forEach(([lo]) => { x0 = Math.min(x0, lo); x1 = Math.max(x1, lo); });
      for (const dx of [-OW, 0, OW]) {
        if (X(x1) + dx < 0 || X(x0) + dx > OW) continue;
        ctx.save(); ctx.translate(dx, 0); ctx.beginPath(); p.uw.forEach(r => { r.forEach(([lo, la], i) => (i ? ctx.lineTo(X(lo), Y(la)) : ctx.moveTo(X(lo), Y(la)))); ctx.closePath(); }); ctx.clip('evenodd');
        if (act || !spec || !b) { ctx.fillStyle = css; ctx.globalAlpha = act ? .42 : .5; ctx.fillRect(0, 0, OW, OH); }
        else { ctx.globalAlpha = .9; ctx.fillStyle = spec[1] || '#888'; ctx.fillRect(0, 0, OW, OH); const bw = X(b[2]) - X(b[0]); drawFlag(ctx, spec, X(b[0]), Y(b[3]), bw, Y(b[1]) - Y(b[3]));
          if (opts.glitch) { ctx.globalAlpha = .6; ctx.fillStyle = '#fff'; for (let y = Y(b[3]); y < Y(b[1]); y += 9) if (Math.random() < .55) ctx.fillRect(X(b[0]) + Math.random() * bw * .3, y, bw * (.3 + Math.random() * .7), 2.5); } }
        ctx.restore();
      }
    });
    ovTex.needsUpdate = true;
  }
  function applyStyle() { const sat = style === 'satellite' && !!(earthMat && earthMat.uniforms.map.value); if (earth) { earth.visible = overlay.visible = faint.visible = sat; dots.visible = core.visible = !sat; } if (sat && lastHL) paintOverlay(lastHL.set, lastHL.color, lastHL.opts); }
  function highlight(list, color, opts = {}) {
    const set = new Set(list || []), hi = new THREE.Color(color).lerp(new THREE.Color(0xffffff), .35), act = new THREE.Color(color), C = dots.geometry.attributes.color;
    names.forEach((n, i) => (!set.has(n) ? GREY : n === opts.actor ? act : (flagCol(n, i) || hi)).toArray(C.array, i * 3)); C.needsUpdate = true;
    if (borders) { scene.remove(borders); borders.geometry.dispose(); borders = null; }
    const pts = []; polys.filter(p => set.has(p.name)).forEach(p => p.rings.forEach(r => { for (let i = 0; i < r.length - 1; i++) pts.push(ll(r[i][1], r[i][0], 1.004), ll(r[i + 1][1], r[i + 1][0], 1.004)); }));
    if (pts.length) { borders = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true })); scene.add(borders); }
    lastHL = { set, color, opts }; clearInterval(glitchT);
    if (style === 'satellite' && ovCtx) { paintOverlay(set, color, opts); if (opts.glitch && set.size) glitchT = setInterval(() => lastHL && paintOverlay(lastHL.set, lastHL.color, lastHL.opts), 450); }   // cyber attacks: flickering scanlines over the target
  }

  function init(el, stories, pick, initialStyle) {
    onPick = pick; host = el; style = initialStyle || 'satellite';
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); el.appendChild(renderer.domElement);
    scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(38, 1, .1, 50);
    scene.add((core = new THREE.Mesh(new THREE.SphereGeometry(.995, 64, 64), new THREE.MeshBasicMaterial({ color: 0x0a0a0b }))));
    const pos = buildCountries(), g = new THREE.BufferGeometry(), col = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) GREY.toArray(col, i);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    dots = new THREE.Points(g, new THREE.PointsMaterial({ size: .015, map: GEO.dot(), vertexColors: true, transparent: true, depthWrite: false })); scene.add(dots);
    // satellite look: NASA Blue Marble texture (public domain), limb-darkened, plus faint borders and the flag overlay
    earthMat = new THREE.ShaderMaterial({ uniforms: { map: { value: null } },
      vertexShader: 'varying vec2 vUv;varying vec3 vN;void main(){vUv=uv;vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform sampler2D map;varying vec2 vUv;varying vec3 vN;void main(){vec3 c=texture2D(map,vUv).rgb;float d=max(dot(normalize(vN),vec3(0.,0.,1.)),0.);c*=(.38+.62*pow(d,.55));gl_FragColor=vec4(c*vec3(.92,.96,1.),1.);}' });
    earth = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 96), earthMat); scene.add(earth);
    const ovCv = document.createElement('canvas'); ovCv.width = OW; ovCv.height = OH; ovCtx = ovCv.getContext('2d'); ovTex = new THREE.CanvasTexture(ovCv); ovTex.colorSpace = THREE.SRGBColorSpace; ovTex.anisotropy = 4;
    overlay = new THREE.Mesh(new THREE.SphereGeometry(1.0015, 96, 96), new THREE.MeshBasicMaterial({ map: ovTex, transparent: true, depthWrite: false })); scene.add(overlay);
    const fp = []; polys.forEach(p => p.rings.forEach(r => { for (let i = 0; i < r.length - 1; i++) fp.push(ll(r[i][1], r[i][0], 1.0016), ll(r[i + 1][1], r[i + 1][0], 1.0016)); }));
    faint = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(fp), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: .13 })); scene.add(faint);
    new THREE.TextureLoader().load('assets/earth.jpg', t => { earthMat.uniforms.map.value = t; applyStyle(); }, undefined, () => { style = 'dotted'; applyStyle(); });
    applyStyle();
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(1.14, 64, 64), new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      vertexShader: 'varying vec3 n;void main(){n=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'varying vec3 n;void main(){float i=pow(max(.74-dot(n,vec3(0.,0.,1.)),0.),3.5);gl_FragColor=vec4(.8,.8,.85,1.)*i*.55;}' })));
    setStories(stories);
    Effects.init(scene);
    const resize = () => { const w = el.clientWidth, h = el.clientHeight; renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    new ResizeObserver(resize).observe(el); resize();
    const cv = renderer.domElement; let moved = 0;
    cv.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY }; moved = 0; fly = null; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved += Math.abs(dx) + Math.abs(dy); drag = { x: e.clientX, y: e.clientY };
      const k = .25 * view.dist / 3.5; view.lon -= dx * k; view.lat = Math.max(-80, Math.min(80, view.lat + dy * k)); idleAt = performance.now(); });
    cv.addEventListener('pointerup', e => { drag = null; if (moved < 5) { const r = cv.getBoundingClientRect(), rc = new THREE.Raycaster(); rc.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera); const h = rc.intersectObjects(picks.filter(Boolean))[0]; if (h) onPick(h.object.userData.i); } });
    cv.addEventListener('wheel', e => { e.preventDefault(); view.dist = Math.max(1.5, Math.min(5, view.dist * (1 + e.deltaY * .001))); idleAt = performance.now(); fly = null; }, { passive: false });
    requestAnimationFrame(frame);
  }
  function setStories(stories) {
    pins.concat(picks).forEach(o => o && scene.remove(o)); pins = []; picks = [];
    stories.forEach((s, i) => { if (s.scope === 'global') { pins.push(null); picks.push(null); return; } const m = new THREE.Mesh(new THREE.SphereGeometry(.005, 12, 12), new THREE.MeshBasicMaterial({ color: 0xdddddd })), h = new THREE.Mesh(new THREE.SphereGeometry(.03, 8, 8), new THREE.MeshBasicMaterial({ visible: false }));
      m.position.copy(ll(s.lat, s.lon, 1.005)); h.position.copy(m.position); h.userData.i = i; scene.add(m, h); pins.push(m); picks.push(h); });
  }
  function flyTo(lat, lon, dist = 2.1, ms = 1800) { fly = { t0: performance.now(), d: ms, a: { ...view }, b: { lat, lon, dist }, dl: ((lon - view.lon + 540) % 360) - 180 }; idleAt = performance.now(); }
  function setActive(i, color = 0xffffff) { pins.forEach((m, j) => { if (!m) return; m.scale.setScalar(j === i ? 1.6 : 1); m.material.color.set(j === i ? color : 0xdddddd); }); }
  function frame(t) {
    requestAnimationFrame(frame);
    if (fly) { const k = Math.min(1, (performance.now() - fly.t0) / fly.d), e = k < .5 ? 4*k*k*k : 1 - Math.pow(-2*k + 2, 3) / 2;
      view.lat = fly.a.lat + (fly.b.lat - fly.a.lat) * e; view.lon = fly.a.lon + fly.dl * e; view.dist = fly.a.dist + (fly.b.dist - fly.a.dist) * e; if (k >= 1) fly = null; }
    else if (!drag && view.dist > 3 && !hold && performance.now() - idleAt > 5000) view.lon += .04;
    view.lon = ((view.lon + 540) % 360) - 180;
    camera.position.copy(ll(view.lat, view.lon, view.dist)); camera.lookAt(0, 0, 0);
    if (borders) borders.material.opacity = .65 + .35 * Math.sin(t / 300);
    Effects.update(t / 1000); renderer.render(scene, camera);
  }
  return { init, setStories, setStyle: s => { style = s === 'dotted' ? 'dotted' : 'satellite'; clearInterval(glitchT); applyStyle(); },
    flagUrl: n => { if (!(n in flagImgs)) { const spec = window.FLAGS && window.FLAGS[n]; if (!spec) flagImgs[n] = null; else { const c = document.createElement('canvas'); c.width = 30; c.height = 20; drawFlag(c.getContext('2d'), spec, 0, 0, 30, 20); flagImgs[n] = c.toDataURL(); } } return flagImgs[n]; },
     center: n => centers[n] || null,
    project: (lat, lon) => { if (!camera || !host) return null; const v = ll(lat, lon, 1.01); if (v.clone().normalize().dot(camera.position.clone().normalize()) < .25) return null; v.project(camera); return { x: (v.x * .5 + .5) * host.clientWidth, y: (-v.y * .5 + .5) * host.clientHeight }; },
     flyTo, hold: b => { hold = !!b; }, zoom: f => { view.dist = Math.max(1.5, Math.min(5, view.dist * f)); idleAt = performance.now(); fly = null; }, highlight, setActive, overview: () => { Effects.clear(); highlight([], 0xffffff); flyTo(view.lat, view.lon, 3.5, 1400); } };
})();
