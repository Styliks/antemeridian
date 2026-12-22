/* globe/flags.js: simplified flag patterns used to fill highlighted countries (h = horizontal bands, v = vertical bands, x = cross, disc, plus a few specials) */
window.FLAGS = (() => {
  const raw = {
    'Poland': 'h|#ffffff|#dc143c', 'Ukraine': 'h|#0057b7|#ffd700', 'Russia': 'h|#ffffff|#0039a6|#d52b1e', 'Belarus': 'h|#cf101a|#cf101a|#4aa657', 'Lithuania': 'h|#fdb913|#006a44|#c1272d',
    'Latvia': 'h|#9e3039|#ffffff|#9e3039', 'Estonia': 'h|#0072ce|#000000|#ffffff', 'Germany': 'h|#000000|#dd0000|#ffce00', 'Netherlands': 'h|#ae1c28|#ffffff|#21468b', 'Belgium': 'v|#000000|#fae042|#ed2939',
    'France': 'v|#0055a4|#ffffff|#ef4135', 'Italy': 'v|#009246|#ffffff|#ce2b37', 'Ireland': 'v|#169b62|#ffffff|#ff883e', 'Romania': 'v|#002b7f|#fcd116|#ce1126', 'Moldova': 'v|#0046ae|#ffd200|#cc092f',
    'Spain': 'h|#aa151b|#f1bf00|#f1bf00|#aa151b', 'Portugal': 'v|#006600|#006600|#ff0000|#ff0000|#ff0000', 'Austria': 'h|#ed2939|#ffffff|#ed2939', 'Hungary': 'h|#ce2939|#ffffff|#477050',
    'Bulgaria': 'h|#ffffff|#00966e|#d62612', 'Serbia': 'h|#c6363c|#0c4076|#ffffff', 'Czechia': 'h|#ffffff|#d7141a', 'Slovakia': 'h|#ffffff|#0b4ea2|#ee1c25', 'Greece': 'h|#0d5eaf|#ffffff|#0d5eaf|#ffffff|#0d5eaf',
    'Turkey': 'solid|#e30a17', 'Albania': 'solid|#e41e20', 'Kosovo': 'solid|#244aa5', 'Armenia': 'h|#d90012|#0033a0|#f2a800', 'Georgia': 'x|#ffffff|#ff0000', 'Azerbaijan': 'h|#00b5e2|#ef3340|#509e2f',
    'Sweden': 'x|#006aa7|#fecc02', 'Finland': 'x|#ffffff|#003580', 'Norway': 'x|#ba0c2f|#00205b', 'Denmark': 'x|#c8102e|#ffffff', 'Iceland': 'x|#02529c|#dc1e35', 'United Kingdom': 'x|#012169|#c8102e', 'Switzerland': 'x|#d52b1e|#ffffff',
    'United States of America': 'us', 'Canada': 'v|#ff0000|#ffffff|#ff0000', 'Mexico': 'v|#006847|#ffffff|#ce1126', 'Cuba': 'cuba', 'Venezuela': 'h|#ffcc00|#00247d|#cf142b', 'Colombia': 'h|#fcd116|#fcd116|#003893|#ce1126',
    'Brazil': 'solid|#009c3b', 'Argentina': 'h|#74acdf|#ffffff|#74acdf', 'Israel': 'h|#ffffff|#0038b8|#ffffff|#0038b8|#ffffff', 'Palestine': 'h|#000000|#ffffff|#007a3d', 'Iran': 'h|#239f40|#ffffff|#da0000',
    'Iraq': 'h|#ce1126|#ffffff|#000000', 'Syria': 'h|#ce1126|#ffffff|#000000', 'Yemen': 'h|#ce1126|#ffffff|#000000', 'Egypt': 'h|#ce1126|#ffffff|#000000', 'Saudi Arabia': 'solid|#006c35', 'Qatar': 'solid|#8a1538',
    'United Arab Emirates': 'h|#00732f|#ffffff|#000000', 'Lebanon': 'h|#ed1c24|#ffffff|#ffffff|#ed1c24', 'Jordan': 'h|#000000|#ffffff|#007a3d', 'Afghanistan': 'v|#000000|#d32011|#007a36', 'Pakistan': 'v|#ffffff|#01411c|#01411c|#01411c',
    'India': 'h|#ff9933|#ffffff|#138808', 'China': 'solid|#de2910', 'Taiwan': 'solid|#fe0000', 'Japan': 'disc|#ffffff|#bc002d', 'South Korea': 'disc|#ffffff|#cd2e3a', 'North Korea': 'h|#024fa2|#ed1c27|#ffffff|#ed1c27|#024fa2',
    'Vietnam': 'solid|#da251d', 'Thailand': 'h|#a51931|#f4f5f8|#2d2a4a|#2d2a4a|#f4f5f8|#a51931', 'Indonesia': 'h|#ff0000|#ffffff', 'Philippines': 'h|#0038a8|#ce1126', 'Australia': 'solid|#012169', 'Kazakhstan': 'solid|#00afca',
    'Nigeria': 'v|#008751|#ffffff|#008751', 'Ethiopia': 'h|#078930|#fcdd09|#da121a', 'Sudan': 'h|#d21034|#ffffff|#000000', 'S. Sudan': 'h|#000000|#da121a|#078930', 'Libya': 'h|#e70013|#000000|#239e46', 'Somalia': 'solid|#4189dd',
    'Kenya': 'h|#000000|#bb0000|#006600', 'South Africa': 'h|#e03c31|#ffffff|#007749|#ffffff|#001489'
  }, out = {};
  for (const k in raw) out[k] = raw[k].split('|');
  return out;
})();

/* draws a flag (same simplified patterns) into a canvas box: used for country fills on the satellite globe and for the small label swatches */
window.drawFlag = (ctx, spec, x, y, w, h) => {
  const m = spec[0], c = spec.slice(1), band = (i, n, vert) => vert ? [x + w * i / n, y, w / n + 1, h] : [x, y + h * i / n, w, h / n + 1];
  if (m === 'h' || m === 'v') c.forEach((col, i) => { ctx.fillStyle = col; ctx.fillRect(...band(i, c.length, m === 'v')); });
  else if (m === 'x') { ctx.fillStyle = c[0]; ctx.fillRect(x, y, w, h); ctx.fillStyle = c[1]; ctx.fillRect(x + w * .26, y, w * .2, h); ctx.fillRect(x, y + h * .38, w, h * .24); }
  else if (m === 'disc') { ctx.fillStyle = c[0]; ctx.fillRect(x, y, w, h); ctx.fillStyle = c[1]; ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) * .24, 0, 6.2832); ctx.fill(); }
  else if (m === 'us') { for (let i = 0; i < 13; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#b22234'; ctx.fillRect(x, y + h * i / 13, w, h / 13 + 1); } ctx.fillStyle = '#3c3b6e'; ctx.fillRect(x, y, w * .42, h * 6.5 / 13); }
  else if (m === 'cuba') { for (let i = 0; i < 5; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#002a8f'; ctx.fillRect(x, y + h * i / 5, w, h / 5 + 1); } ctx.fillStyle = '#cf142b'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * .4, y + h / 2); ctx.lineTo(x, y + h); ctx.closePath(); ctx.fill(); }
  else { ctx.fillStyle = c[0] || '#888'; ctx.fillRect(x, y, w, h); }
};
