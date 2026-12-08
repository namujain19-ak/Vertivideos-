/* Live news and "Learn one thing", fetched straight from the publishers on the phone.
   CapacitorHttp makes the requests natively, so the sites' CORS rules don't apply and no server is needed.
   The newest copy is kept on the phone and refreshed at most every 5 minutes. */
import { CapacitorHttp } from '@capacitor/core';

const MIN = 60000;
const NEWS_TTL = 5 * MIN;
const NEWS_COUNT = 20, PER_SOURCE = 3, MAX_AGE = 36 * 60 * MIN;
const NEWS_KEY = 'landscape.news', LEARN_KEY = 'landscape.learn';
const SOURCES = [
  { name: 'BBC', url: 'https://feeds.bbci.co.uk/news/world/rss.xml' },
  { name: 'Al Jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml' },
  { name: 'The Guardian', url: 'https://www.theguardian.com/world/rss' },
  { name: 'NPR', url: 'https://feeds.npr.org/1001/rss.xml' },
  { name: 'The New York Times', url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml' },
  { name: 'Reuters', url: 'https://news.google.com/rss/search?q=when:24h+site:reuters.com&ceid=US:en&hl=en-US&gl=US' },
  { name: 'The Hindu', url: 'https://www.thehindu.com/feeder/default.rss' },
  { name: 'The Indian Express', url: 'https://indianexpress.com/feed/' },
  { name: 'NDTV', url: 'https://feeds.feedburner.com/ndtvnews-latest' },
];

// Tests point these at local sample files (window.LANDSCAPE_DEV = { newsBase, wikiBase }).
const dev = (typeof window !== 'undefined' && window.LANDSCAPE_DEV) || {};
const sources = () => (dev.newsBase
  ? ['a', 'b', 'c'].map(k => ({ name: `Test ${k.toUpperCase()}`, url: `${dev.newsBase}${k}.xml` }))
  : SOURCES);

function read(key) {
  try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : null; }
  catch (e) { return null; }
}
function write(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full: work from memory */ } }

async function getText(url, headers = {}) {
  const res = await CapacitorHttp.get({ url, headers, responseType: 'text', connectTimeout: 7000, readTimeout: 7000 });
  if (!res || res.status < 200 || res.status >= 300) throw new Error(`HTTP ${res && res.status}`);
  return typeof res.data === 'string' ? res.data : JSON.stringify(res.data);
}

/* ---------- RSS / Atom ---------- */
function decode(s) {
  return String(s)
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e]));
}
const clean = s => decode(s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
function tag(block, name) {
  const m = block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? m[1] : '';
}
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function parseFeed(xml, source) {
  const out = [];
  const blocks = String(xml).match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
  for (const b of blocks.slice(0, 40)) {
    let title = clean(tag(b, 'title'));
    let link = clean(tag(b, 'link'));
    if (!/^https?:\/\//i.test(link)) { const m = b.match(/<link\b[^>]*\bhref="([^"]+)"/i); link = m ? decode(m[1]).trim() : ''; }
    if (!/^https?:\/\//i.test(link)) { const g = clean(tag(b, 'guid')); link = /^https?:\/\//i.test(g) ? g : ''; }
    const when = Date.parse(clean(tag(b, 'pubDate') || tag(b, 'dc:date') || tag(b, 'published') || tag(b, 'updated')));
    if (!title || !link) continue;
    title = title.replace(new RegExp(`\\s+[-–|]\\s+${escRe(source)}$`, 'i'), '');   // "Headline - Reuters"
    out.push({ t: title.slice(0, 240), u: link.slice(0, 800), s: source, at: Number.isFinite(when) ? when : 0 });
  }
  return out;
}
const storyKey = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
export function pickTop(all, now = Date.now()) {
  const recent = all.filter(i => i.at > now - MAX_AGE && i.at < now + 60 * MIN).sort((a, b) => b.at - a.at);
  const seen = new Set(), per = {}, out = [];
  for (const i of recent) {
    const k = storyKey(i.t);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    if ((per[i.s] || 0) >= PER_SOURCE) continue;     // keep the mix global: no source takes over
    per[i.s] = (per[i.s] || 0) + 1;
    out.push(i);
    if (out.length >= NEWS_COUNT) break;
  }
  return out;
}

async function fetchFeed(src) {
  try {
    const xml = await getText(src.url, { Accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5' });
    return parseFeed(xml.slice(0, 3000000), src.name);
  } catch (e) { return []; }
}

/** The last copy on the phone, or null. */
export function cachedNews() { const c = read(NEWS_KEY); return c && Array.isArray(c.items) ? c : null; }

let pending = null;
/** Fresh news: returns the stored copy if it's under 5 minutes old, otherwise fetches every source. */
export function news() {
  const cur = cachedNews();
  if (cur && Date.now() - cur.at < NEWS_TTL) return Promise.resolve(cur);
  if (!pending) {
    pending = (async () => {
      const all = (await Promise.all(sources().map(fetchFeed))).flat();
      const items = pickTop(all);
      if (!items.length) {
        if (cur) return cur;                          // offline: keep showing the last copy
        throw new Error('no news');
      }
      const data = { at: Date.now(), items };
      write(NEWS_KEY, data);
      return data;
    })().finally(() => { pending = null; });
  }
  return pending;
}

/* ---------- Learn one thing: Wikipedia's featured article of the day ---------- */
function sentences(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 80 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}
export async function learn() {
  const d = new Date();
  const day = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
  const cur = read(LEARN_KEY);
  if (cur && cur.day === day && cur.title) return cur;
  try {
    const base = dev.wikiBase || 'https://en.wikipedia.org';
    const raw = await getText(`${base}/api/rest_v1/feed/featured/${day}`, {
      Accept: 'application/json',
      'Api-User-Agent': 'Landscape Android app (namu.jain19@gmail.com)',
    });
    const j = JSON.parse(raw);
    const a = j.tfa || (j.mostread && j.mostread.articles && j.mostread.articles[0]);
    if (!a) throw new Error('no article');
    const urls = a.content_urls || {};
    const data = {
      day,
      title: (a.titles && a.titles.normalized) || a.title || 'Today on Wikipedia',
      text: sentences(a.extract, 460),
      url: (urls.mobile && urls.mobile.page) || (urls.desktop && urls.desktop.page) || 'https://en.wikipedia.org/',
      img: (a.thumbnail && a.thumbnail.source) || '',
    };
    write(LEARN_KEY, data);
    return data;
  } catch (e) {
    return cur && cur.title ? cur : null;
  }
}
