/* Landscape for Android: "About to vertiphub?"
   Yes -> pick minutes -> at that minute a full-screen "Time's up" pop-up covers whatever app is open,
   with Stop it / I will not stop it. It's drawn natively (android/.../TimesUpOverlay.java) and needs
   "Display over other apps", which the "allow" screen walks the user through once. Without it, the
   reminder is a heads-up notification with the same two buttons.
   Everything runs on the phone: the alarm is exact, and the news and the Wikipedia card are fetched
   straight from their sites (see news.js). */
import { Capacitor, registerPlugin, SystemBars, SystemBarsStyle, SystemBarType } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Browser } from '@capacitor/browser';
import { news, cachedNews, learn } from './news.js';

const KEY = 'landscape.v3';
const MIN = 60000;
const SCREENS = ['home', 'watch', 'allow', 'set', 'times-up', 'keep-going', 'stop', 'no'];
const CHANNEL = 'times-up';      // notification channel: high importance, so it pops up over other apps
const ACTIONS = 'times-up';      // action set: Stop it / I will not stop it
const native = Capacitor.isNativePlatform();
const Overlay = registerPlugin('Overlay');   // the app's own native plugin (OverlayPlugin.java)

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
  if (name === 'allow') renderAllow();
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
/** Stops a reminder's alarm, whichever kind it is. */
async function cancelAlarm(r) {
  if (!r || !native) return;
  try {
    if (r.mode === 'overlay') await Overlay.cancel();
    else if (r.nid) await LocalNotifications.cancel({ notifications: [{ id: r.nid }] });
  } catch (e) { /* already rang */ }
}
async function cancelReminder() {
  const r = reminder();
  finish();
  renderHome();
  await cancelAlarm(r);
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
  denied: "Notifications are off for Landscape, so the reminder can't reach you. Turn them on in your phone's Settings, under Apps, then Landscape, then Notifications. Then try again.",
  late: 'Your phone may deliver it a minute or two late, because exact alarms are turned off for Landscape in Settings.',
  error: "Couldn't set the reminder. Try again.",
  web: 'Reminders work in the Landscape app for Android.',
  notYet: "It isn't on yet. In the list, tap Landscape, then turn on Allow display over other apps. If Android says it's a restricted setting, use App info first.",
  afterInfo: 'Now tap Open settings and turn it on.',
};
function note(text, warn) { const n = $('#watchNote'); n.className = warn ? 'note warn' : 'note'; n.textContent = text; }
function allowNote(text, warn) { const n = $('#allowNote'); n.className = warn ? 'note warn' : 'note'; n.textContent = text; }
function renderWatch() {
  setMinutes(db.lastMinutes || 10);
  note(native ? '' : NOTE.web, !native);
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
const newId = () => 1 + Math.floor(Math.random() * 2000000000);
/** The full-screen pop-up: an exact alarm that covers the screen over any app. */
async function scheduleOverlay(mins) {
  try {
    await cancelAlarm(reminder());
    const nid = newId(), at = Date.now() + mins * MIN;
    const res = await Overlay.schedule({ id: nid, at, minutes: mins });
    db.reminder = { nid, minutes: mins, at, mode: 'overlay' };
    save();
    return res && res.exact === false ? 'late' : 'ok';
  } catch (e) { return 'error'; }
}
/** The fallback: a heads-up notification with Stop it / I will not stop it. */
async function scheduleNotification(mins) {
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();   // still inside the tap
    if (p.display !== 'granted') return 'denied';
    await setup();
    await cancelAlarm(reminder());
    const nid = newId(), at = Date.now() + mins * MIN;
    const res = await LocalNotifications.schedule({ notifications: [notice(nid, mins, at)] });
    db.reminder = { nid, minutes: mins, at, mode: 'notification' };
    save();
    return res && res.warning ? 'late' : 'ok';
  } catch (e) {
    return e && e.code === 'OS-PLUG-LNOT-0005' ? 'denied' : 'error';
  }
}
async function overlayAllowed() {
  try { return !!(await Overlay.status()).allowed; } catch (e) { return null; }   // null: no overlay plugin
}
let busy = false;
async function remind() {
  setMinutes($('#minutesInput').value);
  db.lastMinutes = minutes;
  save();
  if (!native) { note(NOTE.web, true); return; }
  if (busy) return;
  busy = true;
  const btn = $('#remindBtn'), label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Setting your reminder…';
  const allowed = await overlayAllowed();
  let result = 'allow';
  if (allowed) result = await scheduleOverlay(minutes);
  else if (allowed === null) result = await scheduleNotification(minutes);
  btn.disabled = false;
  btn.textContent = label;
  busy = false;
  if (result === 'allow') { pendingMinutes = minutes; go('allow'); }
  else if (result === 'ok' || result === 'late') showSet(result, false);
  else note(NOTE[result] || NOTE.error, true);
}
function showSet(result, replace) {
  db.lateWarning = result === 'late';
  if (replace) { history.replaceState(null, '', '#set'); render(); }
  else go('set');
}

