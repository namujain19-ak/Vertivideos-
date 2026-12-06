/* Landscape on Cloudflare.
   The static app in ./public is served by Workers static assets. This Worker only answers /api/*:
     GET  /api/vapid   -> the public key the app subscribes to push with
     POST /api/remind  -> { id, at, endpoint } ring this phone at `at` (ms since epoch)
     POST /api/cancel  -> { id, endpoint }     cancel that reminder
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

/* ---------- HTTP ---------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const route = url.pathname.match(/\/api\/(vapid|remind|cancel)$/);
    if (!route) return env.ASSETS.fetch(request);
    try {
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
