/* Landscape on Cloudflare.
   The static app in ./public is served by Workers static assets. This Worker only answers /api/*:
     GET  /api/vapid   -> the public key the app subscribes to push with
     POST /api/remind  -> { id, at, endpoint } ring this phone at `at` (ms since epoch)
     POST /api/cancel  -> { id, endpoint }     cancel that reminder
     GET  /api/news    -> the newest stories from news sources around the world (refreshed every few minutes)
     GET  /api/learn   -> Wikipedia's featured article of the day, in a few sentences
   Each phone gets its own Durable Object (named by a hash of its push address) holding at most one
   reminder and one alarm. Push keys are generated once and kept in a separate Durable Object, so no
   secrets need to be set by hand. Notifications carry no payload: the app's service worker writes
   the text, so nothing about the user's sessions ever leaves the phone. */
import { DurableObject } from 'cloudflare:workers';

const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.apple\.com)$/;
const MAX_AHEAD = 3 * 60 * 60 * 1000;     // reminders up to 3 hours ahead
const MAX_BODY = 4096;

/* ---------- helpers ---------- */
const enc = new TextEncoder();
function b64u(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});
async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error('too large');
  return JSON.parse(text);
}
function pushAddress(value, env) {
  if (typeof value !== 'string' || value.length > 1024) return null;
  let u;
  try { u = new URL(value); } catch (e) { return null; }
  if (env.PUSH_DEV === '1' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost')) return u.href;   // local testing only
  if (u.protocol !== 'https:' || !PUSH_HOSTS.test(u.hostname)) return null;
  return u.href;
}
async function deviceName(endpoint) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(endpoint)));
  return 'phone-' + Array.from(digest.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

/* ---------- Web Push (RFC 8030 + VAPID, RFC 8292), payload-free ---------- */
async function makeKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { publicKey: b64u(raw), privateJwk };
}
async function signJwt(claims, privateJwk) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const body = b64u(enc.encode(JSON.stringify(claims)));
  const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${body}`)));
  return `${head}.${body}.${b64u(sig)}`;     // WebCrypto gives raw r||s, which is what ES256 expects
}
async function sendPush(endpoint, keys, subject) {
  const jwt = await signJwt({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 60 * 60,
    sub: subject || 'mailto:hello@example.com',
  }, keys.privateJwk);
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `vapid t=${jwt}, k=${keys.publicKey}`, TTL: '900', Urgency: 'high' },
    body: new Uint8Array(0),
  });
  return res.status;
}

let keyCache = null;
async function getKeys(env) {
  if (!keyCache) keyCache = await env.KEYS.getByName('vapid').keys();
  return keyCache;
}

/* ---------- Durable Objects ---------- */
export class KeyStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // Runs once per object: load the key pair, or create it the very first time.
    ctx.blockConcurrencyWhile(async () => {
      this.vapid = await ctx.storage.get('vapid');
      if (!this.vapid) {
        this.vapid = await makeKeys();
        await ctx.storage.put('vapid', this.vapid);
      }
    });
  }
  keys() { return this.vapid; }
}

export class Nudge extends DurableObject {
  // One reminder per phone: a new one replaces the old one (and its alarm).
  async schedule(job) {
    this.ctx.storage.put('job', job);
    this.ctx.storage.setAlarm(job.at);
  }
  async cancel(id) {
    const job = await this.ctx.storage.get('job');
    if (job && job.id === id) {
      this.ctx.storage.delete('job');
      this.ctx.storage.deleteAlarm();
    }
  }
  async alarm(info) {
    const job = await this.ctx.storage.get('job');
    if (!job) return;
    if (job.at > Date.now() + 2000) { await this.ctx.storage.setAlarm(job.at); return; }
    const retries = (info && info.retryCount) || 0;
    let status = 0;
    try { status = await sendPush(job.endpoint, await getKeys(this.env), this.env.VAPID_SUBJECT); }
    catch (e) { if (retries < 2) throw e; }                 // network trouble: let the platform retry twice
    if (status >= 500 && retries < 2) throw new Error(`push service answered ${status}`);
    console.log(JSON.stringify({ event: 'nudge-sent', status, retries }));
    // Delete only the job we just handled, in case a new one arrived meanwhile.
    const now = await this.ctx.storage.get('job');
    if (now && now.id === job.id) await this.ctx.storage.delete('job');
  }
}

/* ---------- Live news and "learn one thing" ---------- */
const NEWS_SOURCES = [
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
const NEWS_TTL = 5 * 60 * 1000;           // refresh at most every 5 minutes
const NEWS_COUNT = 20, PER_SOURCE = 3, MAX_AGE = 36 * 60 * 60 * 1000;
const UA = 'Mozilla/5.0 (compatible; LandscapeNews/2.0; +https://landscape.ppvelu06.workers.dev)';

function newsSources(env) {
  // Local testing: NEWS_DEV points at a folder of sample feeds.
  if (env.NEWS_DEV) return ['a', 'b', 'c'].map(k => ({ name: `Test ${k.toUpperCase()}`, url: `${env.NEWS_DEV}${k}.xml` }));
  return NEWS_SOURCES;
}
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
function parseFeed(xml, source) {
  const out = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>|<entry[\s>][\s\S]*?<\/entry>/gi) || [];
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
async function fetchFeed(src) {
  try {
    const res = await fetch(src.url, {
      headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/xml;q=0.9, text/xml;q=0.8, */*;q=0.5' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return [];
    return parseFeed((await res.text()).slice(0, 3000000), src.name);
  } catch (e) { return []; }
}
const storyKey = t => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().slice(0, 70);
function pickTop(all, now = Date.now()) {
  const recent = all.filter(i => i.at > now - MAX_AGE && i.at < now + 60 * 60 * 1000).sort((a, b) => b.at - a.at);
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
function sentences(text, max) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max), end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > 80 ? cut.slice(0, end + 1) : `${cut.replace(/\s+\S*$/, '')}…`;
}

export class NewsDesk extends DurableObject {
  async news() {
    const cur = await this.ctx.storage.get('news');
    if (cur && Date.now() - cur.at < NEWS_TTL) return cur;
    if (cur) { this.refresh().catch(() => {}); return cur; }   // serve the last copy while a fresh one loads
    return this.refresh();
  }
  refresh() {
    if (!this.pending) {
      this.pending = (async () => {
        const all = (await Promise.all(newsSources(this.env).map(fetchFeed))).flat();
        const items = pickTop(all);
        const prev = await this.ctx.storage.get('news');
        // If every source failed, keep the last good copy and try again in a minute.
        const data = items.length ? { at: Date.now(), items } : (prev ? { ...prev, at: Date.now() - NEWS_TTL + 60000 } : { at: Date.now(), items: [] });
        await this.ctx.storage.put('news', data);
        console.log(JSON.stringify({ event: 'news-refresh', fetched: all.length, kept: items.length }));
        return data;
      })().finally(() => { this.pending = null; });
    }
    return this.pending;
  }
  async learn() {
    const d = new Date();
    const day = `${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${String(d.getUTCDate()).padStart(2, '0')}`;
    const cur = await this.ctx.storage.get('learn');
    if (cur && cur.day === day) return cur;
    try {
      const base = this.env.WIKI_DEV || 'https://en.wikipedia.org';
      const res = await fetch(`${base}/api/rest_v1/feed/featured/${day}`, {
        headers: { 'user-agent': `${UA} namu.jain19@gmail.com`, accept: 'application/json' },
        signal: AbortSignal.timeout(7000),
      });
      if (!res.ok) throw new Error(`wikipedia ${res.status}`);
      const j = await res.json();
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
      await this.ctx.storage.put('learn', data);
      return data;
    } catch (e) {
      return cur || null;
    }
  }
}

/* ---------- HTTP ---------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = url.pathname.match(/\/api\/(vapid|remind|cancel|news|learn)$/);
    if (!route) return env.ASSETS.fetch(request);
    try {
      if (route[1] === 'news' || route[1] === 'learn') {
        if (request.method !== 'GET') return json({ error: 'Use GET.' }, 405);
        const desk = env.NEWS.getByName('desk');
        return json(route[1] === 'news' ? await desk.news() : { article: await desk.learn() });
      }
      if (route[1] === 'vapid') {
        if (request.method !== 'GET') return json({ error: 'Use GET.' }, 405);
        return json({ key: (await getKeys(env)).publicKey });
      }
      if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
      let body;
      try { body = await readJson(request); } catch (e) { return json({ error: 'Send a small JSON body.' }, 400); }
      const endpoint = pushAddress(body && body.endpoint, env);
      if (!endpoint) return json({ error: 'That push address is not supported.' }, 400);
      const id = String((body && body.id) || '');
      if (!/^[a-z0-9]{4,40}$/i.test(id)) return json({ error: 'The reminder id is not valid.' }, 400);
      const phone = env.NUDGE.getByName(await deviceName(endpoint));

      if (route[1] === 'remind') {
        const at = Number(body.at), now = Date.now();
        if (!Number.isFinite(at) || at < now - 60000 || at > now + MAX_AHEAD) return json({ error: 'The reminder time is not valid.' }, 400);
        await phone.schedule({ id, at: Math.max(at, now + 1000), endpoint });
        return json({ ok: true });
      }
      await phone.cancel(id);
      return json({ ok: true });
    } catch (e) {
      console.error(JSON.stringify({ event: 'api-error', path: url.pathname, message: String(e && e.message) }));
      return json({ error: 'Something went wrong. Try again.' }, 500);
    }
  },
};
