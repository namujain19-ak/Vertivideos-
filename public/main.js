/* Landscape 2: "About to vertiphub?"
   Yes -> pick minutes -> a push reminder pops up over any app -> Stop it / I will not stop it.
   Reminders go through the Landscape Worker (src/index.js); only a push address and a time are sent. */
'use strict';
{
const KEY = 'landscape.v2';
const MIN = 60000;
const SCREENS = ['home', 'watch', 'set', 'times-up', 'keep-going', 'stop', 'no'];

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const embedded = (() => { try { return window.self !== window.top; } catch (e) { return true; } })();
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const canPush = () => !embedded && window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const hhmm = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(x).padStart(2, '0')}` : `${m}:${String(x).padStart(2, '0')}`;
}
function ago(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / MIN);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}
function b64uToBytes(s) {
  const t = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(t + '='.repeat((4 - (t.length % 4)) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
function sameKey(sub, key) {
  const k = sub.options && sub.options.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k);
  return a.length === key.length && a.every((v, i) => v === key[i]);
}

/* ---------- storage ---------- */
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return d && typeof d === 'object' ? d : {}; }
  catch (e) { return {}; }
}
let db = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* keep working in memory */ } }
try { localStorage.removeItem('landscape.v1'); } catch (e) { /* the old version's data is no longer used */ }
const reminder = () => (db.reminder && typeof db.reminder.at === 'number' ? db.reminder : null);
const due = () => { const r = reminder(); return !!r && Date.now() >= r.at; };
function finish() { if (db.reminder) { db.reminder = null; save(); } }

/* ---------- screens ---------- */
function current() { const h = location.hash.slice(1); return SCREENS.includes(h) ? h : 'home'; }
function go(name) {
  if (location.hash === `#${name}`) render();
  else location.hash = name;
}
let newsTimer = 0;
function render() {
  const name = current();
  $$('.screen').forEach(s => { s.hidden = s.dataset.screen !== name; });
  document.documentElement.dataset.tone = name === 'keep-going' ? 'sad' : '';
  clearInterval(newsTimer);
  newsTimer = 0;
  window.scrollTo(0, 0);
  if ((name === 'stop' || name === 'keep-going') && due()) finish();
  if (name === 'home') renderHome();
  if (name === 'watch') renderWatch();
  if (name === 'set') renderSet();
  if (name === 'times-up') renderTimesUp();
  if (name === 'stop') renderStop();
  const heading = $(`.screen[data-screen="${name}"] h1, .screen[data-screen="${name}"] [role="heading"]`);
  if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
}

