/* audio/speechText.js: rewrites text so TTS reads it like a person ("$7bn" -> "7 billion dollars"). Display text is untouched. */
window.speechText = (() => {
  const CUR = { '$': ['dollar', 'dollars', 'cents'], '€': ['euro', 'euros', 'cents'], '£': ['pound', 'pounds', 'pence'], '¥': ['yen', 'yen', 'sen'],
    USD: ['dollar', 'dollars', 'cents'], EUR: ['euro', 'euros', 'cents'], GBP: ['pound', 'pounds', 'pence'], JPY: ['yen', 'yen', 'sen'], DKK: ['krone', 'kroner', 'øre'], CNY: ['yuan', 'yuan', 'fen'], CHF: ['Swiss franc', 'Swiss francs', 'centimes'] };
  const SCALE = { bn: 'billion', billion: 'billion', b: 'billion', mn: 'million', m: 'million', million: 'million', k: 'thousand', thousand: 'thousand', tn: 'trillion', trillion: 'trillion', t: 'trillion' };
  const N = '(\\d[\\d,]*(?:\\.\\d+)?)', S = '(billion|trillion|million|thousand|bn|mn|tn|[bmkt])', CODES = 'USD|EUR|GBP|JPY|DKK|CNY|CHF';
  const say = (num, scale, cur) => {
    const [one, many, minor] = CUR[cur.toUpperCase()] || CUR[cur], n = num.replace(/,/g, '');
    if (scale) return `${n} ${SCALE[scale.toLowerCase()]} ${many}`;
    const m = n.match(/^(\d+)\.(\d{2})$/); if (m) return `${m[1]} ${m[1] === '1' ? one : many} and ${+m[2]} ${minor}`;
    return `${n} ${n === '1' ? one : many}`;
  };
  const LETTERS = ['U.S.', 'U.K.', 'US', 'UK', 'EU', 'UN', 'UAE', 'GDP', 'CEO', 'AI', 'IMF', 'BRICS'];
  return text => {
    let t = String(text);
    t = t.replace(new RegExp(`${N}\\s?${S}\\s?([$€£¥])`, 'gi'), (m, n, s, c) => say(n, s, c));                         // 7bn$
    t = t.replace(new RegExp(`(?:US|U\\.S\\.)?([$€£¥])\\s?${N}\\s?${S}?(?![A-Za-z])`, 'gi'), (m, c, n, s) => say(n, s, c)); // $7bn, US$ 2.5 billion
    t = t.replace(new RegExp(`\\b(${CODES})\\s?${N}\\s?${S}?(?![A-Za-z])`, 'gi'), (m, c, n, s) => say(n, s, c.toUpperCase()));              // DKK 5m
    t = t.replace(new RegExp(`${N}\\s?${S}?\\s?(${CODES})\\b`, 'gi'), (m, n, s, c) => say(n, s, c.toUpperCase()));         // 300 million USD
    t = t.replace(new RegExp(`${N}\\s?(bn|tn)\\b`, 'gi'), (m, n, s) => `${n.replace(/,/g, '')} ${SCALE[s.toLowerCase()]}`); // 7bn people
    t = t.replace(/(\d[\d,.]*)\s?%/g, '$1 percent');
    LETTERS.forEach(a => { t = t.replace(new RegExp(`(?<![A-Za-z.])${a.replace(/\./g, '\\.')}(?![A-Za-z])`, 'g'), a.replace(/\./g, '').split('').join(' ')); });
    return t;
  };
})();
