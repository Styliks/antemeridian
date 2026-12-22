/* server/feeds.js: fetch RSS/Atom feeds, keep the last 24 hours, de-duplicate */
const { XMLParser } = require('fast-xml-parser');
const GN = q => `https://news.google.com/rss/search?q=${encodeURIComponent(q + ' when:1d')}&hl=en-US&gl=US&ceid=US:en`;
// optional:true = off by default (turn on in Settings). strip = remove " - Outlet" from headlines.
const FEEDS = [
  { name: 'UN News', urls: ['https://news.un.org/feed/subscribe/en/news/all/rss.xml'] },
  { name: 'The Guardian', urls: ['https://www.theguardian.com/world/rss'] },
  { name: 'BBC World', urls: ['https://feeds.bbci.co.uk/news/world/rss.xml'] },
  { name: 'Al Jazeera', urls: ['https://www.aljazeera.com/xml/rss/all.xml'] },
  { name: 'DW', urls: ['https://rss.dw.com/rdf/rss-en-world'] },
  { name: 'France 24', urls: ['https://www.france24.com/en/rss'] },
  { name: 'Euronews', urls: ['https://www.euronews.com/rss?level=theme&name=news'] },
  { name: 'NPR World', urls: ['https://feeds.npr.org/1004/rss.xml'] },
  { name: 'CNN World', urls: ['https://rss.cnn.com/rss/edition_world.rss'] },
  { name: 'Newsweek', urls: ['https://www.newsweek.com/rss'] },
  { name: 'Times of India', urls: ['https://timesofindia.indiatimes.com/rssfeeds/296589292.cms'] },
  { name: 'Kyiv Independent', urls: ['https://kyivindependent.com/feed/'] },
  { name: 'The Moscow Times', urls: ['https://www.themoscowtimes.com/rss/news'] },
  { name: 'Politico Europe', urls: ['https://www.politico.eu/feed/'] },
  { name: 'The Defense Post', urls: ['https://www.thedefensepost.com/feed/'] },
  { name: 'Foreign Affairs', urls: ['https://www.foreignaffairs.com/rss.xml'] },
  { name: 'Foreign Policy', urls: ['https://foreignpolicy.com/feed/'] },
  { name: 'Chatham House', urls: ['https://www.chathamhouse.org/path/whatsnew.xml', 'https://www.chathamhouse.org/path/83/feed.xml'] },
  { name: 'The Diplomat', urls: ['https://thediplomat.com/feed/'] },
  { name: 'War on the Rocks', urls: ['https://warontherocks.com/feed/'] },
  { name: 'Crisis Group', urls: ['https://www.crisisgroup.org/rss.xml'] },
  { name: 'IBTimes', urls: ['https://www.ibtimes.com/rss', 'https://www.ibtimes.co.uk/rss', 'https://www.ibtimes.co.in/rss'] },
  { name: 'Reuters', urls: [GN('site:reuters.com world')], optional: true, strip: ' - Reuters' },
  { name: 'AP News', urls: [GN('site:apnews.com world')], optional: true, strip: ' - AP News' }
];
const feedOn = (f, prefs = {}) => f.name in prefs ? !!prefs[f.name] : !f.optional;
const activeFeeds = cfg => FEEDS.filter(f => feedOn(f, cfg.feedPrefs)).concat((cfg.customFeeds || []).filter(f => f.on !== false).map(f => ({ name: f.name, urls: [f.url] })));
const px = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', textNodeName: '#text', processEntities: true });
const arr = x => x == null ? [] : Array.isArray(x) ? x : [x];
const txt = v => v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v);
const clean = h => txt(h).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#8217;|&rsquo;/g, '’').replace(/&#8211;/g, '–').replace(/\s+/g, ' ').trim();

function parse(xml, name, strip) {
  const d = px.parse(xml), items = arr(d?.rss?.channel?.item).concat(arr(d?.feed?.entry), arr(d?.['rdf:RDF']?.item));
  return items.map(it => {
    let link = it.link; if (link && typeof link === 'object') link = (arr(link).find(l => l?.['@_rel'] === 'alternate') || arr(link)[0])?.['@_href'] || txt(link);
    const html = txt(it['content:encoded'] || it.content || it.description || it.summary);
    const media = arr(it['media:content']).concat(arr(it['media:thumbnail']), arr(it.enclosure)).filter(m => m?.['@_url'] && (!m['@_type'] || /image/.test(m['@_type']))).sort((x, y) => (+y['@_width'] || 0) - (+x['@_width'] || 0))[0];
    const img = media?.['@_url'] || (html.match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1] || null;
    const t = Date.parse(txt(it.pubDate || it.published || it.updated || it['dc:date']));
    return { title: strip ? clean(it.title).replace(new RegExp(' - [^-]{2,40}$'), '') : clean(it.title), link: clean(link), source: name, published: isNaN(t) ? null : new Date(t).toISOString(), summary: clean(html).slice(0, 400), image: img && /^https:/.test(img) ? img : null };
  }).filter(i => i.title && i.link);
}

async function fetchFeed(feed, f = fetch) {
  let lastErr = 'no response';
  for (const url of feed.urls) {
    try {
      const r = await f(url, { headers: { 'user-agent': 'Mozilla/5.0 Antemeridian/0.2', accept: 'application/rss+xml, application/xml, text/xml, */*' }, signal: AbortSignal.timeout(15000) });
      if (!r.ok) { lastErr = 'HTTP ' + r.status; continue; }
      const items = parse(await r.text(), feed.name, !!feed.strip); if (items.length) return { name: feed.name, ok: true, items, url };
      lastErr = 'no items found';
    } catch (e) { lastErr = e.message; }
  }
  return { name: feed.name, ok: false, items: [], error: lastErr };
}

async function gather({ feeds = FEEDS, maxAgeH = 24, minAgeH = 0, maxItems = 70, now = Date.now(), fetchImpl = fetch } = {}) {
  const res = await Promise.all(feeds.map(f => fetchFeed(f, fetchImpl))), seen = new Set(), items = [];
  const inWin = r => r.items.filter(i => i.published && now - Date.parse(i.published) <= maxAgeH * 3600e3 && now - Date.parse(i.published) >= minAgeH * 3600e3 - 3600e3);
  const perFeed = Math.max(3, Math.min(12, Math.ceil(maxItems / Math.max(1, res.filter(r => inWin(r).length).length))));   // every outlet gets a fair share
  res.forEach(r => inWin(r)
    .sort((a, b) => b.published.localeCompare(a.published)).slice(0, perFeed)
    .forEach(i => { const k = i.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').slice(0, 80); if (!seen.has(k)) { seen.add(k); items.push(i); } }));
  items.sort((a, b) => b.published.localeCompare(a.published));
  return { items: items.slice(0, maxItems), status: res.map(r => ({ name: r.name, ok: r.ok, count: r.items.length, error: r.error || null })) };
}
module.exports = { FEEDS, feedOn, activeFeeds, parse, gather };