/* Home */
function renderHome() {
  const r = reminder(), pending = !!r && !due();
  $('#homeQuestion').hidden = pending;
  $('#homeCount').hidden = !pending;
  $('#homeDefine').hidden = pending;
  $('#homeAnswers').hidden = pending;
  $('#homePending').hidden = !pending;
  if (pending) { $('#countAt').textContent = `at ${hhmm(r.at)}`; paintCount(); }
  renderInstallTip();
}
function paintCount() { const r = reminder(); if (r) $('#countdown').textContent = clock(r.at - Date.now()); }
async function cancelReminder() {
  const r = reminder();
  finish();
  renderHome();
  if (!r || !canPush()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && (await reg.pushManager.getSubscription());
    if (sub) {
      await fetch('api/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, keepalive: true, body: JSON.stringify({ id: r.id, endpoint: sub.endpoint }) });
    }
  } catch (e) { /* it may already have rung */ }
}

/* Minutes */
let minutes = 10;
function setMinutes(value, fromTyping) {
  const n = Math.round(Number(value));
  if (fromTyping && (!Number.isFinite(n) || n < 1)) return;
  minutes = Math.max(1, Math.min(180, Number.isFinite(n) && n > 0 ? n : 1));
  const input = $('#minutesInput');
  if (!fromTyping) input.value = String(minutes);
  $$('#minuteChips [data-min]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.min) === minutes)));
  $('#remindBtn').textContent = `Remind me in ${plural(minutes, 'minute', 'minutes')}`;
}
const NOTE = {
  ask: 'Your phone will ask to allow notifications. Tap Allow, so the reminder can reach you.',
  denied: "Notifications are blocked for Landscape, so the reminder can't reach you. Allow notifications for this app in your phone's settings, then try again.",
  error: "Couldn't set the reminder. Check your internet connection and try again.",
};
function pushHelp() {
  if (embedded) return 'Reminders work in the installed app, not in this preview.';
  if (isIOS && !standalone()) return 'On iPhone, reminders only work from the Home Screen app. Add Landscape to your Home Screen (Share, then Add to Home Screen), open it from there, and try again.';
  return "This browser can't show reminders. Use Chrome on Android, or the Landscape app on your iPhone's Home Screen.";
}
function note(text, warn) { const n = $('#watchNote'); n.className = warn ? 'note warn' : 'note'; n.textContent = text; }
function renderWatch() {
  setMinutes(db.lastMinutes || 10);
  note('');
  if (!canPush()) note(pushHelp(), true);
  else if (Notification.permission === 'default') note(NOTE.ask);
  else if (Notification.permission === 'denied') note(NOTE.denied, true);
}
async function schedule(mins) {
  let perm = Notification.permission;
  if (perm === 'default') { try { perm = await Notification.requestPermission(); } catch (e) { perm = 'denied'; } }
  if (perm !== 'granted') return 'denied';
  try {
    const reg = await navigator.serviceWorker.ready;
    const res = await fetch('api/vapid', { cache: 'no-store' });
    if (!res.ok) throw new Error('key');
    const key = b64uToBytes((await res.json()).key);
    let sub = await reg.pushManager.getSubscription();
    if (sub && !sameKey(sub, key)) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const id = uid(), at = Date.now() + mins * MIN;
    try {
      const c = await caches.open('ls-state');
      await c.put(new URL('ls-watch-note', location.href), new Response(JSON.stringify({ limitMin: mins, id }), { headers: { 'content-type': 'application/json' } }));
    } catch (e) { /* the notification falls back to generic text */ }
    const r = await fetch('api/remind', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, at, endpoint: sub.endpoint }),
    });
    if (!r.ok) return 'error';
    db.reminder = { id, minutes: mins, at };
    save();
    return 'ok';
  } catch (e) { return 'error'; }
}
async function remind() {
  setMinutes($('#minutesInput').value);
  db.lastMinutes = minutes;
  save();
  if (!canPush()) { note(pushHelp(), true); return; }
  const btn = $('#remindBtn'), label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Setting your reminder…';
  const result = await schedule(minutes);    // asks for permission first, still inside the tap
  btn.disabled = false;
  btn.textContent = label;
  if (result === 'ok') go('set');
  else note(result === 'denied' ? NOTE.denied : NOTE.error, true);
}

/* Set, time's up */
function renderSet() {
  const r = reminder();
  $('#setTitle').textContent = r ? `Reminder set for ${hhmm(r.at)}` : 'Reminder set';
}
function renderTimesUp() {
  const r = reminder();
  $('#timesUpNote').textContent = r ? `You said ${plural(r.minutes, 'minute', 'minutes')}.` : 'Time to look up.';
}

