/* globe/effects.js: one distinct animation per event type
   attack         red arcs, missiles with glowing trails, double impact rings at the target
   cyber          green data packets racing along arcs, flickering node cluster around the target
   reinforcement  dotted path with moving arrowheads heading toward the border
   fortification  a wall of nodes along a line, lighting up in a wave
   diplomatic     soft white signals travelling both ways between the two countries
   economic       purple flow from the acting country to the target
   other          one pulsing ring on the location */
window.Effects = (() => {
  const CFG = {
    attack:        { color: 0xff2d46, n: 2,  trail: 10, speed: .38, size: .017, h: .55, line: .45 },
    cyber:         { color: 0x39ff88, n: 16, trail: 1,  speed: 1.1, size: .011, h: .3,  line: .3, cluster: true },
    reinforcement: { color: 0xff9a1f, n: 14, trail: 1,  speed: .26, size: .01,  h: .1,  line: 0,  arrows: 3 },
    fortification: { color: 0xffd24a, n: 16, trail: 1,  speed: 0,   size: .014, h: 0,   line: .55, wall: true },
    diplomatic:    { color: 0xf2f2f2, n: 4,  trail: 6,  speed: .16, size: .013, h: .38, line: .35, bidir: true },
    economic:      { color: 0xb57bff, n: 5,  trail: 7,  speed: .22, size: .014, h: .22, line: .35 },
    other:         { color: 0xc8c8cc, n: 0,  trail: 1,  speed: 0,   size: .01,  h: 0,   line: 0 }
  };
  let scene, fx = null;
  const clampLat = v => Math.max(-85, Math.min(85, v));
  const mk = f => { const A = GEO.ll(...f.from), B = GEO.ll(...f.to), ang = A.angleTo(B); return { A, B, ang, s: Math.sin(ang) || 1e-6 }; };
  const pt = (g, h, t, out) => out.copy(g.A).multiplyScalar(Math.sin((1 - t) * g.ang) / g.s).addScaledVector(g.B, Math.sin(t * g.ang) / g.s).normalize().multiplyScalar(1.004 + h * g.ang * Math.sin(Math.PI * t));
  const ring = (p, color, k, ph) => { const m = new THREE.Mesh(new THREE.RingGeometry(.009, .0125, 40), new THREE.MeshBasicMaterial({ color, transparent: true, side: THREE.DoubleSide, depthWrite: false })); m.position.copy(p).multiplyScalar(1.002); m.lookAt(p.clone().multiplyScalar(2)); m.userData = { k, ph }; return m; };
  const pointsObj = (N, size) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const o = new THREE.Points(geo, new THREE.PointsMaterial({ size, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, map: GEO.dot() })); o.frustumCulled = false; return o; };

  function clear() { if (fx) { scene.remove(fx.group); fx = null; } }
  function show(s) {
    clear(); if (s.scope === 'global') return;
    const type = CFG[s.eventType] ? s.eventType : 'other', c = CFG[type], group = new THREE.Group(), rings = [], arrows = [];
    let flows = s.flows || [];
    if (!flows.length && type !== 'other') flows = type === 'fortification' ? [{ from: [clampLat(s.lat), s.lon - 1.2], to: [clampLat(s.lat), s.lon + 1.2] }] : [{ from: [clampLat(s.lat + 2.5), s.lon - 3], to: [s.lat, s.lon] }];
    const gs = flows.map(mk);
    if (!gs.length) { const r = ring(GEO.ll(s.lat, s.lon), c.color, 1, 0); group.add(r); rings.push(r); }
    if (c.line) { const lp = []; gs.forEach(g => { let prev = pt(g, c.h, 0, new THREE.Vector3()); for (let i = 1; i <= 48; i++) { const q = pt(g, c.h, i / 48, new THREE.Vector3()); if (!c.wall || i % 2) lp.push(prev, q); prev = q; } });
      if (lp.length) group.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(lp), new THREE.LineBasicMaterial({ color: c.color, transparent: true, opacity: c.line }))); }
    gs.forEach((g, fi) => {
      if (c.arrows) for (let k = 0; k < c.arrows; k++) { const m = new THREE.Mesh(new THREE.ConeGeometry(.0085, .028, 12), new THREE.MeshBasicMaterial({ color: c.color })); group.add(m); arrows.push({ m, g, off: k / c.arrows + fi * .13 }); }
      else if (!c.wall) { const B = [[g.B, 1, 0], [g.A, type === 'diplomatic' ? 1 : .5, .5]]; if (type === 'attack') B.push([g.B, .8, .5]); B.forEach(([p, k, ph]) => { const r = ring(p, c.color, k, ph); group.add(r); rings.push(r); }); }
    });
    const N = gs.length * c.n * c.trail, pts = N ? pointsObj(N, c.size) : null; if (pts) group.add(pts);
    let cl = null, clPos = [];
    if (c.cluster) { gs.forEach(g => { for (let i = 0; i < 22; i++) { const a = Math.random() * 6.28, r = .012 + Math.random() * .03, t1 = new THREE.Vector3(0, 1, 0).cross(g.B).normalize(), t2 = g.B.clone().cross(t1);
        clPos.push(g.B.clone().addScaledVector(t1, Math.cos(a) * r).addScaledVector(t2, Math.sin(a) * r).normalize().multiplyScalar(1.006)); } }); cl = pointsObj(clPos.length, .011); clPos.forEach((p, i) => cl.geometry.attributes.position.setXYZ(i, p.x, p.y, p.z)); group.add(cl); }
    scene.add(group); fx = { group, gs, c, type, pts, rings, arrows, cl, clN: clPos.length, col: new THREE.Color(c.color) };
  }
  function update(time) {
    if (!fx) return;
    const { gs, c, type, pts, rings, arrows, cl, col } = fx, v = new THREE.Vector3(), w = new THREE.Vector3(), y = new THREE.Vector3(0, 1, 0);
    if (pts) { const P = pts.geometry.attributes.position, C = pts.geometry.attributes.color; let i = 0;
      gs.forEach((g, fi) => { for (let k = 0; k < c.n; k++) {
        let base = c.wall ? k / Math.max(1, c.n - 1) : (time * c.speed + k / c.n + fi * .21) % 1; const rev = c.bidir && k % 2; if (rev) base = 1 - base;
        for (let j = 0; j < c.trail; j++) { let t = rev ? base + j * .012 : base - j * .012; const vis = t >= 0 && t <= 1; t = Math.min(1, Math.max(0, t)); pt(g, c.h, t, v);
          let f = vis ? Math.pow(1 - j / c.trail, 1.5) : 0;
          if (type === 'cyber') f *= Math.sin(time * 30 + k * 7 + fi) > -.3 ? 1 : .25;
          if (c.wall) f *= .3 + .7 * Math.max(0, Math.sin(time * 3 - k * .7));
          P.setXYZ(i, v.x, v.y, v.z); C.setXYZ(i, col.r * f, col.g * f, col.b * f); i++; } } });
      P.needsUpdate = C.needsUpdate = true; }
    if (cl) { const C = cl.geometry.attributes.color; for (let i = 0; i < fx.clN; i++) { const f = Math.sin(time * 18 + i * 12.9898) > .15 ? 1 : .08; C.setXYZ(i, col.r * f, col.g * f, col.b * f); } C.needsUpdate = true; }
    arrows.forEach((a, n) => { const t = (time * .22 + a.off) % 1; pt(a.g, c.h, t, v); pt(a.g, c.h, Math.min(1, t + .02), w).sub(pt(a.g, c.h, Math.max(0, t - .02), new THREE.Vector3())).normalize();
      a.m.position.copy(v); a.m.quaternion.setFromUnitVectors(y, w); a.m.scale.setScalar(.85 + .3 * Math.sin(time * 6 + n)); });
    rings.forEach((m, n) => { if (type === 'cyber') { m.scale.setScalar(1 + .2 * Math.sin(time * 8 + n)); m.material.opacity = Math.sin(time * 25 + n * 5) > -.4 ? .9 : .25; }
      else { const p = (time * (type === 'diplomatic' ? .4 : .8) + m.userData.ph) % 1; m.scale.setScalar(m.userData.k * (1 + p * 2.4)); m.material.opacity = Math.min(1, (1 - p) * m.userData.k * 1.2); } });
  }
  return { init: s => { scene = s; }, show, clear, update };
})();