/* Allow: one-time permission to pop up over other apps */
let pendingMinutes = 0;
function renderAllow() { allowNote(''); }
async function openOverlaySettings(which) {
  let st = null;
  try { st = which === 'info' ? await Overlay.openAppInfo() : await Overlay.openSettings(); } catch (e) { /* checked below */ }
  await afterAllow(st, which === 'info' ? NOTE.afterInfo : NOTE.notYet);
}
/** Back from Settings: start the reminder if the permission is on now, otherwise say what's missing. */
async function afterAllow(st, missing) {
  if (current() !== 'allow' || busy) return;
  if (!st) { try { st = await Overlay.status(); } catch (e) { return; } }
  if (!st.allowed) { if (missing) allowNote(missing, true); return; }
  busy = true;
  const result = await scheduleOverlay(pendingMinutes || db.lastMinutes || 10);
  busy = false;
  if (result === 'ok' || result === 'late') showSet(result, true);
  else allowNote(NOTE.error, true);
}
async function useNotification() {
  if (busy) return;
  busy = true;
  const result = await scheduleNotification(pendingMinutes || db.lastMinutes || 10);
  busy = false;
  if (result === 'ok' || result === 'late') showSet(result, true);
  else allowNote(NOTE[result] || NOTE.error, true);
}

/* Set, time's up */
function renderSet() {
  const r = reminder();
  // Reached with Back after the reminder was answered or cancelled: there's nothing set any more.
  if (!r) { history.replaceState(null, '', '#home'); render(); return; }
  $('#setTitle').textContent = `Reminder set for ${hhmm(r.at)}`;
  $('#setDefine').textContent = r.mode === 'overlay'
    ? "Go ahead. When time's up, Landscape will cover the screen and dim it, even in the middle of a video."
    : "Go ahead. When time's up, a reminder will pop up over whatever you're watching.";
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
/** The overlay already reached the user (they answered it, or closed it to keep watching): nothing left to ask. */
async function syncOverlay(fallback) {
  const r = reminder();
  if (!r || r.mode !== 'overlay' || !native) return;
  let st;
  try { st = await Overlay.status(); } catch (e) { return; }
  const now = reminder();
  if (!now || now.nid !== r.nid) return;
  if (st.shownId === r.nid) {
    finish();
    if (current() === 'home') renderHome();
    else if (['set', 'times-up'].includes(current())) go('home');
  } else if (fallback && due() && ['home', 'watch', 'set'].includes(current())) {
    go('times-up');   // the pop-up couldn't be drawn: ask here instead
  }
}
let lastSync = 0;
function tick() {
  const name = current(), r = reminder();
  if (due() && (name === 'home' || name === 'watch' || name === 'set')) {
    if (r.mode === 'overlay' && native) {
      // The pop-up is covering the screen right now; check in every few seconds.
      if (Date.now() - lastSync > 3000) { lastSync = Date.now(); syncOverlay(Date.now() - r.at > 15000); }
      return;
    }
    go('times-up');
    return;
  }
  if (name === 'home' && r) paintCount();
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
    case 'openOverlaySettings': openOverlaySettings('settings'); break;
    case 'openAppInfo': openOverlaySettings('info'); break;
    case 'useNotification': useNotification(); break;
    default: break;
  }
});
$('#minutesInput').addEventListener('input', e => setMinutes(e.target.value, true));
$('#minutesInput').addEventListener('change', e => setMinutes(e.target.value));
$('#minutesInput').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); remind(); } });
addEventListener('hashchange', render);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (current() === 'allow') afterAllow(null, '');   // came back from Settings another way
  syncOverlay(true);
  tick();
  if (current() === 'stop') loadNews(false);
});

if (native) {
  // The pop-up's buttons (and its fallback notification) open the app here, even when it was closed.
  quiet(Overlay.addListener('answer', e => {
    const a = e && e.answer;
    if (a === 'stop' || a === 'keep') answer(a);
    else go('times-up');
  }));
  // Same for the notification reminder's buttons.
  quiet(LocalNotifications.addListener('localNotificationActionPerformed', e => {
    const id = e && e.actionId;
    if (id === 'stop' || id === 'keep') answer(id);
    else go('times-up');
  }));
  // The reminder rang while the app was open.
  quiet(LocalNotifications.addListener('localNotificationReceived', () => tick()));
  quiet(setup());
}

{
  const r = reminder();
  // A notification reminder that rang while the app was closed: ask now. (The pop-up kind is checked by syncOverlay.)
  if (due() && r.mode !== 'overlay' && !['times-up', 'stop', 'keep-going'].includes(current())) history.replaceState(null, '', '#times-up');
}
render();
syncOverlay(true);
setInterval(tick, 1000);