/* Stop it: live news and one thing to learn */
const shown = new Set();
async function loadNews(first) {
  try {
    const res = await fetch('api/news', { cache: 'no-store' });
    if (!res.ok) throw new Error('news');
    renderNews(await res.json(), first);
  } catch (e) {
    if (first || !$('#newsList').children.length) {
      $('#newsList').innerHTML = '<li class="news-msg">Couldn\'t load the news right now. <button class="link" type="button" data-act="news-retry">Try again</button></li>';
      $('#newsUpdated').textContent = 'Offline or unreachable.';
      $('#newsEnd').hidden = true;
    }
  }
}
function renderNews(data, first) {
  const items = (data && Array.isArray(data.items) ? data.items : []).filter(i => i && /^https?:\/\//i.test(i.u) && i.t);
  if (!items.length) {
    $('#newsList').innerHTML = '<li class="news-msg">No fresh stories right now. Check back in a few minutes.</li>';
    $('#newsEnd').hidden = true;
  } else {
    const fresh = new Set(first ? [] : items.filter(i => !shown.has(i.u)).map(i => i.u));
    $('#newsList').innerHTML = items.map(i => {
      const isNew = fresh.has(i.u);
      return `<li${isNew ? ' class="new"' : ''}><a href="${esc(i.u)}" target="_blank" rel="noopener"><span class="n-title">${esc(i.t)}</span><span class="n-meta"><span>${esc(i.s)}</span><span>${esc(ago(i.at))}</span></span></a>${isNew ? '<span class="n-new">New</span>' : ''}</li>`;
    }).join('');
    items.forEach(i => shown.add(i.u));
    $('#newsEnd').hidden = false;
  }
  $('#newsUpdated').textContent = data && data.at ? `Updated ${ago(data.at)}. New stories appear here as they come in.` : '';
}
async function loadLearn() {
  try {
    const res = await fetch('api/learn', { cache: 'no-store' });
    if (!res.ok) throw new Error('learn');
    const a = (await res.json()).article;
    if (!a || !a.title) throw new Error('none');
    $('#learnTitle').textContent = a.title;
    $('#learnText').textContent = a.text || '';
    $('#learnLink').href = /^https:\/\//.test(a.url) ? a.url : 'https://en.wikipedia.org/';
    const img = $('#learnImg');
    img.onerror = () => { img.hidden = true; };
    if (a.img && /^https:\/\//.test(a.img)) { img.src = a.img; img.hidden = false; } else img.hidden = true;
    $('#learnCard').hidden = false;
  } catch (e) { $('#learnCard').hidden = true; }
}
function renderStop() {
  loadNews(true);
  loadLearn();
  newsTimer = setInterval(() => { if (!document.hidden) loadNews(false); }, MIN);
}

/* Install hint */
let installEvt = null;
function renderInstallTip() {
  const tip = $('#installTip'), show = !embedded && !standalone();
  tip.hidden = !show;
  if (!show) return;
  tip.textContent = isIOS
    ? 'Tip: add Landscape to your Home Screen (Share, then Add to Home Screen) so reminders can reach you.'
    : 'Tip: install Landscape on your phone so reminders can reach you.';
  if (installEvt) {
    const b = document.createElement('button');
    b.className = 'link'; b.type = 'button'; b.textContent = 'Install';
    b.addEventListener('click', async () => {
      installEvt.prompt();
      try { await installEvt.userChoice; } catch (e) { /* dismissed */ }
      installEvt = null;
      renderInstallTip();
    });
    tip.append(' ', b);
  }
}

/* ---------- wiring ---------- */
function tick() {
  const name = current();
  if (due() && (name === 'home' || name === 'watch' || name === 'set')) { go('times-up'); return; }
  if (name === 'home' && reminder()) paintCount();
}
document.addEventListener('click', e => {
  const b = e.target.closest('button, [data-go]');
  if (!b) return;
  if (b.dataset.go) { go(b.dataset.go); return; }
  if (b.dataset.answer) { finish(); go(b.dataset.answer === 'stop' ? 'stop' : 'keep-going'); return; }
  if (b.dataset.min) { setMinutes(b.dataset.min); return; }
  if (b.dataset.act === 'news-retry') { loadNews(true); return; }
  switch (b.id) {
    case 'yesBtn': go('watch'); break;
    case 'noBtn': go('no'); break;
    case 'cancelBtn': cancelReminder(); break;
    case 'minusBtn': setMinutes(minutes <= 5 ? 1 : minutes - 5); break;
    case 'plusBtn': setMinutes(minutes === 1 ? 5 : minutes + 5); break;
    case 'remindBtn': remind(); break;
    default: break;
  }
});
$('#minutesInput').addEventListener('input', e => setMinutes(e.target.value, true));
$('#minutesInput').addEventListener('change', e => setMinutes(e.target.value));
$('#minutesInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); remind(); } });
addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  tick();
  if (current() === 'stop') loadNews(false);
});
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; renderInstallTip(); });
addEventListener('appinstalled', () => { installEvt = null; renderInstallTip(); });

if ('serviceWorker' in navigator && !embedded && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
  // Taps on the reminder's buttons arrive here when the app is already open.
  navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data || {};
    if (d.type !== 'go' || !SCREENS.includes(d.to)) return;
    if (d.to !== 'times-up') finish();
    go(d.to);
  });
}

if (due() && !['times-up', 'stop', 'keep-going'].includes(current())) history.replaceState(null, '', '#times-up');
render();
setInterval(tick, 1000);
}
