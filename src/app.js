/* Landscape for Android: "About to vertiphub?"
   Yes -> pick minutes -> at that minute a notification pops up over whatever app is open,
   with two buttons: Stop it / I will not stop it.
   Everything runs on the phone: the reminder is a local notification scheduled with an exact alarm,
   and the news and the Wikipedia card are fetched straight from their sites (see news.js). */
import { Capacitor, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Browser } from '@capacitor/browser';
import { news, cachedNews, learn } from './news.js';

const KEY = 'landscape.v3';
const MIN = 60000;
const SCREENS = ['home', 'watch', 'set', 'times-up', 'keep-going', 'stop', 'no'];
const CHANNEL = 'times-up';      // notification channel: high importance, so it pops up over other apps
const ACTIONS = 'times-up';      // action set: Stop it / I will not stop it
const native = Capacitor.isNativePlatform();

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hhmm = t => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const quiet = p => { if (p && p.catch) p.catch(() => {}); };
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

/* ---------- storage ---------- */
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY) || '{}'); return d && typeof d === 'object' ? d : {}; }
  catch (e) { return {}; }
}
const db = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { /* keep working in memory */ } }
const reminder = () => (db.reminder && typeof db.reminder.at === 'number' ? db.reminder : null);
const due = () => { const r = reminder(); return !!r && Date.now() >= r.at; };
function finish() {
  if (db.reminder) { db.reminder = null; save(); }
  if (native) quiet(LocalNotifications.removeAllDeliveredNotifications());
}

/* ---------- screens ---------- */
function current() { const h = location.hash.slice(1); return SCREENS.includes(h) ? h : 'home'; }
function go(name) {
  if (location.hash === `#${name}`) render();
  else location.hash = name;
}
function statusBar(name) {
  if (!native) return;
  // Light icons on the dark "keep going" screen, dark icons over the sky, the phone's own choice elsewhere.
  const style = name === 'keep-going' ? SystemBarsStyle.Dark
    : (name === 'stop' || name === 'no') ? SystemBarsStyle.Light : SystemBarsStyle.Default;
  quiet(SystemBars.setStyle({ style, bar: SystemBarType.StatusBar }));
}
let newsTimer = 0;
function render() {
  const name = current();
  $$('.screen').forEach(s => { s.hidden = s.dataset.screen !== name; });
  document.documentElement.dataset.tone = name === 'keep-going' ? 'sad' : '';
  statusBar(name);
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
}
function paintCount() { const r = reminder(); if (r) $('#countdown').textContent = clock(r.at - Date.now()); }
async function cancelReminder() {
  const r = reminder();
  finish();
  renderHome();
  if (r && r.nid && native) { try { await LocalNotifications.cancel({ notifications: [{ id: r.nid }] }); } catch (e) { /* already rang */ } }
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
  denied: "Notifications are off for Landscape, so the reminder can't reach you. Turn them on in your phone's Settings, under Apps, then Landscape, then Notifications. Then try again.",
  late: 'Your phone may deliver it a minute or two late, because exact alarms are turned off for Landscape in Settings.',
  error: "Couldn't set the reminder. Try again.",
  web: 'Reminders work in the Landscape app for Android.',
};
function note(text, warn) { const n = $('#watchNote'); n.className = warn ? 'note warn' : 'note'; n.textContent = text; }
async function renderWatch() {
  setMinutes(db.lastMinutes || 10);
  note('');
  if (!native) { note(NOTE.web, true); return; }
  try {
    const p = await LocalNotifications.checkPermissions();
    if (current() !== 'watch') return;
    if (p.display === 'denied') note(NOTE.denied, true);
    else if (p.display !== 'granted') note(NOTE.ask);
  } catch (e) { /* the button still works */ }
}

let setupDone = null;
function setup() {
  // Safe to repeat: Android keeps one channel per id, and the plugin stores one action set per id.
  if (!setupDone) {
    setupDone = (async () => {
      await LocalNotifications.createChannel({
        id: CHANNEL, name: "Time's up", importance: 4, visibility: 1, vibration: true, lights: true, lightColor: '#E53935',
        description: 'The reminder that pops up when the minutes you chose are over.',
      });
      await LocalNotifications.registerActionTypes({
        types: [{ id: ACTIONS, actions: [{ id: 'stop', title: 'Stop it' }, { id: 'keep', title: 'I will not stop it' }] }],
      });
    })().catch(e => { setupDone = null; throw e; });
  }
  return setupDone;
}
function notice(id, mins, at) {
  const said = `You said ${plural(mins, 'minute', 'minutes')}.`;
  return {
    id,
    title: "Time's up. Stop vertiphubbing?",
    body: `${said} Put the phone down and look up.`,
    largeBody: `${said} Put the phone down and look up. Whoever is next to you is better than any video.`,
    channelId: CHANNEL,
    actionTypeId: ACTIONS,
    schedule: { at: new Date(at), allowWhileIdle: true },
    autoCancel: true,
    foreground: true,
    extra: { minutes: mins },
  };
}
async function schedule(mins) {
  if (!native) return 'web';
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();   // still inside the tap
    if (p.display !== 'granted') return 'denied';
    await setup();
    const old = reminder();
    if (old && old.nid) { try { await LocalNotifications.cancel({ notifications: [{ id: old.nid }] }); } catch (e) { /* gone */ } }
    const nid = 1 + Math.floor(Math.random() * 2000000000);
    const at = Date.now() + mins * MIN;
    const res = await LocalNotifications.schedule({ notifications: [notice(nid, mins, at)] });
    db.reminder = { nid, minutes: mins, at };
    save();
    return res && res.warning ? 'late' : 'ok';
  } catch (e) {
    return e && e.code === 'OS-PLUG-LNOT-0005' ? 'denied' : 'error';
  }
}
async function remind() {
  setMinutes($('#minutesInput').value);
  db.lastMinutes = minutes;
  save();
  const btn = $('#remindBtn'), label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Setting your reminder…';
  const result = await schedule(minutes);
  btn.disabled = false;
  btn.textContent = label;
  if (result === 'ok' || result === 'late') {
    db.lateWarning = result === 'late';
    go('set');
  } else note(NOTE[result] || NOTE.error, true);
}

/* Set, time's up */
function renderSet() {
  const r = reminder();
  // Reached with Back after the reminder was answered or cancelled: there's nothing set any more.
  if (!r) { history.replaceState(null, '', '#home'); render(); return; }
  $('#setTitle').textContent = `Reminder set for ${hhmm(r.at)}`;
  $('#setNote').textContent = db.lateWarning ? NOTE.late : '';
}
function renderTimesUp() {
  const r = reminder();
  $('#timesUpNote').textContent = r ? `You said ${plural(r.minutes, 'minute', 'minutes')}.` : 'Time to look up.';
}

/* Stop it: live news and one thing to learn */
const shown = new Set();
function showNews(data, first) {
  const items = (data && Array.isArray(data.items) ? data.items : []).filter(i => i && /^https?:\/\//i.test(i.u) && i.t);
  if (!items.length) {
    $('#newsList').innerHTML = '<li class="news-msg">No fresh stories right now. Check back in a few minutes.</li>';
    $('#newsEnd').hidden = true;
  } else {
    const fresh = new Set(first ? [] : items.filter(i => !shown.has(i.u)).map(i => i.u));
    $('#newsList').innerHTML = items.map(i => {
      const isNew = fresh.has(i.u);
      return `<li${isNew ? ' class="new"' : ''}><a href="${esc(i.u)}" rel="noopener"><span class="n-title">${esc(i.t)}</span><span class="n-meta"><span>${esc(i.s)}</span><span>${esc(ago(i.at))}</span></span></a>${isNew ? '<span class="n-new">New</span>' : ''}</li>`;
    }).join('');
    items.forEach(i => shown.add(i.u));
    $('#newsEnd').hidden = false;
  }
  $('#newsUpdated').textContent = data && data.at ? `Updated ${ago(data.at)}. New stories appear here as they come in.` : '';
}
let lastShownAt = 0;
async function loadNews(first) {
  const cached = cachedNews();
  if (first && cached) { showNews(cached, true); lastShownAt = cached.at; }
  try {
    const data = await news();
    if (current() !== 'stop') return;
    if (first && !cached) showNews(data, true);
    else if (data.at !== lastShownAt) showNews(data, false);
    else $('#newsUpdated').textContent = `Updated ${ago(data.at)}. New stories appear here as they come in.`;
    lastShownAt = data.at;
  } catch (e) {
    if (current() !== 'stop' || cached) return;
    $('#newsList').innerHTML = '<li class="news-msg">Couldn\'t load the news. Check your internet connection. <button class="link" type="button" data-act="news-retry">Try again</button></li>';
    $('#newsUpdated').textContent = 'Offline or unreachable.';
    $('#newsEnd').hidden = true;
  }
}
async function loadLearn() {
  const a = await learn();
  if (current() !== 'stop') return;
  if (!a) { $('#learnCard').hidden = true; return; }
  $('#learnTitle').textContent = a.title;
  $('#learnText').textContent = a.text || '';
  $('#learnLink').href = /^https:\/\//.test(a.url) ? a.url : 'https://en.wikipedia.org/';
  const img = $('#learnImg');
  img.onerror = () => { img.hidden = true; };
  if (a.img && /^https:\/\//.test(a.img)) { img.src = a.img; img.hidden = false; } else img.hidden = true;
  $('#learnCard').hidden = false;
}
function renderStop() {
  $('#newsList').innerHTML = '';
  $('#newsUpdated').textContent = 'Loading the latest stories…';
  $('#newsEnd').hidden = true;
  loadNews(true);
  loadLearn();
  newsTimer = setInterval(() => { if (!document.hidden) loadNews(false); }, MIN);
}

/* ---------- wiring ---------- */
function answer(which) {
  finish();
  const to = which === 'stop' ? 'stop' : 'keep-going';
  // The answer sits on top of home, so Back goes home instead of to a question already answered.
  if (current() !== 'home') history.replaceState(null, '', '#home');
  go(to);
}
function tick() {
  const name = current();
  if (due() && (name === 'home' || name === 'watch' || name === 'set')) { go('times-up'); return; }
  if (name === 'home' && reminder()) paintCount();
}
document.addEventListener('click', e => {
  // Articles open in an in-app browser tab; Back returns here.
  const link = e.target.closest('a[href^="http"]');
  if (link) {
    if (native) { e.preventDefault(); Browser.open({ url: link.href }).catch(() => { location.href = link.href; }); }
    return;
  }
  const b = e.target.closest('button, [data-go]');
  if (!b) return;
  if (b.dataset.go) { go(b.dataset.go); return; }
  if (b.dataset.answer) { answer(b.dataset.answer); return; }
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

if (native) {
  // The reminder's buttons open the app here, even when it was closed.
  quiet(LocalNotifications.addListener('localNotificationActionPerformed', e => {
    const id = e && e.actionId;
    if (id === 'stop' || id === 'keep') answer(id);
    else go('times-up');
  }));
  // The reminder rang while the app was open.
  quiet(LocalNotifications.addListener('localNotificationReceived', () => tick()));
  quiet(setup());
}

if (due() && !['times-up', 'stop', 'keep-going'].includes(current())) history.replaceState(null, '', '#times-up');
render();
setInterval(tick, 1000);
